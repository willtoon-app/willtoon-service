// SPDX-License-Identifier: AGPL-3.0-only
// Pricing v2, what is free although a page is lettered for it (src/projects.js boxTask, ownTake). A ↶ / ↷ whose
// saved page is not there: the light class changes nothing and says move_letters; the step sent again goes to the GPU
// class with `letters` 1, because this Worker read that word in the project's own status (the page can't ask for it).
// Every edit carries `own`: how many pages the GPU job may letter on the service's own cost for it. They come out of the
// account's pages of the UTC day (u/<user>/own.json), before it is sent, and what it did not use goes back (the GPU
// job's total per project, status bx.own, tells). No deletion, no race, no midnight, no task taken up late and no price
// beside a step gets past that.
// Every task marked light (hide, show, delete a page, names, style note) is one of the day's free changes, like a ↶ / ↷.
// Made-up projects only.
import "../testlib/webcrypto.mjs";
import { test } from "node:test";
import assert from "node:assert/strict";
import { makeWorld, newProject, sendTask, sealFor, pics, statusWrites, taskMark, USER } from "../testlib/world.mjs";
import { BoxGpu } from "../testlib/box_gpu.mjs";
import { cleanBx } from "../src/box.js";
import { limitsFrom } from "../src/limits.js";
import { readFileSync } from "node:fs";

const V2 = { BOX_BILLING: "1", PRICE_LIST: "2", FREE_CREDITS_PER_MONTH: "3000", LIGHT_RUN: "1" };
const job = (w, id) => w.supa.tables.jobs.find((j) => j.id === id);
const held = (w, id) => (job(w, id) ? job(w, id).free_held + job(w, id).paid_held : 0);
const used = (w, id) => (job(w, id) ? job(w, id).free_used + job(w, id).paid_used : 0);
const detail = async (w, ch) => (await w.call("GET", `/api/projects/${ch.id}`)).data;
const n = (w, name) => (w.r2.json(`u/${USER}/${name}.json`) || { n: 0 }).n;
const rowOf = (w, id) => w.r2.json(`u/${USER}/jobs.json`).find((r) => r.id === id);
const PAGES = [{ t: 2, s: 0 }, { t: 2, s: 0 }];
const UNDO = { page: "001", history: "undo" };

async function lettered(w) {
  const ch = await newProject(w, { files: pics(PAGES.length), options: { src: "ja", dst: "ko" } });
  assert.equal((await sendTask(w, ch, "start", { title: "made-up" })).status, 200);
  const gpu = new BoxGpu(w, ch, PAGES);
  await gpu.run();
  const q = (await detail(w, ch)).box.quote;
  const r = await w.call("POST", `/api/projects/${ch.id}/resume`,
    { body: { envelope: await sealFor(w, ch, "continue", { quote_ok: { n: q.n, a: q.a } }), quote: { n: q.n, a: q.a, credits: q.credits } } });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  await gpu.run();
  assert.equal((await detail(w, ch)).state, "done");
  return { ch, gpu };
}
async function post(w, ch, fields, clear = {}, action = "edit") {
  const envelope = await sealFor(w, ch, action, fields);
  return w.call("POST", `/api/projects/${ch.id}/${action}`, { body: { envelope, ...clear } });
}
/** The end of a task as the GPU job writes it: done, with this error code and this total of pages lettered free. */
async function ends(w, ch, code = "", own = null) {
  const { updated, rev, ...was } = w.r2.json(`ch/${USER}/${ch.id}/status.json`);
  const bx = own === null ? was.bx : { ...was.bx, own };
  w.advance(5);
  await statusWrites(w, ch.id, { ...was, bx, state: "done", note_code: "", error_code: code, rev: (rev || 1) + 1, ...taskMark(w, ch.id) });
  w.advance(5);
}
const last = (w) => w.modal.tasks.at(-1);
const shape = (t) => [t.move, t.light, t.letters, t.own, "fix" in t];

test("a ↶ the light class could not make (move_letters) goes to the GPU class when it is sent again, free, one of the day's moves; the next one is light again", async () => {
  const w = await makeWorld({ env: V2 });
  const { ch } = await lettered(w);
  const [u0, t0] = [used(w, ch.id), n(w, "tasks")];
  assert.equal((await post(w, ch, UNDO, { move: 1 })).status, 200);
  assert.deepEqual(shape(last(w)), [1, 1, undefined, 0, false]);
  await ends(w, ch, "move_letters");
  assert.equal((await post(w, ch, UNDO, { move: 1 })).status, 200);
  assert.deepEqual(shape(last(w)), [1, undefined, 1, 2, false]);
  assert.equal(rowOf(w, ch.id).light_task || 0, 0, "it waits for a card, as the page says then");
  await ends(w, ch);
  assert.equal((await post(w, ch, UNDO, { move: 1 })).status, 200);
  assert.deepEqual(shape(last(w)), [1, 1, undefined, 0, false]);
  assert.deepEqual([n(w, "tasks"), n(w, "moves"), used(w, ch.id), held(w, ch.id)], [t0, 3, u0, 0]);
});

