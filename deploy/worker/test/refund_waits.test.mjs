// SPDX-License-Identifier: AGPL-3.0-only
// A refund made at the reseller that cannot be taken at once (src/pay_refund.js): delivered before its purchase (503,
// unrecorded, taken on a later delivery), only within an hour of the event (later, or with no usable event time: 2xx,
// unrecorded, its own alarm; a redelivery once the purchase is in takes it); an account whose finished project nobody read yet (settled first, taken at
// once); a project still at work (503 and an alarm line on every delivery); an owed refund paid only in part (its own
// alarm); parts that reach the refund line's amount together, also at the same moment; a part recorded before a take
// that had to wait. Made-up ids, amounts and keys (no network).
import "../testlib/webcrypto.mjs";
import { test } from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { makeWorld, payRefFor, startedProject, runLastTask, USER } from "../testlib/world.mjs";
import { eventTime, stillWaits, UNKNOWN_ORDER_WAIT_MS } from "../src/pay_refund.js";

const DAY = 86400000;
const POLAR_KEY = Buffer.from("dGVzdHNlY3JldA==", "base64");   // the test world's Polar secret after "whsec_"
let seq = 8000;
const iso = (ms) => new Date(ms).toISOString();
function row(w, user, delta, reason, ref, extra = {}) {
  w.supa.tables.credits_ledger.push({ id: ++seq, user_id: user, delta, reason, job_id: null, ref, created_at: iso(w.now), ...extra });
}
/** A purchase (lot) as the purchase webhook writes it, `daysAgo` days before the world's now. */
const buy = (w, user, credits, order, { price = 1000, daysAgo = 20 } = {}) => row(w, user, credits, "purchase:polar",
  `polar:${order}`, { amount_minor: price, currency: "USD", created_at: iso(w.now - daysAgo * DAY) });
const lots = (w, user = USER) => w.supa._paidLots(user, 0).map((l) => [l.lot_order, l.lot_unused, l.lot_state]);
const refundsOf = (w, order) => w.supa.tables.credits_ledger.filter((r) => String(r.ref).startsWith(`refund:polar:${order}:`))
  .map((r) => [r.ref.slice(r.ref.lastIndexOf(":") + 1), r.lot ?? null, r.amount_minor ?? null]);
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
const polarOrder = (type, order, { refunded = 0, refundedTax = 0, status = "paid", ref = "", at = "2026-11-24T03:00:00Z" } = {}) => JSON.stringify({ type,
  timestamp: at, data: { id: order, status, paid: true, product_id: "pro_polar_100", customer_id: "c1",
    customer: { id: "c1", email: "someone@example.test", external_id: null }, metadata: { reference_id: ref }, subtotal_amount: 1000,
    discount_amount: 0, net_amount: 1000, tax_amount: 100, total_amount: 1100, refunded_amount: refunded,
    refunded_tax_amount: refundedTax, currency: "usd", items: [{ product_price_id: "pp_1", amount: 1000 }] } });
const polarSend = (w, msgId, raw) => {
  const ts = Math.floor(w.now / 1000);
  const sig = createHmac("sha256", POLAR_KEY).update(`${msgId}.${ts}.${raw}`).digest("base64");
  return post(w, "/webhooks/polar", raw, { "webhook-id": msgId, "webhook-timestamp": String(ts), "webhook-signature": `v1,${sig}` });
};
/** order.refunded of an order bought here (buy: 1000): `soFar` = everything refunded of it until now (all of it = "refunded") */
const refundedEvent = (order, soFar, at) => polarOrder("order.refunded", order, { refunded: soFar,
  status: soFar === 1000 ? "refunded" : "partially_refunded", ...(at === undefined ? {} : { at }) });
const refunded = (w, msgId, order, soFar, at) => polarSend(w, msgId, refundedEvent(order, soFar, at));
const world = () => makeWorld({ env: { FREE_PAGES_PER_MONTH: "0" } });

