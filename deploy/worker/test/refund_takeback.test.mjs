// SPDX-License-Identifier: AGPL-3.0-only
// A refund made at the reseller takes the refunded credits back (src/pay_refund.js; no schema change):
// Polar's order.refunded. Full, partial and repeated refunds; after partial use and after all was
// spent; free credits untouched; a purchase closed already (the account's refund, a chargeback); unknown orders and a
// deleted account; a running project (503, delivered again). Made-up ids, amounts and keys (no network).
import "../testlib/webcrypto.mjs";
import { test } from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { AsyncLocalStorage } from "node:async_hooks";
import { readFileSync } from "node:fs";
import { makeWorld, payRefFor, USER, OTHER } from "../testlib/world.mjs";

const DAY = 86400000;
const TODAY = "2026-11-24";   // the world's clock (testlib/world.mjs)
const POLAR_KEY = Buffer.from("dGVzdHNlY3JldA==", "base64");   // the test world's Polar secret after "whsec_"
let seq = 7000;
const iso = (ms) => new Date(ms).toISOString();
function row(w, user, delta, reason, ref, extra = {}) {
  w.supa.tables.credits_ledger.push({ id: ++seq, user_id: user, delta, reason, job_id: null, ref, created_at: iso(w.now), ...extra });
}
/** A purchase (lot) as the purchase webhook writes it, `daysAgo` days before the world's now. */
function buy(w, user, credits, order, { price = 1000, currency = "USD", daysAgo = 20, provider = "polar" } = {}) {
  row(w, user, credits, `purchase:${provider}`, `${provider}:${order}`, { amount_minor: price, currency,
    created_at: iso(w.now - daysAgo * DAY) });
}
const spend = (w, user, n) => row(w, user, -n, "hold", `hold:${user}:made-up:${++seq}`);
const grant = (w, user, n) => row(w, user, n, "grant", `grant:${++seq}`);
const lots = (w, user = USER) => w.supa._paidLots(user, 0).map((l) => [l.lot_order, l.lot_unused, l.lot_state]);
const ledgerOf = (w, user = USER) => w.supa.tables.credits_ledger.filter((r) => r.user_id === user)
  .filter((r) => !/^(purchase|hold|grant):/.test(r.reason) && r.reason !== "hold" && r.reason !== "grant")
  .map((r) => [r.reason, r.delta, r.ref, r.lot ?? null, r.amount_minor ?? null, r.currency ?? null]);
const kept = (w, kind) => w.supa.tables["retention.records"].filter((r) => r.kind === kind);
const events = (w) => w.supa.tables.webhook_events.map((e) => e.event_id).sort();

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

// Polar's order (polar.sh/docs/api-reference/orders/get, read 2026-12-10): amounts in cents, refunded_* = so far
const polarOrder = (type, order, { refunded = 0, refundedTax = 0, net = 1000, tax = 100, status = "paid", ref = "", currency = "usd" } = {}) =>
  JSON.stringify({ type, timestamp: "2026-11-24T03:00:00Z", data: { id: order, status, paid: true, product_id: "pro_polar_100",
    customer_id: "c1", customer: { id: "c1", email: "someone@example.test", external_id: null }, metadata: { reference_id: ref },
    subtotal_amount: net, discount_amount: 0, net_amount: net, tax_amount: tax, total_amount: net + tax, refunded_amount: refunded,
    refunded_tax_amount: refundedTax, currency, items: [{ product_price_id: "pp_1", amount: net }] } });
const polarSend = (w, msgId, raw) => {
  const ts = Math.floor(w.now / 1000);
  const sig = createHmac("sha256", POLAR_KEY).update(`${msgId}.${ts}.${raw}`).digest("base64");
  return post(w, "/webhooks/polar", raw, { "webhook-id": msgId, "webhook-timestamp": String(ts), "webhook-signature": `v1,${sig}` });
};
/** order.refunded of an order of 1000 without tax: `soFar` = everything refunded of it until now (all of it = "refunded") */
const refundedEvent = (order, soFar, { currency = "usd", net = 1000 } = {}) => polarOrder("order.refunded", order,
  { refunded: soFar, net, tax: 0, currency, status: soFar === 1000 ? "refunded" : "partially_refunded" });
const refunded = (w, msgId, order, soFar, opts) => polarSend(w, msgId, refundedEvent(order, soFar, opts));
const world = () => makeWorld({ env: { FREE_PAGES_PER_MONTH: "0" } });

test("Polar: a full refund of an unused purchase takes all its credits back, once; an event that is no refund does nothing", async () => {
  const w = await world();
  buy(w, USER, 100, "ord_full_1");
  // another event of the order (order.updated): nothing, no line
  const other = await logsOf(() => polarSend(w, "msg_p1", polarOrder("order.updated", "ord_full_1", { refunded: 1000, tax: 0, status: "refunded" })));
  assert.deepEqual([other.out.status, other.logs], [202, []]);
  assert.equal(w.supa.balance(USER), 100);
  // order.refunded: taken back, the refund recorded as paid; no alarm
  const ok = await logsOf(() => refunded(w, "msg_p2", "ord_full_1", 1000));
  assert.deepEqual([ok.out.status, ok.out.data, ok.logs], [202, { ok: true, added: false }, []]);
  assert.equal(w.supa.balance(USER), 0);
  assert.deepEqual(ledgerOf(w), [
    ["refund_owed:polar:request", -100, "owed:polar:ord_full_1", "polar:ord_full_1", 900, "USD"],
    ["refund:polar", 0, "refund:polar:ord_full_1:1000", "polar:ord_full_1", 1000, "USD"]]);
  assert.deepEqual(lots(w), [["ord_full_1", 0, "refunded"]]);
  assert.deepEqual(w.supa._refundsOwed(), []);                       // paid: nothing left for the operator
  assert.deepEqual(w.supa._markRefundPaid("ord_full_1"), { ok: false, reason: "not_owed" });
  // the same event again: a duplicate; the same refund under another event: nothing more, no line
  assert.deepEqual((await refunded(w, "msg_p2", "ord_full_1", 1000)).data,
    { ok: true, duplicate: true });
  const again = await logsOf(() => refunded(w, "msg_p3", "ord_full_1", 1000));
  assert.deepEqual([again.out.status, again.logs], [202, []]);
  assert.equal(w.supa.tables.credits_ledger.length, 3);
  assert.deepEqual(events(w), ["msg_p1", "msg_p2", "msg_p3"]);
  // the user's history: "refund_owed −100" and the refund, by the order number
  const h = (await w.call("GET", "/api/account/history")).data;
  assert.deepEqual(h.ledger.filter((l) => l.kind !== "purchase").map((l) => [l.kind, l.credits, l.provider, l.order]),
    [["refund_owed", -100, "polar", "ord_full_1"], ["refund", 0, "polar", "ord_full_1"]]);
  assert.equal(h.balance, 0);
});

test("Polar: a full refund after partial use takes what is left and raises 'refund exceeds unused credits'", async () => {
  const w = await world();
  buy(w, USER, 100, "ord_used_30");
  spend(w, USER, 30);
  const { out, logs } = await logsOf(() => refunded(w, "msg_u1", "ord_used_30", 1000));
  assert.equal(out.status, 202);
  assert.deepEqual(logs, ["alarm: refund exceeds unused credits polar msg_u1"]);
  assert.equal(w.supa.balance(USER), 0);
  assert.deepEqual(ledgerOf(w).map((r) => [r[0], r[1]]), [["refund_owed:polar:request", -70], ["refund:polar", 0]]);
  for (const secret of ["ord_used_30", "1000", USER, "c1", "someone@example.test"]) assert.equal(logs.join("\n").includes(secret), false);
  // the same refund under another event: no row, no second alarm
  const again = await logsOf(() => refunded(w, "msg_u2", "ord_used_30", 1000));
  assert.deepEqual([again.out.status, again.logs], [202, []]);
  assert.equal(w.supa.tables.credits_ledger.length, 4);
});

test("two deliveries of one refund at the same moment (two event ids): one take, one row, no alarm", async () => {
  const w = await world();
  buy(w, USER, 100, "ord_twice");
  const waiting = [];
  w.supa.beforeRpc = (table) => (table !== "rpc/request_refund" ? undefined : new Promise((go) => {
    waiting.push(go);
    if (waiting.length === 2) for (const g of waiting) g();
  }));
  const { out, logs } = await logsOf(() => Promise.all([
    refunded(w, "msg_t1", "ord_twice", 1000),
    refunded(w, "msg_t2", "ord_twice", 1000)]));
  assert.deepEqual(out.map((o) => o.status), [202, 202]);
  assert.equal(waiting.length, 2);   // both reached the take
  assert.deepEqual(logs, []);
  assert.equal(w.supa.balance(USER), 0);
  assert.deepEqual(ledgerOf(w).map((r) => r[2]), ["owed:polar:ord_twice", "refund:polar:ord_twice:1000"]);
});

test("a project that ends between the read and the take: request_refund takes what came back; the operator's alarm says so", async () => {
  const w = await world();
  buy(w, USER, 100, "ord_race");
  spend(w, USER, 100);
  // the project's settle lands just before the take (no held job left: not busy): 40 credits come back to the purchase
  w.supa.beforeRpc = async (table) => {
    if (table === "rpc/request_refund") row(w, USER, 40, "release", `release:${USER}:made-up:race`);
  };
  const { logs } = await logsOf(() => refunded(w, "msg_r1", "ord_race", 1000));
  assert.deepEqual(logs, ["alarm: refund took more credits than read polar msg_r1", "alarm: refund exceeds unused credits polar msg_r1"]);
  assert.equal(w.supa.balance(USER), 0);
});

