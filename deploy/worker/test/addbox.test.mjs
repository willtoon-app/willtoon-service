// SPDX-License-Identifier: AGPL-3.0-only
// ➕ The hosted added text box and the leftover list (CONTRACT §5.2: an edit task whose sealed fields are {page,
// addbox: {box, src?, tr?, kind?}, who?}; the GPU job's leftover list in the sealed detail, `left_list`) through the Worker
// and the stand-ins: the Worker tests' fake pipeline (testlib/pipeline.mjs) and the stand's (deploy/devstand/
// history_pipe.mjs) do what the real GPU job does (deploy/pipeline.py _addbox / detail_of, tests/test_deploy_addbox.py).
// The Worker gets only the switch (ADD_TEXT_BOX -> features.addbox) and an edit task: no page, box or text in the clear,
// none in a log line, an answer or a stored byte; the task is one of the day's tasks and takes no credits (no ledger
// row, the account's numbers as before); a refusal leaves the finished project done as it was (note_code edit_failed).
import "../testlib/webcrypto.mjs";
import { test } from "node:test";
import assert from "node:assert/strict";
import { makeWorld, startedProject, sendTask, runLastTask, pics, WT, USER } from "../testlib/world.mjs";
import { HistoryPipeline } from "../../devstand/history_pipe.mjs";
import { checkAddbox, LEFT_MAX } from "../testlib/pipeline.mjs";

const M = { src: "MARKER-ADDBOX-SRC-4e1f", tr: "MARKER-ADDBOX-TR-9a2c" };
const base = (ch) => `ch/${USER}/${ch.id}/`;
const detail = (w, ch) => WT.decryptJSON(ch.ck, w.r2.objects.get(base(ch) + "detail.enc").bytes, { job: ch.id, name: "detail.enc" });
const status = (w, ch) => JSON.parse(new TextDecoder().decode(w.r2.objects.get(base(ch) + "status.json").bytes));
const out = (w, ch, p) => Buffer.from(w.r2.objects.get(base(ch) + `out/${p}.png`).bytes).toString("base64");
const tasksN = (w) => { const o = w.r2.objects.get(`u/${USER}/tasks.json`); return o ? JSON.parse(new TextDecoder().decode(o.bytes)).n : 0; };

async function ready({ history = false, pages = 3, left = null, options } = {}) {
  const w = await makeWorld();
  if (history) w.pipe = new HistoryPipeline({ r2: w.r2, keys: [w.pipeKey], nowS: () => w.now / 1000 });
  w.pipe.leftPieces = left;
  const ch = await startedProject(w, { files: pics(pages), ...(options ? { options } : {}) });
  await runLastTask(w);
  assert.equal(status(w, ch).state, "done");
  return { w, ch };
}

async function edit(w, ch, fields) {
  w.advance(5);
  const r = await sendTask(w, ch, "edit", fields);
  assert.equal(r.status, 200, JSON.stringify(r.data));
  await runLastTask(w);
  return w.pipe.runs.at(-1);
}

test("GET /api/info: features.why_first only when WHY_FIRST is \"1\" (off by default; a built-in one is not passed on)", async () => {
  const w = await makeWorld();
  const seen = async (x) => (await x.call("GET", "/api/info", { token: "" })).data.features.why_first;
  assert.equal(await seen(w), undefined);
  for (const [v, want] of [["1", true], [" 1 ", true], ["0", undefined], ["true", undefined], ["", undefined]]) {
    w.env.WHY_FIRST = v;
    assert.equal(await seen(w), want, JSON.stringify(v));
  }
});

test("GET /api/info: features.addbox only when ADD_TEXT_BOX is \"1\" (off by default; a built-in addbox is not passed on)", async () => {
  const w = await makeWorld();
  const get = async () => (await w.call("GET", "/api/info", { token: "" })).data;
  assert.equal((await get()).features.addbox, undefined);
  for (const [v, want] of [["1", true], [" 1 ", true], ["0", undefined], ["", undefined], ["true", undefined], ["yes", undefined]]) {
    w.env.ADD_TEXT_BOX = v;
    const d = await get();
    assert.equal(d.features.addbox, want, JSON.stringify(v));
    assert.equal(d.features.cloud, true);   // the other features stay as built
    assert.equal(d.features.edits, undefined, "the multi-page edit has its own switch");
  }
  const w2 = await makeWorld({ info: { ...w.info, features: { ...w.info.features, addbox: true } } });
  assert.equal((await w2.call("GET", "/api/info", { token: "" })).data.features.addbox, undefined);
  w2.env.ADD_TEXT_BOX = "1";
  assert.equal((await w2.call("GET", "/api/info", { token: "" })).data.features.addbox, true);
  // only a switch: no route of its own (the page's local …/addbox and …/left routes are not the Worker's)
  w.env.ADD_TEXT_BOX = "1";
  assert.equal((await w.call("POST", "/api/projects/c-none/pages/001/addbox", { body: {} })).status, 404);
  assert.equal((await w.call("GET", "/api/projects/c-none/pages/001/left")).status, 404);
});

