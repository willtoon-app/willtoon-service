// SPDX-License-Identifier: AGPL-3.0-only
// DESIGN.md "Open before launch": holds that cannot overdraw, a strip's pieces charged, the first upload without a
// payment provider, the names and the reading-direction options, the abuse guards, the security read's fixes.
import "../testlib/webcrypto.mjs";
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { makeWorld, newProject, startedProject, sendTask, sealFor, statusWrites, pics, USER } from "../testlib/world.mjs";
import { FakeLimiter } from "../testlib/fakes.mjs";
import { Ledger } from "../src/ledger.js";
import { limitsFrom } from "../src/limits.js";
import SHIPPED_INFO from "../src/info_data.js";

const credit = (w, n, ref) => w.supa.tables.credits_ledger.push({ id: ++w.supa.seq, user_id: USER, delta: n, reason: "purchase:test", ref });
const ready = async (w, n, options = { src: "ko", dst: "en" }) => {
  const ch = await newProject(w, { files: pics(n), options });
  assert.ok(ch.id, JSON.stringify(ch.create.data));
  return ch;
};
const post = (w, ch, envelope) => w.call("POST", `/api/projects/${ch.id}/start`, { body: { envelope } });

// ---------------------------------------------------------------- 1. holding pages atomically
test("two projects started at the same moment cannot spend the same pages (no overdraft)", async () => {
  const w = await makeWorld({ env: { FREE_PAGES_PER_MONTH: "0", LIMIT_PAID_JOBS_AT_ONCE: "5" } });
  credit(w, 15, "t-race");
  const a = await ready(w, 10, { src: "ko", dst: "en", strip: false });   // separate pictures: 10 pages each, held as such
  const b = await ready(w, 10, { src: "ko", dst: "en", strip: false });
  const [ea, eb] = [await sealFor(w, a, "start", {}), await sealFor(w, b, "start", {})];
  // both requests read the account (15 left, 10 wanted) before either holds: only the SQL function's lock decides.
  // The fake lets the two hold calls through together only once both have arrived (both checks passed by then).
  const waiting = [];
  w.supa.beforeRpc = () => new Promise((go) => {
    waiting.push(go);
    if (waiting.length === 2) waiting.forEach((f) => f());
  });
  const [ra, rb] = await Promise.all([post(w, a, ea), post(w, b, eb)]);
  assert.deepEqual([ra.status, rb.status].sort(), [200, 402], JSON.stringify([ra.data, rb.data]));
  const refused = ra.status === 402 ? ra : rb;
  assert.deepEqual([refused.data.code, refused.data.available], ["not_enough_pages", 5]);
  assert.equal(w.supa.balance(USER), 5);
  assert.equal(w.modal.tasks.length, 1);
  assert.equal(w.supa.tables.jobs.filter((j) => j.status === "held").length, 1);
});

test("the same project started twice at once: one task, the second start 409", async () => {
  const w = await makeWorld();
  const a = await ready(w, 2, { src: "ko", dst: "en", strip: false });
  const [e1, e2] = [await sealFor(w, a, "start", {}), await sealFor(w, a, "start", {})];
  const rs = await Promise.all([post(w, a, e1), post(w, a, e2)]);
  assert.deepEqual(rs.map((r) => r.status).sort(), [200, 409]);
  assert.equal(w.modal.tasks.length, 1);
  assert.equal(w.supa.tables.jobs.length, 1);
  assert.equal(w.supa.tables.jobs[0].free_held, 2);
});

test("one envelope sent twice at the same moment: passed on once", async () => {
  const w = await makeWorld();
  const a = await ready(w, 2);
  const env = await sealFor(w, a, "start", {});
  // the request that gets through waits before its hold until the other one has its answer: the project is not marked
  // started yet then, so only the remembered envelope can refuse the second (without the wait, a first request that
  // ends early makes the second one 409 started_already: right as well, but another check)
  let go;
  const gate = new Promise((f) => { go = f; });
  let calls = 0;
  w.supa.beforeRpc = () => (calls++ ? undefined : gate);
  const both = [post(w, a, env), post(w, a, env)];
  const refused = await Promise.race(both);
  assert.deepEqual([refused.status, refused.data.code], [409, "envelope_reused"]);
  assert.equal(w.modal.tasks.length, 0);
  go();
  const rs = await Promise.all(both);
  assert.deepEqual(rs.map((r) => r.status).sort(), [200, 409]);
  assert.equal(w.modal.tasks.length, 1);
});

