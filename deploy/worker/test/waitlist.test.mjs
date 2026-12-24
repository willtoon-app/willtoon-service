// SPDX-License-Identifier: AGPL-3.0-only
// The opening alert (src/waitlist.js, schema.sql "the opening alert" through the fake database): GET /api/info's
// features.waitlist, POST /api/waitlist's every refusal (the switch, the settings, the origin, the body, the fields, the
// 14+ box), Turnstile's siteverify on this server (its form, action, hostname, unreachable), the limits per network and
// per address, the same answer for a new, a waiting and a confirmed address (and the mail after the answer), the
// confirmation mail (Resend's request, its links, the hashes kept instead of the tokens), a failed mail, the two link
// pages (a GET changes nothing; the POST; a mail program's one-click; asked twice; every mail's links working until the
// row goes), the daily clean-up's ages, the opening mail's sender (deploy/tools/waitlist_opening.mjs: confirmed rows
// only, the Korean hours, "(광고)", the remove link and the seller lines it needs, at most once, a refused mail given back
// once at the end, a stop on a refused key or quota, Ctrl-C, the Idempotency-Key), 404 after the opening and the
// confirmation link then (it deletes the row), the check frame, and no address or token in any log line.
// Fake fetch only: no call leaves this process. Made-up addresses.
import "../testlib/webcrypto.mjs";
import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { makeApp, dailyJob } from "../src/index.js";
import { WL_JS, LINK_RE, waitlistDaily } from "../src/waitlist.js";
import { kstTime } from "../src/waitlist_mail.js";
import { Ledger } from "../src/ledger.js";
import { FakeLimiter, FakeSupabase, FakeR2 } from "../testlib/fakes.mjs";
import { INFO, ORIGIN, SUPA } from "../testlib/world.mjs";
import { runOpening, koWindow } from "../../tools/waitlist_opening.mjs";
import * as opener from "../../tools/waitlist_opening.mjs";

const LOGS = [];
for (const k of ["log", "error", "warn", "info", "debug"]) console[k] = (...a) => { LOGS.push(a.map((x) => String(x)).join(" ")); };

const HOST = "api.example.test";
const API = `https://${HOST}`;
const SITEVERIFY = "https://challenges.cloudflare.com/turnstile/v0/siteverify";
const RESEND = "https://api.resend.com/emails";
const NOW0 = Date.UTC(2026, 11, 18, 12, 40, 0);   // 21:40 Korean time
const ON = { TURNSTILE_SITEKEY: "0x4AAAAAAtestsitekey", TURNSTILE_SECRET: "0x4AAAAAAtestsecretZZ", RESEND_API_KEY: "re_testkeyZZ",
  WAITLIST_FROM: "Willtoon <hello@willtoon.example>", CONTACT_TO: "contact@willtoon.example" };
const SOON = { ...INFO, features: { ...INFO.features, opening_soon: true } };
const EMAIL = "ZZ.Reader@Example.test", LOWER = "zz.reader@example.test", TOKEN = "ZZTS-0.abc_DEF";
const GOOD = { email: EMAIL, lang: "ko", age14: true, turnstile: TOKEN };
const sha = (s) => createHash("sha256").update(s).digest("hex");

function world({ env = ON, info = SOON, verify, resend, netLimit = 1000, ipLimit = 1000 } = {}) {
  const supa = new FakeSupabase();
  let now = NOW0;
  supa.now = () => now;
  const calls = [];
  const st = {
    verify: verify || (() => ({ success: true, action: "waitlist", hostname: HOST })),
    resend: resend || (() => new Response(JSON.stringify({ id: "made-up-id" }), { status: 200 })),
  };
  const fetch = async (url, init = {}) => {
    const u = String(url);
    calls.push({ url: u, init });
    if (u === SITEVERIFY) {
      const v = await st.verify(init);
      if (v instanceof Error) throw v;
      return v instanceof Response ? v : new Response(JSON.stringify(v), { status: 200 });
    }
    if (u === RESEND) return st.resend(init);
    if (u.startsWith(`${SUPA}/rest/v1/`)) return supa.handle(u, init);
    throw new Error(`unexpected fetch ${u}`);
  };
  const full = { BUCKET: new FakeR2(), RATE_API: new FakeLimiter(1000), RATE_TASKS: new FakeLimiter(1000), RATE_IP: new FakeLimiter(ipLimit),
    RATE_WAITLIST: new FakeLimiter(netLimit), SUPABASE_URL: SUPA, SUPABASE_SERVICE_KEY: "eyJ.test.service", ALLOWED_ORIGINS: ORIGIN, ...env };
  for (const k of Object.keys(full)) if (full[k] === undefined) delete full[k];
  const handle = makeApp({ fetch, now: () => now, info });
  async function call(method, path, { body, raw, headers = {}, ip = "203.0.113.7", origin = ORIGIN, wait = true } = {}) {
    const h = { ...headers };
    if (origin) h.Origin = origin;
    if (ip) h["CF-Connecting-IP"] = ip;
    let b = raw;
    if (raw === undefined && body !== undefined) { b = JSON.stringify(body); h["Content-Type"] = "application/json"; }
    const later = [];
    const resp = await handle(new Request(`${API}${path}`, { method, headers: h, body: b }), full, { waitUntil: (p) => later.push(p) });
    if (wait) await Promise.all(later);
    const text = await resp.text();
    let data = text;
    try { data = JSON.parse(text); } catch (e) { /* a page */ }
    return { status: resp.status, data, text, headers: resp.headers, later };
  }
  const mails = () => calls.filter((c) => c.url === RESEND).map((c) => ({ ...JSON.parse(c.init.body), auth: c.init.headers.Authorization,
    idem: c.init.headers["Idempotency-Key"] }));
  const rows = () => supa.tables.waitlist;
  const links = () => supa.tables.waitlist_links;
  return { supa, calls, st, env: full, call, mails, rows, links, fetch, setNow: (t) => { now = t; }, now: () => now };
}
/** A row as the database holds it, with one confirmation link and one remove link (tokens as given). */
function addRow(w, email, o = {}, ct = "", ut = "") {
  w.supa.tables.waitlist.push({ email, lang: "en", created: new Date(NOW0).toISOString(), confirmed_at: null, opening_sent_at: null,
    mail_at: null, mails: 1, ...o });
  if (ct) w.supa.tables.waitlist_links.push({ hash: sha(ct), email, kind: "confirm" });
  if (ut) w.supa.tables.waitlist_links.push({ hash: sha(ut), email, kind: "remove" });
}
const join = (w, body = GOOD, o = {}) => w.call("POST", "/api/waitlist", { body, ...o });
const tokenIn = (html, kind) => new RegExp(`/api/waitlist/${kind}\\?t=([A-Za-z0-9_-]{43})&amp;l=`).exec(html)?.[1];
const form = (o) => new URLSearchParams(o).toString();
const FORM = { "Content-Type": "application/x-www-form-urlencoded" };

