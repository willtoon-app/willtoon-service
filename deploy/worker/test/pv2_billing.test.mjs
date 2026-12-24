// SPDX-License-Identifier: AGPL-3.0-only
// Pricing v2 (src/box.js header "Pricing v2"; src/projects.js boxTask; CONTRACT §5.2 "The box rule", price list v 2):
// "3 credits a page · 2 a text box · + 80 fixed setup per project"; every further run + 40; a fix = 3 a page it letters
// again + 2 a text box on it + 40; 300 free credits a month, 20 free tasks a day. The GPU job is the model of
// testlib/box_gpu.mjs (bx 2: `again`, `fix`, the status's bx.fix). Also: a list v 1 project keeps its list; the v 1 /
// v 2 vectors (box_price_vectors.json price_v2, made from the rule by exact fractions). Made-up projects only.
import "../testlib/webcrypto.mjs";
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { makeWorld, newProject, sendTask, sealFor, pics, statusWrites, taskMark, USER } from "../testlib/world.mjs";
import { BoxGpu } from "../testlib/box_gpu.mjs";
import * as box from "../src/box.js";
import { limitsFrom } from "../src/limits.js";

const V2 = { BOX_BILLING: "1", PRICE_LIST: "2", FREE_CREDITS_PER_MONTH: "3000" };
const V1 = { ...V2, PRICE_LIST: "1" };
const VEC = JSON.parse(readFileSync(new URL("./box_price_vectors.json", import.meta.url), "utf8"));
const job = (w, id) => w.supa.tables.jobs.find((j) => j.id === id);
const held = (w, id) => (job(w, id) ? job(w, id).free_held + job(w, id).paid_held : 0);
const used = (w, id) => (job(w, id) ? job(w, id).free_used + job(w, id).paid_used : 0);
const row = (w, id) => w.r2.json(`u/${USER}/jobs.json`).find((r) => r.id === id);
const detail = async (w, ch) => (await w.call("GET", `/api/projects/${ch.id}`)).data;
const check = (w, read = 3, bx = 2) => w.supa._billingCheck({ p_free_per_month: 3000, p_since: "2026-11-01T00:00:00.000Z",
  p_keep_days: 14, p_read: read, p_box: bx });
// 3 pages: 13 text boxes + 3 signs = 16 boxes (a sign = 1 box under list 2): 3 x 3 + 16 x 2 + 80 = 121
const PAGES3 = [{ t: 8, s: 1 }, { t: 5, s: 0 }, { t: 0, s: 2 }];
const JOB3 = 3 * 3 + 16 * 2 + 80;
const UNITS = { page: "001", units: [{ id: 1, tr: "made-up" }] };

async function started(w, pages = PAGES3) {
  const ch = await newProject(w, { files: pics(pages.length), options: { src: "ja", dst: "ko" } });
  assert.ok(ch.id, JSON.stringify(ch.create && ch.create.data));
  const s = await sendTask(w, ch, "start", { title: "made-up" });
  assert.equal(s.status, 200, JSON.stringify(s.data));
  return { ch, gpu: new BoxGpu(w, ch, pages) };
}
async function confirmShown(w, ch) {
  const q = (await detail(w, ch)).box.quote;
  assert.ok(q, "a quote is shown");
  return w.call("POST", `/api/projects/${ch.id}/resume`,
    { body: { envelope: await sealFor(w, ch, "continue", { quote_ok: { n: q.n, a: q.a } }), quote: { n: q.n, a: q.a, credits: q.credits } } });
}
async function lettered(w, pages = PAGES3) {
  const p = await started(w, pages);
  await p.gpu.run();
  assert.equal((await confirmShown(w, p.ch)).status, 200);
  await p.gpu.run();
  assert.equal((await detail(w, p.ch)).state, "done");
  return p;
}
/** An edit (or a redo) with the clear `fix` beside its envelope and the sealed fix_ok (fix null: a plain one). */
async function fixTask(w, ch, fields, fix, { action = "edit", sealedFix } = {}) {
  const sealed = fix ? { ...fields, fix_ok: sealedFix || { p: fix.p, b: fix.b } } : fields;
  const envelope = await sealFor(w, ch, action, sealed);
  return w.call("POST", `/api/projects/${ch.id}/${action}`, { body: { envelope, ...(fix ? { fix } : {}) } });
}
const fixOf = (p, b) => ({ p, b, credits: 40 + 3 * p + 2 * b });

