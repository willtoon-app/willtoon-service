// SPDX-License-Identifier: AGPL-3.0-only
// Credits that come back to a purchase closed before (schema.sql late_back): the end of a project that held them, a
// failure on our side, after a refund, a dispute, the operator's chargeback, the 5-year lapse or the account's deletion.
// They are never spendable once the money went back for them, wait with a purchase in dispute, and stay the account's when
// they were paid for and not paid back. Lines of play on the JavaScript twin; test/schema_pg.sql 9k plays the same lines
// on a real Postgres (the lists are the same, word by word).
import "../testlib/webcrypto.mjs";
import { test } from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { readFileSync } from "node:fs";
import { makeWorld, startedProject, runLastTask, USER } from "../testlib/world.mjs";

const iso = (ms) => new Date(ms).toISOString();

/**
 * One line for a new account, and how it ends:
 *   buy:<order>:<credits>:<days ago> (10 cents a credit) | give:<n> | hold:<project>:<n> | end:<project>:<used in all> |
 *   fail:<project>:<used in all> (our failure: the total may fall) | page: / done: the same by the page rule |
 *   take: / won: / lost:<order>:<dispute> | void:<order> (the operator's chargeback) | op:<order> (the operator's refund) |
 *   ask:<order> (the account's own refund) | gone:<order> (a refund at the reseller takes the unused credits) |
 *   paid:<order>:<money so far> (its row, naming the purchase: all that is refunded of it) | part:<order>:<money so far>
 *   (a row whose credits stay) | lapse:<order> | close:owe / close:claim (the account's deletion)
 * -> [what refused or skipped …] <balance>/<free of it> <order>:<unused><state's first letter>:<taken> … | <used refunds>
 */
async function play(ops) {
  const w = await makeWorld({ env: { FREE_PAGES_PER_MONTH: "0" } }), s = w.supa, u = USER;
  const since = iso(w.now - 3600000);
  let said = "";
  for (const o of ops.split(" ")) {
    const [f, x, y, z] = o.split(":"), d = `pl_${x}`, dsp = { p_provider: "polar", p_order: d, p_kind: "dispute", p_dispute: `d${y}` };
    const part = { p_user: u, p_provider: "polar", p_lot: `polar:${d}`, p_ref: `refund:polar:${d}:${y}`, p_amount: Number(y), p_currency: "USD", p_cumulative: true };
    const DO = {
      buy: () => { s.tables.credits_ledger.push({ id: ++s.seq, user_id: u, delta: Number(y), reason: "purchase:polar", job_id: null, ref: `polar:${d}`,
        amount_minor: y * 10, currency: "USD", country: "US", created_at: iso(w.now - z * 86400000) }); },
      give: () => { s._ledgerAdd(u, Number(x), "grant", null, `grant:${s.seq}`); },
      hold: () => s._holdCredits({ p_user: u, p_job: x, p_credits: Number(y), p_free_per_month: 0, p_since: since, p_asked: "quote", p_agreed: Number(y) }),
      end: () => { s._settleCredits({ p_user: u, p_job: x, p_used: Number(y), p_pages: 1, p_boxes: 1 }); },
      fail: () => { s._settleCredits({ p_user: u, p_job: x, p_used: Number(y), p_pages: 1, p_boxes: 1, p_back: true }); },
      page: () => s._holdPages({ p_user: u, p_job: x, p_pages: Number(y), p_free_per_month: 0, p_since: since }),
      done: () => { s._settlePages({ p_user: u, p_job: x, p_done: Number(y) }); },
      take: () => { s._disputeTake(dsp); },
      won: () => { s._disputeBack(dsp); },
      lost: () => { s._disputeEnd(dsp); },
      void: () => { s._recordChargeback(d, "fraud"); },
      op: () => s._operatorRefund(d, "closure"),
      ask: () => s._requestRefund({ p_user: u, p_orders: [d] }),
      gone: () => s._requestRefund({ p_user: u, p_orders: [d], p_reseller: true }),
      paid: () => s._refundPart({ ...part, p_on_lot: true, p_paid: Math.floor(Number(y) / 10) }),
      part: () => s._refundPart(part),
      lapse: () => {
        const b = s.tables.credits_ledger.find((r) => r.ref === `polar:${d}`), t = new Date(b.created_at);
        t.setUTCFullYear(t.getUTCFullYear() - 5);
        b.created_at = t.toISOString();
        s._expireLots();
      },
      close: () => { s._retireAccount({ p_user: u, p_refund: x === "owe" }); },
    };
    const v = DO[f]();
    const res = v && (v.reason || (v.skipped && v.skipped[0] && v.skipped[0].code) || (v.state && v.state !== "written" ? v.state : null));
    if (res) said += `${res} `;
  }
  if (ops.includes("close:")) {
    return said + s.tables["retention.records"].filter((r) => r.kind === "purchase").sort((a, b) => (a.provider_ref < b.provider_ref ? -1 : 1))
      .map((k) => [k.provider_ref.slice(3), k.unused, k.note && k.note.replace(/\d{4}-\d\d-\d\d/g, "D"), k.amount_minor].filter((q) => q !== null && q !== undefined).join(" ")).join(", ");
  }
  const c = s._creditLots({ p_user: u }), byLot = (a, b) => (a < b ? -1 : 1);
  const taken = (ref) => 0 - s.tables.credits_ledger.filter((r) => r.lot === ref).reduce((n, r) => n + r.delta, 0);
  const strikes = s.tables.used_refunds.sort((a, b) => byLot(a.lot, b.lot)).map((r) => `${r.lot.slice(9)}=${r.credits}/${r.amount_minor}`);
  const until = (s.tables.profiles.find((r) => r.id === u) || {}).refund_block_until;
  return said + `${c.balance}/${c.free} ` + s._paidLots(u, 0).sort((a, b) => byLot(a.lot_order, b.lot_order))
    .map((l) => `${l.lot_order.slice(3)}:${l.lot_unused}${l.lot_state ? l.lot_state[0] : ""}:${taken(l.lot_ref)}`).join(" ")
    + (strikes.length ? ` | ${strikes.join(" ")}` : "") + (until && Date.parse(until) > w.now ? " blocked" : "");
}

