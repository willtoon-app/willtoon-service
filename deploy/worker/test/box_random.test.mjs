// SPDX-License-Identifier: AGPL-3.0-only
// The box rule under random use (src/box.js, src/projects.js boxTask, the ledger's hold_credits / settle_credits): many
// made-up accounts do what a person, a slow network and a failing GPU can do, in a random order — projects made and
// started (half of the accounts with a saved limit, "don't ask up to N credits": then half of the starts send their N,
// clear and sealed, which may differ), tasks run, failed on our side, stopped, never picked up or delivered twice, quotes confirmed (right, stale,
// missing), continues, edits that hide, show, add and remove boxes, reads, deletions, purchases, hours and days passing
// with the daily job. After every step the money records must add up (the daily self-check's ten checks), no alarm line
// may be logged, and no project may be charged above its quote or above what its counts cost; whenever a project rests
// and was read, it must be charged exactly what its counts cost, and show exactly the quote its boxes ask for. And
// credits only change after a yes to a shown price, by no more than that price: what a project holds and has used never
// rises in a step by more than the prices the requests of that step named for it (none named: never at all).
// Calls are also cut short at a random outside write (testlib/cut.mjs: the Worker stopped, an answer that never
// arrived): a start, a confirm, a continue, an edit, a read, the daily job. Whatever such a call left behind, the next
// reads must settle it: nothing stays held, nothing is charged for a task that did not run.
// The GPU job is the model of testlib/box_gpu.mjs. BOX_RANDOM_SEEDS / BOX_RANDOM_STEPS / BOX_RANDOM_FROM: a longer run;
// BOX_RANDOM_CUT: the chance of a cut per call (0 = none).
import "../testlib/webcrypto.mjs";
import { test } from "node:test";
import assert from "node:assert/strict";
import { makeWorld, newProject, sendTask, sealFor, withCode, pics, WT, USER, shownNext } from "../testlib/world.mjs";
import { FakeLimiter } from "../testlib/fakes.mjs";
import { BoxGpu } from "../testlib/box_gpu.mjs";
import { autoCost } from "../src/box.js";
import { cutAt } from "../testlib/cut.mjs";
import { dailyJob } from "../src/index.js";
import { monthStartIso } from "../src/ledger.js";

const SEEDS = Number(process.env.BOX_RANDOM_SEEDS || 24);
const STEPS = Number(process.env.BOX_RANDOM_STEPS || 50);
const FROM = Number(process.env.BOX_RANDOM_FROM || 1);
const CUT = Number(process.env.BOX_RANDOM_CUT ?? 0.06);
const DEBUG = process.env.BOX_RANDOM_DEBUG === "1";   // the whole trail in a failure's message, with every project's numbers
const GRACE = 35 * 60, GIVE_UP = 30 * 60, DAY = 86400;
// price lists {read, box, art}; the rule twice as often
const PRICES = [[3, 1, 2], [3, 1, 2], [2, 2, 3], [5, 1, 1]];
// what a refused task or project may say (a person's doing, a limit, or not enough credits): never a fault of ours
const REFUSED = new Set(["busy", "quote_needed", "quote_changed", "no_quote", "nothing_to_continue", "not_finished", "not_enough_credits",
  "credits_held", "continue_needs_credits", "started_already", "jobs_at_once", "upload_incomplete", "not_started", "replayed_envelope",
  "stale_envelope", "already_started", "not_found", "too_many_pages", "hold_changed"]);

