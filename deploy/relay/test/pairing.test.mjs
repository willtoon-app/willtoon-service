// SPDX-License-Identifier: AGPL-3.0-only
// A tab's pairing (DESIGN.md §5): the API Worker makes a one-time ticket for a signed-in
// page and tells the user's room its hash through the Pairing entrypoint (index.js pairTab); the tab attaches with the
// ticket. The relay receives no sign-in: a ticket works once, within its minute and its sign-in, in its own room only;
// whatever else is offered is refused before a socket is made. Every answer but an upgrade carries the safe headers.
import { test } from "node:test";
import assert from "node:assert/strict";
import { makeWorld, settle, roomIdOf, SITE } from "../testlib/world.mjs";
import { pairTab } from "../src/index.js";
import { LIMITS } from "../src/room.js";

const HOST = "https://mcp.willtoon.test";
const attach = (w, offer, headers = {}) => w.handle(new Request(`${HOST}/tab`, { headers: { Upgrade: "websocket", Origin: SITE,
  "Sec-WebSocket-Protocol": `willtoon-tab.1, ${offer}`, ...headers } }), w.env);
const codeOf = async (r) => (await r.json()).code;
function limiter(limit) {
  const n = new Map();
  const keys = [];
  return { keys, limit: async ({ key }) => { keys.push(key); n.set(key, (n.get(key) || 0) + 1); return { success: n.get(key) <= limit }; } };
}

test("a ticket the API made attaches its user's tab in its user's room; the relay was told {user, exp, hash} only", async () => {
  const w = await makeWorld();
  const tab = await w.tab("user-7");
  assert.equal(tab.role, "exec");
  assert.equal(tab.room, roomIdOf("user-7"));
  const [ticket] = tab.tickets;
  assert.match(ticket, /^wtp1\.[0-9a-f]{32}\.[A-Za-z0-9_-]{43}$/);
  assert.equal(ticket.split(".")[1], roomIdOf("user-7"));
  assert.equal(w.paired.length, 1);
  assert.deepEqual(Object.keys(w.paired[0]).sort(), ["exp", "hash", "user"]);
  assert.equal(w.paired[0].user, "user-7");
  assert.match(w.paired[0].hash, /^[0-9a-f]{64}$/);
  assert.ok(!JSON.stringify(w.paired).includes(ticket.split(".")[2]), "the ticket's secret went to the relay's room");
  assert.deepEqual(w.fetchLog, [], "the relay asked no outside service");
  assert.equal(w.room("user-7").tickets.size, 0, "the ticket was used up");
  assert.deepEqual(w.room("user-7").state.storageTouches, []);
  // the log names the room, never the user id
  assert.ok(w.logs.some((l) => l.startsWith(`tab GET 101 ${roomIdOf("user-7")} `)));
  assert.ok(!w.logs.join("\n").includes("user-7"));
});

test("a ticket works once: the same ticket again -> 401 ticket_invalid, no socket", async () => {
  const w = await makeWorld();
  const tab = await w.tab();
  const r = await attach(w, `ticket.${tab.tickets[0]}`);
  assert.equal(r.status, 401);
  assert.equal(await codeOf(r), "ticket_invalid");
  assert.equal(w.room().state.sockets.length, 1, "only the first attach made a socket");
});

test("a ticket is good for LIMITS.ticketMs, and not past its sign-in's end", async () => {
  const w = await makeWorld();
  const late = await w.ticket();
  w.advance(LIMITS.ticketMs / 1000);
  assert.equal((await attach(w, `ticket.${late}`)).status, 401);
  const inTime = await w.ticket();
  w.advance(LIMITS.ticketMs / 1000 - 1);
  assert.equal((await attach(w, `ticket.${inTime}`)).status, 101);
  // a sign-in that ends 40 s from now: a ticket (the API pairs only with more than 30 s left), but not after its end
  const ending = await w.ticket("user-1", { exp: w.now() / 1000 + 40 });
  w.advance(41);
  assert.equal((await attach(w, `ticket.${ending}`)).status, 401);
});

test("malformed, unknown or another room's tickets -> 401; the secret of a ticket opens only its own room", async () => {
  const w = await makeWorld();
  const good = await w.ticket("user-1");
  const [, room, secret] = good.split(".");
  const bad = [
    "", "wtp1", `wtl1.${room}.${secret}`, `wtp1.${room.toUpperCase()}.${secret}`, `wtp1.${room}.${secret}x`, `wtp1.${room}.${secret.slice(1)}`,
    `wtp1.${room}.${"A".repeat(43)}`,                 // well-formed, never made
    `wtp1.${roomIdOf("user-2")}.${secret}`,             // the right secret in another user's room
  ];
  for (const t of bad) {
    const r = await attach(w, `ticket.${t}`);
    assert.equal(r.status, 401, t);
    assert.equal(await codeOf(r), "ticket_invalid");
  }
  assert.equal((await attach(w, `ticket.${good}`)).status, 101, "the good ticket is still there (the wrong room did not use it)");
  assert.deepEqual(w.fetchLog, []);
});

