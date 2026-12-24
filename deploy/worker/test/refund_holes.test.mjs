// SPDX-License-Identifier: AGPL-3.0-only
// The refund rules' holes found by a pentest, closed: each test is the attack, with the answer the policy asks for
// (made-up ids, amounts and keys; no network).
import "../testlib/webcrypto.mjs";
import { test } from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { makeWorld, startedProject, sendTask, runLastTask, newProject, statusWrites, pics, USER, OTHER } from "../testlib/world.mjs";

const DAY = 86400000;
let seq = 20000;
const iso = (ms) => new Date(ms).toISOString();
function row(w, user, delta, reason, ref, extra = {}) {
  w.supa.tables.credits_ledger.push({ id: ++seq, user_id: user, delta, reason, job_id: null, ref, created_at: iso(w.now), ...extra });
}
function buy(w, user, credits, order, { price = 1000, currency = "USD", daysAgo = 20, provider = "polar", country = null } = {}) {
  row(w, user, credits, `purchase:${provider}`, `${provider}:${order}`, { amount_minor: price, currency, country,
    created_at: iso(w.now - daysAgo * DAY) });
}
const spend = (w, user, n) => row(w, user, -n, "hold", `hold:${user}:made-up:${++seq}`);
const logsOf = async (fn) => {
  const logs = [];
  const saved = console.error;
  console.error = (...a) => logs.push(a.join(" "));
  try { return { out: await fn(), logs }; } finally { console.error = saved; }
};
const keptPurchase = (w, order) => w.supa.tables["retention.records"].find((r) => r.kind === "purchase" && r.provider_ref === order);
const POLAR_KEY = Buffer.from("dGVzdHNlY3JldA==", "base64");
const polarDispute = (type, order, status, id = `dsp_${order}`) => JSON.stringify({ type, timestamp: "2026-11-24T03:00:00Z",
  api_version: "2026-10", data: { id, order_id: order, status } });
const polarSend = async (w, msgId, raw) => {
  const ts = Math.floor(w.now / 1000);
  const sig = createHmac("sha256", POLAR_KEY).update(`${msgId}.${ts}.${raw}`).digest("base64");
  const r = await w.handle(new Request("https://api.example.test/webhooks/polar", { method: "POST",
    headers: { "Content-Type": "application/json", "webhook-id": msgId, "webhook-timestamp": String(ts), "webhook-signature": `v1,${sig}` },
    body: raw }), w.env);
  let data = null;
  try { data = await r.json(); } catch (e) { /* no body */ }
  return { status: r.status, data };
};
/** order.refunded, all of an order of 1000 without tax */
const refundAll = (w, msgId, order) => polarSend(w, msgId, JSON.stringify({ type: "order.refunded", timestamp: "2026-11-24T03:00:00Z",
  data: { id: order, status: "refunded", refunded_amount: 1000, refunded_tax_amount: 0, net_amount: 1000, tax_amount: 0, total_amount: 1000, currency: "usd" } }));

