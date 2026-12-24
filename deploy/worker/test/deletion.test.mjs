// SPDX-License-Identifier: AGPL-3.0-only
// Account deletion keeps only the pseudonymous record the law asks for (schema.sql retention.records; Korean e-commerce
// act §6, decree §6 ①): exactly the listed fields, nothing of another user, safe to repeat (also after a failure
// half-way), purged after 3 / 5 years; the history route and the dry run. Unused paid credits follow the refund
// rules (test/refund.test.mjs has the refund line itself): owed or claimable, forfeited only for a purchase that is
// not Korean and more than 12 months old, with a warning in the dry run.
import "../testlib/webcrypto.mjs";
import { test } from "node:test";
import assert from "node:assert/strict";
import { makeWorld, startedProject, runLastTask, statusWrites, payRefFor, USER, OTHER } from "../testlib/world.mjs";
import { RETAINED_COLUMNS, addYears } from "../testlib/fakes.mjs";
import { purgeDaily } from "../src/index.js";
import { csvCell, CSV_COLUMNS } from "../src/account.js";

const TODAY = "2026-11-24";   // the world's clock (testlib/world.mjs)
const kept = (w) => w.supa.tables["retention.records"];
const byKind = (w, k) => kept(w).filter((r) => r.kind === k);
let seq = 1000;
function buy(w, user, credits, ref, reason = "purchase:polar", price = null, currency = null, country = null, at = w.now) {
  w.supa.tables.credits_ledger.push({ id: ++seq, user_id: user, delta: credits, reason, job_id: null, ref,
    created_at: new Date(at).toISOString(), amount_minor: price, currency, country });
}

/** USER: 100 credits bought for 100.00 USD, one project lettered on credits (2 pages), one failed (its hold comes
 *  back); OTHER bought too. */
async function paidWorld(env = {}) {
  const w = await makeWorld({ env: { FREE_PAGES_PER_MONTH: "0", ...env } });
  buy(w, USER, 100, "polar:ord_01made_up_order", "purchase:polar", 10000, "USD");
  buy(w, OTHER, 50, "polar:0b1c2d3e-made-up-order", "purchase:polar");
  const ch = await startedProject(w);
  await runLastTask(w);
  assert.equal((await w.call("GET", `/api/projects/${ch.id}`)).data.state, "done");   // settled: 2 credits used
  const ch2 = await startedProject(w);
  w.advance(60);
  await statusWrites(w, ch2.id, { state: "failed", n_pages: 2, n_done: 0, error_code: "fault" });
  await startedProject(w, { user: OTHER });
  return { w, ch, ch2 };
}

// bought today, 2 of 100 used: within 14 days the unused part comes back whole (98 × 100.00 / 100 = 98.00)
const LOT98 = { order: "ord_01made_up_order", provider: "polar", day: TODAY, credits: 100, unused: 98, amount_minor: 9800,
  currency: "USD", percent: 100, code: "full_within_14_days", expires: "2031-11-24" };

