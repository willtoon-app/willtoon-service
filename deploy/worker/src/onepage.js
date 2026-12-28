// SPDX-License-Identifier: AGPL-3.0-only
// The free one-page translator (web/tools/translate.js): a visitor without an account gets one page's bubbles translated.
//   GET    /api/onepage          {on, left, now, kid}: is it on, is a page left today, the server's clock, which pipeline
//                                key is in use (asked when a picture is chosen, before any work)
//   GET    /api/onepage/check    the check frame (Turnstile, as the contact box's)
//   POST   /api/onepage          the cut-out bubbles, sealed in the browser -> 202 {id}; the page's origin only
//   GET    /api/onepage/<id>     {state: "working"} | {state: "failed"} | {state: "done", words: <sealed, base64>}
//   DELETE /api/onepage/<id>     the browser has the words: they go at once
// The page itself never comes here: only the cut-outs, sealed with a key made for this one page (docs/CRYPTO_FORMAT.md),
// and that key sealed to the pipeline (the envelope). This Worker can open neither. It keeps them in R2 under
// in/one/<id>/ until the small processor task (deploy/onepage.py) has made the answer; then the cut-outs go.
// A request's checks, in order: switched on, its form and size, the bot check (siteverify on this server, this widget's
// action, this Worker's host), then in one step of the database (schema.sql onepage_take, one after the other however many
// come at once) the visitor's pages of the last 24 hours and the day's pages of all together; only then is anything
// stored or started. A page that fails is given back to the visitor.
// A line that breaks: the page sends the same number again, or asks for its answer until it has it (the answer waits at
// least LEFT_MS). A number is begun and counted once. Only the task's own answer, or none in time, says that a page failed;
// a browser that breaks off, or says "delete" without ever having asked, leaves a finished page counted.
// Failed pages: a visitor gets back at most twice their own number (then onepage_failing), the day at most half of its number
// (so 50 a day are never more than 75 begun). A start our own side could not make does not count for the visitor at all.
// The day's money: schema.sql onepage_take stops at 0.19 dollars a day, pages at work counted as the dearest possible. So only
// about 15 are at work at a time. Pages their visitors left are closed as soon as somebody needs the place (freeSlots).
// The visitor is a keyed hash of the network (IPv4, or IPv6 /64) under FREE_GUARD_KEY with a word of its own in front
// ("onepage:"); the free allowance's table and hashes are not used and can not be matched with it. It goes after 24 hours.
// Logs: fixed words and codes only (no address, no word; a task the processor refused: with the page's random number, modal.js).
// Settings: ONEPAGE_PER_DAY (pages a day for all; 0 or missing = off, the switch) and ONEPAGE_PER_VISITOR (3); the contact
// box's TURNSTILE_SITEKEY + TURNSTILE_SECRET, FREE_GUARD_KEY, the MODAL_ settings and R2. Any missing: off.
import { err, json, logLine, readBytes } from "./http.js";
import { SITEKEY_RE, TS_LANG, attr, pageOrigin, ownOrigin } from "./contact.js";
import { ipNetwork } from "./netkey.js";
import { keyedHash } from "./freeguard.js";
import { sendTask } from "./modal.js";

export const ACTION = "onepage";              // the widget's action and the task's: siteverify must answer the same
export const PREFIX = "in/one/";              // (in/: the bucket's own rule deletes after a day what a fault leaves)
export const BODY_MAX = 3 * 1024 * 1024;      // sealed; the page keeps its cut-outs under 2 MB
export const GIVE_UP_MS = 150 * 1000;         // no answer this long after the start: failed (the task stops after 120 s)
export const OPEN_MS = 5 * 60 * 1000;         // no answer this long after the start, and nobody asks: its place is free (freeSlots)
export const LEFT_MS = 15 * 60 * 1000;        // the hourly clean-up takes files older than this
const SITEVERIFY = "https://challenges.cloudflare.com/turnstile/v0/siteverify";
const TURNSTILE_JS = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit&onload=wtCheckReady";
const TOKEN_RE = /^[\x21-\x7e]{1,2048}$/;
export const ID_RE = /^[0-9a-f]{32}$/;
const val = (env, k) => (typeof env[k] === "string" && env[k].trim() && !/^YOUR-/i.test(env[k].trim()) ? env[k].trim() : "");
const whole = (v, d) => (/^\d{1,6}$/.test(String(v ?? "").trim()) ? +v : d);