test("Ledger.hold through the SQL function: concurrent holds never take the balance below zero", async () => {
  const w = await makeWorld({ env: { FREE_PAGES_PER_MONTH: "2" } });
  credit(w, 3, "t-l");
  const L = limitsFrom(w.env);
  const led = new Ledger(w.env, (u, i) => w.supa.handle(u, i));
  const jobs = ["20261124-030000_aaaaaa", "20261124-030000_bbbbbb", "20261124-030000_cccccc"];
  const out = await Promise.allSettled(jobs.map((j) => led.hold(USER, j, 3, w.now, L, "")));
  assert.equal(out.filter((o) => o.status === "fulfilled").length, 1);   // 2 free + 3 credits = 5 pages: one hold of 3
  assert.ok(out.filter((o) => o.status === "rejected").every((o) => o.reason.status === 402 && o.reason.code === "not_enough_pages"));
  assert.ok(w.supa.balance(USER) >= 0);
  assert.equal((await led.account(USER, w.now, L)).available, 2);
  const won = jobs[out.findIndex((o) => o.status === "fulfilled")];
  assert.equal((await led.settle(USER, won, 1, w.now, L)).settled, true);
  assert.equal((await led.settle(USER, won, 1, w.now, L)).settled, false);
  assert.equal((await led.account(USER, w.now, L)).available, 4);
});

// ---------------------------------------------------------------- 2. pages beyond the page's count (a strip's pieces, an archive)
test("a picture that may be cut as a strip: all the user has is held, max_pages = the hold; beyond it only an alarm", async () => {
  const w = await makeWorld({ env: { FREE_PAGES_PER_MONTH: "0" } });
  credit(w, 3, "t-strip");
  const ch = await ready(w, 1);   // ko: a tall picture may become several pages
  assert.equal((await sendTask(w, ch, "start", {})).status, 200);
  assert.equal(w.modal.tasks[0].max_pages, 3);   // the pipeline may letter at most what is held
  assert.equal(w.supa.balance(USER), 0);         // all 3 held
  w.advance(60);
  await statusWrites(w, ch.id, { state: "done", n_pages: 2, n_done: 2 });
  await w.call("GET", `/api/projects/${ch.id}`);
  assert.equal(w.supa.balance(USER), 1);   // 2 lettered, 1 back
  assert.deepEqual([w.supa.tables.jobs[0].paid_used, w.supa.tables.jobs[0].pages_done], [2, 2]);
  await w.call("GET", "/api/projects");
  assert.equal(w.supa.balance(USER), 1);   // settled once
  // a job that lettered beyond its max_pages (the GPU job refuses that): nothing is taken for them, one alarm line
  const ch2 = await ready(w, 1);
  assert.equal((await sendTask(w, ch2, "start", {})).status, 200);
  assert.equal(w.modal.tasks.at(-1).max_pages, 1);
  w.advance(60);
  await statusWrites(w, ch2.id, { state: "done", n_pages: 5, n_done: 5 }, USER);
  const r = await new Ledger(w.env, (u, i) => w.supa.handle(u, i)).settle(USER, ch2.id, 5, w.now, limitsFrom(w.env));
  assert.deepEqual([r.used, r.unpaid], [1, 4]);
  assert.equal(w.supa.balance(USER), 0);   // never below zero
});

test("pages beyond the hold are never taken, from the month's free pages or from the credits: nobody agreed to them", async () => {
  const w = await makeWorld();
  credit(w, 9, "t-extra");
  const ch = await ready(w, 2);
  await sendTask(w, ch, "start", {});
  const n = w.modal.tasks[0].max_pages;
  w.advance(60);
  await statusWrites(w, ch.id, { state: "done", n_pages: n + 5, n_done: n + 5 });
  await w.call("GET", `/api/projects/${ch.id}`);
  const acct = await w.call("GET", "/api/account");
  assert.deepEqual([acct.data.free_left, acct.data.credits], [Math.max(0, 30 - n), 9 - Math.max(0, n - 30)]);
  assert.equal(w.supa.tables.credits_ledger.some((l) => l.reason === "extra"), false);
});

