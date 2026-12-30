// SPDX-License-Identifier: AGPL-3.0-only
// The page "Put text into bubbles" (web/en/tools/text-into-bubbles.html, written by tools/make_guides.py). The picture is opened,
// written on and saved right here in this browser: it is sent nowhere and kept nowhere. What lies under a finger and how words
// fit into it: web/tools/letter_core.mjs. The bubbles it draws itself: web/tools/bubble_core.mjs.
"use strict";
(() => {
  const $ = (id) => document.getElementById(id), box = $("tl"), pic = $("tl-pic"), g = pic.getContext("2d"), wrap = $("lt-wrap"), mark = $("lt-mark"), card = $("lt-card"), field = $("lt-text"), ring = $("lt-ring");
  const WORDS = window.TOOL_WORDS, GAP = WORDS?.gap ?? " ";       // (another language's words: words_<lang>.js, loaded before this file; GAP: what stands between two sentences)
  const SAY = {
    file: { ours: "example", end: "-lettered" },                  // (what a saved picture is called)
    first: "Tap a bubble and type.", next: "Good. Tap the next bubble, or save the picture.", nextPhone: "Good. Tap the next bubble. Save the picture before you leave this page.", again: "Tap a bubble to write in it or to change it.", saved: "Saved. You can go on writing if you like.",
    spot: "Tap where the bubble should go.", more: "Good. Tap where the next one should go, or save the picture.", morePhone: "Good. Tap where the next one should go. Save the picture before you leave this page.",   // (a photo, and only a bubble)
    want: "Want a bubble? Pick a shape.", art: "No bubble here: words go right on the picture.", much: "A lot for this bubble. Fewer words read better.",
    broken: "This picture is damaged, most of it is missing. Please try another copy.", torn: "A part of this picture is missing in the file.",
    notPic: "This file did not open as a picture. A JPG, PNG or WebP works best.",
    book: "This is a whole book. Here it goes one picture at a time, so please choose a single page.",
    big: "This picture is too big for this page. Cut it into shorter pieces and try one of them.",
    small: "Your picture was very big, so it is a little smaller now.",
    net: "This did not load. Please check your connection and try again.",
    fail: "That did not work on this device. A smaller picture or another browser may help.",
    ready: "Ready. Tap “Save the picture” once more.", first1: "This page takes one picture at a time, so this is the first.",
    tail: "Drag the ring to whoever is speaking.", only: "Type your words and pick a shape. Everything around the bubble stays clear.", chosen: "Type your words. You can change the shape later.", out: "Take the words out", away: "Remove the bubble", bubble: "speech-bubble",
    change: (t) => `Change: ${t}`, bare: "Empty bubble",
    ...WORDS?.letter,
  };
  const HELP = window.wtTranslate || null; if (HELP) Object.assign(SAY, HELP.say);   // "Translate one page" (translate.js): the same page, but the words come by themselves
  const PHONE = 16.7e6, DESK = 40e6, TALL = 16000, TALL_DESK = 32000;   // pixels, and the longest side; phones refuse a bigger picture without a word
  const FACE = { comic: { name: '"Willtoon Comic"', k: 1, line: 1.13 }, loud: { name: '"Willtoon Loud"', k: 1.14, line: 1.06 }, plain: { name: '"Willtoon Sans"', k: 0.94, line: 1.2 } };
  let core = null, bub = null, only = false, photo = false, base = null, W = 0, H = 0, ref = 0, name = "page", busy = false, jpg = false;
  const APPLE = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1), BOOK = /\.(cbz|cbr|cb7|zip|rar|7z|pdf|epub)$/i;
  let turn = 0, steps = 0, saving = false, ready = null; const coming = new Set();   // pictures begun, changes made; a file that waits for a second tap; letters on their way
  let items = [], past = [], edit = null, unsaved = false, style = { face: "comic", caps: false, kind: "" }, spot = null;
  const coarse = () => matchMedia("(pointer: coarse)").matches || (navigator.maxTouchPoints > 0 && Math.min(screen.width, screen.height) < 900), calm = () => (matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth");

  // ---------------------------------------------------------------- what stands on the page
  const say = (t) => { $("tl-say").textContent = t; };
  const open = () => only || photo, lead = () => (open() ? SAY.spot : SAY.first);   // open: nothing on the picture says where words go, the visitor does
  /** A line that lies half under the page's top bar comes out of it. */
  const sticks = (e) => (e && getComputedStyle(e).position === "sticky" ? e.offsetHeight : 0), half = (by) => { const r = $("tl-say").getBoundingClientRect(), bar = sticks(document.querySelector("header.top")); return r.bottom - by > bar && r.top - by < bar + 10 ? [r.top - bar - 10, r.bottom - bar] : null; };   // half: the page moved by so much, does the line lie there? How far to have it whole, how far to have it gone
  const move = (by) => { if (Math.abs(by) > 2) scrollBy({ top: by, behavior: calm() }); };
  /** i: the bubble just finished. The row with Undo and Save, which stays at the top again now, must not lie on it. */
  function whole(i) {
    let by = 0; if (i?.lay) { const y = i.kind ? Math.max(0, bub.covers(lineOf(i), thick())[1]) : i.lay.y - i.lay.tall / 2; by = Math.min(0, pic.getBoundingClientRect().top + y * pic.clientWidth / W - sticks(document.querySelector("header.top")) - sticks($("tl-save").parentElement) - 8); }
    move(half(by)?.[0] ?? by);
  }
  function show(state) { box.dataset.state = state; $("tl-start").hidden = state !== "start"; $("tl-work").hidden = state !== "work"; $("tl-done").hidden = state !== "done"; }
  function sorry(t, again) {                                      // with a page open, that page stays; again: what "Try again" does (only "Translate one page" has that button)
    if (base) { show("done"); say(t); if (box.getBoundingClientRect().top < 64) box.scrollIntoView({ block: "start", behavior: calm() }); return; }
    show("start"); $("tl-sorry").textContent = t; $("tl-sorry").hidden = false; more(again);
  }
  function more(again) { const b = $("tt-again"); if (b) { b.hidden = !again; b.firstElementChild.onclick = again || null; } }
  let tries = 0;                                                  // (some browsers remember a file that did not come: the next try asks under a new address)
  const getReady = () => core || Promise.all(["letter_core", ...(HELP ? [] : ["bubble_core"])].map((n) => import(`/tools/${n}.mjs${tries ? "?" + tries : ""}`))).then(([m, k]) => { bub = k; document.fonts?.load(`700 40px ${FACE.comic.name}`).catch(() => {}); return (core = m); }, (e) => { tries++; throw e; });

  /** How many pixels a picture says it has, from its first bytes (PNG, JPG, WebP); 0 = not said. A small file can hold a giant. */
  async function pixels(blob) {
    const v = new DataView(await blob.slice(0, 300000).arrayBuffer()), n = v.byteLength, at = (o, t) => o + t.length <= n && [...t].every((c, i) => v.getUint8(o + i) === c.charCodeAt(0));
    if (n > 24 && at(1, "PNG")) return v.getUint32(16) * v.getUint32(20);
    if (n > 30 && at(8, "WEBPVP8X")) return (1 + (v.getUint32(24, true) & 0xffffff)) * (1 + (v.getUint32(26, true) >>> 8));
    if (n > 4 && v.getUint16(0) === 0xffd8) for (let o = 2; o + 9 < n && v.getUint8(o) === 0xff; o += 2 + v.getUint16(o + 2)) { const m = v.getUint8(o + 1); if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) return v.getUint16(o + 5) * v.getUint16(o + 7); }
    return 0;
  }
  /** Does the file end too early? (JPG: no end mark after the picture began; PNG: no last part; WebP: shorter than it says) */
  async function torn(blob) {
    const a = new Uint8Array(await blob.slice().arrayBuffer()), n = a.length, at = (o, ...b) => b.every((x, i) => a[o + i] === x);
    if (at(0, 0x52, 0x49, 0x46, 0x46)) return new DataView(a.buffer).getUint32(4, true) + 8 > n + 1;
    const png = at(0, 0x89, 0x50), end = png ? [0x49, 0x45, 0x4e, 0x44] : [0xff, 0xd9]; let from = 0;
    if (!png) { if (!at(0, 0xff, 0xd8)) return false; for (from = 2; from + 3 < n && a[from] === 0xff && a[from + 1] !== 0xda;) from += a[from + 1] === 0xff ? 1 : 2 + a[from + 2] * 256 + a[from + 3]; }   // (two ff: a filling byte)
    for (let o = n - end.length; o >= from; o--) if (at(o, ...end)) return false;
    return png || "jpg";
  }
  async function opened(blob) {
    try { return await createImageBitmap(blob); } catch (e) { /* some browsers open more kinds as an <img> */ }
    const url = URL.createObjectURL(blob);
    try { const i = new Image(); i.src = url; await i.decode(); if (!i.naturalWidth) throw new Error("no size"); return i; } finally { setTimeout(() => URL.revokeObjectURL(url), 1000); }
  }

  async function begin(blob, title, many, ours) {
    if (busy) return;
    const again = () => begin(blob, title, many, ours);           // (the same picture; it stays in this page's memory only)
    busy = true; turn++; close(true); $("tl-sorry").hidden = true; more(); HELP?.begin(); show("work");
    try {
      if (BOOK.test(title)) return sorry(SAY.book);
      if (await pixels(blob) > (coarse() ? 64e6 : 200e6)) return sorry(SAY.big);
      let i, short; try { short = await torn(blob); i = await opened(short === "jpg" ? new Blob([blob, new Uint8Array([0xff, 0xd9])], { type: "image/jpeg" }) : blob); } catch (e) { return sorry(SAY.notPic); }   // (with an end mark every browser shows the part that is there)
      const w0 = i.width || i.naturalWidth, h0 = i.height || i.naturalHeight, phone = coarse();
      const k = Math.min(1, Math.sqrt((phone ? PHONE : DESK) / (w0 * h0)), (phone ? TALL : TALL_DESK) / Math.max(w0, h0)), w = Math.max(1, Math.floor(w0 * k)), h = Math.max(1, Math.floor(h0 * k));
      if (k < 0.6 && Math.min(w, h) < 700) return sorry(SAY.big);   // a long strip would become too narrow to read; anything else is made to fit
      try { await getReady(); } catch (e) { return sorry(SAY.net, again); }
      const c = document.createElement("canvas"), m = c.getContext("2d", { willReadFrequently: true }); c.width = w; c.height = h;
      m.fillStyle = "#fff"; m.fillRect(0, 0, w, h); m.imageSmoothingQuality = "high"; m.drawImage(i, 0, 0, w, h); i.close?.();
      let first; try { first = m.getImageData(0, 0, 1, 1).data; } catch (e) { return sorry(SAY.big); }
      if (!first[3]) return sorry(SAY.big);                       // a browser that gave no room for the picture
      if (short) {                // how much of it is there? from the foot up, rows of one flat colour are missing
        const t = document.createElement("canvas"), q = t.getContext("2d"); t.width = 40; t.height = 200; q.drawImage(c, 0, 0, 40, 200); const d = q.getImageData(0, 0, 40, 200).data; let r = 199;
        while (r >= 0) { let flat = true; for (let x = r * 160; x < r * 160 + 160 && flat; x += 4) flat = Math.abs(d[x] - d[31840]) + Math.abs(d[x + 1] - d[31841]) + Math.abs(d[x + 2] - d[31842]) < 12; if (!flat) break; r--; }
        if (r < 60) return sorry(SAY.broken); if (r > 197) short = false;   // (only the end mark was missing: the picture is whole)
      }
      jpg = blob.type === "image/jpeg"; clear(false); base = c; W = pic.width = w; H = pic.height = h; ref = Math.min(Math.max(w, h), 2.2 * Math.min(w, h)); name = (title.replace(/\.[^.]*$/, "") || "page").slice(0, 80);
      items = []; past = []; unsaved = false; steps++; spot = null; looking(false); HELP?.whose(!!ours); photo = !HELP && !ours && none(); style.kind = photo ? "speech" : ""; let line = lead();
      if (HELP) { let r; try { r = await HELP.run({ base, ref, ours, look }); } catch (e) { base = null; const off = navigator.onLine === false; return sorry(off ? SAY.net : SAY[e.line] || SAY.fail, (off || HELP.again(e.line)) && again); } items = r.words.map(filled).filter((n) => n.lay); unsaved = !ours; line = r.line === "ours" ? SAY.ours : SAY.first + (r.line ? GAP + SAY[r.line] : ""); }
      ring.hidden = true; paint(); list(); buttons(); $("lt-ask").hidden = true; show("done"); say([line, k < 1 && SAY.small, short && SAY.torn, many && SAY.first1].filter(Boolean).join(GAP));
      box.scrollIntoView({ block: "start", behavior: calm() });
    } catch (e) { sorry(navigator.onLine === false ? SAY.net : SAY.fail, again); } finally { busy = false; }
  }

  /** No bubble on the whole picture (a photo, a drawing)? Then a tap makes one. A long strip is a webtoon and is not asked. */
  function none() {
    if (Math.max(W, H) > 2.2 * Math.min(W, H)) return false;
    const f = Math.min(1, 500 / ref), c = document.createElement("canvas"), m = c.getContext("2d", { willReadFrequently: true }), w = c.width = Math.max(1, Math.round(W * f)), h = c.height = Math.max(1, Math.round(H * f));
    m.imageSmoothingQuality = "high"; m.drawImage(base, 0, 0, w, h); return !core.anyBubble(m.getImageData(0, 0, w, h).data, w, h, ref * f);
  }

  // ---------------------------------------------------------------- no picture: only a bubble, on clear ground
  function clear(on) { photo = false; only = on; box.classList.toggle("only", on); }
  let form = null;                                                // the ready bubble's form: the next one on this ground has it, too
  /** pick: a ready bubble's name (bubble_core.mjs named()), from the page that shows them */
  async function alone(pick) {
    if (busy) return; busy = true; turn++; close(true); $("tl-sorry").hidden = true; more();
    try { await getReady(); } catch (e) { return sorry(SAY.net, () => alone(pick)); } finally { busy = false; }
    const one = pick && bub.named(pick); if (pick && !one) return;   // (an address nobody made: the tool as always)
    form = one ? { tip: one.side, tall: one.tall, up: one.tall || undefined } : null;
    const c = document.createElement("canvas"); W = pic.width = c.width = 2600; H = pic.height = c.height = 2250; ref = 7000; c.getContext("2d", { willReadFrequently: true });
    clear(true); base = c; jpg = false; name = SAY.bubble; items = []; past = []; unsaved = false; steps++; spot = null; if (one) style.kind = one.kind; style.kind ||= "speech";
    ring.hidden = true; paint(); list(); $("lt-ask").hidden = true; show("done"); say(one ? SAY.chosen : SAY.only); box.scrollIntoView({ block: "start", behavior: calm() });
    start(Object.assign(empty(look(W / 2, 0.42 * H)), { meant: true }, form), true); edit.given = true; buttons();   // (it is there by itself: nothing to take back yet)
  }
  $("lb-only")?.addEventListener("click", () => alone());

  // ---------------------------------------------------------------- choosing, dropping, pasting a picture; a page that is not saved yet
  let after = null;
  function leave(next) { close(true); if (!unsaved) return void next(); after = next; $("lt-ask").hidden = false; $("lt-ask").scrollIntoView({ block: "center", behavior: calm() }); $("lt-keep").focus({ preventScroll: true }); }
  const goOn = () => { const f = after; after = null; $("lt-ask").hidden = true; f?.(); };
  $("lt-keep").addEventListener("click", async () => { if (await save()) goOn(); });
  $("lt-go").addEventListener("click", goOn);
  $("lt-stay").addEventListener("click", () => { after = null; $("lt-ask").hidden = true; });
  addEventListener("beforeunload", (e) => { if (unsaved || HELP?.atWork() || (edit && edit.now.text.trim())) { e.preventDefault(); e.returnValue = true; } });
  // the finished page was taken over into the comic it came from (the browser extension): as good as saved, unless something is changed since
  let taken = -1; box.addEventListener("tl-taken", () => { taken = steps; }); box.addEventListener("tl-shown", () => { if (steps === taken) unsaved = false; });
  // what is plainly no picture is said at once, without a question about the open page
  const take = (f, title, more) => { if (busy) return; const no = BOOK.test(title) ? SAY.book : f.type && !f.type.startsWith("image/") ? SAY.notPic : ""; if (no) { close(true); return sorry(no); } leave(() => begin(f, title, more)); };
  // an iPhone asks nothing when a page is left: a link pressed beside an open page opens in its own tab
  addEventListener("click", (e) => { const l = e.target.closest?.("a[href]"); if (l && !l.download && base && !l.getAttribute("href").startsWith("#")) { l.target = "_blank"; l.rel = "noopener"; setTimeout(() => l.removeAttribute?.("target")); } }, true);
  $("tl-file").addEventListener("change", (e) => { const f = e.target.files[0]; e.target.value = ""; if (f) begin(f, f.name); });
  for (const t of ["pointerenter", "focusin", "touchstart"]) $("tl-drop").addEventListener(t, () => { Promise.resolve(getReady()).catch(() => {}); }, { passive: true });
  addEventListener("dragover", (e) => { if ([...e.dataTransfer?.types || []].includes("Files")) { e.preventDefault(); box.classList.add("over"); } });
  addEventListener("dragleave", (e) => { if (!e.relatedTarget) box.classList.remove("over"); });
  addEventListener("drop", (e) => { box.classList.remove("over"); const f = e.dataTransfer?.files[0]; if (f) { e.preventDefault(); take(f, f.name, e.dataTransfer.files.length > 1); } });
  addEventListener("paste", (e) => { if (e.target === field) return; const f = [...e.clipboardData?.files || []].find((x) => x.type.startsWith("image/")); if (f) take(f, f.name || "page.png"); });
  $("tl-example").addEventListener("click", async () => {
    const my = turn; $("tl-sorry").hidden = true; more(); show("work");   // (on a slow line, too, one sees that it began; a page dropped in meanwhile goes first)
    try { const r = await fetch(HELP?.example || "/en/tools/letter-example.webp"); if (!r.ok) throw new Error("load"); const b = await r.blob(); if (my === turn) begin(b, SAY.file.ours + ".webp", false, true); } catch (e) { if (my === turn) sorry(SAY.net, () => $("tl-example").click()); }
  });
  for (const id of ["tl-again", "lt-again2"]) $(id).addEventListener("click", () => leave(() => { items = []; past = []; unsaved = false; base = null; show("start"); $("tl-file").focus({ preventScroll: true }); box.scrollIntoView({ block: "start", behavior: calm() }); }));

  // ---------------------------------------------------------------- the bubble under a finger
  function look(x, y) {
    if (only) return { free: true, x, y, paper: [255, 255, 255] };
    const f = Math.min(1, 1600 / ref), w = Math.round(W * f), rows = Math.min(H, Math.round(1600 / f)), y0 = Math.max(0, Math.min(H - rows, Math.round(y - rows / 2))), h = Math.round(rows * f);
    let m = base.getContext("2d"), top = y0;
    if (f < 1) { const c = document.createElement("canvas"); c.width = w; c.height = h; m = c.getContext("2d", { willReadFrequently: true }); m.imageSmoothingQuality = "high"; m.drawImage(base, 0, y0, W, rows, 0, 0, w, h); top = 0; }
    const px = m.getImageData(0, top, w, h).data, any = core.bubbleAt(px, w, h, x * f, (y - y0) * f, ref * f), b = any && photo && !core.sure(any, true) ? null : any, q = (Math.min(h - 1, Math.floor((y - y0) * f)) * w + Math.min(w - 1, Math.floor(x * f))) * 4;
    if (!b) return { free: true, x, y, paper: [px[q], px[q + 1], px[q + 2]] };
    return { b, f, x: b.x0 / f, y: b.y0 / f + y0, w: b.W * b.g / f, h: b.H * b.g / f, cell: b.g / f, paper: b.paper };
  }

  /** The words that were in the bubble, taken out: a picture of just that patch, or null when there were none. */
  function cleaned(p) {
    const { b, f } = p, x = Math.max(0, Math.floor(p.x)), y = Math.max(0, Math.floor(p.y)), w = Math.min(W, Math.ceil(p.x + p.w)) - x, h = Math.min(H, Math.ceil(p.y + p.h)) - y, iw = b.W * b.g;
    const ink = new Uint8Array(w * h); let any = 0; const all = new Uint8Array(w * h);
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
      const a = Math.min(iw - 1, Math.max(0, Math.floor((x + i + 0.5 - p.x) * f))), c = Math.min(b.H * b.g - 1, Math.max(0, Math.floor((y + j + 0.5 - p.y) * f)));
      if (!b.S[Math.floor(c / b.g) * b.W + Math.floor(a / b.g)]) continue;
      all[j * w + i] = 1; if (b.ink[c * iw + a]) { ink[j * w + i] = 1; any++; }
    }
    if (!any) return null;
    const d = base.getContext("2d").getImageData(x, y, w, h), gone = core.wipe(d.data, w, h, ink, all, Math.ceil(1 / f));
    for (let i = 0; i < gone.length; i++) if (!gone[i]) d.data[i * 4 + 3] = 0;
    const c = document.createElement("canvas"); c.width = w; c.height = h; c.getContext("2d").putImageData(d, 0, 0); return { c, x, y };
  }

  // ---------------------------------------------------------------- the words in it
  const stack = (t, face) => `${FACE[face].name}, ${/[\u3040-\u30ff]/.test(t) ? '"Willtoon JA", ' : /[\uac00-\ud7a3]/.test(t) ? '"Willtoon KO", ' : /[\u4e00-\u9fff]/.test(t) ? (/^ja/.test(document.documentElement.lang) ? '"Willtoon JA", ' : '"Willtoon ZHS", "Willtoon ZHT", ') : ""}"Willtoon Sans", system-ui, sans-serif`;
  const asked = new Set();
  function letters(t, face) {                                     // a kind of letter that is not here yet comes, and the words are set anew (Safari's check says yes while it is still on its way)
    const f = `700 100px ${stack(t, face)}`, need = [...new Set(t)].filter((c) => !asked.has(face + c));
    for (const c of need) asked.add(face + c);
    if (need.length && document.fonts && (document.fonts.status === "loading" || !document.fonts.check(f, need.join("")))) { const p = document.fonts.load(f, need.join("")).then((got) => { if (got.length) anew(face); }).catch(() => {}).then(() => coming.delete(p)); coming.add(p); }
    return f;
  }
  function anew(face) {
    if (!base) return; ready = null; inks = new Map();
    const again = (a) => a.map((i) => (i.face === face ? Object.freeze({ ...i, lay: set(i) }) : i)); items = again(items); past = past.map(again); if (edit && edit.now.face === face) edit.now.lay = set(edit.now); paint(); place();
  }

  const ASIA = (t) => /[\u3040-\u30ff\u3400-\u4dbf\u4e00-\u9fff]/.test(t) && !/[\uac00-\ud7a3]/.test(t), PAPER = 0.38;   // (0.38: the middle of a Japanese or Chinese sign above its line)
  /** Letters that come in three kinds and have capitals (the others here have one kind). Nothing typed yet: what the page's own language has. */
  const LATIN = (t) => /[A-Za-z\u00c0-\u052f]/.test(t) || !(/\p{L}/u.test(t) || /^(ja|ko|zh)/.test(document.documentElement.lang));
  let inks = new Map();
  /** The ink of one sign at letter size 1: left, right, top, bottom, from the left end of its line. It is drawn and looked at: not every browser measures it. */
  function inkOf(t, font) {
    const key = font + t; let r = inks.get(key); if (r) return r;
    const c = document.createElement("canvas"), q = c.getContext("2d", { willReadFrequently: true }); c.width = c.height = 120; q.font = font.replace("100px", "60px"); q.fillText(t, 30, 80); const d = q.getImageData(0, 0, 120, 120).data; r = [120, 0, 120, 0];
    for (let y = 0; y < 120; y++) for (let x = 0; x < 120; x++) if (d[(y * 120 + x) * 4 + 3] > 99) r = [Math.min(r[0], x), Math.max(r[1], x + 1), Math.min(r[2], y), Math.max(r[3], y + 1)];
    r = r[1] ? [(r[0] - 30) / 60, (r[1] - 30) / 60, (r[2] - 80) / 60, (r[3] - 80) / 60] : [0.1, 0.9, -0.8, 0]; inks.set(key, r); return r;
  }
  /** A bubble of the visitor's own shape around the words: as big as they need at the size they should have, never bigger than the picture,
   *  and never smaller than the empty one (a short word would make it shrink under the finger). */
  const rooms = {}, roomOf = (kind, up) => (rooms[kind + (up ? "/up" : "")] ||= (({ S, W: w, H: h }) => core.shapeOf(S, w, h))(bub.mask(kind, up)));
  function around(i, r, shape, cap, l) {
    const s = Math.min(r.size, 0.26 * Math.min(shape.W, shape.H)), most = Math.min(0.94 * W / shape.W, 0.94 * H / shape.H), cell = Math.min(cap * i.k / s, most), size = s * cell, rx = shape.W * cell / 2, ry = shape.H * cell / 2;
    return put(i, { ...l(size / r.size, size), size, most: s * most, x0: i.place.x, y0: i.place.y, wide: 2 * rx, tall: 2 * ry, rx, ry, small: false });
  }
  /** Without words yet it is as big as for a short line. */
  const blank = (i, cap) => { const shape = roomOf(i.kind, !!i.tall); return around(i, { size: shape.H }, shape, cap, () => ({ font: "", lines: [] })); };
  /** Where the tail ends: where the visitor put it, else on the side a ready bubble has it ("left"), else a little below the bubble. */
  const tipOf = (i) => (i.kind === "box" ? null : typeof i.tip === "string" ? bub.sideTip(i.tip, i.lay.x, i.lay.y, i.lay.rx, i.lay.ry).map((v, n) => Math.max(2, Math.min((n ? H : W) - 2, v))) : i.tip || bub.firstTip(i.kind, i.lay.x, i.lay.y, i.lay.rx, i.lay.ry, W, H));
  const lineOf = (i) => bub.outline(i.kind, i.lay.x, i.lay.y, i.lay.rx, i.lay.ry, tipOf(i)), thick = () => 0.0036 * ref;

  /** The same for words that stand upright: every sign with its place (x, y) and what moves it there (dx, dy, thin). */
  function setUp(i, t, font, cap) {
    t = t.replace(/[\u201c"]([^\u201c\u201d"\n]*)[\u201d"]/g, "\u300c$1\u300d").replace(/\u2018([^\u2018\u2019\n]*)\u2019/g, "\u300e$1\u300f");   // (quotation marks have another form in columns)
    const p = i.place, shape = i.kind ? roomOf(i.kind, true) : p.free ? core.POST : i.shape, cell = i.kind ? 1e-3 : p.free ? Math.min(0.94 * H, 0.75 * ref) / shape.H : p.cell * shape.k; g.save(); g.font = font; g.textAlign = "center"; g.textBaseline = "alphabetic"; g.direction = "ltr";
    const cut = (every) => core.split(t, every).map((w) => { const cells = core.stand(w.t, (x) => g.measureText(x).width / 100); return { ...w, cells, w: cells.reduce((a, c) => a + c.len, 0) }; });
    let r = null; for (const how of [false, "words", "signs"]) { const w = r && (r.size * cell > 0.8 * cap * i.k || t.length > 150) ? null : cut(how); if (!w) break; const s = core.upright(w, shape, cap * i.k / cell, i.k === 1); if (s && (!r || s.size > 1.12 * r.size)) r = s; }
    if (!r) r = core.upright(cut("signs").map((w) => ({ ...w, br: false, gap: w.gap || w.br })), shape, cap * i.k / cell, i.k === 1);
    const cells = r && r.cells.flatMap((c) => {
      const at = { ...c, x: c.x * cell, y: c.y * cell, dx: 0, dy: PAPER, thin: 1 };
      if (c.how === "pair") return [...c.t].map((t, n) => ({ ...at, t, x: at.x + (n ? 0.24 : -0.24) * r.size * cell, thin: 0.84 }));
      if (c.how === "tiny") return { ...at, dx: 0.1, dy: PAPER - 0.1 };
      if (c.how === "side") return { ...at, dy: 0.35 };
      if (c.how !== "comma" && c.how !== "stroke") return at;
      const [left, right, top, foot] = inkOf(c.t, font), dx = g.measureText(c.t).width / 200 - (left + right) / 2, dy = -(top + foot) / 2;   // its ink in the middle ...
      return c.how === "stroke" ? { ...at, dx, dy, thin: /[\u2014\u2015]/.test(c.t) ? Math.min(1.4, 1.03 / (right - left)) : 1 } : { ...at, dx: dx + 0.4 - (right - left) / 2, dy: dy - 0.42 + (foot - top) / 2 };   // ... or in the upper right
    });
    g.restore(); if (!r) return null; const size = r.size * cell;
    if (i.kind) return around(i, r, shape, cap, (c, s) => ({ font: font.replace("100px", s.toFixed(2) + "px"), cells: cells.map((q) => ({ ...q, x: (q.x / cell + r.cx - shape.W / 2) * c, y: (q.y / cell + r.cy - shape.H / 2) * c })) }));
    return put(i, { font: font.replace("100px", size.toFixed(2) + "px"), size, most: r.most * cell, cells, x0: p.free ? p.x : p.x + r.cx * cell, y0: p.free ? p.y : p.y + r.cy * cell, wide: r.wide * cell, tall: r.tall * cell, small: size < 0.55 * cap * Math.min(1, i.k) });
  }
  /** Where the words stand after they were moved: never over the edge of the page. */
  function put(i, l) { const m = l.rx ? thick() : 0.12 * l.size, on = (v, half, all) => Math.max(Math.min(half + m, all / 2), Math.min(Math.max(all - half - m, all / 2), v)); return { ...l, x: on(l.x0 + i.dx, l.wide / 2, W), y: on(l.y0 + i.dy, l.tall / 2, H) }; }

  /** The lines as they are written, a broken word with its hyphen. */
  const rowsOf = (r) => { const on = (l) => l && l.words[0].mid && /^\p{L}/u.test(l.words[0].t); return r.lines.map((l, q) => ({ t: l.words.map((w, k) => (k && w.gap ? " " : "") + w.t).join("") + (on(r.lines[q + 1]) && /[A-Za-z\u00c0-\u052f]$/.test(l.words.at(-1).t) ? "-" : ""), y: l.y })); };
  /** Size, lines and place of the words of one item. */
  function set(i) {
    const t = (i.caps ? i.text.toUpperCase() : i.text).trim(); if (!t) return i.kind ? blank(i, 0.0226 * ref) : null;
    const face = FACE[i.face], font = letters(t, i.face), cap = 0.0226 * ref * face.k, p = i.place;
    if (i.up && ASIA(t)) { const l = setUp(i, t, font, cap); if (l) return l; }
    g.font = font; const sp = g.measureText(" ").width / 100, sized = (every) => core.split(t, every).map((w) => ({ ...w, w: g.measureText(w.t).width / 100, sp }));
    if (i.kind) {
      const shape = roomOf(i.kind, !!i.tall), fits = (w) => core.fit(w, shape, 1e6, face.line, true); let r = fits(sized(false)); const s = !r || t.length < 60 ? fits(sized(true)) : null; if (s && (!r || s.size > 1.6 * r.size)) r = s; r ||= fits(sized(false).map((w) => ({ ...w, br: false, gap: w.gap || w.br })));
      if (!r) return i.lay ? { ...i.lay, small: true } : blank(i, cap);
      return around(i, r, shape, cap, (c, size) => ({ font: font.replace("100px", size.toFixed(2) + "px"), lines: rowsOf(r).map((l) => ({ t: l.t, y: (l.y + shape.cy - shape.H / 2 + r.shift) * c })) }));
    }
    const shape = p.free ? core.BOX : i.shape, cell = p.free ? Math.min(0.94 * W, 1.6 * ref) / shape.W : p.cell * shape.k;
    const words = sized(false); let r = core.fit(words, shape, cap * i.k / cell, face.line, i.k === 1);
    if (!r || (r.size * cell < 0.42 * cap && (t.length < 60 || words.some((w) => w.w > 9)))) { const s = core.fit(sized(true), shape, cap * i.k / cell, face.line, i.k === 1); if (s && (!r || s.size > 1.6 * r.size)) r = s; }   // one endless word: it has to break somewhere
    if (!r && words.some((w) => w.br)) r = core.fit(sized(false).map((w) => ({ ...w, br: false, gap: w.gap || w.br })), shape, cap * i.k / cell, face.line, i.k === 1);   // more lines than there is room for: they run on
    if (!r) return i.lay ? { ...i.lay, small: true } : null;
    const size = r.size * cell, lines = rowsOf(r).map((l) => ({ t: l.t, y: l.y * cell })), wide = Math.max(...r.lines.map((l) => l.words.reduce((a, w, k) => a + w.w + (k && w.gap ? sp : 0), 0))) * size;
    const tall = lines.at(-1).y - lines[0].y + size;
    return put(i, { font: font.replace("100px", size.toFixed(2) + "px"), size, most: r.most * cell, lines, x0: p.free ? p.x : p.x + shape.cx * cell, y0: p.free ? p.y : p.y + (shape.cy + r.shift) * cell, wide, tall, small: size < 0.55 * cap * Math.min(1, i.k) });
  }

  const dark = (c) => c[0] * 0.3 + c[1] * 0.59 + c[2] * 0.11 < 115;
  function draw(i) {
    const l = i.lay; if (i.clean && (l || i.bare)) g.drawImage(i.clean.c, i.clean.x, i.clean.y);
    if (!l) return; if (i.kind) bubble(i);
    const night = !i.kind && dark(i.place.paper); g.font = l.font; g.textAlign = "center"; g.textBaseline = "alphabetic"; g.direction = /^[^A-Za-z]*[\u0590-\u08ff]/.test(l.lines?.[0]?.t) ? "rtl" : "ltr"; g.lineJoin = "round";
    if (i.place.free && !i.kind) { g.lineWidth = l.size * 0.24; g.strokeStyle = night ? "#111" : "#fff"; each(l, "strokeText"); }
    g.fillStyle = night ? "#fff" : "#111"; each(l, "fillText");
  }
  function bubble(i) {
    const { body, dots, dash } = lineOf(i), p = new Path2D(), w = thick(); body.forEach(([x, y], n) => (n ? p.lineTo(x, y) : p.moveTo(x, y))); p.closePath(); for (const [x, y, r] of dots) { p.moveTo(x + r, y); p.arc(x, y, r, 0, 2 * Math.PI); }
    g.save(); g.fillStyle = "#fff"; g.strokeStyle = "#111"; g.lineWidth = w; g.lineJoin = "round"; g.lineCap = "round"; g.fill(p); if (dash) g.setLineDash([2.6 * w, 2.6 * w]); g.stroke(p); g.restore();
  }
  function each(l, how) {
    for (const q of l.lines || []) g[how](q.t, l.x, l.y + q.y);
    for (const c of l.cells || []) {
      g.save(); g.translate(l.x + c.x, l.y + c.y); if (/^(stroke|bracket|side)$/.test(c.how)) g.rotate(Math.PI / 2); g.scale(c.thin, c.t === "\u30fc" ? -1 : 1);   // (the long-vowel stroke is not only turned but mirrored)
      g[how](c.t, c.dx * l.size, c.dy * l.size); g.restore();
    }
  }
  const shown = () => (edit ? [...items.filter((i) => i.id !== edit.now.id), edit.now] : items);
  /** Where an item can have left something on the picture: [x, y, w, h]. */
  function reach(i) {
    if (i.kind && i.lay) return bub.covers(lineOf(i), thick());
    const p = i.place, l = i.lay, r = p.free ? [p.x, p.y, p.x, p.y] : [p.x, p.y, p.x + p.w, p.y + p.h], s = l ? l.size : 0;
    return l ? [Math.min(r[0], l.x - l.wide / 2 - s), Math.min(r[1], l.y - l.tall / 2 - s), Math.max(r[2], l.x + l.wide / 2 + s), Math.max(r[3], l.y + l.tall / 2 + s)] : r;
  }
  function paint(...some) {
    g.save();
    if (some.length) { const a = some.map(reach), x = Math.floor(Math.min(...a.map((r) => r[0])) - 2), y = Math.floor(Math.min(...a.map((r) => r[1])) - 2), w = Math.ceil(Math.max(...a.map((r) => r[2])) + 2) - x, h = Math.ceil(Math.max(...a.map((r) => r[3])) + 2) - y; g.beginPath(); g.rect(x, y, w, h); g.clip(); }
    if (only) g.clearRect(0, 0, W, H); g.drawImage(base, 0, 0); if (!before) for (const i of shown()) draw(i); g.restore();
  }
  /** "Translate one page": the page as it was, and back. Whatever is done to the words brings them back first. */
  let before = false;
  function looking(on) {
    if (before === on) return; if (on) close(true);
    before = on; box.classList.toggle("before", on); $("tt-look").setAttribute("aria-pressed", String(on)); $("tt-look").textContent = on ? SAY.lookBack : SAY.look; paint();
  }
  $("tt-look")?.addEventListener("click", () => looking(!before));

  // ---------------------------------------------------------------- writing
  const pct = (e, x, y, w, h) => { e.style.left = 100 * x / W + "%"; e.style.top = 100 * y / H + "%"; if (w !== undefined) { e.style.width = 100 * w / W + "%"; e.style.height = 100 * h / H + "%"; } };
  function buttons() { $("tl-undo").disabled = edit && changed() ? !edit.steps.length && (edit.given || !!edit.now.text.trim()) : !past.length && !edit?.steps.length; $("tl-save").disabled = $("lt-save2").disabled = !items.length && !(edit && (edit.now.text.trim() || edit.now.kind)); }
  const changed = () => { const { was, now } = edit; return was ? ["text", "face", "caps", "up", "k", "dx", "dy", "kind", "tip"].some((k) => was[k] !== now[k]) : !!now.text.trim() || !!(now.kind && now.meant); };

  function start(item, fresh) {
    edit = { was: fresh ? null : item, now: { ...item, bare: !!HELP && !fresh }, steps: [] }; field.value = item.text; card.hidden = mark.hidden = false; grow(); ring.hidden = true; box.classList.add("writing");
    $("lt-out").hidden = !!fresh || !item.text; outline(); update(!!edit.now.kind); field.focus({ preventScroll: true }); field.setSelectionRange(field.value.length, field.value.length); bring();
  }
  /** A change. Each is a step of its own for Undo, but one drag is one step (join: what belongs together), and typing is none: words are never taken away. */
  function write(change, join) {
    if (!edit) return; const old = { ...edit.now }; if (!("text" in change) && !(join && edit.join === join) && LOOKS.some((k) => k in change && change[k] !== old[k])) edit.steps.push(old);
    edit.join = join; Object.assign(edit.now, change); update(true, old);
  }
  const LOOKS = ["face", "caps", "up", "tall", "k", "dx", "dy", "kind", "tip", "meant"];
  /** The text field is one line high and grows a little with the words, so that the bubble stays in sight above a phone's keyboard. */
  function grow() { field.rows = 1; for (const most = coarse() ? 2 : 3; field.rows < most && field.scrollHeight > field.clientHeight + 6;) field.rows++; }
  function update(redraw, old) {
    const n = edit.now, asia = ASIA(n.text), high = card.offsetHeight;
    if (n.up === undefined && /[\u3040-\u30ff]/.test(n.text) && !n.place.free && n.place.h > 1.15 * n.place.w) n.up = true;   // Japanese in a tall bubble stands upright by itself, until the visitor says otherwise
    if (old && n.lay && old.dx + "/" + old.dy !== n.dx + "/" + n.dy) n.lay = put(n, n.lay);
    else if (redraw || !n.lay) { if (n.text.trim() && n.clean === undefined) n.clean = n.place.free ? null : cleaned(n.place); n.lay = set(n); }
    if (redraw) paint(n, ...(old ? [old] : []));
    for (const b of card.querySelectorAll("[data-face]")) b.setAttribute("aria-pressed", String(b.dataset.face === n.face));
    $("lt-caps").setAttribute("aria-pressed", String(n.caps)); $("lt-up").setAttribute("aria-pressed", String(!!n.up)); $("lt-up").hidden = !asia; const abc = LATIN(n.text); card.querySelector(".lt-faces").hidden = !abc; $("lt-caps").hidden = !abc && !n.caps;
    $("lt-more").disabled = !n.lay || n.lay.size > 0.99 * n.lay.most; $("lt-less").disabled = !n.lay || n.lay.size < 0.008 * ref;
    for (const b of card.querySelectorAll("[data-kind]")) b.setAttribute("aria-pressed", String(b.dataset.kind === n.kind)); if ($("lb-kinds")) { $("lb-kinds").hidden = !n.place.free; $("lt-out").textContent = n.kind ? SAY.away : SAY.out; if (n.kind) $("lt-out").hidden = false; }
    const note = n.lay?.small ? SAY.much : n.kind ? (n.kind === "box" || Array.isArray(n.tip) || n.tip === "none" ? "" : SAY.tail) : n.place.free ? ($("lb-kinds") ? SAY.want : SAY.art) : ""; if ($("lt-note").textContent !== note) $("lt-note").textContent = note; $("lt-note").hidden = !note;
    if (redraw && !pulls && !card.hidden && card.offsetHeight !== high) bring(); else place();
    buttons();
  }
  function outline() {                                            // the bubble's own edge in colour, so that everybody sees where the words go
    const p = edit.now.place; mark.classList.toggle("free", !!p.free);
    if (p.free) { mark.width = mark.height = 1; return; }
    const { S, W: w, H: h } = p.b, m = mark.getContext("2d"), r = Math.max(1, Math.round(w * 3 / (mark.offsetParent?.clientWidth * p.w / W || w))); mark.width = w; mark.height = h;
    const d = m.createImageData(w, h), on = (x, y) => x >= 0 && y >= 0 && x < w && y < h && S[y * w + x];
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (on(x, y) && !(on(x - r, y) && on(x + r, y) && on(x, y - r) && on(x, y + r))) d.data.set([194, 56, 31, 230], (y * w + x) * 4);
    m.putImageData(d, 0, 0);
  }
  /** What of the window is free for the bubble and the card: from the bars at the top down to the keyboard. */
  function room() {
    const v = window.visualViewport;
    return [(v?.offsetTop || 0) + sticks(document.querySelector("header.top")) + sticks($("tl-save").parentElement) + 8, (v ? v.offsetTop + v.height : innerHeight) - 8];
  }
  /** The coloured edge and the card with the text field stand where the bubble is. Gives back what has to be in sight: the bubble,
   *  or the words in it when it is higher than the room. On a small phone the site's bar scrolls away while one types. */
  let slack = 0;                                                  // so much of the card's foot may lie under the keyboard
  function place() {
    if (!edit) return null;
    const p = edit.now.place, l = edit.now.lay, s = 0.0226 * ref, k = pic.clientWidth / W, w = card.offsetWidth, h = card.offsetHeight, fits = (r, less = 0) => { const [a, b] = room(); return r[3] * k + h - less + 12 <= b - a; }, foot = card.querySelector(".lt-end").offsetHeight; slack = 0;
    let r = p.free ? (l ? [l.x - l.wide / 2, l.y - l.tall / 2, l.wide, l.tall] : [p.x + edit.now.dx - 1.5 * s, p.y + edit.now.dy - 0.7 * s, 3 * s, 1.4 * s]) : [p.x, p.y, p.w, p.h];
    pct(mark, ...r); knob(); if (card.hidden) return r;
    box.classList.remove("lt-tight"); if (coarse() && !fits(r)) box.classList.add("lt-tight");
    if (!p.free && !fits(r)) { const t = Math.min(p.h, (l ? l.tall : 0) + 2.4 * s), y = l ? l.y : p.y + edit.now.shape.cy * p.cell * edit.now.shape.k; r = [p.x, Math.max(p.y, Math.min(p.y + p.h - t, y - t / 2)), p.w, t]; }
    if (edit.now.kind && l) { const c = bub.covers(lineOf(edit.now), thick()); r = [r[0], Math.max(0, c[1]), r[2], Math.min(H, c[3]) - Math.max(0, c[1])]; if (!fits(r)) { if (coarse() && fits(r, foot)) slack = foot; else r = [l.x - l.rx, l.y - l.ry, 2 * l.rx, 2 * l.ry]; } }
    if (pulls) return r;
    const below = (r[1] + r[3]) * k + (edit.now.kind ? 26 : 12), above = r[1] * k - h - 12;
    card.style.left = Math.round(Math.max(0, Math.min(wrap.clientWidth - w, (r[0] + r[2] / 2) * k - w / 2))) + "px";
    card.style.top = Math.round(below + h > H * k + 30 && above > 0 ? above : below) + "px"; return r;
  }
  /** The bubble and the card come into view together, above a phone's keyboard. */
  function bring() {
    const r = place(); if (!r || card.hidden) return;
    const k = pic.clientWidth / W, at = pic.getBoundingClientRect().top, b = card.getBoundingClientRect(), [up, down] = room();
    const top = Math.min(at + r[1] * k, b.top), end = Math.max(at + (r[1] + r[3]) * k, b.bottom - slack); let by = 0;
    if (end > down) by = end - down; else if (top < up) by = top - up;
    if (by > 0) by = Math.min(by, Math.max(0, b.top - up)); const h = half(by); if (h) by = h[0] >= end - down ? h[0] : h[1] <= top - up ? h[1] : by; move(by);
  }
  window.visualViewport?.addEventListener("resize", () => { if (edit && document.activeElement === field) bring(); });
  addEventListener("resize", place);

  /** Ends the writing. keep = the words stay; else everything is as before the tap. still: words were dragged, the page stays where it is. */
  function close(keep, still) {
    if (!edit) return;
    const { was, now } = edit, did = keep && changed(); now.text = now.text.trim();
    edit = null; card.hidden = mark.hidden = true; knob(); box.classList.remove("writing", "lt-tight"); if (document.activeElement === field) field.blur();
    if (did) {
      past.push(items); if (past.length > 200) past.shift(); unsaved = true; steps++;
      items = now.text || now.kind || (now.bare && now.clean) ? (was ? items.map((i) => (i.id === now.id ? Object.freeze(now) : i)) : [...items, Object.freeze(now)]) : items.filter((i) => i.id !== now.id);
      if (!items.length) unsaved = false;
      say(!now.text && !now.kind ? (items.length ? SAY.again : lead()) : open() ? (coarse() ? SAY.morePhone : SAY.more) : coarse() ? SAY.nextPhone : SAY.next);
    }
    if (!still && (did || (keep && was))) whole(did ? (items.includes(now) ? now : null) : was);
    paint(now, ...(was ? [was] : [])); list(); buttons();
  }

  const inside = (i, x, y) => {
    const p = i.place, l = i.lay; if (l && Math.abs(x - l.x) < l.wide / 2 && Math.abs(y - l.y) < l.tall / 2) return true;
    if (i.kind) return false;
    if (p.free) return !!l && Math.abs(x - l.x) < l.wide / 2 + l.size / 2 && Math.abs(y - l.y) < l.tall / 2 + l.size / 2;
    const a = Math.floor((x - p.x) / p.cell), c = Math.floor((y - p.y) / p.cell); return a >= 0 && c >= 0 && a < p.b.W && c < p.b.H && !!p.b.S[c * p.b.W + a];
  };
  /** The bubble a finger just missed: the nearest one with words, up to 16 px of the screen beside it. */
  const beside = (x, y) => {
    let best = null, d = 16 * W / pic.clientWidth;
    for (const i of items) {
      const { free, b, cell, x: l, y: t, w, h } = i.place; if (free || x < l - d || x > l + w + d || y < t - d || y > t + h + d) continue;
      for (let q = 0; q < b.S.length; q++) if (b.S[q]) { const far = Math.hypot(x - l - (q % b.W + 0.5) * cell, y - t - (Math.floor(q / b.W) + 0.5) * cell) - cell / 2; if (far < d) { d = far; best = i; } }
    }
    return best;
  };
  function tap(x, y) {
    if (!base || busy) return; looking(false);
    if (edit && inside(edit.now, x, y)) return void field.focus();
    const open = edit?.now.id; close(true); spot = [x, y];
    const old = [...items].reverse().find((i) => inside(i, x, y)); if (old) return start(old);
    const p = look(x, y); if (photo && !p.free) { photo = false; if (!items.some((i) => i.kind)) style.kind = ""; }   // (there is a bubble after all: a page)
    const by = HELP && !inside({ place: p }, x, y) && beside(x, y);   // ("Translate one page": new words beside a bubble would land on the ones that are there)
    if (p.free && open && (!by || by.id === open)) return;        // a tap beside the bubbles ends the writing
    if (by) return start(by);
    const same = !p.free && items.find((i) => !i.place.free && Math.abs(i.place.x + i.place.w / 2 - p.x - p.w / 2) < p.w / 4 && Math.abs(i.place.y + i.place.h / 2 - p.y - p.h / 2) < p.h / 4); if (same) return start(same);
    start(Object.assign(empty(p), { meant: only || photo }, only && form), true);
  }
  const empty = (p) => ({ id: Date.now() + Math.random(), place: p, shape: p.free ? null : core.shapeOf(p.b.S, p.b.W, p.b.H), text: "", ...style, kind: p.free ? style.kind : "", tip: null, k: p.free && photo ? 1.9 : 1, dx: 0, dy: 0, clean: undefined, bare: false, lay: null });   // bare: without words it stays empty ("Translate one page"); else the picture's own come back
  const filled = ({ place, text }) => { const n = empty(place); n.text = text; n.clean = cleaned(place); n.lay = set(n); return Object.freeze(n); };   // words nobody typed
  let moved = false;                                              // the click a mouse sends after a drag is no tap
  const click = (e) => { if (moved) return void (moved = false); const r = pic.getBoundingClientRect(); tap((e.clientX - r.left) * W / r.width, (e.clientY - r.top) * H / r.height); };
  pic.addEventListener("click", click); $("lt-over").addEventListener("click", click);

  field.addEventListener("input", () => { grow(); write({ text: field.value }); });
  field.addEventListener("keydown", (e) => {
    if (e.isComposing || e.keyCode === 229) return;
    if (e.key === "Escape" || (e.key === "Enter" && (e.ctrlKey || e.metaKey || (!e.shiftKey && !coarse())))) { e.preventDefault(); end(); }
  });
  function end() { close(true); pic.focus({ preventScroll: true }); }
  $("lt-ok").addEventListener("click", () => { if (coarse()) close(true); else end(); });
  $("lt-out").addEventListener("click", () => { write({ text: "", kind: "", tip: null }); close(true); });
  const size = (by) => { const n = edit?.now; if (n?.lay) { const cap = 0.0226 * ref * FACE[n.face].k; write({ k: Math.max(0.2, Math.min(n.lay.size * by, n.lay.most) / cap) }); } };
  $("lt-less").addEventListener("click", () => size(1 / 1.12)); $("lt-more").addEventListener("click", () => size(1.12));
  for (const b of card.querySelectorAll("[data-face]")) b.addEventListener("click", () => { style.face = b.dataset.face; write({ face: style.face }); });
  for (const b of card.querySelectorAll("[data-kind]")) b.addEventListener("click", () => { style.kind = b.dataset.kind; write({ kind: style.kind, meant: true }); bring(); });
  $("lt-caps").addEventListener("click", () => { style.caps = !edit.now.caps; write({ caps: style.caps }); });
  $("lt-up").addEventListener("click", () => { style.up = !edit.now.up; form = null; write({ up: style.up, tall: false }); });
  // a button of the card keeps the text field awake, so that a phone's keyboard stays
  card.addEventListener("pointerdown", (e) => { if (e.target.closest(".lt-b")) e.preventDefault(); }); card.addEventListener("mousedown", (e) => { if (e.target.closest(".lt-b")) e.preventDefault(); });

  // ---------------------------------------------------------------- moving the words: by finger, mouse or arrow keys
  let drag = null;
  const shift = (dx, dy, join) => {
    const p = edit.now.place; if (!p.free) { dx = Math.max(-p.w / 2, Math.min(p.w / 2, dx)); dy = Math.max(-p.h / 2, Math.min(p.h / 2, dy)); }
    write({ dx, dy }, join);
  };
  // the words can be taken while they are written (then the bubble's edge is there to take, too) and at any time after that
  function hold(host, whose) {
    host.addEventListener("pointerdown", (e) => {
      const id = whose(e); if (!e.isPrimary || e.button > 0 || busy || id === undefined) return;
      if (host === mark) e.preventDefault(); try { host.setPointerCapture(e.pointerId); } catch (x) { /* the finger is gone already */ }
      drag = { id, x: e.clientX, y: e.clientY, on: false };
    });
    host.addEventListener("pointermove", (e) => { if (drag && e.isPrimary) pull(e); });
    for (const n of ["pointerup", "pointercancel"]) host.addEventListener(n, () => { const d = drag; drag = null; if (!d) return; moved = d.on; knob(); if (d.quiet) close(n === "pointerup", true); else if (n === "pointerup" && edit?.now.id === d.id && (d.on || host === mark)) field.focus({ preventScroll: true }); });
  }
  $("tl-stage").addEventListener("pointerdown", () => { moved = false; }, true);
  hold(mark, () => edit?.now.id); hold($("lt-over"), (e) => items.find((i) => String(i.id) === e.target.dataset.id)?.id);
  function pull(e) {
    const x = e.clientX - drag.x, y = e.clientY - drag.y, k = W / pic.clientWidth; if (!drag.on && Math.hypot(x, y) < (e.pointerType === "touch" ? 8 : 6)) return;
    if (!drag.on && edit?.now.id !== drag.id) {                   // not open just now: a change of its own, one step back with Undo
      close(true); const i = items.find((q) => q.id === drag.id); if (!i) return void (drag = null);
      edit = { was: i, now: { ...i }, steps: [] }; drag.quiet = true; mark.hidden = false; ring.hidden = true; outline(); place();
    }
    if (!edit) return void (drag = null);
    if (!drag.on) { drag.on = true; drag.dx = edit.now.dx; drag.dy = edit.now.dy; }
    let dx = drag.dx + x * k, dy = drag.dy + y * k; if (!edit.now.place.free && Math.hypot(dx, dy) < 5 * k) dx = dy = 0;   // back in the middle
    shift(dx, dy, drag);
  }
  // the tail's end: a ring to drag; it stands a little beyond the tip, so that a finger covers neither the tip nor the words
  const tail = $("lb-tip"); let pulls = null;
  function knob() {
    if (!tail) return; const n = edit?.now, t = n?.kind && n.lay && !drag?.on ? tipOf(n) : null; tail.hidden = !t; if (!t) return;
    const x = t[0] - n.lay.x, y = t[1] - n.lay.y, d = Math.hypot(x, y) || 1, far = 12 * W / (pic.clientWidth || W); pct(tail, Math.max(0, Math.min(W, t[0] + x / d * far)), Math.max(0, Math.min(H, t[1] + y / d * far)));
  }
  const tipTo = (x, y, join) => write({ tip: [Math.max(0, Math.min(W, x)), Math.max(0, Math.min(H, y))], meant: true }, join);
  // while it is pulled there is only the picture: the card and a phone's keyboard are away, and at the edge of the window the page moves on
  const onPic = (e) => { const r = pic.getBoundingClientRect(), k = W / r.width; return [(e.x - r.left) * k, (e.y - r.top) * k]; };
  function follow() { const [x, y] = onPic(pulls); tipTo(x + pulls.dx, y + pulls.dy, pulls); }
  function edge() {
    if (!pulls?.on || !edit) return; const [up, down] = room(), r = pic.getBoundingClientRect(), zone = 56, over = pulls.y > down - zone ? pulls.y - down + zone : pulls.y < up + zone ? pulls.y - up - zone : 0;
    if (over * (pulls.y - pulls.y0) > 0 && (over > 0 ? r.bottom > down - 8 : r.top < up)) { scrollBy({ top: Math.sign(over) * Math.min(14, 1 + Math.abs(over) / 4), behavior: "instant" }); follow(); }
    requestAnimationFrame(edge);
  }
  tail?.addEventListener("pointerdown", (e) => { if (!e.isPrimary || e.button > 0 || !edit) return; e.preventDefault(); try { tail.setPointerCapture(e.pointerId); } catch (x) { /* the finger is gone already */ } const t = tipOf(edit.now); pulls = { x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY, on: false }; const [x, y] = onPic(pulls); pulls.dx = t[0] - x; pulls.dy = t[1] - y; });
  tail?.addEventListener("pointermove", (e) => {
    if (!pulls || !e.isPrimary || !edit) return; pulls.x = e.clientX; pulls.y = e.clientY;
    if (!pulls.on) { if (Math.hypot(pulls.x - pulls.x0, pulls.y - pulls.y0) < 4) return; pulls.on = true; box.classList.add("pulling"); if (coarse()) field.blur(); requestAnimationFrame(edge); }
    follow();
  });
  for (const n of ["pointerup", "pointercancel"]) tail?.addEventListener(n, () => { if (pulls) { pulls = null; box.classList.remove("pulling"); bring(); } });
  tail?.addEventListener("keydown", (e) => { const a = ARROW[e.key]; if (a && edit) { e.preventDefault(); const t = tipOf(edit.now), s = (e.shiftKey ? 0.004 : 0.015) * ref; tipTo(t[0] + a[0] * s, t[1] + a[1] * s, "tail"); } else if (e.key === "Enter" || e.key === " ") { e.preventDefault(); field.focus(); } else if (e.key === "Escape") { e.preventDefault(); end(); } });
  const ARROW = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
  mark.addEventListener("keydown", (e) => {
    const a = ARROW[e.key]; if (a) { e.preventDefault(); const s = (e.shiftKey ? 0.002 : 0.006) * ref; shift(edit.now.dx + a[0] * s, edit.now.dy + a[1] * s, "arrows"); }
    else if (e.key === "Enter" || e.key === " ") { e.preventDefault(); field.focus(); } else if (e.key === "Escape") { e.preventDefault(); end(); }
  });

  // ---------------------------------------------------------------- without a mouse: a ring that walks over the page
  function round() { if (!spot) spot = [W / 2, Math.min(H / 2, W / 2)]; pct(ring, ...spot); ring.hidden = false; }
  pic.addEventListener("focus", () => { if (base && !edit && spot === null && pic.matches(":focus-visible")) round(); });
  pic.addEventListener("blur", () => { ring.hidden = true; });
  pic.addEventListener("keydown", (e) => {
    const a = ARROW[e.key]; if (a && base) {
      e.preventDefault(); const s = (e.shiftKey ? 0.006 : 0.03) * ref; if (!spot || ring.hidden) round(); else { spot = [Math.max(0, Math.min(W, spot[0] + a[0] * s)), Math.max(0, Math.min(H, spot[1] + a[1] * s))]; round(); }
      ring.scrollIntoView({ block: "nearest" });
    } else if ((e.key === "Enter" || e.key === " ") && spot) { e.preventDefault(); tap(...spot); }
  });
  /** Every text on the page as a button of its own, for the keyboard and for screen readers; a finger goes through to the page. Over
   *  the words themselves lies a clear patch to take them by: beside it a finger scrolls the page as always. */
  function list() {
    const over = items.filter((i) => i.lay).map((i) => { const s = document.createElement("span"), l = i.lay, m = 0.3 * l.size; s.dataset.id = i.id; pct(s, l.x - l.wide / 2 - m, l.y - l.tall / 2 - m, l.wide + 2 * m, l.tall + 2 * m); return s; });
    $("lt-over").replaceChildren(...over); $("lt-list").replaceChildren(...items.map((i) => {
      const b = document.createElement("button"), p = i.place, l = i.lay; b.type = "button"; b.textContent = i.text ? SAY.change(i.text) : SAY.bare; if (p.free) pct(b, l.x - l.wide / 2, l.y - l.tall / 2, l.wide, l.tall); else pct(b, p.x, p.y, p.w, p.h);
      b.addEventListener("click", () => { close(true); start(i); }); return b;
    }));
  }

  // ---------------------------------------------------------------- undo, saving
  function undo() {
    looking(false);
    if (edit?.steps.length) {                                     // the card is open: one step back, and the words stay
      const old = edit.steps.pop(), n = edit.now, was = { ...n }; for (const k of LOOKS) { if (n[k] !== old[k] && k in style) style[k] = old[k]; n[k] = old[k]; }
      edit.join = null; update(true, was); return bring();
    }
    if (edit && changed()) {
      if (edit.given || edit.now.text.trim()) return;
      const { was, now } = edit; edit = null; card.hidden = mark.hidden = true; knob(); box.classList.remove("writing", "lt-tight"); paint(now, ...(was ? [was] : [])); if (open()) say(items.length ? SAY.again : lead()); whole(); return buttons();
    }
    close(false); if (!past.length) return;
    const before = items; items = past.pop(); unsaved = items.length > 0; steps++; paint(...before.filter((i) => !items.includes(i)), ...items.filter((i) => !before.includes(i))); list(); buttons(); say(items.length ? SAY.again : lead()); whole();
  }
  $("tl-undo").addEventListener("click", undo);
  addEventListener("keydown", (e) => { if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === "z" && base && !/^(TEXTAREA|INPUT)$/.test(e.target.tagName) && !$("tl-done").hidden) { e.preventDefault(); undo(); } });

  /** Only the bubbles: the clear ground around them is cut away. */
  function cutOut() {
    const a = items.map(reach), x = Math.max(0, Math.floor(Math.min(...a.map((r) => r[0])))), y = Math.max(0, Math.floor(Math.min(...a.map((r) => r[1])))), c = document.createElement("canvas");
    c.width = Math.min(W, Math.ceil(Math.max(...a.map((r) => r[2])))) - x; c.height = Math.min(H, Math.ceil(Math.max(...a.map((r) => r[3])))) - y; c.getContext("2d").drawImage(pic, -x, -y); return c;
  }
  async function save(e) {
    if (saving) return false;
    saving = true; looking(false); const from = e?.currentTarget;
    try {
      close(true); let f = ready?.steps === steps ? ready.f : null; ready = null;
      if (!f && coming.size) await Promise.race([Promise.all(coming), new Promise((ok) => setTimeout(ok, 4000))]);   // letters on their way belong in the file
      const my = steps, done = () => { if (steps === my) unsaved = false; say(SAY.saved); HELP?.saved(from); return true; };           // (words written meanwhile are not in it)
      if (!f) {
        const b = await new Promise((ok) => (only ? cutOut() : pic).toBlob(ok, jpg ? "image/jpeg" : "image/png", 0.95)); if (!b) { say(SAY.fail); return false; }
        f = new File([b], name + (only ? "" : HELP?.end || SAY.file.end) + (jpg ? ".jpg" : ".png"), { type: b.type });   // (a photo saved as a PNG would be many times its size)
      }
      if (APPLE && navigator.canShare?.({ files: [f] })) {        // iPhone and iPad: their own sheet, with "Save Image" (Android's has none)
        try { await navigator.share({ files: [f] }); return done(); } catch (e) {
          if (e.name === "AbortError") return false;
          if (e.name === "NotAllowedError") { ready = { f, steps: my }; say(SAY.ready); return false; }   // the tap was too long ago: the file waits for the next one
        }
      }
      const a = document.createElement("a"), url = URL.createObjectURL(f); a.href = url; a.download = f.name; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 60000);
      return done();
    } finally { saving = false; }
  }
  $("tl-save").addEventListener("click", save); $("lt-save2").addEventListener("click", save);
  box.dataset.ready = "1";
  if ($("lb-only") && /^#[a-z]+-(tall|wide)/.test(location.hash)) alone(location.hash.slice(1));   // from the page with ready bubbles
})();
