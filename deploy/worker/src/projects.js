// SPDX-License-Identifier: AGPL-3.0-only
// The project routes of the encrypted cloud dialect (CONTRACT §5.2; DESIGN.md "Worker routes"). The Worker never holds a
// key: it stores the sealed blobs the page sends (the wrapped project key, the sealed title), presigns the sealed uploads
// and pictures, and passes each task's sealed envelope to the pipeline unopened, after checking its clear labels.
// State lives in R2: u/<user>/jobs.json (the list, kept by this Worker), ch/<user>/<job>/status.json (clear numbers and
// codes, written by the pipeline; the Worker writes the first one at the start), ch/<user>/<job>/key.json + meta.json
// (written here), everything else under ch/ sealed by the pipeline.
import { err, json, readJSON, redirect, logLine, NO_CACHE } from "./http.js";
import { checkFiles, checkPageCount, PAGE_EXT, extOf, sealedMax, plainMb, UPLOAD_TYPE, BASE_PAGES } from "./limits.js";
import { sendTask } from "./modal.js";
import { resolveOptions, settingsGet, favRead, quoteLimitOf } from "./userdata.js";
import { b64urlBytes, checkEnvelope, envelopeHash, checkWrappedKey, checkTitleEnc, isSrcEnc, ENVELOPE_AGE_S, ENVELOPE_AHEAD_S,
  ENVELOPE_BODY_MAX, KEYS_MAX, manyKeysErr } from "./blobs.js";
import { whoOn, billAt, billOf, billedOf, billedPages, holdFor, pagesIn, whoOf, startTarget, whoTarget, continueTarget,
  finishTarget, checkWhoN, cleanWho, cleanBill, hy4On, ratesWithHy4, hy4Pages, translatorOf, lightOn, askLangOn } from "./price.js";
import { boxOn, priceList, priceOf, cleanBx, chargeOf, lastCharge, cleanSeen, writeOff, roseOf, quoteOf, checkQuote, startCounts, restCounts,
  credits as boxCredits, fitPages, autoOf, asksLang, checkAuto, checkExtra, checkNext, extraHold, extraTerms, hy4Confirmed,
  againOf, fixCredits, checkFix, isV2 } from "./box.js";
import { monthStartIso, refundBlockErr } from "./ledger.js";
import { noFree } from "./freeguard.js";
import { openAsked, openFiles, waitTimes, openTask, openFailed, openDone, openFailedErr } from "./projfile.js";

export const ACTIVE = ["queued", "downloading", "waiting", "reading", "erasing", "translating", "lettering"];
export const FINAL = ["done", "failed", "stopped"];
// A project whose pages are prepared and wait for their words (the user's agent, the user) or for the Mix grid: at rest,
// not final. Edits are taken in it; its hold is settled when it is reached (price.js PRICE_BILL_AT = prepared).
export const AWAITING = "awaiting";
export const ID_RE = /^\d{8}-\d{6}_[a-z2-7]{6}$/;   // DESIGN.md: <yyyymmdd-hhmmss>_<6 random base32>
// the route's word -> the envelope's action (CRYPTO_FORMAT §9.2)
export const ACTIONS = { start: "start", resume: "continue", edit: "edit", redo: "redo" };
// (a project of the box rule, box.js: its row carries the marker `bx: 1` and its price list `price` from its creation
// on, both shown; `billed` = what the Worker last saw of its charge, kept here only; `auto` = the limit's budget its
// start holds, kept here only while that hold is open: shortErr counts it as held, it comes back; `hy4_ok` = {n, a}
// the boxes / signs confirmed at Hy4's rate, written at the switch to Gemma 4, kept here only: box.js hy4Confirmed;
// `hold_n` = the ledger's number of the hold that is open (jobs.holds), kept here only: a settle names it, so a read that
// saw an older hold never closes a newer one; null while a hold is being made, absent on older rows; `claim` =
// a random word, new with each task's claim of its project (takeEnvelope), kept here only; `settled_st` = {r, u, o: 1 when
// another task wrote it, otherTask} the rev and time of the status.json the project's last hold was settled on, kept
// here only: a status older than it never settles a hold, settledSt; `nt` = the deletion notice's mark {f, at, n, ok | end | late | over}, kept here only: notice.js;
// `mark` = {m, at, r: 1 for a redo} the project's present task: m = its envelope's hash, shortened, at = its task_at, kept
// here only: otherTask;
// `ao` = {at, w} a start's or task's place among the account's jobs at once while it is being sent, kept here only:
// reserveAtOnce; `open` = 1 | 2 a project file opened as this project, kept here only: projfile.js; `agreed` = {credits,
// up_to, auto} what a start that may ask for the page language was agreed at: the hold the page showed and the limit sent
// with it, told in the view while it asks; `answered` = it was asked and answered)
// `since` = the start of ⏳ Now's clock: a task's claim, set back by the time the project had been at work before it when it
// rested for an answer (its quote, its page language, lines), so the clock goes on where it stopped and never counts the
// wait. A row without one (its start, an older row): its task_at. The page gets it as `since` (sinceOf)
const INTERNAL = ["files", "task_at", "held", "started", "keyed", "seen", "released", "deleting", "billed", "auto", "hy4_ok",
  "hold_n", "claim", "settled_st", "light_task", "ao", "open", "agreed", "answered", "mark", "nt"];

const B32 = "abcdefghijklmnopqrstuvwxyz234567";

export function makeId(nowMs) {
  const d = new Date(nowMs);
  const p = (n, w = 2) => String(n).padStart(w, "0");
  const stamp = `${d.getUTCFullYear()}${p(d.getUTCMonth() + 1)}${p(d.getUTCDate())}-${p(d.getUTCHours())}${p(d.getUTCMinutes())}${p(d.getUTCSeconds())}`;
  const r = crypto.getRandomValues(new Uint8Array(6));
  return `${stamp}_${[...r].map((b) => B32[b & 31]).join("")}`;
}

const sinceOf = (row) => Number(row.since || row.task_at || 0);
const noProject = () => err(404, "no_project", "no such project");
const deletingErr = () => err(409, "deleting", "this project is being deleted");
export const busyErr = () => err(409, "busy", "this project is being worked on right now; ask again when it is done");

// ---------------------------------------------------------------- keys
export const rowsKey = (cx) => `u/${cx.user}/jobs.json`;
export const chKey = (cx, id, rel) => `ch/${cx.user}/${id}/${rel}`;
const inKey = (cx, id, name) => `in/${cx.user}/${id}/${name}`;

export async function readRows(cx) {
  const r = await cx.store.getJSON(rowsKey(cx));
  return Array.isArray(r) ? r.filter((x) => x && typeof x === "object" && ID_RE.test(x.id || "")) : [];
}

/** Change rows by id on the newest copy of the list (another tab may have added a project meanwhile); a change may be a
 * function of the row as it is in that copy. */
async function patchRows(cx, changes, { add, remove, tries } = {}) {
  return cx.store.update(rowsKey(cx), (cur) => {
    let rows = Array.isArray(cur) ? cur : [];
    if (remove) rows = rows.filter((r) => r.id !== remove);
    rows = rows.map((r) => (changes && changes[r.id] ? { ...r, ...(typeof changes[r.id] === "function" ? changes[r.id](r) : changes[r.id]) } : r));
    if (add) rows = [add, ...rows.filter((r) => r.id !== add.id)];
    return rows;
  }, tries);
}

/**
 * The account's plan and pages (ledger.js account), with the profile's plan the request read already (index.js). box:
 * the free allowance of the rule the project lives under (free credits for a box project, free pages for one of
 * the page rule, each counted apart); left out: the rule new projects get (BOX_BILLING).
 */
const accountOf = (cx, box) => cx.ledger.account(cx.user, cx.now(), cx.L, cx.plan,
  box === undefined ? undefined : box ? "credit" : "page");

async function getRow(cx, id) {
  if (!ID_RE.test(id || "")) throw noProject();
  const row = (await readRows(cx)).find((r) => r.id === id);
  if (!row) throw noProject();   // also another user's project: its row is not in this list
  return row;
}

// ---------------------------------------------------------------- status.json (clear: numbers and codes only)
const CODE_RE = /^[a-z0-9_]{0,40}$/;
const int = (v) => (Number.isSafeInteger(v) && v >= 0 ? v : 0);
const word = (v) => (typeof v === "string" && CODE_RE.test(v) ? v : "");

/** What the Worker passes on of a status.json: the contract's fields, each checked (anything else is dropped). */
export function cleanStatus(s) {
  if (!s || typeof s !== "object" || Array.isArray(s)) return null;
  const p = s.progress;
  return {
    v: 1, state: word(s.state) || "failed",
    progress: p && typeof p === "object" && Number.isFinite(p.step) && Number.isFinite(p.of) ? { step: p.step, of: p.of } : null,
    n_pages: int(s.n_pages), n_done: int(s.n_done), note_code: word(s.note_code), error_code: word(s.error_code),
    rev: int(s.rev), updated: Number.isFinite(s.updated) ? s.updated : 0,
    build: typeof s.build === "string" && /^[0-9A-Za-z._-]{0,64}$/.test(s.build) ? s.build : "",
    ...cleanWho(s),   // who_n, bill, agent_done, me_done: numbers, only when the GPU job wrote them (price.js)
    ...boxCounts(s),  // bx: the box rule's totals, only when the GPU job wrote them (box.js)
    // the GPU job's mark of a write while its task runs: such a status is never a rest (readProject)
    ...(s.open === 1 ? { open: 1 } : {}),
    // which task wrote it (status.json `task` {m, at}: otherTask); never goes to the page (readProject)
    ...(s.task && typeof s.task === "object" && MARK_RE.test(s.task.m) && int(s.task.at) > 0 ? { mark: { m: s.task.m, at: int(s.task.at) } } : {}),
  };
}

/**
 * The mark of a task: the first 24 hex letters of its envelope's hash. The row keeps its present task's (`mark`), and the
 * GPU job writes the mark of the task that writes into every status.json (`task.m`). A status with another mark is not
 * the present task's: an earlier task that came to its end late (it waited for a card, or was started again by Modal
 * after an interrupt) never ends the one that was sent since, whose hold would come back while it letters on. Only a task
 * that arrived (`task.at`, whole seconds) before the present one was claimed can be such an earlier one, so the present
 * task's own words are never taken for another's, whatever mark they have. Without a mark on either side (an older row,
 * an older GPU job, the Worker's own first status.json), or with one of another form, the times alone say it.
 */
const MARK_RE = /^[0-9a-f]{24}$/;
const markOf = (h, at, action) => ({ m: h.slice(0, 24), at, ...(action === "redo" ? { r: 1 } : {}) });
const otherTask = (row, st) => !!(row.mark && st && st.mark && st.mark.m !== row.mark.m
  && Number(row.mark.at) > 0 && Number(row.mark.at) === Number(row.task_at || 0)   // (a mark is its own task_at's only)
  && st.mark.at < Math.floor(row.mark.at));

function boxCounts(s) {
  const bx = cleanBx(s.bx, int(s.n_pages));
  return bx ? { bx } : {};
}

const statusOf = (state, extra = {}) => ({ v: 1, state, progress: null, n_pages: 0, n_done: 0, note_code: "", error_code: "",
  rev: 0, updated: 0, build: "", ...extra });

/**
 * The rev guard: the status.json a project's last hold was
 * settled on, as its row keeps it ({r: its rev or null, u: its updated}), or null (none yet, an older row). A status
 * read later that is older than it (a lower rev: the rev of the GPU job's writes never goes down; or the same rev and an
 * earlier time) is a write that landed after newer ones (a late PUT of an earlier write): never a rest, never a settle
 * (readProject).
 */
function settledSt(row) {
  const s = row && row.settled_st;
  if (!s || typeof s !== "object" || !(Number(s.u) > 0)) return null;
  return { r: Number.isSafeInteger(s.r) && s.r >= 0 ? s.r : null, u: Number(s.u), o: s.o === 1 };
}
function olderThanSettled(row, st) {
  const s = settledSt(row);
  if (!s || !st) return false;
  // the rev first (the GPU job's never goes down, whatever the clocks of its containers say); the time within one rev
  const r = Number.isSafeInteger(st.rev) && st.rev >= 0 ? st.rev : null;
  if (s.r !== null && r !== null && r !== s.r) return r < s.r;
  return Number(st.updated || 0) < s.u;
}
// (the hold settled last was this task's own, written after its claim: the task has ended)
const settledSinceTask = (row) => { const s = settledSt(row); return !!s && !s.o && s.u > Number(row.task_at || 0); };

function busy(cx, row, st) {
  const now = cx.nowS();
  const grace = cx.L.taskGraceMinutes * 60;
  // a write older than the status this project's last task was settled on, with no task claimed since: that task has
  // ended, nothing runs (the rev guard: neither the task's grace nor an `open` mark of the old write keeps it busy)
  if (olderThanSettled(row, st) && settledSinceTask(row)) return false;
  // no write of the pipeline since the last task (the Worker's own first status.json counts as none): the grace time only
  if (row.task_at && (!st || Number(st.updated || 0) <= row.task_at)) return now - row.task_at < grace;
  // ... nor when what was written since is another task's (its mark), until this one's hold was settled
  if (otherTask(row, st) && !settledSinceTask(row) && now - row.task_at < grace) return true;
  // (a write the GPU job marked open, whatever state it names: its task has not ended)
  return !!(st && (ACTIVE.includes(st.state) || st.open === 1) && now - Number(st.updated || 0) < cx.L.activeMinutes * 60);
}

/** Before the start: waiting for the uploads; 20 minutes without a start (the PUT links live 15; both longer for some
 * projects: projfile.js waitTimes): upload_incomplete. */
function unstarted(cx, row) {
  if (cx.nowS() - Number(row.created || 0) > cx.L.uploadWaitSeconds * waitTimes(row, cx.L))
    return statusOf("failed", { n_pages: int(row.n_pages), error_code: "upload_incomplete", updated: row.created });
  return statusOf("queued", { n_pages: int(row.n_pages), note_code: "waiting_uploads", updated: row.created });
}

/**
 * ⏳ A task that waits for a free GPU: the GPU job has written nothing since the task's claim (`task_at`) for
 * gpuWaitSeconds (limits.js, 30). A free card runs the job's method 2.4 - 6.2 s after the start endpoint's call and its
 * first write ("opening") follows at once (modal_app.py GPU, measured 2026-12-11; one cold start in nine took 56 s,
 * while two L40S were asked for at that moment): a task still unwritten after that waits in Modal's queue, all
 * max_containers GPU containers busy, or for Modal to find a card. Not a 🪶 light task (its claim marks the row
 * `light_task`, lightOf): that one runs on a processor-only container. No place in line: Modal tells none, and nothing
 * here keeps a list of the tasks that wait for a card (the GPU job gives up after pipeline.MAX_WAIT: queue_timeout).
 */
const gpuWaits = (cx, row) => Number(row.task_at || 0) > 0 && !row.light_task
  && cx.nowS() - Number(row.task_at) >= cx.L.gpuWaitSeconds;

/** -> {status (the clear state the page sees), busy, final} */
async function readProject(cx, row) {
  if (!row.started) {
    const out = unstarted(cx, row);
    return { status: out, busy: false, final: FINAL.includes(out.state), settle: FINAL.includes(out.state) };
  }
  const st = cleanStatus(await cx.store.getJSONOrNull(chKey(cx, row.id, "status.json")));
  // rule (c) of the Hy4 switch: the boxes confirmed at Hy4's rate (all of them while it translates; the row's count after)
  if (st && st.bx) st.bx = hy4Confirmed(st.bx, translatorOf(row.options) === "hy4" ? true : row.hy4_ok);
  const isBusy = busy(cx, row, st);
  const before = !st || Number(st.updated || 0) <= row.task_at;   // no write since the last task
  const other = otherTask(row, st);
  const sinceTask = before || (other && !settledSinceTask(row));   // the pipeline has not written since the last task
  let out = st || statusOf("queued", { n_pages: int(row.n_pages), updated: row.task_at });
  if (out.mark) { const { mark: _mark, ...rest } = out; out = rest; }
  // a task was sent and the pipeline has not written yet: not "done" any more (the page keeps polling)
  if (isBusy && row.task_at && sinceTask && !ACTIVE.includes(out.state))
    out = { ...out, state: "queued", note_code: "starting", error_code: "" };
  if (isBusy && sinceTask && out.state === "queued" && !out.note_code) out = { ...out, note_code: "starting" };
  // ... and once it has waited longer than a free card takes: it waits for one (gpuWaits; the page: "Waiting for a free GPU")
  if (isBusy && sinceTask && out.state === "queued" && out.note_code === "starting" && gpuWaits(cx, row))
    out = { ...out, note_code: "gpu_wait" };
  // A status the GPU job wrote while its task still runs (its `open` mark) is never a rest, whatever state
  // it names (an older pipeline wrote job.json's resting state there): the task's hold is not settled on it, and the
  // page keeps polling. The mark itself never goes to the page.
  const open = !before && !!(st && st.open === 1);
  if (out.open) { const { open: _open, ...rest } = out; out = rest; }
  if (isBusy && open && !ACTIVE.includes(out.state)) out = { ...out, state: "queued", note_code: "starting", error_code: "" };
  // the rev guard: a status older than the one the last hold was settled on (olderThanSettled) is a late write
  // of an earlier one, never a result, whatever state it names: once nothing runs (the task's grace time over; or at
  // once, when the task it is older than has settled since) it is no rest, and its counts settle nothing (boxCharge:
  // the hold is settled as the Worker last saw the project). No news: it landed after the task's own end; never picked
  // up: nothing of the task since its claim. (A status from before the claim that is not older than the settled one is
  // the project's latest word: a task never picked up rests as it says; nothing here can tell it from a
  // replay of itself.)
  const stale = !!st && olderThanSettled(row, st);
  if (!isBusy && stale) {
    const ended = settledSinceTask(row);
    out = { ...out, state: "failed", note_code: "", error_code: sinceTask && !ended ? "not_picked_up" : "no_news" };
  }
  // active, and nobody has written for a long time: never picked up, or the container died without its `finally`
  if (!isBusy && (ACTIVE.includes(out.state) || open))
    out = { ...out, state: "failed", note_code: "", error_code: out.error_code || (sinceTask ? "not_picked_up" : "no_news") };
  // a task that never wrote a word, its grace time over (the marks tell it: the GPU job runs nothing and writes nothing for
  // a task that waited too long for a card): the project rests as it was, and the page is told in the words of a task that
  // came to nothing. One that waits for an answer keeps its question (the answer can be given again)
  if (!isBusy && before && other && !settledSinceTask(row)) {
    if (out.state === "done") out = { ...out, note_code: row.mark.r ? "redo_failed" : "edit_failed", error_code: "not_picked_up" };
    else if (FINAL.includes(out.state)) out = { ...out, note_code: "", error_code: "not_picked_up" };
  }
  // unreadable: a started project without a status.json the Worker can read (the Worker writes one before every first
  // task): its page counts are not known, so its hold is settled as wholly used
  const final = FINAL.includes(out.state) && !isBusy;
  // settle: the hold of the last task is settled now. At a final state; and at the waiting state, where every page the
  // task could reach is prepared and billed (with PRICE_BILL_AT = lettered the hold stays through the wait instead,
  // until the project's keep time is over)
  const waits = out.state === AWAITING && !isBusy;
  const kept = expiredRow(cx.L, row, cx.nowS());
  // (a project of the box rule rests in the waiting state at its quote: the reading is done, and its hold is settled)
  return { status: out, busy: isBusy, final, settle: final || (waits && (!!row.bx || billAt(cx.env) === "prepared" || kept)),
    unreadable: !st, stale, other: other && sinceTask };
}

/**
 * Settle a project's hold from its own status.json, never from the list row (only a read brings the row's n_done up to
 * date). A started project whose status cannot be read is settled with every page it holds counted as used.
 */
export async function settleHeld(cx, row, rc) {
  const r = rc || (await readProject(cx, row));
  if (row.bx) return settleBox(cx, row, r);
  if (row.started && r.unreadable) return cx.ledger.settleAllHeld(cx.user, row.id, cx.now(), cx.L);
  // the billed pages of the project so far (price.js): its lettered pages, or what its `bill` costs at the rates
  return cx.ledger.settle(cx.user, row.id, billedOf(r.status, cx.env), cx.now(), cx.L);
}