test("a part, and credits that come back between the read and the take (a project ended): measured again, never more taken than the part pays for", async () => {
  // [used before, refunded so far, credits back meanwhile, balance after, alarms]
  for (const [used, soFar, back, left, want] of [[100, 200, 100, 100, ["partial"]], [50, 500, 50, 100, ["partial"]],
    [50, 900, 50, 0, []], [50, 450, 0, 0, []]]) {
    const w = await world();
    buy(w, USER, 100, "ord_mid");
    spend(w, USER, used);
    let done = false;
    w.supa.beforeRpc = async (table) => {
      if (table !== "rpc/request_refund" || done || !back) return;
      done = true;
      row(w, USER, back, "release", `release:${USER}:made-up:mid`);
    };
    const { out, logs } = await logsOf(() => refunded(w, "msg_m1", "ord_mid", soFar));
    const at = `${used} used, ${soFar} refunded, ${back} back`;
    assert.deepEqual([out.status, logs], [202, want.map((x) => `alarm: refund not taken back polar msg_m1 ${x}`)], at);
    assert.deepEqual([w.supa.balance(USER), usedOf(w), paidBack(w, "ord_mid")], [left, [], soFar], at);
  }
});

test("Polar: a refund after all credits were spent takes nothing (never below 0), closes the purchase, raises the alarm", async () => {
  const w = await world();
  buy(w, USER, 100, "ord_all_spent");
  spend(w, USER, 100);
  const { logs } = await logsOf(() => refunded(w, "msg_s1", "ord_all_spent", 500));
  assert.deepEqual(logs, ["alarm: refund exceeds unused credits polar msg_s1"]);
  assert.equal(w.supa.balance(USER), 0);
  assert.deepEqual(ledgerOf(w), [["refund:polar", 0, "refund:polar:ord_all_spent:500", "polar:ord_all_spent", 500, "USD"]]);
  assert.deepEqual(lots(w), [["ord_all_spent", 0, "refunded"]]);
  // a second refund of the same purchase (100 more): recorded, the alarm again (all of it was used)
  const b = await logsOf(() => refunded(w, "msg_s2", "ord_all_spent", 600));
  assert.deepEqual(b.logs, ["alarm: refund exceeds unused credits polar msg_s2"]);
  assert.equal(w.supa.balance(USER), 0);
});

test("free credits are never taken: only the refunded purchase's unused credits", async () => {
  const w = await world();
  grant(w, USER, 20);
  buy(w, USER, 100, "ord_with_free");
  buy(w, USER, 50, "ord_other", { daysAgo: 5 });
  spend(w, USER, 10);   // from the free credits first
  const { logs } = await logsOf(() => refunded(w, "msg_f1", "ord_with_free", 1000));
  assert.deepEqual(logs, []);
  assert.equal(w.supa.balance(USER), 60);   // 10 free + the other purchase's 50
  assert.deepEqual(lots(w), [["ord_with_free", 0, "refunded"], ["ord_other", 50, null]]);
  const a = (await w.call("GET", "/api/account")).data;
  assert.deepEqual([a.credits, a.paid_credits, a.free_credits], [60, 50, 10]);
});

test("Polar: partial refunds — the refund line's amount takes the unused credits; a smaller part is recorded and left to the operator; parts add up", async () => {
  const w = await world();
  // 90 % of an unused purchase bought 20 days ago = 900 of 1000: as the account's own refund would pay
  buy(w, USER, 100, "ord_part_ok");
  const ok = await logsOf(() => refunded(w, "msg_q1", "ord_part_ok", 900));
  assert.deepEqual(ok.logs, []);
  assert.deepEqual(lots(w), [["ord_part_ok", 0, "refunded"]]);
  assert.equal(w.supa.balance(USER), 0);
  // a smaller part (500): the credits stay, the refund is recorded without closing the purchase, the operator's alarm
  buy(w, USER, 100, "ord_part_small");
  const small = await logsOf(() => refunded(w, "msg_q2", "ord_part_small", 500));
  assert.deepEqual(small.logs, ["alarm: refund not taken back polar msg_q2 partial"]);
  assert.equal(w.supa.balance(USER), 100);
  assert.deepEqual(lots(w)[1], ["ord_part_small", 100, null]);
  assert.deepEqual(ledgerOf(w).at(-1), ["refund:polar", 0, "refund:polar:ord_part_small:500", null, 500, "USD"]);
  const a = (await w.call("GET", "/api/account")).data;
  assert.deepEqual([a.paid_credits, a.free_credits], [100, 0]);   // the record changes no count
  // the user's history names it by its order number
  const h = (await w.call("GET", "/api/account/history")).data;
  assert.deepEqual(h.ledger.at(-1), { date: TODAY, kind: "refund", credits: 0, provider: "polar", order: "ord_part_small", project: null });
  // the same part delivered again under another event: not counted twice (500 + 500 would reach the refund line's amount)
  const again = await logsOf(() => refunded(w, "msg_q2b", "ord_part_small", 500));
  assert.deepEqual([again.out.status, again.logs], [202, []]);
  assert.equal(w.supa.balance(USER), 100);
  // a second part (400): 900 so far = the refund line's amount: all 100 taken, no alarm (90 credits refunded <= 100)
  const second = await logsOf(() => refunded(w, "msg_q3", "ord_part_small", 900));
  assert.deepEqual(second.logs, []);
  assert.deepEqual(ledgerOf(w).at(-1), ["refund:polar", 0, "refund:polar:ord_part_small:900", "polar:ord_part_small", 400, "USD"]);
  assert.deepEqual(lots(w)[1], ["ord_part_small", 0, "refunded"]);
  assert.equal(w.supa.balance(USER), 0);
  // within 14 days the refund line pays 100 % of the unused part: 950 is less, so not taken
  buy(w, USER, 100, "ord_part_new", { daysAgo: 3 });
  const fresh = await logsOf(() => refunded(w, "msg_q4", "ord_part_new", 950));
  assert.deepEqual(fresh.logs, ["alarm: refund not taken back polar msg_q4 partial"]);
  assert.equal(w.supa.balance(USER), 100);
  // one minor unit of rounding: 999 of the 1000 owed takes it
  const near = await logsOf(() => refunded(w, "msg_q5", "ord_part_new", 999));
  assert.deepEqual(near.logs, []);
  assert.equal(w.supa.balance(USER), 0);
});

test("the account's own refund first (refund_owed), then the operator pays it at Polar: the refund row pays it, no credits move", async () => {
  const w = await world();
  buy(w, USER, 100, "ord_asked");
  spend(w, USER, 40);
  const r = await w.call("POST", "/api/account/refund", { body: { orders: ["ord_asked"] } });
  assert.equal(r.status, 200);
  assert.deepEqual(w.supa._refundsOwed().map((o) => [o.order_ref, o.amount_minor, o.credits]), [["ord_asked", 540, 60]]);
  const { logs } = await logsOf(() => refunded(w, "msg_o1", "ord_asked", 540));
  assert.deepEqual(logs, []);
  assert.equal(w.supa.balance(USER), 0);
  assert.deepEqual(w.supa._refundsOwed(), []);
  assert.deepEqual(ledgerOf(w), [
    ["refund_owed:polar:request", -60, "owed:polar:ord_asked", "polar:ord_asked", 540, "USD"],
    ["refund:polar", 0, "refund:polar:ord_asked:540", "polar:ord_asked", 540, "USD"]]);
  // the operator refunded the whole price by mistake: recorded, and the alarm (40 used credits were refunded too)
  const more = await logsOf(() => refunded(w, "msg_o2", "ord_asked", 1000));
  assert.deepEqual(more.logs, ["alarm: refund exceeds unused credits polar msg_o2"]);
  // the deletion afterwards keeps the purchase as paid and the refunds
  await w.call("POST", "/api/account/delete", { body: {} });
  const p = kept(w, "purchase")[0];
  assert.deepEqual([p.provider_ref, p.note, p.unused, p.amount_minor], ["ord_asked", `paid ${TODAY}`, 60, 540]);
  assert.deepEqual(kept(w, "refund").map((x) => [x.provider_ref, x.amount_minor, x.note]), [["polar:ord_asked:540", 540, "paid"], ["polar:ord_asked:1000", 460, "paid"]]);
  // the reseller's event of either state again, under another event id, after the deletion: in already, nothing more
  for (const [id, soFar] of [["msg_o3", 1000], ["msg_o4", 540]]) {
    const late = await logsOf(() => refunded(w, id, "ord_asked", soFar));
    assert.deepEqual([late.out.status, late.logs, kept(w, "refund").length], [202, [], 2]);
  }
});

test("a purchase past its 12 months (not refundable on the page, not Korean) refunded at the reseller: a full refund or a part of 90 % of its unused value takes its credits; a smaller part is left to the operator", async () => {
  const w = await world();
  buy(w, USER, 100, "ord_old_full", { daysAgo: 400 });
  const a = await logsOf(() => refunded(w, "msg_y1", "ord_old_full", 1000));
  assert.deepEqual([a.out.status, a.logs], [202, []]);
  assert.equal(w.supa.balance(USER), 0);
  // the refund_owed row says 0 (the refund line pays nothing past 12 months); the refund row holds what the reseller paid
  assert.deepEqual(ledgerOf(w), [
    ["refund_owed:polar:request", -100, "owed:polar:ord_old_full", "polar:ord_old_full", 0, "USD"],
    ["refund:polar", 0, "refund:polar:ord_old_full:1000", "polar:ord_old_full", 1000, "USD"]]);
  assert.deepEqual(w.supa._refundsOwed(), []);
  // a goodwill part (500 of the 900 its unused credits were worth at 90 %): recorded, the credits stay, the operator's line
  buy(w, USER, 100, "ord_old_part", { daysAgo: 400 });
  const b = await logsOf(() => refunded(w, "msg_y2", "ord_old_part", 500));
  assert.deepEqual(b.logs, ["alarm: refund not taken back polar msg_y2 partial"]);
  assert.equal(w.supa.balance(USER), 100);
  // a second part: 900 so far = 90 %: all 100 taken
  const c = await logsOf(() => refunded(w, "msg_y3", "ord_old_part", 900));
  assert.deepEqual(c.logs, []);
  assert.equal(w.supa.balance(USER), 0);
  assert.deepEqual(lots(w).map((l) => l[2]), ["refunded", "refunded"]);
  // the account's own refund of such a purchase is still refused (only the reseller's money moves it)
  buy(w, USER, 100, "ord_old_asked", { daysAgo: 400 });
  const r = await w.call("POST", "/api/account/refund", { body: { orders: ["ord_old_asked"] } });
  assert.deepEqual([r.data.skipped, r.data.credits_taken], [[{ order: "ord_old_asked", code: "past_12_months" }], 0]);
});

