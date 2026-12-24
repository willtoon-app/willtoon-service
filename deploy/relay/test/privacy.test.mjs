// SPDX-License-Identifier: AGPL-3.0-only
// "The relay keeps nothing" (PRIVACY_DESIGN §7b): a whole agent session with marker strings in tool arguments, in
// results, in the agent app's name and in the tab's refusal sentence, through every path (list, call, refusal, timeout,
// tab leaving, errors). Then every log line (the relay's and the console's), every field the room keeps in memory
// (looked at while a call is in flight and after), every socket attachment and the Durable Object storage are searched:
// no marker anywhere. The markers did cross (the agent and the tab saw them), which proves the search looked at real data.
// A second test does the same for the link itself: a marker secret through every form and outcome; then no log line, no
// console line, no field of the room, no frame to a tab and nothing the Worker sent the room holds the secret, and the
// secret's hash is held only in the registering socket's `links` (nowhere once the tab drops it; after the tab goes,
// only in the room's memory for LIMITS.leftKeepMs).
import { test } from "node:test";
import assert from "node:assert/strict";
import { makeWorld, settle, strayToken, roomIdOf, TOOL } from "../testlib/world.mjs";
import { linkHash } from "../testlib/faketab.mjs";
import { LIMITS } from "../src/room.js";

const M = {
  arg: "MARKER-ARGUMENT-4c1d",
  line: "MARKER-LINE-TEXT-77ab",
  result: "MARKER-RESULT-e902",
  client: "MARKER-AGENT-NAME-31f0",
  refusal: "MARKER-TAB-SENTENCE-5b5b",
  cursor: "MARKER-CURSOR-a0a0",
};
const MARKERS = Object.values(M);

function roomMemory(room) {
  // everything the object holds, without the functions (timers, resolvers)
  const seen = new WeakSet();
  return JSON.stringify({ pending: [...room.pending.entries()], calls: room.calls, frames: [...room.frames.entries()], unknown: room.unknown,
    left: [...room.left.entries()], tickets: [...room.tickets.entries()], timeoutMs: room.timeoutMs, env: room.env },
    (k, v) => {
      if (typeof v === "function" || k === "timer" || k === "TABS") return undefined;
      if (v && typeof v === "object") {
        if (seen.has(v)) return undefined;
        seen.add(v);
      }
      return v;
    });
}

