// SPDX-License-Identifier: AGPL-3.0-only
// The free one-page translator (src/onepage.js, schema.sql "the free one-page translator" through the fake database): the
// switch and every missing setting, the page's origin only, every refusal before anything is counted, the order bot check →
// visitor's count → day's count → work, 200 pages at the same moment, what is stored and sent (sealed cut-outs, the
// envelope, no address), a processor that refuses / does not answer, the page's own questions until the answer, a failed
// page given back, a page nobody answers, pages sent and left (their places come free by themselves), "I have them", the hourly clean-up, an older database, the check frame, and no
// address, token or word in any log line.
// Fake fetch only: no call leaves this process. Made-up addresses.
import "../testlib/webcrypto.mjs";
import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash, randomBytes } from "node:crypto";
import { makeApp, hourlyJob } from "../src/index.js";
import { OP_JS, PREFIX, BODY_MAX, GIVE_UP_MS, OPEN_MS, LEFT_MS, clean } from "../src/onepage.js";
import { Store } from "../src/r2.js";
import { Ledger } from "../src/ledger.js";
import { FakeLimiter, FakeSupabase, FakeR2 } from "../testlib/fakes.mjs";
import { INFO, ORIGIN, SUPA } from "../testlib/world.mjs";

const LOGS = [];
for (const k of ["log", "error", "warn", "info", "debug"]) console[k] = (...a) => { LOGS.push(a.map((x) => String(x)).join(" ")); };

const HOST = "api.example.test", API = `https://${HOST}`;
const SITEVERIFY = "https://challenges.cloudflare.com/turnstile/v0/siteverify";
const START = "https://start.modal.test/run";
const ON = { TURNSTILE_SITEKEY: "0x4AAAAAAtestsitekey", TURNSTILE_SECRET: "0x4AAAAAAtestsecretZZ", FREE_GUARD_KEY: "k".repeat(64),
  ONEPAGE_PER_DAY: "50", ONEPAGE_PER_VISITOR: "3", MODAL_START_URL: START, MODAL_KEY: "mk", MODAL_SECRET: "ms" };
const KEYED = { ...INFO, features: { ...INFO.features, crypto: { v: 1, pipeline: { kid: "0011223344556677", pub: "x" }, build: "test" } } };
const TOKEN = "ZZTS-0.abc_DEF", IP = "203.0.113.7", NOW0 = Date.now();
const newId = () => randomBytes(16).toString("hex");
const CUTS = new Uint8Array([...new TextEncoder().encode("WTN1"), ...randomBytes(400)]);
const envelope = (id, o = {}) => ({ v: 1, kid: "0011223344556677", user: "onepage", job: id, action: "onepage", t: Math.floor(NOW0 / 1000),
  epk: "e".repeat(87), nonce: "n".repeat(16), ct: "c".repeat(120), ...o });
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");

