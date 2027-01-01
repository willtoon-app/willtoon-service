// /static/projfile.js
// SPDX-License-Identifier: AGPL-3.0-only
// The project file (.willtoon): the whole project saved to one file, opened again later here or on the other side (your own
// PC <-> the online service). Saving is one item of the project's ⋯ menu (#mg-save-file). Opening needs no control of its
// own: a project file dropped or chosen where pages are added is known by its first bytes, whatever its name, and opens
// as a new project at once (newproject.js mgAddFiles asks pfTake first). What the file holds: docs/CONTRACT.md §2.9.
//
// Own PC: the server writes the file (GET …/download?what=project) and reads it (POST /api/projects/open).
// Shown only where the server says so: GET /api/info `exports` lists "project" (config [features] project_file).
/* hosted */
// The online service: this tab does both (web/projfile_cloud.js); shown when GET /api/info features.project_file is on.
/* /hosted */
"use strict";
// What the opened project's notes say, and why a file was not opened: the own PC server's code, or the reason
// web/projfile_cloud.js gives -> a whole sentence of the page's dictionary (web/i18n.js "pf.…") with the file's {name}
const PF_NOTES = {
  font: "pf.noFont", model: "pf.noModel",
  /* hosted */
  history: "pf.noHistory",
  /* /hosted */
};
const PF_WHY = {
  not_project: "pf.badKind", damaged: "pf.badDamaged", newer: "pf.badNewer",
  /* hosted */
  ours: "pf.badOurs", slow: "pf.badSlow", unread: "pf.badRead", too_many_openings: "pf.badToday",
  // (the browser's own names: the file was changed, moved or deleted on the disk after it was chosen)
  NotReadableError: "pf.badChanged", NotFoundError: "pf.badChanged",
  /* /hosted */
};
/** When the service's next day begins (midnight UTC), as the person's own clock shows it. */
function pfNextDay(now = new Date()) {
  const at = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1));
  try { return new Intl.DateTimeFormat(typeof uiLang === "function" ? uiLang() : undefined, { month: "long", day: "numeric", hour: "numeric", minute: "2-digit" }).format(at); }
  catch (e) { return at.toLocaleString(); }
}
/** Why the file `name` was not opened. A reason without a sentence of its own is told in the server's words. */
const pfWhy = (name, e) => { const k = PF_WHY[e.pf || e.body?.code || e.name]; return k ? t(k, { max: e.body?.max, name, when: pfNextDay() }) : t("pf.openFail", { name, msg: e.message }); };
const PF = { saving: false, pct: 0, queue: [], opening: false };
const PF_EXT = ".willtoon", PF_FIRST = "manifest.json";

/** Is saving and opening switched on here? */
function pfOn() {
  if (typeof APP === "undefined") return false;
  /* hosted */
  if (inCloud()) return APP.info?.features?.project_file === true && !!window.pfcOpen;
  /* /hosted */
  return Array.isArray(APP.info?.exports) && APP.info.exports.includes("project");
}

/** The places that speak of project files (where pages are added; the hosted page's question after a project and its red
 * warning) do so only where they can be opened. Called once GET /api/info is there (newproject.js mgFillOptions). */
function pfPlaces() {
  mgFieldSay();   // (web/newproject.js)
  /* hosted */
  const on = pfOn(), word = (el, was, now) => { if (el) { el.dataset.i18n = on ? now : was; el.textContent = t(el.dataset.i18n); } };
  word($("#keep-banner"), "keep.banner", "pf.banner");
  const note = $("#keep-note");   // (named in the box's description only while it shows: a hidden text named there is read out)
  if (note) { note.hidden = !on; note.closest("[aria-describedby]").setAttribute("aria-describedby", "keep-name keep-text keep-more" + (on ? " keep-note" : "")); }
  /* /hosted */
}

// ---------------------------------------------------------------- opening
/** Does the file begin as a project file (a ZIP whose first entry is manifest.json)? */
async function pfIs(f) {
  try {
    const b = new Uint8Array(await f.slice(0, 30 + PF_FIRST.length).arrayBuffer());
    return b[0] === 0x50 && b[1] === 0x4b && b[2] === 3 && b[3] === 4 && new TextDecoder().decode(b.subarray(30)) === PF_FIRST;
  } catch (e) { return false; }
}
/** The files dropped or chosen where pages are added: true = looked at here first (a picture never is). Project files open,
 * one after the other; everything else goes on to the form as before (mgAddFiles). */
function pfTake(files) {
  if (!pfOn() || files.every((f) => MG_PIC.test(f.name))) return false;
  (async () => {
    const rest = [];
    for (const f of files) {
      if (MG_PIC.test(f.name)) rest.push(f);
      else if (await pfIs(f)) PF.queue.push(f);
      else if (f.name.toLowerCase().endsWith(PF_EXT)) toast(() => t("pf.badKind", { name: f.name }), true, 9000);
      else rest.push(f);
    }
    if (rest.length) mgAddFiles(rest, true);
    pfNext();
  })();
  return true;
}
async function pfNext() {
  if (PF.opening) return;
  PF.opening = true;
  try { while (PF.queue.length) await pfOpen(PF.queue.shift()); } finally { PF.opening = false; mgRenderFiles(); }
}
// (the files' line of the form says how far it is; the form itself stays as it is)
function pfShow(key, o) { const el = $("#mg-files"); if (el) el.textContent = t(key, o); }
/** The file sent and opened as a new project -> {id, notes}. */
function pfSend(f, name) {
  /* hosted */
  if (inCloud()) return window.pfcOpen(f, (key, pct) => pfShow("pf." + key, { name, pct }));
  /* /hosted */
  // (the bytes as they are: a renamed file's own type would be refused)
  return apiUpload("/api/projects/open", f.slice(0, f.size, "application/octet-stream"),
    (pct) => (pct < 100 ? pfShow("pf.opening", { name, pct }) : pfShow("pf.checking", { name })));
}
async function pfOpen(f) {
  const name = f.name;
  pfShow("pf.opening", { name, pct: 0 });
  try {
    const r = await pfSend(f, name);
    toast(() => t("pf.opened"));
    for (const n of r.notes || []) if (PF_NOTES[n]) toast(() => t(PF_NOTES[n]), false, 9000);
    await mgLoad(); await mgOpen(r.id);
  } catch (e) { if (!e.stale) toast(() => pfWhy(name, e), true, 9000); }
}

