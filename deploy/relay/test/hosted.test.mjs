// SPDX-License-Identifier: AGPL-3.0-only
// Hosted agent services (DESIGN.md §10, §11 shared addresses): Claude's custom connectors call for every user from Anthropic's
// shared ranges, so there a request with a well-formed token counts, in RATE_ADDR and RATE_IP alike, against that range
// and the token's room, still before the hash, the body and the room; everything else keeps the address key. And the
// room's own call limit sits below the address budget, so an agent at the room's pace hears the room's answer first.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { makeWorld, strayToken, roomIdOf, SITE, TOOL } from "../testlib/world.mjs";
import { LIMITS } from "../src/room.js";
import { SAY } from "../src/mcp.js";
import * as relay from "../src/index.js";

const HOST = "https://mcp.willtoon.test";
const CONNECTOR = "160.79.104.10";   // an address of Anthropic's first connector range (160.79.104.0/21)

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

const call = (w, token, ip, o = {}) => w.agent(token, "tools/call", { name: TOOL, arguments: {} }, { ...o, headers: { "CF-Connecting-IP": ip, ...(o.headers || {}) } });
const fine = (r) => r.status === 200 && r.body?.result && r.body.result.isError === undefined;
const tabAttach = (w, ticket, headers = {}) => w.handle(new Request(`${HOST}/tab`, { headers: { Upgrade: "websocket", Origin: SITE,
  "Sec-WebSocket-Protocol": `willtoon-tab.1, ticket.${ticket}`, ...headers } }), w.env);

test("two users behind one hosted connector address both work: each room has its own budget there", async () => {
  const w = await makeWorld();
  const u1 = await w.linkedTab();
  const u2 = await w.linkedTab("user-2");
  w.env.RATE_ADDR = limiter(60);
  let ok1 = 0, ok2 = 0;
  for (let i = 0; i < 40; i++) if (fine(await call(w, u1.link.token, CONNECTOR))) ok1++;
  for (let i = 0; i < 40; i++) if (fine(await call(w, u2.link.token, CONNECTOR, { form: i % 2 ? "path" : "header" }))) ok2++;
  assert.deepEqual([ok1, ok2], [40, 40]);
  assert.deepEqual([u1.tab.calls.length, u2.tab.calls.length], [40, 40]);
  assert.deepEqual([...new Set(w.env.RATE_ADDR.keys)].sort(),
    [`net:160.79.104.0/21:${roomIdOf("user-1")}`, `net:160.79.104.0/21:${roomIdOf("user-2")}`].sort());
  // any address of the range counts for the range: the connector's next address shares the user's budget
  w.env.RATE_ADDR = limiter(1);
  assert.ok(fine(await call(w, u1.link.token, "160.79.104.10")));
  assert.equal((await call(w, u1.link.token, "160.79.111.254")).status, 429);
  // the same two users behind one ordinary address share it, as before: the second user's work is refused in part
  w.advance(61);
  w.env.RATE_ADDR = limiter(60);
  let other = 0;
  for (let i = 0; i < 40; i++) fine(await call(w, u1.link.token, "192.0.2.10"));
  for (let i = 0; i < 40; i++) if ((await call(w, u2.link.token, "192.0.2.10")).status === 429) other++;
  assert.equal(other, 20);
});

