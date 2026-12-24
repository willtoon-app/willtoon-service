// SPDX-License-Identifier: AGPL-3.0-only
// A stored file that is there and cannot be read is not a missing one (src/r2.js _parsed / _broken). Taken for missing, the
// user's project list, key id or settings would be begun anew over it. So: 503 accounts_error with one alarm line, nothing
// written over it, nothing held, no task sent, the envelope free again; one bad read alone is read again and nobody
// notices. The daily jobs go on with the next user (sweep.test.mjs, notice.test.mjs). Made-up projects only.
//
// Usage: node --test deploy/worker/test/unreadable_file.test.mjs
import "../testlib/webcrypto.mjs";
import { test } from "node:test";
import assert from "node:assert/strict";
import { makeWorld, newProject, startedProject, runLastTask, sendTask, sealFor, shownNext, statusWrites, pics, USER } from "../testlib/world.mjs";
import { BoxGpu } from "../testlib/box_gpu.mjs";

const V2 = { BOX_BILLING: "1", PRICE_LIST: "2", FREE_CREDITS_PER_MONTH: "3000" };
const PAGES = [{ t: 8, s: 1 }, { t: 5, s: 0 }, { t: 0, s: 2 }];
const FIX = { p: 1, b: 8, credits: 40 + 3 + 16 };
const LIST = `u/${USER}/jobs.json`;
const ID2 = "fedcba9876543210";
const REFUSED = [503, "accounts_error"];
const said = (r) => [r.status, r.data && r.data.code];
const text = async (w, key) => (await w.r2.get(key)).text();
const held = (w) => w.supa.tables.jobs.reduce((n, j) => n + j.free_held + j.paid_held, 0);
const row = (w, id) => w.r2.json(LIST).find((r) => r.id === id);
const post = (w, id, route, body) => w.call("POST", `/api/projects/${id}/${route}`, { body });
const detail = async (w, id) => (await w.call("GET", `/api/projects/${id}`)).data;
const pages3 = { files: pics(3), options: { src: "ja", dst: "ko" } };

async function quiet(fn) {
  const logs = [], saved = console.error;
  console.error = (...a) => logs.push(a.join(" "));
  try { return { out: await fn(), logs }; } finally { console.error = saved; }
}
const alarms = (logs) => logs.filter((l) => l.startsWith("alarm"));

/** The file cut in half, as it is stored. -> {bad: its text, mend()} */
async function damage(w, key) {
  const whole = await text(w, key), bad = whole.slice(0, Math.max(1, Math.floor(whole.length / 2)));
  assert.throws(() => JSON.parse(bad));
  await w.r2.put(key, bad);
  return { bad, mend: () => w.r2.put(key, whole) };
}

/** Reads `from` .. `from + n - 1` of `key` break off on their way (the stored file is whole). -> {reads(), off()} */
function breakReads(w, key, from, n, how = "cut") {
  const real = w.r2.get.bind(w.r2);
  let i = 0;
  w.r2.get = async (k, o) => {
    const obj = await real(k, o);
    if (k !== key || !obj || ++i < from || i >= from + n) return obj;
    const whole = await obj.text();
    return { ...obj, etag: obj.etag, text: async () => { if (how === "throw") throw new TypeError("made-up: network lost"); return whole.slice(0, whole.length >> 1); } };
  };
  return { reads: () => i, off: () => { w.r2.get = real; } };
}

/** A lettered project and a second one that waits for its start (its sealed body ready). */
async function two(w) {
  const a = await newProject(w, pages3);
  assert.equal((await sendTask(w, a, "start", { title: "made-up" })).status, 200);
  const gpu = new BoxGpu(w, a, PAGES);
  await gpu.run();
  const q = (await detail(w, a.id)).box.quote;
  assert.equal((await post(w, a.id, "resume", { envelope: await sealFor(w, a, "continue", { quote_ok: { n: q.n, a: q.a } }),
    quote: { n: q.n, a: q.a, credits: q.credits } })).status, 200);
  await gpu.run();
  assert.equal((await detail(w, a.id)).state, "done");
  const b = await newProject(w, pages3);
  return { a, b, start: { envelope: await sealFor(w, b, "start", { title: "made-up" }), next: await shownNext(w, b) },
    fix: { envelope: await sealFor(w, a, "edit", { page: "001", units: [{ id: 1, tr: "made-up" }], fix_ok: { p: FIX.p, b: FIX.b } }), fix: FIX } };
}

