// SPDX-License-Identifier: AGPL-3.0-only
// 🎨 The drawing layers in the online service (spec: page drawing edits §3 "Hosted service"; routes docs/CONTRACT.md §5):
// window.drawStore for web/draw.js and the agent tools of this tab, set by cloud.js cloudStart. Each page's drawing is up to
// four objects in the project folder, draw/<page>.json, .mul.png, .top.png, .frames.png, each sealed here under the project
// key with its own name bound in (docs/CRYPTO_FORMAT.md §8), written and read straight from storage through short-lived
// links (POST / GET …/draw/links). The service sees the page name, the part names and the sealed sizes, never a pixel, the
// frame list or a key. The JSON is written last and holds `rev` and the SHA-256 of each layer it names: a layer that does
// not match it (a save cut off, two tabs saving at once, an older object served again) is left out, never shown as if it
// belonged. ↶ ↷ The drawing steps of the page's history (a 💾 Save or 🗑 is one step) are listed in that same sealed JSON
// (`hist`, below); the layers each step left are own sealed objects beside it, draw/<page>.h<NNNN>.<layer>.png, read only
// for an undo or a redo: a reload, another tab or device finds them; web/history_cloud.js merges them with the page's text
// steps. Loaded after keys.js; on a local server nothing here runs (draw.js keeps its own store).
"use strict";
const DRC_PARTS = ["mul", "top", "frames"];
// q: "job|page" -> the tail of that page's calls (one at a time: a load never sees this tab's own half-written save);
// revs: "job|page" -> the highest rev this tab read or wrote (a lower one served again is refused, as keyRevCheck does
// for the detail); gen: the number list() gives a page with drawing (a new one per list, so the viewer's cache follows
// other tabs); bitmaps: the pictures handed out for the viewer, closed when the account leaves the page
const DRC = { q: new Map(), revs: new Map(), gen: 0, bitmaps: new Set(), toastAt: 0 };
// the Worker's refusals of the drawing routes, in the drawing's own words (web/draw_i18n.js "cloud.*")
const DRC_CODES = ["bad_page", "draw_too_large", "draw_full", "deleting", "rate_limited_draw"];

const drcBase = (cid) => `/api/projects/${encodeURIComponent(cid)}/draw`;
// the object's name inside the project folder = the name bound into its seal (part: json, mul, top, frames or a
// snapshot's h<NNNN>.<layer>)
const drcName = (page, part) => `draw/${page}.${part === "json" ? "json" : part + ".png"}`;
const drcMod = () => (typeof drMod === "function" ? drMod() : import("/static/draw_worker.mjs"));
function drcLive(epoch) { if (CLOUD.epoch !== epoch) throw staleErr(); }
function drcSerial(cid, page, fn) {
  const k = cid + "|" + page, p = (DRC.q.get(k) || Promise.resolve()).then(fn, fn), tail = p.catch(() => {});
  DRC.q.set(k, tail);
  tail.then(() => { if (DRC.q.get(k) === tail) DRC.q.delete(k); });
  return p;
}
async function drcSha(bytes) {
  return Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", bytes)), (x) => x.toString(16).padStart(2, "0")).join("");
}
/** Any failure in the page's words with its code kept (e.code); "stale" and a departed account (e.stale) pass as they are.
 * An older JSON served again (CryptError stale) becomes code "replayed": "stale" is kept for "saved from elsewhere". */
function drcErr(e) {
  if (e instanceof WTCrypto.CryptError) { const n = new Error(cryptText(e)); n.code = e.code === "stale" ? "replayed" : e.code; return n; }
  if (!e || e.stale || e.code === "stale") return e;
  const c = e.body?.code;
  if (c) { e.code = c; e.message = DRC_CODES.includes(c) ? dt("cloud." + c, e.body) : c === "bad_part" || c === "bad_draw_size" || c === "draw_steps_full" ? dt("cloud.refused", { code: c }) : e.message; }
  return e;
}
const drcStaleErr = (rev) => Object.assign(new Error(dt("cloud.stale")), { code: "stale", rev });
/** the Worker's "no room": the project's drawing bound, or the page's snapshot count */
const drcFull = (e) => ["draw_full", "draw_steps_full"].includes(e?.body?.code || e?.code);

// ---------------------------------------------------------------- reading
/** the project key (opened once per project; a project that is not open asks for its wrapped key) */
async function drcKey(cid) {
  const have = KEYS.cks.get(cid); if (have) return have.ck;
  let w = MG.job?.id === cid ? MG.job.key : null;
  if (!w) w = (await api(`/api/projects/${encodeURIComponent(cid)}`)).key || null;
  return (await keyCk(cid, w)).ck;
}
async function drcOpen(ck, cid, page, part, link, epoch) {
  const r = await storeFetch(link.url);
  if (!r.ok) throw new Error(t("cloud.fileFail", { status: r.status }));
  const sealed = new Uint8Array(await r.arrayBuffer());
  drcLive(epoch);
  return WTCrypto.decryptBytes(ck, sealed, { job: cid, name: drcName(page, part) });
}
/** The stored drawing of a page, opened: {meta (the JSON or null), get (the parts in storage), have (the page's snapshots in
 * storage: Map name -> sealed size), hist (meta's history, checked against have), bytes: {part: PNG bytes}, mismatch:
 * [parts named by the JSON that are gone or do not match its hash]}. Layers only when withParts; snapshots never. A
 * mismatch is read once more after a moment (another tab's save may be halfway). */