test("the page can't ask for the GPU class: `letters` beside the envelope does nothing, another edit after move_letters is an ordinary one", async () => {
  const w = await makeWorld({ env: V2 });
  const { ch } = await lettered(w);
  assert.equal((await post(w, ch, UNDO, { move: 1, letters: 1 })).status, 200);
  assert.deepEqual(shape(last(w)), [1, 1, undefined, 0, false]);
  await ends(w, ch, "move_letters");
  assert.equal((await post(w, ch, { page: "001", page_action: "hide" }, { light: 1 })).status, 200);
  assert.deepEqual(shape(last(w)), [undefined, 1, undefined, 0, false]);
  await ends(w, ch, "move_letters");
  assert.equal((await post(w, ch, { page: "001", units: [{ id: 1, tr: "x" }] })).status, 200);
  assert.deepEqual(shape(last(w)), [undefined, undefined, undefined, 2, false]);
});

test("switched off (LIGHT_RUN \"0\"): every ↶ goes to the GPU class at once, one of the day's tasks, never with `letters`", async () => {
  const w = await makeWorld({ env: { ...V2, LIGHT_RUN: "0" } });
  const { ch } = await lettered(w);
  const t0 = n(w, "tasks");
  await ends(w, ch, "move_letters");
  assert.equal((await post(w, ch, UNDO, { move: 1 })).status, 200);
  assert.deepEqual([shape(last(w)), n(w, "tasks"), n(w, "moves")], [[1, undefined, undefined, 2, false], t0 + 1, 0]);
});

/** The pages of the day as the account's own file has them: [counted, given to tasks on their way]. */
const own = (w) => { const d = w.r2.json(`u/${USER}/own.json`); return [d.n, Object.values(d.open).reduce((s, e) => s + e.n, 0)]; };
const EDIT = (k) => ({ page: "001", units: [{ id: 1, tr: `made-up ${k}` }] });

test("the pages of the day: each edit is given what its project could letter free, at most what the account has left; what the GPU job lettered is counted once, over all projects, new at midnight UTC", async () => {
  const w = await makeWorld({ env: { ...V2, LIMIT_FREE_OWN_PAGES_PER_DAY: "7" } });
  const { ch: a } = await lettered(w);
  assert.deepEqual(own(w), [0, 0], "the account's file is there from its first start on");
  const { ch: b } = await lettered(w);
  let k = 0;
  const given = async (ch) => { const r = await post(w, ch, EDIT(k++)); assert.equal(r.status, 200, JSON.stringify(r.data)); return last(w).own; };
  assert.equal(await given(a), 2, "its two pages");
  assert.deepEqual(own(w), [0, 2]);
  await ends(w, a, "", 2);
  for (let i = 0; i < 3; i++) { await detail(w, a); await w.call("GET", "/api/projects"); }
  assert.equal(await given(b), 2);
  assert.deepEqual(own(w), [2, 2], "read many times, counted once; a first time like any other");
  await ends(w, b);
  assert.equal(await given(b), 2);
  assert.deepEqual(own(w), [2, 2], "an edit that lettered nothing free gives all back");
  await ends(w, b, "", 1);
  assert.equal(await given(a), 2);
  await ends(w, a, "undo_paused", 4);
  assert.deepEqual([await given(a), own(w)], [2, [5, 2]], "a total is counted from the one before it");
  await ends(w, a, "", 5);
  assert.deepEqual([await given(b), own(w)], [1, [6, 1]], "one page left");
  await ends(w, b, "", 2);
  assert.deepEqual([await given(b), own(w)], [0, [7, 0]], "none: the edit goes all the same, it letters nothing free");
  await ends(w, b, "", 2);
  w.advance(86400);
  assert.deepEqual([await given(a), own(w)], [2, [0, 2]], "a new day");
  assert.equal("own" in (await detail(w, a)), false, "nothing of it is shown");
  assert.deepEqual([held(w, a.id), held(w, b.id)], [0, 0]);
});

test("`own` goes with every edit under pricing v2, a price beside it or not; not with a redo, a continue or on price list 1", async () => {
  const w = await makeWorld({ env: V2 });
  const { ch, gpu } = await lettered(w);
  const u0 = used(w, ch.id), fix = { p: 1, b: 2, credits: 47 };
  assert.equal((await post(w, ch, { ...UNDO, fix_ok: { p: 1, b: 2 } }, { fix })).status, 200);
  assert.deepEqual([shape(last(w)), held(w, ch.id)], [[undefined, undefined, undefined, 2, true], 47]);
  await gpu.run(last(w), { free: true, own: 1, fix: { p: 1, b: 2 } });   // (an older page's ↶ with its price: free, one page lettered)
  await detail(w, ch);
  assert.deepEqual([held(w, ch.id), used(w, ch.id)], [0, u0], "nothing charged");
  assert.equal((await post(w, ch, { ...UNDO, own: 200, fix_ok: { p: 1, b: 2 } }, { fix, own: 200 })).status, 200);
  assert.deepEqual([last(w).own, own(w)], [2, [1, 2]], "and it is counted; no word of the page's own is taken");
  await ends(w, ch);
  assert.equal((await post(w, ch, { page: "001", what: "translate" }, {}, "redo")).status, 200);
  assert.equal("own" in last(w), false);
  const w1 = await makeWorld({ env: { ...V2, PRICE_LIST: "1" } });
  const { ch: c1 } = await lettered(w1);
  assert.equal((await post(w1, c1, UNDO, { move: 1 })).status, 200);
  assert.equal("own" in last(w1), false);
});