test("a damaged project list: every route that needs it is refused, the file stays as it is, nothing is held or sent", async () => {
  const w = await makeWorld({ env: V2 });
  const { a, b, start, fix } = await two(w);
  const asks = {
    list: () => w.call("GET", "/api/projects"),
    detail: () => w.call("GET", `/api/projects/${a.id}`),
    create: () => w.call("POST", "/api/projects", { body: { options: pages3.options, pages: 1, files: [{ obj: "f001", size: 60, kind: "page" }, { obj: "manifest", size: 60, kind: "manifest" }] } }),
    key: () => w.call("PUT", `/api/projects/${b.id}/key`, { body: { key: b.wrapped, title_enc: null } }),
    start: () => post(w, b.id, "start", start),
    fix: () => post(w, a.id, "edit", fix),
    reader: () => post(w, a.id, "reader", { rtl: true }),
    remove: () => post(w, a.id, "delete", {}),
    reset: () => w.call("POST", "/api/key/reset", { body: { id: ID2 } }),
    dry: () => w.call("POST", "/api/account/delete?dry=1", { body: {} }),
    account: () => w.call("POST", "/api/account/delete", { body: {} }),
  };
  const { bad, mend } = await damage(w, LIST);
  const n0 = w.modal.tasks.length, keys0 = w.r2.keys("").join("\n"), ledger0 = JSON.stringify(w.supa.tables.jobs);
  for (const [name, ask] of Object.entries(asks)) {
    const { out, logs } = await quiet(ask);
    assert.deepEqual(said(out), REFUSED, name);
    assert.ok(alarms(logs).length > 0 && alarms(logs).every((l) => l === `alarm: stored file unreadable ${LIST}`), `${name}: ${logs.join(" | ")}`);
    assert.equal(await text(w, LIST), bad, `${name}: the damaged list was written over`);
  }
  assert.deepEqual([w.modal.tasks.length, held(w), w.r2.keys("").join("\n")], [n0, 0, keys0]);
  assert.equal(JSON.stringify(w.supa.tables.jobs), ledger0);
  // mended: both projects are there, and the very same sealed bodies are taken, once
  await mend();
  assert.deepEqual((await asks.list()).data.jobs.map((j) => j.id).sort(), [a.id, b.id].sort());
  assert.equal((await asks.start()).status, 200);
  assert.deepEqual([(await asks.start()).data.code, w.modal.tasks.length], ["envelope_reused", n0 + 1]);
});

test("one bad read (cut short, or broken off) is read again: nobody notices, no alarm", async () => {
  for (const how of ["cut", "throw"]) {
    const w = await makeWorld({ env: V2 });
    const { a, b, start } = await two(w);
    for (let at = 1; ; at++) {   // every read of the list a rename makes, one at a time
      const br = breakReads(w, LIST, at, 1, how);
      const { out, logs } = await quiet(() => post(w, a.id, "reader", { rtl: at % 2 === 0 }));
      br.off();
      assert.deepEqual([out.status, alarms(logs)], [200, []], `${how} ${at}`);
      assert.equal(w.r2.json(LIST).length, 2);
      if (br.reads() < at) break;
    }
    const br = breakReads(w, LIST, 3, 1, how);
    const s = await post(w, b.id, "start", start);
    br.off();
    assert.deepEqual([s.status, w.r2.json(LIST).length], [200, 2]);
  }
});

test("a start or a paid fix whose list cannot be read any more at any one moment: the list whole, never held without a task, the same envelope never paid twice", async () => {
  for (const what of ["start", "fix"]) {
    let refused = 0, sentAll = 0;
    for (let at = 1; at < 60; at++) {
      const w = await makeWorld({ env: V2 });
      const p = await two(w);
      const id = what === "start" ? p.b.id : p.a.id, route = what === "start" ? "start" : "edit", body = p[what];
      const n0 = w.modal.tasks.length;
      const br = breakReads(w, LIST, at, 2);   // (both reads of one asking)
      const { out: r, logs } = await quiet(() => post(w, id, route, body));
      const reads = br.reads();
      br.off();
      const where = `${what}, read ${at}: ${r.status} ${JSON.stringify(r.data)}`;
      if (reads < at) { assert.equal(r.status, 200, where); break; }
      assert.equal(alarms(logs).length > 0, true, where);
      assert.deepEqual(w.r2.json(LIST).map((x) => x.id).sort(), [p.a.id, p.b.id].sort(), where);
      const sent = w.modal.tasks.length - n0;
      const amount = what === "start" ? 3 * 3 + 80 : FIX.credits;   // (the reading and the setup)
      if (sent) {   // refused after the send: the task runs, its hold stands, the row says held
        sentAll++;
        assert.deepEqual([sent, held(w), row(w, id).held], [1, amount, true], where);
      } else {
        assert.deepEqual(said(r), REFUSED, where);
        assert.equal(held(w), 0, where);
        refused++;
      }
      // the page sends the same body again: taken now, or known as sent or on its way; one task and one hold in all
      const again = await post(w, id, route, body);
      assert.ok(again.status === 200 || again.data.code === "envelope_reused", `${where}; again ${again.status} ${JSON.stringify(again.data)}`);
      if (sent) assert.equal(again.data.code, "envelope_reused", where);
      assert.ok(w.modal.tasks.length - n0 <= 1, where);
      assert.equal(held(w), w.modal.tasks.length > n0 ? amount : 0, where);
    }
    assert.ok(refused >= 3 && sentAll >= 1, `${what}: ${refused} refused before the send, ${sentAll} after it`);
  }
});

