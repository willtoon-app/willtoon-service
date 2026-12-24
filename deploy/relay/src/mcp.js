// SPDX-License-Identifier: AGPL-3.0-only
// The MCP side of the relay: read one JSON-RPC message from an agent app, check it against the transport's rules, answer
// what needs no tab (initialize, ping, server/discover, notifications), and shape the tab's answers and the refusals.
// Spec: MCP 2026-07-28 (stateless, per-request `_meta`, mirrored headers) and, for agent apps that still speak them, the
// legacy revisions with an `initialize` handshake (served without a session). DESIGN.md §2, §4.

import { makePrompts, PromptError } from "../../../mcp/prompts.mjs";
import { PROMPTS } from "./prompts_list.js";   // mcp/prompts.json, copied by tools/sync_mcp.py

export const MODERN = "2026-07-28";
export const VERSIONS = [MODERN, "2025-11-25", "2025-06-18", "2025-03-26"];
export const SERVER_INFO = { name: "willtoon-mcp", version: "1" };
const K_VERSION = "io.modelcontextprotocol/protocolVersion";
const K_CLIENT = "io.modelcontextprotocol/clientInfo";
const K_SERVER = "io.modelcontextprotocol/serverInfo";
const RELAY_ERROR = -31000;   // outside the ranges JSON-RPC and MCP reserve
const FORWARDED = new Set(["tools/list", "tools/call"]);
/** What an agent app sends when the address is added: answered with a well-formed link even while no tab is open
 *  (DESIGN.md §4). Notifications count too: an app sends `notifications/initialized` right after `initialize`. */
export const PROBES = new Set(["initialize", "ping", "server/discover", "prompts/list"]);
// Ready-made requests an agent app shows its user ("Do my marked lines"): fixed text plus the arguments the app sends
// (one short line each, mcp/prompts.mjs). The relay answers them itself: no tab is asked, nothing of the user's is
// read, and nothing is kept.
const prompts = makePrompts(PROMPTS, "hosted");
const CAPABILITIES = { tools: {}, prompts: {} };
const NAMED = { "tools/call": "name", "resources/read": "uri", "prompts/get": "name" };

const INSTRUCTIONS =
  "Willtoon's tools run in the user's open Willtoon browser tab, which holds the keys and shows every call. " +
  "When a call is refused, show the user the sentence it gives, word for word. Nothing is changed by a refused call. " +
  "Every call that letters pages is one paid fix with a fixed setup, its price shown to the user in the tab before it runs " +
  "(the first 3 added text boxes of a page are free). So look at all pages first and change nothing while you read; then " +
  "send everything in as few calls as you can: new texts of all pages in one hand_in_translations call, and a page that " +
  "needs more than new texts (keep, source, size, font, frame) with all its changes in one apply_page_edits call. Look at " +
  "the result once and send all corrections together too; never send a line or a page as soon as you have it. One word or " +
  "name on many pages is one replace_in_project or set_name call. undo and redo are free.";

// The sentences an agent must show its user (DESIGN.md §4). Fixed words: no content ever goes into them.
export const SAY = {
  no_open_tab: "Open Willtoon in a browser tab so your agent can work; nothing was changed.",
  tab_left: "Your Willtoon tab closed while this was running; look at the tab's activity list to see what was done before you try again.",
  timeout: "Your Willtoon tab did not answer in time; look at the tab's activity list to see what was done before you try again.",
  rate_limited: "Your agent sent too many requests in a short time; wait a minute and try again. Nothing was changed.",
  busy: "Your Willtoon tab is still working on earlier requests; wait for them to finish and try again. Nothing was changed.",
  bad_answer: "Your Willtoon tab sent an answer the relay could not pass on; look at the tab to see what was done.",
  unknown_link: "This connection address is not known to your open Willtoon tab. Open Willtoon in the browser where you made it, or make a new address there. Nothing was changed.",
};

export const RELAY_ERROR_CODE = RELAY_ERROR;

/** A refusal at the transport level: HTTP status + a JSON-RPC error. */
export class RpcFail extends Error {
  constructor(status, id, code, message, data) {
    super(message);
    this.status = status;
    this.body = { jsonrpc: "2.0", id: id === undefined ? null : id, error: { code, message, ...(data ? { data } : {}) } };
  }
}

const isId = (v) => typeof v === "string" || (typeof v === "number" && Number.isFinite(v));
const isObj = (v) => !!v && typeof v === "object" && !Array.isArray(v);

/** A header value in the spec's Base64 sentinel form `=?base64?…?=` is decoded before it is compared. */
function headerValue(v) {
  const m = /^=\?base64\?([A-Za-z0-9+/=]*)\?=$/.exec(v || "");
  if (!m) return v;
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(Uint8Array.from(atob(m[1]), (c) => c.charCodeAt(0)));
  } catch (e) {
    return null;
  }
}

/**
 * Parse and check one POSTed message. -> {id, isNote, method, params, modern, version, client}
 * Throws RpcFail for anything the transport rules refuse.
 */
