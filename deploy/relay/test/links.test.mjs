// SPDX-License-Identifier: AGPL-3.0-only
// Connection links (DESIGN.md §3, §4): both token forms, the room from the tab's sign-in, the `links` / `links_ok`
// frames, routing to a tab that registered the link, `unknown_link`, the unknown-hash limit, the answers an agent app
// gets while adding the address with no tab open, a removed link, links surviving hibernation and ending with the tab.
import { test } from "node:test";
import assert from "node:assert/strict";
import { makeWorld, settle, strayToken, roomIdOf, TOOL } from "../testlib/world.mjs";
import { roomOf, linkHash, newSecret, linkToken } from "../testlib/faketab.mjs";
import { SAY } from "../src/mcp.js";
import { LIMITS } from "../src/room.js";

test("welcome names the room (from the tab's sign-in) and max_links; the testlib and the relay agree on hashes", async () => {
  const w = await makeWorld();
  const tab = await w.tab("user-1");
  assert.equal(tab.room, roomIdOf("user-1"));
  assert.equal(tab.room, await roomOf("user-1"));
  assert.match(tab.room, /^[0-9a-f]{32}$/);
  assert.notEqual(tab.room, roomIdOf("user-2"));
  assert.equal(tab.maxLinks, 16);
  const link = await tab.addLink();
  assert.match(link.secret, /^[A-Za-z0-9_-]{43}$/);
  assert.equal(link.token.length, 81);
  assert.match(link.hash, /^[0-9a-f]{64}$/);
  assert.equal(link.lid, link.hash.slice(0, 16));
  assert.deepEqual(tab.linksOk, [1]);
});

test("both token forms reach the tab; both at once must be the same token", async () => {
  const w = await makeWorld();
  const { tab, link } = await w.linkedTab();
  const h = await w.agent(link.token, "tools/call", { name: TOOL, arguments: { page: "001" } }, { id: "h" });
  assert.equal(h.status, 200);
  assert.equal(h.body.result.isError, undefined);
  const p = await w.agent(link.token, "tools/call", { name: TOOL, arguments: { page: "001" } }, { id: "p", form: "path" });
  assert.equal(p.status, 200);
  assert.equal(p.body.result.isError, undefined);
  const b = await w.agent(link.token, "tools/list", {}, { form: "both" });
  assert.equal(b.status, 200);
  assert.ok(b.body.result.tools.length >= 2);
  assert.equal(tab.calls.length, 3);
  assert.ok(tab.calls.every((c) => c.grant === link.lid));

  // address and header disagree (another link of the same tab, a stray token, or junk): refused, nothing sent
  const other = await tab.addLink();
  for (const auth of [`Bearer ${other.token}`, `Bearer ${strayToken()}`, "Bearer wtl1.junk"]) {
    const r = await w.agent(link.token, "tools/list", {}, { form: "path", auth });
    assert.equal(r.status, 401, auth);
    assert.equal(r.headers.get("WWW-Authenticate"), 'Bearer error="invalid_token"');
  }
  assert.equal(tab.calls.length, 3);
});

test("no tab open, a link the tab made: forwarded methods get no_open_tab; what an app sends when adding the address succeeds", async () => {
  const w = await makeWorld();
  const { tab, link } = await w.linkedTab();
  tab.close();
  await settle();
  const tok = link.token;
  for (const form of ["header", "path"]) {
    const d = await w.agent(tok, "server/discover", {}, { form });
    assert.equal(d.status, 200);
    assert.deepEqual(d.body.result.capabilities, { tools: {}, prompts: {} });
    assert.deepEqual((await w.agent(tok, "ping", {}, { form })).body.result, { resultType: "complete" });
    const i = await w.agent(tok, "initialize", { protocolVersion: "2025-11-25", capabilities: {}, clientInfo: { name: "A", version: "1" } }, { form, era: "legacy" });
    assert.equal(i.body.result.protocolVersion, "2025-11-25");
    const n = await w.agent(tok, "notifications/initialized", {}, { form, era: "legacy", note: true, legacyVersion: "2025-11-25" });
    assert.equal(n.status, 202);
    const l = await w.agent(tok, "tools/list", {}, { form });
    assert.equal(l.status, 200);
    assert.equal(l.body.error.data.reason, "no_open_tab");
    const c = await w.agent(tok, "tools/call", { name: TOOL, arguments: {} }, { form });
    assert.equal(c.body.result.content[0].text, SAY.no_open_tab);
    const u = await w.agent(tok, "resources/list", {}, { form });
    assert.equal(u.body.error.data.reason, "no_open_tab", "only the three probes are answered without a tab");
  }
  // without a well-formed token, not even discover
  assert.equal((await w.agent("", "server/discover")).status, 401);
  assert.equal((await w.agent("", "server/discover", {}, { pathToken: "nonsense" })).status, 404);
});

