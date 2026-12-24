// SPDX-License-Identifier: AGPL-3.0-only
// A task's claim of its project (src/projects.js takeEnvelope / giveClaim; the light run, B1). The busy
// check before a task is a read, so two tasks of one project sent at the same moment both passed it; with the light
// run's own class (deploy/modal_app.py LIGHT, 4 containers) they then ran side by side (a hide lost, a deleted page
// still listed, a paid fix's count dropped from status.json and never charged). The claim is taken in the guarded
// write of the list that remembers the envelope: one of two such tasks is sent, the other is answered 409 busy as a
// later one is, and takes nothing (no task of the day, no credits). A task refused or not sent after its claim gives
// it back, so the project is not busy for nothing. Made-up projects only.
import "../testlib/webcrypto.mjs";
import { test } from "node:test";
import assert from "node:assert/strict";
import { makeWorld, newProject, startedProject, runLastTask, sendTask, sealFor, pics } from "../testlib/world.mjs";
import { BoxGpu } from "../testlib/box_gpu.mjs";

const ROUTE = { continue: "resume", edit: "edit", redo: "redo" };
const post = (w, ch, action, envelope, clear = {}) =>
  w.call("POST", `/api/projects/${ch.id}/${ROUTE[action]}`, { body: { envelope, ...clear } });
const ON = { LIGHT_RUN: "1" };
const HIDE2 = { page: "002", page_action: "hide" };
const DEL3 = { page: "003", page_action: "delete", confirm: true };
const LINE1 = { page: "001", units: [{ id: 1, tr: "made-up" }] };
const codes = (rs) => rs.map((r) => (r.status === 200 ? 200 : `${r.status} ${r.data && r.data.code}`)).sort().join(" | ");
const detail = async (w, ch) => (await w.call("GET", `/api/projects/${ch.id}`)).data;

async function finished(w, n = 3) {
  const ch = await startedProject(w, { files: pics(n) });
  await runLastTask(w);
  w.advance(5);
  return ch;
}

test("two marked page actions of one project at the same moment: one is sent, the other is 409 busy and takes no free change of the day", async () => {
  const w = await makeWorld({ env: { ...ON, LIMIT_FREE_MOVES_PER_DAY: "2" } });
  const ch = await finished(w);
  const n0 = w.modal.tasks.length;
  const [e1, e2] = [await sealFor(w, ch, "edit", HIDE2), await sealFor(w, ch, "edit", DEL3)];
  const rs = await Promise.all([post(w, ch, "edit", e1, { light: 1 }), post(w, ch, "edit", e2, { light: 1 })]);
  assert.equal(codes(rs), "200 | 409 busy");
  assert.equal(w.modal.tasks.length, n0 + 1, "one task sent");
  assert.equal(w.modal.tasks.at(-1).light, 1);
  // the one refused took no free change of the day: the next one (after the first ran) is the second of the two
  await runLastTask(w);
  w.advance(5);
  const lost = rs[0].status === 200 ? e2 : e1;   // its envelope was not used up either: sent again, it is taken
  const again = await post(w, ch, "edit", lost, { light: 1 });
  assert.equal(again.status, 200, JSON.stringify(again.data));
  await runLastTask(w);
  w.advance(5);
  const third = await post(w, ch, "edit", await sealFor(w, ch, "edit", HIDE2), { light: 1 });
  assert.equal(third.status, 429, JSON.stringify(third.data));
  assert.equal(third.data.moves, 1, "the day's free changes, not its tasks");
});

test("a free line edit (GPU class) and a marked hide (light class) at the same moment: one sent, one 409 busy", async () => {
  const w = await makeWorld({ env: ON });
  const ch = await finished(w);
  const n0 = w.modal.tasks.length;
  const [e1, e2] = [await sealFor(w, ch, "edit", LINE1), await sealFor(w, ch, "edit", HIDE2)];
  const rs = await Promise.all([post(w, ch, "edit", e1), post(w, ch, "edit", e2, { light: 1 })]);
  assert.equal(codes(rs), "200 | 409 busy");
  assert.equal(w.modal.tasks.length, n0 + 1);
  // the other order of arrival: the same
  await runLastTask(w);
  w.advance(5);
  const n1 = w.modal.tasks.length;
  const [e3, e4] = [await sealFor(w, ch, "edit", HIDE2), await sealFor(w, ch, "edit", LINE1)];
  const rs2 = await Promise.all([post(w, ch, "edit", e3, { light: 1 }), post(w, ch, "edit", e4)]);
  assert.equal(codes(rs2), "200 | 409 busy");
  assert.equal(w.modal.tasks.length, n1 + 1);
});

