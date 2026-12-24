// SPDX-License-Identifier: AGPL-3.0-only
// ⏳ GPU capacity (GPU max_containers 5): a task the GPU job has not taken yet (no write since its claim) reads
// queued + starting, and from gpuWaitSeconds (30) on queued + gpu_wait: the page says "Waiting for a free GPU"
// (web/cloud.js cloudStateWord). No place in line: Modal tells none. Never for a 🪶 light task (the row's light_task,
// written with the claim, given back with it). The GPU job's first write ends the wait; the grace time (35 min) still
// ends a task never taken (not_picked_up). Made-up projects only.
import "../testlib/webcrypto.mjs";
import { test } from "node:test";
import assert from "node:assert/strict";
import { makeWorld, startedProject, runLastTask, sealFor, statusWrites, USER } from "../testlib/world.mjs";
import { limitsFrom } from "../src/limits.js";

const ROUTE = { continue: "resume", edit: "edit", redo: "redo" };
const post = (w, ch, action, envelope, clear = {}) =>
  w.call("POST", `/api/projects/${ch.id}/${ROUTE[action]}`, { body: { envelope, ...clear } });
const ON = { LIGHT_RUN: "1" };
const HIDE2 = { page: "002", page_action: "hide" };
const LINE1 = { page: "001", units: [{ id: 1, tr: "made-up" }] };
const row = (w, id) => w.r2.json(`u/${USER}/jobs.json`).find((r) => r.id === id);
const detail = async (w, ch) => (await w.call("GET", `/api/projects/${ch.id}`)).data;
const listed = async (w, ch) => (await w.call("GET", "/api/projects")).data.jobs.find((j) => j.id === ch.id);
const said = (d) => `${d.state}/${d.note_code}/${d.error_code}`;

async function finished(w, n = 3) {
  const ch = await startedProject(w, { files: Array.from({ length: n }, (_, i) => ({
    name: `${String(i + 1).padStart(3, "0")}.png`, bytes: new TextEncoder().encode(`made-up picture ${i + 1}`) })) });
  await runLastTask(w);
  w.advance(5);
  return ch;
}

test("the limit: 30 s, a fixed number (no setting); the GPU job's own MAX_WAIT and the grace time stay longer", () => {
  const L = limitsFrom({});
  assert.equal(L.gpuWaitSeconds, 30);
  assert.ok(L.gpuWaitSeconds < L.taskGraceMinutes * 60);
  assert.equal(limitsFrom({ GPU_WAIT_SECONDS: "1" }).gpuWaitSeconds, 30);
});

test("a start no GPU has taken: starting, from 30 s on gpu_wait (detail and list row alike, no place in line); the job's first write ends it", async () => {
  const w = await makeWorld();
  const ch = await startedProject(w);
  assert.equal(said(await detail(w, ch)), "queued/starting/");
  w.advance(29);
  assert.equal(said(await detail(w, ch)), "queued/starting/", "29 s: a cold start still takes that long now and then");
  w.advance(1);
  const d = await detail(w, ch);
  assert.equal(said(d), "queued/gpu_wait/");
  const l = await listed(w, ch);
  assert.equal(`${l.state}/${l.note_code}`, "queued/gpu_wait", "the list row carries it (the page's list and Now box)");
  for (const k of ["light_task", "position", "ahead", "queue_position"]) {
    assert.ok(!(k in d) && !(k in l), `no ${k} in what the page gets`);
  }
  w.advance(3 * 60);
  assert.equal(said(await detail(w, ch)), "queued/gpu_wait/", "it still waits, minutes on");
  await runLastTask(w);   // a container takes it: its writes say what it does
  const after = await detail(w, ch);
  assert.notEqual(after.note_code, "gpu_wait");
  assert.equal(said(after), "done//");
});

test("a status the GPU job wrote while it runs is never a GPU wait, however old the task is", async () => {
  const w = await makeWorld();
  const ch = await startedProject(w);
  w.advance(2);
  await statusWrites(w, ch.id, { state: "downloading", note_code: "opening", n_pages: 2 });
  w.advance(5 * 60);
  assert.equal(said(await detail(w, ch)), "downloading/opening/");
});

test("never taken: gpu_wait until the grace time (35 min), then failed not_picked_up as before", async () => {
  const w = await makeWorld();
  const ch = await startedProject(w);
  w.advance(34 * 60);
  assert.equal(said(await detail(w, ch)), "queued/gpu_wait/");
  w.advance(2 * 60);
  assert.equal(said(await detail(w, ch)), "failed//not_picked_up");
});

test("an edit of a finished project: starting, then gpu_wait; the row's light_task is 0 for a GPU task", async () => {
  const w = await makeWorld();
  const ch = await finished(w);
  const r = await post(w, ch, "edit", await sealFor(w, ch, "edit", LINE1));
  assert.equal(r.status, 200, JSON.stringify(r.data));
  assert.equal(row(w, ch.id).light_task, 0);
  assert.equal(said(await detail(w, ch)), "queued/starting/");
  w.advance(30);
  assert.equal(said(await detail(w, ch)), "queued/gpu_wait/");
});

test("🪶 a light task (no card) that no container took yet: never 'Waiting for a free GPU'; the next GPU task is again", async () => {
  const w = await makeWorld({ env: ON });
  const ch = await finished(w);
  const r = await post(w, ch, "edit", await sealFor(w, ch, "edit", HIDE2), { light: 1 });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  assert.equal(w.modal.tasks.at(-1).light, 1);
  assert.equal(row(w, ch.id).light_task, 1, "the claim marks the row");
  w.advance(5 * 60);
  assert.equal(said(await detail(w, ch)), "queued/starting/", "a light task waits for no GPU");
  await runLastTask(w);
  w.advance(5);
  const r2 = await post(w, ch, "edit", await sealFor(w, ch, "edit", LINE1));
  assert.equal(r2.status, 200, JSON.stringify(r2.data));
  assert.equal(row(w, ch.id).light_task, 0, "the next claim marks it again");
  w.advance(30);
  assert.equal(said(await detail(w, ch)), "queued/gpu_wait/");
});

test("a claim given back (the start endpoint refused the task clearly): the row's light_task is what it was", async () => {
  const w = await makeWorld({ env: ON });
  const ch = await finished(w);
  const r = await post(w, ch, "edit", await sealFor(w, ch, "edit", HIDE2), { light: 1 });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  await runLastTask(w);
  w.advance(5);
  const before = row(w, ch.id);
  assert.equal(before.light_task, 1);
  w.modal.fail = true;   // a clear refusal (500): nothing was spawned, the claim goes back
  const r2 = await post(w, ch, "edit", await sealFor(w, ch, "edit", LINE1));
  assert.equal(r2.status, 502, JSON.stringify(r2.data));
  const after = row(w, ch.id);
  assert.equal(after.light_task, 1, "given back with the claim");
  assert.equal(after.task_at, before.task_at);
  assert.equal(after.claim, before.claim);
  w.modal.fail = false;
  w.advance(60);
  assert.notEqual((await detail(w, ch)).note_code, "gpu_wait", "nothing waits: the project rests as it was");
});

test("rows from before the mark (no light_task): read as GPU tasks", async () => {
  const w = await makeWorld();
  const ch = await startedProject(w);
  const rows = w.r2.json(`u/${USER}/jobs.json`).map((r) => { const { light_task: _l, ...rest } = r; return rest; });
  await w.r2.put(`u/${USER}/jobs.json`, JSON.stringify(rows));
  w.advance(31);
  assert.equal(said(await detail(w, ch)), "queued/gpu_wait/");
});
