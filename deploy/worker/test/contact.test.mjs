// SPDX-License-Identifier: AGPL-3.0-only
// The contact box (src/contact.js): GET /api/info's features.contact in its three states, POST /api/contact's every
// refusal, the Turnstile check (siteverify's form, action, hostname, the provider down), the strict limit per address,
// the SES v2 request's exact shape and signature, nothing stored (no R2 object, no Supabase call), no field in any log
// line or answer, and the check frame (its CSP, the hash of its one script, the refused origins). Fake fetch only: no
// call leaves this process. Made-up names, addresses and messages.
import "../testlib/webcrypto.mjs";
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { createHash } from "node:crypto";
import { makeApp } from "../src/index.js";
import { signRequest } from "../src/sigv4.js";
import { CHECK_JS, BODY_MAX, MESSAGE_MAX, NAME_MAX, TOPICS } from "../src/contact.js";
import { FakeR2, FakeLimiter } from "../testlib/fakes.mjs";
import { INFO, ORIGIN, SUPA } from "../testlib/world.mjs";

// every console line of this file's tests (the Worker logs with console.error); scanned for the fields at the end
const LOGS = [];
for (const k of ["log", "error", "warn", "info", "debug"]) console[k] = (...a) => { LOGS.push(a.map((x) => String(x)).join(" ")); };

const HOST = "api.example.test";
const SITEVERIFY = "https://challenges.cloudflare.com/turnstile/v0/siteverify";
const SES = "https://email.eu-west-1.amazonaws.com/v2/email/outbound-emails";
const NOW = Date.UTC(2026, 10, 30, 3, 0, 0);
const ON = { CONTACT_TO: "contact@willtoon.example", CONTACT_FROM: "contact-form@willtoon.example", SES_REGION: "eu-west-1",
  TURNSTILE_SITEKEY: "0x4AAAAAAtestsitekey", SES_ACCESS_KEY_ID: "AKSESTEST", SES_SECRET_ACCESS_KEY: "SKSESTEST",
  TURNSTILE_SECRET: "0x4AAAAAAtestsecret" };
// the person's fields: markers that may appear in the mail and nowhere else (no log line, no answer, no header but Reply-To)
const NAME = "ZZNAME Mina", EMAIL = "zz.reader@example.test", MSG = "ZZMSG a made-up question\r\nline two", TOKEN = "ZZTOKEN-0.abc_DEF";
const MARKERS = ["ZZNAME", "ZZMSG", "zz.reader", "ZZTOKEN"];
const GOOD = { name: NAME, email: EMAIL, topic: "bug", message: MSG, lang: "ko", build: "rel-2026.11.30", token: TOKEN };

function world({ env = ON, verify, ses, contactLimit = 1, ipLimit = 1000 } = {}) {
  const r2 = new FakeR2();
  const calls = [];
  const st = {
    verify: verify || (() => ({ success: true, action: "contact", hostname: HOST })),
    ses: ses || (() => new Response(JSON.stringify({ MessageId: "made-up-id" }), { status: 200 })),
  };
  const fetch = async (url, init = {}) => {
    const u = String(url);
    calls.push({ url: u, init });
    if (u === SITEVERIFY) {
      const v = st.verify(init);
      if (v instanceof Error) throw v;
      return v instanceof Response ? v : new Response(JSON.stringify(v), { status: 200 });
    }
    if (u.startsWith("https://email.")) {
      const v = st.ses(init);
      if (v instanceof Error) throw v;
      return v;
    }
    throw new Error(`unexpected fetch ${u}`);
  };
  const full = { BUCKET: r2, RATE_API: new FakeLimiter(1000), RATE_TASKS: new FakeLimiter(1000), RATE_IP: new FakeLimiter(ipLimit),
    RATE_CONTACT: new FakeLimiter(contactLimit), SUPABASE_URL: SUPA, SUPABASE_SERVICE_KEY: "eyJ.test.service",
    ALLOWED_ORIGINS: ORIGIN, ...env };
  const handle = makeApp({ fetch, now: () => NOW, info: INFO });
  async function call(method, path, { body, raw, headers = {}, ip = "203.0.113.7", origin = ORIGIN, init = {}, host = HOST } = {}) {
    const h = { ...headers };
    if (origin) h.Origin = origin;
    if (ip) h["CF-Connecting-IP"] = ip;
    let b = raw;
    if (raw === undefined && body !== undefined) {
      b = JSON.stringify(body);
      h["Content-Type"] = "application/json";
    }
    const resp = await handle(new Request(`https://${host}${path}`, { method, headers: h, body: b, ...init }), full);
    const text = await resp.text();
    let data = text;
    try { data = JSON.parse(text); } catch (e) { /* the check frame's HTML */ }
    return { status: resp.status, data, text, headers: resp.headers };
  }
  const sent = () => calls.filter((c) => c.url.startsWith("https://email."));
  const verified = () => calls.filter((c) => c.url === SITEVERIFY);
  return { r2, calls, st, env: full, call, sent, verified };
}
const post = (w, body, o = {}) => w.call("POST", "/api/contact", { body, ...o });
const noMarker = (s, what) => { for (const m of MARKERS) assert.ok(!String(s).includes(m), `${what} holds ${m}`); };

