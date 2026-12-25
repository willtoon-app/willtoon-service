// SPDX-License-Identifier: AGPL-3.0-only
// The daily sweep of expired projects (src/sweep.js): a project row past keepDays + 1 days goes with its ch/
// and in/ files whether or not its user comes back; never a younger one, never another user's files; a run cut short or
// a failed delete is finished by the next run; the budget per run and the place kept between runs (sweep/state.json);
// a held project is settled first, exactly as the list read settles it. Made-up ids and bytes only.
//
// Usage: node --test deploy/worker/test/sweep.test.mjs
import "../testlib/webcrypto.mjs";
import { test } from "node:test";
import assert from "node:assert/strict";
import { FakeR2 } from "../testlib/fakes.mjs";
import { makeWorld, startedProject, runLastTask, statusWrites, USER, OTHER } from "../testlib/world.mjs";
import { Store } from "../src/r2.js";
import { Ledger } from "../src/ledger.js";
import { limitsFrom } from "../src/limits.js";
import { sweepExpired, SWEEP_STATE } from "../src/sweep.js";
import { dailyJob } from "../src/index.js";

const DAY = 86400;
const KEEP = 15 * DAY;   // (keepDays 14 + 1) days: the row's edge (projects.js expiredRow)
const NOW = Date.UTC(2026, 11, 10, 3, 17, 0);
const nowS = NOW / 1000;
const pid = (n) => `20261101-${String(n).padStart(6, "0")}_abcdef`;
const uid = (n) => `u${String(n).padStart(4, "0")}-made-up-user`;

/** A user's rows file and each project's files, written straight into the fake store. rows: [{id, created, ...}] */
async function seed(r2, user, rows) {
  await r2.put(`u/${user}/jobs.json`, JSON.stringify(rows.map((r) => ({ state: "done", started: 1, n_pages: 2, n_done: 2, ...r }))));
  await r2.put(`u/${user}/settings.json`, "{}");
  for (const r of rows) {
    await r2.put(`ch/${user}/${r.id}/key.json`, "{}");
    await r2.put(`ch/${user}/${r.id}/status.json`, JSON.stringify({ v: 1, state: "done", n_pages: 2, n_done: 2, updated: r.created + 60 }));
    await r2.put(`ch/${user}/${r.id}/p001.png.enc`, "made-up sealed bytes");
    await r2.put(`in/${user}/${r.id}/f001`, "made-up sealed upload");
  }
}
const has = (r2, p) => r2.keys(p).length > 0;
const rowIds = (r2, user) => (r2.json(`u/${user}/jobs.json`) || []).map((r) => r.id);
const sweep = (r2, o = {}) => sweepExpired({}, { store: new Store(r2), ledger: o.ledger || null, now: () => o.now ?? NOW,
  L: limitsFrom(o.env || {}), ...(o.page ? { page: o.page } : {}) });

test("sweep: expired goes (row, ch/, in/); younger stays; the exact edge is kept (strictly older only)", async () => {
  const r2 = new FakeR2();
  await seed(r2, USER, [
    { id: pid(1), created: nowS - KEEP - 1 },          // 1 s past the edge: goes
    { id: pid(2), created: nowS - KEEP },              // exactly at the edge: stays (the rule is "older than")
    { id: pid(3), created: nowS - 14 * DAY - 23 * 3600 },  // inside the 14 days + margin: stays
    { id: pid(4), created: nowS - 40 * DAY },          // long gone: goes
    { id: pid(5), created: nowS - DAY },               // young: stays
  ]);
  const out = await sweep(r2);
  assert.deepEqual(rowIds(r2, USER), [pid(2), pid(3), pid(5)]);
  for (const n of [1, 4]) {
    assert.ok(!has(r2, `ch/${USER}/${pid(n)}/`), `ch/ of ${n} deleted`);
    assert.ok(!has(r2, `in/${USER}/${pid(n)}/`), `in/ of ${n} deleted`);
  }
  for (const n of [2, 3, 5]) {
    assert.ok(has(r2, `ch/${USER}/${pid(n)}/`), `ch/ of ${n} kept`);
    assert.ok(has(r2, `in/${USER}/${pid(n)}/`), `in/ of ${n} kept`);
  }
  assert.deepEqual([out.users, out.deleted, out.failed, out.pass], [1, 2, 0, 1]);
  assert.ok(has(r2, `u/${USER}/settings.json`), "the user's other files are not touched");
  // a second run the same day changes nothing (safe to repeat)
  const again = await sweep(r2);
  assert.deepEqual([again.deleted, rowIds(r2, USER)], [0, [pid(2), pid(3), pid(5)]]);
  // one second later the edge project is past it too
  await sweep(r2, { now: NOW + 1000 });
  assert.deepEqual(rowIds(r2, USER), [pid(3), pid(5)]);
});

