// SPDX-License-Identifier: AGPL-3.0-only
// Reproduction: the month's free allowance is one count over both rules (schema.sql hold_pages / hold_credits:
// sum(free_used + free_held) of every row of the month, whatever its unit), but each hold passes its own rule's allowance
// (ledger.js hold: FREE_PAGES_PER_MONTH 30; holdCredits: FREE_CREDITS_PER_MONTH 100) and GET /api/account shows the box
// rule's (freePerMonth). A project of the page rule started before BOX_BILLING went on and continued after it: the free
// credits a box project used this month eat its free pages, so its ▶ Continue is refused (no credits bought) or paid
// from bought credits, while the account box says free credits are left. Made-up projects only.
import "../testlib/webcrypto.mjs";
import { test } from "node:test";
import assert from "node:assert/strict";
import { makeWorld, newProject, sendTask, sealFor, statusWrites, pics, USER } from "../testlib/world.mjs";
import { BoxGpu } from "../testlib/box_gpu.mjs";

const job = (w, id) => w.supa.tables.jobs.find((j) => j.id === id);
let seq = 9000;
const buy = (w, n) => w.supa.tables.credits_ledger.push({ id: ++seq, user_id: USER, delta: n, reason: "purchase:polar", job_id: null,
  ref: `polar:ord_${seq}`, created_at: new Date(w.now).toISOString() });
// list 2: the box project must fit the month's 100 free credits beside p1's 4 free pages: 2 pages + 5 boxes
// = 2 x 3 + 5 x 2 + 80 setup = 96, all that is left of the 100 with the 4 page units above
const SHAPES = [{ t: 3, s: 0 }, { t: 2, s: 0 }];
// B1d: a box project that uses the credit allowance whole (list 1: 10 pages x 7 boxes = 30 + 70 = 100; list 2:
// 2 x 3 + 7 x 2 + 80 = 100), so the credit allowance has nothing left for the page-rule continue
const ALL_FREE = [{ t: 4, s: 0 }, { t: 3, s: 0 }];
async function setUp(bought, shapes = SHAPES) {
  const w = await makeWorld({ env: { BOX_BILLING: "0" } });   // FREE_PAGES_PER_MONTH 30, FREE_CREDITS_PER_MONTH 100 (defaults)
  if (bought) buy(w, bought);
  // a project of the page rule, 10 pages: started, 4 lettered, then a failure on our side -> 4 free pages used
  const p1 = await newProject(w, { files: pics(10) });
  assert.equal((await sendTask(w, p1, "start", { title: p1.title })).status, 200);
  w.advance(60);
  await statusWrites(w, p1.id, { state: "failed", n_pages: 10, n_done: 4, error_code: "fault" });
  assert.equal((await w.call("GET", `/api/projects/${p1.id}`)).status, 200);
  assert.deepEqual([job(w, p1.id).status, job(w, p1.id).free_used, job(w, p1.id).paid_used], ["settled", 4, 0]);
  // the switch goes on; a box project of 2 pages and 5 boxes: 96 free credits, all that is left of the 100 with the
  // 4 page units above (the two rules share one month's sum)
  w.env.BOX_BILLING = "1";
  const b = await newProject(w, { files: pics(shapes.length) });
  assert.equal((await sendTask(w, b, "start", {})).status, 200);
  const gpu = new BoxGpu(w, b, shapes);
  await gpu.run();
  const q = (await w.call("GET", `/api/projects/${b.id}`)).data.box.quote;
  const c = await w.call("POST", `/api/projects/${b.id}/resume`, { body: { envelope: await sealFor(w, b, "continue", { quote: { n: q.n, a: q.a } }),
    quote: { n: q.n, a: q.a, credits: q.credits } } });
  assert.equal(c.status, 200, JSON.stringify(c.data));
  await gpu.run();
  assert.equal((await w.call("GET", `/api/projects/${b.id}`)).data.state, "done");
  assert.deepEqual([job(w, b.id).free_used, job(w, b.id).paid_used], [shapes.reduce((s, p) => s + p.t, 0) * 2 + shapes.length * 3 + 80, 0]);
  return { w, p1 };
}