test("the refund block stops every new job (start, edit, redo, continue); view, refund and delete stay open", async () => {
  const w = await makeWorld();
  const ch1 = await startedProject(w, { files: pics(2) });
  await runLastTask(w);
  const ch2 = await startedProject(w, { files: pics(2) });
  await runLastTask(w);
  const ch3 = await newProject(w, { files: pics(2) });
  assert.equal((await sendTask(w, ch3, "start", { title: "made-up" })).status, 200);
  w.advance(60);
  await statusWrites(w, ch3.id, { state: "failed", n_pages: 2, n_done: 2, error_code: "failed" });   // a Continue needs no hold
  buy(w, USER, 100, "ord_u1", { daysAgo: 40 });
  buy(w, USER, 100, "ord_u2", { daysAgo: 30 });
  buy(w, USER, 100, "ord_u3", { daysAgo: 20 });
  spend(w, USER, 150);
  await logsOf(async () => {
    assert.equal((await refundAll(w, "msg_u1", "ord_u1")).status, 202);
    assert.equal((await refundAll(w, "msg_u2", "ord_u2")).status, 202);
  });
  assert.equal((await w.call("GET", "/api/account")).data.pay_block?.why, "refunds");
  const before = w.modal.tasks.length;
  const ch4 = await newProject(w, { files: pics(2) });
  const tries = [await sendTask(w, ch4, "start", { title: "made-up" }), await sendTask(w, ch1, "edit", { page: "001", units: [] }),
    await sendTask(w, ch2, "redo", { page: "001", what: "translate" }), await sendTask(w, ch3, "continue", {})];
  assert.deepEqual(tries.map((r) => [r.status, r.data?.code]), Array(4).fill([403, "refund_block"]));
  assert.ok(tries.every((r) => typeof r.data?.until === "string" || r.data?.until === undefined));
  assert.equal(w.modal.tasks.length - before, 0);
  assert.equal((await w.call("GET", `/api/projects/${ch1.id}`)).status, 200);
  const rf = await w.call("POST", "/api/account/refund", { body: { orders: ["ord_u3"] } });
  assert.deepEqual([rf.status, rf.data.credits_taken], [200, 100]);
  assert.equal((await w.call("POST", "/api/account/delete?dry=1", { body: {} })).status, 200);
});

test("two deliveries of one unused-credit refund at once: no used-credit refund counted, no block", async () => {
  const w = await makeWorld();
  buy(w, USER, 100, "ord_race", { daysAgo: 20 });
  buy(w, USER, 100, "ord_race2", { daysAgo: 20 });
  const orig = w.supa.handle.bind(w.supa);
  let arrived = 0;
  const waiters = [];
  w.supa.handle = async (url, init = {}) => {   // both deliveries have read the open purchase before either takes it
    if (String(url).includes("/rpc/request_refund")) {
      arrived++;
      if (arrived % 2 === 0) { const r = waiters.shift(); if (r) r(); } else await new Promise((r) => waiters.push(r));
    }
    return orig(url, init);
  };
  const s = await logsOf(async () => {
    const ev = (id, order) => refundAll(w, id, order);
    const [a, b] = await Promise.all([ev("msg_race", "ord_race"), ev("msg_race", "ord_race")]);
    const [c, d] = await Promise.all([ev("msg_race2", "ord_race2"), ev("msg_race2", "ord_race2")]);
    return [a.status, b.status, c.status, d.status];
  });
  assert.ok(s.out.every((x) => x === 202 || x === 503), JSON.stringify(s.out));
  assert.equal(w.supa.balance(USER), 0);
  assert.deepEqual(w.supa.tables.used_refunds, []);
  assert.equal((await w.call("GET", "/api/account")).data.pay_block ?? null, null);
  assert.equal(s.logs.some((l) => /used credits|exceeds unused/.test(l)), false, s.logs.join("\n"));
});

test("a chargeback's reversal delivered before its take: the take is late, nothing taken, no dispute block", async () => {
  const w = await makeWorld();
  buy(w, USER, 100, "ord_cb", { daysAgo: 20 });
  const s = await logsOf(async () => [
    (await polarSend(w, "msg_cb_back", polarDispute("dispute.updated", "ord_cb", "won"))).status,
    (await polarSend(w, "msg_cb_take", polarDispute("dispute.created", "ord_cb", "needs_response"))).status]);
  assert.deepEqual(s.out, [202, 202]);
  assert.equal(w.supa.balance(USER), 100);
  assert.equal((await w.call("GET", "/api/account")).data.pay_block ?? null, null);
});

