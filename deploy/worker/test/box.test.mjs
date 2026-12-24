// SPDX-License-Identifier: AGPL-3.0-only
// The box rule's price module (src/box.js): the price list and its switch, the cleaning of a status.json's `bx`, the
// one formula, the targets of a start / continue / confirm, the charge with the failed pages' reading, the quote.
// Numbers only; nothing here talks to a service.
import { test } from "node:test";
import assert from "node:assert/strict";
import * as box from "../src/box.js";

const P = box.priceList({ PRICE_LIST: "1" });   // 3 a page read, 1 a box, a sign / sound effect with its art kept = 2 boxes
const z3 = () => ({ app: 0, agent: 0, me: 0 });
const z4 = () => ({ app: 0, agent: 0, me: 0, choose: 0 });
/** A clean `bx` from short numbers (this app's part; o: the other fields). */
const bxOf = ({ rd = 0, q = 0, qa = 0, ok = 0, oka = 0, n = 0, a = 0, rf = 0, hy4 = null, ...o } = {}, pages = 0) =>
  box.cleanBx({ v: 1, rd: { ...z4(), app: rd, ...(o.rdx || {}) }, q: { ...z4(), app: q }, qa: { ...z4(), app: qa },
    ok: { ...z3(), app: ok, ...(o.okx || {}) }, oka: { ...z3(), app: oka, ...(o.okax || {}) }, n: { ...z3(), app: n, ...(o.nx || {}) },
    a: { ...z3(), app: a, ...(o.ax || {}) }, hy4: hy4 || { rd: 0, n: 0, a: 0, rf: 0 }, rf }, pages);
const st = (state, bx, extra = {}) => ({ state, note_code: "", error_code: "", n_pages: 0, n_done: 0, ...(bx ? { bx } : {}), ...extra });

test("the switch and the price list: defaults, vars, values that are not whole numbers in range", () => {
  assert.equal(box.boxOn({}), false);
  assert.equal(box.boxOn({ BOX_BILLING: "0" }), false);
  assert.equal(box.boxOn({ BOX_BILLING: "true" }), false);
  assert.equal(box.boxOn({ BOX_BILLING: " 1 " }), true);
  assert.deepEqual(P, { v: 1, read: 3, box: 1, art: 2, pct: { app: 100, agent: 100, me: 100, hy4: 100 }, at: "prepared" });
  assert.deepEqual(box.priceList({ PRICE_LIST: "1", PRICE_READ_CREDITS: "5", PRICE_BOX_CREDITS: "2", PRICE_ART_BOXES: "3", PRICE_AGENT_PCT: "90",
    PRICE_ME_PCT: "80", PRICE_HY4_PCT: "50", PRICE_BILL_AT: "lettered" }),
  { v: 1, read: 5, box: 2, art: 3, pct: { app: 100, agent: 90, me: 80, hy4: 50 }, at: "lettered" });
  for (const bad of ["", "-1", "1.5", "3e2", "abc", "1001", " ", "0x10", "９"])
    assert.equal(box.priceList({ PRICE_LIST: "1", PRICE_READ_CREDITS: bad }).read, 3, JSON.stringify(bad));
  assert.equal(box.priceList({ PRICE_LIST: "1", PRICE_READ_CREDITS: "0" }).read, 0);
  assert.equal(box.priceList({ PRICE_LIST: "1", PRICE_ART_BOXES: "0" }).art, 2);     // a sign never counts as less than one box
  assert.equal(box.priceList({ PRICE_LIST: "1", PRICE_AGENT_PCT: "101" }).pct.agent, 100);
});