test("an edit whose page comes out as the same picture: the price is held as shown, none of it is taken and the page is one of the day's; with none of the day's pages left the price held is the price taken", async () => {
  const w = await makeWorld({ env: { ...V2, LIMIT_FREE_OWN_PAGES_PER_DAY: "3" } });
  const { ch, gpu } = await lettered(w);
  const u0 = used(w, ch.id), fix = { p: 1, b: 2, credits: 47 };
  const size = async (scale) => {
    const before = (await detail(w, ch)).box;
    const r = await post(w, ch, { page: "001", units: [{ id: 1, scale }], fix_ok: { p: 1, b: 2 } }, { fix });
    assert.equal(r.status, 200, JSON.stringify(r.data));
    assert.equal(held(w, ch.id), 47, "held: the price shown, whatever is left of the day's pages");
    return [last(w).own, before.price, "own" in before];
  };
  const price = (await detail(w, ch)).box.price;
  for (let i = 1; i <= 3; i++) {
    assert.deepEqual(await size(1 + i / 10), [Math.min(2, 4 - i), price, false], "the page is told one price and nothing of the day's pages");
    await gpu.run(last(w), { free: true, own: 1 });   // (what the GPU job tells: no fix counted, one page more on the service's cost)
    await detail(w, ch);
    assert.deepEqual([held(w, ch.id), used(w, ch.id), own(w)[0] <= i], [0, u0, true], "nothing charged");
  }
  assert.deepEqual(await size(1.5), [0, price, false], "none left: the same price is shown and held");
  await gpu.run(last(w), { fix: { p: 1, b: 2 } });
  await detail(w, ch);
  assert.deepEqual([held(w, ch.id), used(w, ch.id), own(w)], [0, u0 + 47, [3, 0]], "and it is what is taken");
});

test("a price beside a free step, a hundred times over: never more pages than the day has", async () => {
  const w = await makeWorld({ env: { ...V2, LIMIT_FREE_OWN_PAGES_PER_DAY: "7", LIMIT_FREE_TASKS_PER_DAY: "1000" } });
  const { ch, gpu } = await lettered(w);
  const fix = { p: 0, b: 0, credits: 40 };
  const codes = new Set();
  for (let i = 0; i < 100; i++) {
    const r = await post(w, ch, { ...UNDO, fix_ok: { p: 0, b: 0 } }, { fix });
    assert.equal(r.status, 200, JSON.stringify(r.data));
    await gpu.run(last(w), { free: true, own: 2 });
    codes.add(gpu.codes.error_code);
    await detail(w, ch);
  }
  assert.deepEqual([gpu.own, [...codes]], [6, ["", "undo_paused"]], "three times two pages; one page is not enough for a fourth");
  assert.deepEqual([own(w)[0], held(w, ch.id)], [6, 0]);
});

test("thirty lines changed at once and undone one by one: each is made, under the limits as they ship", async () => {
  const toml = readFileSync(new URL("../wrangler.toml", import.meta.url), "utf8");
  assert.match(toml, /^LIMIT_FREE_OWN_PAGES_PER_DAY = "40"$/m);
  assert.match(toml, /^LIMIT_PAID_OWN_PAGES_PER_DAY = "400"$/m);
  const l = limitsFrom({});
  assert.deepEqual([l.free.ownPagesPerDay, l.paid.ownPagesPerDay], [40, 400]);
  assert.deepEqual([l.free.ownPagesPerDay >= 2 * l.free.pagesPerJob, l.paid.ownPagesPerDay >= l.paid.jobsAtOnce * l.paid.pagesPerJob], [true, true],
    "what runs at once fits in the day");
  const w = await makeWorld({ env: { ...V2, LIMIT_FREE_TASKS_PER_DAY: "1000" } });
  const { ch } = await lettered(w);
  for (let i = 1; i <= 30; i++) {
    assert.equal((await post(w, ch, { page: "001", units: [{ id: i, tr: `as it was ${i}` }], back: 1 })).status, 200);
    assert.ok(last(w).own >= 1, `line ${i}`);
    await ends(w, ch, "", i);
  }
  assert.equal((await post(w, ch, EDIT(31))).status, 200);
  assert.deepEqual(own(w), [30, 2]);
});

const BACK = (i) => ({ page: "001", units: [{ id: i, tr: `as it was ${i}` }], back: 1 });
const OUT = { page: "001", units: [{ id: 9, remove: true }] };

test("\"Undo this change\" and ➖ take none of the day's tasks: the page marks them `free`, each is one of the free changes and one page of the day at least", async () => {
  const w = await makeWorld({ env: V2 });
  const { ch } = await lettered(w);
  const [t0, u0] = [n(w, "tasks"), used(w, ch.id)];
  for (let i = 1; i <= 25; i++) {   // (more than the free plan's 20 tasks)
    const r = await post(w, ch, i % 2 ? BACK(i) : OUT, { free: 1 });
    assert.equal(r.status, 200, `step ${i}: ${JSON.stringify(r.data)}`);
    assert.deepEqual([last(w).free, last(w).own, "light" in last(w), "move" in last(w)], [1, 2, false, false]);
    await ends(w, ch, "", i);
  }
  assert.deepEqual([n(w, "tasks"), n(w, "moves"), used(w, ch.id), held(w, ch.id)], [t0, 25, u0, 0]);
  // put back from its saved page (no page lettered) or refused by the GPU job (a mark on another edit): a card was started,
  // so one page is counted all the same
  assert.equal((await post(w, ch, BACK(1), { free: 1 })).status, 200);
  await ends(w, ch, "", 25);
  assert.equal((await post(w, ch, EDIT(1), { free: 1 })).status, 200);
  await ends(w, ch, "bad_task", 25);
  assert.equal((await post(w, ch, EDIT(2))).status, 200);
  assert.deepEqual([own(w), n(w, "tasks"), n(w, "moves"), "free" in last(w)], [[27, 2], t0 + 1, 27, false], "an edit without the mark is one of the day's tasks");
});