test("the stand-ins' field check is the GPU job's (deploy/pipeline.py _check_addbox)", () => {
  const ok = checkAddbox({ page: "002", addbox: { box: [1, 2, 30, 40], src: " a ", kind: "sfx" }, who: "agent" });
  assert.deepEqual(ok, { page: "002", box: [1, 2, 30, 40], src: "a", tr: "", kind: "sfx", who: "agent" });
  const code = (f) => { try { checkAddbox(f); return "ok"; } catch (e) { return e.code; } };
  const box = [20, 30, 140, 90];
  assert.equal(code({ page: "002", addbox: { box }, units: [] }), "bad_task");
  assert.equal(code({ page: "../002", addbox: { box } }), "bad_task");
  assert.equal(code({ page: "002", addbox: { box }, who: "model" }), "bad_task");
  assert.equal(code({ page: "002", addbox: { box, dry: true } }), "bad_edit");
  assert.equal(code({ page: "002", addbox: { box: [20, 30, 25, 90] } }), "bad_edit");
  assert.equal(code({ page: "002", addbox: { box: [20, 30, "140", 90] } }), "bad_edit");
  assert.equal(code({ page: "002", addbox: { box, src: "x".repeat(2001) } }), "bad_edit");
  assert.equal(code({ page: "002", addbox: { box, kind: "picture" } }), "bad_edit");
});