test("a reseller refund after the deletion: the kept amount owed is paid by it (no double payout); used credits counted", async () => {
  const w = await makeWorld();
  buy(w, USER, 100, "ord_del", { daysAgo: 20 });
  spend(w, USER, 40);   // 60 unused: 90 % of 600 = 540 owed
  assert.equal((await w.call("POST", "/api/account/delete", { body: { refund: true } })).status, 200);
  const rec = keptPurchase(w, "ord_del");
  assert.deepEqual([rec.note.slice(0, 5), rec.amount_minor], ["owed ", 540]);
  w.advance(7200);
  const s = await logsOf(() => refundAll(w, "msg_del_refund", "ord_del"));
  assert.equal(s.out.status, 202);
  assert.match(rec.note, /^paid /);
  assert.deepEqual(w.supa._refundsOwed().filter((x) => x.order_ref === "ord_del"), []);
  assert.deepEqual(w.supa.tables.used_refunds.map((u) => [u.lot, u.credits, u.user_id]), [["polar:ord_del", 40, null]]);
  assert.deepEqual(s.logs, ["alarm: refund exceeds unused credits polar msg_del_refund deleted"]);
  // the same refund again: nothing more
  const again = await logsOf(() => refundAll(w, "msg_del_refund2", "ord_del"));
  assert.equal(again.out.status, 202);
  assert.equal(w.supa.tables.used_refunds.length, 1);
});

test("a deleted account's purchase at the reseller (the twin of schema_pg.sql 11y): a part off the later claim; Polar's older total", async () => {
  const w = await makeWorld();
  buy(w, USER, 100, "rr_c", { daysAgo: 5, provider: "acme", country: "US" });   // a made-up reseller whose refunds are single parts
  buy(w, OTHER, 100, "rp_1", { daysAgo: 3, price: 1100, country: "US" });
  assert.equal((await w.call("POST", "/api/account/delete", { body: { refund: false } })).status, 200);
  assert.equal((await w.call("POST", "/api/account/delete", { body: { refund: false }, user: OTHER })).status, 200);
  const rr = (o) => w.supa._retainedRefund({ p_full: false, p_cumulative: false, ...o });
  const a = rr({ p_provider: "acme", p_order: "rr_c", p_key: "part_c1", p_num: null, p_den: null, p_amount: 300, p_currency: "USD" });
  assert.deepEqual([a.state, a.credits, a.used, a.paid], ["done", 30, 0, false]);
  assert.equal(w.supa._claimRefund({ p_order: "rr_c" }).claimed, 1);
  assert.deepEqual([keptPurchase(w, "rr_c").note.slice(0, 8), keptPurchase(w, "rr_c").amount_minor], ["claimed ", 700]);
  const p = (key, num, amount) => rr({ p_provider: "polar", p_order: "rp_1", p_key: key, p_num: num, p_den: 1000, p_amount: amount,
    p_currency: "USD", p_cumulative: true });
  const p2 = p("2", 500, 550);
  assert.deepEqual([p2.state, p2.credits, p2.used], ["done", 50, 0]);
  assert.equal(p("1", 100, 110).state, "old");
  const p3 = p("3", 1000, 1100);
  assert.deepEqual([p3.state, p3.credits, p3.used, p3.paid], ["done", 100, 0, true]);
  assert.equal(p("3", 1000, 1100).state, "in");
  assert.deepEqual(w.supa.tables["retention.records"].filter((r) => r.kind === "refund" && String(r.provider_ref).startsWith("polar:rp_1:"))
    .map((r) => [r.provider_ref, r.amount_minor]), [["polar:rp_1:2", 550], ["polar:rp_1:3", 550]]);
  assert.deepEqual(w.supa.tables.used_refunds, []);
});

test("deleted without a refund, claimed after day 14: the amount at the claim (90 %), not the day of the deletion", async () => {
  const w = await makeWorld();
  buy(w, USER, 100, "ord_claim", { daysAgo: 13, country: "US" });
  assert.equal((await w.call("POST", "/api/account/delete", { body: { refund: false } })).status, 200);
  const rec = keptPurchase(w, "ord_claim");
  assert.equal(rec.amount_minor, 1000);
  w.advance(10 * 86400);   // day 23
  assert.equal((await w.call("POST", "/api/refund/claim", { token: "", body: { order: "ord_claim" } })).status, 200);
  assert.match(rec.note, /^claimed /);
  assert.equal(rec.amount_minor, 900);
  assert.deepEqual(w.supa._refundsOwed().filter((x) => x.order_ref === "ord_claim").map((x) => x.amount_minor), [900]);
});

