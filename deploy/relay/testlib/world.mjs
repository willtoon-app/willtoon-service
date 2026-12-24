// SPDX-License-Identifier: AGPL-3.0-only
// A whole relay in memory: the Worker's handler, the TabRoom namespace, the API Worker's pairing (its own code,
// worker/src/agent_pair.js, with a RELAY_PAIR binding that calls the relay's pairTab as the Pairing entrypoint does), a
// fake agent app (POSTs MCP messages like a 2026-07-28 or a legacy client, with a link token in the address or in the
// Authorization header) and fake tabs attached through the handler with one-time tickets, which make the links. A JWKS
// the test signs page tokens with is kept only to show that the relay takes no sign-in at all.
//   const w = await makeWorld();
//   const tab = await w.tab();                             // a signed-in tab of user-1 (a fresh ticket per attach)
//   const t2 = await w.tab("user-2", { exp });             // user-2's tab; exp: its sign-in's end (seconds)
//   const link = await tab.addLink();                      // {token, secret, lid, hash}
//   await w.agent(link.token, "tools/list");               // header form: Authorization: Bearer <token>
//   await w.agent(link.token, "tools/list", {}, { form: "path" });   // address form: POST /mcp/<token>
import "../../worker/testlib/webcrypto.mjs";
import { createHash } from "node:crypto";
import { FakeNamespace } from "./cf.mjs";
import { makeSigner } from "../../worker/testlib/fakes.mjs";
import { clearKeyCache } from "../../worker/src/auth.js";
import { makeRelay, TabRoom, pairTab } from "../src/index.js";
import { pairTicket } from "../../worker/src/agent_pair.js";
import { FakeTab, loadTools, newSecret, linkToken } from "./faketab.mjs";

/** A tool the fake tab knows (the first of mcp/tools.json, or of the stub). */
export const TOOL = loadTools()[0].name;

export const SUPA = "https://proj.supabase.test";
export const ISS = `${SUPA}/auth/v1`;
export const RELAY = "https://mcp.willtoon.test/mcp";
export const SITE = "https://willtoon.test";
export const MODERN = "2026-07-28";

/** The room of a user id, at once (the same value as faketab's roomOf and the relay's). */
export const roomIdOf = (user) => createHash("sha256").update(`willtoon-room.1:${user}`).digest("hex").slice(0, 32);

/** A well-formed token for a user's room whose secret no tab registered. */
export const strayToken = (user = "user-1", secret = newSecret()) => linkToken(roomIdOf(user), secret);

/** A browser-like socket whose upgrade goes through the relay's handler. */
class TestSocket {
  constructor(w, url, protocols, origin) {
    this.l = { open: [], message: [], close: [], error: [] };
    const headers = { Upgrade: "websocket", "Sec-WebSocket-Protocol": protocols.join(", ") };
    if (origin) headers.Origin = origin;
    w.handle(new Request(url.replace(/^ws/, "http"), { headers }), w.env).then((resp) => {
      this.httpStatus = resp.status;
      if (resp.status !== 101) return this._emit("close", { code: 1006, reason: "" });
      this.protocol = resp.headers.get("Sec-WebSocket-Protocol");
      this.end = resp.webSocket;
      this.end.addEventListener("message", (ev) => this._emit("message", ev));
      this.end.addEventListener("close", (ev) => this._emit("close", ev));
      this._emit("open", {});
    });
  }

  addEventListener(t, f) {
    this.l[t].push(f);
  }

  _emit(t, ev) {
    for (const f of this.l[t]) f(ev);
  }

  send(d) {
    this.end.send(d);
  }

  close(code, reason) {
    if (!this.end || this.end.closed) return;
    this.end.close(code, reason);
    this._emit("close", { code, reason });
  }
}