test("a charged-back purchase refunded as well: recorded, nothing to take, the operator's alarm", async () => {
  const w = await world();
  buy(w, USER, 100, "ord_cb");
  assert.deepEqual(w.supa._recordChargeback("ord_cb"), { ok: true, kept_in: "account" });
  const { logs } = await logsOf(() => refunded(w, "msg_c1", "ord_cb", 1000));
  assert.deepEqual(logs, ["alarm: refund of a charged-back or lapsed order polar msg_c1"]);
  assert.equal(w.supa.balance(USER), 0);
});

test("unknown order: 'refund for unknown order', no row; 503 and unrecorded (its purchase may come later); a deleted account's order: its kept record paid", async () => {
  const w = await world();
  const a = await logsOf(() => polarSend(w, "msg_n1", polarOrder("order.refunded", "ord_never_sold", { refunded: 1000, refundedTax: 100, status: "refunded" })));
  assert.deepEqual([a.out.status, a.out.data.code, a.logs], [503, "refund_unknown_order", ["alarm: refund for unknown order polar msg_n1"]]);
  assert.equal(w.supa.tables.credits_ledger.length, 0);
  assert.deepEqual(events(w), []);   // the reseller delivers it again (refund_waits.test.mjs: then the purchase is in)
  // a deleted account (deleted without a refund: its purchase, 20 days old and not Korean, claimable in the retention
  // store until 120 days after it was bought)
  buy(w, OTHER, 100, "ord_deleted");
  assert.equal((await w.call("POST", "/api/account/delete", { body: {}, user: OTHER })).status, 200);
  const k = kept(w, "purchase").find((x) => x.provider_ref === "ord_deleted");
  assert.equal(k.note, "claimable until 2027-03-04");
  // the reseller's full refund pays the kept purchase (schema.sql retained_refund): no claim, nothing owed, nothing
  // counted (no used credits), once
  const c = await logsOf(() => refunded(w, "msg_n3", "ord_deleted", 1000));
  assert.deepEqual([c.out.status, c.logs], [202, []]);
  assert.equal(w.supa.tables.credits_ledger.length, 0);
  assert.equal(k.note, `paid ${TODAY}`);
  assert.deepEqual(kept(w, "refund").map((x) => [x.provider_ref, x.credits, x.amount_minor, x.note]), [["polar:ord_deleted:1000", -100, 1000, null]]);
  assert.deepEqual(w.supa._claimRefund({ p_order: "ord_deleted" }).claimed, 0);
  assert.deepEqual(w.supa._markRefundPaid("ord_deleted"), { ok: false, reason: "not_owed" });
  assert.deepEqual(w.supa.tables.used_refunds, []);
  const c2 = await logsOf(() => refunded(w, "msg_n3b", "ord_deleted", 1000));
  assert.deepEqual([c2.out.status, c2.logs, kept(w, "refund").length], [202, [], 1]);
  for (const secret of ["ord_never_sold", "ord_deleted", "example.test", OTHER]) assert.equal([...a.logs, ...c.logs].join("\n").includes(secret), false);
});

test("a running project that holds paid credits: 503, nothing written, not recorded; delivered again after it ends: taken", async () => {
  const w = await world();
  buy(w, USER, 100, "ord_busy");
  spend(w, USER, 100);   // all of it held by the project below
  w.supa.tables.jobs.push({ user_id: USER, id: "made-up-job", status: "held", paid_held: 100, free_held: 0, created_at: iso(w.now) });
  const { out: a, logs: busyLogs } = await logsOf(() => refunded(w, "msg_b1", "ord_busy", 1000));
  assert.deepEqual([a.status, a.data.code, busyLogs], [503, "refund_busy", ["alarm: refund waits for a running project polar msg_b1"]]);
  assert.equal(w.supa.tables.credits_ledger.length, 2);
  assert.deepEqual(events(w), []);
  // the project ends: it used 30, 70 come back; the reseller's next delivery takes the 70
  row(w, USER, 70, "release", `release:${USER}:made-up-job:1`);
  w.supa.tables.jobs[0].status = "settled";
  const b = await logsOf(() => refunded(w, "msg_b1", "ord_busy", 1000));
  assert.equal(b.out.status, 202);
  assert.deepEqual(b.logs, ["alarm: refund exceeds unused credits polar msg_b1"]);
  assert.equal(w.supa.balance(USER), 0);
  assert.deepEqual(events(w), ["msg_b1"]);
});

test("Polar: order.refunded — parts add up (refunded_amount so far), a full refund takes what is left, a late older state is ignored", async () => {
  const w = await makeWorld({ env: { FREE_PAGES_PER_MONTH: "0", CREDIT_PACKS: JSON.stringify({ pro_polar_100: 100 }) } });
  // bought through the real purchase webhook: ledger row polar:<order id>, price = total_amount 1100 (tax included)
  const ref = payRefFor(w, USER, "polar");
  const paid = await polarSend(w, "msg_paid", polarOrder("order.paid", "ord_pl_1", { ref }));
  assert.deepEqual(paid.data, { ok: true, added: true });
  w.now += 20 * DAY;   // past 14 days: the refund line pays 90 % (990 of 1100)
  // 500 of 1000 before tax (+50 tax): half of the price, less than the refund line's amount: recorded, credits stay
  const r1 = polarOrder("order.refunded", "ord_pl_1", { refunded: 500, refundedTax: 50, status: "partially_refunded" });
  const a = await logsOf(() => polarSend(w, "msg_r1", r1));
  assert.deepEqual([a.out.status, a.logs], [202, ["alarm: refund not taken back polar msg_r1 partial"]]);
  assert.equal(w.supa.balance(USER), 100);
  // the rest: the order is refunded in full; 100 taken; this refund's own amount = 1100 - 550 so far
  const b = await logsOf(() => polarSend(w, "msg_r2", polarOrder("order.refunded", "ord_pl_1", { refunded: 1000, refundedTax: 100, status: "refunded" })));
  assert.deepEqual(b.logs, []);
  assert.equal(w.supa.balance(USER), 0);
  // (refund_owed: the refund line's 990 less the 550 refunded before)
  assert.deepEqual(ledgerOf(w), [
    ["refund:polar", 0, "refund:polar:ord_pl_1:500", null, 550, "USD"],
    ["refund_owed:polar:request", -100, "owed:polar:ord_pl_1", "polar:ord_pl_1", 440, "USD"],
    ["refund:polar", 0, "refund:polar:ord_pl_1:1000", "polar:ord_pl_1", 550, "USD"]]);
  // the first event once more under a new message id: an older state, nothing
  const c = await logsOf(() => polarSend(w, "msg_r3", r1));
  assert.deepEqual([c.out.status, c.logs], [202, []]);
  assert.equal(w.supa.tables.credits_ledger.length, 4);
  for (const secret of ["ord_pl_1", "example.test", USER, "1000", "550"]) assert.equal([...a.logs, ...b.logs].join("\n").includes(secret), false);
});

test("Polar: deliveries out of order — the later state first takes the credits; the older state arriving after is ignored", async () => {
  const w = await world();
  buy(w, USER, 100, "ord_pl_4", { price: 1100 });
  const full = await logsOf(() => polarSend(w, "msg_t2", polarOrder("order.refunded", "ord_pl_4", { refunded: 1000, refundedTax: 100, status: "refunded" })));
  assert.deepEqual(full.logs, []);
  assert.equal(w.supa.balance(USER), 0);
  const late = await logsOf(() => polarSend(w, "msg_t1", polarOrder("order.refunded", "ord_pl_4", { refunded: 400, refundedTax: 40, status: "partially_refunded" })));
  assert.deepEqual([late.out.status, late.logs], [202, []]);
  assert.deepEqual(ledgerOf(w).map((r) => [r[0], r[2], r[4]]), [["refund_owed:polar:request", "owed:polar:ord_pl_4", 990],
    ["refund:polar", "refund:polar:ord_pl_4:1000", 1100]]);
});

test("Polar: one part covering the refund line's amount takes the unused credits; a full refund after partial use alarms", async () => {
  const w = await world();
  buy(w, USER, 100, "ord_pl_2", { price: 1100 });
  // 900 of 1000 before tax = 990 of the 1100 paid = the refund line's 90 %
  const a = await logsOf(() => polarSend(w, "msg_s1", polarOrder("order.refunded", "ord_pl_2", { refunded: 900, refundedTax: 90, status: "partially_refunded" })));
  assert.deepEqual(a.logs, []);
  assert.equal(w.supa.balance(USER), 0);
  buy(w, USER, 100, "ord_pl_3", { price: 1100 });
  spend(w, USER, 25);
  const b = await logsOf(() => polarSend(w, "msg_s2", polarOrder("order.refunded", "ord_pl_3", { refunded: 1000, refundedTax: 100, status: "refunded" })));
  assert.deepEqual(b.logs, ["alarm: refund exceeds unused credits polar msg_s2"]);
  assert.equal(w.supa.balance(USER), 0);
});

