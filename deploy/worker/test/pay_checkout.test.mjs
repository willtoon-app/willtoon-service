// SPDX-License-Identifier: AGPL-3.0-only
// The buy step. The reseller gets only a random order reference, never the account id (the privacy page's promise):
// the Worker makes the reference, keeps ref -> user (schema.sql pay_refs) and the webhook reads the user back from it.
// - Polar (POST /api/pay/polar, src/pay_polar.js checkout): {reference_id} for the Checkout Link's address. Off until
//   POLAR_WEBHOOK_SECRET.
// - Before the packs are on sale (no packs, no payment secret) the rest of the service works as ever.
// No network. Made-up ids and keys.
import "../testlib/webcrypto.mjs";
import { test } from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { makeWorld, USER, OTHER, ORIGIN } from "../testlib/world.mjs";
import { FakeLimiter } from "../testlib/fakes.mjs";
import INFO from "../src/info_data.js";

const REF_RE = /^wo_[0-9a-f]{32}$/;

const logsOf = async (fn) => {
  const logs = [];
  const saved = console.error;
  console.error = (...a) => logs.push(a.join(" "));
  try {
    return { out: await fn(), logs };
  } finally {
    console.error = saved;
  }
};

const refRow = (w, ref) => w.supa.tables.pay_refs.find((r) => r.ref === ref);

test("the buy step from another origin is refused before anything (403 origin_refused); without an Origin header it answers the reference alone", async () => {
  // no Origin header (a script, not the page)
  const w = await makeWorld();
  const r = await w.call("POST", "/api/pay/polar", { body: {}, headers: { Origin: "" } });
  assert.equal(r.status, 200);
  assert.deepEqual(Object.keys(r.data), ["reference_id"]);
  for (const o of ["https://evil.example.test", "https://other.example.test", `${ORIGIN}.evil.test`, "null"]) {
    const x = await makeWorld();
    const re = await x.call("POST", "/api/pay/polar", { body: {}, headers: { Origin: o } });
    assert.deepEqual([re.status, re.data.code, x.supa.tables.pay_refs.length], [403, "origin_refused", 0], o);
  }
});

const POLAR_INFO = { packs: [{ link: "https://buy.polar.sh/polar_cl_madeup", credits: 3500 }] };
const infoWith = (pay) => ({ ...INFO, features: { ...INFO.features, pay } });

test("GET /api/info: features.pay as built: Polar's packs, or nothing on sale", async () => {
  for (const pay of [{}, { polar: POLAR_INFO }]) {
    const x = await makeWorld({ info: infoWith(pay) });
    const r = await x.call("GET", "/api/info", { token: "" });
    assert.equal(r.status, 200);
    assert.deepEqual(r.data.features.pay, pay, JSON.stringify(pay));
  }
});

test("CORS: only an origin of ALLOWED_ORIGINS may read GET /api/info or anything else", async () => {
  const w = await makeWorld({ info: infoWith({ polar: POLAR_INFO }) });
  const own = await w.call("GET", "/api/info", { token: "" });
  assert.deepEqual([own.status, own.headers.get("Access-Control-Allow-Origin"), own.headers.get("Vary")], [200, ORIGIN, "Origin"]);
  // everything from another origin: refused (even with a valid token), the preflight too
  for (const o of ["https://other.example.test", "https://app.example.test.evil.test", "http://app.example.test", "https://app.example.test:444"]) {
    for (const [m, path, body] of [["GET", "/api/info"], ["GET", "/api/time"], ["GET", "/api/settings"], ["GET", "/api/account"],
      ["POST", "/api/pay/polar", {}], ["OPTIONS", "/api/info"], ["OPTIONS", "/api/pay/polar"], ["POST", "/api/info", {}], ["GET", "/fonts/x.ttf"]]) {
      const r = await w.call(m, path, { body, headers: { Origin: o } });
      assert.deepEqual([r.status, r.data && r.data.code, r.headers.get("Access-Control-Allow-Origin")], [403, "origin_refused", null], `${o} ${m} ${path}`);
    }
  }
  assert.equal(w.supa.tables.pay_refs.length, 0);
});

test("the reference cannot be kept (the database refuses) -> 503, no reference answered", async () => {
  const w = await makeWorld();
  const orig = w.supa.handle.bind(w.supa);
  w.supa.handle = async (u, init) => (new URL(u).pathname.endsWith("/pay_refs")
    ? new Response(JSON.stringify({ code: "XX000", message: "made-up" }), { status: 500 }) : orig(u, init));
  const r = await w.call("POST", "/api/pay/polar", { body: {} });
  assert.deepEqual([r.status, r.data.code, r.data.reference_id], [503, "accounts_error", undefined]);
  assert.equal(w.supa.tables.pay_refs.length, 0);
});