const PLAYS = [
  ["a project that held credits when its purchase was closed by a dispute", [
    ["buy:A:100:20 hold:J:30 take:A:1 end:J:0",
      "0/0 A:0c:100"],
    ["buy:A:100:20 hold:J:30 take:A:1 end:J:0 won:A:1",
      "100/0 A:100:0"],
    ["buy:A:100:20 hold:J:100 take:A:1 end:J:30 won:A:1",
      "70/0 A:70:0"],
    ["buy:A:100:20 hold:J:30 take:A:1 won:A:1 end:J:0",
      "100/0 A:100:0"],
    ["buy:A:100:20 hold:J:30 take:A:1 lost:A:1 end:J:10",
      "0/0 A:0c:90"],
    ["buy:A:100:20 hold:J:30 take:A:1 end:J:10 lost:A:1",
      "0/0 A:0c:90"],
    ["buy:A:100:20 hold:J:30 void:A end:J:0",
      "0/0 A:0c:100"],
    ["buy:A:100:20 page:J:30 take:A:1 done:J:10",
      "0/0 A:0c:90"],
    ["buy:A:100:20 page:J:30 take:A:1 done:J:10 won:A:1",
      "90/0 A:90:0"],
    ["buy:A:100:20 hold:J:30 take:A:1 take:A:2 won:A:1 end:J:0",
      "0/0 A:0c:100"],
    ["buy:A:100:20 hold:J:30 take:A:1 take:A:2 won:A:1 end:J:0 won:A:2",
      "100/0 A:100:0"],
    ["buy:A:100:20 hold:J:30 take:A:1 take:A:2 lost:A:1 end:J:0 won:A:2",
      "0/0 A:0c:100"],
    ["buy:A:100:20 hold:J:30 take:A:1 end:J:0 won:A:1 take:A:2 lost:A:2",
      "0/0 A:0c:100"],
    ["give:50 buy:A:100:20 hold:J:120 take:A:1 end:J:40",
      "10/10 A:0c:100"],
    ["give:50 buy:A:100:20 hold:J:120 take:A:1 end:J:40 won:A:1",
      "110/10 A:100:0"],
  ]],
  ["while credits are held the operator's refund waits, and nothing lapses", [
    ["buy:A:100:20 hold:J:30 op:A end:J:0 op:A",
      "busy 0/0 A:0r:100"],
    ["buy:A:100:20 hold:J:30 lapse:A end:J:10",
      "90/0 A:90:0"],
    ["buy:A:100:20 hold:J:30 lapse:A end:J:10 lapse:A",
      "0/0 A:0l:90"],
  ]],
  ["a failure on our side after the purchase went: the account keeps only what no refund has paid back", [
    ["buy:A:100:20 hold:J:30 end:J:30 ask:A fail:J:0",
      "30/30 A:0r:70"],
    ["buy:A:100:20 hold:J:30 end:J:30 ask:A paid:A:630 fail:J:0",
      "30/30 A:0r:70"],
    ["buy:A:100:20 hold:J:30 end:J:30 gone:A paid:A:1000",
      "0/0 A:0r:70 | A=30/300"],
    ["buy:A:100:20 hold:J:30 end:J:30 gone:A paid:A:1000 fail:J:0",
      "0/0 A:0r:100"],
    ["buy:A:100:20 hold:J:30 end:J:30 gone:A paid:A:1000 fail:J:10",
      "0/0 A:0r:90 | A=10/100"],
    ["buy:A:100:20 hold:J:30 end:J:30 gone:A paid:A:1000 fail:J:10 fail:J:0",
      "0/0 A:0r:100"],
    ["buy:A:100:20 hold:J:30 end:J:30 gone:A paid:A:900 fail:J:0",
      "10/10 A:0r:90"],
    ["buy:A:100:20 hold:J:30 end:J:30 lapse:A fail:J:0",
      "0/0 A:0l:100"],
    ["buy:A:100:20 hold:J:30 end:J:30 take:A:1 lost:A:1 fail:J:0",
      "0/0 A:0c:100"],
    ["buy:A:100:20 hold:J:30 end:J:30 take:A:1 fail:J:0 won:A:1",
      "100/0 A:100:0"],
  ]],
  ["the block after two refunds of used credits goes with one of them", [
    ["buy:A:100:20 hold:J:100 end:J:100 gone:A paid:A:1000 buy:B:100:10 hold:K:50 end:K:50 gone:B paid:B:1000",
      "nothing_unused 0/0 A:0r:0 B:0r:50 | A=100/1000 B=50/500 blocked"],
    ["buy:A:100:20 hold:J:100 end:J:100 gone:A paid:A:1000 buy:B:100:10 hold:K:50 end:K:50 gone:B paid:B:1000 fail:K:0",
      "nothing_unused 0/0 A:0r:0 B:0r:100 | A=100/1000"],
    ["buy:A:100:20 hold:J:100 end:J:100 gone:A paid:A:1000 buy:B:100:10 hold:K:50 end:K:50 gone:B paid:B:1000 fail:J:0",
      "nothing_unused 0/0 A:0r:100 B:0r:50 | B=50/500"],
    ["buy:A:100:20 hold:J:100 end:J:100 gone:A paid:A:1000 buy:B:100:10 hold:K:50 end:K:50 gone:B paid:B:1000 fail:K:20",
      "nothing_unused 0/0 A:0r:0 B:0r:80 | A=100/1000 B=20/200 blocked"],
  ]],
  ["the money goes back after the credits came back: what the account still has of them goes with it, as the other way round", [
    ["buy:A:100:20 hold:J:30 end:J:30 ask:A fail:J:0 paid:A:1000",
      "0/0 A:0r:100"],
    ["buy:A:100:20 hold:J:30 end:J:30 ask:A paid:A:1000 fail:J:0",
      "0/0 A:0r:100"],
    ["buy:A:100:20 hold:J:30 end:J:30 op:A fail:J:10 paid:A:1000",
      "0/0 A:0r:90 | A=10/100"],
    ["buy:A:100:20 hold:J:30 end:J:30 op:A paid:A:1000 fail:J:10",
      "0/0 A:0r:90 | A=10/100"],
    ["buy:A:100:20 hold:J:30 end:J:30 ask:A fail:J:0 paid:A:800 paid:A:900",
      "10/10 A:0r:90"],
    ["buy:A:100:20 hold:J:30 end:J:30 ask:A paid:A:800 fail:J:0 paid:A:900",
      "10/10 A:0r:90"],
    ["buy:A:100:20 hold:J:30 end:J:30 gone:A fail:J:0 paid:A:1000",
      "0/0 A:0r:100"],
    ["buy:A:100:20 hold:J:100 end:J:100 paid:A:200 fail:J:0 paid:A:1000",
      "0/0 A:0r:100"],
    ["buy:A:100:20 hold:J:100 end:J:100 paid:A:200 paid:A:1000 fail:J:0",
      "0/0 A:0r:100"],
    ["buy:A:100:20 hold:J:100 end:J:100 paid:A:200 fail:J:50 paid:A:1000",
      "0/0 A:0r:50 | A=50/500"],
    ["give:20 buy:A:100:20 hold:J:50 end:J:50 ask:A fail:J:0 paid:A:1000",
      "20/20 A:0r:100"],
    ["buy:A:100:20 hold:J:30 end:J:30 ask:A fail:J:0 hold:K:20 end:K:20 paid:A:1000",
      "0/0 A:0r:80 | A=20/200"],
    ["buy:A:100:20 hold:J:30 end:J:30 ask:A fail:J:0 hold:K:20 paid:A:1000 end:K:0 paid:A:1000",
      "busy 0/0 A:0r:100"],
    ["buy:A:100:20 hold:J:30 end:J:30 ask:A fail:J:0 hold:K:20 paid:A:800 end:K:20",
      "0/0 A:0r:80"],
    ["buy:A:100:20 buy:B:100:10 hold:J:130 end:J:130 ask:B fail:J:0 paid:B:1000",
      "100/0 A:100:0 B:0r:100"],
    ["buy:A:100:20 buy:B:100:10 hold:J:130 end:J:130 ask:B paid:B:1000 fail:J:0",
      "100/0 A:100:0 B:0r:100"],
    ["buy:A:100:20 buy:B:100:10 hold:J:30 end:J:30 ask:A fail:J:0 paid:A:1000",
      "100/0 A:0r:100 B:100:0"],
    ["buy:A:100:20 buy:B:100:10 hold:J:130 end:J:130 ask:B fail:J:110",
      "20/20 A:0:0 B:0r:70"],
    ["buy:A:100:20 buy:B:100:10 hold:J:130 end:J:130 ask:B fail:J:110 ask:A",
      "nothing_unused 20/20 A:0:0 B:0r:70"],
    ["buy:A:100:20 buy:B:100:10 hold:J:130 end:J:130 ask:B fail:J:110 take:A:1",
      "20/20 A:0c:0 B:0r:70"],
    ["buy:A:100:20 buy:B:100:10 hold:J:130 end:J:130 ask:B fail:J:110 paid:B:1000",
      "0/0 A:0:0 B:0r:90 | B=10/100"],
    ["buy:A:100:20 buy:B:100:10 hold:J:130 end:J:130 ask:B paid:B:1000 fail:J:110",
      "0/0 A:0:0 B:0r:90 | B=10/100"],
    ["buy:A:100:20 buy:B:100:10 hold:J:130 end:J:130 ask:B fail:J:90 paid:B:1000",
      "10/0 A:10:0 B:0r:100"],
    ["buy:A:100:20 buy:B:100:10 hold:J:30 end:J:30 ask:A ask:B fail:J:0 paid:B:1000 paid:A:900",
      "10/10 A:0r:90 B:0r:100"],
  ]],
  ["a dispute, or the operator's chargeback, after the credits came back: the same", [
    ["buy:A:100:20 hold:J:30 end:J:30 ask:A fail:J:0 take:A:1",
      "0/0 A:0c:100"],
    ["buy:A:100:20 hold:J:30 end:J:30 ask:A fail:J:0 take:A:1 won:A:1",
      "30/30 A:0r:70"],
    ["buy:A:100:20 hold:J:30 end:J:30 ask:A fail:J:0 take:A:1 lost:A:1",
      "0/0 A:0c:100"],
    ["buy:A:100:20 hold:J:30 end:J:30 ask:A fail:J:0 lost:A:1",
      "0/0 A:0c:100"],
    ["buy:A:100:20 hold:J:30 end:J:30 ask:A fail:J:0 void:A",
      "0/0 A:0c:100"],
    ["buy:A:100:20 hold:J:30 end:J:30 ask:A fail:J:10 take:A:1 fail:J:0 won:A:1",
      "30/30 A:0r:70"],
    ["buy:A:100:20 hold:J:30 end:J:30 ask:A fail:J:0 take:A:1 paid:A:900 won:A:1",
      "10/10 A:0r:90"],
    ["buy:A:100:20 hold:J:30 end:J:30 ask:A fail:J:0 take:A:1 take:A:2 won:A:1 won:A:2",
      "30/30 A:0r:70"],
    ["buy:A:100:20 hold:J:30 end:J:30 ask:A fail:J:0 take:A:1 won:A:1 paid:A:1000",
      "0/0 A:0r:100"],
    ["buy:A:100:20 hold:J:30 end:J:30 gone:A paid:A:900 fail:J:0 take:A:1",
      "0/0 A:0c:100"],
    ["buy:A:100:20 hold:J:30 end:J:30 gone:A paid:A:900 fail:J:0 take:A:1 won:A:1",
      "10/10 A:0r:90"],
    ["buy:A:100:20 hold:J:30 end:J:30 gone:A paid:A:900 fail:J:0 lost:A:1",
      "0/0 A:0c:100"],
    ["buy:A:100:20 hold:J:30 end:J:30 gone:A paid:A:900 fail:J:0 void:A",
      "0/0 A:0c:100"],
  ]],
  ["credits given back that a NEW project holds or used when the purchase is closed once more: the same as if it had ended before", [
    ["buy:A:100:20 hold:J:30 end:J:30 ask:A fail:J:0 hold:K:30 void:A end:K:0",
      "0/0 A:0c:100"],
    ["buy:A:100:20 hold:J:30 end:J:30 ask:A fail:J:0 hold:K:30 void:A end:K:30 fail:K:0",
      "0/0 A:0c:100"],
    ["buy:A:100:20 hold:J:30 end:J:30 ask:A fail:J:0 hold:K:30 void:A end:K:20 fail:K:10",
      "0/0 A:0c:90"],
    ["buy:A:100:20 hold:J:30 end:J:30 op:A fail:J:0 hold:K:30 void:A end:K:0",
      "0/0 A:0c:100"],
    ["buy:A:100:20 hold:J:30 end:J:30 ask:A fail:J:0 hold:K:20 void:A end:K:0",
      "0/0 A:0c:100"],
    ["buy:A:100:20 hold:J:30 end:J:30 ask:A fail:J:0 page:K:30 void:A done:K:10",
      "0/0 A:0c:90"],
    ["buy:A:100:20 hold:J:30 end:J:30 ask:A fail:J:0 hold:K:30 take:A:1 end:K:0",
      "0/0 A:0c:100"],
    ["buy:A:100:20 hold:J:30 end:J:30 ask:A fail:J:0 hold:K:30 take:A:1 end:K:10 lost:A:1",
      "0/0 A:0c:90"],
    ["buy:A:100:20 hold:J:30 end:J:30 ask:A fail:J:0 hold:K:30 lost:A:1 end:K:0",
      "0/0 A:0c:100"],
    ["buy:A:100:20 hold:J:30 end:J:30 ask:A fail:J:0 hold:K:30 take:A:1 end:K:0 won:A:1",
      "30/30 A:0r:70"],
    ["buy:A:100:20 hold:J:30 end:J:30 ask:A fail:J:0 hold:K:30 take:A:1 won:A:1 end:K:0",
      "30/30 A:0r:70"],
    ["buy:A:100:20 hold:J:30 end:J:30 ask:A fail:J:0 hold:K:30 take:A:1 won:A:1 take:A:2 end:K:0",
      "0/0 A:0c:100"],
    ["buy:A:100:20 hold:J:30 end:J:30 ask:A fail:J:0 hold:K:30 end:K:30 paid:A:1000 fail:K:0",
      "0/0 A:0r:100"],
    ["buy:A:100:20 hold:J:30 end:J:30 ask:A fail:J:0 hold:K:30 end:K:30 paid:A:1000 fail:K:10",
      "0/0 A:0r:90 | A=10/100"],
    ["buy:A:100:20 hold:J:30 end:J:30 ask:A fail:J:0 hold:K:30 end:K:30 paid:A:900 fail:K:0",
      "10/10 A:0r:90"],
    ["buy:A:100:20 hold:J:30 end:J:30 ask:A fail:J:0 hold:K:30 end:K:30 paid:A:900 fail:K:20",
      "0/0 A:0r:80 | A=10/100"],
    ["buy:A:100:20 hold:J:30 end:J:30 ask:A fail:J:0 hold:K:30 paid:A:630 end:K:0",
      "30/30 A:0r:70"],
    ["buy:A:100:20 hold:J:30 end:J:30 ask:A fail:J:0 hold:K:30 end:K:30 paid:A:1000 buy:B:100:10 hold:L:100 end:L:100 gone:B paid:B:1000",
      "nothing_unused 0/0 A:0r:70 B:0r:0 | A=30/300 B=100/1000 blocked"],
    ["buy:A:100:20 hold:J:30 end:J:30 ask:A fail:J:0 hold:K:30 end:K:30 paid:A:1000 buy:B:100:10 hold:L:100 end:L:100 gone:B paid:B:1000 fail:K:0",
      "nothing_unused 0/0 A:0r:100 B:0r:0 | B=100/1000"],
    ["buy:A:100:20 hold:J:30 end:J:30 ask:A fail:J:0 hold:K:30 end:K:30 paid:A:1000 fail:K:0 buy:B:100:10 hold:L:100 end:L:100 gone:B paid:B:1000",
      "nothing_unused 0/0 A:0r:100 B:0r:0 | B=100/1000"],
  ]],
  ["the same beside another purchase: never the credits of that one, never those of a hold made after", [
    ["buy:A:100:20 hold:J:30 end:J:30 ask:A fail:J:0 buy:B:100:10 hold:K:130 void:A end:K:100",
      "0/0 A:0c:100 B:0:0"],
    ["buy:A:100:20 hold:J:30 end:J:30 ask:A fail:J:0 buy:B:100:10 hold:K:130 void:A end:K:0",
      "100/0 A:0c:100 B:100:0"],
    ["buy:A:100:20 hold:J:30 end:J:30 ask:A fail:J:0 buy:B:100:10 hold:K:110 void:A end:K:80",
      "20/0 A:0c:100 B:20:0"],
    ["buy:A:100:20 hold:J:30 end:J:30 ask:A fail:J:0 buy:B:100:10 hold:K:130 void:A end:K:130 fail:K:100",
      "0/0 A:0c:100 B:0:0"],
    ["buy:A:100:20 hold:J:30 end:J:30 ask:A fail:J:0 buy:B:100:10 hold:K:130 take:A:1 end:K:100 won:A:1",
      "30/30 A:0r:70 B:0:0"],
    ["buy:A:100:20 hold:J:30 end:J:30 ask:A fail:J:0 buy:B:100:10 hold:K:130 end:K:130 paid:A:1000 fail:K:100",
      "0/0 A:0r:100 B:0:0"],
    ["buy:A:100:20 hold:J:30 end:J:30 ask:A fail:J:0 give:40 hold:K:70 void:A end:K:0",
      "40/40 A:0c:100"],
    ["buy:A:100:20 hold:J:30 end:J:30 ask:A fail:J:0 hold:K:30 end:K:30 void:A give:50 hold:L:50 end:L:0",
      "50/50 A:0c:70"],
    ["buy:A:100:20 hold:J:30 end:J:30 ask:A fail:J:0 hold:K:30 void:A give:50 hold:L:50 end:K:30 end:L:0",
      "50/50 A:0c:70"],
    ["buy:A:100:20 hold:J:30 end:J:30 ask:A buy:B:100:10 hold:I:30 end:I:30 ask:B fail:J:0 fail:I:0 hold:K:40 void:A end:K:0",
      "30/30 A:0c:100 B:0r:70"],
    ["buy:A:100:20 hold:J:30 end:J:30 ask:A buy:B:100:10 hold:I:30 end:I:30 ask:B fail:J:0 fail:I:0 hold:K:40 void:A void:B end:K:0",
      "0/0 A:0c:100 B:0c:100"],
  ]],
  ["credits given back that a new project used up are no used ones of a purchase bought after it", [
    ["buy:A:100:20 hold:J:30 end:J:30 ask:A fail:J:0 hold:K:30 end:K:30 buy:B:100:10",
      "100/0 A:0r:70 B:100:0"],
    ["buy:A:100:20 hold:J:30 end:J:30 ask:A fail:J:0 hold:K:30 end:K:30 buy:B:100:10 ask:B",
      "0/0 A:0r:70 B:0r:100"],
    ["buy:A:100:20 hold:J:30 end:J:30 ask:A fail:J:0 hold:K:30 end:K:30 buy:B:100:10 take:A:1",
      "100/0 A:0c:70 B:100:0"],
    ["buy:A:100:20 hold:J:30 end:J:30 ask:A fail:J:0 hold:K:30 end:K:30 buy:B:100:10 void:A",
      "100/0 A:0c:70 B:100:0"],
    ["buy:A:100:20 hold:J:30 end:J:30 ask:A fail:J:0 hold:K:30 end:K:30 buy:B:100:10 paid:A:1000",
      "100/0 A:0r:70 B:100:0 | A=30/300"],
    ["buy:A:100:20 hold:J:30 end:J:30 ask:A fail:J:0 hold:K:30 end:K:30 buy:B:100:10 void:A fail:K:0",
      "100/0 A:0c:100 B:100:0"],
    ["buy:A:100:20 hold:J:30 end:J:30 ask:A fail:J:0 hold:K:30 end:K:30 buy:B:100:10 hold:L:50 end:L:50 buy:C:100:5",
      "150/0 A:0r:70 B:50:0 C:100:0"],
    ["buy:A:100:20 hold:J:30 end:J:30 ask:A fail:J:0 hold:K:30 end:K:30 buy:B:100:10 ask:B buy:C:100:5",
      "100/0 A:0r:70 B:0r:100 C:100:0"],
    ["buy:A:100:20 hold:J:30 end:J:30 ask:A fail:J:0 hold:K:30 buy:B:100:10 end:K:10",
      "120/20 A:0r:70 B:100:0"],
    ["buy:A:100:20 hold:J:30 end:J:30 ask:A fail:J:0 hold:K:30 buy:B:100:10 void:A end:K:10",
      "100/0 A:0c:90 B:100:0"],
    ["buy:A:100:20 hold:J:30 end:J:30 ask:A fail:J:0 give:20 hold:K:50 end:K:50 buy:B:100:10",
      "100/0 A:0r:70 B:100:0"],
    ["buy:A:100:20 hold:J:30 end:J:30 ask:A fail:J:0 hold:K:30 end:K:30 buy:B:100:10 close:owe",
      "A 70 owed D 630, B 100 owed D 1000"],
  ]],
  ["... nor of a second one bought after it", [
    ["buy:A:100:20 hold:J:30 end:J:30 ask:A fail:J:0 hold:K:30 end:K:30 buy:B:100:10 buy:C:100:5 hold:L:190 end:L:190 void:C fail:L:170",
      "0/0 A:0r:70 B:0:0 C:0c:30"],
    ["buy:A:100:20 hold:J:30 end:J:30 ask:A fail:J:0 hold:K:30 end:K:30 buy:B:100:10 buy:C:100:5 hold:L:190 end:L:190 take:C:1 fail:L:170",
      "0/0 A:0r:70 B:0:0 C:0c:30"],
    ["buy:A:100:20 hold:J:30 end:J:30 ask:A fail:J:0 hold:K:30 end:K:30 buy:B:100:10 buy:C:100:5 hold:L:190 end:L:190 gone:C paid:C:1000 fail:L:170",
      "0/0 A:0r:70 B:0:0 C:0r:30 | C=70/700"],
    ["buy:A:100:20 hold:J:30 end:J:30 ask:A fail:J:0 hold:K:30 end:K:30 buy:B:100:10 give:20 buy:C:100:5 hold:L:210 end:L:210 void:C fail:L:190",
      "0/0 A:0r:70 B:0:0 C:0c:30"],
  ]],
  ["... nor spent free ones given after it", [
    ["buy:A:100:20 hold:J:30 end:J:30 ask:A fail:J:0 hold:K:30 end:K:30 give:20 buy:B:100:10 hold:L:110 end:L:110",
      "10/0 A:0r:70 B:10:0"],
    ["buy:A:100:20 hold:J:30 end:J:30 ask:A fail:J:0 hold:K:30 end:K:30 give:20 buy:B:100:10 hold:L:110 end:L:110 ask:B",
      "0/0 A:0r:70 B:0r:10"],
    ["buy:A:100:20 hold:J:30 end:J:30 ask:A fail:J:0 hold:K:30 end:K:30 give:20 buy:B:100:10 hold:L:110 end:L:110 void:B fail:L:60",
      "0/0 A:0r:70 B:0c:60"],
    ["buy:A:100:20 hold:J:30 end:J:30 ask:A fail:J:0 buy:B:100:10 hold:K:130 end:K:130 give:50 buy:C:100:5 hold:M:60 end:M:60",
      "90/0 A:0r:70 B:0:0 C:90:0"],
  ]],
  ["... nor of one won back after it", [
    ["buy:A:100:20 hold:J:30 end:J:30 ask:A fail:J:0 buy:B:100:10 take:B:1 hold:K:30 end:K:30 won:B:1",
      "100/0 A:0r:70 B:100:0"],
    ["buy:A:100:20 hold:J:30 end:J:30 ask:A fail:J:0 buy:B:100:10 take:B:1 hold:K:30 end:K:30 won:B:1 ask:B",
      "0/0 A:0r:70 B:0r:100"],
    ["buy:A:100:20 hold:J:30 end:J:30 ask:A fail:J:0 buy:B:100:10 hold:L:40 end:L:40 take:B:1 hold:K:30 end:K:30 won:B:1",
      "60/0 A:0r:70 B:60:0"],
    ["buy:A:100:20 hold:J:30 end:J:30 ask:A fail:J:0 buy:B:100:10 hold:L:40 end:L:40 take:B:1 hold:K:30 end:K:30 won:B:1 take:B:2",
      "0/0 A:0r:70 B:0c:60"],
    ["buy:A:100:20 hold:J:30 end:J:30 ask:A fail:J:0 buy:B:100:10 take:B:1 hold:K:30 end:K:30 won:B:1 buy:C:100:5 hold:L:150 end:L:150",
      "50/0 A:0r:70 B:0:0 C:50:0"],
  ]],
  ["... and when the first one's money then takes free credits given since, never more is shown than the balance", [
    ["buy:A:100:20 hold:J:60 end:J:60 ask:A fail:J:0 hold:K:60 end:K:60 buy:B:100:10 give:40 paid:A:1000 hold:L:60 end:L:60",
      "40/0 A:0r:80 B:40:0 | A=20/200"],
    ["buy:A:100:20 hold:J:60 end:J:60 ask:A fail:J:0 hold:K:60 end:K:60 buy:B:100:10 give:40 paid:A:1000 hold:L:60 end:L:60 ask:B",
      "0/0 A:0r:80 B:0r:40 | A=20/200"],
    ["buy:A:100:20 hold:J:60 end:J:60 ask:A fail:J:0 hold:K:60 end:K:60 buy:B:100:10 give:40 void:A fail:K:30 hold:L:60 end:L:60",
      "50/0 A:0c:100 B:50:0"],
    ["buy:A:100:20 hold:J:60 end:J:60 ask:A fail:J:0 hold:K:60 end:K:60 buy:B:100:10 give:40 void:A buy:C:100:5 hold:L:160 end:L:160 void:C fail:L:120",
      "0/0 A:0c:80 B:0:0 C:0c:80"],
  ]],
  ["a refund at the reseller and a dispute", [
    ["buy:A:100:20 hold:J:30 take:A:1 paid:A:1000 end:J:0",
      "0/0 A:0c:100"],
    ["buy:A:100:20 hold:J:30 take:A:1 paid:A:1000 end:J:0 won:A:1",
      "0/0 A:0r:100"],
    ["buy:A:100:20 hold:J:30 take:A:1 paid:A:1000 won:A:1 end:J:0",
      "0/0 A:0r:100"],
    ["buy:A:100:20 hold:J:30 take:A:1 end:J:0 paid:A:1000 won:A:1",
      "0/0 A:0r:100"],
    ["buy:A:100:20 part:A:200 hold:J:100 take:A:1 end:J:0 won:A:1",
      "100/0 A:100:0"],
    ["buy:A:100:20 hold:J:30 end:J:30 take:A:1 paid:A:900 fail:J:0 won:A:1",
      "10/10 A:0r:90"],
    ["buy:A:100:20 hold:J:30 end:J:30 ask:A take:A:1 fail:J:0",
      "0/0 A:0c:100"],
    ["buy:A:100:20 hold:J:30 end:J:30 ask:A take:A:1 fail:J:0 won:A:1",
      "30/30 A:0r:70"],
    ["buy:A:100:20 hold:J:30 end:J:30 ask:A take:A:1 fail:J:0 paid:A:1000 won:A:1",
      "0/0 A:0r:100"],
  ]],
  ["two purchases: a hold names none, the closed one's part is what it would show as unused", [
    ["buy:A:100:20 buy:B:100:10 hold:J:150 take:A:1 end:J:120",
      "80/0 A:0c:0 B:80:0"],
    ["buy:A:100:20 buy:B:100:10 hold:J:150 take:A:1 end:J:60",
      "100/0 A:0c:40 B:100:0"],
    ["buy:A:100:20 buy:B:100:10 hold:J:150 take:A:1 end:J:60 won:A:1",
      "140/0 A:40:0 B:100:0"],
    ["buy:A:100:20 buy:B:100:10 hold:J:150 take:B:1 end:J:120",
      "0/0 A:0:0 B:0c:80"],
    ["buy:A:100:20 buy:B:100:10 hold:J:150 take:B:1 end:J:120 won:B:1",
      "80/0 A:0:0 B:80:0"],
    ["buy:A:100:20 buy:B:100:10 hold:J:150 take:B:1 end:J:60",
      "40/0 A:40:0 B:0c:100"],
    ["buy:A:100:20 buy:B:100:10 hold:J:150 take:B:1 end:J:60 won:B:1",
      "140/0 A:40:0 B:100:0"],
    ["buy:A:100:20 buy:B:100:10 hold:J:150 take:A:1 take:B:1 end:J:70",
      "0/0 A:0c:30 B:0c:100"],
    ["buy:A:100:20 buy:B:100:10 hold:J:150 take:B:1 take:A:1 end:J:70 won:B:1 won:A:1",
      "130/0 A:30:0 B:100:0"],
    ["buy:A:100:20 buy:B:100:10 take:A:1 hold:K:50 end:K:0",
      "100/0 A:0c:100 B:100:0"],
    ["buy:A:100:20 buy:B:100:10 hold:K:50 take:A:1 end:K:0",
      "100/0 A:0c:100 B:100:0"],
    ["buy:A:100:20 buy:B:100:10 hold:J:100 take:A:1 hold:K:100 end:J:0",
      "0/0 A:0c:100 B:0:0"],
    ["buy:A:100:20 buy:B:100:10 hold:J:100 take:A:1 hold:K:100 end:K:100 end:J:0 won:A:1",
      "100/0 A:0:0 B:100:0"],
    ["buy:A:100:20 buy:B:100:10 hold:J:30 end:J:30 take:A:1 hold:J:20 end:J:50 fail:J:10 won:A:1",
      "190/0 A:90:0 B:100:0"],
    ["buy:A:100:20 buy:B:100:10 take:A:1 take:A:2 won:A:1 hold:K:50 end:K:50",
      "50/0 A:0c:100 B:50:0"],
  ]],
  ["the account deleted while credits are held: what a dispute won, or its loss, leaves", [
    ["buy:A:100:20 hold:J:30 take:A:1 close:claim",
      "A 100 void dispute; was claimable until D; amount 900 0"],
    ["buy:A:100:20 hold:J:30 take:A:1 close:claim won:A:1",
      "A 100 claimable until D 900"],
    ["buy:A:100:20 hold:J:30 take:A:1 close:owe won:A:1",
      "A 100 owed D 900"],
    ["buy:A:100:20 hold:J:30 take:A:1 lost:A:1 close:claim",
      "A 0 void dispute 0"],
    ["buy:A:100:20 buy:B:100:10 hold:J:150 take:A:1 close:claim won:A:1",
      "A 100 claimable until D 900, B 100 claimable until D 1000"],
    ["buy:A:100:20 hold:J:100 take:A:1 paid:A:1000 close:claim won:A:1",
      "A 0 void dispute 0"],
  ]],
];

