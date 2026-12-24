// SPDX-License-Identifier: AGPL-3.0-only
// Order-reference hardening (schema.sql pay_refs; no schema change):
// - a daily cap per user on new order references: PAY_REFS_PER_DAY (default 5), counted in
//   pay_refs over the last 24 h through the REST API; above it 429 too_many_orders {max}; closed when it cannot count;
// - Polar's reference keeps its 30 days (its Checkout Link may be paid again); a replay is still a duplicate, another
//   event of a credited payment adds nothing and raises no alarm, also once the reference is gone; refunds and
//   chargebacks find the account by the order number, not by the reference.
// Made-up ids and keys (no network).
import "../testlib/webcrypto.mjs";
import { test } from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { makeWorld, payRefFor, USER, OTHER } from "../testlib/world.mjs";
import { limitsFrom } from "../src/limits.js";

const DAY = 86400000;
const POLAR_KEY = Buffer.from("dGVzdHNlY3JldA==", "base64");   // the test world's Polar secret after "whsec_"

async function post(w, path, raw, headers) {
  const r = await w.handle(new Request(`https://api.example.test${path}`, { method: "POST", headers: { "Content-Type": "application/json", ...headers }, body: raw }), w.env);
  return { status: r.status, data: await r.json() };
}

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

const polarHook = (w, msgId, body) => {
  const raw = JSON.stringify(body);
  const ts = Math.floor(w.now / 1000);
  const sig = createHmac("sha256", POLAR_KEY).update(`${msgId}.${ts}.${raw}`).digest("base64");
  return post(w, "/webhooks/polar", raw, { "webhook-id": msgId, "webhook-timestamp": String(ts), "webhook-signature": `v1,${sig}` });
};
const polarSend = (w, msgId, orderId, ref) => polarHook(w, msgId, { type: "order.paid", timestamp: "2026-11-24T03:00:00Z",
  data: { id: orderId, status: "paid", paid: true, customer_id: "c1", product_id: "pro_polar_100", metadata: { reference_id: ref },
    customer: { id: "c1", external_id: null }, items: [{ product_price_id: "pp_1", amount: 500 }] } });

const refRow = (w, ref) => w.supa.tables.pay_refs.find((r) => r.ref === ref);

/** a buy step's order, credited by its webhook -> its reference */
async function paidOrder(w, msgId, orderId) {
  const r = await w.call("POST", "/api/pay/polar", { body: {} });
  assert.equal(r.status, 200);
  assert.ok(refRow(w, r.data.reference_id));
  assert.deepEqual((await polarSend(w, msgId, orderId, r.data.reference_id)).data, { ok: true, added: true });
  return r.data.reference_id;
}

test("PAY_REFS_PER_DAY: a whole number above 0, at most 1000; unset, 0, negative, a fraction or a word = 5", () => {
  assert.equal(limitsFrom({}).payRefsPerDay, 5);
  for (const v of ["", " ", "0", "-3", "2.5", "abc", "NaN", "Infinity", null])
    assert.equal(limitsFrom({ PAY_REFS_PER_DAY: v }).payRefsPerDay, 5, JSON.stringify(v));
  assert.equal(limitsFrom({ PAY_REFS_PER_DAY: "7" }).payRefsPerDay, 7);
  assert.equal(limitsFrom({ PAY_REFS_PER_DAY: "5000" }).payRefsPerDay, 1000);
});

test("the daily cap: PAY_REFS_PER_DAY new order references per user in the last 24 h; then 429 too_many_orders {max}, no row", async () => {
  const w = await makeWorld({ env: { PAY_REFS_PER_DAY: "3" } });
  payRefFor(w, USER, "polar", w.now - DAY - 1000);   // older than 24 h: not counted
  payRefFor(w, OTHER, "polar");                        // another user's: not counted
  for (let i = 0; i < 3; i++) assert.equal((await w.call("POST", "/api/pay/polar")).status, 200);
  const rows = w.supa.tables.pay_refs.length;
  for (let i = 0; i < 2; i++) {
    const r = await w.call("POST", "/api/pay/polar");
    assert.deepEqual([r.status, r.data.code, r.data.max, r.data.reference_id], [429, "too_many_orders", 3, undefined]);
  }
  assert.equal(w.supa.tables.pay_refs.length, rows);
  // what it asks: the user's rows since 24 h ago, at most the cap, their times only (never the references)
  const q = w.supa.calls.filter((c) => c.method === "GET" && c.table === "pay_refs" && c.query.includes("user_id="));
  assert.equal(q.length, 5);
  const s = new URLSearchParams(q[0].query);
  assert.deepEqual([s.get("user_id"), s.get("created_at"), s.get("select"), s.get("limit")],
    [`eq.${USER}`, `gte.${new Date(w.now - DAY).toISOString()}`, "created_at", "3"]);
  // a day later the three are older than 24 h: buying works again
  w.advance(86400 + 1);
  assert.equal((await w.call("POST", "/api/pay/polar")).status, 200);
});

