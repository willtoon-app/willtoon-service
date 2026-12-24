// SPDX-License-Identifier: AGPL-3.0-only
// The seller's details of the Korean terms page (web/legal/terms.html, 제15조 in the folded "사업자 정보" box; 전자상거래법
// 제10조): the operator's name, address and phone are in no file the site serves, so no search engine can index them
// from the pages. The page asks GET /api/seller when a person opens the box (web/security.js; the #seller link opens it
// too) and shows the three as plain text.
// The values are Worker secrets (SELLER_NAME, SELLER_ADDRESS, SELLER_PHONE: deploy/RUNBOOK.md W3a,
// deploy/tools/seller_secrets.py), never [vars] of wrangler.toml, never in the repo. The route:
// - answers the page only: a request without an allowed Origin (a crawler, curl, another site) is refused, 403;
// - sends Cache-Control: no-store (no cache keeps the answer) and X-Robots-Tag: noindex, nofollow, noarchive, nosnippet
//   (a search engine that reads it anyway keeps nothing) on every answer of the route, its refusals too;
// - has its own limit per client address (RATE_SELLER of wrangler.toml; unbound: RATE_IP), on top of RATE_IP;
// - answers 503 seller_unset while any of the three is empty: the page then shows the contact address instead;
// - logs nothing (no value in any log line; an unexpected fault logs its type and code location only: http.js).
// GET /api/seller?at=front is the same route for the line at the bottom of the Korean front page and of the app in
// Korean (web/seller_line.js): the law wants these details on a shop's first screen, so nobody has to open anything. It is on
// only while real payments are (payLive below, read from the built info: the same switch as the live packs):
// - not live: {front: false} and no value;
// - live: {front: true, business, name, reg_no, address, phone} (+ the secrets SELLER_BUSINESS, the business name, and
//   SELLER_REG_NO, the business registration number: in no page file but the terms page), or 503 seller_unset while one of
//   the five is empty (the page then shows its link to the terms page's box alone, as before);
// - counted by RATE_IP only: every visit of a Korean page asks once, and many phones share one address.
// The API host's /robots.txt is answered here too: Disallow: / for every crawler. Nothing on this host is for crawling,
// and a crawler that honours robots.txt fetches nothing from it, also when it renders the terms page with its scripts
// (a renderer such as Google's loads no resource robots.txt disallows).
import { err, json, errorResponse } from "./http.js";
import { rateKeyOf } from "./netkey.js";
import { soonOn } from "./soon.js";

export const SELLER_SECRETS = { name: "SELLER_NAME", address: "SELLER_ADDRESS", phone: "SELLER_PHONE" };
export const FRONT_SECRETS = { business: "SELLER_BUSINESS", name: SELLER_SECRETS.name, reg_no: "SELLER_REG_NO",
  address: SELLER_SECRETS.address, phone: SELLER_SECRETS.phone };
export const SELLER_HEADERS = { "Cache-Control": "no-store", "X-Robots-Tag": "noindex, nofollow, noarchive, nosnippet" };
export const ROBOTS_TXT = "User-agent: *\nDisallow: /\n";

/** -> {name, address, phone} from the three secrets (trimmed), or null while any is empty or a YOUR-… placeholder.
 *  `secrets`: FRONT_SECRETS for the five of the front line. */
export function sellerOf(env = {}, secrets = SELLER_SECRETS) {
  const out = {};
  for (const [k, secret] of Object.entries(secrets)) {
    const v = typeof env[secret] === "string" ? env[secret].trim() : "";
    if (!v || /^YOUR-/i.test(v)) return null;
    out[k] = v;
  }
  return out;
}

const filled = (v) => typeof v === "string" && !!v.trim() && !/^YOUR-/i.test(v.trim());
/** a live Polar Checkout Link: https, not on one of Polar's sandbox hosts (sandbox.polar.sh, sandbox-api.polar.sh) */
function liveLink(link) {
  let u;
  try { u = new URL(link.trim()); } catch (e) { return false; }
  return u.protocol === "https:" && !u.hostname.split(".").some((part) => /^sandbox(-|$)/.test(part));
}
/** Are real payments on? From the built info (deploy/worker/build_info.py features.pay): a
 *  live Polar link. The sandbox's packs are not real payments; no pack at all is none. While the site
 *  is "opening soon" (soon.js) nobody but the invited accounts can buy: not on yet, whatever the packs are. */
export function payLive(info) {
  if (soonOn(info)) return false;
  const pay = info && info.features && info.features.pay;
  if (!pay || typeof pay !== "object") return false;
  const packs = (p) => (p && typeof p === "object" && Array.isArray(p.packs) ? p.packs.filter((k) => k && typeof k === "object") : []);
  return packs(pay.polar).some((k) => filled(k.link) && liveLink(k.link));
}

/** Does the page offer any pack, a sandbox one too (web/cloud.js cloudPacks reads the same built info)? While it offers
 *  none nobody can buy a credit; a pack the page may not show counts as one, so in doubt the rules of a sale hold. */
export function onSale(info) {
  const pay = (info && info.features && info.features.pay) || {};
  return !!pay.polar && Array.isArray(pay.polar.packs) && pay.polar.packs.length > 0;
}

/**
 * GET /api/seller. `cors`: the allowed origin's CORS headers (index.js corsHeaders), or null; `perIp`: index.js's
 * RATE_IP count for this address; `info`: the built info (payLive). Every answer carries SELLER_HEADERS (+ the CORS
 * headers when the origin is allowed).
 */
export async function sellerResponse(request, env, cors, ip, perIp, info) {
  let resp;
  try {
    if (request.method !== "GET") throw err(405, "method", "send a GET");
    // from the page only: a browser names its origin on this cross-origin request; a crawler or a script sends none
    if (!cors) throw err(403, "origin_refused", "this origin may not call the service");
    if (perIp) await perIp();
    if (new URL(request.url).searchParams.get("at") === "front") return withSellerHeaders(json(frontOf(env, info), 200), cors);
    const lim = env.RATE_SELLER || env.RATE_IP;
    if (lim && typeof lim.limit === "function") {
      const { success } = await lim.limit({ key: `seller:${rateKeyOf(ip)}` });   // (an IPv6 /64 is one key)
      if (!success) throw err(429, "rate_limited_seller", "too many requests for the seller's details; wait a minute and try again");
    }
    const s = sellerOf(env);
    if (!s) throw unset();
    resp = json(s, 200);
  } catch (e) {
    resp = errorResponse(e, "GET /api/seller");
  }
  return withSellerHeaders(resp, cors);
}
const unset = () => err(503, "seller_unset", "the seller's details are not set up yet; please ask through the contact address");
function withSellerHeaders(resp, cors) {
  for (const [k, v] of Object.entries({ ...SELLER_HEADERS, ...(cors || {}) })) resp.headers.set(k, v);
  return resp;
}
/** the front line's answer: {front: false} until real payments are on, then the five values (503 while one is empty) */
function frontOf(env, info) {
  if (!payLive(info)) return { front: false };
  const s = sellerOf(env, FRONT_SECRETS);
  if (!s) throw unset();
  return { front: true, ...s };
}

/** GET / HEAD /robots.txt of the API host: no crawler reads any of it. */
export function robotsResponse(request) {
  if (request.method !== "GET" && request.method !== "HEAD") return errorResponse(err(405, "method", "send a GET"));
  return new Response(request.method === "HEAD" ? null : ROBOTS_TXT, { status: 200, headers: {
    "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "public, max-age=3600", "X-Content-Type-Options": "nosniff" } });
}