test("a deleted account's closure breach at 14 days + 3 h: 90 %, by the exact time (UTC days 14 apart)", async () => {
  const w = await makeWorld({ now: Date.UTC(2026, 10, 24, 23, 0, 0) });
  buy(w, USER, 100, "ord_breach", { daysAgo: 14 + 3 / 24, country: "US" });
  assert.equal((await w.call("POST", "/api/account/delete", { body: { refund: false } })).status, 200);
  const r = w.supa._operatorRefund("ord_breach", "closure_breach");
  assert.deepEqual([r.ok, r.amount_minor], [true, 900]);
  // 13 days + 23 h: still 100 %
  const v = await makeWorld({ now: Date.UTC(2026, 10, 24, 23, 0, 0) });
  buy(v, USER, 100, "ord_breach", { daysAgo: 14 - 1 / 24, country: "US" });
  assert.equal((await v.call("POST", "/api/account/delete", { body: { refund: false } })).status, 200);
  assert.equal(v.supa._operatorRefund("ord_breach", "closure_breach").amount_minor, 1000);
});

test("service failure (a): the 72 h count from the rerun's start, not from its settle", async () => {
  const w = await makeWorld();
  buy(w, USER, 100, "ord_sf", { daysAgo: 200 });
  const s = w.supa;
  const hold = (n) => s.holdNamed({ p_user: USER, p_job: "j1", p_credits: n, p_free_per_month: 0, p_since: iso(w.now - 30 * DAY), p_engine: "a" });
  hold(5);
  s._settleCredits({ p_user: USER, p_job: "j1", p_used: 5, p_pages: 1, p_boxes: 1 });
  hold(2);
  s._settleCredits({ p_user: USER, p_job: "j1", p_used: 3, p_back: true });   // the first failure on our side
  w.advance(3600);
  hold(2);   // the rerun starts 1 h later
  w.advance(72 * 3600);
  s._settleCredits({ p_user: USER, p_job: "j1", p_used: 1, p_back: true });   // and fails 73 h after the first
  const job = s.tables.jobs[0];
  assert.ok(job.ours_fail_at);
  assert.equal(job.ours_fail2_at ?? null, null);
  assert.deepEqual(s._operatorRefund("ord_sf", "service_failure"), { ok: false, reason: "not_met" });
});

test("a used-credit refund after the deletion still counts; a new account of the same mailbox is blocked", async () => {
  const w = await makeWorld();
  const HASH = "c".repeat(64);
  const decide = (user, hash) => w.supa._freeDecide({ p_user: user, p_mail_hash: hash, p_disposable: false, p_ip_hash: null, p_ip_cap: 0, p_ip_days: 7 });
  w.supa._profileFor(USER);
  assert.deepEqual(decide(USER, HASH), { ok: true, state: "ok" });
  buy(w, USER, 100, "ord_del2a", { daysAgo: 20 });
  spend(w, USER, 40);
  await logsOf(() => refundAll(w, "msg_del2a_refund", "ord_del2a"));
  assert.equal(w.supa.tables.used_refunds.length, 1);
  buy(w, USER, 100, "ord_del2b", { daysAgo: 20 });
  spend(w, USER, 40);
  assert.equal((await w.call("POST", "/api/account/delete", { body: { refund: false } })).status, 200);
  w.advance(7200);
  const s2 = await logsOf(() => refundAll(w, "msg_del2b_refund", "ord_del2b"));
  assert.equal(s2.out.status, 202);
  assert.deepEqual(s2.logs, ["alarm: refund exceeds unused credits polar msg_del2b_refund deleted",
    "alarm: refund of used credits: account blocked polar msg_del2b_refund deleted"]);
  assert.deepEqual(w.supa.tables.used_refunds.map((u) => [u.lot, u.credits]), [["polar:ord_del2a", 40], ["polar:ord_del2b", 40]]);
  assert.match(keptPurchase(w, "ord_del2b").note, /^paid /);
  assert.equal(w.supa.tables.retired_lots.find((x) => x.lot === "polar:ord_del2b").mail_hash, HASH);
  w.supa._profileFor(OTHER);
  decide(OTHER, HASH);   // a new account of that mailbox (no free pages either: the mailbox was used)
  const other = w.supa.tables.profiles.find((p) => p.id === OTHER);
  assert.ok(other.refund_block_until && Date.parse(other.refund_block_until) > w.now + 300 * DAY);
  assert.equal(w.supa._allowance(OTHER, 10), 0);
});