test("with none of the day's pages left a step marked `free` is refused before anything is sent: nothing counted, no card; one that is not sent counts nothing", async () => {
  const w = await makeWorld({ env: { ...V2, LIMIT_FREE_OWN_PAGES_PER_DAY: "1" } });
  const { ch } = await lettered(w);
  const t0 = n(w, "tasks");
  w.modal.fail = true;
  assert.equal((await post(w, ch, BACK(1), { free: 1 })).status, 502);
  w.modal.fail = false;
  assert.deepEqual([n(w, "tasks"), n(w, "moves"), own(w)], [t0, 0, [0, 0]], "not sent");
  assert.equal((await post(w, ch, BACK(1), { free: 1 })).status, 200);
  assert.deepEqual([last(w).free, last(w).own, n(w, "tasks"), n(w, "moves")], [1, 1, t0, 1]);
  await ends(w, ch, "", 1);
  const [sent, u0, o0, row] = [w.modal.tasks.length, used(w, ch.id), own(w), JSON.stringify(w.r2.json(`u/${USER}/jobs.json`).find((x) => x.id === ch.id).state)];
  for (const step of [BACK(2), OUT, BACK(2)]) {
    const r = await post(w, ch, step, { free: 1 });
    assert.deepEqual([r.status, r.data.code], [409, "undo_paused"], JSON.stringify(r.data));
  }
  assert.deepEqual([w.modal.tasks.length, n(w, "tasks"), n(w, "moves"), own(w), used(w, ch.id), held(w, ch.id)], [sent, t0, 1, o0, u0, 0], "no card, no count, no price");
  assert.equal(JSON.stringify(w.r2.json(`u/${USER}/jobs.json`).find((x) => x.id === ch.id).state), row, "the project rests as before");
  assert.equal((await post(w, ch, EDIT(3))).status, 200, "and the next edit goes on");
});

test("➖ on more pages than the day has left is refused before it is sent, on as many as are left it goes; the job gets the mark as 1", async () => {
  const w = await makeWorld({ env: { ...V2, LIMIT_FREE_OWN_PAGES_PER_DAY: "3" } });
  const { ch } = await lettered(w);
  const MANY = { what: "edit", edits: ["001", "002"].map((page) => ({ page, units: [{ id: 9, remove: true }] })) };
  const t0 = n(w, "tasks");
  assert.equal((await post(w, ch, MANY, { free: 2 })).status, 200);
  assert.deepEqual([last(w).free, last(w).own], [1, 2]);
  await ends(w, ch, "", 2);
  const [sent, o0] = [w.modal.tasks.length, own(w)];
  const r = await post(w, ch, MANY, { free: 2 });
  assert.deepEqual([r.status, r.data.code, w.modal.tasks.length, n(w, "tasks"), n(w, "moves"), own(w)], [409, "undo_paused", sent, t0, 1, o0], JSON.stringify(r.data));
  assert.equal((await post(w, ch, OUT, { free: 1 })).status, 200, "one page is left for a step on one page");
  assert.deepEqual([last(w).own, n(w, "moves")], [1, 2]);
});

test("the mark `free` beside anything that holds or asks something, beside another mark, on another route or with another value: 400, nothing taken; on price list 1 it is dropped", async () => {
  const w = await makeWorld({ env: V2 });
  const { ch } = await lettered(w);
  const [t0, k] = [n(w, "tasks"), w.modal.tasks.length];
  const bad = [{ free: 0 }, { free: true }, { free: "1" }, { free: 1.5 }, { free: -1 }, { free: 5001 }, { free: 1, move: 1 }, { free: 1, light: 1 }, { free: 1, fix: { p: 1, b: 2, credits: 47 } },
    { free: 1, extra: { n: 1, credits: 2 } }, { free: 1, next: { credits: 0, up_to: null } }];
  for (const clear of bad) {
    const r = await post(w, ch, BACK(1), clear);
    assert.deepEqual([r.status, r.data.code], [400, clear.next ? "bad_next" : "bad_task_kind"], JSON.stringify(clear));
  }
  const r = await post(w, ch, { page: "001", what: "translate" }, { free: 1 }, "redo");
  assert.deepEqual([r.status, r.data.code], [400, "bad_task_kind"], "a redo");
  assert.deepEqual([n(w, "tasks"), n(w, "moves"), own(w), w.modal.tasks.length], [t0, 0, [0, 0], k]);
  const w1 = await makeWorld({ env: { ...V2, PRICE_LIST: "1" } });
  const { ch: c1 } = await lettered(w1);
  const t1 = n(w1, "tasks");
  assert.equal((await post(w1, c1, BACK(1), { free: 1 })).status, 200);
  assert.deepEqual(["free" in last(w1), n(w1, "tasks"), n(w1, "moves")], [false, t1 + 1, 0]);
});

