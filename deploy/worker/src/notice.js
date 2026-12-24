// SPDX-License-Identifier: AGPL-3.0-only
// The deletion notice (the hosted service only): one e-mail per project, 72 hours before its deletion.
// Run by its own Cron Trigger every hour (NOTICE_CRON; index.js scheduled), apart from the daily job (its sweep stays as
// it is). The rules, in order (deploy/worker/README.md "The deletion notice"):
//   T  the deletion moment D = created + keepDays days: the date the page shows on the project (web/cloud.js keepUntil),
//      counted from the project's own creation time (seconds), no calendar day. The notice is due from N = D - 72 hours
//      (11 days after the creation with keepDays 14, the number the texts say: any other keepDays = no mail, an alarm
//      line). A run mails a project only while N <= now <= D - FLOOR_S (at least 60 hours left: the mail's "in 3 days"
//      is never more than half a day off): within an hour of N while every run gets through all accounts. With less left
//      no mail goes, first try or retry (a project inside that already when this shipped, one that missed runs or a cap
//      kept waiting): its row is marked once (nt.late), and the run counts it (too_late) with an alarm line; the page's
//      red mark and banner still show the true day (web/cloud.js keepLeft).
//   R  only a project that rests with a finished result (projects.js restsDone: done, nothing at work; the rule of the
//      page's countdown and red marks), not being deleted, of an account that may get mail: it exists, is not closed or
//      being deleted, has a confirmed address and is not banned (schema.sql notice_to), and while the service is "opening
//      soon" it is on OPENING_SOON_ALLOW (soon.js). A project that does not rest done yet is looked at again next run.
//   O  exactly once: the project's row (u/<user>/jobs.json, its INTERNAL field `nt`) is marked BEFORE the mail goes,
//      under the list's etag guard on its newest copy: nt = {f: the first try, at: this try, n: tries}; after Resend's
//      answer, ok: 1. A second run (or a run that meets this one) finds the mark and sends nothing. A try whose answer
//      never came (a run cut short) or that failed is tried again only after RETRY_GAP_S, at most MAX_TRIES tries in
//      all, only within RETRY_SPAN_S of the first try and only while the window of rule T lasts (at least FLOOR_S left);
//      every try of a project carries the same Idempotency-Key (notice-<sha256 of user/project>), and Resend keeps a key
//      24 hours, so a retry of a mail that did go is answered from that key and not sent again (RETRY_SPAN_S < 24 hours;
//      the window, LEAD_S - FLOOR_S = 12 hours, ends first: RETRY_SPAN_S keeps the key's rule should it ever grow). A try
//      Resend refused (its key 401 / 403, its rate limit or quota 429, any other 4xx: Resend's 4xx answers are about the
//      request or the account, not one recipient) is given back: the mark goes back to what it was, the run stops (a
//      refusal other than the rate or the quota with an alarm line) and the next run tries again; a project refused until
//      the floor is marked too late (rule T). A project whose tries are used up without an answer that it went is marked
//      once (nt.over), counted and alarmed once.
//   A  accounts: only a u/ folder named as a sign-in user (a UUID: notice_to takes no other) is looked at; the others are
//      counted (skipped), no call. An address lookup the database refuses as a bad request (22xxx, 42xxx) is counted
//      (db_skip) and the run goes on with the next account; no answer or the database's own error stops the run here
//      (the next run starts again at this account); both with an alarm line.
//   C  caps: L.noticePerRun mails a run, L.noticePerDay mails a UTC day (counted in notice/state.json before each mail,
//      so a run cut short never passes the cap by more than one), L.noticeR2Ops R2 calls and L.noticeCalls calls outside
//      (Supabase, Resend) a run; at any of them the run keeps its place (the R2 list cursor of the page it is on and the
//      last account it finished, as the sweep: sweep.js) and the next run goes on from there. A pass that reaches the end
//      of the list starts again at the next run.
// The mail (notice_mail.js): the account's language (the sign-in service's user_metadata.lang), else English; any
// language but English on top, English below (noticeMail); the site's address only (no project name, id or title: the service cannot read the name); From / Reply-To as the opening
// alert's mails (WAITLIST_FROM, CONTACT_TO; RESEND_API_KEY). Nothing new is stored about the user: the row's mark only,
// which goes with the row. Logs: one line of counts per run and fixed alarm words; never an address, a user or a project.
// Keys are built only from the u/ list's own entries and each user's own list ids, both checked (USER_RE, ID_RE).
import { HttpError, logLine } from "./http.js";
import { USER_RE } from "./auth.js";
import { readRows, rowsKey, ID_RE, restsDone } from "./projects.js";
import { resendSend, siteOf, sha256Hex } from "./waitlist.js";
import { EMAIL_RE, addressOf } from "./contact.js";
import { soonOn, allowedIds } from "./soon.js";
import { noticeMail } from "./notice_mail.js";

