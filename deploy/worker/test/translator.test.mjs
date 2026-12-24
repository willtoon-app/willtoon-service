// SPDX-License-Identifier: AGPL-3.0-only
// The translator choice on the Worker: Gemma 4 (the default) or Hy4, its switch HY4_TRANSLATOR, the price
// factor PRICE_HY4_PCT (missing = Gemma's price), the clear `options.translator`, the Settings default, holds and settles
// with the GPU job's count of Hy4 pages (status.json tr_hy4), and the switch to Gemma 4 after an Hy4 outage (a /resume
// with the sealed and the clear {translator: "gemma"}). Numbers and codes only; made-up projects.
import "../testlib/webcrypto.mjs";
import { test } from "node:test";
import assert from "node:assert/strict";
import * as price from "../src/price.js";
import { makeWorld, newProject, sendTask, sealFor, statusWrites, runLastTask, pics, USER } from "../testlib/world.mjs";

const ON = { HY4_TRANSLATOR: "1" };
const HALF = { ...ON, PRICE_HY4_PCT: "50" };
const job = (w, id) => w.supa.tables.jobs.find((j) => j.id === id);
const held = (w, id) => (job(w, id) ? job(w, id).free_held + job(w, id).paid_held : 0);
const used = (w, id) => (job(w, id) ? job(w, id).free_used + job(w, id).paid_used : 0);
const row = (w, id) => w.r2.json(`u/${USER}/jobs.json`).find((r) => r.id === id);
const refused = (fn, code) => assert.throws(fn, (e) => e.code === code && e.status === 400, code);
const B = (app = 0, agent = 0, me = 0, choose = 0) => ({ app, agent, me, choose });

async function started(w, translator, n = 10) {
  const ch = await newProject(w, { files: pics(n), options: { src: "ja", dst: "ko", ...(translator ? { translator } : {}) } });
  assert.ok(ch.id, JSON.stringify(ch.create.data));
  const s = await sendTask(w, ch, "start", { title: "Made-up project" });
  assert.equal(s.status, 200, JSON.stringify(s.data));
  return ch;
}
async function writes(w, ch, status) {
  w.advance(60);
  await statusWrites(w, ch.id, status);
}
const read = (w, ch) => w.call("GET", `/api/projects/${ch.id}`);
async function post(w, ch, action, fields = {}, clear = {}) {
  const envelope = await sealFor(w, ch, action, fields);
  const route = action === "continue" ? "resume" : action;
  return w.call("POST", `/api/projects/${ch.id}/${route}`, { body: { envelope, ...clear } });
}
const paused = (n, done, hy4 = done) => ({ state: "failed", error_code: "hy4_down", n_pages: n, n_done: done, tr_hy4: hy4 });

test("price: the Hy4 factor applies to the Hy4 pages only; a missing factor is Gemma's price and refuses nothing", () => {
  assert.deepEqual(price.ratesWithHy4({}), { app: 100, agent: 100, me: 100, choose: 100, hy4: 100 });
  assert.equal(price.ratesWithHy4({ PRICE_HY4_PCT: "40" }).hy4, 40);
  for (const v of ["", "abc", "-1", "101", "5.5", null, "１０"]) assert.equal(price.ratesWithHy4({ PRICE_HY4_PCT: v }).hy4, 100, String(v));
  const r = price.ratesWithHy4({ PRICE_HY4_PCT: "50" });
  assert.equal(price.billedPages(B(10), r), 10);           // no Hy4 page: as before
  assert.equal(price.billedPages(B(10), r, 4), 8);         // 6 x 100 + 4 x 50
  assert.equal(price.billedPages(B(10), r, 10), 5);
  assert.equal(price.billedPages(B(3), r, 3), 2);          // 150 -> rounded up per project
  assert.equal(price.billedPages(B(2), r, 9), 1);          // never more Hy4 pages than app pages
  assert.equal(price.billedPages(B(2, 2), { ...r, agent: 50 }, 2), 2);   // other buckets untouched
  assert.equal(price.billedPages(B(10), price.rateOf({}), 10), 10);      // rates without hy4: the app's rate
  assert.equal(price.billedPages(B(10), price.ratesWithHy4({}), 10), 10); // the default factor = Gemma's price
  assert.equal(price.holdFor(B(10), B(4), r, { target: 10, bill: 4 }), 3);
  assert.equal(price.holdFor(B(10), B(4), r, { target: 4, bill: 4 }), 6);   // a switched project: 4 Hy4 pages kept
  assert.equal(price.holdFor(B(10), B(4), r), 6);                           // no hy4 given: as before
});

