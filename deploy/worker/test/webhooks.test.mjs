// SPDX-License-Identifier: AGPL-3.0-only
// Payment webhooks: valid, tampered, too old, replayed (credits added once), unknown order reference / pack. The user
// comes only from the order reference the buy step kept (schema.sql pay_refs), never from the event's body.
import "../testlib/webcrypto.mjs";
import { test } from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { makeWorld, payRefFor, USER, OTHER } from "../testlib/world.mjs";

async function post(w, path, raw, headers) {
  const r = await w.handle(new Request(`https://api.example.test${path}`, { method: "POST", headers: { "Content-Type": "application/json", ...headers }, body: raw }), w.env);
  return { status: r.status, data: await r.json() };
}

// what the Worker writes to its log (console.error) while fn runs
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

const polarEvent = (orderId, ref) => JSON.stringify({
  type: "order.paid", timestamp: "2026-11-24T03:00:00Z",
  data: { id: orderId, status: "paid", paid: true, customer_id: "c1", product_id: "pro_polar_100", metadata: ref ? { reference_id: ref } : {},
    customer: { id: "c1", external_id: null }, items: [{ product_price_id: "pp_1", amount: 500 }] },
});

function polarHeaders(key, id, ts, raw) {
  const sig = createHmac("sha256", key).update(`${id}.${ts}.${raw}`).digest("base64");
  return { "webhook-id": id, "webhook-timestamp": String(ts), "webhook-signature": `v1,${sig}` };
}

test("Polar: a valid signature adds the pack's credits once, a replay and another event about the same order add nothing", async () => {
  const w = await makeWorld();
  const ts = Math.floor(w.now / 1000);
  const key = Buffer.from("dGVzdHNlY3JldA==", "base64");
  const raw = polarEvent("ord_a", payRefFor(w, USER, "polar"));
  const send = (id) => post(w, "/webhooks/polar", raw, polarHeaders(key, id, ts, raw));
  const r = await send("msg_a1");
  assert.deepEqual([r.status, r.data], [202, { ok: true, added: true }]);
  assert.equal(w.supa.balance(USER), 100);
  const again = await send("msg_a1");
  assert.deepEqual([again.status, again.data.duplicate], [202, true]);
  assert.equal(w.supa.balance(USER), 100);
  // another event about the same order (a different event id): the ledger's ref keeps it to once
  const r2 = await send("msg_a2");
  assert.equal(r2.data.added, false);
  assert.equal(w.supa.balance(USER), 100);
  assert.equal(w.supa.tables.webhook_events.length, 2);
});

test("Polar: a second signature (secret rotation) is accepted; other events only recorded", async () => {
  const w = await makeWorld();
  const ts = Math.floor(w.now / 1000);
  const raw = JSON.stringify({ type: "customer.created", timestamp: "2026-11-24T03:00:00Z", data: {} });
  const h = polarHeaders(Buffer.from("dGVzdHNlY3JldA==", "base64"), "msg_other", ts, raw);
  h["webhook-signature"] = `v1,${Buffer.alloc(32).toString("base64")} ${h["webhook-signature"]}`;
  const { out, logs } = await logsOf(() => post(w, "/webhooks/polar", raw, h));
  assert.deepEqual([out.status, out.data, logs], [202, { ok: true, added: false }, []]);
  assert.equal(w.supa.tables.webhook_events[0].event_type, "customer.created");
  assert.equal(w.supa.tables.credits_ledger.length, 0);
});

test("Polar: Standard Webhooks key (base64 after whsec_) and the older UTF-8 key both verify; replay adds once", async () => {
  const w = await makeWorld();
  const ts = Math.floor(w.now / 1000);
  const ref = payRefFor(w, USER, "polar");
  const raw = polarEvent("ord_1", ref);
  const std = Buffer.from("dGVzdHNlY3JldA==", "base64");   // the secret of the test world after "whsec_"
  const r = await post(w, "/webhooks/polar", raw, polarHeaders(std, "msg_1", ts, raw));
  assert.equal(r.status, 202);
  assert.equal(r.data.added, true);
  assert.equal(w.supa.balance(USER), 100);
  const again = await post(w, "/webhooks/polar", raw, polarHeaders(std, "msg_1", ts, raw));
  assert.equal(again.data.duplicate, true);
  assert.equal(w.supa.balance(USER), 100);
  const raw2 = polarEvent("ord_2", ref);
  const old = await post(w, "/webhooks/polar", raw2, polarHeaders(Buffer.from("whsec_dGVzdHNlY3JldA==", "utf8"), "msg_2", ts, raw2));
  assert.equal(old.status, 202);
  assert.equal(w.supa.balance(USER), 200);
});