test("sign-in, method and the per-user limit: no token 401, GET 404, an unknown reseller 404, RATE_PAY refuses the 11th", async () => {
  const w = await makeWorld({ env: { RATE_PAY: new FakeLimiter(10), PAY_REFS_PER_DAY: "50" } });
  assert.equal((await w.call("POST", "/api/pay/polar", { body: {}, token: "" })).status, 401);
  assert.equal((await w.call("GET", "/api/pay/polar")).status, 404);
  for (const p of ["/api/pay/acme", "/api/pay/", "/api/pay"]) assert.equal((await w.call("POST", p, { body: {} })).status, 404, p);
  assert.equal(w.supa.tables.pay_refs.length, 0);
  for (let i = 0; i < 10; i++) assert.equal((await w.call("POST", "/api/pay/polar", { body: {} })).status, 200);
  const r = await w.call("POST", "/api/pay/polar", { body: {} });
  assert.deepEqual([r.status, r.data.code], [429, "rate_limited"]);
  assert.equal(w.supa.tables.pay_refs.length, 10);
  // another user has their own count
  assert.equal((await w.call("POST", "/api/pay/polar", { user: OTHER, body: {} })).status, 200);
});

test("Polar: a random order reference for the Checkout Link, kept with the signed-in user; off without POLAR_WEBHOOK_SECRET", async () => {
  const w = await makeWorld();
  // the page cannot name another user or a reference of its own: the user is the sign-in's
  const r = await w.call("POST", "/api/pay/polar", { body: { user_id: OTHER, reference_id: `wo_${"a".repeat(32)}` } });
  assert.equal(r.status, 200);
  assert.deepEqual(Object.keys(r.data), ["reference_id"]);
  assert.match(r.data.reference_id, REF_RE);
  assert.notEqual(r.data.reference_id, `wo_${"a".repeat(32)}`);
  assert.equal(r.headers.get("Cache-Control"), "no-store");
  assert.deepEqual([refRow(w, r.data.reference_id).user_id, refRow(w, r.data.reference_id).provider], [USER, "polar"]);
  const r2 = await w.call("POST", "/api/pay/polar", { user: OTHER, body: {} });
  assert.notEqual(r2.data.reference_id, r.data.reference_id);
  assert.equal(refRow(w, r2.data.reference_id).user_id, OTHER);
  // no account id in an answer, and nothing asked of the reseller: the reference is all it gets
  for (const id of [USER, OTHER]) assert.equal(JSON.stringify([r.data, r2.data]).includes(id), false);
  assert.equal(w.fetchLog.some((u) => /polar/.test(u)), false);
  const off = await makeWorld({ env: { POLAR_WEBHOOK_SECRET: "" } });   // paid but never credited: refused before any money moves
  const o = await off.call("POST", "/api/pay/polar", { body: {} });
  assert.deepEqual([o.status, o.data.code], [503, "payments_off"]);
  assert.equal(off.supa.tables.pay_refs.length, 0);
});

test("before the packs are on sale (no packs, no payment secret): nothing offered, buy step and webhook closed, the account as ever", async () => {
  const w = await makeWorld({ env: { POLAR_WEBHOOK_SECRET: undefined, CREDIT_PACKS: "{}" }, info: infoWith({}) });
  const info = await w.call("GET", "/api/info", { token: "" });
  assert.deepEqual([info.status, info.data.features.pay, "seller_front" in info.data.features], [200, {}, false]);
  const buy = await w.call("POST", "/api/pay/polar", { body: {} });
  assert.deepEqual([buy.status, buy.data.code], [503, "payments_off"]);
  const raw = JSON.stringify({ type: "order.paid", data: { id: "ord_made_up_off", product_id: "pro_polar_100" } });
  const { out, logs } = await logsOf(() => polarHook(w, "msg_off", raw));
  assert.deepEqual([out.status, out.data.code], [503, "payments_off"]);
  assert.deepEqual([w.supa.tables.pay_refs.length, w.supa.tables.webhook_events.length, w.supa.tables.credits_ledger.length], [0, 0, 0]);
  assert.equal(logs.some((l) => l.includes("alarm")), false);
  const acct = await w.call("GET", "/api/account");
  assert.deepEqual([acct.status, acct.data.paid_credits, acct.data.free_left > 0], [200, 0, true]);
});

