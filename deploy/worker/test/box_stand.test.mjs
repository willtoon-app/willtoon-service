// SPDX-License-Identifier: AGPL-3.0-only
// The box rule in the stand's GPU job (BOX_BILLING=1; testlib/pipeline_box.mjs in the Worker tests' FakePipeline and
// the stand's HistoryPipeline, deploy/devstand/history_pipe.mjs): what deploy/pipeline.py promises the Worker and the
// page, end to end through the Worker. A start rests at its quote with nothing lettered; a confirm with the shown
// numbers letters and bills them; a sealed quote that is not the clear one changes nothing (quote_changed); the limit's
// own confirm; the first 3 added boxes of a page free, the 4th refused without a price and taken with the shown one; a
// paid box sent twice billed once; ↶ / ↷ of a paid box never bill again (HistoryPipeline); a page with nothing to
// translate translated again: refused (no_text), the whole hold back. Made-up projects only.
import "../testlib/webcrypto.mjs";
import { test } from "node:test";
import assert from "node:assert/strict";
import { makeWorld, newProject, sendTask, sealFor, runLastTask, shownNext, pics, WT, USER } from "../testlib/world.mjs";
import { HistoryPipeline } from "../../devstand/history_pipe.mjs";
import { FREE_ADD } from "../testlib/pipeline_box.mjs";

const ON = { BOX_BILLING: "1" };
let seq = 57000;
// list 2's setup makes the first job dearer than the 100 free credits of a new account: bought credits pay the rest
const buy = (w, n) => w.supa.tables.credits_ledger.push({ id: ++seq, user_id: USER, delta: n, reason: "purchase:polar",
  ref: `polar:ord_${seq}`, lot: `polar:ord_${seq}`, job_id: null, created_at: new Date(w.now).toISOString() });
const job = (w, id) => w.supa.tables.jobs.find((j) => j.id === id);
const held = (w, id) => (job(w, id) ? job(w, id).free_held + job(w, id).paid_held : 0);
const used = (w, id) => (job(w, id) ? job(w, id).free_used + job(w, id).paid_used : 0);
const check = (w, free = 100) => w.supa._billingCheck({ p_free_per_month: free, p_since: "2026-11-01T00:00:00.000Z", p_keep_days: 14, p_read: 3, p_box: 2 });
const view = async (w, ch) => (await w.call("GET", `/api/projects/${ch.id}`)).data;
const base = (ch) => `ch/${USER}/${ch.id}/`;
const sealed = (w, ch) => WT.decryptJSON(ch.ck, w.r2.objects.get(base(ch) + "detail.enc").bytes, { job: ch.id, name: "detail.enc" });
const status = (w, ch) => JSON.parse(new TextDecoder().decode(w.r2.objects.get(base(ch) + "status.json").bytes));
const drawn = (w, ch) => [...w.r2.objects.keys()].filter((k) => k.startsWith(base(ch) + "out/") && k.endsWith(".png")).length;
// each page's bx, its fh / lh (the ids of the added boxes that hold a free place / of the lines that hold a confirmed
// place) as how many
const numbers = async (w, ch) => (await sealed(w, ch)).pages.map((p) => (p.bx && Array.isArray(p.bx.fh)
  ? { ...p.bx, fh: p.bx.fh.length, lh: Array.isArray(p.bx.lh) ? p.bx.lh.length : p.bx.lh } : p.bx));