test("a project keeps its own price list: the row's wins over the vars; a damaged one falls back to the vars", () => {
  const mine = { v: 1, read: 7, box: 2, art: 4, pct: { app: 100, agent: 50, me: 60, hy4: 70 }, at: "lettered" };
  assert.deepEqual(box.priceOf({ price: mine }, {}), mine);
  assert.notEqual(box.priceOf({ price: mine }, {}), mine);   // a fresh object
  for (const bad of [null, 5, [], { ...mine, v: 2 }, { ...mine, read: -1 }, { ...mine, read: 1.5 }, { ...mine, art: 0 },
    { ...mine, pct: null }, { ...mine, pct: { ...mine.pct, agent: 101 } }, { ...mine, box: "1" }])
    assert.deepEqual(box.priceOf({ price: bad }, { PRICE_READ_CREDITS: "4" }).read, 4, JSON.stringify(bad));
  assert.equal(box.cleanPrice({ ...mine, at: "whatever" }).at, "prepared");
  assert.equal(box.cleanPrice({ ...mine, pct: { ...mine.pct, app: 5 } }).pct.app, 100);   // this app's rate is always 100
});

test("features.box_billing: only while the switch is on; read, box, art, the month's free credits, the estimate, Hy4's rate", () => {
  assert.equal(box.boxFeature({}, { freeCreditsPerMonth: 100 }), null);
  assert.deepEqual(box.boxFeature({ PRICE_LIST: "1", BOX_BILLING: "1" }, { freeCreditsPerMonth: 100 }), { read: 3, box: 1, art: 2, free: 100, est: 8, hy4: 100 });
  assert.deepEqual(box.boxFeature({ PRICE_LIST: "1", BOX_BILLING: "1", PRICE_EST_BOXES: "12", PRICE_READ_CREDITS: "4", PRICE_HY4_PCT: "40" }, { freeCreditsPerMonth: 0 }),
    { read: 4, box: 1, art: 2, free: 0, est: 12, hy4: 40 });
  assert.equal(box.boxFeature({ PRICE_LIST: "1", BOX_BILLING: "1", PRICE_EST_BOXES: "x" }, {}).est, 8);
});

test("the formula: 3 a page, 1 a box, a kept sign 2; one rounding over the whole sum; Hy4's part at its rate", () => {
  const c = box.zeroCounts();
  assert.equal(box.credits(c, P), 0);
  assert.equal(box.credits(null, P), 0);
  Object.assign(c.rd, { app: 10 });
  assert.equal(box.credits(c, P), 30);
  c.n.app = 80;
  assert.equal(box.credits(c, P), 110);
  c.a.app = 5;
  assert.equal(box.credits(c, P), 115);
  assert.deepEqual(box.unitsOf(c, P), { pages: 10, boxes: 85 });
  // rates: the agent's pages at 90 %, the person's at 50 %, undecided ones at the lower of the two; one rounding, upward
  const R = box.priceList({ PRICE_LIST: "1", PRICE_AGENT_PCT: "90", PRICE_ME_PCT: "50", PRICE_HY4_PCT: "40" });
  const k = box.zeroCounts();
  Object.assign(k.rd, { app: 1, agent: 1, me: 1, choose: 1 });   // 3 + 2.7 + 1.5 + 1.5 = 8.7
  assert.equal(box.credits(k, R), 9);
  k.n.agent = 3;   // + 2.7 -> 11.4
  assert.equal(box.credits(k, R), 12);
  k.n.me = 1;      // + 0.5 -> 11.9
  assert.equal(box.credits(k, R), 12);
  k.a.me = 1;      // + 0.5 -> 12.4
  assert.equal(box.credits(k, R), 13);
  // the part of app that Hy4 translated: 40 % of its units instead of 100 %
  const h = box.zeroCounts();
  Object.assign(h.rd, { app: 10 });
  h.n.app = 50;
  h.hy4 = { rd: 10, n: 50, a: 0 };
  assert.equal(box.credits(h, R), Math.ceil(0.4 * (30 + 50)));
  h.hy4 = { rd: 4, n: 10, a: 0 };   // a project switched to Gemma 4 keeps Hy4's part
  assert.equal(box.credits(h, R), Math.ceil((30 + 50) - 0.6 * (12 + 10)));
  h.hy4 = { rd: 99, n: 99, a: 99 };   // never more than app's own
  assert.equal(box.credits(h, R), Math.ceil(0.4 * (30 + 50)));
  // a price of 0 is a price
  assert.equal(box.credits(c, { ...P, read: 0 }), 85);
  assert.equal(box.credits(c, { ...P, box: 0 }), 30);
});

