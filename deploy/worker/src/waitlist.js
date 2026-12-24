// SPDX-License-Identifier: AGPL-3.0-only
// The opening alert: while the service is "opening soon" (soon.js), the pop-up of a visitor without an account takes an
// e-mail address for one mail at the opening (web/cloud.js soonWl*). Double opt-in: the address gets one confirmation
// mail; only a confirmed address gets the opening mail (deploy/tools/waitlist_opening.mjs, run by the operator once at
// the opening), and every address is deleted (not confirmed: 7 days after its sign-up; confirmed: 30 days after the
// opening mail; at once from the remove link in any of its mails, or from its confirmation link after the opening).
// Table and functions: schema.sql "the opening alert".
//   POST /api/waitlist {email, lang, age14, turnstile}   the sign-up (the page's origin only; 404 when not opening soon)
//   GET  /api/waitlist/check                             the check frame (Turnstile, as the contact box's)
//   GET / POST /api/waitlist/confirm?t=…&l=…              the confirmation link: a page with one button (a link a mail
//                                                         scanner opens does nothing); its POST confirms (after the
//                                                         opening: says Willtoon is open; its POST deletes the row)
//   GET / POST /api/waitlist/unsubscribe?t=…&l=…          the remove link: the same; its POST (also a mail program's
//                                                         one-click, RFC 8058) deletes the row at once
// The sign-up's checks, in order: the body's size and JSON, the fields (one address, lower-cased; age14 === true; a
// token), the strict limit per network (RATE_WAITLIST), Turnstile's siteverify on this server (TURNSTILE_SECRET, with
// the client's address; the answer must be this widget's action on this Worker's host), the same limit per mailbox (an
// address's "+tag" and Gmail dot spellings count as one: freeguard.js canonicalEmail),
// then the database (waitlist_join decides whether a mail goes: a new address, or one waiting for its confirmation past
// the gap and under the count). The answer is the same whatever the address's state (new, waiting, confirmed, over its
// count), and the mail is sent after the answer (ctx.waitUntil): the answer does not wait for the mail, so it does not
// tell whether an address is on the list (its time differs only by the database's own work). The tokens are 32 random
// bytes each, only in the mail; the table keeps their SHA-256.
// Logs: fixed words and numbers only (no address, no token).
// Settings (all needed; GET /api/info features.waitlist is true only with every one, while opening soon): the vars
// TURNSTILE_SITEKEY (the widget whose secret this Worker holds; may be the sign-in widget's: the actions differ),
// WAITLIST_FROM (the sender, "Willtoon <address>", an address of the mail service's verified domain), CONTACT_TO (named in
// the mail as the sender's contact), the secrets TURNSTILE_SECRET and RESEND_API_KEY, the RATE_WAITLIST binding, and the
// database (SUPABASE_URL, SUPABASE_SERVICE_KEY).
// Resend: resend.com/docs/api-reference/emails/send-email (POST /emails; reply_to, headers). Turnstile:
// developers.cloudflare.com/turnstile/get-started/server-side-validation/ and …/client-side-rendering/ (appearance
// "interaction-only", before-interactive-callback). Neither is called by the tests (fakes).
import { err, json, logLine } from "./http.js";
import { EMAIL_RE, SITEKEY_RE, TS_LANG, attr, pageOrigin, ownOrigin, addressOf, readSmall } from "./contact.js";
import { rateKeyOf } from "./netkey.js";
import { soonOn } from "./soon.js";
import { canonicalEmail } from "./freeguard.js";
import { confirmMail, PAGE_WORDS, wlLang } from "./waitlist_mail.js";

export const ACTION = "waitlist";   // the widget's action: siteverify must answer the same
export const BODY_MAX = 4 * 1024;
export const GAP_MINUTES = 10;      // a second confirmation mail to an address waiting for its confirmation: not sooner
export const MAX_MAILS = 3;         // and at most this many in all
export const PENDING_DAYS = 7;      // not confirmed: deleted this many days after the sign-up
export const AFTER_DAYS = 30;       // confirmed: deleted this many days after the opening mail
const SITEVERIFY = "https://challenges.cloudflare.com/turnstile/v0/siteverify";
export const RESEND_URL = "https://api.resend.com/emails";
const TURNSTILE_JS = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit&onload=wtCheckReady";
const TOKEN_RE = /^[\x21-\x7e]{1,2048}$/;   // a Turnstile token
export const LINK_RE = /^[A-Za-z0-9_-]{43}$/;   // a link token: 32 random bytes, base64url
const FROM_RE = /^(?:[A-Za-z0-9 ._-]{1,40} <([^<>\s]+)>|([^<>\s]+))$/;

