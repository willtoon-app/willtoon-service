// SPDX-License-Identifier: AGPL-3.0-only
// The box rule's paid edit (src/box.js, the header's last part; src/projects.js boxTask; CONTRACT §5.2): the first
// BOX_FREE_ADD added boxes of a page are free; a box added beyond a page's room, or a kept line set to be lettered, is
// paid: the page prices it from the view's `extra`, sends extra {n, credits} beside the envelope, the Worker holds that
// and the GPU job (the model of testlib/box_gpu.mjs) letters it only when n is its own count. Also L1: the limit's
// budget a start holds counts as held for the other projects (409 credits_held, not 402). Made-up projects only.
import "../testlib/webcrypto.mjs";
import { test } from "node:test";
import assert from "node:assert/strict";
import { makeWorld, newProject, sendTask, sealFor, statusWrites, pics, USER, shownNext } from "../testlib/world.mjs";
import { BoxGpu, FREE_ADD } from "../testlib/box_gpu.mjs";
import { checkExtra, extraHold, extraTerms, extraCounts, credits, sumOf, priceList, zeroCounts, BOX_MAX } from "../src/box.js";

const ON = { BOX_BILLING: "1" };
let seq = 58000;
// list 2's setup (80) and 2-credit boxes: a new account's 100 free credits pay one small project, not a suite of them
const buy = (w, n) => w.supa.tables.credits_ledger.push({ id: ++seq, user_id: USER, delta: n, reason: "purchase:polar",
  ref: `polar:ord_${seq}`, lot: `polar:ord_${seq}`, job_id: null, created_at: new Date(w.now).toISOString() });
const HY4 = { ...ON, HY4_TRANSLATOR: "1", PRICE_HY4_PCT: "50" };
const job = (w, id) => w.supa.tables.jobs.find((j) => j.id === id);
const held = (w, id) => (job(w, id) ? job(w, id).free_held + job(w, id).paid_held : 0);
const used = (w, id) => (job(w, id) ? job(w, id).free_used + job(w, id).paid_used : 0);
const row = (w, id) => w.r2.json(`u/${USER}/jobs.json`).find((r) => r.id === id);
const check = (w, free = 100) => w.supa._billingCheck({ p_free_per_month: free, p_since: "2026-11-01T00:00:00.000Z", p_keep_days: 14, p_read: 3, p_box: 2 });
const detail = async (w, ch) => (await w.call("GET", `/api/projects/${ch.id}`)).data;
const setLimit = (w, n) => w.call("PUT", "/api/settings", { body: { form: { quote_limit: n } } });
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
const PAGES3 = [{ t: 8, s: 1 }, { t: 5, s: 0 }, { t: 0, s: 2 }];   // 16 boxes, 3 signs: reading 9, boxes 19 credits
const ADD = { page: "001", addbox: { box: [20, 30, 140, 90], tr: "made-up" } };

async function started(w, pages, o = {}, skipBuy = false) {
  if (!skipBuy) buy(w, 200);
  const ch = await newProject(w, { files: pics(pages.length), options: { src: "ja", dst: "ko" }, ...o });
  assert.ok(ch.id, JSON.stringify(ch.create && ch.create.data));
  const s = await sendTask(w, ch, "start", { title: "made-up" });
  assert.equal(s.status, 200, JSON.stringify(s.data));
  return { ch, gpu: new BoxGpu(w, ch, pages, { hy4: (o.options || {}).translator === "hy4" }) };
}
async function confirmShown(w, ch) {
  const q = (await detail(w, ch)).box.quote;
  assert.ok(q, "a quote is shown");
  return w.call("POST", `/api/projects/${ch.id}/resume`,
    { body: { envelope: await sealFor(w, ch, "continue", { quote: { n: q.n, a: q.a } }), quote: { n: q.n, a: q.a, credits: q.credits } } });
}
/** A project lettered to the end (start, quote, confirm, run). */
async function lettered(w, pages, o = {}, skipBuy = false) {
  const p = await started(w, pages, o, skipBuy);
  await p.gpu.run();
  assert.equal((await confirmShown(w, p.ch)).status, 200);
  await p.gpu.run();
  assert.equal((await detail(w, p.ch)).state, "done");
  return p;
}
/** An edit with a clear `extra` beside its envelope (extra undefined: a plain edit). fields: the sealed ones. */
async function edit(w, ch, fields, extra, envelope = null) {
  const sealed = extra && Number.isSafeInteger(extra.n) ? { ...fields, extra_ok: { n: extra.n } } : fields;
  const env = envelope || (await sealFor(w, ch, "edit", sealed));
  const r = await w.call("POST", `/api/projects/${ch.id}/edit`, { body: { envelope: env, ...(extra !== undefined ? { extra } : {}) } });
  return { ...r, envelope: env };
}
/** What the page computes from the view for k boxes (box.extra): the credits to send. */
const shownHold = (box, k) => Math.max(0, Math.ceil((box.extra.base + box.extra.per * k) / 100) - box.credits);

