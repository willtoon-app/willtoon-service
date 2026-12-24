// SPDX-License-Identifier: AGPL-3.0-only
// Size and rate limits, the transport's header rules, and the tab socket's own limits (frames, tabs, sign-in expiry).
import { test } from "node:test";
import assert from "node:assert/strict";
import { makeWorld, settle, MODERN, TOOL, RELAY, strayToken } from "../testlib/world.mjs";
import { LIMITS } from "../src/room.js";
import { SAY } from "../src/mcp.js";

test("an agent body over 256 KiB -> 413, the tab sees nothing", async () => {
  const w = await makeWorld();
  const { tab, link } = await w.linkedTab();
  const r = await w.agent(link.token, "tools/call", { name: TOOL, arguments: { text: "x".repeat(256 * 1024) } });
  assert.equal(r.status, 413);
  assert.equal(tab.calls.length, 0);
});

// A body without Content-Length (chunked) is counted while it streams: refused as soon as it passes 256 KiB, the rest
// never pulled; any well-formed token gets this far, so a made-up one is enough to try it
const PIECE = 16 * 1024;
function pieces(n, size = PIECE) {
  const s = { pulled: 0, bytes: 0, cancelled: false };
  s.body = new ReadableStream({
    pull(c) {
      if (s.pulled >= n) return c.close();
      s.pulled++;
      s.bytes += size;
      c.enqueue(new Uint8Array(size).fill(0x20));
    },
    cancel() { s.cancelled = true; },
  }, { highWaterMark: 0 });   // nothing pulled before a read
  return s;
}
const streamedTo = (w, token, body, headers = {}) => w.handle(new Request(RELAY, { method: "POST", body, duplex: "half",
  headers: { "Content-Type": "application/json", Accept: "application/json, text/event-stream", Authorization: `Bearer ${token}`, ...headers } }), w.env);

test("5 MiB streamed without Content-Length -> 413 at 256 KiB, the rest not read; the tab sees nothing", async () => {
  const w = await makeWorld();
  const { tab, link } = await w.linkedTab();
  for (const token of [strayToken("user-9"), link.token]) {
    const s = pieces(320);
    const r = await streamedTo(w, token, s.body);
    assert.deepEqual([r.status, (await r.json()).error.code], [413, -32600]);
    assert.ok(s.bytes <= 256 * 1024 + 2 * PIECE, `pulled ${s.bytes} bytes`);
    assert.equal(s.cancelled, true);
  }
  assert.equal(tab.calls.length, 0);
  // a declared Content-Length over the limit: refused before a byte is pulled
  const s = pieces(320);
  const r = await streamedTo(w, link.token, s.body, { "Content-Length": String(5 * 1024 * 1024) });
  assert.deepEqual([r.status, s.pulled], [413, 0]);
});

test("a call streamed in one-byte pieces under the limit reaches the tab whole (characters split across pieces)", async () => {
  const w = await makeWorld();
  const { tab, link } = await w.linkedTab();
  const text = "한국어 ✓ 日本語 ".repeat(1000);
  const msg = { jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: TOOL, arguments: { text },
    _meta: { "io.modelcontextprotocol/protocolVersion": MODERN, "io.modelcontextprotocol/clientCapabilities": {},
      "io.modelcontextprotocol/clientInfo": { name: "Fake agent", version: "0.1" } } } };
  const bytes = new TextEncoder().encode(JSON.stringify(msg));
  const body = new ReadableStream({ start(c) { for (const b of bytes) c.enqueue(Uint8Array.of(b)); c.close(); } });
  const r = await streamedTo(w, link.token, body, { "MCP-Protocol-Version": MODERN, "Mcp-Method": "tools/call", "Mcp-Name": TOOL });
  assert.equal(r.status, 200);
  assert.equal(tab.calls.length, 1);
  assert.ok(JSON.stringify(tab.calls[0]).includes(JSON.stringify(text).slice(1, -1)));
});

test("50 calls a minute per user, then rate_limited; the next minute works again", async () => {
  const w = await makeWorld();
  const tok = (await w.linkedTab()).link.token;
  for (let i = 0; i < LIMITS.callsPerMin; i++) {
    const r = await w.agent(tok, "tools/call", { name: TOOL, arguments: {} });
    assert.equal(r.body.result.isError, undefined, `call ${i}`);
  }
  const r = await w.agent(tok, "tools/call", { name: TOOL, arguments: {} });
  assert.equal(r.body.result.content[0].text, SAY.rate_limited);
  // another user is not affected
  const o = await w.agent((await w.linkedTab("user-2")).link.token, "tools/call", { name: TOOL, arguments: {} });
  assert.equal(o.body.result.isError, undefined);
  w.advance(61);
  const r2 = await w.agent(tok, "tools/call", { name: TOOL, arguments: {} });
  assert.equal(r2.body.result.isError, undefined);
});

