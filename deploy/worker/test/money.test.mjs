// SPDX-License-Identifier: AGPL-3.0-only
// Pages and money: a task never letters more pages than are held for it. Every task that letters pages is sent with
// max_pages = the pages lettered before + the pages held now; a project whose page count the Worker cannot know (an
// archive, a PDF, pictures that may be cut as a strip) holds the whole allowance and the settle gives back the rest;
// every finished project is settled before a new hold; a ▶ Continue in a later month takes no free pages of the new month.
// Made-up projects only.
import "../testlib/webcrypto.mjs";
import { test } from "node:test";
import assert from "node:assert/strict";
import { makeWorld, newProject, startedProject, sendTask, statusWrites, runLastTask, withCode, pics, WT, PAID_PAGES, USER } from "../testlib/world.mjs";
import { Ledger, monthStartIso, lotOf, LOT_PERCENTS } from "../src/ledger.js";
import { limitsFrom } from "../src/limits.js";

let seq = 9000;
const arch = (s, kind = "archive", name = "c.cbz") => [{ name, bytes: new TextEncoder().encode(`made-up archive ${s}`), kind }];
const buy = (w, n, order) => w.supa.tables.credits_ledger.push({ id: ++seq, user_id: USER, delta: n, reason: "purchase:polar",
  ref: `polar:${order}`, job_id: null, created_at: new Date(w.now).toISOString() });
const job = (w, id) => w.supa.tables.jobs.find((j) => j.id === id);
const held = (w, id) => (job(w, id) ? job(w, id).free_held + job(w, id).paid_held : 0);
const used = (w, id) => (job(w, id) ? job(w, id).free_used + job(w, id).paid_used : 0);
const charged = (w) => w.supa.tables.jobs.reduce((s, j) => s + j.free_used + j.paid_used, 0);
const end = async (w, ch, n, done = n, state = "done") => {
  w.advance(60);
  await statusWrites(w, ch.id, { state, n_pages: n, n_done: done, error_code: state === "failed" ? "fault" : "" });
};
/** The invariant, right after a task was sent: max_pages = pages lettered (and paid) before + pages held now. */
const bounded = (w, ch) => {
  const t = w.modal.tasks.at(-1);
  assert.equal(t.job, ch.id);
  assert.equal(t.max_pages, used(w, ch.id) + held(w, ch.id), `max_pages ${t.max_pages} vs held ${held(w, ch.id)}`);
  return t.max_pages;
};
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

// ---------------------------------------------------------------- the lazy-settle abuse
test("archives declared as 1 page, never opened before the next start: every page lettered is charged", async () => {
  const w = await makeWorld();   // free: 30 pages a month, 20 per project
  const { out, logs } = await quiet(async () => {
    const maxes = [];
    let lettered = 0;
    let refused = null;
    for (let i = 0; i < 30; i++) {
      const ch = await newProject(w, { files: arch(i), pages: 1 });
      if (!ch.id) { refused = ch.create; break; }
      const s = await sendTask(w, ch, "start", { title: "made-up" });
      if (s.status !== 200) { refused = s; break; }
      maxes.push(bounded(w, ch));
      w.advance(5);
      await statusWrites(w, ch.id, { state: "done", n_pages: maxes.at(-1), n_done: maxes.at(-1) });   // as much as allowed
      lettered += maxes.at(-1);
      w.advance(60);
    }
    await w.call("GET", "/api/projects");
    return { maxes, lettered, refused };
  });
  assert.deepEqual(out.maxes, [20, 10]);
  assert.equal(out.lettered, 30);
  assert.equal(charged(w), 30);
  assert.deepEqual([out.refused.status, out.refused.data.code], [402, "no_pages_left"]);
  assert.equal(logs.filter((l) => l.includes("not covered")).length, 0);
});

