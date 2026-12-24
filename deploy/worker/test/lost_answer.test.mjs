// SPDX-License-Identifier: AGPL-3.0-only
// A task whose answer was lost on its way is never paid twice (src/projects.js sentBefore / forgetEnvelope / giveClaim;
// the page's side: web/cloud.js cloudSend). The page sends the same envelope again; the Worker answers, before it looks
// at anything else, 409 envelope_reused with sent 1 = "it was taken", without sent = "it is on its way". A start or a task
// that was refused or not sent leaves no trace of its envelope: the same one is then taken as a new one. Made-up projects.
import "../testlib/webcrypto.mjs";
import { test } from "node:test";
import assert from "node:assert/strict";
import { makeWorld, newProject, startedProject, runLastTask, sendTask, sealFor, shownNext, pics, USER } from "../testlib/world.mjs";
import { BoxGpu } from "../testlib/box_gpu.mjs";

const V2 = { BOX_BILLING: "1", PRICE_LIST: "2", FREE_CREDITS_PER_MONTH: "3000" };
const PAGES = [{ t: 8, s: 1 }, { t: 5, s: 0 }, { t: 0, s: 2 }];
const JOB = 3 * 3 + 16 * 2 + 80;   // 3 pages, 16 boxes, the setup
const FIX = { p: 1, b: 8, credits: 40 + 3 + 16 };
const LINE = { page: "001", units: [{ id: 1, tr: "made-up" }] };
const ledger = (w, id) => w.supa.tables.jobs.filter((j) => j.id === id);
const held = (w, id) => ledger(w, id).reduce((n, j) => n + j.free_held + j.paid_held, 0);
const used = (w, id) => ledger(w, id).reduce((n, j) => n + j.free_used + j.paid_used, 0);
const row = (w, id) => w.r2.json(`u/${USER}/jobs.json`).find((r) => r.id === id);
const detail = async (w, ch) => (await w.call("GET", `/api/projects/${ch.id}`)).data;
const post = (w, ch, route, body) => w.call("POST", `/api/projects/${ch.id}/${route}`, { body });
const said = (r) => [r.status, r.data.code, r.data.sent];
const TAKEN = [409, "envelope_reused", 1];

async function started(w) {
  const ch = await newProject(w, { files: pics(3), options: { src: "ja", dst: "ko" } });
  const body = { envelope: await sealFor(w, ch, "start", { title: "made-up" }), next: await shownNext(w, ch) };
  const s = await post(w, ch, "start", body);
  assert.equal(s.status, 200, JSON.stringify(s.data));
  return { ch, gpu: new BoxGpu(w, ch, PAGES), body };
}
async function confirmBody(w, ch) {
  const q = (await detail(w, ch)).box.quote;
  return { envelope: await sealFor(w, ch, "continue", { quote_ok: { n: q.n, a: q.a } }), quote: { n: q.n, a: q.a, credits: q.credits } };
}
async function lettered(w) {
  const p = await started(w);
  await p.gpu.run();
  assert.equal((await post(w, p.ch, "resume", await confirmBody(w, p.ch))).status, 200);
  await p.gpu.run();
  assert.equal((await detail(w, p.ch)).state, "done");
  return p;
}
const fixBody = async (w, ch, fix = FIX, fields = LINE) => ({ envelope: await sealFor(w, ch, "edit", { ...fields, fix_ok: { p: fix.p, b: fix.b } }), fix });

test("a start cut short after its hold, before anything was sent: \"started already\", but the project waits for its start; deleted, its credits come back", async () => {
  const w = await makeWorld({ env: V2 });
  const ch = await newProject(w, { files: pics(3), options: { src: "ja", dst: "ko" } });
  const next = await shownNext(w, ch), body = async () => ({ envelope: await sealFor(w, ch, "start", { title: "made-up" }), next });
  const put = w.r2.put.bind(w.r2);
  let here; const at = new Promise((ok) => { here = ok; });
  w.r2.put = (k, ...a) => (String(k).endsWith("/status.json") ? (here(), new Promise(() => {})) : put(k, ...a));   // (the Worker ends here)
  post(w, ch, "start", await body()).catch(() => {});
  await at;
  w.r2.put = put;
  w.advance(700);
  assert.deepEqual(said(await post(w, ch, "start", await body())), [409, "started_already", undefined]);
  const d = await detail(w, ch);   // (what web/cloud.js cloudBegin looks at)
  assert.deepEqual([d.state, d.note_code, w.modal.tasks.length], ["queued", "waiting_uploads", 0]);
  assert.ok(held(w, ch.id) > 0);
  assert.equal((await post(w, ch, "delete", {})).status, 200);
  assert.deepEqual([held(w, ch.id), used(w, ch.id)], [0, 0]);
  // one that did begin reads otherwise
  const p = await started(w), again = await post(w, p.ch, "start", { envelope: await sealFor(w, p.ch, "start", { title: "made-up" }), next: p.body.next });
  assert.equal(again.data.code, "started_already");
  assert.notEqual((await detail(w, p.ch)).note_code, "waiting_uploads");
});

