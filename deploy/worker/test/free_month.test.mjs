// SPDX-License-Identifier: AGPL-3.0-only
// A project of an earlier month while nothing is on sale (src/seller.js onSale; src/projects.js boughtOnly, freeMonth;
// schema.sql free_month): it takes no free credits of the new month, and with no pack to buy it could never go on. While
// the page offers no pack it goes on with the new month's free credits; as soon as one is offered, everything is as in
// test/box_flow.test.mjs ("a continue in a later month …"). Nobody gets a month's free credits twice.
// The GPU job is the model of testlib/box_gpu.mjs. Made-up projects only.
import "../testlib/webcrypto.mjs";
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { makeWorld, newProject, sendTask, sealFor, shownNext, accountOf, pics, WT, USER, PACKS } from "../testlib/world.mjs";
import { BoxGpu } from "../testlib/box_gpu.mjs";
import { monthStartIso } from "../src/ledger.js";
import { onSale } from "../src/seller.js";

const FREE = 300;
const NOV30 = Date.UTC(2026, 10, 30, 20, 0, 0), DEC2 = Date.UTC(2026, 11, 2, 3, 0, 0);
const ENV = { BOX_BILLING: "1", PRICE_LIST: "2", FREE_CREDITS_PER_MONTH: String(FREE), LIGHT_RUN: "1" };
const PAGES = [{ t: 2, s: 0 }, { t: 2, s: 0 }];   // reading 6 + setup 80, boxes 8
const ADD = { page: "001", addbox: { box: [20, 30, 140, 90], tr: "made-up" } };
const job = (w, id) => w.supa.tables.jobs.find((j) => j.id === id);
const held = (w, id) => (job(w, id) ? [job(w, id).free_held, job(w, id).paid_held] : [0, 0]);
const used = (w, id) => (job(w, id) ? [job(w, id).free_used, job(w, id).paid_used] : [0, 0]);
const detail = async (w, ch) => (await w.call("GET", `/api/projects/${ch.id}`)).data;
const acct = async (w) => (await w.call("GET", "/api/account")).data;
const freeLeft = async (w) => (await acct(w)).free_left;
const check = (w) => w.supa._billingCheck({ p_free_per_month: FREE, p_since: monthStartIso(w.now), p_keep_days: 14, p_read: 3, p_box: 2 });
const code = (r) => [r.status, r.data.code];
let seq = 78000;
const buy = (w, n) => w.supa.tables.credits_ledger.push({ id: ++seq, user_id: USER, delta: n, reason: "purchase:polar",
  ref: `polar:ord_${seq}`, lot: `polar:ord_${seq}`, job_id: null, created_at: new Date(w.now).toISOString() });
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
const world = (env = {}, o = {}) => makeWorld({ env: { ...ENV, ...env }, now: NOV30, ...o });
async function post(w, ch, action, fields, clear = {}) {
  const envelope = await sealFor(w, ch, action, fields);
  return w.call("POST", `/api/projects/${ch.id}/${action === "continue" ? "resume" : action}`, { body: { envelope, ...clear } });
}
const confirm = (w, ch, q) => post(w, ch, "continue", { quote_ok: { n: q.n, a: q.a } }, { quote: { n: q.n, a: q.a, credits: q.credits } });
async function started(w, pages = PAGES, options = {}) {
  const ch = await newProject(w, { files: pics(pages.length), options: { src: "ja", dst: "ko", ...options } });
  assert.ok(ch.id, JSON.stringify(ch.create && ch.create.data));
  assert.equal((await sendTask(w, ch, "start", { title: "made-up" })).status, 200);
  return { ch, gpu: new BoxGpu(w, ch, pages, { hy4: options.translator === "hy4" }) };
}
/** Read in November: it waits at its quote. */
async function atQuote(w, pages, options) {
  const p = await started(w, pages, options);
  await p.gpu.run();
  return { ...p, q: (await detail(w, p.ch)).box.quote };
}
async function lettered(w) {
  const p = await atQuote(w);
  assert.equal((await confirm(w, p.ch, p.q)).status, 200);
  await p.gpu.run();
  assert.equal((await detail(w, p.ch)).state, "done");
  return p;
}
/** The free credits the ledger's own rows took from a time on, less what came back (another record than the jobs rows). */
const freeTaken = (w, from) => 0 - w.supa.tables.credits_ledger.filter((l) => l.created_at >= from).reduce((s, l) => s + (l.free || 0), 0);

