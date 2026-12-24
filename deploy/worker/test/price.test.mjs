// SPDX-License-Identifier: AGPL-3.0-only
// The price hook (src/price.js): rates from the settings, whole billed pages per project, the hold as a difference of
// two bills, the bill a start / who change / finish / plain continue aims at, and the clear who fields. Numbers only.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as price from "../src/price.js";

const VECTORS = JSON.parse(readFileSync(new URL("../testlib/price_vectors.json", import.meta.url), "utf8")).vectors;
const B = (app = 0, agent = 0, me = 0, choose = 0) => ({ app, agent, me, choose });
const R = (agent, me) => ({ app: 100, agent, me, choose: Math.min(agent, me) });
const refused = (fn, code) => assert.throws(fn, (e) => e.code === code && e.status === 400, code);

test("rates: PRICE_AGENT_PCT / PRICE_ME_PCT are whole numbers 0 … 100, anything else is the full price", () => {
  assert.deepEqual(price.rateOf({}), R(100, 100));
  assert.deepEqual(price.rateOf(undefined), R(100, 100));
  assert.deepEqual(price.rateOf({ PRICE_AGENT_PCT: "50", PRICE_ME_PCT: "20" }), R(50, 20));
  assert.deepEqual(price.rateOf({ PRICE_AGENT_PCT: " 0 ", PRICE_ME_PCT: 100 }), R(0, 100));
  for (const v of ["", "abc", "-1", "101", "1000", "5.5", "1e1", "0x10", "50%", null, {}, "１０"])
    assert.deepEqual(price.rateOf({ PRICE_AGENT_PCT: v, PRICE_ME_PCT: "30" }), R(100, 30), JSON.stringify(v));
  // an undecided Mix page costs what the cheapest kind it can still become costs
  assert.equal(price.rateOf({ PRICE_AGENT_PCT: "70", PRICE_ME_PCT: "30" }).choose, 30);
  assert.equal(price.rateOf({ PRICE_AGENT_PCT: "10", PRICE_ME_PCT: "30" }).choose, 10);
  assert.equal(price.billAt({}), "prepared");
  assert.equal(price.billAt({ PRICE_BILL_AT: " lettered " }), "lettered");
  for (const v of ["", "Lettered", "never", "1", null]) assert.equal(price.billAt({ PRICE_BILL_AT: v }), "prepared", String(v));
});

test("switches: who-translates, agent lettering and agent SVG each need \"1\", and the one before it", () => {
  assert.equal(price.whoOn({}), false);
  assert.equal(price.whoOn(undefined), false);
  for (const [v, want] of [["1", true], [" 1 ", true], ["0", false], ["true", false], ["yes", false], ["", false], ["2", false]])
    assert.equal(price.whoOn({ WHO_TRANSLATES: v }), want, JSON.stringify(v));
  assert.equal(price.letterOn({ AGENT_LETTERING: "1" }), false);   // not without who-translates
  assert.equal(price.letterOn({ WHO_TRANSLATES: "1", AGENT_LETTERING: "1" }), true);
  assert.equal(price.svgOn({ WHO_TRANSLATES: "1", AGENT_SVG: "1" }), false);   // not without agent lettering
  assert.equal(price.svgOn({ AGENT_LETTERING: "1", AGENT_SVG: "1" }), false);
  assert.equal(price.svgOn({ WHO_TRANSLATES: "1", AGENT_LETTERING: "1", AGENT_SVG: "1" }), true);
  assert.equal(price.whoFeature({}), null);
  assert.deepEqual(price.whoFeature({ WHO_TRANSLATES: "1" }), { modes: ["app", "agent", "me", "mix"], rate: { app: 100, agent: 100, me: 100 }, bill_at: "prepared" });
  assert.equal(price.whoFeature({ WHO_TRANSLATES: "1", PRICE_BILL_AT: "lettered" }).bill_at, "lettered");
  assert.deepEqual(price.whoFeature({ WHO_TRANSLATES: "1", PRICE_AGENT_PCT: "40", PRICE_ME_PCT: "25" }).rate, { app: 100, agent: 40, me: 25 });
});