test("the paid edit's price: extraHold = what k more boxes cost less what was charged; the view's terms give the same number", () => {
  const prices = [priceList({ PRICE_LIST: "2" }), priceList({ PRICE_LIST: "2", PRICE_HY4_PCT: "50" }), priceList({ PRICE_LIST: "2", PRICE_HY4_PCT: "37", PRICE_BOX_CREDITS: "2", PRICE_ART_BOXES: "3" })];
  let seed = 7;
  const rnd = (n) => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed % n; };
  for (let i = 0; i < 400; i++) {
    const price = prices[i % prices.length];
    const n = rnd(40), a = Math.min(rnd(6), n), rd = 1 + rnd(9);
    const hn = rnd(n + 1), ha = Math.min(rnd(a + 1), hn);
    const z3 = (x) => ({ app: x, agent: 0, me: 0 });
    const z4 = (x) => ({ app: x, agent: 0, me: 0, choose: 0 });
    const bx = { v: 1, rd: z4(rd), q: z4(n), qa: z4(a), ok: z3(n), oka: z3(a), n: z3(n), a: z3(a), hy4: { rd: rnd(rd + 1), n: hn, a: ha, rf: 0 }, rf: 0 };
    for (const hy4 of [false, true]) {
      const paid = credits(extraCounts(bx, price, 0, hy4), price) - rnd(3);
      const t = extraTerms(bx, price, hy4);
      assert.equal(t.per, price.box * (hy4 ? price.pct.hy4 : 100));
      for (const k of [1, 2, 3, 7, 25]) {
        const h = extraHold(bx, price, k, hy4, paid);
        assert.equal(h, Math.max(0, Math.ceil((t.base + t.per * k) / 100) - paid), JSON.stringify({ bx, hy4, k, paid }));
        assert.equal(h, Math.max(0, credits(extraCounts(bx, price, k, hy4), price) - paid));
      }
    }
  }
  assert.equal(sumOf(zeroCounts(), prices[0]), 0);
  assert.deepEqual([checkExtra({ n: 1, credits: 0 }), checkExtra({ credits: 4, n: 3 })], [{ n: 1, credits: 0 }, { n: 3, credits: 4 }]);
  for (const bad of [null, 5, "x", [], {}, { n: 1 }, { n: 0, credits: 1 }, { n: -1, credits: 1 }, { n: 1.5, credits: 1 }, { n: 1, credits: -1 },
    { n: 1, credits: "1" }, { n: 1, credits: 1, a: 0 }, { n: BOX_MAX + 1, credits: 1 }, { n: 1, credits: BOX_MAX * 1000 + 1 }])
    assert.equal(checkExtra(bad), null, JSON.stringify(bad));
});

test("3 added boxes lettered and taken away (➖ / ↶) keep their places used: the next one is paid (as tests/test_deploy_box_freeadd.py)", async () => {
  const w = await makeWorld({ env: ON });
  const { ch, gpu } = await lettered(w, PAGES3);
  let d = await detail(w, ch);
  const c0 = d.box.credits, pg = gpu.pages[0];
  for (let k = 1; k <= FREE_ADD; k++) {
    assert.equal((await edit(w, ch, ADD)).status, 200);
    await gpu.run(undefined, { add: 0 });
  }
  assert.deepEqual([pg.hand, pg.fu, pg.held, gpu.over(pg, true)], [3, 3, 3, 1], "3 free boxes lettered: their places used");
  for (let k = 1; k <= FREE_ADD; k++) {   // ➖ each (a free edit: the model takes the box away when the task runs)
    assert.equal((await sendTask(w, ch, "edit", { page: "001" })).status, 200);
    await gpu.run(undefined, { edit: (pages) => assert.ok(gpu.removeAdded(pages[0])) });
  }
  d = await detail(w, ch);
  assert.deepEqual([pg.hand, pg.fu, pg.held, d.box.credits, used(w, ch.id)], [0, 3, 0, c0, c0], "the boxes gone, their places stay used, nothing billed");
  assert.equal(gpu.over(pg, true), 1, "a new box is beyond the room (the old rule: 0, free again)");
  assert.equal((await edit(w, ch, ADD)).status, 200);
  await gpu.run(undefined, { add: 0 });
  d = await detail(w, ch);
  assert.deepEqual([d.note_code, d.error_code, d.box.credits, pg.hand], ["edit_failed", "quote_needed", c0, 0], "without a price: refused");
  const ok = await edit(w, ch, ADD, { n: 1, credits: shownHold(d.box, 1) });
  assert.deepEqual([ok.status, ok.data.held], [200, 2]);
  await gpu.run(undefined, { add: 0 });
  d = await detail(w, ch);
  assert.deepEqual([d.state, d.error_code, d.box.credits, used(w, ch.id), held(w, ch.id), pg.hand, pg.fu, pg.held], ["done", "", c0 + 2, c0 + 2, 0, 1, 3, 0],
    "the paid edit: billed 2, it holds no place");
  assert.equal(check(w).ok, true, JSON.stringify(check(w)));
});

