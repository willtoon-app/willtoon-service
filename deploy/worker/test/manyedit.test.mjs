// SPDX-License-Identifier: AGPL-3.0-only
// The stand-ins' multi-page edit (find and replace, the names list; CONTRACT §5.2's sealed edit task with `edits`):
// the Worker tests' fake pipeline (testlib/pipeline.mjs) and the stand's (deploy/devstand/history_pipe.mjs) do what the
// real GPU job does (deploy/pipeline.py, tests/test_deploy_pipeline.py) so the page's tests can run against them: the
// lines whose text is still `was` change, only the changed pages are lettered again, the names list and the glossary,
// one history step per changed page; every refusal by its code with the project left as it was (a finished one done with
// note_code edit_failed, one that failed with its own state and codes); the core's text rules (two spellings of one
// name, Python's blank, a line id written 1.0); a lettering that stops after the lines were written (note_code
// edit_partial, ▶ Continue letters the pages). Also: a hand-framed line's edit {id, box, px} keeps its px (app commit
// fd252ee).
import "../testlib/webcrypto.mjs";
import { test } from "node:test";
import assert from "node:assert/strict";
import { makeWorld, startedProject, sendTask, sealFor, runLastTask, pics, WT, USER } from "../testlib/world.mjs";
import { MANY_PARTIAL, floatIdIn } from "../testlib/pipeline.mjs";
import { HistoryPipeline } from "../../devstand/history_pipe.mjs";

const base = (ch) => `ch/${USER}/${ch.id}/`;
const detail = (w, ch) => WT.decryptJSON(ch.ck, w.r2.objects.get(base(ch) + "detail.enc").bytes, { job: ch.id, name: "detail.enc" });
const status = (w, ch) => JSON.parse(new TextDecoder().decode(w.r2.objects.get(base(ch) + "status.json").bytes));
const bytesOf = (w, ch, rel) => Buffer.from(w.r2.objects.get(base(ch) + rel).bytes).toString("base64");
const outs = (w, ch) => ["001", "002", "003"].map((p) => bytesOf(w, ch, `out/${p}.png`));

async function ready({ history = false } = {}) {
  const w = await makeWorld();
  if (history) w.pipe = new HistoryPipeline({ r2: w.r2, keys: [w.pipeKey], nowS: () => w.now / 1000 });
  const ch = await startedProject(w, { files: pics(3) });
  await runLastTask(w);
  assert.equal(status(w, ch).state, "done");
  return { w, ch };
}

async function edit(w, ch, fields, { action = "edit", envelope } = {}) {
  w.advance(5);
  const r = await sendTask(w, ch, action, fields, envelope ? { envelope } : {});
  assert.equal(r.status, 200, JSON.stringify(r.data));
  await runLastTask(w);
  return w.pipe.runs.at(-1);
}
const detailBytes = (w, ch) => Buffer.from(w.r2.objects.get(base(ch) + "detail.enc").bytes);

const trs = (d) => d.pages.map((p) => p.units.map((u) => u.tr));

