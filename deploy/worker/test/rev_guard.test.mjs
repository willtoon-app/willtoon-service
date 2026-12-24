// SPDX-License-Identifier: AGPL-3.0-only
// The rev guard: a status.json PUT that lands after newer
// ones (a late write of an earlier one) put the project back to an older word. The Worker did not check the status's
// rev: a write older than the status its last hold was settled on read as the project's state, kept it "at work" for
// up to 35 minutes, showed an old quote again on a lettered project, and settled a newer hold from its old counts (a
// failed page's reading given back that the project had read since). Now the row keeps the rev and time of the status
// its last hold was settled on (`settled_st`); a status older than it never settles and never reads as a rest: no news
// at once when the task it is older than has settled, else after the task's grace; its hold settled as the Worker last
// saw the project. A status from before a task's claim that is not older than that (the project's latest word) is
// left as it was: a task never picked up rests as it says. The GPU job is testlib/box_gpu.mjs.
import "../testlib/webcrypto.mjs";
import { test } from "node:test";
import assert from "node:assert/strict";
import { makeWorld, newProject, sendTask, sealFor, statusWrites, pics, USER } from "../testlib/world.mjs";
import { BoxGpu } from "../testlib/box_gpu.mjs";

const ON = { BOX_BILLING: "1" };
const PAGES = [{ t: 4, s: 0 }, { t: 3, s: 1 }];   // 8 boxes, 1 of them a sign
const BOXES = 8;   // lettered: the 8 (list 2: a sign is 1 box, not 2); the prices are what differ
let seq = 55000;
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
const row = (w, id) => w.r2.json(`u/${USER}/jobs.json`).find((r) => r.id === id);
const statusNow = (w, ch) => ({ ...w.r2.json(`ch/${USER}/${ch.id}/status.json`) });
const alarms = (logs) => logs.filter((l) => l.startsWith("alarm"));
const quiet = async (fn) => {
  const logs = [];
  const saved = console.error;
  console.error = (...a) => logs.push(a.join(" "));
  try {
    return { out: await fn(), logs };
  } finally {
    console.error = saved;
  }
};
/** A live-progress write in the middle of a run: status.json only (the model's own state, job.json's, stays as it is). */
async function live(gpu, state, codes = {}, extra = {}) {
  const kept = [gpu.state, gpu.codes];
  await gpu.write(state, codes, extra);
  [gpu.state, gpu.codes] = kept;
}
/** The quote's confirm as the page sends it (its sealed numbers beside the clear ones). */
const confirm = async (w, ch, q) => w.call("POST", `/api/projects/${ch.id}/resume`, { body: { quote: { n: q.n, a: q.a, credits: q.credits },
  envelope: await sealFor(w, ch, "continue", { quote: { n: q.n, a: q.a } }) } });

/** A project of plain pictures, started and read by its GPU model: at its quote, the reading settled; `snap` = its
 *  status.json there (a copy). */
async function atQuote(w) {
  buy(w, 100);
  const ch = await newProject(w, { files: pics(PAGES.length), options: { src: "ja", dst: "ko" } });
  assert.ok(ch.id, JSON.stringify(ch.create && ch.create.data));
  const s = await sendTask(w, ch, "start", { title: "made-up" });
  assert.equal(s.status, 200, JSON.stringify(s.data));
  const gpu = new BoxGpu(w, ch, PAGES);
  await gpu.run(w.modal.tasks.at(-1));
  const d = await detail(w, ch);
  assert.deepEqual([d.state, d.note_code, job(w, ch.id).status], ["awaiting", "quote", "settled"]);
  return { ch, gpu, read: used(w, ch.id), q: d.box.quote, snap: statusNow(w, ch) };
}
/** atQuote, the quote confirmed and its run to the end: settled, every box billed. */
async function lettered(w, mid = null) {
  const a = await atQuote(w);
  const ok = await confirm(w, a.ch, a.q);
  assert.equal(ok.status, 200, JSON.stringify(ok.data));
  const task = w.modal.tasks.at(-1);
  let open = null;
  if (mid) { await live(a.gpu, ...mid); open = statusNow(w, a.ch); }
  await a.gpu.run(task);
  const d = await detail(w, a.ch);
  assert.deepEqual([d.state, d.box.boxes, d.box.credits], ["done", BOXES, a.read + a.q.credits]);
  assert.deepEqual([job(w, a.ch.id).status, held(w, a.ch.id), used(w, a.ch.id)], ["settled", 0, a.read + a.q.credits]);
  return { ...a, open, end: statusNow(w, a.ch) };
}