/**
 * The settle of a project of the box rule: the ledger is told the project's whole credits so far, priced from the counts
 * of its own status.json under its own price list (box.js chargeOf). The reading of the pages its status counts as
 * failed is left out and comes back. A started project whose status cannot be read is charged as the Worker
 * last saw it (box.js lastCharge: nothing more is taken, the rest of the hold comes back) and an alarm line is logged:
 * only the GPU job writes status.json, so an unreadable one is never the user's doing.
 */
async function settleBox(cx, row, r) {
  const c = boxCharge(cx, row, r);
  // (the hold this row knows of: a settle from a read that saw an older one leaves a newer hold open)
  const n = holdNumber(row);
  if (c.lost) {
    // Never a give-back from the row's record here: the ledger was told the failed pages' reading when the record was
    // written, and a settle whose row write was lost (a call cut short, the sweep after its files went) has told it
    // newer counts than the record holds. So what is held comes back, and what was charged stays.
    const stale = !!r.stale && !r.unreadable;
    const s = await cx.ledger.settleCredits(cx.user, row.id, c.credits, c.pages, c.boxes, false, false, n, c.flat);
    // (the line only when a hold was open: with nothing held, nothing was decided from the record)
    if (s.settled) logLine(stale ? "alarm: box status older than its task, settled as last seen" : "alarm: box status unreadable, settled as last seen", cx.user, row.id);
    return s;
  }
  if (c.bare) logLine("alarm: box project without counts", cx.user, row.id);
  if (c.fell) logLine("alarm: box counts fell", cx.user, row.id);
  // the GPU job found the confirm's sealed numbers different from the clear ones the Worker held credits for
  // (a paid edit refused so, note_code edit_failed, is no alarm: the Worker cannot know a page's count, so the page
  // may have changed since it was priced, e.g. in another tab; nothing was billed and the hold comes back)
  if (r.status.error_code === "quote_changed" && r.status.note_code !== "edit_failed")
    logLine("alarm: confirm refused by the GPU job", cx.user, row.id);
  doneBackAlarm(cx, row, r.status, c);
  return cx.ledger.settleCredits(cx.user, row.id, c.credits, c.pages, c.boxes, c.back, false, n, c.flat);
}

/**
 * A done project whose status gives a reading back now (its failed pages, bx.rf, lower the charge below the last one the
 * ledger was told): no run of the GPU job ends done with a page it failed unlettered (the mark goes when the page is
 * lettered), so the give-back is the status's word alone: one alarm line. Marked pages a run left hidden were
 * given back when that run was settled: they do not lower the charge, and say nothing.
 */
function doneBackAlarm(cx, row, st, c) {
  if (st.state === "done" && c.back && row.billed && c.credits < lastCharge(row.billed).credits)
    logLine("alarm: box failed pages given back on a done project", cx.user, row.id);
}

/**
 * A box project's charge as its page shows it and its row keeps it (display = ledger): the failed pages'
 * reading (bx.rf) is left out only once the ledger is told so, at a settle (rc.settle). While the status is not settled
 * (a task running, or in its grace time with a status older than the task), a reading that would come back leaves the
 * charge at what the ledger holds, the row's last charge; the settle that follows gives it back.
 */
function shownCharge(row, rc, c) {
  if (c.lost || !c.back || rc.settle || !row.billed) return c;
  const was = lastCharge(row.billed);
  if (c.credits >= was.credits) return c;
  return { ...c, credits: was.credits, pages: was.pages, boxes: was.boxes, back: was.back, seen: cleanSeen(row.billed) };
}

/** The ledger's number of the hold a row knows of (`hold_n`), or null: not known (an older row, a hold being made). */
const holdNumber = (row) => (Number.isSafeInteger(row.hold_n) && row.hold_n > 0 ? row.hold_n : null);

/**
 * What a box project is charged so far, as its settle tells the ledger: from its status (box.js chargeOf), or, for a
 * started project whose status cannot be read, as the Worker last saw it (lastCharge; lost: true). `credits` = the
 * net (what the ledger holds), `gross` = what the counts cost (every hold is sized from it: new work only).
 * Only a task that holds credits moves the counts behind the price (box.js). So while nothing is held, counts that cost
 * more than the row's record of the last settle were paid by no hold (rose: true): they are written off (the
 * record's w grows by their price, so the net stays what the ledger holds), and since every later hold is sized from
 * the gross, no later hold or settle ever takes them. The rise is tested before any reading that comes back (box.js
 * roseOf): a page marked failed in the same status gives its reading back beside it, never masks it. back: that
 * reading may go into the charge and the record now (afterRead's settled status, told to the ledger with it); else
 * the charge stays what the ledger holds.
 * r = readProject's answer for the row.
 */
function boxCharge(cx, row, r, back = false) {
  // (a stale status, the rev guard: its counts are an earlier write's, so the project is as the Worker last saw it)
  if (row.started && (r.unreadable || r.stale)) return { ...lastCharge(row.billed), bare: false, fell: false, seen: null, lost: true, rose: false };
  const c = chargeOf(r.status, priceOf(row, cx.env), row.billed);
  const up = !row.held && row.billed ? roseOf(c, row.billed, back) : { rise: 0 };
  if (up.rise > 0) {
    const s = up.seen, gross = s.c - s.rc, w = s.w || 0;   // (cleanSeen's form: w only when above 0)
    return { ...c, credits: Math.max(0, gross - w), gross, w, pages: s.p - s.rp, boxes: s.b, back: s.rc > 0,
      seen: s, lost: false, rose: true };
  }
  return { ...c, lost: false, rose: false };
}

/**
 * The row's record after a settle of its hold (r = the ledger's answer): credits the hold did not cover (r.over; the
 * settle's alarm line said so) were not charged, and they are written off: the net stays what the ledger
 * holds, and no later hold or settle takes them.
 */
const seenAfter = (seen, r) => (seen && r && r.over > 0 ? writeOff(seen, r.over) : seen);

/**
 * Nothing ran for the hold that is open: all of it comes back; what the project was charged before stays. n = the
 * number of the hold this call made (the ledger's): only that one is closed.
 */
const settleNothing = (cx, row, n = null) => (row.bx ? cx.ledger.settleCredits(cx.user, row.id, 0, null, null, false, false, n)
  : cx.ledger.settle(cx.user, row.id, 0, cx.now(), cx.L));

/**
 * Settle the hold the ledger has open for one project (box: the rule it lives under is the ledger's own word, jobs.unit),
 * from the project's own status.json. A project in the list that never started and has no status.json had no task sent (the
 * first status.json is written before it): nothing was lettered. Any other hold without a readable status (row null: a
 * project missing from the list) is settled as wholly used.
 */
async function settleOpen(cx, id, box, row) {
  // (held: the ledger says so, whatever the row says; whichever hold is open is closed: hold_n null)
  const as = { ...row, id, bx: box ? 1 : undefined, held: true, hold_n: null };
  if (row && row.started) return settleHeld(cx, as);
  const st = await cx.store.getJSONOrNull(chKey(cx, id, "status.json"));
  Object.assign(as, { started: 1, task_at: 0 });
  return row && !st ? settleNothing(cx, as) : settleHeld(cx, as);
}

/** Settle every hold the ledger has for the user, also of projects that are not in the list (the account's deletion). */
export async function settleAllHolds(cx) {
  const rows = new Map((await readRows(cx)).map((r) => [r.id, r]));
  for (const { id, box } of await cx.ledger.heldUnits(cx.user))
    if (ID_RE.test(id || "")) await settleOpen(cx, id, box, rows.get(id) || null);
}

/** Before lettered pages are handed out (objects, file): a held project that has ended is settled first, as a read does. */
async function settleIfEnded(cx, row) {
  if (!row.held) return;
  const ch = await afterRead(cx, row, await readProject(cx, row));
  if (ch) await patchRows(cx, { [row.id]: ch });
}

/** What a read teaches the list row; and the pages held for a project are settled the first time it is seen final. */
async function afterRead(cx, row, rc) {
  const s = rc.status;
  const ch = {};
  if (row.state !== s.state) ch.state = s.state;
  if (s.n_pages && row.n_pages !== s.n_pages) ch.n_pages = s.n_pages;
  if (row.n_done !== s.n_done && row.started) ch.n_done = s.n_done;
  // the codes too (clear words only), so the list says why a project failed without it being opened first
  if (row.error_code !== s.error_code) ch.error_code = s.error_code;
  if (row.note_code !== s.note_code) ch.note_code = s.note_code;
  if (openDone(row, s, rc.busy) && !rc.unreadable && !rc.stale) ch.open = 2;   // (a project file: opened, projfile.js)
  let settled = null;
  if (row.held && rc.settle) {
    settled = await settleHeld(cx, row, rc);
    // open: the ledger holds a newer hold than this row knew of (another call's, made since this row was read): it was
    // left as it is, and so is the row: its newer copy is that call's, and this read's status is older than its task
    //
    if (settled && settled.open) return null;
    ch.held = false;
    if (row.auto) ch.auto = 0;
    // the rev guard: the status this hold was settled on (a status older than it never settles one; a stale or missing
    // one is not recorded)
    if (!rc.stale && !rc.unreadable && Number(s.updated) > 0)
      ch.settled_st = { r: Number.isSafeInteger(s.rev) && s.rev >= 0 ? s.rev : null, u: Number(s.updated), ...(rc.other ? { o: 1 } : {}) };
  }
  // a box project: what its counts cost is kept in the row (the charge never falls below it but for the failed pages'
  // reading, and a status that cannot be read later is settled with it; a stale one, the rev guard, teaches it nothing)
  if (row.bx && row.started && !rc.unreadable && !rc.stale) {
    const c = boxCharge(cx, row, rc, !!rc.settle);
    if (c.rose) {
      // counts that cost more with nothing held (boxCharge): written off in the record, with one alarm line. Only when
      // the ledger has no hold open: the row is a snapshot, and a task's hold opened since pays for its counts itself
      // (idle: the net is what the ledger holds already, but for a reading that comes back in the same settled status,
      // given back beside the rise)
      const r = await cx.ledger.settleCredits(cx.user, row.id, c.credits, c.pages, c.boxes, c.back, true, null, c.flat);
      if (!r.open) {
        logLine("alarm: box counts rose without a hold", cx.user, row.id);
        doneBackAlarm(cx, row, s, c);
        ch.billed = c.seen;
      }
    } else {
      // with nothing held and the project at rest, a reading that comes back (pages marked as failed since the last
      // settle) is told to the ledger now: no hold is needed to give credits back. idle: a hold that a task opened since
      // this row was read is left alone (the row is a snapshot; that task's own settle gives the reading back). Then the
      // record is not written either: should that task not be sent (its hold closed with nothing used), the next read
      // still finds the reading to give back
      let open = false;
      if (!row.held && row.billed && rc.settle && c.back && c.credits < lastCharge(row.billed).credits) {
        doneBackAlarm(cx, row, s, c);
        open = (await cx.ledger.settleCredits(cx.user, row.id, c.credits, c.pages, c.boxes, true, true, null, c.flat)).open;
      }
      // (a reading the ledger was not told of yet stays out of the record: it is given back when the status is settled)
      const seen = seenAfter(shownCharge(row, rc, c).seen, settled);
      if (!open && JSON.stringify(seen) !== JSON.stringify(row.billed || null)) ch.billed = seen;
    }
  }
  // a project whose uploads never arrived: anything held for it (a start cut short between hold and list) comes back
  if (!row.started && s.error_code === "upload_incomplete" && !row.released) {
    // a status.json means the task was sent (the first one is written before it): settled from it once it has ended;
    // none: nothing ran, all of it comes back
    const sent = (await cx.store.getJSONOrNull(chKey(cx, row.id, "status.json"))) !== null;
    const asStarted = { ...row, started: 1, task_at: 0 };
    const rs = sent ? await readProject(cx, asStarted) : null;
    // (a box project rests at its quote too. It is charged for nothing here: its row never became a started one, so
    // the person cannot open it, confirm its quote or continue it)
    const ended = sent && (row.bx ? rs.settle : rs.final);
    if (!sent || (ended && row.bx)) await settleNothing(cx, row);
    else if (ended) await settleHeld(cx, asStarted, rs);
    if (!sent || ended) ch.released = true;
  }
  return Object.keys(ch).length ? ch : null;
}

function publicRow(row) {
  const out = {};
  for (const [k, v] of Object.entries(row)) if (!INTERNAL.includes(k)) out[k] = v;
  out.title_enc = row.title_enc ?? null;
  out.n_pages = Number(row.n_pages || 0);
  out.n_done = Number(row.n_done || 0);
  out.error_code = word(row.error_code);
  out.note_code = word(row.note_code);
  out.since = sinceOf(row);
  if (row.deleting) out.deleting = 1;   // (a deletion cut short: the page says it and asks for it once more)
  return out;
}

/**
 * A project row past its keep time: older than keepDays + 1 days (strictly), counted from its creation; the extra day
 * is the clock-skew margin over the page's date (created + keepDays). A row without a usable `created` counts as
 * expired. The one rule of the list read and the daily sweep (sweep.js).
 */
export const expiredRow = (L, row, nowS) => nowS - Number(row.created || 0) > (L.keepDays + 1) * 86400;

/**
 * The daily sweep (sweep.js) on an expired project: a held one is read and settled exactly as the user's next list
 * read would settle it (afterRead, from its own status.json). -> true when nothing is held for it any more (it may go),
 * false while it is still at work (tomorrow again).
 */
export async function settleExpired(cx, row) {
  if (!row.held) return true;
  const ch = await afterRead(cx, row, await readProject(cx, row));
  return !!ch && ch.held === false;
}

/** The daily sweep: a project file that did not open (its upload never came whole, or its task failed) and that nothing
 * works on. An hour after its last sign at the earliest: the page that opened it says why first, and deletes it. */
export async function openLeft(cx, row) {
  if (row.open !== 1 || row.held || cx.nowS() - Math.max(Number(row.task_at || 0), Number(row.created || 0)) < 3600) return false;
  const rc = await readProject(cx, row);
  return !rc.busy && rc.status.state === "failed" && !rc.unreadable;
}

/**
 * The deletion notice (notice.js): does the project rest with a finished result now? The page's rule for the countdown
 * and the red marks (web/cloud.js keepDue: state done, nothing at work). Nothing is written. A row that says done: yes
 * (every task route writes "queued" into the row before its task, so "done" there means no task since); failed,
 * stopped or awaiting: no (only a new task changes that, and it writes "queued" first); never started, or being deleted:
 * no; a row that still says queued or a working state (nobody opened the list since): its own status.json decides, read
 * as the list reads it (readProject: done and nothing at work). -> {done, reads (R2 reads made: 0 or 1)}
 */
export async function restsDone(cx, row) {
  if (row.deleting || !row.started) return { done: false, reads: 0 };
  if (row.state === "done") return { done: true, reads: 0 };
  if (row.state && !ACTIVE.includes(row.state)) return { done: false, reads: 0 };
  const rc = await readProject(cx, row);
  return { done: rc.status.state === "done" && !rc.busy, reads: 1 };
}

// ---------------------------------------------------------------- GET /api/projects
export async function list(cx) {
  const now = cx.nowS();
  let rows = await readRows(cx);
  const expired = rows.filter((r) => expiredRow(cx.L, r, now) && !r.held).map((r) => r.id);
  // an expired project's files go with its row: the store's lifecycle rule counts from each file's own last write, so a
  // page lettered again or a drawing saved late would stay up to keepDays longer, with no row left to delete it by
  for (const id of expired) {
    if (!ID_RE.test(id || "")) continue;
    try { await Promise.all([cx.store.deletePrefix(`ch/${cx.user}/${id}/`), cx.store.deletePrefix(`in/${cx.user}/${id}/`)]); }
    catch (e) { /* the lifecycle rule removes what is left */ }
  }
  const changes = {};
  for (const r of rows) {
    if (expired.includes(r.id)) continue;
    // a finished one needs no reading; a failed row written before the rows carried the codes is read once for them
    if (!(r.held || ACTIVE.includes(r.state) || !r.state || (!r.started && !r.released)
      || (r.state === "failed" && r.error_code === undefined))) continue;
    const ch = await afterRead(cx, r, await readProject(cx, r));
    if (ch) changes[r.id] = ch;
  }
  if (expired.length || Object.keys(changes).length) {
    rows = await cx.store.update(rowsKey(cx), (cur) =>
      (Array.isArray(cur) ? cur : []).filter((r) => !expired.includes(r.id)).map((r) => (changes[r.id] ? { ...r, ...changes[r.id] } : r)));
  }
  const jobs = rows.filter((r) => ID_RE.test(r.id || "")).sort((a, b) => (a.id < b.id ? 1 : -1)).map(publicRow);
  return json({ jobs, current: null, queue: [] }, 200, NO_CACHE);
}

// ---------------------------------------------------------------- GET /api/projects/{id}
export async function detail(cx, id) {
  const row = await getRow(cx, id);
  const rc = await readProject(cx, row);
  const ch = await afterRead(cx, row, rc);
  if (ch) await patchRows(cx, { [row.id]: ch });
  const [key, hasDetail] = await Promise.all([
    cx.store.getJSON(chKey(cx, row.id, "key.json")),
    row.started ? cx.store.exists(chKey(cx, row.id, "detail.enc")) : false,
  ]);
  const det = hasDetail
    ? { url: await cx.store.getUrl(chKey(cx, row.id, "detail.enc"), cx.L.fileSeconds, cx.now()), expires: cx.L.fileSeconds }
    : null;
  const now = { ...row, ...(ch || {}) };
  // (the account is read only where the next hold depends on it: an unknown page count or a limit, nothing read yet)
  const again = !!row.bx && startAgain(cx, now, rc.status);
  const means = row.bx && !rc.busy && (again || boxUpTo(cx, now, rc.status)) ? await boxMeans(cx, now, null, again) : null;
  // (B5: the ledger is asked only for a started project whose row was made before this month: its first hold, the
  // ledger's start, cannot be earlier than the row)
  const old = means ? means.old : row.bx && row.started && !rc.busy && createdBefore(cx, row)
    ? await boughtOnly(cx, row) : false;
  // (a project that came with a file: is a free text box one of the account's pages of the day, or has it its price now?)
  const own0 = !!row.bx && now.open === 2 && !rc.busy && await ownNone(cx, row.id);
  return json({
    ...rc.status, id: row.id, created: row.created, since: sinceOf(row), options: row.options, title_enc: row.title_enc ?? null,
    reader: row.reader || { rtl: !!(row.options || {}).rtl, strip: false }, key: key || null, detail: det, ...(row.deleting ? { deleting: 1 } : {}),
    ...(row.bx ? { box: { ...boxView(cx, now, rc, means, old), ...(own0 ? { own0: 1 } : {}) } } : {}),
  }, 200, NO_CACHE);
}

/**
 * What the page shows of a box project's money (numbers only):
 *   price {read, box, art}   the project's own price list
 *   credits, pages, boxes    charged so far (the ledger's number: credits written off left out), with the pages
 *                            read and the box units behind it
 *   quote                    {n, a, new, new_a, read, credits, parts[, pct][, round]} while the project waits for its
 *                            quote's confirm (the confirm sends n, a and credits back; the page shows the lines `parts`
 *                            in whole credits that add up to credits: box.js quoteOf), else null
 *   failed_pages             pages whose reading is not charged while they stay unfinished
 *   next                     {credits, up_to} what a ▶ Start (a project not started yet) or a ▶ Continue would hold now
 *                            (boxStartHold / boxContinueHold, the numbers the task holds); up_to: of a project whose page
 *                            count the Worker cannot know and of which no page was read, the pages that hold is for (the
 *                            page says "up to {up_to} pages"; 0: the click would be refused for lack of credits, and
 *                            credits = what it needs, as its 402 says), else null. Of a known page count: the reading of
 *                            the project's pictures, which is what the start holds. null where there is nothing to start
 *                            or continue, and where every page is lettered (a run that was stopped or cut off after its
 *                            last page): a ▶ Continue then only closes the project, so it holds nothing
 *   limit                    (left out: none) beside the `next` of a ▶ Continue that is its start again (startAgain): the
 *                            budget for the text boxes it holds with it, as the start did (the saved limit, or what the
 *                            credits leave). The page says it and sends it as quote_auto, sealed and in the clear
 *   extra                    {base, per} of a lettered project at rest (else null): what a paid edit of k boxes holds,
 *                            max(0, ceil((base + per x k) / 100) - credits) (box.js extraTerms); the edit sends
 *                            extra {n: k, credits: that}. k = the page's boxes beyond its room after the edit, from the
 *                            page's own numbers (detail.enc)
 *   agreed                   🈯 {credits, up_to, auto} while the project asks for its page language: what its start was
 *                            agreed at (the page says the price of the answer, `next`, only where it differs; the answer
 *                            takes at most that limit)
 *   old                      true (else absent): a project started in an earlier month (UTC) whose quote / next / extra
 *                            holds bought credits only (design §6); the page says so and shows those
 *   own0                     1 (else absent; detail adds it): a project that came with a project file, and none of the
 *                            account's pages of the day is left (ownNone): one more text box on a page that came with
 *                            the file has its price
 * means = boxMeans' answer, needed (and read by detail) only where up_to or limit applies (boxUpTo, startAgain).
 */
