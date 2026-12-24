// SPDX-License-Identifier: AGPL-3.0-only
// The jobs-at-once limit under concurrent starts and tasks (src/projects.js reserveAtOnce / giveAtOnce). The count of
// the account's running projects was a read before the task, so two starts of different projects sent at the same
// moment both passed it. Now the count and the project's place among the jobs at once are one guarded write of the
// account's list: one of them is sent, the other is answered 429 jobs_at_once and takes nothing (no task of the day, no
// pages or credits held, its place given back). Made-up projects only.
import "../testlib/webcrypto.mjs";
import { test } from "node:test";
import assert from "node:assert/strict";
import { makeWorld, newProject, startedProject, runLastTask, sendTask, sealFor, statusWrites, pics, USER } from "../testlib/world.mjs";
import { BoxGpu } from "../testlib/box_gpu.mjs";

const codes = (rs) => rs.map((r) => (r.status === 200 ? 200 : `${r.status} ${r.data && r.data.code}`)).sort().join(" | ");
const rowsOf = (w) => w.r2.json(`u/${USER}/jobs.json`) || [];
const tasksToday = (w) => (w.r2.json(`u/${USER}/tasks.json`) || { n: 0 }).n;
const heldIds = (w) => w.supa.tables.jobs.filter((j) => j.user_id === USER && j.status === "held").map((j) => j.id).sort();
const noPlaceLeft = (w) => assert.ok(rowsOf(w).every((r) => !("ao" in r)), JSON.stringify(rowsOf(w).map((r) => r.ao)));
const LINE1 = { page: "001", units: [{ id: 1, tr: "made-up" }] };

// the race made certain: `second` runs to its answer while the first request's task is at the GPU service (after the
// first one's count and place, before its row is written), then the first one is sent. -> [first's answer, second's]
async function whileSent(w, first, second) {
  const handle = w.modal.handle.bind(w.modal);
  let during = null;
  w.modal.handle = async (url, init) => {
    w.modal.handle = handle;
    during = await second();
    return handle(url, init);
  };
  const r = await first();
  w.modal.handle = handle;
  return [r, during];
}

async function finished(w) {
  const ch = await startedProject(w);
  await runLastTask(w);
  w.advance(5);
  return ch;
}

test("two starts of different projects at the same moment: one is sent, the other 429 jobs_at_once and takes nothing", async () => {
  for (const order of [0, 1]) {
    const w = await makeWorld();
    const a = await newProject(w);
    const b = await newProject(w);
    const both = order ? [b, a] : [a, b];
    const rs = await Promise.all(both.map((ch) => sendTask(w, ch, "start", {})));
    assert.equal(codes(rs), "200 | 429 jobs_at_once");
    const won = both[rs.findIndex((r) => r.status === 200)];
    const lost = won === a ? b : a;
    const no = rs.find((r) => r.status === 429);
    assert.deepEqual([no.data.running, no.data.max], [1, 1]);
    assert.equal(w.modal.tasks.length, 1, "one task sent");
    assert.equal(w.modal.tasks[0].job, won.id);
    assert.equal(tasksToday(w), 1, "the refused start took no task of the day");
    assert.deepEqual(heldIds(w), [won.id], "only the sent start holds");
    noPlaceLeft(w);   // the sent one's place went with its row, the refused one's was given back
    // the first one ends: the refused project starts
    w.advance(60);
    await statusWrites(w, won.id, { state: "done", n_pages: 2, n_done: 2 });
    assert.equal((await sendTask(w, lost, "start", {})).status, 200);
    assert.equal(w.modal.tasks.length, 2);
  }
});

test("a start that arrives while another project's start is being sent: 429 jobs_at_once", async () => {
  const w = await makeWorld();
  const a = await newProject(w);
  const b = await newProject(w);
  const [ra, rb] = await whileSent(w, () => sendTask(w, a, "start", {}), () => sendTask(w, b, "start", {}));
  assert.equal(ra.status, 200, JSON.stringify(ra.data));
  assert.deepEqual([rb.status, rb.data.code, rb.data.running, rb.data.max], [429, "jobs_at_once", 1, 1]);
  assert.equal(w.modal.tasks.length, 1);
  assert.equal(tasksToday(w), 1);
  assert.deepEqual(heldIds(w), [a.id]);
  noPlaceLeft(w);
});