test("pricing v2's list: v 2 by default (3 a page, 2 a box, a sign = 1 box, + 80 setup, + 40 a fix); PRICE_LIST 1 = the list before", () => {
  const p = box.priceList({});
  assert.deepEqual([p.v, p.read, p.box, p.art, p.setup, p.fix], [2, 3, 2, 1, 80, 40]);
  assert.ok(box.isV2(p));
  const o = box.priceList({ PRICE_LIST: "1" });
  assert.deepEqual([o.v, o.read, o.box, o.art, "setup" in o, "fix" in o], [1, 3, 1, 2, false, false]);
  assert.equal(box.isV2(o), false);
  const q = box.priceList({ PRICE_SETUP_CREDITS: "100", PRICE_FIX_CREDITS: "0" });
  assert.deepEqual([q.setup, q.fix], [100, 0]);
  for (const bad of ["-1", "1.5", "x", "100001"]) assert.equal(box.priceList({ PRICE_SETUP_CREDITS: bad }).setup, 80, bad);
  // a stored list: v 2 needs both flat prices
  assert.ok(box.cleanPrice(p));
  assert.equal(box.cleanPrice({ ...p, setup: undefined }), null);
  assert.equal(box.cleanPrice({ ...p, fix: -1 }), null);
  assert.ok(box.cleanPrice(o));
  // /api/info: the page's line in its confirmed form needs setup and fix
  const f = box.boxFeature({ BOX_BILLING: "1" }, { freeCreditsPerMonth: 300 });
  assert.deepEqual([f.read, f.box, f.art, f.setup, f.fix, f.free], [3, 2, 1, 80, 40, 300]);
  assert.equal("setup" in box.boxFeature({ BOX_BILLING: "1", PRICE_LIST: "1" }, { freeCreditsPerMonth: 300 }), false);
  // a fix's price: fix + read x p + box x b, at no rate; none under list 1
  assert.deepEqual([box.fixCredits(p, 1, 7), box.fixCredits(p, 0, 0), box.fixCredits(o, 1, 7)], [57, 40, null]);
});

test("the v 1 / v 2 vectors: credits() gives the rule's number for every made-up count, list 1 its own", () => {
  assert.ok(Array.isArray(VEC.price_v2) && VEC.price_v2.length >= 100, "the vectors are there");
  assert.deepEqual([VEC.price_v2[0].credits, VEC.price_v2[1].credits], [327, 154], "the sample episode = 327; a fix of 1 page with 7 boxes = 57 more");
  for (const v of VEC.price_v2) {
    const c = box.zeroCounts();
    c.rd.app = v.rd; c.n.app = v.n; c.a.app = v.a;
    c.hy4 = { rd: v.rd, n: v.n, a: v.a };
    c.fix = { ...v.fix };
    const p2 = { v: 2, read: v.p.read, box: v.p.box, art: v.p.art, setup: v.p.setup, fix: v.p.fix,
      pct: { app: 100, agent: 100, me: 100, hy4: v.p.pct }, at: "prepared" };
    const p1 = { v: 1, read: 3, box: 1, art: 2, pct: { app: 100, agent: 100, me: 100, hy4: v.p.pct }, at: "prepared" };
    assert.equal(box.credits(c, p2), v.credits, `v2 ${JSON.stringify(v)}`);
    assert.equal(box.credits(c, p1), v.v1, `v1 ${JSON.stringify(v)}`);
    assert.equal(box.flatOf(c, p1), 0, "list 1 has no flat part");
  }
});

