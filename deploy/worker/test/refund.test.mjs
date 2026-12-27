// SPDX-License-Identifier: AGPL-3.0-only
// The refund line for paid credits (schema.sql "paid credits: lots, refunds, expiry"; the SQL's twin in
// testlib/fakes.mjs): free credits first, then the purchases oldest first; of the unused part 100 % within 14 days,
// 90 % (fee 10 %) to 12 months, rounded down, then nothing unless the purchase is Korean (country KR, or KRW without a
// country: 90 % to its 5 years); 100 % on the operator's path, nothing after a chargeback; deletion with and without a
// refund, the claim after deletion, the refund without deleting, the expiry after 5 years, the Japan switch, and the
// webhooks' prices.
import "../testlib/webcrypto.mjs";
import { test } from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import fs from "node:fs";
import { makeWorld, startedProject, payRefFor, USER, OTHER } from "../testlib/world.mjs";
import { FakeLimiter, addYears } from "../testlib/fakes.mjs";
import { dailyJob, purgeDaily } from "../src/index.js";
import { CLAIM_NOTE } from "../src/account.js";

const DAY = 86400000;
const TODAY = "2026-11-24";   // the world's clock (testlib/world.mjs)
let seq = 5000;
const iso = (ms) => new Date(ms).toISOString();
function row(w, user, delta, reason, ref, extra = {}) {
  w.supa.tables.credits_ledger.push({ id: ++seq, user_id: user, delta, reason, job_id: null, ref, created_at: iso(w.now), ...extra });
}
/** A purchase (lot) `daysAgo` days before the world's now. */
function buy(w, user, credits, order, { price = null, currency = null, daysAgo = 0, provider = "polar", country = null } = {}) {
  row(w, user, credits, `purchase:${provider}`, `${provider}:${order}`, { amount_minor: price, currency,
    created_at: iso(w.now - daysAgo * DAY), country });
}
const spend = (w, user, n) => row(w, user, -n, "hold", `hold:${user}:made-up:${++seq}`);
const grant = (w, user, n) => row(w, user, n, "grant", `grant:${++seq}`);
const lots = (w, user = USER) => w.supa._paidLots(user, 0).map((l) => [l.lot_order, l.lot_unused]);
const kept = (w, kind) => w.supa.tables["retention.records"].filter((r) => r.kind === kind);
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

test("spending order: free credits first, then the purchases oldest first; every lot's unused count", async () => {
  const w = await makeWorld({ env: { FREE_PAGES_PER_MONTH: "0" } });
  grant(w, USER, 5);
  buy(w, USER, 10, "ord_a", { daysAgo: 20 });
  buy(w, USER, 10, "ord_b", { daysAgo: 10 });
  assert.deepEqual(lots(w), [["ord_a", 10], ["ord_b", 10]]);
  spend(w, USER, 3);   // from the free credits
  assert.deepEqual(lots(w), [["ord_a", 10], ["ord_b", 10]]);
  spend(w, USER, 9);   // 2 free left, then 7 of the oldest purchase
  assert.deepEqual(lots(w), [["ord_a", 3], ["ord_b", 10]]);
  let a = (await w.call("GET", "/api/account")).data;
  assert.deepEqual([a.credits, a.paid_credits, a.free_credits, a.expiring], [13, 13, 0, []]);
  spend(w, USER, 5);   // the rest of ord_a, then ord_b
  assert.deepEqual(lots(w), [["ord_a", 0], ["ord_b", 8]]);
  row(w, USER, 4, "release", `release:${USER}:made-up:${++seq}`);   // a project gave 4 back: to the oldest lot that paid
  assert.deepEqual(lots(w), [["ord_a", 2], ["ord_b", 10]]);
  grant(w, USER, 6);   // a later grant is spent first as well: 6 more of the purchases count as unused
  assert.deepEqual(lots(w), [["ord_a", 8], ["ord_b", 10]]);
  a = (await w.call("GET", "/api/account")).data;
  assert.deepEqual([a.credits, a.paid_credits, a.free_credits], [18, 18, 0]);
  grant(w, USER, 5);   // more free credits than was ever spent: the purchases are whole again, 3 free left
  a = (await w.call("GET", "/api/account")).data;
  assert.deepEqual([a.credits, a.paid_credits, a.free_credits], [23, 20, 3]);
  // through the real hold of a project: the month's free pages first (none here), then credits: free, then the lots
  const ch = await startedProject(w);   // 2 pages held
  assert.ok(ch.id);
  assert.deepEqual(lots(w), [["ord_a", 10], ["ord_b", 10]]);   // 2 of the 3 free credits
  await startedProject(w);
  assert.deepEqual(lots(w), [["ord_a", 9], ["ord_b", 10]]);    // the last free credit, then 1 of the oldest purchase
});

test("refund amount: 90 % of the unused part rounded down to the minor unit; 100 % within 14 days, also when partly used", async () => {
  const w = await makeWorld({ env: { FREE_PAGES_PER_MONTH: "0" } });
  buy(w, USER, 100, "ord_usd", { price: 999, currency: "USD", daysAgo: 30 });       // 9.99 USD
  buy(w, USER, 1500, "ord_krw", { price: 9900, currency: "KRW", daysAgo: 14 });    // ₩9,900, exactly 14 days ago
  buy(w, USER, 100, "ord_new", { price: 500, currency: "EUR", daysAgo: 15 });      // 15 days: past the window
  spend(w, USER, 67);   // ord_usd: 33 left
  const d = (await w.call("POST", "/api/account/delete?dry=1", { body: {} })).data;
  const by = Object.fromEntries(d.lots.map((l) => [l.order, [l.unused, l.amount_minor, l.currency, l.percent, l.code]]));
  assert.deepEqual(by, {
    ord_usd: [33, 296, "USD", 90, "fee"],                        // 33 × 999 / 100 × 0.90 = 296.70… -> 296 (2.96 USD)
    ord_krw: [1500, 9900, "KRW", 100, "full_within_14_days"],    // wholly unused, 14 days: the price paid
    ord_new: [100, 450, "EUR", 90, "fee"],                       // wholly unused but 15 days: 90 %
  });
  assert.deepEqual(d.totals, [{ currency: "EUR", amount_minor: 450 }, { currency: "KRW", amount_minor: 9900 },
    { currency: "USD", amount_minor: 296 }]);
  assert.deepEqual([d.fee_percent, d.full_refund_days, d.refund_days, d.kr_refund_years, d.claim_years, d.payout_business_days],
    [10, 14, 120, 5, 5, 3]);
  // oldest first: ord_usd (30 days), ord_new (15 days), then ord_krw (14 days)
  spend(w, USER, 34);   // ord_usd done, 1 of ord_new
  let l = (await w.call("POST", "/api/account/delete?dry=1", { body: {} })).data.lots;
  assert.deepEqual(l.map((x) => [x.order, x.unused, x.amount_minor, x.percent]), [["ord_new", 99, 445, 90], ["ord_krw", 1500, 9900, 100]]);
  // one credit used of a purchase 14 days old: the unused part still comes back whole (before 12-10: 95 %)
  spend(w, USER, 100);
  l = (await w.call("POST", "/api/account/delete?dry=1", { body: {} })).data.lots;
  const k = l.find((x) => x.order === "ord_krw");
  assert.deepEqual([l.length, k.unused, k.amount_minor, k.percent, k.code], [1, 1499, 9893, 100, "full_within_14_days"]);   // 1499 × 6.6 = 9893.4
  assert.equal(k.expires, addYears(k.day, 5));
});

