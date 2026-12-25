// SPDX-License-Identifier: AGPL-3.0-only
// The note of a refund made at the reseller that has to wait for a project's end (src/refund_notes.js): the delivery
// answers 503 as before and leaves a note, the hourly job takes the refund once the project is over. Held against a world
// without the note, where the reseller's own delivery takes it: the same ledger to the credit, in whatever order the two
// come. One note per order (the highest total), none without a proven signature, none left when it is taken or the account
// deleted; one older than 6 hours has its alarm line. Made-up ids, amounts and keys (no network).
import "../testlib/webcrypto.mjs";
import { test } from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { makeWorld, startedProject, runLastTask, USER, OTHER } from "../testlib/world.mjs";
import { hourlyJob, dailyJob } from "../src/index.js";
import { Store } from "../src/r2.js";

const DAY = 86400000;
const KEY = Buffer.from("dGVzdHNlY3JldA==", "base64");   // the test world's Polar secret after "whsec_"
let seq = 9000;
const iso = (ms) => new Date(ms).toISOString();
const buy = (w, credits, order, { price = 1000, daysAgo = 20, user = USER } = {}) => w.supa.tables.credits_ledger.push({ id: ++seq, user_id: user,
  delta: credits, reason: "purchase:polar", job_id: null, ref: `polar:${order}`, amount_minor: price, currency: "USD", created_at: iso(w.now - daysAgo * DAY) });
const events = (w) => w.supa.tables.webhook_events.map((e) => e.event_id).sort();
const notes = (w) => w.r2.keys("refund_wait/");
const lots = (w, user = USER) => w.supa._paidLots(user, 0).map((l) => [l.lot_order, l.lot_unused, l.lot_state]);
/** What the ledger says, without row numbers, times and the made-up project ids. */
const books = (w) => ({ rows: w.supa.tables.credits_ledger.map((r) => [r.user_id, r.delta, r.reason, String(r.ref).replace(/\d{8}-\d{6}_[a-z0-9]+/g, "PROJECT"), r.lot ?? null, r.amount_minor ?? null]).sort(),
  balance: w.supa.balance(USER), lots: lots(w), owed: w.supa._refundsOwed().map((o) => [o.order_ref, o.amount_minor]),
  used: (w.supa.tables.used_refunds || []).length });
const logsOf = async (fn) => {
  const logs = [], saved = console.error;
  console.error = (...a) => logs.push(a.join(" "));
  try { return { out: await fn(), logs }; } finally { console.error = saved; }
};
async function send(w, id, body, key = KEY) {
  const ts = Math.floor(w.now / 1000), raw = JSON.stringify(body);
  const sig = createHmac("sha256", key).update(`${id}.${ts}.${raw}`).digest("base64");
  const r = await w.handle(new Request("https://api.example.test/webhooks/polar", { method: "POST", body: raw,
    headers: { "Content-Type": "application/json", "webhook-id": id, "webhook-timestamp": String(ts), "webhook-signature": `v1,${sig}` } }), w.env);
  return { status: r.status, data: await r.json() };
}
const refundBody = (order, soFar, net = 1000) => ({ type: "order.refunded", timestamp: "2026-11-24T03:00:00Z", data: { id: order,
  status: soFar === net ? "refunded" : "partially_refunded", net_amount: net, refunded_amount: soFar, refunded_tax_amount: 0, currency: "usd" } });
const refund = (w, id, order, soFar, key) => send(w, id, refundBody(order, soFar), key);
const dispute = (w, id, order, status) => send(w, id, { type: status === "needs_response" ? "dispute.created" : "dispute.updated", timestamp: "2026-11-24T03:00:00Z",
  data: { id: `dp_${order}`, status, order_id: order, amount: 1000, currency: "usd", order: { id: order } } });
const quiet = { sleep: async () => {} };
const deps = (w) => ({ store: new Store(w.r2), fetch: w.fetch, now: () => w.now, info: w.info, ...quiet });
const hourly = (w) => logsOf(() => hourlyJob(w.env, deps(w)));
/** The notes can't be listed for a while (the file store's own failure). */
const listFails = (w) => {
  const list = w.r2.list.bind(w.r2);
  w.r2.list = async (o) => { if (String(o.prefix).startsWith("refund_wait/")) throw new TypeError("made up"); return list(o); };
  return () => { w.r2.list = list; };
};
/** A world with a purchase of 100 credits and a project of the account at work (it uses 2 of them). */
async function atWork(order = "ord_a", env = {}) {
  const w = await makeWorld({ env: { FREE_PAGES_PER_MONTH: "0", ...env } });
  buy(w, 100, order);
  await startedProject(w);
  return w;
}