test("markers in arguments, results and sentences never appear in logs, memory, attachments or storage", async () => {
  const w = await makeWorld({ timeoutMs: 40 });
  const consoleLines = [];
  const saved = {};
  for (const k of ["log", "error", "warn", "info", "debug"]) {
    saved[k] = console[k];
    console[k] = (...a) => consoleLines.push(a.map(String).join(" "));
  }
  const snapshots = [];
  const answers = [];
  try {
    let mode = "ok";
    const tab = await w.tab("user-1", {
      onCall: (m, t) => {
        snapshots.push(roomMemory(w.room()));   // while the call is in flight
        if (mode === "ok") return { result: { content: [{ type: "text", text: `${M.result} ${M.line}` }], structuredContent: { echo: m.params } } };
        if (mode === "refuse") return { error: { code: "paused", message: `${M.refusal}: paused` } };
        if (mode === "hang") return null;
        if (mode === "leave") { t.close(1001); return null; }
        return { result: "broken" };
      },
    });
    const link = await tab.addLink();
    const watcher = await w.tab();
    watcher.links.set(link.lid, link.hash);
    await watcher.sendLinks();
    const tok = link.token;
    // the agent app's self-reported name is a marker (2026-07-28 sends it with every request)
    const call = (args) => w.agent(tok, "tools/call", { name: TOOL, arguments: args }, { clientName: M.client });

    // a legacy initialize carries it too (answered by the relay, nothing of it kept)
    answers.push(await w.agent(tok, "initialize", { protocolVersion: "2025-11-25", capabilities: {}, clientInfo: { name: M.client, version: M.arg } }, { era: "legacy" }));
    answers.push(await w.agent(tok, "tools/list", { cursor: M.cursor }, { clientName: M.client }));
    answers.push(await call({ page: "001", unit: 1, text: `${M.arg} ${M.line}` }));
    mode = "refuse";
    answers.push(await call({ text: M.arg }));
    mode = "broken";
    answers.push(await call({ text: M.arg }));
    mode = "hang";
    answers.push(await call({ text: M.arg }));
    // malformed and refused requests carrying markers
    answers.push(await w.agent(tok, "tools/call", { name: M.arg, arguments: {} }, { headers: { "Mcp-Name": "set_line" } }));
    answers.push(await w.agent(tok, "tools/list", {}, { raw: `{"broken": "${M.arg}"` }));
    answers.push(await w.agent("", "tools/call", { name: TOOL, arguments: { text: M.arg } }));
    mode = "leave";
    answers.push(await call({ text: M.arg }));
    answers.push(await call({ text: M.arg }));   // the watching tab was promoted and executes this one
    assert.equal(watcher.calls.length, 1);
    watcher.close();
    await settle();
    answers.push(await call({ text: M.arg }));   // no tab now
    assert.match(answers.at(-1).text, /Open Willtoon in a browser tab/);
    await settle();

    // the markers really crossed: the agent got the tab's result and sentence, the tab got the arguments
    const agentSaw = answers.map((a) => a.text).join("\n");
    assert.ok(agentSaw.includes(M.result) && agentSaw.includes(M.refusal));
    const tabSaw = tab.received.join("\n");
    assert.ok(tabSaw.includes(M.arg) && tabSaw.includes(M.client) && tabSaw.includes(M.cursor));
    assert.ok(snapshots.length >= 4);

    // nothing of it was kept or written anywhere
    const room = w.room();
    const kept = [
      ["relay log", w.logs.join("\n")],
      ["console", consoleLines.join("\n")],
      ["room memory now", roomMemory(room)],
      ["room memory during calls", snapshots.join("\n")],
      ["attachments", JSON.stringify(room.state.sockets.map((s) => s.attachment))],
      ["watching tab's activity lines", watcher.received.filter((f) => JSON.parse(f).t === "seen").join("\n")],
      ["fetches", w.fetchLog.join("\n")],
    ];
    for (const [where, text] of kept) for (const mk of MARKERS) assert.ok(!text.includes(mk), `${mk} found in ${where}`);
    assert.deepEqual(room.state.storageTouches, [], "the room touched Durable Object storage");
    assert.ok(w.logs.length >= 10, "every request wrote its line");
    for (const l of w.logs) assert.match(l, /^(mcp|tab) \S+ \d{3} \S+ in=\d+ out=\d+$/);
  } finally {
    for (const k of Object.keys(saved)) console[k] = saved[k];
  }
});