test("the operator's 100 % path (closure, service end): live and deleted accounts", async () => {
  const w = await makeWorld({ env: { FREE_PAGES_PER_MONTH: "0" } });
  buy(w, USER, 100, "ord_live", { price: 1000, currency: "USD", daysAgo: 40 });
  buy(w, OTHER, 100, "ord_gone", { price: 2000, currency: "USD", daysAgo: 40 });
  spend(w, USER, 10);
  spend(w, OTHER, 50);
  assert.deepEqual(w.supa._operatorRefund("ord_live", "because"), { ok: false, reason: "why" });
  assert.deepEqual(w.supa._operatorRefund("ord_live", "closure"), { ok: true, kept_in: "account", credits: 90, amount_minor: 900, currency: "USD" });
  assert.equal(w.supa.balance(USER), 0);
  assert.deepEqual(w.supa._operatorRefund("ord_live", "closure"), { ok: false, reason: "nothing_unused" });
  assert.equal((await w.call("POST", "/api/account/delete", { body: {}, user: OTHER })).status, 200);
  assert.equal(kept(w, "purchase")[0].amount_minor, 900);   // 50 × 20 × 90 %
  assert.deepEqual(w.supa._operatorRefund("ord_gone", "service_end"), { ok: true, kept_in: "deleted", credits: 50, amount_minor: 1000, currency: "USD" });
  assert.equal(kept(w, "purchase")[0].note, `owed ${TODAY} full service_end`);
  assert.deepEqual(w.supa._refundsOwed().map((o) => [o.kept_in, o.order_ref, o.amount_minor, o.credits]),
    [["account", "ord_live", 900, 90], ["deleted", "ord_gone", 1000, 50]]);
  assert.deepEqual(w.supa._operatorRefund("nope", "closure"), { ok: false, reason: "not_found" });
});

test("a chargeback (or fraud) voids its purchase: nothing refundable, live or after deletion", async () => {
  const w = await makeWorld({ env: { FREE_PAGES_PER_MONTH: "0" } });
  buy(w, USER, 50, "ord_ok", { price: 500, currency: "USD", daysAgo: 30 });
  buy(w, USER, 50, "ord_cb", { price: 500, currency: "USD", daysAgo: 20 });
  assert.deepEqual(w.supa._recordChargeback("ord_cb", "maybe"), { ok: false, reason: "why" });
  assert.deepEqual(w.supa._recordChargeback("ord_cb"), { ok: true, kept_in: "account" });
  assert.deepEqual(w.supa._recordChargeback("ord_cb"), { ok: true, kept_in: "account" });   // once only
  assert.equal(w.supa.balance(USER), 50);
  const d = (await w.call("POST", "/api/account/delete?dry=1", { body: {} })).data;
  assert.deepEqual(d.lots.map((l) => l.order), ["ord_ok"]);
  const r = await w.call("POST", "/api/account/refund", { body: { orders: ["ord_cb"] } });
  assert.deepEqual(r.data.skipped, [{ order: "ord_cb", code: "nothing_unused" }]);
  await w.call("POST", "/api/account/delete", { body: { refund: true } });
  const cb = kept(w, "purchase").find((x) => x.provider_ref === "ord_cb");
  assert.deepEqual([cb.note, cb.unused, cb.amount_minor], ["void chargeback", 0, 0]);
  assert.deepEqual(kept(w, "refund").map((x) => [x.provider_ref, x.credits, x.note]), [["ord_cb", -50, "chargeback"]]);
  assert.deepEqual(w.supa._refundsOwed().map((o) => o.order_ref), ["ord_ok"]);
  // fraud found after the deletion: the owed refund is void
  assert.deepEqual(w.supa._recordChargeback("ord_ok", "fraud"), { ok: true, kept_in: "deleted" });
  assert.deepEqual(w.supa._refundsOwed(), []);
  assert.equal(kept(w, "purchase").find((x) => x.provider_ref === "ord_ok").note, "void fraud");
});

