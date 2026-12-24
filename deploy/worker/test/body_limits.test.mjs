// SPDX-License-Identifier: AGPL-3.0-only
// Request bodies are read only up to their limit (src/http.js readText): a JSON body (readJSON, 64 KiB, a task's 1 MiB)
// and a payment event's raw body (pay_common.js WEBHOOK_BODY_MAX, 2 MiB, before its signature is checked) are refused
// from their Content-Length, or as soon as a stream without one passes the limit; the rest is never pulled. Bodies
// under the limit read as request.text() reads them. Made-up bodies and keys (no network).
import "../testlib/webcrypto.mjs";
import { test } from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { makeWorld, payRefFor, USER } from "../testlib/world.mjs";
import { readText, readJSON, BODY_MAX } from "../src/http.js";
import { WEBHOOK_BODY_MAX } from "../src/pay_common.js";

const KIB = 1024;
const CHUNK = 16 * KIB, CHUNKS = 320;   // 5 MiB in 16 KiB pieces, no Content-Length

/** A body stream that counts what was pulled from it. */
function source(chunks = CHUNKS, size = CHUNK, byte = 0x20) {
  const s = { pulled: 0, bytes: 0, cancelled: false };
  s.body = new ReadableStream({
    pull(c) {
      if (s.pulled >= chunks) return c.close();
      s.pulled++;
      s.bytes += size;
      c.enqueue(new Uint8Array(size).fill(byte));
    },
    cancel() { s.cancelled = true; },
  }, { highWaterMark: 0 });   // nothing pulled before a read
  return s;
}
const streamed = (url, s, headers, method = "POST") => new Request(url, { method, headers, body: s.body, duplex: "half" });
const answer = async (r) => ({ status: r.status, data: await r.json() });

test("a JSON route: 5 MiB streamed without Content-Length is refused at 64 KiB, the rest never pulled", async () => {
  const w = await makeWorld();
  const s = source();
  const r = await answer(await w.handle(streamed("https://api.example.test/api/keybox", s,
    { Authorization: `Bearer ${await w.tokenFor(USER)}`, "Content-Type": "application/json", Origin: "https://app.example.test" }, "PUT"), w.env));
  assert.deepEqual([r.status, r.data.code, r.data.max_kb], [413, "body_too_large", 64]);
  assert.ok(s.bytes <= BODY_MAX + 2 * CHUNK, `pulled ${s.bytes} bytes`);
  assert.equal(s.cancelled, true);
});

test("the payment webhook: 5 MiB streamed is refused at 2 MiB before the signature, nothing recorded", async () => {
  const w = await makeWorld();
  const polar = source();
  const ts = String(Math.floor(w.now / 1000));
  const b = await answer(await w.handle(streamed("https://api.example.test/webhooks/polar", polar,
    { "Content-Type": "application/json", "webhook-id": "msg_big", "webhook-timestamp": ts, "webhook-signature": "v1,AAAA" }), w.env));
  assert.deepEqual([b.status, b.data.code, b.data.max_kb], [413, "body_too_large", 2048]);
  assert.ok(polar.bytes <= WEBHOOK_BODY_MAX + 2 * CHUNK, `pulled ${polar.bytes} bytes`);
  assert.equal(polar.cancelled, true);
  assert.equal(w.supa.tables.webhook_events.length, 0);
  // under the limit: read in full and checked as before (a bad signature, not "too large")
  const small = source(64);   // 1 MiB
  const c = await answer(await w.handle(streamed("https://api.example.test/webhooks/polar", small,
    { "Content-Type": "application/json", "webhook-id": "msg_small", "webhook-timestamp": ts, "webhook-signature": "v1,AAAA" }), w.env));
  assert.deepEqual([c.status, c.data.code, small.pulled], [401, "webhook_bad_signature", 64]);
});

test("a declared Content-Length over the limit: refused before anything is pulled", async () => {
  for (const [max, len] of [[BODY_MAX, BODY_MAX + 1], [WEBHOOK_BODY_MAX, 100 * 1024 * KIB]]) {
    const s = source();
    const req = { headers: new Headers({ "Content-Length": String(len) }), body: s.body };
    await assert.rejects(readText(req, max), (e) => e.status === 413 && e.code === "body_too_large");
    assert.equal(s.pulled, 0);
  }
});