test("Polar: tampered, wrong key, old, missing headers refused; no order reference adds nothing", async () => {
  const w = await makeWorld();
  const ts = Math.floor(w.now / 1000);
  const raw = polarEvent("ord_3", payRefFor(w, USER, "polar"));
  const key = Buffer.from("dGVzdHNlY3JldA==", "base64");
  const h = polarHeaders(key, "msg_3", ts, raw);
  assert.equal((await post(w, "/webhooks/polar", raw.replace("ord_3", "ord_4"), h)).status, 401);
  assert.equal((await post(w, "/webhooks/polar", raw, polarHeaders(Buffer.from("other"), "msg_3", ts, raw))).status, 401);
  assert.equal((await post(w, "/webhooks/polar", raw, polarHeaders(key, "msg_3", ts - 600, raw))).status, 400);
  assert.equal((await post(w, "/webhooks/polar", raw, {})).status, 400);
  const nobody = polarEvent("ord_5", "");
  const r = await post(w, "/webhooks/polar", nobody, polarHeaders(key, "msg_5", ts, nobody));
  assert.equal(r.status, 202);
  assert.equal(r.data.added, false);
  assert.equal(w.supa.balance(USER), 0);
  assert.equal(w.supa.tables.webhook_events.length, 0);
});

test("the user comes only from a kept order reference: an account id in the event, an unknown, purged, closed or other provider's ref adds nothing", async () => {
  const w = await makeWorld();
  const ts = Math.floor(w.now / 1000);
  const key = Buffer.from("dGVzdHNlY3JldA==", "base64");
  const polarSend = (id, ev) => {
    const raw = JSON.stringify(ev);
    return post(w, "/webhooks/polar", raw, polarHeaders(key, id, ts, raw));
  };
  // the account id where an older page put it (reference_id, customer.external_id, metadata.user_id): not a ref
  const ev = JSON.parse(polarEvent("ord_6"));
  ev.data.metadata = { reference_id: USER, user_id: USER };
  ev.data.customer.external_id = USER;
  const { logs } = await logsOf(async () => {
    assert.deepEqual((await polarSend("msg_6", ev)).data, { ok: true, added: false });
    const only = JSON.parse(polarEvent("ord_6b"));
    only.data.metadata = { user_id: USER };
    assert.deepEqual((await polarSend("msg_6b", only)).data, { ok: true, added: false });
    // a well-formed ref nobody made; another provider's ref (a made-up one) in a Polar order
    assert.equal((await polarSend("msg_7", JSON.parse(polarEvent("ord_7", `wo_${"e".repeat(32)}`)))).data.added, false);
    assert.equal((await polarSend("msg_8", JSON.parse(polarEvent("ord_8", payRefFor(w, USER, "acme"))))).data.added, false);
  });
  assert.equal(w.supa.balance(USER), 0);
  // the operator's alarm (README "Logs"): provider, event id, why; no account id
  assert.deepEqual(logs, ["alarm: paid order not credited polar msg_6 unknown_ref", "alarm: paid order not credited polar msg_6b unknown_ref",
    "alarm: paid order not credited polar msg_7 unknown_ref", "alarm: paid order not credited polar msg_8 unknown_ref"]);
  assert.equal(logs.join("\n").includes(USER), false);
  // none of them is recorded as seen: a replay after a fix can still credit
  assert.equal(w.supa.tables.webhook_events.length, 0);
  // the right provider's ref names its user (and only that user)
  const mine = payRefFor(w, OTHER, "polar");
  assert.equal((await polarSend("msg_9", JSON.parse(polarEvent("ord_9", mine)))).data.added, true);
  assert.deepEqual([w.supa.balance(OTHER), w.supa.balance(USER)], [100, 0]);
  // purged after 30 days (schema.sql purge_retained), or gone with the account: nothing to add to
  const old = payRefFor(w, USER, "polar", w.now - 31 * 86400000);
  assert.equal(w.supa._purgeRetained().pay_refs, 1);
  assert.equal((await polarSend("msg_old", JSON.parse(polarEvent("ord_old", old)))).data.added, false);
  const gone = payRefFor(w, USER, "polar");
  w.supa._retireAccount({ p_user: USER, p_refund: false, p_dry: false, p_jp: false });
  assert.equal(w.supa.tables.pay_refs.some((r) => r.ref === gone), false);
  assert.equal((await polarSend("msg_10", JSON.parse(polarEvent("ord_10", gone)))).data.added, false);
  assert.equal(w.supa.tables.pay_refs.some((r) => r.ref === mine), true);
});