test("onSale: any pack of the built info counts, a sandbox one too; none is none", () => {
  const f = (pay) => onSale({ features: { pay } });
  assert.deepEqual([onSale(null), onSale({}), f(undefined), f(null), f({}), f({ polar: null }), f({ polar: { packs: [] } }),
    f({ polar: { packs: "x" } })], Array(8).fill(false));
  assert.deepEqual([f(PACKS), f({ polar: { packs: [{ link: "https://sandbox.polar.sh/polar_cl_madeup", credits: 100 }] } }),
    f({ polar: { packs: [{ link: "" }] } })], [true, true, true]);
});

test("the quote of a November project is confirmed in December from December's free credits, and the view shows it as any project", async () => {
  const w = await world();
  const { ch, gpu, q } = await atQuote(w);
  assert.deepEqual([q.credits, used(w, ch.id), await freeLeft(w)], [8, [86, 0], FREE - 86]);
  w.now = DEC2;
  const v = (await detail(w, ch)).box;
  assert.deepEqual([v.old, v.quote.credits, await freeLeft(w)], [undefined, 8, FREE], "no word of bought credits; December is whole");
  const r = await confirm(w, ch, v.quote);
  assert.equal(r.status, 200, JSON.stringify(r.data));
  assert.deepEqual([held(w, ch.id), await freeLeft(w), (await acct(w)).held], [[8, 0], FREE - 8, 8]);
  await gpu.run();
  assert.equal((await detail(w, ch)).state, "done");
  assert.deepEqual([used(w, ch.id), await freeLeft(w)], [[94, 0], FREE - 8], "November's 86 are not taken from December");
  assert.equal(check(w).ok, true, JSON.stringify(check(w)));
});

test("▶ Continue, the switch to Gemma 4, the answer on the page language, a paid edit and a paid fix go on as well; with a pack on sale each is refused as before", async () => {
  const steps = {
    continue: async (w) => {
      const p = await atQuote(w);
      assert.equal((await confirm(w, p.ch, p.q)).status, 200);
      await p.gpu.run(undefined, { failAfter: 1 });
      await detail(w, p.ch);
      return { ch: p.ch, go: async () => sendTask(w, p.ch, "continue") };
    },
    switch: async (w) => {
      const p = await started(w, PAGES, { translator: "hy4" });
      await p.gpu.run(undefined, { failRead: 1 });
      await detail(w, p.ch);
      return { ch: p.ch, go: async () => post(w, p.ch, "continue", {}, { translator: "gemma", next: await shownNext(w, p.ch, USER, "next_switch") }) };
    },
    answer: async (w) => {
      const ch = await newProject(w, { files: pics(2), options: { src: "ja", dst: "ko" } });
      assert.equal((await post(w, ch, "start", { title: "made-up" }, { may_ask: 1, next: await shownNext(w, ch) })).status, 200);
      await new BoxGpu(w, ch, PAGES).run(undefined, { asks: true });
      assert.equal((await detail(w, ch)).note_code, "other_lang");
      const src_enc = await WT.encryptText((await accountOf(w, USER)).ak, "en".padEnd(12), { user: USER, ctx: `src:${ch.id}` });
      return { ch, go: async () => post(w, ch, "continue", { page_lang: "en" }, { lang: 1, next: await shownNext(w, ch), src_enc }) };
    },
    edit: async (w) => {
      const p = await lettered(w);
      for (let k = 0; k < 3; k++) {   // the page's three free boxes
        assert.equal((await post(w, p.ch, "edit", ADD)).status, 200);
        await p.gpu.run(undefined, { add: 0 });
      }
      const d = await detail(w, p.ch);
      const credits = Math.ceil((d.box.extra.base + d.box.extra.per) / 100) - d.box.credits;
      assert.ok(credits > 0);
      return { ch: p.ch, go: async () => post(w, p.ch, "edit", { ...ADD, extra_ok: { n: 1 } }, { extra: { n: 1, credits } }) };
    },
    fix: async (w) => {
      const p = await lettered(w);
      return { ch: p.ch, go: async () => post(w, p.ch, "redo", { page: "001", what: "translate", fix_ok: { p: 1, b: 2 } }, { fix: { p: 1, b: 2, credits: 47 } }) };
    },
  };
  for (const [name, make] of Object.entries(steps)) {
    for (const packs of [false, true]) {
      const w = await world({ HY4_TRANSLATOR: "1", PRICE_HY4_PCT: "50", ASK_LANGUAGE: "1" }, { onSale: packs });
      const { ch, go } = await make(w);
      const before = used(w, ch.id);
      w.now = DEC2;
      const { out: r } = await quiet(go);
      if (packs) {
        assert.deepEqual([...code(r), held(w, ch.id), used(w, ch.id), await freeLeft(w)], [402, "continue_needs_credits", [0, 0], before, FREE], name);
        assert.equal(job(w, ch.id).free_since, undefined, name);
      } else {
        assert.equal(r.status, 200, `${name}: ${JSON.stringify(r.data)}`);
        const [f, p] = held(w, ch.id);
        assert.ok(f > 0 && p === 0, `${name}: held ${f}/${p}`);
        assert.equal(await freeLeft(w), FREE - f, name);
      }
      assert.equal(check(w).ok, true, `${name} ${JSON.stringify(check(w))}`);
    }
  }
});

