// SPDX-License-Identifier: AGPL-3.0-only
// The Korean terms page's seller box (src/seller.js): GET /api/seller answers the three secrets to the site's page only
// (an allowed Origin; none or another: 403), every answer (refusals too) no-store + X-Robots-Tag noindex, its own limit
// per address (RATE_SELLER; unbound: RATE_IP) on top of RATE_IP, 503 seller_unset while any secret is empty or a
// YOUR-… placeholder, GET only; the API host's /robots.txt (Disallow: /); and no value in any log line, also when the
// route faults. The Korean pages' bottom line (?at=front): {front: false} without a value until the built packs are live
// ones, then five values; /api/info features.seller_front says the same. Made-up values only.
import "../testlib/webcrypto.mjs";
import { test } from "node:test";
import assert from "node:assert/strict";
import { makeApp } from "../src/index.js";
import { sellerOf, payLive, ROBOTS_TXT } from "../src/seller.js";
import { FakeR2, FakeLimiter } from "../testlib/fakes.mjs";
import { INFO, ORIGIN, SUPA } from "../testlib/world.mjs";

// every console line of this file's tests (the Worker logs with console.error); scanned for the values at the end
const LOGS = [];
for (const k of ["log", "error", "warn", "info", "debug"]) console[k] = (...a) => { LOGS.push(a.map((x) => String(x)).join(" ")); };

const NAME = "ZZSELLERNAME 가상", ADDRESS = "ZZSELLERADDR 가상시 1", PHONE = "000-0000-0001";
const BUSINESS = "ZZSELLERBIZ 가상상회", REG_NO = "000-00-00002";
const MARKERS = ["ZZSELLERNAME", "ZZSELLERADDR", "000-0000-0001", "ZZSELLERBIZ", "000-00-00002"];
const SET = { SELLER_NAME: NAME, SELLER_ADDRESS: ADDRESS, SELLER_PHONE: PHONE };
const SET5 = { ...SET, SELLER_BUSINESS: BUSINESS, SELLER_REG_NO: REG_NO };
const polarAt = (host) => ({ packs: [{ link: `https://${host}/polar_cl_madeup`, credits: 900 }] });
const infoWith = (pay) => ({ ...INFO, features: { ...INFO.features, pay } });
const LIVE = infoWith({ polar: polarAt("buy.polar.sh") });

function world({ env = SET, sellerLimit = 1000, ipLimit = 1000, noSellerBinding = false, info = INFO } = {}) {
  const calls = [];
  const fetch = async (url) => { calls.push(String(url)); throw new Error(`unexpected fetch ${url}`); };
  const full = { BUCKET: new FakeR2(), RATE_API: new FakeLimiter(1000), RATE_TASKS: new FakeLimiter(1000), RATE_IP: new FakeLimiter(ipLimit),
    SUPABASE_URL: SUPA, SUPABASE_SERVICE_KEY: "eyJ.test.service", ALLOWED_ORIGINS: ORIGIN, ...env };
  if (!noSellerBinding) full.RATE_SELLER = new FakeLimiter(sellerLimit);
  const handle = makeApp({ fetch, now: () => Date.UTC(2026, 11, 17), info });
  async function call(method, path, { origin = ORIGIN, ip = "203.0.113.9", headers = {} } = {}) {
    const h = { ...headers };
    if (origin) h.Origin = origin;
    if (ip) h["CF-Connecting-IP"] = ip;
    const resp = await handle(new Request(`https://api.example.test${path}`, { method, headers: h }), full);
    const text = method === "HEAD" ? "" : await resp.text();
    let data = text;
    try { data = JSON.parse(text); } catch (e) { /* robots.txt */ }
    return { status: resp.status, data, text, headers: resp.headers };
  }
  return { env: full, call, calls };
}
const PRIVATE = (r) => {
  assert.equal(r.headers.get("cache-control"), "no-store");
  assert.equal(r.headers.get("x-robots-tag"), "noindex, nofollow, noarchive, nosnippet");
};
const noMarker = (s, what) => { for (const m of MARKERS) assert.ok(!String(s).includes(m), `${what} holds ${m}`); };

