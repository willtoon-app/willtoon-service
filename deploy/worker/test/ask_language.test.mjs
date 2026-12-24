// SPDX-License-Identifier: AGPL-3.0-only
// The question on a wrong page language (src/projects.js mayAsk, boxTask kind "lang"; CONTRACT §5.2): a start whose first
// pages clearly speak another language than the one chosen rests with note code other_lang. Nothing is charged or held
// while it waits; the answer holds what the start held, once, with the start's limit, and is not one of the day's tasks.
// The GPU job is the model of testlib/box_gpu.mjs. Made-up projects only.
import "../testlib/webcrypto.mjs";
import { test } from "node:test";
import assert from "node:assert/strict";
import { makeWorld, newProject, sealFor, shownNext, accountOf, pics, WT, USER } from "../testlib/world.mjs";
import { BoxGpu } from "../testlib/box_gpu.mjs";

const ON = { BOX_BILLING: "1", ASK_LANGUAGE: "1" };
const PAGES3 = [{ t: 8, s: 1 }, { t: 5, s: 0 }, { t: 0, s: 2 }];   // 16 boxes, 3 signs: reading 9 (+ 80 setup), boxes 32
let seq = 91000;
const buy = (w, n) => w.supa.tables.credits_ledger.push({ id: ++seq, user_id: USER, delta: n, reason: "purchase:polar",
  ref: `polar:ord_${seq}`, lot: `polar:ord_${seq}`, job_id: null, created_at: new Date(w.now).toISOString() });
const job = (w, id) => w.supa.tables.jobs.find((j) => j.id === id);
const held = (w, id) => (job(w, id) ? job(w, id).free_held + job(w, id).paid_held : 0);
const used = (w, id) => (job(w, id) ? job(w, id).free_used + job(w, id).paid_used : 0);
const detail = async (w, ch) => (await w.call("GET", `/api/projects/${ch.id}`)).data;
const today = (w) => w.r2.json(`u/${USER}/tasks.json`).n;
const rowOf = (w, id) => w.r2.json(`u/${USER}/jobs.json`).find((r) => r.id === id);
const setLimit = (w, n) => w.call("PUT", "/api/settings", { body: { form: { quote_limit: n } } });
const post = (w, ch, route, body) => w.call("POST", `/api/projects/${ch.id}/${route}`, { body });
const code = (r) => [r.status, r.data.code];

/** A project started by a page that can put the question, and its GPU model. */
async function started(w, { clear = { may_ask: 1 }, sealed = {}, pages = PAGES3, ...o } = {}) {
  const ch = await newProject(w, { files: pics(pages.length), options: { src: "ja", dst: "ko" }, ...o });
  assert.ok(ch.id, JSON.stringify(ch.create && ch.create.data));
  const next = await shownNext(w, ch);
  const s = await post(w, ch, "start", { envelope: await sealFor(w, ch, "start", { title: "made-up", ...sealed }), next, ...clear });
  assert.equal(s.status, 200, JSON.stringify(s.data));
  return { ch, s, next, gpu: new BoxGpu(w, ch, pages) };
}
/** The language of the answer for the project's row, sealed as the page does it (web/keys.js keySealSrc). */
const srcEnc = async (w, ch, code) => WT.encryptText((await accountOf(w, USER)).ak, code.padEnd(12), { user: USER, ctx: `src:${ch.id}` });
/** The answer as the page sends it: the price it showed, the sealed language, the clear mark. */
async function answer(w, ch, clear = {}, sealed = {}) {
  return post(w, ch, "resume", { envelope: await sealFor(w, ch, "continue", { page_lang: "en", ...sealed }), lang: 1,
    next: await shownNext(w, ch), ...clear });
}

