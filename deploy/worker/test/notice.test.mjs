// SPDX-License-Identifier: AGPL-3.0-only
// The deletion notice (src/notice.js): one mail per project 72 hours before its deletion. The trigger to
// the second (11 days after the creation); the floor to the second (a mail, first try or retry, only while at least 60
// hours are left; with less none, the row marked once, too_late counted once); exactly once under a repeat, a run cut
// short, two runs at once and every answer of the mail service; no mail for a deleted / expired / unfinished project,
// a closed / banned / being-deleted account, an address not confirmed, or an account not on the list while opening soon;
// the caps (per run, per UTC day, the R2 and outside budgets); the place kept between runs; a refusal of the mail
// service or the database never ends a notice without an alarm line (given back, passed over, or the run stopped); log
// lines with counts only; the mail in 15 languages (any but English with English below; the English mail and the
// opening alert's mails byte for byte as before). Made-up users, addresses, ids and bytes only.
//
// Usage: node --test deploy/worker/test/notice.test.mjs
import "../testlib/webcrypto.mjs";
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { FakeR2, FakeSupabase } from "../testlib/fakes.mjs";
import { Store } from "../src/r2.js";
import { Ledger } from "../src/ledger.js";
import { limitsFrom } from "../src/limits.js";
import { noticeRun, noticeHourly, noticeStep, answerOf, markOf, idemOf, noticeConfig, NOTICE_STATE, NOTICE_CRON, LEAD_S,
  RETRY_GAP_S, RETRY_SPAN_S, FLOOR_S, MAX_TRIES, END_NAMES } from "../src/notice.js";
import { NOTICE_LANGS, NOTICE_WORDS, noticeMail, noticeLang, noticeLink, noticeSubject } from "../src/notice_mail.js";
import { confirmMail, openingMail, mailHtml, mailText, RULE_TEXT } from "../src/waitlist_mail.js";
import { createHash } from "node:crypto";
import { hourlyJob, dailyJob, jobOf } from "../src/index.js";

const DAY = 86400;
const NOW = Date.UTC(2026, 11, 20, 5, 7, 0);
const nowS = NOW / 1000;
const DUE = 11 * DAY;                        // created this long ago: the notice is due from now (14 days - 72 hours)
const SUPA = "https://sb.example.test";
const RESEND = "https://api.resend.com/emails";
const SITE = "https://app.example.test";
const ENV = { SUPABASE_URL: SUPA, SUPABASE_SERVICE_KEY: "eyJ.test.service", RESEND_API_KEY: "re_testkeyZZ",
  WAITLIST_FROM: "Willtoon <hello@willtoon.example>", CONTACT_TO: "contact@willtoon.example", ALLOWED_ORIGINS: SITE };
const OPEN = { features: { opening_soon: false } };
const SOON = { features: { opening_soon: true } };
const pid = (n) => `20261201-${String(n).padStart(6, "0")}_abcdef`;
const uid = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;   // a sign-in user's id: a UUID
const addr = (user) => `${user}@example.test`;
const ok200 = () => new Response(JSON.stringify({ id: "made-up-id" }), { status: 200 });
const answer = (status, name) => new Response(JSON.stringify({ name, message: "made up" }), { status });

/**
 * A world: R2, the database, the mail service (it keeps each Idempotency-Key as Resend does: the same key with the
 * same mail again = answered 200 and not sent again; with another mail = 409 invalid_idempotent_request).
 */
function world(o = {}) {
  const r2 = new FakeR2();
  const supa = new FakeSupabase();
  let now = o.now ?? NOW;
  supa.now = () => now;
  const sent = [], tries = [], keys = new Map();
  const st = { resend: o.resend || null, supa: o.supa || null };
  const fetch = async (url, init = {}) => {
    const u = String(url);
    if (u === RESEND) {
      const body = JSON.parse(init.body), idem = init.headers["Idempotency-Key"];
      tries.push({ ...body, idem });
      if (st.resend) {
        const r = await st.resend(body, idem, tries.length);
        if (r instanceof Error) throw r;
        if (r) return r;
      }
      if (keys.has(idem)) return keys.get(idem) === init.body ? ok200() : answer(409, "invalid_idempotent_request");
      keys.set(idem, init.body);
      sent.push({ ...body, idem });
      return ok200();
    }
    if (u.startsWith(`${SUPA}/rest/v1/`)) {
      if (st.supa) {   // a test's database answer first (an Error = no answer)
        const r = await st.supa(u, init);
        if (r instanceof Error) throw r;
        if (r) return r;
      }
      return supa.handle(u, init);
    }
    throw new Error(`unexpected fetch ${u}`);
  };
  const env = { ...ENV, ...(o.env || {}) };
  for (const k of Object.keys(env)) if (env[k] === undefined) delete env[k];
  const ledger = new Ledger(env, fetch);
  const run = (p = {}) => noticeRun(env, { store: new Store(r2), ledger, fetch, now: () => now, L: limitsFrom(env),
    info: p.info || o.info || OPEN, page: p.page || o.page || 100, sleep: async () => {} });
  return { r2, supa, sent, tries, st, env, ledger, fetch, run, setNow: (t) => { now = t; }, get now() { return now; } };
}

/** A user who may get mail (a confirmed address; lang as given), with rows [{id, created, ...}] and their status files. */
async function seed(w, user, rows, auth = {}) {
  w.supa.authUser(user, { email: addr(user), email_confirmed_at: "2026-12-01T00:00:00Z", lang: "en", ...auth });
  await w.r2.put(`u/${user}/jobs.json`, JSON.stringify(rows.map(({ status, ...r }) => ({ state: "done", started: 1, n_pages: 2,
    n_done: 2, created: nowS - DUE, ...r }))));   // (status: for its status file below, no field of a row)
  for (const r of rows) {
    const created = r.created ?? nowS - DUE;
    await w.r2.put(`ch/${user}/${r.id}/status.json`, JSON.stringify({ v: 1, state: r.status || "done", n_pages: 2, n_done: 2,
      updated: created + 600 }));
  }
}
const rowsOf = (w, user) => w.r2.json(`u/${user}/jobs.json`) || [];
const markIn = (w, user, id) => (rowsOf(w, user).find((r) => r.id === id) || {}).nt;
const etagOf = (w, key) => (w.r2.objects.get(key) || {}).etag;

/** Run fn with console.error caught. -> [fn's result, the lines] */
async function logged(fn) {
  const lines = [];
  const orig = console.error;
  console.error = (...a) => lines.push(a.join(" "));
  try {
    return [await fn(), lines];
  } finally {
    console.error = orig;
  }
}

/** The hourly job's step on a world, at the world's clock. -> [its result, the log lines] */
const hourly = (w) => logged(() => noticeHourly(w.env, { store: new Store(w.r2), ledger: w.ledger, fetch: w.fetch,
  now: () => w.now, L: limitsFrom(w.env), info: OPEN, sleep: async () => {} }));
const alarms = (lines) => lines.filter((l) => l.startsWith("alarm:"));
const dbAnswer = (status, code) => new Response(JSON.stringify({ code, message: "made up" }), { status });

