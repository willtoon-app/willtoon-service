// SPDX-License-Identifier: AGPL-3.0-only
// TabRoom: one Durable Object per user (its name is the user's room, DESIGN.md §3). The user's open Willtoon tabs attach
// here over WebSockets (Hibernation API) and register the hashes of the connection links they made; the Worker hands
// each agent request here with the hash of the link it came with; the room checks the hash and passes the call to a tab
// that registered it, then waits for its answer.
// Holds in memory only: per call {tab id, method, tool name, link id, timer}; per tab (socket attachment) {tid, role,
// exp, at, u, links: [hashes]}; for at most LIMITS.leftKeepMs after a tab goes, the hashes it had registered (`left`);
// for at most LIMITS.ticketMs, the pairing tickets the API Worker announced (their hash, the user id, the sign-in's end);
// rate counters (times and counts). Never calls ctx.storage; never keeps an argument or a result; never receives a
// link's secret, a ticket's secret or the page's sign-in (DESIGN.md §5, §8).
// With no tab open, only a link the room knows (a hash in `left`) gets `no_open_tab`; any other link gets the same
// `unknown_link` refusal as when a tab is open, so a link that was seen once (even a deleted one) cannot tell whether
// the user has a tab open.

export const TAB_PROTOCOL = "willtoon-tab.1";
export const LIMITS = {
  // calls that reach the tab, per room and minute (sliding); over it the room's own readable answer (a tool error, status
  // 200). Below the per-address budget (RATE_ADDR, 60 a minute, which also counts pings, notifications and the tab's
  // attach), so an agent at this pace hears the room's answer first and its user's tab can still attach
  callsPerMin: 50,
  // answers without a tab's work (the relay's own: initialize, ping, server/discover, prompts, notifications, unknown
  // methods; and no_open_tab), per room: up to 20 at once (an agent app's start-up sends 4-7; a few apps at once fit),
  // then 10 a minute (one every 6 s, refilled as time passes); over it 429
  checksBurst: 20,
  checksPerMin: 10,
  pendingMax: 4,
  callTimeoutMs: 120000,
  tabFrameChars: 8 * 1024 * 1024,
  tabFramesPerMin: 600,
  tabsMax: 4,
  linksMax: 16,          // hashes per tab socket
  unknownPerMin: 10,     // requests with a hash no tab registered, per room and minute; then 429
  // how long the links of a tab that went still get "open your Willtoon tab" instead of `unknown_link`: covers a page
  // reload, a browser restart and adding the address in an agent app just after closing the tab; short, because a link
  // deleted in another browser meanwhile would still get that answer (any links frame clears them at once)
  leftKeepMs: 10 * 60 * 1000,
  // a pairing ticket (DESIGN.md §5): good for one attach within this time after the API Worker made it (the tab uses it
  // at once); at most this many wait per room (more: the oldest goes)
  ticketMs: 60 * 1000,
  ticketsMax: 8,
};
const SAY_MAX = 300;
const CODE_RE = /^[a-z][a-z_]{0,39}$/;
export const HASH_RE = /^[0-9a-f]{64}$/;
const ROOM_RE = /^[0-9a-f]{32}$/;

const jsonResponse = (obj, status = 200) => new Response(JSON.stringify(obj), { status, headers: { "Content-Type": "application/json" } });