test("the formula never falls when a count grows, and a hold covers its target exactly", () => {
  let seed = 20261210;
  const rnd = (n) => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed % n; };
  for (let i = 0; i < 400; i++) {
    const R = box.priceList({ PRICE_LIST: "1", PRICE_READ_CREDITS: String(rnd(6)), PRICE_BOX_CREDITS: String(rnd(4)), PRICE_ART_BOXES: String(1 + rnd(4)),
      PRICE_AGENT_PCT: String(rnd(101)), PRICE_ME_PCT: String(rnd(101)), PRICE_HY4_PCT: String(rnd(101)) });
    const c = box.zeroCounts();
    for (const b of ["app", "agent", "me", "choose"]) c.rd[b] = rnd(30);
    for (const b of ["app", "agent", "me"]) { c.n[b] = rnd(200); c.a[b] = rnd(c.n[b] + 1); }
    c.hy4 = { rd: rnd(c.rd.app + 1), n: rnd(c.n.app + 1), a: 0 };
    c.hy4.a = Math.min(rnd(c.a.app + 1), c.hy4.n);
    const base = box.credits(c, R);
    assert.ok(Number.isSafeInteger(base) && base >= 0);
    const more = JSON.parse(JSON.stringify(c));
    const which = rnd(4);
    if (which === 0) more.rd[["app", "agent", "me", "choose"][rnd(4)]] += 1 + rnd(5);
    else if (which === 1) more.n[["app", "agent", "me"][rnd(3)]] += 1 + rnd(9);
    else if (which === 2) { const b = ["app", "agent", "me"][rnd(3)]; more.n[b] += 2; more.a[b] += 1; }
    else more.n.app += 1;
    assert.ok(box.credits(more, R) >= base, JSON.stringify([R, c, more]));
    assert.equal(box.holdOf(more, c, R) + base, box.credits(more, R));
    assert.equal(box.holdOf(c, more, R), 0);
  }
});

test("cleanBx: every number checked and bound; anything that is not a `bx` of version 1 is none", () => {
  for (const bad of [null, undefined, 5, "x", [], {}, { v: 2 }, { v: "1" }]) assert.equal(box.cleanBx(bad, 10), null);
  const clean = box.cleanBx({ v: 1 }, 10);
  assert.deepEqual(clean, { v: 1, rd: z4(), q: z4(), qa: z4(), ok: z3(), oka: z3(), n: z3(), a: z3(), rf: 0, hy4: { rd: 0, n: 0, a: 0, rf: 0 } });
  // more pages read than the project has; boxes lettered beyond the confirmed ones; art beyond its boxes; text and
  // negative numbers; a failed count above the pages read; keys nobody asked for
  const wild = box.cleanBx({ v: 1, rd: { app: 8, agent: 5, me: "3", choose: -1 }, q: { app: 50, agent: 1.5 }, qa: { app: 70 },
    ok: { app: 40, agent: 9 }, oka: { app: 60 }, n: { app: 45, agent: 3, me: 2 }, a: { app: 50 }, rf: 99,
    hy4: { rd: 99, n: 99, a: 99, rf: 99 }, text: "a line", pages: [1, 2, 3] }, 10);
  assert.deepEqual(wild.rd, { app: 8, agent: 2, me: 0, choose: 0 });
  assert.deepEqual([wild.q.app, wild.q.agent, wild.qa.app], [50, 0, 50]);
  assert.deepEqual([wild.ok.app, wild.oka.app, wild.n, wild.a.app], [40, 40, { app: 40, agent: 3, me: 0 }, 40]);
  assert.deepEqual([wild.rf, wild.hy4], [8, { rd: 8, n: 40, a: 40, rf: 8 }]);
  assert.deepEqual(Object.keys(wild).sort(), ["a", "hy4", "n", "ok", "oka", "q", "qa", "rd", "rf", "v"]);
  // no number above the cap, whatever the status says; an unknown page count binds nothing
  const huge = box.cleanBx({ v: 1, rd: { app: 2 ** 40 }, q: { app: Number.MAX_SAFE_INTEGER }, ok: { app: 2 ** 40 }, n: { app: 2 ** 40 } }, 0);
  assert.deepEqual([huge.rd.app, huge.q.app, huge.n.app], [box.BOX_MAX, box.BOX_MAX, box.BOX_MAX]);
  assert.ok(Number.isSafeInteger(box.credits(box.billedCounts(huge, { ...P, read: 1000, box: 1000, art: 100 }), { ...P, read: 1000, box: 1000, art: 100 })));
});