test("a start that asks: nothing is charged, nothing stays held, and the answer costs what the start would have", async () => {
  const w = await makeWorld({ env: ON });
  buy(w, 200);
  const { ch, next, gpu } = await started(w);
  assert.deepEqual([w.modal.tasks.at(-1).may_ask, held(w, ch.id), next.credits, today(w)], [1, 89, 89, 1]);
  await gpu.run(undefined, { asks: true });
  const d = await detail(w, ch);
  assert.deepEqual([d.state, d.note_code, d.box.credits, d.box.next, d.box.quote], ["awaiting", "other_lang", 0, next, null],
    "the page gets the start's price again");
  assert.deepEqual([held(w, ch.id), used(w, ch.id)], [0, 0], "the whole hold came back, the setup too");
  assert.deepEqual(d.box.agreed, { ...next, auto: 0 }, "and what the start was agreed at");
  assert.ok(!("agreed" in (await w.call("GET", "/api/projects")).data.jobs[0]), "(kept out of the list)");
  const n = w.modal.tasks.length;
  const a = await answer(w, ch);
  assert.equal(a.status, 200, JSON.stringify(a.data));
  const t = w.modal.tasks.at(-1);
  assert.deepEqual([w.modal.tasks.length - n, t.action, t.lang, t.again, t.may_ask, t.max_pages], [1, "continue", 1, undefined, undefined, 3]);
  assert.ok(!/"en"/.test(JSON.stringify({ ...t, envelope: 0 })) && t.options.src === "ja", "which language: only in the envelope");
  assert.deepEqual([a.data.held, held(w, ch.id), today(w)], [89, 89, 1], "one price, and no second task of the day");
  await gpu.run();
  const q = await detail(w, ch);
  assert.deepEqual([q.state, q.note_code, q.box.credits, used(w, ch.id), held(w, ch.id)], ["awaiting", "quote", 89, 89, 0], "80 + 3 a page, once");
  assert.equal(q.box.agreed, undefined, "only while it asks");
  const { n: qn, a: qa, credits } = q.box.quote;
  const c = await post(w, ch, "resume", { envelope: await sealFor(w, ch, "continue", { quote_ok: { n: qn, a: qa } }), quote: { n: qn, a: qa, credits } });
  assert.equal(c.status, 200, JSON.stringify(c.data));
  await gpu.run();
  const e = await detail(w, ch);
  assert.deepEqual([e.state, e.n_done, used(w, ch.id)], ["done", 3, 89 + 32], "as any project of three pages: never + 40 for our question");
  assert.equal(today(w), 2);
});

test("the start's limit stays agreed: the answer holds it again and letters in one go", async () => {
  const w = await makeWorld({ env: ON });
  buy(w, 200);
  await setLimit(w, 43);
  const { ch, gpu } = await started(w, { clear: { may_ask: 1, quote_auto: 43 }, sealed: { quote_auto: 43 } });
  await gpu.run(undefined, { asks: true });
  await detail(w, ch);
  assert.equal(held(w, ch.id), 0);
  const a = await answer(w, ch, { quote_auto: 43 }, { quote_auto: 43 });
  assert.deepEqual([a.status, a.data.auto, a.data.held, held(w, ch.id)], [200, 43, 132, 132], JSON.stringify(a.data));
  assert.deepEqual(w.modal.tasks.at(-1).auto, { credits: 43, read: 3, box: 2, art: 1, pct: 100 });
  await gpu.run();
  const d = await detail(w, ch);
  assert.deepEqual([d.state, used(w, ch.id), held(w, ch.id)], ["done", 121, 0]);
  // lowered in the settings meanwhile: the lower one; and a limit that is no number is refused
  const p = await started(w, { clear: { may_ask: 1, quote_auto: 43 }, sealed: { quote_auto: 43 } });
  await p.gpu.run(undefined, { asks: true });
  await detail(w, p.ch);
  await setLimit(w, 10);
  assert.deepEqual(code(await answer(w, p.ch, { quote_auto: "43" })), [400, "bad_quote_auto"]);
  const b = await answer(w, p.ch, { quote_auto: 43 }, { quote_auto: 43 });
  assert.deepEqual([b.status, b.data.auto], [200, 10], JSON.stringify(b.data));
});