// ---------------------------------------------------------------- the trigger
test("trigger: due exactly 72 h before the deletion moment (created + 11 days), to the second; until 60 h before it", async () => {
  const L = limitsFrom({});
  const row = (created) => ({ id: pid(1), created });
  const del = nowS - 0 + 3 * DAY;   // a project whose deletion moment is 3 days from now
  assert.equal(L.keepDays, 14);
  assert.equal(noticeStep(L, row(nowS - DUE + 1), nowS), "early", "1 s before the 11 days");
  assert.equal(noticeStep(L, row(nowS - DUE), nowS), "try", "at the 11 days");
  assert.equal(noticeStep(L, row(nowS - DUE - 1), nowS), "try", "1 s after");
  assert.equal(noticeStep(L, row(del - 14 * DAY), nowS), "try");
  assert.equal(noticeStep(L, row(nowS - 14 * DAY + FLOOR_S), nowS), "try", "60 hours left: the last second of the window");
  assert.equal(noticeStep(L, row(nowS - 14 * DAY + FLOOR_S - 1), nowS), "too_late", "1 s less");
  assert.equal(noticeStep(L, row(nowS - 14 * DAY + 1), nowS), "too_late", "1 s before the deletion moment");
  assert.equal(noticeStep(L, row(nowS - 14 * DAY), nowS), "past", "at the deletion moment");
  assert.equal(noticeStep(L, row(nowS - 20 * DAY), nowS), "past");
  assert.equal(FLOOR_S, 60 * 3600);
  assert.equal(noticeStep(L, { id: "not-an-id", created: nowS - DUE }, nowS), "skip");
  assert.equal(noticeStep(L, { id: pid(1) }, nowS), "skip", "no creation time");
  assert.equal(noticeStep(L, { id: pid(1), created: nowS - DUE, deleting: 1 }, nowS), "skip", "being deleted");
  assert.equal(LEAD_S, 72 * 3600);

  const w = world();
  await seed(w, uid(1), [{ id: pid(1), created: nowS - DUE + 1 }, { id: pid(2), created: nowS - DUE },
    { id: pid(3), created: nowS - 14 * DAY }, { id: pid(4), created: nowS - 14 * DAY + FLOOR_S }]);
  const out = await w.run();
  assert.deepEqual(w.sent.length, 2);
  assert.equal(markIn(w, uid(1), pid(1)), undefined, "1 s early: nothing yet");
  assert.equal(markIn(w, uid(1), pid(2)).ok, 1);
  assert.equal(markIn(w, uid(1), pid(3)), undefined, "at the deletion moment: no mail");
  assert.equal(markIn(w, uid(1), pid(4)).ok, 1, "exactly 60 hours left: the mail goes");
  assert.equal(out.sent, 2);
  assert.equal(out.too_late, 0);
  // one second later, the first one is due
  w.setNow(NOW + 1000);
  await w.run();
  assert.equal(w.sent.length, 3);
  assert.equal(markIn(w, uid(1), pid(1)).ok, 1);
});

test("floor: inside the 72 hours already (shipped late, runs missed): a mail while >= 60 h are left; with less none, the row marked once, too_late counted and alarmed once", async () => {
  const w = world();
  const left = (s) => nowS - 14 * DAY + s;   // created so that s seconds are left before the deletion moment
  await seed(w, uid(1), [{ id: pid(1), created: left(FLOOR_S) }, { id: pid(2), created: left(FLOOR_S - 1) },
    { id: pid(3), created: left(3600) }, { id: pid(4), created: left(66 * 3600) }]);
  await seed(w, uid(2), [{ id: pid(5), created: left(30 * 3600) }]);
  const [out, lines] = await logged(() => noticeHourly(w.env, { store: new Store(w.r2), ledger: w.ledger, fetch: w.fetch,
    now: () => w.now, L: limitsFrom(w.env), info: OPEN, sleep: async () => {} }));
  assert.equal(out.sent, 2, "60 h and 66 h left");
  assert.deepEqual(w.sent.map((m) => String(m.to)), [addr(uid(1)), addr(uid(1))]);
  assert.equal(markIn(w, uid(1), pid(1)).ok, 1);
  assert.equal(markIn(w, uid(1), pid(4)).ok, 1);
  for (const [u, id] of [[uid(1), pid(2)], [uid(1), pid(3)], [uid(2), pid(5)]]) {
    assert.deepEqual(markIn(w, u, id), { f: Math.floor(nowS), at: Math.floor(nowS), n: 0, late: 1 }, `${id}: marked too late, no try`);
  }
  assert.deepEqual([out.too_late, out.due, out.raced], [3, 2, 0]);
  assert.equal(w.tries.length, 2, "nothing tried for the ones too late");
  assert.ok(lines.includes("alarm: notice too_late 3"), lines.join(" | "));
  assert.ok(lines.some((l) => / over 0 too_late 3 closed 0 /.test(l)), lines.join(" | "));
  // the next runs: nothing more sent, nothing counted or alarmed again, the marks as they were
  for (const h of [1, 2, 30]) {
    w.setNow(NOW + h * 3600 * 1000);
    const [again, more] = await logged(() => noticeHourly(w.env, { store: new Store(w.r2), ledger: w.ledger, fetch: w.fetch,
      now: () => w.now, L: limitsFrom(w.env), info: OPEN, sleep: async () => {} }));
    assert.equal(again.too_late, 0);
    assert.equal(again.sent, 0);
    assert.ok(!more.some((l) => /too_late [1-9]/.test(l) || l.startsWith("alarm")), more.join(" | "));
  }
  assert.equal(w.tries.length, 2);
  assert.equal(markIn(w, uid(2), pid(5)).late, 1);
  // the floor holds on the clock of the claim: a run whose account read was at 60 h left, its claim 1 s later, sends nothing
  const w2 = world();
  await seed(w2, uid(3), [{ id: pid(6), created: left(FLOOR_S) }]);
  // the clock moves on by 1 s while the account's address is asked (between the account's read and the claim)
  const tick = async (u, init) => { if (String(u).includes("/rpc/notice_to")) w2.setNow(NOW + 1000); return w2.fetch(u, init); };
  const res2 = await noticeRun(w2.env, { store: new Store(w2.r2), ledger: new Ledger(w2.env, tick), fetch: tick,
    L: limitsFrom(w2.env), info: OPEN, sleep: async () => {}, now: () => w2.now });
  assert.equal(w2.tries.length, 0, "1 s past the floor at the claim: no mail");
  assert.deepEqual([res2.due, res2.raced, res2.sent], [1, 1, 0]);
  assert.equal(markIn(w2, uid(3), pid(6)), undefined, "left for the next run, which marks it too late");
});

test("floor: a project too late is marked only when a mail was owed: not resting done = waiting; no address = no_address; both looked at again", async () => {
  const w = world();
  const left = nowS - 14 * DAY + 10 * 3600;   // 10 hours left
  await seed(w, uid(1), [{ id: pid(1), created: left, state: "translating", status: "translating", task_at: nowS - 60 }]);
  await seed(w, uid(2), [{ id: pid(2), created: left }], { email_confirmed_at: null });
  const a = await w.run();
  assert.deepEqual([a.too_late, a.waiting, a.no_address, a.sent], [0, 1, 1, 0]);
  assert.equal(markIn(w, uid(1), pid(1)), undefined);
  assert.equal(markIn(w, uid(2), pid(2)), undefined);
  // the project rests done an hour later: marked too late then (no mail)
  await w.r2.put(`ch/${uid(1)}/${pid(1)}/status.json`, JSON.stringify({ v: 1, state: "done", n_pages: 2, n_done: 2, updated: nowS + 60 }));
  const rows = rowsOf(w, uid(1));
  rows[0].state = "done";
  await w.r2.put(`u/${uid(1)}/jobs.json`, JSON.stringify(rows));
  w.setNow(NOW + 3600 * 1000);
  const b = await w.run();
  assert.deepEqual([b.too_late, b.no_address, b.sent], [1, 1, 0]);
  assert.equal(markIn(w, uid(1), pid(1)).late, 1);
  assert.equal(w.tries.length, 0);
});

// ---------------------------------------------------------------- exactly once
test("once: a second run, and a third the next day, send nothing more; the mark is on the row, never on the page", async () => {
  const w = world();
  await seed(w, uid(1), [{ id: pid(1) }, { id: pid(2) }]);
  const a = await w.run();
  assert.equal(a.sent, 2);
  const b = await w.run();
  assert.equal(b.sent, 0);
  w.setNow(NOW + DAY * 1000);
  const c = await w.run();
  assert.equal(c.sent, 0);
  assert.equal(w.sent.length, 2);
  assert.equal(w.tries.length, 2);
  const m = markIn(w, uid(1), pid(1));
  assert.deepEqual(m, { f: Math.floor(nowS), at: Math.floor(nowS), n: 1, ok: 1 });
  const projects = readFileSync(new URL("../src/projects.js", import.meta.url), "utf8");
  assert.match(projects, /const INTERNAL = \[[^\]]*"nt"\]/, "nt is one of the INTERNAL fields (never sent to the page)");
});

test("once: two runs at the same moment mail each project once (the claim is under the list's etag guard)", async () => {
  const w = world();
  // the mail service answers slowly: the two runs meet at every step
  w.st.resend = async () => { await new Promise((r) => setTimeout(r, 5)); return null; };
  await seed(w, uid(1), [{ id: pid(1) }, { id: pid(2) }, { id: pid(3) }]);
  await seed(w, uid(2), [{ id: pid(4) }]);
  const [a, b] = await Promise.all([w.run(), w.run()]);
  assert.equal(w.tries.length, 4, "one try per project");
  assert.equal(w.sent.length, 4);
  assert.equal(a.sent + b.sent, 4);
  assert.deepEqual(new Set(w.sent.map((m) => m.idem)).size, 4);
  for (const [u, ids] of [[uid(1), [1, 2, 3]], [uid(2), [4]]]) for (const n of ids) assert.equal(markIn(w, u, pid(n)).ok, 1);
});