async function drcRead(cid, page, epoch, withParts) {
  const ck = await drcKey(cid); drcLive(epoch);
  const key = cid + "|" + page;
  for (let k = 0; ; k++) {
    const L = await api(`${drcBase(cid)}/links?page=${encodeURIComponent(page)}`), get = L.get || {};
    const have = new Map(Object.entries(L.hist && typeof L.hist === "object" ? L.hist : {}));
    drcLive(epoch);
    if (!get.json) return { meta: null, get, have, hist: null, bytes: {}, mismatch: [] };
    const sealed = await storeFetch(get.json.url);
    if (!sealed.ok) throw new Error(t("cloud.fileFail", { status: sealed.status }));
    const raw = new Uint8Array(await sealed.arrayBuffer()); drcLive(epoch);
    const m = await WTCrypto.decryptJSON(ck, raw, { job: cid, name: drcName(page, "json") });
    drcLive(epoch);
    if (!m || typeof m !== "object" || m.v !== 1 || !Number.isSafeInteger(m.rev) || m.rev < 0) throw new WTCrypto.CryptError("bad_format");
    if (m.rev < (DRC.revs.get(key) || 0)) throw new WTCrypto.CryptError("stale");   // an older JSON served again
    DRC.revs.set(key, m.rev);
    const hist = drcPrune(drcHistOk(m.hist), have);
    const meta = { rev: m.rev, w: Number(m.w) || null, h: Number(m.h) || null, frames: Array.isArray(m.frames) ? m.frames : [],
      parts: DRC_PARTS.filter((p) => Array.isArray(m.parts) && m.parts.includes(p)), sha: m.sha && typeof m.sha === "object" ? m.sha : {}, hist };
    if (!withParts) return { meta, get, have, hist, bytes: {}, mismatch: [] };
    const bytes = {}, mismatch = [];
    for (const p of meta.parts) {
      if (!get[p] || typeof meta.sha[p] !== "string") { mismatch.push(p); continue; }
      const b = await drcOpen(ck, cid, page, p, get[p], epoch);
      if (await drcSha(b) !== meta.sha[p]) { mismatch.push(p); continue; }
      bytes[p] = b;
    }
    if (!mismatch.length || k > 0) return { meta, get, have, hist, bytes, mismatch };
    await new Promise((ok) => setTimeout(ok, 800));
    drcLive(epoch);
  }
}
/** PNG bytes -> what the caller asked for: ImageData with the exact stored values (raw), else an ImageBitmap */
async function drcPic(bytes, raw) {
  if (raw) {
    const p = await (await drcMod()).pngDecode(bytes);
    if (p) return new ImageData(p.data, p.width, p.height);
    return new Blob([bytes], { type: "image/png" });   // (a kind the exact reader leaves to the browser: draw.js reads a Blob)
  }
  const bm = await createImageBitmap(new Blob([bytes], { type: "image/png" }), { premultiplyAlpha: "none", colorSpaceConversion: "none" });
  DRC.bitmaps.add(bm);
  if (DRC.bitmaps.size > 48) DRC.bitmaps.delete(DRC.bitmaps.values().next().value);   // (forgotten, not closed: may still show)
  return bm;
}

// ---------------------------------------------------------------- writing
/** a layer as given (PNG Blob, PNG bytes or ImageData) -> PNG bytes of exactly w × h */
async function drcPNG(v, w, h) {
  let b;
  if (v instanceof Blob) b = new Uint8Array(await v.arrayBuffer());
  else if (v instanceof Uint8Array) b = v;
  else if (v && v.data && v.width) b = new Uint8Array(await (await (await drcMod()).pngEncode(v)).arrayBuffer());
  const sig = [137, 80, 78, 71, 13, 10, 26, 10];
  if (!b || b.length < 24 || sig.some((x, i) => b[i] !== x)) throw Object.assign(new Error(dt("cloud.badPicture")), { code: "bad_picture" });
  const dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
  if (dv.getUint32(16) !== w || dv.getUint32(20) !== h) throw Object.assign(new Error(dt("cloud.badPicture")), { code: "bad_size" });
  return b;
}
async function drcPut(u, bytes, epoch) {   // three tries; the link binds the type and the size (no Content-Length set here)
  const blob = new Blob([bytes], { type: "application/octet-stream" });
  for (let k = 0; k < 3; k++) {
    drcLive(epoch);
    try { await putFile(u, blob, () => {}); return; } catch (e) { /* tried again */ }
  }
  throw Object.assign(new Error(dt("cloud.upFail")), { code: "upload_failed" });
}
const DRC_DEL_MAX = 100;   // (the Worker's bound of one request's removals: the four parts + 32 snapshots of each layer)
/** links for the parts in seal (part -> sealed bytes) and the removal of del, then the uploads, the JSON last */
async function drcWrite(cid, page, seal, del, epoch) {
  drcLive(epoch);
  const put = Object.keys(seal).filter((p) => p !== "json").concat("json" in seal ? ["json"] : []);
  const L = await postJSON(`${drcBase(cid)}/links`, { page, put: put.map((p) => ({ part: p, size: seal[p].length })), del: del.slice(0, DRC_DEL_MAX) });
  drcLive(epoch);
  for (const p of put) await drcPut(L.put[p], seal[p], epoch);
}

