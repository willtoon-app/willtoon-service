// SPDX-License-Identifier: AGPL-3.0-only
// The daily cap on GPU tasks: every task sent to the GPU job (start, ▶ Continue, edit, redo) runs the GPU that serves
// every user in turn, whether it holds pages or not and whether it letters a page or fails at once. Per account and UTC
// day (u/<user>/tasks.json), refused above the plan's cap with 429 too_many_tasks; a key reset, a project's deletion or
// a new project does not reset it; a task that was not sent is not counted; a ▶ Continue on a project that ended with
// every page lettered is refused before anything is taken. Made-up projects only.
import "../testlib/webcrypto.mjs";
import { test } from "node:test";
import assert from "node:assert/strict";
import { makeWorld, newProject, startedProject, sendTask, statusWrites, runLastTask, withCode, pics, WT, USER } from "../testlib/world.mjs";
import { limitsFrom, publicLimits } from "../src/limits.js";

const REDO = { page: "001", what: "read" };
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
/** A started 1-page project, lettered by the fake pipeline and read once (done): one task of the day. */
async function doneProject(w, o = {}) {
  const ch = await startedProject(w, { files: pics(1), ...o });
  await runLastTask(w);
  assert.equal((await w.call("GET", `/api/projects/${ch.id}`, { user: ch.user })).data.state, "done");
  return ch;
}
/** One redo of the project, a few seconds later; run by the fake pipeline when it was sent. */
async function redo(w, ch) {
  w.advance(5);
  const r = await sendTask(w, ch, "redo", REDO);
  if (r.status === 200) await runLastTask(w);
  return r;
}
const used = async (w) => (await w.call("GET", "/api/account")).data.tasks_used;
const toMidnight = (w) => Math.ceil((Date.UTC(2026, 10, 25) - w.now) / 1000);
const stored = (w) => w.r2.json(`u/${USER}/tasks.json`);
const ARCH = [{ name: "c.cbz", bytes: new TextEncoder().encode("made-up archive"), kind: "archive" }];
const jobRow = (w, id) => w.supa.tables.jobs.find((j) => j.id === id);
const heldNow = (w) => w.supa.tables.jobs.filter((j) => j.status === "held").length;
const freeLeft = async (w) => (await w.call("GET", "/api/account")).data.free_left;

test("the caps: 20 tasks a day on the free plan by default (pricing v2), 1000 on the paid one; both in the limits answers", async () => {
  const L = limitsFrom({});
  assert.deepEqual([L.free.tasksPerDay, L.paid.tasksPerDay], [20, 1000]);
  assert.equal(L.freeCreditsPerMonth, 300, "300 free credits a month by default (pricing v2)");
  // (the test world keeps the free plan before pricing v2, 100 tasks a day: testlib/world.mjs)
  assert.deepEqual(publicLimits(L, "paid").tasks_per_day, 1000);
  const w = await makeWorld();
  const info = (await w.call("GET", "/api/info", { token: null })).data.limits;
  assert.deepEqual([info.tasks_per_day, info.free.tasks_per_day, info.paid.tasks_per_day], [100, 100, 1000]);
  const a = (await w.call("GET", "/api/account")).data;
  assert.deepEqual([a.tasks_used, a.limits.tasks_per_day], [0, 100]);
});

test("every kind of task counts: start, ▶ Continue, redo, edit", async () => {
  const w = await makeWorld();
  const ch = await startedProject(w, { files: pics(3) });
  assert.equal(await used(w), 1);                                    // the start
  w.advance(60);
  await statusWrites(w, ch.id, { state: "failed", n_pages: 3, n_done: 1, error_code: "fault" });
  w.advance(5);
  assert.equal((await sendTask(w, ch, "continue")).status, 200);     // holds the two pages left, and counts
  assert.equal(await used(w), 2);
  await runLastTask(w);
  assert.equal((await w.call("GET", `/api/projects/${ch.id}`)).data.state, "done");
  assert.equal((await redo(w, ch)).status, 200);
  assert.equal(await used(w), 3);
  w.advance(5);
  assert.equal((await sendTask(w, ch, "edit", { page: "001", units: [] })).status, 200);
  assert.equal(await used(w), 4);
  assert.deepEqual(stored(w), { v: 1, day: "2026-11-24", n: 4 });   // what is stored: a day and a number, nothing else
});

