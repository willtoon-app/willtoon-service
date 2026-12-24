// SPDX-License-Identifier: AGPL-3.0-only
// 🪶 The light run (src/projects.js lightOf, deploy/modal_app.py spawn_target, deploy/pipeline.py
// light_kind): the page marks a page action (🙈 hide / show, 🗑 delete) or the style note alone `light: 1` beside the
// envelope; the Worker takes the mark only on an edit that holds nothing and passes it on with the task while the project
// is at rest (the Modal start then runs it on the processor-only class; in any other state the task goes on unmarked, to
// the GPU class, which holds a whole project). The mark changes nothing of what is held, counted or billed: one of the
// day's tasks and no credits, as the same edit unmarked. A mark on anything else (a continue, a redo, a value other than
// the number 1, beside a fix / extra / quote / next) is refused, 400 bad_task_kind, before anything is taken: no task of
// the day, no envelope used up, nothing sent. Made-up projects only.
import "../testlib/webcrypto.mjs";
import { test } from "node:test";
import assert from "node:assert/strict";
import { makeWorld, newProject, startedProject, runLastTask, sendTask, sealFor, pics, statusWrites, USER } from "../testlib/world.mjs";
import { BoxGpu } from "../testlib/box_gpu.mjs";
import { lightOf } from "../src/projects.js";

const ROUTE = { continue: "resume", edit: "edit", redo: "redo" };
const post = (w, ch, action, envelope, clear = {}) =>
  w.call("POST", `/api/projects/${ch.id}/${ROUTE[action]}`, { body: { envelope, ...clear } });
const HIDE = { page: "002", page_action: "hide" };
const ON = { LIGHT_RUN: "1" };   // the Worker's switch (wrangler.toml LIGHT_RUN, price.js lightOn); off by default
const at = (state, n_pages = 3, n_done = n_pages) => ({ state, n_pages, n_done });   // a status as task() reads it

test("lightOf: {light: 1} for a marked edit that holds nothing on a lettered project at rest, {} without a mark, not at rest, not lettered or switched off, bad_task_kind otherwise", () => {
  assert.deepEqual(lightOf({}, "edit", at("done"), true), {});
  assert.deepEqual(lightOf({ light: null }, "edit", at("done"), true), {});
  assert.deepEqual(lightOf({ light: 1 }, "edit", at("done"), true), { light: 1 });
  assert.deepEqual(lightOf({ light: 1 }, "edit", at("awaiting"), true), { light: 1 });
  // not at rest: the job would fetch the whole project (the GPU class's memory): the task goes on unmarked
  for (const state of ["failed", "stopped", "queued", "", undefined])
    assert.deepEqual(lightOf({ light: 1 }, "edit", at(state), true), {}, String(state));
  // N1: at rest, but a page not lettered (a quote's 🙈 before the confirm; a page that failed): fetched whole: unmarked
  for (const st of [at("awaiting", 3, 0), at("awaiting", 3, 2), at("done", 3, 2), at("done", 0, 0), null, {}])
    assert.deepEqual(lightOf({ light: 1 }, "edit", st, true), {}, JSON.stringify(st));
  const bad = [[{ light: 1 }, "continue"], [{ light: 1 }, "redo"], [{ light: 1 }, "start"], [{ light: 2 }, "edit"],
    [{ light: "1" }, "edit"], [{ light: true }, "edit"], [{ light: 0 }, "edit"], [{ light: [1] }, "edit"],
    [{ light: 1, fix: { p: 1, b: 0, credits: 43 } }, "edit"], [{ light: 1, extra: { n: 1, credits: 2 } }, "edit"],
    [{ light: 1, quote: { n: 1, a: 0, credits: 2 } }, "edit"], [{ light: 1, next: { credits: 0, up_to: 0 } }, "edit"],
    [{ light: 1, who_n: { app: 1, agent: 0, me: 0 } }, "edit"], [{ light: 1, finish_rest: true }, "edit"],
    [{ light: 1, translator: "gemma" }, "edit"]];
  for (const [body, action] of bad)
    for (const st of [at("done"), at("failed"), at("awaiting", 3, 0)]) {
      assert.throws(() => lightOf(body, action, st, true), (e) => e.status === 400 && e.code === "bad_task_kind", JSON.stringify([body, action, st]));
      // N2 / N3: the Worker's switch off: the mark is dropped unread, as before the light run (no refusal either)
      for (const off of [false, undefined]) assert.deepEqual(lightOf(body, action, st, off), {}, JSON.stringify([body, action, st, off]));
    }
});

