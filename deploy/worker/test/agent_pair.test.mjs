// SPDX-License-Identifier: AGPL-3.0-only
// POST /api/agent/pair (src/agent_pair.js; deploy/relay/DESIGN.md §5): the agent
// relay used to receive the tab's sign-in, which this API takes for everything. Now the API gives the signed-in page a
// one-time ticket and tells the relay its hash through the service binding RELAY_PAIR; the relay's own code runs here
// in memory (its handler, its TabRoom, its pairTab behind the binding).
// The replay probe: everything the relay received (the binding's arguments, the attach request's headers, the ticket,
// its secret, its hash, the user id, the room) is presented to the API as a sign-in on the routes that start, pay,
// reset the key and delete the account: every answer is 401. The page's own sign-in, the control, works.
// Also: the refusals (guests, agent apps, a sign-in about to end, no binding, a relay that fails), calls made by a
// Cloudflare Worker refused on every signed-in route (CF-Worker), and the safe headers on every answer.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { makeWorld, USER, OTHER, ORIGIN } from "../testlib/world.mjs";
import { FakeNamespace } from "../../relay/testlib/cf.mjs";
import { makeRelay, TabRoom, pairTab } from "../../relay/src/index.js";

const roomOf = (u) => createHash("sha256").update(`willtoon-room.1:${u}`).digest("hex").slice(0, 32);
const sha = (s) => createHash("sha256").update(s).digest("hex");
const TICKET_RE = /^wtp1\.([0-9a-f]{32})\.([A-Za-z0-9_-]{43})$/;

/** A Worker world with the relay behind RELAY_PAIR; `saw` keeps every string the relay received. */
async function withRelay(opts = {}) {
  const relayEnv = { ALLOWED_ORIGINS: ORIGIN, CALL_TIMEOUT_MS: "2000" };
  const saw = [];
  let w = null;
  relayEnv.TABS = new FakeNamespace(TabRoom, relayEnv, (room) => { room.now = () => w.now; });
  // a service binding's RPC: arguments and answer are copied (structured clone), as Cloudflare does
  const binding = { pair: async (p) => { saw.push(JSON.stringify(p)); return structuredClone(await pairTab(relayEnv, structuredClone(p))); } };
  w = await makeWorld({ ...opts, env: { RELAY_PAIR: binding, ...(opts.env || {}) } });
  const relayLogs = [];
  const relay = makeRelay({ log: (l) => relayLogs.push(l) });
  /** The tab's attach as the browser sends it; the relay's answer. */
  w.attach = async (ticket, extra = {}) => {
    const url = "https://mcp.example.test/tab";
    const headers = { Upgrade: "websocket", Origin: ORIGIN, "Sec-WebSocket-Protocol": `willtoon-tab.1, ticket.${ticket}`, ...extra };
    saw.push(url, JSON.stringify(headers));
    return relay(new Request(url, { headers }), relayEnv);
  };
  w.pair = (o = {}) => w.call("POST", "/api/agent/pair", o);
  Object.assign(w, { relayEnv, saw, relayLogs, binding });
  return w;
}

