// SPDX-License-Identifier: AGPL-3.0-only
// The page "Translate one page" (web/en/tools/translate-comic-page.html, written by tools/make_guides.py). Opening the picture,
// the bubbles to tap, changing the words, Undo and saving are "Put text into bubbles" (web/tools/letter.js, loaded after this file):
// it hands an opened page to run() here and gets back which bubble says what in English.
// The page itself stays on the visitor's device. The bubbles are found here (web/tools/empty_worker.mjs, translate_core.mjs) and
// cut out; what lies outside a bubble is painted over; the cut-outs are locked with a key made for this one page (web/crypto.js) and
// sent to our service (deploy/worker/src/onepage.js), which has them read and translated. The answer comes back locked with the
// same key. Its words are drawn as plain text, never taken for HTML. Nothing is kept in this browser.
"use strict";
window.wtTranslate = (() => {
  const $ = (id) => document.getElementById(id);
  const APPLE = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);   // (there a picture goes where the visitor says)
  const MORE = " Don’t want to wait? With a free Willtoon account, the 300 free credits a month cover one project of up to 14 pages.";   // the pricing page's words
  const WORDS = window.TOOL_WORDS?.translate;                     // (another language's words: words_<lang>.js, loaded before this file; what comes back is English everywhere)
  const say = {
    first: "Here it is in English. With only one page to go by, a name or a joke can come out wrong. Tap a bubble to change it.",
    again: "Tap a bubble to change its words.", next: "Good. Tap another bubble, or save the picture.", nextPhone: "Good. Tap another bubble. Save the picture before you leave this page.",
    saved: "Saved. You will find it in your downloads.", savedApple: "Saved. You can go on changing words if you like.",
    ours: "This is our own page, translated beforehand; two lines are corrected by hand. The drawn sounds stay in Korean here. Tap a bubble to change its words, or try a page of your own.",
    none: "There are no speech bubbles with words in this picture. A clean, printed page works best.",
    english: "Nothing here needed a translation. This page is for comics in Japanese or Korean.",
    many: "This page has very many bubbles, so the last ones are still as they were.",
    visitor: "The three free pages for your internet connection are used up. New ones come within 24 hours." + MORE,
    day: "Today’s free pages are all taken. New ones come every day." + MORE,
    failing: "This is not working for you today, sorry. Please try again tomorrow.",
    off: "The translator is taking a break. Please come back a little later.",
    check: "The quick check did not work. Please try once more.",
    old: "Please load this page again and try once more.",
    late: "The connection was gone for a long time, and this page is no longer there. Please try it again.",
    failed: "That did not work, and it does not count as one of your pages. Please try again.",
    look: "Show it as it was", lookBack: "Show the English page", linked: "Link copied.",
    file: { ours: "example", end: "-english" },                   // (what a saved picture is called: the pair letter.js asks for)
    ...WORDS?.say,
  };
  if (APPLE) say.saved = say.savedApple;
  const DOING = { open: "Opening your page…", load: "Getting ready…", find: "Finding the speech bubbles…", send: "Translating…", gone: "The connection is gone. This goes on by itself as soon as it is back.", ...WORDS?.doing };
  const AGAIN = ["net", "check", "late", "failed"];                // the same picture can work the next time: the page offers "Try again"
  const LINE = { onepage_visitor: "visitor", onepage_failing: "failing", onepage_day: "day", onepage_off: "off", onepage_check_failed: "check", onepage_check_unavailable: "check", onepage_no_check: "check" };
  const wait = (ms) => new Promise((ok) => setTimeout(ok, ms));
  /** An end with a line of its own for the visitor (letter.js shows say[line]). */
  const stop = (line) => { if (line === "visitor" || line === "day") $("tt-more").hidden = false; return Object.assign(new Error(line), { line }); };
  const bar = (p, t) => { $("tl-bar").value = p; if (t && $("tl-doing").textContent !== t) $("tl-doing").textContent = t; };

  // ---------------------------------------------------------------- the helper off the page's thread (its files come once)
  let worker = null, waiting = null;
  function ask(m, move) {
    if (!worker) {
      worker = new Worker("/tools/empty_worker.mjs", { type: "module" });
      worker.onmessage = ({ data: d }) => { if (!waiting) return; if (d.load !== undefined) return waiting.load(d.load); if (d.part !== undefined) return waiting.part(d.part); const w = waiting; waiting = null; d.ok ? w.ok(d) : drop(w, d.why); };
      worker.onerror = (e) => { const w = waiting; waiting = null; drop(w, e.message); };
    }
    return new Promise((ok, no) => {
      waiting = { ok, no, load: (p) => { $("tl-slow").hidden = p >= 1; bar(0.05 + 0.35 * p, p < 1 ? DOING.load : DOING.find); }, part: (p) => { $("tl-slow").hidden = true; bar(0.4 + 0.3 * p, DOING.find); } };
      worker.postMessage({ id: 1, ...m }, move);
    });
  }
  // a helper whose files did not come stays broken for good: the next try gets a new one
  function drop(w, why) { worker?.terminate(); worker = null; w?.no(/load|fetch|import|network/i.test(why || "load") ? stop("net") : new Error(why)); }

  // ---------------------------------------------------------------- our service
  const refused = (d, status) => Object.assign(stop(LINE[d?.code] || (d?.code ? "failed" : "net")), { code: d?.code, status });   // (no word of ours: something on the way answered, the page may have arrived)
  async function got(url, o) { let r; try { r = await fetch(url, { signal: AbortSignal.timeout?.(10000), ...o }); } catch (e) { throw stop("net"); } const d = await r.json().catch(() => null); if (!r.ok) throw refused(d, r.status); if (!d) throw stop("net"); return d; }
  /** A question that changes nothing over there, asked up to three times: once more after 3 seconds without an answer (the first may still
   *  come: a slow line is not a broken one), and shortly after a broken line. The first answer counts; a word of ours is final. */
  const sure = (url, o) => new Promise((ok, no) => {
    let n = 0, open = 0, t, over = false; const end = (f, x) => { over = true; clearTimeout(t); f(x); };
    const next = (ms) => { clearTimeout(t); if (n < 3) t = setTimeout(ask, ms); };
    function ask() {
      n++; open++; next(3000);
      got(url, o).then((d) => over || end(ok, d), (e) => { open--; if (over) return; if (e.code || navigator.onLine === false || (n > 2 && !open)) end(no, e); else next(400); });
    }
    ask();
  });
  /** The cut-outs on their way. here() is called while they move: a slow line is not a broken one; 20 seconds without a move are. */
  const post = (url, body, headers, here) => new Promise((ok, no) => {
    const x = new XMLHttpRequest(); let t; const alive = () => { clearTimeout(t); t = setTimeout(() => x.abort(), 20000); };
    x.open("POST", url); for (const [k, v] of Object.entries(headers)) x.setRequestHeader(k, v);
    x.upload.onprogress = () => { here(); alive(); };
    x.onloadend = () => { clearTimeout(t); if (!x.status) return no(stop("net")); let d = null; try { d = JSON.parse(x.responseText); } catch (e) { /* no answer of ours */ } x.status < 300 ? ok(d) : no(refused(d, x.status)); };
    alive(); x.send(body);
  });
  /** Is the tool on, is a page left today, and with which key does one lock? Asked before any work. */
  async function service() {
    const rel = await sure("/release.json", { cache: "no-cache" }), api = rel.origins?.api; if (!api) throw stop("off");
    const [keys, s] = await Promise.all([sure("/pipeline_keys.json", { cache: "no-cache" }), sure(api + "/api/onepage", { cache: "no-store" })]), since = performance.now();
    if (!s.on) throw stop("off"); if (!s.left) throw stop("day");
    let key; try { key = WTCrypto.pinnedKey(keys, s); } catch (e) { throw stop("old"); }
    return { api, key, now: () => s.now + Math.floor((performance.now() - since) / 1000) };
  }
  /** The check that a person is here, in a frame of our service's own address: out of sight unless a click is wanted.
   *  -> { answer(again): its answer, good for one page (an old one is renewed by itself; again: the line was gone, a check that
   *  came to nothing begins anew), end() } */
  function person(api) {
    const f = $("tt-check"), from = new URL(api).origin; let token = "", bad = null, till = 0;
    const quiet = () => { f.style.height = "0"; $("tt-tick").hidden = true; };
    const hear = (e) => {
      const d = e.data; if (e.source !== f.contentWindow || e.origin !== from || d?.wt !== "onepage-check") return;
      if (typeof d.token === "string") { token = d.token; quiet(); }
      else if (d.state === "interactive") { f.style.height = Math.max(50, Math.min(200, Number(d.h) || 65)) + "px"; $("tt-tick").hidden = false; till = performance.now() + 300000; }
      else if (d.state === "quiet") quiet();
      else if (d.state === "expired") { token = ""; till = performance.now() + 40000; }
      else if (d.state === "error") bad = stop("check");
    };
    const load = () => { bad = null; till = performance.now() + 40000; quiet(); f.src = api + "/api/onepage/check?" + new URLSearchParams({ origin: location.origin, lang: document.documentElement.lang, theme: "light" }); };
    if (from === location.origin) throw stop("off");              // never on the page's own address (as web/contact.js)
    addEventListener("message", hear); load();
    return {
      async answer(again) {
        if (again && !token) load();
        while (!token) {
          if (navigator.onLine === false) throw stop("net");
          if (bad || performance.now() > till) { await got(api + "/api/onepage", { cache: "no-store" }); throw bad || stop("check"); }   // (or is it the line? then that is said)
          await wait(150);
        }
        return token;
      },
      end() { removeEventListener("message", hear); quiet(); f.src = "about:blank"; },
    };
  }

  // ---------------------------------------------------------------- the cut-outs
  /** One bubble's words, cut out of the page; what is not this bubble gets the bubble's own colour. -> JPEG, base64 */
  async function cut(base, { p, box }, side, quality) {
    const m = 8 / p.f, x = Math.max(0, Math.floor(box[0] - m)), y = Math.max(0, Math.floor(box[1] - m)), w = Math.min(base.width, Math.ceil(box[2] + m)) - x, h = Math.min(base.height, Math.ceil(box[3] + m)) - y;
    const k = Math.min(2, side / Math.max(w, h)), c = document.createElement("canvas"), g = c.getContext("2d", { willReadFrequently: true }); c.width = Math.max(8, Math.round(w * k)); c.height = Math.max(8, Math.round(h * k));
    g.imageSmoothingQuality = "high"; g.drawImage(base, x, y, w, h, 0, 0, c.width, c.height);
    const d = g.getImageData(0, 0, c.width, c.height), { S, W, H } = p.b;
    for (let j = 0; j < c.height; j++) for (let i = 0; i < c.width; i++) {
      const a = Math.floor((x + (i + 0.5) * w / c.width - p.x) / p.cell), b = Math.floor((y + (j + 0.5) * h / c.height - p.y) / p.cell);
      if (a < 0 || b < 0 || a >= W || b >= H || !S[b * W + a]) { const o = (j * c.width + i) * 4; d.data[o] = p.paper[0]; d.data[o + 1] = p.paper[1]; d.data[o + 2] = p.paper[2]; }
    }
    g.putImageData(d, 0, 0); return c.toDataURL("image/jpeg", quality).split(",")[1];
  }
  const url64 = (s) => btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  const bytes = (s) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));

  let atWork = false;                                              // (a page left now would be lost: letter.js asks first)
  let last = null;                                                 // the page sent last, until its end is known: "Try again" asks for it before it begins a new one
  /** The cut-outs locked, sent, and the answer opened. -> [{ kind, en }], one for each.
   *  When the line breaks this goes on by itself: whatever had not arrived goes once more, under the same number (over there a number is
   *  begun and counted once), and the answer is asked for until it is here. After 20 seconds without a word the visitor is told. */
  async function translated(cuts, S, who) {
    const text = JSON.stringify({ v: 1, cuts }), old = last?.text === text ? last : null; last = null;
    const job = old?.job || [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, "0")).join(""), user = "onepage", at = S.api + "/api/onepage/" + job;
    const { ak } = old || await WTCrypto.makeAccountKey(), { ck, wrapped } = old || await WTCrypto.makeProjectKey(ak, { user, job });
    const body = old ? null : await WTCrypto.encryptBytes(ck, new TextEncoder().encode(text), { job, name: "cuts" }), mine = { text, job, ak, ck, wrapped };
    const t = performance.now(); let sent = !!old, times = 0, heard = Date.now(), gap = 0;
    const here = () => { const now = Date.now(); gap = Math.max(gap, now - heard); heard = now; };
    const send = async ({ api, key, now }) => {
      const token = await who.answer(times++ > 0); here();
      const envelope = await WTCrypto.sealTask(key, { ak, wrapped, user, job, action: "onepage", time: now() });
      atWork = true; last = mine; await post(api + "/api/onepage", body, { "Content-Type": "application/octet-stream", "X-Page": job, "X-Check": token, "X-Envelope": url64(JSON.stringify(envelope)) }, here);
    };
    const look = async () => { try { const r = await got(at, { cache: "no-store" }); here(); return r; } catch (e) { e.line = "net"; throw e; } };   // (also a fault of ours: the page may be ready all the same)
    try {
      if (old) { atWork = true; last = mine; }
      for (let n = old ? 1 : 0; ; n++) {
        let r = null;
        try {
          if (n) { await wait(2000); r = await look(); }
          if (!sent && (!r || r.state === "failed")) { await send(n ? await service() : S); here(); r = null; }
          sent = true;
        } catch (e) {
          if (e.code === "onepage_again") { sent = true; continue; }     // it had arrived
          if (e.line !== "net" || (!sent && times > 5)) throw e;
          if (Date.now() - heard > 170000 && e.status) throw stop("late");
          if (Date.now() - heard > 20000) bar($("tl-bar").value, DOING.gone);
          continue;
        }
        bar(0.72 + 0.26 * (1 - Math.exp((t - performance.now()) / 12000)), DOING.send);
        if (!r || r.state === "working") continue;
        last = null; if (r.state !== "done" && old) return await translated(cuts, S, who);   // (it had not arrived, or did not work: now a new one)
        if (r.state !== "done") throw stop(gap > 840000 ? "late" : "failed");   // (over there an answer waits for a quarter of an hour at least)
        const d = await WTCrypto.decryptJSON(ck, bytes(r.words), { job, name: "words" });
        fetch(at, { method: "DELETE", keepalive: true }).catch(() => {});   // we have the words: over there they go at once
        return d.words;
      }
    } finally { atWork = false; }
  }

  // ---------------------------------------------------------------- one page
  /** { base: the opened page, a canvas; ref: its measure; ours: our own example; look: letter.js, the bubble at a place }
   *  -> { words: [{ place, text }], line: a word of `say` } ; an Error with a .line when there is nothing to show */
  async function run({ base, ref, ours, look }) {
    const W = base.width, H = base.height;
    if (ours) { const words = (await sure("/en/tools/translate-example.json")).words.map((o) => ({ place: look(o.x * W, o.y * H), text: o.en })); return { words: words.filter((o) => !o.place.free), line: "ours" }; }
    const f = Math.min(1, 1600 / ref), w = Math.round(W * f), h = Math.round(H * f), c = document.createElement("canvas"), g = c.getContext("2d", { willReadFrequently: true }); c.width = w; c.height = h;
    g.imageSmoothingQuality = "high"; g.drawImage(base, 0, 0, w, h); const px = g.getImageData(0, 0, w, h).data; c.width = c.height = 1;
    const S = await service(), who = person(S.api);               // (it checks while the bubbles are looked for)
    try {
    const { list, more } = await ask({ do: "bubbles", px: px.buffer, w, h, ref: ref * f }, [px.buffer]); if (!list.length) throw stop("none");
    const all = list.map(({ b, top, box }) => ({ p: { b, f, x: b.x0 / f, y: (b.y0 + top) / f, w: b.W * b.g / f, h: b.H * b.g / f, cell: b.g / f, paper: b.paper }, box: box.map((v) => v / f) }));
    bar(0.7, DOING.send); let cuts = [];
    for (const [side, q] of [[640, 0.9], [512, 0.82], [400, 0.7]]) { cuts = []; for (const o of all) cuts.push(await cut(base, o, side, q)); if (cuts.reduce((a, s) => a + s.length, 0) < 2e6) break; }
    const said = await translated(cuts, S, who), words = all.map((o, i) => ({ place: o.p, text: said[i]?.kind === "speech" ? String(said[i].en || "").replace(/\s+/g, " ").trim().slice(0, 300) : "" })).filter((o) => o.text);
    if (!words.length) throw stop("english");
    return { words, line: more ? "many" : "" };
    } finally { who.end(); }
  }
  // ---------------------------------------------------------------- around the page: our own example, and what stands there after saving
  /** Beside our own example the way to a page of one's own comes first, saving second. */
  function whose(ours) { $("tl").classList.toggle("ours", ours); for (const i of ["tl-save", "lt-save2"]) $(i).classList.toggle("ghost", ours); }
  for (const b of document.querySelectorAll(".tt-own")) b.addEventListener("click", () => $("tl-file").click());
  /** A page of the visitor's own is saved: one quiet line under the button that was pressed. What is passed on is this tool's address, nothing else. */
  function saved(from) { if (!from || $("tl").classList.contains("ours")) return; const s = $("tt-share"); $("tt-sent").textContent = ""; from.closest(".tl-bar2").after(s); s.hidden = false; }
  $("tt-send").addEventListener("click", async () => {
    const url = location.origin + location.pathname, told = (t) => { $("tt-sent").textContent = t; };
    if (navigator.share) try { return void await navigator.share({ url }); } catch (e) { if (e.name === "AbortError") return; }
    try { await navigator.clipboard.writeText(url); told(say.linked); } catch (e) { told(url); }   // (then it stands there to be copied by hand)
  });
  return {
    whose, saved, say, example: "/en/tools/translate-example.webp", end: say.file.end,
    begin() { $("tt-share").hidden = $("tt-more").hidden = true; $("tl-slow").hidden = true; bar(0.03, DOING.open); }, run, atWork: () => atWork, again: (line) => !line || AGAIN.includes(line),
  };
})();