test("price: translatorOf / checkTranslator / hy4Pages / translatorFeature / billedOf", () => {
  assert.equal(price.translatorOf({ translator: "hy4" }), "hy4");
  for (const o of [{}, null, { translator: "gemma" }, { translator: "HY4" }, { translator: ["hy4"] }]) assert.equal(price.translatorOf(o), "gemma");
  assert.equal(price.checkTranslator(undefined), "gemma");
  assert.equal(price.checkTranslator(""), "gemma");
  assert.equal(price.checkTranslator("hy4"), "hy4");
  for (const v of ["Hy4", "gpt", 4, true, ["hy4"]]) refused(() => price.checkTranslator(v), "bad_translator");
  assert.equal(price.hy4Pages(B(7), { tr_hy4: 3 }, { translator: "hy4" }), 7);   // an Hy4 project aims every app page at Hy4
  assert.equal(price.hy4Pages(B(7), { tr_hy4: 3 }), 3);
  assert.equal(price.hy4Pages(B(2), { tr_hy4: 3 }), 2);
  assert.equal(price.hy4Pages(B(7), {}), 0);
  assert.equal(price.translatorFeature({}), null);
  assert.equal(price.translatorFeature({ HY4_TRANSLATOR: "true" }), null);
  assert.deepEqual(price.translatorFeature(HALF), { choices: ["gemma", "hy4"], default: "gemma", rate: { gemma: 100, hy4: 50 } });
  assert.equal(price.billedOf({ n_done: 6 }, HALF), 6);
  assert.equal(price.billedOf({ n_done: 6, tr_hy4: 6 }, HALF), 3);
  assert.equal(price.billedOf({ n_done: 6, tr_hy4: 2 }, HALF), 5);
  assert.equal(price.billedOf({ n_done: 6, tr_hy4: 6 }, ON), 6);   // no factor set: Gemma's price
  assert.equal(price.billedOf({ n_done: 6, bill: B(4, 2), tr_hy4: 4 }, { ...HALF, PRICE_AGENT_PCT: "50" }), 3);
  assert.deepEqual(price.cleanWho({ n_pages: 5, tr_hy4: 9 }), { tr_hy4: 5 });
  assert.deepEqual(price.cleanWho({ n_pages: 5 }), {});
});

test("GET /api/info: features.translators only by the Worker's switch", async () => {
  const w = await makeWorld();
  const feats = async () => (await w.call("GET", "/api/info", { token: "" })).data.features;
  assert.equal((await feats()).translators, undefined);
  Object.assign(w.env, HALF);
  assert.deepEqual((await feats()).translators, { choices: ["gemma", "hy4"], default: "gemma", rate: { gemma: 100, hy4: 50 } });
  assert.equal((await feats()).keep_days, 14);   // the 14-day line the page shows beside the choice
  const w2 = await makeWorld({ info: { ...w.info, features: { ...w.info.features, translators: ["gemma", "hy4"] } } });
  assert.equal((await w2.call("GET", "/api/info", { token: "" })).data.features.translators, undefined);
});