test("settle before every hold: two archives made at once, the first done and never read, then the second started", async () => {
  const w = await makeWorld();
  const a = await newProject(w, { files: arch("a"), pages: 1 });
  const b = await newProject(w, { files: arch("b"), pages: 1 });
  assert.equal((await sendTask(w, a, "start", {})).status, 200);
  assert.equal(bounded(w, a), 20);
  await end(w, a, 20);   // the list is not read
  assert.equal(job(w, a.id).status, "held");
  assert.equal((await sendTask(w, b, "start", {})).status, 200);
  assert.equal(job(w, a.id).status, "settled");   // settled by the start, before its hold
  assert.equal(bounded(w, b), 10);
  await end(w, b, 10);
  await w.call("GET", "/api/projects");
  assert.equal(charged(w), 30);
});

// ---------------------------------------------------------------- what is held at start
test("pages known (separate pictures) are held as counted; otherwise the whole allowance", async () => {
  const cases = [
    ["pictures, a source without strips", { files: pics(3), options: { src: "ja", dst: "ko" } }, 3],
    ["pictures, separate pages chosen", { files: pics(3), options: { src: "ko", dst: "en", strip: false } }, 3],
    ["pictures, the shape decides (a strip source)", { files: pics(3), options: { src: "ko", dst: "en" } }, 20],
    ["pictures, one strip chosen", { files: pics(3), options: { src: "ja", dst: "ko", strip: true } }, 20],
    ["a .cbz", { files: arch("x"), pages: 3, options: { src: "ja", dst: "ko" } }, 20],
    ["a .pdf", { files: arch("x", "pdf", "c.pdf"), pages: 3, options: { src: "ja", dst: "ko", strip: false } }, 20],
    ["pictures and a .zip", { files: [...pics(2), ...arch("x", "archive", "c.zip")], pages: 3, options: { src: "ja", dst: "ko" } }, 20],
  ];
  for (const [what, o, want] of cases) {
    const w = await makeWorld();
    const ch = await newProject(w, o);
    assert.ok(ch.id, what);
    assert.equal((await sendTask(w, ch, "start", {})).status, 200, what);
    assert.equal(held(w, ch.id), want, what);
    assert.equal(bounded(w, ch), want, what);
  }
  // through the fake pipeline: 3 pictures, 3 held, 3 lettered and charged
  const w = await makeWorld();
  const ch = await startedProject(w, { files: pics(3), options: { src: "ja", dst: "ko" } });
  await runLastTask(w);
  assert.equal((await w.call("GET", `/api/projects/${ch.id}`)).data.n_done, 3);
  assert.deepEqual([job(w, ch.id).status, job(w, ch.id).free_used], ["settled", 3]);
});

test("the page's count of an archive is a hint: more than the user has is refused, fewer still holds the allowance", async () => {
  const w = await makeWorld({ env: { FREE_PAGES_PER_MONTH: "8" } });
  const big = await newProject(w, { files: arch("big"), pages: 12 });
  assert.deepEqual([big.create.status, big.create.data.code, big.create.data.available], [402, "not_enough_pages", 8]);
  const ch = await newProject(w, { files: arch("small"), pages: 2 });
  assert.equal((await sendTask(w, ch, "start", {})).status, 200);
  assert.equal(bounded(w, ch), 8);
});

// ---------------------------------------------------------------- ▶ Continue, edit, redo
test("continue: held = the bound less the pages lettered; known count and archive", async () => {
  const w = await makeWorld();
  const a = await startedProject(w, { files: pics(4), options: { src: "ja", dst: "ko" } });   // 4 known pages
  await end(w, a, 4, 1, "failed");
  await w.call("GET", "/api/projects");
  assert.equal(used(w, a.id), 1);
  w.advance(5);
  assert.equal((await sendTask(w, a, "continue")).status, 200);
  assert.equal(held(w, a.id), 3);
  assert.equal(bounded(w, a), 4);
  await end(w, a, 4);
  await w.call("GET", "/api/projects");
  assert.equal(used(w, a.id), 4);

  const b = await newProject(w, { files: arch("b"), pages: 10 });   // 26 free pages left
  assert.equal((await sendTask(w, b, "start", {})).status, 200);
  assert.equal(bounded(w, b), 20);
  await end(w, b, 15, 5, "failed");
  await w.call("GET", "/api/projects");
  assert.equal(used(w, b.id), 5);   // 21 left this month
  w.advance(5);
  assert.equal((await sendTask(w, b, "continue")).status, 200);
  assert.equal(held(w, b.id), 15);   // min(20 per project, 5 + 21) - 5
  assert.equal(bounded(w, b), 20);
  await end(w, b, 15);
  await w.call("GET", "/api/projects");
  assert.equal(used(w, b.id), 15);
  assert.equal((await w.call("GET", "/api/account")).data.free_left, 30 - 4 - 15);
});

