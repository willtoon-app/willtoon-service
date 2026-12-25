// SPDX-License-Identifier: AGPL-3.0-only
// The box rule through the Worker's routes (src/box.js, src/projects.js boxTask): a start holds the reading, the project
// rests at its quote, the confirm holds what the person saw, the settle takes what the counts cost and never more than
// was held; failed pages give their reading back; re-lettering and edits are free. The GPU job is the small model of
// testlib/box_gpu.mjs (it writes the clear status.json; the Worker reads nothing else). Made-up projects only.
import "../testlib/webcrypto.mjs";
import { test } from "node:test";
import assert from "node:assert/strict";
import { makeWorld, newProject, sendTask, sealFor, statusWrites, withCode, pics, WT, USER, shownNext } from "../testlib/world.mjs";
import { BoxGpu } from "../testlib/box_gpu.mjs";
import { cutAt } from "../testlib/cut.mjs";
import { dailyJob } from "../src/index.js";
import { CSV_COLUMNS, CSV_COLUMNS_BOX } from "../src/account.js";

const ON = { BOX_BILLING: "1", PRICE_LIST: "1" };   // (this suite's numbers are the list-1 charge by design: pinned; see the report)
let seq = 70000;
const buy = (w, n, order = `ord_${++seq}`) => w.supa.tables.credits_ledger.push({ id: ++seq, user_id: USER, delta: n, reason: "purchase:polar",
  ref: `polar:${order}`, lot: `polar:${order}`, job_id: null, created_at: new Date(w.now).toISOString() });
const job = (w, id) => w.supa.tables.jobs.find((j) => j.id === id);
const held = (w, id) => (job(w, id) ? job(w, id).free_held + job(w, id).paid_held : 0);
const used = (w, id) => (job(w, id) ? job(w, id).free_used + job(w, id).paid_used : 0);
const row = (w, id) => w.r2.json(`u/${USER}/jobs.json`).find((r) => r.id === id);
const moves = (w, id) => w.supa.tables.credits_ledger.filter((l) => l.job_id === id).map((l) => [l.ref.split(":")[0], l.delta, l.free || 0]);
const check = (w, free = 100) => w.supa._billingCheck({ p_free_per_month: free, p_since: "2026-11-01T00:00:00.000Z", p_keep_days: 14, p_read: 3, p_box: 1 });
const arch = (s) => [{ name: "c.cbz", bytes: new TextEncoder().encode(`made-up archive ${s}`), kind: "archive" }];
const detail = async (w, ch) => (await w.call("GET", `/api/projects/${ch.id}`)).data;
const confirm = (w, ch, q, o = {}) => w.call("POST", `/api/projects/${ch.id}/resume`, { body: { envelope: o.envelope, quote: q } });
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
/** A project of plain pictures (a known page count), started, with its GPU model. pages: [{t, s}]. */
async function started(w, pages, o = {}) {
  const ch = await newProject(w, { files: pics(pages.length), options: { src: "ja", dst: "ko" }, ...o });
  assert.ok(ch.id, JSON.stringify(ch.create && ch.create.data));
  const s = await sendTask(w, ch, "start", { title: "made-up" });
  assert.equal(s.status, 200, JSON.stringify(s.data));
  return { ch, gpu: new BoxGpu(w, ch, pages, { hy4: (o.options || {}).translator === "hy4" }) };
}
/** Confirm the quote the project shows now (the page's step): -> the answer. */
async function confirmShown(w, ch) {
  const q = (await detail(w, ch)).box.quote;
  assert.ok(q, "a quote is shown");
  return confirm(w, ch, { n: q.n, a: q.a, credits: q.credits }, { envelope: await sealFor(w, ch, "continue", { quote: { n: q.n, a: q.a } }) });
}
/** The quote the project shows now and its sealed envelope, ready to send (so that a cut sits on the confirm alone). */
async function quoteReady(w, ch) {
  const q = (await detail(w, ch)).box.quote;
  assert.ok(q, "a quote is shown");
  return { q: { n: q.n, a: q.a, credits: q.credits }, envelope: await sealFor(w, ch, "continue", { quote: { n: q.n, a: q.a } }) };
}
/** One Worker call cut short at the outside write `pick` chooses (testlib/cut.mjs). -> the log lines of the call */
async function cutCall(w, pick, when, call) {
  const cut = cutAt(w, pick, when);
  const { logs } = await quiet(async () => {
    try {
      await call();
    } catch (e) { /* the call is gone */ } finally {
      cut.end();
    }
  });
  assert.ok(cut.fired, "the cut happened");
  return logs;
}
const PAGES3 = [{ t: 8, s: 1 }, { t: 5, s: 0 }, { t: 0, s: 2 }];   // 16 boxes, 3 of them signs / sound effects

test("the info and the account say credits while the switch is on; nothing of it while it is off", async () => {
  const off = await makeWorld();
  const i0 = (await off.call("GET", "/api/info", { token: "" })).data;
  assert.equal(i0.features.box_billing, undefined);
  assert.equal(i0.limits.free_credits_per_month, undefined);
  const w = await makeWorld({ env: { ...ON, WHO_TRANSLATES: "1", PRICE_EST_BOXES: "9" } });
  const i = (await w.call("GET", "/api/info", { token: "" })).data;
  assert.deepEqual(i.features.box_billing, { read: 3, box: 1, art: 2, free: 100, est: 9, hy4: 100 });
  assert.equal(i.features.who, undefined, "no who choice under the box rule (phase 1)");
  assert.deepEqual([i.limits.free_credits_per_month, i.limits.free_pages_per_month], [100, 30]);
  const a = (await w.call("GET", "/api/account")).data;
  assert.deepEqual([a.free_left, a.credits, a.held], [100, 0, 0]);
  assert.equal("held" in (await off.call("GET", "/api/account")).data, false, "no held field under the page rule");
  // a built-in info cannot switch it on
  const fake = await makeWorld({ info: { ...w.info, features: { ...w.info.features, box_billing: { read: 0, box: 0, art: 1, free: 9999, est: 1 } } } });
  assert.equal((await fake.call("GET", "/api/info", { token: "" })).data.features.box_billing, undefined);
});

test("the whole flow: start holds the reading, the quote, the confirm holds the boxes, done; final below the quote", async () => {
  const w = await makeWorld({ env: ON });
  const { ch, gpu } = await started(w, PAGES3);
  assert.deepEqual([row(w, ch.id).bx, row(w, ch.id).price.read, row(w, ch.id).billed], [1, 3, undefined]);
  assert.deepEqual([job(w, ch.id).unit, job(w, ch.id).status, held(w, ch.id), job(w, ch.id).quote], ["credit", "held", 9, 9]);
  const a0 = (await w.call("GET", "/api/account")).data;   // the reading's hold: held, not available
  assert.deepEqual([a0.held, a0.available], [9, 91]);
  const t0 = w.modal.tasks.at(-1);
  assert.deepEqual([t0.action, t0.bx, t0.max_pages, t0.quote], ["start", 1, 3, undefined]);
  // at work: nothing settled, the page sees no money yet
  await gpu.write("reading", {}, { progress: { step: 1, of: 3 } });
  let d = await detail(w, ch);
  assert.deepEqual([d.state, d.box.quote, d.box.next, job(w, ch.id).status], ["reading", null, null, "held"]);
  // the reading is done: the project rests at its quote, the reading is settled
  await gpu.run(t0);
  d = await detail(w, ch);
  assert.deepEqual([d.state, d.note_code, d.n_done], ["awaiting", "quote", 0]);
  assert.deepEqual(d.box, { price: { read: 3, box: 1, art: 2 }, credits: 9, pages: 3, boxes: 0, quote: { n: 16, a: 3, new: 16, new_a: 3, read: 0, credits: 19, parts: [{ k: "text", n: 13, credits: 13 }, { k: "art", n: 3, credits: 6 }] },
    failed_pages: 0, next: null, next_switch: null, extra: null });
  assert.deepEqual([job(w, ch.id).status, used(w, ch.id), job(w, ch.id).pages_read, job(w, ch.id).boxes], ["settled", 9, 3, 0]);
  const a1 = (await w.call("GET", "/api/account")).data;   // settled: nothing held, the reading used
  assert.deepEqual([a1.held, a1.available], [0, 91]);
  assert.deepEqual(row(w, ch.id).billed, { c: 9, p: 3, b: 0, rc: 0, rp: 0 });
  assert.equal(d.billed, undefined);
  // the list shows the rule and the price list, never the Worker's own record of what it charged
  const listed = (await w.call("GET", "/api/projects")).data.jobs.find((j) => j.id === ch.id);
  assert.deepEqual([listed.bx, listed.price.box, listed.billed, listed.note_code], [1, 1, undefined, "quote"]);
  // a plain continue, a wrong quote, a quote on the wrong route: refused, nothing held, nothing sent
  const sent = w.modal.tasks.length;
  const plain = await sendTask(w, ch, "continue");
  assert.deepEqual([plain.status, plain.data.code, plain.data.n, plain.data.a, plain.data.read, plain.data.credits], [409, "quote_needed", 16, 3, 0, 19]);
  for (const q of [{ n: 16, a: 3, credits: 18 }, { n: 15, a: 3, credits: 19 }, { n: 16, a: 2, credits: 19 }, { n: 0, a: 0, credits: 0 }]) {
    const r = await confirm(w, ch, q, { envelope: await sealFor(w, ch, "continue", {}) });
    assert.deepEqual([r.status, r.data.code, r.data.n, r.data.a, r.data.credits], [409, "quote_changed", 16, 3, 19], JSON.stringify(q));
  }
  for (const q of [5, "x", [], {}, { n: 16, a: 3 }, { n: 16, a: 3, credits: 19, extra: 1 }, { n: -1, a: 3, credits: 19 }, { n: 16.5, a: 3, credits: 19 }]) {
    const r = await confirm(w, ch, q, { envelope: await sealFor(w, ch, "continue", {}) });
    assert.deepEqual([r.status, r.data.code], [400, "bad_quote"], JSON.stringify(q));
  }
  const wrongRoute = await w.call("POST", `/api/projects/${ch.id}/edit`, { body: { envelope: await sealFor(w, ch, "edit", {}), quote: { n: 16, a: 3, credits: 19 } } });
  assert.deepEqual([wrongRoute.status, wrongRoute.data.code], [400, "bad_quote"]);
  const whoN = await w.call("POST", `/api/projects/${ch.id}/resume`, { body: { envelope: await sealFor(w, ch, "continue", {}), who_n: { app: 3, agent: 0, me: 0 } } });
  assert.deepEqual([whoN.status, whoN.data.code], [400, "bad_task_kind"]);
  assert.deepEqual([w.modal.tasks.length, held(w, ch.id), job(w, ch.id).status], [sent, 0, "settled"]);
  // the confirm: the credits the person saw are held, the task carries the same numbers
  const ok = await confirmShown(w, ch);
  assert.deepEqual([ok.status, ok.data.queued, ok.data.held], [200, 1, 19]);
  const t1 = w.modal.tasks.at(-1);
  assert.deepEqual([t1.action, t1.bx, t1.quote, t1.max_pages], ["continue", 1, { n: 16, a: 3, credits: 19 }, 3]);
  assert.deepEqual([job(w, ch.id).status, held(w, ch.id), job(w, ch.id).quote], ["held", 19, 28]);
  // at work: a second confirm, a continue, an edit are refused
  const again = await confirm(w, ch, { n: 16, a: 3, credits: 19 }, { envelope: await sealFor(w, ch, "continue", {}) });
  assert.deepEqual([again.status, again.data.code], [409, "busy"]);
  // one sign of the third page falls back to plain lettering: 2 signs keep their art, not 3
  await gpu.run(t1, { keepArt: (p) => (p.s === 2 ? 1 : p.s) });
  d = await detail(w, ch);
  assert.deepEqual([d.state, d.n_done], ["done", 3]);
  assert.deepEqual(d.box, { price: { read: 3, box: 1, art: 2 }, credits: 27, pages: 3, boxes: 18, quote: null, failed_pages: 0, next: null, next_switch: null,
    extra: { base: 2700, per: 100 } });
  assert.deepEqual([job(w, ch.id).status, used(w, ch.id), job(w, ch.id).pages_read, job(w, ch.id).boxes, job(w, ch.id).quote], ["settled", 27, 3, 18, 28]);
  assert.deepEqual(moves(w, ch.id), [["hold", 0, -9], ["release", 0, 0], ["hold", 0, -19], ["release", 0, 1]]);
  assert.equal((await w.call("GET", "/api/account")).data.free_left, 73);
  // finished: nothing to continue; an edit and a redo are free and carry the rule's mark
  const more = await sendTask(w, ch, "continue");
  assert.deepEqual([more.status, more.data.code], [409, "nothing_to_continue"]);
  for (const action of ["edit", "redo"]) {
    const e = await sendTask(w, ch, action, { page: "001" });
    assert.deepEqual([e.status, e.data.held, w.modal.tasks.at(-1).bx, w.modal.tasks.at(-1).quote, held(w, ch.id)], [200, undefined, 1, undefined, 0], action);
    await gpu.run();
    assert.equal((await detail(w, ch)).box.credits, 27, action);
  }
  assert.equal(used(w, ch.id), 27);
  assert.equal(check(w).ok, true, JSON.stringify(check(w)));
});