test("a test purchase (sandbox, RUNBOOK §8 step 2) is voided exactly as one by fraud: live, owed, claimable", async () => {
  // the same steps once with "fraud", once with "sandbox"; the outcome with the word replaced must be the same
  const run = async (why) => {
    const w = await makeWorld({ env: { FREE_PAGES_PER_MONTH: "0" } });
    buy(w, USER, 50, "ord_live", { price: 500, currency: "USD", daysAgo: 30 });
    buy(w, USER, 40, "ord_owed", { price: 400, currency: "USD", daysAgo: 20 });
    const out = [];
    out.push(w.supa._recordChargeback("ord_live", why), w.supa._recordChargeback("ord_live", why));   // once only
    out.push(w.supa.tables.credits_ledger.filter((r) => /^chargeback:/.test(r.reason)).map((r) => [r.delta, r.reason]));
    out.push(w.supa.balance(USER));
    out.push((await w.call("POST", "/api/account/delete?dry=1", { body: {} })).data.lots.map((l) => l.order));
    out.push((await w.call("POST", "/api/account/refund", { body: { orders: ["ord_live"] } })).data.skipped);
    await w.call("POST", "/api/account/delete", { body: { refund: true } });
    out.push(w.supa._refundsOwed().map((o) => o.order_ref));
    out.push(w.supa._recordChargeback("ord_owed", why));                                              // after the deletion
    out.push(kept(w, "purchase").map((x) => [x.provider_ref, x.note, x.unused, x.amount_minor]));
    out.push(w.supa._refundsOwed());
    return JSON.parse(JSON.stringify(out).replaceAll(why, "W"));
  };
  const fraud = await run("fraud");
  const sandbox = await run("sandbox");
  assert.deepEqual(sandbox, fraud);
  assert.deepEqual(sandbox[0], { ok: true, kept_in: "account" });
  assert.deepEqual(sandbox[2], [[-50, "chargeback:polar:W"]]);
  assert.deepEqual(sandbox[6], ["ord_owed"]);
  assert.deepEqual(sandbox[7], { ok: true, kept_in: "deleted" });
  // (voided after the deletion, a record keeps the unused credits the deletion counted, as for fraud: amount 0)
  assert.deepEqual(sandbox[8].map((k) => k.slice(1)), [["void W", 0, 0], ["void W", 40, 0]]);
  assert.deepEqual(sandbox[9], []);
  const w = await makeWorld({ env: { FREE_PAGES_PER_MONTH: "0" } });
  buy(w, USER, 30, "ord_sb", { price: 300, currency: "USD", daysAgo: 10 });
  assert.deepEqual(w.supa._recordChargeback("ord_sb", "sandbox"), { ok: true, kept_in: "account" });
  assert.equal(w.supa.tables.credits_ledger.find((r) => /^chargeback:/.test(r.reason)).reason, "chargeback:polar:sandbox");
  assert.deepEqual(w.supa._recordChargeback("ord_sb", "test"), { ok: false, reason: "why" });
});

test("delete without a refund, a Korean purchase: claimable until its credits expire (5 years after the purchase); the claim, the operator's list, paid", async () => {
  const w = await makeWorld({ env: { FREE_PAGES_PER_MONTH: "0", RATE_CLAIM: new FakeLimiter(100) } });
  buy(w, USER, 10, "ord_all_used", { price: 100, currency: "USD", daysAgo: 800 });
  // bought about 2 years ago from Korea: past 12 months, still 90 % (a Korean purchase's refund lasts its 5 years)
  buy(w, USER, 100, "ord_claim_me", { price: 1000, currency: "USD", daysAgo: 700, country: "KR" });
  spend(w, USER, 23);
  grant(w, USER, 3);
  const d = (await w.call("POST", "/api/account/delete?dry=1", { body: {} })).data;
  assert.deepEqual([d.paid_credits, d.free_credits], [90, 0]);   // the grant was spent first
  const r = await w.call("POST", "/api/account/delete", { body: { refund: false } });
  assert.deepEqual([r.status, r.data.refund, r.data.paid_credits, r.data.totals], [200, false, 90, [{ currency: "USD", amount_minor: 810 }]]);
  const p = Object.fromEntries(kept(w, "purchase").map((x) => [x.provider_ref, x]));
  const expiry = addYears(p.ord_claim_me.record_date, 5);   // the claim ends with the credits, 5 years after the purchase
  assert.deepEqual([p.ord_claim_me.note, p.ord_claim_me.unused, p.ord_claim_me.amount_minor, p.ord_claim_me.delete_after],
    [`claimable until ${expiry}`, 90, 810, expiry]);
  assert.deepEqual([p.ord_all_used.note, p.ord_all_used.unused, p.ord_all_used.delete_after],
    [null, 0, addYears(p.ord_all_used.record_date, 5)]);                             // nothing owed: 5 years from its day
  assert.deepEqual(w.supa._refundsOwed(), []);   // claimable is not owed until claimed
  // the claim: no sign-in; the same answer for a known, an unknown and an all-used order
  const claim = (order) => w.call("POST", "/api/refund/claim", { body: { order }, token: "", headers: { "CF-Connecting-IP": "203.0.113.7" } });
  const answers = [];
  for (const o of ["ord_claim_me", "ord_never_existed", "ord_all_used", "ord_claim_me"]) answers.push(await claim(o));
  for (const a of answers) assert.deepEqual([a.status, a.data], [200, { ok: true, code: "claim_received", note: CLAIM_NOTE }]);
  assert.equal(p.ord_claim_me.note, `claimed ${TODAY}`);
  assert.equal(p.ord_all_used.note, null);
  assert.deepEqual(w.supa._refundsOwed(), [{ since: TODAY, kept_in: "deleted", provider: "polar", order_ref: "ord_claim_me",
    amount_minor: 810, currency: "USD", credits: 90, why: `claimed ${TODAY}` }]);
  // the operator pays at the reseller, then marks it: a kept refund record
  assert.deepEqual(w.supa._markRefundPaid("ord_claim_me"), { ok: true, kept_in: "deleted" });
  assert.deepEqual(w.supa._markRefundPaid("ord_claim_me"), { ok: false, reason: "not_owed" });
  assert.equal(p.ord_claim_me.note, `paid ${TODAY}`);
  const rf = kept(w, "refund")[0];
  assert.deepEqual([rf.provider_ref, rf.credits, rf.amount_minor, rf.currency, rf.note, rf.delete_after],
    ["ord_claim_me", -90, 810, "USD", "paid", addYears(TODAY, 5)]);
  assert.deepEqual(w.supa._refundsOwed(), []);
  // nothing of the user in the kept record, and the purge after 5 years
  const text = JSON.stringify(w.supa.tables["retention.records"]);
  assert.ok(!text.includes(USER) && !text.includes("@"));
  const at = async (day) => { w.now = Date.parse(`${day}T03:17:00Z`); return (await quiet(() => purgeDaily(w.env, { fetch: w.fetch }))).out; };
  await at(expiry);
  assert.ok(kept(w, "purchase").some((x) => x.provider_ref === "ord_claim_me"));
  await at(addYears(TODAY, 5));   // the purchase record went the day after its expiry; the refund paid keeps its 5 years
  assert.deepEqual([kept(w, "purchase").some((x) => x.provider_ref === "ord_claim_me"), kept(w, "refund").length], [false, 1]);
  await at("2031-11-25");
  assert.deepEqual(w.supa.tables["retention.records"], []);
});