function rng(seed) {   // mulberry32
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

async function runSeed(seed, steps) {
  const R = rng(seed);
  const int = (a, b) => a + Math.floor(R() * (b - a + 1));
  const pick = (xs) => xs[Math.floor(R() * xs.length)];
  const chance = (p) => R() < p;
  const [READ, BOX, ART] = pick(PRICES);
  const FREE = pick([0, 20, 100, 100]);
  const price = { read: READ, box: BOX, art: ART };
  // pricing v2's flat part, which testlib/box_gpu.cost (the counts' variable part) leaves out: the setup once anything
  // is billed, and the fixes counted (40 a fix, 3 a page, 2 a text box). The setup comes back when every page of the
  // first job failed: nothing of the reading charged and no box billed. back false: before the read that settles that run
  // (the setup and the failed pages' reading, charged when the pages were read, come back with it)
  const flatOf = (p, back) => {
    const b = p.gpu.bx();
    return ((b.n.app > 0 || b.rd.app - (back ? b.rf : 0) > 0) ? 80 : 0) + (b.fix ? 40 * b.fix.r + READ * b.fix.p + BOX * b.fix.b : 0);
  };
  const costOf = (p, back = true) => p.gpu.cost(price, back) + flatOf(p, back);
  const CAP = pick([["20", "200"], ["20", "200"], ["3", "4"]]);   // pages per project: the free plan's, the paid plan's
  const w = await makeWorld({ taskLimit: 1e9, env: { BOX_BILLING: "1", PRICE_READ_CREDITS: String(READ), PRICE_BOX_CREDITS: String(BOX),
    PRICE_ART_BOXES: String(ART), FREE_CREDITS_PER_MONTH: String(FREE), LIMIT_FREE_JOBS_AT_ONCE: "3", LIMIT_PAID_JOBS_AT_ONCE: "3", LIMIT_FREE_PAGES_PER_JOB: CAP[0], LIMIT_PAID_PAGES_PER_JOB: CAP[1],
    LIMIT_FREE_TASKS_PER_DAY: "100000", LIMIT_PAID_TASKS_PER_DAY: "100000", LIMIT_PENDING_PROJECTS: "1000", RATE_API: new FakeLimiter(1e9) },
    onSale: seed % 2 === 0, now: seed % 4 < 2 ? Date.UTC(2026, 10, 30, 22, 0, 0) : undefined });
  // (every second account: nothing on sale; half of all see the month turn; every eighth: that, and a pack comes on sale half-way)
  const MONTH0 = new Date(w.now).getUTCFullYear() * 12 + new Date(w.now).getUTCMonth();
  const LIMIT = chance(0.5) ? int(1, 40) : 0;   // the account's saved "don't ask up to N credits" (0: always ask)
  if (LIMIT) assert.equal((await w.call("PUT", "/api/settings", { body: { form: { quote_limit: LIMIT } } })).status, 200);
  // the prices named by the requests sent since the last check, by project: next (+ the limit), quote, extra, fix
  const said = new Map();
  const call = w.call;
  w.call = (method, path, o = {}) => {
    const id = method === "POST" && (path.match(/^\/api\/projects\/([^/]+)\/(start|resume|edit|redo)$/) || [])[1];
    const b = o.body || {};
    if (id) said.set(id, (said.get(id) || 0) + ["next", "quote", "extra", "fix"].reduce((n, k) => n + Math.max(0, Number(b[k] && b[k].credits) || 0), 0)
      + (/start$/.test(path) ? Number(b.quote_auto) || 0 : 0));
    return call(method, path, o);
  };
  let taken = new Map();   // what each project held and had used at the last check
  const projects = [];   // {ch, gpu, started, pending: {task, at, o, dead} | null, last (the last task run), gone, cap}
  const trail = [];      // the steps so far, for a failure's message
  const alarms = [];
  let nextCron = w.now + 3600 * 1000;
  let buys = 0;
  const say = (...a) => trail.push(a.join(" "));
  const stats = {};      // what the run did, counted
  const hit = (k, n = 1) => { stats[k] = (stats[k] || 0) + n; };
  const where = () => `seed ${seed} price ${READ}/${BOX}/${ART} free ${FREE}\n${trail.slice(DEBUG ? 0 : -14).join("\n")}${DEBUG ? `\nNOW\n${numbers().join("\n")}` : ""}`;

  const jobOf = (p) => w.supa.tables.jobs.find((j) => j.id === p.ch.id) || null;
  /** (DEBUG) every project's numbers: the ledger's, the row's record, the model's cost, counts and pages */
  const numbers = () => projects.filter((p) => !p.gone).map((p) => {
    const j = jobOf(p), row = rowOf(p), b = p.gpu.bx();
    return [`    #${p.n} ${p.gpu.state} ledger ${j ? `${j.status} used ${j.free_used + j.paid_used} held ${j.free_held + j.paid_held} quote ${j.quote}` : "-"}`,
      `row held ${row && row.held} billed ${JSON.stringify(row && row.billed)} cost ${costOf(p)}`,
      `bx rd ${b.rd.app} q ${b.q.app}/${b.qa.app} ok ${b.ok.app}/${b.oka.app} n ${b.n.app}/${b.a.app} rf ${b.rf}`,
      `pages ${p.gpu.pages.map((g) => `${g.t}+${g.s}${g.hidden ? "h" : ""}${g.read ? "" : "u"}:c${g.conf}/${g.confArt}:d${g.done}/${g.ds}/${g.art}${g.failed ? "F" : ""}`).join(" ")}`,
      p.pending ? `pending ${p.pending.task ? p.pending.task.action : "(a call cut short)"}${p.pending.dead ? " dead" : ""}` : ""].join(" ");
  });
  const usedOf = (p) => (jobOf(p) ? jobOf(p).free_used + jobOf(p).paid_used : 0);
  const heldOf = (p) => (jobOf(p) ? jobOf(p).free_held + jobOf(p).paid_held : 0);
  const rowOf = (p) => (w.r2.json(`u/${USER}/jobs.json`) || []).find((r) => r.id === p.ch.id);
  // the credits as they stand: the balance, and what each project holds and has used (a record with nothing in it is none)
  const money = () => JSON.stringify([w.supa.balance(USER), w.supa.tables.jobs.map((j) => [j.id, j.free_held, j.paid_held, j.free_used, j.paid_used])
    .filter((x) => x.slice(1).some((v) => v !== 0))]);
  const snap = () => ({ balance: w.supa.balance(USER),
    jobs: new Map(w.supa.tables.jobs.map((j) => [j.id, [j.free_held + j.paid_held, j.free_held + j.paid_held + j.free_used + j.paid_used]])) });
  /** Nothing was taken since `a`: the balance is not lower, no project holds more, none has held + used more. */
  const nothingTaken = (a, why) => {
    const b = snap();
    assert.ok(b.balance >= a.balance, `${why}: the balance fell ${a.balance} -> ${b.balance}\n${where()}`);
    for (const [id, [held, all]] of b.jobs) {
      const [h0, a0] = a.jobs.get(id) || [0, 0];
      assert.ok(held <= h0 && all <= a0, `${why}: a project holds or was charged more [${h0}, ${a0}] -> [${held}, ${all}]\n${where()}`);
    }
  };
  const alive = () => projects.filter((p) => !p.gone);
  /** no task of the project is under way as the Worker sees it (run, or given up and the grace time over) */
  const idle = (p) => {
    if (!p.pending) return true;
    const age = (w.now - p.pending.at) / 1000;
    if (age >= GIVE_UP) p.pending.dead = true;   // the GPU job gives a task up after 30 minutes in the queue
    if (p.pending.dead && age > GRACE) p.pending = null;
    return !p.pending;
  };

  /** After every step. */
  const invariants = () => {
    const c = w.supa._billingCheck({ p_free_per_month: FREE, p_since: monthStartIso(w.now), p_keep_days: 14, p_read: READ, p_box: BOX });
    assert.ok(c.ok, `the money records do not add up ${JSON.stringify(c)}\n${where()}`);
    assert.deepEqual(alarms, [], `${alarms.join(" | ")}\n${where()}`);
    assert.ok(w.supa.balance(USER) >= 0, where());
    // the free credits the ledger's rows took, less what came back: never more than one allowance a month
    const months = new Date(w.now).getUTCFullYear() * 12 + new Date(w.now).getUTCMonth() - MONTH0 + 1;
    const free = 0 - w.supa.tables.credits_ledger.reduce((s, l) => s + (l.free || 0), 0);
    assert.ok(free <= FREE * months, `${free} free credits in ${months} month(s) of ${FREE}\n${where()}`);
    const now = new Map(w.supa.tables.jobs.map((j) => [j.id, j.free_held + j.paid_held + j.free_used + j.paid_used]));
    for (const [id, n] of now) {
      const rose = n - (taken.get(id) || 0);
      assert.ok(rose <= (said.get(id) || 0), `${rose} credits taken for ${said.get(id) || 0} agreed to\n${where()}`);
      if (rose > 0) hit("credits taken after a yes");
    }
    taken = now;
    said.clear();
    for (const p of projects) {
      const j = jobOf(p);
      if (!j) continue;
      const used = j.free_used + j.paid_used;
      assert.ok(used <= j.quote, `charged above the quote: ${used} > ${j.quote}\n${where()}`);
      assert.ok(used <= costOf(p, false), `charged above what the counts cost: ${used} > ${costOf(p, false)}\n${where()}`);
      if (p.cap !== undefined) assert.ok(used <= p.cap, `charged above what the person allowed: ${used} > ${p.cap}\n${where()}`);
      if (p.lost) assert.equal(used, 0, `a project whose start was cut short is charged nothing\n${where()}`);
    }
  };
  /** A project that was settled for good (deleted, expired, the account's key reset): exactly what its counts cost. */
  const settledFor = (p, why) => {
    const j = jobOf(p);
    if (!j) return;
    assert.deepEqual([j.status, j.free_held + j.paid_held, j.free_used + j.paid_used], ["settled", 0, costOf(p)], `${why}\n${where()}`);
  };
  /**
   * A cut for the call that follows: at its k-th outside write (k random up to max), before or after it. `live` is the
   * cut under way: what the call logs after it is gone is no log line of the Worker (a Worker that stopped logs nothing).
   */
  let live = null;
  const cutNow = (max) => {
    const k = int(1, max);
    const cut = cutAt(w, (what, i) => i === k, chance(0.5) ? "before" : "after");
    live = cut;
    return { get fired() { return cut.fired; }, get what() { return cut.what; }, end() { cut.end(); live = null; } };
  };
  /** A read cut short (a project's view, the list): whatever it settled or not, the next read finds the truth. */
  const cutRead = async (path) => {
    const cut = cutNow(4);
    try {
      await w.call("GET", path);
    } catch (e) {
      if (!cut.fired) throw e;
    } finally {
      cut.end();
    }
    if (cut.fired) {
      say("a read cut short", path.split("/").length > 3 ? "(a project)" : "(the list)", cut.what.split(" ")[0]);
      hit("cut short: a read");
    }
  };
  /**
   * What a task call that was cut short left behind (n, was: the tasks and the credits before it). The task was sent or
   * not, credits are held for it or not; nothing was charged by it, and no other project holds more.
   */
  const cutShort = async (p, name, n, was, cut) => {
    const sent = w.modal.tasks.length - n;
    assert.ok(sent === 0 || sent === 1, where());
    const b = snap();
    for (const [id, [held, all]] of b.jobs) {
      const [h0, a0] = was.jobs.get(id) || [0, 0];
      if (id === p.ch.id) assert.ok(all - held <= a0, `${name} cut short: charged for it [${h0}, ${a0}] -> [${held}, ${all}]\n${where()}`);
      else assert.ok(held <= h0 && all <= a0, `${name} cut short: another project holds or was charged more\n${where()}`);
    }
    say(name, p.n, "-> cut short at", cut.what.split(" ")[0], sent ? "(the task was sent)" : "", "held", heldOf(p));
    hit(`cut short: ${name.split(" (")[0]}${sent ? ", task sent" : ""}`);
    if (heldOf(p) > 0) hit("cut short with credits held");
    // (a start whose last write arrived and whose answer did not: the list shows the project as started, like any other)
    if (!p.started && (rowOf(p) || {}).started) p.started = true;
    if (!p.started) {
      // a start: its row never says "started", so the person cannot open the project; all that is held for it comes
      // back when the uploads' time is over, whether the GPU job read the pages or not
      p.lost = true;
      p.gone = true;
      if (sent && chance(0.5)) await p.gpu.run(w.modal.tasks.at(-1), { sealedAuto: p.sealedAuto });
      return { status: 0, data: {} };
    }
    // the task runs like any other; without one the row may say "a task under way" for the task's grace time
    p.pending = sent ? { task: w.modal.tasks.at(-1), at: w.now, o: null, dead: false } : { task: null, at: w.now, o: null, dead: true };
    if (heldOf(p) > 0) p.cap = usedOf(p) + heldOf(p);   // (the person did ask for it)
    return { status: 0, data: {} };
  };
  /** Read a project as the page does; at rest it must be settled, charged what its counts cost, with the right quote. */
  const read = async (p) => {
    if (chance(CUT / 2)) await cutRead(`/api/projects/${p.ch.id}`);
    const r = await w.call("GET", `/api/projects/${p.ch.id}`);
    assert.equal(r.status, 200, `${JSON.stringify(r.data)}\n${where()}`);
    const d = r.data;
    if (!idle(p) || !p.started) return d;
    const j = jobOf(p);
    const used = usedOf(p);
    if (j) assert.deepEqual([j.status, heldOf(p), used, d.box.credits], ["settled", 0, costOf(p), costOf(p)], `at rest\n${where()}`);
    hit("read at rest");
    if (p.gpu.state === "awaiting") hit("quote shown");
    if (p.gpu.bx().rf > 0) hit("read with failed pages");
    const b = p.gpu.bx();
    if (p.gpu.state === "awaiting") {
      const target = READ * p.gpu.pages.length + BOX * (b.q.app + (ART - 1) * Math.min(b.qa.app, b.q.app));
      // pricing v2: the target adds the fixed setup (80; it is in `used` already unless the first job failed whole) and,
      // when the quote is a further run, the fix's fixed setup (40); the fixes counted so far are in `used` too
      const fix = b.fix || { r: 0, p: 0, b: 0 };
      const again = b.ok.app > 0 || b.n.app > 0 ? 1 : 0;
      const flat = 80 + 40 * (fix.r + again) + READ * fix.p + BOX * fix.b;
      const { parts, pct, round, ...q } = d.box.quote;
      assert.deepEqual(q, { n: b.q.app, a: b.qa.app, new: Math.max(0, b.q.app - b.n.app), new_a: Math.max(0, b.qa.app - b.a.app),
        read: p.gpu.pages.length - b.rd.app, credits: Math.max(0, target + flat - used), ...(again ? { again: 1 } : {}) },
      `the quote\n${where()}`);
      // the dialog's lines: whole credits, none below 0, in their order, adding up to the total exactly
      // (pricing v2 adds the fixed setup as its own line, last: box.js quoteParts)
      const kinds = ["back", "read", "text", "art", "setup"];
      assert.ok(Array.isArray(parts) && parts.every((x, i) => Number.isSafeInteger(x.credits) && x.credits >= 0 && x.n > 0
        && kinds.includes(x.k) && (i === 0 || kinds.indexOf(parts[i - 1].k) < kinds.indexOf(x.k))), `the quote's lines\n${where()}`);
      assert.equal(parts.reduce((s, x) => s + x.credits, 0), q.credits, `the quote's lines add up\n${where()}`);
      assert.equal(pct, undefined, `no Hy4 rate\n${where()}`);
    } else assert.equal(d.box.quote, null, `no quote\n${where()}`);
    return d;
  };
  /**
   * A task call: 200, or refused for a reason of the list with nothing taken. A task call first settles every ended run
   * nobody has read since (credits come back): after a list, which does the same, a refusal moves no credit at all.
   */
  const task = async (p, name, call, o = {}) => {
    const listed = chance(0.5);
    if (listed) {
      await w.call("GET", "/api/projects");
      reap();   // (the list drops a project past its keep time: there is nothing to call for it any more)
      if (p.gone) {
        say(name, p.n, "-> expired by the list read first");
        return { status: 404, data: { code: "no_project" } };
      }
    }
    const before = money();
    const was = snap();
    const n = w.modal.tasks.length;
    // (a call cut short: from one of its outside writes on, nothing more of it happens)
    const cut = !o.sendFails && !o.noCut && chance(CUT) ? cutNow(10) : null;
    if (o.sendFails) w.modal.fail = true;
    let r;
    try {
      r = await call();
    } catch (e) {
      if (!cut || !cut.fired) throw e;
    } finally {
      w.modal.fail = false;
      if (cut) cut.end();
    }
    if (cut && cut.fired) {
      const out = await cutShort(p, name, n, was, cut);
      if (p.pending && p.pending.task && o.run) p.pending.o = o.run;
      return out;
    }
    if (r.status === 200) {
      assert.equal(w.modal.tasks.length, n + 1, `a task was sent\n${where()}`);
      p.pending = { task: w.modal.tasks.at(-1), at: w.now, o: o.run || null, dead: false };
      p.started = true;
      if (r.data.held !== undefined) assert.equal(heldOf(p), r.data.held, `held as answered\n${where()}`);
      if (heldOf(p) > 0) p.cap = usedOf(p) + heldOf(p);   // what the person has allowed for the project so far
      say(name, p.n, "-> sent, held", heldOf(p));
      hit(`sent ${name.split(" (")[0]}`);
      return r;
    }
    assert.equal(w.modal.tasks.length, n, `nothing was sent\n${where()}`);
    if (listed) assert.equal(money(), before, `${name} ${p.n}: refused (${r.status} ${r.data && r.data.code}), and no credit moved\n${where()}`);
    nothingTaken(was, `${name} ${p.n}: refused (${r.status} ${r.data && r.data.code})`);
    const failedSend = !!o.sendFails && r.status >= 500;   // (a call refused before its send is refused as always)
    if (!failedSend) assert.ok(r.status < 500 && REFUSED.has(r.data.code), `${name}: ${r.status} ${JSON.stringify(r.data)}\n${where()}`);
    if (o.expect && !failedSend) assert.ok(o.expect.includes(r.data.code), `${name}: ${r.data.code}, expected ${o.expect}\n${where()}`);
    say(name, p.n, "->", r.status, r.data.code);
    hit(failedSend ? "send failed" : `refused ${r.data.code}`);
    return r;
  };
  /** Time passes; the daily job runs once a day (its money check must be clean; expired projects are settled and go). */
  const pass = async (seconds) => {
    let left = seconds;
    while (w.now + left * 1000 >= nextCron) {
      const dt = Math.max(0, (nextCron - w.now) / 1000);
      w.advance(dt);
      left -= dt;
      nextCron += DAY * 1000;
      if (chance(CUT)) {
        // the daily job cut short (its sweep after a settle, between a project's files and its row, …): the next run
        // does what is left
        const cut = cutNow(12);
        try {
          await dailyJob(w.env, { fetch: w.fetch, now: () => w.now });
        } catch (e) {
          if (!cut.fired) throw e;
        } finally {
          cut.end();
        }
        if (cut.fired) {
          say("the daily job cut short at", cut.what.split(" ")[0]);
          hit("cut short: the daily job");
        }
      }
      const out = await dailyJob(w.env, { fetch: w.fetch, now: () => w.now });
      hit("daily job");
      assert.ok(out.billing && out.billing.ok, `the daily check ${JSON.stringify(out.billing)}\n${where()}`);
      reap();
    }
    w.advance(Math.max(0, left));
  };
  /** A project whose row is gone has expired (the daily job's sweep, or a list read after its keep time): settled for good. */
  const reap = () => {
    for (const p of alive()) {
      if (rowOf(p)) continue;
      p.gone = true;
      say("expired", p.n);
      hit("expired");
      settledFor(p, "expired");
    }
  };
  /** Point 1 A: a start / ▶ Continue sent with numbers the page does not show now (left out, a credit more or less, another
   *  up_to) holds nothing; a 409 hold_changed names what the view shows (a known count leaves up_to out: null). */
  const stale = async (p, action) => {
    const shown = await shownNext(w, p.ch);
    if (!shown) return;
    const otherUp = shown.up_to === null ? int(0, 6) : pick([null, shown.up_to + 1]);
    const bad = pick([null, { credits: shown.credits + pick([1, 2]), up_to: shown.up_to },
      shown.credits > 0 ? { credits: shown.credits - 1, up_to: shown.up_to } : null, { credits: shown.credits, up_to: otherUp }]);
    const r = await task(p, `stale ${action}`, () => sendTask(w, p.ch, action, {}, { next: bad }), { noCut: true });
    assert.notEqual(r.status, 200, `a ${action} with numbers the page did not show (${JSON.stringify(bad)}, shown ${JSON.stringify(shown)}) was sent\n${where()}`);
    if (r.data.code === "hold_changed" && !p.gone)
      assert.deepEqual({ credits: r.data.credits, up_to: r.data.up_to ?? null }, await shownNext(w, p.ch), `the 409 names what the view shows\n${where()}`);
  };
  const confirmBody = async (p, q) => ({ envelope: await sealFor(w, p.ch, "continue", { quote: { n: q.n, a: q.a } }), quote: q });
  /** A start; with a saved limit, half of the time with the person's N beside it (the clear one, and the sealed one,
   *  which may differ or be 0: the GPU job takes the lower, CONTRACT §5.2 "the limit"). */
  const start = async (p, sendFails) => {
    if (chance(0.12)) await stale(p, "start");
    if (p.gone) return { status: 404, data: { code: "no_project" } };
    if (!LIMIT || chance(0.5)) return task(p, "start", () => sendTask(w, p.ch, "start", {}), { sendFails });
    const n = pick([LIMIT, LIMIT, int(1, 60)]);
    const sealed = pick([n, n, n, int(0, 60)]);
    p.sealedAuto = sealed;
    const r = await task(p, "start (limit)", async () => w.call("POST", `/api/projects/${p.ch.id}/start`,
      { body: { envelope: await sealFor(w, p.ch, "start", { quote_auto: sealed }), quote_auto: n, next: await shownNext(w, p.ch) } }), { sendFails, run: { sealedAuto: sealed } });
    if (r.status === 200) {
      const auto = w.modal.tasks.at(-1).auto;
      assert.equal(r.data.auto, auto ? auto.credits : undefined, `the start's answer tells the budget it held\n${where()}`);
      if (auto) assert.ok(auto.credits <= Math.min(n, LIMIT), `a budget above what the person allowed\n${where()}`);
      hit(auto ? "start with a budget" : "start with a limit, no budget");
    }
    return r;
  };

  const saved = console.error;
  console.error = (...a) => {
    const l = a.join(" ");
    if (live && live.fired) return;
    if (l.startsWith("alarm")) alarms.push(l);
  };
  try {
    for (let step = 0; step < steps; step++) {
      w.advance(1);
      if (seed % 8 === 5 && step === Math.floor(steps / 2)) w.sell(true);
      reap();
      const all = alive();
      const quiet = all.filter((p) => idle(p));
      const waiting = all.filter((p) => p.pending && !p.pending.dead && (w.now - p.pending.at) / 1000 < GIVE_UP);
      const x = R();
      if (x < 0.10 && all.length < 4) {
        // a new project: plain pictures (the Worker knows the page count) or an archive (it does not)
        const pages = Array.from({ length: int(1, 5) }, () => ({ t: chance(0.15) ? 0 : int(1, 8), s: chance(0.6) ? 0 : int(1, 2),
          kept: chance(0.3) ? int(1, 2) : 0 }));   // (kept: lines left as they are, which a paid edit may letter)
        const archive = chance(0.25);
        const was = snap();
        const ch = await newProject(w, archive
          ? { files: [{ name: "c.cbz", bytes: new TextEncoder().encode(`made-up archive ${seed} ${step}`), kind: "archive" }],
            pages: chance(0.5) ? pages.length : 1 }   // (the count is the person's word: it may say less than the archive holds)
          : { files: pics(pages.length) });
        if (!ch.id) {
          assert.ok(ch.create.status < 500 && REFUSED.has(ch.create.data.code), `${JSON.stringify(ch.create.data)}\n${where()}`);
          nothingTaken(was, `new project refused (${ch.create.data.code})`);   // (a create settles ended runs first, as a task does)
          say("new project ->", ch.create.data.code);
          hit(`refused ${ch.create.data.code}`);
        } else {
          // (an archive with more pages than its task allows: refused whole, as the core does today, or read in parts)
          const p = { ch, gpu: new BoxGpu(w, ch, pages, { whole: archive && chance(0.5) }), started: false, pending: null, last: null, gone: false,
            n: projects.length };
          projects.push(p);
          say("new project", p.n, archive ? "archive" : "pictures", JSON.stringify(pages));
          hit(archive ? "new archive" : "new pictures");
          if (chance(0.9)) await start(p, chance(0.06));
        }
      } else if (x < 0.36 && waiting.length) {
        // the GPU job runs a task: to its end, or it fails on our side, or the person stops it
        const p = pick(waiting);
        const y = R();
        const o = { ...(p.pending.o || {}) };
        if (y < 0.10) o.failRead = int(0, 2);
        else if (y < 0.28) o.failAfter = int(0, 2);
        else if (y < 0.40) o.stopAfter = int(0, 2);
        if (chance(0.3)) o.keepArt = (pg, fresh) => Math.max(0, fresh - 1);
        say("run", p.n, p.pending.task.action, p.pending.task.quote ? "confirm" : "", JSON.stringify({ failRead: o.failRead, failAfter: o.failAfter, stopAfter: o.stopAfter, lessArt: !!o.keepArt }));
        const b0 = p.gpu.bx();
        await p.gpu.run(p.pending.task, o);
        if (p.pending.task.auto && p.gpu.byLimit) {
          hit("confirmed by the limit");
          // what the boxes a limit's confirm billed cost: never above the budget nor the N sealed for it
          const t = p.pending.task, b1 = p.gpu.bx();
          const spent = autoCost(t.auto, b1.rd.app, b1.n.app, b1.a.app, b0.n.app, b0.a.app);
          assert.ok(spent <= Math.min(o.sealedAuto ?? t.auto.credits, t.auto.credits), `the limit billed ${spent}\n${where()}`);
        }
        if (p.pending.task.extra) hit(p.gpu.codes.note_code === "edit_failed" ? `paid edit refused or failed (${p.gpu.codes.error_code})` : "paid edit lettered");
        hit(o.failRead !== undefined ? "run failed reading" : o.failAfter !== undefined ? "run failed lettering" : o.stopAfter !== undefined ? "run stopped" : "run to its end");
        if (p.gpu.codes.error_code === "quote_changed") hit("confirm refused by the GPU model");
        if (p.gpu.codes.error_code === "too_many_pages") hit("run refused: too many pages");
        p.last = p.pending.task;
        p.pending = null;
        if (chance(0.7)) await read(p);
      } else if (x < 0.40 && waiting.length) {
        const p = pick(waiting);   // never picked up: the GPU job gives the task up
        p.pending.dead = true;
        say("never picked up", p.n);
        hit("never picked up");
      } else if (x < 0.44 && all.some((p) => p.last && idle(p))) {
        const p = pick(all.filter((q) => q.last && idle(q)));   // a task delivered a second time
        say("delivered twice", p.n);
        hit("delivered twice");
        await p.gpu.run(p.last);
        await read(p);
      } else if (x < 0.62 && quiet.some((p) => p.started)) {
        // the person goes on: confirms the quote shown (right, stale, or forgets it), or continues
        const p = pick(quiet.filter((q) => q.started));
        const d = await read(p);
        const q = d.box.quote;
        const y = R();
        const fails = chance(0.05);
        if (q && y < 0.72) {
          const r = await task(p, "confirm", async () => w.call("POST", `/api/projects/${p.ch.id}/resume`, { body: await confirmBody(p, { n: q.n, a: q.a, credits: q.credits }) }),
            { sendFails: fails, expect: ["not_enough_credits", "credits_held", "continue_needs_credits", "jobs_at_once"] });
          if (r.status === 200) assert.equal(r.data.held, q.credits, where());
        } else if (q && y < 0.88) {
          const bad = pick([{ n: q.n + 1, a: q.a, credits: q.credits }, { n: q.n, a: q.a + 1, credits: q.credits }, { n: q.n, a: q.a, credits: q.credits + 1 },
            { n: q.n, a: q.a, credits: Math.max(0, q.credits - 1) === q.credits ? q.credits + 2 : q.credits - 1 }]);
          await task(p, "stale confirm", async () => w.call("POST", `/api/projects/${p.ch.id}/resume`, { body: await confirmBody(p, bad) }), { expect: ["quote_changed"] });
        } else if (q) await task(p, "continue at a quote", () => sendTask(w, p.ch, "continue"), { expect: ["quote_needed"] });
        else if (y < 0.15) await task(p, "confirm without a quote", async () => w.call("POST", `/api/projects/${p.ch.id}/resume`, { body: await confirmBody(p, { n: 3, a: 0, credits: 3 }) }), { expect: ["no_quote"] });
        else {
          if (chance(0.12)) await stale(p, "continue");
          // (no page count known: the hold hangs on the account's credits, and another project's may have come back since
          // the view: refused and asked again, never held at the new number)
          const open = d.box.next && d.box.next.up_to !== null ? ["hold_changed"] : [];
          const r = p.gone ? { status: 404, data: {} } : await task(p, "continue", () => sendTask(w, p.ch, "continue"), { sendFails: fails,
            expect: ["nothing_to_continue", "not_enough_credits", "credits_held", "continue_needs_credits", "jobs_at_once", ...open] });
          // what ▶ Continue showed is what it holds (F2; an unknown count's up_to hangs on the credits the account has then)
          if (r.status === 200 && d.box.next && d.box.next.up_to === null) {
            hit("continue holds what it showed");
            assert.equal(r.data.held, d.box.next.credits, `the continue's hold is not what it showed\n${where()}`);
          }
        }
      } else if (x < 0.66 && quiet.some((p) => !p.started)) {
        const p = pick(quiet.filter((q) => !q.started));   // a project made earlier is started
        await start(p, chance(0.06));
      } else if (x < 0.73 && quiet.some((p) => p.started)) {
        // a box added with ➕ or a kept line set to be lettered (the GPU job's gate): free within the page's room (its
        // confirmed boxes and the added ones that have a free place: BoxGpu.free), else paid - priced by the page from the
        // view's `extra` and its own numbers of the page (detail.enc); now and then with a wrong count or price, or none
        const done = quiet.filter((q) => q.started && q.gpu.state === "done");
        const p = done.length && chance(0.85) ? pick(done) : pick(quiet.filter((q) => q.started));
        const d = await read(p);
        const k = int(0, p.gpu.pages.length - 1);
        const pg = p.gpu.pages[k];
        const add = !(pg.kept > 0 && chance(0.6));
        const over = p.gpu.over(pg, add);   // what the page counts
        let extra;
        const y = R();
        if (d.box && d.box.extra && over > 0 && y < 0.8) {
          const n = chance(0.85) ? over : over + 1;
          const right = Math.max(0, Math.ceil((d.box.extra.base + d.box.extra.per * n) / 100) - d.box.credits);
          extra = { n, credits: chance(0.9) ? right : right + 1 };
        } else if (y < 0.9) extra = { n: int(1, 2), credits: int(0, 3) };   // a price the page did not compute
        const sealedExtra = extra && chance(0.05) ? extra.n + 1 : undefined;
        const fields = add ? { page: `${k + 1}`.padStart(3, "0"), addbox: { box: [20, 30, 140, 90], tr: "made-up" } }
          : { page: `${k + 1}`.padStart(3, "0"), units: [{ id: 50 + k, keep: false, tr: "made-up" }] };
        const env = await sealFor(w, p.ch, "edit", extra ? { ...fields, extra_ok: { n: sealedExtra ?? extra.n } } : fields);
        const name = `${extra ? "paid edit" : "added box"} (${add ? "add" : "unkeep"} page ${k}, needs ${over}, sent ${JSON.stringify(extra)})`;
        const r = await task(p, name, () => w.call("POST", `/api/projects/${p.ch.id}/edit`, { body: { envelope: env, ...(extra ? { extra } : {}) } }),
          { run: { [add ? "add" : "unkeep"]: k, sealedExtra }, expect: ["quote_changed", "quote_needed", "not_finished", "not_enough_credits",
            "credits_held", "continue_needs_credits", "jobs_at_once"] });
        if (r.status === 200 && extra) assert.equal(r.data.held, Math.max(0, Math.ceil((d.box.extra.base + d.box.extra.per * extra.n) / 100) - d.box.credits),
          `a paid edit holds what the view prices\n${where()}`);
      } else if (x < 0.76 && quiet.some((p) => p.started)) {
        // an edit or a redo (free): pages hidden or shown, boxes added or removed; the change is made when the task runs
        const p = pick(quiet.filter((q) => q.started));
        const k = int(0, p.gpu.pages.length - 1);
        const what = pick(["hide", "show", "add", "remove", "sign", "nothing", "takeaway"]);
        const edit = (pages) => {
          const pg = pages[k];
          if (what === "hide") pg.hidden = true;
          if (what === "show") pg.hidden = false;
          if (what === "add" && pg.read) pg.t += 2;
          if (what === "remove" && pg.read) pg.t = Math.max(0, pg.t - 2);
          if (what === "sign" && pg.read) pg.s += 1;
          if (what === "takeaway" && pg.read) p.gpu.removeAdded(pg, chance(0.7));   // ➖ an added box (its place stays used)
        };
        await task(p, `${pick(["edit", "redo"])} (${what} page ${k})`, () => sendTask(w, p.ch, chance(0.5) ? "edit" : "redo", { page: "001" }), { run: { edit } });
      } else if (x < 0.80 && all.length) {
        const p = pick(all);   // two calls at the same moment for one project
        const d = await read(p);
        const q = d.box && d.box.quote;
        const before = w.modal.tasks.length;
        const calls = q
          ? [await confirmBody(p, { n: q.n, a: q.a, credits: q.credits }), (w.advance(1), await confirmBody(p, { n: q.n, a: q.a, credits: q.credits }))]
            .map((body) => w.call("POST", `/api/projects/${p.ch.id}/resume`, { body }))
          : [sendTask(w, p.ch, "continue"), sendTask(w, p.ch, "continue")];
        const rs = await Promise.all(calls);
        const ok = rs.filter((r) => r.status === 200);
        // credits are held once: two tasks are sent only when neither holds anything (free tasks, as two edits may)
        assert.ok(ok.length <= 1 || ok.every((r) => r.data.held === 0), `two holding tasks at once\n${where()}`);
        assert.equal(w.modal.tasks.length - before, ok.length, where());
        for (const r of rs) if (r.status !== 200) assert.ok(r.status < 500 && REFUSED.has(r.data.code), `${JSON.stringify(r.data)}\n${where()}`);
        if (ok.length) {
          if (ok.length === 2) await p.gpu.run(w.modal.tasks.at(-2));   // the GPU job runs the first; the second waits
          p.pending = { task: w.modal.tasks.at(-1), at: w.now, o: null, dead: false };
          p.started = true;
          assert.equal(heldOf(p), ok.reduce((t, r) => t + r.data.held, 0), where());
          if (heldOf(p) > 0) p.cap = usedOf(p) + heldOf(p);
        }
        for (const r of rs) if (r.status !== 200) hit(`refused ${r.data.code}`);
        say("twice at once", p.n, "->", rs.map((r) => (r.status === 200 ? "sent" : r.data.code)).join(" / "));
        hit(`twice at once: ${ok.length} sent${q ? " (confirms)" : ""}`);
      } else if (x < 0.84 && quiet.length && chance(0.5)) {
        const p = pick(quiet);   // the project is deleted: settled first, from its counts
        const r = await w.call("POST", `/api/projects/${p.ch.id}/delete`, { body: {} });
        assert.equal(r.status, 200, `${JSON.stringify(r.data)}\n${where()}`);
        p.gone = true;
        say("deleted", p.n);
        hit("deleted");
        settledFor(p, "deleted");
      } else if (x < 0.90 && chance(0.4)) {
        const n = pick([10, 30, 100, 300]);   // credits bought
        w.supa.tables.credits_ledger.push({ id: 900000 + seed * 1000 + (++buys), user_id: USER, delta: n, reason: "purchase:polar", ref: `polar:ord_${seed}_${buys}`,
          lot: `polar:ord_${seed}_${buys}`, job_id: null, created_at: new Date(w.now).toISOString() });
        say("bought", n);
        hit("bought");
      } else if (x < 0.93) {
        if (chance(CUT)) await cutRead("/api/projects");
        await w.call("GET", "/api/projects");
        await w.call("GET", "/api/account");
        say("list");
      } else {
        const s = pick([30, 600, 2400, 3 * 3600, 20 * 3600, 2 * DAY, 4 * DAY, 16 * DAY]);
        say("time", s);
        await pass(s);
      }
      if (DEBUG) trail.push(...numbers());
      invariants();
    }
    // the end: every task under way is run or given up, every project is read
    for (const p of alive()) {
      if (p.pending && !p.pending.dead && (w.now - p.pending.at) / 1000 < GIVE_UP) {
        await p.gpu.run(p.pending.task, p.pending.o || {});
        p.pending = null;
      }
    }
    await pass(GRACE + 5);
    await w.call("GET", "/api/projects");
    reap();
    for (const p of alive()) {
      assert.ok(idle(p), where());
      await read(p);
    }
    // a project whose start was cut short: nothing is held for it any more, nothing was charged
    for (const p of projects.filter((q) => q.lost)) {
      const j = jobOf(p);
      if (j) assert.deepEqual([j.status, j.free_held + j.paid_held, j.free_used + j.paid_used], ["settled", 0, 0], `a start cut short\n${where()}`);
    }
    invariants();
    // the history says the same as the ledger, project by project
    const h = (await w.call("GET", "/api/account/history")).data;
    for (const p of projects) {
      const j = jobOf(p);
      const line = h.projects.find((l) => l.project === p.ch.id);
      if (!j) continue;
      assert.ok(line, `in the history\n${where()}`);
      assert.deepEqual([line.unit, line.credits, line.free_credits, line.quote], ["credit", j.paid_used + j.paid_held, j.free_used + j.free_held, j.quote], where());
      if (j.status === "settled") assert.deepEqual([line.final, line.final <= line.quote], [j.free_used + j.paid_used, true], where());
    }
    // a new account key: whatever is still held is settled from each project's counts
    if (chance(0.5) && alive().every((p) => idle(p))) {
      await withCode(w);
      const r = await w.call("POST", "/api/key/reset", { body: { id: (await WT.makeAccountKey()).id } });
      assert.equal(r.status, 200, `${JSON.stringify(r.data)}\n${where()}`);
      for (const p of alive()) settledFor(p, "the key reset");
      hit("key reset");
      invariants();
    }
  } finally {
    console.error = saved;
  }
  hit("projects", projects.length);
  hit("moved into a new month", w.supa.tables.jobs.filter((j) => j.free_since).length);
  hit("tasks", w.modal.tasks.length);
  hit("readings given back", w.supa.tables.credits_ledger.filter((l) => String(l.ref || "").startsWith("back:")).length);
  hit("settles", w.supa.tables.credits_ledger.filter((l) => String(l.ref || "").startsWith("release:") || String(l.ref || "").startsWith("settle:")).length);
  return stats;
}

// what a run of the usual size must have done at least once (a green run of nothing proves nothing)
const MUST = ["sent start", "sent confirm", "sent continue", "sent edit", "sent redo", "refused quote_changed", "refused quote_needed", "refused no_quote",
  "refused nothing_to_continue", "refused not_finished", "refused busy", "send failed", "run to its end", "run failed reading", "run failed lettering",
  "run stopped", "never picked up", "delivered twice", "deleted", "expired", "daily job", "read at rest", "quote shown", "read with failed pages",
  "readings given back", "new archive", "new pictures", "key reset", "twice at once: 1 sent (confirms)",
  "refused not_enough_credits", "refused too_many_pages", "cut short: start", "cut short: start, task sent", "cut short: continue",
  "cut short: a read", "cut short: the daily job", "cut short with credits held", "continue holds what it showed",
  "start with a budget", "confirmed by the limit", "sent paid edit", "sent added box", "refused hold_changed", "credits taken after a yes",
  "moved into a new month"];
// and what a long run (BOX_RANDOM_SEEDS x BOX_RANDOM_STEPS of 20 000 steps or more) must have done as well
const MUST_LONG = ["run refused: too many pages", "cut short: confirm", "cut short: confirm, task sent", "cut short: continue, task sent",
  "cut short: edit", "cut short: edit, task sent", "cut short: redo", "cut short: redo, task sent", "paid edit lettered",
  "paid edit refused or failed (quote_changed)", "paid edit refused or failed (quote_needed)", "paid edit refused or failed (internal)"];

test(`random use: ${SEEDS} accounts x ${STEPS} steps; the records add up after every step, no alarm, never above a quote`, async (t) => {
  const total = {};
  for (let seed = FROM; seed < FROM + SEEDS; seed++) {
    const r = await runSeed(seed, STEPS);
    for (const [k, v] of Object.entries(r)) total[k] = (total[k] || 0) + v;
  }
  t.diagnostic(JSON.stringify(Object.fromEntries(Object.entries(total).sort())));
  assert.ok(total.projects >= SEEDS && total.tasks >= SEEDS, `the run did something: ${total.projects} projects, ${total.tasks} tasks`);
  if (SEEDS >= 24 && STEPS >= 50 && CUT >= 0.06) assert.deepEqual(MUST.filter((k) => !total[k]), [], "each of these happened at least once");
  if (SEEDS * STEPS >= 20000 && CUT >= 0.06) assert.deepEqual(MUST_LONG.filter((k) => !total[k]), [], "each of these happened at least once (a long run)");
});
