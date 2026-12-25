// SPDX-License-Identifier: AGPL-3.0-only
// Every limit of the cloud in one place (DESIGN.md "Accounts, credits and limits"). Starting values;
// each can be changed without code through a [vars] entry in wrangler.toml.
// The uploads are sealed (CONTRACT §5.2): the Worker sees object names (f001 …, manifest), the page's word for the kind
// of each file, the sealed size and the page's own page count. It cannot look inside (count a zip's or a PDF's pages,
// check a picture's type); the GPU job opens them and refuses past the task's max_pages.
import { err } from "./http.js";

export const PAGE_EXT = [".png", ".jpg", ".jpeg", ".webp", ".bmp", ".gif", ".avif"];   // = transapp/download.py PAGE_EXT
export const KINDS = ["page", "archive", "pdf"];
export const OBJ_RE = /^(f\d{1,6}|manifest)$/;
export const UPLOAD_TYPE = "application/octet-stream";   // every sealed upload (the presigned PUT binds it)
const CHUNK = 1048576;
const MB = 1024 * 1024;
export const MANIFEST_PLAIN_MAX = MB;
/** Large projects: a plan that allows more pages per project than this (LIMIT_PAID_PAGES_PER_JOB above 200, the one
 * switch) also gets the larger archive and the own pages below, and a start sets the limit's part aside
 * (projects.js boxStartHold). At 200 or less every limit is as it was. */
export const BASE_PAGES = 200;

/** The sealed size of P plaintext bytes (CRYPTO_FORMAT §8): 20 + P + 16·n, n = max(1, ceil(P / 1 MiB)). */
export const sealedSize = (p) => 20 + p + 16 * Math.max(1, Math.ceil(p / CHUNK));
export const SEALED_MIN = sealedSize(0);   // 36: an empty file

const num = (v, d) => (v === undefined || v === null || v === "" || !Number.isFinite(+v) ? d : +v);
// a whole number above 0, at most max; anything else (unset, 0, negative, a fraction, a word) = the default
const posInt = (v, d, max) => (Number.isInteger(+v) && +v > 0 && String(v).trim() !== "" ? Math.min(+v, max) : d);

/** The plaintext size of a sealed object of S bytes (the inverse of sealedSize; 0 for less than an empty file). */
export const plainSize = (s) => Math.max(0, s - 20 - 16 * Math.max(1, Math.ceil((s - 20) / (CHUNK + 16))));