test("a paid fix sent again while it runs, and after it ended: taken once, held and charged once", async () => {
  const w = await makeWorld({ env: V2 });
  const { ch, gpu } = await lettered(w);
  const n0 = w.modal.tasks.length;
  const body = await fixBody(w, ch);
  assert.equal((await post(w, ch, "edit", body)).status, 200);   // (its answer never reaches the page)
  assert.deepEqual(said(await post(w, ch, "edit", body)), TAKEN);   // not "busy"
  assert.deepEqual([w.modal.tasks.length, held(w, ch.id)], [n0 + 1, FIX.credits]);
  await gpu.run(undefined, { fix: { p: 1, b: 8 } });
  assert.deepEqual(said(await post(w, ch, "edit", body)), TAKEN);   // (this read settles it too)
  await detail(w, ch);
  assert.deepEqual([w.modal.tasks.length, held(w, ch.id), used(w, ch.id)], [n0 + 1, 0, JOB + FIX.credits]);
});

test("a repeat is known before its price is looked at: another price since does not ask the person again", async () => {
  const w = await makeWorld({ env: V2 });
  const { ch, gpu } = await lettered(w);
  const body = await fixBody(w, ch);
  assert.equal((await post(w, ch, "edit", body)).status, 200);
  await gpu.run(undefined, { fix: { p: 1, b: 8 } });
  const wrong = { ...body, fix: { ...body.fix, credits: 1 } };   // a price the Worker would refuse (quote_changed)
  assert.deepEqual(said(await post(w, ch, "edit", wrong)), TAKEN);
  assert.equal((await post(w, ch, "edit", { ...(await fixBody(w, ch)), fix: { ...FIX, credits: 1 } })).data.code, "quote_changed");
});

test("the confirm of a quote sent again: taken once (not \"no quote\")", async () => {
  const w = await makeWorld({ env: V2 });
  const { ch, gpu } = await started(w);
  await gpu.run();
  const body = await confirmBody(w, ch);
  assert.equal((await post(w, ch, "resume", body)).status, 200);
  assert.deepEqual(said(await post(w, ch, "resume", body)), TAKEN);
  await gpu.run();
  assert.deepEqual(said(await post(w, ch, "resume", body)), TAKEN);
  await detail(w, ch);
  assert.deepEqual([w.modal.tasks.length, used(w, ch.id), held(w, ch.id)], [2, JOB, 0]);
});

test("a start sent again: one project, one task, one hold (not \"started already\"); another start is still refused", async () => {
  const w = await makeWorld({ env: V2 });
  const { ch, body } = await started(w);
  const h = held(w, ch.id);
  assert.ok(h > 0);
  assert.deepEqual(said(await post(w, ch, "start", body)), TAKEN);
  assert.deepEqual([w.modal.tasks.length, ledger(w, ch.id).length, held(w, ch.id)], [1, 1, h]);
  const other = await post(w, ch, "start", { envelope: await sealFor(w, ch, "start", { title: "made-up" }), next: body.next });
  assert.equal(other.data.code, "started_already");
});

test("a fix that could not be sent leaves no trace of its envelope: the same one is then a new task, held once", async () => {
  const w = await makeWorld({ env: V2 });
  const { ch } = await lettered(w);
  const body = await fixBody(w, ch);
  w.modal.fail = true;
  const no = await post(w, ch, "edit", body);
  assert.ok(no.status >= 500 && no.data.code !== "envelope_reused", JSON.stringify(no.data));
  assert.equal(held(w, ch.id), 0);
  w.modal.fail = false;
  const n0 = w.modal.tasks.length;
  const yes = await post(w, ch, "edit", body);
  assert.equal(yes.status, 200, JSON.stringify(yes.data));
  assert.deepEqual([w.modal.tasks.length, held(w, ch.id)], [n0 + 1, FIX.credits]);
  assert.deepEqual(said(await post(w, ch, "edit", body)), TAKEN);
});