const val = (env, k) => (typeof env[k] === "string" && env[k].trim() && !/^YOUR-/i.test(env[k].trim()) ? env[k].trim() : "");

/** The opening alert's settings, or null while any is missing (then it is off: no form in the pop-up, 503 waitlist_off). */
export function waitlistConfig(env = {}) {
  const c = { sitekey: val(env, "TURNSTILE_SITEKEY"), secret: val(env, "TURNSTILE_SECRET"), resend: val(env, "RESEND_API_KEY"),
    from: val(env, "WAITLIST_FROM"), contact: addressOf(env) };
  if (!Object.values(c).every(Boolean) || !SITEKEY_RE.test(c.sitekey)) return null;
  const m = FROM_RE.exec(c.from);
  if (!m || !EMAIL_RE.test(m[1] || m[2])) return null;
  if (!env.RATE_WAITLIST || typeof env.RATE_WAITLIST.limit !== "function") return null;
  if (!val(env, "SUPABASE_URL") || !val(env, "SUPABASE_SERVICE_KEY")) return null;
  return c;
}
/** GET /api/info features.waitlist: while opening soon, with every setting. */
export const waitlistOn = (info, env) => soonOn(info) && !!waitlistConfig(env);

/** The page's origin for the mails' and pages' links back (the first of ALLOWED_ORIGINS), or "". */
export function siteOf(env = {}) {
  const o = String(env.ALLOWED_ORIGINS || "").split(",").map((s) => s.trim().replace(/\/+$/, "")).find(Boolean) || "";
  try { return /^https?:$/.test(new URL(o).protocol) ? new URL(o).origin : ""; } catch (e) { return ""; }
}

/** 32 random bytes, base64url (43 characters). */
export function linkToken() {
  const b = new Uint8Array(32);
  crypto.getRandomValues(b);
  return btoa(String.fromCharCode(...b)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
/** SHA-256 of a text, as 64 hex digits. */
export async function sha256Hex(s) {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(String(s)));
  return [...new Uint8Array(d)].map((x) => x.toString(16).padStart(2, "0")).join("");
}

/** The fields of a sign-up, checked. -> {email (lower case), lang ("en" | "ko" | "ja"), token} */
export function checkFields(body) {
  if (!body || typeof body !== "object" || Array.isArray(body)) throw err(400, "bad_json", "send a JSON object");
  const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
  if (!EMAIL_RE.test(email)) throw err(400, "waitlist_bad_email", "this is not one e-mail address");
  if (body.age14 !== true) throw err(400, "waitlist_age", "the opening alert is for people 14 or older: tick the box");
  const token = typeof body.turnstile === "string" ? body.turnstile : "";
  if (!TOKEN_RE.test(token)) throw err(400, "waitlist_no_check", "the check did not finish; please try again");
  return { email, lang: wlLang(body.lang), token };
}

async function limit(binding, key) {
  const { success } = await binding.limit({ key });
  if (!success) throw err(429, "rate_limited_waitlist", "too many sign-ups from here in a short time; wait a minute and try again");
}

/** Turnstile's siteverify, on this server, with the client's address: this widget's action, on this Worker's host. */
async function checkToken(cx, cfg, token, ip, host) {
  const form = new URLSearchParams({ secret: cfg.secret, response: token });
  if (ip) form.set("remoteip", ip);
  let r, d;
  try {
    r = await cx.fetch(SITEVERIFY, { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: form.toString() });
    d = r.ok ? await r.json() : null;
  } catch (e) {
    d = null;
  }
  if (!r || !r.ok || !d || typeof d !== "object") {
    logLine("waitlist check unreachable", r ? r.status : 0);
    throw err(503, "waitlist_check_unavailable", "the check could not be reached; please try again later");
  }
  if (d.success !== true || d.action !== ACTION || d.hostname !== host)
    throw err(403, "waitlist_check_failed", "the check did not pass; please try again");
}

/**
 * One mail through Resend. mail = {from, to, subject, html, text, reply_to?, headers?}; idem = an Idempotency-Key or "";
 * what = the mail's kind in the failure's log line (fixed words: "waitlist mail", "notice mail").
 * -> {ok, status, name} (name: Resend's error name, or "-"; the answer's body is not kept otherwise; a failure logs its
 * status and that name only)
 */
export async function resendSend(fetchFn, key, mail, idem = "", what = "waitlist mail") {
  let r;
  try {
    r = await fetchFn(RESEND_URL, { method: "POST", headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json",
      ...(idem ? { "Idempotency-Key": idem } : {}) }, body: JSON.stringify({ ...mail, to: [mail.to] }) });
  } catch (e) {
    r = null;
  }
  if (r && r.ok) return { ok: true, status: r.status, name: "-" };
  let name = "-";
  try {
    const n = r ? (await r.json()).name : "";
    if (typeof n === "string" && /^[a-z_]{1,40}$/.test(n)) name = n;
  } catch (e) { /* not JSON */ }
  logLine(what === "notice mail" ? "notice mail failed" : "waitlist mail failed", r ? r.status : 0, name);
  return { ok: false, status: r ? r.status : 0, name };
}

