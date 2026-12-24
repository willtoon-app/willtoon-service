// SPDX-License-Identifier: AGPL-3.0-only
// No charge without an agreed price (src/projects.js yesOf; src/ledger.js _holdRpc; schema.sql hold_credits,
// credits_ledger_agreed, billing_check c10): a hold names the price question it answers and holds no more than the
// person said yes to there; a step of the free group (↶ ↷, hide / show / delete a page, the style note, an edit or a redo
// sent without a price) can hold nothing, whatever the Worker or the GPU job counts. Each lock is tried alone, with the
// ones before it taken away. And a free step never runs beside credits an earlier task left held: its counts would be
// settled from them. The GPU job is the model of testlib/box_gpu.mjs. Made-up projects only.
import "../testlib/webcrypto.mjs";
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { makeWorld, newProject, sendTask, sealFor, pics, USER, SUPA } from "../testlib/world.mjs";
import { ledgerRowOk } from "../testlib/fakes.mjs";
import { BoxGpu } from "../testlib/box_gpu.mjs";
import { Ledger, ASKED, agreedTo, monthStartIso } from "../src/ledger.js";
import { yesOf } from "../src/projects.js";
import { dailyJob } from "../src/index.js";
import { limitsFrom } from "../src/limits.js";

const V2 = { BOX_BILLING: "1", PRICE_LIST: "2", FREE_CREDITS_PER_MONTH: "3000", LIGHT_RUN: "1" };
const PAGES = [{ t: 2, s: 0 }, { t: 2, s: 0 }];
const UNDO = { page: "001", history: "undo" };
const REDO = { page: "001", history: "redo" };
const ADD = { page: "001", addbox: { box: [20, 30, 140, 90], tr: "made-up" } };
const job = (w, id) => w.supa.tables.jobs.find((j) => j.id === id);
const rowOf = (w, id) => w.r2.json(`u/${USER}/jobs.json`).find((r) => r.id === id);
const held = (w, id) => (job(w, id) ? job(w, id).free_held + job(w, id).paid_held : 0);
const used = (w, id) => (job(w, id) ? job(w, id).free_used + job(w, id).paid_used : 0);
const detail = async (w, ch) => (await w.call("GET", `/api/projects/${ch.id}`)).data;
const counted = (w) => [(w.r2.json(`u/${USER}/tasks.json`) || { n: 0 }).n, (w.r2.json(`u/${USER}/moves.json`) || { n: 0 }).n];
const holdRows = (w, id) => w.supa.tables.credits_ledger.filter((l) => l.reason === "hold" && l.job_id === id)
  .map((l) => [l.asked, l.agreed, 0 - l.delta - (l.free || 0)]);
const check = (w) => w.supa._billingCheck({ p_free_per_month: 3000, p_since: monthStartIso(w.now), p_keep_days: 14, p_read: 3, p_box: 2 });
const ledgerOf = (w) => new Ledger(w.env, (u, i) => w.supa.handle(u, i));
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

/** A task with these sealed fields and these clear keys beside its envelope. */
async function post(w, ch, action, fields, clear = {}) {
  const envelope = await sealFor(w, ch, action, fields);
  return w.call("POST", `/api/projects/${ch.id}/${action === "continue" ? "resume" : action}`, { body: { envelope, ...clear } });
}
const confirm = (w, ch, q) => post(w, ch, "continue", { quote_ok: { n: q.n, a: q.a } }, { quote: { n: q.n, a: q.a, credits: q.credits } });
/** A project started and read: it waits at its quote. */
async function atQuote(w, o = {}) {
  const ch = await newProject(w, { files: pics(PAGES.length), options: { src: "ja", dst: "ko", ...o } });
  assert.ok(ch.id, JSON.stringify(ch.create && ch.create.data));
  assert.equal((await sendTask(w, ch, "start", { title: "made-up" })).status, 200);
  const gpu = new BoxGpu(w, ch, PAGES, { hy4: o.translator === "hy4" });
  await gpu.run();
  return { ch, gpu, q: (await detail(w, ch)).box.quote };
}
/** A project lettered to the end. */
async function lettered(w) {
  const p = await atQuote(w);
  assert.equal((await confirm(w, p.ch, p.q)).status, 200);
  await p.gpu.run();
  assert.equal((await detail(w, p.ch)).state, "done");
  return p;
}
/** Every way to send a step of the free group: [what, action, sealed fields, clear keys]. */
const FREE = [
  ["↶", "edit", UNDO, { move: 1 }], ["↷", "edit", REDO, { move: 1 }], ["↶ without its mark", "edit", UNDO, {}],
  ["↷ without its mark", "edit", REDO, {}], ["↶ of one step", "edit", { ...UNDO, step: "s0002" }, { move: 1 }],
  ["hide a page", "edit", { page: "001", hidden: true }, { light: 1 }], ["show it", "edit", { page: "001", hidden: false }, { light: 1 }],
  ["delete a page", "edit", { page: "002", hidden: true, gone: true }, { light: 1 }], ["the style note", "edit", { style: "made-up" }, { light: 1 }],
  ["an edit without a price", "edit", { page: "001", lines: { 1: { text: "made-up" } } }, {}],
  ["a redo without a price", "redo", { page: "001", what: "translate" }, {}],
];

