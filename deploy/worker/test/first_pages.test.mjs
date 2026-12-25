// SPDX-License-Identifier: AGPL-3.0-only
// "Take the first … pages" of a longer file (options `first`, `first_out`; transapp/download.py First, web/firstpages.js):
// the project is priced, held and charged as one of that many pages, never more; the number is at most the plan's own;
// with fewer credits nothing starts and nothing is held; a page that does not know the option (one opened before it was
// there) is answered as ever. Made-up projects only.
import "../testlib/webcrypto.mjs";
import { test } from "node:test";
import assert from "node:assert/strict";
import { makeWorld, newProject, sendTask, sealFor, pics, USER } from "../testlib/world.mjs";
import { BoxGpu } from "../testlib/box_gpu.mjs";

const FREE = { BOX_BILLING: "1", FREE_CREDITS_PER_MONTH: "700", LIMIT_PAID_PAGES_PER_JOB: "500", PROJECT_FILE: "1" };
const PAIR = { src: "ja", dst: "ko" };
let seq = 95000;
const buy = (w, n) => w.supa.tables.credits_ledger.push({ id: ++seq, user_id: USER, delta: n, reason: "purchase:polar",
  ref: `polar:ord_${seq}`, lot: `polar:ord_${seq}`, job_id: null, created_at: new Date(w.now).toISOString() });
const job = (w, id) => w.supa.tables.jobs.find((j) => j.id === id);
const held = (w, id) => (job(w, id) ? job(w, id).free_held + job(w, id).paid_held : 0);
const arch = (n = 30) => [{ name: "c.cbz", bytes: new Uint8Array(n), kind: "archive" }];
const view = async (w, ch) => (await w.call("GET", `/api/projects/${ch.id}`)).data;
const said = (r) => [r.status, r.data.code];

test("a file of 137 pages on a plan of 20: priced, held, lettered and charged as 20", async () => {
  const w = await makeWorld({ env: FREE });
  const ch = await newProject(w, { files: arch(), pages: 20, options: { ...PAIR, first: 20 } });
  assert.equal(ch.create.status, 200, JSON.stringify(ch.create.data));
  assert.deepEqual(ch.create.data.start, { credits: 140, up_to: 20 });
  assert.equal((await sendTask(w, ch, "start", { title: "made-up" })).status, 200);
  const t = w.modal.tasks.at(-1);
  assert.deepEqual([t.options.first, "first_out" in t.options, t.max_pages, held(w, ch.id)], [20, false, 20, 140]);
  const gpu = new BoxGpu(w, ch, Array.from({ length: 20 }, () => ({ t: 8, s: 0 })), { whole: true });   // (what the GPU job took)
  await gpu.run();
  let d = await view(w, ch);
  assert.equal(d.note_code, "quote", JSON.stringify([d.state, d.error_code]));
  const q = d.box.quote, envelope = await sealFor(w, ch, "continue", { quote: { n: q.n, a: q.a } });
  assert.equal((await w.call("POST", `/api/projects/${ch.id}/resume`, { body: { envelope, quote: { n: q.n, a: q.a, credits: q.credits } } })).status, 200);
  await gpu.run();
  d = await view(w, ch);
  assert.deepEqual([d.state, d.box.credits, held(w, ch.id), d.options.first], ["done", 80 + 3 * 20 + 2 * 160, 0, 20]);
});

test("of 137 pictures only the first 20 are sent: a known count, the exact price; the others are named to the GPU job only as a number", async () => {
  const w = await makeWorld({ env: FREE });
  const ch = await newProject(w, { files: pics(20), options: { ...PAIR, first: 20, first_out: 117 } });
  assert.deepEqual(ch.create.data.start, { credits: 140, up_to: null });
  assert.equal((await sendTask(w, ch, "start", { title: "made-up" })).status, 200);
  const t = w.modal.tasks.at(-1);
  assert.deepEqual([t.options.first, t.options.first_out, t.max_pages, held(w, ch.id)], [20, 117, 20, 140]);
});