test("a start that could not be sent: its envelope is forgotten, the same one starts the project later", async () => {
  const w = await makeWorld({ env: V2 });
  const ch = await newProject(w, { files: pics(3), options: { src: "ja", dst: "ko" } });
  const body = { envelope: await sealFor(w, ch, "start", { title: "made-up" }), next: await shownNext(w, ch) };
  w.modal.fail = true;
  const no = await post(w, ch, "start", body);
  assert.ok(no.status >= 500, JSON.stringify(no.data));
  assert.deepEqual(row(w, ch.id).seen || [], []);
  w.modal.fail = false;
  const yes = await post(w, ch, "start", body);
  assert.equal(yes.status, 200, JSON.stringify(yes.data));
  assert.equal(w.modal.tasks.length, 1);
  assert.deepEqual(said(await post(w, ch, "start", body)), TAKEN);
});

test("an answer from the GPU service that did not arrive (the task may run): the repeat reads as taken", async () => {
  const w = await makeWorld({ env: V2 });
  const { ch } = await lettered(w);
  const body = await fixBody(w, ch);
  const real = w.modal.handle.bind(w.modal);
  w.modal.handle = async (u, i) => { await real(u, i); throw new Error("the line dropped"); };
  const r = await post(w, ch, "edit", body);
  assert.deepEqual([r.status, r.data.unsure], [200, 1]);
  w.modal.handle = real;
  const n = w.modal.tasks.length;
  assert.deepEqual(said(await post(w, ch, "edit", body)), TAKEN);
  assert.equal(w.modal.tasks.length, n);
});

test("a repeat that meets the first one on its way: no `sent` yet; when the first is then not sent, the next repeat is taken", async () => {
  const w = await makeWorld({ env: V2 });
  const { ch } = await lettered(w);
  const body = await fixBody(w, ch);
  const n0 = w.modal.tasks.length;
  let go, there;
  const gate = new Promise((f) => { go = f; });
  const at = new Promise((f) => { there = f; });
  const real = w.modal.handle.bind(w.modal);
  w.modal.handle = async () => { there(); await gate; return new Response(JSON.stringify({ error: "down" }), { status: 500 }); };
  const first = post(w, ch, "edit", body);
  await at;   // (its envelope is in the row, its credits are held, the GPU service has not answered)
  assert.deepEqual(said(await post(w, ch, "edit", body)), [409, "envelope_reused", undefined]);
  assert.equal(held(w, ch.id), FIX.credits);
  go();
  assert.ok((await first).status >= 500);
  w.modal.handle = real;
  assert.equal(held(w, ch.id), 0);
  assert.equal((await post(w, ch, "edit", body)).status, 200);
  assert.deepEqual([w.modal.tasks.length, held(w, ch.id)], [n0 + 1, FIX.credits]);
});

test("the page's question \"was it taken?\" (the envelope with its date taken off) never starts anything", async () => {
  const w = await makeWorld({ env: V2 });
  const { ch, gpu } = await lettered(w);
  const n0 = w.modal.tasks.length;
  const body = await fixBody(w, ch);
  const ask = { envelope: { ...body.envelope, t: 0 } };
  const no = await post(w, ch, "edit", ask);
  assert.ok([400, 409].includes(no.status) && no.data.code !== "envelope_reused", JSON.stringify(no.data));
  assert.deepEqual([w.modal.tasks.length, held(w, ch.id)], [n0, 0]);
  assert.equal((await post(w, ch, "edit", body)).status, 200);   // (asking used nothing up)
  assert.deepEqual(said(await post(w, ch, "edit", ask)), TAKEN);
  await gpu.run(undefined, { fix: { p: 1, b: 8 } });
  assert.deepEqual(said(await post(w, ch, "edit", ask)), TAKEN);
  // a project that has not started
  const p2 = await newProject(w, { files: pics(2), options: { src: "ja", dst: "ko" } });
  const s2 = { envelope: await sealFor(w, p2, "start", { title: "made-up" }), next: await shownNext(w, p2) };
  const n1 = w.modal.tasks.length;
  assert.notEqual((await post(w, p2, "start", { envelope: { ...s2.envelope, t: 0 } })).data.code, "envelope_reused");
  assert.equal(w.modal.tasks.length, n1);
  assert.equal((await post(w, p2, "start", s2)).status, 200);
  assert.deepEqual(said(await post(w, p2, "start", { envelope: { ...s2.envelope, t: 0 } })), TAKEN);
});