/** The links of a mail: the confirmation page and the remove page on this Worker, in the mail's language. */
export const linkOf = (apiOrigin, kind, token, lang) => `${apiOrigin}/api/waitlist/${kind}?t=${token}&l=${wlLang(lang)}`;

/** The confirmation mail, sent after the answer; a mail that fails gives its count back (waitlist_mail_failed). */
async function sendConfirm(cx, cfg, f, t, site, at) {
  const confirmUrl = linkOf(t.api, "confirm", t.confirm, f.lang), removeUrl = linkOf(t.api, "unsubscribe", t.remove, f.lang);
  const m = confirmMail({ lang: f.lang, site, contact: cfg.contact, at, confirmUrl, removeUrl });
  const r = await resendSend(cx.fetch, cfg.resend, { from: cfg.from, to: f.email, reply_to: cfg.contact, subject: m.subject,
    html: m.html, text: m.text,
    headers: { "List-Unsubscribe": `<${removeUrl}>`, "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" } });
  if (r.ok) return;
  try {
    await cx.ledger.waitlistMailFailed(f.email, t.confirmHash);
  } catch (e) {
    logLine("waitlist mail give-back failed");
  }
}

/** POST /api/waitlist (the caller checked the switch and the page's origin). -> {ok: true, code: "waitlist_ok"} */
export async function join(cx, request, ip, url, origin, ctx) {
  const cfg = waitlistConfig(cx.env);
  if (!cfg) throw err(503, "waitlist_off", "the opening alert is not set up");
  const text = await readSmall(request, BODY_MAX);
  let body;
  try {
    body = JSON.parse(text);
  } catch (e) {
    throw err(400, "bad_json", "send a JSON body");
  }
  const f = checkFields(body);
  await limit(cx.env.RATE_WAITLIST, `wl:${rateKeyOf(ip)}`);   // (an IPv6 /64 is one key)
  await checkToken(cx, cfg, f.token, ip, url.hostname);
  // the mailbox's key: its "+tag" and Gmail dot spellings are one mailbox (freeguard.js canonicalEmail); the row and the
  // mail keep the address as typed
  await limit(cx.env.RATE_WAITLIST, `wl-mail:${(await sha256Hex(canonicalEmail(f.email) || f.email)).slice(0, 32)}`);
  const t = { api: url.origin, confirm: linkToken(), remove: linkToken() };
  t.confirmHash = await sha256Hex(t.confirm);
  const r = await cx.ledger.waitlistJoin(f.email, f.lang, t.confirmHash, await sha256Hex(t.remove), GAP_MINUTES, MAX_MAILS);
  if (r.mail) {
    let site = "";
    try { site = new URL(origin).host; } catch (e) { site = ""; }
    const at = Number.isFinite(Date.parse(r.at)) ? Date.parse(r.at) : cx.now();
    const sending = sendConfirm(cx, cfg, f, t, site, at).catch(() => logLine("waitlist mail failed", 0, "-"));
    if (ctx && typeof ctx.waitUntil === "function") ctx.waitUntil(sending);
    else await sending;
  }
  return json({ ok: true, code: "waitlist_ok" }, 200, { "Cache-Control": "no-store" });
}

// ---------------------------------------------------------------- the pages of the mails' links
const PAGE_CSS = "body{margin:0;background:#f7f5f1;color:#1d1b19;font:16px/1.6 system-ui,-apple-system,'Segoe UI',sans-serif}"
  + "main{max-width:520px;margin:12vh auto 24px;padding:24px 26px;background:#fff;border:1px solid #e3ded6;border-radius:14px}"
  + "h1{font-size:20px;line-height:1.35;margin:0 0 10px}p{margin:0 0 18px}"
  + "button{font:inherit;font-weight:700;color:#fff;background:#c2381f;border:0;border-radius:10px;padding:10px 26px;min-height:44px;cursor:pointer}"
  + "a{color:#c2381f}.b{margin:8px 0 0;font-size:14px}:lang(ko){word-break:keep-all}"
  + "@media (max-width:560px){main{margin:16px;padding:18px}}";