function boxView(cx, row, rc, means = null, old = false) {
  const st = rc.status;
  const price = priceOf(row, cx.env);
  const c = boxCharge(cx, row, rc);
  const sh = shownCharge(row, rc, c);   // (what it shows: what the ledger holds, every hold from c.gross)
  const hy4 = translatorOf(row.options) === "hy4";
  const total = st.n_pages || Number(row.n_pages || 0);
  // (every hold is sized from the gross: what was written off never reaches the price of new work)
  const quote = rc.busy ? null : quoteOf(st, price, total, hy4, c.gross);
  let next = null;
  let nextSwitch = null;
  let limit = 0;
  if (!row.started) {
    if (st.state !== "failed") {
      // (a known page count: the reading of its pictures, which needs no account; else detail read `means`: boxUpTo)
      const h = means ? boxStartHold(cx, row, means.plan, means.available, total, means.aside) : null;
      next = h ? nextOf(h) : { credits: row.open ? 0 : readHold(price, row.options, knownPages(cx, row) || total), up_to: null };
    }
  } else if ((FINAL.includes(st.state) || asksLang(st)) && !rc.busy && !openFailed(row, st) && (asksLang(st) || !(total > 0 && st.n_done >= total))) {
    // the very hold boxTask makes (without `means` the count is known or a page was read: no account needed)
    const at = (y) => boxContinueHold(cx, row, st, c.gross, y, means ? means.plan : null, means ? means.available : Infinity, means ? means.aside : 0);
    const h = at(hy4);
    next = nextOf(h);
    if (means && !h.short && whoOf(row.options) === "app") limit = Math.max(0, Math.min(means.aside, means.available - h.hold));
    if (hy4 && hy4On(cx.env) && !asksLang(st)) nextSwitch = nextOf(at(false));   // the Hy4 -> Gemma 4 switch holds at Gemma 4's rate
  }
  // (the page computes ceil((base + per x k) / 100) - credits, and credits is the net: the credits written off fold into
  // base, so that the page's number is the Worker's extraHold from the gross. Only the write-off the net applied:
  // gross - net = min(w, gross), as the net stops at 0; all of w would show less than the hold)
  const terms = row.started && !rc.busy && st.state !== AWAITING && total > 0 && st.n_done >= total
    ? extraTerms(st.bx || null, price, hy4) : null;
  const extra = terms ? { base: terms.base - 100 * (c.gross - sh.credits), per: terms.per } : null;
  // old: a project started in an earlier month (UTC): its holds take bought credits only (design §6: a project
  // counts to the month it was started in), and the page says so before the yes. Only where something can be held
  // (pricing v2: setup and fix too, the fixed setup of a job and of a fix: the page prices a fix from them, box.js
  // fixCredits, and sends that number back with the fix)
  return { price: { read: price.read, box: price.box, art: price.art, ...(isV2(price) ? { setup: price.setup, fix: price.fix } : {}) },
    credits: sh.credits, pages: sh.pages, boxes: sh.boxes,
    quote, failed_pages: sh.back && sh.seen ? sh.seen.rp : 0, next, ...(limit > 0 ? { limit } : {}), next_switch: nextSwitch, extra,
    ...(asksLang(st) && row.agreed ? { agreed: row.agreed } : {}), ...(old && (quote || next || extra) ? { old: true } : {}) };
}

/** The clear `bx` of a box project's task: 2 for a project of pricing v2 (its price list v 2), else 1. */
const bxOf = (row, env) => (isV2(priceOf(row, env)) ? 2 : 1);

/** boxView's `next` of an unknown page count: what the hold is for, or up_to 0 with what the refused click needs. */
const upToView = (h) => (h.short ? { credits: h.need, up_to: 0 } : { credits: h.hold, up_to: h.up_to });

/**
 * The `next` numbers of a start / ▶ Continue hold (boxStartHold / boxContinueHold): the view shows them, and the task
 * sends them back (point 1 A), so the view and the check are the same function. A known count: {hold, null}.
 */
const nextOf = (h) => (h.up_to !== null ? upToView(h) : { credits: h.hold, up_to: null });

/**
 * Point 1 A: a start or ▶ Continue of a box project holds only the numbers the page showed for it. The clear `next`
 * {credits, up_to} must be what the Worker would hold now (another project held or ended since the view, the
 * project's charge moved), else 409 hold_changed with the current numbers (the page asks again); left out: the same.
 */
function sameNext(cx, row, asked, want, action) {
  if (asked && asked.credits === want.credits && asked.up_to === want.up_to) return;
  logLine("task refused hold_changed", cx.user, row.id, action);
  throw err(409, "hold_changed", "what this holds changed since it was shown: look at the new numbers", want);
}

/**
 * The price a person said yes to with this request: {asked, agreed} = the price question it answers and the most they
 * agreed to, read from the request's own fields alone, never from what the Worker counted. The ledger holds nothing
 * without it and nothing above it (ledger.js _holdRpc, schema.sql hold_credits and the ledger table's check), so a wrong
 * sum here, on the page or in the GPU job can never become a charge nobody agreed to.
 * null = a step of the free group: it can never hold a credit. That is every step not named here: ↶ ↷ (`free`: a
 * marked move, also when the switch LIGHT_RUN sends it to the GPU class), 🪶 hide / show / delete a page and the style
 * note (`free` too), and an edit or a redo sent without a price.
 *   start               next (the reading + the setup the page showed) + auto (the limit the person sent with this start)
 *   continue            quote: the quote confirmed; else next: ▶ Continue, or the switch to Gemma 4 (`change`), or the
 *                       answer to the page-language question (`answer`): what the start held, with its auto, as a start;
 *                       so does a ▶ Continue with a limit (the start again: startAgain)
 *   edit / redo         extra (a paid edit), fix (pages lettered again), or both in one question
 */
export function yesOf(action, { free, next, auto, quote, change, answer, extra, fix } = {}) {
  if (free) return null;
  if (action === "start") return next ? { asked: "start", agreed: next.credits + (auto || 0) } : null;
  if (action === "continue") {
    if (quote) return { asked: "quote", agreed: quote.credits };
    if (answer || (auto > 0 && !change)) return next ? { asked: "start", agreed: next.credits + (auto || 0) } : null;   // 🈯 (the start's own question)
    return next ? { asked: change ? "switch" : "continue", agreed: next.credits } : null;
  }
  if (extra && fix) return { asked: "extra_fix", agreed: extra.credits + fix.credits };
  if (extra) return { asked: "extra", agreed: extra.credits };
  return fix ? { asked: "fix", agreed: fix.credits } : null;
}

/** Was no page of this box project read yet (one that asks for its page language opened some)? */
const noneRead = (st) => !asksLang(st) && !(st.bx && st.bx.rd.app + st.bx.rd.agent + st.bx.rd.me + st.bx.rd.choose > 0);

/** Does a box project's next hold depend on what the account has (boxView's up_to)? No page count known, none read. */
const boxUpTo = (cx, row, st) => !knownPages(cx, row) && noneRead(st);

/**
 * Is a ▶ Continue of this box project its start again, with the limit set for it (boxMeans' aside, and the budget: `limit`
 * in boxView)? Its start failed before any page was read, and it may be of more than 200 pages (none known, or more). No
 * project file: it holds nothing.
 * On a plan of 200 pages the limit is nothing (limitAside): such a ▶ Continue holds the start's reading and no budget,
 * and the project rests at its quote.
 */
const startAgain = (cx, row, st) => !!row.started && !row.open && noneRead(st) && !(knownPages(cx, row) > 0 && knownPages(cx, row) <= BASE_PAGES);

// ---------------------------------------------------------------- projects added and not started, per 24 hours
// u/<user>/added.json = {v, at: [times in seconds]}: one time per project added in the last 24 hours that has not
// started. A start takes its project's time out; a deletion does not (the deleted project's upload links stay valid for
// their minutes, so deleting must not free a place). Times and nothing else; changed only under the store's etag
// guard, so two creates at the same moment cannot both take the last place; it goes with the account (u/<user>/).
export const addedKey = (cx) => `u/${cx.user}/added.json`;
const DAY_S = 86400;
const addedTimes = (cur, nowS) => (cur && Array.isArray(cur.at) ? cur.at : [])
  .map(Number).filter((t) => Number.isFinite(t) && t <= nowS && nowS - t < DAY_S);

/** A project that started is no longer "added and not started" (a failure leaves it counted: the stricter side). */
async function addedStarted(cx, row) {
  const none = new Error("not in the list");
  try {
    await cx.store.update(addedKey(cx), (cur) => {
      const at = addedTimes(cur, cx.nowS());
      const i = at.indexOf(Number(row.created));
      if (i < 0) throw none;
      at.splice(i, 1);
      return { v: 1, at };
    });
  } catch (e) { /* counted until its 24 hours are over */ }
}

// ---------------------------------------------------------------- POST /api/projects
export async function create(cx, request) {
  const body = await readJSON(request);
  const urls = body.urls;
  if ((Array.isArray(urls) && urls.some((u) => String(u).trim())) || (typeof urls === "string" && urls.trim()))
    throw err(400, "links_off", "links are switched off: add the pages as files");
  await settleFinished(cx);   // a finished project nobody has read yet gives back what it did not letter first
  // the box rule (box.js): the project is priced in credits; what its start holds (the reading) is checked below
  const box = boxOn(cx.env);
  const acct = await accountOf(cx, box);
  const opens = openAsked(body, cx.env);   // a project file (projfile.js): nothing is read, nothing is held
  const files = opens ? openFiles(body.files, body.pages, cx.L, acct.plan) : checkFiles(body.files, cx.L, acct.plan);
  if (opens) await opensAsk(cx, acct.plan);   // (before hundreds of megabytes are sent)
  const pages = checkPageCount(body.pages, cx.L, acct.plan, files.filter((f) => f.kind === "page").length);
  if (!box && acct.available < 1) {
    const e = await shortErr(cx, pages, 0);
    throw e.code === "pages_held" ? e
      : err(402, "no_pages_left", "no pages left: buy a page pack or wait for next month's free pages", { available: 0 });
  }
  if (body.options !== undefined && body.options !== null && (typeof body.options !== "object" || Array.isArray(body.options)))
    throw err(400, "bad_options", "options: a JSON object");
  const settings = settingsGet(cx.info, await cx.store.getJSON(`u/${cx.user}/settings.json`));
  const options = resolveOptions(cx.info, settings, body.options, { hy4: hy4On(cx.env) });
  // (under the box rule every project is translated by this app, until the who flow has its own quote)
  if (options.who && (!whoOn(cx.env) || box))
    throw err(400, "who_off", "choosing who translates is not switched on in this service");
  if (options.translator && !hy4On(cx.env))
    throw err(400, "translator_off", "choosing the translator is not switched on in this service");
  // what the start will hold: the pages at the rate of who translates them (price.js; this app's model: one each)
  const price = box ? priceList(cx.env) : null;
  const need = opens ? 0 : box ? readHold(price, options, pages) : startHold(cx, options, pages);
  if (!opens && need > acct.available) throw await shortErr(cx, need, acct.available, box ? SHORT_CREDITS : undefined, box);
  // projects added and never started (each one a row in jobs.json and presigned uploads): a few per 24 hours, so a
  // script cannot grow the list, or what the upload links may store, without bounds. The last check before the links
  const created = cx.nowS();
  const [rows, acctKey] = await Promise.all([readRows(cx), accountKey(cx)]);
  const inRows = rows.filter((r) => !r.started && created - Number(r.created || 0) < DAY_S).length;
  await cx.store.update(addedKey(cx), (cur) => {
    const at = addedTimes(cur, created);
    const pending = Math.max(at.length, inRows);
    if (pending >= cx.L.pendingProjects)
      throw err(429, "too_many_pending", "too many projects were added and not started in the last 24 hours; start one of them, or add this one later",
        { pending, max: cx.L.pendingProjects });
    return { v: 1, at: [...at, created] };
  });
  const id = makeId(cx.now());
  const uploads = [], live = cx.L.uploadSeconds * waitTimes({ open: opens, n_pages: pages, files }, cx.L);
  // each link takes a body of exactly the size the page announced (checked above against the kind's limit), no other
  for (const f of files)
    uploads.push({ obj: f.obj, url: await cx.store.putUrl(inKey(cx, id, f.obj), UPLOAD_TYPE, live, cx.now(), f.size),
      headers: { "Content-Type": UPLOAD_TYPE } });
  const row = {
    id, title_enc: null, created, options, state: "queued", n_pages: pages, n_done: 0,
    files, started: 0, task_at: 0, held: false, keyed: false, reader: { rtl: options.rtl, strip: false },
    // the rule the project lives under from now to its end, and the price list it keeps (box.js)
    ...(box ? { bx: 1, price } : {}), ...(opens ? { open: 1 } : {}),
  };
  await patchRows(cx, null, { add: row });
  await callOff(cx, id, acctKey.id);
  // the box rule: what the start will hold, as start() reckons it now (an unknown page count: up to `up_to` pages)
  let start;
  if (box) {
    // (of a known page count: the reading of the pictures, which the start holds, not of the page's count)
    const h = boxStartHold(cx, row, cx.L[acct.plan] || cx.L.free, acct.available, pages, quoteLimitOf(settings));
    start = nextOf(h);
  }
  return json({ id, uploads, expires: live, ...(box ? { start } : {}) });
}

// The account key a project was made under: its row's `kid`; a row from before several keys is under the first one. A row
// without a stored key (`keyed`) is under none.
const keyOfRow = (r, first) => (r.keyed ? r.kid || first : null);
/** The keys the account's projects are under (first: the account's first key). */
export const keysInUse = (rows, first) => new Set(rows.map((r) => keyOfRow(r, first)).filter(Boolean));

const accountKey = async (cx) => (await cx.store.getJSON(`u/${cx.user}/key.json`)) || {};

/**
 * A project was added to the list. A "start over" under way on another device (account.js resetKey) either finds it there or
 * is called off here: its word goes from key.json, so its last write is refused and the project stays. Where it was quicker
 * (the account's key is not `was` any more, the one this request began with), the project goes again: its page has the old key.
 */
async function callOff(cx, id, was) {
  try {
    let k = await accountKey(cx);
    if (k.next && k.next.by) k = await cx.store.update(`u/${cx.user}/key.json`, (cur) => {
      if (!cur) throw noProject();   // (the account was deleted meanwhile)
      return cur.next ? { ...cur, next: { id: cur.next.id } } : cur;
    });
    if (was && k.id !== was) throw err(409, "wrong_account_key", "this account got another key just now");
  } catch (e) {
    await patchRows(cx, null, { remove: id }).catch(() => {});
    throw e;
  }
}

/**
 * Files written for a project outside its tasks (names), and then the list (rows): was the project deleted meanwhile, they
 * go again and the call is refused.
 */
async function stays(cx, id, rows, ...names) {
  const row = rows.find((r) => r.id === id);
  if (row && !row.deleting) return;
  await Promise.all(names.map((n) => cx.store.remove(chKey(cx, id, n))));
  throw row ? deletingErr() : noProject();
}

// ---------------------------------------------------------------- PUT /api/projects/{id}/key
// own: true = the page knows that its key is not the account's first one (a browser that began without the password);
// without it (the page before several keys) such a key is refused, as ever. The row keeps the key's id (`kid`), so a page
// sees from the list which projects it can open. Projects are under at most KEYS_MAX keys: a further one is refused here,
// before anything is uploaded or held.
export async function putKey(cx, id, request) {
  if (!ID_RE.test(id || "")) throw noProject();
  const body = await readJSON(request);
  const key = checkWrappedKey(body.key);
  const titleEnc = checkTitleEnc(body.title_enc, { optional: true });
  const acct = await accountKey(cx);
  if (acct.id && acct.id !== key.id && body.own !== true)
    throw err(409, "wrong_account_key", "the project key was wrapped with another account key");
  // claim the row first (the list's etag guard makes this once only, also for two requests at the same moment)
  await cx.store.update(rowsKey(cx), (cur) => {
    const rows = Array.isArray(cur) ? cur : [];
    const row = rows.find((r) => r && r.id === id);
    if (!row) throw noProject();
    if (row.deleting) throw deletingErr();
    if (row.keyed) throw err(409, "key_exists", "this project has its key already");
    const used = keysInUse(rows, acct.id);
    if (!used.has(key.id) && used.size >= KEYS_MAX) throw manyKeysErr();
    return rows.map((r) => (r === row ? { ...r, keyed: true, kid: key.id, title_enc: titleEnc } : r));
  });
  try {
    await cx.store.putJSON(chKey(cx, id, "key.json"), key);
    await cx.store.update(chKey(cx, id, "meta.json"), (m) => ({ ...(m || {}), title_enc: titleEnc }));
    await stays(cx, id, await readRows(cx), "key.json", "meta.json");
  } catch (e) {
    await patchRows(cx, { [id]: { keyed: false, kid: undefined } }).catch(() => {});
    throw e;
  }
  return json({ ok: true });
}

// ---------------------------------------------------------------- tasks
// (a place taken by a start or task that is being sent: it counts until that request writes the project's row after
// the send, gives the place back, or the task's grace time is over (a Worker cut short in between))
const aoLive = (cx, r, now) => !!(r.ao && typeof r.ao === "object" && Number(r.ao.at) > 0
  && now - Number(r.ao.at) < cx.L.taskGraceMinutes * 60);

/**
 * The jobs-at-once limit, held under concurrent starts and tasks: the count of the account's other projects that run
 * (busy: the row and its status.json) or hold a place (`ao`, aoLive) and this project's own place are one guarded write
 * of the account's list (jobs.json: the etag guard of the claims, takeEnvelope). Of two requests for different projects
 * at the same moment, the one whose write lands first takes the place; the other's write finds the list changed, reads
 * it again with that place in it, and is answered 429 jobs_at_once. A project becomes busy only after its own place was
 * written (every start and task takes one before it is sent), so no running project is missed by a count made from the
 * list as the write finds it. The place goes with the row written after the send (started / task_at keep the project
 * busy from then on: busy) and is given back when the task is not sent (giveAtOnce). Pages and credits are held by the
 * ledger's own atomic calls as before. -> the place's word (giveAtOnce).
 * first (a start): the place is the project's claim too. One start of a project is under way at a time: a second one, with
 * an envelope of its own, finds the first one's place or `started` in this same write and is answered 409 started_already.
 * An opening holds nothing, so no hold in the ledger stops it. A place nobody gave back (the Worker stopped in between)
 * lapses (aoLive); deleting the project alone takes it along once the start cannot be on its way any more (remove).
 */
