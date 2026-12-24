// SPDX-License-Identifier: AGPL-3.0-only
// 🙈 🗑 The hosted page actions (CONTRACT §5.2: an edit task whose sealed fields are {page, page_action: "hide" | "show" |
// "delete", confirm?, who?}) through the Worker and the stand-ins: the Worker tests' fake pipeline (testlib/pipeline.mjs)
// and the stand's (deploy/devstand/history_pipe.mjs) do what the real GPU job does (deploy/pipeline.py _page_action,
// tests/test_deploy_pageactions.py). The Worker sees an edit task only: no page name and no action in the clear. A hidden
// page counts as done in the clear status, so it never keeps a project from being finished; a refusal leaves the project
// as it was (note_code edit_failed); a delete removes every stored object of the page but its drawing (draw/, the
// browser's), which the page then removes through POST …/draw/links.
import "../testlib/webcrypto.mjs";
import { test } from "node:test";
import assert from "node:assert/strict";
import { makeWorld, startedProject, sendTask, runLastTask, pics, WT, USER } from "../testlib/world.mjs";
import { HistoryPipeline } from "../../devstand/history_pipe.mjs";

const base = (ch) => `ch/${USER}/${ch.id}/`;
const detail = (w, ch) => WT.decryptJSON(ch.ck, w.r2.objects.get(base(ch) + "detail.enc").bytes, { job: ch.id, name: "detail.enc" });
const status = (w, ch) => JSON.parse(new TextDecoder().decode(w.r2.objects.get(base(ch) + "status.json").bytes));
const bytesOf = (w, ch, rel) => Buffer.from(w.r2.objects.get(base(ch) + rel).bytes).toString("base64");
const outs = (w, ch, names = ["001", "002", "003"]) => names.map((p) => bytesOf(w, ch, `out/${p}.png`));
const detailBytes = (w, ch) => Buffer.from(w.r2.objects.get(base(ch) + "detail.enc").bytes);
const keysOf = (w, ch) => [...w.r2.objects.keys()].filter((k) => k.startsWith(base(ch))).map((k) => k.slice(base(ch).length)).sort();

async function ready({ history = false, pages = 3 } = {}) {
  const w = await makeWorld();
  if (history) w.pipe = new HistoryPipeline({ r2: w.r2, keys: [w.pipeKey], nowS: () => w.now / 1000 });
  const ch = await startedProject(w, { files: pics(pages) });
  await runLastTask(w);
  assert.equal(status(w, ch).state, "done");
  return { w, ch };
}

async function edit(w, ch, fields, { action = "edit" } = {}) {
  w.advance(5);
  const r = await sendTask(w, ch, action, fields);
  assert.equal(r.status, 200, JSON.stringify(r.data));
  await runLastTask(w);
  return w.pipe.runs.at(-1);
}