test("a paid added box taken away keeps its confirmed place used: the next new box is paid again; a lettered line kept as drawn and un-kept is free (as tests/test_deploy_box_x1.py)", async () => {
  const w = await makeWorld({ env: ON });
  const { ch, gpu } = await lettered(w, [{ t: 2, s: 0 }]);   // reading 3 + 2 boxes
  const pg = gpu.pages[0];
  let d = await detail(w, ch);
  assert.deepEqual([d.box.credits, pg.conf, pg.lu, pg.inl], [87, 2, 2, 2], "the 2 confirmed places used by the lettered lines");
  for (let k = 1; k <= FREE_ADD; k++) {
    assert.equal((await edit(w, ch, ADD)).status, 200);
    await gpu.run(undefined, { add: 0 });
  }
  d = await detail(w, ch);
  assert.equal((await edit(w, ch, ADD, { n: 1, credits: shownHold(d.box, 1) })).data.held, 2);
  await gpu.run(undefined, { add: 0 });
  d = await detail(w, ch);
  assert.deepEqual([d.box.credits, pg.hand, pg.conf, pg.lu, pg.inl, pg.hin], [89, 4, 3, 3, 3, 1], "the 4th paid: its place confirmed and used");
  assert.equal((await sendTask(w, ch, "edit", { page: "001" })).status, 200);   // ➖ the paid box (a free edit)
  await gpu.run(undefined, { edit: (pages) => assert.ok(gpu.removeAdded(pages[0], false)) });
  d = await detail(w, ch);
  assert.deepEqual([d.box.credits, pg.hand, pg.lu, pg.inl, gpu.over(pg, true)], [89, 3, 3, 2, 1],
    "the box gone, its place stays used: a new box is beyond the room (on 3713ead + FREEADD 0: the paid place refilled)");
  assert.equal((await edit(w, ch, ADD)).status, 200);
  await gpu.run(undefined, { add: 0 });
  d = await detail(w, ch);
  assert.deepEqual([d.note_code, d.error_code, d.box.credits, pg.hand], ["edit_failed", "quote_needed", 89, 3], "without a price: refused");
  assert.equal((await edit(w, ch, ADD, { n: 1, credits: shownHold(d.box, 1) })).data.held, 2);
  await gpu.run(undefined, { add: 0 });
  d = await detail(w, ch);
  assert.deepEqual([d.error_code, d.box.credits, used(w, ch.id), pg.conf, pg.lu, pg.inl], ["", 91, 91, 4, 4, 3], "with its price: billed 1, a place of its own");
  // a lettered line kept as drawn (free) keeps its place; set to be lettered again it takes it back: free
  assert.equal((await sendTask(w, ch, "edit", { page: "001" })).status, 200);
  await gpu.run(undefined, { edit: (pages) => assert.ok(gpu.keep(pages[0])) });
  assert.deepEqual([pg.kept, pg.keptIn, pg.inl, gpu.over(pg, false)], [1, 1, 2, 0], "kept: its place stays used, un-keeping it is free");
  assert.equal((await edit(w, ch, { page: "001", units: [{ id: 1, keep: false }] })).status, 200);
  await gpu.run(undefined, { unkeep: 0 });
  d = await detail(w, ch);
  assert.deepEqual([d.error_code, d.box.credits, pg.kept, pg.keptIn, pg.inl], ["", 91, 0, 0, 3], "un-kept: free, nothing billed");
  assert.equal(check(w).ok, true, JSON.stringify(check(w)));
});

