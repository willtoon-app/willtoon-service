// SPDX-License-Identifier: AGPL-3.0-only
// A fake Willtoon tab: attaches to the relay exactly as the page will (DESIGN.md §5), makes connection links as the
// page does (DESIGN.md §3: the secret stays in the tab, the relay gets its hash) and answers calls with canned results.
// tools/list answers from <repo>/mcp/tools.json when that file exists, else from a two-tool stub.
// In tests: new FakeTab({url, ticket, connect}) with a connector that drives the relay in memory (ticket: a one-time
// pairing ticket, or a function giving a fresh one for each attach); then `const link = await tab.addLink()` ->
// {token, secret, lid, hash}; the agent presents `link.token`.
// Against a running relay and API (e.g. `wrangler dev` for both, the API's RELAY_PAIR bound to the relay): node
// faketab.mjs <wss://…/tab> <https://<API host>>, the page's access token in the environment variable WILLTOON_TAB_TOKEN
// (never on the command line; it goes to the API only, which answers a ticket). It makes one link, prints its address
// once, and then prints each call's method and tool name only.
import { readFileSync, existsSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";

export const TAB_PROTOCOL = "willtoon-tab.1";
const TOOLS_JSON = fileURLToPath(new URL("../../../mcp/tools.json", import.meta.url));

// ---------------------------------------------------------------- links (the same steps the page takes)
const hex = (bytes) => Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
const sha256Hex = async (text) => hex(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text))));

