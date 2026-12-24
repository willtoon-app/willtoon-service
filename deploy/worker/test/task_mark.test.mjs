// SPDX-License-Identifier: AGPL-3.0-only
// The mark of a task (src/projects.js otherTask): every status.json names the task that wrote it (`task.m`, the first 24
// letters of its envelope's hash), and the row keeps the mark of its present task. An earlier task that comes to its end
// after a new one was sent (it waited for a card too long, or Modal started it again after an interrupt) wrote "failed"
// over the project: the Worker gave the new task's credits back while that one lettered everything, unpaid. Without a
// mark on either side (an older row, an older GPU job) the times alone say it, as before. Made-up projects, no network;
// the GPU job is testlib/box_gpu.mjs, which writes the mark as the real one does.
import "../testlib/webcrypto.mjs";
import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { makeWorld, newProject, sendTask, sealFor, statusWrites, pics, USER } from "../testlib/world.mjs";
import { BoxGpu } from "../testlib/box_gpu.mjs";

const ON = { BOX_BILLING: "1" };
const PAGES = [{ t: 4, s: 0 }, { t: 3, s: 1 }];
const MIN = 60;
let seq = 71000;
const job = (w, id) => w.supa.tables.jobs.find((j) => j.id === id);
const held = (w, id) => (job(w, id) ? job(w, id).free_held + job(w, id).paid_held : 0);
const used = (w, id) => (job(w, id) ? job(w, id).free_used + job(w, id).paid_used : 0);
const detail = async (w, ch) => (await w.call("GET", `/api/projects/${ch.id}`)).data;
const listed = async (w, ch) => (await w.call("GET", "/api/projects")).data.jobs.find((j) => j.id === ch.id);
const row = (w, id) => w.r2.json(`u/${USER}/jobs.json`).find((r) => r.id === id);
const setRow = async (w, id, f) => w.r2.put(`u/${USER}/jobs.json`, JSON.stringify(w.r2.json(`u/${USER}/jobs.json`).map((r) => (r.id === id ? f(r) : r))));
const statusNow = (w, ch) => ({ ...w.r2.json(`ch/${USER}/${ch.id}/status.json`) });
const markOf = (task) => createHash("sha256").update(Buffer.from(task.envelope.ct, "base64url")).digest("hex").slice(0, 24);
const last = (w) => w.modal.tasks.at(-1);
const says = (d) => [d.state, d.note_code, d.error_code];
const settles = (w, id) => w.supa.tables.credits_ledger.filter((l) => l.job_id === id && !/^hold/.test(l.ref)).length;
const books = (w) => w.supa._billingCheck({ p_free_per_month: 100, p_since: "2026-11-01T00:00:00.000Z", p_keep_days: 14, p_read: 3, p_box: 2 });
const quiet = async (fn) => { const saved = console.error; console.error = () => {}; try { return await fn(); } finally { console.error = saved; } };
const confirm = async (w, ch, q) => w.call("POST", `/api/projects/${ch.id}/resume`, { body: { quote: { n: q.n, a: q.a, credits: q.credits },
  envelope: await sealFor(w, ch, "continue", { quote: { n: q.n, a: q.a } }) } });
/** The word of task `t` that comes late: over whatever the store has, its own mark, a newer time. */
const lateWord = (w, ch, t, s = {}) => statusWrites(w, ch.id, { ...statusNow(w, ch), state: "failed", note_code: "", error_code: "queue_timeout",
  updated: w.now / 1000, task: { m: markOf(t), at: 1 }, ...s });