test("cap reached: 429 too_many_tasks {max, used, retry_after}, nothing sent, one log line; the next UTC day it is allowed again", async () => {
  const w = await makeWorld({ env: { LIMIT_FREE_TASKS_PER_DAY: "4" } });
  const ch = await doneProject(w);
  for (let i = 0; i < 2; i++) assert.equal((await redo(w, ch)).status, 200);
  w.advance(5);
  const e = await sendTask(w, ch, "edit", { page: "001", units: [] });
  assert.equal(e.status, 200, JSON.stringify(e.data));
  await runLastTask(w);
  assert.equal(await used(w), 4);
  const n = w.modal.tasks.length;
  const { out: r, logs } = await quiet(() => redo(w, ch));
  assert.deepEqual([r.status, r.data.code, r.data.max, r.data.used, r.data.retry_after], [429, "too_many_tasks", 4, 4, toMidnight(w)]);
  assert.match(r.data.error, /midnight UTC/);
  assert.equal(w.modal.tasks.length, n);
  assert.deepEqual(logs, [`task refused too_many_tasks ${USER} redo used 4 max 4`]);
  assert.deepEqual(stored(w), { v: 1, day: "2026-11-24", n: 4 });
  const a = (await w.call("GET", "/api/account")).data;
  assert.deepEqual([a.tasks_used, a.limits.tasks_per_day], [4, 4]);

  // one second after midnight UTC: a new day, a new count
  w.now = Date.UTC(2026, 10, 25, 0, 0, 1);
  assert.equal(await used(w), 0);
  assert.equal((await redo(w, ch)).status, 200);
  assert.equal(await used(w), 1);
  assert.deepEqual(stored(w), { v: 1, day: "2026-11-25", n: 1 });
});

test("no route resets the count: a project's deletion, a new project, a new account key, the key box", async () => {
  const w = await makeWorld({ env: { LIMIT_FREE_TASKS_PER_DAY: "3" } });
  const ch = await doneProject(w);
  for (let i = 0; i < 2; i++) assert.equal((await redo(w, ch)).status, 200);
  assert.equal((await w.call("POST", `/api/projects/${ch.id}/delete`)).status, 200);
  // a new project can be added, but its start is a task
  const refusedStart = async () => {
    const c = await newProject(w, { files: pics(1) });
    assert.ok(c.id, JSON.stringify(c.create.data));
    const n = w.modal.tasks.length;
    const r = (await quiet(() => sendTask(w, c, "start", {}))).out;
    assert.deepEqual([r.status, r.data.code, r.data.used], [429, "too_many_tasks", 3]);
    assert.equal(w.modal.tasks.length, n);
    assert.equal(heldNow(w), 0);                                           // nothing stays held for the refused start
    assert.equal((await w.call("GET", `/api/projects/${c.id}`)).data.state, "queued");   // added, not started
  };
  await refusedStart();
  // a new account key: every project and the key box go, the count stays
  const k = await WT.makeAccountKey();
  await withCode(w);
  w.accounts.set(USER, k);
  assert.equal((await w.call("POST", "/api/key/reset", { body: { id: k.id } })).status, 200);
  assert.equal((await w.call("DELETE", "/api/keybox")).status, 200);
  assert.equal((await w.call("PUT", "/api/settings", { body: { form: { sfx: true } } })).status, 200);
  await refusedStart();
  assert.equal(await used(w), 3);
});

test("a task that was not sent is not counted (redo, start, ▶ Continue)", async () => {
  const w = await makeWorld({ env: { LIMIT_FREE_TASKS_PER_DAY: "3" } });
  // a start the translator service refuses
  const c = await newProject(w, { files: pics(2) });
  w.modal.fail = true;
  const s = (await quiet(() => sendTask(w, c, "start", {}))).out;
  assert.deepEqual([s.status, s.data.code], [502, "translator_refused"]);
  assert.equal(await used(w), 0);
  assert.deepEqual(stored(w), { v: 1, day: "2026-11-24", n: 0 });
  assert.equal(heldNow(w), 0);
  w.modal.fail = false;
  w.advance(5);
  assert.equal((await sendTask(w, c, "start", {})).status, 200);
  assert.equal(await used(w), 1);
  // a ▶ Continue that is refused
  w.advance(60);
  await statusWrites(w, c.id, { state: "failed", error_code: "fault", n_pages: 2, n_done: 1 });
  w.advance(5);
  w.modal.fail = true;
  const f = (await quiet(() => sendTask(w, c, "continue"))).out;
  assert.deepEqual([f.status, f.data.code], [502, "translator_refused"]);
  assert.equal(await used(w), 1);
  w.modal.fail = false;
  w.advance(5);
  assert.equal((await sendTask(w, c, "continue")).status, 200);
  assert.equal(await used(w), 2);
  await runLastTask(w);
  assert.equal((await w.call("GET", `/api/projects/${c.id}`)).data.state, "done");
  // a redo that is refused
  w.modal.fail = true;
  const r = (await quiet(() => redo(w, c))).out;
  assert.deepEqual([r.status, r.data.code], [502, "translator_refused"]);
  assert.equal(await used(w), 2);
  w.modal.fail = false;
  assert.equal((await redo(w, c)).status, 200);
  assert.equal((await quiet(() => redo(w, c))).out.data.code, "too_many_tasks");
});