for (const history of [false, true]) {
  const who = history ? "the stand's pipeline" : "the fake pipeline";

  test(`${who}: a replace over two of three pages changes the lines still reading \`was\`, letters only those pages`, async () => {
    const { w, ch } = await ready({ history });
    const d0 = await detail(w, ch);
    const o0 = outs(w, ch);
    const fields = { what: "replace", who: "agent", edits: [
      { page: "001", units: [{ id: 1, tr: "New one", was: "Made-up line 1.1" }, { id: 2, tr: "Not this", was: "another text" }] },
      { page: "003", units: [{ id: "2", tr: "New three" }] }] };
    assert.deepEqual(await edit(w, ch, fields), { job: ch.id, action: "edit", ok: true });
    const d1 = await detail(w, ch);
    assert.deepEqual(trs(d1), [["New one", "Made-up line 1.2"], ["Made-up line 2.1", "Made-up line 2.2"], ["Made-up line 3.1", "New three"]]);
    const o1 = outs(w, ch);
    assert.ok(o1[0] !== o0[0] && o1[1] === o0[1] && o1[2] !== o0[2], "only pages 001 and 003 lettered again");
    assert.ok(d1.rev > d0.rev && d1.state === "done" && d1.redo.length === 0);
    const st = status(w, ch);
    assert.deepEqual([st.state, st.n_pages, st.n_done, st.rev, st.error_code, st.note_code], ["done", 3, 3, d1.rev, "", ""]);
    assert.ok(!JSON.stringify(d1).includes("skipped"), "the answer's skipped list is kept nowhere");
    if (history) {
      assert.deepEqual(d1.pages[0].hist.steps.map((s) => [s.who, s.what, s.n]), [["agent", "replace", 1]]);
      assert.deepEqual(d1.pages[2].hist.steps.map((s) => [s.who, s.what, s.n]), [["agent", "replace", 1]]);
      assert.equal(d1.pages[1].hist, undefined);
    }
    // the same task again: every line already reads otherwise or is that text -> nothing changes, nothing is lettered
    assert.equal((await edit(w, ch, fields)).ok, true);
    const d2 = await detail(w, ch);
    assert.deepEqual(trs(d2), trs(d1));
    assert.deepEqual(outs(w, ch), o1);
    if (history) assert.equal(d2.pages[0].hist.n, 1);
    // a names-only change: the names list and the glossary; no page lettered
    assert.equal((await edit(w, ch, { edits: [], what: "names", names: { set: { "  Kai ": "카이", Old: null }, done: [] } })).ok, true);
    const d3 = await detail(w, ch);
    assert.equal(d3.glossary.Kai, "카이");
    assert.equal(d3.glossary.Old, undefined);
    assert.deepEqual([d3.names.set.Kai.tr, d3.names.set.Kai.by, d3.names.off], ["카이", "user", ["Old"]]);
    assert.deepEqual(outs(w, ch), o1);
    // "" gives the name back to the model: out of the set, its reading stays in the glossary
    assert.equal((await edit(w, ch, { edits: [], what: "names", names: { set: { Kai: "" } }, who: "agent" })).ok, true);
    const d4 = await detail(w, ch);
    assert.deepEqual([d4.names.set, d4.glossary.Kai], [{}, "카이"]);
    // names that are also JavaScript's own words are names like any other (no inherited keys, nothing lost)
    assert.equal((await edit(w, ch, { edits: [], what: "names", names: { set: { constructor: "콘", ["__proto__"]: "프", toString: "투" } } })).ok, true);
    const d4b = await detail(w, ch);
    assert.deepEqual(["constructor", "__proto__", "toString"].map((k) => [Object.hasOwn(d4b.glossary, k) && d4b.glossary[k],
      Object.hasOwn(d4b.names.set, k) && d4b.names.set[k].tr]), [["콘", "콘"], ["프", "프"], ["투", "투"]]);
    if (history) {
      // a names change that also changes lines: one step per changed page, labelled "names"
      assert.equal((await edit(w, ch, { what: "names", edits: [{ page: "002", units: [{ id: 1, tr: "Kai said" }] }],
        names: { set: { Kai: "카이" } } })).ok, true);
      const d5 = await detail(w, ch);
      assert.deepEqual(d5.pages[1].hist.steps.map((s) => [s.who, s.what, s.n]), [["user", "names", 1]]);
      // ↶ on page 001 puts its line back (the multi-page edit's step is a step like any other)
      assert.equal((await edit(w, ch, { page: "001", history: "undo" })).ok, true);
      const d6 = await detail(w, ch);
      assert.equal(d6.pages[0].units[0].tr, "Made-up line 1.1");
      assert.deepEqual([d6.pages[0].hist.cursor, d6.pages[0].hist.redo], [0, true]);
    }
  });

  test(`${who}: every refusal of a multi-page edit by its code; the project stays as it was (note_code edit_failed)`, async () => {
    const { w, ch } = await ready({ history });
    const line = (page, u) => ({ page, units: [u] });
    const ok1 = line("001", { id: 1, tr: "x" });
    const many = (n) => Array.from({ length: n }, (_, i) => line(`p${i}`, { id: 1, tr: "x" }));
    const cases = [
      ["a page outside the project", { edits: [line("009", { id: 1, tr: "x" })] }, "no_such_page"],
      ["edits with page", { edits: [ok1], page: "001" }, "bad_task"],
      ["edits with units", { edits: [ok1], units: [] }, "bad_task"],
      ["edits with history", { edits: [ok1], history: "undo" }, "bad_task"],
      ["edits with panels", { edits: [ok1], panels: [] }, "bad_task"],
      ["another who", { edits: [ok1], who: "robot" }, "bad_task"],
      ["a path-like page name", { edits: [line("../001", { id: 1, tr: "x" })] }, "bad_edit"],
      ["a page name with a slash", { edits: [line("a/b", { id: 1, tr: "x" })] }, "bad_edit"],
      ["a page as a number", { edits: [line(1, { id: 1, tr: "x" })] }, "bad_edit"],
      ["a page twice", { edits: [ok1, ok1] }, "bad_edit"],
      ["a tr that is a number", { edits: [line("001", { id: 1, tr: 7 })] }, "bad_edit"],
      ["a tr that is a list", { edits: [line("001", { id: 1, tr: ["x"] })] }, "bad_edit"],
      ["a blank tr", { edits: [line("001", { id: 1, tr: "  " })] }, "bad_edit"],
      ["a tr with a lone surrogate", { edits: [line("001", { id: 1, tr: "a\uD800b" })] }, "bad_edit"],
      ["a tr over 2000 characters", { edits: [line("001", { id: 1, tr: "x".repeat(2001) })] }, "bad_edit"],
      ["a was that is not text", { edits: [line("001", { id: 1, tr: "x", was: 3 })] }, "bad_edit"],
      ["a line not on the page", { edits: [line("001", { id: 99, tr: "x" })] }, "bad_edit"],
      ["a line twice", { edits: [{ page: "001", units: [{ id: 1, tr: "x" }, { id: 1, tr: "y" }] }] }, "bad_edit"],
      ["a negative line id", { edits: [line("001", { id: -1, tr: "x" })] }, "bad_edit"],
      ["a line with another key", { edits: [line("001", { id: 1, tr: "x", box: [1, 2, 3, 4] })] }, "bad_edit"],
      ["a page entry with another key", { edits: [{ ...ok1, what: "x" }] }, "bad_edit"],
      ["no lines on a page", { edits: [{ page: "001", units: [] }] }, "bad_edit"],
      ["501 pages", { edits: many(501) }, "bad_edit"],
      ["501 lines", { edits: [{ page: "001", units: Array.from({ length: 501 }, (_, i) => ({ id: i, tr: "x" })) }] }, "bad_edit"],
      ["another what", { edits: [ok1], what: "rewrite" }, "bad_edit"],
      ["edits not a list", { edits: { page: "001" } }, "bad_edit"],
      ["nothing to change", { edits: [] }, "bad_edit"],
      ["names with off", { edits: [], names: { off: ["Kai"] } }, "bad_edit"],
      ["names.set not an object", { edits: [], names: { set: ["Kai"] } }, "bad_edit"],
      ["a name on two lines", { edits: [], names: { set: { "Ka\ni": "x" } } }, "bad_edit"],
      ["a reading over 40 characters", { edits: [], names: { set: { Kai: "x".repeat(41) } } }, "bad_edit"],
      ["two names that trim to one", { edits: [], names: { set: { Kai: "a", " Kai": "b" } } }, "bad_edit"],
      ["401 names in one task", { edits: [], names: { set: Object.fromEntries(Array.from({ length: 401 }, (_, i) => [`n${i}`, "x"])) } }, "bad_edit"],
      ["201 names in the list", { edits: [], names: { set: Object.fromEntries(Array.from({ length: 201 }, (_, i) => [`n${i}`, "x"])) } }, "bad_edit"],
    ];
    const d0 = w.r2.objects.get(base(ch) + "detail.enc").bytes;
    const o0 = outs(w, ch);
    for (const [what, fields, code] of cases) {
      const run = await edit(w, ch, fields);
      assert.deepEqual([run.ok, run.code], [false, code], what);
      const st = status(w, ch);
      assert.deepEqual([st.state, st.n_done, st.note_code, st.error_code], ["done", 3, "edit_failed", code], what);
      assert.equal(Buffer.compare(Buffer.from(w.r2.objects.get(base(ch) + "detail.enc").bytes), Buffer.from(d0)), 0, `${what}: detail.enc as it was`);
      assert.deepEqual(outs(w, ch), o0, `${what}: no page lettered`);
    }
  });

  test(`${who}: the real job's text rules: two spellings of one name, Python's blank, a line id written 1.0`, async () => {
    const { w, ch } = await ready({ history });
    const refused = async (what, fields, o = {}) => {
      const run = await edit(w, ch, fields, o);
      assert.deepEqual([run.ok, run.code], [false, "bad_edit"], what);
      const st = status(w, ch);
      assert.deepEqual([st.state, st.note_code, st.error_code], ["done", "edit_failed", "bad_edit"], what);
    };
    // one name in two spellings (capitals, spaces) in one request, as the core's names.check
    await refused("capitals", { edits: [], names: { set: { "Made-up Twin": "a", "made-up twin": "b" } } });
    await refused("spaces", { edits: [], names: { set: { "Made-up Twin": "a", "Made-up　T win": "b" } } });
    // … and one the person's list holds already in another spelling (names.apply)
    assert.equal((await edit(w, ch, { edits: [], names: { set: { Kai: "카이" } } })).ok, true);
    await refused("a person's entry in another spelling", { edits: [], names: { set: { KAI: "까이" } } });
    // given back (""), "Kai" is the model's entry: the person's other spelling replaces it
    assert.equal((await edit(w, ch, { edits: [], names: { set: { Kai: "" } } })).ok, true);
    assert.equal((await edit(w, ch, { edits: [], names: { set: { KAI: "까이" } } })).ok, true);
    const d = await detail(w, ch);
    assert.deepEqual([Object.hasOwn(d.glossary, "Kai"), d.glossary.KAI, Object.keys(d.names.set)], [false, "까이", ["KAI"]]);
    // blank as Python's strip() sees it: U+001F is a space there, U+FEFF is not
    await refused("a line of U+001F only", { edits: [{ page: "001", units: [{ id: 1, tr: "\u001f" }] }] });
    assert.equal((await edit(w, ch, { edits: [{ page: "001", units: [{ id: 1, tr: "﻿" }] }] })).ok, true, "a line of U+FEFF only");
    assert.equal((await detail(w, ch)).pages[0].units[0].tr, "﻿");
    // a name trimmed as Python trims it: U+001C at its edge goes
    assert.equal((await edit(w, ch, { edits: [], names: { set: { "\u001cRen": "렌" } } })).ok, true);
    assert.equal((await detail(w, ch)).names.set.Ren.tr, "렌");
    // a line id written 1.0 (the page's JSON never has one): a float to the real job, refused
    const real = JSON.stringify;
    let envelope;
    JSON.stringify = (...a) => real(...a).replace('"id":424242', '"id":1.0');
    try { envelope = await sealFor(w, ch, "edit", { edits: [{ page: "001", units: [{ id: 424242, tr: "x" }] }] }); }
    finally { JSON.stringify = real; }
    await refused("a line id written 1.0", {}, { envelope });
    assert.deepEqual([floatIdIn('{"id":1e0}'), floatIdIn('{"id": 2}'), floatIdIn('{"tr":"\\"id\\": 1.0"}'), floatIdIn('{"\\u0069d":1.5}')],
      [true, false, false, true]);
  });

  test(`${who}: the lettering stops after the lines were written: they stay, the project fails (note_code edit_partial), ▶ Continue letters the pages`, async () => {
    const { w, ch } = await ready({ history });
    const o0 = outs(w, ch), st0 = status(w, ch);
    w.pipe.failLettering = 1;
    const run = await edit(w, ch, { edits: [{ page: "001", units: [{ id: 1, tr: "Written one" }] },
      { page: "003", units: [{ id: 2, tr: "Written three" }] }] });
    assert.deepEqual([run.ok, run.code], [false, "failed"]);
    const st = status(w, ch), d = await detail(w, ch);
    assert.deepEqual([st.state, st.error_code, st.note_code, st.rev > st0.rev, st.rev, st.n_done], ["failed", "failed", "edit_partial", true, d.rev, 3]);
    assert.deepEqual(trs(d), [["Written one", "Made-up line 1.2"], ["Made-up line 2.1", "Made-up line 2.2"], ["Made-up line 3.1", "Written three"]]);
    assert.deepEqual([d.pages.map((p) => !!p.relettering), d.redo, d.error, d.state],
      [[true, false, true], [{ page: "001", what: "letter" }, { page: "003", what: "letter" }], MANY_PARTIAL, "failed"]);
    assert.deepEqual(outs(w, ch), o0, "no page lettered");
    if (history) assert.deepEqual(d.pages.map((p) => p.hist?.n ?? 0), [1, 0, 1], "the steps of what was written stay");
    assert.equal((await edit(w, ch, {}, { action: "continue" })).ok, true);
    const d2 = await detail(w, ch), o2 = outs(w, ch);
    assert.deepEqual([status(w, ch).state, status(w, ch).note_code, d2.redo, d2.pages.map((p) => !!p.relettering), trs(d2)],
      ["done", "", [], [false, false, false], trs(d)]);
    assert.ok(o2[0] !== o0[0] && o2[1] === o0[1] && o2[2] !== o0[2], "▶ Continue lettered pages 001 and 003 only");
  });

  test(`${who}: a project that failed keeps its state and codes: a refusal changes nothing, a good edit letters its pages`, async () => {
    const { w, ch } = await ready({ history });
    w.pipe.failLettering = 1;
    await edit(w, ch, { edits: [{ page: "001", units: [{ id: 1, tr: "Written one" }] }] });
    const st0 = status(w, ch), b0 = detailBytes(w, ch);
    assert.deepEqual([st0.state, st0.error_code, st0.note_code], ["failed", "failed", "edit_partial"]);
    const page2 = (u) => ({ edits: [{ page: "002", units: [u] }] });
    for (const [what, fields, code] of [
      ["a page outside the project", { edits: [{ page: "009", units: [{ id: 1, tr: "x" }] }] }, "no_such_page"],
      ["a blank line", page2({ id: 1, tr: "  " }), "bad_edit"],
      ["a line not on the page", page2({ id: 99, tr: "x" }), "bad_edit"],
      ["a reading over 40 characters", { edits: [], names: { set: { Kai: "x".repeat(41) } } }, "bad_edit"],
      ["one name in two spellings", { edits: [], names: { set: { "Made-up Twin": "a", "made-up twin": "b" } } }, "bad_edit"],
      ["another who", { ...page2({ id: 1, tr: "x" }), who: "robot" }, "bad_task"],
      // 💾 Apply of one page, refused by the core before it writes (the real job's _edit)
      ["one page's edit: a page outside the project", { page: "009", units: [{ id: 1, tr: "x" }] }, "no_such_page"],
      ["one page's edit: a line not on the page", { page: "002", units: [{ id: 99, tr: "x" }] }, "bad_edit"]]) {
      const run = await edit(w, ch, fields);
      assert.deepEqual([run.ok, run.code], [false, code], what);
      const st = status(w, ch);
      assert.deepEqual([st.state, st.error_code, st.note_code, st.rev, st.n_done], [st0.state, st0.error_code, st0.note_code, st0.rev, st0.n_done], what);
      assert.ok(st.updated > st0.updated, `${what}: a new updated (the page learns that the task came back)`);
      assert.equal(Buffer.compare(detailBytes(w, ch), b0), 0, `${what}: detail.enc as it was`);
    }
    // a good edit of another page: lettered; the project stays failed with its code, page 001 still waits for ▶ Continue
    const o0 = outs(w, ch);
    assert.equal((await edit(w, ch, page2({ id: 2, tr: "Edited while failed" }))).ok, true);
    const st = status(w, ch), d = await detail(w, ch), o1 = outs(w, ch);
    assert.deepEqual([st.state, st.error_code, st.note_code, st.rev > st0.rev, d.state], ["failed", "failed", "", true, "failed"]);
    assert.deepEqual([d.redo, d.pages[1].units[1].tr, d.pages.map((p) => !!p.relettering)],
      [[{ page: "001", what: "letter" }], "Edited while failed", [true, false, false]]);
    assert.ok(o1[0] === o0[0] && o1[1] !== o0[1] && o1[2] === o0[2], "only page 002 lettered");
  });

  test(`${who}: a hand-framed line's edit {id, box, px} keeps its px and box`, async () => {
    const { w, ch } = await ready({ history });
    const box = [40, 60, 420, 300];
    assert.equal((await edit(w, ch, { page: "001", units: [{ id: 1, box, px: 31 }] })).ok, true);
    const u = (await detail(w, ch)).pages[0].units[0];
    assert.deepEqual([u.box, u.px, u.tr], [box, 31, "Made-up line 1.1"]);
    // a later text edit of the line leaves both as they are
    assert.equal((await edit(w, ch, { page: "001", units: [{ id: 1, tr: "Framed" }] })).ok, true);
    const u2 = (await detail(w, ch)).pages[0].units[0];
    assert.deepEqual([u2.box, u2.px, u2.tr], [box, 31, "Framed"]);
  });
}