// ---------------------------------------------------------------- GET /api/info features.contact: three states
test("info: no address = no features.contact (no entry); the address alone = {to, box: false}; every setting = the box", async () => {
  const unset = { CONTACT_TO: "", CONTACT_FROM: "", SES_REGION: "", TURNSTILE_SITEKEY: "" };
  assert.equal((await world({ env: unset }).call("GET", "/api/info")).data.features.contact, undefined);
  assert.equal((await world({ env: { ...ON, CONTACT_TO: "YOUR-ADDRESS@willtoon.example" } }).call("GET", "/api/info")).data.features.contact, undefined,
    "a placeholder is no address");
  assert.equal((await world({ env: { ...ON, CONTACT_TO: "two@a.example, three@b.example" } }).call("GET", "/api/info")).data.features.contact, undefined);
  assert.deepEqual((await world({ env: { CONTACT_TO: "contact@willtoon.example" } }).call("GET", "/api/info")).data.features.contact,
    { to: "contact@willtoon.example", box: false });
  for (const miss of ["CONTACT_FROM", "SES_REGION", "TURNSTILE_SITEKEY", "SES_ACCESS_KEY_ID", "SES_SECRET_ACCESS_KEY", "TURNSTILE_SECRET", "RATE_CONTACT"]) {
    const c = (await world({ env: { ...ON, [miss]: undefined } }).call("GET", "/api/info")).data.features.contact;
    assert.deepEqual(c, { to: "contact@willtoon.example", box: false }, `without ${miss}: the mailto link only`);
  }
  assert.equal((await world({ env: { ...ON, SES_REGION: "eu west 1" } }).call("GET", "/api/info")).data.features.contact.box, false);
  const on = (await world().call("GET", "/api/info")).data.features.contact;
  assert.deepEqual(on, { to: "contact@willtoon.example", box: true, topics: TOPICS, name_max: NAME_MAX, message_max: MESSAGE_MAX });
  assert.ok(!JSON.stringify(on).includes("SKSESTEST") && !JSON.stringify(on).includes("testsecret"), "no secret in the info");
});

test("off: 503 contact_off, naming the address only when one is set; nothing is read, checked or sent", async () => {
  const w = world({ env: { CONTACT_TO: "contact@willtoon.example" } });
  const r = await post(w, GOOD);
  assert.equal(r.status, 503);
  assert.equal(r.data.code, "contact_off");
  assert.match(r.data.error, /contact@willtoon\.example/);
  assert.equal(w.calls.length, 0);
  const bare = await post(world({ env: {} }), GOOD);
  assert.equal(bare.data.code, "contact_off");
  assert.doesNotMatch(bare.data.error, /@/);
});

