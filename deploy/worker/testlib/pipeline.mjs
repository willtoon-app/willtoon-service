// SPDX-License-Identifier: AGPL-3.0-only
// A fake GPU pipeline that treats the page the way the real one does (CONTRACT §5.2, CRYPTO_FORMAT §9): it opens the task
// envelope with its own pipeline key pair (made here, never written anywhere), reads the sealed uploads and the manifest
// with the project key from the envelope, writes sealed pictures and a sealed detail.enc, and the clear status.json.
// Used by the Worker's tests (testlib/world.mjs) and by the local stand (deploy/devstand/stand.mjs). A task with `bx: 1`
// (a project priced by its text boxes) follows the box rule: pipeline_box.mjs.
// The page side of the format is web/crypto.js itself (loaded here as the tests' page would); the pipeline-side
// "open an envelope" is not in web/crypto.js (the page never opens one), so it is written here from CRYPTO_FORMAT §9.3
// and checked against tests/vectors/crypto_v1.json (test/envelope.test.mjs).
import "./webcrypto.mjs";
import { createRequire } from "node:module";
import { inflateRawSync } from "node:zlib";
import { whoKind, whoProject, whoEnd, whoNumbers, whoWork } from "./pipeline_who.mjs";   // 🤖 ✍ who translates
import { BoxRule, boxPage, boxPair } from "./pipeline_box.mjs";   // the box rule (a task with bx: 1, or 2: pricing v2)

const require = createRequire(import.meta.url);
export const WT = require("../../../web/crypto.js");

const te = new TextEncoder();
const sub = () => globalThis.crypto.subtle;

export class EnvelopeError extends Error {
  constructor(code) { super(code); this.code = code; }
}
const fail = (code) => { throw new EnvelopeError(code); };

// ---------------------------------------------------------------- bytes
export function b64e(b) {
  return Buffer.from(b).toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
export function b64d(s) {
  if (typeof s !== "string" || !/^[A-Za-z0-9_-]*$/.test(s) || s.length % 4 === 1) return null;
  const b = new Uint8Array(Buffer.from(s, "base64url"));
  return b64e(b) === s ? b : null;
}
const concat = (...ps) => {
  const out = new Uint8Array(ps.reduce((n, p) => n + p.length, 0));
  let o = 0;
  for (const p of ps) { out.set(p, o); o += p.length; }
  return out;
};
const lp = (s) => { const b = te.encode(s); const n = new Uint8Array(4); new DataView(n.buffer).setUint32(0, b.length); return concat(n, b); };
const u64 = (x) => { const b = new Uint8Array(8); const d = new DataView(b.buffer); d.setUint32(0, Math.floor(x / 2 ** 32)); d.setUint32(4, x >>> 0); return b; };
const hex = (b) => Buffer.from(b).toString("hex");

// ---------------------------------------------------------------- the pipeline key pair (CRYPTO_FORMAT §9.1)
/** A new pair: {kid, pub (b64url), priv (CryptoKey, not extractable), pubBytes}. */
export async function makePipelineKey() {
  const kp = await sub().generateKey({ name: "ECDH", namedCurve: "P-256" }, false, ["deriveBits"]);
  const pubBytes = new Uint8Array(await sub().exportKey("raw", kp.publicKey));
  return { kid: hex(new Uint8Array(await sub().digest("SHA-256", pubBytes))).slice(0, 16), pub: b64e(pubBytes), priv: kp.privateKey, pubBytes };
}

/** A pair from a PKCS#8 PEM private key and its public {kid, pub} (the test vectors). */
export async function importPipelineKey(pem, { kid, pub }) {
  const der = Buffer.from(pem.replace(/-----[^-]+-----/g, "").replace(/\s+/g, ""), "base64");
  const priv = await sub().importKey("pkcs8", der, { name: "ECDH", namedCurve: "P-256" }, false, ["deriveBits"]);
  return { kid, pub, priv, pubBytes: b64d(pub) };
}

// ---------------------------------------------------------------- opening an envelope, CRYPTO_FORMAT §9.3, in that order
/**
 * @param env   the envelope as the Worker passed it on
 * @param o     {keys: [pipeline key pair …], user, job, action (what the task message says), nowS (when the task arrived)}
 * -> {ck: the project key as WTCrypto's HKDF CryptoKey, fields, job, action}. Throws EnvelopeError(code).
 */
export async function openEnvelope(env, { keys, user, job, action, nowS }) {
  const isObj = (v) => v && typeof v === "object" && !Array.isArray(v);
  if (!isObj(env) || env.v !== 1 || ["kid", "user", "job", "action", "epk", "nonce", "ct"].some((k) => typeof env[k] !== "string")
    || !Number.isSafeInteger(env.t)) fail("bad_format");                                                     // 1
  const key = keys.find((k) => k.kid === env.kid);
  if (!key) fail("unknown_key");                                                                             // 2
  if (env.user !== user || env.job !== job || env.action !== action) fail("wrong_context");                  // 3
  if (env.t < nowS - 600) fail("expired");                                                                   // 4
  if (env.t > nowS + 60) fail("future");
  const epk = b64d(env.epk), nonce = b64d(env.nonce), ct = b64d(env.ct);                                     // 5
  if (!epk || epk.length !== 65 || epk[0] !== 4 || !nonce || nonce.length !== 12 || !ct || ct.length < 16 || ct.length > 1048576 + 16)
    fail("bad_format");
  let epkKey;
  try {
    epkKey = await sub().importKey("raw", epk, { name: "ECDH", namedCurve: "P-256" }, false, []);
  } catch (e) { fail("bad_format"); }
  const z = new Uint8Array(await sub().deriveBits({ name: "ECDH", public: epkKey }, key.priv, 256));        // 6
  const base = await sub().importKey("raw", z, "HKDF", false, ["deriveKey"]);
  z.fill(0);
  const k = await sub().deriveKey({ name: "HKDF", hash: "SHA-256", salt: new Uint8Array(0), info: concat(te.encode("willtoon task v1"), epk, key.pubBytes) },
    base, { name: "AES-GCM", length: 256 }, false, ["decrypt"]);
  const ad = concat(te.encode("WTT1"), lp(env.kid), lp(user), lp(job), lp(action), u64(env.t));
  let pt;
  try {
    pt = new Uint8Array(await sub().decrypt({ name: "AES-GCM", iv: nonce, additionalData: ad, tagLength: 128 }, k, ct));
  } catch (e) { fail("auth"); }
  let obj, floatIds = false;
  try {
    const text = new TextDecoder("utf-8", { fatal: true }).decode(pt);
    obj = JSON.parse(text);
    floatIds = floatIdIn(text);
  } catch (e) { fail("bad_format"); } finally { pt.fill(0); }
  if (!isObj(obj)) fail("bad_format");
  if (obj.job !== job || obj.action !== action) fail("wrong_context");                                       // 7
  if (!isObj(obj.fields)) fail("bad_format");
  const raw = b64d(obj.ck);
  if (!raw || raw.length !== 32) fail("bad_format");
  try {
    return { ck: await sub().importKey("raw", raw, "HKDF", false, ["deriveKey", "deriveBits"]), fields: obj.fields, job, action, floatIds };
  } finally { raw.fill(0); }
}

/** Does the task's JSON write a line's id with a fraction or an exponent ("id": 1.0, 1e0)? The real GPU job reads it with
 *  Python, where that is a float, not a line's number (refused); JSON.parse makes it 1. Strings are stepped over whole, so
 *  nothing inside a text counts. (The page's JSON.stringify never writes one.) */
export function floatIdIn(text) {
  const tok = /"(?:[^"\\]|\\.)*"|-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?/g;
  let m, prev = "", end = 0;
  while ((m = tok.exec(text))) {
    if (m[0][0] !== '"' && /[.eE]/.test(m[0]) && prev[0] === '"' && JSON.parse(prev) === "id" && /^\s*:\s*$/.test(text.slice(end, m.index))) return true;
    prev = m[0]; end = tok.lastIndex;
  }
  return false;
}

