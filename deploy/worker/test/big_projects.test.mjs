// SPDX-License-Identifier: AGPL-3.0-only
// Projects of more than 200 pages (src/limits.js BASE_PAGES). One switch: LIMIT_PAID_PAGES_PER_JOB, "200" = off, "500" =
// on. On, and only then: one archive may be larger, an account has more of the service's own pages a day, a large project's
// uploads have more time; the files of a project together stay at 2,000 MB. A start of an unknown page count (a .zip, a
// PDF, a strip) sets the limit's part aside before it holds more pages than a start holds with the switch off, and so does
// ▶ Continue of a start that failed before any page was read. Off, every
// number and every hold is the one from before. Made-up projects only.
import "../testlib/webcrypto.mjs";
import { test } from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { readFileSync } from "node:fs";
import { makeWorld, newProject, sendTask, sealFor, shownNext, statusWrites, accountOf, pics, PAID_PAGES, USER } from "../testlib/world.mjs";
import { BoxGpu } from "../testlib/box_gpu.mjs";
import { limitsFrom, publicLimits, checkFiles, checkPageCount, sealedSize } from "../src/limits.js";

const MB = 1024 * 1024;
const OFF = { BOX_BILLING: "1", FREE_CREDITS_PER_MONTH: "100", LIMIT_PAID_PAGES_PER_JOB: "200" };
const ON = { ...OFF, LIMIT_PAID_PAGES_PER_JOB: "500" };
let seq = 91000;
const buy = (w, n) => w.supa.tables.credits_ledger.push({ id: ++seq, user_id: USER, delta: n, reason: "purchase:polar",
  ref: `polar:ord_${seq}`, lot: `polar:ord_${seq}`, job_id: null, created_at: new Date(w.now).toISOString() });
const job = (w, id) => w.supa.tables.jobs.find((j) => j.id === id);
const held = (w, id) => (job(w, id) ? job(w, id).free_held + job(w, id).paid_held : 0);
const detail = async (w, ch) => (await w.call("GET", `/api/projects/${ch.id}`)).data;
const setLimit = async (w, n) => assert.equal((await w.call("PUT", "/api/settings", { body: { form: { quote_limit: n } } })).status, 200);
const arch = (n = 30) => [{ name: "c.cbz", bytes: new Uint8Array(n), kind: "archive" }];
const list = (sizes, kind = "archive") => [...sizes.map((mb, i) => ({ obj: `f${String(i + 1).padStart(3, "0")}`, size: sealedSize(mb * MB), kind })),
  { obj: "manifest", size: 200 }];
const code = (f) => { try { f(); return "ok"; } catch (e) { return [e.code, e.nums.max_mb ?? e.nums.max]; } };

/** An account with `has` credits, the saved limit `limit`, and an archive of (by its list) `pages` pages. */
async function zip(env, has, limit, pages = 30) {
  const w = await makeWorld({ env });
  if (has > 100) buy(w, has - 100);
  if (limit) await setLimit(w, limit);
  const ch = await newProject(w, { files: arch(), pages });
  assert.equal(ch.create.status, 200, JSON.stringify(ch.create.data));
  return { w, ch };
}
/** Its start as the page sends it: the numbers shown, the saved limit sealed and in the clear. */
async function start(w, ch, limit, next) {
  const envelope = await sealFor(w, ch, "start", { title: "made-up", ...(limit ? { quote_auto: limit } : {}) });
  return w.call("POST", `/api/projects/${ch.id}/start`, { body: { envelope, next: next || (await shownNext(w, ch)), ...(limit ? { quote_auto: limit } : {}) } });
}