// ---------------------------------------------------------------- the one good path
test("a message is sent: SES v2 SendEmail, exact shape and signature; the answer echoes nothing", async () => {
  const w = world();
  const r = await post(w, GOOD, { headers: { Authorization: "Bearer not.a.real.token" } });
  assert.equal(r.status, 200);
  assert.deepEqual(r.data, { ok: true, code: "contact_sent" });
  assert.equal(r.headers.get("Cache-Control"), "no-store");
  assert.equal(r.headers.get("Access-Control-Allow-Origin"), ORIGIN);
  // only the two providers were called: no sign-in key fetch (the bearer is not read), no Supabase, no R2
  assert.deepEqual(w.calls.map((c) => c.url), [SITEVERIFY, SES]);
  const [s] = w.sent();
  assert.equal(s.init.method, "POST");
  assert.deepEqual(Object.keys(s.init.headers).sort(), ["Authorization", "Content-Type", "X-Amz-Date"]);
  assert.equal(s.init.headers["Content-Type"], "application/json");
  assert.equal(s.init.headers["X-Amz-Date"], "20261130T030000Z");
  assert.match(s.init.headers.Authorization,
    /^AWS4-HMAC-SHA256 Credential=AKSESTEST\/20261130\/eu-west-1\/ses\/aws4_request, SignedHeaders=content-type;host;x-amz-date, Signature=[0-9a-f]{64}$/);
  const again = await signRequest({ method: "POST", host: "email.eu-west-1.amazonaws.com", path: "/v2/email/outbound-emails",
    region: "eu-west-1", service: "ses", accessKeyId: "AKSESTEST", secretAccessKey: "SKSESTEST", date: new Date(NOW),
    headers: { "Content-Type": "application/json" }, body: s.init.body });
  assert.deepEqual(s.init.headers, again, "signed over this very body");
  assert.deepEqual(JSON.parse(s.init.body), {
    FromEmailAddress: "contact-form@willtoon.example",
    Destination: { ToAddresses: ["contact@willtoon.example"] },
    ReplyToAddresses: [EMAIL],
    Content: { Simple: {
      Subject: { Data: "Willtoon contact: bug", Charset: "UTF-8" },
      Body: { Text: { Charset: "UTF-8", Data: ["A message from the Willtoon contact box.", "", "Topic: bug", `Name: ${NAME}`,
        `Reply to: ${EMAIL}`, "Page language: ko", "Page release: rel-2026.11.30", "", "----", "ZZMSG a made-up question\nline two", ""].join("\n") } },
    } },
  });
  assert.ok(!s.init.body.includes("ZZTOKEN"), "the check's token is not mailed");
  assert.deepEqual(w.r2.keys(), [], "nothing stored in R2");
});

test("the subject is fixed words + the topic's code for every topic; no name, address or message in any header", async () => {
  for (const topic of TOPICS) {
    const w = world();
    assert.equal((await post(w, { ...GOOD, topic })).status, 200);
    const m = JSON.parse(w.sent()[0].init.body);
    assert.equal(m.Content.Simple.Subject.Data, `Willtoon contact: ${topic}`);
    noMarker(m.Content.Simple.Subject.Data, "the subject");
    noMarker(m.FromEmailAddress + m.Destination.ToAddresses.join(), "From / To");
    assert.notEqual(m.FromEmailAddress, EMAIL, "never From the person");
  }
});

test("no name given, unknown page language or release: the mail says so; extra keys are ignored", async () => {
  const w = world();
  const { name, ...rest } = GOOD;
  assert.equal((await post(w, { ...rest, lang: "xx", build: "a b<c>", account: "someone", to: "other@else.example" })).status, 200);
  const m = JSON.parse(w.sent()[0].init.body);
  const text = m.Content.Simple.Body.Text.Data;
  assert.match(text, /^Name: \(not given\)$/m);
  assert.match(text, /^Page language: -$/m);
  assert.match(text, /^Page release: -$/m);
  assert.deepEqual(m.Destination.ToAddresses, ["contact@willtoon.example"], "the recipient is never the caller's");
  assert.ok(!text.includes("someone") && !text.includes("other@else"));
});

// ---------------------------------------------------------------- refusals: each in words, before Turnstile and SES
test("from the page only: no Origin or another origin is refused; GET is not a send", async () => {
  const w = world();
  assert.equal((await post(w, GOOD, { origin: null })).data.code, "origin_refused");
  assert.equal((await post(w, GOOD, { origin: "https://elsewhere.example" })).data.code, "origin_refused");
  assert.equal((await w.call("GET", "/api/contact")).status, 405);
  assert.equal(w.calls.length, 0);
});