/** The settings, or null while the tool is off (ONEPAGE_PER_DAY 0 or missing, or any other setting missing). */
export function onepageConfig(env = {}) {
  const c = { sitekey: val(env, "TURNSTILE_SITEKEY"), secret: val(env, "TURNSTILE_SECRET"), guard: val(env, "FREE_GUARD_KEY"),
    modal: val(env, "MODAL_START_URL"), perDay: whole(env.ONEPAGE_PER_DAY, 0), perVisitor: whole(env.ONEPAGE_PER_VISITOR, 3) };
  return Object.values(c).every(Boolean) && SITEKEY_RE.test(c.sitekey) && c.guard.length >= 32 ? c : null;
}
const kidOf = (cx) => cx.info?.features?.crypto?.pipeline?.kid ?? cx.info?.pipeline?.kid ?? null;   // (without a pipeline key in the build: off, too)
const need = (cx) => {
  const c = onepageConfig(cx.env);
  if (!c || !kidOf(cx)) throw err(503, "onepage_off", "the free page translator is taking a break");
  return c;
};

/** GET /api/onepage */
export async function state(cx) {
  const kid = kidOf(cx);
  const c = onepageConfig(cx.env), on = !!c && !!kid;
  let left = on;
  if (on) {   // (no answer from the database: the page goes on, and the start finds out)
    try { left = await cx.ledger.onepageLeft(c.perDay); } catch (e) { logLine("onepage left unknown", (e && e.code) || "error"); }
  }
  return json({ on, left, now: Math.floor(cx.nowS()), kid }, 200, { "Cache-Control": "no-store" });
}

/** id: the page's number. Cloudflare's key for a repeat is made from it: the same page sent again after a broken line may show
 *  the same answer once more, another page may not. A UUID has no room for the whole number, so its hash is taken: cut to fit,
 *  many numbers would share one key, and one solved check would be good for all of them. */
async function botCheck(cx, cfg, token, ip, host, id) {
  const x = [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(ACTION + ":" + id)))].map((b) => b.toString(16).padStart(2, "0")).join("");
  const again = `${x.slice(0, 8)}-${x.slice(8, 12)}-4${x.slice(13, 16)}-8${x.slice(17, 20)}-${x.slice(20, 32)}`;
  const form = new URLSearchParams({ secret: cfg.secret, response: token, idempotency_key: again });
  if (ip) form.set("remoteip", ip);
  let r = null, d = null;
  try {
    r = await cx.fetch(SITEVERIFY, { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: form.toString() });
    d = r.ok ? await r.json() : null;
  } catch (e) {
    d = null;
  }
  if (!d || typeof d !== "object") {
    logLine("onepage check unreachable", r ? r.status : 0);
    throw err(503, "onepage_check_unavailable", "the check could not be reached; please try again in a moment");
  }
  if (d.success === true && d.action === ACTION && d.hostname === host) return;
  await cx.ledger.onepageNoCheck().catch(() => {});   // (only a number for the daily report)
  throw err(403, "onepage_check_failed", "the check did not pass; please try again");
}

/** The envelope as the page sent it (a header: the body is the sealed cut-outs alone). Its labels must name this page. */
function envelopeOf(request, id) {
  const s = request.headers.get("X-Envelope") || "";
  let e = null;
  if (/^[A-Za-z0-9_-]{100,2048}$/.test(s)) {
    try { e = JSON.parse(atob(s.replace(/-/g, "+").replace(/_/g, "/"))); } catch (x) { e = null; }
  }
  if (!e || typeof e !== "object" || e.user !== ACTION || e.action !== ACTION || e.job !== id) throw err(400, "onepage_bad", "this page could not be read; please load it again");
  return e;
}