test("refunds the Worker cannot place: no net amount, another currency, no refunded amount; other events do nothing, a chargeback takes the purchase", async () => {
  const w = await world();
  buy(w, USER, 100, "ord_eur");
  // no net amount: measured against the price recorded with the purchase, a part
  const a = await logsOf(() => refunded(w, "msg_x0", "ord_eur", 100, { net: null }));
  assert.deepEqual(a.logs, ["alarm: refund not taken back polar msg_x0 partial"]);
  assert.equal(w.supa.balance(USER), 100);
  assert.deepEqual(ledgerOf(w), [["refund:polar", 0, "refund:polar:ord_eur:100", null, 100, "USD"]]);
  // a part in another currency: recorded, the credits stay
  const eur = await logsOf(() => refunded(w, "msg_x1", "ord_eur", 500, { currency: "eur" }));
  assert.deepEqual(eur.logs, ["alarm: refund not taken back polar msg_x1 partial"]);
  assert.equal(w.supa.balance(USER), 100);
  assert.deepEqual(ledgerOf(w).at(-1), ["refund:polar", 0, "refund:polar:ord_eur:500", null, 500, "EUR"]);
  // a later part in the purchase's currency: the EUR record is not counted in it (600 so far less the 100 USD before)
  const usd = await logsOf(() => refunded(w, "msg_x1b", "ord_eur", 600));
  assert.deepEqual(usd.logs, ["alarm: refund not taken back polar msg_x1b partial"]);
  assert.equal(w.supa.balance(USER), 100);
  assert.deepEqual(ledgerOf(w).at(-1), ["refund:polar", 0, "refund:polar:ord_eur:600", null, 500, "USD"]);
  const b = await logsOf(() => refunded(w, "msg_x2", "ord_eur", null));
  assert.deepEqual(b.logs, ["alarm: refund not taken back polar msg_x2 no_id"]);
  assert.equal(w.supa.balance(USER), 100);
  assert.equal(ledgerOf(w).length, 3);
  // the refund's own events (refund.created, refund.updated): recorded only, order.refunded brings the amounts
  for (const type of ["refund.created", "refund.updated"]) {
    const c = await logsOf(() => polarSend(w, `msg_${type}`, JSON.stringify({ type, timestamp: "2026-11-24T03:00:00Z",
      data: { id: "ref_made_up", status: "failed", amount: 500, tax_amount: 0, currency: "usd", order_id: "ord_eur" } })));
    assert.deepEqual([c.out.status, c.logs], [202, []], type);
  }
  assert.equal(w.supa.balance(USER), 100);
  // a chargeback: the operator's line, and the purchase's unused credits taken at once
  const cb = await logsOf(() => polarSend(w, "msg_chargeback", JSON.stringify({ type: "dispute.created", timestamp: "2026-11-24T03:00:00Z",
    data: { id: "dsp_made_up", status: "needs_response", amount: 1000, currency: "usd", order_id: "ord_eur" } })));
  assert.deepEqual(cb.logs, ["payment event polar dispute.created: operator check", "alarm: chargeback polar msg_chargeback take taken"]);
  assert.equal(w.supa.balance(USER), 0);
});

// A part under the refund line's amount leaves the credits (above); every refund of that purchase asked later pays only
// what the line pays less the part, so the purchase never pays back more than the line in all (schema.sql lot_answer).
const paidBack = (w, order) => w.supa.tables.credits_ledger.filter((r) => r.reason.startsWith("refund:") && r.ref.startsWith(`refund:polar:${order}:`))
  .reduce((s, r) => s + (r.amount_minor || 0), 0);
const owedOf = (w, order) => w.supa._refundsOwed().filter((o) => o.order_ref === order).map((o) => [o.kept_in, o.amount_minor, o.credits]);

test("a part under the refund line's amount, then the account's own refund: it pays only the rest (1000 paid: 100 + 900, 998 + 2)", async () => {
  const w = await world();
  buy(w, USER, 100, "ord_f1", { daysAgo: 2 });   // within 14 days: the line pays 100 % = 1000
  const a = await logsOf(() => refunded(w, "msg_f1", "ord_f1", 100));
  assert.deepEqual([a.out.status, a.logs], [202, ["alarm: refund not taken back polar msg_f1 partial"]]);
  assert.equal(w.supa.balance(USER), 100);
  // the page's refund screen already shows the rest
  const dry = (await w.call("POST", "/api/account/refund?dry=1", { body: {} })).data;
  assert.deepEqual(dry.lots.map((l) => [l.order, l.unused, l.amount_minor, l.code]), [["ord_f1", 100, 900, "full_within_14_days"]]);
  const r = await w.call("POST", "/api/account/refund", { body: { orders: ["ord_f1"] } });
  assert.equal(r.status, 200);
  assert.deepEqual([r.data.refunded.map((l) => [l.order, l.unused, l.amount_minor]), r.data.totals, r.data.credits_taken],
    [[["ord_f1", 100, 900]], [{ currency: "USD", amount_minor: 900 }], 100]);
  assert.equal(w.supa.balance(USER), 0);
  assert.deepEqual(owedOf(w, "ord_f1"), [["account", 900, 100]]);
  assert.equal(paidBack(w, "ord_f1") + owedOf(w, "ord_f1")[0][1], 1000);   // never more than paid
  // the line less one minor unit of rounding: 998 stays a part (999 would take); the account's refund pays the 2 left
  buy(w, USER, 100, "ord_f2", { daysAgo: 2 });
  const b = await logsOf(() => refunded(w, "msg_f2", "ord_f2", 998));
  assert.deepEqual(b.logs, ["alarm: refund not taken back polar msg_f2 partial"]);
  const r2 = await w.call("POST", "/api/account/refund", { body: { orders: ["ord_f2"] } });
  assert.deepEqual([r2.data.refunded.map((l) => [l.order, l.amount_minor]), r2.data.credits_taken], [[["ord_f2", 2]], 100]);
  assert.equal(paidBack(w, "ord_f2") + owedOf(w, "ord_f2")[0][1], 1000);
  // past 14 days (90 %: 900): a part of 500, then the account's refund pays 400
  buy(w, USER, 100, "ord_f3", { daysAgo: 20 });
  const c = await logsOf(() => refunded(w, "msg_f3", "ord_f3", 500));
  assert.deepEqual(c.logs, ["alarm: refund not taken back polar msg_f3 partial"]);
  const r3 = await w.call("POST", "/api/account/refund", { body: { orders: ["ord_f3"] } });
  assert.deepEqual(r3.data.refunded.map((l) => [l.order, l.amount_minor, l.code]), [["ord_f3", 400, "fee"]]);
  assert.equal(paidBack(w, "ord_f3") + owedOf(w, "ord_f3")[0][1], 900);
  // the operator pays what is owed at Polar: the rest in full, no line; less than the rest: the line
  const d = await logsOf(() => refunded(w, "msg_f4", "ord_f1", 1000));
  assert.deepEqual([d.out.status, d.logs], [202, []]);
  const e = await logsOf(() => refunded(w, "msg_f5", "ord_f3", 800));
  assert.deepEqual(e.logs, ["alarm: refund below the amount owed polar msg_f5"]);
  assert.deepEqual(w.supa._refundsOwed().map((o) => o.order_ref), ["ord_f2"]);
  assert.deepEqual([paidBack(w, "ord_f1"), paidBack(w, "ord_f3")], [1000, 800]);
});

test("a part, then the deletion with a refund: the kept purchase owes only the rest; a later claim the same", async () => {
  const w = await world();
  buy(w, USER, 100, "ord_d1");   // 20 days old: 90 % = 900
  spend(w, USER, 10);            // 90 unused: 810
  const a = await logsOf(() => refunded(w, "msg_d1", "ord_d1", 300));
  assert.deepEqual(a.logs, ["alarm: refund not taken back polar msg_d1 partial"]);
  const dry = (await w.call("POST", "/api/account/delete?dry=1", { body: {} })).data;
  assert.deepEqual([dry.lots.map((l) => [l.order, l.unused, l.amount_minor]), dry.totals], [[["ord_d1", 90, 510]], [{ currency: "USD", amount_minor: 510 }]]);
  const del = await w.call("POST", "/api/account/delete", { body: { refund: true } });
  assert.deepEqual([del.status, del.data.totals], [200, [{ currency: "USD", amount_minor: 510 }]]);
  const p = kept(w, "purchase").find((x) => x.provider_ref === "ord_d1");
  assert.deepEqual([p.note, p.unused, p.amount_minor], [`owed ${TODAY}`, 90, 510]);
  assert.deepEqual(kept(w, "refund").map((x) => [x.provider_ref, x.amount_minor, x.note]), [["polar:ord_d1:300", 300, null]]);
  assert.deepEqual(owedOf(w, "ord_d1"), [["deleted", 510, 90]]);
  // deleted without a refund: claimable with the rest only
  buy(w, OTHER, 100, "ord_d2", { daysAgo: 2 });
  await logsOf(() => refunded(w, "msg_d2", "ord_d2", 250));
  assert.equal((await w.call("POST", "/api/account/delete", { body: {}, user: OTHER })).status, 200);
  assert.equal(w.supa._claimRefund({ p_order: "ord_d2" }).claimed, 1);
  assert.deepEqual(owedOf(w, "ord_d2"), [["deleted", 750, 100]]);
});

