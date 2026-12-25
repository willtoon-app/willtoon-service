// SPDX-License-Identifier: AGPL-3.0-only
// A project file (.willtoon) opened as a new project (src/projfile.js, CONTRACT §2.9): the switch; an opening holds and
// costs no credits, also with none left; its start's task carries `open: 1` and runs on the processor-only class; the
// pages that came read are never charged, the ones that did not are; a file that did not open leaves nothing to go on
// with and goes with the daily sweep; the list and the bundles against the plan's limits; the longer upload time; the
// drawings may come before the start. Made-up projects only; the GPU job is a status.json written by hand.
//
// Usage: node --test deploy/worker/test/projfile.test.mjs
import "../testlib/webcrypto.mjs";
import { test } from "node:test";
import assert from "node:assert/strict";
import { makeWorld, newProject, startedProject, sendTask, sealFor, statusWrites, withCode, pics, USER } from "../testlib/world.mjs";
import { projectFileOn, openFiles, OPEN_TIMES, LIST_MAX, WAIT_TIMES } from "../src/projfile.js";
import { limitsFrom, sealedSize } from "../src/limits.js";
import { cleanBx, restCounts, quoteCounts, credits, billedCounts, againOf, quoteOf, extraHold, extraTerms, priceList } from "../src/box.js";
import { dailyJob } from "../src/index.js";

const ON = { BOX_BILLING: "1", PRICE_LIST: "2", LIGHT_RUN: "1", PROJECT_FILE: "1" };
const MB = 1024 * 1024;
const zero3 = () => ({ app: 0, agent: 0, me: 0 });
const zero4 = () => ({ ...zero3(), choose: 0 });
const bx = (o = {}) => ({ v: 1, rd: zero4(), q: zero4(), qa: zero4(), ok: zero3(), oka: zero3(), n: zero3(), a: zero3(),
  hy4: { rd: 0, n: 0, a: 0, rf: 0 }, rf: 0, ...o });
const row = (w, id) => w.r2.json(`u/${USER}/jobs.json`).find((r) => r.id === id);
const view = async (w, ch) => (await w.call("GET", `/api/projects/${ch.id}`)).data;
const ledger = (w) => JSON.stringify([w.supa.tables.jobs || [], w.supa.tables.ledger || []]);
/** The page's opening: a bundle a page (made-up bytes), the list, the key. */
const opening = (w, n = 3, extra = {}) => newProject(w, { files: pics(n), extra: { open: 1, ...extra } });
const begin = (w, ch, o) => sendTask(w, ch, "start", { title: "made-up", open: 1 }, o);
async function openedProject(w, status, n = 3) {
  const ch = await opening(w, n);
  assert.ok(ch.id, JSON.stringify(ch.create && ch.create.data));
  const s = await begin(w, ch);
  assert.equal(s.status, 200, JSON.stringify(s.data));
  w.advance(5);
  await statusWrites(w, ch.id, { n_pages: n, ...status });
  w.advance(5);
  return ch;
}
async function daily(w) {
  const log = console.log, err = console.error;
  console.log = console.error = () => {};
  try { return await dailyJob(w.env, { fetch: w.fetch, now: () => w.now }); } finally { console.log = log; console.error = err; }
}

test("the switch: PROJECT_FILE \"1\" with the box rule and price list 2 only; /api/info says so; off: refused, a plain project as before", async () => {
  assert.equal(projectFileOn(ON), true);
  for (const e of [{}, { ...ON, PROJECT_FILE: "0" }, { ...ON, PROJECT_FILE: undefined }, { ...ON, PROJECT_FILE: "true" }, { ...ON, BOX_BILLING: "0" }, { ...ON, PRICE_LIST: "1" }])
    assert.equal(projectFileOn(e), false, JSON.stringify(e));
  const off = await makeWorld({ env: { ...ON, PROJECT_FILE: "0" } });
  assert.equal("project_file" in (await off.call("GET", "/api/info")).data.features, false);
  const r = (await opening(off)).create;
  assert.deepEqual([r.status, r.data.code], [400, "open_off"]);
  const plain = await newProject(off, { files: pics(2) });
  assert.ok(plain.id && !("open" in row(off, plain.id)), "a plain project carries no mark");
  const on = await makeWorld({ env: ON });
  assert.equal((await on.call("GET", "/api/info")).data.features.project_file, true);
  for (const open of [0, 2, true, "1", [1]]) {
    const b = (await opening(on, 3, { open })).create;
    assert.deepEqual([b.status, b.data.code], [400, "bad_open"], JSON.stringify(open));
  }
});