test("dry run: what is kept, for how long, the paid credits' refund per purchase; nothing deleted, nothing refunded; finished projects settled", async () => {
  const { w, ch2 } = await paidWorld();
  const before = JSON.parse(JSON.stringify(w.supa.tables));
  const r = await w.call("POST", "/api/account/delete?dry=1", { body: {} });
  assert.equal(r.status, 200);
  // 100 bought - 2 used; the failed project's 2 held credits count as the user's (they come back when it settles);
  // within 14 days: 98 × 100.00 / 100 = 98.00
  assert.deepEqual(r.data, { ok: true, dry: true, busy: false, paid_credits: 98, free_credits: 0, lots: [LOT98],
    totals: [{ currency: "USD", amount_minor: 9800 }], fee_percent: 10, full_refund_days: 14, refund_days: 120, kr_refund_years: 5,
    claim_years: 5, payout_business_days: 3,
    kept: { purchase: 1, refund: 0, usage: 1, closing: 1, deletion: 1 }, keep_years: 5, dispute_years: 3, balance: 98,
    warnings: [{ code: "paid_credits_refundable", credits: 98, years: 5 }, { code: "records_kept", purchases: 1, projects: 1, years: 5 }] });
  // nothing deleted, nothing refunded: no record kept, every row and object still there, the sign-in user too
  assert.deepEqual(w.supa.tables["retention.records"], []);
  assert.deepEqual(w.supa.tables["retention.pending"], []);
  for (const t of ["profiles", "jobs", "webhook_events"]) assert.deepEqual(w.supa.tables[t].length, before[t].length, t);
  assert.ok(w.r2.keys(`u/${USER}/`).length > 0 && w.r2.keys(`ch/${USER}/`).length > 0);
  assert.equal(w.supa.deletedUsers, undefined);
  // the only change: the failed project nobody read is settled (its 2 held credits back: one release row)
  const added = w.supa.tables.credits_ledger.slice(before.credits_ledger.length);
  assert.deepEqual(added.map((x) => [x.user_id, x.reason, x.delta, x.job_id]), [[USER, "release", 2, ch2.id]]);
  assert.equal(w.supa.tables.jobs.find((j) => j.user_id === USER && j.id === ch2.id).status, "settled");
  assert.ok(!w.supa.tables.credits_ledger.some((x) => /^refund/.test(x.reason)));
});

test("dry run = the real call's amounts: a finished project nobody read is settled first (delete and refund)", async () => {
  const w = await makeWorld({ env: { FREE_PAGES_PER_MONTH: "0" } });
  buy(w, USER, 100, "polar:ord_04made_up_order", "purchase:polar", 10000, "USD");
  await startedProject(w);
  await runLastTask(w);   // done, 2 pages lettered: never read, so still held
  assert.equal(w.supa.tables.jobs[0].status, "held");
  const d = await w.call("POST", "/api/account/delete?dry=1", { body: {} });
  assert.deepEqual([d.data.busy, d.data.paid_credits, d.data.totals], [false, 98, [{ currency: "USD", amount_minor: 9800 }]]);
  assert.equal(w.supa.tables.jobs[0].status, "settled");
  const real = await w.call("POST", "/api/account/delete", { body: {} });
  assert.deepEqual([real.data.paid_credits, real.data.totals], [d.data.paid_credits, d.data.totals]);

  // the refund route: a failed project nobody read holds its credits; its dry run shows them back, the refund takes them
  const v = await makeWorld({ env: { FREE_PAGES_PER_MONTH: "0" } });
  buy(v, USER, 100, "polar:ord_05made_up_order", "purchase:polar", 10000, "USD");
  const c = await startedProject(v);
  v.advance(60);
  await statusWrites(v, c.id, { state: "failed", n_pages: 2, n_done: 0, error_code: "fault" });
  const rd = await v.call("POST", "/api/account/refund?dry=1", { body: {} });
  assert.deepEqual([rd.data.busy, rd.data.paid_credits, rd.data.lots[0].unused, rd.data.lots[0].amount_minor], [false, 100, 100, 10000]);
  assert.ok(!v.supa.tables.credits_ledger.some((x) => /^refund/.test(x.reason)));   // nothing refunded by the dry run
  const rr = await v.call("POST", "/api/account/refund", { body: { orders: ["ord_05made_up_order"] } });
  assert.equal(rr.status, 200, JSON.stringify(rr.data));
  assert.deepEqual([rr.data.credits_taken, rr.data.totals], [100, [{ currency: "USD", amount_minor: 10000 }]]);
});