test("the body's size: refused from Content-Length before a byte is read, and as soon as the stream passes the limit", async () => {
  let pulls = 0;
  const lazy = new ReadableStream({ pull(c) { pulls++; c.enqueue(new Uint8Array(1024)); } });
  const w = world();
  const r = await w.call("POST", "/api/contact", { raw: lazy, headers: { "Content-Type": "application/json", "Content-Length": String(BODY_MAX + 1) },
    init: { duplex: "half" } });
  assert.equal(r.status, 413);
  assert.equal(r.data.code, "body_too_large");
  assert.ok(pulls <= 1, `read ${pulls} chunks before the refusal`);
  let n = 0, cancelled = false;
  // "endless" for the route: 200 KiB, far past the limit (it ends there, so a route without the cap fails here, not hangs)
  const endless = new ReadableStream({ pull(c) { n++; if (n > 200) { c.close(); return; } c.enqueue(new TextEncoder().encode("x".repeat(1024))); },
    cancel() { cancelled = true; } });
  const r2 = await w.call("POST", "/api/contact", { raw: endless, headers: { "Content-Type": "application/json" }, init: { duplex: "half" } });
  assert.equal(r2.status, 413);
  assert.ok(n <= BODY_MAX / 1024 + 3, `stopped after ${n} chunks`);
  assert.ok(cancelled, "the rest of the stream is cancelled");
  assert.equal(w.calls.length, 0);
});

test("not JSON, not an object, not UTF-8: bad_json", async () => {
  const w = world();
  for (const raw of ["not json", "[1,2]", "null", "\"text\"", new Uint8Array([0x7b, 0xff, 0xfe, 0x7d])]) {
    const r = await w.call("POST", "/api/contact", { raw, headers: { "Content-Type": "application/json" } });
    assert.equal(r.status, 400, String(raw));
    assert.equal(r.data.code, "bad_json");
  }
  assert.equal(w.calls.length, 0);
});

test("the reply address: exactly one address of a plain shape, so it can never add a recipient or a header", async () => {
  const w = world();
  const bad = ["", "zz", "zz@", "@example.test", "zz@example", "zz@example.t", "zz reader@example.test", "zz@exa mple.test",
    "zz@example.test, other@example.test", "zz@example.test;other@example.test", "zz@example.test\r\nBcc: other@example.test",
    "zz@example.test\nBcc: other@example.test", "<zz@example.test>", "Zz <zz@example.test>", "\"zz\"@example.test", "zz..r@example.test",
    ".zz@example.test", "zz.@example.test", "zz@-example.test", "zz@example-.test", "zz@example..test", "zz(c)@example.test",
    "zz@exämple.test", "zä@example.test", `${"a".repeat(65)}@example.test`, `zz@${"a".repeat(64)}.test`,
    `${"a".repeat(60)}@${("b".repeat(60) + ".").repeat(4)}test`, 42, null, ["zz@example.test"]];
  for (const email of bad) {
    const r = await post(w, { ...GOOD, email });
    assert.equal(r.status, 400, JSON.stringify(email));
    assert.equal(r.data.code, "contact_bad_email", JSON.stringify(email));
    noMarker(r.text, "the answer");
  }
  for (const email of ["a.b+c@example.test", "zz@sub.example.co.kr", "zz@xn--9n2bp8q.xn--3e0b707e", "  zz@example.test  "])
    assert.equal((await post(world(), { ...GOOD, email })).status, 200, email);
  assert.equal(w.calls.length, 0);
});

test("the reply address: no RFC 2047 encoded word (=?), which some mail programs decode into another address", async () => {
  const w = world();
  for (const email of ["=?utf-8?q?other=40evil.example=3e?=@example.test", "=?utf-8?b?b3RoZXJAZXZpbC5leGFtcGxl?=@example.test",
    "zz=?x@example.test", "zz.=?q?x?=@example.test", "=?@example.test"]) {
    const r = await post(w, { ...GOOD, email });
    assert.equal(r.status, 400, email);
    assert.equal(r.data.code, "contact_bad_email", email);
  }
  assert.equal(w.calls.length, 0, "siteverify and SES not called");
  // "=" and "?" alone are atext and still pass
  for (const email of ["a=b@example.test", "who?@example.test", "a=b?c@example.test", "zz?=@example.test"]) {
    const ok = world();
    assert.equal((await post(ok, { ...GOOD, email })).status, 200, email);
    assert.deepEqual(JSON.parse(ok.sent()[0].init.body).ReplyToAddresses, [email]);
  }
});