test("the paid plan's cap is the higher one (a paid profile, or credits held)", async () => {
  const env = { LIMIT_FREE_TASKS_PER_DAY: "2", LIMIT_PAID_TASKS_PER_DAY: "4" };
  const w = await makeWorld({ env });
  w.supa.tables.profiles.push({ id: USER, plan: "paid", created_at: new Date(w.now).toISOString() });
  const ch = await doneProject(w);
  for (let i = 0; i < 3; i++) assert.equal((await redo(w, ch)).status, 200, `redo ${i + 1}`);
  const r = (await quiet(() => redo(w, ch))).out;
  assert.deepEqual([r.status, r.data.code, r.data.max, r.data.used], [429, "too_many_tasks", 4, 4]);
  const a = (await w.call("GET", "/api/account")).data;
  assert.deepEqual([a.plan, a.limits.tasks_per_day, a.tasks_used], ["paid", 4, 4]);
  // credits bought make the plan paid as well (ledger.js account)
  const v = await makeWorld({ env });
  v.supa.tables.credits_ledger.push({ id: 1, user_id: USER, delta: 10, reason: "purchase:polar", ref: "polar:made_up_1",
    job_id: null, created_at: new Date(v.now).toISOString() });
  const c = await doneProject(v);
  for (let i = 0; i < 3; i++) assert.equal((await redo(v, c)).status, 200, `redo ${i + 1}`);
});

test("one finished 1-page project, redo in a loop all day: at most the cap reaches the GPU", async () => {
  const cap = 10;
  const w = await makeWorld({ env: { LIMIT_FREE_TASKS_PER_DAY: String(cap) } });
  const ch = await doneProject(w);
  const codes = [];
  await quiet(async () => {
    for (let i = 0; i < 3 * cap; i++) codes.push((await redo(w, ch)).status);
  });
  assert.equal(w.modal.tasks.length, cap);                           // the start and nine redos
  assert.equal(w.modal.tasks.filter((t) => t.action === "redo").length, cap - 1);
  assert.deepEqual(codes.filter((c) => c === 200).length, cap - 1);
  assert.ok(codes.slice(cap - 1).every((c) => c === 429));
});

test("two redos at the same moment for the last task of the day: one is sent, the other refused", async () => {
  // paid plan: 2 projects at once, so only the count stands between them
  const w = await makeWorld({ env: { LIMIT_PAID_TASKS_PER_DAY: "4" } });
  w.supa.tables.profiles.push({ id: USER, plan: "paid", created_at: new Date(w.now).toISOString() });
  const a = await doneProject(w);
  const b = await doneProject(w);
  assert.equal((await redo(w, a)).status, 200);   // 3 of 4 used
  w.advance(5);
  const n = w.modal.tasks.length;
  const both = (await quiet(() => Promise.all([sendTask(w, a, "redo", REDO), sendTask(w, b, "redo", REDO)]))).out;
  assert.deepEqual(both.map((r) => r.status).sort(), [200, 429]);
  assert.equal(both.find((r) => r.status === 429).data.code, "too_many_tasks");
  assert.equal(w.modal.tasks.length, n + 1);
  assert.equal(stored(w).n, 4);
});

// ---------------------------------------------------------------- tasks that letter nothing
test("▶ Continue on a project that ended with every page lettered: refused every time, nothing sent, held or counted", async () => {
  const w = await makeWorld();
  const a = await startedProject(w, { files: pics(3) });   // loose pages: a continue would hold nothing
  await runLastTask(w);
  const b = await newProject(w, { files: ARCH, pages: 3 });   // an archive: a continue would hold the allowance
  assert.equal((await sendTask(w, b, "start", {})).status, 200);
  w.advance(60);
  await statusWrites(w, b.id, { state: "done", n_pages: 3, n_done: 3 });
  for (const ch of [a, b]) assert.equal((await w.call("GET", `/api/projects/${ch.id}`)).data.state, "done");
  const before = { tasks: w.modal.tasks.length, free: await freeLeft(w), used: await used(w) };
  assert.equal(before.used, 2);   // the two starts
  for (const ch of [a, b]) {
    for (let i = 0; i < 12; i++) {
      w.advance(13);   // under the 5 task sends a minute
      const r = await sendTask(w, ch, "continue");
      assert.deepEqual([r.status, r.data.code, r.data.pages, r.data.done], [409, "nothing_to_continue", 3, 3], `continue ${i + 1}`);
    }
  }
  assert.equal(w.modal.tasks.length, before.tasks);
  assert.equal(heldNow(w), 0);
  assert.equal(await used(w), before.used);
  assert.equal(await freeLeft(w), before.free);
  // the envelope was not taken either: the project's later tasks are not touched by the refused ones
  assert.equal((await redo(w, a)).status, 200);
});