test("the refund waits for a running project: 503 as before, one note; the hourly job changes nothing while it runs and takes it after its end, as the reseller's own delivery does", async () => {
  const w = await atWork(), plain = await atWork();
  const first = await logsOf(() => refund(w, "msg_1", "ord_a", 1000));
  assert.deepEqual([first.out.status, first.out.data.code, "user" in first.out.data, first.logs], [503, "refund_busy", false, ["alarm: refund waits for a running project polar msg_1"]]);
  assert.deepEqual(notes(w), [`refund_wait/${USER}/polar/ord_a/1000.json`]);
  const text = JSON.stringify(w.r2.json(notes(w)[0]));
  assert.equal(/@|name|customer|mail/.test(text), false, text);
  const before = books(w);
  await hourly(w);
  assert.deepEqual([books(w), events(w), notes(w).length], [before, [], 1], "the project runs: nothing taken, the note stays");
  await runLastTask(w);
  const h = await hourly(w);
  assert.ok(h.logs.includes("refund notes 1 taken 1 waiting 0 old 0"), h.logs.join(" | "));
  await runLastTask(plain);
  assert.equal((await logsOf(() => refund(plain, "msg_1", "ord_a", 1000))).out.status, 202);
  assert.deepEqual(books(w), books(plain));
  assert.deepEqual([w.supa.balance(USER), events(w), notes(w)], [0, ["msg_1"], []]);
  const rows = books(w);
  await hourly(w);
  assert.deepEqual(books(w), rows, "nothing left to do");
});

test("the reseller's repeat before, during and after the hourly job: one refund, the same ledger every time, no note left", async () => {
  const plain = await atWork();
  await runLastTask(plain);
  await logsOf(() => refund(plain, "msg_1", "ord_a", 1000));
  const want = books(plain);
  for (const when of ["before", "during", "during, the job first", "after"]) {
    const w = await atWork();
    await logsOf(() => refund(w, "msg_1", "ord_a", 1000));
    await runLastTask(w);
    const again = () => refund(w, "msg_1", "ord_a", 1000), job = () => hourlyJob(w.env, deps(w));
    const { out } = await logsOf(async () => {
      if (when === "before") { const r = await again(); await job(); return r; }
      if (when === "after") { await job(); return again(); }
      if (when === "during") return (await Promise.all([again(), job()]))[0];
      return (await Promise.all([job(), again()]))[1];
    });
    if (when === "after") assert.deepEqual(out.data, { ok: true, duplicate: true });
    else if (out.status === 503) await logsOf(again);   // (the two met: the reseller comes once more)
    else assert.equal(out.status, 202, `${when}: ${JSON.stringify(out.data)}`);
    await hourly(w);
    assert.deepEqual([books(w), events(w), notes(w)], [want, ["msg_1"], []], when);
  }
});

test("two part refunds while one project runs: one note, the higher total; a lower one that comes later never takes its place; taken as the latest total, the older event then does nothing", async () => {
  const w = await atWork(), plain = await atWork();
  await logsOf(() => refund(w, "msg_1", "ord_a", 920));
  assert.deepEqual(notes(w), [`refund_wait/${USER}/polar/ord_a/920.json`]);
  w.advance(300);
  await logsOf(() => refund(w, "msg_2", "ord_a", 950));
  assert.deepEqual(notes(w), [`refund_wait/${USER}/polar/ord_a/950.json`]);
  assert.equal(w.r2.json(notes(w)[0]).since, Math.floor(w.now / 1000) - 300, "it waits since the order's first delivery");
  await logsOf(() => refund(w, "msg_1", "ord_a", 920));
  assert.deepEqual(notes(w), [`refund_wait/${USER}/polar/ord_a/950.json`]);
  // both at the same moment: whatever is written, the highest counts and none is left behind
  await logsOf(() => Promise.all([refund(w, "msg_4", "ord_a", 980), refund(w, "msg_3", "ord_a", 970)]));
  await w.r2.put(`refund_wait/${USER}/polar/ord_a/940.json`, JSON.stringify({ ...w.r2.json(`refund_wait/${USER}/polar/ord_a/980.json`), id: "msg_5" }));
  await runLastTask(w);
  await hourly(w);
  await runLastTask(plain);
  await logsOf(() => refund(plain, "msg_4", "ord_a", 980));
  assert.deepEqual([books(w), notes(w), events(w)], [books(plain), [], ["msg_4"]]);
  const rows = books(w);
  await logsOf(async () => { await refund(w, "msg_1", "ord_a", 920); await refund(w, "msg_2", "ord_a", 950); });
  assert.deepEqual(books(w), rows, "the older events: nothing more");
});