test("the first 3 added boxes of a page are free; the 4th is paid: held as shown, the task carries it, settled at what it cost", async () => {
  const w = await makeWorld({ env: ON });
  const { ch, gpu } = await lettered(w, PAGES3);
  let d = await detail(w, ch);
  assert.deepEqual([d.box.credits, d.box.boxes, d.box.extra], [121, 16, { base: 12100, per: 200 }]);
  for (let k = 1; k <= FREE_ADD; k++) {
    const e = await edit(w, ch, ADD);
    assert.deepEqual([e.status, e.data.held, held(w, ch.id), job(w, ch.id).status], [200, undefined, 0, "settled"], `free box ${k}`);
    await gpu.run(undefined, { add: 0 });
    d = await detail(w, ch);
    assert.deepEqual([d.state, d.note_code, d.box.credits, used(w, ch.id), gpu.pages[0].done], ["done", "", 121, 121, 9], `free box ${k}`);
  }
  // the 4th without a price: the Worker sends it (it cannot know the page's count), the GPU job refuses it, nothing moves
  assert.equal((await edit(w, ch, ADD)).status, 200);
  await gpu.run(undefined, { add: 0 });
  d = await detail(w, ch);
  assert.deepEqual([d.state, d.note_code, d.error_code, d.box.credits, held(w, ch.id), used(w, ch.id)], ["done", "edit_failed", "quote_needed", 121, 0, 121]);
  // a price the page did not compute from the view: refused before the envelope is taken (it can be sent again)
  const wrong = await edit(w, ch, ADD, { n: 1, credits: 1 });
  assert.deepEqual([wrong.status, wrong.data.code, wrong.data.n, wrong.data.credits, held(w, ch.id)], [409, "quote_changed", 1, 2, 0]);
  const sent = w.modal.tasks.length;
  const ok = await edit(w, ch, ADD, { n: 1, credits: shownHold(d.box, 1) }, wrong.envelope);
  assert.deepEqual([ok.status, ok.data.held, held(w, ch.id), job(w, ch.id).status, w.modal.tasks.length], [200, 2, 2, "held", sent + 1]);
  assert.deepEqual([w.modal.tasks.at(-1).action, w.modal.tasks.at(-1).extra, w.modal.tasks.at(-1).bx], ["edit", { n: 1, credits: 2 }, 2]);
  assert.equal((await detail(w, ch)).box.extra, null, "busy: no price shown");
  await gpu.run(undefined, { add: 0 });
  d = await detail(w, ch);
  assert.deepEqual([d.state, d.box.credits, d.box.boxes, used(w, ch.id), held(w, ch.id), job(w, ch.id).status], ["done", 123, 17, 123, 0, "settled"]);
  assert.deepEqual([gpu.pages[0].conf, gpu.pages[0].done, gpu.pages[0].hand], [10, 10, 4]);
  // the 5th: paid again (the free ones are spent), the same price; a second delivery of its task bills it once
  const fifth = await edit(w, ch, ADD, { n: 1, credits: shownHold(d.box, 1) });
  assert.equal(fifth.data.held, 2);
  const t5 = w.modal.tasks.at(-1);
  await gpu.run(t5, { add: 0 });
  await gpu.run(t5, { add: 0 });
  d = await detail(w, ch);
  assert.deepEqual([d.box.credits, used(w, ch.id), gpu.pages[0].done], [125, 125, 11]);
  assert.equal(check(w).ok, true, JSON.stringify(check(w)));
});

test("a kept line set to be lettered beyond the room is paid; an extra on an edit with nothing to pay is refused by the GPU job", async () => {
  const w = await makeWorld({ env: ON });
  const { ch, gpu } = await lettered(w, [{ t: 4, s: 0, kept: 2 }]);   // reading 3 + 4 boxes; 2 lines kept as they are
  let d = await detail(w, ch);
  assert.deepEqual([d.box.credits, d.box.extra], [91, { base: 9100, per: 200 }]);
  const u = { page: "001", units: [{ id: 5, keep: false, tr: "made-up" }] };
  // without a price: refused by the GPU job; with one: held, lettered, billed
  assert.equal((await edit(w, ch, u)).status, 200);
  await gpu.run(undefined, { unkeep: 0 });
  assert.deepEqual([(await detail(w, ch)).error_code, gpu.pages[0].kept], ["quote_needed", 2]);
  const r = await edit(w, ch, u, { n: 1, credits: shownHold(d.box, 1) });
  assert.deepEqual([r.status, r.data.held], [200, 2]);
  await gpu.run(undefined, { unkeep: 0 });
  d = await detail(w, ch);
  assert.deepEqual([d.state, d.error_code, d.box.credits, used(w, ch.id), gpu.pages[0].kept], ["done", "", 93, 93, 1]);
  // a price for 2 boxes where the page needs 1: the GPU job's own count decides, nothing is billed, the hold comes back
  const two = await edit(w, ch, u, { n: 2, credits: shownHold(d.box, 2) });
  assert.deepEqual([two.status, two.data.held, held(w, ch.id)], [200, 4, 4]);
  const { logs } = await quiet(async () => {
    await gpu.run(undefined, { unkeep: 0 });
    d = await detail(w, ch);
  });
  assert.deepEqual([d.state, d.note_code, d.error_code, d.box.credits, used(w, ch.id), held(w, ch.id)], ["done", "edit_failed", "quote_changed", 93, 93, 0]);
  assert.deepEqual(logs.filter((l) => l.startsWith("alarm")), [], "a paid edit's refusal is no alarm (the page's count decides)");
  // a text edit with a price: nothing to pay, refused, the hold comes back
  const txt = await edit(w, ch, { page: "001", units: [{ id: 1, tr: "made-up" }] }, { n: 1, credits: 2 });
  assert.equal(txt.data.held, 2);
  await quiet(async () => {
    await gpu.run();
    d = await detail(w, ch);
  });
  assert.deepEqual([d.error_code, d.box.credits, used(w, ch.id), held(w, ch.id)], ["quote_changed", 93, 93, 0]);
  assert.equal(check(w).ok, true, JSON.stringify(check(w)));
});

