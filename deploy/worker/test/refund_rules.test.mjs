// SPDX-License-Identifier: AGPL-3.0-only
// The refund rules of 2026-12-21 (schema.sql and its JS twin; src/pay_refund.js, ledger.js, freeguard.js, index.js):
// a chargeback the reseller reports takes the purchase's unused credits at once and blocks buying while it is open
// (back when decided for us, ended when lost; 180 days at most); the second refund of used credits within 12 months
// blocks the account (and its mailbox) for 12 months: no buying, no free credits, no new project, while viewing,
// deleting and a refund of the paid credits left stay open; 120 days for a purchase not made in Korea; a Korean
// purchase claimable until its credits expire; the operator's service_failure (job records only) and closure_breach
// (90 %); the daily refund watch. Made-up ids, amounts and keys (no network).
import "../testlib/webcrypto.mjs";
import { test } from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { makeWorld, USER, OTHER, startedProject } from "../testlib/world.mjs";
import { dailyJob } from "../src/index.js";
import { closingRows, disputeOf } from "../src/pay_refund.js";
import { blockOf } from "../src/ledger.js";

const DAY = 86400000;
const TODAY = "2026-11-24";   // the world's clock (testlib/world.mjs)
const POLAR_KEY = Buffer.from("dGVzdHNlY3JldA==", "base64");
const HASH = "a".repeat(64);
let seq = 9000;
const iso = (ms) => new Date(ms).toISOString();
function row(w, user, delta, reason, ref, extra = {}) {
  w.supa.tables.credits_ledger.push({ id: ++seq, user_id: user, delta, reason, job_id: null, ref, created_at: iso(w.now), ...extra });
}
function buy(w, user, credits, order, { price = 1000, currency = "USD", daysAgo = 20, provider = "polar", country = null } = {}) {
  row(w, user, credits, `purchase:${provider}`, `${provider}:${order}`, { amount_minor: price, currency, country,
    created_at: iso(w.now - daysAgo * DAY) });
}
const spend = (w, user, n) => row(w, user, -n, "hold", `hold:${user}:made-up:${++seq}`);
const lots = (w, user = USER) => w.supa._paidLots(user, 0).map((l) => [l.lot_order, l.lot_unused, l.lot_state]);
const kept = (w, kind) => w.supa.tables["retention.records"].filter((r) => r.kind === kind);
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
const polarDispute = (type, order, status, id = `dsp_${order}`) => JSON.stringify({ type, timestamp: "2026-11-24T03:00:00Z", api_version: "2026-10",
  data: { id, status, amount: 1100, currency: "usd", order_id: order, payment_id: "pay_made_up" } });
const polarSend = (w, msgId, raw) => {
  const ts = Math.floor(w.now / 1000);
  const sig = createHmac("sha256", POLAR_KEY).update(`${msgId}.${ts}.${raw}`).digest("base64");
  return post(w, "/webhooks/polar", raw, { "webhook-id": msgId, "webhook-timestamp": String(ts), "webhook-signature": `v1,${sig}` });
};
const dispute = (w, msgId, order, status, id) => polarSend(w, msgId,
  polarDispute(status === "needs_response" ? "dispute.created" : "dispute.updated", order, status, id));
/** order.refunded, all of an order of 1000 without tax */
const refundAll = (w, msgId, order) => polarSend(w, msgId, JSON.stringify({ type: "order.refunded", timestamp: "2026-11-24T03:00:00Z",
  data: { id: order, status: "refunded", refunded_amount: 1000, refunded_tax_amount: 0, net_amount: 1000, tax_amount: 0, total_amount: 1000, currency: "usd" } }));
const world = (env = {}) => makeWorld({ env: { FREE_PAGES_PER_MONTH: "0", ...env } });
const payBlock = async (w, user = USER) => (await w.call("GET", "/api/account", { user })).data.pay_block ?? null;
const buyStep = (w, user = USER) => w.call("POST", "/api/pay/polar", { user, body: {} });

test("the event readers: which events are chargebacks, and which ledger rows close a purchase", () => {
  const q = (status) => ({ data: { id: "dsp_1", status, order_id: "ord_1" } });
  for (const [s, what] of [["early_warning", "take"], ["needs_response", "take"], ["under_review", "take"], ["won", "back"],
    ["lost", "end"], ["prevented", "end"]]) assert.deepEqual(disputeOf("polar", "dispute.updated", q(s)), { what, order: "ord_1", kind: "dispute", id: "dsp_1" }, s);
  assert.deepEqual(disputeOf("polar", "dispute.created", q("needs_response")), { what: "take", order: "ord_1", kind: "dispute", id: "dsp_1" });
  for (const type of ["order.refunded", "order.paid", "refund.created"]) assert.equal(disputeOf("polar", type, q("lost")), null, type);
  assert.equal(disputeOf("acme", "dispute.created", q("needs_response")), null);   // a reseller the Worker does not know (a made-up name)
  const rows = [{ reason: "refund_owed:polar:request", ref: "owed:polar:a" }, { reason: "chargeback:polar:dispute", ref: "chargeback:polar:a" },
    { reason: "chargeback_back:polar", ref: "chargeback_back:chargeback:polar:a" }, { reason: "chargeback:polar:dispute", ref: "chargeback:polar:a:1" },
    { reason: "dispute_end:polar", ref: "dispute_end:chargeback:polar:a:1" }];
  assert.deepEqual(closingRows(rows).map((r) => r.ref), ["owed:polar:a", "chargeback:polar:a:1"]);
  assert.deepEqual([blockOf({ block: "refunds", until: "2027-12-01T00:00:00+00:00" }), blockOf({ block: "dispute" }), blockOf({ block: null }),
    blockOf(null), blockOf({ block: "refunds", until: "soon" })],
  [{ why: "refunds", until: "2027-12-01T00:00:00+00:00" }, { why: "dispute" }, null, null, { why: "refunds", until: null }]);
});