export function limitsFrom(env = {}) {
  const L = {
    // tasksPerDay: tasks sent to the GPU job per account and UTC day (start, continue, edit, redo: each one runs the GPU);
    // movesPerDay: "Undo this change" and ➖ (projects.js freeOf), and on the light class the free ↶ / ↷ moves (moveOf / boxTask) and a page hidden, shown or
    // deleted, the style note and a names list (lightOf): they letter nothing. Counted apart; with the light run switched off these go to the GPU, each one of the day's tasks;
    // ownPagesPerDay: the pages the free steps may have lettered on the service's own cost (projects.js ownTake). Twice
    // the largest project: a running edit holds its whole project, and two of the largest fit at once;
    // opensPerDay: the project files (.willtoon) opened as new projects (projects.js opensTake); the ones that failed count from the third on
    free: { pagesPerJob: num(env.LIMIT_FREE_PAGES_PER_JOB, 20), jobsAtOnce: num(env.LIMIT_FREE_JOBS_AT_ONCE, 1),
      tasksPerDay: num(env.LIMIT_FREE_TASKS_PER_DAY, 20), movesPerDay: num(env.LIMIT_FREE_MOVES_PER_DAY, 300),
      ownPagesPerDay: num(env.LIMIT_FREE_OWN_PAGES_PER_DAY, 40), opensPerDay: num(env.LIMIT_FREE_OPENS_PER_DAY, 5) },
    paid: { pagesPerJob: num(env.LIMIT_PAID_PAGES_PER_JOB, 200), jobsAtOnce: num(env.LIMIT_PAID_JOBS_AT_ONCE, 2),
      tasksPerDay: num(env.LIMIT_PAID_TASKS_PER_DAY, 1000), movesPerDay: num(env.LIMIT_PAID_MOVES_PER_DAY, 3000),
      ownPagesPerDay: num(env.LIMIT_PAID_OWN_PAGES_PER_DAY, 400), opensPerDay: num(env.LIMIT_PAID_OPENS_PER_DAY, 20) },
    pageBytes: num(env.LIMIT_PAGE_MB, 10) * MB,                  // one picture (plaintext)
    // one file of kind "archive" or "pdf" (plaintext): the page sends "pdf" for a .pdf and "archive" for the core's other
    // kinds (.zip / .cbz / .rar / .cbr / .7z / .cb7 / .epub and the master files .tif / .tiff / .psd / .psb, which the core
    // limits as an archive too): transapp/download.py UPLOAD_EXT, web/cloud.js KIND
    archiveBytes: num(env.LIMIT_ARCHIVE_MB, 300) * MB,
    freePagesPerMonth: num(env.FREE_PAGES_PER_MONTH, 30),
    // the box rule (box.js; BOX_BILLING = "1"): new projects are priced in credits, and the month's free allowance is
    // FREE_CREDITS_PER_MONTH credits (a whole number >= 0). It is counted as the free pages are (the free part of the
    // month's projects), so in the month of the switch an older project's free pages count into it.
    boxBilling: String(env.BOX_BILLING ?? "").trim() === "1",
    freeCreditsPerMonth: Math.max(0, Math.floor(num(env.FREE_CREDITS_PER_MONTH, 300))),
    pendingProjects: num(env.LIMIT_PENDING_PROJECTS, 10),        // added and not started yet (within a day)
    // new order references per user in the last 24 h (ledger.capPayRefs counts the user's pay_refs rows); above it: 429
    // too_many_orders. At most 1000 (the count reads up to that many rows). 5: a brake on buy-and-refund rounds (the
    // reseller keeps its fee on each)
    payRefsPerDay: posInt(env.PAY_REFS_PER_DAY, 5, 1000),
    uploadSeconds: 15 * 60,                                      // presigned PUT
    uploadWaitSeconds: 20 * 60,                                  // no start this long after create: failed, upload_incomplete
    fileSeconds: 60 * 60,                                        // presigned GET
    activeMinutes: 30,                                           // DESIGN.md: a task is refused while the project is active and younger than this
    taskGraceMinutes: 35,                                        // after a task is sent, before the pipeline's first status.json: the
                                                                 // GPU job itself gives up after 1800 s in the queue (pipeline.MAX_WAIT)
    gpuWaitSeconds: 30,                                          // a GPU task no container has taken this long after its claim: the
                                                                 // page says "Waiting for a free GPU" (projects.js gpuWaits)
    // ch/ lifecycle rule (deploy/RUNBOOK.md A1: --expire-days 14): a project's files are deleted from this many days after
    // its creation (its key.json is written then), so the page's "deleted on" date is created + keepDays
    // (GET /api/info features.keep_days); list() drops the row a day later
    keepDays: 14,
    // the daily sweep of expired projects (sweep.js): its R2 calls per run (Workers Free allows 1,000 calls to R2 per
    // invocation, Paid 10,000 by default) and its settles of held projects per run (each is 1–3 Supabase calls; Free
    // allows 50 such subrequests per invocation and the daily job's other steps use 6: the purge 2, the expiry, the
    // Japan watch, the self-check of the money records and the refund watch 1 each). At either one the run keeps its
    // place and the next run goes on.
    sweepR2Ops: num(env.SWEEP_R2_OPS, 400),   // 400: a run stays near Free's 10 ms CPU (800 measured 12-15 ms); raise on Paid
    sweepSettles: num(env.SWEEP_SETTLES, 10),
    // the deletion notice (notice.js, the hourly Cron Trigger): its R2 calls per run (as the sweep's), its calls outside
    // per run (Supabase notice_to, 1 per account with a mail due; Resend, 1 per mail; Free allows 50), its mails per run
    // and per UTC day. The day's cap leaves room in the mail service's own daily limit, which the
    // sign-in mails share (the sign-in service's SMTP is the same account); raise NOTICE_PER_DAY with the mail plan.
    noticeR2Ops: num(env.NOTICE_R2_OPS, 400),
    noticeCalls: num(env.NOTICE_CALLS, 40),
    noticePerRun: num(env.NOTICE_PER_RUN, 10),
    noticePerDay: num(env.NOTICE_PER_DAY, 30),
    // Japan watch (schema.sql unused_paid_value): once we must file as an issuer under the Payment Services Act, refunds
    // to holders are banned (§20 ⑤). On ("1" / "true" / "on"): purchases in JPY are not refundable on deletion or on
    // request (each such lot says jp_restricted). Off by default (Japan follows the same refund
    // rules as everyone; the switch stays as a fallback).
    jpRefundRestricted: /^(1|true|on|yes)$/i.test(String(env.JP_REFUND_RESTRICTED || "").trim()),
  };
  // projectBytes: a project's files together (plaintext). The GPU job opens all of a project's uploads in its memory
  // before it can count a page, so the sum is bound here: the plan's pages per project × the size of one picture
  // (200 MB free, 2,000 MB paid: the paid one is what the GPU job itself accepts, whatever the pages: more than 200
  // of them share the same 2,000 MB)
  for (const [plan, key] of [["free", "LIMIT_FREE_PROJECT_MB"], ["paid", "LIMIT_PAID_PROJECT_MB"]])
    L[plan].projectBytes = num(env[key], (Math.min(L[plan].pagesPerJob, BASE_PAGES) * L.pageBytes) / MB) * MB;
  // archiveBytes per plan: the usual one; with large projects on, LIMIT_BIG_ARCHIVE_MB (1000) for bought credits (a
  // .cbz of scanned pages has 1 - 4 MB a page). ownPagesPerDay: twice the largest project then, as above
  L.free.archiveBytes = L.paid.archiveBytes = L.archiveBytes;
  if (L.paid.pagesPerJob > BASE_PAGES) {
    L.paid.archiveBytes = Math.max(L.archiveBytes, num(env.LIMIT_BIG_ARCHIVE_MB, 1000) * MB);
    L.paid.ownPagesPerDay = Math.max(L.paid.ownPagesPerDay, 2 * L.paid.pagesPerJob);
  }
  return L;
}