test("sweep: never another user's files — each user's expired ones only, keys from that user's own list", async () => {
  const r2 = new FakeR2();
  // the same project id under two users: one old, one young
  await seed(r2, USER, [{ id: pid(7), created: nowS - KEEP - 10 }]);
  await seed(r2, OTHER, [{ id: pid(7), created: nowS - 2 * DAY }, { id: pid(8), created: nowS - KEEP - 10 }]);
  // a row naming an id that is not a project id, and a stranger's key in a user's list, are never used to build a key
  const rows = r2.json(`u/${USER}/jobs.json`);
  rows.push({ id: "../" + OTHER + "/" + pid(7), created: 1, state: "done" }, { id: pid(9), created: 1, user: OTHER });
  await r2.put(`u/${USER}/jobs.json`, JSON.stringify(rows), { planted: true });
  await r2.put(`ch/${USER}/${pid(9)}/key.json`, "{}");
  await sweep(r2);
  assert.ok(!has(r2, `ch/${USER}/${pid(7)}/`), "this user's old project: gone");
  assert.ok(has(r2, `ch/${OTHER}/${pid(7)}/`) && has(r2, `in/${OTHER}/${pid(7)}/`), "the other user's young project of the same id: kept");
  assert.ok(!has(r2, `ch/${OTHER}/${pid(8)}/`), "the other user's own old project: gone (from the other user's list)");
  assert.ok(!has(r2, `ch/${USER}/${pid(9)}/`), "a row's extra fields never redirect the delete: pid 9 went from this user's own prefix");
  assert.deepEqual(rowIds(r2, OTHER), [pid(7)]);
  assert.deepEqual(rowIds(r2, USER), ["../" + OTHER + "/" + pid(7)], "a row that is no project id is left alone (the list read ignores it too)");
  // a u/ entry that is not a user id is skipped
  await r2.put("u/not a user!/jobs.json", JSON.stringify([{ id: pid(1), created: 1 }]));
  await r2.put(`ch/not a user!/${pid(1)}/key.json`, "{}");
  await sweep(r2);
  assert.ok(has(r2, `ch/not a user!/${pid(1)}/`));
});

test("sweep: many users across list pages and runs — the budget stops a run, the next one goes on from its place", async () => {
  const r2 = new FakeR2();
  const N = 230;
  for (let i = 0; i < N; i++)
    await seed(r2, uid(i), [{ id: pid(1), created: nowS - KEEP - 100 - i }, { id: pid(2), created: nowS - 3 * DAY }]);
  const env = { SWEEP_R2_OPS: "150" };
  const runs = [];
  for (let k = 0; k < 40; k++) {
    const out = await sweep(r2, { env, page: 40 });
    runs.push(out);
    assert.ok(out.ops <= 150 + 3, `run ${k}: ${out.ops} R2 calls (budget 150, soft by the last row write)`);
    if (out.pass) break;
  }
  assert.ok(runs.length > 3, `several runs were needed (${runs.length})`);
  assert.equal(runs.at(-1).pass, 1, "the last run reached the end of the user list");
  assert.equal(runs.reduce((s, r) => s + r.deleted, 0), N, "every expired project once");
  assert.equal(runs.reduce((s, r) => s + r.users, 0), N, "every user finished once");
  for (let i = 0; i < N; i++) {
    assert.deepEqual(rowIds(r2, uid(i)), [pid(2)], `user ${i}: the young project's row stays`);
    assert.ok(!has(r2, `ch/${uid(i)}/${pid(1)}/`) && has(r2, `ch/${uid(i)}/${pid(2)}/`), `user ${i}: files`);
  }
  const st = r2.json(SWEEP_STATE);
  assert.deepEqual([st.v, st.page, st.after], [1, null, ""], "after a whole pass: the next run starts from the top");
  assert.deepEqual(Object.keys(st).sort(), ["after", "at", "page", "v"], "the place only: no counts, no project ids");
  // in the middle of a pass the place is a list cursor + the last user finished
  const r3 = new FakeR2();
  for (let i = 0; i < 90; i++) await seed(r3, uid(i), [{ id: pid(1), created: nowS - KEEP - 5 }]);
  const mid = await sweep(r3, { env: { SWEEP_R2_OPS: "100" }, page: 40 });
  const s3 = r3.json(SWEEP_STATE);
  assert.equal(mid.pass, 0);
  assert.ok(s3.after === uid(mid.users - 1) || (s3.after === "" && s3.page), `the place: ${JSON.stringify(s3)} after ${mid.users} users`);
});

