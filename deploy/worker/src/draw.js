// SPDX-License-Identifier: AGPL-3.0-only
// The page's drawing layers in the hosted service (CONTRACT §5.2 "Drawing layers"). Per page up to four objects of the
// drawing in force under ch/<user>/<job>/draw/: <page>.json, <page>.mul.png, <page>.top.png, <page>.frames.png, and the
// snapshots of its undo / redo steps, <page>.h<NNNN>.mul.png, .top.png, .frames.png (NNNN = the step's number, four
// digits or more; at most HIST_MAX of each layer a page). Each is sealed in the browser under the project key with that path
// inside the project bound in (CRYPTO_FORMAT §8), like every other project object. The browser writes and reads them
// straight to and from the store through the short-lived links made here: no layer byte passes through the Worker, which
// sees page names, part names and sealed sizes only. The GPU job never opens, sends or removes them (deploy/r2sync.py
// BROWSER_DIRS). Drawing costs no credits and needs no task, so the routes also answer while a task runs on the project
// (the job's files and these never overlap).
import { err, json, readJSON, NO_CACHE } from "./http.js";
import { readRows, chKey, ID_RE } from "./projects.js";
import { sealedSize, SEALED_MIN, UPLOAD_TYPE } from "./limits.js";

/** The parts of the drawing in force. */
export const PARTS = ["json", "mul", "top", "frames"];
export const PART_FILE = { json: ".json", mul: ".mul.png", top: ".top.png", frames: ".frames.png" };
/** The layers a history snapshot can hold; a snapshot's part name is h<NNNN>.<layer> (h0007.mul). */
export const HIST_LAYERS = ["mul", "top", "frames"];
/** Snapshots of one layer a page may hold: 30 kept steps + the base (the state below the oldest) + the step being saved
 * (its snapshot is uploaded before the one it replaces is removed, so a cut-off save never leaves a history that names a
 * removed object). */
export const HIST_MAX = 32;
/** Parts a request may name: put (the four parts + a save's snapshots, at most two of each layer: the new step's and, the
 * first time a layer enters the history, the state before it) and del (everything a page can hold); get (one undo / redo
 * reads at most one snapshot per layer: some room). */
export const PUT_MAX = PARTS.length + 6;
export const DEL_MAX = PARTS.length + HIST_LAYERS.length * HIST_MAX;
export const GET_MAX = 12;
// a page = the pipeline's page name (001, 002 …: the stem of out/<page>.png); no dot, so an object name parses one way.
// A step number has one spelling only (four digits, more without a leading zero): one object per number and layer
export const PAGE_RE = /^[A-Za-z0-9][A-Za-z0-9-]{0,63}$/;
const HIST_RE = /^h(\d{4}|[1-9]\d{4,8})\.(mul|top|frames)$/;
const OBJ_RE = /^([A-Za-z0-9][A-Za-z0-9-]{0,63})\.(json|mul\.png|top\.png|frames\.png|h(?:\d{4}|[1-9]\d{4,8})\.(?:mul|top|frames)\.png)$/;
const PART_OF = { json: "json", "mul.png": "mul", "top.png": "top", "frames.png": "frames" };
const MB = 1024 * 1024;
const num = (v, d) => (v === undefined || v === null || v === "" || !Number.isFinite(+v) ? d : +v);

/** A part's name -> its snapshot layer (h0007.mul -> mul), null for a part of the drawing in force or no part. */
export function histLayer(part) {
  const m = typeof part === "string" ? HIST_RE.exec(part) : null;
  return m ? m[2] : null;
}
const isPart = (p) => typeof p === "string" && (PARTS.includes(p) || HIST_RE.test(p));

/**
 * The drawing limits (each can be changed through a [vars] entry). Plaintext sizes; the sealed cap adds the format's
 * overhead. One RGBA PNG layer of a 4000 x 6000 page with paint on it stays well under 24 MB (a snapshot is a layer); the
 * frame list's JSON under 1 MB; all drawing of one project together, snapshots included, under 1 GB (the store's bound per
 * project: the Worker keeps no byte count per user, so the project's draw/ listing is summed at each save).
 */
export function drawLimits(env = {}) {
  return {
    layerBytes: num(env.LIMIT_DRAW_LAYER_MB, 24) * MB,
    jsonBytes: num(env.LIMIT_DRAW_JSON_KB, 1024) * 1024,
    projectBytes: num(env.LIMIT_DRAW_PROJECT_MB, 1024) * MB,
    seconds: 5 * 60,   // the life of an upload or download link
  };
}

/** The largest sealed object of a part (a snapshot: a layer's). */
export const partMax = (part, D) => sealedSize(part === "json" ? D.jsonBytes : D.layerBytes);

/** "draw/<page><file>" inside the project: the object's key after ch/<user>/<job>/ and the name bound into its seal. */
export const drawRel = (page, part) => `draw/${page}${PART_FILE[part] || `.${part}.png`}`;