test("the topic: one of the list only", async () => {
  const w = world();
  for (const topic of [undefined, "", "other", "Bug", "bug ", ["bug"], 1, "__proto__", "constructor"]) {
    const r = await post(w, { ...GOOD, topic });
    assert.equal(r.data.code, "contact_bad_topic", JSON.stringify(topic));
  }
  assert.equal(w.calls.length, 0);
});

test("the name: optional, a short line of text; no line break, control or direction character, no lone surrogate", async () => {
  const w = world();
  const cases = [[42, "contact_bad_name"], [{ a: 1 }, "contact_bad_name"], ["n".repeat(NAME_MAX + 1), "contact_bad_name"],
    ["ZZNAME\r\nBcc: other@example.test", "contact_bad_name"], ["ZZNAME\tMina", "contact_bad_name"], ["ZZNAME\u0000", "contact_bad_name"],
    ["ZZNAME\u202eaniM", "contact_bad_name"], ["ZZNAME\u2028Mina", "contact_bad_name"], ["ZZNAME\u0085", "contact_bad_name"],
    ["ZZNAME\ud800", "contact_bad_name"]];
  for (const [name, code] of cases) {
    const r = await post(w, { ...GOOD, name });
    assert.equal(r.data.code, code, JSON.stringify(name));
    noMarker(r.text, "the answer");
  }
  assert.equal(w.calls.length, 0);
  for (const name of [undefined, null, "", "  ", "n".repeat(NAME_MAX), "미나 😀"]) assert.equal((await post(world(), { ...GOOD, name })).status, 200);
});

test("the message: required, at most the limit, text only (tab and line breaks kept)", async () => {
  const w = world();
  const cases = [[undefined, "contact_no_message"], [42, "contact_no_message"], ["", "contact_no_message"], [" \n\t ", "contact_no_message"],
    ["m".repeat(MESSAGE_MAX + 1), "contact_too_long"], ["ZZMSG \u0007 bell", "contact_bad_text"], ["ZZMSG \u001b[31m", "contact_bad_text"],
    ["ZZMSG \u007f", "contact_bad_text"], ["ZZMSG \u2029 more", "contact_bad_text"], ["ZZMSG \u2066x\u2069", "contact_bad_text"],
    ["ZZMSG \udc00", "contact_bad_text"]];
  for (const [message, code] of cases) {
    const r = await post(w, { ...GOOD, message });
    assert.equal(r.data.code, code, String(JSON.stringify(message)).slice(0, 40));
    noMarker(r.text, "the answer");
  }
  assert.equal(w.calls.length, 0);
  const ok = world();
  assert.equal((await post(ok, { ...GOOD, message: "m".repeat(MESSAGE_MAX - 1) + "\t" })).status, 200, "trimmed to the limit");
  assert.equal((await post(world(), { ...GOOD, message: "가\t나\n다\r\n😀" })).status, 200);
});

test("the check's token: missing or malformed = contact_no_check, siteverify not called", async () => {
  const w = world();
  for (const token of [undefined, "", "has space", "x".repeat(2049), "ZZTOKEN\n", 7, "토큰"]) {
    const r = await post(w, { ...GOOD, token });
    assert.equal(r.data.code, "contact_no_check", String(JSON.stringify(token)).slice(0, 30));
  }
  assert.equal(w.calls.length, 0);
});