test("asked hours later, after tasks from another device: a sent task is still known (a day, the last 20 of a project)", async () => {
  const w = await makeWorld();   // (the page rule: the same way)
  const ch = await startedProject(w, { files: pics(2) });
  await runLastTask(w);
  const next = async () => {
    w.advance(5);
    await detail(w, ch);
    const body = { envelope: await sealFor(w, ch, "edit", LINE) };
    assert.equal((await post(w, ch, "edit", body)).status, 200);
    await runLastTask(w);
    return body;
  };
  const a = await next();
  w.advance(3 * 3600);
  const b = await next();
  const n0 = w.modal.tasks.length;
  for (const x of [a, b]) assert.deepEqual(said(await post(w, ch, "edit", x)), TAKEN);
  assert.equal(w.modal.tasks.length, n0);
  assert.deepEqual(row(w, ch.id).seen.map((s) => Object.keys(s).sort().join()), Array(3).fill("at,h,sent"));   // (start, a, b)
  // the row does not grow without end: 20 older ones, and none after a day
  for (let i = 0; i < 24; i++) { await next(); w.advance(700); }
  await next();
  assert.equal(row(w, ch.id).seen.length, 21);
  w.advance(2 * 86400);
  await next();
  assert.equal(row(w, ch.id).seen.length, 1);
  // so long after, the envelope is refused as too old: never taken
  const n1 = w.modal.tasks.length, late = await post(w, ch, "edit", a);
  assert.deepEqual([late.status, late.data.code, w.modal.tasks.length], [400, "envelope_expired", n1]);
});

test("an older task's envelope is still known after the next one, and a refused one takes only its own entry out", async () => {
  const w = await makeWorld();   // (the page rule: the same way)
  const ch = await startedProject(w, { files: pics(2) });
  await runLastTask(w);
  w.advance(5);
  await detail(w, ch);
  const a = { envelope: await sealFor(w, ch, "edit", LINE) };
  assert.equal((await post(w, ch, "edit", a)).status, 200);
  await runLastTask(w);
  w.advance(5);
  await detail(w, ch);
  w.modal.fail = true;
  const b = { envelope: await sealFor(w, ch, "edit", LINE) };
  assert.ok((await post(w, ch, "edit", b)).status >= 500);
  w.modal.fail = false;
  assert.deepEqual(said(await post(w, ch, "edit", a)), TAKEN);
  assert.equal((await post(w, ch, "edit", b)).status, 200);
  assert.equal(w.modal.tasks.length, 3);
  // what the row keeps of it stays in the Worker: not in the list, not in the project's view
  for (const v of [await detail(w, ch), (await w.call("GET", "/api/projects")).data.jobs[0], (await sendTask(w, ch, "edit", {}, { envelope: a.envelope })).data])
    assert.equal(["seen", "claim", "w"].some((k) => k in v), false, JSON.stringify(Object.keys(v)));
});

test("a paid fix made on an outdated state (the same edit from a second tab): refused, nothing taken, held or charged", async () => {
  const w = await makeWorld({ env: V2 });
  const { ch, gpu } = await lettered(w);
  const base = (await detail(w, ch)).rev, first = { ...(await fixBody(w, ch)), base };   // (both tabs read the project now)
  assert.ok(Number.isSafeInteger(base));
  assert.equal((await post(w, ch, "edit", first)).status, 200);
  const second = { ...(await fixBody(w, ch)), base };
  assert.equal((await post(w, ch, "edit", second)).data.code, "busy");   // (while the first one runs)
  await gpu.run(undefined, { fix: { p: 1, b: 8 } });
  const now = (await detail(w, ch)).rev, n0 = w.modal.tasks.length, seen = row(w, ch.id).seen.length;
  assert.ok(now > base);
  const no = await post(w, ch, "edit", second);
  assert.deepEqual([no.status, no.data.code, no.data.rev], [409, "project_moved", now]);
  assert.deepEqual([w.modal.tasks.length, held(w, ch.id), used(w, ch.id), row(w, ch.id).seen.length], [n0, 0, JOB + FIX.credits, seen]);
  // the same for reading a page again; before a price is looked at (a wrong one does not answer quote_changed)
  const redo = { envelope: await sealFor(w, ch, "redo", { page: "001", what: "read", fix_ok: { p: 1, b: 8 } }), fix: { ...FIX, credits: 1 }, base };
  assert.equal((await post(w, ch, "redo", redo)).data.code, "project_moved");
  // the first one sent again is still known first, whatever the project's state is by now
  assert.deepEqual(said(await post(w, ch, "edit", first)), TAKEN);
  // the second one's envelope was not used up: with the state of now it goes on (the person sent it after reading that)
  assert.equal((await post(w, ch, "edit", { ...second, base: now })).status, 200);
  assert.deepEqual([w.modal.tasks.length, held(w, ch.id)], [n0 + 1, FIX.credits]);
});