test("two projects at the same moment share what is left: together never more than the day has", async () => {
  for (const [max, want] of [["3", [1, 2]], ["2", [0, 2]], ["4", [2, 2]]]) {
    const w = await makeWorld({ env: { ...V2, LIMIT_FREE_OWN_PAGES_PER_DAY: max, LIMIT_FREE_JOBS_AT_ONCE: "2" } });
    const { ch: a } = await lettered(w);
    const { ch: b } = await lettered(w);
    const m = w.modal.tasks.length;
    const rs = await Promise.all([a, b].map((ch, i) => post(w, ch, EDIT(i))));
    assert.deepEqual(rs.map((r) => r.status), [200, 200], JSON.stringify(rs.map((r) => r.data)));
    assert.deepEqual(w.modal.tasks.slice(m).map((t) => t.own).sort(), want);
    // (one of them ended, the other still at work: what that one was given stays given)
    const ta = w.modal.tasks.slice(m).find((t) => t.job === a.id).own;
    await ends(w, a, "", ta);
    assert.equal((await post(w, a, EDIT(9))).status, 200);
    assert.equal(last(w).own, 0 + Math.min(2, Number(max) - want[0] - want[1]));
    assert.deepEqual(own(w), [ta, want[0] + want[1] - ta + last(w).own]);
  }
});

test("a project's deletion takes nothing out of the day's count, whatever its last edit did", async () => {
  const w = await makeWorld({ env: { ...V2, LIMIT_FREE_OWN_PAGES_PER_DAY: "5" } });
  const { ch: a } = await lettered(w);
  const { ch: b } = await lettered(w);
  const { ch: c } = await lettered(w);
  assert.equal((await post(w, a, EDIT(1))).status, 200);
  await ends(w, a, "", 2);
  assert.equal((await w.call("POST", `/api/projects/${a.id}/delete`)).status, 200);
  assert.deepEqual(own(w), [2, 0], "what its last edit lettered is counted before it goes");
  assert.equal((await post(w, b, EDIT(2))).status, 200);
  await ends(w, b, "", 1);
  assert.equal((await post(w, b, EDIT(3))).status, 200);
  await ends(w, b, "", 1);
  assert.equal((await w.call("POST", `/api/projects/${b.id}/delete`)).status, 200);
  assert.deepEqual(own(w), [3, 0], "... and no more than it lettered");
  assert.equal((await post(w, c, EDIT(4))).status, 200);
  assert.equal(last(w).own, 2);
  await ends(w, c, "", 0);
  // its status is lost before the Worker saw the edit's end: all it was given counts
  await w.r2.delete(`ch/${USER}/${c.id}/status.json`);
  w.advance(3600);
  assert.equal((await w.call("POST", `/api/projects/${c.id}/delete`)).status, 200);
  assert.deepEqual(own(w), [5, 0]);
  const { ch: d } = await lettered(w);
  assert.equal((await post(w, d, EDIT(5))).status, 200);
  assert.equal(last(w).own, 0, "a new project starts with what the account has left");
});

test("an edit that is not sent, or that nobody takes up, gives its pages back; one whose end says no total keeps them all", async () => {
  const w = await makeWorld({ env: { ...V2, LIMIT_FREE_OWN_PAGES_PER_DAY: "5" } });
  const { ch } = await lettered(w);
  w.modal.fail = true;
  assert.notEqual((await post(w, ch, EDIT(1))).status, 200);
  assert.deepEqual(own(w), [0, 0], "the GPU job's address refused it");
  w.modal.fail = false;
  const fix = { p: 1, b: 2, credits: 47 };
  assert.equal((await post(w, ch, EDIT(2))).status, 200);
  assert.deepEqual([last(w).own, own(w)], [2, [0, 2]]);
  w.advance(86400 / 4);   // (never taken up: no write of the GPU job after it was sent)
  assert.equal((await post(w, ch, EDIT(3))).status, 200);
  assert.deepEqual([last(w).own, own(w)], [2, [0, 2]]);
  const { updated, rev, ...was } = w.r2.json(`ch/${USER}/${ch.id}/status.json`);
  const { own: _none, ...bx } = was.bx;
  w.advance(5);
  await statusWrites(w, ch.id, { ...was, bx, state: "done", rev: rev + 1, ...taskMark(w, ch.id) });
  w.advance(5);
  assert.equal((await post(w, ch, EDIT(4))).status, 200);
  assert.deepEqual([last(w).own, own(w)], [2, [2, 2]], "no total in the status: all it was given counts");
  await ends(w, ch, "", 0);
  assert.equal((await post(w, ch, { ...EDIT(5), fix_ok: { p: 1, b: 2 } }, { fix })).status, 200, "a price beside it");
  assert.deepEqual([last(w).own, own(w)], [2, [2, 2]]);
});

