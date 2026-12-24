// SPDX-License-Identifier: AGPL-3.0-only
// The box rule's limit, "don't ask up to N credits" (src/box.js "the limit"; CONTRACT §5.2): the account's saved
// form.quote_limit, the start's clear quote_auto beside the sealed one, the one hold (reading + budget), the task's clear
// `auto`, and the GPU job's own confirm at the quote point (the model of testlib/box_gpu.mjs). Also the price function
// the Worker and the GPU job share (test/box_price_vectors.json). Made-up projects only.
import "../testlib/webcrypto.mjs";
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { makeWorld, newProject, sendTask, sealFor, shownNext, pics, USER } from "../testlib/world.mjs";
import { BoxGpu } from "../testlib/box_gpu.mjs";
import { autoPrice, autoCost, autoOf, checkAuto, credits, zeroCounts, priceList, QUOTE_LIMIT_MAX } from "../src/box.js";

const ON = { BOX_BILLING: "1" };
let seq = 56000;
// list 2's setup makes the reading 89 (9 + 80) and the 16 boxes 32; a budget above the 100 free credits needs bought ones
const buy = (w, n) => w.supa.tables.credits_ledger.push({ id: ++seq, user_id: USER, delta: n, reason: "purchase:polar",
  ref: `polar:ord_${seq}`, lot: `polar:ord_${seq}`, job_id: null, created_at: new Date(w.now).toISOString() });
const V = JSON.parse(readFileSync(new URL("./box_price_vectors.json", import.meta.url), "utf8"));
const job = (w, id) => w.supa.tables.jobs.find((j) => j.id === id);
const held = (w, id) => (job(w, id) ? job(w, id).free_held + job(w, id).paid_held : 0);
const used = (w, id) => (job(w, id) ? job(w, id).free_used + job(w, id).paid_used : 0);
const check = (w, free = 100) => w.supa._billingCheck({ p_free_per_month: free, p_since: "2026-11-01T00:00:00.000Z", p_keep_days: 14, p_read: 3, p_box: 2 });
const detail = async (w, ch) => (await w.call("GET", `/api/projects/${ch.id}`)).data;
const setLimit = (w, n) => w.call("PUT", "/api/settings", { body: { form: { quote_limit: n } } });
const PAGES3 = [{ t: 8, s: 1 }, { t: 5, s: 0 }, { t: 0, s: 2 }];   // 16 boxes, 3 signs: reading 9, boxes 19 credits

/** A start with the limit: `clear` in the body beside the envelope, `sealed` in it (undefined: left out). */
async function startAuto(w, ch, clear, sealed = clear, envelope = null) {
  const env = envelope || (await sealFor(w, ch, "start", { title: "made-up", ...(sealed !== undefined ? { quote_auto: sealed } : {}) }));
  const next = await shownNext(w, ch);   // (point 1 A: the numbers the page showed)
  const r = await w.call("POST", `/api/projects/${ch.id}/start`, { body: { envelope: env, next, ...(clear !== undefined ? { quote_auto: clear } : {}) } });
  return { ...r, envelope: env };
}
/** A project of plain pictures started with the limit, and its GPU model. */
async function startedAuto(w, pages, clear, sealed = clear, o = {}) {
  const ch = await newProject(w, { files: pics(pages.length), options: { src: "ja", dst: "ko" }, ...o });
  assert.ok(ch.id, JSON.stringify(ch.create && ch.create.data));
  const s = await startAuto(w, ch, clear, sealed);
  assert.equal(s.status, 200, JSON.stringify(s.data));
  return { ch, s, gpu: new BoxGpu(w, ch, pages, { hy4: (o.options || {}).translator === "hy4" }) };
}