function world({ env = {}, info = KEYED, verify, modal, ipLimit = 100000 } = {}) {
  const supa = new FakeSupabase(), r2 = new FakeR2(), calls = [];
  let now = NOW0;
  supa.now = () => now;
  const st = { verify: verify || (() => ({ success: true, action: "onepage", hostname: HOST })), modal: modal || (() => Response.json({ ok: true, call: "fc-1" })) };
  const fetch = async (url, init = {}) => {
    const u = String(url);
    calls.push({ url: u.startsWith(SUPA) ? u.slice(SUPA.length + 9) : u, init });
    if (u === SITEVERIFY) {
      const v = await st.verify(init);
      if (v instanceof Error) throw v;
      return v instanceof Response ? v : Response.json(v);
    }
    if (u === START) return st.modal(init);
    if (u.startsWith(`${SUPA}/rest/v1/`)) return supa.handle(u, init);
    throw new Error(`unexpected fetch ${u}`);
  };
  const full = { BUCKET: r2, RATE_API: new FakeLimiter(1000), RATE_TASKS: new FakeLimiter(1000), RATE_IP: new FakeLimiter(ipLimit),
    SUPABASE_URL: SUPA, SUPABASE_SERVICE_KEY: "eyJ.test.service", ALLOWED_ORIGINS: ORIGIN, ...ON, ...env };
  for (const k of Object.keys(full)) if (full[k] === undefined) delete full[k];
  const handle = makeApp({ fetch, now: () => now, info });
  async function call(method, path, { body, headers = {}, ip = IP, origin = ORIGIN } = {}) {
    const h = { ...headers };
    if (origin) h.Origin = origin;
    if (ip) h["CF-Connecting-IP"] = ip;
    const later = [], resp = await handle(new Request(`${API}${path}`, { method, headers: h, body, ...(body instanceof ReadableStream ? { duplex: "half" } : {}) }), full, { waitUntil: (p) => later.push(p) });
    await Promise.all(later);
    const text = await resp.text();
    let data = text;
    try { data = JSON.parse(text); } catch (e) { /* a page */ }
    return { status: resp.status, data, text, headers: resp.headers };
  }
  /** One page sent as the tool sends it; o.h: other headers, o.body, o.id, o.ip */
  const send = (o = {}) => {
    const id = o.id || newId(), body = o.body || CUTS;
    return call("POST", "/api/onepage", { ip: o.ip ?? IP, origin: o.origin === undefined ? ORIGIN : o.origin, body,
      headers: { "Content-Type": "application/octet-stream", "Content-Length": String(body.byteLength), "X-Page": id, "X-Check": TOKEN,
        "X-Envelope": b64(envelope(id)), ...o.h } }).then((r) => ({ ...r, id }));
  };
  const made = (id, o = { ok: true, micro: 1900, words: "c2VhbGVk" }) => r2.put(`${PREFIX}${id}/out`, typeof o === "string" ? o : JSON.stringify(o)).then(() => r2.delete(`${PREFIX}${id}/cuts`));
  const day = () => supa.tables.onepage_days[0] || {}, keys = () => [...r2.objects.keys()].sort();
  const store = new Store(r2), ledger = new Ledger(full, fetch);
  return { supa, r2, calls, st, env: full, call, send, made, day, keys, store, ledger, fetch, setNow: (t) => { now = t; }, now: () => now,
    asked: (what) => calls.filter((c) => c.url === what || c.url.startsWith(what)) };
}

// ---------------------------------------------------------------- the switch
test("GET /api/onepage says when today's pages are gone, counts that, and says yes while the database is silent", async () => {
  const w = world({ env: { ONEPAGE_PER_DAY: "2" } });
  assert.equal((await w.send({ ip: "203.0.113.1" })).status, 202);
  assert.equal((await w.call("GET", "/api/onepage")).data.left, true);
  assert.equal((await w.send({ ip: "203.0.113.2" })).status, 202);
  const r = await w.call("GET", "/api/onepage");
  assert.deepEqual([r.status, r.data.on, r.data.left, w.supa.tables.onepage_days[0].no_day], [200, true, false, 1]);
  const none = world();
  none.supa.noOnepage = true;
  const s = await none.call("GET", "/api/onepage");
  assert.deepEqual([s.status, s.data.on, s.data.left], [200, true, true]);
});

test("GET /api/onepage: on with every setting, off without one of them, with 0 a day, without the pipeline's key", async () => {
  const r = await world().call("GET", "/api/onepage");
  assert.deepEqual([r.status, r.data.on, r.data.left, r.data.kid, r.headers.get("Cache-Control"), r.headers.get("Access-Control-Allow-Origin")],
    [200, true, true, "0011223344556677", "no-store", ORIGIN]);
  assert.equal(r.data.now, Math.floor(NOW0 / 1000));
  for (const env of [{ ONEPAGE_PER_DAY: "0" }, { ONEPAGE_PER_DAY: undefined }, { ONEPAGE_PER_DAY: "" }, { ONEPAGE_PER_DAY: "-5" }, { ONEPAGE_PER_DAY: "many" },
    { ONEPAGE_PER_VISITOR: "0" }, { TURNSTILE_SITEKEY: undefined }, { TURNSTILE_SECRET: undefined }, { FREE_GUARD_KEY: undefined }, { FREE_GUARD_KEY: "short" },
    { MODAL_START_URL: "https://YOUR-WORKSPACE--willtoon-start.modal.run".replace("https://", "") }]) {
    const w = world({ env }), s = await w.send();
    assert.equal((await w.call("GET", "/api/onepage")).data.on, false, JSON.stringify(env));
    assert.deepEqual([s.status, s.data.code], [503, "onepage_off"], JSON.stringify(env));
    assert.deepEqual([w.calls.length, w.keys().length], [0, 0], "nothing asked, nothing stored");
  }
  const bare = world({ info: INFO }), s = await bare.send(), f = await bare.call("GET", `/api/onepage/check?origin=${encodeURIComponent(ORIGIN)}`);
  assert.deepEqual([(await bare.call("GET", "/api/onepage")).data.on, s.status, s.data.code, f.status, bare.calls.length, bare.keys().length], [false, 503, "onepage_off", 503, 0, 0], "no pipeline key in the build: off everywhere");
  assert.equal((await world({ env: { ONEPAGE_PER_VISITOR: undefined } }).call("GET", "/api/onepage")).data.on, true, "a visitor's number not set: 3");
});

