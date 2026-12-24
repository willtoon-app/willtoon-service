// SPDX-License-Identifier: AGPL-3.0-only
// A task's time and the GPU job's status time (the light run: B2, N4). The Worker reads a project as "not
// written since its last task" while status.json's `updated` is not after the row's `task_at` (projects.js busy): the
// project then reads queued / starting and refuses every task until the grace time (35 min) ends. Two things made a fast
// run (a page action on a warm container, under a second) strand its project that way:
//  - the job stamped `updated` in whole seconds (pipeline.py): a run ending in the second its task was sent in read as
//    not started. It now stamps milliseconds (tests/test_deploy_status_time.py);
//  - the Worker stamped the row again after the send with the time then, which a run that ended during the send came
//    before. The rows after the claim now keep the claim's time (taskOf claim.at; the claim comes before the send).
// And N4: a claim whose write was stored while the Worker saw an error is given back (the claim's word is known before
// the write). The fake job stamps milliseconds, as pipeline.py does now. Made-up projects only.
import "../testlib/webcrypto.mjs";
import { test } from "node:test";
import assert from "node:assert/strict";
import { makeWorld, newProject, startedProject, runLastTask, sendTask, sealFor, pics, USER } from "../testlib/world.mjs";
import { BoxGpu } from "../testlib/box_gpu.mjs";

const ROUTE = { continue: "resume", edit: "edit", redo: "redo" };
const post = (w, ch, action, envelope, clear = {}) =>
  w.call("POST", `/api/projects/${ch.id}/${ROUTE[action]}`, { body: { envelope, ...clear } });
const ON = { LIGHT_RUN: "1" };
const HIDE2 = { page: "002", page_action: "hide" };
const SHOW2 = { page: "002", page_action: "show" };
const LINE1 = { page: "001", units: [{ id: 1, tr: "made-up" }] };
const detail = async (w, ch) => (await w.call("GET", `/api/projects/${ch.id}`)).data;
const ROWS = `u/${USER}/jobs.json`;

async function finished(w, n = 3) {
  const ch = await startedProject(w, { files: pics(n) });
  await runLastTask(w);
  w.advance(5);
  return ch;
}

/** The world's clock at the next whole second + ms (the task's time X.200 s, case C). */
const atNextSecond = (w, ms) => { w.now = w.now - (w.now % 1000) + 1000 + ms; };

/** The next send is answered only after the job has run the task and the clock has moved on: a warm container that
 * ends the task before the Worker has the send's answer and writes its row. run(task) runs the job. */
function runDuringSend(w, run, beforeMs = 300, afterMs = 400) {
  const handle = w.modal.handle.bind(w.modal);
  w.modal.handle = async (url, init) => {
    w.modal.handle = handle;
    const resp = await handle(url, init);   // the task is taken
    w.now += beforeMs;
    await run(w.modal.tasks.at(-1));
    w.now += afterMs;
    return resp;
  };
}

test("B2, case C: a page action whose run ends 0.5 s after its task, in the same whole second: done at once, the next task goes", async () => {
  const w = await makeWorld({ env: ON });
  const ch = await finished(w);
  atNextSecond(w, 200);
  const r = await post(w, ch, "edit", await sealFor(w, ch, "edit", HIDE2), { light: 1 });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  w.now += 500;
  await w.pipe.run(w.modal.tasks.at(-1));   // its status stamped X.700 (milliseconds, as pipeline.py does now)
  const d = await detail(w, ch);
  assert.deepEqual([d.state, d.note_code || ""], ["done", ""]);
  const n = await post(w, ch, "edit", await sealFor(w, ch, "edit", SHOW2), { light: 1 });
  assert.equal(n.status, 200, JSON.stringify(n.data));
});