test("B1a: no credits bought - the account says 0 free credits, the page-rule project has 26 of its 30 free pages left, its continue of 6 pages must go through", async () => {
  const { w, p1 } = await setUp(0);
  const a = (await w.call("GET", "/api/account")).data;
  console.log("account after the box project:", JSON.stringify({ free_left: a.free_left, available: a.available }));
  const r = await sendTask(w, p1, "continue", {});
  console.log("page-rule continue:", r.status, JSON.stringify(r.data));
  assert.equal(r.status, 200, "6 pages of a page-rule project with 26 of its 30 free pages unused (and 0 free credits shown) must go through");
});

test("B1c: after the back-out (BOX_BILLING 1 -> 0), 100 free credits used this month: a new 6-page project of the page rule must be accepted, none of the 30 free pages used", async () => {
  const w = await makeWorld({ env: { BOX_BILLING: "1" } });
  const b = await newProject(w, { files: pics(SHAPES.length) });
  assert.equal((await sendTask(w, b, "start", {})).status, 200);
  const gpu = new BoxGpu(w, b, SHAPES);
  await gpu.run();
  const q = (await w.call("GET", `/api/projects/${b.id}`)).data.box.quote;
  assert.equal((await w.call("POST", `/api/projects/${b.id}/resume`, { body: { envelope: await sealFor(w, b, "continue", { quote: { n: q.n, a: q.a } }),
    quote: { n: q.n, a: q.a, credits: q.credits } } })).status, 200);
  await gpu.run();
  assert.equal((await w.call("GET", `/api/projects/${b.id}`)).data.state, "done");
  w.env.BOX_BILLING = "0";   // the back-out the design allows (new projects under the page rule again)
  const a = (await w.call("GET", "/api/account")).data;
  console.log("account after the back-out:", JSON.stringify({ free_left: a.free_left, available: a.available }));
  const p = await newProject(w, { files: pics(6) });
  console.log("page-rule create after the back-out:", p.create.status, JSON.stringify(p.create.data));
  assert.equal(p.create.status, 200, "a 6-page project of the page rule with none of the month's 30 free pages used must be accepted");
  const r = await sendTask(w, p, "start", { title: p.title });
  console.log("page-rule start after the back-out:", r.status, JSON.stringify(r.data));
  assert.equal(r.status, 200, "6 free pages of the month's 30 (no page used) must go through");
});

test("B1b: 100 credits bought - the same continue takes 6 free pages, no bought credits", async () => {
  const { w, p1 } = await setUp(100);
  const r = await sendTask(w, p1, "continue", {});
  assert.equal(r.status, 200, JSON.stringify(r.data));
  const j = job(w, p1.id);
  console.log("page-rule continue hold:", JSON.stringify({ free_held: j.free_held, paid_held: j.paid_held }));
  assert.equal(j.paid_held, 0, `the continue held ${j.paid_held} bought credits although the month's free pages (30, 4 used) were not used up`);
});

// The fix's case that catches "the page-rule continue reads the credit allowance": with all 100 free credits used
// the credit allowance has nothing left, the page allowance 26 of 30
test("B1d: all 100 free credits used by a box project - the page-rule continue of 6 pages still holds 6 of its 26 free pages, nothing bought", async () => {
  const { w, p1 } = await setUp(0, ALL_FREE);
  const a = (await w.call("GET", "/api/account")).data;
  assert.equal(a.free_left, 0, "the box rule's free credits are used up");
  const r = await sendTask(w, p1, "continue", {});
  assert.equal(r.status, 200, JSON.stringify(r.data));
  const j = job(w, p1.id);
  assert.deepEqual([j.status, j.free_held, j.paid_held], ["held", 6, 0]);
});