test("only our own page may send, and only the routes there are", async () => {
  const w = world();
  for (const origin of ["", "https://evil.example"]) {
    const r = await w.send({ origin });
    assert.deepEqual([r.status, r.data.code], [403, "origin_refused"], origin || "no origin");
  }
  assert.equal((await w.call("DELETE", `/api/onepage/${newId()}`, { origin: "" })).status, 403);
  for (const [m, p, want] of [["PUT", "/api/onepage", 405], ["POST", `/api/onepage/${newId()}`, 405], ["GET", "/api/onepage/x", 404],
    ["GET", `/api/onepage/${newId()}/cuts`, 404], ["POST", "/api/onepage/check", 405], ["GET", "/api/onepages", 401]])
    assert.equal((await w.call(m, p)).status, want, `${m} ${p}`);
  assert.equal(w.calls.length, 0);
});

// ---------------------------------------------------------------- refusals before anything is counted
test("a page that is not one: refused before the check is asked, nothing counted, nothing stored", async () => {
  const w = world(), id = newId();
  const bad = [[{ h: { "X-Page": "short" } }, 400], [{ h: { "X-Page": id.toUpperCase().replace(/[0-9]/g, "A") } }, 400],
    [{ h: { "X-Check": "" } }, 400], [{ h: { "X-Check": "a b" } }, 400], [{ h: { "X-Envelope": "" } }, 400], [{ h: { "X-Envelope": "x".repeat(200) } }, 400],
    [{ id, h: { "X-Envelope": b64(envelope(newId())) } }, 400], [{ id, h: { "X-Envelope": b64(envelope(id, { user: "somebody" })) } }, 400],
    [{ id, h: { "X-Envelope": b64(envelope(id, { action: "start" })) } }, 400], [{ body: new TextEncoder().encode("GIF89a" + "x".repeat(300)) }, 400],
    [{ body: CUTS.slice(0, 50) }, 400], [{ h: { "Content-Length": String(BODY_MAX + 1) } }, 413], [{ ip: "" }, 400]];
  for (const [o, want] of bad) assert.equal((await w.send(o)).status, want, JSON.stringify(o).slice(0, 120));
  const big = new Uint8Array(BODY_MAX + 1);
  big.set(CUTS);
  assert.equal((await w.send({ body: big, h: { "Content-Length": "500" } })).status, 413, "longer than it says");
  for (const says of ["500", "-1", ""]) {   // an endless body: read to the limit, no further
    let read = 0;
    const s = new ReadableStream({ pull(c) { read += 65536; c.enqueue(new Uint8Array(65536)); } }, { highWaterMark: 0 });
    assert.deepEqual([(await w.send({ body: s, h: { "Content-Length": says } })).data.code, read], ["onepage_too_big", BODY_MAX + 65536], `it says "${says}"`);
  }
  assert.deepEqual([w.calls.length, w.keys().length, w.supa.tables.onepage_days.length], [0, 0, 0]);
});

test("the bot check comes first: refused, another action, another host, not reachable", async () => {
  for (const [v, status, code, n] of [[{ success: false }, 403, "onepage_check_failed", 1], [{ success: true, action: "waitlist", hostname: HOST }, 403, "onepage_check_failed", 1],
    [{ success: true, action: "onepage", hostname: "other.example" }, 403, "onepage_check_failed", 1], [new Error("down"), 503, "onepage_check_unavailable", 0],
    [new Response("no", { status: 500 }), 503, "onepage_check_unavailable", 0]]) {
    const w = world({ verify: () => v }), r = await w.send();
    assert.deepEqual([r.status, r.data.code], [status, code]);
    assert.deepEqual([w.supa.tables.onepage_runs.length, w.day().no_check || 0, w.asked(START).length, w.keys().length], [0, n, 0, 0]);
  }
  const w = world();
  await w.send();
  const f = new URLSearchParams(w.asked(SITEVERIFY)[0].init.body);
  assert.deepEqual([f.get("secret"), f.get("response"), f.get("remoteip")], [ON.TURNSTILE_SECRET, TOKEN, IP]);
  assert.match(f.get("idempotency_key"), /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-8[0-9a-f]{3}-[0-9a-f]{12}$/);
  assert.deepEqual(w.calls.map((c) => c.url), [SITEVERIFY, "rpc/onepage_take", START], "check, count, work");
});