test("an unknown or deleted link gets the same refusal with and without an open tab (no presence answer)", async () => {
  const w = await makeWorld();
  const { tab, link } = await w.linkedTab();
  const gone = await tab.addLink();
  assert.equal(await tab.removeLink(gone.lid), 1);   // deleted in the tab
  const stray = strayToken();                       // well-formed, never made
  const METHODS = [["server/discover", {}], ["ping", {}], ["tools/list", {}], ["tools/call", { name: TOOL, arguments: {} }],
    ["initialize", { protocolVersion: "2025-11-25", capabilities: {} }, "legacy"]];
  const answers = async () => {
    const out = [];
    for (const tok of [stray, gone.token]) for (const form of ["header", "path"]) {
      for (const [method, params, era] of METHODS) {
        const r = await w.agent(tok, method, params, { form, era, id: 5 });
        out.push(`${r.status} ${r.headers.get("WWW-Authenticate")} ${r.text}`);
      }
      w.advance(61);   // the unknown-hash limit starts again: its 429 is not what is compared here
    }
    return out;
  };
  const withTab = await answers();
  assert.ok(withTab.every((a) => /^40[14] /.test(a) && a.includes('"reason":"unknown_link"')), withTab.join("\n"));
  tab.close();
  await settle();
  const withoutTab = await answers();
  assert.deepEqual(withoutTab, withTab);
  // the link the tab still held when it went gets the helpful answer, until the keep time is over
  assert.equal((await w.agent(link.token, "tools/list")).body.error.data.reason, "no_open_tab");
  assert.equal((await w.agent(link.token, "initialize", METHODS[4][1], { era: "legacy" })).status, 200);
  assert.ok(w.room().left.size === 1);
  w.advance(LIMITS.leftKeepMs / 1000 + 1);
  const late = await w.agent(link.token, "tools/list");
  assert.equal(late.status, 401);
  assert.equal(late.body.error.data.reason, "unknown_link");
  assert.equal(w.room().left.size, 0, "after the keep time the hashes are gone from memory");
  assert.equal((await w.agent(link.token, "initialize", METHODS[4][1], { era: "legacy", form: "path" })).status, 404);
  assert.deepEqual(w.room().state.storageTouches, []);
});

test("a tab that registers its links again replaces what the room kept of tabs that went", async () => {
  const w = await makeWorld();
  const { tab: t1, link: l1 } = await w.linkedTab();
  t1.close();
  await settle();
  assert.equal((await w.agent(l1.token, "tools/list")).body.error.data.reason, "no_open_tab");
  // another tab (the link was deleted there meanwhile) registers its own set, then goes too
  const t2 = await w.tab();
  const l2 = await t2.addLink();
  assert.equal(w.room().left.size, 0);
  t2.close();
  await settle();
  assert.equal((await w.agent(l1.token, "tools/list")).body.error.data.reason, "unknown_link");
  assert.equal((await w.agent(l2.token, "tools/list")).body.error.data.reason, "no_open_tab");
  // the room was evicted from memory: nothing kept, so the refusal (never the presence answer)
  w.env.TABS.evict(roomIdOf("user-1"));
  w.room().now = w.now;
  assert.equal((await w.agent(l2.token, "tools/list")).body.error.data.reason, "unknown_link");
});

test("a tab is open but did not register the hash: unknown_link (401 header form, 404 address form), for every method", async () => {
  const w = await makeWorld();
  const tab = await w.tab();   // no link at all
  const tok = strayToken();
  const h = await w.agent(tok, "tools/call", { name: TOOL, arguments: {} }, { id: 7 });
  assert.equal(h.status, 401);
  assert.equal(h.headers.get("WWW-Authenticate"), 'Bearer error="invalid_token"');
  assert.deepEqual(h.body, { jsonrpc: "2.0", id: 7, error: { code: -31000, message: SAY.unknown_link, data: { reason: "unknown_link" } } });
  const p = await w.agent(tok, "tools/list", {}, { id: 8, form: "path" });
  assert.equal(p.status, 404);
  assert.equal(p.body.id, 8);
  assert.equal(p.body.error.data.reason, "unknown_link");
  for (const method of ["server/discover", "ping"]) assert.equal((await w.agent(tok, method)).status, 401, method);
  const i = await w.agent(tok, "initialize", { protocolVersion: "2025-11-25", capabilities: {} }, { era: "legacy", form: "path" });
  assert.equal(i.status, 404);
  assert.equal(tab.calls.length, 0);
  assert.match(SAY.unknown_link, /^This connection address is not known to your open Willtoon tab\. .* Nothing was changed\.$/);

  // a link made in another user's tab does not open this user's room
  const { link: theirs } = await w.linkedTab("user-2");
  const cross = linkToken(roomIdOf("user-1"), theirs.secret);
  assert.equal((await w.agent(cross, "tools/list")).body.error.data.reason, "unknown_link");
  assert.equal(tab.calls.length, 0);
});

