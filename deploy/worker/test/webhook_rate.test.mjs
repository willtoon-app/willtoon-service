// SPDX-License-Identifier: AGPL-3.0-only
// The payment webhook's limit per address (src/index.js RATE_WEBHOOK, unbound: RATE_IP): counted before the body is
// read, per address as Cloudflare saw it; a delivery refused by it is not recorded, so the reseller's retry of the same
// event (same event id) is taken once. Made-up events, secrets and addresses only (203.0.113.0/24, a documentation range).
import "../testlib/webcrypto.mjs";
import { test } from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { makeWorld, payRefFor, USER } from "../testlib/world.mjs";
import { FakeLimiter } from "../testlib/fakes.mjs";

const KEY = Buffer.from("dGVzdHNlY3JldA==", "base64");   // the test world's Polar secret after "whsec_"
const polarEvent = (orderId, ref) => JSON.stringify({
  type: "order.paid", timestamp: "2026-11-24T03:00:00Z",
  data: { id: orderId, status: "paid", paid: true, customer_id: "c1", product_id: "pro_polar_100", metadata: { reference_id: ref } },
});
const polarSig = (id, ts, raw) => ({ "webhook-id": id, "webhook-timestamp": String(ts),
  "webhook-signature": `v1,${createHmac("sha256", KEY).update(`${id}.${ts}.${raw}`).digest("base64")}` });

// a body that says when it is read (the stream's first pull)
function watchedBody(text) {
  const seen = { read: false };
  const bytes = new TextEncoder().encode(text);
  const body = new ReadableStream({ pull(c) { seen.read = true; c.enqueue(bytes); c.close(); } }, { highWaterMark: 0 });
  return { body, seen };
}

// refused by the signature check (no headers: 400 webhook_bad_headers; a wrong signature: 401), never by the limit
const bySignature = (r) => [400, 401].includes(r.status) && r.data.code !== "rate_limited";

async function post(w, path, body, ip, headers = {}) {
  const r = await w.handle(new Request(`https://api.example.test${path}`, { method: "POST", body, duplex: "half",
    headers: { "Content-Type": "application/json", ...(ip ? { "CF-Connecting-IP": ip } : {}), ...headers } }), w.env);
  return { status: r.status, data: await r.json() };
}

test("per address, before the body is read: the third unsigned event from one address in a window is 429, its body unread", async () => {
  for (const path of ["/webhooks/polar"]) {
    const w = await makeWorld({ env: { RATE_WEBHOOK: new FakeLimiter(2) } });
    for (let i = 0; i < 2; i++) {
      const r = await post(w, path, "{}", "203.0.113.5");
      assert.ok(bySignature(r), `${path}: ${r.status} ${JSON.stringify(r.data)}`);
    }
    const { body, seen } = watchedBody("{}");
    const r = await post(w, path, body, "203.0.113.5");
    assert.deepEqual([r.status, r.data.code], [429, "rate_limited"], path);
    assert.equal(seen.read, false, `${path}: the refused body was never read`);
    // another address has its own count (an IPv6 address by its /64: src/netkey.js)
    assert.notEqual((await post(w, path, "{}", "203.0.113.6")).status, 429);
    assert.equal(w.supa.tables.webhook_events.length, 0);
  }
});

test("a signed event refused by the limit is not recorded: the reseller's retry (same event id) adds the credits once", async () => {
  const lim = new FakeLimiter(1);
  const w = await makeWorld({ env: { RATE_WEBHOOK: lim } });
  const ts = Math.floor(w.now / 1000);
  const raw = polarEvent("ord_r1", payRefFor(w, USER, "polar"));
  const sig = polarSig("msg_r1", ts, raw);
  assert.ok(bySignature(await post(w, "/webhooks/polar", "{}", "203.0.113.7")));   // the window's one
  const no = await post(w, "/webhooks/polar", raw, "203.0.113.7", sig);
  assert.deepEqual([no.status, no.data.code], [429, "rate_limited"]);
  assert.equal(w.supa.balance(USER), 0);
  assert.equal(w.supa.tables.webhook_events.length, 0, "a refused delivery is not remembered");
  lim.counts.clear();   // the next window: the reseller's retry
  const ok = await post(w, "/webhooks/polar", raw, "203.0.113.7", sig);
  assert.deepEqual([ok.status, ok.data], [202, { ok: true, added: true }]);
  assert.equal(w.supa.balance(USER), 100);
  lim.counts.clear();   // a later window: the same event delivered once more is a duplicate
  const dup = await post(w, "/webhooks/polar", raw, "203.0.113.7", sig);
  assert.equal(dup.data.duplicate, true);
  assert.equal(w.supa.balance(USER), 100);
});

test("unbound RATE_WEBHOOK: RATE_IP counts the webhooks under a key of their own; neither bound: no limit (as before)", async () => {
  const ipLim = new FakeLimiter(1);
  const w = await makeWorld({ env: { RATE_IP: ipLim } });
  assert.ok(bySignature(await post(w, "/webhooks/polar", "{}", "203.0.113.8")));
  assert.equal((await post(w, "/webhooks/polar", "{}", "203.0.113.8")).status, 429);
  assert.deepEqual([...ipLim.counts.keys()], ["webhook:203.0.113.8"]);
  const free = await makeWorld();
  for (let i = 0; i < 5; i++) assert.ok(bySignature(await post(free, "/webhooks/polar", "{}", "203.0.113.9")));
});

test("wrangler.toml binds RATE_WEBHOOK per 60 s with a namespace of its own", async () => {
  const fs = await import("node:fs");
  const toml = fs.readFileSync(new URL("../wrangler.toml", import.meta.url), "utf8");
  const blocks = toml.split("[[ratelimits]]").slice(1);
  const mine = blocks.find((b) => /name = "RATE_WEBHOOK"/.test(b));
  assert.ok(mine, "bound");
  assert.match(mine, /limit = 60\n\s*period = 60/);
  const ids = blocks.map((b) => /namespace_id = "(\d+)"/.exec(b)[1]);
  assert.equal(new Set(ids).size, ids.length, "namespace ids unique");
});