// ---------------------------------------------------------------- Turnstile
test("Turnstile: siteverify gets the secret, the token and the client's address, as a form", async () => {
  const w = world();
  assert.equal((await post(w, GOOD, { ip: "198.51.100.23" })).status, 200);
  const [v] = w.verified();
  assert.equal(v.init.method, "POST");
  assert.equal(v.init.headers["Content-Type"], "application/x-www-form-urlencoded");
  const f = new URLSearchParams(v.init.body);
  assert.deepEqual([...f.keys()].sort(), ["remoteip", "response", "secret"]);
  assert.equal(f.get("secret"), "0x4AAAAAAtestsecret");
  assert.equal(f.get("response"), TOKEN);
  assert.equal(f.get("remoteip"), "198.51.100.23");
});

test("the contact limits by network (netkey.js rateKeyOf): one IPv6 /64 is one key; Turnstile gets the whole address", async () => {
  const w = world();
  assert.equal((await post(w, GOOD, { ip: "2001:db8:5:1::10" })).status, 200);
  const r = await post(w, GOOD, { ip: "2001:db8:5:1::11" });
  assert.deepEqual([r.status, r.data.code], [429, "rate_limited_contact"], "another address of the same /64");
  assert.equal((await post(w, GOOD, { ip: "2001:db8:5:2::10" })).status, 200, "the next /64");
  assert.equal(w.sent().length, 2);
  assert.deepEqual([...w.env.RATE_CONTACT.counts.keys()], ["contact:2001:0db8:0005:0001::/64", "contact:2001:0db8:0005:0002::/64"]);
  assert.deepEqual([...w.env.RATE_IP.counts.entries()], [["ip:2001:0db8:0005:0001::/64", 2], ["ip:2001:0db8:0005:0002::/64", 1]]);
  assert.deepEqual(w.verified().map((c) => new URLSearchParams(c.init.body).get("remoteip")),
    ["2001:db8:5:1::10", "2001:db8:5:1::11", "2001:db8:5:2::10"]);
});

test("Turnstile: a failed check, another widget's token, a token of another host: contact_check_failed, nothing sent", async () => {
  for (const answer of [{ success: false, "error-codes": ["invalid-input-response"] }, { success: "true", action: "contact", hostname: HOST },
    { success: true, action: "login", hostname: HOST }, { success: true, hostname: HOST },
    { success: true, action: "contact", hostname: "evil.example" }, { success: true, action: "contact" }]) {
    const w = world({ verify: () => answer });
    const r = await post(w, GOOD);
    assert.equal(r.status, 403, JSON.stringify(answer));
    assert.equal(r.data.code, "contact_check_failed");
    assert.equal(w.sent().length, 0);
    assert.doesNotMatch(r.text, /invalid-input|error-codes/, "not the provider's words");
  }
});

test("Turnstile or SES down: a calm sentence naming our address, never the provider's text; nothing sent twice", async () => {
  const bodies = [() => new Response("ZZMSG provider page", { status: 500 }), () => new Error("ZZMSG connect refused"),
    () => new Response("{not json", { status: 200 })];
  for (const verify of bodies) {
    const w = world({ verify });
    const r = await post(w, GOOD);
    assert.equal(r.status, 503);
    assert.equal(r.data.code, "contact_check_unavailable");
    assert.match(r.data.error, /try again later, or write to contact@willtoon\.example$/);
    assert.equal(w.sent().length, 0);
  }
  const rejected = () => new Response(JSON.stringify({ message: "ZZMSG Email address is not verified." }),
    { status: 400, headers: { "x-amzn-ErrorType": "MessageRejected:http://internal.amazon.com/coral/com.amazonaws.sesv2/" } });
  for (const ses of [rejected, () => new Error("ZZMSG socket hang up"), () => new Response("", { status: 503 })]) {
    const w = world({ ses });
    const r = await post(w, GOOD);
    assert.equal(r.status, 503);
    assert.equal(r.data.code, "contact_unavailable");
    assert.match(r.data.error, /could not be sent now; please try again later, or write to contact@willtoon\.example$/);
    assert.doesNotMatch(r.text, /verified|socket|amazon|MessageRejected/i);
    assert.equal(w.sent().length, 1);
  }
  assert.ok(LOGS.some((l) => l === "contact send failed 400 MessageRejected"), "the log keeps the status and SES's error type");
  assert.ok(LOGS.some((l) => l === "contact check unreachable 500"));
});

