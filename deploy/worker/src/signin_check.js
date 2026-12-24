// SPDX-License-Identifier: AGPL-3.0-only
// The sign-in's Turnstile check (the free allowance's guards, 2026-12-17). The page's "Send me a sign-in link" asks the
// sign-in service (Supabase Auth, POST /auth/v1/otp) to send a mail; with Supabase's own captcha switched on
// (Authentication > Attack Protection: Turnstile + the widget's secret key), that call needs a Turnstile token
// (`gotrue_meta_security.captcha_token`), which Supabase checks with Cloudflare itself: the Worker holds no secret for it.
// The token comes from this check frame, GET /api/signin/check, made exactly as the contact box's (contact.js): Cloudflare's
// script runs in the frame on the API's origin, never in the page (whose origin holds the keys), the frame is never
// served to a page of the API's own origin, and it hands the token by postMessage to the one page origin it was asked
// for. Its own widget (TURNSTILE_SIGNIN_SITEKEY, a public setting; its hostname list must hold this Worker's host) and
// its own action ("signin"), so a contact token and a sign-in token are never the same widget's. GET /api/info
// features.signin_check = true while the site key is set: the page then shows the check and sends the token.
// Order to switch it on (RUNBOOK): the site key + deploy first, then Supabase's captcha setting (the other way round,
// every sign-in mail is refused until the page sends tokens).
// The Google button is not behind the check: Supabase Auth checks no captcha on its OAuth redirect (GET /authorize), so a
// check there would decide nothing; a Google account costs us no mail, and the free allowance's guards apply to it too.
import { err } from "./http.js";
import { SITEKEY_RE, TS_LANG, attr, pageOrigin, ownOrigin } from "./contact.js";

const TURNSTILE_JS = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit&onload=wtCheckReady";
export const ACTION = "signin";

/** The sign-in widget's public site key (TURNSTILE_SIGNIN_SITEKEY), or "" when it is not set. */
export function sitekeyOf(env = {}) {
  const v = typeof env.TURNSTILE_SIGNIN_SITEKEY === "string" ? env.TURNSTILE_SIGNIN_SITEKEY.trim() : "";
  return v && !/^YOUR-/i.test(v) && SITEKEY_RE.test(v) ? v : "";
}

// the frame's one script (its hash is in the frame's CSP); as contact.js CHECK_JS, with this widget's action and tag
export const SIGNIN_JS = `(function () {
  var d = document.documentElement.dataset, to = d.origin;
  document.body.style.margin = "0";
  function post(m) { m.wt = "signin-check"; window.parent.postMessage(m, to); }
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
let jsHash = "";
async function hashOf() {
  if (!jsHash) {
    const dg = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(SIGNIN_JS));
    jsHash = "sha256-" + btoa(String.fromCharCode(...new Uint8Array(dg)));
  }
  return jsHash;
}

/** GET /api/signin/check?origin=<the page's origin>&lang=<page language>&theme=light|dark -> the frame's HTML */
export async function checkFrame(cx, url) {
  const sitekey = sitekeyOf(cx.env);
  if (!sitekey) throw err(503, "signin_check_off", "the sign-in check is not set up");
  const origin = pageOrigin(cx.env, url);
  if (!origin) throw err(403, "origin_refused", "this origin may not call the service");
  if (ownOrigin(origin, url)) throw err(403, "origin_refused", "the check frame is never served to a page of the service's own origin; give the API a host of its own");
  const want = url.searchParams.get("lang");
  const lang = want && Object.hasOwn(TS_LANG, want) ? TS_LANG[want] : "auto";
  const theme = ["light", "dark"].includes(url.searchParams.get("theme")) ? url.searchParams.get("theme") : "auto";
  const html = `<!doctype html><html lang="${attr(lang === "auto" ? "en" : lang)}" data-origin="${attr(origin)}" data-sitekey="${attr(sitekey)}" data-lang="${attr(lang)}" data-theme="${attr(theme)}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Check</title></head><body><div id="check"></div><script>${SIGNIN_JS}</script></body></html>`;
  const csp = [`default-src 'none'`, `script-src '${await hashOf()}' https://challenges.cloudflare.com`,
    "frame-src https://challenges.cloudflare.com", "connect-src https://challenges.cloudflare.com",
    "img-src https://challenges.cloudflare.com data:", "style-src 'unsafe-inline'", `frame-ancestors ${origin}`,
    "base-uri 'none'", "form-action 'none'",
    "sandbox allow-scripts allow-same-origin allow-popups allow-popups-to-escape-sandbox"].join("; ");
  return new Response(html, { status: 200, headers: { "Content-Type": "text/html; charset=utf-8", "Content-Security-Policy": csp,
    "Cache-Control": "no-store", "Referrer-Policy": "no-referrer", "X-Content-Type-Options": "nosniff" } });
}