test("GET /api/seller from the site's page: the three values, no-store, noindex, the site's CORS only", async () => {
  const w = world();
  const r = await w.call("GET", "/api/seller");
  assert.equal(r.status, 200);
  assert.deepEqual(r.data, { name: NAME, address: ADDRESS, phone: PHONE });
  PRIVATE(r);
  assert.equal(r.headers.get("access-control-allow-origin"), ORIGIN);
  assert.ok(!r.headers.get("access-control-allow-credentials"), "no credentials");
  assert.match(r.headers.get("content-type"), /^application\/json/);
  assert.equal(w.calls.length, 0, "nothing fetched");
});

test("no Origin (a crawler, curl) or another site's: 403, no value, still no-store + noindex", async () => {
  const w = world();
  for (const origin of [null, "https://evil.example", "null", ORIGIN + ".evil.example", ORIGIN.replace("https:", "http:")]) {
    const r = await w.call("GET", "/api/seller", { origin });
    assert.equal(r.status, 403, String(origin));
    assert.equal(r.data.code, "origin_refused");
    PRIVATE(r);
    assert.equal(r.headers.get("access-control-allow-origin"), null, `no CORS for ${origin}`);
    noMarker(r.text, `answer to ${origin}`);
  }
  // a Referer naming the site does not stand in for the Origin
  const r = await w.call("GET", "/api/seller", { origin: null, headers: { Referer: ORIGIN + "/legal/terms.html" } });
  assert.equal(r.status, 403);
});

test("GET only: POST / PUT / DELETE are 405 with the headers; OPTIONS is the usual preflight", async () => {
  const w = world();
  for (const m of ["POST", "PUT", "DELETE", "PATCH"]) {
    const r = await w.call(m, "/api/seller");
    assert.equal(r.status, 405, m);
    PRIVATE(r);
    noMarker(r.text, m);
  }
  const pre = await w.call("OPTIONS", "/api/seller");
  assert.equal(pre.status, 204);
  noMarker(pre.text, "preflight");
  const head = await w.call("HEAD", "/api/seller");
  assert.equal(head.status, 405);
});

test("503 seller_unset while any secret is empty, blank or a YOUR-… placeholder (no value of the others in the answer)", async () => {
  for (const [k, v] of [["SELLER_NAME", ""], ["SELLER_ADDRESS", "   "], ["SELLER_PHONE", "YOUR-PHONE"], ["SELLER_NAME", undefined]]) {
    const env = { ...SET, [k]: v };
    if (v === undefined) delete env[k];
    const r = await world({ env }).call("GET", "/api/seller");
    assert.equal(r.status, 503, `${k}=${JSON.stringify(v)}`);
    assert.equal(r.data.code, "seller_unset");
    PRIVATE(r);
    assert.equal(r.headers.get("access-control-allow-origin"), ORIGIN, "the page can read the refusal");
    noMarker(r.text, "503 answer");
  }
  assert.equal(sellerOf({}), null);
  assert.deepEqual(sellerOf({ SELLER_NAME: " a ", SELLER_ADDRESS: "b", SELLER_PHONE: "c" }), { name: "a", address: "b", phone: "c" });
});

test("RATE_SELLER per address: the 11th request in a window is 429 rate_limited_seller; another address is not counted", async () => {
  const w = world({ sellerLimit: 10 });
  for (let i = 0; i < 10; i++) assert.equal((await w.call("GET", "/api/seller")).status, 200, `request ${i + 1}`);
  const r = await w.call("GET", "/api/seller");
  assert.equal(r.status, 429);
  assert.equal(r.data.code, "rate_limited_seller");
  PRIVATE(r);
  noMarker(r.text, "429 answer");
  assert.equal((await w.call("GET", "/api/seller", { ip: "198.51.100.4" })).status, 200, "another address");
  assert.ok([...w.env.RATE_SELLER.counts.keys()].every((k) => k.startsWith("seller:")), "its own keys");
  // the general per-address limit counts it too
  assert.equal(w.env.RATE_IP.counts.get("ip:203.0.113.9"), 11);
});

