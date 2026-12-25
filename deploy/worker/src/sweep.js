// SPDX-License-Identifier: AGPL-3.0-only
// The daily clean-up of expired projects (index.js dailyJob, the Cron Trigger "17 3 * * *"). A project is kept
// keepDays from its creation (limits.js; the page counts down to created + keepDays) and its row goes a day later
// (projects.js expiredRow, the same rule as the list read: the extra day is the clock-skew margin). Before this sweep a
// project left only at its user's next list read; now it leaves within a day of that edge even if the user never comes
// back. For each user (R2 list over u/ with the delimiter "/": one entry per user), each expired row: a held project is
// first settled exactly as the list read would settle it (projects.js settleExpired), then ch/<user>/<id>/ and
// in/<user>/<id>/ are deleted, and only then the row (so a run cut short, or a delete that failed, leaves the row and the
// next day's run finishes it; every step is safe to repeat). Keys are built only from the user's own u/<user>/ entry and
// the ids in that user's own list, both checked (auth.js USER_RE, projects.js ID_RE): never another user's files.
// Within the platform's per-run limits as users grow: every R2 call is counted against L.sweepR2Ops and every settle
// (Supabase calls) against L.sweepSettles; at the budget the run stops and keeps its place in sweep/state.json (the R2
// list cursor of the page it is on and the last user it finished), and the next run goes on from there.
// Cloudflare docs "Limits" (developers.cloudflare.com/workers/platform/limits/, read 2026-12-10): subrequests to
// Cloudflare services such as R2: 1,000 per invocation on Workers Free, 10,000 by default on Workers Paid; other
// subrequests (fetch, e.g. Supabase): 50 on Free; CPU per Cron Trigger: 10 ms on Free, 30 s by default on Paid.
// "Workers API reference" (developers.cloudflare.com/r2/api/workers/workers-api-reference/, read 2026-12-10): list takes
// prefix, cursor, delimiter and limit (at most 1000) and answers delimitedPrefixes, truncated and cursor; delete takes up
// to 1000 keys.
// Closed accounts (account.js deleteAccount): a request that was under way while the account was deleted may have been cut off
// after it stored a file, and the deletion itself may have been. Each mark under gone/ is gone through: the account's files,
// the sign-in user if that is still there, and then the mark. The mark is the only sign an account's files go by: it is written
// by the person's own deletion. A folder without one is never deleted, whatever the database answers (nothing, too little, an
// error): folders whose user has no profile are counted, with their bytes, and a person decides about them.
// The log line holds counts only (no user, no project id, no title).
import { HttpError, logLine } from "./http.js";
import { USER_RE } from "./auth.js";
import { readRows, rowsKey, ID_RE, expiredRow, settleExpired, openLeft } from "./projects.js";
import { GONE, goneKey } from "./account.js";

export const SWEEP_STATE = "sweep/state.json";
const GONE_WAIT_S = 2 * 3600;   // a mark outlives every request, token (1 h) and upload link (15 min, a big project's 1 h) of its account
const GONE_ASKS = 10;   // calls to the accounts service a run for closed accounts (Workers Free: 50 in all)
const LOST_SIZED = 10;   // folders without an account whose bytes are added up in one run
export const SWEEP_PAGE = 100;   // users per list call: a page is finished or its place is kept (state.after)

/** One run's budget: R2 calls and settles counted; room(n) = n more R2 calls still fit. */
function budget(L) {
  return {
    ops: 0, settles: 0, asks: 0, files: 0, maxOps: Math.max(10, Math.floor(L.sweepR2Ops)), maxSettles: Math.max(0, Math.floor(L.sweepSettles)),
    room(n) { return this.ops + n <= this.maxOps; },
  };
}

/** Every object under one project prefix, 1000 a call. -> true when the prefix is empty, false when the budget ran out. */
async function dropPrefix(bucket, prefix, run) {
  for (;;) {
    if (!run.room(2)) return false;
    run.ops++;
    const r = await bucket.list({ prefix, limit: 1000 });
    const keys = (r.objects || []).map((o) => o.key).filter((k) => typeof k === "string" && k.startsWith(prefix));
    if (!keys.length) return true;
    run.ops++;
    await bucket.delete(keys);
    run.files += keys.length;
    if (!r.truncated) return true;
  }
}