export const NOTICE_CRON = "7 * * * *";   // every hour at :07 (wrangler.toml [triggers]); the daily job: "17 3 * * *"
export const NOTICE_STATE = "notice/state.json";
export const NOTICE_PAGE = 100;            // accounts per list call
export const LEAD_S = 72 * 3600;           // due 72 hours before the deletion moment
export const RETRY_GAP_S = 30 * 60;        // a try not answered (or failed) is tried again after this, never sooner
export const RETRY_SPAN_S = 23 * 3600;     // ... and only within this of the first try (Resend keeps a key 24 hours)
export const FLOOR_S = 60 * 3600;          // a mail (first try or retry) goes only while at least this is left before D
export const MAX_TRIES = 3;
export const TEXT_KEEP_DAYS = 14;          // the texts say "11 days ago" and "in 3 days": kept 14 days
const MAIL_GAP_MS = 600;                   // between two mails of a run (Resend's default rate: 2 calls a second)
const QUOTA = new Set(["daily_quota_exceeded", "monthly_quota_exceeded"]);
/** Resend's 4xx answers known to be about one recipient: that mail refused for good (end). None today. */
export const END_NAMES = new Set();
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;   // a sign-in user's id (notice_to's p_user)
const DB_REQ_RE = /^(?:22|42)[0-9A-Z]{3}$/;   // the database refused this request (data 22xxx, rules 42xxx): this account's
const FROM_RE = /^(?:[A-Za-z0-9 ._-]{1,40} <([^<>\s]+)>|([^<>\s]+))$/;   // = waitlist.js
const val = (env, k) => (typeof env[k] === "string" && env[k].trim() && !/^YOUR-/i.test(env[k].trim()) ? env[k].trim() : "");

/** The notice's settings, or null while any is missing (then no run: "notice off"). */
export function noticeConfig(env = {}) {
  const c = { resend: val(env, "RESEND_API_KEY"), from: val(env, "WAITLIST_FROM"), contact: addressOf(env), site: siteOf(env) };
  if (!Object.values(c).every(Boolean)) return null;
  const m = FROM_RE.exec(c.from);
  if (!m || !EMAIL_RE.test(m[1] || m[2])) return null;
  if (!val(env, "SUPABASE_URL") || !val(env, "SUPABASE_SERVICE_KEY")) return null;
  return c;
}

/**
 * A row's mark: null (none), {f, at, n, ok, end, late, over} (ours: ok = sent; end = the mail service refused this mail
 * for good, its status; late = less than FLOOR_S was left and no mail had gone: none will, n = the tries before, 0 or
 * more; over = the tries used up, no answer said it went), or {bad: true} (anything else: counted as done, never a mail).
 */
export function markOf(row) {
  const m = row ? row.nt : undefined;
  if (m === undefined || m === null) return null;
  const ok = m && typeof m === "object" && !Array.isArray(m) && [m.f, m.at, m.n].every((x) => Number.isFinite(x))
    && Number.isSafeInteger(m.n) && (m.n >= 1 || (m.n === 0 && m.late === 1));
  return ok ? { f: Number(m.f), at: Number(m.at), n: m.n, ok: m.ok === 1, end: Number.isSafeInteger(m.end) ? m.end : 0,
    late: m.late === 1, over: m.over === 1 } : { bad: true };
}
/** The same claim (its time and try number): only the run that made a claim records its answer or gives it back. */
const sameClaim = (cur, c) => { const m = markOf(cur); return !!m && !m.bad && m.at === c.at && m.n === c.n; };