test("deletion purges the sign-in provider's audit rows and sessions of the user, not another user's; -1 is an alarm only", async () => {
  const { w } = await paidWorld();
  w.supa.signInTrace(USER, "made-up-user@example.test");
  w.supa.signInTrace(OTHER, "made-up-other@example.test", "198.51.100.30");
  const audit = () => w.supa.tables["auth.audit_log_entries"];
  const logs = [];
  const saved = console.error;
  console.error = (...a) => logs.push(a.join(" "));
  try {
    assert.equal((await w.call("POST", "/api/account/delete", { body: {} })).status, 200);
  } finally {
    console.error = saved;
  }
  // the user's sign-in rows and the Auth delete's own row (the user named in traits) are gone; OTHER's stay
  assert.ok(!JSON.stringify(audit()).includes(USER), JSON.stringify(audit()));
  assert.ok(!JSON.stringify(audit()).includes("made-up-user@example.test"));
  assert.equal(audit().filter((r) => r.payload.actor_id === OTHER).length, 2);
  assert.deepEqual(w.supa.tables["auth.sessions"].map((s) => s.user_id), [OTHER]);
  assert.deepEqual(w.supa.tables["auth.refresh_tokens"].map((s) => s.user_id), [OTHER]);
  assert.ok(!logs.some((l) => /alarm/.test(l)), logs.join("\n"));

  // the table out of reach (missing, or not the owner's to delete from): the deletion still succeeds, one fixed alarm line
  const v = (await paidWorld()).w;
  v.supa.signInTrace(USER, "made-up-user@example.test");
  v.supa.authBlocked = (t) => t === "auth.audit_log_entries";
  const logs2 = [];
  console.error = (...a) => logs2.push(a.join(" "));
  try {
    const r = await v.call("POST", "/api/account/delete", { body: {} });
    assert.deepEqual([r.status, r.data.ok], [200, true]);
    // the call itself failing: the same
    v.supa.failRpc = (fn) => fn === "rpc/purge_auth_traces";
    assert.equal((await v.call("POST", "/api/account/delete", { body: {} })).status, 200);
  } finally {
    console.error = saved;
  }
  assert.deepEqual(v.supa.deletedUsers, [USER]);
  const alarms = logs2.filter((l) => /alarm/.test(l));
  assert.deepEqual(alarms, ["alarm: auth traces not purged at deletion: audit -1 sessions 0 refresh_tokens 0",
    "alarm: auth traces not purged at deletion (call failed)"]);
  for (const l of logs2) assert.ok(!l.includes(USER) && !l.includes("@"), l);
  // the daily sweep takes what the purge could not reach, once it can
  v.supa.authBlocked = null;
  v.supa.failRpc = null;
  assert.ok(JSON.stringify(v.supa.tables["auth.audit_log_entries"]).includes(USER));
  const p = await purgeDaily(v.env, { fetch: v.fetch });
  assert.equal(p.auth_audit, 3);   // login + refresh + the Auth delete's own row
  assert.ok(!JSON.stringify(v.supa.tables["auth.audit_log_entries"]).includes(USER));
});