test("B2: the same run's status stamped in whole seconds (as pipeline.py did before) reads not started: the job's time must be as fine as the task's", async () => {
  // (the busy rule is not loosened in the Worker for it: counting a status of the same whole second as written after
  // the task would let a second task through right after a first one's claim, whenever that claim fell in the second a
  // run before it ended in: the race of B1 again)
  const w = await makeWorld({ env: ON });
  const ch = await finished(w);
  atNextSecond(w, 200);
  assert.equal((await post(w, ch, "edit", await sealFor(w, ch, "edit", HIDE2), { light: 1 })).status, 200);
  w.now += 500;
  await w.pipe.run(w.modal.tasks.at(-1));
  const key = `ch/${USER}/${ch.id}/status.json`;
  const st = JSON.parse(await (await w.r2.get(key)).text());
  await w.r2.put(key, JSON.stringify({ ...st, updated: Math.floor(st.updated) }));
  const d = await detail(w, ch);
  assert.deepEqual([d.state, d.note_code], ["queued", "starting"]);
  const b = await post(w, ch, "edit", await sealFor(w, ch, "edit", SHOW2), { light: 1 });
  assert.deepEqual([b.status, b.data.code], [409, "busy"]);
});

test("B2, page rule: a run that ends while its task's send is still being answered: the row after the send keeps the task's time, the project reads done", async () => {
  const w = await makeWorld({ env: ON });
  const ch = await finished(w);
  runDuringSend(w, (t) => w.pipe.run(t));
  const r = await post(w, ch, "edit", await sealFor(w, ch, "edit", HIDE2), { light: 1 });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  assert.equal((await detail(w, ch)).state, "done");
  const n = await post(w, ch, "edit", await sealFor(w, ch, "edit", SHOW2), { light: 1 });
  assert.equal(n.status, 200, JSON.stringify(n.data));
  await runLastTask(w);
  w.advance(5);
  // an unmarked line edit (the GPU class) the same way
  runDuringSend(w, (t) => w.pipe.run(t));
  const e = await post(w, ch, "edit", await sealFor(w, ch, "edit", LINE1));
  assert.equal(e.status, 200, JSON.stringify(e.data));
  assert.equal((await detail(w, ch)).state, "done");
  const n2 = await post(w, ch, "edit", await sealFor(w, ch, "edit", HIDE2), { light: 1 });
  assert.equal(n2.status, 200, JSON.stringify(n2.data));
});

// pricing v2, a lettered box project (as claim.test.mjs)
const V2 = { BOX_BILLING: "1", PRICE_LIST: "2", FREE_CREDITS_PER_MONTH: "3000", ...ON };
const PAGES3 = [{ t: 8, s: 1 }, { t: 5, s: 0 }, { t: 0, s: 2 }];
const job = (w, id) => w.supa.tables.jobs.find((j) => j.id === id);
const held = (w, id) => (job(w, id) ? job(w, id).free_held + job(w, id).paid_held : 0);
const FIX = { p: 1, b: 2, credits: 40 + 3 + 4 };
const FIXED = { ...LINE1, fix_ok: { p: 1, b: 2 } };

async function lettered(w) {
  const ch = await newProject(w, { files: pics(PAGES3.length), options: { src: "ja", dst: "ko" } });
  assert.equal((await sendTask(w, ch, "start", { title: "made-up" })).status, 200);
  const gpu = new BoxGpu(w, ch, PAGES3);
  await gpu.run();
  const q = (await detail(w, ch)).box.quote;
  const c = await w.call("POST", `/api/projects/${ch.id}/resume`,
    { body: { envelope: await sealFor(w, ch, "continue", { quote_ok: { n: q.n, a: q.a } }), quote: { n: q.n, a: q.a, credits: q.credits } } });
  assert.equal(c.status, 200, JSON.stringify(c.data));
  await gpu.run();
  assert.equal((await detail(w, ch)).state, "done");
  w.advance(5);
  return { ch, gpu };
}