test("an opening holds and costs nothing, also with no credits left, and is one of the day's tasks", async () => {
  const w = await makeWorld({ env: { ...ON, FREE_CREDITS_PER_MONTH: "0" } });
  const none = await newProject(w, { files: pics(3) });
  assert.equal(none.create.status, 402, "(an upload needs credits)");
  const l0 = ledger(w);
  const ch = await opening(w);
  assert.ok(ch.id, JSON.stringify(ch.create && ch.create.data));
  assert.deepEqual(ch.create.data.start, { credits: 0, up_to: null }, "the start's number is 0");
  assert.equal(ch.create.data.expires, limitsFrom({}).uploadSeconds * WAIT_TIMES);
  const v = await view(w, ch);
  assert.deepEqual(v.box.next, { credits: 0, up_to: null });
  const limit = await w.call("POST", `/api/projects/${ch.id}/start`, { body: { envelope: await sealFor(w, ch, "start", { open: 1 }), next: v.box.next, quote_auto: 5 } });
  assert.deepEqual([limit.status, limit.data.code], [400, "bad_quote_auto"], "no limit beside it: there is no quote");
  const s = await begin(w, ch);
  assert.equal(s.status, 200, JSON.stringify(s.data));
  const t = w.modal.tasks.at(-1);
  assert.deepEqual([t.action, t.open, t.light, t.bx, t.max_pages, "auto" in t], ["start", 1, 1, 2, 3, false]);
  assert.equal(ledger(w), l0, "nothing in the ledger");
  const r = row(w, ch.id);
  assert.deepEqual([r.open, r.held, !!r.started], [1, false, true]);
  assert.equal((await begin(w, ch)).status, 409, "started once");
  w.advance(5);
  await statusWrites(w, ch.id, { state: "done", n_pages: 3, n_done: 3, bx: bx({ op: 3 }) });
  w.advance(5);
  const d = await view(w, ch);
  assert.deepEqual([d.state, d.box.credits, d.box.pages, d.box.next, d.box.quote], ["done", 0, 0, null, null]);
  assert.equal(ledger(w), l0);
  assert.equal(row(w, ch.id).open, 2, "the row knows it was opened");
  const list = (await w.call("GET", "/api/projects")).data;
  assert.equal(JSON.stringify([d, list]).includes('"open"'), false, "the mark stays in the Worker");
});

test("without the light run the same task goes to the GPU class; a plain start carries neither mark", async () => {
  const w = await makeWorld({ env: { ...ON, LIGHT_RUN: "0" } });
  const ch = await opening(w);
  assert.equal((await begin(w, ch)).status, 200);
  assert.deepEqual([w.modal.tasks.at(-1).open, "light" in w.modal.tasks.at(-1)], [1, false]);
  const w2 = await makeWorld({ env: { ...ON, FREE_CREDITS_PER_MONTH: "3000" } });
  await startedProject(w2, { files: pics(2) });
  const t = w2.modal.tasks.at(-1);
  assert.deepEqual(["open" in t, "light" in t], [false, false]);
});

test("the pages that came read are not charged; ▶ Continue holds the reading of the others", async () => {
  assert.equal(cleanBx(bx({ op: 2 }), 3).op, 2);
  assert.equal(cleanBx(bx({ op: 99 }), 3).op, 3, "never more than the project has");
  for (const op of [0, -1, "x", null, undefined, NaN]) assert.equal("op" in cleanBx(bx({ op }), 3), false, String(op));
  const w = await makeWorld({ env: { ...ON, FREE_CREDITS_PER_MONTH: "3000" } });
  const ch = await openedProject(w, { state: "stopped", n_done: 2, bx: bx({ op: 2 }) });
  const price = (await view(w, ch)).box.price;
  const list = { v: 2, ...price };
  assert.equal(restCounts(cleanBx(bx({ op: 2 }), 3), 3, list).rd.app, 1);
  assert.equal(quoteCounts(cleanBx(bx({ op: 2 }), 3), 3, list).rd.app, 1);
  assert.equal(restCounts(cleanBx(bx(), 3), 3, list).rd.app, 3, "(a project of this service: every page)");
  const next = (await view(w, ch)).box.next;
  assert.equal(next.credits, price.setup + price.read, "one page's reading and the job's setup");
  const c = await sendTask(w, ch, "continue", {});
  assert.equal(c.status, 200, JSON.stringify(c.data));
  const t = w.modal.tasks.at(-1);
  assert.deepEqual([t.action, "open" in t, "light" in t], ["continue", false, false]);
  const j = w.supa.tables.jobs.find((x) => x.id === ch.id);
  assert.equal(j.free_held + j.paid_held, next.credits);
  w.advance(5);
  const read = { op: 2, rd: { ...zero4(), app: 1 } };
  await statusWrites(w, ch.id, { state: "awaiting", note_code: "quote", n_pages: 3, n_done: 2, bx: bx({ ...read, q: { ...zero4(), app: 4 } }) });
  w.advance(5);
  const q = (await view(w, ch)).box.quote;
  assert.deepEqual([q.n, q.credits], [4, 4 * price.box], "the page read here waits for its price, the others do not");
  const y = await w.call("POST", `/api/projects/${ch.id}/resume`, { body: { envelope: await sealFor(w, ch, "continue", { quote: { n: q.n, a: q.a } }),
    quote: { n: q.n, a: q.a, credits: q.credits } } });
  assert.equal(y.status, 200, JSON.stringify(y.data));
  w.advance(5);
  await statusWrites(w, ch.id, { state: "done", n_pages: 3, n_done: 3, bx: bx({ ...read, ok: { ...zero3(), app: 4 }, n: { ...zero3(), app: 4 } }) });
  w.advance(5);
  const d = await view(w, ch);
  assert.equal(d.box.pages, 1, "one page read here");
  assert.equal(d.box.credits, price.setup + price.read + 4 * price.box, "that page, its boxes and the setup");
});

/** What the page computes from the view for k boxes more (web/box_cloud.js boxExtraCredits). */
const shownHold = (box, k) => Math.max(0, Math.ceil((box.extra.base + box.extra.per * k) / 100) - box.credits);
const jobRow = (w, ch) => w.supa.tables.jobs.find((x) => x.id === ch.id);