for (const [title, cases] of PLAYS)
  test(title, async () => {
    const wrong = [];
    for (const [ops, want] of cases) {
      const got = await play(ops);
      if (got !== want) wrong.push(`${ops} => ${got}, want ${want}`);
    }
    assert.deepEqual(wrong, []);
  });

test("schema_pg.sql plays the same lines on a real Postgres", () => {
  const sql = readFileSync(new URL("./schema_pg.sql", import.meta.url), "utf8");
  for (const [ops, want] of PLAYS.flatMap((p) => p[1])) assert.ok(sql.includes(`  ('${ops}',\n   '${want}')`), ops);
});

// ---- refunds at the reseller (Polar's order.refunded, made up) and disputes, with a project that holds credits
const POLAR_KEY = Buffer.from("dGVzdHNlY3JldA==", "base64");   // the test world's Polar secret after "whsec_"
const ORDER = "ord_l", DSP = { p_provider: "polar", p_order: ORDER, p_kind: "dispute", p_dispute: "dsp_l" };
const NET = 1000;   // the price of the 100 credits, no tax
async function world(o = {}) {
  const w = await makeWorld({ env: { FREE_PAGES_PER_MONTH: "0" } });
  if (o.buy !== false) w.supa.tables.credits_ledger.push({ id: ++w.supa.seq, user_id: USER, delta: 100, reason: "purchase:polar", job_id: null,
    ref: `polar:${ORDER}`, amount_minor: NET, currency: "USD", created_at: iso(w.now - 20 * 86400000) });
  return w;
}
const hold = (w, n, job = "job") => assert.equal(w.supa._holdCredits({ p_user: USER, p_job: job, p_credits: n, p_free_per_month: 0,
  p_since: iso(w.now - 3600000), p_asked: "quote", p_agreed: n }).ok, true);