test("from a hosted range the room's budget is still counted before any work; without a well-formed token, the address", async () => {
  const w = await makeWorld();
  const { tab, link } = await w.linkedTab();
  const other = await w.linkedTab("user-2");
  w.env.RATE_ADDR = limiter(2);
  const H = { "CF-Connecting-IP": "153.61.216.77" };   // the second connector range
  assert.ok(fine(await call(w, link.token, H["CF-Connecting-IP"])));
  assert.ok(fine(await call(w, link.token, H["CF-Connecting-IP"], { form: "path" })));
  // over the room's budget there: 429 first, the body not read, no room asked
  const rooms = w.env.TABS.rooms.size;
  let pulled = 0;
  const body = new ReadableStream({ pull(c) { pulled++; c.enqueue(new Uint8Array(16384).fill(0x20)); } }, { highWaterMark: 0 });
  const big = await w.handle(new Request(`${HOST}/mcp/${link.token}`, { method: "POST", body, duplex: "half",
    headers: { "Content-Type": "application/json", ...H } }), w.env);
  assert.deepEqual([big.status, pulled, w.env.TABS.rooms.size, tab.calls.length], [429, 0, rooms, 2]);
  const over = await w.agent(link.token, "ping", {}, { headers: H, id: 5 });
  assert.deepEqual([over.status, over.body.id, over.body.error.data], [429, null, { reason: "rate_limited" }]);
  // another user there is not affected
  assert.ok(fine(await call(w, other.link.token, H["CF-Connecting-IP"])));
  // no well-formed token: the address's key (a malformed one, none, a path and a header that disagree, a tab's attach)
  w.env.RATE_ADDR = limiter(100);
  assert.equal((await w.agent("", "tools/list", {}, { pathToken: "nonsense", headers: H })).status, 404);
  assert.equal((await w.agent("", "tools/list", {}, { headers: H })).status, 401);
  assert.equal((await w.agent(link.token, "tools/list", {}, { form: "path", headers: { ...H, Authorization: `Bearer ${other.link.token}` } })).status, 401);
  assert.equal((await tabAttach(w, await w.ticket(), H)).status, 101);
  assert.deepEqual(w.env.RATE_ADDR.keys, Array(4).fill("ip:153.61.216.77"));
  // a preflight to a well-formed token is keyed by its room there too
  await w.handle(new Request(`${HOST}/mcp/${link.token}`, { method: "OPTIONS", headers: { Origin: SITE, ...H } }), w.env);
  assert.equal(w.env.RATE_ADDR.keys.at(-1), `net:153.61.216.0/21:${roomIdOf("user-1")}`);
  // nothing of the token is in a key but its room
  assert.ok(w.env.RATE_ADDR.keys.every((k) => !k.includes(link.token.split(".")[2])));
});

test("failed attempts from a hosted range count per room: one stale connector does not use up everyone's", async () => {
  const w = await makeWorld();
  const a = await w.linkedTab();
  const b = await w.linkedTab("user-2");
  w.env.RATE_ADDR = limiter(1000);
  w.env.RATE_IP = limiter(5);
  // user 1's connector keeps retrying a deleted link (its room, a secret no tab holds any more)
  const stale = strayToken("user-1");
  const out = [];
  for (let i = 0; i < 6; i++) out.push((await w.agent(stale, "tools/list", {}, { headers: { "CF-Connecting-IP": CONNECTOR } })).status);
  assert.deepEqual(out, [401, 401, 401, 401, 401, 429]);
  // user 2's own mistake there still gets the plain answer, and both users' good links work
  assert.equal((await w.agent(strayToken("user-2"), "tools/list", {}, { headers: { "CF-Connecting-IP": CONNECTOR } })).status, 401);
  assert.ok(fine(await call(w, a.link.token, CONNECTOR)));
  assert.ok(fine(await call(w, b.link.token, CONNECTOR)));
  assert.deepEqual([...new Set(w.env.RATE_IP.keys)].sort(),
    [`net:160.79.104.0/21:${roomIdOf("user-1")}`, `net:160.79.104.0/21:${roomIdOf("user-2")}`].sort());
  // an ordinary address keeps one failure count for all of its rooms
  w.env.RATE_IP = limiter(5);
  for (let i = 0; i < 5; i++)
    assert.equal((await w.agent(strayToken("user-3"), "tools/list", {}, { headers: { "CF-Connecting-IP": "198.51.100.8" } })).status, 401);
  assert.equal((await w.agent(strayToken("user-4"), "tools/list", {}, { headers: { "CF-Connecting-IP": "198.51.100.8" } })).status, 429);
});