test("a paid added box in an opened project costs itself and its fix, as shown, never the project's setup", async () => {
  const w = await makeWorld({ env: { ...ON, FREE_CREDITS_PER_MONTH: "3000" } });
  const ch = await openedProject(w, { state: "done", n_done: 3, bx: bx({ op: 3 }) });
  let paid = 0;
  for (const [k, had] of [[1, 0], [2, 1], [1, 3]]) {   // one box, two at once, one more
    const d = await view(w, ch), p = d.box.price;
    assert.equal(d.box.credits, paid);
    const extra = { n: k, credits: shownHold(d.box, k) }, fix = { p: 1, b: 4, credits: p.fix + p.read + 4 * p.box };
    assert.equal(extra.credits, k * p.box, "the first question shows the boxes' own price");
    const envelope = await sealFor(w, ch, "edit", { page: "001", addbox: {}, extra_ok: { n: k }, fix_ok: { p: 1, b: 4 } });
    const r = await w.call("POST", `/api/projects/${ch.id}/edit`, { body: { envelope, extra, fix } });
    assert.equal(r.status, 200, "taken at that price, no second question: " + JSON.stringify(r.data));
    const j = jobRow(w, ch), used0 = paid;
    assert.equal(j.free_held + j.paid_held, extra.credits + fix.credits, "held: what was shown");
    const n = had + k, runs = [1, 2, 3][[0, 1, 3].indexOf(had)];
    w.advance(5);
    await statusWrites(w, ch.id, { state: "done", n_pages: 3, n_done: 3, bx: bx({ op: 3, ex: n, ok: { ...zero3(), app: n }, n: { ...zero3(), app: n }, fix: { r: runs, p: runs, b: 4 * runs } }) });
    w.advance(5);
    paid = (await view(w, ch)).box.credits;
    assert.equal(paid - used0, extra.credits + fix.credits, "charged: what was shown");
  }
});

test("a fix in an opened project: the credit history names its page and its boxes, never 0 and 0 beside the credits", async () => {
  const w = await makeWorld({ env: { ...ON, FREE_CREDITS_PER_MONTH: "3000" } });
  const ch = await openedProject(w, { state: "done", n_done: 3, bx: bx({ op: 3 }) });
  const p = (await view(w, ch)).box.price, fix = { p: 1, b: 3, credits: p.fix + p.read + 3 * p.box };
  const envelope = await sealFor(w, ch, "edit", { page: "001", units: [{ id: 1, tr: "made-up" }], fix_ok: { p: 1, b: 3 } });
  const r = await w.call("POST", `/api/projects/${ch.id}/edit`, { body: { envelope, fix } });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  w.advance(5);
  await statusWrites(w, ch.id, { state: "done", n_pages: 3, n_done: 3, bx: bx({ op: 3, fix: { r: 1, p: 1, b: 3 } }) });
  w.advance(5);
  assert.equal((await view(w, ch)).box.credits, 49);
  const line = (await w.call("GET", "/api/account/history")).data.projects.find((x) => x.project === ch.id);
  assert.deepEqual([line.pages, line.boxes, line.final], [1, 3, 49]);
});

test("... and the setup is still paid once, when the project goes on with pages of its own", async () => {
  const price = priceList({ PRICE_LIST: "2" });
  const some = (o = {}) => cleanBx(bx({ op: 2, ex: 1, ok: { ...zero3(), app: 1 }, n: { ...zero3(), app: 1 }, fix: { r: 1, p: 1, b: 4 }, ...o }), 3);
  assert.equal(some().ex, 1);
  assert.equal(some({ ex: 9 }).ex, 1, "never more than the boxes billed");
  for (const ex of [0, -1, "x", null, undefined]) assert.equal("ex" in some({ ex }), false, String(ex));
  const cost = (b) => credits(billedCounts(b, price), price), now = cost(some());
  assert.equal(now, 2 + 40 + 3 + 8);
  assert.equal(againOf(some(), "stopped", price), false, "going on is this project's first run, not a further one");
  assert.equal(credits(restCounts(some(), 3, price), price) - now, 80 + 3, "a page read here: the setup and the page");
  const read = some({ rd: { ...zero4(), app: 1 }, q: { ...zero4(), app: 5 } });
  assert.equal(credits(quoteCounts(read, 3, price), price) - cost(read), 4 * 2, "its boxes: the setup is not asked again");
  // (a page that came read but was not translated: no reading, the setup with its boxes)
  const wait = some({ op: 3, q: { ...zero4(), app: 5 } });
  assert.equal(credits(quoteCounts(wait, 3, price), price) - now, 80 + 4 * 2);
  const quote = (b) => { const q = quoteOf({ state: "awaiting", note_code: "quote", bx: b }, price, 3); return [q.credits, q.again || 0, q.parts]; };
  assert.deepEqual(quote(wait), [88, 0, [{ k: "text", n: 4, credits: 8 }, { k: "setup", n: 1, credits: 80 }]], "the setup is a line of its own");
  assert.deepEqual(quote(read), [8, 0, [{ k: "text", n: 4, credits: 8 }]], "... and not shown a second time");
  const went = some({ op: 3, ok: { ...zero3(), app: 5 }, n: { ...zero3(), app: 5 } });
  assert.deepEqual([cost(went), againOf(went, "done", price)], [80 + 5 * 2 + 51, true], "after that a further run is one");
  for (const b of [some(), wait, went, read]) for (const hy4 of [false, true]) {   // the page's number is the Worker's
    const t = extraTerms(b, price, hy4), c = cost(b);
    for (const k of [1, 2, 7]) assert.equal(extraHold(b, price, k, hy4, c), Math.max(0, Math.ceil((t.base + t.per * k) / 100) - c), JSON.stringify([b, hy4, k]));
    assert.equal(extraHold(b, price, 1, false, c), 2);
  }
  // seen in the view: a project whose third page was not read, after a paid added box on one that came read
  const w = await makeWorld({ env: { ...ON, FREE_CREDITS_PER_MONTH: "3000" } });
  const ch = await openedProject(w, { state: "stopped", n_done: 2, bx: bx({ op: 2, ex: 1, ok: { ...zero3(), app: 1 }, n: { ...zero3(), app: 1 }, fix: { r: 1, p: 1, b: 4 } }) });
  assert.equal((await view(w, ch)).box.next.credits, 80 + 3);
});

