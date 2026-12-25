// SPDX-License-Identifier: AGPL-3.0-only
// The account's key routes (PUT /api/key, POST /api/key/reset, the key box), GET /api/account's key, and deleting an
// account (R2 under u/, in/, ch/; the sign-in user and its rows).
import "../testlib/webcrypto.mjs";
import { test } from "node:test";
import assert from "node:assert/strict";
import { makeWorld, newProject, startedProject, runLastTask, accountOf, withCode, statusWrites, WT, USER, OTHER } from "../testlib/world.mjs";

const ID = "0123456789abcdef";
const ID2 = "fedcba9876543210";

test("PUT /api/key: the account id once; the same again is fine, another is 409; shape checked", async () => {
  const w = await makeWorld();
  for (const user of [USER, OTHER]) assert.deepEqual((await w.call("GET", "/api/account", { user })).data.key, { id: null, box: false });
  assert.deepEqual((await w.call("PUT", "/api/key", { body: { id: ID } })).data, { ok: true });
  assert.deepEqual((await w.call("PUT", "/api/key", { body: { id: ID } })).data, { ok: true });
  const r = await w.call("PUT", "/api/key", { body: { id: ID2 } });
  assert.deepEqual([r.status, r.data.code], [409, "account_key_exists"]);
  for (const bad of [{}, { id: "0123" }, { id: "0123456789ABCDEF" }, { id: 5 }])
    assert.equal((await w.call("PUT", "/api/key", { body: bad })).data.code, "bad_account_id");
  assert.deepEqual(w.r2.json(`u/${USER}/key.json`), { v: 1, id: ID });
  assert.deepEqual((await w.call("GET", "/api/account")).data.key, { id: ID, box: false, code: true });
  await w.call("PUT", "/api/key", { body: { id: ID, nocode: true } });   // the mark is the first call's word, never a later one's
  assert.deepEqual(w.r2.json(`u/${USER}/key.json`), { v: 1, id: ID });
  await w.call("PUT", "/api/key", { body: { id: ID, nocode: true }, user: OTHER });
  await w.call("PUT", "/api/key", { body: { id: ID }, user: OTHER });
  assert.deepEqual(w.r2.json(`u/${OTHER}/key.json`), { v: 1, id: ID, nocode: 1 });
  assert.deepEqual((await w.call("GET", "/api/account", { user: OTHER })).data.key, { id: ID, box: false });
});

test("a project key wrapped under another account key is refused", async () => {
  const w = await makeWorld();
  await accountOf(w);
  const ch = await newProject(w, { key: false });
  const other = await WT.makeAccountKey();
  const { wrapped } = await WT.makeProjectKey(other.ak, { user: USER, job: ch.id });
  const r = await w.call("PUT", `/api/projects/${ch.id}/key`, { body: { key: wrapped } });
  assert.deepEqual([r.status, r.data.code], [409, "wrong_account_key"]);
  assert.equal((await w.call("PUT", `/api/projects/${ch.id}/key`, { body: { key: { ...ch.wrapped, ct: "AAAA" } } })).data.code, "bad_key");
  assert.equal((await w.call("PUT", `/api/projects/${ch.id}/key`, { body: { key: ch.wrapped, title_enc: "plain title" } })).data.code, "bad_title");
});

test("the key box: PUT (checked), GET as stored, 404 when none, DELETE; another account key refused", async () => {
  const w = await makeWorld();
  const acct = await WT.makeAccountKey();
  await w.call("PUT", "/api/key", { body: { id: acct.id } });   // (as the page before several keys, the one that sends DELETE)
  assert.deepEqual([(await w.call("GET", "/api/keybox")).status, (await w.call("GET", "/api/keybox")).data.code], [404, "no_keybox"]);
  // a cheap box (1 round is refused by the Worker as by the format): shape only, made by hand
  const b64 = (n) => Buffer.from(new Uint8Array(n).fill(7)).toString("base64url");
  const box = { v: 1, kdf: "pbkdf2-sha256", iter: 600000, salt: b64(16), nonce: b64(12), id: acct.id, ct: b64(48) };
  assert.deepEqual((await w.call("PUT", "/api/keybox", { body: box })).data, { ok: true });
  assert.deepEqual((await w.call("GET", "/api/keybox")).data, box);
  assert.deepEqual((await w.call("GET", "/api/account")).data.key, { id: acct.id, box: true, boxes: [acct.id], code: true });
  for (const bad of [{ ...box, iter: 1000 }, { ...box, salt: b64(15) }, { ...box, extra: 1 }, { ...box, kdf: "scrypt" }, { ...box, ct: b64(48) + "=" }])
    assert.equal((await w.call("PUT", "/api/keybox", { body: bad })).data.code, "bad_keybox", JSON.stringify(bad));
  const r = await w.call("PUT", "/api/keybox", { body: { ...box, id: ID2 } });
  assert.deepEqual([r.status, r.data.code], [409, "keybox_wrong_key"]);
  assert.deepEqual((await w.call("DELETE", "/api/keybox")).data, { ok: true });
  assert.equal((await w.call("GET", "/api/keybox")).status, 404);
});

