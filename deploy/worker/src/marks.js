// SPDX-License-Identifier: AGPL-3.0-only
// Marked lines in the hosted service (CONTRACT §5.2 "Marked lines"): the lines a person ticked to have them done again,
// each with an optional comment, and what became of them. The whole set of a project is ONE object,
// ch/<user>/<project>/marks/marks.<rev>.json.enc, written and read by the browser alone: sealed there under the project
// key with its name bound in (CRYPTO_FORMAT §8), its plain text padded to whole 4 KiB steps before sealing, moved
// straight to and from the store through the short-lived links made here. The set's `rev` (a whole number that only
// grows) is in the path, so the seal binds it: a set opens only under the rev it was sealed for, and the page refuses a
// lower rev than one it opened. Here only the newest object counts (an older one put back is passed over and removed),
// and an upload link is made only for a rev above it. The Worker sees that a project has such an object, its size in
// 4 KiB steps, its rev and when it is written; never a page, a line, a comment or an answer. The GPU job never
// opens, sends or removes it (deploy/r2sync.py BROWSER_DIRS). Marking costs no credits and needs no task, so the routes
// also answer while a task runs on the project. Deleting the project (or the account) removes the object with the rest
// of the project's folder.
import { err, json, readJSON, NO_CACHE } from "./http.js";
import { readRows, chKey, ID_RE } from "./projects.js";
import { sealedSize, plainSize, UPLOAD_TYPE } from "./limits.js";

/** The folder of the object after ch/<user>/<project>/. */
export const MARKS_DIR = "marks/";
/** The object's key after ch/<user>/<project>/ = the name bound into its seal, with the set's rev in it. */
export const marksRel = (rev) => `${MARKS_DIR}marks.${rev}.json.enc`;
const REL_RE = /^marks\/marks\.([1-9][0-9]{0,15})\.json\.enc$/;
/** A set's rev: a whole number from 1 to 2^53 - 1. */
export const revOk = (rev) => Number.isSafeInteger(rev) && rev >= 1;
/** The rev in an object's key after ch/<user>/<project>/, or 0 when the key is no set's. */
export function relRev(rel) {
  const m = REL_RE.exec(String(rel));
  const rev = m ? Number(m[1]) : 0;
  return revOk(rev) ? rev : 0;
}
/** The plain text is padded to a multiple of this before it is sealed (web/marks_cloud.js). */
export const MARKS_STEP = 4096;
const num = (v, d) => (v === undefined || v === null || v === "" || !Number.isFinite(+v) ? d : +v);

/** The limits ([vars] LIMIT_MARKS_KB: the most plain text, in KiB, a whole number of 4 KiB steps). */
export function marksLimits(env = {}) {
  const kb = Math.max(4, Math.floor(num(env.LIMIT_MARKS_KB, 256) / 4) * 4);
  return { plainBytes: kb * 1024, seconds: 5 * 60 };
}
/** The largest sealed object. */
export const marksMax = (M) => sealedSize(M.plainBytes);
/** Is this the sealed size of a padded set: 1 to the most whole 4 KiB steps of plain text? */
export function marksSizeOk(size, M) {
  if (!Number.isSafeInteger(size) || size > marksMax(M)) return false;
  const plain = plainSize(size);
  return plain >= MARKS_STEP && plain % MARKS_STEP === 0 && sealedSize(plain) === size;
}

const noProject = () => err(404, "no_project", "no such project");

async function marksRow(cx, id) {
  if (!ID_RE.test(id || "")) throw noProject();
  const row = (await readRows(cx)).find((r) => r.id === id);
  if (!row) throw noProject();   // also another user's project: its row is not in this list
  if (row.deleting) throw err(409, "deleting", "this project is being deleted");
  return row;
}

/** The newest stored set {key, size, rev} or null. Every other object under marks/ is removed: an older set (two
 * writers at the same moment leave two; the newest is what the page reads, and the other tab puts its change on it
 * again), one that is no padded set of an allowed size (the links bind the size: this is the second guard), anything
 * else. */
async function stored(cx, row, M) {
  const prefix = chKey(cx, row.id, MARKS_DIR);
  const objs = (await cx.store.list(prefix)).map((o) => {
    const size = Number(o.size) || 0, rev = relRev(MARKS_DIR + String(o.key).slice(prefix.length));
    return { key: o.key, size, rev: rev && marksSizeOk(size, M) ? rev : 0 };
  });
  let found = null;
  for (const o of objs) if (o.rev && (!found || o.rev > found.rev)) found = o;
  for (const o of objs) if (o !== found) await cx.store.remove(o.key);   // (nothing else belongs under marks/)
  return found;
}

// ---------------------------------------------------------------- GET /api/projects/{id}/marks/links
// -> {get: {url, size, rev} | null, max_bytes, step, expires}: the download link of the project's newest set and its
// rev (the page opens it with the name of that rev), null when it has none. Signed now: a set the browser rewrote never
// comes back from a cache under the same address
export async function getLinks(cx, id) {
  const row = await marksRow(cx, id);
  const M = marksLimits(cx.env);
  const o = await stored(cx, row, M);
  const get = o ? { url: await cx.store.getUrl(o.key, M.seconds, cx.now(), { fresh: true }), size: o.size, rev: o.rev } : null;
  return json({ get, max_bytes: marksMax(M), step: MARKS_STEP, expires: M.seconds }, 200, NO_CACHE);
}

// ---------------------------------------------------------------- POST /api/projects/{id}/marks/links
// {size, rev} -> {put: {url, headers, size, max_bytes}, expires}: the upload link for the set of that rev (its path:
// marks/marks.<rev>.json.enc, the name its seal binds), sealed size bound in. Only for a rev above the newest stored
// set's: else 409 marks_moved {rev: the newest} (another tab or device wrote meanwhile: read again, write on it).
// Nothing else is taken. There is no removal here: a set with no marks left is written as an empty set (its `rev` goes
// on, so an older set served again is still told apart); the object goes with the project.
export async function putLinks(cx, id, request) {
  const row = await marksRow(cx, id);
  const M = marksLimits(cx.env);
  const body = await readJSON(request);
  const keys = Object.keys(body || {}).sort();
  if (keys.length !== 2 || keys[0] !== "rev" || keys[1] !== "size")
    throw err(400, "bad_marks", "size and rev: the sealed size and the set's rev, and nothing else");
  if (Number.isSafeInteger(body.size) && body.size > marksMax(M))
    throw err(413, "marks_too_large", "too many marked lines in this project", { max_kb: M.plainBytes / 1024 });
  if (!marksSizeOk(body.size, M))
    throw err(400, "bad_marks_size", "size is not the size of a sealed, padded set", { step: MARKS_STEP });
  if (!revOk(body.rev)) throw err(400, "bad_marks", "rev: a whole number from 1 up");
  const have = await stored(cx, row, M);
  if (have && body.rev <= have.rev)
    throw err(409, "marks_moved", "the marked lines were written meanwhile; read them again", { rev: have.rev });
  const key = chKey(cx, row.id, marksRel(body.rev));
  return json({
    put: { url: await cx.store.putUrl(key, UPLOAD_TYPE, M.seconds, cx.now(), body.size), headers: { "Content-Type": UPLOAD_TYPE },
      size: body.size, max_bytes: marksMax(M) },
    expires: M.seconds,
  }, 200, NO_CACHE);
}