test("sweep: a run stopped part-way (the platform's CPU limit, an error) keeps the place of every page it finished", async () => {
  const r2 = new FakeR2();
  for (let i = 0; i < 150; i++) await seed(r2, uid(i), [{ id: pid(1), created: nowS - KEEP - 5 }]);
  // user 130's rows cannot be read in this run: the run stops there, as one cut off by the platform would
  const get = r2.get.bind(r2);
  r2.get = async (k, ...a) => { if (k === `u/${uid(130)}/jobs.json`) throw new Error("made-up stop"); return get(k, ...a); };
  await assert.rejects(sweep(r2, { env: { SWEEP_R2_OPS: "5000" }, page: 40 }), /made-up stop/);
  const st = r2.json(SWEEP_STATE);
  assert.deepEqual([st.page, st.after], ["120", ""], "three pages of 40 finished: the next run starts at the fourth (not at the top)");
  for (const i of [0, 119, 120, 129]) assert.ok(!has(r2, `ch/${uid(i)}/${pid(1)}/`), `user ${i}: done before the stop`);
  r2.get = get;
  const next = await sweep(r2, { env: { SWEEP_R2_OPS: "5000" }, page: 40 });
  assert.deepEqual([next.users, next.deleted, next.pass], [30, 20, 1], "the next run: users 120-149 only (120-129 cost a read each), the rest deleted");
  for (let i = 0; i < 150; i++) assert.deepEqual(rowIds(r2, uid(i)), [], `user ${i}: its expired project gone`);
});

test("sweep: a failed delete leaves the row; the next day's run deletes what is left, then the row", async () => {
  const r2 = new FakeR2();
  await seed(r2, USER, [{ id: pid(1), created: nowS - KEEP - 60 }, { id: pid(2), created: nowS - KEEP - 60 }]);
  const realDelete = r2.delete.bind(r2);
  let failOnce = true;
  r2.delete = async (keys) => {
    if (failOnce && [].concat(keys).some((k) => k.startsWith(`in/${USER}/${pid(1)}/`))) { failOnce = false; throw new Error("made-up store outage"); }
    return realDelete(keys);
  };
  const day1 = await sweep(r2);
  assert.deepEqual([day1.deleted, day1.failed], [1, 1]);
  assert.deepEqual(rowIds(r2, USER), [pid(1)], "the failed project's row stays");
  assert.ok(!has(r2, `ch/${USER}/${pid(1)}/`) && has(r2, `in/${USER}/${pid(1)}/`), "half done: ch/ went, in/ is left");
  const day2 = await sweep(r2, { now: NOW + DAY * 1000 });
  assert.deepEqual([day2.deleted, day2.failed], [1, 0]);
  assert.deepEqual(rowIds(r2, USER), []);
  assert.ok(!has(r2, `in/${USER}/${pid(1)}/`));
  // a run cut short by the budget inside one project's files (many files): the row stays until its files are all gone
  const r4 = new FakeR2();
  await seed(r4, USER, [{ id: pid(3), created: nowS - KEEP - 60 }]);
  for (let i = 0; i < 5000; i++) await r4.put(`ch/${USER}/${pid(3)}/x${String(i).padStart(5, "0")}.enc`, "b");
  const cut = await sweep(r4, { env: { SWEEP_R2_OPS: "10" } });   // 10 calls: 3 pages of 1000 deleted, then out of budget
  assert.deepEqual([cut.deleted, rowIds(r4, USER)], [0, [pid(3)]]);
  assert.equal(r4.keys(`ch/${USER}/${pid(3)}/`).length, 2003, "3,000 of its files went, the row stays for the rest");
  assert.equal(r4.json(SWEEP_STATE).after, "", "this user is not finished: the next run starts with it again");
  for (let k = 0; k < 5 && rowIds(r4, USER).length; k++) await sweep(r4, { env: { SWEEP_R2_OPS: "10" } });
  assert.deepEqual([rowIds(r4, USER), has(r4, `ch/${USER}/${pid(3)}/`)], [[], false]);
});