test("continue with no pages left: refused, nothing sent", async () => {
  const w = await makeWorld({ env: { FREE_PAGES_PER_MONTH: "5" } });
  const a = await newProject(w, { files: arch("a"), pages: 5 });
  assert.equal((await sendTask(w, a, "start", {})).status, 200);
  assert.equal(bounded(w, a), 5);
  await end(w, a, 9, 5, "failed");   // the archive had more pages than were held: the job stopped at its limit
  w.advance(5);
  const n = w.modal.tasks.length;
  const r = await sendTask(w, a, "continue");
  assert.deepEqual([r.status, r.data.code, r.data.pages, r.data.available], [402, "not_enough_pages", 4, 0]);
  assert.equal(w.modal.tasks.length, n);
  assert.equal(used(w, a.id), 5);
});

test("edit and redo: only on a project whose pages are all lettered, and never with a page limit above them", async () => {
  const w = await makeWorld();
  const a = await startedProject(w, { files: pics(3), options: { src: "ja", dst: "ko" } });
  await end(w, a, 3, 1, "failed");
  w.advance(5);
  const n = w.modal.tasks.length;
  for (const [action, fields] of [["edit", { page: "001", units: [] }], ["redo", { page: "001", what: "read" }]]) {
    const r = await sendTask(w, a, action, fields);
    assert.deepEqual([r.status, r.data.code, r.data.pages, r.data.done], [409, "not_finished", 3, 1], action);
  }
  assert.equal(w.modal.tasks.length, n);
  assert.equal((await sendTask(w, a, "continue")).status, 200);
  await runLastTask(w);
  await w.call("GET", "/api/projects");
  assert.deepEqual([job(w, a.id).status, used(w, a.id)], ["settled", 3]);
  w.advance(5);
  const r = await sendTask(w, a, "redo", { page: "001", what: "read" });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  assert.deepEqual([w.modal.tasks.at(-1).action, w.modal.tasks.at(-1).max_pages], ["redo", 3]);
  assert.equal(held(w, a.id), 0);
});

// ---------------------------------------------------------------- the paid plan's second project
test("paid plan: a second project while the first holds the whole allowance is told the pages are held", async () => {
  const w = await makeWorld({ env: { FREE_PAGES_PER_MONTH: "0" } });
  buy(w, 50, "ord_paid");
  const a = await newProject(w, { files: arch("a"), pages: 30 });
  assert.equal((await sendTask(w, a, "start", {})).status, 200);
  assert.equal(bounded(w, a), 50);
  const b1 = await newProject(w, { files: pics(5), options: { src: "ja", dst: "ko" } });
  assert.deepEqual([b1.create.status, b1.create.data.code, b1.create.data.pages, b1.create.data.available, b1.create.data.held],
    [409, "pages_held", 5, 0, 50]);
  await end(w, a, 30);   // done, not read yet
  const b = await newProject(w, { files: pics(5), options: { src: "ja", dst: "ko" } });
  assert.equal(b.create.status, 200);
  assert.equal((await sendTask(w, b, "start", {})).status, 200);
  assert.equal(bounded(w, b), 5);
  assert.equal(w.supa.balance(USER), 50 - 30 - 5);
  // a known count holds only itself: what it holds does not come back, so the answer is a plain 402
  const c = await newProject(w, { files: pics(20), options: { src: "ja", dst: "ko" } });
  assert.deepEqual([c.create.status, c.create.data.code, c.create.data.available], [402, "not_enough_pages", 15]);
});