// ---------------------------------------------------------------- 7. the first upload: no payment provider
test("without the payment secret and CREDIT_PACKS: the webhook answers 503 with a code, free pages work", async () => {
  const w = await makeWorld({ env: { POLAR_WEBHOOK_SECRET: undefined, CREDIT_PACKS: undefined } });
  for (const p of ["/webhooks/polar"]) {
    const r = await w.handle(new Request(`https://api.example.test${p}`, { method: "POST", body: '{"type":"order.paid","data":{"id":"ord_x"}}',
      headers: { "Content-Type": "application/json", "webhook-id": "m", "webhook-timestamp": "1", "webhook-signature": "v1,AA==" } }), w.env);
    assert.equal(r.status, 503, p);
    const b = await r.json();
    assert.match(b.error, /payments are not set up yet/);
    assert.equal(b.code, "payments_off");
  }
  assert.equal(w.supa.tables.webhook_events.length, 0);
  await startedProject(w, { files: pics(3) });
  const acct = await w.call("GET", "/api/account");
  assert.equal(acct.data.free_left, 27);
  assert.equal(acct.data.plan, "free");
});

test("with the payment secret set the same webhook checks signatures (401 on a bad one)", async () => {
  const w = await makeWorld();
  const r = await w.handle(new Request("https://api.example.test/webhooks/polar", { method: "POST", body: "{}",
    headers: { "webhook-id": "msg_x", "webhook-timestamp": String(Math.floor(w.now / 1000)), "webhook-signature": `v1,${Buffer.alloc(32).toString("base64")}` } }), w.env);
  assert.equal(r.status, 401);
  assert.equal((await r.json()).code, "webhook_bad_signature");
});

test("the shipped info.json: no buy button, the crypto feature with no pipeline key until a deploy", () => {
  assert.deepEqual(SHIPPED_INFO.features.pay, {});
  assert.deepEqual(SHIPPED_INFO.features.crypto, { v: 1, pipeline: null, build: "" });
  const j = JSON.parse(fs.readFileSync(new URL("../info.json", import.meta.url), "utf8"));
  assert.deepEqual(j.features.crypto, SHIPPED_INFO.features.crypto);
});

// ---------------------------------------------------------------- 8. names, logs, and the reading options passed through
test("wrangler.toml: Willtoon names, payment secrets not required, the guards' bindings, logs without requests", () => {
  const t = fs.readFileSync(new URL("../wrangler.toml", import.meta.url), "utf8");
  assert.match(t, /^name = "willtoon-api"$/m);
  assert.match(t, /^bucket_name = "willtoon"$/m);
  assert.match(t, /^R2_BUCKET_NAME = "willtoon"$/m);
  assert.match(t, /^ALLOWED_ORIGINS = "https:\/\/willtoon\.willtoon\.workers\.dev"$/m);   // the site Worker (deploy/site)
  assert.match(t, /^MODAL_START_URL = "https:\/\/YOUR-WORKSPACE--willtoon-start\.modal\.run"$/m);
  assert.match(t, /^CREDIT_PACKS = '\{\}'$/m);
  assert.doesNotMatch(t, /^ENGINE =/m);
  const req = /\[secrets\]\s*required = \[([^\]]*)\]/.exec(t)[1];
  assert.doesNotMatch(req, /WEBHOOK/);
  for (const s of ["R2_ACCESS_KEY_ID", "R2_SECRET_ACCESS_KEY", "SUPABASE_SERVICE_KEY", "MODAL_KEY", "MODAL_SECRET"]) assert.match(req, new RegExp(`"${s}"`));
  for (const b of ["RATE_API", "RATE_TASKS", "RATE_IP", "RATE_CLAIM"]) assert.match(t, new RegExp(`name = "${b}"`));
  // the refund line: no forfeit setting any more; the Japan switch off
  assert.doesNotMatch(t, /DELETE_BALANCE/);
  assert.match(t, /^JP_REFUND_RESTRICTED = "0"$/m);
  assert.match(t, /\[observability\.logs\]\s*\ninvocation_logs = false/);
  assert.match(t, /\[observability\.traces\]\s*\nenabled = false/);
});