test("a file that did not open: nothing to continue, said so; the sweep takes it after an hour, never one that opened", async () => {
  const w = await makeWorld({ env: { ...ON, FREE_CREDITS_PER_MONTH: "3000" } });
  const bad = await openedProject(w, { state: "failed", n_done: 0, error_code: "bad_project_file", bx: bx() });
  const good = await openedProject(w, { state: "done", n_done: 3, bx: bx({ op: 3 }) });
  const v = await view(w, bad);
  assert.deepEqual([v.state, v.error_code, v.box.next, v.box.credits], ["failed", "bad_project_file", null, 0]);
  const n0 = w.modal.tasks.length, l0 = ledger(w);
  for (const [action, f] of [["continue", {}], ["edit", { page: "001", page_action: "hide" }], ["redo", { page: "001", what: "translate" }]]) {
    const r = await sendTask(w, bad, action, f);
    assert.ok(r.status === 409, `${action}: ${r.status} ${JSON.stringify(r.data)}`);
    if (action === "continue") assert.equal(r.data.code, "open_failed");
  }
  assert.deepEqual([w.modal.tasks.length, ledger(w)], [n0, l0], "nothing sent, nothing held");
  await daily(w);
  assert.ok(row(w, bad.id), "a minute later: still there, the page says why");
  w.advance(3700);
  await daily(w);
  assert.equal(row(w, bad.id), undefined, "an hour later: gone");
  assert.equal(w.r2.keys(`ch/${USER}/${bad.id}/`).length + w.r2.keys(`in/${USER}/${bad.id}/`).length, 0, "with all of its files");
  assert.ok(row(w, good.id) && w.r2.keys(`ch/${USER}/${good.id}/`).length, "the one that opened stays");
});

test("a project that opened and whose later run fails is never swept, also when nobody looked at it in between", async () => {
  const w = await makeWorld({ env: { ...ON, FREE_CREDITS_PER_MONTH: "3000" } });
  const ch = await openedProject(w, { state: "stopped", n_done: 1, bx: bx({ op: 1 }) });
  const next = { credits: 80 + 2 * 3, up_to: null };   // (as the page showed it; no view was read here)
  const c = await sendTask(w, ch, "continue", {}, { next });
  assert.equal(c.status, 200, JSON.stringify(c.data));
  assert.equal(row(w, ch.id).open, 2);
  w.advance(5);
  await statusWrites(w, ch.id, { state: "failed", n_pages: 3, n_done: 1, error_code: "fault", bx: bx({ op: 1 }) });
  w.advance(2 * 86400);
  await daily(w);
  assert.ok(row(w, ch.id), "still there");
  assert.ok((await view(w, ch)).box.next, "▶ Continue is offered");
});

test("an opening whose uploads never came whole goes with the sweep too; the upload time is four times the usual", async () => {
  const w = await makeWorld({ env: ON });
  const L = limitsFrom({});
  const slow = await opening(w), late = await opening(w);
  w.advance(L.uploadWaitSeconds * WAIT_TIMES - 5);
  assert.equal((await begin(w, slow)).status, 200, "in time");
  w.advance(10);
  const r = await begin(w, late, { next: { credits: 0, up_to: null } });
  assert.deepEqual([r.status, r.data.code], [409, "upload_incomplete"]);
  await daily(w);
  assert.equal(row(w, late.id), undefined);
  assert.ok(row(w, slow.id), "the one at work stays");
  const p = await newProject(w, { files: pics(1) });
  w.advance(L.uploadWaitSeconds + 5);
  assert.equal((await sendTask(w, p, "start", {}, { next: null })).status, 409, "(a plain project: the usual time)");
  await daily(w);
  assert.ok(row(w, p.id), "(and it is not the sweep's before its days are over)");
});

const opensIds = (w) => Object.values((w.r2.json(`u/${USER}/opens.json`) || { ids: {} }).ids);
const opens = (w) => opensIds(w).filter((v) => v === 1).length;
const own = (w) => { const d = w.r2.json(`u/${USER}/own.json`); return [d.n, Object.values(d.open).reduce((s, e) => s + e.n, 0)]; };

test("5 openings a day (free), 20 paid: refused before anything is sent; the next day they are back", async () => {
  const L = limitsFrom({});
  assert.deepEqual([L.free.opensPerDay, L.paid.opensPerDay], [5, 20]);
  const w = await makeWorld({ env: { ...ON, LIMIT_FREE_OPENS_PER_DAY: "2" } });
  const done = { state: "done", n_done: 3, bx: bx({ op: 3 }) };
  const first = await openedProject(w, done);
  const wait = await opening(w);   // (its links are there; another tab opens the last one of the day meanwhile)
  await openedProject(w, done);
  assert.equal(opens(w), 2);
  const n0 = w.modal.tasks.length, l0 = ledger(w);
  const no = (await opening(w)).create;
  assert.deepEqual([no.status, no.data.code, no.data.max, no.data.used, no.data.retry_after > 0 && no.data.retry_after <= 86400], [429, "too_many_openings", 2, 2, true]);
  const late = await begin(w, wait);
  assert.deepEqual([late.status, late.data.code, w.modal.tasks.length, ledger(w)], [429, "too_many_openings", n0, l0]);
  assert.equal(row(w, wait.id).started, 0, "not started, nothing taken");
  assert.equal((await w.call("POST", `/api/projects/${first.id}/delete`, { body: {} })).status, 200);
  assert.equal((await opening(w)).create.data.code, "too_many_openings", "a deletion gives none back");
  assert.ok((await newProject(w, { files: pics(1) })).id, "(an upload is no opening)");
  w.advance(86400);
  assert.ok((await openedProject(w, done)).id, "the next day");
  assert.equal(opens(w), 1);
});