test("a link's secret is never logged, kept or passed on; its hash is held only in the registering socket's links, then briefly in memory", async () => {
  const SECRET = "MARKER_LINK_SECRET_" + "q7Zq7Zq7Zq7Zq7Zq7Zq7Zq7Z";    // 43 base64url characters
  const STRAY = "MARKER_STRAY_SECRET_" + "w9Yw9Yw9Yw9Yw9Yw9Yw9Yw9";    // well-formed, never registered
  assert.equal(SECRET.length, 43);
  assert.equal(STRAY.length, 43);
  const w = await makeWorld();
  const consoleLines = [];
  const saved = {};
  for (const k of ["log", "error", "warn", "info", "debug"]) {
    saved[k] = console[k];
    console[k] = (...a) => consoleLines.push(a.map(String).join(" "));
  }
  // everything the Worker hands a room: address, headers and body
  const toRoom = [];
  const ns = w.env.TABS;
  const get = ns.get.bind(ns);
  ns.get = (id) => {
    const stub = get(id);
    return { fetch: async (req) => {
      toRoom.push(`${req.url} ${JSON.stringify([...req.headers])} ${await req.clone().text()}`);
      return stub.fetch(req);
    } };
  };
  const snapshots = [];
  try {
    const tab = await w.tab("user-1", { onCall: (m, t) => {
      snapshots.push(roomMemory(w.room()));
      return t.links.has(m.grant) ? { result: { content: [{ type: "text", text: "ok" }] } } : { error: { code: "unknown_link", message: "no" } };
    } });
    const watcher = await w.tab();
    const link = await tab.addLink(SECRET);
    const { hash } = link;
    assert.equal(hash, (await linkHash(SECRET)).hash);
    const strayHash = (await linkHash(STRAY)).hash;
    const room = roomIdOf("user-1");
    const stray = strayToken("user-1", STRAY);
    const statuses = [];
    const go = async (...a) => statuses.push((await w.agent(...a)).status);

    await go(link.token, "tools/list");
    await go(link.token, "tools/call", { name: TOOL, arguments: {} }, { form: "path" });
    await go(link.token, "tools/call", { name: TOOL, arguments: {} }, { form: "both" });
    await go(link.token, "initialize", { protocolVersion: "2025-11-25", capabilities: {} }, { era: "legacy", form: "path" });
    await go(link.token, "server/discover");
    await go(link.token, "ping", {}, { form: "path" });
    await go(link.token, "notifications/initialized", {}, { era: "legacy", note: true, form: "path" });
    await go(link.token, "tools/list", {}, { form: "path", auth: `Bearer ${stray}` });     // disagreeing forms
    await go(stray, "tools/list");                                                          // unknown, header
    await go(stray, "tools/call", { name: TOOL, arguments: {} }, { form: "path" });       // unknown, address
    await go(`wtl1.${room}.${SECRET}x`, "tools/list");                                      // malformed, header
    await go(`wtl1.${room}.${SECRET}x`, "tools/list", {}, { form: "path" });              // malformed, address
    await go(link.token, "tools/list", {}, { raw: "{broken" });                             // a body the relay refuses
    assert.deepEqual(statuses, [200, 200, 200, 200, 200, 200, 202, 401, 401, 404, 401, 404, 400]);
    assert.equal(tab.calls.length, 3, "the link really worked");
    await settle();

    const memory = () => roomMemory(w.room());
    const attachments = () => w.room().state.sockets.map((s) => s.attachment);
    const without = (list) => JSON.stringify(list.map((a) => { const { links, ...rest } = a; return rest; }));
    // the secret: nowhere at all
    const everywhere = [
      ["relay log", w.logs.join("\n")],
      ["console", consoleLines.join("\n")],
      ["room memory now", memory()],
      ["room memory during calls", snapshots.join("\n")],
      ["attachments", JSON.stringify(attachments())],
      ["frames to the tab", tab.received.join("\n")],
      ["frames to the watching tab", watcher.received.join("\n")],
      ["what the Worker sent the room", toRoom.join("\n")],
      ["fetches", w.fetchLog.join("\n")],
    ];
    // the tabs' pairing tickets: their secrets nowhere either (the room keeps their hash until used, then nothing)
    const ticketSecrets = [...tab.tickets, ...watcher.tickets].map((t) => t.split(".")[2]);
    assert.equal(ticketSecrets.length, 2);
    for (const [where, text] of everywhere) {
      for (const s of [SECRET, STRAY, "MARKER_", ...ticketSecrets]) assert.ok(!text.includes(s), `a secret in ${where}`);
      if (where !== "what the Worker sent the room" && where !== "attachments")
        for (const h of [hash, strayHash]) assert.ok(!text.includes(h), `a hash in ${where}`);
    }
    // the hash: only in the registering socket's links (the Worker passed it to the room, by design); the stray's nowhere
    assert.ok(!without(attachments()).includes(hash), "the hash outside `links`");
    assert.deepEqual(attachments().filter((a) => (a.links || []).includes(hash)).length, 1);
    assert.ok(!JSON.stringify(attachments()).includes(strayHash));
    assert.ok(toRoom.some((t) => t.includes(hash)), "the Worker passes the hash");
    for (const l of w.logs) assert.match(l, /^(mcp|tab) \S+ \d{3} \S+ in=\d+ out=\d+$/);
    assert.ok(!w.logs.join("\n").includes("/mcp/"), "a path under /mcp/ in a log line");
    assert.ok(!w.logs.join("\n").includes("user-1"), "a user id in a log line (the room is named instead)");
    assert.equal(w.room().tickets.size, 0, "both tickets were used up");

    // the tab drops the link: the hash is gone from every field
    await tab.sendLinks([]);
    assert.ok(!JSON.stringify(attachments()).includes(hash));
    assert.ok(!memory().includes(hash));
    await tab.addLink(SECRET);
    watcher.close();
    tab.close();
    await settle();
    assert.ok(!JSON.stringify(attachments()).includes(hash), "a closed socket keeps no hash");
    // the tab went: its hash stays in the room's memory only (`left`, for the "open your tab" answer), then is gone
    assert.ok(memory().includes(hash) && !memory().includes(strayHash));
    w.advance(LIMITS.leftKeepMs / 1000);
    assert.equal((await w.agent(link.token, "tools/list")).status, 401);
    assert.ok(!memory().includes(hash), "the hash outlived the keep time");
    assert.deepEqual(w.room().state.storageTouches, []);
  } finally {
    for (const k of Object.keys(saved)) console[k] = saved[k];
  }
});