test("after 120 days a purchase not Korean is not refundable (past_12_months; its credits stay usable); a Korean one keeps 90 %", async () => {
  const w = await makeWorld({ env: { FREE_PAGES_PER_MONTH: "0" } });
  buy(w, USER, 100, "ord_us", { price: 1000, currency: "USD", daysAgo: 400 });                  // no country: paid in USD
  buy(w, USER, 100, "ord_kr", { price: 1000, currency: "USD", daysAgo: 1000, country: "KR" });  // from Korea, nearly 3 years
  buy(w, USER, 100, "ord_krw", { price: 9900, currency: "KRW", daysAgo: 1000 });               // no country, paid in KRW
  buy(w, USER, 100, "ord_jp_krw", { price: 9900, currency: "KRW", daysAgo: 400, country: "JP" });   // KRW from abroad
  buy(w, USER, 100, "ord_120", { price: 1000, currency: "EUR", daysAgo: 120, country: "DE" });  // 120 days to the day
  buy(w, USER, 100, "ord_121", { price: 1000, currency: "EUR", daysAgo: 121, country: "DE" });
  const d = (await w.call("POST", "/api/account/refund?dry=1", { body: {} })).data;
  assert.deepEqual(Object.fromEntries(d.lots.map((l) => [l.order, [l.code, l.percent, l.amount_minor]])), {
    ord_us: ["past_12_months", 0, 0], ord_kr: ["fee", 90, 900], ord_krw: ["fee", 90, 8910],
    ord_jp_krw: ["past_12_months", 0, 0], ord_120: ["fee", 90, 900], ord_121: ["past_12_months", 0, 0] });
  assert.deepEqual(d.totals, [{ currency: "EUR", amount_minor: 900 }, { currency: "KRW", amount_minor: 8910 },
    { currency: "USD", amount_minor: 900 }]);
  // asked anyway: skipped, nothing taken; the credits stay on the balance and are spent as before
  const r = await w.call("POST", "/api/account/refund", { body: { orders: ["ord_us", "ord_121", "ord_kr"] } });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  assert.deepEqual([r.data.skipped, r.data.credits_taken, r.data.refunded.map((l) => l.order)],
    [[{ order: "ord_us", code: "past_12_months" }, { order: "ord_121", code: "past_12_months" }], 100, ["ord_kr"]]);
  assert.equal(w.supa.balance(USER), 500);
  assert.deepEqual(w.supa._refundsOwed().map((o) => [o.order_ref, o.amount_minor]), [["ord_kr", 900]]);
  // the operator's 100 % path still reaches a purchase past its 120 days
  assert.deepEqual(w.supa._operatorRefund("ord_us", "service_end"), { ok: true, kept_in: "account", credits: 100, amount_minor: 1000, currency: "USD" });
});

test("delete without a refund, not Korean: claimable until 120 days after the purchase; past them forfeited; a late claim does nothing", async () => {
  const deleted = async () => {
    const w = await makeWorld({ env: { FREE_PAGES_PER_MONTH: "0", RATE_CLAIM: new FakeLimiter(100) } });
    buy(w, USER, 100, "ord_us_new", { price: 1000, currency: "USD", daysAgo: 100, country: "US" });   // 2026-08-16
    buy(w, USER, 100, "ord_us_old", { price: 1000, currency: "USD", daysAgo: 130, country: "DE" });   // 2026-07-17
    const d = (await w.call("POST", "/api/account/delete?dry=1", { body: {} })).data;
    assert.deepEqual(d.warnings.slice(0, 2), [{ code: "paid_credits_refundable", credits: 100, years: 5 },
      { code: "paid_credits_forfeited", credits: 100, days: 120 }]);
    const r = await w.call("POST", "/api/account/delete", { body: { refund: false } });
    assert.deepEqual([r.status, r.data.paid_credits, r.data.totals], [200, 200, [{ currency: "USD", amount_minor: 900 }]]);
    return w;
  };
  const w = await deleted();
  const p = Object.fromEntries(kept(w, "purchase").map((x) => [x.provider_ref, x]));
  assert.deepEqual([p.ord_us_new.note, p.ord_us_new.unused, p.ord_us_new.amount_minor, p.ord_us_new.delete_after],
    ["claimable until 2026-12-14", 100, 900, "2031-08-16"]);   // its own 5 years: the claim ends long before
  assert.deepEqual([p.ord_us_old.note, p.ord_us_old.unused, p.ord_us_old.amount_minor, p.ord_us_old.delete_after],
    ["forfeited", 100, 0, "2031-07-17"]);
  assert.equal(kept(w, "closing")[0].note, "claimable");
  const claim = (v, order) => v.call("POST", "/api/refund/claim", { body: { order }, token: "", headers: { "CF-Connecting-IP": "203.0.113.7" } });
  // a forfeited purchase cannot be claimed; the claim of the other in its last minute works (120 days to the second:
  // bought 2026-08-16 03:00 UTC, claimable until 2026-12-14 03:00 UTC, 12:00 in Korea)
  assert.equal((await claim(w, "ord_us_old")).status, 200);
  assert.equal(p.ord_us_old.note, "forfeited");
  assert.equal(p.ord_us_new.claim_until, "2026-12-14T03:00:00.000Z");
  w.now = Date.parse("2026-12-14T02:59:00Z");
  assert.equal((await claim(w, "ord_us_new")).status, 200);
  assert.equal(p.ord_us_new.note, "claimed 2026-12-14");
  assert.deepEqual(w.supa._refundsOwed().map((o) => [o.order_ref, o.amount_minor, o.why]), [["ord_us_new", 900, "claimed 2026-12-14"]]);
  // a minute after it (the same UTC and Korean day): the same answer, nothing claimed
  const v = await deleted();
  v.now = Date.parse("2026-12-14T03:01:00Z");
  const late = await claim(v, "ord_us_new");
  assert.deepEqual([late.status, late.data.code], [200, "claim_received"]);
  assert.equal(kept(v, "purchase").find((x) => x.provider_ref === "ord_us_new").note, "claimable until 2026-12-14");
  assert.deepEqual(v.supa._refundsOwed(), []);
});

test("the claim route: bad order, POST only, a strict limit per address", async () => {
  const w = await makeWorld({ env: { RATE_CLAIM: new FakeLimiter(3) } });
  const claim = (body, ip = "203.0.113.9") => w.call("POST", "/api/refund/claim", { body, token: "", headers: { "CF-Connecting-IP": ip } });
  assert.deepEqual([(await claim({})).status, (await claim({})).data.code], [400, "bad_order"]);
  assert.equal((await claim({ order: "a b" })).data.code, "bad_order");
  assert.equal((await claim({ order: "ord_ok" })).data.code, "rate_limited_claim");   // the 4th from this address
  assert.equal((await claim({ order: "ord_x" }, "203.0.113.10")).status, 200);
  assert.equal((await claim({ order: "x".repeat(101) }, "203.0.113.10")).data.code, "bad_order");
  const g = await w.call("GET", "/api/refund/claim", { token: "" });
  assert.deepEqual([g.status, g.data.code], [405, "method"]);
  // without RATE_CLAIM the per-address limit of signed-out requests applies
  const w2 = await makeWorld({ env: { RATE_IP: new FakeLimiter(1) } });
  const c2 = (o) => w2.call("POST", "/api/refund/claim", { body: { order: o }, token: "", headers: { "CF-Connecting-IP": "203.0.113.11" } });
  assert.equal((await c2("ord_a")).status, 200);
  assert.equal((await c2("ord_b")).data.code, "rate_limited_claim");
});