test("a job: the start holds its reading + 80; the quote has no setup line; the end charges 3 a page + 2 a box + 80, once", async () => {
  const w = await makeWorld({ env: V2 });
  const { ch, gpu } = await started(w);
  const t = w.modal.tasks.at(-1);
  assert.deepEqual([t.bx, t.again, t.fix, row(w, ch.id).price.v], [2, undefined, undefined, 2]);
  assert.equal(held(w, ch.id), 3 * 3 + 80, "the reading of 3 pages + the fixed setup");
  await gpu.run();
  const d = await detail(w, ch);
  assert.equal(d.box.quote.credits, 16 * 2, "the boxes only: the setup was paid with the reading");
  assert.equal(d.box.quote.again, undefined);
  assert.ok(!d.box.quote.parts.some((x) => x.k === "setup"), JSON.stringify(d.box.quote.parts));
  assert.equal(d.box.quote.parts.reduce((s, x) => s + x.credits, 0), d.box.quote.credits);
  assert.deepEqual([d.box.price.setup, d.box.price.fix, d.box.price.box, d.box.price.art], [80, 40, 2, 1]);
  assert.equal((await confirmShown(w, ch)).status, 200);
  await gpu.run();
  const e = await detail(w, ch);
  assert.deepEqual([e.state, used(w, ch.id), held(w, ch.id), e.box.credits], ["done", JOB3, 0, JOB3]);
  assert.equal(job(w, ch.id).flat, 80, "the ledger keeps the flat part");
  assert.equal(check(w).c4, 0, "the billing check counts the flat part");
  // a second delivery of the last task changes nothing
  await gpu.run(w.modal.tasks.at(-1));
  await detail(w, ch);
  assert.equal(used(w, ch.id), JOB3);
});

test("the fixed setup comes back only when the start failed as a whole (no page read, or every page it read failed)", async () => {
  for (const failRead of [0, 1]) {
    const w = await makeWorld({ env: V2 });
    const { ch, gpu } = await started(w);
    await gpu.run(undefined, { failRead });
    const d = await detail(w, ch);
    assert.deepEqual([d.state, used(w, ch.id), held(w, ch.id)], ["failed", 0, 0], `failRead ${failRead}`);
  }
  // a start that read its pages and stopped at the quote keeps it (the reading is done)
  const w = await makeWorld({ env: V2 });
  const { ch, gpu } = await started(w);
  await gpu.run();
  await detail(w, ch);
  assert.equal(used(w, ch.id), 9 + 80);
});

/** A finished project whose fourth page (4 text boxes) was hidden from its start on, and is shown again now. */
async function shownAgain(w) {
  const p = await started(w, [...PAGES3, { t: 4, s: 0 }]);
  p.gpu.pages[3].hidden = true;
  await p.gpu.run();
  assert.equal((await confirmShown(w, p.ch)).status, 200);
  await p.gpu.run();
  assert.deepEqual([(await detail(w, p.ch)).state, used(w, p.ch.id)], ["done", JOB3 + 3]);   // (the model reads a hidden page too)
  p.gpu.pages[3].hidden = false;
  w.advance(5);
  await p.gpu.write("awaiting", { note_code: "quote" });
  return p;
}

test("a further run pays + 40 besides its pages and boxes: a page shown again after the end", async () => {
  const w = await makeWorld({ env: V2 });
  const { ch, gpu } = await shownAgain(w);
  const q = (await detail(w, ch)).box.quote;
  assert.deepEqual([q.credits, q.again, q.parts.at(-1)], [4 * 2 + 40, 1, { k: "setup", n: 1, credits: 40 }]);
  assert.equal((await confirmShown(w, ch)).status, 200);
  assert.deepEqual([w.modal.tasks.at(-1).again, held(w, ch.id)], [1, 48]);
  await gpu.run();
  assert.deepEqual([(await detail(w, ch)).state, used(w, ch.id), held(w, ch.id)], ["done", JOB3 + 3 + 48, 0]);
  assert.equal(check(w).c4, 0);
  // the same counts in every state at rest
  const bx = box.cleanBx({ ...gpu.bx(), rf: 0 }, 5), price = box.priceList({ PRICE_LIST: "2" });
  assert.deepEqual(["done", "awaiting", "failed", "stopped"].map((s) => box.againOf(bx, s, price)), [true, true, false, false]);
});

test("▶ Continue after a run that was cut off or failed on our side goes on with the same job: no + 40, the price as agreed", async () => {
  for (const [left, o] of [["stopped", { stopAfter: 1 }], ["stopped", { stopAfter: 0 }], ["failed", { failAfter: 1 }], ["failed", { failAfter: 0 }]]) {
    const at = `${left} ${JSON.stringify(o)}`;
    const w = await makeWorld({ env: V2 });
    const { ch, gpu } = await started(w);
    await gpu.run();
    assert.equal((await confirmShown(w, ch)).status, 200);
    await gpu.run(undefined, o);   // the first paid run
    const d = await detail(w, ch), before = used(w, ch.id);
    assert.equal(d.state, left, at);
    assert.equal(d.box.next.credits, JOB3 - before, `${at}: the rest of the price agreed, nothing beside it`);
    const c = await sendTask(w, ch, "continue");
    assert.equal(c.status, 200, JSON.stringify(c.data));
    assert.deepEqual([w.modal.tasks.at(-1).again, held(w, ch.id)], [undefined, JOB3 - before], at);
    await gpu.run();
    const e = await detail(w, ch);
    assert.deepEqual([e.state, used(w, ch.id), held(w, ch.id)], ["done", JOB3, 0], at);
    assert.equal(check(w).c4, 0);
  }
});