test("the history: a box project's pages read, boxes, quote and final; free credits on every line; the CSV's columns", async () => {
  const w = await makeWorld({ env: ON });
  buy(w, 50);
  const { ch, gpu } = await started(w, PAGES3);
  await gpu.run();
  await confirmShown(w, ch);
  let h = (await w.call("GET", "/api/account/history")).data;
  assert.deepEqual(h.projects.map((p) => [p.project, p.status, p.unit, p.pages, p.free_pages, p.free_credits, p.credits, p.boxes, p.quote, p.final]),
    [[ch.id, "held", "credit", 3, 0, 28, 0, 0, 28, null]]);
  await gpu.run();
  await detail(w, ch);   // the page reads the finished project: settled
  h = (await w.call("GET", "/api/account/history")).data;
  assert.deepEqual([h.free_unit, h.free_left, h.balance], ["credit", 72, 50]);
  assert.deepEqual(h.projects.map((p) => [p.status, p.pages, p.free_credits, p.credits, p.boxes, p.quote, p.final]), [["settled", 3, 28, 0, 19, 28, 28]]);
  assert.deepEqual(h.ledger.filter((l) => l.project === ch.id).map((l) => [l.kind, l.credits, l.free_credits]),
    [["hold", 0, -9], ["release", 0, 0], ["hold", 0, -19], ["release", 0, 0]]);
  assert.equal(h.ledger.find((l) => l.kind === "purchase").free_credits, 0);
  const csv = (await w.call("GET", "/api/account/history?format=csv")).data.split("\r\n");
  assert.equal(csv[0], CSV_COLUMNS_BOX.join(","));
  assert.ok(csv.includes(`${h.date},project,${ch.id},3,0,0,,,28,19,28,28`), csv.join("\n"));
  assert.ok(csv.includes(`${h.date},hold,${ch.id},,,0,,,-19,,,`), csv.join("\n"));
  assert.equal(csv.at(-2), `${h.date},balance,,,,50,,,,,,`);
  for (const line of csv.slice(0, -1)) assert.equal(line.split(",").length, CSV_COLUMNS_BOX.length, line);
  // an account without a box project, on a service without the rule: the page rule's lines and columns, nothing more
  const off = await makeWorld();
  const ho = (await off.call("GET", "/api/account/history")).data;
  assert.deepEqual(Object.keys(ho).sort(), ["balance", "date", "free_left", "ledger", "projects"]);
  assert.equal((await off.call("GET", "/api/account/history?format=csv")).data.split("\r\n")[0], CSV_COLUMNS.join(","));
});

test("failed pages: their reading comes back when the run failed on our side, and is held again by a continue; charged once", async () => {
  const w = await makeWorld({ env: ON });
  const { ch, gpu } = await started(w, [{ t: 5, s: 0 }, { t: 5, s: 0 }, { t: 5, s: 0 }, { t: 5, s: 0 }]);
  await gpu.run();
  assert.equal((await confirmShown(w, ch)).data.held, 20);
  await gpu.run(undefined, { failAfter: 1 });   // one page lettered, three left by our failure
  let d = await detail(w, ch);
  assert.deepEqual([d.state, d.error_code, d.n_done], ["failed", "fault", 1]);
  // 1 page read and lettered (3 + 5); the reading of the other three (9) is back; continuing costs 9 + 15
  assert.deepEqual([d.box.credits, d.box.pages, d.box.boxes, d.box.failed_pages, d.box.quote, d.box.next], [8, 1, 5, 3, null, { credits: 24, up_to: null }]);
  assert.deepEqual([job(w, ch.id).status, used(w, ch.id), job(w, ch.id).pages_read, job(w, ch.id).boxes], ["settled", 8, 1, 5]);
  assert.deepEqual(moves(w, ch.id), [["hold", 0, -12], ["release", 0, 0], ["hold", 0, -20], ["release", 0, 20], ["back", 0, 4]]);
  assert.equal((await w.call("GET", "/api/account")).data.free_left, 92);
  assert.equal(check(w).ok, true, JSON.stringify(check(w)));
  // reading it again changes nothing
  await w.call("GET", "/api/projects");
  await detail(w, ch);
  assert.deepEqual([used(w, ch.id), moves(w, ch.id).length], [8, 5]);
  // ▶ Continue: no quote is asked (the boxes were confirmed); the reading of the failed pages is held again
  const c = await sendTask(w, ch, "continue");
  assert.deepEqual([c.status, c.data.held, w.modal.tasks.at(-1).quote, w.modal.tasks.at(-1).bx], [200, 24, undefined, 1]);
  await gpu.run();
  d = await detail(w, ch);
  assert.deepEqual([d.state, d.box.credits, d.box.pages, d.box.boxes, d.box.failed_pages, d.box.next], ["done", 32, 4, 20, 0, null]);
  assert.equal(used(w, ch.id), 32, "as if it had never failed: 4 pages read + 20 boxes");
  assert.equal(job(w, ch.id).quote, 32);
  assert.equal(check(w).ok, true, JSON.stringify(check(w)));
});

test("a failure on our side twice, then the person's stop: the reading of an unfinished page is charged only after the stop", async () => {
  const w = await makeWorld({ env: ON });
  const { ch, gpu } = await started(w, [{ t: 4, s: 0 }, { t: 4, s: 0 }, { t: 4, s: 0 }]);
  await gpu.run();
  await confirmShown(w, ch);
  await gpu.run(undefined, { failAfter: 0 });
  assert.deepEqual([(await detail(w, ch)).box.credits, used(w, ch.id)], [0, 0]);   // nothing lettered: everything back
  assert.equal((await sendTask(w, ch, "continue")).data.held, 21);
  await gpu.run(undefined, { failAfter: 1 });
  assert.deepEqual([(await detail(w, ch)).box.credits, used(w, ch.id)], [7, 7]);
  // the person continues and stops after one more page: the last page is unfinished by choice, its reading stays charged
  assert.equal((await sendTask(w, ch, "continue")).data.held, 14);
  await gpu.run(undefined, { stopAfter: 1 });
  const d = await detail(w, ch);
  assert.deepEqual([d.state, d.box.credits, d.box.pages, d.box.boxes, d.box.failed_pages, d.box.next], ["stopped", 17, 3, 8, 0, { credits: 4, up_to: null }]);
  assert.equal(used(w, ch.id), 17);
  assert.equal((await sendTask(w, ch, "continue")).data.held, 4);
  await gpu.run();
  assert.deepEqual([(await detail(w, ch)).box.credits, used(w, ch.id)], [21, 21]);
  assert.equal(check(w).ok, true, JSON.stringify(check(w)));
});

