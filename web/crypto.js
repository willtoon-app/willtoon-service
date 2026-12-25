// SPDX-License-Identifier: AGPL-3.0-only
// Willtoon: the page's encryption (deploy/PRIVACY_DESIGN.md §2-3). The exact bytes are in docs/CRYPTO_FORMAT.md; the GPU
// job's twin is deploy/crypt.py; tests/vectors/crypto_v1.json proves both write the same bytes. WebCrypto only (no library,
// no home-made cryptography): AES-256-GCM, HKDF-SHA-256, PBKDF2-HMAC-SHA-256, ECDH P-256, crypto.getRandomValues.
// Loaded as a plain <script> (one global, WTCrypto) and by Node for the tests (module.exports). Every failure throws a
// WTCrypto.CryptError with a .code (docs/CRYPTO_FORMAT.md §9) and a message without content; nothing returns part of a
// plaintext. Keys are non-extractable CryptoKeys; raw key bytes exist only inside one call (comments say where) and are
// zero-filled after it (best effort: a JS engine may have copied them; strings such as the recovery code cannot be wiped).
"use strict";
const WTCrypto = (() => {
  const CHUNK = 1048576, TAG = 16, SALT = 16, NONCE = 12, HEADER = 20, MAX_CHUNKS = 2 ** 32;
  const ITER_DEFAULT = 600000, ITER_MAX = 10000000, TEXT_MAX = 65536, FIELD_MAX = 1024, TASK_MAX = 1048576;
  const INFO = { file: "willtoon file v1", wrap: "willtoon wrap v1", text: "willtoon text v1", id: "willtoon account id v1",
    task: "willtoon task v1" };
  const te = new TextEncoder();
  const MAGIC = te.encode("WTN1");
  const cr = () => globalThis.crypto;   // looked up at each call (Node 18 tests install it after loading this file)
  const sub = () => cr().subtle;

  class CryptError extends Error {
    constructor(code, msg) { super(msg ? code + ": " + msg : code); this.name = "CryptError"; this.code = code; }
  }
  const fail = (code, msg) => { throw new CryptError(code, msg); };

  // ---------------------------------------------------------------- bytes
  const u8 = (x) => x instanceof Uint8Array ? x : x instanceof ArrayBuffer ? new Uint8Array(x)
    : ArrayBuffer.isView(x) ? new Uint8Array(x.buffer, x.byteOffset, x.byteLength) : fail("bad_args", "bytes expected");
  function concat(...parts) {
    const all = parts.map((p) => Array.isArray(p) ? Uint8Array.from(p) : u8(p));
    const out = new Uint8Array(all.reduce((n, p) => n + p.length, 0));
    let o = 0; for (const p of all) { out.set(p, o); o += p.length; }
    return out;
  }
  const u32 = (n) => { const b = new Uint8Array(4); new DataView(b.buffer).setUint32(0, n); return b; };
  const u64 = (n) => { const b = new Uint8Array(8), d = new DataView(b.buffer); d.setUint32(0, Math.floor(n / 2 ** 32)); d.setUint32(4, n >>> 0); return b; };
  // a length-prefixed UTF-8 field of the additional data: "a|b" + "c" can never equal "a" + "b|c"
  function wellFormed(s) {   // TextEncoder would turn a lone surrogate into U+FFFD silently; Python refuses it: so do we
    for (let i = 0; i < s.length; i++) {
      const c = s.charCodeAt(i);
      if (c >= 0xd800 && c <= 0xdbff) { const d = s.charCodeAt(i + 1); if (!(d >= 0xdc00 && d <= 0xdfff)) return false; i++; }
      else if (c >= 0xdc00 && c <= 0xdfff) return false;
    }
    return true;
  }
  function field(s, what) {
    if (typeof s !== "string" || !s) fail("bad_args", what + " missing");
    if (!wellFormed(s)) fail("bad_args", what + " not valid Unicode");
    const b = te.encode(s);
    if (b.length > FIELD_MAX) fail("bad_args", what + " too long");
    return concat(u32(b.length), b);
  }
  const hex = (b) => Array.from(u8(b), (x) => x.toString(16).padStart(2, "0")).join("");
  function b64e(b) {
    b = u8(b); let s = "";
    for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode.apply(null, b.subarray(i, i + 0x8000));
    return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  }
  function b64d(s, what) {   // base64url without padding; only the one canonical spelling is accepted
    if (typeof s !== "string" || !/^[A-Za-z0-9_-]*$/.test(s) || s.length % 4 === 1) fail("bad_format", what);
    const bin = atob(s.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((s.length + 3) % 4));
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    if (b64e(out) !== s) fail("bad_format", what);
    return out;
  }
  const rand = (n) => cr().getRandomValues(new Uint8Array(n));
  function utf8(b) {
    try { return new TextDecoder("utf-8", { fatal: true }).decode(b); } catch (e) { return fail("bad_format", "not UTF-8"); }
  }

  // ---------------------------------------------------------------- primitives (WebCrypto)
  const isHkdf = (k) => !!k && typeof k === "object" && k.algorithm && k.algorithm.name === "HKDF";
  const needKey = (k, what) => isHkdf(k) || fail("bad_args", what + " must be a CryptoKey of WTCrypto");
  const hkdfBase = (raw) => sub().importKey("raw", raw, "HKDF", false, ["deriveKey", "deriveBits"]);
  const hkdfAes = (base, salt, info, usages) => sub().deriveKey({ name: "HKDF", hash: "SHA-256", salt, info },
    base, { name: "AES-GCM", length: 256 }, false, usages || ["encrypt", "decrypt"]);
  const gcmEnc = async (key, iv, ad, pt) =>
    new Uint8Array(await sub().encrypt({ name: "AES-GCM", iv, additionalData: ad, tagLength: 128 }, key, pt));
  async function gcmDec(key, iv, ad, ct) {
    try { return new Uint8Array(await sub().decrypt({ name: "AES-GCM", iv, additionalData: ad, tagLength: 128 }, key, ct)); }
    catch (e) { return fail("auth", "does not open (wrong key, wrong context or changed bytes)"); }
  }
  // subkeys of the account key: one purpose each (the AK itself never encrypts anything)
  const akSub = (ak, info) => { needKey(ak, "account key"); return hkdfAes(ak, new Uint8Array(0), te.encode(info)); };

  // ---------------------------------------------------------------- the account key and its recovery code
  async function accountKeyId(ak) {
    needKey(ak, "account key");
    return hex(await sub().deriveBits({ name: "HKDF", hash: "SHA-256", salt: new Uint8Array(0), info: te.encode(INFO.id) }, ak, 64));
  }
  // Crockford base32 letters (no I L O U); "W1" + 52 letters of key + 6 check letters = 60, shown as 15 groups of 4.
  // The check is the BCH checksum of bech32m (BIP-173 generator, BIP-350 constant) over the 60 five-bit values: every
  // error touching at most 4 letters is caught (tests/: every single wrong letter and every swapped pair, exhaustively).
  const B32 = "0123456789ABCDEFGHJKMNPQRSTVWXYZ", PREFIX = [28, 1], BCH_CONST = 0x2bc830a3;
  const GEN = [0x3b6a57b2, 0x26508e6d, 0x1ea119fa, 0x3d4233dd, 0x2a1462b3];
  function polymod(vals) {
    let c = 1;
    for (const v of vals) {
      const top = c >>> 25;
      c = (((c & 0x1ffffff) << 5) ^ v) >>> 0;
      for (let i = 0; i < 5; i++) if ((top >>> i) & 1) c = (c ^ GEN[i]) >>> 0;
    }
    return c;
  }
  function codeOf(raw) {   // 32 bytes -> "W1XX-XXXX-…"
    const vals = [...PREFIX]; let acc = 0, bits = 0;
    for (const byte of raw) {
      acc = (acc << 8) | byte; bits += 8;
      while (bits >= 5) { bits -= 5; vals.push((acc >>> bits) & 31); }
      acc &= (1 << bits) - 1;
    }
    vals.push((acc << (5 - bits)) & 31);   // 256 = 51*5 + 1: the last letter carries 1 bit and 4 zero bits
    const pm = (polymod([...vals, 0, 0, 0, 0, 0, 0]) ^ BCH_CONST) >>> 0;
    for (let i = 0; i < 6; i++) vals.push((pm >>> (5 * (5 - i))) & 31);
    return vals.map((v) => B32[v]).join("").match(/.{4}/g).join("-");
  }
  function codeBytes(text) {   // typed text -> 32 raw bytes (the caller zero-fills them); spaces, dashes, case, O/I/L forgiven
    if (typeof text !== "string") fail("bad_code", "not text");
    const s = text.normalize("NFKC").toUpperCase().replace(/[\s\-\u2010-\u2015\u30fc]+/g, "").replace(/O/g, "0").replace(/[IL]/g, "1");
    if (s.length !== 60) fail("bad_code", "60 letters expected");
    const v = Array.from(s, (c) => B32.indexOf(c));
    if (v.some((x) => x < 0)) fail("bad_code", "a letter that is not in the code's alphabet");
    if (v[0] !== PREFIX[0] || v[1] !== PREFIX[1]) fail("bad_code", "not a Willtoon v1 code");
    if (polymod(v) !== BCH_CONST) fail("bad_code", "check letters do not match (a typing slip)");
    const out = new Uint8Array(32); let acc = 0, bits = 0, j = 0;
    for (const x of v.slice(2, 54)) {
      acc = (acc << 5) | x; bits += 5;
      if (bits >= 8) { bits -= 8; out[j++] = (acc >>> bits) & 255; acc &= (1 << bits) - 1; }
    }
    if (j !== 32 || acc !== 0) fail("bad_code", "padding bits not zero");
    return out;
  }
  function checkRecoveryCode(text) { try { codeBytes(text).fill(0); return true; } catch (e) { return false; } }
  function normalizeRecoveryCode(text) { const raw = codeBytes(text); try { return codeOf(raw); } finally { raw.fill(0); } }

  // Raw AK bytes exist only inside the calls that make a key, read one from a code, open one from a box, or seal a box.
  // Each key comes with its `hold`: the raw AK sealed under an AES key of its own that cannot be exported, so that a box can
  // be made later without asking for a code. A script inside the page could open it, as it could use the key itself
  // (docs/CRYPTO_FORMAT.md §3 says what that means).
  const holdAD = (id) => concat(te.encode("WTH1"), field(id, "id"));
  async function fromRaw(raw) {
    const ak = await hkdfBase(raw), id = await accountKeyId(ak), nonce = rand(NONCE);
    const k = await sub().generateKey({ name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
    return { ak, id, hold: { k, nonce, ct: await gcmEnc(k, nonce, holdAD(id), raw) } };
  }
  const hasHold = (e) => !!(e && e.hold && e.hold.k && e.hold.nonce && e.hold.ct);
  const openHold = (e) => gcmDec(e.hold.k, e.hold.nonce, holdAD(e.id), e.hold.ct);   // the caller zero-fills the result
  // code: true = the recovery code too (the tests; the page makes none any more)
  async function makeAccountKey({ code = false } = {}) {
    const raw = rand(32);
    try { return { ...(await fromRaw(raw)), ...(code ? { code: codeOf(raw) } : {}) }; } finally { raw.fill(0); }
  }
  async function readRecoveryCode(text) { const raw = codeBytes(text); try { return await fromRaw(raw); } finally { raw.fill(0); } }

  // ---------------------------------------------------------------- IndexedDB: the keys this browser holds, per user id
  const DB_NAME = "willtoon-keys", STORE = "account";
  function idbOpen() {
    const I = globalThis.indexedDB;
    if (!I) fail("no_storage", "this browser keeps no keys (IndexedDB missing)");
    return new Promise((ok, bad) => {
      const r = I.open(DB_NAME, 1);
      r.onupgradeneeded = () => r.result.createObjectStore(STORE);
      r.onsuccess = () => ok(r.result);
      r.onerror = () => bad(new CryptError("no_storage", "IndexedDB refused"));
      r.onblocked = () => bad(new CryptError("no_storage", "IndexedDB blocked by another tab"));
    });
  }
  // fn(store, out) makes its requests in one transaction; what it leaves in out.v is the answer
  async function idbDo(mode, fn) {
    let db;
    try {
      db = await idbOpen();
      return await new Promise((ok, bad) => {
        // (strict: said done only when it is on the disk; Chrome answers earlier by default, and this may be the only copy)
        const t = db.transaction(STORE, mode, mode === "readwrite" ? { durability: "strict" } : {}), out = {};
        t.oncomplete = () => ok(out.v);
        t.onerror = t.onabort = () => bad(new CryptError("no_storage", "IndexedDB transaction failed"));
        fn(t.objectStore(STORE), out);
      });
    } catch (e) {   // (a browser with its site data switched off throws at the first call instead of answering)
      throw e instanceof CryptError ? e : new CryptError("no_storage", "IndexedDB: " + (e?.name || e));
    } finally { db?.close(); }
  }
  // An account may have several keys: one per browser that began without the password. "ring|<user>" holds those this
  // browser knows, {v: 1, keys: [{ak, id, hold?}], use: the id new projects take}. "<user>" holds one of them alone,
  // {v: 1, ak, id, saved}: the record of the page before this one, still written, so that page finds its key if it comes back.
  // That page's "forget the key on this device" takes out its own record alone. So a ring without it = forgotten: its keys
  // count no more, and their ids are kept in the ring for a week (gone, at: since when), so that a page still open with such
  // a key does not put it back. Both records missing = the browser cleared its storage: there the open page may.
  const RING = "ring|", GONE_MS = 7 * 86400000, entryOk = (e) => !!e && isHkdf(e.ak) && typeof e.id === "string";
  function ringOf(one, ring) {   // -> {keys, use, gone: [ids], at, loose: the ring does not know that page's key yet}
    const r = ring && ring.v === 1 ? ring : {}, keys = Array.isArray(r.keys) ? r.keys.filter(entryOk) : [];
    const ids = Array.isArray(r.gone) ? r.gone.filter((x) => typeof x === "string") : [], at = Number(r.at) || Date.now();
    if (!entryOk(one)) return { keys: [], use: null, gone: [...new Set([...ids, ...keys.map((e) => e.id)])], at: keys.length ? Date.now() : at };
    const gone = ids.filter((x) => x !== one.id);
    if (keys.some((e) => e.id === one.id)) return { keys, use: keys.some((e) => e.id === r.use) ? r.use : one.id, gone, at };
    return { keys: [...keys, { ak: one.ak, id: one.id }], use: one.id, gone, at, loose: true };   // (that page opened or made this one)
  }
  const ringPut = (st, user, { keys, use, gone, at }) => st.put({ v: 1, keys, use, ...(gone.length ? { gone, at } : {}) }, RING + user);
  function readRing(st, user, then) {
    const one = st.get(user), ring = st.get(RING + user);
    ring.onsuccess = () => then(ringOf(one.result, ring.result));   // (requests of one transaction are answered in order)
  }
  async function loadKeys({ user } = {}) {
    field(user, "user");
    const r = await idbDo("readonly", (st, out) => readRing(st, user, (x) => { out.v = x; }));
    // into the ring with it, else that page's "forget" would look like cleared storage
    if (r.loose) await idbDo("readwrite", (st) => readRing(st, user, (x) => { if (x.loose) ringPut(st, user, x); })).catch(() => {});
    return r;
  }
  // Adds keys to those this browser holds; none ever leaves by it. -> all of them, as stored. use: the id new projects take
  // from now on. main: the account's first key (GET /api/account key.id): the one the older page asks for. first: only if
  // this browser holds none yet, else the answer is what it holds (two tabs at the first sign-in: one key). back: the keys
  // the page has had open: put back where they are missing, but not a forgotten one (`entries` brings such a one back:
  // somebody opened it again).
  async function keepKeys(entries, { user, use, main, first = false, back = [] } = {}) {
    field(user, "user");
    for (const e of [...back, ...entries]) {
      needKey(e.ak, "account key");
      if (e.ak.extractable) fail("bad_args", "only a non-extractable key is kept");
      if (await accountKeyId(e.ak) !== e.id) fail("bad_args", "the key has another id");
    }
    return idbDo("readwrite", (st, out) => readRing(st, user, (was) => {
      out.v = was;
      if (first && was.keys.length) return;
      const keys = was.keys.map((e) => ({ ...e })), gone = was.gone.filter((x) => !entries.some((e) => e.id === x));
      for (const e of [...back.filter((x) => !gone.includes(x.id)), ...entries]) {
        const have = keys.find((x) => x.id === e.id);
        if (!have) keys.push({ ak: e.ak, id: e.id, ...(hasHold(e) ? { hold: e.hold } : {}) });
        else if (!hasHold(have) && hasHold(e)) have.hold = e.hold;
      }
      const by = (id) => keys.find((e) => e.id === id), now = by(use) || by(was.use) || keys[0], one = by(main) || now;
      if (!now) return;
      out.v = { keys, use: now.id, gone, at: was.at };
      ringPut(st, user, out.v);
      st.put({ v: 1, ak: one.ak, id: one.id, saved: Date.now() }, user);
    }));
  }
  // every key of the user leaves this browser, with the detail revisions kept beside them (loadRevs)
  async function forgetAccountKey({ user } = {}) {
    field(user, "user");
    await idbDo("readwrite", (st) => { [REVS + user, RING + user, user].forEach((k) => st.delete(k)); });
  }
  // At the start of a page, whoever is signed in: the keys the page before this one was told to forget leave their ring (see
  // ringOf); after GONE_MS their ids too. -> the users of whom this browser holds a key
  async function sweepKeys() {
    return idbDo("readwrite", (st, out) => {
      const q = st.getAllKeys();
      q.onsuccess = () => {
        out.v = q.result.filter((k) => typeof k === "string" && !/^(ring|rev)\|/.test(k));
        q.result.filter((k) => typeof k === "string" && k.startsWith(RING)).forEach((k) => {
          const user = k.slice(RING.length);
          readRing(st, user, (r) => {
            if (!r.gone.length && r.keys.length) return;
            if (Date.now() - r.at > GONE_MS) r.gone = [];
            if (r.keys.length || r.gone.length) ringPut(st, user, r); else st.delete(k);
          });
        });
      };
    });
  }
  // per project, the highest `rev` of a detail.enc this browser has opened (numbers only, beside the key, under
  // "rev|<user>"); a detail sealed with a lower rev is an older version served again (the page refuses it: code "stale")
  const REVS = "rev|";
  const revsOnly = (o) => Object.fromEntries(Object.entries(o && typeof o === "object" ? o : {})
    .filter(([k, v]) => typeof k === "string" && k.length <= 200 && Number.isSafeInteger(v) && v >= 0));
  async function loadRevs({ user } = {}) {
    field(user, "user");
    const r = await idbDo("readonly", (st, out) => { const q = st.get(REVS + user); q.onsuccess = () => { out.v = q.result; }; });
    return r && r.v === 1 ? revsOnly(r.revs) : {};
  }
  async function saveRevs(revs, { user } = {}) {
    field(user, "user");
    await idbDo("readwrite", (st) => { st.put({ v: 1, revs: revsOnly(revs) }, REVS + user); });
  }

  // ---------------------------------------------------------------- the key boxes (one AK each, under the password)
  const boxAD = (iter, salt, id, user) => concat(te.encode("WTB1"), u32(iter), salt, field(id, "id"), field(user, "user"));
  function checkIter(iter, minIter) {
    if (!Number.isInteger(minIter) || minIter < 1) fail("bad_args", "minIter");
    if (!Number.isInteger(iter) || iter < minIter || iter > ITER_MAX) fail("bad_params", "round count out of bounds");
  }
  async function passKey(pass, salt, iter) {
    if (typeof pass !== "string" || !pass) fail("bad_args", "passphrase missing");
    const base = await sub().importKey("raw", te.encode(pass.normalize("NFC")), "PBKDF2", false, ["deriveKey"]);
    return sub().deriveKey({ name: "PBKDF2", hash: "SHA-256", salt, iterations: iter }, base,
      { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
  }
  const BOXES_MAX = 16;
  // One v1 box per key (each needs its `hold`), all under one password. like: a box of the same password: its salt and
  // rounds are taken over, so that one stretch of the password (half a second and more on a phone) opens them all.
  async function sealKeyBoxes(entries, passphrase, { user, like, iter = ITER_DEFAULT, minIter = ITER_DEFAULT } = {}) {
    const rounds = like ? like.iter : iter;
    checkIter(rounds, minIter); field(user, "user");
    if (!Array.isArray(entries) || !entries.length || entries.length > BOXES_MAX) fail("bad_args", "keys");
    if (!entries.every(hasHold)) fail("no_hold", "this browser cannot seal that key again");
    const salt = like ? b64d(like.salt, "salt") : rand(SALT), out = [];
    if (salt.length !== SALT) fail("bad_format", "lengths");
    const pk = await passKey(passphrase, salt, rounds);
    for (const e of entries) {
      const raw = await openHold(e);
      try {
        const nonce = rand(NONCE), ct = await gcmEnc(pk, nonce, boxAD(rounds, salt, e.id, user), raw);
        out.push({ v: 1, kdf: "pbkdf2-sha256", iter: rounds, salt: b64e(salt), nonce: b64e(nonce), id: e.id, ct: b64e(ct) });
      } finally { raw.fill(0); }
    }
    return out;
  }
  // minIter: tests only (a cheap box); the page leaves it at 600 000 so a changed box cannot lower the work
  async function openBox(box, pkOf, user, minIter) {
    if (!box || typeof box !== "object" || box.v !== 1 || box.kdf !== "pbkdf2-sha256") fail("bad_format", "not a v1 key box");
    checkIter(box.iter, minIter);
    if (typeof box.id !== "string" || !/^[0-9a-f]{16}$/.test(box.id)) fail("bad_format", "id");
    const salt = b64d(box.salt, "salt"), nonce = b64d(box.nonce, "nonce"), ct = b64d(box.ct, "ct");
    if (salt.length !== SALT || nonce.length !== NONCE || ct.length !== 32 + TAG) fail("bad_format", "lengths");
    const raw = await gcmDec(await pkOf(salt, box.iter), nonce, boxAD(box.iter, salt, box.id, user), ct);
    try {
      const r = await fromRaw(raw);
      if (r.id !== box.id) fail("auth", "key id differs");
      return r;
    } finally { raw.fill(0); }
  }
  // -> {keys: the keys of the boxes this password opens, left: the ids of the others}. None opens: the first one's reason.
  async function openKeyBoxes(boxes, passphrase, { user, minIter = ITER_DEFAULT } = {}) {
    field(user, "user");
    if (typeof passphrase !== "string" || !passphrase) fail("bad_args", "passphrase missing");
    if (!Array.isArray(boxes) || !boxes.length || boxes.length > BOXES_MAX) fail("bad_format", "key boxes");
    const pks = new Map(), keys = [], left = [];
    const pkOf = (salt, iter) => {
      const at = iter + "|" + b64e(salt);
      if (!pks.has(at)) pks.set(at, passKey(passphrase, salt, iter));
      return pks.get(at);
    };
    let why = null;
    for (const box of boxes) {
      try { keys.push(await openBox(box, pkOf, user, minIter)); }
      catch (e) {
        if (!(e instanceof CryptError) || e.code === "bad_args") throw e;
        why = why || e; left.push(box && box.id);
      }
    }
    if (!keys.length) throw why;
    return { keys, left };
  }

  // ---------------------------------------------------------------- project keys (CK wrapped under the AK)
  const wrapAD = (user, job) => concat(te.encode("WTK1"), field(user, "user"), field(job, "job"));
  async function makeProjectKey(ak, { user, job } = {}) {
    const ad = wrapAD(user, job), id = await accountKeyId(ak), wk = await akSub(ak, INFO.wrap);
    const raw = rand(32);   // raw CK: only inside this call
    try {
      const nonce = rand(NONCE);
      const ct = await gcmEnc(wk, nonce, ad, raw);
      return { ck: await hkdfBase(raw), wrapped: { v: 1, id, nonce: b64e(nonce), ct: b64e(ct) } };
    } finally { raw.fill(0); }
  }
  async function unwrapRaw(ak, wrapped, user, job) {   // the caller zero-fills the result
    const ad = wrapAD(user, job);
    if (!wrapped || typeof wrapped !== "object" || wrapped.v !== 1) fail("bad_format", "not a v1 wrapped key");
    const id = await accountKeyId(ak);
    if (wrapped.id !== id) fail("wrong_key", "made with another account key");
    const nonce = b64d(wrapped.nonce, "nonce"), ct = b64d(wrapped.ct, "ct");
    if (nonce.length !== NONCE || ct.length !== 32 + TAG) fail("bad_format", "lengths");
    return gcmDec(await akSub(ak, INFO.wrap), nonce, ad, ct);
  }
  async function openProjectKey(ak, wrapped, { user, job } = {}) {
    const raw = await unwrapRaw(ak, wrapped, user, job);
    try { return await hkdfBase(raw); } finally { raw.fill(0); }
  }

  // ---------------------------------------------------------------- short texts under the AK (a project's title)
  const textAD = (user, ctx) => concat(te.encode("WTS1"), field(user, "user"), field(ctx, "ctx"));
  async function encryptText(ak, text, { user, ctx } = {}) {
    if (typeof text !== "string") fail("bad_args", "text expected");
    const ad = textAD(user, ctx), pt = te.encode(text);
    if (pt.length > TEXT_MAX) fail("too_large", "text over 64 KiB");
    const key = await akSub(ak, INFO.text), nonce = rand(NONCE);
    return b64e(concat([1], nonce, await gcmEnc(key, nonce, ad, pt)));
  }
  async function decryptText(ak, s, { user, ctx } = {}) {
    const ad = textAD(user, ctx), b = b64d(s, "text");
    if (b.length < 1 + NONCE + TAG || b[0] !== 1) fail("bad_format", "not a v1 text");
    if (b.length > 1 + NONCE + TEXT_MAX + TAG) fail("too_large", "text over 64 KiB");
    return utf8(await gcmDec(await akSub(ak, INFO.text), b.subarray(1, 1 + NONCE), ad, b.subarray(1 + NONCE)));
  }

  // ---------------------------------------------------------------- files: "WTN1" · salt · chunks (1 MiB plaintext each)
  const fileKey = (ck, salt) => hkdfAes(ck, salt, te.encode(INFO.file));
  function chunkNonce(i, last) {   // 11-byte big-endian counter · last-chunk flag
    const n = new Uint8Array(NONCE), d = new DataView(n.buffer);
    d.setUint32(3, Math.floor(i / 2 ** 32)); d.setUint32(7, i >>> 0); n[11] = last ? 1 : 0;
    return n;
  }
  const chunkAD = (ad0, i, last) => concat(ad0, u64(i), [last ? 1 : 0]);
  function source(data) {   // Blob/File (read slice by slice) or bytes
    if (typeof Blob !== "undefined" && data instanceof Blob)
      return { size: data.size, read: async (a, b) => new Uint8Array(await data.slice(a, b).arrayBuffer()) };
    const b = u8(data);
    return { size: b.length, read: async (a, e) => b.subarray(a, e) };
  }
  async function encParts(ck, data, { job, name, onProgress, onChunk } = {}) {
    needKey(ck, "project key");
    const tail = concat(field(job, "job"), field(name, "name")), src = source(data);
    const n = Math.max(1, Math.ceil(src.size / CHUNK));
    if (n > MAX_CHUNKS) fail("too_large", "file too large");
    const salt = rand(SALT), key = await fileKey(ck, salt), ad0 = concat(MAGIC, salt, tail);
    const parts = [], put = async (b) => { if (onChunk) await onChunk(b); else parts.push(b); };
    await put(concat(MAGIC, salt));
    for (let i = 0; i < n; i++) {
      const last = i === n - 1, end = Math.min(src.size, (i + 1) * CHUNK);
      await put(await gcmEnc(key, chunkNonce(i, last), chunkAD(ad0, i, last), await src.read(i * CHUNK, end)));
      if (onProgress) onProgress(end, src.size);
    }
    return parts;
  }
  async function decParts(ck, data, { job, name, onProgress } = {}) {
    needKey(ck, "project key");
    const tail = concat(field(job, "job"), field(name, "name")), src = source(data);
    if (src.size < MAGIC.length) fail("truncated", "shorter than the header");
    const head = await src.read(0, Math.min(src.size, HEADER));
    if (MAGIC.some((x, i) => head[i] !== x)) fail("bad_format", "not a WTN1 file");
    if (src.size < HEADER + TAG) fail("truncated", "no final chunk");
    const salt = head.slice(MAGIC.length, HEADER), body = src.size - HEADER, full = CHUNK + TAG;
    const n = Math.ceil(body / full), lastLen = body - (n - 1) * full;
    if (lastLen < TAG) fail("truncated", "last chunk shorter than its tag");
    if (n > MAX_CHUNKS) fail("too_large", "file too large");
    const key = await fileKey(ck, salt), ad0 = concat(MAGIC, salt, tail), parts = [];
    try {
      for (let i = 0; i < n; i++) {
        const last = i === n - 1, a = HEADER + i * full;
        parts.push(await gcmDec(key, chunkNonce(i, last), chunkAD(ad0, i, last), await src.read(a, a + (last ? lastLen : full))));
        if (onProgress) onProgress(Math.min(body, (i + 1) * full) + HEADER, src.size);
      }
    } catch (e) { for (const p of parts) p.fill(0); throw e; }   // nothing of a broken file goes out
    return parts;
  }
  // encryptFile: a Blob (or null when opts.onChunk takes each piece: header first, then each chunk, in order)
  async function encryptFile(ck, data, opts = {}) {
    const parts = await encParts(ck, data, opts);
    return opts.onChunk ? null : new Blob(parts, { type: "application/octet-stream" });
  }
  const encryptBytes = async (ck, data, opts = {}) => concat(...(await encParts(ck, data, { ...opts, onChunk: null })));
  async function decryptFile(ck, data, opts = {}) { return new Blob(await decParts(ck, data, opts), { type: opts.type || "" }); }
  const decryptBytes = async (ck, data, opts = {}) => concat(...(await decParts(ck, data, opts)));
  const encryptJSON = (ck, obj, opts = {}) => encryptBytes(ck, te.encode(JSON.stringify(obj)), opts);
  async function decryptJSON(ck, data, opts = {}) {
    const s = utf8(await decryptBytes(ck, data, opts));
    try { return JSON.parse(s); } catch (e) { return fail("bad_format", "not JSON"); }
  }

  // ---------------------------------------------------------------- the task envelope (to the pipeline's public key)
  async function pipelineKey(pk) {   // info.json's {kid, pub}: the kid must be the key's own hash (catches a mixed-up file)
    if (!pk || typeof pk !== "object" || typeof pk.kid !== "string") fail("bad_format", "pipeline key");
    const pub = b64d(pk.pub, "pipeline key");
    if (pub.length !== 65 || pub[0] !== 4) fail("bad_format", "pipeline key is not an uncompressed P-256 point");
    if (hex(new Uint8Array(await sub().digest("SHA-256", pub))).slice(0, 16) !== pk.kid) fail("bad_format", "pipeline key id");
    let key;
    try { key = await sub().importKey("raw", pub, { name: "ECDH", namedCurve: "P-256" }, false, []); }
    catch (e) { fail("bad_format", "pipeline key is not on P-256"); }
    return { pub, key, kid: pk.kid };
  }
  // the key a task may be sealed to. doc = the page's own web/pipeline_keys.json {v: 1, keys: [{kid, pub}]} (it comes
  // with the page's release); current = GET /api/info features.crypto.pipeline, which only names WHICH pinned key is in use.
  // -> the pinned entry {kid, pub} (its own pub, never the API's); a kid this page does not pin: CryptError unpinned_key
  // (nothing is sealed: the page is older than the service). sealTask checks kid = the hash of the pinned pub again.
  function pinnedKey(doc, current) {
    if (!doc || typeof doc !== "object" || doc.v !== 1 || !Array.isArray(doc.keys)) fail("bad_format", "pinned pipeline keys");
    const kid = current && typeof current === "object" ? current.kid : null;
    if (typeof kid !== "string" || !/^[0-9a-f]{16}$/.test(kid)) fail("unpinned_key", "no pipeline key id");
    const k = doc.keys.find((x) => x && typeof x === "object" && x.kid === kid && typeof x.pub === "string");
    if (!k) fail("unpinned_key", "the service's pipeline key is not pinned in this page");
    return { kid: k.kid, pub: k.pub };
  }
  // time: Unix seconds; pass the server's clock (the job refuses an envelope older than 10 minutes by its own clock)
  async function sealTask(pk, { ak, wrapped, user, job, action, fields = {}, time = Math.floor(Date.now() / 1000) } = {}) {
    if (!fields || typeof fields !== "object" || Array.isArray(fields)) fail("bad_args", "fields must be an object");
    if (!Number.isSafeInteger(time) || time < 0) fail("bad_args", "time");
    const P = await pipelineKey(pk);
    const ad = concat(te.encode("WTT1"), field(P.kid, "kid"), field(user, "user"), field(job, "job"), field(action, "action"), u64(time));
    const raw = await unwrapRaw(ak, wrapped, user, job);   // raw CK: only inside this call, then it lives in the sealed bytes
    let pt = null;
    try {
      const eph = await sub().generateKey({ name: "ECDH", namedCurve: "P-256" }, false, ["deriveBits"]);
      const epk = new Uint8Array(await sub().exportKey("raw", eph.publicKey));
      const z = new Uint8Array(await sub().deriveBits({ name: "ECDH", public: P.key }, eph.privateKey, 256));
      let key;
      try { key = await hkdfAes(await hkdfBase(z), new Uint8Array(0), concat(te.encode(INFO.task), epk, P.pub), ["encrypt"]); }
      finally { z.fill(0); }
      pt = te.encode(JSON.stringify({ ck: b64e(raw), job, action, fields }));
      if (pt.length > TASK_MAX) fail("too_large", "task over 1 MiB");
      const nonce = rand(NONCE);
      const ct = await gcmEnc(key, nonce, ad, pt);
      return { v: 1, kid: P.kid, user, job, action, t: time, epk: b64e(epk), nonce: b64e(nonce), ct: b64e(ct) };
    } finally { raw.fill(0); if (pt) pt.fill(0); }
  }

  return Object.freeze({
    VERSION: 1, CHUNK, CryptError,
    makeAccountKey, readRecoveryCode, checkRecoveryCode, normalizeRecoveryCode, accountKeyId,
    loadKeys, keepKeys, forgetAccountKey, sweepKeys, loadRevs, saveRevs,
    sealKeyBoxes, openKeyBoxes,
    makeProjectKey, openProjectKey,
    encryptText, decryptText,
    encryptFile, decryptFile, encryptBytes, decryptBytes, encryptJSON, decryptJSON,
    pinnedKey, sealTask,
  });
})();
if (typeof module !== "undefined" && module.exports) module.exports = WTCrypto;