// ---------------------------------------------------------------- the strict limit per address
test("the limit: one message per address per minute (RATE_CONTACT), counted after a passed check; RATE_IP before all", async () => {
  const w = world();
  assert.equal((await post(w, GOOD)).status, 200);
  const r = await post(w, GOOD);
  assert.equal(r.status, 429);
  assert.equal(r.data.code, "rate_limited_contact");
  assert.equal(w.sent().length, 1, "the second is not mailed");
  assert.equal((await post(w, GOOD, { ip: "203.0.113.8" })).status, 200, "another address is not held up");
  assert.deepEqual([...w.env.RATE_CONTACT.counts.keys()], ["contact:203.0.113.7", "contact:203.0.113.8"]);
  // a refused field or check does not use up the person's one message
  const typo = world();
  await post(typo, { ...GOOD, email: "zz@" });
  const fail = world({ verify: () => ({ success: false }) });
  await post(fail, GOOD);
  assert.equal(typo.env.RATE_CONTACT.counts.size + fail.env.RATE_CONTACT.counts.size, 0);
  const flood = world({ ipLimit: 0 });
  const f = await post(flood, GOOD);
  assert.equal(f.status, 429);
  assert.equal(f.data.code, "rate_limited");
  assert.equal(flood.calls.length, 0, "the general limit comes before Turnstile");
});

// ---------------------------------------------------------------- the check frame
const frame = (w, q = `origin=${encodeURIComponent(ORIGIN)}&lang=pt&theme=dark`, o = {}) =>
  w.call("GET", `/api/contact/check?${q}`, { origin: null, ...o });

test("the check frame: served only for an allowed page origin, framed only by it, its one script pinned by hash", async () => {
  const w = world();
  const r = await frame(w);
  assert.equal(r.status, 200);
  assert.equal(r.headers.get("Content-Type"), "text/html; charset=utf-8");
  assert.equal(r.headers.get("Cache-Control"), "no-store");
  assert.equal(r.headers.get("Referrer-Policy"), "no-referrer");
  assert.equal(r.headers.get("X-Content-Type-Options"), "nosniff");
  assert.equal(r.headers.get("Access-Control-Allow-Origin"), null, "a page, not a call");
  const csp = r.headers.get("Content-Security-Policy").split("; ");
  const scripts = [...r.text.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1]);
  assert.equal(scripts.length, 1);
  assert.equal(scripts[0], CHECK_JS);
  const hash = "sha256-" + createHash("sha256").update(scripts[0]).digest("base64");
  assert.deepEqual(csp, ["default-src 'none'", `script-src '${hash}' https://challenges.cloudflare.com`,
    "frame-src https://challenges.cloudflare.com", "connect-src https://challenges.cloudflare.com",
    "img-src https://challenges.cloudflare.com data:", "style-src 'unsafe-inline'", `frame-ancestors ${ORIGIN}`,
    "base-uri 'none'", "form-action 'none'", "sandbox allow-scripts allow-same-origin allow-popups allow-popups-to-escape-sandbox"]);
  assert.match(r.text, new RegExp(`data-origin="${ORIGIN.replace(/\./g, "\\.")}"`));
  assert.match(r.text, /data-sitekey="0x4AAAAAAtestsitekey"/);
  assert.match(r.text, /data-lang="pt-br"/);
  assert.match(r.text, /data-theme="dark"/);
  assert.ok(!r.text.includes("testsecret") && !r.text.includes("SKSESTEST"), "no secret in the frame");
  // the token goes to the one page origin, never to any ("*")
  assert.match(CHECK_JS, /window\.parent\.postMessage\(m, to\)/);
  assert.doesNotMatch(CHECK_JS, /"\*"/);
  assert.match(CHECK_JS, /action: "contact"/);
});

