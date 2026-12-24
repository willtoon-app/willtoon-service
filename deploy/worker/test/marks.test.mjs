// SPDX-License-Identifier: AGPL-3.0-only
// Marked lines in the hosted service (src/marks.js): one sealed, padded object per project that the browser writes
// through an upload link with its sealed size bound in and reads through a download link; its rev in its path (the name
// its seal binds), links only above the newest, the newest wins; the sizes the route takes
// (whole 4 KiB steps of plain text up to the cap), the refusals (another user's project, a body with
// anything else, a size that is no padded set, the cap, the rate, a project being deleted), a stored object that is no
// padded set, marking while a task runs, no credits used, no task, nothing logged; deleting the project or the account
// removes the object with the rest. Made-up text only.
import "../testlib/webcrypto.mjs";
import { test } from "node:test";
import assert from "node:assert/strict";
import { makeWorld, startedProject, runLastTask, sendTask, WT, USER, OTHER } from "../testlib/world.mjs";
import { FakeLimiter } from "../testlib/fakes.mjs";
import { MARKS_DIR, MARKS_STEP, marksRel, relRev, revOk, marksLimits, marksMax, marksSizeOk } from "../src/marks.js";

// (this base's project routes; "/api/projects" on the renamed head)
const PROJECTS = "/api/projects";
const sealedLen = (n) => 20 + n + 16 * Math.max(1, Math.ceil(n / 1048576));
const KB = 1024;

async function doneProject(w, o = {}) {
  const p = await startedProject(w, o);
  await runLastTask(w);
  return p;
}
const base = (p) => `/api/projects/${p.id}/marks/links`;
const post = (w, p, body, user = p.user || USER) => w.call("POST", base(p), { body, user });
const get = (w, p, user = p.user || USER) => w.call("GET", base(p), { user });

/** The page's side: the set as JSON, padded with blanks to whole 4 KiB steps, sealed with its path (its rev in it) as
 * the name. */