async function reserveAtOnce(cx, id, plan, first = false) {
  const p = cx.L[plan] || cx.L.free;
  const mine = claimWord();
  let n = 0;
  await cx.store.update(rowsKey(cx), async (cur) => {
    const rows = Array.isArray(cur) ? cur : [];
    const me = rows.find((r) => r && r.id === id);
    if (!me) throw noProject();
    if (me.deleting) throw deletingErr();
    const now = cx.nowS();
    if (first && (me.started || aoLive(cx, me, now))) throw startedErr();
    n = 0;
    for (const r of rows) {
      if (!r || r === me || typeof r !== "object" || !ID_RE.test(r.id || "")) continue;
      if (aoLive(cx, r, now)) { n++; continue; }
      if (!r.started || !(ACTIVE.includes(r.state) || r.held)) continue;
      if (busy(cx, r, cleanStatus(await cx.store.getJSONOrNull(chKey(cx, r.id, "status.json"))))) n++;
    }
    if (n >= p.jobsAtOnce)
      throw err(429, "jobs_at_once", "other projects are being translated; start this one when one of them is done",
        { running: n, max: p.jobsAtOnce });
    return rows.map((r) => (r === me ? { ...r, ao: { at: now, w: mine } } : r));
  });
  return mine;
}

/**
 * Right before a start leaves something behind (its first status.json, its task) its row is looked at once more: a deletion
 * waits for one on its way only for ON_WAY_S (removeAll). One that is slow takes its place anew, in a guarded write of the
 * list, so a deletion waits for what comes next. Gone or marked: refused, and the start takes back what it did, as when its
 * task was not sent. (Any other task's claim is its row's task_at: the project is busy from then on.)
 */
async function stillOn(cx, id, word) {
  const mine = (cur) => {
    const row = (Array.isArray(cur) ? cur : []).find((r) => r && r.id === id);
    if (!row) throw noProject();
    if (row.deleting) throw deletingErr();
    if (!row.ao || row.ao.w !== word) throw busyErr();
    return row;
  };
  if (cx.nowS() - Number(mine(await readRows(cx)).ao.at) < ON_WAY_S / 5) return;
  await cx.store.update(rowsKey(cx), (cur) => {
    const row = mine(cur);
    return cur.map((r) => (r === row ? { ...r, ao: { at: cx.nowS(), w: word } } : r));
  });
}

/** A start or task that was not sent gives its place back (only while the row holds this word: never a later one's). */
async function giveAtOnce(cx, id, word) {
  if (!word) return;
  try {
    await cx.store.update(rowsKey(cx), (cur) => {
      const rows = Array.isArray(cur) ? cur : [];
      const r = rows.find((x) => x && x.id === id);
      if (!r || !r.ao || r.ao.w !== word) throw NO_CLAIM;
      return rows.map((x) => (x === r ? { ...x, ao: undefined } : x));
    });
  } catch (e) { /* (gone, another's, or the write failed: the place lapses after the task's grace time) */ }
}

/** The pipeline keys a task may be sealed to: info.json features.crypto.pipeline.kid, plus PIPELINE_KIDS (a key change). */
export function pipelineKids(cx) {
  const c = (cx.info.features || {}).crypto || {};
  const kids = [];
  if (c.pipeline && typeof c.pipeline.kid === "string") kids.push(c.pipeline.kid);
  for (const k of String(cx.env.PIPELINE_KIDS || "").split(",").map((s) => s.trim()).filter(Boolean)) kids.push(k);
  return kids.filter((k) => /^[0-9a-f]{16}$/.test(k));
}

/**
 * The body's envelope, checked against the route; then remembered so it is passed on once (10 minutes).
 * claim (a task, not a start): the project is claimed in the same guarded write. The busy check before it (task) is a
 * read, so two tasks of one project sent at the same moment both pass it; this write lets one of them through: the one
 * that finds the row's claim (`task_at` and `claim`) as it read it. It writes its own (`task_at` = claim.at, the task's
 * time, so the project reads busy from here on; `claim` = a new random word, so two claims in one second differ), and the
 * other is answered 409 busy as a later one is. A task that is then not sent gives its claim back (task: giveClaim).
 * taken (every caller; a task's claim is one): what it leaves in the row's `seen`, h = the envelope's hash and mine = the
 * random word of this call. A start or task that is then refused or not sent takes it out again (forgetEnvelope).
 */
async function takeEnvelope(cx, row, action, request, read, taken, claim) {
  const body = read || (await readJSON(request, { max: ENVELOPE_BODY_MAX }));
  const kids = pipelineKids(cx);
  if (!kids.length) throw err(503, "crypto_not_set_up", "the translator service's key is not set up yet");
  const { env, ct } = checkEnvelope(body.envelope, { user: cx.user, job: row.id, action, kids, nowS: cx.nowS() });
  const h = await envelopeHash(ct);
  const now = cx.nowS();
  const keepS = ENVELOPE_AGE_S + ENVELOPE_AHEAD_S;
  const mine = claimWord();
  Object.assign(taken, { h, mine });
  // (known before the write: a write that is stored while the Worker sees an error is given back too (task: giveClaim);
  // giveClaim only writes where the row holds this word, so a claim that was never stored is never touched)
  if (claim) Object.assign(claim, { was: { task_at: Number(row.task_at || 0), claim: row.claim || "", light_task: row.light_task ? 1 : 0, since: row.since, mark: row.mark } });
  // in the project's row of jobs.json: the etag guard of the list makes two requests with one envelope pass it once, and
  // two claims of one project too (a write that lost the race reads the list again and finds the other's claim)
  await cx.store.update(rowsKey(cx), (cur) => {
    const rows = Array.isArray(cur) ? cur : [];
    const r = rows.find((x) => x && x.id === row.id);
    if (!r) throw noProject();
    if (r.deleting) throw deletingErr();   // (marked in this same list, removeAll: nothing begins in a project that goes)
    const all = (Array.isArray(r.seen) ? r.seen : []).filter(Boolean), young = (s) => now - Number(s.at || 0) < keepS;
    // (every envelope that could still be taken; of the older ones the last sent ones: sentBefore)
    const seen = [...all.filter((s) => !young(s) && s.sent && now - Number(s.at || 0) < SENT_KEEP_S).slice(-SENT_KEEP_N), ...all.filter(young)];
    const same = seen.find((s) => s.h === h);
    if (same) throw reusedErr(same);
    if (claim && (Number(r.task_at || 0) !== Number(row.task_at || 0) || (r.claim || "") !== (row.claim || "")))
      throw busyErr();
    // (light_task: the claimed task goes to the 🪶 processor-only container, never waits for a GPU: gpuWaits)
    const claimed = claim ? { task_at: claim.at, claim: mine, light_task: claim.light ? 1 : 0, since: claim.at - claim.worked,
      mark: markOf(h, claim.at, action) } : {};
    return rows.map((x) => (x === r ? { ...x, seen: [...seen, { h, at: now, w: mine }], ...claimed } : x));
  });
  return env;
}

// a page may ask hours later what became of a task (a closed lid, no network): so long, and so many of one project, the row
// knows the envelopes of tasks that were sent, also after later tasks from another tab or device
const SENT_KEEP_S = 86400;
const SENT_KEEP_N = 20;

/** 409 envelope_reused; sent 1 = its task went to the GPU job, left out = it is on its way there (or was cut short). */
const reusedErr = (s) => err(409, "envelope_reused", "this sealed task was sent before; it is not taken again", s.sent ? { sent: 1 } : {});

/**
 * A sealed task that comes again. The answer to a start or a task can be lost on its way (the network drops after it was
 * taken): the page then sends the same envelope once more, never a new one (web/cloud.js cloudSend), and nothing is held
 * or charged twice. Asked before anything about the project, because the first one changed it: a repeat must read "it was
 * taken", not "busy" or "the price is another one now". An envelope the row does not know was not taken, or was refused
 * (forgetEnvelope, giveClaim): it goes on as a new one. The page also asks with an envelope whose date is taken off
 * (t 0, web/cloud.js cloudTaken): only ever recognised here, never taken (checkEnvelope: too old). An entry that was never
 * marked as sent (this Worker was cut short in between) counts as long as its envelope could still be taken.
 */
async function sentBefore(cx, row, body) {
  const seen = Array.isArray(row.seen) ? row.seen : [];
  const ct = body && body.envelope && typeof body.envelope === "object" && typeof body.envelope.ct === "string" ? b64urlBytes(body.envelope.ct) : null;
  if (!seen.length || !ct) return;
  const h = await envelopeHash(ct);
  const same = seen.find((s) => s && s.h === h);
  if (same && (same.sent || cx.nowS() - Number(same.at || 0) < ENVELOPE_AGE_S + ENVELOPE_AHEAD_S)) throw reusedErr(same);
}

/** The row's `seen` once the task of `taken` is sent. */
const seenSent = (r, taken) => (Array.isArray(r.seen) ? r.seen : []).map((s) => (s && s.h === taken.h && s.w === taken.mine ? { h: s.h, at: s.at, sent: 1 } : s));
/** ... and without it: only this call's own entry, never the one of the same envelope that came first. */
const seenWithout = (r, taken) => (Array.isArray(r.seen) ? r.seen : []).filter((s) => !(s && s.h === taken.h && s.w === taken.mine));

/** A start that was refused or not sent after its envelope was taken: the row does not know the envelope any more. */
async function forgetEnvelope(cx, id, taken) {
  if (!taken.h) return;
  try { await patchRows(cx, { [id]: (r) => ({ seen: seenWithout(r, taken) }) }); }
  catch (e) { /* the envelope is too old in 10 minutes: a new one is made then */ }
}

const NO_CLAIM = new Error("no claim of this task in the row");
export const claimWord = () => Array.from(crypto.getRandomValues(new Uint8Array(8)), (b) => b.toString(16).padStart(2, "0")).join("");

/**
 * A claimed task that was not sent (a refusal after the claim: credits short, too many projects at once, the day's
 * tasks used, a hold or a send that failed clearly): the row's claim goes back to what it was, so the project is not
 * busy for nothing; the claim only while it is still this task's. claim.done: from there on the task's own row writes say
 * what the project is (sent, or a box task's hold under way: its own `unmark` and the read after the grace time).
 * claim.sent: the task was sent. Until then its envelope goes out of `seen` too, so the same envelope is a new task.
 */
async function giveClaim(cx, id, claim) {
  if (!claim.was || claim.sent) return;
  try {
    await cx.store.update(rowsKey(cx), (cur) => {
      const rows = Array.isArray(cur) ? cur : [];
      // never stored (a task refused before its claim, or one that lost the race): no write
      const me = rows.find((x) => x && x.id === id);
      const seen = me ? seenWithout(me, claim) : [];
      if (!me || seen.length === (Array.isArray(me.seen) ? me.seen : []).length) throw NO_CLAIM;
      const back = !claim.done && me.claim === claim.mine
        ? { task_at: claim.was.task_at, claim: claim.was.claim, light_task: claim.was.light_task, since: claim.was.since,
          mark: claim.was.mark } : {};
      return rows.map((x) => (x === me ? { ...x, seen, ...back } : x));
    });
  } catch (e) {
    // NO_CLAIM, or the grace time ends it (busy() then reads the project as its status says)
  }
}

/**
 * The uploads against the list made at create: all there, each exactly the sealed size announced for it at create (its
 * upload link signs that size, and the store refuses a body of another size; this holds the project to its announced
 * sizes even without the link), none over its kind's size. A wrong-sized object is removed: shorter = it did not arrive
 * whole (counted as missing), larger = refused as too large.
 */
async function checkUploads(cx, row) {
  const prefix = `in/${cx.user}/${row.id}/`;
  const byName = new Map((await cx.store.list(prefix)).map((o) => [o.key.slice(prefix.length), o]));
  const files = row.files || [];
  const short = files.filter((f) => byName.has(f.obj) && byName.get(f.obj).size < f.size);
  for (const f of short) await cx.store.remove(byName.get(f.obj).key);
  const missing = files.filter((f) => !byName.has(f.obj)).length + short.length;
  if (missing) throw err(400, "uploads_missing", "not all files are uploaded yet", { missing });
  for (const f of files) {
    const o = byName.get(f.obj);
    // (its own plan's largest was asked of the announced size at create; here the largest of any plan)
    if (o.size > f.size || o.size > sealedMax(f.kind, cx.L, "paid")) {
      await cx.store.remove(o.key);
      throw err(413, "upload_too_large", "an uploaded file is larger than it may be",
        { max_mb: plainMb(f.kind, cx.L, "paid") });
    }
  }
}

// ---------------------------------------------------------------- pages held for a task
// A task may never letter more pages than are held for it. The GPU job refuses a project of more than the task's
// max_pages pages (counted after the archives are opened and a strip is cut, before any page is read or lettered), so
// every task that can letter pages is sent with max_pages = the pages lettered before it + the pages held for it.

/**
 * The pages a project letters when the Worker can know them: plain pictures (one page each) that the pipeline will not
 * cut as a strip (the project's option says separate pages, or says nothing and the source language has no strips: the
 * pipeline's own rule, ratio 0 = never). -> that count, or 0 (an archive, a PDF, a strip or a strip decided from shape).
 */
export function knownPages(cx, row) {
  if (row.open) return int(row.n_pages);   // (a project file: one bundle a page)
  const parts = (row.files || []).filter((f) => f.kind !== "manifest");
  if (!parts.length || parts.some((f) => f.kind !== "page")) return 0;
  const o = row.options || {};
  if (o.strip === true) return 0;
  if (o.strip !== false) {
    const ratio = Number(((((cx.info || {}).langs || {})[o.src] || {}).source || {}).strip_ratio);
    if (!Number.isFinite(ratio) || ratio > 0) return 0;
  }
  return parts.length;
}

/**
 * The pages a start / ▶ Continue holds: a known count, else the whole allowance (the plan's pages per project or what
 * the user has, the smaller; the settle gives back what was not lettered). done = pages lettered (and paid) before.
 * -> {known, total (= max_pages), hold}
 */
function pagesFor(cx, row, p, available, done = 0) {
  const known = knownPages(cx, row);
  const total = known || Math.min(p.pagesPerJob, done + Math.max(0, available));
  return { known: known > 0, total, hold: Math.max(0, total - done) };
}

/**
 * What a start holds for `pages` pages: their price at the rate of who translates them (price.js), and never less than
 * one page (a project with nothing held has no row in the ledger, and an account with nothing left starts nothing; the
 * settle gives back what the bill does not reach). An Hy4 project's own pages at Hy4's rate.
 */
function startHold(cx, options, pages) {
  const target = startTarget(whoOf(options), pages);
  return Math.max(1, holdFor(target, null, ratesWithHy4(cx.env), { target: hy4Pages(target, null, options), bill: 0 }));
}

/**
 * The box rule: what a start holds for `pages` pages, the credits of reading them (an Hy4 project's at Hy4's rate), and
 * never less than one credit (as startHold). The boxes are held later, at the quote's confirm.
 */
function readHold(price, options, pages) {
  return Math.max(1, boxCredits(startCounts(pages, translatorOf(options) === "hy4"), price));
}

/**
 * The box rule: what a start holds (start(); create's and the view's numbers for the page come from here too).
 * row: {files, options}; pages = the page's count (a hint for an archive). Of a project whose page count the Worker
 * cannot know (an archive, a PDF, a strip): the reading of as many pages as the account can have read, up to the
 * plan's pages per project (up_to = those pages, 0 when not even one fits; else null). short: start() refuses it for
 * lack of credits (its own condition, so the view never shows a number the click refuses).
 * -> {known, total (= max_pages), hold, need, up_to, short}
 */
function boxStartHold(cx, row, plan, available, pages, aside = 0) {
  const price = priceOf(row, cx.env);
  const cost = (n) => (row.open ? 0 : readHold(price, row.options, n));   // (a project file holds nothing)
  const kn = knownPages(cx, row);
  const total = kn || upToPages(cost, plan, available, pages, aside);
  const hold = total >= 1 ? cost(total) : 0, need = cost(kn ? total : pages);
  return { known: kn > 0, total, hold, need, up_to: kn ? null : total, short: (!row.open && (need > available || hold > available)) || total < 1 };
}

/**
 * The pages whose reading (cost(n) credits) is held for a project of an unknown page count, `pages` by the page's count:
 * as many as the account can have read, up to the plan's pages per project. Large projects (a plan of more than 200
 * pages, limits.js BASE_PAGES): the reading of 500 pages is 1,580 credits, which would take from most accounts what the
 * boxes' budget needs, and a short .zip would rest at its quote in spite of the saved limit. So above 200 pages only
 * what the limit leaves counts (aside = the saved limit, limitAside), but never fewer pages than the page's count, nor
 * than a plan of 200 pages holds.
 */
function upToPages(cost, plan, available, pages, aside) {
  const most = plan.pagesPerJob, usual = fitPages(cost, 1, Math.min(most, BASE_PAGES), available);
  return most <= BASE_PAGES ? usual
    : Math.max(usual, fitPages(cost, 1, most, available - aside), Math.min(pages, fitPages(cost, 1, most, available)));
}

/** What a start sets aside for the boxes before it holds more than 200 pages (upToPages): the account's saved limit,
 * asked for only on a plan of more pages. (start() takes min(what the page asked, this) as the budget.) */
const limitAside = async (cx, plan) => (plan.pagesPerJob > BASE_PAGES
  ? quoteLimitOf(settingsGet(cx.info, await cx.store.getJSON(`u/${cx.user}/settings.json`))) : 0);

/**
 * The box rule: what a plain ▶ Continue holds (boxTask; the view's `next` comes from here too). paid = what the
 * project's counts cost so far (boxCharge's gross: the credits written off are not new work). need = the rest of its pages at its price (total = its pages, or the pages read when
 * more); of a project whose page count the Worker cannot know and of which no page was read, the reading of as many
 * pages as its start would hold now (upToPages, with the same `aside`; up_to = those pages; else null). short: boxTask
 * refuses it for lack of credits (its own condition).
 * -> {total (= max_pages), need, hold, up_to, short}
 */
function boxContinueHold(cx, row, st, paid, hy4, plan, available, aside = 0) {
  const price = priceOf(row, cx.env);
  const bx = st.bx || null;
  const read = bx ? bx.rd.app + bx.rd.agent + bx.rd.me + bx.rd.choose : 0;
  const again = againOf(bx, st.state, price);   // (pricing v2: a further run pays the fix's fixed setup: boxTask's `again`)
  const cost = (n) => Math.max(0, boxCredits(restCounts(bx, n, price, hy4, again), price) - paid);
  const total = Math.max(st.n_pages || Number(row.n_pages || 0), read);
  const short = (need, hold) => need > available || hold > available;
  // (a project that asks for its language: no page of it counts as read, but they are opened and counted)
  if (knownPages(cx, row) || read > 0 || asksLang(st))
    return { total, need: cost(total), hold: cost(total), up_to: null, short: short(cost(total), cost(total)) };
  const upTo = Math.max(1, upToPages(cost, plan, available, total, aside));
  return { total: upTo, need: cost(total), hold: cost(upTo), up_to: upTo, short: short(cost(total), cost(upTo)) };
}

/** Was the project made before this month (its row; the ledger's own record is never older)? */
const createdBefore = (cx, row) => Number(row.created || 0) * 1000 < Date.parse(monthStartIso(cx.now()));

/**
 * Is the project's next hold paid from bought credits only: started before this month, which takes no free credits of
 * this month? Never while nothing is on sale: it could not go on at all then, so it takes this month's (freeMonth).
 */
const boughtOnly = async (cx, row) => !cx.L.nothingSold && cx.ledger.startedBefore(cx.user, row.id, cx.now());

/** Before a box project's hold: while nothing is on sale, one of an earlier month counts to this one from here on. */
const freeMonth = async (cx, row) => {
  if (cx.L.nothingSold && createdBefore(cx, row)) await cx.ledger.freeMonth(cx.user, row.id, cx.now());
};

/**
 * What the account has for a box project's next hold (boxTask, and the view's `next`): the plan's limits and the
 * credits it may use (old: boughtOnly). aside: limitAside, of a project not started yet and of one whose ▶ Continue is
 * its start again (again: startAgain), else 0.
 * -> {plan, available, old, aside}
 */
async function boxMeans(cx, row, acct = null, again = false) {
  const a = acct || (await accountOf(cx, true));
  const plan = cx.L[a.plan] || cx.L.free;
  const old = row.started ? await boughtOnly(cx, row) : false;
  return { plan, available: old ? Math.max(0, a.balance) : a.available, old, aside: row.started && !again ? 0 : await limitAside(cx, plan) };
}
const SHORT_CREDITS = "not enough credits left: buy credits or add fewer pages";