// ---------------------------------------------------------------- 1. the price a person said yes to
test("yesOf: the price question and its number come from the request alone; every step of the free group has none", () => {
  const next = { credits: 86, up_to: null }, quote = { n: 4, a: 0, credits: 8 }, extra = { n: 1, credits: 2 }, fix = { p: 1, b: 2, credits: 47 };
  for (const [action, o, want] of [
    ["start", { next }, ["start", 86]], ["start", { next, auto: 30 }, ["start", 116]], ["start", {}, null], ["start", { auto: 30 }, null],
    ["continue", { quote }, ["quote", 8]], ["continue", { next }, ["continue", 86]], ["continue", { next, change: true }, ["switch", 86]],
    ["continue", { next, auto: 30 }, ["start", 116]], ["continue", { next, auto: 30, change: true }, ["switch", 86]], ["continue", { quote, auto: 30 }, ["quote", 8]],
    ["continue", {}, null], ["continue", { change: true }, null],
    ["edit", { extra }, ["extra", 2]], ["edit", { fix }, ["fix", 47]], ["edit", { extra, fix }, ["extra_fix", 49]], ["redo", { fix }, ["fix", 47]],
    ["edit", {}, null], ["redo", {}, null],
    // a marked free step: none, whatever stands beside it
    ["edit", { free: true }, null], ["edit", { free: true, extra, fix }, null], ["continue", { free: true, quote }, null], ["start", { free: true, next }, null],
    // a step with a number that belongs to another one: none
    ["edit", { next, quote }, null], ["redo", { next }, null], ["start", { quote, fix, extra }, null], ["continue", { fix, extra }, null],
  ]) {
    const y = yesOf(action, o);
    assert.deepEqual(y && [y.asked, y.agreed], want, `${action} ${JSON.stringify(o)}`);
    if (y) assert.ok(ASKED.includes(y.asked) && y.asked !== "pages");
  }
});

test("agreedTo: from 1 up to the number agreed to, for a question of the list; the same list stands twice in schema.sql", () => {
  for (const asked of ASKED) {
    assert.deepEqual([0, 1, 9, 10, 11].map((n) => agreedTo({ asked, agreed: 10 }, n)), [false, true, true, true, false], asked);
    assert.equal(agreedTo({ asked, agreed: 0 }, 1), false);
  }
  for (const yes of [null, undefined, {}, { asked: "quote" }, { agreed: 5 }, { asked: "undo", agreed: 5 }, { asked: "redo", agreed: 5 }, { asked: "", agreed: 5 },
    { asked: "quote", agreed: "5" }, { asked: "quote", agreed: 5.5 }, { asked: "quote", agreed: NaN }, { asked: "quote", agreed: Infinity }, { asked: "quote", agreed: null }])
    assert.equal(agreedTo(yes, 1), false, JSON.stringify(yes));
  for (const n of [1.5, NaN, "1", null, undefined, -1]) assert.equal(agreedTo({ asked: "quote", agreed: 5 }, n), false, String(n));
  const sql = readFileSync(new URL("../schema.sql", import.meta.url), "utf8");
  const words = (list) => [...list.matchAll(/'([a-z_]+)'/g)].map((m) => m[1]);
  assert.deepEqual(words(sql.match(/and asked in \(([^)]*)\)/)[1]), ASKED, "the table's check");
  assert.deepEqual([...words(sql.match(/p_asked not in \(([^)]*)\)/)[1]), "pages"], ASKED, "hold_credits (hold_pages writes 'pages' itself)");
});

