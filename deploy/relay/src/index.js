// SPDX-License-Identifier: AGPL-3.0-only
// The relay Worker (`willtoon-mcp`): the MCP endpoint an agent app adds (`/mcp/<link token>`, or `/mcp` with the token
// in an Authorization header) and the WebSocket a signed-in Willtoon tab attaches with. A link token is made in the
// user's open tab; the Worker hashes its secret at once and hands the call, with the hash only, to the user's TabRoom
// (room.js), which passes it to a tab that registered that hash. DESIGN.md has the whole design.
// The relay never sees the page's sign-in: a tab attaches with a one-time pairing ticket the API Worker made for it
// (POST /api/agent/pair), and the API Worker tells the user's room the ticket's hash through its service binding
// (pairTab below, reached only by the Pairing entrypoint of worker.js). No route of the API takes a ticket.
// Every request to /mcp, /mcp/<token> and /tab is first counted against its client address (RATE_ADDR), before any work;
// from a hosted agent service's network (HOSTED_AGENT_NETS), a request with a well-formed token counts against that
// network and the token's room instead (one budget per user there, not one for all of the service's users).
// Logs: fixed words, method, status, room or user id, sizes. Never a request path under /mcp/, a header, a token, a
// hash, an argument, a result or a sentence from the tab.
import { HttpError, readText } from "../../worker/src/http.js";
import { rateKeyOf, ipNetwork } from "../../worker/src/netkey.js";
import { readMessage, localAnswer, paramsForTab, answerOf, RpcFail, SAY, PROBES, RELAY_ERROR_CODE } from "./mcp.js";
import { TAB_PROTOCOL, HASH_RE } from "./room.js";

export { TabRoom } from "./room.js";

const AGENT_BODY_MAX = 256 * 1024;
const LOGGED_METHODS = new Set(["initialize", "ping", "server/discover", "tools/list", "tools/call", "prompts/list", "prompts/get", "notifications/initialized", "notifications/cancelled"]);
// wtl1.<room: 32 lower-case hex>.<secret: 43 base64url characters> (DESIGN.md §3)
const TOKEN_RE = /^wtl1\.([0-9a-f]{32})\.([A-Za-z0-9_-]{43})$/;
// a tab's pairing ticket (DESIGN.md §5): wtp1.<room: 32 lower-case hex>.<secret: 43 base64url characters>
const TICKET_RE = /^wtp1\.([0-9a-f]{32})\.([A-Za-z0-9_-]{43})$/;
const ROOM_LABEL = "willtoon-room.1:";
const USER_RE = /^[A-Za-z0-9_-]{1,64}$/;   // a user id as the API Worker's sign-in check takes it (worker/src/auth.js)
// on every answer but an upgrade: no type guessing, no Referer, HTTPS only for a year
// (the relay's host is workers.dev, which browsers already keep HTTPS-only: belt and braces); errors are no-store too
const SAFE_HEADERS = { "X-Content-Type-Options": "nosniff", "Referrer-Policy": "no-referrer", "Strict-Transport-Security": "max-age=31536000" };

const list = (s) => String(s || "").split(",").map((x) => x.trim().replace(/\/+$/, "")).filter(Boolean);

function config(env) {
  return { pageOrigins: list(env.ALLOWED_ORIGINS), agentOrigins: list(env.AGENT_ORIGINS) };
}

const json = (obj, status = 200, headers = {}) =>
  new Response(obj === null ? null : JSON.stringify(obj), { status, headers: { ...(obj === null ? {} : { "Content-Type": "application/json" }), "Cache-Control": "no-store", ...headers } });

const rpcError = (status, code, message, headers, id = null, data) =>
  json({ jsonrpc: "2.0", id, error: { code, message, ...(data ? { data } : {}) } }, status, headers);

async function sha256Hex(text) {
  const d = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text)));
  let s = "";
  for (const b of d) s += b.toString(16).padStart(2, "0");
  return s;
}