async function atQuote(env = {}) {
  const w = await makeWorld({ env: { ...ON, ...env } });
  w.supa.tables.credits_ledger.push({ id: ++seq, user_id: USER, delta: 300, reason: "purchase:polar", ref: `polar:ord_${seq}`, lot: `polar:ord_${seq}`,
    job_id: null, created_at: new Date(w.now).toISOString() });
  const ch = await newProject(w, { files: pics(PAGES.length), options: { src: "ja", dst: "ko" } });
  assert.equal((await sendTask(w, ch, "start", { title: "made-up" })).status, 200);
  const gpu = new BoxGpu(w, ch, PAGES);
  await gpu.run(last(w));
  const d = await detail(w, ch);
  assert.deepEqual(says(d), ["awaiting", "quote", ""]);
  return { w, ch, gpu, q: d.box.quote, read: used(w, ch.id) };
}
async function lettered(env) {
  const a = await atQuote(env);
  assert.equal((await confirm(a.w, a.ch, a.q)).status, 200);
  await a.gpu.run(last(a.w));
  assert.equal((await detail(a.w, a.ch)).state, "done");
  return a;
}

test("the row keeps its present task's mark and the page never sees one, the row's or the status's", async () => {
  const { w, ch, q } = await atQuote();
  const m1 = row(w, ch.id).mark;
  assert.deepEqual([m1.m, m1.at], [markOf(last(w)), row(w, ch.id).task_at]);
  assert.equal(statusNow(w, ch).task.m, m1.m);   // (the model of the GPU job writes it)
  assert.equal((await confirm(w, ch, q)).status, 200);
  const m2 = row(w, ch.id).mark;
  assert.deepEqual([m2.m === m1.m, m2.m, m2.at], [false, markOf(last(w)), row(w, ch.id).task_at]);
  for (const d of [await detail(w, ch), await listed(w, ch)]) assert.deepEqual(["mark" in d, "task" in d, JSON.stringify(d).includes(m1.m), JSON.stringify(d).includes(m2.m)], [false, false, false, false]);
});

test("a refused late task after a new ▶ Continue: the credits stay taken, the project busy, the new task settles once", async () => {
  const { w, ch, gpu, q, read } = await atQuote({ LIMIT_PAID_JOBS_AT_ONCE: "1" });
  assert.equal((await confirm(w, ch, q)).status, 200);
  const late = last(w);   // it waits for a card
  w.advance(36 * MIN);
  let d = await detail(w, ch);
  assert.deepEqual([says(d), held(w, ch.id), used(w, ch.id)], [["awaiting", "quote", ""], 0, read]);
  assert.equal((await confirm(w, ch, q)).status, 200);
  const now = last(w);
  const n = settles(w, ch.id);
  w.advance(5);
  await lateWord(w, ch, late);
  for (const wait of [0, 40, 20 * MIN]) {
    w.advance(wait);
    d = await detail(w, ch);
    assert.deepEqual([d.state, d.note_code, d.error_code, held(w, ch.id), used(w, ch.id)], ["queued", wait || "gpu_wait" === d.note_code ? "gpu_wait" : "starting", "", q.credits, read]);
    assert.equal((await listed(w, ch)).state, "queued");
  }
  assert.equal((await confirm(w, ch, q)).data.code, "busy");
  const other = await newProject(w, { files: pics(1), options: { src: "ja", dst: "ko" } });
  assert.equal((await sendTask(w, other, "start", { title: "made-up" })).data.code, "jobs_at_once", "it counts as running");
  // the late one marked open, or in the middle of its work: busy all the same
  await lateWord(w, ch, late, { state: "lettering", error_code: "", open: 1 });
  assert.equal((await confirm(w, ch, q)).data.code, "busy");
  assert.equal(held(w, ch.id), q.credits);
  await gpu.run(now);
  d = await detail(w, ch);
  assert.deepEqual([d.state, held(w, ch.id), used(w, ch.id), settles(w, ch.id)], ["done", 0, read + q.credits, n + 1]);
  await detail(w, ch);
  assert.equal(settles(w, ch.id), n + 1);
  // ... and after its end a late word is read as before: no 35 minutes at work, no credit moves
  w.advance(5);
  await lateWord(w, ch, late);
  d = await quiet(() => detail(w, ch));
  assert.deepEqual([d.state, d.error_code, used(w, ch.id), settles(w, ch.id)], ["failed", "queue_timeout", read + q.credits, n + 1]);
  assert.notEqual((await quiet(() => sendTask(w, ch, "continue"))).data.code, "busy");
  assert.equal(books(w).ok, true, JSON.stringify(books(w)));
});