test("the claim limit by network (netkey.js rateKeyOf): every address of one IPv6 /64 is one key", async () => {
  const w = await makeWorld({ env: { RATE_CLAIM: new FakeLimiter(3) } });
  const claim = (ip) => w.call("POST", "/api/refund/claim", { body: { order: "ord_v6" }, token: "", headers: { "CF-Connecting-IP": ip } });
  for (const ip of ["2001:db8:9:1::1", "2001:db8:9:1::2", "2001:db8:9:1:1:2:3:4"]) assert.equal((await claim(ip)).status, 200, ip);
  assert.equal((await claim("2001:db8:9:1::ffff")).data.code, "rate_limited_claim", "another address of the same /64");
  assert.equal((await claim("2001:db8:9:2::1")).status, 200, "the next /64");
  assert.deepEqual([...w.env.RATE_CLAIM.counts.entries()], [["claim:2001:0db8:0009:0001::/64", 3], ["claim:2001:0db8:0009:0002::/64", 1]]);
});

test("refund without deleting: dry, the chosen purchases off the balance, owed to the operator, paid; busy refused", async () => {
  const w = await makeWorld({ env: { FREE_PAGES_PER_MONTH: "0" } });
  buy(w, USER, 100, "ord_1", { price: 1000, currency: "USD", daysAgo: 3 });
  buy(w, USER, 100, "ord_2", { price: 1000, currency: "USD", daysAgo: 30 });
  buy(w, OTHER, 100, "ord_other", { price: 1000, currency: "USD" });
  const dry = await w.call("POST", "/api/account/refund?dry=1", { body: {} });
  assert.deepEqual([dry.status, dry.data.dry, dry.data.busy, dry.data.paid_credits, dry.data.lots.map((l) => [l.order, l.amount_minor, l.code])],
    [200, true, false, 200, [["ord_2", 900, "fee"], ["ord_1", 1000, "full_within_14_days"]]]);
  assert.equal(w.supa.balance(USER), 200);
  for (const bad of [{}, { orders: [] }, { orders: "ord_1" }, { orders: ["a b"] }, { orders: Array(51).fill("ord_1") }])
    assert.equal((await w.call("POST", "/api/account/refund", { body: bad })).data.code, "bad_orders", JSON.stringify(bad));
  const r = await w.call("POST", "/api/account/refund", { body: { orders: ["ord_1", "ord_other", "ord_1", "ord_404"] } });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  assert.deepEqual([r.data.credits_taken, r.data.totals, r.data.paid_credits, r.data.free_credits, r.data.payout_business_days],
    [100, [{ currency: "USD", amount_minor: 1000 }], 100, 0, 3]);
  assert.deepEqual(r.data.refunded.map((l) => [l.order, l.unused, l.amount_minor, l.percent]), [["ord_1", 100, 1000, 100]]);
  assert.deepEqual(r.data.skipped, [{ order: "ord_other", code: "not_found" }, { order: "ord_404", code: "not_found" }]);
  assert.equal(w.supa.balance(USER), 100);
  assert.equal(w.supa.balance(OTHER), 100);
  const owedRow = w.supa.tables.credits_ledger.find((x) => x.reason.startsWith("refund_owed:"));
  assert.deepEqual([owedRow.reason, owedRow.delta, owedRow.lot, owedRow.amount_minor, owedRow.currency],
    ["refund_owed:polar:request", -100, "polar:ord_1", 1000, "USD"]);
  assert.deepEqual(w.supa._refundsOwed(), [{ since: TODAY, kept_in: "account", provider: "polar", order_ref: "ord_1",
    amount_minor: 1000, currency: "USD", credits: 100, why: "request" }]);
  // the history names the refund by its order number
  const h = (await w.call("GET", "/api/account/history")).data.ledger.find((x) => x.kind === "refund_owed");
  assert.deepEqual([h.credits, h.order, h.provider], [-100, "ord_1", "polar"]);
  assert.deepEqual(w.supa._markRefundPaid("ord_1"), { ok: true, kept_in: "account" });
  assert.deepEqual(w.supa._refundsOwed(), []);
  assert.equal(w.supa.balance(USER), 100);   // the paid row moves no credits
  // later spending comes from ord_2 only; the refunded purchase stays closed
  spend(w, USER, 10);
  assert.deepEqual(lots(w), [["ord_2", 90], ["ord_1", 0]]);
  // deleting afterwards keeps the paid refund and the open purchase
  await w.call("POST", "/api/account/delete", { body: {} });
  const p = Object.fromEntries(kept(w, "purchase").map((x) => [x.provider_ref, [x.note, x.unused, x.amount_minor]]));
  // ord_2 bought 2026-10-25, not Korean: claimable until 120 days after it
  assert.deepEqual(p, { ord_1: [`paid ${TODAY}`, 100, 1000], ord_2: ["claimable until 2027-02-22", 90, 810] });
  assert.deepEqual(kept(w, "refund").map((x) => [x.provider_ref, x.credits, x.amount_minor, x.note]), [["ord_1", -100, 1000, "paid"]]);
  // a running project that holds paid credits: refused (they would come back to a closed purchase)
  const w2 = await makeWorld({ env: { FREE_PAGES_PER_MONTH: "0" } });
  buy(w2, USER, 10, "ord_busy");
  await startedProject(w2);
  const b = await w2.call("POST", "/api/account/refund", { body: { orders: ["ord_busy"] } });
  assert.deepEqual([b.status, b.data.code], [409, "account_busy"]);
  assert.equal((await w2.call("POST", "/api/account/refund?dry=1", { body: {} })).data.busy, true);
});