// ---------------------------------------------------------------- ↶ ↷ the drawing steps of the page's history
// The index is kept inside the sealed JSON as `hist`; the layers each step left are own objects beside it:
//   {v: 2, seq, base: {<part>: ref}, steps: [{id: "d0007", who, what, n?, t, ta, undone, ut?, s: {<part>: ref}}], tvoid: [id]}
// A part is "mul", "top", "frames" (a layer) or "fl" (the frame shapes' list, small: kept in the JSON as it is). A layer's
// ref is null (no layer), {h: <number>, sha: <the PNG's SHA-256>} = the snapshot object draw/<page>.h<NNNN>.<layer>.png
// (sealed here under the project key with that name bound in, so another step's, layer's or page's object does not open
// in its place; the hash refuses an older one served again), or a string: the PNG in base64 inside the JSON, as hist v1
// kept every snapshot (a JSON written so is still read; its in-JSON snapshots go as their steps fold away).
// A step holds the state after it of the parts it changed (its snapshots carry its own number); `base` the state before
// the oldest kept step, of every part a step changed (kept while no step holds that part: it is then the layer in force,
// so a later step needs no copy of it). t = the service's clock (seconds) when the step was made (shown in the list);
// ta = the newest text step's number when it was made (history_cloud.js places it after that text step and before the
// next: the order does not hang on two clocks); ut = the newest text step's number when it was undone (a text step made
// after it drops it from the redo side); tvoid = the text steps a drawing step dropped from the redo side (they stay with
// the GPU job until its next text step cuts them). At most DRC_HIST_STEPS steps: the oldest fold into the base (the base
// is re-pointed at the folded step's objects; nothing is copied). Objects no ref names any more are removed right after
// the JSON that stopped naming them is written; any other leftover at the next save. A step whose object is missing is
// passed over (drcPrune), never a broken page.
const DRC_HIST_STEPS = 30, DRC_HIST_JSON = 900 * 1024;   // (the JSON's own limit on the service is 1 MB)
const drcHN = (n) => "h" + String(n).padStart(4, "0");
const drcSnap = (n, p) => drcHN(n) + "." + p;   // a snapshot's part name for the service (h0007.mul)
const drcSnapNum = (name) => { const m = /^h(\d+)\./.exec(name); return m ? Number(m[1]) : -1; };
function drcB64(bytes) {
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return btoa(s);
}
function drcUnB64(s) {
  const b = atob(String(s || "")), out = new Uint8Array(b.length);
  for (let i = 0; i < b.length; i++) out[i] = b.charCodeAt(i);
  return out;
}
/** a stored ref as this file uses it; undefined = not usable (the step that needs it is passed over) */
function drcRefOk(p, r) {
  if (p === "fl") return Array.isArray(r) ? r : undefined;
  if (r === null || typeof r === "string") return r;
  return r && typeof r === "object" && Number.isSafeInteger(r.h) && r.h >= 0 && typeof r.sha === "string" && /^[0-9a-f]{64}$/.test(r.sha) ? { h: r.h, sha: r.sha } : undefined;
}
function drcRefs(o) {
  const out = {};
  if (o && typeof o === "object") for (const p of [...DRC_PARTS, "fl"]) if (p in o) out[p] = drcRefOk(p, o[p]);
  return out;
}
/** the JSON's `hist` (v 1: snapshots inside; v 2: own objects) -> the v 2 form, or null */
function drcHistOk(h) {
  if (!h || typeof h !== "object" || (h.v !== 1 && h.v !== 2) || !Array.isArray(h.steps)) return null;
  const steps = h.steps.filter((s) => s && typeof s === "object" && typeof s.id === "string" && s.s && typeof s.s === "object")
    .map((s) => ({ ...s, undone: !!s.undone, s: drcRefs(s.s) }));
  return { v: 2, seq: Number.isSafeInteger(h.seq) ? h.seq : steps.length, base: drcRefs(h.base), steps,
    tvoid: Array.isArray(h.tvoid) ? h.tvoid.filter((x) => typeof x === "string").slice(-60) : [] };
}
const drcHistNew = (seq = 0) => ({ v: 2, seq, base: {}, steps: [], tvoid: [] });
const drcClone = (h) => JSON.parse(JSON.stringify(h));
/** the ref of part p in force below steps[k]: the newest applied step before it that holds p, else the base's */
function drcInForce(h, p, k) {
  for (let i = k - 1; i >= 0; i--) if (!h.steps[i].undone && p in h.steps[i].s) return h.steps[i].s[p];
  return p in h.base ? h.base[p] : undefined;
}
/** a ref that can be put back: null, the PNG in the JSON, an object in storage (have: the page's snapshots) */
const drcHas = (r, p, have) => r !== undefined && (r === null || typeof r === "string" || Array.isArray(r) || have.has(drcSnap(r.h, p)));
/** The snapshot names a history needs (Set of h<NNNN>.<layer>). */
function drcNamed(h) {
  const out = new Set();
  if (!h) return out;
  const add = (o) => { for (const p of DRC_PARTS) if (o[p] && typeof o[p] === "object") out.add(drcSnap(o[p].h, p)); };
  add(h.base);
  h.steps.forEach((s) => add(s.s));
  return out;
}
/** A history checked against the snapshots in storage: an applied step whose undo misses an object folds into the base with
 * every step below it, an undone step whose redo misses one goes with every undone step after it (a save cut off, an
 * object removed: those steps are passed over; the page itself is never touched). */