test("B2, box rule: a marked hide and a paid fix whose runs end during their sends: done at once, the fix's hold settled, the next task goes", async () => {
  const w = await makeWorld({ env: V2 });
  const { ch, gpu } = await lettered(w);
  runDuringSend(w, (t) => gpu.run(t, { edit: (pages) => pages }));
  const h = await post(w, ch, "edit", await sealFor(w, ch, "edit", HIDE2), { light: 1 });
  assert.equal(h.status, 200, JSON.stringify(h.data));
  assert.equal((await detail(w, ch)).state, "done");
  w.advance(5);
  runDuringSend(w, (t) => gpu.run(t, { edit: (pages) => pages }));   // (its row is written held before the send: holdIt)
  const f = await post(w, ch, "edit", await sealFor(w, ch, "edit", FIXED), { fix: FIX });
  assert.equal(f.status, 200, JSON.stringify(f.data));
  assert.equal((await detail(w, ch)).state, "done");
  assert.equal(held(w, ch.id), 0, "the fix's hold is settled at the first read (not held for the grace time)");
  const n = await post(w, ch, "edit", await sealFor(w, ch, "edit", SHOW2), { light: 1 });
  assert.equal(n.status, 200, JSON.stringify(n.data));
});

test("N4: a claim whose write is stored while the Worker sees an error is given back: nothing sent, the next task is not busy", async () => {
  const w = await makeWorld({ env: ON });
  const ch = await finished(w);
  const n0 = w.modal.tasks.length;
  const put = w.r2.put.bind(w.r2);
  let cut = true;
  w.r2.put = async (key, value, opts) => {
    const r = await put(key, value, opts);
    if (cut && r && key === ROWS && String(value).includes('"claim"')) {   // stored; its answer does not arrive
      cut = false;
      throw new Error("the store's answer did not arrive");
    }
    return r;
  };
  const r = await post(w, ch, "edit", await sealFor(w, ch, "edit", HIDE2), { light: 1 });
  assert.equal(cut, false, "the claim's write was stored");
  assert.ok(r.status >= 500, JSON.stringify([r.status, r.data]));
  assert.equal(w.modal.tasks.length, n0, "nothing sent");
  assert.equal((await detail(w, ch)).state, "done");
  const ok = await post(w, ch, "edit", await sealFor(w, ch, "edit", HIDE2), { light: 1 });
  assert.equal(ok.status, 200, "not busy: the claim went back");
});

test("N4: a task that loses the race, or is refused before its claim, writes the list no more than before (no empty give-back)", async () => {
  const count = async (fn) => {
    const w = await makeWorld({ env: ON });
    const ch = await finished(w);
    await detail(w, ch);   // (the row takes the finished run's state at its first read: a write of its own, not counted)
    const put = w.r2.put.bind(w.r2);
    let n = 0;
    w.r2.put = async (key, value, opts) => {
      const r = await put(key, value, opts);
      if (key === ROWS && r) n++;
      return r;
    };
    await fn(w, ch);
    return n;
  };
  const one = await count(async (w, ch) => {
    assert.equal((await post(w, ch, "edit", await sealFor(w, ch, "edit", HIDE2), { light: 1 })).status, 200);
  });
  const race = await count(async (w, ch) => {
    const es = [await sealFor(w, ch, "edit", HIDE2), await sealFor(w, ch, "edit", SHOW2)];
    const rs = await Promise.all(es.map((e) => post(w, ch, "edit", e, { light: 1 })));
    assert.deepEqual(rs.map((r) => r.status).sort(), [200, 409]);
  });
  assert.equal(race, one, `the list's writes: one task ${one}, a race of two ${race}`);
  const refused = await count(async (w, ch) => {   // a bad envelope: refused in takeEnvelope, before the claim is stored
    const r = await post(w, ch, "edit", { v: 1, kid: "x", iv: "x", ct: "x" }, { light: 1 });
    assert.equal(r.status >= 400 && r.status < 500, true, JSON.stringify(r.data));
  });
  assert.equal(refused, 0);
});

// ⏳ Now's clock (`since`): the whole time the project was at work, the wait for the person's answer left out
const listed = async (w, ch) => (await w.call("GET", "/api/projects")).data.jobs.find((j) => j.id === ch.id);
const sinceNow = async (w, ch) => {
  const [d, l] = [await detail(w, ch), await listed(w, ch)];
  assert.equal(d.since, l.since, "the project and its list row say the same");
  assert.ok(!("task_at" in l) && !("task_at" in d), "the task's own time stays in the Worker");
  return d.since;
};
const round = (x) => Math.round(x * 1000) / 1000;