test("sweep: a list cursor the store no longer takes starts a new pass instead of failing", async () => {
  const r2 = new FakeR2();
  for (let i = 0; i < 5; i++) await seed(r2, uid(i), [{ id: pid(1), created: nowS - KEEP - 5 }]);
  await r2.put(SWEEP_STATE, JSON.stringify({ v: 1, page: "stale-cursor", after: uid(2) }));
  const realList = r2.list.bind(r2);
  r2.list = async (o) => { if (o.cursor === "stale-cursor") throw new Error("made-up: cursor no longer valid"); return realList(o); };
  const out = await sweep(r2);
  assert.deepEqual([out.users, out.deleted, out.pass], [5, 5, 1]);
  // a damaged state file is begun again too
  await r2.put(SWEEP_STATE, "not json");
  assert.equal((await sweep(r2)).pass, 1);
});

test("sweep: a user's list that cannot be read is left as it is, with an alarm line, and the next users are swept", async () => {
  const r2 = new FakeR2();
  for (let i = 0; i < 3; i++) await seed(r2, uid(i), [{ id: pid(1), created: nowS - KEEP - 5 }]);
  const key = `u/${uid(1)}/jobs.json`, whole = await (await r2.get(key)).text(), bad = whole.slice(0, 40);
  await r2.put(key, bad);
  const logs = [], saved = console.error;
  console.error = (...a) => logs.push(a.join(" "));
  let out;
  try { out = await sweep(r2); } finally { console.error = saved; }
  assert.deepEqual([out.users, out.deleted, out.failed, out.pass], [3, 2, 1, 1]);
  assert.deepEqual(logs, [`alarm: stored file unreadable ${key}`]);
  assert.equal(await (await r2.get(key)).text(), bad);
  assert.ok(has(r2, `ch/${uid(1)}/`), "nothing of that user is deleted");
  await r2.put(key, whole);   // mended: its turn at the next run
  assert.deepEqual([(await sweep(r2)).deleted, rowIds(r2, uid(1))], [1, []]);
});

test("sweep: a list that cannot be read any more when its rows should go is not written over: the next run finishes", async () => {
  const r2 = new FakeR2();
  for (let i = 0; i < 2; i++) await seed(r2, uid(i), [{ id: pid(1), created: nowS - KEEP - 5 }, { id: pid(2), created: nowS - DAY }]);
  const key = `u/${uid(0)}/jobs.json`, real = r2.get.bind(r2);
  let n = 0;
  r2.get = async (k, o) => {
    const obj = await real(k, o);
    return k === key && ++n > 1 ? { ...obj, etag: obj.etag, text: async () => "[{\"id\": \"2026" } : obj;   // (its first read is whole)
  };
  const saved = console.error;
  console.error = () => {};
  let out;
  try { out = await sweep(r2); } finally { console.error = saved; r2.get = real; }
  assert.deepEqual([out.users, out.deleted, out.failed, out.pass], [2, 1, 1, 1]);
  assert.deepEqual([rowIds(r2, uid(0)), rowIds(r2, uid(1))], [[pid(1), pid(2)], [pid(2)]]);
  await sweep(r2);
  assert.deepEqual([rowIds(r2, uid(0)), has(r2, `ch/${uid(0)}/${pid(2)}/`)], [[pid(2)], true]);
});