test("billedPages: the shared vectors (whole pages, rounded up per project)", () => {
  assert.ok(VECTORS.length >= 12);
  for (const v of VECTORS) assert.equal(price.billedPages(v.bill, v.rate), v.billed, JSON.stringify(v));
});

test("billedPages: what is not a whole number >= 0 counts as nothing; never negative, never a fraction", () => {
  const r = R(50, 20);
  assert.equal(price.billedPages(null, r), 0);
  assert.equal(price.billedPages({}, r), 0);
  assert.equal(price.billedPages({ app: -3, agent: 1.5, me: "4", choose: NaN }, r), 0);
  assert.equal(price.billedPages({ app: 2, other: 99 }, r), 2);
  assert.equal(price.billedPages(B(1, 1, 1, 1), { app: 100 }), 1);   // a rate that is missing bills nothing for its bucket
  assert.deepEqual(price.cleanBill({ app: 2, agent: -1, me: 3.2, extra: 5 }), B(2, 0, 0, 0));
  assert.equal(price.pagesIn(B(1, 2, 3, 4)), 10);
  assert.equal(price.pagesIn(null), 0);
});

test("holdFor: the difference of two bills, never below 0", () => {
  const r = R(50, 20);
  assert.equal(price.holdFor(B(40), B(), r), 40);
  assert.equal(price.holdFor(B(0, 40), B(), r), 20);
  assert.equal(price.holdFor(B(0, 0, 0, 40), B(), r), 8);                // a Mix start: the preparation only
  assert.equal(price.holdFor(B(30, 8, 2, 0), B(0, 0, 0, 40), r), 27);    // the grid confirm holds the rest (35 − 8)
  assert.equal(price.holdFor(B(0, 0, 40, 0), B(0, 0, 0, 40), r), 0);     // all "me": nothing more
  assert.equal(price.holdFor(B(0, 0, 40), B(40), r), 0);                 // cheaper than what was reached: no hold, nothing back
  // with the placeholder rates a Mix start holds what a start holds today and the confirm holds nothing
  const p = R(100, 100);
  assert.equal(price.holdFor(price.startTarget("mix", 40), B(), p), 40);
  assert.equal(price.holdFor(B(30, 8, 2, 0), B(0, 0, 0, 40), p), 0);
});

test("a page finished by this app costs one app page in total, for every pair of rates", () => {
  const rates = [0, 1, 7, 20, 33, 50, 67, 99, 100];
  for (const ra of rates) for (const rm of rates) {
    const r = R(ra, rm);
    for (const n of [1, 2, 3, 7, 20, 40]) {
      for (const via of ["choose", "agent", "me"]) {
        // prepared in a cheaper bucket first, then every page finished by this app: holds add up to n, never more
        const before = { ...B(), [via]: n };
        const h1 = price.holdFor(before, B(), r);
        const h2 = price.holdFor(B(n), before, r);
        assert.equal(h1 + h2, n, `${ra}/${rm} ${n} via ${via}`);
        assert.ok(price.billedPages(before, r) <= n);
        // page by page: the billed pages never go down on the way to app, and never pass n
        let last = price.billedPages(before, r);
        for (let k = 1; k <= n; k++) {
          const now = price.billedPages({ ...B(k), [via]: n - k }, r);
          assert.ok(now >= last && now <= n, `${ra}/${rm} ${n} via ${via} step ${k}`);
          last = now;
        }
        assert.equal(last, n);
      }
      // choose -> agent / me never gets cheaper (choose is the cheapest kind a page can still become)
      assert.ok(price.billedPages(B(0, n), r) >= price.billedPages(B(0, 0, 0, n), r));
      assert.ok(price.billedPages(B(0, 0, n), r) >= price.billedPages(B(0, 0, 0, n), r));
    }
  }
});

