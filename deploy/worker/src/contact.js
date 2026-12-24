// SPDX-License-Identifier: AGPL-3.0-only
// The contact box: POST /api/contact mails one message to our own mailbox (CONTACT_TO, e.g. contact@willtoon.com at
// Proton) through Amazon SES, and keeps nothing. No sign-in (a signed-in person's token is not read, so no account id is
// added). The message lives only in this request's memory and in the mail: no R2 object, no Supabase row, no KV, no
// log line with any field (also not on an error path: the failures log fixed words and a status number only), no
// analytics. Order of the checks: the body's size (refused before it is read whole), its JSON, every field, then the
// Turnstile check (siteverify, with the client's address), then the strict limit per address (RATE_CONTACT), then SES.
// GET /api/contact/check is the Turnstile check itself, a small page framed by the page's contact box: Cloudflare's
// Turnstile script runs there, on the API's origin, never in the page (whose origin holds the keys and the opened
// pages; its CSP allows scripts from itself only), so the frame is never served to a page of the API's own origin. The
// frame hands the token to the page by postMessage, to the page's own origin only. One code base (PRIVACY_DESIGN §7): the address is a public setting (CONTACT_TO), only the keys are
// secrets. GET /api/info features.contact: absent without the address (then the page shows no Contact entry at all: a
// copy of the app never sends its users to someone else's address); {to, box: false} with the address only (the page's
// Contact is a mailto: link); {to, box: true, topics, name_max, message_max} with every setting below (the box). The
// route answers 503 contact_off until then.
// SES v2 SendEmail: docs.aws.amazon.com/ses/latest/APIReference-V2/API_SendEmail.html (POST /v2/email/outbound-emails,
// "Simple" content: SES builds the MIME). Turnstile: developers.cloudflare.com/turnstile/get-started/server-side-validation/
// and …/client-side-rendering/ (explicit rendering, action, callbacks). Neither is called by the tests (fakes).
import { err, json, logLine, readBytes } from "./http.js";
import { signRequest } from "./sigv4.js";
import { rateKeyOf } from "./netkey.js";

export const TOPICS = ["general", "account", "bug", "privacy", "legal"];
export const NAME_MAX = 100;
export const MESSAGE_MAX = 5000;
export const BODY_MAX = 32 * 1024;   // the fields together, as JSON (a 5,000-letter message in Korean is about 15 KB)
const LANGS = ["en", "ja", "ko", "es", "pt", "de", "ru", "zh-hans", "zh-hant", "fr", "id", "it", "pl", "uk", "vi"];
const SITEVERIFY = "https://challenges.cloudflare.com/turnstile/v0/siteverify";
const TURNSTILE_JS = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit&onload=wtCheckReady";
const ACTION = "contact";   // the widget's action: siteverify must answer the same (a token of no other widget passes)