function drcPrune(h, have) {
  if (!h) return h;
  const n = h.steps.filter((s) => !s.undone).length;
  let cut = -1;
  for (let k = 0; k < n; k++) for (const p of Object.keys(h.steps[k].s)) if (!drcHas(drcInForce(h, p, k), p, have)) cut = k;
  for (let k = 0; k <= cut; k++) Object.assign(h.base, h.steps.shift().s);
  const m = n - cut - 1;
  const j = h.steps.findIndex((s, i) => i >= m && Object.keys(s.s).some((p) => !drcHas(s.s[p], p, have)));
  if (j >= 0) h.steps = h.steps.slice(0, j);
  return h;
}
/** the PNG's hash a layer ref stands for (null: none) */
const drcRefSha = async (r) => (r && typeof r === "object" ? r.sha : typeof r === "string" ? drcSha(drcUnB64(r)) : null);
/** the stamp of a new step (web/history_cloud.js): {t (the service's clock), tvoid (the text steps undone now), tids (the
 * text steps there are), tseq (the newest text step's number)} */
async function drcStamp(cid, page) {
  let s = null;
  // (no stamp, no save: a step placed without it would sort before every text step; "draw_wait" = a history task or a
  // run of the project is on its way, said as such)
  if (typeof window.histCloudStamp === "function") {
    try { s = await window.histCloudStamp(cid, page); }
    catch (e) { if (e.stale || e.code === "draw_wait") throw e; throw Object.assign(new Error(t("hist.stampFail")), { code: "stamp_failed" }); }
  }
  return { t: Number(s?.t) || Date.now() / 1000, tvoid: Array.isArray(s?.tvoid) ? s.tvoid : [], tids: Array.isArray(s?.tids) ? s.tids : null,
    tseq: Number(s?.tseq) || 0 };
}
/** The JSON's next `hist` after a save and the snapshots to upload with it: {hist, snaps: {<h part>: sealed bytes}}; one
 * step for what this save changed (none when nothing did). cur = the fresh read, layers = the save's layers (bytes given /
 * null / undefined), given = their PNG bytes, sha = their hashes, frames = the list stored now. */