let cssHash = "";
async function cssHashOf() {
  if (!cssHash) {
    const dg = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(PAGE_CSS));
    cssHash = "sha256-" + btoa(String.fromCharCode(...new Uint8Array(dg)));
  }
  return cssHash;
}
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

/** A page: its title and text in the mail's language, a button (a form posting the token back to itself) where it asks. */
async function page(env, lang0, state, o = {}, status = 200, head = false) {
  const lang = wlLang(lang0), W = PAGE_WORDS[lang], w = W[state];
  const site = siteOf(env);
  let host = "Willtoon";
  try { if (site) host = new URL(site).host; } catch (e) { /* the name then */ }
  const text = w.text.replace("{site}", host);
  const form = w.button ? `<form method="post" action="${attr(o.path)}"><input type="hidden" name="t" value="${attr(LINK_RE.test(o.token || "") ? o.token : "")}">`
    + `<input type="hidden" name="l" value="${lang}"><button type="submit">${esc(w.button)}</button></form>` : "";
  const back = site ? `<p class="b"><a href="${attr(site)}/">${esc(W.back)}</a></p>` : "";
  const html = `<!doctype html><html lang="${lang}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">`
    + `<meta name="robots" content="noindex"><title>${esc(w.title)}</title><style>${PAGE_CSS}</style></head>`
    + `<body><main><h1>${esc(w.title)}</h1><p>${esc(text)}</p>${form}${back}</main></body></html>`;
  const csp = [`default-src 'none'`, `style-src '${await cssHashOf()}'`, "form-action 'self'", "frame-ancestors 'none'", "base-uri 'none'"].join("; ");
  return new Response(head ? null : html, { status, headers: { "Content-Type": "text/html; charset=utf-8", "Content-Security-Policy": csp,
    "Cache-Control": "no-store", "Referrer-Policy": "no-referrer", "X-Content-Type-Options": "nosniff", "X-Robots-Tag": "noindex" } });
}

/**
 * GET / HEAD / POST /api/waitlist/confirm and /api/waitlist/unsubscribe (kind "confirm" | "unsubscribe"). A GET only shows
 * the page with its button (nothing changes); the POST (the page's form, or a mail program's one-click with the token in
 * the address) does it. Every link of every mail a row was given works until the row goes (schema.sql waitlist_links),
 * so an unknown token means the row is gone: the confirmation says the link is no longer valid; the remove page says
 * the address is not on the list (the same as after a removal: asking twice is the same as once). After the opening
 * (cx.open: GET /api/info has no opening_soon) the remove link works as before; the confirmation link confirms nothing:
 * its page says Willtoon is open (with the site's link) and its button deletes the row at once (an unknown token: the
 * same page; the row is gone already).
 */
export async function linkPage(cx, request, url, kind) {
  const m = request.method;
  if (m !== "GET" && m !== "HEAD" && m !== "POST") throw err(405, "method", "send a GET or a POST");
  let token = url.searchParams.get("t") || "", lang = url.searchParams.get("l") || "";
  const ask = kind !== "confirm" ? "remove" : cx.open ? "open" : "confirm";
  if (m !== "POST") return page(cx.env, lang, ask, { token, path: url.pathname }, 200, m === "HEAD");
  // its own page's form (Origin: this Worker, or "null" under its no-referrer policy) or a mail program (no Origin)
  const origin = request.headers.get("Origin");
  if (origin && origin !== "null" && origin !== url.origin) throw err(403, "origin_refused", "this origin may not call the service");
  const form = new URLSearchParams(await readSmall(request, 2048));
  token = form.get("t") || token;
  lang = form.get("l") || lang;
  try {
    if (kind === "confirm") {
      const r = LINK_RE.test(token) ? await cx.ledger.waitlistConfirm(await sha256Hex(token), !!cx.open) : { state: "unknown" };
      if (cx.open) return page(cx.env, lang || r.lang, "opened");
      return page(cx.env, lang || r.lang, ["confirmed", "already"].includes(r.state) ? r.state : "unknown");
    }
    if (LINK_RE.test(token)) await cx.ledger.waitlistUnsubscribe(await sha256Hex(token));
    return page(cx.env, lang, "removed");
  } catch (e) {
    logLine("waitlist link failed", kind, (e && e.code) || "error");
    return page(cx.env, lang, "error", {}, 503);
  }
}