// ---------------------------------------------------------------- the start's hold
// [credits, limit, pages by the archive's list] -> [pages held for, credits of the reading, the limit's part of the hold]
// reading of n pages: 80 + 3 n (200: 680, 500: 1,580)
const HOLDS_ON = [
  [1500, 800, 30, 206, 698, 800],    // the trap: 473 pages would leave 1 credit for the limit
  [1500, 1000, 30, 200, 680, 820],   // as with the switch off: the limit gets what is left after 200 pages
  [2000, 800, 30, 373, 1199, 800],   // above 200 pages only from what the limit leaves
  [3000, 800, 30, 500, 1580, 800],
  [9000, 5000, 30, 500, 1580, 5000],
  [1500, 0, 30, 473, 1499, 0],       // no limit: as far as the credits go
  [2000, 800, 400, 400, 1280, 720],  // the list names 400 pages: never fewer than that when the credits reach
  [1500, 1000, 250, 250, 830, 670],  // ... also just above 200 (200 held: refused as too long though the credits reach)
  [500, 300, 30, 140, 500, 0],       // few credits: the pages first, as before
];
test("switch on: the start of an unknown page count sets the limit's part aside first, never under what a start holds with the switch off; create, view and start say the same", async () => {
  for (const [has, limit, pages, n, reading, auto] of HOLDS_ON) {
    const { w, ch } = await zip(ON, has, limit, pages), at = JSON.stringify([has, limit, pages]);
    assert.deepEqual(ch.create.data.start, { credits: reading, up_to: n }, `create ${at}`);
    assert.deepEqual((await detail(w, ch)).box.next, { credits: reading, up_to: n }, `view ${at}`);
    const s = await start(w, ch, limit);
    assert.equal(s.status, 200, `${at}: ${JSON.stringify(s.data)}`);
    const t = w.modal.tasks.at(-1);
    assert.deepEqual([t.max_pages, held(w, ch.id), t.auto ? t.auto.credits : 0], [n, reading + auto, auto], at);
  }
});

test("switch off: every hold is the one from before, whatever the limit", async () => {
  for (const [has, limit, pages, n, reading, auto] of [[1500, 800, 30, 200, 680, 800], [1500, 1000, 30, 200, 680, 820], [2000, 800, 30, 200, 680, 800],
    [9000, 5000, 30, 200, 680, 5000], [1500, 0, 30, 200, 680, 0], [500, 300, 30, 140, 500, 0], [700, 600, 150, 200, 680, 20]]) {
    const { w, ch } = await zip(OFF, has, limit, pages), at = JSON.stringify([has, limit, pages]);
    assert.deepEqual([ch.create.data.start, (await detail(w, ch)).box.next], [{ credits: reading, up_to: n }, { credits: reading, up_to: n }], at);
    const s = await start(w, ch, limit);
    assert.equal(s.status, 200, `${at}: ${JSON.stringify(s.data)}`);
    const t = w.modal.tasks.at(-1);
    assert.deepEqual([t.max_pages, held(w, ch.id), t.auto ? t.auto.credits : 0], [n, reading + auto, auto], at);
  }
});

test("switch on: the 30-page archive of the trap is lettered without a question; the rest of the hold comes back", async () => {
  const { w, ch } = await zip(ON, 1500, 800);
  assert.equal((await start(w, ch, 800)).status, 200);
  const gpu = new BoxGpu(w, ch, Array.from({ length: 30 }, () => ({ t: 8, s: 0 })));
  await gpu.run();
  const d = await detail(w, ch);
  assert.equal(d.state, "done", JSON.stringify([d.state, d.note_code]));
  assert.deepEqual([d.box.credits, held(w, ch.id)], [80 + 3 * 30 + 2 * 240, 0]);
});

test("switch on: a limit changed between the view and the click is asked again (hold_changed), nothing held", async () => {
  const { w, ch } = await zip(ON, 2000, 800);
  const shown = await shownNext(w, ch);
  await setLimit(w, 200);
  const r = await start(w, ch, 200, shown);
  assert.deepEqual([r.status, r.data.code, r.data.credits, r.data.up_to, held(w, ch.id)], [409, "hold_changed", 1580, 500, 0]);
  const ok = await start(w, ch, 200, { credits: 1580, up_to: 500 });
  assert.deepEqual([ok.status, held(w, ch.id)], [200, 1780]);
});