// ---------------------------------------------------------------- the fake pipeline
const PICTURE_EXT = [".png", ".jpg", ".jpeg", ".webp"];
// the pictures of a .zip / .cbz, in their order (stored or packed; made-up archives of the tests only)
function zipPages(bytes) {
  const z = Buffer.from(bytes), end = z.lastIndexOf(Buffer.from([0x50, 0x4b, 5, 6])), out = [];
  if (end < 0) return out;   // (no archive at all: a project without a picture)
  for (let i = 0, at = z.readUInt32LE(end + 16); i < z.readUInt16LE(end + 10); i++) {
    const n = z.readUInt16LE(at + 28), name = z.toString("utf8", at + 46, at + 46 + n), h = z.readUInt32LE(at + 42);
    const from = h + 30 + z.readUInt16LE(h + 26) + z.readUInt16LE(h + 28), body = z.subarray(from, from + z.readUInt32LE(at + 20));
    if (PICTURE_EXT.includes(extOf(name))) out.push({ name, ext: extOf(name), bytes: new Uint8Array(z.readUInt16LE(at + 10) ? inflateRawSync(body) : body) });
    at += 46 + n + z.readUInt16LE(at + 30) + z.readUInt16LE(at + 32);
  }
  return out.sort((a, b) => a.name.localeCompare(b.name, "en", { numeric: true }));
}
const extOf = (n) => { const m = /\.[^.]+$/.exec(String(n).toLowerCase()); return m ? m[0] : ""; };
const pad = (i) => String(i).padStart(3, "0");

// ---------------------------------------------------------------- the multi-page edit (find and replace, the names list)
// The sealed fields {edits: [{page, units: [{id, tr, was?}]}], what: "replace" | "names", names?: {set?, done?}, who?}
// as the real GPU job checks them (deploy/pipeline.py _check_many, the core's jobs.edit_many / names.check): the same
// limits and refusal codes; a refusal writes nothing (`unchanged`: a project that is not finished keeps its state and
// codes, as the real job's _kept_as_was).
export const MANY = { pages: 500, units: 500, tr: 2000, name: 40, changes: 400, names: 200 };
// what the real job writes when the lettering stops after the lines were written (pipeline.MANY_PARTIAL; sealed only)
export const MANY_PARTIAL = "the new lines are saved, but lettering their pages again failed: ▶ Continue letters them";
const PAGE_NAME = /^[A-Za-z0-9_-]{1,40}$/;
const manyFail = (code) => { throw Object.assign(new Error(code), { code, unchanged: true }); };
const isObj2 = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
const goodText = (s) => typeof s === "string" && !/[\uD800-\uDFFF]/.test(s.replace(/[\uD800-\uDBFF][\uDC00-\uDFFF]/g, ""));
// Python's whitespace (str.strip, str.split: the real job and the core trim with them): JavaScript's trim() also takes
// U+FEFF and leaves U+001C – U+001F and U+0085
const PY_SPACE = "\\t\\n\\v\\f\\r\\x1c-\\x20\\x85\\xa0\\u1680\\u2000-\\u200a\\u2028\\u2029\\u202f\\u205f\\u3000";
const PY_EDGES = new RegExp(`^[${PY_SPACE}]+|[${PY_SPACE}]+$`, "g");
const PY_ANY = new RegExp(`[${PY_SPACE}]+`, "g");
export const pyStrip = (s) => s.replace(PY_EDGES, "");
// a spelling as the core compares two (transapp/names.py _bare: without spaces, any case; casefold as upper, then lower)
const bare = (s) => s.replace(PY_ANY, "").toUpperCase().toLowerCase();
function nameOf(v) {
  if (typeof v !== "string") manyFail("bad_edit");
  const s = pyStrip(v);
  // 1 … 40 characters on one line (no control characters, line or paragraph separators, lone surrogates)
  if (!goodText(s) || [...s].length < 1 || [...s].length > MANY.name || [...s].some((ch) => { const c = ch.codePointAt(0); return c < 0x20 || (c >= 0x7f && c <= 0x9f) || c === 0x2028 || c === 0x2029; })) manyFail("bad_edit");
  return s;
}

// what a line of an "edit" may carry (pipeline.MANY_FIELDS); of the two others: id, tr, was
const MANY_FIELDS = ["id", "tr", "was", "keep", "scale", "font", "dir", "src", "retranslate", "hint", "box", "px", "look", "remove"];

/** The fields of a multi-page edit -> {plan: [{page, units: [{id, tr, was}], panels?}], what, who, names | null}; throws
 *  {code}. what "edit": a line may carry every field of the one-page edit (then `more` holds them), a page its panels.
 *  floatIds: the task's JSON wrote a line's id as 1.0 (openEnvelope's floatIds; a float to the real job: refused). */
export function checkMany(f, { floatIds = false } = {}) {
  for (const k of ["page", "units", "panels", "history", "step"]) if (k in f) manyFail("bad_task");
  if ("who" in f && !["user", "agent"].includes(f.who)) manyFail("bad_task");
  const what = "what" in f ? f.what : "replace";
  if (!["replace", "names", "edit"].includes(what)) manyFail("bad_edit");
  const full = what === "edit";
  const edits = f.edits;
  if (!Array.isArray(edits) || edits.length > MANY.pages) manyFail("bad_edit");
  const plan = [];
  const seenPages = new Set();
  for (const item of edits) {
    if (!isObj2(item) || Object.keys(item).filter((k) => !(full && k === "panels")).sort().join() !== "page,units") manyFail("bad_edit");
    if (typeof item.page !== "string" || !PAGE_NAME.test(item.page) || seenPages.has(item.page)) manyFail("bad_edit");
    seenPages.add(item.page);
    if (!Array.isArray(item.units) || item.units.length < ("panels" in item ? 0 : 1) || item.units.length > MANY.units) manyFail("bad_edit");
    const ids = new Set();
    const units = [];
    for (const u of item.units) {
      const more = isObj2(u) && Object.keys(u).some((k) => !["id", "tr", "was"].includes(k));
      if (!isObj2(u) || more && (!full || Object.keys(u).some((k) => !MANY_FIELDS.includes(k))) || !("id" in u) || !more && !("tr" in u)) manyFail("bad_edit");
      const id = typeof u.id === "string" && /^[0-9]{1,9}$/.test(u.id) ? Number(u.id) : u.id;
      if (!Number.isInteger(id) || id < 0 || id >= 1e9 || ids.has(id) || floatIds) manyFail("bad_edit");
      ids.add(id);
      // blank as Python's strip() sees it: a text of U+FEFF only is taken, one of U+001F only is not
      if (("tr" in u || !more) && (!goodText(u.tr) || !full && !pyStrip(u.tr) || [...u.tr].length > MANY.tr)) manyFail("bad_edit");
      if (u.was !== undefined && u.was !== null && !goodText(u.was)) manyFail("bad_edit");
      units.push({ id, tr: u.tr, was: u.was ?? null, ...(more ? { more: { ...u, id } } : {}) });
    }
    plan.push({ page: item.page, units, ...("panels" in item ? { panels: item.panels } : {}) });
  }
  let names = null;
  if ("names" in f && f.names !== null) {
    const n = f.names;
    if (!isObj2(n) || Object.keys(n).some((k) => !["set", "done"].includes(k))) manyFail("bad_edit");
    const st = n.set ?? {};
    const done = n.done ?? [];
    if (!isObj2(st) || !Array.isArray(done) || Object.keys(st).length > MANY.changes || done.length > MANY.changes) manyFail("bad_edit");
    // (a Map, then own keys only: a name such as "constructor" or "__proto__" is a name like any other)
    const set = new Map(), seen = new Set();
    for (const [k, v] of Object.entries(st)) {
      const src = nameOf(k);
      // two keys that are one name as the core compares them (trimmed, spaces, capitals: names.check TWIN)
      if (seen.has(bare(src))) manyFail("bad_edit");
      seen.add(bare(src));
      set.set(src, v === null || v === "" ? v : nameOf(v));
    }
    const doneList = done.map(nameOf);
    if (set.size || doneList.length) names = { set: Object.fromEntries(set), done: doneList };
  }
  if (!plan.length && !names) manyFail("bad_edit");
  return { plan, what, who: f.who || "user", names };
}