/**
 * Settle every project of the user that holds pages and is final (what the first read of it does), before `available`
 * is read for a new hold: a finished project nobody has opened yet must not count as pages the user still has.
 */
export async function settleFinished(cx) {
  const changes = {};
  for (const r of await readRows(cx)) {
    // held ones, and never-started ones past their upload time (a start cut short between its hold and the list)
    const lapsed = !r.started && !r.released && cx.nowS() - Number(r.created || 0) > cx.L.uploadWaitSeconds * waitTimes(r, cx.L);
    if (!(r.held || lapsed)) continue;
    const ch = await afterRead(cx, r, await readProject(cx, r));
    if (ch) changes[r.id] = ch;
  }
  if (Object.keys(changes).length) await patchRows(cx, changes);
}

/**
 * Not enough pages: 409 pages_held when the whole allowance held for running projects of an unknown page count (an
 * archive, a PDF, a strip; most of it usually comes back when they end) would cover it, else 402. The box rule
 * counts the limit's budget a start holds as held too (the row's `auto`; it comes back unless the project's boxes use
 * it), so a budget held for one project never makes another one answer "buy credits".
 */
async function shortErr(cx, pages, available, msg = "not enough pages left: buy a page pack or add fewer pages", box = false) {
  // per held row: the part of its hold that comes back (an unknown page count: all of it; a known one: its budget)
  const part = new Map((await readRows(cx)).filter((r) => r.held && (!knownPages(cx, r) || Number(r.auto) > 0))
    .map((r) => [r.id, knownPages(cx, r) ? Math.floor(Number(r.auto)) : Infinity]));
  // (what comes back to the allowance this answer is about: free units of the other rule go to the other one)
  const held = part.size
    ? (await cx.ledger.heldPages(cx.user, cx.now(), box ? "credit" : "page")).filter((h) => part.has(h.id))
      .reduce((s, h) => s + Math.min(h.pages, part.get(h.id)), 0) : 0;
  if (box) {   // the box rule: the same two answers in credits (`pages` = the credits asked for)
    if (held > 0 && pages <= available + held)
      return err(409, "credits_held", "credits are held for a project that is being translated; they come back when it ends: start this one then",
        { credits: pages, available, held });
    return err(402, "not_enough_credits", msg, { credits: pages, available });
  }
  if (held > 0 && pages <= available + held)
    return err(409, "pages_held", "pages are held for a project that is being translated; they come back when it ends: start this one then",
      { pages, available, held });
  return err(402, "not_enough_pages", msg, { pages, available });
}

const SENT_TRIES = 25;   // (r2.js update: 4 for every other write)
const startedErr = () => err(409, "started_already", "this project has started already");

/** The start of a project. Refused or not sent after its envelope was taken: the envelope is forgotten (forgetEnvelope), and
 * its place, the project's claim (reserveAtOnce), goes back last, when everything else it took is back. */
export async function start(cx, id, request) {
  const taken = { h: "", mine: "", ao: "", sent: false };
  try {
    return await startOf(cx, id, request, taken);
  } catch (e) {
    if (!taken.sent) {
      await forgetEnvelope(cx, id, taken);
      await giveAtOnce(cx, id, taken.ao);
    }
    throw e;
  }
}

/**
 * 🈯 `may_ask: 1` beside a start's or a plain ▶ Continue's envelope: the page (or agent's tool) it comes from can put the
 * question on the page language. The GPU job asks only with it: a page from before the question would show a project
 * that waits and no way on. -> does the task carry it (400 bad_task_kind for another value)?
 */
function mayAsk(cx, row, body) {
  if (body.may_ask === undefined || body.may_ask === null) return false;
  if (body.may_ask !== 1) throw err(400, "bad_task_kind", "may_ask: 1, with a start or a plain continue");
  return !!row.bx && !row.open && askLangOn(cx.env);   // (a project file opened starts no reading)
}

async function startOf(cx, id, request, taken) {
  blockedGate(cx);
  const row = await getRow(cx, id);
  const body = await readJSON(request, { max: ENVELOPE_BODY_MAX });
  await sentBefore(cx, row, body);   // (409 envelope_reused: before "started already")
  if (row.deleting) throw deletingErr();
  if (row.started) throw startedErr();
  if (!row.keyed || !(await cx.store.exists(chKey(cx, id, "key.json"))))
    throw err(409, "no_key", "the project's key is not stored yet");
  if (cx.nowS() - Number(row.created || 0) > cx.L.uploadWaitSeconds * waitTimes(row, cx.L))
    throw err(409, "upload_incomplete", "the uploads did not finish in time; add the project again");
  // the box rule's limit (box.js "the limit"): the N the browser sealed, sent in the clear beside the envelope
  const asked = checkAuto(body.quote_auto);
  if (asked === null || (asked > 0 && (!row.bx || row.open)))
    throw err(400, "bad_quote_auto", "quote_auto: a whole number from 0, above 0 only for a project priced by its text boxes");
  // point 1 A: the numbers the page showed for this start (create's `start`, the view's `next`), box projects only
  const shown = body.next === undefined || body.next === null ? null : checkNext(body.next);
  if (body.next !== undefined && body.next !== null && (!shown || !row.bx))
    throw err(400, "bad_next", "next: {credits, up_to} as the page was shown them, only for a project priced by its text boxes");
  const ask = mayAsk(cx, row, body);
  const envelope = await takeEnvelope(cx, row, "start", request, body, taken);
  await checkUploads(cx, row);
  if (row.bx) await ownFile(cx).catch(() => { /* (the first edit asks again) */ });
  await settleFinished(cx);
  const box = !!row.bx;
  const acct = await accountOf(cx, box);
  const p = cx.L[acct.plan] || cx.L.free;
  const pages = checkPageCount(Number(row.n_pages), cx.L, acct.plan);   // the page's count: a hint for an archive
  let known, total, hold, need, h = null;
  if (box) {
    // the box rule: the start holds the reading of every page (box.js); of a project whose page count the Worker cannot
    // know (an archive, a PDF, a strip), of as many pages as the account can have read, up to the plan's pages per project
    h = boxStartHold(cx, row, p, acct.available, pages, await limitAside(cx, p));
    ({ known, total, hold, need } = h);
  } else {
    ({ known, total } = pagesFor(cx, row, p, acct.available));
    // the pages at the rate of who translates them (price.js): this app's model one each, as before
    hold = startHold(cx, row.options, total);
    need = startHold(cx, row.options, known ? total : pages);
  }
  if (h ? h.short : need > acct.available || hold > acct.available || total < 1)
    throw await shortErr(cx, need, acct.available, box ? SHORT_CREDITS : undefined, box);
  if (box) sameNext(cx, row, shown, nextOf(h), "start");   // (the budget of a limit is apart: "up to N", the answer's auto)
  // the limit: the boxes' budget joins the reading in the one hold, never above the N asked for, the saved limit (one
  // lowered in another session wins) or what the account has after the reading. Only for a project this app translates
  // alone: under the box rule a project with `who` cannot exist (create refuses it, who_off), so this check and the GPU
  // job's own are defence in depth
  let auto = 0;
  if (box && asked > 0 && whoOf(row.options) === "app") {
    const limit = quoteLimitOf(settingsGet(cx.info, await cx.store.getJSON(`u/${cx.user}/settings.json`)));
    auto = Math.max(0, Math.min(asked, limit, acct.available - hold));
    hold += auto;
  }
  taken.ao = await reserveAtOnce(cx, row.id, acct.plan, true);   // (409 started_already, 429 jobs_at_once; given back by start when nothing is sent)
  const taskDay = await takeTask(cx, acct.plan, "start");   // every task sent to the GPU job is one of the day's
  const yes = box ? yesOf("start", { next: shown, auto: asked }) : null;   // the price the person said yes to: no hold without it
  const unheld = async () => {
    try { await patchRows(cx, { [row.id]: { held: false, auto: 0, hold_n: null } }); } catch (e) { /* the read after the uploads' time clears it */ }
  };
  let holdN = null;   // the ledger's number of this start's hold
  try {
    if (row.open) hold = 0;   // (a project file: nothing is read, translated or lettered, so nothing is held)
    else if (box) {
      await freeMonth(cx, row);   // (one whose first start was in an earlier month and came to nothing)
      // The row first, as a box task's (boxTask): a start that is cut short after its hold (the Worker stopped, an
      // answer that did not arrive) leaves a row that says "held". The list read and the daily sweep then give the
      // credits back once the uploads' time is over, also when the person never comes back.
      // (auto 0 too: a mark an earlier start left - its send failed - never counts this start's reading as a budget)
      await patchRows(cx, { [row.id]: { held: true, auto, hold_n: null } });
      try {
        holdN = (await cx.ledger.holdCredits(cx.user, row.id, hold, cx.now(), cx.L, "a", yes)).holds;
      } catch (e) {
        // another call of the account held credits since `acct` was read: the limit never makes a start fail that
        // holds without it, so the reading alone is held then (no budget: the project rests at its quote)
        if (!(auto > 0 && e && e.code === "not_enough_credits")) throw e;
        hold -= auto;
        auto = 0;
        holdN = (await cx.ledger.holdCredits(cx.user, row.id, hold, cx.now(), cx.L, "a", yesOf("start", { next: shown }))).holds;
      }
    } else await cx.ledger.hold(cx.user, row.id, hold, cx.now(), cx.L, "a");   // atomic: 402 / 409 if not
  } catch (e) {
    // the ledger's clear "no" (nothing was taken): the row holds nothing again
    if (box && e && (e.code === "not_enough_credits" || e.code === "billing_rule" || e.refused)) await unheld();
    await giveTaskBack(cx, taskDay);
    throw e;
  }
  // bx: the GPU job counts the project's boxes, rests at the quote after the reading and translates no box beyond a
  // confirmed quote; auto: the limit's budget and the project's price numbers (the GPU job confirms within them). bx 2:
  // a project of pricing v2 (the GPU job counts its further runs and fixes: bxOf)
  const task = { user: cx.user, job: row.id, action: "start", options: row.options, max_pages: total, envelope,
    ...(box ? { bx: bxOf(row, cx.env) } : {}), ...(ask ? { may_ask: 1 } : {}),
    ...(auto > 0 ? { auto: autoOf(priceOf(row, cx.env), translatorOf(row.options) === "hy4", auto) } : {}), ...openTask(row, cx.env) };
  const now = cx.nowS();
  let unsure = false;
  try {
    // the first status.json: queued (the pipeline writes every later one)
    await stillOn(cx, row.id, taken.ao);
    await cx.store.putJSON(chKey(cx, row.id, "status.json"),
      statusOf("queued", { n_pages: pages, note_code: "starting", updated: now }));
    if (row.open) {
      await opensTake(cx, acct.plan, row.id);
      task.own = await ownTake(cx, row.id, acct.plan, Math.min(OWN_MAX, Math.max(1, total)), now, false, 0, true);
      task.own_by = ownBy(cx, now);
    }
    await stillOn(cx, row.id, taken.ao);
    await sendTask(cx.env, cx.fetch, task);
  } catch (e) {
    // an answer that did not arrive (modal.js `unsure`): the task may run all the same, so the start stands as sent
    //: the hold is kept and the project waits as started; the read after the task's grace time settles it
    // from the project's own counts (never picked up: nothing read, all of it comes back)
    if (!(e && e.unsure)) {
      if (!row.open) await settleNothing(cx, row, holdN);   // nothing ran: give the pages back
      else await Promise.all([ownBack(cx, row.id, now), opensBack(cx, row.id)]);
      if (box) await unheld();
      await cx.store.remove(chKey(cx, row.id, "status.json"));
      await giveTaskBack(cx, taskDay);
      throw e;
    }
    unsure = true;
  }
  taken.sent = true;
  // (the place among the jobs at once goes with this write: started / task_at keep the project busy from here on. Written
  // against many others of the same moment it tries longer than any: without it a task runs that the row knows nothing of)
  const there = (await patchRows(cx, { [row.id]: (r) => (r.deleting ? {} : { started: now, task_at: now, mark: markOf(taken.h, now, "start"), held: !row.open, state: "queued", ao: undefined,
    ...(task.light ? { light_task: 1 } : {}),
    seen: seenSent(r, taken), ...(box ? { auto, hold_n: holdN } : {}), ...(ask ? { agreed: { ...shown, auto: asked } } : {}) }) }, { tries: SENT_TRIES }))
    .find((r) => r.id === row.id);
  // (it took longer than a deletion waits for one, ON_WAY_S: the project is gone or goes now, so nothing stays held or kept for it)
  if (!there || there.deleting) {
    await cx.store.remove(chKey(cx, row.id, "status.json"));
    if (!row.open) await settleNothing(cx, row, holdN);
    else await Promise.all([ownBack(cx, row.id, now), opensBack(cx, row.id)]);
    throw there ? deletingErr() : noProject();
  }
  await addedStarted(cx, row);
  return json({ id: row.id, state: "queued", tasks_left_today: cx.tasksLeft, ...(auto > 0 ? { auto } : {}),
    ...(unsure ? { unsure: 1 } : {}) });
}

// ---------------------------------------------------------------- GPU tasks per UTC day
// Every task sent to the GPU job (start, ▶ Continue, edit, redo) takes one of the few GPU containers all users share
// (modal_app.py GPU max_containers), whether it letters a page or fails at once, and whether it holds pages or not:
// a count per account and UTC day, refused above the plan's tasksPerDay. It lives in u/<user>/tasks.json ({v, day, n}: a day and a number, nothing
// else) and changes only under the store's etag guard, so two tasks at the same moment cannot both take the last one.
// A key reset, a project's deletion or a new project leaves it as it is; no route writes it but a task; it goes with
// the account (u/<user>/ at deletion). Taken before the task is sent, given back when the hold or the send fails.
// A project that ended well with every page lettered is refused before that (409 nothing_to_continue).
export const tasksKey = (cx) => `u/${cx.user}/tasks.json`;
const utcDay = (ms) => new Date(ms).toISOString().slice(0, 10);

/** Tasks sent to the GPU job today (UTC) by the user: shown only (takeTask counts, and refuses a file it cannot read). */
export async function tasksUsed(cx) {
  const d = await cx.store.getJSONOrNull(tasksKey(cx));
  return d && d.day === utcDay(cx.now()) ? int(d.n) : 0;
}

/**
 * The block after two refunds of used credits (freeguard.js blockGate: cx.L.blockedUntil): 403 refund_block for every task
 * sent to the GPU job or the 🪶 light class, whatever it holds (a start, a continue, an edit, a redo, a resume, a fix,
 * a paid edit, a free ↶ / ↷ move). The reads, the downloads, a stop, the deletion and a refund stay open. Checked first
 * in start / task (nothing is changed before it) and again in takeTask, which every sent task passes (a move too).
 */
function blockedGate(cx) {
  if (cx.L && cx.L.blockedUntil) throw refundBlockErr(cx.L.blockedUntil);
}

/** Take one of today's tasks, or refuse 429 too_many_tasks (one log line, no content). `move`: a free change (a ↶ / ↷,
 * moveOf, boxTask; a task marked light, lightOf; "Undo this change" and ➖, freeOf), taken from the day's moves instead (movesKey, the plan's movesPerDay;
 * refused 429 too_many_tasks with moves 1).
 * -> the day taken. */
async function takeTask(cx, plan, action, move = false) {
  blockedGate(cx);
  const lim = cx.L[plan] || cx.L.free;
  const max = move ? lim.movesPerDay : lim.tasksPerDay;
  const now = cx.now();
  const day = utcDay(now);
  const d = new Date(now);
  const retryAfter = Math.max(1, Math.ceil((Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + 1) - now) / 1000));
  let used = 0;
  try {
    await cx.store.update(move ? movesKey(cx) : tasksKey(cx), (cur) => {
      used = cur && cur.day === day ? int(cur.n) : 0;
      if (used >= max)
        throw move
          ? err(429, "too_many_tasks", "today's free changes (undo, redo, hide, show, delete a page, names, style note) are used up; they come back at midnight UTC",
            { max, used, retry_after: retryAfter, moves: 1 })
          : err(429, "too_many_tasks", "today's tasks (starts, continues, edits, redos) are used up; they come back at midnight UTC",
            { max, used, retry_after: retryAfter });
      return { v: 1, day, n: used + 1 };
    });
    if (!move) cx.tasksLeft = Math.max(0, max - used - 1);   // for the task's answer (tasks_left_today)
  } catch (e) {
    if (e && e.code === "too_many_tasks") logLine("task refused too_many_tasks", cx.user, move ? "move" : action, "used", used, "max", max);
    throw e;
  }
  return day;
}

// The project files opened today: u/<user>/opens.json {v, day, ids: {project: 1, or 0 when its file did not open}}, at most the
// plan's opensPerDay. A project stands in it from its start on; a start that was not sent leaves it, a deletion takes none out.
// The day's first OPENS_FAILED_FREE files that did not open are not counted; the ones after them are, since each may have kept
// one of the few containers busy for some minutes (deploy/openfile.py OPEN_SECONDS).
const OPENS_FAILED_FREE = 2;
export const opensKey = (cx) => `u/${cx.user}/opens.json`;
const opensRead = (cur, day) => (cur && cur.day === day && cur.ids && typeof cur.ids === "object" ? cur.ids : {});

async function opensFile(cx) {
  if (!(await cx.store.exists(opensKey(cx)))) await cx.store.create(opensKey(cx), { v: 1, day: utcDay(cx.now()), ids: {} });
}
/** The day's openings as they are now, `id` itself left out -> {project: 1, or 0: its file did not open}. */
async function opensNow(cx, cur, id) {
  const ids = {}, day = opensRead(cur, utcDay(cx.now())), was = Object.keys(day).filter((k) => k !== id && ID_RE.test(k));
  const rows = was.length ? await readRows(cx) : [];
  for (const k of was) {
    const row = day[k] ? rows.find((r) => r.id === k) : null;
    const rc = row && row.open === 1 ? await readProject(cx, row) : null;
    ids[k] = !day[k] || (rc && !rc.busy && openFailed(row, rc.status)) ? 0 : 1;
  }
  return ids;
}
function opensFull(cx, plan, ids) {
  const all = Object.values(ids), used = all.length - Math.min(OPENS_FAILED_FREE, all.filter((v) => !v).length);
  const now = cx.now(), d = new Date(now), max = (cx.L[plan] || cx.L.free).opensPerDay;
  if (used < max) return;
  logLine("opening refused too_many_openings", cx.user, "used", used, "max", max);
  throw err(429, "too_many_openings", "today's openings of project files are used up; they come back at midnight UTC", { max, used,
    retry_after: Math.max(1, Math.ceil((Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + 1) - now) / 1000)) });
}
/** Before the links for its upload are given: is one left? (429 too_many_openings; nothing is taken yet). The account's
 * file is made here, so it is there before the first opening starts (the store guards a write over a file only). */
async function opensAsk(cx, plan) {
  await opensFile(cx);
  opensFull(cx, plan, await opensNow(cx, await cx.store.getJSONOrNull(opensKey(cx)), ""));
}
/** The start of an opening takes its place in the day (429 when another tab took the last one meanwhile). */
async function opensTake(cx, plan, id) {
  await opensFile(cx);
  await cx.store.update(opensKey(cx), async (cur) => {
    const ids = await opensNow(cx, cur, id);
    opensFull(cx, plan, ids);
    return { v: 1, day: utcDay(cx.now()), ids: { ...ids, [id]: 1 } };
  });
}
/** Its start was not sent: not counted; or (`failed`) its file did not open: kept as such. */
async function opensBack(cx, id, failed = false) {
  const gone = new Error("not there");
  try {
    await cx.store.update(opensKey(cx), (cur) => {
      if (!cur || !cur.ids || !cur.ids[id]) throw gone;
      const { [id]: _mine, ...ids } = cur.ids;
      return { ...cur, ids: failed ? { ...ids, [id]: 0 } : ids };
    });
  } catch (e) { /* (counted until midnight at worst: the next opening's check sees that it failed, opensNow) */ }
}

/** A task that was not sent gives its count back (that day's only; nothing is written when the count is gone; `move`:
 * the day's moves). */
async function giveTaskBack(cx, day, move = false) {
  const gone = new Error("no count");
  try {
    await cx.store.update(move ? movesKey(cx) : tasksKey(cx), (cur) => {
      if (!cur || cur.day !== day || int(cur.n) < 1) throw gone;
      return { ...cur, n: int(cur.n) - 1 };
    });
  } catch (e) { /* counted once too often at worst: never more tasks than the cap */ }
}