test("a finished project an older version left stopped: ▶ Continue costs nothing; a further run after it pays its + 40", async () => {
  const w = await makeWorld({ env: V2 });
  const { ch, gpu } = await lettered(w, [...PAGES3, { t: 4, s: 0 }]);
  const paid = used(w, ch.id);
  await gpu.write("stopped");
  const d = await detail(w, ch);
  assert.deepEqual([d.state, d.box.next, d.box.credits], ["stopped", null, paid]);   // (nothing is left to do: no price is shown)
  const c = await sendTask(w, ch, "continue");
  assert.equal(c.status, 200, JSON.stringify(c.data));
  assert.deepEqual([w.modal.tasks.at(-1).again, held(w, ch.id)], [undefined, 0]);
  await gpu.run();
  assert.deepEqual([(await detail(w, ch)).state, used(w, ch.id), held(w, ch.id)], ["done", paid, 0]);
  // (it is an ordinary finished project again)
  gpu.pages[3].t += 6;   // more text boxes than its room, not lettered yet
  w.advance(5);
  await gpu.write("awaiting", { note_code: "quote" });
  const q = (await detail(w, ch)).box.quote;
  assert.equal(q.again, 1);
  assert.equal((await confirmShown(w, ch)).status, 200);
  await gpu.run();
  assert.deepEqual([(await detail(w, ch)).state, used(w, ch.id)], ["done", paid + 6 * 2 + 40]);
});

test("a further run that letters no page pays nothing: its + 40 comes back", async () => {
  const w = await makeWorld({ env: V2 });
  const { ch, gpu } = await shownAgain(w);
  const before = used(w, ch.id);
  assert.equal((await confirmShown(w, ch)).status, 200);
  assert.deepEqual([w.modal.tasks.at(-1).again, held(w, ch.id)], [1, 48]);
  await gpu.run(undefined, { stopAfter: 0 });
  await detail(w, ch);
  assert.deepEqual([used(w, ch.id), held(w, ch.id)], [before, 0]);
});

test("every page finished, the project stopped or cut off after it: ▶ Continue shows no price, holds nothing and is no further run", async () => {
  for (const [state, code] of [["stopped", ""], ["failed", "task_gone"], ["cut off", ""]]) {
    const w = await makeWorld({ env: { ...V2, HY4_TRANSLATOR: "1" } });
    const { ch, gpu } = await lettered(w);
    const u0 = used(w, ch.id);
    if (state === "cut off") {   // (a container cut off in the middle of an edit: its last status says "lettering" for ever)
      assert.equal((await sendTask(w, ch, "edit", { page: "001", units: [{ id: 9, remove: true }] })).status, 200);
      const { updated, rev, ...was } = w.r2.json(`ch/${USER}/${ch.id}/status.json`);
      w.advance(5);
      await statusWrites(w, ch.id, { ...was, state: "lettering", running: true, rev: rev + 1, ...taskMark(w, ch.id) });
      w.advance(7200);
    } else {
      const { updated, rev, ...was } = w.r2.json(`ch/${USER}/${ch.id}/status.json`);
      w.advance(5);
      await statusWrites(w, ch.id, { ...was, state, error_code: code, rev: rev + 1, ...taskMark(w, ch.id) });
      w.advance(5);
    }
    const d = await detail(w, ch);
    assert.deepEqual([d.state === "done", d.n_done, d.box.next, d.box.next_switch], [false, d.n_pages, null, null], `${state}: ${d.state}`);
    // (a page that still shows the old number, and one that shows none)
    for (const next of [{ credits: 40, up_to: null }, null]) {
      const k = w.modal.tasks.length;
      const r = await w.call("POST", `/api/projects/${ch.id}/resume`, { body: { envelope: await sealFor(w, ch, "continue", {}), ...(next ? { next } : {}) } });
      assert.deepEqual([r.status, r.data.held, w.modal.tasks.length], [200, 0, k + 1], `${state}: ${JSON.stringify(r.data)}`);
      assert.deepEqual([w.modal.tasks.at(-1).again, held(w, ch.id), used(w, ch.id)], [undefined, 0, u0]);
      const { updated, rev, ...was } = w.r2.json(`ch/${USER}/${ch.id}/status.json`);
      w.advance(5);
      await statusWrites(w, ch.id, { ...was, state: next ? "stopped" : "done", error_code: "", running: false, rev: rev + 1, ...taskMark(w, ch.id) });
      w.advance(5);
      await detail(w, ch);
    }
    assert.deepEqual([(await detail(w, ch)).state, held(w, ch.id), used(w, ch.id)], ["done", 0, u0], state);
    assert.equal(check(w).c4, 0);
    void gpu;
  }
});