test("a paid edit whose sealed n is not the clear one, or whose lettering fails: nothing billed, all of the hold back", async () => {
  const w = await makeWorld({ env: ON });
  const { ch, gpu } = await lettered(w, [{ t: 3, s: 0 }]);
  for (let k = 0; k < FREE_ADD; k++) {
    await edit(w, ch, ADD);
    await gpu.run(undefined, { add: 0 });
  }
  let d = await detail(w, ch);
  assert.deepEqual([d.box.credits, gpu.pages[0].hand], [89, 3]);
  await edit(w, ch, ADD, { n: 1, credits: shownHold(d.box, 1) });
  await quiet(() => gpu.run(undefined, { add: 0, sealedExtra: 2 }));
  d = (await quiet(() => detail(w, ch))).out;
  assert.deepEqual([d.error_code, d.box.credits, used(w, ch.id), held(w, ch.id), gpu.pages[0].hand], ["quote_changed", 89, 89, 0, 3]);
  await edit(w, ch, ADD, { n: 1, credits: shownHold(d.box, 1) });
  await gpu.run(undefined, { add: 0, failEdit: true });
  d = await detail(w, ch);
  assert.deepEqual([d.state, d.note_code, d.error_code, d.box.credits, used(w, ch.id), held(w, ch.id)], ["done", "edit_failed", "internal", 89, 89, 0]);
  assert.equal(check(w).ok, true, JSON.stringify(check(w)));
});

test("refused before anything is held: a bad extra, the wrong route, a page-rule project, a project at its quote or not finished", async () => {
  const w = await makeWorld({ env: ON });
  const { ch, gpu } = await started(w, PAGES3);
  await gpu.run();
  // at its quote: an extra is refused with the quote to confirm first (a plain edit is taken, as before)
  const q = (await detail(w, ch)).box;
  assert.deepEqual([q.extra, q.quote.n], [null, 16]);
  const atQuote = await edit(w, ch, ADD, { n: 1, credits: 2 });
  assert.deepEqual([atQuote.status, atQuote.data.code, atQuote.data.n, atQuote.data.credits], [409, "quote_needed", 16, 32]);
  for (const bad of [5, "x", [], {}, { n: 1 }, { n: 0, credits: 0 }, { n: 1, credits: 1, a: 0 }, { n: 1.5, credits: 1 }]) {
    const r = await edit(w, ch, ADD, bad);
    assert.deepEqual([r.status, r.data.code], [400, "bad_extra"], JSON.stringify(bad));
  }
  const resume = await w.call("POST", `/api/projects/${ch.id}/resume`, { body: { envelope: await sealFor(w, ch, "continue", {}), extra: { n: 1, credits: 1 } } });
  assert.deepEqual([resume.status, resume.data.code], [400, "bad_extra"]);
  const redo = await w.call("POST", `/api/projects/${ch.id}/redo`, { body: { envelope: await sealFor(w, ch, "redo", { page: "001", what: "translate" }), extra: { n: 1, credits: 1 } } });
  assert.deepEqual([redo.status, redo.data.code], [400, "bad_extra"]);
  // stopped before the end: not finished
  await confirmShown(w, ch);
  await gpu.run(undefined, { stopAfter: 1 });
  const nf = await edit(w, ch, ADD, { n: 1, credits: 2 });
  assert.deepEqual([nf.status, nf.data.code, (await detail(w, ch)).box.extra], [409, "not_finished", null]);
  // a lettered project that waits for something else than its quote (no state of the box rule: defence in depth)
  const w3 = await makeWorld({ env: ON });
  const l3 = await lettered(w3, PAGES3);
  w3.advance(5);
  const st3 = w3.r2.json(`ch/${USER}/${l3.ch.id}/status.json`);
  await statusWrites(w3, l3.ch.id, { ...st3, state: "awaiting", note_code: "await_agent", updated: w3.now / 1000 });
  const wl = await edit(w3, l3.ch, ADD, { n: 1, credits: 2 });
  assert.deepEqual([wl.status, wl.data.code, (await detail(w3, l3.ch)).box.extra], [409, "not_finished", null]);
  // a project of the page rule knows no extra
  const off = await makeWorld();
  const pc = await newProject(off, { files: pics(1) });
  await sendTask(off, pc, "start", { title: "made-up" });
  off.advance(5);
  await statusWrites(off, pc.id, { state: "done", n_pages: 1, n_done: 1, rev: 5 });
  const pr = await off.call("POST", `/api/projects/${pc.id}/edit`, { body: { envelope: await sealFor(off, pc, "edit", ADD), extra: { n: 1, credits: 1 } } });
  assert.deepEqual([pr.status, pr.data.code], [400, "bad_task_kind"]);
  assert.deepEqual([held(w, ch.id), w.supa.tables.credits_ledger.filter((l) => l.job_id === ch.id && l.ref.startsWith("hold")).length], [0, 2]);
});