/** Equal 64-character hex strings, compared without stopping at the first difference. */
function sameHash(a, b) {
  if (typeof a !== "string" || typeof b !== "string" || a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}

/** Whether a tab registered the hash: every registered hash is compared, whatever the outcome. */
function holds(links, hash) {
  let found = false;
  for (const h of links || []) found = sameHash(h, hash) || found;
  return found;
}

export class TabRoom {
  constructor(state, env) {
    this.state = state;
    this.env = env || {};
    this.now = () => Date.now();
    this.pending = new Map();   // call id -> {tid, method, tool, grant (the link id), timer, resolve}
    this.calls = [];            // times of the last minute's calls
    this.frames = new Map();    // tid -> {start, n}
    this.unknown = { start: 0, n: 0 };   // requests with an unknown hash in the current minute
    this.checks = null;         // {n, at}: what is left of the answers-without-a-tab bucket (full until first used)
    this.left = new Map();      // hash -> until (ms): the links of tabs that went; memory only, lost when the object is evicted
    this.tickets = new Map();   // ticket hash -> {u, exp, until}: announced by the API Worker (pairTab), used up by one attach
    this.timeoutMs = Number(this.env.CALL_TIMEOUT_MS) || LIMITS.callTimeoutMs;
    // keep-alives are answered by Cloudflare without waking the object (no duration billed)
    if (typeof WebSocketRequestResponsePair === "function" && state.setWebSocketAutoResponse)
      state.setWebSocketAutoResponse(new WebSocketRequestResponsePair('{"t":"ping"}', '{"t":"pong"}'));
  }

  async fetch(request) {
    const path = new URL(request.url).pathname;
    if (path === "/tab") return this.attach(request);
    if (path === "/call" && request.method === "POST") return jsonResponse(await this.call(await request.json()));
    if (path === "/pair" && request.method === "POST") return this.pair(await request.json());
    return jsonResponse({ reason: "not_found" }, 404);
  }

  // ---------------------------------------------------------------- tabs
  /** Every open tab with its attachment; a tab whose sign-in has expired is closed here (4401). */
  tabs() {
    const now = this.now();
    const out = [];
    for (const ws of this.state.getWebSockets()) {
      const a = ws.deserializeAttachment();
      if (!a || a.closed) continue;
      if (a.exp * 1000 <= now) {
        this.drop(ws, a, 4401, "sign-in expired", false);   // the caller promotes, if it needs an executor
        continue;
      }
      out.push({ ws, a });
    }
    return out;
  }

  /** The executing tab; if none, the oldest watching tab is promoted. */
  exec() {
    const live = this.tabs();
    const ex = live.find((t) => t.a.role === "exec");
    if (ex || !live.length) return ex || null;
    const oldest = live.sort((x, y) => x.a.at - y.a.at)[0];
    this.setRole(oldest, "exec");
    return oldest;
  }

  setRole(t, role) {
    t.a = { ...t.a, role };
    t.ws.serializeAttachment(t.a);
    this.send(t.ws, { t: "role", role });
  }

  send(ws, obj) {
    try {
      ws.send(JSON.stringify(obj));
      return true;
    } catch (e) {
      return false;
    }
  }

  // ---------------------------------------------------------------- pairing tickets (DESIGN.md §5)
  /** {hash, u, exp} from pairTab (the API Worker's service binding; only the relay's own code, or a Worker of the same
   *  Cloudflare account bound to it, reaches this object: DESIGN.md §11):
   *  kept for LIMITS.ticketMs. A malformed one, or one for a sign-in that has ended, is refused (400). */
  pair(b) {
    const now = this.now();
    const hash = b && typeof b.hash === "string" && HASH_RE.test(b.hash) ? b.hash : "";
    const u = b && typeof b.u === "string" ? b.u.slice(0, 64) : "";
    const exp = Number(b && b.exp) || 0;
    if (!hash || !u || exp * 1000 <= now) return jsonResponse({ ok: false, reason: "bad_pairing" }, 400);
    for (const [h, t] of this.tickets) if (t.until <= now) this.tickets.delete(h);
    while (this.tickets.size >= LIMITS.ticketsMax) this.tickets.delete(this.tickets.keys().next().value);   // the oldest
    this.tickets.set(hash, { u, exp, until: now + LIMITS.ticketMs });
    return jsonResponse({ ok: true });
  }

  /** The ticket of this hash, used up here: -> {u, exp} while within its time and its sign-in; else null. */
  ticketTake(hash) {
    const t = typeof hash === "string" && HASH_RE.test(hash) ? this.tickets.get(hash) : undefined;
    if (!t) return null;
    this.tickets.delete(hash);
    const now = this.now();
    return t.until > now && t.exp * 1000 > now ? { u: t.u, exp: t.exp } : null;
  }

  attach(request) {
    // the Worker passes the ticket's hash and the room it names (only the Worker can reach this object); the user and the
    // sign-in's end come from what the API Worker announced for that hash, never from the tab. An unknown, used or late
    // ticket: refused before any socket is made
    const room = request.headers.get("X-Relay-Room") || "";
    const t = ROOM_RE.test(room) ? this.ticketTake(request.headers.get("X-Relay-Ticket") || "") : null;
    if (!t) return jsonResponse({ reason: "unknown_ticket" }, 401);
    const { exp, u } = t;
    const live = this.tabs();
    const pair = new WebSocketPair();
    const [client, server] = Object.values(pair);
    this.state.acceptWebSocket(server);
    if (live.length >= LIMITS.tabsMax) {
      server.serializeAttachment({ tid: "-", role: "none", exp, at: this.now(), u, links: [], closed: true });
      server.close(4429, "too many tabs");
    } else {
      const a = { tid: crypto.randomUUID(), role: live.some((t) => t.a.role === "exec") ? "watch" : "exec", exp, at: this.now(), u, links: [] };
      server.serializeAttachment(a);
      this.send(server, { t: "welcome", v: 1, role: a.role, room, max_links: LIMITS.linksMax,
        limits: { call_timeout_ms: this.timeoutMs, max_frame_chars: LIMITS.tabFrameChars, calls_per_min: LIMITS.callsPerMin } });
    }
    return new Response(null, { status: 101, webSocket: client, headers: { "Sec-WebSocket-Protocol": TAB_PROTOCOL } });
  }

  /** Close one tab: its hashes leave the socket and stay only in `left` for LIMITS.leftKeepMs, its calls in flight fail
   *  with tab_left; if it was executing, the next tab takes over. */
  drop(ws, a, code, reason, promote = true) {
    const until = this.now() + LIMITS.leftKeepMs;
    for (const h of a.links || []) this.left.set(h, until);
    ws.serializeAttachment({ ...a, links: [], closed: true });
    try {
      if (code) ws.close(code, reason);
    } catch (e) { /* already closed */ }
    this.frames.delete(a.tid);
    console.log(`tab close ${code || "peer"} ${a.u || "-"}`);
    for (const [id, p] of this.pending) if (p.tid === a.tid) this.finish(id, { ok: false, reason: "tab_left" });
    if (promote && a.role === "exec") this.exec();
  }

  webSocketClose(ws) {
    const a = ws.deserializeAttachment();
    if (a && !a.closed) this.drop(ws, a, 0);
  }

  webSocketError(ws) {
    const a = ws.deserializeAttachment();
    if (a && !a.closed) this.drop(ws, a, 1011, "error");
  }

  webSocketMessage(ws, data) {
    const a = ws.deserializeAttachment();
    if (!a || a.closed) return;
    if (typeof data !== "string") return this.drop(ws, a, 1003, "text frames only");
    if (data.length > LIMITS.tabFrameChars) return this.drop(ws, a, 1009, "frame too large");
    const now = this.now();
    const f = this.frames.get(a.tid);
    if (!f || now - f.start >= 60000) this.frames.set(a.tid, { start: now, n: 1 });
    else if (++f.n > LIMITS.tabFramesPerMin) return this.drop(ws, a, 4429, "too many frames");
    let m;
    try {
      m = JSON.parse(data);
    } catch (e) {
      return this.drop(ws, a, 1007, "not JSON");
    }
    if (!m || typeof m !== "object") return this.drop(ws, a, 1007, "not a JSON object");
    if (m.t === "ping") return void this.send(ws, { t: "pong" });
    if (m.t === "links") return this.setLinks(ws, a, m.hashes);
    if (m.t === "take") {
      if (a.role === "exec") return;
      for (const t of this.tabs()) if (t.a.role === "exec") this.setRole(t, "watch");
      return this.setRole({ ws, a }, "exec");
    }
    if (m.t !== "result" && m.t !== "error") return;   // unknown kinds are ignored (newer pages)
    const p = this.pending.get(m.id);
    if (!p || p.tid !== a.tid) return;   // late, cancelled, or not this tab's call
    if (m.t === "result") {
      const good = m.result && typeof m.result === "object" && !Array.isArray(m.result);
      return void this.finish(m.id, good ? { ok: true, result: m.result } : { ok: false, reason: "bad_answer" });
    }
    const code = typeof m.code === "string" && CODE_RE.test(m.code) ? m.code : "tab_refused";
    const say = typeof m.message === "string" && m.message.trim() ? m.message.trim().slice(0, SAY_MAX) : undefined;
    this.finish(m.id, { ok: false, reason: code, say });
  }

  /** A `links` frame: the whole set of this tab's live links (hashes), replacing the set it registered before. Kept in
   *  the socket's attachment only (it survives hibernation, ends with the socket). Anything malformed closes 1007. */
  setLinks(ws, a, hashes) {
    if (!Array.isArray(hashes) || hashes.length > LIMITS.linksMax || !hashes.every((h) => typeof h === "string" && HASH_RE.test(h)))
      return this.drop(ws, a, 1007, "bad links");
    const links = [...new Set(hashes)];
    // a live tab now says which links exist: what the room remembered of tabs that went is dropped (a link deleted
    // meanwhile must not keep the no-tab answer)
    this.left.clear();
    ws.serializeAttachment({ ...a, links });
    this.send(ws, { t: "links_ok", n: links.length });
  }

  /** The hashes of tabs that went, still within LIMITS.leftKeepMs; expired ones are deleted here. */
  knownLeft() {
    const now = this.now();
    for (const [h, until] of this.left) if (until <= now) this.left.delete(h);
    return [...this.left.keys()];
  }

  // ---------------------------------------------------------------- calls
  /** One answer without a tab's work, from the room's bucket (LIMITS.checksBurst, refilled LIMITS.checksPerMin a
   *  minute). -> false when it is empty. Memory only: it starts full again after an eviction. */
  takeCheck() {
    const now = this.now();
    const c = this.checks || { n: LIMITS.checksBurst, at: now };
    const n = Math.min(LIMITS.checksBurst, c.n + (Math.max(0, now - c.at) * LIMITS.checksPerMin) / 60000);
    this.checks = { n: n >= 1 ? n - 1 : n, at: now };
    return n >= 1;
  }

  /**
   * One agent request: {hash, check?, client, method, params}.
   * check: only steps 1-3 of DESIGN.md §4 (for the answers the relay gives itself) -> {ok: true} | refusal.
   * Else -> {ok, result} | {ok: false, reason, say?, limited?}
   * limited: a limit the Worker answers with HTTP 429 (unknown hashes, answers without a tab's work).
   */
  async call(body) {
    const hash = typeof body.hash === "string" && HASH_RE.test(body.hash) ? body.hash : "";
    this.exec();   // promotes a watching tab if the executing one is gone (a tab dropped here goes to `left` first)
    const live = this.tabs();
    const left = this.knownLeft();   // (also deletes the expired ones on every request)
    const limited = () => ({ ok: false, reason: "rate_limited", limited: true });
    // no tab: "open your tab" only for a link a tab registered before it went; any other link is refused exactly as
    // below (the answer must not tell a stranger whether a tab is open). Answered without a tab: from the bucket.
    if (!live.length && holds(left, hash)) return this.takeCheck() ? { ok: false, reason: "no_open_tab" } : limited();
    const holders = live.filter((t) => holds(t.a.links, hash));
    if (!holders.length) {
      const now = this.now();
      if (now - this.unknown.start >= 60000) this.unknown = { start: now, n: 0 };
      this.unknown.n += 1;
      return { ok: false, reason: "unknown_link", limited: this.unknown.n > LIMITS.unknownPerMin };
    }
    if (body.check) return this.takeCheck() ? { ok: true } : limited();

    const now = this.now();
    this.calls = this.calls.filter((t) => now - t < 60000);
    if (this.calls.length >= LIMITS.callsPerMin) return { ok: false, reason: "rate_limited" };
    this.calls.push(now);
    if (this.pending.size >= LIMITS.pendingMax) return { ok: false, reason: "busy" };
    // the executing tab if it holds the link, else the oldest tab that does
    const to = holders.find((t) => t.a.role === "exec") || holders.sort((x, y) => x.a.at - y.a.at)[0];
    const id = crypto.randomUUID();
    const grant = hash.slice(0, 16);   // the link id (lid): what the tab keys its link by
    const { client, method, params } = body;
    const tool = method === "tools/call" && typeof params.name === "string" ? params.name.slice(0, 80) : null;
    const done = new Promise((resolve) => {
      const timer = setTimeout(() => this.finish(id, { ok: false, reason: "timeout" }, true), this.timeoutMs);
      this.pending.set(id, { tid: to.a.tid, method, tool, grant, timer, resolve });
    });
    // the arguments go straight into the frame; nothing of them is kept
    if (!this.send(to.ws, { t: "call", id, grant, client, method, params })) this.finish(id, { ok: false, reason: "tab_left" });
    return done;
  }

  finish(id, outcome, cancel = false) {
    const p = this.pending.get(id);
    if (!p) return;
    this.pending.delete(id);
    clearTimeout(p.timer);
    const live = this.tabs();
    if (cancel) for (const t of live) if (t.a.tid === p.tid) this.send(t.ws, { t: "cancel", id });
    // the other tabs get an activity line: no arguments, no results, no sentence
    for (const t of live) if (t.a.tid !== p.tid)
      this.send(t.ws, { t: "seen", method: p.method, tool: p.tool, grant: p.grant, ok: !!outcome.ok, reason: outcome.ok ? null : outcome.reason });
    p.resolve(outcome);
  }
}