test("a fix: the Worker holds fix + 3 a page + 2 a box; the GPU job counts it once (a second delivery never charges twice)", async () => {
  const w = await makeWorld({ env: V2 });
  const { ch, gpu } = await lettered(w);
  const f = fixOf(1, 8);
  assert.equal(f.credits, 59);
  const r = await fixTask(w, ch, UNITS, f);
  assert.equal(r.status, 200, JSON.stringify(r.data));
  const t = w.modal.tasks.at(-1);
  assert.deepEqual([t.bx, t.fix], [2, f]);
  assert.equal(held(w, ch.id), 59);
  await gpu.run(t, { fix: { p: 1, b: 8 } });
  const d = await detail(w, ch);
  assert.deepEqual([d.state, used(w, ch.id), held(w, ch.id)], ["done", JOB3 + 59, 0]);
  assert.equal(check(w).c4, 0);
  await gpu.run(t, { fix: { p: 1, b: 8 } });   // the same task delivered again
  await detail(w, ch);
  assert.deepEqual([used(w, ch.id), held(w, ch.id)], [JOB3 + 59, 0]);
  // the GPU job's own count lower than the numbers held: it counts its own (what it lettered again)
  assert.equal((await fixTask(w, ch, UNITS, fixOf(2, 20))).status, 200);
  await gpu.run(undefined, { fix: { p: 1, b: 5 } });
  await detail(w, ch);
  assert.deepEqual([used(w, ch.id), held(w, ch.id)], [JOB3 + 59 + 40 + 3 + 10, 0]);
  // a redo is a fix too
  assert.equal((await fixTask(w, ch, { page: "002", what: "translate" }, fixOf(1, 5), { action: "redo" })).status, 200);
  await gpu.run(undefined, { fix: { p: 1, b: 5 } });
  await detail(w, ch);
  assert.equal(used(w, ch.id), JOB3 + 59 + 53 + 53);
});

test("the credit history says what a fix paid for: its pages and boxes beside the job's, in the page's answer and in the file", async () => {
  const w = await makeWorld({ env: V2 });
  const { ch, gpu } = await lettered(w);
  const line = async () => {
    const h = (await w.call("GET", "/api/account/history")).data, p = h.projects.find((x) => x.project === ch.id);
    const csv = (await w.call("GET", "/api/account/history?format=csv")).data.split("\r\n").find((l) => l.includes(`,project,${ch.id},`)).split(",");
    assert.deepEqual([csv[3], csv[9], csv[11]].map(Number), [p.pages, p.boxes, p.final], "the file says the same");
    const j = w.supa.tables.jobs.find((x) => x.id === ch.id);
    assert.equal(3 * p.pages + 2 * p.boxes + j.flat, p.final, "pages, boxes and setups are the whole charge");
    return [p.pages, p.boxes, p.final];
  };
  assert.deepEqual(await line(), [3, 16, JOB3]);
  assert.equal((await fixTask(w, ch, UNITS, fixOf(1, 8))).status, 200);
  await gpu.run(undefined, { fix: { p: 1, b: 8 } });
  const d = await detail(w, ch);
  assert.deepEqual([d.box.pages, d.box.boxes], [4, 24]);
  assert.deepEqual(await line(), [4, 24, JOB3 + 59]);
  assert.equal(check(w).c4, 0);
  // a record from before (the fix only in its flat part) that is settled again says it too, and the daily check stays clean
  Object.assign(w.supa.tables.jobs.find((x) => x.id === ch.id), { pages_done: 3, pages_read: 3, boxes: 16, flat: 80 + 59 });
  assert.equal(check(w).c4, 0);
  assert.equal((await fixTask(w, ch, UNITS, fixOf(1, 5))).status, 200);
  await gpu.run(undefined, { fix: { p: 1, b: 5 } });
  await detail(w, ch);
  assert.deepEqual(await line(), [5, 29, JOB3 + 59 + 53]);
  assert.equal(check(w).c4, 0);
});