test("the check frame: refused for another origin, no origin, a look-alike, a POST, and while the box is off", async () => {
  const w = world();
  for (const q of ["", "origin=https://elsewhere.example", `origin=${encodeURIComponent(ORIGIN + ".evil.example")}`,
    `origin=${encodeURIComponent(ORIGIN.replace("https", "http"))}`, `origin=${encodeURIComponent(ORIGIN + "/x")}`, "origin=*",
    `origin=${encodeURIComponent(`${ORIGIN}" onload="x`)}`]) {
    const r = await frame(w, q);
    assert.equal(r.status, 403, q);
    assert.equal(r.data.code, "origin_refused");
  }
  const slash = await frame(w, `origin=${encodeURIComponent(ORIGIN + "/")}`);
  assert.equal(slash.status, 200, "a slash at the end of the origin is the same origin");
  assert.match(slash.headers.get("Content-Security-Policy"), new RegExp(`frame-ancestors ${ORIGIN.replace(/\./g, "\\.")};`));
  const proto = await frame(w, `origin=${encodeURIComponent(ORIGIN)}&lang=__proto__&theme=constructor`);
  assert.match(proto.text, /data-lang="auto"/);
  assert.equal((await w.call("POST", `/api/contact/check?origin=${encodeURIComponent(ORIGIN)}`, { body: {} })).status, 405);
  assert.equal((await frame(world({ env: { CONTACT_TO: "contact@willtoon.example" } }))).data.code, "contact_off");
  // values that are not in the lists fall back, never into the page
  const odd = await frame(w, `origin=${encodeURIComponent(ORIGIN)}&lang=%22%3E%3Cb%3E&theme=%22%3E`);
  assert.match(odd.text, /data-lang="auto"/);
  assert.match(odd.text, /data-theme="auto"/);
  assert.doesNotMatch(odd.text, /<b>/);
});

test("the check frame: never for a page of the API's own origin, even when that origin is listed", async () => {
  // an API reached at its own host, with its own origin wrongly listed (as written, with a slash, upper case, the port)
  const own = `https://${HOST}`;
  const w = world({ env: { ...ON, ALLOWED_ORIGINS: `${ORIGIN},${own},https://API.example.test,${own}:443` } });
  for (const o of [own, own + "/", "https://API.example.test", `${own}:443`]) {
    const r = await frame(w, `origin=${encodeURIComponent(o)}`);
    assert.equal(r.status, 403, o);
    assert.equal(r.data.code, "origin_refused", o);
    assert.doesNotMatch(r.text, /challenges\.cloudflare\.com|<script/, o);
  }
  assert.equal((await frame(w)).status, 200, "the page's own origin still gets its frame");
  // the API routed on the site's host (/api/* of https://app.example.test): the page's origin is then the API's
  const site = new URL(ORIGIN).host;
  const same = await frame(world(), undefined, { host: site });
  assert.equal(same.status, 403);
  assert.equal(same.data.code, "origin_refused");
  assert.equal((await frame(world(), undefined, { host: HOST })).status, 200);
  // a listed value that is no web origin
  const odd = world({ env: { ...ON, ALLOWED_ORIGINS: `${ORIGIN},null,app.example.test` } });
  for (const o of ["null", "app.example.test"]) assert.equal((await frame(odd, `origin=${encodeURIComponent(o)}`)).status, 403, o);
});

// ---------------------------------------------------------------- keeps nothing
test("keeps nothing: the module touches no store and has no log line of its own with a field", () => {
  const src = fs.readFileSync(new URL("../src/contact.js", import.meta.url), "utf8");
  const code = src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|\s)\/\/.*$/gm, "$1");   // the comments name what it does not do
  assert.doesNotMatch(code, /BUCKET|SUPABASE|Ledger|ledger|\.put\(|\.prepare\(|\bKV\b|waitUntil|console\.|cx\.env\.[A-Z_]*(DB|KV)/);
  assert.doesNotMatch(code, /import [^;]*from "\.\/(r2|ledger|acct|auth|store)\.js"/);
  // its only log lines: fixed words + a status number (+ SES's error type, checked to be one word)
  const lines = [...src.matchAll(/logLine\(([^;]*)\);/g)].map((m) => m[1]);
  assert.deepEqual(lines, ['"contact check unreachable", r ? r.status : 0',
    '"contact send failed", r ? r.status : 0, /^[A-Za-z]{1,60}$/.test(type) ? type : "-"']);
});

test("no console line of this file's requests holds a name, an address, a message or a token", () => {
  assert.ok(LOGS.length > 0, "the failing providers did log");
  for (const l of LOGS) noMarker(l, `log line "${l.slice(0, 60)}"`);
});