test("a second start of the same project while the first is being sent: 409 started_already; it takes nothing and leaves the first one's place", async () => {
  for (const env of [undefined, { BOX_BILLING: "1", PRICE_LIST: "2", FREE_CREDITS_PER_MONTH: "3000" }]) {
    const w = await makeWorld(env ? { env } : {});
    const a = await newProject(w);
    const b = await newProject(w);
    // (its place given back by the second start, a start of another project would pass beside it)
    const [ra, during] = await whileSent(w, () => sendTask(w, a, "start", {}), async () => [await sendTask(w, a, "start", {}), await sendTask(w, b, "start", {})]);
    assert.equal(ra.status, 200, JSON.stringify(ra.data));
    assert.equal(codes(during), "409 started_already | 429 jobs_at_once");
    assert.equal(w.modal.tasks.length, 1);
    assert.equal(tasksToday(w), 1);
    assert.deepEqual(heldIds(w), [a.id]);
    noPlaceLeft(w);
  }
});

test("a start whose first status.json cannot be written: its hold, its task of the day and its place go back, it starts again at once", async () => {
  for (const env of [undefined, { BOX_BILLING: "1", PRICE_LIST: "2", FREE_CREDITS_PER_MONTH: "3000" }]) {
    const w = await makeWorld(env ? { env } : {});
    const a = await newProject(w), put = w.r2.put.bind(w.r2);
    w.r2.put = async (k, v, o) => { if (k.endsWith("/status.json")) throw new Error("storage"); return put(k, v, o); };
    const no = await sendTask(w, a, "start", {});
    w.r2.put = put;
    assert.ok(no.status >= 500, String(no.status));
    assert.deepEqual([w.modal.tasks.length, tasksToday(w), heldIds(w)], [0, 0, []]);
    noPlaceLeft(w);
    const r = await sendTask(w, a, "start", {});
    assert.equal(r.status, 200, JSON.stringify(r.data));
    assert.deepEqual([w.modal.tasks.length, tasksToday(w), heldIds(w)], [1, 1, [a.id]]);
  }
});

test("an edit, a start: each arriving while the other project's task is being sent is 429 jobs_at_once", async () => {
  // edit of A while the edit of B is sent (two finished projects: their rows read "done" until the send's row is written)
  let w = await makeWorld();
  const a = await finished(w);
  const b = await finished(w);
  let n0 = w.modal.tasks.length;
  let [r1, r2] = await whileSent(w, () => sendTask(w, b, "edit", LINE1), () => sendTask(w, a, "edit", LINE1));
  assert.deepEqual([r1.status, r2.status, r2.data.code], [200, 429, "jobs_at_once"], JSON.stringify([r1.data, r2.data]));
  assert.equal(w.modal.tasks.length, n0 + 1);
  noPlaceLeft(w);
  // a start while an edit is sent, and an edit while a start is sent
  for (const startFirst of [false, true]) {
    w = await makeWorld();
    const done = await finished(w);
    const fresh = await newProject(w);
    n0 = w.modal.tasks.length;
    const edit = () => sendTask(w, done, "edit", LINE1);
    const start = () => sendTask(w, fresh, "start", {});
    [r1, r2] = startFirst ? await whileSent(w, start, edit) : await whileSent(w, edit, start);
    assert.deepEqual([r1.status, r2.status, r2.data.code], [200, 429, "jobs_at_once"], JSON.stringify([startFirst, r1.data, r2.data]));
    assert.equal(w.modal.tasks.length, n0 + 1);
    noPlaceLeft(w);
  }
});

test("three starts at the same moment with two jobs at once: two are sent, one is refused (running 2)", async () => {
  const w = await makeWorld({ env: { LIMIT_FREE_JOBS_AT_ONCE: "2" } });
  const chs = [await newProject(w), await newProject(w), await newProject(w)];
  const rs = await Promise.all(chs.map((ch) => sendTask(w, ch, "start", {})));
  assert.equal(codes(rs), "200 | 200 | 429 jobs_at_once");
  assert.deepEqual([rs.find((r) => r.status === 429).data.running, rs.find((r) => r.status === 429).data.max], [2, 2]);
  assert.equal(w.modal.tasks.length, 2);
  assert.equal(tasksToday(w), 2);
  assert.equal(heldIds(w).length, 2);
  noPlaceLeft(w);
});

test("edits of two different finished projects at the same moment: one is sent, the other 429 jobs_at_once; its claim and place go back", async () => {
  const w = await makeWorld();
  const a = await finished(w);
  const b = await finished(w);
  const n0 = w.modal.tasks.length;
  const t0 = tasksToday(w);
  const rs = await Promise.all([sendTask(w, a, "edit", LINE1), sendTask(w, b, "edit", LINE1)]);
  assert.equal(codes(rs), "200 | 429 jobs_at_once");
  assert.equal(w.modal.tasks.length, n0 + 1);
  assert.equal(tasksToday(w), t0 + 1, "the refused edit took no task of the day");
  noPlaceLeft(w);
  const lost = rs[0].status === 200 ? b : a;
  await runLastTask(w);
  w.advance(5);
  const again = await sendTask(w, lost, "edit", LINE1);
  assert.equal(again.status, 200, JSON.stringify(again.data));   // not 409 busy (claim back), not 429 (place back)
});

