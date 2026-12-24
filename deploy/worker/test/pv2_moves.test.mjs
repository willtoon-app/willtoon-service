// SPDX-License-Identifier: AGPL-3.0-only
// Pricing v2, ↶ / ↷ sent without a fix (`move: 1`, src/projects.js moveOf; CONTRACT §5.2; web/cloud.js cloudMove): a
// free move letters nothing. 🪶 With the light run switched on (LIGHT_RUN), every free move goes with the Worker's own
// light mark (the processor-only class; the page's mark beside it is refused), in every state one is sent in: every
// page lettered and the last run done, failed or stopped, or the project waiting (a project not finished takes none:
// 409 not_finished). There it is not one of the day's tasks (u/<user>/tasks.json, tasksPerDay) but one of the day's
// moves (u/<user>/moves.json, movesPerDay; 429 too_many_tasks with moves 1 above it). Switched off (the rollback
// switch): every move unmarked, to the GPU class, and one of the day's tasks (a card start stays under the task cap),
// still free. The mark is refused (400 bad_task_kind, nothing taken or sent) beside anything that holds or asks
// something, on another route, or with another value; on a project of another price list it is dropped unread (the
// task counted as before). A send that fails gives the move (or the task) back. An account under the refund block gets
// no move either (403 refund_block, as every task: projects.js blockedGate). The GPU job is the model of
// testlib/box_gpu.mjs. Made-up projects only.
import "../testlib/webcrypto.mjs";
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { makeWorld, newProject, sendTask, sealFor, pics, statusWrites, taskMark, USER } from "../testlib/world.mjs";
import { BoxGpu } from "../testlib/box_gpu.mjs";
import { limitsFrom } from "../src/limits.js";

const V2 = { BOX_BILLING: "1", PRICE_LIST: "2", FREE_CREDITS_PER_MONTH: "3000" };
const job = (w, id) => w.supa.tables.jobs.find((j) => j.id === id);
const rowOf = (w, id) => w.r2.json(`u/${USER}/jobs.json`).find((r) => r.id === id);   // the claim row (light_task)
const held = (w, id) => (job(w, id) ? job(w, id).free_held + job(w, id).paid_held : 0);
const detail = async (w, ch) => (await w.call("GET", `/api/projects/${ch.id}`)).data;
const tasksN = (w) => (w.r2.json(`u/${USER}/tasks.json`) || { n: 0 }).n;
const movesN = (w) => (w.r2.json(`u/${USER}/moves.json`) || { n: 0 }).n;
const PAGES = [{ t: 2, s: 0 }, { t: 2, s: 0 }];
const UNDO = { page: "001", history: "undo" };
const REDO = { page: "001", history: "redo" };

async function lettered(w) {
  const ch = await newProject(w, { files: pics(PAGES.length), options: { src: "ja", dst: "ko" } });
  assert.ok(ch.id, JSON.stringify(ch.create && ch.create.data));
  assert.equal((await sendTask(w, ch, "start", { title: "made-up" })).status, 200);
  const gpu = new BoxGpu(w, ch, PAGES);
  await gpu.run();
  const q = (await detail(w, ch)).box.quote;
  if (q) {
    const r = await w.call("POST", `/api/projects/${ch.id}/resume`,
      { body: { envelope: await sealFor(w, ch, "continue", { quote_ok: { n: q.n, a: q.a } }), quote: { n: q.n, a: q.a, credits: q.credits } } });
    assert.equal(r.status, 200, JSON.stringify(r.data));
    await gpu.run();
  }
  assert.equal((await detail(w, ch)).state, "done");
  return { ch, gpu };
}
/** An edit with these sealed fields and these clear keys beside its envelope. */
async function post(w, ch, fields, clear = {}, action = "edit") {
  const envelope = await sealFor(w, ch, action, fields);
  return w.call("POST", `/api/projects/${ch.id}/${action}`, { body: { envelope, ...clear } });
}

test("the moves' cap: 300 free / 3000 paid a day by default and in wrangler.toml", () => {
  const toml = readFileSync(new URL("../wrangler.toml", import.meta.url), "utf8");
  assert.match(toml, /^LIMIT_FREE_MOVES_PER_DAY = "300"$/m);
  assert.match(toml, /^LIMIT_PAID_MOVES_PER_DAY = "3000"$/m);
  const l = limitsFrom({});
  assert.deepEqual([l.free.movesPerDay, l.paid.movesPerDay], [300, 3000]);
  assert.equal(limitsFrom({ LIMIT_FREE_MOVES_PER_DAY: "7" }).free.movesPerDay, 7);
});