/** A new link secret: 32 random bytes, base64url without padding (43 characters). */
export function newSecret() {
  const b = crypto.getRandomValues(new Uint8Array(32));
  return btoa(String.fromCharCode(...b)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

/** What the relay learns of a secret: its SHA-256 in hex (64), and the link id = the first 16 hex of it. */
export async function linkHash(secret) {
  const hash = await sha256Hex(secret);
  return { hash, lid: hash.slice(0, 16) };
}

/** The token an agent app presents: wtl1.<room>.<secret>. */
export const linkToken = (room, secret) => `wtl1.${room}.${secret}`;

/** The room of a user id (the API Worker's pairing names it in the ticket; the relay sends it in `welcome`). */
export const roomOf = async (userId) => (await sha256Hex(`willtoon-room.1:${userId}`)).slice(0, 32);

const STUB_TOOLS = [
  { name: "list_lines", description: "The lines of one page of the shared project.",
    inputSchema: { type: "object", properties: { page: { type: "string" } }, required: ["page"] } },
  { name: "set_line", description: "Change the translation of one line.",
    inputSchema: { type: "object", properties: { page: { type: "string" }, unit: { type: "integer" }, text: { type: "string" } },
      required: ["page", "unit", "text"] } },
];

const MCP_TOOL_FIELDS = ["name", "title", "description", "inputSchema", "outputSchema", "annotations", "icons", "_meta"];

/** The tool list: mcp/tools.json (an array, or {tools: [...]}) when present, else the stub. As the tab will: only the
 *  tools offered on the hosted service (`routes` holds "hosted", when the file says), with the MCP Tool fields only. */
export function loadTools(path = TOOLS_JSON) {
  if (!existsSync(path)) return STUB_TOOLS;
  const j = JSON.parse(readFileSync(path, "utf8"));
  const all = Array.isArray(j) ? j : j && Array.isArray(j.tools) ? j.tools : [];
  const tools = all.filter((t) => t && t.name && (!Array.isArray(t.routes) || t.routes.includes("hosted")))
    .map((t) => Object.fromEntries(MCP_TOOL_FIELDS.filter((k) => k in t).map((k) => [k, t[k]])));
  return tools.length ? tools : STUB_TOOLS;
}

/** The canned answer: {result} or {error: {code, message}}. */
export function cannedAnswer(msg, tools) {
  if (msg.method === "tools/list") return { result: { tools } };
  const name = msg.params && msg.params.name;
  if (!tools.some((t) => t.name === name))
    return { error: { code: "unknown_tool", message: "This tool does not exist in Willtoon; nothing was changed." } };
  return { result: { content: [{ type: "text", text: `done: ${name}` }], structuredContent: { tool: name, ok: true } } };
}

export class FakeTab {
  /**
   * @param {{url: string, ticket: string | (() => Promise<string>), connect?: Function, tools?: object[],
   *          onCall?: (msg, tab) => any}} o  onCall returns {result} / {error} / null (no answer) or a promise of one;
   *          default: cannedAnswer for a call of one of this tab's live links, else the tab's `unknown_link` refusal.
   */
  constructor(o) {
    this.url = o.url;
    this.ticket = o.ticket;
    this.tickets = [];   // every ticket this tab attached with (what the relay received of it)
    this.connect = o.connect || ((url, protocols) => new WebSocket(url, protocols));
    this.tools = o.tools || loadTools();
    this.onCall = o.onCall || ((msg) => (this.links.has(msg.grant) ? cannedAnswer(msg, this.tools)
      : { error: { code: "unknown_link", message: "This connection is not one of this tab's links; nothing was changed." } }));
    this.role = null;
    this.room = null;    // from `welcome`
    this.maxLinks = null;
    this.links = new Map();   // lid -> hash: this tab's live links (the page keeps no secret either)
    this.linksOk = [];   // n of every links_ok frame
    this._linkWaiters = [];
    this.calls = [];     // every call frame received
    this.seen = [];      // activity lines
    this.cancels = [];
    this.received = [];  // every raw frame, for searches
    this.closeCode = null;
  }

  /** Attach; resolves with the role from `welcome`, rejects if the socket closes first. Links made before (on an
   *  earlier socket) are registered again right after `welcome`, as the page does after a reconnect. */
  async open() {
    const ticket = typeof this.ticket === "function" ? await this.ticket() : this.ticket;
    this.tickets.push(ticket);
    return new Promise((resolve, reject) => {
      const ws = this.connect(this.url.replace(/^http/, "ws"), [TAB_PROTOCOL, `ticket.${ticket}`]);
      this.ws = ws;
      ws.addEventListener("message", (ev) => {
        const data = typeof ev.data === "string" ? ev.data : String(ev.data);
        this.received.push(data);
        const m = JSON.parse(data);
        if (m.t === "welcome") {
          this.role = m.role;
          this.room = m.room;
          this.maxLinks = m.max_links;
          this.limits = m.limits;
          if (this.links.size) this.sendLinks();
          resolve(m.role);
        } else if (m.t === "links_ok") {
          this.linksOk.push(m.n);
          const w = this._linkWaiters.shift();
          if (w) w.resolve(m.n);
        } else if (m.t === "role") this.role = m.role;
        else if (m.t === "seen") this.seen.push(m);
        else if (m.t === "cancel") this.cancels.push(m.id);
        else if (m.t === "call") this._call(m);
      });
      ws.addEventListener("close", (ev) => {
        this.closeCode = ev.code;
        const err = Object.assign(new Error(`closed ${ev.code}`), { code: ev.code, httpStatus: ws.httpStatus });
        for (const w of this._linkWaiters.splice(0)) w.reject(err);
        reject(err);
      });
    });
  }

  /** Send the whole set of live link hashes (or `hashes`, to test what the relay does with a bad set). Resolves with
   *  the relay's `links_ok` count; rejects if the relay closes the socket instead. */
  sendLinks(hashes = [...this.links.values()]) {
    const p = new Promise((resolve, reject) => this._linkWaiters.push({ resolve, reject }));
    p.catch(() => {});   // a caller that does not wait must not leave an unhandled rejection
    this.send({ t: "links", hashes });
    return p;
  }

  /** Make a link (a fresh secret unless one is given), register its hash, and hand back what the user would copy:
   *  {token, secret, lid, hash}. The tab itself keeps only lid -> hash. Needs `welcome` first (for the room). */
  async addLink(secret = newSecret()) {
    const { hash, lid } = await linkHash(secret);
    this.links.set(lid, hash);
    await this.sendLinks();
    return { token: linkToken(this.room, secret), secret, lid, hash };
  }

  /** ✕ on a link: forget it and register the remaining set (the relay refuses it from the next request on). */
  async removeLink(lid) {
    this.links.delete(lid);
    return this.sendLinks();
  }

  async _call(m) {
    this.calls.push(m);
    const a = await this.onCall(m, this);
    if (!a || this.closeCode !== null) return;
    if (a.error) this.send({ t: "error", id: m.id, code: a.error.code, message: a.error.message });
    else this.send({ t: "result", id: m.id, result: a.result });
  }

  send(obj) {
    this.ws.send(typeof obj === "string" ? obj : JSON.stringify(obj));
  }

  take() {
    this.send({ t: "take" });
  }

  close(code = 1000) {
    this.ws.close(code, "bye");
  }
}

// ---------------------------------------------------------------- command line
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const url = process.argv[2];
  const apiBase = String(process.argv[3] || "").replace(/\/+$/, "");
  const token = process.env.WILLTOON_TAB_TOKEN;
  if (!url || !apiBase || !token) {
    console.error("usage: WILLTOON_TAB_TOKEN=<the page's access token> node faketab.mjs wss://<relay host>/tab https://<API host>");
    process.exit(2);
  }
  // as the page: the sign-in goes to the API only, which answers a one-time ticket for the relay (DESIGN.md §5)
  const ticket = async () => {
    const r = await fetch(`${apiBase}/api/agent/pair`, { method: "POST", headers: { Authorization: `Bearer ${token}` } });
    const j = await r.json().catch(() => ({}));
    if (r.status !== 200 || typeof j.ticket !== "string") throw Object.assign(new Error(`no ticket: ${r.status} ${j.code || ""}`), { code: j.code || r.status });
    return j.ticket;
  };
  const tab = new FakeTab({ url, ticket, onCall: (m, t) => {
    console.log(`call ${m.method} ${(m.params && m.params.name) || ""} (link ${m.grant})`);
    return cannedAnswer(m, t.tools);
  } });
  tab.open().then(async (role) => {
    console.log(`attached as ${role}; tools: ${tab.tools.length}`);
    const link = await tab.addLink();
    const base = url.replace(/^ws/, "http").replace(/\/tab$/, "");
    // shown once, like the page does; this is a test link that ends when this program ends
    console.log(`connection address (works while this program runs): ${base}/mcp/${link.token}`);
  }, (e) => { console.error(`could not attach: ${e.code}`); process.exit(1); });
}