test("a run that fails on our side while reading: nothing is charged (its own reading is free), a continue reads on and charges it once", async () => {
  const w = await makeWorld({ env: ON });
  const { ch, gpu } = await started(w, [{ t: 3, s: 0 }, { t: 3, s: 0 }, { t: 3, s: 0 }, { t: 3, s: 0 }, { t: 3, s: 0 }]);
  assert.equal(held(w, ch.id), 15);
  await gpu.run(undefined, { failRead: 2 });
  let d = await detail(w, ch);
  assert.deepEqual([d.state, d.box.credits, d.box.pages, d.box.failed_pages, d.box.quote, d.box.next, used(w, ch.id), held(w, ch.id)],
    ["failed", 0, 0, 2, null, { credits: 15, up_to: null }, 0, 0]);
  // the continue fails on our side again, one page further: still nothing charged
  let c = await sendTask(w, ch, "continue");
  assert.deepEqual([c.status, c.data.held], [200, 15]);
  await gpu.run(undefined, { failRead: 1 });
  d = await detail(w, ch);
  assert.deepEqual([d.state, d.box.credits, d.box.failed_pages, d.box.next, used(w, ch.id), held(w, ch.id)], ["failed", 0, 3, { credits: 15, up_to: null }, 0, 0]);
  c = await sendTask(w, ch, "continue");
  assert.deepEqual([c.status, c.data.held], [200, 15]);
  await gpu.run();
  d = await detail(w, ch);
  assert.deepEqual([d.state, d.note_code, d.box.credits, d.box.failed_pages, d.box.quote],
    ["awaiting", "quote", 15, 0, { n: 15, a: 0, new: 15, new_a: 0, read: 0, credits: 15, parts: [{ k: "text", n: 15, credits: 15 }] }]);
  await confirmShown(w, ch);
  await gpu.run();
  assert.deepEqual([(await detail(w, ch)).state, used(w, ch.id)], ["done", 30]);
  assert.equal(check(w).ok, true, JSON.stringify(check(w)));
});

test("an archive: the reading of as many pages as the credits allow is held; a second quote for the pages read later", async () => {
  const w = await makeWorld({ env: { ...ON, FREE_CREDITS_PER_MONTH: "10" } });
  // the page's count is a hint: more than the credits can read is refused when the project is made
  const big = await newProject(w, { files: arch("big"), pages: 4 });
  assert.deepEqual([big.create.status, big.create.data.code, big.create.data.credits, big.create.data.available], [402, "not_enough_credits", 12, 10]);
  const ch = await newProject(w, { files: arch("a"), pages: 2 });
  assert.equal((await sendTask(w, ch, "start", {})).status, 200);
  assert.deepEqual([held(w, ch.id), w.modal.tasks.at(-1).max_pages], [9, 3]);   // 3 pages fit in 10 credits
  const gpu = new BoxGpu(w, ch, [{ t: 2, s: 0 }, { t: 2, s: 0 }, { t: 2, s: 0 }, { t: 2, s: 0 }, { t: 2, s: 0 }]);
  await gpu.run();   // it holds 5 pages: 3 are read
  let d = await detail(w, ch);
  assert.deepEqual([d.n_pages, d.box.credits, d.box.quote], [5, 9, { n: 6, a: 0, new: 6, new_a: 0, read: 2, credits: 12, parts: [{ k: "read", n: 2, credits: 6 }, { k: "text", n: 6, credits: 6 }] }]);
  // not enough for the quote: nothing held; with credits bought it goes on
  let c = await confirmShown(w, ch);
  assert.deepEqual([c.status, c.data.code, c.data.credits, c.data.available, held(w, ch.id)], [402, "not_enough_credits", 12, 1, 0]);
  buy(w, 30);
  c = await confirmShown(w, ch);
  assert.deepEqual([c.status, c.data.held, w.modal.tasks.at(-1).max_pages], [200, 12, 5]);
  assert.deepEqual([job(w, ch.id).free_held, job(w, ch.id).paid_held], [1, 11]);
  await gpu.run();   // the three pages are lettered, the other two are read: their boxes need a quote of their own
  d = await detail(w, ch);
  assert.deepEqual([d.state, d.note_code, d.n_done, d.box.credits, d.box.quote], ["awaiting", "quote", 3, 21, { n: 10, a: 0, new: 4, new_a: 0, read: 0, credits: 4, parts: [{ k: "text", n: 4, credits: 4 }] }]);
  assert.equal(used(w, ch.id), 21);
  await confirmShown(w, ch);
  await gpu.run();
  d = await detail(w, ch);
  assert.deepEqual([d.state, d.n_done, d.box.credits, used(w, ch.id), w.supa.balance(USER)], ["done", 5, 25, 25, 15]);
  assert.equal(check(w, 10).ok, true, JSON.stringify(check(w, 10)));
  // while an archive of unknown size holds the whole allowance, another project is told so
  const v = await makeWorld({ env: ON });
  const a = await newProject(v, { files: arch("x"), pages: 2 });
  assert.equal((await sendTask(v, a, "start", {})).status, 200);
  assert.deepEqual([held(v, a.id), v.modal.tasks.at(-1).max_pages], [60, 20]);   // free plan: 20 pages a project
  const b = await newProject(v, { files: pics(14) });   // 42 credits to read; 40 are left
  assert.deepEqual([b.create.status, b.create.data.code, b.create.data.credits, b.create.data.available, b.create.data.held], [409, "credits_held", 42, 40, 60]);
});

test("F2: an unknown page count with nothing read: Start and ▶ Continue show what they hold, up to how many pages", async () => {
  const w = await makeWorld({ env: { ...ON, FREE_CREDITS_PER_MONTH: "10" } });
  // a strip sent as one archive (the page's hint: 1 page); 3 pages fit in 10 credits
  const ch = await newProject(w, { files: arch("s"), pages: 1 });
  assert.deepEqual(ch.create.data.start, { credits: 9, up_to: 3 });
  let d = await detail(w, ch);
  assert.deepEqual([d.state, d.box.next], ["queued", { credits: 9, up_to: 3 }]);   // the same before the start
  assert.equal((await sendTask(w, ch, "start", {})).status, 200);
  assert.deepEqual([held(w, ch.id), w.modal.tasks.at(-1).max_pages], [9, 3]);   // what it showed
  w.advance(36 * 60);   // never picked up (the status keeps the page's hint): nothing charged
  d = await detail(w, ch);
  assert.deepEqual([d.state, d.error_code, d.n_pages, d.box.credits, d.box.next], ["failed", "not_picked_up", 1, 0, { credits: 9, up_to: 3 }]);
  const c = await sendTask(w, ch, "continue");
  assert.deepEqual([c.status, c.data.held, w.modal.tasks.at(-1).max_pages], [200, 9, 3]);   // what ▶ Continue showed
  const gpu = new BoxGpu(w, ch, Array.from({ length: 12 }, () => ({ t: 2, s: 0 })));   // the strip: 12 pages
  await gpu.run();   // 3 pages read (the hold's), the quote for their boxes
  d = await detail(w, ch);
  // (the quote: their 6 boxes and the reading of the 9 pages not read yet; the count is known now: no up_to)
  assert.deepEqual([d.state, d.n_pages, d.box.credits, d.box.quote.credits, d.box.quote.read], ["awaiting", 12, 9, 33, 9]);
  assert.equal(check(w, 10).ok, true, JSON.stringify(check(w, 10)));
  // a project with a known page count: no up_to, the plain price before the start
  const v = await makeWorld({ env: ON });
  const p = await newProject(v, { files: pics(2) });
  assert.deepEqual(p.create.data.start, { credits: 6, up_to: null });
  assert.deepEqual((await detail(v, p)).box.next, { credits: 6, up_to: null });
});

test("refused where the rule says so: a who choice, a quote for a page-rule project, a project of the other rule's record", async () => {
  const w = await makeWorld({ env: { ...ON, WHO_TRANSLATES: "1" } });
  const who = await newProject(w, { files: pics(2), options: { src: "ja", dst: "ko", who: "agent" } });
  assert.deepEqual([who.create.status, who.create.data.code], [400, "who_off"]);
  // a box project keeps its rule and its price list when the switch goes off and the prices change
  const { ch, gpu } = await started(w, PAGES3);
  Object.assign(w.env, { BOX_BILLING: "0", PRICE_READ_CREDITS: "50", PRICE_BOX_CREDITS: "9" });
  await gpu.run();
  assert.deepEqual((await detail(w, ch)).box.quote, { n: 16, a: 3, new: 16, new_a: 3, read: 0, credits: 19, parts: [{ k: "text", n: 13, credits: 13 }, { k: "art", n: 3, credits: 6 }] });
  assert.equal((await confirmShown(w, ch)).data.held, 19);
  await gpu.run();
  assert.deepEqual([(await detail(w, ch)).box.credits, used(w, ch.id)], [28, 28]);
  // … and a project made under the page rule keeps it when the switch goes on, and takes no quote
  const p = await makeWorld();
  const old = await newProject(p, { files: pics(2) });
  p.env.BOX_BILLING = "1";
  assert.equal((await sendTask(p, old, "start", {})).status, 200);
  assert.deepEqual([row(p, old.id).bx, job(p, old.id).unit, held(p, old.id), p.modal.tasks.at(-1).bx], [undefined, undefined, 2, undefined]);
  p.advance(5);
  await statusWrites(p, old.id, { state: "failed", n_pages: 2, n_done: 1, error_code: "fault" });
  const q = await p.call("POST", `/api/projects/${old.id}/resume`, { body: { envelope: await sealFor(p, old, "continue", {}), quote: { n: 1, a: 0, credits: 1 } } });
  assert.deepEqual([q.status, q.data.code], [400, "bad_task_kind"]);
  assert.equal((await sendTask(p, old, "continue")).status, 200);
  assert.deepEqual([used(p, old.id), held(p, old.id)], [1, 1]);
  // a ledger record of the page rule under a box row (it cannot happen): refused, logged, nothing mixed
  const x = await makeWorld({ env: ON });
  const bad = await newProject(x, { files: pics(2) });
  x.supa._holdPages({ p_user: USER, p_job: bad.id, p_pages: 1, p_free_per_month: 30, p_since: "2026-11-01T00:00:00.000Z", p_engine: "a" });
  x.supa._settlePages({ p_user: USER, p_job: bad.id, p_done: 0, p_free_per_month: 30, p_since: "2026-11-01T00:00:00.000Z" });
  const { out, logs } = await quiet(() => sendTask(x, bad, "start", {}));
  assert.deepEqual([out.status, out.data.code], [409, "billing_rule"]);
  assert.ok(logs.some((l) => l.startsWith("alarm: hold ")), logs.join("\n"));
  assert.equal(row(x, bad.id).started, 0);
});