test("counts that fell beside a record from before: the flat part keeps the fixes, so the daily check names no charge", () => {
  const price = box.priceList({ PRICE_LIST: "2" });
  const kinds = (n) => ({ app: n, agent: 0, me: 0 });
  const st = (n, fix) => ({ bx: box.cleanBx({ v: 1, rd: { app: 3 }, q: { app: n }, qa: {}, ok: kinds(n), oka: kinds(0), n: kinds(n), a: kinds(0), fix }, 3) });
  const now = box.chargeOf(st(16, { r: 1, p: 1, b: 8 }), price);
  assert.deepEqual([now.credits, now.pages, now.boxes, now.flat], [JOB3 + 59, 4, 24, 120]);
  const old = { ...now.seen, p: 3, b: 16 };   // (written when a fix's pages and boxes were not counted)
  for (const seen of [old, now.seen]) {
    const less = box.chargeOf(st(15, { r: 1, p: 1, b: 8 }), price, seen);
    assert.deepEqual([less.fell, less.credits, less.flat], [true, JOB3 + 59, 139]);
    assert.ok(3 * less.pages + 2 * less.boxes + less.flat >= less.credits);
  }
  // a list v 1 has no fixes: nothing of them is counted
  assert.deepEqual(box.unitsOf({ ...box.zeroCounts(), rd: { app: 2, agent: 0, me: 0, choose: 0 }, fix: { r: 1, p: 1, b: 8 } }, box.priceList({ PRICE_LIST: "1" })), { pages: 2, boxes: 0 });
});

test("two fixes one after the other each count once, whatever the order their deliveries come in", async () => {
  const w = await makeWorld({ env: V2 });
  const { ch, gpu } = await lettered(w);
  assert.equal((await fixTask(w, ch, UNITS, fixOf(1, 8))).status, 200);
  const a = w.modal.tasks.at(-1);
  const b2 = await fixTask(w, ch, { page: "002", units: [{ id: 1, tr: "made-up" }] }, fixOf(1, 5));
  let b = null;
  if (b2.status === 200) b = w.modal.tasks.at(-1);   // (the Worker took both: each holds its own)
  await gpu.run(a, { fix: { p: 1, b: 8 } });
  await detail(w, ch);
  if (!b) {
    assert.equal((await fixTask(w, ch, { page: "002", units: [{ id: 1, tr: "made-up" }] }, fixOf(1, 5))).status, 200);
    b = w.modal.tasks.at(-1);
  }
  await gpu.run(b, { fix: { p: 1, b: 5 } });
  await gpu.run(a, { fix: { p: 1, b: 8 } });   // the first one again, late
  await detail(w, ch);
  assert.deepEqual([used(w, ch.id), held(w, ch.id)], [JOB3 + 59 + 53, 0]);
  assert.equal(check(w).c4, 0);
});

