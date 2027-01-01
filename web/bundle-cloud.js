// /static/cloud.js
// SPDX-License-Identifier: AGPL-3.0-only
// Comic translation app: the cloud mode (the site of deploy/site + the Worker of deploy/worker; GET /api/info features.cloud).
// The hosted service speaks only the sealed dialect (docs/CONTRACT.md §5.2, deploy/PRIVACY_DESIGN.md): everything the user
// uploads is sealed here with the project's key before it leaves the browser, titles and the project's detail are opened
// here, pictures are fetched as sealed bytes, opened and shown from memory (blob: addresses), and every task goes out as
// an envelope sealed to the GPU job. The keys: web/keys.js (WTCrypto of web/crypto.js). Also: sign-in with Supabase Auth
// by plain fetch (no vendor script), polling instead of live events, the account (credits, free pages, buy buttons), the
// legal footer, and the .cbz zipped in the page. Loaded after app.js; on a local server cloudStart() returns at once.
"use strict";
// epoch: +1 each time an account leaves the page (cloudWipe); user: the account whose things the page shows;
// pics: path -> {wait, url (blob:), used} (opened pictures); links: path -> {url, until} (presigned links of sealed files);
// det: {id, rev, det} the open project's opened detail; gpuBuild: the GPU job's release last seen (status.json build);
// pageDrops: "id|page" -> {rev, upd, at, seen} the 🗑 page deletes this tab sent whose drawing is still to remove (cloudPageAct);
// keep: {id, more, busy} the project the "download now?" box asks about, and the others it speaks for; keepSeen: "user|id" answered in this visit (keepMark);
// keepCd: the one timer of the deletion countdowns (keepPaint)
const CLOUD = { on: false, f: {}, sess: null, acct: null, refreshing: null, timer: null, poll: null, pics: new Map(),
  picQ: new Map(), links: new Map(), det: null, active: new Set(), msg: null, wired: false, epoch: 0, user: "", gpuBuild: "", pinKid: "",
  pageDrops: new Map(), keep: null, keepSeen: new Set(), keepT: null, keepCd: null,
  open: new Map(), begun: null,   // tasks sent without an answer (cloudSend), a project's start among them (cloudUpload)
  ups: new Map(), cut: new Set() };   // the projects this page sends files of: id -> gives its lock back; those cut off (upOn)
const SESS_KEY = "transapp_session_v1";
const SI_VIA_KEY = "transapp_signin_via";   // sessionStorage (this tab): the provider a sign-in went to (siProvider, sessLoad)
// the sign-ins this browser started: a provider's in this tab {verifier, until} (PKCE; sessionStorage, read once at
// the next load); the e-mail's in this browser, a short list [{email, nonce, until}] (localStorage: its link opens in a new
// tab; one per address, newest last), all gone once signed in, by any way (CLOUD.siPend: the one this tab asked for, kept
// over a reload by its address in SI_TAB_KEY: its address filled in; the 6-digit code counts for the started one typed)
const SI_PKCE_KEY = "transapp_signin_pkce", SI_PEND_KEY = "transapp_signin_pending", SI_TAB_KEY = "transapp_signin_tab";
const UP_CUT_KEY = "transapp_upload_cut";   // sessionStorage (this tab): the projects whose files are on their way [{id, user, left}] (upOn)
const SI_PEND_S = 3600;   // = the e-mail's code and link (Email OTP Expiration, deploy/RUNBOOK.md E4)
const SI_PEND_N = 5;      // started e-mail sign-ins kept (two addresses in one browser: both work)
// 📏 the hosted GPU job's size line in megapixels (= deploy/modal_app.py READ_PAGE_MP; tests/test_size_line.py keeps
// the two the same): the upload hint #mg-size-note says it
const SIZE_LINE_MP = 4;
// the box with the Buy buttons, in Korean only: a purchase by a person under 19 without a parent's consent can be
// cancelled (민법 제5조). Korean law, so no other language has the line, and it is not in the language packs.
const BUY_MINOR_KO = "19세 미만이 보호자 동의 없이 결제하면 본인이나 보호자가 취소할 수 있어요.";
const real =(v) => typeof v === "string" && !!v.trim() && !/^YOUR-/i.test(v.trim());   // a placeholder counts as no value

// ---------------------------------------------------------------- Supabase Auth (REST, /auth/v1). Supabase docs read
// 2026-11-24: the publishable key goes in the "apikey" header (guides/api/api-keys); POST /otp {email, create_user} sends a
// magic link that also carries a 6-digit code ({{ .Token }} in the e-mail template; guides/auth/auth-email-passwordless);
// POST /verify {type: "email", email, token}, POST /token?grant_type=refresh_token {refresh_token} -> a session
// {access_token, refresh_token, expires_in, token_type, user}. Sign-in safety (supabase/auth internal/api/verify.go,
// pkce.go, token.go, models/user.go, read 2026-12-18): a session in the URL fragment (#access_token=…, the implicit flow)
// is never taken: anyone can put one in a link (a forwarded e-mail link or a made-up address would sign the visitor in
// to someone else's account). The e-mail's link (deploy/EMAIL_TEMPLATES.md) is this page with
// #token_hash={{ .TokenHash }}&type=email: POST /verify {type: "email", token_hash} gives the session, sent only when this
// browser started an e-mail sign-in, and kept only for an address it asked for; anywhere else nothing is sent, so the link and its
// 6-digit code stay good for the browser that asked (the service's own link, GET /verify, would use both up wherever it
// is opened: user.Confirm / user.Recover clear the one token behind them). Providers: PKCE, /authorize carries
// code_challenge + code_challenge_method "s256", the way back ?code=, which POST /token?grant_type=pkce {auth_code,
// code_verifier} turns into a session only with this tab's code_verifier (within 5 minutes).
const authBase = () => String(CLOUD.f.signin?.url || "").replace(/\/+$/, "") + "/auth/v1";
async function authCall(path, body, bearer, method = "POST") {
  const headers = { apikey: CLOUD.f.signin?.key || "", "Content-Type": "application/json" };
  if (bearer) headers.Authorization = "Bearer " + bearer;
  let r;
  try { r = await fetch(authBase() + path, { method, headers, body: JSON.stringify(body || {}) }); }
  catch (e) { const n = new Error(t("toast.netFail")); n.net = true; throw n; }
  let d = null; try { d = await r.json(); } catch (e) { d = null; }
  if (!r.ok) {
    const e = new Error((d && (d.error_description || d.msg || d.message || d.error)) || String(r.status));
    e.status = r.status; e.code = (d && (d.error_code || (typeof d.error === "string" ? d.error : ""))) || ""; throw e;
  }
  return d;
}
// the sign-in service's refusals in the page's own words, with what to do; its English text never shows.
// what: "send" (the e-mail), "code" (the 6-digit code), "link" (back from the e-mail link or a sign-in service)
function authErrText(e, what) {
  const code = String(e?.code || ""), msg = String(e?.message || ""), st = Number(e?.status || 0);
  if (e?.net) return t("toast.netFail");
  // "opening soon": the sign-in service took no new account (its sign-ups are off), by e-mail or with Google
  if (soonOn() && SOON_REFUSED.test(code + " " + msg)) return soonT("signup");
  // back from a sign-in with Google (siProvider marked this tab): no e-mail link and no code was used, whatever the
  // service's words say (a cancel at Google: access_denied; a sign-in that took too long: bad_oauth_state, "… expired")
  if (what === "link" && e?.via) return t("cloud.codeFail");
  if (st === 429 || /rate_limit|rate limit/i.test(code + " " + msg)) return t("cloud.sendLimit");
  // the sign-in service's captcha (Supabase Auth: captcha_failed) refused the check's token: a new check, then again
  if (what === "send" && /captcha/i.test(code + " " + msg)) return fgT("cloud.siCheckFail");
  if (what === "send") return t("cloud.sendFail");
  if (code === "elsewhere") return t("cloud.linkElsewhere");   // an e-mail link opened where no sign-in was started (sessLoad)
  if (code === "otp_expired" || /expired|invalid/i.test(msg)) return t(what === "link" ? "cloud.linkBad" : "cloud.codeBad");
  return t("cloud.codeFail");
}
function jwtClaims(tok) {
  try { return JSON.parse(decodeURIComponent(escape(atob(String(tok).split(".")[1].replace(/-/g, "+").replace(/_/g, "/"))))); }
  catch (e) { return {}; }
}
// PKCE (RFC 7636): the verifier = 64 characters of [A-Za-z0-9_-] (48 random bytes); its challenge = base64url(SHA-256)
const pkceB64 = (b) => btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const pkceVerifier = () => pkceB64(crypto.getRandomValues(new Uint8Array(48)));
const pkceChallenge = async (v) => pkceB64(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(v)));
const mailOf = (s) => String(s?.user?.email || jwtClaims(s?.access_token).email || "").trim().toLowerCase();
// this tab's provider sign-in {verifier, until}, taken (removed) as it is read; null when absent, unreadable or past its time
function siPkceTake() {
  let p = null;
  try { p = JSON.parse(sessionStorage.getItem(SI_PKCE_KEY) || "null"); sessionStorage.removeItem(SI_PKCE_KEY); } catch (e) { p = null; }
  return p && typeof p.verifier === "string" && Number(p.until) > Date.now() / 1000 ? p : null;
}
// this browser's started e-mail sign-ins in their time {live: [{email, nonce, until}], past: one ran out (removed now)}
function siPendList() {
  let l = [];
  try { l = JSON.parse(localStorage.getItem(SI_PEND_KEY) || "[]"); } catch (e) { l = []; }
  if (!Array.isArray(l)) l = l && typeof l === "object" ? [l] : [];
  const now = Date.now() / 1000, ok = l.filter((p) => typeof p?.email === "string" && typeof p.nonce === "string");
  const live = ok.filter((p) => Number(p.until) > now);
  if (live.length !== l.length) siPendPut(live);
  return { live, past: live.length < ok.length };
}
function siPendPut(l) {
  try { if (l.length) localStorage.setItem(SI_PEND_KEY, JSON.stringify(l.slice(-SI_PEND_N))); else localStorage.removeItem(SI_PEND_KEY); }
  catch (e) { /* storage blocked: the code only, in this tab */ }
}
// signed in (by the link, the code or a provider): nothing of the started e-mail sign-ins is left (this tab, this browser)
function siPendClear() {
  CLOUD.siPend = null; $("#si-email").value = "";   // (after a sign-out's reload the browser would fill it in again, for whoever comes next)
  try { localStorage.removeItem(SI_PEND_KEY); } catch (e) { /* ignore */ }
  try { sessionStorage.removeItem(SI_TAB_KEY); } catch (e) { /* ignore */ }
}
// signed out at the load, with a started e-mail sign-in of this browser: its 6-digit code can be typed here (a reloaded
// tab, or one opened again after "check your e-mail": the note and the e-mails say to type the code there). The code row
// shows; the address is filled in only in the tab that asked (SI_TAB_KEY, kept over its reload): another tab may be
// another person on a shared browser (S9-1), who types the address (siVerify takes the started sign-in it names). The box
// still opens only on Sign in / what needs an account
function siRestore() {
  if (CLOUD.siPend) return;
  const l = siPendList().live;
  if (!l.length) return;
  let mine = "";
  try { mine = sessionStorage.getItem(SI_TAB_KEY) || ""; } catch (e) { mine = ""; }
  CLOUD.siPend = l.find((p) => p.email === mine) || null;
  if (CLOUD.siPend) $("#si-email").value = CLOUD.siPend.email;
  $("#si-code-row").hidden = false;
}
const cloudToken = () => CLOUD.sess?.access_token || "";
const cloudUser = () => jwtClaims(cloudToken()).sub || "";
// lang: the interface language the sign-in service holds for this account (user_metadata.lang, read by the sign-in
// e-mails only): from the session's user when the answer carries it, else from the token, else what this page last set
const metaLangOf = (m) => (m && typeof m === "object" && typeof m.lang === "string" ? m.lang : null);
function sessSave(s) {
  const now = Date.now() / 1000, c = jwtClaims(s.access_token);
  const same = !!CLOUD.sess && jwtClaims(CLOUD.sess.access_token).sub === c.sub;
  const lang = metaLangOf(s.user?.user_metadata) ?? metaLangOf(c.user_metadata) ?? (same ? CLOUD.sess.lang : null) ?? (typeof s.lang === "string" ? s.lang : "");
  CLOUD.sess = { access_token: s.access_token, refresh_token: s.refresh_token || CLOUD.sess?.refresh_token || "",
    expires_at: Number(s.expires_at) || (s.expires_in ? now + Number(s.expires_in) : c.exp || now + 3600), email: s.user?.email || c.email || "", lang };
  try { localStorage.setItem(SESS_KEY, JSON.stringify(CLOUD.sess)); } catch (e) { /* storage blocked: this visit only */ }
  clearTimeout(CLOUD.timer);   // refreshed a minute before it runs out (also when nothing is asked meanwhile)
  CLOUD.timer = setTimeout(() => cloudRefresh(), Math.max(5, CLOUD.sess.expires_at - now - 60) * 1000);
}
function sessClear() {
  CLOUD.sess = null; clearTimeout(CLOUD.timer);
  buyEnd();   // (a purchase on its way was this account's)
  try { localStorage.removeItem(SESS_KEY); } catch (e) { /* ignore */ }
}
function sessLoad() {
  try { const s = JSON.parse(localStorage.getItem(SESS_KEY) || "null"); if (s?.access_token) CLOUD.sess = s; } catch (e) { CLOUD.sess = null; }
  // back from Polar's checkout (its success URL is this site): Polar adds ?customer_session_token=, a session of its
  // customer portal for the buyer (orders, billing details, payment methods; polar.sh/docs/features/customer-portal,
  // read 2026-12-10). Out of the address bar and this page's history entry at once; the rest of the address is kept
  const q = new URLSearchParams(location.search);
  if (q.has("customer_session_token")) {
    q.delete("customer_session_token");
    CLOUD.buyHere = true;   // (this page asks for the credits: cloudAcctLoad, buyStart)
    const rest = String(q);
    history.replaceState(null, "", location.pathname + (rest ? "?" + rest : "") + location.hash);
  }
  // back from the e-mail link (#token_hash=: siCodeBack) or an OAuth provider (?code=, PKCE: siCodeBack), or an error in
  // the fragment (and the query). via: this tab went to a provider (siProvider); read once, whatever comes back (a
  // sign-in, an error, or the browser's Back), as the tab's code_verifier
  let via = "";
  try { via = sessionStorage.getItem(SI_VIA_KEY) || ""; sessionStorage.removeItem(SI_VIA_KEY); } catch (e) { via = ""; }
  const pk = siPkceTake(), pl = siPendList();   // (the e-mail's: kept in their time, a past one goes)
  const h = new URLSearchParams(location.hash.replace(/^#/, ""));
  const q2 = new URLSearchParams(location.search);
  const hasErr = (p) => !!(p.get("error_description") || p.get("error") || p.get("error_code"));
  // an error's words: the fragment's (an e-mail link's; a provider's too), else, after a provider, the query's (the
  // sign-in service puts a provider's error in both and means to drop the fragment's: supabase/auth
  // internal/api/external.go redirectErrors, "TODO: deprecate returning error details in the query fragment")
  // a session in the fragment is never taken: only taken out of the address bar
  const tok = h.has("access_token") || h.has("refresh_token");
  const src = tok ? null : hasErr(h) ? h : via && hasErr(q2) ? q2 : null;
  const code = src ? "" : q2.get("code") || "", hash = tok || src ? "" : h.get("token_hash") || "";
  if (src) CLOUD.msg = { code: src.get("error_code") || src.get("error") || "", message: src.get("error_description") || "", via };
  // the e-mail's link: sent (siCodeBack) only with an e-mail sign-in this browser started (kept until signed in: a link
  // that is not of their addresses does not end them). None: not sent (the link and its code stay good where they were
  // asked for), the box says so; past its time: the link ran out with it
  else if (hash) {
    if (pl.live.length) CLOUD.back = { hash, emails: pl.live.map((p) => p.email), via: "" };
    else CLOUD.msg = { code: pl.past ? "otp_expired" : "elsewhere", message: "", via: "" };
  }
  // ?code=: exchanged (siCodeBack) only after a provider, with this tab's code_verifier. Else: dropped, nothing sent or saved
  else if (code && via && pk) CLOUD.back = { code, verifier: pk.verifier, via };
  if (tok || src || hash || q2.has("code")) {
    // out of the address bar: the fragment, the code and the query's error words; the rest of the query is kept
    if (src) for (const k of ["error", "error_code", "error_description"]) q2.delete(k);
    q2.delete("code");
    const rest = String(q2);
    history.replaceState(null, "", location.pathname + (rest ? "?" + rest : ""));
  }
}
// back with the e-mail's #token_hash= or a provider's ?code= (sessLoad): one POST /verify {type: "email", token_hash}, or
// one exchange with the tab's code_verifier; the e-mail's must give a session of an address this browser asked for (else
// that session ends at once). Refused: said on the sign-in box (the link's words); the e-mail's sign-ins stay for their own
// links and codes
async function siCodeBack() {
  const b = CLOUD.back; CLOUD.back = null;
  if (!b) return;
  try {
    const s = b.hash ? await authCall("/verify", { type: "email", token_hash: b.hash })
      : await authCall("/token?grant_type=pkce", { auth_code: b.code, code_verifier: b.verifier });
    if (b.hash && !b.emails.includes(mailOf(s))) {
      authCall("/logout?scope=local", {}, s.access_token).catch(() => {});
      throw Object.assign(new Error("not the address asked for"), { code: "email_mismatch" });
    }
    siPendClear();   // (a provider's sign-in too)
    sessSave(s);
  } catch (e) { CLOUD.msg = { code: e.code || "", message: e.message || "", status: e.status, net: e.net, via: b.via }; }
}
// one refresh at a time; false = no new token: refused, the sign-in is gone (CLOUD.sess is null, the sign-in box opens), or
// the sign-in service has trouble (no answer, 5xx, 429, 408, 402 = its quota is used up): the session stays and the next
// request tries again
function cloudRefresh() {
  if (!CLOUD.sess?.refresh_token) return Promise.resolve(false);
  if (!CLOUD.refreshing) {
    CLOUD.refreshing = authCall("/token?grant_type=refresh_token", { refresh_token: CLOUD.sess.refresh_token })
      .then((s) => { sessSave(s); return true; }, (e) => { if (e.status >= 400 && e.status < 500 && ![402, 408, 429].includes(e.status)) sessClear(); return false; })
      .finally(() => { CLOUD.refreshing = null; });
  }
  return CLOUD.refreshing;
}
async function cloudFresh() {
  if (CLOUD.sess && CLOUD.sess.expires_at - Date.now() / 1000 < 60) await cloudRefresh();
}
const redirectTo = () => location.origin + location.pathname;
function siBoxesOk() {
  if ($("#si-age").checked && $("#si-terms").checked) return true;
  siMsg(() => t("cloud.needBoxes"), true); return false;
}
// text: a recipe (web/i18n.js tSay: a new page language words it again), or a sentence that stays as it came
function siMsg(text, err = false) { const m = $("#si-msg"); m.hidden = !tSay(m, text || ""); m.classList.toggle("err", err); }
// ---------------------------------------------------------------- the sign-in's check (free-credit abuse guards)
// While GET /api/info features.signin_check is true, "Send me a sign-in link" needs a Cloudflare Turnstile token: the
// sign-in service (Supabase Auth's captcha setting) checks it before it sends a mail. The check runs in a frame of the
// API's own origin (GET /api/signin/check; deploy/worker/src/signin_check.js), never in this page, as the contact box's
// (web/contact.js): the frame hands the token by postMessage to this page's origin only. A token is good for one send;
// the frame is loaded again after each. Never a frame of this page's own origin (the frame keeps allow-same-origin for
// Turnstile): then no check, and the send goes without a token (the service refuses it while its captcha is on).
// The Google button needs no check: the sign-in service checks none on its redirect.
// FG_EN: these texts in English until the language packs word them (web/i18n.js; fgT takes a pack's words first)
const FG_EN = {
  "cloud.siCheckWait": "Loading a quick check…",
  "cloud.siCheckNeed": "Please finish the quick check above first.",
  "cloud.siCheckLoad": "The check could not load. Please reload the page and try again.",
  "cloud.siCheckFail": "The check did not pass. Please do the check again, then send again.",
  "acct.freeBlock.mailbox": "No free credits on this account: this e-mail address has already had them on another account. Bought credits work as usual.",
  "acct.freeBlock.disposable": "There are no free credits for this kind of e-mail address. Bought credits work as usual.",
  "acct.freeBlock.ip": "There are no free credits on this account for now, because several new accounts came from the same network. We look again every day. Bought credits work as usual.",
  "acct.freeBlock.no_mail": "No free credits on this account: it has no e-mail address. Bought credits work as usual.",
  "acct.refused": "This account can't be used right now. If you think this is a mistake, please write to contact@willtoon.com.",
  "cloud.gpuWait": "Waiting in line",
};
const fgT = (k, vars) => (I18N.en && k in I18N.en ? t(k, vars) : FG_EN[k] || k);
// the account's block on buying in words ("" for none): {why: "refunds", until} or {why: "dispute", days} (days: the
// most it lasts when the reseller tells no end, from the Worker; a whole number of days, else the notice is not shown)
const PAY_BLOCK_UNTIL_RE = /^\d{4}-\d{2}-\d{2}T/;
function payBlockText(b) {
  if (!b || typeof b !== "object") return "";
  if (b.why === "dispute" && Number.isInteger(b.days) && b.days > 0 && b.days < 10000) return t("acct.payBlock.dispute", { days: fmtN(b.days) });
  if (b.why === "refunds" && PAY_BLOCK_UNTIL_RE.test(String(b.until || ""))) return t("acct.payBlock.refunds", { date: fmtDay(b.until) });
  return "";
}
const SI = { on: false, origin: "", token: "", ready: false, timer: 0 };
const SI_TOKEN_RE = /^[\x21-\x7e]{1,2048}$/;
function siCheckSay(text) { const w = $("#si-check-wait"); if (w) w.hidden = !tSay(w, text || ""); }
function siCheckLoad() {
  const row = $("#si-check-row"), f = $("#si-check");
  if (!row || !f) return;
  clearTimeout(SI.timer);
  SI.token = ""; SI.ready = false;
  let o = "";
  try { o = new URL(apiUrl("/api/signin/check"), location.href).origin; } catch (e) { o = ""; }
  SI.on = !!CLOUD.f?.signin_check && !!o && o !== "null" && o !== location.origin;
  SI.origin = SI.on ? o : "";
  row.hidden = !SI.on;
  if (!SI.on) { f.setAttribute("src", "about:blank"); siCheckSay(""); return; }
  const theme = document.documentElement.getAttribute("data-theme")
    || (typeof matchMedia === "function" && matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light");
  f.style.height = "";
  siCheckSay(() => fgT("cloud.siCheckWait"));
  f.src = apiUrl("/api/signin/check") + "?" + new URLSearchParams({ origin: location.origin, lang: uiLang(), theme }).toString();
  SI.timer = setTimeout(() => { if (!SI.ready && !$("#signin").hidden) siCheckSay(() => fgT("cloud.siCheckLoad")); }, 20000);
}
function siCheckStop() {
  clearTimeout(SI.timer);
  SI.token = ""; SI.ready = false;
  const f = $("#si-check"); if (f) f.setAttribute("src", "about:blank");
}
window.addEventListener("message", (e) => {
  const f = $("#si-check");
  if (!f || !SI.origin || e.source !== f.contentWindow || e.origin !== SI.origin) return;
  const d = e.data;
  if (!d || typeof d !== "object" || d.wt !== "signin-check") return;
  if (typeof d.token === "string") {
    if (SI_TOKEN_RE.test(d.token)) { SI.token = d.token; if ($("#si-msg").classList.contains("err")) siMsg(""); }
    return;
  }
  if (d.state === "ready") {
    SI.ready = true; clearTimeout(SI.timer); siCheckSay("");
    const h = Number(d.h);
    if (h >= 50 && h <= 200) f.style.height = h + "px";
  } else if (d.state === "expired") {
    SI.token = "";
  } else if (d.state === "error") {
    SI.token = ""; siCheckSay(() => fgT(SI.ready ? "cloud.siCheckFail" : "cloud.siCheckLoad"));
  }
});
async function siSend() {
  const email = $("#si-email").value.trim();
  if (!siBoxesOk()) return;
  if (!/^\S+@\S+\.\S+$/.test(email)) { siMsg(() => t("cloud.needEmail"), true); $("#si-email").focus(); return; }
  if (SI.on && !SI.token) { siMsg(() => fgT("cloud.siCheckNeed"), true); return; }
  $("#si-send").disabled = true;
  const token = SI.token;
  try {
    // data: kept with a new account as user_metadata (the sign-in e-mails are written in this language; one of the page's 15)
    // gotrue_meta_security.captcha_token: the check's token, which the sign-in service verifies with Cloudflare
    await authCall("/otp?redirect_to=" + encodeURIComponent(redirectTo()), { email, create_user: true, data: { lang: uiLang() },
      ...(token ? { gotrue_meta_security: { captcha_token: token } } : {}) });
    // the started sign-in: its link and its 6-digit code count in this browser (sessLoad, siVerify; the code in this
    // tab, also after a reload: siRestore), for this address only; an older one of another address stays (one per address)
    const p = { email: email.toLowerCase(), nonce: pkceVerifier().slice(0, 22), until: Date.now() / 1000 + SI_PEND_S };
    CLOUD.siPend = p;
    siPendPut([...siPendList().live.filter((x) => x.email !== p.email), p]);
    try { sessionStorage.setItem(SI_TAB_KEY, p.email); } catch (e) { /* storage blocked: the code only, in this tab */ }
    siMsg(() => t("cloud.sent", { email }));
    $("#si-code-row").hidden = false; $("#si-code").focus();
  } catch (e) { siMsg(() => authErrText(e, "send"), true); }
  finally {
    $("#si-send").disabled = false;
    if (SI.on) siCheckLoad();   // a token is good for one send
  }
}
async function siVerify() {
  const token = $("#si-code").value.trim(), typed = $("#si-email").value.trim().toLowerCase();
  if (!token) { $("#si-code").focus(); return; }
  if (!typed) { siMsg(() => t("cloud.needEmail"), true); $("#si-email").focus(); return; }
  // only for a sign-in this browser started (siSend), in its time, for the address in the field as it is now (S9-2; this
  // tab's own one also with storage blocked); none: not sent. The session must be of that address
  const m = CLOUD.siPend;
  const p = siPendList().live.find((x) => x.email === typed) || (m && m.email === typed && m.until > Date.now() / 1000 ? m : null);
  if (!p) { siMsg(() => t("cloud.codeBad"), true); return; }
  let s;
  try { s = await authCall("/verify", { type: "email", email: p.email, token }); }
  catch (e) { siMsg(() => authErrText(e, "code"), true); $("#si-code").select(); return; }
  if (mailOf(s) !== p.email) { authCall("/logout?scope=local", {}, s.access_token).catch(() => {}); siMsg(() => t("cloud.codeFail"), true); return; }
  sessSave(s);   // (cloudSignedIn: the started sign-ins go)
  await cloudSignedIn();
}
async function siProvider(p) {
  if (!siBoxesOk()) return;
  // code_challenge (PKCE): the way back carries a code only this tab can use (its code_verifier, kept in this tab
  // until the next load)
  let verifier = "", challenge = "";
  try { verifier = pkceVerifier(); challenge = await pkceChallenge(verifier); }
  catch (e) { siMsg(() => t("cloud.codeFail"), true); return; }   // no WebCrypto (not https): no sign-in that could be bound
  try {
    sessionStorage.setItem(SI_VIA_KEY, p);
    sessionStorage.setItem(SI_PKCE_KEY, JSON.stringify({ verifier, until: Date.now() / 1000 + SI_PEND_S }));
  } catch (e) {   // storage blocked: the way back could not be taken (nor a session kept): said here, the page stays
    try { sessionStorage.removeItem(SI_VIA_KEY); } catch (e2) { /* ignore */ }
    siMsg(() => t("cloud.codeFail"), true); return;
  }
  location.href = `${authBase()}/authorize?provider=${encodeURIComponent(p)}&redirect_to=${encodeURIComponent(redirectTo())}`
    + `&code_challenge=${challenge}&code_challenge_method=s256`;
}
const PROVIDER_NAMES = { google: "Google", kakao: "Kakao", github: "GitHub", apple: "Apple", discord: "Discord" };

// ---------------------------------------------------------------- "Opening soon" (GET /api/info features.opening_soon)
// A service built "opening soon" (deploy/worker/build_info.py --opening-soon): the site is public while new accounts
// wait for the opening day. A visitor without an account lands on the usual project screen, as it is, with three small
// additions: an "Opening soon" mark in the bar where the account's credits show once signed in (it shows the pop-up
// too); a small pop-up next to what was pressed (with the opening alert's e-mail field when the Worker has it set up) when it would start a project (Translate, the drop zone, Choose files,
// New project, files dropped on the page) or ask the service for anything else (nothing leaves the page:
// soonGuestApi); and a quiet "Sign in with an invited account" line in the bottom bar, which opens the usual sign-in
// box (the accounts on the service's list). The samples open as usual.
// The Worker and the sign-in service decide, never this page: the service makes no new account (its sign-ups are off;
// the box says so), the Worker refuses an account not on its list (403 opening_soon, deploy/worker/src/soon.js; signed
// out, the page says why). The one place for the look: SOON_WORDS, soonGuest, soonPop* and account.css "opening soon".
// The quiet line's box closes like the usual one (✕, Esc, a click beside it): back on this screen (soonBack).
// Preview switches in the address: ?preview=launch the page as from the opening day (signed out: the main screen, Sign
// in in the top bar, what needs an account opens the usual sign-in box: siOut), ?soon=off the page as without the switch
// (the same look).
// SOON_WORDS: every UI language (web/i18n.js and web/i18n/<code>.js). The mark and the opening-day words follow the landing
// pages' (web/<code>/index.html "soon-line"; Spanish: two words, so the mark can take two lines on a phone); sign in,
// account and the way a language speaks to the reader as in its UI pack (cloud.verify, key.delAcct); ok closes the
// box. A language missing here, or a key missing in it, shows the English words
// (soonT). The opening alert's words (SOON_WL_WORDS) stay English, Korean and Japanese only; its pop-up's OK with them.
const SOON_WORDS = {
  en: { mark: "Opening soon", pop: "Opening soon. Thanks for waiting.",
    ok: "OK", invite: "Sign in with an invited account",
    signup: "New accounts open on the opening day. Until then, only invited accounts can sign in.",
    account: "This account can be used from the opening day." },
  ko: { mark: "오픈 예정", pop: "곧 오픈합니다. 조금만 기다려 주세요.",
    ok: "확인", invite: "초대받은 계정으로 로그인",
    signup: "새 계정은 오픈일부터 만들 수 있어요. 그때까지는 초대받은 계정만 로그인할 수 있어요.",
    account: "이 계정은 오픈일부터 사용할 수 있어요." },
  ja: { mark: "まもなくオープン", pop: "まもなくオープンします。もう少しお待ちください。",
    ok: "閉じる", invite: "招待されたアカウントでログイン",
    signup: "新しいアカウントは公開日から作成できます。それまでは招待されたアカウントのみログインできます。",
    account: "このアカウントは公開日からご利用いただけます。" },
  de: { mark: "Bald verfügbar", pop: "Bald verfügbar. Danke fürs Warten.",
    ok: "Verstanden", invite: "Mit einem eingeladenen Konto anmelden",
    signup: "Neue Konten gibt es ab dem Eröffnungstag. Bis dahin können sich nur eingeladene Konten anmelden.",
    account: "Dieses Konto kannst du ab dem Eröffnungstag nutzen." },
  es: { mark: "Abrimos pronto", pop: "Abrimos pronto. Gracias por esperar.",
    ok: "Entendido", invite: "Iniciar sesión con una cuenta invitada",
    signup: "Las cuentas nuevas se abren el día de apertura. Hasta entonces, solo las cuentas invitadas pueden iniciar sesión.",
    account: "Podrás usar esta cuenta desde el día de apertura." },
  fr: { mark: "Ouverture prochaine", pop: "Ouverture prochaine. Merci de votre patience.",
    ok: "Compris", invite: "Se connecter avec un compte invité",
    signup: "Nouveaux comptes dès le jour d'ouverture. D'ici là, seuls les comptes invités peuvent se connecter.",
    account: "Vous pourrez utiliser ce compte dès le jour d'ouverture." },
  id: { mark: "Segera dibuka", pop: "Segera dibuka. Terima kasih sudah menunggu.",
    ok: "Mengerti", invite: "Masuk dengan akun undangan",
    signup: "Akun baru dibuka mulai hari pembukaan. Sampai saat itu, hanya akun undangan yang dapat masuk.",
    account: "Akun ini dapat digunakan mulai hari pembukaan." },
  it: { mark: "Apertura a breve", pop: "Apertura a breve. Grazie per l'attesa.",
    ok: "Ho capito", invite: "Accedi con un account invitato",
    signup: "Nuovi account dal giorno di apertura. Fino ad allora possono accedere solo gli account invitati.",
    account: "Potrai usare questo account dal giorno di apertura." },
  pl: { mark: "Wkrótce otwarcie", pop: "Wkrótce otwarcie. Dziękujemy za cierpliwość.",
    ok: "Rozumiem", invite: "Zaloguj się na zaproszone konto",
    signup: "Nowe konta od dnia otwarcia. Do tego czasu mogą się logować tylko zaproszone konta.",
    account: "Z tego konta można korzystać od dnia otwarcia." },
  pt: { mark: "Em breve", pop: "Em breve. Obrigado pela espera.",
    ok: "Entendi", invite: "Entrar com uma conta convidada",
    signup: "Novas contas a partir do dia de abertura. Até lá, só contas convidadas podem entrar.",
    account: "Você poderá usar esta conta a partir do dia de abertura." },
  ru: { mark: "Скоро открытие", pop: "Скоро открытие. Спасибо, что ждёте.",
    ok: "Понятно", invite: "Войти в приглашённый аккаунт",
    signup: "Новые аккаунты — со дня открытия. До тех пор войти могут только приглашённые аккаунты.",
    account: "Этим аккаунтом можно пользоваться со дня открытия." },
  uk: { mark: "Незабаром відкриття", pop: "Незабаром відкриття. Дякуємо, що чекаєте.",
    ok: "Зрозуміло", invite: "Увійти в запрошений обліковий запис",
    signup: "Нові облікові записи — з дня відкриття. До того часу увійти можуть лише запрошені облікові записи.",
    account: "Цим обліковим записом можна користуватися з дня відкриття." },
  vi: { mark: "Sắp ra mắt", pop: "Sắp ra mắt. Cảm ơn bạn đã chờ đợi.",
    ok: "Đã hiểu", invite: "Đăng nhập bằng tài khoản được mời",
    signup: "Tài khoản mới được mở từ ngày ra mắt. Trước đó, chỉ tài khoản được mời mới có thể đăng nhập.",
    account: "Bạn có thể dùng tài khoản này từ ngày ra mắt." },
  "zh-hans": { mark: "即将上线", pop: "即将上线。感谢你的耐心等待。",
    ok: "知道了", invite: "用受邀账户登录",
    signup: "新账户自上线之日起开放注册。在此之前，只有受邀账户可以登录。",
    account: "此账户自上线之日起可用。" },
  "zh-hant": { mark: "即將上線", pop: "即將上線。感謝你的耐心等候。",
    ok: "知道了", invite: "用受邀帳戶登入",
    signup: "新帳戶自上線之日起開放註冊。在此之前，只有受邀帳戶可以登入。",
    account: "此帳戶自上線之日起可用。" },
};
const soonOn =() => CLOUD.f?.opening_soon === true;
// the preview switches in the address (above): the page as from the opening day
const soonPreview = () => { const q = new URLSearchParams(location.search); return q.get("preview") === "launch" || q.get("soon") === "off"; };
const soonT = (k) => (SOON_WORDS[uiLang()] || SOON_WORDS.en)[k] || SOON_WORDS.en[k];
// the sign-in service's answer to a new account while its sign-ups are off (Supabase Auth: signup_disabled after a
// provider, otp_disabled "Signups not allowed for otp" for an e-mail address it does not know)
const SOON_REFUSED = /signup_disabled|otp_disabled|signups? not allowed/i;
const SOON_MARK = "transapp_soon";   // one-shot, through the reload of a refused account's sign-out
// what starts a project on the project screen (projects.js, newproject.js; the bar's New project), and Settings' Save (the
// defaults are the account's)
const SOON_STARTS = '#mg-go, #mg-drop, #nc-pick, #mg-new, .topnav a[href="#manga"], #set-save';
/** a visitor without an account (cloudStart): the project screen as it is, the mark, the sign-in line; held = an account
    not on the list was just signed out (soonHold): the pop-up says why */
function soonGuest(held) {
  CLOUD.guest = true;
  document.body.classList.add("soon-guest");
  if (!$("#soon-mark")) {
    // (in the bar's tools, just before the account's credits: on a narrow screen it stays in the bar, the tools go behind ⋯)
    const m = document.createElement("button"); m.type = "button"; m.id = "soon-mark"; m.className = "soon-mark";
    m.onclick = () => soonPop(m);
    $("#top-menu")?.before(m);
    const row = document.createElement("div"); row.className = "ab-low soon-in";
    row.innerHTML = '<button class="link" type="button" id="soon-in"></button>';
    $("#legal-foot")?.append(row);
    $("#soon-in").onclick = soonSignIn;
  }
  tSay($("#soon-mark"), () => soonT("mark"));
  tSay($("#soon-in"), () => soonT("invite"));
  if (held) setTimeout(() => soonPop($("#soon-mark"), () => soonT("account"), false), 0);
}
// the quiet line: the usual sign-in box (its sign-in then starts this page again, as an account: cloudSignedIn); closed
// (✕, Esc, a click beside it: siClose) the page is back on this screen (soonBack)
function soonSignIn() {
  soonPopClose(false);
  CLOUD.guest = false; CLOUD.guestWas = true;
  document.body.classList.remove("soon-guest");
  siShow("");
}
function soonBack() {
  CLOUD.guest = true;
  document.body.classList.remove("signed-out"); document.body.classList.add("soon-guest");
  $("#soon-in")?.focus({ preventScroll: true });
}
// a visitor without an account asks the service nothing: the service's info is the one read at the start, the project
// list is empty, every other read is quiet (e.stale: its callers say nothing), every change shows the pop-up next to
// what was pressed (app.js api / apiUpload)
function soonGuestApi(path, opts = {}) {
  const m = String(opts.method || "GET").toUpperCase();
  if (m === "GET" && /^\/api\/info(\?|$)/.test(path)) return Promise.resolve(APP.info);
  if (m === "GET" && /^\/api\/projects(\?|$)/.test(path)) return Promise.resolve({ jobs: [] });
  if (m !== "GET") { const a = document.activeElement; soonPop(a && a !== document.body ? a : null); }
  const e = new Error(soonT("pop")); e.stale = true; e.soon = true;
  return Promise.reject(e);
}
window.soonGuestApi = soonGuestApi;
// pressed on the project screen: the pop-up in place of what it would start (the keyboard: Enter / Space on the drop zone;
// a button's Enter comes as a click)
document.addEventListener("click", (e) => {
  const el = CLOUD.guest ? e.target.closest?.(SOON_STARTS) : null;
  if (!el) return;
  e.preventDefault(); e.stopImmediatePropagation();
  soonPop(el);
}, true);
document.addEventListener("keydown", (e) => {
  const el = CLOUD.guest && (e.key === "Enter" || e.key === " ") ? e.target.closest?.("#mg-drop") : null;
  if (!el) return;
  e.preventDefault(); e.stopImmediatePropagation();
  soonPop(el);
}, true);
document.addEventListener("drop", (e) => {
  if (!CLOUD.guest || ![...(e.dataTransfer?.types || [])].includes("Files")) return;
  e.preventDefault(); e.stopImmediatePropagation();
  soonPop($("#mg-drop"));
}, true);
// ---- the opening alert in the pop-up (GET /api/info features.waitlist; deploy/worker/src/waitlist.js): the e-mail field
// and its button in one row, the required 14+ box under it (the button waits for it; the Worker refuses without it), the
// approved line under them, word for word; then "check your inbox". The Worker's check (Cloudflare Turnstile) runs in a
// frame of the API's own origin (GET /api/waitlist/check), out of sight unless Cloudflare asks for a tick; it hands
// its token to this page's origin only (collapsed, never display: none, while it may run: the check needs its page laid
// out). POST /api/waitlist answers the same for a new, a waiting and a confirmed address.
// (English, Korean and Japanese only: every other page language shows the English words)
const SOON_WL_WORDS = {
  en: { go: "Notify me", note: "We'll send one confirmation email and one when we open, then delete your address.",
    privacy: "Privacy Policy ›", doneT: "Check your inbox", close: "Close", field: "Email", ph: "you@example.com",
    need: "Type your email address first.", checkNeed: "Please finish the quick check first.",
    bad: "That email address doesn't look right. Please check it.",
    failed: "The check did not pass. Please try again.",
    busy: "Too many tries. Please wait a minute and try again.",
    down: "We can't take your address right now. Please try again later.",
    done: "We sent a confirmation email to {email}. Press “Confirm” in it, and we'll write to you once when Willtoon opens." },
  ko: { go: "알림 받기",
    note: "확인 메일과 오픈 안내 메일(광고성 정보)을 한 번씩만 보내고 주소는 삭제해요. 메일은 해외의 Resend를 통해 발송되며, 주소가 국외로 이전돼요.",
    privacy: "개인정보 처리방침 ›", doneT: "메일함을 확인해 주세요", close: "닫기", field: "이메일", ph: "you@example.com",
    need: "이메일 주소를 먼저 입력해 주세요.", checkNeed: "먼저 간단한 확인을 마쳐 주세요.",
    bad: "이메일 주소가 올바르지 않아요. 다시 확인해 주세요.",
    failed: "확인을 통과하지 못했어요. 다시 시도해 주세요.",
    busy: "시도가 너무 많아요. 1분 뒤에 다시 시도해 주세요.",
    down: "지금은 주소를 받을 수 없어요. 잠시 뒤에 다시 시도해 주세요.",
    done: "{email} 주소로 확인 메일을 보냈어요. 메일의 ‘신청 확인하기’ 버튼을 누르면, 오픈할 때 한 번 알려 드릴게요." },
  ja: { go: "通知を受け取る", note: "確認メールとオープンのお知らせを1通ずつお送りしたあと、アドレスは削除します。",
    privacy: "プライバシーポリシー ›", doneT: "メールをご確認ください", close: "閉じる", field: "メールアドレス", ph: "you@example.com",
    need: "先にメールアドレスを入力してください。", checkNeed: "先に確認を済ませてください。",
    bad: "メールアドレスが正しくないようです。ご確認ください。",
    failed: "確認できませんでした。もう一度お試しください。",
    busy: "試行回数が多すぎます。1分ほどおいてから、もう一度お試しください。",
    down: "現在アドレスを受け付けられません。しばらくしてからもう一度お試しください。",
    done: "{email} に確認メールをお送りしました。メール内の「確認する」を押すと、オープン時に一度だけお知らせします。" },
};
const soonWlLang = () => (SOON_WL_WORDS[uiLang()] ? uiLang() : "en");
const soonWlT = (k, email) => (SOON_WL_WORDS[soonWlLang()][k] || SOON_WL_WORDS.en[k]).replace("{email}", email || "");
// the sign-in box's "I am 14 or older" (web/i18n.js cloud.age) in the pop-up's three languages
const soonWlAge = () => (I18N[soonWlLang()] || {})["cloud.age"] || I18N.en["cloud.age"];
const SOON_WL_PRIV = { en: "s2-2", ko: "s2-1", ja: "s2-ja" };
const SOON_WL = { token: "", origin: "", sending: false, waits: [], said: "" };
// the Worker's refusals -> the words said under the row
const SOON_WL_SAY = { waitlist_bad_email: "bad", waitlist_age: "bad", waitlist_no_check: "failed", waitlist_check_failed: "failed",
  rate_limited_waitlist: "busy", rate_limited: "busy" };
const soonWlOn = () => CLOUD.f?.waitlist === true;
function soonWlBuild(p) {
  p.className = "soon-pop wl";
  p.innerHTML = '<div class="soon-wl-head"><p id="soon-pop-t"></p><button class="ghost sm soon-x" type="button" id="soon-pop-x">✕</button></div>'
    + '<form class="soon-wl-form" id="soon-wl-form" novalidate><div class="soon-wl-row">'
    + '<input type="email" id="soon-wl-email" autocomplete="email" maxlength="254">'
    + '<button class="primary sm" type="submit" id="soon-wl-go" disabled></button></div>'
    + '<label class="soon-wl-age"><input type="checkbox" id="soon-wl-age"> <span id="soon-wl-age-t"></span></label>'
    + '<iframe id="soon-wl-check" class="quiet" title="Check" referrerpolicy="no-referrer" aria-hidden="true"></iframe>'
    + '<div class="soon-wl-err" id="soon-wl-err" role="alert" hidden></div>'
    + '<p class="soon-wl-note"><span id="soon-wl-note"></span><a id="soon-wl-priv" target="_blank" rel="noopener"></a></p></form>'
    + '<div class="soon-wl-done" id="soon-wl-done" hidden><p id="soon-wl-done-p"></p>'
    + '<div class="soon-pop-row"><button class="primary sm" type="button" id="soon-pop-ok"></button></div></div>';
  $("#soon-wl-priv").href = "legal/privacy.html#" + SOON_WL_PRIV[soonWlLang()];
  tSay($("#soon-wl-note"), () => soonWlT("note"));
  if (soonWlLang() !== "ja") $("#soon-wl-note").after(" ");   // (the approved Japanese line has no space before the link)
  tSay($("#soon-wl-priv"), () => soonWlT("privacy"));
  tSay($("#soon-wl-go"), () => soonWlT("go"));
  tSay($("#soon-wl-age-t"), soonWlAge);
  const x = $("#soon-pop-x"); x.setAttribute("aria-label", soonWlT("close")); x.onclick = () => soonPopClose(true);
  const f = $("#soon-wl-email");
  f.placeholder = soonWlT("ph"); f.setAttribute("aria-label", soonWlT("field"));
  const age = $("#soon-wl-age");
  age.onchange = () => { $("#soon-wl-go").disabled = !age.checked || SOON_WL.sending; };
  $("#soon-wl-form").onsubmit = (e) => { e.preventDefault(); soonWlSend(); };
  soonWlCheck();
}
// the check's frame (loaded again after each send: a token is good once)
function soonWlCheck() {
  const fr = $("#soon-wl-check");
  if (!fr) return;
  SOON_WL.token = "";
  soonWlQuiet(fr, true);
  let o = "";
  try { o = new URL(apiUrl("/api/waitlist/check"), location.href).origin; } catch (err) { o = ""; }
  SOON_WL.origin = o && o !== "null" && o !== location.origin ? o : "";
  fr.hidden = !SOON_WL.origin;
  if (!SOON_WL.origin) { fr.setAttribute("src", "about:blank"); return; }
  const theme = document.documentElement.getAttribute("data-theme")
    || (typeof matchMedia === "function" && matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light");
  fr.src = apiUrl("/api/waitlist/check") + "?" + new URLSearchParams({ origin: location.origin, lang: uiLang(), theme }).toString();
}
// the frame out of sight (collapsed) or shown at the height Cloudflare's tick needs
function soonWlQuiet(fr, quiet, h) {
  fr.classList.toggle("quiet", quiet);
  fr.style.height = quiet ? "" : (h >= 50 && h <= 200 ? h : 65) + "px";
  if (quiet) fr.setAttribute("aria-hidden", "true"); else fr.removeAttribute("aria-hidden");
  soonPopPlace();
}
// key: which words (SOON_WL_WORDS) are said; "" = none
function soonWlSay(key) {
  const el = $("#soon-wl-err"); if (!el) return;
  SOON_WL.said = key || "";
  el.hidden = !key; tSay(el, key ? () => soonWlT(key) : "");
  soonPopPlace();
}
// the token, when the frame has it (or a tick it asked for is still to do: the frame shows)
function soonWlToken(ms) {
  if (SOON_WL.token) return Promise.resolve(SOON_WL.token);
  return new Promise((done) => {
    const w = { done, timer: setTimeout(() => { SOON_WL.waits = SOON_WL.waits.filter((x) => x !== w); done(""); }, ms) };
    SOON_WL.waits.push(w);
  });
}
async function soonWlSend() {
  const f = $("#soon-wl-email"), go = $("#soon-wl-go"), age = $("#soon-wl-age"), email = f.value.trim();
  if (SOON_WL.sending || !age.checked) return;
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { soonWlSay("need"); f.setAttribute("aria-invalid", "true"); f.focus(); return; }
  f.removeAttribute("aria-invalid");
  soonWlSay("");
  SOON_WL.sending = true; go.disabled = true; go.setAttribute("aria-busy", "true");
  let code = "";
  try {
    const fr = $("#soon-wl-check");
    const token = await soonWlToken(fr && !fr.hidden && !fr.classList.contains("quiet") ? 120000 : 10000);
    if (!token) code = SOON_WL.origin ? "check" : "waitlist_off";
    else {
      SOON_WL.token = "";
      const lang = soonWlLang();
      const r = await fetch(apiUrl("/api/waitlist"), { method: "POST", credentials: "omit", cache: "no-store",
        headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email, lang, age14: true, turnstile: token }) });
      let b = null;
      try { b = await r.json(); } catch (e) { b = null; }
      code = r.ok && b?.ok ? "" : String(b?.code || r.status);
    }
  } catch (e) { code = "network"; }
  SOON_WL.sending = false; go.removeAttribute("aria-busy"); go.disabled = !age.checked;
  if (!code) return soonWlDone(email);
  soonWlCheck();
  soonWlSay(code === "check" ? "checkNeed" : SOON_WL_SAY[code] || "down");
  if (code === "waitlist_bad_email") { f.setAttribute("aria-invalid", "true"); f.focus(); }
}
function soonWlDone(email) {
  $("#soon-wl-form").hidden = true;
  $("#soon-wl-done").hidden = false;
  const fr = $("#soon-wl-check"); if (fr) fr.setAttribute("src", "about:blank");
  tSay($("#soon-pop-t"), () => soonWlT("doneT"));
  tSay($("#soon-wl-done-p"), () => soonWlT("done", email));
  tSay($("#soon-pop-ok"), () => SOON_WORDS[soonWlLang()].ok);   // (the OK in the words' own language: one language per pop-up)
  $("#soon-pop-ok").onclick = () => soonPopClose(true);
  soonPopPlace();
  $("#soon-pop-ok").focus({ preventScroll: true });
}
window.addEventListener("message", (e) => {
  const fr = $("#soon-wl-check");
  if (!fr || !SOON_WL.origin || e.source !== fr.contentWindow || e.origin !== SOON_WL.origin) return;
  const d = e.data;
  if (!d || typeof d !== "object" || d.wt !== "waitlist-check") return;
  if (typeof d.token === "string") {
    if (!SI_TOKEN_RE.test(d.token)) return;
    SOON_WL.token = d.token;
    if (SOON_WL.said === "checkNeed") soonWlSay("");   // (a refusal's words stay until the next send)
    for (const w of SOON_WL.waits.splice(0)) { clearTimeout(w.timer); w.done(d.token); }
    return;
  }
  if (d.state === "interactive") soonWlQuiet(fr, false, Number(d.h));   // Cloudflare asks for a tick: the frame shows
  else if (d.state === "quiet") soonWlQuiet(fr, true);
  else if (d.state === "expired") SOON_WL.token = "";
  else if (d.state === "error") { SOON_WL.token = ""; soonWlQuiet(fr, true); }
});
// form = the opening alert (features.waitlist; not for an account's own words); its title in the alert's own language,
// as the rest of it (one language per pop-up)
function soonPop(anchor, say = null, form = soonWlOn()) {
  say = say || (form ? () => SOON_WORDS[soonWlLang()].pop : () => soonT("pop"));
  let p = $("#soon-pop");
  if (!p) {
    p = document.createElement("div"); p.id = "soon-pop"; p.className = "soon-pop"; p.hidden = true;
    p.setAttribute("role", "dialog"); p.setAttribute("aria-labelledby", "soon-pop-t");
    document.body.append(p);
    p.addEventListener("keydown", (e) => { if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); soonPopClose(true); } });
    // a press anywhere else closes it (what was pressed then goes on as usual; not while an address is typed in it); it
    // follows its anchor while the page moves
    document.addEventListener("pointerdown", (e) => {
      const typed = $("#soon-wl-form") && !$("#soon-wl-form").hidden && $("#soon-wl-email").value.trim();
      if (!p.hidden && !p.contains(e.target) && !typed) soonPopClose(false);
    }, true);
    document.addEventListener("scroll", soonPopPlace, true);
    window.addEventListener("resize", soonPopPlace);
  }
  // (open again while the form waits for its answer, or with an address typed in it: as it is)
  const keep = form && !p.hidden && $("#soon-wl-form") && !$("#soon-wl-form").hidden;
  if (keep) { CLOUD.soonPop = { anchor }; soonPopPlace(); return; }
  if (form) soonWlBuild(p);
  else {
    p.className = "soon-pop";
    p.innerHTML = '<p id="soon-pop-t"></p><div class="soon-pop-row"><button class="primary sm" type="button" id="soon-pop-ok"></button></div>';
    $("#soon-pop-ok").onclick = () => soonPopClose(true);
    tSay($("#soon-pop-ok"), () => soonT("ok"));
  }
  tSay($("#soon-pop-t"), say);
  CLOUD.soonPop = { anchor };
  p.hidden = false;
  soonPopPlace();
  // (the opening alert: the focus on the pop-up itself, so Tab goes on to the field and Esc closes it; nothing looks pressed)
  if (form) { p.tabIndex = -1; p.focus({ preventScroll: true }); }
  else $("#soon-pop-ok").focus({ preventScroll: true });
}
/** next to what was pressed: under it, else over it, inside the window (as a sample's pop-up, web/showcase.js) */
function soonPopPlace() {
  const p = $("#soon-pop"), a = CLOUD.soonPop?.anchor;
  if (!p || p.hidden) return;
  const r = a && a.getClientRects().length ? a.getBoundingClientRect() : { left: innerWidth / 2, top: innerHeight / 3, bottom: innerHeight / 3, width: 0 };
  const pw = p.offsetWidth, ph = p.offsetHeight, m = 8;
  let x = r.left + r.width / 2 - pw / 2, y = r.bottom + m;
  if (y + ph > innerHeight - m) y = r.top - ph - m;
  if (y < m) y = Math.max(m, Math.min(innerHeight - ph - m, r.top + m));
  x = Math.max(m, Math.min(innerWidth - pw - m, x));
  p.style.setProperty("left", Math.round(x) + "px");
  p.style.setProperty("top", Math.round(y) + "px");
}
function soonPopClose(focusBack) {
  const p = $("#soon-pop"), a = CLOUD.soonPop?.anchor;
  CLOUD.soonPop = null;
  if (!p || p.hidden) return;
  const had = p.contains(document.activeElement);
  p.hidden = true;
  if (had) document.activeElement.blur();
  if (focusBack && a && document.contains(a) && a.getClientRects().length) a.focus({ preventScroll: true });
}
// signed in while the switch is on: the Worker's word on this account first (GET /api/account; 403 opening_soon = not
// on the list) -> false when it is refused (signed out; the page says why)
async function soonCheck() {
  if (!soonOn()) return true;
  try { await api("/api/account"); }
  catch (e) { if (!e.stale && e.body?.code === "opening_soon") { soonHold(); return false; } }
  return true;
}
function soonHold() {
  try { sessionStorage.setItem(SOON_MARK, "1"); } catch (e) { /* the page then says nothing */ }
  cloudSignOut();
}
function siRender() {
  const ck = $("#si-check"); if (ck) ck.title = cT("checkTitle");   // the check's name for a screen reader (web/contact_i18n.js)
  $("#si-providers").innerHTML = (CLOUD.f.signin?.providers || []).map((p) =>
    `<button class="ghost sm" data-provider="${esc(p)}">${esc(t("cloud.with", { name: PROVIDER_NAMES[p] || p }))}</button>`).join("");
  $$("#si-providers [data-provider]").forEach((b) => b.onclick = () => siProvider(b.dataset.provider));
  $("#si-legal").innerHTML = CLOUD.f.legal ? legalLinks() : "";
  $("#si-what-is").href = `/${uiLang()}/`;   // the landing page in the page's language (web/en|ja|ko/)
  $("#si-prices").href = `/${uiLang()}/#faq`;   // its prices and credits
  $("#si-packs").classList.toggle("no-packs", !cloudPacks().length);   // no pack on sale: its sentence on them is not shown
  // "new here": signing in makes the account; only while the box can make one (not while "opening soon" lets in only
  // invited accounts; the preview switches show the opening day's box)
  const nh = $("#si-new");
  nh.hidden = soonOn() && !soonPreview();
  tSay(nh, () => siWhole(t("si.new")));
  // its title: "Log in / Sign up to Willtoon"; while "opening soon" lets in only invited accounts, the log-in title of
  // before (the preview switches: the opening day's)
  siSayPieces($("#si-h2"), soonOn() && !soonPreview() ? t("cloud.siH2") : t("si.title"));
  siOpenSay();
  // the line above it and where the account is stored ("e-mail", "sign-in e-mails", "Anmelde-E-Mails" whole, as above)
  tSay($(".si-sub"), () => siWhole(t("si.sub")));
  tSay($(".si-where .si-data"), () => siWhole(t("cloud.dataNote")));
}
// the box's words with a word kept whole on a line at its hyphen ("e-mail", "E-Mail", "sign-in": a word joiner after a
// hyphen between letters) and French's space before ? ! : ; » no-break (never a "?" alone at a line's start)
const siWhole = (s) => {
  s = s.replace(/(?<=\p{L})-(?=\p{L})/gu, "-⁠");
  return uiLang() === "fr" ? s.replace(/ ([?!:;»])/g, " $1") : s;
};
// the bar's button: "Log in / Sign up" (with "opening soon" the log-in word of before: the box can only log in then)
function siOpenSay() { siSayPieces($("#si-open"), CLOUD.f && soonOn() && !soonPreview() ? t("cloud.verify") : t("si.open")); }
// the box's title and the bar's button in whole pieces, a line breaking only between them: never inside a word (Japanese
// "ログイン", "新規登録"), never before " /" (it ends its piece), never "Willtoon" alone on a line (a long half splits
// off "Willtoon" with its neighbour: "to Willtoon", "Bei Willtoon", "w Willtoon"); the words themselves stay as they are
function siPieces(s) {
  const sides = String(s).split(" / "), out = [];
  sides.forEach((side, i) => {
    const w = side.split(" "), k = w.indexOf("Willtoon");
    let parts = [side];
    if (side.length > 18 && k >= 0 && w.length > 2) {
      const a = k === 0 ? 0 : k - 1, b = k === 0 ? 2 : k + 1;
      parts = [w.slice(0, a), w.slice(a, b), w.slice(b)].map((x) => x.join(" ")).filter(Boolean);
    }
    if (i < sides.length - 1) parts[parts.length - 1] += " /";
    out.push(...parts);
  });
  return out;
}
// (in one inner span: a button lays its children out as flex items, which would drop the spaces between the pieces)
function siSayPieces(el, s) {
  if (!el) return;
  const all = document.createElement("span");
  all.append(...siPieces(s).flatMap((x, i) => {
    const sp = document.createElement("span"); sp.className = "si-nb"; sp.textContent = x;
    return i ? [document.createTextNode(" "), sp] : [sp];
  }));
  el.replaceChildren(all);
}
// the refunds page is about purchases: named only while pages can be bought or bought ones are left; with it, the refund
// claim of a deleted account (no sign-in: also on the sign-in box)
const cloudRefundOn = () => cloudPacks().length > 0 || Number(CLOUD.acct?.credits || 0) > 0;
const legalLinks = () => ["terms", "privacy", "refund"].filter((k) => k !== "refund" || cloudRefundOn()).map((k) =>
  `<a href="legal/${k}.html" target="_blank" rel="noopener">${esc(t("cloud." + k))}</a>`).join(" · ")
  + (cloudRefundOn() ? ` · <button class="link" type="button" data-claim>${esc(t("claim.link"))}</button>` : "")
  + (window.contactLinkHtml ? window.contactLinkHtml() : "");   // web/contact.js: Contact, as GET /api/info says (else nothing)
function legalRender() { $("#legal-refund").hidden = !cloudRefundOn(); if (!$("#signin").hidden) $("#si-legal").innerHTML = CLOUD.f.legal ? legalLinks() : ""; }
// signed out without the box (the arrival): Sign in in the top bar; what needs an account opens the box (siBoxWire)
function siOut() { siOpenSay(); document.body.classList.add("signed-out"); $("#acct-chip").hidden = true; }
function siShow(msg, err = !!msg) {
  siRender();
  // nothing else to say, this tab's own started e-mail sign-in in its time (its code row shown): where its link and code
  // went (another tab says no address: S9-1)
  const p = CLOUD.siPend, live = !msg && !!p && p.until > Date.now() / 1000 && !$("#si-code-row").hidden;
  siMsg(live ? () => t("cloud.sent", { email: p.email }) : msg || "", live ? false : err);
  if ($("#signin").hidden || !SI.token) siCheckLoad();
  document.body.classList.remove("key-wait");
  $("#signin").hidden = false; ovClose("refund", false); ovClose("acct", false); ovClose("settings", false); ovClose("about", false);
  // (boxes that lie above this one and name a project or its pages, or hold what somebody writes; panels and notices of the same kind: web/style.css)
  ["sk-del", "keep-ask", "box-ask", "first-ask", "box-quote", "rp", "whoc-box", "agent-box", "contact"].forEach((id) => ovClose(id, false)); keepBlank();
  window.exportsCloud?.wipe();   // (the Export box as well, and what it is writing)
  document.body.classList.add("signed-out"); $("#acct-chip").hidden = true;
  document.body.classList.toggle("si-cover", !!CLOUD.wasIn);   // a session was on this page (not "opening soon"'s guest)
  setTimeout(() => (live ? $("#si-code") : $("#si-email")).focus(), 0);
}
// The sign-in box lies over the main screen, which stays in sight; ✕, Esc or a click beside the box closes it (still signed
// out: Sign in in the top bar opens it again). Signed out, what needs an account opens it: Sign in, Settings, the drop zone,
// Choose files, New project, Translate (a click, Enter or Space) and a dropped file. After a session on this page
// (CLOUD.wasIn: signed in here, or at the load; then signed out in another tab, a 401) it covers the page as before and
// cannot be closed (body.si-cover). "Opening soon"'s quiet line opens it too: closed, the page is back on that screen.
const siCover = () => document.body.classList.contains("si-cover");
function siClose() {
  if (siCover()) return;
  $("#signin").hidden = true;
  if (CLOUD.guestWas && !CLOUD.sess) soonBack();
}
(function siBoxWire() {
  $("#si-close").onclick = siClose;
  $("#signin").addEventListener("click", (e) => { if (e.target === $("#signin")) siClose(); });
  // Esc: only when no other box lies over the sign-in box (the refund claim's Esc closes the claim alone)
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && !$("#signin").hidden && !document.querySelector(".overlay:not([hidden]):not(#signin)")) siClose();
  });
  const NEEDS = "#si-open, #btn-settings, #mg-drop, #nc-pick, #mg-go, #mg-new";
  const out = () => document.body.classList.contains("signed-out");
  const open = (e) => { e.preventDefault(); e.stopImmediatePropagation(); siShow(); };
  document.addEventListener("click", (e) => { if (out() && e.target.closest?.(NEEDS)) open(e); }, true);
  document.addEventListener("keydown", (e) => { if (out() && (e.key === "Enter" || e.key === " ") && e.target.closest?.(NEEDS)) open(e); }, true);
  document.addEventListener("drop", (e) => { if (out()) open(e); }, true);
})();
// The account leaves the page (its session ended, or another account signs in): everything of it goes before anything of
// the next one shows: projects.js mgWipe (project, pictures, lines, list, timers), every key object, opened
// picture, opened detail and title (keys.js keysWipe, cloudPicsDrop), the picture links, the account box, stars and own
// order, open boxes and toasts. Answers still on their way are dropped (app.js api: epoch).
function cloudWipe() {
  CLOUD.epoch++;
  UP_NOW.forEach((x) => x.abort());   // (a new project's file on its way: the next one's Translate would wait for its end)
  window.mgWipe?.();
  if (typeof PF !== "undefined") PF.queue = [];   // (project files still to be opened: web/projfile.js)
  INFO.files = []; INFO.pressed = false; $("#mg-file").value = "";   // (pages dropped or chosen before the page had started: web/app.js)
  window.contactWipe?.();   // contact.js: the address, the name, the message
  window.exportsCloud?.wipe();   // exports_cloud.js: the Export box, what it says and what it is writing
  window.keysWipe?.();
  window.agentWipe?.();   // agent.js: the agent links, the relay socket, the activity list
  window.drawCloudWipe?.();   // draw_cloud.js: the drawing's revs, its queue and opened layers (draw.js drWipe: the rest)
  window.histCloudWipe?.();   // history_cloud.js: the history tasks on their way, the clock's offset
  window.workLeft?.wipe();   // work_cloud.js: how far each project's work was seen
  window.marksCloudWipe?.();   // marks_cloud.js: the marked lines in memory, their unwritten changes, the watched tasks
  try { window.AgentPresence?.wipe(); } catch (e) { /* agent_presence.js not loaded */ }
  cloudPicsDrop(); CLOUD.links.clear(); CLOUD.det = null; CLOUD.pageDrops.clear(); CLOUD.keepSeen.clear();
  clearTimeout(CLOUD.keepCd); CLOUD.keepCd = null;
  clearTimeout(CLOUD.away); CLOUD.away = null;
  CLOUD.active = new Set(); CLOUD.acct = null; CLOUD.need = null; CLOUD.refused = false;
  buyEnd(); CLOUD.buyHere = false;   // (a purchase on its way)
  CLOUD.open.forEach((rec) => clearTimeout(rec.timer)); CLOUD.open.clear(); CLOUD.begun = null;
  window.mgPagesLine?.();
  keepBanner(false);   // (the banner: nothing of this account)
  FAV = { projects: {} }; favLoaded = null; ORD = { projects: [] }; ordLoaded = null;
  ovClose("refund", false); ovClose("acct", false); ovClose("settings", false); ovClose("about", false); ovClose("keep-ask", false); ovClose("box-ask", false); ovClose("first-ask", false);
  keepBlank();
  CLOUD.rf = null; $("#rf-body").innerHTML = $("#rf-more-body").innerHTML = ""; $("#acct-refund-row").hidden = true;
  $("#acct-chip").hidden = true; $("#acct-chip-n").textContent = ""; $("#acct-chip-n").dataset.s = ""; acctWait(false);
  $("#acct-chip").title = ""; $("#acct-chip").removeAttribute("aria-label"); $$(".acct-av").forEach((e) => { e.dataset.l = ""; });
  ["#acct-body", "#acct-msg", "#acct-buy"].forEach((s) => { $(s).innerHTML = ""; });
  $("#acct-who").textContent = ""; $("#toast").innerHTML = "";
}
// a 401 the refresh could not mend (app.js api): the sign-in box over an emptied page; msg = why (a recipe, see siMsg), when the API said
// (a closed account), else "Please sign in again." The account's key stays in this browser, also at account_closed: the Worker
// says that whenever it finds no profile, which a fault of the accounts service can look like too, and the key may be the only one
function cloudSignedOut(msg = "") {
  sessClear();
  cloudWipe();
  if ($("#signin").hidden || msg) siShow(msg || (() => t("cloud.again")));
}
async function cloudSignedIn() {
  if (CLOUD.guestWas) { location.reload(); return; }   // ("opening soon": the page starts again, as this account)
  CLOUD.wasIn = true;   // a session on this page: a later sign-out covers it (siShow)
  const u = cloudUser();
  if (CLOUD.user && CLOUD.user !== u) cloudWipe();   // another account: nothing of the one before (also with no session end seen)
  CLOUD.user = u; CLOUD.held = false;
  $("#signin").hidden = true; document.body.classList.remove("signed-out");
  $("#si-code-row").hidden = true; $("#si-code").value = "";
  siPendClear();   // signed in: nothing of the started e-mail sign-ins is left
  siCheckStop();
  window.kcAgain?.();
  toast(tLater(t, "cloud.signedIn"));
  await cloudAfterSignIn();
}
// the account and this browser's key first (keys.js: silently made at the first sign-in), then the page of this account
async function cloudAfterSignIn() {
  const epoch = CLOUD.epoch;
  cloudLangSync();   // (the sign-in service only: nothing of the account's content)
  window.kcSweep?.();   // (kept_cloud.js: changes another account left in this browser)
  if (!(await soonCheck()) || CLOUD.epoch !== epoch) return;   // "opening soon": an account not on the list stops here
  if (!(await keysEnsure()) || CLOUD.epoch !== epoch) return;
  await cloudUpCut();
  if (CLOUD.epoch !== epoch) return;
  if (!APP.started) await appRest();
  else {   // the page ran before: this account's settings, list and top project (cloudWipe emptied the last one's)
    await settingsLoad(); window.mgFormDefaults?.();
    await window.mgShow?.();
  }
  cloudAcctLoad();
}
// The service's e-mails follow the page's language: when the account's user_metadata.lang differs from it, it is set with
// PUT /auth/v1/user {data: {lang}} (Supabase merges data into user_metadata). This also covers accounts made before, and
// accounts made through a sign-in service (no /otp). The page never takes its own language from there. Once per change:
// the new value is noted before the call, and put back when the call fails (tried again at the next sign-in or switch).
// Any of the page's 15 languages: the deletion notice is written in all of them (deploy/worker/src/notice_mail.js); the
// sign-in mails too (deploy/EMAIL_TEMPLATES.md). -> true when a PUT was sent
async function cloudLangSync() {
  const tok = cloudToken(), lang = uiLang(), s = CLOUD.sess;
  if (!CLOUD.on || !tok || !s || s.lang === lang || !Object.hasOwn(UI_LANG_NAMES, lang)) return false;
  const before = s.lang;
  s.lang = lang;
  try { localStorage.setItem(SESS_KEY, JSON.stringify(s)); } catch (e) { /* storage blocked: this visit only */ }
  try { await authCall("/user", { data: { lang } }, tok, "PUT"); }
  catch (e) { if (CLOUD.sess === s && s.lang === lang) s.lang = before; return false; }
  return true;
}
window.cloudLangSync = cloudLangSync;
// The account's keys stay in this browser: whoever signs in again finds the comics open.
// The sign-out ends this browser's session only (scope=local; Supabase Auth's default would end every device's session,
// and another device would lose its unsaved edits at its next refresh).
async function cloudSignOut() {
  if (typeof MG !== "undefined" && MG.job && kpAll()) await window.kcSave?.();   // (kept in this browser, sealed, they need no question)
  if (!cloudLeaveOk()) return;
  cloudUpDrop();
  const tok = cloudToken();
  if (tok) { try { await authCall("/logout?scope=local", {}, tok); } catch (e) { /* signed out here anyway */ } }
  try { await agentLinksForget(); } catch (e) { /* (agent.js) no links kept */ }
  if (typeof MG !== "undefined" && MG.job && kpAll()) { await window.kcLeave?.(); MG.dirty.clear(); kpDrop(MG.job.id); }   // (kept, or typed while signing out: kept too; the browser has nothing to ask)
  sessClear();
  location.reload();   // a clean page: nothing of this account stays on the screen
}
// The agent links table (IndexedDB "willtoon_agent_v1", agent.js) is emptied before that reload. agent.js loads after the
// page start (app.js agentLoad; on a link to a sample after its first pictures): a sign-out before it ran deletes the
// table here (nothing holds it open then; the table is all agent.js keeps, its links and its own two settings).
async function agentLinksForget() {
  if (typeof window.agentForget === "function") return window.agentForget();
  await new Promise((ok) => {
    let r;
    try { r = indexedDB.deleteDatabase("willtoon_agent_v1"); } catch (e) { ok(); return; }
    r.onsuccess = r.onerror = () => ok();
    r.onblocked = () => setTimeout(ok, 2000);   // (agent.js came in meanwhile: its open closes after each step)
  });
}
// unsaved edits on the page: asked once (the page's own words) before a reload that drops them; yes = no second question
// from the browser
function mgLeaveOk() {
  if (typeof MG === "undefined" || !MG.job || !kpLost()) return true;
  if (!confirm(kpLeaveWords())) return false;
  MG.dirty.clear(); kpDrop(MG.job.id);
  return true;
}
// A new project (from pages, or from a project file) whose files are on their way when the page goes would stand there
// "waiting for the uploads" until its links ran out. While this page sends, the project is noted in this tab, and a lock on
// it is held, which the browser gives back when the page is gone. Then
// - the page was left (asked before: projects.js beforeunload, cloudLeaveOk; or signed out in another tab): it goes with the
//   page, as after an upload that failed (cloudUpDrop). Browsers cut a request off that a leaving page sends, more often than
//   not: the note says `left`, and this tab's next page takes it away before it reads the list (cloudUpCut). Only when the
//   page goes for good: one the browser keeps for Back may go on sending;
// - it broke off without a word (a phone ended the page; the connection was lost, so that not even its deletion arrived):
//   the project says that its upload did not finish (upCutOff, projects.js mgUploadCut). A note whose lock is held is
//   another tab's upload (a copied tab has the notes too): left as it is.
// The note goes before the start is sent: a start whose answer never came may have begun the project
const UP_LOOK_MS = 3000;
const upNotes = () => { try { const l = JSON.parse(sessionStorage.getItem(UP_CUT_KEY) || "[]"); return Array.isArray(l) ? l.filter((n) => n?.id) : []; } catch (e) { return []; } };
function upKeep(l) {
  try { if (l.length) sessionStorage.setItem(UP_CUT_KEY, JSON.stringify(l.slice(-20))); else sessionStorage.removeItem(UP_CUT_KEY); }
  catch (e) { /* storage blocked: it waits until its links run out */ }
}
const upNote = (id, left) => upKeep([...upNotes().filter((n) => n.id !== id), { id, user: cloudUser(), left }]);
function upLock(id, signal, fn) {   // (without locks nobody can tell who sends: only what was left is noted)
  const L = typeof navigator !== "undefined" ? navigator.locks : null;
  if (L && typeof L.request === "function") L.request("willtoon-upload|" + id, signal ? { signal } : {}, fn).catch(() => { /* held by another tab */ });
}
function upOn(id) {
  let end; const gone = new Promise((ok) => { end = ok; });
  CLOUD.ups.set(id, end);
  upLock(id, null, () => { if (CLOUD.ups.has(id)) upNote(id, 0); return gone; });
}
const upFree = (id) => { CLOUD.ups.get(id)?.(); CLOUD.ups.delete(id); };
/** Every file is there (the start comes next), or the project is deleted. */
function upEnd(id) { upKeep(upNotes().filter((n) => n.id !== id)); upFree(id); CLOUD.cut.delete(id); }
/** The account left the page in the middle: another one's session must not touch it. */
function upStale(id) { if (CLOUD.ups.has(id)) { CLOUD.cut.add(id); upFree(id); } }
/** A project that never began is deleted. No answer: it says that it was cut off, and goes with the page. "Being worked on"
 * (409) is an answer: it began after all, or its start was cut short; nothing deletes it later. */
const upDrop = (id) => postJSON(`/api/projects/${encodeURIComponent(id)}/delete`, {})
  .then(() => upEnd(id), (e) => { if (e.status === 409) upEnd(id); else if (!CLOUD.ups.has(id)) upOn(id); CLOUD.cut.add(id); });
function cloudUpDrop() {
  const tok = cloudToken(), ids = [...CLOUD.ups.keys()];
  if (!ids.length || !tok) return;
  ids.forEach((id) => { upNote(id, 1); upFree(id); });
  CLOUD.epoch++; UP_NOW.forEach((x) => x.abort());   // (the sign-out takes a moment yet: the upload must not end in a start meanwhile)
  for (const id of ids) {
    try {
      fetch(apiUrl(`/api/projects/${encodeURIComponent(id)}/delete`), { method: "POST", keepalive: true, body: "{}",
        headers: { "Content-Type": "application/json", Authorization: "Bearer " + tok } }).catch(() => {});
    } catch (e) { /* (no keepalive here) */ }
  }
}
window.upCutOff = (id) => CLOUD.cut.has(id);
async function cloudUpCut() {
  const user = cloudUser(), all = upNotes(), mine = all.filter((n) => n.user === user), left = mine.filter((n) => n.left);
  upKeep(all.filter((n) => !left.includes(n)));
  mine.filter((n) => !n.left && !CLOUD.ups.has(n.id)).forEach((n) => upLook(n.id));
  await Promise.all(left.map((n) => postJSON(`/api/projects/${encodeURIComponent(n.id)}/delete`, {}).catch(() => {})));   // (gone already: fine)
}
function upLook(id) {
  const wait = new AbortController(), timer = setTimeout(() => wait.abort(), UP_LOOK_MS);   // (the page before this one may still be closing)
  upLock(id, wait.signal, () => {
    clearTimeout(timer); CLOUD.cut.add(id);
    // (the list was drawn meanwhile: read again, since another tab may just have ended this upload well)
    if (MG.jobs.length) (async () => { await mgLoad(); if (MG.job?.id === id) await mgRefresh(); })().catch(() => {});
  });
}
// The sign-out: a running upload (a new project's pages, a project file being opened) would be cut off:
// said in the same one question, and only while it runs
function cloudLeaveOk() {
  if (typeof MG === "undefined" || CLOUD.upLeft || (MG.uploading == null && !window.pfcOpening?.size)) return mgLeaveOk();
  const edits = !!MG.job && kpLost();
  if (!confirm((edits ? kpLeaveWords() + "\n\n" : "") + t("cloud.upLeave"))) return false;
  if (edits) { MG.dirty.clear(); kpDrop(MG.job.id); }
  CLOUD.upLeft = true;   // (asked once: a second tap before the page is gone)
  return true;
}

// ---------------------------------------------------------------- start (app.js appStart, after GET /api/info)
// -> true when the visitor is signed out (the sign-in box is shown; app.js waits), false to go on
async function cloudStart() {
  const f = APP.info?.features || {};
  if (!f.cloud) return false;
  CLOUD.on = true; CLOUD.f = f;
  // what someone typed into the own PC's key box, which could open here by mistake until release 111: forgotten
  for (const s of ["sessionStorage", "localStorage"]) { try { window[s].removeItem(TOKEN_KEY); } catch (e) { /* storage blocked */ } }
  // 🎨 the drawing's store: sealed layers through upload links (draw_cloud.js), not the local server's routes
  if (window.drawCloudStore) window.drawStore = window.drawCloudStore;
  // ↶ ↷ the page's history: the GPU job's text steps and this tab's drawing steps, one list (history_cloud.js)
  if (window.historyCloudSource) window.historySource = window.historyCloudSource;
  // ☑ marked lines: one object sealed in this tab (marks_cloud.js), not the local server's routes
  if (window.marksCloudStore) window.markStore = window.marksCloudStore;
  document.body.classList.add("cloud");
  cloudWire();
  $("#mg-upload-note").hidden = false;
  // 📏 the size line, said under a chosen picture above it (web/firstpages.js sizeSay): only here (the hosted GPU job makes
  // such pages smaller before they are read, and the downloads are that size); the app on your own PC keeps every page's size
  const sizeNote = $("#mg-size-note");
  if (sizeNote) tSay(sizeNote, () => t("cloud.sizeLine", { mp: fmtN(SIZE_LINE_MP) }));
  // the bottom bar (web/about.js barRender, below) shows in both versions; its legal pages line only with features.legal
  // 🔗 AGPL §13: the settings row's source-code link rides with the legal pages (the hosted page is the one served from the
  // network); on the app on your own PC it stays hidden, where https://willtoon.com/source is a blank
  const src = $("#set-source"); if (src) src.hidden = !f.legal;
  legalRender();
  window.contactRender?.();   // web/contact.js: the Contact entries (none without features.contact)
  window.barRender?.();       // web/about.js: the bottom bar, as the hosted site (its "Or write to:" line uses the contact address)
  sessLoad();
  await siCodeBack();   // the e-mail's #token_hash= / a provider's ?code= of a sign-in this browser started
  // the e-mail's link put in this tab's address bar changes only the fragment, which loads nothing: a new load reads it
  addEventListener("hashchange", () => { if (/^#(.*&)?token_hash=/.test(location.hash)) location.reload(); else aboutAt(); });
  // (the sign-in service in trouble: the session stays, keysEnsure asks until there is an answer)
  if (CLOUD.sess && CLOUD.sess.expires_at - Date.now() / 1000 < 60 && !(await cloudRefresh()) && !CLOUD.sess?.refresh_token) {
    sessClear();
  }
  infoMine(cloudUser());   // (web/app.js: of what was dropped, chosen or typed before now, only this person's stays)
  // (Chromium fills the fields in again only just after the page was read, now and then after this line: once more then)
  if (document.readyState !== "complete") addEventListener("load", () => setTimeout(() => { if (!INFO.done) infoMine(cloudUser()); }), { once: true });
  // just deleted (keys.js kDelAccount sets the one-shot mark before its reload), or refused while "opening soon"
  // (soonHold): said on the sign-in box
  let deleted = false, held = false;
  try { deleted = sessionStorage.getItem("transapp_deleted") === "1"; sessionStorage.removeItem("transapp_deleted"); } catch (e) { deleted = false; }
  try { held = sessionStorage.getItem(SOON_MARK) === "1"; sessionStorage.removeItem(SOON_MARK); } catch (e) { held = false; }
  if (!CLOUD.sess) {
    // a started e-mail sign-in: its code row, for when the box opens (siRestore; no box on arrival)
    siRestore();
    const m = CLOUD.msg;
    if (deleted) siShow(() => t("cloud.deleted"), false);
    // "opening soon": the project screen without an account (a sign-in that came back refused: the sign-in box says why);
    // the preview switches (section "Opening soon"): ?preview=launch and ?soon=off take the opening day's siOut below
    else if (!m && soonOn() && !soonPreview()) {
      soonGuest(held);
      return false;
    }
    // signed out: the app screen at once, no box; the box only when there is something to say
    else if (m) siShow(() => authErrText(m, "link"));
    else siOut();
    return true;
  }
  sessSave(CLOUD.sess);   // (the refresh timer)
  siPendClear();   // (signed in by the e-mail's link in another tab: this one's note of the address goes too)
  CLOUD.user = cloudUser(); CLOUD.wasIn = true;   // (a session on this page: siShow)
  document.body.classList.remove("signed-out");
  cloudAfterSignIn();   // the key, then app.js appRest (not before: nothing of the account shows without its key)
  return true;
}
function cloudWire() {
  if (CLOUD.wired) return;
  CLOUD.wired = true;
  $("#si-send").onclick = siSend; $("#si-verify").onclick = siVerify;
  $("#si-email").onkeydown = (e) => { if (e.key === "Enter") { e.preventDefault(); siSend(); } };
  $("#si-code").onkeydown = (e) => { if (e.key === "Enter") { e.preventDefault(); siVerify(); } };
  $("#acct-chip").onclick = () => ($("#acct").hidden ? acctShow() : acctHide());   // (the bar stays above the page: pressed again, it closes)
  $("header .topnav").addEventListener("click", () => ovClose("acct", false));   // (the bar's tabs lead to the page under it)
  $("#acct-close").onclick = () => acctHide();
  $("#acct").onclick = (e) => { if (e.target.id === "acct") acctHide(); };
  $("#acct-signout").onclick = () => cloudSignOut();   // 🚪 one tap, no question (only unsaved edits ask)
  $("#acct-hist").onclick = cloudHistory;
  // 🗑 from the account screen: the same window as from Settings; it asks the Worker first what a deletion would do (keys.js)
  $("#acct-del").onclick = () => { if (typeof kDelAsk === "function") kDelAsk(); };
  // 💳 refund without deleting (over the account box), and the refund claim of a deleted account (footer, sign-in box)
  $("#acct-refund").onclick = rfAsk;
  $("#rf-go").onclick = rfGo;
  $("#rf-close").onclick = $("#rf-cancel").onclick = () => ovClose("refund");
  $("#refund").onclick = (e) => { if (e.target.id === "refund") ovClose("refund"); };
  $("#rf-body").onchange = (e) => { if (e.target.matches?.("[data-order]")) rfTotal(); };
  $("#foot-claim").onclick = claimShow;
  $("#si-legal").addEventListener("click", (e) => { if (e.target.closest?.("[data-claim]")) { e.preventDefault(); claimShow(); } });
  $("#cl-go").onclick = claimSend;
  $("#cl-order").onkeydown = (e) => { if (e.key === "Enter") { e.preventDefault(); claimSend(); } };
  $("#cl-close").onclick = () => ovClose("claim");
  $("#claim").onclick = (e) => { if (e.target.id === "claim") ovClose("claim"); };
  $("#about-close").onclick = () => ovClose("about");
  $("#about").onclick = (e) => { if (e.target.id === "about") ovClose("about"); };
  keysWire();
  // another tab of this browser signed out, or in as another account: this one starts clean (nothing of the last account);
  // the same account's refreshed session is taken over (its refresh token changes with every refresh)
  // With unsaved edits on this page (lines, frames), the page is not reloaded: the sign-in box covers it, and the same
  // account signing in again (here or in another tab) finds the edits as they were; another account empties the page.
  const sessTurn = (now, back = false) => {
    let s = null; try { s = JSON.parse(now || "null"); } catch (err) { s = null; }
    const u = s?.access_token ? jwtClaims(s.access_token).sub || "" : "";
    if (CLOUD.held) {   // covered: only this account's own new session uncovers the page
      if (u && u === CLOUD.user) { CLOUD.held = false; sessSave(s); $("#signin").hidden = true; document.body.classList.remove("signed-out"); $("#acct-chip").hidden = false; window.kcAgain?.(); }
      return;
    }
    if (u !== CLOUD.user) {
      buyEnd();   // (a purchase on its way was this account's; a reload would keep it)
      if (typeof MG !== "undefined" && MG.job && kpAll()) {
        CLOUD.held = true; CLOUD.sess = null; clearTimeout(CLOUD.timer);   // (the stored session is the other tab's now: left alone)
        $("#toast").innerHTML = "";   // ("… is ready")
        siShow(() => t("cloud.elsewhere")); return;
      }
      CLOUD.upLeft = true;   // (a running upload: no question, there is nothing to stay for)
      if (back) {   // nothing of the last account in sight until the page is new, and no "Leave this page?" about its work: "Stay" would leave it blank
        document.documentElement.hidden = true;
        window.addEventListener("beforeunload", (e) => e.stopImmediatePropagation(), true);
      }
      location.reload(); return;
    }
    if (s && CLOUD.sess) {
      CLOUD.sess = s; clearTimeout(CLOUD.timer);
      CLOUD.timer = setTimeout(() => cloudRefresh(), Math.max(5, s.expires_at - Date.now() / 1000 - 60) * 1000);
    }
  };
  window.addEventListener("storage", (e) => { if (CLOUD.on && e.key === SESS_KEY) sessTurn(e.newValue); });
  window.addEventListener("pagehide", (e) => { if (!e.persisted) cloudUpDrop(); });
  // Back or Forward to this page as the browser kept it: no tab told it anything meanwhile
  window.addEventListener("pageshow", (e) => {
    if (!CLOUD.on || !e.persisted) return;
    let s; try { s = localStorage.getItem(SESS_KEY); } catch (err) { return; }   // (storage blocked: a session of this page only)
    sessTurn(s, true);
  });
  // 📥 the .cbz: zipped here from the pictures (the cloud has no server-side download); the same pages as a plain .zip
  $("#mg-download").addEventListener("click", (e) => { if (!CLOUD.on) return; e.preventDefault(); cloudZip(); });
  $("#mg-download-zip").addEventListener("click", () => { if (CLOUD.on) cloudZip(MG.job, $("#mg-download-zip"), "zip"); });
  $("#mg-download-jpg").addEventListener("click", () => { if (CLOUD.on) cloudZip(MG.job, $("#mg-download-jpg"), "jpg"); });
  $("#mg-pdf").addEventListener("click", () => { if (CLOUD.on) cloudPdf(MG.job, $("#mg-pdf")); });
  // ⬇ "download this project now?": Download now (.cbz) / Pages as pictures (.zip) / Later; Esc = Later. While it is open no
  // key but Tab (app.js keeps the focus inside it) reaches the page behind it: the reader's arrows and Esc, the drawing's
  // Ctrl+Z listen on document and window. (A button's own Enter / Space still works: nothing is prevented but Esc.)
  $("#keep-dl").onclick = () => keepDownload("cbz");
  $("#keep-zip").onclick = () => keepDownload("zip");
  $("#keep-pdf").onclick = () => keepDownload("pdf");
  $("#keep-read").onclick = keepRead;
  $("#keep-later").onclick = keepAnswer;
  window.addEventListener("keydown", (e) => {
    if (!CLOUD.keep || $("#keep-ask").hidden || e.key === "Tab") return;
    if (e.key === "Escape") { e.preventDefault(); keepAnswer(); }
    e.stopPropagation();
  }, true);
  // an opened picture whose memory copy was released while it still showed: opened again, without a reload
  document.addEventListener("error", (e) => {
    const im = e.target; if (!(im instanceof HTMLImageElement) || !CLOUD.on) return;
    const path = im.dataset.pic; if (!path || !im.src.startsWith("blob:")) return;
    if (CLOUD.retried?.[path] && Date.now() - CLOUD.retried[path] < 10000) return;   // not again and again
    CLOUD.retried = { ...(CLOUD.retried || {}), [path]: Date.now() };
    const c = CLOUD.pics.get(path); if (c?.url === im.src) CLOUD.pics.delete(path);
    im.src = blankFor(path);
    cloudPicOpen(im, path);
  }, true);
  // pictures load when they come into view (a 200-page strip never opens 200 pictures at once): every blank picture the
  // page draws is watched
  new MutationObserver(() => { if (CLOUD.on) cloudPicsWatch(); }).observe(document.body, { childList: true, subtree: true });
  document.addEventListener("visibilitychange", () => {   // back on the tab: catch up at once
    if (CLOUD.on) cloudAway();   // (hidden: once a minute from now on; shown: no more)
    if (!CLOUD.on || document.hidden || !APP.started || !CLOUD.sess) return;
    window.mgNowSyncSoon?.(0); if (MG.job) mgRefresh(); cloudAcctLoad(); buyBack();
  });
  window.addEventListener("focus", () => { if (!document.hidden) buyBack(); });   // (the seller's window stood beside this one)
  // the deletion countdowns: their timer stops while the tab is hidden and catches up at once when it is shown again
  document.addEventListener("visibilitychange", () => {
    if (!CLOUD.on) return;
    if (document.hidden) { clearTimeout(CLOUD.keepCd); CLOUD.keepCd = null; } else keepPaint();
  });
}

// ---------------------------------------------------------------- progress: polling (no /api/events in the cloud)
// The open project is asked for every 2 s by projects.js (mgOpen); here the list every 2 s while any project is active.
// While the tab is hidden only the open project is asked for (cloudAway); a project that ended brings the credits up to date.
function cloudPollStart() {
  clearInterval(CLOUD.poll);
  CLOUD.poll = setInterval(() => {
    if (document.hidden || !APP.started || typeof MG === "undefined" || !CLOUD.sess) return;
    const now = new Set(MG.jobs.filter(mgJobActive).map((j) => j.id));
    if ([...CLOUD.active].some((id) => !now.has(id))) cloudAcctLoad();
    CLOUD.active = now;
    if (now.size) mgNowSyncSoon(0);
  }, 2000);
}

// The tab is hidden and the open project at work: it alone is asked for, once a minute, so the browser's tab says how far it
// is, then "Done" (projects.js prTitle). None once it has ended, is closed, or nobody is signed in; without an answer the
// wait doubles, up to a quarter of an hour. Back on the tab everything is asked for at once (visibilitychange, above).
const AWAY_MS = 60000, AWAY_MAX = 15 * 60000;
function cloudAway(wait = AWAY_MS) {
  clearTimeout(CLOUD.away); CLOUD.away = null;
  const goes = () => CLOUD.on && document.hidden && !!CLOUD.sess && !!MG.job && !MG.job.sample && (mgJobActive(MG.job) || mgSentFor(MG.job.id));
  if (!goes()) return;
  CLOUD.away = setTimeout(async () => {
    CLOUD.away = null;
    if (!goes()) return;
    const came = (await mgRefresh(true)) !== false;
    if (came && document.hidden && !mgJobActive(MG.job)) return;   // (it has ended, an edit sent from here too: read whole when the tab is shown)
    cloudAway(came ? AWAY_MS : Math.min(AWAY_MAX, wait * 2));
  }, wait);
}

// ---------------------------------------------------------------- pictures: sealed bytes, opened here, shown from memory
// GET …/file/… with "Accept: application/json" answers {url, expires} (a presigned link: no token in an address); the
// bytes behind it are a sealed file (CRYPTO_FORMAT §8) opened with the project's key and shown through a blob: address.
// Until then an <img> shows a blank picture whose address names the file (#pic=…, after the # of a data: address); it is
// opened when it comes into view and swapped in. Pictures no longer shown are released (cloudPicsPrune).
const BLANK = "data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7";
const blankFor = (path) => BLANK + "#pic=" + encodeURIComponent(path);
const picOfBlank = (src) => { const i = String(src || "").indexOf("#pic="); return src?.startsWith(BLANK) && i > 0 ? decodeURIComponent(src.slice(i + 5)) : ""; };
function cloudPicUrl(path) {
  const c = CLOUD.pics.get(path);
  if (c?.url) { c.used = Date.now(); return c.url; }
  return blankFor(path);   // (cloudPicsWatch opens it when it comes into view)
}
// a file address of the page -> the project, the sealed object's name (CONTRACT §5.2) and the picture type
function cloudObjOf(path) {
  const m = String(path).match(/^\/api\/projects\/([^/?]+)\/file\/(src|out|clean)\/([^?]+)/);
  if (!m) return null;
  const job = decodeURIComponent(m[1]), kind = m[2], name = decodeURIComponent(m[3]);
  const obj = kind === "src" ? `src/${name}` : `${kind}/${name.replace(/\.[^.]*$/, "")}.png`;
  const ext = (obj.match(/\.(\w+)$/) || ["", "png"])[1].toLowerCase();
  return { job, obj, type: { jpg: "image/jpeg", jpeg: "image/jpeg", webp: "image/webp", gif: "image/gif", avif: "image/avif", bmp: "image/bmp" }[ext] || "image/png" };
}
// the presigned link of a file (kept until shortly before it runs out); fresh = ask again (the store refused the old one)
async function cloudLink(path, fresh = false) {
  const l = CLOUD.links.get(path);
  if (!fresh && l && l.until > Date.now()) return l.url;
  const r = await api(path, { headers: { Accept: "application/json" } });
  CLOUD.links.set(path, { url: r.url, until: Date.now() + Math.max(60, Number(r.expires || 3600) - 300) * 1000 });
  return r.url;
}
const staleErr = () => { const e = new Error(t("cloud.again")); e.stale = true; return e; };
// the file store's fetch: a network failure in the page's words (not the browser's English "Failed to fetch").
// no-cache: a file's address stays the same for half an hour (the Worker's r2.js getUrl) while its bytes change under it (a
// lettered page, the sealed detail), and the store names no time to keep: without it a browser shows the old bytes of a file
// written some hours ago, by its own guess. Asked with the ETag each time: an unchanged file comes from the cache (304)
async function storeFetch(url) {
  try { return await fetch(url, { cache: "no-cache" }); } catch (err) { const e = new Error(t("toast.netFail")); e.net = true; throw e; }
}
// a project file's bytes, fetched sealed and opened (CryptError when they do not open)
async function cloudOpenFile(path) {
  const o = cloudObjOf(path), epoch = CLOUD.epoch;
  if (!o) throw new Error("no such file");
  let r = await storeFetch(await cloudLink(path));
  if (!r.ok) r = await storeFetch(await cloudLink(path, true));   // the link ran out meanwhile (the store said so)
  if (!r.ok) throw Object.assign(new Error(t("cloud.fileFail", { status: r.status })), { file: r.status });
  const sealed = new Uint8Array(await r.arrayBuffer());
  if (CLOUD.epoch !== epoch) throw staleErr();
  const { ck } = await keyCk(o.job, MG.job?.id === o.job ? MG.job.key : null);
  const bytes = await WTCrypto.decryptBytes(ck, sealed, { job: o.job, name: o.obj });
  if (CLOUD.epoch !== epoch) throw staleErr();
  return bytes;
}
function cloudPicLoad(path) {
  const have = CLOUD.pics.get(path);
  if (have?.url) { have.used = Date.now(); return Promise.resolve(have.url); }
  if (have?.wait) return have.wait;
  const c = { wait: null, url: "", used: Date.now() }, epoch = CLOUD.epoch;
  CLOUD.pics.set(path, c);
  c.wait = cloudOpenFile(path).then((bytes) => {
    if (CLOUD.epoch !== epoch || CLOUD.pics.get(path) !== c) throw staleErr();
    c.url = URL.createObjectURL(new Blob([bytes], { type: cloudObjOf(path).type })); c.wait = null; c.used = Date.now();
    const mark = blankFor(path);
    $$("img").forEach((im) => { if (im.getAttribute("src") === mark && im.dataset.away !== "1") { im.dataset.pic = path; im.src = c.url; } });
    cloudPicsPrune();
    return c.url;
  }, (e) => { if (CLOUD.pics.get(path) === c) CLOUD.pics.delete(path); throw e; });
  c.wait.catch((e) => {   // a picture that does not open: said once in a while, in plain words
    if (e.stale || CLOUD.epoch !== epoch || e.status === 429) return;   // ("too many requests": it comes by itself, cloudPicOpen)
    if (Date.now() - (CLOUD.picToast || 0) > 15000) { CLOUD.picToast = Date.now(); toast(() => (e instanceof WTCrypto.CryptError ? cryptText(e) : e.message), true, 7000); }
  });
  return c.wait;
}
// A blank picture on the page, opened. Pages can come faster than the service answers requests (a strip scrolled through
// fast, side by side): one refused as "too many requests" (429), or cut off, is watched again after ten seconds, so it opens
// by itself while it is near the view, or when it comes back there, and no page stays white for good.
const PIC_AGAIN = { ms: 10000 };
function cloudPicOpen(im, path) { if (picBig()) { CLOUD.picQ.set(im, path); picNext(); } else cloudPicGet(im, path); }
function cloudPicGet(im, path) {
  cloudPicLoad(path).catch((e) => {
    if (e.status === 429 && CLOUD.picRoom) CLOUD.picRoom.n = -PIC_AGAIN.ms / PIC_BIG.every;   // (a big project's others wait too)
    if (e.stale || !(e.status === 429 || e.net || e instanceof TypeError)) return;
    setTimeout(() => { if (im.isConnected && picOfBlank(im.getAttribute("src")) === path) { delete im.dataset.watch; cloudPicsWatch(); } }, PIC_AGAIN.ms);
  });
}
// A project of more than 200 pages: its strip, all of it opened, fills the memory of a phone, and scrolled through it asks
// for so many links that the service has no answer left for the rest of the page (saving, Apply, how far a run is). There
// - a picture near the view waits for its turn, the one nearest to the middle first: PIC_BIG.burst at once, then one every
//   PIC_BIG.every ms (never more than 200 of the 300 a minute). One the view has left before its turn is not asked for;
// - a page of the strip far from the view goes back to its blank and leaves memory; it opens again when the view comes back.
// Up to 200 pages a picture is opened as soon as it comes near, and stays while the strip is open.
const PIC_BIG = { pages: 200, burst: 80, every: 500, far: "600% 0px" };
const picBig = () => (MG.job?.pages?.length || 0) > PIC_BIG.pages;
// a request for one more link now? spare: only while more turns than that are left (a page fetched ahead)
function picTurn(spare = 0) {
  const now = Date.now(), k = CLOUD.picRoom ||= { n: PIC_BIG.burst, at: now };
  k.n = Math.min(PIC_BIG.burst, k.n + (now - k.at) / PIC_BIG.every); k.at = now;
  if (k.n < 1 + spare) return false;
  k.n -= 1;
  return true;
}
const picHeld = (path) => CLOUD.pics.has(path) || CLOUD.links.get(path)?.until > Date.now();   // (needs no request)
function picNext() {
  clearTimeout(CLOUD.picT);
  const h = innerHeight, wait = [];
  for (const [im, path] of CLOUD.picQ) {
    if (!im.isConnected || picOfBlank(im.getAttribute("src")) !== path) { CLOUD.picQ.delete(im); continue; }   // (drawn anew meanwhile)
    const r = im.getBoundingClientRect();
    wait.push([Math.abs((r.top + r.bottom - h) / 2), im, path]);
  }
  wait.sort((a, b) => a[0] - b[0]);
  for (const [, im, path] of wait) {
    const have = CLOUD.pics.get(path);
    if (have?.url) { have.used = Date.now(); CLOUD.picQ.delete(im); im.dataset.pic = path; im.src = have.url; continue; }
    if (!picHeld(path) && !picTurn()) { CLOUD.picT = setTimeout(picNext, PIC_BIG.every); break; }
    CLOUD.picQ.delete(im);
    cloudPicGet(im, path);
  }
}
// the strip's pages, near or far (600 % = six windows up and down): a far one goes back to its blank
function picFar(ents) {
  for (const { target: im, isIntersecting } of ents) {
    im.dataset.away = isIntersecting ? "0" : "1";
    const src = im.getAttribute("src");
    if (isIntersecting || !src?.startsWith("blob:")) continue;
    const path = [...CLOUD.pics].find(([, c]) => c.url === src)?.[0];
    if (path) im.src = blankFor(path);
  }
  cloudPicsWatch();
}
// the Reader's next and previous page, fetched ahead (projects.js mgPreload)
function cloudPicAhead(path) { if (!picBig() || picHeld(path) || picTurn(PIC_BIG.burst / 2)) cloudPicLoad(path).catch(() => {}); }
// the blank pictures on the page: opened when they come near the view (the reader's strip scrolls inside #mgr-stage)
function cloudPicsWatch() {
  if (CLOUD.watchSoon) return;
  CLOUD.watchSoon = true;
  queueMicrotask(() => {
    CLOUD.watchSoon = false;
    // (a large project's strip stays watched, its pages come and go; every other picture until it is seen)
    const seen = (ents, io) => ents.forEach((en) => {
      const im = en.target, stays = io === CLOUD.ioStrip && picBig();
      if (stays) im.dataset.near = en.isIntersecting ? "1" : "0";
      if (!en.isIntersecting) { if (stays) CLOUD.picQ.delete(im); return; }
      if (!stays) io.unobserve(im);
      const p = picOfBlank(im.getAttribute("src")); if (p) cloudPicOpen(im, p);
    });
    CLOUD.io ||= new IntersectionObserver(seen, { rootMargin: "600px" });
    const st = $("#mgr-stage");
    if (CLOUD.ioRoot !== st) { CLOUD.ioRoot = st; CLOUD.ioStrip = new IntersectionObserver(seen, { root: st, rootMargin: "150% 0px" });
      CLOUD.ioFar = new IntersectionObserver(picFar, { root: st, rootMargin: PIC_BIG.far }); }
    if (st && picBig()) st.querySelectorAll(".mgr-strip-page img:not([data-away])").forEach((im) => { im.dataset.away = "0"; CLOUD.ioFar.observe(im); });
    $$('img[src^="data:image/gif"]').forEach((im) => {
      const src = im.getAttribute("src");
      if (im.dataset.watch === src || !picOfBlank(src)) return;
      im.dataset.watch = src;
      if (im.dataset.near === "1") cloudPicOpen(im, picOfBlank(src));   // (still there: the watcher has nothing new to say)
      else (st && st.contains(im) ? CLOUD.ioStrip : CLOUD.io).observe(im);
    });
    cloudPicsPrune();
  });
}
// opened pictures that no page shows any more leave memory (a few recent ones stay for turning back and forth)
function cloudPicsPrune() {
  if (CLOUD.pruneT && picBig()) return;   // (not put off again and again while the strip is scrolled)
  clearTimeout(CLOUD.pruneT);
  CLOUD.pruneT = setTimeout(() => {
    CLOUD.pruneT = 0;
    const shown = new Set($$("img").map((im) => im.getAttribute("src")));
    const idle = [...CLOUD.pics.entries()].filter(([, c]) => c.url && !shown.has(c.url)).sort((a, b) => b[1].used - a[1].used);
    idle.slice(6).forEach(([p, c]) => { URL.revokeObjectURL(c.url); CLOUD.pics.delete(p); });
  }, 1500);
}
// every opened picture leaves memory (cloudWipe)
function cloudPicsDrop() {
  CLOUD.pics.forEach((c) => { if (c.url) URL.revokeObjectURL(c.url); });
  CLOUD.pics.clear(); CLOUD.picQ.clear();
}

// ---------------------------------------------------------------- a project, opened (projects.js mgOpen / mgRefresh)
// GET /api/projects/{id} = the clear status.json + {id, created, options, title_enc, reader, key, detail: {url} | null}.
// The sealed detail.enc (every page and line) is fetched and opened only when `rev` changed; a run writes it anew after each
// page, and above 200 pages it is megabytes: while such a run goes on every ten seconds, and at its end. Until then the
// project keeps the rev its pages were read with (poll: only for the open project's regular refresh, projects.js
// mgRefresh; whoever else asks gets the newest). -> the project as the page
// knows it (CONTRACT §5 GET /api/projects/{id}), with the codes kept for the page's own sentences; `lock` = a CryptError
// code when the project's key does not open (made with another key)
// 🈯 a project whose pages turned out to speak another language than the one chosen (web/lang_ask.js, "Change to …"): only
// its sealed detail names that language, the service's own record keeps the start's. -> what the opened project takes from
// the detail: the language, and the reading direction that came with it unless a person has turned it (reader.turned)
function cloudSpoken(head, d) {
  const o = d.options, src = d.lang_answer && o && typeof o.src === "string" ? o.src : "";
  if (!src || src === head.options.src) return {};
  const rtl = !!o.rtl;
  return { options: { ...head.options, src, rtl }, reader: head.reader.turned ? head.reader : { ...head.reader, rtl } };
}
async function cloudJob(id, poll = false) {
  const epoch = CLOUD.epoch;
  const s = await api(`/api/projects/${encodeURIComponent(id)}`);
  if (s.build) CLOUD.gpuBuild = s.build;
  const head = { id: s.id || id, created: s.created, options: s.options || {}, reader: s.reader || { rtl: false, strip: false },
    key: s.key || null, title_enc: s.title_enc || null, state: s.state, progress: s.progress || null, n_pages: s.n_pages || 0,
    n_done: s.n_done || 0, note_code: s.note_code || "", error_code: s.error_code || "", rev: s.rev || 0, updated: s.updated || 0,
    build: s.build || "", since: s.since || 0,   // (⏳ Now's clock: newproject.js mgNowSince)
    // 🤖 ✍ who translates: the clear numbers the price line counts with (there only when the GPU job wrote them)
    ...(s.who_n ? { who_n: s.who_n } : {}), ...(s.bill ? { bill: s.bill } : {}),
    ...(s.agent_done !== undefined ? { agent_done: s.agent_done } : {}), ...(s.me_done !== undefined ? { me_done: s.me_done } : {}),
    // Gemma 4 / Hy4 (web/translator.js): the pages Hy4 translated (a project switched to Gemma 4 keeps its count)
    ...(s.tr_hy4 !== undefined ? { tr_hy4: s.tr_hy4 } : {}),
    // the box rule's numbers (the Worker's view, box.js; web/box_cloud.js): only for a project under the box rule
    ...(s.box ? { box: s.box } : {}) };
  const tt = await keyTitle(id, s.title_enc);
  let det = null, lock = "";
  const prev = CLOUD.det?.id === id ? CLOUD.det : null;
  if (s.key) {
    try {
      const { ck } = await keyCk(id, s.key);
      if (poll && prev && head.n_pages > PIC_BIG.pages && mgActive(head.state) && Date.now() - prev.at < 10000) head.rev = prev.rev;
      if (prev && prev.rev === head.rev) det = prev.det;
      else if (s.detail?.url) {
        const r = await storeFetch(s.detail.url);
        if (!r.ok) throw new Error(t("cloud.fileFail", { status: r.status }));
        const opened = await WTCrypto.decryptJSON(ck, new Uint8Array(await r.arrayBuffer()), { job: id, name: "detail.enc" });
        if (CLOUD.epoch !== epoch) throw staleErr();
        // the rev sealed inside the detail, never lower than one this browser already opened (keys.js keyRevCheck)
        await keyRevCheck(id, opened?.rev);
        if (CLOUD.epoch !== epoch) throw staleErr();
        det = opened;
        CLOUD.det = { id, rev: head.rev, det, at: Date.now() };
      }
    } catch (e) {
      if (e.stale) throw e;
      if (e instanceof WTCrypto.CryptError && e.code === "wrong_key") lock = e.code;
      else if (Date.now() - (CLOUD.detToast || 0) > 15000) { CLOUD.detToast = Date.now(); toast(() => (e instanceof WTCrypto.CryptError ? cryptText(e) : e.message), true, 7000); }
      det = prev?.det || null;   // the last opened detail stays until the next poll brings a good one
    }
  }
  if (CLOUD.epoch !== epoch) throw staleErr();
  const d = det || {};
  const job = { urls: [], uploads: [], timings: {}, redo: [], glossary: {}, ...d, pages: Array.isArray(d.pages) ? d.pages : [], ...head,
    title: tt.title || "", locked: !!tt.locked, lock, note: d.note || "", error: d.error || "", ...cloudSpoken(head, d) };
  // (the style note is the person's text: it lives in the sealed detail's options, never in the clear ones)
  if (typeof d.options?.style_note === "string" && d.options.style_note) job.options = { ...job.options, style_note: d.options.style_note };
  window.histCloudAgain?.(job);   // ↶ ↷ (a step whose page has no saved copy goes out once more by itself)
  job.work = window.workLeft?.of(job) || null;   // how much of its work is done: {pct, readable} (web/work_cloud.js)
  if (det) await cloudDropsSettle(job);
  return job;
}
// 🙈 🗑 a page action on the hosted service (CONTRACT §5.2): an edit task whose sealed fields are {page, page_action:
// "hide" | "show" | "delete", confirm (a delete), who ("agent": the agent tools)}; the Worker sees an edit task only.
// o.job: the project as the caller knows it (else the open one). A delete leaves the page's drawing (draw/, the browser's
// own objects, which the GPU job never touches): it is remembered here and removed by cloudDropsSettle once the task ended
// with the page gone.
async function cloudPageAct(id, page, what, o = {}) {
  const r = await cloudTask(id, "edit", { page, page_action: what, ...(what === "delete" ? { confirm: true } : {}),
    ...(o.who === "agent" ? { who: "agent" } : {}) });
  if (what === "delete") {
    const j = o.job?.id === id ? o.job : MG.job?.id === id ? MG.job : null;
    CLOUD.pageDrops.set(id + "|" + page, { rev: j ? Number(j.rev || 0) : Infinity, upd: j ? Number(j.updated || 0) : Infinity, at: Date.now(), seen: false });
  }
  return r;
}
// the deletes of this project settled as history_cloud.js hcSettle: once the project was at work and is not any more (or
// moved on, or two minutes passed), a page no longer in the opened detail has its drawing removed through POST
// …/draw/links (names only: the Worker allows it for a page whose picture is gone); a refused delete leaves it as it is
async function cloudDropsSettle(job) {
  for (const [k, s] of [...CLOUD.pageDrops]) {
    const cut = k.indexOf("|"), id = k.slice(0, cut), page = k.slice(cut + 1);
    if (id !== job.id) continue;
    if (mgActive(job.state)) { s.seen = true; continue; }
    const moved = s.seen || Number(job.rev || 0) > s.rev || Number(job.updated || 0) > s.upd;
    if (!moved && Date.now() - s.at < 120000) continue;   // not taken up yet
    CLOUD.pageDrops.delete(k);
    if (job.pages.some((p) => p && p.name === page)) continue;
    try {
      const base = `/api/projects/${encodeURIComponent(id)}/draw`;
      const parts = (await api(base)).pages?.[page];
      if (Array.isArray(parts) && parts.length) await postJSON(`${base}/links`, { page, del: parts.slice(0, 100) });
    } catch (e) { if (e.stale) throw e; }   // (left in storage: the project's delete removes it)
  }
}
// projects whose deletion was cut short (the Worker marks them `deleting` before it takes anything away, and nothing starts
// in them any more): asked for again, at most once a minute each, and the list is read when they are gone
const GOING = new Map();
async function cloudGoing(ids) {
  const now = Date.now(), epoch = CLOUD.epoch, due = ids.filter((id) => !(now - GOING.get(id) < 60000));
  due.forEach((id) => GOING.set(id, now));
  let gone = 0;
  for (const id of due) {
    if (CLOUD.epoch !== epoch) return;
    try { await postJSON(`/api/projects/${encodeURIComponent(id)}/delete`, {}); gone++; } catch (e) { /* asked again later */ }
  }
  if (gone && CLOUD.epoch === epoch) mgLoad().catch(() => {});
}
// the list's rows: their titles opened (one that does not open shows its id, never an error). The projects this browser
// cannot open (made in another one, no password typed here) leave the list for KEYS.shut (keys.js: one line for all)
async function cloudRows(rows) {
  const epoch = CLOUD.epoch;
  const all = await keysRows(rows), shut = all.filter((j) => !j.deleting);
  if (CLOUD.epoch !== epoch) throw staleErr();   // (their account has left the page)
  if (all.length) rows.splice(0, rows.length, ...rows.filter((j) => !all.includes(j)));
  KEYS.going = all.filter((j) => j.deleting).map((j) => j.id);
  cloudGoing([...KEYS.going, ...rows.filter((j) => j.deleting).map((j) => j.id)]);
  await Promise.all(rows.map(async (j) => { const r = await keyTitle(j.id, j.title_enc); j.title = r.title || ""; j.locked = !!r.locked;
    // 🈯 the language its question was answered with (cloudSpoken); while it still asks: the one of its start
    const src = j.note_code === "other_lang" ? "" : await keySrc(j.id, j.src_enc);
    if (src && j.options) j.options = { ...j.options, src }; }));
  // (the open project's number comes from its own reading, which knows more than a row: projects.js mgRowSync)
  rows.forEach((j) => { j.work = (MG.job?.id === j.id && MG.job.state === j.state && MG.job.work) || window.workLeft?.of(j) || null; });
  if (CLOUD.epoch !== epoch) throw staleErr();
  KEYS.shut = shut;
}
// a project's note / error code (status.json) in the page's words; for a refused file the opened detail's own sentence
// (it names the file, translated by srvText)
const CLOUD_FILE_ERRS = ["bad_zip", "bad_pdf", "bad_picture", "bad_files", "too_big", "too_many_pages"];
const CLOUD_USELESS = ["too_many_pages", "bad_zip", "bad_pdf", "bad_picture", "bad_files", "too_big", "no_pages", "no_reader", "bad_manifest",
  "no_uploads", "upload_incomplete", "plain_fields", "bad_task", "bad_options", "setup"];
// 🤖 ✍ who translates: a page that is this app's already (a who change), a feature switched off on this service
const CLOUD_OWN_WORDS = ["who_translated", "not_available"];
// ↶ ↷ a step that did not go through although nothing of the project stands against it: free, and nothing changed
const CLOUD_STEP_WORDS = ["move_letters", "undo_paused"];
// a project file that did not open while its tab was away (else projfile.js pfWhy says it, in the same words)
const CLOUD_OPEN_WORDS = { bad_project_file: "pf.badDamaged", newer_file: "pf.badNewer", open_timeout: "pf.badSlow" };
// 🈯 an answer that met no question: nothing to say beside the project as it is (the question again, where it still asks)
const CLOUD_NO_WORDS = ["no_question"];
function cloudErrText(j) {
  const c = j.error_code || "";
  if (j.deleting) return t("code.deleting");
  if (!c || CLOUD_NO_WORDS.includes(c)) return j.lock && !window.pwShutHere?.(j) ? cryptText(cryptErr(j.lock)) : "";   // (its head says what opens it)
  const bx = typeof window.boxErrText === "function" ? window.boxErrText(j) : "";   // the box rule's own words (box_cloud.js)
  if (bx) return bx;
  // a code whose own words hold in every state says what was refused, a finished project too (never "Apply" or "Continue")
  if (CLOUD_OWN_WORDS.includes(c) && tHas("err." + c)) return t("err." + c);
  if (CLOUD_STEP_WORDS.includes(c)) return t("code." + c);
  if (CLOUD_OPEN_WORDS[c]) return t(CLOUD_OPEN_WORDS[c], { name: j.title || "" });
  // a finished project whose last 💾 Apply or 🈂 / 🔎 failed: it is as it was before (the GPU job left it finished)
  if (j.state === "done") return t(j.note_code === "redo_failed" ? "err.redoFailed" : "err.editFailed");
  if (CLOUD_FILE_ERRS.includes(c) && j.error) return srvText(j.error);
  if (tHas("err." + c)) return t("err." + c);
  return c.startsWith("envelope_") ? t("err.envelope") : t("err.unknown", { code: c });
}
const cloudNoteText = (j) => (j.note_code && tHas("note." + j.note_code) ? t("note." + j.note_code) : "");
// ⏳ a task that waits for a free GPU (the Worker's note_code "gpu_wait", deploy/worker/src/projects.js gpuWaits): the
// state's words say "Waiting in line" (no place in line: nothing tells it truly); "" for any other
const cloudStateWord = (j) => (!j ? "" : j.state === "queued" && j.note_code === "gpu_wait" ? fgT("cloud.gpuWait")
  : j.state === "awaiting" && j.note_code === "quote" ? t("box.quoteWaits") : "");
const cloudUseless = (j) => (j.state !== "done" && CLOUD_USELESS.includes(j.error_code || "")) || !!j.lock;
// a task sealed to the GPU job (CRYPTO_FORMAT §9.2): start, ▶ Continue (route "resume"), edit, redo; only ever to a key this
// page's release pins (keys.js keySeal). An envelope the Worker finds too old / too new is sealed again once; one whose
// answer was lost never is (cloudSend). One sealed to a key the Worker no longer has: /api/info is asked which key is current, and the task is
// sealed again only if this page pins that one too; otherwise CryptError unpinned_key ("reload the page"), nothing sent.
// An edit's fields: {page, units, panels?} (💾 Apply: no `who`, the page history labels it the user's), {page, history:
// "undo" | "redo"} (↶ ↷, history_cloud.js), {page, page_action, confirm?} (🙈 🗑, cloudPageAct), {page, addbox: {box,
// src?, tr?, kind?}} (➕ + Text box, missed.js msCardAddCloud; only with features.addbox), and `who: "agent"` on what an
// agent tool sends (agent_backend.js).
// 🤖 ✍ who translates (who_cloud.js): a continue may be a who change (sealed {who_pages}) or "finish the rest"
// (sealed {finish: "app"}); `clear` = what travels beside the envelope with it, numbers only ({who_n: {app, agent, me}}
// | {finish_rest: true}: the Worker holds pages by them, the GPU job checks them against the sealed field). An edit may
// be the agent's lettering ({letter: {pages}, who: "agent"}) or the style note alone ({style_note}). A task that would
// ask this app's translator for a page that is not this app's is settled first (cloudWhoGate: offered as a who change,
// or refused with the reason; the GPU job would refuse it).
const ACTION_OF = { start: "start", resume: "continue", edit: "edit", redo: "redo" };
// 🪶 a page action (🙈 🗑), the style note alone or a change of the names list alone (the multi-page edit with no page in
// it: "Not a name", a name no line uses) runs no model: marked `light: 1` beside the envelope, so the service
// runs it on a processor-only container instead of the GPU (deploy/modal_app.py spawn_target). It picks the machine only:
// the Worker takes it on an edit that holds nothing (no fix / extra / quote), the job checks the sealed kind itself
const cloudNamesOnly = (fields) => Array.isArray(fields.edits) && !fields.edits.length && !!fields.names;
const cloudLight = (route, fields, clear) => route === "edit" && !!fields && ("page_action" in fields || "style_note" in fields || cloudNamesOnly(fields))
  && !["fix", "extra", "quote"].some((k) => clear && clear[k] !== undefined && clear[k] !== null) ? { light: 1 } : {};
// ↶ ↷ a ↶ / ↷ is free: marked `move: 1` beside the envelope, so it is one of the day's free changes, not of its tasks (the
// Worker counts them apart: deploy/worker/src/projects.js moveOf / boxTask, on price list v2 only; the GPU job checks
// the sealed kind, move_kind). A page without a saved copy: move_letters, sent again by itself (history_cloud.js
// histCloudAgain)
const cloudMove = (route, fields, clear) => route === "edit" && !!fields && "history" in fields
  && !["fix", "extra", "quote"].some((k) => clear && clear[k] !== undefined && clear[k] !== null) ? { move: 1 } : {};
// ☑ ➖ "Undo this change" and taking added boxes away are free too, marked `free: <the pages they letter>`: the Worker counts them
// among the day's free changes as well, and refuses one the day has no pages left for (projects.js freeOf, ownTake: undo_paused;
// the GPU job checks the sealed kind, free_kind). They letter their pages, so no light mark
const cloudBack = (route, fields, clear) => route === "edit" && !!fields && ("back" in fields || (typeof boxOnlyOut === "function" && boxOnlyOut(fields)))
  && !["fix", "extra", "quote"].some((k) => clear && clear[k] !== undefined && clear[k] !== null) ? { free: Array.isArray(fields.edits) ? fields.edits.length : 1 } : {};
// A task whose answer is lost on its way (the network drops, the connection is cut) may have been taken, held and paid. So
// it is never sealed anew: the same envelope goes out again, and the Worker, which knows the envelopes it took, says so
// (409 envelope_reused with sent 1: deploy/worker/src/projects.js sentBefore); the page then goes on as after the first
// answer. While no answer comes at all, the task stays in CLOUD.open {route, sig, body, at, taken}: the same change
// pressed again sends the same envelope (no second price question), another change first asks what became of this one, and
// the page asks by itself once the network is back (cloudAsk). Kept in memory only: after a reload the project's own
// state, read from the service, says what runs.
const CLOUD_AGAIN_MS = [1000, 2000, 4000, 8000];     // the waits before the same envelope is sent again
const CLOUD_ASK_MS = [15000, 30000, 60000];          // ... and before the page asks by itself (the last one repeats)
const CLOUD_OPEN_MS = 600000;                        // the page stops asking then (an envelope's own age, blobs.js)
const CLOUD_WAIT = { one: 15000, all: 40000 };       // a try that hangs so long counts as lost; no further try after `all`
// 🈯 a start or a plain ▶ Continue says that this page can put the question on the page language (web/lang_ask.js): only
// then does the GPU job ask it (deploy/worker/src/projects.js mayAsk)
const cloudMayAsk = (route, clear) => typeof window.langqOf === "function" && (route === "start" || (route === "resume"
  && !["quote", "translator", "lang", "who_n", "finish_rest"].some((k) => clear && clear[k] !== undefined && clear[k] !== null))) ? { may_ask: 1 } : {};
// the project's state a change was first sent on, {rev, updated} by its fields (lines.js mgSentAdd): the same change pressed
// again after its answer was lost may be done by then, and the page may have read the project with it already
const CLOUD_SENT_ON = new WeakMap();
const cloudTaskUrl = (id, route) => `/api/projects/${encodeURIComponent(id)}/${route}`;
// an answer that does not say whether the task was taken: none, one cut short, the service's own fault; lost = an answer
// was missing before: then also a refusal from before the envelope was looked at (sign-in, rate limit, the network's own page)
function cloudNoWord(e, lost) {
  const s = Number(e.status || 0), c = typeof e.body?.code === "string" ? e.body.code : "";
  if (!s) return true;
  if (s >= 500) return lost || !c || c === "server_error";
  return lost && (!c || s === 401 || s === 403 || c.startsWith("rate_limited"));
}
// one try. A request that hangs is left alone, not cut off (the service may be at work on it, and cutting the line can stop
// it halfway); the page only stops waiting: the same envelope sent again is known there
function cloudPost(id, route, body) {
  let timer;
  const end = new Promise((ok, no) => { timer = setTimeout(() => no(Object.assign(new Error(t("toast.netFail")), { net: true })), CLOUD_WAIT.one); });
  return Promise.race([postJSON(cloudTaskUrl(id, route), body), end]).finally(() => clearTimeout(timer));
}
const cloudNoAnswer = () => { const e = new Error(t("cloud.noAnswer")); e.open = e.net = true; return e; };
function cloudSend(id, rec) {   // (rec.going: it is being tried now; cloudOpenFirst waits for it)
  const p = cloudSendOn(id, rec).finally(() => { if (rec.going === p) rec.going = null; });
  return (rec.going = p);
}
async function cloudSendOn(id, rec) {
  const epoch = CLOUD.epoch, off = navigator.onLine === false, t0 = Date.now();
  const keep = () => { CLOUD.open.set(id, rec); cloudAskSoon(id, rec, 0); };
  const known = () => { if (CLOUD.open.get(id) === rec) CLOUD.open.delete(id); };   // (what became of it is known)
  clearTimeout(rec.timer);
  for (let k = 0, lost = !!rec.at; ; k++) {
    try {
      const r = rec.taken ? { queued: 1, again: 1 } : await cloudPost(id, rec.route, rec.body);
      known();
      return r;
    } catch (e) {
      if (CLOUD.epoch !== epoch) throw e.stale ? e : staleErr();   // (another account: cloudWipe took all of it)
      if (e.stale) { if (lost) keep(); throw e; }                  // (signed out in another tab only: CLOUD.held)
      const reused = e.body?.code === "envelope_reused";
      if (reused && e.body.sent) { known(); return { queued: 1, again: 1 }; }
      // (reused without `sent`: the first one is on its way to the GPU job at this moment, which can be slow to start)
      if (!reused && !cloudNoWord(e, lost)) { known(); throw e; }
      const first = !lost;
      lost = true;
      rec.at = rec.at || Date.now();
      CLOUD.open.set(id, rec);
      if ((k >= CLOUD_AGAIN_MS.length && !reused) || Date.now() - t0 > CLOUD_WAIT.all || (off && !k)) {   // (no network when it was pressed: said at once)
        keep();
        throw first && e.net ? Object.assign(e, { open: true }) : cloudNoAnswer();
      }
      await new Promise((ok) => setTimeout(ok, CLOUD_AGAIN_MS[Math.min(k, CLOUD_AGAIN_MS.length - 1)]));
      if (CLOUD.epoch !== epoch) throw staleErr();
    }
  }
}
/** Was this task taken? Asked with its own envelope, the date taken off: the Worker knows it or refuses it as too old, and
 * never takes it. -> true, false; null = it was on its way when it was last heard of. Throws when no answer comes. */
async function cloudTaken(id, rec) {
  if (rec.taken) return true;
  try { await cloudPost(id, rec.route, { envelope: { ...rec.body.envelope, t: 0 } }); }
  catch (e) {
    if (e.stale) throw e;
    if (e.body?.code === "envelope_reused") return e.body.sent ? (rec.taken = true) : null;
    if (cloudNoWord(e, true)) throw cloudNoAnswer();
    return false;
  }
  return null;
}
// the page asks by itself what became of a task without an answer, and says when it did arrive; one that did not is sent
// by the next press
function cloudAskSoon(id, rec, k) {
  clearTimeout(rec.timer);
  if (Date.now() - rec.at < CLOUD_OPEN_MS) rec.timer = setTimeout(() => cloudAsk(id, rec, k), CLOUD_ASK_MS[Math.min(k, CLOUD_ASK_MS.length - 1)]);
}
async function cloudAsk(id, rec, k = 0) {
  const open = () => CLOUD.open.get(id) === rec;
  if (!open() || rec.taken || rec.asking || rec.going) return;
  rec.asking = true;
  try {
    const was = await cloudTaken(id, rec);
    if (!open() || was === false) return;
    if (was === null) { cloudAskSoon(id, rec, k + 1); return; }
    rec.told = Date.now();
    toast(tLater(t, "cloud.didArrive"), false, 9000);
    await mgLoad();
    if (MG.job?.id === id) { if (MG.dirty.size) await mgRefresh(); else await mgOpen(id, true); }
  } catch (e) { if (!e.stale && open() && !rec.taken) cloudAskSoon(id, rec, k + 1); }
  finally { rec.asking = false; }
}
window.addEventListener("online", () => CLOUD.open.forEach((rec, id) => cloudAsk(id, rec)));
// an open task that did arrive, before another change is sent: the page goes on as after its answer (its lines as sent or
// lettered, web/lines.js); what was changed by hand since stays over them, unsaved, and what it saved is no change any more
async function cloudCaughtUp(id, rec) {
  const f = rec.fields || {}, agent = f.who === "agent";
  const p = !agent && rec.from && MG.job?.id === id && (f.units || f.addbox) ? MG.job.pages.find((x) => x.name === f.page) : null;
  if (p) mgSentAdd({ id, ...rec.from }, p, f);
  if (rec.from && MG.job?.id === id && KP_TASKS.has(f)) kpCaught(id, rec.from, f);   // (💾 Apply: web/collect.js)
  await mgLoad();
  if (MG.job?.id !== id) return;
  if (agent) await mgRefresh(); else { await mgOpen(id, true); mgSavedGone(); }
}
// a task of this project without an answer, before another one is sent. -> the answer to go on with (the same change), or
// null (nothing is open any more: the new task is sent)
async function cloudOpenFirst(id, sig, fields) {
  let rec = CLOUD.open.get(id);
  if (rec?.going) {   // (it is being tried at this moment: the same press again is that one, another one waits for its end)
    const now = rec, r = await now.going.catch(() => null);
    if (r && now.sig === sig) { CLOUD_SENT_ON.set(fields, now.from); return r; }
    rec = CLOUD.open.get(id);
  }
  if (!rec) return null;
  const shut = () => { clearTimeout(rec.timer); if (CLOUD.open.get(id) === rec) CLOUD.open.delete(id); return null; };
  // (said that it did arrive, and the project was read again: the same lines, the same start are done; another reading,
  // translation or step is a new wish, and so is anything long after)
  const once = rec.route === "start" || ["units", "edits", "addbox", "letter"].some((k) => k in fields);
  if (rec.told && (!once || Date.now() - rec.told > CLOUD_OPEN_MS)) return shut();
  if (rec.sig === sig) {
    try { const r = await cloudSend(id, rec); CLOUD_SENT_ON.set(fields, rec.from); return r; }
    catch (e) {   // it was never taken, and its date or its price is of the past: asked and sealed anew
      if (["envelope_expired", "envelope_future", "envelope_key", "quote_changed", "hold_changed"].includes(e.body?.code)) return null;
      throw e;
    }
  }
  const told = rec.told, was = await cloudTaken(id, rec);
  if (was === null) throw cloudNoAnswer();
  shut();
  if (was && !told) {   // it changed the project since this page last read it: the person looks first
    await cloudCaughtUp(id, rec).catch(() => {});
    throw new Error(t("cloud.arrivedFirst"));
  }
  return null;
}
// A paid edit or redo is made on the project as this page shows it. Another tab, device or agent may have changed it since,
// maybe with this very change: so the task carries the state it was made on (`base`, the project's rev), and the Worker
// refuses an outdated one before anything is taken or held (409 project_moved). The project is then read again. Its pages
// are as they were (only others changed, or this tab's own last change of the page is done by now) = the task goes on;
// else the page shows the newest version, what is saved by now is no change any more, and the person sends what is left
// (its price asked anew). ▶ Continue and a quote need no base: the Worker compares their numbers with the project as it is;
// ↶ ↷ read the project anew before every step and name the step they move.
const cloudPaid = (route, fields, clear) => (route === "edit" || route === "redo") && !("history" in fields) && !!(clear && (clear.fix || clear.extra));
/** The project as the change was made on it: {rev, page(name), job}, null when this page has not read it. The open page's
 * rows, drawn before the project was last read (it is not drawn again while lines are unsaved), count as they were drawn
 * when its lines read otherwise by now. */
function cloudBasis(id, fields) {
  const det = CLOUD.det?.id === id ? CLOUD.det : null;
  const job = MG.job?.id === id && fields.who !== "agent" ? MG.job : det ? mgClean({ ...det.det, rev: det.rev }) : null;
  if (!job || !Array.isArray(job.pages)) return null;
  const many = KP_TASKS.has(fields) && fields.edits, at = MG.drawn?.page;   // (an Apply of several pages, web/collect.js)
  const cur = fields.units || (many && many.some((e) => e.page === at)) ? job.pages.find((p) => p.name === (fields.units ? fields.page : at)) : null;
  const d = cur && job === MG.job && MG.drawn?.job === id && MG.drawn.page === cur.name && !cloudSameLines(MG.drawn.p, cur) ? MG.drawn : null;
  return { rev: Math.min(Number(job.rev || 0), d ? d.rev : Infinity), job,
    page: (n) => (d && n === cur.name ? d.p : [...job.pages, ...(job.pages_hidden || [])].find((p) => p.name === n)) };
}
function cloudSameLines(a, b) {
  const s = (v) => String(v || "").replace(/\s+/g, " ").trim();
  // (the font its letters stand in: a lettering by numbers of its own names one, and the line's stored one can stay as it was)
  const own = (u) => u.lettering === "agent" && u.look?.spec?.font, at = (u, k) => (k === "font" ? own(u) || u.font : u[k]);
  const of = (p) => JSON.stringify([(p.units || []).map((u) => [u.id, s(u.src), s(u.tr), !!u.lettering, ...["keep", "scale", "font", "dir", "box"].map((k) => mgNorm(k, at(u, k)))]), p.panels || null]);
  return of(a) === of(b);
}
/** After project_moved: the project read again. -> the state to send the task on with (its pages are as they were), or null
 * (the newest version is on the page now). */
async function cloudMoved(id, fields, was) {
  const now = mgClean(await cloudJob(id)), all = (j) => [...j.pages, ...(j.pages_hidden || [])];
  if (CLOUD.det?.id === id && CLOUD.det.rev === now.rev) {   // (else its newest version could not be opened)
    const names = fields.page ? [fields.page] : Array.isArray(fields.edits) ? fields.edits.map((e) => e.page) : [...new Set([was.job, now].flatMap(all).map((p) => p.name))];
    // (new wording over lines that read as they did, or this tab's own change of the page done by now: the lines alone count)
    const us = Array.isArray(fields.units) ? fields.units : KP_TASKS.has(fields) ? fields.edits.flatMap((e) => e.units) : null;
    const lines = !!us && !us.some((u) => u.retranslate || u.look);
    const mine = (n) => [...MG_SENT.values()].some((s) => s.job === id && s.page === n);
    const same = names.every((n) => { const a = was.page(n), b = all(now).find((p) => p.name === n);
      return !!a && !!b && (JSON.stringify(a) === JSON.stringify(b) || ((lines || mine(n)) && cloudSameLines(a, b))); });
    const terms = (j) => JSON.stringify([j.glossary || null, j.names || null]);
    if (same && (!("names" in fields) || terms(was.job) === terms(now))) return { ...was, rev: now.rev, updated: now.updated };
  }
  if (MG.job?.id === id && fields.who !== "agent") { await mgOpen(id, true); mgSavedGone(); }
  return null;
}
async function cloudTask(id, route, fields = {}, wrapped = null, clear = null) {
  const made = fields, here = MG.job?.id === id ? MG.job : null;   // (as it was when this was pressed)
  let on = cloudBasis(id, fields), from = MG.job?.id === id ? { rev: MG.job.rev, updated: MG.job.updated } : null;
  const moved = async (e) => {
    if (!on || e.body?.code !== "project_moved" || !(on = await cloudMoved(id, made, on))) return false;
    if (from) from = { rev: on.rev, updated: on.updated };
    return true;
  };
  const gate = typeof window.cloudWhoGate === "function" ? await window.cloudWhoGate(id, route, fields) : null;
  if (gate) return gate.value;
  const sig = JSON.stringify([route, fields, clear]);
  const before = await cloudOpenFirst(id, sig, fields).catch(async (e) => { if (await moved(e)) return null; throw e; });
  if (before) return before;
  const w = wrapped || KEYS.cks.get(id)?.wrapped || (here ? here.key : MG.job?.id === id ? MG.job.key : null);
  await keyCk(id, w);   // (a project made with another key: said plainly, nothing sent)
  // the box rule (web/box_cloud.js): ▶ Continue's hold as the page showed it, a paid edit's price (asked first; Cancel
  // throws, nothing sent); a hold or a price that moved since is asked again with the Worker's numbers of now (twice at most)
  if (typeof window.boxTaskAdd === "function") ({ fields, clear } = await window.boxTaskAdd(id, route, fields, clear, here));
  if (!on) on = cloudBasis(id, made);   // (a project that is not the open one: read just now, for its price)
  for (let k = 0, again = 0, late = 0; ; k++) {
    const envelope = await keySeal(id, w, ACTION_OF[route], fields);
    const body = { envelope, ...(clear || {}), ...(clear?.lang ? { src_enc: await keySealSrc(id, fields.page_lang) } : {}),
      ...(on && cloudPaid(route, fields, clear) ? { base: on.rev } : {}), ...cloudLight(route, fields, clear), ...cloudMove(route, fields, clear), ...cloudBack(route, fields, clear), ...cloudMayAsk(route, clear) };
    try {
      const r = await cloudSend(id, { route, sig, body, from, fields: made }); CLOUD_SENT_ON.set(made, from);
      if (MG.job?.id !== id && CLOUD.det?.id === id) CLOUD.det = null;   // (what was read of it is outdated by this very task: the next one reads it anew)
      return r;
    }
    catch (e) {
      if (e.open) throw e;   // nobody knows whether it was taken: never sealed anew
      const c = e.body?.code || "";
      if (late++ < 3 && await moved(e)) { k = -1; continue; }
      const re = again < 2 && typeof window.boxTaskAgain === "function" ? await window.boxTaskAgain(id, route, fields, clear, e) : null;
      if (re) { ({ fields, clear } = re); again++; k = -1; continue; }
      if (window.boxTaskShort?.(route, fields, clear, e)) throw Object.assign(new Error(t("whoc.cancelled")), { cancelled: true, short: e });   // (said in the account box)
      if (k > 0 || !["envelope_expired", "envelope_future", "envelope_key"].includes(c)) throw e;
      if (c === "envelope_key") {
        try { APP.info = await api("/api/info"); } catch (err) { throw e; }
        await keyPipe();   // an unpinned current key: refused here, before anything is sealed
      }
    }
  }
}
// 🏷 a new name, sealed (the Worker stores only title_enc) -> {title}
// The name cap (web/namecap.js) is applied here, before the name is sealed: the Worker sees only the sealed size. Also the
// MCP tools' rename on the hosted service (agent_backend.js) comes through here.
async function cloudRename(id, title) {
  title = NameCap.clean(title);
  if (!title) throw new Error(t("srv.giveName"));
  const long = mgNameTooLong(title);
  if (long) throw new Error(long);
  const enc = await keySealTitle(id, title);
  await postJSON(`/api/projects/${encodeURIComponent(id)}/rename`, { title_enc: enc });
  KEYS.titles.set(id + "|" + enc, { title });
  if (MG.job?.id === id) MG.job.title_enc = enc;
  const row = MG.jobs.find((j) => j.id === id); if (row) row.title_enc = enc;
  return { title };
}

// ---------------------------------------------------------------- the page's release and the GPU job's
// the page's release: web/release.json "commit" when the site has one (deploy/make_release.py), else info's build
// and the GPU job's key that tasks are sealed to: one of those pinned in this page's release (keys.js keyPinNow)
function aboutRender() {
  const c = CLOUD.f.crypto || {};
  $("#about-body").innerHTML = [t("about.page", { build: CLOUD.release || c.build || "?" }),
    CLOUD.gpuBuild ? t("about.gpu", { build: CLOUD.gpuBuild }) : t("about.gpuNone"),
    CLOUD.pinKid ? t("about.key", { kid: CLOUD.pinKid }) : t("about.keyNone")].map((s) => `<div class="acct-line">${esc(s)}</div>`).join("");
}
function aboutShow() {
  if (CLOUD.release === undefined) {
    CLOUD.release = "";
    fetch("release.json", { cache: "no-store" }).then((r) => (r.ok ? r.json() : null)).then((j) => {
      CLOUD.source = j?.source;   // the public repository and tag of this release's files (web/about.js checks it)
      CLOUD.release = typeof j?.commit === "string" ? j.commit.slice(0, 64) : ""; if (!$("#about").hidden) aboutRender(); }, () => {});
  }
  keyPinNow().then((kid) => { CLOUD.pinKid = kid; if (!$("#about").hidden) aboutRender(); });
  aboutRender(); ovOpen("about");
}
// the window's own address, linked from the Security page (web/security.html): it opens once the page knows it is the hosted
// one, also signed out and over the key step; not over another open box. Closed, the address is the plain one again.
const ABOUT_AT = "#release";
function aboutAt() {
  if (!CLOUD.on || location.hash !== ABOUT_AT || OV.open) return;
  // (hidden until its language is loaded, web/i18n.js: a hidden page takes no focus)
  if (document.documentElement.style.visibility === "hidden") setTimeout(aboutAt, 50); else aboutShow();
}
OV.onClose.about = () => { if (location.hash === ABOUT_AT) history.replaceState(history.state, "", location.pathname + location.search); };

// ---------------------------------------------------------------- the account: credits, free pages, buy buttons
async function cloudAcctLoad() {
  if (!CLOUD.on || !CLOUD.sess) return;
  acctWait(!CLOUD.acct && !CLOUD.refused);
  try { CLOUD.acct = await api("/api/account"); } catch (e) {
    acctWait(false);
    // an account the operator refused (403 account_refused: deploy/worker/src/freeguard.js): the box says so
    if (!e.stale && e.body?.code === "account_refused") { CLOUD.refused = true; CLOUD.acct = null; acctRender(); }
    if (!e.stale && e.body?.code === "opening_soon") soonHold();   // ("opening soon": not on the list)
    return;
  }
  CLOUD.refused = false;
  await pressEnd(); if (!CLOUD.sess || !CLOUD.acct) return;   // (web/app.js; signed out meanwhile)
  buySeen(); needSeen();
  if (KEYS.ak) { keyAcct(CLOUD.acct); keysShelf(); }
  acctRender();
  window.boxQuoteAcct?.();   // (an open price window shows the balance of now)
}
const fmtN = (n) => Number(n || 0).toLocaleString(uiLang());
// a text with counts in it: counts = {name: the number} of the {name}s that count something ("1 page", "2 pages"). When
// some are 1, the key's form for that (web/account_i18n.js: the key + "One" + those names, e.g. "exp.lineOneNDays")
// if the dictionary has it, else the key itself
function tCount(key, vars, counts) {
  const ones = Object.keys(counts || {}).filter((k) => Number(counts[k]) === 1);
  const one = ones.length ? key + "One" + ones.map((k) => k[0].toUpperCase() + k.slice(1)).join("") : "";
  return t(one && tHas(one) ? one : key, vars);
}
window.tCount = tCount;
const fmtDay = (iso) => { try { return new Date(iso).toLocaleDateString(uiLang(), { year: "numeric", month: "long", day: "numeric", timeZone: "UTC" }); } catch (e) { return iso; } };
// the packs that have their value in info (features.pay); none = no buy button anywhere
// Polar: an https Checkout Link.
function cloudPacks() {
  const p = CLOUD.f.pay || {}, out = [];
  (p.polar?.packs || []).filter((k) => real(k.link) && /^https:\/\//.test(k.link)).forEach((k) => out.push({ ...k, via: "polar" }));
  return out;
}
// the account button: the letter and the number are drawn by the style sheet (data-l, data-s), so its text is its words
function acctChip(words, short, danger) {
  const chip = $("#acct-chip"), mail = CLOUD.sess?.email || "", n = $("#acct-chip-n");
  acctWait(false);
  chip.hidden = !CLOUD.sess; n.textContent = words; n.dataset.s = short; chip.classList.toggle("danger", danger);
  $$(".acct-av").forEach((e) => { e.dataset.l = ([...mail.trim()][0] || "•").toUpperCase(); });
  chip.title = [words, mail ? t("cloud.who", { email: mail }) : ""].filter(Boolean).join(" · ");
  chip.setAttribute("aria-label", chip.title);
}
// before the first answer: the button's place in the bar is kept, as wide as this month's free credits, nothing shown
function acctWait(on) {
  if (on && $("#acct-chip").hidden) {
    const free = Number(CLOUD.f.box_billing?.free || 0), n = $("#acct-chip-n");
    n.textContent = window.boxChip ? window.boxChip(free) : ""; n.dataset.s = fmtN(free);
  }
  document.body.classList.toggle("acct-wait", on && $("#acct-chip").hidden);
}
// a sentence with one part marked: put(t(key, {n: ACCT_AT}), part) = the escaped sentence with the part in <b>
const ACCT_AT = "\u0001", acctPut = (text, part) => esc(text).replace(ACCT_AT, () => `<b>${esc(part)}</b>`);
// who is signed in
function acctWho() {
  $("#acct-who").innerHTML = CLOUD.sess?.email ? acctPut(t("cloud.who", { email: ACCT_AT }), CLOUD.sess.email) : "";
}
const FREE_BLOCKS = ["mailbox", "disposable", "ip", "no_mail"];
function acctRender() {
  window.mgPagesLine?.();   // the new project form's line: pages a project (web/newproject.js)
  if (CLOUD.refused) { acctRefusedRender(); return; }
  const a = CLOUD.acct; if (!a) return;
  const packs = cloudPacks(), bought = packs.length > 0 || Number(a.credits || 0) > 0;
  // bought pages that lapse within 30 days (soonest first): a quiet chip beside the bought pages and one line
  const ex = (Array.isArray(a.expiring) ? a.expiring : []).find((e) => e && e.on && Number(e.credits) > 0);
  // the box rule (web/box_cloud.js): the same box in credits; null = the page rule below
  const bx = typeof window.boxAcct === "function" ? window.boxAcct(a, { bought, ex }) : null;
  acctChip(bx ? bx.chip : t(Number(a.available) === 1 ? "cloud.chipOne" : "cloud.chip", { n: fmtN(a.available) }), fmtN(a.available), a.available < 1);
  acctWho();
  const max = a.limits?.free_pages_per_month ?? 0;
  // bought pages = the paid credits (GET /api/account paid_credits; `credits` also counts free ones); free credits apart
  const paid = a.paid_credits ?? a.credits, freeCr = Number(a.free_credits || 0);
  const exVars = ex ? { n: fmtN(ex.credits), date: fmtDay(ex.on), days: fmtN(ex.days) } : null;
  // an account refused the free allowance (GET /api/account free_block; deploy/worker/src/freeguard.js): why, as the last line (the box styles its first two)
  const fb = FREE_BLOCKS.includes(a.free_block) ? `<span class="acct-free-block" id="acct-free-block">${esc(fgT("acct.freeBlock." + a.free_block))}</span>` : "";
  // a block on buying (GET /api/account pay_block; deploy/worker/src/ledger.js blockOf): after two refunds of used
  // credits within 12 months (until a date: no buying, no free credits, no new work) or while a chargeback is open
  const pbText = payBlockText(a.pay_block);
  const pb = pbText ? `<span class="acct-pay-block err" id="acct-pay-block">${esc(pbText)}</span>` : "";
  // the number; the bar (free: this month's rest and the extra free ones; bought) with its words beside it, so that no
  // colour is needed to read it; then the rest in words. Nothing bought and nothing to buy: no "bought" anywhere
  const v = bx || { num: acctPut(t("cloud.available", { n: ACCT_AT }), fmtN(a.available)),
    free: t("cloud.free", { n: fmtN(a.free_left), max: fmtN(max) }),
    bought: bought ? esc(t("cloud.credits", { n: buyWord(paid, fmtN(paid)) })) + (ex ? ` <span class="chip exp-chip" id="acct-exp-chip">${esc(tCount("exp.chip", exVars, { n: ex.credits }))}</span>` : "") : "",
    lines: [
      ex ? `<span class="exp-line">${esc(tCount(Number(ex.days) === 0 ? "exp.lineToday" : "exp.line", exVars, { n: ex.credits, days: ex.days }))}</span>` : "",
      // (once: while the box says why it opened, the date is in that message)
      a.free_back && max && !CLOUD.need ? esc(tCount("cloud.freeBack", { max: fmtN(max), date: fmtDay(a.free_back) }, { max })) : "",
      esc(tCount("cloud.perProject", { n: fmtN(a.limits?.pages_per_job), mb: a.limits?.page_mb }, { n: a.limits?.pages_per_job })),
    ] };
  const key = (c, html) => (html ? `<span class="acct-k ${c}">${html}</span>` : "");
  $("#acct-body").innerHTML = `<div class="acct-num">${v.num}</div><div class="acct-bar" aria-hidden="true"><i class="f"></i><i class="b"></i></div><div class="acct-keys">`
    + key("f", esc(v.free)) + key("f", freeCr > 0 ? esc(t("cloud.freeCredits", { n: fmtN(freeCr) })) : "") + key("b", v.bought) + `</div><div class="acct-lines">`
    + [...v.lines, fb, pb].filter(Boolean).map((s) => `<div class="acct-line">${s}</div>`).join("") + "</div>";
  // (the shares are set through the CSSOM: no inline style; a share of 0 has no piece)
  [["f", Number(a.free_left || 0) + freeCr], ["b", Number(paid || 0)]].forEach(([c, n]) => {
    const i = $(`#acct-body .acct-bar .${c}`); i.hidden = !(n > 0); i.style.flexGrow = String(Math.max(0, n)); });
  $("#acct-refund-row").hidden = !(Number(a.paid_credits || 0) > 0);
  legalRender();
  const buy = $("#acct-buy");
  buy.hidden = !packs.length;
  // the refund rules in two lines above the Buy buttons, seen before Polar opens (one text for every
  // buyer, the page does not know the billing country; no checkbox) + the refund page (web/legal/refund.html)
  const terms = `<div class="acct-terms" id="acct-terms"><div>${esc(t("cloud.buyTerms1"))}</div><div>${esc(t("cloud.buyTerms2"))}`
    + (CLOUD.f.legal ? ` <a href="legal/refund.html" target="_blank" rel="noopener" id="acct-terms-link">${esc(t("cloud.buyTermsLink"))}</a>` : "")
    + `</div>${uiLang() === "ko" ? `<div id="acct-minor">${esc(BUY_MINOR_KO)}</div>` : ""}</div>`;
  // (blocked: the same words in place of the packs; the Worker refuses a purchase anyway: 403 purchase_blocked)
  buy.innerHTML = packs.length && pbText ? `<b>${esc(bx ? bx.buyH : t("cloud.buyH"))}</b><div class="hint acct-note err" id="acct-buy-blocked">${esc(pbText)}</div>`
    : packs.length ? `<b>${esc(bx ? bx.buyH : t("cloud.buyH"))}</b>${terms}<div class="acct-packs">` + packs.map((k, i) =>
    `<button class="primary sm acct-pack" data-pack="${i}"><span class="acct-pack-n">${esc(bx ? bx.pack(k) : tCount("cloud.pack", { n: fmtN(k.credits) }, { n: k.credits }))}</span>${k.label ? `<span class="acct-pack-sep"> · </span><span class="acct-pack-l">${esc(k.label)}</span>` : ""} <small>${esc(t("cloud.once"))}</small></button>`).join("")
    + `</div><div class="hint acct-note">${esc(bx ? bx.buyNote : t("cloud.buyNote"))}</div>` : "";
  $$("#acct-buy [data-pack]").forEach((b) => b.onclick = () => cloudBuy(packs[+b.dataset.pack]));
  // delete account: offered once the key is here (the question and its answer live in Settings → your key)
  $("#acct-del-row").hidden = !(CLOUD.sess && typeof KEYS !== "undefined" && KEYS.acct && $("#set-del"));
  acctMsgRender();
}
// an account the operator refused (GET /api/account: 403 account_refused): one line with the address to write to; no
// counts and no Buy buttons (the Worker refuses its writes); deleting the account stays offered
function acctRefusedRender() {
  const line = fgT("acct.refused");
  acctChip("!", "!", true); $("#acct-chip").title = line; $("#acct-chip").setAttribute("aria-label", line); acctWho();
  $("#acct-body").innerHTML = `<div class="acct-line"><span class="acct-free-block" id="acct-refused">${esc(line)}</span></div>`;
  $("#acct-buy").innerHTML = ""; $("#acct-buy").hidden = true; $("#acct-refund-row").hidden = true;
  $("#acct-del-row").hidden = !(CLOUD.sess && typeof KEYS !== "undefined" && KEYS.acct && $("#set-del"));
  acctMsgRender();
}

// ---------------------------------------------------------------- money and purchases (the refund line)
// An amount in the currency's minor unit (cents, whole won, whole yen), written the page's language's way
function fmtMoney(minor, cur) {
  try {
    const f = new Intl.NumberFormat(uiLang(), { style: "currency", currency: cur });
    return f.format(Number(minor || 0) / 10 ** f.resolvedOptions().maximumFractionDigits);
  } catch (e) { return `${fmtN(minor)} ${String(cur || "")}`.trim(); }
}
window.fmtMoney = fmtMoney;
// The refund rules' numbers when an answer lacks them (= the Worker's limits.js; the dry answers send fee_percent,
// full_refund_days, refund_days, kr_refund_years): a purchase not made in Korea is refundable until 120 days after it
// (code past_12_months: no money, still usable), a Korean one for 5 years.
const REFUND_DEFAULTS = { fee_percent: 10, full_refund_days: 14, refund_days: 120, kr_refund_years: 5 };
window.REFUND_DEFAULTS = REFUND_DEFAULTS;
// a purchase that gives no money back: bought in Japan (billing country JP, or yen without a country) while Japan's
// switch is on, or (not Korean) more than 120 days old
const LOT_NO_MONEY = ["jp_restricted", "past_12_months"];
window.LOT_NO_MONEY = LOT_NO_MONEY;
const lotRefundable = (l) => !LOT_NO_MONEY.includes(l.code);
const lotPriced = (l) => lotRefundable(l) && l.code !== "price_unknown" && l.amount_minor !== null && l.amount_minor !== undefined && !!l.currency;
// a refund of it gives money back (a credit or two left of a purchase can round down to nothing: those stay to be used)
const rfGives = (l) => lotRefundable(l) && !(lotPriced(l) && !(Number(l.amount_minor) > 0));
const unusedWith = (lots, code) => lots.filter((l) => l.code === code).reduce((s, l) => s + Number(l.unused || 0), 0);
// what one purchase gives back: the amount and full / the server's percent (lot_answer), or why there is no amount
function lotRefundText(l) {
  const kind = Number(l.percent) === 100 ? t("lot.full") : t("lot.fee", { pct: fmtN(l.percent) });
  if (l.code === "past_12_months") return t("lot.past12", { rdays: fmtN(REFUND_DEFAULTS.refund_days) });
  if (!lotRefundable(l)) return t("lot.jp");
  if (!lotPriced(l)) return t("lot.priceUnknown", { kind });
  return t("lot.amount", { amount: fmtMoney(l.amount_minor, l.currency), kind });
}
// one purchase with unused bought pages (a lot, oldest first): the day and order number, then what it gives back
function lotHtml(l) {
  const head = `${esc(fmtDay(l.day))} · ${esc(t("lot.order"))} <code translate="no">${esc(l.order)}</code>`;
  // (record: an amount out of the account's records; whether it is the full refund or a share of it is not known here)
  const back = l.late ? "" : " → " + esc(l.record ? fmtMoney(l.amount_minor, l.currency) : lotRefundText(l));
  const body = esc(tCount("lot.unused", { n: fmtN(l.unused), of: fmtN(l.credits) }, { of: l.credits })) + back;
  return `<li class="lot"><div>${head}</div><div class="hint">${body}</div></li>`;
}
window.lotHtml = lotHtml;
// [{currency, amount_minor}] -> "$9.31 · ₩9,405" ("" for none)
const totalsText = (totals) => (totals || []).filter((x) => x && x.currency).map((x) => fmtMoney(x.amount_minor, x.currency)).join(" · ");
window.totalsText = totalsText;
// the priced, refundable lots summed per currency (sorted by currency, like the Worker's totals)
function lotsTotals(lots) {
  const m = new Map();
  lots.filter(lotPriced).forEach((l) => m.set(l.currency, (m.get(l.currency) || 0) + Number(l.amount_minor || 0)));
  return [...m.entries()].sort((a, b) => a[0].localeCompare(b[0])).map(([currency, amount_minor]) => ({ currency, amount_minor }));
}
window.lotsTotals = lotsTotals;
// the lines under a list of lots: the total per currency, and why a purchase has no amount. past12 = false leaves out
// the note on purchases past the refund days (the delete box warns that deleting forfeits them instead: del.forfeit)
function lotNotes(lots, totals, past12 = true) {
  const out = [];
  const tt = totalsText(totals);
  if (tt) out.push(t("lot.total", { amounts: tt }));
  if (lots.some((l) => lotRefundable(l) && !lotPriced(l))) out.push(t("lot.unknownNote"));
  const jp = unusedWith(lots, "jp_restricted"), old = unusedWith(lots, "past_12_months");
  if (old > 0 && past12) out.push(tCount("lot.past12Note", { n: fmtN(old), rdays: fmtN(REFUND_DEFAULTS.refund_days) }, { n: old }));
  if (jp > 0) out.push(tCount("lot.jpNote", { n: fmtN(jp) }, { n: jp }));
  return out;
}
window.lotNotes = lotNotes;

// ---------------------------------------------------------------- 💳 a refund without deleting the account
// From top to bottom, before and after: the purchase ("900 credits, December 25, 2026"), "You get back $2.99", the buttons,
// and below them "Details", folded: order numbers, how the amount came about, the rules in one line + the link (no long
// number and no rule between the purchase, the amount and the button).
// The dry call lists the purchases with unused bought pages (all ticked; one alone needs no tick box); Refund sends the
// ticked order numbers; the answer (pages taken off, amounts, 3 business days) replaces the list and the balance follows.
async function rfAsk() {
  if (CLOUD.rfBusy) return;
  CLOUD.rfBusy = true;
  const epoch = CLOUD.epoch;
  try { CLOUD.rf = { dry: await postJSON("/api/account/refund?dry=1", {}), done: null, err: "" }; }
  catch (e) { if (!e.stale) toast(e.message, true, 8000); return; }
  finally { CLOUD.rfBusy = false; }
  if (CLOUD.epoch !== epoch) return;
  $("#rf-more").open = false;
  rfRender();
  ovOpen("refund", true); rfBusyWatch(CLOUD.rf);
  ($("#rf-body input[data-order]:not([hidden])") || $("#rf-cancel")).focus();
}
// While a project runs, a refund and the account's deletion (keys.js) have to wait: ask() again, at growing distances, for as long
// as on(). A tab out of sight asks nothing and that time does not count; after BUSY_ASKS questions it rests. Both go on, from the
// beginning, when the person is back on the tab
const BUSY_S = [4, 6, 10, 15, 20, 30], BUSY_ASKS = 40;   // (about twenty minutes)
const tabBack = () => new Promise((ok) => {
  const back = () => {
    if (document.hidden) return;
    document.removeEventListener("visibilitychange", back); window.removeEventListener("focus", back); ok();
  };
  document.addEventListener("visibilitychange", back); window.addEventListener("focus", back);
});
async function busyWatch(on, ask, pace = BUSY_S) {
  for (let n = 0; on();) {
    if (n < BUSY_ASKS) { const s = pace[Math.min(n++, pace.length - 1)]; await new Promise((ok) => setTimeout(ok, s * 1000)); }
    else { await tabBack(); n = 0; }
    if (document.hidden) { await tabBack(); n = 0; }
    if (on()) await ask();
  }
}
window.busyWatch = busyWatch;
function rfBusyWatch(r) {
  if (r.watch) return;
  r.watch = true;
  busyWatch(() => CLOUD.rf === r && !r.done && !!r.dry.busy, async () => {
    if (CLOUD.rfBusy) return;
    let d; try { d = await postJSON("/api/account/refund?dry=1", {}); } catch (e) { return; }
    if (CLOUD.rf === r && !r.done && !CLOUD.rfBusy && !d.busy) { r.dry = d; r.err = ""; rfAgain(); }
  }).finally(() => { r.watch = false; });
}
// one purchase in a line: its credits and day, and beside them its own amount when there are several, or why it has none
function rfRow(l, { several = false, tick = false, why = "" } = {}) {
  const note = why || (l.late ? "" : lotPriced(l) ? (several ? fmtMoney(l.amount_minor, l.currency) : "") : lotRefundText(l));
  const text = `<span class="rf-line"><span>${esc(tn("rf.line", Number(l.unused), { n: fmtN(l.unused), date: fmtDay(l.day) }))}</span>`
    + (note ? `<span class="hint">${esc(note)}</span>` : "") + `</span>`;
  if (tick) return `<li class="lot"><label class="lot-tick inline"><input type="checkbox" ${rfGives(l) ? `data-order="${esc(l.order)}" checked` : "disabled"}>${text}</label></li>`;
  return `<li class="lot">${text}</li>`;
}
const rfLines = (lines) => lines.map((s) => `<div class="acct-line">${esc(s)}</div>`).join("");
function rfRender() {
  const r = CLOUD.rf; if (!r) return;
  const msg = $("#rf-msg"), body = $("#rf-body"), more = $("#rf-more-body"), d = r.done || r.dry;
  const say = (s) => { msg.hidden = !s; msg.textContent = s || ""; msg.classList.toggle("err", !!s); };
  const days = fmtN(d.payout_business_days || 3), rdays = fmtN(r.dry.refund_days ?? REFUND_DEFAULTS.refund_days);
  const pct = Number(r.dry.fee_percent ?? REFUND_DEFAULTS.fee_percent);
  // the rules in one short line + the refund page
  const rules = `<div class="acct-line">${esc(t("rf.rules", { back: fmtN(100 - pct), days: fmtN(r.dry.full_refund_days ?? REFUND_DEFAULTS.full_refund_days), rdays,
    years: fmtN(r.dry.kr_refund_years ?? REFUND_DEFAULTS.kr_refund_years) }))}`
    + (CLOUD.f.legal ? ` <a href="legal/refund.html" target="_blank" rel="noopener">${esc(t("cloud.buyTermsLink"))}</a>` : "") + `</div>`;
  const list = (rows) => (rows.length ? `<ul class="lots">${rows.join("")}</ul>` : "");
  const lots = Array.isArray(r.dry.lots) ? r.dry.lots : [];
  $("#rf-btns").hidden = $("#rf-go").hidden = $("#rf-cancel").hidden = !!r.done;
  if (r.done) {   // the answer of the real call
    const back = d.refunded || [], skipped = d.skipped || [], late = back.some((l) => l.late), owed = late ? "" : totalsText(d.totals), several = back.length + skipped.length > 1;
    // (a purchase it left out: its line says so; the reason with its order number is under Details. Nothing unused in it any
    // more: refunded before, by a press whose answer was lost, or used)
    const not = (s) => t(s.code === "nothing_unused" ? "rf.already" : "rf.notBack");
    const left = skipped.map((s) => [lots.find((l) => l.order === s.order), not(s)]).filter(([l]) => l);
    body.innerHTML = list([...back.map((l) => rfRow(l, { several })), ...left.map(([l, why]) => rfRow(l, { why }))])
      + (owed ? `<div id="rf-sum" class="rf-back">${esc(t("rf.back", { amounts: owed }))}</div><div class="hint rf-arrives">${esc(t("rf.arrives", { days }))}</div>`
        : late ? `<div class="hint rf-arrives">${esc(t("rf.arrives", { days }))}</div>` : back.length ? rfLines([t("lot.unknownNote")]) : left.length ? "" : rfLines([t("rf.notBack")]));
    more.innerHTML = list(back.map((l) => lotHtml(l))) + rfLines([
      tCount("rf.done", { n: fmtN(d.credits_taken) }, { n: d.credits_taken }),
      ...(owed && back.some((l) => !lotPriced(l)) ? [t("lot.unknownNote")] : []),
      ...skipped.map((s) => t("rf.skip_" + (["not_found", "nothing_unused", "past_12_months", "jp_restricted"].includes(s.code) ? s.code : "not_found"), { order: s.order, rdays })),
      t("rf.balance", { n: fmtN(d.paid_credits) })]) + rules;
    say("");
    return;
  }
  const several = lots.length > 1, tick = lots.filter(rfGives).length > 1;
  // (one refundable purchase: no tick box to read, its order number is sent all the same)
  const rows = lots.map((l) => rfRow(l, { several, tick }) + (!tick && rfGives(l) ? `<input type="checkbox" hidden data-order="${esc(l.order)}" checked>` : ""));
  body.innerHTML = (lots.length ? list(rows) : rfLines([t("rf.none")])) + `<div id="rf-sum" class="rf-back" role="status"></div>`;
  more.innerHTML = list(lots.map((l) => lotHtml(l))) + rfLines([...lotNotes(lots, []), t("rf.payout", { days })]) + rules;
  say(r.err ? r.err + (r.look ? " " + t("key.working") : "") : d.busy ? t("rf.busy") : "");
  rfTotal();
}
const rfTicked = () => $$("#rf-body input[data-order]:checked").map((b) => b.dataset.order);
// drawn again (another language, a refund that did not get through): the ticks stay as the person set them
function rfAgain() {
  const keep = new Set(rfTicked()), had = !CLOUD.rf?.done && $$("#rf-body input[data-order]").length;
  rfRender();
  if (had) $$("#rf-body input[data-order]").forEach((b) => { b.checked = keep.has(b.dataset.order); });
  rfTotal();
}
function rfTotal() {
  const r = CLOUD.rf; if (!r || r.done) return;
  const all = r.dry.lots || [], on = new Set(rfTicked()), lots = all.filter((l) => on.has(l.order)), some = all.some(rfGives);
  const back = totalsText(lotsTotals(some ? lots : all));   // (nothing to tick: "$0.00" for a rest too small to give money back)
  // what the ticked purchases give back (none with a known price: we look it up), or "tick one" while some can be ticked
  const sum = $("#rf-sum");
  sum.textContent = back ? t("rf.back", { amounts: back }) : on.size ? t("lot.unknownNote") : some ? t("rf.tickOne") : "";
  sum.classList.toggle("rf-plain", !back); sum.hidden = !sum.textContent;
  $("#rf-go").disabled = !on.size || !!r.dry.busy || !!r.look || !!CLOUD.rfBusy;
}
// A refund can have gone through although its answer never came (a bad connection), or in another tab while this window
// stood open. The account's own records say so: a line "refund_owed" with this purchase's order number, and the purchase is no
// longer among those with unused credits. -> back: those of `orders`; open: one of them can still be refunded
// The credits and the amount are the record's x: a project may have used some, or the full refund may have ended, since the window
// was opened. A record without an amount (no price known, or an older service): the window's is right for just as many credits,
// as long as its share could not change. For another number, and from the day on which the full refund ends (l.day is Korea's), it
// is not said (late): the purchase, its credits and when the money comes are
function rfSure(r, l, x) {
  const unused = -Number(x.credits), same = unused === Number(l.unused);
  if (x.currency && Number.isFinite(x.amount_minor)) return same && x.amount_minor === l.amount_minor && x.currency === l.currency ? l
    : { ...l, unused, amount_minor: x.amount_minor, currency: x.currency, code: "", record: true };
  const end = Date.parse(l.day + "T00:00:00+09:00") + Number(r.dry.full_refund_days ?? REFUND_DEFAULTS.full_refund_days) * 86400000;
  return same && !(l.code === "full_within_14_days" && Date.now() >= end) ? l : { ...l, unused, amount_minor: null, late: true };
}
async function rfGone(r, orders) {
  const own = new Map(((await api("/api/account/history")).ledger || []).filter((x) => x.kind === "refund_owed" && x.credits < 0).map((x) => [x.order, x]));
  const back = (r.dry.lots || []).filter((l) => orders.includes(l.order) && own.has(l.order));
  if (!back.length) return { back, open: true, now: null };
  const now = await postJSON("/api/account/refund?dry=1", {}), left = new Set((now.lots || []).map((l) => l.order));
  return { back: back.filter((l) => !left.has(l.order)).map((l) => rfSure(r, l, own.get(l.order))), open: orders.some((o) => left.has(o)), now };
}
// the answer d with these purchases among the refunded ones
function rfWith(d, back) {
  const all = [...(d.refunded || []), ...back], has = new Set(back.map((l) => l.order));
  return { ...d, refunded: all, skipped: (d.skipped || []).filter((s) => !has.has(s.order)), totals: lotsTotals(all),
    credits_taken: all.reduce((s, l) => s + Number(l.unused || 0), 0) };
}
// no answer came: true = the refund had gone through, and r.done is what the lost answer would have said. Or an answer came (r.got)
// that left purchases out, and the records could not be read then: now it is complete
async function rfLost(r, orders) {
  const g = await rfGone(r, orders);
  if (CLOUD.rf !== r || r.done) return false;
  if (r.got) { r.done = g.back.length ? rfWith(r.got, g.back) : r.got; r.err = ""; return true; }
  if (g.open || !g.back.length) return false;
  const has = new Set(g.back.map((l) => l.order));
  r.done = rfWith({ paid_credits: g.now.paid_credits, payout_business_days: g.now.payout_business_days,
    skipped: orders.filter((o) => !has.has(o)).map((order) => ({ order, code: "nothing_unused" })) }, g.back);
  r.err = "";
  return true;
}
const RF_LOOK_S = [2, 3, 5, 10, 20, 30];
// Still no word: looked again by itself, at growing distances, while the window is open. Refund is locked meanwhile (r.look). When
// the records are read ten seconds after the press or later and know of no refund, none was made: it can be pressed again. As long
// as they cannot be read, nobody knows: it stays locked, and the window goes on asking (busyWatch: it rests in the end, and
// asks again when the person is back on the tab)
async function rfLook(r, orders, epoch) {
  const from = performance.now(), ten = 1000 * (RF_LOOK_S[0] + RF_LOOK_S[1] + RF_LOOK_S[2]) - 50;   // (a timer may be a little early)
  await busyWatch(() => r.look && CLOUD.rf === r && CLOUD.epoch === epoch, async () => {
    const late = performance.now() - from >= ten;
    try { if (await rfLost(r, orders) || late) r.look = false; } catch (e) { /* nobody knows yet */ }
  }, RF_LOOK_S);
  if (CLOUD.epoch !== epoch) return;
  r.look = false;
  if (CLOUD.rf !== r) { cloudAcctLoad(); return; }   // (closed: the balance is asked again)
  rfAgain();
  if (r.done) { $("#rf-close").focus(); cloudAcctLoad(); }
}
async function rfGo() {
  const r = CLOUD.rf; if (!r || r.done || r.look || CLOUD.rfBusy) return;
  const orders = rfTicked(); if (!orders.length) return;
  CLOUD.rfBusy = true; $("#rf-go").disabled = true;
  const epoch = CLOUD.epoch;
  const word = (e) => (e.status ? e.message : t("toast.netFail"));   // (an answer cut off in the middle too)
  let lost = false, ask = orders;
  try {
    let d = await postJSON("/api/account/refund", { orders });
    // left out because nothing unused is in it any more: refunded a moment ago (then this is said), or used. The records say which:
    // while they cannot be read, neither is said
    const gone = (d.skipped || []).filter((s) => s.code === "nothing_unused").map((s) => s.order);
    if (gone.length) { try { const { back } = await rfGone(r, gone); if (back.length) d = rfWith(d, back); } catch (e) { lost = true; ask = gone; r.got = d; r.err = word(e); } }
    if (CLOUD.epoch !== epoch) return;
    if (CLOUD.rf !== r) { cloudAcctLoad(); return; }   // (closed meanwhile: the balance is asked again)
    if (!lost) { r.done = d; r.err = ""; }
  } catch (e) {
    if (e.stale || CLOUD.epoch !== epoch) return;
    lost = !(e.status < 500);   // (no answer, or the server's trouble: it may have gone through all the same)
    r.err = lost ? word(e) : e.message;
    if (e.body?.code === "account_busy") r.dry = { ...r.dry, busy: true };
    if (lost) { try { await rfLost(r, orders); } catch (er) { /* looked again below */ } }
    if (CLOUD.epoch !== epoch) return;
    if (CLOUD.rf !== r) { cloudAcctLoad(); return; }
  } finally { CLOUD.rfBusy = false; }
  r.look = lost && !r.done;
  rfAgain();
  if (r.look) rfLook(r, ask, epoch);
  if (r.dry.busy && !r.done) rfBusyWatch(r);
  if (r.done) { $("#rf-close").focus(); cloudAcctLoad(); }
}
OV.onClose.refund = () => { CLOUD.rf = null; $("#rf-body").innerHTML = $("#rf-more-body").innerHTML = ""; $("#rf-msg").hidden = true; };

// ---------------------------------------------------------------- a refund claim after the account was deleted (no sign-in)
// The answer is the same whether or not the order exists (the Worker's fixed claim_received): said in the page's words.
const CLAIM_RE = /^[A-Za-z0-9_.:-]{1,100}$/;
function claimMsg(text, err = false) { const m = $("#cl-msg"); m.hidden = !tSay(m, text || ""); m.classList.toggle("err", !!err); }   // (text: as siMsg)
function claimShow() {
  claimMsg(""); $("#cl-order").value = "";
  ovOpen("claim", !!OV.open);
  $("#cl-order").focus();
}
async function claimSend() {
  if (CLOUD.claimBusy) return;
  const order = $("#cl-order").value.trim();
  if (!CLAIM_RE.test(order)) { claimMsg(() => t("code.bad_order"), true); $("#cl-order").focus(); return; }
  CLOUD.claimBusy = true; $("#cl-go").disabled = true;
  try {
    await postJSON("/api/refund/claim", { order });   // (always {code: "claim_received"}: nothing about the order)
    claimMsg(() => t("claim.received"));
    $("#cl-order").value = "";
  } catch (e) { claimMsg(e.stale ? () => t("cloud.again") : e.message, true); }
  finally { CLOUD.claimBusy = false; $("#cl-go").disabled = false; }
}
// ⬇ the user's own credit history (GET /api/account/history?format=csv, CONTRACT §5.2) saved as a file: asked with the
// sign-in header like every call, then handed to the browser as a blob link (no token in any address)
async function cloudHistory() {
  try {
    const csv = await api("/api/account/history?format=csv");
    const a = document.createElement("a"), url = URL.createObjectURL(new Blob([String(csv)], { type: "text/csv" }));
    a.href = url; a.download = `willtoon-credits-${new Date().toISOString().slice(0, 10).replace(/-/g, "")}.csv`;   // (the Worker's own name)
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
  } catch (e) { if (!e.stale) toast(tLater(t, "hist.fail", { msg: e.message }), true, 8000); }
}
window.cloudHistory = cloudHistory;
function acctShow(need = null) {   // need = {n, left} | {none: true}: why the box opened ("not enough pages")
  CLOUD.need = need; acctRender(); acctMsgRender();
  document.body.classList.add("acct-open");   // (account.css: the top bar stays above the page)
  ovOpen("acct");   // (app.js: focus inside, Tab kept in the box, Esc closes)
}
function acctHide() { ovClose("acct"); }
OV.onClose.acct = () => { document.body.classList.remove("acct-open"); CLOUD.need = null; acctRender(); };   // (✕, a click beside the box, Esc)
// "not enough pages" in plain words: how many are left, when the free ones come back, and what can be done
function acctMsgRender() {
  const m = $("#acct-msg"), need = CLOUD.need, a = CLOUD.acct || {};
  m.hidden = !need; if (!need) { m.innerHTML = ""; return; }
  const max = a.limits?.free_pages_per_month ?? 0;
  const bxl = typeof window.boxAcctMsg === "function" ? window.boxAcctMsg(need, a) : null;   // the box rule: in credits (box_cloud.js)
  const lines = bxl || [need.none || !(need.n > 0) ? t("cloud.noneLeft") : tCount("cloud.fewLeft", { n: fmtN(need.n), left: fmtN(need.left ?? a.available) }, { n: need.n })];
  if (!bxl && a.free_back && max) lines.push(tCount("cloud.freeBack", { max: fmtN(max), date: fmtDay(a.free_back) }, { max }));
  if (!bxl) lines.push(t(cloudPacks().length ? "cloud.buyOr" : "cloud.buySoon"));
  m.innerHTML = lines.map((s) => `<div>${esc(s)}</div>`).join("");
}
// a new answer about the account: once there is enough (bought meanwhile, or given back) the message has done its work; else
// it says how many are left now
function needSeen() {
  const need = CLOUD.need, avail = Number(CLOUD.acct.available || 0);
  if (need) CLOUD.need = avail >= Math.max(1, Number(need.credits ?? need.n) || 0) ? null : { ...need, left: undefined };
}

// ---------------------------------------------------------------- after Buy: the credits come by themselves
// The seller tells the Worker of a purchase, often only after the person is back on this page. So the page asks again by
// itself, at growing distances, until there are more bought credits than before (buy.from), also together with those held for
// running projects (buy.all): a project that gives credits back raises the first number alone. Meanwhile their number
// reads "One moment…" and not 0, which would look like lost money.
const BUY_ASK_S = [2, 3, 5, 8, 12, 20, 30, 45, 60, 60];   // (four minutes in all)
const BUY_KEEP_MS = 30 * 60 * 1000;   // so long after the press on Buy, coming back to this page starts the questions again
const paidOf = (a) => Number(a?.paid_credits ?? a?.credits ?? 0);
const allOf = (a) => paidOf(a) + Number(a?.held || 0);
const buyNow = () => (CLOUD.buy && CLOUD.buy.user === cloudUser() ? CLOUD.buy : null);
// v: {user, from, all, sure, at} in this tab's own history entry, so that a reload while the credits are on their way still knows
// of them (nothing is stored in the browser); null = no more. Only its own account takes it up again
function buyKeep(v) {
  try {
    const { buy, ...rest } = history.state || {};
    if (v || buy) history.replaceState(v ? { ...rest, buy: v } : rest, "");
  } catch (e) { /* no history here: a reload starts without it */ }
}
function buyEnd() {
  if (CLOUD.buy) { clearTimeout(CLOUD.buy.timer); CLOUD.buy.chan?.close(); }
  CLOUD.buy = null; buyKeep(null);
}
// sure: `from` is the number before the purchase. The page the seller sends the person back to is a new one and does not know
// it (the credits may be there already): it asks the page where Buy was pressed, if that is still open
function buyStart({ from, all }, sure, at = Date.now()) {
  buyEnd();
  const b = CLOUD.buy = { user: cloudUser(), from, all, sure, at, n: 0, asking: false, timer: null, chan: null };
  buyKeep({ user: b.user, from, all, sure, at });
  try { b.chan = new BroadcastChannel("willtoon-buy"); } catch (e) { return; }
  b.chan.onmessage = (e) => {
    const d = e.data;
    if (CLOUD.buy !== b || d?.user !== b.user) return;
    if (d.ask) { if (b.sure) b.chan.postMessage({ user: b.user, from: b.from, all: b.all }); return; }
    if (b.sure || !Number.isFinite(d.from) || !Number.isFinite(d.all)) return;
    b.from = d.from; b.all = d.all; b.sure = true; buyKeep({ user: b.user, from: b.from, all: b.all, sure: true, at: b.at }); buySeen(); acctRender();
  };
  if (!sure) b.chan.postMessage({ user: b.user, ask: true });
}
function buyBack() {   // the person is back on this page
  const b = CLOUD.buy;
  if (!b) return;
  if (!buyNow() || Date.now() - b.at > BUY_KEEP_MS) { buyEnd(); return; }
  b.n = 0; b.asking = true;
  buyNext(b); acctRender();
}
function buyNext(b) {
  clearTimeout(b.timer);
  if (b.n >= BUY_ASK_S.length) {
    // Asked for the last time. More bought credits than before: they are here, also when a project used up others meanwhile (then
    // buySeen can't tell), and nothing is waited for any more. No more than before: nothing is bought yet, coming back asks again
    if (paidOf(CLOUD.acct) > b.from) buyEnd(); else b.asking = false;
    acctRender(); return;
  }
  b.timer = setTimeout(async () => {
    if (CLOUD.buy !== b || document.hidden) return;   // (hidden: coming back starts them again)
    if (!buyNow()) { buyEnd(); return; }
    await cloudAcctLoad();
    if (CLOUD.buy === b) buyNext(b);
  }, BUY_ASK_S[b.n++] * 1000);
}
function buySeen() {   // the account's answer is here
  const kept = CLOUD.buyRead ? null : history.state?.buy; CLOUD.buyRead = true;   // (once, after this page was loaded)
  const paid = paidOf(CLOUD.acct), all = allOf(CLOUD.acct), here = CLOUD.buyHere;
  if (here) { CLOUD.buyHere = false; buyStart({ from: paid, all }, false); }
  else if (kept && !CLOUD.buy) {
    if (kept.user === cloudUser() && Number.isFinite(kept.from) && Number.isFinite(kept.all) && Date.now() - kept.at < BUY_KEEP_MS) buyStart(kept, kept.sure === true, kept.at);
    else buyKeep(null);   // (another account's, or too long ago)
  }
  const b = buyNow(); if (!b) return;
  if (paid > b.from && all > b.all) { buyEnd(); return; }
  b.from = Math.min(b.from, paid); b.all = Math.min(b.all, all);   // (a project started or charged meanwhile: counted from there)
  if (here || (kept && !b.asking && b.at === kept.at)) buyBack();
}
// the number of bought credits in words
function buyWord(n, words) {
  const b = buyNow();
  return b?.asking && (b.sure || !b.from) ? (n > 0 ? words + " · " : "") + t("key.working") : words;
}

const BUY_WAIT_MS = 15000;   // so long an empty payment window keeps a second one away
async function cloudBuy(k) {
  const user = cloudUser();
  if (!user) { cloudSignedOut(); return; }
  // no outside script is ever loaded into this page: the checkout opens in a new window (Polar: its Checkout
  // Link), and the credits arrive through the provider's webhook to the Worker
  if (!cloudPacks().length) return;
  // a double tap is one purchase: one window (a second one when the first is closed, or has gone to the seller, or still
  // stands empty after BUY_WAIT_MS: then that one goes, and its answer counts no more)
  const last = CLOUD.buying;
  if (last && !last.w.closed && Date.now() - last.at < (last.asking ? BUY_WAIT_MS : 1000)) return;
  if (last?.asking) { try { last.w.close(); } catch (e) { /* closed already */ } }
  // The reseller gets only a random order reference, never the account id (the privacy page): the Worker makes it and
  // keeps it with the account (POST /api/pay/polar; schema.sql pay_refs), and its webhook reads the
  // account back from it. No e-mail is passed (legal draft §0.2); locale = the checkout's language. The window is opened
  // empty inside the click (a window opened after the request's await is a pop-up the browser blocks), cut from this
  // page (opener = null) before it goes to the reseller, and sent there once the Worker has answered.
  let w = null;
  try { w = window.open("", "_blank"); if (w) w.opener = null; } catch (e) { w = null; }
  // (the browser gives no reason, so the sentence ends before it)
  if (!w) { toast(() => t("cloud.payFail", { msg: "" }).replace(/\s*[:\uff1a]\s*$/, ""), true, 8000); return; }
  const mine = CLOUD.buying = { w, at: Date.now(), asking: true };
  try {
    // Polar docs read 2026-11-24, again 2026-12-10 (polar.sh/docs/features/checkout/links): a Checkout Link takes
    // ?reference_id= (saved in the checkout's metadata, copied to the order: the Worker's pay_polar.js reads it)
    const d = await postJSON("/api/pay/polar", {});
    if (CLOUD.buying !== mine || w.closed) return;   // (another window took its place, or the person closed it: nothing is bought here)
    const ref = String(d?.reference_id || "");
    if (!/^wo_[0-9a-f]{32}$/.test(ref)) throw new Error(t("code.unknown", { code: "pay_answer" }));
    const u = new URL(k.link);
    // the empty window is still this page's origin: only an https address may go there (never javascript: or data:)
    if (u.protocol !== "https:") throw new Error(t("code.unknown", { code: "pay_link" }));
    u.searchParams.set("reference_id", ref);
    u.searchParams.set("locale", uiLang());
    w.location.replace(u.toString());   // (back on this page, the account is asked again: buyBack)
    buyStart({ from: paidOf(CLOUD.acct), all: allOf(CLOUD.acct) }, true);
  } catch (e) {
    if (CLOUD.buying !== mine) return;
    try { w.close(); } catch (er) { /* already closed by the person */ }
    toast(tLater(t, "cloud.payFail", { msg: e.message }), true, 8000);
  } finally { mine.asking = false; }
}

// ---------------------------------------------------------------- new project: limits first, then direct uploads
const KIND = (name) => (/\.(png|jpe?g|webp|bmp|gif|avif)$/i.test(name) ? "page" : "archive");
const cloudLimits = () => CLOUD.acct?.limits || APP.info?.limits || {};
// the largest file in MB for this name (a picture; or any other kind the page takes, newproject.js MG_FILE_KINDS: an archive, a
// .pdf, a master file, each with the archive limit as on the server); 0 = unknown
const cloudMaxMB = (name) => +(KIND(name) === "page" ? cloudLimits().page_mb : cloudLimits().archive_mb) || 0;
// null = fine; else the reason, in the page's words (the Worker checks everything again); true = the account box opened
// with the reason and what to do (projects.js mgStart shows no toast then)
function cloudCheckFiles(files) {
  const L = cloudLimits(), pics = files.filter((f) => KIND(f.name) === "page").length;
  const big = files.find((f) => cloudMaxMB(f.name) && f.size > cloudMaxMB(f.name) * 1048576 && !window.bigTakes?.(f));   // (web/bigpics.js: being compressed)
  if (big) return t("srv.largerThan", { name: big.name, mb: cloudMaxMB(big.name) });
  if (L.pages_per_job && pics > L.pages_per_job) return t("srv.perPlan", { n: pics, max: L.pages_per_job });
  // the box rule (web/box_cloud.js): the reading's credits of the pages the Worker can count, not one credit a page
  const bx = typeof window.boxCheckFiles === "function" ? window.boxCheckFiles(files) : null;
  if (bx !== null) return bx || null;
  const a = CLOUD.acct;
  if (a && a.available < 1) { acctShow({ none: true }); return true; }
  if (a && pics > a.available) { acctShow({ n: pics, left: a.available }); return true; }
  return null;
}
// a sealed file's size (CRYPTO_FORMAT §8): header 20 bytes + the plaintext + a 16-byte tag per 1 MiB chunk (at least one)
const sealedSize = (p) => 20 + p + 16 * Math.max(1, Math.ceil(p / WTCrypto.CHUNK));
// the pictures inside a .zip / .cbz, read from its central directory only (the end of the file; nothing is unpacked):
// the page's own count for the hold (CONTRACT §5.2 "pages"); 0 = unknown. It is the count of the service's own reader (Python's
// zipfile, transapp/download.py _zip_pictures) or none: an archive that reader could take in another way is unknown, never guessed
async function zipPictures(f) {
  try {
    const tailLen = Math.min(f.size, 65557), tail = new DataView(await f.slice(f.size - tailLen).arrayBuffer());
    let e = tailLen - 4;
    while (e >= 0 && tail.getUint32(e, true) !== 0x06054b50) e--;
    if (e < 0 || e + 22 > tailLen) return 0;
    const n = tail.getUint16(e + 10, true), size = tail.getUint32(e + 12, true), off = tail.getUint32(e + 16, true);
    // (the list ends where its end record begins: the reader takes the one that stands there, wherever the record says it is)
    if (size < 46 || size > 16777216 || off + size !== f.size - tailLen + e) return 0;
    const bytes = await f.slice(off, off + size).arrayBuffer(), cd = new Uint8Array(bytes), v = new DataView(bytes);
    if (v.getUint32(size - 20, true) === 0x07064b50) return 0;   // (a Zip64 record, with numbers of its own)
    // (a character a byte: the rule asks for plain letters only, and nothing at a name's start is left out, as a UTF-8 mark is)
    const dec = new TextDecoder("latin1"), text = (from, to) => dec.decode(cd.subarray(from, to));
    // (_zip_pictures' rule: a picture in a folder named .something is a page, too)
    const page = (name) => /\.(png|jpe?g|webp|bmp|gif|avif)$/i.test(name) && !name.includes("__MACOSX") && !/(^|\/)\.[^/]*$/.test(name);
    let p = 0, k = 0, pics = 0;
    for (; p < size; k++) {   // every entry that stands there, whatever number the end record gives
      if (p + 46 > size || v.getUint32(p, true) !== 0x02014b50) return 0;
      const more = p + 46 + v.getUint16(p + 28, true), note = more + v.getUint16(p + 30, true), end = note + v.getUint16(p + 32, true);
      if (end > size) return 0;
      const name = text(p + 46, more), pic = page(name);
      if (name.includes("\0")) return 0;   // (the reader ends a name there)
      for (let q = more, to; q + 4 <= note; q = to) {   // a second name in UTF-8 (field 0x7075), which the reader may go by
        to = q + 4 + v.getUint16(q + 2, true);
        if (to > note) return 0;
        const other = v.getUint16(q, true) === 0x7075 ? text(q + 9, to) : name;
        if (other.includes("\0") || page(other) !== pic) return 0;
      }
      if (pic) pics++;
      p = end;
    }
    return k === n ? pics : 0;
  } catch (e) { return 0; }
}
// no name typed: the local server's rule (transapp/jobs.py): an archive's own name cut to the name cap at a word boundary,
// else the pair and the time
function cloudDefaultName(files, o) {
  const arch = files.map((f) => f.name).filter((n) => /\.(zip|cbz|rar|cbr|7z|cb7|epub|pdf)$/i.test(n)).map((n) => NameCap.cut(n.replace(/\.[^.]*$/, ""))).filter(Boolean);
  if (arch.length) return arch[0];
  const d = new Date(), p = (n) => String(n).padStart(2, "0");
  return `${String(o.src).toUpperCase()}→${String(o.dst).toUpperCase()} ${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
}
// A new project, sealed end to end (CONTRACT §5.2): POST /api/projects with object names that say nothing (f001 … in name
// order, a manifest) and sealed sizes -> the project key, made here, wrapped, with the sealed title (PUT …/key) -> each file
// sealed chunk by chunk and PUT to its presigned link (a failed file is tried twice more) -> the sealed manifest (the real
// file names, their order, the title) -> POST …/start with an envelope. Anything refused removes the new project again
// (nothing is left half-made). A start whose answer was lost (cloudSend) may run: its project stays, and the same form sent
// again goes on with it, so one press more never makes and pays a second project (cloudBegin). -> {id}
async function cloudBegin(p) {
  try {
    const bx = p.bx, r = await cloudTask(p.id, "start", p.fields, p.wrapped, bx ? bx.clear : null).catch(async (e) => {
      if (e.body?.code !== "started_already") throw e;
      // it had begun: an earlier try got through, its answer was lost, and by the next one its envelope was too old and was
      // sealed again. It runs, so it is kept and opened, as after its first answer. The same word comes when that try was cut
      // short in the service after its credits were set aside and before anything was sent: the project still waits for its
      // start then and never runs. It goes (its credits come back) and the form stays. (No answer here: kept)
      const j = await api(`/api/projects/${encodeURIComponent(p.id)}`).catch((x) => { if (x.stale) throw x; return null; });
      if (j?.note_code === "waiting_uploads" || j?.error_code === "upload_incomplete") throw new Error(t("code.server_error"));
      return { again: 1 };
    });
    CLOUD.begun = null;
    // (r.again: the first answer, with its numbers, never came)
    const said = bx && !r.again && typeof window.boxStarted === "function" ? window.boxStarted(r, bx) : "";
    if (said) toast(said, false, 8000);
    if (p.grant) { try { await p.grant.apply(p.id); } catch (e) { /* the address stays as it was: the person adds the project in the 🤖 box */ } }
  } catch (e) {
    const open = CLOUD.open.has(p.id);   // (nobody knows whether it was taken)
    CLOUD.begun = open ? p : null;
    if (!open && !e.stale) await p.drop();
    if (!open) KEYS.cks.delete(p.id);
    throw e;
  }
  return { id: p.id };
}
async function cloudUpload(title, options, files, onPct) {
  CLOUD.upLeft = false;   // (a new upload has its question again)
  // (a picture compressed here counts as the file the person chose: web/bigpics.js)
  const sig = JSON.stringify([title, options, [...files].map((f) => [f.name, window.bigWas?.(f) ?? f.size, f.lastModified])]), was = CLOUD.begun;
  if (was) {
    const rec = CLOUD.open.get(was.id), old = !rec || (rec.told && Date.now() - rec.told > CLOUD_OPEN_MS);
    if (!old && was.sig === sig) return cloudBegin(was);
    const told = rec?.told, ran = old || await cloudTaken(was.id, rec);
    CLOUD.begun = null;
    if (rec) { clearTimeout(rec.timer); CLOUD.open.delete(was.id); }
    if (ran === false) await was.drop();   // (it never began: this one takes its place)
    else if (!old && !told) { mgLoad().catch(() => {}); throw new Error(t("cloud.arrivedFirst")); }   // (it runs: seen first, then this one)
  }
  const epoch = CLOUD.epoch, user = KEYS.user;   // the account left the page meanwhile (cloudWipe): stop, show nothing more of it
  const gone = () => { if (CLOUD.epoch !== epoch) throw staleErr(); };
  if (!KEYS.ak) throw new Error(t("crypt.bad_args"));
  await keyReady();
  title = NameCap.clean(title);   // a typed name past the cap: refused before anything is sent
  const long = title && mgNameTooLong(title);
  if (long) throw new Error(long);
  await keyPipe();   // the start task could not be sealed to a pinned key: refused before anything is sent
  gone();
  // 🤖 ✍ who translates (who_cloud.js): the style note is sealed into the start task, never a clear option; a project
  // the person's AI agent translates begins with the consent step (cancelled = nothing is made)
  // (a page without who_cloud.js: the note is dropped, it never becomes a clear option)
  const who = typeof window.cloudWhoStart === "function" ? window.cloudWhoStart(options) : { clear: (({ style_note, ...o }) => o)(options || {}), sealed: {} };
  options = who.clear;
  const asks = options.who === "agent" && typeof window.cloudWhoConsent === "function";
  const grant = asks ? await window.cloudWhoConsent(null) : null;
  if (asks && !grant) throw new Error(t("whoc.cancelled"));
  gone();
  // the pages run in the order of their names (001, 002 … ; page2 before page10), as on the local server
  const list = [...files].sort((a, b) => a.name.localeCompare(b.name, "en", { numeric: true }));
  const objs = list.map((f, i) => "f" + String(i + 1).padStart(3, "0"));
  const name = title || cloudDefaultName(list, options);
  const manifest = new TextEncoder().encode(JSON.stringify({ v: 1, title: name, files: list.map((f, i) => ({ obj: objs[i], name: f.name, size: f.size })) }));
  const pages = await window.firstCount?.(list, options.first) ?? list.length;   // (web/firstpages.js)
  gone();
  const c = await keyAgain(() => postJSON("/api/projects", { options, pages,
    files: [...list.map((f, i) => ({ obj: objs[i], size: sealedSize(f.size), kind: /\.pdf$/i.test(f.name) ? "pdf" : KIND(f.name) })),
      { obj: "manifest", size: sealedSize(manifest.length), kind: "manifest" }] }));
  const drop = () => upDrop(c.id);
  let begin = null;
  upOn(c.id);
  try {
    // the box rule (web/box_cloud.js): what the start holds, asked again when the Worker's numbers are not the form's;
    // the limit sealed and in the clear. null = not a box project
    const bx = typeof window.boxStart === "function" ? await window.boxStart(c, list, options) : null;
    KEYS.kids.set(c.id, KEYS.id);
    const { ck, wrapped } = await WTCrypto.makeProjectKey(KEYS.ak, { user, job: c.id });
    KEYS.cks.set(c.id, { ck, wrapped });
    gone();
    const title_enc = await keySealTitle(c.id, name);
    await keyAgain(() => putJSON(`/api/projects/${encodeURIComponent(c.id)}/key`, { key: wrapped, title_enc, ...keyOwn(c.id) }));
    const link = new Map(c.uploads.map((u) => [u.obj, u]));
    const total = list.reduce((s, f) => s + sealedSize(f.size), 0) || 1, sent = new Array(list.length).fill(0);
    const show = (i, key, pct) => {
      if (CLOUD.epoch !== epoch) return;
      $("#mg-files").textContent = t(key, { name: list[i].name, pct, i: i + 1, n: list.length });
      onPct?.(Math.min(99, Math.floor((100 * sent.reduce((s, x) => s + x, 0)) / total)));
    };
    for (let i = 0; i < list.length; i++) {
      const f = list[i], u = link.get(objs[i]);
      // each 1 MiB piece goes into the browser's blob store as soon as it is sealed (encryptFile's chunk hand-over), and the
      // file is read slice by slice: a 300 MB archive is never held twice in memory
      const parts = [];
      await WTCrypto.encryptFile(ck, f, { job: c.id, name: objs[i], onChunk: (b) => { parts.push(new Blob([b])); },
        onProgress: (n, of) => show(i, "cloud.sealFile", Math.floor((100 * n) / (of || 1))) });
      gone();
      const blob = new Blob(parts, { type: "application/octet-stream" }); parts.length = 0;
      await cloudPut(u, blob, (n) => { sent[i] = n; show(i, "cloud.upFile", Math.floor((100 * n) / (blob.size || 1))); }, gone, f.name);
    }
    const sm = await WTCrypto.encryptBytes(ck, manifest, { job: c.id, name: "manifest" });
    await cloudPut(link.get("manifest"), new Blob([sm], { type: "application/octet-stream" }), () => {}, gone, "manifest");
    gone();
    upEnd(c.id);
    onPct?.(100);
    begin = { id: c.id, sig, fields: { title: name, ...who.sealed, ...(bx ? bx.sealed : {}) }, wrapped, bx, grant, drop };
  } catch (e) {
    // (kept in mind until its delete is answered: Safari stops a leaving page's upload, and this request too, before "pagehide")
    if (e.stale) upStale(c.id); else await drop();
    KEYS.cks.delete(c.id);
    throw e;
  }
  return cloudBegin(begin);
}
const UP_NOW = new Set();   // a new project's file on its way (cloudWipe)
async function cloudPut(u, blob, onBytes, gone, label) {   // three tries
  for (let k = 0; k < 3; k++) {
    gone();
    try { await putFile(u, blob, onBytes, UP_NOW); return; } catch (e) { onBytes(0); }
  }
  throw new Error(t("cloud.upFail", { name: label }));
}
// (the last lock on the way out: only a sealed file leaves, CRYPTO_FORMAT §8: it begins with WTN1)
const SEALED = "WTN1";
async function putFile(u, f, onBytes, now = null) {
  if (new TextDecoder("latin1").decode(await f.slice(0, SEALED.length).arrayBuffer()) !== SEALED) throw new Error("not sealed");
  return new Promise((ok, bad) => {
    const x = new XMLHttpRequest();
    x.open("PUT", u.url);
    Object.entries(u.headers || {}).forEach(([k, v]) => x.setRequestHeader(k, v));
    x.upload.onprogress = (e) => onBytes(e.loaded);
    x.onerror = x.onabort = () => bad(new Error("network"));
    x.onloadend = () => now?.delete(x);
    x.onload = () => (x.status >= 200 && x.status < 300 ? (onBytes(f.size), ok()) : bad(new Error(String(x.status))));
    now?.add(x); x.send(f);
  });
}
// a refused upload / start: "not enough pages" opens the account box with the reason; the rest as a toast. -> handled?
function cloudStartFailed(e) {
  if (e.status === 402) {
    const b = e.body || {};
    acctShow(b.code === "not_enough_pages" && b.pages > 0 ? { n: +b.pages, left: +b.available }
      : b.code === "not_enough_credits" && b.credits > 0 ? { credits: +b.credits, left: +b.available } : { none: true });
    cloudAcctLoad();
    return true;
  }
  toast(() => t("toast.startFail", { msg: e instanceof WTCrypto.CryptError ? cryptText(e) : e.message }), true, 9000);
  return true;
}

// ---------------------------------------------------------------- 📥 the .cbz, zipped in the page (store-only ZIP), or the
// same pages as a plain .zip ("pages as pictures": the same entries, another name and type)
const CRC_T = (() => { const a = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; a[n] = c >>> 0; } return a; })();
function crc32(b) { let c = 0xffffffff; for (let i = 0; i < b.length; i++) c = CRC_T[(c ^ b[i]) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; }
// [{name, bytes: Uint8Array} | {name, blob, crc, size}] -> Blob (ZIP, method 0 = stored, UTF-8 names; comic readers open a
// .cbz of PNG pages) of the given type. Past 4 GB (500 scanned pages) the places are ZIP64 numbers; below it nothing of them
function zipStore(files, type = "application/vnd.comicbook+zip") {
  const enc = new TextEncoder(), parts = [], dir = [], BIG = 0xffffffff;
  const long = (v, o, n) => v.setBigUint64(o, BigInt(n), true);
  let off = 0;
  const d = new Date(), time = (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1);
  const date = ((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate();
  for (const f of files) {
    const name = enc.encode(f.name), crc = f.blob ? f.crc : crc32(f.bytes), n = f.blob ? f.size : f.bytes.length;
    const h = new DataView(new ArrayBuffer(30));
    [[0, 0x04034b50, 4], [4, 20, 2], [6, 0x0800, 2], [8, 0, 2], [10, time, 2], [12, date, 2], [14, crc, 4], [18, n, 4], [22, n, 4], [26, name.length, 2], [28, 0, 2]]
      .forEach(([o, v, s]) => (s === 4 ? h.setUint32(o, v, true) : h.setUint16(o, v, true)));
    const c = new DataView(new ArrayBuffer(46)), far = off >= BIG;
    [[0, 0x02014b50, 4], [4, far ? 45 : 20, 2], [6, far ? 45 : 20, 2], [8, 0x0800, 2], [10, 0, 2], [12, time, 2], [14, date, 2], [16, crc, 4], [20, n, 4], [24, n, 4],
      [28, name.length, 2], [30, far ? 12 : 0, 2], [32, 0, 2], [34, 0, 2], [36, 0, 2], [38, 0, 4], [42, far ? BIG : off, 4]]
      .forEach(([o, v, s]) => (s === 4 ? c.setUint32(o, v, true) : c.setUint16(o, v, true)));
    parts.push(h, name, f.blob || f.bytes); dir.push(c, name);
    if (far) { const x = new DataView(new ArrayBuffer(12)); x.setUint16(0, 1, true); x.setUint16(2, 8, true); long(x, 4, off); dir.push(x); }
    off += 30 + name.length + n;
  }
  const size = dir.reduce((s, x) => s + x.byteLength, 0), e = new DataView(new ArrayBuffer(22));
  if (off >= BIG) {   // the ZIP64 end record and the place it stands at
    const z = new DataView(new ArrayBuffer(76));
    z.setUint32(0, 0x06064b50, true); long(z, 4, 44); z.setUint16(12, 45, true); z.setUint16(14, 45, true);
    long(z, 24, files.length); long(z, 32, files.length); long(z, 40, size); long(z, 48, off);
    z.setUint32(56, 0x07064b50, true); long(z, 64, off + size); z.setUint32(72, 1, true);
    dir.push(z);
  }
  [[0, 0x06054b50, 4], [4, 0, 2], [6, 0, 2], [8, files.length, 2], [10, files.length, 2], [12, size, 4], [16, Math.min(off, BIG), 4], [20, 0, 2]]
    .forEach(([o, v, s]) => (s === 4 ? e.setUint32(o, v, true) : e.setUint16(o, v, true)));
  return new Blob([...parts, ...dir, e], { type });
}
const ZIP_KINDS = { cbz: { ext: "cbz", type: "application/vnd.comicbook+zip", comic: true },
                     zip: { ext: "zip", type: "application/zip" },
                     jpg: { ext: "zip", type: "application/zip", jpg: true } };
const JPG_QUALITY = 0.92;   // (the app on your own PC: transapp/draw.py JPG_QUALITY)
// a page's PNG -> its JPG (a Blob), or null where this browser cannot make one: a page larger than its canvas may be stays
// an empty canvas without a word (older iPhones: 16.7 megapixels), a browser set to hide itself hands out made-up pixels
// instead of the canvas's own, and one short of memory leaves out the page or a part of it. The first two are seen by reading
// back what was painted; and no JPG leaves before it was opened again and is the page (bigpics.js picLook, picSame)
async function pageJpg(bytes) {
  const c = document.createElement("canvas");
  let bm = null;
  try {
    bm = await createImageBitmap(new Blob([bytes], { type: "image/png" }));
    const w = c.width = bm.width, h = c.height = bm.height, x = c.getContext("2d", { willReadFrequently: true });   // (in main memory, as in bigpics.js)
    if (String([w, h]) !== String(pngSize(bytes))) return null;
    const holds = (rgb) => { const d = x.getImageData(w - 1, h - 1, 1, 1).data; return d[3] === 255 && rgb.every((v, i) => Math.abs(d[i] - v) < 9); };
    for (const rgb of [[40, 120, 200], [255, 255, 255]]) {   // (the white stays under the page: a JPG has no see-through)
      x.fillStyle = `rgb(${rgb})`; x.fillRect(0, 0, w, h);
      if (!holds(rgb)) return null;
    }
    x.drawImage(bm, 0, 0);
    const page = window.picLook(bm);
    bm.close(); bm = null;   // (one full picture at a time from here)
    const b = await new Promise((ok) => { c.toBlob(ok, "image/jpeg", JPG_QUALITY); });
    c.width = c.height = 0;
    if (!b?.size || b.type !== "image/jpeg") return null;
    bm = await createImageBitmap(b);
    return bm.width === w && bm.height === h && window.picSame(page, window.picLook(bm)) ? b : null;
  } catch (e) { return null; } finally { bm?.close(); c.width = c.height = 0; }
}
// One step of a download (a page fetched, its drawing). The service answers so many requests a minute and no more, and a
// project of more than 300 pages can ask faster than that: refused as "too many requests" (429), the step waits and is done
// again, for two minutes without an answer at most; after a connection that dropped, three times. The button goes on
// showing the page. Anything else goes to the caller as it came.
const DL_WAIT = { busy: [10000, 12], net: [1500, 3] };
async function cloudGoOn(step) {
  const epoch = CLOUD.epoch, n = { busy: 0, net: 0 };
  for (;;) {
    try { return await step(); } catch (e) {
      const why = e.status === 429 ? "busy" : e.net || e instanceof TypeError ? "net" : "";   // (TypeError: cut off in the middle of a file)
      if (!why || e.stale || ++n[why] > DL_WAIT[why][1]) throw e;
      await new Promise((r) => setTimeout(r, DL_WAIT[why][0]));
      if (CLOUD.epoch !== epoch) throw staleErr();
    }
  }
}
// a lettered page as a download has it: opened, with its saved drawing in it when it has one
async function cloudDlPage(j, p, drawn) {
  const bytes = await cloudGoOn(() => cloudOpenFile(`/api/projects/${encodeURIComponent(j.id)}/file/out/${encodeURIComponent(p.name + ".png")}?v=${p.v || 0}`));
  return drawn.has(p.name) ? cloudGoOn(() => window.drawCloudFlatten(j.id, p.name, bytes)) : bytes;
}
const cloudDrawn = (j) => (window.drawStore?.hosted && window.drawCloudFlatten ? cloudGoOn(() => window.drawStore.list(j.id)) : new Map());
// j: the project (the open one by default; the "download now?" box passes the one it asks about); btn: the button that shows
// the progress; kind: "cbz", "zip" or "jpg" (ZIP_KINDS). -> true once the file was handed to the browser
async function cloudZip(j = MG.job, btn = $("#mg-download"), kind = "cbz") {
  const zk = ZIP_KINDS[kind];
  if (!j || !zk) return false;
  // never a dead button: a download already packing, or no lettered page to pack, is said
  if (CLOUD.zipping) { toast(tLater(t, "cloud.zipBusy"), true, 6000); return false; }
  // (a page hidden by "Hide this page" is no part of any download: projects.js mgClean keeps it out of j.pages, and the
  // .cbz asks it again here, so a detail read another way cannot bring it in)
  const pages = (j.pages || []).filter((p) => p.done && p.hidden !== true);
  if (!pages.length) { toast(tLater(t, "cloud.zipNone"), true, 6000); return false; }
  CLOUD.zipping = true;
  const label = btn.textContent;
  try {
    // each lettered page fetched sealed and opened here, then moved into the blob store at once (not kept twice in memory);
    // a page with a saved drawing goes in flattened (draw_cloud.js drawCloudFlatten: the page × mul, top, frames)
    const files = [], drawn = await cloudDrawn(j), asPng = [];
    for (let i = 0; i < pages.length; i++) {
      btn.textContent = t("cloud.zipping", { i: i + 1, n: pages.length });
      const p = pages[i], png = await cloudDlPage(j, p, drawn), pic = zk.jpg ? await pageJpg(png) : null;
      if (zk.jpg && !pic) asPng.push(p.name);
      const bytes = pic ? new Uint8Array(await pic.arrayBuffer()) : png;
      files.push({ name: `${p.name}.${pic ? "jpg" : "png"}`, crc: crc32(bytes), size: bytes.length, blob: new Blob([bytes]) });
    }
    // a .cbz carries ComicInfo.xml so a comic reader opens a manga project right-to-left (the same bytes the app's
    // server writes: web/comicinfo.js is the page's copy of transapp/comicinfo.py). A .zip of pictures gets none: it is
    // not a comic archive, and a reader would not look inside it for one.
    if (zk.comic) files.push({ name: "ComicInfo.xml", bytes: new TextEncoder().encode(window.ComicInfo.xml(
      pages.length, !!j.reader?.rtl, j.options?.dst || j.options?.lang || null)) });
    const a = document.createElement("a"), url = URL.createObjectURL(zipStore(files, zk.type));
    a.href = url; a.download = `${String(mgName(j)).replace(/[\\/:*?"<>|]+/g, "_").slice(0, 100)}${zk.jpg && asPng.length < pages.length ? " (JPG)" : ""}.${zk.ext}`;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
    if (asPng.length) toast(jpgAsPng(asPng), false, 12000);
    return true;
  } catch (e) { if (!e.stale) toast(() => t("cloud.zipFail", { msg: e instanceof WTCrypto.CryptError ? cryptText(e) : e.message }), true, 8000); return false; }
  finally { CLOUD.zipping = false; btn.textContent = label; }
}

// ---------------------------------------------------------------- 📕 the same pages as one PDF (made here, no server)
// The hosted PDF: each lettered page fetched sealed and opened in this page (cloudOpenFile), then written into one PDF by
// pdfwrite.js — the same lossless writer transapp/pdfout.py is, so the service never sees a page it can read and stores
// nothing new. Each page is written before the next one is fetched, so one page at a time stands in memory. A page with a
// saved drawing goes in flattened, exactly as the .cbz has it. `/Direction /R2L` comes from the project's own reader
// setting, `/Lang` from its target language.
// A page over the pixel limit (`limits.max_page_mp`, the server's own `download.page_megapixels`; the hosted Worker
// sends no pixel limit, so 64 — the server's default — is used there) is refused
// by name BEFORE it is encoded: a 30 000 x 30 000 page is a 3.6 GB picture and the page would hold it twice.
// The check is on the picture's own size, read from its header.
async function cloudPdf(j = MG.job, btn = $("#mg-pdf")) {
  if (!j) return false;
  if (CLOUD.zipping) { toast(tLater(t, "cloud.zipBusy"), true, 6000); return false; }
  const pages = (j.pages || []).filter((p) => p.done && p.hidden !== true);
  if (!pages.length) { toast(tLater(t, "cloud.zipNone"), true, 6000); return false; }
  if (!window.PdfWrite) { toast(tLater(t, "cloud.pdfFail", { msg: "pdfwrite.js" }), true, 8000); return false; }
  CLOUD.zipping = true;
  const label = btn ? btn.textContent : "";
  try {
    // the page's pixel limit: the account's or the app's own (`limits.max_page_mp`), else 64 — the server's own default
    // (transapp/download.py PAGE_MP), which is what a hosted project is held to as well
    const cap = +(cloudLimits().max_page_mp || 64);
    const drawn = await cloudDrawn(j);
    const pdf = window.PdfWrite.pdfWriter({ rtl: !!j.reader?.rtl, lang: j.options?.dst || j.options?.lang || null });
    for (let i = 0; i < pages.length; i++) {
      if (btn) btn.textContent = t("cloud.zipping", { i: i + 1, n: pages.length });
      const p = pages[i], bytes = await cloudDlPage(j, p, drawn);
      const [w, h] = pngSize(bytes) || [];
      if (!w || !h || w * h > cap * 1e6)
        throw new Error(t("cloud.pdfPageBig", { page: p.name, w: w || "?", h: h || "?", mp: cap }));
      await pdf.add(bytes);
    }
    const a = document.createElement("a"), url = URL.createObjectURL(pdf.end());
    a.href = url; a.download = `${String(mgName(j)).replace(/[\\/:*?"<>|]+/g, "_").slice(0, 100)}.pdf`;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
    return true;
  } catch (e) {
    if (!e.stale) toast(() => t("cloud.pdfFail", { msg: e instanceof WTCrypto.CryptError ? cryptText(e) : e.message }), true, 8000);
    return false;
  } finally { CLOUD.zipping = false; if (btn) btn.textContent = label; }
}

// the width and height a PNG's IHDR gives -> [w, h], or null when the bytes are not a PNG
function pngSize(bytes) {
  if (!bytes || bytes.length < 24 || bytes[0] !== 0x89 || bytes[1] !== 0x50) return null;
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  return [v.getUint32(16), v.getUint32(20)];
}

// ---------------------------------------------------------------- ⬇ "download this project now?" and the deletion date
// A project's files stay in the store keep_days (GET /api/info features.keep_days = the Worker's limits.js keepDays) from
// its creation: the ch/ lifecycle rule counts each file from its last write and the project's key.json is written at its
// creation, so created + keep_days is the earliest moment its results can go (an edit does not move it; the Worker's list
// drops the row a day later). The page has no number of its own: without the Worker's, or without a creation time, it
// claims no date (keep.soon, keep.cardSoon).
// A project that finished (state done) asks once per browser whether to download it now
// (.cbz, or the same pages as a .zip), over any box that is open. Several at once (a new device; more than one ended while the
// tab was away): one question, for the one that is deleted first (keepUntil; without a date: last); its box says how many more there are, and its answer
// counts for all of them. Asked again at the next list load until it was answered (a download handed to the browser, Later, Esc; a box closed any other way comes
// back) and while this browser cannot keep the mark (storage blocked: CLOUD.keepSeen holds it for this visit only). Kept per account:
// localStorage willtoon.keep.v1 = {<user id>: [project ids]} (ids only, never a title), pruned to the projects in the list.
const KEEP_KEY = "willtoon.keep.v1", KEEP_USERS = 8;
function keepUntil(j) {
  const d = Number(APP.info?.features?.keep_days), c = Number(j?.created);
  if (!(Number.isFinite(d) && d > 0 && Number.isFinite(c) && c > 0)) return null;
  const at = new Date((c + d * 86400) * 1000);
  return Number.isFinite(at.getTime()) ? at : null;   // (an out-of-range sum: no date rather than "Invalid Date")
}
// ONE format for the box and the card: in the page's language and this browser's time zone, to the minute (the seconds are
// dropped, never rounded up); "" when it cannot be written (the callers then say "limited time")
function keepFmt(at) {
  if (!(at instanceof Date) || !Number.isFinite(at.getTime())) return "";
  try { return new Intl.DateTimeFormat(uiLang(), { dateStyle: "medium", timeStyle: "short" }).format(at); }
  catch (e) { try { return at.toLocaleString(); } catch (e2) { return ""; } }
}
const keepDue = (j) => !!j && !mgJobActive(j) && j.state === "done";
// The countdown to the deletion ("13 days, 12 days, 11 days …", then the last days and "getting deleted"; red marks
// in the last 72 hours, with the e-mail sent then, deploy/worker/src/notice.js). The moment D =
// keepUntil (created + keep_days days, to the second). Left = D - now:
//   more than 72 hours: whole days, rounded DOWN (never more time than is left): "Will be deleted in {n} days" (n >= 3);
//   72 hours or less (from the very moment the mail becomes due: now >= D - 72 h): red, by CALENDAR days in this browser's
//     time zone, the zone of the card's date (keepFmt): the date of D minus today's date = 3 or more -> "Will be deleted in 3 days",
//     2 -> "… in 2 days", 1 -> "… tomorrow", 0 -> "… today" (on the day the tooltip's date names; at
//     the 72-hour mark the date of D is 3 days ahead, so the card says what the mail says; more than 3 only when a clock change
//     falls in between: then still "3 days");
//   none left: "Being deleted" (red; the project stays in the list until the service drops it a day later, so a browser
//     clock that runs fast never hides a project that can still be downloaded).
// The exact moment stays in the tooltip (keep.card). The earlier hours and minutes steps (keep.inHours, keep.inMinutes,
// amber "warn") are no longer reached: the last 72 hours speak in days. -> {key, n, lvl: "" | "crit"}
const KEEP_MIN = 60000, KEEP_HOUR = 3600000, KEEP_DAY = 86400000, KEEP_RED = 72 * KEEP_HOUR;
const KEEP_BADGE = ["keep.badge0", "keep.badge1", "keep.badge2", "keep.badge3"];   // (the calendar days left: 0 … 3)
// the calendar days from now's date to at's date in this browser's time zone (0 = the same day; never below 0)
function keepDayGap(atMs, nowMs) {
  const a = new Date(atMs), b = new Date(nowMs);
  const gap = Math.round((Date.UTC(a.getFullYear(), a.getMonth(), a.getDate()) - Date.UTC(b.getFullYear(), b.getMonth(), b.getDate())) / KEEP_DAY);
  return Number.isFinite(gap) ? Math.max(0, gap) : 0;
}
function keepLeft(atMs, nowMs) {
  const left = atMs - nowMs;
  if (!(left > 0)) return { key: "keep.inNow", n: 0, lvl: "crit" };
  if (left > KEEP_RED) return { key: "keep.inDays", n: Math.floor(left / KEEP_DAY), lvl: "" };
  return { key: KEEP_BADGE[Math.min(3, keepDayGap(atMs, nowMs))], n: 0, lvl: "crit" };
}
const keepWords = (c) => (c.n ? tn(c.key, c.n) : t(c.key));
// the countdown line: on a finished project's cover in the list (projects.js mgRenderJobs, class mg-j-keep) and in the open
// project's box under its state (mgRenderHead, class mg-keep-head; mg-keep is lines.js's keep box); its tooltip = the exact date and time (keepFmt). keepPaint
// rewrites it every minute from data-keep-at (ms). Without a date (no keep_days, no creation time): the old "limited time"
// line, no countdown.
function keepLine(j, cls) {
  if (!CLOUD.on || !keepDue(j)) return "";
  const at = keepUntil(j), s = at ? keepFmt(at) : "";
  if (!s) return `<div class="${cls}">${esc(t("keep.cardSoon"))}</div>`;
  const c = keepLeft(at.getTime(), Date.now());
  return `<div class="${cls} keep-cd${c.lvl ? " keep-" + c.lvl : ""}" data-keep-at="${at.getTime()}" title="${esc(t("keep.card", { date: s }))}">${esc(keepWords(c))}</div>`;
}
function cloudKeepCard(j) { return keepLine(j, "mg-j-keep"); }
function cloudKeepHead(j) { return keepLine(j, "mg-keep-head"); }
// the open project's download (no new button): its 📥 .cbz item, the ⋯ that holds it (seen with the menu closed) and the
// "download now?" box's Download now, red in the last 72 hours (the same level as its line)
function keepLevel(j) {
  const at = keepDue(j) ? keepUntil(j) : null;
  return at ? keepLeft(at.getTime(), Date.now()).lvl : "";
}
function keepMarkBtns(sels, lvl) {
  for (const s of sels) {
    const b = $(s); if (!b) continue;
    b.classList.toggle("keep-warn", lvl === "warn");
    b.classList.toggle("keep-crit", lvl === "crit");
  }
}
// the banner above the project list (#keep-banner, index.html): shown while at least one project in the list is red (no
// number, no name), so a reader who came from the mail sees at once which projects it meant
function keepBanner(on) {
  const b = $("#keep-banner"); if (!b) return;
  if (b.hidden === !on) return;
  b.hidden = !on;
}
// ONE timer for every countdown on the page: each run rewrites the lines, the download marks and the banner (no request),
// then waits for the nearest line's next whole minute (at most 60 s; a day's change at midnight is seen within a minute).
// It stops while the tab is hidden (visibilitychange starts it again at once), when no countdown is on the page, and at
// sign-out (cloudWipe).
function keepPaint() {
  clearTimeout(CLOUD.keepCd); CLOUD.keepCd = null;
  if (pressEnd()) { afterPress(keepPaint); return; }   // (web/app.js: it stands on the covers, which are pressed)
  if (!CLOUD.on) { keepBanner(false); return; }
  const now = Date.now();
  let wait = KEEP_MIN, any = false, red = false;
  for (const el of $$("[data-keep-at]")) {
    const at = Number(el.dataset.keepAt); if (!Number.isFinite(at)) continue;
    const c = keepLeft(at, now), w = keepWords(c);
    if (el.textContent !== w) el.textContent = w;
    el.classList.toggle("keep-warn", c.lvl === "warn");
    el.classList.toggle("keep-crit", c.lvl === "crit");
    if (c.lvl === "crit" && el.closest("#mg-jobs")) red = true;
    any = true;
    const left = at - now; if (left > 0) wait = Math.min(wait, left % KEEP_MIN || KEEP_MIN);
  }
  keepBanner(red);
  const open = typeof MG !== "undefined" && MG.job && !$("#mg-download")?.hidden ? MG.job : null;
  keepMarkBtns(["#mg-download", "#rd-more", "#rd-save"], open ? keepLevel(open) : "");
  const box = CLOUD.keep && keepJob(CLOUD.keep.id);
  keepMarkBtns(["#keep-dl"], box ? keepLevel(box) : "");
  if (any && !document.hidden) CLOUD.keepCd = setTimeout(keepPaint, wait + 25);   // (+25 ms: past the minute, not just before)
}
window.cloudKeepPaint = keepPaint;
// -> {<user>: [ids]}; null when this browser's storage cannot be read (then nothing counts as answered)
function keepStore() {
  let s; try { s = localStorage.getItem(KEEP_KEY); } catch (e) { return null; }
  try { const o = JSON.parse(s || "{}"); if (o && typeof o === "object" && !Array.isArray(o)) return o; } catch (e) { /* damaged: begun again */ }
  return {};
}
function keepSave(all) { try { localStorage.setItem(KEEP_KEY, JSON.stringify(all)); } catch (e) { /* storage blocked: this visit only */ } }
// an account deleted in this browser (keys.js kDelAccount): its marks go with it, the other accounts' stay (Privacy
// Policy §8: after a deletion only display choices and the one-time note stay in the browser)
function keepForget(u) {
  const all = keepStore();
  if (!all || !u || !Object.hasOwn(all, u)) return;
  delete all[u];
  if (Object.keys(all).length) keepSave(all); else { try { localStorage.removeItem(KEEP_KEY); } catch (e) { /* storage blocked */ } }
}
window.cloudKeepForget = (u) => { upKeep([]); keepForget(u); window.mgpForget?.(u); };
const keepIds = (all, u) => (all && Array.isArray(all[u]) ? all[u].filter((x) => typeof x === "string") : []);
function keepMark(...marked) {
  const u = CLOUD.user;
  marked.forEach((id) => CLOUD.keepSeen.add(u + "|" + id));
  const all = keepStore(); if (!all) return;
  const ids = keepIds(all, u).filter((x) => !marked.includes(x) && MG.jobs.some((j) => j.id === x));
  delete all[u]; all[u] = [...ids, ...marked];   // (this account last: the marks of accounts not seen for long go first)
  Object.keys(all).slice(0, -KEEP_USERS).forEach((k) => { delete all[k]; });
  keepSave(all);
}
// after every drawing of the list (projects.js mgRenderJobs): the projects due and not answered get the box
function keepCheck() {
  if (!CLOUD.on || !CLOUD.user || typeof MG === "undefined" || !MG.info) return;
  // the box's project left the list (deleted, expired): closed with a note, not marked
  if (CLOUD.keep) {
    if (!MG.jobs.some((x) => x.id === CLOUD.keep.id)) { toast(tLater(t, "code.no_project"), true, 6000); ovClose("keep-ask"); }
    return;
  }
  // the sign-in box, the key step or the release window over the page: asked again once it is gone (no list drawing may come before then)
  if (!$("#signin").hidden || !$("#about").hidden) { clearTimeout(CLOUD.keepT); CLOUD.keepT = setTimeout(keepCheck, 2000); return; }
  const u = CLOUD.user, all = keepStore(), ids = keepIds(all, u), live = ids.filter((x) => MG.jobs.some((j) => j.id === x));
  if (all && live.length !== ids.length) { if (live.length) all[u] = live; else delete all[u]; keepSave(all); }   // projects gone
  const end = (x) => keepUntil(x)?.getTime() ?? Infinity;
  const due = MG.jobs.filter((x) => keepDue(x) && !live.includes(x.id) && !CLOUD.keepSeen.has(u + "|" + x.id)).sort((a, b) => end(a) - end(b) || 0);
  if (due.length) keepShow(due[0], due.slice(1));
}
window.cloudKeepCheck = keepCheck;
const keepJob = (id) => (MG.job?.id === id ? MG.job : MG.jobs.find((x) => x.id === id)) || null;
function keepShow(j, more = []) {
  CLOUD.keep = { id: j.id, more: more.map((x) => x.id), busy: false };
  keepRender();
  ovOpen("keep-ask", true);   // (over a box that is open: that one comes back when this one closes)
}
// (its box keeps the last project's name when it closes)
function keepBlank() { $("#keep-name").textContent = $("#keep-text").textContent = $("#keep-more").textContent = ""; }
function keepRender() {
  const j = CLOUD.keep && keepJob(CLOUD.keep.id); if (!j) return;
  $("#keep-name").textContent = mgName(j);
  const at = keepUntil(j), s = at && at.getTime() > Date.now() ? keepFmt(at) : "";
  $("#keep-text").textContent = s ? t("keep.until", { date: s }) : t("keep.soon");
  const n = CLOUD.keep.more.length;
  $("#keep-more").textContent = n ? tn("keep.more", n) : "";
  $("#keep-more").hidden = !n;
  const under = OV.below.length > 0 || !!(OV.open && OV.open !== "keep-ask") || (typeof ED !== "undefined" && ED.open);   // (another box or Edit mode is open under it: that stays as it is)
  $("#keep-read").hidden = under;
  $("#keep-dl").classList.toggle("primary", under); $("#keep-dl").classList.toggle("ghost", !under);   // (one red button: Read it, else the download)
  keepPaint();   // its Download now: amber / red as the project's line
}
// Later, Esc, or Download now once the .cbz was handed over: answered in this browser, for every project the box spoke of
function keepAnswer() {
  const k = CLOUD.keep; if (!k) return;
  keepMark(k.id, ...k.more);
  ovClose("keep-ask");
}
// closed any way at all: what is still due (one that ended meanwhile; the same again, when it was not answered) at once
OV.onClose["keep-ask"] = () => { CLOUD.keep = null; setTimeout(() => { keepCheck(); if (!CLOUD.keep) window.pwLineSeen?.(); }, 0); };
// Read it: the project in Reader mode (opened first when it is not the open one); an answer too, as Later: its page goes on
// saying until when it is kept, with every download
async function keepRead() {
  const k = CLOUD.keep; if (!k || k.busy) return;
  k.busy = true;
  const epoch = CLOUD.epoch;
  // (it may be the open one whose pages are still on their way: they are fetched first)
  try { if (MG.job?.id !== k.id || !MG.job.pages?.length) await mgOpen(k.id); } finally { k.busy = false; }
  if (CLOUD.epoch !== epoch || CLOUD.keep !== k || MG.job?.id !== k.id) return;   // (not opened: said there; the box stays)
  if (MG.job.pages?.length) keepAnswer();   // (nothing to read: mgrOpen says so, the box stays)
  mgrOpen();
}
// Download now (.cbz) / Pages as pictures (.zip): the same file as the project's 📥 / its .zip item, for this project (read
// first when it is not the open one); a failure is said (cloudZip's toast) and the box stays
async function keepDownload(kind) {
  const k = CLOUD.keep; if (!k || k.busy) return;
  k.busy = true;
  const epoch = CLOUD.epoch;
  try {
    const j = MG.job?.id === k.id ? MG.job : await mgFetch(k.id);
    if (CLOUD.epoch !== epoch) return;
    const ok = kind === "pdf" ? await cloudPdf(j, $("#keep-pdf")) : await cloudZip(j, $(kind === "zip" ? "#keep-zip" : "#keep-dl"), kind);
    if (ok && CLOUD.keep === k) keepAnswer();
  } catch (e) { if (!e.stale) toast(() => t("cloud.zipFail", { msg: e instanceof WTCrypto.CryptError ? cryptText(e) : e.message }), true, 8000); }
  finally { k.busy = false; }
}

// ---------------------------------------------------------------- 🌐 a new page language (app.js uiRelang)
window.cloudRelang = () => {
  if (!CLOUD.on) return;
  if (CLOUD.sess && $("#signin").hidden) cloudLangSync();   // the sign-in e-mails follow the new language
  if (!$("#signin").hidden) siRender(); else siOpenSay();
  acctRender();
  if (!$("#about").hidden) aboutRender();
  if (CLOUD.keep) keepRender();
  if (!$("#refund").hidden) rfAgain();
  window.keysRelang?.();
};
;
// /static/work_cloud.js
// SPDX-License-Identifier: AGPL-3.0-only
// How much of a project's work is done on the hosted service: one percentage over the whole of it, and whether every page can
// be read already. `work: {pct, readable}`, the same two fields the app on your own PC gets from its server
// (transapp/work_left.py). Worked out here, from the clear status alone (state, progress, n_pages, n_done, note_code):
// nothing more about a project leaves the sealed way for it.
//   - The number is time: the seconds of what is done ÷ the seconds of all there is to do, each stage at what it takes on the
//     service's card (PACE). Inside a piece it goes on with the clock, up to nearly the piece's end, and waits there.
//   - It never goes back; 99 at most while the project is at work, 100 when it is finished. Work asked for after the end (a
//     page translated again, an edit) is a new count, over that work alone. It is kept in this page's memory only, nothing of
//     it in the browser's storage: a page loaded anew counts from the status again.
//   - The signs are planned beside the translation there, so every page can be read shortly before the end.
// cloud.js asks for it: cloudJob (the open project), cloudRows (the list), cloudWipe (signing out).
"use strict";
window.workLeft = (() => {
  // the stages in their order: [seconds until its first page, seconds a page], four pages at a time on the card
  const PACE = { start: [20, 0], read: [12, 2], find: [10, 3.3], copy: [8, 1.2], make: [30, 7.5] };
  const ORDER = Object.keys(PACE), NEARLY = 0.95;
  const mem = new Map();   // project -> {pct, n: its pages, at: what was at work, since: when that began}
  const whole = (v) => (Number.isFinite(Number(v)) ? Math.max(0, Number(v)) : 0);
  /** The stage at work: finding the text is the reading's only note the service sends as "other" (pipeline.py CORE_NOTES). */
  const stage = (j) => j.state === "reading"
    ? (["cutting_strip", "shrinking", "loading"].includes(j.note_code) ? "start" : ["reading_model", "reading_again"].includes(j.note_code) ? "copy"
      : j.note_code === "other" ? "find" : "read")
    : ["erasing", "translating", "lettering"].includes(j.state) ? "make" : "start";
  /** {done, piece, all}: seconds done, of the piece at work and of everything. */
  function seconds(j) {
    const total = whole(j.n_pages), ready = whole(j.n_done), p = j.progress || {}, at = stage(j);
    const again = total > 0 && ready >= total;   // (every page was there before: this work is about the pages it names)
    const n = Math.max(1, again ? whole(p.of) : total);
    const todo = again && ["start", "make"].includes(at) ? ["start", "make"] : ORDER;   // (such work reads a page only when asked to)
    const of = (k) => PACE[k][0] + PACE[k][1] * n;
    const step = Math.max(0, whole(p.step) - 1);   // (the page it names is at work, not over)
    // (a stage that looks at some of the pages only: its share of them)
    const over = at === "make" && !again ? Math.min(ready, n) : at === "start" ? 0 : Math.min(n, whole(p.of) ? (step / whole(p.of)) * n : 0);
    const before = todo.slice(0, todo.indexOf(at)).reduce((s, k) => s + of(k), 0);
    return { done: before + (over > 0 ? PACE[at][0] + over * PACE[at][1] : 0), piece: over > 0 ? PACE[at][1] : PACE[at][0] + PACE[at][1],
      all: todo.reduce((s, k) => s + of(k), 0), at: `${at}|${over}|${n}` };
  }
  function of(j, now = Date.now()) {
    if (!j || !j.id) return null;
    const active = mgJobActive(j);   // (an upload that was cut off is not at work)
    const total = whole(j.n_pages), readable = total > 0 && whole(j.n_done) >= total, id = String(j.id);
    if (j.state === "done") {
      mem.delete(id);
      return { pct: 100, readable: true };
    }
    const was = mem.get(id);
    const m = was && !(was.n && total > was.n) ? was : { pct: 0, n: total, at: "", since: now };   // (pages were added: a longer way than the one shown)
    const s = seconds(j);
    if (m.at !== s.at) { m.at = s.at; m.since = now; }
    if (active) {
      const inside = j.state === "waiting" ? 0 : Math.min(NEARLY * s.piece, Math.max(0, now - m.since) / 1000);
      m.pct = Math.min(99, Math.max(m.pct, Math.floor((100 * (s.done + inside)) / s.all)));
    } else if (!was && whole(j.n_done) > 0) {   // at rest, and never seen at work here: the pages it has
      m.pct = readable ? 99 : Math.min(99, Math.floor((100 * seconds({ ...j, state: "translating", progress: null }).done) / s.all));
    }
    m.n = total || m.n;
    mem.set(id, m);
    return { pct: m.pct, readable };
  }
  return { of, wipe: () => mem.clear() };
})();
;
// /static/keys.js
// SPDX-License-Identifier: AGPL-3.0-only
// Willtoon cloud: the account's keys in the page (deploy/PRIVACY_DESIGN.md §2 and §5 "Page"; formats docs/CRYPTO_FORMAT.md;
// the library web/crypto.js = WTCrypto, used as it is). Nobody meets a key: this browser makes one at the first sign-in
// and keeps it. What a person may meet is a password, when they want their comics on another device: ⚙ Settings, one line
// after a finished comic (Safari: from the first project on), one line on the shelf of a browser that cannot open some. An account may so have several
// keys, one per browser that began without the password; every project names the one it was made with.
// Also here: the deletion of the account (⚙ Settings), and the helpers the projects use: project keys, sealed titles,
// sealed tasks. The keys are non-extractable CryptoKeys: in IndexedDB per user (WTCrypto) and in KEYS while the account is
// on the page; project keys live in memory only. No key, recovery code or password ever goes into localStorage, an
// address, a log line or a message. Loaded after cloud.js; on a local server nothing here runs.
"use strict";
// ring: the keys this browser holds [{ak, id, hold?}] (crypto.js loadKeys); ak / id: the one new projects take (null until
// the account is on the page); acct: what GET /api/account says {id: the first key's, box: is there a password, boxes: the
// keys it opens, code: a recovery code may exist}; kids: job -> the id of its key; shut: the list's rows this browser
// cannot open; going: those of them whose deletion was cut short (cloud.js cloudGoing); gone: ids of keys forgotten here since (crypto.js ringOf),
// what this tab opened with one stays open in it; noStore: this browser keeps nothing; cks: job -> {ck, wrapped}; titles: "job|title_enc" -> {title} | {locked}
// revs: job -> the highest detail rev opened in this browser (loadRevs; null until read); pins: web/pipeline_keys.json
const KEYS = { ring: [], gone: [], ak: null, id: "", user: "", acct: null, kids: new Map(), shut: [], going: [], fresh: [], noStore: false, wait: null, closed: null, seen: false,
  cks: new Map(), titles: new Map(), busy: false, mode: "", look: null, revs: null, pins: null };
// whoever gets the key boxes (storage, a break-in at the sign-in service, the user's e-mail) can try passwords on
// them offline, as fast as PBKDF2 allows: at least 12 characters, and the page's own "weak" verdict is refused
const KEY_PASS_MIN = 12;
const KEYS_MAX = 8;   // an account's projects are under at most so many keys, and as many boxes are kept (the Worker refuses more)

// everything of the account's keys leaves the page's memory (cloud.js cloudWipe: sign-out, another account)
function keysWipe() {
  Object.assign(KEYS, { ring: [], gone: [], ak: null, id: "", user: "", acct: null, shut: [], going: [], noStore: false, wait: null, closed: null, seen: false, del: null, revs: null });
  KEYS.kids.clear(); KEYS.cks.clear(); KEYS.titles.clear();
  ovClose("pw", false); pwEmpty();
  ovClose("sk-del", false); $("#sk-del-body").textContent = $("#sk-del-details").textContent = "";
  keysShelf();
}
window.keysWipe = keysWipe;

// a crypto failure in the page's words (CryptError.code); one without words of its own: a plain sentence, its code in the
// console alone
function cryptText(e) {
  const c = e?.code;
  if (e?.task && c === "too_large") return t("code.envelope_too_large");   // (keySeal: a change with too much in it, no project to split)
  if (e instanceof WTCrypto.CryptError) {
    if (tHas("crypt." + c)) return t("crypt." + c);
    if (!e.told) { e.told = true; console.warn("willtoon: " + c); }   // (once: the sentence is asked for again with each language)
    return t("crypt.other");
  }
  return e?.message || String(e);
}
const cryptErr = (code) => new WTCrypto.CryptError(code);

// ---------------------------------------------------------------- after sign-in: -> true once the account and a key are here
function keysEnsure() {
  const user = cloudUser(), epoch = CLOUD.epoch;
  if (KEYS.ak && KEYS.user === user) return Promise.resolve(true);
  if (KEYS.wait?.epoch !== epoch) KEYS.wait = { epoch, p: keysBegin(user, epoch).finally(() => { if (KEYS.wait?.epoch === epoch) KEYS.wait = null; }) };
  return KEYS.wait.p;
}
window.keysEnsure = keysEnsure;
async function keysBegin(user, epoch) {
  const gone = () => CLOUD.epoch !== epoch;
  KEYS.user = user;
  let a;
  for (;;) {
    try { a = await api("/api/account"); break; }
    catch (e) {
      if (e.stale || gone()) return false;
      // the service did not answer: said, and asked again after a pause (nothing of the page shows without the account)
      document.body.classList.add("key-wait"); toast(e.message, true, 5000); await new Promise((r) => setTimeout(r, 5000));
      if (gone()) return false;
    }
  }
  document.body.classList.remove("key-wait");
  CLOUD.acct = a; keyAcct(a);
  let ring = await keyLoad(user);
  if (gone()) return false;
  if (!ring.keys.length) {
    try { const made = await WTCrypto.makeAccountKey(); ring = await keyKeep([made], { use: made.id, first: true }); }
    catch (e) { toast(() => cryptText(e), true, 9000); return false; }
  }
  if (gone()) return false;
  keysTake(ring);
  keyTell();   // (nothing waits for it: the next project tells it if this fails)
  // storage that is not cleared when the disk runs full, where the browser grants it without a question (Firefox asks)
  try { if (!/Firefox/.test(navigator.userAgent)) navigator.storage?.persist?.().catch(() => {}); } catch (e) { /* as it is */ }
  return true;
}
// the keys this browser holds. Storage that does not answer is asked twice more; then the page says so (keysShelf) and goes
// on with a key for this visit: nothing it cannot read is taken for "none" and written over (crypto.js keepKeys `first`)
async function keyLoad(user) {
  for (let k = 1; ; k++) {
    try { return await WTCrypto.loadKeys({ user }); }
    catch (e) {
      if (k === 3) { KEYS.noStore = true; return { keys: [], use: null }; }
      await new Promise((r) => setTimeout(r, 400 * k));
    }
  }
}
// what the account says of its keys (an id once known stays: an answer that was on its way before it was told has none)
function keyAcct(a) {
  const k = a?.key || {};
  KEYS.acct = { id: k.id || KEYS.acct?.id || null, box: !!k.box, boxes: k.boxes || (k.box && k.id ? [k.id] : []), code: !!k.code };
}
async function keyAcctLoad() {
  const epoch = CLOUD.epoch, a = await api("/api/account");
  if (CLOUD.epoch === epoch) { CLOUD.acct = a; keyAcct(a); }
}
const keyHas = (id) => KEYS.ring.find((e) => e.id === id) || null;
// (a key this tab has open and the browser no longer holds stays in the tab: a project open with it can still be saved)
function keysTake({ keys, use, gone = KEYS.gone }) {
  KEYS.ring = [...keys, ...KEYS.ring.filter((e) => !keys.some((x) => x.id === e.id))]; KEYS.gone = gone;
  const e = keyHas(use) || keys[0] || null;
  KEYS.ak = e?.ak || null; KEYS.id = e?.id || "";
  KEYS.titles.forEach((v, k) => { if (v.locked) KEYS.titles.delete(k); });   // (a name that did not open is tried again)
}
// keys for this browser to keep -> all it holds {keys, use}. Where it keeps none (site data switched off): for this visit
async function keyKeep(entries, o = {}) {
  // (back: storage that did not answer, or was cleared under the open page: what this visit used so far is kept too)
  try { const r = await WTCrypto.keepKeys(entries, { user: KEYS.user, main: KEYS.acct?.id || undefined, back: KEYS.ring, ...o }); KEYS.noStore = false; return r; }
  catch (e) {
    if (e.code !== "no_storage") throw e;
    KEYS.noStore = true;
    const keys = KEYS.ring.map((x) => (x.hold ? x : entries.find((y) => y.id === x.id) || x));
    return { keys: [...keys, ...entries.filter((y) => !keys.some((x) => x.id === y.id))], use: o.use || KEYS.id };
  }
}
// The account learns the id of its first key (it names the key and opens nothing). nocode: made here, so nobody holds a
// recovery code of it. Another browser was first: this one's key stays its own, and its projects say so (keyOwn)
async function keyTell() {
  if (!KEYS.ak || KEYS.acct?.id) return;
  const { id, user } = KEYS;
  try {
    await putJSON("/api/key", { id, ...(keyHas(id)?.hold ? { nocode: true } : {}) });
    if (KEYS.user === user && KEYS.acct && !KEYS.acct.id) KEYS.acct.id = id;
  } catch (e) {
    if (!e.stale && e.body?.code === "account_key_exists") await keyAcctLoad().catch(() => {});
  }
}
// A new project's calls: the account's first key changed on another device a moment ago (409 wrong_account_key: nothing was
// made) -> the account is read again and the call made once more, now with `own` where that key is not this one (keyOwn)
async function keyAgain(call) {
  try { return await call(); }
  catch (e) { if (e.stale || e.body?.code !== "wrong_account_key") throw e; }
  await keyAcctLoad();
  return call();
}
// Another tab of this browser may have opened or made a key meanwhile. The key in use is put back where the browser's
// storage was cleared under the open page: a project made now would be lost with the tab. Not a forgotten one (crypto.js
// ringOf): then the next project gets another key, one that stays
async function keysSync() {
  const { user } = KEYS;
  if (KEYS.noStore || !KEYS.ak) return;
  let r;
  try {
    r = await WTCrypto.loadKeys({ user });
    if (KEYS.ring.some((e) => !r.keys.some((x) => x.id === e.id) && !r.gone.includes(e.id))) r = await keyKeep([], { use: KEYS.id });
    if (!r.keys.length) { const made = await WTCrypto.makeAccountKey(); r = await keyKeep([made], { use: made.id, first: true }); }
  } catch (e) { return; }
  if (KEYS.user === user && KEYS.ak) keysTake(r);
}
// the keys the account's projects were made with
const keysUsed = () => new Set([...MG.jobs, ...KEYS.shut].map((j) => keyIdOf(j.id)));
// before a new project: the key it takes is kept in this browser, and the account knows its first key. No room for one more
// key: one of this browser's that has projects is taken; without such a one it is said before anything is uploaded (the
// list is read first: other browsers may have made projects since)
async function keyReady() {
  await keysSync(); await keyTell();
  if (!keysUsed().has(KEYS.id)) await mgLoad();
  const used = keysUsed();
  if (used.has(KEYS.id) || used.size < KEYS_MAX) return;
  const e = KEYS.ring.find((x) => used.has(x.id) && !KEYS.gone.includes(x.id));
  if (!e) throw new Error(t("code.too_many_keys"));
  KEYS.ak = e.ak; KEYS.id = e.id;
}

// ---------------------------------------------------------------- the password: how strong
// Guessers try these first: the most common passwords and words in them, the app's own name, keyboard and counting runs.
const KEY_COMMON = ["password", "passwort", "passw0rd", "passphrase", "qwerty", "qwertz", "azerty", "iloveyou", "letmein",
  "welcome", "admin", "monkey", "dragon", "sunshine", "princess", "football", "baseball", "master", "superman", "batman",
  "trustno", "shadow", "michael", "secret", "hello", "login", "changeme", "freedom", "whatever", "starwars", "pokemon", "naruto",
  "willtoon", "webtoon", "manga", "manhwa", "comic", "love", "god", "abc", "qazwsx", "1q2w3e4r", "zaq1", "asdf", "zxcv"];
const KEY_RUNS = ["qwertyuiop", "asdfghjkl", "zxcvbnm", "1234567890", "abcdefghijklmnopqrstuvwxyz", "1qaz2wsx3edc4rfv", "zaq12wsx"];
// p in lower case without common words, keyboard / counting runs of 4 or more (either way) and digits: what is left to guess
function kRest(p) {
  let s = p.toLowerCase();
  KEY_COMMON.forEach((w) => { s = s.split(w).join(" "); });
  const runs = KEY_RUNS.flatMap((r) => [r, [...r].reverse().join("")]);
  for (let i = 0; i < s.length; i++) {
    let j = i + 1;
    while (j < s.length && runs.some((r) => r.includes(s.slice(i, j + 1)))) j++;
    if (j - i >= 4) { s = s.slice(0, i) + " " + s.slice(j); }
  }
  return s.replace(/[\s\d]+/g, "");
}
// A rough strength verdict -> short | weak | fair | strong. Weak: few different characters ("abababababab"), what is mostly
// common words, keyboard runs and digits ("Password1234", "qwerty123456"), or letters followed by digits or signs only
// ("willtoon2026", "Password123!"). Strong only from 16 characters or several words; the rest is fair when it mixes kinds
// of characters (any script counts as letters) or has two words.
function kLevel(p) {
  const chars = [...p], n = chars.length, kinds = [/[a-z]/, /[A-Z]/, /[0-9]/, /[^A-Za-z0-9]/].filter((r) => r.test(p)).length;
  if (n < KEY_PASS_MIN) return "short";
  if (new Set(chars).size < 6) return "weak";
  if (/^\p{L}+[^\p{L}\s]+$/u.test(p) || [...kRest(p)].length < 5) return "weak";
  const words = p.trim().split(/[\s\-_.,·・、]+/u).filter((w) => [...w].length >= 2).length;
  if (n >= 16 || words >= 3) return "strong";
  return kinds >= 2 || words >= 2 ? "fair" : "weak";
}
const kStrength = (p) => (p ? t("key.str_" + kLevel(p), { n: KEY_PASS_MIN }) : "");
// under the first box: how strong the password is while it is typed; pressed Save, in red, why it does not do (said there only)
const pwStr = (text, err = false) => { const el = $("#pw-str"); tSay(el, text); el.classList.toggle("err", err); };
// the two new-password fields -> the password, or null (said why)
function pwNew() {
  const a = $("#pw-1"), b = $("#pw-2"), level = kLevel(a.value);
  pwMsg("");
  if (level === "short" || level === "weak") { pwStr(() => t(level === "short" ? "pw.short" : "pw.weak", { n: KEY_PASS_MIN }), true); a.focus(); return null; }
  if (a.value === b.value) return a.value;
  pwMsg(() => t("pw.differ"), true); b.focus(); return null;
}

// ---------------------------------------------------------------- the password: the boxes it opens (docs/CRYPTO_FORMAT.md §5)
// the stored boxes, [] without a password
async function pwBoxes() {
  let f; try { f = await api("/api/keybox"); } catch (e) { if (e.status === 404) return []; throw e; }
  const { more, ...one } = f || {};
  return [one, ...(Array.isArray(more) ? more : [])];
}
// All boxes are written in one step, and only over the ones just read (`was`): make(boxes) -> the new list. Another device
// wrote meanwhile, or made a project this page's list does not have yet (409): read and made again.
async function pwPut(make) {
  for (let k = 0; ; k++) {
    const was = await pwBoxes(), boxes = pwFit(await make(was));
    try { await putJSON("/api/keybox", { boxes, was: was.map((b) => b.nonce) }); }
    catch (e) {
      const c = e.body?.code;
      if (k === 3 || (c !== "keybox_changed" && c !== "box_needed")) throw e;
      if (c === "box_needed") await mgLoad();
      continue;
    }
    KEYS.acct = { ...KEYS.acct, box: true, boxes: boxes.map((b) => b.id) };
    return;
  }
}
// at most KEYS_MAX boxes: one whose key has no project goes first, never the one of the key new projects take here
function pwFit(boxes) {
  const used = keysUsed(), list = [...boxes];
  while (list.length > KEYS_MAX) {
    const k = list.map((b) => !used.has(b.id) && b.id !== KEYS.id).lastIndexOf(true);
    if (k < 0) throw new Error(t("code.too_many_keys"));
    list.splice(k, 1);
  }
  return list;
}
// the key new projects take once others were opened: this browser's own when it has projects, else one that has some, the
// account's first before others (so an account comes to few keys, and the password opens new projects at once). Never one
// without its sealed copy (kept by the page before this one): no password can open what is made with it
function pwUse(got) {
  const own = keyHas(KEYS.id), used = keysUsed(), all = [...got, ...KEYS.ring.filter((e) => e.hold)], first = (e) => e.id === KEYS.acct.id;
  if (own?.hold && used.has(own.id)) return own.id;
  return (all.find((e) => first(e) && used.has(e.id)) || got.find((e) => used.has(e.id)) || all.find(first) || got[0]).id;
}
// the keys of this browser a password is to open: the one new projects take, the ones its projects were made with, and
// those a password opened before
function pwMine() {
  const jobs = keysUsed();
  return KEYS.ring.filter((e) => e.id === KEYS.id || jobs.has(e.id) || KEYS.acct.boxes.includes(e.id)).sort((a, b) => (b.id === KEYS.id) - (a.id === KEYS.id));
}
// "" no password yet; "type": there is one, but it does not open all this browser uses (it was never typed here); "set"
const pwState = () => (!KEYS.acct?.box ? "" : pwMine().some((e) => (e.hold || e.id === KEYS.id) && !KEYS.acct.boxes.includes(e.id)) ? "type" : "set");
// projects made here before the password, under a key without its sealed copy: only the key file takes them along
const pwBare = () => pwMine().some((e) => !e.hold && e.id !== KEYS.id && !KEYS.acct.boxes.includes(e.id));

// ---------------------------------------------------------------- the password: its one small window (#pw)
// mode "set": choose or change it. mode "open": type it here (or, for an account made before, its recovery code).
// mode "fresh": the question before the comics that don't open here are deleted
function pwShow(mode) {
  KEYS.mode = mode; pwEmpty(); $("#pw-code-part").dataset.open = "";
  $("#pw-user").value = CLOUD.sess?.email || "";   // (what a password manager saves it under)
  pwRender();
  ovOpen("pw", !!OV.open);
  pwFocus();
  // the account as it is now: another device may have set the password a moment ago (looked for while it is waited for)
  const again = () => keyAcctLoad().then(pressEnd).then(() => {
    if ($("#pw").hidden || KEYS.busy) return;
    const was = $("#pw-old-part").hidden; pwRender();
    if (was && !$("#pw-old-part").hidden) pwFocus();
  }, () => {});
  again();
  clearInterval(KEYS.look);
  KEYS.look = setInterval(() => { if (!document.hidden && KEYS.mode === "open" && !KEYS.busy && $("#pw-go").hidden) again(); }, 5000);
}
window.pwShow = pwShow;
const pwFocus = () => ["#pw-old", "#pw-file-btn", "#pw-1"].map((s) => $(s)).find((el) => el.getClientRects().length)?.focus();
function pwEmpty() {
  ["#pw-old", "#pw-code", "#pw-1", "#pw-2"].forEach((s) => { $(s).value = ""; });
  pwStr(""); $("#pw-code-more").open = false; pwMsg("");
}
// text: a recipe (web/i18n.js tSay: a new page language words it again), or a sentence that stays as it came
const keyMsg = (s, text, err) => { const m = $(s); m.hidden = !tSay(m, text || ""); m.classList.toggle("err", !!err); };
const pwMsg = (text, err = false) => keyMsg("#pw-msg", text, err);
const skMsg = (text, err = false) => keyMsg("#sk-msg", text, err);
function pwRender() {
  const box = !!KEYS.acct?.box, boxes = KEYS.acct?.boxes || [], used = keysUsed(), show = (s, on) => { $(s).hidden = !on; };
  const before = !!KEYS.acct?.code;   // (an account made before: its password was called a passphrase)
  const ask = KEYS.mode === "fresh"; show("#pw-form", !ask); show("#pw-ask", ask);
  if (ask) {
    const n = KEYS.fresh.length;
    $("#pw-h2").textContent = t("pw.freshH"); $("#pw-why").textContent = tn("pw.fresh1", n); $("#pw-keep").textContent = tn("pw.keep", n); $("#pw-del").textContent = tn("pw.del", n);
    show("#pw-more", false); return;
  }
  if (KEYS.mode === "set") {
    // A key kept by the page before this one has no sealed copy, and a key of another device is not here: the password
    // until now opens both, a recovery code the first. Either may be left out (pw.skip says what that means)
    const bare = pwMine().filter((e) => !e.hold), code = bare.some((e) => !boxes.includes(e.id));
    const old = box && (bare.some((e) => boxes.includes(e.id)) || boxes.some((id) => !keyHas(id) && used.has(id)));
    $("#pw-h2").textContent = t("pw.h"); $("#pw-why").textContent = t("pw.notSignIn") + "\n\n" + t("pw.why"); $("#pw-old-l").textContent = t(before ? "pw.oldLP" : "pw.oldL");
    $("#pw-skip").textContent = t(bare.length ? "pw.skip" : "pw.skipOther");
    $("#pw-file-btn").className = "ghost";
    show("#pw-old-part", old); show("#pw-code-part", code); show("#pw-skip", old || code); show("#pw-new-part", true);
    show("#pw-forgot", false); show("#pw-more", false);
    $("#pw-go").textContent = t("pw.save"); show("#pw-go", true);
    return;
  }
  const shut = KEYS.shut.length > 0, link = $("#pw-code-part").dataset.open === "1";
  const type = box && (boxes.some((id) => !keyHas(id)) || pwState() === "type");
  // the shut comics: the ones a key file opens (accounts made before); the ones no password and no key file opens: only the
  // browser that made them does, and that may be this one, cleared since
  const first = KEYS.acct?.id, ids = KEYS.shut.map((j) => keyIdOf(j.id)), filed = pwFile(), alone = ids.some((id) => !boxes.includes(id) && !(before && id === first));
  const file = filed && !boxes.includes(first), rest = !file || ids.some((id) => id !== first), lost = pwLost();
  const why = lost ? ["pw.goneWhy", "pw.goneWeek"] : [...(file ? ["pw.thereFile"] : []), ...(rest ? [box ? "pw.there" : "pw.none"] : [])];
  $("#pw-h2").textContent = t("pw.openH"); $("#pw-old-l").textContent = t(before ? "pw.typeLP" : "pw.typeL");
  $("#pw-why").textContent = type || link ? "" : why.map((k) => t(k)).join("\n\n");
  $("#pw-forgot").textContent = t(filed ? "pw.codeForgot" : "pw.forgot"); $("#pw-file-btn").className = "primary";
  show("#pw-old-part", type && !link); show("#pw-forgot", type && shut && !link); show("#pw-code-part", link);
  show("#pw-new-part", false); show("#pw-skip", false);
  // the quiet ways on: the key file (only where one can open something), a new password where nothing is shut here, and
  // "Start fresh" (never while this browser cannot read what it saved: a reload may open everything)
  const have = filed && !link;
  const fresh = shut && !KEYS.noStore, other = type && !shut;
  show("#pw-have", have); show("#pw-other", other); show("#pw-cleared", fresh && alone && !lost && !type && !link); show("#pw-fresh", fresh); show("#pw-more", have || other || fresh);
  // (a key file opens at once; the button is for what is typed)
  $("#pw-go").textContent = t("pw.open"); show("#pw-go", link ? $("#pw-code-more").open : type);
}
async function pwGo() {
  if (KEYS.busy) return;
  KEYS.busy = true; $("#pw-go").disabled = true; KEYS.gen = mgOpenGen;
  const { user } = KEYS;
  try { await (KEYS.mode === "set" ? pwSave() : pwOpen()); }
  catch (e) { if (!e.stale && KEYS.user === user) pwMsg(e instanceof WTCrypto.CryptError ? () => cryptText(e) : e.message, true); }
  finally { KEYS.busy = false; $("#pw-go").disabled = false; }
}
// Keys a password or a key file opened are this browser's now. "Download this project now?" (cloud.js keepCheck) does not come
// over the comics that open with them: they were finished before. A day old or more: not asked in this browser at all (their
// card says when they are deleted); younger: at the next visit
async function pwTake(got) {
  keysTake(await keyKeep(got, { use: pwUse(got) }));
  const now = KEYS.shut.filter((j) => j.state === "done" && keyHas(keyIdOf(j.id)));
  now.forEach((j) => CLOUD.keepSeen.add(KEYS.user + "|" + j.id));
  const old = now.filter((j) => Date.now() / 1000 - Number(j.created) > 86400);
  if (old.length) keepMark(...old.map((j) => j.id));
}
// the stored boxes opened with what was typed -> their keys, or null (said why)
async function pwTry(boxes, pass) {
  try { return (await WTCrypto.openKeyBoxes(boxes, pass, { user: KEYS.user })).keys; }
  catch (e) { const k = e.code === "auth" ? "pw.bad" : "pw.boxBad"; pwMsg(() => t(k), true); $("#pw-old").select(); return null; }
}
async function pwSave() {
  const pass = pwNew(); if (pass === null) return;
  const typed = (part, field) => ($(part).hidden ? "" : $(field).value), old = typed("#pw-old-part", "#pw-old"), code = typed("#pw-code-part", "#pw-code");
  pwMsg(() => t("key.working"));
  if (!MG.jobs.length) await mgLoad();   // (which keys have projects)
  const got = [];
  if (old) { const r = await pwTry(await pwBoxes(), old); if (!r) return; got.push(...r); }
  if (code.trim()) { const r = await pwReadCode(code); if (!r) return; got.push(r); }
  if (got.length) await pwTake(got);
  // neither at hand: from now on another key, one the password can open; the old one stays in this browser
  if (!keyHas(KEYS.id).hold) { const made = await WTCrypto.makeAccountKey(); keysTake(await keyKeep([made], { use: made.id })); }
  await keyTell();
  await pwPut(async (was) => {
    const mine = pwMine().filter((e) => e.hold), left = was.filter((b) => !mine.some((e) => e.id === b.id));   // (boxes of keys that are not here stay as they are)
    return [...await WTCrypto.sealKeyBoxes(mine, pass, { user: KEYS.user }), ...left];
  });
  toast(tLater(t, "pw.saved"), false, 7000);
  ovClose("pw");
  await pwDone(got.length > 0);
}
async function pwOpen() {
  let late = null;   // (the comics opened, and then this browser's key could not be stored under the password)
  if (!$("#pw-code-part").hidden) {
    if (!$("#pw-code").value.trim()) { $("#pw-code").focus(); return; }
    const r = await pwReadCode($("#pw-code").value); if (!r) return;
    await pwTake([r]);
  } else {
    const pass = $("#pw-old").value; if (!pass) { $("#pw-old").focus(); return; }
    pwMsg(() => t("key.working"));
    const boxes = await pwBoxes();
    if (!boxes.length) { await keyAcctLoad(); pwMsg(""); pwRender(); return; }
    const keys = await pwTry(boxes, pass); if (!keys) return;
    await pwTake(keys);
    // the key of the projects made here before goes into the password's boxes too: they then open on the other devices as well
    const mine = (was) => pwMine().filter((e) => e.hold && !was.some((b) => b.id === e.id));
    if (mine(boxes).length) await pwPut(async (was) => {
      const opened = await WTCrypto.openKeyBoxes(was, pass, { user: KEYS.user }).catch(() => { throw new Error(t("pw.changed")); });
      const add = mine(was), like = was.find((b) => opened.keys.some((e) => e.id === b.id));
      return add.length ? [...was, ...await WTCrypto.sealKeyBoxes(add, pass, { user: KEYS.user, like })] : was;
    }).catch((e) => { if (e.stale) throw e; late = e; });
  }
  const before = KEYS.shut.length;
  await pwDone(true);
  // the window stays with what was typed: Open tries it again (a refusal with words of its own says what helps)
  if (late) {
    pwRender(); if (!KEYS.shut.length) toast(tLater(t, "pw.opened"), false, 5000);
    pwMsg(late.status || late.net ? () => t("pw.later") : late instanceof WTCrypto.CryptError ? () => cryptText(late) : late.message, true); return;
  }
  // some are still shut (another password, or a browser where it was never typed): the window stays and says the next step
  if (KEYS.shut.length) { pwEmpty(); $("#pw-code-part").dataset.open = ""; pwRender(); if (KEYS.shut.length < before) { const k = $("#pw-old-part").hidden ? "pw.partly" : "pw.partlyType"; pwMsg(() => t(k)); } pwFocus(); return; }
  ovClose("pw"); toast(tLater(t, "pw.opened"), false, 5000);
}
// with keys that were not here before the list is read again, and an empty page opens its top project
async function pwDone(list) {
  if (list) await (MG.job || MG.files.length ? mgLoad() : mgShow());
  // The open one was shut. Not where another one was pressed since (it is on its way and owns the screen)
  const j = MG.job, form = mgHiddenBehind();
  if (list && j?.lock === "wrong_key" && KEYS.gen === mgOpenGen) {
    if (keyHas(keyIdOf(j.id))) {   // its key is here now: read again, at the page last looked at, behind the New project form where that is in front
      if (!j.pages.length) MG.page = mgpAt(j.id);
      const open = mgOpen(j.id, true); if (form) window.ncShow(true, true);
      await open;
    } else if (![...MG.jobs, ...KEYS.shut].some((x) => x.id === j.id)) {   // deleted ("Start fresh"): it leaves the screen, too
      kpDrop(j.id); MG.job = null; MG.dirty.clear(); mgRender(); await mgShow();
    }
  }
  keysSetRender(); keysShelf();
}
// "Start fresh": the projects this browser cannot open are deleted, asked once with their number (the same window; the
// harmless button first, the keyboard on it); the ones it opens stay. The Worker deletes only what the question named:
// another one there meanwhile (409 list_changed) -> nothing went, the list is read again and the question can be asked again
function pwAsk(on) {
  if (KEYS.busy || (on && !KEYS.shut.length)) return;
  KEYS.mode = on ? "fresh" : "open"; KEYS.fresh = on ? KEYS.shut.map((j) => j.id) : [];
  pwMsg(""); pwRender(); $(on ? "#pw-keep" : "#pw-fresh").focus();
}
async function pwFresh() {
  const jobs = KEYS.fresh;
  if (KEYS.busy || !jobs.length) return;
  KEYS.busy = true; $("#pw-del").disabled = $("#pw-keep").disabled = true; KEYS.gen = mgOpenGen;
  try {
    await keysSync();
    await postJSON("/api/key/fresh", { keep: KEYS.ring.map((e) => e.id), jobs: [...jobs, ...KEYS.going] });
    await pwDone(true);
    ovClose("pw"); toast(tLater(t, "pw.freshed"), false, 5000);
  } catch (e) {
    if (e.stale) return;
    KEYS.mode = "open"; pwRender();
    // (no answer came: it may have been done all the same)
    if (e.body?.code === "list_changed" || !e.body) { await pwDone(true); if (!KEYS.shut.length) { ovClose("pw"); return; } pwRender(); }
    pwMsg(e.message, true);
  } finally { KEYS.busy = false; $("#pw-del").disabled = $("#pw-keep").disabled = false; }
}

// ---------------------------------------------------------------- a recovery code (accounts made before the password)
// why a typed code does not read, letter-exact (CRYPTO_FORMAT §4 reading: case, spaces, dashes, O/I/L forgiven)
function kCodeWhy(text) {
  const s = String(text || "").normalize("NFKC").toUpperCase().replace(/[\s\-‐-―ー]+/g, "").replace(/O/g, "0").replace(/[IL]/g, "1");
  if (s.length !== 60) return t("key.codeLen", { n: s.length });
  if (/[^0-9A-HJKMNP-TV-Z]/.test(s)) return t("key.codeChar");
  if (!s.startsWith("W1")) return t("key.codeNot");
  return t("key.codeSlip");
}
// a code checked against the account -> its key, or null (said why; `file`: it came in a file)
async function pwReadCode(text, file = false) {
  const no = (f) => { pwMsg(f, true); $(file ? "#pw-file-btn" : "#pw-code").focus(); return null; };
  let r; try { r = await WTCrypto.readRecoveryCode(text); } catch (e) { return no(e.code === "bad_code" ? () => (file ? t("key.noFile") : kCodeWhy(text)) : () => cryptText(e)); }
  return r.id === KEYS.acct?.id ? r : no(() => t(file ? "key.fileOther" : "key.codeOther"));
}
// the saved file: the first thing in it shaped like a code (the rest of the file is our own explanation)
async function kCodeFile(f) {
  if (!f) return;
  let s = ""; try { s = await f.text(); } catch (e) { s = ""; }
  const m = s.match(/W1[0-9A-Za-z]{2}(?:[-\s]?[0-9A-Za-z]{4}){14}/);
  if (!m) { pwMsg(() => t("key.noFile"), true); return; }
  if (KEYS.busy || !(await pwReadCode(m[0], true))) return;
  $("#pw-code").value = m[0];
  if (KEYS.mode === "open") pwGo(); else $("#pw-code-more").open = true;
}

// ---------------------------------------------------------------- the one line above the shelf (#pw-line), the first that applies:
// comics made here in a browser that keeps nothing; comics this browser cannot open; after the first finished comic the
// offer to open it elsewhere, closable, once per account and browser. WebKit clears a site's storage after 7 days of use without a
// visit; persist() does not change that, only an app on the Home Screen is left out, and that one has a storage of its own
// (webkit.org/blog/10218, /tracking-prevention). There the offer says so, from the first project on (it may run while
// the week does), and comes back with each new project until a password is set; comics as old as that without one may be
// the lost ones, and the line leads to what helps.
// localStorage willtoon.pwline.v1 = {<user id>: [the projects it spoke of when it was closed]}
const PWLINE_KEY = "willtoon.pwline.v1";
function pwLineStore(change) {
  try {
    const o = JSON.parse(localStorage.getItem(PWLINE_KEY) || "{}"), all = o && typeof o === "object" && !Array.isArray(o) ? o : {};
    if (change) {
      const was = JSON.stringify(all); change(all); const now = JSON.stringify(all);
      if (now === "{}") localStorage.removeItem(PWLINE_KEY); else if (now !== was) localStorage.setItem(PWLINE_KEY, now);
    }
    return all;
  } catch (e) { return {}; }   // (storage blocked or damaged: KEYS.closed holds it for this visit)
}
const pwForgets = () => /AppleWebKit\/6/.test(navigator.userAgent) && !navigator.standalone && !matchMedia("(display-mode: standalone)").matches;
// comics here that don't open and that the account's key file opens (accounts made before)
const pwFile = () => !!KEYS.acct?.code && !keyHas(KEYS.acct.id) && KEYS.shut.some((j) => keyIdOf(j.id) === KEYS.acct.id);
const pwLost = () => pwForgets() && !KEYS.acct?.box && KEYS.shut.length > 0 && !pwFile() && KEYS.shut.every((j) => Date.now() / 1000 - Number(j.created) > 7 * 86400);
const pwOfferIds = () => MG.jobs.filter((j) => j.state === "done" || pwForgets()).map((j) => j.id);
function pwLineKind() {
  if (!CLOUD.on || !KEYS.ak || !KEYS.acct) return "";
  const set = pwState() === "set";
  if (KEYS.noStore && !set && keysUsed().has(KEYS.id)) return "none";
  if (KEYS.shut.length) return "shut";
  if (set) return "";
  if (KEYS.noStore) return "none";
  const of = pwOfferIds(), s = pwLineStore()[KEYS.user], closed = Array.isArray(s) ? s : KEYS.closed;
  return of.length && (!closed || (pwForgets() && of.some((id) => !closed.includes(id)))) ? "offer" : "";
}
// everything this browser uses opens with the account's first key, and that one is in a key file (accounts made before)
const pwFiled = () => !!KEYS.acct?.code && pwMine().every((e) => e.id === KEYS.acct.id);
// The line's words, true wherever it stands: a password there is already is typed, not chosen; one that opens none of the
// shut comics is not asked for; what a key file opens too is not bound to this browser; and whether comics that don't open
// were made in another browser, or here before its data was cleared, nobody can tell. Where this browser keeps nothing, a
// reload may help; what surely does comes first: the password, or (none there) the key file
function pwLineSay(kind) {
  if (kind === "none") return "pw.noStore";
  if (kind === "shut") return KEYS.noStore ? (KEYS.acct.box ? "pw.shutStore" : pwFile() ? "pw.thereFile" : "pw.shutReload") : pwLost() ? "pw.gone" : KEYS.shut.some((j) => KEYS.acct.boxes.includes(keyIdOf(j.id))) ? "pw.shutType" : "pw.shut";
  if (pwState() === "type") return "pw.typeWhy";
  if (pwForgets()) return /Version\//.test(navigator.userAgent) ? "pw.week" : "pw.weekThis";
  return pwFiled() ? "pw.codeOnly" : "pw.offer";
}
const pwLineGo = (kind) => (kind === "shut" ? (pwLost() ? "pw.help" : "pw.openHere") : pwState() === "type" ? "pw.type" : "pw.choose");
// the open project is one of those that don't open here (come back to by its address, or its key left this browser): its
// head says the line's words with the same button, in the place of its price
const pwShutHere = (j) => j?.lock === "wrong_key" && KEYS.shut.some((x) => x.id === j.id) && pwLineKind() === "shut";
window.pwShutHere = pwShutHere;
window.pwHeadBanner = (j) => (pwShutHere(j) ? `<div class="box-banner"><span>${esc(t(pwLineSay("shut")))}</span>
      <button type="button" class="primary sm" id="box-open-here">${esc(t(pwLineGo("shut")))}</button></div>` : "");
function keysShelf() {
  const el = $("#pw-line"), kind = pwLineKind();
  if (kind) {
    const week = pwForgets(), say = t(pwLineSay(kind));
    if ($("#pw-line-t").textContent !== say) $("#pw-line-t").textContent = say;
    btnText($("#pw-line-go"), t(pwLineGo(kind)));
    const x = $("#pw-line-x"); x.hidden = kind !== "offer"; btnText(x, week ? t("keep.later") : "✕");
    x.setAttribute("aria-label", t(week ? "keep.later" : "set.close"));
  }
  el.dataset.kind = kind; el.hidden = !kind;
  // (the open one's head says the same: drawn again when it does not; mgRenderHead never comes back here)
  const here = $("#box-open-here"), says = here ? here.previousElementSibling.textContent + here.textContent : "";
  if (MG.job?.lock && says !== (pwShutHere(MG.job) ? t(pwLineSay("shut")) + t(pwLineGo("shut")) : "")) mgRenderHead();
}
window.keysShelf = keysShelf;
// the empty list's words; while comics of another browser are there: their number and when the first of them is deleted
// (nothing where the line itself says what happened)
function keysFar(none) {   // none: what an empty list says else (signed out: another sentence)
  const n = KEYS.shut.length;
  if (!n) return t(none);
  if (KEYS.noStore || pwLost()) return "";
  const at = KEYS.shut.map((j) => keepUntil(j)).filter(Boolean).sort((a, b) => a - b)[0], date = at ? keepFmt(at) : "";
  return tn("pw.far", n) + (date ? " · " + t(n > 1 ? "pw.farFirst" : "keep.card", { date }) : "");
}
// The first finished comic: the view is on its pages, the line far above them. Its "download it now?" window closed
// (cloud.js), the offer is brought into view, once; it stays above the shelf after that. Not on a phone: there the page would
// leave the finished comic for it
function pwLineSeen() {
  const el = $("#pw-line"); if (matchMedia("(max-width: 520px)").matches) return;
  if (KEYS.seen || OV.open || pwLineKind() !== "offer" || !el.getClientRects().length || MG.jobs.filter((j) => j.state === "done").length !== 1) return;
  KEYS.seen = true;
  el.scrollIntoView({ block: "nearest" });
}
window.pwLineSeen = pwLineSeen;
function pwLineClose() {
  KEYS.closed = pwOfferIds(); pwLineStore((all) => { all[KEYS.user] = KEYS.closed; });
  keysShelf();
}

// ---------------------------------------------------------------- ⚙ Settings: your comics on another device; delete my account
function keysSetRender() {
  const on = inCloud() && !!KEYS.ak && !!KEYS.acct, st = on ? pwState() : "";
  $("#set-key").hidden = $("#set-del").hidden = !on;
  if (!on) return;
  $("#sk-why").textContent = t(st === "" ? "pw.setWhy" : st === "type" ? "pw.typeWhy" : pwBare() ? "pw.setBare" : "pw.setDone");
  $("#sk-only").hidden = st !== ""; $("#sk-only").textContent = t(pwFiled() ? "pw.codeOnly" : "pw.setOnly");
  $("#sk-pass").textContent = t(st === "" ? "pw.choose" : st === "type" ? "pw.type" : "pw.change");
  $("#sk-pass-new").hidden = st !== "type";
}
window.keysSetRender = keysSetRender;
// 🗑 first asks the Worker what a deletion would do (?dry=1 changes nothing) and shows it there: what goes at
// once, what the law keeps and how long (web/legal/privacy.html §6), the unused bought pages per purchase with what each
// gives back (refund.html items 3 and 5), the free credits (deleted, never refunded), the credit-history download; a
// running project makes the deletion wait. With refundable bought pages: "refund and delete" or "delete without refund"
// (the same amounts stay claimable with the order number: until 120 days after the purchase, a Korean one until its
// credits expire, 5 years after it); else one delete button. Bought pages past 120 days (not Korean) are forfeited by a
// deletion: a red warning line
// (del.forfeit). Then one question.
async function kDelAsk() {
  if (KEYS.busy) return;
  KEYS.busy = true;
  const from = OV.open;
  let d;
  try { d = await postJSON("/api/account/delete?dry=1", {}); }
  catch (e) { if (!e.stale) toast(e.message, true); return; }
  finally { KEYS.busy = false; }
  if (OV.open !== from && !OV.below.some((b) => b.open === from)) return;   // (closed meanwhile: nothing opens by itself)
  KEYS.del = d;
  skMsg("");
  kDelRender();
  $("#sk-del-more").open = false;
  ovOpen("sk-del", true);   // (over Settings or the account page: that one comes back when this one closes)
  $("#sk-del-keep").focus();
  kDelWatch();
}
// while a project runs the deletion has to wait: asked again until it has ended (cloud.js busyWatch); asked anew = a new watch
function kDelWatch() {
  const me = KEYS.delWatch = {};
  window.busyWatch(() => KEYS.delWatch === me && !!KEYS.del?.busy, async () => {
    const had = KEYS.del; if (KEYS.busy) return;
    let d; try { d = await postJSON("/api/account/delete?dry=1", {}); } catch (e) { return; }
    if (KEYS.del === had && !d.busy) { KEYS.del = d; skMsg(""); kDelRender(); }
  });
}
const REFUNDS_MARK = "\u0001refunds\u0001";
// the dry call's purchases that give money back (not the ones Japan's law holds back, nor the ones past 120 days)
const kDelRefundable = (d) => Number(d?.paid_credits || 0) > 0 && (d.lots || []).some((l) => l && !window.LOT_NO_MONEY.includes(l.code));
function kDelRender() {
  const d = KEYS.del; if (!d) return;
  const n = (v) => Number(v || 0).toLocaleString(uiLang());
  const w = (code) => (d.warnings || []).find((x) => x && x.code === code);
  const kept = w("records_kept"), lots = Array.isArray(d.lots) ? d.lots : [], two = kDelRefundable(d);
  const R = window.REFUND_DEFAULTS, rdays = n(d.refund_days ?? R.refund_days);
  // purchases not made in Korea and more than 120 days old: deleting forfeits them (the Worker's warning, else the list)
  const gone = Number(w("paid_credits_forfeited")?.credits ?? lots.filter((l) => l && l.code === "past_12_months").reduce((s, l) => s + Number(l.unused || 0), 0));
  // each part: plain text lines, or the list of purchases (html built from escaped parts). parts: always in view (money and
  // what is lost); more: under Details
  const parts = [], more = [{ s: t("del.now") },
    { s: kept ? t("del.kept", { purchases: n(kept.purchases), projects: n(kept.projects), years: n(kept.years || d.keep_years) })
      : t("del.keptNone", { years: n(d.keep_years) }) }];
  if (Number(d.paid_credits || 0) > 0) {
    parts.push({ s: tCount(two ? "del.paid" : "del.paidNone", { n: n(d.paid_credits) }, { n: d.paid_credits }) });
    if (lots.length) parts.push({ html: `<ul class="lots">${lots.map((l) => lotHtml(l)).join("")}</ul>` });
    lotNotes(lots, d.totals || lotsTotals(lots), false).forEach((s) => parts.push({ s, cls: "del-total" }));
    if (gone > 0) parts.push({ s: tCount("del.forfeit", { n: n(gone), rdays }, { n: gone }), cls: "err del-forfeit" });
    if (two) {
      parts.push({ s: t("del.refundMeans", { days: n(d.payout_business_days ?? 3) }) });
      parts.push({ s: t("del.noRefundMeans", { rdays, years: n(d.kr_refund_years ?? d.claim_years ?? R.kr_refund_years), refunds: REFUNDS_MARK }) });
    }
  } else more.push({ s: t("del.noCredits") });
  const freeCr = Number(d.free_credits ?? w("free_credits_deleted")?.credits ?? 0);
  if (freeCr > 0) parts.push({ s: tCount("del.freeN", { n: n(freeCr) }, { n: freeCr }) }); else more.push({ s: t("del.free") });
  more.push({ s: t("del.hist") });
  if (d.busy) parts.push({ s: t("del.busy"), cls: "err" });
  // the refunds page a line names is a link (the rest of every line is text)
  const link = `<a href="legal/refund.html" target="_blank" rel="noopener">${esc(t("del.refundsLink"))}</a>`;
  const draw = (l) => l.map((p) => (p.html ? p.html
    : `<div class="acct-line${p.cls ? " " + p.cls : ""}">${esc(p.s).split(REFUNDS_MARK).join(link)}</div>`)).join("");
  $("#sk-del-body").innerHTML = draw(parts); $("#sk-del-details").innerHTML = draw(more);
  $("#sk-del-one").hidden = two; $("#sk-del-two").hidden = !two;
  ["#sk-del-go", "#sk-del-refund", "#sk-del-norefund"].forEach((s) => { $(s).disabled = !!d.busy; });
}
// refund: true = the unused bought pages are refunded now; false = they stay claimable (one button: nothing to refund)
async function kDelAccount(refund = false) {
  if (!KEYS.del || KEYS.del.busy) return;
  if (!confirm(t("key.delAcct2"))) return;
  const user = KEYS.user;
  try { await postJSON("/api/account/delete", { refund: !!refund }); }
  catch (e) {
    if (e.stale) return;
    if (e.body?.code === "account_busy") { KEYS.del = { ...KEYS.del, busy: true }; kDelRender(); kDelWatch(); }
    skMsg(e.message, true); return;
  }
  try { await WTCrypto.forgetAccountKey({ user }); } catch (e) { /* nothing kept here */ }
  try { await window.agentForget?.(); } catch (e) { /* (agent.js) no agent links kept */ }
  try { await window.kcForget?.(user); } catch (e) { /* (kept_cloud.js) no changes kept */ }
  // the ids this browser kept for the account: its "download offered" marks (cloud.js) and its agent's last-seen times
  // (agent_presence.js); display choices stay (Privacy Policy §8)
  try { window.cloudKeepForget?.(user); } catch (e) { /* cloud.js not loaded */ }
  pwLineStore((all) => { delete all[user]; });
  try { window.AgentPresence?.wipe(); } catch (e) { /* agent_presence.js not loaded */ }
  sessClear();
  if (typeof MG !== "undefined") { MG.dirty.clear(); CLOUD.upLeft = true; }   // (the account is gone: nothing to ask about)
  try { sessionStorage.setItem("transapp_deleted", "1"); } catch (e) { /* storage blocked: no word after the reload */ }
  location.reload();
}

// ---------------------------------------------------------------- what the projects use (cloud.js, projects.js)
// the key a project was made with: its row's `kid`; a row without one is from before several keys, under the account's first
const keyIdOf = (job) => KEYS.kids.get(job) || KEYS.acct?.id || KEYS.id;
const keyOf = (job) => { const e = keyHas(keyIdOf(job)); if (!e) throw cryptErr("wrong_key"); return e.ak; };
// a new project's key goes with `own` when it is not the account's first one
const keyOwn = (job) => (keyIdOf(job) === KEYS.acct?.id ? {} : { own: true });
// the list's rows as they came: which key each was made with; -> the ones this browser cannot open
async function keysRows(rows) {
  rows.forEach((j) => { if (j.kid) KEYS.kids.set(j.id, j.kid); });
  const shut = () => rows.filter((j) => j.title_enc && !keyHas(keyIdOf(j.id)));
  const n = shut().length;
  if (n) await keysSync();   // (opened in another tab meanwhile? then a password was typed there: the account says so)
  if (shut().length < n) await keyAcctLoad().catch(() => {});
  return shut();
}
// the project key from its wrapped form (GET /api/projects/{id} key) -> {ck, wrapped}; CryptError wrong_key / auth
async function keyCk(job, wrapped) {
  const c = KEYS.cks.get(job); if (c) return c;
  if (!KEYS.ak) throw cryptErr("bad_args");
  if (!wrapped) throw cryptErr("bad_format");
  if (typeof wrapped.id === "string") KEYS.kids.set(job, wrapped.id);
  const ck = await WTCrypto.openProjectKey(keyOf(job), wrapped, { user: KEYS.user, job });
  const r = { ck, wrapped }; KEYS.cks.set(job, r);
  return r;
}
// a sealed title -> {title} or {locked: true} (never an error: the list shows its id)
async function keyTitle(job, enc) {
  if (!enc) return { title: "" };
  const k = job + "|" + enc;
  if (KEYS.titles.has(k)) return KEYS.titles.get(k);
  let r;
  try { r = KEYS.ak ? { title: await WTCrypto.decryptText(keyOf(job), enc, { user: KEYS.user, ctx: "title:" + job }) } : { locked: true }; }
  catch (e) { r = { locked: true }; }
  if (KEYS.ak) KEYS.titles.set(k, r);
  return r;
}
const keySealTitle = async (job, title) => WTCrypto.encryptText(keyOf(job), title, { user: KEYS.user, ctx: "title:" + job });
// 🈯 the page language a project goes on with after the question on it (web/lang_ask.js), sealed on its row as its title is
// (CRYPTO_FORMAT §7), so that the list, which opens no detail, names it in every browser of the account. Every code is
// filled up to one length: the service sees neither the language nor which of the two answers it was
const keySealSrc = async (job, code) => WTCrypto.encryptText(keyOf(job), String(code).padEnd(12), { user: KEYS.user, ctx: "src:" + job });
async function keySrc(job, enc) {
  if (!enc || !KEYS.ak) return "";
  let code = "";
  try { code = (await WTCrypto.decryptText(keyOf(job), enc, { user: KEYS.user, ctx: "src:" + job })).trim(); } catch (e) { return ""; }
  return Object.keys(APP.info?.langs || {}).includes(code) ? code : "";
}
// the GPU job's public keys pinned in this page's own release (web/pipeline_keys.json, served from this site and
// listed in release.json like the scripts), read once per page load. GET /api/info only names which of them is current.
async function keyPins() {
  if (KEYS.pins) return KEYS.pins;
  let r;
  try { r = await fetch("/static/pipeline_keys.json", { cache: "no-cache", credentials: "omit" }); }
  catch (e) { throw new Error(t("toast.netFail")); }
  if (!r.ok) throw new Error(t("cloud.fileFail", { status: r.status }));
  let doc; try { doc = await r.json(); } catch (e) { throw cryptErr("bad_format"); }
  KEYS.pins = doc;
  return doc;
}
// the pinned key the service names as current -> {kid, pub}; a key this page does not pin: CryptError unpinned_key ("this
// page is older than the service: reload"), and nothing is sealed or sent
async function keyPipe() {
  const cur = APP.info?.features?.crypto?.pipeline;
  if (!cur) { const e = new Error(t("code.crypto_not_set_up")); e.body = { code: "crypto_not_set_up" }; throw e; }
  return WTCrypto.pinnedKey(await keyPins(), cur);
}
// for the release window (cloud.js aboutRender): the id of the pinned key tasks are sealed to now, "" when none is (never an error)
const keyPinNow = () => keyPipe().then((k) => k.kid, () => "");
// a task's envelope (start, continue, edit, redo) with the server's clock (GET /api/time), only ever to a pinned key
async function keySeal(job, wrapped, action, fields = {}) {
  const pk = await keyPipe();
  const { now } = await api("/api/time");
  try { return await WTCrypto.sealTask(pk, { ak: keyOf(job), wrapped, user: KEYS.user, job, action, fields, time: Math.floor(Number(now)) }); }
  catch (e) { if (e?.code === "too_large") e.task = true; throw e; }
}
// a sealed detail whose rev is lower than the highest this browser opened for the project is an older version
// served again: CryptError stale (the page keeps what it showed and asks again at the next poll). A higher one is kept
// (numbers only, in IndexedDB beside the key; wiped with it). A detail without rev counts as 0.
async function keyRevs() {
  const user = KEYS.user;
  if (!KEYS.revs) { let r = {}; try { r = await WTCrypto.loadRevs({ user }); } catch (e) { r = {}; } if (KEYS.user !== user) throw cryptErr("bad_args"); KEYS.revs = r; }
  return user;
}
async function keyRevCheck(job, rev) {
  const user = await keyRevs();
  const have = Number(KEYS.revs[job] || 0), got = Number.isSafeInteger(rev) && rev >= 0 ? rev : 0;
  if (got < have) throw cryptErr("stale");
  if (got > have) {
    KEYS.revs[job] = got;
    try { await WTCrypto.saveRevs(KEYS.revs, { user }); } catch (e) { /* a browser that keeps nothing: this visit only */ }
  }
}

// ---------------------------------------------------------------- wiring (once, from cloud.js cloudWire)
function keysWire() {
  $("#pw-form").onsubmit = (e) => { e.preventDefault(); pwGo(); };
  // what a page before this one leaves behind: the keys it forgot, and the closed lines of an account it deleted (this
  // browser holds no key of it any more)
  WTCrypto.sweepKeys().then((users) => pwLineStore((all) => { Object.keys(all).forEach((u) => { if (!users.includes(u)) delete all[u]; }); }), () => {});
  $("#pw-close").onclick = () => ovClose("pw");
  // (beside the window: closed, unless something is typed in it)
  $("#pw").onclick = (e) => { if (e.target.id === "pw" && !["#pw-old", "#pw-code", "#pw-1", "#pw-2"].some((s) => $(s).value)) ovClose("pw"); };
  OV.onClose.pw = () => { clearInterval(KEYS.look); pwEmpty(); };
  $("#pw-1").oninput = () => pwStr(kStrength($("#pw-1").value));
  $("#pw-have").onclick = () => { $("#pw-code-part").dataset.open = "1"; pwMsg(""); pwRender(); pwFocus(); };
  $("#pw-code-more").ontoggle = () => { if ($("#pw").hidden || KEYS.mode === "fresh") return; pwRender(); if ($("#pw-code-more").open && !$("#pw-code").value) $("#pw-code").focus(); };
  $("#pw-file-btn").onclick = () => $("#pw-file").click();
  $("#pw-file").onchange = () => { const f = $("#pw-file").files[0]; $("#pw-file").value = ""; kCodeFile(f); };
  $("#pw-other").onclick = () => pwShow("set");
  $("#pw-fresh").onclick = () => pwAsk(true); $("#pw-keep").onclick = () => pwAsk(false); $("#pw-del").onclick = pwFresh;
  $("#pw-line-go").onclick = () => pwShow(pwLineKind() === "shut" ? "open" : "set");
  $("#pw-line-x").onclick = pwLineClose;
  $("#sk-pass").onclick = () => pwShow(pwState() === "type" ? "open" : "set");
  $("#sk-pass-new").onclick = () => pwShow("set");
  $("#sk-del-acct").onclick = kDelAsk;
  $("#sk-del-go").onclick = () => kDelAccount(false);
  $("#sk-del-refund").onclick = () => kDelAccount(true);
  $("#sk-del-norefund").onclick = () => kDelAccount(false);
  $("#sk-del-keep").onclick = $("#sk-del-x").onclick = () => ovClose("sk-del");
  $("#sk-del").onclick = (e) => { if (e.target.id === "sk-del") ovClose("sk-del"); };
  OV.onClose["sk-del"] = () => { KEYS.del = KEYS.delWatch = null; };
  $("#sk-del-hist").onclick = () => window.cloudHistory?.();
}
window.keysWire = keysWire;
window.keysRelang = () => {
  if (!$("#pw").hidden) { pwRender(); if (!$("#pw-str").classList.contains("err")) pwStr(kStrength($("#pw-1").value)); }
  if (!$("#settings").hidden) keysSetRender();
  if (!$("#sk-del").hidden) kDelRender();
  keysShelf();
};
;
// /static/draw_cloud.js
// SPDX-License-Identifier: AGPL-3.0-only
// 🎨 The drawing layers in the online service (spec: page drawing edits §3 "Hosted service"; routes docs/CONTRACT.md §5):
// window.drawStore for web/draw.js and the agent tools of this tab, set by cloud.js cloudStart. Each page's drawing is up to
// four objects in the project folder, draw/<page>.json, .mul.png, .top.png, .frames.png, each sealed here under the project
// key with its own name bound in (docs/CRYPTO_FORMAT.md §8), written and read straight from storage through short-lived
// links (POST / GET …/draw/links). The service sees the page name, the part names and the sealed sizes, never a pixel, the
// frame list or a key. The JSON is written last and holds `rev` and the SHA-256 of each layer it names: a layer that does
// not match it (a save cut off, two tabs saving at once, an older object served again) is left out, never shown as if it
// belonged. ↶ ↷ The drawing steps of the page's history (a 💾 Save or 🗑 is one step) are listed in that same sealed JSON
// (`hist`, below); the layers each step left are own sealed objects beside it, draw/<page>.h<NNNN>.<layer>.png, read only
// for an undo or a redo: a reload, another tab or device finds them; web/history_cloud.js merges them with the page's text
// steps. Loaded after keys.js; on a local server nothing here runs (draw.js keeps its own store).
"use strict";
const DRC_PARTS = ["mul", "top", "frames"];
// q: "job|page" -> the tail of that page's calls (one at a time: a load never sees this tab's own half-written save);
// revs: "job|page" -> the highest rev this tab read or wrote (a lower one served again is refused, as keyRevCheck does
// for the detail); gen: the number list() gives a page with drawing (a new one per list, so the viewer's cache follows
// other tabs); bitmaps: the pictures handed out for the viewer, closed when the account leaves the page
const DRC = { q: new Map(), revs: new Map(), gen: 0, bitmaps: new Set(), toastAt: 0 };
// the Worker's refusals of the drawing routes, in the drawing's own words (web/draw_i18n.js "cloud.*")
const DRC_CODES = ["bad_page", "draw_too_large", "draw_full", "deleting", "rate_limited_draw"];

const drcBase = (cid) => `/api/projects/${encodeURIComponent(cid)}/draw`;
// the object's name inside the project folder = the name bound into its seal (part: json, mul, top, frames or a
// snapshot's h<NNNN>.<layer>)
const drcName = (page, part) => `draw/${page}.${part === "json" ? "json" : part + ".png"}`;
const drcMod = () => (typeof drMod === "function" ? drMod() : import("/static/draw_worker.mjs"));
function drcLive(epoch) { if (CLOUD.epoch !== epoch) throw staleErr(); }
function drcSerial(cid, page, fn) {
  const k = cid + "|" + page, p = (DRC.q.get(k) || Promise.resolve()).then(fn, fn), tail = p.catch(() => {});
  DRC.q.set(k, tail);
  tail.then(() => { if (DRC.q.get(k) === tail) DRC.q.delete(k); });
  return p;
}
async function drcSha(bytes) {
  return Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", bytes)), (x) => x.toString(16).padStart(2, "0")).join("");
}
/** Any failure in the page's words with its code kept (e.code); "stale" and a departed account (e.stale) pass as they are.
 * An older JSON served again (CryptError stale) becomes code "replayed": "stale" is kept for "saved from elsewhere". */
function drcErr(e) {
  if (e instanceof WTCrypto.CryptError) { const n = new Error(cryptText(e)); n.code = e.code === "stale" ? "replayed" : e.code; return n; }
  if (!e || e.stale || e.code === "stale") return e;
  const c = e.body?.code;
  if (c) { e.code = c; e.message = DRC_CODES.includes(c) ? dt("cloud." + c, e.body) : c === "bad_part" || c === "bad_draw_size" || c === "draw_steps_full" ? dt("cloud.refused", { code: c }) : e.message; }
  return e;
}
const drcStaleErr = (rev) => Object.assign(new Error(dt("cloud.stale")), { code: "stale", rev });
/** the Worker's "no room": the project's drawing bound, or the page's snapshot count */
const drcFull = (e) => ["draw_full", "draw_steps_full"].includes(e?.body?.code || e?.code);

// ---------------------------------------------------------------- reading
/** the project key (opened once per project; a project that is not open asks for its wrapped key) */
async function drcKey(cid) {
  const have = KEYS.cks.get(cid); if (have) return have.ck;
  let w = MG.job?.id === cid ? MG.job.key : null;
  if (!w) w = (await api(`/api/projects/${encodeURIComponent(cid)}`)).key || null;
  return (await keyCk(cid, w)).ck;
}
async function drcOpen(ck, cid, page, part, link, epoch) {
  const r = await storeFetch(link.url);
  if (!r.ok) throw new Error(t("cloud.fileFail", { status: r.status }));
  const sealed = new Uint8Array(await r.arrayBuffer());
  drcLive(epoch);
  return WTCrypto.decryptBytes(ck, sealed, { job: cid, name: drcName(page, part) });
}
/** The stored drawing of a page, opened: {meta (the JSON or null), get (the parts in storage), have (the page's snapshots in
 * storage: Map name -> sealed size), hist (meta's history, checked against have), bytes: {part: PNG bytes}, mismatch:
 * [parts named by the JSON that are gone or do not match its hash]}. Layers only when withParts; snapshots never. A
 * mismatch is read once more after a moment (another tab's save may be halfway). */
async function drcRead(cid, page, epoch, withParts) {
  const ck = await drcKey(cid); drcLive(epoch);
  const key = cid + "|" + page;
  for (let k = 0; ; k++) {
    const L = await api(`${drcBase(cid)}/links?page=${encodeURIComponent(page)}`), get = L.get || {};
    const have = new Map(Object.entries(L.hist && typeof L.hist === "object" ? L.hist : {}));
    drcLive(epoch);
    if (!get.json) return { meta: null, get, have, hist: null, bytes: {}, mismatch: [] };
    const sealed = await storeFetch(get.json.url);
    if (!sealed.ok) throw new Error(t("cloud.fileFail", { status: sealed.status }));
    const raw = new Uint8Array(await sealed.arrayBuffer()); drcLive(epoch);
    const m = await WTCrypto.decryptJSON(ck, raw, { job: cid, name: drcName(page, "json") });
    drcLive(epoch);
    if (!m || typeof m !== "object" || m.v !== 1 || !Number.isSafeInteger(m.rev) || m.rev < 0) throw new WTCrypto.CryptError("bad_format");
    if (m.rev < (DRC.revs.get(key) || 0)) throw new WTCrypto.CryptError("stale");   // an older JSON served again
    DRC.revs.set(key, m.rev);
    const hist = drcPrune(drcHistOk(m.hist), have);
    const meta = { rev: m.rev, w: Number(m.w) || null, h: Number(m.h) || null, frames: Array.isArray(m.frames) ? m.frames : [],
      parts: DRC_PARTS.filter((p) => Array.isArray(m.parts) && m.parts.includes(p)), sha: m.sha && typeof m.sha === "object" ? m.sha : {}, hist };
    if (!withParts) return { meta, get, have, hist, bytes: {}, mismatch: [] };
    const bytes = {}, mismatch = [];
    for (const p of meta.parts) {
      if (!get[p] || typeof meta.sha[p] !== "string") { mismatch.push(p); continue; }
      const b = await drcOpen(ck, cid, page, p, get[p], epoch);
      if (await drcSha(b) !== meta.sha[p]) { mismatch.push(p); continue; }
      bytes[p] = b;
    }
    if (!mismatch.length || k > 0) return { meta, get, have, hist, bytes, mismatch };
    await new Promise((ok) => setTimeout(ok, 800));
    drcLive(epoch);
  }
}
/** PNG bytes -> what the caller asked for: ImageData with the exact stored values (raw), else an ImageBitmap */
async function drcPic(bytes, raw) {
  if (raw) {
    const p = await (await drcMod()).pngDecode(bytes);
    if (p) return new ImageData(p.data, p.width, p.height);
    return new Blob([bytes], { type: "image/png" });   // (a kind the exact reader leaves to the browser: draw.js reads a Blob)
  }
  const bm = await createImageBitmap(new Blob([bytes], { type: "image/png" }), { premultiplyAlpha: "none", colorSpaceConversion: "none" });
  DRC.bitmaps.add(bm);
  if (DRC.bitmaps.size > 48) DRC.bitmaps.delete(DRC.bitmaps.values().next().value);   // (forgotten, not closed: may still show)
  return bm;
}

// ---------------------------------------------------------------- writing
/** a layer as given (PNG Blob, PNG bytes or ImageData) -> PNG bytes of exactly w × h */
async function drcPNG(v, w, h) {
  let b;
  if (v instanceof Blob) b = new Uint8Array(await v.arrayBuffer());
  else if (v instanceof Uint8Array) b = v;
  else if (v && v.data && v.width) b = new Uint8Array(await (await (await drcMod()).pngEncode(v)).arrayBuffer());
  const sig = [137, 80, 78, 71, 13, 10, 26, 10];
  if (!b || b.length < 24 || sig.some((x, i) => b[i] !== x)) throw Object.assign(new Error(dt("cloud.badPicture")), { code: "bad_picture" });
  const dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
  if (dv.getUint32(16) !== w || dv.getUint32(20) !== h) throw Object.assign(new Error(dt("cloud.badPicture")), { code: "bad_size" });
  return b;
}
async function drcPut(u, bytes, epoch) {   // three tries; the link binds the type and the size (no Content-Length set here)
  const blob = new Blob([bytes], { type: "application/octet-stream" });
  for (let k = 0; k < 3; k++) {
    drcLive(epoch);
    try { await putFile(u, blob, () => {}); return; } catch (e) { /* tried again */ }
  }
  throw Object.assign(new Error(dt("cloud.upFail")), { code: "upload_failed" });
}
const DRC_DEL_MAX = 100;   // (the Worker's bound of one request's removals: the four parts + 32 snapshots of each layer)
/** links for the parts in seal (part -> sealed bytes) and the removal of del, then the uploads, the JSON last */
async function drcWrite(cid, page, seal, del, epoch) {
  drcLive(epoch);
  const put = Object.keys(seal).filter((p) => p !== "json").concat("json" in seal ? ["json"] : []);
  const L = await postJSON(`${drcBase(cid)}/links`, { page, put: put.map((p) => ({ part: p, size: seal[p].length })), del: del.slice(0, DRC_DEL_MAX) });
  drcLive(epoch);
  for (const p of put) await drcPut(L.put[p], seal[p], epoch);
}

// ---------------------------------------------------------------- ↶ ↷ the drawing steps of the page's history
// The index is kept inside the sealed JSON as `hist`; the layers each step left are own objects beside it:
//   {v: 2, seq, base: {<part>: ref}, steps: [{id: "d0007", who, what, n?, t, ta, undone, ut?, s: {<part>: ref}}], tvoid: [id]}
// A part is "mul", "top", "frames" (a layer) or "fl" (the frame shapes' list, small: kept in the JSON as it is). A layer's
// ref is null (no layer), {h: <number>, sha: <the PNG's SHA-256>} = the snapshot object draw/<page>.h<NNNN>.<layer>.png
// (sealed here under the project key with that name bound in, so another step's, layer's or page's object does not open
// in its place; the hash refuses an older one served again), or a string: the PNG in base64 inside the JSON, as hist v1
// kept every snapshot (a JSON written so is still read; its in-JSON snapshots go as their steps fold away).
// A step holds the state after it of the parts it changed (its snapshots carry its own number); `base` the state before
// the oldest kept step, of every part a step changed (kept while no step holds that part: it is then the layer in force,
// so a later step needs no copy of it). t = the service's clock (seconds) when the step was made (shown in the list);
// ta = the newest text step's number when it was made (history_cloud.js places it after that text step and before the
// next: the order does not hang on two clocks); ut = the newest text step's number when it was undone (a text step made
// after it drops it from the redo side); tvoid = the text steps a drawing step dropped from the redo side (they stay with
// the GPU job until its next text step cuts them). At most DRC_HIST_STEPS steps: the oldest fold into the base (the base
// is re-pointed at the folded step's objects; nothing is copied). Objects no ref names any more are removed right after
// the JSON that stopped naming them is written; any other leftover at the next save. A step whose object is missing is
// passed over (drcPrune), never a broken page.
const DRC_HIST_STEPS = 30, DRC_HIST_JSON = 900 * 1024;   // (the JSON's own limit on the service is 1 MB)
const drcHN = (n) => "h" + String(n).padStart(4, "0");
const drcSnap = (n, p) => drcHN(n) + "." + p;   // a snapshot's part name for the service (h0007.mul)
const drcSnapNum = (name) => { const m = /^h(\d+)\./.exec(name); return m ? Number(m[1]) : -1; };
function drcB64(bytes) {
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return btoa(s);
}
function drcUnB64(s) {
  const b = atob(String(s || "")), out = new Uint8Array(b.length);
  for (let i = 0; i < b.length; i++) out[i] = b.charCodeAt(i);
  return out;
}
/** a stored ref as this file uses it; undefined = not usable (the step that needs it is passed over) */
function drcRefOk(p, r) {
  if (p === "fl") return Array.isArray(r) ? r : undefined;
  if (r === null || typeof r === "string") return r;
  return r && typeof r === "object" && Number.isSafeInteger(r.h) && r.h >= 0 && typeof r.sha === "string" && /^[0-9a-f]{64}$/.test(r.sha) ? { h: r.h, sha: r.sha } : undefined;
}
function drcRefs(o) {
  const out = {};
  if (o && typeof o === "object") for (const p of [...DRC_PARTS, "fl"]) if (p in o) out[p] = drcRefOk(p, o[p]);
  return out;
}
/** the JSON's `hist` (v 1: snapshots inside; v 2: own objects) -> the v 2 form, or null */
function drcHistOk(h) {
  if (!h || typeof h !== "object" || (h.v !== 1 && h.v !== 2) || !Array.isArray(h.steps)) return null;
  const steps = h.steps.filter((s) => s && typeof s === "object" && typeof s.id === "string" && s.s && typeof s.s === "object")
    .map((s) => ({ ...s, undone: !!s.undone, s: drcRefs(s.s) }));
  return { v: 2, seq: Number.isSafeInteger(h.seq) ? h.seq : steps.length, base: drcRefs(h.base), steps,
    tvoid: Array.isArray(h.tvoid) ? h.tvoid.filter((x) => typeof x === "string").slice(-60) : [] };
}
const drcHistNew = (seq = 0) => ({ v: 2, seq, base: {}, steps: [], tvoid: [] });
const drcClone = (h) => JSON.parse(JSON.stringify(h));
/** the ref of part p in force below steps[k]: the newest applied step before it that holds p, else the base's */
function drcInForce(h, p, k) {
  for (let i = k - 1; i >= 0; i--) if (!h.steps[i].undone && p in h.steps[i].s) return h.steps[i].s[p];
  return p in h.base ? h.base[p] : undefined;
}
/** a ref that can be put back: null, the PNG in the JSON, an object in storage (have: the page's snapshots) */
const drcHas = (r, p, have) => r !== undefined && (r === null || typeof r === "string" || Array.isArray(r) || have.has(drcSnap(r.h, p)));
/** The snapshot names a history needs (Set of h<NNNN>.<layer>). */
function drcNamed(h) {
  const out = new Set();
  if (!h) return out;
  const add = (o) => { for (const p of DRC_PARTS) if (o[p] && typeof o[p] === "object") out.add(drcSnap(o[p].h, p)); };
  add(h.base);
  h.steps.forEach((s) => add(s.s));
  return out;
}
/** A history checked against the snapshots in storage: an applied step whose undo misses an object folds into the base with
 * every step below it, an undone step whose redo misses one goes with every undone step after it (a save cut off, an
 * object removed: those steps are passed over; the page itself is never touched). */
function drcPrune(h, have) {
  if (!h) return h;
  const n = h.steps.filter((s) => !s.undone).length;
  let cut = -1;
  for (let k = 0; k < n; k++) for (const p of Object.keys(h.steps[k].s)) if (!drcHas(drcInForce(h, p, k), p, have)) cut = k;
  for (let k = 0; k <= cut; k++) Object.assign(h.base, h.steps.shift().s);
  const m = n - cut - 1;
  const j = h.steps.findIndex((s, i) => i >= m && Object.keys(s.s).some((p) => !drcHas(s.s[p], p, have)));
  if (j >= 0) h.steps = h.steps.slice(0, j);
  return h;
}
/** the PNG's hash a layer ref stands for (null: none) */
const drcRefSha = async (r) => (r && typeof r === "object" ? r.sha : typeof r === "string" ? drcSha(drcUnB64(r)) : null);
/** the stamp of a new step (web/history_cloud.js): {t (the service's clock), tvoid (the text steps undone now), tids (the
 * text steps there are), tseq (the newest text step's number)} */
async function drcStamp(cid, page) {
  let s = null;
  // (no stamp, no save: a step placed without it would sort before every text step; "draw_wait" = a history task or a
  // run of the project is on its way, said as such)
  if (typeof window.histCloudStamp === "function") {
    try { s = await window.histCloudStamp(cid, page); }
    catch (e) { if (e.stale || e.code === "draw_wait") throw e; throw Object.assign(new Error(t("hist.stampFail")), { code: "stamp_failed" }); }
  }
  return { t: Number(s?.t) || Date.now() / 1000, tvoid: Array.isArray(s?.tvoid) ? s.tvoid : [], tids: Array.isArray(s?.tids) ? s.tids : null,
    tseq: Number(s?.tseq) || 0 };
}
/** The JSON's next `hist` after a save and the snapshots to upload with it: {hist, snaps: {<h part>: sealed bytes}}; one
 * step for what this save changed (none when nothing did). cur = the fresh read, layers = the save's layers (bytes given /
 * null / undefined), given = their PNG bytes, sha = their hashes, frames = the list stored now. */
async function drcHistNext(ck, cid, page, cur, layers, given, sha, frames, info, stamp, epoch) {
  const old = cur.hist, snaps = {};
  const h = old ? drcClone(old) : drcHistNew();
  const had = (p) => !!(cur.meta?.parts.includes(p) && cur.get[p]);
  const changed = {};
  for (const p of DRC_PARTS) {
    const v = layers[p];
    if (v === undefined) continue;
    if (v === null) { if (had(p)) changed[p] = null; continue; }
    if (!had(p) || cur.meta.sha[p] !== sha[p]) changed[p] = true;
  }
  if (JSON.stringify(frames) !== JSON.stringify(cur.meta?.frames || [])) changed.fl = frames;
  if (!Object.keys(changed).length) return { hist: old ? h : null, snaps };   // nothing changed: no step
  h.steps = h.steps.filter((s) => !s.undone);   // the undone drawing steps go (a new step takes their place)
  const seal = async (n, p, bytes) => { snaps[drcSnap(n, p)] = await WTCrypto.encryptBytes(ck, bytes, { job: cid, name: drcName(page, drcSnap(n, p)) }); drcLive(epoch); };
  for (const p of Object.keys(changed)) {   // the state before this save, for a part no kept step holds
    if (h.steps.some((s) => p in s.s)) continue;
    if (p === "fl") { h.base.fl = cur.meta?.frames || []; continue; }
    if (!had(p)) { h.base[p] = null; continue; }
    // the base already is the layer in force (no step changed it since): no copy
    if (drcHas(h.base[p], p, cur.have) && h.base[p] !== null && await drcRefSha(h.base[p]) === cur.meta.sha[p]) continue;
    const bytes = await drcOpen(ck, cid, page, p, cur.get[p], epoch);   // (once per layer: a layer drawn before its history)
    if (typeof cur.meta.sha[p] !== "string" || await drcSha(bytes) !== cur.meta.sha[p]) return { hist: drcHistNew(h.seq), snaps: {} };   // not known: no undo below this save
    h.seq += 1;
    h.base[p] = { h: h.seq, sha: cur.meta.sha[p] };
    await seal(h.seq, p, bytes);
  }
  const tids = stamp.tids ? new Set(stamp.tids) : null;
  h.tvoid = [...new Set([...h.tvoid, ...stamp.tvoid])].filter((id) => !tids || tids.has(id)).slice(-60);
  h.seq += 1;
  const s = {};
  for (const p of Object.keys(changed)) {
    if (p === "fl" || changed[p] === null) { s[p] = changed[p]; continue; }
    s[p] = { h: h.seq, sha: sha[p] };   // the step's own snapshot: the layer saved now, sealed under its own name
    await seal(h.seq, p, given[p]);
  }
  const n = Number.isInteger(info.n) && info.n >= 0 ? { n: info.n } : {};
  h.steps.push({ id: "d" + String(h.seq).padStart(4, "0"), who: info.who === "agent" ? "agent" : "user",
    what: info.what === "draw_clear" ? "draw_clear" : "draw", ...n, t: stamp.t, ta: stamp.tseq, undone: false, s });
  const size = () => JSON.stringify(h).length + JSON.stringify(frames).length;
  while (h.steps.length > DRC_HIST_STEPS || (h.steps.length && size() > DRC_HIST_JSON)) Object.assign(h.base, h.steps.shift().s);
  return { hist: h, snaps };
}
/** Writes one rev of the page: meta = the JSON's plaintext, seal = part -> sealed bytes (layers, snapshots), del = layers
 * to remove. Order: the uploads, the JSON last, then the removal of what the stored JSON named and this one does not (a
 * save cut off anywhere leaves a JSON whose names exist, or a step drcPrune passes over). Leftovers no JSON names go in
 * the first request: those of an earlier rev (number up to the stored seq), every one when all (after a refusal for room;
 * also goneFirst: what the stored JSON names and this one does not, when the room is needed for the JSON itself). */
async function drcCommit(cid, page, ck, epoch, cur, meta, seal, del, o = {}) {
  const named = drcNamed(cur.hist), next = drcNamed(meta.hist), seq = cur.hist ? cur.hist.seq : 0;
  const left = [...cur.have.keys()].filter((n) => !named.has(n) && !next.has(n) && !(n in seal) && (o.all || !cur.hist || drcSnapNum(n) <= seq));
  const gone = [...named].filter((n) => !next.has(n) && cur.have.has(n));
  const sealed = { ...seal, json: await WTCrypto.encryptJSON(ck, meta, { job: cid, name: drcName(page, "json") }) };
  drcLive(epoch);
  await drcWrite(cid, page, sealed, [...del, ...left, ...(o.goneFirst ? gone : [])], epoch);
  DRC.revs.set(cid + "|" + page, meta.rev);
  if (!o.goneFirst && gone.length) {
    try { await postJSON(`${drcBase(cid)}/links`, { page, del: gone.slice(0, DRC_DEL_MAX) }); }
    catch (e) { if (e.stale) throw e; /* left for a later save */ }
  }
}
/** Room for a save the service refused for room: the oldest k steps fold into the base (undone ones go), written as the
 * next rev with the layers as stored; the objects nothing names any more are removed. -> the rev written */
async function drcFold(cid, page, ck, epoch, cur, k) {
  const h = drcClone(cur.hist), m = cur.meta;
  h.steps = h.steps.filter((s) => !s.undone);
  for (let i = 0; i < k && h.steps.length; i++) Object.assign(h.base, h.steps.shift().s);
  if (!h.steps.length) h.base = {};
  const parts = [], sha = {};
  for (const p of DRC_PARTS) if (m.parts.includes(p) && cur.get[p] && typeof m.sha[p] === "string") { parts.push(p); sha[p] = m.sha[p]; }
  const meta = { v: 1, rev: m.rev + 1, w: m.w, h: m.h, frames: m.frames, parts, sha, hist: h };
  try { await drcCommit(cid, page, ck, epoch, cur, meta, {}, [], { all: true }); }
  catch (e) { if (!drcFull(e)) throw e; await drcCommit(cid, page, ck, epoch, cur, meta, {}, [], { all: true, goneFirst: true }); }
  return m.rev + 1;
}
/** A 💾 Save (b: the store's save arguments) or a 🗑 (clear): one step of the page's history when something changed. A
 * save the service refuses for room (draw_full, draw_steps_full) folds the oldest steps away (1, 2, 4 … at a time) and
 * tries again; with no step left, once more without a step of its own; only then the refusal reaches the caller. */
async function drcSaveSteps(cid, page, b, clear) {
  const epoch = CLOUD.epoch;
  const ck = await drcKey(cid);
  const layers = clear ? { mul: null, top: null, frames: null } : b.layers || {};
  const sha0 = {}, seal0 = {}, given = {};
  let w = null, h = null;
  if (!clear) {
    const pre = Number(b?.w) && Number(b?.h) ? null : await drcRead(cid, page, epoch, false);   // (no size given: the stored one)
    w = Number(b?.w) || pre?.meta?.w; h = Number(b?.h) || pre?.meta?.h;
    if (!Number.isInteger(w) || !Number.isInteger(h) || w < 1 || h < 1) throw Object.assign(new Error(dt("cloud.badPicture")), { code: "bad_size" });
    // the given layers are checked, hashed and sealed first (the slow part), outside the window between the fresh read
    // of the stored rev and the JSON's upload
    for (const p of DRC_PARTS) {
      const v = layers[p];
      if (v === undefined || v === null) continue;
      const bytes = given[p] = await drcPNG(v, w, h);
      sha0[p] = await drcSha(bytes);
      seal0[p] = await WTCrypto.encryptBytes(ck, bytes, { job: cid, name: drcName(page, p) });
      drcLive(epoch);
    }
  }
  const stamp = await drcStamp(cid, page);
  let expect = clear ? null : Number(b.base_rev), mode = 0;   // mode 1: after a refusal for room; 2: no step of its own
  for (let round = 0; ; round++) {
    const cur = await drcRead(cid, page, epoch, false);   // the fresh read right before writing
    const rev = cur.meta ? cur.meta.rev : 0;
    if (expect !== null && rev !== expect) throw drcStaleErr(rev);
    if (clear) { w = cur.meta?.w || null; h = cur.meta?.h || null; }
    const sha = { ...sha0 }, parts = [], seal = {}, del = [];
    for (const p of DRC_PARTS) {
      const v = layers[p];
      if (v === undefined) {   // unchanged: kept as stored, with its hash
        if (cur.meta?.parts.includes(p) && cur.get[p] && typeof cur.meta.sha[p] === "string") { parts.push(p); sha[p] = cur.meta.sha[p]; }
      } else if (v === null) { if (cur.get[p]) del.push(p); }
      else { parts.push(p); seal[p] = seal0[p]; }
    }
    if (clear && !cur.meta && !del.length) return { rev: 0 };
    const frames = clear ? [] : b.frames !== undefined ? b.frames : cur.meta?.frames || [];
    const empty = !parts.length && !frames.length;
    const info = { who: b?.who, what: clear ? "draw_clear" : b.what || (empty ? "draw_clear" : "draw"), n: clear ? undefined : b.n };
    const nx = mode === 2 ? { hist: drcHistNew(cur.hist ? cur.hist.seq : 0), snaps: {} }
      : await drcHistNext(ck, cid, page, cur, layers, given, sha, frames, info, stamp, epoch);
    drcLive(epoch);
    const meta = { v: 1, rev: rev + 1, w, h, frames, parts, sha, ...(nx.hist ? { hist: nx.hist } : {}) };
    try {
      await drcCommit(cid, page, ck, epoch, cur, meta, { ...seal, ...nx.snaps }, del, { all: mode > 0 });
      return { rev: rev + 1 };
    } catch (e) {
      if (!drcFull(e) || round > 12) throw e;
      if (cur.hist && cur.hist.steps.length) {
        // (a fold whose own JSON finds no room: every step goes, their objects removed in the same request)
        try { expect = await drcFold(cid, page, ck, epoch, cur, 2 ** Math.min(round, 5)); }
        catch (e2) { if (!drcFull(e2)) throw e2; expect = await drcFold(cid, page, ck, epoch, cur, Infinity); }
        mode = 1; continue;
      }
      if (mode < 2) { mode = 2; expect = rev; continue; }
      throw e;
    }
  }
}

// ---------------------------------------------------------------- the store (the interface of web/draw.js)
const drawCloudStore = {
  hosted: true,
  /** projectId -> Map(page -> n > 0) of the pages that carry a drawing (a storage listing: nothing is opened, so n is not
   * the page's rev; load() gives that; a page with only its JSON and undo snapshots carries none) */
  async list(cid) {
    try {
      const r = await api(drcBase(cid)), n = ++DRC.gen;
      return new Map(Object.entries(r.pages || {}).filter(([, parts]) => Array.isArray(parts) && parts.some((p) => DRC_PARTS.includes(p))).map(([p]) => [p, n]));
    } catch (e) { throw drcErr(e); }
  },
  /** -> {rev, w, h, frames, layers: {mul, top, frames: ImageBitmap | null}, undo: false, mismatch?: [part]}; with {raw: true}
   * the layers come as ImageData with their exact stored values. rev 0 = no drawing. No snapshot is read. */
  load(cid, page, o = {}) {
    return drcSerial(cid, page, async () => {
      const epoch = CLOUD.epoch;
      try {
        const st = await drcRead(cid, page, epoch, true);
        const layers = { mul: null, top: null, frames: null };
        for (const p of DRC_PARTS) if (st.bytes[p]) { layers[p] = await drcPic(st.bytes[p], !!o.raw); drcLive(epoch); }
        if (st.mismatch.length && Date.now() - DRC.toastAt > 15000) { DRC.toastAt = Date.now(); toast(tLater(dt, "cloud.mismatch"), true, 9000); }
        const m = st.meta;
        return { rev: m ? m.rev : 0, w: m?.w || null, h: m?.h || null, frames: typeof drFramesOk === "function" ? drFramesOk(m?.frames || []) : m?.frames || [],
          layers, undo: false, ...(st.mismatch.length ? { mismatch: st.mismatch } : {}) };
      } catch (e) { throw drcErr(e); }
    });
  },
  /** {base_rev, w, h, frames, layers: {mul, top, frames: PNG Blob | null (remove) | undefined (unchanged)}, who?, what?, n?}
   * -> {rev}; an error with code "stale" (and .rev = the stored one) when the stored rev is no longer base_rev. A save that
   * changes something is one step of the page's history: who "user" (default) or "agent", what "draw" or "draw_clear",
   * n = strokes when known. */
  save(cid, page, b) {
    return drcSerial(cid, page, async () => {
      try { return await drcSaveSteps(cid, page, b, false); } catch (e) { throw drcErr(e); }
    });
  },
  /** every layer goes; the JSON stays with no parts and the next rev (so a tab holding the old rev still gets "stale"); a
   * step "draw_clear" of the page's history when something was there (o.who: "user" default, "agent") */
  clear(cid, page, o = {}) {
    return drcSerial(cid, page, async () => {
      try { return await drcSaveSteps(cid, page, { who: o.who }, true); } catch (e) { throw drcErr(e); }
    });
  },
  /** the stored undo of draw.js's local store: in the online service the page's history (history_cloud.js) does it */
  async undo() { return null; },
  /** ↶ ↷ the drawing steps of the page's history (no snapshot, no layer read): {rev, steps: [{id, who, what, n?, t, ta?,
   * undone, ut?, parts}], tvoid} */
  history(cid, page) {
    return drcSerial(cid, page, async () => {
      try {
        const cur = await drcRead(cid, page, CLOUD.epoch, false), h = cur.hist;
        const steps = (h?.steps || []).map((s) => ({ id: s.id, who: s.who === "agent" ? "agent" : "user", what: s.what === "draw_clear" ? "draw_clear" : "draw",
          ...(Number.isInteger(s.n) ? { n: s.n } : {}), t: Number(s.t) || 0, ...(Number.isFinite(s.ta) ? { ta: s.ta } : {}), undone: !!s.undone,
          ...(Number.isFinite(s.ut) ? { ut: s.ut } : {}),
          parts: Object.keys(s.s) }));
        return { rev: cur.meta ? cur.meta.rev : 0, steps, tvoid: h?.tvoid || [] };
      } catch (e) { throw drcErr(e); }
    });
  },
  /** the text steps named (web/history_cloud.js) no longer dropped from the redo side: the JSON written again without them
   * in `tvoid` (the next rev; layers and steps as stored). -> {rev} */
  histUnvoid(cid, page, ids) {
    return drcSerial(cid, page, async () => {
      const epoch = CLOUD.epoch;
      try {
        const ck = await drcKey(cid);
        const cur = await drcRead(cid, page, epoch, false), m = cur.meta;
        if (!cur.hist || !cur.hist.tvoid.some((x) => ids.includes(x))) return { rev: m ? m.rev : 0 };
        const h = drcClone(cur.hist), parts = [], sha = {};
        h.tvoid = h.tvoid.filter((x) => !ids.includes(x));
        for (const p of DRC_PARTS) if (m.parts.includes(p) && cur.get[p] && typeof m.sha[p] === "string") { parts.push(p); sha[p] = m.sha[p]; }
        await drcCommit(cid, page, ck, epoch, cur, { v: 1, rev: m.rev + 1, w: m.w, h: m.h, frames: m.frames, parts, sha, hist: h }, {}, []);
        return { rev: m.rev + 1 };
      } catch (e) { throw drcErr(e); }
    });
  },
  /** ↶ (dir "undo": the newest applied drawing step) or ↷ ("redo": the oldest undone one) of the page's history: the parts
   * that step changed are put back from their snapshots (read now, opened under their own names, checked against their
   * hashes) and stored under the next rev. o.id = the step the caller means (another one there: no_undo / no_redo, nothing
   * written); o.tseq = the newest text step's number (kept with an undone step). A snapshot that is gone, does not open or
   * does not match: that step is passed over (the history written without it) and the answer is no_undo / no_redo.
   * -> {rev, id} */
  histMove(cid, page, dir, o = {}) {
    return drcSerial(cid, page, async () => {
      const epoch = CLOUD.epoch;
      const none = () => Object.assign(new Error(t("code.no_" + dir)), { code: "no_" + dir });
      try {
        const ck = await drcKey(cid);
        const cur = await drcRead(cid, page, epoch, false), h = cur.hist ? drcClone(cur.hist) : null;
        if (!h) throw none();
        const n = h.steps.filter((s) => !s.undone).length, k = dir === "undo" ? n - 1 : n, s = h.steps[k];
        if (!s || (o.id && s.id !== o.id)) throw none();
        const ref = {};
        for (const p of Object.keys(s.s)) {
          ref[p] = dir === "undo" ? drcInForce(h, p, k) : s.s[p];
          if (!drcHas(ref[p], p, cur.have)) throw none();   // (drcPrune leaves none such: a guard)
        }
        // the snapshots this step needs, read now (the only reads of snapshot objects)
        const want = DRC_PARTS.filter((p) => ref[p] && typeof ref[p] === "object").map((p) => drcSnap(ref[p].h, p));
        let get = {};
        if (want.length) { get = (await api(`${drcBase(cid)}/links?page=${encodeURIComponent(page)}&parts=${want.join(",")}`)).get || {}; drcLive(epoch); }
        const bytes = {};
        for (const p of DRC_PARTS) {
          if (!(p in ref) || ref[p] === null) continue;
          let b = null;
          if (typeof ref[p] === "string") b = drcUnB64(ref[p]);
          else {
            const name = drcSnap(ref[p].h, p);
            try { b = get[name] ? await drcOpen(ck, cid, page, name, get[name], epoch) : null; } catch (e) { if (e.stale) throw e; b = null; }
            if (b && await drcSha(b) !== ref[p].sha) b = null;
          }
          if (!b) {   // passed over: an undo folds this step and those below it into the base, a redo drops it and those after
            if (dir === "undo") { for (let i = 0; i <= k; i++) Object.assign(h.base, h.steps.shift().s); } else h.steps = h.steps.slice(0, k);
            const m = cur.meta, parts = [], sha = {};
            for (const q of DRC_PARTS) if (m.parts.includes(q) && cur.get[q] && typeof m.sha[q] === "string") { parts.push(q); sha[q] = m.sha[q]; }
            await drcCommit(cid, page, ck, epoch, cur, { v: 1, rev: m.rev + 1, w: m.w, h: m.h, frames: m.frames, parts, sha, hist: h }, {}, []);
            throw Object.assign(none(), { passed: s.id });
          }
          bytes[p] = b;
        }
        const rev = cur.meta.rev, sha = {}, seal = {}, parts = [], del = [];
        for (const p of DRC_PARTS) {
          if (!(p in ref)) {   // not part of this step: kept as stored
            if (cur.meta.parts.includes(p) && cur.get[p] && typeof cur.meta.sha[p] === "string") { parts.push(p); sha[p] = cur.meta.sha[p]; }
          } else if (ref[p] === null) { if (cur.get[p]) del.push(p); }
          else {
            sha[p] = await drcSha(bytes[p]);
            seal[p] = await WTCrypto.encryptBytes(ck, bytes[p], { job: cid, name: drcName(page, p) });
            parts.push(p);
          }
        }
        drcLive(epoch);
        s.undone = dir === "undo";
        if (s.undone) s.ut = Number(o.tseq) || 0; else delete s.ut;
        const frames = "fl" in ref ? ref.fl : cur.meta.frames;
        await drcCommit(cid, page, ck, epoch, cur, { v: 1, rev: rev + 1, w: cur.meta.w, h: cur.meta.h, frames, parts, sha, hist: h }, seal, del);
        return { rev: rev + 1, id: s.id };
      } catch (e) { throw e.code === "no_undo" || e.code === "no_redo" ? e : drcErr(e); }
    });
  },
};
window.drawCloudStore = drawCloudStore;

/** The .cbz (cloud.js cloudZip): a lettered page's bytes -> the page with its saved drawing (draw.js drawFlatten). The
 * page as it is when it has none, or when its drawing was made for another size of the page. */
window.drawCloudFlatten = async (cid, page, outBytes) => {
  const st = await drawCloudStore.load(cid, page, { raw: true });
  if (!st.rev || !DRC_PARTS.some((k) => st.layers[k])) return outBytes;
  let pg = await (await drcMod()).pngDecode(outBytes);
  if (!pg) pg = await createImageBitmap(new Blob([outBytes], { type: "image/png" }));
  if (st.w && st.h && (st.w !== pg.width || st.h !== pg.height)) return outBytes;
  return new Uint8Array(await (await window.drawFlatten(pg, st.layers)).arrayBuffer());
};
/** The account left the page (cloud.js cloudWipe): nothing of its drawing stays in this file. */
window.drawCloudWipe = () => {
  DRC.q.clear(); DRC.revs.clear(); DRC.gen = 0; DRC.toastAt = 0;
  DRC.bitmaps.forEach((bm) => { try { bm.close(); } catch (e) { /* closed */ } });
  DRC.bitmaps.clear();
};