// ↶ ↷ The free move (pricing v2): a ↶ / ↷ costs no credits, whatever it needs. The light class puts every page back
// from its saved page. Where a saved page is not there it changes nothing and says move_letters; the page sends the step
// again, and this Worker, which reads that word in the project's own status, sends it to the GPU class (`letters` 1),
// where the page is lettered on the service's own cost and gets its saved page. So a move is not one of the
// day's tasks: the page marks it `move: 1` beside the envelope and it is counted in u/<user>/moves.json ({v, day, n},
// as tasks.json; the plan's movesPerDay, a bound against a flood of them: each still takes a container a moment).
// That holds while it runs on the processor-only class (the Worker's light mark, boxTask): one the Worker sends
// unmarked (its switch LIGHT_RUN off) starts the GPU class, so it is one of the day's tasks instead, free all the same.
// The GPU job refuses a marked task whose sealed kind is not a ↶ / ↷ holding nothing, or whose project is not on
// price list v2 (deploy/pipeline.py move_kind: bad_task, the project as it was), so the mark spares no other task.
export const movesKey = (cx) => `u/${cx.user}/moves.json`;

// The pages lettered on the service's own cost: a free step (↶ ↷, "Undo this change", ➖ on added boxes) whose page no
// saved page puts back. Each such page is one of the account's for the UTC day (the plan's ownPagesPerDay), the first
// one of a step like any other. The count is one file of the account, u/<user>/own.json: {v, day, n, open}, n = the
// day's pages so far, open = {project: {t, n, b, m}} what is given to a task that was sent and not settled yet (t = its
// claim's time, n = the pages, b = the project's total before it, m = 1 one page at least: ownTake, o = 1 the
// opening of a project file). A free text box added to a page that came with a project file is one of them too: how many
// places a page has left is the file's word (`own0` in the view: none left, the box shows its price). No
// project's deletion takes anything out of it, and what is given at midnight goes over into the new day (ownSettle).
// What an edit is stands sealed in its envelope, so every edit that goes to
// the GPU class is given what it could letter free (its project's pages, at most those left) before it is sent, whatever
// price stands beside it. The GPU job letters nothing free beyond that (undo_paused, nothing changed) and tells what it
// did as a total per project (status `bx.own`), raised before it letters the first page (deploy/pipeline.py own_gate).
export const ownKey = (cx) => `u/${cx.user}/own.json`;
const OWN_MAX = 5000;   // (the most one task may be given: deploy/pipeline.py OWN_MAX)
const OWN_RUN = 4 * 3600;   // (seconds one task may run at the very most: deploy/modal_app.py TIMEOUT)

/** Until when (Unix seconds) the pages given to the edit claimed at `at` are its own: before busy() can say that no
 * container took it up, or that the one that did is gone, and its pages go to the next edit. It travels with the task
 * (`own_by`), and the GPU job letters nothing free after it: a task taken up late is refused, never lettered twice over. */
const ownBy = (cx, at) => Math.floor(at) + 60 * Math.min(cx.L.taskGraceMinutes, cx.L.activeMinutes);

/** The account's pages for `day`: a new UTC day begins with none, and with everything that is given and not settled. */
function ownRead(cur, day) {
  const d = cur || {}, open = {};
  for (const [id, e] of Object.entries(d.open && typeof d.open === "object" ? d.open : {}))
    if (ID_RE.test(id) && e && Number(e.t) > 0) open[id] = e;
  return { v: 1, day, n: d.day === day ? int(d.n) : 0, open };
}

/** What a task that has ended lettered of the pages it was given (e: its open entry, st: its project's status now, null:
 * gone or not readable). Never taken up: none. A total that is missing or below the one before it: all of them. */
function ownUsed(e, st) {
  if (st && Number(st.updated || 0) <= Number(e.t)) return 0;
  if (e.o === 1 && st && st.state === "failed") return 0;   // (a project file that did not open: nothing of it is here)
  const n = st && st.bx && st.bx.own !== undefined ? int(st.bx.own) : -1;
  return n < int(e.b) ? int(e.n) : Math.max(e.m === 1 ? 1 : 0, n - int(e.b));   // (m: a card was started for it)
}

/** The entry of project `id`, whose task is at work no more, out of `d`: its pages count for the UTC day the task ended in,
 * so one that ended before today is no part of today's. Without a status (st null): when it can last have run. */
function ownSettle(cx, d, id, st) {
  const e = d.open[id];
  if (!e) return;
  delete d.open[id];
  const end = st ? Number(st.updated || 0) : Number(e.t) + cx.L.taskGraceMinutes * 60 + OWN_RUN;
  if (end * 1000 >= Date.parse(d.day)) d.n += ownUsed(e, st);
}

// (one that cannot be read is like a missing one: its last edit counts for all it was given, ownUsed)
const statusNow = async (cx, id) => cleanStatus(await cx.store.getJSONOrNull(chKey(cx, id, "status.json")));

/**
 * Give the edit claimed at `at` of project `id` up to `pages` of the day's pages, after every ended task of the account
 * is settled (this project's too: the claim says none of its runs). relet: a step sent again for its lettering alone
 * (move_letters); taking: the pages "Undo this change" or ➖ letters (freeOf). Neither can be done with fewer pages than it
 * needs: it is refused here then, 409 undo_paused, nothing counted, and starts no card. Both count as one page at least
 * once they ran, for the card. -> the pages given (0 = none left).
 */
async function ownTake(cx, id, plan, pages, at, relet, taking = 0, opens = false) {
  const max = (cx.L[plan] || cx.L.free).ownPagesPerDay;
  await ownFile(cx);
  let n = 0;
  await cx.store.update(ownKey(cx), async (cur) => {
    const mine = await statusNow(cx, id), d = await ownSettled(cx, cur, id, mine);
    const left = Math.max(0, max - ownGone(d));
    n = Math.min(left, pages);
    if ((relet && !n) || left < taking) throw err(409, "undo_paused", "this step can't be undone right now; nothing was changed or charged");
    d.open[id] = { t: at, n, b: mine && mine.bx ? int(mine.bx.own) : 0, ...(relet || taking ? { m: 1 } : {}), ...(opens ? { o: 1 } : {}) };
    return d;
  });
  return n;
}

/** The account's file `cur` as of now: every task that has ended is counted and gone from `open`; id: a project none of
 * whose tasks runs (mine: its status). */
async function ownSettled(cx, cur, id, mine) {
  const d = ownRead(cur, utcDay(cx.now()));
  const others = Object.keys(d.open).filter((k) => k !== id);
  const rows = others.length ? await readRows(cx) : [];
  for (const k of others) {
    const st = await statusNow(cx, k), row = rows.find((r) => r.id === k);
    if (row && busy(cx, row, st)) continue;
    ownSettle(cx, d, k, st);
  }
  ownSettle(cx, d, id, mine);
  return d;
}
/** ... its pages that are used or given. */
const ownGone = (d) => d.n + Object.values(d.open).reduce((s, e) => s + int(e.n), 0);

/** Has the account none of the day's pages left for project `id` at rest, as its next edit would find it (ownTake)? Only
 * read: nothing is written. The plan is asked only where it matters. */
async function ownNone(cx, id) {
  const cur = await cx.store.getJSONOrNull(ownKey(cx));
  if (!cur) return false;
  const gone = ownGone(await ownSettled(cx, cur, id, await statusNow(cx, id)));
  if (gone < Math.min(cx.L.free.ownPagesPerDay, cx.L.paid.ownPagesPerDay)) return false;
  return gone >= (cx.L[(await accountOf(cx, true)).plan] || cx.L.free).ownPagesPerDay;
}

/** The account's file, made with nothing in it when there is none (the store guards a write over a file only: r2.js
 * update), and only then: another edit may have made it since and taken its pages. Asked at every start too, so it is
 * there long before the first edit. */
async function ownFile(cx) {
  if (!(await cx.store.exists(ownKey(cx)))) await cx.store.create(ownKey(cx), { v: 1, day: utcDay(cx.now()), n: 0, open: {} });
}

/** An edit that was refused or not sent gives back what it was given (its own entry only, by its claim's time). */
async function ownBack(cx, id, at) {
  if (!at) return;
  try {
    await cx.store.update(ownKey(cx), (cur) => {
      if (!cur || !cur.open || !cur.open[id] || cur.open[id].t !== at) throw NO_CLAIM;
      const { [id]: _mine, ...open } = cur.open;
      return { ...cur, open };
    });
  } catch (e) { /* (gone, or the write failed: the account's next edit settles it, and nothing ran) */ }
}

/** Settle project `id` now, before its status changes for another reason: it is deleted (without a status all that was given
 * counts), or a task that takes no pages of the day is sent (its new time in the status would move the pages of an edit that
 * ended before midnight into the new day). */
async function ownDrop(cx, id) {
  try {
    await cx.store.update(ownKey(cx), async (cur) => {
      const d = ownRead(cur, utcDay(cx.now()));
      if (!d.open[id]) throw NO_CLAIM;
      ownSettle(cx, d, id, await statusNow(cx, id));
      return d;
    });
  } catch (e) { /* (nothing given to it, or the write failed: the entry stands as wholly used) */ }
}

/**
 * `body.move` = 1 on an edit that holds nothing (no quote / extra / fix / next / who_n / finish_rest / translator, no
 * light mark): -> {move: 1} to go with the task when the project is on price list v2 (`v2`), else {} (dropped unread:
 * one of the day's tasks, as before); 400 bad_task_kind for a mark on anything else.
 */
export function moveOf(body, action, v2) {
  if (body.move === undefined || body.move === null) return {};
  const holds = ["quote", "extra", "fix", "next", "who_n", "finish_rest", "translator", "light"].some((k) => body[k] !== undefined && body[k] !== null);
  if (body.move !== 1 || action !== "edit" || holds)
    throw err(400, "bad_task_kind", "move: 1, with an edit that holds nothing only");
  return v2 ? { move: 1 } : {};
}

/**
 * `body.free` = the pages it letters (1 …) on an edit that only takes something back: "Undo this change" of a marked line (1),
 * ➖ on added boxes (each page they are on). It holds nothing and has no other mark: -> {free: pages} when the project is on
 * price list v2 (`v2`), else {} (dropped unread: one of the day's tasks, as before); 400 bad_task_kind for a mark on
 * anything else. Such an edit is one of the day's moves, not of its tasks, and uses one of the account's own pages of the day
 * at least (ownTake: a card is started for it); with fewer pages left than it needs it is not sent. The GPU job gets the
 * mark as 1, counts the pages itself, and refuses a marked edit whose sealed fields are anything else (deploy/pipeline.py
 * free_kind: bad_task, nothing changed), so the mark spares no other task and starts no more cards than the day has own pages.
 */
export function freeOf(body, action, v2) {
  if (body.free === undefined || body.free === null) return {};
  const other = ["quote", "extra", "fix", "next", "who_n", "finish_rest", "translator", "light", "move"].some((k) => body[k] !== undefined && body[k] !== null);
  if (!Number.isInteger(body.free) || body.free < 1 || body.free > OWN_MAX || action !== "edit" || other)
    throw err(400, "bad_task_kind", "free: the pages it letters, with an edit that holds nothing only");
  return v2 ? { free: body.free } : {};
}

/**
 * 🪶 The light run: the page marks a page action (🙈 hide / show, 🗑 delete), a changed style note or a change of the
 * names list alone (no page in it) `light: 1`. Such an edit runs no model, so the Modal start sends it to a processor-only container instead of the GPU
 * (deploy/modal_app.py spawn_target). A clear label beside the envelope that picks the machine only: what is held,
 * counted and billed is what a free ↶ / ↷ gets (one of the day's moves, no credits), and the job
 * refuses a marked task whose sealed kind is another (deploy/pipeline.py light_kind: bad_task, the project as it was).
 * `st` = the project's status now (rc.status): the mark goes on only for a project at rest (done, or its pages waiting
 * for their words) with every page lettered (n_done = n_pages), where the job fetches the named page's pictures only
 * (pipeline.py _Run._lazy_ok wants every page's lettered picture); otherwise it fetches the whole project (up to 200
 * pages; a quote's 🙈 before any page is lettered) and the task goes to the GPU class unmarked, as before the light run,
 * one of the day's tasks.
 * `on` = the Worker's switch (price.js lightOn, LIGHT_RUN): off, the mark is dropped unread, as before the light run.
 * (A free ↶ / ↷ gets the mark from the Worker itself, never from the page, in every state it is sent in: boxTask. It
 * goes to the GPU class while the switch is on only when the light class just said move_letters: the
 * light class holds a whole project's fetch beside its saved pages, deploy/modal_app.py LIGHT.)
 * -> {light: 1} to go with the task, or {} (no mark); 400 bad_task_kind for a mark on anything but such an edit.
 */
export function lightOf(body, action, st, on) {
  if (!on || body.light === undefined || body.light === null) return {};
  const holds = ["quote", "extra", "fix", "next", "who_n", "finish_rest", "translator"].some((k) => body[k] !== undefined && body[k] !== null);
  if (body.light !== 1 || action !== "edit" || holds)
    throw err(400, "bad_task_kind", "light: 1, with an edit that holds nothing only");
  return atRest(st || {}) ? { light: 1 } : {};
}
/** Does the project rest with every page lettered (the light class then fetches the named page only)? */
const atRest = (s) => (s.state === "done" || s.state === AWAITING) && int(s.n_pages) > 0 && int(s.n_done) >= int(s.n_pages);

/** `base` beside the envelope: the project's `rev` as the page showed it when a paid edit or redo was made there. The project
 * moved on since (another tab, device or agent changed it, maybe with this very change) = refused before the envelope is
 * taken, before any price: nothing is held, and the page reads the project again. A page that sends none: as before. */
function movedGate(body, st) {
  if (body.base === undefined || body.base === null) return;
  if (!Number.isSafeInteger(body.base) || body.base < 0) throw err(400, "bad_base", "base: the project's rev as the page showed it, a whole number");
  if (int(st.rev) > body.base)
    throw err(409, "project_moved", "this project was changed since it was last read here: nothing was taken or held; read it again first", { rev: int(st.rev) });
}

/** A task of a started project (routes resume / edit / redo). Its claim of the project (takeEnvelope) and its place
 * among the jobs at once (reserveAtOnce: claim.ao) and the pages it was given (ownTake: claim.own) go back when the task is
 * refused or not sent after them (giveClaim, giveAtOnce, ownBack). claim.sent: the task was sent (or maybe sent); only then does its place stay, for the row written after
 * the send. (claim.done comes earlier for a box task that holds credits: its row and `unmark` say what the project is
 * from its hold on, but a hold or send refused after it leaves nothing running, so the place goes back all the same.) */
export async function task(cx, id, route, request) {
  const claim = { at: 0, worked: 0, mine: "", was: null, done: false, light: false, ao: "", own: 0, sent: false };
  try {
    return await taskOf(cx, id, route, request, claim);
  } catch (e) {
    // (the list could not be read for the row's write before a hold (boxTask holdIt): nothing was written or held, so the
    // claim goes back whole, or the project would read busy until the grace time is over)
    if (e && e.broken && !claim.sent) claim.done = false;
    await giveClaim(cx, id, claim);
    if (!claim.sent) {
      await giveAtOnce(cx, id, claim.ao);
      await ownBack(cx, id, claim.own);
    }
    throw e;
  }
}