for (const history of [false, true]) {
  const who = history ? "the stand's pipeline" : "the fake pipeline";

  test(`${who}: an added box is one sealed edit task: a hand line lettered, no page / box / text in the clear, no credits`, async () => {
    const { w, ch } = await ready({ history });
    const logs = [];
    const saved = {};
    for (const k of ["log", "error", "warn", "info", "debug"]) { saved[k] = console[k]; console[k] = (...a) => logs.push(a.map(String).join(" ")); }
    try {
      const o1 = out(w, ch, "001"), o2 = out(w, ch, "002");
      const acct0 = (await w.call("GET", "/api/account")).data, ledger0 = JSON.stringify(w.supa.tables.credits_ledger || []);
      const n0 = tasksN(w);
      w.advance(5);
      const r = await sendTask(w, ch, "edit", { page: "002", addbox: { box: [20, 30, 140, 90], src: M.src, tr: M.tr }, who: "agent" });
      assert.equal(r.status, 200, JSON.stringify(r.data));
      const task = w.modal.tasks.at(-1);
      assert.deepEqual(Object.keys(task).sort(), ["action", "envelope", "job", "max_pages", "options", "user"]);
      assert.equal(task.action, "edit");
      await runLastTask(w);
      assert.deepEqual(w.pipe.runs.at(-1), { job: ch.id, action: "edit", ok: true });
      const d = await detail(w, ch);
      const line = d.pages[1].units.at(-1);
      assert.deepEqual([line.hand, line.src, line.tr, line.box], [true, M.src, M.tr, [20, 30, 140, 90]]);
      if (history) assert.deepEqual(d.pages[1].hist.steps.map((s) => [s.who, s.what, s.n]), [["agent", "addbox", 1]]);
      assert.notEqual(out(w, ch, "002"), o2, "page 002 lettered again");
      assert.equal(out(w, ch, "001"), o1, "page 001 untouched");
      const st = status(w, ch);
      assert.deepEqual([st.state, st.n_pages, st.n_done, st.note_code, st.error_code], ["done", 3, 3, "", ""]);
      // free like every edit: one of the day's tasks, no ledger row, the account's numbers as before
      assert.equal(tasksN(w), n0 + 1, "one of today's tasks");
      assert.equal(JSON.stringify(w.supa.tables.credits_ledger || []), ledger0, "no ledger row");
      const acct1 = (await w.call("GET", "/api/account")).data;
      for (const k of ["credits", "paid_credits", "free_left", "free_used"]) assert.deepEqual(acct1[k], acct0[k], k);
      // nothing of the box in the clear: the task, the stored bytes, the database, the logs, the answer
      const { envelope, job, user, ...clear } = task;
      const clearText = JSON.stringify(clear) + JSON.stringify(r.data);
      for (const m of ["002", "addbox", '"box"', "140", M.src, M.tr]) assert.ok(!clearText.includes(m), `${m} not in the clear task / answer`);
      for (const m of [M.src, M.tr, '"addbox"']) assert.ok(!JSON.stringify(envelope).includes(m), `${m} not readable in the envelope`);
      for (const [key, o] of w.r2.objects) {
        const s = Buffer.from(o.bytes).toString("latin1");
        for (const m of [M.src, M.tr]) assert.ok(!s.includes(m) && !key.includes(m), `${m} not readable in ${key}`);
      }
      const db = JSON.stringify(w.supa.tables) + JSON.stringify(w.supa.calls) + JSON.stringify(w.fetchLog) + logs.join("\n");
      for (const m of [M.src, M.tr]) assert.ok(!db.includes(m), `${m} not in the database, the fetch log or a log line`);
    } finally {
      for (const k of Object.keys(saved)) console[k] = saved[k];
    }
  });

  test(`${who}: refusals leave the finished project done as it was (edit_failed), nothing lettered`, async () => {
    const { w, ch } = await ready({ history });
    const o = ["001", "002", "003"].map((p) => out(w, ch, p));
    for (const [fields, code] of [
      [{ page: "009", addbox: { box: [20, 30, 140, 90] } }, "no_such_page"],
      [{ page: "002", addbox: { box: [20, 30, 140, 90], dry: true } }, "bad_edit"],
      [{ page: "002", addbox: { box: [20, 30, 25, 90] } }, "bad_edit"],
      [{ page: "002", addbox: { box: [5000, 5000, 5100, 5100] } }, "bad_edit"],
      [{ page: "002", addbox: { box: [20, 30, 140, 90] }, units: [] }, "bad_task"],
    ]) {
      const d0 = JSON.stringify((await detail(w, ch)).pages);
      const run = await edit(w, ch, fields);
      assert.deepEqual([run.ok, run.code], [false, code], JSON.stringify(fields));
      const st = status(w, ch);
      assert.deepEqual([st.state, st.note_code, st.error_code, st.n_done], ["done", "edit_failed", code, 3], JSON.stringify(fields));
      assert.equal(JSON.stringify((await detail(w, ch)).pages), d0, "the detail as it was");
    }
    assert.deepEqual(["001", "002", "003"].map((p) => out(w, ch, p)), o, "nothing lettered");
  });

  test(`${who}: a blank source with a project whose pictures are off: addbox_text, nothing written; typed, it works`, async () => {
    const { w, ch } = await ready({ history, options: { src: "ja", dst: "ko", picture: false } });
    const run = await edit(w, ch, { page: "001", addbox: { box: [20, 30, 140, 90] } });
    assert.deepEqual([run.ok, run.code, status(w, ch).note_code], [false, "addbox_text", "edit_failed"]);
    assert.equal((await edit(w, ch, { page: "001", addbox: { box: [20, 30, 140, 90], src: "typed" } })).ok, true);
    assert.equal((await detail(w, ch)).pages[0].units.at(-1).src, "typed");
  });

  test(`${who}: the leftover list rides in the sealed detail (bounded); a box over a piece takes it away${history ? ", ↶ brings it back" : ""}`, async () => {
    const { w, ch } = await ready({ history, left: 3 });
    const d0 = await detail(w, ch);
    for (const p of d0.pages) {
      assert.equal(p.left, 3); assert.equal(p.left_rev, p.v); assert.equal(p.left_list.length, 3);
      for (const e of p.left_list) assert.deepEqual(Object.keys(e).sort(), ["box", "score", "text"]);
    }
    const st = JSON.stringify(status(w, ch));
    assert.ok(!st.includes("left") && !st.includes("made-up leftover"), "nothing of the list in the clear status");
    const piece = d0.pages[1].left_list[0];
    assert.equal((await edit(w, ch, { page: "002", addbox: { box: piece.box, src: piece.text } })).ok, true);
    const d1 = await detail(w, ch);
    assert.deepEqual([d1.pages[1].left, d1.pages[1].left_list.length], [2, 2], "the piece under the box is gone");
    assert.ok(!d1.pages[1].left_list.some((e) => JSON.stringify(e.box) === JSON.stringify(piece.box)));
    assert.equal(d1.pages[0].left, 3, "the other pages keep theirs");
    if (history) {
      const step = d1.pages[1].hist.steps.at(-1).id;
      assert.equal((await edit(w, ch, { page: "002", history: "undo", step })).ok, true);
      const d2 = await detail(w, ch);
      assert.equal(d2.pages[1].left, 3, "↶ of the box: its piece is back");
      assert.ok(!d2.pages[1].units.some((u) => u.hand), "… and its line gone");
    }
    // many pieces: at most LEFT_MAX in the list, `left` counts them all
    w.pipe.leftPieces = 40;
    assert.equal((await edit(w, ch, { page: "003", addbox: { box: [20, 30, 140, 90], src: "s", tr: "t" } })).ok, true);
    const d3 = await detail(w, ch);
    assert.deepEqual([d3.pages[2].left, d3.pages[2].left_list.length], [40, LEFT_MAX]);
  });
}

test("a GPU job without the list: no left_list in the detail (the page then shows no spots)", async () => {
  const { w, ch } = await ready();
  for (const p of (await detail(w, ch)).pages) assert.ok(!("left_list" in p) && !("left" in p));
});