test("billed counts: this app's boxes once lettered; an agent's / the person's at the confirm, or once lettered", () => {
  const b = bxOf({ rd: 4, ok: 30, oka: 3, n: 20, a: 2, okx: { agent: 12, me: 6 }, okax: { agent: 2 }, nx: { agent: 5, me: 6 }, ax: { agent: 1 },
    rdx: { agent: 2, me: 1 } }, 10);
  const prepared = box.billedCounts(b, P);
  assert.deepEqual([prepared.rd, prepared.n, prepared.a], [{ app: 4, agent: 2, me: 1, choose: 0 }, { app: 20, agent: 12, me: 6 }, { app: 2, agent: 2, me: 0 }]);
  const lettered = box.billedCounts(b, { ...P, at: "lettered" });
  assert.deepEqual([lettered.n, lettered.a], [{ app: 20, agent: 5, me: 6 }, { app: 2, agent: 1, me: 0 }]);
  assert.deepEqual(box.billedCounts(null, P), box.zeroCounts());
});

test("targets: a start reads; a continue reads the rest and letters the confirmed boxes; a confirm letters its quote", () => {
  assert.equal(box.credits(box.startCounts(7), P), 21);
  assert.equal(box.credits(box.startCounts(7, true), box.priceList({ PRICE_LIST: "1", PRICE_HY4_PCT: "50" })), 11);   // ceil(10.5)
  // 10 pages, 6 read, 40 boxes confirmed, 25 lettered (2 with art kept of 4 the art step tries)
  const b = bxOf({ rd: 6, q: 40, qa: 4, ok: 40, oka: 4, n: 25, a: 2 }, 10);
  const now = box.billedCounts(b, P);
  assert.equal(box.credits(now, P), 18 + 25 + 2);
  const rest = box.restCounts(b, 10, P);
  assert.deepEqual([rest.rd.app, rest.n.app, rest.a.app], [10, 40, 4]);
  assert.equal(box.holdOf(rest, now, P), 12 + 15 + 2);
  // the confirm of a quote of 52 boxes (6 the art step tries): the boxes lettered so far and every box still to letter
  const q = bxOf({ rd: 6, q: 52, qa: 6, ok: 40, oka: 4, n: 25, a: 2 }, 10);
  const conf = box.quoteCounts(q, 10, P);
  assert.deepEqual([conf.rd.app, conf.n.app, conf.a.app], [10, 52, 6]);
  // a confirmed box on a page hidden since is not in the quote (ok 40 > q 33): the confirm holds for 33, a continue for 40
  const hidden = bxOf({ rd: 10, q: 33, qa: 2, ok: 40, oka: 4, n: 25, a: 2 }, 10);
  assert.equal(box.quoteCounts(hidden, 10, P).n.app, 33);
  assert.equal(box.restCounts(hidden, 10, P).n.app, 40);
  // pages of other kinds are not this app's to read
  const mix = bxOf({ rd: 2, rdx: { agent: 3, me: 1, choose: 2 } }, 10);
  assert.equal(box.restCounts(mix, 10, P).rd.app, 4);
  // nothing known yet (the Worker's own first status): every page read
  assert.deepEqual(box.restCounts(null, 5, P).rd, { app: 5, agent: 0, me: 0, choose: 0 });
  // an Hy4 project aims every page and box of this app at Hy4; one switched to Gemma 4 keeps the part Hy4 did
  const hy = bxOf({ rd: 6, q: 40, ok: 40, n: 25, hy4: { rd: 6, n: 25, a: 0, rf: 0 } }, 10);
  assert.deepEqual(box.restCounts(hy, 10, P, true).hy4, { rd: 10, n: 40, a: 0 });
  assert.deepEqual(box.restCounts(hy, 10, P, false).hy4, { rd: 6, n: 25, a: 0 });
});