test("a chargeback: the unused credits go at once, buying is blocked while it is open; won: the same credits back, buying open", async () => {
  const w = await world();
  buy(w, USER, 100, "ord_cb");
  spend(w, USER, 30);
  const a = await logsOf(() => dispute(w, "msg_cb1", "ord_cb", "needs_response"));
  assert.equal(a.out.status, 202);
  assert.deepEqual(a.logs, ["payment event polar dispute.created: operator check", "alarm: chargeback polar msg_cb1 take taken"]);
  assert.equal(w.supa.balance(USER), 0);
  assert.deepEqual(lots(w), [["ord_cb", 0, "chargeback"]]);
  // another event of the same dispute: nothing more taken
  const b = await logsOf(() => dispute(w, "msg_cb2", "ord_cb", "under_review"));
  assert.deepEqual(b.logs.at(-1), "alarm: chargeback polar msg_cb2 take open");
  assert.equal(w.supa.tables.credits_ledger.filter((r) => r.reason.startsWith("chargeback:")).length, 1);
  assert.deepEqual(await payBlock(w), { why: "dispute", days: 180 });
  const s = await buyStep(w);
  assert.deepEqual([s.status, s.data.code, s.data.why, s.data.until], [403, "purchase_blocked", "dispute", undefined]);
  assert.equal(w.supa.tables.pay_refs.length, 0);   // refused before any order reference
  // the other account buys as before
  assert.equal((await buyStep(w, OTHER)).status, 200);
  // decided for us
  const c = await logsOf(() => dispute(w, "msg_cb3", "ord_cb", "won"));
  assert.deepEqual(c.logs.at(-1), "alarm: chargeback polar msg_cb3 back back");
  assert.equal(w.supa.balance(USER), 70);
  assert.deepEqual(lots(w), [["ord_cb", 70, null]]);
  assert.equal(await payBlock(w), null);
  assert.equal((await buyStep(w)).status, 200);
  // the purchase is refundable again as before (20 days old: 90 %)
  const d = (await w.call("POST", "/api/account/refund?dry=1", { body: {} })).data;
  assert.deepEqual(d.lots.map((l) => [l.order, l.unused, l.amount_minor]), [["ord_cb", 70, 630]]);
  // the same decision again: nothing
  const e = await logsOf(() => dispute(w, "msg_cb4", "ord_cb", "won"));
  assert.deepEqual([e.logs.at(-1), w.supa.balance(USER)], ["alarm: chargeback polar msg_cb4 back done", 70]);
  // the operator's chargeback by hand after that (record_chargeback): a row of its own (the next ref), once
  w.supa._recordChargeback("ord_cb");
  w.supa._recordChargeback("ord_cb");
  assert.deepEqual(w.supa.tables.credits_ledger.filter((r) => r.lot === "polar:ord_cb" && r.reason.startsWith("chargeback")).map((r) => `${r.ref} ${r.delta}`),
    ["chargeback:polar:ord_cb:dispute:dsp_ord_cb -70", "chargeback_back:chargeback:polar:ord_cb:dispute:dsp_ord_cb 70", "chargeback:polar:ord_cb:1 -70"]);
  assert.deepEqual([w.supa.balance(USER), lots(w)], [0, [["ord_cb", 0, "chargeback"]]]);
  // no order, dispute, amount or account in the lines
  for (const l of [...a.logs, ...b.logs, ...c.logs]) for (const secret of ["ord_cb", "dsp_", "1100", USER]) assert.equal(l.includes(secret), false);
});

test("Polar disputes: created takes, won gives back; a second dispute lost ends the block and the purchase stays void", async () => {
  const w = await world();
  buy(w, USER, 100, "ord_d1");
  const a = await logsOf(() => polarSend(w, "msg_d1", polarDispute("dispute.created", "ord_d1", "needs_response")));
  assert.deepEqual(a.logs, ["payment event polar dispute.created: operator check", "alarm: chargeback polar msg_d1 take taken"]);
  assert.equal(w.supa.balance(USER), 0);
  assert.deepEqual((await logsOf(() => polarSend(w, "msg_d2", polarDispute("dispute.updated", "ord_d1", "under_review")))).logs,
    ["alarm: chargeback polar msg_d2 take open"]);
  assert.deepEqual((await logsOf(() => polarSend(w, "msg_d3", polarDispute("dispute.updated", "ord_d1", "won")))).logs,
    ["alarm: chargeback polar msg_d3 back back"]);
  assert.equal(w.supa.balance(USER), 100);
  // a new dispute of the same payment (an id of its own), lost
  await logsOf(() => polarSend(w, "msg_d4", polarDispute("dispute.created", "ord_d1", "needs_response", "dsp_two")));
  assert.deepEqual(w.supa.tables.credits_ledger.filter((r) => r.reason.startsWith("chargeback:")).map((r) => r.ref),
    ["chargeback:polar:ord_d1:dispute:dsp_ord_d1", "chargeback:polar:ord_d1:dispute:dsp_two"]);
  assert.equal(w.supa.balance(USER), 0);
  assert.deepEqual(await payBlock(w), { why: "dispute", days: 180 });
  assert.deepEqual((await logsOf(() => polarSend(w, "msg_d5", polarDispute("dispute.updated", "ord_d1", "lost", "dsp_two")))).logs,
    ["alarm: chargeback polar msg_d5 end ended"]);
  assert.equal(await payBlock(w), null);
  assert.deepEqual([w.supa.balance(USER), lots(w)], [0, [["ord_d1", 0, "chargeback"]]]);
  assert.deepEqual((await logsOf(() => polarSend(w, "msg_d6", polarDispute("dispute.updated", "ord_d1", "lost", "dsp_two")))).logs,
    ["alarm: chargeback polar msg_d6 end done"]);
  // a dispute of an order never credited: the line only
  assert.deepEqual((await logsOf(() => polarSend(w, "msg_d7", polarDispute("dispute.created", "ord_never", "needs_response")))).logs,
    ["payment event polar dispute.created: operator check", "alarm: chargeback polar msg_d7 take unknown"]);
});