/** The room of a user id: lower-case hex of the first 16 bytes of SHA-256("willtoon-room.1:" + id). */
export async function roomOf(userId) {
  return (await sha256Hex(ROOM_LABEL + userId)).slice(0, 32);
}

/**
 * A tab's pairing (DESIGN.md §5), for the API Worker only: its service binding reaches the Pairing entrypoint of worker.js,
 * which no address of the relay leads to. The Worker has checked the page's sign-in (POST /api/agent/pair) and made a
 * one-time ticket for the tab; it hands over the user id, the sign-in's end (exp, seconds) and the ticket's SHA-256,
 * never the sign-in or the ticket. The user's room keeps them for its LIMITS.ticketMs; the tab attaches with the ticket.
 * {user, exp, hash} -> {room}; anything malformed, or a room that refuses, throws (the Worker answers 503).
 */
export async function pairTab(env, p) {
  const user = p && typeof p.user === "string" ? p.user : "";
  const exp = Number(p && p.exp);
  const hash = p && typeof p.hash === "string" ? p.hash : "";
  if (!USER_RE.test(user) || !Number.isFinite(exp) || exp <= 0 || !HASH_RE.test(hash)) throw new Error("malformed pairing");
  const room = await roomOf(user);
  const r = await env.TABS.get(env.TABS.idFromName(room)).fetch(new Request("https://room/pair",
    { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ hash, u: user, exp }) }));
  if (r.status !== 200) throw new Error("pairing refused");
  return { room };
}

/** The answer with SAFE_HEADERS (and no-store where none was set); an upgrade (101) goes out as the room made it. */
function withSafeHeaders(resp) {
  if (resp.status === 101) return resp;
  const out = new Response(resp.body, resp);
  for (const [k, v] of Object.entries(SAFE_HEADERS)) out.headers.set(k, v);
  if (!out.headers.has("Cache-Control")) out.headers.set("Cache-Control", "no-store");
  return out;
}

/**
 * The networks hosted agent services call from, shared by all of their users (DESIGN.md §10, §11 shared addresses). The
 * default, when HOSTED_AGENT_NETS is not set: Anthropic's ranges for connectors. Every Claude app's custom connector
 * calls from Anthropic's cloud, IPv4 only (platform.claude.com/docs/en/api/ip-addresses, "Connectors": 160.79.104.0/21
 * or 153.61.216.0/21). HOSTED_AGENT_NETS = "" sets none.
 */
export const DEFAULT_HOSTED_AGENT_NETS = "160.79.104.0/21,153.61.216.0/21";
const ipv4Num = (s) => s.split(".").reduce((n, b) => n * 256 + Number(b), 0);
let netsMemo = { s: null, nets: [] };
/** IPv4 ranges "a.b.c.d/n" from a comma-separated list, n from 16 to 32 (a wider one would give whole access networks
 *  a budget per room); anything else (an IPv6 range, a typo) is not read: its addresses keep their address key. */
export function hostedNets(s) {
  if (netsMemo.s === s) return netsMemo.nets;
  const nets = [];
  for (const part of String(s).split(",")) {
    const m = /^(\d{1,3}(?:\.\d{1,3}){3})\/(\d{1,2})$/.exec(part.trim());
    if (!m || m[1].split(".").some((b) => Number(b) > 255) || Number(m[2]) < 16 || Number(m[2]) > 32) continue;
    const size = 2 ** (32 - Number(m[2]));
    const base = ipv4Num(m[1]) - (ipv4Num(m[1]) % size);
    nets.push({ base, size, name: `${Math.floor(base / 2 ** 24)}.${Math.floor(base / 2 ** 16) % 256}.${Math.floor(base / 256) % 256}.${base % 256}/${m[2]}` });
  }
  netsMemo = { s, nets };
  return nets;
}

/**
 * The rate-limit key of a request (RATE_ADDR and RATE_IP alike): "ip:<address>" (an IPv6 address by its /64, an
 * IPv4-mapped one as its IPv4 address), or, from a network of HOSTED_AGENT_NETS with a well-formed link token,
 * "net:<range>:<the token's room>". The room is not the secret, and nothing is hashed or read for it. -> null without
 * the CF-Connecting-IP header (Cloudflare's edge always sets it).
 */