test("fitPages: the most pages whose cost fits; lo - 1 when not even the fewest fit", () => {
  const cost = (n) => 3 * n;
  assert.equal(box.fitPages(cost, 1, 20, 100), 20);
  assert.equal(box.fitPages(cost, 1, 20, 59), 19);
  assert.equal(box.fitPages(cost, 1, 20, 3), 1);
  assert.equal(box.fitPages(cost, 1, 20, 2), 0);
  assert.equal(box.fitPages(cost, 5, 4, 100), 4);
  assert.equal(box.fitPages(() => 0, 1, 200, 0), 200);
  for (let a = 0; a < 70; a++) {
    const n = box.fitPages(cost, 1, 20, a);
    assert.ok(n === 0 ? cost(1) > a : cost(n) <= a && (n === 20 || cost(n + 1) > a), String(a));
  }
});

test("the charge: what the counts cost, with the pages and box units behind it and the row's record", () => {
  assert.deepEqual(box.chargeOf(null, P), { credits: 0, gross: 0, w: 0, pages: 0, boxes: 0, back: false, bare: false, fell: false,
    seen: { c: 0, p: 0, b: 0, rc: 0, rp: 0 } });
  const b = bxOf({ rd: 10, q: 80, qa: 5, ok: 80, oka: 5, n: 80, a: 5 }, 10);
  const c = box.chargeOf(st("done", b, { n_pages: 10, n_done: 10 }), P);
  assert.deepEqual([c.credits, c.gross, c.pages, c.boxes, c.back, c.bare, c.fell], [115, 115, 10, 85, false, false, false]);
  assert.deepEqual(c.seen, { c: 115, p: 10, b: 85, rc: 0, rp: 0 });
  // while it works, or waits for its quote, the same numbers
  assert.equal(box.chargeOf(st("awaiting", bxOf({ rd: 10, q: 80 }, 10), { note_code: "quote" }), P).credits, 30);
});

test("failed pages: their reading is left out while the status counts them as failed, in whatever state, and comes back", () => {
  // 10 pages read, 80 boxes confirmed, 50 lettered, 3 pages marked as failed on our side
  const b = bxOf({ rd: 10, q: 80, ok: 80, n: 50, rf: 3 }, 10);
  for (const state of ["failed", "done", "stopped", "awaiting", "translating", "lettering", "queued"]) {
    const c = box.chargeOf(st(state, b), P);
    assert.deepEqual([c.credits, c.pages, c.boxes, c.back], [30 + 50 - 9, 7, 50, true], state);
    assert.deepEqual(c.seen, { c: 80, p: 10, b: 50, rc: 9, rp: 3 }, state);
  }
  // the mark gone (the pages lettered, or a person's stop): the reading counts again
  const later = box.chargeOf(st("stopped", bxOf({ rd: 10, q: 80, ok: 80, n: 50 }, 10)), P, { c: 80, p: 10, b: 50, rc: 9, rp: 3 });
  assert.deepEqual([later.credits, later.pages, later.back, later.seen], [80, 10, false, { c: 80, p: 10, b: 50, rc: 0, rp: 0 }]);
  // an Hy4 project's failed pages come back at Hy4's rate (what they were charged)
  const R = box.priceList({ PRICE_LIST: "1", PRICE_HY4_PCT: "50" });
  const h = bxOf({ rd: 10, ok: 80, n: 50, rf: 3, hy4: { rd: 10, n: 50, a: 0, rf: 3 } }, 10);
  assert.deepEqual([box.chargeOf(st("failed", h), R).credits, box.chargeOf(st("failed", { ...h, rf: 0, hy4: { ...h.hy4, rf: 0 } }), R).credits],
    [Math.ceil(0.5 * (21 + 50)), 40]);
  // no failed page, or a price of 0 for reading: nothing comes back
  assert.equal(box.chargeOf(st("failed", bxOf({ rd: 10, ok: 80, n: 50 }, 10)), P).back, false);
  assert.equal(box.chargeOf(st("failed", b), { ...P, read: 0 }).back, false);
  // never more failed pages than were read
  assert.equal(box.chargeOf(st("failed", box.cleanBx({ v: 1, rd: { app: 2 }, rf: 50 }, 10)), P).credits, 0);
});