test("the Worker's switch off (LIGHT_RUN left out or \"0\"): a mark, right or wrong, is dropped unread and the task taken as before the light run", async () => {
  for (const env of [{}, { LIGHT_RUN: "0" }, { LIGHT_RUN: "yes" }]) {
    const w = await makeWorld({ env });
    const ch = await startedProject(w, { files: pics(3) });
    await runLastTask(w);
    w.advance(5);
    for (const clear of [{ light: 1 }, { light: 2 }]) {
      const n0 = w.modal.tasks.length;
      const r = await post(w, ch, "edit", await sealFor(w, ch, "edit", HIDE), clear);
      assert.equal(r.status, 200, JSON.stringify([env, clear, r.data]));
      assert.equal(w.modal.tasks.length, n0 + 1, "sent");
      assert.equal("light" in w.modal.tasks.at(-1), false, "without the mark: the GPU class");
      await runLastTask(w);
      w.advance(5);
    }
  }
});

test("a marked hide on a project that is not at rest (every page lettered, its last run failed) goes to the job unmarked, taken the same", async () => {
  const w = await makeWorld({ env: ON });
  const ch = await startedProject(w, { files: pics(3) });
  await runLastTask(w);
  w.advance(5);
  // (pages not all lettered: the Worker refuses an edit anyway, not_finished)
  await statusWrites(w, ch.id, { state: "failed", n_pages: 3, n_done: 3, error_code: "fault" });
  w.advance(5);
  const n0 = w.modal.tasks.length;
  // a wrong mark is refused in that state too, before anything is taken
  const bad = await post(w, ch, "edit", await sealFor(w, ch, "edit", HIDE), { light: 2 });
  assert.deepEqual([bad.status, bad.data.code], [400, "bad_task_kind"]);
  assert.equal(w.modal.tasks.length, n0, "nothing sent");
  const r = await post(w, ch, "edit", await sealFor(w, ch, "edit", HIDE), { light: 1 });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  assert.equal(w.modal.tasks.length, n0 + 1, "sent");
  assert.equal("light" in w.modal.tasks.at(-1), false, "without the mark: the GPU class, which holds a whole project");
});

test("page rule: a marked hide goes with light 1 and is counted as one of the day's free changes; a wrong mark takes nothing", async () => {
  const w = await makeWorld({ env: ON });
  const ch = await startedProject(w, { files: pics(3) });
  await runLastTask(w);
  w.advance(5);
  const plain = await post(w, ch, "edit", await sealFor(w, ch, "edit", HIDE));
  assert.equal(plain.status, 200, JSON.stringify(plain.data));
  const t0 = w.modal.tasks.at(-1);
  assert.equal("light" in t0, false, "an unmarked edit goes without the mark");
  await runLastTask(w);
  w.advance(5);
  const n0 = w.modal.tasks.length;
  const count = (name) => (w.r2.json(`u/${USER}/${name}.json`) || { n: 0 }).n, tasks0 = count("tasks");
  // wrong marks: refused before the envelope is taken, nothing sent, no task of the day
  const env = await sealFor(w, ch, "edit", { page: "002", page_action: "show" });
  for (const clear of [{ light: 2 }, { light: "1" }, { light: true }, { light: 1, extra: { n: 1, credits: 2 } }]) {
    const r = await post(w, ch, "edit", env, clear);
    assert.deepEqual([r.status, r.data.code], [400, "bad_task_kind"], JSON.stringify(clear));
  }
  const rr = await post(w, ch, "redo", await sealFor(w, ch, "redo", { page: "002", what: "translate" }), { light: 1 });
  assert.deepEqual([rr.status, rr.data.code], [400, "bad_task_kind"], "a marked redo");
  const rc = await post(w, ch, "continue", await sealFor(w, ch, "continue", {}), { light: 1 });
  assert.deepEqual([rc.status, rc.data.code], [400, "bad_task_kind"], "a marked continue");
  assert.equal(w.modal.tasks.length, n0, "nothing sent by a refused mark");
  // the same envelope, marked right: taken (it was not used up), one of the day's free changes, none of its tasks
  const ok = await post(w, ch, "edit", env, { light: 1 });
  assert.equal(ok.status, 200, JSON.stringify(ok.data));
  assert.deepEqual([ok.data.tasks_left_today, count("tasks"), count("moves")], [undefined, tasks0, 1], "a free change of the day");
  const t1 = w.modal.tasks.at(-1);
  assert.deepEqual(Object.keys(t1).sort(), [...Object.keys(t0), "light"].sort(), "the same task, the mark beside it");
  assert.equal(t1.light, 1);
  assert.equal(t1.max_pages, t0.max_pages);
  assert.deepEqual(t1.options, t0.options);
  await runLastTask(w);
  assert.equal(w.pipe.runs.at(-1).ok, true, "the job runs it (the stand-in, as the GPU class, takes the mark as a label)");
});

// pricing v2 (as test/pv2_billing.test.mjs): a lettered project of the box rule
const V2 = { BOX_BILLING: "1", PRICE_LIST: "2", FREE_CREDITS_PER_MONTH: "3000" };
const PAGES3 = [{ t: 8, s: 1 }, { t: 5, s: 0 }, { t: 0, s: 2 }];
const job = (w, id) => w.supa.tables.jobs.find((j) => j.id === id);
const held = (w, id) => (job(w, id) ? job(w, id).free_held + job(w, id).paid_held : 0);
const used = (w, id) => (job(w, id) ? job(w, id).free_used + job(w, id).paid_used : 0);
const detail = async (w, ch) => (await w.call("GET", `/api/projects/${ch.id}`)).data;