const shownHold = (box, k) => Math.max(0, Math.ceil((box.extra.base + box.extra.per * k) / 100) - box.credits);
const ADD = (i) => ({ page: "001", addbox: { box: [20 + 10 * i, 30, 140, 90], tr: "made-up" } });
const PIPES = [["FakePipeline", false], ["HistoryPipeline", true]];
async function world(history, env = ON) {
  const w = await makeWorld({ env });
  buy(w, 200);
  if (history) w.pipe = new HistoryPipeline({ r2: w.r2, keys: [w.pipeKey], nowS: () => w.now / 1000 });
  return w;
}
async function started(w, pages = 2, auto = 0) {
  const ch = await newProject(w, { files: pics(pages), options: { src: "ja", dst: "ko" } });
  assert.ok(ch.id, JSON.stringify(ch.create && ch.create.data));
  const s = auto ? await w.call("POST", `/api/projects/${ch.id}/start`, { body: {   // (the limit: quote_auto sealed and clear)
    envelope: await sealFor(w, ch, "start", { title: "made-up", quote_auto: auto }), next: await shownNext(w, ch), quote_auto: auto } })
    : await sendTask(w, ch, "start", { title: "made-up" });
  assert.equal(s.status, 200, JSON.stringify(s.data));
  assert.equal(w.modal.tasks.at(-1).bx, 2, "the Worker marks the task bx: 2 (price list 2)");
  await runLastTask(w);
  return ch;
}
async function confirm(w, ch, sealedQuote = null) {
  const q = (await view(w, ch)).box.quote;
  assert.ok(q, "a quote is shown");
  const r = await w.call("POST", `/api/projects/${ch.id}/resume`,
    { body: { envelope: await sealFor(w, ch, "continue", { quote_ok: sealedQuote || { n: q.n, a: q.a } }), quote: { n: q.n, a: q.a, credits: q.credits } } });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  await runLastTask(w);
  return q;
}
/** An edit with a clear `extra` beside its envelope (extra undefined: a plain edit), run by the stand's pipeline. */
async function edit(w, ch, fields, extra, envelope = null) {
  w.advance(5);
  const s = extra && Number.isSafeInteger(extra.n) ? { ...fields, extra_ok: { n: extra.n } } : fields;
  const env = envelope || (await sealFor(w, ch, "edit", s));
  const r = await w.call("POST", `/api/projects/${ch.id}/edit`, { body: { envelope: env, ...(extra !== undefined ? { extra } : {}) } });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  const t = w.modal.tasks.at(-1);
  await runLastTask(w);
  return t;
}