test("rev guard: the quote's rest landing again after the confirm's run was settled: no news at once, never the old quote again, nothing settled twice", async () => {
  const w = await makeWorld({ env: ON });
  const { ch, read, q, snap, end } = await lettered(w);
  // the row keeps what the last hold was settled on: the run's end
  assert.deepEqual(row(w, ch.id).settled_st, { r: end.rev, u: end.updated });
  assert.ok(end.rev > snap.rev && end.updated > snap.updated);
  assert.equal("settled_st" in (await listed(w, ch)), false, "kept off the page");
  const m0 = moves(w, ch.id).length;
  w.advance(60);
  await statusWrites(w, ch.id, snap);   // a late PUT of the quote's rest (a lower rev, an earlier time)
  const { out: d1, logs } = await quiet(() => detail(w, ch));
  // before: "queued / starting" (busy) for the confirm's 35-minute grace, and then the old quote again on a lettered project
  assert.deepEqual([d1.state, d1.error_code, d1.note_code, d1.box.quote, d1.box.credits], ["failed", "no_news", "", null, read + q.credits]);
  assert.deepEqual([(await listed(w, ch)).state, alarms(logs)], ["failed", []]);
  // not at work: the old quote's confirm is refused for having no quote, not as busy; nothing is held for it
  const again = await confirm(w, ch, q);
  assert.deepEqual([again.status, again.data.code, held(w, ch.id)], [409, "no_quote", 0]);
  w.advance(36 * 60);
  const d2 = await detail(w, ch);
  assert.deepEqual([d2.state, d2.error_code, d2.box.quote], ["failed", "no_news", null]);
  assert.deepEqual([job(w, ch.id).status, held(w, ch.id), used(w, ch.id), moves(w, ch.id).length, (row(w, ch.id).billed || {}).w || 0],
    ["settled", 0, read + q.credits, m0, 0]);
  // the next real write of the project is read as before (a newer time and rev): done again
  await statusWrites(w, ch.id, { ...end, rev: end.rev + 1, updated: w.now / 1000 });
  const d3 = await detail(w, ch);
  assert.deepEqual([d3.state, d3.error_code, d3.box.credits, used(w, ch.id)], ["done", "", read + q.credits, read + q.credits]);
  assert.equal(check(w).ok, true, JSON.stringify(check(w)));
});

test("rev guard: the run's own open write landing after its end (a lower rev, the same second): not 30 minutes at work", async () => {
  const w = await makeWorld({ env: ON });
  const { ch, read, q, open, end } = await lettered(w, ["lettering", {}, { open: 1, progress: { step: 1, of: 2 } }]);
  assert.ok(open.open === 1 && open.rev < end.rev && open.updated < end.updated, JSON.stringify([open, end]));
  w.advance(60);
  // it lands with the end's own time (two containers' clocks a little apart, or one millisecond): its rev alone says it
  // is older
  await statusWrites(w, ch.id, { ...open, updated: end.updated });
  // before: "lettering" (the open mark, a write 60 s old) for 30 minutes, then failed no_news
  const d1 = await detail(w, ch);
  assert.deepEqual([d1.state, d1.error_code, "open" in d1, d1.box.credits], ["failed", "no_news", false, read + q.credits]);
  const again = await confirm(w, ch, q);
  assert.deepEqual([again.status, again.data.code], [409, "no_quote"]);
  assert.deepEqual([job(w, ch.id).status, held(w, ch.id), used(w, ch.id)], ["settled", 0, read + q.credits]);
  assert.equal(check(w).ok, true, JSON.stringify(check(w)));
});