/**
 * What the notice does with one row now (the row and the time only; nothing read). In this order: "skip" (no row of
 * ours: no id, no creation time, being deleted), "early" (before N), "past" (D has come: the daily sweep's), "done"
 * (sent, refused for good, marked too late or over, or a mark not ours), "busy" (a try within RETRY_GAP_S: another run's,
 * or one that failed just now; never marked too late while its mail may be on its way), "too_late" (less than FLOOR_S
 * left and no mail sent: no mail any more, the run marks the row once), "over" (no more tries: MAX_TRIES, RETRY_SPAN_S;
 * the run marks the row once), "try" (a mail may go: claim it).
 */
export function noticeStep(L, row, nowS) {
  const created = Number(row && row.created);
  if (!row || !ID_RE.test(row.id || "") || !(created > 0) || row.deleting) return "skip";
  const del = created + L.keepDays * 86400;
  if (nowS < del - LEAD_S) return "early";
  if (nowS >= del) return "past";
  const m = markOf(row);
  if (m && (m.bad || m.ok || m.end || m.late || m.over)) return "done";
  if (m && nowS - m.at < RETRY_GAP_S) return "busy";
  if (nowS > del - FLOOR_S) return "too_late";
  if (m && (m.n >= MAX_TRIES || nowS - m.f >= RETRY_SPAN_S)) return "over";
  return "try";
}

/**
 * Resend's answer -> what it means for the try: "sent" (taken; or 409 invalid_idempotent_request: this key's mail went
 * at an earlier try), "open" (it may have gone: no answer, 5xx, 409 concurrent_idempotent_requests: the mark stays, a
 * later run tries again with the same key), "back" (refused, nothing sent: given back, the run stops; stop names why:
 * key 401 / 403, quota or rate 429, refused any other 4xx: a request or account fault such as a setting, so every mail
 * of the run would meet it), "end" (this mail refused for good: a 4xx named in END_NAMES, none today; no more tries).
 */
export function answerOf(res) {
  if (res.ok) return { what: "sent" };
  if (res.status === 409 && res.name === "invalid_idempotent_request") return { what: "sent" };
  if (res.status === 409) return { what: "open" };
  if (res.status === 401 || res.status === 403) return { what: "back", stop: "key" };
  if (res.status === 429) return { what: "back", stop: QUOTA.has(res.name) ? "quota" : "rate" };
  if (res.status >= 400 && res.status < 500) return END_NAMES.has(res.name) ? { what: "end" } : { what: "back", stop: "refused" };
  return { what: "open" };
}

/** The Idempotency-Key of a project's mail: the same at every try. */
export const idemOf = async (user, id) => `notice-${await sha256Hex(`${user}/${id}`)}`;

/**
 * Change one row of the user's list on its newest copy, under the etag guard. Never writes a list that is gone (an
 * account being deleted stays gone) and never brings a row back. fn(row) -> the new row, or null to leave it.
 * -> the new row, or null (no list, no row, no change, or changed three times meanwhile). Counts its R2 calls.
 */
async function patchRow(cx, run, id, fn) {
  for (let i = 0; i < 3; i++) {
    run.ops++;
    const o = await cx.store.b.get(rowsKey(cx));
    if (!o) return null;
    let rows;
    try { rows = JSON.parse(await o.text()); } catch (e) { return null; }
    if (!Array.isArray(rows)) return null;
    const k = rows.findIndex((r) => r && typeof r === "object" && r.id === id);
    if (k < 0) return null;
    const next = fn(rows[k]);
    if (!next) return null;
    const out = rows.slice();
    out[k] = next;
    run.ops++;
    if (await cx.store.putJSON(rowsKey(cx), out, { etagMatches: o.etag })) return next;
  }
  return null;
}