for (const [name, history] of PIPES) {
  test(`${name}: a start rests at its quote with nothing lettered; the confirm letters and bills what it showed`, async () => {
    const w = await world(history);
    const ch = await started(w);
    let st = status(w, ch), d = await view(w, ch);
    const of = (await numbers(w, ch)).map((b) => b.of);
    assert.deepEqual([st.state, st.note_code, drawn(w, ch)], ["awaiting", "quote", 0]);
    assert.deepEqual((await numbers(w, ch)), of.map((n) => ({ ok: 0, hand: 0, of: n, fu: 0, fh: 0, lu: 0, lh: 0 })), "each page: nothing confirmed, its boxes");
    assert.ok(of.every((n) => n > 0));
    const boxes = of.reduce((a, b) => a + b, 0);
    assert.deepEqual([d.box.quote.n, d.box.quote.credits, used(w, ch.id)], [boxes, 2 * boxes, 80 + 3 * of.length], "the reading billed (3 a page + the 80 setup), 2 a box quoted");
    const q = await confirm(w, ch);
    st = status(w, ch); d = await view(w, ch);
    assert.deepEqual([st.state, st.note_code, st.error_code, drawn(w, ch)], ["done", "", "", of.length]);
    assert.deepEqual((await numbers(w, ch)), of.map((n) => ({ ok: n, hand: 0, of: n, fu: 0, fh: 0, lu: n, lh: n })), "every box confirmed");
    assert.deepEqual([st.bx.ok.app, st.bx.n.app, d.box.credits, used(w, ch.id), held(w, ch.id)], [boxes, boxes, 80 + 3 * of.length + q.credits, 80 + 3 * of.length + q.credits, 0]);
    assert.equal(check(w).ok, true, JSON.stringify(check(w)));
  });

  test(`${name}: a sealed quote that is not the clear one changes nothing (quote_changed); the limit's own confirm`, async () => {
    const w = await world(history);
    const ch = await started(w);
    const q0 = (await view(w, ch)).box.quote;
    await confirm(w, ch, { n: q0.n + 1, a: q0.a });
    const st = status(w, ch);
    assert.deepEqual([st.state, st.note_code, st.error_code, drawn(w, ch), st.bx.ok.app, st.bx.n.app], ["awaiting", "quote", "quote_changed", 0, 0, 0]);
    await view(w, ch);   // (the Worker settles when it reads the status)
    assert.deepEqual([used(w, ch.id), held(w, ch.id)], [86, 0], "only the reading billed, the confirm's hold back");
    // numbers that are not the project's own reach the GPU job only if the project changed after the Worker's check: the
    // job's own count refuses them (sealed and clear the same here), nothing changes
    const t0 = w.modal.tasks.at(-1), q1 = { n: q0.n + 1, a: q0.a };
    w.advance(5);
    await w.pipe.run({ ...t0, action: "continue", envelope: await sealFor(w, ch, "continue", { quote_ok: q1 }), quote: { ...q1, credits: q0.credits + 1 } });
    const st1 = status(w, ch);
    assert.deepEqual([w.pipe.runs.at(-1).action, st1.state, st1.note_code, st1.error_code, drawn(w, ch), st1.bx.ok.app], ["continue", "awaiting", "quote", "quote_changed", 0, 0]);
    await confirm(w, ch);
    assert.deepEqual([status(w, ch).state, drawn(w, ch)], ["done", 2]);
    // the limit: a start that costs no more than it confirms itself
    assert.equal((await w.call("PUT", "/api/settings", { body: { form: { quote_limit: 1000 } } })).status, 200);
    const c2 = await started(w, 2, 1000);
    const st2 = status(w, c2), d2 = await view(w, c2);
    assert.deepEqual([st2.state, st2.note_code, drawn(w, c2)], ["done", "", 2], "the limit confirmed the quote itself");
    assert.equal(used(w, c2.id), d2.box.credits);
    assert.equal(check(w).ok, true, JSON.stringify(check(w)));
  });

  test(`${name}: 3 added boxes free, the 4th refused without a price and taken with the shown one, billed once`, async () => {
    const w = await world(history);
    const ch = await started(w);
    await confirm(w, ch);
    let d = await view(w, ch);
    const c0 = d.box.credits, ok0 = (await numbers(w, ch))[0].ok, n0 = status(w, ch).bx.n.app;
    for (let k = 1; k <= FREE_ADD; k++) {
      await edit(w, ch, ADD(k));
      d = await view(w, ch);
      assert.deepEqual([d.state, d.error_code, d.box.credits, used(w, ch.id), (await numbers(w, ch))[0]], ["done", "", c0, c0, { ok: ok0, hand: k, of: ok0 + k, fu: k, fh: k, lu: ok0, lh: ok0 }], `free box ${k}`);
      assert.equal(status(w, ch).bx.n.app, n0, `free box ${k}: the job bills no added box within the room`);
    }
    await edit(w, ch, ADD(4));
    d = await view(w, ch);
    assert.deepEqual([d.state, d.note_code, d.error_code, d.box.credits, (await numbers(w, ch))[0]], ["done", "edit_failed", "quote_needed", c0, { ok: ok0, hand: 3, of: ok0 + 3, fu: 3, fh: 3, lu: ok0, lh: ok0 }]);
    // a clear price beside an envelope that seals none: refused before anything is read (bad_task), the hold back
    await edit(w, ch, ADD(4), { n: 1, credits: shownHold(d.box, 1) }, await sealFor(w, ch, "edit", ADD(4)));
    d = await view(w, ch);
    assert.deepEqual([d.state, d.note_code, d.error_code, d.box.credits, used(w, ch.id), held(w, ch.id), (await numbers(w, ch))[0]],
      ["done", "edit_failed", "bad_task", c0, c0, 0, { ok: ok0, hand: 3, of: ok0 + 3, fu: 3, fh: 3, lu: ok0, lh: ok0 }]);
    const t = await edit(w, ch, ADD(4), { n: 1, credits: shownHold(d.box, 1) });
    assert.deepEqual(t.extra, { n: 1, credits: 2 });
    d = await view(w, ch);
    assert.deepEqual([d.state, d.error_code, d.box.credits, used(w, ch.id), held(w, ch.id), (await numbers(w, ch))[0]],
      ["done", "", c0 + 2, c0 + 2, 0, { ok: ok0 + 1, hand: 4, of: ok0 + 4, fu: 3, fh: 3, lu: ok0 + 1, lh: ok0 + 1 }]);
    // the same paid task delivered again: its box is not added twice nor billed twice
    w.advance(5);
    await w.pipe.run(t);
    d = await view(w, ch);
    assert.equal(d.box.credits, c0 + 2, "billed once");
    assert.equal(check(w).ok, true, JSON.stringify(check(w)));
  });
}

