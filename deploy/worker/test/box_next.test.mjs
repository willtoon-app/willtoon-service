// SPDX-License-Identifier: AGPL-3.0-only
// Point 1 A of the box rule (phase 4): a start or a plain ▶ Continue of a box project holds only the numbers the page
// showed for it. It sends them back as the clear `next` {credits, up_to} (create's `start`, the view's `next`; the Hy4 ->
// Gemma 4 switch: the view's `next_switch`). When they are not what the Worker would hold now, or are left out, it
// answers 409 hold_changed with the current numbers and holds nothing; malformed ones are 400 bad_next before the
// envelope is taken. Made-up projects only.
import "../testlib/webcrypto.mjs";
import { test } from "node:test";
import assert from "node:assert/strict";
import { makeWorld, newProject, sendTask, sealFor, shownNext, pics, USER } from "../testlib/world.mjs";
import { BoxGpu } from "../testlib/box_gpu.mjs";
import { checkNext } from "../src/box.js";

const ON = { BOX_BILLING: "1" };
const job = (w, id) => w.supa.tables.jobs.find((j) => j.id === id);
const held = (w, id) => (job(w, id) ? job(w, id).free_held + job(w, id).paid_held : 0);
const used = (w, id) => (job(w, id) ? job(w, id).free_used + job(w, id).paid_used : 0);
const detail = async (w, ch) => (await w.call("GET", `/api/projects/${ch.id}`)).data;
const check = (w, free = 100) => w.supa._billingCheck({ p_free_per_month: free, p_since: "2026-11-01T00:00:00.000Z", p_keep_days: 14, p_read: 3, p_box: 2 });
const arch = (s) => [{ name: "c.cbz", bytes: new TextEncoder().encode(`made-up archive ${s}`), kind: "archive" }];
let seq = 54000;
// list 2's setup makes the first job dearer than the 100 free credits of a new account: bought credits pay the rest
const buy = (w, n) => w.supa.tables.credits_ledger.push({ id: ++seq, user_id: USER, delta: n, reason: "purchase:polar",
  ref: `polar:ord_${seq}`, lot: `polar:ord_${seq}`, job_id: null, created_at: new Date(w.now).toISOString() });
const PAGES3 = [{ t: 8, s: 1 }, { t: 5, s: 0 }, { t: 0, s: 2 }];
const BAD = [{ credits: 9 }, { up_to: null }, { credits: "9", up_to: null }, { credits: 9, up_to: "3" }, { credits: -1, up_to: null },
  { credits: 9.5, up_to: null }, { credits: 9, up_to: -1 }, { credits: 9, up_to: null, n: 1 }, [9, null], 9, "9", true];

test("checkNext: {credits, up_to}, whole numbers from 0, up_to null or a whole number, no other key", () => {
  assert.deepEqual(checkNext({ credits: 9, up_to: null }), { credits: 9, up_to: null });
  assert.deepEqual(checkNext({ up_to: 0, credits: 0 }), { credits: 0, up_to: 0 });
  for (const b of [...BAD, null, undefined, {}]) assert.equal(checkNext(b), null, JSON.stringify(b));
});

test("1 A start: left out, other credits or other up_to -> 409 hold_changed with the numbers, nothing held; malformed -> 400 before the envelope; the shown ones -> 200", async () => {
  const w = await makeWorld({ env: ON });
  const ch = await newProject(w, { files: pics(3) });
  assert.deepEqual(ch.create.data.start, { credits: 89, up_to: null });
  const envelope = await sealFor(w, ch, "start", { title: "made-up" });
  for (const bad of BAD) {
    const r = await sendTask(w, ch, "start", {}, { envelope, next: bad });
    assert.deepEqual([r.status, r.data.code], [400, "bad_next"], `${JSON.stringify(bad)}: ${JSON.stringify(r.data)}`);
  }
  for (const stale of [null, { credits: 88, up_to: null }, { credits: 90, up_to: null }, { credits: 89, up_to: 3 }, { credits: 89, up_to: 0 }]) {
    const r = await sendTask(w, ch, "start", { title: "made-up" }, { next: stale });
    assert.deepEqual([r.status, r.data.code, r.data.credits, r.data.up_to ?? null], [409, "hold_changed", 89, null], JSON.stringify(stale));
    assert.equal("up_to" in r.data, false, "a known count: the 409 leaves up_to out (error bodies carry numbers only); the page reads it as null");
  }
  assert.deepEqual([held(w, ch.id), w.modal.tasks.length, (await detail(w, ch)).state], [0, 0, "queued"], "nothing held, nothing sent");
  const ok = await sendTask(w, ch, "start", {}, { envelope, next: { credits: 89, up_to: null } });
  assert.equal(ok.status, 200, `the envelope of the 400s is still good: ${JSON.stringify(ok.data)}`);
  assert.deepEqual([held(w, ch.id), w.modal.tasks.length], [89, 1]);
  // a project of the page rule takes no `next` (400) and starts without it as before
  const p = await makeWorld({ env: {} });
  const old = await newProject(p, { files: pics(2) });
  const r = await sendTask(p, old, "start", { title: "made-up" }, { next: { credits: 2, up_to: null } });
  assert.deepEqual([r.status, r.data.code], [400, "bad_next"]);
  assert.equal((await sendTask(p, old, "start", { title: "made-up" }, { next: null })).status, 200);
  assert.equal(check(w).ok, true, JSON.stringify(check(w)));
});