test("POST /api/key/reset: every project and the key box go, then the new id; refused while a project runs", async () => {
  const w = await makeWorld();
  const acct = await accountOf(w);
  await withCode(w);
  const ch = await startedProject(w);
  const b64 = (n) => Buffer.from(new Uint8Array(n).fill(3)).toString("base64url");
  await w.call("PUT", "/api/keybox", { body: { v: 1, kdf: "pbkdf2-sha256", iter: 600000, salt: b64(16), nonce: b64(12), id: acct.id, ct: b64(48) } });
  const busy = await w.call("POST", "/api/key/reset", { body: { id: ID2 } });
  assert.deepEqual([busy.status, busy.data.code], [409, "account_busy"]);
  await runLastTask(w);
  await w.call("GET", `/api/projects/${ch.id}`);
  const other = await newProject(w, { upload: true });
  const r = await w.call("POST", "/api/key/reset", { body: { id: ID2 } });
  assert.deepEqual(r.data, { ok: true });
  assert.deepEqual(w.r2.keys(`ch/${USER}/`), []);
  assert.deepEqual(w.r2.keys(`in/${USER}/`), []);
  assert.equal(w.r2.json(`u/${USER}/keybox.json`), null);
  assert.deepEqual(w.r2.json(`u/${USER}/key.json`), { v: 1, id: ID2, was: [acct.id] });
  assert.deepEqual((await w.call("GET", "/api/projects")).data.jobs, []);
  assert.equal((await w.call("GET", `/api/projects/${other.id}`)).status, 404);
  assert.equal((await w.call("POST", "/api/key/reset", { body: { id: "nope" } })).data.code, "bad_account_id");
});

test("POST /api/account/delete: u/, in/, ch/ of the user, held pages settled, the sign-in user and its rows; others untouched", async () => {
  const w = await makeWorld();
  const ch = await startedProject(w);
  const theirs = await startedProject(w, { user: OTHER });
  await w.call("PUT", "/api/settings", { body: { form: { sfx: true } } });
  await w.call("POST", "/api/favorites", { body: { id: ch.id, on: true } });
  assert.equal((await w.call("POST", "/api/account/delete", { body: {} })).data.code, "account_busy");
  w.advance(60);
  await statusWrites(w, ch.id, { state: "failed", n_pages: 2, n_done: 0, error_code: "fault" });
  const r = await w.call("POST", "/api/account/delete", { body: {} });
  assert.equal(r.data.ok, true);   // + what was kept (test/deletion.test.mjs)
  assert.deepEqual(r.data.kept, { purchase: 0, refund: 0, usage: 0, closing: 0, deletion: 1 });
  for (const p of [`u/${USER}/`, `in/${USER}/`, `ch/${USER}/`]) assert.deepEqual(w.r2.keys(p), [], p);
  assert.ok(w.r2.keys(`ch/${OTHER}/${theirs.id}/`).length > 0);
  assert.ok(w.r2.keys(`u/${OTHER}/`).length > 0);
  assert.deepEqual(w.supa.deletedUsers, [USER]);
  for (const t of ["profiles", "jobs", "credits_ledger"])
    assert.ok(w.supa.tables[t].every((row) => (row.user_id || row.id) !== USER), t);
  assert.ok(w.supa.tables.jobs.some((row) => row.user_id === OTHER));
});
