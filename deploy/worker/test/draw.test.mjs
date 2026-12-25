// SPDX-License-Identifier: AGPL-3.0-only
// The page's drawing layers (src/draw.js): upload links with the sealed size bound in, download links, the page list,
// deletes, the refusals (another user's project, page, part, size, caps, rate, a project being deleted), drawing while a
// task runs, no credits used, nothing logged; deleting the project or the account removes draw/ with the rest. The undo /
// redo snapshots (h<NNNN>.<layer>): names, the count a page may hold, the bounds with open links, deletes, the listing, the
// download of named snapshots only, leftovers of no known name, the prefix deletes.
import "../testlib/webcrypto.mjs";
import { test } from "node:test";
import assert from "node:assert/strict";
import { makeWorld, startedProject, runLastTask, sendTask, WT, USER, OTHER } from "../testlib/world.mjs";
import { FakeLimiter } from "../testlib/fakes.mjs";
import { drawRel, parseRel, partMax, drawLimits, histLayer, HIST_MAX, PUT_MAX, DEL_MAX, GET_MAX } from "../src/draw.js";

const sealedLen = (n) => 20 + n + 16 * Math.max(1, Math.ceil(n / 1048576));
const MB = 1024 * 1024;

async function doneProject(w, o = {}) {
  const ch = await startedProject(w, o);
  await runLastTask(w);
  return ch;
}

/** The page's side: each part sealed under the project key with its object name bound in. */
async function sealPart(ch, page, part, plain) {
  return WT.encryptBytes(ch.ck, plain, { job: ch.id, name: drawRel(page, part) });
}