const ends = (w, used, job = "job", back = false) => w.supa._settleCredits({ p_user: USER, p_job: job, p_used: used, p_pages: 1, p_boxes: 1, p_back: back });
/** order.refunded: `soFar` = everything refunded of the order until now */
async function refunded(w, soFar, { currency = "usd", id = `msg_${soFar}` } = {}) {
  const raw = JSON.stringify({ type: "order.refunded", timestamp: iso(w.now), data: { id: ORDER, status: soFar === NET ? "refunded" : "partially_refunded",
    net_amount: NET, refunded_amount: soFar, refunded_tax_amount: 0, currency } });
  const ts = Math.floor(w.now / 1000), sig = createHmac("sha256", POLAR_KEY).update(`${id}.${ts}.${raw}`).digest("base64");
  const logs = [], saved = console.error;
  console.error = (...a) => logs.push(a.join(" "));
  try {
    const r = await w.handle(new Request("https://api.example.test/webhooks/polar", { method: "POST", body: raw,
      headers: { "Content-Type": "application/json", "webhook-id": id, "webhook-timestamp": String(ts), "webhook-signature": `v1,${sig}` } }), w.env);
    return [r.status, ...logs.map((l) => l.replace(/^alarm: /, "").replace(` polar ${id}`, ""))];
  } finally {
    console.error = saved;
  }
}
const lot = (w) => w.supa._paidLots(USER, 0).map((l) => [l.lot_unused, l.lot_state])[0];
const recorded = (w) => w.supa.tables.credits_ledger.filter((r) => String(r.ref).startsWith(`refund:polar:${ORDER}:`)).reduce((n, r) => n + r.amount_minor, 0);
const strikes = (w) => w.supa.tables.used_refunds.map((u) => u.credits);
const WAITS = "refund waits for a running project";