test("the new task never writes either: at rest after its own 35 minutes, the credits back once; an open status of another task is no rest", async () => {
  for (const [say, end] of [[{}, ["failed", "", "queue_timeout"]], [{ state: "done", error_code: "", open: 1 }, ["failed", "", "not_picked_up"]]]) {
    const { w, ch, q, read } = await atQuote();
    const first = last(w);
    assert.equal((await confirm(w, ch, q)).status, 200);
    w.advance(5);
    await lateWord(w, ch, first, say);
    w.advance(34 * MIN);
    assert.deepEqual([(await detail(w, ch)).state, held(w, ch.id)], ["queued", q.credits]);
    w.advance(2 * MIN);
    for (let i = 0; i < 2; i++) assert.deepEqual([says(await detail(w, ch)), held(w, ch.id), used(w, ch.id)], [end, 0, read]);
    assert.equal(books(w).ok, true, JSON.stringify(books(w)));
  }
});

test("a task that failed, ▶ Continue at once, then Modal starts the first one again: its second 'failed' ends nothing", async () => {
  const { w, ch, gpu, q, read } = await atQuote();
  assert.equal((await confirm(w, ch, q)).status, 200);
  const first = last(w);
  await gpu.run(first, { failAfter: 1 });
  let d = await detail(w, ch);
  assert.equal(d.state, "failed");
  const charged = used(w, ch.id);
  assert.equal((await sendTask(w, ch, "continue")).status, 200);
  const now = last(w), hold = held(w, ch.id);
  assert.ok(hold > 0);
  w.advance(10);
  await lateWord(w, ch, first, { error_code: "fault" });
  d = await detail(w, ch);
  assert.deepEqual([d.state, held(w, ch.id), used(w, ch.id)], ["queued", hold, charged]);
  await gpu.run(now);
  d = await detail(w, ch);
  assert.deepEqual([d.state, held(w, ch.id)], ["done", 0]);
  assert.ok(used(w, ch.id) >= read + q.credits, String(used(w, ch.id)));
  assert.equal(books(w).ok, true, JSON.stringify(books(w)));
});