test("a paid order of a pack missing from CREDIT_PACKS: an alarm line, the event not recorded, and the reseller's replay after the fix credits it once", async () => {
  const w = await makeWorld();
  const ts = Math.floor(w.now / 1000);
  const key = Buffer.from("dGVzdHNlY3JldA==", "base64");
  const ev = JSON.parse(polarEvent("ord_np", payRefFor(w, USER, "polar")));
  ev.data.product_id = "pro_polar_new";   // a product made after CREDIT_PACKS was written
  const raw = JSON.stringify(ev);
  const send = () => post(w, "/webhooks/polar", raw, polarHeaders(key, "msg_np", ts, raw));
  const { out, logs } = await logsOf(send);
  assert.deepEqual([out.status, out.data], [202, { ok: true, added: false }]);   // 2xx: the reseller does not retry by itself
  assert.deepEqual(logs, ["alarm: paid order not credited polar msg_np unknown_pack"]);
  assert.equal(w.supa.tables.webhook_events.length, 0);
  assert.equal(w.supa.balance(USER), 0);
  // the operator adds the product and replays the event from the reseller's dashboard: credited, then recorded
  w.env.CREDIT_PACKS = JSON.stringify({ pro_polar_new: 300, pro_polar_100: 100 });
  const again = await send();
  assert.deepEqual([again.status, again.data], [202, { ok: true, added: true }]);
  assert.equal(w.supa.balance(USER), 300);
  assert.equal(w.supa.tables.webhook_events.length, 1);
  assert.equal((await send()).data.duplicate, true);
  assert.equal(w.supa.balance(USER), 300);
});

test("a race of two deliveries of one payment (the ledger had it already) is recorded, with no alarm", async () => {
  const w = await makeWorld();
  const ts = Math.floor(w.now / 1000);
  const key = Buffer.from("dGVzdHNlY3JldA==", "base64");
  const raw = polarEvent("ord_r", payRefFor(w, USER, "polar"));
  const send = (id) => post(w, "/webhooks/polar", raw, polarHeaders(key, id, ts, raw));   // (each delivery another event id about the same order)
  await send("msg_r1");
  const { out, logs } = await logsOf(() => send("msg_r2"));
  assert.deepEqual(out.data, { ok: true, added: false });
  assert.deepEqual(logs, []);
  assert.equal(w.supa.tables.webhook_events.length, 2);
  assert.equal(w.supa.balance(USER), 100);
});

test("Polar credits by the ids of CREDIT_PACKS only: a product not in it, or a name of the object's own prototype, is no pack", async () => {
  const w = await makeWorld();
  const ts = Math.floor(w.now / 1000);
  const key = Buffer.from("dGVzdHNlY3JldA==", "base64");
  for (const [i, product] of ["pro_polar_cheap", "constructor", "__proto__", "toString"].entries()) {
    const ev = JSON.parse(polarEvent(`ord_pr${i}`, payRefFor(w, USER, "polar")));
    ev.data.product_id = product;
    ev.data.items = [{ product_price_id: product, amount: 1 }];
    const raw = JSON.stringify(ev);
    const { out, logs } = await logsOf(() => post(w, "/webhooks/polar", raw, polarHeaders(key, `msg_pr${i}`, ts, raw)));
    assert.equal(out.data.added, false, product);
    assert.deepEqual(logs, [`alarm: paid order not credited polar msg_pr${i} unknown_pack`]);
  }
  assert.equal(w.supa.balance(USER), 0);
});