test("the whole price refunded while a dispute is open and a project holds credits: recorded at once; what it gives back goes with the rest", async () => {
  const w = await world();
  hold(w, 30);
  w.supa._disputeTake(DSP);
  assert.deepEqual(await refunded(w, 1000), [202, "refund of a charged-back or lapsed order"]);
  ends(w, 0);
  assert.deepEqual([w.supa.balance(USER), lot(w), strikes(w)], [0, [0, "chargeback"], []]);
  w.supa._disputeBack(DSP);
  assert.deepEqual([w.supa.balance(USER), lot(w), strikes(w), recorded(w)], [0, [0, "refunded"], [], 1000]);
});

test("a part refunded while a dispute is open and a project holds credits: one that would close the purchase waits for the project (503), then it is measured against all", async () => {
  for (const [n, held, used, line, after] of [[900, 30, 0, "refund of a charged-back or lapsed order", 0], [650, 30, 30, "refund of a charged-back or lapsed order", 0],
    [650, 30, 0, "refund not taken back partial", 100], [200, 100, 0, "refund not taken back partial", 100], [200, 100, 90, "refund of a charged-back or lapsed order", 0]]) {
    const w = await world(), at = `${n}, ${used} of ${held} used`;
    hold(w, held);
    w.supa._disputeTake(DSP);
    assert.deepEqual(await refunded(w, n), [503, WAITS], at);
    assert.deepEqual([recorded(w), w.supa.tables.webhook_events.length], [0, 0], at);
    ends(w, used);
    assert.deepEqual(await refunded(w, n), [202, line], at);
    w.supa._disputeBack(DSP);
    assert.deepEqual([w.supa.balance(USER), recorded(w), strikes(w)], [after, n, []], at);
  }
});