/** POST /api/onepage (the caller checked the page's origin and the limit per address) -> 202 {id} */
export async function start(cx, request, ip, url) {
  const cfg = need(cx), h = (k) => request.headers.get(k) || "";
  const id = h("X-Page"), token = h("X-Check"), tooBig = () => err(413, "onepage_too_big", "this page has too much in it for the free tool");
  if (!ID_RE.test(id)) throw err(400, "onepage_bad", "this page could not be read; please load it again");
  if (Number(h("Content-Length")) > BODY_MAX) throw tooBig();
  if (!TOKEN_RE.test(token)) throw err(400, "onepage_no_check", "the check did not finish; please try again");
  const envelope = envelopeOf(request, id), net = ipNetwork(ip);
  if (!net) throw err(400, "onepage_bad", "this page could not be read; please load it again");
  const body = await readBytes(request, BODY_MAX).catch((e) => { throw e && e.status === 413 ? tooBig() : e; });   // (one that is longer than it says: read no further)
  if (body.byteLength < 100 || new TextDecoder().decode(body.slice(0, 4)) !== "WTN1") throw err(400, "onepage_bad", "this page could not be read; please load it again");
  await botCheck(cx, cfg, token, ip, url.hostname, id);
  const who = await keyedHash(cfg.guard, ACTION, net), take = () => cx.ledger.onepageTake(id, who, cfg.perVisitor, cfg.perDay);
  let took = await take();
  if (took.why === "busy") {   // (nothing was counted yet; the second no is the last word)
    await freeSlots(cx).catch((e) => logLine("onepage places not looked at", (e && e.code) || "error"));
    took = await take();
  }
  if (!took.ok) {
    if (took.why === "visitor") throw err(429, "onepage_visitor", "you have used today's free pages; new ones come tomorrow");
    if (took.why === "failing") throw err(429, "onepage_failing", "this is not working for you today; please try again tomorrow");
    if (took.why === "day") throw err(429, "onepage_day", "today's free pages are all taken; new ones come tomorrow");
    if (took.why === "busy") throw err(503, "onepage_busy", "this did not work just now; please try again in a moment");
    throw err(409, "onepage_again", "this page was sent already; please load it again");
  }
  try {
    await cx.store.put(PREFIX + id + "/cuts", body, "application/octet-stream");
    await sendTask(cx.env, cx.fetch, { action: ACTION, user: ACTION, job: id, envelope });
  } catch (e) {
    if (!(e && e.unsure)) {   // clearly nothing was begun. Unsure: the task may run; the page asks for it
      // our side's fault: for the visitor as if never asked for. A task refused for what is in it (a made-up envelope) is a failed page
      await cx.ledger.onepageEnd(id, false, 0, !(e && e.badTask)).catch(() => logLine("onepage give-back failed"));
      await cx.store.deletePrefix(PREFIX + id + "/").catch(() => {});
      logLine("onepage not started", (e && e.code) || "error");
      throw err(503, "onepage_busy", "this did not work just now; please try again in a moment");
    }
  }
  return json({ id }, 202, { "Cache-Control": "no-store" });
}

/** The task's answer {ok, micro, words}, checked; null while there is none. A file that is no answer counts as a failure.
 *  micro null: what the page cost is not known, it is booked as the dearest one (schema.sql onepage_end). */
async function answerOf(store, id) {
  const o = await store.object(PREFIX + id + "/out");
  if (!o) return null;
  let a = null;
  try { a = JSON.parse(await o.text()); } catch (e) { a = null; }
  const micro = Number.isSafeInteger(a?.micro) && a.micro >= 0 ? a.micro : null;
  return a?.ok === true && typeof a.words === "string" && /^[A-Za-z0-9_-]+$/.test(a.words) ? { ok: true, micro, words: a.words } : { ok: false, micro };
}

/** Every place is taken: the pages that are over are closed now, so that nobody waits for the hourly clean-up because others
 *  left. Over is a page whose answer is there (closed with what it cost; its words stay for a browser that still asks), and one
 *  without an answer OPEN_MS after its start (failed, the dearest cost, as answer() does it for a browser that asks). A page is
 *  closed once, whoever comes first (schema.sql onepage_end). */
async function freeSlots(cx) {
  await Promise.all((await cx.ledger.onepageOpen()).map(async ({ id, at }) => {
    const a = await answerOf(cx.store, id);
    if (!a && cx.now() - at < OPEN_MS) return;   // at work
    const closed = await cx.ledger.onepageEnd(id, !!a && a.ok, a ? a.micro : null);
    if (!a && closed) await cx.store.deletePrefix(PREFIX + id + "/");   // (a task that has not begun finds no cut-outs, and asks nobody)
  }));
}

/** GET /api/onepage/<id>: asked every two seconds. The first look at the answer closes the page's row with what it cost. */
export async function answer(cx, id) {
  const NO = { "Cache-Control": "no-store" };
  let a = await answerOf(cx.store, id);
  const cuts = a ? null : await cx.store.headObject(PREFIX + id + "/cuts");
  if (!a && !cuts) a = await answerOf(cx.store, id);   // (the task writes its answer, then takes the cut-outs away: maybe between the two looks)
  if (a) {
    const closed = await cx.ledger.onepageEnd(id, a.ok, a.micro);
    // closed before: as made (asked again), or as failed, and this answer came too late. That page was given back: it has no words
    const ok = a.ok && (closed || await cx.ledger.onepageMade(id));
    return json(ok ? { state: "done", words: a.words } : { state: "failed" }, 200, NO);
  }
  if (cuts && cx.now() - cuts.uploaded.getTime() < GIVE_UP_MS) return json({ state: "working" }, 200, NO);
  if (cuts) {
    await cx.ledger.onepageEnd(id, false, null);
    await cx.store.deletePrefix(PREFIX + id + "/");
    logLine("onepage gave up");
  }
  return json({ state: "failed" }, 200, NO);
}