for (const status of ["lost", "prevented"]) {
  test(`a Polar dispute ${status} delivered before its created event: the unused credits go, the purchase closes, no block`, async () => {
    const w = await makeWorld();
    buy(w, USER, 100, "ord_lost", { daysAgo: 20 });
    const s = await logsOf(async () => [
      (await polarSend(w, "msg_lost_end", polarDispute("dispute.updated", "ord_lost", status))).status,
      (await polarSend(w, "msg_lost_take", polarDispute("dispute.created", "ord_lost", "needs_response"))).status]);
    assert.deepEqual(s.out, [202, 202]);
    assert.deepEqual(s.logs.filter((l) => l.startsWith("alarm: chargeback")), ["alarm: chargeback polar msg_lost_end end ended", "alarm: chargeback polar msg_lost_take take late"]);
    assert.equal(w.supa.balance(USER), 0);
    assert.equal(w.supa._paidLots(USER, 0)[0].lot_state, "chargeback");
    assert.equal((await w.call("GET", "/api/account")).data.pay_block ?? null, null);
    // nothing left to refund: a reseller refund of it now takes nothing and counts no used credits
    assert.equal(w.supa.tables.used_refunds.length, 0);
    // the same end state in the usual order
    const v = await makeWorld();
    buy(v, USER, 100, "ord_lost", { daysAgo: 20 });
    await logsOf(async () => {
      await polarSend(v, "msg_lost_take", polarDispute("dispute.created", "ord_lost", "needs_response"));
      await polarSend(v, "msg_lost_end", polarDispute("dispute.updated", "ord_lost", status));
    });
    assert.deepEqual([v.supa.balance(USER), v.supa._paidLots(USER, 0)[0].lot_state, (await v.call("GET", "/api/account")).data.pay_block ?? null],
      [0, "chargeback", null]);
  });

  test(`a Polar dispute ${status} delivered before its created event voids a deleted account's kept purchase (no claim)`, async () => {
    const w = await makeWorld();
    buy(w, OTHER, 100, "ord_dlost", { daysAgo: 20 });
    assert.equal((await w.call("POST", "/api/account/delete", { body: { refund: false }, user: OTHER })).status, 200);
    assert.match(keptPurchase(w, "ord_dlost").note, /^claimable until /);
    const s = await logsOf(async () => [
      (await polarSend(w, "msg_dlost_end", polarDispute("dispute.updated", "ord_dlost", status))).status,
      (await polarSend(w, "msg_dlost_take", polarDispute("dispute.created", "ord_dlost", "needs_response"))).status]);
    assert.deepEqual(s.out, [202, 202]);
    assert.deepEqual(s.logs.filter((l) => l.startsWith("alarm: chargeback")), ["alarm: chargeback polar msg_dlost_end end ended deleted", "alarm: chargeback polar msg_dlost_take take late deleted"]);
    const rec = keptPurchase(w, "ord_dlost");
    assert.match(rec.note, /^void dispute; was claimable until /);
    assert.equal(rec.amount_minor, 0);
    assert.equal(w.supa._claimRefund({ p_order: "ord_dlost" }).claimed, 0);
    assert.equal(keptPurchase(w, "ord_dlost").amount_minor, 0);
    assert.deepEqual(w.supa.tables["retention.records"].filter((r) => r.kind === "dispute").map((r) => r.note), [`dispute lost ${w.supa._today()}`]);
  });
}