test("create: translator hy4 needs the switch, is kept only when hy4; the Settings default only where Hy4 is offered", async () => {
  const off = await makeWorld();
  const mk = (w, translator) => newProject(w, { files: pics(2), options: { src: "ja", dst: "ko", translator } });
  let r = (await mk(off, "hy4")).create;
  assert.deepEqual([r.status, r.data.code], [400, "translator_off"]);
  const g = await mk(off, "gemma");
  assert.equal(g.create.status, 200);
  assert.equal("translator" in row(off, g.id).options, false);
  for (const v of ["Hy4", "gpt", 3, ["hy4"]]) {
    r = (await mk(off, v)).create;
    assert.deepEqual([r.status, r.data.code], [400, "bad_translator"], JSON.stringify(v));
  }
  const on = await makeWorld({ env: ON });
  const h = await mk(on, "hy4");
  assert.equal(row(on, h.id).options.translator, "hy4");
  // the saved default
  const put = await on.call("PUT", "/api/settings", { body: { form: { translator: "hy4" } } });
  assert.equal(put.status, 200, JSON.stringify(put.data));
  assert.equal((await on.call("GET", "/api/settings")).data.form.translator, "hy4");
  const d = await mk(on, undefined);
  assert.equal(row(on, d.id).options.translator, "hy4");
  const given = await mk(on, "gemma");
  assert.equal("translator" in row(on, given.id).options, false);   // what the page sent wins
  assert.equal((await on.call("PUT", "/api/settings", { body: { form: { translator: "gpt" } } })).data.code, "bad_setting");
  // the same saved default where Hy4 is not offered (the switch turned off later): Gemma 4, nothing refused
  on.env.HY4_TRANSLATOR = "0";
  const later = await mk(on, undefined);
  assert.equal(later.create.status, 200);
  assert.equal("translator" in row(on, later.id).options, false);
});

test("settings: the page's save with the who row and the translator row together is taken (form.who was refused before)", async () => {
  const w = await makeWorld({ env: { ...ON, WHO_TRANSLATES: "1" } });
  const put = await w.call("PUT", "/api/settings", { body: { form: { finder: true, who: "agent", translator: "hy4" } } });
  assert.equal(put.status, 200, JSON.stringify(put.data));
  assert.deepEqual([put.data.form.who, put.data.form.translator], ["agent", "hy4"]);
  for (const who of ["Agent", "both", 3, null]) {
    const r = await w.call("PUT", "/api/settings", { body: { form: { who } } });
    assert.deepEqual([r.status, r.data.code], [400, "bad_setting"], String(who));
  }
  // a saved who never makes a project the agent's: the form's own `who` decides (left out = this app)
  const ch = await newProject(w, { files: pics(2), options: { src: "ja", dst: "ko" } });
  assert.equal("who" in row(w, ch.id).options, false);
  assert.equal(row(w, ch.id).options.translator, "hy4");   // (the saved translator is the default where Hy4 is offered)
});

test("start + settle: an Hy4 project holds and pays at Hy4's rate; without a factor at Gemma's", async () => {
  const w = await makeWorld({ env: HALF });
  const ch = await started(w, "hy4");
  assert.equal(held(w, ch.id), 5);
  assert.equal(w.modal.tasks.at(-1).options.translator, "hy4");
  await writes(w, ch, { state: "done", n_pages: 10, n_done: 10, tr_hy4: 10 });
  const got = await read(w, ch);
  assert.equal(got.data.tr_hy4, 10);   // the count passes (a number)
  assert.deepEqual([job(w, ch.id).status, used(w, ch.id), held(w, ch.id)], ["settled", 5, 0]);
  const g = await makeWorld({ env: HALF });
  const gch = await started(g, undefined);
  assert.equal(held(g, gch.id), 10);   // a Gemma 4 project: as before
  const nf = await makeWorld({ env: ON });
  assert.equal(held(nf, (await started(nf, "hy4")).id), 10);   // no factor set: Gemma's price
});