// ---------------------------------------------------------------- the two counts
test("three pages for one network, then a friendly no; another network goes on", async () => {
  const w = world();
  for (let i = 0; i < 3; i++) assert.equal((await w.send()).status, 202);
  const r = await w.send();
  assert.deepEqual([r.status, r.data.code], [429, "onepage_visitor"]);
  assert.equal((await w.send({ ip: "203.0.113.8" })).status, 202);
  assert.deepEqual([w.day().taken, w.day().no_visitor, w.keys().length], [4, 1, 4]);
  assert.equal((await w.send({ ip: "2001:db8:1:2::5" })).status, 202);
  for (const ip of ["2001:db8:1:2::6", "2001:db8:1:2:ffff::7"]) assert.equal((await w.send({ ip })).status, 202);
  assert.equal((await w.send({ ip: "2001:db8:1:2::8" })).data.code, "onepage_visitor", "one line's IPv6 addresses are one visitor");
  w.setNow(NOW0 + 24 * 3600000 + 1000);
  assert.equal((await w.send({ id: undefined, h: {} })).status, 202, "24 hours later");
});

test("the day's pages of all together, and the same page number twice", async () => {
  const w = world({ env: { ONEPAGE_PER_DAY: "2" } }), id = newId();
  assert.equal((await w.send({ id })).status, 202);
  assert.deepEqual([(await w.send({ id, ip: "203.0.113.9" })).data.code, (await w.send({ ip: "203.0.113.10" })).status], ["onepage_again", 202]);
  const r = await w.send({ ip: "203.0.113.11" });
  assert.deepEqual([r.status, r.data.code, w.day().no_day, w.asked(START).length], [429, "onepage_day", 1, 2]);
});

test("200 pages at the same moment, five times: 15 at work at most, 50 begun, no visitor gets more than three", async () => {
  const w = world(), n = [];
  for (let k = 0; k < 5; k++) {
    const all = await Promise.all(Array.from({ length: 200 }, (_, i) => w.send({ ip: `198.51.100.${i % 40}` }))), begun = all.filter((r) => r.status === 202);
    assert.ok(all.every((r) => r.status === 202 || ["onepage_visitor", "onepage_day", "onepage_busy"].includes(r.data.code)));
    assert.deepEqual([w.keys().length, begun.length <= 15], [begun.length, true]);
    n.push(begun.length);
    for (const r of begun) { await w.made(r.id, { ok: true, micro: 800, words: "c2VhbGVk" }); await w.call("DELETE", `/api/onepage/${r.id}`); }
  }
  assert.deepEqual([n[0], n.at(-1), w.day().taken, w.asked(START).length], [15, 0, 50, 50]);
  const by = new Map();
  for (const r of w.supa.tables.onepage_runs) by.set(r.net, (by.get(r.net) || 0) + 1);
  assert.ok(Math.max(...by.values()) <= 3);
});

test("the line broke and the page is sent again: one task, one page counted; its check may be shown again only for the same page", async () => {
  const seen = new Map(), w = world({ verify: (init) => {   // as Cloudflare documents it: a token is good once, a repeat needs the same key
    const f = new URLSearchParams(init.body), t = f.get("response"), k = f.get("idempotency_key");
    if (seen.has(t) && seen.get(t) !== k) return { success: false, "error-codes": ["timeout-or-duplicate"] };
    seen.set(t, k);
    return { success: true, action: "onepage", hostname: HOST };
  } }), id = newId();
  const all = [await w.send({ id }), await w.send({ id }), ...await Promise.all([w.send({ id }), w.send({ id })])];
  assert.deepEqual(all.map((r) => r.data.code || r.status), [202, "onepage_again", "onepage_again", "onepage_again"]);
  assert.deepEqual([w.day().taken, w.asked(START).length, w.supa.tables.onepage_runs.length], [1, 1, 1]);
  assert.equal((await w.send()).data.code, "onepage_check_failed", "another page with the same check");
  for (let i = 0; i < 32; i++) {   // however little its number differs
    const other = id.slice(0, i) + (id[i] === "0" ? "1" : "0") + id.slice(i + 1);
    assert.equal((await w.send({ id: other, ip: `198.51.100.${i}` })).data.code, "onepage_check_failed", `only digit ${i + 1} of the number differs`);
  }
  assert.equal(w.asked(START).length, 1);
});