/** DELETE /api/onepage/<id>: the browser has the words. Only an answered page: a page at work keeps its files. Its row is
 *  closed first (as answer() does), so that a finished page nobody asked for is not taken for a failed one an hour later. */
export async function got(cx, id) {
  const a = await answerOf(cx.store, id);
  if (a) {
    await cx.ledger.onepageEnd(id, a.ok, a.micro);
    await cx.store.deletePrefix(PREFIX + id + "/");
  }
  return json({ ok: true }, 200, { "Cache-Control": "no-store" });
}

/** The hourly clean-up (index.js hourlyJob): files nobody fetched (their pages closed first), then the rows (schema.sql
 *  onepage_clean). -> {files, stuck, runs}, or null on a database without the tool (an alarm line only where it is on). */
export async function clean(env, { store, ledger, now }) {
  let files = 0;
  try {
    const old = (await store.list(PREFIX)).filter((o) => now() - o.uploaded.getTime() > LEFT_MS);
    for (const id of new Set(old.map((o) => o.key.slice(PREFIX.length).split("/")[0]).filter((x) => ID_RE.test(x)))) {
      if (files >= 60) break;   // (the rest next hour; the day's limit is 50)
      const a = await answerOf(store, id);
      await ledger.onepageEnd(id, !!a && a.ok, a ? a.micro : null);
      files += await store.deletePrefix(PREFIX + id + "/");
    }
    const r = await ledger.onepageClean();
    if (files || r.stuck) logLine("onepage clean-up files", files, "stuck", r.stuck);
    return { files, ...r };
  } catch (e) {
    if (e && e.dbCode === "PGRST202") {
      if (onepageConfig(env)) logLine("alarm: onepage functions missing: run schema.sql");
      return null;
    }
    logLine("onepage clean-up failed", (e && e.code) || "error");
    throw e;
  }
}

// ---------------------------------------------------------------- the check frame (GET /api/onepage/check)
// As the opening alert's (waitlist.js): out of sight until Cloudflare asks for a tick, then {state: "interactive", h}.
export const OP_JS = `(function () {
  var d = document.documentElement.dataset, to = d.origin;
  document.body.style.margin = "0";
  function post(m) { m.wt = "onepage-check"; window.parent.postMessage(m, to); }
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
let opHash = "";
async function opHashOf() {
  if (!opHash) opHash = "sha256-" + btoa(String.fromCharCode(...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(OP_JS)))));
  return opHash;
}

export async function checkFrame(cx, url) {
  const cfg = need(cx), origin = pageOrigin(cx.env, url);
  if (!origin || ownOrigin(origin, url)) throw err(403, "origin_refused", "this origin may not call the service");
  const want = url.searchParams.get("lang"), lang = want && Object.hasOwn(TS_LANG, want) ? TS_LANG[want] : "auto";
  const theme = ["light", "dark"].includes(url.searchParams.get("theme")) ? url.searchParams.get("theme") : "auto";
  const html = `<!doctype html><html lang="${attr(lang === "auto" ? "en" : lang)}" data-origin="${attr(origin)}" data-sitekey="${attr(cfg.sitekey)}" data-lang="${attr(lang)}" data-theme="${attr(theme)}">`
    + `<head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex"><title>Check</title></head><body><div id="check"></div><script>${OP_JS}</script></body></html>`;
  const csp = [`default-src 'none'`, `script-src '${await opHashOf()}' https://challenges.cloudflare.com`,
    "frame-src https://challenges.cloudflare.com", "connect-src https://challenges.cloudflare.com",
    "img-src https://challenges.cloudflare.com data:", "style-src 'unsafe-inline'", `frame-ancestors ${origin}`,
    "base-uri 'none'", "form-action 'none'",
    "sandbox allow-scripts allow-same-origin allow-popups allow-popups-to-escape-sandbox"].join("; ");
  return new Response(html, { status: 200, headers: { "Content-Type": "text/html; charset=utf-8", "Content-Security-Policy": csp,
    "Cache-Control": "no-store", "Referrer-Policy": "no-referrer", "X-Content-Type-Options": "nosniff" } });
}