test("rtl and direction: given at create or taken from the saved settings, passed to the pipeline untouched", async () => {
  const w = await makeWorld();
  const a = await ready(w, 1, { src: "ko", dst: "ja", rtl: true, direction: "vertical" });
  await sendTask(w, a, "start", {});
  assert.equal(w.modal.tasks[0].options.rtl, true);
  assert.equal(w.modal.tasks[0].options.direction, "vertical");
  assert.deepEqual((await w.call("GET", `/api/projects/${a.id}`)).data.reader, { rtl: true, strip: false });
  const s = await w.call("PUT", "/api/settings", { body: { sources: { ko: { rtl: true } }, targets: { ja: { direction: "horizontal" } } } });
  assert.equal(s.status, 200);
  w.advance(60);
  await statusWrites(w, a.id, { state: "done", n_pages: 1, n_done: 1 });
  const b = await ready(w, 1, { src: "ko", dst: "ja" });
  assert.equal((await sendTask(w, b, "start", {})).status, 200);
  assert.equal(w.modal.tasks[1].options.rtl, true);
  assert.equal(w.modal.tasks[1].options.direction, "horizontal");
  const c = await newProject(w, { files: pics(1), options: { src: "ko", dst: "ja", rtl: false, direction: "auto" } });
  const row = (await w.call("GET", "/api/projects")).data.jobs.find((j) => j.id === c.id);
  assert.equal(row.options.rtl, false);
  assert.equal(row.options.direction, "auto");
  assert.equal((await newProject(w, { files: pics(1), options: { src: "ja", dst: "ko", direction: "vertical" } })).create.data.code, "bad_direction");
  assert.equal((await newProject(w, { files: pics(1), options: { src: "ja", dst: "ko", rtl: "yes" } })).create.data.code, "bad_rtl");
});

test("🖼 art_text: given at create or taken from the saved settings, carried into the task; a bad value refused", async () => {
  const w = await makeWorld();
  const a = await ready(w, 1, { src: "ja", dst: "ko", art_text: "narration" });
  assert.equal((await sendTask(w, a, "start", {})).status, 200);
  assert.equal(w.modal.tasks[0].options.art_text, "narration", "the project's own choice reaches the GPU job");
  w.advance(60);
  await statusWrites(w, a.id, { state: "done", n_pages: 1, n_done: 1 });
  const b = await ready(w, 1, { src: "ja", dst: "ko" });
  assert.equal((await sendTask(w, b, "start", {})).status, 200);
  assert.equal(w.modal.tasks[1].options.art_text, "all", "left out: translate everything");
  assert.equal((await w.call("PUT", "/api/settings", { body: { form: { art_text: "narration" } } })).status, 200);
  const c = await newProject(w, { files: pics(1), options: { src: "ja", dst: "ko" } });
  const row = (await w.call("GET", "/api/projects")).data.jobs.find((j) => j.id === c.id);
  assert.equal(row.options.art_text, "narration", "left out: the saved default");
  for (const bad of ["everything", "", true, ["narration"]])
    assert.equal((await newProject(w, { files: pics(1), options: { src: "ja", dst: "ko", art_text: bad } })).create.data.code,
      "bad_art_text", `art_text ${JSON.stringify(bad)} refused at create`);
});

// ---------------------------------------------------------------- 5. guards
test("a token made for an agent app (client_id) never opens the API", async () => {
  const w = await makeWorld();
  const r = await w.call("GET", "/api/account", { token: await w.tokenFor(USER, { client_id: "some-agent-app" }) });
  assert.equal(r.status, 401);
  assert.equal(r.data.code, "signin_agent");
});

test("guest (anonymous) sign-ins get no free pages: refused", async () => {
  const w = await makeWorld();
  const r = await w.call("GET", "/api/account", { token: await w.tokenFor(USER, { is_anonymous: true }) });
  assert.equal(r.status, 401);
  assert.equal(r.data.code, "signin_guest");
  assert.equal((await w.call("GET", "/api/account", { token: await w.tokenFor(USER, { is_anonymous: false }) })).status, 200);
});

test("projects added and never started: at most 10 within a day", async () => {
  const w = await makeWorld();
  for (let i = 0; i < 10; i++) assert.ok((await newProject(w, { files: pics(1), upload: false })).id);
  const r = (await newProject(w, { files: pics(1) })).create;
  assert.equal(r.status, 429);
  assert.deepEqual([r.data.code, r.data.pending, r.data.max], ["too_many_pending", 10, 10]);
  w.advance(86400 + 1);
  assert.ok((await newProject(w, { files: pics(1) })).id);
});