test("a free ↶ / ↷ (move: 1, the light run on) is one of the day's moves, not one of its tasks; above the moves' cap: 429 with moves 1", async () => {
  const w = await makeWorld({ env: { ...V2, LIGHT_RUN: "1", LIMIT_FREE_TASKS_PER_DAY: "3", LIMIT_FREE_MOVES_PER_DAY: "2" } });
  const { ch, gpu } = await lettered(w);
  const t0 = tasksN(w);
  for (const [i, fields] of [UNDO, REDO].entries()) {
    const r = await post(w, ch, fields, { move: 1 });
    assert.equal(r.status, 200, JSON.stringify(r.data));
    const t = w.modal.tasks.at(-1);
    assert.deepEqual([t.move, "fix" in t, held(w, ch.id), "tasks_left_today" in r.data], [1, false, 0, false]);
    assert.deepEqual([tasksN(w), movesN(w)], [t0, i + 1], "a move counted apart from the day's tasks");
    await gpu.run(t);
  }
  const n = w.modal.tasks.length;
  const r = await post(w, ch, UNDO, { move: 1 });
  assert.deepEqual([r.status, r.data.code, r.data.moves, r.data.max, r.data.used], [429, "too_many_tasks", 1, 2, 2]);
  assert.ok(r.data.retry_after > 0);
  assert.deepEqual([w.modal.tasks.length, tasksN(w), movesN(w)], [n, t0, 2], "nothing sent, nothing counted");
  // the same ↶ without the mark: one of the day's tasks, as before
  const r2 = await post(w, ch, UNDO);
  assert.equal(r2.status, 200, JSON.stringify(r2.data));
  assert.deepEqual([w.modal.tasks.at(-1).move, tasksN(w), movesN(w)], [undefined, t0 + 1, 2]);
});

test("the mark beside anything that holds or asks something, on another route or with another value: 400, nothing taken", async () => {
  const w = await makeWorld({ env: V2 });
  const { ch } = await lettered(w);
  const n = w.modal.tasks.length;
  const t0 = tasksN(w);
  const fix = { p: 1, b: 2, credits: 40 + 3 + 4 };
  for (const [fields, clear, action] of [
    [UNDO, { move: 2 }], [UNDO, { move: "1" }], [UNDO, { move: true }], [UNDO, { move: 0 }],
    [{ ...UNDO, fix_ok: { p: 1, b: 2 } }, { move: 1, fix }],
    [UNDO, { move: 1, light: 1 }],
    [UNDO, { move: 1, extra: { n: 1, credits: 5 } }],
    [{ page: "001", what: "translate" }, { move: 1 }, "redo"],
  ]) {
    const r = await post(w, ch, fields, clear, action);
    assert.deepEqual([r.status, r.data.code], [400, "bad_task_kind"], JSON.stringify(clear));
  }
  assert.deepEqual([w.modal.tasks.length, tasksN(w), movesN(w), held(w, ch.id)], [n, t0, 0, 0]);
});

test("🪶 a free move goes with the Worker's own light mark (the switch on), its claim row light_task 1; switched off or on price list v 1: unmarked, one of the day's tasks", async () => {
  const w = await makeWorld({ env: { ...V2, LIGHT_RUN: "1" } });
  const { ch, gpu } = await lettered(w);
  for (const fields of [UNDO, REDO]) {
    const r = await post(w, ch, fields, { move: 1 });
    assert.equal(r.status, 200, JSON.stringify(r.data));
    const t = w.modal.tasks.at(-1);
    assert.deepEqual([t.move, t.light, "fix" in t, rowOf(w, ch.id).light_task], [1, 1, false, 1]);
    await gpu.run(t);
  }
  // the same ↶ without the move mark (one of the day's tasks): no light mark from the Worker
  const r0 = await post(w, ch, UNDO);
  assert.equal(r0.status, 200, JSON.stringify(r0.data));
  assert.deepEqual([w.modal.tasks.at(-1).move, w.modal.tasks.at(-1).light], [undefined, undefined]);
  for (const [env, state] of [[V2, "done"], [{ ...V2, LIGHT_RUN: "0" }, "done"], [{ ...V2, LIGHT_RUN: "0" }, "failed"],
    [{ ...V2, LIGHT_RUN: "1", PRICE_LIST: "1" }, "done"]]) {
    const w2 = await makeWorld({ env });
    const { ch: ch2 } = await lettered(w2);
    if (state !== "done") await ended(w2, ch2, state, PAGES.length);
    const t0 = tasksN(w2);
    const r = await post(w2, ch2, UNDO, { move: 1 });
    assert.equal(r.status, 200, JSON.stringify(r.data));
    // on the GPU class a move is one of the day's tasks (its card start under the task cap), free all the same
    assert.deepEqual([w2.modal.tasks.at(-1).light, rowOf(w2, ch2.id).light_task || 0, tasksN(w2), movesN(w2), held(w2, ch2.id),
      typeof r.data.tasks_left_today], [undefined, 0, t0 + 1, 0, 0, "number"], JSON.stringify(env));
  }
  // the day's tasks used up: an unmarked move is refused as a task (429 too_many_tasks, no moves mark), nothing sent
  const w3 = await makeWorld({ env: { ...V2, LIGHT_RUN: "0", LIMIT_FREE_TASKS_PER_DAY: "4" } });
  const { ch: ch3, gpu: gpu3 } = await lettered(w3);
  const used = tasksN(w3);
  for (let i = used; i < 4; i++) {
    const r = await post(w3, ch3, i % 2 ? REDO : UNDO, { move: 1 });
    assert.equal(r.status, 200, JSON.stringify(r.data));
    await gpu3.run(w3.modal.tasks.at(-1));
  }
  const n3 = w3.modal.tasks.length;
  const r3 = await post(w3, ch3, UNDO, { move: 1 });
  assert.deepEqual([r3.status, r3.data.code, r3.data.moves, w3.modal.tasks.length, movesN(w3)], [429, "too_many_tasks", undefined, n3, 0]);
});