test("a small part refunded while a dispute is open and a project holds credits: recorded at once, as on an open purchase", async () => {
  const w = await world();
  hold(w, 30);
  w.supa._disputeTake(DSP);
  assert.deepEqual(await refunded(w, 200), [202, "refund not taken back partial"]);
  ends(w, 0);
  w.supa._disputeBack(DSP);
  assert.deepEqual([w.supa.balance(USER), lot(w), recorded(w)], [100, [100, null], 200]);
});

test("a part refunded while a dispute is open, a finished project nobody read yet: settled first, no 503", async () => {
  const w = await world();
  await startedProject(w);
  await runLastTask(w);   // done, 2 pages lettered: never read, so its hold is still open
  w.supa._disputeTake(DSP);
  assert.equal(w.supa.tables.jobs[0].status, "held");
  assert.deepEqual(await refunded(w, 900), [202, "refund of a charged-back or lapsed order"]);
  assert.equal(w.supa.tables.jobs[0].status, "settled");
  w.supa._disputeBack(DSP);
  assert.deepEqual([w.supa.balance(USER), lot(w)], [0, [0, "refunded"]]);
});

test("the dispute won between the refund's read and its row, all the credits held or used: looked at again, never a row on an open purchase", async () => {
  const wonBefore = (w) => {
    const orig = w.supa.handle.bind(w.supa);
    let done = false;
    w.supa.handle = (url, init) => {
      if (!done && new URL(url).pathname.endsWith("/rpc/refund_part")) { done = true; w.supa._disputeBack(DSP); }
      return orig(url, init);
    };
  };
  // all held: the take waits for the project, then takes what it gives back
  const w = await world();
  hold(w, 100);
  w.supa._disputeTake(DSP);
  wonBefore(w);
  assert.deepEqual(await refunded(w, 1000), [503, WAITS]);
  assert.deepEqual([recorded(w), lot(w)], [0, [0, null]]);
  ends(w, 0);
  assert.deepEqual([await refunded(w, 1000), w.supa.balance(USER), lot(w), strikes(w)], [[202], 0, [0, "refunded"], []]);
  // all used: used credits were refunded, as without the dispute
  const u = await world();
  hold(u, 100);
  ends(u, 100);
  u.supa._disputeTake(DSP);
  wonBefore(u);
  assert.deepEqual(await refunded(u, 1000), [202, "refund exceeds unused credits"]);
  assert.deepEqual([u.supa.balance(USER), lot(u), strikes(u)], [0, [0, "refunded"], [100]]);
});