test("a dispute never reported as decided blocks buying 180 days at most; a deleted account's purchase: void, then back as it was", async () => {
  const w = await world();
  buy(w, USER, 100, "ord_long");
  await dispute(w, "msg_l1", "ord_long", "needs_response");
  w.now += 179 * DAY;
  assert.deepEqual(await payBlock(w), { why: "dispute", days: 180 });
  w.now += 2 * DAY;
  assert.equal(await payBlock(w), null);
  assert.equal(w.supa.balance(USER), 0);
  // deleted without a refund: claimable until 120 days after the purchase; the chargeback voids it
  const v = await world();
  buy(v, OTHER, 100, "ord_gone");
  assert.equal((await v.call("POST", "/api/account/delete", { body: {}, user: OTHER })).status, 200);
  const k = kept(v, "purchase")[0];
  assert.equal(k.note, `claimable until ${iso(Date.parse(`${TODAY}T00:00:00Z`) + 100 * DAY).slice(0, 10)}`);
  const a = await logsOf(() => dispute(v, "msg_g1", "ord_gone", "needs_response"));
  assert.deepEqual(a.logs.at(-1), "alarm: chargeback polar msg_g1 take taken deleted");
  const was = `claimable until ${iso(Date.parse(`${TODAY}T00:00:00Z`) + 100 * DAY).slice(0, 10)}`;
  assert.deepEqual([k.note, k.amount_minor], [`void dispute; was ${was}; amount 900`, 0]);
  assert.deepEqual(v.supa._claimRefund({ p_order: "ord_gone" }).claimed, 0);
  const b = await logsOf(() => dispute(v, "msg_g2", "ord_gone", "won"));
  assert.deepEqual([b.logs.at(-1), k.note, k.amount_minor], ["alarm: chargeback polar msg_g2 back back deleted", was, 900]);
});

test("dispute events out of order: a late take, a back before its take, two disputes of one purchase", async () => {
  // taken, decided for us, then the same dispute's older event comes late: nothing taken again, no block
  const w = await world();
  buy(w, USER, 100, "ord_p1");
  spend(w, USER, 30);
  await dispute(w, "msg_p1a", "ord_p1", "needs_response");
  await dispute(w, "msg_p1b", "ord_p1", "won");
  assert.deepEqual((await logsOf(() => dispute(w, "msg_p1c", "ord_p1", "under_review"))).logs, ["alarm: chargeback polar msg_p1c take late"]);
  const late = await logsOf(() => dispute(w, "msg_p1d", "ord_p1", "needs_response"));
  assert.deepEqual(late.logs.at(-1), "alarm: chargeback polar msg_p1d take late");
  assert.deepEqual([w.supa.balance(USER), lots(w), await payBlock(w)], [70, [["ord_p1", 70, null]], null]);

  // the back comes before its take: kept; the take then does nothing (not held for good, no block)
  const v = await world();
  buy(v, USER, 100, "ord_p2");
  const early = await logsOf(() => dispute(v, "msg_q1", "ord_p2", "won"));
  assert.deepEqual(early.logs, ["alarm: chargeback polar msg_q1 back early"]);
  const then = await logsOf(() => dispute(v, "msg_q2", "ord_p2", "needs_response"));
  assert.deepEqual(then.logs.at(-1), "alarm: chargeback polar msg_q2 take late");
  assert.deepEqual([v.supa.balance(USER), lots(v), await payBlock(v)], [100, [["ord_p2", 100, null]], null]);
  // an end before its take (Polar lost, then the created event): the take is done with the end (the unused credits go,
  // the purchase closes, no block); the created event then does nothing
  buy(v, USER, 50, "ord_p1b", { daysAgo: 5 });
  assert.deepEqual((await logsOf(() => polarSend(v, "msg_q3", polarDispute("dispute.updated", "ord_p1b", "lost")))).logs,
    ["alarm: chargeback polar msg_q3 end ended"]);
  assert.deepEqual((await logsOf(() => polarSend(v, "msg_q4", polarDispute("dispute.created", "ord_p1b", "needs_response")))).logs.at(-1),
    "alarm: chargeback polar msg_q4 take late");
  assert.deepEqual([v.supa.balance(USER), await payBlock(v)], [100, null]);
  assert.deepEqual(lots(v).find((l) => l[0] === "ord_p1b"), ["ord_p1b", 0, "chargeback"]);

  // an early warning, then a second dispute, then the first one won: the second stands (credits stay, block on);
  // won too, it gives them back
  const u = await world();
  buy(u, USER, 100, "ord_p1c");
  spend(u, USER, 30);
  assert.deepEqual((await logsOf(() => polarSend(u, "msg_r1", polarDispute("dispute.created", "ord_p1c", "early_warning", "dsp_first")))).logs.at(-1),
    "alarm: chargeback polar msg_r1 take taken");
  assert.deepEqual((await logsOf(() => dispute(u, "msg_r2", "ord_p1c", "needs_response", "dsp_second"))).logs.at(-1), "alarm: chargeback polar msg_r2 take taken");
  assert.equal(u.supa.balance(USER), 0);
  const wr = await logsOf(() => dispute(u, "msg_r3", "ord_p1c", "won", "dsp_first"));
  assert.deepEqual(wr.logs.at(-1), "alarm: chargeback polar msg_r3 back held");
  assert.deepEqual([u.supa.balance(USER), lots(u), await payBlock(u)], [0, [["ord_p1c", 0, "chargeback"]], { why: "dispute", days: 180 }]);
  const cr = await logsOf(() => dispute(u, "msg_r4", "ord_p1c", "won", "dsp_second"));
  assert.deepEqual(cr.logs.at(-1), "alarm: chargeback polar msg_r4 back back");
  assert.deepEqual([u.supa.balance(USER), lots(u), await payBlock(u)], [70, [["ord_p1c", 70, null]], null]);
  // one dispute's decision never pairs with another's take: the first open, the second won comes = early, the first stays
  const t = await world();
  buy(t, USER, 100, "ord_p1d");
  await polarSend(t, "msg_s1", polarDispute("dispute.created", "ord_p1d", "early_warning", "dsp_first"));
  assert.deepEqual((await logsOf(() => dispute(t, "msg_s2", "ord_p1d", "won", "dsp_second"))).logs.at(-1),
    "alarm: chargeback polar msg_s2 back early");
  assert.deepEqual([t.supa.balance(USER), await payBlock(t)], [0, { why: "dispute", days: 180 }]);
  // a Polar dispute without a usable id: nothing done, the line says so
  const bad = JSON.stringify({ ...JSON.parse(polarDispute("dispute.created", "ord_p1b", "needs_response")), data: { status: "needs_response", order_id: "ord_p1b" } });
  assert.deepEqual((await logsOf(() => polarSend(v, "msg_q5", bad))).logs.at(-1), "alarm: chargeback polar msg_q5 take no_id");
});