async function lettered(w) {
  const ch = await newProject(w, { files: pics(PAGES3.length), options: { src: "ja", dst: "ko" } });
  assert.ok(ch.id, JSON.stringify(ch.create && ch.create.data));
  assert.equal((await sendTask(w, ch, "start", { title: "made-up" })).status, 200);
  const gpu = new BoxGpu(w, ch, PAGES3);
  await gpu.run();
  const q = (await detail(w, ch)).box.quote;
  const c = await w.call("POST", `/api/projects/${ch.id}/resume`,
    { body: { envelope: await sealFor(w, ch, "continue", { quote_ok: { n: q.n, a: q.a } }), quote: { n: q.n, a: q.a, credits: q.credits } } });
  assert.equal(c.status, 200, JSON.stringify(c.data));
  await gpu.run();
  assert.equal((await detail(w, ch)).state, "done");
  return { ch, gpu };
}

test("N1, pricing v2: a marked 🙈 of a project that waits for its quote (no page lettered) goes unmarked, to the GPU class", async () => {
  const w = await makeWorld({ env: { ...V2, ...ON } });
  const ch = await newProject(w, { files: pics(PAGES3.length), options: { src: "ja", dst: "ko" } });
  assert.equal((await sendTask(w, ch, "start", { title: "made-up" })).status, 200);
  const gpu = new BoxGpu(w, ch, PAGES3);
  await gpu.run();
  const d = await detail(w, ch);
  assert.ok(d.box.quote && d.state === "awaiting", JSON.stringify(d.state));
  w.advance(5);
  const n0 = w.modal.tasks.length;
  const r = await post(w, ch, "edit", await sealFor(w, ch, "edit", HIDE), { light: 1 });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  assert.equal(w.modal.tasks.length, n0 + 1, "sent");
  assert.equal("light" in w.modal.tasks.at(-1), false, "the job would fetch every page: the GPU class, as before the light run");
});

test("pricing v2: a marked hide / style note holds nothing and goes with bx 2 + light 1; beside a fix or an extra: refused", async () => {
  const w = await makeWorld({ env: { ...V2, ...ON } });
  const { ch, gpu } = await lettered(w);
  const used0 = used(w, ch.id);
  w.advance(5);
  for (const fields of [HIDE, { style_note: "made-up note" }]) {
    const n0 = w.modal.tasks.length;
    const r = await post(w, ch, "edit", await sealFor(w, ch, "edit", fields), { light: 1 });
    assert.equal(r.status, 200, JSON.stringify(r.data));
    assert.equal("held" in r.data, false, "a free edit says nothing is held");
    const t = w.modal.tasks.at(-1);
    assert.equal(w.modal.tasks.length, n0 + 1);
    assert.deepEqual([t.action, t.bx, t.light, "fix" in t, "extra" in t, "quote" in t], ["edit", 2, 1, false, false, false]);
    assert.equal(held(w, ch.id), 0, "no credits held");
    await gpu.run(t, { edit: (pages) => pages });
    assert.equal(used(w, ch.id), used0, "nothing billed");
    w.advance(5);
  }
  // a mark beside a fix / an extra: refused before anything is held or sent
  const n1 = w.modal.tasks.length;
  const fix = { p: 1, b: 2, credits: 40 + 3 + 4 };
  const f = await post(w, ch, "edit", await sealFor(w, ch, "edit", { ...HIDE, fix_ok: { p: 1, b: 2 } }), { light: 1, fix });
  assert.deepEqual([f.status, f.data.code], [400, "bad_task_kind"]);
  const x = await post(w, ch, "edit", await sealFor(w, ch, "edit", { page: "001", units: [{ id: 1, tr: "made-up" }], extra_ok: { n: 1 } }),
    { light: 1, extra: { n: 1, credits: 2 } });
  assert.deepEqual([x.status, x.data.code], [400, "bad_task_kind"]);
  assert.deepEqual([w.modal.tasks.length, held(w, ch.id), used(w, ch.id)], [n1, 0, used0], "nothing sent, held or billed");
});

test("the mark is never read from the envelope's sealed fields and never put there: the clear body only", async () => {
  const w = await makeWorld();
  const ch = await startedProject(w, { files: pics(2) });
  await runLastTask(w);
  w.advance(5);
  // a `light` inside the sealed fields is the job's to refuse (check_fields knows no such field); the Worker cannot see it
  const r = await post(w, ch, "edit", await sealFor(w, ch, "edit", { ...HIDE, light: 1 }));
  assert.equal(r.status, 200);
  assert.equal("light" in w.modal.tasks.at(-1), false);
  assert.ok(USER);
});