test("a refund delivered before its purchase: 503 with the alarm line, unrecorded; the delivery after the purchase takes it", async () => {
  // order.refunded first, order.paid after (its first delivery failed, or the two crossed), order.refunded again
  const p = await world();
  const pr = polarOrder("order.refunded", "ord_late", { refunded: 1000, refundedTax: 100, status: "refunded" });
  const pe = await logsOf(() => polarSend(p, "msg_l1", pr));
  assert.deepEqual([pe.out.status, pe.out.data.code, pe.logs], [503, "refund_unknown_order", ["alarm: refund for unknown order polar msg_l1"]]);
  assert.deepEqual([p.supa.tables.credits_ledger.length, events(p)], [0, []]);
  const pp = await polarSend(p, "msg_l0", polarOrder("order.paid", "ord_late", { ref: payRefFor(p, USER, "polar") }));
  assert.deepEqual(pp.data, { ok: true, added: true });
  assert.equal(p.supa.balance(USER), 100);
  const pa = await logsOf(() => polarSend(p, "msg_l1", pr));
  assert.deepEqual([pa.out.status, pa.logs], [202, []]);
  assert.equal(p.supa.balance(USER), 0);
  assert.deepEqual(lots(p), [["ord_late", 0, "refunded"]]);
  assert.deepEqual(p.supa._refundsOwed(), []);
  assert.deepEqual(events(p), ["msg_l0", "msg_l1"]);
});

test("a refund without any order number: the alarm line, recorded (it can never match a purchase)", async () => {
  const w = await world();
  const { out, logs } = await logsOf(() => refunded(w, "msg_z1", "", 1000));
  assert.deepEqual([out.status, logs], [202, ["alarm: refund for unknown order polar msg_z1"]]);
  assert.deepEqual(events(w), ["msg_z1"]);
});

test("a finished project nobody read yet: the refund settles it first and takes what it left (no 503)", async () => {
  const w = await world();
  buy(w, USER, 100, "ord_fin");
  await startedProject(w);
  await runLastTask(w);   // done, 2 pages lettered: never read, so its hold is still open
  assert.equal(w.supa.tables.jobs[0].status, "held");
  const { out, logs } = await logsOf(() => refunded(w, "msg_f1", "ord_fin", 1000));
  assert.equal(out.status, 202, JSON.stringify(out.data));
  assert.deepEqual(logs, ["alarm: refund exceeds unused credits polar msg_f1"]);   // 2 of the 100 were used
  assert.equal(w.supa.tables.jobs[0].status, "settled");
  assert.equal(w.supa.balance(USER), 0);
  assert.deepEqual(lots(w), [["ord_fin", 0, "refunded"]]);
  assert.deepEqual(events(w), ["msg_f1"]);
});

test("a project still at work: 503 and 'refund waits for a running project' on every delivery; after it ends, taken", async () => {
  const w = await world();
  buy(w, USER, 100, "ord_run");
  await startedProject(w);   // the task is sent, the pipeline has not finished
  const refund = refundedEvent("ord_run", 1000);
  for (let i = 0; i < 2; i++) {
    const { out, logs } = await logsOf(() => polarSend(w, "msg_w1", refund));
    assert.deepEqual([out.status, out.data.code, logs], [503, "refund_busy", ["alarm: refund waits for a running project polar msg_w1"]]);
  }
  assert.deepEqual([events(w), refundsOf(w, "ord_run")], [[], []]);
  await runLastTask(w);   // it ends; nobody reads it: the next delivery settles it and takes the rest
  const done = await logsOf(() => polarSend(w, "msg_w1", refund));
  assert.deepEqual([done.out.status, done.logs], [202, ["alarm: refund exceeds unused credits polar msg_w1"]]);
  assert.equal(w.supa.balance(USER), 0);
  assert.deepEqual(events(w), ["msg_w1"]);
});