// ---------------------------------------------------------------- the month boundary
test("a continue in a new month takes no free pages of that month: refused without credits, paid with them", async () => {
  const w = await makeWorld({ now: Date.UTC(2026, 10, 30, 23, 40, 0) });   // 30 Nov, 23:40 UTC
  const a = await newProject(w, { files: arch("a"), pages: 20 });
  assert.equal((await sendTask(w, a, "start", {})).status, 200);
  await end(w, a, 40, 20, "failed");
  await w.call("GET", `/api/projects/${a.id}`);
  assert.equal(job(w, a.id).free_used, 20);   // November's
  w.now = Date.UTC(2026, 11, 1, 0, 10, 0);   // 1 Dec, 00:10 UTC
  const r = await sendTask(w, a, "continue");
  assert.deepEqual([r.status, r.data.code, r.data.pages, r.data.available], [402, "continue_needs_credits", 20, 0]);
  const b = await startedProject(w, { files: arch("b"), pages: 20 });
  await end(w, b, 20);
  await w.call("GET", "/api/projects");
  let acct = (await w.call("GET", "/api/account")).data;
  assert.equal(acct.free_left, 10);   // December: 30 - 20, nothing taken twice
  buy(w, 25, "ord_dec");
  w.advance(5);
  assert.equal((await sendTask(w, a, "continue")).status, 200);
  assert.deepEqual([job(w, a.id).free_held, job(w, a.id).paid_held], [0, 25]);   // min(200, 20 + 25) - 20, credits only
  assert.equal(bounded(w, a), 45);
  await end(w, a, 40);
  await w.call("GET", "/api/projects");
  acct = (await w.call("GET", "/api/account")).data;
  assert.deepEqual([acct.free_left, acct.credits], [10, 5]);
  assert.deepEqual([job(w, a.id).free_used, job(w, a.id).paid_used], [20, 20]);
});

test("hold_pages and settle_pages (the twin of schema.sql): no free pages for a row of an earlier month", async () => {
  const w = await makeWorld({ now: Date.UTC(2026, 10, 30, 23, 0, 0) });
  const L = limitsFrom(w.env);
  const led = new Ledger(w.env, (u, i) => w.supa.handle(u, i));
  const id = "20261130-230000_aaaaaa";
  assert.deepEqual(await led.hold(USER, id, 5, w.now, L, ""), { free: 5, paid: 0 });
  await led.settle(USER, id, 2, w.now, L);
  w.now = Date.UTC(2026, 11, 1, 1, 0, 0);
  await assert.rejects(led.hold(USER, id, 3, w.now, L, ""), (e) => e.status === 402 && e.nums.available === 0);
  buy(w, 3, "ord_twin");
  assert.deepEqual(await led.hold(USER, id, 3, w.now, L, ""), { free: 0, paid: 3 });
  assert.equal(await led.startedBefore(USER, id, w.now), true);
  assert.equal(monthStartIso(w.now), "2026-12-01T00:00:00.000Z");
  // the alarm path: pages beyond the hold take no free pages and no credits, whatever the row's month
  const { out, logs } = await quiet(() => led.settle(USER, id, 2 + 3 + 4, w.now, L));
  assert.deepEqual([out.used, out.extra, out.unpaid], [3, 0, 4]);
  assert.equal(logs.length, 1);
  assert.equal((await led.account(USER, w.now, L)).freeLeft, 30);
});

// ---------------------------------------------------------------- the refund line still adds up
test("free credits + every lot's unused = the balance, through an allowance hold and its settle", async () => {
  const w = await makeWorld({ env: { FREE_PAGES_PER_MONTH: "0" } });
  buy(w, 10, "ord_1");
  w.advance(60);
  buy(w, 20, "ord_2");
  const sums = async () => {
    const a = (await w.call("GET", "/api/account")).data;
    assert.equal(a.credits, a.paid_credits + a.free_credits);
    return [a.credits, a.paid_credits, a.free_credits];
  };
  assert.deepEqual(await sums(), [30, 30, 0]);
  const ch = await newProject(w, { files: arch("r"), pages: 4 });
  assert.equal((await sendTask(w, ch, "start", {})).status, 200);
  assert.equal(bounded(w, ch), 30);
  assert.deepEqual(await sums(), [0, 0, 0]);
  await end(w, ch, 12);
  await w.call("GET", "/api/projects");
  assert.deepEqual(await sums(), [18, 18, 0]);
  assert.deepEqual(w.supa._paidLots(USER, 0).map((l) => [l.lot_order, l.lot_unused]), [["ord_1", 0], ["ord_2", 18]]);
});