test("the operator's 100 % after a part: a live account's and a deleted account's purchase pay only the rest", async () => {
  const w = await world();
  buy(w, USER, 100, "ord_o1", { daysAgo: 40 });
  await logsOf(() => refunded(w, "msg_o1", "ord_o1", 250));
  assert.deepEqual(w.supa._operatorRefund("ord_o1", "closure"), { ok: true, kept_in: "account", credits: 100, amount_minor: 750, currency: "USD" });
  assert.deepEqual(owedOf(w, "ord_o1"), [["account", 750, 100]]);
  // deleted (claimable), then the operator's 100 %: 1000 less the 100 refunded before
  buy(w, OTHER, 100, "ord_o2", { daysAgo: 40 });
  await logsOf(() => refunded(w, "msg_o2", "ord_o2", 100));
  assert.equal((await w.call("POST", "/api/account/delete", { body: {}, user: OTHER })).status, 200);
  const k = w.supa._operatorRefund("ord_o2", "service_end");
  assert.deepEqual([k.kept_in, k.credits, k.amount_minor], ["deleted", 100, 900]);
  assert.deepEqual(owedOf(w, "ord_o2"), [["deleted", 900, 100]]);
});

test("Polar: a part (amounts so far), then the account's refund pays the rest; the operator's payment of it at Polar closes it, no line", async () => {
  const w = await world();
  buy(w, USER, 100, "ord_f1", { price: 1100, daysAgo: 2 });
  const a = await logsOf(() => polarSend(w, "msg_f1", polarOrder("order.refunded", "ord_f1", { refunded: 300, refundedTax: 30, status: "partially_refunded" })));
  assert.deepEqual(a.logs, ["alarm: refund not taken back polar msg_f1 partial"]);
  const r = await w.call("POST", "/api/account/refund", { body: { orders: ["ord_f1"] } });
  assert.deepEqual(r.data.refunded.map((l) => [l.order, l.amount_minor]), [["ord_f1", 770]]);
  const b = await logsOf(() => polarSend(w, "msg_f2", polarOrder("order.refunded", "ord_f1", { refunded: 1000, refundedTax: 100, status: "refunded" })));
  assert.deepEqual([b.out.status, b.logs], [202, []]);
  assert.deepEqual(w.supa._refundsOwed(), []);
  const all = w.supa.tables.credits_ledger.filter((x) => x.reason === "refund:polar").reduce((s, x) => s + x.amount_minor, 0);
  assert.equal(all, 1100);
});

test("an earlier refund the Worker could not count (another currency): no amount (price_unknown), the operator works it out; another order's refunds are not counted", async () => {
  const w = await world();
  buy(w, USER, 100, "ord_u1", { daysAgo: 2 });
  await logsOf(() => refunded(w, "msg_u1", "ord_u1", 100, { currency: "eur" }));
  const r = await w.call("POST", "/api/account/refund", { body: { orders: ["ord_u1"] } });
  assert.deepEqual([r.data.refunded.map((l) => [l.order, l.amount_minor, l.code]), r.data.totals], [[["ord_u1", null, "price_unknown"]], []]);
  assert.deepEqual(owedOf(w, "ord_u1"), [["account", null, 100]]);
  // order numbers that start alike ("ord_u2" and "ord_u2:x"): a part of the second is not the first's
  buy(w, USER, 100, "ord_u2", { daysAgo: 2 });
  buy(w, USER, 100, "ord_u2:x", { daysAgo: 2 });
  await logsOf(() => refunded(w, "msg_u2", "ord_u2:x", 400));
  const dry = (await w.call("POST", "/api/account/refund?dry=1", { body: {} })).data;
  assert.deepEqual(dry.lots.map((l) => [l.order, l.amount_minor]), [["ord_u2", 1000], ["ord_u2:x", 600]]);
});

// A part's row and the account's refund (or its deletion, the operator's) at the same moment: the row is written under
// the account's lock once the purchase is still open there (schema.sql refund_part). This pauses the part's write
// (whatever form it takes) after takeBack read the purchase open, until `go` (the other call ran meanwhile).
function pauseAt(w, match) {
  const g = {};
  g.reached = new Promise((r) => { g.hit = r; });
  g.gate = new Promise((r) => { g.go = r; });
  const orig = w.supa.handle.bind(w.supa);
  let first = true;
  w.supa.handle = async (url, init = {}) => {
    const path = new URL(url).pathname;
    const body = typeof init.body === "string" ? JSON.parse(init.body) : null;
    if (first && match(path, body && !Array.isArray(body) ? body : {}, init)) {
      first = false;
      g.hit();
      await g.gate;
    }
    return orig(url, init);
  };
  return g;
}
// a refund's row, whatever form its write takes (refund_part, or a plain insert); onLot: the row names the purchase
const refundRowWrite = (onLot) => (path, b, init) => (path.endsWith("/rpc/refund_part") ? !!b.p_on_lot === onLot
  : path.endsWith("/credits_ledger") && init.method === "POST" && String(b.reason).startsWith("refund:") && (b.lot !== null) === onLot);
const pauseThePart = (w) => pauseAt(w, refundRowWrite(false));
const allPaid = (w, order) => w.supa.tables.credits_ledger.filter((r) => r.reason.startsWith("refund:") && r.ref.startsWith(`refund:polar:${order}:`));

test("a part landing while the account's own refund runs: counted, or a refund after it (never 1000 owed + 100 kept)", async () => {
  const w = await world();
  buy(w, USER, 100, "ord_r1", { daysAgo: 2 });
  const g = pauseThePart(w);
  const x = await logsOf(async () => {
    const hook = refunded(w, "msg_r1", "ord_r1", 100);
    await g.reached;   // takeBack read the purchase open and is about to write the part
    const r = await w.call("POST", "/api/account/refund", { body: { orders: ["ord_r1"] } });
    g.go();
    return { hook: await hook, r };
  });
  // the account's refund came first (no part in yet): the full line; the part then finds the purchase closed and is a
  // refund paid after it: it closes the line (refunds_owed lists it no more) and says the rest is still owed
  assert.deepEqual(x.out.r.data.refunded.map((l) => [l.order, l.amount_minor]), [["ord_r1", 1000]]);
  assert.equal(x.out.hook.status, 202);
  assert.deepEqual(x.logs, ["alarm: refund below the amount owed polar msg_r1"]);
  assert.deepEqual(allPaid(w, "ord_r1").map((r) => [r.lot, r.amount_minor]), [["polar:ord_r1", 100]]);
  assert.deepEqual(owedOf(w, "ord_r1"), []);   // nothing left in the queue to pay a second time
  assert.equal(w.supa.balance(USER), 0);
  // the other order: the account's refund waits at its call while the part is written: it counts the part (900)
  buy(w, USER, 100, "ord_r2", { daysAgo: 2 });
  const h = {};
  h.reached = new Promise((r) => { h.hit = r; });
  h.gate = new Promise((r) => { h.go = r; });
  w.supa.beforeRpc = async (t) => { if (t === "rpc/request_refund") { h.hit(); await h.gate; } };
  const y = await logsOf(async () => {
    const asked = w.call("POST", "/api/account/refund", { body: { orders: ["ord_r2"] } });
    await h.reached;
    w.supa.beforeRpc = null;
    const hook = await refunded(w, "msg_r2", "ord_r2", 100);
    h.go();
    return { hook, r: await asked };
  });
  assert.deepEqual(y.logs, ["alarm: refund not taken back polar msg_r2 partial"]);
  assert.deepEqual(y.out.r.data.refunded.map((l) => [l.order, l.amount_minor]), [["ord_r2", 900]]);
  assert.deepEqual(owedOf(w, "ord_r2"), [["account", 900, 100]]);
});

test("a part landing while the account is deleted with a refund: not written to the gone account, the refund comes again", async () => {
  const w = await world();
  buy(w, USER, 100, "ord_r3", { daysAgo: 2 });
  const g = pauseThePart(w);
  const x = await logsOf(async () => {
    const hook = refunded(w, "msg_r3", "ord_r3", 100);
    await g.reached;
    const del = await w.call("POST", "/api/account/delete", { body: { refund: true } });
    g.go();
    return { hook: await hook, del };
  });
  assert.equal(x.out.del.status, 200);
  // looked at again from the start: no purchase any more, its kept record (schema.sql retained_refund): the part comes
  // off what is owed (900 left, listed), never paid twice
  assert.deepEqual(x.out.hook.status, 202);
  assert.deepEqual(x.logs, ["alarm: refund below the amount owed polar msg_r3 deleted"]);
  assert.deepEqual(allPaid(w, "ord_r3"), []);
  assert.deepEqual(w.supa.tables.credits_ledger.filter((r) => r.user_id === USER), []);
  assert.deepEqual(owedOf(w, "ord_r3"), [["deleted", 900, 100]]);
  assert.deepEqual(w.supa.tables.used_refunds, []);
});

test("order numbers of 93 to 100 characters: the deleted account's kept part is found whole (the operator's 100 % pays the rest)", async () => {
  for (const len of [92, 93, 94, 95, 100]) {
    const w = await world();
    const order = `o${"z".repeat(len - 1)}`;
    buy(w, OTHER, 100, order, { daysAgo: 40 });
    await logsOf(() => refunded(w, `msg_l${len}`, order, 300));
    assert.equal((await w.call("POST", "/api/account/delete", { body: {}, user: OTHER })).status, 200);
    assert.deepEqual(kept(w, "refund").map((x) => [x.provider_ref, x.amount_minor]), [[`polar:${order}:300`, 300]], `length ${len}`);
    const k = w.supa._operatorRefund(order, "closure");
    assert.deepEqual([k.kept_in, k.amount_minor], ["deleted", 700], `length ${len}`);
  }
});