test("an owed refund paid only in part at the reseller: 'refund below the amount owed'; the rest paid: no line", async () => {
  const w = await world();
  buy(w, USER, 100, "ord_owed");
  const r = await w.call("POST", "/api/account/refund", { body: { orders: ["ord_owed"] } });
  assert.equal(r.status, 200);
  assert.deepEqual(w.supa._refundsOwed().map((o) => [o.order_ref, o.amount_minor, o.credits]), [["ord_owed", 900, 100]]);   // 20 days old: 90 %
  const part = await logsOf(() => refunded(w, "msg_o1", "ord_owed", 500));
  assert.deepEqual([part.out.status, part.logs], [202, ["alarm: refund below the amount owed polar msg_o1"]]);
  for (const secret of ["ord_owed", "500", "900", USER]) assert.equal(part.logs.join("\n").includes(secret), false);
  const rest = await logsOf(() => refunded(w, "msg_o2", "ord_owed", 900));
  assert.deepEqual([rest.out.status, rest.logs], [202, []]);
  // one minor unit of rounding: an owed 900 paid with 899 raises no line
  const v = await world();
  buy(v, USER, 100, "ord_owed2");
  await v.call("POST", "/api/account/refund", { body: { orders: ["ord_owed2"] } });
  const near = await logsOf(() => refunded(v, "msg_o3", "ord_owed2", 899));
  assert.deepEqual(near.logs, []);
});

test("two parts at the same moment, the later of them reaching the refund line's amount: taken once, the purchase closed", async () => {
  const w = await world();
  buy(w, USER, 100, "ord_pair");   // 20 days old: the refund line pays 90 % = 900
  // both deliveries read the refunds so far before either writes (they meet at that read)
  const handle = w.supa.handle.bind(w.supa);
  let meet = [];
  w.supa.handle = async (u, init) => {
    if (meet && String(u).includes("ref=like") && (!init || !init.method || init.method === "GET")) {
      await new Promise((go) => {
        meet.push(go);
        if (meet.length === 2) { const all = meet; meet = null; for (const g of all) g(); }
      });
    }
    return handle(u, init);
  };
  const { out, logs } = await logsOf(() => Promise.all([refunded(w, "msg_a1", "ord_pair", 600), refunded(w, "msg_a2", "ord_pair", 1000)]));
  assert.deepEqual(out.map((o) => o.status), [202, 202]);
  assert.equal(meet, null);   // both met at the read
  assert.ok(logs.length <= 1 && logs.every((l) => / partial$/.test(l)), logs.join(" | "));   // the earlier part's line at most
  assert.equal(w.supa.balance(USER), 0);
  assert.deepEqual(lots(w), [["ord_pair", 0, "refunded"]]);
  assert.deepEqual(w.supa._refundsOwed(), []);   // the take's refund_owed is paid by its own row
  // whichever came first: 1000 recorded in all, by the row that closes the purchase and at most the part's before it
  const rec = refundsOf(w, "ord_pair").sort((x, y) => Number(x[0]) - Number(y[0]));
  assert.deepEqual(rec.at(-1).slice(0, 2), ["1000", "polar:ord_pair"]);
  assert.ok(rec.length === 1 || (rec.length === 2 && rec[0][0] === "600"), JSON.stringify(rec));
  assert.equal(w.supa.tables.credits_ledger.filter((r) => r.reason === "refund:polar").reduce((t, r) => t + r.amount_minor, 0), 1000);
  const rows = w.supa.tables.credits_ledger.length;
  // either part again under another event: nothing more
  const again = await logsOf(() => refunded(w, "msg_a3", "ord_pair", 600));
  assert.deepEqual([again.out.status, again.logs], [202, []]);
  assert.equal(w.supa.tables.credits_ledger.length, rows);
});