test("the old attach is gone: the page's sign-in offered as a bearer -> 400 with nothing fetched, no room asked", async () => {
  const w = await makeWorld();
  const tok = await w.pageToken();
  const [t1, t2] = [await w.ticket(), await w.ticket()];
  for (const offer of [`bearer.${tok}`, `ticket.${t1}, bearer.${tok}`, `bearer.${tok}, ticket.${t2}`]) {
    const r = await attach(w, offer);
    assert.equal(r.status, 400, offer.slice(0, 20));
    assert.equal(await codeOf(r), "tab_protocol");
  }
  assert.deepEqual(w.fetchLog, []);
  assert.equal(w.room().tickets.size, 2, "the room was not asked: both tickets are still unused");
  assert.equal(w.room().state.sockets.length, 0);
});

test("an evicted room forgets its tickets (memory only): the tab asks the API for a new one", async () => {
  const w = await makeWorld();
  const t = await w.ticket();
  w.env.TABS.evict(roomIdOf("user-1"));
  assert.equal((await attach(w, `ticket.${t}`)).status, 401);
  assert.equal((await w.tab()).role, "exec");
});

test("a room keeps at most LIMITS.ticketsMax tickets: more, and the oldest goes", async () => {
  const w = await makeWorld();
  const ts = [];
  for (let i = 0; i <= LIMITS.ticketsMax; i++) ts.push(await w.ticket());
  assert.equal(w.room().tickets.size, LIMITS.ticketsMax);
  assert.equal((await attach(w, `ticket.${ts[0]}`)).status, 401);
  assert.equal((await attach(w, `ticket.${ts[LIMITS.ticketsMax]}`)).status, 101);
});

test("pairTab takes only a well-formed {user, exp, hash} for a sign-in still running", async () => {
  const w = await makeWorld();
  const hash = "a".repeat(64);
  const exp = w.now() / 1000 + 600;
  assert.deepEqual(await pairTab(w.env, { user: "user-1", exp, hash }), { room: roomIdOf("user-1") });
  for (const p of [null, {}, { user: "", exp, hash }, { user: "a/b", exp, hash }, { user: "x".repeat(65), exp, hash }, { user: "user-1", exp: "soon", hash },
    { user: "user-1", exp: -1, hash }, { user: "user-1", exp, hash: "A".repeat(64) }, { user: "user-1", exp, hash: "a".repeat(63) },
    { user: "user-1", exp: w.now() / 1000 - 1, hash }]) {
    await assert.rejects(pairTab(w.env, p), undefined, JSON.stringify(p));
  }
});

test("bad tickets count as failed attempts of the address (RATE_IP): over it -> 429", async () => {
  const w = await makeWorld();
  w.env.RATE_IP = limiter(2);
  const A = { "CF-Connecting-IP": "203.0.113.9" };
  assert.equal((await attach(w, "ticket.nonsense", A)).status, 401);
  assert.equal((await attach(w, `ticket.wtp1.${roomIdOf("user-1")}.${"B".repeat(43)}`, A)).status, 401);
  const r = await attach(w, "ticket.nonsense", A);
  assert.equal(r.status, 429);
  assert.equal(await codeOf(r), "rate_limited_ticket");
  assert.equal((await attach(w, `ticket.${await w.ticket()}`, A)).status, 101, "a good ticket is not counted");
  assert.deepEqual(w.env.RATE_IP.keys, Array(3).fill("ip:203.0.113.9"));
});

test("every answer but an upgrade: nosniff, no Referer, HTTPS only, no-store (errors included)", async () => {
  const w = await makeWorld();
  const { link } = await w.linkedTab();
  const answers = [
    await w.handle(new Request(`${HOST}/mcp`, { method: "POST", body: "{}" }), w.env),                     // 401
    await w.handle(new Request(`${HOST}/mcp`, { method: "OPTIONS", headers: { Origin: SITE } }), w.env),   // 204
    await w.handle(new Request(`${HOST}/nothing`), w.env),                                                  // 404
    await w.handle(new Request(`${HOST}/tab`, { headers: { Origin: SITE } }), w.env),                       // 426
    await attach(w, "ticket.nonsense"),                                                                    // 401
    await attach(w, "bearer.x.y.z"),                                                                       // 400
  ];
  answers.push((await w.agent(link.token, "tools/list")).headers);
  for (const a of answers) {
    const h = a.headers || a;
    assert.equal(h.get("X-Content-Type-Options"), "nosniff");
    assert.equal(h.get("Referrer-Policy"), "no-referrer");
    assert.equal(h.get("Strict-Transport-Security"), "max-age=31536000");
    assert.equal(h.get("Cache-Control"), "no-store");
  }
  await settle();
});