/** The project as a run that ended `state` with `done` of its pages lettered leaves it (status.json). */
async function ended(w, ch, state, done) {
  const { updated, rev, ...was } = w.r2.json(`ch/${USER}/${ch.id}/status.json`) || {};   // (the rest as the job wrote it)
  w.advance(5);
  await statusWrites(w, ch.id, { ...was, state, n_pages: PAGES.length, n_done: done, error_code: state === "failed" ? "fault" : "",
    rev: (rev || 1) + 1, ...taskMark(w, ch.id) });
  w.advance(5);
}

test("🪶 a free move in every state it is sent in (every page lettered: failed, stopped; or the project waiting, pages still to letter) goes with the light mark too - never to the GPU class; a project not finished takes no move at all", async () => {
  for (const [state, done] of [["failed", PAGES.length], ["stopped", PAGES.length], ["awaiting", PAGES.length], ["awaiting", 1]]) {
    const w = await makeWorld({ env: { ...V2, LIGHT_RUN: "1" } });
    const { ch } = await lettered(w);
    await ended(w, ch, state, done);
    const t0 = tasksN(w);
    for (const [i, fields] of [UNDO, REDO].entries()) {
      const r = await post(w, ch, fields, { move: 1 });
      assert.equal(r.status, 200, `${state} ${done}: ${JSON.stringify(r.data)}`);
      const t = w.modal.tasks.at(-1);
      assert.deepEqual([t.move, t.light, "fix" in t, rowOf(w, ch.id).light_task, movesN(w), tasksN(w), held(w, ch.id)],
        [1, 1, false, 1, i + 1, t0, 0], `${state} ${done}`);
      await ended(w, ch, state, done);   // (the job's end, as the project was: the next move is sent in the same state)
    }
  }
  // its last run failed before every page was lettered: not finished - no move is sent, none counted
  const w = await makeWorld({ env: { ...V2, LIGHT_RUN: "1" } });
  const { ch } = await lettered(w);
  await ended(w, ch, "failed", 1);
  const n = w.modal.tasks.length;
  const r = await post(w, ch, UNDO, { move: 1 });
  assert.deepEqual([r.status, r.data.code, w.modal.tasks.length, movesN(w)], [409, "not_finished", n, 0]);
});

const PAGES3 = [{ t: 8, s: 1 }, { t: 5, s: 0 }, { t: 0, s: 2 }];
/** The page's own way to a project that waits for its quote with lettered pages (box_flow's hide at the quote, on
 * price list v2): page 001 hidden at the quote, the quote confirmed and the rest lettered, page 001 shown again. */
async function quoteAgain(w) {
  const ch = await newProject(w, { files: pics(3), options: { src: "ja", dst: "ko" } });
  assert.equal((await sendTask(w, ch, "start", { title: "made-up" })).status, 200);
  const gpu = new BoxGpu(w, ch, PAGES3);
  await gpu.run();
  assert.equal((await sendTask(w, ch, "edit", { page: "001", page_action: "hide" })).status, 200);
  await gpu.run(undefined, { edit: (pages) => { pages[0].hidden = true; } });
  const q = (await detail(w, ch)).box.quote;
  const c = await w.call("POST", `/api/projects/${ch.id}/resume`,
    { body: { envelope: await sealFor(w, ch, "continue", { quote: { n: q.n, a: q.a } }), quote: { n: q.n, a: q.a, credits: q.credits } } });
  assert.equal(c.status, 200, JSON.stringify(c.data));
  await gpu.run();
  assert.equal((await sendTask(w, ch, "edit", { page: "001", page_action: "show" })).status, 200);
  await gpu.run(undefined, { edit: (pages) => { pages[0].hidden = false; } });
  const d = await detail(w, ch);
  assert.deepEqual([d.state, d.note_code, d.n_done, d.n_pages, !!d.box.quote], ["awaiting", "quote", 2, 3, true]);
  return { ch, gpu, quote: d.box.quote };
}