test("breaking off is no way to more pages: a finished page counts, whether its words were fetched, only deleted, or neither", async () => {
  for (const how of ["fetched", "only deleted", "neither"]) {
    const w = world(), deps = { store: w.store, ledger: w.ledger, now: w.now };
    for (let i = 0; i < 3; i++) {
      const { id } = await w.send();
      await w.made(id);
      if (how === "fetched") await w.call("GET", `/api/onepage/${id}`);
      if (how !== "neither") await w.call("DELETE", `/api/onepage/${id}`);
    }
    w.setNow(NOW0 + 2 * 3600000);
    await clean(w.env, deps);
    await clean(w.env, deps);
    assert.deepEqual([(await w.send()).data.code, w.day().made, w.day().failed, w.day().micro, w.keys().length], ["onepage_visitor", 3, 0, 5700, 0], how);
  }
});

test("failed pages: given back to the visitor up to six, then a word of its own; to the day up to half its number", async () => {
  const w = world({ env: { ONEPAGE_PER_DAY: "10" } });
  const fail = async (ip) => { const r = await w.send({ ip }); if (r.status === 202) { await w.made(r.id, { ok: false, micro: 600 }); await w.call("GET", `/api/onepage/${r.id}`); } return r.data.code || r.status; };
  for (let i = 0; i < 6; i++) assert.equal(await fail("203.0.113.1"), 202);
  assert.equal(await fail("203.0.113.1"), "onepage_failing");
  assert.equal((await w.call("GET", "/api/onepage")).data.left, true);
  const codes = [];
  for (let i = 0; i < 20; i++) codes.push(await fail(`203.0.113.${10 + i}`));
  assert.deepEqual([codes.filter((c) => c === 202).length, codes.at(-1), w.asked(START).length, w.day().taken, w.day().failed], [9, "onepage_day", 15, 15, 15], "10 a day are never more than 15 begun");
  assert.equal((await w.call("GET", "/api/onepage")).data.left, false);
});

test("the day's money: pages at work count as the dearest possible, so 0.19 dollars hold also when many dear ones come at once", async () => {
  const w = world(), left = async () => (await w.call("GET", "/api/onepage")).data.left, a = await w.send();
  await w.made(a.id, { ok: true, micro: 178000, words: "c2VhbGVk" });
  await w.call("GET", `/api/onepage/${a.id}`);
  const all = await Promise.all(Array.from({ length: 30 }, (_, i) => w.send({ ip: `198.51.100.${i}` }))), b = all.filter((r) => r.status === 202);
  assert.deepEqual([b.length, all.filter((r) => r.status === 503 && r.data.code === "onepage_busy").length, await left()], [1, 29, true]);
  await w.made(b[0].id, { ok: false, micro: 12000 });
  await w.call("GET", `/api/onepage/${b[0].id}`);
  assert.deepEqual([w.day().micro, (await w.send({ ip: "198.51.100.99" })).data.code, await left(), w.asked(START).length], [190000, "onepage_day", false, 2]);
});

// ---------------------------------------------------------------- pages sent and left
/** n pages, each from a network of its own (three from the first one, if asked), and nobody asks for an answer */
const leave = async (w, n, three = false) => {
  const all = [];
  for (let i = 0; i < n; i++) all.push(await w.send({ ip: `198.51.100.${three && i < 3 ? 0 : i}` }));
  assert.ok(all.every((r) => r.status === 202));
  return all.map((r) => r.id);
};
const money = (w) => w.day().micro + 12000 * w.supa.tables.onepage_runs.filter((r) => r.state === "open").length;