test("switch on: the limit sent with the start is not the saved one (a tab opened before it was changed, or none sent): the start holds what the view showed, never a refusal", async () => {
  // (both reckon with the saved limit; the one sent only bounds the budget)
  for (const [saved, sent, n, reading, auto] of [[800, 300, 373, 1199, 300], [800, 0, 373, 1199, 0], [800, 5000, 373, 1199, 800], [0, 700, 500, 1580, 0]]) {
    const { w, ch } = await zip(ON, 2000, saved), at = JSON.stringify([saved, sent]);
    assert.deepEqual([ch.create.data.start, (await detail(w, ch)).box.next], [{ credits: reading, up_to: n }, { credits: reading, up_to: n }], at);
    const s = await start(w, ch, sent, ch.create.data.start);
    assert.equal(s.status, 200, `${at}: ${JSON.stringify(s.data)}`);
    const t = w.modal.tasks.at(-1);
    assert.deepEqual([t.max_pages, held(w, ch.id), t.auto ? t.auto.credits : 0], [n, reading + auto, auto], at);
  }
});

test("switch on: pictures (a known count) hold their own pages, 500 at most; a free account keeps its 20", async () => {
  const w = await makeWorld({ env: ON });
  buy(w, 2900);
  await setLimit(w, 800);
  const ch = await newProject(w, { files: pics(3) });
  assert.deepEqual(ch.create.data.start, { credits: 89, up_to: null });
  const L = limitsFrom(ON);
  assert.deepEqual([checkPageCount(500, L, "paid"), code(() => checkPageCount(501, L, "paid")), code(() => checkPageCount(21, L, "free"))],
    [500, ["too_many_pages", 500], ["too_many_pages", 20]]);
  const f = await makeWorld({ env: { ...ON, FREE_CREDITS_PER_MONTH: "3000" } });
  const z = await newProject(f, { files: arch(), pages: 10 });
  assert.deepEqual(z.create.data.start, { credits: 140, up_to: 20 }, "a free account: 20 pages");
});

// ---------------------------------------------------------------- ▶ Continue of a start that failed before any page was read
/** The project after its start failed on our side with nothing read: everything that was held is back. */
async function failedStart(env, has, limit, pages, files) {
  const w = await makeWorld({ env });
  if (has > 100) buy(w, has - 100);
  if (limit) await setLimit(w, limit);
  const ch = await newProject(w, files ? { files } : { files: arch(), pages });
  const s = await start(w, ch, limit), t = w.modal.tasks.at(-1);
  assert.equal(s.status, 200, JSON.stringify(s.data));
  const was = { hold: held(w, ch.id), pages: t.max_pages, auto: t.auto };
  const gpu = new BoxGpu(w, ch, Array.from({ length: files ? files.length : pages }, () => ({ t: 8, s: 0 })));
  await gpu.run(undefined, { failRead: 0 });
  const d = await detail(w, ch);
  assert.deepEqual([d.state, held(w, ch.id), d.box.credits], ["failed", 0, 0]);
  return { w, ch, gpu, d, was };
}
/** ▶ Continue as the page sends it: the view's `next`, and its `limit` sealed and in the clear. */
async function goOn(w, ch, box, limit = box.limit, more = {}) {
  const auto = limit ? { quote_auto: limit } : {};
  const r = await w.call("POST", `/api/projects/${ch.id}/resume`, { body: { envelope: await sealFor(w, ch, "continue", auto), next: box.next, ...auto, ...more } });
  return { r, t: w.modal.tasks.at(-1), hold: held(w, ch.id) };
}
const lastHold = (w, id) => { const l = w.supa.tables.credits_ledger.filter((x) => x.job_id === id && x.reason === "hold").at(-1); return [l.asked, l.agreed]; };