test("the clock's start: from the start's task; after the price it goes on where it stopped; a later task begins its own", async () => {
  const w = await makeWorld({ env: V2 });
  const ch = await newProject(w, { files: pics(PAGES3.length), options: { src: "ja", dst: "ko" } });
  assert.equal(await sinceNow(w, ch), 0, "nothing began");
  const t0 = w.now / 1000;
  assert.equal((await sendTask(w, ch, "start", { title: "made-up" })).status, 200);
  const gpu = new BoxGpu(w, ch, PAGES3);
  assert.equal(round(await sinceNow(w, ch)), round(t0));
  w.advance(70);
  await gpu.run();   // (read: it rests at its price)
  const rest = await detail(w, ch), worked = rest.updated - t0;
  assert.deepEqual([rest.state, rest.note_code, round(rest.since)], ["awaiting", "quote", round(t0)]);
  assert.ok(worked >= 70);
  w.advance(600);   // the person looks at the price
  const confirm = async () => {
    const q = (await detail(w, ch)).box.quote;
    return w.call("POST", `/api/projects/${ch.id}/resume`,
      { body: { envelope: await sealFor(w, ch, "continue", { quote_ok: { n: q.n, a: q.a } }), quote: { n: q.n, a: q.a, credits: q.credits } } });
  };
  // a confirm that could not be sent changes nothing: neither the claim's give-back nor the row's
  w.modal.fail = true;
  assert.ok((await confirm()).status >= 500);
  w.modal.fail = false;
  assert.equal(round(await sinceNow(w, ch)), round(t0));
  const t1 = w.now / 1000;
  assert.equal((await confirm()).status, 200);
  assert.equal(round(await sinceNow(w, ch)), round(t1 - worked), "the clock shows the time worked before, the ten minutes left out");
  w.advance(35);
  await gpu.run();
  const d = await detail(w, ch);
  assert.deepEqual([d.state, round(d.since)], ["done", round(t1 - worked)]);
  assert.equal(round(d.updated - d.since), round(worked + d.updated - t1), "reading and lettering together");
  w.advance(300);
  const t2 = w.now / 1000;
  assert.equal((await post(w, ch, "edit", await sealFor(w, ch, "edit", FIXED), { fix: FIX })).status, 200);
  assert.equal(round(await sinceNow(w, ch)), round(t2), "a change of a finished project: from its own start");
});

test("the clock's start: a page hidden at the price leaves the time worked as it is; a row without `since` reads its task's time", async () => {
  const w = await makeWorld({ env: V2 });
  const ch = await newProject(w, { files: pics(PAGES3.length), options: { src: "ja", dst: "ko" } });
  const t0 = w.now / 1000;
  assert.equal((await sendTask(w, ch, "start", { title: "made-up" })).status, 200);
  const gpu = new BoxGpu(w, ch, PAGES3);
  w.advance(50);
  await gpu.run();
  const worked = (await detail(w, ch)).updated - t0;
  w.advance(100);
  const t1 = w.now / 1000;
  assert.equal((await post(w, ch, "edit", await sealFor(w, ch, "edit", HIDE2), { light: 1 })).status, 200);
  assert.equal(round(await sinceNow(w, ch)), round(t1 - worked));
  await gpu.run(undefined, { edit: (pages) => { pages[1].hidden = true; } });
  assert.equal((await detail(w, ch)).state, "awaiting");
  const rows = w.r2.json(ROWS), at = rows.find((r) => r.id === ch.id).task_at;   // (a row of the release before)
  await w.r2.put(ROWS, JSON.stringify(rows.map((r) => (r.id === ch.id ? { ...r, since: undefined } : r))));
  assert.equal(round(await sinceNow(w, ch)), round(at));
});