test("15 pages sent and left: while they are at work the next one waits; once they are over it has its place, and none is counted or paid twice", async () => {
  const w = world(), ids = await leave(w, 15, true);
  assert.deepEqual([(await w.send()).data.code, w.day().made, w.day().failed, w.keys().length], ["onepage_busy", 0, 0, 15], "at work: nobody's page is touched");
  for (const id of ids) await w.made(id, { ok: true, micro: 800, words: "c2VhbGVk" });
  assert.equal((await w.send()).status, 202, "at once, no clean-up in between");
  const now = () => [w.day().taken, w.day().made, w.day().failed, w.day().micro];
  assert.deepEqual(now(), [16, 15, 0, 12000]);
  assert.equal((await w.send({ ip: "198.51.100.0" })).data.code, "onepage_visitor", "the three left ones were the visitor's three");
  for (let i = 0; i < 2; i++) assert.deepEqual((await w.call("GET", `/api/onepage/${ids[0]}`)).data, { state: "done", words: "c2VhbGVk" }, "who comes back after all finds the words");
  await w.call("DELETE", `/api/onepage/${ids[1]}`);
  w.setNow(NOW0 + 2 * 3600000);
  await clean(w.env, { store: w.store, ledger: w.ledger, now: w.now });
  assert.deepEqual([w.day().made, w.day().micro], [15, 12000 + 12000], "the clean-up closes only the 16th, which had no answer");
});

test("pages left without an answer: their places come free after five minutes, at the dearest cost; when that is the day's money, the day is over", async () => {
  for (const [answered, code, day] of [[1, 202, [16, 1, 14, 800 + 14 * 12000]], [0, "onepage_day", [15, 0, 15, 180000]]]) {
    const w = world(), ids = await leave(w, 15);
    if (answered) await w.made(ids[0], { ok: true, micro: 800, words: "c2VhbGVk" });
    w.setNow(NOW0 + OPEN_MS - 1000);
    if (!answered) assert.deepEqual([(await w.send()).data.code, w.day().failed], ["onepage_busy", 0], "not before");
    w.setNow(NOW0 + OPEN_MS + 1000);
    const r = await w.send();
    assert.deepEqual([r.data.code || r.status, w.day().taken, w.day().made, w.day().failed, w.day().micro], [code, ...day]);
    assert.ok(money(w) <= 190000);
    assert.equal(w.keys().filter((k) => k.endsWith("/cuts")).length, answered, "a task that has not begun yet finds nothing to pay for");
  }
});

test("a page given back stays given back: words that come too late are not handed out, whoever closed it", async () => {
  for (const by of ["the next visitor", "its own question"]) {
    const w = world(), ids = await leave(w, 15);
    for (const id of ids.slice(1)) await w.made(id, { ok: true, micro: 800, words: "c2VhbGVk" });
    if (by === "the next visitor") { w.setNow(NOW0 + OPEN_MS + 1000); assert.equal((await w.send()).status, 202); }
    else { w.setNow(Date.now() + GIVE_UP_MS + 5000); assert.equal((await w.call("GET", `/api/onepage/${ids[0]}`)).data.state, "failed"); }
    const before = [w.day().made, w.day().failed, w.day().micro];
    assert.equal(before[1], 1);
    await w.made(ids[0], { ok: true, micro: 900, words: "c2VhbGVk" });
    for (let i = 0; i < 2; i++) assert.deepEqual((await w.call("GET", `/api/onepage/${ids[0]}`)).data, { state: "failed" }, by);
    assert.deepEqual([w.day().made, w.day().failed, w.day().micro], before, "nothing more is counted or paid");
  }
});

test("many come at the same moment to 15 finished pages: each is closed once, the day's money holds, and a database that does not list them says busy", async () => {
  const w = world(), ids = await leave(w, 15);
  for (const id of ids) await w.made(id, { ok: true, micro: 800, words: "c2VhbGVk" });
  const all = await Promise.all(Array.from({ length: 40 }, (_, i) => w.send({ ip: `203.0.113.${100 + i}` }))), begun = all.filter((r) => r.status === 202).length;
  assert.ok(all.every((r) => r.status === 202 || r.data.code === "onepage_busy"));
  assert.deepEqual([begun, w.day().taken, w.day().made, w.day().failed, w.day().micro], [14, 29, 15, 0, 12000]);
  assert.ok(money(w) <= 190000);
  const x = world(), n = LOGS.length;
  await leave(x, 15);
  x.supa.failGet = (t) => t === "onepage_runs";
  assert.deepEqual([(await x.send()).data.code, x.day().taken, LOGS.slice(n).some((l) => /onepage places not looked at/.test(l))], ["onepage_busy", 15, true]);
});