// ---------------------------------------------------------------- 2. the Worker's lock
test("the ledger refuses a hold without an agreed price, or above it, before any call goes out: 500 hold_failed, one alarm line", async () => {
  const w = await makeWorld({ env: V2 });
  const led = ledgerOf(w);
  const L = limitsFrom(w.env);
  let calls = 0;
  w.supa.beforeRpc = () => { calls++; };
  for (const yes of [undefined, null, { asked: "undo", agreed: 99 }, { asked: "quote", agreed: 9 }, { asked: "fix", agreed: 0 }, { asked: "quote" }]) {
    const { logs } = await quiet(() => assert.rejects(led.holdCredits(USER, "job_a", 10, w.now, L, "a", yes),
      (e) => e.status === 500 && e.code === "hold_failed" && e.refused === true));
    assert.equal(logs.length, 1, logs.join("\n"));
    assert.match(logs[0], /^alarm: hold without an agreed price refused \S+ job_a 10 (none|quote|fix) \d+$/);
  }
  assert.deepEqual([calls, w.supa.tables.jobs.length, w.supa.tables.credits_ledger.length], [0, 0, 0]);
  const ok = await led.holdCredits(USER, "job_a", 10, w.now, L, "a", { asked: "quote", agreed: 10 });
  assert.deepEqual([ok.free, ok.paid, calls], [10, 0, 1]);
});

test("every paid step's hold names its price question and stays within the price shown: start, quote, ▶ Continue, the switch, a paid edit, a fix, both at once", async () => {
  const w = await makeWorld({ env: V2 });
  const { ch, gpu, q } = await atQuote(w);
  assert.deepEqual(holdRows(w, ch.id), [["start", 86, 86]]);
  assert.equal((await confirm(w, ch, q)).status, 200);
  await gpu.run(undefined, { failAfter: 1 });
  let d = await detail(w, ch);
  assert.equal(d.state, "failed");
  const next = d.box.next;
  assert.equal((await sendTask(w, ch, "continue", {}, { next })).status, 200);
  await gpu.run();
  assert.equal((await detail(w, ch)).state, "done");
  for (let k = 0; k < 3; k++) {   // the page's three free boxes: nothing held
    assert.equal((await post(w, ch, "edit", ADD)).status, 200);
    await gpu.run(undefined, { add: 0 });
  }
  d = await detail(w, ch);
  const per = Math.ceil((d.box.extra.base + d.box.extra.per) / 100) - d.box.credits;
  const fix = { p: 1, b: 2, credits: 40 + 3 + 4 };
  const c0 = used(w, ch.id);
  assert.equal((await post(w, ch, "edit", { ...ADD, extra_ok: { n: 1 } }, { extra: { n: 1, credits: per } })).status, 200);
  await gpu.run(undefined, { add: 0 });
  assert.equal((await detail(w, ch)).state, "done");
  assert.equal((await post(w, ch, "edit", { page: "001", lines: {}, fix_ok: { p: 1, b: 2 } }, { fix })).status, 200);
  await gpu.run(undefined, { fix: { p: 1, b: 2 } });
  assert.equal((await detail(w, ch)).state, "done");
  assert.equal((await post(w, ch, "edit", { ...ADD, extra_ok: { n: 1 }, fix_ok: { p: 1, b: 2 } }, { extra: { n: 1, credits: per }, fix })).status, 200);
  await gpu.run(undefined, { add: 0, fix: { p: 1, b: 2 } });
  assert.equal((await detail(w, ch)).state, "done");
  const rows = holdRows(w, ch.id);
  assert.deepEqual(rows.map((r) => r[0]), ["start", "quote", "continue", "extra", "fix", "extra_fix"]);
  assert.deepEqual(rows.map((r) => r[1]), [86, q.credits, next.credits, per, 47, per + 47], "the numbers shown");
  assert.ok(rows.every(([, agreed, n]) => n <= agreed), JSON.stringify(rows));
  assert.equal(used(w, ch.id), c0 + 2 * per + 2 * 47);
  assert.deepEqual([check(w).ok, check(w).c10], [true, 0]);
  // the switch to Gemma 4
  const h = await makeWorld({ env: { ...V2, HY4_TRANSLATOR: "1", PRICE_HY4_PCT: "50" } });
  const p = await newProject(h, { files: pics(2), options: { src: "ja", dst: "ko", translator: "hy4" } });
  assert.equal((await sendTask(h, p, "start", {})).status, 200);
  await new BoxGpu(h, p, PAGES, { hy4: true }).run(undefined, { failRead: 1 });
  const sw = (await detail(h, p)).box.next_switch;
  assert.equal((await post(h, p, "continue", {}, { translator: "gemma", next: sw })).status, 200);
  const [asked, agreed, n] = holdRows(h, p.id).at(-1);
  assert.deepEqual([asked, agreed, n <= agreed], ["switch", sw.credits, true]);
});