test("targets: a start, a who change, a plain continue, finish the rest", () => {
  assert.deepEqual(price.startTarget("app", 12), B(12));
  assert.deepEqual(price.startTarget("agent", 12), B(0, 12));
  assert.deepEqual(price.startTarget("me", 12), B(0, 0, 12));
  assert.deepEqual(price.startTarget("mix", 12), B(0, 0, 0, 12));
  assert.deepEqual(price.startTarget("nonsense", 12), B(12));
  assert.deepEqual(price.startTarget("mix", -4), B());
  // a who change: the announced counts; pages no count names go where the project's mode puts them
  assert.deepEqual(price.whoTarget({ app: 30, agent: 8, me: 2 }, 40, "mix"), B(30, 8, 2, 0));
  assert.deepEqual(price.whoTarget({ app: 10, agent: 8, me: 2 }, 40, "mix"), B(10, 8, 2, 20));
  assert.deepEqual(price.whoTarget({ app: 10, agent: 8, me: 2 }, 40, "agent"), B(10, 28, 2, 0));
  assert.deepEqual(price.whoTarget({ app: 10, agent: 8, me: 2 }, 40, "app"), B(30, 8, 2, 0));
  assert.deepEqual(price.whoTarget(null, 5, "me"), B(0, 0, 5));
  assert.deepEqual(price.whoTarget({ app: 3, agent: 3, me: 3 }, 5, "mix"), B(3, 3, 3, 0));   // never a negative rest
  // a plain continue: the status's own counts, else the mode
  assert.deepEqual(price.continueTarget({ who_n: { app: 1, agent: 2, me: 3 } }, "mix", 10), B(1, 2, 3, 4));
  assert.deepEqual(price.continueTarget({}, "agent", 10), B(0, 10));
  assert.deepEqual(price.continueTarget({ n_done: 4 }, "app", 10), B(10));
  // finish the rest: every agent page that still waits becomes an app page
  const st = { n_pages: 40, who_n: { app: 30, agent: 8, me: 2 }, agent_done: 3 };
  assert.deepEqual(price.finishTarget(st, "agent"), { target: B(35, 3, 2, 0), waiting: 5 });
  assert.deepEqual(price.finishTarget({ ...st, agent_done: 8 }, "agent"), { target: B(30, 8, 2, 0), waiting: 0 });
  assert.deepEqual(price.finishTarget({ ...st, agent_done: 99 }, "agent").waiting, 0);
  assert.deepEqual(price.finishTarget({ n_pages: 40 }, "agent"), { target: B(0, 40), waiting: 0 });
  assert.deepEqual(price.finishTarget({ n_pages: 10, who_n: { app: 2, agent: 3, me: 1 } }, "mix"), { target: B(5, 0, 1, 4), waiting: 3 });
  // the finish hold: the price difference of the waiting pages; nothing with equal rates
  const r = R(50, 20);
  assert.equal(price.holdFor(price.finishTarget(st, "agent").target, B(30, 8, 2, 0), r), 2);   // 5 pages x 50 % more, rounded up with the rest
  assert.equal(price.holdFor(price.finishTarget(st, "agent").target, B(30, 8, 2, 0), R(100, 100)), 0);
});