test("the charge never falls below what the Worker saw before, but for the failed pages' reading", () => {
  const seen = { c: 115, p: 10, b: 85, rc: 0, rp: 0 };
  // a later status.json with smaller counts (it cannot happen: the counts are high-water marks): flagged, not followed
  const less = box.chargeOf(st("done", bxOf({ rd: 10, ok: 80, n: 60 }, 10)), P, seen);
  assert.deepEqual([less.credits, less.pages, less.boxes, less.fell, less.seen], [115, 10, 85, true, seen]);
  // … and no counts at all
  const none = box.chargeOf(st("failed", null), P, seen);
  assert.deepEqual([none.credits, none.fell, none.bare, none.back], [115, true, false, false]);
  // the failed pages' reading still comes off the remembered charge
  const failed = box.chargeOf(st("failed", bxOf({ rd: 10, ok: 80, n: 60, rf: 2 }, 10)), P, seen);
  assert.deepEqual([failed.credits, failed.pages, failed.back, failed.fell, failed.seen], [109, 8, true, true, { ...seen, rc: 6, rp: 2 }]);
  // more than before: followed
  const more = box.chargeOf(st("done", bxOf({ rd: 12, ok: 90, n: 90, a: 5, oka: 5 }, 12)), P, seen);
  assert.deepEqual([more.credits, more.fell, more.seen.c], [36 + 95, false, 131]);
  // a damaged record counts as none
  assert.equal(box.chargeOf(st("done", bxOf({ rd: 1 }, 1)), P, "x").credits, 3);
  assert.deepEqual(box.cleanSeen({ c: 10, p: 2, b: 4, rc: 99, rp: 99 }), { c: 10, p: 2, b: 4, rc: 10, rp: 2 });
  assert.deepEqual(box.cleanSeen({ c: 10, p: 2, b: 4, w: 99 }).w, 10);
  assert.equal(box.cleanSeen(null), null);
});

test("credits written off (never charged: beyond a hold, or counts that rose with nothing held) stay off", () => {
  // the record: 115 counted, 9 of it written off; the net = what the ledger holds, the gross = what every hold is sized from
  const seen = { c: 115, p: 10, b: 85, rc: 0, rp: 0, w: 9 };
  assert.deepEqual(box.lastCharge(seen), { credits: 106, gross: 115, w: 9, pages: 10, boxes: 85, back: false });
  // more counts: the new part is charged, the written-off part stays off
  const more = box.chargeOf(st("done", bxOf({ rd: 12, ok: 90, n: 90, a: 5, oka: 5 }, 12)), P, seen);
  assert.deepEqual([more.credits, more.gross, more.w, more.seen.w], [131 - 9, 131, 9, 9]);
  // the failed pages' reading comes off the net (never below 0)
  const failed = box.chargeOf(st("failed", bxOf({ rd: 10, ok: 80, n: 60, rf: 2 }, 10)), P, seen);
  assert.deepEqual([failed.credits, failed.gross, failed.w], [115 - 6 - 9, 109, 9]);
  assert.equal(box.chargeOf(st("failed", bxOf({ rd: 10, ok: 80, n: 60, rf: 2 }, 10)), P, { ...seen, w: 115 }).credits, 0);
  // writeOff: by an amount (a settle's `over`), or to a net (counts that rose with nothing held), never above c
  assert.deepEqual(box.writeOff(seen, 2), { ...seen, w: 11 });
  assert.deepEqual(box.writeOff({ ...seen, w: 0 }, 0, 100), { ...seen, w: 15 });
  assert.deepEqual(box.writeOff(seen, 500).w, 115);
  assert.equal(box.writeOff(seen, 0, 500).w, undefined);
  assert.equal(box.writeOff(null, 2), null);
});

