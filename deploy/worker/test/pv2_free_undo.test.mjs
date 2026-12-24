// SPDX-License-Identifier: AGPL-3.0-only
// Pricing v2, ↶ / ↷ (CONTRACT §5.2 "The free group"; deploy/pipeline.py _box_swap / _Bill.fix_gate; web/box_cloud.js
// boxFree): the page sends it without a fix, the Worker takes it holding
// nothing (a fix is optional: src/projects.js fixHold 0), the GPU job moves it counting nothing, and nothing is charged,
// also where it letters the page again (no saved copy). A fix sent with it all the same (an older page) is held and
// comes back whole. The GPU job is the model of testlib/box_gpu.mjs. Made-up projects only.
import "../testlib/webcrypto.mjs";
import { test } from "node:test";
import assert from "node:assert/strict";
import { makeWorld, newProject, sendTask, sealFor, pics, USER } from "../testlib/world.mjs";
import { BoxGpu } from "../testlib/box_gpu.mjs";

const V2 = { BOX_BILLING: "1", PRICE_LIST: "2", FREE_CREDITS_PER_MONTH: "3000" };
const job = (w, id) => w.supa.tables.jobs.find((j) => j.id === id);
const held = (w, id) => (job(w, id) ? job(w, id).free_held + job(w, id).paid_held : 0);
const used = (w, id) => (job(w, id) ? job(w, id).free_used + job(w, id).paid_used : 0);
const detail = async (w, ch) => (await w.call("GET", `/api/projects/${ch.id}`)).data;
const PAGES = [{ t: 2, s: 0 }, { t: 2, s: 0 }];
const JOB = 2 * 3 + 4 * 2 + 80;
const UNDO = { page: "001", history: "undo", step: "s0002" };

async function lettered(w) {
  const ch = await newProject(w, { files: pics(PAGES.length), options: { src: "ja", dst: "ko" } });
  assert.ok(ch.id, JSON.stringify(ch.create && ch.create.data));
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
async function edit(w, ch, fields, fix) {
  const sealed = fix ? { ...fields, fix_ok: { p: fix.p, b: fix.b } } : fields;
  const envelope = await sealFor(w, ch, "edit", sealed);
  return w.call("POST", `/api/projects/${ch.id}/edit`, { body: { envelope, ...(fix ? { fix } : {}) } });
}

test("↶ of an added box from its undo record: sent without a fix, nothing held, nothing charged; ↷ the same", async () => {
  const w = await makeWorld({ env: V2 });
  const { ch, gpu } = await lettered(w);
  assert.equal(used(w, ch.id), JOB);
  for (const fields of [UNDO, { page: "001", history: "redo", step: "s0002" }, { page: "001", history: "undo", who: "agent" }]) {
    const r = await edit(w, ch, fields, null);
    assert.equal(r.status, 200, JSON.stringify(r.data));
    const t = w.modal.tasks.at(-1);
    assert.deepEqual([t.bx, "fix" in t, held(w, ch.id)], [2, false, 0], "taken without a fix, holding nothing");
    await gpu.run(t);   // (the GPU job moves it from the record: no fix of its own)
    const d = await detail(w, ch);
    assert.deepEqual([d.state, d.error_code || "", used(w, ch.id), held(w, ch.id)], ["done", "", JOB, 0]);
  }
});

test("a fix sent with a ↶ (an older page) is held and comes back whole, also where the page is lettered again; without one the same, free", async () => {
  const w = await makeWorld({ env: V2 });
  const { ch, gpu } = await lettered(w);
  const fix = { p: 1, b: 5, credits: 40 + 3 + 10 };
  assert.equal((await edit(w, ch, UNDO, fix)).status, 200);
  const t = w.modal.tasks.at(-1);
  assert.deepEqual([t.fix, held(w, ch.id)], [fix, 53]);
  await gpu.run(t, { free: true });   // (the GPU job puts the page back: it counts no fix)
  let d = await detail(w, ch);
  assert.deepEqual([d.state, used(w, ch.id), held(w, ch.id)], ["done", JOB, 0]);
  // no saved copy of the page any more: the GPU job letters it, and there is no price for it, asked or not
  assert.equal((await edit(w, ch, UNDO, null)).status, 200);
  await gpu.run(undefined, { free: true, fix: { p: 1, b: 4 } });
  d = await detail(w, ch);
  assert.deepEqual([d.state, d.error_code || "", used(w, ch.id), held(w, ch.id)], ["done", "", JOB, 0]);
  assert.equal((await edit(w, ch, UNDO, { p: 1, b: 4, credits: 51 })).status, 200);
  await gpu.run(undefined, { free: true, fix: { p: 1, b: 4 } });
  d = await detail(w, ch);
  assert.deepEqual([d.state, used(w, ch.id), held(w, ch.id)], ["done", JOB, 0]);
});