test("at most 4 calls in flight per user, the fifth is busy", async () => {
  const w = await makeWorld({ timeoutMs: 60000 });
  const held = [];
  const { tab, link } = await w.linkedTab("user-1", { onCall: (m) => new Promise((res) => held.push(() => res({ result: { content: [] } }))) });
  const tok = link.token;
  const inflight = [];
  for (let i = 0; i < LIMITS.pendingMax; i++) inflight.push(w.agent(tok, "tools/call", { name: TOOL, arguments: {} }, { id: i }));
  while (tab.calls.length < LIMITS.pendingMax) await settle();
  const fifth = await w.agent(tok, "tools/call", { name: TOOL, arguments: {} }, { id: 99 });
  assert.equal(fifth.body.result.content[0].text, SAY.busy);
  held.forEach((f) => f());
  const done = await Promise.all(inflight);
  assert.deepEqual(done.map((d) => d.body.id), [0, 1, 2, 3]);
});

test("transport rules: header mismatch, missing headers, unknown version, batch, GET / DELETE, unknown method", async () => {
  const w = await makeWorld();
  const tok = (await w.linkedTab()).link.token;
  const mm = await w.agent(tok, "tools/call", { name: TOOL, arguments: {} }, { headers: { "Mcp-Name": "another_tool" } });
  assert.equal(mm.status, 400);
  assert.equal(mm.body.error.code, -32020);
  const b64 = await w.agent(tok, "tools/call", { name: TOOL, arguments: {} }, { headers: { "Mcp-Name": `=?base64?${btoa(TOOL)}?=` } });
  assert.equal(b64.status, 200);
  const noMethod = await w.agent(tok, "tools/list", {}, { headers: { "Mcp-Method": undefined } });
  assert.equal(noMethod.body.error.code, -32020);
  const noVersion = await w.agent(tok, "tools/list", {}, { headers: { "MCP-Protocol-Version": undefined } });
  assert.equal(noVersion.body.error.code, -32020);
  const ver = await w.agent(tok, "tools/list", {}, { raw: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list",
    params: { _meta: { "io.modelcontextprotocol/protocolVersion": "1900-01-01", "io.modelcontextprotocol/clientCapabilities": {} } } }),
    headers: { "MCP-Protocol-Version": "1900-01-01" } });
  assert.equal(ver.status, 400);
  assert.equal(ver.body.error.code, -32022);
  assert.ok(ver.body.error.data.supported.includes(MODERN));
  const batch = await w.agent(tok, "tools/list", {}, { raw: "[]" });
  assert.equal(batch.status, 400);
  assert.equal(batch.body.error.code, -32600);
  const parse = await w.agent(tok, "tools/list", {}, { raw: "{not json" });
  assert.equal(parse.body.error.code, -32700);
  for (const httpMethod of ["GET", "DELETE"]) {
    const g = await w.agent(tok, "tools/list", {}, { httpMethod });
    assert.equal(g.status, 405);
  }
  const unknown = await w.agent(tok, "resources/list");
  assert.equal(unknown.status, 404);
  assert.equal(unknown.body.error.code, -32601);
  const resp = await w.agent(tok, "tools/list", {}, { raw: JSON.stringify({ jsonrpc: "2.0", id: 5, result: {} }) });
  assert.equal(resp.status, 400);
});

test("tab frame too large -> closed 1009; text that is not JSON -> 1007", async () => {
  const w = await makeWorld();
  const t = await w.tab();
  t.send("x".repeat(LIMITS.tabFrameChars + 1));
  await settle();
  await settle();
  assert.equal(t.closeCode, 1009);
  const t2 = await w.tab();
  t2.send("{oops");
  await settle();
  await settle();
  assert.equal(t2.closeCode, 1007);
});

test("too many frames from one tab -> closed 4429", async () => {
  const w = await makeWorld();
  const t = await w.tab();
  for (let i = 0; i <= LIMITS.tabFramesPerMin; i++) t.send('{"t":"hello"}');
  await settle();
  await settle();
  assert.equal(t.closeCode, 4429);
});

test("a fifth tab is closed with 4429", async () => {
  const w = await makeWorld();
  for (let i = 0; i < LIMITS.tabsMax; i++) await w.tab();
  await assert.rejects(w.tab(), (e) => e.code === 4429);
});

test("a tab whose sign-in expired is closed 4401 and not used; a fresh tab works", async () => {
  const w = await makeWorld();
  const t = await w.tab("user-1", { exp: w.now() / 1000 + 60 });
  const link = await t.addLink();
  w.advance(120);
  const tok = link.token;
  const r = await w.agent(tok, "tools/call", { name: TOOL, arguments: {} });
  assert.equal(r.body.result.content[0].text, SAY.no_open_tab);
  await settle();
  assert.equal(t.closeCode, 4401);
  assert.equal(t.calls.length, 0);
  // the page's fresh socket (new sign-in) registers its links again after welcome
  const t2 = new (t.constructor)({ url: t.url, ticket: () => w.ticket(), connect: t.connect });
  t2.links = new Map(t.links);
  await t2.open();
  await settle();
  assert.deepEqual(t2.linksOk, [1]);
  const r2 = await w.agent(tok, "tools/call", { name: TOOL, arguments: {} });
  assert.equal(r2.body.result.isError, undefined);
  assert.equal(t2.calls.length, 1);
});
