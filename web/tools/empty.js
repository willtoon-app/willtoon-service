// SPDX-License-Identifier: AGPL-3.0-only
// The page "Empty the bubbles" (web/en/tools/empty-bubbles.html, written by tools/make_guides.py). The picture is opened here,
// worked on by web/tools/empty_worker.mjs in this browser, and saved from here: it is sent nowhere and kept nowhere.
"use strict";
(() => {
  const $ = (id) => document.getElementById(id), box = $("tl"), pic = $("tl-pic"), over = $("tl-over"), g = pic.getContext("2d", { willReadFrequently: true });
  const WORDS = window.TOOL_WORDS, GAP = WORDS?.gap ?? " ";       // (a page in another language brings its words along: words_<lang>.js, loaded before this file; GAP: what stands between two sentences)
  const SAY = {
    file: { ours: "example", end: "-empty" },                     // (what a saved picture is called)
    open: "Opening your page…", find: "Looking for the words…", first: "Getting the tool ready…", come: (n) => `Getting the tool ready… ${n} of about 9 MB`, again: "Save the picture",
    done: "Done. The words are gone.", art: "Words drawn on the picture itself usually stay as they are.",
    small: "Your picture was very big, so it is a little smaller now.",
    none: "We found no words in bubbles here. If you see some, rub them out yourself.",
    rubOn: "Rub over what should go. It works best inside bubbles.", rubTouch: "Rub over what should go. It works best inside bubbles. To scroll on, press “Finish rubbing” first.", rubOff: "Something left over? Press “Rub out” and wipe it away.",
    notPic: "This file did not open as a picture. A JPG, PNG or WebP works best.",
    book: "This is a whole book. Here it goes one picture at a time, so please choose a single page.",
    big: "This picture is too big for this page. Cut it into shorter pieces and try one of them.",
    one: "You dropped several pictures. This page takes one at a time, so this is the first.",
    later: "One picture at a time, please. When this one is done and saved, drop the next one.",
    broken: "This picture is damaged, most of it is missing. Please try another copy.", torn: "A part of this picture is missing in the file.",
    net: "This did not load. Please check your connection and try again.",
    fail: "That did not work on this device. A smaller picture or another browser may help.",
    look: "Show it as it was", lookBack: "Show the empty page", rub: "Rub out", rubEnd: "Finish rubbing",
    ...WORDS?.empty,
  };
  const PHONE = 16.7e6, DESK = 40e6, TALL = 16000, TALL_DESK = 32000;   // pixels, and the longest side; phones refuse a bigger picture without a word
  let worker = null, no = 0, wait = new Map(), name = "page", before = null, undo = [], busy = false, turn = 0, warm = false, jpg = false, loaded = 0;
  const apple = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  let hand = Promise.resolve();                                   // the strokes, one after the other
  const touch = () => matchMedia("(pointer: coarse)").matches || (navigator.maxTouchPoints > 0 && Math.min(screen.width, screen.height) < 900);

  // ---------------------------------------------------------------- the helper off the page's thread
  function call(m, move, part) {
    if (!worker) {
      worker = new Worker("/tools/empty_worker.mjs", { type: "module" });
      worker.onmessage = ({ data: d }) => { if (d.load !== undefined) return loading(d.load); const w = wait.get(d.id); if (!w) return; if (d.part !== undefined) return void w.part?.(d.part); wait.delete(d.id); d.ok ? w.ok(d) : w.no(new Error(d.why)); };
      worker.onerror = (e) => { const all = [...wait.values()]; wait.clear(); worker?.terminate(); worker = null; for (const w of all) w.no(new Error(e.message || "load")); };
    }
    return new Promise((ok, no_) => { m.id = ++no; wait.set(m.id, { ok, no: no_, part }); worker.postMessage(m, move || []); });
  }
  // a helper whose files did not come stays broken for good (the runtime remembers it): the next try gets a new one
  function fresh() { const all = [...wait.values()]; wait.clear(); worker?.terminate(); worker = null; warm = false; loaded = 0; for (const w of all) w.no(new Error("load")); }
  // the first page waits for less when the helper comes while the visitor is still choosing
  const getReady = () => { if (!warm) { warm = true; call({ do: "ready" }).catch(() => { warm = false; if (!wait.size) fresh(); }); } };

  // ---------------------------------------------------------------- what stands on the page
  const say = (t) => { $("tl-say").textContent = t; };
  function show(state) { box.dataset.state = state; $("tl-start").hidden = state !== "start"; $("tl-work").hidden = state !== "work"; $("tl-done").hidden = state !== "done"; }
  function sorry(t) { show("start"); $("tl-sorry").textContent = t; $("tl-sorry").hidden = false; }
  // the tool's own files, once (the browser keeps them): the bar moves with them, and the line under it says so
  function loading(p) { loaded = p; if (box.dataset.state === "work") { part(Math.max(0.02, p), p === 1 ? SAY.find : p * 9 < 1 ? SAY.first : SAY.come(Math.floor(p * 9))); $("tl-slow").hidden = p >= 1; } }
  function part(p, t) { $("tl-bar").value = p; if (t) $("tl-doing").textContent = t; }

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
  // how much of it is there? from the foot up, rows of one flat colour are missing (of 200; as in letter.js)
  function there(i) {
    const t = document.createElement("canvas"), q = t.getContext("2d", { willReadFrequently: true }); t.width = 40; t.height = 200; q.fillStyle = "#fff"; q.fillRect(0, 0, 40, 200); q.drawImage(i, 0, 0, 40, 200); const d = q.getImageData(0, 0, 40, 200).data; let r = 199;
    while (r >= 0) { let flat = true; for (let x = r * 160; x < r * 160 + 160 && flat; x += 4) flat = Math.abs(d[x] - d[31840]) + Math.abs(d[x + 1] - d[31841]) + Math.abs(d[x + 2] - d[31842]) < 12; if (!flat) break; r--; }
    return r;
  }
  async function opened(blob) {
    try { return await createImageBitmap(blob); } catch (e) { /* some browsers open more kinds as an <img> */ }
    const url = URL.createObjectURL(blob);
    try { const i = new Image(); i.src = url; await i.decode(); if (!i.naturalWidth) throw new Error("no size"); return i; } finally { setTimeout(() => URL.revokeObjectURL(url), 1000); }
  }

  async function begin(blob, title, more) {
    if (busy) return;
    busy = true; await hand; looking(false); const my = ++turn, stay = box.dataset.state === "done";
    const no_ = (t) => { if (!stay) return sorry(t); show("done"); say(t); };   // the finished page is still there
    $("tl-sorry").hidden = true; show("work"); part(0.02, SAY.open); $("tl-slow").hidden = true;
    try {
      if (/\.(cbz|cbr|cb7|zip|rar|7z|pdf|epub)$/i.test(title)) return no_(SAY.book);
      let i, short; try { short = await torn(blob); i = await opened(short === "jpg" ? ended(blob) : blob); } catch (e) { return no_(SAY.notPic); }
      if (short) { const r = there(i); if (r < 60) return no_(SAY.broken); short = r <= 197; }   // (above: only the end mark was missing, the picture is whole)
      const w0 = i.width || i.naturalWidth, h0 = i.height || i.naturalHeight, phone = touch();
      const k = Math.min(1, Math.sqrt((phone ? PHONE : DESK) / (w0 * h0)), (phone ? TALL : TALL_DESK) / Math.max(w0, h0));   // a photo from a new phone: made smaller
      if (!(k >= (Math.max(w0, h0) > 3 * Math.min(w0, h0) ? 0.6 : 0.4))) return no_(SAY.big);   // (a long strip has small letters, a photo of one page has not)
      const w = Math.floor(w0 * k), h = Math.floor(h0 * k);
      pic.width = w; pic.height = h; g.fillStyle = "#fff"; g.fillRect(0, 0, w, h); g.imageSmoothingQuality = "high"; g.drawImage(i, 0, 0, w, h); i.close?.(); jpg = blob.type === "image/jpeg";
      let d; try { d = g.getImageData(0, 0, w, h); } catch (e) { return sorry(SAY.big); }
      if (!d.data[3]) return sorry(SAY.big);                      // a browser that gave no room for the picture
      before = new ImageData(new Uint8ClampedArray(d.data), w, h); undo = []; name = (title.replace(/\.[^.]*$/, "") || "page").slice(0, 80);
      if (loaded < 1) loading(loaded); else part(0.05, SAY.find);
      const r = await call({ do: "empty", px: d.data.buffer, w, h }, [d.data.buffer], (p) => { $("tl-slow").hidden = true; part(p, SAY.find); });
      if (my !== turn) return;
      g.putImageData(new ImageData(new Uint8ClampedArray(r.px), w, h), 0, 0);
      over.width = w; over.height = h; rubbing(false); looking(false); $("tl-undo").disabled = true; show("done");
      say([r.done ? SAY.done : SAY.none, r.done && r.left && SAY.art, k < 1 && SAY.small, short && SAY.torn, more && SAY.one].filter(Boolean).join(GAP)); $("tl-hint").textContent = SAY.rubOff;
      $("tl-save").focus({ preventScroll: true });
      box.scrollIntoView({ block: "start", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
    } catch (e) { fresh(); sorry(/fetch|network|load|import/i.test(e.message) || !navigator.onLine ? SAY.net : SAY.fail); } finally { busy = false; }
  }

  // ---------------------------------------------------------------- choosing, dropping, pasting a picture
  // one more while the first is at work: a friendly line, which stays beside the finished page (taking its turn it would push that page away unsaved)
  const take = (f, title, more) => { if (!busy) return begin(f, title, more); $("tl-sorry").textContent = SAY.later; $("tl-sorry").hidden = false; };
  $("tl-file").addEventListener("change", (e) => { const f = e.target.files[0]; e.target.value = ""; if (f) take(f, f.name); });
  for (const t of ["pointerenter", "focusin", "touchstart"]) $("tl-drop").addEventListener(t, getReady, { passive: true });
  addEventListener("dragover", (e) => { if ([...e.dataTransfer?.types || []].includes("Files")) { e.preventDefault(); getReady(); box.classList.add("over"); } });
  addEventListener("dragleave", (e) => { if (!e.relatedTarget) box.classList.remove("over"); });
  addEventListener("drop", (e) => { box.classList.remove("over"); const f = e.dataTransfer?.files[0]; if (f) { e.preventDefault(); take(f, f.name, e.dataTransfer.files.length > 1); } });
  addEventListener("paste", (e) => { const f = [...e.clipboardData?.files || []].find((x) => x.type.startsWith("image/")); if (f) take(f, f.name || "page.png"); });
  $("tl-example").addEventListener("click", async () => {
    const my = ++turn; $("tl-sorry").hidden = true; show("work"); part(0.02, SAY.open); $("tl-slow").hidden = true; getReady();   // (on a slow line the page itself takes its time)
    let b = null; try { const r = await fetch("/en/tools/empty-example.webp"); if (!r.ok) throw new Error("load"); b = await r.blob(); } catch (e) { /* said below */ }
    if (my !== turn || busy) return;                              // the visitor's own picture was quicker
    if (b) begin(b, SAY.file.ours + ".webp"); else sorry(SAY.net);
  });
  $("tl-again").addEventListener("click", () => { looking(false); $("tl-sorry").hidden = true; turn++; before = null; undo = []; rubbing(false); show("start"); $("tl-file").focus({ preventScroll: true }); });

  // ---------------------------------------------------------------- saving
  $("tl-save").addEventListener("click", async () => {
    const my = turn; await hand; if (my !== turn) return;
    looking(false);
    pic.toBlob(async (b) => {
      if (!b) return say(SAY.fail);
      const f = new File([b], name + SAY.file.end + (jpg ? ".jpg" : ".png"), { type: b.type });
      if (apple && navigator.canShare?.({ files: [f] })) {     // iPhone and iPad: their own sheet, with "Save Image" (Android's has none)
        try { return void await navigator.share({ files: [f] }); } catch (e) { if (e.name === "AbortError") return; }
      }
      const a = document.createElement("a"), url = URL.createObjectURL(b); a.href = url; a.download = f.name; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 60000);
    }, jpg ? "image/jpeg" : "image/png", 0.95);                 // (a photo saved as a PNG would be many times its size)
  });

  // ---------------------------------------------------------------- the page as it was, for a look
  let kept = null;
  function looking(on) {
    if (on === !!kept) return;
    if (on) { kept = g.getImageData(0, 0, pic.width, pic.height); g.putImageData(before, 0, 0); } else { g.putImageData(kept, 0, 0); kept = null; }
    $("tl-look").setAttribute("aria-pressed", String(on)); $("tl-look").textContent = on ? SAY.lookBack : SAY.look;
  }
  $("tl-look").addEventListener("click", async () => { const my = turn; rubbing(false); await hand; if (my === turn) looking(!kept); });

  // ---------------------------------------------------------------- rubbing something out by hand
  let rub = false, line = null; const o = over.getContext("2d");
  function rubbing(on) { rub = on; $("tl-rub").setAttribute("aria-pressed", String(on)); $("tl-stage").classList.toggle("rub", on); box.classList.toggle("rubbing", on); $("tl-rub").textContent = on ? SAY.rubEnd : SAY.rub; $("tl-hint").textContent = on ? (touch() ? SAY.rubTouch : SAY.rubOn) : SAY.rubOff; if (!on) o.clearRect(0, 0, over.width, over.height); }
  $("tl-rub").addEventListener("click", () => { looking(false); rubbing(!rub); });
  const spot = (e) => { const r = over.getBoundingClientRect(); return [(e.clientX - r.left) * over.width / r.width, (e.clientY - r.top) * over.height / r.height]; };
  function stroke(c, pts, wide) { c.lineCap = c.lineJoin = "round"; c.lineWidth = wide; c.beginPath(); c.moveTo(...pts[0]); for (const p of pts) c.lineTo(...p); if (pts.length === 1) c.lineTo(pts[0][0] + 0.1, pts[0][1]); c.stroke(); }
  over.addEventListener("pointerdown", (e) => {
    if (line && !e.isPrimary) { line = null; return o.clearRect(0, 0, over.width, over.height); }   // a second finger: no rubbing
    if (!rub || busy || line || !e.isPrimary) return;
    over.setPointerCapture(e.pointerId); line = { pts: [spot(e)], wide: 26 * over.width / over.getBoundingClientRect().width }; o.strokeStyle = "rgba(194, 56, 31, .45)"; stroke(o, line.pts, line.wide);
  });
  // before a stroke the mouse shows how wide it rubs
  over.addEventListener("pointermove", (e) => { if (!rub || line || busy || e.pointerType !== "mouse") return; const [x, y] = spot(e), k = over.width / over.getBoundingClientRect().width; o.clearRect(0, 0, over.width, over.height); o.beginPath(); o.arc(x, y, 13 * k, 0, 7); o.lineWidth = 2 * k; o.strokeStyle = "rgba(194, 56, 31, .9)"; o.stroke(); });
  over.addEventListener("pointerleave", () => { if (!line) o.clearRect(0, 0, over.width, over.height); });
  over.addEventListener("pointermove", (e) => { if (!line || !e.isPrimary) return; line.pts.push(spot(e)); o.clearRect(0, 0, over.width, over.height); stroke(o, line.pts, line.wide); });
  over.addEventListener("pointercancel", () => { line = null; o.clearRect(0, 0, over.width, over.height); });
  over.addEventListener("pointerup", async (e) => {
    if (!line || !e.isPrimary) return;
    const l = line, my = turn; line = null; await (hand = hand.then(() => wipe(l, my)));
  });
  async function wipe({ pts, wide }, my) {
    if (my !== turn) return;
    const W = pic.width, H = pic.height, pad = Math.ceil(wide * 2);
    const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]), x = Math.max(0, Math.floor(Math.min(...xs) - pad)), y = Math.max(0, Math.floor(Math.min(...ys) - pad));
    const w = Math.min(W, Math.ceil(Math.max(...xs) + pad)) - x, h = Math.min(H, Math.ceil(Math.max(...ys) + pad)) - y;
    try {
      if (w < 1 || h < 1) return;
      const c = document.createElement("canvas"); c.width = w; c.height = h; const m = c.getContext("2d"); m.translate(-x, -y); stroke(m, pts, wide);
      const on = m.getImageData(0, 0, w, h).data, mask = new Uint8Array(w * h); for (let i = 0; i < mask.length; i++) mask[i] = on[i * 4 + 3] > 127 ? 1 : 0;
      const was = g.getImageData(x, y, w, h), d = new Uint8ClampedArray(was.data);
      const r = await call({ do: "rub", px: d.buffer, w, h, mask: mask.buffer, whole: [W, H] }, [d.buffer, mask.buffer]);
      if (my !== turn) return;
      if (r.any) { g.putImageData(new ImageData(new Uint8ClampedArray(r.px), w, h), x, y); undo.push({ was, x, y }); while (undo.length > 1 && (undo.length > 30 || undo.reduce((n, u) => n + u.was.data.length, 0) > (touch() ? 64e6 : 256e6))) undo.shift(); $("tl-undo").disabled = false; }
    } catch (err) { say(SAY.fail); } finally { if (!line) o.clearRect(0, 0, over.width, over.height); }
  }
  $("tl-undo").addEventListener("click", async () => { const my = turn; await hand; if (busy || my !== turn) return; const u = undo.pop(); if (!u) return; looking(false); g.putImageData(u.was, u.x, u.y); $("tl-undo").disabled = !undo.length; });
  // a link pressed beside a finished page opens in its own tab: the page stays
  addEventListener("click", (e) => { const l = e.target.closest?.("a[href]"); if (l && !l.download && box.dataset.state === "done" && !l.getAttribute("href").startsWith("#")) { l.target = "_blank"; l.rel = "noopener"; } }, true);
  box.dataset.ready = "1";
})();