test("a paid edit the account cannot pay: 402, nothing held, no task", async () => {
  const w = await makeWorld({ env: { ...ON, FREE_CREDITS_PER_MONTH: "121" } });
  const { ch, gpu } = await lettered(w, PAGES3, {}, true);
  for (let k = 0; k < FREE_ADD; k++) {
    await edit(w, ch, ADD);
    await gpu.run(undefined, { add: 0 });
  }
  const sent = w.modal.tasks.length;
  const r = await edit(w, ch, ADD, { n: 1, credits: 2 });
  assert.deepEqual([r.status, r.data.code, r.data.credits, r.data.available, held(w, ch.id), w.modal.tasks.length], [402, "not_enough_credits", 2, 0, 0, sent]);
  assert.equal(check(w, 121).ok, true, JSON.stringify(check(w, 121)));
});

test("Hy4: a paid box at Hy4's rate, one that costs nothing more after the rounding holds nothing; after a switch to Gemma 4 the app's rate", async () => {
  // (25 %, 6 + 5 boxes: under list 2 a box at 50 % is a whole credit, so no box would cost nothing after the rounding)
  const w = await makeWorld({ env: { ...HY4, PRICE_HY4_PCT: "25" } });
  const { ch, gpu } = await lettered(w, [{ t: 6, s: 0 }, { t: 5, s: 0 }], { options: { src: "ja", dst: "ko", translator: "hy4" } });
  let d = await detail(w, ch);
  assert.deepEqual([d.box.credits, d.box.extra], [87, { base: 8700, per: 50 }]);   // ceil((6 + 22) x 25 %) = ceil(7.0) = 7, + 80
  for (const pg of [0, 1]) for (let k = 0; k < FREE_ADD; k++) {
    await edit(w, ch, { ...ADD, page: `00${pg + 1}` });
    await gpu.run(undefined, { add: pg });
  }
  d = await detail(w, ch);
  const h1 = shownHold(d.box, 1);
  const a = await edit(w, ch, ADD, { n: 1, credits: h1 });
  assert.deepEqual([h1, a.data.held, held(w, ch.id)], [1, 1, 1]);   // ceil(7.5) - 7
  await gpu.run(undefined, { add: 0 });
  d = await detail(w, ch);
  assert.deepEqual([d.box.credits, used(w, ch.id), gpu.bx().hy4.n], [88, 88, 12]);
  // ceil(8.0) - 8 = 0: no hold, the box is still the edit's, the charge stays as it was
  const h2 = shownHold(d.box, 1);
  const b = await edit(w, ch, { ...ADD, page: "002" }, { n: 1, credits: h2 });
  assert.deepEqual([h2, b.status, b.data.held, held(w, ch.id), job(w, ch.id).status, w.modal.tasks.at(-1).extra], [0, 200, 0, 0, "settled", { n: 1, credits: 0 }]);
  const { logs } = await quiet(async () => {
    await gpu.run(undefined, { add: 1 });
    d = await detail(w, ch);
  });
  assert.deepEqual([d.box.credits, used(w, ch.id), gpu.bx().n.app, logs.filter((l) => l.startsWith("alarm"))], [88, 88, 13, []]);
  assert.equal(check(w).ok, true, JSON.stringify(check(w)));
});