/** One account's projects. -> true when the account is finished, false when the run stops here (its place is kept). */
async function noticeUser(cx, run, out, cfg) {
  if (!run.room(2)) { run.stop = "ops"; return false; }
  run.ops++;
  let rows;
  try { rows = await readRows(cx); }
  catch (e) {
    if (!e.broken) throw e;
    run.ops++;   // (it was read twice)
    out.failed++;   // a list that cannot be read (r2.js: its alarm line): no mail for it now, the next account's turn
    return true;
  }
  const now = cx.nowS();
  let to;   // the account's address: asked once a run, only when one of its projects has a mail due
  for (const row of rows) {
    const step = noticeStep(cx.L, row, now);
    if (step === "over") {
      // its tries used up (each made while it rested done, with an address) and none said sent: the row is marked once,
      // so the project is counted and alarmed once (a row changed meanwhile is left to the next run)
      if (!run.room(6)) { run.stop = "ops"; return false; }
      const marked = await patchRow(cx, run, row.id, (cur) => {
        if (noticeStep(cx.L, cur, now) !== "over") return null;
        const b = markOf(cur);
        return { ...cur, nt: { f: b.f, at: b.at, n: b.n, over: 1 } };
      });
      if (marked) out.over++; else out.raced++;
      continue;
    }
    if (step !== "try" && step !== "too_late") continue;
    // the R2 calls one project may need: its status read 1, the claim 2-6, the answer 2-6, the day's count 1
    if (!run.room(14)) { run.stop = "ops"; return false; }
    // a project too late is counted only when a mail was owed (it rests done, its account may get mail): as a due one
    const r = await restsDone(cx, row);
    run.ops += r.reads;
    if (!r.done) { out.waiting++; continue; }
    if (step === "try") out.due++;
    if (to === undefined) {
      if (run.calls + 2 > run.maxCalls) { run.stop = "calls"; return false; }
      run.calls++;
      try {
        to = await cx.ledger.noticeTo(cx.user);
      } catch (e) {
        const code = e && typeof e.dbCode === "string" ? e.dbCode : "-";   // PostgREST's short code (ledger.js), or "-"
        if (code === "PGRST202") { run.stop = "schema"; return false; }
        if (DB_REQ_RE.test(code)) {   // a bad request of this account's: counted, the run goes on with the next account
          out.db_skip++;
          run.db = run.db || code;
          return true;
        }
        run.stop = "db";   // no answer or the database's own error: the run stops here (this account first next run)
        run.db = code;
        return false;
      }
      if (to && !EMAIL_RE.test(to.email)) to = null;
    }
    if (!to) { out.no_address++; continue; }
    if (step === "too_late") {
      // no mail with less than FLOOR_S left (rule T): the row is marked once (its tries kept), so each such project is
      // counted and alarmed once; a row changed meanwhile is left to the next run
      const marked = await patchRow(cx, run, row.id, (cur) => {
        if (noticeStep(cx.L, cur, now) !== "too_late") return null;
        const b = markOf(cur);
        return { ...cur, nt: b ? { f: b.f, at: b.at, n: b.n, late: 1 } : { f: Math.floor(now), at: Math.floor(now), n: 0, late: 1 } };
      });
      if (marked) out.too_late++; else out.raced++;
      continue;
    }
    if (run.mails >= run.perRun) { run.stop = "run"; return false; }
    if (run.day.n >= run.perDay) { run.stop = "day"; return false; }
    if (run.calls + 1 > run.maxCalls) { run.stop = "calls"; return false; }
    // 1. the claim, on the newest list: the row is still there, still due, and no task started on it since it was read;
    // the window (rule T) checked again on the clock of the claim (an account's projects take seconds to go through)
    let before = null;
    const t = cx.nowS();
    const claimed = await patchRow(cx, run, row.id, (cur) => {
      if (noticeStep(cx.L, cur, t) !== "try" || cur.state !== row.state || Number(cur.task_at || 0) !== Number(row.task_at || 0)) return null;
      before = markOf(cur);
      return { ...cur, nt: { f: before ? before.f : Math.floor(t), at: Math.floor(t), n: (before ? before.n : 0) + 1 } };
    });
    if (!claimed) { out.raced++; continue; }
    const claim = claimed.nt;
    // 2. the day's count, kept before the mail
    run.day.n++;
    await run.save();
    // 3. the mail
    if (run.mails > 0) await run.sleep(MAIL_GAP_MS);
    const m = noticeMail({ lang: to.lang, site: cfg.site });
    run.mails++;
    run.calls++;
    const res = await resendSend(cx.fetch, cfg.resend, { from: cfg.from, to: to.email, reply_to: cfg.contact, subject: m.subject,
      html: m.html, text: m.text }, await idemOf(cx.user, row.id), "notice mail");
    // 4. the answer, on the newest list again, only onto this run's own claim (a row the user deleted meanwhile is not
    // brought back)
    const a = answerOf(res);
    if (a.what === "sent") {
      out.sent++;
      await patchRow(cx, run, row.id, (cur) => (sameClaim(cur, claim) ? { ...cur, nt: { ...claim, ok: 1 } } : null));
    } else if (a.what === "end") {
      out.refused++;
      run.day.n--;
      await patchRow(cx, run, row.id, (cur) => (sameClaim(cur, claim) ? { ...cur, nt: { ...claim, end: res.status } } : null));
      await run.save();
    } else if (a.what === "back") {
      out.back++;
      run.day.n--;
      await patchRow(cx, run, row.id, (cur) => {
        if (!sameClaim(cur, claim)) return null;
        const { nt: _nt, ...rest } = cur;
        return before ? { ...rest, nt: { f: before.f, at: before.at, n: before.n } } : rest;
      });
      await run.save();
      run.stop = a.stop;
      // a refused key or another 4xx (a setting, a field): the same for every mail, so the run stops at the first
      if (a.stop === "key" || a.stop === "refused") logLine("alarm: notice mail refused", res.status, res.name);
      return false;
    } else out.failed++;   // the mark stays: tried again by the rules above (same key)
  }
  return true;
}