test("three tasks of one project at the same moment (the switch off: the race is the Worker's, not the light run's): one sent", async () => {
  const w = await makeWorld();
  const ch = await finished(w);
  const n0 = w.modal.tasks.length;
  const es = [await sealFor(w, ch, "edit", HIDE2), await sealFor(w, ch, "edit", DEL3), await sealFor(w, ch, "edit", LINE1)];
  const rs = await Promise.all(es.map((e) => post(w, ch, "edit", e)));
  assert.equal(codes(rs), "200 | 409 busy | 409 busy");
  assert.equal(w.modal.tasks.length, n0 + 1);
});

test("a task that arrives while another is being sent (after its claim, before its row is written): 409 busy", async () => {
  const w = await makeWorld({ env: ON });
  const ch = await finished(w);
  const e2 = await sealFor(w, ch, "edit", DEL3);
  const handle = w.modal.handle.bind(w.modal);
  let during = null;
  w.modal.handle = async (url, init) => {
    w.modal.handle = handle;
    during = await post(w, ch, "edit", e2, { light: 1 });   // read after the first one's claim: the project reads busy
    return handle(url, init);
  };
  const n0 = w.modal.tasks.length;
  const first = await post(w, ch, "edit", await sealFor(w, ch, "edit", HIDE2), { light: 1 });
  assert.equal(first.status, 200, JSON.stringify(first.data));
  assert.deepEqual([during.status, during.data.code], [409, "busy"]);
  assert.equal(w.modal.tasks.length, n0 + 1);
});

test("tasks in turn are taken as before: the claim of a task that ran never refuses the next one", async () => {
  const w = await makeWorld({ env: ON });
  const ch = await finished(w);
  for (const fields of [HIDE2, { page: "002", page_action: "show" }, LINE1, DEL3]) {
    const r = await post(w, ch, "edit", await sealFor(w, ch, "edit", fields), "units" in fields ? {} : { light: 1 });
    assert.equal(r.status, 200, JSON.stringify([fields, r.data]));
    // while it is not picked up yet: busy, as before
    const b = await post(w, ch, "edit", await sealFor(w, ch, "edit", HIDE2), { light: 1 });
    assert.deepEqual([b.status, b.data.code], [409, "busy"]);
    await runLastTask(w);
    w.advance(5);
  }
  // the row's claim is the Worker's own: never in the list or the project's answer
  const list = await w.call("GET", "/api/projects");
  assert.equal(JSON.stringify(list.data).includes("claim"), false);
  assert.equal(JSON.stringify(await detail(w, ch)).includes("claim"), false);
});

test("a task refused after its claim (the day's free changes used up) gives the claim back: the next request is not answered busy", async () => {
  const w = await makeWorld({ env: { ...ON, LIMIT_FREE_MOVES_PER_DAY: "1" } });
  const ch = await finished(w);
  const a = await post(w, ch, "edit", await sealFor(w, ch, "edit", HIDE2), { light: 1 });
  assert.equal(a.status, 200, JSON.stringify(a.data));   // the one free change of the day
  await runLastTask(w);
  w.advance(5);
  for (let i = 0; i < 2; i++) {
    const r = await post(w, ch, "edit", await sealFor(w, ch, "edit", DEL3), { light: 1 });
    assert.equal(r.status, 429, JSON.stringify(r.data));   // refused at the day's count, after the claim: not 409 busy
    assert.equal(r.data.code, "too_many_tasks");
    assert.equal((await detail(w, ch)).state, "done", "the project does not read as started");
  }
});

test("a send refused clearly (the service's 500) gives the claim back; an answer that did not arrive keeps it (the task may run)", async () => {
  const w = await makeWorld({ env: ON });
  const ch = await finished(w);
  const n0 = w.modal.tasks.length;
  w.modal.fail = true;
  const r = await post(w, ch, "edit", await sealFor(w, ch, "edit", HIDE2), { light: 1 });
  assert.deepEqual([r.status, r.data.code], [502, "translator_refused"]);
  w.modal.fail = false;
  assert.equal((await detail(w, ch)).state, "done");
  const ok = await post(w, ch, "edit", await sealFor(w, ch, "edit", HIDE2), { light: 1 });
  assert.equal(ok.status, 200, "not busy: the claim went back");
  assert.equal(w.modal.tasks.length, n0 + 1);
  await runLastTask(w);
  w.advance(5);
  // a gateway's 504: maybe spawned, so it stands as sent: the project reads busy until the job writes or the grace ends
  const handle = w.modal.handle.bind(w.modal);
  w.modal.handle = async () => new Response("", { status: 504 });
  const u = await post(w, ch, "edit", await sealFor(w, ch, "edit", DEL3), { light: 1 });
  assert.deepEqual([u.status, u.data.unsure], [200, 1]);
  w.modal.handle = handle;
  const b = await post(w, ch, "edit", await sealFor(w, ch, "edit", HIDE2), { light: 1 });
  assert.deepEqual([b.status, b.data.code], [409, "busy"]);
});

