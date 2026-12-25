// SPDX-License-Identifier: AGPL-3.0-only
// The opaque blobs the Worker stores or passes on (docs/CRYPTO_FORMAT.md): it never holds a key and never opens one of
// them, so it checks only what is in the clear: type, length, base64url / JSON shape, and an envelope's clear labels.
import { err } from "./http.js";

const B64URL = /^[A-Za-z0-9_-]*$/;
const HEX16 = /^[0-9a-f]{16}$/;
const isObj = (v) => !!v && typeof v === "object" && !Array.isArray(v);
const onlyKeys = (o, keys) => Object.keys(o).every((k) => keys.includes(k));

/** base64url without padding, the one canonical spelling (CRYPTO_FORMAT §1) -> bytes, or null. */
export function b64urlBytes(s) {
  if (typeof s !== "string" || !B64URL.test(s) || s.length % 4 === 1) return null;
  let bin;
  try {
    bin = atob(s.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((s.length + 3) % 4));
  } catch (e) {
    return null;
  }
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  const back = btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  return back === s ? out : null;
}
const b64len = (s, n) => { const b = b64urlBytes(s); return !!b && b.length === n; };

export const isAccountId = (id) => typeof id === "string" && HEX16.test(id);

/** u/<user>/key.json body: {id} (CRYPTO_FORMAT §3 account id). */
export function checkAccountId(id) {
  if (!isAccountId(id)) throw err(400, "bad_account_id", "the account key id is not 16 hex letters");
  return id;
}

/** A wrapped project key, CRYPTO_FORMAT §6: {v: 1, id, nonce (12 B), ct (48 B)}. */
export function checkWrappedKey(k) {
  if (!isObj(k) || !onlyKeys(k, ["v", "id", "nonce", "ct"]) || k.v !== 1 || !isAccountId(k.id) || !b64len(k.nonce, 12)
    || !b64len(k.ct, 48))
    throw err(400, "bad_key", "the project key is not a wrapped key of format 1");
  return { v: 1, id: k.id, nonce: k.nonce, ct: k.ct };
}

// A title sealed under the account key, CRYPTO_FORMAT §7: b64url(u8(1) || nonce 12 || ct + tag 16). The format allows
// 64 KiB; a project title here may hold up to 1 024 UTF-8 bytes (the rows of jobs.json stay small). That is the name cap's
// byte bound (transapp/namecap.py BYTES, web/namecap.js NC_BYTES; a test compares them): the page applies the whole cap
// before it seals, and the sealed size is all of a name the Worker can see.
export const TITLE_PLAIN_MAX = 1024;
export function checkTitleEnc(s, { optional = false } = {}) {
  if (optional && (s === undefined || s === null)) return null;
  const b = b64urlBytes(s);
  if (!b || b.length < 1 + 12 + 16 || b.length > 1 + 12 + TITLE_PLAIN_MAX + 16 || b[0] !== 1)
    throw err(400, "bad_title", "the title is not a sealed title of format 1 (at most 1024 bytes)", { max_bytes: TITLE_PLAIN_MAX });
  return s;
}

/** 🈯 The page language a project goes on with, sealed as a title is; every code is filled up to 12 bytes (CRYPTO_FORMAT §7). */
export const isSrcEnc = (s) => b64len(s, 1 + 12 + 12 + 16) && b64urlBytes(s)[0] === 1;

/** The key box, CRYPTO_FORMAT §5. */
export function checkKeyBox(box) {
  const ok = isObj(box) && onlyKeys(box, ["v", "kdf", "iter", "salt", "nonce", "id", "ct"]) && box.v === 1
    && box.kdf === "pbkdf2-sha256" && Number.isInteger(box.iter) && box.iter >= 600000 && box.iter <= 10000000
    && b64len(box.salt, 16) && b64len(box.nonce, 12) && isAccountId(box.id) && b64len(box.ct, 48);
  if (!ok) throw err(400, "bad_keybox", "the key box is not a key box of format 1");
  return { v: 1, kdf: box.kdf, iter: box.iter, salt: box.salt, nonce: box.nonce, id: box.id, ct: box.ct };
}

/** An account's projects are under at most so many keys (one per browser that began without the password), and as many key
 *  boxes are kept. A key without a project does not count. */
export const KEYS_MAX = 8;
export const manyKeysErr = () => err(409, "too_many_keys", "the projects of this account were made in 8 browsers already", { max: KEYS_MAX });

/** PUT /api/keybox {boxes, was}: one key box per key of the account (1 to 8), and the nonces of the stored ones the page
 *  read before it made these (none: []). More than 8 can be stored for a while: boxes that were put back (account.js). */