/** A name under draw/ -> {page, part} or null (anything else is not a drawing object). */
export function parseRel(name) {
  const m = OBJ_RE.exec(name);
  return m ? { page: m[1], part: PART_OF[m[2]] || m[2].slice(0, -4) } : null;
}

const noProject = () => err(404, "no_project", "no such project");
const badPage = () => err(400, "bad_page", "no such page in this project");
const badPart = () => err(400, "bad_part", "parts: json, mul, top, frames or h<NNNN>.mul / .top / .frames, each at most once");

async function drawRow(cx, id) {
  if (!ID_RE.test(id || "")) throw noProject();
  const row = (await readRows(cx)).find((r) => r.id === id);
  if (!row) throw noProject();   // also another user's project: its row is not in this list
  if (row.deleting) throw err(409, "deleting", "this project is being deleted");
  return row;
}

function checkPage(v) {
  if (typeof v !== "string" || !PAGE_RE.test(v)) throw badPage();
  return v;
}

function checkParts(v, max) {
  if (v === undefined || v === null) return [];
  if (!Array.isArray(v) || v.length > max) throw badPart();
  const seen = new Set();
  for (const p of v) {
    if (!isPart(p) || seen.has(p)) throw badPart();
    seen.add(p);
  }
  return [...seen];
}

/** put: [{part, size}] (size = the sealed object's bytes, which the upload link binds) -> the same, checked. */
function checkPut(v, D) {
  if (v === undefined || v === null) return [];
  if (!Array.isArray(v) || v.length > PUT_MAX) throw badPart();
  const seen = new Set();
  const out = [];
  for (const x of v) {
    if (!x || typeof x !== "object" || Array.isArray(x) || !isPart(x.part) || seen.has(x.part)) throw badPart();
    seen.add(x.part);
    if (!Number.isSafeInteger(x.size) || x.size < SEALED_MIN)
      throw err(400, "bad_draw_size", "a part's size is not the size of a sealed file", { min: SEALED_MIN });
    if (x.size > partMax(x.part, D))
      throw err(413, "draw_too_large", "a drawing layer is too big", { max_mb: (x.part === "json" ? D.jsonBytes : D.layerBytes) / MB });
    out.push({ part: x.part, size: x.size });
  }
  return out;
}

/** The project's draw/ objects: [{key, name, size, page, part}] (page / part null for a name that is not one). */
async function listDraw(cx, row) {
  const prefix = chKey(cx, row.id, "draw/");
  return (await cx.store.list(prefix)).map((o) => {
    const name = o.key.slice(prefix.length);
    const p = parseRel(name);
    return { key: o.key, name, size: Number(o.size) || 0, page: p ? p.page : null, part: p ? p.part : null };
  });
}

const oversize = (o, D) => !o.part || o.size > partMax(o.part, D);
/** a page's snapshots in storage: {<part>: sealed size} (names and sizes only: the tab finds its leftovers with it) */
const histOf = (objs, page) => Object.fromEntries(objs.filter((o) => o.page === page && histLayer(o.part)).map((o) => [o.part, o.size]));

// u/<user>/drawopen.json = {v, open: [[project id, page, part, sealed size, expiry in seconds] …]}: the upload links
// for drawing layers and snapshots that have not expired yet (ids, a part's name, a size and a time: nothing of a
// drawing). A link lives five minutes, so the list empties itself; it is rewritten (expired entries dropped) at every save.
export const openKey = (cx) => `u/${cx.user}/drawopen.json`;
const openLinks = (cur, now) => (cur && Array.isArray(cur.open) ? cur.open : [])
  .filter((e) => Array.isArray(e) && e.length === 5 && Number(e[4]) > now);
// (a project file being opened, projfile.js: the page stores its drawings before the start, so that the job's end is the last)
const pageExists = (cx, row, page) => (row.open === 1 && !row.started ? true : cx.store.exists(chKey(cx, row.id, `out/${page}.png`)));