test("deleting a never-started project does not free its place: creates are counted over 24 hours, not rows", async () => {
  const w = await makeWorld();
  const made = [];
  for (let i = 0; i < 10; i++) made.push(await newProject(w, { files: pics(1), upload: false }));
  for (const ch of made) assert.equal((await w.call("POST", `/api/projects/${ch.id}/delete`, { body: {} })).status, 200);
  assert.equal(w.r2.json(`u/${USER}/jobs.json`).length, 0);
  let links = 0;
  for (let i = 0; i < 12; i++) {   // create -> delete in a row: every create is refused, no link is given out
    w.advance(13);
    const r = (await newProject(w, { files: pics(1), upload: false })).create;
    assert.deepEqual([r.status, r.data.code, r.data.pending, r.data.max], [429, "too_many_pending", 10, 10], `create ${i + 1}`);
    links += (r.data.uploads || []).length;
  }
  assert.equal(links, 0);
  // the count: times only, the last 24 hours only
  const kept = w.r2.json(`u/${USER}/added.json`);
  assert.deepEqual(Object.keys(kept).sort(), ["at", "v"]);
  assert.equal(kept.at.length, 10);
  assert.ok(kept.at.every((t) => typeof t === "number"));
  w.advance(86400);
  const again = await newProject(w, { files: pics(1) });
  assert.ok(again.id, JSON.stringify(again.create.data));
  assert.equal(w.r2.json(`u/${USER}/added.json`).at.length, 1);
});

test("a project that starts gives its place back; one that is only added keeps it", async () => {
  const w = await makeWorld({ env: { LIMIT_PENDING_PROJECTS: "2", LIMIT_FREE_JOBS_AT_ONCE: "5" } });
  const a = await ready(w, 1);
  const b = await ready(w, 1);
  assert.equal((await newProject(w, { files: pics(1) })).create.data.code, "too_many_pending");
  assert.equal((await post(w, a, await sealFor(w, a, "start", {}))).status, 200);
  assert.equal(w.r2.json(`u/${USER}/added.json`).at.length, 1);
  const c = await ready(w, 1);   // a's place
  assert.equal((await newProject(w, { files: pics(1) })).create.data.code, "too_many_pending");
  // a start that the translator service refuses is not a start
  w.modal.fail = true;
  const saved = console.error;
  console.error = () => {};
  try {
    assert.equal((await post(w, b, await sealFor(w, b, "start", {}))).status, 502);
  } finally {
    console.error = saved;
  }
  w.modal.fail = false;
  assert.equal(w.r2.json(`u/${USER}/added.json`).at.length, 2);
  assert.ok(c.id);
});

test("two creates at the same moment for the last place: one is refused", async () => {
  const w = await makeWorld({ env: { LIMIT_PENDING_PROJECTS: "3" } });
  await ready(w, 1);
  await ready(w, 1);
  w.advance(5);
  const both = await Promise.all([newProject(w, { files: pics(1), upload: false, key: false }), newProject(w, { files: pics(1), upload: false, key: false })]);
  assert.deepEqual(both.map((x) => x.create.status).sort(), [200, 429]);
  assert.equal(w.r2.json(`u/${USER}/added.json`).at.length, 3);
});