function rateKey(request, env, room) {
  const ip = request.headers.get("CF-Connecting-IP");
  if (!ip) return null;
  const n = room ? ipNetwork(ip) : null;
  if (n && n.endsWith("/32")) {
    const v = ipv4Num(n.slice(0, -3));
    const net = hostedNets(env.HOSTED_AGENT_NETS ?? DEFAULT_HOSTED_AGENT_NETS).find((x) => v >= x.base && v < x.base + x.size);
    if (net) return `net:${net.name}:${room}`;
  }
  return `ip:${rateKeyOf(ip)}`;
}

/** One count against a rate limit (RATE_ADDR: every request; RATE_IP: failed attempts) under a key of rateKey.
 *  -> false when over it. Without the binding or a key there is no limit. */
async function underLimit(binding, key) {
  if (!key || !binding || typeof binding.limit !== "function") return true;
  return (await binding.limit({ key })).success;
}

/**
 * The link token of an agent request, from the address (/mcp/<token>) or the Authorization header.
 * -> {room, secret, form: "path"|"header"} | {fail: "missing"|"path"|"header"}
 * Both given: they must be the same token. The secret leaves this function only to be hashed.
 */
function linkOf(path, request) {
  const fromPath = path === "/mcp" ? null : path.slice(5);   // after "/mcp/"
  const auth = request.headers.get("Authorization");
  let fromHeader = null;
  if (auth !== null) {
    const m = /^Bearer +(\S+) *$/i.exec(auth);   // the scheme's name is case-insensitive (RFC 9110 §11.1)
    if (m) fromHeader = m[1];
    else if (fromPath === null) return { fail: "header" };   // beside a token in the address, another scheme is ignored
  }
  if (fromPath === null && fromHeader === null) return { fail: "missing" };
  if (fromPath !== null && fromHeader !== null && fromPath !== fromHeader) return { fail: "header" };
  const form = fromPath !== null ? "path" : "header";
  const m = TOKEN_RE.exec(fromPath !== null ? fromPath : fromHeader);
  if (!m) return { fail: form };
  return { room: m[1], secret: m[2], form };
}