// ---------------------------------------------------------------- saving
// a network failure in the page's own words, not the browser's English "Failed to fetch" (as app.js api)
const pfNet = (p) => p.catch(() => { const e = new Error(t("toast.netFail")); e.net = true; throw e; });
/** The open project as one file -> {file (its name), blob}. */
async function pfFile(j) {
  /* hosted */
  if (inCloud()) return { file: String(mgName(j)).replace(/[\\/:*?"<>|]+/g, "_").slice(0, 100) + PF_EXT,
    blob: await window.pfcSave(j.id, (pct) => { PF.pct = pct; pfRender(); }) };
  /* /hosted */
  const q = "what=project", base = `/api/projects/${encodeURIComponent(j.id)}/download`;
  // with an access key: a one-time ticket for exactly this file (the key stays in a header, as in web/exports.js)
  const viaTicket = async () => pfNet(fetch(apiUrl((await postJSON(`${base}-ticket?${q}`, {})).url)));
  let r = accessOn() ? await viaTicket() : await pfNet(fetch(apiUrl(`${base}?${q}&link=1`)));
  if (r.status === 401 && !accessOn() && await accessAsk()) r = await viaTicket();
  if (!r.ok) {
    const body = await exBody(r);
    throw new Error(body?.code === "running" ? t("pf.running") : srvText(typeof body === "string" ? body || t("toast.netFail") : body?.error || t("toast.netFail")));
  }
  return { file: exFileName(r.headers.get("Content-Disposition"), j.id + PF_EXT), blob: await pfNet(r.blob()) };
}
// a rest that no file carries -> what is said instead of saving, or "". The open question on the page language: the file would
// open without it, and ▶ Continue would go on in the wrong language
function pfFirst(j) {
  if (window.langqWaits?.(j)) return "langq.waits";
  /* hosted */
  // an edit that was cut off, or that failed when a page's old picture was gone already (one finished page less:
  // deploy/pipeline.py _kept_done): its free ▶ Continue puts the page and its steps right, while from a file that page
  // would have to be paid again
  const cut = j.error_code === "no_news" || (/^(edit|redo)_failed$/.test(j.note_code || "") && j.n_done < j.n_pages);
  if (inCloud() && !!j.box && j.state === "failed" && cut && !(boxNext(j.box.next)?.credits > 0)) return "code.not_finished";
  /* /hosted */
  return "";
}
window.pfFirst = pfFirst;
async function pfSave() {
  const j = MG.job, b = $("#mg-save-file");
  if (!j || !b || PF.saving || !pfOn()) return;
  // changes not applied are in no stored file yet, so the saved one would lack them: said, with their pages, instead
  if (MG.dirty.size) {
    const pages = kpNums(MG.dirty);
    toast(() => mkT("app.unsaved", { pages }), true, 9000);
    return;
  }
  const first = pfFirst(j);
  if (first) { toast(() => t(first), true, 9000); return; }
  PF.saving = true; PF.pct = 0; pfRender();
  try {
    const { file, blob } = await pfFile(j);
    const a = document.createElement("a"), url = URL.createObjectURL(blob);
    a.href = url; a.download = file; a.hidden = true;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
    if (window.signsLater?.works(MG.job?.id === j.id ? MG.job : j)) toast(() => t("prog.signs"));   // (as with a download)
  } catch (e) { if (!e.stale) toast(() => t("pf.saveFail", { msg: e.message || t("toast.netFail") }), true, 9000); }
  finally { PF.saving = false; pfRender(); }
}
/** The menu item, drawn with the project's head (projects.js mgRenderHead). */
function pfRender() {
  const b = $("#mg-save-file"); if (!b) return;
  const j = typeof MG !== "undefined" ? MG.job : null;
  b.hidden = !pfOn() || !j;
  if (b.hidden) return;
  const run = mgJobActive(j);
  b.disabled = run || PF.saving;
  b.title = t(!run ? "pf.saveTitle" : mgNoStop() ? "pf.wait" : "pf.running");   // (no ⏹ here: nothing to stop)
  b.firstElementChild.textContent = t(!PF.saving ? "pf.save" : PF.pct ? "pf.savingPct" : "pf.saving", { pct: PF.pct });
}
window.pfTake = pfTake;
window.pfRender = pfRender;
window.pfPlaces = pfPlaces;
document.addEventListener("DOMContentLoaded", () => {
  $("#mg-save-file")?.addEventListener("click", pfSave);
  // the file picker lists project files too, once they can be opened here
  const inp = $("#mg-file");
  inp?.addEventListener("click", () => { if (pfOn() && !inp.accept.includes(PF_EXT)) inp.accept += "," + PF_EXT; });
});
;
// /static/bigpics.js
// SPDX-License-Identifier: AGPL-3.0-only
// The online service only: a picture over the plan's size per picture (10 MB) is compressed here, in the browser, before it
// is sealed and uploaded: a JPEG of the same width and height, at the best quality that fits. Loose pictures only; the pages
// inside an archive or a PDF stay as they are. No button, no question, no charge.
//
// newproject.js mgAddFiles takes such a picture into the form (bigTakes) and starts the work (bigRun): one picture after the
// other, so a phone holds one of them at a time. The small file takes the big one's place in MG.files under the same name:
// the order, the list and the names stay, and the service reads a page by its content, not by its name's ending. One quiet
// line under the files (#mg-big) says it: how many were compressed, or, when it takes longer than a second, how far it is.
// Start waits for them (bigReady). A picture that cannot be made small enough is left out with the note of every file over
// its limit (toast.tooBig), never silently: the note goes after seconds, so the line under the files keeps saying it (bigLost).
//
// The page must look as the service makes it from the same picture (transapp/pageimport.py): what is transparent on white, a
// colour profile brought to sRGB, an EXIF turn applied. Browsers do the same but for a few kinds of files: readable().
"use strict";
(() => {
  const MP = 64;            // the largest picture the service takes, in megapixels (transapp/download.py PAGE_MP)
  // the qualities tried, best first; under the last one a picture is left out
  const STEPS = [1, 0.98, 0.95, 0.92, 0.9, 0.87, 0.84, 0.8, 0.75, 0.7, 0.65, 0.6];
  const LATE = 1000;        // ms: work shorter than this is not announced
  const made = new WeakMap();   // a compressed File -> the size of the one it was made from
  const chosen = new WeakMap();   // ... -> that one (a reference to the file, not its bytes)
  let run = null;           // the work going on: {at, done, lost, end: a promise}
  let waits = false;        // Start was pressed and waits for it
  let out = { of: null, list: [] };   // the files left out of the form's list `of`: {f, say: its note, had}

  // A phone short of memory can end the page in the middle of a picture, without a word. So the picture in work leaves its size
  // and time (never its name) in this tab. Found at the next load, it was the one that ended the page: a note says so, and
  // from then on it is left out in this tab like every file over its limit; the others are taken. A page that is left or put
  // away takes the mark back: then the picture is not the reason
  const MARK = "transapp_big";
  const mem = { now: "", bad: [] };   // the picture in work; those that ended the page
  const sign = (f) => f.size + "/" + f.lastModified;
  function mark(f) {
    const now = f && !document.hidden ? sign(f) : "";
    if (now === mem.now) return;
    mem.now = now;
    try {
      if (now || mem.bad.length) sessionStorage.setItem(MARK, JSON.stringify(mem)); else sessionStorage.removeItem(MARK);
    } catch (e) { /* storage blocked: no word after such an end */ }
  }
  function ended() {
    try { Object.assign(mem, JSON.parse(sessionStorage.getItem(MARK) || "{}")); } catch (e) { return; }
    const f = mem.now;
    if (!f) return;
    mem.bad.push(f); mark(null);
    const tell = () => {   // (when the person is back in the app)
      if (typeof APP === "undefined" || !APP.started || !CLOUD.acct) { setTimeout(tell, 500); return; }
      toast(() => t("toast.tooBig", { name: fdTn("n.pages", 1), size: mgMB(+f.split("/")[0]), max: cloudMaxMB("1.png") }), true, 7000);
    };
    tell();
  }

  const limit = (f) => (inCloud() && KIND(f.name) === "page" ? cloudMaxMB(f.name) * 1048576 : 0);
  const over = (f) => limit(f) > 0 && f.size > limit(f);
  const left = () => MG.files.filter(over);
  const pause = (ms = 0) => new Promise((ok) => setTimeout(ok, ms));
  const canvas = (w, h) => { const c = document.createElement("canvas"); c.width = w; c.height = h; return c; };
  // (willReadFrequently: the picture stays in main memory; a graphics card's canvas ends at 4,096 to 16,384 px a side)
  const pen = (c) => c.getContext("2d", { alpha: false, willReadFrequently: true });

  // ---------------------------------------------------------------- one picture
  // how many pictures a GIF holds, 2 = more than one (its blocks are walked, nothing is decoded)
  function gifFrames(b) {
    let p = 13 + (b[10] & 128 ? 3 << ((b[10] & 7) + 1) : 0), n = 0;
    const skip = () => { while (p < b.length && b[p]) p += b[p] + 1; p++; };
    while (p < b.length && b[p] !== 0x3b) {
      if (b[p] === 0x21) { p += 2; skip(); }
      else if (b[p] === 0x2c) { if (++n > 1) return n; p += 10 + (b[p + 9] & 128 ? 3 << ((b[p + 9] & 7) + 1) : 0) + 1; skip(); }
      else break;
    }
    return b[p] === 0x3b ? n : 0;   // (0 = its end is missing)
  }

  // the turn in an EXIF block that starts at p (1 = none)
  function exifTurn(v, p) {
    if (v.getUint32(p) === 0x45786966) p += 6;   // ("Exif", two zeros)
    const le = v.getUint8(p) === 0x49, i = p + v.getUint32(p + 4, le);
    for (let k = v.getUint16(i, le) - 1; k >= 0; k--) if (v.getUint16(i + 2 + k * 12, le) === 0x112) return v.getUint16(i + 10 + k * 12, le);
    return 1;
  }

  // f -> the file to decode, or null: the browser would show another page than the service makes of it, or it is too large; it
  // is left out as before. Only the file's own marks are read:
  // - a GIF of several pictures (each is a page);
  // - a JPEG in printing colours with their profile (browsers go by their own formula);
  // - a turn some browsers leave out: a PNG's or a WebP's EXIF, any XMP (a JPEG's EXIF turn is done by all);
  // - a PNG's own gamma and primaries, which the service does not go by: taken out;
  // - a file whose end is missing (a download that stopped): some browsers show the rest empty, without an error
  async function readable(f) {
    const b = new Uint8Array(await f.arrayBuffer()), v = new DataView(b.buffer);
    const at = (p, n) => { let s = ""; for (const c of b.subarray(p, p + Math.min(n, 65536))) s += String.fromCharCode(c); return s; };
    const xmpTurn = (p, n) => /tiff:Orientation(="|>)[2-8]/.test(at(p, n));
    const ends = (p) => { let i = b.length - 2; while (i > p && !(b[i] === 0xff && b[i + 1] === 0xd9)) i--; return i > p; };   // (a JPEG's last mark)
    if (at(0, 2) === "BM") {   // its pixels, not packed, must all be there: some browsers open any other as an empty page
      const w = v.getInt32(18, true), h = Math.abs(v.getInt32(22, true)), row = Math.ceil(w * v.getUint16(28, true) / 32) * 4;
      return v.getUint32(14, true) >= 40 && [0, 3].includes(v.getUint32(30, true)) && w * h <= MP * 1e6 && v.getUint32(10, true) + row * h <= b.length ? f : null;
    }
    if (at(0, 4) === "GIF8") return gifFrames(b) === 1 ? f : null;
    if (at(0, 2) === "\xff\xd8") {
      let exif = false, icc = false, xmp = false;
      for (let p = 2; p + 10 < b.length && b[p] === 0xff;) {
        const m = b[p + 1], n = v.getUint16(p + 2);
        if (m === 0xff) { p++; continue; }
        if (m >= 0xc0 && m <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(m))   // the frame: height, width, colours
          return v.getUint16(p + 5) * v.getUint16(p + 7) > MP * 1e6 || (b[p + 9] === 4 && icc) || (xmp && !exif) || !ends(p) ? null : f;
        if (m === 0xe1) { if (at(p + 4, 4) === "Exif") exif = true; else xmp ||= xmpTurn(p + 4, n); }
        if (m === 0xe2) icc ||= at(p + 4, 11) === "ICC_PROFILE";
        p += 2 + n;
      }
    } else if (at(1, 3) === "PNG") {
      const keep = []; let from = 0, end = 0, last = "";
      for (let p = 8; p + 12 <= b.length;) {
        const n = v.getUint32(p), kind = last = at(p + 4, 4);
        end = p + 12 + n;
        if (kind === "IHDR" && v.getUint32(p + 8) * v.getUint32(p + 12) > MP * 1e6) return null;
        if (kind === "eXIf" && exifTurn(v, p + 8) > 1) return null;
        if (/^(tEX|zTX|iTX)t$/.test(kind) && (/^(Raw profile type )?exif\0/.test(at(p + 8, 24)) || xmpTurn(p + 8, n))) return null;
        if (/^(gAMA|cHRM|cICP)$/.test(kind)) { keep.push(b.subarray(from, p)); from = end; }
        p = end;
        if (kind === "IEND") break;
      }
      if (last !== "IEND" || end > b.length) return null;
      if (from) return new Blob([...keep, b.subarray(from)], { type: "image/png" });
    } else if (at(0, 4) === "RIFF" && at(8, 4) === "WEBP") {
      if (v.getUint32(4, true) + 8 > b.length) return null;
      for (let p = 12; p + 8 <= b.length;) {
        const n = v.getUint32(p + 4, true), kind = at(p, 4);
        if ((kind === "EXIF" && exifTurn(v, p + 8) > 1) || (kind === "XMP " && xmpTurn(p + 8, n))) return null;
        p += 8 + n + (n & 1);
      }
    }
    return f;
  }

  // Is the JPEG the picture it was made from? A browser that guards against fingerprinting hands out a changed canvas, and one
  // short of memory an empty one, without an error: such a page would be read, and paid, as noise or as a blank sheet. Both
  // are drawn small and compared in 32 x 32 fields of 8 x 8 points; a stripe of a known colour tells a canvas that cannot be read
  function look(pic) {
    const N = 256, F = 32, c = canvas(N, N + 8), g = pen(c);
    g.fillStyle = "#fff"; g.fillRect(0, 0, N, N); g.drawImage(pic, 0, 0, N, N);
    g.fillStyle = "rgb(20,120,220)"; g.fillRect(0, N, N, 8);
    const d = g.getImageData(0, 0, N, N + 8).data, f = new Float32Array(F * F * 3);
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) for (let k = 0; k < 3; k++) f[((y >> 3) * F + (x >> 3)) * 3 + k] += d[(y * N + x) * 4 + k] / 64;
    let lo = 255, hi = 0, off = 0;
    for (let i = 1; i < N * N * 4; i += 4) { if (d[i] < lo) lo = d[i]; if (d[i] > hi) hi = d[i]; }
    for (let i = N * N * 4; i < d.length; i += 4) off += Math.abs(d[i] - 20) + Math.abs(d[i + 1] - 120) + Math.abs(d[i + 2] - 220);
    c.width = 0;
    return { f, spread: hi - lo, ok: off / (N * 8) < 6 };
  }
  // Nothing in it, not even the grain of a blank page's scan: so WebKit opens a damaged file, without an error. (A blank page
  // as a BMP is as large as any other: it is taken)
  const bare = (c) => [0, 0.25, 0.5, 0.75, 1].every((k) => {
    const n = Math.min(64, c.width, c.height), d = pen(c).getImageData(Math.floor(k * (c.width - n)), Math.floor(k * (c.height - n)), n, n).data;
    return d.every((v, i) => v === d[i % 4]);
  });
  const same = (a, b) => a.ok && b.ok && !(a.spread > 40 && b.spread < 10) && a.f.every((v, i) => Math.abs(v - b.f[i]) < 24);

  // the picture as the browser shows it: {pic, w, h, free}
  async function open(f) {
    const pic = await createImageBitmap(f);
    return { pic, w: pic.width, h: pic.height, free: () => pic.close() };
  }

  const jpeg = (c, q) => new Promise((ok) => { c.toBlob(ok, "image/jpeg", q); });

  // f -> a File of at most `most` bytes (same name, same width and height), or null: it cannot be done. stop(): it is not
  // wanted any more
  async function smaller(f, most, stop) {
    const file = await readable(f);
    if (!file || stop()) return null;
    const src = await open(file), { w, h } = src;
    let c = null, seen = null;
    try {
      if (!w || !h || w * h > MP * 1e6 || stop()) return null;
      c = canvas(w, h);
      const g = pen(c);
      if (!g) return null;
      g.fillStyle = "#fff"; g.fillRect(0, 0, w, h); g.drawImage(src.pic, 0, 0, w, h);
      seen = look(src.pic);
    } finally { src.free(); if (!seen && c) c.width = 0; }   // (its memory back before the JPEG is made)
    try {
      if (!seen.spread && bare(c) && (await file.slice(0, 2).text()) !== "BM") return null;
      // the best step that fits: every step is smaller than the one before, so half of what is left goes with each try
      let lo = 0, hi = STEPS.length - 1, best = null;
      while (lo <= hi) {
        const at = best ? (lo + hi) >> 1 : lo === 0 && hi === STEPS.length - 1 ? 1 : (lo + hi) >> 1;
        const b = await jpeg(c, STEPS[at]);
        if (!b || b.type !== "image/jpeg" || stop()) return null;
        if (b.size <= most) { best = b; hi = at - 1; } else lo = at + 1;
        await pause();
      }
      if (!best) return null;
      c.width = 0; c = null;   // (its memory back before the JPEG is opened)
      const back = await open(best);
      try { if (back.w !== w || back.h !== h || !same(seen, look(back.pic))) return null; } finally { back.free(); }
      return new File([best], f.name, { type: "image/jpeg", lastModified: f.lastModified });
    } finally { if (c) c.width = 0; }
  }

  // ---------------------------------------------------------------- the pictures of the form
  function say() {
    const el = $("#mg-big");
    if (!el) return;
    // the files left out are named until the list is emptied (Clear, a start, a sign-out: another list) or a file of that name
    // comes in
    if (out.of !== MG.files) out = { of: MG.files, list: [] };
    const named = (x) => MG.files.filter((f) => f.name === x.f.name).length;
    out.list = out.list.filter((x) => named(x) <= (x.had ??= named(x)));
    const n = MG.files.filter((f) => made.has(f)).length, lines = out.list.map((x) => x.say);
    const busy = run && left().length && (waits || performance.now() - run.at >= LATE);
    if (busy) {
      const v = { i: run.done + 1, n: run.done + left().length };
      lines.unshift(tLater(t, "big.busy", v));
      if (waits) $("#mg-go").textContent = t("big.busy", v);
    } else if (n) lines.unshift(tLater(tn, "big.done", n, { mb: cloudMaxMB("1.png") }));
    $("#mg-clear-files").hidden = !MG.files.length && !out.list.length;
    if (lines.length) {
      el.setAttribute("aria-live", busy ? "off" : "polite");   // (a screen reader hears the result, not every step)
      tSay(el, () => lines.map((s) => s()).join("\n")); el.hidden = false;
    } else if (!left().length) { el.hidden = true; tSay(el, ""); }
  }
  // files left out for their size, each with its note (newproject.js mgTooBig); the form is drawn after it
  window.bigLost = (list) => {
    if (out.of !== MG.files) out = { of: MG.files, list: [] };
    const fresh = list.filter((x) => !out.list.some((o) => o.f.name === x.f.name && sign(o.f) === sign(x.f)));
    out.list.push(...fresh);
  };

  async function work() {
    for (let f; (f = left()[0]);) {
      const gone = () => !MG.files.includes(f);   // (Clear, or the account left the page)
      let s = null;
      run.f = f; mark(f);
      try { s = await smaller(f, limit(f), gone); } catch (e) { /* the browser cannot read it, or has not the memory */ }
      run.f = null; mark(null);
      const i = MG.files.indexOf(f);
      if (i < 0) { Object.assign(run, { at: performance.now(), done: 0, lost: [] }); continue; }   // (what comes now is counted anew)
      if (s) { made.set(s, f.size); chosen.set(s, f); MG.files[i] = s; } else { MG.files.splice(i, 1); run.lost.push(f); }
      run.done++;
      mgRenderFiles();
      await pause();
    }
  }

  // the pictures over the limit are compressed, if any wait and nobody is at it
  window.bigRun = () => {
    if (run || !left().length) return;
    run = { at: performance.now(), done: 0, lost: [] };
    const late = setTimeout(say, LATE);
    const end = () => {
      clearTimeout(late);
      const { lost } = run;
      run = null;
      if (lost.length) mgTooBig(lost);
      mgRenderFiles();
      return lost.length;
    };
    run.end = work().then(end, end);
  };
  window.bigTakes = (f) => over(f) && !mem.bad.includes(sign(f));
  // Start: true = go on (nothing is over its limit any more); false = not now: a picture was left out (its note says so), the
  // files are gone, or an earlier press waits already
  window.bigReady = async () => {
    if (waits) return false;
    window.bigRun();
    if (!run) return true;
    const go = $("#mg-go"), files = MG.files;
    waits = MG.shrinking = true; go.disabled = true; say();
    let lost = 0;
    try { lost = await run.end; } finally { waits = MG.shrinking = false; go.disabled = false; mgFormTexts(); }
    return !lost && MG.files === files && files.length > 0;
  };
  window.bigSay = say;
  // is a JPEG the picture it was made from? (also "Pages as JPG", cloud.js pageJpg)
  window.picLook = look; window.picSame = same;
  // the size of the file the person chose ("the same files again", cloud.js cloudUpload)
  window.bigWas = (f) => made.get(f);
  // the file the person chose, of a picture compressed here; any other file is its own (web/firstpages.js)
  window.bigFrom = (f) => chosen.get(f) || f;
  document.addEventListener("visibilitychange", () => mark(run?.f));
  window.addEventListener("pagehide", () => mark(null));
  ended();
})();
;
// /static/firstpages.js
// SPDX-License-Identifier: AGPL-3.0-only
// The online service only: files of more pages than the plan takes in one project. They are not refused: one small window asks,
// as soon as they are in the form, "Take the first {max} pages" or "Choose other files". With the first answer the form holds
// those pages and says so in one line under the files; the price beside it is theirs, and nothing of the rest is paid.
//
// Pictures past the number leave the form (they are not sent). A file that goes on past it is sent whole with the project's
// options `first` (the number) and `first_out` (the pages that were not sent): the service takes the first pages of it and
// leaves the rest out (transapp/download.py First). The number is always the plan's own (limits.pages_per_job).
//
// The browser counts pictures, a .zip / .cbz (cloud.js zipPictures) and a .pdf (pdfPages below). What it cannot count (.rar,
// .7z, .epub, a master file, a very tall picture the service cuts into pages) is not asked about: a line beside the price says
// before the start that the first pages are taken if there are more (firstLine), and the project says afterwards what was
// left out (job.json `first` {n, of}; projects.js mgRenderHead).
"use strict";
(() => {
  const COUNT = new WeakMap();   // a File -> its pages; 0 = not to be counted here
  const TALL = new WeakMap();    // a picture's File -> its height by its width; 0 = the browser cannot open it
  const LARGE = new WeakSet();   // the pictures above the size line (cloud.js SIZE_LINE_MP)
  // transapp/strips.py: slices of one strip are three pictures or more, flat or tall ones; a piece of a strip is at least 0.9
  // times its width high
  const SLICES = 3, FLAT = 0.55, SLIM = 1.8, PIECE = 0.9;
  let run = null;                // the counting going on: a promise
  let fresh = [];                // files that came in since the last look
  let asked = 0;                 // the questions so far
  let took = null;               // the answer "take the first": {list: the form's list, max, total, out, all: the files before it}

  const most = () => (inCloud() ? +(cloudLimits().pages_per_job) || 0 : 0);
  const loose = (f) => KIND(f.name) === "page";
  const known = (f) => (loose(f) ? 1 : COUNT.get(f));
  const pagesOf = (files) => files.reduce((n, f) => n + (known(f) || 1), 0);
  const mine = () => (took && took.list === MG.files && MG.files.length ? took : null);   // (Clear, a start, a sign-out: another list)
  // the order the pages run in (cloud.js cloudUpload)
  const inOrder = (files) => [...files].sort((a, b) => a.name.localeCompare(b.name, "en", { numeric: true }));

  // ---------------------------------------------------------------- the pages of a PDF
  // the count its page tree names (Root -> Pages -> Count), found through its cross-reference table or streams; only those
  // parts of the file are read. 0 = not found: a damaged or locked file, or one put together in a way not known here
  const latin = (b) => { let s = ""; for (let i = 0; i < b.length; i += 8192) s += String.fromCharCode(...b.subarray(i, i + 8192)); return s; };
  async function unpack(bytes) {   // (what comes after the stream's own end is no part of it: what was read until then counts)
    const s = new DecompressionStream("deflate"), w = s.writable.getWriter(), r = s.readable.getReader(), parts = [];
    w.write(bytes).catch(() => {}); w.close().catch(() => {});
    let n = 0;
    try { for (let x; !(x = await r.read()).done && n < 3e7;) { parts.push(x.value); n += x.value.length; } } catch (e) { if (!n) throw e; }
    const out = new Uint8Array(n); let at = 0;
    for (const p of parts) { out.set(p, at); at += p.length; }
    return out;
  }
  function unpredict(b, cols) {   // a PNG predictor's rows (one byte a point, as cross-reference streams are)
    const rows = Math.floor(b.length / (cols + 1)), out = new Uint8Array(rows * cols);
    for (let y = 0; y < rows; y++) {
      const kind = b[y * (cols + 1)];
      for (let x = 0; x < cols; x++) {
        const at = y * cols + x, l = x ? out[at - 1] : 0, u = y ? out[at - cols] : 0, c = x && y ? out[at - cols - 1] : 0, p = l + u - c;
        const pa = Math.abs(p - l), pb = Math.abs(p - u), pc = Math.abs(p - c);
        const add = kind === 1 ? l : kind === 2 ? u : kind === 3 ? (l + u) >> 1 : kind === 4 ? (pa <= pb && pa <= pc ? l : pb <= pc ? u : c) : 0;
        out[at] = b[y * (cols + 1) + 1 + x] + add;
      }
    }
    return out;
  }
  const num = (s, key) => { const m = s.match(new RegExp("/" + key + "\\s+(\\d+)(?!\\s+\\d+\\s+R)(?!\\d)")); return m ? +m[1] : null; };
  const ref = (s, key) => { const m = s.match(new RegExp("/" + key + "\\s+(\\d+)\\s+\\d+\\s+R")); return m ? +m[1] : null; };
  async function pdfPages(f) {
    const read = async (at, n) => new Uint8Array(await f.slice(at, at + n).arrayBuffer());
    const base = Math.max(0, latin(await read(0, 1024)).indexOf("%PDF-"));   // (a few bytes before the head: every place counts from it)
    const where = new Map();   // object -> {at} or {box: the object stream that holds it, i}
    // the object written at `at`: its text up to its end or its stream, and where the stream begins
    async function written(at) {
      for (let n = 4096; n <= 4194304; n *= 8) {
        const b = await read(base + at, n), s = latin(b), m = s.match(/^\s*\d+\s+\d+\s+obj\b/);
        if (!m) return null;
        const end = s.search(/\bendobj\b|>>\s*stream\r?\n/);
        if (end >= 0) {
          const st = s.slice(end).match(/^>>\s*stream\r?\n/);
          return { text: s.slice(m[0].length, end + 2), data: st ? base + at + end + st[0].length : 0 };
        }
        if (b.length < n) return null;
      }
      return null;
    }
    async function stream(o, depth) {
      if (!o || !o.data || (/\/Filter/.test(o.text) && !/\/Filter\s*\[?\s*\/FlateDecode\s*\]?/.test(o.text))) return null;
      const far = ref(o.text, "Length"), n = far === null ? num(o.text, "Length") : +((await object(far, depth + 1) || "").match(/\d+/) || [0])[0];
      if (!n || n > 3e7) return null;
      const raw = await read(o.data, n);
      if (!/\/Filter/.test(o.text)) return raw;
      const b = await unpack(raw);
      return (num(o.text, "Predictor") || 1) >= 10 ? unpredict(b, num(o.text, "Columns") || 1) : b;
    }
    async function object(id, depth = 0) {
      const w = where.get(id);
      if (!w || depth > 4) return null;
      if (w.at !== undefined) return (await written(w.at))?.text ?? null;
      const box = where.get(w.box), o = box && box.at !== undefined ? await written(box.at) : null, b = await stream(o, depth);
      if (!b) return null;
      const s = latin(b), first = num(o.text, "First"), head = s.slice(0, first).trim().split(/\s+/).map(Number);
      for (let i = 0; i + 1 < head.length; i += 2) if (head[i] === id) return s.slice(first + head[i + 1], head[i + 3] === undefined ? s.length : first + head[i + 3]);
      return null;
    }
    const tail = latin(await read(Math.max(0, f.size - 2048), 2048)), last = [...tail.matchAll(/startxref\s+(\d+)/g)].pop();
    const todo = [last ? +last[1] : -1], seen = new Set();
    let root = null;
    while (todo.length && seen.size < 200) {   // the newest part first: what it says of an object holds
      const at = todo.shift();
      if (at < 0 || seen.has(at)) continue;
      seen.add(at);
      let text = "", more = [];
      if (/^\s*xref\b/.test(latin(await read(base + at, 32)))) {
        let p = base + at + latin(await read(base + at, 32)).match(/^\s*xref\s*/)[0].length;
        for (let m; (m = latin(await read(p, 64)).match(/^\s*(\d+)\s+(\d+)\s*?\r?\n?(?=\d{10} |\s*\d+\s+\d+\s|\s*trailer)/));) {
          const from = +m[1], n = +m[2];
          p += m[0].length;
          if (n > 1e6) return 0;
          const rows = latin(await read(p, n * 20));
          for (let i = 0; i < n; i++) {
            const e = rows.slice(i * 20, i * 20 + 18).match(/^(\d{10}) \d{5} ([nf])/);
            if (!e) return 0;
            if (!where.has(from + i)) where.set(from + i, e[2] === "n" ? { at: +e[1] } : {});
          }
          p += n * 20;
        }
        const t0 = latin(await read(p, 8192)).match(/^\s*trailer([\s\S]*?)startxref/);
        if (!t0) return 0;
        text = t0[1];
        more = [num(text, "XRefStm"), num(text, "Prev")];
      } else {
        const o = await written(at), b = o && /\/XRef\b/.test(o.text) ? await stream(o, 5) : null;
        if (!b) return 0;
        text = o.text;
        const w = (text.match(/\/W\s*\[([^\]]*)\]/) || [])[1]?.trim().split(/\s+/).map(Number), size = num(text, "Size");
        const parts = (text.match(/\/Index\s*\[([^\]]*)\]/) || [])[1]?.trim().split(/\s+/).map(Number) || [0, size];
        if (!w || w.length !== 3) return 0;
        const wide = w[0] + w[1] + w[2], val = (i, k) => { let v = 0; for (let j = i; j < i + k; j++) v = v * 256 + b[j]; return v; };
        for (let k = 0, i = 0; k + 1 < parts.length; k += 2) for (let id = parts[k]; id < parts[k] + parts[k + 1] && i + wide <= b.length; id++, i += wide) {
          const kind = w[0] ? val(i, w[0]) : 1, a = val(i + w[0], w[1]);
          if (!where.has(id)) where.set(id, kind === 1 ? { at: a } : kind === 2 ? { box: a } : {});
        }
        more = [num(text, "Prev")];
      }
      if (/\/Encrypt\b/.test(text)) return 0;   // (locked: the service says so)
      root ??= ref(text, "Root");
      todo.unshift(...more.filter((x) => x !== null));
    }
    const top = root === null ? null : await object(root), pages = top === null ? null : ref(top, "Pages"), tree = pages === null ? null : await object(pages);
    if (!tree) return 0;
    const far = ref(tree, "Count");
    return far === null ? num(tree, "Count") || 0 : +((await object(far) || "").match(/\d+/) || [0])[0];
  }

  // ---------------------------------------------------------------- the files of the form
  async function counted(files = MG.files) {
    for (const f of [...files]) {
      if (loose(f) || COUNT.has(f)) continue;
      let n = 0;
      try { n = /\.(zip|cbz)$/i.test(f.name) ? await zipPictures(f) : /\.pdf$/i.test(f.name) ? await pdfPages(f) : 0; } catch (e) { /* not counted here */ }
      COUNT.set(f, Number.isSafeInteger(n) && n > 0 && n < 100000 ? n : 0);
    }
  }
  // the shapes of loose pictures (nothing is drawn: the browser reads a picture's head for its size)
  const shape = (f) => new Promise((ok) => {
    const url = URL.createObjectURL(f), im = new Image(), end = (r) => { URL.revokeObjectURL(url); im.onload = im.onerror = null; im.removeAttribute("src"); ok(r); };
    im.onload = () => {
      if (im.naturalWidth * im.naturalHeight > SIZE_LINE_MP * 1e6) LARGE.add(f);
      end(im.naturalWidth ? im.naturalHeight / im.naturalWidth : 0);
    };
    im.onerror = () => end(0);
    im.src = url;
  });
  let shaping = null;
  const shapes = () => (shaping ??= (async () => {
    for (let f; (f = MG.files.find((x) => loose(x) && !TALL.has(x)));) TALL.set(f, await shape(f));
  })().finally(() => { shaping = null; sizeSay(); window.boxFormTexts?.(); }));
  // the line on the size: only while a picture above it is in the form
  function sizeSay() {
    const el = $("#mg-size-note");
    if (!el || !inCloud()) return;
    el.hidden = !MG.files.some((f) => LARGE.has(f) || LARGE.has(window.bigFrom?.(f)));
    if (MG.files.some((f) => loose(f) && !TALL.has(f))) shapes();
  }
  const unshaped = (files, o) => ratio(o) > 0 && files.every(loose) && files.some((f) => !TALL.has(f));

  // from this height by width on a page is a strip, which the service cuts into pages: the source language's own number;
  // 0 = never (as box_cloud.js boxKnownPages)
  function ratio(o) {
    if (o.strip === false) return 0;
    const r = Number(APP.info?.langs?.[o.src]?.source?.strip_ratio);
    return o.strip === true || !Number.isFinite(r) ? r || 1 : r;
  }
  // can these files be a strip, which is cut into pages of its own? (an archive's pictures are not looked at: they can)
  function strips(files, o) {
    const r = ratio(o);
    if (!r) return false;
    if (o.strip === true || files.some((f) => !loose(f) || TALL.get(f) === 0)) return true;
    const tall = files.map((f) => TALL.get(f) || 0).sort((a, b) => a - b), mid = tall[tall.length >> 1];
    return mid > r || (tall.length >= SLICES && (mid <= FLAT || mid >= SLIM));
  }
  // may more pages than `max` come out of these files, and nobody could count them here?
  function unsure(files, o, max) {
    if (files.some((f) => !known(f))) return true;
    if (!strips(files, o)) return false;
    return files.some((f) => !loose(f)) || Math.ceil(files.reduce((s, f) => s + (TALL.get(f) || 0), 0) / PIECE) > max;
  }

  // the question: one window, two buttons. -> true: take the first ones; false: the other button, Esc, a press beside it
  function ask(total, max) {
    let box = document.getElementById("first-ask");
    if (!box) {
      box = document.createElement("div"); box.id = "first-ask"; box.className = "overlay"; box.hidden = true;
      document.body.appendChild(box);
    }
    const make = (tag, cls, id, say) => { const el = document.createElement(tag); el.className = cls; el.id = id; tSay(el, say); return el; };
    const v = { n: boxF(total), max: boxF(max) };
    const say = make("p", "box-ask-p", "first-ask-p", tLater(tn, "first.ask", total, v)), rest = make("p", "box-quote-note", "first-ask-rest", tLater(t, "first.rest"));
    const no = make("button", "ghost", "first-ask-no", tLater(t, "first.other")), go = make("button", "primary", "first-ask-go", tLater(tn, "first.take", max, v));
    no.type = go.type = "button";
    const foot = document.createElement("div"), win = document.createElement("div");
    foot.className = "box-quote-go"; foot.append(no, go);
    win.className = "overlay-box box-quote-in box-ask-in"; win.append(say, rest, foot);
    win.setAttribute("role", "alertdialog"); win.setAttribute("aria-modal", "true"); win.setAttribute("aria-labelledby", say.id); win.setAttribute("aria-describedby", rest.id);
    box.replaceChildren(win);
    return new Promise((done) => {
      const since = performance.now();
      let yes = false;
      box.onclick = (e) => {
        if (e.detail > 0 && performance.now() - since < 400) return;   // (a double click that opened it answers nothing)
        const other = e.target === no;
        yes = e.target === go;
        if (yes || other || e.target === box) ovClose("first-ask");
        if (other) $("#mg-file").click();   // (the file chooser, at the press itself: later a browser opens none)
      };
      OV.onClose["first-ask"] = () => { box.onclick = null; box.replaceChildren(); done(yes); };
      ovOpen("first-ask", true);
    });
  }

  // the files are counted, and asked about when they are too many. "Take the first": the form keeps the files that hold them,
  // in the order they run in. The other answer takes out what came in last; what stood there before stays as it was
  async function look() {
    const list = MG.files, epoch = CLOUD.epoch;
    await counted();
    if (MG.files !== list || !list.length) return;
    const max = most();
    // (what came in last, by the files the person chose: web/bigpics.js puts a compressed picture in a file's place, also while
    // the question is open)
    const chosen = (f) => window.bigFrom?.(f) ?? f, came = new Set(fresh);
    let was = mine(), last = list.filter((f) => came.has(chosen(f)));
    if (max) fresh = [];
    if (max && was && was.max !== max) {   // another plan meanwhile: its own number, of all the files
      list.splice(0, list.length, ...was.all, ...last.filter((f) => !was.all.includes(f)));
      was = took = null; last = [];
      window.bigRun?.();   // (among them pictures over the size again: web/bigpics.js)
    }
    mgRenderFiles();
    const all = was ? [...was.all, ...last] : [...list], total = pagesOf(list) + (was?.out || 0);
    if (!max || total <= max || (was && !last.length)) return;
    asked++;
    const yes = await ask(total, max);
    if (MG.files !== list || CLOUD.epoch !== epoch) return;
    if (yes) {
      let n = 0;
      const stay = new Set();
      for (const f of inOrder(list)) if (n < max) { stay.add(f); n += known(f) || 1; }
      const out = pagesOf(list.filter((f) => !stay.has(f))) + (was?.out || 0);
      list.splice(0, list.length, ...list.filter((f) => stay.has(f)));
      took = { list, max, total, out, all };
    } else {
      const left = list.filter((f) => !came.has(chosen(f)));
      list.splice(0, list.length, ...(last.length && (was || pagesOf(left) <= max) ? left : []));
    }
    mgRenderFiles();
  }
  const next = () => {
    const p = (run || Promise.resolve()).then(look).catch(() => {});
    run = p; p.then(() => { if (run === p) run = null; });
    return p;
  };
  // files came in (newproject.js mgAddFiles), or a project was sent. While one is sent, what comes in is the next one's: looked
  // at when the sending has ended
  window.firstRun = (files = []) => {
    if (!inCloud()) return;
    fresh.push(...files);
    if (MG.files.length && !MG.starting && (fresh.length || files.length)) next();
  };
  // the plan is known now, or it is another one (newproject.js mgPagesLine)
  window.firstPlan = () => { if (most() && MG.files.length && !MG.starting && (mine() ? mine().max !== most() : pagesOf(MG.files) > most())) next(); };
  // Start: true = go on. A question that comes up now is asked, and the form then shows what is taken before anything starts
  window.firstReady = async () => {
    if (!most() || !MG.files.length) return true;
    const was = asked;
    await next();
    if (unshaped(MG.files, mgFormOptions())) await shapes();
    return asked === was && MG.files.length > 0;
  };

  // the pages of these files as the project is told them (box_cloud.js; cloud.js cloudUpload: firstCount, which counts what is
  // not counted yet), never more than the first ones taken; 0 = a file is not counted yet
  window.firstPages = (files, first = mine()?.max) => (files.some((f) => known(f) === undefined) ? 0 : Math.min(pagesOf(files), first || Infinity));
  window.firstCount = async (files, first) => { await counted(files); return window.firstPages(files, first); };
  // the number to be said beside the price, when the first pages are taken if there are more: only where the start holds the
  // plan's whole number (with fewer credits a longer file is refused as ever, never cut shorter than was said). Else 0
  function ifMore(files, o) {
    const max = files.length && !mine() ? most() : 0;
    if (!max) return 0;
    if (unshaped(files, o)) { shapes(); return 0; }
    return boxFeat() && unsure(files, o, max) && boxStartNext(files, o).up_to === max ? max : 0;   // (box_cloud.js)
  }
  window.firstLine = (files, o) => { const max = ifMore(files, o); return max ? tn("first.ifMore", max, { n: boxF(max) }) : ""; };
  // the pages counted here, for the price beside the files (box_cloud.js boxFormTexts): {n, sure: no strip among them, which
  // gives pages of its own}, or null
  window.firstCounted = (files, o) => {
    if (!files.length || !files.every(known)) return null;
    if (unshaped(files, o)) { shapes(); return null; }
    const strip = strips(files, o);
    return strip && files.every(loose) ? null : { n: window.firstPages(files), sure: !strip };
  };
  // the start's options for it
  window.firstOptions = (files, o) => {
    const x = mine(), max = x ? x.max : ifMore(files, o);
    return max ? { first: max, ...(x?.out ? { first_out: x.out } : {}) } : {};
  };
  // the line under the files: what is taken, or how many pages an archive holds
  window.firstSay = () => {
    sizeSay();
    const el = $("#mg-first"), files = MG.files, x = mine();
    if (!el) return;
    const n = Math.min(pagesOf(files), x ? x.max : Infinity);
    const say = x ? tLater(tn, "first.said", x.total, { n: boxF(n), total: boxF(x.total) })
      : most() && files.some((f) => !loose(f)) && files.every(known) ? () => fdTn("n.pages", n, { n: boxF(n) }) : "";
    el.hidden = !say; tSay(el, say);
  };
  // the project's own line, for good, on a phone too (projects.js mgRenderHead; not .mg-times, which a phone leaves out)
  window.firstHead = (j) => {
    const f = j.first, ok = f && [f.n, f.of].every(Number.isSafeInteger) && f.n > 0 && f.of > f.n;
    return ok ? `<div class="mg-first">${esc(tn("first.done", f.of, { n: boxF(f.n), total: boxF(f.of) }))}</div>` : "";
  };
  window.firstPdf = pdfPages;   // (tests/ui_first_pages.js)
})();
;
// /static/projfile_cloud.js
// SPDX-License-Identifier: AGPL-3.0-only
// The project file (.willtoon, docs/CONTRACT.md §2.9) in the online service: the file is taken apart and put together in
// this tab, so the service sees sealed bytes only. window.pfcOpen and window.pfcSave for web/projfile.js; on a local server
// nothing here runs (there the server reads and writes the file: transapp/projfile.py).
//
// Opening: every entry read and checked against the file's own list (a damaged or cut-off file is refused before anything
// is sent), then sealed as a new project's uploads: one bundle a page (its entries' bytes in the list's order) and the
// list. The drawings and the marked lines are this browser's own objects (draw_cloud.js, marks_cloud.js): stored before the
// start, so that the job's end (deploy/openfile.py, which checks everything again and trusts nothing from here) is the
// last. Anything refused removes the new project again.
// Saving: every stored object of the project fetched and opened here, the page's text and drawing steps joined into one
// history as the page lists them (history_cloud.js hcView), the saved pages' contents named by their sha256 again. Read
// between two looks at the project's rev: a project that changed meanwhile is read once more.
"use strict";
(() => {
  const PAGE = /^[A-Za-z0-9][A-Za-z0-9-]{0,39}$/, SHA = /^[0-9a-f]{64}$/, STEP = /^s\d{4,9}$/;
  const FIRST = "manifest.json", LIST_MAX = 16 * 1048576, STEPS = 30, SEAL_TYPE = "application/octet-stream";
  // the undo history's saved pages a file brings: so many bytes a page and together (transapp/saved_pages.py CAPS), and never
  // more than an opening here takes (OPENS times the plan's bytes a project: deploy/worker/src/projfile.js OPEN_TIMES)
  const CAPS = { page: 128 * 1048576, all: 1024 * 1048576 }, OPENS = 4;
  // a page's files: the entry's name, the project's folder, what follows the page's name there (transapp/history.py BOX_FILES)
  const FILES = [["layout.json", "layout", ".json"], ["trans.json", "trans", ".json"], ["mask_text.png", "masks", "_text.png"],
    ["mask_bubbles.png", "masks", "_bubbles.png"], ["clean.png", "clean", ".png"], ["clean.json", "clean", ".json"], ["out.png", "out", ".png"],
    ["fit.json", "out", "_fit.json"], ["left.json", "out", "_left.json"], ["facts.json", "out", "_facts.json"]];
  const OPTIONS = ["src", "dst", "rtl", "strip", "font", "direction", "size", "caps", "honorifics", "sfx", "picture", "skip_plain", "finder", "art_text"];
  const KEPT = ["glossary", "names", "who_pages", "strip_cut", "finder_todo", "caption_look", "lang_answer"];   // (job.json's own fields that go on as they are)
  const REFUSED = { bad_project_file: "damaged", newer_file: "newer", open_timeout: "slow" };   // the job's refusals that need their own words
  const HEAD = ["willtoon", "format", "app", "src", "dst", "strip", "pages", "files"];   // (all the file's own list may hold: transapp/projfile.py MANIFEST_SPEC)
  const SAID = ["memory_full", "too_many_pages"];   // (... and those the page has a sentence for, t("err.…"))
  const te = new TextEncoder(), dec = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true });
  const isObj = (v) => !!v && typeof v === "object" && !Array.isArray(v);
  const pad = (n) => String(n).padStart(4, "0");
  const wait = (ms) => new Promise((ok) => setTimeout(ok, ms));
  const urlOf = (id) => `/api/projects/${encodeURIComponent(id)}`;
  /** a file that is not opened: the reason, worded by projfile.js pfWhy */
  const fail = (k) => Object.assign(new Error(k), { pf: k });
  const liveNow = () => { const epoch = CLOUD.epoch; return () => { if (CLOUD.epoch !== epoch) throw staleErr(); }; };
  /** a failure in the page's words: what does not open with this account's key */
  const plainly = (fn) => async (...a) => {
    try { return await fn(...a); } catch (e) { throw e instanceof WTCrypto.CryptError ? new Error(cryptText(e)) : e; }
  };
  /** the projects this tab is opening a file for (projects.js mgUploadCut: their uploads may take longer than others') */
  const OPENING = window.pfcOpening = new Set();

  // ---------------------------------------------------------------- the file taken apart
  const newer = (v) => {
    const a = String(v).split(".").map(Number), b = String(APP.info?.version || "").split(".").map(Number);
    for (let i = 0; i < 3; i++) if ((a[i] || 0) !== (b[i] || 0)) return (a[i] || 0) > (b[i] || 0);
    return false;
  };
  /** -> {man, list (its text), project, projectText, marks, marksText, per: Map(page -> [{name, at, size, sha}])}, every
   * entry's bytes hashed against the list. Only a file as write() makes it: the entries one after another, not packed, in
   * the list's order, nothing between them, the ZIP's own list behind the last one. */
  async function takeApart(f, live, pct) {
    let at = 0, man = null;
    const entry = async (name, size) => {   // the entry that begins at `at` -> its bytes
      const n = 30 + name.length, b = new Uint8Array(await f.slice(at, at + n + size).arrayBuffer());
      live();
      const v = new DataView(b.buffer);
      if (b.length !== n + size || v.getUint32(0, true) !== 0x04034b50 || v.getUint16(6, true) & 0x49 || v.getUint16(8, true)
        || v.getUint32(22, true) !== size || v.getUint16(26, true) !== name.length || v.getUint16(28, true)
        || new TextDecoder().decode(b.subarray(30, n)) !== name) throw fail("damaged");
      at += n + size;
      return b.subarray(n);
    };
    const parse = (b) => { try { return JSON.parse(dec.decode(b)); } catch (e) { throw fail("damaged"); } };
    try {
      const end = new DataView(await f.slice(Math.max(0, f.size - 22)).arrayBuffer()), head = new DataView(await f.slice(0, 30).arrayBuffer());
      if (end.byteLength < 22 || end.getUint32(0, true) !== 0x06054b50 || head.getUint32(22, true) > LIST_MAX) throw fail("damaged");
      const first = await entry(FIRST, head.getUint32(22, true)), list = dec.decode(first);
      man = parse(first);
      if (!isObj(man) || man.willtoon !== "project" || !Number.isInteger(man.format) || man.format < 1) throw fail("damaged");
      if (man.format > 1) throw fail("newer");
      if (Object.keys(man).some((k) => !HEAD.includes(k))) throw fail("damaged");
      const ps = man.pages, rows = man.files;
      if (!Array.isArray(ps) || !ps.length || !ps.every((p) => typeof p === "string" && PAGE.test(p)) || new Set(ps.map((p) => p.toLowerCase())).size !== ps.length
        || !Array.isArray(rows) || !rows.every((r) => Array.isArray(r) && r.length === 3 && typeof r[0] === "string" && r[0].length <= 120 && Number.isSafeInteger(r[1]) && r[1] >= 0 && SHA.test(r[2])))
        throw fail("damaged");
      const per = new Map(ps.map((p) => [p, []])), beside = {}, seen = new Set();
      for (const [name, size, sha] of rows) {
        const m = /^(?:pages|hist)\/([^/]+)\/[^/]+$/.exec(name), start = at + 30 + name.length;
        if (seen.has(name) || (m ? !per.has(m[1]) : name !== "project.json" && name !== "marks.json")) throw fail("damaged");
        seen.add(name);
        const b = await entry(name, size);
        if (await drcSha(b) !== sha) throw fail("damaged");
        live();
        if (m) per.get(m[1]).push({ name, at: start, size, sha }); else beside[name] = b;
        pct(Math.floor((100 * at) / f.size));
      }
      if (!beside["project.json"] || new DataView(await f.slice(at, at + 4).arrayBuffer()).getUint32(0, true) !== 0x02014b50) throw fail("damaged");
      const project = parse(beside["project.json"]), marks = beside["marks.json"] ? parse(beside["marks.json"]) : null;
      if (!isObj(project) || !isObj(project.options)) throw fail("damaged");
      return { man, list, project, projectText: dec.decode(beside["project.json"]), marks,
        marksText: beside["marks.json"] ? dec.decode(beside["marks.json"]) : "", per };
    } catch (e) {
      if (e.stale || e.pf === "newer") throw e;
      if (e instanceof DOMException) throw ["NotReadableError", "NotFoundError"].includes(e.name) ? e : fail("unread");   // (the browser could not read it)
      throw fail(isObj(man) && newer(man.app) ? "newer" : "damaged");   // (a newer version may write what this one does not know)
    }
  }
  /** The new project's options, out of the file's (the service checks them again); what this side does not have is left to
   * its usual choice (transapp/projfile.py project_fields) -> [options, notes]. */
  function optionsOf(project) {
    const o = {}, notes = [], tg = APP.info?.langs?.[project.options.dst]?.target;
    for (const k of OPTIONS) if (project.options[k] !== undefined && project.options[k] !== null) o[k] = project.options[k];
    if (!tg || !APP.info?.langs?.[o.src]?.source || o.src === o.dst) throw fail("damaged");
    if (o.font && !tg.fonts?.[o.font]) { delete o.font; notes.push("font"); }
    if (!(tg.directions || ["horizontal"]).includes(o.direction)) delete o.direction;
    if (!(o.size >= 0.6 && o.size <= 1.6)) delete o.size;
    if (!["drop", "keep"].includes(o.honorifics) || tg.honorifics === false) o.honorifics = "drop";
    return [o, notes];
  }

  // ---------------------------------------------------------------- a page's drawing and its steps, as this service keeps them
  const NONE = { mul: null, top: null, frames: null, fl: [] };
  const same = (a, b, k) => (k === "fl" ? JSON.stringify(a.fl) === JSON.stringify(b.fl) : a[k] === b[k]);
  /** One step less in a drawing history: the oldest applied one becomes part of what it starts from; when only undone ones
   * are left, the last of them goes. */
  const foldOne = (h) => { if (h.steps[0].undone) h.steps.pop(); else Object.assign(h.base, h.steps.shift().s); };
  /** The file's drawing of one page (draw.json, the history's steps that hold a drawing: each the whole drawing after it)
   * -> {meta: the drawing's JSON (draw_cloud.js), its steps with only what each one changed, need(): Map(object's part name ->
   * sha256)}, or null (the page has none). read(name) -> the entry's JSON or null; sum(name) -> its sha256 or null. */
  async function drawingIn(p, read, sum) {
    const state = (prefix, m) => ({ ...Object.fromEntries(DRC_PARTS.map((k) => [k, m.parts.includes(k) ? sum(`${prefix}.${k}.png`) : null])), fl: m.frames });
    const ok = (m) => (isObj(m) && Array.isArray(m.parts) && Array.isArray(m.frames) ? m : null);
    const cur = ok(await read(`pages/${p}/draw.json`)), idx = await read(`hist/${p}/index.json`);
    const list = isObj(idx) && Array.isArray(idx.steps) ? idx.steps.filter((s) => isObj(s) && STEP.test(s.id) && Array.isArray(s.parts)) : [];
    if (!cur && !list.some((s) => s.parts.includes("draw"))) return null;
    const m0 = list.length && idx.base?.parts?.includes("draw") ? ok(await read(`hist/${p}/base.draw.json`)) : null;
    const h = drcHistNew(), nums = new Map(), num = (s) => Number(s.id.slice(1)), isText = (s) => s.parts.some((x) => x !== "draw");
    const ref = (k, v, n) => {   // (a layer the page had before under the same name: one object, however many steps hold it)
      if (k === "fl" || v === null) return v;
      if (!nums.has(k + v)) nums.set(k + v, n());
      return { h: nums.get(k + v), sha: v };
    };
    const newest = list.filter(isText).reduce((a, s) => Math.max(a, num(s)), 0);
    let at = m0 ? state(`hist/${p}/base.draw`, m0) : NONE, now = at, ta = 0, size = cur || m0;
    const start = at, made = [];
    for (const [k, s] of list.entries()) {
      if (isText(s)) ta = num(s);
      if (!s.parts.includes("draw")) continue;
      const m = ok(await read(`hist/${p}/${s.id}.draw.json`));
      if (!m) continue;
      const st = state(`hist/${p}/${s.id}.draw`, m), undone = k >= idx.cursor;
      const ch = [...DRC_PARTS, "fl"].filter((x) => !same(st, at, x));
      made.push({ s, ta, undone, st, ch: ch.length ? ch : ["fl"] });
      at = st; size = size?.w ? size : m;
      if (!undone) now = st;
    }
    const cu = cur ? state(`pages/${p}/draw`, cur) : NONE;
    // (steps that do not lead to the drawing as it is are not this drawing's: it starts from itself)
    const fits = [...DRC_PARTS, "fl"].every((x) => same(now, cu, x));
    if (fits) {
      const one = () => (h.seq += 1);
      for (const x of new Set(made.flatMap((m) => m.ch))) h.base[x] = ref(x, start[x], one);
      for (const m of made) {
        const n = one();
        h.steps.push({ id: "d" + pad(n), who: m.s.who === "agent" ? "agent" : "user", what: m.s.what === "draw_clear" ? "draw_clear" : "draw",
          ...(Number.isInteger(m.s.n) ? { n: m.s.n } : {}), t: Number(m.s.t) || 0, ta: m.ta, undone: m.undone, ...(m.undone ? { ut: newest } : {}),
          s: Object.fromEntries(m.ch.map((x) => [x, ref(x, m.st[x], () => n)])) });
      }
      while (h.steps.length && (h.steps.length > DRC_HIST_STEPS || JSON.stringify(h).length + JSON.stringify(cu.fl).length > DRC_HIST_JSON)) foldOne(h);
    }
    const parts = DRC_PARTS.filter((k) => cu[k]);
    const d = { hist: h, cut: !fits || h.steps.length < made.length,
      meta: () => ({ v: 1, rev: 1, w: size?.w || null, h: size?.h || null, frames: cu.fl, parts, sha: Object.fromEntries(parts.map((k) => [k, cu[k]])),
        ...(h.steps.length ? { hist: h } : {}) }),
      need: () => {
        const out = new Map(parts.map((k) => [k, cu[k]]));
        if (h.steps.length) for (const o of [h.base, ...h.steps.map((s) => s.s)]) for (const k of DRC_PARTS) if (o[k]) out.set(drcSnap(o[k].h, k), o[k].sha);
        return out;
      } };
    return d;
  }
  /** Too many link requests in a minute (429): waits and asks again. */
  async function patient(fn, live) {
    for (let k = 0; ; k++) {
      try { return await fn(); } catch (e) { if (e.status !== 429 || k > 9) throw e; }
      await wait(10000); live();
    }
  }
  /** The drawing stored for a new project: its objects ten at a time, the JSON with the last. No room left for the steps
   * (draw_full, draw_steps_full): the older half of them goes, then the rest. */
  async function storeDrawing(id, ck, p, d, bytes, live) {
    const epoch = CLOUD.epoch, there = new Set();
    for (;;) {
      const need = d.need(), todo = [...need].filter(([k]) => !there.has(k)), del = [...there].filter((k) => !need.has(k));
      try {
        for (let i = 0; ; i += 9) {
          const seal = {}, last = i + 9 >= todo.length;
          for (const [k, sha] of todo.slice(i, i + 9)) seal[k] = await WTCrypto.encryptBytes(ck, await bytes(sha), { job: id, name: drcName(p, k) });
          if (last) seal.json = await WTCrypto.encryptJSON(ck, d.meta(), { job: id, name: drcName(p, "json") });
          live();
          await patient(() => drcWrite(id, p, seal, i ? [] : del, epoch), live);
          Object.keys(seal).forEach((k) => there.add(k));
          if (last) return;
        }
      } catch (e) {
        if (!drcFull(e) || !d.hist.steps.length) throw drcErr(e);
        for (let k = Math.ceil(d.hist.steps.length / 2); k > 0; k--) foldOne(d.hist);
        there.delete("json"); d.cut = true;
      }
    }
  }

  // ---------------------------------------------------------------- opening
  /** A project file as a new project of this account. show(key, pct) says how far it is. -> {id, notes}. */
  window.pfcOpen = plainly(async (f, show) => {
    const live = liveNow(), user = KEYS.user;
    CLOUD.upLeft = false;   // (as for a new upload: it has its question again)
    if (!KEYS.ak) throw new Error(t("crypt.bad_args"));
    await keyReady();
    const x = await takeApart(f, live, (pct) => show("checking", pct)), pages = x.man.pages;
    const [options, notes] = optionsOf(x.project);
    const title = NameCap.cut(NameCap.clean(typeof x.project.title === "string" ? x.project.title : "")) || cloudDefaultName([], options);
    await keyPipe();   // the start task could not be sealed to a pinned key: refused before anything is sent
    live();
    const objs = pages.map((_, i) => "f" + String(i + 1).padStart(3, "0"));
    const bundles = pages.map((p) => new Blob(x.per.get(p).map((e) => f.slice(e.at, e.at + e.size))));
    const list = te.encode(JSON.stringify({ v: 1, open: 1, title, files: pages.map((p, i) => ({ obj: objs[i], name: p, size: bundles[i].size })),
      list: x.list, project: x.projectText, marks: x.marksText }));
    const c = await keyAgain(() => postJSON("/api/projects", { options, pages: pages.length, open: 1,
      files: [...bundles.map((b, i) => ({ obj: objs[i], size: sealedSize(b.size) })), { obj: "manifest", size: sealedSize(list.length) }] }));
    const id = c.id, url = urlOf(id), drop = () => upDrop(id);
    OPENING.add(id); upOn(id);
    try {
      KEYS.kids.set(id, KEYS.id);
      const { ck, wrapped } = await WTCrypto.makeProjectKey(KEYS.ak, { user, job: id });
      KEYS.cks.set(id, { ck, wrapped });
      live();
      const title_enc = await keySealTitle(id, title);
      await keyAgain(() => putJSON(`${url}/key`, { key: wrapped, title_enc, ...keyOwn(id) }));
      const r = x.project.reader, reader = isObj(r) ? Object.fromEntries(["rtl", "strip"].filter((k) => typeof r[k] === "boolean").map((k) => [k, r[k]])) : {};
      if (Object.keys(reader).length) await postJSON(`${url}/reader`, reader);
      const link = new Map(c.uploads.map((u) => [u.obj, u])), total = bundles.reduce((a, b) => a + b.size, 0) || 1;
      let done = 0;
      for (const [i, b] of bundles.entries()) {
        const parts = [];
        await WTCrypto.encryptFile(ck, b, { job: id, name: objs[i], onChunk: (s) => { parts.push(new Blob([s])); } });
        live();
        await cloudPut(link.get(objs[i]), new Blob(parts, { type: SEAL_TYPE }), (n) => show("opening", Math.min(95, Math.floor((95 * (done + n)) / total))), live, mgPageName(pages[i]));
        done += b.size;
      }
      const sealed = await WTCrypto.encryptBytes(ck, list, { job: id, name: "manifest" });
      await cloudPut(link.get("manifest"), new Blob([sealed], { type: SEAL_TYPE }), () => {}, live, f.name);
      for (const p of pages) {
        const by = new Map(x.per.get(p).map((e) => [e.name, e])), of = new Map(x.per.get(p).map((e) => [e.sha, e]));
        const bytes = async (e) => new Uint8Array(await f.slice(e.at, e.at + e.size).arrayBuffer());
        const d = await drawingIn(p, async (n) => (by.has(n) ? JSON.parse(dec.decode(await bytes(by.get(n)))) : null), (n) => by.get(n)?.sha || null);
        if (d) await storeDrawing(id, ck, p, d, (sha) => bytes(of.get(sha)), live);
        if (d?.cut && !notes.includes("history")) notes.push("history");
        live();
      }
      if (x.marks) await patient(() => window.marksCloudStore.fromFile(id, x.marks), live);
      live();
      show("opening", 97);
      upEnd(id);
      await cloudTask(id, "start", { title, open: 1 }, wrapped, { next: c.start });
      const s = await atRest(url, live);
      if (s.state === "failed" && SAID.includes(s.error_code)) throw new Error(t("err." + s.error_code));
      if (s.state === "failed") throw fail(REFUSED[s.error_code] || "ours");
      // (it is there: without an answer here only these notes are missing, and it must not be deleted)
      for (const n of (await cloudJob(id).catch((e) => { if (e.stale) throw e; return {}; })).opened?.notes || []) if (!notes.includes(n)) notes.push(n);
      if (s.state === "done") keepMark(id);   // (it comes from a file: "Download this project now?" has its answer)
      return { id, notes };
    } catch (e) {
      if (e.stale) upStale(id); else if (!e.open) await drop();   // (e.open: no answer came, so it may be running: it stays in the list)
      if (!e.open) KEYS.cks.delete(id);
      throw e;
    } finally { OPENING.delete(id); }
  });
  /** The project's state once nothing works on it. A lost connection is waited out. */
  async function atRest(url, live) {
    for (;;) {
      await wait(2500); live();
      let s;
      try { s = await api(url); } catch (e) { if (e.net || e.status === 429 || e.status >= 500) continue; throw e; }
      if (!mgActive(s.state)) return s;
    }
  }

  // ---------------------------------------------------------------- saving
  /** `fn` for every item, `n` at a time -> the results in order. */
  async function pool(items, n, fn) {
    const out = new Array(items.length);
    let i = 0;
    await Promise.all(Array.from({ length: Math.min(n, items.length) }, async () => { while (i < items.length) { const k = i++; out[k] = await fn(items[k], k); } }));
    return out;
  }
  /** job.json (opened) as the file's project.json: the same fields as transapp/projfile.py _project_json. */
  function projectOf(raw, job, pages) {
    const o = isObj(raw.options) ? raw.options : {}, has = (v) => (Array.isArray(v) ? v.length : isObj(v) ? Object.keys(v).length : v !== undefined && v !== null);
    const lk = isObj(raw.looks) && !raw.looks.error ? (({ measures, error, ...rest }) => rest)(raw.looks) : null;
    const all = { title: job.title || "", options: Object.fromEntries([...OPTIONS, "model", "ocr", "who", "style_note"].filter((k) => o[k] !== undefined).map((k) => [k, o[k]])),
      reader: { rtl: !!job.reader?.rtl, strip: !!job.reader?.strip }, ...Object.fromEntries(KEPT.map((k) => [k, raw[k]])), looks: lk,
      hidden: (Array.isArray(raw.hidden) ? raw.hidden : []).filter((p) => pages.includes(p)),
      redo: (Array.isArray(raw.redo) ? raw.redo : []).filter((r) => isObj(r) && pages.includes(r.page) && ["read", "translate", "line", "letter"].includes(r.what)).map(({ page, what }) => ({ page, what })),
      added_used: Object.fromEntries(job.pages.map((p) => [p.name, Math.min(3, Number(p.bx?.fu) || 0)]).filter(([, n]) => n > 0)) };
    return Object.fromEntries(Object.entries(all).filter(([k, v]) => k === "title" || k === "options" || has(v)));
  }
  /** One page's steps in the order the page lists them (history_cloud.js hcView): the text steps by their number, each drawing
   * step after the text step it followed; the undone ones last. -> [{text | draw, undone}] */
  function joined(idx, dh) {
    const num = (s) => Number(s.id.slice(1)), all = idx ? idx.steps : [], tvoid = new Set(dh.tvoid), tseq = all.reduce((a, s) => Math.max(a, num(s)), 0);
    const text = all.map((s, k) => ({ text: s, undone: k >= idx.cursor, at: num(s) })).filter((x) => !(x.undone && tvoid.has(x.text.id)));
    const draw = dh.steps.map((s, k) => ({ draw: k, step: s, undone: s.undone,
      at: Number.isFinite(s.ta) ? s.ta : all.filter((x) => (Number(x.t) || 0) <= (Number(s.t) || 0)).reduce((a, x) => Math.max(a, num(x)), 0) }))
      .filter((x) => !(x.undone && Number.isFinite(x.step.ut) && tseq > x.step.ut));
    const out = [];
    let i = 0;
    for (const x of text) { while (i < draw.length && draw[i].at < x.at) out.push(draw[i++]); out.push(x); }
    out.push(...draw.slice(i));
    return [...out.filter((x) => !x.undone), ...out.filter((x) => x.undone)];
  }
  /** The bytes of saved pages each page may bring, from what every page has (`sizes`): `most`, or the one lower number that
   * keeps them within `all` together. */
  function savedMost(sizes, most, all) {
    const s = sizes.map((n) => Math.min(n, most)).sort((a, b) => a - b);
    let left = Math.max(0, all);
    for (const [i, n] of s.entries()) { const each = left / (s.length - i); if (n > each) return Math.floor(each); left -= n; }
    return most;
  }
  /** One page's entries: put(entry, bytes) for each. names: the page's stored objects (under the project's folder). `most`:
   * the bytes of saved pages it may bring; `held`: … when the page waits for its quote (the finished page before it). */
  async function pageOut(p, names, read, put, most, held) {
    const json = async (n) => (names.has(n) ? JSON.parse(dec.decode(await read(n))) : null), own = (n, b) => put(`pages/${p}/${n}`, b);
    const src = [...names].find((n) => n.startsWith(`src/${p}.`));
    if (!src) throw new Error(t("crypt.bad_format"));
    await own("src" + src.slice(src.lastIndexOf(".")).toLowerCase(), await read(src));
    // (as opening asks for them, transapp/projfile.py Checker.page: a deletion of this page that the store refused half-way)
    if (names.has(`layout/${p}.json`) ? !["text", "bubbles"].every((k) => names.has(`masks/${p}_${k}.png`)) : names.has(`trans/${p}.json`)) throw new Error(t("crypt.bad_format"));
    for (const [n, dir, rest] of FILES) if (names.has(`${dir}/${p}${rest}`)) await own(n, await read(`${dir}/${p}${rest}`));
    // 🎨 the drawing: only layers that are what its JSON says
    const m = await json(drcName(p, "json")), snaps = new Map([...names].filter((n) => n.startsWith(`draw/${p}.h`)).map((n) => [n.slice(`draw/${p}.`.length, -4), 1]));
    const dh = (m && drcPrune(drcHistOk(m.hist), snaps)) || drcHistNew(), layers = new Map();
    const layer = async (part, sha) => {   // a stored layer or snapshot -> its bytes, once; null: gone, or another picture
      const k = `${part}|${sha}`;
      if (!layers.has(k)) {
        const b = names.has(drcName(p, part)) ? await read(drcName(p, part)) : null;
        layers.set(k, b && await drcSha(b) === sha ? new Blob([b]) : null);
      }
      return layers.get(k);
    };
    const now = m ? { ...NONE, ...Object.fromEntries(DRC_PARTS.filter((k) => m.parts?.includes(k) && m.sha?.[k]).map((k) => [k, { sha: m.sha[k] }])), fl: Array.isArray(m.frames) ? m.frames : [] } : NONE;
    /** the drawing after its step k (-1: before the first), written as `prefix`.json and its layers */
    const drawAt = async (prefix, k, rev) => {
      const at = (x) => { for (let i = k; i >= 0; i--) if (x in dh.steps[i].s) return dh.steps[i].s[x]; return x in dh.base ? dh.base[x] : now[x]; };
      const parts = [];
      for (const x of DRC_PARTS) {
        const r = k === null ? now[x] : at(x);
        const b = !r ? null : typeof r === "string" ? new Blob([drcUnB64(r)]) : await layer(Number.isInteger(r.h) ? drcSnap(r.h, x) : x, r.sha);
        if (b) { parts.push(x); await put(`${prefix}.${x}.png`, b); }
      }
      const fl = k === null ? now.fl : at("fl");
      await put(`${prefix}.json`, te.encode(JSON.stringify({ v: 1, ...(rev ? { rev } : {}), w: m.w || null, h: m.h || null, frames: fl, parts })));
    };
    if (m) await drawAt(`pages/${p}/draw`, null, Number(m.rev) || 1);
    // ↶ ↷ the history: one list again, its steps numbered anew
    const raw = await json(`hist/${p}.json`), idx = isObj(raw) && Array.isArray(raw.steps) && isObj(raw.base) ? raw : null;
    if (!idx && !dh.steps.length) return;
    const pre = `hist/${p}/`, has = (sid, n) => names.has(`${pre}${sid}.${n}`), steps = joined(idx, dh), gone = [];
    while (steps.length > STEPS) { if (steps[0].undone) steps.pop(); else gone.push(steps.shift()); }
    const copy = async (from, n, to) => { if (has(from, n)) await put(`${pre}${to}.${n}`, await read(`${pre}${from}.${n}`)); };
    const last = (n) => gone.filter((x) => x.text && has(x.text.id, n)).pop()?.text.id || "base";
    const parts = [];
    if (idx?.base.parts?.includes("text") || gone.some((x) => x.text?.parts.includes("text"))) {
      parts.push("text");
      await copy(last("text.json"), "text.json", "base");
      for (const n of ["mask_text.png", "mask_bubbles.png"]) await copy(last("mask_text.png"), n, "base");
    }
    const d0 = steps.find((x) => x.draw !== undefined);
    if (d0) { parts.push("draw"); await drawAt(`${pre}base.draw`, d0.draw - 1); }
    // the saved pages' contents, under names only the project's key makes: opened once, then named by their sha256
    const blobs = new Map();
    for (const n of names) {
      const b = n.startsWith(pre) && /^[0-9a-f]{64}\.(png|json)$/.exec(n.slice(pre.length));
      if (b) { const v = await read(n); blobs.set(`${await drcSha(v)}.${b[1]}`, { size: v.length, blob: new Blob([v]) }); }
    }
    // … the steps nearest to now first, as many as fit (a step without its saved page stays a step: it ends ↶ ↷ in the
    // online service, and letters the page again on an own PC)
    const out = [], saved = new Set(), took = new Set(), now0 = steps.filter((x) => !x.undone).length, far = (k) => Math.abs(k + 0.5 - now0);
    let sum = 0;
    for (const k of [...steps.keys()].filter((i) => steps[i].text?.parts.includes("text")).sort((a, b) => far(a) - far(b))) {
      const s = steps[k].text, rec = await json(`${pre}${s.id}.box.json`);
      if (!(rec?.v === 2 && rec.t === s.t && isObj(rec.pre) && isObj(rec.post))) continue;
      const want = new Map(FILES.flatMap(([n]) => (rec.pre[n] === rec.post[n] && rec.whole !== true ? [] : [rec.pre[n], rec.post[n]].filter(Boolean).map((h) => [`${h}.${n.split(".").pop()}`, h]))));
      if (![...want].every(([n, h]) => blobs.get(n)?.size === rec.size?.[h])) continue;
      const more = [...want.keys()].filter((n) => !took.has(n));
      sum += more.reduce((a, n) => a + blobs.get(n).size, 0);
      if (sum > (s.wait === true ? held : most)) break;
      more.forEach((n) => took.add(n));
      saved.add(k);
    }
    for (const n of took) await put(pre + n, blobs.get(n).blob);
    const ids = new Map(steps.map((x, k) => [x.text?.id, "s" + pad(k + 1)]));
    for (const [k, x] of steps.entries()) {
      const id = "s" + pad(k + 1), s = x.text || x.step;
      if (x.text) {
        for (const n of ["text.json", "mask_text.png", "mask_bubbles.png"]) if (s.parts.includes("text")) await copy(s.id, n, id);
        if (saved.has(k)) await copy(s.id, "box.json", id);
      } else await drawAt(`${pre}${id}.draw`, x.draw);
      out.push({ id, who: s.who, what: s.what, ...(Number.isInteger(s.n) ? { n: s.n } : {}), t: s.t, parts: x.text ? s.parts.filter((y) => y !== "draw") : ["draw"],
        ...(x.text ? { ...(s.g ? { g: s.g } : {}), ...(s.back ? { back: ids.get(s.back) || id } : {}), ...(s.wait === true ? { wait: true } : {}) } : {}) });
    }
    await put(`${pre}index.json`, te.encode(JSON.stringify({ v: 1, seq: steps.length, cursor: steps.filter((x) => !x.undone).length,
      base: { t: gone.length ? (gone[gone.length - 1].text || gone[gone.length - 1].step).t : idx?.base.t || out[0]?.t || 0, parts }, steps: out })));
  }
  /** The ZIP as transapp/projfile.py _put writes it: nothing packed, one fixed date, ZIP64 numbers only where they are needed. */
  function zipOf(files) {
    const parts = [], dir = [], big = 0xffffffff;
    const rec = (n, f) => { const v = new DataView(new ArrayBuffer(n)); f.forEach(([o, x, s]) => (s === 8 ? v.setBigUint64(o, BigInt(x), true) : s === 4 ? v.setUint32(o, x, true) : v.setUint16(o, x, true))); return v; };
    let off = 0, len = 0;
    for (const f of files) {
      const name = te.encode(f.name), far = off >= big;
      parts.push(rec(30, [[0, 0x04034b50, 4], [4, 20, 2], [12, 0x21, 2], [14, f.crc, 4], [18, f.size, 4], [22, f.size, 4], [26, name.length, 2]]), name, f.blob);
      dir.push(rec(46, [[0, 0x02014b50, 4], [4, 0x0300 | (far ? 45 : 20), 2], [6, far ? 45 : 20, 2], [14, 0x21, 2], [16, f.crc, 4], [20, f.size, 4], [24, f.size, 4],
        [28, name.length, 2], [30, far ? 12 : 0, 2], [38, 0o600 * 65536, 4], [42, far ? big : off, 4]]), name);
      if (far) dir.push(rec(12, [[0, 1, 2], [2, 8, 2], [4, off, 8]]));
      len += 46 + name.length + (far ? 12 : 0);
      off += 30 + name.length + f.size;
    }
    const n = files.length;
    if (n >= 0xffff || off >= big) dir.push(rec(56, [[0, 0x06064b50, 4], [4, 44, 8], [12, 45, 2], [14, 45, 2], [24, n, 8], [32, n, 8], [40, len, 8], [48, off, 8]]),
      rec(20, [[0, 0x07064b50, 4], [8, off + len, 8], [16, 1, 4]]));
    dir.push(rec(22, [[0, 0x06054b50, 4], [8, Math.min(n, 0xffff), 2], [10, Math.min(n, 0xffff), 2], [12, len, 4], [16, Math.min(off, big), 4]]));
    return new Blob([...parts, ...dir], { type: SEAL_TYPE });
  }
  /** The project read whole -> the file's Blob, or null (it changed meanwhile). */
  async function saveOnce(id, pct) {
    const live = liveNow(), url = urlOf(id), job = await cloudJob(id);
    live();
    if (mgActive(job.state)) throw new Error(t("pf.wait"));
    const first = window.pfFirst?.(job);   // (as it is now: another tab or the person's agent may have changed it since the page looked)
    if (first) throw new Error(t(first));
    if (job.lock || !job.pages.length || !job.pages.every((p) => PAGE.test(p.name))) throw new Error(t("crypt.bad_format"));
    const { ck } = await keyCk(id, job.key), L = await api(`${url}/objects?links=1`);
    const link = new Map(L.objects.filter((o) => o.area === "ch").map((o) => [o.name, o.url])), blob = /^hist\/([^/]+)\/[0-9a-f]{64}\.(?:png|json)$/;
    let moved = false;
    const read = async (name) => {
      let r = null, got = null;
      for (let k = 0; k < 3 && !got; k++) {   // (a connection that drops in the middle of a file: asked again as well)
        live();
        try {
          r = await storeFetch(link.get(name));
          if (!r.ok) break;
          got = new Uint8Array(await r.arrayBuffer().catch(() => { throw new Error(t("toast.netFail")); }));
        } catch (e) { if (k > 1) throw e; await wait(1500); }
      }
      if (!r.ok) { moved = true; throw new Error(t("cloud.fileFail", { status: r.status })); }
      const b = await WTCrypto.decryptBytes(ck, got, { job: id, name });
      live();
      return b;
    };
    const files = new Map(), put = async (name, v) => {
      if (files.has(name)) return;
      const b = v instanceof Blob ? new Uint8Array(await v.arrayBuffer()) : v;
      files.set(name, { name, size: b.length, crc: crc32(b), sha: await drcSha(b), blob: v instanceof Blob ? v : new Blob([b]) });
    };
    const pages = job.pages.map((p) => p.name), per = new Map(pages.map((p) => [p, new Set()]));
    for (const n of link.keys()) {   // (the page's name ends at the first "/", "." or "_" behind the folder)
      const p = /^(?:src|layout|trans|masks|clean|out|draw|hist)\/([A-Za-z0-9-]+)[/._]/.exec(n)?.[1];
      per.get(p)?.add(n);
    }
    try {
      const raw = JSON.parse(dec.decode(await read("job.json")));
      await put("project.json", te.encode(JSON.stringify(projectOf(raw, job, pages))));
      const marks = await window.marksCloudStore.forFile(id);
      if (marks) await put("marks.json", te.encode(JSON.stringify(marks)));
      // (what an opening here takes on the plan now, less everything that is no saved page and a little for the lists)
      const sizes = new Map(pages.map((p) => [p, 0])), plan = Number((CLOUD.acct?.limits || APP.info?.limits)?.project_mb) || 0;
      let rest = 16 * 1048576, done = 0;
      for (const o of L.objects) {
        const p = o.area === "ch" && blob.exec(o.name)?.[1];
        if (p && sizes.has(p)) sizes.set(p, sizes.get(p) + o.size); else if (o.area === "ch") rest += o.size;
      }
      const room = plan ? OPENS * plan * 1048576 - rest : Infinity, all = [...sizes.values()];
      const most = savedMost(all, CAPS.page, Math.min(room, CAPS.all)), held = savedMost(all, Infinity, room);
      await pool(pages, 4, async (p) => { await pageOut(p, per.get(p), read, put, most, held); pct(Math.floor((100 * ++done) / pages.length)); });
      const now = await api(url);
      if (now.rev !== job.rev || mgActive(now.state)) return null;
      const order = new Map(["index.json", ...FILES.map(([n]) => n), "draw.json", ...DRC_PARTS.map((k) => `draw.${k}.png`)].map((n, i) => [n, i]));
      const key = (e) => { const [top, p, n] = e.split("/"); return n ? [top === "pages" ? 1 : 2, pages.indexOf(p), n.startsWith("src.") ? 0 : 1, order.get(n) ?? 99, n] : [0, 0, 0, 0, e === "project.json" ? "" : e]; };
      const keys = new Map([...files.keys()].map((e) => [e, key(e)]));
      const list = [...files.values()].sort((a, b) => { const x = keys.get(a.name), y = keys.get(b.name), i = x.findIndex((v, k) => v !== y[k]); return i < 0 ? 0 : x[i] < y[i] ? -1 : 1; });
      const o = job.options, man = te.encode(JSON.stringify({ willtoon: "project", format: 1, app: String(APP.info?.version || ""), src: o.src, dst: o.dst,
        strip: !!job.reader?.strip, pages, files: list.map((f) => [f.name, f.size, f.sha]) }));
      return zipOf([{ name: FIRST, size: man.length, crc: crc32(man), blob: man }, ...list]);
    } catch (e) { if (moved && !e.stale) return null; throw e; }
  }
  /** The project as one .willtoon file -> its Blob. pct(n): how much of it is read. */
  window.pfcSave = plainly(async (id, pct) => {
    const b = await saveOnce(id, pct) || await saveOnce(id, pct);
    if (!b) throw new Error(t("code.changed_meanwhile"));
    return b;
  });
  window.pfcSave.caps = CAPS;   // (tests/ui_projfile_cloud.js makes them small)
})();
;
// /static/reader_i18n.js
// SPDX-License-Identifier: AGPL-3.0-only
// The words of the project screen's reader bar, ✎ Edit mode, page actions menu and line card (web/reader.js) in English,
// Japanese and Korean: the same keys in all three (tests/ui_i18n.js checks it). The page's language comes from web/i18n.js
// (uiLang), else <html lang>, else English.
"use strict";
const READER_I18N = {
  en: {
    edit: "Edit mode",
    editTitle: "Edit this page's lines and text boxes in a window of their own (Alt+E)",
    close: "Close",
    closeTitle: "Close Edit mode (Esc)",
    pageArea: "Page",
    goPage: "Go to page",
    linesTitle: "Show or fold the lines (L)",
    linesFold: "Fold the lines (L)",
    notApplied: "{n} changes on page {p} are not applied",
    "notApplied.one": "{n} change on page {p} is not applied",
    askClose: "Apply them now, keep them for later, or throw them away? Kept changes are lost when you open another project, or reload or close this tab.",
    askTurn: "Apply them before you turn the page, or throw them away?",
    askApply: "Apply now",
    askKeep: "Keep for later",
    askThrow: "Throw away",
    askStay: "Stay in Edit mode",
    waitApply: "Your changes are being applied first. One moment.",
    keptGo: "Back to Edit mode",
    selected: "{n} selected",
    "selected.one": "{n} selected",
    selClear: "Clear",
    bbLine: "Line {n}",
    bbMove: "Move",
    bbSize: "Letter size",
    bbAuto: "Text box: automatic",
    noteUndo: "Undo",
    added: "Text box added as line {n}",
    addedRow: "Added just now",
    views: "View",
    more: "Page and project actions",
    source: "Source links",
    full: "Reader mode",
    card: "Line {n}",
    cardClose: "Close the line",
    cardPrev: "Previous line",
    cardNext: "Next line",
    cardTr: "Translation",
    marker: "{n}: {text}",
    markerEmpty: "{n}: no text",
    toBox: "Show {n} on the page",
    backSaid: "Back on the page. {text}",
    tapPrev: "Previous page",
    tapNext: "Next page",
  },
  ja: {
    edit: "編集モード",
    editTitle: "このページのセリフとテキスト枠を専用の画面で編集（Alt+E）",
    close: "閉じる",
    closeTitle: "編集モードを閉じる（Esc）",
    pageArea: "ページ",
    goPage: "ページへ移動",
    linesTitle: "セリフ一覧を表示／たたむ（L）",
    linesFold: "セリフ一覧をたたむ（L）",
    notApplied: "{p} ページの変更 {n} 件がまだ反映されていません",
    "notApplied.one": "{p} ページの変更 {n} 件がまだ反映されていません",
    askClose: "今すぐ反映するか、残しておくか、破棄するかを選んでください。別のプロジェクトを開いたり、このタブを再読み込みしたり閉じたりすると、残した変更は失われます。",
    askTurn: "ページをめくる前に反映するか、破棄するかを選んでください。",
    askApply: "今すぐ反映",
    askKeep: "残しておく",
    askThrow: "破棄する",
    askStay: "編集モードに戻る",
    waitApply: "先に変更を反映しています。少しお待ちください。",
    keptGo: "編集モードに戻る",
    selected: "{n} 件選択中",
    "selected.one": "{n} 件選択中",
    selClear: "選択を解除",
    bbLine: "セリフ {n}",
    bbMove: "移動",
    bbSize: "文字の大きさ",
    bbAuto: "テキスト枠：自動",
    noteUndo: "元に戻す",
    added: "テキスト枠をセリフ {n} として追加しました",
    addedRow: "いま追加",
    views: "表示",
    more: "ページとプロジェクトの操作",
    source: "元のリンク",
    full: "読書モード",
    card: "セリフ {n}",
    cardClose: "セリフを閉じる",
    cardPrev: "前のセリフ",
    cardNext: "次のセリフ",
    cardTr: "訳文",
    marker: "{n}：{text}",
    markerEmpty: "{n}：テキストなし",
    toBox: "ページの {n} を表示",
    backSaid: "ページに戻りました。{text}",
    tapPrev: "前のページ",
    tapNext: "次のページ",
  },
  ko: {
    edit: "편집 모드",
    editTitle: "이 페이지의 대사와 텍스트 상자를 전용 화면에서 편집 (Alt+E)",
    close: "닫기",
    closeTitle: "편집 모드 닫기 (Esc)",
    pageArea: "페이지",
    goPage: "페이지로 이동",
    linesTitle: "대사 목록 보이기/접기 (L)",
    linesFold: "대사 목록 접기 (L)",
    notApplied: "{p}페이지의 변경 {n}건이 아직 적용되지 않았어요",
    "notApplied.one": "{p}페이지의 변경 {n}건이 아직 적용되지 않았어요",
    askClose: "지금 적용할지, 남겨 둘지, 버릴지 골라 주세요. 남겨 둔 변경은 다른 프로젝트를 열거나 이 탭을 새로 고치거나 닫으면 사라져요.",
    askTurn: "페이지를 넘기기 전에 적용할지, 버릴지 골라 주세요.",
    askApply: "지금 적용",
    askKeep: "남겨 두기",
    askThrow: "버리기",
    askStay: "편집 모드로 돌아가기",
    waitApply: "변경을 먼저 적용하고 있어요. 잠시만 기다려 주세요.",
    keptGo: "편집 모드로 돌아가기",
    selected: "{n}개 선택됨",
    "selected.one": "{n}개 선택됨",
    selClear: "선택 해제",
    bbLine: "대사 {n}",
    bbMove: "이동",
    bbSize: "글자 크기",
    bbAuto: "텍스트 상자: 자동",
    noteUndo: "실행 취소",
    added: "텍스트 상자를 {n}번 대사로 추가했어요",
    addedRow: "방금 추가됨",
    views: "보기",
    more: "페이지와 프로젝트 작업",
    source: "원본 링크",
    full: "읽기 모드",
    card: "대사 {n}",
    cardClose: "대사 닫기",
    cardPrev: "이전 대사",
    cardNext: "다음 대사",
    cardTr: "번역",
    marker: "{n}: {text}",
    markerEmpty: "{n}: 텍스트 없음",
    toBox: "페이지에서 {n} 보기",
    backSaid: "페이지로 돌아왔어요. {text}",
    tapPrev: "이전 페이지",
    tapNext: "다음 페이지",
  },
};
/** The language of the reader words: the page's (web/i18n.js uiLang), else <html lang>, else English. */
function rdLang() {
  if (typeof i18nTableLang === "function") return i18nTableLang("READER_I18N", READER_I18N);   // web/i18n.js: uiLang, <html lang>
  const h = String(document.documentElement.lang || "");
  return READER_I18N[h] ? h : "en";
}
/** rt("card", {n}) in the language now; English, then the key itself, when a word is missing. */
function rt(key, vars) {
  let s = (typeof i18nTableWord === "function" ? i18nTableWord("READER_I18N", READER_I18N, rdLang(), key) : undefined) ?? READER_I18N.en[key] ?? key;
  if (vars) s = s.replace(/\{(\w+)\}/g, (m, k) => (k in vars ? String(vars[k]) : m));
  return s;
}