test("a task that never wrote a word: after 35 minutes its credits are back once and the page is told, whatever the project was", async () => {
  // a start: the Worker's own first status.json has no mark
  const w0 = await makeWorld({ env: ON });
  const c0 = await newProject(w0, { files: pics(2), options: { src: "ja", dst: "ko" } });
  assert.equal((await sendTask(w0, c0, "start", { title: "made-up" })).status, 200);
  assert.ok(held(w0, c0.id) > 0);
  w0.advance(36 * MIN);
  assert.deepEqual([says(await detail(w0, c0)), held(w0, c0.id), used(w0, c0.id)], [["failed", "", "not_picked_up"], 0, 0]);
  // ▶ Continue of a failed project
  const a = await atQuote();
  assert.equal((await confirm(a.w, a.ch, a.q)).status, 200);
  await a.gpu.run(last(a.w), { failAfter: 1 });
  assert.deepEqual(says(await detail(a.w, a.ch)), ["failed", "", "fault"]);
  const charged = used(a.w, a.ch.id);
  assert.equal((await sendTask(a.w, a.ch, "continue")).status, 200);
  assert.ok(held(a.w, a.ch.id) > 0);
  a.w.advance(34 * MIN);
  assert.deepEqual(says(await detail(a.w, a.ch)), ["queued", "gpu_wait", ""]);
  a.w.advance(2 * MIN);
  for (let i = 0; i < 2; i++) assert.deepEqual([says(await detail(a.w, a.ch)), held(a.w, a.ch.id), used(a.w, a.ch.id)], [["failed", "", "not_picked_up"], 0, charged]);
  assert.deepEqual([(await listed(a.w, a.ch)).error_code, books(a.w).ok], ["not_picked_up", true]);
  assert.equal((await sendTask(a.w, a.ch, "continue")).status, 200);   // and it goes on
  await a.gpu.run(last(a.w));
  assert.deepEqual(says(await detail(a.w, a.ch)), ["done", "", ""]);
  // a quote's confirm: the quote again
  const q = await atQuote();
  assert.equal((await confirm(q.w, q.ch, q.q)).status, 200);
  q.w.advance(36 * MIN);
  assert.deepEqual([says(await detail(q.w, q.ch)), held(q.w, q.ch.id)], [["awaiting", "quote", ""], 0]);
  // an edit and a redo of a finished project: finished as it was, the words of one that did not go through
  for (const [action, fields, note] of [["edit", { page: 0, units: [] }, "edit_failed"], ["redo", { pages: [0], what: "translate" }, "redo_failed"]]) {
    const e = await lettered();
    const before = used(e.w, e.ch.id);
    const r = await e.w.call("POST", `/api/projects/${e.ch.id}/${action}`, { body: { envelope: await sealFor(e.w, e.ch, action, fields) } });
    assert.equal(r.status, 200, JSON.stringify(r.data));
    e.w.advance(36 * MIN);
    assert.deepEqual([says(await detail(e.w, e.ch)), held(e.w, e.ch.id), used(e.w, e.ch.id)], [["done", note, "not_picked_up"], 0, before], action);
    // the next one that runs clears the words
    assert.equal((await e.w.call("POST", `/api/projects/${e.ch.id}/${action}`, { body: { envelope: await sealFor(e.w, e.ch, action, fields) } })).status, 200);
    await e.gpu.run(last(e.w));
    assert.deepEqual(says(await detail(e.w, e.ch)), ["done", "", ""]);
  }
});

test("a task given back (not sent, or the ledger's no): the row has the mark it had, the project rests as it did", async () => {
  const { w, ch, gpu, q } = await atQuote();
  const was = row(w, ch.id);
  w.modal.fail = true;   // a clear no
  assert.equal((await quiet(() => confirm(w, ch, q))).status, 502);
  w.modal.fail = false;
  assert.deepEqual([row(w, ch.id).mark, row(w, ch.id).task_at], [was.mark, was.task_at]);
  assert.deepEqual([says(await detail(w, ch)), held(w, ch.id)], [["awaiting", "quote", ""], 0]);
  w.supa.failRpc = (t) => t === "rpc/hold_credits";
  await quiet(() => confirm(w, ch, q));
  w.supa.failRpc = null;
  // (that answer was no clear no: the claim stands until the grace time is over)
  w.advance(36 * MIN);
  assert.deepEqual([says(await detail(w, ch)), held(w, ch.id)], [["awaiting", "quote", ""], 0]);
  // a claim with no hold: an edit whose send fails
  assert.equal((await confirm(w, ch, q)).status, 200);
  await gpu.run(last(w));
  await detail(w, ch);
  const rest = row(w, ch.id);
  w.modal.fail = true;
  const r = await quiet(async () => w.call("POST", `/api/projects/${ch.id}/edit`, { body: { envelope: await sealFor(w, ch, "edit", { page: 0, units: [] }) } }));
  w.modal.fail = false;
  assert.equal(r.status, 502);
  assert.deepEqual([row(w, ch.id).mark, row(w, ch.id).task_at, says(await detail(w, ch))], [rest.mark, rest.task_at, ["done", "", ""]]);
});