test("a part that closed the purchase beside a dispute, the dispute won, then the rest refunded: unused credits are no used ones", async () => {
  for (const used of [0, 30]) {
    const w = await world();
    hold(w, 30);
    ends(w, used);
    w.supa._disputeTake(DSP);
    assert.deepEqual(await refunded(w, 900), [202, "refund of a charged-back or lapsed order"]);
    w.supa._disputeBack(DSP);
    assert.deepEqual(await refunded(w, 1000), used ? [202, "refund exceeds unused credits"] : [202]);
    assert.deepEqual([w.supa.balance(USER), strikes(w)], [0, used ? [used] : []]);
  }
});

test("used credits refunded, given back by a failure on our side, then the rest refunded: they go with the money, none counts as used", async () => {
  const w = await world();
  hold(w, 30);
  ends(w, 30);
  assert.deepEqual([await refunded(w, 900), strikes(w)], [[202, "refund exceeds unused credits"], [20]]);
  ends(w, 0, "job", true);
  assert.deepEqual([w.supa.balance(USER), strikes(w)], [10, []]);   // 90 credits paid back, 70 of them unused then: 10 are the account's
  assert.deepEqual([await refunded(w, 1000), strikes(w), w.supa.balance(USER)], [[202], [], 0]);
});

const CLOSINGS = {
  "the account's own refund": (w) => w.supa._requestRefund({ p_user: USER, p_orders: [ORDER] }),
  "the operator's refund": (w) => w.supa._operatorRefund(ORDER, "closure"),
  "a small refund of the used-up purchase": (w) => refunded(w, 200),
};
test("the whole price refunded after the purchase closed, and a failure on our side before or after it: the same end, no credits beside the money", async () => {
  for (const [name, close] of Object.entries(CLOSINGS)) for (const left of [0, 10, 20]) {
    const small = name.startsWith("a small"), ends2 = [];
    for (const moneyFirst of [true, false]) {
      const w = await world(), used = small ? 100 : 30;
      hold(w, used);
      ends(w, used);
      await close(w);
      if (!moneyFirst) ends(w, left, "job", true);
      const r = await refunded(w, 1000);
      if (moneyFirst) ends(w, left, "job", true);
      assert.deepEqual(r, moneyFirst || left ? [202, "refund exceeds unused credits"] : [202], `${name}, ${left} stay used, ${moneyFirst}`);
      ends2.push([w.supa.balance(USER), lot(w), strikes(w), recorded(w)]);
    }
    assert.deepEqual(ends2, [1, 2].map(() => [0, [0, "refunded"], left ? [left] : [], 1000]), `${name}, ${left} stay used`);
  }
});

test("given-back credits that a running project holds: the refund waits for it (503), then takes what it leaves; what it used counts", async () => {
  const w = await world();
  hold(w, 30);
  ends(w, 30);
  w.supa._requestRefund({ p_user: USER, p_orders: [ORDER] });
  ends(w, 0, "job", true);
  hold(w, 30, "next");
  assert.deepEqual(await refunded(w, 1000), [503, WAITS]);
  assert.equal(recorded(w), 0);
  ends(w, 10, "next");
  assert.deepEqual([await refunded(w, 1000), w.supa.balance(USER), strikes(w)], [[202, "refund exceeds unused credits"], 0, [10]]);
});

test("given-back credits that a new project used before the whole price was refunded, and a failure of that one too: gone, and no used ones are left to count", async () => {
  for (const [name, close] of Object.entries(CLOSINGS).slice(0, 2)) for (const [soFar, left] of [[1000, 0], [900, 10]]) {
    const w = await world();
    hold(w, 30);
    ends(w, 30);
    await close(w);
    ends(w, 0, "job", true);
    hold(w, 30, "next");
    assert.deepEqual([await refunded(w, soFar), recorded(w)], [[503, WAITS], 0], name);
    ends(w, 30, "next");
    assert.deepEqual([await refunded(w, soFar), w.supa.balance(USER), strikes(w)], [[202, "refund exceeds unused credits"], 0, [30 - left]], name);
    ends(w, 0, "next", true);
    assert.deepEqual([w.supa.balance(USER), strikes(w), lot(w)], [left, [], [0, "refunded"]], `${name}, ${soFar}`);
  }
});

test("credits given back after the account's own refund, then a dispute: they wait with it, come back when it is won, are gone when it is lost", async () => {
  for (const [what, want] of [["_disputeBack", 30], ["_disputeEnd", 0]]) for (const first of [true, false]) {
    const w = await world();
    hold(w, 30);
    ends(w, 30);
    w.supa._requestRefund({ p_user: USER, p_orders: [ORDER] });
    if (first) ends(w, 0, "job", true);
    w.supa._disputeTake(DSP);
    if (!first) ends(w, 0, "job", true);
    assert.equal(w.supa.balance(USER), 0);
    w.supa[what](DSP);
    assert.equal(w.supa.balance(USER), want, `${what}, given back ${first ? "before" : "after"} the dispute`);
    await refunded(w, 1000);
    assert.deepEqual([w.supa.balance(USER), strikes(w)], [0, []], what);
  }
});

test("a refund in another currency than the amount owed, or with none: 'refund below the amount owed' (it left the list, nobody can compare)", async () => {
  for (const currency of ["eur", "x"]) {
    const w = await world();
    assert.equal(w.supa._requestRefund({ p_user: USER, p_orders: [ORDER] }).ok, true);
    assert.deepEqual(w.supa._refundsOwed().map((o) => o.amount_minor), [900]);
    assert.deepEqual(await refunded(w, 900, { currency }), [202, "refund below the amount owed"], currency);
    assert.deepEqual(w.supa._refundsOwed(), [], currency);
  }
});

test("the account's history names the purchase of credits that came back late", async () => {
  const w = await world();
  hold(w, 30);
  w.supa._disputeTake(DSP);
  ends(w, 10);
  const h = (await w.call("GET", "/api/account/history")).data;
  assert.deepEqual(h.ledger.filter((l) => l.kind === "late_back").map((l) => [l.credits, l.provider, l.order, l.project]), [[-20, "polar", ORDER, null]]);
  assert.equal(h.balance, 0);
});