/**
 * The hourly run. deps: {store, ledger, fetch, now (ms), L, info, page, sleep}. -> {users, due, sent, failed, refused, back, waiting,
 * no_address, raced, over (projects this run marked over: tries used up), too_late (projects this run marked too late: no
 * mail), closed, skipped (u/ folders that are no sign-in user), db_skip (accounts whose address lookup the database
 * refused as a bad request), pass (1: the run reached the end of the account list), stop (why it stopped early, or ""),
 * db (the database's code of this run's lookup error, or ""), ops, calls, day (the mails of this UTC day)}
 */
export async function noticeRun(env, { store, ledger, fetch: fetchFn, now = () => Date.now(), L, info, page = NOTICE_PAGE,
  sleep = (ms) => new Promise((r) => setTimeout(r, ms)) } = {}) {
  const out = { users: 0, due: 0, sent: 0, failed: 0, refused: 0, back: 0, waiting: 0, no_address: 0, raced: 0, over: 0, too_late: 0, closed: 0,
    skipped: 0, db_skip: 0, pass: 0, stop: "", db: "", ops: 0, calls: 0, day: 0 };
  const cfg = noticeConfig(env);
  if (!cfg) { out.stop = "off"; return out; }
  if (L.keepDays !== TEXT_KEEP_DAYS) { out.stop = "keep_days"; return out; }
  const n = (v, d) => Math.max(d, Math.floor(Number(v) || 0));
  const run = { ops: 0, calls: 0, mails: 0, stop: "", maxOps: n(L.noticeR2Ops, 10), maxCalls: n(L.noticeCalls, 0),
    perRun: n(L.noticePerRun, 0), perDay: n(L.noticePerDay, 0), sleep, room(k) { return this.ops + k <= this.maxOps; } };
  if (!run.perRun || !run.perDay) { out.stop = "paused"; return out; }
  const allowed = soonOn(info) ? allowedIds(env) : null;   // opening soon: only the accounts on the list
  const today = new Date(now()).toISOString().slice(0, 10);
  run.ops++;
  const saved = await store.getJSONOrNull(NOTICE_STATE);   // (unreadable: a new pass)
  const ok = saved && typeof saved === "object" && saved.v === 1;
  let st = { page: ok && typeof saved.page === "string" && saved.page ? saved.page : null, after: ok && typeof saved.after === "string" ? saved.after : "" };
  run.day = { d: today, n: ok && saved.day === today && Number.isSafeInteger(saved.n) && saved.n > 0 ? saved.n : 0 };
  const save = async () => {
    run.ops++;
    await store.putJSON(NOTICE_STATE, { v: 1, page: st.page, after: st.after, day: run.day.d, n: run.day.n, at: Math.floor(now() / 1000) });
  };
  run.save = save;
  const done = (r) => Object.assign(out, { ops: run.ops, calls: run.calls, day: run.day.n, stop: out.stop || run.stop, db: run.db || "" }, r || {});
  if (run.day.n >= run.perDay) { out.stop = "day"; return done(); }
  const bucket = store.b;
  let restarted = false;
  for (;;) {
    if (!run.room(4)) { run.stop = "ops"; break; }
    run.ops++;
    let r;
    try {
      r = await bucket.list({ prefix: "u/", delimiter: "/", limit: page, ...(st.page ? { cursor: st.page } : {}) });
    } catch (e) {
      if (!st.page || restarted) throw e;
      st = { page: null, after: "" };   // a cursor the store no longer takes: a new pass from the start
      restarted = true;
      continue;
    }
    const users = (r.delimitedPrefixes || []).map((p) => String(p).slice(2, -1)).filter((u) => USER_RE.test(u)).sort();
    let stop = false;
    for (const user of users) {
      if (st.after && user <= st.after) continue;   // finished in an earlier run of this page
      if (!UUID_RE.test(user)) { out.skipped++; st.after = user; continue; }   // no sign-in user (a stray folder): no call
      if (allowed && !allowed.has(user.toLowerCase())) { out.closed++; st.after = user; continue; }
      const cx = { env, L, store, ledger, fetch: fetchFn, user, now, nowS: () => now() / 1000 };
      if (!(await noticeUser(cx, run, out, cfg))) { stop = true; break; }
      st.after = user;
      out.users++;
    }
    if (stop) break;
    if (r.truncated && r.cursor) {
      st = { page: r.cursor, after: "" };
      await save();   // the place, after every finished page (a run the platform stops loses at most one page)
    } else { st = { page: null, after: "" }; out.pass = 1; break; }   // the whole list: the next run starts a new pass
  }
  await save();
  return done();
}