test("the limit a person sent with the start is part of its yes; the reading alone when the limit no longer fits", async () => {
  for (const [free, race, want] of [["120", false, ["start", 116, 116]], ["120", true, ["start", 86, 86]],
    ["100", false, ["start", 116, 100]]]) {   // (100: the limit held only as far as the account goes; the row keeps what was agreed to)
    const w = await makeWorld({ env: { ...V2, FREE_CREDITS_PER_MONTH: free } });
    assert.equal((await w.call("PUT", "/api/settings", { body: { form: { quote_limit: 30 } } })).status, 200);
    const ch = await newProject(w, { files: pics(2), options: { src: "ja", dst: "ko" } });
    const other = await newProject(w, { files: pics(1) });
    const { next } = (await detail(w, ch)).box;
    let once = race;
    w.supa.beforeRpc = (t) => {   // another project's hold lands first: 120 - 10 has room for the 86 alone
      if (!once || !/hold_credits|free_first_hold/.test(t)) return;
      once = false;
      w.supa.holdNamed({ p_user: USER, p_job: other.id, p_credits: 10, p_free_per_month: 120, p_since: monthStartIso(w.now), p_engine: "a" });
    };
    const r = await post(w, ch, "start", { title: "made-up", quote_auto: 30 }, { next, quote_auto: 30 });
    assert.equal(r.status, 200, JSON.stringify(r.data));
    assert.deepEqual(holdRows(w, ch.id), [want]);
  }
});

test("a wrong sum in the Worker never becomes a hold: refused, nothing held, sent or counted, the project rests as it was and the right price still works", async () => {
  const real = Ledger.prototype.holdCredits;
  const w = await makeWorld({ env: V2 });
  const { ch, gpu, q } = await atQuote(w);
  const wrong = async (send, id) => {
    const before = [JSON.stringify(w.supa.tables), w.modal.tasks.length, counted(w), id && rowOf(w, id).state, id && !!rowOf(w, id).held];
    Ledger.prototype.holdCredits = function (user, j, credits, ...rest) { return real.call(this, user, j, credits + 1, ...rest); };
    try {
      const { out, logs } = await quiet(send);
      assert.deepEqual([out.status, out.data.code], [500, "hold_failed"], JSON.stringify(out.data));
      assert.ok(logs.some((l) => l.startsWith("alarm: hold without an agreed price refused")), logs.join("\n"));
    } finally {
      Ledger.prototype.holdCredits = real;
    }
    assert.deepEqual([JSON.stringify(w.supa.tables), w.modal.tasks.length, counted(w), id && rowOf(w, id).state, id && !!rowOf(w, id).held], before);
  };
  await wrong(() => confirm(w, ch, q), ch.id);
  assert.equal((await confirm(w, ch, q)).status, 200);
  await gpu.run();
  assert.equal((await detail(w, ch)).state, "done");
  const fix = { p: 1, b: 2, credits: 47 };
  await wrong(() => post(w, ch, "edit", { page: "001", lines: {}, fix_ok: { p: 1, b: 2 } }, { fix }), ch.id);
  await wrong(() => post(w, ch, "redo", { page: "001", what: "letter", fix_ok: { p: 1, b: 2 } }, { fix }), ch.id);
  assert.equal((await post(w, ch, "edit", { page: "001", lines: {}, fix_ok: { p: 1, b: 2 } }, { fix })).status, 200);
  await gpu.run(undefined, { fix: { p: 1, b: 2 } });
  assert.equal((await detail(w, ch)).state, "done");
  const other = await newProject(w, { files: pics(2), options: { src: "ja", dst: "ko" } });
  await wrong(() => sendTask(w, other, "start", { title: "made-up" }), other.id);
  assert.equal((await sendTask(w, other, "start", { title: "made-up" })).status, 200);
  assert.equal(check(w).ok, true, JSON.stringify(check(w)));
});