async function drcHistNext(ck, cid, page, cur, layers, given, sha, frames, info, stamp, epoch) {
  const old = cur.hist, snaps = {};
  const h = old ? drcClone(old) : drcHistNew();
  const had = (p) => !!(cur.meta?.parts.includes(p) && cur.get[p]);
  const changed = {};
  for (const p of DRC_PARTS) {
    const v = layers[p];
    if (v === undefined) continue;
    if (v === null) { if (had(p)) changed[p] = null; continue; }
    if (!had(p) || cur.meta.sha[p] !== sha[p]) changed[p] = true;
  }
  if (JSON.stringify(frames) !== JSON.stringify(cur.meta?.frames || [])) changed.fl = frames;
  if (!Object.keys(changed).length) return { hist: old ? h : null, snaps };   // nothing changed: no step
  h.steps = h.steps.filter((s) => !s.undone);   // the undone drawing steps go (a new step takes their place)
  const seal = async (n, p, bytes) => { snaps[drcSnap(n, p)] = await WTCrypto.encryptBytes(ck, bytes, { job: cid, name: drcName(page, drcSnap(n, p)) }); drcLive(epoch); };
  for (const p of Object.keys(changed)) {   // the state before this save, for a part no kept step holds
    if (h.steps.some((s) => p in s.s)) continue;
    if (p === "fl") { h.base.fl = cur.meta?.frames || []; continue; }
    if (!had(p)) { h.base[p] = null; continue; }
    // the base already is the layer in force (no step changed it since): no copy
    if (drcHas(h.base[p], p, cur.have) && h.base[p] !== null && await drcRefSha(h.base[p]) === cur.meta.sha[p]) continue;
    const bytes = await drcOpen(ck, cid, page, p, cur.get[p], epoch);   // (once per layer: a layer drawn before its history)
    if (typeof cur.meta.sha[p] !== "string" || await drcSha(bytes) !== cur.meta.sha[p]) return { hist: drcHistNew(h.seq), snaps: {} };   // not known: no undo below this save
    h.seq += 1;
    h.base[p] = { h: h.seq, sha: cur.meta.sha[p] };
    await seal(h.seq, p, bytes);
  }
  const tids = stamp.tids ? new Set(stamp.tids) : null;
  h.tvoid = [...new Set([...h.tvoid, ...stamp.tvoid])].filter((id) => !tids || tids.has(id)).slice(-60);
  h.seq += 1;
  const s = {};
  for (const p of Object.keys(changed)) {
    if (p === "fl" || changed[p] === null) { s[p] = changed[p]; continue; }
    s[p] = { h: h.seq, sha: sha[p] };   // the step's own snapshot: the layer saved now, sealed under its own name
    await seal(h.seq, p, given[p]);
  }
  const n = Number.isInteger(info.n) && info.n >= 0 ? { n: info.n } : {};
  h.steps.push({ id: "d" + String(h.seq).padStart(4, "0"), who: info.who === "agent" ? "agent" : "user",
    what: info.what === "draw_clear" ? "draw_clear" : "draw", ...n, t: stamp.t, ta: stamp.tseq, undone: false, s });
  const size = () => JSON.stringify(h).length + JSON.stringify(frames).length;
  while (h.steps.length > DRC_HIST_STEPS || (h.steps.length && size() > DRC_HIST_JSON)) Object.assign(h.base, h.steps.shift().s);
  return { hist: h, snaps };
}
/** Writes one rev of the page: meta = the JSON's plaintext, seal = part -> sealed bytes (layers, snapshots), del = layers
 * to remove. Order: the uploads, the JSON last, then the removal of what the stored JSON named and this one does not (a
 * save cut off anywhere leaves a JSON whose names exist, or a step drcPrune passes over). Leftovers no JSON names go in
 * the first request: those of an earlier rev (number up to the stored seq), every one when all (after a refusal for room;
 * also goneFirst: what the stored JSON names and this one does not, when the room is needed for the JSON itself). */
async function drcCommit(cid, page, ck, epoch, cur, meta, seal, del, o = {}) {
  const named = drcNamed(cur.hist), next = drcNamed(meta.hist), seq = cur.hist ? cur.hist.seq : 0;
  const left = [...cur.have.keys()].filter((n) => !named.has(n) && !next.has(n) && !(n in seal) && (o.all || !cur.hist || drcSnapNum(n) <= seq));
  const gone = [...named].filter((n) => !next.has(n) && cur.have.has(n));
  const sealed = { ...seal, json: await WTCrypto.encryptJSON(ck, meta, { job: cid, name: drcName(page, "json") }) };
  drcLive(epoch);
  await drcWrite(cid, page, sealed, [...del, ...left, ...(o.goneFirst ? gone : [])], epoch);
  DRC.revs.set(cid + "|" + page, meta.rev);
  if (!o.goneFirst && gone.length) {
    try { await postJSON(`${drcBase(cid)}/links`, { page, del: gone.slice(0, DRC_DEL_MAX) }); }
    catch (e) { if (e.stale) throw e; /* left for a later save */ }
  }
}
/** Room for a save the service refused for room: the oldest k steps fold into the base (undone ones go), written as the
 * next rev with the layers as stored; the objects nothing names any more are removed. -> the rev written */
async function drcFold(cid, page, ck, epoch, cur, k) {
  const h = drcClone(cur.hist), m = cur.meta;
  h.steps = h.steps.filter((s) => !s.undone);
  for (let i = 0; i < k && h.steps.length; i++) Object.assign(h.base, h.steps.shift().s);
  if (!h.steps.length) h.base = {};
  const parts = [], sha = {};
  for (const p of DRC_PARTS) if (m.parts.includes(p) && cur.get[p] && typeof m.sha[p] === "string") { parts.push(p); sha[p] = m.sha[p]; }
  const meta = { v: 1, rev: m.rev + 1, w: m.w, h: m.h, frames: m.frames, parts, sha, hist: h };
  try { await drcCommit(cid, page, ck, epoch, cur, meta, {}, [], { all: true }); }
  catch (e) { if (!drcFull(e)) throw e; await drcCommit(cid, page, ck, epoch, cur, meta, {}, [], { all: true, goneFirst: true }); }
  return m.rev + 1;
}
/** A 💾 Save (b: the store's save arguments) or a 🗑 (clear): one step of the page's history when something changed. A
 * save the service refuses for room (draw_full, draw_steps_full) folds the oldest steps away (1, 2, 4 … at a time) and
 * tries again; with no step left, once more without a step of its own; only then the refusal reaches the caller. */