// a refund landing while the account is deleted: closed already by the account's refund (a refund after it) / open
// (the take asked) / open (taken, its closing row)
for (const [step, order, pauseOn, first] of [
  ["the row of a refund after the account's", "ord_d1", refundRowWrite(true), ["ord_d1"]],
  ["the take", "ord_d2", (path) => path.endsWith("/rpc/request_refund"), null],
  ["the take's closing row", "ord_d3", refundRowWrite(true), null],
]) {
  test(`a refund landing while the account is deleted, at ${step}: never written to the gone account, looked at again`, async () => {
    const w = await world();
    buy(w, USER, 100, order, { daysAgo: 2 });
    if (first) assert.equal((await w.call("POST", "/api/account/refund", { body: { orders: first } })).status, 200);
    const g = pauseAt(w, pauseOn);
    const x = await logsOf(async () => {
      const hook = refunded(w, `msg_${order}`, order, 1000);
      await g.reached;
      const del = await w.call("POST", "/api/account/delete", { body: { refund: true } });
      g.go();
      return { hook: await hook, del };
    });
    assert.equal(x.out.del.status, 200, step);
    // looked at again: no purchase any more, as a refund delivered after the deletion: its kept record, owed 1000, is
    // paid by it (nothing listed any more, nothing counted)
    assert.deepEqual(x.out.hook.status, 202, step);
    assert.deepEqual(x.logs, [], step);
    assert.deepEqual(w.supa.tables.credits_ledger.filter((r) => r.user_id === USER), [], step);
    assert.equal(w.supa.tables.profiles.some((p) => p.id === USER), false, step);   // not made again
    assert.deepEqual(owedOf(w, order), [], step);
    assert.match(kept(w, "purchase").find((k) => k.provider_ref === order).note, /^paid /, step);
    assert.deepEqual(w.supa.tables.used_refunds, [], step);
  });
}

test("a purchase that changes twice while one refund is recorded: 503 with its alarm line (the reseller delivers it again)", async () => {
  const w = await world();
  buy(w, USER, 100, "ord_t1", { daysAgo: 2 });
  const g1 = pauseThePart(w);
  const x = await logsOf(async () => {
    const hook = refunded(w, "msg_t1", "ord_t1", 100);
    await g1.reached;
    assert.equal((await w.call("POST", "/api/account/refund", { body: { orders: ["ord_t1"] } })).status, 200);   // closed
    const g2 = pauseAt(w, refundRowWrite(true));
    g1.go();
    await g2.reached;   // looked at again: a refund after the account's, about to be written
    assert.equal((await w.call("POST", "/api/account/delete", { body: { refund: true } })).status, 200);   // and gone
    g2.go();
    return hook;
  });
  assert.deepEqual([x.out.status, x.out.data.code], [503, "refund_busy"]);
  assert.deepEqual(x.logs, ["alarm: refund waits for a changing purchase polar msg_t1"]);
  assert.deepEqual(w.supa.tables.credits_ledger.filter((r) => r.user_id === USER), []);
});

// Requests at the very same moment: their database calls go through one at a time, in the order `turns` says (a call
// waits until every request still running stands at a call of its own), so one test goes through many orders of them.
const who = new AsyncLocalStorage();
async function atOnce(w, turns, fns) {
  const orig = w.supa.handle, waiting = fns.map(() => []), open = new Set(fns.keys());
  let n = 0;
  const next = () => {
    const o = [...open];
    if (o.length && o.every((i) => waiting[i].length)) waiting[o[turns[n++ % turns.length] % o.length]].shift()();
  };
  w.supa.handle = (...a) => {
    const i = who.getStore();
    if (i === undefined) return orig.apply(w.supa, a);
    return new Promise((go) => { waiting[i].push(go); next(); }).then(() => orig.apply(w.supa, a)).finally(() => setImmediate(next));
  };
  try {
    return await Promise.all(fns.map((f, i) => who.run(i, f).finally(() => { open.delete(i); next(); })));
  } finally {
    w.supa.handle = orig;
  }
}
/** `n` fixed orders for `k` requests (a small generator with a fixed seed: the same ones on every run). */
function orders(n, k, seed) {
  let a = seed >>> 0;
  const r = () => { a = (Math.imul(a, 1664525) + 1013904223) >>> 0; return a >>> 16; };
  return Array.from({ length: n }, () => Array.from({ length: 48 }, () => r() % k));
}
const ORDERS = 80;
const recordedOf = (w) => [...w.supa.tables.credits_ledger.filter((r) => /^refund:polar:ord_m:/.test(r.ref || "")), ...kept(w, "refund")];
const total = (rows) => rows.reduce((s, r) => s + r.amount_minor, 0);

// Two events of one Polar order (each says what was refunded of it so far) at the very same moment: what is recorded is
// the later total, never the sum of both; the credits go only when that total pays the refund line's amount; nothing is
// counted as a refund of used credits that was unused. 1000 for 100 credits, bought 20 days ago: the line says 900.
for (const [name, soFar, { used = 0, own = null, credits, counted = [] }] of [
  ["two parts", [200, 500], { credits: 100 }],
  ["two parts, neither of them enough", [500, 600], { credits: 100 }],
  ["three parts", [200, 500, 800], { credits: 100 }],
  ["a part and one that pays the line's amount", [300, 900], { credits: 0 }],
  ["two that both pay it", [900, 950], { credits: 0 }],
  ["a part and the whole price", [500, 1000], { credits: 0 }],
  ["a part and the whole price, 30 credits used", [500, 1000], { used: 30, credits: 0, counted: [30] }],
  ["a part and the account's own refund", [200, 500], { own: "refund", credits: 0 }],
  ["the whole price and the account's own refund", [400, 1000], { own: "refund", credits: 0 }],
  ["parts and the account's deletion", [200, 500], { own: "delete", credits: 0 }],
  ["the whole price and the account's deletion", [400, 1000], { own: "delete", credits: 0 }],
]) {
  test(`refunds of one order at the very same moment, in any order of the database calls: ${name}`, async () => {
    for (const [i, turns] of orders(ORDERS, soFar.length + (own ? 1 : 0), 115).entries()) {
      const w = await world(), last = Math.max(...soFar), at = `order ${i}`;
      buy(w, USER, 100, "ord_m");
      if (used) spend(w, USER, used);
      const send = (n) => () => refunded(w, `msg_m${n}`, "ord_m", n);
      await logsOf(async () => {
        const out = await atOnce(w, turns, [...soFar.map(send), ...(own ? [() => w.call("POST", `/api/account/${own}`,
          { body: own === "delete" ? { refund: true } : { orders: ["ord_m"] } })] : [])]);
        // 503 (the purchase changed twice under it): Polar delivers it again
        for (const [j, r] of out.entries()) if (r.status === 503) assert.equal((await send(soFar[j])()).status, 202, at);
      });
      assert.equal(total(recordedOf(w)), last, `${at}: recorded`);
      assert.equal(w.supa.balance(USER), credits, `${at}: credits`);
      assert.deepEqual(w.supa.tables.used_refunds.map((u) => u.credits), counted, `${at}: used credits refunded`);
      // what is still to pay: the line's amount less what Polar paid, whoever asked first
      if (credits > 0) await w.call("POST", "/api/account/refund", { body: { orders: ["ord_m"] } });
      const left = owedOf(w, "ord_m");
      const asked = w.supa.tables.credits_ledger.find((r) => r.ref === "owed:polar:ord_m");
      if (own === "delete" || credits > 0) assert.deepEqual(left, last < 900 ? [[own ? "deleted" : "account", 900 - last, 100]] : [], `${at}: owed`);
      else {
        // closed: its line's amount and the parts recorded before it are the 900 (630 for 70 credits); a refund that
        // came after it paid it (off the list; what it left is the operator's alarm line)
        const before = total(recordedOf(w).filter((r) => !r.lot)), line = (100 - used) * 9;
        assert.equal(asked.amount_minor, Math.max(line - before, 0), `${at}: the line`);
        assert.deepEqual(left, before === last ? [["account", line - last, 100 - used]] : [], `${at}: owed`);
      }
    }
  });
}

for (const deleted of [false, true])
  test(`used credits refunded in two steps${deleted ? ", the account deleted" : ""}: counted once, with the credits and the money of both`, async () => {
    const w = await world();
    buy(w, USER, 100, "ord_two");
    spend(w, USER, 80);
    if (deleted) assert.equal((await w.call("POST", "/api/account/delete", { body: { refund: true } })).status, 200);
    const used = () => w.supa.tables.used_refunds.map((u) => [u.lot, u.credits, u.amount_minor, u.currency, !!u.block_until]);
    // 40 of 100 credits' price: 20 were unused, so 20 used ones; then the whole price: 80 used ones in all
    const one = await logsOf(() => refunded(w, "msg_two1", "ord_two", 400));
    assert.deepEqual([one.out.status, used()], [202, [["polar:ord_two", 20, 200, "USD", false]]]);
    const all = await logsOf(() => refunded(w, "msg_two2", "ord_two", 1000));
    assert.deepEqual([all.out.status, used()], [202, [["polar:ord_two", 80, 800, "USD", false]]]);
    assert.equal(all.logs.some((l) => l.includes("account blocked")), false, "one purchase: no block");
    // the first event once more: nothing changes
    await logsOf(() => refunded(w, "msg_two3", "ord_two", 400));
    assert.deepEqual(used(), [["polar:ord_two", 80, 800, "USD", false]]);
    assert.equal(w.supa._refundWatch().used_value.USD, 800, "the daily watch's money");
  });

// ---- order numbers that start alike ("ord_a2" and "ord_a2:x"): a refund's own key has no ":" after the order
test("order numbers that start alike, the longer one refunded first: the shorter one's refund is its own (credits, used credits)", async () => {
  for (const used of [0, 30]) {
    const w = await world();
    buy(w, USER, 100, "ord_a2", { daysAgo: 21 });
    buy(w, USER, 100, "ord_a2:x");
    if (used) spend(w, USER, used);   // the older purchase's
    await logsOf(() => refunded(w, "msg_a1", "ord_a2:x", 1000));
    assert.equal(w.supa.balance(USER), 100 - used);
    const b = await logsOf(() => refunded(w, "msg_a2", "ord_a2", 1000));
    assert.deepEqual([b.out.status, w.supa.balance(USER)], [202, 0], `${used} used`);
    assert.deepEqual(b.logs, used ? ["alarm: refund exceeds unused credits polar msg_a2"] : []);
    assert.deepEqual(allPaid(w, "ord_a2").map((r) => r.amount_minor), [1000, 1000]);   // (both orders': the same start)
    assert.deepEqual(w.supa.tables.used_refunds.map((u) => [u.lot, u.credits]), used ? [["polar:ord_a2", used]] : []);
  }
});