test("switch on: ▶ Continue of a start that failed before any page was read is that start again: the same pages, the same credits, the same limit, all of it shown", async () => {
  for (const [has, limit, pages, n, reading, auto] of HOLDS_ON) {
    const { w, ch, d, was } = await failedStart(ON, has, limit, pages), at = JSON.stringify([has, limit, pages]);
    assert.deepEqual([d.box.next, d.box.limit ?? 0], [{ credits: reading, up_to: n }, auto], `view ${at}`);
    const { r, t, hold } = await goOn(w, ch, d.box);
    assert.equal(r.status, 200, `${at}: ${JSON.stringify(r.data)}`);
    assert.deepEqual({ hold, pages: t.max_pages, auto: t.auto }, was, `never more than the start: ${at}`);
    assert.deepEqual([r.data.held, r.data.auto ?? 0, job(w, ch.id).quote >= hold], [hold, auto, true], at);
    assert.deepEqual(lastHold(w, ch.id), [auto ? "start" : "continue", reading + auto], `the price agreed to: ${at}`);
  }
});

test("switch on: ... and it goes on by itself within the limit, as the start would have; what was not used comes back", async () => {
  const { w, ch, gpu, d } = await failedStart(ON, 1500, 800, 30);
  assert.equal((await goOn(w, ch, d.box)).r.status, 200);
  await gpu.run();
  const e = await detail(w, ch);
  assert.deepEqual([e.state, e.box.credits, held(w, ch.id), e.box.limit], ["done", 80 + 3 * 30 + 2 * 240, 0, undefined]);
  assert.equal((await detail(w, ch)).box.next, null);
});

test("switch on: the limit of a ▶ Continue only lowers: none sent (a page opened before) = none held, never above the saved one or the credits left; one that is no whole number: 400", async () => {
  for (const [sent, auto] of [[0, 0], [300, 300], [5000, 800]]) {
    const { w, ch, d } = await failedStart(ON, 2000, 800, 30);
    assert.deepEqual([d.box.next, d.box.limit], [{ credits: 1199, up_to: 373 }, 800]);
    const { r, t, hold } = await goOn(w, ch, d.box, sent);
    assert.deepEqual([r.status, t.max_pages, hold, t.auto ? t.auto.credits : 0], [200, 373, 1199 + auto, auto], String(sent));
  }
  const { w, ch, d } = await failedStart(ON, 2000, 800, 30);
  for (const bad of [-1, 1.5, "8", true]) {
    const r = await w.call("POST", `/api/projects/${ch.id}/resume`, { body: { envelope: await sealFor(w, ch, "continue", {}), next: d.box.next, quote_auto: bad } });
    assert.deepEqual([r.status, r.data.code, held(w, ch.id)], [400, "bad_quote_auto", 0], JSON.stringify(bad));
  }
  await setLimit(w, 200);   // (changed between the view and the click: asked again, nothing held)
  const c = await goOn(w, ch, d.box);
  assert.deepEqual([c.r.status, c.r.data.code, c.r.data.credits, c.r.data.up_to, c.hold], [409, "hold_changed", 1580, 500, 0]);
});

test("switch on: another project takes credits between the view and the hold of a ▶ Continue: the reading alone is held, no limit", async () => {
  const { w, ch, d } = await failedStart(ON, 3000, 800, 30);
  let once = true;
  w.supa.beforeRpc = (fn) => { if (fn === "rpc/hold_credits" && once) { once = false; buy(w, -1000); } };
  const { r, t, hold } = await goOn(w, ch, d.box);
  w.supa.beforeRpc = null;
  assert.deepEqual([r.status, hold, t.auto, r.data.auto, lastHold(w, ch.id)], [200, 1580, undefined, undefined, ["continue", 1580]]);
});