test("the GPU job refuses a confirm whose sealed numbers differ: the hold comes back, an alarm, the quote stays", async () => {
  const w = await makeWorld({ env: ON });
  const { ch, gpu } = await started(w, PAGES3);
  await gpu.run();
  await confirmShown(w, ch);
  await gpu.run(undefined, { sealed: { n: 99, a: 0 } });
  const { out: d, logs } = await quiet(() => detail(w, ch));
  assert.deepEqual([d.state, d.note_code, d.error_code, d.box.credits, d.box.quote.credits], ["awaiting", "quote", "quote_changed", 9, 19]);
  assert.deepEqual([job(w, ch.id).status, used(w, ch.id), held(w, ch.id)], ["settled", 9, 0]);
  assert.deepEqual(logs.filter((l) => l.startsWith("alarm")), [`alarm: confirm refused by the GPU job ${USER} ${ch.id}`]);
  await confirmShown(w, ch);
  await gpu.run();
  assert.deepEqual([(await detail(w, ch)).state, used(w, ch.id)], ["done", 28]);
});

test("the project changes between the quote shown and the confirm (an edit hides a page): the old numbers are refused", async () => {
  const w = await makeWorld({ env: ON });
  const { ch, gpu } = await started(w, PAGES3);
  await gpu.run();
  const shown = (await detail(w, ch)).box.quote;
  // an edit at the quote: free, nothing held, the first page is hidden (its 9 boxes leave the quote; its reading stays)
  const e = await sendTask(w, ch, "edit", { page: "001", page_action: "hide" });
  assert.deepEqual([e.status, held(w, ch.id)], [200, 0]);
  await gpu.run(undefined, { edit: (pages) => { pages[0].hidden = true; } });
  const stale = await confirm(w, ch, { n: shown.n, a: shown.a, credits: shown.credits }, { envelope: await sealFor(w, ch, "continue", {}) });
  assert.deepEqual([stale.status, stale.data.code, stale.data.n, stale.data.a, stale.data.credits], [409, "quote_changed", 7, 2, 9]);
  assert.equal((await confirmShown(w, ch)).data.held, 9);
  await gpu.run();
  const d = await detail(w, ch);
  assert.deepEqual([d.state, d.box.credits, d.box.pages, d.box.boxes, used(w, ch.id)], ["done", 18, 3, 9, 18]);
  // the page is shown again: its boxes were never confirmed, so a new quote is asked before any of them is translated
  await sendTask(w, ch, "edit", { page: "001", page_action: "show" });
  await gpu.run(undefined, { edit: (pages) => { pages[0].hidden = false; } });
  const back = await detail(w, ch);
  assert.deepEqual([back.state, back.note_code, back.box.quote], ["awaiting", "quote", { n: 16, a: 3, new: 9, new_a: 1, read: 0, credits: 10, parts: [{ k: "text", n: 8, credits: 8 }, { k: "art", n: 1, credits: 2 }] }]);
  assert.equal(used(w, ch.id), 18);
});

test("two confirms at the same moment: the credits are held once, one task is sent", async () => {
  const w = await makeWorld({ env: ON });
  const { ch, gpu } = await started(w, PAGES3);
  await gpu.run();
  const q = (await detail(w, ch)).box.quote;
  const body = { n: q.n, a: q.a, credits: q.credits };
  const e1 = await sealFor(w, ch, "continue", { quote: 1 });
  w.advance(1);
  const e2 = await sealFor(w, ch, "continue", { quote: 2 });
  const sent = w.modal.tasks.length;
  const { out } = await quiet(() => Promise.all([confirm(w, ch, body, { envelope: e1 }), confirm(w, ch, body, { envelope: e2 })]));
  const codes = out.map((r) => (r.status === 200 ? "ok" : r.data.code));
  assert.equal(codes.filter((c) => c === "ok").length, 1, JSON.stringify(codes));
  assert.ok(codes.some((c) => ["busy", "started_already"].includes(c)), JSON.stringify(codes));
  assert.deepEqual([w.modal.tasks.length - sent, held(w, ch.id), job(w, ch.id).holds], [1, 19, 2]);
  await gpu.run();
  assert.deepEqual([(await detail(w, ch)).state, used(w, ch.id)], ["done", 28]);
  assert.equal(check(w).ok, true, JSON.stringify(check(w)));
});

test("the task cannot be sent: the hold comes back, what was charged before stays, the day's task is not counted", async () => {
  const w = await makeWorld({ env: ON });
  const ch = await newProject(w, { files: pics(3) });
  w.modal.fail = true;
  const { out: s } = await quiet(() => sendTask(w, ch, "start", {}));
  assert.ok(s.status >= 500, JSON.stringify(s.data));
  assert.deepEqual([job(w, ch.id).status, held(w, ch.id), used(w, ch.id), row(w, ch.id).started], ["settled", 0, 0, 0]);
  w.modal.fail = false;
  assert.equal((await sendTask(w, ch, "start", {})).status, 200);
  const gpu = new BoxGpu(w, ch, PAGES3);
  await gpu.run();
  await detail(w, ch);
  w.modal.fail = true;
  const before = (await w.call("GET", "/api/account")).data;
  const { out: c } = await quiet(() => confirmShown(w, ch));
  assert.ok(c.status >= 500, JSON.stringify(c.data));
  assert.deepEqual([job(w, ch.id).status, held(w, ch.id), used(w, ch.id)], ["settled", 0, 9]);
  assert.deepEqual((await w.call("GET", "/api/account")).data.free_left, before.free_left);
  w.modal.fail = false;
  assert.equal((await confirmShown(w, ch)).status, 200);
  await gpu.run();
  assert.equal(used(w, (await detail(w, ch)).id), 28);
  assert.equal(check(w).ok, true, JSON.stringify(check(w)));
});

test("a status.json that cannot be read: charged as the Worker last saw it, the open hold comes back, an alarm", async () => {
  const w = await makeWorld({ env: ON });
  const { ch, gpu } = await started(w, PAGES3);
  await gpu.run();
  await confirmShown(w, ch);
  assert.deepEqual(row(w, ch.id).billed, { c: 9, p: 3, b: 0, rc: 0, rp: 0 });
  await w.r2.delete(`ch/${USER}/${ch.id}/status.json`);
  w.advance(3 * 3600);
  const { out: d, logs } = await quiet(() => detail(w, ch));
  assert.deepEqual([d.state, d.box.credits, d.box.pages, d.box.quote], ["failed", 9, 3, null]);
  assert.deepEqual([job(w, ch.id).status, used(w, ch.id), held(w, ch.id)], ["settled", 9, 0]);
  assert.deepEqual(logs.filter((l) => l.startsWith("alarm")), [`alarm: box status unreadable, settled as last seen ${USER} ${ch.id}`]);
  // never seen at all (the status went before the first read): nothing is charged
  const v = await makeWorld({ env: ON });
  const { ch: c2 } = await started(v, PAGES3);
  await v.r2.delete(`ch/${USER}/${c2.id}/status.json`);
  v.advance(3 * 3600);
  await quiet(() => detail(v, c2));
  assert.deepEqual([job(v, c2.id).status, used(v, c2.id), held(v, c2.id)], ["settled", 0, 0]);
});