test("a signed-in page gets a one-time ticket; the relay is told {user, exp, hash} only and attaches the tab with it", async () => {
  const w = await withRelay();
  const tok = await w.tokenFor(USER);
  const exp = JSON.parse(Buffer.from(tok.split(".")[1], "base64url").toString()).exp;
  const r = await w.pair({ token: tok });
  assert.equal(r.status, 200);
  assert.deepEqual(Object.keys(r.data).sort(), ["expires_in", "ticket"]);
  assert.equal(r.data.expires_in, 60);
  const m = TICKET_RE.exec(r.data.ticket);
  assert.ok(m, r.data.ticket);
  assert.equal(m[1], roomOf(USER));
  assert.equal(r.headers.get("Cache-Control"), "no-store");
  // what the relay was told: the user id, the sign-in's end, the ticket's hash; never the sign-in or the ticket
  assert.equal(w.saw.length, 1);
  assert.deepEqual(JSON.parse(w.saw[0]), { user: USER, exp, hash: sha(m[2]) });
  for (const part of tok.split(".")) assert.ok(!w.saw[0].includes(part));
  assert.ok(!w.saw[0].includes(m[2]));
  // the tab attaches with it, once
  const a = await w.attach(r.data.ticket);
  assert.equal(a.status, 101);
  const room = w.relayEnv.TABS.room(roomOf(USER));
  assert.equal(room.state.sockets.length, 1);
  assert.equal(room.state.sockets[0].attachment.u, USER);
  assert.equal(room.state.sockets[0].attachment.exp, exp);
  assert.equal((await w.attach(r.data.ticket)).status, 401);
  // a second pairing: a new ticket, a new hash
  const r2 = await w.pair();
  assert.notEqual(r2.data.ticket, r.data.ticket);
  assert.equal((await w.attach(r2.data.ticket)).status, 101);
  // another user's ticket names another room
  const r3 = await w.pair({ user: OTHER });
  assert.equal(TICKET_RE.exec(r3.data.ticket)[1], roomOf(OTHER));
});

test("the replay probe: nothing the relay received opens the API (start, pay, key reset, delete, ...): all 401", async () => {
  const w = await withRelay();
  const tok = await w.tokenFor(USER);
  const tickets = [];
  for (let i = 0; i < 2; i++) {
    const r = await w.pair({ token: tok });
    assert.equal(r.status, 200);
    tickets.push(r.data.ticket);
    assert.equal((await w.attach(r.data.ticket)).status, 101);
  }
  // every string the relay received, and every piece of it
  const pieces = new Set();
  for (const s of w.saw) {
    pieces.add(s);
    for (const v of Object.values(JSON.parse(s.startsWith("{") ? s : "{}"))) {
      pieces.add(String(v));
      for (const p of String(v).split(/[\s,]+/)) { pieces.add(p); if (p.includes(".")) for (const q of p.split(".")) pieces.add(q); }
    }
  }
  for (const t of tickets) { pieces.add(t); pieces.add(`ticket.${t}`); for (const q of t.split(".")) pieces.add(q); }
  pieces.add(roomOf(USER));
  pieces.add(USER);
  for (const p of [...pieces]) if (!p || p.length < 4) pieces.delete(p);
  assert.ok(pieces.size >= 12, `pieces: ${pieces.size}`);
  for (const p of pieces) for (const part of tok.split(".")) assert.ok(!p.includes(part), "the relay received a part of the sign-in");
  const routes = [
    ["GET", "/api/account"], ["GET", "/api/projects"], ["POST", "/api/projects", {}], ["POST", "/api/projects/x0/start", {}],
    ["POST", "/api/projects/x0/edit", {}], ["POST", "/api/pay/polar", {}], ["PUT", "/api/key", {}],
    ["POST", "/api/key/reset", {}], ["POST", "/api/account/delete", {}], ["GET", "/api/keybox"], ["POST", "/api/agent/pair"],
  ];
  const statuses = new Set();
  let n = 0;
  for (const p of pieces) {
    for (const [m, path, body] of routes) {
      const r = await w.call(m, path, { token: p, body });
      statuses.add(r.status);
      assert.equal(r.status, 401, `${m} ${path} with ${p.slice(0, 24)}…: ${r.status} ${JSON.stringify(r.data).slice(0, 80)}`);
      n++;
    }
  }
  assert.deepEqual([...statuses], [401]);
  assert.ok(n >= 12 * routes.length);
  // the control: the page's own sign-in is taken (so the 401s are the probe's, not a broken world)
  assert.equal((await w.call("GET", "/api/projects", { token: tok })).status, 200);
  assert.equal((await w.pair({ token: tok })).status, 200);
});