test("1 A start of an unknown page count: the account changes between the view and the click -> 409 with the new pages and credits; those hold exactly that", async () => {
  const w = await makeWorld({ env: { ...ON, FREE_CREDITS_PER_MONTH: "100", LIMIT_FREE_JOBS_AT_ONCE: "2" } });
  buy(w, 100);
  const ch = await newProject(w, { files: arch("a"), pages: 3 });
  const shown = ch.create.data.start;
  assert.deepEqual([shown, (await detail(w, ch)).box.next], [{ credits: 200, up_to: 40 }, { credits: 200, up_to: 40 }]);
  const other = await newProject(w, { files: pics(1) });
  assert.equal((await sendTask(w, other, "start", {})).status, 200);   // holds 3: 117 left
  const r = await sendTask(w, ch, "start", {}, { next: shown });
  assert.deepEqual([r.status, r.data.code, r.data.credits, r.data.up_to, held(w, ch.id)], [409, "hold_changed", 116, 12, 0]);
  assert.deepEqual((await detail(w, ch)).box.next, { credits: 116, up_to: 12 }, "the view says the same");
  const ok = await sendTask(w, ch, "start", {}, { next: { credits: r.data.credits, up_to: r.data.up_to } });
  assert.deepEqual([ok.status, held(w, ch.id), w.modal.tasks.at(-1).max_pages], [200, 116, 12]);
  // the other way: credits come back between the view and the click (another archive read fewer pages than it held)
  const v = await makeWorld({ env: { ...ON, FREE_CREDITS_PER_MONTH: "100" } });
  buy(v, 100);
  const o2 = await newProject(v, { files: arch("b"), pages: 3 });
  const c = await newProject(v, { files: arch("d"), pages: 3 });   // (added while its hint's reading fits: create checks it)
  assert.equal(c.create.status, 200, JSON.stringify(c.create.data));
  assert.equal((await sendTask(v, o2, "start", {})).status, 200);   // holds 18: 2 left
  const short = (await detail(v, c)).box.next;
  assert.deepEqual(short, { credits: 89, up_to: 0 }, "not one page fits: up_to 0 with what the click needs");
  await new BoxGpu(v, o2, [{ t: 0, s: 0 }]).run();   // o2 read 1 page: 3 used, the rest of its hold back (117 left)
  const more = await sendTask(v, c, "start", {}, { next: short });
  assert.deepEqual([more.status, more.data.code, more.data.credits, more.data.up_to], [409, "hold_changed", 116, 12]);
  const ok2 = await sendTask(v, c, "start", {}, { next: { credits: 116, up_to: 12 } });
  assert.deepEqual([ok2.status, held(v, c.id)], [200, 116]);
  assert.equal(check(w).ok && check(v).ok, true, JSON.stringify([check(w), check(v)]));
});

test("1 A ▶ Continue: a stale or missing number is refused, the shown one holds exactly that; a confirm or an edit takes no `next`", async () => {
  // an archive started, never picked up (failed, nothing read): its ▶ Continue reads as many pages as fit, as a start
  const w = await makeWorld({ env: { ...ON, FREE_CREDITS_PER_MONTH: "100", LIMIT_FREE_JOBS_AT_ONCE: "2" } });
  buy(w, 100);
  const ch = await newProject(w, { files: arch("c"), pages: 3 });
  assert.equal((await sendTask(w, ch, "start", {})).status, 200);
  w.advance(36 * 60);
  const shown = (await detail(w, ch)).box.next;
  assert.deepEqual([(await detail(w, ch)).state, used(w, ch.id), shown], ["failed", 0, { credits: 200, up_to: 40 }]);
  const other = await newProject(w, { files: pics(1) });
  assert.equal((await sendTask(w, other, "start", {})).status, 200);
  const r = await sendTask(w, ch, "continue", {}, { next: shown });
  assert.deepEqual([r.status, r.data.code, r.data.credits, r.data.up_to], [409, "hold_changed", 116, 12]);
  const none = await sendTask(w, ch, "continue", {}, { next: null });
  assert.deepEqual([none.status, none.data.code, none.data.credits], [409, "hold_changed", 116]);
  assert.deepEqual([held(w, ch.id), w.modal.tasks.length], [0, 2], "nothing held, no task sent (the start's and the other's only)");
  const ok = await sendTask(w, ch, "continue", {}, { next: { credits: 116, up_to: 12 } });
  assert.deepEqual([ok.status, ok.data.held, w.modal.tasks.at(-1).max_pages], [200, 116, 12]);
  // a known count: the rest of the reading after a failure; one credit off is refused
  const v = await makeWorld({ env: ON });
  const k = await newProject(v, { files: pics(3) });
  assert.equal((await sendTask(v, k, "start", {})).status, 200);
  const gpu = new BoxGpu(v, k, PAGES3);
  await gpu.run(undefined, { failRead: 1 });
  const kn = (await detail(v, k)).box.next;
  assert.equal(kn.up_to, null);
  const off = await sendTask(v, k, "continue", {}, { next: { credits: kn.credits + 1, up_to: null } });
  assert.deepEqual([off.status, off.data.code, off.data.credits], [409, "hold_changed", kn.credits]);
  // a confirm and an edit take no `next`
  const y = await makeWorld({ env: ON });
  const q = await newProject(y, { files: pics(3) });
  assert.equal((await sendTask(y, q, "start", {})).status, 200);
  await new BoxGpu(y, q, PAGES3).run();
  const quote = (await detail(y, q)).box.quote;
  const conf = await y.call("POST", `/api/projects/${q.id}/resume`, { body: { envelope: await sealFor(y, q, "continue", { quote: { n: quote.n, a: quote.a } }),
    quote: { n: quote.n, a: quote.a, credits: quote.credits }, next: { credits: quote.credits, up_to: null } } });
  assert.deepEqual([conf.status, conf.data.code], [400, "bad_next"]);
  const ed = await sendTask(y, q, "edit", { page: "001", units: [] }, { next: { credits: 0, up_to: null } });
  assert.deepEqual([ed.status, ed.data.code], [400, "bad_next"]);
  assert.equal(check(v).ok && check(y).ok, true);
});