// What account deletion keeps, and how long (schema.sql retention.records; Korean e-commerce decree §6 ①). The numbers
// live in schema.sql; these mirror them for the page's warning.
export const RETAIN_YEARS = 5;          // purchase, refund, usage, closing, deletion log
export const RETAIN_DISPUTE_YEARS = 3;  // complaints and disputes

// The refund line for paid credits (schema.sql "paid credits: lots, refunds, expiry"; the numbers live there).
export const REFUND_FEE_PERCENT = 10;    // a lot's refund = unused × price per credit × 90 %, rounded down
export const FULL_REFUND_DAYS = 14;      // 100 % of the unused part when bought this many days ago or less
// refundable until this many days after the purchase (then code past_12_months, the word kept from the 12 months
// before): the oldest card payment the reseller still refunds to the card
export const REFUND_DAYS = 120;
export const REFUND_KR_YEARS = 5;        // a Korean lot (lot_is_kr): refundable at 90 % until it lapses
export const CLAIM_YEARS = 5;            // after deletion, a Korean lot's claim: until its credits lapse, this long after the purchase
export const PAYOUT_BUSINESS_DAYS = 3;   // the operator pays at the reseller to the original payment method
export const DISPUTE_BLOCK_DAYS = 180;   // schema.sql pay_block: an open chargeback blocks buying this long at most (no end told)
export const EXPIRY_YEARS = 5;           // paid credits lapse this long after their purchase
export const JP_FILING_LIMIT_JPY = 10000000;   // Payment Services Act §14: ¥10M unused on 31 March or 30 September

/** The month's free allowance in the units new projects are held in: credits under the box rule, else pages. */
export const freePerMonth = (L) => (L.boxBilling ? L.freeCreditsPerMonth : L.freePagesPerMonth);

export const extOf = (name) => {
  const m = /\.[^.]+$/.exec(String(name).toLowerCase());
  return m ? m[0] : "";
};