// ---------------------------------------------------------------- holds settled from the project's own status
const resetKey = async (w) => {
  const k = await WT.makeAccountKey();
  await withCode(w);
  const r = await w.call("POST", "/api/key/reset", { body: { id: k.id } });
  w.accounts.set(USER, k);
  return r;
};

test("a new account key after lettering and fetching the pages (never listed): every page lettered is charged", async () => {
  for (const fetch of ["objects", "file", "nothing"]) {
    const w2 = await makeWorld();
    const ch = await newProject(w2, { files: arch(fetch), pages: 20 });
    assert.equal((await sendTask(w2, ch, "start", {})).status, 200);
    w2.advance(5);
    await statusWrites(w2, ch.id, { state: "done", n_pages: 20, n_done: 20 });
    if (fetch === "objects") assert.equal((await w2.call("GET", `/api/projects/${ch.id}/objects?links=1`)).status, 200);
    if (fetch === "file") {
      const f = await w2.call("GET", `/api/projects/${ch.id}/file/out/001.png`, { headers: { Accept: "application/json" } });
      assert.equal(f.status, 200);
    }
    if (fetch !== "nothing") assert.equal(job(w2, ch.id).status, "settled", fetch);   // settled before the pages went out
    assert.equal((await resetKey(w2)).status, 200);
    assert.deepEqual([job(w2, ch.id).status, used(w2, ch.id)], ["settled", 20], fetch);
    assert.equal((await w2.call("GET", "/api/account")).data.free_left, 10, fetch);
    // the probe's second round: 10 left, a 20-page project is refused
    w2.advance(60);
    const again = await newProject(w2, { files: arch("again"), pages: 20 });
    assert.deepEqual([again.create.status, again.create.data.available], [402, 10], fetch);
  }
});

test("deleting with a refund after lettering and fetching: 90 % of the truly unused credits, the usage record kept", async () => {
  for (const fetch of [true, false]) {
    const w = await makeWorld();
    // 20 days old: past the 14 days of a whole refund of the unused part, within the 12 months of 90 %
    w.supa.tables.credits_ledger.push({ id: ++seq, user_id: USER, delta: 200, reason: "purchase:polar", job_id: null,
      ref: "polar:ord_made_up_0001", created_at: new Date(w.now - 20 * 86400000).toISOString(), amount_minor: 2000, currency: "USD" });
    const ch = await newProject(w, { files: arch("p"), pages: 150 });
    assert.equal((await sendTask(w, ch, "start", {})).status, 200);
    // (an archive holds for the largest project, as far as the credits go: 200 pages 30 + 170, 500 pages 30 + all 200)
    assert.deepEqual([job(w, ch.id).free_held, job(w, ch.id).paid_held], [30, Math.min(200, PAID_PAGES - 30)]);
    w.advance(5);
    await statusWrites(w, ch.id, { state: "done", n_pages: 150, n_done: 150 });
    if (fetch) assert.equal((await w.call("GET", `/api/projects/${ch.id}/objects?links=1`)).status, 200);
    const del = await w.call("POST", "/api/account/delete", { body: { refund: true } });
    assert.equal(del.status, 200, JSON.stringify(del.data));
    const kept = (kind) => w.supa.tables["retention.records"].filter((r) => r.kind === kind);
    // 150 pages = 30 free + 120 credits; 80 of 200 unused: 80 × 2000 / 200 × 90 % = 720
    assert.deepEqual(kept("purchase").map((r) => [r.unused, r.amount_minor]), [[80, 720]], `fetch ${fetch}`);
    assert.deepEqual(kept("usage").map((r) => [r.pages, r.credits]), [[150, 120]], `fetch ${fetch}`);
  }
});