// ---------------------------------------------------------------- POST /api/projects/{id}/draw/links
// {page, put: [{part, size}], del: [part]} -> {put: {<part>: {url, headers, size, max_bytes}}, deleted: [part], expires}
export async function putLinks(cx, id, request) {
  const row = await drawRow(cx, id);
  const D = drawLimits(cx.env);
  const body = await readJSON(request);
  const page = checkPage(body.page);
  const put = checkPut(body.put, D);
  const del = checkParts(body.del, DEL_MAX);
  if (!put.length && !del.length) throw badPart();
  if (put.some((x) => del.includes(x.part))) throw badPart();
  const objs = await listDraw(cx, row);
  const mine = objs.filter((o) => o.page === page);
  // a layer is put over the lettered page only; a page the project does not have is refused (its drawing may still be
  // removed, e.g. after the page's picture expired)
  if (put.length ? !(await pageExists(cx, row, page)) : !mine.length && !(await pageExists(cx, row, page))) throw badPage();
  // anything stored that is larger than its part allows (or no drawing object at all) goes: links bind the size, this
  // is the second guard
  const bad = objs.filter((o) => oversize(o, D));
  for (const o of bad) await cx.store.remove(o.key);
  // the page's snapshots of each layer this request puts one of, as they will be after it: what stays and what is put
  for (const layer of HIST_LAYERS) {
    if (!put.some((x) => histLayer(x.part) === layer)) continue;
    const names = new Set(mine.filter((o) => !oversize(o, D) && histLayer(o.part) === layer && !del.includes(o.part)).map((o) => o.part));
    for (const x of put) if (histLayer(x.part) === layer) names.add(x.part);
    if (names.size > HIST_MAX)
      throw err(413, "draw_steps_full", "this page holds as many undo steps of its drawing as it may; remove some first", { max_steps: HIST_MAX });
  }
  // the project's bound: the most its draw/ can come to hold. Each object counts once, as the largest of what is
  // stored there, what an upload link that is still open may put there, and what is put now. The open links are
  // remembered in the user's list (openKey) until they expire, so links asked for first and used afterwards cannot
  // carry the project past its bound
  if (put.length) {
    const now = cx.nowS();
    await cx.store.update(openKey(cx), (cur) => {
      const open = openLinks(cur, now);
      const sizes = new Map();
      const count = (pg, part, size) => sizes.set(`${pg}/${part}`, Math.max(sizes.get(`${pg}/${part}`) || 0, size));
      for (const o of objs) if (!oversize(o, D) && !(o.page === page && del.includes(o.part))) count(o.page, o.part, o.size);
      for (const [job, pg, part, size] of open) if (job === row.id) count(pg, part, size);
      for (const x of put) count(page, x.part, x.size);
      let total = 0;
      for (const size of sizes.values()) total += size;
      if (total > D.projectBytes)
        throw err(413, "draw_full", "this project holds as much drawing as it may; remove some first", { max_mb: D.projectBytes / MB });
      return { v: 1, open: [...open, ...put.map((x) => [row.id, page, x.part, x.size, Math.ceil(now) + D.seconds])] };
    });
  }
  for (const part of del) await cx.store.remove(chKey(cx, row.id, drawRel(page, part)));
  const out = {};
  for (const x of put) {
    out[x.part] = {
      url: await cx.store.putUrl(chKey(cx, row.id, drawRel(page, x.part)), UPLOAD_TYPE, D.seconds, cx.now(), x.size),
      headers: { "Content-Type": UPLOAD_TYPE }, size: x.size, max_bytes: partMax(x.part, D),
    };
  }
  return json({ put: out, deleted: del, expires: D.seconds }, 200, NO_CACHE);
}

// ---------------------------------------------------------------- GET /api/projects/{id}/draw/links?page=<page>[&parts=…]
// -> {get: {<part>: {url, size}}, hist: {<snapshot part>: size}, expires}: download links for the parts of the drawing in
// force that exist, or with parts=h0007.mul,h0003.top (at most GET_MAX) for those of the named ones that exist (an undo /
// redo: a view never downloads a snapshot); hist names the page's snapshots in storage. Signed now: a layer the browser
// rewrote never comes back from a cache under the same address
export async function getLinks(cx, id, url) {
  const row = await drawRow(cx, id);
  const D = drawLimits(cx.env);
  const page = checkPage(url ? url.searchParams.get("page") : null);
  const asked = url && url.searchParams.has("parts") ? checkParts(String(url.searchParams.get("parts")).split(","), GET_MAX) : null;
  const objs = await listDraw(cx, row);
  const mine = objs.filter((o) => o.page === page && !oversize(o, D));
  if (!mine.length && !(await pageExists(cx, row, page))) throw badPage();
  const get = {};
  for (const part of asked || PARTS) {
    const o = mine.find((x) => x.part === part);
    if (o) get[part] = { url: await cx.store.getUrl(o.key, D.seconds, cx.now(), { fresh: true }), size: o.size };
  }
  return json({ get, hist: histOf(mine, page), expires: D.seconds }, 200, NO_CACHE);
}

// ---------------------------------------------------------------- GET /api/projects/{id}/draw
// -> {pages: {<page>: [part …]}, bytes, max_bytes}: which pages carry a drawing (the sealed detail is written by the
// GPU job and cannot say it) and their snapshots (after the four parts, by name); a storage listing of names and sizes,
// nothing opened
export async function pages(cx, id) {
  const row = await drawRow(cx, id);
  const D = drawLimits(cx.env);
  const out = {};
  let bytes = 0;
  for (const o of await listDraw(cx, row)) {
    if (oversize(o, D)) continue;
    (out[o.page] = out[o.page] || []).push(o.part);
    bytes += o.size;
  }
  const rank = (p) => (PARTS.includes(p) ? PARTS.indexOf(p) : PARTS.length);
  for (const p of Object.keys(out)) out[p].sort((a, b) => rank(a) - rank(b) || (a < b ? -1 : a > b ? 1 : 0));
  return json({ pages: out, bytes, max_bytes: D.projectBytes }, 200, NO_CACHE);
}