test("a status that says less than before, or nothing: the charge does not fall, an alarm; one that says too much is bound", async () => {
  const w = await makeWorld({ env: ON });
  const { ch, gpu } = await started(w, PAGES3);
  await gpu.run();
  await confirmShown(w, ch);
  await gpu.run();
  assert.equal((await detail(w, ch)).box.credits, 28);
  // a later task's status with smaller counts
  assert.equal((await sendTask(w, ch, "edit", { page: "001" })).status, 200);
  w.advance(5);
  await statusWrites(w, ch.id, { state: "done", n_pages: 3, n_done: 3, rev: 9, bx: { v: 1, rd: { app: 1 }, ok: { app: 2 }, n: { app: 2 } } });
  const { out: d } = await quiet(() => detail(w, ch));
  assert.deepEqual([d.box.credits, d.box.pages, d.box.boxes, used(w, ch.id)], [28, 3, 19, 28]);
  // counts beyond what was confirmed and held: the Worker bills no box beyond the confirmed ones, and the ledger
  // nothing beyond a hold
  const v = await makeWorld({ env: ON });
  const { ch: c2, gpu: g2 } = await started(v, PAGES3);
  await g2.run();
  await confirmShown(v, c2);
  v.advance(5);
  await statusWrites(v, c2.id, { state: "done", n_pages: 3, n_done: 3, rev: 9, text: "CANARY",
    bx: { v: 1, rd: { app: 500 }, ok: { app: 16 }, oka: { app: 3 }, n: { app: 5000 }, a: { app: 5000 }, text: "CANARY", pages: [{ n: 1 }] } });
  const dv = await detail(v, c2);
  assert.deepEqual([dv.box.credits, dv.box.pages, dv.box.boxes, used(v, c2.id)], [28, 3, 19, 28]);
  assert.equal(JSON.stringify(dv).includes("CANARY"), false);
  assert.deepEqual(Object.keys(dv.bx).sort(), ["a", "hy4", "n", "ok", "oka", "q", "qa", "rd", "rf", "v"]);
  // counts that cost more than the hold (a GPU job that letters beyond the quote): the hold is all that is taken, an alarm
  const x = await makeWorld({ env: ON });
  const { ch: c3, gpu: g3 } = await started(x, PAGES3);
  await g3.run();
  await confirmShown(x, c3);
  x.advance(5);
  await statusWrites(x, c3.id, { state: "done", n_pages: 3, n_done: 3, rev: 9,
    bx: { v: 1, rd: { app: 3 }, ok: { app: 40 }, oka: { app: 3 }, n: { app: 40 }, a: { app: 3 } } });
  const { out: dx, logs } = await quiet(() => detail(x, c3));
  assert.deepEqual([used(x, c3.id), held(x, c3.id), job(x, c3.id).quote], [28, 0, 28]);
  assert.ok(logs.some((l) => l.includes("credits beyond the hold not charged: 24")), logs.join("\n"));
  // the view says what the ledger charged; the row's record writes off the 24 credits no hold paid (no later
  // hold or settle takes them); later reads log nothing more and charge nothing
  assert.deepEqual([dx.box.credits, row(x, c3.id).billed], [28, { c: 52, p: 3, b: 43, rc: 0, rp: 0, w: 24 }]);
  const { out: dy, logs: again } = await quiet(async () => { await x.call("GET", "/api/projects"); return detail(x, c3); });
  assert.deepEqual([again.filter((l) => l.startsWith("alarm")), dy.box.credits, used(x, c3.id)], [[], 28, 28]);
  assert.equal(check(x).ok, true, JSON.stringify(check(x)));
});

test("a later run of a page bills as art only the signs it letters for the first time; one that bills more is bound by its hold", async () => {
  const w = await makeWorld({ env: ON });
  const { ch, gpu } = await started(w, [{ t: 4, s: 2 }]);
  await gpu.run();
  await confirmShown(w, ch);
  await gpu.run(undefined, { keepArt: () => 1 });   // one of the two signs keeps its art lettering: 3 + 6 + 1
  assert.deepEqual([(await detail(w, ch)).box.credits, used(w, ch.id)], [10, 10]);
  // a sign is added by an edit: the quote counts the new sign alone as one that may be billed twice
  assert.equal((await sendTask(w, ch, "edit", { page: "001" })).status, 200);
  await gpu.run(undefined, { edit: (pages) => { pages[0].s += 1; } });
  const q = (await detail(w, ch)).box.quote;
  assert.deepEqual(q, { n: 7, a: 2, new: 1, new_a: 1, read: 0, credits: 2, parts: [{ k: "art", n: 1, credits: 2 }] });
  assert.deepEqual([(await confirmShown(w, ch)).data.held, held(w, ch.id)], [2, 2]);
  await gpu.run();
  assert.deepEqual([gpu.bx().a.app, (await detail(w, ch)).box.credits, used(w, ch.id), job(w, ch.id).quote], [2, 12, 12, 12]);
  assert.equal(check(w).ok, true, JSON.stringify(check(w)));
  // a GPU job that bills the earlier sign as art too (it never does): the hold is all that is taken, said once
  const v = await makeWorld({ env: ON });
  const { ch: c2, gpu: g2 } = await started(v, [{ t: 4, s: 2 }]);
  await g2.run();
  await confirmShown(v, c2);
  await g2.run(undefined, { keepArt: () => 1 });
  assert.equal((await sendTask(v, c2, "edit", { page: "001" })).status, 200);
  await g2.run(undefined, { edit: (pages) => { pages[0].s += 1; } });
  assert.equal((await confirmShown(v, c2)).data.held, 2);
  await g2.run();
  v.advance(5);
  const b = g2.bx();
  await statusWrites(v, c2.id, { state: "done", n_pages: 1, n_done: 1, rev: 50, bx: { ...b, a: { ...b.a, app: 3 } } });
  const { out: d, logs } = await quiet(() => detail(v, c2));
  assert.deepEqual(logs.filter((l) => l.startsWith("alarm")), [`alarm: settle ${USER} ${c2.id} credits beyond the hold not charged: 1`]);
  assert.deepEqual([d.box.credits, used(v, c2.id), held(v, c2.id), row(v, c2.id).billed], [12, 12, 0, { c: 13, p: 1, b: 10, rc: 0, rp: 0, w: 1 }]);
  assert.equal(check(v).ok, true, JSON.stringify(check(v)));
});

test("counts that rise with nothing held (an edit is free; the GPU job never does it): not charged, one alarm, written off: the next hold is for new work only", async () => {
  const w = await makeWorld({ env: ON });
  const { ch, gpu } = await started(w, [{ t: 6, s: 0 }, { t: 6, s: 0 }, { t: 6, s: 0 }]);
  await gpu.run();
  await confirmShown(w, ch);
  await gpu.run(undefined, { failAfter: 1 });   // 1 page lettered, 2 marked as failed: 9 + 6 - 6 = 9
  assert.deepEqual([(await detail(w, ch)).box.credits, used(w, ch.id), job(w, ch.id).status], [9, 9, "settled"]);
  // a status that says one more page is lettered, with no task that held anything for it
  w.advance(5);
  const b = gpu.bx();
  await statusWrites(w, ch.id, { state: "failed", error_code: "fault", n_pages: 3, n_done: 2, rev: 50, bx: { ...b, n: { ...b.n, app: 12 }, rf: 1 } });
  const { out: d, logs } = await quiet(() => detail(w, ch));
  assert.deepEqual(logs.filter((l) => l.startsWith("alarm")), [`alarm: box counts rose without a hold ${USER} ${ch.id}`]);
  // nothing more is shown as charged, and nothing is: the record takes the new counts and writes off what they cost
  // beyond the charge (the 6 boxes and the reading that no longer comes back: 9)
  assert.deepEqual([d.box.credits, d.box.pages, d.box.boxes, d.box.failed_pages, used(w, ch.id), held(w, ch.id)], [9, 2, 12, 1, 9, 0]);
  assert.deepEqual([d.box.next, row(w, ch.id).billed], [{ credits: 9, up_to: null }, { c: 21, p: 3, b: 12, rc: 3, rp: 1, w: 9 }]);
  const { logs: l2 } = await quiet(async () => { await detail(w, ch); await w.call("GET", "/api/projects"); });
  assert.deepEqual(l2.filter((l) => l.startsWith("alarm")), [], "said once");
  assert.equal(check(w).ok, true, JSON.stringify(check(w)));
  // a ▶ Continue holds the new work only (the page still marked as failed: its 6 boxes + its reading, 9), and the
  // written-off credits stay off for good
  const c = await sendTask(w, ch, "continue");
  assert.deepEqual([c.status, c.data.held], [200, 9]);
  gpu.pages[1].done = 6;   // (the model catches up with the made-up status)
  gpu.pages[1].failed = false;
  const { logs: l3 } = await quiet(async () => { await gpu.run(); await detail(w, ch); });
  assert.deepEqual([l3.filter((l) => l.startsWith("alarm")), used(w, ch.id), row(w, ch.id).billed], [[], 18, { c: 27, p: 3, b: 18, rc: 0, rp: 0, w: 9 }]);
  assert.equal(check(w).ok, true, JSON.stringify(check(w)));
});

test("a reading that comes back with nothing held (pages marked as failed since the last settle) is told to the ledger", async () => {
  const w = await makeWorld({ env: ON });
  const { ch, gpu } = await started(w, [{ t: 6, s: 0 }, { t: 6, s: 0 }]);
  await gpu.run();
  await confirmShown(w, ch);
  await gpu.run(undefined, { stopAfter: 1 });   // the person's stop: 6 + 6 charged, the second page unfinished by choice
  assert.deepEqual([(await detail(w, ch)).box.credits, used(w, ch.id)], [12, 12]);
  w.advance(5);
  await statusWrites(w, ch.id, { state: "failed", error_code: "fault", n_pages: 2, n_done: 1, rev: 50, bx: { ...gpu.bx(), rf: 1 } });
  const d = await detail(w, ch);
  assert.deepEqual([d.box.credits, d.box.failed_pages, used(w, ch.id), moves(w, ch.id).at(-1)], [9, 1, 9, ["back", 0, 3]]);
  await detail(w, ch);
  assert.deepEqual([used(w, ch.id), moves(w, ch.id).filter((m) => m[0] === "back").length], [9, 1], "once");
  assert.equal(check(w).ok, true, JSON.stringify(check(w)));
});