test("a hold whose project status cannot be read is settled as wholly used; an unstarted one without status as unused", async () => {
  // started, then its status.json gone: the whole hold is charged at the key reset
  const w = await makeWorld();
  const ch = await newProject(w, { files: arch("gone"), pages: 3 });
  assert.equal((await sendTask(w, ch, "start", {})).status, 200);
  assert.equal(held(w, ch.id), 20);
  await w.r2.delete([`ch/${USER}/${ch.id}/status.json`]);
  w.advance(40 * 60);
  assert.equal((await resetKey(w)).status, 200);
  assert.deepEqual([job(w, ch.id).status, used(w, ch.id)], ["settled", 20]);
  // the same through a read: the list settles it with the whole hold, not with 0
  const w2 = await makeWorld();
  const c2 = await newProject(w2, { files: arch("gone2"), pages: 3 });
  assert.equal((await sendTask(w2, c2, "start", {})).status, 200);
  await w2.r2.delete([`ch/${USER}/${c2.id}/status.json`]);
  w2.advance(40 * 60);
  await w2.call("GET", "/api/projects");
  assert.deepEqual([job(w2, c2.id).status, used(w2, c2.id)], ["settled", 20]);
  // a hold of a project missing from the list (the list lost a race) with no status: charged at the deletion
  const w3 = await makeWorld({ env: { FREE_PAGES_PER_MONTH: "0" } });   // paid pages: a usage record is kept
  buy(w3, 10, "ord_orphan");
  const L = limitsFrom(w3.env);
  const led = new Ledger(w3.env, (u, i) => w3.supa.handle(u, i));
  await led.hold(USER, "20261124-030000_orphan", 4, w3.now, L, "a");
  assert.equal((await w3.call("POST", "/api/account/delete", { body: { refund: true } })).status, 200);
  assert.deepEqual(w3.supa.tables["retention.records"].filter((r) => r.kind === "usage").map((r) => r.pages), [4]);
  // a project in the list that never started and has no status.json: no task was sent, the hold comes back whole
  const w4 = await makeWorld();
  const c4 = await newProject(w4, { files: arch("never"), pages: 3 });
  await new Ledger(w4.env, (u, i) => w4.supa.handle(u, i)).hold(USER, c4.id, 3, w4.now, limitsFrom(w4.env), "a");
  assert.equal((await resetKey(w4)).status, 200);
  assert.deepEqual([job(w4, c4.id).status, used(w4, c4.id)], ["settled", 0]);
  // a start cut short after its task was sent (the row never marked started): settled from the status, not given back
  const w5 = await makeWorld();
  const c5 = await newProject(w5, { files: arch("cut"), pages: 3 });
  await new Ledger(w5.env, (u, i) => w5.supa.handle(u, i)).hold(USER, c5.id, 20, w5.now, limitsFrom(w5.env), "a");
  w5.advance(25 * 60);
  await statusWrites(w5, c5.id, { state: "done", n_pages: 7, n_done: 7 });
  await w5.call("GET", "/api/projects");
  assert.deepEqual([job(w5, c5.id).status, used(w5, c5.id)], ["settled", 7]);
});

test("a purchase's refund percent as the page gets it: 100, 95, 90 (the settled 10 % fee) and 0 pass; any other number reads 0", () => {
  assert.deepEqual(LOT_PERCENTS, [100, 95, 90, 0]);
  const lot = (percent) => lotOf({ order: "ord_made_up", provider: "polar", day: "2026-12-10", credits: 100, unused: 40,
    amount_minor: 3600, currency: "USD", percent, code: "fee", expires: "2031-12-10" });
  assert.deepEqual([100, 95, 90, 0, "90", 85, 50, -10, 110, null, "x"].map((p) => lot(p).percent), [100, 95, 90, 0, 90, 0, 0, 0, 0, 0, 0]);
  assert.deepEqual([lot(90).amount_minor, lot(90).currency, lot(90).code, lot(90).expires], [3600, "USD", "fee", "2031-12-10"]);
});