test("once: a try with no answer (a run cut short, the network) is tried again only after 30 minutes, with the same key: Resend sends it once", async () => {
  const w = world();
  // the mail goes, then the answer is lost
  w.st.resend = async (body, idem, n) => {
    if (n === 1) {
      w.sent.push({ ...body, idem });
      w.st.lost = idem;
      return new Error("connection reset");
    }
    return idem === w.st.lost ? ok200() : null;   // Resend: the same key and mail again = the first answer, not sent again
  };
  await seed(w, uid(1), [{ id: pid(1) }]);
  const a = await w.run();
  assert.deepEqual([a.sent, a.failed], [0, 1]);
  const m1 = markIn(w, uid(1), pid(1));
  assert.deepEqual([m1.n, m1.ok], [1, undefined]);
  w.setNow(NOW + (RETRY_GAP_S - 1) * 1000);
  const b = await w.run();
  assert.equal(w.tries.length, 1, "within 30 minutes: not again");
  assert.equal(b.sent, 0);
  w.setNow(NOW + RETRY_GAP_S * 1000);
  const c = await w.run();
  assert.equal(c.sent, 1);
  assert.equal(w.tries.length, 2);
  assert.equal(w.tries[0].idem, w.tries[1].idem, "the same Idempotency-Key");
  assert.equal(w.tries[0].idem, await idemOf(uid(1), pid(1)));
  assert.match(w.tries[0].idem, /^notice-[0-9a-f]{64}$/);
  assert.equal(w.sent.length, 1, "delivered once");
  assert.deepEqual(markIn(w, uid(1), pid(1)), { f: Math.floor(nowS), at: Math.floor(nowS) + RETRY_GAP_S, n: 2, ok: 1 });
});

test("once: a run that stopped after its claim (before any send) leaves a claim the next run honours, then finishes", async () => {
  const w = world();
  await seed(w, uid(1), [{ id: pid(1) }]);
  // the claim as a run leaves it when the platform stops it between the claim and the mail
  const rows = rowsOf(w, uid(1));
  rows[0].nt = { f: Math.floor(nowS), at: Math.floor(nowS), n: 1 };
  await w.r2.put(`u/${uid(1)}/jobs.json`, JSON.stringify(rows));
  await w.run();
  assert.equal(w.tries.length, 0, "a claim younger than 30 minutes: another run's, left alone");
  w.setNow(NOW + RETRY_GAP_S * 1000);
  await w.run();
  assert.equal(w.sent.length, 1);
  assert.equal(markIn(w, uid(1), pid(1)).n, 2);
});

test("once: the retry rule: at most 3 tries, within 23 hours of the first, never with less than 60 hours left", async () => {
  assert.deepEqual([MAX_TRIES, RETRY_SPAN_S, FLOOR_S, RETRY_GAP_S], [3, 23 * 3600, 60 * 3600, 1800]);
  const L = limitsFrom({});
  const base = { id: pid(1), created: nowS - DUE };
  const at = (f, a, n) => ({ ...base, nt: { f, at: a, n } });
  assert.equal(noticeStep(L, at(nowS - 3600, nowS - 3600, 1), nowS), "try");
  assert.equal(noticeStep(L, at(nowS - 3600, nowS - 3600, 2), nowS), "try");
  assert.equal(noticeStep(L, at(nowS - 3600, nowS - 3600, 3), nowS), "over", "3 tries");
  assert.equal(noticeStep(L, at(nowS - 23 * 3600, nowS - 3600, 1), nowS), "over", "23 hours since the first");
  assert.equal(noticeStep(L, at(nowS - 23 * 3600 + 1, nowS - 3600, 1), nowS), "try");
  assert.equal(noticeStep(L, at(nowS - 1000, nowS - 1000, 1), nowS), "busy");
  const near = { id: pid(1), created: nowS - 14 * DAY + FLOOR_S, nt: { f: nowS - 3600, at: nowS - 3600, n: 1 } };
  assert.equal(noticeStep(L, near, nowS), "try", "a retry at exactly 60 hours left");
  assert.equal(noticeStep(L, { ...near, created: near.created - 1 }, nowS), "too_late", "1 s less: no retry");
  assert.equal(noticeStep(L, { ...near, created: near.created - 1, nt: { f: nowS - 3600, at: nowS - 3600, n: 3 } }, nowS),
    "too_late", "tries used up, then the floor: too late (counted once)");
  assert.equal(noticeStep(L, { ...near, created: near.created - 1, nt: { f: nowS - 60, at: nowS - 60, n: 1 } }, nowS),
    "busy", "a try that may be on its way is never marked too late under it");
  assert.equal(noticeStep(L, { ...base, nt: { f: 1, at: 1, n: 1, ok: 1 } }, nowS), "done");
  assert.equal(noticeStep(L, { ...base, nt: { f: 1, at: 1, n: 1, end: 422 } }, nowS), "done");
  assert.equal(noticeStep(L, { ...base, nt: { f: 1, at: 1, n: 0, late: 1 } }, nowS), "done", "marked too late: final");
  assert.equal(noticeStep(L, { ...base, nt: { f: 1, at: 1, n: 2, late: 1 } }, nowS), "done");
  assert.equal(noticeStep(L, { ...base, nt: "something else" }, nowS), "done", "a mark that is not ours: never a mail");
  assert.deepEqual(markOf({ nt: [1] }), { bad: true });
  assert.deepEqual(markOf({ nt: { f: 1, at: 1, n: 0 } }), { bad: true }, "no try and not late: not ours");
  assert.deepEqual(markOf({ nt: { f: 1, at: 1, n: 0, late: 1 } }), { f: 1, at: 1, n: 0, ok: false, end: 0, late: true, over: false });
  assert.equal(noticeStep(L, { ...base, nt: { f: 1, at: 1, n: 3, over: 1 } }, nowS), "done", "marked over: final");
  assert.deepEqual(markOf({ nt: { f: 1, at: 1, n: 3, over: 1 } }), { f: 1, at: 1, n: 3, ok: false, end: 0, late: false, over: true });
  assert.deepEqual(markOf({ nt: { f: 1, at: 1, n: 0, over: 1 } }), { bad: true }, "over with no try: not ours");

  // tries that fail until the floor: the last at exactly 60 hours left, then marked too late with its tries kept
  const wf = world({ resend: async () => answer(500, "internal_server_error") });
  await seed(wf, uid(9), [{ id: pid(9), created: nowS - 14 * DAY + FLOOR_S + RETRY_GAP_S }]);
  for (let i = 0; i < 3; i++) {
    wf.setNow(NOW + i * RETRY_GAP_S * 1000);
    await wf.run();
  }
  assert.equal(wf.tries.length, 2, "60.5 h and exactly 60 h left; none after");
  assert.deepEqual(markIn(wf, uid(9), pid(9)), { f: Math.floor(nowS), at: Math.floor(nowS) + RETRY_GAP_S, n: 2, late: 1 });

  // a mail service that fails (5xx) three times: three tries; the next run marks the row over: counted and alarmed once
  const w = world({ resend: async () => answer(500, "internal_server_error") });
  await seed(w, uid(1), [{ id: pid(1) }]);
  for (let i = 0; i < 3; i++) {
    w.setNow(NOW + i * RETRY_GAP_S * 1000);
    await w.run();
  }
  assert.equal(w.tries.length, 3);
  assert.equal(new Set(w.tries.map((t) => t.idem)).size, 1);
  w.setNow(NOW + 3 * RETRY_GAP_S * 1000);
  const [out, lines] = await hourly(w);
  assert.deepEqual([out.over, out.too_late, w.tries.length], [1, 0, 3]);
  assert.deepEqual(alarms(lines), ["alarm: notice over 1"]);
  assert.match(lines[lines.length - 1], / raced 0 over 1 too_late 0 /);
  assert.deepEqual(markIn(w, uid(1), pid(1)), { f: Math.floor(nowS), at: Math.floor(nowS) + 2 * RETRY_GAP_S, n: 3, over: 1 });
  // two runs meeting at a row whose tries are used up: one marks it and counts it, the other finds it marked (raced)
  const t2 = world();
  await seed(t2, uid(1), [{ id: pid(1), nt: { f: nowS - 2 * 3600, at: nowS - 3600, n: 3 } }]);
  const [ra, rb] = await Promise.all([t2.run(), t2.run()]);
  assert.deepEqual([ra.over + rb.over, ra.raced + rb.raced, t2.tries.length], [1, 1, 0]);
  assert.equal(markIn(t2, uid(1), pid(1)).over, 1);
  for (let h = 3; h < 76; h++) {   // every later hourly run, through the floor and past D: never counted again, no alarm
    w.setNow(NOW + h * 3600 * 1000);
    const [o, ls] = await hourly(w);
    assert.deepEqual([o.over, o.too_late, alarms(ls).length], [0, 0, 0], `hour ${h}`);
  }
  assert.equal(w.tries.length, 3);
});