test("deletion keeps exactly the listed fields, nothing else and nothing of another user", async () => {
  const { w, ch } = await paidWorld();
  // the sign-in user cannot be deleted while its ledger rows exist (schema.sql: on delete restrict)
  const direct = await w.supa.handleAdmin(`https://proj.supabase.test/auth/v1/admin/users/${USER}`, { method: "DELETE" });
  assert.equal(direct.status, 500);
  const r = await w.call("POST", "/api/account/delete", { body: {} });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  assert.equal(r.data.ok, true);
  assert.deepEqual([r.data.paid_credits, r.data.refund, r.data.lots, r.data.kept],
    [98, false, [LOT98], { purchase: 1, refund: 0, usage: 1, closing: 1, deletion: 1 }]);
  const rows = kept(w);
  assert.equal(rows.length, 4);
  for (const row of rows) assert.deepEqual(Object.keys(row), RETAINED_COLUMNS);
  const rid = rows[0].retention_id;
  assert.ok(rows.every((x) => x.retention_id === rid) && rid !== USER);
  const strip = ({ id, retention_id, ...rest }) => rest;
  const five = addYears(TODAY, 5);
  const none = { unused: null, price_minor: null, amount_minor: null, currency: null, bought_at: null, claim_until: null };
  // deleted without a refund: the purchase's unused credits and their refund stay claimable with the order number;
  // not a Korean purchase (USD, no country): until 120 days after it was bought
  assert.deepEqual(strip(byKind(w, "purchase")[0]), { kind: "purchase", record_date: TODAY, provider: "polar", provider_ref: "ord_01made_up_order",
    credits: 100, pages: null, engine: null, note: "claimable until 2027-03-24", delete_after: five, unused: 98, price_minor: 10000,
    amount_minor: 9800, currency: "USD", bought_at: "2026-11-24T03:00:00.000Z", claim_until: "2027-03-24T03:00:00.000Z" });
  assert.deepEqual(strip(byKind(w, "usage")[0]), { kind: "usage", record_date: TODAY, provider: null, provider_ref: null,
    credits: 2, pages: 2, engine: "a", note: null, delete_after: five, ...none });
  assert.deepEqual(strip(byKind(w, "closing")[0]), { kind: "closing", record_date: TODAY, provider: null, provider_ref: null,
    credits: 98, pages: null, engine: null, note: "claimable", delete_after: five, ...none });
  const del = byKind(w, "deletion")[0];
  assert.equal(del.record_date, TODAY);
  assert.match(del.note, /^done 2026-11-24; deleted: pages, translations, project names, file names, settings, keys, e-mail, sign-in, profile, usage details$/);
  // no user id, project id or anything of OTHER in the store; the link user -> record is gone
  const text = JSON.stringify(rows);
  for (const bad of [USER, OTHER, ch.id, "0b1c2d3e", "@"]) assert.ok(!text.includes(bad), bad);
  assert.deepEqual(w.supa.tables["retention.pending"], []);
  for (const t of ["profiles", "jobs", "credits_ledger"]) assert.ok(w.supa.tables[t].every((x) => (x.user_id || x.id) !== USER), t);
  assert.equal(w.supa.balance(OTHER), 50 - 2);
  for (const p of [`u/${USER}/`, `in/${USER}/`, `ch/${USER}/`]) assert.deepEqual(w.r2.keys(p), [], p);
  assert.deepEqual(w.supa.deletedUsers, [USER]);
});

test("a repeated delete answers ok and keeps nothing twice", async () => {
  const { w } = await paidWorld();
  assert.equal((await w.call("POST", "/api/account/delete", { body: {} })).status, 200);
  const once = JSON.stringify(kept(w));
  const again = await w.call("POST", "/api/account/delete", { body: {} });   // the old token is still valid for a while
  assert.equal(again.status, 200);
  assert.deepEqual([again.data.ok, again.data.balance, again.data.kept], [true, 0, { purchase: 0, refund: 0, usage: 0, closing: 0, deletion: 0 }]);
  assert.equal(JSON.stringify(kept(w)), once);
});

test("a delete that fails half-way is finished by asking again, with no duplicate record", async () => {
  const { w } = await paidWorld();
  // 1. the move fails: nothing moved, nothing deleted
  w.supa.failRpc = (fn) => fn === "rpc/retire_account";
  const a = await w.call("POST", "/api/account/delete", { body: {} });
  assert.deepEqual([a.status, a.data.code], [503, "accounts_error"]);
  assert.equal(kept(w).length, 0);
  assert.equal(w.supa.balance(USER), 98);
  assert.ok(w.r2.keys(`u/${USER}/`).length > 0);
  w.supa.failRpc = null;
  // 2. the move is done, the stored objects fail
  const realDelete = w.r2.delete.bind(w.r2);
  w.r2.delete = async () => { throw new Error("made-up R2 failure"); };
  const b = await w.call("POST", "/api/account/delete", { body: {} });
  assert.equal(b.status, 500);
  assert.equal(kept(w).length, 4);
  assert.equal(byKind(w, "deletion")[0].note.startsWith("pending;"), true);
  assert.ok(w.r2.keys(`u/${USER}/`).length > 0);
  w.r2.delete = realDelete;
  // a payment that arrives meanwhile is moved too, under the same random number; its credits join the closing balance
  buy(w, USER, 40, "polar:ord_02made_up_order");
  // 3. the sign-in user fails
  w.supa.failAdmin = () => true;
  const c = await w.call("POST", "/api/account/delete", { body: {} });
  assert.deepEqual([c.status, c.data.code], [503, "accounts_error"]);
  assert.deepEqual(w.r2.keys(`u/${USER}/`), []);
  w.supa.failAdmin = null;
  // 4. asked again: done
  const d = await w.call("POST", "/api/account/delete", { body: {} });
  assert.equal(d.status, 200);
  assert.deepEqual([d.data.balance, d.data.kept], [138, { purchase: 2, refund: 0, usage: 1, closing: 1, deletion: 1 }]);
  assert.equal(kept(w).length, 5);
  assert.equal(new Set(kept(w).map((x) => x.retention_id)).size, 1);
  assert.deepEqual([byKind(w, "closing").length, byKind(w, "closing")[0].credits], [1, 138]);
  assert.match(byKind(w, "deletion")[0].note, /^done 2026-11-24;/);
  assert.deepEqual(w.supa.tables["retention.pending"], []);
  assert.deepEqual(w.supa.deletedUsers, [USER]);
});