// pricing v2, a lettered box project (as light.test.mjs)
const V2 = { BOX_BILLING: "1", PRICE_LIST: "2", FREE_CREDITS_PER_MONTH: "3000", ...ON };
const PAGES3 = [{ t: 8, s: 1 }, { t: 5, s: 0 }, { t: 0, s: 2 }];
const job = (w, id) => w.supa.tables.jobs.find((j) => j.id === id);
const held = (w, id) => (job(w, id) ? job(w, id).free_held + job(w, id).paid_held : 0);
const FIX = { p: 1, b: 2, credits: 40 + 3 + 4 };
const FIXED = { ...LINE1, fix_ok: { p: 1, b: 2 } };

async function lettered(w) {
  const ch = await newProject(w, { files: pics(PAGES3.length), options: { src: "ja", dst: "ko" } });
  assert.equal((await sendTask(w, ch, "start", { title: "made-up" })).status, 200);
  const gpu = new BoxGpu(w, ch, PAGES3);
  await gpu.run();
  const q = (await detail(w, ch)).box.quote;
  const c = await w.call("POST", `/api/projects/${ch.id}/resume`,
    { body: { envelope: await sealFor(w, ch, "continue", { quote_ok: { n: q.n, a: q.a } }), quote: { n: q.n, a: q.a, credits: q.credits } } });
  assert.equal(c.status, 200, JSON.stringify(c.data));
  await gpu.run();
  assert.equal((await detail(w, ch)).state, "done");
  w.advance(5);
  return { ch, gpu };
}

test("pricing v2: a paid fix (credits held) and a marked hide at the same moment, both orders: one sent, the other 409 busy; held = what was sent", async () => {
  for (const fixFirst of [true, false]) {
    const w = await makeWorld({ env: V2 });
    const { ch } = await lettered(w);
    const n0 = w.modal.tasks.length;
    const f = () => sealFor(w, ch, "edit", FIXED).then((e) => post(w, ch, "edit", e, { fix: FIX }));
    const h = () => sealFor(w, ch, "edit", HIDE2).then((e) => post(w, ch, "edit", e, { light: 1 }));
    const rs = await Promise.all(fixFirst ? [f(), h()] : [h(), f()]);
    assert.equal(codes(rs), "200 | 409 busy", String(fixFirst));
    assert.equal(w.modal.tasks.length, n0 + 1);
    const t = w.modal.tasks.at(-1);
    assert.equal(held(w, ch.id), t.fix ? FIX.credits : 0, "credits held only for the fix that was sent");
    assert.equal(!!t.fix !== (t.light === 1), true, "the task sent is the fix or the hide, whole");
  }
});

test("pricing v2: a fix refused after its claim (402: not enough credits) gives the claim back; a held fix whose send fails clearly rests the row", async () => {
  const w = await makeWorld({ env: V2 });
  const { ch, gpu } = await lettered(w);
  const big = { p: 1, b: 100000, credits: 40 + 3 + 200000 };
  const r = await post(w, ch, "edit", await sealFor(w, ch, "edit", { ...LINE1, fix_ok: { p: 1, b: 100000 } }), { fix: big });
  assert.equal(r.status, 402, JSON.stringify(r.data));
  assert.equal(held(w, ch.id), 0);
  const h = await post(w, ch, "edit", await sealFor(w, ch, "edit", HIDE2), { light: 1 });
  assert.equal(h.status, 200, "not busy: the claim went back");
  await gpu.run(w.modal.tasks.at(-1), { edit: (pages) => pages });
  w.advance(5);
  // a fix whose credits are held, then the service refuses it clearly: the hold comes back, the row rests (unmark)
  w.modal.fail = true;
  const f = await post(w, ch, "edit", await sealFor(w, ch, "edit", FIXED), { fix: FIX });
  assert.deepEqual([f.status, f.data.code], [502, "translator_refused"]);
  w.modal.fail = false;
  assert.equal(held(w, ch.id), 0, "the fix's hold came back");
  assert.equal((await detail(w, ch)).state, "done");
  const f2 = await post(w, ch, "edit", await sealFor(w, ch, "edit", FIXED), { fix: FIX });
  assert.equal(f2.status, 200, JSON.stringify(f2.data));
  assert.equal(held(w, ch.id), FIX.credits);
});