/** An edit's marks "translate this line again" on lines without an original text fall out, and a page with nothing else in it;
 *  nothing left: no_text (deploy/pipeline.py _with_text). */
export function withText(d, fields) {
  const one = (x) => {
    const p = d.pages.find((v) => v.name === x?.page);
    if (!p || !Array.isArray(x.units)) return x;
    const none = (u0) => u0?.retranslate === true && !String(u0.src ?? p.units.find((u) => String(u.id) === String(u0.id))?.src ?? "?").trim();
    if (!x.units.some(none)) return x;
    const more = (u0) => Object.keys(u0).some((k) => k !== "id" && k !== "was");
    const units = x.units.map((u0) => (none(u0) ? (({ retranslate, hint, ...u }) => u)(u0) : u0)).filter(more);
    return units.length || "panels" in x ? { ...x, units } : null;
  };
  const many = Array.isArray(fields.edits), left = (many ? fields.edits : [fields]).map(one).filter(Boolean);
  if (!left.length && (!many || (fields.edits.length && !fields.names))) throw Object.assign(new Error("no_text"), { code: "no_text", unchanged: true });
  return many ? { ...fields, edits: left } : left[0];
}

/** names.apply of the core (transapp/names.py) on the detail: {glossary, names: {v, set, off, later}}; throws {code}. */
export function applyNames(d, changes, who, now) {
  const old = d.names || {};
  // Maps while it works (no inherited keys), own-key objects at the end (Object.fromEntries)
  const set = new Map(Object.entries(old.set || {}));
  const gl = new Map(Object.entries(d.glossary || {}));
  let off = [...(old.off || [])];
  let later = [...(old.later || [])];
  // the same name in another spelling among the person's own entries (set, off): refused (names.apply TWIN); the model's
  // other spellings of a name give way to the person's (below)
  for (const src of Object.keys(changes.set)) {
    if ([...set.keys(), ...off].some((k) => k !== src && bare(k) === bare(src))) manyFail("bad_edit");
  }
  for (const [src, reading] of Object.entries(changes.set)) {
    const twins = [...gl.keys()].filter((k) => k !== src && bare(k) === bare(src));
    if (reading === null) {
      for (const k of twins) gl.delete(k);
      gl.delete(src); set.delete(src);
      if (!off.includes(src)) off.push(src);
      later = later.filter((x) => x.src !== src);
      continue;
    }
    off = off.filter((s) => s !== src);
    if (reading === "") { set.delete(src); continue; }
    for (const k of twins) gl.delete(k);
    if (!(set.has(src) && set.get(src).tr === reading)) set.set(src, { tr: reading, by: who, t: now });
    gl.set(src, reading);
  }
  later = later.filter((x) => !changes.done.includes(x.src));
  if (set.size > MANY.names || off.length > MANY.names) manyFail("bad_edit");
  for (const [src, e] of set) gl.set(src, e.tr);
  for (const src of off) gl.delete(src);
  d.glossary = Object.fromEntries(gl);
  d.names = { v: 1, set: Object.fromEntries(set), off, later };
}

// ---------------------------------------------------------------- 🙈 🗑 the page actions
// The sealed fields {page, page_action: "hide" | "show" | "delete", confirm?, who?} as the real GPU job checks them
// (deploy/pipeline.py _check_page_action: no other key, confirm true exactly for a delete; the core's refusals
// no_such_page and last_page); a refusal writes nothing (`unchanged`).
export const PAGE_ACTIONS = ["hide", "show", "delete"];
const PAGE_ACTION_KEYS = ["page", "page_action", "confirm", "who"];
/** -> {page, action, who}; throws {code: "bad_task", unchanged}. */
export function checkPageAction(f) {
  if (!isObj2(f) || Object.keys(f).some((k) => !PAGE_ACTION_KEYS.includes(k))) manyFail("bad_task");
  if (typeof f.page !== "string" || !PAGE_NAME.test(f.page) || !PAGE_ACTIONS.includes(f.page_action)) manyFail("bad_task");
  if (f.page_action === "delete" ? f.confirm !== true : "confirm" in f) manyFail("bad_task");
  if ("who" in f && !["user", "agent"].includes(f.who)) manyFail("bad_task");
  return { page: f.page, action: f.page_action, who: f.who === "agent" ? "agent" : "user" };
}
// ➕ The sealed fields {page, addbox: {box, src?, tr?, kind?}, who?} as the real GPU job checks them (deploy/pipeline.py
// _check_addbox: no other key (bad_task), inside addbox only box / src / tr / kind (bad_edit), box = four numbers with
// sides of at least ADD_MIN px, texts of at most MANY.tr characters, kind text | sfx; a blank text is left out). Throws
// {code, unchanged}; -> {page, box, src, tr, kind, who}.
export const ADD_KEYS = ["page", "addbox", "who"];
export const ADDBOX_KEYS = ["box", "src", "tr", "kind"];
export const ADD_MIN = 8;
// the leftover list in the sealed detail (deploy/pipeline.py LEFT_MAX / LEFT_TEXT_MAX): at most 30 pieces a page, a text
// longer than 100 characters carried as ""
export const LEFT_MAX = 30, LEFT_TEXT_MAX = 100;
export function checkAddbox(f) {
  // (a paid ➕ carries the box rule's extra_ok beside it, as the real job lets it: deploy/pipeline.py _check_addbox)
  if (Object.keys(f).some((k) => !ADD_KEYS.includes(k) && k !== "extra_ok")) manyFail("bad_task");
  if (typeof f.page !== "string" || !PAGE_NAME.test(f.page)) manyFail("bad_task");
  if ("who" in f && !["user", "agent"].includes(f.who)) manyFail("bad_task");
  const a = f.addbox;
  if (!isObj2(a) || !("box" in a) || Object.keys(a).some((k) => !ADDBOX_KEYS.includes(k))) manyFail("bad_edit");
  const b = a.box;
  if (!Array.isArray(b) || b.length !== 4 || !b.every((v) => typeof v === "number" && Number.isFinite(v) && Math.abs(v) <= 1e6)
    || !(b[2] - b[0] >= ADD_MIN && b[3] - b[1] >= ADD_MIN)) manyFail("bad_edit");
  const out = { page: f.page, box: b.slice(), src: "", tr: "", kind: "text", who: f.who === "agent" ? "agent" : "user" };
  for (const k of ["src", "tr"]) {
    if (a[k] == null) continue;
    if (typeof a[k] !== "string" || a[k].length > MANY.tr || !goodText(a[k])) manyFail("bad_edit");
    out[k] = pyStrip(a[k]);
  }
  if (a.kind != null) { if (!["text", "sfx"].includes(a.kind)) manyFail("bad_edit"); out.kind = a.kind; }
  return out;
}

/** The detail's marks from its pages: job.json `hidden` (names in page order) and the count, as the core's detail. */
export function markHidden(d) {
  for (const p of d.pages) p.hidden = p.hidden === true;
  d.hidden = d.pages.filter((p) => p.hidden).map((p) => p.name);
  d.hidden_pages = d.hidden.length;
}
// the clear numbers (deploy/pipeline.py _Run.counts): a hidden page counts as done, so it never keeps the project from
// being finished, and the numbers stay those of the stored pictures
export const countOf = (d) => ({ n_pages: d.pages.length, n_done: d.pages.filter((p) => p.done || p.hidden === true).length });
// a page's stored objects (what the real job's delete removes): src/<p>.<ext>, out/<p>.png, out/<p>_fit.json, clean/,
// masks/<p>_text.png / _bubbles.png, layout/, trans/, hist/<p>.json, hist/<p>/**; never draw/ (the browser's)
const pageObject = (page) => new RegExp(`^(src|out|clean|masks|layout|trans|hist)/${page}(\\.|/|_(fit|text|bubbles)\\.)`);

