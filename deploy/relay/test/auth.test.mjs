// SPDX-License-Identifier: AGPL-3.0-only
// Who may use the relay: an agent request needs a well-formed link token (address or header form); no token, malformed
// tokens and sign-in tokens of any kind are refused before anything else happens. A tab needs a one-time pairing ticket
// the API made for a signed-in page (right origin, the tab protocol); the relay takes no sign-in at all (pairing.test.mjs
// has the ticket's rules; the API's refusals of guests and agent apps: deploy/worker/test/agent_pair.test.mjs). Neither
// the link's secret nor a ticket reaches a tab.
import { test } from "node:test";
import assert from "node:assert/strict";
import { makeWorld, settle, strayToken, RELAY, ISS, SITE, TOOL } from "../testlib/world.mjs";

test("no token -> 401 with a bare Bearer challenge (no sign-in discovery)", async () => {
  const w = await makeWorld();
  const r = await w.agent("", "tools/list");
  assert.equal(r.status, 401);
  assert.equal(r.headers.get("WWW-Authenticate"), "Bearer");
  assert.equal(r.body.jsonrpc, "2.0");
  assert.equal(r.body.id, null);
});

test("an old-style bearer JWT (an agent app's sign-in token) and the page's own token are refused at /mcp", async () => {
  const w = await makeWorld();
  await w.linkedTab();
  const old = await w.signer.sign({ sub: "user-1", aud: RELAY, iss: ISS, exp: w.now() / 1000 + 3600, client_id: "agent-app-1" });
  for (const tok of [old, await w.pageToken()]) {
    const r = await w.agent(tok, "tools/list");
    assert.equal(r.status, 401);
    assert.equal(r.headers.get("WWW-Authenticate"), 'Bearer error="invalid_token"');
    assert.equal(r.body.id, null);
  }
});

test("malformed tokens: 401 in the header form, 404 in the address form; the tab sees nothing", async () => {
  const w = await makeWorld();
  const { tab, link } = await w.linkedTab();
  const [, room, secret] = link.token.split(".");
  const bad = [
    `wtl1.${room}.${secret.slice(1)}`,               // secret one character short
    `wtl1.${room}.${secret}x`,                       // one too long
    `wtl1.${room.toUpperCase()}.${secret}`,          // room not lower-case
    `wtl2.${room}.${secret}`,                        // another version
    `wtl1.${room.slice(2)}.${secret}`,               // short room
    `wtl1.${room}.${secret.slice(0, 42)}=`,          // padding is not base64url
    "wtl1..",
  ];
  for (const t of bad) {
    const h = await w.agent(t, "tools/list");
    assert.equal(h.status, 401, t);
    assert.equal(h.headers.get("WWW-Authenticate"), 'Bearer error="invalid_token"');
    const p = await w.agent(t, "tools/list", {}, { form: "path" });
    assert.equal(p.status, 404, t);
    assert.equal(p.headers.get("WWW-Authenticate"), null);
  }
  for (const pathToken of ["", `${link.token}/extra`, "x"]) {
    const p = await w.agent("", "tools/list", {}, { pathToken });
    assert.equal(p.status, 404, pathToken);
  }
  // another scheme in the header with no token in the address
  for (const auth of [`Basic ${btoa("a:b")}`, "Bearer", `Token ${link.token}`, `Bearer ${link.token} x`]) {
    const r = await w.agent("", "tools/list", {}, { auth });
    assert.equal(r.status, 401, auth);
  }
  assert.equal((await w.agent("", "tools/list", {}, { auth: `bearer ${link.token}` })).status, 200, "scheme name in any case");
  // beside a token in the address, a header of another scheme is ignored
  const ok = await w.agent(link.token, "tools/list", {}, { form: "path", auth: `Basic ${btoa("a:b")}` });
  assert.equal(ok.status, 200);
  assert.equal(tab.calls.length, 2);
});

test("only /mcp, /mcp/<token> and /tab exist; the former sign-in discovery addresses are gone", async () => {
  const w = await makeWorld();
  for (const path of ["/", "/.well-known/anything", "/.well-known/anything/mcp", "/mcpx", "/tab/x"]) {
    const r = await w.handle(new Request(`https://mcp.willtoon.test${path}`), w.env);
    assert.equal(r.status, 404, path);
  }
  assert.equal(w.logs.length, 0, "addresses outside the routes are not logged");
});

test("no sign-in of any kind attaches a tab: the page's own, a guest's, an agent app's, an expired one -> 400, nothing fetched", async () => {
  const w = await makeWorld();
  const toks = [await w.pageToken(), await w.pageToken("user-1", { is_anonymous: true }), await w.pageToken("user-1", { client_id: "agent-app-1" }),
    await w.pageToken("user-1", { exp: w.now() / 1000 - 600 })];
  for (const tok of toks) {
    await assert.rejects(w.tab("user-1", { protocols: ["willtoon-tab.1", `bearer.${tok}`] }), (e) => e.httpStatus === 400);
    // beside a good ticket too: no way back to the old attach
    await assert.rejects(w.tab("user-1", { protocols: ["willtoon-tab.1", `ticket.${await w.ticket()}`, `bearer.${tok}`] }), (e) => e.httpStatus === 400);
    // the page's sign-in where a ticket goes: not a ticket
    await assert.rejects(w.tab("user-1", { protocols: ["willtoon-tab.1", `ticket.${tok}`] }), (e) => e.httpStatus === 401);
  }
  assert.deepEqual(w.fetchLog, [], "the relay asked no sign-in service");
});