test("switch on: a ▶ Continue with its limit that asks for the page language: the answer holds the same again", async () => {
  const { w, ch, gpu, d } = await failedStart({ ...ON, ASK_LANGUAGE: "1" }, 1500, 800, 30);
  const c = await goOn(w, ch, d.box, 800, { may_ask: 1 });
  assert.deepEqual([c.r.status, c.hold, c.t.may_ask], [200, 1498, 1]);
  await gpu.run(undefined, { asks: true });
  const q = await detail(w, ch);
  assert.deepEqual([q.note_code, held(w, ch.id), q.box.agreed, q.box.limit], ["other_lang", 0, { credits: 698, up_to: 206, auto: 800 }, undefined]);
  const r = await w.call("POST", `/api/projects/${ch.id}/resume`, { body: { envelope: await sealFor(w, ch, "continue", { page_lang: "en", quote_auto: 800 }),
    lang: 1, next: q.box.next, quote_auto: 800 } });
  assert.deepEqual([r.status, r.data.auto, held(w, ch.id)], [200, 800, q.box.next.credits + 800], JSON.stringify(r.data));
  await gpu.run();
  const e = await detail(w, ch);
  assert.deepEqual([e.state, e.box.credits, held(w, ch.id)], ["done", 650, 0]);
});

test("switch on: a ▶ Continue with a page read, and pictures up to 200, are as before: no limit; pictures above 200 are the start again", async () => {
  const a = await zip(ON, 1500, 800);
  assert.equal((await start(a.w, a.ch, 800)).status, 200);
  const gpu = new BoxGpu(a.w, a.ch, Array.from({ length: 30 }, () => ({ t: 8, s: 0 })));
  await gpu.run(undefined, { failRead: 2 });
  const d = await detail(a.w, a.ch);
  assert.deepEqual([d.state, d.box.next.up_to, d.box.limit], ["failed", null, undefined]);
  const c = await goOn(a.w, a.ch, d.box, 800);
  assert.deepEqual([c.r.status, c.hold, c.t.auto], [200, d.box.next.credits, undefined], "a limit sent all the same: not held");
  const b = await failedStart(ON, 1500, 800, 3, pics(3));
  assert.deepEqual([b.d.box.next, b.d.box.limit], [{ credits: 89, up_to: null }, undefined]);
  const p = await failedStart(ON, 1500, 800, 201, pics(201));
  assert.deepEqual([p.d.box.next, p.d.box.limit], [{ credits: 683, up_to: null }, 800]);
  const g = await goOn(p.w, p.ch, p.d.box);
  assert.deepEqual({ hold: g.hold, pages: g.t.max_pages, auto: g.t.auto }, p.was);
});

test("switch off: ▶ Continue of such a start is the one from before, whatever the limit: the start's pages and reading, no limit shown or held", async () => {
  for (const [has, limit, pages, n, reading] of [[1500, 800, 30, 200, 680], [9000, 5000, 30, 200, 680], [1500, 0, 30, 200, 680], [500, 300, 30, 140, 500]]) {
    const { w, ch, d, was } = await failedStart(OFF, has, limit, pages), at = JSON.stringify([has, limit, pages]);
    assert.deepEqual([d.box.next, "limit" in d.box, was.pages], [{ credits: reading, up_to: n }, false, n], at);
    const { r, t, hold } = await goOn(w, ch, d.box, limit);   // (a limit sent all the same)
    assert.deepEqual([r.status, t.max_pages, hold, t.auto, r.data.auto], [200, n, reading, undefined, undefined], at);
  }
});