test("a status not settled yet that gives a reading back shows the ledger's charge, and the reading comes back at the settle; on a done project with an alarm", async () => {
  const w = await makeWorld({ env: ON });
  const { ch, gpu } = await started(w, [{ t: 2, s: 0 }, { t: 2, s: 0 }]);
  await gpu.run();
  await confirmShown(w, ch);
  await gpu.run();   // done: 2 pages read (6) + 4 boxes = 10
  assert.deepEqual([(await detail(w, ch)).box.credits, used(w, ch.id), w.r2.json(`ch/${USER}/${ch.id}/status.json`).state], [10, 10, "done"]);
  const billed0 = row(w, ch.id).billed;
  // a free edit is sent (its task time), and the status the store has is older than it, with a page marked as failed
  w.advance(60);
  assert.equal((await sendTask(w, ch, "edit", { page: "001" })).status, 200);
  const t0 = w.now / 1000;
  await statusWrites(w, ch.id, { state: "done", n_pages: 2, n_done: 2, rev: 50, updated: t0 - 60, bx: { ...gpu.bx(), rf: 1 } });
  const { out: d1, logs: l1 } = await quiet(() => detail(w, ch));
  assert.deepEqual([d1.box.credits, d1.box.failed_pages, used(w, ch.id), row(w, ch.id).billed, l1.filter((l) => l.startsWith("alarm"))],
    [10, 0, 10, billed0, []], "not settled: the page shows what the ledger holds; the row's record unchanged");
  // past the task's grace time the status is settled: the reading comes back (not lost to the read before), and a done
  // project that gives a reading back is an alarm, said once
  w.advance(36 * 60);
  const { out: d2, logs: l2 } = await quiet(() => detail(w, ch));
  assert.deepEqual([d2.box.credits, d2.box.failed_pages, used(w, ch.id), moves(w, ch.id).at(-1)], [7, 1, 7, ["back", 0, 3]]);
  assert.deepEqual(l2.filter((l) => l.startsWith("alarm")), [`alarm: box failed pages given back on a done project ${USER} ${ch.id}`]);
  const { out: d3, logs: l3 } = await quiet(() => detail(w, ch));
  assert.deepEqual([d3.box.credits, used(w, ch.id), l3.filter((l) => l.startsWith("alarm"))], [7, 7, []], "once");
  assert.equal(check(w).ok, true, JSON.stringify(check(w)));
});

/** A done project of two pages of 2 boxes each, charged 10; -> {ch, gpu, up}: up = its counts with one box more (held by
 *  nothing) and one page marked failed. */
async function roseAndFailed(w) {
  const { ch, gpu } = await started(w, [{ t: 2, s: 0 }, { t: 2, s: 0 }]);
  await gpu.run();
  await confirmShown(w, ch);
  await gpu.run();   // done: 2 pages read (6) + 4 boxes = 10
  assert.deepEqual([(await detail(w, ch)).box.credits, used(w, ch.id)], [10, 10]);
  const b = gpu.bx();
  return { ch, gpu, up: { ...b, n: { ...b.n, app: b.n.app + 1 }, ok: { ...b.ok, app: b.ok.app + 1 }, rf: 1 } };
}
const alarms = (logs) => logs.filter((l) => l.startsWith("alarm"));
const billedCRW = (w, ch) => { const b = row(w, ch.id).billed; return [b.c, b.rc, b.w]; };

test("counts that rose with nothing held and a page marked failed in the same settled status: the rise is written off, the reading comes back beside it, both alarms", async () => {
  const w = await makeWorld({ env: ON });
  const { ch, up } = await roseAndFailed(w);
  w.advance(60);
  await statusWrites(w, ch.id, { state: "done", n_pages: 2, n_done: 2, rev: 70, updated: w.now / 1000, bx: up });
  const { out: d1, logs: l1 } = await quiet(() => detail(w, ch));
  // 11 (the box held by nothing is written off: 10) less the failed page's reading (3) = 7 (on 3713ead + FREEADD 8: the
  // give-back masked the rise, no "rose" alarm)
  assert.deepEqual([d1.box.credits, used(w, ch.id), d1.box.failed_pages, billedCRW(w, ch)], [7, 7, 1, [11, 3, 1]]);
  assert.deepEqual(alarms(l1), [`alarm: box counts rose without a hold ${USER} ${ch.id}`,
    `alarm: box failed pages given back on a done project ${USER} ${ch.id}`]);
  const { out: d2, logs: l2 } = await quiet(() => detail(w, ch));
  assert.deepEqual([d2.box.credits, used(w, ch.id), billedCRW(w, ch), alarms(l2)], [7, 7, [11, 3, 1], []], "once");
  assert.equal(check(w).ok, true, JSON.stringify(check(w)));
});

test("the same in a status not settled yet: the rise is written off at once, the charge stays the ledger's; the reading comes back at the settle", async () => {
  const w = await makeWorld({ env: ON });
  const { ch, up } = await roseAndFailed(w);
  w.advance(60);
  assert.equal((await sendTask(w, ch, "edit", { page: "001" })).status, 200);
  const t0 = w.now / 1000;
  await statusWrites(w, ch.id, { state: "done", n_pages: 2, n_done: 2, rev: 50, updated: t0 - 60, bx: up });
  const { out: d1, logs: l1 } = await quiet(() => detail(w, ch));
  assert.deepEqual([d1.box.credits, used(w, ch.id), billedCRW(w, ch), alarms(l1)],
    [10, 10, [11, 0, 1], [`alarm: box counts rose without a hold ${USER} ${ch.id}`]], "not settled: written off, nothing given back yet");
  w.advance(36 * 60);
  const { out: d2, logs: l2 } = await quiet(() => detail(w, ch));
  assert.deepEqual([d2.box.credits, used(w, ch.id), moves(w, ch.id).at(-1), billedCRW(w, ch), alarms(l2)],
    [7, 7, ["back", 0, 3], [11, 3, 1], [`alarm: box failed pages given back on a done project ${USER} ${ch.id}`]]);
  const { out: d3, logs: l3 } = await quiet(() => detail(w, ch));
  assert.deepEqual([d3.box.credits, used(w, ch.id), alarms(l3)], [7, 7, []], "once");
  assert.equal(check(w).ok, true, JSON.stringify(check(w)));
});

test("a box project whose GPU job wrote no counts (older than the rule): the reading of its lettered pages, an alarm", async () => {
  const w = await makeWorld({ env: ON });
  const { ch } = await started(w, PAGES3);
  w.advance(5);
  await statusWrites(w, ch.id, { state: "done", n_pages: 3, n_done: 3, rev: 2 });
  const { out: d, logs } = await quiet(() => detail(w, ch));
  assert.deepEqual([d.box.credits, d.box.pages, d.box.boxes, used(w, ch.id)], [9, 3, 0, 9]);
  assert.ok(logs.includes(`alarm: box project without counts ${USER} ${ch.id}`), logs.join("\n"));
});

test("a continue in a later month takes no free credits of that month (while credits are sold; test/free_month.test.mjs: while none are)", async () => {
  const w = await makeWorld({ env: ON, onSale: true });
  const { ch, gpu } = await started(w, [{ t: 5, s: 0 }, { t: 5, s: 0 }]);
  await gpu.run();
  await confirmShown(w, ch);
  await gpu.run(undefined, { failAfter: 1 });
  assert.equal((await detail(w, ch)).box.credits, 8);
  w.now = Date.UTC(2026, 11, 2, 3, 0, 0);   // December
  assert.equal((await w.call("GET", "/api/account")).data.free_left, 100);
  const c = await sendTask(w, ch, "continue");
  assert.deepEqual([c.status, c.data.code, c.data.credits, c.data.available], [402, "continue_needs_credits", 8, 0]);
  buy(w, 20);
  assert.equal((await sendTask(w, ch, "continue")).data.held, 8);
  assert.deepEqual([job(w, ch.id).free_held, job(w, ch.id).paid_held], [0, 8]);
  await gpu.run();
  assert.deepEqual([(await detail(w, ch)).box.credits, job(w, ch.id).free_used, job(w, ch.id).paid_used, w.supa.balance(USER)], [16, 8, 8, 12]);
  assert.equal((await w.call("GET", "/api/account")).data.free_left, 100);
});

test("an Hy4 project at Hy4's rate; switched to Gemma 4, the boxes confirmed at Hy4's rate keep it (rule c): the charge is the start + the confirmed quote; a later quote is at the app's rate", async () => {
  const w = await makeWorld({ env: { ...ON, HY4_TRANSLATOR: "1", PRICE_HY4_PCT: "50" } });
  const { ch, gpu } = await started(w, [{ t: 6, s: 0 }, { t: 6, s: 0 }, { t: 6, s: 0 }, { t: 6, s: 0 }], { options: { src: "ja", dst: "ko", translator: "hy4" } });
  assert.deepEqual([held(w, ch.id), row(w, ch.id).price.pct.hy4], [6, 50]);   // 4 pages x 3 at 50 %
  await gpu.run();
  let d = await detail(w, ch);
  assert.deepEqual([d.box.credits, d.box.quote], [6, { n: 24, a: 0, new: 24, new_a: 0, read: 0, credits: 12, parts: [{ k: "text", n: 24, credits: 12 }], pct: 50 }]);
  // the fourth page is hidden at the quote (free): its 6 boxes are not confirmed
  assert.equal((await sendTask(w, ch, "edit", { page: "004", page_action: "hide" })).status, 200);
  await gpu.run(undefined, { edit: (pages) => { pages[3].hidden = true; } });
  d = await detail(w, ch);
  assert.deepEqual(d.box.quote, { n: 18, a: 0, new: 18, new_a: 0, read: 0, credits: 9, parts: [{ k: "text", n: 18, credits: 9 }], pct: 50 });
  assert.equal((await confirmShown(w, ch)).data.held, 9);   // the confirmed quote: "at most 9" more
  await gpu.run(undefined, { failAfter: 1 });   // Hy4 lettered one page, then could not be reached
  d = await detail(w, ch);
  // (2 x 3 + 6) / 2 (the two unfinished pages' reading comes back); ▶ Continue at Hy4: (12 + 18) / 2 - 6. The switch
  // holds the same: the reading was Hy4's, and the 12 boxes left were confirmed at Hy4's rate
  assert.deepEqual([d.state, d.box.credits, d.box.failed_pages, d.box.next, d.box.next_switch],
    ["failed", 6, 2, { credits: 9, up_to: null }, { credits: 9, up_to: null }]);
  const s = await w.call("POST", `/api/projects/${ch.id}/resume`, { body: { envelope: await sealFor(w, ch, "continue", {}), translator: "gemma", next: await shownNext(w, ch, undefined, "next_switch") } });
  assert.deepEqual([s.status, w.modal.tasks.at(-1).translator, w.modal.tasks.at(-1).bx, row(w, ch.id).options.translator], [200, "gemma", 1, undefined]);
  assert.deepEqual([s.data.held, row(w, ch.id).hy4_ok], [9, { n: 18, a: 0 }]);
  assert.equal("hy4_ok" in (await w.call("GET", "/api/projects")).data.jobs.find((p) => p.id === ch.id), false, "kept in the row only");
  await gpu.run();
  d = await detail(w, ch);
  // Gemma 4 lettered the 12 boxes; never above the start + the confirmed quote: 6 + 9
  assert.deepEqual([d.state, d.box.credits, used(w, ch.id), gpu.bx().hy4.n, gpu.bx().n.app], ["done", 15, 15, 6, 18]);
  // the fourth page shown again: its boxes were never confirmed, so a new quote, at the app's rate (6 boxes x 1)
  await sendTask(w, ch, "edit", { page: "004", page_action: "show" });
  await gpu.run(undefined, { edit: (pages) => { pages[3].hidden = false; } });
  d = await detail(w, ch);
  assert.deepEqual([d.state, d.box.quote], ["awaiting", { n: 24, a: 0, new: 6, new_a: 0, read: 0, credits: 6, parts: [{ k: "text", n: 6, credits: 6 }] }]);
  assert.equal((await confirmShown(w, ch)).data.held, 6);
  await gpu.run();
  d = await detail(w, ch);
  assert.deepEqual([d.state, d.box.credits, used(w, ch.id)], ["done", 21, 21]);   // (12 + 24) - (12 + 18) x 50 %
  const not = await w.call("POST", `/api/projects/${ch.id}/resume`, { body: { envelope: await sealFor(w, ch, "continue", {}), translator: "gemma", next: await shownNext(w, ch, undefined, "next_switch") } });
  assert.deepEqual([not.status, not.data.code], [409, "not_hy4"]);
  assert.equal(check(w).ok, true, JSON.stringify(check(w)));
});