test("with the option or without it a start holds the same; a bought plan's number is its own", async () => {
  for (const [has, first, n, credits] of [[0, 20, 20, 140], [2300, 500, 500, 1580]]) {
    const holds = [];
    for (const options of [PAIR, { ...PAIR, first }]) {
      const w = await makeWorld({ env: FREE });
      if (has) buy(w, has);
      const ch = await newProject(w, { files: arch(), pages: n, options });
      assert.equal((await sendTask(w, ch, "start", { title: "made-up" })).status, 200);
      holds.push([ch.create.data.start, w.modal.tasks.at(-1).max_pages, held(w, ch.id)]);
    }
    assert.deepEqual(holds, Array(2).fill([{ credits, up_to: n }, n, credits]), JSON.stringify([has, first]));
  }
});

test("never more pages than the plan takes: neither by the option nor by the count beside it", async () => {
  const w = await makeWorld({ env: FREE });
  for (const [pages, options] of [[20, { ...PAIR, first: 21 }], [20, { ...PAIR, first: 500 }], [137, { ...PAIR, first: 20 }]]) {
    const r = (await newProject(w, { files: arch(), pages, options })).create;
    assert.deepEqual([...said(r), r.data.max], [413, "too_many_pages", 20], JSON.stringify([pages, options]));
  }
  assert.deepEqual([w.modal.tasks.length, (w.supa.tables.jobs || []).length], [0, 0]);
});

test("too few credits for the first pages: refused before anything is sent, nothing held, never cut shorter", async () => {
  const w = await makeWorld({ env: { ...FREE, FREE_CREDITS_PER_MONTH: "139" } });
  const r = (await newProject(w, { files: arch(), pages: 20, options: { ...PAIR, first: 20 } })).create;
  assert.deepEqual([...said(r), r.data.credits], [402, "not_enough_credits", 140]);
  assert.deepEqual([w.modal.tasks.length, (w.supa.tables.jobs || []).length], [0, 0]);
});

test("a page that does not know the option: answered as ever", async () => {
  const w = await makeWorld({ env: FREE });
  const long = (await newProject(w, { files: arch(), pages: 137, options: PAIR })).create;
  assert.deepEqual(said(long), [413, "too_many_pages"]);
  assert.deepEqual(said((await newProject(w, { files: pics(21), options: PAIR })).create), [413, "too_many_pages"]);
  const ch = await newProject(w, { files: arch(), pages: 12, options: PAIR });
  assert.equal((await sendTask(w, ch, "start", { title: "made-up" })).status, 200);
  const o = w.modal.tasks.at(-1).options;
  assert.deepEqual(["first" in o, "first_out" in o], [false, false]);
  // a longer file than its count said is still refused whole by the GPU job, free
  const gpu = new BoxGpu(w, ch, Array.from({ length: 25 }, () => ({ t: 8, s: 0 })), { whole: true });
  await gpu.run();
  const d = await view(w, ch);
  assert.deepEqual([d.state, d.error_code, d.box.credits, held(w, ch.id)], ["failed", "too_many_pages", 0, 0]);
});

test("anything but whole numbers: refused, and nothing is made; not with a project file", async () => {
  const w = await makeWorld({ env: FREE });
  for (const o of [{ first: 0 }, { first: -1 }, { first: 1.5 }, { first: "20" }, { first: true }, { first: null }, { first: [20] }, { first: 5001 },
    { first_out: 3 }, { first: 20, first_out: -1 }, { first: 20, first_out: "3" }, { first: 20, first_out: 100000 }])
    assert.deepEqual(said((await newProject(w, { files: arch(), pages: 1, options: { ...PAIR, ...o } })).create), [400, "bad_options"], JSON.stringify(o));
  assert.deepEqual(said((await newProject(w, { files: pics(3), options: { ...PAIR, first: 3 }, extra: { open: 1 } })).create), [400, "bad_options"]);
  assert.equal(w.modal.tasks.length, 0);
});