/** Every file of a closed account. -> false when the budget ran out. */
async function dropAccount(bucket, user, run, out) {
  const had = run.files;
  for (const p of ["u/", "in/", "ch/"]) if (!(await dropPrefix(bucket, `${p}${user}/`, run))) return false;
  if (run.files > had) out.closed++;
  return true;
}

/** The marks of closed accounts: at most a quarter of the run's calls. */
async function sweepMarks(store, ledger, L, run, out, now) {
  run.ops++;
  const r = await store.b.list({ prefix: GONE, limit: 1000 });
  for (const { key } of r.objects || []) {
    const user = key.slice(GONE.length, -5);
    if (!USER_RE.test(user) || key !== goneKey(user)) continue;
    if (run.ops + 6 > run.maxOps / 4) return;
    try {
      run.ops++;
      const mark = await store.getJSONOrNull(key);
      if (!mark || mark.v !== 1 || !(mark.at > 0)) { out.failed++; continue; }   // not readable as a mark: no sign, nothing goes by it
      if (now - mark.at < GONE_WAIT_S) continue;   // tomorrow
      if (!(await dropAccount(store.b, user, run, out))) return;
      if (!mark.done) {
        if (run.asks + 3 > GONE_ASKS) continue;
        run.asks += 3;
        // closed once more (safe to repeat, schema.sql): a start under way may have put its hold in after the first time, and the
        // sign-in user can't go while a row of it is there
        await ledger.retire(user, false, false, L.jpRefundRestricted);
        await ledger.deleteUser(user);
        await ledger.purgeAuth(user);
      }
      run.ops++;
      await store.remove(key);
    } catch (e) { out.failed++; }   // tomorrow again
  }
}

/** Counted only, never deleted: the folders whose user has no profile, and the bytes of the first of them. */
async function countLost(bucket, ledger, users, run, lost) {
  if (!ledger || !users.length || run.asks >= GONE_ASKS) return;
  try {
    run.asks++;
    const { asked, none } = await ledger.withoutProfile(users);
    lost.asked += asked;
    lost.folders += none.length;
    for (const user of none) {
      if (lost.sized >= LOST_SIZED || !run.room(8)) return;
      for (const p of ["u/", "in/", "ch/"]) {
        run.ops++;
        const r = await bucket.list({ prefix: `${p}${user}/`, limit: 1000 });
        lost.bytes += (r.objects || []).reduce((n, o) => n + (Number(o.size) || 0), 0);
      }
      lost.sized++;
    }
  } catch (e) { logLine("folders without an account not counted"); }   // (tomorrow again; the expired projects go on)
}

/**
 * One user's expired projects. -> {done: the user is finished, deleted, settled, waiting (held and still at work),
 * failed}. The row file is changed at most once, on its newest copy (a tab of the user may write it meanwhile).
 */
async function sweepUser(cx, run, out) {
  if (!run.room(3)) return false;
  run.ops++;
  let rows;
  try { rows = await readRows(cx); }
  catch (e) {
    if (!e.broken) throw e;
    run.ops++;   // (it was read twice)
    out.failed++;   // a list that cannot be read (r2.js: its alarm line): nothing of it is deleted, the next user's turn
    return true;
  }
  const now = cx.nowS();
  const expired = rows.filter((r) => ID_RE.test(r.id || "") && expiredRow(cx.L, r, now));
  // a project file that was never opened whole (projfile.js) leaves nothing behind for longer than a day
  for (const r of rows) {
    if (r.open !== 1 || !ID_RE.test(r.id || "") || expired.includes(r) || !run.room(4)) continue;
    run.ops++;
    try { if (await openLeft(cx, r)) expired.push(r); } catch (e) { /* tomorrow again */ }
  }
  if (!expired.length) return true;
  const gone = new Set(), settled = new Set();
  let done = true;
  for (const row of expired) {
    if (row.held) {
      if (run.settles >= run.maxSettles || !run.room(4)) { done = false; break; }
      run.settles++;
      run.ops++;   // its status.json (and, for one never started, a second read: counted in the room above)
      let free = false;
      try { free = await settleExpired(cx, row); }
      catch (e) { out.failed++; continue; }   // tomorrow, from the start
      if (!free) { out.waiting++; continue; }   // still at work: not deleted, tomorrow again
      settled.add(row.id);
      out.settled++;
    }
    let ok = false;
    try {
      ok = (await dropPrefix(cx.store.b, `ch/${cx.user}/${row.id}/`, run)) && (await dropPrefix(cx.store.b, `in/${cx.user}/${row.id}/`, run));
    } catch (e) {
      out.failed++;   // the row stays: the next run deletes what is left, then the row
      continue;
    }
    if (!ok) { done = false; break; }   // the budget ran out inside this project: the next run finishes it
    gone.add(row.id);
  }
  if (gone.size || settled.size) {
    run.ops += 2;
    try {
      await cx.store.update(rowsKey(cx), (cur) => (Array.isArray(cur) ? cur : [])
        .filter((r) => !(r && gone.has(r.id)))
        .map((r) => (r && settled.has(r.id) ? { ...r, held: false } : r)));
      out.deleted += gone.size;
    } catch (e) {
      if (!e.broken) throw e;
      out.failed++;   // (its files are gone, the rows go with the next run)
    }
  }
  return done;
}