// ---------------------------------------------------------------- /api/info, the switch, the settings
test("info: features.waitlist only while opening soon and with every setting; no secret in it", async () => {
  assert.equal((await world().call("GET", "/api/info")).data.features.waitlist, true);
  assert.equal((await world({ info: INFO }).call("GET", "/api/info")).data.features.waitlist, undefined, "not opening soon");
  for (const miss of ["TURNSTILE_SITEKEY", "TURNSTILE_SECRET", "RESEND_API_KEY", "WAITLIST_FROM", "CONTACT_TO", "RATE_WAITLIST", "SUPABASE_SERVICE_KEY"]) {
    const w = world({ env: { ...ON, [miss]: undefined } });
    if (miss === "RATE_WAITLIST" || miss === "SUPABASE_SERVICE_KEY") delete w.env[miss];
    assert.equal((await w.call("GET", "/api/info")).data.features.waitlist, undefined, `without ${miss}`);
    if (miss !== "SUPABASE_SERVICE_KEY") assert.equal((await join(w)).data.code, "waitlist_off", `without ${miss}: 503 waitlist_off`);
  }
  for (const bad of ["Willtoon hello@willtoon.example", "Will<toon> <a@b.example>", "nobody", "YOUR-SENDER"])
    assert.equal((await world({ env: { ...ON, WAITLIST_FROM: bad } }).call("GET", "/api/info")).data.features.waitlist, undefined, bad);
  const text = JSON.stringify((await world().call("GET", "/api/info")).data);
  assert.ok(!text.includes("testsecret") && !text.includes("re_testkey"));
});

test("not opening soon (after the opening): the sign-up and its frame are 404; the link pages still work", async () => {
  const w = world({ info: INFO });
  const r = await join(w);
  assert.equal(r.status, 404);
  assert.equal((await w.call("GET", `/api/waitlist/check?origin=${encodeURIComponent(ORIGIN)}`)).status, 404);
  assert.equal(w.calls.length, 0, "no siteverify, no database, no mail");
  // a row from before the opening: its remove link works
  addRow(w, LOWER, { confirmed_at: new Date(NOW0).toISOString() }, "c".repeat(43), "u".repeat(43));
  const p = await w.call("POST", "/api/waitlist/unsubscribe", { raw: form({ t: "u".repeat(43), l: "en" }), headers: FORM, origin: "" });
  assert.equal(p.status, 200);
  assert.equal(w.rows().length, 0);
  assert.equal(w.links().length, 0, "its links went with it");
});

test("after the opening the confirmation link confirms nothing: its page says Willtoon is open; its button deletes the row", async () => {
  for (const confirmed of [false, true]) {
    const w = world({ info: INFO });
    addRow(w, LOWER, { lang: "ko", confirmed_at: confirmed ? new Date(NOW0).toISOString() : null }, "c".repeat(43), "u".repeat(43));
    const g = await w.call("GET", `/api/waitlist/confirm?t=${"c".repeat(43)}&l=ko`, { origin: "" });
    assert.equal(g.status, 200);
    assert.ok(g.text.includes("<h1>Willtoon이 오픈했어요</h1>") && g.text.includes("app.example.test에서 Willtoon을 이용하실 수 있어요"), "the open page");
    assert.ok(g.text.includes('<form method="post" action="/api/waitlist/confirm">') && g.text.includes(">주소 삭제하기</button>"));
    assert.ok(g.text.includes('<a href="https://app.example.test/">'), "the site's link");
    assert.ok(!g.text.includes("신청 확인하기"), "no confirm button");
    assert.equal(w.rows().length, 1, "the GET changed nothing");
    const p = await w.call("POST", "/api/waitlist/confirm", { raw: form({ t: "c".repeat(43), l: "ko" }), headers: FORM, origin: "null" });
    assert.equal(p.status, 200);
    assert.ok(p.text.includes("<h1>Willtoon이 오픈했어요</h1>") && p.text.includes("이 주소는 명단에 없으며"), "the done page");
    assert.deepEqual([w.rows().length, w.links().length], [0, 0], `confirmed ${confirmed}: the row and its links are gone`);
    // asked again (or an unknown token): the same page, nothing else
    const again = await w.call("POST", "/api/waitlist/confirm", { raw: form({ t: "c".repeat(43), l: "en" }), headers: FORM, origin: "" });
    assert.ok(again.text.includes("<h1>Willtoon is open now</h1>") && again.text.includes("You can use Willtoon at app.example.test now."));
  }
  // while opening soon the same link confirms (the switch is GET /api/info's opening_soon)
  const s = world();
  addRow(s, LOWER, {}, "c".repeat(43), "u".repeat(43));
  await s.call("POST", "/api/waitlist/confirm", { raw: form({ t: "c".repeat(43), l: "en" }), headers: FORM, origin: "" });
  assert.ok(s.rows()[0].confirmed_at);
});

// ---------------------------------------------------------------- refusals before the check
test("sign-up refusals: origin, method, body, fields, the 14+ box; none reaches siteverify, the database or a mail", async () => {
  const w = world();
  assert.equal((await join(w, GOOD, { origin: "" })).data.code, "origin_refused");
  assert.equal((await join(w, GOOD, { origin: "https://evil.example" })).data.code, "origin_refused");
  assert.equal((await w.call("GET", "/api/waitlist")).status, 405);
  assert.equal((await w.call("POST", "/api/waitlist", { raw: "{not json" })).data.code, "bad_json");
  assert.equal((await w.call("POST", "/api/waitlist", { raw: JSON.stringify({ ...GOOD, pad: "x".repeat(5000) }) })).status, 413);
  for (const email of ["", "no-at-sign", "a@b", "two@a.example, three@b.example", "x@y.example\r\nBcc: z@w.example", 42, null])
    assert.equal((await join(w, { ...GOOD, email })).data.code, "waitlist_bad_email", JSON.stringify(email));
  for (const age14 of [undefined, false, "true", 1, null])
    assert.equal((await join(w, { ...GOOD, age14 })).data.code, "waitlist_age", `age14 ${JSON.stringify(age14)}`);
  for (const turnstile of [undefined, "", "a b", "x".repeat(2049)])
    assert.equal((await join(w, { ...GOOD, turnstile })).data.code, "waitlist_no_check");
  assert.equal(w.calls.length, 0);
  assert.equal(w.rows().length, 0);
});

// ---------------------------------------------------------------- Turnstile on this server
test("Turnstile: siteverify gets the secret, the token and the client's address; a wrong answer is refused, no row, no mail", async () => {
  const w = world();
  assert.equal((await join(w, GOOD, { ip: "2001:db8:1:2:3:4:5:6" })).status, 200);
  const v = new URLSearchParams(w.calls.find((c) => c.url === SITEVERIFY).init.body);
  assert.deepEqual([v.get("secret"), v.get("response"), v.get("remoteip")], [ON.TURNSTILE_SECRET, TOKEN, "2001:db8:1:2:3:4:5:6"]);
  for (const [name, ans, code, status] of [
    ["failed", { success: false, "error-codes": ["invalid-input-response"] }, "waitlist_check_failed", 403],
    ["another widget's action (the contact box)", { success: true, action: "contact", hostname: HOST }, "waitlist_check_failed", 403],
    ["the sign-in's action", { success: true, action: "signin", hostname: HOST }, "waitlist_check_failed", 403],
    ["another host", { success: true, action: "waitlist", hostname: "evil.example" }, "waitlist_check_failed", 403],
    ["unreachable", new Error("network"), "waitlist_check_unavailable", 503],
    ["a 500", new Response("x", { status: 500 }), "waitlist_check_unavailable", 503],
  ]) {
    const x = world({ verify: () => ans });
    const r = await join(x);
    assert.deepEqual([r.status, r.data.code], [status, code], name);
    assert.equal(x.rows().length, 0, `${name}: no row`);
    assert.equal(x.mails().length, 0, `${name}: no mail`);
  }
});

