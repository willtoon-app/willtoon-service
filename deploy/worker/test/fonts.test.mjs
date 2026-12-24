// SPDX-License-Identifier: AGPL-3.0-only
// GET /fonts/<file>: the Worker streams a shipped font from its bucket binding with the API's
// CORS, and never redirects to the store (a redirected CORS request reaches the store as `Origin: null`, which a store
// rule for the site does not match: every font blocked). The browser keeps a font a year (its bytes never change under
// its name); the data centre's cache (caches.default; a stand-in here) keeps a copy so the bucket is read once.
import "../testlib/webcrypto.mjs";
import { test } from "node:test";
import assert from "node:assert/strict";
import { makeWorld, ORIGIN } from "../testlib/world.mjs";

const FONT = "TestRound.ttf";   // the one face the test world's /api/info names
const BYTES = Uint8Array.from({ length: 3000 }, (_, i) => (i * 7 + 3) % 256);

/** A stand-in for Cloudflare's caches.default: by URL; what it keeps is read whole, each match a fresh copy. */
class FakeCache {
  constructor({ fail = false } = {}) {
    this.m = new Map();
    this.puts = 0;
    this.matches = 0;
    this.fail = fail;
  }
  async match(req) {
    this.matches += 1;
    if (this.fail) throw new Error("cache down");
    const k = this.m.get(req.url);
    return k ? new Response(k.bytes.slice(), { status: k.status, headers: k.headers }) : undefined;
  }
  async put(req, resp) {
    if (this.fail) throw new Error("cache down");
    assert.equal(req.method, "GET");
    this.puts += 1;
    this.m.set(req.url, { status: resp.status, headers: [...resp.headers], bytes: new Uint8Array(await resp.arrayBuffer()) });
  }
}

async function world(opts = {}) {
  const w = await makeWorld(opts);
  await w.r2.put(`fonts/${FONT}`, BYTES, { httpMetadata: { contentType: "font/ttf" } });
  const reads = { get: 0, head: 0 };
  const get = w.r2.get.bind(w.r2);
  const head = w.r2.head.bind(w.r2);
  w.r2.get = async (k, o) => { if (k.startsWith("fonts/")) reads.get += 1; return get(k, o); };
  w.r2.head = async (k) => { if (k.startsWith("fonts/")) reads.head += 1; return head(k); };
  return { w, reads };
}
/** The page's request (FontFace / fetch): its Origin, no sign-in. -> {status, headers, bytes} */
async function ask(w, path, { method = "GET", headers = {}, origin = ORIGIN, host = "api.example.test" } = {}) {
  const h = { ...(origin ? { Origin: origin } : {}), ...headers };
  const r = await w.handle(new Request(`https://${host}${path}`, { method, headers: h }), w.env);
  return { status: r.status, headers: r.headers, bytes: new Uint8Array(await r.arrayBuffer()) };
}
const same = (a, b) => a.length === b.length && a.every((x, i) => x === b[i]);
const quiet = async (fn) => {
  const logs = [];
  const saved = console.error;
  console.error = (...a) => logs.push(a.join(" "));
  try {
    return { out: await fn(), logs };
  } finally {
    console.error = saved;
  }
};

test("fonts: a listed font is streamed by the Worker itself: 200, its bytes, the site's CORS, a year's cache; no redirect, no store link", async () => {
  const { w, reads } = await world();
  const r = await ask(w, `/fonts/${FONT}`);
  assert.equal(r.status, 200);
  assert.ok(same(r.bytes, BYTES), "the bytes as stored");
  assert.equal(r.headers.get("Location"), null);
  assert.equal(r.headers.get("Access-Control-Allow-Origin"), ORIGIN);
  assert.equal(r.headers.get("Vary"), "Origin");
  assert.equal(r.headers.get("Content-Type"), "font/ttf");
  assert.equal(r.headers.get("Cache-Control"), "public, max-age=31536000, immutable");
  assert.equal(r.headers.get("X-Content-Type-Options"), "nosniff");
  assert.match(r.headers.get("ETag") || "", /^"e\d+"$/);
  assert.equal(JSON.stringify([...r.headers]).includes("r2.cloudflarestorage.com"), false, "no store address anywhere");
  assert.equal(reads.get, 1);
  // a %-coded name is the same file
  assert.equal((await ask(w, `/fonts/${encodeURIComponent(FONT)}`)).status, 200);
});