// One address, nothing else: an ASCII local part of RFC 5322 atoms joined by single dots, an ASCII (or punycode) domain
// of at least two labels. No space, comma, semicolon, quote, angle bracket, parenthesis, colon or line break can pass,
// so the value can never become a second address or a header of its own; and no "=?" (the start of an RFC 2047 encoded
// word, which has no place in an address but which some mail programs decode, so a reply could go elsewhere than shown).
export const EMAIL_RE = /^(?=.{3,254}$)(?=[^@]{1,64}@)(?!.*=\?)[A-Za-z0-9!#$%&'*+/=?^_`{|}~-]+(?:\.[A-Za-z0-9!#$%&'*+/=?^_`{|}~-]+)*@(?:[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?\.)+(?:[A-Za-z]{2,63}|xn--[A-Za-z0-9-]{1,59})$/;
const REGION_RE = /^[a-z]{2}(?:-[a-z]+)+-\d{1,2}$/;
export const SITEKEY_RE = /^[A-Za-z0-9_-]{6,100}$/;
const TOKEN_RE = /^[\x21-\x7e]{1,2048}$/;
const BUILD_RE = /^[A-Za-z0-9._:+-]{1,80}$/;
// control characters where a text has no use for them: C0 (a message keeps tab and line feed), DEL, C1, the line and
// paragraph separators, and the bidirectional embeddings, overrides and isolates (they can make a line read otherwise
// than it is written); a lone surrogate half is refused too
const CTRL_NAME = /[\u0000-\u001f\u007f-\u009f\u2028\u2029\u202a-\u202e\u2066-\u2069]/;
const CTRL_TEXT = /[\u0000-\u0008\u000b-\u001f\u007f-\u009f\u2028\u2029\u202a-\u202e\u2066-\u2069]/;
const LONE_HALF = /[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/;

const real = (v) => typeof v === "string" && !!v.trim() && !/^YOUR-/i.test(v.trim());
/** The public contact address (the CONTACT_TO var), or "" when it is not set or not one address. */
export const addressOf = (env = {}) => (real(env.CONTACT_TO) && EMAIL_RE.test(env.CONTACT_TO.trim()) ? env.CONTACT_TO.trim() : "");
const writeTo = (env) => (addressOf(env) ? `; please write to ${addressOf(env)}` : "");
const orWrite = (env) => (addressOf(env) ? `, or write to ${addressOf(env)}` : "");

/**
 * The box's settings, or null while any is missing (then the box is off): the vars SES_REGION, CONTACT_TO, CONTACT_FROM,
 * TURNSTILE_SITEKEY, the secrets SES_ACCESS_KEY_ID, SES_SECRET_ACCESS_KEY, TURNSTILE_SECRET, and the RATE_CONTACT binding
 * (no mail goes out without its strict limit).
 */
export function contactConfig(env = {}) {
  const v = (k) => (real(env[k]) ? env[k].trim() : "");
  const c = { region: v("SES_REGION"), keyId: v("SES_ACCESS_KEY_ID"), secret: v("SES_SECRET_ACCESS_KEY"), to: v("CONTACT_TO"),
    from: v("CONTACT_FROM"), sitekey: v("TURNSTILE_SITEKEY"), tsSecret: v("TURNSTILE_SECRET") };
  if (!Object.values(c).every(Boolean)) return null;
  if (!REGION_RE.test(c.region) || !EMAIL_RE.test(c.to) || !EMAIL_RE.test(c.from) || !SITEKEY_RE.test(c.sitekey)) return null;
  if (!env.RATE_CONTACT || typeof env.RATE_CONTACT.limit !== "function") return null;
  return c;
}

/** What GET /api/info says under features.contact: null without the address; {to, box: false} with the address only;
 *  {to, box: true, topics, name_max, message_max} with every setting. */
export function contactInfo(env) {
  const to = addressOf(env);
  if (!to) return null;
  return contactConfig(env) ? { to, box: true, topics: TOPICS, name_max: NAME_MAX, message_max: MESSAGE_MAX } : { to, box: false };
}

const offErr = (env) => err(503, "contact_off", `the contact box is not set up${writeTo(env)}`);
const downErr = (env) => err(503, "contact_unavailable", `the message could not be sent now; please try again later${orWrite(env)}`);

/** The body as text, at most `max` bytes (BODY_MAX here; the opening alert's smaller: waitlist.js): refused from
 *  Content-Length, or as soon as the stream passes the limit. */
export async function readSmall(request, max = BODY_MAX) {
  const all = await readBytes(request, max);   // over it: 413 body_too_large, max_kb (http.js)
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(all);
  } catch (e) {
    throw err(400, "bad_json", "send a JSON body");
  }
}

/** The fields of a contact body, checked. -> {name, email, topic, message, lang, build, token} */
export function checkFields(body) {
  if (!body || typeof body !== "object" || Array.isArray(body)) throw err(400, "bad_json", "send a JSON object");
  const email = typeof body.email === "string" ? body.email.trim() : "";
  if (!EMAIL_RE.test(email)) throw err(400, "contact_bad_email", "the reply address is not one e-mail address");
  if (!TOPICS.includes(body.topic)) throw err(400, "contact_bad_topic", "the topic is not one of the list");
  let name = "";
  if (body.name !== undefined && body.name !== null) {
    if (typeof body.name !== "string") throw err(400, "contact_bad_name", "the name is not a short line of text");
    name = body.name.trim();
    if (name.length > NAME_MAX) throw err(400, "contact_bad_name", "the name is too long", { max: NAME_MAX });
    if (CTRL_NAME.test(name) || LONE_HALF.test(name)) throw err(400, "contact_bad_name", "the name is not a short line of text");
  }
  if (typeof body.message !== "string") throw err(400, "contact_no_message", "write a message");
  const message = body.message.replace(/\r\n?/g, "\n").trim();
  if (!message) throw err(400, "contact_no_message", "write a message");
  if (message.length > MESSAGE_MAX) throw err(400, "contact_too_long", "the message is too long", { max: MESSAGE_MAX });
  if (CTRL_TEXT.test(message) || LONE_HALF.test(message)) throw err(400, "contact_bad_text", "the message holds characters that are not text");
  const token = typeof body.token === "string" ? body.token : "";
  if (!TOKEN_RE.test(token)) throw err(400, "contact_no_check", "do the check above the Send button first");
  const lang = LANGS.includes(body.lang) ? body.lang : "-";
  const build = typeof body.build === "string" && BUILD_RE.test(body.build) ? body.build : "-";
  return { name, email, topic: body.topic, message, lang, build, token };
}

/** Turnstile's siteverify for the token, with the client's address; the answer must be this widget's (action) on the
 *  host that served the check frame (this Worker's). */
async function checkToken(cx, cfg, token, ip, host) {
  const form = new URLSearchParams({ secret: cfg.tsSecret, response: token });
  if (ip) form.set("remoteip", ip);   // (the whole address: Turnstile's check, not a count)
  let r, d;
  try {
    r = await cx.fetch(SITEVERIFY, { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: form.toString() });
    d = r.ok ? await r.json() : null;
  } catch (e) {
    d = null;
  }
  if (!r || !r.ok || !d || typeof d !== "object") {
    logLine("contact check unreachable", r ? r.status : 0);
    throw err(503, "contact_check_unavailable", `the check could not be reached; please try again later${orWrite(cx.env)}`);
  }
  if (d.success !== true || d.action !== ACTION || d.hostname !== host)
    throw err(403, "contact_check_failed", "the check did not pass; please do it again");
}

/** The mail: fixed words and the topic's code in the subject (nothing the person wrote goes into a header but the checked
 *  Reply-To address); the body plain text. */
export function mailRequest(cfg, f) {
  const text = [
    "A message from the Willtoon contact box.",
    "",
    `Topic: ${f.topic}`,
    `Name: ${f.name || "(not given)"}`,
    `Reply to: ${f.email}`,
    `Page language: ${f.lang}`,
    `Page release: ${f.build}`,
    "",
    "----",
    f.message,
    "",
  ].join("\n");
  return {
    FromEmailAddress: cfg.from,
    Destination: { ToAddresses: [cfg.to] },
    ReplyToAddresses: [f.email],
    Content: { Simple: { Subject: { Data: `Willtoon contact: ${f.topic}`, Charset: "UTF-8" },
      Body: { Text: { Data: text, Charset: "UTF-8" } } } },
  };
}

async function sendMail(cx, cfg, f) {
  const host = `email.${cfg.region}.amazonaws.com`, path = "/v2/email/outbound-emails";
  const body = JSON.stringify(mailRequest(cfg, f));
  const headers = await signRequest({ method: "POST", host, path, region: cfg.region, service: "ses", accessKeyId: cfg.keyId,
    secretAccessKey: cfg.secret, date: new Date(cx.now()), headers: { "Content-Type": "application/json" }, body });
  let r;
  try {
    r = await cx.fetch(`https://${host}${path}`, { method: "POST", headers, body });
  } catch (e) {
    r = null;
  }
  if (!r || !r.ok) {
    // the status and SES's error type (a word such as MessageRejected; its answer body is not read)
    const type = String((r && r.headers.get("x-amzn-ErrorType")) || "").split(":")[0];
    logLine("contact send failed", r ? r.status : 0, /^[A-Za-z]{1,60}$/.test(type) ? type : "-");
    throw downErr(cx.env);
  }
}

/** POST /api/contact. -> {ok: true, code: "contact_sent"} (nothing of the message is sent back) */
export async function send(cx, request, ip, url) {
  const cfg = contactConfig(cx.env);
  if (!cfg) throw offErr(cx.env);
  const text = await readSmall(request);
  let body;
  try {
    body = JSON.parse(text);
  } catch (e) {
    throw err(400, "bad_json", "send a JSON body");
  }
  const f = checkFields(body);
  await checkToken(cx, cfg, f.token, ip, url.hostname);
  const { success } = await cx.env.RATE_CONTACT.limit({ key: `contact:${rateKeyOf(ip)}` });   // (an IPv6 /64 is one key)
  if (!success) throw err(429, "rate_limited_contact", "too many messages from this address in a short time; wait a minute and try again");
  await sendMail(cx, cfg, f);
  return json({ ok: true, code: "contact_sent" }, 200, { "Cache-Control": "no-store" });
}

// ---------------------------------------------------------------- the check frame (GET /api/contact/check)
// Its script is fixed (its hash is in the frame's CSP); the frame's values are attributes of <html>. It renders the
// widget, then posts {wt: "contact-check", token} / {…, state: "ready" | "expired" | "error", h} to the parent, at the
// one origin the frame was asked for. A new check = the page loads the frame again.
export const CHECK_JS = `(function () {
  var d = document.documentElement.dataset, to = d.origin;
  document.body.style.margin = "0";
  function post(m) { m.wt = "contact-check"; window.parent.postMessage(m, to); }
  window.wtCheckReady = function () {
    var small = window.innerWidth < 300;
    try {
      window.turnstile.render("#check", { sitekey: d.sitekey, action: "${ACTION}", theme: d.theme, language: d.lang,
        size: small ? "compact" : "normal",
        callback: function (t) { post({ token: t }); },
        "expired-callback": function () { post({ state: "expired" }); },
        "timeout-callback": function () { post({ state: "expired" }); },
        "error-callback": function () { post({ state: "error" }); } });
      post({ state: "ready", h: small ? 140 : 65 });
    } catch (e) { post({ state: "error" }); }
  };
  var s = document.createElement("script");
  s.src = "${TURNSTILE_JS}";
  s.async = true;
  s.onerror = function () { post({ state: "error" }); };
  document.head.appendChild(s);
})();`;
let checkHash = "";
async function checkHashOf() {
  if (!checkHash) {
    const dg = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(CHECK_JS));
    checkHash = "sha256-" + btoa(String.fromCharCode(...new Uint8Array(dg)));
  }
  return checkHash;
}
// Turnstile's language codes for the page's nine (its list has pt-br, zh-cn and zh-tw, not pt, zh-hans or zh-hant)
// (also the sign-in's check frame: signin_check.js)
export const TS_LANG = { en: "en", ja: "ja", ko: "ko", es: "es", pt: "pt-br", de: "de", ru: "ru", "zh-hans": "zh-cn", "zh-hant": "zh-tw", fr: "fr", id: "id", it: "it", pl: "pl", uk: "uk", vi: "vi" };
export const attr = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