test("the page: ▶ Continue sends the view's limit with its numbers, sealed and in the clear, and says it before the click; without one nothing is added", async () => {
  const any = () => new Proxy(function () {}, { get: (_t, k) => (k === Symbol.toPrimitive ? () => "" : any()), apply: () => any(), set: () => true });
  const head = { hidden: true, innerHTML: "" }, resume = { hidden: false, querySelector: () => null };
  const box = { console, Intl, URL, setTimeout: () => 0, clearTimeout() {}, addEventListener() {}, matchMedia: () => ({ matches: false }),
    navigator: { language: "en", languages: ["en"] }, localStorage: { getItem: () => null, setItem() {} }, location: { search: "", hash: "", pathname: "/" },
    document: { addEventListener() {}, getElementById: (id) => ({ "box-head": head, "mg-resume": resume }[id] || null), querySelector: () => null, querySelectorAll: () => [],
      documentElement: any(), body: any(), createElement: any }, esc: (s) => String(s), mgJobActive: () => false,
    APP: { info: { features: { box_billing: 1 } } }, MG: { job: null }, inCloud: () => true, KP_TASKS: new WeakMap() };
  box.window = box;
  const c = vm.createContext(box);
  for (const f of ["i18n.js", "box_cloud_i18n.js", "box_cloud.js"])
    vm.runInContext(readFileSync(new URL(`../../../web/${f}`, import.meta.url), "utf8"), c, { filename: f });
  const next = { credits: 698, up_to: 206 }, price = { read: 3, box: 2, art: 1, setup: 80, fix: 40 };
  const send = async (b, clear = null) => {
    box.MG.job = { id: "made-up", state: "failed", pages: [], box: { price, next, next_switch: { credits: 300, up_to: 206 }, ...b } };
    box.__clear = clear;
    return JSON.parse(JSON.stringify(await vm.runInContext("boxTaskAdd(MG.job.id, 'resume', {}, __clear)", c)));
  };
  assert.deepEqual(await send({ limit: 800 }), { fields: { quote_auto: 800 }, clear: { next, quote_auto: 800 } });
  assert.deepEqual(await send({}), { fields: {}, clear: { next } });
  assert.deepEqual(await send({ limit: 800 }, { translator: "gemma" }), { fields: {}, clear: { translator: "gemma", next: { credits: 300, up_to: 206 } } });
  const says = (b, hidden = false) => {
    resume.hidden = hidden;
    box.MG.job = { id: "made-up", state: "failed", pages: [], box: { price, next, ...b } };
    vm.runInContext("boxHeadRender(MG.job)", c);
    return head.hidden ? "" : head.innerHTML;
  };
  assert.match(says({ limit: 800 }), /Your limit: up to 800 more credits are reserved for the text boxes\./);
  assert.deepEqual([says({}), says({ limit: 800 }, true)], ["", ""], "no limit, or no ▶ Continue to press: nothing said");
});

// ---------------------------------------------------------------- the limits
test("the switch as it ships is one of its two positions (200 off, 500 on), and off every limit is the one from before", async () => {
  assert.ok([200, 500].includes(PAID_PAGES), `wrangler.toml: ${PAID_PAGES}`);
  assert.equal(limitsFrom((await makeWorld()).env).paid.pagesPerJob, PAID_PAGES, "every world runs with it");
  for (const env of [{}, { LIMIT_PAID_PAGES_PER_JOB: "200" }, { LIMIT_BIG_ARCHIVE_MB: "1000" }]) {
    const L = limitsFrom(env), at = JSON.stringify(env);
    assert.deepEqual([L.paid.pagesPerJob, L.paid.ownPagesPerDay, L.paid.projectBytes / MB, L.free.projectBytes / MB, L.free.ownPagesPerDay], [200, 400, 2000, 200, 40], at);
    assert.equal(publicLimits(L, "paid").archive_mb, 300, at);
    for (const plan of ["free", "paid"]) assert.deepEqual(code(() => checkFiles(list([301]), L, plan)), ["file_too_large", 300], `${at} ${plan}`);
  }
  assert.equal(limitsFrom({ LIMIT_PAID_PAGES_PER_JOB: "100" }).paid.projectBytes, 1000 * MB, "fewer pages: fewer bytes, as before");
  assert.deepEqual(Object.keys(publicLimits(limitsFrom(ON), "paid")), Object.keys(publicLimits(limitsFrom(OFF), "paid")), "the page gets the same names");
});