test("RATE_SELLER and RATE_IP by network: addresses changed within one IPv6 /64 share one key; IPv4-mapped = IPv4", async () => {
  const w = world({ sellerLimit: 10 });
  for (let i = 1; i <= 10; i++)
    assert.equal((await w.call("GET", "/api/seller", { ip: `2001:db8:1:2::${i.toString(16)}` })).status, 200, `request ${i}`);
  const r = await w.call("GET", "/api/seller", { ip: "2001:db8:1:2:ffff:ffff:ffff:fff0" });
  assert.equal(r.status, 429, "the 11th from the same /64");
  assert.equal(r.data.code, "rate_limited_seller");
  assert.equal((await w.call("GET", "/api/seller", { ip: "2001:db8:1:3::1" })).status, 200, "another /64");
  assert.deepEqual([...w.env.RATE_SELLER.counts.keys()].sort(),
    ["seller:2001:0db8:0001:0002::/64", "seller:2001:0db8:0001:0003::/64"], "one key per /64, no address in it");
  assert.equal(w.env.RATE_IP.counts.get("ip:2001:0db8:0001:0002::/64"), 11, "RATE_IP by the /64 too");
  // IPv4 keeps its plain key (shared with the other routes' RATE_IP); an IPv4-mapped IPv6 address is the IPv4 one
  const v = world({ sellerLimit: 10 });
  assert.equal((await v.call("GET", "/api/seller", { ip: "198.51.100.7" })).status, 200);
  assert.equal((await v.call("GET", "/api/seller", { ip: "::ffff:198.51.100.7" })).status, 200);
  assert.equal(v.env.RATE_SELLER.counts.get("seller:198.51.100.7"), 2);
  assert.equal(v.env.RATE_IP.counts.get("ip:198.51.100.7"), 2);
  // an unreadable header: the shared key "-"
  assert.equal((await v.call("GET", "/api/seller", { ip: "not-an-address" })).status, 200);
  assert.equal(v.env.RATE_SELLER.counts.get("seller:-"), 1);
});

test("RATE_IP applies too, and stands in when RATE_SELLER is not bound", async () => {
  const w = world({ ipLimit: 2 });
  assert.equal((await w.call("GET", "/api/seller")).status, 200);
  assert.equal((await w.call("GET", "/api/seller")).status, 200);
  const r = await w.call("GET", "/api/seller");
  assert.equal(r.status, 429);
  PRIVATE(r);
  const u = world({ noSellerBinding: true, ipLimit: 1000 });
  assert.equal((await u.call("GET", "/api/seller")).status, 200);
  assert.ok(u.env.RATE_IP.counts.get("seller:203.0.113.9") === 1, "RATE_IP counts the seller key when unbound");
  // no client address (not on Cloudflare): one shared key, still limited
  const n = world({ sellerLimit: 1 });
  assert.equal((await n.call("GET", "/api/seller", { ip: null })).status, 200);
  assert.equal((await n.call("GET", "/api/seller", { ip: null })).status, 429);
});

