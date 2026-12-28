// SPDX-License-Identifier: AGPL-3.0-only
// The page "Cut and join webtoons" (web/en/tools/cut-join-webtoons.html, written by tools/make_guides.py). Whatever is dropped becomes
// one strip: the pictures under each other, scaled to one width. It is saved as separate pages (cut where the visitor sees a line) or
// as one long picture. Everything happens here in the browser: nothing is sent, nothing is kept.
// One picture at a time is open at full size; the page itself shows small copies, so a phone gets through a whole book.
"use strict";
(() => {
  const $ = (id) => document.getElementById(id), box = $("tl"), view = $("cj-view"), sheet = $("cj-strip"), pics = $("cj-pics"), marks = $("cj-marks"), ghost = $("cj-ghost");
  const PHONE = matchMedia("(pointer: coarse)").matches, TAP = PHONE ? "Tap" : "Click";
  const APPLE = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  const many = (n, one, more) => `${n} ${n === 1 ? one : more}`;
  const WORDS = window.TOOL_WORDS, GAP = WORDS?.gap ?? " ";       // (another language's words: words_<lang>.js, loaded before this file; GAP: what stands between two sentences)
  const SAY = {
    file: { ours: "Mr. Will", pages: "-pages", page: "-page", strip: "-strip" },   // (what a saved file is called)
    open: "Opening your pictures…", read: (i, n) => (n > 1 ? `Looking at picture ${i} of ${n}…` : "Looking for the calm places…"),
    pages: (n) => `Done: ${n} pages, cut in the calm places between the pictures.`, mine: (n) => `${many(n, "page", "pages")}.`, asTheyAre: (n) => `These are your own ${n} pages, one picture each.`,
    added: (n) => `Cut added: ${n} pages now. Undo takes it back.`, taken: (n) => `Cut taken out: ${many(n, "page", "pages")} now. Undo puts it back.`,
    long: (l) => (l.length === 1 ? ` Page ${l[0]} is longer, because there is no calm place in it.` : " Some pages are longer, because there is no calm place in them."),
    single: "This is one page already. Add more pages to join them into one strip.", noCalm: `We found no calm place to cut here. ${TAP} the strip where you want a cut.`,
    strip: (n) => `Done: ${n} pictures in one long strip.`, alone: "This is one picture. Add more pictures to join them.", parts: (n) => ` It is very long, so you get it in ${n} parts.`,
    next: "Got it. That comes next, at the end of your strip.",
    pagesHint: `${TAP} the strip to add a cut. Drag a line by its handle to move it, or take it out with ×.`, stripHint: "Wrong order? Drag a picture by its handle. With × you leave it out.",
    make: (i, n) => (n > 1 ? `Making picture ${i} of ${n}…` : "Making your picture…"), pack: "Putting them together…", ready: "Ready. Tap “Save” once more.",
    savedZip: (n) => `Your ${n} pictures are in one ZIP file. Look in your downloads.`, savedOne: "Your picture is saved. Look in your downloads.",
    notPic: "This did not open as a picture. JPG, PNG, WebP, ZIP and CBZ files work best. For a folder, open it and choose the pictures inside.",
    book: "This kind of book does not open here. Pictures, ZIP and CBZ files do.", locked: "This file has a password. Please open it on your device first, then choose the pictures.",
    empty: "There are no pictures in this file.", torn: "This file is not complete. Please try to get it once more.", big: "This picture is too big for this device. A computer may manage it.",
    short: (l, all) => (all < 2 ? "A part of this picture is missing in the file." : l.length === 1 ? `A part of picture ${l[0]} is missing in the file.` : `Parts of ${l.length} pictures are missing in their files. The first of them is picture ${l[0]}.`),
    left: (n) => `${many(n, "file", "files")} did not open as a picture and ${n === 1 ? "was" : "were"} left out.`, some: (n) => `That is a lot of pictures. Here are the first ${n}.`,
    net: "This did not load. Please check your connection and try again.", fail: "That did not work on this device. Fewer pictures at a time may help.", kept: " Your strip is still here.",
    gone: "One of your pictures did not open again. If it was moved or deleted, please choose your pictures once more.", auto: " Your own cuts are gone. Undo brings them back.",
    save: { pages: "Save the pages", page: "Save the page", strip: "Save the strip" },
    down: (n) => `${n} percent down the strip`, cutAt: (i) => `Cut between page ${i} and page ${i + 1}`, cutOut: (i) => `Take out the cut after page ${i}`,
    picAt: (i, n) => `Picture ${i} of ${n}: move it with the up and down arrows`, picOut: (i) => `Leave out picture ${i}`,
    ...WORDS?.cut,
  };
  // quiet limits: pictures in one go, points of one picture, bytes of one picture and of all pictures in a ZIP, the strip's width, one saved picture (points, rows)
  const MAX = { pics: 500, one: PHONE ? 50e6 : 120e6, bytes: 120e6, all: 3e9, wide: PHONE ? 2400 : 6000, area: PHONE ? 16.7e6 : 100e6, rows: PHONE ? 16000 : 30000 };
  const SIZE = { short: [0.5, 1.1, 1.6], book: [0.8, 1.5, 2.2], long: [1.6, 3, 4.5] };   // a page's height, times its width: at least, best, at most
  const PIC = /\.(jpe?g|png|webp|gif|bmp|avif|heic)$/i, SAME = /\.(png|gif|bmp)$/i, sorted = new Intl.Collator("en", { numeric: true, sensitivity: "base" });

  // the strip: its pictures in order {name, get, w, h, H: rows in the strip, calm, tone, tiles}, its cuts {p: picture, y: row in it}.
  // These two lists are never changed, only replaced, so a step back is the list from before
  let strip = [], cuts = [], mode = "pages", size = "book", own = false, W = 0, name = "webtoon";
  let total = 0, runs = [], gaps = [], laid = null, shown = null, undo = [], last = "", busy = false, ready = null, held = null, drag = null;

  // ---------------------------------------------------------------- opening files
  const why = (say) => Object.assign(new Error(say), { say });
  async function unzip(f, room) {
    const n = Math.min(f.size, 65557), t = new DataView(await f.slice(f.size - n).arrayBuffer()); let e = n - 22;
    while (e >= 0 && t.getUint32(e, true) !== 0x06054b50) e--;
    const long = e < 0 ? 0 : t.getUint32(e + 12, true), from = e < 0 ? 0 : t.getUint32(e + 16, true);
    if (e < 0 || long > 16e6 || from + long > f.size) throw why(from === 0xffffffff ? SAY.big : SAY.torn);
    const v = new DataView(await f.slice(from, from + long).arrayBuffer()), out = [], utf = new TextDecoder(); let locked = false, left = 0;
    for (let p = 0, k = 0; p + 46 <= long && v.getUint32(p, true) === 0x02014b50 && k < 20000; k++) {
      const u2 = (o) => v.getUint16(p + o, true), u4 = (o) => v.getUint32(p + o, true), end = p + 46 + u2(28); if (end > long) break;
      const path = utf.decode(new Uint8Array(v.buffer, p + 46, u2(28))), x = { how: u2(10), packed: u4(20), full: u4(24), at: u4(42) }, shut = u2(8) & 1;
      p = end + u2(30) + u2(32);
      if (!PIC.test(path) || /__MACOSX|(^|\/)\.[^/]*$/.test(path)) continue;
      if (shut) { locked = true; continue; }
      if ((x.how !== 0 && x.how !== 8) || x.full > MAX.bytes || (room.left -= x.full) < 0) { left++; continue; }
      out.push({ name: path, get: () => unpack(f, x), same: SAME.test(path) });
    }
    if (!out.length) throw why(locked ? SAY.locked : SAY.empty);
    return { list: out.sort((a, b) => sorted.compare(a.name, b.name)), left };
  }
  async function unpack(f, x) {
    const h = new DataView(await f.slice(x.at, x.at + 30).arrayBuffer()); if (h.byteLength < 30 || h.getUint32(0, true) !== 0x04034b50) throw new Error("torn");
    const at = x.at + 30 + h.getUint16(26, true) + h.getUint16(28, true), part = f.slice(at, at + x.packed);
    if (!x.how) return part;
    const r = part.stream().pipeThrough(new DecompressionStream("deflate-raw")).getReader(), got = []; let n = 0;
    for (;;) { const { done, value } = await r.read(); if (done) break; n += value.length; if (n > x.full) { r.cancel().catch(() => {}); throw new Error("more than it says"); } got.push(value); }
    return new Blob(got);
  }
  // files -> the pictures in them, in the order of their names
  async function collect(files) {
    const room = { left: MAX.all }, list = []; let left = 0, said = "", zip = "";
    for (const f of [...files].sort((a, b) => sorted.compare(a.name, b.name))) {
      let head; try { head = new Uint8Array(await f.slice(0, 6).arrayBuffer()); } catch (e) { left++; continue; }   // a folder
      const sign = String.fromCharCode(...head);
      if (sign.startsWith("PK")) { try { const z = await unzip(f, room); list.push(...z.list); left += z.left; zip = zip || f.name; } catch (e) { said = e.say || SAY.torn; } }
      else if (/^(%PDF|Rar!|7z)/.test(sign)) said = SAY.book;
      else if (f.type.startsWith("image/") || PIC.test(f.name)) list.push({ name: f.name, get: async () => f, same: /^image\/(png|gif|bmp)$/.test(f.type) || SAME.test(f.name) });
      else left++;
    }
    return { list, left, said, title: zip || (list.length === 1 ? list[0].name : prefix(list)) };
  }
  // what the names have in common ("ep 1_001.jpg", "ep 1_002.jpg" -> "ep 1"), as a name a file may have
  function prefix(list) {
    const all = list.map((p) => p.name.replace(/\.[^.]*$/, "")); let s = all[0] || ""; for (const n of all) while (!n.startsWith(s)) s = s.slice(0, -1);
    return (all.every((n) => n === s) ? s : s.replace(/\d*$/, "").replace(/[\s._(-]+$/, "")) + ".";
  }
  const clean = (s) => s.replace(/\.[^.]*$/, "").replace(/[\\/:*?"<>|\u0000-\u001f\u200e\u200f\u202a-\u202e\u2066-\u2069]+/g, " ").replace(/^[\s.]+|[\s.]+$/g, "").slice(0, 60) || "webtoon";

  function asImage(blob, use) {
    const url = URL.createObjectURL(blob), i = new Image();
    return new Promise((ok, no) => { i.onload = () => ok(i); i.onerror = () => no(new Error("no picture")); i.src = url; }).then(use).finally(() => setTimeout(() => URL.revokeObjectURL(url), 1000));
  }
  /** Does the file end too early? (JPG: no end mark after the picture began; PNG: no last part; WebP: shorter than it says; as in letter.js) */
  async function torn(blob) {
    const a = new Uint8Array(await blob.slice().arrayBuffer()), n = a.length, at = (o, ...b) => b.every((x, i) => a[o + i] === x);
    if (at(0, 0x52, 0x49, 0x46, 0x46)) return new DataView(a.buffer).getUint32(4, true) + 8 > n + 1;
    const png = at(0, 0x89, 0x50), end = png ? [0x49, 0x45, 0x4e, 0x44] : [0xff, 0xd9]; let from = 0;
    if (!png) { if (!at(0, 0xff, 0xd8)) return false; for (from = 2; from + 3 < n && a[from] === 0xff && a[from + 1] !== 0xda;) from += a[from + 1] === 0xff ? 1 : 2 + a[from + 2] * 256 + a[from + 3]; }   // (two ff: a filling byte)
    for (let o = n - end.length; o >= from; o--) if (at(o, ...end)) return false;
    return png || "jpg";
  }
  const ended = (blob) => new Blob([blob, new Uint8Array([0xff, 0xd9])], { type: "image/jpeg" });   // with an end mark every browser shows the part that is there
  const measure = async (p) => asImage(await whole(p), (i) => { p.w = i.naturalWidth; p.h = i.naturalHeight; if (!p.w || !p.h) throw new Error("no size"); });   // its size, before anything is opened
  async function whole(p) {
    const b = await p.get(); p.torn = await torn(b); if (p.torn !== "jpg") return b;
    const get = p.get; p.get = async () => ended(await get()); return ended(b);
  }
  async function opened(p) {
    const blob = await p.get();
    try { const b = await createImageBitmap(blob); if (b.width === p.w && b.height === p.h) return b; b.close(); } catch (e) { /* some browsers open more kinds, and longer ones, as an <img> */ }
    return asImage(blob, async (i) => { await i.decode(); return i; });
  }
  function canvas(w, h) { const c = document.createElement("canvas"); c.width = w; c.height = h; const g = c.getContext("2d", { willReadFrequently: true }); if (!g) throw why(SAY.big); g.imageSmoothingQuality = "high"; return [c, g]; }
  const saved = (c, kind, q) => new Promise((ok, no) => c.toBlob((b) => (b ? ok(b) : no(why(SAY.big))), kind, q));

  // one picture: which of its rows are calm (one plain colour from edge to edge), how light they are, six rows as they are, and the small copies the page shows
  async function read(p) {
    const b = await opened(p), H = p.H, step = Math.max(64, Math.floor(1e6 / W)), small = Math.min(W, 640), [c, g] = canvas(W, Math.min(step, H)), k = Math.min(H - 1, Math.max(8, Math.round(W / 60))), keep = [0, 1, k, H - 1 - k, H - 2, H - 1];
    p.calm = new Uint8Array(H); p.tone = new Uint8Array(H); p.tiles = []; p.ends = [];
    try {
      for (let y = 0; y < H; y += step) {
        const n = Math.min(step, H - y); g.fillStyle = "#fff"; g.fillRect(0, 0, W, n); g.drawImage(b, 0, y * p.h / H, p.w, n * p.h / H, 0, 0, W, n);
        const d = g.getImageData(0, 0, W, n).data; if (!d[3]) throw why(SAY.big);   // a browser that gave no room for the picture
        for (let r = 0; r < n; r++) calmRow(d, r * W * 4, p, y + r);
        keep.forEach((r, i) => { r = Math.max(0, Math.min(H - 1, r)); if (r >= y && r < y + n) p.ends[i] = someOf(d, (r - y) * W * 4); });
        const [s, sg] = canvas(small, Math.max(1, Math.round(n * small / W))); sg.drawImage(c, 0, 0, W, n, 0, 0, s.width, s.height);
        p.tiles.push({ y, n, url: URL.createObjectURL(await saved(s, "image/jpeg", 0.82)) }); s.width = 0;
      }
    } finally { b.close?.(); c.width = 0; }
    if (p.torn) { let r = H; while (r && p.calm[r - 1]) r--; p.short = r < 0.985 * H; }   // (only the end mark was missing: the picture is whole)
  }
  const someOf = (d, o) => Uint8Array.from({ length: Math.min(W, 1024) }, (_, x) => { const i = o + Math.floor(x * W / Math.min(W, 1024)) * 4; return (d[i] + 2 * d[i + 1] + d[i + 2]) >> 2; });
  function calmRow(d, o, p, row) {
    let a = 255, b = 0, a1 = 255, b1 = 0, a2 = 255, b2 = 0, s = 0, q = 0; const end = o + W * 4;
    for (let i = o; i < end; i += 4) {
      const r = d[i], g = d[i + 1], u = d[i + 2]; if (r < a) a = r; if (r > b) b = r; if (g < a1) a1 = g; if (g > b1) b1 = g; if (u < a2) a2 = u; if (u > b2) b2 = u;
      if (b - a > 28 || b1 - a1 > 28 || b2 - a2 > 36) return;
      s += g; q += g * g;
    }
    const mean = s / W; if (q / W - mean * mean < 6.5) { p.calm[row] = 1; p.tone[row] = Math.round((a + b) / 4 + mean / 2); }
  }

  // ---------------------------------------------------------------- where to cut
  // the strip's calm stretches; `gaps` are those between two pictures: broad ones, or narrower ones with something tall on both sides
  // (so that two lines of words standing on plain paper stay together)
  function lay() {
    total = 0; for (const p of strip) { p.at = total; total += p.H; }
    const least = Math.max(8, W / 50), broad = W / 12, tall = W / 10; runs = [];
    let from = -1, at = 0;
    for (const p of strip) for (let y = 0; y < p.H; y++, at++) { if (p.calm[y]) { if (from < 0) from = at; } else if (from >= 0) { if (at - from >= least / 2) runs.push([from, at]); from = -1; } }
    if (from >= 0 && total - from >= least / 2) runs.push([from, total]);
    gaps = runs.filter(([a, b], i) => b - a >= broad || (b - a >= least && a - (i ? runs[i - 1][1] : 0) >= tall && (i + 1 < runs.length ? runs[i + 1][0] : total) - b >= tall)).map(([a, b]) => ({ at: middle(a, b), n: b - a }));
    laid = strip;
  }
  const place = (row) => { let p = strip[0]; for (const x of strip) { if (x.at > row) break; p = x; } return { p, y: row - p.at }; };
  const toneAt = (row) => { const { p, y } = place(row); return p.tone[y]; };
  // the middle of a calm stretch, or the place near it where its colour changes (white paper to a black scene)
  function middle(a, b) {
    const m = (a + b) >> 1; let was = toneAt(a), best = -1;
    for (let y = a + 1; y < b; y++) { const t = toneAt(y); if (Math.abs(t - was) > 12 && (best < 0 || Math.abs(y - m) < Math.abs(best - m))) best = y; was = t; }
    return best < 0 ? m : best;
  }
  function calmCuts(from, to) {
    const [least, best, most] = SIZE[size].map((k) => k * W), rest = 0.35 * W, out = []; let a = from;
    while (to - a > most) {
      let hit = null, top = -9;
      for (const g of gaps) {
        const h = g.at - a; if (h < least || to - g.at < rest) continue;
        if (h > most) { hit = hit || g; break; }                  // no calm place in time: the page is longer, never cut through a drawing
        const s = Math.min(g.n / (W / 8), 1) - Math.abs(h - best) / best; if (s > top) { top = s; hit = g; }
      }
      if (!hit) break;
      out.push(hit.at); a = hit.at;
    }
    return out;
  }
  // Are these pictures slices of one strip, cut right through its drawings? Then over most of the joins the drawing runs on: one row to the next
  // changes no more than inside a picture, while a few rows further it has moved. Real pages end there, and the next one begins with something else
  const apart = (a, b) => { let s = 0; for (let i = 0; i < a.length; i++) s += Math.abs(a[i] - b[i]); return s / a.length; };
  function runsOn({ ends: p }, { ends: q }) {
    const step = apart(p[5], q[0]), near = Math.max(apart(p[4], p[5]), apart(q[0], q[1])), moved = Math.max(apart(p[3], p[5]), apart(q[0], q[2]));
    return moved > 2 && step < 0.75 * moved && step < 1.7 * near + 0.5;
  }
  function slices(list) {
    let on = 0, all = 0; for (let i = 1; i < list.length; i++) { const p = list[i - 1], q = list[i]; if (p.calm[p.H - 1] && q.calm[0]) continue; all++; if (runsOn(p, q)) on++; }
    return on * 2 > all;
  }
  // The cuts these pictures get by themselves. One picture, or a strip that came in slices: in its calm places. Otherwise they are somebody's
  // own pages and stay as they came; only one that is longer than a page of the chosen length is cut inside, too
  function ownCuts(list) {
    const end = (p) => p.at + p.H, one = list.length < 2;
    if (one || slices(list)) { const r = calmCuts(list[0].at, end(list.at(-1))); if (one || r.length) return r; }
    return list.flatMap((p) => [p.at, ...calmCuts(p.at, end(p))]).slice(1);
  }
  const rows = () => [...new Set(cuts.filter((c) => strip.includes(c.p)).map((c) => c.p.at + c.y))].filter((r) => r > 0 && r < total).sort((a, b) => a - b);
  const pages = () => { const r = [0, ...rows(), total]; return r.slice(1).map((b, i) => [r[i], b]); };
  // a part that is longer than one picture can be on this device: in as few pieces as it takes, in calm places where there are any
  function pieces([a, b]) {
    const most = Math.min(MAX.rows, Math.floor(MAX.area / W)), out = [];
    while (b - a > most) { let at = a + most; for (const [x, y] of runs) { const m = Math.min((x + y) >> 1, a + most); if (m > a + most * 0.6 && m <= a + most && x < a + most) at = m; } out.push([a, at]); a = at; }
    out.push([a, b]); return out;
  }
  const wanted = () => (mode === "pages" ? pages() : [[0, total]]).flatMap(pieces);

  // ---------------------------------------------------------------- what stands on the page
  const say = (t) => { $("tl-say").textContent = t; };
  function show(state) { box.dataset.state = state; $("tl-start").hidden = state !== "start"; $("tl-work").hidden = state !== "work"; $("tl-done").hidden = state !== "done"; $("cj-back").hidden = !strip.length; }
  function toTop() { if (box.getBoundingClientRect().top < 64) box.scrollIntoView({ block: "start" }); }
  function sorry(t) { $("tl-sorry").textContent = t || ""; $("tl-sorry").hidden = !t; }
  function part(p, t) { $("tl-bar").value = p; if (t) $("tl-doing").textContent = t; }
  const el = (tag, cls, more) => Object.assign(document.createElement(tag), { className: cls }, more);
  const pct = (row) => row / total * 100 + "%";

  function draw() {
    if (laid !== strip) lay(); const fresh = shown !== strip; shown = strip;
    if (fresh) {
      sheet.style.aspectRatio = `${W} / ${total}`; pics.replaceChildren();
      for (const p of strip) for (const t of p.tiles) { const i = el("img", "", { src: t.url, alt: "", decoding: "async", draggable: false }); i.style.top = pct(p.at + t.y); i.style.height = `calc(${pct(t.n)} + 0.7px)`; pics.append(i); }
    }
    const pg = mode === "pages", r = rows(), list = pg ? r : strip.map((p) => p.at), f = document.createDocumentFragment();
    const no = (n) => el("span", "cj-no", { textContent: n });
    if (pg) { const first = el("div", "cj-mark"); first.style.top = 0; first.append(no(1)); f.append(first); }
    list.forEach((row, i) => {
      const m = el("div", "cj-mark " + (pg ? "cj-cut" : "cj-pic")), grip = el("button", "cj-grip", { type: "button" }), x = el("button", "cj-x", { type: "button", textContent: "×" });
      m.dataset.i = i; m.style.top = pct(row);
      if (pg) {
        grip.setAttribute("role", "slider"); grip.setAttribute("aria-orientation", "vertical"); grip.setAttribute("aria-valuemin", 0); grip.setAttribute("aria-valuemax", total); grip.setAttribute("aria-valuenow", row);
        grip.setAttribute("aria-valuetext", SAY.down(Math.round(row / total * 100))); grip.setAttribute("aria-label", SAY.cutAt(i + 1)); x.setAttribute("aria-label", SAY.cutOut(i + 1));
        m.append(el("span", "cj-line"), grip, x, no(i + 2));
      } else {
        grip.setAttribute("aria-label", SAY.picAt(i + 1, list.length)); x.setAttribute("aria-label", SAY.picOut(i + 1)); grip.append(el("b", "", { textContent: i + 1 }));
        m.append(el("span", "cj-line"), grip); if (list.length > 1) m.append(x);
      }
      f.append(m);
    });
    marks.replaceChildren(f); sheet.classList.toggle("pages", pg); ghost.hidden = true;
    $("cj-pages").setAttribute("aria-pressed", String(pg)); $("cj-one").setAttribute("aria-pressed", String(!pg));
    $("cj-add").hidden = $("cj-size-box").hidden = !pg; $("cj-size").value = size; $("tl-undo").disabled = !undo.length;
    $("tl-hint").textContent = pg ? SAY.pagesHint : strip.length > 1 ? SAY.stripHint : ""; $("tl-save").textContent = SAY.save[!pg ? "strip" : r.length ? "pages" : "page"];
    say(told(r));
  }
  function told(r) {
    if (mode !== "pages") { const n = pieces([0, total]).length; return (strip.length > 1 ? SAY.strip(strip.length) : SAY.alone) + (n > 1 ? SAY.parts(n) : ""); }
    if (own) return SAY.mine(r.length + 1);
    if (!r.length) return total > SIZE[size][2] * W ? SAY.noCalm : SAY.single;
    if (String(r) === String(strip.slice(1).map((p) => p.at))) return SAY.asTheyAre(r.length + 1);   // the cuts are where one picture ends and the next begins
    return SAY.pages(r.length + 1) + ((l) => (l.length ? SAY.long(l) : ""))(pages().map(([a, b], i) => (b - a > SIZE[size][2] * W * 1.25 ? i + 1 : 0)).filter(Boolean));
  }
  // a line to cut at is in sight: if there is none in the part of the strip that shows, the strip goes to the next one. `top`: where the view's upper edge is on the screen, or will be
  function inSight(top) {
    if (mode !== "pages") return;
    const h = Math.max(120, Math.min(view.clientHeight, innerHeight - Math.max(0, top))), k = sheet.getBoundingClientRect().height / total, from = view.scrollTop, at = rows().map((r) => sheet.offsetTop + r * k);
    if (at.length && !at.some((y) => y > from + 24 && y < from + h - 30)) view.scrollTop = (at.find((y) => y > from) ?? at[0]) - h * 0.55;
  }
  const viewTop = () => view.getBoundingClientRect().top;
  // every change goes through here: what was before is kept for a step back (one step for a row of the same small moves)
  function change(tag, what) {
    if (!tag || tag !== last) { undo.push({ strip, cuts, mode, size, own }); if (undo.length > 80) undo.shift(); }
    last = tag; ready = null; drag = null; sorry(""); what(); draw();
  }
  function back() { if (busy || !undo.length) return; const u = undo.pop(); drag = null; ({ strip, cuts, mode, size, own } = u); last = ""; ready = null; sorry(""); draw(); }
  const setCuts = (r) => { cuts = r.map(place); };
  const automatic = () => { if (laid !== strip) lay(); setCuts(ownCuts(strip)); own = false; };

  // ---------------------------------------------------------------- taking in what was chosen, dropped or pasted
  // what comes while the tool is at work waits for its turn, and the page says so; a line about the first ones stays beside the next
  let later = [], turn = 0;
  function free(said) { busy = false; if (later.length) take(later.splice(0), said || ""); }
  async function take(files, said = "") {
    if (!files.length) return;
    if (busy) { later.push(...files); return sorry(SAY.next); }
    busy = true; turn++; drag = null; const add = box.dataset.state === "done" && strip.length > 0, before = strip, was = W; sorry(""); show("work"); toTop(); part(0.02, SAY.open);
    let note = ""; const tell = (t) => sorry(said = [...new Set([said, t])].filter(Boolean).join(GAP));
    try {
      const got = await collect(files); let left = got.left, big = false; note = got.said;
      let list = got.list; const room = MAX.pics - (add ? strip.length : 0); if (list.length > room) { note = SAY.some(MAX.pics); list = list.slice(0, room); }
      const fine = [];
      for (const p of list) { try { await measure(p); if (p.w * p.h > MAX.one) { big = true; continue; } fine.push(p); } catch (e) { left++; } part(0.02 + 0.13 * (fine.length + left) / list.length); }
      const wide = add ? W : Math.min(MAX.wide, common(fine)), good = [];
      W = wide;
      for (const [i, p] of fine.entries()) {
        part(0.15 + 0.85 * i / fine.length, SAY.read(i + 1, fine.length)); p.H = p.w === W ? p.h : Math.max(1, Math.round(p.h * W / p.w));
        if (p.H * W > MAX.one * 2) { big = true; continue; }
        try { await read(p); good.push(p); } catch (e) { if (e.say === SAY.big) big = true; else left++; }
      }
      if (big) note = SAY.big; else if (left && !note) note = good.length ? SAY.left(left) : SAY.notPic;
      const first = add ? strip.length : 0, cut = good.flatMap((p, i) => (p.short ? first + i + 1 : [])); if (cut.length) note = [note, SAY.short(cut, first + good.length)].filter(Boolean).join(GAP);
      if (!good.length) { W = was; if (add) { show("done"); } else show("start"); return tell(note || SAY.notPic); }
      if (add) {
        const end = total, r = rows();                            // (cuts made by hand stay; the new part is cut by itself)
        change("", () => { if (!r.length && strip.length === 1) mode = kind(good); strip = [...strip, ...good]; if (own) { lay(); setCuts([...r, end, ...ownCuts(good)]); } else automatic(); });
      } else {
        for (const p of new Set([before, ...undo.map((u) => u.strip)].flat())) forget(p);
        name = clean(got.title); undo = []; last = ""; ready = null; size = "book"; strip = good; mode = good.length > 1 ? kind(good) : "pages"; automatic(); draw();
      }
      show("done"); tell(note); $("tl-save").focus({ preventScroll: true });
      view.scrollTop = add ? view.scrollHeight * (strip[before.length]?.at || 0) / total : 0;
      if (!add) inSight(viewTop() - box.getBoundingClientRect().top + (parseFloat(getComputedStyle(box).scrollMarginTop) || 0));
      if (!add) box.scrollIntoView({ block: "start", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
    } catch (e) { if (strip === before) W = was; show(add ? "done" : "start"); tell(e.say || SAY.fail + (strip.length ? SAY.kept : "")); } finally { free(said); }
  }
  const kind = (list) => (list.map((p) => p.H / W).sort((a, b) => a - b)[list.length >> 1] < 2.5 ? "strip" : "pages");   // pages are for joining, long strips for cutting
  // the width most pictures have; as many of one as of another: the one that makes up most of the strip
  const common = (list) => { const n = new Map(); for (const { w, h } of list) { const [k, r] = n.get(w) || [0, 0]; n.set(w, [k + 1, r + h]); } return [...n].sort(([, a], [, b]) => b[0] - a[0] || b[1] - a[1])[0]?.[0] || 0; };
  const forget = (p) => { for (const t of p.tiles || []) URL.revokeObjectURL(t.url); };

  for (const id of ["tl-file", "cj-more-file"]) $(id).addEventListener("change", (e) => { const f = [...e.target.files]; e.target.value = ""; take(f); });
  $("cj-more").addEventListener("click", () => { if (!busy) $("cj-more-file").click(); });
  addEventListener("dragover", (e) => { if ([...e.dataTransfer?.types || []].includes("Files")) { e.preventDefault(); box.classList.add("over"); } });
  addEventListener("dragleave", (e) => { if (!e.relatedTarget) box.classList.remove("over"); });
  addEventListener("drop", (e) => { box.classList.remove("over"); const f = [...e.dataTransfer?.files || []]; if (f.length) { e.preventDefault(); take(f); } });
  addEventListener("paste", (e) => { const f = [...e.clipboardData?.files || []]; if (f.length) take(f); });
  $("tl-example").addEventListener("click", async () => {
    if (busy) return;
    const my = ++turn; let b = null; sorry(""); show("work"); part(0.02, SAY.open);   // (on a slow line, too, one sees that it began)
    try { const r = await fetch("/en/tools/cut-example.webp"); if (!r.ok) throw new Error("load"); b = await r.blob(); } catch (e) { /* said below */ }
    if (my !== turn) return;                                      // the visitor's own pictures were quicker
    if (!b) { show("start"); return sorry(SAY.net); }
    take([new File([b], SAY.file.ours + ".webp", { type: "image/webp" })]);
  });
  $("tl-again").addEventListener("click", () => { if (busy) return; sorry(""); show("start"); toTop(); $("tl-file").focus({ preventScroll: true }); });
  $("cj-back").addEventListener("click", () => { if (busy) return; sorry(""); show("done"); });

  // ---------------------------------------------------------------- the choices
  $("cj-pages").addEventListener("click", () => { if (!busy && mode !== "pages") { change("", () => { mode = "pages"; }); inSight(viewTop()); } });
  $("cj-one").addEventListener("click", () => { if (!busy && mode === "pages") change("", () => { mode = "strip"; }); });
  $("cj-size").addEventListener("change", (e) => { if (busy) return void (e.target.value = size); const mine = own; change("", () => { size = e.target.value; automatic(); }); if (mine) { say(told(rows()) + SAY.auto); toTop(); } inSight(viewTop()); });
  $("tl-undo").addEventListener("click", back);
  addEventListener("click", (e) => { const a = e.target.closest?.("a[href]"); if (a && !a.download && strip.length && !a.getAttribute("href").startsWith("#")) { a.target = "_blank"; a.rel = "noopener"; } }, true);   // the strip stays
  addEventListener("keydown", (e) => { if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === "z" && box.dataset.state === "done" && undo.length) { e.preventDefault(); back(); } });

  // ---------------------------------------------------------------- cuts by hand, and the order of the pictures
  const near = () => Math.max(12, W * 0.03);                      // two cuts are never closer than this
  const rowAt = (y) => { const r = sheet.getBoundingClientRect(); return Math.round((y - r.top) / r.height * total); };
  const inRows = (px) => px * total / sheet.getBoundingClientRect().height;
  // the calm stretch within reach of a row: its middle, or the nearest row in it; no calm place there: the row itself
  function calmNear(row, reach, mid) {
    let hit = null, d = reach;
    for (const [a, b] of runs) { const x = row < a ? a - row : row > b ? row - b : 0; if (x <= d) { d = x; hit = [a, b]; if (!x) break; } if (a - row > reach) break; }
    if (!hit) return row;
    const m = middle(...hit), pad = Math.min(4, (hit[1] - hit[0]) >> 1); return mid && Math.abs(m - row) <= reach * 2 ? m : Math.min(hit[1] - pad, Math.max(hit[0] + pad, row));
  }
  function grips() { return [...marks.querySelectorAll(".cj-grip")]; }
  function focusOn(i) { const l = grips(), g = l[Math.min(i, l.length - 1)]; if (!g) return $("tl-save").focus({ preventScroll: true }); g.focus({ preventScroll: true }); g.scrollIntoView({ block: "nearest" }); }
  function addCut(row) {
    row = calmNear(Math.max(1, Math.min(total - 1, row)), Math.max(W * 0.06, inRows(16)), true); const r = rows(), at = r.findIndex((x) => Math.abs(x - row) < near());
    if (at < 0 && (row < near() || total - row < near())) return;
    if (at < 0) { change("", () => { setCuts([...r, row].sort((a, b) => a - b)); own = true; }); say(SAY.added(r.length + 2)); }
    const i = rows().findIndex((x) => Math.abs(x - row) < near()); grips()[i]?.focus({ preventScroll: true });
  }
  function drop(i) { if (mode === "pages") { change("", () => { setCuts(rows().filter((_, k) => k !== i)); own = true; }); say(SAY.taken(rows().length + 1)); } else if (strip.length > 1) change("", () => arrange(strip.filter((_, k) => k !== i))); focusOn(i); }
  function arrange(list) { strip = list; if (own) { cuts = cuts.filter((c) => list.includes(c.p)); lay(); } else automatic(); }
  function move(i, to) { const l = [...strip], [p] = l.splice(i, 1); l.splice(to, 0, p); change("order", () => arrange(l)); }

  $("cj-add").addEventListener("click", () => {
    if (busy || mode !== "pages") return; const v = view.getBoundingClientRect(); let row = rowAt((Math.max(v.top, 0) + Math.min(v.bottom, innerHeight)) / 2);
    row = Math.max(near(), Math.min(total - near(), row)); const r = rows();
    if (r.some((x) => Math.abs(x - calmNear(row, W * 0.06, true)) < near())) { const [a, b] = pages().find(([x, y]) => y > row) || [0, total]; row = (a + b) >> 1; }   // one stands there already: the page's middle
    addCut(row);
  });
  sheet.addEventListener("click", (e) => { if (mode === "pages" && !busy && !e.target.closest(".cj-mark")) addCut(rowAt(e.clientY)); });
  sheet.addEventListener("pointermove", (e) => {
    const on = !PHONE && mode === "pages" && !drag && !busy && e.pointerType === "mouse" && !e.target.closest(".cj-mark"); ghost.hidden = !on;
    if (on) ghost.style.top = pct(calmNear(rowAt(e.clientY), Math.max(W * 0.06, inRows(16)), true));
  });
  sheet.addEventListener("pointerleave", () => { ghost.hidden = true; });
  marks.addEventListener("click", (e) => { const x = e.target.closest(".cj-x"); if (x && !busy) drop(+x.parentNode.dataset.i); });
  marks.addEventListener("keydown", (e) => {
    const g = e.target.closest(".cj-grip"); if (!g || busy) return;
    const i = +g.parentNode.dataset.i, way = { ArrowUp: -1, ArrowDown: 1, PageUp: -10, PageDown: 10, Home: -Infinity, End: Infinity }[e.key];
    if (e.key === "Delete" || e.key === "Backspace") { e.preventDefault(); return drop(i); }
    if (!way) return;
    e.preventDefault();
    if (mode === "pages") { const r = rows(), to = limit(r, i, r[i] + way * (e.shiftKey ? 1 : Math.max(1, Math.round(W / 100)))); if (to !== r[i]) change("cut" + i, () => { r[i] = to; setCuts(r); own = true; }); focusOn(i); }
    else { const to = Math.max(0, Math.min(strip.length - 1, i + (Math.abs(way) > 10 ? way : Math.sign(way)))); if (to !== i) move(i, to); focusOn(to); }
  });
  const limit = (r, i, row) => Math.max((i ? r[i - 1] : 0) + Math.ceil(near()), Math.min((i + 1 < r.length ? r[i + 1] : total) - Math.ceil(near()), Math.round(row)));

  marks.addEventListener("pointerdown", (e) => {
    const g = e.target.closest(".cj-grip, .cj-line"); if (!g || busy || drag || !e.isPrimary || e.button) return;
    if (g.className === "cj-line" && (mode !== "pages" || e.pointerType !== "mouse")) return;   // a finger scrolls there; it moves a line by its handle
    const m = g.parentNode, i = +m.dataset.i, r = rows(), row = mode === "pages" ? r[i] : strip[i].at;
    e.preventDefault(); g.setPointerCapture(e.pointerId); if (g.className === "cj-grip") g.focus({ preventScroll: true });
    drag = { m, i, r, row, grab: rowAt(e.clientY) - row, y: e.clientY, y0: e.clientY, on: false, to: null }; requestAnimationFrame(slide);
  });
  marks.addEventListener("pointermove", (e) => { if (drag && e.isPrimary) { drag.y = e.clientY; if (Math.abs(drag.y - drag.y0) > 3) drag.on = true; follow(); } });
  function follow() {
    if (!drag?.on) return;
    const at = rowAt(drag.y) - drag.grab; drag.m.classList.add("held");
    if (mode === "pages") { drag.to = limit(drag.r, drag.i, calmNear(at, inRows(12), false)); drag.m.style.top = pct(drag.to); return; }
    const k = strip.findIndex((p) => rowAt(drag.y) < p.at + p.H / 2); drag.to = k < 0 ? strip.length : k;
    drag.m.style.top = pct(Math.max(0, Math.min(total, at))); ghost.hidden = false; ghost.style.top = pct(drag.to === strip.length ? total : strip[drag.to].at);
  }
  // held near the upper or lower edge, the strip goes on by itself; with a picture faster and faster, so that a long book is crossed in seconds
  function slide(now) {
    if (!drag) return;
    const gone = Math.min(50, now - (drag.now || now - 16)); drag.now = now;
    const v = view.getBoundingClientRect(), top = Math.max(v.top, 0) + 50, low = Math.min(v.bottom, innerHeight) - 50, by = drag.y < top ? drag.y - top : drag.y > low ? drag.y - low : 0;
    if (by && drag.on) { drag.long = (drag.long || 0) + gone; view.scrollTop += Math.max(-24, Math.min(24, by / 2)) * gone / 16 * (mode === "pages" ? 1 : Math.min(4, 1 + drag.long / 1200)); follow(); } else drag.long = 0;
    requestAnimationFrame(slide);
  }
  function done(keep) {
    const d = drag; if (!d) return; drag = null; ghost.hidden = true;
    if (keep && d.on && mode === "pages" && d.to !== d.row) { change("", () => { d.r[d.i] = d.to; setCuts(d.r); own = true; }); return grips()[d.i]?.focus({ preventScroll: true }); }
    if (keep && d.on && mode !== "pages") { const to = d.to > d.i ? d.to - 1 : d.to; if (to !== d.i) { move(d.i, to); last = ""; return focusOn(to); } }
    if (d.on) draw();
  }
  marks.addEventListener("pointerup", (e) => { if (e.isPrimary) done(true); });
  marks.addEventListener("pointercancel", () => done(false));

  // ---------------------------------------------------------------- saving
  // rows a to b of the strip at full size; the picture last opened stays open for the next page
  async function cutOut([a, b]) {
    const [c, g] = canvas(W, b - a); g.fillStyle = "#fff"; g.fillRect(0, 0, W, b - a);
    for (const p of strip) {
      const y = Math.max(a, p.at), n = Math.min(b, p.at + p.H) - y; if (n <= 0) continue;
      if (held?.p !== p) { letGo(); try { held = { p, b: await opened(p) }; } catch (e) { throw e.say ? e : why(SAY.gone); } }
      g.drawImage(held.b, 0, (y - p.at) * p.h / p.H, p.w, n * p.h / p.H, 0, y - a, W, n);
    }
    if (!g.getImageData(W - 1, b - a - 1, 1, 1).data[3]) throw why(SAY.big);
    return c;
  }
  const letGo = () => { held?.b.close?.(); held = null; };
  const CRC = (() => { const a = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; a[n] = c >>> 0; } return a; })();
  // a ZIP of files as they are (the way of zipStore in web/cloud.js)
  async function zip(files) {
    const parts = [], dir = [], d = new Date(), time = (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1), date = ((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate();
    const rec = (n, l) => { const v = new DataView(new ArrayBuffer(n)); for (const [o, x, s] of l) s === 4 ? v.setUint32(o, x, true) : v.setUint16(o, x, true); return v; }; let off = 0, len = 0;
    for (const f of files) {
      const b = new Uint8Array(await f.arrayBuffer()), nm = new TextEncoder().encode(f.name), n = b.length; let c = 0xffffffff; for (let i = 0; i < n; i++) c = CRC[(c ^ b[i]) & 255] ^ (c >>> 8); c = (c ^ 0xffffffff) >>> 0;
      parts.push(rec(30, [[0, 0x04034b50, 4], [4, 20, 2], [6, 0x0800, 2], [10, time, 2], [12, date, 2], [14, c, 4], [18, n, 4], [22, n, 4], [26, nm.length, 2]]), nm, f);
      dir.push(rec(46, [[0, 0x02014b50, 4], [4, 20, 2], [6, 20, 2], [8, 0x0800, 2], [12, time, 2], [14, date, 2], [16, c, 4], [20, n, 4], [24, n, 4], [28, nm.length, 2], [42, off, 4]]), nm);
      off += 30 + nm.length + n; len += 46 + nm.length; if (off > 4e9) throw new Error("more than a ZIP file holds");
    }
    return new Blob([...parts, ...dir, rec(22, [[0, 0x06054b50, 4], [8, files.length, 2], [10, files.length, 2], [12, len, 4], [16, off, 4]])], { type: "application/zip" });
  }
  async function make() {
    const all = wanted(), same = strip.every((p) => p.same), ext = same ? "png" : "jpg", kind = same ? "image/png" : "image/jpeg", files = [], wide = Math.max(3, String(all.length).length);
    try {
      for (const [i, r] of all.entries()) {
        say(SAY.make(i + 1, all.length)); $("cj-bar").value = i / all.length;
        const c = await cutOut(r), b = await saved(c, kind, 0.95); c.width = 0;
        files.push(new File([b], all.length > 1 ? `${name}-${String(i + 1).padStart(wide, "0")}.${ext}` : `${name}${mode === "pages" ? SAY.file.page : SAY.file.strip}.${ext}`, { type: kind }));
      }
    } finally { letGo(); }
    return files;
  }
  async function hand(files, again) {
    // iPhone and iPad: their own sheet, with "Save Images" (up to ten; more go into one ZIP file). Android's sheet has no such line
    if (files.length <= 10 && APPLE && navigator.canShare?.({ files })) {
      try { await navigator.share({ files }); return told(rows()); } catch (e) {
        if (e.name === "AbortError") return told(rows());
        if (e.name === "NotAllowedError" && !again) { ready = files; return SAY.ready; }   // the work took longer than a tap counts
      }
    }
    let b = files[0], as = b.name; if (files.length > 1) { say(SAY.pack); b = await zip(files); as = name + (mode === "pages" ? SAY.file.pages : SAY.file.strip) + ".zip"; }
    const a = document.createElement("a"), url = URL.createObjectURL(b); a.href = url; a.download = as; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 60000);
    return files.length > 1 ? SAY.savedZip(files.length) : SAY.savedOne;
  }
  $("tl-save").addEventListener("click", async () => {
    if (busy || drag) return;
    let said = ""; busy = true; box.classList.add("busy"); sorry(""); $("cj-bar").value = 0; $("cj-bar").hidden = !!ready;
    try { const was = ready; ready = null; say(await hand(was || await make(), !!was)); } catch (e) { say(told(rows())); sorry(said = e.say || SAY.fail + SAY.kept); } finally { box.classList.remove("busy"); $("cj-bar").hidden = true; free(said); }
  });
  box.dataset.ready = "1";
})();