test("the daily purge: disputes after 3 years, the rest after 5; old webhook events and order references after 30 days", async () => {
  const { w } = await paidWorld();
  w.supa.tables.webhook_events.push({ provider: "polar", event_id: "msg_made_up", event_type: "order.paid",
    received_at: new Date(w.now).toISOString() });
  // an open order reference of the deleted user goes with the deletion; another user's stays its 30 days
  const mine = payRefFor(w, USER, "polar");
  const theirs = payRefFor(w, OTHER, "polar");
  await w.call("POST", "/api/account/delete", { body: {} });
  assert.deepEqual(w.supa.tables.pay_refs.map((r) => r.ref), [theirs]);
  assert.notEqual(mine, theirs);
  const rid = kept(w)[0].retention_id;
  // a dispute written by hand by the operator (schema.sql's example), kept 3 years
  kept(w).push(Object.fromEntries(RETAINED_COLUMNS.map((c) => [c, null])));
  Object.assign(kept(w).at(-1), { id: "d1", retention_id: rid, kind: "dispute", record_date: TODAY, note: "chargeback; outcome: refunded",
    delete_after: addYears(TODAY, 3) });
  const at = (day) => { w.now = Date.parse(`${day}T03:17:00Z`); return purgeDaily(w.env, { fetch: w.fetch }); };
  const logs = [];
  const saved = console.error;
  console.error = (...a) => logs.push(a.join(" "));
  try {
    // auth_audit: the sweep of audit rows naming a user that is gone (none: the deletion purged them already)
    // free_ips / free_mailboxes: the free allowance's guards (the deleted account's mailbox hash goes 12 months after
    // the deletion; the test requests carry no client address: no network rows; more in freeguard.test.mjs)
    const z = { pay_refs: 0, auth_audit: 0, free_ips: 0, free_mailboxes: 0, used_refunds: 0 };
    assert.deepEqual(await at("2026-12-23"), { records: 0, webhook_events: 0, ...z });
    assert.deepEqual(await at("2026-12-25"), { records: 0, webhook_events: 1, ...z, pay_refs: 1 });
    assert.deepEqual(w.supa.tables.pay_refs, []);
    assert.equal(w.supa.tables.free_mailboxes.filter((m) => m.user_id === null).length, 1);
    assert.deepEqual(await at("2027-11-23"), { records: 0, webhook_events: 0, ...z });
    assert.deepEqual(await at("2027-11-24"), { records: 0, webhook_events: 0, ...z, free_mailboxes: 1 });
    assert.deepEqual(w.supa.tables.free_mailboxes.filter((m) => m.user_id === null), []);
    assert.deepEqual(await at("2029-11-24"), { records: 0, webhook_events: 0, ...z });   // the last day of the 3 years
    assert.deepEqual(await at("2029-11-25"), { records: 1, webhook_events: 0, ...z });
    assert.deepEqual(kept(w).map((x) => x.kind).sort(), ["closing", "deletion", "purchase", "usage"]);
    assert.deepEqual(await at("2031-11-24"), { records: 0, webhook_events: 0, ...z });
    assert.deepEqual(await at("2031-11-25"), { records: 4, webhook_events: 0, ...z });
    assert.deepEqual(kept(w), []);
  } finally {
    console.error = saved;
  }
  assert.ok(logs.every((l) => /^purge records \d+ webhook_events \d+ pay_refs \d+ free_ips \d+ free_mailboxes \d+ used_refunds \d+$/.test(l)), logs.join("\n"));
  assert.equal(addYears("2028-02-29", 5), "2033-02-28");   // as Postgres' date + interval '5 years'
});