export class FakePipeline {
  /**
   * @param o {r2 (the R2 binding or its fake), keys: [pipeline key pairs], nowS(), stepMs, build,
   *           picture(w, h, mark) -> bytes of a lettered page, size(bytes) -> {w, h} | null, readText(bytes, n, id) -> a line,
   *           leftPieces: the leftover check's made-up pieces per lettered page (null / absent = a GPU job without the
   *           list in its detail; a number = `left`, `left_rev` and `left_list` on each lettered page, a piece under an
   *           added box gone)}
   */
  constructor(o) {
    this.r2 = o.r2;
    this.keys = o.keys;
    this.nowS = o.nowS;
    this.stepMs = o.stepMs || 0;
    this.build = o.build || "fake";
    this.picture = o.picture || ((w, h, mark) => te.encode(`lettered page ${w}x${h} #${mark}`));
    this.size = o.size || (() => null);
    this.readText = o.readText || ((bytes, n, id) => `(made-up source ${n}.${id})`);
    this.runs = [];   // {job, action, ok, code}: what happened, for tests
    // how many of the next multi-page edits stop in their lettering, after the lines were written (the stand's
    // POST /devstand/fail_lettering, tests): as the real job's `partial` failure
    this.failLettering = 0;
    // how many of the next multi-page edits fail once their first page is there (POST /devstand/fail_back, tests): the
    // project goes back as it was, newer than before (deploy/pipeline.py _kept_done); hold: it waits in between, `held` then
    this.failBack = 0;
    this.backHold = null;   // {until: a promise, held}
    this.leftPieces = o.leftPieces ?? null;
    this.letterSvg = !!o.letterSvg;   // [agent] letter_svg of the real job: an SVG lettering is taken (off by default)
    // Gemma 4 / Hy4 (the stand's POST /devstand/hy4, tests): Hy4 cannot be reached. An Hy4 project's run
    // then pauses (failed, error_code hy4_down) after `hy4DownAfter` pages of a start, before the first page of a continue
    // (the box rule's runs alike: a confirm is a continue);
    // a redo / a line's re-translate of a finished Hy4 project fails and leaves it done (as deploy/pipeline.py)
    this.hy4Down = false;
    this.hy4DownAfter = 1;
    // 🈯 the language the made-up pages speak (the stand's POST /devstand/speaks, tests), "" = the chosen one: a start
    // whose task carries may_ask then rests with the question (awaiting, note_code other_lang, other_lang {found, src}
    // in the sealed detail; nothing read is counted) until a continue with `lang` brings the sealed answer
    this.speaks = "";
  }