test("the limit's price function: the shared vectors, and the same number as credits() for a project this app translates alone", () => {
  assert.ok(V.v === 1 && V.price.length >= 100 && V.cost.length >= 60, "the vectors are there");
  for (const v of V.price) {
    assert.equal(autoPrice(v.p, v.rd, v.n, v.a), v.credits, JSON.stringify(v));
    // the Worker's own formula with the whole project at the project's rate (Hy4's part = all of it)
    const price = { v: 1, read: v.p.read, box: v.p.box, art: v.p.art, pct: { app: 100, agent: 100, me: 100, hy4: v.p.pct }, at: "prepared" };
    const c = zeroCounts();
    c.rd.app = v.rd;
    c.n.app = v.n;
    c.a.app = v.a;
    c.hy4 = { rd: v.rd, n: v.n, a: v.a };
    assert.equal(credits(c, price), v.credits, `credits() ${JSON.stringify(v)}`);
  }
  for (const v of V.cost) assert.equal(autoCost(v.p, v.rd, v.q, v.qa, v.n, v.a), v.cost, JSON.stringify(v));
  const p = priceList({ PRICE_LIST: "1", PRICE_HY4_PCT: "60" });
  assert.deepEqual([autoOf(p, false, 7), autoOf(p, true, 7)],
    [{ credits: 7, read: 3, box: 1, art: 2, pct: 100 }, { credits: 7, read: 3, box: 1, art: 2, pct: 60 }]);
  assert.deepEqual([checkAuto(undefined), checkAuto(null), checkAuto(0), checkAuto(QUOTE_LIMIT_MAX)], [0, 0, 0, QUOTE_LIMIT_MAX]);
  for (const bad of [-1, 1.5, "5", QUOTE_LIMIT_MAX + 1, true, {}, [], NaN]) assert.equal(checkAuto(bad), null, String(bad));
});

test("the setting: form.quote_limit, a whole number 0 … 1000000, saved with the other settings", async () => {
  const w = await makeWorld({ env: ON });
  const g0 = (await w.call("GET", "/api/settings")).data;
  assert.equal(g0.form.quote_limit, undefined, "left out = 0, always ask (GET is unchanged for everyone who never set it)");
  const r = await setLimit(w, 30);
  assert.equal(r.status, 200, JSON.stringify(r.data));
  assert.equal((await w.call("GET", "/api/settings")).data.form.quote_limit, 30);
  for (const bad of [-1, 1.5, "30", QUOTE_LIMIT_MAX + 1, true, null]) {
    const b = await setLimit(w, bad);
    assert.deepEqual([b.status, b.data.code], [400, "bad_setting"], `${bad}: ${JSON.stringify(b.data)}`);
  }
  assert.equal((await w.call("GET", "/api/settings")).data.form.quote_limit, 30, "a refused value changes nothing");
  assert.equal((await setLimit(w, 0)).status, 200);
  assert.equal((await w.call("GET", "/api/settings")).data.form.quote_limit, 0);
});

test("within the limit: one hold (reading + budget), the GPU job confirms by itself and letters in the same task; the rest comes back", async () => {
  const w = await makeWorld({ env: ON });
  buy(w, 200);
  await setLimit(w, 43);
  const { ch, s, gpu } = await startedAuto(w, PAGES3, 43);
  assert.equal(s.data.auto, 43, "the start's answer says the budget it held");
  assert.deepEqual([held(w, ch.id), w.modal.tasks.length], [132, 1], "the reading (89: 9 + 80 setup) and the budget (43) in one hold");
  assert.deepEqual(w.modal.tasks.at(-1).auto, { credits: 43, read: 3, box: 2, art: 1, pct: 100 });
  await gpu.run();
  assert.equal(gpu.byLimit, true);
  const d = await detail(w, ch);
  assert.deepEqual([d.state, d.note_code, d.box.quote, d.box.credits, used(w, ch.id), held(w, ch.id)], ["done", "", null, 121, 121, 0],
    "settled at what the counts cost (89 + 32), the unused budget back");
  assert.deepEqual([w.modal.tasks.length, d.box.next], [1, null], "no second task");
  assert.equal(check(w).ok, true, JSON.stringify(check(w)));
});