test("1 A the Hy4 -> Gemma 4 switch: the view's next_switch is what it holds; the plain next (Hy4's rate) is refused for it", async () => {
  // Hy4 could not be reached while the start read: the two pages not read yet are read at the app's rate after the switch
  const w = await makeWorld({ env: { ...ON, HY4_TRANSLATOR: "1", PRICE_HY4_PCT: "50" } });
  const ch = await newProject(w, { files: pics(4), options: { src: "ja", dst: "ko", translator: "hy4" } });
  assert.equal((await sendTask(w, ch, "start", {})).status, 200);
  const gpu = new BoxGpu(w, ch, [{ t: 6, s: 0 }, { t: 6, s: 0 }, { t: 6, s: 0 }, { t: 6, s: 0 }], { hy4: true });
  await gpu.run(undefined, { failRead: 2 });
  const d = await detail(w, ch);
  // (the two pages read are marked failed: their reading came back) at Hy4: 12 x 50 %; the switch: 12 - 6 x 50 %
  assert.deepEqual([d.state, d.box.next, d.box.next_switch], ["failed", { credits: 86, up_to: null }, { credits: 89, up_to: null }]);
  const body = async (next) => ({ envelope: await sealFor(w, ch, "continue", {}), translator: "gemma", ...(next ? { next } : {}) });
  const plain = await w.call("POST", `/api/projects/${ch.id}/resume`, { body: await body(d.box.next) });
  assert.deepEqual([plain.status, plain.data.code, plain.data.credits], [409, "hold_changed", 89]);
  const ok = await w.call("POST", `/api/projects/${ch.id}/resume`, { body: await body(d.box.next_switch) });
  assert.deepEqual([ok.status, ok.data.held], [200, 89]);
  // rule (c): after a confirm at Hy4's rate the switch holds what the plain ▶ Continue holds (the boxes keep that rate)
  const x = await makeWorld({ env: { ...ON, HY4_TRANSLATOR: "1", PRICE_HY4_PCT: "50" } });
  buy(x, 100);
  const h = await newProject(x, { files: pics(4), options: { src: "ja", dst: "ko", translator: "hy4" } });
  assert.equal((await sendTask(x, h, "start", {})).status, 200);
  const hg = new BoxGpu(x, h, [{ t: 6, s: 0 }, { t: 6, s: 0 }, { t: 6, s: 0 }, { t: 6, s: 0 }], { hy4: true });
  await hg.run();
  const q = (await detail(x, h)).box.quote;
  assert.equal((await x.call("POST", `/api/projects/${h.id}/resume`, { body: { envelope: await sealFor(x, h, "continue", { quote: { n: q.n, a: q.a } }),
    quote: { n: q.n, a: q.a, credits: q.credits } } })).status, 200);
  await hg.run(undefined, { failAfter: 2 });
  const e = await detail(x, h);
  assert.deepEqual([e.state, e.box.next, e.box.next_switch], ["failed", { credits: 15, up_to: null }, { credits: 15, up_to: null }]);
  // a project of this app's model shows no next_switch
  const v = await makeWorld({ env: { ...ON, HY4_TRANSLATOR: "1" } });
  const g = await newProject(v, { files: pics(3) });
  assert.equal((await sendTask(v, g, "start", {})).status, 200);
  await new BoxGpu(v, g, PAGES3).run(undefined, { failRead: 1 });
  assert.equal((await detail(v, g)).box.next_switch, null);
  assert.equal(await shownNext(v, g, USER, "next_switch"), null);
});