test("files that did not open count from the third on, deleted then or not; the places left are the others'", async () => {
  const w = await makeWorld({ env: { ...ON, LIMIT_FREE_OPENS_PER_DAY: "3" } });
  const failed = { state: "failed", n_done: 0, error_code: "memory_full", bx: undefined };
  const gone = async (ch) => assert.equal((await w.call("POST", `/api/projects/${ch.id}/delete`, { body: {} })).status, 200);
  await gone(await openedProject(w, failed));
  await openedProject(w, failed);
  assert.equal(opens(w), 1, "(not looked at again yet)");
  await gone(await openedProject(w, failed));   // the third one: counted
  assert.deepEqual([opensIds(w).length, opens(w)], [3, 0]);
  await openedProject(w, { state: "done", n_done: 3, bx: bx({ op: 3 }) });
  await openedProject(w, failed);   // the fourth
  const no = (await opening(w)).create;
  assert.deepEqual([no.status, no.data.code, no.data.max, no.data.used], [429, "too_many_openings", 3, 3], "one opened, two of the four that did not");
  w.advance(86400);
  await gone(await openedProject(w, failed));
  await gone(await openedProject(w, failed));
  for (let k = 0; k < 3; k++) await openedProject(w, { state: "done", n_done: 3, bx: bx({ op: 3 }) });
  assert.equal((await opening(w)).create.data.code, "too_many_openings", "the next day: two that failed cost none of the three");
});

test("the first two openings that failed, and one that was never sent, give their place back", async () => {
  const w = await makeWorld({ env: { ...ON, LIMIT_FREE_OPENS_PER_DAY: "1" } });
  const failed = { state: "failed", n_done: 0, error_code: "bad_project_file", bx: undefined };
  await openedProject(w, failed);
  const bad = await openedProject(w, failed);
  assert.equal((await w.call("POST", `/api/projects/${bad.id}/delete`, { body: {} })).status, 200);
  assert.equal(opens(w), 0, "deleted after it failed, as the page does");
  const ch = await opening(w);
  w.modal.fail = true;
  assert.ok((await begin(w, ch)).status >= 500);
  assert.deepEqual([opens(w), own(w)[1]], [0, 0], "not sent: nothing taken");
  w.modal.fail = false;
  assert.equal((await begin(w, ch)).status, 200);
  assert.equal((await opening(w)).create.data.code, "too_many_openings", "one at work counts");
});

// one opening, one task: several starts of the same project, each with an envelope of its own
const codes = (rs) => rs.map((r) => (r.status === 200 ? "200" : `${r.status} ${r.data && r.data.code}`)).sort();
const tasksToday = (w) => (w.r2.json(`u/${USER}/tasks.json`) || { n: 0 }).n;
/** What one opening that was sent leaves, whatever else was asked at the same moment. */
function oneOnly(w, ch, say) {
  const r = row(w, ch.id);
  assert.equal(w.modal.tasks.length, 1, `${say}: one task sent`);
  assert.deepEqual([tasksToday(w), opens(w), opensIds(w).length, own(w)], [1, 1, 1, [0, 3]], `${say}: counted once, the day's tasks, openings and pages`);
  assert.deepEqual([r.started > 0, "ao" in r, r.seen.length, r.seen[0].sent], [true, false, 1, 1], `${say}: the row knows the one that was sent, no place is left`);
}

test("2 and 20 starts of one opening at the same moment: one is sent, the others 409 started_already and count nothing", async () => {
  for (const n of [2, 20]) {
    const w = await makeWorld({ env: ON });
    const ch = await opening(w);
    const rs = await Promise.all(Array.from({ length: n }, () => begin(w, ch)));
    assert.deepEqual(codes(rs), ["200", ...Array(n - 1).fill("409 started_already")], `${n} at once`);
    oneOnly(w, ch, `${n} at once`);
    const late = await begin(w, ch);
    assert.deepEqual([late.status, late.data.code], [409, "started_already"]);
    oneOnly(w, ch, "one more after them");
  }
});

test("... also with a storage that answers late and in any order: never a second task, and nothing of a refused one is left", async () => {
  let x = 20261223;
  const rnd = () => (x = (x * 1103515245 + 12345) % 2147483648) / 2147483648;
  for (let k = 0; k < 12; k++) {
    const w = await makeWorld({ env: { ...ON, LIMIT_FREE_JOBS_AT_ONCE: "4" } });
    const ch = await opening(w), real = {};
    for (const f of ["get", "put", "head"]) {
      real[f] = w.r2[f].bind(w.r2);
      w.r2[f] = async (...a) => { await new Promise((r) => setTimeout(r, rnd() * 4)); return real[f](...a); };
    }
    const rs = await Promise.all(Array.from({ length: 2 + (k % 4) * 6 }, () => begin(w, ch)));
    Object.assign(w.r2, real);
    assert.ok(codes(rs).every((c) => ["200", "409 started_already", "409 changed_meanwhile", "409 hold_changed"].includes(c)), codes(rs).join(" | "));
    // (many writes of one list at once: one that loses four times is refused, changed_meanwhile; hold_changed: its price was read after the other had started)
    assert.ok(w.modal.tasks.length <= 1, `${w.modal.tasks.length} tasks for one opening: ${codes(rs).join(" | ")}`);
    assert.ok(rs.filter((r) => r.status === 200).length <= w.modal.tasks.length);
    if (w.modal.tasks.length) assert.equal(row(w, ch.id).started > 0, true, "what was sent stands in the row");
    assert.deepEqual([tasksToday(w), opens(w)], [w.modal.tasks.length, w.modal.tasks.length], "counted: what was sent, nothing of the refused ones");
  }
});