test("a deleted account's dispute: the record is kept while it is open and comes back when won; a late take then does nothing", async () => {
  const v = await world();
  buy(v, OTHER, 100, "ord_n1");
  assert.equal((await v.call("POST", "/api/account/delete", { body: {}, user: OTHER })).status, 200);
  const k = kept(v, "purchase")[0];
  const until = `claimable until ${iso(Date.parse(`${TODAY}T00:00:00Z`) + 100 * DAY).slice(0, 10)}`;
  assert.deepEqual([k.note, k.amount_minor], [until, 900]);
  await dispute(v, "msg_n1", "ord_n1", "needs_response");
  assert.deepEqual([k.note, k.amount_minor], [`void dispute; was ${until}; amount 900`, 0]);
  assert.equal(v.supa._claimRefund({ p_order: "ord_n1" }).claimed, 0);
  assert.deepEqual(kept(v, "dispute").map((d) => [d.provider_ref, d.note]), [["ord_n1:dispute:dsp_ord_n1", "dispute open"]]);
  const b = await logsOf(() => dispute(v, "msg_n2", "ord_n1", "won"));
  assert.deepEqual([b.logs.at(-1), k.note, k.amount_minor], ["alarm: chargeback polar msg_n2 back back deleted", until, 900]);
  assert.deepEqual(kept(v, "dispute").map((d) => d.note), [`dispute won ${TODAY}`]);
  // the take delivered again late: nothing
  const l = await logsOf(() => dispute(v, "msg_n3", "ord_n1", "needs_response"));
  assert.deepEqual([l.logs.at(-1), k.note], ["alarm: chargeback polar msg_n3 take late deleted", until]);
  assert.equal(v.supa._claimRefund({ p_order: "ord_n1" }).claimed, 1);
  // deleted while a dispute is open: the record says what it would be; won after the deletion: back as it would be
  const u = await world();
  buy(u, OTHER, 100, "ord_n2");
  spend(u, OTHER, 10);
  await dispute(u, "msg_n4", "ord_n2", "needs_response");
  assert.equal((await u.call("POST", "/api/account/delete", { body: {}, user: OTHER })).status, 200);
  const j = kept(u, "purchase")[0];
  assert.deepEqual([j.note, j.amount_minor, j.unused], [`void dispute; was ${until}; amount 810`, 0, 90]);
  assert.deepEqual(kept(u, "dispute").map((d) => [d.provider_ref, d.note]), [["ord_n2:dispute:dsp_ord_n2", "dispute open"]]);
  await dispute(u, "msg_n5", "ord_n2", "won");
  assert.deepEqual([j.note, j.amount_minor], [until, 810]);
  // lost instead: the record stays void (with what it was, for the operator)
  const x = await world();
  buy(x, OTHER, 100, "ord_n3");
  await polarSend(x, "msg_n1", polarDispute("dispute.created", "ord_n3", "needs_response"));
  assert.equal((await x.call("POST", "/api/account/delete", { body: {}, user: OTHER })).status, 200);
  assert.deepEqual((await logsOf(() => polarSend(x, "msg_n2", polarDispute("dispute.updated", "ord_n3", "lost")))).logs,
    ["alarm: chargeback polar msg_n2 end ended deleted"]);
  assert.deepEqual([kept(x, "purchase")[0].note, kept(x, "dispute")[0].note], [`void dispute; was ${until}; amount 900`, `dispute lost ${TODAY}`]);
});

test("Polar, tax: the listed refund typed as is (tax included) pays the tax twice; not counted as used credits, above it counted", async () => {
  // 3.29 USD with 19 % VAT (net 2.76), 900 credits; the buyer asks the refund of the unused part on the page; the
  // operator types the listed amount (capped at the net) at Polar, which refunds before tax and adds the tax itself
  const refunded = (order, amount, status = "partially_refunded") => JSON.stringify({ type: "order.refunded",
    timestamp: "2026-11-24T03:00:00Z", data: { id: order, status, refunded_amount: amount, refunded_tax_amount: Math.round(amount * 0.19),
      net_amount: 276, tax_amount: 53, total_amount: 329, currency: "usd" } });
  for (const [label, days, used, owed] of [["within 14 days", 5, 100, 292], ["after 14 days (90 %)", 30, 100, 263], ["nothing used", 5, 0, 329]]) {
    const w = await world();
    buy(w, USER, 900, "ord_tax", { price: 329, daysAgo: days, country: "DE" });
    if (used) spend(w, USER, used);
    assert.equal((await w.call("POST", "/api/account/refund", { body: { orders: ["ord_tax"] } })).status, 200, label);
    const line = w.supa.tables.credits_ledger.find((x) => x.reason.startsWith("refund_owed:"));
    assert.equal(line.amount_minor, owed, label);
    const out = await logsOf(() => polarSend(w, `msg_tax_${days}_${used}`, refunded("ord_tax", Math.min(owed, 276))));
    assert.equal(out.out.status, 202, label);
    assert.deepEqual(w.supa.tables.used_refunds, [], label);
    assert.deepEqual(out.logs, used ? ["alarm: refund exceeds unused credits polar msg_tax_" + days + "_" + used + " tax"] : [], label);
  }
  // more than the listed line's tax part: counted (the reseller refunded used credits too)
  const v = await world();
  buy(v, USER, 900, "ord_tax2", { price: 329, daysAgo: 30, country: "DE" });
  spend(v, USER, 500);
  await v.call("POST", "/api/account/refund", { body: { orders: ["ord_tax2"] } });
  const owed2 = v.supa.tables.credits_ledger.find((x) => x.reason.startsWith("refund_owed:")).amount_minor;
  assert.equal(owed2, 131);
  const out2 = await logsOf(() => polarSend(v, "msg_tax_full", refunded("ord_tax2", 276, "refunded")));
  assert.deepEqual(out2.logs, ["alarm: refund exceeds unused credits polar msg_tax_full"]);
  assert.deepEqual(v.supa.tables.used_refunds.map((u) => [u.lot, u.credits]), [["polar:ord_tax2", 500]]);
});