async function taskOf(cx, id, route, request, claim) {
  blockedGate(cx);
  await getRow(cx, id);
  await settleFinished(cx);   // this project's own earlier hold too, when it ended and was not read since
  const row = await getRow(cx, id);
  const action = ACTIONS[route];
  const body = await readJSON(request, { max: ENVELOPE_BODY_MAX });
  await sentBefore(cx, row, body);   // (409 envelope_reused: before "busy" and every price)
  if (row.deleting) throw deletingErr();
  if (!row.started) throw err(409, "not_started", "this project has not started yet");
  const rc = await readProject(cx, row);
  if (rc.busy || ACTIVE.includes(rc.status.state)) throw busyErr();
  movedGate(body, rc.status);
  const nPages = rc.status.n_pages || Number(row.n_pages || 0);
  const done = rc.status.n_done;
  const waits = rc.status.state === AWAITING;   // prepared pages wait for their words, or for the Mix grid
  // The clear fields beside the envelope that say what a ▶ Continue is (numbers and a flag; what they mean per page is
  // sealed, and the GPU job refuses a task whose sealed fields do not match them):
  //   who_n {app, agent, me}  a who change: the decided pages per kind after it (the Mix grid's confirm, a later change)
  //   finish_rest true        "finish the rest with this app's model"
  //   translator "gemma"      Hy4 could not be reached and the person chose Gemma 4 for the project
  //   neither                 a plain continue after a stop or a failure
  const light = lightOf(body, action, rc.status, lightOn(cx.env));   // 🪶 checked before anything is taken (the envelope, a task of the day)
  // the task's time, written with its claim: never before the status read for it (the GPU container's clock may be ahead
  // of the Worker's), so that status counts as written before the task and the row stays busy until the pipeline writes.
  // B2: it stays the task's time: the rows written later (the hold, the row after the send) keep it, never a later
  // stamp. The claim comes before the send, so every status the run writes is later; a later stamp could fall after a
  // fast run's last write (a warm container), and the project would read "starting" until the grace time ended
  claim.at = Math.max(cx.nowS(), Number(rc.status.updated || 0));
  // (the seconds it was at work before it rested for the answer this task brings: the row's `since`)
  claim.worked = waits && sinceOf(row) ? Math.max(0, Number(rc.status.updated || 0) - sinceOf(row)) : 0;
  claim.light = light.light === 1;   // (written with the claim: the row's light_task, gpuWaits)
  if (row.bx) return boxTask(cx, row, rc, action, body, request, claim, light);   // a project of the box rule (box.js)
  moveOf(body, action, false);   // ↶ ↷ (the free move's mark: price list v2 only; here checked and dropped)
  freeOf(body, action, false);   // (the same for the mark of "Undo this change" and ➖)
  if ((body.quote !== undefined && body.quote !== null) || (body.extra !== undefined && body.extra !== null))
    throw err(400, "bad_task_kind", "quote or extra: only for a project that is priced by its text boxes");
  const asked = { who: body.who_n !== undefined && body.who_n !== null, finish: body.finish_rest !== undefined && body.finish_rest !== null,
    translator: body.translator !== undefined && body.translator !== null };
  if ((asked.who || asked.finish) && (action !== "continue" || !whoOn(cx.env) || (asked.who && asked.finish) || (asked.finish && body.finish_rest !== true)))
    throw err(400, "bad_task_kind", "who_n or finish_rest: one of them, with a continue only, where who translates is switched on");
  if (asked.translator) {
    if (action !== "continue" || !hy4On(cx.env) || asked.who || asked.finish || body.translator !== "gemma")
      throw err(400, "bad_task_kind", "translator: \"gemma\" alone, with a continue only, where the translator choice is switched on");
    if (translatorOf(row.options) !== "hy4")
      throw err(409, "not_hy4", "this project is not translated by Hy4 Flash: there is nothing to switch");
  }
  const whoN = asked.who ? checkWhoN(body.who_n, rc.status.n_pages) : null;
  const kind = whoN ? "who" : asked.finish ? "finish" : asked.translator ? "switch" : "plain";
  // an edit or a redo runs the project's missing stages for every page, and the GPU job takes no page limit for them:
  // only a project whose pages are all lettered may have one (the rest is lettered, and held for, by ▶ Continue), or
  // one that waits (every page is prepared and paid for as prepared; this app's translator runs on none of them there)
  const lettered = nPages > 0 && done >= nPages;
  if (action !== "continue" && !lettered && !waits)
    throw err(409, "not_finished", "this project is not finished: continue it first, then change its pages", { pages: nPages, done });
  // ▶ Continue letters what is left. A project that ended well with every page lettered has nothing left, and a task
  // for it would only make the GPU job fetch and open the whole project: refused before anything is taken or sent.
  // The same for a project that waits: only a who change or "finish the rest" moves it on. A who change is taken in
  // every rest state (a finished page may be given to another kind).
  const finish = kind === "finish" ? finishTarget(rc.status, whoOf(row.options)) : null;
  if (action === "continue" && ((kind === "plain" && ((lettered && rc.status.state === "done") || waits))
    || (kind === "finish" && (!waits || finish.waiting < 1))))
    throw err(409, "nothing_to_continue", waits ? "this project waits for its translations: there is nothing to continue"
      : "this project is finished: there is nothing left to continue", { pages: nPages, done });
  const envelope = await takeEnvelope(cx, row, action, request, body, claim, claim);   // (409 busy: another task took it first)
  let held = false;
  let taskDay = null;    // the UTC day whose count took this task
  // edit / redo: no page more than are lettered now (a waiting project: than are prepared, which is all of them)
  let maxPages = waits ? Math.max(done, nPages) : done;
  // the bill reached so far and what it costs (price.js): for a plain project its lettered pages, one each; the app
  // pages Hy4 translated at Hy4's rate (an Hy4 project aims every app page at it; a project switched to Gemma 4 keeps
  // the ones Hy4 did, and the switch itself aims at Gemma 4 for the rest)
  const rate = ratesWithHy4(cx.env);
  const bill = billOf(rc.status, billAt(cx.env));
  const paidFor = pagesIn(bill);
  const hy4Bill = hy4Pages(bill, rc.status);
  const hy4Of = (target) => ({ bill: hy4Bill,
    target: kind === "switch" ? Math.min(hy4Bill, cleanBill(target).app) : hy4Pages(target, rc.status, row.options) });
  if (action === "continue") {   // the pages not lettered yet are held again
    const acct = await accountOf(cx, false);   // (the month's free pages: a project of the page rule)
    const p = cx.L[acct.plan] || cx.L.free;
    // a project started before this month takes no free pages of this month (they count to the month it was started in)
    const old = await cx.ledger.startedBefore(cx.user, id, cx.now());
    const available = old ? Math.max(0, acct.balance) : acct.available;
    const who = whoOf(row.options);
    let known = true;
    let total = Math.max(nPages, done);   // a who change, finish the rest: the pages are known (they are prepared)
    let target;
    let needTarget = null;
    if (kind === "who") target = whoTarget(whoN, total, who);
    else if (kind === "finish") target = finish.target;
    else if (kind === "switch" && waits) target = bill;   // a waiting project: the choice is recorded, nothing runs
    else if (lettered) {
      // every page lettered, but the project did not end well (its last step failed): nothing to hold, not even the allowance
      total = done;
      target = bill;
    } else {
      // a plain continue: the pages not billed yet, by the status's own counts and the project's mode
      const pf = pagesFor(cx, row, p, available, paidFor);
      ({ known, total } = pf);
      target = continueTarget(rc.status, who, total);
      needTarget = continueTarget(rc.status, who, Math.max(nPages, paidFor));   // for an archive or a strip the count is a hint
    }
    let hold = holdFor(target, bill, rate, hy4Of(target));
    // pages are left to do and their price rounds to nothing: one page is held all the same (as a start does)
    if (hold < 1 && total > paidFor) hold = 1;
    const need = known ? hold : holdFor(needTarget, bill, rate, hy4Of(needTarget));
    if (need > available || hold > available || (hold < 1 && (need > 0 || paidFor < 1))) {
      const pages = Math.max(need, 1);
      if (old && pages <= acct.available)
        throw err(402, "continue_needs_credits", "this project was started last month: continuing it needs credits",
          { pages, available });
      throw await shortErr(cx, pages, available, "not enough pages left in your account for the rest of this project");
    }
    claim.ao = await reserveAtOnce(cx, id, acct.plan);   // (429 jobs_at_once; given back by task when nothing is sent)
    // a hold still open at rest (PRICE_BILL_AT = lettered keeps it through the wait) is settled before the task, whatever
    // the task holds: the task's counts are then settled from its own hold, never from one agreed for an earlier task
    if (row.held) {
      await settleHeld(cx, row, rc);
      await patchRows(cx, { [id]: { held: false } });
    }
    taskDay = await takeTask(cx, acct.plan, action);   // counted whether it holds pages or not, letters one or fails
    if (hold > 0) {
      try {
        await cx.ledger.hold(cx.user, id, hold, cx.now(), cx.L, "a");
      } catch (e) {
        await giveTaskBack(cx, taskDay);
        throw e;
      }
      held = true;
    }
    maxPages = Math.max(1, total);
  } else {
    // edit / redo: no pages held; one of the day's tasks is taken, or of its moves for one marked light (the last check)
    const acct = await accountOf(cx);
    claim.ao = await reserveAtOnce(cx, id, acct.plan);   // (429 jobs_at_once; given back by task when nothing is sent)
    taskDay = await takeTask(cx, acct.plan, action, claim.light);
  }
  // the clear kind of a continue goes with the task: the GPU job refuses sealed fields that do not match it
  const t = { user: cx.user, job: id, action, options: row.options, max_pages: maxPages, envelope,
    ...(kind === "who" ? { who_n: whoN } : {}), ...(kind === "finish" ? { finish_rest: true } : {}),
    ...(kind === "switch" ? { translator: "gemma" } : {}), ...light };
  let unsure = false;
  try {
    await sendTask(cx.env, cx.fetch, t);
  } catch (e) {
    // an answer that did not arrive (modal.js `unsure`): the task stands as sent, its hold kept (as start)
    if (!(e && e.unsure)) {
      if (held) await cx.ledger.settle(cx.user, id, billedPages(bill, rate, hy4Bill), cx.now(), cx.L);   // nothing ran: the new hold comes back
      if (taskDay) await giveTaskBack(cx, taskDay, claim.light);   // a task that was not sent is not counted
      throw e;   // (and its claim goes back: task)
    }
    unsure = true;
  }
  claim.done = claim.sent = true;   // sent (or maybe sent): the claim and the place stand, the row below says so
  // the switch: the project's clear option follows (later holds at Gemma 4's rate; the Hy4 pages keep their count)
  const switched = kind === "switch" ? { options: Object.fromEntries(Object.entries(row.options || {}).filter(([k]) => k !== "translator")) } : {};
  // (the task's time is its claim's, B2: never before the status read for it, never after the run's own writes; the
  // place among the jobs at once goes with this write: task_at keeps the project busy from here on)
  await patchRows(cx, { [id]: (r) => ({ task_at: claim.at, state: "queued", ao: undefined, seen: seenSent(r, claim), ...(held ? { held: true } : {}), ...switched }) });
  return json({ queued: 1, tasks_left_today: cx.tasksLeft, ...(unsure ? { unsure: 1 } : {}) });
}

/**
 * A task for a project of the box rule (box.js; every such project is translated by this app). What a ▶ Continue is:
 *   quote {n, a, credits}   the confirm of the quote the project waits for (state awaiting, note code quote): the boxes
 *                           to translate, the signs / sound effects among them, and the credits the person saw. They
 *                           must be the numbers of the status now (409 quote_changed with the current ones if not; 409
 *                           quote_needed when left out); the same n and a are sealed in the envelope, and the GPU job
 *                           refuses a confirm whose sealed, clear and own numbers differ. The credits are held here.
 *   translator "gemma"      Hy4 could not be reached and the person chose Gemma 4 for the rest
 *   lang 1                  🈯 the answer to the question on the page language (state awaiting, note code other_lang):
 *                           which language is sealed (page_lang), the clear word is the same for both answers. src_enc =
 *                           the same language for the row, sealed under the account key like its title. It holds
 *                           what the start held (`next`; with `quote_auto` the start's limit), and is not one of the
 *                           day's tasks the first time (the start it belongs to was one). Nothing else but a page
 *                           action or a changed line list moves such a project: 409 other_lang
 *   neither                 a plain continue after a failure: the pages not read yet are read, the confirmed boxes not
 *                           lettered yet are lettered; held: what that costs beyond what the project was charged so far
 *                           (so the reading of a failed page, given back when the project failed, is held again)
 *   edit + extra {n, credits}  a paid edit (box.js, the header's last part) of a lettered project at rest: holds what n
 *                           boxes more cost at the project's translator now (box.js extraHold); 409 quote_changed
 *                           {n, credits} when the page priced them otherwise, 409 quote_needed while the project waits
 *                           for its quote, 402 when the account lacks them; nothing to hold: no hold. The task carries
 *                           extra {n, credits}; the GPU job letters it only when n is its own count for the page
 * Any other edit or redo holds nothing (list v 1; under v 2 a page already lettered is a fix: fix {p, b, credits},
 * fixCredits): re-lettering, text edits, the free added boxes and redos are free. No task
 * translates a box beyond the confirmed quote or a paid edit's n (the GPU job's gate), so no task can cost more than was
 * held for it; and the ledger never takes more than a hold (schema.sql settle_credits).
 */
async function boxTask(cx, row, rc, action, body, request, claim, light) {
  const id = row.id;
  const st = rc.status;
  const has = (k) => body[k] !== undefined && body[k] !== null;
  const nPages = st.n_pages || Number(row.n_pages || 0);
  const done = st.n_done;
  const waits = st.state === AWAITING;
  // a project file that did not open has nothing to go on with; one that did is said to have, before any task that may fail
  if (openFailed(row, st)) throw openFailedErr();
  if (row.open === 1) await patchRows(cx, { [id]: { open: 2 } });
  if (has("who_n") || has("finish_rest"))
    throw err(400, "bad_task_kind", "who_n or finish_rest: not for a project that is priced by its text boxes");
  let kind = "plain";
  if (has("translator")) {
    if (action !== "continue" || !hy4On(cx.env) || has("quote") || body.translator !== "gemma")
      throw err(400, "bad_task_kind", "translator: \"gemma\" alone, with a continue only, where the translator choice is switched on");
    if (translatorOf(row.options) !== "hy4")
      throw err(409, "not_hy4", "this project is not translated by Hy4 Flash: there is nothing to switch");
    kind = "switch";
  }
  const asks = asksLang(st);
  if (has("lang")) {
    if (action !== "continue" || body.lang !== 1 || has("quote") || has("translator") || has("may_ask"))
      throw err(400, "bad_task_kind", "lang: 1 alone, with a continue only");
    kind = "lang";
  }
  if (has("src_enc") && (kind !== "lang" || !isSrcEnc(body.src_enc)))
    throw err(400, "bad_task_kind", "src_enc: the sealed page language, with the answer to its question only");
  const again0 = kind === "plain" && action === "continue" && !has("quote") && startAgain(cx, row, st);   // (a failed start, made again with its limit)
  const limitAsked = kind === "lang" || again0 ? checkAuto(body.quote_auto) : 0;
  if (limitAsked === null) throw err(400, "bad_quote_auto", "quote_auto: a whole number from 0");
  const ask = mayAsk(cx, row, body);
  const asked = has("quote") ? checkQuote(body.quote) : null;
  if (has("quote")) {
    if (action !== "continue" || !asked) throw err(400, "bad_quote", "quote: {n, a, credits}, whole numbers, with a continue only");
    kind = "quote";
  }
  const extra = has("extra") ? checkExtra(body.extra) : null;
  if (has("extra")) {
    if (action !== "edit" || !extra) throw err(400, "bad_extra", "extra: {n, credits}, whole numbers, n from 1, with an edit only");
    kind = "extra";
  }
  // point 1 A: the numbers the page showed for a plain ▶ Continue or the switch (the view's next / next_switch)
  const shown = has("next") ? checkNext(body.next) : null;
  if (has("next") && (!shown || action !== "continue" || kind === "quote"))
    throw err(400, "bad_next", "next: {credits, up_to} as the page was shown them, with a plain continue or the translator switch only");
  const price = priceOf(row, cx.env);
  // pricing v2, a fix: the pages it letters again and the text boxes on them as the page counted them, and its price
  // (box.js fixCredits; with a paid edit's `extra` beside it, held together). The GPU job refuses it when its own count
  // is higher, and counts at most these numbers
  const fix = has("fix") ? checkFix(body.fix) : null;
  if (has("fix") && (!fix || (action !== "edit" && action !== "redo") || !isV2(price)))
    throw err(400, "bad_fix", "fix: {p, b, credits}, whole numbers, with an edit or a redo of a project priced by its pages and text boxes only");
  const move = moveOf(body, action, isV2(price));   // ↶ ↷ a free move: on the light class, counted apart from the day's tasks
  const moving = move.move === 1;
  const taking = freeOf(body, action, isV2(price)).free || 0;   // "Undo this change", ➖: free too, lettered on the GPU class
  // 🪶 ... and run on the processor-only class: it puts the pages' files back from their saved pages, nothing erased or
  // lettered (a move whose plan would letter a page is refused there, move_letters, nothing changed: deploy/pipeline.py
  // _light_move). The Worker's own mark (moveOf refuses the page's), by lightOf's switch,
  // in every state a move is sent in (below: every page lettered, done / failed / stopped, or the project waits): a
  // project not at rest is fetched whole there, which the light class holds (deploy/modal_app.py LIGHT) up to 200 pages;
  // one of more goes there only at rest (atRest), else to the GPU class. Written with
  // the claim (takeEnvelope: the row's light_task, gpuWaits).
  // relet: the light class just said so of this project (its own status, never the page's word): the step sent again
  // goes to the GPU class, which letters the page, free (`letters` 1; it counts as one page at least: ownUsed)
  const relet = moving && lightOn(cx.env) && st.error_code === "move_letters";
  const lit = relet ? {} : moving && lightOn(cx.env) && (nPages <= BASE_PAGES || atRest(st)) ? { light: 1 } : light;
  claim.light = lit.light === 1;
  // one of the day's moves only so (and any other task marked light): switched off, a move goes unmarked to the GPU class
  // and is one of the day's tasks (still free, still `move: 1` for the job's check), so a card started for one stays
  // under the task cap
  let dayMove = relet || claim.light;
  const hy4 = translatorOf(row.options) === "hy4" && kind !== "switch";
  const now = boxCharge(cx, row, rc);
  const paid = now.gross;      // what the project's counts cost so far (written-off credits are not new work)
  const quote = quoteOf(st, price, nPages, hy4, paid);     // the quote it waits for, or null
  const lettered = nPages > 0 && done >= nPages;
  if (action !== "continue" && !lettered && !waits)
    throw err(409, "not_finished", "this project is not finished: continue it first, then change its pages", { pages: nPages, done });
  if (asks && kind !== "lang" && (action !== "edit" || kind === "extra" || fix))
    throw err(409, "other_lang", "this project waits for an answer: its first pages look like another language than the one chosen");
  if (kind === "lang" && !asks) throw err(409, "no_question", "this project does not ask for its page language");
  if (action === "continue") {
    if (kind === "quote" && !quote) throw err(409, "no_quote", "this project does not wait for a quote to be confirmed");
    if (kind !== "quote" && quote) throw err(409, "quote_needed", "this project waits for its quote: confirm it to go on", quote);
    if (kind === "quote" && (asked.n !== quote.n || asked.a !== quote.a || asked.credits !== quote.credits))
      throw err(409, "quote_changed", "the project changed since this quote was shown: look at the new one", quote);
    if (kind !== "quote" && kind !== "lang" && ((lettered && st.state === "done") || waits))
      throw err(409, "nothing_to_continue", waits ? "this project waits: there is nothing to continue"
        : "this project is finished: there is nothing left to continue", { pages: nPages, done });
  }
  // a paid edit: priced here from the project's counts (the page did the same from the view's `extra`)
  let extraCredits = 0;
  if (kind === "extra") {
    if (quote) throw err(409, "quote_needed", "this project waits for its quote: confirm it to go on", quote);
    if (waits || !lettered)
      throw err(409, "not_finished", "this project is not finished: continue it first, then change its pages", { pages: nPages, done });
    extraCredits = extraHold(st.bx || null, price, extra.n, hy4, paid);
    if (extra.credits !== extraCredits)
      throw err(409, "quote_changed", "the project changed since this price was shown: look at the new one",
        { n: extra.n, credits: extraCredits });
  }
  const fixHold = fix ? fixCredits(price, fix.p, fix.b) : 0;
  if (fix && fix.credits !== fixHold)
    throw err(409, "quote_changed", "the price of this fix is another one: look at the new one", { p: fix.p, b: fix.b, credits: fixHold });
  // pricing v2: a confirm or a ▶ Continue that is a further run (box.js againOf; the quote and the view's next hold it)
  // (every page lettered, the project not ended well: nothing is left to letter, so it is no further run and holds nothing)
  const again = action === "continue" && (kind === "quote" ? !!(quote && quote.again) : !lettered && againOf(st.bx || null, st.state, price));
  // the price the person said yes to with this task, or null: a free step, which can hold nothing (yesOf)
  const yesTo = (budget) => yesOf(action, { free: moving || claim.light, next: shown, auto: budget, quote: asked,
    change: kind === "switch", answer: kind === "lang", extra, fix });
  const envelope = await takeEnvelope(cx, row, action, request, body, claim, claim);   // (409 busy: another task took it first)
  const acct = await accountOf(cx, true);
  // every edit under pricing v2, whatever it holds: the pages the GPU job may letter on the service's own cost (ownTake).
  // A task on the light class letters nothing: 0
  const own = action === "edit" && isV2(price) ? { own: 0 } : {};
  if (own.own === 0 && !claim.light) {
    claim.own = claim.at;
    own.own = await ownTake(cx, id, acct.plan, Math.min(OWN_MAX, Math.max(1, nPages)), claim.at, relet, taking);
    own.own_by = ownBy(cx, claim.at);
    if (taking) {   // ("Undo this change", ➖: one of the day's moves: freeOf)
      own.free = 1;
      dayMove = true;
    }
  } else if (isV2(price)) await ownDrop(cx, id);
  let hold = 0;
  let auto = 0;       // the start's limit again (🈯 with the answer; ▶ Continue: startAgain): the boxes' budget in its hold (start: auto)
  let held = false;
  let holdN = null;   // the ledger's number of this task's hold
  let taskDay = null;
  let maxPages = waits ? Math.max(done, nPages) : done;   // edit / redo: as for a project of the page rule
  // the row as it rests now, for a task that holds credits and is then not sent (below)
  const rested = { task_at: row.task_at || 0, mark: row.mark, state: row.state, held: false, hold_n: null, light_task: row.light_task ? 1 : 0, since: row.since,
    ...(kind === "lang" ? { auto: 0, answered: row.answered ? 1 : undefined } : again0 ? { auto: 0 } : {}) };
  const unmark = async () => {
    try { await patchRows(cx, { [id]: rested }); } catch (e) { /* the task's grace time ends it: the read after it settles */ }
  };
  // a hold left open at rest (its settle failed before) is settled before any task is sent, whatever the task holds:
  // the new task's counts must never be settled from a hold agreed for an earlier one. (open: the ledger holds a newer
  // hold than this row knew of: left alone, and this task's own hold is then refused as started_already)
  // A task that holds nothing never runs beside an open hold, known to the row or not: a free step's counts would be
  // settled from credits agreed for something else. Refused as busy, nothing sent; the row says held, whichever hold it
  // is, so the next read of the project settles it from the counts as they are, and the step can be made then.
  const settleOpen = async () => {
    let open = false;
    if (row.held) {
      const r0 = await settleHeld(cx, row, rc);
      open = !!(r0 && r0.open);
      if (!open)
        await patchRows(cx, { [id]: { held: false, auto: 0, hold_n: null, ...(now.seen ? { billed: seenAfter(now.seen, r0) } : {}) } });
    }
    if (hold > 0) return;
    if (!row.held) open = await cx.ledger.isHeld(cx.user, id);
    if (!open) return;
    logLine("alarm: a free task beside an open hold refused", cx.user, id, action);
    await patchRows(cx, { [id]: { held: true, hold_n: null } });
    throw busyErr();
  };
  // the task's time is its claim's (taskOf; B2): never before the status read for it (the GPU container's clock may be
  // ahead of the Worker's), so that status counts as written before the task and the row stays busy until the pipeline
  // writes again; and never a later stamp, which a fast run's last write could come before
  const taskAt = () => claim.at;
  const holdIt = async (old = false) => {
    try { await freeMonth(cx, row); } catch (e) {   // nothing is held or marked yet
      if (taskDay) await giveTaskBack(cx, taskDay);
      throw e;
    }
    // (bought credits only: also for a project that took this month's free ones while nothing was on sale)
    const L = old ? noFree(cx.L) : cx.L;
    // The row first: it says "held, a task under way" before the ledger holds anything. A call that is cut short
    // after its hold or its send (the Worker stopped, an answer that did not arrive) then leaves a row that the first
    // read after the task's grace time settles from the project's own counts (nothing ran: all of it comes back),
    // never credits held that no row knows of. Counts that rose with nothing held go into the record now, written off
    //: this hold is sized from them, and its settle must never take them
    claim.done = true;   // from here on this row write and `unmark` say what the project is (not the claim's give-back)
    try {
      await patchRows(cx, { [id]: { task_at: taskAt(), state: "queued", held: true, hold_n: null,
        ...(kind === "lang" ? { auto, answered: 1 } : auto > 0 ? { auto } : {}), ...(now.rose ? { billed: now.seen } : {}) } });
      // (a second confirm at the same moment finds the hold of the first: 409 started_already)
      const take = async () => (await cx.ledger.holdCredits(cx.user, id, hold, cx.now(), L, "a", yesTo(auto))).holds;
      try { holdN = await take(); } catch (e) {
        // (as a start: a limit never makes the task fail that holds without it)
        if (!(auto > 0 && e && e.code === "not_enough_credits")) throw e;
        hold -= auto;
        auto = 0;
        holdN = await take();
      }
    } catch (e) {
      // the ledger's clear "no" (nothing was taken): the row rests again. Any other end (another call's hold, an
      // answer that did not arrive) leaves the row as it is, and that read settles whatever the ledger holds
      if (e && (e.code === "not_enough_credits" || e.code === "billing_rule" || e.refused)) await unmark();
      if (taskDay) await giveTaskBack(cx, taskDay);
      throw e;
    }
    held = true;
  };
  if (action === "continue") {
    // a project started before this month takes no free credits of this month while credits are sold (boughtOnly)
    const { plan: p, available, old, aside } = await boxMeans(cx, row, acct, kind !== "quote" && startAgain(cx, row, st));
    let total;
    let need;
    let h = null;
    if (kind === "quote") {
      hold = need = quote.credits;
      const bx = st.bx || null;
      total = Math.max(nPages, bx ? bx.rd.app + bx.rd.agent + bx.rd.me + bx.rd.choose : 0);
    } else if (lettered) {
      // the view showed no numbers for it (boxView's `next`); a page that still shows some holds nothing all the same
      total = done;
      hold = need = 0;
    } else {
      // no page was read yet and the Worker cannot know how many there are (an archive, a PDF, a strip that failed
      // before it was opened): the reading of as many pages as its start would hold now is held (upToPages)
      h = boxContinueHold(cx, row, st, paid, hy4, p, available, aside);
      ({ total, need, hold } = h);
    }
    if (need > available || hold > available) {
      const credits = Math.max(need, hold);
      if (old && credits <= acct.available)
        throw err(402, "continue_needs_credits", "this project was started last month: continuing it needs credits",
          { credits, available });
      throw await shortErr(cx, credits, available, "not enough credits left in your account for this", true);
    }
    if (h) sameNext(cx, row, shown, nextOf(h), kind === "switch" ? "switch" : action);   // (a confirm: its quote check)
    if (h && limitAsked > 0 && whoOf(row.options) === "app") {   // the start's limit, as start() takes it; 🈯 never a higher one than the start's
      const limit = kind === "lang" ? Math.min(quoteLimitOf(settingsGet(cx.info, await cx.store.getJSON(`u/${cx.user}/settings.json`))), row.agreed ? row.agreed.auto : 0) : aside;
      auto = Math.max(0, Math.min(limitAsked, limit, available - hold));
      hold += auto;
    }
    claim.ao = await reserveAtOnce(cx, id, acct.plan);   // (429 jobs_at_once; given back by task when nothing is sent)
    await settleOpen();
    // counted whether it holds credits or not; 🈯 but not a project's first answer: its start was counted, and it was our
    // question. (Every later one is, so no task runs uncounted twice)
    if (kind !== "lang" || row.answered) taskDay = await takeTask(cx, acct.plan, action);
    if (hold > 0) await holdIt(old);
    maxPages = Math.max(1, total);
  } else if (kind === "extra" || fix) {
    const { available, old } = await boxMeans(cx, row, acct);
    hold = extraCredits + fixHold;
    if (hold > available) {
      if (old && hold <= acct.available)
        throw err(402, "continue_needs_credits", "this project was started last month: a paid edit or a fix of it needs credits",
          { credits: hold, available });
      throw await shortErr(cx, hold, available, "not enough credits left in your account for this", true);
    }
    claim.ao = await reserveAtOnce(cx, id, acct.plan);   // (429 jobs_at_once; given back by task when nothing is sent)
    await settleOpen();
    taskDay = await takeTask(cx, acct.plan, action);
    if (hold > 0) await holdIt(old);
  } else {
    claim.ao = await reserveAtOnce(cx, id, acct.plan);   // (429 jobs_at_once; given back by task when nothing is sent)
    await settleOpen();
    taskDay = await takeTask(cx, acct.plan, action, dayMove);   // (a free ↶ / ↷, a task marked light, one that only takes back: one of the day's moves)
  }
  // the clear kind goes with the task (the GPU job refuses sealed fields that do not match it); bx: the box rule's gate
  // (bx 2: pricing v2; again: a further run, the GPU job counts its fixed setup once it letters a page; fix: the fix's
  // numbers, which the GPU job checks against its own count and the sealed fix_ok)
  // (a plain continue asks only while nothing was read: a start that broke off before its pages were seen)
  const mayAskNow = ask && action === "continue" && kind === "plain" && !row.answered && !(st.bx && st.bx.rd.app > 0);
  const t = { user: cx.user, job: id, action, options: row.options, max_pages: maxPages, envelope, bx: bxOf(row, cx.env),
    ...(kind === "quote" ? { quote: { n: quote.n, a: quote.a, credits: quote.credits } } : {}),
    ...(kind === "switch" ? { translator: "gemma" } : {}),
    ...(kind === "lang" ? { lang: 1 } : {}), ...(auto > 0 ? { auto: autoOf(price, hy4, auto) } : {}),
    ...(mayAskNow ? { may_ask: 1 } : {}),
    ...(kind === "extra" ? { extra: { n: extra.n, credits: extraCredits } } : {}),
    ...(fix ? { fix: { p: fix.p, b: fix.b, credits: fixHold } } : {}),
    ...(again ? { again: 1 } : {}), ...lit, ...move, ...(relet ? { letters: 1 } : {}), ...own };   // 🪶 (lightOf, in task; a free move's, above) ↶ ↷ (moveOf)
  let unsure = false;
  try {
    await sendTask(cx.env, cx.fetch, t);
  } catch (e) {
    // an answer that did not arrive (modal.js `unsure`): the task may run all the same, so it stands as sent:
    // its hold is kept, the row says so, the task is counted; the read after the grace time settles it from the
    // project's own counts (never picked up: nothing ran, all of it comes back)
    if (!(e && e.unsure)) {
      if (held) {
        await settleNothing(cx, row, holdN);   // nothing ran: the new hold comes back (this call's hold only)
        await unmark();                        // (after it: a settle that failed leaves the row held, for the read to settle)
      }
      if (taskDay) await giveTaskBack(cx, taskDay, dayMove);
      throw e;   // (and a claim with no hold goes back: task)
    }
    unsure = true;
  }
  claim.done = claim.sent = true;   // sent (or maybe sent): the claim and the place stand, the row below says so
  // the switch: the project's clear option follows, and rule (c): what was confirmed until now was confirmed at Hy4's rate
  // (the project translated with Hy4 from its start; the switch goes one way only), so it keeps that rate
  const bx0 = st.bx || null;
  const switched = kind === "switch" ? { options: Object.fromEntries(Object.entries(row.options || {}).filter(([k]) => k !== "translator")),
    hy4_ok: { n: bx0 ? bx0.ok.app : 0, a: bx0 ? bx0.oka.app : 0 } } : {};
  // (the place among the jobs at once goes with this write: task_at keeps the project busy from here on)
  await patchRows(cx, { [id]: (r) => ({ task_at: taskAt(), state: "queued", ao: undefined, seen: seenSent(r, claim),
    ...(held ? { held: true, hold_n: holdN } : {}), ...switched, ...(kind === "lang" ? { answered: 1, auto, ...(has("src_enc") ? { src_enc: body.src_enc } : {}) } : again0 ? { auto } : {}),
    ...(mayAskNow ? { agreed: { ...shown, auto } } : {}) }) });
  return json({ queued: 1, tasks_left_today: cx.tasksLeft, ...(auto > 0 ? { auto } : {}), ...(action === "continue" || kind === "extra" || fix ? { held: hold } : {}),
    ...(unsure ? { unsure: 1 } : {}) });
}