test("the outage: a plain continue holds at Hy4's rate; the switch holds the rest at Gemma's and keeps the Hy4 pages' price", async () => {
  const w = await makeWorld({ env: HALF });
  const ch = await started(w, "hy4");
  await writes(w, ch, paused(10, 4));
  await read(w, ch);
  assert.deepEqual([used(w, ch.id), held(w, ch.id)], [2, 0]);   // 4 Hy4 pages = 2; the failed try costs nothing
  // still down: a plain continue (the page asks again when it fails)
  let r = await post(w, ch, "continue");
  assert.equal(r.status, 200, JSON.stringify(r.data));
  assert.equal(held(w, ch.id), 3);   // 6 pages left x 50 %
  assert.equal("translator" in w.modal.tasks.at(-1), false);
  await writes(w, ch, paused(10, 4));
  await read(w, ch);
  assert.deepEqual([used(w, ch.id), held(w, ch.id)], [2, 0]);
  // the person chose Gemma 4
  r = await post(w, ch, "continue", { translator: "gemma" }, { translator: "gemma" });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  const t = w.modal.tasks.at(-1);
  assert.equal(t.translator, "gemma");
  assert.equal(t.max_pages, 10);
  assert.equal(held(w, ch.id), 6);   // 4 x 50 + 6 x 100 = 8, minus the 2 paid
  assert.equal("translator" in row(w, ch.id).options, false);   // the clear option follows
  await writes(w, ch, { state: "done", n_pages: 10, n_done: 10, tr_hy4: 4 });
  await read(w, ch);
  assert.deepEqual([job(w, ch.id).status, used(w, ch.id), held(w, ch.id)], ["settled", 8, 0]);
  // a second switch: the project no longer uses Hy4
  r = await post(w, ch, "continue", { translator: "gemma" }, { translator: "gemma" });
  assert.deepEqual([r.status, r.data.code], [409, "not_hy4"]);
});

test("the switch of a finished or waiting project records the choice: nothing held, nothing refused as nothing_to_continue", async () => {
  const w = await makeWorld({ env: HALF });
  const ch = await started(w, "hy4", 4);
  await writes(w, ch, { state: "done", n_pages: 4, n_done: 4, tr_hy4: 4, error_code: "hy4_down" });
  await read(w, ch);
  const r = await post(w, ch, "continue", { translator: "gemma" }, { translator: "gemma" });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  assert.deepEqual([held(w, ch.id), w.modal.tasks.at(-1).max_pages, w.modal.tasks.at(-1).translator], [0, 4, "gemma"]);
  const plain = await makeWorld({ env: HALF });
  const p = await started(plain, "hy4", 4);
  await writes(plain, p, { state: "done", n_pages: 4, n_done: 4, tr_hy4: 4 });
  await read(plain, p);
  assert.equal((await post(plain, p, "continue")).data.code, "nothing_to_continue");   // a plain continue: as before
  const aw = await makeWorld({ env: { ...HALF, WHO_TRANSLATES: "1" } });
  const a = await started(aw, "hy4", 4);
  await writes(aw, a, { state: "awaiting", note_code: "await_agent", n_pages: 4, n_done: 2, error_code: "hy4_down", tr_hy4: 2,
    who_n: { app: 2, agent: 2, me: 0 }, bill: B(2, 2), agent_done: 0, me_done: 0 });
  await read(aw, a);
  const ra = await post(aw, a, "continue", { translator: "gemma" }, { translator: "gemma" });
  assert.equal(ra.status, 200, JSON.stringify(ra.data));
  assert.equal(held(aw, a.id), 0);
});

