// SPDX-License-Identifier: AGPL-3.0-only
// Whole sessions: fake agent app ↔ relay ↔ fake tab, in the 2026-07-28 shape and in the legacy initialize shape; the
// refusals an agent gets when no tab is open, when the tab leaves mid-call or does not answer; one user's calls never
// reach another user's tab; executing / watching tabs.
import { test } from "node:test";
import assert from "node:assert/strict";
import { makeWorld, settle, roomIdOf, MODERN, TOOL } from "../testlib/world.mjs";
import { loadTools, linkToken } from "../testlib/faketab.mjs";
import { SAY } from "../src/mcp.js";

test("2026-07-28 session: discover, tools/list and tools/call go through the tab and back", async () => {
  const w = await makeWorld();
  const { tab, link } = await w.linkedTab();
  assert.equal(tab.role, "exec");
  const tok = link.token;

  const d = await w.agent(tok, "server/discover");
  assert.equal(d.status, 200);
  assert.ok(d.body.result.supportedVersions.includes(MODERN));
  assert.deepEqual(d.body.result.capabilities, { tools: {}, prompts: {} });
  assert.equal(d.body.result.resultType, "complete");
  assert.equal(tab.calls.length, 0, "discover is answered by the relay");

  const l = await w.agent(tok, "tools/list", {}, { id: 2 });
  assert.equal(l.status, 200);
  assert.equal(l.body.id, 2);
  assert.deepEqual(l.body.result.tools.map((t) => t.name), loadTools().map((t) => t.name));
  assert.equal(l.body.result.resultType, "complete");

  const c = await w.agent(tok, "tools/call", { name: loadTools()[0].name, arguments: { page: "001" } }, { id: "c3" });
  assert.equal(c.status, 200);
  assert.equal(c.body.id, "c3");
  assert.equal(c.body.result.isError, undefined);
  assert.equal(c.body.result.structuredContent.ok, true);

  // what the tab got: the link id, the app's own name, the params without _meta
  const call = tab.calls.at(-1);
  assert.equal(call.grant, link.lid);
  assert.deepEqual(call.client, { name: "Fake agent", version: "0.1" });
  assert.deepEqual(call.params, { name: loadTools()[0].name, arguments: { page: "001" } });
  assert.equal(c.headers.get("Mcp-Session-Id"), null);
});

test("legacy session (initialize, no session id): served statelessly", async () => {
  const w = await makeWorld();
  const { link } = await w.linkedTab();
  const tok = link.token;
  const i = await w.agent(tok, "initialize", { protocolVersion: "2025-11-25", capabilities: {}, clientInfo: { name: "Old agent", version: "1" } }, { era: "legacy" });
  assert.equal(i.status, 200);
  assert.equal(i.body.result.protocolVersion, "2025-11-25");
  assert.equal(i.body.result.resultType, undefined);
  assert.equal(i.headers.get("Mcp-Session-Id"), null);
  const n = await w.agent(tok, "notifications/initialized", {}, { era: "legacy", note: true, legacyVersion: "2025-11-25" });
  assert.equal(n.status, 202);
  assert.equal(n.text, "");
  const p = await w.agent(tok, "ping", {}, { era: "legacy", legacyVersion: "2025-11-25" });
  assert.deepEqual(p.body.result, {});
  const l = await w.agent(tok, "tools/list", {}, { era: "legacy", legacyVersion: "2025-11-25" });
  assert.ok(l.body.result.tools.length >= 2);
  const u = await w.agent(tok, "resources/list", {}, { era: "legacy", legacyVersion: "2025-11-25" });
  assert.equal(u.status, 200);
  assert.equal(u.body.error.code, -32601);
  // an initialize asking for a revision the relay does not know gets the newest legacy one
  const i2 = await w.agent(tok, "initialize", { protocolVersion: "2024-11-05", capabilities: {} }, { era: "legacy" });
  assert.equal(i2.body.result.protocolVersion, "2025-11-25");
});

test("no open tab: every forwarded call is refused with the sentence; nothing waits", async () => {
  const w = await makeWorld();
  const { tab, link } = await w.linkedTab();
  tab.close();
  await settle();
  const tok = link.token;
  const c = await w.agent(tok, "tools/call", { name: TOOL, arguments: { page: "001", unit: 1, text: "x" } });
  assert.equal(c.status, 200);
  assert.equal(c.body.result.isError, true);
  assert.equal(c.body.result.content[0].text, SAY.no_open_tab);
  assert.match(SAY.no_open_tab, /Open Willtoon in a browser tab so your agent can work; nothing was changed\./);
  const l = await w.agent(tok, "tools/list");
  assert.equal(l.body.error.code, -31000);
  assert.equal(l.body.error.message, SAY.no_open_tab);
  assert.equal(l.body.error.data.reason, "no_open_tab");
  assert.equal(w.room().pending.size, 0);
  // discover still works without a tab (it needs none)
  assert.equal((await w.agent(tok, "server/discover")).status, 200);
});