test("no credit is given twice: several November projects and new ones share December's one allowance, whatever the order", async () => {
  const w = await world({ LIMIT_FREE_JOBS_AT_ONCE: "9" });
  const a = await atQuote(w, [{ t: 60, s: 0 }]);   // 83 in November, 120 to confirm
  const b = await atQuote(w, [{ t: 60, s: 0 }]);
  assert.equal(await freeLeft(w), FREE - 166);
  w.now = DEC2;
  const dec = monthStartIso(w.now);
  assert.equal((await confirm(w, a.ch, a.q)).status, 200);
  assert.equal(await freeLeft(w), FREE - 120);
  const c = await started(w, [{ t: 1, s: 0 }]);   // a new one: 83
  await c.gpu.run();
  await detail(w, c.ch);
  assert.equal(await freeLeft(w), FREE - 203);
  const r = await confirm(w, b.ch, b.q);
  assert.deepEqual([...code(r), r.data.credits, r.data.available], [402, "not_enough_credits", 120, FREE - 203], "the third asks for more than is left");
  await a.gpu.run(w.modal.tasks.find((t) => t.job === a.ch.id && t.quote));
  await detail(w, a.ch);
  assert.deepEqual([used(w, a.ch.id), used(w, b.ch.id)], [[203, 0], [83, 0]]);
  assert.deepEqual([freeTaken(w, dec), await freeLeft(w)], [203, FREE - 203]);
  // the same project again: it counts to December already, nothing of what it took there is forgotten
  const again = await w.supa._freeMonth({ p_user: USER, p_job: a.ch.id, p_since: dec });
  assert.deepEqual([again.moved, await freeLeft(w)], [false, FREE - 203]);
  assert.equal(check(w).ok, true, JSON.stringify(check(w)));
  // and in the month after (were its files still there) it would count to that one from its next hold on, not before
  w.now = Date.UTC(2027, 0, 1, 0, 0, 1);
  assert.equal(await freeLeft(w), FREE);
  assert.equal(check(w).ok, true);
});

test("credits that come back go where they came from: December's to December, never one of November's into it", async () => {
  const w = await world();
  const { ch, gpu, q } = await atQuote(w);
  w.now = DEC2;
  assert.equal((await confirm(w, ch, q)).status, 200);
  await gpu.run(undefined, { failAfter: 0 });   // fails on our side before any page: the hold, the reading and the setup come back
  const d = await detail(w, ch);
  assert.equal(d.state, "failed");
  const [f] = used(w, ch.id);
  assert.ok(f < 86, `some of November's came back too (${f})`);
  assert.deepEqual([held(w, ch.id), await freeLeft(w)], [[0, 0], FREE], "December is whole again, and not one credit more");
  assert.equal(job(w, ch.id).free_prev, f);
  assert.equal(check(w).ok, true, JSON.stringify(check(w)));
  assert.equal((await sendTask(w, ch, "continue")).status, 200);
  const [h] = held(w, ch.id);
  assert.equal(await freeLeft(w), FREE - h);
});