// One refund event, a dispute and a project's end at any moment of its database calls: the end is what the refund leaves
// without the dispute. The dispute opens before call `i` and is won before call `j`, the project ends before call `e`.
async function anyMoment(n, used, i, j, e) {
  const w = await world();
  hold(w, 30);
  const orig = w.supa.handle, todo = [[e, () => ends(w, used)], [i, () => w.supa._disputeTake(DSP)], [j, () => w.supa._disputeBack(DSP)]].filter((x) => x[0] !== null);
  let calls = 0;
  const step = (k) => { for (const x of todo) if (x[1] && k >= x[0]) { const f = x[1]; x[1] = null; f(); } };
  step(0);
  w.supa.handle = (...a) => { step(++calls); return orig.apply(w.supa, a); };
  let r = await refunded(w, n);
  w.supa.handle = orig;
  step(Infinity);
  const first = r;
  if (r[0] === 503) r = await refunded(w, n);   // delivered again
  assert.equal(r[0], 202);
  return { w, calls, first };
}
for (const [n, used] of [[1000, 0], [1000, 30], [900, 0], [900, 30], [200, 0], [200, 30]])
  test(`a refund of ${n} of 1000, a dispute won and a project that ends with ${used} of its 30 credits used, at any moment`, async () => {
    const { calls } = await anyMoment(n, used, null, null, 0);
    const over = Math.max(n / 10 - (100 - used), 0);
    let seen = 0;
    for (let e = 0; e <= calls + 1; e++) for (let i = 0; i <= calls + 1; i++) for (const j of [...Array.from({ length: calls + 2 - i }, (_, k) => i + k), null]) {
      const { w } = await anyMoment(n, used, i, j, e), at = `opened ${i}, won ${j}, ended ${e}`;
      seen++;
      if (j === null) w.supa._disputeBack(DSP);   // decided long after
      assert.equal(recorded(w), n, `${at}: recorded`);
      assert.deepEqual([w.supa.balance(USER), lot(w)], n >= 900 ? [0, [0, "refunded"]] : [100 - used, [100 - used, null]], at);
      assert.ok(strikes(w).length === 0 || (strikes(w).length === 1 && strikes(w)[0] === over), `${at}: used credits refunded ${strikes(w)}`);
    }
    assert.ok(seen > 200, `${seen} orders`);
  });

// A failure on our side gives used credits back at any moment of the refund event's database calls (also between its two
// steps, the take and the row): never credits beside the money, never unused credits counted as used ones.
for (const [n, used, stay] of [[1000, 30, 0], [1000, 30, 10], [1000, 100, 0], [900, 30, 0], [900, 30, 20], [900, 100, 40]])
  test(`a refund of ${n} of 1000, ${used} credits used, and a failure on our side gives back all but ${stay} at any moment of it`, async () => {
    const paid = n / 10, seen = new Set();
    for (let e = 0; e < 40; e++) {
      const w = await world();
      hold(w, used);
      ends(w, used);
      const orig = w.supa.handle;
      let calls = 0, done = false;
      const give = () => { if (!done) { done = true; ends(w, stay, "job", true); } };
      if (e === 0) give();
      w.supa.handle = (...a) => { if (++calls === e) give(); return orig.apply(w.supa, a); };
      let r = await refunded(w, n);
      w.supa.handle = orig;
      const during = done;
      give();
      if (r[0] === 503) r = await refunded(w, n);
      assert.equal(r[0], 202);
      const bal = w.supa.balance(USER), at = `given back before call ${e}`;
      assert.equal(recorded(w), n, at);
      // what no refund paid back may stay (it came back after the purchase closed); before, it goes with the purchase
      assert.ok(bal === 0 || bal === Math.max(100 - stay - paid, 0), `${at}: ${bal} credits left`);
      assert.deepEqual(strikes(w), paid > 100 - stay ? [paid - (100 - stay)] : [], at);
      seen.add(bal);
      if (!during) break;
      assert.ok(e < 39);
    }
    if (n === 1000) assert.deepEqual([...seen], [0]);
  });

test("a refund, the account's own refund, a project's end, the deletion and a dispute that is won, one after the other in any order: as without the dispute", async () => {
  const STEPS = {
    refund: async (w, o) => { const r = await refunded(w, o.n); w.again = r[0] === 503; },
    end: (w, o) => ends(w, o.used),
    fail: (w) => ends(w, 0, "job", true),
    take: (w) => w.supa._disputeTake(DSP),
    back: (w) => w.supa._disputeBack(DSP),
    ask: (w) => w.supa._requestRefund({ p_user: USER, p_orders: [ORDER] }),
    delete: (w, o) => w.supa._retireAccount({ p_user: USER, p_refund: o.owe }),
  };
  const owed = (w) => w.supa._refundsOwed().map((x) => x.amount_minor).filter((x) => x > 0);
  const run = async (o, steps) => {
    const w = await world();
    hold(w, 30);
    for (const s of steps) await STEPS[s](w, o);
    if (w.again) await STEPS.refund(w, o);
    const gone = steps.includes("delete"), now = [w.supa.balance(USER), gone ? null : lot(w)], due = owed(w), used = strikes(w);
    if (gone) w.supa._claimRefund({ p_order: ORDER });
    else w.supa._requestRefund({ p_user: USER, p_orders: [ORDER] });
    return { now, due, then: owed(w), used };
  };
  const put = (steps, s) => Array.from({ length: steps.length + 1 }, (_, i) => [...steps.slice(0, i), s, ...steps.slice(i)]);
  const after = (steps, a, b) => !steps.includes(a) || !steps.includes(b) || steps.indexOf(a) > steps.indexOf(b);
  const wrong = [];
  let seen = 0, k7 = 0;
  const every = process.env.LATE_ALL ? 1 : 7;   // (all of them were run once: thousands)
  for (const n of [200, 900, 1000]) for (const used of [0, 10])
    for (const plain of [["end"], ["end", "fail"]]) for (const more of [["refund"], ["ask", "refund"], ["refund", "ask"], ["ask"], []]) {
      let bases = [plain];
      for (const s of more) bases = bases.flatMap((b) => put(b, s));
      bases = [...new Set(bases.map(String))].map((b) => b.split(","));
      const all = [...bases.map((b) => [false, b]), ...bases.flatMap((b) => [true, false].flatMap((owe) => put(b, "delete")
        // (nothing of a project, no request comes after the deletion)
        .filter((s) => after(s, "delete", "end") || s.indexOf("end") > s.indexOf("delete")).map((s) => [owe, s.filter((x, k) => !(["end", "fail", "ask"].includes(x) && k > s.indexOf("delete")))])))];
      for (const [owe, base] of [...new Set(all.map((x) => JSON.stringify(x)))].map((x) => JSON.parse(x))) {
        const o = { n, used, owe };
        let plainEnd = null;
        for (const steps of put(base, "take").flatMap((s) => put(s, "back").filter((x) => after(x, "back", "take")))) {
          if (k7++ % every) continue;
          plainEnd ||= await run(o, base);
          const got = await run(o, steps);
          seen++;
          const open = (s) => steps.indexOf(s) > steps.indexOf("take") && steps.indexOf(s) < steps.indexOf("back");
          // (asked while the bank holds the credits: refused, as nothing is unused then)
          const want = open("ask") ? await run(o, base.filter((s) => s !== "ask")) : plainEnd;
          // (used credits refunded while a dispute is open are not counted: the rule for a charged-back purchase)
          if (!got.used.length) got.used = want.used;
          if (JSON.stringify(got) !== JSON.stringify(want)) wrong.push(`${n} ${used} used ${owe ? "owed " : ""}${steps.join(" > ")}: ${JSON.stringify(got)}, without the dispute ${JSON.stringify(want)}`);
        }
      }
    }
  assert.ok(seen > 400, `${seen} orders`);
  assert.deepEqual(wrong.slice(0, 12), [], `${wrong.length} of ${seen} orders differ`);
});