test("no step of the free group ever asks the ledger for a hold, and none changes the credits, whatever the GPU job reports", async () => {
  const w = await makeWorld({ env: V2 });
  const { ch, gpu } = await lettered(w);
  const money = () => JSON.stringify([w.supa.tables.credits_ledger, used(w, ch.id), held(w, ch.id), w.supa.balance(USER)]);
  const m0 = money();
  const asked = [];
  w.supa.beforeRpc = (t) => { if (/hold_credits|hold_pages|free_first_hold/.test(t)) asked.push(t); };
  for (const [what, action, fields, clear] of FREE) {
    const r = await post(w, ch, action, fields, clear);
    assert.equal(r.status, 200, `${what}: ${JSON.stringify(r.data)}`);
    const t = w.modal.tasks.at(-1);
    assert.deepEqual(["fix" in t, "extra" in t, "quote" in t, held(w, ch.id)], [false, false, false, 0], what);
    if (what === "↶") gpu.addFix(1, 1, 2);   // (a GPU job that counts a fix nobody agreed to)
    await gpu.run(t);
    const { out } = await quiet(() => detail(w, ch));
    assert.equal(out.state, "done", what);
    assert.equal(money(), m0, `${what}: the credits changed`);
  }
  assert.deepEqual(asked, []);
});

// ---------------------------------------------------------------- 3. the database's locks
test("the database refuses a hold that names no price question or is above it, and a row that takes credits without one, whoever writes it", async () => {
  const w = await makeWorld({ env: V2 });
  const a = { p_user: USER, p_job: "job_a", p_credits: 10, p_free_per_month: 100, p_since: "2026-11-01T00:00:00.000Z", p_engine: "a" };
  for (const more of [{}, { p_asked: "quote" }, { p_agreed: 10 }, { p_asked: "undo", p_agreed: 10 }, { p_asked: "pages", p_agreed: 10 }, { p_asked: "quote", p_agreed: 9 }])
    assert.deepEqual(w.supa._holdCredits({ ...a, ...more }), { ok: false, reason: "unnamed" }, JSON.stringify(more));
  assert.deepEqual([w.supa.tables.jobs.length, w.supa.tables.credits_ledger.length], [0, 0]);
  // the Worker's own lock taken away: the database's answer is an alarm and a clear "no"
  const led = ledgerOf(w);
  led._named = function (fn, args) { return this._rpc(fn, args); };
  const { logs } = await quiet(() => assert.rejects(led.holdCredits(USER, "job_a", 10, w.now, limitsFrom(w.env), "a", { asked: "quote", agreed: 10 }),
    (e) => e.code === "hold_failed" && e.refused === true));
  assert.ok(logs.some((l) => l.startsWith("alarm: hold without an agreed price refused by the database")), logs.join("\n"));
  // the table's own check
  const write = (r) => w.supa.handle(`${SUPA}/rest/v1/credits_ledger`, { method: "POST", headers: {}, body: JSON.stringify({ user_id: USER, ...r }) });
  let k = 0;
  for (const [r, ok] of [
    [{ delta: -5, reason: "hold" }, false], [{ delta: -5, reason: "hold", asked: "quote" }, false], [{ delta: -5, reason: "hold", asked: "quote", agreed: 4 }, false],
    [{ delta: -3, free: -3, reason: "hold", asked: "quote", agreed: 5 }, false], [{ delta: -5, reason: "hold", asked: "undo", agreed: 5 }, false],
    [{ delta: -5, reason: "extra" }, false], [{ delta: -5, reason: "extra", lot: "x:1" }, false], [{ delta: -5, reason: "grant" }, false],
    [{ delta: 0, free: -5, reason: "release" }, false], [{ delta: -5, reason: "hold", asked: "quote", agreed: 5 }, true],
    [{ delta: -5, reason: "lapse:polar", lot: "x:1" }, true], [{ delta: 5, reason: "grant" }, true], [{ delta: 5, free: 1, reason: "release" }, true],
  ]) {
    assert.equal(ledgerRowOk(r), ok, JSON.stringify(r));
    const res = await write({ ...r, ref: `test:${++k}` });
    assert.equal(res.status, ok ? 201 : 400, JSON.stringify(r));
    if (!ok) assert.equal((await res.json()).code, "23514");
  }
});

