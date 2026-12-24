// SPDX-License-Identifier: AGPL-3.0-only
// Reproduction: two ways a hold the person agreed to is released while its task runs anyway. The task's work is
// then billed by no hold (projects.js boxCharge "rose": alarm, nothing charged now), and B2's path takes it with the next
// paid step under another label.
//   B3a  the GPU start endpoint spawned the task but its answer was lost (modal_app.py start: spawn, then answer; a reset
//        connection / proxy timeout): modal.js sendTask throws translator_unreachable -> boxTask 1250-1253 settleNothing +
//        unmark: the hold comes back at once and the row is not busy, while the spawned task letters.
//   B3b  a read that began before another call's hold settles that newer hold: afterRead 261-265 settleHeld (not idle)
//        with the counts it read before; schema.sql settle_credits has no "which hold" parameter.
// Made-up projects only.
import "../testlib/webcrypto.mjs";
import { test } from "node:test";
import assert from "node:assert/strict";
import { makeWorld, newProject, sendTask, sealFor, pics, USER } from "../testlib/world.mjs";
import { BoxGpu } from "../testlib/box_gpu.mjs";

const ON = { BOX_BILLING: "1" };
let seq = 51000;
// list 2's setup makes the first job dearer than the 100 free credits of a new account: bought credits pay the rest
const buy = (w, n) => w.supa.tables.credits_ledger.push({ id: ++seq, user_id: USER, delta: n, reason: "purchase:polar",
  ref: `polar:ord_${seq}`, lot: `polar:ord_${seq}`, job_id: null, created_at: new Date(w.now).toISOString() });
const job = (w, id) => w.supa.tables.jobs.find((j) => j.id === id);
const used = (w, id) => job(w, id).free_used + job(w, id).paid_used;
const row = (w, id) => w.r2.json(`u/${USER}/jobs.json`).find((r) => r.id === id);
const detail = async (w, ch) => (await w.call("GET", `/api/projects/${ch.id}`)).data;
const UNKEEP = { page: "001", units: [{ id: 9, keep: false, tr: "made-up" }] };
async function quiet(fn) {
  const logs = [];
  const saved = console.error;
  console.error = (...a) => logs.push(a.join(" "));
  try {
    await fn();
  } finally {
    console.error = saved;
  }
  return logs;
}
async function atQuote(w, pages) {
  const ch = await newProject(w, { files: pics(pages.length), options: { src: "ja", dst: "ko" } });
  assert.equal((await sendTask(w, ch, "start", { title: "made-up" })).status, 200);
  const gpu = new BoxGpu(w, ch, pages);
  await gpu.run();
  return { ch, gpu, q: (await detail(w, ch)).box.quote };
}
const confirmBody = async (w, ch, q) => ({ envelope: await sealFor(w, ch, "continue", { quote: { n: q.n, a: q.a } }),
  quote: { n: q.n, a: q.a, credits: q.credits } });

test("B3a: the start endpoint took the confirm but its answer was lost - the hold of 18 comes back, the 9 boxes are lettered for nothing held", async () => {
  const w = await makeWorld({ env: ON });
  buy(w, 100);
  const { ch, gpu, q } = await atQuote(w, [{ t: 4, s: 0 }, { t: 5, s: 0 }]);   // reading 6 + 80 setup, then 9 boxes x 2
  assert.deepEqual([q.credits, used(w, ch.id)], [18, 86]);
  const spawn = w.modal.handle.bind(w.modal);
  w.modal.handle = async (u, init) => {   // spawned, then the connection drops before the answer
    await spawn(u, init);
    throw new TypeError("network connection lost");
  };
  const r = await w.call("POST", `/api/projects/${ch.id}/resume`, { body: await confirmBody(w, ch, q) });
  w.modal.handle = spawn;
  console.log("B3a: the confirm's answer:", r.status, r.data && r.data.code, "; ledger:", JSON.stringify({ status: job(w, ch.id).status, used: used(w, ch.id) }),
    "; row held:", row(w, ch.id).held);
  // the spawned task runs: the GPU job letters the confirmed boxes
  await gpu.run(w.modal.tasks.at(-1));
  let d;
  const logs = await quiet(async () => { d = await detail(w, ch); });
  console.log("B3a: after the run:", JSON.stringify({ state: d.state, credits_shown: d.box.credits, used: used(w, ch.id), alarms: logs.filter((l) => l.includes("alarm")) }));
  assert.equal(d.state, "done");
  assert.equal(used(w, ch.id), 104, `the 9 confirmed boxes were lettered, the ledger charged ${used(w, ch.id) - 86} of them`);
});

test("B3b: a read that saw the old hold settles the paid edit's new hold - released while its task runs", async () => {
  const w = await makeWorld({ env: ON });
  buy(w, 100);
  const { ch, gpu, q } = await atQuote(w, [{ t: 4, s: 0, kept: 1 }, { t: 5, s: 0 }]);
  assert.equal((await w.call("POST", `/api/projects/${ch.id}/resume`, { body: await confirmBody(w, ch, q) })).status, 200);
  await gpu.run();   // done; nobody has read the project since, so its hold is still open
  assert.equal(job(w, ch.id).status, "held");
  // tab B (or the agent's page) sends a paid edit of 1 box while tab A's poll is between its read and its settle
  const envB = await sealFor(w, ch, "edit", { ...UNKEEP, extra_ok: { n: 1 } });
  let b = null;
  w.supa.beforeRpc = async (table) => {
    if (table !== "rpc/settle_credits" || b) return;
    b = "running";   // (B's own settle of the old hold comes through here too: let it pass)
    b = await w.call("POST", `/api/projects/${ch.id}/edit`, { body: { envelope: envB, extra: { n: 1, credits: 2 } } });
  };
  await detail(w, ch);   // tab A
  w.supa.beforeRpc = null;
  assert.equal(b.status, 200, JSON.stringify(b.data));
  console.log("B3b: B's answer:", JSON.stringify(b.data), "; ledger after A:", JSON.stringify({ status: job(w, ch.id).status, used: used(w, ch.id),
    paid_held: job(w, ch.id).paid_held, free_held: job(w, ch.id).free_held }), "; row held:", row(w, ch.id).held);
  await gpu.run(w.modal.tasks.at(-1), { unkeep: 0 });
  let d;
  const logs = await quiet(async () => { d = await detail(w, ch); });
  console.log("B3b: after the edit's run:", JSON.stringify({ state: d.state, credits_shown: d.box.credits, used: used(w, ch.id), alarms: logs.filter((l) => l.includes("alarm")) }));
  assert.equal(used(w, ch.id), 106, `the paid box was lettered; the ledger charged ${used(w, ch.id) - 104} for it`);
});