test("a project's files together: at most the plan's pages × the page size (200 MB free, 2,000 MB paid), refused at create", async () => {
  const { sealedSize, plainSize, sealedMax, limitsFrom: LF } = await import("../src/limits.js");
  for (const n of [0, 1, 1048575, 1048576, 1048577, 2 * 1048576, 300 * 1048576, 300 * 1048576 + 7])
    assert.equal(plainSize(sealedSize(n)), n, `plain size of a sealed file of ${n} bytes`);
  const L = LF({});
  assert.deepEqual([L.free.projectBytes, L.paid.projectBytes], [200 * 1048576, 2000 * 1048576]);
  const big = sealedMax("archive", L);   // the largest archive: 300 MB
  const body = (sizes) => ({ options: { src: "ko", dst: "en" }, pages: 1,
    files: [...sizes.map((size, i) => ({ obj: `f${String(i + 1).padStart(3, "0")}`, size, kind: "archive" })),
      { obj: "manifest", size: 200, kind: "manifest" }] });
  const create = (w, sizes) => w.call("POST", "/api/projects", { body: body(sizes) });

  // free plan: 39 archives of the largest size (11.4 GiB) were accepted before
  const w = await makeWorld();
  let r = await create(w, new Array(39).fill(big));
  assert.deepEqual([r.status, r.data.code, r.data.max_mb, r.data.mb], [413, "project_too_large", 200, 39 * 300]);
  assert.equal(r.data.uploads, undefined);
  assert.equal(w.r2.json(`u/${USER}/added.json`), null);          // refused before a place or a link is given
  r = await create(w, [big]);                                      // one 300 MB archive is over the free plan's 200 MB as well
  assert.deepEqual([r.status, r.data.code], [413, "project_too_large"]);
  r = await create(w, [sealedSize(100 * 1048576), sealedSize(100 * 1048576 + 1)]);   // one byte over
  assert.deepEqual([r.status, r.data.code, r.data.max_mb], [413, "project_too_large", 200]);
  r = await create(w, [sealedSize(100 * 1048576), sealedSize(100 * 1048576)]);       // exactly the cap
  assert.equal(r.status, 200, JSON.stringify(r.data));
  assert.equal(r.data.uploads.length, 3);
  const lim = (await w.call("GET", "/api/account")).data.limits;
  assert.deepEqual([lim.project_mb, lim.free.project_mb, lim.paid.project_mb], [200, 200, 2000]);

  // paid plan: 219 archives of the largest size (64 GiB) were accepted before
  const v = await makeWorld();
  v.supa.tables.profiles.push({ id: USER, plan: "paid", created_at: new Date(v.now).toISOString() });
  r = await create(v, new Array(219).fill(big));
  assert.deepEqual([r.status, r.data.code, r.data.max_mb], [413, "project_too_large", 2000]);
  r = await create(v, new Array(7).fill(big));                     // 2,100 MB
  assert.deepEqual([r.status, r.data.code], [413, "project_too_large"]);
  r = await create(v, new Array(6).fill(big));                     // 1,800 MB
  assert.equal(r.status, 200, JSON.stringify(r.data));
  // the cap follows the settings
  const u = await makeWorld({ env: { LIMIT_FREE_PROJECT_MB: "50" } });
  r = await create(u, [sealedSize(51 * 1048576)]);
  assert.deepEqual([r.status, r.data.code, r.data.max_mb], [413, "project_too_large", 50]);
});

test("every upload link signs the size the page announced, and a file sealed by the page has exactly that size", async () => {
  const w = await makeWorld();
  const files = [{ name: "c.cbz", bytes: new TextEncoder().encode("made-up archive"), kind: "archive" }, ...pics(2)];
  const ch = await newProject(w, { files, pages: 2, upload: false });
  assert.equal(ch.create.data.uploads.length, 4);   // archive, two pictures, the manifest
  for (const u of ch.create.data.uploads) {
    const q = new URL(u.url).searchParams;
    assert.equal(q.get("X-Amz-SignedHeaders"), "content-length;content-type;host", u.obj);
    assert.equal(q.get("X-Amz-Expires"), "900");
  }
  // the same key and file with another announced size: another signature (the size is inside what is signed)
  const sig = (url) => new URL(url).searchParams.get("X-Amz-Signature");
  const store = (await import("../src/r2.js")).storeFromEnv(w.env);
  const at = w.now;
  const [s1, s2, s3] = [await store.putUrl("in/x/y/f001", "application/octet-stream", 900, at, 1000),
    await store.putUrl("in/x/y/f001", "application/octet-stream", 900, at, 1001),
    await store.putUrl("in/x/y/f001", "application/octet-stream", 900, at, 1000)];
  assert.notEqual(sig(s1), sig(s2));
  assert.equal(sig(s1), sig(s3));
  // what the page seals is exactly sealedSize(plain size): chunk edges and both sides of them
  const { sealedSize } = await import("../src/limits.js");
  const { WT, accountOf } = await import("../testlib/world.mjs");
  const acct = await accountOf(w);
  const { ck } = await WT.makeProjectKey(acct.ak, { user: USER, job: ch.id });
  for (const n of [0, 1, 1048575, 1048576, 1048577, 2 * 1048576 + 5]) {
    const sealed = await WT.encryptBytes(ck, new Uint8Array(n), { job: ch.id, name: "f001" });
    assert.equal(sealed.length ?? sealed.byteLength, sealedSize(n), `plain ${n}`);
    let piecewise = 0;   // the page's way for files: sealed piece by piece
    await WT.encryptFile(ck, new Blob([new Uint8Array(n)]), { job: ch.id, name: "f001", onChunk: (b) => { piecewise += b.byteLength; } });
    assert.equal(piecewise, sealedSize(n), `file ${n}`);
  }
});