// ---------------------------------------------------------------- the mail service's answers
test("answers: 409 invalid_idempotent_request = sent before; 409 concurrent = open; 401 / 403 / 429 and any other 4xx = given back and the run stops; refused for good only for a name in END_NAMES (none today)", () => {
  assert.deepEqual(answerOf({ ok: true, status: 200 }), { what: "sent" });
  assert.deepEqual(answerOf({ ok: false, status: 409, name: "invalid_idempotent_request" }), { what: "sent" });
  assert.deepEqual(answerOf({ ok: false, status: 409, name: "concurrent_idempotent_requests" }), { what: "open" });
  assert.deepEqual(answerOf({ ok: false, status: 401, name: "missing_api_key" }), { what: "back", stop: "key" });
  assert.deepEqual(answerOf({ ok: false, status: 403, name: "invalid_api_key" }), { what: "back", stop: "key" });
  assert.deepEqual(answerOf({ ok: false, status: 429, name: "daily_quota_exceeded" }), { what: "back", stop: "quota" });
  assert.deepEqual(answerOf({ ok: false, status: 429, name: "rate_limit_exceeded" }), { what: "back", stop: "rate" });
  assert.deepEqual(answerOf({ ok: false, status: 422, name: "validation_error" }), { what: "back", stop: "refused" });
  assert.deepEqual(answerOf({ ok: false, status: 422, name: "invalid_from_address" }), { what: "back", stop: "refused" });
  assert.deepEqual(answerOf({ ok: false, status: 400, name: "validation_error" }), { what: "back", stop: "refused" });
  assert.deepEqual(answerOf({ ok: false, status: 404, name: "not_found" }), { what: "back", stop: "refused" });
  assert.deepEqual(answerOf({ ok: false, status: 499, name: "-" }), { what: "back", stop: "refused" });
  assert.deepEqual(answerOf({ ok: false, status: 500, name: "internal_server_error" }), { what: "open" });
  assert.deepEqual(answerOf({ ok: false, status: 0, name: "-" }), { what: "open" });
  assert.equal(END_NAMES.size, 0, "no answer of Resend is known to be about one recipient");
  END_NAMES.add("made_up_one_recipient");
  try {
    assert.deepEqual(answerOf({ ok: false, status: 422, name: "made_up_one_recipient" }), { what: "end" });
    assert.deepEqual(answerOf({ ok: false, status: 429, name: "made_up_one_recipient" }), { what: "back", stop: "rate" });
    assert.deepEqual(answerOf({ ok: false, status: 500, name: "made_up_one_recipient" }), { what: "open" });
  } finally {
    END_NAMES.delete("made_up_one_recipient");
  }
});

test("answers: a quota 429 gives the claim back (no mark left, the day's count back) and stops the run; the mail goes in a later run", async () => {
  const w = world({ resend: async () => answer(429, "daily_quota_exceeded") });
  await seed(w, uid(1), [{ id: pid(1) }, { id: pid(2) }]);
  const out = await w.run();
  assert.deepEqual([out.sent, out.back, out.stop, out.day], [0, 1, "quota", 0]);
  assert.equal(w.tries.length, 1, "the run stopped at the first refusal");
  assert.equal(markIn(w, uid(1), pid(1)), undefined, "given back");
  assert.equal(w.r2.json(NOTICE_STATE).n, 0);
  w.st.resend = null;
  const again = await w.run();
  assert.equal(again.sent, 2);
  assert.equal(markIn(w, uid(1), pid(1)).n, 1, "a given-back try does not count");
});

test("answers: a refused key (401) or any other 4xx (a setting: 422, 400) gives back and stops at the first mail, one alarm line a run; no project loses its mail", async () => {
  const w = world({ resend: async () => answer(401, "missing_api_key") });
  await seed(w, uid(1), [{ id: pid(1) }]);
  const [out, lines] = await hourly(w);
  assert.equal(out.stop, "key");
  assert.deepEqual(alarms(lines), ["alarm: notice mail refused 401 missing_api_key"]);
  assert.equal(markIn(w, uid(1), pid(1)), undefined);

  for (const [status, name] of [[422, "invalid_from_address"], [400, "validation_error"]]) {
    const v = world({ resend: async () => answer(status, name) });
    for (let i = 1; i <= 3; i++) await seed(v, uid(i), [{ id: pid(i) }]);
    for (let h = 0; h < 4; h++) {   // four hourly runs: each stops at its first mail, nothing marked, one alarm line
      v.setNow(NOW + h * 3600 * 1000);
      const [o, ls] = await hourly(v);
      assert.deepEqual([o.back, o.refused, o.sent, o.stop, o.day, o.users], [1, 0, 0, "refused", 0, 0], `${status} hour ${h}`);
      assert.deepEqual(alarms(ls), [`alarm: notice mail refused ${status} ${name}`]);
    }
    assert.equal(v.tries.length, 4, "one try a run");
    for (let i = 1; i <= 3; i++) assert.equal(markIn(v, uid(i), pid(i)), undefined, "no project marked");
    assert.equal(v.r2.json(NOTICE_STATE).n, 0, "the day's count given back");
    v.st.resend = null;   // the setting fixed: the next run sends every mail, each at its first try
    v.setNow(NOW + 4 * 3600 * 1000);
    const o = await v.run();
    assert.deepEqual([o.sent, o.stop], [3, ""]);
    for (let i = 1; i <= 3; i++) assert.equal(markIn(v, uid(i), pid(i)).n, 1);
  }

  // refused until the floor: then too late, each project marked once (bounded, alarmed), no more tries
  const f = world({ resend: async () => answer(422, "invalid_from_address") });
  for (let i = 1; i <= 2; i++) await seed(f, uid(i), [{ id: pid(i) }]);
  await f.run();
  f.setNow(NOW + (12 * 3600 + 60) * 1000);   // created 11 days ago: 60 hours are left 12 hours from now
  const [o2, l2] = await hourly(f);
  assert.deepEqual([o2.too_late, o2.back, o2.stop, f.tries.length], [2, 0, "", 1]);
  assert.deepEqual(alarms(l2), ["alarm: notice too_late 2"]);
  const t = Math.floor(nowS) + 12 * 3600 + 60;
  assert.deepEqual(markIn(f, uid(1), pid(1)), { f: t, at: t, n: 0, late: 1 });

  // a 4xx known to be about one recipient (a name in END_NAMES; none today): that project's tries end, the run goes on
  END_NAMES.add("made_up_one_recipient");
  try {
    const e = world({ resend: async () => answer(422, "made_up_one_recipient") });
    await seed(e, uid(1), [{ id: pid(1) }, { id: pid(2) }]);
    const o = await e.run();
    assert.deepEqual([o.refused, o.back, o.sent, o.day, o.stop], [2, 0, 0, 0, ""]);
    assert.deepEqual(markIn(e, uid(1), pid(1)), { f: Math.floor(nowS), at: Math.floor(nowS), n: 1, end: 422 });
    e.st.resend = null;
    e.setNow(NOW + 2 * RETRY_GAP_S * 1000);
    await e.run();
    assert.equal(e.tries.length, 2, "no more tries");
  } finally {
    END_NAMES.delete("made_up_one_recipient");
  }
});

// ---------------------------------------------------------------- who gets no mail
test("no mail: a project deleted, being deleted, or past its deletion moment; a project that does not rest done", async () => {
  const w = world();
  await seed(w, uid(1), [
    { id: pid(1), deleting: 1 },
    { id: pid(2), created: nowS - 14 * DAY - 10 },               // past the moment (the sweep's day still ahead)
    { id: pid(3), state: "failed", status: "failed" },
    { id: pid(4), state: "stopped", status: "stopped" },
    { id: pid(5), state: "awaiting", status: "awaiting" },
    { id: pid(6), started: 0, state: "" },                        // never started (no result)
    { id: pid(7), state: "translating", status: "translating", task_at: nowS - 60 },   // at work now
    { id: pid(8), state: "queued", status: "done", task_at: nowS - DUE + 60 },          // the row stale: its status says done
  ]);
  const out = await w.run();
  assert.deepEqual(w.sent.length, 1);
  assert.equal(markIn(w, uid(1), pid(8)).ok, 1, "a row nobody refreshed: its own status.json decides");
  for (const n of [1, 2, 3, 4, 5, 6, 7]) assert.equal(markIn(w, uid(1), pid(n)), undefined, `project ${n}`);
  assert.equal(out.waiting, 5, "3 4 5 6 7: looked at again next run");
  // a project the user deletes: its row is gone, nothing to mail, nothing written back
  const v = world();
  await seed(v, uid(1), [{ id: pid(1) }]);
  await v.r2.put(`u/${uid(1)}/jobs.json`, "[]");
  await v.run();
  assert.equal(v.tries.length, 0);
  assert.deepEqual(rowsOf(v, uid(1)), []);
});

