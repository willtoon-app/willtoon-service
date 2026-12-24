// SPDX-License-Identifier: AGPL-3.0-only
// What a request may cost (DESIGN.md §7, §10): every request is counted against its client address before any work
// (RATE_ADDR: no hash, no body, no room asked), the answers the relay gives without a tab's work are counted per room
// (a start-up burst, then a steady rate), and only /mcp and /mcp/<a well-formed token> answer at all, whatever the
// method.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { makeWorld, settle, strayToken, SITE, TOOL } from "../testlib/world.mjs";
import { LIMITS } from "../src/room.js";
import { SAY } from "../src/mcp.js";

const HOST = "https://mcp.willtoon.test";

/** A stand-in for a Rate Limiting binding: `limit` successes per key, then refusals; every key asked is kept. */
function limiter(limit) {
  const n = new Map();
  const keys = [];
  return { keys, limit: async ({ key }) => {
    keys.push(key);
    n.set(key, (n.get(key) || 0) + 1);
    return { success: n.get(key) <= limit };
  } };
}

/** A body that counts what was pulled from it (nothing is pulled before a read). */
function counted(n, size = 16 * 1024) {
  const s = { pulled: 0 };
  s.body = new ReadableStream({
    pull(c) {
      if (s.pulled >= n) return c.close();
      s.pulled++;
      c.enqueue(new Uint8Array(size).fill(0x20));
    },
  }, { highWaterMark: 0 });
  return s;
}

const tabAttach = (w, ticket, headers = {}) => w.handle(new Request(`${HOST}/tab`, { headers: { Upgrade: "websocket", Origin: SITE,
  "Sec-WebSocket-Protocol": `willtoon-tab.1, ticket.${ticket}`, ...headers } }), w.env);