test("two tabs, only the watching one holds the link: the call goes to it, the executing tab gets the activity line", async () => {
  const w = await makeWorld();
  const t1 = await w.tab();
  const t2 = await w.tab();
  assert.equal(t1.role, "exec");
  assert.equal(t2.role, "watch");
  const link = await t2.addLink();
  const r = await w.agent(link.token, "tools/call", { name: TOOL, arguments: {} });
  assert.equal(r.body.result.isError, undefined);
  await settle();
  assert.equal(t1.calls.length, 0);
  assert.equal(t2.calls.length, 1);
  assert.equal(t1.seen.length, 1);
  assert.equal(t1.seen[0].grant, link.lid);
  assert.equal(t2.seen.length, 0, "the tab that did the call gets no activity line for it");
  // once the executing tab holds the same link, it gets the calls
  t1.links.set(link.lid, link.hash);
  await t1.sendLinks();
  await w.agent(link.token, "tools/call", { name: TOOL, arguments: {} });
  assert.equal(t1.calls.length, 1);
  assert.equal(t2.calls.length, 1);
  // of two watching holders, the oldest
  w.advance(1);
  const t3 = await w.tab();
  const l3 = await t3.addLink();
  t2.links.set(l3.lid, l3.hash);
  await t2.sendLinks();
  await w.agent(l3.token, "tools/call", { name: TOOL, arguments: {} });
  assert.equal(t2.calls.length, 2);
  assert.equal(t3.calls.length, 0);
});

test("a link removed by a new links frame is refused from the next request on; the others keep working", async () => {
  const w = await makeWorld();
  const { tab, link } = await w.linkedTab();
  const keep = await tab.addLink();
  assert.deepEqual(tab.linksOk, [1, 2]);
  assert.equal((await w.agent(link.token, "tools/list")).status, 200);
  assert.equal(await tab.removeLink(link.lid), 1);
  const r = await w.agent(link.token, "tools/list");
  assert.equal(r.status, 401);
  assert.equal(r.body.error.data.reason, "unknown_link");
  assert.equal((await w.agent(link.token, "tools/list", {}, { form: "path" })).status, 404);
  assert.equal((await w.agent(keep.token, "tools/list")).status, 200);
  // an empty set removes all
  await tab.sendLinks([]);
  assert.equal((await w.agent(keep.token, "tools/list")).body.error.data.reason, "unknown_link");
});

test("the links frame: at most 16 hashes, each 64 lower-case hex; anything else closes the tab with 1007", async () => {
  const w = await makeWorld();
  const hashes = [];
  for (let i = 0; i < LIMITS.linksMax; i++) hashes.push((await linkHash(newSecret())).hash);
  const t = await w.tab();
  assert.equal(await t.sendLinks(hashes), 16);
  assert.equal(await t.sendLinks([hashes[0], hashes[0]]), 1, "duplicates count once");
  const over = [...hashes, (await linkHash(newSecret())).hash];
  await assert.rejects(t.sendLinks(over), (e) => e.code === 1007);
  for (const bad of [[hashes[0].toUpperCase()], [hashes[0].slice(1)], "x", [1], null]) {
    const t2 = await w.tab();
    await assert.rejects(t2.sendLinks(bad), (e) => e.code === 1007, JSON.stringify(bad));
  }
  const t3 = await w.tab();
  t3.send({ t: "links" });
  await settle();
  await settle();
  assert.equal(t3.closeCode, 1007);
});

test("more than 10 unknown-hash requests per room and minute -> 429 for the rest of that minute; good links still work", async () => {
  const w = await makeWorld();
  const { tab, link } = await w.linkedTab();
  for (let i = 0; i < LIMITS.unknownPerMin; i++) assert.equal((await w.agent(strayToken(), "tools/list")).status, 401, `unknown ${i}`);
  const r = await w.agent(strayToken(), "tools/list", {}, { id: 11 });
  assert.equal(r.status, 429);
  assert.deepEqual(r.body.error.data, { reason: "rate_limited" });
  assert.equal(r.body.error.message, SAY.rate_limited);
  assert.equal((await w.agent(strayToken(), "tools/list", {}, { form: "path" })).status, 429);
  assert.equal((await w.agent(link.token, "tools/list")).status, 200, "the user's own link is not blocked");
  // another user's room is not affected
  await w.linkedTab("user-2");
  assert.equal((await w.agent(strayToken("user-2"), "tools/list")).status, 401);
  w.advance(61);
  assert.equal((await w.agent(strayToken(), "tools/list")).status, 401);
  assert.equal(tab.calls.length, 1);
});

test("links survive hibernation (they live in the socket's attachment) and end with the tab", async () => {
  const w = await makeWorld();
  const { tab, link } = await w.linkedTab();
  w.env.TABS.evict(roomIdOf("user-1"));
  w.room().now = w.now;
  assert.equal((await w.agent(link.token, "tools/list")).status, 200);
  tab.close();
  await settle();
  // no tab: the refusal says nothing about the link
  assert.equal((await w.agent(link.token, "tools/list")).body.error.data.reason, "no_open_tab");
  // a new tab of the same user without the link: unknown; the page registers its links again after a reconnect
  const t2 = await w.tab();
  assert.equal((await w.agent(link.token, "tools/list")).body.error.data.reason, "unknown_link");
  t2.links.set(link.lid, link.hash);
  await t2.sendLinks();
  assert.equal((await w.agent(link.token, "tools/list")).status, 200);
  for (const s of w.room().state.sockets.filter((x) => x.closed)) assert.deepEqual(s.attachment.links, []);
});