test("no mail: a closed account (no profile), a deletion under way, a ban (here or at sign-in), an address not confirmed or gone; nothing written for them", async () => {
  const w = world();
  const cases = [
    [uid(1), (s) => s.closed.add(uid(1))],
    [uid(2), (s) => s.tables["retention.pending"].push({ user_id: uid(2), retention_id: "made-up" })],
    [uid(3), (s) => s.tables.profiles.push({ id: uid(3), plan: "free", free_state: "banned" })],
    [uid(4), (s) => s.authUser(uid(4), { banned_until: new Date(NOW + DAY * 1000).toISOString() })],
    [uid(5), (s) => s.authUser(uid(5), { email_confirmed_at: null })],
    [uid(6), (s) => s.authUser(uid(6), { email: "" })],
    [uid(7), (s) => s.authUser(uid(7), { deleted_at: "2026-12-19T00:00:00Z" })],
    [uid(8), (s) => s.authUser(uid(8), { email: "not an address" })],
  ];
  for (const [u, f] of cases) {
    await seed(w, u, [{ id: pid(1) }, { id: pid(2) }]);
    f(w.supa);
  }
  const tags = cases.map(([u]) => etagOf(w, `u/${u}/jobs.json`));
  const out = await w.run();
  assert.equal(w.tries.length, 0);
  assert.equal(out.no_address, 16);
  assert.equal(w.supa.noticeToCalls, 8, "one question per account per run, not per project");
  assert.deepEqual(cases.map(([u]) => etagOf(w, `u/${u}/jobs.json`)), tags, "no list written");
  assert.ok(!w.supa.tables.profiles.some((p) => p.id === uid(1)), "a closed account gets no profile back");
  // a ban that is over: the mail goes
  w.supa.authUser(uid(4), { banned_until: new Date(NOW - 1000).toISOString() });
  await w.run();
  assert.equal(w.sent.length, 2);
  assert.ok(w.sent.every((m) => m.to[0] === addr(uid(4))));
});

test("no mail: while opening soon, only the accounts on OPENING_SOON_ALLOW (no database call for the others)", async () => {
  const w = world({ env: { OPENING_SOON_ALLOW: `${uid(2)}, someone-else` }, info: SOON });
  await seed(w, uid(1), [{ id: pid(1) }]);
  await seed(w, uid(2), [{ id: pid(2) }]);
  const out = await w.run();
  assert.deepEqual(w.sent.map((m) => m.to[0]), [addr(uid(2))]);
  assert.equal(out.closed, 1);
  assert.equal(w.supa.noticeToCalls, 1);
  const open = await w.run({ info: OPEN });
  assert.equal(open.sent, 1, "after the opening: everyone");
});

test("no mail: a task started on the project between the run's read and its claim (the claim checks the newest row)", async () => {
  const w = world();
  await seed(w, uid(1), [{ id: pid(1) }]);
  // the user presses Continue while the run asks for the address
  w.supa.beforeRpc = async (fn) => {
    if (fn !== "rpc/notice_to") return;
    const rows = rowsOf(w, uid(1));
    rows[0] = { ...rows[0], state: "queued", task_at: nowS };
    await w.r2.put(`u/${uid(1)}/jobs.json`, JSON.stringify(rows));
  };
  const out = await w.run();
  assert.deepEqual([out.raced, w.tries.length], [1, 0]);
  assert.equal(markIn(w, uid(1), pid(1)), undefined);
  // each of the two checks on its own: the row's state alone changed (task_at as it was)
  const v = world();
  await seed(v, uid(1), [{ id: pid(1), task_at: nowS - DUE + 60 }]);
  v.supa.beforeRpc = async (fn) => {
    if (fn !== "rpc/notice_to") return;
    const rows = rowsOf(v, uid(1));
    rows[0] = { ...rows[0], state: "translating" };
    await v.r2.put(`u/${uid(1)}/jobs.json`, JSON.stringify(rows));
  };
  const o2 = await v.run();
  assert.deepEqual([o2.raced, v.tries.length], [1, 0]);
});

test("no mail: settings missing (off), keepDays not 14 (alarm), NOTICE_PER_DAY 0 (paused)", async () => {
  for (const k of ["RESEND_API_KEY", "WAITLIST_FROM", "CONTACT_TO", "ALLOWED_ORIGINS", "SUPABASE_SERVICE_KEY"]) {
    assert.equal(noticeConfig({ ...ENV, [k]: undefined }), null, k);
    const w = world({ env: { [k]: undefined } });
    await seed(w, uid(1), [{ id: pid(1) }]);
    assert.equal((await w.run()).stop, "off", k);
    assert.equal(w.tries.length, 0);
  }
  assert.equal(noticeConfig({ ...ENV, WAITLIST_FROM: "YOUR-FROM" }), null);
  assert.equal(noticeConfig({ ...ENV, WAITLIST_FROM: "Willtoon <not an address>" }), null);
  const k = world({ env: { KEEP_DAYS: "30" } });
  const L = limitsFrom(k.env);
  if (L.keepDays !== 14) {
    await seed(k, uid(1), [{ id: pid(1) }]);
    assert.equal((await k.run()).stop, "keep_days");
  }
  const w = world();
  await seed(w, uid(1), [{ id: pid(1) }]);
  const [out, lines] = await logged(() => noticeRun(w.env, { store: new Store(w.r2), ledger: w.ledger, fetch: w.fetch, now: () => NOW,
    L: { ...limitsFrom({}), keepDays: 30 }, info: OPEN }));
  assert.equal(out.stop, "keep_days");
  const [, l2] = await logged(() => noticeHourly(w.env, { store: new Store(w.r2), ledger: w.ledger, fetch: w.fetch, now: () => NOW,
    L: { ...limitsFrom({}), keepDays: 30 }, info: OPEN }));
  assert.ok(l2.some((s) => s.startsWith("alarm: notice off: keep_days is not 14")), l2.join("\n"));
  assert.deepEqual(lines, []);
  const p = world({ env: { NOTICE_PER_DAY: "0" } });
  await seed(p, uid(1), [{ id: pid(1) }]);
  assert.equal((await p.run()).stop, "paused");
  assert.equal(p.tries.length, 0);
});

test("no mail: a database without notice_to stops the run with an alarm line and writes no mark", async () => {
  const w = world();
  w.supa.noNotice = true;
  await seed(w, uid(1), [{ id: pid(1) }]);
  const [out, lines] = await logged(() => noticeHourly(w.env, { store: new Store(w.r2), ledger: w.ledger, fetch: w.fetch,
    now: () => NOW, L: limitsFrom(w.env), info: OPEN }));
  assert.equal(out.stop, "schema");
  assert.ok(lines.includes("alarm: notice_to missing: run schema.sql"), lines.join("\n"));
  assert.equal(markIn(w, uid(1), pid(1)), undefined);
});

// ---------------------------------------------------------------- accounts and the database
test("accounts: a u/ folder that is no sign-in user (not a UUID) is passed over before any call, counted; no alarm", async () => {
  const w = world();
  const stray = "stray-test-folder_1";
  await seed(w, stray, [{ id: pid(1) }]);
  await seed(w, uid(1), [{ id: pid(2) }]);
  const [out, lines] = await hourly(w);
  assert.deepEqual([out.skipped, out.users, out.sent, out.db_skip, out.stop, out.pass], [1, 1, 1, 0, "", 1]);
  assert.equal(w.supa.noticeToCalls, 1, "one address lookup: the sign-in user's");
  assert.equal(markIn(w, stray, pid(1)), undefined);
  assert.deepEqual(w.sent.map((m) => String(m.to)), [addr(uid(1))]);
  assert.deepEqual(alarms(lines), []);
  assert.match(lines[lines.length - 1], / closed 0 skipped 1 db_skip 0 /);
  assert.ok(!lines.join("\n").includes(stray));
  // a UUID written in capitals is a sign-in user's id as well (the database takes it)
  const c = world();
  await seed(c, "ABCDEF00-0000-4000-8000-0000000000AB", [{ id: pid(3) }]);
  const oc = await c.run();
  assert.deepEqual([oc.skipped, oc.sent], [0, 1]);
});