test("Hy4 lettered a page, Gemma 4 the rest after a switch: the boxes confirmed at Hy4's rate keep it (rule c), a paid box after the switch costs the app's rate", async () => {
  const w = await makeWorld({ env: HY4 });
  const { ch, gpu } = await started(w, [{ t: 6, s: 0 }, { t: 6, s: 0 }], { options: { src: "ja", dst: "ko", translator: "hy4" } });
  await gpu.run();
  await confirmShown(w, ch);
  await gpu.run(undefined, { failAfter: 1 });
  const s = await w.call("POST", `/api/projects/${ch.id}/resume`, { body: { envelope: await sealFor(w, ch, "continue", {}), translator: "gemma", next: await shownNext(w, ch, undefined, "next_switch") } });
  assert.equal(s.status, 200, JSON.stringify(s.data));
  await gpu.run();
  let d = await detail(w, ch);
  // the start + the confirmed quote: the 6 boxes Gemma 4 lettered were confirmed at Hy4's rate. (6 + 24) x 50 % + 80
  assert.deepEqual([d.state, d.box.credits, d.box.extra, row(w, ch.id).hy4_ok], ["done", 95, { base: 9500, per: 200 }, { n: 12, a: 0 }]);
  for (let k = 0; k < FREE_ADD; k++) {
    await edit(w, ch, ADD);
    await gpu.run(undefined, { add: 0 });
  }
  const r = await edit(w, ch, ADD, { n: 1, credits: shownHold(await detail(w, ch).then((x) => x.box), 1) });
  assert.equal(r.data.held, 2);
  const { logs } = await quiet(async () => {
    await gpu.run(undefined, { add: 0 });
    d = await detail(w, ch);
  });
  // the 12 boxes confirmed at Hy4's rate stay at it (the GPU job's hn counts the 6 Hy4 lettered), the paid one is the
  // app's: 95 + 2 = 97, within the hold
  assert.deepEqual([d.box.credits, used(w, ch.id), gpu.bx().hy4.n, gpu.pages[0].hn, logs.filter((l) => l.startsWith("alarm"))], [97, 97, 6, 6, []]);
  assert.equal(check(w).ok, true, JSON.stringify(check(w)));
});

test("L1: the limit's budget a start holds counts as held for the other projects: 409 credits_held, not 402 buy credits", async () => {
  const w = await makeWorld({ env: { ...ON, FREE_CREDITS_PER_MONTH: "216" } });
  await setLimit(w, 60);
  const a = await newProject(w, { files: pics(3) });
  const env = await sealFor(w, a, "start", { title: "made-up", quote_auto: 60 });
  const s = await w.call("POST", `/api/projects/${a.id}/start`, { body: { envelope: env, quote_auto: 60, next: await shownNext(w, a) } });
  assert.deepEqual([s.status, s.data.auto, held(w, a.id), row(w, a.id).auto], [200, 60, 149, 60]);
  const listed = (await w.call("GET", "/api/projects")).data.jobs.find((j) => j.id === a.id);
  assert.equal(listed.auto, undefined, "the mark is the Worker's own");
  // B reads 5 pages (95): 61 left, 150 of them held as A's budget -> held, they come back
  const b = await newProject(w, { files: pics(5) });
  assert.deepEqual([b.create.status, b.create.data.code, b.create.data.credits, b.create.data.available, b.create.data.held], [409, "credits_held", 95, 67, 60]);
  // more than even the budget would cover: 402 as before
  const c = await newProject(w, { files: pics(16) });
  assert.deepEqual([c.create.status, c.create.data.code], [402, "not_enough_credits"]);
  // A ends (the limit confirmed its quote): settled, the mark goes with the hold, B fits
  const gpu = new BoxGpu(w, a, PAGES3);
  await gpu.run();
  const d = await detail(w, a);
  assert.deepEqual([d.state, used(w, a.id), held(w, a.id), row(w, a.id).auto], ["done", 121, 0, 0]);
  const b2 = await newProject(w, { files: pics(5) });
  assert.ok(b2.id, JSON.stringify(b2.create && b2.create.data));
  // a known-count project holding the reading alone (no budget) is not "held, comes back": 402
  const v = await makeWorld({ env: { ...ON, FREE_CREDITS_PER_MONTH: "89" } });
  const p = await newProject(v, { files: pics(3) });
  await sendTask(v, p, "start", { title: "made-up" });
  assert.equal(row(v, p.id).auto, 0);
  const q = await newProject(v, { files: pics(5) });
  assert.deepEqual([q.create.status, q.create.data.code], [402, "not_enough_credits"]);
  assert.equal(check(w, 216).ok, true, JSON.stringify(check(w, 216)));
});