test("a part recorded before a take that had to wait (503): the reseller's next delivery completes the take", async () => {
  const w = await world();
  buy(w, USER, 100, "ord_own");
  assert.deepEqual((await logsOf(() => refunded(w, "msg_m1", "ord_own", 600))).logs, ["alarm: refund not taken back polar msg_m1 partial"]);
  // the rest is refunded while a project of the account runs: nothing taken, nothing written, unrecorded
  await startedProject(w);
  const wait = await logsOf(() => refunded(w, "msg_m2", "ord_own", 1000));
  assert.deepEqual([wait.out.status, wait.logs], [503, ["alarm: refund waits for a running project polar msg_m2"]]);
  assert.deepEqual([refundsOf(w, "ord_own"), events(w)], [[["600", null, 600]], ["msg_m1"]]);
  await runLastTask(w);
  const { out, logs } = await logsOf(() => refunded(w, "msg_m2", "ord_own", 1000));
  assert.deepEqual([out.status, logs], [202, ["alarm: refund exceeds unused credits polar msg_m2"]]);   // (the project used 2)
  assert.equal(w.supa.balance(USER), 0);
  assert.deepEqual(lots(w), [["ord_own", 0, "refunded"]]);
  assert.deepEqual(w.supa._refundsOwed(), []);
  assert.deepEqual(refundsOf(w, "ord_own").at(-1), ["1000", "polar:ord_own", 400]);
  // the first part's event comes too: an older state, nothing more
  const other = await logsOf(() => refunded(w, "msg_m3", "ord_own", 600));
  assert.deepEqual([other.out.status, other.logs], [202, []]);
  // the user's history names the take by its order number
  const h = (await w.call("GET", "/api/account/history")).data;
  assert.ok(h.ledger.filter((l) => l.kind === "refund").every((l) => l.order === "ord_own"));
});

// ---------------------------------------------------------------- the wait for a purchase: an hour from the event
const owedRows = (w) => w.supa.tables.credits_ledger.filter((r) => String(r.reason).startsWith("refund_owed:")).length;

test("the event's time: RFC 3339 with a zone only; a refund waits less than an hour after it, never for a time ahead of the clock", () => {
  const T = Date.UTC(2026, 10, 24, 3, 0, 0);
  const H = 3600000;
  const M = 60000;
  assert.equal(UNKNOWN_ORDER_WAIT_MS, H);
  // Polar's timestamp, one with microseconds, an offset
  assert.deepEqual(["2026-11-24T03:00:00Z", "2026-11-24T03:00:00.390028Z", "2026-11-24T12:00:00+09:00", "2026-11-24T03:00:00.5+00:00"].map(eventTime),
    [T, T + 390, T, T + 500]);
  for (const v of [undefined, null, "", 1795489200, "1795489200", "2026-11-24", "2026-11-24T03:00:00", "2026-11-24 03:00:00Z",
    "2026-13-40T03:00:00Z", "2026-11-24T03:00:00z", " 2026-11-24T03:00:00Z", "2026-11-24T03:00:00Z\n", "soon", {}, ["2026-11-24T03:00:00Z"]])
    assert.equal(eventTime(v), null, JSON.stringify(v));
  // age = now - the event's time: waits below an hour; up to 5 minutes ahead of our clock is believed, more is not
  assert.deepEqual([0, H - 1, H, H + 1, -5 * M, -5 * M - 1, 30 * DAY].map((age) => stillWaits(T, T + age)),
    [true, true, false, false, true, false, false]);
  assert.deepEqual([stillWaits(null, T), stillWaits(undefined, T), stillWaits(T, NaN), stillWaits(T, undefined)], [false, false, false, false]);
});