test("Polar: an order without an id credits nothing (no ledger ref polar:undefined) and raises the alarm", async () => {
  const w = await makeWorld();
  const ts = Math.floor(w.now / 1000);
  const key = Buffer.from("dGVzdHNlY3JldA==", "base64");
  for (const [i, id] of [undefined, "", 42].entries()) {
    const ev = JSON.parse(polarEvent("x", payRefFor(w, USER, "polar")));
    if (id === undefined) delete ev.data.id; else ev.data.id = id;
    const raw = JSON.stringify(ev);
    const { out, logs } = await logsOf(() => post(w, "/webhooks/polar", raw, polarHeaders(key, `msg_noid${i}`, ts, raw)));
    assert.deepEqual([out.status, out.data.added], [202, false], String(id));
    assert.deepEqual(logs, [`alarm: paid order not credited polar msg_noid${i} no_order_id`]);
  }
  assert.equal(w.supa.balance(USER), 0);
  assert.equal(w.supa.tables.credits_ledger.some((l) => String(l.ref).includes("undefined")), false);
});

// a refund or chargeback made at the reseller: alarm lines for the operator without order, amount or address (a
// chargeback of a known purchase also takes its credits: refund_rules.test.mjs)

test("Polar: order.refunded of an order the ledger does not know: the unknown-order alarm only, 503 unrecorded (refund_takeback / refund_waits tests: the rest)", async () => {
  const w = await makeWorld();
  const ts = Math.floor(w.now / 1000);
  const raw = JSON.stringify({ type: "order.refunded", timestamp: "2026-11-24T03:00:00Z",
    data: { id: "ord_made_up_88", status: "refunded", refunded_amount: 500, customer: { id: "c1", email: "someone@example.test", external_id: USER } } });
  const key = Buffer.from("dGVzdHNlY3JldA==", "base64");
  const { out, logs } = await logsOf(() => post(w, "/webhooks/polar", raw, polarHeaders(key, "msg_ref_1", ts, raw)));
  assert.deepEqual([out.status, out.data.code], [503, "refund_unknown_order"]);
  assert.deepEqual(logs, ["alarm: refund for unknown order polar msg_ref_1"]);
  assert.equal(w.supa.tables.credits_ledger.length, 0);
  assert.equal(w.supa.tables.webhook_events.length, 0);   // the reseller delivers it again
  for (const secret of ["made_up_88", "500", "example.test", USER]) assert.equal(JSON.stringify(out.data).includes(secret), false);
  for (const secret of ["made_up_88", "500", "example.test", USER]) assert.equal(logs.join("\n").includes(secret), false);
});

test("Polar: dispute.created (a chargeback opened) of an order the ledger does not know: alarm lines for the operator only", async () => {
  const w = await makeWorld();
  const ts = Math.floor(w.now / 1000);
  // the 2026-10 dispute.created body (polar.sh/docs/api-reference/2026-10/dispute_created): {type, timestamp, data: Dispute}
  const raw = JSON.stringify({ type: "dispute.created", timestamp: "2026-11-24T03:00:00Z", api_version: "2026-10",
    data: { id: "dsp_made_up_99", status: "needs_response", amount: 999, currency: "usd", order_id: "ord_made_up_99", payment_id: "pay_made_up_99" } });
  const key = Buffer.from("dGVzdHNlY3JldA==", "base64");
  const { out, logs } = await logsOf(() => post(w, "/webhooks/polar", raw, polarHeaders(key, "msg_dsp_1", ts, raw)));
  assert.deepEqual([out.status, out.data.added], [202, false]);
  assert.deepEqual(logs, ["payment event polar dispute.created: operator check", "alarm: chargeback polar msg_dsp_1 take unknown"]);
  assert.equal(w.supa.tables.credits_ledger.length, 0);
  for (const secret of ["made_up_99", "999"]) assert.equal(logs.join("\n").includes(secret), false);
  // dispute.updated (the same dispute moving on): its own chargeback line only, no second operator check
  const raw2 = raw.replace("dispute.created", "dispute.updated");
  const b = await logsOf(() => post(w, "/webhooks/polar", raw2, polarHeaders(key, "msg_dsp_2", ts, raw2)));
  assert.deepEqual([b.out.status, b.logs], [202, ["alarm: chargeback polar msg_dsp_2 take unknown"]]);
  // a plain purchase gives no such line
  const buy = polarEvent("ord_plain", payRefFor(w, USER, "polar"));
  const c = await logsOf(() => post(w, "/webhooks/polar", buy, polarHeaders(key, "msg_plain", ts, buy)));
  assert.deepEqual([c.out.data.added, c.logs], [true, []]);
});