/** `second` runs to its answer while the first start's task is at the GPU service. -> [the first's answer, the second's] */
async function whileSent(w, first, second) {
  const handle = w.modal.handle.bind(w.modal);
  let during;
  w.modal.handle = async (url, init) => { w.modal.handle = handle; during = await second(); return handle(url, init); };
  const r = await first();
  w.modal.handle = handle;
  return [r, during];
}

test("a second start while the first is being sent is refused; a send refused for certain gives the project back, an unsure one keeps it", async () => {
  const w = await makeWorld({ env: ON });
  const ch = await opening(w), l0 = ledger(w);
  w.modal.fail = true;
  const [no, during] = await whileSent(w, () => begin(w, ch), () => begin(w, ch));
  assert.ok(no.status >= 500, String(no.status));
  assert.deepEqual([during.status, during.data.code], [409, "started_already"]);
  assert.deepEqual([w.modal.tasks.length, tasksToday(w), opens(w), own(w), ledger(w)], [0, 0, 0, [0, 0], l0], "nothing sent, nothing counted");
  assert.deepEqual([!!row(w, ch.id).started, "ao" in row(w, ch.id), row(w, ch.id).seen.length], [false, false, 0]);
  w.modal.fail = false;
  assert.equal((await begin(w, ch)).status, 200, "it can be started again at once");
  oneOnly(w, ch, "after a refused send");
  // the answer of the send never came: the task may run
  const u = await makeWorld({ env: ON }), c2 = await opening(u), handle = u.modal.handle.bind(u.modal);
  u.modal.handle = async (url, init) => { await handle(url, init); throw new Error("reset"); };
  const maybe = await begin(u, c2);
  u.modal.handle = handle;
  assert.deepEqual([maybe.status, maybe.data.unsure], [200, 1], JSON.stringify(maybe.data));
  assert.deepEqual(codes([await begin(u, c2)]), ["409 started_already"]);
  oneOnly(u, c2, "after an unsure send");
});

test("the write after the send loses against ten others of the same moment: it is written all the same, the project counts as started", async () => {
  const w = await makeWorld({ env: ON });
  const ch = await opening(w), put = w.r2.put.bind(w.r2), handle = w.modal.handle.bind(w.modal);
  let sent = false, lost = 0;
  w.modal.handle = async (url, init) => { const r = await handle(url, init); sent = true; return r; };
  w.r2.put = async (k, v, o) => (sent && k === `u/${USER}/jobs.json` && lost < 10 ? (lost++, null) : put(k, v, o));
  const r = await begin(w, ch);
  w.r2.put = put;
  w.modal.handle = handle;
  assert.deepEqual([r.status, lost], [200, 10], JSON.stringify(r.data));
  oneOnly(w, ch, "written at last");
  assert.deepEqual(codes([await begin(w, ch)]), ["409 started_already"]);
});

test("a start cut short in the Worker: refused until the task's grace time is over, then the same opening starts; deleted (after five minutes), it blocks nothing", async () => {
  const cut = async (w, ch) => w.r2.put(`u/${USER}/jobs.json`, JSON.stringify(w.r2.json(`u/${USER}/jobs.json`)
    .map((r) => (r.id === ch.id ? { ...r, ao: { at: Math.floor(w.now / 1000), w: "0123456789abcdef" } } : r))));
  const w = await makeWorld({ env: ON });
  const ch = await opening(w);
  await cut(w, ch);
  assert.deepEqual(codes([await begin(w, ch)]), ["409 started_already"]);
  w.advance(limitsFrom({}).taskGraceMinutes * 60 - 5);
  assert.deepEqual(codes([await begin(w, ch)]), ["409 started_already"]);
  assert.deepEqual([w.modal.tasks.length, tasksToday(w), row(w, ch.id).ao.w], [0, 0, "0123456789abcdef"], "the place of the first is not touched");
  w.advance(10);
  assert.equal((await begin(w, ch)).status, 200, "its uploads still wait then (four times the usual time)");
  oneOnly(w, ch, "after the grace time");
  const v = await makeWorld({ env: ON }), a = await opening(v), b = await opening(v);
  await cut(v, a);
  assert.deepEqual(codes([await begin(v, b)]), ["429 jobs_at_once"]);
  const del = () => v.call("POST", `/api/projects/${a.id}/delete`, { body: {} });
  assert.deepEqual(codes([await del()]), ["409 busy"], "its start may still be on its way");
  v.advance(301);
  assert.equal((await del()).status, 200);
  assert.equal((await begin(v, b)).status, 200);
});