test("a project whose start failed in the GPU job: each ▶ Continue holds pages, letters nothing, gives them back — and is counted", async () => {
  const cap = 3;
  const w = await makeWorld({ env: { LIMIT_FREE_TASKS_PER_DAY: String(cap) } });
  const ch = await startedProject(w, { files: pics(3) });   // task 1 of the day
  const free0 = await freeLeft(w);
  const fails = async () => {   // the GPU job ends at once: no page lettered; the read gives every held page back
    w.advance(60);
    await statusWrites(w, ch.id, { state: "failed", error_code: "no_project", n_pages: 3, n_done: 0 });
    await w.call("GET", `/api/projects/${ch.id}`);
    w.advance(5);
  };
  await fails();
  const codes = [];
  await quiet(async () => {
    for (let i = 0; i < 30; i++) {
      const r = await sendTask(w, ch, "continue");
      codes.push(r.status === 200 ? 200 : r.data.code);
      if (r.status === 200) {
        assert.equal(heldNow(w), 1);                           // it does hold the pages
        assert.equal(jobRow(w, ch.id).free_held, 3);
      }
      await fails();
    }
  });
  assert.deepEqual(codes.slice(0, cap - 1), [200, 200]);
  assert.ok(codes.slice(cap - 1).every((c) => c === "too_many_tasks"), JSON.stringify(codes.slice(0, 6)));
  assert.equal(w.modal.tasks.length, cap);                     // the start + two continues, 28 refused
  assert.equal(await used(w), cap);
  assert.equal(heldNow(w), 0);
  assert.equal(jobRow(w, ch.id).free_used, 0);                 // nothing charged: no page was lettered
  assert.ok((await freeLeft(w)) >= free0);
});

test("create + start in a loop with projects that fail at once: at most the cap reaches the GPU", async () => {
  const cap = 3;
  const w = await makeWorld({ env: { LIMIT_FREE_TASKS_PER_DAY: String(cap) } });
  const codes = [];
  await quiet(async () => {
    for (let i = 0; i < 8; i++) {
      w.advance(13);
      const c = await newProject(w, { files: pics(1) });
      assert.ok(c.id, JSON.stringify(c.create.data));
      const r = await sendTask(w, c, "start", {});
      codes.push(r.status === 200 ? 200 : r.data.code);
      if (r.status === 200) {
        w.advance(60);
        await statusWrites(w, c.id, { state: "failed", error_code: "no_project", n_pages: 1, n_done: 0 });
      }
      await w.call("GET", `/api/projects/${c.id}`);
      assert.equal((await w.call("POST", `/api/projects/${c.id}/delete`)).status, 200);
    }
  });
  assert.deepEqual(codes, [200, 200, 200, "too_many_tasks", "too_many_tasks", "too_many_tasks", "too_many_tasks", "too_many_tasks"]);
  assert.equal(w.modal.tasks.length, cap);
  assert.equal(heldNow(w), 0);
});

test("▶ Continue of a project whose pages are all lettered but that did not end well: no hold, one of the day's tasks", async () => {
  for (const files of [pics(3), ARCH]) {
    const w = await makeWorld({ env: { LIMIT_FREE_TASKS_PER_DAY: "3" } });
    const ch = await newProject(w, { files, pages: 3 });
    assert.equal((await sendTask(w, ch, "start", {})).status, 200);
    const fails = async () => {
      w.advance(60);
      await statusWrites(w, ch.id, { state: "failed", error_code: "fault", n_pages: 3, n_done: 3 });
      await w.call("GET", `/api/projects/${ch.id}`);
      w.advance(5);
    };
    await fails();
    assert.deepEqual([jobRow(w, ch.id).status, jobRow(w, ch.id).free_used], ["settled", 3]);
    for (let i = 1; i <= 2; i++) {
      const r = await sendTask(w, ch, "continue");
      assert.equal(r.status, 200, JSON.stringify(r.data));
      assert.equal(heldNow(w), 0);                      // nothing held: not the allowance of an archive either
      assert.equal(w.modal.tasks.at(-1).max_pages, 3);  // and no page more than are lettered
      assert.equal(stored(w).n, 1 + i);
      await fails();
    }
    const n = w.modal.tasks.length;
    const r = (await quiet(() => sendTask(w, ch, "continue"))).out;
    assert.deepEqual([r.status, r.data.code, r.data.max, r.data.used], [429, "too_many_tasks", 3, 3]);
    assert.equal(w.modal.tasks.length, n);
    assert.equal(jobRow(w, ch.id).free_used, 3);
  }
});