// ---------------------------------------------------------------- what is stored and sent
test("stored: the sealed cut-outs; sent: number and envelope; the network only as a hash of its own", async () => {
  const w = world(), r = await w.send();
  assert.deepEqual([r.status, r.data], [202, { id: r.id }]);
  assert.deepEqual(w.keys(), [`in/one/${r.id}/cuts`]);
  assert.deepEqual(w.r2.objects.get(`in/one/${r.id}/cuts`).bytes, CUTS);
  const t = JSON.parse(w.asked(START)[0].init.body);
  assert.deepEqual(Object.keys(t).sort(), ["action", "envelope", "job", "user"]);
  assert.deepEqual([t.action, t.user, t.job, t.envelope.job], ["onepage", "onepage", r.id, r.id]);
  const row = w.supa.tables.onepage_runs[0];
  assert.match(row.net, /^[0-9a-f]{64}$/);
  assert.notEqual(row.net, createHash("sha256").update(IP).digest("hex"));
  assert.ok(!JSON.stringify([w.supa.tables, t]).includes(IP), "the address is nowhere");
});

test("a processor that clearly refuses: its cut-outs go; for a fault of ours the visitor's count stays as it was, a made-up envelope is a failed page", async () => {
  for (const [status, codes, rows] of [[500, Array(9).fill("onepage_busy"), 0], [401, Array(9).fill("onepage_busy"), 0], [400, [...Array(6).fill("onepage_busy"), ...Array(3).fill("onepage_failing")], 6]]) {
    const w = world({ modal: () => Response.json({ ok: false, code: "no" }, { status }) }), got = [];
    for (let i = 0; i < 9; i++) got.push((await w.send()).data.code);
    assert.deepEqual(got, codes);
    assert.deepEqual([w.supa.tables.onepage_runs.length, w.day().failed, w.keys().length], [rows, got.filter((c) => c === "onepage_busy").length, 0]);
    w.st.modal = () => Response.json({ ok: true, call: "fc-1" });
    assert.equal((await w.send()).data.code, status === 400 ? "onepage_failing" : undefined, "and when it works again");
  }
});

test("a processor whose answer is lost: the page waits for it as if it had begun", async () => {
  const w = world({ modal: () => { throw new Error("reset"); } }), r = await w.send();
  assert.deepEqual([r.status, w.day().taken, w.keys().length], [202, 1, 1]);
  assert.equal((await w.call("GET", `/api/onepage/${r.id}`)).data.state, "working");
});

test("a store that does not take the cut-outs: given back, nothing sent", async () => {
  const w = world();
  w.r2.put = async () => { throw new Error("R2 down"); };
  assert.deepEqual([(await w.send()).data.code, w.supa.tables.onepage_runs.length, w.asked(START).length], ["onepage_busy", 0, 0]);
});

// ---------------------------------------------------------------- the answer
test("working, then the sealed words, as often as asked; counted once with what it cost; then they go", async () => {
  const w = world(), { id } = await w.send(), ask = () => w.call("GET", `/api/onepage/${id}`, { origin: ORIGIN });
  assert.deepEqual((await ask()).data, { state: "working" });
  await w.made(id);
  for (let i = 0; i < 3; i++) assert.deepEqual((await ask()).data, { state: "done", words: "c2VhbGVk" });
  assert.deepEqual([w.day().made, w.day().failed, w.day().micro], [1, 0, 1900]);
  assert.equal((await w.call("DELETE", `/api/onepage/${id}`)).status, 200);
  assert.deepEqual([w.keys().length, (await ask()).data.state], [0, "failed"]);
  assert.deepEqual([w.day().made, w.day().failed], [1, 0], "still counted once");
});

test("a failed page is given back to the visitor; an answer that is none is a failure", async () => {
  for (const out of [{ ok: false, micro: 700 }, "not json", { ok: true, micro: 700 }, { ok: true, micro: 700, words: "<b>" }, { ok: "true", words: "abc", micro: -4 }]) {
    const w = world();
    for (let i = 0; i < 2; i++) await w.send();
    const { id } = await w.send();
    assert.equal((await w.send()).data.code, "onepage_visitor");
    await w.made(id, out);
    assert.deepEqual((await w.call("GET", `/api/onepage/${id}`)).data, { state: "failed" });
    assert.equal((await w.send()).status, 202, "one more page");
    assert.deepEqual([w.day().failed, w.day().made, w.day().micro], [1, 0, out.micro > 0 ? 700 : 12000], "a cost nobody knows is the dearest");
  }
});