/** The allowed page origin the frame was asked for (?origin=), or null. */
export function pageOrigin(env, url) {
  const want = String(url.searchParams.get("origin") || "").replace(/\/+$/, "");
  const allowed = String(env.ALLOWED_ORIGINS || "").split(",").map((s) => s.trim().replace(/\/+$/, "")).filter(Boolean);
  return want && allowed.includes(want) ? want : null;
}
/** Whether a page origin is this API's own (or no web origin at all). The frame keeps allow-same-origin (Turnstile needs
 *  it), so framed by a page of the API's own origin, Cloudflare's script would run in the page's origin and could reach
 *  the page and its storage, where the keys are kept: such a set-up gets no frame (the page then offers the mailto: link). */
export function ownOrigin(origin, url) {
  let o;
  try { o = new URL(origin).origin; } catch (e) { return true; }
  return o === "null" || o === url.origin;
}

/** GET /api/contact/check?origin=<the page's origin>&lang=<page language>&theme=light|dark -> the frame's HTML */
export async function checkFrame(cx, url) {
  const cfg = contactConfig(cx.env);
  if (!cfg) throw offErr(cx.env);
  const origin = pageOrigin(cx.env, url);
  if (!origin) throw err(403, "origin_refused", "this origin may not call the service");
  if (ownOrigin(origin, url)) throw err(403, "origin_refused", "the check frame is never served to a page of the service's own origin; give the API a host of its own");
  const want = url.searchParams.get("lang");
  const lang = want && Object.hasOwn(TS_LANG, want) ? TS_LANG[want] : "auto";
  const theme = ["light", "dark"].includes(url.searchParams.get("theme")) ? url.searchParams.get("theme") : "auto";
  const html = `<!doctype html><html lang="${attr(lang === "auto" ? "en" : lang)}" data-origin="${attr(origin)}" data-sitekey="${attr(cfg.sitekey)}" data-lang="${attr(lang)}" data-theme="${attr(theme)}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Check</title></head><body><div id="check"></div><script>${CHECK_JS}</script></body></html>`;
  const csp = [`default-src 'none'`, `script-src '${await checkHashOf()}' https://challenges.cloudflare.com`,
    "frame-src https://challenges.cloudflare.com", "connect-src https://challenges.cloudflare.com",
    "img-src https://challenges.cloudflare.com data:", "style-src 'unsafe-inline'", `frame-ancestors ${origin}`,
    "base-uri 'none'", "form-action 'none'",
    // the frame sandboxes itself (no top navigation, no forms, no downloads, no dialogs; scripts and its own origin
    // for Turnstile, pop-ups for its links). Said here, not as the page's <iframe sandbox>: browsers warn about
    // allow-scripts + allow-same-origin on an attribute (a same-origin frame could lift it; this one is the API's)
    "sandbox allow-scripts allow-same-origin allow-popups allow-popups-to-escape-sandbox"].join("; ");
  return new Response(html, { status: 200, headers: { "Content-Type": "text/html; charset=utf-8", "Content-Security-Policy": csp,
    "Cache-Control": "no-store", "Referrer-Policy": "no-referrer", "X-Content-Type-Options": "nosniff" } });
}