const FRONT = "/api/seller?at=front";
test("payLive: a Polar link that is not a sandbox one; the sandbox's packs are not live", () => {
  const no = [undefined, {}, { features: {} }, infoWith({}), infoWith(null), infoWith("x"), infoWith({ polar: null }),
    infoWith({ polar: { packs: [] } }), infoWith({ polar: { packs: "x" } }),
    infoWith({ polar: { packs: [null, { link: "YOUR-POLAR-CHECKOUT-LINK" }, { link: "" }] } }),
    infoWith({ polar: polarAt("sandbox.polar.sh") }), infoWith({ polar: polarAt("sandbox-api.polar.sh") }), infoWith({ polar: polarAt("SANDBOX.polar.sh") }),
    infoWith({ polar: { packs: [{ link: "http://buy.polar.sh/x" }, { link: "not a link" }, { link: 3 }] } }),
    infoWith({ acme: polarAt("buy.polar.sh") })];   // (a reseller the build does not know, a made-up name)
  for (const i of no) assert.equal(payLive(i), false, JSON.stringify(i?.features?.pay));
  const mixed = { packs: [...polarAt("sandbox.polar.sh").packs, ...polarAt("buy.polar.sh").packs] };
  for (const pay of [{ polar: polarAt("buy.polar.sh") }, { polar: polarAt("polar.sh") }, { polar: mixed }]) assert.equal(payLive(infoWith(pay)), true, JSON.stringify(pay));
});

test("GET /api/seller?at=front before live payments: {front: false}, no value, also with every secret set; the box's route as before", async () => {
  for (const info of [INFO, infoWith({}), infoWith({ polar: polarAt("sandbox-api.polar.sh") })]) {
    const w = world({ env: SET5, info });
    const r = await w.call("GET", FRONT);
    assert.equal(r.status, 200);
    assert.deepEqual(r.data, { front: false });
    PRIVATE(r);
    assert.equal(r.headers.get("access-control-allow-origin"), ORIGIN);
    assert.deepEqual((await w.call("GET", "/api/seller")).data, { name: NAME, address: ADDRESS, phone: PHONE });
    assert.equal((await w.call("GET", "/api/info")).data.features.seller_front, undefined);
    // nothing set yet: still {front: false}, not a refusal
    assert.deepEqual((await world({ env: {}, info }).call("GET", FRONT)).data, { front: false });
  }
  // a built info that names the feature itself is not passed on
  const w = world({ env: SET5, info: { ...INFO, features: { ...INFO.features, seller_front: true } } });
  assert.equal((await w.call("GET", "/api/info")).data.features.seller_front, undefined);
});

test("live packs while the site is still \"opening soon\": the front line stays off, no value; the same build without it: on", async () => {
  const soon = { ...LIVE, features: { ...LIVE.features, opening_soon: true } };
  assert.equal(payLive(soon), false);
  const w = world({ env: SET5, info: soon }), r = await w.call("GET", FRONT);
  assert.equal(r.status, 200);
  assert.deepEqual(r.data, { front: false });
  PRIVATE(r);
  assert.equal((await w.call("GET", "/api/info")).data.features.seller_front, undefined);
  assert.equal((await world({ env: SET5, info: LIVE }).call("GET", FRONT)).data.front, true);
});

test("GET /api/seller?at=front with live payments: the five values, no-store, noindex; /api/info says so; the box's route keeps its three", async () => {
  const w = world({ env: SET5, info: LIVE });
  const r = await w.call("GET", FRONT);
  assert.equal(r.status, 200);
  assert.deepEqual(r.data, { front: true, business: BUSINESS, name: NAME, reg_no: REG_NO, address: ADDRESS, phone: PHONE });
  PRIVATE(r);
  assert.equal(r.headers.get("access-control-allow-origin"), ORIGIN);
  const i = await w.call("GET", "/api/info");
  assert.equal(i.data.features.seller_front, true);
  noMarker(i.text, "/api/info");
  assert.deepEqual((await w.call("GET", "/api/seller")).data, { name: NAME, address: ADDRESS, phone: PHONE });
  assert.equal(w.calls.length, 0, "nothing fetched");
});