async function sealSet(p, set) {
  const raw = new TextEncoder().encode(JSON.stringify(set));
  const plain = new Uint8Array(Math.max(1, Math.ceil(raw.length / MARKS_STEP)) * MARKS_STEP).fill(32);
  plain.set(raw);
  return WT.encryptBytes(p.ck, plain, { job: p.id, name: marksRel(set.rev) });
}
async function putThrough(w, link, bytes) {
  const u = new URL(link.url);
  const key = decodeURIComponent(u.pathname.replace(/^\/bucket0\//, ""));
  assert.equal(bytes.length, link.size, "the browser sends exactly the size the link binds");
  await w.r2.put(key, bytes, { httpMetadata: { contentType: link.headers["Content-Type"] } });
  return key;
}
const SET = { v: 1, rev: 3, seq: 4, pages: { "001": { note: "ZZPAGE softer overall", lines: { 2: { state: "waiting", note: "ZZNOTE say it more politely", t: 1796668000, seq: 4, at: [10, 20, 110, 220] } } } } };

test("the object's name (its rev in it), the limits and the sizes of a padded set", () => {
  assert.equal(MARKS_DIR, "marks/");
  assert.equal(marksRel(3), "marks/marks.3.json.enc");
  for (const [rel, rev] of [["marks/marks.3.json.enc", 3], ["marks/marks.1796700000.json.enc", 1796700000],
    ["marks/marks.9007199254740991.json.enc", 2 ** 53 - 1], ["marks/marks.9007199254740992.json.enc", 0],
    ["marks/marks.99999999999999999.json.enc", 0], ["marks/marks.json.enc", 0], ["marks/marks.0.json.enc", 0],
    ["marks/marks.03.json.enc", 0], ["marks/marks.-1.json.enc", 0], ["marks/marks.1.5.json.enc", 0], ["marks/marks.3.json.enc.x", 0],
    ["marks/old/marks.3.json.enc", 0], ["marks/marks.3.json", 0], ["draw/marks.3.json.enc", 0], ["", 0]]) assert.equal(relRev(rel), rev, rel);
  for (const [v, ok] of [[1, true], [2 ** 53 - 1, true], [0, false], [-3, false], [1.5, false], ["2", false], [2 ** 53, false], [null, false]])
    assert.equal(revOk(v), ok, String(v));
  assert.equal(MARKS_STEP, 4096);
  const M = marksLimits({});
  assert.deepEqual(M, { plainBytes: 256 * KB, seconds: 300 });
  assert.equal(marksMax(M), sealedLen(256 * KB));
  assert.equal(marksLimits({ LIMIT_MARKS_KB: "64" }).plainBytes, 64 * KB);
  assert.equal(marksLimits({ LIMIT_MARKS_KB: "10" }).plainBytes, 8 * KB, "whole 4 KiB steps");
  assert.equal(marksLimits({ LIMIT_MARKS_KB: "0" }).plainBytes, 4 * KB, "never under one step");
  assert.equal(marksLimits({ LIMIT_MARKS_KB: "x" }).plainBytes, 256 * KB);
  for (const k of [1, 2, 7, 64]) assert.ok(marksSizeOk(sealedLen(k * MARKS_STEP), M), `${k} steps`);
  for (const bad of [0, 36, sealedLen(100), sealedLen(MARKS_STEP) - 1, sealedLen(MARKS_STEP) + 1, sealedLen(MARKS_STEP + 1),
    sealedLen(65 * MARKS_STEP), 4096, -1, 1.5, NaN, "4132", null]) assert.ok(!marksSizeOk(bad, M), String(bad));
});

test("save -> the download link -> the sealed bytes open with the project key; the route's answers; no credits, no task", async () => {
  const w = await makeWorld();
  const p = await doneProject(w);
  const tables = JSON.stringify(w.supa.tables);
  const tasks = w.modal.tasks.length;
  const none = await get(w, p);
  assert.equal(none.status, 200, JSON.stringify(none.data));
  assert.deepEqual(none.data, { get: null, max_bytes: sealedLen(256 * KB), step: 4096, expires: 300 });
  assert.equal(none.headers.get("Cache-Control"), "no-store");
  const sealed = await sealSet(p, SET);
  assert.equal(sealed.length, sealedLen(MARKS_STEP));
  const r = await post(w, p, { size: sealed.length, rev: SET.rev });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  assert.deepEqual(Object.keys(r.data).sort(), ["expires", "put"]);
  assert.equal(r.headers.get("Cache-Control"), "no-store");
  const u = new URL(r.data.put.url);
  assert.equal(u.host, "acct0.r2.cloudflarestorage.com");
  assert.equal(u.pathname, `/bucket0/ch/${USER}/${p.id}/marks/marks.3.json.enc`);
  assert.equal(u.searchParams.get("X-Amz-SignedHeaders"), "content-length;content-type;host");
  assert.equal(u.searchParams.get("X-Amz-Expires"), "300");
  assert.deepEqual(r.data.put.headers, { "Content-Type": "application/octet-stream" });
  assert.deepEqual([r.data.put.size, r.data.put.max_bytes], [sealed.length, sealedLen(256 * KB)]);
  // another size: another signature (the store takes a body of the bound size only)
  const two = await post(w, p, { size: sealedLen(2 * MARKS_STEP), rev: SET.rev });
  assert.notEqual(new URL(two.data.put.url).searchParams.get("X-Amz-Signature"), u.searchParams.get("X-Amz-Signature"));
  await putThrough(w, r.data.put, sealed);
  // what the store holds is sealed: none of the set's text
  const stored = w.r2.objects.get(`ch/${USER}/${p.id}/marks/marks.3.json.enc`).bytes;
  assert.equal(new TextDecoder().decode(stored.slice(0, 4)), "WTN1");
  const text = new TextDecoder("latin1").decode(stored);
  for (const word of ["ZZNOTE", "ZZPAGE", "waiting", "pages", "politely"]) assert.ok(!text.includes(word), word);
  const g = await get(w, p);
  assert.equal(g.status, 200);
  assert.deepEqual([g.data.get.size, g.data.get.rev], [sealed.length, SET.rev]);
  assert.deepEqual(Object.keys(g.data.get).sort(), ["rev", "size", "url"]);
  const gu = new URL(g.data.get.url);
  assert.equal(gu.pathname, `/bucket0/ch/${USER}/${p.id}/marks/marks.3.json.enc`);
  assert.equal(gu.searchParams.get("X-Amz-Expires"), "300");
  assert.equal(gu.searchParams.get("X-Amz-Date"), new Date(w.now).toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, ""),
    "signed now: a rewritten set gets a new address");
  const back = w.r2.objects.get(decodeURIComponent(gu.pathname.replace(/^\/bucket0\//, ""))).bytes;
  const plain = await WT.decryptBytes(p.ck, back, { job: p.id, name: marksRel(g.data.get.rev) });
  assert.equal(plain.length, MARKS_STEP);
  assert.deepEqual(JSON.parse(new TextDecoder().decode(plain)), SET);
  await assert.rejects(WT.decryptBytes(p.ck, back, { job: p.id, name: "draw/001.json" }), "bound to its own name");
  await assert.rejects(WT.decryptBytes(p.ck, back, { job: p.id, name: marksRel(4) }), "bound to its own rev");
  // no removal through the route: an empty set is written like any other
  const d = await post(w, p, { del: true });
  assert.deepEqual([d.status, d.data.code], [400, "bad_marks"]);
  assert.ok(w.r2.objects.has(`ch/${USER}/${p.id}/marks/marks.3.json.enc`));
  assert.equal(JSON.stringify(w.supa.tables), tables, "no credit moved");
  assert.equal(w.modal.tasks.length, tasks, "no GPU task");
});

test("the rev: bound into the seal by the path, links only above the newest, the newest wins, an older set put back is passed over", async () => {
  const w = await makeWorld();
  const p = await doneProject(w);
  const dir = `ch/${USER}/${p.id}/marks/`;
  const set = (rev, word) => ({ ...SET, rev, pages: { "001": { note: `ZZPAGE ${word}`, lines: {} } } });
  const save = async (rev, word) => {
    const sealed = await sealSet(p, set(rev, word));
    const r = await post(w, p, { size: sealed.length, rev });
    assert.equal(r.status, 200, JSON.stringify(r.data));
    return putThrough(w, r.data.put, sealed);
  };
  const open = async (g) => JSON.parse(new TextDecoder().decode(await WT.decryptBytes(p.ck,
    w.r2.objects.get(decodeURIComponent(new URL(g.url).pathname.replace(/^\/bucket0\//, ""))).bytes, { job: p.id, name: marksRel(g.rev) })));
  assert.equal(await save(5, "five"), dir + "marks.5.json.enc");
  let g = (await get(w, p)).data.get;
  assert.deepEqual([g.rev, (await open(g)).pages["001"].note], [5, "ZZPAGE five"]);
  // a link only above the newest: the same or a lower rev is refused (another tab wrote meanwhile: read again)
  const size = sealedLen(MARKS_STEP);
  for (const rev of [5, 4, 1]) {
    const r = await post(w, p, { size, rev });
    assert.deepEqual([r.status, r.data.code, r.data.rev], [409, "marks_moved", 5], `rev ${rev}`);
  }
  for (const rev of [0, -1, 1.5, "6", null, 2 ** 53, true]) {
    const r = await post(w, p, { size, rev });
    assert.deepEqual([r.status, r.data.code], [400, "bad_marks"], `rev ${String(rev)}`);
  }
  for (const body of [{ size }, { rev: 6 }, { size, rev: 6, page: "001" }]) {
    const r = await post(w, p, body);
    assert.deepEqual([r.status, r.data.code], [400, "bad_marks"], JSON.stringify(body));
  }
  assert.deepEqual(w.r2.keys(dir), [dir + "marks.5.json.enc"], "a refusal stores nothing");
  // an older set put back (a replay at the store): passed over and removed; the newest is what the page reads
  const older = await sealSet(p, set(3, "three"));
  await w.r2.put(dir + "marks.3.json.enc", older);
  g = (await get(w, p)).data.get;
  assert.equal(g.rev, 5);
  assert.deepEqual(w.r2.keys(dir), [dir + "marks.5.json.enc"]);
  // two writers at the same moment: both links granted above 5, the lower upload lands last; the newest wins
  const [s7, s6] = [await sealSet(p, set(7, "seven")), await sealSet(p, set(6, "six"))];
  const [l7, l6] = [await post(w, p, { size: s7.length, rev: 7 }), await post(w, p, { size: s6.length, rev: 6 })];
  assert.deepEqual([l7.status, l6.status], [200, 200]);
  assert.notEqual(l7.data.put.url, l6.data.put.url);
  await putThrough(w, l7.data.put, s7);
  await putThrough(w, l6.data.put, s6);
  g = (await get(w, p)).data.get;
  assert.deepEqual([g.rev, (await open(g)).pages["001"].note], [7, "ZZPAGE seven"]);
  assert.deepEqual(w.r2.keys(dir), [dir + "marks.7.json.enc"]);
  // an older body under a newer rev's path (bytes swapped at the store) does not open under that rev's name: the
  // page refuses it ("unsafe"); nor does a set under another project's or a renamed path's name
  await w.r2.put(dir + "marks.9.json.enc", older);
  g = (await get(w, p)).data.get;
  assert.equal(g.rev, 9);
  await assert.rejects(open(g), (e) => e.code === "auth", "sealed for rev 3: refused under rev 9's name");
  await assert.rejects(WT.decryptBytes(p.ck, older, { job: p.id, name: "marks/marks.json.enc" }), (e) => e.code === "auth");
  assert.deepEqual((await WT.decryptBytes(p.ck, older, { job: p.id, name: marksRel(3) })).length, MARKS_STEP);
});

test("refusals: another user's project, the address, the body, the size, the cap", async () => {
  const w = await makeWorld({ env: { LIMIT_MARKS_KB: "8" } });
  const p = await doneProject(w);
  const theirs = await doneProject(w, { user: OTHER });
  const ok = sealedLen(MARKS_STEP);
  for (const [method, path, body] of [["POST", base(theirs), { size: ok }], ["GET", base(theirs)],
    ["GET", "/api/projects/not-an-id/marks/links"], ["GET", "/api/projects/20261124-030000_aaaaaa/marks/links"],
    ["POST", "/api/projects/..%2F..%2Fx/marks/links", { size: ok }]]) {
    const r = await w.call(method, path, { body });
    assert.deepEqual([r.status, r.data.code], [404, "no_project"], `${method} ${path}`);
  }
  assert.equal((await post(w, theirs, { size: ok, rev: 1 })).status, 200, "its owner gets a link");
  await w.r2.put(`ch/${OTHER}/${theirs.id}/${marksRel(1)}`, new Uint8Array(ok));
  assert.equal((await get(w, theirs)).data.get.size, ok);
  assert.equal((await w.call("GET", base(theirs))).data.code, "no_project", "never another user's link");
  for (const [method, path] of [["GET", `/api/projects/${p.id}/marks`], ["POST", `/api/projects/${p.id}/marks`], ["PUT", base(p)],
    ["DELETE", base(p)], ["GET", `${base(p)}/x`], ["GET", `/api/projects/${p.id}/marks/redo`]]) {
    const r = await w.call(method, path, { body: method === "GET" ? undefined : { size: ok } });
    assert.deepEqual([r.status, r.data.code], [404, "not_found"], `${method} ${path}`);
  }
  const R = (size) => ({ size, rev: 1 });
  const refused = [
    [{}, 400, "bad_marks"], [{ size: ok }, 400, "bad_marks"], [{ size: ok, del: true }, 400, "bad_marks"], [{ del: true }, 400, "bad_marks"], [{ del: 1 }, 400, "bad_marks"],
    [{ size: ok, page: "001" }, 400, "bad_marks"], [{ page: "001" }, 400, "bad_marks"], [{ put: [{ part: "json", size: ok }] }, 400, "bad_marks"],
    [{ ...R(ok), del: true }, 400, "bad_marks"], [{ size: ok, rev: 0 }, 400, "bad_marks"],
    [R(100), 400, "bad_marks_size"], [R(36), 400, "bad_marks_size"], [R(ok + 1), 400, "bad_marks_size"],
    [R(sealedLen(MARKS_STEP + 1)), 400, "bad_marks_size"], [R("4132"), 400, "bad_marks_size"], [R(-5), 400, "bad_marks_size"],
    [R(1.5), 400, "bad_marks_size"], [R(null), 400, "bad_marks_size"],
    [R(sealedLen(3 * MARKS_STEP)), 413, "marks_too_large"], [R(2 ** 40), 413, "marks_too_large"],
  ];
  for (const [body, status, code] of refused) {
    const r = await post(w, p, body);
    assert.deepEqual([r.status, r.data.code], [status, code], JSON.stringify(body));
  }
  assert.equal((await post(w, p, R(sealedLen(2 * MARKS_STEP)))).status, 200, "the cap itself is allowed");
  assert.deepEqual(w.r2.keys(`ch/${USER}/${p.id}/marks/`), [], "a refusal and a link store nothing");
});

test("a stored object that is no padded set (a link misused), an object without a rev in its name (the old name), or anything else under marks/, counts as none and is removed", async () => {
  const w = await makeWorld({ env: { LIMIT_MARKS_KB: "8" } });
  const p = await doneProject(w);
  const dir = `ch/${USER}/${p.id}/marks/`;
  for (const size of [200, sealedLen(MARKS_STEP) + 3, sealedLen(3 * MARKS_STEP)]) {
    await w.r2.put(dir + "marks.5.json.enc", new Uint8Array(size));
    await w.r2.put(dir + "marks.json.enc", new Uint8Array(sealedLen(MARKS_STEP)));
    await w.r2.put(dir + "notes.txt", new Uint8Array(10));
    assert.equal((await get(w, p)).data.get, null, String(size));
    assert.deepEqual(w.r2.keys(dir), [], String(size));
  }
  await w.r2.put(dir + "marks.5.json.enc", new Uint8Array(sealedLen(2 * MARKS_STEP)));
  await w.r2.put(dir + "marks.8.json.enc", new Uint8Array(sealedLen(3 * MARKS_STEP)));   // (newer, but no padded set)
  await w.r2.put(dir + "marks.json.enc", new Uint8Array(sealedLen(MARKS_STEP)));
  await w.r2.put(dir + "marks.06.json.enc", new Uint8Array(sealedLen(MARKS_STEP)));
  await w.r2.put(dir + "old/marks.7.json.enc", new Uint8Array(sealedLen(MARKS_STEP)));
  const g = (await get(w, p)).data.get;
  assert.deepEqual([g.size, g.rev], [sealedLen(2 * MARKS_STEP), 5]);
  assert.deepEqual(w.r2.keys(dir), [dir + "marks.5.json.enc"]);
});

test("rate limit on the saves (RATE_DRAW, key = user); reads are not counted", async () => {
  const w = await makeWorld({ env: { RATE_DRAW: new FakeLimiter(2) } });
  const p = await doneProject(w);
  const body = { size: sealedLen(MARKS_STEP), rev: 1 };
  assert.equal((await post(w, p, body)).status, 200);
  assert.equal((await post(w, p, { size: 100, rev: 1 })).status, 400, "a refused save counts too");
  const r = await post(w, p, body);
  assert.deepEqual([r.status, r.data.code], [429, "rate_limited_marks"]);
  assert.equal((await get(w, p)).status, 200);
  assert.equal(w.env.RATE_DRAW.counts.get(USER), 2);
});

test("marking while a task runs on the project is allowed (the job never touches marks/)", async () => {
  const w = await makeWorld();
  const p = await doneProject(w);
  const s = await sendTask(w, p, "redo", { page: "001", what: "translate" });
  assert.equal(s.status, 200, JSON.stringify(s.data));
  assert.equal((await w.call("POST", `${PROJECTS}/${p.id}/edit`, { body: { envelope: {} } })).data.code, "busy");
  const sealed = await sealSet(p, SET);
  const r = await post(w, p, { size: sealed.length, rev: SET.rev });
  assert.equal(r.status, 200);
  await putThrough(w, r.data.put, sealed);
  await runLastTask(w);   // the stand-in GPU job does the redo
  assert.deepEqual(w.r2.objects.get(`ch/${USER}/${p.id}/${marksRel(SET.rev)}`).bytes, sealed);
  assert.equal((await get(w, p)).data.get.size, sealed.length);
});

test("a project being deleted gives no links; deleting the project or the account removes marks/ with the rest", async () => {
  const w = await makeWorld();
  const p = await doneProject(w);
  const keep = await doneProject(w);
  for (const c of [p, keep]) await w.r2.put(`ch/${USER}/${c.id}/${marksRel(SET.rev)}`, await sealSet(c, SET));
  const rows = w.r2.json(`u/${USER}/jobs.json`);
  await w.r2.put(`u/${USER}/jobs.json`, JSON.stringify(rows.map((r) => (r.id === p.id ? { ...r, deleting: 1 } : r))));
  for (const [method, body] of [["POST", { size: sealedLen(MARKS_STEP), rev: 9 }], ["GET"]]) {
    const r = await w.call(method, base(p), { body });
    assert.deepEqual([r.status, r.data.code], [409, "deleting"], method);
  }
  assert.equal((await w.call("POST", `${PROJECTS}/${p.id}/delete`, { body: {} })).status, 200);
  assert.deepEqual(w.r2.keys(`ch/${USER}/${p.id}/`), []);
  assert.equal(w.r2.keys(`ch/${USER}/${keep.id}/marks/`).length, 1, "the other project's marks stay");
  assert.equal((await get(w, p)).data.code, "no_project");
  assert.equal((await w.call("POST", "/api/account/delete", { body: {} })).status, 200);
  assert.deepEqual(w.r2.keys(`ch/${USER}/`), []);
});

test("the routes log nothing on success or refusal", async () => {
  const w = await makeWorld();
  const p = await doneProject(w);
  const lines = [];
  const orig = [console.log, console.error, console.warn, console.info];
  console.log = console.error = console.warn = console.info = (...a) => lines.push(a.join(" "));
  try {
    const sealed = await sealSet(p, SET);
    await putThrough(w, (await post(w, p, { size: sealed.length, rev: SET.rev })).data.put, sealed);
    await post(w, p, { size: sealedLen(MARKS_STEP), rev: SET.rev });   // (marks_moved)
    await post(w, p, { size: 100, rev: 9 });
    await get(w, p);
    await w.call("GET", "/api/projects/not-an-id/marks/links");
  } finally {
    [console.log, console.error, console.warn, console.info] = orig;
  }
  assert.deepEqual(lines, []);
});