test("the edges: a quote of exactly the budget goes on; one credit above it rests at the quote, the budget comes back, the confirm is as always", async () => {
  const w = await makeWorld({ env: ON });
  buy(w, 200);
  await setLimit(w, 32);
  const a = await startedAuto(w, PAGES3, 32);
  await a.gpu.run();
  assert.deepEqual([(await detail(w, a.ch)).state, used(w, a.ch.id), held(w, a.ch.id)], ["done", 121, 0], "32 within 32");
  await setLimit(w, 31);
  const b = await startedAuto(w, PAGES3, 31);
  assert.equal(held(w, b.ch.id), 120);
  await b.gpu.run();
  assert.equal(b.gpu.byLimit, false);
  const d = await detail(w, b.ch);
  assert.deepEqual([d.state, d.note_code, d.box.quote.credits, used(w, b.ch.id), held(w, b.ch.id)], ["awaiting", "quote", 32, 89, 0],
    "32 above 31: it rests at its quote, the reading charged, the budget back");
  const q = d.box.quote;
  const c = await w.call("POST", `/api/projects/${b.ch.id}/resume`, { body: { envelope: await sealFor(w, b.ch, "continue", { quote: { n: q.n, a: q.a } }), quote: { n: q.n, a: q.a, credits: q.credits } } });
  assert.deepEqual([c.status, c.data.held], [200, 32]);
  await b.gpu.run();
  assert.deepEqual([(await detail(w, b.ch)).state, used(w, b.ch.id), held(w, b.ch.id)], ["done", 121, 0]);
  assert.equal(check(w).ok, true, JSON.stringify(check(w)));
});

test("lowered, never raised: the saved limit, the account and the sealed N each lower the budget; none saved = always ask", async () => {
  // the saved limit (one lowered in another session) wins over the N asked for
  const w = await makeWorld({ env: ON });
  buy(w, 200);
  await setLimit(w, 10);
  const a = await startedAuto(w, PAGES3, 30);
  assert.deepEqual([w.modal.tasks.at(-1).auto.credits, held(w, a.ch.id), a.s.data.auto], [10, 99, 10]);
  await a.gpu.run();
  assert.deepEqual([(await detail(w, a.ch)).box.quote.credits, used(w, a.ch.id), held(w, a.ch.id)], [32, 89, 0]);
  // nothing saved: no budget, no `auto`, the plain start
  const v = await makeWorld({ env: ON });
  const b = await startedAuto(v, PAGES3, 30);
  assert.deepEqual([w.modal.tasks.at(-1).auto !== undefined, v.modal.tasks.at(-1).auto, held(v, b.ch.id), b.s.data.auto], [true, undefined, 89, undefined]);
  // the account: what is left after the reading (100 free credits: 89 for the reading, 11 for the boxes)
  const x = await makeWorld({ env: { ...ON, FREE_CREDITS_PER_MONTH: "100" } });
  await setLimit(x, 30);
  const c = await startedAuto(x, PAGES3, 30);
  assert.deepEqual([x.modal.tasks.at(-1).auto.credits, held(x, c.ch.id)], [11, 100]);
  await c.gpu.run();
  assert.deepEqual([(await detail(x, c.ch)).state, used(x, c.ch.id), held(x, c.ch.id)], ["awaiting", 89, 0]);
  assert.equal(check(x).ok, true, JSON.stringify(check(x)));
  // the sealed N below the clear one (the GPU job takes the lower): it rests, and the hold above the sealed N comes back
  const y = await makeWorld({ env: ON });
  buy(y, 200);
  await setLimit(y, 30);
  const e = await startedAuto(y, PAGES3, 30, 5);
  assert.equal(held(y, e.ch.id), 119);
  await e.gpu.run(undefined, { sealedAuto: 5 });
  assert.deepEqual([e.gpu.byLimit, (await detail(y, e.ch)).state, used(y, e.ch.id), held(y, e.ch.id)], [false, "awaiting", 89, 0]);
  // no N sealed at all: the same
  const f = await startedAuto(y, PAGES3, 30, undefined);
  await f.gpu.run(undefined, { sealedAuto: 0 });
  assert.deepEqual([f.gpu.byLimit, (await detail(y, f.ch)).state, used(y, f.ch.id)], [false, "awaiting", 89]);
  assert.equal(check(y).ok, true, JSON.stringify(check(y)));
});