export function checkKeyBoxes(b) {
  if (!onlyKeys(b, ["boxes", "was"]) || !Array.isArray(b.boxes) || !b.boxes.length
    || !Array.isArray(b.was) || b.was.length > 2 * KEYS_MAX || !b.was.every((n) => b64len(n, 12)))
    throw err(400, "bad_keybox", "send the key boxes and the nonces of the stored ones");
  if (b.boxes.length > KEYS_MAX) throw manyKeysErr();
  const boxes = b.boxes.map(checkKeyBox);
  if (new Set(boxes.map((x) => x.id)).size !== boxes.length) throw err(400, "bad_keybox", "two key boxes of one key");
  return { boxes, was: b.was };
}

/** POST /api/key/fresh {keep, jobs}: the ids of the keys this device holds, and of the projects its question named. */
export function checkFresh(b) {
  const list = (a, max, ok) => Array.isArray(a) && a.length <= max && a.every((x) => typeof x === "string" && ok(x));
  if (!onlyKeys(b, ["keep", "jobs"]) || !list(b.keep, 64, isAccountId) || !b.keep.length || !list(b.jobs, 1000, (x) => x.length < 40))
    throw err(400, "bad_fresh", "keep: the ids of the keys this device holds; jobs: the ids of the projects to delete");
  return b;
}

// ---------------------------------------------------------------- task envelopes (CRYPTO_FORMAT §9.2)
export const ENVELOPE_AGE_S = 600;     // at most 10 minutes old …
export const ENVELOPE_AHEAD_S = 60;    // … and 1 minute ahead of the Worker's clock
const TASK_PLAIN_MAX = 1048576;
const CT_MAX_CHARS = Math.ceil(((TASK_PLAIN_MAX + 16) * 4) / 3);
export const ENVELOPE_BODY_MAX = CT_MAX_CHARS + 4096;   // the request body of a task route

/**
 * The clear labels of an envelope against the route: user = the signed-in user, job = the route's project, action = the
 * route's, kid = a configured pipeline key, t within −600 … +60 s of the Worker's clock, sizes. -> {env, ct (bytes)}.
 * The Worker cannot check the sealed part (it has no key); the GPU job checks all of it again (CRYPTO_FORMAT §9.3).
 */
export function checkEnvelope(e, { user, job, action, kids, nowS }) {
  if (!isObj(e) || !onlyKeys(e, ["v", "kid", "user", "job", "action", "t", "epk", "nonce", "ct"]) || e.v !== 1
    || ["kid", "user", "job", "action", "epk", "nonce", "ct"].some((k) => typeof e[k] !== "string")
    || !Number.isSafeInteger(e.t) || e.t < 0)
    throw err(400, "bad_envelope", "the task is not a sealed task of format 1");
  if (e.ct.length > CT_MAX_CHARS) throw err(413, "envelope_too_large", "the sealed task is too large", { max_kb: TASK_PLAIN_MAX / 1024 });
  const epk = b64urlBytes(e.epk);
  const ct = b64urlBytes(e.ct);
  if (!epk || epk.length !== 65 || epk[0] !== 4 || !b64len(e.nonce, 12) || !ct || ct.length < 16)
    throw err(400, "bad_envelope", "the task is not a sealed task of format 1");
  if (!kids.includes(e.kid))
    throw err(400, "envelope_key", "the task was sealed to a pipeline key this service does not have; reload the page");
  if (e.user !== user || e.job !== job || e.action !== action)
    throw err(400, "envelope_mismatch", "the sealed task was made for another user, project or action");
  if (e.t < nowS - ENVELOPE_AGE_S)
    throw err(400, "envelope_expired", "the sealed task is too old; try again", { max_age_s: ENVELOPE_AGE_S });
  if (e.t > nowS + ENVELOPE_AHEAD_S)
    throw err(400, "envelope_future", "the sealed task is dated in the future; try again", { max_ahead_s: ENVELOPE_AHEAD_S });
  return { env: { v: 1, kid: e.kid, user: e.user, job: e.job, action: e.action, t: e.t, epk: e.epk, nonce: e.nonce, ct: e.ct }, ct };
}

/** SHA-256 of an envelope's ciphertext bytes, hex: what the Worker keeps for 10 minutes to pass each envelope once. */
export async function envelopeHash(ctBytes) {
  const d = new Uint8Array(await crypto.subtle.digest("SHA-256", ctBytes));
  return [...d].map((x) => x.toString(16).padStart(2, "0")).join("");
}