test("a start on its way counts as busy for a new account key and the account's deletion; given back or lapsed it blocks neither", async () => {
  const ID2 = "fedcba9876543210";
  const reset = (w) => w.call("POST", "/api/key/reset", { body: { id: ID2 } });
  const gone = (w, dry = "") => w.call("POST", `/api/account/delete${dry}`, { body: {} });
  const place = async (w, ch) => w.r2.put(`u/${USER}/jobs.json`, JSON.stringify(w.r2.json(`u/${USER}/jobs.json`)
    .map((r) => (r.id === ch.id ? { ...r, ao: { at: Math.floor(w.now / 1000), w: "0123456789abcdef" } } : r))));
  for (const open of [true, false]) {
    const make = async () => {
      const w = await makeWorld({ env: { ...ON, FREE_CREDITS_PER_MONTH: "3000" } });
      const ch = open ? await opening(w) : await newProject(w, { files: pics(2) });
      await withCode(w);
      return [w, ch, () => (open ? begin(w, ch) : sendTask(w, ch, "start", {}))];
    };
    const [w, ch, go] = await make(), key = w.r2.json(`u/${USER}/key.json`);
    const [r, during] = await whileSent(w, go, async () => [await reset(w), await gone(w), await gone(w, "?dry=1")]);
    assert.deepEqual([r.status, codes(during.slice(0, 2)), during[2].data.busy], [200, ["409 account_busy", "409 account_busy"], true], JSON.stringify(r.data));
    const { next, ...now } = w.r2.json(`u/${USER}/key.json`);   // (next: the start over that was refused had begun)
    assert.deepEqual([w.modal.tasks.length, row(w, ch.id).started > 0, now, next.id], [1, true, key, ID2], "the project and its key stand");
    // refused for certain: the place is back, nothing is in the way
    const [b, , go2] = await make();
    b.modal.fail = true;
    assert.ok((await go2()).status >= 500);
    assert.equal((await reset(b)).status, 200);
    // cut short in the Worker: until its place no longer counts (five minutes; the account's deletion: the grace time), then
    // neither is refused
    for (const [act, seconds] of [[reset, 300], [gone, limitsFrom({}).taskGraceMinutes * 60]]) {
      const [c, left] = await make();
      await place(c, left);
      c.advance(seconds - 5);
      assert.deepEqual(codes([await act(c)]), ["409 account_busy"]);
      c.advance(10);
      assert.equal((await act(c)).status, 200);
      assert.deepEqual([c.r2.keys(`ch/${USER}/`), c.r2.keys(`in/${USER}/`)], [[], []]);
    }
  }
});

test("the first status.json cannot be written: nothing is sent or counted, and the opening starts again at once", async () => {
  const w = await makeWorld({ env: ON });
  const ch = await opening(w), put = w.r2.put.bind(w.r2);
  w.r2.put = async (k, v, o) => { if (k.endsWith("/status.json")) throw new Error("storage"); return put(k, v, o); };
  const log = console.error, log2 = console.log;
  console.error = console.log = () => {};
  const no = await begin(w, ch).finally(() => { console.error = log; console.log = log2; });
  w.r2.put = put;
  assert.ok(no.status >= 500, `${no.status}`);
  assert.deepEqual([w.modal.tasks.length, tasksToday(w), "ao" in row(w, ch.id)], [0, 0, false]);
  assert.equal((await begin(w, ch)).status, 200);
  oneOnly(w, ch, "after the storage's fault");
});

test("the day's file of openings is made only when there is none: of two first openings at once both count", async () => {
  const w = await makeWorld({ env: { ...ON, LIMIT_FREE_JOBS_AT_ONCE: "2" } });
  const a = await opening(w), b = await opening(w), key = `u/${USER}/opens.json`;
  await w.r2.delete(key);   // (its first write failed)
  const put = w.r2.put.bind(w.r2), head = w.r2.head.bind(w.r2);
  let made = 0, asked = 0, taken, both;
  const first = new Promise((r) => { taken = r; }), two = new Promise((r) => { both = r; });
  w.r2.head = async (k) => {   // both ask before either has made it
    const o = await head(k);
    if (k === key && asked < 2) { if (++asked === 2) both(); await two; }
    return o;
  };
  w.r2.put = async (k, v, o) => {
    if (k !== key) return put(k, v, o);
    const empty = !Object.keys(JSON.parse(v).ids).length;
    if (empty && ++made === 2) await first;   // the second one's new file arrives after the first opening is in it
    const r = await put(k, v, o);
    if (!empty && r) taken();
    return r;
  };
  const rs = await Promise.all([a, b].map((ch) => begin(w, ch)));
  assert.deepEqual([rs.map((r) => r.status), made, opens(w)], [[200, 200], 2, 2], JSON.stringify(rs.map((r) => r.data)));
});