test("GET /api/account/history: own rows only, JSON and CSV; formula characters made harmless", async () => {
  const { w, ch } = await paidWorld();
  buy(w, USER, 10, 'acme:=HYPERLINK("http://x.test","a,b")', "purchase:acme");   // (a row of another, made-up provider reads the same)
  const j = await w.call("GET", "/api/account/history");
  assert.equal(j.status, 200);
  assert.equal(j.data.balance, 106);   // 110 bought, 2 used, 2 held for the failed project (not settled yet)
  assert.equal(j.data.date, TODAY);
  assert.deepEqual(j.data.ledger.map((r) => r.kind), ["purchase", "hold", "hold", "purchase"]);
  assert.deepEqual(j.data.ledger[0], { date: TODAY, kind: "purchase", credits: 100, provider: "polar", order: "ord_01made_up_order", project: null });
  assert.deepEqual(j.data.ledger[1], { date: TODAY, kind: "hold", credits: -2, provider: null, order: null, project: ch.id });
  assert.deepEqual(j.data.projects[0], { project: ch.id, date: TODAY, status: "settled", pages: 2, free_pages: 0, credits: 2, engine: "a" });
  assert.equal(j.data.projects[1].status, "held");
  const jt = JSON.stringify(j.data);
  assert.ok(!jt.includes(OTHER) && !jt.includes("0b1c2d3e") && !jt.includes(`hold:${USER}`));
  const c = await w.call("GET", "/api/account/history?format=csv");
  assert.equal(c.status, 200);
  assert.equal(c.headers.get("Content-Type"), "text/csv; charset=utf-8");
  assert.match(c.headers.get("Content-Disposition"), /^attachment; filename="willtoon-credits-20261124\.csv"$/);
  const text = c.data;
  assert.ok(text.endsWith("\r\n") && !text.includes(OTHER) && !text.includes(USER));
  const lines = text.slice(0, -2).split("\r\n");
  assert.equal(lines[0], CSV_COLUMNS.join(","));
  assert.equal(lines.length, 1 + 4 + 2 + 1);
  assert.equal(lines[1], `${TODAY},purchase,,,,100,polar,ord_01made_up_order`);
  assert.equal(lines[2], `${TODAY},hold,${ch.id},,,-2,,`);   // a number keeps its minus sign
  assert.equal(lines[4], `${TODAY},purchase,,,,10,acme,"'=HYPERLINK(""http://x.test"",""a,b"")"`);
  assert.equal(lines.at(-1), `${TODAY},balance,,,,106,,`);
  // every line has the header's 8 cells (a quoted cell may hold a comma)
  const cells = (l) => {   // RFC 4180 cells of one line
    const out = [];
    let i = 0;
    for (;;) {
      if (l[i] === '"') {
        let s = "";
        for (i++; ; i++) {
          if (l[i] === '"' && l[i + 1] === '"') { s += '"'; i++; } else if (l[i] === '"') { i++; break; } else s += l[i];
        }
        out.push(s);
      } else {
        const e = l.indexOf(",", i);
        out.push(l.slice(i, e < 0 ? l.length : e));
        i = e < 0 ? l.length : e;
      }
      if (i >= l.length) return out;
      assert.equal(l[i], ",", l);
      i++;
      if (i === l.length) return [...out, ""];
    }
  };
  for (const l of lines) assert.equal(cells(l).length, 8, l);
  assert.equal(cells(lines[4])[7], `'=HYPERLINK("http://x.test","a,b")`);
  for (const [v, want] of [["=1+2", "'=1+2"], ["+1", "'+1"], ["-1", "'-1"], ["@SUM(A1)", "'@SUM(A1)"], ["\tx", "'\tx"],
    ["a;b", '"a;b"'], [-3, "-3"], [null, ""], ["plain", "plain"]]) assert.equal(csvCell(v), want, String(v));
  assert.equal((await w.call("GET", "/api/account/history?format=xml")).data.code, "bad_format");
  // OTHER sees only its own
  const o = await w.call("GET", "/api/account/history", { user: OTHER });
  assert.deepEqual([o.data.balance, o.data.ledger[0].provider, o.data.ledger[0].order], [48, "polar", "0b1c2d3e-made-up-order"]);
  assert.ok(!JSON.stringify(o.data).includes(ch.id));
});