test("fonts: no Origin (a direct load, a check script) is answered too, without CORS but with Vary: Origin", async () => {
  const { w } = await world();
  const r = await ask(w, `/fonts/${FONT}`, { origin: "" });
  assert.deepEqual([r.status, r.headers.get("Access-Control-Allow-Origin"), r.headers.get("Vary")], [200, null, "Origin"]);
  assert.ok(same(r.bytes, BYTES));
});

test("fonts: the API's origin rules: another site is refused, nothing read", async () => {
  const { w, reads } = await world();
  for (const o of ["https://evil.example.test", "https://other.example.test", "null"]) {
    const r = await ask(w, `/fonts/${FONT}`, { origin: o });
    assert.deepEqual([r.status, r.headers.get("Access-Control-Allow-Origin")], [403, null], o);
  }
  assert.equal(reads.get, 0);
});

test("fonts: a name /api/info does not list, a broken %-code, or a listed font missing from the bucket: 404 no_font (one alarm for the missing one)", async () => {
  const { w, reads } = await world();
  for (const p of ["/fonts/other.ttf", "/fonts/%E0%A4%A", "/fonts/", `/fonts/../${FONT}`, "/fonts/fonts%2FTestRound.ttf"]) {
    const r = await ask(w, p);
    assert.equal(r.status, 404, p);
    assert.equal(r.headers.get("Access-Control-Allow-Origin"), ORIGIN, `${p}: the page can read the refusal`);
  }
  assert.equal(reads.get, 0, "nothing read for a name not listed");
  await w.r2.delete(`fonts/${FONT}`);
  const { out: r, logs } = await quiet(() => ask(w, `/fonts/${FONT}`));
  assert.equal(r.status, 404);
  assert.equal(JSON.parse(new TextDecoder().decode(r.bytes)).code, "no_font");
  assert.deepEqual(logs.filter((l) => l.startsWith("alarm")), ["alarm: a font /api/info names is not in the store"]);
});

test("fonts: GET and HEAD only; HEAD reads no body", async () => {
  const { w, reads } = await world();
  for (const m of ["POST", "PUT", "DELETE"]) {
    const r = await ask(w, `/fonts/${FONT}`, { method: m });
    assert.equal(r.status, 405, m);
  }
  const h = await ask(w, `/fonts/${FONT}`, { method: "HEAD" });
  assert.deepEqual([h.status, h.bytes.length, h.headers.get("Content-Type"), h.headers.get("Access-Control-Allow-Origin")],
    [200, 0, "font/ttf", ORIGIN]);
  assert.match(h.headers.get("ETag") || "", /^"e\d+"$/);
  assert.deepEqual(reads, { get: 0, head: 1 });
});

test("fonts: If-None-Match with its ETag -> 304 without a body; another tag -> 200", async () => {
  const { w } = await world();
  const tag = (await ask(w, `/fonts/${FONT}`)).headers.get("ETag");
  for (const inm of [tag, `W/${tag}`, `"x", ${tag}`]) {
    const r = await ask(w, `/fonts/${FONT}`, { headers: { "If-None-Match": inm } });
    assert.deepEqual([r.status, r.bytes.length, r.headers.get("ETag"), r.headers.get("Access-Control-Allow-Origin")], [304, 0, tag, ORIGIN], inm);
    assert.equal(r.headers.get("Cache-Control"), "public, max-age=31536000, immutable");
  }
  const r = await ask(w, `/fonts/${FONT}`, { headers: { "If-None-Match": '"other"' } });
  assert.equal(r.status, 200);
  assert.ok(same(r.bytes, BYTES));
});