test("a task taken up after its time letters nothing on the service's cost: its pages were given to the next edit", async () => {
  const w = await makeWorld({ env: { ...V2, LIMIT_FREE_OWN_PAGES_PER_DAY: "2" } });
  const { ch, gpu } = await lettered(w);
  const late = [], ends0 = w.now / 1000;
  for (let i = 0; i < 3; i++) {   // (each time no container takes the task up; the next edit is given the same two pages)
    assert.equal((await post(w, ch, EDIT(i))).status, 200);
    assert.deepEqual([last(w).own, own(w)], [2, [0, 2]]);
    late.push(last(w));
    w.advance(35 * 60);
  }
  const at = rowOf(w, ch.id).task_at;
  assert.equal(late[2].own_by, Math.floor(at) + 30 * 60, "its time travels with it, and ends before the Worker calls it never taken up");
  assert.ok(late[0].own_by > ends0 && late[0].own_by < late[2].own_by);
  for (const t of late) {
    await gpu.run(t, { free: true, own: 2 });
    assert.deepEqual([gpu.codes.error_code, gpu.own, held(w, ch.id)], ["undo_paused", 0, 0], "refused, nothing lettered or charged");
  }
  assert.equal((await post(w, ch, EDIT(4))).status, 200);
  await gpu.run(last(w), { free: true, own: 2 });
  assert.deepEqual([gpu.codes.error_code, gpu.own], ["", 2], "one taken up in time is lettered");
  assert.equal((await post(w, ch, UNDO, { move: 1 })).status, 200);
  assert.deepEqual([last(w).light, last(w).own, "own_by" in last(w)], [1, 0, false]);
});

test("pages given before midnight UTC and lettered after it are the new day's; what ended before it is not", async () => {
  const w = await makeWorld({ now: Date.UTC(2026, 10, 24, 22, 0, 0), env: { ...V2, LIMIT_FREE_OWN_PAGES_PER_DAY: "3", LIMIT_FREE_JOBS_AT_ONCE: "2" } });
  const { ch: a } = await lettered(w);
  const { ch: b } = await lettered(w);
  assert.equal((await post(w, b, EDIT(0))).status, 200);
  await ends(w, b, "", 1);
  w.now = Date.UTC(2026, 10, 24, 23, 59, 30);
  assert.equal((await post(w, a, EDIT(1))).status, 200);
  assert.deepEqual([last(w).own, own(w)], [2, [1, 2]]);
  w.advance(60);
  assert.equal((await post(w, b, EDIT(2))).status, 200);
  assert.deepEqual([last(w).own, own(w)], [1, [0, 3]], "a new day, the pages on their way are taken from it");
  await ends(w, a, "", 2);
  await ends(w, b, "", 2);
  assert.equal((await post(w, a, EDIT(3))).status, 200);
  assert.deepEqual([last(w).own, own(w)], [0, [3, 0]], "both lettered after midnight: three pages of the new day");

  // ... ended before midnight, seen after it: no page of the new day; the same when the project was deleted since
  const w1 = await makeWorld({ now: Date.UTC(2026, 10, 24, 23, 0, 0), env: { ...V2, LIMIT_FREE_OWN_PAGES_PER_DAY: "3", LIMIT_FREE_JOBS_AT_ONCE: "2" } });
  const [{ ch: c }, { ch: d }, { ch: e }] = [await lettered(w1), await lettered(w1), await lettered(w1)];
  assert.equal((await post(w1, c, EDIT(1))).status, 200);
  await ends(w1, c, "", 2);
  w1.now = Date.UTC(2026, 10, 24, 23, 59, 50);
  assert.equal((await post(w1, d, EDIT(2))).status, 200);
  assert.deepEqual([last(w1).own, own(w1)], [1, [2, 1]]);
  w1.advance(60);
  await ends(w1, d, "", 1);
  assert.equal((await w1.call("POST", `/api/projects/${d.id}/delete`)).status, 200);
  assert.equal((await post(w1, e, EDIT(3))).status, 200);
  assert.deepEqual([last(w1).own, own(w1)], [2, [1, 2]], "the deleted project's page was lettered after midnight: it counts");
  // ... and a free step, a ▶ or a redo of the project after midnight, which write its status anew, move none of them over
  for (const next of ["hide", "move", "redo"]) {
    const w3 = await makeWorld({ now: Date.UTC(2026, 10, 24, 23, 0, 0), env: { ...V2, LIMIT_FREE_OWN_PAGES_PER_DAY: "3" } });
    const { ch: h } = await lettered(w3);
    assert.equal((await post(w3, h, EDIT(1))).status, 200);
    await ends(w3, h, "", 2);
    w3.now = Date.UTC(2026, 10, 25, 0, 10, 0);
    if (next === "hide") assert.equal((await post(w3, h, { page: "001", page_action: "hide" }, { light: 1 })).status, 200);
    else if (next === "move") assert.equal((await post(w3, h, UNDO, { move: 1 })).status, 200);
    else assert.equal((await post(w3, h, { page: "001", what: "read", fix_ok: { p: 1, b: 2 } }, { fix: { p: 1, b: 2, credits: 47 } }, "redo")).status, 200);
    assert.equal(last(w3).own, next === "redo" ? undefined : 0);
    await ends(w3, h, "", 2);
    assert.equal((await post(w3, h, EDIT(2))).status, 200);
    assert.deepEqual([last(w3).own, own(w3)], [2, [0, 2]], `${next}: the two pages are yesterday's`);
  }
  // ... and one whose status is gone counts for the new day only if its task can have run into it
  // (at most 4 hours: deploy/modal_app.py TIMEOUT, after the 35 minutes it may wait)
  for (const [hours, want] of [[5, [0, 2]], [4, [2, 1]], [1, [2, 1]]]) {
    const w2 = await makeWorld({ now: Date.UTC(2026, 10, 24, 24 - hours, 0, 0), env: { ...V2, LIMIT_FREE_OWN_PAGES_PER_DAY: "3" } });
    const { ch: f } = await lettered(w2);
    const { ch: g } = await lettered(w2);
    assert.equal((await post(w2, f, EDIT(1))).status, 200);
    await w2.r2.delete(`ch/${USER}/${f.id}/status.json`);
    w2.now = Date.UTC(2026, 10, 25, 3, 0, 0);
    assert.equal((await post(w2, g, EDIT(2))).status, 200);
    assert.deepEqual([last(w2).own, own(w2)], [want[1], want], `sent ${hours} h before midnight`);
  }
});