test("a refund after a chargeback: no credits to take, the alarm line, not counted as a refund of used credits", async () => {
  const w = await world();
  buy(w, USER, 100, "ord_cr");
  spend(w, USER, 40);
  await dispute(w, "msg_c1", "ord_cr", "needs_response");
  const r = await logsOf(() => refundAll(w, "msg_c2", "ord_cr"));
  assert.deepEqual(r.logs, ["alarm: refund of a charged-back or lapsed order polar msg_c2"]);
  assert.deepEqual(w.supa.tables.used_refunds, []);
  // after a dispute decided for us the purchase is open again: a full refund then takes its unused credits and counts
  // the used ones
  const v = await world();
  buy(v, USER, 100, "ord_back");
  spend(v, USER, 30);
  await dispute(v, "msg_b1", "ord_back", "needs_response");
  await dispute(v, "msg_b2", "ord_back", "won");
  const f = await logsOf(() => refundAll(v, "msg_b3", "ord_back"));
  assert.deepEqual(f.logs, ["alarm: refund exceeds unused credits polar msg_b3"]);
  assert.equal(v.supa.balance(USER), 0);
  assert.deepEqual(v.supa.tables.used_refunds.map((u) => [u.lot, u.credits, u.amount_minor, u.currency]), [["polar:ord_back", 30, 300, "USD"]]);
});