test("the way back (rollback/20261222_agreed_price_back.sql) is schema.sql's own hold_credits (with the columns it reads) and table check with the one word 'none' more, for a call that names nothing", () => {
  const file = (f) => readFileSync(new URL(`../${f}`, import.meta.url), "utf8");
  const sql = file("schema.sql"), back = file("rollback/20261222_agreed_price_back.sql");
  const check = sql.match(/alter table public\.credits_ledger drop constraint if exists credits_ledger_agreed;\n[\s\S]*?not valid;\n/)[0];
  const hold = sql.match(/create or replace function public\.hold_credits\([\s\S]*?\n\$\$;\n/)[0];
  const none = "  if p_asked is null and p_agreed is null then   -- (the older Worker's call: no price question, no number)\n"
    + "    p_asked := 'none';\n    p_agreed := p_credits;\n  end if;\n";
  const cols = sql.match(/alter table public\.jobs add column if not exists free_(since|prev)[^\n]*\n/g).join("");   // (hold_credits reads them)
  assert.equal(back.slice(back.indexOf("begin;\n")), "begin;\n\n" + check.replace("'pages')", "'pages', 'none')") + "\n"
    + cols + "\n" + hold.replace("  if p_asked is null or", `${none}  if p_asked is null or`).replace("'extra_fix') then", "'extra_fix', 'none') then")
    + "\ncommit;\nnotify pgrst, 'reload schema';\n");
  assert.ok(!ASKED.includes("none"), "the Worker itself never says it");
});

test("a database whose schema.sql run is older: the holds go as before, with an alarm line; none is refused, none names its question", async () => {
  const w = await makeWorld({ env: V2 });
  w.supa.noAgreed = true;
  const { out, logs } = await quiet(() => lettered(w));
  assert.equal(used(w, out.ch.id), 2 * 3 + 80 + 4 * 2);
  assert.ok(logs.includes("alarm: holds do not keep their price question: run schema.sql"), logs.join("\n"));
  assert.ok(holdRows(w, out.ch.id).every((r) => r[0] === undefined));
  assert.equal(check(w).c10, 0, "rows from before the first named one are not the check's");
  w.supa.noAgreed = false;   // schema.sql run: from the next hold on
  const { ch } = await lettered(w);
  assert.deepEqual(holdRows(w, ch.id).map((r) => r[0]), ["start", "quote"]);
  assert.deepEqual([check(w).ok, check(w).c10], [true, 0]);
});

test("only a database without the price question gets the call without it: after any other error the hold is not asked again", async () => {
  const w = await makeWorld({ env: V2 });
  const { ch, q } = await atQuote(w);
  const before = [held(w, ch.id), used(w, ch.id)];
  let asks = 0;
  w.supa.failRpc = (t) => /^rpc\/(hold_credits|free_first_hold)$/.test(t) && ++asks > 0;
  const { out, logs } = await quiet(() => confirm(w, ch, q));
  assert.ok(out.status >= 500, String(out.status));
  assert.equal(asks, 1, "one call, the one that names its question");
  assert.ok(!logs.some((l) => l.includes("run schema.sql")), logs.join("\n"));
  assert.deepEqual([held(w, ch.id), used(w, ch.id)], before);
});

test("the daily check names a charge nobody agreed to (c10), were the table's check gone", async () => {
  const w = await makeWorld({ env: V2 });
  await lettered(w);
  w.advance(60);
  w.supa.tables.credits_ledger.push({ id: 9999, user_id: USER, delta: -1, reason: "extra", job_id: null, ref: "test:c10", created_at: new Date(w.now).toISOString() },
    { id: 10000, user_id: USER, delta: 5, reason: "grant", job_id: null, ref: "test:c10_g", created_at: new Date(w.now).toISOString() });
  const { out, logs } = await quiet(() => dailyJob(w.env, { fetch: w.fetch, now: () => w.now }));
  assert.deepEqual([out.billing.ok, out.billing.c10], [false, 1]);
  assert.match(logs.find((l) => l.startsWith("alarm: billing check")), / c10 1( |$)/);
});

// ---------------------------------------------------------------- 4. a free step beside credits left held
test("a free step is never sent beside credits an earlier task left held (known to the project's row or not): 409 busy, nothing charged; the next look settles them and the step works", async () => {
  for (const known of ["not known", "an older hold's number", "known"]) for (const [what, action, fields, clear] of FREE) {
    const why = `${what}, the hold ${known}`;
    const w = await makeWorld({ env: V2 });
    const { ch, gpu } = await lettered(w);
    const u0 = used(w, ch.id);
    // another call's hold of 47 that no task ran for (its answer was lost, its row write too)
    assert.equal(w.supa.holdNamed({ p_user: USER, p_job: ch.id, p_credits: 47, p_free_per_month: 3000, p_since: monthStartIso(w.now), p_asked: "fix" }).ok, true);
    if (known !== "not known") {
      const rows = w.r2.json(`u/${USER}/jobs.json`).map((r) => (r.id === ch.id ? { ...r, held: true, hold_n: known === "known" ? null : job(w, ch.id).holds - 1 } : r));
      await w.r2.put(`u/${USER}/jobs.json`, JSON.stringify(rows));
    }
    const n = w.modal.tasks.length, c = counted(w);
    const { out, logs } = await quiet(() => post(w, ch, action, fields, clear));
    if (known === "known") {   // settled first, as before: the step is sent, holding nothing
      assert.deepEqual([out.status, held(w, ch.id), used(w, ch.id)], [200, 0, u0], why);
    } else {
      assert.deepEqual([out.status, out.data.code], [409, "busy"], `${why}: ${JSON.stringify(out.data)}`);
      assert.ok(logs.some((l) => l.startsWith("alarm: a free task beside an open hold refused")), why);
      assert.deepEqual([w.modal.tasks.length, counted(w), rowOf(w, ch.id).held], [n, c, true], `${why}: nothing sent, nothing counted`);
      const d = await detail(w, ch);   // the next look at the project
      assert.deepEqual([d.state, held(w, ch.id), used(w, ch.id)], ["done", 0, u0], `${why}: the hold came back whole`);
      const again = await post(w, ch, action, fields, clear);
      assert.equal(again.status, 200, `${why}: ${JSON.stringify(again.data)}`);
    }
    gpu.addFix(1, 1, 2);   // a GPU job that counts what nobody agreed to: there is no hold it could be taken from
    await gpu.run();
    await quiet(() => detail(w, ch));
    assert.deepEqual([held(w, ch.id), used(w, ch.id)], [0, u0], `${why}: charged`);
  }
});

test("a paid step beside a hold its row does not know of is refused too (409 started_already), and heals the same way", async () => {
  const w = await makeWorld({ env: V2 });
  const { ch, gpu } = await lettered(w);
  const u0 = used(w, ch.id);
  assert.equal(w.supa.holdNamed({ p_user: USER, p_job: ch.id, p_credits: 47, p_free_per_month: 3000, p_since: monthStartIso(w.now) }).ok, true);
  const send = () => post(w, ch, "edit", { page: "001", lines: {}, fix_ok: { p: 1, b: 2 } }, { fix: { p: 1, b: 2, credits: 47 } });
  const r = await send();
  assert.deepEqual([r.status, r.data.code], [409, "started_already"]);
  w.advance(40 * 60);   // (the task's grace time)
  await quiet(() => detail(w, ch));
  assert.deepEqual([held(w, ch.id), used(w, ch.id)], [0, u0]);
  assert.equal((await send()).status, 200);
  await gpu.run(undefined, { fix: { p: 1, b: 2 } });
  await detail(w, ch);
  assert.deepEqual([held(w, ch.id), used(w, ch.id)], [0, u0 + 47]);
});