test("the account's file is made only when there is none: of two first edits at once neither writes over the other's pages", async () => {
  const w = await makeWorld({ env: { ...V2, LIMIT_FREE_OWN_PAGES_PER_DAY: "3", LIMIT_FREE_JOBS_AT_ONCE: "2" } });
  const { ch: a } = await lettered(w);
  const { ch: b } = await lettered(w);
  const key = `u/${USER}/own.json`;
  await w.r2.delete(key);   // (an account older than this count, or its first write failed)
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
    const empty = !Object.keys(JSON.parse(v).open).length;
    if (empty && ++made === 2) await first;   // the second one's new file arrives after the first edit has its pages
    const r = await put(k, v, o);
    if (!empty && r) taken();
    return r;
  };
  const m = w.modal.tasks.length;
  const rs = await Promise.all([a, b].map((ch, i) => post(w, ch, EDIT(i))));
  assert.deepEqual([rs.map((r) => r.status), made], [[200, 200], 2], JSON.stringify(rs.map((r) => r.data)));
  assert.deepEqual(w.modal.tasks.slice(m).map((t) => t.own).sort(), [1, 2], "together what the day has");
  assert.deepEqual([own(w), Object.keys(w.r2.json(key).open).sort()], [[0, 3], [a.id, b.id].sort()]);
});

test("another project's status that cannot be read stops no edit: its last edit counts for all it was given", async () => {
  const w = await makeWorld({ env: { ...V2, LIMIT_FREE_OWN_PAGES_PER_DAY: "5" } });
  const { ch: a } = await lettered(w);
  const { ch: b } = await lettered(w);
  assert.equal((await post(w, a, EDIT(1))).status, 200);
  await ends(w, a, "", 1);
  const real = console.error;
  console.error = () => {};
  try {
    await w.r2.put(`ch/${USER}/${a.id}/status.json`, '{"state":"do');
    w.advance(86400 / 4);
    assert.equal((await post(w, b, EDIT(2))).status, 200);
  } finally { console.error = real; }
  assert.deepEqual([last(w).own, own(w)], [2, [2, 2]]);
});

test("a step sent again for its lettering with none of the day's pages left: refused before a card starts, nothing taken, held or changed", async () => {
  const w = await makeWorld({ env: { ...V2, LIMIT_FREE_OWN_PAGES_PER_DAY: "2" } });
  const { ch } = await lettered(w);
  assert.equal((await post(w, ch, EDIT(1))).status, 200);
  await ends(w, ch, "", 2);
  assert.equal((await post(w, ch, UNDO, { move: 1 })).status, 200);
  await ends(w, ch, "move_letters");
  const state = () => [n(w, "tasks"), n(w, "moves"), used(w, ch.id), held(w, ch.id), w.modal.tasks.length, w.r2.json(`ch/${USER}/${ch.id}/status.json`).rev];
  const s0 = state();
  const r = await post(w, ch, UNDO, { move: 1 });
  assert.deepEqual([r.status, r.data.code, state(), own(w)[0] + own(w)[1]], [409, "undo_paused", s0, 2]);
  assert.equal(rowOf(w, ch.id).ao, undefined);
  assert.notEqual((await detail(w, ch)).state, "queued", "the project is not at work");
  w.advance(86400);
  assert.equal((await post(w, ch, UNDO, { move: 1 })).status, 200);
  assert.deepEqual([shape(last(w)), own(w)], [[1, undefined, 1, 2, false], [0, 2]], "it goes again the next day");
  await ends(w, ch);
  assert.equal((await post(w, ch, EDIT(2))).status, 200);
  assert.deepEqual([last(w).own, own(w)], [1, [1, 1]], "a card was started for it: one page at least, also when it lettered none");
});

test("a task marked light is one of the day's free changes, not of its tasks; used up: 429 with moves 1", async () => {
  const w = await makeWorld({ env: { ...V2, LIMIT_FREE_MOVES_PER_DAY: "2" } });
  const { ch } = await lettered(w);
  const t0 = n(w, "tasks");
  for (const [fields, clear] of [[{ page: "001", page_action: "hide" }, { light: 1 }], [UNDO, { move: 1 }]]) {
    const r = await post(w, ch, fields, clear);
    assert.equal(r.status, 200, JSON.stringify(r.data));
    await ends(w, ch);
  }
  const r = await post(w, ch, { page: "001", page_action: "show" }, { light: 1 });
  assert.deepEqual([r.status, r.data.code, r.data.moves, n(w, "tasks"), n(w, "moves")], [429, "too_many_tasks", 1, t0, 2]);
});