export function readMessage(text, headers) {
  let msg;
  try {
    msg = JSON.parse(text);
  } catch (e) {
    throw new RpcFail(400, null, -32700, "Parse error");
  }
  if (Array.isArray(msg)) throw new RpcFail(400, null, -32600, "Invalid Request: send one message per POST, not a batch");
  // a client sends requests and notifications only, never a response
  if (!isObj(msg) || msg.jsonrpc !== "2.0" || typeof msg.method !== "string")
    throw new RpcFail(400, isObj(msg) && isId(msg.id) ? msg.id : null, -32600, "Invalid Request");
  const isNote = !("id" in msg);
  if (!isNote && !isId(msg.id)) throw new RpcFail(400, null, -32600, "Invalid Request: bad id");
  const id = isNote ? null : msg.id;
  if (msg.params !== undefined && !isObj(msg.params)) throw new RpcFail(400, id, -32602, "Invalid params");
  const params = msg.params || {};
  const meta = isObj(params._meta) ? params._meta : {};
  const hVersion = headers.get("MCP-Protocol-Version");
  const metaVersion = meta[K_VERSION];
  const mismatch = (what) => new RpcFail(400, id, -32020, `Header mismatch: ${what}`);

  if (metaVersion !== undefined || hVersion === MODERN) {
    // 2026-07-28: the body is the truth, the headers must say the same (Server Validation)
    if (typeof metaVersion !== "string") throw mismatch("the body's _meta carries no protocol version");
    if (!hVersion) throw mismatch("MCP-Protocol-Version header missing");
    if (hVersion !== metaVersion) throw mismatch("MCP-Protocol-Version header does not match the body");
    if (!VERSIONS.includes(metaVersion))
      throw new RpcFail(400, id, -32022, "Unsupported protocol version", { supported: VERSIONS, requested: metaVersion });
    if (!isNote) {
      if (headers.get("Mcp-Method") !== msg.method) throw mismatch("Mcp-Method header missing or does not match the body");
      const field = NAMED[msg.method];
      if (field) {
        const h = headers.get("Mcp-Name");
        if (h === null) throw mismatch("Mcp-Name header missing");
        if (headerValue(h) !== params[field]) throw mismatch("Mcp-Name header does not match the body");
      }
    }
    const ci = isObj(meta[K_CLIENT]) ? meta[K_CLIENT] : {};
    return { id, isNote, method: msg.method, params, modern: true, version: metaVersion, client: clientOf(ci) };
  }
  // legacy (initialize-based) revisions: no mirrored headers to check; the version header, when sent, must be known
  if (hVersion && !VERSIONS.includes(hVersion))
    throw new RpcFail(400, id, -32022, "Unsupported protocol version", { supported: VERSIONS, requested: hVersion });
  const ci = msg.method === "initialize" && isObj(params.clientInfo) ? params.clientInfo : {};
  return { id, isNote, method: msg.method, params, modern: false, version: hVersion || "2025-03-26", client: clientOf(ci) };
}

/** The agent app's self-reported name and version, cut short (for the tab's display only). */
function clientOf(ci) {
  const s = (v) => (typeof v === "string" ? v.slice(0, 80) : "");
  return { name: s(ci.name), version: s(ci.version) };
}

const ok = (m, result) => ({ status: 200, body: { jsonrpc: "2.0", id: m.id, result: m.modern ? { resultType: "complete", ...result } : result } });

/**
 * The answer to a message that needs no tab, or null when it goes to the tab.
 * -> {status, body} (body null = 202 with no body)
 */
export function localAnswer(m) {
  if (m.isNote) return { status: 202, body: null };   // notifications/initialized, notifications/cancelled …
  if (FORWARDED.has(m.method)) return null;
  if (m.method === "ping") return ok(m, {});
  if (m.method === "server/discover")
    return ok(m, { supportedVersions: VERSIONS, capabilities: CAPABILITIES, _meta: { [K_SERVER]: SERVER_INFO }, instructions: INSTRUCTIONS });
  if (m.method === "initialize" && !m.modern) {
    const asked = m.params.protocolVersion;
    const version = VERSIONS.includes(asked) && asked !== MODERN ? asked : VERSIONS[1];
    return ok(m, { protocolVersion: version, capabilities: CAPABILITIES, serverInfo: SERVER_INFO, instructions: INSTRUCTIONS });
  }
  if (m.method === "prompts/list") {
    const c = m.params.cursor;
    if (c !== undefined && c !== null && c !== "") return { status: 400, body: { jsonrpc: "2.0", id: m.id, error: { code: -32602, message: "unknown cursor" } } };
    return ok(m, { prompts: prompts.list() });
  }
  if (m.method === "prompts/get") {
    try {
      return ok(m, prompts.get(m.params.name, m.params.arguments));
    } catch (e) {
      if (!(e instanceof PromptError)) throw e;
      return { status: 400, body: { jsonrpc: "2.0", id: m.id, error: { code: -32602, message: e.message } } };
    }
  }
  // 2026-07-28: an unknown method is a 404 with -32601; the legacy revisions answered it with status 200
  return { status: m.modern ? 404 : 200, body: { jsonrpc: "2.0", id: m.id, error: { code: -32601, message: "Method not found" } } };
}

/** The params handed to the tab: what the agent sent, without the transport's `_meta`. */
export function paramsForTab(params) {
  const { _meta, ...rest } = params;
  return rest;
}

/** The room's outcome -> the JSON-RPC answer. A refusal of tools/call is a tool result the model reads (isError). */
export function answerOf(m, outcome) {
  if (outcome.ok) return ok(m, outcome.result);
  const sentence = outcome.say || SAY[outcome.reason] || SAY.bad_answer;
  if (m.method === "tools/call") return ok(m, { content: [{ type: "text", text: sentence }], isError: true });
  return { status: 200, body: { jsonrpc: "2.0", id: m.id, error: { code: RELAY_ERROR, message: sentence, data: { reason: outcome.reason } } } };
}