async function drcSaveSteps(cid, page, b, clear) {
  const epoch = CLOUD.epoch;
  const ck = await drcKey(cid);
  const layers = clear ? { mul: null, top: null, frames: null } : b.layers || {};
  const sha0 = {}, seal0 = {}, given = {};
  let w = null, h = null;
  if (!clear) {
    const pre = Number(b?.w) && Number(b?.h) ? null : await drcRead(cid, page, epoch, false);   // (no size given: the stored one)
    w = Number(b?.w) || pre?.meta?.w; h = Number(b?.h) || pre?.meta?.h;
    if (!Number.isInteger(w) || !Number.isInteger(h) || w < 1 || h < 1) throw Object.assign(new Error(dt("cloud.badPicture")), { code: "bad_size" });
    // the given layers are checked, hashed and sealed first (the slow part), outside the window between the fresh read
    // of the stored rev and the JSON's upload
    for (const p of DRC_PARTS) {
      const v = layers[p];
      if (v === undefined || v === null) continue;
      const bytes = given[p] = await drcPNG(v, w, h);
      sha0[p] = await drcSha(bytes);
      seal0[p] = await WTCrypto.encryptBytes(ck, bytes, { job: cid, name: drcName(page, p) });
      drcLive(epoch);
    }
  }
  const stamp = await drcStamp(cid, page);
  let expect = clear ? null : Number(b.base_rev), mode = 0;   // mode 1: after a refusal for room; 2: no step of its own
  for (let round = 0; ; round++) {
    const cur = await drcRead(cid, page, epoch, false);   // the fresh read right before writing
    const rev = cur.meta ? cur.meta.rev : 0;
    if (expect !== null && rev !== expect) throw drcStaleErr(rev);
    if (clear) { w = cur.meta?.w || null; h = cur.meta?.h || null; }
    const sha = { ...sha0 }, parts = [], seal = {}, del = [];
    for (const p of DRC_PARTS) {
      const v = layers[p];
      if (v === undefined) {   // unchanged: kept as stored, with its hash
        if (cur.meta?.parts.includes(p) && cur.get[p] && typeof cur.meta.sha[p] === "string") { parts.push(p); sha[p] = cur.meta.sha[p]; }
      } else if (v === null) { if (cur.get[p]) del.push(p); }
      else { parts.push(p); seal[p] = seal0[p]; }
    }
    if (clear && !cur.meta && !del.length) return { rev: 0 };
    const frames = clear ? [] : b.frames !== undefined ? b.frames : cur.meta?.frames || [];
    const empty = !parts.length && !frames.length;
    const info = { who: b?.who, what: clear ? "draw_clear" : b.what || (empty ? "draw_clear" : "draw"), n: clear ? undefined : b.n };
    const nx = mode === 2 ? { hist: drcHistNew(cur.hist ? cur.hist.seq : 0), snaps: {} }
      : await drcHistNext(ck, cid, page, cur, layers, given, sha, frames, info, stamp, epoch);
    drcLive(epoch);
    const meta = { v: 1, rev: rev + 1, w, h, frames, parts, sha, ...(nx.hist ? { hist: nx.hist } : {}) };
    try {
      await drcCommit(cid, page, ck, epoch, cur, meta, { ...seal, ...nx.snaps }, del, { all: mode > 0 });
      return { rev: rev + 1 };
    } catch (e) {
      if (!drcFull(e) || round > 12) throw e;
      if (cur.hist && cur.hist.steps.length) {
        // (a fold whose own JSON finds no room: every step goes, their objects removed in the same request)
        try { expect = await drcFold(cid, page, ck, epoch, cur, 2 ** Math.min(round, 5)); }
        catch (e2) { if (!drcFull(e2)) throw e2; expect = await drcFold(cid, page, ck, epoch, cur, Infinity); }
        mode = 1; continue;
      }
      if (mode < 2) { mode = 2; expect = rev; continue; }
      throw e;
    }
  }
}