test("switch on: an archive of up to 1,000 MB with bought credits, 300 on the free plan; all files together 2,000 MB as before", () => {
  const L = limitsFrom(ON);
  assert.deepEqual([publicLimits(L, "paid").archive_mb, publicLimits(L, "free").archive_mb, publicLimits(L, "paid").project_mb, publicLimits(L, "paid").pages_per_job],
    [1000, 300, 2000, 500]);
  assert.equal(code(() => checkFiles(list([1000]), L, "paid")), "ok");
  assert.deepEqual(code(() => checkFiles(list([1001]), L, "paid")), ["file_too_large", 1000]);
  assert.deepEqual(code(() => checkFiles(list([301]), L, "free")), ["file_too_large", 300]);
  assert.equal(code(() => checkFiles(list([1000, 1000]), L, "paid")), "ok");
  assert.deepEqual(code(() => checkFiles(list([1000, 1000, 1]), L, "paid")), ["project_too_large", 2000]);
  assert.deepEqual(code(() => checkFiles(list([11], "page"), L, "paid")), ["file_too_large", 10], "one picture: as before");
  // each can be set without code; an archive's is never under the usual one
  assert.equal(publicLimits(limitsFrom({ ...ON, LIMIT_BIG_ARCHIVE_MB: "600" }), "paid").archive_mb, 600);
  assert.equal(publicLimits(limitsFrom({ ...ON, LIMIT_BIG_ARCHIVE_MB: "100" }), "paid").archive_mb, 300);
  assert.equal(limitsFrom({ ...ON, LIMIT_PAID_PROJECT_MB: "2500" }).paid.projectBytes, 2500 * MB);
});

test("switch on: the service's own pages a day are twice the largest project; a higher number set by hand stays", () => {
  assert.deepEqual([limitsFrom(ON).paid.ownPagesPerDay, limitsFrom(ON).free.ownPagesPerDay], [1000, 40]);
  assert.equal(limitsFrom({ ...ON, LIMIT_PAID_OWN_PAGES_PER_DAY: "400" }).paid.ownPagesPerDay, 1000, "with wrangler.toml's 400 beside it");
  assert.equal(limitsFrom({ ...ON, LIMIT_PAID_OWN_PAGES_PER_DAY: "3000" }).paid.ownPagesPerDay, 3000);
});

// ---------------------------------------------------------------- the uploads
const SMALL = { LIMIT_ARCHIVE_MB: "1", LIMIT_BIG_ARCHIVE_MB: "3" };   // (the same rule with small files)
test("switch on: an archive over the usual size arrives and starts; one over its announced size is refused as before", async () => {
  const w = await makeWorld({ env: { ...ON, ...SMALL } });
  buy(w, 2900);
  const ch = await newProject(w, { files: arch(2 * MB), pages: 30 });
  assert.equal(ch.create.status, 200, JSON.stringify(ch.create.data));
  assert.equal((await sendTask(w, ch, "start", {})).status, 200);
  const b = await newProject(w, { files: arch(2 * MB), pages: 30 });
  await w.r2.put(`in/${USER}/${b.id}/f001`, new Uint8Array(sealedSize(2 * MB) + 1));
  const r = await sendTask(w, b, "start", {});
  assert.deepEqual([r.status, r.data.code], [413, "upload_too_large"]);
});

test("switch on: more than 200 pages, or an archive over the usual size: four times the usual time to upload; every other project as before", async () => {
  const w = await makeWorld({ env: { ...ON, ...SMALL, LIMIT_PENDING_PROJECTS: "50" } });
  buy(w, 8900);
  const L = limitsFrom(ON);
  for (const [files, pages, times] of [[arch(), 200, 1], [arch(), 201, 4], [arch(), 500, 4], [arch(MB), 30, 1], [arch(MB + 1), 30, 4], [pics(2), undefined, 1]]) {
    const ch = await newProject(w, { files, pages }), at = JSON.stringify([files[0].bytes.length, pages]);
    assert.equal(ch.create.data.expires, L.uploadSeconds * times, at);
    w.advance(L.uploadWaitSeconds * times - 5);
    await w.call("GET", "/api/projects");   // (the list settles what is over)
    assert.equal((await detail(w, ch)).state, "queued", at);
    if (times === 4) assert.equal((await sendTask(w, ch, "start", {})).status, 200, `${at}: started near the end of its time`);
    else {
      w.advance(10);
      assert.deepEqual([(await detail(w, ch)).error_code, (await sendTask(w, ch, "start", {}, { next: { credits: 1, up_to: null } })).data.code], ["upload_incomplete", "upload_incomplete"], at);
    }
    if (times === 4) { await statusWrites(w, ch.id, { state: "failed", n_pages: 1, error_code: "bad_zip", bx: undefined }); await detail(w, ch); }
  }
  const late = await newProject(w, { files: arch(), pages: 300 });
  w.advance(L.uploadWaitSeconds * 4 + 5);
  assert.equal((await detail(w, late)).error_code, "upload_incomplete");
});