test("a start and an edit of another project at the same moment: one is sent, the other 429 jobs_at_once", async () => {
  for (const order of [0, 1]) {
    const w = await makeWorld();
    const a = await finished(w);
    const b = await newProject(w);
    const n0 = w.modal.tasks.length;
    const calls = [() => sendTask(w, a, "edit", LINE1), () => sendTask(w, b, "start", {})];
    const rs = await Promise.all((order ? calls.reverse() : calls).map((f) => f()));
    assert.equal(codes(rs), "200 | 429 jobs_at_once");
    assert.equal(w.modal.tasks.length, n0 + 1);
    noPlaceLeft(w);
  }
});

test("a start refused after its place (the send refused clearly, the day's tasks used up) gives the place back", async () => {
  const w = await makeWorld({ env: { LIMIT_FREE_TASKS_PER_DAY: "2" } });
  const a = await newProject(w);
  w.modal.fail = true;
  const r = await sendTask(w, a, "start", {});
  assert.equal(r.status, 502, JSON.stringify(r.data));
  w.modal.fail = false;
  noPlaceLeft(w);
  const b = await newProject(w);
  assert.equal((await sendTask(w, b, "start", {})).status, 200, "not 429: the failed start's place went back");
  await runLastTask(w);
  w.advance(5);
  // the day's second task: an edit of b; then a start of c is refused at the day's count, after its place
  assert.equal((await sendTask(w, b, "edit", LINE1)).status, 200);
  await runLastTask(w);
  w.advance(5);
  const c = await newProject(w);
  const t = await sendTask(w, c, "start", {});
  assert.deepEqual([t.status, t.data.code], [429, "too_many_tasks"]);
  noPlaceLeft(w);
});

test("a task refused after its place (the day's tasks used up, the send refused clearly) gives the place back", async () => {
  const w = await makeWorld({ env: { LIMIT_FREE_TASKS_PER_DAY: "2" } });
  const a = await finished(w);   // the start: the day's first task
  w.modal.fail = true;
  const r = await sendTask(w, a, "edit", LINE1);
  assert.equal(r.status, 502, JSON.stringify(r.data));
  w.modal.fail = false;
  noPlaceLeft(w);
  assert.equal((await sendTask(w, a, "edit", LINE1)).status, 200);   // the day's second
  await runLastTask(w);
  w.advance(5);
  const t = await sendTask(w, a, "edit", LINE1);
  assert.deepEqual([t.status, t.data.code], [429, "too_many_tasks"]);
  noPlaceLeft(w);
});

let seq = 71000;
// (credits bought: the paid plan, 2 jobs at once by default; 1 here, so two projects race for one place)
const BOX = { BOX_BILLING: "1", LIMIT_PAID_JOBS_AT_ONCE: "1" };
const buy = (w, n) => w.supa.tables.credits_ledger.push({ id: ++seq, user_id: USER, delta: n, reason: "purchase:polar",
  ref: `polar:ord_${seq}`, lot: `polar:ord_${seq}`, job_id: null, created_at: new Date(w.now).toISOString() });
const PAGES2 = [{ t: 3, s: 0 }, { t: 2, s: 1 }];

test("the box rule: two starts, then two quote confirms of different projects at the same moment: one each, the other 429", async () => {
  const w = await makeWorld({ env: BOX });
  buy(w, 1000);
  const a = await newProject(w, { files: pics(2) });
  const b = await newProject(w, { files: pics(2) });
  const rs = await Promise.all([a, b].map((ch) => sendTask(w, ch, "start", { title: "made-up" })));
  assert.equal(codes(rs), "200 | 429 jobs_at_once");
  noPlaceLeft(w);
  const first = rs[0].status === 200 ? a : b;
  const second = first === a ? b : a;
  // each read to its quote in turn (a project at its quote rests: not busy)
  await new BoxGpu(w, first, PAGES2).run();
  w.advance(5);
  assert.equal((await sendTask(w, second, "start", { title: "made-up" })).status, 200);
  await new BoxGpu(w, second, PAGES2).run();
  w.advance(5);
  const confirm = async (ch) => {
    const q = (await w.call("GET", `/api/projects/${ch.id}`)).data.box.quote;
    assert.ok(q, "a quote is shown");
    return w.call("POST", `/api/projects/${ch.id}/resume`,
      { body: { envelope: await sealFor(w, ch, "continue", { quote: { n: q.n, a: q.a } }), quote: { n: q.n, a: q.a, credits: q.credits } } });
  };
  const n0 = w.modal.tasks.length;
  const [c1, c2] = await whileSent(w, () => confirm(a), () => confirm(b));
  assert.deepEqual([c1.status, c2.status, c2.data.code], [200, 429, "jobs_at_once"], JSON.stringify([c1.data, c2.data]));
  assert.equal(w.modal.tasks.length, n0 + 1);
  noPlaceLeft(w);
});