/** The browser's PUT through a link (the fake store takes it at the link's key). -> the key */
async function putThrough(w, link, bytes) {
  const u = new URL(link.url);
  const key = decodeURIComponent(u.pathname.replace(/^\/bucket0\//, ""));
  assert.equal(bytes.length, link.size, "the browser sends exactly the size the link binds");
  await w.r2.put(key, bytes, { httpMetadata: { contentType: link.headers["Content-Type"] } });
  return key;
}

const links = (w, ch, body, user = ch.user || USER) => w.call("POST", `/api/projects/${ch.id}/draw/links`, { body, user });

test("object names, the parts and their sealed caps", () => {
  assert.equal(drawRel("001", "json"), "draw/001.json");
  assert.equal(drawRel("001", "mul"), "draw/001.mul.png");
  assert.equal(drawRel("001", "top"), "draw/001.top.png");
  assert.equal(drawRel("001", "frames"), "draw/001.frames.png");
  assert.deepEqual(parseRel("001.frames.png"), { page: "001", part: "frames" });
  for (const bad of ["001.png", "../001.json", "001.mul.png.x", ".json", "a.b.json", "001.mul"]) assert.equal(parseRel(bad), null, bad);
  const D = drawLimits({});
  assert.equal(partMax("mul", D), sealedLen(24 * MB));
  assert.equal(partMax("json", D), sealedLen(MB));
  assert.equal(D.projectBytes, 1024 * MB);
  assert.equal(D.seconds, 300);
  assert.equal(drawLimits({ LIMIT_DRAW_LAYER_MB: "8", LIMIT_DRAW_PROJECT_MB: "64" }).layerBytes, 8 * MB);
});

test("save -> list -> download links -> the sealed bytes open with the project key; delete; no credits, no task", async () => {
  const w = await makeWorld();
  const ch = await doneProject(w);
  const tables = JSON.stringify(w.supa.tables);
  const tasks = w.modal.tasks.length;
  const plain = { json: new TextEncoder().encode(JSON.stringify({ v: 1, rev: 1, w: 800, h: 1200, frames: [], parts: ["mul"] })),
    mul: new Uint8Array(5000).fill(7) };
  const sealed = { json: await sealPart(ch, "001", "json", plain.json), mul: await sealPart(ch, "001", "mul", plain.mul) };
  const r = await links(w, ch, { page: "001", put: [{ part: "mul", size: sealed.mul.length }, { part: "json", size: sealed.json.length }] });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  assert.deepEqual(Object.keys(r.data).sort(), ["deleted", "expires", "put"]);
  assert.deepEqual(r.data.deleted, []);
  assert.equal(r.data.expires, 300);
  assert.equal(r.headers.get("Cache-Control"), "no-store");
  const m = r.data.put.mul;
  const u = new URL(m.url);
  assert.equal(u.host, "acct0.r2.cloudflarestorage.com");
  assert.equal(u.pathname, `/bucket0/ch/${USER}/${ch.id}/draw/001.mul.png`);
  assert.equal(u.searchParams.get("X-Amz-SignedHeaders"), "content-length;content-type;host");
  assert.equal(u.searchParams.get("X-Amz-Expires"), "300");
  assert.deepEqual(m.headers, { "Content-Type": "application/octet-stream" });
  assert.equal(m.size, sealed.mul.length);
  assert.equal(m.max_bytes, sealedLen(24 * MB));
  assert.equal(r.data.put.json.max_bytes, sealedLen(MB));
  assert.equal(new URL(r.data.put.json.url).pathname, `/bucket0/ch/${USER}/${ch.id}/draw/001.json`);
  // the sizes differ: so do the signatures (the store takes a body of that size only)
  const other = await links(w, ch, { page: "001", put: [{ part: "mul", size: sealed.mul.length + 1 }] });
  assert.notEqual(new URL(other.data.put.mul.url).searchParams.get("X-Amz-Signature"), u.searchParams.get("X-Amz-Signature"));
  await putThrough(w, m, sealed.mul);
  await putThrough(w, r.data.put.json, sealed.json);
  // what the store holds is sealed: no PNG signature, no readable JSON
  const stored = w.r2.objects.get(`ch/${USER}/${ch.id}/draw/001.json`).bytes;
  assert.equal(new TextDecoder().decode(stored.slice(0, 4)), "WTN1");
  assert.ok(!new TextDecoder().decode(stored).includes("frames"));
  const l = await w.call("GET", `/api/projects/${ch.id}/draw`);
  assert.equal(l.status, 200);
  assert.deepEqual(l.data, { pages: { "001": ["json", "mul"] }, bytes: sealed.mul.length + sealed.json.length, max_bytes: 1024 * MB });
  const g = await w.call("GET", `/api/projects/${ch.id}/draw/links?page=001`);
  assert.equal(g.status, 200);
  assert.deepEqual(Object.keys(g.data.get), ["json", "mul"]);
  assert.equal(g.data.expires, 300);
  const gu = new URL(g.data.get.mul.url);
  assert.equal(gu.pathname, `/bucket0/ch/${USER}/${ch.id}/draw/001.mul.png`);
  assert.equal(gu.searchParams.get("X-Amz-Expires"), "300");
  assert.equal(gu.searchParams.get("X-Amz-Date"), new Date(w.now).toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, ""),
    "signed now, not at the half hour: a rewritten layer gets a new address");
  assert.equal(g.data.get.mul.size, sealed.mul.length);
  const back = w.r2.objects.get(decodeURIComponent(gu.pathname.replace(/^\/bucket0\//, ""))).bytes;
  assert.deepEqual(await WT.decryptBytes(ch.ck, back, { job: ch.id, name: "draw/001.mul.png" }), plain.mul);
  await assert.rejects(WT.decryptBytes(ch.ck, back, { job: ch.id, name: "draw/002.mul.png" }), "bound to its own name");
  // a page without drawing: no links; the other page's list is empty
  assert.deepEqual((await w.call("GET", `/api/projects/${ch.id}/draw/links?page=002`)).data.get, {});
  // delete a part at once, put another in the same request
  const d = await links(w, ch, { page: "001", del: ["mul"], put: [{ part: "top", size: 100 }] });
  assert.equal(d.status, 200, JSON.stringify(d.data));
  assert.deepEqual(d.data.deleted, ["mul"]);
  assert.deepEqual(Object.keys(d.data.put), ["top"]);
  assert.ok(!w.r2.objects.has(`ch/${USER}/${ch.id}/draw/001.mul.png`));
  const d2 = await links(w, ch, { page: "001", del: ["json", "top", "frames"] });   // parts not there: fine
  assert.deepEqual([d2.status, d2.data.deleted, d2.data.put], [200, ["json", "top", "frames"], {}]);
  assert.deepEqual((await w.call("GET", `/api/projects/${ch.id}/draw`)).data.pages, {});
  assert.equal(JSON.stringify(w.supa.tables), tables, "no credit moved");
  assert.equal(w.modal.tasks.length, tasks, "no GPU task");
});

test("refusals: another user's project, page, part, size, caps", async () => {
  const w = await makeWorld({ env: { LIMIT_DRAW_PROJECT_MB: "1" } });
  const ch = await doneProject(w);
  const theirs = await doneProject(w, { user: OTHER });
  // another user's project: as every project route answers
  for (const [method, path, body] of [["POST", `/api/projects/${theirs.id}/draw/links`, { page: "001", put: [{ part: "mul", size: 100 }] }],
    ["GET", `/api/projects/${theirs.id}/draw/links?page=001`], ["GET", `/api/projects/${theirs.id}/draw`],
    ["GET", "/api/projects/not-an-id/draw"], ["GET", "/api/projects/20261124-030000_aaaaaa/draw"]]) {
    const r = await w.call(method, path, { body });
    assert.deepEqual([r.status, r.data.code], [404, "no_project"], path);
  }
  assert.equal((await links(w, theirs, { page: "001", put: [{ part: "mul", size: 100 }] })).status, 200, "its owner gets links");
  const refused = [
    [{ page: "009", put: [{ part: "mul", size: 100 }] }, 400, "bad_page"],     // the project has 2 pages
    [{ page: "001.png", put: [{ part: "mul", size: 100 }] }, 400, "bad_page"],
    [{ page: "../001", put: [{ part: "mul", size: 100 }] }, 400, "bad_page"],
    [{ page: "", put: [{ part: "mul", size: 100 }] }, 400, "bad_page"],
    [{ put: [{ part: "mul", size: 100 }] }, 400, "bad_page"],
    [{ page: "009", del: ["mul"] }, 400, "bad_page"],
    [{ page: "001", put: [{ part: "under", size: 100 }] }, 400, "bad_part"],
    [{ page: "001", put: ["mul"] }, 400, "bad_part"],
    [{ page: "001", put: [{ part: "mul", size: 100 }, { part: "mul", size: 100 }] }, 400, "bad_part"],
    [{ page: "001", put: [{ part: "mul", size: 100 }], del: ["mul"] }, 400, "bad_part"],
    [{ page: "001", del: ["json", "json"] }, 400, "bad_part"],
    [{ page: "001", del: "mul" }, 400, "bad_part"],
    [{ page: "001" }, 400, "bad_part"],
    [{ page: "001", put: [{ part: "mul", size: 10 }] }, 400, "bad_draw_size"],
    [{ page: "001", put: [{ part: "mul", size: "100" }] }, 400, "bad_draw_size"],
    [{ page: "001", put: [{ part: "mul", size: 1.5e3 + 0.5 }] }, 400, "bad_draw_size"],
    [{ page: "001", put: [{ part: "mul", size: sealedLen(24 * MB) + 1 }] }, 413, "draw_too_large"],
    [{ page: "001", put: [{ part: "json", size: sealedLen(MB) + 1 }] }, 413, "draw_too_large"],
  ];
  for (const [body, status, code] of refused) {
    const r = await links(w, ch, body);
    assert.deepEqual([r.status, r.data.code], [status, code], JSON.stringify(body));
  }
  for (const q of ["page=009", "page=..%2F001", "", "page=001.json"]) {
    const r = await w.call("GET", `/api/projects/${ch.id}/draw/links?${q}`);
    assert.deepEqual([r.status, r.data.code], [400, "bad_page"], q);
  }
  // the project's bound (1 MB here): what stays plus what is put
  const base = `ch/${USER}/${ch.id}/draw/`;
  await w.r2.put(`${base}001.mul.png`, new Uint8Array(700 * 1024));
  const full = await links(w, ch, { page: "002", put: [{ part: "mul", size: 400 * 1024 }] });
  assert.deepEqual([full.status, full.data.code, full.data.max_mb], [413, "draw_full", 1]);
  assert.equal((await links(w, ch, { page: "001", put: [{ part: "mul", size: 900 * 1024 }] })).status, 200, "a part replaced counts once");
  // that link is still open and may put 900 KB there: another 300 KB would pass the bound until it has expired
  const open = await links(w, ch, { page: "002", put: [{ part: "mul", size: 300 * 1024 }] });
  assert.deepEqual([open.status, open.data.code], [413, "draw_full"]);
  w.now += 5 * 60 * 1000 + 1000;   // unused and expired: the stored 700 KB count again
  assert.equal((await links(w, ch, { page: "002", put: [{ part: "mul", size: 300 * 1024 }] })).status, 200);
  // a project not lettered yet: nothing to draw over
  const fresh = await startedProject(w);
  assert.equal((await links(w, fresh, { page: "001", put: [{ part: "mul", size: 100 }] })).data.code, "bad_page");
});

test("upload links still open count toward the project's bound: links asked for first and used afterwards cannot pass it", async () => {
  const w = await makeWorld({ env: { LIMIT_DRAW_PROJECT_MB: "1" } });
  const ch = await doneProject(w);
  const other = await doneProject(w);
  const K = 1024, key = `u/${USER}/drawopen.json`;
  const first = await links(w, ch, { page: "001", put: [{ part: "mul", size: 900 * K }] });
  assert.equal(first.status, 200);
  const second = await links(w, ch, { page: "002", put: [{ part: "mul", size: 900 * K }] });
  assert.deepEqual([second.status, second.data.code, second.data.max_mb], [413, "draw_full", 1], "the first link is open: no second 900 KB");
  // the list: ids, the part, a size and a time; nothing else
  const rec = w.r2.json(key);
  assert.deepEqual(rec, { v: 1, open: [[ch.id, "001", "mul", 900 * K, Math.ceil(w.now / 1000) + 300]] });
  // the same object asked for again (a retry, a smaller layer) counts once, as the largest; another project has its own bound
  assert.equal((await links(w, ch, { page: "001", put: [{ part: "mul", size: 500 * K }] })).status, 200);
  assert.equal((await links(w, ch, { page: "001", put: [{ part: "top", size: 100 * K }] })).status, 200);
  assert.equal((await links(w, ch, { page: "001", put: [{ part: "frames", size: 100 * K }] })).data.code, "draw_full", "900 + 100 + 100 KB");
  assert.equal((await links(w, other, { page: "001", put: [{ part: "mul", size: 900 * K }] })).status, 200);
  // removing the part does not close its open link (the link still works): it keeps counting until it expires
  assert.equal((await links(w, ch, { page: "001", del: ["mul"] })).status, 200);
  assert.equal((await links(w, ch, { page: "002", put: [{ part: "mul", size: 200 * K }] })).data.code, "draw_full");
  // the first link used: the stored object and its link are one object, counted once
  await putThrough(w, first.data.put.mul, new Uint8Array(900 * K));
  assert.equal((await links(w, ch, { page: "002", put: [{ part: "mul", size: 200 * K }] })).data.code, "draw_full");
  assert.equal((await links(w, ch, { page: "001", put: [{ part: "json", size: 20 * K }] })).status, 200, "900 + 100 + 20 KB");
  // five minutes later every link has expired: the list holds only what is asked now, the stored 900 KB still count
  w.now += 5 * 60 * 1000 + 1000;
  assert.equal((await links(w, ch, { page: "002", put: [{ part: "mul", size: 200 * K }] })).data.code, "draw_full");
  const small = await links(w, ch, { page: "002", put: [{ part: "mul", size: 100 * K }] });
  assert.equal(small.status, 200);
  assert.deepEqual(w.r2.json(key).open.map((e) => e.slice(0, 4)), [[ch.id, "002", "mul", 100 * K]]);
  // two saves at once for the last room: one gets the link
  w.now += 5 * 60 * 1000 + 1000;
  const both = await Promise.all([links(w, ch, { page: "002", put: [{ part: "top", size: 100 * K }] }),
    links(w, ch, { page: "002", put: [{ part: "frames", size: 100 * K }] })]);
  assert.deepEqual(both.map((r) => r.status).sort(), [200, 413]);
});

test("a stored object over its part's cap (a link misused) is left out of the list and removed at the next save", async () => {
  const w = await makeWorld({ env: { LIMIT_DRAW_LAYER_MB: "1" } });
  const ch = await doneProject(w);
  const base = `ch/${USER}/${ch.id}/draw/`;
  await w.r2.put(`${base}001.top.png`, new Uint8Array(sealedLen(MB) + 1));
  await w.r2.put(`${base}001.json`, new Uint8Array(200));
  await w.r2.put(`${base}notes.txt`, new Uint8Array(10));
  assert.deepEqual((await w.call("GET", `/api/projects/${ch.id}/draw`)).data.pages, { "001": ["json"] });
  assert.deepEqual(Object.keys((await w.call("GET", `/api/projects/${ch.id}/draw/links?page=001`)).data.get), ["json"]);
  assert.equal((await links(w, ch, { page: "002", put: [{ part: "json", size: 100 }] })).status, 200);
  assert.deepEqual(w.r2.keys(base), [`${base}001.json`]);
});

test("rate limit on drawing saves (RATE_DRAW, key = user); reads are not counted", async () => {
  const w = await makeWorld({ env: { RATE_DRAW: new FakeLimiter(2) } });
  const ch = await doneProject(w);
  const body = { page: "001", put: [{ part: "json", size: 100 }] };
  assert.equal((await links(w, ch, body)).status, 200);
  assert.equal((await links(w, ch, body)).status, 200);
  const r = await links(w, ch, body);
  assert.deepEqual([r.status, r.data.code], [429, "rate_limited_draw"]);
  assert.equal((await w.call("GET", `/api/projects/${ch.id}/draw/links?page=001`)).status, 200);
  assert.equal((await w.call("GET", `/api/projects/${ch.id}/draw`)).status, 200);
  assert.equal(w.env.RATE_DRAW.counts.get(USER), 2);
});

test("drawing while a task runs on the project is allowed (the job never touches draw/)", async () => {
  const w = await makeWorld();
  const ch = await doneProject(w);
  const s = await sendTask(w, ch, "redo", { page: "001", what: "translate" });
  assert.equal(s.status, 200, JSON.stringify(s.data));
  assert.equal((await w.call("POST", `/api/projects/${ch.id}/edit`, { body: { envelope: {} } })).data.code, "busy");
  const sealed = await sealPart(ch, "001", "mul", new Uint8Array(300).fill(1));
  const r = await links(w, ch, { page: "001", put: [{ part: "mul", size: sealed.length }] });
  assert.equal(r.status, 200);
  await putThrough(w, r.data.put.mul, sealed);
  await runLastTask(w);   // the stand-in GPU job does the redo
  assert.deepEqual(w.r2.objects.get(`ch/${USER}/${ch.id}/draw/001.mul.png`).bytes, sealed);
});

test("a project being deleted gives no links; deleting the project or the account removes draw/ with the rest", async () => {
  const w = await makeWorld();
  const ch = await doneProject(w);
  const keep = await doneProject(w);
  for (const c of [ch, keep]) await w.r2.put(`ch/${USER}/${c.id}/draw/001.json`, await sealPart(c, "001", "json", new Uint8Array(50)));
  // a delete cut short half-way leaves the row marked
  const rows = w.r2.json(`u/${USER}/jobs.json`);
  await w.r2.put(`u/${USER}/jobs.json`, JSON.stringify(rows.map((r) => (r.id === ch.id ? { ...r, deleting: 1700000000 } : r))));
  for (const [method, path, body] of [["POST", `/api/projects/${ch.id}/draw/links`, { page: "001", put: [{ part: "mul", size: 100 }] }],
    ["GET", `/api/projects/${ch.id}/draw/links?page=001`], ["GET", `/api/projects/${ch.id}/draw`]]) {
    const r = await w.call(method, path, { body });
    assert.deepEqual([r.status, r.data.code], [409, "deleting"], path);
  }
  const listed = (await w.call("GET", "/api/projects")).data.jobs.find((j) => j.id === ch.id);
  assert.equal(listed.deleting, 1, "the list says that it is going, not since when");
  assert.equal((await w.call("POST", `/api/projects/${ch.id}/delete`, { body: {} })).status, 200);
  assert.deepEqual(w.r2.keys(`ch/${USER}/${ch.id}/`), []);
  assert.equal(w.r2.keys(`ch/${USER}/${keep.id}/draw/`).length, 1, "the other project's drawing stays");
  assert.equal((await w.call("GET", `/api/projects/${ch.id}/draw`)).data.code, "no_project");
  // a plain delete marks the row before the objects go (and removes it after)
  const third = await doneProject(w);
  const seen = [];
  const put0 = w.r2.put.bind(w.r2);
  w.r2.put = async (key, value, opts) => {
    if (key === `u/${USER}/jobs.json`) seen.push(JSON.parse(typeof value === "string" ? value : new TextDecoder().decode(value)).find((r) => r.id === third.id) || null);
    return put0(key, value, opts);
  };
  await w.call("POST", `/api/projects/${third.id}/delete`, { body: {} });
  w.r2.put = put0;
  assert.ok(seen.length >= 2 && seen[0] && seen[0].deleting > 0 && seen.at(-1) === null, JSON.stringify(seen));
  // the account: every project's draw/ goes with the rest
  assert.equal((await w.call("POST", "/api/account/delete", { body: {} })).status, 200);
  assert.deepEqual(w.r2.keys(`ch/${USER}/`), []);
});

test("the drawing routes log nothing on success or refusal", async () => {
  const w = await makeWorld();
  const ch = await doneProject(w);
  const lines = [];
  const orig = [console.log, console.error, console.warn, console.info];
  console.log = console.error = console.warn = console.info = (...a) => lines.push(a.join(" "));
  try {
    await links(w, ch, { page: "001", put: [{ part: "mul", size: 100 }] });
    await links(w, ch, { page: "009", put: [{ part: "mul", size: 100 }] });
    await w.call("GET", `/api/projects/${ch.id}/draw/links?page=001`);
    await w.call("GET", `/api/projects/${ch.id}/draw`);
  } finally {
    [console.log, console.error, console.warn, console.info] = orig;
  }
  assert.deepEqual(lines, []);
});

// ---------------------------------------------------------------- the undo / redo snapshots of a page's drawing
const hp = (n, layer = "mul") => `h${String(n).padStart(4, "0")}.${layer}`;

test("snapshot names: h<NNNN>.<layer>, one spelling per number, a layer's cap; the request bounds", () => {
  assert.equal(drawRel("001", "h0007.mul"), "draw/001.h0007.mul.png");
  assert.equal(drawRel("001", "h12345.frames"), "draw/001.h12345.frames.png");
  assert.deepEqual(parseRel("001.h0007.mul.png"), { page: "001", part: "h0007.mul" });
  assert.deepEqual(parseRel("p-2.h0000.top.png"), { page: "p-2", part: "h0000.top" });
  assert.deepEqual(parseRel("001.h10000.frames.png"), { page: "001", part: "h10000.frames" });
  for (const bad of ["001.h007.mul.png", "001.h00007.mul.png", "001.h0007.json", "001.h0007.png", "001.hx007.mul.png",
    "001.h0007.under.png", "001.h0007.mul", "001.h-007.mul.png", "001.h0007.mul.png.png", ".h0007.mul.png"]) assert.equal(parseRel(bad), null, bad);
  assert.equal(histLayer("h0007.top"), "top");
  for (const p of ["mul", "json", "h007.mul", "h0007.json", null]) assert.equal(histLayer(p), null, String(p));
  const D = drawLimits({});
  assert.equal(partMax("h0007.mul", D), partMax("mul", D));
  assert.deepEqual([HIST_MAX, PUT_MAX, DEL_MAX, GET_MAX], [32, 10, 4 + 3 * 32, 12]);
});

test("snapshots: put with the layer in one request, sealed and bound to their own name, listed, downloaded only when named", async () => {
  const w = await makeWorld();
  const ch = await doneProject(w);
  const plain = new Uint8Array(4000).fill(9);
  const parts = { mul: await sealPart(ch, "001", "mul", plain), [hp(7)]: await sealPart(ch, "001", hp(7), plain),
    [hp(7, "top")]: await sealPart(ch, "001", hp(7, "top"), plain), json: await sealPart(ch, "001", "json", new Uint8Array(300)) };
  const r = await links(w, ch, { page: "001", put: Object.entries(parts).map(([part, b]) => ({ part, size: b.length })) });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  assert.deepEqual(Object.keys(r.data.put).sort(), ["h0007.mul", "h0007.top", "json", "mul"]);
  assert.equal(new URL(r.data.put[hp(7)].url).pathname, `/bucket0/ch/${USER}/${ch.id}/draw/001.h0007.mul.png`);
  assert.equal(r.data.put[hp(7)].max_bytes, sealedLen(24 * MB), "a snapshot's cap is a layer's");
  for (const [part, b] of Object.entries(parts)) await putThrough(w, r.data.put[part], b);
  // the listing names them after the four parts; the bytes count them
  const l = await w.call("GET", `/api/projects/${ch.id}/draw`);
  assert.deepEqual(l.data.pages, { "001": ["json", "mul", "h0007.mul", "h0007.top"] });
  assert.equal(l.data.bytes, Object.values(parts).reduce((n, b) => n + b.length, 0));
  // a view's links: the drawing in force only, the snapshots named (names and sizes) so the tab can find leftovers
  const g = await w.call("GET", `/api/projects/${ch.id}/draw/links?page=001`);
  assert.deepEqual(Object.keys(g.data.get), ["json", "mul"]);
  assert.deepEqual(g.data.hist, { "h0007.mul": parts[hp(7)].length, "h0007.top": parts[hp(7, "top")].length });
  // an undo: links for the named snapshots only (one not there: no link)
  const u = await w.call("GET", `/api/projects/${ch.id}/draw/links?page=001&parts=h0007.mul,h0009.mul`);
  assert.equal(u.status, 200, JSON.stringify(u.data));
  assert.deepEqual(Object.keys(u.data.get), ["h0007.mul"]);
  const key = decodeURIComponent(new URL(u.data.get[hp(7)].url).pathname.replace(/^\/bucket0\//, ""));
  const back = w.r2.objects.get(key).bytes;
  assert.deepEqual(await WT.decryptBytes(ch.ck, back, { job: ch.id, name: "draw/001.h0007.mul.png" }), plain);
  // bound to its own name: another step's, another layer's, another page's or the layer's name does not open it
  for (const name of ["draw/001.h0008.mul.png", "draw/001.h0007.top.png", "draw/002.h0007.mul.png", "draw/001.mul.png"])
    await assert.rejects(WT.decryptBytes(ch.ck, back, { job: ch.id, name }), name);
  for (const q of ["parts=h007.mul", "parts=h0007.mul,h0007.mul", "parts=", "parts=h0007.json",
    "parts=" + Array.from({ length: GET_MAX + 1 }, (_, i) => hp(i + 1)).join(",")]) {
    const b = await w.call("GET", `/api/projects/${ch.id}/draw/links?page=001&${q}`);
    assert.deepEqual([b.status, b.data.code], [400, "bad_part"], q);
  }
  // the bounds of one request: the four parts + 6
  const many = (n) => Array.from({ length: n }, (_, i) => ({ part: hp(20 + i), size: 100 }));
  assert.equal((await links(w, ch, { page: "001", put: [{ part: "json", size: 100 }, ...many(PUT_MAX - 1)] })).status, 200);
  assert.equal((await links(w, ch, { page: "001", put: many(PUT_MAX + 1) })).data.code, "bad_part");
  for (const bad of [[{ part: "h007.mul", size: 100 }], [{ part: "h0007.json", size: 100 }], [{ part: hp(7), size: 100 }, { part: hp(7), size: 100 }]])
    assert.equal((await links(w, ch, { page: "001", put: bad })).data.code, "bad_part", JSON.stringify(bad));
  assert.equal((await links(w, ch, { page: "001", put: [{ part: hp(7), size: sealedLen(24 * MB) + 1 }] })).data.code, "draw_too_large");
  assert.equal((await links(w, ch, { page: "009", put: [{ part: hp(7), size: 100 }] })).data.code, "bad_page", "a page the project lacks");
  // deletes name them (at most everything a page can hold)
  const d = await links(w, ch, { page: "001", del: [hp(7), hp(7, "top"), hp(99)] });
  assert.deepEqual([d.status, d.data.deleted], [200, [hp(7), hp(7, "top"), hp(99)]]);
  assert.deepEqual((await w.call("GET", `/api/projects/${ch.id}/draw`)).data.pages["001"], ["json", "mul"]);
  const all = Array.from({ length: DEL_MAX }, (_, i) => hp(i + 1, ["mul", "top", "frames"][i % 3]));
  assert.equal((await links(w, ch, { page: "001", del: all })).status, 200);
  assert.equal((await links(w, ch, { page: "001", del: [...all, "h9999.mul"] })).data.code, "bad_part");
});

test("a page holds at most HIST_MAX snapshots of each layer (draw_steps_full); a removal in the same request makes room", async () => {
  const w = await makeWorld();
  const ch = await doneProject(w);
  const base = `ch/${USER}/${ch.id}/draw/`;
  for (let n = 1; n <= HIST_MAX; n++) await w.r2.put(`${base}001.${hp(n)}.png`, new Uint8Array(100));
  const r = await links(w, ch, { page: "001", put: [{ part: hp(HIST_MAX + 1), size: 100 }, { part: "json", size: 100 }] });
  assert.deepEqual([r.status, r.data.code, r.data.max_steps], [413, "draw_steps_full", HIST_MAX]);
  assert.ok(!w.r2.json(`u/${USER}/drawopen.json`), "a refused request opens no link");
  // the same name again is the same object; another layer, another page and a request without a mul snapshot have room
  assert.equal((await links(w, ch, { page: "001", put: [{ part: hp(HIST_MAX), size: 100 }] })).status, 200);
  assert.equal((await links(w, ch, { page: "001", put: [{ part: hp(HIST_MAX + 1, "top"), size: 100 }] })).status, 200);
  assert.equal((await links(w, ch, { page: "002", put: [{ part: hp(HIST_MAX + 1), size: 100 }] })).status, 200);
  assert.equal((await links(w, ch, { page: "001", put: [{ part: "json", size: 100 }, { part: "mul", size: 100 }] })).status, 200);
  // the oldest removed in the same request: room for the new one
  const ok = await links(w, ch, { page: "001", put: [{ part: hp(HIST_MAX + 1), size: 100 }], del: [hp(1)] });
  assert.deepEqual([ok.status, ok.data.deleted], [200, [hp(1)]]);
  assert.ok(!w.r2.objects.has(`${base}001.${hp(1)}.png`));
});

test("snapshots count toward the project's bound like every drawing object, open links included", async () => {
  const w = await makeWorld({ env: { LIMIT_DRAW_PROJECT_MB: "1" } });
  const ch = await doneProject(w);
  const K = 1024;
  // a save: the layer and its snapshot (two seals of one picture) count both
  const first = await links(w, ch, { page: "001", put: [{ part: "mul", size: 400 * K }, { part: hp(1), size: 400 * K }] });
  assert.equal(first.status, 200);
  assert.deepEqual(w.r2.json(`u/${USER}/drawopen.json`).open.map((e) => e.slice(1, 4)), [["001", "mul", 400 * K], ["001", hp(1), 400 * K]]);
  assert.equal((await links(w, ch, { page: "001", put: [{ part: hp(2), size: 300 * K }] })).data.code, "draw_full", "two open 400 KB links + 300 KB");
  await putThrough(w, first.data.put.mul, new Uint8Array(400 * K));
  await putThrough(w, first.data.put[hp(1)], new Uint8Array(400 * K));
  // removing the snapshot does not close its open link: it counts until it expires
  assert.equal((await links(w, ch, { page: "001", del: [hp(1)] })).status, 200);
  assert.equal((await links(w, ch, { page: "001", put: [{ part: hp(2), size: 300 * K }] })).data.code, "draw_full");
  w.now += 5 * 60 * 1000 + 1000;
  assert.equal((await links(w, ch, { page: "001", put: [{ part: hp(2), size: 300 * K }] })).status, 200, "expired: the stored layer + the new snapshot");
  // a stored snapshot removed in the request that asks for a new one makes room at once (no open link left on it)
  w.now += 5 * 60 * 1000 + 1000;
  await w.r2.put(`ch/${USER}/${ch.id}/draw/001.${hp(2)}.png`, new Uint8Array(300 * K));
  assert.equal((await links(w, ch, { page: "001", put: [{ part: hp(3), size: 500 * K }] })).data.code, "draw_full");
  assert.equal((await links(w, ch, { page: "001", put: [{ part: hp(3), size: 500 * K }], del: [hp(2)] })).status, 200);
});

test("leftovers: a name under draw/ that fits neither pattern is removed at the next link request; snapshots stay", async () => {
  const w = await makeWorld();
  const ch = await doneProject(w);
  const base = `ch/${USER}/${ch.id}/draw/`;
  const keep = [`${base}001.json`, `${base}001.${hp(3)}.png`, `${base}001.${hp(3, "frames")}.png`, `${base}002.h10001.top.png`];
  const odd = [`${base}001.h007.mul.png`, `${base}001.h00003.mul.png`, `${base}001.h0003.json`, `${base}001.h0003.png`, `${base}notes.txt`];
  for (const k of [...keep, ...odd]) await w.r2.put(k, new Uint8Array(200));
  assert.deepEqual((await w.call("GET", `/api/projects/${ch.id}/draw`)).data.pages, { "001": ["json", hp(3, "frames"), hp(3)], "002": ["h10001.top"] });
  assert.equal((await links(w, ch, { page: "001", put: [{ part: "json", size: 100 }] })).status, 200);
  assert.deepEqual(w.r2.keys(base).sort(), [...keep].sort());
});

test("deleting the project or the account removes the snapshots with the rest (prefix deletes)", async () => {
  const w = await makeWorld();
  const ch = await doneProject(w);
  const keep = await doneProject(w);
  for (const c of [ch, keep])
    for (const part of ["json", "mul", hp(1), hp(2, "top"), "h10000.frames"]) await w.r2.put(`ch/${USER}/${c.id}/draw/001${drawRel("001", part).slice(8)}`, await sealPart(c, "001", part, new Uint8Array(50)));
  assert.equal(w.r2.keys(`ch/${USER}/${ch.id}/draw/`).length, 5);
  assert.equal((await w.call("POST", `/api/projects/${ch.id}/delete`, { body: {} })).status, 200);
  assert.deepEqual(w.r2.keys(`ch/${USER}/${ch.id}/`), []);
  assert.equal(w.r2.keys(`ch/${USER}/${keep.id}/draw/`).length, 5, "the other project's snapshots stay");
  assert.equal((await w.call("POST", "/api/account/delete", { body: {} })).status, 200);
  assert.deepEqual(w.r2.keys(`ch/${USER}/`), []);
});