test("as soon as a pack is on sale: bought credits only, also for a project that took December's free ones before; what it took still counts", async () => {
  const w = await world();
  const { ch, gpu, q } = await atQuote(w);
  const p2 = await atQuote(w);
  w.now = DEC2;
  assert.equal((await confirm(w, ch, q)).status, 200);
  await gpu.run(undefined, { failAfter: 1 });
  await detail(w, ch);
  const left = await freeLeft(w);
  assert.ok(left < FREE);
  w.sell(true);
  const v = await detail(w, ch);
  assert.deepEqual([v.box.old, (await detail(w, p2.ch)).box.old], [true, true]);
  assert.deepEqual([code(await sendTask(w, ch, "continue")), code(await confirm(w, p2.ch, p2.q))],
    [[402, "continue_needs_credits"], [402, "continue_needs_credits"]]);
  assert.equal(await freeLeft(w), left);
  buy(w, 100);
  assert.equal((await sendTask(w, ch, "continue")).status, 200);
  assert.deepEqual([held(w, ch.id)[0], held(w, ch.id)[1] > 0, await freeLeft(w)], [0, true, left], "bought ones, as the page says");
  assert.equal(check(w).ok, true, JSON.stringify(check(w)));
});

test("a project whose first start of November came to nothing starts again in December", async () => {
  const w = await world({}, { now: Date.UTC(2026, 10, 30, 23, 55, 0) });
  const ch = await newProject(w, { files: pics(2), options: { src: "ja", dst: "ko" } });
  w.modal.fail = true;
  assert.ok((await quiet(() => sendTask(w, ch, "start", { title: "made-up" }))).out.status >= 500);
  w.modal.fail = false;
  assert.deepEqual([job(w, ch.id).status, held(w, ch.id), used(w, ch.id)], ["settled", [0, 0], [0, 0]]);
  w.now = Date.UTC(2026, 11, 1, 0, 5, 0);
  const r = await sendTask(w, ch, "start", { title: "made-up" });
  assert.deepEqual([r.status, held(w, ch.id), await freeLeft(w)], [200, [86, 0], FREE - 86], JSON.stringify(r.data));
  assert.equal(check(w).ok, true, JSON.stringify(check(w)));
});

test("a hold that is open when the month turns stays November's", async () => {
  const w = await world();
  const { ch, gpu, q } = await atQuote(w);
  w.now = Date.UTC(2026, 10, 30, 23, 59, 0);
  assert.equal((await confirm(w, ch, q)).status, 200);
  w.now = Date.UTC(2026, 11, 1, 0, 1, 0);
  const a = await acct(w);
  assert.deepEqual([a.free_left, a.held], [FREE, 0], "nothing of it comes back to December");
  assert.deepEqual(w.supa._freeMonth({ p_user: USER, p_job: ch.id, p_since: monthStartIso(w.now) }), { ok: true, moved: false });
  await gpu.run();
  assert.equal((await detail(w, ch)).state, "done");
  assert.deepEqual([used(w, ch.id), await freeLeft(w)], [[94, 0], FREE]);
});

test("an account without a free allowance gets none this way, and bought credits are used after the free ones", async () => {
  const w = await world({ FREE_GUARD_KEY: "made-up-guard-key-0123456789-abcdefghij" });
  const { ch, gpu, q } = await atQuote(w);
  const p2 = await atQuote(w);
  w.now = DEC2;
  buy(w, 50);
  assert.equal((await confirm(w, ch, q)).status, 200);
  assert.deepEqual(held(w, ch.id), [8, 0]);
  await gpu.run();
  await detail(w, ch);
  Object.assign(w.supa.tables.profiles.find((p) => p.id === USER), { free_state: "ip", free_recheck_at: "2027-06-01T00:00:00Z" });
  assert.equal(await freeLeft(w), 0);
  assert.equal((await confirm(w, p2.ch, p2.q)).status, 200);
  assert.deepEqual(held(w, p2.ch.id), [0, 8]);
  assert.equal(check(w).ok, true, JSON.stringify(check(w)));
});