// ---------------------------------------------------------------- the store (the interface of web/draw.js)
const drawCloudStore = {
  hosted: true,
  /** projectId -> Map(page -> n > 0) of the pages that carry a drawing (a storage listing: nothing is opened, so n is not
   * the page's rev; load() gives that; a page with only its JSON and undo snapshots carries none) */
  async list(cid) {
    try {
      const r = await api(drcBase(cid)), n = ++DRC.gen;
      return new Map(Object.entries(r.pages || {}).filter(([, parts]) => Array.isArray(parts) && parts.some((p) => DRC_PARTS.includes(p))).map(([p]) => [p, n]));
    } catch (e) { throw drcErr(e); }
  },
  /** -> {rev, w, h, frames, layers: {mul, top, frames: ImageBitmap | null}, undo: false, mismatch?: [part]}; with {raw: true}
   * the layers come as ImageData with their exact stored values. rev 0 = no drawing. No snapshot is read. */
  load(cid, page, o = {}) {
    return drcSerial(cid, page, async () => {
      const epoch = CLOUD.epoch;
      try {
        const st = await drcRead(cid, page, epoch, true);
        const layers = { mul: null, top: null, frames: null };
        for (const p of DRC_PARTS) if (st.bytes[p]) { layers[p] = await drcPic(st.bytes[p], !!o.raw); drcLive(epoch); }
        if (st.mismatch.length && Date.now() - DRC.toastAt > 15000) { DRC.toastAt = Date.now(); toast(tLater(dt, "cloud.mismatch"), true, 9000); }
        const m = st.meta;
        return { rev: m ? m.rev : 0, w: m?.w || null, h: m?.h || null, frames: typeof drFramesOk === "function" ? drFramesOk(m?.frames || []) : m?.frames || [],
          layers, undo: false, ...(st.mismatch.length ? { mismatch: st.mismatch } : {}) };
      } catch (e) { throw drcErr(e); }
    });
  },
  /** {base_rev, w, h, frames, layers: {mul, top, frames: PNG Blob | null (remove) | undefined (unchanged)}, who?, what?, n?}
   * -> {rev}; an error with code "stale" (and .rev = the stored one) when the stored rev is no longer base_rev. A save that
   * changes something is one step of the page's history: who "user" (default) or "agent", what "draw" or "draw_clear",
   * n = strokes when known. */
  save(cid, page, b) {
    return drcSerial(cid, page, async () => {
      try { return await drcSaveSteps(cid, page, b, false); } catch (e) { throw drcErr(e); }
    });
  },
  /** every layer goes; the JSON stays with no parts and the next rev (so a tab holding the old rev still gets "stale"); a
   * step "draw_clear" of the page's history when something was there (o.who: "user" default, "agent") */
  clear(cid, page, o = {}) {
    return drcSerial(cid, page, async () => {
      try { return await drcSaveSteps(cid, page, { who: o.who }, true); } catch (e) { throw drcErr(e); }
    });
  },
  /** the stored undo of draw.js's local store: in the online service the page's history (history_cloud.js) does it */
  async undo() { return null; },
  /** ↶ ↷ the drawing steps of the page's history (no snapshot, no layer read): {rev, steps: [{id, who, what, n?, t, ta?,
   * undone, ut?, parts}], tvoid} */
  history(cid, page) {
    return drcSerial(cid, page, async () => {
      try {
        const cur = await drcRead(cid, page, CLOUD.epoch, false), h = cur.hist;
        const steps = (h?.steps || []).map((s) => ({ id: s.id, who: s.who === "agent" ? "agent" : "user", what: s.what === "draw_clear" ? "draw_clear" : "draw",
          ...(Number.isInteger(s.n) ? { n: s.n } : {}), t: Number(s.t) || 0, ...(Number.isFinite(s.ta) ? { ta: s.ta } : {}), undone: !!s.undone,
          ...(Number.isFinite(s.ut) ? { ut: s.ut } : {}),
          parts: Object.keys(s.s) }));
        return { rev: cur.meta ? cur.meta.rev : 0, steps, tvoid: h?.tvoid || [] };
      } catch (e) { throw drcErr(e); }
    });
  },
  /** the text steps named (web/history_cloud.js) no longer dropped from the redo side: the JSON written again without them
   * in `tvoid` (the next rev; layers and steps as stored). -> {rev} */
  histUnvoid(cid, page, ids) {
    return drcSerial(cid, page, async () => {
      const epoch = CLOUD.epoch;
      try {
        const ck = await drcKey(cid);
        const cur = await drcRead(cid, page, epoch, false), m = cur.meta;
        if (!cur.hist || !cur.hist.tvoid.some((x) => ids.includes(x))) return { rev: m ? m.rev : 0 };
        const h = drcClone(cur.hist), parts = [], sha = {};
        h.tvoid = h.tvoid.filter((x) => !ids.includes(x));
        for (const p of DRC_PARTS) if (m.parts.includes(p) && cur.get[p] && typeof m.sha[p] === "string") { parts.push(p); sha[p] = m.sha[p]; }
        await drcCommit(cid, page, ck, epoch, cur, { v: 1, rev: m.rev + 1, w: m.w, h: m.h, frames: m.frames, parts, sha, hist: h }, {}, []);
        return { rev: m.rev + 1 };
      } catch (e) { throw drcErr(e); }
    });
  },
  /** ↶ (dir "undo": the newest applied drawing step) or ↷ ("redo": the oldest undone one) of the page's history: the parts
   * that step changed are put back from their snapshots (read now, opened under their own names, checked against their
   * hashes) and stored under the next rev. o.id = the step the caller means (another one there: no_undo / no_redo, nothing
   * written); o.tseq = the newest text step's number (kept with an undone step). A snapshot that is gone, does not open or
   * does not match: that step is passed over (the history written without it) and the answer is no_undo / no_redo.
   * -> {rev, id} */
  histMove(cid, page, dir, o = {}) {
    return drcSerial(cid, page, async () => {
      const epoch = CLOUD.epoch;
      const none = () => Object.assign(new Error(t("code.no_" + dir)), { code: "no_" + dir });
      try {
        const ck = await drcKey(cid);
        const cur = await drcRead(cid, page, epoch, false), h = cur.hist ? drcClone(cur.hist) : null;
        if (!h) throw none();
        const n = h.steps.filter((s) => !s.undone).length, k = dir === "undo" ? n - 1 : n, s = h.steps[k];
        if (!s || (o.id && s.id !== o.id)) throw none();
        const ref = {};
        for (const p of Object.keys(s.s)) {
          ref[p] = dir === "undo" ? drcInForce(h, p, k) : s.s[p];
          if (!drcHas(ref[p], p, cur.have)) throw none();   // (drcPrune leaves none such: a guard)
        }
        // the snapshots this step needs, read now (the only reads of snapshot objects)
        const want = DRC_PARTS.filter((p) => ref[p] && typeof ref[p] === "object").map((p) => drcSnap(ref[p].h, p));
        let get = {};
        if (want.length) { get = (await api(`${drcBase(cid)}/links?page=${encodeURIComponent(page)}&parts=${want.join(",")}`)).get || {}; drcLive(epoch); }
        const bytes = {};
        for (const p of DRC_PARTS) {
          if (!(p in ref) || ref[p] === null) continue;
          let b = null;
          if (typeof ref[p] === "string") b = drcUnB64(ref[p]);
          else {
            const name = drcSnap(ref[p].h, p);
            try { b = get[name] ? await drcOpen(ck, cid, page, name, get[name], epoch) : null; } catch (e) { if (e.stale) throw e; b = null; }
            if (b && await drcSha(b) !== ref[p].sha) b = null;
          }
          if (!b) {   // passed over: an undo folds this step and those below it into the base, a redo drops it and those after
            if (dir === "undo") { for (let i = 0; i <= k; i++) Object.assign(h.base, h.steps.shift().s); } else h.steps = h.steps.slice(0, k);
            const m = cur.meta, parts = [], sha = {};
            for (const q of DRC_PARTS) if (m.parts.includes(q) && cur.get[q] && typeof m.sha[q] === "string") { parts.push(q); sha[q] = m.sha[q]; }
            await drcCommit(cid, page, ck, epoch, cur, { v: 1, rev: m.rev + 1, w: m.w, h: m.h, frames: m.frames, parts, sha, hist: h }, {}, []);
            throw Object.assign(none(), { passed: s.id });
          }
          bytes[p] = b;
        }
        const rev = cur.meta.rev, sha = {}, seal = {}, parts = [], del = [];
        for (const p of DRC_PARTS) {
          if (!(p in ref)) {   // not part of this step: kept as stored
            if (cur.meta.parts.includes(p) && cur.get[p] && typeof cur.meta.sha[p] === "string") { parts.push(p); sha[p] = cur.meta.sha[p]; }
          } else if (ref[p] === null) { if (cur.get[p]) del.push(p); }
          else {
            sha[p] = await drcSha(bytes[p]);
            seal[p] = await WTCrypto.encryptBytes(ck, bytes[p], { job: cid, name: drcName(page, p) });
            parts.push(p);
          }
        }
        drcLive(epoch);
        s.undone = dir === "undo";
        if (s.undone) s.ut = Number(o.tseq) || 0; else delete s.ut;
        const frames = "fl" in ref ? ref.fl : cur.meta.frames;
        await drcCommit(cid, page, ck, epoch, cur, { v: 1, rev: rev + 1, w: cur.meta.w, h: cur.meta.h, frames, parts, sha, hist: h }, seal, del);
        return { rev: rev + 1, id: s.id };
      } catch (e) { throw e.code === "no_undo" || e.code === "no_redo" ? e : drcErr(e); }
    });
  },
};
window.drawCloudStore = drawCloudStore;

/** The .cbz (cloud.js cloudZip): a lettered page's bytes -> the page with its saved drawing (draw.js drawFlatten). The
 * page as it is when it has none, or when its drawing was made for another size of the page. */
window.drawCloudFlatten = async (cid, page, outBytes) => {
  const st = await drawCloudStore.load(cid, page, { raw: true });
  if (!st.rev || !DRC_PARTS.some((k) => st.layers[k])) return outBytes;
  let pg = await (await drcMod()).pngDecode(outBytes);
  if (!pg) pg = await createImageBitmap(new Blob([outBytes], { type: "image/png" }));
  if (st.w && st.h && (st.w !== pg.width || st.h !== pg.height)) return outBytes;
  return new Uint8Array(await (await window.drawFlatten(pg, st.layers)).arrayBuffer());
};
/** The account left the page (cloud.js cloudWipe): nothing of its drawing stays in this file. */
window.drawCloudWipe = () => {
  DRC.q.clear(); DRC.revs.clear(); DRC.gen = 0; DRC.toastAt = 0;
  DRC.bitmaps.forEach((bm) => { try { bm.close(); } catch (e) { /* closed */ } });
  DRC.bitmaps.clear();
};
