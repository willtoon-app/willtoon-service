// SPDX-License-Identifier: AGPL-3.0-only
// Found in a run through the sandbox's real hosted flow: the GPU job's live progress wrote job.json's
// state at the start of a confirm's run, while job.json still said the rest the project was in ("awaiting", no note once
// the quote is confirmed; "done" for a fix or a further run of a finished project). The Worker read it as a rest, settled
// the confirm's hold with nothing lettered yet, and every box the task lettered after it was written off: work done,
// nothing billed. Since the fix the GPU job marks every write of a task that has not ended `open: 1` (and never names a
// resting state there: deploy/pipeline.py write_status running); the Worker never settles on such a write, the page keeps
// polling, and the mark never reaches the page. The GPU job is the small model of testlib/box_gpu.mjs. Made-up projects.
import "../testlib/webcrypto.mjs";
import { test } from "node:test";
import assert from "node:assert/strict";
import { makeWorld, newProject, sendTask, sealFor, pics, USER } from "../testlib/world.mjs";
import { BoxGpu } from "../testlib/box_gpu.mjs";

const ON = { BOX_BILLING: "1" };
const PAGES = [{ t: 4, s: 0 }, { t: 3, s: 1 }];   // 8 boxes, 1 of them a sign
const BOXES = 8;   // lettered: the 8 (list 2: a sign is 1 box, not 2); the prices are what differ
let seq = 53000;
// list 2's setup makes the first job dearer than the 100 free credits of a new account: bought credits pay the rest
const buy = (w, n) => w.supa.tables.credits_ledger.push({ id: ++seq, user_id: USER, delta: n, reason: "purchase:polar",
  ref: `polar:ord_${seq}`, lot: `polar:ord_${seq}`, job_id: null, created_at: new Date(w.now).toISOString() });
const job = (w, id) => w.supa.tables.jobs.find((j) => j.id === id);
const held = (w, id) => (job(w, id) ? job(w, id).free_held + job(w, id).paid_held : 0);
const used = (w, id) => (job(w, id) ? job(w, id).free_used + job(w, id).paid_used : 0);
const moves = (w, id) => w.supa.tables.credits_ledger.filter((l) => l.job_id === id).map((l) => [l.ref.split(":")[0], l.delta, l.free || 0]);
const check = (w) => w.supa._billingCheck({ p_free_per_month: 100, p_since: "2026-11-01T00:00:00.000Z", p_keep_days: 14, p_read: 3, p_box: 2 });
const detail = async (w, ch) => (await w.call("GET", `/api/projects/${ch.id}`)).data;
const listed = async (w, ch) => (await w.call("GET", "/api/projects")).data.jobs.find((j) => j.id === ch.id);
/** A live-progress write in the middle of a run: status.json only (the model's own state, job.json's, stays as it is). */
async function live(gpu, state, codes = {}, extra = {}) {
  const kept = [gpu.state, gpu.codes];
  await gpu.write(state, codes, extra);
  [gpu.state, gpu.codes] = kept;
}

/** A project of plain pictures, started and read by its GPU model: it rests at its quote; the quote confirmed. */
async function confirmed(w) {
  buy(w, 100);
  const ch = await newProject(w, { files: pics(PAGES.length), options: { src: "ja", dst: "ko" } });
  assert.ok(ch.id, JSON.stringify(ch.create && ch.create.data));
  const s = await sendTask(w, ch, "start", { title: "made-up" });
  assert.equal(s.status, 200, JSON.stringify(s.data));
  const gpu = new BoxGpu(w, ch, PAGES);
  await gpu.run(w.modal.tasks.at(-1));
  const d = await detail(w, ch);
  assert.deepEqual([d.state, d.note_code], ["awaiting", "quote"]);
  const read = used(w, ch.id);
  const q = d.box.quote;
  const ok = await w.call("POST", `/api/projects/${ch.id}/resume`, { body: { quote: { n: q.n, a: q.a, credits: q.credits },
    envelope: await sealFor(w, ch, "continue", { quote: { n: q.n, a: q.a } }) } });
  assert.equal(ok.status, 200, JSON.stringify(ok.data));
  return { ch, gpu, read, q, task: w.modal.tasks.at(-1) };
}

test("an open write that names a rest (the early flush) is not one: the hold stays, the page polls on, the end bills every box", async () => {
  const w = await makeWorld({ env: ON });
  const { ch, gpu, read, q, task } = await confirmed(w);
  assert.deepEqual([job(w, ch.id).status, held(w, ch.id)], ["held", q.credits]);
  // the live progress right after the continue opened: job.json's old rest, written with the mark
  for (const [state, codes] of [["awaiting", {}], ["awaiting", { note_code: "quote" }], ["done", {}], ["stopped", {}], ["failed", { error_code: "internal" }]]) {
    await live(gpu, state, codes, { open: 1 });
    const d = await detail(w, ch);
    assert.deepEqual([d.state, d.note_code, d.error_code, "open" in d, d.box.quote], ["queued", "starting", "", false, null], state);
    assert.deepEqual([job(w, ch.id).status, held(w, ch.id), used(w, ch.id)], ["held", q.credits, read], state);
    assert.equal((await listed(w, ch)).state, "queued", state);
    // at work for the Worker too: a second confirm is refused busy
    const again = await w.call("POST", `/api/projects/${ch.id}/resume`, { body: { quote: { n: q.n, a: q.a, credits: q.credits },
      envelope: await sealFor(w, ch, "continue", { quote: { n: q.n, a: q.a } }) } });
    assert.deepEqual([again.status, again.data.code], [409, "busy"], state);
  }
  // an open write at an active state passes as it is (without the mark)
  await live(gpu, "lettering", {}, { open: 1, progress: { step: 1, of: 2 } });
  let d = await detail(w, ch);
  assert.deepEqual([d.state, "open" in d, job(w, ch.id).status], ["lettering", false, "held"]);
  // the task's end (no mark): settled, every confirmed box billed
  await gpu.run(task);
  d = await detail(w, ch);
  assert.deepEqual([d.state, d.n_done, d.box.boxes, d.box.credits], ["done", 2, BOXES, read + q.credits]);
  assert.deepEqual([job(w, ch.id).status, held(w, ch.id), used(w, ch.id), job(w, ch.id).boxes], ["settled", 0, read + q.credits, BOXES]);
  assert.equal(check(w).ok, true, JSON.stringify(check(w)));
});

