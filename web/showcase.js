// SPDX-License-Identifier: AGPL-3.0-only
// 📚 Samples: real comics translated with Willtoon, opened in the app's own project screen as read-only projects: the
// same as a project of your own (its pages, the reader mode, the boxes with the translation and the lettering, the
// lines), only not editable. The cards: the hosted page's strip, the landing pages (?sample=n), your own PC's shelf under
// an empty library and Samples in the bottom bar (a chooser of every sample).
// The data: web/showcase/index.json (the samples; its ids are the only ones this page opens), web/showcase/<id>/meta.json
// (the pages, their sources and licence), lines/<lang>.json (each line: page, number, box, original, translation) and the
// pictures src/NNN.webp, out/<lang>/NNN.webp (tools/showcase_pack.py writes them; tests/test_showcase.py checks them).
// A sample is a project object built here from those files (scJob): projects.js shows it as any project (mgSampleShow), its
// pictures come from /static/showcase/ or the second host of <meta name="willtoon-media"> (mgUrl, scPicBase), and it is
// never in the list, ⏳ Now or a history. While one is open:
//  - ONE guard (scGuard*, the capture phase of the window, before every handler of the page) stops every action of the
//    project screen that is not on the list of those that only look (SC_LOOK): a click, a key, typing, pasting, a drag. It
//    shows the pop-up "This is a sample" next to what was clicked; a box is chosen first, as the editor chooses it. ✎ Edit
//    mode opens and closes (a look); in it a box's click, Enter or Space only looks: it chooses its line (web/reader.js
//    edPick), never a pop-up; a press on a box still starts no drag, and typing in a line still shows the pop-up.
//  - nothing of it is asked from the server: app.js api() refuses every path that names a sample, so a missed path
//    cannot send anything (the person's own requests go on).
// Every word from the data is set as text (textContent / attributes, or esc() in the project screen's own markup); a link
// from the data is kept only when it is https; the files are read only from /static/showcase/ (same origin, no credentials;
// the pictures alone may come from the second host, web/sample_boot.js).
"use strict";
const SC = { base: "/static/showcase/", index: null, ready: null, meta: {}, lines: {}, on: null, back: null, pop: null,
  boot: null, booted: false, opening: 0, refused: 0 };
// a sample = one folder (its pictures and lines, "s3") translated into ONE language ("s3-ko"): its target never follows
// the page's language (two samples share a folder's files; nothing is copied)
const SC_DIR = /^s[1-9][0-9]{0,2}$/;
const SC_ID = /^s[1-9][0-9]{0,2}-[a-z]{2}(?:-[a-z]{4})?$/;
const SC_LANG = /^[a-z]{2}(?:-[a-z]{4})?$/;
const SC_TEXT_MAX = 4000;   // a line's original or translation, in characters
// the data's sizes (tools/showcase_pack.py keeps to them; a bigger file or page is refused, the sample then does not open
// or shows no boxes): a page's width or height in pixels, the lines of one lines file, one data file in bytes
const SC_SIDE_MAX = 8000, SC_LINES_MAX = 4000, SC_JSON_MAX = 2 * 1024 * 1024;
const SC_MARKS = ["keep", "art", "low"];   // a line's marks in lines/<lang>.json (true or absent)
// the licence kinds a sample may have: public domain, CC BY 4.0, the holder's written permission, our own work (all rights
// reserved, shown only as a sample); any other kind and the sample does not open
const SC_KINDS = ["pd", "cc-by-4.0", "permission", "own"];