test("rev guard: an older write with a page's reading marked failed, read after a new hold's grace: the hold is settled as last seen, no reading given back, one alarm", async () => {
  const w = await makeWorld({ env: ON });
  const { ch, read, q, snap } = await atQuote(w);
  assert.deepEqual(row(w, ch.id).settled_st, { r: snap.rev, u: snap.updated });   // the reading's rest settled
  const ok = await confirm(w, ch, q);
  assert.equal(ok.status, 200, JSON.stringify(ok.data));
  assert.deepEqual([held(w, ch.id), used(w, ch.id)], [q.credits, read]);
  // a late PUT of a write from before that rest: the same rev, 10 s earlier, a page's reading still marked failed
  // (a write the reading cleared later; made up here)
  await statusWrites(w, ch.id, { ...snap, updated: snap.updated - 10, bx: { ...snap.bx, rf: 1 } });
  let d = await detail(w, ch);
  assert.deepEqual([d.state, d.note_code, job(w, ch.id).status, held(w, ch.id)], ["queued", "starting", "held", q.credits]);   // the grace
  w.advance(36 * 60);
  const { out: d1, logs } = await quiet(() => detail(w, ch));
  // before: back at the quote, the hold settled from the old write's counts: the page's reading (3) given back
  assert.deepEqual([d1.state, d1.error_code, d1.box.credits, d1.box.failed_pages], ["failed", "not_picked_up", read, 0]);
  assert.deepEqual([job(w, ch.id).status, held(w, ch.id), used(w, ch.id)], ["settled", 0, read]);
  assert.deepEqual(alarms(logs), [`alarm: box status older than its task, settled as last seen ${USER} ${ch.id}`]);
  assert.deepEqual(row(w, ch.id).settled_st, { r: snap.rev, u: snap.updated }, "a stale status is never recorded");
  // ▶ Continue brings the project back to its quote (the GPU job's own word, newer than all of the above)
  const c = await sendTask(w, ch, "continue");
  assert.equal(c.status, 200, JSON.stringify(c.data));
  d = await detail(w, ch);
  assert.deepEqual([d.state, d.note_code], ["queued", "starting"]);
  assert.equal(check(w).ok, true, JSON.stringify(check(w)));
});

test("rev guard: a higher rev is newer whatever its time says (the GPU containers' clocks a little apart)", async () => {
  const w = await makeWorld({ env: ON });
  const { ch, read, q, end } = await lettered(w);
  w.advance(60);
  // a further write of the project from a container whose clock is half a second behind the one that wrote the end
  // (still after the task's claim: a write from before it is the grace's business, as before)
  const at = end.updated - 0.5;
  assert.ok(at > row(w, ch.id).task_at, JSON.stringify([at, row(w, ch.id).task_at]));
  const { out: d, logs } = await quiet(async () => {
    await statusWrites(w, ch.id, { ...end, rev: end.rev + 1, updated: at });
    return detail(w, ch);
  });
  assert.deepEqual([d.state, d.error_code, d.box.credits, alarms(logs)], ["done", "", read + q.credits, []]);
  assert.deepEqual([job(w, ch.id).status, held(w, ch.id), used(w, ch.id)], ["settled", 0, read + q.credits]);
});

test("rev guard, its edge: the project's latest word from before a confirm (the pentest's replay) is a task never picked up, as before", async () => {
  const w = await makeWorld({ env: ON });
  const { ch, gpu, read, q, snap } = await atQuote(w);
  const ok = await confirm(w, ch, q);
  assert.equal(ok.status, 200, JSON.stringify(ok.data));
  const task = w.modal.tasks.at(-1);
  await statusWrites(w, ch.id, snap);   // the same write again: not older than the settled one
  let d = await detail(w, ch);
  assert.deepEqual([d.state, d.note_code, held(w, ch.id)], ["queued", "starting", q.credits]);
  w.advance(36 * 60);
  // nothing tells it from a task that never ran (the GPU job gives a task up after 1800 s in the queue, pipeline
  // MAX_WAIT): back at its quote, the confirm's hold back, nothing charged; the quote can be confirmed again
  const { out: d1, logs } = await quiet(() => detail(w, ch));
  assert.deepEqual([d1.state, d1.note_code, d1.box.quote && d1.box.quote.credits], ["awaiting", "quote", q.credits]);
  assert.deepEqual([job(w, ch.id).status, held(w, ch.id), used(w, ch.id), alarms(logs)], ["settled", 0, read, []]);
  const again = await confirm(w, ch, q);
  assert.equal(again.status, 200, JSON.stringify(again.data));
  await gpu.run(w.modal.tasks.at(-1));
  d = await detail(w, ch);
  assert.deepEqual([d.state, d.box.boxes, used(w, ch.id), held(w, ch.id)], ["done", BOXES, read + q.credits, 0]);
  // (a run of the first confirm after that would be counted by nobody: the "box counts rose without a hold" alarm says
  // so; it cannot start after the grace, and the GPU job's own refusal is a newer write, settled as usual)
  assert.ok(task !== w.modal.tasks.at(-1));
  assert.equal(check(w).ok, true, JSON.stringify(check(w)));
});