test("🪶 a project waiting for its quote again (a page hidden at the quote, the rest lettered, the page shown): its free moves go to the light class, the day's moves; switched off, to the GPU class as the day's tasks", async () => {
  for (const [sw, light, perMove] of [["1", 1, [0, 1]], ["0", undefined, [1, 0]]]) {
    const w = await makeWorld({ env: { ...V2, LIGHT_RUN: sw } });
    const { ch, gpu, quote } = await quoteAgain(w);
    const [t0, m0] = [tasksN(w), movesN(w)];
    for (let i = 0; i < 6; i++) {
      const r = await post(w, ch, { page: "002", history: i % 2 ? "redo" : "undo" }, { move: 1 });
      assert.equal(r.status, 200, `${sw}: ${JSON.stringify(r.data)}`);
      const t = w.modal.tasks.at(-1);
      assert.deepEqual([t.move, t.light, "fix" in t, rowOf(w, ch.id).light_task || 0, held(w, ch.id)], [1, light, false, light || 0, 0], `${sw} ${i}`);
      await gpu.run(undefined, { edit: () => {} });   // (a move: the stand-in leaves the pages as they are)
    }
    assert.deepEqual([tasksN(w) - t0, movesN(w) - m0], [6 * perMove[0], 6 * perMove[1]], `LIGHT_RUN ${sw}`);
    const d = await detail(w, ch);
    assert.deepEqual([d.state, d.note_code, d.n_done, d.box.quote], ["awaiting", "quote", 2, quote], "the quote as it was");
  }
});

test("an account blocked after two refunds of used credits: its free ↶ / ↷ is refused 403 refund_block too, nothing counted or sent", async () => {
  const w = await makeWorld({ env: { ...V2, LIGHT_RUN: "1" } });
  const { ch } = await lettered(w);
  const me = w.supa.tables.profiles.find((p) => p.id === USER);
  const until = new Date(w.now + 30 * 86400e3).toISOString();
  me.refund_block_until = until;
  const [n, t0, m0] = [w.modal.tasks.length, tasksN(w), movesN(w)];
  for (const fields of [UNDO, REDO]) {
    const r = await post(w, ch, fields, { move: 1 });
    assert.deepEqual([r.status, r.data.code, r.data.until], [403, "refund_block", until], JSON.stringify(r.data));
  }
  assert.deepEqual([w.modal.tasks.length, tasksN(w), movesN(w), held(w, ch.id)], [n, t0, m0, 0], "nothing sent, counted or held");
  me.refund_block_until = null;   // (the block over: the same ↶ goes, a move)
  const r = await post(w, ch, UNDO, { move: 1 });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  assert.deepEqual([w.modal.tasks.at(-1).move, tasksN(w), movesN(w)], [1, t0, m0 + 1]);
});

test("a project of price list v 1: the mark dropped unread, the ↶ one of the day's tasks as before", async () => {
  const w = await makeWorld({ env: { ...V2, PRICE_LIST: "1" } });
  const { ch, gpu } = await lettered(w);
  const t0 = tasksN(w);
  const r = await post(w, ch, UNDO, { move: 1 });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  const t = w.modal.tasks.at(-1);
  assert.deepEqual([t.bx, "move" in t, tasksN(w), movesN(w)], [1, false, t0 + 1, 0]);
  await gpu.run(t);
});

test("a free move whose send fails: the move given back (switched off: the task), nothing held", async () => {
  for (const [sw, after] of [["1", [0, 1]], ["0", [1, 0]]]) {
    const w = await makeWorld({ env: { ...V2, LIGHT_RUN: sw } });
    const { ch } = await lettered(w);
    const t0 = tasksN(w);
    w.modal.fail = true;
    const saved = console.error;
    console.error = () => {};
    let r;
    try {
      r = await post(w, ch, UNDO, { move: 1 });
    } finally {
      console.error = saved;
      w.modal.fail = false;
    }
    assert.equal(r.status, 502);
    assert.deepEqual([tasksN(w), movesN(w), held(w, ch.id)], [t0, 0, 0], `LIGHT_RUN ${sw}`);
    const again = await post(w, ch, UNDO, { move: 1 });
    assert.equal(again.status, 200, JSON.stringify(again.data));
    assert.deepEqual([tasksN(w), movesN(w)], [t0 + after[0], after[1]], `LIGHT_RUN ${sw}`);
  }
});
