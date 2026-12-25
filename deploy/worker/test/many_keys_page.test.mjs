// SPDX-License-Identifier: AGPL-3.0-only
// An account with several keys, the page's part of it (web/crypto.js sealKeyBoxes, openKeyBoxes) against the Worker: what a
// password opens after each write of the boxes. What the Worker itself takes and refuses: many_keys.test.mjs.
import "../testlib/webcrypto.mjs";
import { test } from "node:test";
import assert from "node:assert/strict";
import { makeWorld, newProject, accountOf, WT, USER } from "../testlib/world.mjs";

const PASS = "a password chosen later", CHEAP = { user: USER, iter: 600000 };
const get = async (w, path) => (await w.call("GET", path)).data;
const put = (w, path, body) => w.call("PUT", path, { body });
const stored = (w) => w.r2.json(`u/${USER}/keybox.json`);
const nonces = (f) => (f ? [f, ...(f.more || [])].map((b) => b.nonce) : []);
const ids = (f) => (f ? [f, ...(f.more || [])].map((b) => b.id) : []);
const titleOf = (acct, row) => WT.decryptText(acct.ak, row.title_enc, { user: USER, ctx: `title:${row.id}` });

test("a box sent along as it is goes on opening with the password it was made under", async () => {
  const w = await makeWorld();
  const first = await accountOf(w), other = await WT.makeAccountKey();
  await newProject(w, { title: "Here" });
  await newProject(w, { title: "There", own: other });
  await put(w, "/api/keybox", { boxes: await WT.sealKeyBoxes([first, other], PASS, CHEAP), was: [] });
  const before = stored(w), mine = await WT.sealKeyBoxes([first], "a newer password", CHEAP);
  assert.equal((await put(w, "/api/keybox", { boxes: [...mine, before.more[0]], was: nonces(before) })).status, 200);
  const all = [stored(w), ...stored(w).more];
  assert.deepEqual((await WT.openKeyBoxes(all, PASS, { user: USER })).keys.map((k) => k.id), [other.id]);
  assert.deepEqual((await WT.openKeyBoxes(all, "a newer password", { user: USER })).keys.map((k) => k.id), [first.id]);
});

test("a second device from beginning to end: its own comics, the password, both devices open everything", async () => {
  const w = await makeWorld();
  const phone = await accountOf(w), pc = await WT.makeAccountKey();   // (the phone was first)
  const a = await newProject(w, { title: "From the phone" }), b = await newProject(w, { title: "From the computer", own: pc });
  await put(w, "/api/keybox", { boxes: await WT.sealKeyBoxes([phone], PASS, CHEAP), was: [] });
  // the computer types the password, and adds its own key because it made a project already
  const f = await get(w, "/api/keybox"), opened = await WT.openKeyBoxes([f], PASS, { user: USER });
  assert.deepEqual(opened.keys.map((k) => k.id), [phone.id]);
  const mine = await WT.sealKeyBoxes([pc], PASS, { user: USER, like: f });
  assert.equal((await put(w, "/api/keybox", { boxes: [f, ...mine], was: nonces(f) })).status, 200);
  const rows = (await get(w, "/api/projects")).jobs, row = (c) => rows.find((r) => r.id === c.id);
  assert.equal(await titleOf(opened.keys[0], row(a)), "From the phone");
  // the phone types it once and opens the computer's
  const g = await get(w, "/api/keybox"), all = await WT.openKeyBoxes([g, ...g.more], PASS, { user: USER });
  assert.equal(await titleOf(all.keys.find((k) => k.id === row(b).kid), row(b)), "From the computer");
  // another password: the old one opens nothing any more
  await put(w, "/api/keybox", { boxes: await WT.sealKeyBoxes(all.keys, "quite another one", CHEAP), was: nonces(g) });
  const h = await get(w, "/api/keybox");
  await assert.rejects(WT.openKeyBoxes([h, ...h.more], PASS, { user: USER }), { code: "auth" });
  assert.equal((await WT.openKeyBoxes([h, ...h.more], "quite another one", { user: USER })).keys.length, 2);
});

test("a password set on the page before several keys: each password opens its box, and one new password brings them together", async () => {
  const w = await makeWorld();
  const first = await accountOf(w), second = await WT.makeAccountKey();
  await newProject(w, { title: "First" });
  await newProject(w, { title: "Second", own: second });
  await put(w, "/api/keybox", { boxes: await WT.sealKeyBoxes([first, second], PASS, CHEAP), was: [] });
  const [anew] = await WT.sealKeyBoxes([first], "set on the older page", CHEAP);
  assert.deepEqual((await put(w, "/api/keybox", anew)).data, { ok: true });
  const both = [stored(w), ...stored(w).more];
  assert.deepEqual((await WT.openKeyBoxes(both, PASS, { user: USER })).keys.map((k) => k.id), [second.id]);
  assert.deepEqual((await WT.openKeyBoxes(both, "set on the older page", { user: USER })).keys.map((k) => k.id), [first.id]);
  assert.equal((await put(w, "/api/keybox", { boxes: await WT.sealKeyBoxes([first, second], PASS, CHEAP), was: nonces(stored(w)) })).status, 200);
  assert.deepEqual(ids(stored(w)), [first.id, second.id]);
  assert.equal((await WT.openKeyBoxes([stored(w), ...stored(w).more], PASS, { user: USER })).keys.length, 2);
});