test("accounts: an address lookup refused as a bad request (22xxx, 42xxx) is counted and the run goes on; one alarm line a run", async () => {
  const bad = uid(1);
  const w = world({ supa: (u, init) => (u.endsWith("rpc/notice_to") && String(init.body).includes(bad) ? dbAnswer(400, "22P02") : null) });
  for (let i = 1; i <= 5; i++) await seed(w, uid(i), [{ id: pid(i) }]);
  const [out, lines] = await hourly(w);
  assert.deepEqual([out.db_skip, out.sent, out.users, out.stop, out.db, out.pass], [1, 4, 5, "", "22P02", 1]);
  assert.deepEqual(alarms(lines), ["alarm: notice db 22P02"]);
  assert.match(lines[lines.length - 1], / skipped 0 db_skip 1 day 4 pass 1 stop - /);
  for (let h = 1; h <= 13; h++) {   // 13 more hourly runs (past the 12-hour window): the refused one is passed over each run
    w.setNow(NOW + h * 3600 * 1000);
    const [o, ls] = await hourly(w);
    assert.deepEqual([o.db_skip, o.sent, o.stop], [1, 0, ""], `hour ${h}`);
    assert.deepEqual(alarms(ls), ["alarm: notice db 22P02"]);
  }
  assert.equal(w.sent.length, 4, "the four others got their mail, once");
  assert.equal(markIn(w, bad, pid(1)), undefined, "nothing written for the refused one");

  // a rules error for every account (42501: a grant missing): each counted, no mail, the alarm every run
  const g = world({ supa: (u) => (u.endsWith("rpc/notice_to") ? dbAnswer(403, "42501") : null) });
  for (let i = 1; i <= 3; i++) await seed(g, uid(i), [{ id: pid(i) }]);
  const [og, lg] = await hourly(g);
  assert.deepEqual([og.db_skip, og.sent, og.stop, og.db], [3, 0, "", "42501"]);
  assert.deepEqual(alarms(lg), ["alarm: notice db 42501"]);

  // the database's own error (5xx, here XX000) stops the run at that account, as the service being away does: alarmed
  const s = world({ supa: (u, init) => (u.endsWith("rpc/notice_to") && String(init.body).includes(bad) ? dbAnswer(500, "XX000") : null) });
  for (let i = 1; i <= 2; i++) await seed(s, uid(i), [{ id: pid(i) }]);
  const [os, ls] = await hourly(s);
  assert.deepEqual([os.stop, os.db, os.db_skip, os.sent, os.users], ["db", "XX000", 0, 0, 0]);
  assert.deepEqual(alarms(ls), ["alarm: notice db XX000"]);
});

test("accounts: the database away (503, no answer) stops the run at the account with one alarm line a run; back again, every mail goes", async () => {
  let down = 2;
  const w = world({ supa: (u) => (u.endsWith("rpc/notice_to") && down > 0 ? new Response("{}", { status: 503 }) : null) });
  for (let i = 1; i <= 5; i++) await seed(w, uid(i), [{ id: pid(i) }]);
  for (let h = 0; h < 2; h++) {
    w.setNow(NOW + h * 3600 * 1000);
    const [o, ls] = await hourly(w);
    assert.deepEqual([o.stop, o.db, o.sent, o.users, o.db_skip], ["db", "-", 0, 0, 0], `hour ${h}`);
    assert.deepEqual(alarms(ls), ["alarm: notice db -"]);
    assert.ok(ls.includes("supabase POST rpc/notice_to 503 -"), ls.join("\n"));
    down--;
  }
  for (let i = 1; i <= 5; i++) assert.equal(markIn(w, uid(i), pid(i)), undefined);
  w.setNow(NOW + 2 * 3600 * 1000);
  const [o, ls] = await hourly(w);
  assert.deepEqual([o.sent, o.stop, o.pass, o.db], [5, "", 1, ""]);
  assert.deepEqual(alarms(ls), []);

  // no answer at all (the network): the same stop
  const n = world({ supa: (u) => (u.endsWith("rpc/notice_to") ? new Error("made-up network fault") : null) });
  await seed(n, uid(1), [{ id: pid(1) }]);
  const [on, ln] = await hourly(n);
  assert.deepEqual([on.stop, on.db, on.sent], ["db", "-", 0]);
  assert.deepEqual(alarms(ln), ["alarm: notice db -"]);
  assert.equal(markIn(n, uid(1), pid(1)), undefined);
});

// ---------------------------------------------------------------- caps, budgets, the place kept
test("caps: NOTICE_PER_DAY counts the UTC day's mails across runs (kept before each mail); NOTICE_PER_RUN stops a run", async () => {
  const T0 = Date.UTC(2026, 11, 20, 23, 7, 0);   // an hour before the UTC day ends: the next day's run is inside the window
  const w = world({ now: T0, env: { NOTICE_PER_DAY: "3", NOTICE_PER_RUN: "2" } });
  await seed(w, uid(1), [1, 2, 3, 4, 5].map((n) => ({ id: pid(n), created: T0 / 1000 - DUE })));
  const a = await w.run();
  assert.deepEqual([a.sent, a.stop, a.day], [2, "run", 2]);
  const b = await w.run();
  assert.deepEqual([b.sent, b.stop, b.day], [1, "day", 3]);
  const c = await w.run();
  assert.deepEqual([c.sent, c.stop], [0, "day"]);
  assert.equal(w.r2.json(NOTICE_STATE).day, "2026-12-20");
  // the next UTC day
  w.setNow(Date.UTC(2026, 11, 21, 0, 7, 0));
  const d = await w.run();
  assert.deepEqual([d.sent, d.day, d.too_late], [2, 2, 0]);
  assert.equal(w.sent.length, 5);
  assert.equal(new Set(w.sent.map((m) => m.idem)).size, 5);

  // the day's cap holds projects until the next UTC day, which is past their 60-hour floor: no mail, too_late (the
  // alarm says NOTICE_PER_DAY was too low for that day)
  const v = world({ env: { NOTICE_PER_DAY: "3", NOTICE_PER_RUN: "10" } });   // NOW 05:07: the next day = 53 hours left
  await seed(v, uid(1), [1, 2, 3, 4, 5].map((n) => ({ id: pid(n) })));
  const e = await v.run();
  assert.deepEqual([e.sent, e.stop], [3, "day"]);
  v.setNow(Date.UTC(2026, 11, 21, 0, 7, 0));
  const f = await v.run();
  assert.deepEqual([f.sent, f.too_late], [0, 2]);
  assert.equal(v.sent.length, 3);
});

test("caps: the defaults (400 R2 calls, 40 outside calls, 10 mails a run, 30 a day) and the outside-calls budget", async () => {
  const L = limitsFrom({});
  assert.deepEqual([L.noticeR2Ops, L.noticeCalls, L.noticePerRun, L.noticePerDay], [400, 40, 10, 30]);
  const w = world({ env: { NOTICE_CALLS: "5", NOTICE_PER_RUN: "50", NOTICE_PER_DAY: "50" } });
  for (let u = 1; u <= 4; u++) await seed(w, uid(u), [{ id: pid(u) }]);
  const out = await w.run();
  assert.ok(out.calls <= 5, `calls ${out.calls}`);
  assert.equal(out.stop, "calls");
  assert.equal(out.sent, 2);
  const again = await w.run();
  assert.equal(again.sent, 2);
  assert.equal(w.sent.length, 4);
});

test("place: a run stopped by its R2 budget keeps its place (page cursor + last account); the next goes on; a pass ends at the list's end", async () => {
  const w = world({ env: { NOTICE_R2_OPS: "30" }, page: 2 });
  for (let u = 1; u <= 7; u++) await seed(w, uid(u), [{ id: pid(1) }, { id: pid(2) }]);
  const seen = [];
  let runs = 0, out;
  do {
    out = await w.run();
    runs++;
    seen.push(out);
    assert.ok(out.ops <= 30 + 1, `ops ${out.ops}`);
  } while (!out.pass && runs < 20);
  assert.ok(runs > 1, "the budget made it take several runs");
  assert.equal(w.sent.length, 14, "every project once");
  assert.equal(new Set(w.sent.map((m) => m.idem)).size, 14);
  const st = w.r2.json(NOTICE_STATE);
  assert.deepEqual([st.v, st.page, st.after], [1, null, ""], "a new pass next time");
  const next = await w.run();
  assert.deepEqual([next.sent, next.pass], [0, 1]);
});