test("a small part leaves the credits, by the note as by the reseller's delivery; a full refund without an amount counts above every part", async () => {
  // (a part under the refund line's amount never waits: it is recorded at once, no note)
  const w = await atWork();
  const s = await logsOf(() => refund(w, "msg_1", "ord_a", 100));
  if (s.out.status === 202) assert.deepEqual(notes(w), []);
  await logsOf(() => refund(w, "msg_2", "ord_a", 950));
  const full = refundBody("ord_a", 1000);
  delete full.data.refunded_amount;
  await logsOf(() => send(w, "msg_3", full));
  assert.deepEqual(notes(w), [`refund_wait/${USER}/polar/ord_a/full.json`]);
  await logsOf(() => refund(w, "msg_2", "ord_a", 950));
  assert.deepEqual(notes(w), [`refund_wait/${USER}/polar/ord_a/full.json`]);
  await runLastTask(w);
  await hourly(w);
  assert.deepEqual([w.supa.balance(USER), notes(w)], [0, []]);
});

test("a dispute beside it: opened while the note waits, then won or lost; the hourly job leaves what the reseller's own delivery leaves", async () => {
  for (const end of [null, "won", "lost"]) for (const first of ["refund", "dispute"]) {
    const run = async (byNote) => {
      const w = await atWork();
      await logsOf(async () => {
        if (first === "refund") await refund(w, "msg_1", "ord_a", 1000);
        await dispute(w, "msg_d1", "ord_a", "needs_response");
        if (first === "dispute") await refund(w, "msg_1", "ord_a", 1000);
        await runLastTask(w);
        if (byNote) await hourlyJob(w.env, deps(w));
        else { await refund(w, "msg_1", "ord_a", 1000); }
        if (end) await dispute(w, "msg_d2", "ord_a", end);
        if (byNote) await refund(w, "msg_1", "ord_a", 1000);   // (and the reseller's repeat after all of it)
      });
      return w;
    };
    const a = await run(true), b = await run(false);
    assert.deepEqual([books(a), events(a), notes(a)], [books(b), events(b), []], `${end} ${first}`);
  }
});

test("no note without a proven signature, nor for a refund that is taken at once or whose purchase is not in", async () => {
  const w = await atWork();
  const bad = await logsOf(() => refund(w, "msg_1", "ord_a", 1000, Buffer.from("another key")));
  assert.ok(bad.out.status === 400 || bad.out.status === 401 || bad.out.status === 403, String(bad.out.status));
  assert.deepEqual(notes(w), []);
  assert.equal((await logsOf(() => refund(w, "msg_2", "ord_unknown", 1000))).out.data.code, "refund_unknown_order");
  assert.deepEqual(notes(w), []);
  await runLastTask(w);
  assert.equal((await logsOf(() => refund(w, "msg_3", "ord_a", 1000))).out.status, 202);
  assert.deepEqual(notes(w), []);
});

test("the note stays when the hourly try fails and is told once it is older than 6 hours, by the hourly and the daily job; the deletion notice runs all the same", async () => {
  const w = await atWork();
  await logsOf(() => refund(w, "msg_1", "ord_a", 1000));
  await runLastTask(w);
  const handle = w.supa.handle.bind(w.supa);
  w.supa.handle = async (u, init) => (/refund|lot/.test(String(u)) ? new Response("{}", { status: 500 }) : handle(u, init));
  const young = await hourly(w);
  assert.ok(young.logs.includes("refund notes 1 taken 0 waiting 1 old 0"), young.logs.join(" | "));
  assert.ok(young.logs.some((l) => l.startsWith("notice ")), "the notice's own line");
  assert.equal(young.logs.some((l) => l.startsWith("alarm: refund still")), false);
  assert.equal(notes(w).length, 1);
  assert.equal((await logsOf(() => dailyJob(w.env, deps(w)).catch(() => ({ notes: "?" })))).logs.some((l) => l.startsWith("alarm: refunds at the reseller")), false);
  w.advance(6 * 3600 + 60);
  const old = await hourly(w);
  assert.ok(old.logs.some((l) => /^alarm: refund still not taken back polar msg_1 [a-zA-Z_]+ hours 6$/.test(l)), old.logs.join(" | "));
  w.supa.handle = handle;
  const day = await logsOf(() => dailyJob(w.env, deps(w)));
  assert.ok(day.logs.includes("alarm: refunds at the reseller not taken back for more than 6 hours 1"), day.logs.join(" | "));
  assert.equal(day.out.notes, 1);
  for (const l of [...old.logs, ...day.logs]) for (const secret of ["ord_a", USER]) assert.equal(/refund/.test(l) && l.includes(secret), false, l);
  await hourly(w);
  assert.deepEqual([w.supa.balance(USER), notes(w)], [0, []], "the next good run takes it");
  assert.equal((await logsOf(() => dailyJob(w.env, deps(w)))).out.notes, 0);
});