for (const history of [false, true]) {
  const who = history ? "the stand's pipeline" : "the fake pipeline";

  test(`${who}: hide / show a page: the mark in the sealed detail, the Worker sees an edit task only, nothing lettered`, async () => {
    const { w, ch } = await ready({ history });
    const o0 = outs(w, ch);
    assert.deepEqual(await edit(w, ch, { page: "002", page_action: "hide", who: "agent" }), { job: ch.id, action: "edit", ok: true });
    const task = w.modal.tasks.at(-1);
    assert.deepEqual(Object.keys(task).sort(), ["action", "envelope", "job", "max_pages", "options", "user"]);
    assert.equal(task.action, "edit");
    const { envelope, job, user, ...clear } = task;   // (the ids are random: a page name could hide in one)
    assert.deepEqual([job, user], [ch.id, USER]);
    const clearText = JSON.stringify(clear);
    for (const m of ["002", "hide", "page_action", '"page"']) assert.ok(!clearText.includes(m), `${m} not in the clear task`);
    const envText = JSON.stringify(envelope);
    for (const m of ['"002"', '"hide"', '"page_action"', '"confirm"']) assert.ok(!envText.includes(m), `${m} not readable in the envelope`);
    const d1 = await detail(w, ch);
    assert.deepEqual([d1.pages.map((p) => p.hidden), d1.hidden, d1.hidden_pages], [[false, true, false], ["002"], 1]);
    const st = status(w, ch);
    assert.deepEqual([st.state, st.n_pages, st.n_done, st.note_code, st.error_code], ["done", 3, 3, "", ""]);
    assert.deepEqual(outs(w, ch), o0, "nothing lettered");
    assert.ok(!JSON.stringify(st).includes("hid"), "the clear status says nothing of hidden pages");
    // hide again: nothing changes (no second step)
    assert.equal((await edit(w, ch, { page: "002", page_action: "hide" })).ok, true);
    if (history) {
      const d2 = await detail(w, ch);
      assert.deepEqual(d2.pages[1].hist.steps.map((s) => [s.who, s.what]), [["agent", "hide"]]);
      const step = d2.pages[1].hist.steps[0].id;
      // ↶ of the hide shows the page, ↷ hides it again; nothing lettered
      assert.equal((await edit(w, ch, { page: "002", history: "undo", step })).ok, true);
      const d3 = await detail(w, ch);
      assert.deepEqual([d3.pages[1].hidden, d3.hidden, d3.hidden_pages, d3.pages[1].hist.cursor], [false, [], 0, 0]);
      assert.equal((await edit(w, ch, { page: "002", history: "redo", step })).ok, true);
      const d4 = await detail(w, ch);
      assert.deepEqual([d4.pages[1].hidden, d4.hidden, d4.hidden_pages, d4.pages[1].hist.cursor], [true, ["002"], 1, 1]);
      assert.deepEqual(outs(w, ch), o0, "nothing lettered by ↶ ↷");
    }
    assert.equal((await edit(w, ch, { page: "002", page_action: "show" })).ok, true);
    const d5 = await detail(w, ch);
    assert.deepEqual([d5.pages.map((p) => p.hidden), d5.hidden, d5.hidden_pages], [[false, false, false], [], 0]);
    if (history) assert.deepEqual(d5.pages[1].hist.steps.map((s) => [s.who, s.what]), [["agent", "hide"], ["user", "show"]]);
    assert.deepEqual(outs(w, ch), o0);
    assert.deepEqual([status(w, ch).n_pages, status(w, ch).n_done], [3, 3]);
  });

  test(`${who}: a hidden page counts as done: the Worker takes edits; shown again unlettered, the project waits for ▶ Continue`, async () => {
    const { w, ch } = await ready({ history });
    assert.equal((await edit(w, ch, { page: "002", page_action: "hide" })).ok, true);
    // a page hidden before it was lettered (as a project could hold it): its picture missing, done false in the detail
    const d = await detail(w, ch);
    d.pages[1].done = false;
    await w.r2.put(base(ch) + "detail.enc", await WT.encryptBytes(ch.ck, new TextEncoder().encode(JSON.stringify(d)), { job: ch.id, name: "detail.enc" }));
    await w.r2.delete(base(ch) + "out/002.png");
    assert.equal((await edit(w, ch, { page: "001", units: [{ id: 1, tr: "Edited" }] })).ok, true);
    assert.deepEqual([status(w, ch).n_pages, status(w, ch).n_done], [3, 3], "the hidden page counts as done");
    assert.equal((await edit(w, ch, { page: "003", units: [{ id: 1, tr: "Edited too" }] })).ok, true, "the next edit is taken");
    assert.equal((await edit(w, ch, { page: "002", page_action: "show" })).ok, true);
    assert.deepEqual([status(w, ch).state, status(w, ch).n_pages, status(w, ch).n_done], ["done", 3, 2]);
    w.advance(5);
    const r = await sendTask(w, ch, "edit", { page: "001", units: [{ id: 1, tr: "Refused" }] });
    assert.deepEqual([r.status, r.data.code], [409, "not_finished"]);
    assert.equal((await edit(w, ch, {}, { action: "continue" })).ok, true);
    assert.deepEqual([status(w, ch).state, status(w, ch).n_done], ["done", 3]);
    assert.ok(w.r2.objects.has(base(ch) + "out/002.png"), "▶ Continue lettered the page shown again");
    assert.equal((await detail(w, ch)).pages[1].done, true);
  });

  test(`${who}: every refusal of a page action by its code; the project stays as it was (note_code edit_failed)`, async () => {
    const { w, ch } = await ready({ history });
    const cases = [
      ["delete without confirm", { page: "002", page_action: "delete" }, "bad_task"],
      ["confirm as text", { page: "002", page_action: "delete", confirm: "true" }, "bad_task"],
      ["confirm as 1", { page: "002", page_action: "delete", confirm: 1 }, "bad_task"],
      ["hide with confirm", { page: "002", page_action: "hide", confirm: true }, "bad_task"],
      ["another key", { page: "002", page_action: "hide", units: [] }, "bad_task"],
      ["with history", { page: "002", page_action: "show", history: "undo" }, "bad_task"],
      ["another action", { page: "002", page_action: "rename" }, "bad_task"],
      ["another who", { page: "002", page_action: "hide", who: "robot" }, "bad_task"],
      ["a list of pages", { page: ["002"], page_action: "hide" }, "bad_task"],
      ["a path-like page", { page: "../002", page_action: "hide" }, "bad_task"],
      ["a page over 40 characters", { page: "0".repeat(41), page_action: "hide" }, "bad_task"],
      ["confirm on a plain edit", { page: "002", units: [{ id: 1, tr: "x" }], confirm: true }, "bad_task"],
      ["a page outside the project", { page: "009", page_action: "hide" }, "no_such_page"],
      ["delete a page outside the project", { page: "009", page_action: "delete", confirm: true }, "no_such_page"],
    ];
    const d0 = detailBytes(w, ch), o0 = outs(w, ch), k0 = keysOf(w, ch);
    for (const [what, fields, code] of cases) {
      const run = await edit(w, ch, fields);
      assert.deepEqual([run.ok, run.code], [false, code], what);
      const st = status(w, ch);
      assert.deepEqual([st.state, st.n_done, st.note_code, st.error_code], ["done", 3, "edit_failed", code], what);
      assert.equal(Buffer.compare(detailBytes(w, ch), d0), 0, `${what}: detail.enc as it was`);
      assert.deepEqual(outs(w, ch), o0, `${what}: no page lettered`);
      assert.deepEqual(keysOf(w, ch), k0, `${what}: no object gone`);
    }
    // page_action on another task than an edit: refused
    const run = await edit(w, ch, { page: "002", page_action: "hide" }, { action: "redo" });
    assert.deepEqual([run.ok, run.code], [false, "bad_task"]);
    // the last page of a project is never deleted
    const one = await ready({ history, pages: 1 });
    const d1 = detailBytes(one.w, one.ch);
    const last = await edit(one.w, one.ch, { page: "001", page_action: "delete", confirm: true });
    assert.deepEqual([last.ok, last.code], [false, "last_page"]);
    assert.deepEqual([status(one.w, one.ch).state, status(one.w, one.ch).note_code], ["done", "edit_failed"]);
    assert.equal(Buffer.compare(detailBytes(one.w, one.ch), d1), 0);
  });

  test(`${who}: delete a page: every stored object of it goes but its drawing, which the page removes through …/draw/links`, async () => {
    const { w, ch } = await ready({ history });
    if (history) assert.equal((await edit(w, ch, { page: "003", units: [{ id: 1, tr: "A step" }] })).ok, true);
    // the page's drawing (the browser's own objects, sealed under the project key)
    await w.r2.put(base(ch) + "draw/003.json", await WT.encryptBytes(ch.ck, new TextEncoder().encode('{"v":1}'), { job: ch.id, name: "draw/003.json" }));
    await w.r2.put(base(ch) + "draw/002.json", await WT.encryptBytes(ch.ck, new TextEncoder().encode('{"v":1}'), { job: ch.id, name: "draw/002.json" }));
    const o0 = outs(w, ch, ["001", "002"]);
    const before = keysOf(w, ch);
    assert.ok(before.includes("src/003.png") && before.includes("out/003.png"));
    assert.equal((await edit(w, ch, { page: "003", page_action: "delete", confirm: true, who: "agent" })).ok, true);
    const { envelope, job, user, ...clear } = w.modal.tasks.at(-1);
    assert.ok(!JSON.stringify(clear).includes("003") && !JSON.stringify(clear).includes("delete"));
    const after = keysOf(w, ch);
    assert.deepEqual(after.filter((k) => /^(src|out|clean|masks|layout|trans|hist)\/003/.test(k)), [], "no object of page 003 left");
    assert.deepEqual(before.filter((k) => !after.includes(k)).every((k) => /^(src|out)\/003/.test(k)), true, "only page 003's objects went");
    assert.ok(after.includes("draw/003.json") && after.includes("draw/002.json"), "the drawing is the page's to remove");
    const d = await detail(w, ch);
    assert.deepEqual([d.pages.map((p) => p.name), d.hidden, d.hidden_pages], [["001", "002"], [], 0]);
    const st = status(w, ch);
    assert.deepEqual([st.state, st.n_pages, st.n_done, st.note_code, st.error_code], ["done", 2, 2, "", ""]);
    assert.deepEqual(outs(w, ch, ["001", "002"]), o0, "the other pages are not lettered again");
    if (history) assert.ok(!w.pipe.hist.has(`${ch.id}|003`), "the deleted page's history went with it");
    // the page then removes the drawing of the page that is gone (allowed: the page has drawing objects)
    const r = await w.call("POST", `/api/projects/${ch.id}/draw/links`, { body: { page: "003", del: ["json"] } });
    assert.equal(r.status, 200, JSON.stringify(r.data));
    assert.deepEqual(r.data.deleted, ["json"]);
    assert.ok(!keysOf(w, ch).includes("draw/003.json") && keysOf(w, ch).includes("draw/002.json"));
    // a hidden page can be deleted too; then the project can be finished and edited as before
    assert.equal((await edit(w, ch, { page: "002", page_action: "hide" })).ok, true);
    assert.equal((await edit(w, ch, { page: "002", page_action: "delete", confirm: true })).ok, true);
    const d2 = await detail(w, ch);
    assert.deepEqual([d2.pages.map((p) => p.name), d2.hidden, d2.hidden_pages], [["001"], [], 0]);
    assert.deepEqual([status(w, ch).n_pages, status(w, ch).n_done], [1, 1]);
    assert.equal((await edit(w, ch, { page: "001", units: [{ id: 1, tr: "Still editable" }] })).ok, true);
  });
}