test("order numbers that start alike, the account deleted: each refund pays its own order; a dispute of one never holds the other", async () => {
  const w = await world();
  for (const o of ["ord_b2", "ord_b2:x", "ord_b3", "ord_b3:x"]) buy(w, USER, 100, o);
  assert.equal((await w.call("POST", "/api/account/delete", { body: { refund: true } })).status, 200);
  await logsOf(() => refunded(w, "msg_b1", "ord_b2:x", 1000));
  const b = await logsOf(() => refunded(w, "msg_b2", "ord_b2", 1000));
  assert.deepEqual([b.out.status, b.logs], [202, []]);
  assert.deepEqual([owedOf(w, "ord_b2"), owedOf(w, "ord_b2:x")], [[], []]);
  assert.deepEqual(kept(w, "refund").map((r) => [r.provider_ref, r.amount_minor]), [["polar:ord_b2:x:1000", 1000], ["polar:ord_b2:1000", 1000]]);
  // a dispute of the longer one stays open; the shorter one's is won: owed again as before
  const dsp = (order, id) => ({ p_provider: "polar", p_order: order, p_kind: "dispute", p_dispute: id });
  w.supa._disputeTake(dsp("ord_b3:x", "dsp_1"));
  w.supa._disputeTake(dsp("ord_b3", "dsp_2"));
  assert.equal(w.supa._disputeBack(dsp("ord_b3", "dsp_2")).state, "back");
  assert.deepEqual([owedOf(w, "ord_b3"), owedOf(w, "ord_b3:x")], [[["deleted", 900, 100]], []]);
  // another dispute of the same order still holds it
  w.supa._disputeTake(dsp("ord_b3", "dsp_3"));
  w.supa._disputeTake(dsp("ord_b3", "dsp_4"));
  assert.equal(w.supa._disputeBack(dsp("ord_b3", "dsp_3")).state, "held");
  assert.equal(w.supa._disputeBack(dsp("ord_b3", "dsp_4")).state, "back");
  assert.deepEqual(owedOf(w, "ord_b3"), [["deleted", 900, 100]]);
});

// ---- an event without a usable amount before tax (net_amount), or after a refund in another currency
const partly = (w, msgId, order, soFar, opts) => polarSend(w, msgId, polarOrder("order.refunded", order, { tax: 0, status: "partially_refunded", refunded: soFar, ...opts }));
const usedOf = (w) => w.supa.tables.used_refunds.map((u) => [u.lot, u.credits, u.amount_minor]);
for (const net of [null, 0, -5, "x", 10, 5000])   // (10: less than was refunded; 5000: above the price of the same currency)
  test(`Polar: a refund whose net_amount is ${JSON.stringify(net)}: the share is worked out from the price recorded with the purchase`, async () => {
    // open: all of the price goes back = all the credits
    const w = await world();
    buy(w, USER, 100, "ord_n1");
    const a = await logsOf(() => partly(w, "msg_n1", "ord_n1", 1000, { net }));
    assert.deepEqual([a.out.status, a.logs, w.supa.balance(USER)], [202, [], 0]);
    // a small part stays a part: never more taken than was refunded
    buy(w, USER, 100, "ord_n2");
    const b = await logsOf(() => partly(w, "msg_n2", "ord_n2", 200, { net }));
    assert.deepEqual([b.out.status, b.logs, w.supa.balance(USER)], [202, ["alarm: refund not taken back polar msg_n2 partial"], 100]);
    // more than the price recorded (the order's own price was higher): all the credits, no more
    buy(w, USER, 100, "ord_n5");
    const d = await logsOf(() => partly(w, "msg_n5", "ord_n5", 1500, { net }));
    assert.deepEqual([d.out.status, d.logs, w.supa.balance(USER)], [202, [], 100]);
    // 30 credits used: counted, open or after the account's own refund, live or deleted
    for (const own of [null, "refund", "delete"]) {
      const v = await world();
      buy(v, USER, 100, "ord_n3");
      spend(v, USER, 30);
      if (own) assert.equal((await v.call("POST", `/api/account/${own}`, { body: own === "delete" ? { refund: true } : { orders: ["ord_n3"] } })).status, 200);
      const c = await logsOf(() => partly(v, "msg_n3", "ord_n3", 1000, { net }));
      assert.deepEqual([c.out.status, c.logs], [202, [`alarm: refund exceeds unused credits polar msg_n3${own === "delete" ? " deleted" : ""}`]], String(own));
      assert.deepEqual([v.supa.balance(USER), usedOf(v), owedOf(v, "ord_n3")], [0, [["polar:ord_n3", 30, 300]], []], String(own));
    }
    // the listed amount (tax included) typed at Polar, which adds the tax itself: our over-payment, no used credits
    for (const own of ["refund", "delete"]) {
      const v = await world();
      buy(v, USER, 100, "ord_n4", { price: 1100, daysAgo: 2 });
      spend(v, USER, 30);
      assert.equal((await v.call("POST", `/api/account/${own}`, { body: own === "delete" ? { refund: true } : { orders: ["ord_n4"] } })).status, 200);
      assert.deepEqual(owedOf(v, "ord_n4").map((o) => o[1]), [770]);
      await logsOf(() => partly(v, "msg_n4", "ord_n4", 770, { net, refundedTax: 77 }));
      assert.deepEqual([usedOf(v), owedOf(v, "ord_n4")], [[], []], own);
    }
  });

test("Polar: no net_amount and no price to put in its place (none recorded, another currency): the alarm, the credits stay", async () => {
  for (const [name, price, opts, soFar] of [["no price", null, {}, 1000], ["another currency", 1000, { currency: "eur" }, 1000]]) for (const deleted of [false, true]) {
    const w = await world();
    buy(w, USER, 100, "ord_np", { price });
    if (deleted) assert.equal((await w.call("POST", "/api/account/delete", { body: {} })).status, 200);
    const a = await logsOf(() => partly(w, "msg_np", "ord_np", soFar, { net: null, ...opts }));
    assert.deepEqual([a.out.status, a.logs], [202, [`alarm: refund not taken back polar msg_np no_share${deleted ? " deleted" : ""}`]], name);
    assert.deepEqual([w.supa.balance(USER), usedOf(w)], [deleted ? 0 : 100, []], name);
  }
  // the tax not said either: measured against the price with tax, so less is taken for sure than was refunded (900 of 1100)
  const w = await world();
  buy(w, USER, 100, "ord_nt", { price: 1100 });
  const a = await logsOf(() => partly(w, "msg_nt", "ord_nt", 900, { net: null, refundedTax: undefined }));
  assert.deepEqual([a.logs, w.supa.balance(USER)], [["alarm: refund not taken back polar msg_nt partial"], 100]);
});

test("a part in another currency, then one in the purchase's own that pays the refund line's amount: the credits go, used ones are counted", async () => {
  for (const [used, soFar] of [[0, 900], [30, 630], [30, 1000]]) {
    const w = await world();
    buy(w, USER, 100, "ord_oc");
    if (used) spend(w, USER, used);
    const a = await logsOf(() => refunded(w, "msg_oc1", "ord_oc", 200, { currency: "eur" }));
    assert.deepEqual([a.logs, w.supa.balance(USER)], [["alarm: refund not taken back polar msg_oc1 partial"], 100 - used]);
    const b = await logsOf(() => partly(w, "msg_oc2", "ord_oc", soFar));
    assert.deepEqual([b.out.status, w.supa.balance(USER)], [202, 0], `${soFar}`);
    // (630 of 1000 = 63 credits, fewer than the 70 unused: none used)
    assert.deepEqual([b.logs, usedOf(w)], soFar === 1000 ? [["alarm: refund exceeds unused credits polar msg_oc2"], [["polar:ord_oc", 30, 300]]] : [[], []], `${soFar}`);
  }
});

// ---- a dispute beside a refund: what stands at the end is what the same refund leaves without the dispute
const DSP = { p_provider: "polar", p_order: "ord_v", p_kind: "dispute", p_dispute: "dsp_v" };
/** One refund event of `n` so far, the dispute opened before its `i`-th call to the database and won before its `j`-th
 *  (0: before the event; more than it makes: after it; null: never). */