// ---------------------------------------------------------------- the light class
const V2 = { BOX_BILLING: "1", PRICE_LIST: "2", FREE_CREDITS_PER_MONTH: "3000", LIGHT_RUN: "1" };
async function lettered(w) {
  const ch = await newProject(w, { files: pics(2) });
  assert.equal((await sendTask(w, ch, "start", {})).status, 200);
  const gpu = new BoxGpu(w, ch, [{ t: 2, s: 0 }, { t: 2, s: 0 }]);
  await gpu.run();
  const q = (await detail(w, ch)).box.quote;
  assert.equal((await w.call("POST", `/api/projects/${ch.id}/resume`, { body: { envelope: await sealFor(w, ch, "continue", { quote_ok: { n: q.n, a: q.a } }),
    quote: { n: q.n, a: q.a, credits: q.credits } } })).status, 200);
  await gpu.run();
  return ch;
}
const edit = async (w, ch, fields, clear) => w.call("POST", `/api/projects/${ch.id}/edit`, { body: { envelope: await sealFor(w, ch, "edit", fields), ...clear } });

test("a free undo goes to the processor-only class; of more than 200 pages only while the project rests with every page finished (else it is fetched whole there)", async () => {
  const w = await makeWorld({ env: V2 });
  const ch = await lettered(w);
  const was = w.r2.json(`ch/${USER}/${ch.id}/status.json`);
  let rev = was.rev;
  for (const [state, n_pages, n_done, light] of [["done", 2, 2, 1], ["failed", 200, 200, 1], ["stopped", 200, 200, 1],
    ["done", 201, 201, 1], ["done", 500, 500, 1], ["failed", 201, 201, 0], ["stopped", 500, 500, 0]]) {
    w.advance(5);
    await statusWrites(w, ch.id, { ...was, task: undefined, state, n_pages, n_done, rev: ++rev, updated: w.now / 1000 });
    w.advance(5);
    const r = await edit(w, ch, { page: "001", history: "undo" }, { move: 1 });
    assert.equal(r.status, 200, JSON.stringify(r.data));
    const t = w.modal.tasks.at(-1);
    assert.deepEqual([t.move, t.light || 0], [1, light], JSON.stringify([state, n_pages]));
  }
});

test("a page action and the style note go to the processor-only class and take none of the day's tasks, whatever the project's size and state", async () => {
  const w = await makeWorld({ env: V2 });
  const ch = await lettered(w);
  const was = w.r2.json(`ch/${USER}/${ch.id}/status.json`), day = (f) => (w.r2.json(`u/${USER}/${f}.json`) || { n: 0 }).n;
  let rev = was.rev, i = 0;
  const t0 = day("tasks"), m0 = day("moves");
  for (const [state, n_pages, n_done] of [["done", 500, 500], ["awaiting", 500, 0], ["awaiting", 500, 1], ["awaiting", 500, 499],
    ["failed", 201, 201], ["awaiting", 3, 1]]) {
    w.advance(5);
    await statusWrites(w, ch.id, { ...was, task: undefined, state, n_pages, n_done, rev: ++rev, updated: w.now / 1000 });
    w.advance(5);
    const r = await edit(w, ch, i % 2 ? { style_note: "made-up note" } : { page: "001", page_action: "hide" }, { light: 1 });
    assert.equal(r.status, 200, JSON.stringify([state, n_pages, n_done, r.data]));
    assert.deepEqual([w.modal.tasks.at(-1).light, day("tasks"), day("moves")], [1, t0, m0 + ++i], JSON.stringify([state, n_pages, n_done]));
  }
});