test("no mark on one side, or one of another task_at: the times alone, as before", async () => {
  const strip = { row: (r) => ({ ...r, mark: undefined }), "another time": (r) => ({ ...r, mark: { ...r.mark, at: r.mark.at - 5 } }), status: null };
  for (const [what, f] of Object.entries(strip)) {
    const { w, ch, q, read } = await atQuote();
    assert.equal((await confirm(w, ch, q)).status, 200);
    const t = last(w);
    if (f) await setRow(w, ch.id, f);
    assert.deepEqual([(await detail(w, ch)).state, held(w, ch.id)], ["queued", q.credits], what);
    w.advance(5);
    await lateWord(w, ch, { envelope: { ct: "AAAA" } }, f ? {} : { task: undefined });
    assert.deepEqual([says(await detail(w, ch)), held(w, ch.id), used(w, ch.id)], [["failed", "", "queue_timeout"], 0, read], what);
    assert.ok(t);
  }
  // odd marks in a status are no marks
  for (const task of [null, 7, [], {}, { m: 5, at: 1 }, { m: "x".repeat(24), at: 1 }, { m: "A".repeat(24), at: 1 }, { m: "a".repeat(25), at: 1 }, { m: "a".repeat(64), at: 1 }, "a".repeat(24),
    { m: "a".repeat(24) }, { m: "a".repeat(24), at: "1" }, { m: "a".repeat(24), at: 0 }, { m: "a".repeat(24), at: 1.5 }]) {
    const { w, ch, q } = await atQuote();
    assert.equal((await confirm(w, ch, q)).status, 200);
    w.advance(5);
    await lateWord(w, ch, last(w), { task });
    assert.equal((await detail(w, ch)).state, "failed", JSON.stringify(task));
  }
});

test("the present task's own words are never taken for another's: a mark made in another way, an undo that ends within the second", async () => {
  const other = (t) => createHash("sha256").update(JSON.stringify(t.envelope)).digest("hex").slice(0, 24);   // (the same form, not the Worker's)
  // ▶ Continue: at work, then done: its hold is settled at once, once
  const { w, ch, gpu, q, read } = await atQuote();
  w.advance(0.7);
  assert.equal((await confirm(w, ch, q)).status, 200);
  const t = last(w), own = { task: { m: other(t), at: Math.floor(w.now / 1000) } };
  assert.notEqual(own.task.m, row(w, ch.id).mark.m);
  const n = settles(w, ch.id);
  w.advance(0.2);
  await statusWrites(w, ch.id, { ...statusNow(w, ch), state: "lettering", updated: w.now / 1000, ...own });
  assert.deepEqual([(await detail(w, ch)).state, held(w, ch.id)], ["lettering", q.credits]);
  await gpu.run(t);
  await statusWrites(w, ch.id, { ...statusNow(w, ch), ...own });
  w.advance(0.1);
  assert.deepEqual([says(await detail(w, ch)), held(w, ch.id), used(w, ch.id), settles(w, ch.id)], [["done", "", ""], 0, read + q.credits, n + 1]);
  // an edit (↩ Undo is one) that ends in the second it was sent in: at rest at once, the next one is taken at once; with
  // the Worker's mark, one made in another way, none
  for (const f of [(s) => s, (s, x) => ({ ...s, task: { m: other(x), at: s.task.at } }), (s) => ({ ...s, task: undefined })]) {
    w.advance(60.9);
    assert.equal((await w.call("POST", `/api/projects/${ch.id}/edit`, { body: { envelope: await sealFor(w, ch, "edit", { page: 0, units: [] }) } })).status, 200);
    assert.equal((await detail(w, ch)).state, "queued");
    w.advance(0.05);
    await gpu.run(last(w));
    await statusWrites(w, ch.id, f(statusNow(w, ch), last(w)));
    assert.deepEqual([says(await detail(w, ch)), (await listed(w, ch)).state], [["done", "", ""], "done"]);
  }
  assert.equal((await w.call("POST", `/api/projects/${ch.id}/edit`, { body: { envelope: await sealFor(w, ch, "edit", { page: 0, units: [] }) } })).status, 200);
  assert.equal(books(w).ok, true, JSON.stringify(books(w)));
});