test("the tab leaves mid-call: the agent gets tab_left at once", async () => {
  const w = await makeWorld({ timeoutMs: 60000 });
  const { tab, link } = await w.linkedTab("user-1", { onCall: (m, t) => { t.close(1001); return null; } });
  const c = await w.agent(link.token, "tools/call", { name: TOOL, arguments: {} });
  assert.equal(c.body.result.isError, true);
  assert.equal(c.body.result.content[0].text, SAY.tab_left);
  assert.equal(tab.calls.length, 1);
  assert.equal(w.room().pending.size, 0);
  // and the next call finds no tab
  const c2 = await w.agent(link.token, "tools/call", { name: TOOL, arguments: {} });
  assert.equal(c2.body.result.content[0].text, SAY.no_open_tab);
});

test("the tab does not answer: timeout, a cancel frame to the tab, a late answer is dropped", async () => {
  const w = await makeWorld({ timeoutMs: 30 });
  let late;
  const { tab, link } = await w.linkedTab("user-1", { onCall: (m) => { late = m.id; return null; } });
  const c = await w.agent(link.token, "tools/call", { name: TOOL, arguments: {} });
  assert.equal(c.body.result.content[0].text, SAY.timeout);
  await settle();
  assert.deepEqual(tab.cancels, [late]);
  tab.send({ t: "result", id: late, result: { content: [] } });
  await settle();
  assert.equal(w.room().pending.size, 0);
});

test("the tab refuses with its own sentence (e.g. paused); the code and sentence reach the agent", async () => {
  const w = await makeWorld();
  const { link } = await w.linkedTab("user-1", { onCall: () => ({ error: { code: "paused", message: "Your Willtoon tab is paused; nothing was changed." } }) });
  const c = await w.agent(link.token, "tools/call", { name: TOOL, arguments: {} });
  assert.equal(c.body.result.isError, true);
  assert.equal(c.body.result.content[0].text, "Your Willtoon tab is paused; nothing was changed.");
  const l = await w.agent(link.token, "tools/list");
  assert.equal(l.body.error.data.reason, "paused");
});

test("a broken answer from the tab becomes bad_answer", async () => {
  const w = await makeWorld();
  const { link } = await w.linkedTab("user-1", { onCall: () => ({ result: "not an object" }) });
  const c = await w.agent(link.token, "tools/call", { name: TOOL, arguments: {} });
  assert.equal(c.body.result.content[0].text, SAY.bad_answer);
});

test("a second user's tab never receives the first user's call", async () => {
  const w = await makeWorld();
  const { tab: tabB, link: linkB } = await w.linkedTab("user-2");
  // user-2's secret presented in user-1's room: no tab there, and the room does not know it: refused, not "open your tab"
  const c = await w.agent(linkToken(roomIdOf("user-1"), linkB.secret), "tools/call", { name: TOOL, arguments: {} });
  assert.equal(c.status, 401);
  assert.equal(c.body.error.data.reason, "unknown_link");
  const { tab: tabA, link: linkA } = await w.linkedTab("user-1");
  const c2 = await w.agent(linkA.token, "tools/call", { name: TOOL, arguments: {} });
  assert.equal(c2.body.result.isError, undefined);
  assert.equal(tabA.calls.length, 1);
  assert.equal(tabB.calls.length, 0);
  assert.equal(tabB.received.filter((f) => !["welcome", "links_ok"].includes(JSON.parse(f).t)).length, 0);
});

test("one executing tab per user, a second watches; promotion on close; take; roles survive hibernation", async () => {
  const w = await makeWorld();
  const { tab: t1, link } = await w.linkedTab();
  const t2 = await w.tab();
  t2.links.set(link.lid, link.hash);   // the same browser: both tabs hold the link
  await t2.sendLinks();
  const tok = link.token;
  assert.equal(t1.role, "exec");
  assert.equal(t2.role, "watch");
  await w.agent(tok, "tools/call", { name: TOOL, arguments: { text: "a" } });
  await settle();
  assert.equal(t1.calls.length, 1);
  assert.equal(t2.calls.length, 0);
  assert.equal(t2.seen.length, 1);
  assert.deepEqual(Object.keys(t2.seen[0]).sort(), ["grant", "method", "ok", "reason", "t", "tool"]);
  assert.equal(t2.seen[0].tool, TOOL);
  assert.equal(t2.seen[0].grant, link.lid);

  t2.take();
  await settle();
  assert.equal(t2.role, "exec");
  assert.equal(t1.role, "watch");
  await w.agent(tok, "tools/call", { name: TOOL, arguments: {} });
  assert.equal(t2.calls.length, 1);

  // hibernation: the object's memory is gone, the sockets and their attachments stay
  w.env.TABS.evict(roomIdOf("user-1"));
  w.room().now = w.now;
  await w.agent(tok, "tools/call", { name: TOOL, arguments: {} });
  assert.equal(t2.calls.length, 2);
  assert.equal(t1.calls.length, 1);

  t2.close();
  await settle();
  assert.equal(t1.role, "exec");
  await w.agent(tok, "tools/call", { name: TOOL, arguments: {} });
  assert.equal(t1.calls.length, 2);
});

test("keep-alive ping is answered without the room (auto-response)", async () => {
  const w = await makeWorld();
  const t = await w.tab();
  t.send('{"t":"ping"}');
  await settle();
  await settle();
  assert.ok(t.received.includes('{"t":"pong"}'));
});