/** What /api/info and /api/account show the page under "limits" (the numbers the form needs before asking). */
export function publicLimits(L, plan) {
  const p = L[plan] || L.free;
  return {
    pages_per_job: p.pagesPerJob, jobs_at_once: p.jobsAtOnce, tasks_per_day: p.tasksPerDay, page_mb: L.pageBytes / MB,
    archive_mb: p.archiveBytes / MB, project_mb: p.projectBytes / MB, free_pages_per_month: L.freePagesPerMonth,
    ...(L.boxBilling ? { free_credits_per_month: L.freeCreditsPerMonth } : {}),
    free: { pages_per_job: L.free.pagesPerJob, jobs_at_once: L.free.jobsAtOnce, tasks_per_day: L.free.tasksPerDay,
      project_mb: L.free.projectBytes / MB },
    paid: { pages_per_job: L.paid.pagesPerJob, jobs_at_once: L.paid.jobsAtOnce, tasks_per_day: L.paid.tasksPerDay,
      project_mb: L.paid.projectBytes / MB },
  };
}

/** The largest plaintext of a kind on a plan (no plan: the usual archive), and the largest sealed object of it (the
 * size limits are on the plaintext; the format adds its overhead). */
const plainMax = (kind, L, plan) => (kind === "manifest" ? MANIFEST_PLAIN_MAX : kind === "page" ? L.pageBytes : (L[plan] || L).archiveBytes);
export const sealedMax = (kind, L, plan) => sealedSize(plainMax(kind, L, plan));
export const plainMb = (kind, L, plan) => plainMax(kind, L, plan) / MB;

/**
 * The files of a new project ([{obj, size, kind}], the list includes "manifest") against the plan's limits.
 * -> [{obj, size, kind}] (the manifest's kind is "manifest" whatever was sent).
 */
export function checkFiles(files, L, plan) {
  const p = L[plan] || L.free;
  if (!Array.isArray(files) || !files.length) throw err(400, "no_files", "add some page pictures (or a .zip / .cbz / .pdf)");
  const seen = new Set();
  const out = [];
  for (const f of files) {
    if (!f || typeof f !== "object" || Array.isArray(f)) throw err(400, "bad_file", "files: objects with obj, size and kind");
    const obj = f.obj;
    if (typeof obj !== "string" || !OBJ_RE.test(obj)) throw err(400, "bad_object_name", "an object name is not f + digits or manifest");
    if (seen.has(obj)) throw err(400, "duplicate_object", "an object name is in the list twice");
    seen.add(obj);
    const kind = obj === "manifest" ? "manifest" : f.kind;
    if (kind !== "manifest" && !KINDS.includes(kind)) throw err(400, "bad_kind", "a file's kind is not page, archive or pdf");
    const size = f.size;
    if (!Number.isSafeInteger(size) || size < SEALED_MIN)
      throw err(400, "bad_file_size", "a file's size is not the size of a sealed file", { min: SEALED_MIN });
    if (size > sealedMax(kind, L, plan))
      throw err(413, "file_too_large", "a file is too big", { max_mb: plainMb(kind, L, plan) });
    out.push({ obj, size, kind });
  }
  const parts = out.filter((f) => f.kind !== "manifest");
  if (!seen.has("manifest")) throw err(400, "no_manifest", "the list of files has no manifest");
  if (!parts.length) throw err(400, "no_files", "add some page pictures (or a .zip / .cbz / .pdf)");
  if (parts.length > p.pagesPerJob + 20) throw err(413, "too_many_files", "too many files for one project", { max: p.pagesPerJob + 20 });
  const together = parts.reduce((sum, f) => sum + plainSize(f.size), 0);
  if (together > p.projectBytes)
    throw err(413, "project_too_large", "the files of this project are too big together; split the project",
      { max_mb: p.projectBytes / MB, mb: Math.ceil(together / MB) });
  const pictures = parts.filter((f) => f.kind === "page").length;
  if (pictures > p.pagesPerJob)
    throw err(413, "too_many_pages", "a project has more pages than your plan allows; split the project", { pages: pictures, max: p.pagesPerJob });
  return out;
}

/** The page's own page count (`pages` of the create body): a whole number, at least 1, at most the plan's. */
export function checkPageCount(n, L, plan, pictures = 0) {
  const p = L[plan] || L.free;
  if (!Number.isSafeInteger(n) || n < 1 || n < pictures)
    throw err(400, "bad_pages", "pages: the number of pages in the project");
  if (n > p.pagesPerJob)
    throw err(413, "too_many_pages", "a project has more pages than your plan allows; split the project", { pages: n, max: p.pagesPerJob });
  return n;
}