test("a call made by a Cloudflare Worker (CF-Worker) is refused on every signed-in route, whatever it carries", async () => {
  const w = await withRelay();
  const tok = await w.tokenFor(USER);
  for (const [m, path, body] of [["GET", "/api/projects"], ["POST", "/api/agent/pair"], ["POST", "/api/key/reset", {}], ["POST", "/api/account/delete", {}],
    ["POST", "/api/projects", {}], ["GET", "/api/account"]]) {
    const r = await w.call(m, path, { token: tok, body, headers: { "CF-Worker": "attacker.example" } });
    assert.equal(r.status, 403, `${m} ${path}`);
    assert.equal(r.data.code, "worker_refused");
  }
  assert.equal(w.saw.length, 0, "no pairing was made");
  // without it, the same sign-in works
  assert.equal((await w.pair({ token: tok })).status, 200);
});

test("pairing refusals: a guest, an agent app's sign-in, an expired one, one ending within 30 s, no sign-in", async () => {
  const w = await withRelay();
  const now = Math.floor(w.now / 1000);
  const cases = [
    [await w.tokenFor(USER, { is_anonymous: true }), "signin_guest"],
    [await w.tokenFor(USER, { client_id: "agent-app-1" }), "signin_agent"],
    [await w.tokenFor(USER, { exp: now - 600 }), "signin_invalid"],
    [await w.tokenFor(USER, { exp: now + 20 }), "signin_invalid"],
    ["", "signin_missing"],
  ];
  for (const [token, code] of cases) {
    const r = await w.pair({ token });
    assert.equal(r.status, 401, code);
    assert.equal(r.data.code, code);
  }
  assert.equal(w.saw.length, 0, "the relay was told nothing");
  assert.equal((await w.pair({ token: await w.tokenFor(USER, { exp: now + 31 }) })).status, 200);
});

test("no binding -> 503 agent_unpaired; a relay that fails or answers nonsense -> 503 relay_down; only POST /api/agent/pair", async () => {
  const w = await withRelay();
  delete w.env.RELAY_PAIR;
  let r = await w.pair();
  assert.deepEqual([r.status, r.data.code], [503, "agent_unpaired"]);
  w.env.RELAY_PAIR = { pair: async () => { throw new Error("down"); } };
  r = await w.pair();
  assert.deepEqual([r.status, r.data.code], [503, "relay_down"]);
  for (const bad of [null, {}, { room: "x" }, { room: "A".repeat(32) }, { room: 7 }]) {
    w.env.RELAY_PAIR = { pair: async () => bad };
    r = await w.pair();
    assert.deepEqual([r.status, r.data.code], [503, "relay_down"], JSON.stringify(bad));
  }
  w.env.RELAY_PAIR = w.binding;
  for (const [m, path] of [["GET", "/api/agent/pair"], ["POST", "/api/agent"], ["POST", "/api/agent/pair/x"], ["PUT", "/api/agent/pair"]]) {
    assert.equal((await w.call(m, path)).status, 404, `${m} ${path}`);
  }
  assert.equal((await w.pair()).status, 200);
});

test("headers: every answer carries nosniff, no Referer, HTTPS only; no-store unless the answer set its own", async () => {
  const w = await withRelay();
  const answers = [
    await w.pair(),                                                          // 200
    await w.call("GET", "/api/projects", { token: "" }),                    // 401
    await w.call("GET", "/api/nothing"),                                    // 404
    await w.call("POST", "/api/agent/pair", { headers: { "CF-Worker": "x" } }),   // 403
    await w.call("GET", "/api/info", { token: "" }),                        // 200, no sign-in
    await w.call("GET", "/api/time", { token: "" }),
    await w.call("GET", "/api/projects", { headers: { Origin: "https://evil.example" } }),   // 403 origin
  ];
  const pre = await w.handle(new Request("https://api.example.test/api/projects", { method: "OPTIONS",
    headers: { Origin: ORIGIN, "Access-Control-Request-Method": "POST" } }), w.env);
  answers.push({ status: pre.status, headers: pre.headers });
  for (const a of answers) {
    assert.equal(a.headers.get("X-Content-Type-Options"), "nosniff", String(a.status));
    assert.equal(a.headers.get("Referrer-Policy"), "no-referrer");
    assert.equal(a.headers.get("Strict-Transport-Security"), "max-age=31536000");
    assert.equal(a.headers.get("Cache-Control"), "no-store", String(a.status));
  }
});