test("readText reads as request.text() does: exactly the limit, a character split across pieces, a bad byte, a BOM, no body", async () => {
  // exactly the limit passes, one byte more does not (no Content-Length)
  assert.equal((await readText({ headers: new Headers(), body: source(4, 16).body }, 64)).length, 64);
  await assert.rejects(readText({ headers: new Headers(), body: source(5, 13).body }, 64), (e) => e.status === 413);
  const bytes = [Uint8Array.of(0xef, 0xbb, 0xbf), new TextEncoder().encode('{"t":"한국어 ✓ 日本語"}'), Uint8Array.of(0xff, 0x7d)];
  const all = new Uint8Array(bytes.reduce((n, b) => n + b.length, 0));
  let at = 0;
  for (const b of bytes) { all.set(b, at); at += b.length; }
  const oneByOne = new ReadableStream({
    start(c) { for (const x of all) c.enqueue(Uint8Array.of(x)); c.close(); },
  });
  const want = await new Request("https://x.example.test/", { method: "POST", body: all }).text();
  assert.equal(await readText({ headers: new Headers(), body: oneByOne }, 1024), want);
  assert.equal(await readText({ headers: new Headers(), body: null }, 1024), "");
  // readJSON as before: an empty optional body, a body up to the limit, one byte over it
  assert.deepEqual(await readJSON(new Request("https://x.example.test/", { method: "POST" }), { optional: true }), {});
  const fit = JSON.stringify({ k: "x".repeat(BODY_MAX - 8) });
  assert.equal(fit.length, BODY_MAX);
  assert.equal((await readJSON(new Request("https://x.example.test/", { method: "POST", body: fit }))).k.length, BODY_MAX - 8);
  await assert.rejects(readJSON(new Request("https://x.example.test/", { method: "POST", body: fit + " " })), (e) => e.status === 413);
});

test("a normal payment event still credits once (the bounded read hands verify the same text)", async () => {
  const w = await makeWorld();
  const ref = payRefFor(w, USER, "polar");
  const raw = JSON.stringify({ type: "order.paid", timestamp: "2026-11-24T03:00:00Z",
    data: { id: "ord_ok", status: "paid", paid: true, customer_id: "c1", product_id: "pro_polar_100", metadata: { reference_id: ref },
      total_amount: 1000, currency: "usd", billing_address: { country: "KR", city: "서울" } } });
  const ts = Math.floor(w.now / 1000);
  const sig = `v1,${createHmac("sha256", Buffer.from("dGVzdHNlY3JldA==", "base64")).update(`msg_ok.${ts}.${raw}`).digest("base64")}`;
  const s = new ReadableStream({ start(c) { const b = new TextEncoder().encode(raw); for (let i = 0; i < b.length; i += 7) c.enqueue(b.slice(i, i + 7)); c.close(); } });
  const r = await answer(await w.handle(new Request("https://api.example.test/webhooks/polar", { method: "POST",
    headers: { "Content-Type": "application/json", "webhook-id": "msg_ok", "webhook-timestamp": String(ts), "webhook-signature": sig }, body: s, duplex: "half" }), w.env));
  assert.deepEqual([r.status, r.data], [202, { ok: true, added: true }]);
  assert.equal(w.supa.balance(USER), 100);
});

test("each piece is copied as it comes and not kept: tiny pieces cost no more than the bytes", async () => {
  // a stream that hands out one and the same buffer, refilled for every piece: a reader that kept the pieces would see
  // only the last one, many times over
  const text = "abcdefghij".repeat(100);
  const piece = new Uint8Array(2);
  let at = 0;
  const reused = new ReadableStream({
    pull(c) {
      if (at >= text.length) return c.close();
      piece[0] = text.charCodeAt(at);
      piece[1] = text.charCodeAt(at + 1);
      at += 2;
      c.enqueue(piece);
    },
  }, { highWaterMark: 0 });
  assert.equal(await readText({ headers: new Headers(), body: reused }, BODY_MAX), text);
  // one-byte pieces up to the limit and one past it (64 KiB + 1 reads, each piece dropped once copied)
  assert.equal((await readText({ headers: new Headers(), body: source(BODY_MAX, 1).body }, BODY_MAX)).length, BODY_MAX);
  const s = source(BODY_MAX + 10, 1);
  await assert.rejects(readText({ headers: new Headers(), body: s.body }, BODY_MAX), (e) => e.status === 413);
  assert.deepEqual([s.bytes, s.cancelled], [BODY_MAX + 1, true]);
});