test("tab attach: other origins, missing protocol, plain GET refused", async () => {
  const w = await makeWorld();
  await assert.rejects(w.tab("user-1", { origin: "https://evil.test" }), (e) => e.httpStatus === 403);
  await assert.rejects(w.tab("user-1", { origin: "" }), (e) => e.httpStatus === 403);
  await assert.rejects(w.tab("user-1", { protocols: [`ticket.${await w.ticket()}`] }), (e) => e.httpStatus === 400);
  await assert.rejects(w.tab("user-1", { protocols: ["willtoon-tab.1"] }), (e) => e.httpStatus === 400);
  const r = await w.handle(new Request("https://mcp.willtoon.test/tab", { headers: { Origin: SITE } }), w.env);
  assert.equal(r.status, 426);
  const ok = await w.tab();
  assert.equal(ok.role, "exec");
});

test("agent requests: a foreign Origin -> 403; listed origins and no Origin pass", async () => {
  const w = await makeWorld();
  const { link } = await w.linkedTab();
  const r = await w.agent(link.token, "server/discover", {}, { headers: { Origin: "https://evil.test" } });
  assert.equal(r.status, 403);
  w.env.AGENT_ORIGINS = "https://agent.example";
  const r2 = await w.agent(link.token, "server/discover", {}, { headers: { Origin: "https://agent.example" } });
  assert.equal(r2.status, 200);
  assert.equal(r2.headers.get("Access-Control-Allow-Origin"), "https://agent.example");
  assert.equal((await w.agent(link.token, "server/discover")).status, 200);
});

test("neither the link's secret nor the tab's ticket reaches the tab; the call names the link by its id", async () => {
  const w = await makeWorld();
  const tab = await w.tab();
  const link = await tab.addLink();
  await w.agent(link.token, "tools/call", { name: TOOL, arguments: {} });
  await w.agent(link.token, "tools/call", { name: TOOL, arguments: {} }, { form: "path" });
  assert.equal(tab.calls.length, 2);
  for (const c of tab.calls) assert.equal(c.grant, link.lid);
  for (const f of tab.received) {
    assert.ok(!f.includes(link.secret), "link secret in a frame");
    assert.ok(!f.includes(tab.tickets[0].split(".")[2]), "the ticket's secret in a frame");
  }
});

test("the per-address limit (RATE_IP) counts malformed and unknown-link requests, not good ones", async () => {
  const w = await makeWorld();
  const { link } = await w.linkedTab();
  const keys = [];
  let left = 3;
  w.env.RATE_IP = { limit: async ({ key }) => { keys.push(key); return { success: left-- > 0 }; } };
  const ip = { headers: { "CF-Connecting-IP": "203.0.113.9" } };
  assert.equal((await w.agent(link.token, "tools/list", {}, ip)).status, 200);
  assert.equal(keys.length, 0, "a good request is not counted");
  assert.equal((await w.agent("wtl1.bad", "tools/list", {}, ip)).status, 401);
  assert.equal((await w.agent("wtl1.bad", "tools/list", {}, { ...ip, form: "path" })).status, 404);
  assert.equal((await w.agent(strayToken(), "tools/list", {}, ip)).status, 401);
  assert.equal(keys.length, 3);
  const over = await w.agent(strayToken(), "tools/list", {}, ip);
  assert.equal(over.status, 429);
  assert.equal(over.body.error.data.reason, "rate_limited");
  assert.equal((await w.agent("wtl1.bad", "tools/list", {}, ip)).status, 429);
  await settle();
  assert.ok(keys.every((k) => k === "ip:203.0.113.9"));
});

test("the relay's per-address limit keys an IPv6 address by its /64, a ::ffff-mapped one as its IPv4 (netkey.js rateKeyOf)", async () => {
  const w = await makeWorld();
  const keys = [];
  w.env.RATE_IP = { limit: async ({ key }) => { keys.push(key); return { success: true }; } };
  for (const ip of ["2001:db8:3:1::1", "2001:db8:3:1:9::9", "2001:db8:3:2::1", "::ffff:198.51.100.4", "198.51.100.4"])
    assert.equal((await w.agent(strayToken(), "tools/list", {}, { headers: { "CF-Connecting-IP": ip } })).status, 401, ip);
  await settle();
  assert.deepEqual(keys, ["ip:2001:0db8:0003:0001::/64", "ip:2001:0db8:0003:0001::/64", "ip:2001:0db8:0003:0002::/64",
    "ip:198.51.100.4", "ip:198.51.100.4"]);
});