  /**
   * The leftover check after a page is lettered (the real job: typeset.check_left -> out/<page>_left.json, read into the
   * sealed detail by deploy/pipeline.py detail_of): `leftPieces` made-up pieces along the page's foot, the ones under an
   * added box (a `hand` line) gone; `left` counts them all, `left_list` holds at most LEFT_MAX, a text over LEFT_TEXT_MAX
   * characters as "". Nothing without leftPieces (as a GPU job without the list).
   */
  _checkLeft(p) {
    if (this.leftPieces == null) return;
    const n = Math.max(0, Math.floor(Number(this.leftPieces) || 0)), no = Number(p.name) || 0;
    const hands = (p.units || []).filter((u) => u.hand).map((u) => u.bbox);
    const over = (a, b) => a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3];
    const all = [];
    for (let k = 0; k < n; k++) {
      const col = k % 4, row = Math.floor(k / 4) % 3;
      const box = [Math.round(p.w * (0.04 + 0.24 * col)), Math.round(p.h * (0.80 + 0.06 * row)), Math.round(p.w * (0.24 + 0.24 * col)), Math.round(p.h * (0.85 + 0.06 * row))];
      if (!hands.some((h) => Array.isArray(h) && over(box, h))) all.push({ box, text: `(made-up leftover ${no}.${k + 1})`, score: 0.9 });
    }
    p.left = all.length;
    p.left_rev = p.v;
    p.left_v = 3;   // (transapp/leftover.py RULE)
    p.left_list = all.slice(0, LEFT_MAX).map((e) => ({ ...e, text: e.text.length <= LEFT_TEXT_MAX ? e.text : "" }));
  }

  async _sleep() { if (this.stepMs) await new Promise((r) => setTimeout(r, this.stepMs)); }

  /** Run one task as the GPU job would (errors end as status.json failed + error_code, as the real job's `finally`; a
   * failed edit / redo of a finished project leaves it done as it was, with the code and note_code "<action>_failed"; a
   * refusal that changed nothing (`unchanged`) leaves a project that is not finished as it was, its own codes and a new
   * `updated`; a multi-page edit whose lettering stopped after its lines were written (`partial`) has written its failed
   * state itself, note_code "edit_partial"). */
  async run(task) {
    const arrived = this.nowS();
    const c = { user: task.user, job: task.job, base: `ch/${task.user}/${task.job}/`, task };
    // the mark of the task that writes, in every status.json (deploy/pipeline.py): the first 24 letters of its envelope's hash
    if (task.envelope && typeof task.envelope.ct === "string")
      c.mark = { m: [...new Uint8Array(await crypto.subtle.digest("SHA-256", b64d(task.envelope.ct)))].map((x) => x.toString(16).padStart(2, "0")).join("").slice(0, 24), at: Math.floor(arrived) };
    const st0 = (await this._getJSON(c.base + "status.json")) || {};
    const keptDone = ["edit", "redo"].includes(task.action) && st0.state === "done";
    const failed = async (code, e = null) => {
      if (e && e.partial) return null;
      const st = (await this._getJSON(c.base + "status.json")) || {};
      const rev = Math.max(Number(st0.rev || 0), Number(st.rev || 0));
      if (keptDone) return this._status(c, { ...st0, rev, progress: null, note_code: `${task.action}_failed`, error_code: code });
      // (a refused confirm says so in error_code beside the state as it was: deploy/pipeline.py _kept_as_was)
      if (e && e.unchanged && st0.state) return this._status(c, { ...st0, rev, ...(code === "quote_changed" ? { error_code: code } : {}) });
      return this._status(c, { ...st, state: "failed", progress: null, error_code: code });
    };
    let opened;
    try {
      opened = await openEnvelope(task.envelope, { keys: this.keys, user: task.user, job: task.job, action: task.action, nowS: arrived });
    } catch (e) {
      const code = e instanceof EnvelopeError ? e.code : "bad_format";
      this.runs.push({ job: task.job, action: task.action, ok: false, code });
      return failed(`envelope_${code}`);
    }
    c.ck = opened.ck;
    c.fields = opened.fields;
    c.floatIds = opened.floatIds;
    try {
      boxPair(task, opened.fields);   // (the box rule's sealed numbers beside the clear ones, before anything is read)
      await this._work(c, task, opened.fields);
      this.runs.push({ job: task.job, action: task.action, ok: true });
    } catch (e) {
      this.runs.push({ job: task.job, action: task.action, ok: false, code: e.code || "fault" });
      if (c.box) c.box.giveBack();
      await failed(e.code || "fault", e);
    } finally {
      c.ck = null;   // the key is dropped when the task ends
    }
  }

  async _getJSON(key) { const o = await this.r2.get(key); return o ? JSON.parse(await o.text()) : null; }
  async _bytes(key) { const o = await this.r2.get(key); return o ? new Uint8Array(await o.arrayBuffer()) : null; }
  async _status(c, s) {
    const st = { v: 1, state: s.state, progress: s.progress ?? null, n_pages: s.n_pages || 0, n_done: s.n_done || 0,
      note_code: s.note_code || "", error_code: s.error_code || "", rev: s.rev || 0, updated: this.nowS(), build: this.build, ...(c.mark ? { task: c.mark } : {}) };
    // 🤖 ✍ who translates (pipeline_who.mjs; c.who = what the detail sealed last in this task says): a finished run of a
    // project that still waits for lines is "awaiting" with its note code; the clear numbers beside it
    if (c.who) {
      if (["done", "awaiting"].includes(st.state)) { st.state = c.who.state; if (!st.note_code && !st.error_code) st.note_code = c.who.note_code; }
      Object.assign(st, { n_done: c.who.n_done }, c.who.numbers);
    } else for (const k of ["who_n", "bill", "agent_done", "me_done"]) if (s[k] !== undefined) st[k] = s[k];   // (a refused task: the numbers stay)
    // the box rule: the totals (a refused task: as they are), and a finished run with boxes no quote holds rests at its quote
    if (c.box) {
      st.bx = c.box.totals();
      if (st.state === "done" && !st.note_code && !st.error_code && c.box.waits()) { st.state = "awaiting"; st.note_code = "quote"; }
    } else if (s.bx) st.bx = s.bx;
    // Hy4's lettered pages (deploy/pipeline.py tr_numbers): an Hy4 project's, or the count frozen at a switch to Gemma 4
    if (Number.isSafeInteger(s.tr_hy4) && s.tr_hy4 > 0) st.tr_hy4 = s.tr_hy4;
    await this.r2.put(c.base + "status.json", JSON.stringify(st), { httpMetadata: { contentType: "application/json" } });
    return st;
  }
  async _seal(c, rel, bytes) {
    if (rel === "detail.enc") {   // 🤖 ✍ every sealed detail of a project with kinds: each page's kind and `done`, the waiting counts
      const d = JSON.parse(new TextDecoder().decode(bytes));
      if (c.box) {   // the box rule: each page's bx {ok, hand, of} (the page prices a paid edit from them)
        for (const p of d.pages || []) p.bx = c.box.numbers(p);
        if (d.state === "done" && c.box.waits()) d.state = "awaiting";
        bytes = te.encode(JSON.stringify(d));
      }
      if (whoProject(d)) {
        const end = whoEnd(d);
        if (["done", "awaiting"].includes(d.state)) { d.state = end.state; if (end.awaiting) d.awaiting = end.awaiting; else delete d.awaiting; }
        c.who = { state: end.state, note_code: end.note_code, n_done: countOf(d).n_done, numbers: whoNumbers(d) };
        bytes = te.encode(JSON.stringify(d));
      }
    }
    await this.r2.put(c.base + rel, await WT.encryptBytes(c.ck, bytes, { job: c.job, name: rel }),
      { httpMetadata: { contentType: "application/octet-stream" } });
  }
  async _open(c, key, name) {
    const b = await this._bytes(key);
    if (!b) throw Object.assign(new Error("missing"), { code: "missing_input" });
    return WT.decryptBytes(c.ck, b, { job: c.job, name });
  }

  async _work(c, task, fields) {
    const st0 = (await this._getJSON(c.base + "status.json")) || {};
    let rev = Number(st0.rev || 0);
    const encDetail = await this._bytes(c.base + "detail.enc");
    let d = encDetail ? await WT.decryptJSON(c.ck, encDetail, { job: c.job, name: "detail.enc" }) : null;
    if (d && Number.isInteger(d.rev) && d.rev > rev) rev = d.rev;   // the detail already stored sets the floor (as the GPU job)
    const count = () => countOf(d);
    const hy4Of = () => !!d && (d.options || {}).translator === "hy4";
    const trHy4 = () => {
      if (!d) return 0;
      const n = (d.pages || []).filter((p) => p.done).length;
      return hy4Of() ? n : Math.min(Math.max(0, Number(d.hy4_done) || 0), n);
    };
    const hy4Down = () => Object.assign(new Error("Hy4 Flash is not reachable right now"), { code: "hy4_down" });
    // codes: status.json's {error_code, note_code} when they are not the detail's (a project kept failed, a partial edit)
    const write = async (state, extra = {}, withDetail = false, codes = {}) => {
      d = { ...d, state, updated: this.nowS(), ...extra };
      if (withDetail) {
        // rev raised first and sealed into the detail; the status.json written after it carries the same number
        // (the page refuses a detail with a lower rev than one it opened: code stale)
        rev += 1; d = { ...d, rev };
        await this._seal(c, "detail.enc", te.encode(JSON.stringify(d)));
      }
      await this._status(c, { state, progress: d.progress, ...count(), rev, error_code: codes.error_code ?? (extra.error_code || ""),
        note_code: codes.note_code || "", tr_hy4: trHy4() });
    };
    // the box rule (a task the Worker marks bx: 1, or 2 under pricing v2): its gate, and every lettered page bills its boxes
    if (task.bx === 1 || task.bx === 2) c.box = new BoxRule(this, c.job, () => d, hy4Of, task);
    const letter = async (p, i) => {
      if (c.box) c.box.translate(p);
      await this._seal(c, `out/${p.name}.png`, this.picture(p.w, p.h, 17 * (i + 1) + p.v * 7)); this._checkLeft(p);
      if (c.box) c.box.lettered(p);
    };
    // the box rule's run: the pages within their room lettered (with progress), then at rest (its quote, or done)
    const boxRun = async (extra = {}) => {
      const todo = c.box.toLetter();
      for (let i = 0; i < todo.length; i++) {
        const p = todo[i];
        // an Hy4 project while Hy4 cannot be reached (deploy/pipeline.py: fireworks.Down at a page's translation) pauses
        // as without the box rule: a start after hy4DownAfter pages, a continue (a confirm too) before its first page
        if (hy4Of() && this.hy4Down && i >= (task.action === "start" ? this.hy4DownAfter : 0))
          return write("failed", { progress: null }, true, { error_code: "hy4_down" });
        await write("translating", { progress: { step: i + 1, of: todo.length } }); await this._sleep();
        if (p.relettering) p.v += 1;
        await letter(p, d.pages.indexOf(p)); p.done = true; delete p.relettering;
        await write("lettering", { progress: { step: i + 1, of: todo.length } }, true); await this._sleep();
      }
      const waits = c.box.waits();
      return write(waits ? "awaiting" : "done", { progress: null, redo: [], error: "", ...(waits ? {} : { finished: this.nowS() }), ...extra }, true,
        { note_code: waits ? "quote" : "" });
    };
    await this._sleep();
    // page_action / confirm belong to an edit's page action only, addbox to an edit (deploy/pipeline.py check_fields),
    // before anything is read
    const f0 = isObj2(fields) ? fields : {};
    if (task.action === "edit" ? "confirm" in f0 && !("page_action" in f0) : "page_action" in f0 || "confirm" in f0) manyFail("bad_task");
    if (task.action !== "edit" && "addbox" in f0) manyFail("bad_task");
    if (("page_lang" in f0) !== (task.lang === 1)) manyFail("bad_task");   // 🈯 the answer: sealed and marked, or neither
    // the reading and the clean-up of every page, with progress (the texts: the start's own, or the stored pictures')
    const readPages = async (texts) => {
      for (const state of ["reading", "erasing"]) {
        for (let i = 0; i < d.pages.length; i++) { await write(state, { progress: { step: i + 1, of: d.pages.length } }); await this._sleep(); }
        if (state === "reading") d.pages.forEach((p, i) => { p.units = unitsFor(i + 1, p.w, p.h, texts[i]); });
      }
    };
    const linesOf = (bytes, n) => [1, 2].map((id) => this.readText(bytes, n, id));

    if (task.action === "start" || (task.action === "continue" && !d)) {
      const manifest = JSON.parse(new TextDecoder().decode(await this._open(c, `in/${c.user}/${c.job}/manifest`, "manifest")));
      if (!manifest || manifest.v !== 1 || !Array.isArray(manifest.files)) throw Object.assign(new Error("manifest"), { code: "bad_manifest" });
      const pages = [], texts = [], came = [], { first: most, first_out: out = 0 } = task.options || {};
      for (const f of manifest.files) {
        const ext = extOf(f.name);
        if (![...PICTURE_EXT, ".zip", ".cbz"].includes(ext)) continue;   // the stand knows pictures and zips (the real pipeline: PDFs and more)
        const bytes = await this._open(c, `in/${c.user}/${c.job}/${f.obj}`, f.obj);
        came.push(...(PICTURE_EXT.includes(ext) ? [{ ext, bytes }] : zipPages(bytes)));
      }
      const of = came.length + out;
      if (most) came.splice(most);   // (only the first pages of the files: options.first, transapp/download.py First)
      for (const { ext, bytes } of came) {
        const stem = pad(pages.length + 1);
        await this._seal(c, `src/${stem}${ext}`, bytes);
        const sz = this.size(bytes) || { w: 800, h: 1200 };
        pages.push({ name: stem, src: `${stem}${ext}`, w: sz.w, h: sz.h, done: false, v: 1, units: [], hidden: false });
        texts.push(linesOf(bytes, pages.length));
      }
      const t0 = this.nowS();
      const note = typeof f0.style_note === "string" ? f0.style_note.trim() : "";   // (sealed in the start task, never a clear option)
      d = { id: c.job, title: typeof fields.title === "string" ? fields.title : "", options: note ? { ...task.options, style_note: note } : task.options,
        reader: { rtl: !!(task.options || {}).rtl, strip: false }, created: t0, run_started: t0, finished: 0, progress: null,
        note: "", error: "", timings: {}, glossary: {}, redo: [], urls: [], uploads: manifest.files.map((f) => f.name), pages, hidden_pages: 0,
        ...(most && of > pages.length ? { first: { n: pages.length, of } } : {}) };
      if (!pages.length) return write("failed", { error_code: "no_pages" }, true);
      if (pages.length > Number(task.max_pages || 1e9)) return write("failed", { error_code: "too_many_pages" }, true);
      const opts = task.options || {};
      if (c.box && task.may_ask === 1 && this.speaks && ![opts.src, opts.dst].includes(this.speaks)) {   // 🈯 it asks
        c.box.unread();   // (before the first status of the look: a count that falls again would stay charged)
        for (let i = 0; i < Math.min(5, pages.length); i++) { await write("reading", { progress: { step: i + 1, of: pages.length } }); await this._sleep(); }
        return write("awaiting", { progress: null, other_lang: { found: this.speaks, src: opts.src } }, true, { note_code: "other_lang" });
      }
      await readPages(texts);
      if (c.box) {   // the box rule: no box translated before a confirm (or the limit's own) holds it
        c.box.read(task, f0);
        return boxRun({ timings: { read: 1, erase: 1, translate: 2, letter: 1, total: Math.round(this.nowS() - t0) } });
      }
      for (let i = 0; i < pages.length; i++) {
        if (hy4Of() && this.hy4Down && i >= this.hy4DownAfter) return write("failed", { progress: null }, true, { error_code: "hy4_down" });
        await write("translating", { progress: { step: i + 1, of: pages.length } }); await this._sleep();
        if (whoKind(d, pages[i].name) !== "app") pages[i].units.forEach((u) => { u.tr = ""; });   // 🤖 ✍ read and cleaned; the lines stay blank
        await letter(pages[i], i); pages[i].done = true;
        await write("lettering", { progress: { step: i + 1, of: pages.length } }, true); await this._sleep();
      }
      return write("done", { progress: null, finished: this.nowS(), timings: { read: 1, erase: 1, translate: 2, letter: 1, total: Math.round(this.nowS() - t0) } }, true);
    }
    if (!d) throw Object.assign(new Error("no project"), { code: "no_project" });
    if (task.action === "continue" && st0.state !== "done") d.run_started = this.nowS();   // (each run has its own start: jobs.py _run_one)
    // 🈯 the answer (deploy/pipeline.py _lang_answer): the pages are read in that language from the first one and go on
    // as the start would have, its limit too; an answer that fits no question changes nothing
    if (task.lang === 1) {
      const q = d.other_lang, lang = f0.page_lang;
      if (!q || ![q.found, q.src].includes(lang))
        return write(st0.state || "failed", { progress: null }, false, { error_code: "no_question", note_code: st0.note_code || "" });
      delete d.other_lang;
      d.lang_answer = lang;
      if (lang !== q.src) { d.options = { ...d.options, src: lang, rtl: lang === "ja" }; d.reader = { ...d.reader, rtl: lang === "ja" }; }
      const texts = [];
      for (const p of d.pages) texts.push(linesOf(await this._open(c, `${c.base}src/${p.src}`, `src/${p.src}`), texts.length + 1));
      await readPages(texts);
      c.box.read(task, f0);
      return boxRun();
    }
    // Gemma 4 / Hy4 (deploy/pipeline.py _switch_translator): Hy4 could not be reached and the person chose Gemma 4 — a
    // continue with the sealed {translator: "gemma"} and the same word in the clear, for an Hy4 project only, alone. The
    // project's options lose `translator`, the pages Hy4 lettered keep its price (hy4_done), the switch is logged; a
    // finished or waiting project only records it
    if ("translator" in f0) {
      if (task.action !== "continue" || f0.translator !== "gemma" || task.translator !== "gemma" || !hy4Of()
          || "who_pages" in f0 || "finish" in f0) manyFail("bad_task");
      const lettered = trHy4(), { translator: _was, ...opts } = d.options || {};
      d.options = opts;
      d.hy4_done = lettered;
      d.translator_log = [...(Array.isArray(d.translator_log) ? d.translator_log : []), { from: "hy4", to: "gemma", t: Math.floor(this.nowS()) }];
      if (["done", "awaiting"].includes(st0.state)) return write(st0.state, { progress: null }, true, { error_code: "" });
    } else if (task.translator !== undefined) manyFail("bad_task");
    // 🤖 ✍ who translates: a who change, "finish the rest", the agent's lettering, the style note (and T17's refusals)
    const who = await whoWork({ task, d, fields: f0, letter, svg: this.letterSvg,
      translate: (p) => p.units.forEach((u) => { if (!u.tr) u.tr = `Made-up line ${Number(p.name)}.${u.id}`; }) });
    if (who) return write("done", { progress: null, redo: [] }, true);
    if (task.action === "edit" && "edits" in fields) return this._editMany(c, d, withText(d, fields), write, letter, st0);
    if (task.action === "edit" && "page_action" in fields) return this._pageAction(c, d, fields, write, st0);
    if (task.action === "edit" && "addbox" in fields) return this._addbox(c, d, fields, write, letter, st0);
    const page = d.pages.find((p) => p.name === fields.page);
    if (task.action === "edit") {
      // refused before anything is written, as the real job's _edit (the core: a page or a line it does not have):
      // `unchanged`, so a project that is not finished keeps its status.json as it was
      if (!page) throw Object.assign(new Error("edit"), { code: "no_such_page", unchanged: true });
      if (!Array.isArray(fields.units) || fields.units.some((u0) => !page.units.some((x) => x.id === Number(u0 && u0.id))))
        throw Object.assign(new Error("edit"), { code: "bad_edit", unchanged: true });
      // a line for the translator of an Hy4 project while Hy4 cannot be reached: refused before anything is written
      if (hy4Of() && this.hy4Down && fields.units.some((u0) => u0 && u0.retranslate === true)) throw hy4Down();
      fields = withText(d, fields);
      if (c.box) c.box.gate(task, f0, page, fields.units, 0);   // (the box rule: a page past its room asks a quote or a paid edit)
      await write("lettering", { redo: [{ page: page.name, what: "line" }], progress: null });
      for (const u0 of fields.units) {
        const u = page.units.find((x) => x.id === Number(u0 && u0.id));
        // px: the letter size a hand-framed line keeps (the real GPU job passes a unit's keys on whole)
        if (u) for (const k of LINE_KEYS) if (k in u0) u[k] = asRead(k, u0[k]);
        // 🈂 a line sent to the translator again (the real job: its `hint` goes into the translator's notes block and
        // is kept nowhere). The fake: " (again)" at the line's end, unless the hint holds "ZZSAME" (the same wording
        // again); a kept line is left as it is. The hints are kept in memory for the tests (this.hints).
        if (u && u0.retranslate === true) {
          (this.hints ||= []).push({ page: page.name, id: u.id, hint: typeof u0.hint === "string" ? u0.hint : null });
          if (!u.keep && !String(u0.hint || "").includes("ZZSAME")) u.tr = `${u.tr} (again)`;
        }
      }
      // the page's panel frames by hand (null = the detector's again)
      if ("panels" in fields) { page.panels = fields.panels || []; page.panels_user = fields.panels !== null; }
      page.v += 1; await this._sleep(); await letter(page, 0);
      return write("done", { redo: [] }, true);
    }
    if (task.action === "redo") {
      // {page, what}, or several pages {pages, what}: each once, a hidden page of the list left as it is; so is, for a new
      // translation, a lettered page without a line that has an original text (none left: no_text, deploy/pipeline.py _with_text)
      const many = "pages" in fields, named = many ? (Array.isArray(fields.pages) ? fields.pages : []) : [fields.page];
      const all = named.map((n) => d.pages.find((p) => p.name === n)), shown = many ? all.filter((p) => p && !p.hidden) : all;
      if (!shown.length || all.some((p) => !p) || new Set(named).size !== named.length || (many && "page" in fields)
          || !["translate", "read"].includes(fields.what)) throw Object.assign(new Error("redo"), { code: "bad_redo" });
      const orig = (u) => !!String(u.src || "").trim(), anew = fields.what === "translate";
      const list = anew ? shown.filter((p) => !p.done || p.units.some(orig)) : shown;
      if (!list.length) throw Object.assign(new Error("no_text"), { code: "no_text" });
      if (c.box) { list.forEach((p) => c.box.redoGate(p)); if (list.some((p) => p.done)) c.box.needFix(task); }
      if (hy4Of() && this.hy4Down) throw hy4Down();   // (a finished project stays done, note_code redo_failed)
      await write("translating", { redo: list.map((p) => ({ page: p.name, what: fields.what })), progress: null }); await this._sleep();
      for (const [i, p] of list.entries()) {
        p.units.forEach((u) => { if (!anew || orig(u)) u.tr = `${u.tr} (again)`; });
        p.v += 1; await letter(p, i);
      }
      return write("done", { redo: [] }, true);
    }
    if (task.action === "continue" && c.box) {
      // the box rule: a confirm whose numbers are not the project's own now changes nothing (quote_changed)
      if (isObj2(task.quote) && !c.box.confirm(task, f0))
        return write(st0.state || "awaiting", { progress: null }, false, { error_code: "quote_changed", note_code: st0.note_code || "" });
      return boxRun();
    }
    if (task.action === "continue") {
      // (also the pages whose lines a multi-page edit changed before its lettering stopped: their "letter" entries; a
      // hidden page is never lettered: it is in no export)
      if (hy4Of() && this.hy4Down && d.pages.some((p) => p.hidden !== true && !p.done))
        return write("failed", { progress: null }, true, { error_code: "hy4_down" });   // (paused again: the page asks again)
      for (let i = 0; i < d.pages.length; i++) {
        const p = d.pages[i];
        if (p.hidden === true) continue;
        if (!p.done || p.relettering) { if (p.relettering) p.v += 1; await letter(p, i); p.done = true; delete p.relettering; }
      }
      return write("done", { finished: this.nowS(), progress: null, redo: [], error: "" }, true);
    }
    throw Object.assign(new Error("action"), { code: "bad_action" });
  }

  /**
   * The multi-page edit (as deploy/pipeline.py around the core's edit_many): everything checked first (a refusal
   * writes nothing: bad_task, bad_edit, no_such_page); the names part applied; per page the lines whose text is still
   * `was` (a line kept as drawn, one already of that text or one that reads otherwise now is skipped), one history
   * step per changed page (_beforeEdit / _afterEdit: the stand's history); the changed pages lettered again. The
   * answer's skipped list is not kept anywhere (as the GPU job drops it). A project that was stopped or had failed keeps
   * that state and its codes (the core letters its pages inside the edit, jobs._letter_now). With failLettering: the
   * lettering stops after the lines were written, as the real job's `partial` failure: the lines stay, their pages are
   * marked (relettering, "letter" entries for ▶ Continue), the project ends failed with note_code "edit_partial".
   */
  async _editMany(c, d, fields, write, letter, st0 = {}) {
    const m = checkMany(fields, { floatIds: !!c.floatIds });
    const byName = new Map(d.pages.map((p) => [p.name, p]));
    if (m.plan.some((x) => !byName.has(x.page))) manyFail("no_such_page");
    // a page never lettered has no lines to check (its lines are skipped); every other line named exists
    for (const x of m.plan) {
      const p = byName.get(x.page);
      if (p.done && x.units.some((u) => !p.units.some((v) => v.id === u.id))) manyFail("bad_edit");
    }
    if (m.what === "edit" && c.box) for (const x of m.plan) {   // (an "edit": no page may ask for a text box that is not confirmed)
      const p = byName.get(x.page);
      if (p.done && p.hidden !== true) c.box.gate({ ...c.task, extra: undefined }, fields, p, x.units.filter((u) => u.more && (u.was === null || u.was === p.units.find((v) => v.id === u.id).tr)).map((u) => u.more), 0);
    }
    // (pricing v2: a change of a lettered page's lines has a price; none sent: refused, nothing written)
    const differs = (u, u0) => (u0.was === null || u0.was === u.tr) && (u0.more
      ? u0.more.retranslate === true || LINE_KEYS.some((k) => k in u0.more && JSON.stringify(u[k] ?? null) !== JSON.stringify(u0.more[k] ?? null))
      : !u.keep && !u.pending && u0.tr !== u.tr);
    if (c.box && m.plan.some((x) => { const p = byName.get(x.page);
      return p.done && p.hidden !== true && ("panels" in x || x.units.some((u0) => differs(p.units.find((v) => v.id === u0.id), u0))); })) c.box.needFix(c.task);
    if (m.names) applyNames(d, m.names, m.who, this.nowS());
    // (the stand's failLines: the pages whose lines the translator does not bring; they keep their lines and pictures)
    const asked = m.plan.filter((x) => byName.get(x.page).hidden !== true && x.units.some((u) => u.more?.retranslate === true)).map((x) => x.page);
    const gone = asked.filter((n) => (this.failLines || []).includes(n));
    this.failLines = (this.failLines || []).filter((n) => !asked.includes(n));
    if (gone.length && gone.length === asked.length) throw Object.assign(new Error("failed"), { code: "failed" });
    delete d.lines_failed;
    if (gone.length) d.lines_failed = gone;
    if (gone.length && c.box?.fixTask) c.box.fixTask = { p: c.box.fixTask.p - gone.length, b: c.box.fixTask.b - gone.reduce((n, x) => n + boxPage(byName.get(x)).of, 0) };
    if (this.failBack > 0 && m.plan.length > 1) {
      this.failBack -= 1;
      const was = d.pages, pages = structuredClone(was), first = m.plan[0], p = pages.find((x) => x.name === first.page);
      for (const u0 of first.units) { const u = p.units.find((v) => v.id === u0.id), f = u0.more || { tr: u0.tr }; for (const k of LINE_KEYS) if (k in f) u[k] = asRead(k, f[k]); }
      await write("lettering", { pages, progress: null }, true);
      if (this.backHold) { this.backHold.held = true; await this.backHold.until; }
      await write("lettering", { pages: was, state: st0.state, progress: null }, true);
      throw Object.assign(new Error("failed"), { code: "failed" });
    }
    const changed = [];
    for (const x of m.plan) {
      const p = byName.get(x.page);
      if (!p.done || p.hidden === true) continue;
      this._beforeEdit(c, p);
      let n = 0;
      for (const u0 of x.units) {
        const u = p.units.find((v) => v.id === u0.id);
        if (u0.more) {   // a line with other fields than its text: as the one-page edit writes it, unless it reads otherwise by now
          if (u0.was !== null && u0.was !== u.tr) continue;
          if (u0.more.retranslate === true) {
            (this.hints ||= []).push({ page: p.name, id: u.id, hint: typeof u0.more.hint === "string" ? u0.more.hint : null });
            if (gone.includes(p.name)) continue;
            if (!u.keep && !String(u0.more.hint || "").includes("ZZSAME")) u.tr = `${u.tr} (again)`;
            n += 1;   // (the page is lettered again also when the translator kept its wording)
            continue;
          }
          for (const k of LINE_KEYS) if (k in u0.more && JSON.stringify(u[k] ?? null) !== JSON.stringify(u0.more[k] ?? null)) { u[k] = asRead(k, u0.more[k]); n += 1; }
          continue;
        }
        if (u.keep || u.pending || (u0.was !== null && u0.was !== u.tr) || u0.tr === u.tr) continue;
        u.tr = asRead("tr", u0.tr);
        n += 1;
      }
      if ("panels" in x) { p.panels = x.panels || []; p.panels_user = x.panels !== null; n += 1; }
      if (n) { changed.push(p); this._afterEdit(c, p, x.units.some((u) => u.more?.retranslate) ? "model" : m.who, x.units.some((u) => u.more?.retranslate) ? "line" : m.what, n); }
    }
    const names = new Set(changed.map((p) => p.name));
    const rest = (d.redo || []).filter((r) => !(r && r.what === "letter" && names.has(r.page)));
    if (changed.length) {
      const letters = changed.map((p) => ({ page: p.name, what: "letter" }));
      await write("lettering", { redo: [...rest, ...letters], progress: null });
      if (this.failLettering > 0) {
        this.failLettering -= 1;
        for (const p of changed) p.relettering = true;
        await write("failed", { progress: null, error: MANY_PARTIAL }, true, { error_code: "failed", note_code: "edit_partial" });
        throw Object.assign(new Error("failed"), { code: "failed", partial: true });
      }
      for (const p of changed) { p.v += 1; await this._sleep(); await letter(p, d.pages.indexOf(p)); delete p.relettering; }
    }
    if (["failed", "stopped"].includes(st0.state)) {
      // (the edit's own note codes of an earlier task do not stay: the real job words job.json's note again)
      const note = ["edit_partial", "edit_failed", "redo_failed"].includes(st0.note_code) ? "" : st0.note_code || "";
      return write(st0.state, { redo: rest, progress: null }, true, { error_code: st0.error_code || "", note_code: note });
    }
    return write("done", { redo: rest, progress: null }, true);
  }

  /**
   * 🙈 🗑 A page action (as deploy/pipeline.py _page_action around the core's set_hidden / delete_page): checked first (a
   * refusal writes nothing: bad_task, no_such_page, last_page). Hide / show: the page's mark in the sealed detail
   * (`hidden` per page, job.json's `hidden` list, `hidden_pages`), one step of the page's history when the mark changes
   * (_markStep: the stand's history), nothing lettered. Delete: every stored object of the page goes (pageObject; the
   * drawing's draw/ objects are the browser's) and the page leaves the detail, its mark, its redo entries and its history
   * (_pageGone). A project that was stopped or had failed keeps that state and its codes, as the multi-page edit.
   */
  async _pageAction(c, d, fields, write, st0 = {}) {
    const a = checkPageAction(fields);
    const page = d.pages.find((p) => p.name === a.page);
    if (!page) manyFail("no_such_page");
    if (a.action === "delete") {
      if (d.pages.length <= 1) manyFail("last_page");
      const re = pageObject(a.page), gone = [];
      let cursor;
      do {
        const r = await this.r2.list({ prefix: c.base, cursor });
        for (const o of r.objects) if (re.test(o.key.slice(c.base.length))) gone.push(o.key);
        cursor = r.truncated ? r.cursor : undefined;
      } while (cursor);
      if (gone.length) await this.r2.delete(gone);
      d.pages = d.pages.filter((p) => p !== page);
      d.redo = (d.redo || []).filter((r) => !(r && r.page === a.page));
      this._pageGone(c, page);
    } else if ((page.hidden === true) !== (a.action === "hide")) {
      page.hidden = a.action === "hide";
      this._markStep(c, page, a.who, a.action);
    }
    markHidden(d);
    await this._sleep();
    if (["failed", "stopped"].includes(st0.state)) {
      const note = ["edit_partial", "edit_failed", "redo_failed"].includes(st0.note_code) ? "" : st0.note_code || "";
      return write(st0.state, { progress: null }, true, { error_code: st0.error_code || "", note_code: note });
    }
    // (🈯 a project that asks for its page language still asks)
    if (d.other_lang) return write("awaiting", { progress: null }, true, { note_code: "other_lang" });
    return write("done", { progress: null }, true);
  }

  /**
   * ➕ An added text box (as deploy/pipeline.py _addbox around the core's addbox, run at once): checked first (a refusal
   * writes nothing: bad_task, bad_edit, no_such_page, a box outside the page; addbox_text for a blank source line in a
   * project whose `picture` option is off, before any write). The box becomes a line of its own (`hand`, its `box`; a
   * blank source is "read" as readText makes it, a blank translation made up), one "addbox" step of the page's history
   * (_beforeEdit / _afterEdit), the page lettered again (its leftover pieces under the box gone). A project that was
   * stopped or had failed keeps that state and its codes, as the multi-page edit.
   */
  async _addbox(c, d, fields, write, letter, st0 = {}) {
    const a = checkAddbox(fields);
    const page = d.pages.find((p) => p.name === a.page);
    if (!page) manyFail("no_such_page");
    if (!page.w || !page.h) manyFail("bad_edit");   // a page not read yet
    const [x0, y0, x1, y1] = a.box;
    if (x1 <= 0 || y1 <= 0 || x0 >= page.w || y0 >= page.h) manyFail("bad_edit");   // (the core's frame_box: off the page)
    const cl = (v, m) => Math.round(Math.max(0, Math.min(m, v)));
    const box = [cl(x0, page.w), cl(y0, page.h), cl(x1, page.w), cl(y1, page.h)];
    if (!a.src && (d.options || {}).picture === false) manyFail("addbox_text");
    if (c.box) c.box.gate(c.task, isObj2(c.fields) ? c.fields : {}, page, null, 1);   // (the box rule: free within the room, else a paid edit)
    this._beforeEdit(c, page);
    const i = d.pages.indexOf(page), id = Math.max(0, ...page.units.map((u) => Number(u.id) || 0)) + 1;
    page.units.push({ id, kind: a.kind, bbox: box, bubble: null, src: a.src || this.readText(null, i + 1, id),
      tr: a.tr || `Made-up line ${i + 1}.${id}`, low: false, keep: false, fit: { size: 22, mode: "fit", dir: "h" },
      scale: null, font: null, dir: null, box, pending: false, hand: true, src_read: null });
    this._afterEdit(c, page, a.who, "addbox", 1);
    await write("lettering", { progress: null });
    page.v += 1; await this._sleep(); await letter(page, i);
    if (["failed", "stopped"].includes(st0.state)) {
      const note = ["edit_partial", "edit_failed", "redo_failed"].includes(st0.note_code) ? "" : st0.note_code || "";
      return write(st0.state, { progress: null }, true, { error_code: st0.error_code || "", note_code: note });
    }
    return write("done", { progress: null, redo: [] }, true);
  }

  /** A page of a multi-page edit before / after its lines change (the stand's history records the step there). */
  _beforeEdit() {}
  _afterEdit() {}
  /** A page hidden / shown again (what = "hide" | "show"), and a page deleted (the stand's history follows them). */
  _markStep() {}
  _pageGone() {}
}

// a line's keys an edit task may set (px since app commit fd252ee: the letter size a hand frame keeps)
export const LINE_KEYS = ["tr", "keep", "scale", "font", "dir", "src", "box", "px"];
/** A value as the project's detail gives it back: a text without spaces at its ends or two in a row (transapp/translate.py
 * strip_tag). The line is kept like that here, so `was` is compared with what the real service compares it with. */
export const asRead = (k, v) => (k === "tr" && typeof v === "string" ? pyStrip(v.replace(/[ \t]{2,}/g, " ")) : v);

function unitsFor(n, w, h, texts) {
  return [1, 2].map((id) => ({ id, kind: "text",
    bbox: [Math.round(w * 0.2), Math.round(h * (0.12 + 0.3 * (id - 1))), Math.round(w * 0.55), Math.round(h * (0.36 + 0.3 * (id - 1)))],
    bubble: true, src: texts[id - 1], tr: `Made-up line ${n}.${id}`, low: false, keep: false, fit: { size: 22, mode: "fit", dir: "h" },
    scale: null, font: null, dir: null, pending: false, src_read: null }));
}