test("refund and delete: {refund: true} records each purchase's refund as owed; no setting or body forfeits", async () => {
  // the old forfeit setting is gone: a leftover DELETE_BALANCE changes nothing
  const { w } = await paidWorld({ DELETE_BALANCE: "forfeit" });
  assert.equal((await w.call("POST", "/api/account/delete", { body: { refund: "yes" } })).data.code, "bad_refund");
  assert.equal((await w.call("POST", "/api/account/delete", { body: { refund: 1 } })).status, 400);
  assert.equal(w.supa.balance(USER), 96);   // nothing happened (100 - 2 used - 2 held)
  const r = await w.call("POST", "/api/account/delete", { body: { refund: true } });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  assert.deepEqual([r.data.refund, r.data.paid_credits, r.data.totals], [true, 98, [{ currency: "USD", amount_minor: 9800 }]]);
  const p = byKind(w, "purchase")[0];
  assert.deepEqual([p.note, p.unused, p.amount_minor, p.currency, p.price_minor], [`owed ${TODAY}`, 98, 9800, "USD", 10000]);
  assert.deepEqual([byKind(w, "closing")[0].note, byKind(w, "closing")[0].credits], ["refund_owed", 98]);
  // what the operator sees (schema.sql refunds_owed): order number, reseller, amount, currency, since when
  assert.deepEqual(w.supa._refundsOwed(), [{ since: TODAY, kept_in: "deleted", provider: "polar", order_ref: "ord_01made_up_order",
    amount_minor: 9800, currency: "USD", credits: 98, why: `owed ${TODAY}` }]);
});

