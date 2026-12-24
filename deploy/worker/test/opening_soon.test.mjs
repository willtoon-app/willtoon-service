// SPDX-License-Identifier: AGPL-3.0-only
// "Opening soon" (src/soon.js): with features.opening_soon in the build, only the accounts named in OPENING_SOON_ALLOW
// use the service; every other account gets 403 opening_soon on each write, on GET /api/account and its history (no
// project, task, free credit, purchase, key or setting; nothing stored, not even a profile read), while its deletion and
// the reads stay open. GET /api/info says so to everyone. Without the switch nothing changes. Made-up accounts only.
import "../testlib/webcrypto.mjs";
import { test } from "node:test";
import assert from "node:assert/strict";
import { makeWorld, startedProject, runLastTask, sealFor, INFO, ORIGIN, USER, OTHER, WT } from "../testlib/world.mjs";
import { allowedIds, soonOn, soonGate } from "../src/soon.js";

const SOON = { ...INFO, features: { ...INFO.features, opening_soon: true } };
const soonWorld = (allow, env = {}) => makeWorld({ info: SOON, env: { ...(allow === undefined ? {} : { OPENING_SOON_ALLOW: allow }), ...env } });
const nothingStored = (w, user) => {
  for (const p of [`u/${user}/`, `in/${user}/`, `ch/${user}/`]) assert.deepEqual(w.r2.keys(p), [], p);
};
const profileReads = (w, from) => w.supa.calls.slice(from).filter((c) => c.table === "profiles" || c.table.startsWith("rpc/")).length;

async function writesOf(w, ch) {
  const k = await WT.makeAccountKey();
  const box = { v: 1, kdf: "pbkdf2-sha256", iter: 600000, salt: "AAAAAAAAAAAAAAAAAAAAAA==", nonce: "AAAAAAAAAAAAAAAA", id: k.id,
    ct: "A".repeat(64) };
  const id = ch ? ch.id : "made-up-project";
  const envelope = ch ? await sealFor(w, ch, "redo", { page: "001", what: "read" }) : "x";
  return [
    ["PUT", "/api/settings", { form: { sfx: true } }],
    ["PUT", "/api/key", { id: k.id }],
    ["POST", "/api/projects", { options: { src: "ja", dst: "ko" }, pages: 1,
      files: [{ obj: "f001", size: 100, kind: "page" }, { obj: "manifest", size: 100, kind: "manifest" }] }],
    ["PUT", "/api/keybox", box],
    ["DELETE", "/api/keybox", undefined],
    ["POST", "/api/key/reset", { id: k.id }],
    ["POST", "/api/favorites", { id, on: true }],
    ["POST", "/api/orders", { kind: "projects", ids: [id] }],
    ["POST", `/api/projects/${id}/redo`, { envelope }],
    ["POST", `/api/projects/${id}/rename`, { title_enc: "x" }],
    ["POST", `/api/projects/${id}/delete`, {}],
    ["POST", "/api/account/refund", { orders: ["made_up_order_1"] }],
    ["POST", "/api/pay/polar", {}],   // no order reference, so no purchase
  ];
}

test("allowedIds: user ids separated by commas, spaces or new lines, any case; other entries ignored; none = empty", () => {
  assert.deepEqual([...allowedIds({})], []);
  assert.deepEqual([...allowedIds({ OPENING_SOON_ALLOW: "" })], []);
  assert.deepEqual([...allowedIds({ OPENING_SOON_ALLOW: "  \n , " })], []);
  const ids = allowedIds({ OPENING_SOON_ALLOW: ` ${USER.toUpperCase()},\n${OTHER}  a/b , * ,x@y.z` });
  assert.deepEqual([...ids].sort(), [USER, OTHER].sort());
  assert.deepEqual([...allowedIds({ OPENING_SOON_ALLOW: OTHER })], [OTHER]);   // a changed secret is read again
  assert.deepEqual([...allowedIds({ OPENING_SOON_ALLOW: 42 })], []);   // not a text: nobody
  assert.equal(soonOn(SOON), true);
  assert.equal(soonOn(INFO), false);
  assert.equal(soonOn({ features: { opening_soon: "true" } }), false);   // only the built-in true switches it on
  assert.equal(soonOn(null), false);
  assert.doesNotThrow(() => soonGate({ info: INFO, env: {}, user: USER }));
  assert.doesNotThrow(() => soonGate({ info: SOON, env: { OPENING_SOON_ALLOW: USER.toUpperCase() }, user: USER }));
  assert.throws(() => soonGate({ info: SOON, env: { OPENING_SOON_ALLOW: OTHER }, user: USER }),
    (e) => e.status === 403 && e.code === "opening_soon");
  assert.throws(() => soonGate({ info: SOON, env: {}, user: USER }), (e) => e.code === "opening_soon");
  assert.throws(() => soonGate({ info: SOON, env: { OPENING_SOON_ALLOW: USER }, user: "" }), (e) => e.code === "opening_soon");
});