/** The hourly job's step: the run with its log line (counts and fixed words only). */
export async function noticeHourly(env, deps) {
  try {
    const r = await noticeRun(env, deps);
    if (r.stop === "keep_days") logLine("alarm: notice off: keep_days is not", TEXT_KEEP_DAYS);
    else if (r.stop === "schema") logLine("alarm: notice_to missing: run schema.sql");
    if (r.too_late) logLine("alarm: notice too_late", r.too_late);
    if (r.over) logLine("alarm: notice over", r.over);
    if (r.stop === "db" || r.db_skip) logLine("alarm: notice db", r.db || "-");   // one line a run: the stop's code, else the first
    if (r.stop === "off") logLine("notice off");
    else logLine("notice users", r.users, "due", r.due, "sent", r.sent, "failed", r.failed, "refused", r.refused, "back", r.back, "waiting", r.waiting,
      "no_address", r.no_address, "raced", r.raced, "over", r.over, "too_late", r.too_late, "closed", r.closed, "skipped", r.skipped,
      "db_skip", r.db_skip, "day", r.day, "pass", r.pass, "stop", r.stop || "-", "ops", r.ops, "calls", r.calls);
    return r;
  } catch (e) {
    logLine("notice failed", e instanceof HttpError ? e.code : (e && e.name) || "error");
    throw e;
  }
}
