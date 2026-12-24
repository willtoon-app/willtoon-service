// SPDX-License-Identifier: AGPL-3.0-only
// The first project's acknowledgement (src/account.js ack, schema.sql account_ack): GET /api/account
// says ack_at (null until ticked; absent on a database without the column, so the page asks nothing), POST
// /api/account/ack keeps the first tick's time on the profile and nothing else; a closed account, an account not on the
// opening-soon list, and a database without the function are refused. Also: the deletion notice's mark on a project row
// (`nt`, src/notice.js) never reaches the page. Made-up users and ids only.
//
// Usage: node --test deploy/worker/test/ack.test.mjs
import "../testlib/webcrypto.mjs";
import { test } from "node:test";
import assert from "node:assert/strict";
import { makeWorld, startedProject, runLastTask, INFO, USER, OTHER } from "../testlib/world.mjs";

const SOON = { ...INFO, features: { ...INFO.features, opening_soon: true } };

test("ack: GET /api/account says ack_at null; POST keeps the first tick; a second POST keeps the same time; per account", async () => {
  const w = await makeWorld();
  const a0 = await w.call("GET", "/api/account");
  assert.equal(a0.status, 200);
  assert.ok("ack_at" in a0.data);
  assert.equal(a0.data.ack_at, null);
  const r1 = await w.call("POST", "/api/account/ack");
  assert.equal(r1.status, 200);
  assert.equal(r1.data.ok, true);
  assert.equal(r1.data.ack_at, new Date(w.now).toISOString());
  assert.equal(r1.headers.get("Cache-Control"), "no-store");
  w.advance(3600);
  const r2 = await w.call("POST", "/api/account/ack");
  assert.equal(r2.data.ack_at, r1.data.ack_at, "the first tick stays");
  assert.equal((await w.call("GET", "/api/account")).data.ack_at, r1.data.ack_at);
  assert.equal((await w.call("GET", "/api/account", { user: OTHER })).data.ack_at, null, "another account: its own");
  const p = w.supa.tables.profiles.find((x) => x.id === USER);
  assert.equal(p.ack_at, r1.data.ack_at);
  for (const m of ["GET", "PUT", "DELETE"]) assert.equal((await w.call(m, "/api/account/ack")).status, 404, m);
});

test("ack: a database without the column / function: no ack_at in GET /api/account (the page asks nothing); POST 404 ack_off", async () => {
  const w = await makeWorld();
  w.supa.noNotice = true;
  const a = await w.call("GET", "/api/account");
  assert.equal(a.status, 200);
  assert.ok(!("ack_at" in a.data));
  const r = await w.call("POST", "/api/account/ack");
  assert.deepEqual([r.status, r.data.code], [404, "ack_off"]);
});

test("ack: refused for a closed account (no profile) and, while opening soon, for an account not on the list", async () => {
  const w = await makeWorld();
  w.supa.closed.add(USER);
  const r = await w.call("POST", "/api/account/ack");
  assert.deepEqual([r.status, r.data.code], [401, "account_closed"]);
  assert.ok(!w.supa.tables.profiles.some((p) => p.id === USER), "no profile made again");
  const s = await makeWorld({ info: SOON, env: { OPENING_SOON_ALLOW: OTHER } });
  const r2 = await s.call("POST", "/api/account/ack");
  assert.deepEqual([r2.status, r2.data.code], [403, "opening_soon"]);
  assert.equal((await s.call("POST", "/api/account/ack", { user: OTHER })).status, 200);
});

test("notice mark: a row's nt never reaches the page (list and project reads)", async () => {
  const w = await makeWorld();
  const ch = await startedProject(w);
  await runLastTask(w);
  const rows = w.r2.json(`u/${USER}/jobs.json`);
  rows[0].nt = { f: 1, at: 1, n: 1, ok: 1 };
  await w.r2.put(`u/${USER}/jobs.json`, JSON.stringify(rows));
  const list = await w.call("GET", "/api/projects");
  assert.equal(list.status, 200);
  const job = list.data.jobs.find((j) => j.id === ch.id);
  assert.ok(job);
  assert.ok(!("nt" in job));
  assert.ok(!JSON.stringify(list.data).includes("\"nt\""));
  const one = await w.call("GET", `/api/projects/${ch.id}`);
  assert.ok(!JSON.stringify(one.data).includes("\"nt\""));
  assert.equal(w.r2.json(`u/${USER}/jobs.json`).find((r) => r.id === ch.id).nt.ok, 1, "the list read keeps the mark");
});
