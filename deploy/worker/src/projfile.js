// SPDX-License-Identifier: AGPL-3.0-only
// A project file (.willtoon, CONTRACT §2.9) opened as a new project: the Worker's part. The page takes the file apart and
// seals it as the new project's uploads (one bundle a page and the list, `manifest`); the start's task carries `open: 1`
// and runs on the 🪶 processor-only class (deploy/openfile.py checks and stores it). Nothing is read, translated or
// lettered, so it holds and costs no credits; it is one of the day's tasks and lives keepDays days like every project.
// The project's row carries `open` (kept here only): 1 = its file is being opened, 2 = it was opened (at rest once with
// its pages here). A project that failed with `open` 1 has nothing to go on with: no ▶ Continue, and the daily sweep
// removes it (the page deletes it at once when it is still there).
import { err } from "./http.js";
import { SEALED_MIN, sealedSize, plainSize, BASE_PAGES } from "./limits.js";
import { boxOn, priceList, isV2 } from "./box.js";
import { lightOn } from "./price.js";

const MB = 1024 * 1024;
/** A project file holds a page's picture up to four times over (source, cleaned, lettered, undo steps): its bound is this
 * many times the plan's for a project's own files (transapp/projfile.py SIZE_TIMES). */
export const OPEN_TIMES = 4;
/** The list (every entry's name, size and hash; project.json; the marked lines), plain text at most: openfile.py's bound
 * (SEALED_MANIFEST_MAX; each of the three is at most 16 MB in the file). */
export const LIST_MAX = 64 * MB;
/** ... and the upload links live, and the start may come, this many times longer than an upload's (more bytes a page). */
export const WAIT_TIMES = 4;

/** PROJECT_FILE = "1": the deployed GPU job knows the opening. Only for projects priced by pages and text boxes. */
export const projectFileOn = (env) => String((env && env.PROJECT_FILE) ?? "").trim() === "1" && boxOn(env) && isV2(priceList(env));

/** The create body's `open`: -> is it the opening of a project file? */
export function openAsked(body, env) {
  if (body.open === undefined || body.open === null) return false;
  if (body.open !== 1) throw err(400, "bad_open", "open: 1 with the opening of a project file");
  if (!projectFileOn(env)) throw err(400, "open_off", "opening a project file is not switched on in this service");
  return true;
}

/** The sealed files of an opening ([{obj, size}]: "manifest" and one bundle a page, f001 …) against the plan's limits.
 * -> [{obj, size, kind: "part"}] ("part": as large as an archive may be, limits.js sealedMax). */
export function openFiles(files, pages, L, plan) {
  const p = L[plan] || L.free;
  if (!Array.isArray(files) || !Number.isSafeInteger(pages) || pages < 1 || files.length !== pages + 1)
    throw err(400, "bad_open", "files: the list and one bundle a page");
  if (pages > p.pagesPerJob)
    throw err(413, "too_many_pages", "a project has more pages than your plan allows; split the project", { pages, max: p.pagesPerJob });
  const names = new Set(["manifest", ...Array.from({ length: pages }, (_, i) => "f" + String(i + 1).padStart(3, "0"))]);
  let together = 0;
  const out = files.map((f) => {
    const { obj, size } = f && typeof f === "object" ? f : {};
    if (!names.delete(obj)) throw err(400, "bad_object_name", "an object name is not the next f + digits or manifest");
    if (!Number.isSafeInteger(size) || size < SEALED_MIN)
      throw err(400, "bad_file_size", "a file's size is not the size of a sealed file", { min: SEALED_MIN });
    const max = obj === "manifest" ? Math.min(LIST_MAX, L.archiveBytes) : L.archiveBytes;
    if (size > sealedSize(max)) throw err(413, "file_too_large", "a file is too big", { max_mb: max / MB });
    together += plainSize(size);
    return { obj, size, kind: "part" };
  });
  if (together > p.projectBytes * OPEN_TIMES)
    throw err(413, "project_too_large", "the files of this project are too big together",
      { max_mb: (p.projectBytes * OPEN_TIMES) / MB, mb: Math.ceil(together / MB) });
  return out;
}

/** How many times the usual time a project's uploads have: more for an opening, for more than 200 pages and for an
 * archive over the usual size (both only where large projects are on: limits.js BASE_PAGES). row: {open, n_pages, files} */
export const waitTimes = (row, L) => (row.open || Number(row.n_pages) > BASE_PAGES
  || (row.files || []).some((f) => f.kind !== "manifest" && f.size > sealedSize(L.archiveBytes)) ? WAIT_TIMES : 1);
/** The clear marks of its start's task. */
export const openTask = (row, env) => (row.open ? { open: 1, ...(lightOn(env) ? { light: 1 } : {}) } : {});
/** Its file did not open (`st` = the project's status now): nothing of it is here. */
export const openFailed = (row, st) => row.open === 1 && !!row.started && st.state === "failed";
/** What a read teaches the row: the file was opened. */
export const openDone = (row, st, busy) => row.open === 1 && !!row.started && !busy && ["done", "stopped", "awaiting"].includes(st.state);
export const openFailedErr = () => err(409, "open_failed", "this project file was not opened: delete this project and open the file again");
