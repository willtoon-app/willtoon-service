// SPDX-License-Identifier: AGPL-3.0-only
// Reproduction: credits the Worker says it never charges are charged at the person's next paid step.
// box.js header 36-39: counts that rose with nothing held -> "the Worker logs an alarm ... and charges nothing for it";
// ledger.js 539-540: credits beyond the hold -> "logged, never charged"; design G2: "Anything above is logged as an alarm
// and is our loss". But projects.js boxCharge (195-205) keeps the record of the last settle (seenAfter lowers it by
// `over`), the view's `credits` = that record, and every next hold = credits(target) - record (quoteOf / extraHold /
// boxContinueHold with paid = c.credits). So the next quote / ▶ Continue / paid edit holds the uncharged credits too,
// under a label that names only the new work ("1 box"), and its settle charges them. Made-up projects only.
import "../testlib/webcrypto.mjs";
import { test } from "node:test";
import assert from "node:assert/strict";
import { makeWorld, newProject, sendTask, sealFor, pics, USER } from "../testlib/world.mjs";
import { BoxGpu } from "../testlib/box_gpu.mjs";

const ON = { BOX_BILLING: "1" };
let seq = 52000;
// list 2's setup makes the first job dearer than the 100 free credits of a new account: bought credits pay the rest
const buy = (w, n) => w.supa.tables.credits_ledger.push({ id: ++seq, user_id: USER, delta: n, reason: "purchase:polar",
  ref: `polar:ord_${seq}`, lot: `polar:ord_${seq}`, job_id: null, created_at: new Date(w.now).toISOString() });
const job = (w, id) => w.supa.tables.jobs.find((j) => j.id === id);
const used = (w, id) => job(w, id).free_used + job(w, id).paid_used;
const detail = async (w, ch) => (await w.call("GET", `/api/projects/${ch.id}`)).data;
const shownHold = (box, k) => Math.max(0, Math.ceil((box.extra.base + box.extra.per * k) / 100) - box.credits);
const UNKEEP = { page: "001", units: [{ id: 9, keep: false, tr: "made-up" }] };
async function quiet(fn) {
  const logs = [];
  const saved = console.error;
  console.error = (...a) => logs.push(a.join(" "));
  try {
    await fn();
  } finally {
    console.error = saved;
  }
  return logs;
}
async function startAndConfirm(w, pages) {
  const ch = await newProject(w, { files: pics(pages.length), options: { src: "ja", dst: "ko" } });
  assert.equal((await sendTask(w, ch, "start", { title: "made-up" })).status, 200);
  const gpu = new BoxGpu(w, ch, pages);
  await gpu.run();
  const q = (await detail(w, ch)).box.quote;
  const r = await w.call("POST", `/api/projects/${ch.id}/resume`,
    { body: { envelope: await sealFor(w, ch, "continue", { quote: { n: q.n, a: q.a } }), quote: { n: q.n, a: q.a, credits: q.credits } } });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  return { ch, gpu, q };
}
async function paidUnkeep(w, ch, gpu, credits) {
  const env = await sealFor(w, ch, "edit", { ...UNKEEP, extra_ok: { n: 1 } });
  const r = await w.call("POST", `/api/projects/${ch.id}/edit`, { body: { envelope: env, extra: { n: 1, credits } } });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  await gpu.run(undefined, { unkeep: 0 });
  return detail(w, ch);
}

test("B2a: 2 boxes the hold did not cover ('logged, never charged', G2 'our loss'): an alarm, and the next '1 box' edit prices only its own box (2 credits)", async () => {
  const w = await makeWorld({ env: ON });
  buy(w, 100);
  // reading 2 x 3 = 6 + 80 setup, then 9 boxes confirmed (hold 9 x 2 = 18)
  const { ch, gpu, q } = await startAndConfirm(w, [{ t: 4, s: 0, kept: 1 }, { t: 5, s: 0 }]);
  assert.equal(q.credits, 18);
  await gpu.run();
  // one layer fails (the case G2's three layers exist for): the GPU job's count says 2 boxes more than the quote held
  Object.assign(gpu.pages[1], { t: 7, conf: 7, done: 7, lt: 7 });
  await gpu.write("done");
  const logs = await quiet(async () => { await detail(w, ch); });
  assert.ok(logs.some((l) => l.includes("credits beyond the hold not charged: 4")), logs.join("\n"));
  let d = await detail(w, ch);
  assert.equal(used(w, ch.id), 104, "the settle took the hold, not more (layer 3 holds here)");
  const shown = shownHold(d.box, 1);
  console.log("B2a: the page's price for 1 more box:", shown, "credits; view", JSON.stringify({ credits: d.box.credits, extra: d.box.extra }));
  d = await paidUnkeep(w, ch, gpu, shown);
  console.log("B2a: charged in total:", used(w, ch.id), "= 104 confirmed + 1 box 2:", used(w, ch.id) - 104);
  assert.equal(shown, 2, `1 more box is shown at ${shown} credits (list 2: the 4 credits 'never charged' stay written off)`);
});

test("B2b: no bug anywhere - a run silent for 31 minutes is settled as failed (no_news); its late pages are written off with an alarm, and the next '1 box' edit prices only its own box (2 credits)", async () => {
  const w = await makeWorld({ env: ON });
  buy(w, 100);
  // reading 3 x 3 = 9 + 80 setup, then 12 boxes confirmed (hold 24)
  const { ch, gpu, q } = await startAndConfirm(w, [{ t: 3, s: 0, kept: 1 }, { t: 4, s: 0 }, { t: 5, s: 0 }]);
  assert.equal(q.credits, 24);
  // the GPU job takes the confirm, letters page 1, writes "lettering", then goes silent (a stuck call) for 31 minutes
  gpu.ran.add(w.modal.tasks.at(-1));
  gpu.confirmAll();
  gpu.letter(gpu.pages[0]);
  await gpu.write("lettering");
  w.advance(31 * 60);
  let d = await detail(w, ch);
  assert.deepEqual([d.state, d.error_code, used(w, ch.id), job(w, ch.id).status], ["failed", "no_news", 95, "settled"]);
  // the settle took the reading (9 + 80 setup) and page 1's 3 boxes (6): 95; the 9 boxes of pages 2 and 3 are above the hold (our loss)
  gpu.letter(gpu.pages[1]);
  gpu.letter(gpu.pages[2]);
  await gpu.write("done");
  const logs = await quiet(async () => { d = await detail(w, ch); });
  assert.ok(logs.some((l) => l.includes("box counts rose without a hold")), logs.join("\n"));
  assert.equal(d.state, "done");
  const shown = shownHold(d.box, 1);
  console.log("B2b: the page's price for 1 more box:", shown, "credits; view", JSON.stringify({ credits: d.box.credits, extra: d.box.extra }));
  d = await paidUnkeep(w, ch, gpu, shown);
  console.log("B2b: charged in total:", used(w, ch.id), "= 95 settled + 1 box 2 (the late pages' boxes are written off)");
  assert.equal(shown, 2, `1 more box is shown at ${shown} credits (the late pages' boxes stay written off)`);
});