test("L1: a start with a budget whose task cannot be sent gives the hold and its mark back; a start again without a budget has none", async () => {
  const w = await makeWorld({ env: { ...ON, FREE_CREDITS_PER_MONTH: "120" } });
  await setLimit(w, 120);
  const a = await newProject(w, { files: pics(3) });
  const body = async (n) => ({ envelope: await sealFor(w, a, "start", { title: "made-up", quote_auto: n }), quote_auto: n, next: await shownNext(w, a) });
  const b30 = await body(30);
  w.modal.fail = true;
  const saved = console.error;
  console.error = () => {};
  let s;
  try {
    s = await w.call("POST", `/api/projects/${a.id}/start`, { body: b30 });
  } finally {
    console.error = saved;
    w.modal.fail = false;
  }
  assert.deepEqual([s.status, held(w, a.id), row(w, a.id).held, row(w, a.id).auto], [502, 0, false, 0]);
  const s2 = await w.call("POST", `/api/projects/${a.id}/start`, { body: await body(0) });
  assert.deepEqual([s2.status, held(w, a.id), row(w, a.id).auto], [200, 89, 0]);
  // its reading alone is no budget that comes back: a project that does not fit is told to buy credits
  const b = await newProject(w, { files: pics(15) });
  assert.deepEqual([b.create.status, b.create.data.code], [402, "not_enough_credits"]);
  assert.equal(check(w, 120).ok, true, JSON.stringify(check(w, 120)));
});

test("L1: a budget that rests at its quote comes back at the settle, and the mark with it", async () => {
  const w = await makeWorld({ env: { ...ON, FREE_CREDITS_PER_MONTH: "100" } });
  await setLimit(w, 5);
  const a = await newProject(w, { files: pics(3) });
  const s = await w.call("POST", `/api/projects/${a.id}/start`, { body: { envelope: await sealFor(w, a, "start", { title: "made-up", quote_auto: 5 }), quote_auto: 5, next: await shownNext(w, a) } });
  assert.deepEqual([s.status, held(w, a.id), row(w, a.id).auto], [200, 94, 5]);
  const gpu = new BoxGpu(w, a, PAGES3);
  await gpu.run();   // 19 credits of boxes: above the budget, it rests at its quote
  const d = await detail(w, a);
  assert.deepEqual([d.state, d.note_code, used(w, a.id), held(w, a.id), row(w, a.id).auto], ["awaiting", "quote", 89, 0, 0]);
});

test("a write-off above the gross (a page's reading given back after it): the page's paid-edit price is the Worker's hold, never less", async () => {
  const w = await makeWorld({ env: ON });
  const { ch } = await lettered(w, PAGES3);
  assert.deepEqual([row(w, ch.id).billed, (await detail(w, ch)).box.extra], [{ c: 121, p: 3, b: 16, rc: 0, rp: 0 }, { base: 12100, per: 200 }]);
  // the state that edge leaves (the view is a function of the status and the row's record): page 3 marked failed (its
  // reading of 3 comes back: gross 28 - 3 = 25) after all 28 credits were written off (w 28 above the gross; net 0)
  const sk = `ch/${USER}/${ch.id}/status.json`, st = w.r2.json(sk);
  await w.r2.put(sk, JSON.stringify({ ...st, bx: { ...st.bx, rf: 1 } }));
  const rows = w.r2.json(`u/${USER}/jobs.json`);
  rows.find((r) => r.id === ch.id).billed = { c: 121, p: 3, b: 16, rc: 3, rp: 1, w: 121 };
  await w.r2.put(`u/${USER}/jobs.json`, JSON.stringify(rows));
  const d = await detail(w, ch);
  // base folds in only the write-off the net applied: gross less the reading given back (121 - 3 = 118), not all of w
  // (121, which would make it 0 and the page say 2)
  assert.deepEqual([d.box.credits, d.box.extra, row(w, ch.id).billed.w], [0, { base: 300, per: 200 }, 121]);
  const shown = shownHold(d.box, 1);
  assert.equal(shown, Math.max(0, credits(extraCounts(st.bx, priceList({ PRICE_LIST: "2" }), 1, false), priceList({ PRICE_LIST: "2" })) - 118));
  assert.equal(shown, 5);   // 123 - 118
  const e = await edit(w, ch, ADD, { n: 1, credits: shown });
  assert.deepEqual([e.status, e.data.code, e.data.held, held(w, ch.id), shown], [200, undefined, 5, 5, 5], JSON.stringify(e.data));
});