test("the state a change was made on: a wrong one is refused, a newer one or none is not looked at", async () => {
  const w = await makeWorld({ env: V2 });
  const { ch, gpu } = await lettered(w);
  const rev = (await detail(w, ch)).rev, n0 = w.modal.tasks.length;
  for (const base of [-1, 1.5, "3", true, {}]) assert.deepEqual([(await post(w, ch, "edit", { ...(await fixBody(w, ch)), base })).data.code, base], ["bad_base", base]);
  assert.equal(w.modal.tasks.length, n0);
  assert.equal((await post(w, ch, "edit", { ...(await fixBody(w, ch)), base: rev + 5 })).status, 200);
  // (a page from before this rule sends none, whatever the project's rev is by now)
  for (const more of [{}, { base: null }]) {
    await gpu.run(undefined, { fix: { p: 1, b: 8 } });
    await detail(w, ch);
    assert.equal((await post(w, ch, "edit", { ...(await fixBody(w, ch)), ...more })).status, 200);
  }
  assert.equal(w.modal.tasks.length, n0 + 3);
});

test("a second tab's Translate or Continue of what is done by now: refused by the project's own state", async () => {
  const w = await makeWorld({ env: V2 });
  const { ch, gpu } = await started(w);
  await gpu.run();
  const [a, b] = [await confirmBody(w, ch), await confirmBody(w, ch)];
  assert.equal((await post(w, ch, "resume", a)).status, 200);
  await gpu.run();
  await detail(w, ch);
  const n0 = w.modal.tasks.length, paid = used(w, ch.id);
  assert.equal((await post(w, ch, "resume", b)).data.code, "no_quote");
  assert.equal((await post(w, ch, "resume", { envelope: await sealFor(w, ch, "continue", {}), next: { credits: 0, up_to: null } })).data.code, "nothing_to_continue");
  assert.deepEqual([w.modal.tasks.length, held(w, ch.id), used(w, ch.id)], [n0, 0, paid]);
});

test("a change is finished when the page's connection breaks in the middle (ctx.waitUntil); a read is not kept", async () => {
  const w = await makeWorld({ env: V2 });
  const { ch } = await lettered(w);
  const body = await fixBody(w, ch), later = [], ctx = { waitUntil: (p) => later.push(p) };
  const call = async (method, path, b) => w.handle(new Request(`https://api.example.test/api/projects/${ch.id}${path}`, { method,
    headers: { Origin: "https://app.example.test", "CF-Connecting-IP": "198.18.0.9", Authorization: `Bearer ${await w.tokenFor(USER)}`,
      ...(b ? { "Content-Type": "application/json" } : {}) }, body: b && JSON.stringify(b) }), w.env, ctx);
  assert.equal((await call("GET", "")).status, 200);
  assert.equal(later.length, 0);
  let go, there;
  const gate = new Promise((f) => { go = f; }), at = new Promise((f) => { there = f; }), real = w.modal.handle.bind(w.modal);
  w.modal.handle = async (u, i) => { there(); await gate; return real(u, i); };
  call("POST", "/edit", body);   // (nobody waits for its answer any more)
  await at;
  assert.equal(later.length, 1);
  go();
  await later[0];
  assert.deepEqual([row(w, ch.id).seen.at(-1).sent, held(w, ch.id)], [1, FIX.credits]);
  assert.deepEqual(said(await post(w, ch, "edit", body)), TAKEN);
});