test("a quote_auto that is not a whole number 0 … 1000000, or above 0 for a project of the page rule: 400, nothing held, the envelope not used", async () => {
  const w = await makeWorld({ env: ON });
  buy(w, 200);
  await setLimit(w, 30);
  const ch = await newProject(w, { files: pics(3) });
  const envelope = await sealFor(w, ch, "start", { title: "made-up", quote_auto: 30 });
  for (const bad of [-1, 1.5, "30", QUOTE_LIMIT_MAX + 1, true, {}]) {
    const r = await startAuto(w, ch, bad, 30, envelope);
    assert.deepEqual([r.status, r.data.code], [400, "bad_quote_auto"], `${JSON.stringify(bad)}: ${JSON.stringify(r.data)}`);
  }
  assert.deepEqual([held(w, ch.id), w.modal.tasks.length], [0, 0]);
  const ok = await startAuto(w, ch, 30, 30, envelope);
  assert.equal(ok.status, 200, `the same envelope is taken afterwards (it was not used): ${JSON.stringify(ok.data)}`);
  assert.equal(held(w, ch.id), 119);
  // the page rule: no limit (0 is "always ask" and taken anywhere)
  const p = await makeWorld();
  const old = await newProject(p, { files: pics(2) });
  const r = await startAuto(p, old, 5);
  assert.deepEqual([r.status, r.data.code], [400, "bad_quote_auto"]);
  const z = await startAuto(p, old, 0, undefined);
  assert.equal(z.status, 200, JSON.stringify(z.data));
  assert.equal(p.modal.tasks.at(-1).auto, undefined);
});

test("an Hy4 project: the budget is priced at Hy4's rate (pct), reading and boxes alike", async () => {
  const w = await makeWorld({ env: { ...ON, HY4_TRANSLATOR: "1", PRICE_HY4_PCT: "45" } });
  buy(w, 200);
  await setLimit(w, 14);
  const hy4 = { options: { src: "ja", dst: "ko", translator: "hy4" } };
  // (45 %: at 50 % list 2's boxes are whole credits and the rounding edge is gone) reading 3 pages at 45 %: ceil(4.05)
  // = 5, + 80 setup = 85; with the 32 boxes ceil(45 % x 41) = ceil(18.45) = 19, + 80 = 99, so the boxes cost 14
  // (14.4 before the one rounding: the reading's rounding paid part of them)
  const a = await startedAuto(w, PAGES3, 14, 14, hy4);
  assert.deepEqual([w.modal.tasks.at(-1).auto, held(w, a.ch.id)], [{ credits: 14, read: 3, box: 2, art: 1, pct: 45 }, 99]);
  await a.gpu.run();
  assert.deepEqual([(await detail(w, a.ch)).state, used(w, a.ch.id), held(w, a.ch.id)], ["done", 99, 0]);
  await setLimit(w, 13);
  const b = await startedAuto(w, PAGES3, 13, 13, hy4);
  await b.gpu.run();
  assert.deepEqual([(await detail(w, b.ch)).state, used(w, b.ch.id), held(w, b.ch.id)], ["awaiting", 85, 0], "14 above 13: it asks");
  assert.equal(check(w).ok, true, JSON.stringify(check(w)));
});