test("?at=front, live: no Origin or another site's 403, GET only, 503 while one of the five is empty; never a value", async () => {
  const w = world({ env: SET5, info: LIVE });
  for (const origin of [null, "https://evil.example", "null"]) {
    const r = await w.call("GET", FRONT, { origin });
    assert.equal(r.status, 403, String(origin));
    PRIVATE(r);
    noMarker(r.text, `answer to ${origin}`);
  }
  const p = await w.call("POST", FRONT);
  assert.equal(p.status, 405);
  noMarker(p.text, "POST");
  for (const k of Object.keys(SET5)) for (const v of ["", "  ", "YOUR-VALUE"]) {
    const r = await world({ env: { ...SET5, [k]: v }, info: LIVE }).call("GET", FRONT);
    assert.equal(r.status, 503, `${k}=${JSON.stringify(v)}`);
    assert.equal(r.data.code, "seller_unset");
    PRIVATE(r);
    noMarker(r.text, "503 answer");
  }
  // the two new secrets missing do not touch the terms page's box
  assert.equal((await world({ env: SET, info: LIVE }).call("GET", "/api/seller")).status, 200);
});

test("?at=front counts for RATE_IP only: many phones behind one address read the line, the box's own limit is not used up", async () => {
  const w = world({ env: SET5, info: LIVE, sellerLimit: 2, ipLimit: 8 });
  for (let i = 0; i < 6; i++) assert.equal((await w.call("GET", FRONT)).status, 200, `request ${i + 1}`);
  assert.equal(w.env.RATE_SELLER.counts.size, 0);
  assert.equal((await w.call("GET", "/api/seller")).status, 200);
  assert.equal((await w.call("GET", FRONT)).status, 200);
  const r = await w.call("GET", FRONT);
  assert.equal(r.status, 429, "the ninth: RATE_IP");
  PRIVATE(r);
  noMarker(r.text, "429 answer");
});

test("query strings, a trailing slash and other paths do not reach the values", async () => {
  const w = world();
  assert.equal((await w.call("GET", "/api/seller?x=1")).status, 200, "a query string is the same route (and the same headers)");
  assert.deepEqual(Object.keys((await world({ env: SET5, info: LIVE }).call("GET", "/api/seller?at=Front")).data), ["name", "address", "phone"], "another word is the box's route");
  for (const p of ["/api/seller/", "/api/seller/x", "/api/seller/?at=front", "/api/sellers", "/seller", "/api/Seller"]) {
    const r = await w.call("GET", p);
    assert.notEqual(r.status, 200, p);
    noMarker(r.text, p);
  }
});

test("/robots.txt of the API host: Disallow: / for every crawler, no Origin needed; nothing else at the root", async () => {
  const w = world();
  const r = await w.call("GET", "/robots.txt", { origin: null });
  assert.equal(r.status, 200);
  assert.equal(r.text, ROBOTS_TXT);
  assert.match(r.text, /^User-agent: \*\nDisallow: \/\n$/);
  assert.match(r.headers.get("content-type"), /^text\/plain/);
  const h = await w.call("HEAD", "/robots.txt", { origin: null });
  assert.equal(h.status, 200);
  assert.equal((await w.call("POST", "/robots.txt", { origin: null })).status, 405);
  assert.equal((await w.call("GET", "/", { origin: null })).status, 404);
  assert.equal((await w.call("GET", "/robots.txt/x", { origin: null })).status, 404);
});

test("a fault inside the route logs no value (the log line names the route only)", async () => {
  const w = world();
  // a limiter that throws: an unexpected fault -> 500 server_error and one log line
  w.env.RATE_SELLER = { limit: async () => { throw new Error(`boom ${NAME} ${ADDRESS} ${PHONE}`); } };
  const r = await w.call("GET", "/api/seller");
  assert.equal(r.status, 500);
  PRIVATE(r);
  noMarker(r.text, "500 answer");
  const f = world({ env: SET5, info: LIVE });
  f.env.RATE_IP = { limit: async () => { throw new Error(`boom ${BUSINESS} ${REG_NO}`); } };
  const rf = await f.call("GET", FRONT);
  assert.ok(rf.status >= 500, "a fault, not an answer");
  noMarker(rf.text, "500 answer of the front line");
});

test("no value in any log line of this file", () => {
  for (const l of LOGS) noMarker(l, "log line");
  assert.ok(LOGS.length >= 1, "the fault above logged a line (and it held no value)");
});