// two projects of the box rule, each read to its quote (a project at its quote rests: not busy)
async function quoted(w) {
  const a = await newProject(w, { files: pics(2) });
  const b = await newProject(w, { files: pics(2) });
  for (const ch of [a, b]) {
    assert.equal((await sendTask(w, ch, "start", { title: "made-up" })).status, 200);
    await new BoxGpu(w, ch, PAGES2).run();
    w.advance(5);
  }
  return [a, b];
}
async function confirmBox(w, ch) {
  const q = (await w.call("GET", `/api/projects/${ch.id}`)).data.box.quote;
  assert.ok(q, "a quote is shown");
  return w.call("POST", `/api/projects/${ch.id}/resume`,
    { body: { envelope: await sealFor(w, ch, "continue", { quote: { n: q.n, a: q.a } }), quote: { n: q.n, a: q.a, credits: q.credits } } });
}

test("the box rule: a quote confirm that holds credits and is then refused gives its place back (the send refused clearly; the hold refused)", async () => {
  for (const refused of ["send", "hold"]) {
    const w = await makeWorld({ env: BOX });
    buy(w, 1000);
    const [a, b] = await quoted(w);
    let r;
    if (refused === "send") {
      w.modal.fail = true;
      r = await confirmBox(w, a);
      w.modal.fail = false;
      assert.deepEqual([r.status, r.data.code], [502, "translator_refused"], JSON.stringify(r.data));
    } else {
      // the ledger refuses after the Worker's own check (the credits spent meanwhile, e.g. in another tab)
      w.supa._holdCredits = () => ({ ok: false, reason: "short", available: 0 });
      r = await confirmBox(w, a);
      delete w.supa._holdCredits;
      assert.deepEqual([r.status, r.data.code], [402, "not_enough_credits"], JSON.stringify(r.data));
    }
    noPlaceLeft(w);
    assert.ok(!heldIds(w).includes(a.id), "the refused confirm holds nothing");
    // nothing runs: the other project's confirm a minute later is sent (1 job at once)
    w.advance(60);
    const n0 = w.modal.tasks.length;
    const r2 = await confirmBox(w, b);
    assert.equal(r2.status, 200, JSON.stringify([refused, r2.data]));
    assert.equal(w.modal.tasks.length, n0 + 1);
    noPlaceLeft(w);
  }
});

test("a place left by a Worker cut short counts for the task's grace time, then lapses", async () => {
  const w = await makeWorld();
  const a = await newProject(w);
  const at = w.now / 1000;
  await w.r2.put(`u/${USER}/jobs.json`, JSON.stringify(rowsOf(w).map((r) => (r.id === a.id ? { ...r, ao: { at, w: "0123456789abcdef" } } : r))));
  const b = await newProject(w);
  const r = await sendTask(w, b, "start", {});
  assert.deepEqual([r.status, r.data.code, r.data.running], [429, "jobs_at_once", 1]);
  w.advance(35 * 60);   // limits.js taskGraceMinutes
  const c = await newProject(w);
  assert.equal((await sendTask(w, c, "start", {})).status, 200);
});

test("the place is internal: never in the list or a project's view", async () => {
  const w = await makeWorld();
  const a = await newProject(w);
  const at = w.now / 1000;
  await w.r2.put(`u/${USER}/jobs.json`, JSON.stringify(rowsOf(w).map((r) => (r.id === a.id ? { ...r, ao: { at, w: "0123456789abcdef" } } : r))));
  const list = await w.call("GET", "/api/projects");
  assert.equal(list.status, 200);
  assert.ok(!JSON.stringify(list.data).includes("0123456789abcdef"));
  const one = await w.call("GET", `/api/projects/${a.id}`);
  assert.ok(!JSON.stringify(one.data).includes("0123456789abcdef"));
});
