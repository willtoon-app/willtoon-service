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