test("the switch's refusals: only \"gemma\", alone, on a continue, where switched on, for an Hy4 project", async () => {
  const w = await makeWorld({ env: { ...HALF, WHO_TRANSLATES: "1" } });
  const ch = await started(w, "hy4");
  await writes(w, ch, paused(10, 4));
  await read(w, ch);
  const n = w.modal.tasks.length;
  for (const [clear, why] of [[{ translator: "hy4" }, "hy4"], [{ translator: "Gemma" }, "a capital"], [{ translator: 1 }, "a number"],
    [{ translator: "gemma", finish_rest: true }, "with finish_rest"], [{ translator: "gemma", who_n: { app: 10, agent: 0, me: 0 } }, "with who_n"]]) {
    const r = await post(w, ch, "continue", { translator: "gemma" }, clear);
    assert.deepEqual([r.status, r.data.code], [400, "bad_task_kind"], why);
  }
  const e = await post(w, ch, "edit", { page: "001", units: [] }, { translator: "gemma" });
  assert.equal(e.status, 400, "with an edit");
  w.env.HY4_TRANSLATOR = "0";
  const off = await post(w, ch, "continue", { translator: "gemma" }, { translator: "gemma" });
  assert.deepEqual([off.status, off.data.code], [400, "bad_task_kind"], "switched off");
  w.env.HY4_TRANSLATOR = "1";
  assert.equal(w.modal.tasks.length, n);   // nothing sent
  const g = await started(w, undefined);
  await writes(w, g, { state: "failed", error_code: "no_news", n_pages: 10, n_done: 4 });
  await read(w, g);
  const ng = await post(w, g, "continue", { translator: "gemma" }, { translator: "gemma" });
  assert.deepEqual([ng.status, ng.data.code], [409, "not_hy4"]);
});

test("end to end with the fake GPU job: Hy4 down after 2 pages -> paused, asked again, the switch to Gemma 4, settled", async () => {
  const w = await makeWorld({ env: HALF });
  w.pipe.hy4Down = true; w.pipe.hy4DownAfter = 2;
  const ch = await started(w, "hy4", 6);
  assert.equal(held(w, ch.id), 3);
  await runLastTask(w);
  let s = (await read(w, ch)).data;
  assert.deepEqual([s.state, s.error_code, s.n_done, s.tr_hy4], ["failed", "hy4_down", 2, 2]);
  assert.deepEqual([job(w, ch.id).status, used(w, ch.id), held(w, ch.id)], ["settled", 1, 0]);   // 2 Hy4 pages = 1; the failed try: nothing
  // Continue while still down: paused again, nothing more charged
  assert.equal((await post(w, ch, "continue")).status, 200);
  await runLastTask(w);
  s = (await read(w, ch)).data;
  assert.deepEqual([s.state, s.error_code, s.n_done], ["failed", "hy4_down", 2]);
  assert.deepEqual([used(w, ch.id), held(w, ch.id)], [1, 0]);
  // the person chose Gemma 4: the rest at Gemma's price, the two Hy4 pages keep theirs
  const r = await post(w, ch, "continue", { translator: "gemma" }, { translator: "gemma" });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  await runLastTask(w);
  s = (await read(w, ch)).data;
  assert.deepEqual([s.state, s.error_code, s.n_done, s.tr_hy4], ["done", "", 6, 2]);
  assert.equal(w.pipe.runs.at(-1).ok, true);
  assert.deepEqual([job(w, ch.id).status, used(w, ch.id), held(w, ch.id)], ["settled", 5, 0]);   // 2 x 50 + 4 x 100
  assert.equal("translator" in row(w, ch.id).options, false);
  // a clear word without the sealed field (or the other way round) is refused by the GPU job: nothing changes
  const g = await makeWorld({ env: HALF });
  g.pipe.hy4Down = true; g.pipe.hy4DownAfter = 1;
  const gc = await started(g, "hy4", 3);
  await runLastTask(g); await read(g, gc);
  assert.equal((await post(g, gc, "continue", {}, { translator: "gemma" })).status, 200);
  await runLastTask(g);
  s = (await read(g, gc)).data;
  assert.deepEqual([s.state, s.error_code, s.n_done], ["failed", "hy4_down", 1]);
  assert.equal(g.pipe.runs.at(-1).code, "bad_task");
});

test("the 14-day line matches the retention: keep days 14 (the lifecycle and the key's age)", async () => {
  const w = await makeWorld();
  assert.equal(w.L ? w.L.keepDays : (await w.call("GET", "/api/info", { token: "" })).data.features.keep_days, 14);
});