test("HOSTED_AGENT_NETS: Anthropic's two connector ranges by default, \"\" for none, IPv4 ranges /16 to /32 only", async () => {
  assert.equal(relay.DEFAULT_HOSTED_AGENT_NETS, "160.79.104.0/21,153.61.216.0/21");
  assert.equal(typeof relay.hostedNets, "function");
  assert.deepEqual(relay.hostedNets(relay.DEFAULT_HOSTED_AGENT_NETS).map((n) => n.name), ["160.79.104.0/21", "153.61.216.0/21"]);
  // a host part is dropped; wide, IPv6, out-of-range and unreadable entries are not read
  assert.deepEqual(relay.hostedNets(" 198.51.100.7/24, 10.0.0.0/8, 2001:db8::/32, 1.2.3.4/33, 300.1.1.1/24, x, 203.0.113.5/32").map((n) => n.name),
    ["198.51.100.0/24", "203.0.113.5/32"]);
  const w = await makeWorld();
  const { link } = await w.linkedTab();
  const room = roomIdOf("user-1");
  const keyFrom = async (ip) => {
    w.env.RATE_ADDR = limiter(100);
    await call(w, link.token, ip);
    return w.env.RATE_ADDR.keys[0];
  };
  // the ranges' edges; the file-download range next to them is not a connector range; an IPv4-mapped address counts
  assert.equal(await keyFrom("160.79.103.255"), "ip:160.79.103.255");
  assert.equal(await keyFrom("160.79.104.0"), `net:160.79.104.0/21:${room}`);
  assert.equal(await keyFrom("160.79.111.255"), `net:160.79.104.0/21:${room}`);
  assert.equal(await keyFrom("160.79.112.0"), "ip:160.79.112.0");
  assert.equal(await keyFrom("153.61.208.9"), "ip:153.61.208.9");
  assert.equal(await keyFrom("153.61.223.255"), `net:153.61.216.0/21:${room}`);
  assert.equal(await keyFrom("::ffff:160.79.104.10"), `net:160.79.104.0/21:${room}`);
  assert.equal(await keyFrom("2001:db8:5:6::1"), "ip:2001:0db8:0005:0006::/64");
  // set: only its ranges; "": none
  w.env.HOSTED_AGENT_NETS = "198.51.100.0/24";
  assert.equal(await keyFrom("198.51.100.200"), `net:198.51.100.0/24:${room}`);
  assert.equal(await keyFrom(CONNECTOR), `ip:${CONNECTOR}`);
  w.env.HOSTED_AGENT_NETS = "";
  assert.equal(await keyFrom(CONNECTOR), `ip:${CONNECTOR}`);
  // wrangler.toml writes the default out
  const toml = readFileSync(new URL("../wrangler.toml", import.meta.url), "utf8");
  assert.equal(/^HOSTED_AGENT_NETS = "([^"]*)"$/m.exec(toml)?.[1], relay.DEFAULT_HOSTED_AGENT_NETS);
});

test("an agent at the room's pace hears the room's own answer before the address limit, and its tab can still attach", async () => {
  const toml = readFileSync(new URL("../wrangler.toml", import.meta.url), "utf8");
  const addrLimit = Number(/name = "RATE_ADDR"[\s\S]*?limit = (\d+)/.exec(toml)?.[1]);
  assert.equal(LIMITS.callsPerMin, 50);
  assert.ok(LIMITS.callsPerMin < addrLimit, `the room's ${LIMITS.callsPerMin} calls below the address's ${addrLimit}`);
  const w = await makeWorld();
  const { tab, link } = await w.linkedTab();
  const A = "203.0.113.9";
  w.env.RATE_ADDR = limiter(addrLimit);
  // two apps' pings, then calls until the first refusal: it is the room's readable one (a tool error, status 200)
  for (let i = 0; i < 2; i++) assert.equal((await w.agent(link.token, "ping", {}, { headers: { "CF-Connecting-IP": A } })).status, 200);
  let first = null, n = 0;
  while (!first) {
    const r = await call(w, link.token, A, { id: 100 + n });
    n++;
    if (!fine(r)) first = r;
  }
  assert.equal(n, LIMITS.callsPerMin + 1);
  assert.deepEqual([first.status, first.body.id, first.body.result.isError, first.body.result.content[0].text], [200, 100 + LIMITS.callsPerMin, true, SAY.rate_limited]);
  assert.equal(tab.calls.length, LIMITS.callsPerMin);
  // the user's tab, on the same address, re-attaches within the minute
  assert.equal((await tabAttach(w, await w.ticket(), { "CF-Connecting-IP": A })).status, 101);
});