test("a limit raised after the start, or none at the start: never more than was agreed then", async () => {
  const w = await makeWorld({ env: ON });
  buy(w, 400);
  await setLimit(w, 10);
  for (const [n, sent] of [[10, 10], [0, 0]]) {
    const o = await started(w, { clear: { may_ask: 1, quote_auto: n }, sealed: { quote_auto: n }, pages: [{ t: 1, s: 0 }] });
    await o.gpu.run(undefined, { asks: true });
    assert.deepEqual((await detail(w, o.ch)).box.agreed, { credits: 83, up_to: null, auto: n });
    await setLimit(w, 50);
    const r = await answer(w, o.ch, { quote_auto: 50 }, { quote_auto: 50 });
    assert.deepEqual([r.status, r.data.auto || 0], [200, sent], JSON.stringify(r.data));
    await o.gpu.run();
    await detail(w, o.ch);
    await setLimit(w, 10);
  }
});

test("pressed twice or in two tabs: one task, one price", async () => {
  const w = await makeWorld({ env: ON });
  const { ch, gpu } = await started(w);
  await gpu.run(undefined, { asks: true });
  await detail(w, ch);
  const n = w.modal.tasks.length;
  const next = await shownNext(w, ch);
  const one = await sealFor(w, ch, "continue", { page_lang: "en" }), two = await sealFor(w, ch, "continue", { page_lang: "ja" });
  const rs = await Promise.all([one, two].map((envelope) => post(w, ch, "resume", { envelope, lang: 1, next })));
  assert.deepEqual(rs.map((r) => r.status).sort(), [200, 409], JSON.stringify(rs.map((r) => r.data)));
  assert.equal(rs.find((r) => r.status === 409).data.code, "busy");
  assert.deepEqual([w.modal.tasks.length - n, held(w, ch.id), today(w)], [1, 89, 1]);
  assert.deepEqual(code(await post(w, ch, "resume", { envelope: rs[0].status === 200 ? one : two, lang: 1, next })), [409, "envelope_reused"]);
  await gpu.run();
  await detail(w, ch);
  assert.deepEqual(code(await answer(w, ch, { next })), [409, "no_question"], "the other tab later");
  assert.deepEqual([held(w, ch.id), used(w, ch.id), today(w)], [0, 89, 1], "nothing more was held or counted");
});

test("while it asks, only a page action moves the project; another price is refused; an unread mark is refused", async () => {
  const w = await makeWorld({ env: ON });
  const { ch, gpu } = await started(w);
  await gpu.run(undefined, { asks: true });
  await detail(w, ch);
  const n = w.modal.tasks.length;
  const next = await shownNext(w, ch);
  const cont = async (clear, sealed = {}) => post(w, ch, "resume", { envelope: await sealFor(w, ch, "continue", sealed), ...clear });
  assert.deepEqual(code(await cont({ next })), [409, "other_lang"], "a plain continue");
  assert.deepEqual(code(await cont({ quote: { n: 1, a: 0, credits: 2 } }, { quote_ok: { n: 1, a: 0 } })), [409, "other_lang"], "a confirm");
  assert.deepEqual(code(await post(w, ch, "redo", { envelope: await sealFor(w, ch, "redo", { page: "001", what: "all" }) })), [409, "other_lang"], "a redo");
  assert.deepEqual(code(await post(w, ch, "edit", { envelope: await sealFor(w, ch, "edit", { page: "001" }), extra: { n: 1, credits: 2 } })), [409, "other_lang"], "a paid edit");
  for (const bad of [{ lang: 2 }, { lang: "ja" }, { lang: true }, { lang: 1, quote: { n: 1, a: 0, credits: 2 } }, { lang: 1, translator: "gemma" }, { lang: 1, may_ask: 1 }])
    assert.deepEqual(code(await cont({ next, ...bad })), [400, "bad_task_kind"], JSON.stringify(bad));
  assert.deepEqual(code(await answer(w, ch, { next: { credits: 9, up_to: null } })), [409, "hold_changed"], "another price than the one shown");
  assert.deepEqual([w.modal.tasks.length, held(w, ch.id), today(w)], [n, 0, 1], "nothing was sent, held or counted");
  const e = await post(w, ch, "edit", { envelope: await sealFor(w, ch, "edit", { page: "003", page_action: "hide" }) });
  assert.equal(e.status, 200, JSON.stringify(e.data));
  await gpu.run(undefined, { edit: (P) => { P[2].hidden = true; } });
  const d = await detail(w, ch);
  assert.deepEqual([d.state, d.note_code, used(w, ch.id)], ["awaiting", "other_lang", 0], "a page hidden: it still asks");
  assert.equal((await answer(w, ch)).status, 200);
});