test("every request counts against its address before any work: over RATE_ADDR -> 429, no body read, no room asked", async () => {
  const w = await makeWorld();
  const { tab, link } = await w.linkedTab();
  const A = { "CF-Connecting-IP": "203.0.113.7" };
  w.env.RATE_ADDR = limiter(4);
  // within the budget: a good call, a made-up link in a room nobody has, a preflight, an address that is no token
  assert.equal((await w.agent(link.token, "tools/call", { name: TOOL, arguments: {} }, { headers: A })).status, 200);
  assert.equal((await w.agent(strayToken("user-r1"), "tools/list", {}, { headers: A })).status, 401);
  assert.equal((await w.handle(new Request(`${HOST}/mcp`, { method: "OPTIONS", headers: { Origin: SITE, ...A } }), w.env)).status, 204);
  assert.equal((await w.agent("", "tools/list", {}, { pathToken: "nonsense", headers: A })).status, 404);
  assert.equal(tab.calls.length, 1);
  const rooms = w.env.TABS.rooms.size;
  // over it: refused first, the same way for every request
  const good = await w.agent(link.token, "tools/call", { name: TOOL, arguments: {} }, { headers: A, id: 7 });
  assert.equal(good.status, 429);
  assert.deepEqual([good.body.id, good.body.error.message, good.body.error.data], [null, SAY.rate_limited, { reason: "rate_limited" }]);
  assert.equal((await w.agent(strayToken("user-r2"), "tools/list", {}, { headers: A })).status, 429);
  assert.equal((await w.agent(link.token, "ping", {}, { headers: A, form: "path" })).status, 429);
  const s = counted(320);
  const big = await w.handle(new Request(`${HOST}/mcp`, { method: "POST", body: s.body, duplex: "half",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${strayToken("user-r3")}`, ...A } }), w.env);
  assert.deepEqual([big.status, s.pulled], [429, 0], "the body is not read");
  assert.equal((await w.handle(new Request(`${HOST}/mcp`, { method: "OPTIONS", headers: { Origin: SITE, ...A } }), w.env)).status, 429);
  // a tab's attach is a request to the room too: refused before its ticket is checked
  assert.equal((await tabAttach(w, await w.ticket(), A)).status, 429);
  assert.equal(w.env.TABS.rooms.size, rooms, "no room was asked");
  assert.equal(tab.calls.length, 1);
  assert.ok(w.env.RATE_ADDR.keys.every((k) => k === "ip:203.0.113.7"));
  // another address has its own budget
  assert.equal((await w.agent(link.token, "tools/call", { name: TOOL, arguments: {} }, { headers: { "CF-Connecting-IP": "198.51.100.20" } })).status, 200);
  // the refusals are logged before a token is read: no room, no size
  const refused = w.logs.filter((l) => / 429 /.test(l));
  assert.equal(refused.length, 6);
  assert.ok(refused.every((l) => /^(mcp (POST|OPTIONS)|tab GET) 429 - in=0 out=\d+$/.test(l)), refused.join("\n"));
});

test("one address with made-up links in ever new rooms: only its budget's worth of rooms is asked, the rest is 429 first", async () => {
  const w = await makeWorld();
  w.env.RATE_ADDR = limiter(10);
  w.env.RATE_IP = limiter(120);
  const A = { "CF-Connecting-IP": "2001:db8:7:1::5" };
  const out = [];
  for (let i = 0; i < 40; i++) out.push((await w.agent(strayToken(`user-rot-${i}`), "tools/list", {}, { headers: A })).status);
  assert.deepEqual(out, [...Array(10).fill(401), ...Array(30).fill(429)]);
  assert.equal(w.env.TABS.rooms.size, 10);
  assert.equal(w.env.RATE_IP.keys.length, 10, "the failure count is asked only for the requests that got to a room");
  // an IPv6 address counts by its /64: another address in it shares the budget
  assert.equal((await w.agent(strayToken("user-rot-x"), "tools/list", {}, { headers: { "CF-Connecting-IP": "2001:db8:7:1:ffff::1" } })).status, 429);
});

test("wrangler.toml binds RATE_ADDR at 60 a minute: one address all day stays under the day's 100,000 requests", () => {
  const toml = readFileSync(new URL("../wrangler.toml", import.meta.url), "utf8");
  const blocks = toml.split("[[ratelimits]]").slice(1).map((b) => ({
    name: /name = "([A-Z_]+)"/.exec(b)?.[1], id: /namespace_id = "(\d+)"/.exec(b)?.[1],
    limit: Number(/limit = (\d+)/.exec(b)?.[1]), period: Number(/period = (\d+)/.exec(b)?.[1]) }));
  const addr = blocks.find((b) => b.name === "RATE_ADDR");
  assert.ok(addr, "RATE_ADDR is bound");
  assert.deepEqual([addr.limit, addr.period], [60, 60]);
  assert.ok(addr.limit * (86400 / addr.period) < 100000);
  assert.ok(blocks.some((b) => b.name === "RATE_IP"));
  assert.equal(new Set(blocks.map((b) => b.id)).size, blocks.length, "one namespace per binding");
});

test("answers without a tab's work are counted per room: a start-up burst, then 10 a minute; tool calls are apart", async () => {
  const w = await makeWorld();
  const { tab, link } = await w.linkedTab();
  const tok = link.token;
  assert.equal(typeof LIMITS.checksBurst, "number");
  const kinds = [
    () => w.agent(tok, "ping"),
    () => w.agent(tok, "server/discover"),
    () => w.agent(tok, "prompts/list"),
    () => w.agent(tok, "prompts/get", { name: "no-such-prompt" }, { headers: { "Mcp-Name": "no-such-prompt" } }),
    () => w.agent(tok, "notifications/initialized", {}, { note: true }),
    () => w.agent(tok, "resources/list"),
    () => w.agent(tok, "initialize", { protocolVersion: "2025-11-25", capabilities: {}, clientInfo: { name: "A", version: "1" } }, { era: "legacy" }),
    () => w.agent(tok, "tools/call", { name: TOOL, arguments: {} }, { note: true }),   // a notification: never reaches the tab
  ];
  for (let i = 0; i < LIMITS.checksBurst; i++) {
    const r = await kinds[i % kinds.length]();
    assert.ok([200, 202, 400, 404].includes(r.status) && r.body?.error?.data?.reason !== "rate_limited", `answer ${i}: ${r.status} ${r.text}`);
  }
  const over = await w.agent(tok, "ping", {}, { id: 41 });
  assert.equal(over.status, 429);
  assert.deepEqual([over.body.id, over.body.error.message, over.body.error.data], [41, SAY.rate_limited, { reason: "rate_limited" }]);
  const note = await w.agent(tok, "notifications/initialized", {}, { note: true });
  assert.deepEqual([note.status, note.body.id], [429, null]);
  assert.equal((await w.agent(tok, "server/discover", {}, { form: "path" })).status, 429);
  // the tab's calls are not counted against it, and it is not counted against them
  assert.equal((await w.agent(tok, "tools/list")).status, 200);
  assert.equal(tab.calls.length, 1);
  assert.equal(w.room().calls.length, 1);
  // refilled as time passes: one every 6 s, at most 10 after a quiet minute
  w.advance(6);
  assert.equal((await w.agent(tok, "ping")).status, 200);
  assert.equal((await w.agent(tok, "ping")).status, 429);
  w.advance(60);
  const after = [];
  for (let i = 0; i < 11; i++) after.push((await w.agent(tok, "ping")).status);
  assert.deepEqual(after, [...Array(LIMITS.checksPerMin).fill(200), 429]);
  // another user's room has its own
  const { link: other } = await w.linkedTab("user-2");
  assert.equal((await w.agent(other.token, "ping")).status, 200);
  assert.equal(w.room().unknown.n, 0, "a known link's answers are not unknown requests");
});

test("a normal agent app's start-up and pings stay inside, three apps at once too (legacy and 2026-07-28)", async () => {
  const w = await makeWorld();
  const { tab, link } = await w.linkedTab();
  const tok = link.token;
  const legacy = async () => {
    const o = { era: "legacy", legacyVersion: "2025-11-25" };
    const seq = [await w.agent(tok, "initialize", { protocolVersion: "2025-11-25", capabilities: {}, clientInfo: { name: "L", version: "1" } }, { era: "legacy" }),
      await w.agent(tok, "notifications/initialized", {}, { ...o, note: true }), await w.agent(tok, "tools/list", {}, o),
      await w.agent(tok, "prompts/list", {}, o), await w.agent(tok, "resources/list", {}, o),
      await w.agent(tok, "resources/templates/list", {}, o), await w.agent(tok, "ping", {}, o)];
    return seq.map((r) => r.status);
  };
  const modern = async () => [await w.agent(tok, "server/discover"), await w.agent(tok, "tools/list"), await w.agent(tok, "prompts/list"),
    await w.agent(tok, "ping")].map((r) => r.status);
  const starts = [...(await legacy()), ...(await legacy()), ...(await modern())];
  assert.ok(!starts.includes(429), starts.join(" "));
  // each app pings every 30 s for ten minutes, and calls a tool now and then
  for (let s = 0; s < 20; s++) {
    w.advance(30);
    for (let a = 0; a < 3; a++) assert.equal((await w.agent(tok, "ping")).status, 200, `ping ${s}.${a}`);
    assert.equal((await w.agent(tok, "tools/call", { name: TOOL, arguments: {} })).status, 200);
  }
  assert.equal(tab.calls.length, 3 + 20);
});

test("no open tab: a known link's answers and no_open_tab come from the same bucket; unknown links use none of it", async () => {
  const w = await makeWorld();
  const { tab, link } = await w.linkedTab();
  const tok = link.token;
  assert.equal(typeof LIMITS.checksBurst, "number");
  tab.close();
  await settle();
  for (let i = 0; i < LIMITS.unknownPerMin; i++) assert.equal((await w.agent(strayToken(), "ping")).status, 401, `stray ${i}`);
  for (let i = 0; i < LIMITS.checksBurst; i++) {
    const r = i % 2 ? await w.agent(tok, "tools/call", { name: TOOL, arguments: {} }) : await w.agent(tok, "ping");
    assert.equal(r.status, 200, `answer ${i}`);
    if (i % 2) assert.equal(r.body.result.content[0].text, SAY.no_open_tab);
  }
  const p = await w.agent(tok, "ping");
  assert.deepEqual([p.status, p.body.error.data.reason], [429, "rate_limited"]);
  const c = await w.agent(tok, "tools/call", { name: TOOL, arguments: {} }, { form: "path" });
  assert.deepEqual([c.status, c.body.error.data.reason], [429, "rate_limited"]);
  w.advance(61);
  assert.equal((await w.agent(tok, "tools/list")).body.error.data.reason, "no_open_tab");
});

test("only /mcp and /mcp/<a well-formed token> answer, whatever the method; anything else under /mcp/ is 404, preflights too", async () => {
  const w = await makeWorld();
  const { tab, link } = await w.linkedTab();
  w.env.RATE_IP = limiter(1000);
  const ask = (path, method) => w.handle(new Request(`${HOST}${path}`, { method, headers: { Origin: SITE, "Access-Control-Request-Method": "POST" } }), w.env);
  // a browser's preflight cannot carry the link's check: answered for /mcp and any well-formed token
  for (const path of ["/mcp", `/mcp/${link.token}`, `/mcp/${strayToken()}`]) {
    const r = await ask(path, "OPTIONS");
    assert.deepEqual([r.status, r.headers.get("Access-Control-Allow-Origin")], [204, SITE], path);
  }
  for (const method of ["GET", "DELETE"]) for (const path of ["/mcp", `/mcp/${link.token}`])
    assert.equal((await ask(path, method)).status, 405, `${method} ${path}`);
  assert.equal(w.env.RATE_IP.keys.length, 0, "nothing so far was a failed attempt");
  const bad = ["/mcp/not-a-token", "/mcp/", `/mcp/${link.token}/x`, `/mcp/${link.token.toUpperCase()}`, "/mcp/wtl1.bad", `/mcp/${link.token}%20`];
  for (const path of bad) for (const method of ["OPTIONS", "GET", "DELETE", "POST"]) {
    const r = await w.handle(new Request(`${HOST}${path}`, { method, headers: { Origin: SITE, "CF-Connecting-IP": "203.0.113.50" } }), w.env);
    assert.equal(r.status, 404, `${method} ${path}`);
    assert.equal(r.headers.get("Access-Control-Allow-Methods"), null);
    assert.equal((await r.json()).error.code, -32600);
  }
  assert.equal(w.env.RATE_IP.keys.length, bad.length * 4, "each one is a failed attempt of its address");
  assert.equal(tab.calls.length, 0);
  assert.equal(w.env.TABS.rooms.size, 1);
  assert.ok(w.logs.every((l) => !l.includes(link.secret) && !l.includes("/mcp")), w.logs.join("\n"));
});