test("a fix refused before any write, or failed on our side, gives its hold back; the Worker's own checks", async () => {
  const w = await makeWorld({ env: V2 });
  const { ch, gpu } = await lettered(w);
  // the GPU job counts more than the numbers held: quote_changed, nothing counted
  assert.equal((await fixTask(w, ch, UNITS, fixOf(1, 8))).status, 200);
  await gpu.run(undefined, { fix: { p: 1, b: 9 } });
  let d = await detail(w, ch);
  assert.deepEqual([d.error_code, used(w, ch.id), held(w, ch.id)], ["quote_changed", JOB3, 0]);
  // no fix where one is needed: quote_needed
  assert.equal((await fixTask(w, ch, UNITS, null)).status, 200);
  await gpu.run(undefined, { fix: { p: 1, b: 8 } });
  d = await detail(w, ch);
  assert.deepEqual([d.error_code, used(w, ch.id), held(w, ch.id)], ["quote_needed", JOB3, 0]);
  // the sealed numbers differ from the clear ones: quote_changed
  assert.equal((await fixTask(w, ch, UNITS, fixOf(1, 8), { sealedFix: { p: 1, b: 7 } })).status, 200);
  await gpu.run(undefined, { fix: { p: 1, b: 7 }, sealedFix: { p: 1, b: 7 } });
  d = await detail(w, ch);
  assert.deepEqual([d.error_code, used(w, ch.id), held(w, ch.id)], ["quote_changed", JOB3, 0]);
  // failed on our side
  assert.equal((await fixTask(w, ch, UNITS, fixOf(1, 8))).status, 200);
  await gpu.run(undefined, { fix: { p: 1, b: 8 }, failEdit: true });
  d = await detail(w, ch);
  assert.deepEqual([d.error_code, used(w, ch.id), held(w, ch.id)], ["internal", JOB3, 0]);
  // the Worker: a price that is not fix + read x p + box x b -> 409 quote_changed with its own numbers, nothing held
  const r = await fixTask(w, ch, UNITS, { p: 1, b: 8, credits: 58 });
  assert.deepEqual([r.status, r.data.code, r.data.p, r.data.b, r.data.credits, held(w, ch.id)], [409, "quote_changed", 1, 8, 59, 0]);
  // malformed, or with a continue: 400 bad_fix
  for (const bad of [{ p: 1, b: 8 }, { p: -1, b: 8, credits: 37 }, { p: 1.5, b: 8, credits: 59 }, "x"]) {
    const env = await sealFor(w, ch, "edit", UNITS);
    const q = await w.call("POST", `/api/projects/${ch.id}/edit`, { body: { envelope: env, fix: bad } });
    assert.deepEqual([q.status, q.data.code], [400, "bad_fix"], JSON.stringify(bad));
  }
  const env = await sealFor(w, ch, "continue", {});
  const q = await w.call("POST", `/api/projects/${ch.id}/resume`, { body: { envelope: env, fix: fixOf(1, 8) } });
  assert.deepEqual([q.status, q.data.code], [400, "bad_fix"]);
});

test("a list v 1 project keeps its list after the switch to v 2: bx 1, no setup, no fix (400 bad_fix)", async () => {
  const w = await makeWorld({ env: V1 });
  const { ch, gpu } = await lettered(w);
  assert.deepEqual([row(w, ch.id).price.v, used(w, ch.id)], [1, 28], "3 x 3 + 16 boxes + 3 signs counted twice");
  w.env.PRICE_LIST = "2";
  const r = await fixTask(w, ch, UNITS, fixOf(1, 8));
  assert.deepEqual([r.status, r.data.code], [400, "bad_fix"]);
  assert.equal((await fixTask(w, ch, UNITS, null)).status, 200);
  assert.equal(w.modal.tasks.at(-1).bx, 1);
  await gpu.run();
  const d = await detail(w, ch);
  assert.deepEqual([d.box.price.setup, d.box.price.fix, used(w, ch.id)], [undefined, undefined, 28]);
  // a new project now gets list 2
  const p = await started(w);
  assert.deepEqual([row(w, p.ch.id).price.v, w.modal.tasks.at(-1).bx], [2, 2]);
});

test("the free plan of pricing v2: 300 credits a month, 20 tasks a day (wrangler.toml), and the limit counts every task", async () => {
  const toml = readFileSync(new URL("../wrangler.toml", import.meta.url), "utf8");
  for (const [k, v] of [["PRICE_LIST", "2"], ["PRICE_BOX_CREDITS", "2"], ["PRICE_ART_BOXES", "1"], ["PRICE_SETUP_CREDITS", "80"],
    ["PRICE_FIX_CREDITS", "40"], ["FREE_CREDITS_PER_MONTH", "300"], ["LIMIT_FREE_TASKS_PER_DAY", "20"]])
    assert.match(toml, new RegExp(`^${k} = "${v}"`, "m"), k);
  assert.equal(limitsFrom({ LIMIT_FREE_TASKS_PER_DAY: "20" }).free.tasksPerDay, 20);
  const w = await makeWorld({ env: { ...V2, LIMIT_FREE_TASKS_PER_DAY: "2" } });
  const { ch, gpu } = await lettered(w);   // a start and a confirm: the day's 2 tasks
  const r = await fixTask(w, ch, UNITS, fixOf(1, 8));
  assert.deepEqual([r.status, r.data.code, held(w, ch.id)], [429, "too_many_tasks", 0]);
  assert.equal(gpu.runs, 2);
});