test("the history says what a refund gives back: the account's own rows as they are, nothing where no price is known", async () => {
  const w = await makeWorld({ env: { FREE_PAGES_PER_MONTH: "0" } });
  buy(w, USER, 100, "ord_mine", { price: 1000, currency: "USD", daysAgo: 30 });
  buy(w, USER, 100, "ord_won", { price: 9900, currency: "KRW", daysAgo: 3 });
  buy(w, USER, 100, "ord_noprice", { price: null, currency: null });
  buy(w, OTHER, 100, "ord_theirs", { price: 777, currency: "EUR" });
  for (const [user, orders] of [[USER, ["ord_mine", "ord_won", "ord_noprice"]], [OTHER, ["ord_theirs"]]]) {
    const r = await w.call("POST", "/api/account/refund", { body: { orders }, user });
    assert.deepEqual([r.status, r.data.refunded.length], [200, orders.length]);
  }
  const of = async (user) => (await w.call("GET", "/api/account/history", { user })).data.ledger;
  const mine = await of(USER), refunds = Object.fromEntries(mine.filter((x) => x.kind === "refund_owed").map((x) => [x.order, x]));
  assert.deepEqual(Object.keys(refunds).sort(), ["ord_mine", "ord_noprice", "ord_won"]);
  const saved = (o) => w.supa.tables.credits_ledger.find((x) => x.reason.startsWith("refund_owed:") && x.lot === `polar:${o}`);
  for (const [o, amount, cur] of [["ord_mine", 900, "USD"], ["ord_won", 9900, "KRW"]]) {
    assert.deepEqual([refunds[o].amount_minor, refunds[o].currency], [amount, cur], o);
    assert.deepEqual([saved(o).amount_minor, saved(o).currency], [amount, cur], o);
  }
  assert.ok(!("amount_minor" in refunds.ord_noprice) && !("currency" in refunds.ord_noprice));
  assert.ok(mine.filter((x) => x.kind !== "refund_owed").every((x) => !("amount_minor" in x) && !("currency" in x)));   // (the purchases)
  assert.ok(!/ord_theirs|777|EUR/.test(JSON.stringify(mine)));
  const theirs = await of(OTHER);
  assert.deepEqual(theirs.filter((x) => x.kind === "refund_owed").map((x) => [x.order, x.amount_minor, x.currency]), [["ord_theirs", 777, "EUR"]]);
  assert.ok(!/ord_mine|ord_won|KRW/.test(JSON.stringify(theirs)));
  const csv = (await w.call("GET", "/api/account/history?format=csv")).data;   // (the file stays as it was)
  assert.ok(!/amount|USD|KRW/.test(typeof csv === "string" ? csv : JSON.stringify(csv)));
});

test("expiry: paid credits lapse 5 years after the purchase; the notice at 30, 14 and 7 days; the daily log", async () => {
  const w = await makeWorld({ env: { FREE_PAGES_PER_MONTH: "0" } });
  w.now = Date.parse("2021-12-24T10:00:00Z");
  buy(w, USER, 40, "ord_old", { price: 400, currency: "USD" });
  w.now = Date.parse("2024-01-01T10:00:00Z");
  buy(w, USER, 10, "ord_newer", { price: 100, currency: "USD" });
  spend(w, USER, 5);
  const at = async (day) => {
    w.now = Date.parse(`${day}T03:17:00Z`);
    const { out, logs } = await quiet(() => dailyJob(w.env, { fetch: w.fetch }));
    return { exp: (await w.call("GET", "/api/account")).data.expiring, x: out.expiry, logs };
  };
  let s = await at("2026-11-23");
  assert.deepEqual([s.exp, s.x.remind_30], [[{ credits: 35, on: "2026-12-24", days: 31 }].filter((e) => e.days <= 30), 0]);
  s = await at("2026-11-24");
  assert.deepEqual([s.exp, s.x], [[{ credits: 35, on: "2026-12-24", days: 30 }],
    { lapsed: 0, credits: 0, remind_30: 1, remind_14: 0, remind_7: 0 }]);
  s = await at("2026-12-10");
  assert.deepEqual([s.exp[0].days, s.x.remind_14], [14, 1]);
  s = await at("2026-12-17");
  assert.deepEqual([s.exp[0].days, s.x.remind_7], [7, 1]);
  assert.ok(s.logs.includes("expiry lapsed 0 credits 0 remind_30 0 remind_14 0 remind_7 1"), s.logs.join("\n"));
  // 5 years to the second: bought 2021-12-24 10:00 UTC; the run at 03:17 that day is before it, the next one after
  s = await at("2026-12-24");
  assert.deepEqual([s.exp, s.x.lapsed], [[{ credits: 35, on: "2026-12-24", days: 0 }], 0]);
  w.now = Date.parse("2026-12-24T10:00:01Z");
  s = await (async () => {
    const { out, logs } = await quiet(() => dailyJob(w.env, { fetch: w.fetch }));
    return { exp: (await w.call("GET", "/api/account")).data.expiring, x: out.expiry, logs };
  })();
  assert.deepEqual([s.exp, s.x.lapsed, s.x.credits], [[], 1, 35]);
  assert.equal(w.supa.balance(USER), 10);
  const lapse = w.supa.tables.credits_ledger.find((x) => x.reason.startsWith("lapse:"));
  assert.deepEqual([lapse.delta, lapse.lot, lapse.ref], [-35, "polar:ord_old", "lapse:polar:ord_old"]);
  s = await at("2026-12-25");   // once only
  assert.equal(s.x.lapsed, 0);
  assert.deepEqual(lots(w), [["ord_old", 0], ["ord_newer", 10]]);
  const d = (await w.call("POST", "/api/account/delete?dry=1", { body: {} })).data;
  assert.deepEqual(d.lots.map((l) => [l.order, l.unused]), [["ord_newer", 10]]);
  for (const l of s.logs) assert.match(l, /^(purge records \d+ webhook_events \d+ pay_refs \d+ free_ips \d+ free_mailboxes \d+ used_refunds \d+|expiry lapsed \d+ credits \d+ remind_30 \d+ remind_14 \d+ remind_7 \d+|paid value( [A-Z]{3} \d+)* unpriced \d+( jp_[A-Z]{3} \d+)* jpy_limit 10000000 over [01]|billing check ok projects \d+|refund watch used \d+( [A-Z]{3} \d+)* used_12m \d+ blocked \d+ parts \d+ disputes \d+ sent \d+ done \d+|waitlist clean-up pending \d+ sent \d+|sweep users \d+ deleted \d+ settled \d+ waiting \d+ failed \d+ pass [01] ops \d+)$/);
  // deleted afterwards: the lapsed purchase is kept as lapsed; the newer one (2024, not Korean) is past its 120 days:
  // forfeited, also with {refund: true}; nothing owed
  await w.call("POST", "/api/account/delete", { body: { refund: true } });
  assert.deepEqual(kept(w, "purchase").map((x) => [x.provider_ref, x.note, x.unused]), [["ord_old", "lapsed", 0], ["ord_newer", "forfeited", 10]]);
  assert.deepEqual([kept(w, "closing")[0].note, w.supa._refundsOwed()], ["forfeited", []]);
});