test("a page nobody answers: failed after a while; an unknown number: failed at once; a page at work can not be deleted", async () => {
  const w = world(), { id } = await w.send();
  await w.call("DELETE", `/api/onepage/${id}`);
  assert.equal(w.keys().length, 1);
  w.setNow(Date.now() + GIVE_UP_MS + 5000);                       // (not NOW0: the cut-outs lie there since this moment, and a busy computer took seconds to get here)
  assert.deepEqual((await w.call("GET", `/api/onepage/${id}`)).data, { state: "failed" });
  assert.deepEqual([w.keys().length, w.day().failed, w.day().micro], [0, 1, 12000]);
  assert.deepEqual((await w.call("GET", `/api/onepage/${newId()}`)).data, { state: "failed" });
  assert.equal(w.day().failed, 1);
});

test("the answer written between the two looks is found", async () => {
  const w = world(), { id } = await w.send(), head = w.r2.head.bind(w.r2);
  w.r2.head = async (k) => { await w.made(id); return head(k); };
  assert.equal((await w.call("GET", `/api/onepage/${id}`)).data.state, "done");
});

// ---------------------------------------------------------------- the clean-up
test("the hourly clean-up: files nobody fetched go and count, a fresh page stays; rows after 24 hours", async () => {
  const w = world(), a = await w.send(), b = await w.send(), c = await w.send();
  await w.made(a.id);
  const later = NOW0 + LEFT_MS + 60000;
  w.r2.objects.get(`${PREFIX}${c.id}/cuts`).uploaded = new Date(later - 1000);
  w.setNow(later);
  const deps = { store: w.store, ledger: w.ledger, now: w.now };
  assert.deepEqual(await clean(w.env, deps), { files: 2, stuck: 0, runs: 0 });
  assert.deepEqual(w.keys(), [`${PREFIX}${c.id}/cuts`]);
  assert.deepEqual([w.day().made, w.day().failed, w.day().micro], [1, 1, 13900]);
  assert.equal(b.status, 202);
  w.setNow(NOW0 + 25 * 3600000);
  assert.deepEqual(await clean(w.env, deps), { files: 1, stuck: 0, runs: 3 });
  assert.equal(w.supa.tables.onepage_runs.length, 0, "no hash is left");
});

test("the clean-up on a database without the tool: quiet while it is off, an alarm line while it is on; the hourly job runs it", async () => {
  for (const [env, alarm] of [[{ ONEPAGE_PER_DAY: "0" }, 0], [{}, 1]]) {
    const w = world({ env }), n = LOGS.length;
    w.supa.noOnepage = true;
    assert.equal(await clean(w.env, { store: w.store, ledger: w.ledger, now: w.now }), null);
    assert.equal(LOGS.slice(n).filter((l) => /alarm: onepage functions missing/.test(l)).length, alarm);
  }
  const w = world(), { id } = await w.send();
  await w.made(id);
  w.setNow(NOW0 + LEFT_MS + 60000);
  await hourlyJob(w.env, { fetch: w.fetch, now: w.now, info: KEYED, sleep: async () => {} }).catch(() => {});
  assert.deepEqual([w.keys().length, w.day().made], [0, 1]);
});

// ---------------------------------------------------------------- the check frame, the logs
test("the check frame: its own action, only our page may show it, off while the tool is off", async () => {
  const r = await world().call("GET", "/api/onepage/check?lang=en&theme=dark&origin=" + encodeURIComponent(ORIGIN), { origin: "" });
  assert.equal(r.status, 200);
  assert.match(r.headers.get("Content-Security-Policy"), new RegExp(`frame-ancestors ${ORIGIN}`));
  assert.ok(r.headers.get("Content-Security-Policy").includes("sha256-" + createHash("sha256").update(OP_JS).digest("base64")));
  assert.match(OP_JS, /action: "onepage"/);
  assert.ok(r.text.includes(`data-sitekey="${ON.TURNSTILE_SITEKEY}"`) && !r.text.includes(ON.TURNSTILE_SECRET));
  assert.equal((await world({ env: { ONEPAGE_PER_DAY: "0" } }).call("GET", "/api/onepage/check", { origin: "" })).status, 503);
});

test("no address, token, secret or stored word in any log line", () => {
  assert.ok(LOGS.length > 0);
  for (const bad of [IP, "198.51.100.", "203.0.113.", "2001:db8", TOKEN, ON.TURNSTILE_SECRET, ON.FREE_GUARD_KEY, "c2VhbGVk"]) assert.ok(!LOGS.some((l) => l.includes(bad)), bad);
});