test("the account's damaged key id: said (503), never answered as a new account, never written over by another key", async () => {
  const w = await makeWorld({ env: V2 });
  const ch = await newProject(w, pages3);
  const KEY = `u/${USER}/key.json`, id = w.r2.json(KEY).id;
  assert.notEqual(id, ID2);
  const { bad, mend } = await damage(w, KEY);
  const { logs } = await quiet(async () => {
    assert.deepEqual(said(await w.call("GET", "/api/account")), REFUSED);
    assert.deepEqual(said(await w.call("PUT", "/api/key", { body: { id: ID2 } })), REFUSED);
    assert.deepEqual(said(await w.call("PUT", "/api/key", { body: { id } })), REFUSED);
  });
  assert.deepEqual(alarms(logs), Array(3).fill(`alarm: stored file unreadable ${KEY}`));
  assert.equal(await text(w, KEY), bad);
  await mend();
  assert.equal((await w.call("GET", "/api/account")).data.key.id, id);
  assert.equal((await w.call("PUT", "/api/key", { body: { id: ID2 } })).data.code, "account_key_exists");
  assert.ok(ch.id);
});

test("damaged settings are not begun anew; a damaged day's count refuses the task, holds nothing and is only shown as 0", async () => {
  const w = await makeWorld({ env: V2 });
  const SET = `u/${USER}/settings.json`, TASKS = `u/${USER}/tasks.json`;
  const { b, start } = await two(w);
  assert.equal((await w.call("PUT", "/api/settings", { body: { form: { quote_limit: 50 } } })).status, 200);
  const s = await damage(w, SET);
  await quiet(async () => {
    assert.deepEqual(said(await w.call("PUT", "/api/settings", { body: { form: { quote_limit: 60 } } })), REFUSED);
    assert.deepEqual(said(await w.call("GET", "/api/settings")), REFUSED);
  });
  assert.equal(await text(w, SET), s.bad);
  await s.mend();
  assert.equal((await w.call("GET", "/api/settings")).data.form.quote_limit, 50);
  const t = await damage(w, TASKS), n0 = w.modal.tasks.length;
  const { out: r, logs } = await quiet(() => post(w, b.id, "start", start));
  assert.deepEqual([said(r), alarms(logs)[0]], [REFUSED, `alarm: stored file unreadable ${TASKS}`]);
  assert.deepEqual([held(w), w.modal.tasks.length, row(w, b.id).ao, (row(w, b.id).seen || []).length], [0, n0, undefined, 0]);
  assert.equal(await text(w, TASKS), t.bad);
  const { out: acct } = await quiet(() => w.call("GET", "/api/account"));
  assert.deepEqual([acct.status, acct.data.tasks_used], [200, 0]);
  await t.mend();
  assert.equal((await post(w, b.id, "start", start)).status, 200);
});

test("a project's unreadable status keeps its own rule: no refusal, the project is read as before", async () => {
  const w = await makeWorld();
  const ch = await startedProject(w);
  await runLastTask(w);
  await statusWrites(w, ch.id, { state: "done", n_pages: 2, n_done: 2 });
  assert.equal((await detail(w, ch.id)).state, "done");
  await w.r2.put(`ch/${USER}/${ch.id}/status.json`, "{\"v\": 1, \"sta");
  const { out, logs } = await quiet(() => w.call("GET", `/api/projects/${ch.id}`));
  assert.deepEqual([out.status, logs.filter((l) => l.includes("stored file"))], [200, []]);
});