test("the notes can't be listed: told, the deletion notice and an account's deletion run all the same", async () => {
  const w = await atWork();
  await logsOf(() => refund(w, "msg_1", "ord_a", 1000));
  await runLastTask(w);
  const again = listFails(w);
  const h = await logsOf(() => hourlyJob(w.env, deps(w)).then(() => "fine", (e) => e.name));
  assert.equal(h.out, "TypeError", "the run shows as failed");
  assert.ok(h.logs.includes("refund notes failed TypeError") && h.logs.some((l) => l.startsWith("notice ")), h.logs.join(" | "));
  const d = await logsOf(() => w.call("POST", "/api/account/delete", { body: { refund: true } }));
  assert.equal(d.out.status, 200);
  assert.ok(d.logs.includes("refund notes failed at a deletion TypeError"), d.logs.join(" | "));
  again();
  await hourly(w);
  assert.deepEqual([notes(w), w.supa._refundsOwed(), events(w)], [[], [], ["msg_1"]]);
});

test("an event the reseller's own delivery brought meanwhile: the note goes, the ledger is not asked again", async () => {
  const w = await atWork();
  await logsOf(() => refund(w, "msg_1", "ord_a", 1000));
  await runLastTask(w);
  await logsOf(() => refund(w, "msg_1", "ord_a", 1000));
  assert.deepEqual([events(w), notes(w).length], [["msg_1"], 1]);
  const handle = w.supa.handle.bind(w.supa);
  w.supa.handle = async (u, init) => (/credits_ledger|refund|lot/.test(String(u)) ? new Response("{}", { status: 500 }) : handle(u, init));
  await hourly(w);
  assert.deepEqual(notes(w), []);
});

test("a note that can't be read is told at once and stops no other", async () => {
  const w = await atWork();
  buy(w, 50, "ord_b", { user: OTHER });
  await logsOf(() => refund(w, "msg_1", "ord_a", 1000));
  await w.r2.put(`refund_wait/${OTHER}/polar/ord_b/1000.json`, "{broken");
  await w.r2.put("refund_wait/strange", "x");
  await runLastTask(w);
  const h = await hourly(w);
  assert.ok(h.logs.includes("alarm: refund still not taken back polar - unreadable hours -"), h.logs.join(" | "));
  assert.deepEqual([w.supa.balance(USER), notes(w).length], [0, 2]);
});

test("the account is deleted while a note waits: the refund is taken first, nothing is owed twice, no note stays; one that fails then is taken by the hourly job from the kept record", async () => {
  const del = (w) => logsOf(() => w.call("POST", "/api/account/delete", { body: { refund: true } }));
  const kept = (w) => w.supa._refundsOwed().map((o) => [o.kept_in, o.order_ref, o.amount_minor]);
  const w = await atWork();
  await logsOf(() => refund(w, "msg_1", "ord_a", 1000));
  assert.equal((await del(w)).out.status, 409, "not while the project runs, as before");
  assert.equal(notes(w).length, 1);
  await runLastTask(w);
  assert.equal((await del(w)).out.status, 200);
  assert.deepEqual([notes(w), kept(w), w.r2.keys("").filter((k) => k.includes(USER))], [[], [], [`gone/${USER}.json`]]);   // (the deletion's mark)
  // the refund's calls fail at that moment: the deletion goes on, the hourly job finds the kept record
  const f = await atWork();
  await logsOf(() => refund(f, "msg_1", "ord_a", 1000));
  await runLastTask(f);
  const handle = f.supa.handle.bind(f.supa);
  f.supa.handle = async (u, init) => (/webhook_events/.test(String(u)) ? new Response("{}", { status: 500 }) : handle(u, init));
  assert.equal((await del(f)).out.status, 200);
  assert.equal(notes(f).length, 1);
  f.supa.handle = handle;
  await hourly(f);
  assert.deepEqual([notes(f), kept(f), events(f)], [[], [], ["msg_1"]]);
  // neither the purchase nor a kept record of it any more: told once, and the note goes (nothing is left to take)
  const g = await atWork();
  await logsOf(() => refund(g, "msg_1", "ord_a", 1000));
  await runLastTask(g);
  g.supa.tables.credits_ledger.length = 0;
  g.advance(3601);
  const told = await hourly(g);
  assert.ok(told.logs.includes("alarm: refund not taken back polar msg_1 no_purchase"), told.logs.join(" | "));
  assert.deepEqual([notes(g), events(g)], [[], []]);
});