// ---------------------------------------------------------------- the check frame (GET /api/waitlist/check)
// As the contact box's (contact.js checkFrame), with this widget's action and tag, out of sight until Cloudflare asks
// for a tick (appearance "interaction-only"): then it says {state: "interactive", h} and the pop-up shows the frame; a
// token: {token}; ready / expired / error as the others.
export const WL_JS = `(function () {
  var d = document.documentElement.dataset, to = d.origin;
  document.body.style.margin = "0";
  function post(m) { m.wt = "waitlist-check"; window.parent.postMessage(m, to); }
  window.wtCheckReady = function () {
    var small = window.innerWidth < 300;
    try {
      window.turnstile.render("#check", { sitekey: d.sitekey, action: "${ACTION}", theme: d.theme, language: d.lang,
        size: small ? "compact" : "normal", appearance: "interaction-only",
        callback: function (t) { post({ token: t }); },
        "before-interactive-callback": function () { post({ state: "interactive", h: small ? 140 : 65 }); },
        "after-interactive-callback": function () { post({ state: "quiet" }); },
        "expired-callback": function () { post({ state: "expired" }); },
        "timeout-callback": function () { post({ state: "expired" }); },
        "error-callback": function () { post({ state: "error" }); } });
      post({ state: "ready" });
    } catch (e) { post({ state: "error" }); }
  };
  var s = document.createElement("script");
  s.src = "${TURNSTILE_JS}";
  s.async = true;
  s.onerror = function () { post({ state: "error" }); };
  document.head.appendChild(s);
})();`;
let jsHash = "";
async function jsHashOf() {
  if (!jsHash) {
    const dg = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(WL_JS));
    jsHash = "sha256-" + btoa(String.fromCharCode(...new Uint8Array(dg)));
  }
  return jsHash;
}

/** GET /api/waitlist/check?origin=<the page's origin>&lang=<page language>&theme=light|dark -> the frame's HTML */
export async function checkFrame(cx, url) {
  const cfg = waitlistConfig(cx.env);
  if (!cfg) throw err(503, "waitlist_off", "the opening alert is not set up");
  const origin = pageOrigin(cx.env, url);
  if (!origin) throw err(403, "origin_refused", "this origin may not call the service");
  if (ownOrigin(origin, url)) throw err(403, "origin_refused", "the check frame is never served to a page of the service's own origin; give the API a host of its own");
  const want = url.searchParams.get("lang");
  const lang = want && Object.hasOwn(TS_LANG, want) ? TS_LANG[want] : "auto";
  const theme = ["light", "dark"].includes(url.searchParams.get("theme")) ? url.searchParams.get("theme") : "auto";
  const html = `<!doctype html><html lang="${attr(lang === "auto" ? "en" : lang)}" data-origin="${attr(origin)}" data-sitekey="${attr(cfg.sitekey)}" data-lang="${attr(lang)}" data-theme="${attr(theme)}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Check</title></head><body><div id="check"></div><script>${WL_JS}</script></body></html>`;
  const csp = [`default-src 'none'`, `script-src '${await jsHashOf()}' https://challenges.cloudflare.com`,
    "frame-src https://challenges.cloudflare.com", "connect-src https://challenges.cloudflare.com",
    "img-src https://challenges.cloudflare.com data:", "style-src 'unsafe-inline'", `frame-ancestors ${origin}`,
    "base-uri 'none'", "form-action 'none'",
    "sandbox allow-scripts allow-same-origin allow-popups allow-popups-to-escape-sandbox"].join("; ");
  return new Response(html, { status: 200, headers: { "Content-Type": "text/html; charset=utf-8", "Content-Security-Policy": csp,
    "Cache-Control": "no-store", "Referrer-Policy": "no-referrer", "X-Content-Type-Options": "nosniff" } });
}

/**
 * The daily clean-up (src/index.js dailyJob): schema.sql waitlist_clean. -> {pending, sent} (rows deleted), or null on a
 * database without the opening alert (an alarm line only where it is set up).
 */
export async function waitlistDaily(env, ledger) {
  try {
    const r = await ledger.waitlistClean(PENDING_DAYS, AFTER_DAYS);
    logLine("waitlist clean-up pending", r.pending, "sent", r.sent);
    return r;
  } catch (e) {
    if (e && e.dbCode === "PGRST202") {
      if (waitlistConfig(env)) logLine("alarm: waitlist_clean missing: run schema.sql");
      return null;
    }
    logLine("waitlist clean-up failed", (e && e.code) || "error");
    throw e;
  }
}