test("a database without free_month: refused as before with one alarm line, nothing held or charged, everything else works", async () => {
  const w = await world();
  w.supa.noFreeMonth = true;
  const { ch, q } = await atQuote(w);
  const tasks = w.modal.tasks.length;
  w.now = DEC2;
  const { out, logs } = await quiet(async () => [await confirm(w, ch, q), await confirm(w, ch, q)]);
  assert.deepEqual(out.map(code), [[402, "not_enough_credits"], [402, "not_enough_credits"]]);
  assert.deepEqual(logs.filter((l) => l.startsWith("alarm")), ["alarm: free_month missing: run schema.sql"]);
  assert.deepEqual([held(w, ch.id), used(w, ch.id), w.modal.tasks.length, await freeLeft(w)], [[0, 0], [86, 0], tasks, FREE]);
  await (await started(w)).gpu.run();   // (a project of this month starts, and is read)
  w.supa.noFreeMonth = false;   // the migration ran
  assert.equal((await confirm(w, ch, q)).status, 200);
});

test("free_month fails: an error, nothing held or charged, the project rests as it was and the day's task comes back", async () => {
  const w = await world();
  const { ch, q } = await atQuote(w);
  w.now = DEC2;
  await detail(w, ch);
  const n = () => (w.r2.json(`u/${USER}/tasks.json`) || { n: 0 }).n;
  await confirm(w, ch, { ...q, credits: q.credits + 1 });   // (refused; the day's counter is December's now)
  const before = [w.modal.tasks.length, JSON.stringify(w.supa.tables.credits_ledger)];
  w.supa.failRpc = (t) => t === "rpc/free_month";
  const { out } = await quiet(() => confirm(w, ch, q));
  assert.ok(out.status >= 500, JSON.stringify(out));
  assert.deepEqual([w.modal.tasks.length, JSON.stringify(w.supa.tables.credits_ledger)], before);
  assert.deepEqual([held(w, ch.id), used(w, ch.id)], [[0, 0], [86, 0]]);
  w.supa.failRpc = null;
  const d = await detail(w, ch);
  assert.deepEqual([d.state, d.note_code, d.box.quote.credits], ["awaiting", "quote", 8]);
  assert.equal((await confirm(w, ch, q)).status, 200, "and the next click goes through at once");
  assert.equal(n(), 1);
});

test("migrations/20261224_free_month.sql is schema.sql's own statements, and schema.sql counts a moved project the same way in the hold and the daily check", () => {
  const file = (f) => readFileSync(new URL(`../${f}`, import.meta.url), "utf8");
  const sql = file("schema.sql"), mig = file("migrations/20261224_free_month.sql");
  const fn = (s, name) => s.match(new RegExp(`create or replace function public\\.${name}\\([\\s\\S]*?\\n\\$\\$;\\n`))[0];
  const names = [...mig.matchAll(/create or replace function public\.(\w+)\(/g)].map((m) => m[1]);
  assert.deepEqual(names, ["free_month", "hold_credits", "settle_credits", "billing_check"]);
  for (const n of names.filter((n) => n !== "settle_credits")) assert.equal(fn(mig, n), fn(sql, n), n);
  // settle_credits went further since: these five lines and nothing else (20261224_refund_totals_then_disputes.sql, which has it as it is now)
  const more = ["  v_closed    jsonb;\n",
    "  if v_rel_paid + v_back_paid > 0 then\n    v_closed := public.closed_lots(p_user);   -- before the rows below\n  end if;\n",
    "  perform public.late_back(p_user, v_closed, v_rel_paid + v_back_paid, p_job || ':' || j.holds || coalesce(':' || v_k, ''));\n"];
  const now = fn(sql, "settle_credits");
  for (const m of more) assert.equal(now.split(m).length, 2, m);
  assert.equal(more.reduce((s, m) => s.replace(m, ""), now), fn(mig, "settle_credits"));
  assert.equal(fn(file("migrations/20261224_refund_totals_then_disputes.sql"), "settle_credits"), now);
  const rest = names.reduce((s, n) => s.replace(fn(mig, n), ""), mig.slice(mig.indexOf("begin;\n") + 7, mig.indexOf("\ncommit;"))).split("\n").filter(Boolean);
  assert.equal(rest.length, 4);
  for (const line of rest) assert.ok(sql.includes(`${line}\n`), line);
  assert.ok(mig.endsWith("\ncommit;\nnotify pgrst, 'reload schema';\n"));
  const part = "free_used + free_held - case when created_at < p_since then free_prev else 0 end";
  assert.ok(fn(sql, "hold_credits").includes(part) && fn(sql, "billing_check").includes(part));
});