// The Standard Webhooks signature with the documented example of "Verifying Webhooks Manually"
// (docs.svix.com/receiving/verifying-payloads/how-manual, updated 2026-11-18, read 2026-12-10: Polar's deliveries follow
// the same scheme with webhook- headers, polar.sh/docs/integrate/webhooks/delivery). Its secret, id, timestamp, body
// and signature, verbatim; the clock set to the example's timestamp.
test("Polar: the documented Standard Webhooks example verifies; one changed byte, id or timestamp does not", async () => {
  const { verify } = await import("../src/pay_polar.js");
  const env = { POLAR_WEBHOOK_SECRET: "whsec_plJ3nmyCDGBKInavdOK15jsl" };
  const payload = '{"event_type":"ping","data":{"success":true}}';
  const h = (o = {}) => new Headers({ "webhook-id": "msg_loFOjxBNrRLzqYUf", "webhook-timestamp": "1731705121",
    "webhook-signature": "v1,rAvfW3dJ/X/qxhsaXPOyyCGmRKsaKWcsNccKXlIktD0=", ...o });
  const now = 1731705121 * 1000;
  assert.deepEqual(await verify(payload, h(), env, now), { eventId: "msg_loFOjxBNrRLzqYUf" });
  // the docs' header form: several space-separated signatures, other versions ignored
  const list = "v1,g0hM9SsE+OTPJTGt/tmIKtSyZlE3uFJELVlNIOLJ1OE= v1,rAvfW3dJ/X/qxhsaXPOyyCGmRKsaKWcsNccKXlIktD0= v2,MzJsNDk4MzI0K2VvdSMjMTEjQEBAQDEyMzMzMzEyMwo=";
  assert.deepEqual(await verify(payload, h({ "webhook-signature": list }), env, now), { eventId: "msg_loFOjxBNrRLzqYUf" });
  const refused = async (raw, headers, n = now) => {
    try {
      await verify(raw, headers, env, n);
      return 0;
    } catch (e) {
      return e.status;
    }
  };
  assert.equal(await refused(payload.replace("true", "false"), h()), 401);
  assert.equal(await refused(payload, h({ "webhook-id": "msg_loFOjxBNrRLzqYUg" })), 401);
  assert.equal(await refused(payload, h({ "webhook-timestamp": "1731705122" }), now + 1000), 401);
  assert.equal(await refused(payload, h({ "webhook-signature": "v2,rAvfW3dJ/X/qxhsaXPOyyCGmRKsaKWcsNccKXlIktD0=" })), 401);
  assert.equal(await refused(payload, h(), now + 301 * 1000), 400);   // past the libraries' 5 minutes
  assert.equal(await refused(payload, h(), now - 301 * 1000), 400);
});

test("webhook routes take POST only and need no sign-in", async () => {
  const w = await makeWorld();
  const r = await w.handle(new Request("https://api.example.test/webhooks/polar", { method: "GET" }), w.env);
  assert.equal(r.status, 405);
  // a reseller the Worker does not know (a made-up name) has no webhook
  const raw = polarEvent("ord_acme", payRefFor(w, USER, "polar"));
  const h = polarHeaders(Buffer.from("dGVzdHNlY3JldA==", "base64"), "msg_acme", Math.floor(w.now / 1000), raw);
  const o = await w.handle(new Request("https://api.example.test/webhooks/acme", { method: "POST", headers: h, body: raw }), w.env);
  assert.deepEqual([o.status, w.supa.balance(USER), w.supa.tables.webhook_events.length], [404, 0, 0]);
});