test("a run that fails after the limit's confirm: the unfinished pages' reading comes back; ▶ Continue letters what was confirmed, charged once in total", async () => {
  const w = await makeWorld({ env: ON });
  buy(w, 200);
  await setLimit(w, 43);
  const { ch, gpu } = await startedAuto(w, PAGES3, 43);
  await gpu.run(undefined, { failAfter: 1 });   // page 1 lettered (8 boxes + 1 sign), then a fault on our side
  const d = await detail(w, ch);
  // the reading + setup (89) and page 1's boxes (9 x 2 = 18); pages 2 and 3 marked: their reading is not charged
  assert.deepEqual([d.state, d.box.failed_pages, used(w, ch.id), held(w, ch.id), d.box.quote], ["failed", 2, 101, 0, null]);
  assert.deepEqual(d.box.next, { credits: 20, up_to: null }, "▶ Continue: the confirmed boxes not lettered (7 x 2 = 14) and the reading back (2 x 3 = 6)");
  const c = await sendTask(w, ch, "continue");
  assert.deepEqual([c.status, c.data.held], [200, 20]);
  await gpu.run();
  assert.deepEqual([(await detail(w, ch)).state, used(w, ch.id), held(w, ch.id)], ["done", 121, 0], "121 in total, as without the failure");
  assert.equal(check(w).ok, true, JSON.stringify(check(w)));
});

test("a project of a known page count still refuses a start the account cannot read: the limit adds nothing to the reading's check", async () => {
  const w = await makeWorld({ env: { ...ON, FREE_CREDITS_PER_MONTH: "89" } });
  await setLimit(w, 30);
  const ch = await newProject(w, { files: pics(3) });
  const s = await startAuto(w, ch, 30);
  assert.equal(s.status, 200, JSON.stringify(s.data));
  assert.deepEqual([held(w, ch.id), w.modal.tasks.at(-1).auto, s.data.auto], [89, undefined, undefined], "nothing left after the reading: no budget");
});

test("another call of the account holds credits between the start's read of the balance and its hold: the reading alone is held, no budget", async () => {
  const w = await makeWorld({ env: { ...ON, FREE_CREDITS_PER_MONTH: "100" } });
  await setLimit(w, 30);
  const ch = await newProject(w, { files: pics(3) });
  const other = await newProject(w, { files: pics(1) });
  let once = true;
  w.supa.beforeRpc = async (table) => {   // a hold of 10 for the other project lands first (100 - 10 = 90: the reading 89 fits, 89 + 30 does not)
    if (!["rpc/hold_credits", "rpc/free_first_hold"].includes(table) || !once) return;   // (free_first_hold: the first free hold)
    once = false;
    w.supa.holdNamed({ p_user: USER, p_job: other.id, p_credits: 10, p_free_per_month: 100, p_since: "2026-11-01T00:00:00.000Z", p_engine: "a" });
  };
  const s = await startAuto(w, ch, 30);
  w.supa.beforeRpc = null;
  assert.equal(s.status, 200, `the start is not refused for its budget: ${JSON.stringify(s.data)}`);
  assert.deepEqual([held(w, ch.id), w.modal.tasks.at(-1).auto, s.data.auto], [89, undefined, undefined]);
  const { gpu } = { gpu: new BoxGpu(w, ch, PAGES3) };
  await gpu.run();
  assert.deepEqual([(await detail(w, ch)).state, used(w, ch.id), held(w, ch.id)], ["awaiting", 89, 0], "it rests at its quote");
  // and the other way round: a start the account cannot read even without a budget is refused as always, nothing held
  const v = await makeWorld({ env: { ...ON, FREE_CREDITS_PER_MONTH: "100" } });
  await setLimit(v, 30);
  const c2 = await newProject(v, { files: pics(3) });
  const o2 = await newProject(v, { files: pics(1) });
  let first = true;
  v.supa.beforeRpc = async (table) => {
    if (!["rpc/hold_credits", "rpc/free_first_hold"].includes(table) || !first) return;
    first = false;
    v.supa.holdNamed({ p_user: USER, p_job: o2.id, p_credits: 15, p_free_per_month: 100, p_since: "2026-11-01T00:00:00.000Z", p_engine: "a" });
  };
  const r = await startAuto(v, c2, 30);
  v.supa.beforeRpc = null;
  assert.deepEqual([r.status, r.data.code, held(v, c2.id), v.modal.tasks.length], [402, "not_enough_credits", 0, 0]);
  assert.equal(check(v).ok, true, JSON.stringify(check(v)));
});