test("the opening is given the day's pages for added boxes; a failed one uses none; the view says when none is left (own0)", async () => {
  const w = await makeWorld({ env: { ...ON, FREE_CREDITS_PER_MONTH: "3000", LIMIT_FREE_OWN_PAGES_PER_DAY: "4" } });
  const ch = await opening(w);
  assert.equal((await begin(w, ch)).status, 200);
  assert.deepEqual([w.modal.tasks.at(-1).own, own(w)], [3, [0, 3]]);
  assert.equal(w.modal.tasks.at(-1).own_by, Math.floor(row(w, ch.id).task_at) + 30 * 60, "... until the Worker may give them to another task");
  w.advance(5);
  await statusWrites(w, ch.id, { state: "failed", n_pages: 3, n_done: 0, error_code: "bad_project_file" });   // (no `bx` in it)
  w.advance(5);
  const good = await openedProject(w, { state: "done", n_done: 3, bx: bx({ op: 3, own: 1 }) });
  assert.deepEqual([w.modal.tasks.at(-1).own, own(w)], [3, [0, 3]], "the failed one is settled with none");
  assert.equal("own0" in (await view(w, good)).box, false, "one of four used");
  assert.deepEqual(own(w), [0, 3], "looking writes nothing");
  const more = async (total) => {
    const r = await sendTask(w, good, "edit", { page: "001", addbox: { box: [1, 2, 3, 4], tr: "x" } });
    assert.equal(r.status, 200, JSON.stringify(r.data));
    const t = w.modal.tasks.at(-1);
    assert.equal(t.own_by, Math.floor(row(w, good.id).task_at) + 30 * 60);
    w.advance(5);
    const { rev, updated, ...was } = w.r2.json(`ch/${USER}/${good.id}/status.json`);
    await statusWrites(w, good.id, { ...was, state: "done", rev: (rev || 1) + 1, bx: bx({ op: 3, own: total }) });
    w.advance(5);
    return t.own;
  };
  assert.deepEqual([await more(2), await more(3)], [3, 2]);
  assert.equal("own0" in (await view(w, good)).box, false);
  assert.equal(await more(4), 1);
  assert.equal((await view(w, good)).box.own0, 1, "four of four: a free text box has its price today");
  const plain = await startedProject(w, { files: pics(2) });
  w.advance(5);
  await statusWrites(w, plain.id, { state: "done", n_pages: 2, n_done: 2, bx: bx({ rd: { ...zero4(), app: 2 }, own: 0 }) });
  w.advance(5);
  assert.equal("own0" in (await view(w, plain)).box, false, "never in a project made here: its three places a page are its own");
  w.advance(86400);
  assert.equal("own0" in (await view(w, good)).box, false, "the next day");
});

test("the list and the bundles: exactly one a page, within the plan", () => {
  const L = limitsFrom({});
  const ok = (n, size = 1000) => [...Array.from({ length: n }, (_, i) => ({ obj: `f${String(i + 1).padStart(3, "0")}`, size })), { obj: "manifest", size: 500 }];
  assert.deepEqual(openFiles(ok(2), 2, L, "free").map((f) => [f.obj, f.kind]), [["f001", "part"], ["f002", "part"], ["manifest", "part"]]);
  const no = (files, pages, plan, code) => assert.throws(() => openFiles(files, pages, L, plan), (e) => e.code === code, `${code} ${pages}`);
  no(ok(2), 3, "free", "bad_open");
  no(ok(3), 2, "free", "bad_open");
  no([], 0, "free", "bad_open");
  no(null, 1, "free", "bad_open");
  no(ok(2), "2", "free", "bad_open");
  no([...ok(1).slice(0, 1), { obj: "f002", size: 1000 }], 1, "free", "bad_object_name");
  no([{ obj: "f001", size: 1000 }, { obj: "f001", size: 1000 }], 1, "free", "bad_object_name");
  no([{ obj: "../x", size: 1000 }, { obj: "manifest", size: 500 }], 1, "free", "bad_object_name");
  no([null, { obj: "manifest", size: 500 }], 1, "free", "bad_object_name");
  for (const size of [0, 5, -1, 1.5, "1000", null]) no([{ obj: "f001", size }, { obj: "manifest", size: 500 }], 1, "free", "bad_file_size");
  no(ok(L.free.pagesPerJob + 1), L.free.pagesPerJob + 1, "free", "too_many_pages");
  assert.equal(openFiles(ok(L.free.pagesPerJob + 1), L.free.pagesPerJob + 1, L, "paid").length, L.free.pagesPerJob + 2);
  no(ok(1, sealedSize(L.archiveBytes) + 1), 1, "paid", "file_too_large");
  no([{ obj: "f001", size: 1000 }, { obj: "manifest", size: sealedSize(LIST_MAX) + 1 }], 1, "paid", "file_too_large");
  const each = sealedSize(Math.floor(L.free.projectBytes * OPEN_TIMES / 4));
  no([...ok(5, each)], 5, "free", "project_too_large");
  assert.equal(openFiles(ok(3, each), 3, L, "free").length, 4, `up to ${L.free.projectBytes * OPEN_TIMES / MB} MB together`);
});

test("the drawings of an opening may come before its start; a plain project's page has to be there first", async () => {
  const w = await makeWorld({ env: ON });
  const ch = await opening(w), plain = await newProject(w, { files: pics(1), extra: {} });
  const ask = (c) => w.call("POST", `/api/projects/${c.id}/draw/links`, { body: { page: "001", put: [{ part: "mul", size: 1000 }], del: [] } });
  const a = await ask(ch);
  assert.equal(a.status, 200, JSON.stringify(a.data));
  assert.ok(a.data.put.mul.url);
  if (plain.id) assert.notEqual((await ask(plain)).status, 200);
  assert.equal((await begin(w, ch)).status, 200);
  assert.notEqual((await ask(ch)).status, 200, "once it is started: a page that is stored");
});

test("a start the GPU job does not take: the opening can be started again, nothing was held", async () => {
  const w = await makeWorld({ env: ON });
  const ch = await opening(w);
  const l0 = ledger(w);
  w.modal.fail = true;
  const r = await begin(w, ch);
  assert.ok(r.status >= 500, String(r.status));
  assert.deepEqual([!!row(w, ch.id).started, !!row(w, ch.id).held, ledger(w)], [false, false, l0]);
  w.modal.fail = false;
  const again = await begin(w, ch);
  assert.equal(again.status, 200, JSON.stringify(again.data));
});