test("Japan switch: purchases bought in Japan (no country: paid in JPY) not refundable on deletion or on request; the unused value per currency", async () => {
  for (const on of [false, true]) {
    const w = await makeWorld({ env: { FREE_PAGES_PER_MONTH: "0", JP_REFUND_RESTRICTED: on ? "1" : "0", RATE_CLAIM: new FakeLimiter(100) } });
    buy(w, USER, 100, "ord_jpy", { price: 1200, currency: "JPY", daysAgo: 30 });
    buy(w, USER, 100, "ord_usd", { price: 999, currency: "USD", daysAgo: 30 });
    buy(w, OTHER, 50, "ord_jpy2", { price: 1000, currency: "JPY", daysAgo: 30 });
    buy(w, OTHER, 50, "ord_unpriced", { daysAgo: 30 });
    const d = (await w.call("POST", "/api/account/delete?dry=1", { body: {} })).data;
    const j = d.lots.find((l) => l.order === "ord_jpy");
    if (on) {
      assert.deepEqual([j.code, j.percent, j.amount_minor], ["jp_restricted", 0, 0]);
      assert.deepEqual(d.totals, [{ currency: "USD", amount_minor: 899 }]);
      assert.deepEqual(d.warnings.slice(0, 2), [{ code: "paid_credits_refundable", credits: 100, years: 5 }, { code: "jp_restricted", credits: 100 }]);
      const r = await w.call("POST", "/api/account/refund", { body: { orders: ["ord_jpy"] } });
      assert.deepEqual([r.data.skipped, r.data.credits_taken], [[{ order: "ord_jpy", code: "jp_restricted" }], 0]);
    } else {
      assert.deepEqual([j.code, j.percent, j.amount_minor], ["fee", 90, 1080]);
      assert.deepEqual(d.totals, [{ currency: "JPY", amount_minor: 1080 }, { currency: "USD", amount_minor: 899 }]);
    }
    const { out, logs } = await quiet(() => dailyJob(w.env, { fetch: w.fetch }));
    assert.deepEqual(out.watch, { value: { JPY: 1200 + 1000, USD: 999 }, jp: { JPY: 2200 }, unpriced: 50 });
    assert.ok(logs.includes("paid value JPY 2200 USD 999 unpriced 50 jp_JPY 2200 jpy_limit 10000000 over 0"), logs.join("\n"));
    await w.call("POST", "/api/account/delete", { body: {} });
    const k = kept(w, "purchase").find((x) => x.provider_ref === "ord_jpy");
    assert.deepEqual([k.note, k.amount_minor], on ? ["jp_restricted", 0] : ["claimable until 2027-02-22", 1080]);
    await w.call("POST", "/api/refund/claim", { body: { order: "ord_jpy" }, token: "" });
    assert.equal(k.note, on ? "jp_restricted" : `claimed ${TODAY}`);
  }
});

test("schema.sql ends by asking Supabase's API to reload its schema cache (a new table such as pay_refs is otherwise PGRST205)", () => {
  const sql = fs.readFileSync(new URL("../schema.sql", import.meta.url), "utf8");
  const statements = sql.split("\n").filter((l) => l.trim() && !l.trim().startsWith("--"));
  assert.equal(statements[statements.length - 1], "notify pgrst, 'reload schema';");
  assert.equal(sql.match(/notify pgrst/g).length, 1);
});