test("billOf / billedOf: a status without `bill` is billed from its lettered pages, as before", () => {
  assert.deepEqual(price.billOf({ n_done: 7 }), B(7));
  assert.deepEqual(price.billOf(null), B());
  assert.equal(price.billedOf({ n_done: 7 }, {}), 7);
  assert.equal(price.billedOf({ n_done: 7 }, { PRICE_AGENT_PCT: "0", PRICE_ME_PCT: "0" }), 7);
  assert.equal(price.billedOf(null, {}), 0);
  const st = { n_pages: 40, n_done: 31, bill: B(30, 8, 2, 0), agent_done: 1, me_done: 0, who_n: { app: 30, agent: 8, me: 2 } };
  assert.deepEqual(price.billOf(st), B(30, 8, 2, 0));
  assert.equal(price.billedOf(st, {}), 40);
  assert.equal(price.billedOf(st, { PRICE_AGENT_PCT: "50", PRICE_ME_PCT: "20" }), 35);
  // PRICE_BILL_AT = lettered: an agent / me page counts once it is lettered, a waiting one not at all
  assert.deepEqual(price.billOf(st, "lettered"), B(30, 1, 0, 0));
  assert.equal(price.billedOf(st, { PRICE_BILL_AT: "lettered" }), 31);
  assert.deepEqual(price.billOf({ ...st, agent_done: 99, me_done: 99 }, "lettered"), B(30, 8, 2, 0));
  assert.deepEqual(price.billOf({ bill: B(0, 0, 0, 9) }, "lettered"), B());
  // a bill that is not an object is no bill
  assert.equal(price.billedOf({ n_done: 3, bill: [1, 2] }, {}), 3);
  assert.equal(price.billedOf({ n_done: 3, bill: "x" }, {}), 3);
});

test("clear who fields: who, who_n and the status numbers are checked one by one", () => {
  assert.equal(price.checkWho(undefined), "app");
  assert.equal(price.checkWho(null), "app");
  assert.equal(price.checkWho(""), "app");
  for (const w of ["app", "agent", "me", "mix"]) assert.equal(price.checkWho(w), w);
  for (const v of ["Agent", "both", 1, true, [], {}, "app "]) refused(() => price.checkWho(v), "bad_who");
  assert.equal(price.whoOf({ who: "mix" }), "mix");
  assert.equal(price.whoOf({ who: "x" }), "app");
  assert.equal(price.whoOf({}), "app");
  assert.equal(price.whoOf(null), "app");
  assert.deepEqual(price.checkWhoN({ app: 30, agent: 8, me: 2 }, 40), { app: 30, agent: 8, me: 2 });
  assert.deepEqual(price.checkWhoN({ app: 0, agent: 0, me: 0 }, 40), { app: 0, agent: 0, me: 0 });
  assert.deepEqual(price.checkWhoN({ me: 1, agent: 0, app: 0 }, 1), { app: 0, agent: 0, me: 1 });
  for (const v of [null, undefined, [], "x", 3, {}, { app: 1, agent: 1 }, { app: 1, agent: 1, me: 1, choose: 0 }, { app: -1, agent: 0, me: 0 },
    { app: 1.5, agent: 0, me: 0 }, { app: "1", agent: 0, me: 0 }, { app: 30, agent: 8, me: 3 }, { app: 2 ** 53, agent: 0, me: 0 },
    { app: true, agent: 0, me: 0 }, { app: 1, agent: 1, pages: { "003": "agent" } }])
    refused(() => price.checkWhoN(v, 40), "bad_who_n");
  refused(() => price.checkWhoN({ app: 0, agent: 0, me: 0 }, 0), "bad_who_n");   // a project whose pages are not known yet
  // status numbers: only what is there, each a whole number, none above the project's pages; nothing else passes
  assert.deepEqual(price.cleanWho({ n_pages: 5, n_done: 2 }), {});
  assert.deepEqual(price.cleanWho(null), {});
  assert.deepEqual(price.cleanWho({ n_pages: 5, who_n: { app: 2, agent: 99, me: -1, pages: { a: "b" } }, bill: { app: 2, agent: 3, me: "x", choose: 1.5, t: "s" },
    agent_done: 7, me_done: "2" }), { who_n: { app: 2, agent: 5, me: 0 }, bill: { app: 2, agent: 3, me: 0, choose: 0 }, agent_done: 5, me_done: 0 });
  assert.deepEqual(price.cleanWho({ who_n: "x", bill: [1], agent_done: 3 }), { agent_done: 3 });
});