test("two refunds of used credits within 12 months: 12 months without buying, free credits or new projects; viewing, deleting and a refund of the rest stay open", async () => {
  const w = await world({ FREE_PAGES_PER_MONTH: "10" });
  buy(w, USER, 100, "ord_u1", { daysAgo: 40 });
  buy(w, USER, 100, "ord_u2", { daysAgo: 30 });
  buy(w, USER, 100, "ord_u3", { daysAgo: 20 });
  spend(w, USER, 150);   // ord_u1 all used, ord_u2 half
  const a = await logsOf(() => refundAll(w, "msg_u1", "ord_u1"));
  assert.deepEqual(a.logs, ["alarm: refund exceeds unused credits polar msg_u1"]);
  assert.equal(await payBlock(w), null);
  // delivered again: counted once
  await refundAll(w, "msg_u1", "ord_u1");
  assert.equal(w.supa.tables.used_refunds.length, 1);
  const b = await logsOf(() => refundAll(w, "msg_u2", "ord_u2"));
  assert.deepEqual(b.logs, ["alarm: refund of used credits: account blocked polar msg_u2", "alarm: refund exceeds unused credits polar msg_u2"]);
  assert.deepEqual(w.supa.tables.used_refunds.map((u) => [u.lot, u.credits, u.amount_minor]), [["polar:ord_u1", 100, 1000], ["polar:ord_u2", 50, 500]]);
  const until = w.supa.tables.profiles.find((p) => p.id === USER).refund_block_until;
  assert.equal(until.slice(0, 10), "2027-11-24");
  assert.deepEqual(await payBlock(w), { why: "refunds", until });
  const s = await buyStep(w);
  assert.deepEqual([s.status, s.data.code, s.data.why, s.data.until], [403, "purchase_blocked", "refunds", until]);
  assert.equal(w.supa._allowance(USER, 10), 0);
  // no new project (the hold is refused before anything is held)
  await assert.rejects(startedProject(w), /start: 403 .*"code":"refund_block".*"until":"2027-11-24/);
  assert.equal(w.supa.tables.jobs.filter((j) => j.user_id === USER && j.status === "held").length, 0);
  // the paid credits left: refundable as before
  const r = await w.call("POST", "/api/account/refund", { body: { orders: ["ord_u3"] } });
  assert.deepEqual([r.status, r.data.credits_taken], [200, 100]);
  assert.equal((await w.call("POST", "/api/account/delete?dry=1", { body: {} })).status, 200);
  // the other account is not touched
  assert.equal(await payBlock(w, OTHER), null);
  // 12 months later the block is over
  w.now = Date.parse("2027-11-25T00:00:00Z");
  assert.equal(await payBlock(w), null);
  assert.equal(w.supa._allowance(USER, 10), 10);
});

test("the block follows the mailbox: a deleted account's used-credit refunds count for a new account with the same mailbox", async () => {
  // (the twin; schema_pg.sql runs the same in Postgres)
  const v = await makeWorld();
  const s = v.supa;
  const decide = (user, hash) => s._freeDecide({ p_user: user, p_mail_hash: hash, p_disposable: false, p_ip_hash: null, p_ip_cap: 0, p_ip_days: 7 });
  const used = (user, lot) => s._recordUsedRefund({ p_user: user, p_lot: lot, p_credits: 5, p_amount: 50, p_currency: "USD" });
  v.now -= 100 * DAY;   // the first refund of used credits, 100 days ago
  s._profileFor(USER);
  decide(USER, HASH);
  assert.deepEqual([used(USER, "polar:a").count, s.tables.profiles.find((p) => p.id === USER).refund_block_until ?? null], [1, null]);
  // the account is deleted; a new one signs up with the same mailbox and asks a refund of used credits too
  v.now += 100 * DAY;
  s.tables.profiles = s.tables.profiles.filter((p) => p.id !== USER);
  s._profileFor(OTHER);
  decide(OTHER, HASH);
  const r = used(OTHER, "polar:b");
  assert.deepEqual([r.recorded, r.count, r.block_until.slice(0, 10)], [true, 2, "2027-11-24"]);
  assert.equal(s._allowance(OTHER, 10), 0);
  // the same lot again: not counted twice
  assert.deepEqual([used(OTHER, "polar:b").recorded, s.tables.used_refunds.length], [false, 2]);
  // a third account of that mailbox gets the block at its first free decision
  const THIRD = "33333333-2222-3333-4444-555555555555";
  s._profileFor(THIRD);
  decide(THIRD, HASH);
  assert.equal(s.tables.profiles.find((p) => p.id === THIRD).refund_block_until, r.block_until);
  // another mailbox: nothing
  const FOURTH = "44444444-2222-3333-4444-555555555555";
  s._profileFor(FOURTH);
  decide(FOURTH, "b".repeat(64));
  assert.equal(s.tables.profiles.find((p) => p.id === FOURTH).refund_block_until ?? null, null);
  // the purge: a row over 12 months old goes once no block of its own runs; the blocking row stays to its end
  v.now = Date.parse("2027-08-20T10:00:00Z");
  assert.equal(s._purgeRetained().used_refunds, 1);
  assert.deepEqual(s.tables.used_refunds.map((u) => u.lot), ["polar:b"]);
  v.now = Date.parse("2027-11-25T10:00:00Z");
  assert.equal(s._purgeRetained().used_refunds, 1);
  assert.deepEqual(s.tables.used_refunds, []);
});

test("the 120 days, the Korean claim to expiry, the Japan switch by billing country", async () => {
  const w = await world({ JP_REFUND_RESTRICTED: "1" });
  buy(w, USER, 100, "ord_119", { daysAgo: 119, country: "US" });
  buy(w, USER, 100, "ord_121", { daysAgo: 121, country: "US" });
  buy(w, USER, 100, "ord_kr", { daysAgo: 1000, country: "KR" });
  buy(w, USER, 100, "ord_jp_usd", { daysAgo: 10, country: "JP" });     // bought in Japan, paid in USD: the switch holds it
  buy(w, USER, 100, "ord_us_jpy", { daysAgo: 10, currency: "JPY", price: 1500, country: "US" });   // yen from abroad: refundable
  buy(w, USER, 100, "ord_jpy", { daysAgo: 10, currency: "JPY", price: 1500 });   // no country, yen: bought in Japan
  const d = (await w.call("POST", "/api/account/delete?dry=1", { body: {} })).data;
  assert.deepEqual(Object.fromEntries(d.lots.map((l) => [l.order, [l.code, l.percent]])), { ord_kr: ["fee", 90], ord_121: ["past_12_months", 0],
    ord_119: ["fee", 90], ord_jp_usd: ["jp_restricted", 0], ord_us_jpy: ["full_within_14_days", 100], ord_jpy: ["jp_restricted", 0] });
  assert.equal((await w.call("POST", "/api/account/delete", { body: {} })).status, 200);
  const p = Object.fromEntries(kept(w, "purchase").map((x) => [x.provider_ref, [x.note, x.delete_after]]));
  const day = (n) => iso(Date.parse(`${TODAY}T00:00:00Z`) - n * DAY).slice(0, 10);
  const add5 = (d0) => `${Number(d0.slice(0, 4)) + 5}${d0.slice(4)}`;
  assert.deepEqual(p.ord_kr, [`claimable until ${add5(day(1000))}`, add5(day(1000))]);
  assert.deepEqual(p.ord_119, [`claimable until ${iso(Date.parse(`${day(119)}T00:00:00Z`) + 120 * DAY).slice(0, 10)}`, add5(day(119))]);
  assert.deepEqual(p.ord_121, ["forfeited", add5(day(121))]);
  assert.deepEqual([p.ord_jp_usd[0], p.ord_jpy[0]], ["jp_restricted", "jp_restricted"]);
  // the Japan watch: the part bought in Japan
  const { out } = await logsOf(() => dailyJob(w.env, { fetch: w.fetch }));
  assert.ok(out.watch.jp && typeof out.watch.jp === "object");
});

test("the operator's refunds: service_failure only on the job records' evidence; closure_breach 90 % (100 % within 14 days)", async () => {
  const w = await world();
  buy(w, USER, 100, "ord_sf", { daysAgo: 200 });
  assert.deepEqual(w.supa._operatorRefund("ord_sf", "not_as_promised"), { ok: false, reason: "why" });
  assert.deepEqual(w.supa._operatorRefund("ord_sf", "service_failure"), { ok: false, reason: "not_met" });
  // a project failed on our side twice, the second in a later run 72 hours or more after the first
  const s = w.supa;
  const since = iso(w.now - 30 * DAY);
  s.holdNamed({ p_user: USER, p_job: "j1", p_credits: 5, p_free_per_month: 0, p_since: since, p_engine: "a" });
  s._settleCredits({ p_user: USER, p_job: "j1", p_used: 5, p_pages: 1, p_boxes: 1 });
  s.holdNamed({ p_user: USER, p_job: "j1", p_credits: 2, p_free_per_month: 0, p_since: since, p_engine: "a" });
  s._settleCredits({ p_user: USER, p_job: "j1", p_used: 3, p_back: true });
  w.now += 71 * 3600000;
  s.holdNamed({ p_user: USER, p_job: "j1", p_credits: 2, p_free_per_month: 0, p_since: since, p_engine: "a" });
  s._settleCredits({ p_user: USER, p_job: "j1", p_used: 2, p_back: true });
  assert.equal(s.tables.jobs[0].ours_fail2_at ?? null, null, "within 72 hours: not yet");
  w.now += 2 * 3600000;
  s.holdNamed({ p_user: USER, p_job: "j1", p_credits: 2, p_free_per_month: 0, p_since: since, p_engine: "a" });
  s._settleCredits({ p_user: USER, p_job: "j1", p_used: 1, p_back: true });
  assert.ok(s.tables.jobs[0].ours_fail2_at);
  const unused = w.supa._paidLots(USER, 0)[0].lot_unused;
  const r = s._operatorRefund("ord_sf", "service_failure");
  assert.deepEqual([r.ok, r.amount_minor], [true, unused * 10]);   // 100 % of the unused part, at any age
  // a run in between that did not fail on our side starts the count again
  const v = await world();
  const t = v.supa;
  buy(v, USER, 100, "ord_v0");
  t.holdNamed({ p_user: USER, p_job: "j2", p_credits: 5, p_free_per_month: 0, p_since: since, p_engine: "a" });
  t._settleCredits({ p_user: USER, p_job: "j2", p_used: 5, p_pages: 1, p_boxes: 1 });
  t.holdNamed({ p_user: USER, p_job: "j2", p_credits: 2, p_free_per_month: 0, p_since: since, p_engine: "a" });
  t._settleCredits({ p_user: USER, p_job: "j2", p_used: 3, p_back: true });
  v.now += 80 * 3600000;
  t.holdNamed({ p_user: USER, p_job: "j2", p_credits: 2, p_free_per_month: 0, p_since: since, p_engine: "a" });
  t._settleCredits({ p_user: USER, p_job: "j2", p_used: 5 });
  assert.deepEqual([t.tables.jobs[0].ours_fail_at, t.tables.jobs[0].ours_fail2_at ?? null], [null, null]);
  // an outage day: met for every purchase (deleted ones too)
  buy(v, OTHER, 100, "ord_out", { daysAgo: 10 });
  assert.deepEqual(t._operatorRefund("ord_out", "service_failure"), { ok: false, reason: "not_met" });
  t.tables.service_outages.push({ day: TODAY, how: "hand" });
  assert.equal(t._operatorRefund("ord_out", "service_failure").ok, true);
  // closure for a breach: 90 % at any age, 100 % within 14 days; a deleted account's purchase alike
  const b = await world();
  buy(b, USER, 100, "ord_old", { daysAgo: 300 });
  buy(b, USER, 100, "ord_new", { daysAgo: 5 });
  assert.equal(b.supa._operatorRefund("ord_old", "closure_breach").amount_minor, 900);
  assert.equal(b.supa._operatorRefund("ord_new", "closure_breach").amount_minor, 1000);
  buy(b, OTHER, 100, "ord_gone_b", { daysAgo: 100 });
  assert.equal((await b.call("POST", "/api/account/delete", { body: {}, user: OTHER })).status, 200);
  const k = b.supa._operatorRefund("ord_gone_b", "closure_breach");
  assert.deepEqual([k.kept_in, k.amount_minor, kept(b, "purchase").find((x) => x.provider_ref === "ord_gone_b").note], ["deleted", 900, `owed ${TODAY} breach`]);
});

test("service_failure: a run stopped before any page is no run that worked; (a) and (b) count only after the purchase", async () => {
  const w = await world();
  const s = w.supa;
  const since = iso(w.now - 30 * DAY);
  buy(w, USER, 100, "ord_p3", { daysAgo: 10 });
  const hold = (n) => s.holdNamed({ p_user: USER, p_job: "j3", p_credits: n, p_free_per_month: 0, p_since: since, p_engine: "a" });
  hold(5);
  s._settleCredits({ p_user: USER, p_job: "j3", p_used: 5, p_pages: 1, p_boxes: 1 });
  const okAt = s.tables.jobs[0].ok_at;
  hold(2);
  s._settleCredits({ p_user: USER, p_job: "j3", p_used: 3, p_back: true });
  const first = s.tables.jobs[0].ours_fail_at;
  // the user stops the next run before any page (nothing used): the failure stays, ok_at stays
  w.now += 50 * 3600000;
  hold(2);
  s._settleCredits({ p_user: USER, p_job: "j3", p_used: 3 });
  assert.deepEqual([s.tables.jobs[0].ours_fail_at, s.tables.jobs[0].ok_at], [first, okAt]);
  // failed on our side again, 100 hours after the first: met
  w.now += 50 * 3600000;
  hold(2);
  s._settleCredits({ p_user: USER, p_job: "j3", p_used: 2, p_back: true });
  assert.ok(s.tables.jobs[0].ours_fail2_at);
  assert.equal(s._operatorRefund("ord_p3", "service_failure").ok, true);
  // a failure and an outage both before the purchase: not met (the text: only after the purchase); the same after it: met
  const v = await world();
  const t = v.supa;
  buy(v, USER, 100, "ord_late", { daysAgo: 0 });
  t.tables.jobs.push({ user_id: USER, id: "j_old", status: "settled", unit: "credit", holds: 3, free_held: 0, paid_held: 0,
    free_used: 0, paid_used: 0, ours_fail_at: iso(v.now - 403 * DAY), ours_fail2_at: iso(v.now - 400 * DAY), created_at: iso(v.now - 410 * DAY) });
  assert.deepEqual(t._operatorRefund("ord_late", "service_failure"), { ok: false, reason: "not_met" });
  t.tables.jobs[t.tables.jobs.length - 1].ours_fail2_at = iso(v.now + 3600000);
  assert.equal(t._operatorRefund("ord_late", "service_failure").ok, true);
  const x = await world();
  buy(x, USER, 100, "ord_out2", { daysAgo: 0 });
  x.supa.tables.service_outages.push({ day: "2026-01-05", how: "hand" });
  assert.deepEqual(x.supa._operatorRefund("ord_out2", "service_failure"), { ok: false, reason: "not_met" });
  x.supa.tables.service_outages.push({ day: TODAY, how: "auto" });
  assert.equal(x.supa._operatorRefund("ord_out2", "service_failure").ok, true);
  // a deleted account: its kept "failed on our side twice <day>" counts only on or after the purchase day
  const g = await world();
  buy(g, USER, 100, "ord_gone_sf", { daysAgo: 30 });
  g.supa.tables.jobs.push({ user_id: USER, id: "j_gone", status: "settled", unit: "credit", holds: 3, free_held: 0, paid_held: 0,
    free_used: 0, paid_used: 0, ours_fail_at: iso(g.now - 43 * DAY), ours_fail2_at: iso(g.now - 40 * DAY), created_at: iso(g.now - 50 * DAY) });
  assert.equal((await g.call("POST", "/api/account/delete", { body: {}, user: USER })).status, 200);
  assert.deepEqual(g.supa._operatorRefund("ord_gone_sf", "service_failure"), { ok: false, reason: "not_met" });
  kept(g, "usage").find((u) => /^failed on our side twice/.test(u.note || "")).note = `failed on our side twice ${TODAY}`;
  assert.equal(g.supa._operatorRefund("ord_gone_sf", "service_failure").kept_in, "deleted");
});

test("service_failure (a): a page completed by any job of the user between the two failures starts the count again", async () => {
  const w = await world();
  const s = w.supa;
  const since = iso(w.now - 30 * DAY);
  buy(w, USER, 100, "ord_any", { daysAgo: 10 });
  buy(w, OTHER, 100, "ord_other", { daysAgo: 10 });
  const hold = (u, j, n) => s.holdNamed({ p_user: u, p_job: j, p_credits: n, p_free_per_month: 0, p_since: since, p_engine: "a" });
  const row = (u, j) => s.tables.jobs.find((x) => x.user_id === u && x.id === j);
  hold(USER, "ja", 2);
  s._settleCredits({ p_user: USER, p_job: "ja", p_used: 2, p_back: true });
  const first = row(USER, "ja").ours_fail_at;
  assert.ok(first);
  // another user's page in between changes nothing
  w.now += 10 * 3600000;
  hold(OTHER, "jo", 2);
  s._settleCredits({ p_user: OTHER, p_job: "jo", p_used: 2, p_pages: 1, p_boxes: 1 });
  // another project of the same user completes a page in between
  w.now += 10 * 3600000;
  hold(USER, "jb", 2);
  s._settleCredits({ p_user: USER, p_job: "jb", p_used: 2, p_pages: 1, p_boxes: 1 });
  assert.ok(row(USER, "jb").ok_at);
  // the rerun of the first project 80 hours later fails on our side again: no second failure, the count starts here
  w.now += 60 * 3600000;
  hold(USER, "ja", 2);
  s._settleCredits({ p_user: USER, p_job: "ja", p_used: 2, p_back: true });
  assert.equal(row(USER, "ja").ours_fail2_at ?? null, null);
  assert.notEqual(row(USER, "ja").ours_fail_at, first);
  assert.deepEqual(s._operatorRefund("ord_any", "service_failure"), { ok: false, reason: "not_met" });
  // 72 hours after that, with nothing completed in between: the second failure, met
  w.now += 73 * 3600000;
  hold(USER, "ja", 2);
  s._settleCredits({ p_user: USER, p_job: "ja", p_used: 2, p_back: true });
  assert.ok(row(USER, "ja").ours_fail2_at);
  assert.equal(s._operatorRefund("ord_any", "service_failure").ok, true);
  // the other user's failure count was not touched by this user's pages, and theirs did not reset this one
  assert.equal(row(OTHER, "jo").ours_fail_at ?? null, null);
});

test("the daily refund watch: counts and sums only; an outage day after 7 days each with tasks sent and none done", async () => {
  const w = await world();
  buy(w, USER, 100, "ord_w1");
  spend(w, USER, 70);
  await logsOf(() => refundAll(w, "msg_w1", "ord_w1"));
  const { out, logs } = await logsOf(() => dailyJob(w.env, { fetch: w.fetch }));
  assert.deepEqual(out.refunds, { used_refunds: 1, used_value: { USD: 700 }, used_12m: 1, blocked: 0, parts: 0, disputes: 0, sent: 1, done: 0, outage: false });
  assert.ok(logs.includes("refund watch used 1 USD 700 used_12m 1 blocked 0 parts 0 disputes 0 sent 1 done 0"), logs.join("\n"));
  for (let i = 1; i <= 6; i++) w.supa.tables.service_days.push({ day: iso(w.now - i * DAY).slice(0, 10), sent: 2, done: 0 });
  const o = await logsOf(() => dailyJob(w.env, { fetch: w.fetch }));
  assert.equal(o.out.refunds.outage, true);
  assert.ok(o.logs.includes("alarm: refund watch outage: tasks sent and no project done for 7 days"), o.logs.join("\n"));
  assert.deepEqual(w.supa.tables.service_outages.map((x) => [x.day, x.how]), [[TODAY, "auto"]]);
});

test("a database older than the refund rules: buying and the account as before, chargebacks the operator's line only, no watch", async () => {
  const w = await world();
  w.supa.noRefundRules = true;
  buy(w, USER, 100, "ord_old_db");
  const a = await w.call("GET", "/api/account");
  assert.deepEqual([a.status, a.data.pay_block], [200, undefined]);
  const s = await logsOf(() => buyStep(w));
  assert.equal(s.out.status, 200);
  // the older database answers 42703 / PGRST202 (logged as such); one alarm per missing function
  assert.deepEqual(s.logs, ["supabase GET profiles 400 42703", "supabase POST rpc/pay_block 404 PGRST202", "alarm: pay_block missing: run schema.sql"]);
  const c = await logsOf(() => dispute(w, "msg_o1", "ord_old_db", "needs_response"));
  assert.deepEqual(c.logs.filter((l) => !l.startsWith("supabase ")), ["payment event polar dispute.created: operator check",
    "alarm: dispute_take missing: run schema.sql"]);
  assert.equal(w.supa.balance(USER), 100);
  const { out, logs } = await logsOf(() => dailyJob(w.env, { fetch: w.fetch }));
  assert.equal(out.refunds, null);
  assert.ok(!logs.some((l) => l.startsWith("refund watch")));
  assert.ok(logs.some((l) => /^paid value USD \d+ unpriced 0 jpy_limit/.test(l)), logs.join("\n"));
});