test("the daily job: an expired box project that nobody read is settled by its counts; the money records are checked", async () => {
  const w = await makeWorld({ env: ON });
  const { ch, gpu } = await started(w, PAGES3);
  await gpu.run();
  await confirmShown(w, ch);
  await gpu.run();   // done; never read again: its second hold is still open
  assert.deepEqual([job(w, ch.id).status, held(w, ch.id)], ["held", 19]);
  w.advance(15 * 86400);
  const { out, logs } = await quiet(() => dailyJob(w.env, { fetch: w.fetch, now: () => w.now }));
  assert.deepEqual([job(w, ch.id).status, used(w, ch.id), held(w, ch.id)], ["settled", 28, 0]);
  assert.deepEqual(out.billing, { ok: true, projects: 1, c1: 0, c2: 0, c3: 0, c4: 0, c5: 0, c6: 0, c7: 0, c8: 0, c9: 0, c10: 0 });
  assert.ok(logs.includes("billing check ok projects 1"), logs.join("\n"));
  assert.equal(row(w, ch.id), undefined, "settled, then its row went");
  // a record that does not add up: an alarm line with the checks that are not 0, counts only; the run shows no failure
  job(w, ch.id).paid_used += 5;
  job(w, ch.id).quote = 1;
  const { out: o2, logs: l2 } = await quiet(() => dailyJob(w.env, { fetch: w.fetch, now: () => w.now }));
  assert.deepEqual([o2.billing.ok, o2.billing.c1, o2.billing.c3], [false, 1, 1]);
  const line = l2.find((l) => l.startsWith("alarm: billing check"));
  assert.match(line, /^alarm: billing check projects 1 c1 1 c3 1( c4 1)?$/);
  assert.equal(l2.join("\n").includes(USER) || l2.join("\n").includes(ch.id), false, "no user, no project in the daily lines");
});

test("a database whose schema.sql run is older than the rule: the check is skipped with an alarm, a start holds nothing", async () => {
  const w = await makeWorld({ env: ON });
  w.supa.noBoxRule = true;
  const { out, logs } = await quiet(() => dailyJob(w.env, { fetch: w.fetch, now: () => w.now }));
  assert.equal(out.billing, null);
  assert.ok(logs.includes("alarm: billing_check missing: run schema.sql"), logs.join("\n"));
  const ch = await newProject(w, { files: pics(2) });
  const { out: s } = await quiet(() => sendTask(w, ch, "start", {}));
  assert.ok(s.status >= 500, JSON.stringify(s.data));
  assert.deepEqual([w.supa.tables.jobs.length, w.modal.tasks.length, row(w, ch.id).started], [0, 0, 0]);
  const h = await w.call("GET", "/api/account/history");
  assert.deepEqual([h.status, h.data.free_unit, h.data.projects], [200, "credit", []]);
  // with the switch off the missing check is nobody's alarm (the database's short answer is in the log, as for any call)
  const off = await makeWorld();
  off.supa.noBoxRule = true;
  const { out: o2, logs: l2 } = await quiet(() => dailyJob(off.env, { fetch: off.fetch, now: () => off.now }));
  assert.deepEqual([o2.billing, l2.filter((l) => l.startsWith("alarm")), l2.filter((l) => l.includes("billing"))],
    [null, [], ["supabase POST rpc/billing_check 404 PGRST202"]]);
});

test("the account's deletion and a new account key settle an open box hold by the project's counts", async () => {
  for (const how of ["delete", "key"]) {
    const w = await makeWorld({ env: { ...ON, FREE_CREDITS_PER_MONTH: "10" } });
    buy(w, 40);
    const { ch, gpu } = await started(w, PAGES3);
    await gpu.run();
    await confirmShown(w, ch);
    await gpu.run();   // done, not read: the hold of the confirm is open (1 free credit + 18 bought ones)
    assert.deepEqual([job(w, ch.id).status, job(w, ch.id).free_held, job(w, ch.id).paid_held], ["held", 1, 18]);
    if (how === "key") await withCode(w);
    const r = how === "delete" ? await w.call("POST", "/api/account/delete", { body: {} })
      : await w.call("POST", "/api/key/reset", { body: { id: (await WT.makeAccountKey()).id } });
    assert.equal(r.status, 200, `${how} ${JSON.stringify(r.data)}`);
    if (how === "key") {
      assert.deepEqual([job(w, ch.id).status, job(w, ch.id).free_used, job(w, ch.id).paid_used, held(w, ch.id)], ["settled", 10, 18, 0]);
      assert.equal(check(w, 10).ok, true, JSON.stringify(check(w, 10)));
    } else {
      // the record the law asks for: the project's pages read and the bought credits it took, nothing that names it
      const usage = w.supa.tables["retention.records"].filter((x) => x.kind === "usage");
      assert.deepEqual(usage.map((x) => [x.pages, x.credits]), [[3, 18]], JSON.stringify(w.supa.tables["retention.records"]));
      assert.equal(r.data.balance, 22);
    }
  }
});

test("a confirm cut short (the Worker gone after its hold, before it, after its send): the next read settles it", async () => {
  const GRACE = 36 * 60;
  // after the hold, before the send: the credits are held, nothing runs
  let w = await makeWorld({ env: ON });
  let { ch, gpu } = await started(w, PAGES3);
  await gpu.run();
  let { q, envelope } = await quoteReady(w, ch);
  assert.equal(q.credits, 19);
  let sent = w.modal.tasks.length;
  let logs = await cutCall(w, (what) => what === "rpc/hold_credits", "after", () => confirm(w, ch, q, { envelope }));
  assert.deepEqual([held(w, ch.id), w.modal.tasks.length, row(w, ch.id).held], [19, sent, true]);
  // the row says "a task under way": for the task's grace time the project counts as at work, nothing more is held
  let d = await detail(w, ch);
  assert.deepEqual([d.state, d.box.quote], ["queued", null]);
  const again = await confirm(w, ch, q, { envelope: await sealFor(w, ch, "continue", { quote: { n: q.n, a: q.a } }) });
  assert.deepEqual([again.status, again.data.code, held(w, ch.id), w.modal.tasks.length], [409, "busy", 19, sent]);
  // after it the read finds the project as it rested: the whole hold comes back, the quote is shown again
  w.advance(GRACE);
  const { out: d1, logs: l1 } = await quiet(() => detail(w, ch));
  assert.deepEqual([d1.state, d1.note_code, d1.box.quote, d1.box.credits], ["awaiting", "quote", { n: 16, a: 3, new: 16, new_a: 3, read: 0, credits: 19, parts: [{ k: "text", n: 13, credits: 13 }, { k: "art", n: 3, credits: 6 }] }, 9]);
  assert.deepEqual([job(w, ch.id).status, held(w, ch.id), used(w, ch.id), row(w, ch.id).held], ["settled", 0, 9, false]);
  assert.deepEqual([...logs, ...l1].filter((l) => l.startsWith("alarm")), []);
  // and the project goes on as if the cut call had never been made
  assert.equal((await confirmShown(w, ch)).status, 200);
  await gpu.run();
  d = await detail(w, ch);
  assert.deepEqual([d.state, used(w, ch.id), held(w, ch.id), check(w).ok], ["done", 28, 0, true]);
  assert.deepEqual(moves(w, ch.id).map((m) => m[0]), ["hold", "release", "hold", "release", "hold", "release"]);

  // before the hold: the row says "held", the ledger holds nothing
  w = await makeWorld({ env: ON });
  ({ ch, gpu } = await started(w, PAGES3));
  await gpu.run();
  ({ q, envelope } = await quoteReady(w, ch));
  const before = moves(w, ch.id);
  logs = await cutCall(w, (what) => what === "rpc/hold_credits", "before", () => confirm(w, ch, q, { envelope }));
  assert.deepEqual([held(w, ch.id), row(w, ch.id).held, job(w, ch.id).status], [0, true, "settled"]);
  w.advance(GRACE);
  d = await detail(w, ch);
  assert.deepEqual([d.state, d.box.quote.credits, row(w, ch.id).held, moves(w, ch.id)], ["awaiting", 19, false, before]);
  assert.equal((await confirmShown(w, ch)).status, 200);
  await gpu.run();
  await detail(w, ch);
  assert.deepEqual([used(w, ch.id), held(w, ch.id), check(w).ok], [28, 0, true]);

  // after the send: the task runs, and its end is settled as always (the row said "held" before the ledger did)
  w = await makeWorld({ env: ON });
  ({ ch, gpu } = await started(w, PAGES3));
  await gpu.run();
  ({ q, envelope } = await quoteReady(w, ch));
  sent = w.modal.tasks.length;
  logs = await cutCall(w, (what) => what === "send", "after", () => confirm(w, ch, q, { envelope }));
  assert.deepEqual([held(w, ch.id), w.modal.tasks.length, row(w, ch.id).held], [19, sent + 1, true]);
  await gpu.run();
  const { out: d2, logs: l2 } = await quiet(() => detail(w, ch));
  assert.deepEqual([d2.state, d2.box.credits, used(w, ch.id), held(w, ch.id), row(w, ch.id).held, check(w).ok], ["done", 28, 28, 0, false, true]);
  assert.deepEqual([...logs, ...l2].filter((l) => l.startsWith("alarm")), []);
});