const polarHook = async (w, id, raw) => {
  const ts = Math.floor(w.now / 1000);
  const sig = createHmac("sha256", Buffer.from("dGVzdHNlY3JldA==", "base64")).update(`${id}.${ts}.${raw}`).digest("base64");
  const resp = await w.handle(new Request("https://api.example.test/webhooks/polar", { method: "POST",
    headers: { "webhook-id": id, "webhook-timestamp": String(ts), "webhook-signature": `v1,${sig}` }, body: raw }), w.env);
  return { status: resp.status, data: await resp.json() };
};

test("the buyer's billing country (the refund rule): Polar's billing_address; none or a bad one credits all the same with no country", async () => {
  // Polar: the order's billing_address.country, upper-cased; none or a bad one = no country
  const polar = async (billing, n) => {
    const w = await makeWorld();
    const ref = (await w.call("POST", "/api/pay/polar", { body: {} })).data.reference_id;
    const raw = JSON.stringify({ type: "order.paid", timestamp: "2026-12-10T03:00:00Z", api_version: "2026-10",
      data: { id: `ord_made_up_c${n}`, status: "paid", paid: true, product_id: "pro_polar_100", total_amount: 299, currency: "usd",
        metadata: { reference_id: ref }, customer: { id: "c_made_up", external_id: null }, ...(billing === undefined ? {} : { billing_address: billing }) } });
    const { out, logs } = await logsOf(() => polarHook(w, `msg_made_up_c${n}`, raw));
    assert.deepEqual([out.data.added, w.supa.balance(USER), logs], [true, 100, []]);
    return w.supa.tables.credits_ledger.find((l) => l.ref === `polar:ord_made_up_c${n}`).country ?? null;
  };
  assert.equal(await polar({ country: "kr", city: null }, 1), "KR");
  assert.equal(await polar({ country: "JP" }, 2), "JP");
  assert.equal(await polar(null, 3), null);
  assert.equal(await polar(undefined, 4), null);
  assert.equal(await polar({ country: "KOR" }, 5), null);
  assert.equal(await polar({ country: 82 }, 6), null);
  assert.equal(await polar("KR", 7), null);
});

test("the Worker deployed before the schema.sql run (no country column yet): the purchase is credited without it, with an alarm line", async () => {
  const w = await makeWorld();
  w.supa.noCountryColumn = true;
  const ref = (await w.call("POST", "/api/pay/polar", { body: {} })).data.reference_id;
  const raw = JSON.stringify({ type: "order.paid", timestamp: "2026-12-10T03:00:00Z", api_version: "2026-10",
    data: { id: "ord_made_up_noc", status: "paid", paid: true, product_id: "pro_polar_100", total_amount: 999, currency: "usd",
      metadata: { reference_id: ref }, billing_address: { country: "KR" } } });
  const { out, logs } = await logsOf(() => polarHook(w, "msg_made_up_noc", raw));
  assert.deepEqual([out.status, out.data.added, w.supa.balance(USER)], [202, true, 100]);
  const row = w.supa.tables.credits_ledger.find((l) => l.ref === "polar:ord_made_up_noc");
  assert.equal("country" in row, false);
  assert.ok(logs.some((l) => l.includes("alarm: credits_ledger has no country column")), logs.join("|"));
});

test("the whole Polar path: the Checkout Link's reference_id comes back in the order's metadata and credits its user once", async () => {
  const w = await makeWorld();
  const ref = (await w.call("POST", "/api/pay/polar", { user: OTHER, body: {} })).data.reference_id;
  // order.paid as Polar sends it (API 2026-10: {type, timestamp, api_version, data: Order}); made-up ids and amounts
  const raw = JSON.stringify({ type: "order.paid", timestamp: "2026-12-10T03:00:00Z", api_version: "2026-10",
    data: { id: "ord_made_up_1", status: "paid", paid: true, product_id: "pro_polar_100", total_amount: 299, currency: "usd",
      metadata: { reference_id: ref }, customer: { id: "c_made_up", external_id: null }, billing_address: { country: "US" } } });
  const first = await polarHook(w, "msg_made_up_1", raw);
  assert.deepEqual([first.status, first.data.added], [202, true]);
  assert.deepEqual([w.supa.balance(OTHER), w.supa.balance(USER)], [100, 0]);
  const row = w.supa.tables.credits_ledger.find((l) => l.ref === "polar:ord_made_up_1");
  assert.deepEqual([row.user_id, row.delta, Number(row.amount_minor), row.currency, row.country], [OTHER, 100, 299, "USD", "US"]);
  const again = await polarHook(w, "msg_made_up_1", raw);
  assert.equal(again.data.duplicate, true);
  assert.equal(w.supa.balance(OTHER), 100);
});
