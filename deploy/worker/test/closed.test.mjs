// SPDX-License-Identifier: AGPL-3.0-only
// A closed account: after POST /api/account/delete its access token stays valid for up to an hour (Supabase's default),
// but it can write nothing any more (401 account_closed: no profiles row), so nothing is stored again under u/, in/ or
// ch/. The deletion itself is never locked out (asked again after a failure half-way, it finishes), the refund claim
// (no sign-in) is untouched, and a live account pays one profile read per write. Made-up projects only.
import "../testlib/webcrypto.mjs";
import { test } from "node:test";
import assert from "node:assert/strict";
import { makeWorld, startedProject, newProject, sendTask, sealFor, runLastTask, accountOf, pics, WT, USER, OTHER } from "../testlib/world.mjs";

const quiet = async (fn) => {
  const saved = console.error;
  console.error = () => {};
  try {
    return await fn();
  } finally {
    console.error = saved;
  }
};
const nothingStored = (w, user = USER) => {
  for (const p of [`u/${user}/`, `in/${user}/`, `ch/${user}/`]) assert.deepEqual(w.r2.keys(p), [], p);
};
const profileReads = (w, from) => w.supa.calls.slice(from).filter((c) => c.method === "GET" && c.table === "profiles").length;

test("after the deletion the same token writes nothing: 401 account_closed on every write, no object stored again", async () => {
  const w = await makeWorld();
  const ch = await startedProject(w, { files: pics(1) });
  await runLastTask(w);
  assert.equal((await w.call("GET", `/api/projects/${ch.id}`)).data.state, "done");
  assert.equal((await w.call("PUT", "/api/settings", { body: { form: { sfx: true } } })).status, 200);
  const token = await w.tokenFor(USER);   // issued before the deletion, valid for an hour
  const envelope = await sealFor(w, ch, "redo", { page: "001", what: "read" });
  const del = await w.call("POST", "/api/account/delete", { body: {}, token });
  assert.deepEqual([del.status, del.data.ok], [200, true]);
  nothingStored(w);
  w.advance(60);
  const k = await WT.makeAccountKey();
  const box = { v: 1, kdf: "pbkdf2-sha256", iter: 600000, salt: "AAAAAAAAAAAAAAAAAAAAAA==", nonce: "AAAAAAAAAAAAAAAA", id: k.id,
    ct: "A".repeat(64) };
  const writes = [
    ["PUT", "/api/settings", { form: { sfx: true } }],
    ["PUT", "/api/key", { id: k.id }],
    ["POST", "/api/projects", { options: { src: "ja", dst: "ko" }, pages: 1,
      files: [{ obj: "f001", size: 100, kind: "page" }, { obj: "manifest", size: 100, kind: "manifest" }] }],
    ["PUT", "/api/keybox", box],
    ["DELETE", "/api/keybox", undefined],
    ["POST", "/api/key/reset", { id: k.id }],
    ["POST", "/api/favorites", { id: ch.id, on: true }],
    ["POST", "/api/orders", { kind: "projects", ids: [ch.id] }],
    ["POST", `/api/projects/${ch.id}/redo`, { envelope }],
    ["POST", `/api/projects/${ch.id}/rename`, { title_enc: "x" }],
    ["POST", `/api/projects/${ch.id}/delete`, {}],
    ["POST", `/api/projects/${ch.id}/draw/links`, {}],
    ["POST", "/api/account/refund", { orders: ["made_up_order_1"] }],
    ["POST", "/api/pay/polar", {}],   // no new order reference, so no new purchase, for a closed account
  ];
  for (const [m, p, body] of writes) {
    const r = await w.call(m, p, { body, token });
    assert.deepEqual([r.status, r.data.code], [401, "account_closed"], `${m} ${p}`);
  }
  nothingStored(w);
  assert.ok(!w.supa.tables.profiles.some((p) => p.id === USER));   // nothing about the closed account is kept
  // reads: the account answers account_closed as well; the lists are empty
  assert.deepEqual((await w.call("GET", "/api/account", { token })).data.code, "account_closed");
  assert.deepEqual((await w.call("GET", "/api/projects", { token })).data.jobs, []);
  nothingStored(w);
  // the deletion asked again: still answered (never locked out); the refund claim needs no sign-in and is untouched
  assert.equal((await w.call("POST", "/api/account/delete", { body: {}, token })).status, 200);
  const claim = await w.call("POST", "/api/refund/claim", { body: { order: "made_up_order_1" }, token: null });
  assert.deepEqual([claim.status, claim.data.code], [200, "claim_received"]);
  nothingStored(w);
  // another account writes as before
  assert.equal((await w.call("PUT", "/api/settings", { body: { form: { sfx: true } }, user: OTHER })).status, 200);
  assert.equal((await newProject(w, { user: OTHER })).create.status, 200);
});

test("a deletion cut short after the profile went: writes are refused meanwhile, and asking again finishes it", async () => {
  const w = await makeWorld();
  await startedProject(w, { files: pics(1) });
  await runLastTask(w);
  const token = await w.tokenFor(USER);
  w.supa.failAdmin = () => true;   // the sign-in user's delete fails: the profile and the objects are gone already
  const a = await quiet(() => w.call("POST", "/api/account/delete", { body: {}, token }));
  assert.deepEqual([a.status, a.data.code], [503, "accounts_error"]);
  assert.ok(!w.supa.tables.profiles.some((p) => p.id === USER));
  const s = await w.call("PUT", "/api/settings", { body: { form: { sfx: true } }, token });
  assert.deepEqual([s.status, s.data.code], [401, "account_closed"]);
  nothingStored(w);
  w.supa.failAdmin = null;
  const b = await w.call("POST", "/api/account/delete", { body: {}, token });
  assert.deepEqual([b.status, b.data.ok], [200, true]);
  assert.deepEqual(w.supa.deletedUsers, [USER]);
  nothingStored(w);
});

test("a live account: one profile read per write (the routes reuse it), none for a read", async () => {
  const w = await makeWorld();
  await accountOf(w);
  let from = w.supa.calls.length;
  assert.equal((await w.call("PUT", "/api/settings", { body: { form: { sfx: true } } })).status, 200);
  assert.equal(profileReads(w, from), 1);
  const ch = await newProject(w, { files: pics(1) });
  from = w.supa.calls.length;
  assert.equal((await sendTask(w, ch, "start", { title: ch.title })).status, 200);   // its pages need the plan: same read
  assert.equal(profileReads(w, from), 1);
  await runLastTask(w);
  from = w.supa.calls.length;
  assert.equal((await w.call("GET", "/api/projects")).status, 200);
  assert.equal((await w.call("GET", "/api/settings")).status, 200);
  assert.equal(profileReads(w, from), 0);
});