test("credits held that the row does not know of: the next confirm is refused once, and the read after it settles them", async () => {
  const w = await makeWorld({ env: ON });
  const { ch, gpu } = await started(w, PAGES3);
  await gpu.run();
  await detail(w, ch);
  // (made up: a hold whose row write was lost)
  w.supa.holdNamed({ p_user: USER, p_job: ch.id, p_credits: 19, p_free_per_month: 100, p_since: "2026-11-01T00:00:00.000Z", p_engine: "a" });
  assert.deepEqual([held(w, ch.id), row(w, ch.id).held], [19, false]);
  const sent = w.modal.tasks.length;
  const r = await confirmShown(w, ch);
  assert.deepEqual([r.status, r.data.code, w.modal.tasks.length, held(w, ch.id), row(w, ch.id).held], [409, "started_already", sent, 19, true]);
  w.advance(36 * 60);
  const { out: d, logs } = await quiet(() => detail(w, ch));
  assert.deepEqual([d.state, d.box.quote.credits, job(w, ch.id).status, held(w, ch.id), used(w, ch.id), row(w, ch.id).held],
    ["awaiting", 19, "settled", 0, 9, false]);
  assert.deepEqual(logs.filter((l) => l.startsWith("alarm")), []);
  assert.equal((await confirmShown(w, ch)).status, 200);
  await gpu.run();
  await detail(w, ch);
  assert.deepEqual([used(w, ch.id), held(w, ch.id), check(w).ok], [28, 0, true]);
});

test("F4: the GPU container's clock ahead of the Worker's: a confirm right after the rest keeps its hold until the run", async () => {
  const w = await makeWorld({ env: ON });
  const { ch, gpu } = await started(w, PAGES3);
  gpu.ahead = 60;
  await gpu.run();
  assert.deepEqual([(await detail(w, ch)).state, job(w, ch.id).status, used(w, ch.id)], ["awaiting", "settled", 9]);
  const r = await confirmShown(w, ch);   // at once (an agent, a quick click): within the 60 s
  assert.deepEqual([r.status, r.data.held], [200, 19]);
  assert.ok(row(w, ch.id).task_at >= w.now / 1000 + 50, "the task's time is not before the status read for it");
  // the page's own read right after: the project counts as at work, so its new hold is not settled from the old rest
  const d = await detail(w, ch);
  assert.deepEqual([d.state, job(w, ch.id).status, held(w, ch.id)], ["queued", "held", 19]);
  await gpu.run();
  const e = await detail(w, ch);
  assert.deepEqual([e.state, used(w, ch.id), held(w, ch.id), check(w).ok], ["done", 28, 0, true]);
});

test("F4: a give-back at rest leaves alone a hold a task opened after the row was read (the row is a snapshot)", async () => {
  const w = await makeWorld({ env: ON });
  const { ch, gpu } = await started(w, PAGES3);
  await gpu.run();
  await detail(w, ch);   // settled at the quote: the reading of 3 pages
  // a confirm's hold, opened while this read still has the row from before it (row.held false; made up here)
  w.supa.holdNamed({ p_user: USER, p_job: ch.id, p_credits: 19, p_free_per_month: 100, p_since: "2026-11-01T00:00:00.000Z", p_engine: "a" });
  // the status the read finds counts 2 pages as failed: their reading would come back with nothing held
  gpu.pages[0].failed = gpu.pages[1].failed = true;
  await gpu.write("failed", { error_code: "fault" });
  const { out: d } = await quiet(() => detail(w, ch));
  assert.deepEqual([d.state, d.box.failed_pages, job(w, ch.id).status, held(w, ch.id), used(w, ch.id)], ["failed", 2, "held", 19, 9]);
  assert.deepEqual(moves(w, ch.id).map((m) => m[0]), ["hold", "release", "hold"]);   // no give-back closed the new hold
});

test("a start cut short: the row never says started, and everything held for it comes back", async () => {
  // after the send: the GPU job reads the pages, the project rests at a quote nobody can open or confirm
  let w = await makeWorld({ env: ON });
  let ch = await newProject(w, { files: pics(3), options: { src: "ja", dst: "ko" } });
  let envelope = await sealFor(w, ch, "start", { title: "made-up" });
  let logs = await cutCall(w, (what) => what === "send", "after", () => sendTask(w, ch, "start", {}, { envelope }));
  assert.deepEqual([held(w, ch.id), w.modal.tasks.length, !!row(w, ch.id).started], [9, 1, false]);
  const gpu = new BoxGpu(w, ch, PAGES3);
  await gpu.run();
  w.advance(21 * 60);
  const { out: l1, logs: g1 } = await quiet(() => w.call("GET", "/api/projects"));
  const listed = l1.data.jobs.find((j) => j.id === ch.id);
  assert.deepEqual([listed.state, listed.error_code], ["failed", "upload_incomplete"]);
  assert.deepEqual([job(w, ch.id).status, held(w, ch.id), used(w, ch.id), row(w, ch.id).released, check(w).ok], ["settled", 0, 0, true, true]);
  assert.deepEqual([...logs, ...g1].filter((l) => l.startsWith("alarm")), []);
  const n = moves(w, ch.id).length;
  await w.call("GET", "/api/projects");
  assert.equal(moves(w, ch.id).length, n, "settled once");

  // after the hold, before anything was sent
  w = await makeWorld({ env: ON });
  ch = await newProject(w, { files: pics(3), options: { src: "ja", dst: "ko" } });
  envelope = await sealFor(w, ch, "start", { title: "made-up" });
  // (an account's first hold of free credits goes through free_first_hold: hold_credits and the network's count in one)
  logs = await cutCall(w, (what) => what === "rpc/hold_credits" || what === "rpc/free_first_hold", "after",
    () => sendTask(w, ch, "start", {}, { envelope }));
  assert.deepEqual([held(w, ch.id), w.modal.tasks.length, !!row(w, ch.id).started], [9, 0, false]);
  w.advance(21 * 60);
  await w.call("GET", "/api/projects");
  // (the Worker's own first status.json may be there or not: nothing ran, and once the project counts as ended all comes back)
  w.advance(31 * 60);
  await w.call("GET", "/api/projects");
  assert.deepEqual([job(w, ch.id).status, held(w, ch.id), used(w, ch.id), row(w, ch.id).released, check(w).ok], ["settled", 0, 0, true, true]);

  // the person never comes back: the daily sweep settles it when the project's keep time is over (the row said "held"
  // before the ledger did), then the project goes; and a list read after the keep time does the same
  for (const how of ["sweep", "list"]) {
    w = await makeWorld({ env: ON });
    ch = await newProject(w, { files: pics(3), options: { src: "ja", dst: "ko" } });
    envelope = await sealFor(w, ch, "start", { title: "made-up" });
    logs = await cutCall(w, (what) => what === "send", how === "sweep" ? "after" : "before", () => sendTask(w, ch, "start", {}, { envelope }));
    assert.deepEqual([held(w, ch.id), !!row(w, ch.id).started, row(w, ch.id).held], [9, false, true]);
    w.advance(16 * 86400);
    const { logs: g } = await quiet(() => (how === "sweep" ? dailyJob(w.env, { fetch: w.fetch, now: () => w.now }) : w.call("GET", "/api/projects")));
    assert.deepEqual([job(w, ch.id).status, held(w, ch.id), used(w, ch.id), check(w).ok], ["settled", 0, 0, true], how);
    if (how === "list") await w.call("GET", "/api/projects");
    assert.equal(row(w, ch.id), undefined, `${how}: the expired project is gone`);
    assert.deepEqual([...logs, ...g].filter((l) => l.startsWith("alarm")), [], how);
  }
});

test("pages without any text that failed on our side: not charged, not finished; the ▶ Continue holds their reading and takes it once", async () => {
  const w = await makeWorld({ env: ON });
  const { ch, gpu } = await started(w, [{ t: 0, s: 0 }, { t: 0, s: 0 }]);
  await gpu.run(undefined, { failRead: 2 });
  let d = await detail(w, ch);
  assert.deepEqual([d.state, d.n_done, d.box.credits, d.box.failed_pages, d.box.next, used(w, ch.id)], ["failed", 0, 0, 2, { credits: 6, up_to: null }, 0]);
  const c = await sendTask(w, ch, "continue");
  assert.deepEqual([c.status, c.data.held], [200, 6]);
  await gpu.run();
  d = await detail(w, ch);
  assert.deepEqual([d.state, d.n_done, d.box.credits, d.box.failed_pages, used(w, ch.id), held(w, ch.id)], ["done", 2, 6, 0, 6, 0]);
  assert.equal(check(w).ok, true, JSON.stringify(check(w)));
});