test("without the switch: no features.opening_soon, every account writes as before (OPENING_SOON_ALLOW not read)", async () => {
  const w = await makeWorld({ env: { OPENING_SOON_ALLOW: OTHER } });
  const info = await w.call("GET", "/api/info", { token: null });
  assert.equal(info.status, 200);
  assert.equal("opening_soon" in info.data.features, false);
  assert.equal((await w.call("PUT", "/api/settings", { body: { form: { sfx: true } } })).status, 200);
  assert.equal((await w.call("GET", "/api/account")).status, 200);
});

test("switch on, not on the list: 403 opening_soon on every write and on the account's reads, nothing stored, no profile read", async () => {
  const w = await soonWorld(OTHER);
  const info = await w.call("GET", "/api/info", { token: null, headers: { Origin: ORIGIN } });
  assert.deepEqual([info.status, info.data.features.opening_soon], [200, true]);
  const from = w.supa.calls.length;
  for (const [m, p, body] of await writesOf(w, null)) {
    const r = await w.call(m, p, { body });
    assert.deepEqual([r.status, r.data.code], [403, "opening_soon"], `${m} ${p}`);
    assert.match(r.data.error, /opening day/);
  }
  for (const p of ["/api/account", "/api/account/history"]) {
    const r = await w.call("GET", p);
    assert.deepEqual([r.status, r.data.code], [403, "opening_soon"], p);
  }
  assert.equal(profileReads(w, from), 0);   // refused before the free allowance's guard: no free credit decided or given
  nothingStored(w, USER);
  assert.ok(!w.supa.tables.profiles?.some((p) => p.id === USER && p.free_state));
  // the reads stay open (nothing to read) and the deletion is never locked out
  assert.deepEqual((await w.call("GET", "/api/projects")).data.jobs, []);
  const del = await w.call("POST", "/api/account/delete", { body: {} });
  assert.deepEqual([del.status, del.data.ok], [200, true]);
  nothingStored(w, USER);
});

test("switch on, no list at all (missing or empty secret): nobody uses the service; the refund claim and webhooks are untouched", async () => {
  for (const allow of [undefined, "", " , "]) {
    const w = await soonWorld(allow);
    for (const user of [USER, OTHER]) {
      const r = await w.call("PUT", "/api/settings", { body: { form: { sfx: true } }, user });
      assert.deepEqual([r.status, r.data.code], [403, "opening_soon"], `${JSON.stringify(allow)} ${user}`);
    }
    const claim = await w.call("POST", "/api/refund/claim", { body: { order: "made_up_order_1" }, token: null });
    assert.deepEqual([claim.status, claim.data.code], [200, "claim_received"]);
    const hook = await w.call("POST", "/webhooks/polar", { raw: "{}", token: null, headers: { Origin: "" } });
    assert.notEqual(hook.data?.code, "opening_soon");
  }
});

test("switch on, on the list: the account works as before (project, task, free credits); the other account is refused", async () => {
  const w = await soonWorld(`${USER}\n`);
  const ch = await startedProject(w);
  await runLastTask(w);
  assert.equal((await w.call("GET", `/api/projects/${ch.id}`)).data.state, "done");
  const acct = await w.call("GET", "/api/account");
  assert.equal(acct.status, 200);
  assert.ok(Number(acct.data.free_left) > 0, "free credits as usual");
  for (const [m, p, body] of (await writesOf(w, ch)).filter(([, p]) => !p.startsWith("/api/pay/") && !p.endsWith("/delete"))) {
    const r = await w.call(m, p, { body, user: OTHER });
    assert.equal(r.status, r.data?.code === "opening_soon" ? 403 : -1, `${m} ${p} for the other account`);
  }
  nothingStored(w, OTHER);
  // the listed account's own pay and delete routes are not stopped by the switch (what they answer is their own)
  for (const [m, p, body] of [["POST", "/api/pay/polar", {}], ["POST", `/api/projects/${ch.id}/delete`, {}]]) {
    const r = await w.call(m, p, { body });
    assert.notEqual(r.data?.code, "opening_soon", `${m} ${p}`);
  }
});

test("the dotted-Gmail check while the switch is on (deploy/RUNBOOK.md G6): two listed accounts of one mailbox, the second gets no free credits", async () => {
  const A = "aaaaaaaa-0000-4000-8000-000000000001", B = "aaaaaaaa-0000-4000-8000-000000000002";
  const w = await soonWorld(`${A},${B}`, { BOX_BILLING: "1", FREE_CREDITS_PER_MONTH: "300" });
  const as = async (user, email) => w.call("GET", "/api/account", { user, token: await w.tokenFor(user, { email }) });
  const a = await as(A, "made.up.owner@gmail.com");
  assert.deepEqual([a.status, a.data.free_block, a.data.free_left], [200, undefined, 300]);
  const b = await as(B, "madeupowner@gmail.com");
  assert.deepEqual([b.status, b.data.free_block], [200, "mailbox"]);
  // a third account of the same mailbox that is not listed: refused by the switch before the guard looks at it
  const c = await as(OTHER, "made.upowner@gmail.com");
  assert.deepEqual([c.status, c.data.code], [403, "opening_soon"]);
});