// ---------------------------------------------------------------- the sign-up and its mail
test("a sign-up: one row (lower case, the mail's language, hashes only) and one confirmation mail with both links", async () => {
  const w = world();
  const r = await join(w);
  assert.deepEqual([r.status, r.data], [200, { ok: true, code: "waitlist_ok" }]);
  assert.equal(r.headers.get("Access-Control-Allow-Origin"), ORIGIN);
  assert.equal(r.headers.get("Cache-Control"), "no-store");
  const [row] = w.rows();
  assert.equal(w.rows().length, 1);
  assert.deepEqual([row.email, row.lang, row.mails, row.confirmed_at, row.opening_sent_at], [LOWER, "ko", 1, null, null]);
  const [m] = w.mails();
  assert.equal(w.mails().length, 1);
  assert.equal(m.auth, `Bearer ${ON.RESEND_API_KEY}`);
  assert.deepEqual([m.from, m.to, m.reply_to], [ON.WAITLIST_FROM, [LOWER], ON.CONTACT_TO]);
  assert.equal(m.subject, "[Willtoon] 오픈 알림 신청을 확인해 주세요");
  const ct = tokenIn(m.html, "confirm"), ut = tokenIn(m.html, "unsubscribe");
  assert.ok(LINK_RE.test(ct) && LINK_RE.test(ut) && ct !== ut);
  assert.deepEqual(w.links(), [{ hash: sha(ct), email: LOWER, kind: "confirm" }, { hash: sha(ut), email: LOWER, kind: "remove" }]);
  const stored = JSON.stringify([w.rows(), w.links()]);
  assert.ok(!stored.includes(ct) && !stored.includes(ut), "the tokens are not stored");
  assert.ok(m.html.includes(`${API}/api/waitlist/confirm?t=${ct}&amp;l=ko`) && m.text.includes(`${API}/api/waitlist/confirm?t=${ct}&l=ko`));
  assert.equal(m.headers["List-Unsubscribe"], `<${API}/api/waitlist/unsubscribe?t=${ut}&l=ko>`);
  assert.equal(m.headers["List-Unsubscribe-Post"], "List-Unsubscribe=One-Click");
  // the sender, the sign-up time and the result
  assert.ok(m.html.includes("보낸 곳: Willtoon (contact@willtoon.example)"));
  assert.ok(m.html.includes(`신청(수신 동의) 일시: ${kstTime(NOW0, "ko")}`) && kstTime(NOW0, "ko") === "2026년 12월 18일 21:40 (한국 시간)");
  assert.ok(m.html.includes("처리 결과: 확인 대기 중"));
  assert.ok(m.html.includes("app.example.test의 ‘곧 오픈’ 팝업"), "the page's host");
  assert.ok(!/<script|<img|https?:\/\/(?!api\.example\.test)[^"]*"/.test(m.html.replace(/xmlns|w3\.org/g, "")), "no image, no script, no other link");
});

test("the mail's language: en / ko / ja as asked; every other language English", async () => {
  for (const [lang, subject] of [["en", "Confirm your Willtoon opening alert"], ["ja", "【Willtoon】オープン通知の登録をご確認ください"],
    ["ko", "[Willtoon] 오픈 알림 신청을 확인해 주세요"], ["de", "Confirm your Willtoon opening alert"], [undefined, "Confirm your Willtoon opening alert"]]) {
    const w = world();
    await join(w, { ...GOOD, lang });
    assert.equal(w.mails()[0].subject, subject, String(lang));
    assert.equal(w.rows()[0].lang, ["ko", "ja"].includes(lang) ? lang : "en");
  }
  const w = world();
  await join(w, { ...GOOD, lang: "en" });
  assert.ok(w.mails()[0].html.includes("Signed up: 18 December 2026, 21:40 (KST)"));
});

test("the same answer for a new, a waiting and a confirmed address; a mail only where one is due (gap 10 min, 3 at most)", async () => {
  const w = world();
  const shape = (r) => JSON.stringify([r.status, r.data, r.headers.get("Cache-Control"), r.headers.get("Content-Type")]);
  const first = await join(w);
  const again = await join(w, { ...GOOD, email: LOWER });
  assert.equal(shape(again), shape(first));
  assert.equal(w.mails().length, 1, "waiting, within 10 minutes: no second mail");
  w.setNow(NOW0 + 11 * 60000);
  const old = tokenIn(w.mails()[0].html, "confirm");
  assert.equal(shape(await join(w)), shape(first));
  assert.equal(w.mails().length, 2, "after 10 minutes: one more, with new links");
  const fresh = tokenIn(w.mails()[1].html, "confirm");
  assert.notEqual(fresh, old);
  assert.deepEqual(w.links().filter((l) => l.kind === "confirm").map((l) => l.hash), [sha(old), sha(fresh)], "the older mail's link is kept");
  w.setNow(NOW0 + 22 * 60000);
  await join(w);
  w.setNow(NOW0 + 33 * 60000);
  assert.equal(shape(await join(w)), shape(first));
  assert.equal(w.mails().length, 3, "three mails at most");
  const last = tokenIn(w.mails()[2].html, "confirm");
  await w.call("POST", "/api/waitlist/confirm", { raw: form({ t: last, l: "ko" }), headers: FORM, origin: "" });
  w.setNow(NOW0 + 3 * 3600000);
  assert.equal(shape(await join(w)), shape(first), "confirmed: the same answer");
  assert.equal(w.mails().length, 3, "confirmed: no mail");
  assert.equal(w.rows().length, 1);
  // confirmed after its first mail: later sign-ups (past the gap) mail nothing and keep the row's links
  const x = world();
  await join(x);
  const ct = tokenIn(x.mails()[0].html, "confirm");
  await x.call("POST", "/api/waitlist/confirm", { raw: form({ t: ct, l: "ko" }), headers: FORM, origin: "" });
  const before = JSON.stringify([x.rows(), x.links()]);
  x.setNow(NOW0 + 2 * 3600000);
  assert.equal(shape(await join(x, { ...GOOD, lang: "en" })), shape(first));
  assert.equal(x.mails().length, 1, "a confirmed address gets no second mail");
  assert.equal(JSON.stringify([x.rows(), x.links()]), before, "and its row and links are untouched");
});

test("every mail's links keep working until the row goes: an older mail's remove and confirmation links after a second mail", async () => {
  const w = world();
  await join(w);
  w.setNow(NOW0 + 11 * 60000);
  await join(w);
  assert.equal(w.mails().length, 2);
  const [c1, u1] = [tokenIn(w.mails()[0].html, "confirm"), tokenIn(w.mails()[0].html, "unsubscribe")];
  const c2 = tokenIn(w.mails()[1].html, "confirm");
  // the first mail's confirmation link confirms; the second's then says "already"
  assert.ok((await w.call("POST", "/api/waitlist/confirm", { raw: form({ t: c1, l: "ko" }), headers: FORM, origin: "" })).text.includes("신청이 완료됐어요"));
  assert.ok((await w.call("POST", "/api/waitlist/confirm", { raw: form({ t: c2, l: "ko" }), headers: FORM, origin: "" })).text.includes("이미 확인된 주소예요"));
  // the first mail's remove link deletes the row (confirmed with the second mail's link or not)
  const p = await w.call("POST", "/api/waitlist/unsubscribe", { raw: form({ t: u1, l: "ko" }), headers: FORM, origin: "" });
  assert.ok(p.text.includes("주소를 삭제했어요"));
  assert.deepEqual([w.rows().length, w.links().length], [0, 0], "the row and all four links are gone");
  // unknown = the row is gone: every link of both mails
  assert.ok((await w.call("POST", "/api/waitlist/confirm", { raw: form({ t: c2, l: "en" }), headers: FORM, origin: "" })).text.includes("This link is no longer valid"));
  // a mail program's one-click on the second mail's remove link: the same page, nothing to delete
  const u2 = tokenIn(w.mails()[1].html, "unsubscribe");
  assert.equal((await w.call("POST", `/api/waitlist/unsubscribe?t=${u2}&l=en`, { raw: "List-Unsubscribe=One-Click", headers: FORM, origin: "" })).status, 200);
});

test("a second confirmation mail that fails: its count is given back; the first mail's links keep working", async () => {
  let fail = false;
  const w = world({ resend: () => (fail ? new Response(JSON.stringify({ name: "internal_server_error" }), { status: 500 }) : new Response("{}", { status: 200 })) });
  await join(w);
  w.setNow(NOW0 + 11 * 60000);
  fail = true;
  await join(w);
  assert.equal(w.mails().length, 2);
  assert.deepEqual([w.rows()[0].mails, w.rows()[0].mail_at], [1, null], "count given back, the gap cleared");
  const c1 = tokenIn(w.mails()[0].html, "confirm");
  assert.ok((await w.call("POST", "/api/waitlist/confirm", { raw: form({ t: c1, l: "ko" }), headers: FORM, origin: "" })).text.includes("신청이 완료됐어요"),
    "the delivered mail's confirmation link confirms");
  const u1 = tokenIn(w.mails()[0].html, "unsubscribe");
  await w.call("POST", "/api/waitlist/unsubscribe", { raw: form({ t: u1, l: "ko" }), headers: FORM, origin: "" });
  assert.equal(w.rows().length, 0, "the delivered mail's remove link deletes the row");
  // a give-back naming a confirmation link of another row changes nothing
  const x = world();
  await join(x);
  await join(x, { ...GOOD, email: "other@example.test" }, { ip: "198.51.100.9" });
  const ledger = new Ledger(x.env, x.fetch);
  await ledger.waitlistMailFailed("other@example.test", sha(tokenIn(x.mails()[0].html, "confirm")));
  assert.equal(x.rows().length, 2);
});

test("the mail goes after the answer (ctx.waitUntil): the answer does not wait for the mail", async () => {
  let release;
  const gate = new Promise((r) => { release = r; });
  const w = world({ resend: async () => { await gate; return new Response("{}", { status: 200 }); } });
  const r = await join(w, GOOD, { wait: false });
  assert.equal(r.status, 200);
  assert.equal(r.later.length, 1, "the mail is still on its way");
  release();
  await Promise.all(r.later);
  assert.equal(w.mails().length, 1);
});

test("a mail the service refuses: its row goes (nothing reached the address), so the next sign-up mails at once; logs say no address", async () => {
  let fail = true;
  const w = world({ resend: () => (fail ? new Response(JSON.stringify({ name: "validation_error", message: `bad ${LOWER}` }), { status: 422 })
    : new Response("{}", { status: 200 })) });
  LOGS.length = 0;
  assert.equal((await join(w)).status, 200, "the same answer");
  assert.equal(w.rows().length, 0);
  assert.ok(LOGS.some((l) => l.includes("waitlist mail failed 422 validation_error")));
  fail = false;
  await join(w);
  assert.equal(w.rows().length, 1);
  assert.equal(w.mails().length, 2);
  for (const l of LOGS) assert.ok(!/zz\.reader|example\.test|re_test|testsecret/i.test(l), l);
});

test("limits: per network (an IPv6 /64 is one), then per address (from any network); no address in a limiter key", async () => {
  const w = world({ netLimit: 2 });
  assert.equal((await join(w, { ...GOOD, email: "a1@example.test" }, { ip: "2001:db8:1:2::1" })).status, 200);
  const r = await join(w, { ...GOOD, email: "a2@example.test" }, { ip: "2001:db8:1:2::ffff" });
  assert.equal(r.status, 200);
  assert.equal((await join(w, { ...GOOD, email: "a3@example.test" }, { ip: "2001:db8:1:2:aaaa::9" })).data.code, "rate_limited_waitlist");
  // the address's own key: two more tries from two other networks
  const x = world({ netLimit: 2 });
  await join(x, GOOD, { ip: "198.51.100.1" });
  await join(x, GOOD, { ip: "198.51.100.2" });
  assert.equal((await join(x, GOOD, { ip: "198.51.100.3" })).data.code, "rate_limited_waitlist");
  const keys = [...x.env.RATE_WAITLIST.counts.keys()];
  assert.ok(keys.some((k) => /^wl-mail:[0-9a-f]{32}$/.test(k)) && keys.every((k) => !k.includes("zz") && !k.includes("@")), keys.join(" "));
});

test("the per-address limit counts a mailbox's +tag and Gmail dot spellings as one; rows and mails keep the typed address", async () => {
  const w = world({ netLimit: 3 });
  const typed = ["zz.reader+1@gmail.com", "zzreader+2@googlemail.com", "z.z.reader@gmail.com", "zzreader+4@gmail.com"];
  const codes = [];
  for (const [k, email] of typed.entries()) codes.push((await join(w, { ...GOOD, email }, { ip: `198.51.100.${k + 1}` })).data.code);
  assert.deepEqual(codes, ["waitlist_ok", "waitlist_ok", "waitlist_ok", "rate_limited_waitlist"], "one mailbox: 3 a minute from any network");
  assert.deepEqual(w.rows().map((r) => r.email).sort(), typed.slice(0, 3).sort(), "each row keeps the address as typed");
  assert.deepEqual(w.mails().map((m) => m.to[0]).sort(), typed.slice(0, 3).sort(), "each mail goes to the address as typed");
  assert.ok(w.env.RATE_WAITLIST.counts.has(`wl-mail:${sha("zzreader@gmail.com").slice(0, 32)}`), "the key: the mailbox's hash");
  // another mailbox at the same provider: its own key
  assert.equal((await join(w, { ...GOOD, email: "zz.other+1@gmail.com" }, { ip: "198.51.100.9" })).data.code, "waitlist_ok");
  // elsewhere a "+" may be a mailbox of its own: two keys
  const x = world({ netLimit: 1 });
  assert.equal((await join(x, { ...GOOD, email: "a+1@example.test" }, { ip: "198.51.100.1" })).data.code, "waitlist_ok");
  assert.equal((await join(x, { ...GOOD, email: "a+2@example.test" }, { ip: "198.51.100.2" })).data.code, "waitlist_ok");
});

// ---------------------------------------------------------------- the link pages
test("confirm: the GET page only asks (a scanner changes nothing); its POST confirms; twice = already; an unknown token says so", async () => {
  const w = world();
  await join(w);
  const t = tokenIn(w.mails()[0].html, "confirm");
  const g = await w.call("GET", `/api/waitlist/confirm?t=${t}&l=ko`, { origin: "" });
  assert.equal(g.status, 200);
  assert.ok(g.text.includes('<form method="post" action="/api/waitlist/confirm">') && g.text.includes(`value="${t}"`) && g.text.includes(">신청 확인하기</button>"));
  assert.equal(w.rows()[0].confirmed_at, null, "the GET changed nothing");
  for (const [h, v] of [["Cache-Control", "no-store"], ["Referrer-Policy", "no-referrer"], ["X-Robots-Tag", "noindex"], ["X-Content-Type-Options", "nosniff"]])
    assert.equal(g.headers.get(h), v);
  const csp = g.headers.get("Content-Security-Policy");
  assert.ok(csp.startsWith("default-src 'none'; style-src 'sha256-") && csp.includes("form-action 'self'") && csp.includes("frame-ancestors 'none'"));
  assert.ok(!/<script/i.test(g.text));
  const h = await w.call("HEAD", `/api/waitlist/confirm?t=${t}&l=ko`, { origin: "" });
  assert.deepEqual([h.status, h.text], [200, ""]);
  // its form posts with Origin "null" (no-referrer) or this host
  const p = await w.call("POST", "/api/waitlist/confirm", { raw: form({ t, l: "ko" }), headers: FORM, origin: "null" });
  assert.ok(p.text.includes("신청이 완료됐어요"));
  assert.ok(w.rows()[0].confirmed_at);
  const p2 = await w.call("POST", "/api/waitlist/confirm", { raw: form({ t, l: "ko" }), headers: FORM, origin: API });
  assert.ok(p2.text.includes("이미 확인된 주소예요"));
  const u = await w.call("POST", "/api/waitlist/confirm", { raw: form({ t: "x".repeat(43), l: "en" }), headers: FORM, origin: "" });
  assert.ok(u.text.includes("This link is no longer valid") && u.text.includes("app.example.test"));
  // why a link is unknown: its row is gone (every mail's links work until then), so no "older email" reason
  for (const [l, why] of [["en", "The address may have been removed, or it wasn't confirmed within 7 days."],
    ["ko", "이미 삭제된 주소이거나 7일 안에 확인되지 않은 주소일 수 있어요."], ["ja", "すでにアドレスが削除されたか、7日以内に確認されなかった可能性があります。"]]) {
    const x = await w.call("POST", "/api/waitlist/confirm", { raw: form({ t: "x".repeat(43), l }), headers: FORM, origin: "" });
    assert.ok(x.text.includes(why.replace(/'/g, "&#39;")) || x.text.includes(why), `the unknown page's reason (${l})`);
    assert.ok(!/older email|예전 메일|以前のメール/.test(x.text), `no older-email reason (${l})`);
  }
  assert.equal((await w.call("POST", "/api/waitlist/confirm", { raw: form({ t, l: "en" }), headers: FORM, origin: "https://evil.example" })).status, 403);
  assert.equal((await w.call("DELETE", "/api/waitlist/confirm", { origin: "" })).status, 405);
  const bad = await w.call("GET", '/api/waitlist/confirm?t="><script>x</script>&l=zz', { origin: "" });
  assert.ok(!bad.text.includes("<script>x") && bad.text.includes('value=""') && bad.text.includes('lang="en"'));
});

test("unsubscribe: the GET page asks; its POST deletes the row at once; a mail program's one-click too; twice = the same page", async () => {
  const w = world();
  await join(w);
  const t = tokenIn(w.mails()[0].html, "unsubscribe");
  const g = await w.call("GET", `/api/waitlist/unsubscribe?t=${t}&l=ko`, { origin: "" });
  assert.ok(g.text.includes(">주소 삭제하기</button>"));
  assert.equal(w.rows().length, 1, "the GET changed nothing");
  const p = await w.call("POST", "/api/waitlist/unsubscribe", { raw: form({ t, l: "ko" }), headers: FORM, origin: "null" });
  assert.ok(p.text.includes("주소를 삭제했어요"));
  assert.equal(w.rows().length, 0);
  assert.ok((await w.call("POST", "/api/waitlist/unsubscribe", { raw: form({ t, l: "ko" }), headers: FORM, origin: "" })).text.includes("삭제했어요"));
  // RFC 8058: the token in the address, the body "List-Unsubscribe=One-Click", no Origin
  const x = world();
  await join(x, { ...GOOD, lang: "en" });
  const t2 = tokenIn(x.mails()[0].html, "unsubscribe");
  const one = await x.call("POST", `/api/waitlist/unsubscribe?t=${t2}&l=en`, { raw: "List-Unsubscribe=One-Click", headers: FORM, origin: "" });
  assert.equal(one.status, 200);
  assert.equal(x.rows().length, 0);
});

test("a link page while the database is down: a try-later page (503), nothing claimed", async () => {
  const w = world();
  await join(w);
  const t = tokenIn(w.mails()[0].html, "confirm");
  w.supa.failRpc = () => true;
  const p = await w.call("POST", "/api/waitlist/confirm", { raw: form({ t, l: "ja" }), headers: FORM, origin: "" });
  assert.equal(p.status, 503);
  assert.ok(p.text.includes("しばらくしてからもう一度お試しください"));
});

// ---------------------------------------------------------------- the daily clean-up
test("the daily clean-up: not confirmed after 7 days, and 30 days after the opening mail; the rest stays", async () => {
  const w = world();
  const iso = (d) => new Date(NOW0 - d * 86400000).toISOString();
  const row = (email, o) => addRow(w, email, { created: iso(1), ...o }, `${email}-c`, `${email}-u`);
  row("p6@x.test", { created: iso(6.9) });
  row("p8@x.test", { created: iso(7.1) });
  row("c40@x.test", { created: iso(40), confirmed_at: iso(39) });
  row("s29@x.test", { created: iso(60), confirmed_at: iso(59), opening_sent_at: iso(29.9) });
  row("s31@x.test", { created: iso(60), confirmed_at: iso(59), opening_sent_at: iso(30.1) });
  const out = await dailyJob(w.env, { fetch: w.fetch, now: () => NOW0 });
  assert.deepEqual(out.waitlist, { pending: 1, sent: 1 });
  assert.deepEqual(w.rows().map((r) => r.email).sort(), ["c40@x.test", "p6@x.test", "s29@x.test"]);
  assert.deepEqual([...new Set(w.links().map((l) => l.email))].sort(), ["c40@x.test", "p6@x.test", "s29@x.test"], "the links go with their rows");
  // a database without the opening alert: no failure; an alarm only where it is set up
  const x = world();
  x.supa.noWaitlist = true;
  LOGS.length = 0;
  assert.equal(await waitlistDaily(x.env, new Ledger(x.env, x.fetch)), null);
  assert.ok(LOGS.some((l) => l.includes("alarm: waitlist_clean missing")));
  LOGS.length = 0;
  assert.equal(await waitlistDaily({}, new Ledger(x.env, x.fetch)), null);
  assert.ok(!LOGS.some((l) => l.includes("alarm")));
});

// ---------------------------------------------------------------- the opening mail (deploy/tools/waitlist_opening.mjs)
function senderEnv(w) {
  return { SUPABASE_URL: SUPA, SUPABASE_SERVICE_KEY: "eyJ.test.service", RESEND_API_KEY: ON.RESEND_API_KEY, WAITLIST_FROM: ON.WAITLIST_FROM,
    CONTACT_TO: ON.CONTACT_TO, WAITLIST_API: API, WAITLIST_SITE: "https://app.example.test", WAITLIST_SELLER: "ZZ Seller Name|ZZ Address 1|000-0000" };
}
async function confirmedWorld(n = { en: 2, ko: 2, ja: 1 }) {
  const w = world();
  let k = 0;
  for (const [lang, c] of Object.entries(n))
    for (let i = 0; i < c; i++) {
      await join(w, { ...GOOD, email: `r${k}@example.test`, lang }, { ip: `198.51.100.${++k}` });
      const t = tokenIn(w.mails().at(-1).html, "confirm");
      await w.call("POST", "/api/waitlist/confirm", { raw: form({ t, l: lang }), headers: FORM, origin: "" });
    }
  await join(w, { ...GOOD, email: "waiting@example.test", lang: "en" }, { ip: "198.51.100.99" });   // not confirmed: never mailed
  w.signupMails = w.mails();
  w.calls.length = 0;
  return w;
}
const opening = (w, o = {}) => runOpening({ env: senderEnv(w), fetch: w.fetch, now: w.now, sleep: async () => {}, log: () => {}, ...o });

test("the opening mail: a dry run sends nothing; outside 08:00-21:00 KST the Korean rows wait; at most once per address", async () => {
  const w = await confirmedWorld();
  w.setNow(Date.UTC(2026, 11, 20, 13, 0, 0));   // 22:00 KST
  assert.equal(koWindow(w.now()), false);
  const dry = await opening(w);
  assert.deepEqual([dry.counts.ready, dry.counts.ready_ko, dry.sent], [5, 2, 0]);
  assert.equal(w.mails().length, 0);
  const night = await opening(w, { send: true });
  assert.deepEqual([night.sent, night.failed, night.koWaiting], [3, 0, 2]);
  assert.ok(w.mails().every((m) => !m.subject.startsWith("(광고)")), "no Korean mail at night");
  w.setNow(Date.UTC(2026, 11, 21, 1, 0, 0));    // 10:00 KST
  const day = await opening(w, { send: true });
  assert.deepEqual([day.sent, day.koWaiting], [2, 0]);
  assert.equal(w.mails().length, 5);
  assert.equal((await opening(w, { send: true })).sent, 0, "a second run mails nobody twice");
  assert.ok(!w.mails().some((m) => m.to[0] === "waiting@example.test"), "never an unconfirmed address");
  assert.equal(new Set(w.mails().map((m) => m.to[0])).size, 5);
});

test("the opening mail's words: (광고) first in Korean, the sender and seller lines, a working remove link per mail", async () => {
  const w = await confirmedWorld({ ko: 1, ja: 1, en: 1 });
  w.setNow(Date.UTC(2026, 11, 21, 1, 0, 0));
  await opening(w, { send: true });
  const by = Object.fromEntries(w.mails().map((m) => [w.rows().find((r) => r.email === m.to[0]).lang, m]));
  assert.equal(by.ko.subject, "(광고) Willtoon이 오픈했어요");
  assert.equal(by.en.subject, "Willtoon is open");
  assert.equal(by.ja.subject, "Willtoonがオープンしました");
  for (const [lang, m] of Object.entries(by)) {
    assert.ok(m.html.includes("contact@willtoon.example") && m.html.includes("ZZ Seller Name<br>ZZ Address 1<br>000-0000"), lang);
    assert.ok(m.html.includes('href="https://app.example.test/"'), `${lang}: the button to the site`);
    assert.equal(m.reply_to, ON.CONTACT_TO);
    const t = tokenIn(m.html, "unsubscribe");
    assert.equal(m.headers["List-Unsubscribe"], `<${API}/api/waitlist/unsubscribe?t=${t}&l=${lang}>`);
    assert.ok(w.rows().find((r) => r.email === m.to[0]).opening_sent_at);
  }
  assert.ok(by.ko.html.includes("수신거부") && by.ja.html.includes("配信停止"));
  const t = tokenIn(by.ko.html, "unsubscribe");
  await w.call("POST", "/api/waitlist/unsubscribe", { raw: form({ t, l: "ko" }), headers: FORM, origin: "" });
  assert.equal(w.rows().filter((r) => r.lang === "ko").length, 0, "the opening mail's remove link deletes the row");
});

test("the opening mail: a refused mail gives its row back for the next run; --max stops; missing settings refuse to start", async () => {
  const w = await confirmedWorld({ en: 3 });
  w.setNow(Date.UTC(2026, 11, 21, 1, 0, 0));
  let n = 0;
  w.st.resend = () => (++n === 2 ? new Response(JSON.stringify({ name: "internal_server_error" }), { status: 500 }) : new Response("{}", { status: 200 }));
  const r = await opening(w, { send: true, max: 3 });
  assert.deepEqual([r.sent, r.failed], [2, 1]);
  assert.equal(w.rows().filter((x) => x.opening_sent_at).length, 2);
  const r2 = await opening(w, { send: true, max: 1 });
  assert.deepEqual([r2.sent, r2.stopped], [1, "max reached"]);
  assert.equal(w.rows().filter((x) => x.confirmed_at && !x.opening_sent_at).length, 0);
  await assert.rejects(runOpening({ env: { ...senderEnv(w), RESEND_API_KEY: "" }, fetch: w.fetch, log: () => {} }), /missing settings: RESEND_API_KEY/);
});

test("after the opening mail the confirmation mail's remove link still deletes the row (and the opening mail's does)", async () => {
  const w = await confirmedWorld({ en: 2 });
  w.setNow(Date.UTC(2026, 11, 21, 1, 0, 0));
  const before = w.links().length;
  await opening(w, { send: true });
  assert.equal(w.links().length, before + 2, "one more remove link per opening mail; none replaced");
  const to = (mails, a) => mails.find((m) => m.to[0] === a);
  const u0 = tokenIn(to(w.signupMails, "r0@example.test").html, "unsubscribe");
  assert.ok((await w.call("POST", "/api/waitlist/unsubscribe", { raw: form({ t: u0, l: "en" }), headers: FORM, origin: "" })).text.includes("Address removed"));
  const u1 = tokenIn(to(w.mails(), "r1@example.test").html, "unsubscribe");
  await w.call("POST", `/api/waitlist/unsubscribe?t=${u1}&l=en`, { raw: "List-Unsubscribe=One-Click", headers: FORM, origin: "" });
  assert.deepEqual(w.rows().map((r) => r.email), ["waiting@example.test"], "both rows gone: the sign-up mail's link and the opening mail's");
  assert.ok(w.links().every((l) => l.email === "waiting@example.test"));
});

test("the opening mail: one address always refused, no --max: the run ends; sent = the rest, failed 1, given back 1", async () => {
  const w = await confirmedWorld({ en: 3, ja: 2 });
  w.setNow(Date.UTC(2026, 11, 21, 1, 0, 0));
  w.st.resend = (init) => (JSON.parse(init.body).to[0] === "r1@example.test"
    ? new Response(JSON.stringify({ name: "validation_error" }), { status: 422 }) : new Response("{}", { status: 200 }));
  const r = await opening(w, { send: true, batch: 2 });
  assert.deepEqual([r.sent, r.failed, r.givenBack, r.stopped], [4, 1, 1, "nothing left"]);
  assert.equal(w.mails().length, 5, "one try per address: no loop");
  assert.equal(w.rows().find((x) => x.email === "r1@example.test").opening_sent_at, null, "the refused row waits for the next run");
  w.st.resend = () => new Response("{}", { status: 200 });
  const r2 = await opening(w, { send: true });
  assert.deepEqual([r2.sent, r2.failed, r2.givenBack], [1, 0, 0]);
  assert.equal(w.mails().at(-1).to[0], "r1@example.test");
});

test("the opening mail stops at once when the key is refused (401 / 403) or the quota is used up; the batch is given back", async () => {
  for (const [status, name, stopped] of [[401, "validation_error", "the mail service refused the key (401)"],
    [403, "restricted_api_key", "the mail service refused the key (403)"],
    [429, "daily_quota_exceeded", "the mail service's quota is used up (daily_quota_exceeded)"]]) {
    const w = await confirmedWorld({ en: 4 });
    w.setNow(Date.UTC(2026, 11, 21, 1, 0, 0));
    w.st.resend = () => new Response(JSON.stringify({ name }), { status });
    const r = await opening(w, { send: true, batch: 3 });
    assert.deepEqual([r.sent, r.failed, r.givenBack, r.stopped], [0, 1, 3, stopped], String(status));
    assert.equal(w.mails().length, 1, `${status}: one call, then stop`);
    assert.equal(w.rows().filter((x) => x.opening_sent_at).length, 0, `${status}: every taken row given back`);
  }
  // a plain 429 (the rate): one more try after a pause
  const w = await confirmedWorld({ en: 1 });
  w.setNow(Date.UTC(2026, 11, 21, 1, 0, 0));
  let n = 0;
  w.st.resend = () => (++n === 1 ? new Response(JSON.stringify({ name: "rate_limit_exceeded" }), { status: 429 }) : new Response("{}", { status: 200 }));
  const r = await opening(w, { send: true });
  assert.deepEqual([r.sent, r.failed, w.mails().length], [1, 0, 2]);
});

test("the opening mail: Ctrl-C stops after the mail on its way; the rest of the batch is given back", async () => {
  const w = await confirmedWorld({ en: 4 });
  w.setNow(Date.UTC(2026, 11, 21, 1, 0, 0));
  const ctl = { stop: false };
  w.st.resend = () => { ctl.stop = true; return new Response("{}", { status: 200 }); };
  const r = await opening(w, { send: true, ctl });
  assert.deepEqual([r.sent, r.failed, r.givenBack, r.stopped], [1, 0, 3, "interrupted"]);
  assert.equal(w.rows().filter((x) => x.opening_sent_at).length, 1);
});

test("the opening mail: an error half-way (the database) still gives back the failed rows and the taken rows not tried", async () => {
  // a later take fails: the row whose mail was refused before it is given back, then the error is reported
  const w = await confirmedWorld({ en: 3 });
  w.setNow(Date.UTC(2026, 11, 21, 1, 0, 0));
  let n = 0, takes = 0;
  w.st.resend = () => (++n === 1 ? new Response(JSON.stringify({ name: "internal_server_error" }), { status: 500 }) : new Response("{}", { status: 200 }));
  w.supa.failRpc = (fn) => fn === "rpc/waitlist_opening_take" && ++takes > 1;
  const said = [];
  await assert.rejects(opening(w, { send: true, batch: 1, log: (...a) => said.push(a.join(" ")) }));
  assert.equal(w.mails().length, 1);
  assert.equal(w.rows().filter((x) => x.opening_sent_at).length, 0, "the refused row given back: no row left marked sent");
  assert.ok(said.some((l) => /failed 1 given back 1 .*stopped: error$/.test(l)), "the counts are said before the error");
  w.supa.failRpc = null;
  w.st.resend = () => new Response("{}", { status: 200 });
  assert.equal((await opening(w, { send: true })).sent, 3, "the next run mails every row");
  // an error inside a batch (after its first mail): that row stays marked; the two not tried are given back
  const v = await confirmedWorld({ en: 3 });
  v.setNow(Date.UTC(2026, 11, 21, 1, 0, 0));
  await assert.rejects(opening(v, { send: true, batch: 3, sleep: async () => { throw new Error("made-up: cut"); } }), /made-up: cut/);
  assert.equal(v.mails().length, 1);
  assert.equal(v.rows().filter((x) => x.opening_sent_at).length, 1, "only the mailed row stays marked sent");
});

test("the opening mail: the Korean window is checked before every Korean mail: a Korean row whose turn comes at 21:00 KST waits", async () => {
  const w = await confirmedWorld({ ko: 3, en: 1 });
  w.setNow(Date.UTC(2026, 11, 21, 11, 59, 58));   // 20:59:58 KST; each mail takes a second
  const at = [];
  w.st.resend = (init) => { at.push([JSON.parse(init.body).subject, w.now()]); w.setNow(w.now() + 1000); return new Response("{}", { status: 200 }); };
  const r = await opening(w, { send: true });
  const ko = at.filter(([s]) => s.startsWith("(광고)"));
  assert.ok(ko.every(([, t]) => koWindow(t)), "every Korean mail before 21:00 KST");
  assert.deepEqual([r.sent, ko.length, r.failed, r.givenBack, r.koWaiting], [3, 2, 0, 1, 1], "the English row still goes");
  assert.equal(w.rows().filter((x) => x.lang === "ko" && x.confirmed_at && !x.opening_sent_at).length, 1, "the Korean row waits for the next run");
  w.setNow(Date.UTC(2026, 11, 21, 23, 0, 0));   // 08:00 KST
  const r2 = await opening(w, { send: true });
  assert.deepEqual([r2.sent, r2.koWaiting], [1, 0]);
});

test("the opening mail: Idempotency-Key opening-<sha256 of the address>; a 409 (the key used before) counts as sent, a 409 (in progress) as failed", async () => {
  const w = await confirmedWorld({ en: 2 });
  w.setNow(Date.UTC(2026, 11, 21, 1, 0, 0));
  w.st.resend = (init) => (JSON.parse(init.body).to[0] === "r0@example.test"
    ? new Response(JSON.stringify({ name: "invalid_idempotent_request" }), { status: 409 }) : new Response("{}", { status: 200 }));
  const r = await opening(w, { send: true });
  assert.deepEqual([r.sent, r.already, r.failed, r.givenBack], [2, 1, 0, 0]);
  for (const m of w.mails()) assert.equal(m.idem, `opening-${sha(m.to[0])}`);
  assert.equal(w.rows().filter((x) => x.opening_sent_at).length, 2, "the 409 row stays marked sent: no second mail later");
  // a 409 concurrent_idempotent_requests (an earlier try still in progress, which may yet fail): failed, given back
  const c = await confirmedWorld({ en: 2 });
  c.setNow(Date.UTC(2026, 11, 21, 1, 0, 0));
  c.st.resend = (init) => (JSON.parse(init.body).to[0] === "r0@example.test"
    ? new Response(JSON.stringify({ name: "concurrent_idempotent_requests" }), { status: 409 }) : new Response("{}", { status: 200 }));
  const rc = await opening(c, { send: true });
  assert.deepEqual([rc.sent, rc.already, rc.failed, rc.givenBack], [1, 0, 1, 1]);
  assert.equal(c.rows().find((x) => x.email === "r0@example.test").opening_sent_at, null, "its row waits for the next run");
  // the confirmation mails carry no key (each is a new mail)
  const x = world();
  await join(x);
  assert.equal(x.mails()[0].idem, undefined);
});

test("the opening mail needs the seller's three lines for --send; the dry run says so", async () => {
  const w = await confirmedWorld({ ko: 1 });
  w.setNow(Date.UTC(2026, 11, 21, 1, 0, 0));
  for (const seller of ["", "ZZ Seller Name", "ZZ Seller Name|ZZ Address 1", " | | "]) {
    await assert.rejects(runOpening({ env: { ...senderEnv(w), WAITLIST_SELLER: seller }, fetch: w.fetch, now: w.now, send: true, log: () => {} }),
      /missing settings: WAITLIST_SELLER/, JSON.stringify(seller));
  }
  assert.equal(w.mails().length, 0);
  const said = [];
  const dry = await runOpening({ env: { ...senderEnv(w), WAITLIST_SELLER: "" }, fetch: w.fetch, now: w.now, log: (...a) => said.push(a.join(" ")) });
  assert.equal(dry.stopped, "dry run");
  assert.ok(said.some((l) => l.includes("--send needs WAITLIST_SELLER")));
});

test("the opening tool's numbers: --max 0 sends nothing; a wrong value or form is refused before anything is read or sent", async () => {
  const w = await confirmedWorld({ en: 2 });
  w.setNow(Date.UTC(2026, 11, 21, 1, 0, 0));
  for (const max of [0, "0"]) {
    const r = await opening(w, { send: true, max });
    assert.deepEqual([r.sent, r.failed, r.stopped], [0, 0, "max reached"], `max ${JSON.stringify(max)}`);
  }
  assert.equal(w.mails().length, 0);
  assert.equal(w.rows().filter((x) => x.opening_sent_at).length, 0, "no row taken");
  for (const [k, v] of [["max", -1], ["max", "-1"], ["max", "abc"], ["max", "1.5"], ["max", 1.5], ["max", "5x"], ["max", " 5"], ["max", "1e3"],
    ["max", NaN], ["max", ""], ["rate", 0], ["rate", "0"], ["rate", "fast"], ["rate", "11"], ["rate", 0.1], ["rate", "-2"],
    ["batch", 0], ["batch", "101"], ["batch", "2.5"], ["batch", "x"]]) {
    const before = w.calls.length;
    await assert.rejects(opening(w, { send: true, [k]: v }), new RegExp(`--${k} must be`), `${k} ${String(v)}`);
    assert.equal(w.calls.length, before, `${k} ${String(v)}: nothing read or sent`);
  }
  await assert.rejects(opening(w, { max: "-1" }), /--max must be/, "the dry run too");
  // the command line
  assert.deepEqual(opener.parseArgs(["--send", "--max", "0", "--rate", "1.5", "--batch", "10"]), { send: true, max: "0", rate: "1.5", batch: "10" });
  assert.deepEqual(opener.parseArgs([]), { send: false });
  for (const [argv, re] of [[["--send", "--max=5"], /--max <n> with a space, not "="/], [["--max=0"], /with a space/], [["--max"], /needs a value/],
    [["--max", "--send"], /needs a value/], [["--max", "-1"], /--max must be/], [["--max", "5", "--max", "6"], /given twice/],
    [["--rate", "0"], /--rate must be/], [["--batch", "0"], /--batch must be/], [["--snd"], /unknown option/], [["5"], /unknown option/]])
    assert.throws(() => opener.parseArgs(argv), re, argv.join(" "));
  assert.throws(() => opener.parseArgs(["--token-zz"]), (e) => !e.message.includes("zz"), "an unknown option is not echoed");
  const one = await opening(w, { ...opener.parseArgs(["--send", "--max", "1"]) });
  assert.deepEqual([one.sent, w.mails().length], [1, 1], "--send --max 1 as typed: one mail");
});

// ---------------------------------------------------------------- the check frame
test("the check frame: this widget's action, out of sight until a tick is asked for; CSP with its one script's hash; refused origins", async () => {
  const w = world();
  const r = await w.call("GET", `/api/waitlist/check?origin=${encodeURIComponent(ORIGIN)}&lang=ko&theme=dark`, { origin: "" });
  assert.equal(r.status, 200);
  assert.ok(r.text.includes(`data-sitekey="${ON.TURNSTILE_SITEKEY}"`) && r.text.includes('data-lang="ko"') && r.text.includes(`data-origin="${ORIGIN}"`));
  assert.ok(WL_JS.includes('action: "waitlist"') && WL_JS.includes('appearance: "interaction-only"') && WL_JS.includes('m.wt = "waitlist-check"'));
  const hash = "sha256-" + createHash("sha256").update(WL_JS).digest("base64");
  const csp = r.headers.get("Content-Security-Policy");
  assert.ok(csp.includes(`script-src '${hash}' https://challenges.cloudflare.com`) && csp.includes(`frame-ancestors ${ORIGIN}`));
  assert.ok(!r.text.includes(ON.TURNSTILE_SECRET));
  assert.equal((await w.call("GET", "/api/waitlist/check?origin=https%3A%2F%2Fevil.example", { origin: "" })).status, 403);
  assert.equal((await w.call("GET", `/api/waitlist/check?origin=${encodeURIComponent(API)}`, { origin: "" })).status, 403);
  assert.equal((await w.call("POST", `/api/waitlist/check?origin=${encodeURIComponent(ORIGIN)}`)).status, 405);
});

test("no address, token or key in any log line of this file", () => {
  for (const l of LOGS) assert.ok(!/zz\.reader|@example\.test|re_testkey|testsecret|[A-Za-z0-9_-]{43}/i.test(l), l);
});