async function besideDispute(n, used, i, j) {
  const w = await world();
  buy(w, USER, 100, "ord_v");
  if (used) spend(w, USER, used);
  const orig = w.supa.handle;
  let calls = 0, took = i === null, won = j === null;
  const step = (k) => {
    if (!took && k >= i) { took = true; w.supa._disputeTake(DSP); }
    if (!won && k >= j) { won = true; w.supa._disputeBack(DSP); }
  };
  step(0);
  w.supa.handle = (...a) => { step(++calls); return orig.apply(w.supa, a); };
  const x = await logsOf(async () => {
    const r = await refunded(w, "msg_v", "ord_v", n);
    w.supa.handle = orig;
    step(Infinity);
    // 503 (the purchase changed twice under it): Polar delivers it again
    return r.status === 503 ? refunded(w, "msg_v", "ord_v", n) : r;
  });
  assert.equal(x.out.status, 202);
  return { w, calls, logs: x.logs.filter((l) => l.startsWith("alarm: ") && !l.includes("changing purchase")) };
}
for (const [n, used] of [[1000, 0], [1000, 30], [900, 0], [200, 0], [200, 30]])
  test(`a dispute opened and won at any moment of a refund event (${n} of 1000, ${used} credits used): never the credits and the money both`, async () => {
    const { calls } = await besideDispute(n, used, null, null);
    let seen = 0;
    for (let i = 0; i <= calls + 1; i++) for (const j of [...Array.from({ length: calls + 2 - i }, (_, k) => i + k), null]) {
      const { w, logs } = await besideDispute(n, used, i, j), at = `opened ${i}, won ${j}`;
      seen++;
      if (j === null) w.supa._disputeBack(DSP);   // decided long after
      assert.equal(paidBack(w, "ord_v"), n, `${at}: recorded`);
      const strikes = w.supa.tables.used_refunds.map((u) => u.credits);
      if (n >= 900) {
        assert.equal(w.supa.balance(USER), 0, `${at}: credits`);
        assert.ok(strikes.length === 0 || (used && strikes.length === 1 && strikes[0] === used), `${at}: used credits refunded ${strikes}`);
      } else {
        assert.deepEqual(lots(w), [["ord_v", 100 - used, null]], `${at}: the purchase is open`);
        assert.equal(w.supa.balance(USER), 100 - used, `${at}: credits`);
        assert.deepEqual(strikes, [], `${at}: used credits refunded`);
        assert.deepEqual(logs, ["alarm: refund not taken back polar msg_v partial"], at);
        await w.call("POST", "/api/account/refund", { body: { orders: ["ord_v"] } });
        assert.deepEqual(owedOf(w, "ord_v"), [["account", (100 - used) * 9 - n, 100 - used]], `${at}: the refund line pays the rest`);
      }
    }
    assert.ok(seen > 30, `${seen} orders`);
  });

test("a refund and a dispute that is won, one after the other in any order, the account deleted at any point or not: credits and money as without the dispute", async () => {
  const STEPS = {
    refund: async (w, o) => { assert.equal((await refunded(w, "msg_q", "ord_v", o.n)).status, 202); },
    take: (w) => assert.equal(w.supa._disputeTake(DSP).ok, true),
    back: (w) => assert.equal(w.supa._disputeBack(DSP).ok, true),
    ask: (w) => w.call("POST", "/api/account/refund", { body: { orders: ["ord_v"] } }),
    delete: async (w, o) => { assert.equal((await w.call("POST", "/api/account/delete", { body: o.owe ? { refund: true } : {} })).status, 200); },
  };
  const run = async (o, steps) => {
    const w = await world();
    buy(w, USER, 100, "ord_v");
    if (o.used) spend(w, USER, o.used);
    await logsOf(async () => { for (const s of steps) await STEPS[s](w, o); });
    const now = [w.supa.balance(USER), steps.includes("delete") ? [] : lots(w).map((l) => [l[1], l[2] === null])];
    const owed = owedOf(w, "ord_v").map((x) => x[1]);
    // and then: what a claim, or the account's own refund, would still pay
    if (steps.includes("delete")) w.supa._claimRefund({ p_order: "ord_v" });
    else await w.call("POST", "/api/account/refund", { body: { orders: ["ord_v"] } });
    return { now, owed, then: owedOf(w, "ord_v").map((x) => x[1]).filter((n) => n > 0), used: usedOf(w) };
  };
  const put = (steps, s) => Array.from({ length: steps.length + 1 }, (_, i) => [...steps.slice(0, i), s, ...steps.slice(i)]);
  const wrong = [];
  let seen = 0;
  for (const n of [200, 600, 900, 1000]) for (const used of [0, 30])
    for (const plain of [["refund"], ["ask", "refund"], ["refund", "ask"], ["ask"], []])
      for (const [owe, base] of [[false, plain], ...[true, false].flatMap((owe) => put(plain, "delete").filter((s) => !(s.indexOf("ask") > s.indexOf("delete"))).map((s) => [owe, s]))]) {
        const o = { n, used, owe };
        const asked = await run(o, base);
        for (const steps of put(base, "take").flatMap((s) => put(s, "back").filter((x) => x.indexOf("back") > x.indexOf("take")))) {
          const got = await run(o, steps);
          seen++;
          // (asked while the bank holds the credits: refused, as nothing is unused then)
          const refused = steps.indexOf("ask") > steps.indexOf("take") && steps.indexOf("ask") < steps.indexOf("back");
          const want = refused ? await run(o, base.filter((s) => s !== "ask")) : asked;
          // (used credits refunded while a dispute is open are not counted: the rule for a charged-back purchase)
          const open = steps.indexOf("refund") > steps.indexOf("take") && steps.indexOf("refund") < steps.indexOf("back");
          if (open && !got.used.length) got.used = want.used;
          if (JSON.stringify(got) !== JSON.stringify(want)) wrong.push(`${n} ${used ? "30 used " : ""}${owe ? "owed " : ""}${steps.join(" > ")}: ${JSON.stringify(got)}, without the dispute ${JSON.stringify(want)}`);
        }
      }
  assert.ok(seen > 500, `${seen} orders`);
  assert.deepEqual(wrong.slice(0, 12), [], `${wrong.length} of ${seen} orders differ`);
});

test("used credits are counted together with the refund's row: a call that fails leaves neither, the next delivery both", async () => {
  const w = await world();
  buy(w, USER, 100, "ord_uw");
  spend(w, USER, 30);
  const orig = w.supa.handle;
  let failed = 0;
  w.supa.handle = (url, init) => (new URL(url).pathname.endsWith("/rpc/refund_part") && !failed++
    ? new Response(JSON.stringify({ message: "made up" }), { status: 500 }) : orig.call(w.supa, url, init));
  const a = await logsOf(() => refunded(w, "msg_uw", "ord_uw", 1000));
  assert.ok(a.out.status >= 500);
  assert.deepEqual([failed, usedOf(w), paidBack(w, "ord_uw")], [1, [], 0]);
  const b = await logsOf(() => refunded(w, "msg_uw", "ord_uw", 1000));
  assert.deepEqual([b.out.status, b.logs], [202, ["alarm: refund exceeds unused credits polar msg_uw"]]);
  assert.deepEqual([w.supa.balance(USER), usedOf(w), paidBack(w, "ord_uw")], [0, [["polar:ord_uw", 30, 300]], 1000]);
});

const sqlFile = (f) => readFileSync(new URL(`../${f}`, import.meta.url), "utf8");
const sqlFn = (s, name) => s.match(new RegExp(`create or replace function public\\.${name}\\([\\s\\S]*?\\n\\$\\$;\\n`))[0];
/** a migration's functions by name, and its other lines (each a whole statement), between begin and commit */
function partsOf(mig) {
  const names = [...mig.matchAll(/create or replace function public\.(\w+)\(/g)].map((m) => m[1]);
  const body = mig.slice(mig.indexOf("begin;\n") + 7, mig.indexOf("\ncommit;"));
  return { names, rest: names.reduce((s, n) => s.replace(sqlFn(mig, n), ""), body).split("\n").filter(Boolean) };
}

test("migrations/20261224_refund_totals_then_disputes.sql: behind the check that refund_totals ran, schema.sql's own statements; one form of each function", () => {
  const sql = sqlFile("schema.sql"), mig = sqlFile("migrations/20261224_refund_totals_then_disputes.sql");
  const { names, rest } = partsOf(mig);
  assert.deepEqual(names, ["settle_pages", "settle_credits", "lot_row_closes", "paid_lots", "closed_lots", "lot_refunded", "given_back", "late_back",
    "request_refund", "refund_part", "expire_lots", "free_decide", "retire_account", "mark_refund_paid", "operator_refund", "record_chargeback",
    "dispute_take", "dispute_back", "dispute_end",
    "lock_used", "record_used_refund", "retained_refund"]);
  for (const n of names) assert.equal(sqlFn(mig, n), sqlFn(sql, n), n);
  const guard = rest.slice(0, rest.indexOf("end $$;") + 1), lines = rest.slice(guard.length);
  assert.equal(guard[0], "do $$");
  assert.ok(guard.join("\n").includes("raise exception 'run migrations/20261224_refund_totals.sql first"));
  for (const line of lines) assert.ok(sql.includes(line), line);
  // a second form of a function would make a call that names only the arguments of both fit both
  assert.deepEqual(lines.filter((l) => l.startsWith("drop ")), [
    "drop function if exists public.request_refund(uuid, text[], boolean, boolean);",
    "drop function if exists public.refund_part(uuid, text, text, text, bigint, text, boolean, boolean);",
    "drop function if exists public.refund_part(uuid, text, text, text, bigint, text, boolean, boolean, integer);"]);
  // a function that is new or has a new form: not for the browser's keys
  for (const f of ["request_refund(uuid, text[], boolean, boolean, integer)", "lock_used(uuid)",
    "refund_part(uuid, text, text, text, bigint, text, boolean, boolean, integer, boolean, integer, integer)", "closed_lots(uuid, boolean)",
    "lot_refunded(uuid, text)", "given_back(uuid, text)", "late_back(uuid, jsonb, integer, text, boolean)"]) {
    assert.ok(lines.includes(`revoke execute on function public.${f} from public, anon, authenticated;`), f);
    assert.ok(lines.includes(`grant execute on function public.${f} to service_role;`), f);
  }
  assert.ok(mig.endsWith("\ncommit;\nnotify pgrst, 'reload schema';\n"));
});

test("migrations/20261224_refund_totals.sql: refund_part and retire_account, and one form of refund_part (the next migration takes both further)", () => {
  const sql = sqlFile("schema.sql"), mig = sqlFile("migrations/20261224_refund_totals.sql");
  const { names, rest } = partsOf(mig);
  assert.deepEqual(names, ["refund_part", "retire_account"]);
  assert.equal(rest.length, 3);
  assert.equal(rest[0], "drop function if exists public.refund_part(uuid, text, text, text, bigint, text, boolean);", "a second form would make the older Worker's call fit both");
  assert.ok(sql.includes(rest[0]));
  assert.ok(mig.endsWith("\ncommit;\nnotify pgrst, 'reload schema';\n"));
});