export async function makeWorld({ timeoutMs = 2000 } = {}) {
  clearKeyCache();
  const signer = await makeSigner("ES256", "k1");
  let now = Date.UTC(2026, 10, 24, 8, 0, 0);
  const logs = [];
  const fetchLog = [];
  const fetch = async (url) => {
    fetchLog.push(String(url));
    if (url === `${ISS}/.well-known/jwks.json`) return new Response(JSON.stringify({ keys: [signer.jwk] }), { status: 200 });
    throw new Error("unexpected fetch");
  };
  const env = { SUPABASE_URL: SUPA, ALLOWED_ORIGINS: SITE, CALL_TIMEOUT_MS: String(timeoutMs) };
  env.TABS = new FakeNamespace(TabRoom, env, (room) => { room.now = () => now; });
  const handle = makeRelay({ fetch, now: () => now, log: (l) => logs.push(l) });
  const w = { env, handle, logs, fetchLog, signer, now: () => now };
  w.advance = (s) => { now += s * 1000; };
  w.roomId = roomIdOf;
  w.room = (user = "user-1") => env.TABS.room(roomIdOf(user));
  w.pageToken = (sub = "user-1", extra = {}) =>
    signer.sign({ sub, aud: "authenticated", iss: ISS, exp: now / 1000 + 3600, role: "authenticated", ...extra });
  // the API Worker's service binding to the relay's Pairing entrypoint: RPC arguments are copied (structured clone)
  w.paired = [];   // every {user, exp, hash} the relay was told: all that it receives of a tab's pairing
  w.binding = { pair: async (p) => { w.paired.push(structuredClone(p)); return structuredClone(await pairTab(env, structuredClone(p))); } };
  /** A one-time ticket for `user`'s tab, made as POST /api/agent/pair makes it (agent_pair.js pairTicket). o.exp: the
   *  sign-in's end (seconds; default an hour from now). */
  w.ticket = async (user = "user-1", o = {}) => {
    const cx = { env: { RELAY_PAIR: w.binding }, user, exp: o.exp ?? now / 1000 + 3600, nowS: () => now / 1000 };
    return (await (await pairTicket(cx)).json()).ticket;
  };

  /**
   * One MCP message from the fake agent app. -> {status, headers, text, body (parsed or null)}
   * token: the link token ("" = none). o.form: "header" (default) | "path" | "both"; o.pathToken / o.auth override
   * what goes into the address / the Authorization header (o.auth: the whole header value).
   */
  w.agent = async (token, method, params = {}, o = {}) => {
    const era = o.era || "modern";
    const form = o.form || "header";
    const msg = { jsonrpc: "2.0", method, params: { ...params } };
    if (!o.note) msg.id = o.id ?? 1;
    const headers = { "Content-Type": "application/json", Accept: "application/json, text/event-stream" };
    if (token && form !== "path") headers.Authorization = `Bearer ${token}`;
    if (o.auth !== undefined) headers.Authorization = o.auth;
    if (era === "modern") {
      msg.params._meta = { "io.modelcontextprotocol/protocolVersion": MODERN, "io.modelcontextprotocol/clientCapabilities": {},
        "io.modelcontextprotocol/clientInfo": { name: o.clientName || "Fake agent", version: "0.1" } };
      headers["MCP-Protocol-Version"] = MODERN;
      headers["Mcp-Method"] = method;
      if (method === "tools/call") headers["Mcp-Name"] = params.name;
    } else if (o.legacyVersion) headers["MCP-Protocol-Version"] = o.legacyVersion;
    Object.assign(headers, o.headers || {});
    for (const [k, v] of Object.entries(headers)) if (v === undefined) delete headers[k];
    const inPath = o.pathToken !== undefined ? o.pathToken : token && form !== "header" ? token : null;
    const url = inPath !== null ? `${RELAY}/${inPath}` : RELAY;
    const body = o.raw !== undefined ? o.raw : JSON.stringify(msg);
    const resp = await handle(new Request(url, { method: o.httpMethod || "POST", headers, body: (o.httpMethod || "POST") === "POST" ? body : undefined }), env);
    const text = await resp.text();
    return { status: resp.status, headers: resp.headers, text, body: text ? JSON.parse(text) : null };
  };

  /** A fake tab of `user` attached through the handler with a fresh ticket per attach (o.exp: its sign-in's end;
   *  o.ticket: a ticket or a function giving one instead); resolves when its `welcome` arrived. */
  w.tab = async (user = "user-1", o = {}) => {
    const t = new FakeTab({ url: "https://mcp.willtoon.test/tab", ticket: () => w.ticket(user, o),
      connect: (url, protocols) => new TestSocket(w, url, o.protocols || protocols, o.origin === undefined ? SITE : o.origin), ...o });
    t.opened = t.open();
    await t.opened;
    return t;
  };

  /** A signed-in tab of `user` with one link: -> {tab, link} (link.token is what the agent app presents). */
  w.linkedTab = async (user = "user-1", o = {}) => {
    const tab = await w.tab(user, o);
    return { tab, link: await tab.addLink() };
  };
  return w;
}

/** Let queued socket frames run. */
export const settle = () => new Promise((r) => setTimeout(r, 0));