test("place: a cursor the store no longer takes starts a new pass (once)", async () => {
  const w = world({ page: 2 });
  for (let u = 1; u <= 3; u++) await seed(w, uid(u), [{ id: pid(1) }]);
  await w.r2.put(NOTICE_STATE, JSON.stringify({ v: 1, page: "bad-cursor", after: uid(1), day: "2026-12-20", n: 0 }));
  const list = w.r2.list.bind(w.r2);
  w.r2.list = async (o) => { if (o.cursor === "bad-cursor") throw new Error("invalid cursor"); return list(o); };
  const out = await w.run();
  assert.equal(out.pass, 1);
  assert.equal(w.sent.length, 3);
});

// ---------------------------------------------------------------- the log, the jobs
test("log: one line of counts and fixed words a run; never an address, a user, a project id or the key", async () => {
  const w = world();
  await seed(w, uid(1), [{ id: pid(1) }, { id: pid(2), state: "failed", status: "failed" }]);
  await seed(w, uid(2), [{ id: pid(3) }], { email_confirmed_at: null });
  w.st.resend = async (b, i, n) => (n === 1 ? answer(500, "internal_server_error") : null);
  const [, lines] = await logged(() => hourlyJob(w.env, { store: new Store(w.r2), ledger: w.ledger, fetch: w.fetch,
    now: () => NOW, info: OPEN, sleep: async () => {} }));
  assert.ok(lines.length >= 1);
  const all = lines.join("\n");
  for (const bad of [uid(1), uid(2), addr(uid(1)), "example.test", pid(1), pid(2), pid(3), ENV.RESEND_API_KEY, "willtoon.example", "notice-"])
    assert.ok(!all.includes(bad), `log has ${bad}: ${all}`);
  const last = lines[lines.length - 1];
  assert.match(last, /^notice users 2 due 2 sent 0 failed 1 refused 0 back 0 waiting 1 no_address 1 raced 0 over 0 too_late 0 closed 0 skipped 0 db_skip 0 day 1 pass 1 stop - ops \d+ calls \d+$/);
  for (const l of lines) assert.match(l, /^(notice |notice mail failed \d+ [a-z_-]+$)/, l);
});

test("jobs: the hourly trigger runs the notice, the daily one the daily job; wrangler.toml has both schedules", async () => {
  assert.equal(NOTICE_CRON, "7 * * * *");
  assert.equal(jobOf(NOTICE_CRON), hourlyJob);
  assert.equal(jobOf("17 3 * * *"), dailyJob);
  assert.equal(jobOf(undefined), dailyJob);
  const toml = readFileSync(new URL("../wrangler.toml", import.meta.url), "utf8");
  assert.match(toml, /^crons = \["17 3 \* \* \*", "7 \* \* \* \*"\]$/m);
  const w = world();
  await seed(w, uid(1), [{ id: pid(1) }]);
  const [out] = await logged(() => hourlyJob(w.env, { store: new Store(w.r2), ledger: w.ledger, fetch: w.fetch, now: () => NOW,
    info: OPEN, sleep: async () => {} }));
  assert.equal(out.sent, 1);
});

// ---------------------------------------------------------------- the mail
test("mail: From / Reply-To / To / subject / both parts; the site's page in the account's language; no project id, name or title", async () => {
  const w = world();
  await seed(w, uid(1), [{ id: pid(1) }], { lang: "de" });
  await seed(w, uid(2), [{ id: pid(2) }], { lang: "xx-unknown" });
  await w.run();
  const [de, en] = [w.sent.find((m) => m.to[0] === addr(uid(1))), w.sent.find((m) => m.to[0] === addr(uid(2)))];
  assert.deepEqual([de.from, de.reply_to, de.to], [ENV.WAITLIST_FROM, ENV.CONTACT_TO, [addr(uid(1))]]);
  assert.equal(de.subject, `${NOTICE_WORDS.de.subject} / ${NOTICE_WORDS.en.subject}`);
  assert.ok(de.html.includes(`href="${SITE}/?lang=de"`) && de.html.includes(`href="${SITE}/"`), "German on top, English below");
  assert.ok(de.text.includes(`${SITE}/?lang=de`));
  assert.equal(en.subject, "A Willtoon project will be deleted in 3 days");
  assert.ok(en.html.includes(`href="${SITE}/"`));
  for (const m of [de, en]) for (const bad of [pid(1), pid(2), uid(1), uid(2), "20261201"]) {
    assert.ok(!m.html.includes(bad) && !m.text.includes(bad) && !m.subject.includes(bad), bad);
  }
  assert.equal(de.headers, undefined, "a service notice: no list headers");
});

test("mail: 15 languages, every word in place (escaped in HTML, as is in text), numbers glued to their day word", () => {
  assert.deepEqual(NOTICE_LANGS, ["en", "ko", "ja", "de", "es", "fr", "id", "it", "pl", "pt", "ru", "uk", "vi", "zh-hans", "zh-hant"]);
  assert.deepEqual(Object.keys(NOTICE_WORDS), NOTICE_LANGS);
  const esc = (s) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  for (const lang of NOTICE_LANGS) {
    const w = NOTICE_WORDS[lang];
    assert.deepEqual(Object.keys(w), ["subject", "hello", "p1", "p2", "button", "p3", "footer"], lang);
    for (const [k, v] of Object.entries(w)) {
      assert.ok(typeof v === "string" && v.trim() === v && v.length > 1, `${lang}.${k}`);
      assert.ok(!/[{}<>]|\[link\]/.test(v), `${lang}.${k}: no placeholder or markup`);
    }
    for (const k of ["p1", "p2", "p3", "footer"]) assert.ok(!/\d [^\s\d]/.test(w[k]), `${lang}.${k}: a number and a plain space`);
    if (lang === "fr") assert.ok(!/ [;:!?»]/.test(w.p1 + w.p2 + w.p3 + w.footer), "fr: no plain space before ; : ! ? »");
    const m = noticeMail({ lang, site: `${SITE}/` });
    assert.equal(m.lang, lang);
    assert.equal(m.subject, lang === "en" ? w.subject : `${w.subject} / ${NOTICE_WORDS.en.subject}`);
    assert.ok(m.html.startsWith(`<!doctype html><html lang="${lang}">`), lang);
    for (const k of ["hello", "p1", "p2", "button", "p3", "footer"]) {
      assert.ok(m.html.includes(esc(w[k])), `${lang}.${k} in html`);
      assert.ok(m.text.includes(w[k]), `${lang}.${k} in text`);
    }
    assert.ok(m.html.indexOf(esc(w.p3)) < m.html.indexOf("———") && m.html.indexOf("———") < m.html.indexOf(esc(w.footer)), lang);
    const link = noticeLink(SITE, lang);
    assert.equal(link, lang === "en" ? `${SITE}/` : `${SITE}/?lang=${lang}`);
    // the text part's button line: French puts a no-break space before the colon, the others none
    const sep = lang === "fr" ? "\u00a0: " : ": ";
    assert.ok(m.html.includes(`href="${esc(link)}"`) && m.text.includes(`${w.button}${sep}${link}`), lang);
    assert.ok(!m.text.includes(`${w.button}: `) || lang !== "fr", "fr: no colon glued to its word");
    assert.ok(!/<img|<script|https?:\/\/(?!app\.example\.test)/.test(m.html), `${lang}: no image, script or other address`);
  }
  assert.ok(noticeMail({ lang: "ko", site: SITE }).html.includes("word-break:keep-all"));
  assert.equal(NOTICE_WORDS.en.p1, "A project you started 11 days ago will be deleted for good in 3 days. A deleted project cannot be restored.");
  assert.equal(NOTICE_WORDS.en.footer, "You get this e-mail because you have a Willtoon account. It is a service notice, sent once per project, 3 days before it is deleted.");
  assert.deepEqual(["DE", " ko ", "zh-Hant", "xx", "", null, 3].map(noticeLang), ["de", "ko", "zh-hant", "en", "en", "en", "en"]);
});

// ---------------------------------------------------------------- two languages: the account's on top, English below
const mailEsc = (s) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const inOrder = (hay, parts, what) => {
  let at = -1;
  for (const p of parts) {
    const i = hay.indexOf(p, at + 1);
    assert.ok(i > at, `${what}: ${JSON.stringify(p.slice(0, 60))} after the part before it`);
    at = i;
  }
};

