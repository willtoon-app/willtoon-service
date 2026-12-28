// SPDX-License-Identifier: AGPL-3.0-only
// The page "Convert comic files" (web/en/tools/convert-comic-files.html, written by tools/make_guides.py). The files are opened,
// put together and saved here, in this browser: they are sent nowhere and kept nowhere. What a file is made of stands in
// convert_core.mjs; a PDF is drawn by web/tools/pdfjs/ (loaded for a PDF only: its scripts, forms and links are never used), a CBR
// is opened by convert_rar.mjs (loaded for a CBR or CB7 only).
"use strict";
(() => {
  const $ = (id) => document.getElementById(id), box = $("tl"), list = $("tc-list"), touch = matchMedia("(pointer: coarse)").matches;
  const s = (n, one, more) => n + " " + (n === 1 ? one : more);
  const WORDS = window.TOOL_WORDS, GAP = WORDS?.gap ?? " ";       // (another language's words: words_<lang>.js, loaded before this file; GAP: what stands between two sentences)
  const SAY = {
    open: "Opening your comic…", page: (i, n) => `Page ${i} of ${n}`, so: (i) => `Page ${i}`, make: "Putting the pages together…",
    ready: (what, n, size) => (n === 1 && what === "pic" ? "Your picture is ready" : `Your ${{ pdf: "PDF", cbz: "CBZ", pic: "ZIP with the pictures" }[what]} is ready: ${s(n, "page", "pages")}`) + `, ${size}.`,
    first: (n) => `The first time, the part that opens such a file is loaded (${n < 1e6 ? "less than 1 MB" : "about " + Math.round(n / 1e6) + " MB"}).`,
    joined: (n) => `${n} files, joined into one.`, apart: "Keep them apart", join: "Join them into one",
    several: (n, pages, size) => `Your ${n} files are ready: ${s(pages, "page", "pages")}, ${size}.`, all: (n) => n === 2 ? "Save both files" : `Save all ${n} files`, allow: "Your browser may ask once whether it may save several files.",
    sum: (n, size) => `${s(n, "page", "pages")}, ${size}`, still: (names, more, n, size) => `${names.map((t) => `“${t}”`).join(", ")}${more ? "…" : ""}: ${s(n, "page", "pages")}, ${size}.`,
    out: (files, more) => files.map(([name, why]) => `“${name}” (${why})`).join(", ") + (more ? ` and ${more} more` : ""),   // (the files that did not open, for the next two)
    left: (t) => `Left out: ${t}.`, none: (t) => `None of these files opened: ${t}.`,
    pages: (n) => `${s(n, "page", "pages")} did not open and ${n === 1 ? "was" : "were"} left out.`,
    cut: (names) => `${names.map((t) => `“${t}”`).join(", ")} did not open to its end, so pages may be missing. If you can, get it again.`,
    hurt: (at, name) => (at.length > 4 || !name ? s(at.length, "page is", "pages are") : at.length === 1 ? `Page ${at[0]} is` : `Pages ${at.slice(0, -1).join(", ")} and ${at.at(-1)} are`) + ` damaged in your file. Please look ${at.length === 1 ? "it" : "them"} over.`,
    small: "Very large pages were made smaller, so that they fit.",
    save: { pdf: "Save the PDF", cbz: "Save the CBZ", pic: "Save the pictures", one: "Save the picture" }, wait: "One moment…",
    tap: "Pick a page to move it or to leave it out.", at: (i, n, name) => `Page ${i} of ${n}` + (name ? ` in “${name}”` : ""),
    broken: "This file did not open. It may be damaged, or only one part of a bigger file. If you can, get it again and try once more.",
    locked: "This file is locked with a password. Save a copy without the password where you can open it, then open that one here.",
    empty: "There are no pictures in this file, so there is nothing to convert.",
    inside: "There are more comics packed inside this file. Unzip it first, then open them here.",
    big: "This one is too big for this device. On a computer, or in smaller parts, it should work.",
    many: "That is more than 3,000 pages at once. Please split it up and try one part.",
    ebook: "This is an e-book (EPUB). Those do not open here yet, but CBZ, CBR, ZIP, PDF and pictures do.",
    uncopied: (name) => `The maker of “${name}” does not allow copying its pages, so it cannot be converted here.`,
    office: "This is a document from an office program, not a comic. Save it there as a PDF, then open that PDF here.",
    odd: "This file is packed in an unusual way. Unzip it first, then choose the pictures here.",
    other: "This kind of file does not open here. CBZ, CBR, ZIP, PDF and pictures do.",
    old: "PDF files need a newer browser than this one. If your device offers an update, that will do it. CBZ, CBR, ZIP and pictures work as they are.",
    net: "This did not load. Please check your connection and try again.",
    fail: "That did not work on this device. Another browser or a computer may help.",
    mine: "My comic", ours: "Our example", saveOne: "Save", saveIt: (name) => `Save ${name}`,
    ...WORDS?.convert,
  };
  /** The same in a few words, behind the name of a file that was left out. */
  const WHY = { locked: "locked with a password", nocopy: "its maker does not allow copying its pages", broken: "it may be damaged", empty: "no pictures in it", inside: "more comics packed inside, unzip it first", big: "too big for this device", ebook: "an e-book", office: "an office document, not a comic", odd: "packed in an unusual way, unzip it first", other: "not a comic or a picture", net: "it did not load, please try again", old: "PDF files need a newer browser", fail: "it did not work on this device", ...WORDS?.convertWhy };
  const SHEET = touch && /iPhone|iPad|iPod|Macintosh/.test(navigator.userAgent);   // (an iPhone or iPad saves through its own sheet, with "Save to Files")
  const DRAW = touch ? 16.7e6 : 60e6, OPEN = touch ? 80e6 : 250e6, PDF_DRAW = touch ? 12e6 : 36e6, RAR_MOST = touch ? 400e6 : 900e6, PDF_MOST = touch ? 500e6 : 1.5e9, SILENT = 60000, LONGEST = 20 * 60000, OPENED = 0.75;   // (dots, bytes, milliseconds; how much of the bar is for opening)
  const core = import("/tools/convert_core.mjs"); core.catch(() => {});
  let C = null, turn = 0, pages = [], undo = [], picked = -1, book = null, made = null, making = 0, note = "", joined = "", apart = false, kept = false, back = null;
  class Stopped extends Error {}
  const still = (my) => { if (my !== turn) throw new Stopped(); };

  // ---------------------------------------------------------------- what stands on the page
  function show(state) { box.dataset.state = state; $("tl-start").hidden = state !== "start"; $("tl-work").hidden = state !== "work"; $("tl-done").hidden = state !== "done"; }
  /** What went wrong, in one line; a comic that was ready before stays where it was. */
  function sorry(t) { show(kept ? "done" : "start"); $("tl-sorry").textContent = t; $("tl-sorry").hidden = false; if (kept) { if (made) ready(); else make(); } kept = false; }
  /** The comic that was open comes back, as it was: the new one was stopped, or could not be put together. */
  function giveBack() {
    if (!back) return; const b = back; back = null; ({ pages, undo, picked, book, note, joined, apart } = b); made = null; making++;
    for (const r of box.querySelectorAll("[name=tc-as]")) r.checked = r.value === b.as; $("tc-rtl").checked = b.rtl; $("tc-name").value = b.name;
  }
  function part(p, t, small) { $("tl-bar").value = p && Math.max(p, $("tl-bar").value); if (t) $("tl-doing").textContent = t; $("tl-slow").textContent = small || ""; }
  const sizeOf = (n) => n < 1e6 ? Math.max(1, Math.round(n / 1e3)) + " KB" : (n < 1e8 ? (n / 1e6).toFixed(1) : Math.round(n / 1e6)) + " MB";

  // ---------------------------------------------------------------- pictures
  /** The browser's own look at a picture. */
  async function opened(blob, opts) {
    try { return await createImageBitmap(blob, ...(opts || [])); } catch (e) { /* some browsers open more kinds as an <img> */ }
    const url = URL.createObjectURL(blob);
    try { const i = new Image(); i.src = url; await i.decode(); if (!i.naturalWidth) throw new Error("no size"); return i; } finally { setTimeout(() => URL.revokeObjectURL(url), 1000); }
  }
  const blobOf = (c, type) => new Promise((ok, no) => c.toBlob((b) => b ? ok(b) : no(new C.Sorry("big")), type, 0.92));
  /** Any picture the browser opens -> a JPG (white where one could see through). */
  async function asJpg(p) {
    if (p.w * p.h > OPEN) throw new C.Sorry("big");
    const i = await opened(p.blob), w = i.width || i.naturalWidth, h = i.height || i.naturalHeight, k = Math.min(1, Math.sqrt(DRAW / (w * h)), 32000 / Math.max(w, h));
    if (w * h > OPEN) throw new C.Sorry("big");
    const c = document.createElement("canvas"); c.width = Math.max(1, Math.round(w * k)); c.height = Math.max(1, Math.round(h * k));
    const g = c.getContext("2d", { alpha: false }); g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height); g.drawImage(i, 0, 0, c.width, c.height); i.close?.();
    const blob = await blobOf(c, "image/jpeg"); c.width = c.height = 0;
    return { ...(await pageOf(blob)), smaller: k < 1 };
  }
  /** A page as this tool keeps it: its bytes, what it is, its sum for the ZIP. */
  async function pageOf(blob, bytes) { const b = bytes || await C.u8(blob); return { ...C.lookAt(b), blob, crc: C.crc32(b) }; }
  /** Is a corner of it nothing but one even grey? So a JPG looks where the file has no more of it: in its last corner, or in another one when the camera was turned. */
  function endsGrey(i, w, h) {
    const c = document.createElement("canvas"); c.width = 8; c.height = 2; const g = c.getContext("2d", { alpha: false });
    [[0, 0], [w - 2, 0], [0, h - 2], [w - 2, h - 2]].forEach(([x, y], k) => g.drawImage(i, x, y, 2, 2, 2 * k, 0, 2, 2)); const d = g.getImageData(0, 0, 8, 2).data;
    return [0, 1, 2, 3].some((k) => { const a = [0, 1, 8, 9].flatMap((o) => [...d.subarray((o + 2 * k) * 4, (o + 2 * k) * 4 + 3)]), lo = Math.min(...a), hi = Math.max(...a); return hi - lo < 5 && lo > 60 && hi < 200; });
  }
  /** A picture from somebody's file -> a page, or null when it is none that opens here. */
  async function readPage(blob, crc) {
    if (!blob.size || blob.size > C.LIMIT.one) return null;
    let p = await pageOf(blob); if (!C.PICTURE.test(p.type)) return null;
    let hurt = crc !== undefined && crc !== p.crc || p.type === "png" && p.colour === 3 && !p.list;   // (a wrong check sum, or a PNG without its colours: it goes in when it still opens, and is named)
    if (!C.KEEP.test(p.type)) return asJpg(p).then((q) => ({ ...q, hurt }), () => null);
    if (p.whole && p.w && p.h && !hurt) return p;
    if (p.w * p.h > OPEN) return null;
    const cut = p.cut; if (cut) p = await pageOf(new Blob([blob, new Uint8Array([0xff, 0xd9])]));   // (with an end mark every browser and every reader shows all that is there)
    try {
      const i = await opened(p.blob), w = i.width || i.naturalWidth, h = i.height || i.naturalHeight; p.w ||= w; p.h ||= h;
      hurt ||= cut ? p.steps || endsGrey(i, w, h) : !p.whole && p.type !== "jpg"; i.close?.(); return { ...p, hurt };   // (cut off: it goes in when it still opens, and is named; one that lacks only the end mark is whole)
    } catch (e) { return null; }
  }

  // ---------------------------------------------------------------- the part for PDF or CBR files, loaded once and only for such a file
  const PARTS = { pdf: { "/tools/pdfjs/pdf.min.mjs": 537769, "/tools/pdfjs/pdf.worker.min.mjs": 1327591 }, rar: { "/tools/arc/libarchive.js": 74638, "/tools/arc/libarchive.wasm": 613235 } }, had = new Set();
  /** The bar moves with it, and the line under it says how much it is; the browser keeps it, so whoever needs it next finds it there. */
  async function loadPart(kind, my, tell) {
    if (had.has(kind)) return tell;
    const files = Object.keys(PARTS[kind]), sum = files.reduce((a, f) => a + PARTS[kind][f], 0), since = Date.now(), stop = new AbortController(); let n = 0;
    const show = () => { if (my !== turn) return stop.abort(); tell(0.3 * Math.min(1, n / sum), Date.now() - since > 250 ? SAY.first(sum) : ""); }, clock = setInterval(show, 250);
    try {
      await Promise.all(files.map(async (f) => { const r = await fetch(f, { signal: stop.signal }), rd = r.ok && r.body.getReader(); if (!rd) throw new Error("load"); for (;;) { const { done, value } = await rd.read(); if (done) return; n += value.length; show(); } }));
      had.add(kind);
    } catch (e) { still(my); throw new C.Sorry("net"); } finally { clearInterval(clock); stop.abort(); }
    still(my); return (p, t) => tell(0.3 + 0.7 * p, t);
  }

  // ---------------------------------------------------------------- one file -> its pages: {pages, bad, info, rtl, more: comics packed in it}
  const packed = (e, get) => ({ name: e.path.split(/[\\/]/).pop(), within: true, get });
  const textOf = async (blob) => new TextDecoder().decode(await blob.arrayBuffer());
  async function openZip(file, my, tell) {
    const { pages: found, more, info, odd } = C.sortOut(await C.zipList(file)), out = []; let bad = 0, all = 0;
    if (odd) throw new C.Sorry("odd");
    if ([...found, ...more].every((e) => e.locked)) throw new C.Sorry("locked");
    for (const [i, e] of found.entries()) {
      still(my); tell(i / found.length, SAY.page(i + 1, found.length));
      let p = null; try { const b = await C.zipTake(file, e); all += b.size; if (all > C.LIMIT.all) throw new C.Sorry("big"); p = await readPage(b, e.crc); } catch (err) { if (all > C.LIMIT.all) throw err; }
      if (p) out.push(p); else if (/\.[^\\/]+$/.test(e.path)) bad++;
    }
    return { pages: out, bad, more: more.map((e) => packed(e, () => C.zipTake(file, e, PDF_MOST))), info: info && await C.zipTake(file, info, 200000).then(textOf).catch(() => "") };
  }
  async function openRar(file, my, tell) {
    if (file.size > RAR_MOST) throw new C.Sorry("big");
    tell = await loadPart("rar", my, tell);
    const found = [], names = []; let info = "", bad = 0, cut = false;
    await new Promise((ok, no) => {
      const w = new Worker("/tools/convert_rar.mjs"); let clock = 0;
      const end = (f, x) => { clearTimeout(clock); clearTimeout(whole); clearInterval(look); w.terminate(); f(x); };
      const wait = () => { clearTimeout(clock); clock = setTimeout(() => end(no, new C.Sorry("broken")), SILENT); };
      const whole = setTimeout(() => end(no, new C.Sorry("big")), LONGEST), look = setInterval(() => { if (my !== turn) end(no, new Stopped()); }, 200);
      w.onerror = (e) => { e.preventDefault?.(); end(no, new C.Sorry(navigator.onLine === false ? "net" : "fail")); };
      w.onmessage = ({ data: d }) => {
        wait();
        if (d.why) return end(no, new C.Sorry(d.why));
        if (d.end) cut = !!d.cut; if (d.end) return d.broken ? end(no, new C.Sorry("broken")) : end(ok);
        if (d.other) return void names.push({ path: d.other });
        if (d.info) { info = d.info.length < 200000 ? new TextDecoder().decode(d.info) : ""; return; }
        found.push({ path: d.path, blob: new Blob([d.bytes]), half: d.broken }); tell(Math.min(0.9, found.length / 200), SAY.so(found.length));
      };
      wait(); w.postMessage({ file, most: { ...C.LIMIT, comic: RAR_MOST } });
    });
    const out = [], { pages: sorted, more } = C.sortOut([...found, ...names]);
    for (const [i, e] of sorted.entries()) { still(my); tell(0.9 + 0.1 * i / sorted.length, SAY.page(i + 1, sorted.length)); const p = await readPage(e.blob, e.half ? -1 : undefined).catch(() => null); if (p) out.push(p); else if (/\.[^\\/]+$/.test(e.path)) bad++; }
    return { pages: out, bad, cut, info, more: more.map((e) => packed(e, () => e.blob)) };
  }

  let pdfjs = null;
  const inTime = (promise) => { let t; return Promise.race([promise, new Promise((ok, no) => { t = setTimeout(() => no(new C.Sorry("slow")), SILENT); })]).finally(() => clearTimeout(t)); };
  async function openPdf(file, my, tell) {
    if (file.size > PDF_MOST) throw new C.Sorry("big");
    if (!Promise.withResolvers) throw new C.Sorry("old");              // (the PDF reader needs it: Safari 17.4, Chrome 119, Firefox 121 or newer)
    tell = await loadPart("pdf", my, tell);
    if (!pdfjs) { const m = await import("/tools/pdfjs/pdf.min.mjs").catch(() => { throw new C.Sorry("net"); }); m.GlobalWorkerOptions.workerSrc = "/tools/pdfjs/pdf.worker.min.mjs"; pdfjs = m; }
    const raw = file.size < (touch ? 150e6 : 700e6) ? C.jpgsIn(await C.u8(file)) : []; still(my);
    const how = { wasmUrl: "/tools/pdfjs/wasm/", useWorkerFetch: true, isEvalSupported: false, enableXfa: false, verbosity: 0, maxImageSize: OPEN }, task = pdfjs.getDocument({ ...how, data: await C.u8(file) }); let strict = null;
    /** A white page: really white, or was its picture too large to open? A strict second look stops at such a picture, so it finds less on the page. */
    const sure = async (i, steps) => { strict ||= pdfjs.getDocument({ ...how, data: await C.u8(file), stopAtErrors: true }); const p = await (await strict.promise).getPage(i); if ((await p.getOperatorList({ annotationMode: 0 })).fnArray.length < steps) throw new C.Sorry("big"); };
    const out = [], small = document.createElement("canvas"), big = document.createElement("canvas"); const until = Date.now() + LONGEST; let bad = 0, rtl = false;
    try {
      let doc; try { doc = await inTime(task.promise); } catch (e) { throw new C.Sorry(e.name === "PasswordException" ? "locked" : /worker|fetch|import/i.test(e.message) && e.name !== "InvalidPDFException" ? "net" : "broken"); }
      const may = await inTime(doc.getPermissions()); if (may && !may.has(pdfjs.PermissionFlag.COPY)) throw new C.Sorry("nocopy");   // (its maker's wish; forbidden printing or changing does not matter here)
      const n = doc.numPages; if (n > C.LIMIT.pages) throw new C.Sorry("many");
      rtl = (await doc.getViewerPreferences().catch(() => null))?.get?.("Direction") === "R2L";
      for (let i = 1; i <= n; i++) {
        still(my); tell((i - 1) / n, SAY.page(i, n));
        let page = null;
        try { if (Date.now() > until) throw new C.Sorry("slow"); page = await inTime(doc.getPage(i)); out.push(await inTime(drawn(page, raw, file, small, big, sure))); } catch (e) { bad++; if (e.kind === "slow") { bad += n - i; break; } }
        page?.cleanup();
      }
    } finally { task.destroy().catch(() => {}); strict?.destroy().catch(() => {}); small.width = big.width = 0; }
    return { pages: out, bad, rtl };
  }
  /** One page of a PDF -> a picture: the JPG that lies in it when the page is nothing but that, else drawn in the picture's own size. */
  async function drawn(page, raw, file, small, big, sure) {
    const one = page.getViewport({ scale: 1 }), draw = async (c, scale) => {
      const v = page.getViewport({ scale }); c.width = Math.max(1, Math.round(v.width)); c.height = Math.max(1, Math.round(v.height));
      const job = page.render({ canvas: c, viewport: v, annotationMode: 0, background: "#ffffff" }); await job.promise; return job._internalRenderTask?.operatorList;
    };
    const ops = await draw(small, 200 / Math.max(one.width, one.height)), is = within(ops, page.view, pdfjs.OPS);   // (what the page is made of is known after its first, small drawing)
    if (!is.any && dots(small).every((v) => v > 249)) await sure(page.pageNumber, ops?.fnArray.length || 0);
    const most = Math.sqrt(PDF_DRAW / (one.width * one.height)), want = is.scale / (page.userUnit || 1) || 200 / 72, scale = Math.min(want, most, 16000 / Math.max(one.width, one.height));
    let b = null; if (is.only && !page.rotate) {
      let id; try { id = (is.only.id.startsWith("g_") ? page.commonObjs : page.objs).get(is.only.id)?.ref; } catch (e) {}
      const j = id && raw.find((x) => x.id === id && x.w === is.only.w && x.h === is.only.h);
      if (j) { b = file.slice(j.from, j.to, "image/jpeg"); if (await alike(b, small)) return pageOf(b); }
    }
    await draw(big, scale); if (b && scale === want && await alike(b, big)) return pageOf(b);   // (Safari makes a big picture small less finely: a second look in full size)
    return { ...(await pageOf(await blobOf(big, blackWhite(big) ? "image/png" : "image/jpeg"))), smaller: scale < want * 0.99 };
  }
  /** Which pictures lie on a page, and how many dots they have for each point of it. */
  function within(ops, view, O) {
    const W = view[2] - view[0], H = view[3] - view[1], found = [], stack = []; let m = [1, 0, 0, 1, 0, 0], plain = true, mode = 0;
    const by = (a, b) => [a[0] * b[0] + a[2] * b[1], a[1] * b[0] + a[3] * b[1], a[0] * b[2] + a[2] * b[3], a[1] * b[2] + a[3] * b[3], a[0] * b[4] + a[2] * b[5] + a[4], a[1] * b[4] + a[3] * b[5] + a[5]];
    const quiet = new Set([O.dependency, O.setGState, O.clip, O.eoClip, O.endPath, O.beginMarkedContent, O.beginMarkedContentProps, O.endMarkedContent, O.beginText, O.endText, O.setFont, O.moveText, O.setTextMatrix, O.setLeadingMoveText, O.setLeading, O.nextLine,
      O.setCharSpacing, O.setWordSpacing, O.setHScale, O.setTextRise, O.setFillRGBColor, O.setStrokeRGBColor, O.setFillGray, O.setStrokeGray, O.setFillColorSpace, O.setStrokeColorSpace, O.setLineWidth]);
    for (let i = 0; i < (ops?.fnArray.length || 0); i++) {
      const f = ops.fnArray[i], a = ops.argsArray[i];
      if (f === O.save) stack.push(m); else if (f === O.restore) m = stack.pop() || m; else if (f === O.transform) m = by(m, a);
      else if (f === O.paintFormXObjectBegin) { stack.push(m); if (a?.[0]) m = by(m, a[0]); } else if (f === O.paintFormXObjectEnd) m = stack.pop() || m;
      else if (f === O.setTextRenderingMode) mode = a[0];
      else if (f === O.paintImageXObject || f === O.paintImageMaskXObject || f === O.paintInlineImageXObject) {
        const x = f === O.paintImageXObject ? { id: a[0], w: a[1], h: a[2] } : { w: a[0]?.width || 0, h: a[0]?.height || 0 }, w = Math.hypot(m[0], m[1]), h = Math.hypot(m[2], m[3]);
        if (w && h && x.w && x.h) found.push({ ...x, dots: Math.max(x.w / w, x.h / h), much: Math.min(1, w * h / (W * H)), full: Math.abs(m[0] - W) < W * 0.02 && Math.abs(m[3] - H) < H * 0.02 && Math.abs(m[4] - view[0]) < W * 0.02 && Math.abs(m[5] - view[1]) < H * 0.02, how: f });
      } else if (f === O.constructPath ? found.length : !quiet.has(f) && !(mode === 3 && [O.showText, O.showSpacedText, O.nextLineShowText].includes(f))) plain = false;   // (words nobody sees, put there by a scanner, are no part of the picture)
    }
    let much = 0, scale = 0; for (const x of [...found].sort((a, b) => b.dots - a.dots)) { much += x.much; if (much >= 0.2) { scale = x.dots; break; } }
    return { scale, any: found.length, only: plain && found.length === 1 && found[0].full && found[0].how === O.paintImageXObject ? found[0] : null };
  }
  /** A drawn page, looked at in 90,000 places. */
  function dots(c) {
    const a = document.createElement("canvas"); a.width = a.height = 300; const g = a.getContext("2d", { alpha: false }); g.imageSmoothingEnabled = false; g.drawImage(c, 0, 0, 300, 300);
    return g.getImageData(0, 0, 300, 300).data;
  }
  /** Nothing but black and white? Such a scan is smaller and cleaner as a PNG. */
  const blackWhite = (c) => dots(c).every((v) => v < 6 || v > 249);
  /** Is this JPG what the drawing shows? Both looked at as a few big squares. */
  async function alike(blob, small) {
    const N = 24, look = (i) => { const a = document.createElement("canvas"); a.width = a.height = N * 4; const g = a.getContext("2d", { alpha: false }); g.imageSmoothingQuality = "high"; g.drawImage(i, 0, 0, N * 4, N * 4); const c = document.createElement("canvas"); c.width = c.height = N; const q = c.getContext("2d", { alpha: false }); q.imageSmoothingQuality = "high"; q.drawImage(a, 0, 0, N, N); return q.getImageData(0, 0, N, N).data; };
    let i; try { i = await createImageBitmap(blob, { resizeWidth: small.width, resizeHeight: small.height, resizeQuality: "high" }); } catch (e) { return false; }
    const x = look(i), y = look(small); i.close(); let sum = 0, top = 0;
    for (let k = 0; k < x.length; k += 4) { const d = (Math.abs(x[k] - y[k]) + Math.abs(x[k + 1] - y[k + 1]) + Math.abs(x[k + 2] - y[k + 2])) / 3; sum += d; if (d > top) top = d; }
    return sum / (N * N) < 6 && top < 48;
  }

  // ---------------------------------------------------------------- from the drop to the first result
  /** A file's name as it can stand in a sentence. */
  const short = (t) => { const c = [...t.replace(/[\p{Cc}\p{Cf}]+/gu, "")]; return c.length > 48 ? c.slice(0, 30).join("") + "…" + c.slice(-14).join("") : c.join(""); };
  async function begin(files, title) {
    files = files.filter((f) => f.size && !/(^|\/)(\.[^/]*|Thumbs\.db|desktop\.ini)$/i.test(f.path || f.name)); if (!files.length) return;
    giveBack(); const my = ++turn; making++; clearTimeout(later); kept = pages.length > 0 && (kept || !$("tl-done").hidden); $("tl-sorry").hidden = true; show("work"); part(0, SAY.open); box.scrollIntoView({ block: "nearest" });
    try {
      try { C = await core; } catch (e) { throw Object.assign(new Error("net"), { kind: "net" }); }
      still(my);
      files.sort((a, b) => C.byName(a.path || a.name, b.path || b.name));
      const got = [], left = [], single = files.length === 1, called = title?.name || single && files[0].name; let bad = 0, rtl = false, holders = 0, sum = 0, loose = null; const cut = [];
      for (const [i, x] of files.entries()) {                      // (it may grow on the way: comics packed inside a ZIP or RAR come right after it)
        still(my); const tell = (p, t) => part(OPENED * (i + p) / files.length, SAY.open, t), take = (some, from) => { for (const p of some) { p.from = from; got.push(p); } };
        try {
          const file = x.get ? await x.get() : x, kind = C.kindOf(await C.u8(file, 0, 1100)); if (x.get && (sum += file.size) > C.LIMIT.all) throw new C.Sorry("big");
          if (got.length > C.LIMIT.pages) throw new C.Sorry("many");
          if (C.PICTURE.test(kind)) { tell(0, files.length > 1 ? SAY.page(i + 1, files.length) : ""); const p = await readPage(file); if (!p) throw new C.Sorry("broken"); take([p], loose ||= { kind: "pictures", name: x.name }); continue; }
          const open = { zip: openZip, rar: openRar, "7z": openRar, pdf: openPdf }[kind]; if (!open) throw new C.Sorry(kind || "other");
          const r = await open(file, my, tell), more = r.more?.length;
          if (more && !x.within) files.splice(i + 1, 0, ...r.more); else if (!r.pages.length) throw new C.Sorry(more ? "inside" : "broken");
          bad += r.bad; if (r.cut) cut.push(x.name); if (!r.pages.length) { holders++; continue; }
          take(r.pages, { kind, name: x.name, info: r.info || "" }); rtl ||= !!r.rtl || /<Manga>\s*YesAndRightToLeft/i.test(r.info || "");
        } catch (e) { if (e instanceof Stopped || e.kind === "many") throw e; left.push({ name: x.name, kind: e.kind || "fail" }); }
      }
      const listed = () => SAY.out(left.slice(0, 4).map((x) => [short(x.name), WHY[x.kind] || WHY.fail]), Math.max(0, left.length - 4));
      if (!got.length) throw left.length > 1 ? Object.assign(new Error("none"), { said: SAY.none(listed()) }) : left[0]?.kind === "nocopy" ? Object.assign(new Error("nocopy"), { said: SAY.uncopied(short(left[0].name)) }) : new C.Sorry(left[0]?.kind || "empty");
      if (got.length > C.LIMIT.pages) throw new C.Sorry("many");
      still(my); if (kept) back = { pages, undo, picked, book, note, joined, apart, as: chosen(), rtl: $("tc-rtl").checked, name: $("tc-name").value }; apart = false; pages = got; undo = []; picked = -1; $("tc-files").replaceChildren();
      const from = groups().map(([f]) => f), books = from.filter((f) => f !== loose), used = new Set(), n = files.length - left.length - holders;
      for (const f of from) {                                      // every file's own name, none twice
        let c = C.cleanName(f.name); if (f === loose && !single && got.filter((p) => p.from === f).length > 1) c = c.replace(/[\s_-]*(page|p)?[\s_-]*\d+$/i, ""); c ||= SAY.mine;
        f.name = c; for (let k = 2; used.has(f.name.toLowerCase()); k++) f.name = `${c} (${k})`; used.add(f.name.toLowerCase());
      }
      book = { info: books.length === 1 ? books[0].info : "", name: called && C.cleanName(called) || C.joinName(from.map((f) => f.name)) };
      joined = n > 1 && books.length ? SAY.joined(n) : ""; note = [cut.length ? SAY.cut(cut.slice(0, 3).map(short)) : "", bad ? SAY.pages(bad) : "", left.length ? SAY.left(listed()) : ""].filter(Boolean).join(GAP);
      for (const r of box.querySelectorAll("[name=tc-as]")) r.checked = r.value === (from.every((f) => f.kind === "pdf") ? "cbz" : "pdf");
      $("tc-rtl").checked = rtl; $("tc-name").value = book.name;
      if (!await make(my)) return;
      kept = false; back = null; show("done"); lay();
      $("tl-save").focus({ preventScroll: true });
      box.scrollIntoView({ block: "start", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
    } catch (e) { if (e instanceof Stopped || my !== turn) return; giveBack(); if (!kept) pages = []; sorry(e.said || SAY[e.kind] || SAY.fail); }
  }

  // ---------------------------------------------------------------- the file to save: always ready before the button is pressed
  const chosen = () => box.querySelector("[name=tc-as]:checked")?.value || "pdf";
  const nameOf = (m) => (m.name || C.cleanName($("tc-name").value) || book.name) + m.end;
  /** The line over the button. Beside a line about a file that did not open it names the comic it means, the one from before: “Vol 1.pdf”: 5 pages, 1.6 MB. */
  function ready() {
    const many = made.length > 1, n = made.reduce((k, m) => k + m.pages, 0), size = sizeOf(made.reduce((k, m) => k + m.blob.size, 0));
    $("tl-say").textContent = !$("tl-sorry").hidden ? SAY.still(made.slice(0, 2).map((m) => short(nameOf(m))), made.length > 2, n, size) : many ? SAY.several(made.length, n, size) : SAY.ready(chosen(), n, size);
  }
  /** One file of all pages, or one for each file they came from: made = [{name (null: the one in the field), blob, end, pages}]. */
  async function make(my = turn) {
    const it = ++making, as = chosen(), rtl = $("tc-rtl").checked, go = () => { still(my); if (it !== making) throw new Stopped(); };
    const sets = apart ? groups().map(([f, now]) => ({ name: f.name, info: f.info, now })) : [{ name: null, info: book.info, now: pages.slice() }], all = pages.length, out = [];
    made = null; const b = $("tl-save"), working = box.dataset.state === "work"; saving(false); b.textContent = SAY.wait;
    let less = pages.some((p) => p.smaller), skipped = 0, done = 0, one = false;
    const tell = (i) => { i += done; if (working) part(OPENED + (1 - OPENED) * i / all, SAY.make, SAY.page(i, all)); else if (all > 20 || i % 5 === 0) $("tl-say").textContent = `${SAY.make} ${SAY.page(i, all)}`; };
    try {
      for (const { name, info, now } of sets) {
        let blob, end, lost = 0, ill = ""; one = as === "pic" && now.length === 1;
        if (as === "pdf") {
          const fit = []; for (const [i, p] of now.entries()) { go(); if (!C.pdfReady(p) && !p.pdf) { tell(i + 1); p.pdf = await asJpg(p).catch((e) => e.kind === "big" ? "big" : "broken"); } const q = p.pdf || p; if (typeof q === "string") { lost++; ill = q; } else { fit.push(q); less ||= !!q.smaller; } }
          if (!fit.length) throw new C.Sorry(ill);
          blob = await C.pdfWrite(fit.length, async (i) => { go(); return fit[i]; }, { rtl, widths: fit.map((p) => (p.turn || 1) > 4 ? p.h : p.w) }); end = ".pdf";
        } else if (one) { blob = now[0].blob.slice(0, now[0].blob.size, mime(now[0].type)); end = "." + now[0].type; }
        else {
          const wide = Math.max(3, String(now.length).length), files = now.map((p, i) => ({ name: String(i + 1).padStart(wide, "0") + "." + p.type, crc: p.crc, blob: p.blob }));
          if (as === "cbz") { const x = new TextEncoder().encode(C.comicInfo(info || "", now.length, rtl)); files.push({ name: "ComicInfo.xml", crc: C.crc32(x), blob: new Blob([x]) }); }
          blob = C.zipWrite(files, as === "cbz" ? "application/vnd.comicbook+zip" : "application/zip"); end = as === "cbz" ? ".cbz" : ".zip";
        }
        out.push({ name, blob, end, pages: now.length - lost }); skipped += lost; done += now.length;
      }
      const hurt = pages.map((p, i) => p.hurt ? i + 1 : 0).filter(Boolean);
      go(); made = out; const many = out.length > 1; ready();
      $("tl-hint").textContent = [many ? (SHEET ? "" : SAY.allow) : joined, note, hurt.length ? SAY.hurt(hurt, !apart) : "", skipped ? SAY.pages(skipped) : "", less ? SAY.small : ""].filter(Boolean).join(GAP);
      if (many) $("tc-files").replaceChildren(...out.map((m) => {
        const li = document.createElement("li"), t = document.createElement("span"), n = document.createElement("b"), k = document.createElement("button"); n.textContent = m.name; t.append(n, SAY.sum(m.pages, sizeOf(m.blob.size)));
        k.type = "button"; k.className = "btn ghost"; k.textContent = SAY.saveOne; k.setAttribute("aria-label", SAY.saveIt(m.name)); k.addEventListener("click", () => { if (made?.includes(m)) save([m]); }); li.append(t, k); return li;
      }));
      b.textContent = many ? SAY.all(out.length) : SAY.save[one ? "one" : as]; saving(true); return true;
    } catch (e) { if (e instanceof Stopped) return false; if (working) throw e; $("tl-say").textContent = SAY[e.kind] || SAY.fail; b.textContent = SAY.save[as]; return false; }
  }
  /** Is there something to save? Both buttons show it: the big one, and the small one that stays in sight further down a long book. */
  function saving(yes) { for (const b of [$("tl-save"), $("tc-save"), ...$("tc-files").querySelectorAll("button")]) if (yes) b.removeAttribute("aria-disabled"); else b.setAttribute("aria-disabled", "true"); }
  $("tc-save").addEventListener("click", () => $("tl-save").click());
  new IntersectionObserver((es) => { $("tc-save").classList.toggle("on", !es.at(-1).isIntersecting); }, { rootMargin: "-64px 0px 0px 0px" }).observe($("tl-save"));
  const mime = (t) => "image/" + (t === "jpg" ? "jpeg" : t);
  let later = 0; const again = () => { made = null; making++; saving(false); clearTimeout(later); later = setTimeout(make, 250); };

  async function save(some) {
    const files = some.map((m) => new File([m.blob], nameOf(m), { type: m.blob.type }));
    if (SHEET && navigator.canShare?.({ files })) {
      try { return void await navigator.share({ files }); } catch (e) { if (e.name === "AbortError") return; }
    }
    for (const [i, f] of files.entries()) {
      if (i) await new Promise((ok) => setTimeout(ok, 400));       // (several at the same moment: some browsers keep only the last)
      const a = document.createElement("a"), url = URL.createObjectURL(f); a.href = url; a.download = f.name; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 60000);
    }
  }
  $("tl-save").addEventListener("click", () => { if (made) save(made); });
  $("tc-name").addEventListener("change", () => { if (made) ready(); });
  for (const r of box.querySelectorAll("[name=tc-as]")) r.addEventListener("change", again);
  $("tc-rtl").addEventListener("change", () => { list.dir = $("tc-rtl").checked ? "rtl" : "ltr"; again(); });

  // ---------------------------------------------------------------- the pages, small: pick one to move it or to leave it out
  const seen = new IntersectionObserver((es) => { for (const e of es) { e.target.near = e.isIntersecting; if (e.isIntersecting) { queue.add(e.target); drain(); } else { queue.delete(e.target); const c = e.target.querySelector("canvas"); if (c.width > 1) c.width = c.height = 1; } } }, { rootMargin: "300px" });
  const queue = new Set(); let draining = false;
  async function drain() {
    if (draining) return; draining = true;
    for (const li of queue) {
      queue.delete(li); const p = li.page, c = li.querySelector("canvas"); if (!li.near || c.width > 1 || p.w * p.h > OPEN) continue;
      try {
        const W = 200, h = Math.min(p.h, p.w * 1.5), whole = (p.turn || 1) > 1 || h === p.h, i = await opened(p.blob, whole ? [{ resizeWidth: W, resizeQuality: "medium" }] : [0, 0, p.w, Math.round(h), { resizeWidth: W, resizeQuality: "medium" }]), iw = i.width || i.naturalWidth, ih = i.height || i.naturalHeight, H = Math.round(Math.min(ih * W / iw, W * 1.5));
        if (li.near) { c.width = W; c.height = H; const g = c.getContext("2d", { alpha: false }); g.fillStyle = "#fff"; g.fillRect(0, 0, W, H); g.drawImage(i, 0, 0, iw, H * iw / W, 0, 0, W, H); } i.close?.();
      } catch (e) { /* no small picture: its number still stands there */ }
    }
    draining = false;
  }
  const items = () => [...list.children].filter((li) => li.page);
  /** The pages by the file they came from: [[file, its pages], ...] */
  function groups() { const m = new Map(); for (const p of pages) if (m.has(p.from)) m.get(p.from).push(p); else m.set(p.from, [p]); return [...m]; }
  function lay() {
    seen.disconnect(); queue.clear(); list.dir = $("tc-rtl").checked ? "rtl" : "ltr"; const old = new Map(items().map((li) => [li.page, li])), sets = groups(); let before = null, no = 0;
    $("tl-apart").hidden = sets.length < 2; $("tl-apart").textContent = apart ? SAY.join : SAY.apart; $("tc-name").parentNode.hidden = apart; if (!apart) $("tc-files").replaceChildren();
    list.replaceChildren(...pages.flatMap((p) => {
      let li = old.get(p); const head = []; no++;
      if (apart && p.from !== before) { const h = document.createElement("li"); h.className = "tc-head"; h.textContent = p.from.name; head.push(h); before = p.from; no = 1; }
      if (!li) { li = document.createElement("li"); li.page = p; const b = document.createElement("button"), c = document.createElement("canvas"), n = document.createElement("span"); b.type = "button"; c.width = c.height = 1; c.setAttribute("aria-hidden", "true"); b.append(c, n); li.append(b); b.addEventListener("click", () => pick(pages.indexOf(p) === picked ? -1 : pages.indexOf(p))); }
      li.querySelector("span").textContent = no; li.firstChild.setAttribute("aria-label", SAY.so(no) + (apart ? ", " + p.from.name : "")); return [...head, li];
    }));
    for (const li of items()) seen.observe(li);
    pick(picked);
  }
  function pick(i) {
    picked = i >= 0 && i < pages.length ? i : -1;
    for (const [k, li] of items().entries()) li.firstChild.setAttribute("aria-pressed", String(k === picked));
    const p = pages[picked], mine = apart && p ? pages.filter((x) => x.from === p.from) : pages, at = p ? mine.indexOf(p) : -1;
    $("tc-about").textContent = p ? SAY.at(at + 1, mine.length, apart && p.from.name) : SAY.tap;
    $("tc-before").disabled = at < 1; $("tc-after").disabled = at < 0 || at === mine.length - 1; $("tc-out").disabled = at < 0 || mine.length < 2; $("tc-undo").disabled = !undo.length;
  }
  function change(f) { undo.push({ pages: pages.slice(), picked, apart }); if (undo.length > 200) undo.shift(); f(); lay(); again(); }
  /** Below the bar that stays, above the lower edge. (scrollIntoView leaves a page alone that stands behind the bar.) */
  function inSight(li) { const r = li.getBoundingClientRect(), top = r.top - box.querySelector(".tc-tools").getBoundingClientRect().bottom, by = top < 0 ? top : Math.max(0, Math.min(r.bottom + 24 - innerHeight, top)); if (by) scrollBy({ top: by, behavior: "instant" }); }
  const move = (d) => { if (picked < 0 || !pages[picked + d]) return; change(() => { const [p] = pages.splice(picked, 1); picked += d; pages.splice(picked, 0, p); }); inSight(items()[picked]); };
  $("tc-before").addEventListener("click", () => move(-1)); $("tc-after").addEventListener("click", () => move(1));
  $("tc-out").addEventListener("click", () => { if (picked >= 0 && pages.length > 1) change(() => { pages.splice(picked, 1); picked = Math.min(picked, pages.length - 1); }); });
  $("tc-undo").addEventListener("click", () => { const u = undo.pop(); if (!u) return; ({ pages, picked, apart } = u); lay(); again(); });
  $("tl-apart").addEventListener("click", () => change(() => { apart = !apart; picked = -1; if (apart) pages = groups().flatMap(([, some]) => some); }));

  // ---------------------------------------------------------------- choosing, dropping, pasting
  $("tl-file").addEventListener("change", (e) => { const f = [...e.target.files]; e.target.value = ""; begin(f); });
  /** Whole folders too: every file in them, with its way there (that puts the pages in order). */
  async function inside(entry, way, out) {
    if (out.length > 4000) return;
    if (entry.isFile) { const f = await new Promise((ok) => entry.file(ok, () => ok(null))); if (f) { f.path = way + f.name; out.push(f); } return; }
    const r = entry.createReader(); for (;;) { const some = await new Promise((ok) => r.readEntries(ok, () => ok([]))); if (!some.length) break; for (const e of some) await inside(e, way + entry.name + "/", out); }
  }
  addEventListener("dragover", (e) => { if ([...e.dataTransfer?.types || []].includes("Files")) { e.preventDefault(); box.classList.add("over"); } });
  addEventListener("dragleave", (e) => { if (!e.relatedTarget) box.classList.remove("over"); });
  addEventListener("drop", async (e) => {
    box.classList.remove("over"); const d = e.dataTransfer; if (!d || ![...d.types].includes("Files")) return; e.preventDefault();
    const entries = [...d.items || []].map((i) => i.webkitGetAsEntry?.()).filter(Boolean), files = [...d.files], folder = entries.find((x) => x.isDirectory);
    if (!folder) return void begin(files);
    const out = []; for (const x of entries) await inside(x, "", out);
    if (out.length) return void begin(out, { name: folder.name });
    if (box.dataset.state !== "work") { kept = pages.length > 0 && !$("tl-done").hidden; sorry(SAY.empty); }   // (an open comic stays)
  });
  addEventListener("paste", (e) => { const f = [...e.clipboardData?.files || []]; if (f.length) { e.preventDefault(); begin(f); } });
  $("tl-example").addEventListener("click", async () => {
    const my = ++turn; $("tl-sorry").hidden = true; show("work"); part(0, SAY.open);   // (on a slow line, too, one sees that it began; an own comic chosen meanwhile stays)
    try { const r = await fetch("/en/tools/convert-example.cbz"); if (!r.ok) throw new Error("load"); const b = await r.blob(); if (my === turn) begin([new File([b], SAY.ours + ".cbz")]); } catch (e) { if (my === turn) sorry(SAY.net); }
  });
  const fresh = () => { turn++; kept = apart = false; back = null; $("tc-files").replaceChildren(); $("tl-sorry").hidden = true; making++; clearTimeout(later); pages = []; undo = []; made = null; book = null; queue.clear(); seen.disconnect(); list.replaceChildren(); show("start"); $("tl-file").focus({ preventScroll: true }); };
  $("tl-again").addEventListener("click", fresh);
  $("tc-stop").addEventListener("click", () => { if (!kept) return fresh(); turn++; giveBack(); kept = false; show("done"); if (made) ready(); else make(); $("tl-save").focus({ preventScroll: true }); });
  // a link pressed beside an open comic opens in its own tab: the comic stays
  addEventListener("click", (e) => { const l = e.target.closest?.("a[href]"); if (l && !l.target && !l.download && box.dataset.state !== "start" && !l.getAttribute("href").startsWith("#")) { l.target = "_blank"; l.rel = "noopener"; setTimeout(() => l.removeAttribute("target")); } }, true);
  box.dataset.ready = "1";
})();