test("fonts: the data centre's cache: the bucket is read once, every origin gets its own CORS on the cached copy", async () => {
  const cache = new FakeCache();
  const { w, reads } = await world({ cache });
  const a = await ask(w, `/fonts/${FONT}`);
  assert.deepEqual([a.status, cache.puts, reads.get], [200, 1, 1]);
  assert.deepEqual([...cache.m.keys()], [`https://api.example.test/fonts/${FONT}`], "one copy per file, kept without CORS");
  assert.equal(new Map(cache.m.values().next().value.headers).get("access-control-allow-origin"), undefined);
  // a second read, a query added, a direct load: from the cache, the bucket untouched (even with the file gone from it)
  await w.r2.delete(`fonts/${FONT}`);
  const b = await ask(w, `/fonts/${FONT}?v=2`);
  const c = await ask(w, `/fonts/${FONT}`, { origin: "" });
  assert.deepEqual([b.status, c.status, reads.get, cache.puts], [200, 200, 1, 1]);
  assert.ok(same(b.bytes, BYTES) && same(c.bytes, BYTES));
  assert.deepEqual([b.headers.get("Access-Control-Allow-Origin"), c.headers.get("Access-Control-Allow-Origin")], [ORIGIN, null]);
  // a HEAD and a 304 from the cached copy
  const h = await ask(w, `/fonts/${FONT}`, { method: "HEAD" });
  const n = await ask(w, `/fonts/${FONT}`, { headers: { "If-None-Match": a.headers.get("ETag") } });
  assert.deepEqual([h.status, h.bytes.length, n.status, reads.get + reads.head], [200, 0, 304, 1]);
});

test("fonts on a *.workers.dev host (no Cache API there): no match, no put, no copy of the body; every read from the bucket", async () => {
  const cache = new FakeCache();
  const { w, reads } = await world({ cache });
  const clone = Response.prototype.clone;
  let clones = 0;
  Response.prototype.clone = function (...a) { clones += 1; return clone.apply(this, a); };
  let a; let b; let c; let h; let n;
  try {
    const host = "transapp-api.someone.workers.dev";
    a = await ask(w, `/fonts/${FONT}`, { host });
    b = await ask(w, `/fonts/${FONT}`, { host: "TransApp-API.Someone.Workers.Dev" });   // (a host name in any case)
    c = await ask(w, `/fonts/${FONT}`, { host, origin: "" });
    h = await ask(w, `/fonts/${FONT}`, { host, method: "HEAD" });
    n = await ask(w, `/fonts/${FONT}`, { host, headers: { "If-None-Match": a.headers.get("ETag") } });
  } finally {
    Response.prototype.clone = clone;
  }
  assert.deepEqual([cache.matches, cache.puts, cache.m.size, clones], [0, 0, 0, 0], "the cache untouched, the body never copied");
  assert.deepEqual([a.status, b.status, c.status, h.status, n.status], [200, 200, 200, 200, 304]);
  assert.deepEqual([reads.get, reads.head], [4, 1], "each GET from the bucket (the 304 too: no copy to compare), the HEAD by its head");
  assert.ok(same(a.bytes, BYTES) && same(b.bytes, BYTES) && same(c.bytes, BYTES));
  assert.deepEqual([h.bytes.length, n.bytes.length], [0, 0]);
  assert.deepEqual([a.headers.get("Access-Control-Allow-Origin"), c.headers.get("Access-Control-Allow-Origin")], [ORIGIN, null]);
  assert.equal(a.headers.get("Cache-Control"), "public, max-age=31536000, immutable", "the browser still keeps it a year");
  // a custom domain is unchanged, also one whose name only contains workers.dev: matched, put once, the bucket read once
  for (const host of ["api.example.test", "workers.dev.example.test"]) {
    const c2 = new FakeCache();
    const { w: w2, reads: r2 } = await world({ cache: c2 });
    const x = await ask(w2, `/fonts/${FONT}`, { host });
    const y = await ask(w2, `/fonts/${FONT}`, { host });
    assert.deepEqual([x.status, y.status, c2.matches, c2.puts, r2.get], [200, 200, 2, 1, 1], host);
    assert.ok(same(y.bytes, BYTES), host);
  }
});

test("fonts: a cache that fails is a miss: the font comes from the bucket", async () => {
  const { w, reads } = await world({ cache: new FakeCache({ fail: true }) });
  const r = await ask(w, `/fonts/${FONT}`);
  assert.deepEqual([r.status, reads.get], [200, 1]);
  assert.ok(same(r.bytes, BYTES));
});