/**
 * The sweep. deps: {store, ledger, now (ms), page (users per list call)}. -> {users, deleted, settled, waiting, failed,
 * closed (closed accounts of which something was left), pass (1 when the run reached the end of the user list), ops,
 * lost: {folders without an account, asked (of how many), sized, bytes (of those sized)}: counted only}
 */
export async function sweepExpired(env, { store, ledger, now = () => Date.now(), L, page = SWEEP_PAGE } = {}) {
  const run = budget(L);
  const out = { users: 0, deleted: 0, settled: 0, waiting: 0, failed: 0, closed: 0, pass: 0, ops: 0,
    lost: { folders: 0, asked: 0, sized: 0, bytes: 0 } };
  const bucket = store.b;
  run.ops++;
  const saved = await store.getJSONOrNull(SWEEP_STATE);   // (unreadable: a new pass)
  let st = saved && typeof saved === "object" && saved.v === 1
    ? { v: 1, page: typeof saved.page === "string" && saved.page ? saved.page : null, after: typeof saved.after === "string" ? saved.after : "" }
    : { v: 1, page: null, after: "" };
  await sweepMarks(store, ledger, L, run, out, now() / 1000);
  let stop = false, restarted = false;
  while (!stop) {
    if (!run.room(4)) break;
    run.ops++;
    let r;
    try {
      r = await bucket.list({ prefix: "u/", delimiter: "/", limit: page, ...(st.page ? { cursor: st.page } : {}) });
    } catch (e) {
      if (!st.page || restarted) throw e;
      st = { v: 1, page: null, after: "" };   // a cursor the store no longer takes: a new pass from the start
      restarted = true;
      continue;
    }
    const users = (r.delimitedPrefixes || []).map((p) => String(p).slice(2, -1)).filter((u) => USER_RE.test(u)).sort()
      .filter((u) => !(st.after && u <= st.after));   // (those were finished in an earlier run of this page)
    await countLost(bucket, ledger, users, run, out.lost);
    for (const user of users) {
      const cx = { env, L, store, ledger, user, now, nowS: () => now() / 1000 };
      if (!(await sweepUser(cx, run, out))) { stop = true; break; }
      st.after = user;
      out.users++;
    }
    if (stop) break;
    if (r.truncated && r.cursor) {
      st = { v: 1, page: r.cursor, after: "" };
      // the place is kept after every finished page too: a run the platform stops (its CPU limit) loses at most one page
      // of users (and those cost one read each the next day: their expired projects are gone already)
      run.ops++;
      await store.putJSON(SWEEP_STATE, { ...st, at: Math.floor(now() / 1000) });
    } else { st = { v: 1, page: null, after: "" }; out.pass = 1; break; }   // the whole list: the next run starts a new pass
  }
  st.at = Math.floor(now() / 1000);
  run.ops++;
  await store.putJSON(SWEEP_STATE, st);
  out.ops = run.ops;
  return out;
}

/** The daily job's step: the sweep with its log line (counts only). */
export async function sweepDaily(env, deps) {
  try {
    const r = await sweepExpired(env, deps);
    logLine("sweep users", r.users, "deleted", r.deleted, "settled", r.settled, "waiting", r.waiting, "failed", r.failed,
      "pass", r.pass, "ops", r.ops, ...(r.closed ? ["closed", r.closed] : []));
    if (r.lost.folders) logLine("folders without an account", r.lost.folders, "of", r.lost.asked, "bytes", r.lost.bytes, "in", r.lost.sized);
    return r;
  } catch (e) {
    logLine("sweep failed", e instanceof HttpError ? e.code : (e && e.name) || "error");
    throw e;
  }
}