test("the daily cap counts every reference of the user, also one kept under another provider's name (a made-up one)", async () => {
  const w = await makeWorld({ env: { PAY_REFS_PER_DAY: "3" } });
  payRefFor(w, USER, "acme");
  payRefFor(w, USER, "acme");
  assert.equal((await w.call("POST", "/api/pay/polar")).status, 200);
  assert.equal((await w.call("POST", "/api/pay/polar")).data.code, "too_many_orders");
});

test("the daily cap is closed on failure: when pay_refs cannot be read, no reference (503)", async () => {
  const w = await makeWorld();
  const real = w.supa.handle.bind(w.supa);
  w.supa.handle = async (url, init) => ((!init || !init.method || init.method === "GET") && /\/rest\/v1\/pay_refs\?/.test(url)
    ? new Response(JSON.stringify({ code: "XX000", message: "made-up failure" }), { status: 500 }) : real(url, init));
  const { out, logs } = await logsOf(() => w.call("POST", "/api/pay/polar"));
  assert.deepEqual([out.status, out.data.code], [503, "accounts_error"]);
  assert.deepEqual(logs, ["supabase GET pay_refs 500 XX000"]);
  assert.equal(w.supa.tables.pay_refs.length, 0);
  // an answer that is not a list of rows (an empty body, an object) counts as a failure too
  for (const body of ["", "{}"]) {
    w.supa.handle = async (url, init) => ((!init || !init.method || init.method === "GET") && /\/rest\/v1\/pay_refs\?/.test(url)
      ? new Response(body, { status: 200 }) : real(url, init));
    assert.equal((await w.call("POST", "/api/pay/polar")).status, 503, body);
  }
  assert.equal(w.supa.tables.pay_refs.length, 0);
});

test("Polar: with the reference gone, a refund or chargeback still finds the account by the order number (the ledger's purchase row)", async () => {
  const w = await makeWorld();
  await paidOrder(w, "msg_paid", "ord_paid");
  w.supa.tables.pay_refs = [];   // 30 days on: the purge dropped it
  // the reseller's chargeback event: the operator's line, and its credits taken at once (found by the order number)
  const { logs } = await logsOf(async () => {
    const d = await polarHook(w, "msg_dsp", { type: "dispute.created", timestamp: "2026-11-24T03:00:00Z",
      data: { id: "dsp_1", status: "needs_response", amount: 500, currency: "usd", order_id: "ord_paid" } });
    assert.equal(d.status, 202);
  });
  assert.deepEqual(logs, ["payment event polar dispute.created: operator check", "alarm: chargeback polar msg_dsp take taken"]);
  assert.equal(w.supa.balance(USER), 0);
  // the operator's SQL (schema.sql record_chargeback / operator_refund) by the order number: the account is found
  assert.deepEqual(w.supa._recordChargeback("ord_paid"), { ok: true, kept_in: "account" });
  // the open dispute blocks buying until it ends (here: lost, schema.sql dispute_end)
  const blocked = await w.call("POST", "/api/pay/polar", { body: {} });
  assert.deepEqual([blocked.status, blocked.data.code, blocked.data.why], [403, "purchase_blocked", "dispute"]);
  assert.equal(w.supa._disputeEnd({ p_provider: "polar", p_order: "ord_paid", p_kind: "dispute", p_dispute: "dsp_1" }).state, "ended");
  await paidOrder(w, "msg_paid2", "ord_paid2");
  assert.equal(w.supa._operatorRefund("ord_paid2", "service_end").kept_in, "account");
});

test("Polar: the reference keeps its 30 days (its Checkout Link may be paid again): each paid order credits once by its own id; a credited order whose reference was purged raises no alarm", async () => {
  const w = await makeWorld();
  const ref = payRefFor(w, USER, "polar");
  assert.equal((await polarSend(w, "msg_p1", "ord_p1", ref)).data.added, true);
  assert.ok(refRow(w, ref));
  assert.equal((await polarSend(w, "msg_p1", "ord_p1", ref)).data.duplicate, true);
  assert.equal((await polarSend(w, "msg_p2", "ord_p2", ref)).data.added, true);
  assert.equal(w.supa.balance(USER), 200);
  // 30 days on (the purge dropped the reference), ord_p1 delivered again under a new message id: already credited
  w.supa.tables.pay_refs = [];
  const { logs, out } = await logsOf(() => polarSend(w, "msg_p3", "ord_p1", ref));
  assert.deepEqual(out.data, { ok: true, added: false });
  assert.deepEqual(logs, []);
  assert.equal(w.supa.balance(USER), 200);
  // a new order carrying the gone reference: it names no account any more; not recorded (a fix + a redelivery can credit it)
  const late = await logsOf(() => polarSend(w, "msg_p4", "ord_p4", ref));
  assert.deepEqual([late.out.data, late.logs], [{ ok: true, added: false }, ["alarm: paid order not credited polar msg_p4 unknown_ref"]]);
  assert.equal(w.supa.balance(USER), 200);
  assert.deepEqual(w.supa.tables.webhook_events.map((e) => e.event_id).sort(), ["msg_p1", "msg_p2", "msg_p3"]);
});