test("sweep: a held project past its keep time is settled first (as the list read does), then deleted; one still at work waits", async () => {
  const w = await makeWorld();
  const a = await startedProject(w);
  await runLastTask(w);   // done, never read again: its row is still held
  const b = await startedProject(w, { user: OTHER });
  const rowsA = w.r2.json(`u/${USER}/jobs.json`);
  assert.ok(rowsA.find((r) => r.id === a.id).held, "the finished project is still held (nobody read it)");
  const jobOf = (user, id) => w.supa.tables.jobs.find((j) => j.user_id === user && j.id === id);
  assert.equal(jobOf(USER, a.id).status, "held");
  w.advance(KEEP + 10);
  await statusWrites(w, b.id, { state: "translating", n_pages: 2, n_done: 1 }, OTHER);   // at work right now
  const L = limitsFrom(w.env);
  const go = () => sweepExpired(w.env, { store: new Store(w.r2), ledger: new Ledger(w.env, w.fetch), now: () => w.now, L });
  const out = await go();
  assert.deepEqual([out.settled, out.deleted, out.waiting], [1, 1, 1]);
  assert.ok(!w.r2.json(`u/${USER}/jobs.json`).some((r) => r.id === a.id), "settled, then its row went");
  assert.ok(!has(w.r2, `ch/${USER}/${a.id}/`), "and its files");
  const ja = jobOf(USER, a.id);
  assert.deepEqual([ja.status, ja.pages_done, ja.free_used + ja.paid_used], ["settled", 2, 2],
    "the ledger's hold is settled from the project's own status (its 2 lettered pages), not taken whole, not left held");
  assert.ok(w.r2.json(`u/${OTHER}/jobs.json`).some((r) => r.id === b.id && r.held), "the one at work: kept, still held");
  assert.ok(has(w.r2, `ch/${OTHER}/${b.id}/`));
  assert.equal(jobOf(OTHER, b.id).status, "held");
  // the next day it has ended (no news for long): settled and deleted then
  w.advance(DAY);
  const out2 = await go();
  assert.deepEqual([out2.settled, out2.deleted, out2.waiting], [1, 1, 0]);
  assert.ok(!has(w.r2, `ch/${OTHER}/${b.id}/`));
  assert.equal(jobOf(OTHER, b.id).status, "settled");
});

test("sweep: at most sweepSettles settles a run; the rest wait for the next run (not deleted unsettled)", async () => {
  const w = await makeWorld({ env: { SWEEP_SETTLES: "1" } });
  const ids = [];
  for (let i = 0; i < 3; i++) { const p = await startedProject(w); await runLastTask(w); ids.push(p.id); w.advance(5); }
  // (a new start settles the user's ended projects on its way: all three rows held again, as after starts never read)
  await w.r2.put(`u/${USER}/jobs.json`, JSON.stringify(w.r2.json(`u/${USER}/jobs.json`).map((r) => ({ ...r, held: true }))));
  w.advance(KEEP + 10);
  const go = () => sweepExpired(w.env, { store: new Store(w.r2), ledger: new Ledger(w.env, w.fetch), now: () => w.now, L: limitsFrom(w.env) });
  const r1 = await go();
  assert.deepEqual([r1.settled, r1.deleted, r1.pass], [1, 1, 0]);
  assert.equal(w.r2.json(`u/${USER}/jobs.json`).filter((r) => r.held).length, 2, "the other two: still held, rows and files kept");
  const r2 = await go(), r3 = await go();
  assert.deepEqual([r2.settled + r3.settled, r2.deleted + r3.deleted], [2, 2]);
  assert.deepEqual(w.r2.json(`u/${USER}/jobs.json`), []);
});

test("sweep: in the daily job, with a log line of counts only (no user, no project id)", async () => {
  const w = await makeWorld();
  const a = await startedProject(w);
  await runLastTask(w);
  await w.call("GET", "/api/projects");   // read: settled, not held any more
  w.advance(KEEP + 1);
  const logs = [];
  const orig = console.error;
  console.error = (...x) => logs.push(x.join(" "));
  let out;
  try { out = await dailyJob(w.env, { fetch: w.fetch, now: () => w.now }); }
  finally { console.error = orig; }
  assert.equal(out.sweep.deleted, 1);
  assert.ok(!has(w.r2, `ch/${USER}/${a.id}/`));
  const line = logs.find((l) => l.startsWith("sweep "));
  assert.match(line, /^sweep users 1 deleted 1 settled 0 waiting 0 failed 0 pass 1 ops \d+$/);
  for (const l of logs) assert.ok(!l.includes(USER) && !l.includes(a.id), `no user / project in "${l}"`);
  // the step runs (and is logged as failed) without stopping the others
  const w2 = await makeWorld();
  w2.r2.list = async () => { throw new Error("made-up store outage"); };
  const logs2 = [];
  console.error = (...x) => logs2.push(x.join(" "));
  let threw = false, out2 = null;
  try { out2 = await dailyJob(w2.env, { fetch: w2.fetch, now: () => w2.now }); } catch (e) { threw = true; }
  finally { console.error = orig; }
  assert.ok(threw && out2 === null, "the run shows as failed");
  assert.ok(logs2.some((l) => /^sweep failed /.test(l)) && logs2.some((l) => /^purge records /.test(l)) && logs2.some((l) => /^paid value /.test(l)),
    logs2.join("\n"));
});