test("schema.sql and its JS twin name the same functions; the Worker's are granted to service_role only", () => {
  const sql = fs.readFileSync(new URL("../schema.sql", import.meta.url), "utf8");
  const fake = fs.readFileSync(new URL("../testlib/fakes.mjs", import.meta.url), "utf8");
  const rpc = [...fake.matchAll(/"rpc\/([a-z_]+)"/g)].map((m) => m[1]);
  assert.deepEqual([...new Set(rpc)].sort(), ["account_ack", "billing_check", "claim_refund", "credit_lots", "dispute_back", "dispute_end",
    "dispute_take", "expire_lots", "free_decide", "free_first_hold", "free_month", "hold_credits", "hold_pages", "notice_to",
    "onepage_clean", "onepage_end", "onepage_left", "onepage_no_check", "onepage_take", "pay_block",
    "purge_auth_orphans", "purge_auth_traces", "purge_retained", "record_used_refund", "refund_part", "refund_watch",
    "request_refund", "retained_refund", "retire_account",
    "set_purchase_country", "settle_credits", "settle_pages", "unused_paid_value", "waitlist_clean", "waitlist_confirm",
    "waitlist_join", "waitlist_mail_failed", "waitlist_opening_count", "waitlist_opening_take", "waitlist_opening_undo",
    "waitlist_unsubscribe"]);
  for (const f of rpc) {
    assert.match(sql, new RegExp(`create or replace function public\\.${f}\\(`), f);
    assert.match(sql, new RegExp(`grant execute on function public\\.${f}\\([^)]*\\) to service_role;`), f);
    assert.match(sql, new RegExp(`revoke execute on function public\\.${f}\\([^)]*\\) from public, anon, authenticated;`), f);
  }
  // the operator's functions: in the SQL and the twin, granted to nobody (the SQL editor only)
  for (const [f, twin] of [["refunds_owed", "_refundsOwed"], ["mark_refund_paid", "_markRefundPaid"],
    ["operator_refund", "_operatorRefund"], ["record_chargeback", "_recordChargeback"], ["ban_mailbox", "banMailbox"],
    ["lift_mailbox_ban", "liftMailboxBan"]]) {
    assert.match(sql, new RegExp(`create or replace function public\\.${f}\\(`), f);
    assert.doesNotMatch(sql, new RegExp(`grant execute on function public\\.${f}\\(`), f);
    assert.match(fake, new RegExp(`\\n  ${twin}\\(`), twin);
  }
  assert.match(sql, /drop function if exists public\.retire_account\(uuid, text, boolean\);/);
  assert.doesNotMatch(sql, /forfeit'|DELETE_BALANCE|research report|_2026112/i);
});

const POLAR_KEY = Buffer.from("dGVzdHNlY3JldA==", "base64");   // the test world's Polar secret after "whsec_"
/** order.paid as Polar sends it, signed: `data` = what the test needs of the order */
async function paidHook(w, msgId, data) {
  const ts = Math.floor(w.now / 1000);
  const raw = JSON.stringify({ type: "order.paid", timestamp: iso(w.now), data: { status: "paid", paid: true, product_id: "pro_polar_100",
    customer: { external_id: null }, ...data } });
  const sig = createHmac("sha256", POLAR_KEY).update(`${msgId}.${ts}.${raw}`).digest("base64");
  const r = await w.handle(new Request("https://api.example.test/webhooks/polar", { method: "POST",
    headers: { "webhook-id": msgId, "webhook-timestamp": String(ts), "webhook-signature": `v1,${sig}` }, body: raw }), w.env);
  return { status: r.status, data: await r.json() };
}

test("webhooks record each purchase's price and currency (Polar total_amount)", async () => {
  const w = await makeWorld();
  const paid = (n, total, currency) => paidHook(w, `msg_p${n}`, { id: `ord_p${n}`, metadata: { reference_id: payRefFor(w, USER, "polar") }, total_amount: total, currency });
  assert.equal((await paid(1, 9900, "krw")).status, 202);
  assert.equal((await paid(2, 1499, "usd")).status, 202);
  const rows = w.supa.tables.credits_ledger.map((x) => [x.ref, x.delta, x.amount_minor, x.currency]);
  assert.deepEqual(rows, [["polar:ord_p1", 100, 9900, "KRW"], ["polar:ord_p2", 100, 1499, "USD"]]);
  // a malformed amount or currency: the price is unknown, the credits are still added
  assert.equal((await paid(3, "12.5", "krw")).status, 202);
  assert.deepEqual(w.supa.tables.credits_ledger.at(-1).amount_minor, null);
  assert.equal((await paid(4, 1499, "dollars")).status, 202);
  assert.deepEqual(w.supa.tables.credits_ledger.at(-1).amount_minor, null);
  assert.equal(w.supa.balance(USER), 400);
});

test("a buyer in Korea paying in USD through Polar: the country comes with the webhook, and the Korean refund rule holds", async () => {
  const w = await makeWorld({ env: { FREE_PAGES_PER_MONTH: "0" } });
  const bought = async (user, order, billing) => {
    const ref = (await w.call("POST", "/api/pay/polar", { user, body: {} })).data.reference_id;
    const { out, logs } = await quiet(() => paidHook(w, `msg_${order}`, { id: order, metadata: { reference_id: ref },
      net_amount: 1000, tax_amount: 0, total_amount: 1000, currency: "usd", ...(billing ? { billing_address: billing } : {}) }));
    assert.deepEqual([out.status, out.data.added, logs], [202, true, []], order);
  };
  await bought(USER, "ord_from_kr", { country: "KR", city: "서울", postal_code: "04524" });
  await bought(OTHER, "ord_from_us", { country: "US", state: "CA" });
  const row = (order) => w.supa.tables.credits_ledger.find((r) => r.ref === `polar:${order}`);
  assert.deepEqual(["ord_from_kr", "ord_from_us"].map((o) => [row(o).country, row(o).currency, row(o).amount_minor]), [["KR", "USD", 1000], ["US", "USD", 1000]]);
  const lotNow = async (user) => {
    const l = (await w.call("POST", "/api/account/refund?dry=1", { body: {}, user })).data.lots[0];
    return [l.order, l.code, l.percent, l.amount_minor, l.currency];
  };
  // today: the same for both; 13 months on: 90 % in Korea, nothing abroad
  assert.deepEqual([await lotNow(USER), await lotNow(OTHER)],
    [["ord_from_kr", "full_within_14_days", 100, 1000, "USD"], ["ord_from_us", "full_within_14_days", 100, 1000, "USD"]]);
  w.now += 395 * DAY;
  assert.deepEqual([await lotNow(USER), await lotNow(OTHER)],
    [["ord_from_kr", "fee", 90, 900, "USD"], ["ord_from_us", "past_12_months", 0, 0, "USD"]]);
  // nearly 5 years on: still 90 %; deleted without a refund it stays claimable until the credits expire, the other is forfeited
  w.now += 1400 * DAY;
  assert.deepEqual(await lotNow(USER), ["ord_from_kr", "fee", 90, 900, "USD"]);
  for (const user of [USER, OTHER]) assert.equal((await w.call("POST", "/api/account/delete", { body: { refund: false }, user })).status, 200);
  const note = (order) => { const k = kept(w, "purchase").find((x) => x.provider_ref === order); return [k.note, k.amount_minor]; };
  assert.deepEqual([note("ord_from_kr"), note("ord_from_us")], [[`claimable until ${addYears(TODAY, 5)}`, 900], ["forfeited", 0]]);
});

test("a purchase whose event had no country: none is guessed; the operator's line sets it once (set_purchase_country), and the Korean rule holds", async () => {
  const w = await makeWorld({ env: { FREE_PAGES_PER_MONTH: "0" } });
  await paidHook(w, "msg_nc", { id: "ord_nc", metadata: { reference_id: payRefFor(w, USER, "polar") }, total_amount: 1000, currency: "usd", billing_address: null });
  const country = () => w.supa.tables.credits_ledger.find((r) => r.ref === "polar:ord_nc").country ?? null;
  assert.equal(country(), null);
  w.now += 395 * DAY;
  const code = async () => (await w.call("POST", "/api/account/refund?dry=1", { body: {} })).data.lots[0].code;
  assert.equal(await code(), "past_12_months");
  const set = (order, to) => w.supa._setPurchaseCountry({ p_order: order, p_country: to });
  for (const bad of ["kr", "KOR", "", null, "K1"]) assert.deepEqual(set("ord_nc", bad), { ok: false, reason: "bad_country" });
  assert.deepEqual(set("ord_nc", "KR"), { ok: true, set: true, country: "KR" });
  assert.deepEqual(set("ord_nc", "US"), { ok: true, set: false, country: "KR" });   // never over one that is set
  assert.equal(await code(), "fee");
  assert.deepEqual(set("ord_made_up", "KR"), { ok: false, reason: "not_found" });
  row(w, USER, -10, "hold", "polar:hold_like");   // purchases only
  assert.deepEqual(set("hold_like", "KR"), { ok: false, reason: "not_found" });
});