// ---------------------------------------------------------------- the Worker's own changes (meta.json + the row)
export async function rename(cx, id, request) {
  const row = await getRow(cx, id);
  if (row.deleting) throw deletingErr();
  const body = await readJSON(request);
  const titleEnc = checkTitleEnc(body.title_enc);
  await cx.store.update(chKey(cx, row.id, "meta.json"), (m) => ({ ...(m || {}), title_enc: titleEnc }));
  await stays(cx, row.id, await patchRows(cx, { [row.id]: { title_enc: titleEnc } }), "meta.json");
  return json({ title_enc: titleEnc });
}

export async function reader(cx, id, request) {
  const row = await getRow(cx, id);
  if (row.deleting) throw deletingErr();
  const body = await readJSON(request);
  const patch = {};
  for (const k of ["rtl", "strip"]) {
    if (body[k] === undefined || body[k] === null) continue;
    if (typeof body[k] !== "boolean") throw err(400, "bad_reader", "rtl and strip: true or false");
    patch[k] = body[k];
  }
  // (turned: a person chose the direction. Without it a project changed to the language of its pages reads as that
  // language does, which only the page knows: the language found is sealed)
  if (patch.rtl !== undefined) patch.turned = true;
  const readerNow = { ...(row.reader || { rtl: !!(row.options || {}).rtl, strip: false }), ...patch };
  await cx.store.update(chKey(cx, row.id, "meta.json"), (m) => ({ ...(m || {}), reader: readerNow }));
  await stays(cx, row.id, await patchRows(cx, { [row.id]: { reader: readerNow } }), "meta.json");
  return json({ reader: readerNow });
}

/** Settle the hold the ledger has open for a project (box: settleOpen; undefined: none) and remove every object of it under
 *  in/ and ch/. No list change. */
async function dropProject(cx, row, box) {
  if (box !== undefined) await settleOpen(cx, row.id, box, row);   // from its own status.json, before the objects go
  await Promise.all([cx.store.deletePrefix(`ch/${cx.user}/${row.id}/`), cx.store.deletePrefix(`in/${cx.user}/${row.id}/`)]);
}

/**
 * Is a task of this project still running (rc: readProject)? A project marked `deleting` was at rest when it was marked, and
 * nothing begins in it since (removeAll). A removal cut short may have taken its status.json already, and without one the
 * last task counts for its whole grace time (busy): not so here, or the same call could not finish it at once. A task sent
 * after the mark (a Worker before this one took it) counts as ever.
 */
const atWork = (row, rc) => rc.busy && !(row.deleting && rc.unreadable && Number(row.task_at || 0) <= row.deleting);

/** Is any project of the user being worked on (a task sent and not finished, or one on its way: its place, aoLive)? */
export async function anyBusy(cx) {
  for (const r of await readRows(cx)) {
    if (!r.deleting && aoLive(cx, r, cx.nowS())) return true;
    if (!r.started) continue;
    if (atWork(r, await readProject(cx, r))) return true;
  }
  return false;
}

export async function remove(cx, id) {
  await getRow(cx, id);
  if (await removeAll(cx, (rows) => rows.filter((r) => r.id === id)) === null)
    throw err(409, "busy", "this project is being worked on right now; delete it when it is done");
  return json({ ok: true });
}

/**
 * "Start fresh" (account.js freshKey): the projects under a key that is not in `keep` go. jobs: the ids the question
 * named; one that is not among them (made meanwhile, or a call that is sent again later) -> 409 list_changed, nothing is
 * deleted. -> how many went, null while one is worked on (nothing is deleted then either).
 */
export async function removeShut(cx, first, keep, jobs) {
  return removeAll(cx, (rows) => {
    const shut = rows.filter((r) => { const k = keyOfRow(r, first); return !!k && !keep.includes(k); });
    if (shut.some((r) => !jobs.includes(r.id)))
      throw err(409, "list_changed", "the projects changed meanwhile; nothing was deleted");
    return shut;
  });
}

/**
 * "Start over" of the page before several keys (account.js resetKey): every project goes. may(rows) throws where one of
 * them must stay or none may go any more. -> false while one is worked on (nothing is deleted then), or when one was made meanwhile on another
 * device: that one stays with its hold, and the same call may be made again.
 */
export async function removeEvery(cx, may) {
  if (await removeAll(cx, async (rows) => { await may(rows); return rows; }) === null) return false;
  // files of projects no longer in the list (a list written over by a lost race) go too. They are listed first: a project
  // made meanwhile is in the list before its first file
  const files = [...await cx.store.list(`ch/${cx.user}/`), ...await cx.store.list(`in/${cx.user}/`)];
  const rows = await readRows(cx), there = new Set(rows.map((r) => r.id));
  const stray = new Set(files.map((o) => o.key.split("/").slice(0, 3).join("/")).filter((p) => !there.has(p.split("/")[2])));
  await cx.store.deletePrefix(...[...stray].map((p) => `${p}/`));
  return !rows.length;
}

// a place of a start or task counts while its request may still be running; one cut short is not waited for longer
const ON_WAY_S = 300;

/**
 * The projects pick(rows) names go, all of them or, while one is worked on, none (null). All are marked `deleting` in one
 * guarded write of the list, and only as they were when each was found at rest: a start or a task writes the same list
 * first (takeEnvelope, reserveAtOnce) and is refused for a marked project, so either it is seen here or it never begins,
 * and no hold is left without its project. The drawing routes give no more links for a marked one either (draw.js).
 * A removal cut short leaves the marks: the same call again finishes it, at once (atWork).
 * Every hold the ledger has open for them is settled, also one their rows do not know of (a start cut short right after its
 * hold), and no other project's: one that another device makes meanwhile is not among them.
 */
async function removeAll(cx, pick) {
  const at = (r) => JSON.stringify([r.id, r.started, r.task_at, r.claim, r.ao, r.held, r.hold_n]);
  for (let k = 0; k < 4; k++) {
    const list = [];
    for (const row of await pick(await readRows(cx))) {
      const rc = await readProject(cx, row);
      if (atWork(row, rc) || (!row.deleting && row.ao && cx.nowS() - Number(row.ao.at || 0) < ON_WAY_S)) return null;
      list.push([row, rc]);
    }
    if (!list.length) return 0;
    const seen = list.map(([row]) => at(row)).join();
    let same;
    await cx.store.update(rowsKey(cx), async (cur) => {
      const rows = Array.isArray(cur) ? cur : [], now = await pick(rows);
      same = now.map(at).join() === seen;
      return same ? rows.map((r) => (now.includes(r) ? { ...r, deleting: Math.floor(cx.nowS()) } : r)) : rows;
    });
    if (!same) continue;   // (something was written meanwhile: looked at again)
    const held = new Map((await cx.ledger.heldUnits(cx.user)).map((h) => [h.id, h.box]));
    for (const [row, rc] of list) await removeRow(cx, row, rc, held.get(row.id));
    return list.length;
  }
  return null;
}

/** A project at rest and marked (removeAll), removed with all that is kept of it (rc: what readProject said of it). */
async function removeRow(cx, row, rc, box) {
  await ownDrop(cx, row.id);
  if (row.open === 1 && (!row.started || openFailed(row, rc.status))) await opensBack(cx, row.id, !!row.started);   // (its file did not open)
  await dropProject(cx, row, box);
  await patchRows(cx, null, { remove: row.id });
  try {   // forget its ★ quietly
    await cx.store.update(`u/${cx.user}/favorites.json`, (d) => {
      const f = favRead(d);
      delete f.projects[row.id];
      return f;
    });
  } catch (e) { /* the star stays; the page skips ids that no longer exist */ }
}

export const links = async () => { throw err(400, "links_off", "links are switched off: add the pages as files"); };
export const stop = async (cx, id) => {
  await getRow(cx, id);
  throw err(409, "no_stop", "stopping is not available here: the project ends by itself");
};
export const download = async (cx, id) => {
  await getRow(cx, id);
  throw err(409, "no_download", "the .cbz download is not available in the cloud yet: open the pages and save them");
};

// ---------------------------------------------------------------- GET /api/projects/{id}/objects[?links=1]
// What the storage holds for one project, so deploy/verify_stored.py can check every object and say how many it checked
// out of how many exist: the uploads (in/), the project folder (ch/) and the account's own key.json, keybox.json and
// jobs.json (u/). Names and sizes only: no content, no dates, no metadata; the names are the page's upload names (f001,
// manifest) and the pipeline's page numbers, never a user's. With ?links=1 each object also gets a presigned GET (the
// same kind of link as …/file/…), so the check reads every object from the storage as it is stored.
export const ACCOUNT_OBJECTS = ["key.json", "keybox.json", "jobs.json"];

export async function objects(cx, id, url) {
  const row = await getRow(cx, id);
  await settleIfEnded(cx, row);   // the lettered pages are listed (and linked) here
  const links = /^(1|true)$/.test((url && url.searchParams.get("links")) || "");
  const found = [];
  for (const [area, prefix] of [["in", `in/${cx.user}/${row.id}/`], ["ch", `ch/${cx.user}/${row.id}/`]])
    for (const o of await cx.store.list(prefix)) found.push({ area, name: o.key.slice(prefix.length), size: o.size, key: o.key });
  const uPrefix = `u/${cx.user}/`;
  for (const o of await cx.store.list(uPrefix)) {
    const name = o.key.slice(uPrefix.length);
    if (ACCOUNT_OBJECTS.includes(name)) found.push({ area: "u", name, size: o.size, key: o.key });
  }
  const out = [];
  for (const o of found) {
    const item = { area: o.area, name: o.name, size: Number(o.size) || 0 };
    if (links) item.url = await cx.store.getUrl(o.key, cx.L.fileSeconds, cx.now());
    out.push(item);
  }
  return json({ id: row.id, count: out.length, objects: out, ...(links ? { expires: cx.L.fileSeconds } : {}) }, 200, NO_CACHE);
}

// ---------------------------------------------------------------- GET …/file/{src|out|clean}/{name}
// The page asks with "Accept: application/json" and its Authorization header and gets {url, expires} (the presigned GET,
// expires in seconds): no access token in a picture address. Plain links still get the 302. The bytes are a sealed file
// the page opens with the project key. The names are the pipeline's page numbers (CONTRACT §5.2), never a user's.
// one name inside the project's folder: no folder parts, no "..", no dot file, no control character
const safeName = (n) => !!n && n.length <= 100 && !n.startsWith(".") && !/[\\/]/.test(n) && !n.includes("..") && !/[\u0000-\u001f\u007f]/.test(n);

export async function file(cx, id, kind, rawName, request) {
  const noFile = () => err(404, "no_file", "no such file");
  if (!["src", "out", "clean"].includes(kind)) throw noFile();
  let name;
  try {
    name = decodeURIComponent(rawName);
  } catch (e) {
    throw noFile();
  }
  if (!safeName(name)) throw noFile();
  const row = await getRow(cx, id);
  if (kind !== "src") await settleIfEnded(cx, row);   // a lettered (or cleaned) page is handed out
  let rel;
  if (kind === "src") {
    if (!PAGE_EXT.includes(extOf(name))) throw noFile();   // the page knows each page's file from the opened detail
    rel = `src/${name}`;
  } else rel = `${kind}/${name.replace(/\.[^.]*$/, "")}.png`;
  const url = await cx.store.getUrl(chKey(cx, row.id, rel), cx.L.fileSeconds, cx.now());
  if (request && (request.headers.get("Accept") || "").includes("application/json"))
    return json({ url, expires: cx.L.fileSeconds }, 200, NO_CACHE);
  return redirect(url);
}
