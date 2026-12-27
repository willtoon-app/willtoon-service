// SPDX-License-Identifier: AGPL-3.0-only
// The Worker's entry: CORS for the page's origin, sign-in check, per-user rate limit, then the /api routes of the
// encrypted cloud dialect (CONTRACT §5.2; DESIGN.md "Worker routes"), and the payment webhooks.
// Vendor specifics stay in r2.js, auth.js, ledger.js, modal.js, pay_polar.js.
// Logs (console): fixed words, route, status, user id at most; never a body, a title, a file name or an envelope.
import { HttpError, err, json, errorResponse, readJSON, logLine, NO_CACHE } from "./http.js";
import { verifyJwt, tokenOf, USER_RE } from "./auth.js";
import { storeFromEnv } from "./r2.js";
import { Ledger, closedErr, BILLING_CHECKS } from "./ledger.js";
import { limitsFrom, publicLimits, JP_FILING_LIMIT_JPY } from "./limits.js";
import * as ch from "./projects.js";
import * as draw from "./draw.js";
import * as marks from "./marks.js";
import * as acct from "./account.js";
import * as ud from "./userdata.js";
import * as polar from "./pay_polar.js";
import { handleWebhook } from "./pay_common.js";
import { takeNotes, oldNotes } from "./refund_notes.js";
import * as contact from "./contact.js";
import * as seller from "./seller.js";
import INFO from "./info_data.js";
import { whoFeature, letterOn, svgOn, translatorFeature } from "./price.js";
import { projectFileOn } from "./projfile.js";
import { boxFeature, priceList } from "./box.js";
import { sweepDaily } from "./sweep.js";
import { noticeHourly, NOTICE_CRON } from "./notice.js";
import { freeGate } from "./freeguard.js";
import { soonGate, soonOn } from "./soon.js";
import * as wl from "./waitlist.js";
import * as onepage from "./onepage.js";
import { rateKeyOf } from "./netkey.js";
import * as signin from "./signin_check.js";
import { pairTicket } from "./agent_pair.js";

const TASK_ROUTES = new Set(["start", "edit", "redo", "resume"]);
/** A refund's `settle(user)` (pay_refund.js takeBack), for a delivery and for the hourly job. */
const settleOf = (env, store, ledger, now) => (user) => ch.settleFinished({ env, L: limitsFrom(env), store, ledger,
  user, now, nowS: () => now() / 1000 });
const notFound = () => err(404, "not_found", "no such address");

// ---------------------------------------------------------------- the shipped fonts (GET /fonts/<file>)
// The Worker streams them from its own bucket binding (R2 key fonts/<file>), with the API's CORS. No redirect to the
// store: a CORS request redirected to another origin is "tainted", so the browser would send the store `Origin: null`,
// which a store rule for the site never matches. A font's bytes never change under its name
// (a changed font gets a new file name: deploy/tools/put_fonts.sh), so the browser keeps it a year and the Worker keeps
// a copy in the data centre's cache (the Cache API; without one, e.g. in the tests, every read goes to the bucket). On a
// *.workers.dev host the Cache API does nothing (Cloudflare: it works on a custom domain only), so there the Worker
// does not use it: no match, no put, no copy of the body.
const FONT_TYPES = { ttf: "font/ttf", otf: "font/otf", woff: "font/woff", woff2: "font/woff2" };
const FONT_CACHE = "public, max-age=31536000, immutable";
const FONT_KEEP = ["Content-Type", "Cache-Control", "ETag", "Vary", "X-Content-Type-Options"];
/** -> the data centre's cache (Cloudflare's caches.default), deps.cache in the tests, or null; null on *.workers.dev. */
const cacheOf = (deps, url) => (/\.workers\.dev$/i.test(url.hostname) ? null
  : deps.cache !== undefined ? deps.cache : (typeof caches !== "undefined" && caches.default) || null);

/**
 * GET / HEAD /fonts/<name> for a name /api/info's faces list (checked by the caller): from the cache, else from the
 * bucket (a GET's copy put into the cache). An If-None-Match naming its ETag -> 304. The caller adds CORS. A listed
 * font the bucket does not have -> 404 no_font, with one alarm line (put_fonts.sh was not run for it).
 */