for (const [name, history] of PIPES) {
  test(`${name}: a page with nothing to translate, translated again: no_text, the whole hold back; in a list only the other page is done`, async () => {
    const w = await world(history);
    const ch = await started(w);
    await confirm(w, ch);
    await view(w, ch);
    const task = async (route, fields, p, b) => {
      w.advance(5);
      const r = await w.call("POST", `/api/projects/${ch.id}/${route}`, { body: { envelope: await sealFor(w, ch, route, { ...fields, fix_ok: { p, b } }), fix: { p, b, credits: 40 + 3 * p + 2 * b } } });
      assert.equal(r.status, 200, JSON.stringify(r.data));
      const holds = held(w, ch.id);
      await runLastTask(w);
      return [holds, await view(w, ch)];
    };
    // both lines of the first page: no original text, words a person typed
    await task("edit", { page: "001", units: [1, 2].map((id) => ({ id, src: "", tr: "made-up typed" })) }, 1, 2);
    const page = async (i) => (await sealed(w, ch)).pages[i];
    const c0 = used(w, ch.id), was = await page(0), next = await page(1);
    assert.ok(was.done && next.done && was.units.every((u) => u.src === "" && u.tr === "made-up typed"));
    for (const what of [{ page: "001" }, { pages: ["001"] }]) {
      const [holds, d] = await task("redo", { ...what, what: "translate" }, 1, 2);
      assert.deepEqual([holds, d.state, d.note_code, d.error_code, used(w, ch.id), held(w, ch.id)], [47, "done", "redo_failed", "no_text", c0, 0], JSON.stringify(what));
      assert.deepEqual(await page(0), was, "the page is as it was");
    }
    // one of its lines, alone and in an edit of several pages; beside another page's line that one alone is done
    const again = (p, id = 1) => ({ page: p, units: [{ id, retranslate: true, hint: "made-up wish" }] });
    for (const what of [again("001"), { edits: [again("001", 2)], what: "edit" }]) {
      const [holds, d] = await task("edit", what, 1, 2);
      assert.deepEqual([holds, d.state, d.note_code, d.error_code, used(w, ch.id), held(w, ch.id)], [47, "done", "edit_failed", "no_text", c0, 0], JSON.stringify(what));
      assert.deepEqual(await page(0), was, "the page is as it was");
    }
    const [, e] = await task("edit", { edits: [again("001"), again("002")], what: "edit" }, 1, 2), line = await page(1);
    assert.deepEqual([e.state, e.error_code, used(w, ch.id), held(w, ch.id)], ["done", "", c0 + 47, 0], "the other page's line alone: its own price");
    assert.deepEqual([await page(0), line.units[0].tr, line.units[1].tr], [was, next.units[0].tr + " (again)", next.units[1].tr]);
    const [, d] = await task("redo", { pages: ["001", "002"], what: "translate" }, 1, 2);
    assert.deepEqual([d.state, d.error_code, used(w, ch.id), held(w, ch.id)], ["done", "", c0 + 94, 0], "the other page alone: its own price");
    assert.deepEqual(await page(0), was);
    assert.deepEqual((await page(1)).units.map((u) => u.tr), line.units.map((u) => u.tr + " (again)"));
    assert.equal(check(w).ok, true, JSON.stringify(check(w)));
  });
}

test("HistoryPipeline: ↶ and ↷ of a paid added box never bill again (the record's counts never fall)", async () => {
  const w = await world(true);
  const ch = await started(w);
  await confirm(w, ch);
  for (let k = 1; k <= FREE_ADD; k++) await edit(w, ch, ADD(k));
  let d = await view(w, ch);
  await edit(w, ch, ADD(4), { n: 1, credits: shownHold(d.box, 1) });
  d = await view(w, ch);
  const c1 = d.box.credits, n1 = (await numbers(w, ch))[0];
  await edit(w, ch, { page: "001", history: "undo" });
  d = await view(w, ch);
  assert.deepEqual([d.state, d.error_code, d.box.credits, (await numbers(w, ch))[0]], ["done", "", c1, { ...n1, hand: 3, of: n1.of - 1, lh: n1.lh - 1 }],
    "↶ takes the box away, the bill stays (it held no free place; its confirmed place stays used: lu as it was)");
  await edit(w, ch, { page: "001", history: "redo" });
  d = await view(w, ch);
  assert.deepEqual([d.state, d.error_code, d.box.credits, used(w, ch.id), (await numbers(w, ch))[0]], ["done", "", c1, c1, n1], "↷ brings it back, not billed again");
  assert.equal(check(w).ok, true, JSON.stringify(check(w)));
});