test("mail: another language on top, English below: its part, a rule, the English part (lang=\"en\", the English page), \"———\", both footers; the text part in the same order; the subject", () => {
  const en = NOTICE_WORDS.en;
  for (const lang of NOTICE_LANGS.filter((l) => l !== "en")) {
    const w = NOTICE_WORDS[lang], m = noticeMail({ lang, site: SITE });
    assert.equal(m.subject, `${w.subject} / ${en.subject}`, lang);
    assert.equal(m.subject, noticeSubject(lang), lang);
    assert.ok(m.html.startsWith(`<!doctype html><html lang="${lang}">`), `${lang}: the mail's root keeps the account's language`);
    inOrder(m.html, [
      `<p>${mailEsc(w.hello)}</p>`, `<p>${mailEsc(w.p1)}</p>`, `<p>${mailEsc(w.p2)}</p>`,
      `<p style="margin:20px 0"><a href="${SITE}/?lang=${lang}"`, `>${mailEsc(w.button)}</a></p>`, `<p>${mailEsc(w.p3)}</p>`,
      `<hr style="`,
      `<p lang="en">${mailEsc(en.hello)}</p>`, `<p lang="en">${mailEsc(en.p1)}</p>`, `<p lang="en">${mailEsc(en.p2)}</p>`,
      `<p lang="en" style="margin:20px 0"><a href="${SITE}/"`, `>${mailEsc(en.button)}</a></p>`, `<p lang="en">${mailEsc(en.p3)}</p>`,
      `<p style="color:#555555;font-size:13px">———</p>`, `<p style="color:#555555;font-size:13px">${mailEsc(w.footer)}</p>`,
      `<p lang="en" style="color:#555555;font-size:13px">${mailEsc(en.footer)}</p></div></body></html>`,
    ], lang);
    assert.equal(m.html.split("<hr ").length - 1, 1, `${lang}: one rule`);
    assert.equal(m.html.split(' lang="en"').length - 1, 6, `${lang}: the six English paragraphs marked, nothing else`);
    assert.equal(m.html.split("href=").length - 1, 2, `${lang}: two buttons, no other link`);
    assert.equal(m.html.split("?lang=").length - 1, 1, `${lang}: only its own button carries ?lang=`);
    const sep = lang === "fr" ? "\u00a0: " : ": ";
    assert.equal(m.text, [w.hello, w.p1, w.p2, `${w.button}${sep}${SITE}/?lang=${lang}`, w.p3, RULE_TEXT,
      en.hello, en.p1, en.p2, `${en.button}: ${SITE}/`, en.p3, "———", w.footer, en.footer].join("\n\n") + "\n", lang);
  }
  // the three the brief names, in their own words (not through NOTICE_WORDS)
  const ko = noticeMail({ lang: "ko", site: SITE });
  assert.equal(ko.subject, "Willtoon 프로젝트가 3일 후 삭제돼요 / A Willtoon project will be deleted in 3 days");
  assert.ok(ko.text.startsWith("안녕하세요,\n\n") && ko.text.includes(`Willtoon 열기: ${SITE}/?lang=ko\n\n`)
    && ko.text.includes(`\n\n${RULE_TEXT}\n\nHello,\n\n`) && ko.text.includes(`Open Willtoon: ${SITE}/\n\n`));
  assert.ok(ko.html.includes("word-break:keep-all"));
  const vi = noticeMail({ lang: "vi", site: SITE });
  assert.equal(vi.subject, "Một dự án Willtoon sẽ bị xóa sau 3 ngày / A Willtoon project will be deleted in 3 days");
  assert.ok(vi.html.includes(`<a href="${SITE}/?lang=vi" style=`) && vi.html.includes(`>Mở Willtoon</a>`)
    && vi.html.indexOf(">Mở Willtoon<") < vi.html.indexOf(">Open Willtoon<"));
  const zh = noticeMail({ lang: "zh-hant", site: SITE });
  assert.equal(zh.subject, "一個 Willtoon 專案將在 3 天後刪除 / A Willtoon project will be deleted in 3 days");
  assert.ok(zh.html.startsWith('<!doctype html><html lang="zh-hant">') && zh.html.includes(`<a href="${SITE}/?lang=zh-hant"`));
  assert.ok(zh.text.indexOf("你好，") < zh.text.indexOf("Hello,") && zh.text.indexOf("Hello,") < zh.text.indexOf("———"));
  // an unknown language is English alone, not English twice
  const xx = noticeMail({ lang: "xx", site: SITE });
  assert.equal(xx.text.split("Hello,").length - 1, 1);
});

test("mail: unchanged where it must be: an English account's mail and the opening alert's two mails, byte for byte (cbc7039's output pinned); a block's lang and a rule in the shared look", () => {
  const h = (v) => createHash("sha256").update(JSON.stringify(v), "utf8").digest("hex");
  const en = noticeMail({ lang: "en", site: SITE });
  assert.equal(h(en), "2f14de51c74c54d1321839cbee37d2c3b52095aa3e223e1955392e6cd0018149", "the English mail as it was");
  for (const lang of ["", "xx", null, undefined, " EN "]) assert.deepEqual(noticeMail({ lang, site: SITE }), en, String(lang));
  assert.deepEqual(noticeMail({ lang: "en", site: `${SITE}/` }), en);
  assert.equal(en.subject, NOTICE_WORDS.en.subject);
  assert.ok(!en.html.includes("<hr") && !en.text.includes(RULE_TEXT) && en.html.split(' lang="en"').length - 1 === 1, "English alone: no rule, only the root's lang");
  const AT = Date.UTC(2026, 11, 18, 12, 40, 0);
  const alert = ["en", "ko", "ja", "fr"].flatMap((lang) => [
    confirmMail({ lang, site: "willtoon.example", contact: "contact@willtoon.example", at: AT,
      confirmUrl: `${SITE}/api/waitlist/confirm?t=made-up`, removeUrl: `${SITE}/api/waitlist/remove?t=made-up` }),
    openingMail({ lang, site: "willtoon.example", siteUrl: `${SITE}/`, contact: "contact@willtoon.example", signed: AT,
      removeUrl: `${SITE}/api/waitlist/remove?t=made-up`, seller: ["Made-up seller line 1", " ", "Made-up seller line 2"] }),
  ]);
  assert.equal(h(alert), "1089ca7c862710448bccdd8e02d0ceb4fc95103261997f965b1880787f74e902", "the opening alert's mails as they were");
  // the two new kinds of block
  const blocks = [{ text: "a" }, { rule: true }, { text: "b", lang: "en" }, { button: "Go", url: "https://x.test/", lang: "en" },
    { text: "c", small: true, lang: "en" }];
  const html = mailHtml("fr", blocks);
  assert.ok(html.includes('<p>a</p>\n<hr style="border:0;border-top:1px solid #d8d4cc;margin:28px 0">\n<p lang="en">b</p>\n'
    + '<p lang="en" style="margin:20px 0"><a href="https://x.test/"'));
  assert.ok(html.includes('<p lang="en" style="color:#555555;font-size:13px">c</p>'));
  assert.equal(mailText(blocks, "fr"), `a\n\n${RULE_TEXT}\n\nb\n\nGo: https://x.test/\n\nc\n`, "an English block in a French mail: no French colon");
  assert.equal(mailText([{ button: "Aller", url: "https://x.test/" }], "fr"), "Aller\u00a0: https://x.test/\n");
  assert.ok(mailHtml("en", [{ text: "x", lang: '"><b' }]).includes('<p lang="&quot;&gt;&lt;b">x</p>'), "a block's lang is escaped");
});

test("a user's list that cannot be read: counted, one alarm line, nothing written, the next account gets its mail", async () => {
  const w = world();
  for (const n of [1, 2]) await seed(w, uid(n), [{ id: pid(n) }]);
  const key = `u/${uid(1)}/jobs.json`, whole = await (await w.r2.get(key)).text(), bad = whole.slice(0, 40);
  await w.r2.put(key, bad);
  const logs = [], saved = console.error;
  console.error = (...a) => logs.push(a.join(" "));
  let out;
  try { out = await w.run(); } finally { console.error = saved; }
  assert.deepEqual([out.users, out.failed, out.sent, out.pass], [2, 1, 1, 1]);
  assert.deepEqual([w.sent.length, logs], [1, [`alarm: stored file unreadable ${key}`]]);
  assert.equal(await (await w.r2.get(key)).text(), bad);
  await w.r2.put(key, whole);
  assert.equal((await w.run()).sent, 1);
});