test("only the first answer is not counted: an answer that fits no question cannot start the GPU job without end", async () => {
  const w = await makeWorld({ env: ON });
  const { ch, gpu } = await started(w);
  await gpu.run(undefined, { asks: true });
  await detail(w, ch);
  for (const counted of [1, 2, 3]) {   // (the start; then the second and the third answer)
    const r = await answer(w, ch);
    assert.deepEqual([r.status, today(w)], [200, counted], JSON.stringify(r.data));
    await gpu.run(undefined, { sealedLang: false });
    const d = await detail(w, ch);
    assert.deepEqual([d.state, d.note_code, d.error_code, held(w, ch.id), used(w, ch.id)], ["awaiting", "other_lang", "no_question", 0, 0]);
  }
});

test("the language of the answer stands on the project's row, sealed: every browser of the account can name it, the service cannot", async () => {
  const w = await makeWorld({ env: ON });
  const { ch, gpu } = await started(w);
  assert.ok(!("src_enc" in rowOf(w, ch.id)));
  await gpu.run(undefined, { asks: true });
  await detail(w, ch);
  const change = await srcEnc(w, ch, "zh-hans"), keep = await srcEnc(w, ch, "ja");
  assert.equal(change.length, keep.length, "one length for every language");
  const n = w.modal.tasks.length, title = rowOf(w, ch.id).title_enc;
  assert.ok(title.length !== change.length);
  for (const bad of ["en", title, change.slice(0, -4), `B${change.slice(1)}`, 1, [change]])
    assert.deepEqual(code(await answer(w, ch, { src_enc: bad })), [400, "bad_task_kind"], JSON.stringify(bad));
  assert.deepEqual(code(await post(w, ch, "resume", { envelope: await sealFor(w, ch, "continue", {}), next: await shownNext(w, ch), src_enc: change })),
    [400, "bad_task_kind"], "without the answer");
  assert.deepEqual([w.modal.tasks.length, held(w, ch.id), "src_enc" in rowOf(w, ch.id)], [n, 0, false], "nothing was sent, held or kept");
  assert.equal((await answer(w, ch, { src_enc: change }, { page_lang: "zh-hans" })).status, 200);
  assert.ok(!JSON.stringify(w.modal.tasks.at(-1)).includes(change), "the GPU job does not get it");
  const row = (await w.call("GET", "/api/projects")).data.jobs.find((r) => r.id === ch.id);
  assert.deepEqual([row.src_enc, row.options.src], [change, "ja"], "in the list, beside the language of the start");
  const { ak } = await accountOf(w, USER);
  assert.equal((await WT.decryptText(ak, row.src_enc, { user: USER, ctx: `src:${ch.id}` })).trim(), "zh-hans");
  await assert.rejects(WT.decryptText(ak, row.src_enc, { user: USER, ctx: "src:another-project" }), "on another project's row it does not open");
  await gpu.run();
  await detail(w, ch);
  assert.equal((await w.call("GET", "/api/projects")).data.jobs.find((r) => r.id === ch.id).src_enc, change, "it stays");
});

test("an answer that is not sent leaves the project as it asked: nothing held, and the next one is still not counted", async () => {
  const w = await makeWorld({ env: ON });
  const { ch, gpu } = await started(w);
  await gpu.run(undefined, { asks: true });
  await detail(w, ch);
  w.modal.fail = true;
  const r = await answer(w, ch, { src_enc: await srcEnc(w, ch, "en") });
  w.modal.fail = false;
  assert.ok(r.status >= 500, `${r.status}`);
  const d = await detail(w, ch);
  assert.deepEqual([d.state, d.note_code, held(w, ch.id), rowOf(w, ch.id).answered, rowOf(w, ch.id).src_enc], ["awaiting", "other_lang", 0, undefined, undefined]);
  assert.deepEqual([(await answer(w, ch)).status, today(w), rowOf(w, ch.id).answered], [200, 1, 1]);
});