test("still no purchase an hour after the refund: 2xx, unrecorded, 'no_purchase'; a redelivery once the purchase is in takes it once", async () => {
  // at 59:59 it still waits (503), at 60:00 it does not (202), and a redelivery after order.paid takes it
  const p = await world();
  const pr = polarOrder("order.refunded", "ord_gone", { refunded: 1000, refundedTax: 100, status: "refunded" });   // happened at the world's start
  p.advance(3599);
  const wait = await logsOf(() => polarSend(p, "msg_o1", pr));
  assert.deepEqual([wait.out.status, wait.out.data.code, wait.logs], [503, "refund_unknown_order", ["alarm: refund for unknown order polar msg_o1"]]);
  p.advance(1);
  const pold = await logsOf(() => polarSend(p, "msg_o1", pr));
  assert.deepEqual([pold.out.status, pold.out.data, pold.logs], [202, { ok: true, added: false }, ["alarm: refund not taken back polar msg_o1 no_purchase"]]);
  assert.deepEqual([p.supa.tables.credits_ledger.length, events(p)], [0, []]);
  // a day later the purchase lands (its own delivery replayed), then the operator replays the refund: taken, once
  p.advance(86400);
  await polarSend(p, "msg_o0", polarOrder("order.paid", "ord_gone", { ref: payRefFor(p, USER, "polar") }));
  assert.equal(p.supa.balance(USER), 100);
  const pre = await logsOf(() => polarSend(p, "msg_o1", pr));
  assert.deepEqual([pre.out.status, pre.logs, p.supa.balance(USER), owedRows(p)], [202, [], 0, 1]);
  assert.deepEqual(lots(p), [["ord_gone", 0, "refunded"]]);
  assert.deepEqual((await polarSend(p, "msg_o1", pr)).data, { ok: true, duplicate: true });
  assert.deepEqual([p.supa.balance(USER), owedRows(p)], [0, 1]);
  assert.deepEqual(events(p), ["msg_o0", "msg_o1"]);
  for (const l of pold.logs) for (const secret of ["ord_gone", "1000", USER]) assert.equal(l.includes(secret), false);
});

test("an event time that is missing, of another form or ahead of the clock counts as old (no wait); up to 5 minutes ahead it waits", async () => {
  const w = await world();
  const noTime = JSON.parse(refundedEvent("ord_none", 1000));
  delete noTime.timestamp;
  const cases = [
    ["msg_t1", JSON.stringify(noTime)],
    ["msg_t2", refundedEvent("ord_none", 1000, null)],
    ["msg_t3", refundedEvent("ord_none", 1000, "2026-11-24")],   // a date alone
    ["msg_t4", refundedEvent("ord_none", 1000, "2026-11-24T03:00:00")],   // no zone
    ["msg_t5", refundedEvent("ord_none", 1000, iso(w.now + DAY))],   // a day ahead
  ];
  for (const [id, raw] of cases) {
    const { out, logs } = await logsOf(() => polarSend(w, id, raw));
    assert.deepEqual([out.status, logs], [202, [`alarm: refund not taken back polar ${id} no_purchase`]], id);
  }
  assert.deepEqual([w.supa.tables.credits_ledger.length, events(w)], [0, []]);
  const ahead = await logsOf(() => refunded(w, "msg_t6", "ord_none", 1000, iso(w.now + 5 * 60000)));
  assert.deepEqual([ahead.out.status, ahead.logs], [503, ["alarm: refund for unknown order polar msg_t6"]]);
});

test("a refund before its purchase, replayed within the hour after the purchase lands: taken once, recorded once", async () => {
  const w = await world();
  const refund = polarOrder("order.refunded", "ord_hour", { refunded: 1000, refundedTax: 100, status: "refunded" });
  const first = await polarSend(w, "msg_h1", refund);
  assert.equal(first.status, 503);
  w.advance(3599);   // the last second of the wait
  const again = await polarSend(w, "msg_h1", refund);
  assert.deepEqual([again.status, again.data.code], [503, "refund_unknown_order"]);
  const paid = await polarSend(w, "msg_h0", polarOrder("order.paid", "ord_hour", { ref: payRefFor(w, USER, "polar") }));
  assert.deepEqual([paid.data, w.supa.balance(USER)], [{ ok: true, added: true }, 100]);
  const take = await logsOf(() => polarSend(w, "msg_h1", refund));
  assert.deepEqual([take.out.status, take.logs, w.supa.balance(USER), owedRows(w)], [202, [], 0, 1]);
  // later deliveries of the same event: duplicates, nothing taken twice
  for (const s of [60, 600]) {
    w.advance(s);
    assert.deepEqual((await polarSend(w, "msg_h1", refund)).data, { ok: true, duplicate: true });
  }
  assert.deepEqual([w.supa.balance(USER), owedRows(w), refundsOf(w, "ord_hour"), events(w)],
    [0, 1, [["1000", "polar:ord_hour", 1100]], ["msg_h0", "msg_h1"]]);
});