test("per-address limit (RATE_IP) on what needs no sign-in and on failed sign-ins", async () => {
  const w = await makeWorld();
  w.env.RATE_IP = new FakeLimiter(3);
  const ip = { "CF-Connecting-IP": "203.0.113.7" };
  assert.equal((await w.call("GET", "/api/info", { token: "", headers: ip })).status, 200);
  assert.equal((await w.call("GET", "/api/projects", { token: "bad.token.x", headers: ip })).status, 401);
  assert.equal((await w.call("GET", "/api/projects", { token: "", headers: ip })).status, 401);
  const r = await w.call("GET", "/api/time", { token: "", headers: ip });
  assert.deepEqual([r.status, r.data.code], [429, "rate_limited"]);
  const s = await w.call("GET", "/api/projects", { token: "", headers: ip });
  assert.deepEqual([s.status, s.data.code], [429, "rate_limited_signin"]);
  assert.equal((await w.call("GET", "/api/projects", { headers: ip })).status, 200);
  assert.equal((await w.call("GET", "/api/info", { token: "", headers: { "CF-Connecting-IP": "203.0.113.8" } })).status, 200);
});

test("per-address keys by network (netkey.js rateKeyOf): an IPv6 address by its /64, IPv4 and ::ffff-mapped IPv4 as the address", async () => {
  const w = await makeWorld();
  w.env.RATE_IP = new FakeLimiter(3);
  const from = (ip) => ({ token: "", headers: { "CF-Connecting-IP": ip } });
  assert.equal((await w.call("GET", "/api/info", from("2001:db8:7:1::1"))).status, 200);
  assert.equal((await w.call("GET", "/api/time", from("2001:db8:7:1::2"))).status, 200);
  assert.equal((await w.call("GET", "/api/projects", from("2001:db8:7:1:ffff:ffff:ffff:ffff"))).status, 401);
  const r = await w.call("GET", "/api/info", from("2001:db8:7:1:abcd::9"));
  assert.deepEqual([r.status, r.data.code], [429, "rate_limited"], "a fourth address of the same /64");
  const s = await w.call("GET", "/api/projects", from("2001:db8:7:1::77"));
  assert.deepEqual([s.status, s.data.code], [429, "rate_limited_signin"]);
  assert.equal((await w.call("GET", "/api/info", from("2001:db8:7:2::1"))).status, 200, "the next /64 is another key");
  assert.equal((await w.call("GET", "/api/info", from("203.0.113.70"))).status, 200);
  assert.equal((await w.call("GET", "/api/info", from("::ffff:203.0.113.70"))).status, 200);
  assert.deepEqual([...w.env.RATE_IP.counts.entries()],
    [["ip:2001:0db8:0007:0001::/64", 3], ["ip:2001:0db8:0007:0002::/64", 1], ["ip:203.0.113.70", 2]]);
});

// ---------------------------------------------------------------- 6. security read
test("the translator service's own error text stays out of the answer and the log", async () => {
  const w = await makeWorld();
  const ch = await ready(w, 1);
  w.modal.fail = true;
  const lines = [];
  const orig = console.error;
  console.error = (...a) => lines.push(a.join(" "));
  let r;
  try { r = await sendTask(w, ch, "start", {}); } finally { console.error = orig; }
  assert.equal(r.status, 502);
  assert.doesNotMatch(JSON.stringify(r.data), /down/);
  assert.equal(lines.length, 1);
  assert.doesNotMatch(lines[0], /down/);
  assert.match(lines[0], /^modal start refused 500 - /);
});

test("an unexpected fault: a fixed answer, and a log line without the error's message", async () => {
  const w = await makeWorld();
  w.r2.get = async () => { throw new Error("secret-ish detail that must not reach a log"); };
  const lines = [];
  const orig = console.error;
  console.error = (...a) => lines.push(a.join(" "));
  let r;
  try { r = await w.call("GET", "/api/settings"); } finally { console.error = orig; }
  assert.deepEqual([r.status, r.data.code], [500, "server_error"]);
  assert.equal(lines.length, 1);
  assert.match(lines[0], /^fault GET \/api\/settings 500 Error /);
  assert.doesNotMatch(lines[0], /secret-ish/);
});