test("too few credits for the answer: said before anything is held, and the question stays", async () => {
  const w = await makeWorld({ env: ON });
  const { ch, gpu } = await started(w);
  await gpu.run(undefined, { asks: true });
  await detail(w, ch);
  const other = await started(w, { clear: {}, pages: [{ t: 1, s: 0 }] });   // (83 of the month's 100 are held elsewhere)
  assert.equal(held(w, other.ch.id), 83);
  const r = await answer(w, ch);
  assert.ok([402, 409].includes(r.status) && ["not_enough_credits", "credits_held"].includes(r.data.code), JSON.stringify(r.data));
  assert.deepEqual([held(w, ch.id), (await detail(w, ch)).note_code, rowOf(w, ch.id).answered], [0, "other_lang", undefined]);
});

test("who is asked: a page that says it can put the question, where it is switched on, and once", async () => {
  for (const [env, clear, want] of [[ON, { may_ask: 1 }, 1], [ON, {}, undefined], [{ ...ON, ASK_LANGUAGE: "0" }, { may_ask: 1 }, undefined]]) {
    const w = await makeWorld({ env });
    await started(w, { clear });
    assert.equal(w.modal.tasks.at(-1).may_ask, want, JSON.stringify([env, clear]));
  }
  const w = await makeWorld({ env: ON });
  const ch = await newProject(w, { files: pics(2), options: { src: "ko", dst: "en" } });
  const next = await shownNext(w, ch);
  for (const bad of [2, "1", true])
    assert.deepEqual(code(await post(w, ch, "start", { envelope: await sealFor(w, ch, "start", { title: "made-up" }), next, may_ask: bad })), [400, "bad_task_kind"], String(bad));
  // a start that broke off before a page was read: its ▶ Continue may ask; one after the answer never does
  await setLimit(w, 5);
  const p = await started(w, { clear: { may_ask: 1, quote_auto: 5 }, sealed: { quote_auto: 5 } });
  await p.gpu.run(undefined, { failRead: 0 });
  assert.equal((await detail(w, p.ch)).state, "failed");
  const go = async () => post(w, p.ch, "resume", { envelope: await sealFor(w, p.ch, "continue", {}), next: await shownNext(w, p.ch), may_ask: 1 });
  assert.equal((await go()).status, 200);
  assert.equal(w.modal.tasks.at(-1).may_ask, 1);
  await p.gpu.run(undefined, { asks: true });
  const pd = await detail(w, p.ch);
  assert.deepEqual([pd.note_code, pd.box.agreed], ["other_lang", { ...pd.box.next, auto: 0 }], "agreed at this continue, which has no limit");
  assert.equal((await answer(w, p.ch)).status, 200);
  await p.gpu.run(undefined, { failRead: 0 });
  assert.equal((await detail(w, p.ch)).state, "failed");
  assert.equal((await go()).status, 200);
  assert.equal(w.modal.tasks.at(-1).may_ask, undefined);
});

// (Korean pictures may be strips to cut, so the Worker knows no page count before they were opened)
test("an upload whose pages the Worker cannot count: the answer holds its own pages, not all the account has", async () => {
  const w = await makeWorld({ env: ON });
  const ch = await newProject(w, { files: pics(3), options: { src: "ko", dst: "en" } });
  assert.ok(ch.id, JSON.stringify(ch.create && ch.create.data));
  const next = await shownNext(w, ch);
  const s = await post(w, ch, "start", { envelope: await sealFor(w, ch, "start", { title: "made-up" }), next, may_ask: 1 });
  assert.equal(s.status, 200, JSON.stringify(s.data));
  assert.deepEqual([next, held(w, ch.id)], [{ credits: 98, up_to: 6 }, 98]);
  const gpu = new BoxGpu(w, ch, PAGES3);
  await gpu.run(undefined, { asks: true });
  const d = await detail(w, ch);
  assert.deepEqual([d.n_pages, d.box.next, held(w, ch.id)], [3, { credits: 89, up_to: null }, 0]);
  assert.deepEqual(d.box.agreed, { credits: 98, up_to: 6, auto: 0 }, "the page sees that it differs, and says the price");
  const a = await answer(w, ch, {}, { page_lang: "ja" });
  assert.deepEqual([a.status, a.data.held, w.modal.tasks.at(-1).max_pages], [200, 89, 3], JSON.stringify(a.data));
});