export function makeRelay(deps = {}) {
  const log = deps.log || ((line) => console.log(line));

  // ------------------------------------------------------------------ POST /mcp, POST /mcp/<token>
  async function mcpEndpoint(request, env, path, rec) {
    const c = config(env);
    const origin = request.headers.get("Origin");
    const okOrigin = !origin || c.agentOrigins.includes("*") || c.agentOrigins.includes(origin) || c.pageOrigins.includes(origin);
    const cors = origin && okOrigin ? { "Access-Control-Allow-Origin": origin, Vary: "Origin", "Access-Control-Expose-Headers": "WWW-Authenticate" } : {};
    // the link's shape only (no hash, no body): its room keys the counts below from a hosted agent service's network
    const link = linkOf(path, request);
    const key = rateKey(request, env, link.fail ? null : link.room);
    // every request counts against its key (its address; from a hosted network, the network and the token's room) before
    // any work: no hash, no body, no room (DESIGN.md §4 step 0, §10)
    if (!(await underLimit(env.RATE_ADDR, key))) return rpcError(429, RELAY_ERROR_CODE, SAY.rate_limited, cors, null, { reason: "rate_limited" });
    if (!okOrigin) return rpcError(403, -32600, "this origin may not call the relay");
    const tooMany = () => rpcError(429, -32600, "too many requests without a valid connection address; wait a minute", cors);
    const notValid = () => rpcError(404, -32600, "this connection address is not valid; make a new one in your open Willtoon tab", cors);
    // the address: /mcp or /mcp/<a well-formed token>, whatever the method; any other address under /mcp/ is none of the
    // relay's (404, a failed attempt). A preflight cannot carry the link's check: it is answered for a well-formed one.
    if (path !== "/mcp" && !TOKEN_RE.test(path.slice(5))) return (await underLimit(env.RATE_IP, key)) ? notValid() : tooMany();
    if (request.method === "OPTIONS")
      return new Response(null, { status: 204, headers: { ...cors, "Access-Control-Allow-Methods": "POST",
        "Access-Control-Allow-Headers": "Authorization, Content-Type, Accept, MCP-Protocol-Version, Mcp-Method, Mcp-Name", "Access-Control-Max-Age": "600" } });
    if (request.method !== "POST") return rpcError(405, -32600, "send each message as a POST", { ...cors, Allow: "POST" });

    // the link (DESIGN.md §3, §4 step 1): a malformed one is refused before the body is read
    if (link.fail) {
      if (!(await underLimit(env.RATE_IP, key))) return tooMany();
      if (link.fail === "path") return notValid();
      const challenge = { ...cors, "WWW-Authenticate": link.fail === "missing" ? "Bearer" : 'Bearer error="invalid_token"' };
      return rpcError(401, -32600, link.fail === "missing"
        ? "add the connection address made in your open Willtoon tab (Connect an agent)"
        : "this connection token is not valid; make a new one in your open Willtoon tab", challenge);
    }
    rec.user = link.room;
    const hash = await sha256Hex(link.secret);   // the secret goes no further than this line

    // at most AGENT_BODY_MAX bytes: refused from Content-Length, or as soon as a stream without one passes it (the rest
    // is never read; any well-formed token gets this far, before its room is asked)
    let text;
    try {
      text = await readText(request, AGENT_BODY_MAX);
    } catch (e) {
      if (e instanceof HttpError && e.status === 413) return rpcError(413, -32600, "the request is too large", cors);
      throw e;
    }
    rec.in = text.length;

    let m;
    try {
      m = readMessage(text, request.headers);
    } catch (e) {
      if (e instanceof RpcFail) return json(e.body, e.status, cors);
      throw e;
    }
    rec.method = LOGGED_METHODS.has(m.method) ? m.method : "other";   // a method name is the agent's free text

    const room = (body) => env.TABS.get(env.TABS.idFromName(link.room)).fetch(new Request("https://room/call",
      { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) })).then((r) => r.json());
    let ans = localAnswer(m);
    let outcome;
    if (ans) {
      outcome = await room({ hash, check: true });
      // what an agent app sends when the address is added succeeds while no tab is open (DESIGN.md §4); the room says
      // no_open_tab only for a link a tab registered before it went, any other link is refused below as unknown_link
      if (!outcome.ok && outcome.reason === "no_open_tab" && (m.isNote || PROBES.has(m.method))) outcome = { ok: true };
    } else outcome = await room({ hash, client: m.client, method: m.method, params: paramsForTab(m.params) });

    // an unknown link, and every limit the room applies before a tab is asked (unknown hashes, answers without a tab's
    // work: DESIGN.md §7), are HTTP errors for every method; the failure count (the same key) comes after the room here
    if (!outcome.ok && (outcome.reason === "unknown_link" || outcome.limited)) {
      const limited = outcome.limited || !(await underLimit(env.RATE_IP, key));
      const reason = limited ? "rate_limited" : "unknown_link";
      const status = limited ? 429 : link.form === "path" ? 404 : 401;
      const headers = status === 401 ? { ...cors, "WWW-Authenticate": 'Bearer error="invalid_token"' } : cors;
      const body = { jsonrpc: "2.0", id: m.id, error: { code: RELAY_ERROR_CODE, message: SAY[reason], data: { reason } } };
      const out = JSON.stringify(body);
      rec.out = out.length;
      return new Response(out, { status, headers: { "Content-Type": "application/json", "Cache-Control": "no-store", ...headers } });
    }
    if (!ans || !outcome.ok) ans = answerOf(m, outcome);
    const out = ans.body === null ? null : JSON.stringify(ans.body);
    rec.out = out ? out.length : 0;
    return new Response(out, { status: ans.status, headers: { ...(out ? { "Content-Type": "application/json" } : {}), "Cache-Control": "no-store", ...cors } });
  }

  // ------------------------------------------------------------------ GET /tab (WebSocket)
  async function tabEndpoint(request, env, rec) {
    const c = config(env);
    // an attach is a request to the room too: the same per-address count first, before the ticket's check (a tab is a
    // browser: always its address's key)
    const key = rateKey(request, env, null);
    if (!(await underLimit(env.RATE_ADDR, key))) return json({ error: "too many requests; wait a minute", code: "rate_limited" }, 429);
    if (request.method !== "GET" || (request.headers.get("Upgrade") || "").toLowerCase() !== "websocket")
      return json({ error: "open this address as a WebSocket", code: "upgrade_required" }, 426);
    const origin = request.headers.get("Origin") || "";
    if (!c.pageOrigins.includes(origin)) return json({ error: "this origin may not attach a tab", code: "origin_refused" }, 403);
    // a browser WebSocket cannot send Authorization: the pairing ticket rides in the sub-protocol list (DESIGN.md §5).
    // The page's sign-in is never taken here, in any form: an offer of one (the former "bearer.<token>") is refused
    // without being read, with or without a ticket beside it (no way back to the old attach)
    const offered = (request.headers.get("Sec-WebSocket-Protocol") || "").split(",").map((s) => s.trim());
    const offer = offered.find((p) => p.startsWith("ticket."));
    if (!offered.includes(TAB_PROTOCOL) || !offer || offered.some((p) => p.startsWith("bearer.")))
      return json({ error: "attach with the tab protocol and a pairing ticket from the API", code: "tab_protocol" }, 400);
    // a ticket that is malformed, or that the room does not hold (never made, used already, past its minute), is a
    // failed attempt of this address (RATE_IP)
    const refused = async () => ((await underLimit(env.RATE_IP, key))
      ? json({ error: "this pairing ticket is not valid; the tab asks the API for a new one", code: "ticket_invalid" }, 401)
      : json({ error: "too many attempts", code: "rate_limited_ticket" }, 429));
    const m = TICKET_RE.exec(offer.slice(7));
    if (!m) return refused();
    rec.user = m[1];   // the room, as on /mcp: the log never names the user
    const hash = await sha256Hex(m[2]);   // the ticket's secret goes no further than this line
    const stub = env.TABS.get(env.TABS.idFromName(m[1]));
    // a fresh internal request: no header of the browser's reaches the room, only the room's name and the ticket's hash;
    // the room takes the user and the sign-in's end from what the API Worker told it for that hash (pairTab)
    const resp = await stub.fetch(new Request("https://room/tab", { headers: { Upgrade: "websocket", "X-Relay-Room": m[1],
      "X-Relay-Ticket": hash } }));
    if (resp.status === 101) return resp;
    return refused();
  }

  return async function handle(request, env) {
    const path = new URL(request.url).pathname;
    const isMcp = path === "/mcp" || path.startsWith("/mcp/");
    // the route word, never the path: an address under /mcp/ holds a link token
    const rec = { route: isMcp ? "mcp" : path === "/tab" ? "tab" : "other", method: request.method, user: "-", in: 0, out: 0 };
    let resp;
    try {
      if (isMcp) resp = await mcpEndpoint(request, env, path, rec);
      else if (path === "/tab") resp = await tabEndpoint(request, env, rec);
      else resp = json({ error: "no such address", code: "not_found" }, 404);
    } catch (e) {
      // an unexpected fault: its message may quote input, so only its type is logged
      log(`fault ${rec.route} ${(e && e.name) || typeof e}`);
      resp = json({ error: "something went wrong in the relay; try again", code: "server_error" }, 500);
    }
    if (rec.route !== "other") log(`${rec.route} ${rec.method} ${resp.status} ${rec.user} in=${rec.in} out=${rec.out || 0}`);
    return withSafeHeaders(resp);
  };
}

const handler = makeRelay();
export default { fetch: (request, env, ctx) => handler(request, env, ctx) };