test("the finding as it was: an unmarked resting write mid-run (an older pipeline) settles the hold, and the boxes lettered after it are never billed", async () => {
  const w = await makeWorld({ env: ON });
  const { ch, gpu, read, q, task } = await confirmed(w);
  await live(gpu, "awaiting", {});   // job.json's old rest, as the live progress wrote it before the fix
  let d = await detail(w, ch);
  assert.deepEqual([d.state, job(w, ch.id).status, held(w, ch.id), used(w, ch.id)], ["awaiting", "settled", 0, read]);
  await gpu.run(task);
  d = await detail(w, ch);
  // lettered, shown as done with its boxes, and nothing more billed: what the sandbox run saw (box.credits 89, rule 99)
  assert.deepEqual([d.state, d.box.boxes, d.box.credits, used(w, ch.id)], ["done", BOXES, read, read]);
  // the hold took the 14 free credits left after the start (100 - 86) and 2 bought; the release gives both back
  assert.deepEqual(moves(w, ch.id).slice(-2), [["hold", -2, -14], ["release", 2, 14]]);
});

test("a container that died after an open write: no news, failed, its hold settled from what it counted (never a rest)", async () => {
  const w = await makeWorld({ env: ON });
  const { ch, gpu, read, q } = await confirmed(w);
  await live(gpu, "done", {}, { open: 1 });
  assert.equal((await detail(w, ch)).state, "queued");
  w.advance(31 * 60);   // activeMinutes 30: nobody wrote since
  const d = await detail(w, ch);
  assert.deepEqual([d.state, d.error_code], ["failed", "no_news"]);
  assert.deepEqual([job(w, ch.id).status, held(w, ch.id)], ["settled", 0]);
  assert.ok(used(w, ch.id) >= read && used(w, ch.id) <= read + q.credits, String(used(w, ch.id)));
  assert.equal(check(w).ok, true, JSON.stringify(check(w)));
});

/** The first confirm waits for its card past the grace time (35 min); the person confirms again. -> the second one's task */
async function confirmedAgain(w, ch) {
  w.advance(36 * 60);
  const d = await detail(w, ch);
  assert.deepEqual([d.state, d.note_code, job(w, ch.id).status, held(w, ch.id)], ["awaiting", "quote", "settled", 0]);
  const q = d.box.quote;
  const ok = await w.call("POST", `/api/projects/${ch.id}/resume`, { body: { quote: { n: q.n, a: q.a, credits: q.credits },
    envelope: await sealFor(w, ch, "continue", { quote: { n: q.n, a: q.a } }) } });
  assert.equal(ok.status, 200, JSON.stringify(ok.data));
  assert.equal(held(w, ch.id), q.credits);
  w.advance(60);
  return w.modal.tasks.at(-1);
}

test("a task that comes to its card after the grace time writes nothing: its credits are back by themselves, the new confirm's are taken", async () => {
  const w = await makeWorld({ env: ON });
  const { ch, gpu, read, q } = await confirmed(w);
  const task = await confirmedAgain(w, ch);
  await gpu.run(task);   // (the first one came before it and left the store alone: tests/test_deploy_task_mark.py)
  const d = await detail(w, ch);
  assert.deepEqual([d.state, d.box.boxes, job(w, ch.id).status, held(w, ch.id), used(w, ch.id)], ["done", BOXES, "settled", 0, read + q.credits]);
  assert.equal(check(w).ok, true, JSON.stringify(check(w)));
});

test("the finding as it was: the late task wrote its refusal, the new confirm's credits went back, its boxes were never billed", async () => {
  const w = await makeWorld({ env: ON });
  const { ch, gpu, read } = await confirmed(w);
  const task = await confirmedAgain(w, ch);
  await live(gpu, "failed", { error_code: "queue_timeout" });   // (as the GPU job wrote it before the fix)
  await detail(w, ch);
  assert.deepEqual([job(w, ch.id).status, held(w, ch.id)], ["settled", 0]);
  await gpu.run(task);
  const d = await detail(w, ch);
  assert.deepEqual([d.state, d.box.boxes, used(w, ch.id)], ["done", BOXES, read]);
});

test("whose write a status is (`task`, the GPU job's own mark) stays in the store: the page never gets it", async () => {
  const w = await makeWorld({ env: ON });
  const { ch, gpu } = await confirmed(w);
  await live(gpu, "lettering", {}, { open: 1, task: { m: "a".repeat(24), at: 5 } });
  const d = await detail(w, ch);
  assert.deepEqual([d.state, "task" in d, JSON.stringify(d).includes("a".repeat(24))], ["lettering", false, false]);
});

test("cleanStatus passes the mark only as 1; the Worker's own first status.json has none", async () => {
  const { cleanStatus } = await import("../src/projects.js");
  assert.equal(cleanStatus({ state: "done", open: 1 }).open, 1);
  for (const v of [true, "1", 2, 0, null, undefined, {}]) assert.equal("open" in cleanStatus({ state: "done", open: v }), false, String(v));
  void USER;
});