test("a purchase not Korean and older than 120 days: the dry run warns it is forfeited; a Korean one (country KR, or KRW without a country) keeps 90 %", async () => {
  const w = await makeWorld({ env: { FREE_PAGES_PER_MONTH: "0" } });
  const DAY = 86400000;
  const old = w.now - 400 * DAY;   // 2025-10-20
  buy(w, USER, 100, "polar:ord_06made_up_order", "purchase:polar", 10000, "USD", "US", old);
  buy(w, USER, 100, "polar:ord_07made_up_order", "purchase:polar", 14900, "KRW", "KR", old + 1000);
  buy(w, USER, 100, "polar:0b1c2d3e-made-up-krw", "purchase:polar", 14900, "KRW", null, old + 2000);
  buy(w, USER, 100, "polar:ord_08made_up_order", "purchase:polar", 14900, "KRW", "JP", old + 3000);   // KRW paid abroad: not Korean
  const d = await w.call("POST", "/api/account/delete?dry=1", { body: {} });
  assert.equal(d.status, 200);
  assert.deepEqual(d.data.lots.map((l) => [l.order, l.code, l.percent, l.amount_minor]), [
    ["ord_06made_up_order", "past_12_months", 0, 0],
    ["ord_07made_up_order", "fee", 90, 13410],
    ["0b1c2d3e-made-up-krw", "fee", 90, 13410],
    ["ord_08made_up_order", "past_12_months", 0, 0]]);
  assert.deepEqual(d.data.totals, [{ currency: "KRW", amount_minor: 26820 }]);
  assert.deepEqual(d.data.warnings.slice(0, 2), [{ code: "paid_credits_refundable", credits: 200, years: 5 },
    { code: "paid_credits_forfeited", credits: 200, days: 120 }]);
  // the real call: every purchase keeps its record 5 years from its day; the forfeited ones with amount 0, the Korean ones
  // claimable until their credits expire (the same 5 years)
  const r = await w.call("POST", "/api/account/delete", { body: {} });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  assert.deepEqual(byKind(w, "purchase").map((p) => [p.provider_ref, p.note, p.unused, p.amount_minor, p.delete_after]), [
    ["ord_06made_up_order", "forfeited", 100, 0, "2030-10-20"],
    ["ord_07made_up_order", "claimable until 2030-10-20", 100, 13410, "2030-10-20"],
    ["0b1c2d3e-made-up-krw", "claimable until 2030-10-20", 100, 13410, "2030-10-20"],
    ["ord_08made_up_order", "forfeited", 100, 0, "2030-10-20"]]);
  assert.equal(byKind(w, "closing")[0].note, "claimable");
  // deleted without a refund: nothing owed yet (a claim with the order number makes a Korean one owed; forfeited never)
  assert.equal(w.supa._refundsOwed().length, 0);
  // everything forfeited: the closing record says so
  const v = await makeWorld({ env: { FREE_PAGES_PER_MONTH: "0" } });
  buy(v, USER, 100, "polar:ord_09made_up_order", "purchase:polar", 10000, "USD", null, v.now - 400 * DAY);
  const dv = await v.call("POST", "/api/account/delete?dry=1", { body: {} });
  assert.deepEqual(dv.data.warnings.map((x) => x.code), ["paid_credits_forfeited", "records_kept"]);
  assert.deepEqual(dv.data.totals, []);
  const rv = await v.call("POST", "/api/account/delete", { body: { refund: true } });
  assert.equal(rv.status, 200);
  assert.deepEqual([byKind(v, "purchase")[0].note, byKind(v, "closing")[0].note], ["forfeited", "forfeited"]);
});

test("dry run while a project runs: busy, its held credits counted as unused paid credits; the delete itself waits", async () => {
  const w = await makeWorld({ env: { FREE_PAGES_PER_MONTH: "0" } });
  buy(w, USER, 10, "polar:ord_03made_up_order");
  await startedProject(w);
  const d = await w.call("POST", "/api/account/delete?dry=1", { body: {} });
  assert.deepEqual([d.data.busy, d.data.paid_credits, d.data.free_credits], [true, 10, 0]);
  // bought before prices were recorded: the amount is unknown (the operator looks it up), wholly unused and new: 100 %
  assert.deepEqual([d.data.lots[0].amount_minor, d.data.lots[0].code, d.data.lots[0].percent, d.data.totals], [null, "price_unknown", 100, []]);
  assert.equal((await w.call("POST", "/api/account/delete", { body: {} })).data.code, "account_busy");
});

test("a user who never paid leaves only the deletion log (no closing, no usage, nothing that names them)", async () => {
  const w = await makeWorld();
  const ch = await startedProject(w);   // free pages only
  await runLastTask(w);
  await w.call("GET", `/api/projects/${ch.id}`);
  const d = await w.call("POST", "/api/account/delete?dry=1", { body: {} });
  assert.deepEqual([d.data.balance, d.data.warnings], [0, []]);
  const r = await w.call("POST", "/api/account/delete", { body: {} });
  assert.deepEqual(r.data.kept, { purchase: 0, refund: 0, usage: 0, closing: 0, deletion: 1 });
  assert.deepEqual(kept(w).map((x) => [x.kind, x.credits, x.pages, x.provider_ref]), [["deletion", null, null, null]]);
});