test("HistoryPipeline: ↶ of a paid added box keeps its confirmed place used: a new box after it is paid again", async () => {
  const w = await world(true);
  const ch = await started(w);
  await confirm(w, ch);
  for (let k = 1; k <= FREE_ADD; k++) await edit(w, ch, ADD(k));
  let d = await view(w, ch);
  await edit(w, ch, ADD(4), { n: 1, credits: shownHold(d.box, 1) });
  d = await view(w, ch);
  const c1 = d.box.credits, n1 = (await numbers(w, ch))[0];
  await edit(w, ch, { page: "001", history: "undo" });
  await edit(w, ch, ADD(5));
  d = await view(w, ch);
  assert.deepEqual([d.note_code, d.error_code, d.box.credits, (await numbers(w, ch))[0]],
    ["edit_failed", "quote_needed", c1, { ...n1, hand: 3, of: n1.of - 1, lh: n1.lh - 1 }],
    "a new box where the paid one was: refused without a price (on 3713ead + FREEADD free: the paid place refilled)");
  await edit(w, ch, ADD(5), { n: 1, credits: shownHold(d.box, 1) });
  d = await view(w, ch);
  assert.deepEqual([d.error_code, d.box.credits, used(w, ch.id), (await numbers(w, ch))[0]],
    ["", c1 + 2, c1 + 2, { ...n1, ok: n1.ok + 1, lu: n1.lu + 1 }], "with its price: lettered and billed, a place of its own");
  assert.equal(check(w).ok, true, JSON.stringify(check(w)));
});

test("HistoryPipeline: ↶ of boxes just added gives their free places back, 3 times a page; ↷ takes place and giving back again", async () => {
  const w = await world(true);
  const ch = await started(w);
  await confirm(w, ch);
  let d = await view(w, ch);
  const c0 = d.box.credits, ok0 = (await numbers(w, ch))[0].ok;
  for (let k = 1; k <= FREE_ADD; k++) await edit(w, ch, ADD(k));
  for (let k = 1; k <= FREE_ADD; k++) await edit(w, ch, { page: "001", history: "undo" });
  d = await view(w, ch);
  assert.deepEqual([d.state, d.error_code, d.box.credits, (await numbers(w, ch))[0]], ["done", "", c0, { ok: ok0, hand: 0, of: ok0, fu: 0, fh: 0, lu: ok0, lh: ok0 }],
    "↶ ↶ ↶: the boxes go, their places are free again");
  await edit(w, ch, { page: "001", history: "redo" });
  d = await view(w, ch);
  assert.deepEqual([d.error_code, d.box.credits, (await numbers(w, ch))[0]], ["", c0, { ok: ok0, hand: 1, of: ok0 + 1, fu: 1, fh: 1, lu: ok0, lh: ok0 }],
    "↷ the same box back: free, it holds its place again");
  await edit(w, ch, { page: "001", history: "undo" });   // (the third giving back once more: ↷ had taken it again)
  for (let k = 5; k < 5 + FREE_ADD; k++) await edit(w, ch, ADD(k));
  d = await view(w, ch);
  assert.deepEqual([d.error_code, d.box.credits, (await numbers(w, ch))[0]], ["", c0, { ok: ok0, hand: 3, of: ok0 + 3, fu: 3, fh: 3, lu: ok0, lh: ok0 }],
    "three new boxes in the places given back: free");
  await edit(w, ch, { page: "001", history: "undo" });
  d = await view(w, ch);
  assert.deepEqual([d.error_code, d.box.credits, (await numbers(w, ch))[0]], ["", c0, { ok: ok0, hand: 2, of: ok0 + 2, fu: 3, fh: 2, lu: ok0, lh: ok0 }],
    "a fourth giving back on this page: the ↶ is free, the place stays used");
  await edit(w, ch, ADD(9));
  d = await view(w, ch);
  assert.deepEqual([d.note_code, d.error_code, d.box.credits], ["edit_failed", "quote_needed", c0], "... so the next new box has a price (refused without one)");
  await edit(w, ch, ADD(9), { n: 1, credits: shownHold(d.box, 1) });
  d = await view(w, ch);
  assert.deepEqual([d.error_code, d.box.credits, (await numbers(w, ch))[0]], ["", c0 + 2, { ok: ok0 + 1, hand: 3, of: ok0 + 3, fu: 3, fh: 2, lu: ok0 + 1, lh: ok0 + 1 }],
    "with its price (2 credits): lettered and billed");
  assert.equal(check(w).ok, true, JSON.stringify(check(w)));
});