test("a box project whose status has no counts but lettered pages (a GPU job older than the rule): the reading of those pages", () => {
  const c = box.chargeOf(st("done", null, { n_pages: 6, n_done: 4 }), P);
  assert.deepEqual([c.credits, c.pages, c.boxes, c.bare], [12, 4, 0, true]);
  assert.equal(box.chargeOf(st("done", null, { n_pages: 3, n_done: 9 }), P).credits, 9);
  assert.equal(box.chargeOf(st("queued", null, { n_pages: 6, n_done: 0 }), P).bare, false);
});

test("a status that cannot be read: charged as last seen, the pages not lettered then left out", () => {
  assert.deepEqual(box.lastCharge(null), { credits: 0, gross: 0, w: 0, pages: null, boxes: null, back: false });
  assert.deepEqual(box.lastCharge({ c: 80, p: 10, b: 50, rc: 9, rp: 3 }), { credits: 71, gross: 71, w: 0, pages: 7, boxes: 50, back: true });
  assert.deepEqual(box.lastCharge({ c: 80, p: 10, b: 50, rc: 0, rp: 0 }), { credits: 80, gross: 80, w: 0, pages: 10, boxes: 50, back: false });
});

test("the quote: only while the project waits for it; n and a as the status says, credits beyond what was charged", () => {
  const b = bxOf({ rd: 6, q: 52, qa: 6 }, 10);
  const waiting = st("awaiting", b, { note_code: "quote", n_pages: 10 });
  // 4 pages still to read (12), 52 boxes, 6 signs the art step will try (their second box each); the lines:
  // the reading, the 46 boxes that are not signs, the 6 signs at 2 boxes each, adding up to the total
  assert.deepEqual(box.quoteOf(waiting, P, 10), { n: 52, a: 6, new: 52, new_a: 6, read: 4, credits: 12 + 52 + 6,
    parts: [{ k: "read", n: 4, credits: 12 }, { k: "text", n: 46, credits: 46 }, { k: "art", n: 6, credits: 12 }] });
  assert.deepEqual(box.quoteOf(waiting, P, 6), { n: 52, a: 6, new: 52, new_a: 6, read: 0, credits: 58,
    parts: [{ k: "text", n: 46, credits: 46 }, { k: "art", n: 6, credits: 12 }] });
  // what the project was charged so far comes off (the Worker's own number: after a failed rest it is less than the counts cost)
  assert.equal(box.quoteOf(waiting, P, 6, false, 18).credits, 58);
  assert.equal(box.quoteOf(waiting, P, 6, false, 12).credits, 64);
  assert.equal(box.quoteOf(waiting, P, 6, false, 500).credits, 0);
  // paid above the counts' cost: the lines are bound by the total and still add up to it (none below 0)
  assert.deepEqual(box.quoteOf(waiting, P, 6, false, 12).parts, [{ k: "text", n: 46, credits: 52 }, { k: "art", n: 6, credits: 12 }]);
  assert.deepEqual(box.quoteOf(waiting, P, 6, false, 30).parts, [{ k: "text", n: 46, credits: 34 }, { k: "art", n: 6, credits: 12 }]);
  assert.deepEqual(box.quoteOf(waiting, P, 6, false, 70).parts, [{ k: "text", n: 46, credits: 0 }, { k: "art", n: 6, credits: 6 }]);
  assert.deepEqual(box.quoteOf(waiting, P, 6, false, 500).parts, [{ k: "text", n: 46, credits: 0 }, { k: "art", n: 6, credits: 0 }]);
  // a second quote of a project that has lettered boxes already: q is the whole count the confirm leads to
  const again = st("awaiting", bxOf({ rd: 10, q: 70, qa: 6, ok: 52, oka: 6, n: 52, a: 4 }, 10), { note_code: "quote" });
  assert.deepEqual(box.quoteOf(again, P, 10), { n: 70, a: 6, new: 18, new_a: 2, read: 0, credits: 18 + 2,
    parts: [{ k: "text", n: 16, credits: 16 }, { k: "art", n: 2, credits: 4 }] });
  // failed pages read again (rf: their reading was given back, so `paid` = chargeOf's gross leaves it out) come first
  const failed = st("awaiting", bxOf({ rd: 6, q: 10, qa: 0, rf: 2 }, 6), { note_code: "quote" });
  assert.deepEqual(box.quoteOf(failed, P, 6, false, 12), { n: 10, a: 0, new: 10, new_a: 0, read: 0, credits: 16,
    parts: [{ k: "back", n: 2, credits: 6 }, { k: "text", n: 10, credits: 10 }] });
  // an Hy4 project at 50 %: every line at the rate, each a whole credit, one rounding (where the sum crosses a credit)
  const h50 = box.priceList({ PRICE_LIST: "1", PRICE_HY4_PCT: "50" });
  const hq = box.quoteOf(st("awaiting", bxOf({ rd: 3, q: 6, qa: 1 }, 3), { note_code: "quote" }), h50, 3, true, 5);
  // paid ceil(50 % x 9 = 4.5) = 5; + 5 text boxes: 50 % x 14 = 7 -> line 2 (2.5 exact); + the sign's 2 boxes: 50 % x 16
  // = 8 -> line 1; total 8 - 5 = 3
  assert.deepEqual(hq, { n: 6, a: 1, new: 6, new_a: 1, read: 0, credits: 3,
    parts: [{ k: "text", n: 5, credits: 2 }, { k: "art", n: 1, credits: 1 }], pct: 50, round: 1 });
  // whole steps: no rounding hint (q 7: 6 text boxes = 3 credits, the sign = 1)
  const hw = box.quoteOf(st("awaiting", bxOf({ rd: 3, q: 7, qa: 1 }, 3), { note_code: "quote" }), h50, 3, true, 5);
  assert.deepEqual([hw.parts.map((p) => p.credits), hw.round], [[3, 1], undefined]);
  for (const s of [st("done", b), st("failed", b, { note_code: "quote" }), st("awaiting", b, { note_code: "await_agent" }),
    st("awaiting", null, { note_code: "quote" }), null])
    assert.equal(box.quoteOf(s, P, 10), null);
  // an Hy4 project's quote at Hy4's rate
  assert.equal(box.quoteOf(waiting, box.priceList({ PRICE_LIST: "1", PRICE_HY4_PCT: "50" }), 6, true).credits, Math.ceil(0.5 * (18 + 58)) - 18);
});

test("checkQuote: exactly {n, a, credits}, whole numbers", () => {
  assert.deepEqual(box.checkQuote({ n: 52, a: 6, credits: 70 }), { n: 52, a: 6, credits: 70 });
  assert.deepEqual(box.checkQuote({ n: 0, a: 0, credits: 0 }), { n: 0, a: 0, credits: 0 });
  for (const bad of [null, 5, "x", [], {}, { n: 1, a: 0 }, { n: 1, a: 0, credits: 1, more: 1 }, { n: -1, a: 0, credits: 1 },
    { n: 1.5, a: 0, credits: 1 }, { n: "1", a: 0, credits: 1 }, { n: 1, a: 0, credits: 2 ** 60 }, { n: 1, a: 2, credits: 1, text: "x" }])
    assert.equal(box.checkQuote(bad), null, JSON.stringify(bad));
});