/** A project whose pages are read and that waits for the yes to its price. */
async function waiting(w) {
  const ch = await newProject(w, { files: pics(PAGES.length), options: { src: "ja", dst: "ko" } });
  assert.equal((await sendTask(w, ch, "start", { title: "made-up" })).status, 200);
  const gpu = new BoxGpu(w, ch, PAGES);
  await gpu.run();
  const d = await detail(w, ch);
  assert.ok(d.state === "awaiting" && d.box.quote, JSON.stringify([d.state, d.box]));
  w.advance(5);
  return { ch, gpu };
}
/** The end of a page action, a style note or a names list of a waiting project: it waits as before. */
async function restsAgain(w, ch, was) {
  w.advance(5);
  await statusWrites(w, ch.id, { ...was, rev: (w.r2.json(`ch/${USER}/${ch.id}/status.json`).rev || 1) + 1, updated: w.now / 1000, ...taskMark(w, ch.id) });
  w.advance(5);
}
const FREE = [["hide a page", { page: "001", page_action: "hide" }], ["show it", { page: "001", page_action: "show" }],
  ["the style note", { style_note: "made-up note" }], ["the names alone", { edits: [], what: "names", names: { set: { "マドアップ": "Madeup" } } }],
  ["delete a page", { page: "002", page_action: "delete", confirm: true }]];

test("while the project waits for the yes to its price: hide, show, delete a page, the style note and the names take none of the day's tasks, start no card and hold nothing", async () => {
  const w = await makeWorld({ env: V2 });
  const { ch, gpu } = await waiting(w);
  const was = w.r2.json(`ch/${USER}/${ch.id}/status.json`);
  const [t0, u0, h0] = [n(w, "tasks"), used(w, ch.id), held(w, ch.id)];
  for (const [i, [what, fields]] of FREE.entries()) {
    const r = await post(w, ch, fields, { light: 1 });
    assert.equal(r.status, 200, what + JSON.stringify(r.data));
    const t = last(w);
    assert.deepEqual([t.light, t.own, "quote" in t, "fix" in t, "extra" in t], [1, 0, false, false, false], what + ": the processor-only class, nothing of a price in it");
    assert.deepEqual([n(w, "tasks"), n(w, "moves")], [t0, i + 1], what + ": one of the day's free changes, none of its tasks");
    assert.deepEqual([used(w, ch.id), held(w, ch.id)], [u0, h0], what + ": no credits");
    await restsAgain(w, ch, was);
  }
  // the yes to the price after all of them: a task of the day, at the price shown
  const q = (await detail(w, ch)).box.quote;
  const r = await w.call("POST", `/api/projects/${ch.id}/resume`,
    { body: { envelope: await sealFor(w, ch, "continue", { quote_ok: { n: q.n, a: q.a } }), quote: { n: q.n, a: q.a, credits: q.credits } } });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  assert.deepEqual([n(w, "tasks"), n(w, "moves"), held(w, ch.id) - h0], [t0 + 1, FREE.length, q.credits]);
  assert.ok(gpu);
});

test("... also with all of the day's tasks used up; their own daily number holds, and says so (moves 1)", async () => {
  const w = await makeWorld({ env: { ...V2, LIMIT_FREE_TASKS_PER_DAY: "1", LIMIT_FREE_MOVES_PER_DAY: "2" } });
  const { ch } = await waiting(w);   // (its start was the day's one task)
  const was = w.r2.json(`ch/${USER}/${ch.id}/status.json`);
  for (const fields of [FREE[0][1], FREE[1][1]]) {
    const r = await post(w, ch, fields, { light: 1 });
    assert.equal(r.status, 200, JSON.stringify(r.data));
    await restsAgain(w, ch, was);
  }
  const sent = w.modal.tasks.length;
  const r = await post(w, ch, FREE[0][1], { light: 1 });
  assert.deepEqual([r.status, r.data.code, r.data.moves, r.data.max, w.modal.tasks.length], [429, "too_many_tasks", 1, 2, sent]);
  const q = await post(w, ch, FREE[0][1]);   // (without its mark: a task of the day, and there is none left)
  assert.deepEqual([q.status, q.data.code, "moves" in q.data, w.modal.tasks.length], [429, "too_many_tasks", false, sent]);
});

test("... and with the light run switched off they go to the GPU class as tasks of the day: a card is never started outside the day's tasks", async () => {
  const w = await makeWorld({ env: { ...V2, LIGHT_RUN: "0" } });
  const { ch } = await waiting(w);
  const t0 = n(w, "tasks");
  assert.equal((await post(w, ch, FREE[0][1], { light: 1 })).status, 200);
  assert.deepEqual(["light" in last(w), n(w, "tasks"), n(w, "moves")], [false, t0 + 1, 0]);
});

test("cleanBx: own is a whole number, 0 too (left out = not told), and no part of what is charged", () => {
  const bx = { v: 1, rd: { app: 1 }, ok: { app: 2 }, n: { app: 2 } };
  for (const own of [0, 3]) assert.equal(cleanBx({ ...bx, own }, 1).own, own);
  for (const own of [-1, "3", 1.5, null, undefined]) assert.equal("own" in cleanBx({ ...bx, own }, 1), false, String(own));
});