function scEl(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  return e;
}
const scHttps = (u) => typeof u === "string" && /^https:\/\/[^\s"<>]+$/.test(u);
const scLangName = (c) => (typeof tHas === "function" && tHas("lang." + c) ? t("lang." + c) : c.toUpperCase());
const scPair = (s) => sct("card.langs", { src: scLangName(s.src), to: scLangName(s.lang) });   // "English → Korean"
const scSignedOut = () => document.body.classList.contains("signed-out");

// ---------------------------------------------------------------- the data
/** the answer for a file the page's <head> already asked for (web/sample_boot.js: a link to a sample), taken once; null
 * when there is none or it failed (then it is asked again here) */
async function scEarly(rel) {
  const f = window.SC_EARLY?.files;
  if (!f || !Object.hasOwn(f, rel)) return null;
  const p = f[rel];
  delete f[rel];
  try { return await p; } catch (e) { return null; }
}
async function scGet(rel) {
  const r = (await scEarly(rel)) || await fetch(SC.base + rel, { credentials: "omit", redirect: "error" });
  if (!r.ok) throw new Error(rel + ": " + r.status);
  // read up to SC_JSON_MAX bytes: a bigger file is refused before it is parsed (also one that does not say its length)
  const big = () => new Error(rel + ": over " + SC_JSON_MAX + " bytes");
  if (Number(r.headers.get("content-length")) > SC_JSON_MAX) throw big();
  const rd = r.body.getReader(), parts = [];
  for (let n = 0; ;) {
    const { done, value } = await rd.read();
    if (done) break;
    n += value.byteLength;
    if (n > SC_JSON_MAX) { rd.cancel().catch(() => {}); throw big(); }
    parts.push(value);
  }
  return JSON.parse(await new Blob(parts).text());
}
/** index.json -> the samples whose every field has the expected shape (anything else, or an id seen before, is left out):
 * {id: "s3-ko", dir: "s3", src, dst: the one target, rtl, pages}; `pos` = the place in the list, the number people see
 * ("Sample 1"), so no number looks missing */
function scCheckIndex(j) {
  if (!j || j.v !== 2 || !Array.isArray(j.samples)) return [];
  const seen = new Set();
  return j.samples.filter((s) => s && SC_ID.test(s.id) && SC_DIR.test(s.dir) && SC_LANG.test(s.src) && SC_LANG.test(s.dst)
    && s.dst !== s.src && s.id === s.dir + "-" + s.dst && typeof s.rtl === "boolean"
    && Number.isInteger(s.pages) && s.pages > 0 && s.pages <= 200 && !seen.has(s.id) && seen.add(s.id))
    .map((s, i) => ({ id: s.id, dir: s.dir, src: s.src, lang: s.dst, rtl: s.rtl, pages: s.pages, pos: i + 1 }));
}
/** a folder's meta.json for an index entry: the same folder, source language and page count, the entry's target among its
 * languages, every page with its size (at most SC_SIDE_MAX) */
function scCheckMeta(s, m) {
  return !!m && m.v === 1 && m.id === s.dir && m.src === s.src && Array.isArray(m.langs) && m.langs.includes(s.lang)
    && Array.isArray(m.pages) && m.pages.length === s.pages
    && m.pages.every((p) => p && Number.isInteger(p.w) && Number.isInteger(p.h) && p.w > 0 && p.h > 0 && p.w <= SC_SIDE_MAX && p.h <= SC_SIDE_MAX)
    && !!m.licence && SC_KINDS.includes(m.licence.kind);
}
/** lines/<lang>.json: at most SC_LINES_MAX lines, every line on a page of the sample, its number once per page, its box
 * inside the page, its words plain strings of a sane length, its marks (keep: kept as in the original, art: text on the
 * art the project leaves, low: a piece the reader was unsure of) true or absent, its kind "sfx" or absent; anything else
 * and the whole file is refused (the sample then shows no boxes). Every line of a page is there, the kept ones too, so
 * its numbers are 1..n as in the project (tools/showcase_pack.py and tests/test_showcase.py hold to that). */
function scCheckLines(s, m, lang, j) {
  if (!j || j.v !== 1 || j.id !== s.dir || j.lang !== lang || !Array.isArray(j.lines) || j.lines.length > SC_LINES_MAX) return null;
  const seen = new Set(), out = [];
  for (const x of j.lines) {
    if (!x || !Number.isInteger(x.p) || x.p < 1 || x.p > m.pages.length || !Number.isInteger(x.n) || x.n < 1 || x.n > 9999) return null;
    const pg = m.pages[x.p - 1], b = x.box;
    if (!Array.isArray(b) || b.length !== 4 || !b.every((v) => Number.isFinite(v)) || b[0] < 0 || b[1] < 0 || b[2] > pg.w
      || b[3] > pg.h || b[2] <= b[0] || b[3] <= b[1]) return null;
    if (typeof x.src !== "string" || typeof x.tr !== "string" || x.src.length > SC_TEXT_MAX || x.tr.length > SC_TEXT_MAX) return null;
    if (!SC_MARKS.every((k) => x[k] === undefined || x[k] === true) || (x.kind !== undefined && x.kind !== "sfx")) return null;
    if (seen.has(x.p + "|" + x.n)) return null;
    seen.add(x.p + "|" + x.n);
    out.push({ p: x.p, n: x.n, box: b.slice(), src: x.src, tr: x.tr, kind: x.kind || "text", keep: !!x.keep, art: !!x.art, low: !!x.low });
  }
  return out;
}
function scLoad() {
  if (!SC.ready) {
    SC.ready = scGet("index.json").then((j) => { SC.index = scCheckIndex(j); }, () => { SC.index = []; })
      .then(() => { scBar(); scStrip(); });
  }
  return SC.ready;
}
const scEntry = (id) => (SC.index || []).find((s) => s.id === id) || null;
async function scMeta(s) {
  if (!SC.meta[s.dir]) {
    try { const m = await scGet(s.dir + "/meta.json"); if (scCheckMeta(s, m)) SC.meta[s.dir] = m; } catch (e) { /* none: the sample does not open */ }
  }
  return SC.meta[s.dir] && scCheckMeta(s, SC.meta[s.dir]) ? SC.meta[s.dir] : null;
}
/** a sample's lines file as read (not checked yet): asked for before the page is ready (scOpen), checked once its meta is in */
const scLinesFile = (s) => scGet(s.dir + "/lines/" + s.lang + ".json");
async function scLines(s, m, file) {
  const lang = s.lang, k = s.dir + "/" + lang;
  if (!(k in SC.lines)) {
    let L = null;
    try { L = scCheckLines(s, m, lang, await (file || scLinesFile(s))); } catch (e) { /* none: no boxes */ }
    SC.lines[k] = L;
  }
  return SC.lines[k] || [];
}
const scPage = (i) => String(i + 1).padStart(3, "0");
/** the sample as a project: the shape projects.js reads (GET /api/projects/{id}), every page lettered, its lines the
 * lines file's, a kept one with its marks as the project has them (the box's kept look, "Kept" in the lines and the card,
 * the reason an own project gives; sound effects as drawn, the option off); its id is no id a server takes ("sample:" is
 * outside both servers' id rules, and app.js api() refuses every path that names a sample anyway) */
function scJob(s, m, L) {
  const lang = s.lang, font = scFont(m, lang);
  const pages = m.pages.map((pg, i) => ({ name: scPage(i), src: scPage(i) + ".webp", done: true, v: 0, w: pg.w, h: pg.h,
    units: L.filter((x) => x.p === i + 1).sort((a, b) => a.n - b.n)
      .map((x) => ({ id: x.n, kind: x.kind, bbox: x.box.slice(), src: x.src, tr: x.tr, keep: x.keep, art: x.art, low: x.low })) }));
  return { id: "sample:" + s.id, sample: { id: s.id, dir: s.dir, lang }, title: scTitle(s, m), state: "done",
    options: font ? { src: s.src, dst: lang, sfx: false, font } : { src: s.src, dst: lang, sfx: false }, reader: { rtl: s.rtl, strip: false }, urls: [], uploads: [], timings: {},
    pages, pages_hidden: [], n_pages: pages.length, n_done: pages.length };
}
/** the project font of a sample in one language: the font its pages are lettered in (meta.json "fonts": {lang: key}) when
 * the target has that font, else "" (the target's own default, as for any project) */
function scFont(m, lang) {
  const f = m && m.fonts && typeof m.fonts === "object" ? m.fonts[lang] : undefined;
  return typeof f === "string" && Object.prototype.hasOwnProperty.call(targetOf(lang).fonts || {}, f) ? f : "";
}
const scTitle = (s, m) => sct("view.label", { n: s.pos }) + (m && m.work ? " · " + String(m.work) : "");
/** a sample's picture (projects.js mgUrl / mgPreload): only from its own folder, the page name being ours (scJob) */
function scPicUrl(kind, p) {
  const on = SC.on;
  if (!on || !p || !/^[0-9]{3}$/.test(p.name)) return "";
  const rel = (kind === "src" ? "src/" : "out/" + on.lang + "/") + p.name + ".webp";
  return scPicBase() + on.dir + "/" + rel + scVer(SC.meta[on.dir], rel);
}
/** where the pictures come from: the second host while it answers (web/sample_boot.js wtMediaBase), else SC.base */
function scPicBase() { return window.wtMediaBase?.() || SC.base; }
/** "?v=" + the first 16 hex digits of a picture's sha256 in its folder's meta.json ("files"): a changed picture gets a new
 * address, so the site lets a browser keep each an hour (deploy/make_release.py TEMPLATE); web/sample_boot.js builds the
 * same for page 1. "" when the meta names none (tests/test_showcase.py: every picture is named) */
function scVer(m, rel) {
  const f = m && typeof m.files === "object" && m.files ? m.files : null;
  const h = f && Object.hasOwn(f, rel) ? f[rel] : null;
  return typeof h === "string" && /^[0-9a-f]{64}$/.test(h) ? "?v=" + h.slice(0, 16) : "";
}

// ---------------------------------------------------------------- the cards
function scCard(s, after) {
  const to = scLangName(s.lang);
  const b = scEl("button", "sc-card"); b.type = "button"; b.dataset.sample = s.id;
  b.setAttribute("aria-label", sct("card.open", { n: s.pos, src: scLangName(s.src), to, pages: s.pages }));
  const img = scEl("img", "sc-thumb"), th = scPicBase() + s.dir + "/thumb.webp";
  if (window.wtMediaCors?.(th)) img.crossOrigin = "anonymous";
  img.src = th; img.alt = ""; img.loading = "lazy";
  img.decoding = "async"; img.width = 120; img.height = 164;
  const txt = scEl("span", "sc-c-text");
  txt.append(scEl("span", "sc-c-name", sct("card.name", { n: s.pos })), scEl("span", "sc-c-langs", scPair(s)),
    scEl("span", "sc-c-pages", sct("card.pages", { n: s.pages })));
  b.append(img, txt);
  b.addEventListener("click", () => { after?.(); scOpen(s.id); });
  return b;
}
function scCards(after) {
  const d = scEl("div", "sc-cards");
  (SC.index || []).forEach((s) => d.append(scCard(s, after)));
  return d;
}

/* hosted */
// signed out (the hosted page): the strip in the sign-in box, in sight at once
function scStrip() {
  return;   // the sign-in box shows no samples (the landing pages and ?sample= links open them)
  const box = document.querySelector("#signin .si-box");
  if (!box || !SC.index || !SC.index.length) return;
  let st = document.getElementById("sc-strip");
  if (!st) {
    st = scEl("section", "sc-strip"); st.id = "sc-strip"; st.setAttribute("aria-labelledby", "sc-strip-h");
    const after = box.querySelector(".si-what");
    if (after) after.after(st); else box.append(st);
  }
  const h = scEl("h3", "sc-strip-h", sct("strip.h")); h.id = "sc-strip-h";
  st.replaceChildren(h, scEl("p", "sc-note", sct("strip.note")), scCards());
}
/* /hosted */
/* oss: function scStrip() {} */

// your own PC, an empty library: a shelf under the "no project yet" line (web/projects.js mgRenderJobs calls this)
function scShelf(ul) {
  /* hosted */
  // (the cloud: a visitor signed out, the left bar of the main screen behind the sign-in box (app.js appStart), or the
  // "opening soon" visitor without an account (web/cloud.js soonGuest))
  if (!ul || (typeof inCloud === "function" && inCloud() && !CLOUD.guest && !scSignedOut())) return;
  /* /hosted */
  /* oss: if (!ul || (typeof inCloud === "function" && inCloud())) return; */
  if (!SC.index) { scLoad().then(() => { if (ul.isConnected && ul.querySelector(".mg-empty") && !ul.querySelector(".sc-shelf")) scShelf(ul); }); return; }
  if (!SC.index.length) return;
  ul.querySelector(".sc-shelf")?.remove();
  const li = scEl("li", "sc-shelf");
  li.append(scEl("h3", "sc-shelf-h", sct("shelf.h")), scEl("p", "sc-note", sct("shelf.note")), scCards());
  ul.append(li);
}

/* hosted */
// signed in, no project yet: the same samples under the place for the files (index.html #nc-samples), once the list was
// read. They step aside for a chosen file and for the first project (also one that only another browser can open)
function scUnder() {
  const box = document.getElementById("nc-samples");
  if (!box) return;
  const on = typeof inCloud === "function" && inCloud() && !CLOUD.guest && !scSignedOut() && !!MG.info && !MG.jobs.length
    && !MG.files.length && !KEYS.shut.length;
  if (on && !SC.index) { scLoad().then(() => { if (SC.index) scUnder(); }); return; }
  box.hidden = !on || !SC.index.length;
  if (box.hidden) { box.replaceChildren(); return; }
  if (box.firstChild?.textContent === sct("shelf.h")) return;   // (drawn already, in the page's words)
  const h = scEl("h2", "", sct("shelf.h")); h.id = "nc-samples-h";
  box.replaceChildren(h, scEl("p", "sc-note", sct("shelf.note")), scCards());
}
window.scUnder = scUnder;
/* /hosted */

// Samples in the bottom bar (showcase.css hides it signed out, where the strip is in sight): the chooser of every sample
function scBar() {
  const top = document.querySelector("#legal-foot .ab-top");
  if (!top || !SC.index || !SC.index.length) return;
  let b = document.getElementById("sc-bar");
  if (!b) {
    b = scEl("button"); b.type = "button"; b.id = "sc-bar"; b.setAttribute("aria-haspopup", "dialog"); b.setAttribute("aria-controls", "sc-choose");
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("viewBox", "0 0 24 24"); svg.setAttribute("aria-hidden", "true");
    for (const d of ["M4 5.5h6a2 2 0 0 1 2 2V19a1.6 1.6 0 0 0-1.6-1.6H4z", "M20 5.5h-6a2 2 0 0 0-2 2V19a1.6 1.6 0 0 1 1.6-1.6H20z"]) {
      const p = document.createElementNS("http://www.w3.org/2000/svg", "path"); p.setAttribute("d", d); svg.append(p);
    }
    b.append(svg, scEl("span", "sc-bar-word"));
    b.addEventListener("click", () => scChoose());
    const tools = document.getElementById("ab-tools");
    if (tools) tools.after(b); else top.append(b);
  }
  b.querySelector(".sc-bar-word").textContent = sct("bar.samples");
  b.title = sct("bar.samplesTitle");
}

// ---------------------------------------------------------------- the boxes of the sample (the app's OV stack, app.js)
// The chooser (Samples, Other samples) and Sources and licence are app boxes: ovOpen puts them on the same stack as ⚙ and
// 💳, so the page's key handlers (which wait while OV.open) and any app box that opens later treat them as theirs.
function scBox(id, labelKey) {
  let ov = document.getElementById(id);
  if (ov) return ov;
  ov = scEl("div", "overlay sc-ov"); ov.id = id; ov.hidden = true;
  const box = scEl("div", "overlay-box sc-dlg"); box.setAttribute("role", "dialog"); box.setAttribute("aria-modal", "true");
  box.setAttribute("aria-labelledby", id + "-h");
  const head = scEl("div", "overlay-head");
  const h = scEl("h2", "sc-dlg-h"); h.id = id + "-h"; h.dataset.k = labelKey;
  const close = scEl("button", "ghost sm sc-dlg-close"); close.type = "button";
  close.addEventListener("click", () => ovClose(id));
  head.append(h, close);
  const body = scEl("div", "sc-dlg-body");
  box.append(head, body); ov.append(box);
  ov.addEventListener("click", (e) => { if (e.target === ov) ovClose(id); });
  document.body.append(ov);
  return ov;
}
function scBoxWords(ov) {
  ov.querySelector(".sc-dlg-h").textContent = sct(ov.querySelector(".sc-dlg-h").dataset.k);
  ov.querySelector(".sc-dlg-close").textContent = sct("view.close");
}
/** every sample to choose from (one sample: it opens at once) */
async function scChoose() {
  await scLoad();
  if (!SC.index.length) return;
  if (SC.index.length === 1 && !SC.on) { scOpen(SC.index[0].id); return; }
  const ov = scBox("sc-choose", "choose.h");
  scBoxWords(ov);
  const body = ov.querySelector(".sc-dlg-body");
  body.replaceChildren(scEl("p", "sc-note", sct("choose.note")), scCards(() => ovClose("sc-choose", false)));
  if (SC.on) body.querySelectorAll(".sc-card").forEach((c) => { if (c.dataset.sample === SC.on.id) c.setAttribute("aria-current", "true"); });
  ovOpen("sc-choose", !!OV.open);
}
/** ⓘ Sources and licence, from meta.json (text only; links only when https): its sentences in the page's language (scSay) */
function scInfo() {
  const on = SC.on, m = on && SC.meta[on.dir];
  if (!m) return;
  const ov = scBox("sc-info", "info.h");
  scBoxWords(ov);
  const dl = scEl("dl", "sc-dl");
  const row = (key, ...nodes) => { if (!nodes.length) return; const dd = scEl("dd"); dd.append(...nodes); dl.append(scEl("dt", "", sct(key)), dd); };
  const link = (text, url) => { if (!scHttps(url)) return document.createTextNode(text); const a = scEl("a", "", text); a.href = url; a.target = "_blank"; a.rel = "noopener noreferrer"; return a; };
  if (m.work) row("info.work", document.createTextNode(String(m.work)));
  if (Array.isArray(m.authors) && m.authors.length) {
    row("info.by", document.createTextNode(m.authors.map((a) => [a.name, a.life ? "(" + a.life + ")" : "", a.role ? "· " + scSay(a.role) : ""].filter(Boolean).join(" ")).join("; ")));
  }
  if (m.published) row("info.published", document.createTextNode(scSay(m.published)));
  const L = m.licence || {};
  const kind = { pd: "info.pd", "cc-by-4.0": "info.cc", permission: "info.permission", own: "info.own" }[L.kind];
  if (kind) row("info.licence", link(sct(kind), L.url));
  if (L.holder) row("info.holder", document.createTextNode(String(L.holder)));
  if (L.scope) row("info.scope", document.createTextNode(scSay(L.scope)));
  if (Array.isArray(L.basis) && L.basis.length) { const ul = scEl("ul"); L.basis.forEach((b) => ul.append(scEl("li", "", scSay(b)))); row("info.basis", ul); }
  if (m.source) {
    const n = [link(String(m.source.name || m.source.url || ""), m.source.url)];
    if (m.source.doi) n.push(document.createTextNode(" · DOI " + m.source.doi));
    row("info.source", ...n);
  }
  if (m.attribution && m.attribution.changes) row("info.changes", document.createTextNode(scSay(m.attribution.changes)));
  const made = m.made || {};
  if (!made.placeholder && (made.how || made.date || made.fixes)) {
    // our own work was not made in the app: its "how" says how it was made, no count of the editor's fixes
    const f = made.fixes && typeof made.fixes === "object" && L.kind !== "own" ? made.fixes[on.lang] : undefined;
    const parts = [scSay(made.how), made.date, Number.isInteger(f) ? (f ? sct("info.fixes", { n: f }) : sct("info.noFixes")) : ""].filter(Boolean);
    row("info.made", document.createTextNode(parts.join(" · ")));
  }
  const ol = scEl("ol");
  m.pages.forEach((p) => { const li = scEl("li"); li.append(link(scSay(p.label || p.p), p.url)); ol.append(li); });
  row("info.pages", ol);
  ov.querySelector(".sc-dlg-body").replaceChildren(dl);
  ovOpen("sc-info", !!OV.open);
}

// ---------------------------------------------------------------- the sample bar (over the project screen)
function scSbar() {
  const v = document.getElementById("mg-viewer"), on = SC.on;
  if (!v || !on) return;
  const s = scEntry(on.id), m = SC.meta[on.dir];
  let bar = document.getElementById("sc-sbar");
  if (!bar) { bar = scEl("section", "sc-sbar"); bar.id = "sc-sbar"; v.prepend(bar); }
  bar.setAttribute("aria-label", sct("view.label", { n: s.pos }));
  // the sample's head: its number and its one pair ("English → Korean"; no switch: the target is the sample's own)
  const tag = scEl("p", "sc-sb-tag");
  tag.append(scEl("b", "", sct("view.label", { n: s.pos })), document.createTextNode(" · "), scEl("span", "sc-sb-pair", scPair(s)),
    document.createTextNode(" · " + sct("view.readonly")));
  const btn = (id, cls, key, fn) => { const b = scEl("button", cls, sct(key)); b.type = "button"; b.id = id; b.addEventListener("click", fn); return b; };
  const acts = scEl("div", "sc-sb-acts");
  const other = btn("sc-sb-other", "ghost sm", "view.other", () => scChoose());
  other.setAttribute("aria-haspopup", "dialog"); other.hidden = (SC.index || []).length < 2;
  const info = btn("sc-sb-info", "ghost sm", "view.info", () => scInfo()); info.setAttribute("aria-haspopup", "dialog"); info.hidden = !m;
  acts.append(other, info, btn("sc-sb-own", "primary sm", "pop.own", () => scOwn()), btn("sc-sb-close", "ghost sm", "view.closeSample", () => scLeave()));
  const attr = scEl("p", "sc-sb-attr", m && m.attribution ? scSay(m.attribution.short) : "");
  const ph = scEl("p", "sc-sb-ph", sct("view.placeholder")); ph.hidden = !(m && m.made && m.made.placeholder);
  bar.replaceChildren(tag, acts, attr, ph);
}

// ---------------------------------------------------------------- open / leave
// the page is ready for a sample once GET /api/info is in (the languages, the fonts) and, signed in, the account's page
// has loaded (app.js appStart / appRest call scReady): opening earlier would leave the account's list half loaded
SC.boot = new Promise((res) => { SC.bootRes = res; });
function scReady() {
  if (SC.booted) return;
  SC.booted = true; SC.bootRes();
}
async function scOpen(id) {
  const ticket = ++SC.opening;
  await scLoad();
  const s = scEntry(id);
  if (!s) return false;
  // its files come in while the page gets ready (GET /api/info): only the opening waits for it
  const meta = scMeta(s);
  const file = (s.dir + "/" + s.lang) in SC.lines ? null : scLinesFile(s);
  file?.catch(() => {});   // (read below, or not at all when the meta is refused)
  await SC.boot;
  const m = await meta;
  if (ticket !== SC.opening) return false;   // a newer open (or a leave) since
  if (!m) { if (typeof toast === "function") toast(tLater(sct, "view.error"), true); return false; }
  const L = await scLines(s, m, file);
  if (ticket !== SC.opening) return false;
  if (!SC.on) {
    // the person's own project: its unsaved lines are asked about, its place kept for the way back
    if (typeof MG !== "undefined" && MG.job && kpAll()) { await window.kcSave?.(); if (ticket !== SC.opening) return false; }
    if (typeof MG !== "undefined" && MG.job && kpLost() && !confirm(kpLeaveWords())) return false;
    SC.back = { id: typeof MG !== "undefined" && MG.job && !MG.job.sample ? MG.job.id : null, page: MG.page, view: MG.view, how: MG.viewHow, boxes: !!MG.boxes,
      nc: !!document.querySelector(".mg-wrap.nc-on") };
  }
  scPopClose(false);
  for (const box of ["sc-choose", "sc-info"]) if (OV.open === box) ovClose(box, false);
  // the finder of the person's own project closes (web/find.js: on a sample it would find words, but change nothing)
  if (typeof FD !== "undefined" && FD.open && typeof fdClose === "function") fdClose(false);
  SC.on = { id: s.id, dir: s.dir, lang: s.lang };
  document.body.classList.add("sc-mode");
  window.mgSampleShow(scJob(s, m, L));
  if (document.querySelector(".mg-wrap.nc-on")) window.ncShow?.(false);   // ("Add a project" over the screen: the sample in sight; back after)
  scSbar();
  const v = document.getElementById("mg-viewer");
  if (v) v.scrollIntoView({ block: "start" });
  const h = document.getElementById("mg-title-view"); if (h) { h.tabIndex = -1; h.focus({ preventScroll: true }); }
  return true;
}
/** back to the person's own page: their project as it was (signed in, your own PC), or the sign-in box (signed out) */
function scLeave(restore = true) {
  SC.opening++;
  if (!SC.on) return;
  scPopClose(false);
  for (const box of ["sc-choose", "sc-info"]) if (OV.open === box) ovClose(box, false);
  SC.on = null;
  const back = SC.back; SC.back = null;
  document.body.classList.remove("sc-mode");
  document.getElementById("sc-sbar")?.remove();
  window.mgSampleEnd?.(restore ? back : null);
  if (scSignedOut()) setTimeout(() => document.getElementById("si-email")?.focus(), 0);
}
/** "Translate your own pages →": signed out, the sign-in box; signed in or on your own PC, a new project */
function scOwn() {
  const out = scSignedOut();
  scLeave(!out);
  if (out) { window.siShow?.(); return; }
  if (typeof window.ncShow === "function") window.ncShow(true);
  else { const dz = document.getElementById("mg-drop"); if (dz) { dz.scrollIntoView({ block: "center" }); dz.focus({ preventScroll: true }); } }
}
/** app.js api() / apiUpload(): a request naming a sample, refused before it left (counted for the test) */
const scRefusedSeen = () => { SC.refused++; };   // (SC.refused: a guarded click never gets this far; tests/ui_showcase.js)

// ---------------------------------------------------------------- the guard
// Where it acts: the project screen a sample is shown in, and the agent's button (the agent edits the open project).
const SC_SCOPE = "#mg-viewer, #mg-reader, #agent-btn";
// The sample's own parts, never stopped: its bar and its pop-up
const SC_OWN = "#sc-sbar, #sc-pop";
// The controls that only look (turn pages, change the view or the page size, open the reader, read the source, show the
// lines elsewhere): matched on the control itself. Everything else that can be clicked, typed or pressed is stopped.
const SC_LOOK = ["#mg-prev", "#mg-next", "#mg-pageno", "#ed-jump", "#mg-view > button", "#mg-fit > button", "#mg-read", "#mg-source-toggle", "#mg-source a[href]",
  "#mg-source [data-copy-link]", "#rd-more", "#rd-m-source", "#mg-looks-left [data-left]",
  "#ln-next", "#mg-units .mg-unit", "#mg-units [data-back]", "#rd-edit", "#ed-close", "#ed-lines-btn", "#ed-lfold",
  "#mgr-close", "#mgr-prev", "#mgr-next", "#mgr-view > button", "#mgr-fit", "#mgr-full", "#mgr-keys-btn", "#mgr-keys", "#mgr-slider"];
// what counts as a control (the nearest one around the target)
const SC_ACT = "button, a[href], input, select, textarea, label, summary, [contenteditable], [draggable=\"true\"], .mg-box, "
  + "[role=button], [role=switch], [role=checkbox], [role=radio], [role=tab], [role=menuitem], [role=option], [role=slider], [role=textbox], "
  + "[tabindex]:not([tabindex=\"-1\"])";
// The rest of the page while a sample is open (the library, the header, the bottom bar, a file dropped): using it closes
// the sample first, then the action runs as usual (it is the person's own: nothing of it is refused). These only look
// or open a menu, and keep the sample:
const SC_OUT_LOOK = "#ui-lang, #theme-btn, #theme-item, #top-more, #top-menu, #sc-bar, #sc-strip, "
  + "#legal-foot a[href], #ab-why, #ab-tools, #sc-choose, #sc-info";
// the app boxes that keep the sample open (app.js ovOpen): its own and the page's About
const SC_BOXES = ["sc-choose", "sc-info", "about", "ab-box", "why-box"];
function scOutside(t) {
  if (!SC.on || (typeof OV !== "undefined" && OV.open) || !t || !t.closest) return false;
  if (t.closest(SC_SCOPE) || t.closest(SC_OWN)) return false;
  const el = t.closest(SC_ACT);
  return !!el && !el.closest(SC_OUT_LOOK);
}
/** app.js ovOpen: an app box opens; the pop-up goes; a box of the person's own closes the sample first */
function scOvOpen(id) {
  scPopClose(false);
  if (SC.on && !SC_BOXES.includes(id)) scLeave(true);
}
// a field a line's words are in: read and selected, never typed in (a number field, a line's letter size, is a control:
// choosing it already says why, as a menu does)
const scField = (el) => !!el && (el.tagName === "TEXTAREA" || el.isContentEditable
  || (el.tagName === "INPUT" && !/^(checkbox|radio|button|submit|reset|range|color|file|image|number)$/i.test(el.type || "")));
const scNum = (el) => !!el && el.tagName === "INPUT" && /^number$/i.test(el.type || "");
const scPicker = (el) => !!el && (el.tagName === "SELECT" || scNum(el));
const scLook = (el) => !!el && SC_LOOK.some((sel) => el.matches(sel));
const scNative = (el) => /^(BUTTON|A|INPUT|SELECT|TEXTAREA|SUMMARY|LABEL)$/.test(el.tagName);
/** the screen part and the control a target is in, or null outside the guard's reach */
function scHit(t) {
  if (!t || !t.closest || t.closest(SC_OWN)) return null;
  const root = t.closest(SC_SCOPE);
  if (!root) return null;
  const el = t.closest(SC_ACT);
  return { root, el: el && root.contains(el) ? el : null };
}
const scActive = () => !!SC.on && !(typeof OV !== "undefined" && OV.open);
function scStop(e) { e.preventDefault(); e.stopImmediatePropagation(); }
/** a box of the page chosen as the editor chooses it (its outline, its row in the lines), without the editor's card */
function scSelect(id) {
  const key = String(id);
  document.querySelectorAll("#mg-stage .mg-box").forEach((b) => {
    const on = b.dataset.u === key;
    b.classList.toggle("rd-sel", on);
    if (on) b.setAttribute("aria-current", "true"); else b.removeAttribute("aria-current");
  });
  const rows = [...document.querySelectorAll("#mg-units .mg-unit")], row = rows.find((r) => r.dataset.u === key);
  rows.forEach((r) => r.classList.toggle("sel", r === row));
  // its row in sight inside the lines list only (the page itself stays where the person clicked)
  let box = row?.parentElement;
  while (box && box !== document.body && !(box.scrollHeight > box.clientHeight + 1 && /auto|scroll/.test(getComputedStyle(box).overflowY))) box = box.parentElement;
  if (row && box && box !== document.body) {
    const r = row.getBoundingClientRect(), c = box.getBoundingClientRect();
    if (r.top < c.top) box.scrollTop -= c.top - r.top;
    else if (r.bottom > c.bottom) box.scrollTop += r.bottom - c.bottom;
  }
}
function scDeny(e, anchor) {
  scStop(e);
  const box = anchor?.closest?.(".mg-box");
  if (box) scSelect(Number(box.dataset.u));
  scPopShow(anchor && anchor.getClientRects().length ? anchor : document.getElementById("mg-stage") || document.body);
}
function scGuardPointer(e) {
  if (!scActive()) return;
  const h = scHit(e.target);
  if (!h) return;
  if (h.el && (scLook(h.el) || scField(h.el))) return;
  if (!h.el && e.target.closest("#mgr-stage")) return;   // the reader's page: its bars and swipes
  if (!h.el && !e.target.closest("#mg-stage")) return;   // a plain part of the screen
  scStop(e);   // no drag starts (a box, a frame, a drawing); the click that follows says why
}
function scGuardClick(e) {
  if (!SC.on) return;
  if (SC.pop && !e.target.closest?.("#sc-pop")) scPopClose(false);
  if (scOutside(e.target)) { scLeave(true); return; }   // (the click goes on to its own handler)
  if (!scActive()) return;
  const h = scHit(e.target);
  if (!h) return;
  if (h.el && (scLook(h.el) || scField(h.el))) return;
  if (scBoxOf(e.target)) return;   // a box in ✎ Edit mode: its line chosen (web/reader.js edPick), a look
  if (!h.el) return;
  scDeny(e, h.el);
}
// a box on the page itself (not a button inside one): choosing it only looks
const scBoxOf = (t) => { const b = t?.closest?.("#mg-stage .mg-box"); return b && !t.closest("button") ? b : null; };
function scGuardDbl(e) {
  if (!scActive()) return;
  const h = scHit(e.target);
  if (!h || (h.el && (scLook(h.el) || scField(h.el)))) return;
  if (scBoxOf(e.target)) { scStop(e); return; }   // (its two clicks chose it twice: nothing to refuse)
  if (h.el || e.target.closest("#mg-title-view, #mg-stage")) scDeny(e, h.el || e.target);
  else scStop(e);
}
// keys that only look or belong to the browser (with Ctrl / ⌘): copy, select all, reload, print, zoom, tabs
const SC_MOD_OK = new Set(["c", "a", "r", "p", "l", "t", "w", "n", "0", "+", "-", "=", "_", "tab", "pageup", "pagedown", "home", "end",
  "arrowleft", "arrowright", "arrowup", "arrowdown", "shift", "control", "meta", "alt"]);
const SC_NAV = new Set(["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "PageUp", "PageDown", "Home", "End"]);
function scGuardKey(e) {
  if (!SC.on) return;
  if (SC.pop) { scPopKey(e); return; }
  if (!scActive()) return;
  const t = e.target, k = e.key || "", low = k.toLowerCase();
  if (t.closest?.("#sc-sbar") && scOwnKey(e)) return;   // its own buttons: Tab, Enter, Space, Esc, arrows; app keys as anywhere
  if (["Shift", "Control", "Alt", "Meta", "AltGraph", "CapsLock", "Tab", "Escape", "Dead", "Unidentified", "Process"].includes(k)) return;
  if (/^F[0-9]{1,2}$/.test(k)) return;
  const inScope = !!t.closest?.(SC_SCOPE);
  // Alt + arrows on a cover of the person's own list moves it (app.js ordStep): theirs, so the sample is closed first
  if (!inScope && e.altKey && k.startsWith("Arrow") && t.closest?.("#mg-jobs") && scOutside(t)) { scLeave(true); return; }
  if ((scField(t) || scNum(t)) && !inScope) return;   // the person's own fields (the library, a new project's name)
  const deny = () => scDeny(e, inScope ? t : document.getElementById("mg-stage"));
  if (e.ctrlKey || e.metaKey) {
    if (e.altKey) return deny();
    if (low === "f") { e.stopImmediatePropagation(); return; }   // the browser's own find (not the project's find and replace)
    if (SC_MOD_OK.has(low)) return;
    return deny();   // undo, redo, save, paste, cut …
  }
  if (e.altKey) {
    if (e.code === "KeyR" || low === "r" || e.code === "KeyE" || low === "e" || k.startsWith("Arrow")) return;   // the reader, ✎ Edit mode (a look); the browser's back and forward
    return deny();   // every other Alt shortcut
  }
  if (scField(t) && scLook(t)) return;   // (the page number's field: a page turn)
  if (scField(t)) {   // a line's words: read, never typed
    if (k.length === 1 || k === "Backspace" || k === "Delete" || k === "Enter") return deny();
    return;
  }
  if (inScope && scPicker(t)) return deny();
  // Enter or Space on a box: its line chosen (a look); its other keys (the arrows move a text) stay refused
  if (inScope && (k === "Enter" || k === " ") && !e.ctrlKey && !e.metaKey && !e.altKey && scBoxOf(t) === t) return;
  const h = inScope ? scHit(t) : null;
  if (h?.el && !scLook(h.el) && !scNative(h.el) && (k === "Enter" || k === " " || SC_NAV.has(k) || k === "Delete" || k === "Backspace")) return deny();
  if (k === "Delete" || k === "Backspace") return deny();
  // the reader's one-key settings that are saved with the project: the page turning (D) and the strip (S)
  if (typeof MGR !== "undefined" && MGR.open && (low === "d" || low === "s") && !(typeof mgrSingleKeys === "function" && !mgrSingleKeys())) return deny();
}
function scGuardEdit(e) {   // typing (any kind: a key, an input method, the clipboard, a drop) in the screen's fields
  if (!scActive()) return;
  const h = scHit(e.target);
  if (!h || (h.el && scLook(h.el))) return;
  if (e.type === "input" || e.type === "change") { e.stopImmediatePropagation(); return; }   // no handler sees a change
  if (e.type === "compositionstart") { e.target.blur?.(); scPopShow(e.target); return; }
  scDeny(e, h.el || e.target);
}
function scGuardDrag(e) {
  if (e.type === "drop" && SC.on && !(typeof OV !== "undefined" && OV.open) && !scHit(e.target)) { scLeave(true); return; }   // pages dropped on the library: theirs
  if (!scActive()) return;
  if (scHit(e.target)) scStop(e);
}
function scGuardSubmit(e) { if (scActive() && scHit(e.target)) scStop(e); }
(function scGuardStart() {
  const w = window, cap = { capture: true };
  w.addEventListener("pointerdown", scGuardPointer, cap);
  w.addEventListener("mousedown", scGuardPointer, cap);
  w.addEventListener("click", scGuardClick, cap);
  w.addEventListener("auxclick", scGuardClick, cap);
  w.addEventListener("dblclick", scGuardDbl, cap);
  w.addEventListener("keydown", scGuardKey, cap);
  for (const k of ["beforeinput", "paste", "cut", "input", "change", "compositionstart"]) w.addEventListener(k, scGuardEdit, cap);
  for (const k of ["dragstart", "drop"]) w.addEventListener(k, scGuardDrag, cap);
  w.addEventListener("submit", scGuardSubmit, cap);
})();

// ---------------------------------------------------------------- the pop-up
function scPopBuild() {
  let p = document.getElementById("sc-pop");
  if (p) return p;
  p = scEl("div", "sc-pop"); p.id = "sc-pop"; p.hidden = true;
  p.setAttribute("role", "dialog"); p.setAttribute("aria-labelledby", "sc-pop-h"); p.setAttribute("aria-describedby", "sc-pop-t");
  const h = scEl("h3", "sc-pop-h"); h.id = "sc-pop-h";
  const tx = scEl("p", "sc-pop-t"); tx.id = "sc-pop-t";
  const own = scEl("button", "primary sm sc-pop-own"); own.type = "button"; own.id = "sc-pop-own";
  own.addEventListener("click", () => { scPopClose(false); scOwn(); });
  const ok = scEl("button", "ghost sm sc-pop-ok"); ok.type = "button"; ok.id = "sc-pop-ok";
  ok.addEventListener("click", () => scPopClose(true));
  const row = scEl("div", "sc-pop-row"); row.append(own, ok);
  p.append(h, tx, row);
  document.body.append(p);
  return p;
}
function scPopShow(anchor) {
  const p = scPopBuild();
  p.querySelector("#sc-pop-h").textContent = sct("pop.title");
  p.querySelector("#sc-pop-t").textContent = sct("pop.text");
  p.querySelector("#sc-pop-own").textContent = sct("pop.own");
  p.querySelector("#sc-pop-ok").textContent = sct("pop.ok");
  p.hidden = false;
  SC.pop = { anchor };
  scPopPlace();
  p.querySelector("#sc-pop-ok").focus({ preventScroll: true });
}
/** next to what was clicked: under it, else over it, inside the window */
function scPopPlace() {
  const p = document.getElementById("sc-pop"), a = SC.pop?.anchor;
  if (!p || p.hidden) return;
  const r = a && a.getClientRects().length ? a.getBoundingClientRect() : { left: innerWidth / 2, right: innerWidth / 2, top: innerHeight / 3, bottom: innerHeight / 3, width: 0 };
  const pw = p.offsetWidth, ph = p.offsetHeight, m = 8;
  let x = r.left + r.width / 2 - pw / 2, y = r.bottom + m;
  if (y + ph > innerHeight - m) y = r.top - ph - m;
  if (y < m) y = Math.max(m, Math.min(innerHeight - ph - m, r.top + m));
  x = Math.max(m, Math.min(innerWidth - pw - m, x));
  p.style.setProperty("left", Math.round(x) + "px");
  p.style.setProperty("top", Math.round(y) + "px");
}
function scPopClose(focusBack) {
  const p = document.getElementById("sc-pop");
  const a = SC.pop?.anchor; SC.pop = null;
  if (!p || p.hidden) return;
  const had = p.contains(document.activeElement);
  p.hidden = true;
  if (had) document.activeElement.blur();   // (no key goes to a hidden pop-up)
  if (!focusBack || !a || !document.contains(a) || !a.getClientRects().length) return;
  // a page box is hidden from screen readers (aria-hidden): its line's row takes the focus, else (no row, or the rows
  // folded away: ✎ Edit mode's lines column in Side by side) the page
  let to = a;
  if (a.closest('[aria-hidden="true"]') || a.matches(".mg-box")) {
    const row = document.querySelector(`#mg-units .mg-unit[data-u="${a.closest(".mg-box")?.dataset.u}"]`);
    to = row?.getClientRects().length ? row : document.getElementById("mg-stage");
    if (to && !to.hasAttribute("tabindex")) to.tabIndex = -1;
  }
  to?.focus?.({ preventScroll: true });
}
/** the keys a sample's own buttons (its bar, the pop-up) take: Tab, Enter, Space, Esc, the arrows, without Ctrl / Alt / ⌘ */
const scOwnKey = (e) => !e.ctrlKey && !e.metaKey && !e.altKey
  && ["Tab", "Enter", " ", "Escape", "ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(e.key);
function scPopKey(e) {
  const p = document.getElementById("sc-pop");
  if (!p || p.hidden) { SC.pop = null; return; }
  if (e.key === "Escape") { e.preventDefault(); e.stopImmediatePropagation(); scPopClose(true); return; }
  if (e.key === "Tab") {
    const f = [...p.querySelectorAll("button")], i = f.indexOf(document.activeElement);
    e.preventDefault(); e.stopImmediatePropagation();
    f[(i + (e.shiftKey ? -1 : 1) + f.length) % f.length].focus();
    return;
  }
  if (!p.contains(e.target)) { e.preventDefault(); e.stopImmediatePropagation(); p.querySelector("#sc-pop-ok").focus(); return; }
  if (scOwnKey(e)) return;   // its two buttons
  if ((e.ctrlKey || e.metaKey) && !e.altKey && (e.key || "").toLowerCase() === "f") { e.stopImmediatePropagation(); return; }   // the browser's find
  e.preventDefault(); e.stopImmediatePropagation();   // every app key (undo, Alt + E, …): nothing runs from here
}
window.addEventListener("resize", () => scPopPlace());
window.addEventListener("scroll", () => scPopPlace(), { passive: true, capture: true });

// 🌐 a new page language (app.js uiRelang)
function scRelang() {
  scBar(); scStrip();
  document.querySelectorAll("#mg-jobs .sc-shelf").forEach((li) => scShelf(li.parentElement));
  if (SC.on) {
    const s = scEntry(SC.on.id), m = SC.meta[SC.on.dir];   // (the sample and its target stay as they are: only the words change)
    if (s && typeof MG !== "undefined" && MG.job?.sample) { MG.job.title = scTitle(s, m); window.mgRelang?.(); }
    scSbar();
  }
  if (SC.pop) scPopShow(SC.pop.anchor);
  for (const id of ["sc-choose", "sc-info"]) if (OV.open === id) { if (id === "sc-info") { ovClose(id, false); scInfo(); } else { ovClose(id, false); scChoose(); } }
}

// ?sample=<id> (the landing pages' cards, "s3-ko"): an id of index.json opens that sample once the page is ready; an
// older link to a folder (?sample=3 or s3) opens that folder's first sample; anything else nothing
(function scStart() {
  let q = "";
  try {
    const u = new URL(location.href);
    q = u.searchParams.get("sample") || "";
    if (u.searchParams.has("sample")) { u.searchParams.delete("sample"); history.replaceState(history.state, "", u.pathname + u.search + u.hash); }
  } catch (e) { /* no address to read */ }
  const dir = /^[1-9][0-9]{0,2}$/.test(q) ? "s" + q : SC_DIR.test(q) ? q : "";
  scLoad().then(() => {
    const s = SC_ID.test(q) ? scEntry(q) : dir ? (SC.index || []).find((x) => x.dir === dir) : null;
    if (s) scOpen(s.id);
  });
})();
window.scShelf = scShelf;
window.scRelang = scRelang;
window.scOpen = scOpen;
window.scLeave = scLeave;
window.scReady = scReady;
window.scRefusedSeen = scRefusedSeen;
window.scWord = sct;
window.scPicUrl = scPicUrl;
window.scPopClose = scPopClose;
window.scOvOpen = scOvOpen;