async function fontResponse(request, url, store, name, cache, ctx) {
  const key = new Request(url.origin + url.pathname, { method: "GET" });   // one copy per file: no query, no headers
  const head = request.method === "HEAD";
  let resp = null;
  if (cache) {
    try {
      resp = (await cache.match(key)) || null;
    } catch (e) {
      resp = null;   // a cache that fails is a miss
    }
  }
  if (!resp) {
    const o = head ? await store.headObject(`fonts/${name}`) : await store.object(`fonts/${name}`);
    if (!o) {
      logLine("alarm: a font /api/info names is not in the store");
      throw err(404, "no_font", "no such font");
    }
    const ext = name.slice(name.lastIndexOf(".") + 1).toLowerCase();
    resp = new Response(head ? null : o.body, { status: 200, headers: {
      "Content-Type": FONT_TYPES[ext] || "application/octet-stream", "Cache-Control": FONT_CACHE, ETag: o.httpEtag,
      Vary: "Origin", "X-Content-Type-Options": "nosniff" } });
    if (cache && !head) {
      const put = cache.put(key, resp.clone()).catch(() => {});
      if (ctx && typeof ctx.waitUntil === "function") ctx.waitUntil(put);
      else await put;
    }
  }
  const tag = resp.headers.get("ETag");
  const asked = request.headers.get("If-None-Match") || "";
  const same = !!tag && asked.split(",").some((t) => t.trim().replace(/^W\//, "") === tag);
  if (same || head) {
    const headers = {};
    for (const h of FONT_KEEP) if (resp.headers.get(h) !== null) headers[h] = resp.headers.get(h);
    if (resp.body) await resp.body.cancel().catch(() => {});
    return new Response(null, { status: same ? 304 : 200, headers });
  }
  return resp;
}

function corsHeaders(env, origin) {
  const allowed = String(env.ALLOWED_ORIGINS || "").split(",").map((s) => s.trim().replace(/\/+$/, "")).filter(Boolean);
  if (!origin || !allowed.includes(origin.replace(/\/+$/, ""))) return null;
  return { "Access-Control-Allow-Origin": origin, Vary: "Origin", "Access-Control-Expose-Headers": "Content-Disposition" };
}

function withHeaders(resp, hdrs) {
  if (!hdrs) return resp;
  const r = new Response(resp.body, resp);
  for (const [k, v] of Object.entries(hdrs)) r.headers.set(k, v);
  return r;
}

// On every answer of this Worker, errors included: no type guessing, no Referer, HTTPS only
// for a year on this host (no includeSubDomains: each willtoon.com host sends its own, see deploy/RUNBOOK.md); an answer
// that set no Cache-Control gets no-store (the fonts keep their year, the link pages and check frames their own).
const SAFE_HEADERS = { "X-Content-Type-Options": "nosniff", "Referrer-Policy": "no-referrer", "Strict-Transport-Security": "max-age=31536000" };
function withSafeHeaders(resp) {
  const r = new Response(resp.body, resp);
  for (const [k, v] of Object.entries(SAFE_HEADERS)) r.headers.set(k, v);
  if (!r.headers.has("Cache-Control")) r.headers.set("Cache-Control", "no-store");
  return r;
}

const RATE = {
  requests: ["rate_limited", "too many requests in a short time; wait a minute and try again"],
  starts: ["rate_limited_starts", "too many project starts in a short time; wait a minute and try again"],
  signins: ["rate_limited_signin", "too many attempts without a valid sign-in; wait a minute and try again"],
  claims: ["rate_limited_claim", "too many refund claims from this address; wait a minute and try again"],
  draws: ["rate_limited_draw", "too many drawing saves in a short time; wait a minute and try again"],
  marks: ["rate_limited_marks", "too many changes of the marked lines in a short time; wait a minute and try again"],
  pays: ["rate_limited", "too many requests in a short time; wait a minute and try again"],
  webhooks: ["rate_limited", "too many requests in a short time; wait a minute and try again"],
};
async function limitOrRefuse(binding, key, what) {
  if (!binding || typeof binding.limit !== "function") return;   // not bound (local tests without it)
  const { success } = await binding.limit({ key });
  if (!success) throw err(429, RATE[what][0], RATE[what][1]);
}

/**
 * The agent relay's address (deploy/relay) from the RELAY_URL setting: its https origin, or that origin + "/mcp".
 * -> "https://<relay host>/mcp", or "" when not set or not of that form (then the page makes no agent connection).
 */
export function relayUrl(env) {
  const v = String((env && env.RELAY_URL) || "").trim().replace(/\/+$/, "");
  // https only; plain http only for this computer (the local stand, deploy/devstand)
  const m = /^(https:\/\/[A-Za-z0-9.-]+(?::[0-9]{1,5})?|http:\/\/(?:127\.0\.0\.1|localhost)(?::[0-9]{1,5})?)(\/mcp)?$/.exec(v);
  return m ? `${m[1]}/mcp` : "";
}

/**
 * The multi-page edit switch (MULTI_PAGE_EDITS = "1", "2" or "3"): the deployed GPU job knows the sealed multi-page edit task
 * (deploy/pipeline.py, edits / names). Only the switch: the Worker never reads the task's fields (they are sealed).
 */
export function editsOn(env) {
  return ["1", "2", "3"].includes(String((env && env.MULTI_PAGE_EDITS) || "").trim());
}

/** ... = "2": that GPU job also takes every field of the one-page edit in it (`what` "edit": several pages' edits as one
 *  task, "Redo with this app" over many pages as one fix). */
export function editsFullOn(env) {
  return ["2", "3"].includes(String((env && env.MULTI_PAGE_EDITS) || "").trim());
}

/** ... = "3": that GPU job also takes a redo of several pages ({pages, what}: Re-translate / Re-read as one task). */
export function redoPagesOn(env) {
  return String((env && env.MULTI_PAGE_EDITS) || "").trim() === "3";
}

/**
 * The added-text-box switch (ADD_TEXT_BOX = "1"): the deployed GPU job knows the sealed edit {page, addbox} (deploy/
 * pipeline.py _check_addbox / _addbox; its detail carries each lettered page's leftover list), so the page shows "+ Text
 * box" and the leftover spots. Only the switch: the task is an edit like any other
 * (one of the day's tasks, no pages held) and the Worker never reads its fields (they are sealed).
 */
export function addboxOn(env) {
  return String((env && env.ADD_TEXT_BOX) || "").trim() === "1";
}

/**
 * The first-visit switch (WHY_FIRST = "1"): the page then shows a visitor without an account its "Why Willtoon?" window by
 * itself, once per visit, until they turn it off (web/about.js whyFirst); without it the window opens from the bottom bar only.
 */
export function whyFirstOn(env) {
  return String((env && env.WHY_FIRST) || "").trim() === "1";
}

/** The info of GET /api/info (built at deploy time by build_info.py) with this Worker's limits laid over,
 *  features.agent = {url} when the relay is set (RELAY_URL), absent otherwise, and features.edits = true when the
 *  multi-page edit is switched on (MULTI_PAGE_EDITS = "1", "2" or "3"), absent otherwise (the page then sends one page's
 *  edits), features.edits_full = true with "2" or "3" (the multi-page edit takes every field of the one-page edit: the
 *  page sends "Redo with this app" over many pages as one task), absent otherwise (one task per page),
 *  features.redo_pages = true with "3" (a re-translate / re-read takes a list of pages), absent otherwise,
 *  features.addbox = true when the added text box is switched on (ADD_TEXT_BOX = "1"), absent otherwise (the page then
 *  shows no "+ Text box" and no leftover spots),
 *  features.project_file = true when a project can be saved as a .willtoon file and opened from one (projfile.js
 *  projectFileOn: PROJECT_FILE = "1" with the box rule's price list v2), absent otherwise, and
 *  features.contact (contact.js contactInfo) = {to, box: true, topics, name_max, message_max} while the contact box has
 *  all its settings, {to, box: false} with the address (CONTACT_TO) alone (the page's Contact is then a mailto: link),
 *  absent without the address (no Contact entry), and features.keep_days = how many days a project's results are kept
 *  from its creation (limits.js keepDays, the ch/ lifecycle rule): the page's "deleted on" date (web/cloud.js keepUntil),
 *  and features.who = {modes, rate} when who-translates is switched on (WHO_TRANSLATES = "1": the page's start dialog
 *  offers the user's own AI agent, the user by hand and Mix; rate = per cent of one page per kind, price.js),
 *  features.letter = true with AGENT_LETTERING = "1" (the sealed `letter` task) and features.letter_svg = true with
 *  AGENT_SVG = "1", features.why_first = true with WHY_FIRST = "1" (the first visit's window); each absent otherwise, and
 *  none of them passed on from a built-in info.
 *  features.box_billing = {read, box, art, free, est} with BOX_BILLING = "1" (box.js: credits for a page read, for a
 *  text box, the boxes a sign / sound effect counts as, the month's free credits, typical boxes on a page for the
 *  estimate); with it the page words prices in credits and features.who is left out (under the box rule every new
 *  project is this app's to translate until the who flow has its own quote); absent = the page rule's wording.
 *  features.pay (built by build_info.py: {polar: {packs}}, or {} with nothing on sale) as built.
 *  features.seller_front = true while the built packs are live ones (seller.js payLive), absent otherwise: the app in Korean
 *  then asks GET /api/seller?at=front for the seller's line at its bottom (web/seller_line.js).
 *  features.opening_soon = true as built (build_info.py --opening-soon; absent otherwise): the same value the Worker's
 *  own check reads (soon.js), so the page and the API never disagree. features.waitlist = true while it is on and the
 *  opening alert has every setting (waitlist.js waitlistConfig): the pop-up then takes an e-mail address. */
function infoOf(cx) {
  const out = { ...cx.info, limits: publicLimits(cx.L, "free") };
  const agent = relayUrl(cx.env);
  const features = { ...(cx.info.features || {}) };
  delete features.agent;
  delete features.edits;
  delete features.edits_full;
  delete features.redo_pages;
  delete features.addbox;
  delete features.why_first;
  delete features.contact;
  delete features.who;
  delete features.letter;
  delete features.letter_svg;
  delete features.translators;
  delete features.box_billing;
  delete features.seller_front;
  if (seller.payLive(cx.info)) features.seller_front = true;   // real payments are on: the app in Korean shows the seller's line
  if (agent) features.agent = { url: agent };
  if (editsOn(cx.env)) features.edits = true;
  if (editsFullOn(cx.env)) features.edits_full = true;
  if (redoPagesOn(cx.env)) features.redo_pages = true;
  if (addboxOn(cx.env)) features.addbox = true;
  if (whyFirstOn(cx.env)) features.why_first = true;
  delete features.project_file;
  if (projectFileOn(cx.env)) features.project_file = true;   // save / open a .willtoon file (projfile.js)
  const box = contact.contactInfo(cx.env);
  if (box) features.contact = box;
  delete features.signin_check;
  delete features.waitlist;
  if (wl.waitlistOn(cx.info, cx.env)) features.waitlist = true;   // the opening alert's form (waitlist.js)
  if (signin.sitekeyOf(cx.env)) features.signin_check = true;   // the sign-in's Turnstile frame (signin_check.js)
  features.keep_days = cx.L.keepDays;
  const bill = boxFeature(cx.env, cx.L);
  if (bill) features.box_billing = bill;
  const who = bill ? null : whoFeature(cx.env);
  if (who) features.who = who;
  if (letterOn(cx.env)) features.letter = true;
  if (svgOn(cx.env)) features.letter_svg = true;
  const tr = translatorFeature(cx.env);   // the translator choice Gemma 4 / Hy4, only where it is switched on
  if (tr) features.translators = tr;
  out.features = features;
  return out;
}

function llmStatus(info) {
  const m = Object.values(info.models || {}).find((x) => x && x.default) || { label: "cloud" };
  return { mode: "cloud", model: m.label, loaded: true, loading: false, busy: false, idle_left: null, vision: true, installed: true };
}

async function api(cx, request, url, parts) {
  const m = request.method;
  // parts = path segments after "/api"
  const [a, b, c, d, e] = parts;
  if (a === "projects" && c === "marks") {   // marked lines (marks.js): one sealed object the browser writes; its
    // upload links per user under RATE_DRAW, the drawing's class (unbound: RATE_API only)
    if (parts.length === 4 && d === "links" && m === "GET") return marks.getLinks(cx, b);
    if (parts.length === 4 && d === "links" && m === "POST") {
      await limitOrRefuse(cx.env.RATE_DRAW, cx.user, "marks");
      return marks.putLinks(cx, b, request);
    }
    throw notFound();
  }
  if (a === "projects") {
    if (c === "draw") {   // the page's drawing layers (draw.js); saves per user under RATE_DRAW (unbound: RATE_API only)
      if (parts.length === 3 && m === "GET") return draw.pages(cx, b);
      if (parts.length === 4 && d === "links" && m === "GET") return draw.getLinks(cx, b, url);
      if (parts.length === 4 && d === "links" && m === "POST") {
        await limitOrRefuse(cx.env.RATE_DRAW, cx.user, "draws");
        return draw.putLinks(cx, b, request);
      }
      throw notFound();
    }
    if (parts.length === 1) {
      if (m === "GET") return ch.list(cx);
      if (m === "POST") return ch.create(cx, request);
    } else if (parts.length === 2 && m === "GET") return ch.detail(cx, b);
    else if (parts.length === 5 && c === "file" && m === "GET") return ch.file(cx, b, d, e, request);
    else if (parts.length === 3 && c === "download" && m === "GET") return ch.download(cx, b);
    else if (parts.length === 3 && c === "objects" && m === "GET") return ch.objects(cx, b, url);
    else if (parts.length === 3 && c === "key" && m === "PUT") return ch.putKey(cx, b, request);
    else if (parts.length === 3 && m === "POST") {
      if (c === "start") return ch.start(cx, b, request);
      if (c === "edit" || c === "redo" || c === "resume") return ch.task(cx, b, c, request);
      if (c === "rename") return ch.rename(cx, b, request);
      if (c === "reader") return ch.reader(cx, b, request);
      if (c === "delete") return ch.remove(cx, b);
      if (c === "links") return ch.links(cx, b);
      if (c === "stop") return ch.stop(cx, b);
    }
    throw notFound();
  }
  if (a === "key") {
    if (parts.length === 1 && m === "PUT") return acct.putKey(cx, request);
    if (parts.length === 2 && b === "reset" && m === "POST") return acct.resetKey(cx, request);
    if (parts.length === 2 && b === "fresh" && m === "POST") return acct.freshKey(cx, request);
    throw notFound();
  }
  if (a === "keybox" && parts.length === 1) return acct.keybox(cx, m, request);
  // the tab's one-time ticket for the agent relay (agent_pair.js; deploy/relay/DESIGN.md §5)
  if (a === "agent") {
    if (parts.length === 2 && b === "pair" && m === "POST") return pairTicket(cx);
    throw notFound();
  }
  if (a === "account") {
    if (parts.length === 1 && m === "GET") return acct.account(cx);
    if (parts.length === 2 && b === "delete" && m === "POST") return acct.deleteAccount(cx, url, request);
    if (parts.length === 2 && b === "refund" && m === "POST") return acct.refund(cx, url, request);
    if (parts.length === 2 && b === "history" && m === "GET") return acct.history(cx, url);
    if (parts.length === 2 && b === "ack" && m === "POST") return acct.ack(cx);
    throw notFound();
  }
  // the buy step: a random order reference kept with the user (schema.sql pay_refs), the only thing the reseller gets:
  // the page puts it in the Checkout Link's reference_id (pay_polar.js checkout). Each call writes a row, so
  // per user under RATE_PAY too (unbound: RATE_API only)
  if (a === "pay" && parts.length === 2 && b === "polar" && m === "POST") {
    await limitOrRefuse(cx.env.RATE_PAY, cx.user, "pays");
    // no buying while a chargeback of the account's is open, or for 12 months after its second refund of used credits
    // (schema.sql pay_block): 403 purchase_blocked {why, until}, before any order reference is made
    const block = cx.L.blockedUntil ? { why: "refunds", until: cx.L.blockedUntil } : await cx.ledger.payBlock(cx.user);
    if (block) throw err(403, "purchase_blocked", block.why === "refunds"
      ? "after two refunds that included used credits, this account cannot buy credits until the date shown"
      : "a chargeback of one of this account's purchases is open; buying is possible again when it ends", block);
    await cx.ledger.capPayRefs(cx.user, cx.now(), cx.L.payRefsPerDay);   // and per day: PAY_REFS_PER_DAY
    return polar.checkout(cx);
  }
  const u = `u/${cx.user}`;
  if (a === "favorites") {
    const key = `${u}/favorites.json`;
    if (parts.length === 1 && m === "GET") return json(ud.favRead(await cx.store.getJSON(key)), 200, NO_CACHE);
    const body = await readJSON(request);
    ud.checkKind(body.kind);
    if (parts.length === 1 && m === "POST") {
      const on = body.on === undefined ? true : !!body.on;
      return json(await cx.store.update(key, (cur) => ud.favSet(cur, body.id, on, cx.nowS())));
    }
    if (parts.length === 2 && b === "order" && m === "POST")
      return json(await cx.store.update(key, (cur) => ud.favReorder(cur, body.ids, cx.nowS())));
    throw notFound();
  }
  if (a === "orders" && parts.length === 1) {
    const key = `${u}/orders.json`;
    if (m === "GET") return json(ud.ordRead(await cx.store.getJSON(key)), 200, NO_CACHE);
    if (m === "POST") {
      const body = await readJSON(request);
      ud.checkKind(body.kind);
      const dd = ud.ordSet(body.ids);
      await cx.store.putJSON(key, dd);
      return json(dd);
    }
  }
  if (a === "settings" && parts.length === 1) {
    const key = `${u}/settings.json`;
    if (m === "GET") return json(ud.settingsGet(cx.info, await cx.store.getJSON(key)), 200, NO_CACHE);
    if (m === "PUT") {
      const body = await readJSON(request);   // 64 KiB at most, as every JSON body
      let whole;
      await cx.store.update(key, (cur) => {
        const r = ud.settingsPut(cx.info, cur, body);
        whole = r.whole;
        return r.saved;
      });
      return json(whole);
    }
  }
  if (a === "llm") {
    if (parts.length === 1 && m === "GET") return json(llmStatus(cx.info), 200, NO_CACHE);
    if (parts.length === 2 && b === "stop" && m === "POST")
      throw err(409, "llm_auto", "the translator model in the cloud starts and stops by itself");
  }
  if (a === "events")
    throw err(404, "no_events", "no live events in the cloud: ask GET /api/projects/{id} every few seconds instead");
  throw notFound();
}

/** The route without ids, for a log line: /api/projects/<id>/file/out/<name> -> /api/projects/:id/file/out/:name */
function routeOf(method, path) {
  const p = path.split("/").map((s, i, all) => (all[1] === "api" && all[2] === "projects" && (i === 3 || i === 6) ? ":" + (i === 3 ? "id" : "name") : s));
  return `${method} ${p.join("/").slice(0, 80)}`;
}

export function makeApp(deps = {}) {
  const fetchFn = deps.fetch || ((...a) => fetch(...a));
  const nowFn = deps.now || (() => Date.now());
  const info = deps.info || INFO;

  return async function handle(request, env, ctx) {
    const done = answer(request, env, ctx);
    // a project's change, or the account's deletion, goes on to its end when the page's connection breaks in the middle (Cloudflare
    // ends a call whose client is gone unless it is told to wait): else its claim or hold stays without its task until the grace
    // time is over, or a part of the account stays
    if (request.method !== "GET" && /^\/api\/(projects|onepage$|account\/delete$)/.test(new URL(request.url).pathname) && typeof ctx?.waitUntil === "function")
      ctx.waitUntil(done.catch(() => {}));
    return withSafeHeaders(await done);
  };

  async function answer(request, env, ctx) {
    const url = new URL(request.url);
    const path = url.pathname;
    const origin = request.headers.get("Origin") || "";
    const cors = corsHeaders(env, origin);
    try {
      // payment webhook: no CORS, no sign-in; the signature is the check. Before the body is read: a coarse limit per
      // address (RATE_WEBHOOK, unbound: RATE_IP; wrangler.toml says why its number never stops the reseller's own
      // deliveries, and a refused one is retried by the reseller under the same event id)
      if (path === "/webhooks/polar") {
        if (request.method !== "POST") throw err(405, "method", "send a POST");
        const ip = request.headers.get("CF-Connecting-IP") || "";
        if (ip) await limitOrRefuse(env.RATE_WEBHOOK || env.RATE_IP, `webhook:${rateKeyOf(ip)}`, "webhooks");
        const ledger = deps.ledger || new Ledger(env, fetchFn);
        // a refund's take: the account's finished projects nobody read yet settled first, as its own refund does
        // (account.js refund) and with the same parts the daily sweep uses for a user (sweep.js); the user is the one
        // the purchase's ledger row names (pay_refund.js), never one from the event
        const store = deps.store || storeFromEnv(env);
        return await handleWebhook(polar, request, env, { now: nowFn, settle: settleOf(env, store, ledger, nowFn), store }, ledger);
      }
      if (path === "/robots.txt") return seller.robotsResponse(request);   // this host: no crawler reads it (seller.js)
      const isApi = path === "/api" || path.startsWith("/api/");
      const isFont = path.startsWith("/fonts/");
      if (!isApi && !isFont) throw notFound();
      if (request.method === "OPTIONS") {
        if (!cors) throw err(403, "origin_refused", "this origin may not call the service");
        return new Response(null, { status: 204, headers: {
          ...cors, "Access-Control-Allow-Methods": "GET, POST, PUT, DELETE, OPTIONS",
          "Access-Control-Allow-Headers": request.headers.get("Access-Control-Request-Headers") || "Authorization, Content-Type",
          "Access-Control-Max-Age": "600" } });
      }
      // the Korean terms page's seller box and the Korean pages' bottom line (seller.js): no sign-in, the page's origin
      // only, every answer no-store + noindex
      if (path === "/api/seller") {
        const ip = request.headers.get("CF-Connecting-IP") || "";
        return await seller.sellerResponse(request, env, cors, ip, () => (ip ? limitOrRefuse(env.RATE_IP, `ip:${rateKeyOf(ip)}`, "requests") : undefined), info);
      }
      // the opening alert's two link pages (waitlist.js linkPage): no sign-in, no CORS; posted by their own page's form
      // (Origin: this host, or "null") or by a mail program's one-click (no Origin), never by the app's page; open after
      // the opening too (the opening mail's remove link; the confirmation link then deletes the row: open)
      if (path === "/api/waitlist/confirm" || path === "/api/waitlist/unsubscribe") {
        const ip = request.headers.get("CF-Connecting-IP") || "";
        if (ip) await limitOrRefuse(env.RATE_IP, `ip:${rateKeyOf(ip)}`, "requests");
        return await wl.linkPage({ env, ledger: deps.ledger || new Ledger(env, fetchFn), open: !soonOn(info) }, request, url,
          path.endsWith("/confirm") ? "confirm" : "unsubscribe");
      }
      if (origin && !cors) throw err(403, "origin_refused", "this origin may not call the service");
      const L = { ...limitsFrom(env), nothingSold: !seller.onSale(info) };
      const cx = { env, info, L, fetch: fetchFn, now: nowFn, nowS: () => nowFn() / 1000 };
      // what needs no sign-in (info, time, fonts) and every failed sign-in count per address (RATE_IP): a flood without
      // an account is cut off before it costs much; signed-in users are limited per user below. Every per-address key is
      // the address's network (netkey.js rateKeyOf: IPv4 as it is, IPv6 by its /64)
      const ip = request.headers.get("CF-Connecting-IP") || "";
      const perIp = (what) => (ip ? limitOrRefuse(env.RATE_IP, `ip:${rateKeyOf(ip)}`, what) : undefined);
      if (path === "/api/info" && request.method === "GET") {
        await perIp("requests");
        return withHeaders(json(infoOf(cx), 200, NO_CACHE), cors);
      }
      if (path === "/api/time" && request.method === "GET") {   // the `t` of an envelope (CRYPTO_FORMAT §9.2)
        await perIp("requests");
        return withHeaders(json({ now: Math.floor(cx.nowS()) }, 200, NO_CACHE), cors);
      }
      if (path === "/api/refund/claim") {   // a former user's refund claim: no sign-in, a strict limit per address
        if (request.method !== "POST") throw err(405, "method", "send a POST");
        await limitOrRefuse(env.RATE_CLAIM || env.RATE_IP, `claim:${rateKeyOf(ip)}`, "claims");
        cx.ledger = deps.ledger || new Ledger(env, fetchFn);
        return withHeaders(await acct.claimRefund(cx, request), cors);
      }
      // the contact box (contact.js): no sign-in, the token is not read; RATE_IP here, its strict RATE_CONTACT inside
      if (path === "/api/contact" || path === "/api/contact/check") {
        await perIp("requests");
        if (path === "/api/contact/check") {   // the Turnstile frame: a page, not a call (no CORS)
          if (request.method !== "GET") throw err(405, "method", "send a GET");
          return await contact.checkFrame(cx, url);
        }
        if (request.method !== "POST") throw err(405, "method", "send a POST");
        // from the page only: a browser always names its origin on this call (a cross-origin POST with a JSON body)
        if (!cors) throw err(403, "origin_refused", "this origin may not call the service");
        return withHeaders(await contact.send(cx, request, ip, url), cors);
      }
      if (path === "/api/signin/check") {   // the sign-in's Turnstile frame (signin_check.js): a page, not a call (no CORS)
        await perIp("requests");
        if (request.method !== "GET") throw err(405, "method", "send a GET");
        return await signin.checkFrame(cx, url);
      }
      // the free one-page translator (onepage.js): no sign-in (a token is not read), the page's origin only
      if (path === "/api/onepage" || path.startsWith("/api/onepage/")) {
        await perIp("requests");
        const rest = path.slice("/api/onepage".length + 1), m = request.method;
        if (rest === "check") {   // a page, not a call (no CORS)
          if (m !== "GET") throw err(405, "method", "send a GET");
          return await onepage.checkFrame(cx, url);
        }
        if (rest ? !onepage.ID_RE.test(rest) : path !== "/api/onepage") throw notFound();
        if (m !== "GET" && m !== (rest ? "DELETE" : "POST")) throw err(405, "method", rest ? "send a GET or a DELETE" : "send a GET or a POST");
        if (m !== "GET" && !cors) throw err(403, "origin_refused", "this origin may not call the service");
        cx.store = deps.store || storeFromEnv(env);
        cx.ledger = deps.ledger || new Ledger(env, fetchFn);
        if (!rest && m === "GET") return withHeaders(await onepage.state(cx), cors);
        return withHeaders(await (rest ? (m === "GET" ? onepage.answer(cx, rest) : onepage.got(cx, rest)) : onepage.start(cx, request, ip, url)), cors);
      }
      // the opening alert's sign-up and its check frame (waitlist.js): while "opening soon" only (404 from the opening on);
      // no sign-in (a token is not read); the sign-up from the page's origin only, its strict limits inside
      if (path === "/api/waitlist" || path === "/api/waitlist/check") {
        if (!soonOn(info)) throw notFound();
        await perIp("requests");
        if (path === "/api/waitlist/check") {   // a page, not a call (no CORS)
          if (request.method !== "GET") throw err(405, "method", "send a GET");
          return await wl.checkFrame(cx, url);
        }
        if (request.method !== "POST") throw err(405, "method", "send a POST");
        if (!cors) throw err(403, "origin_refused", "this origin may not call the service");
        cx.ledger = deps.ledger || new Ledger(env, fetchFn);
        return withHeaders(await wl.join(cx, request, ip, url, origin, ctx), cors);
      }
      if (isFont) {   // the shipped fonts for the page's @font-face (CONTRACT §5 /fonts/{file}), kept in R2 under fonts/
        if (request.method !== "GET" && request.method !== "HEAD") throw err(405, "method", "send a GET");
        await perIp("requests");
        let name = "";
        try {
          name = decodeURIComponent(path.slice("/fonts/".length));
        } catch (er) { /* a broken %-code: no such font */ }
        if (!(info.faces || []).some((f) => f.file === name)) throw err(404, "no_font", "no such font");
        const store = deps.store || storeFromEnv(env);
        return withHeaders(await fontResponse(request, url, store, name, cacheOf(deps, url), ctx), cors);
      }
      // sign-in: the Authorization header only (no ?token=: auth.js tokenOf)
      const base = String(env.SUPABASE_URL || "").replace(/\/+$/, "");
      let claims;
      try {
        claims = await verifyJwt(tokenOf(request), {
          issuer: `${base}/auth/v1`, audience: env.JWT_AUDIENCE || "authenticated",
          jwksUrl: `${base}/auth/v1/.well-known/jwks.json`, fetch: fetchFn, now: nowFn(),
        });
      } catch (er) {
        if (er instanceof HttpError && er.status === 401) await perIp("signins");
        throw er;
      }
      // A token an agent app got through the sign-in service's OAuth server carries `client_id`. Such a token is for
      // the relay (deploy/relay), which only passes calls to the user's open tab: it must never open the API itself,
      // even when the audience hook of the sign-in service is not set.
      if (claims.client_id !== undefined && claims.client_id !== null)
        throw err(401, "signin_agent", "this sign-in is for an agent app; the API takes the page's own sign-in only");
      // Defence in depth (deploy/relay/DESIGN.md §5): a person's page calls from a browser, never from a Worker. Cloudflare
      // adds CF-Worker "to all Worker subrequests sent via fetch()" (its "Cloudflare HTTP headers" page; any account's
      // Worker, the agent relay too), so no signed-in route answers a Worker's own call, whatever token it carries. It stops
      // a direct call only (a sign-in passed on to a host that is not a Worker is not seen here): the protection is that
      // the relay never receives one.
      if (request.headers.has("CF-Worker")) throw err(403, "worker_refused", "this service answers a person's page only, not another server");
      cx.user = claims.sub;
      cx.exp = claims.exp;
      if (!USER_RE.test(cx.user)) throw err(401, "signin_invalid", "please sign in again");
      cx.store = (deps.store || storeFromEnv(env)).forRequest();
      cx.ledger = deps.ledger || new Ledger(env, fetchFn);
      const parts = path.split("/").slice(2);
      if (parts.some((p) => p === "" || p === "." || p === "..")) throw notFound();
      await limitOrRefuse(env.RATE_API, cx.user, "requests");
      const isTask = (parts[0] === "projects" && request.method === "POST" && (parts.length === 1 || TASK_ROUTES.has(parts[2])));
      if (isTask) await limitOrRefuse(env.RATE_TASKS, cx.user, "starts");
      // A closed account (no profiles row: the deletion removed it) may still hold an access token that is valid for up
      // to an hour: no write of any kind with it, so nothing is stored again under u/, in/ or ch/ after the deletion.
      // The deletion itself is let through (each step is safe to repeat; one cut short after the profile went is
      // finished by asking again). One read per write; the routes that need the plan reuse it (cx.plan).
      // The same read decides the account's free allowance (freeguard.js: one mailbox, no throwaway domain, a soft cap
      // per network; cx.L's monthly allowances are 0 for an account refused it), also for the two reads that show it
      // (GET /api/account and its history); an account whose mailbox the operator banned: 403 account_refused on all
      // of these (its project reads and its deletion stay open). Before all of it, while the build says "opening soon"
      // (soon.js): 403 opening_soon on these same requests for every account not on OPENING_SOON_ALLOW.
      const isDeletion = request.method === "POST" && parts.length === 2 && parts[0] === "account" && parts[1] === "delete";
      const showsFree = request.method === "GET" && parts[0] === "account" && (parts.length === 1 || (parts.length === 2 && parts[1] === "history"));
      if ((request.method !== "GET" && !isDeletion) || showsFree) {
        soonGate(cx);
        cx.plan = await freeGate(cx, claims.email, ip);
        if (!cx.plan) throw closedErr();
      }
      // the account may be deleted from another tab while this request runs: what it stored goes again (account.js)
      const closed = async () => (!isDeletion || acct.isDry(url)) && acct.closedMeanwhile(cx);
      let res;
      try { res = await api(cx, request, url, parts); }
      catch (e) { throw (await closed()) ? closedErr() : e; }
      if (await closed()) throw closedErr();
      return withHeaders(res, cors);
    } catch (e) {
      return withHeaders(errorResponse(e, routeOf(request.method, path)), cors);
    }
  }
}

/**
 * The daily purge (Cron Trigger, wrangler.toml [triggers]): kept records past their period and old webhook events
 * (schema.sql purge_retained). The log line holds counts only.
 */
export async function purgeDaily(env, deps = {}) {
  const ledger = deps.ledger || new Ledger(env, deps.fetch || ((...a) => fetch(...a)));
  try {
    const r = await ledger.purge();
    logLine("purge", "records", r.records, "webhook_events", r.webhook_events, "pay_refs", r.pay_refs,
      ...("free_ips" in r ? ["free_ips", r.free_ips, "free_mailboxes", r.free_mailboxes] : []),
      ...("used_refunds" in r ? ["used_refunds", r.used_refunds] : []));
    return r;
  } catch (e) {
    logLine("purge failed", e instanceof HttpError ? e.code : (e && e.name) || "error");
    throw e;   // the Cron Trigger's run shows as failed; tomorrow's run deletes what is due then
  }
}

/**
 * The daily job (Cron Trigger): the purge above, the expiry of paid credits 5 years after their purchase (schema.sql
 * expire_lots: a lapse row per lot, and the lots 30 / 14 / 7 days before it), the Japan watch (unused paid value
 * per currency; the ¥10M filing limit of the Payment Services Act), the self-check of the money records (schema.sql
 * billing_check: every project's record against the ledger's movements; one call, counts only; a count above 0 is an
 * alarm line naming the check, README "Logs"), and last the sweep of expired projects (sweep.js: each
 * project row past keepDays + 1 days goes with its ch/ and in/ files, whether or not its user comes back).
 * Each step runs even if another fails; the log lines
 * hold counts and sums only (no user, no order number, no project).
 * The opening alert's clean-up runs after the billing check (waitlist.js waitlistDaily: addresses not confirmed within
 * 7 days, and those 30 days after their opening mail).
 * The refund rules' watch runs after the billing check (schema.sql refund_watch), and with it the look for refunds made at
 * the reseller that wait for more than 6 hours (refund_notes.js: an alarm line with their number).
 * -> {purge, expiry, watch, billing, refunds, notes, waitlist, sweep} (null for a step that failed; billing, refunds
 *    and waitlist also null on a database without them)
 */
export async function dailyJob(env, deps = {}) {
  const fetchFn = deps.fetch || ((...a) => fetch(...a));
  const ledger = deps.ledger || new Ledger(env, fetchFn);
  const out = { purge: null, expiry: null, watch: null, billing: null, refunds: null, notes: null, waitlist: null, sweep: null };
  let failed = null;
  try {
    out.purge = await purgeDaily(env, { ...deps, ledger });
  } catch (e) {
    failed = e;
  }
  try {
    const x = await ledger.expire();
    logLine("expiry lapsed", x.lapsed, "credits", x.credits, "remind_30", x.remind_30, "remind_14", x.remind_14,
      "remind_7", x.remind_7);
    out.expiry = x;
  } catch (e) {
    logLine("expiry failed", e instanceof HttpError ? e.code : (e && e.name) || "error");
    failed = failed || e;
  }
  try {
    const v = await ledger.paidValue();
    // every currency: what refunding every unused paid credit in full would cost today (the end of the service); the
    // Japan watch: the part bought in Japan (schema.sql lot_is_jp), in yen, against the filing limit (a database older
    // than that split: all yen)
    const jpy = v.jp ? v.jp.JPY || 0 : v.value.JPY || 0;
    logLine("paid value", ...Object.keys(v.value).sort().flatMap((c) => [c, v.value[c]]), "unpriced", v.unpriced,
      ...(v.jp ? Object.keys(v.jp).sort().flatMap((c) => [`jp_${c}`, v.jp[c]]) : []),
      "jpy_limit", JP_FILING_LIMIT_JPY, "over", jpy > JP_FILING_LIMIT_JPY ? 1 : 0);
    out.watch = v;
  } catch (e) {
    logLine("paid value failed", e instanceof HttpError ? e.code : (e && e.name) || "error");
    failed = failed || e;
  }
  try {
    const L = limitsFrom(env);
    const c = await ledger.billingCheck((deps.now || (() => Date.now()))(), L, priceList(env));
    if (c === null) {
      // a database older than the check: said only where the box rule needs it
      if (L.boxBilling) logLine("alarm: billing_check missing: run schema.sql");
    } else if (c.ok) logLine("billing check ok projects", c.projects);
    else logLine("alarm: billing check projects", c.projects, ...BILLING_CHECKS.filter((k) => c[k] > 0).flatMap((k) => [k, c[k]]));
    out.billing = c;
  } catch (e) {
    logLine("billing check failed", e instanceof HttpError ? e.code : (e && e.name) || "error");
    failed = failed || e;
  }
  try {
    // the refund rules' watch (schema.sql refund_watch): refunds of used credits in the last 24 hours (count, money per
    // currency) and within 12 months, accounts blocked, refunds at the reseller not taken back (parts), open disputes,
    // and the day's tasks sent / projects done (7 days with tasks and none done = an outage day: operator_refund
    // service_failure). Counts only; an outage day is an alarm line
    const r = await ledger.refundWatch();
    if (r) {
      logLine("refund watch used", r.used_refunds, ...Object.keys(r.used_value).sort().flatMap((c) => [c, r.used_value[c]]),
        "used_12m", r.used_12m, "blocked", r.blocked, "parts", r.parts, "disputes", r.disputes, "sent", r.sent, "done", r.done);
      if (r.outage) logLine("alarm: refund watch outage: tasks sent and no project done for 7 days");
    }
    out.refunds = r;
  } catch (e) {
    logLine("refund watch failed", e instanceof HttpError ? e.code : (e && e.name) || "error");
    failed = failed || e;
  }
  try {
    out.notes = await oldNotes(deps.store || storeFromEnv(env), (deps.now || (() => Date.now()))());
  } catch (e) {
    logLine("refund notes failed", e instanceof HttpError ? e.code : (e && e.name) || "error");
    failed = failed || e;
  }
  try {
    out.waitlist = await wl.waitlistDaily(env, ledger);
  } catch (e) {
    failed = failed || e;   // (waitlistDaily logged it)
  }
  try {
    out.sweep = await sweepDaily(env, { store: deps.store || storeFromEnv(env), ledger, now: deps.now || (() => Date.now()),
      L: limitsFrom(env), ...(deps.page ? { page: deps.page } : {}) });
  } catch (e) {
    failed = failed || e;   // (sweepDaily logged it)
  }
  if (failed) throw failed;   // the Cron Trigger's run shows as failed; tomorrow's run does what is due then
  return out;
}

/**
 * The hourly job (its own Cron Trigger, NOTICE_CRON): first the refunds made at the reseller that wait for a project's end
 * (refund_notes.js), then the deletion notice (notice.js: one mail per project, 72 hours before its deletion); each
 * runs even if the other fails. Between them the free one-page translator's clean-up (onepage.js clean).
 * deps as dailyJob's (+ info, sleep). -> noticeRun's counts
 */
export async function hourlyJob(env, deps = {}) {
  const fetchFn = deps.fetch || ((...a) => fetch(...a));
  const store = deps.store || storeFromEnv(env), ledger = deps.ledger || new Ledger(env, fetchFn), now = deps.now || (() => Date.now());
  let failed = null;
  try {
    await takeNotes(store, ledger, { settle: settleOf(env, store, ledger, now), now });
  } catch (e) {
    logLine("refund notes failed", e instanceof HttpError ? e.code : (e && e.name) || "error");
    failed = e;
  }
  try {
    await onepage.clean(env, { store, ledger, now });
  } catch (e) {
    failed = failed || e;   // (clean logged it)
  }
  const out = await noticeHourly(env, { store, ledger, fetch: fetchFn, now, L: limitsFrom(env), info: deps.info || INFO,
    ...(deps.page ? { page: deps.page } : {}), ...(deps.sleep ? { sleep: deps.sleep } : {}) });
  if (failed) throw failed;   // (the run shows as failed; the next one looks at the notes again)
  return out;
}

/** Which job a Cron Trigger runs: the hourly one by its schedule, the daily one otherwise (as before it came). */
export const jobOf = (cron) => (cron === NOTICE_CRON ? hourlyJob : dailyJob);

const handler = makeApp();
export default {
  fetch: (request, env, ctx) => handler(request, env, ctx),
  scheduled: (controller, env, ctx) => ctx.waitUntil(jobOf(controller && controller.cron)(env)),
};
