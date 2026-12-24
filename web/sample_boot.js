// SPDX-License-Identifier: AGPL-3.0-only
// Runs in <head>, before the page is drawn: a link to a sample (?sample=s3-ko, the landing pages' cards) starts the
// sample's files now, so they come in while the page's scripts load; web/showcase.js opens the sample only once the page
// is ready (GET /api/info), and would ask for them only then. Asked here, all of /static/showcase/ (same origin, no
// credentials, no redirect), the same addresses web/showcase.js asks for:
//  - index.json, the sample's meta.json and its lines file: web/showcase.js takes these answers from here (scGet), once,
//    and checks them as it checks its own;
//  - once meta.json names the sample's language: its first page's two pictures (the project screen opens on page 1, side
//    by side: the original and the translation), which the page then shows from the browser's memory.
// SC_EARLY.picsDone settles once both pictures are in (or failed), or there are none to wait for, at the latest after
// PICS_WAIT ms: web/app.js adds the lettering fonts (a line's preview in its real font, asked at the browser's highest
// priority) only then, so they never take the line from the pictures.
// Another form of the address (an older ?sample=3, anything else) and nothing is asked here.
// The samples' pictures may come from a second host, <meta name="willtoon-media" content="https://<project>.pages.dev">
// (deploy/make_media.py builds what it serves): Cloudflare answers a pages.dev address from Seoul for the Korean networks
// that reach this site's own host only through Los Angeles, Tokyo or Hong Kong, and from Taipei or Kaohsiung for the
// Taiwanese networks that reach it through San Jose (measured from Korean and Taiwanese networks, 2026-12-19). Empty =
// all from this host, as before. Only the pictures move (the JSON files stay here), asked with crossorigin="anonymous"
// (the host sends Access-Control-Allow-Origin), so a canvas that reads one stays readable.
// Only for a browser set to Korea's or Taiwan's time zone (MEDIA_ZONES): elsewhere this host answers from nearby already
// (measured from the US, Europe, Japan: the second host is no faster there, needs a connection of its own, and its first
// answer for a picture after a deploy is about 0.2 s slower: it fetches the file first); the Korean networks measured
// all reach the second host in Seoul, the Taiwanese ones in Taipei or Kaohsiung.
// A second host that gives no picture within MEDIA_WAIT ms of the first one asked (a network that silently drops
// pages.dev: no error would ever come) counts as down too: the pictures still waiting come from this host. A sample
// link asks the sample's small thumbnail from it first (a preload, before the two large pictures), so a slow line still
// bringing the large pictures is not taken for a host that is down. A host that has answered and then gives nothing more
// (small pictures in, then the large ones never: a stalled edge, a middlebox holding longer transfers) counts as down
// once a picture the visitor waits for is still not in after MEDIA_STALL ms and nothing came from it in that time.
// Until the page's load event, a picture of the second host taken out of the page while still asked (the sample cards
// drawn again) is kept, so the switch moves it as well: it would hold the load event while its request lasts.
"use strict";
(function () {
  const m = (document.querySelector('meta[name="willtoon-media"]')?.content || "").trim();
  let tz = "";
  try { tz = Intl.DateTimeFormat().resolvedOptions().timeZone || ""; } catch (e) { /* (no time zone: this host) */ }
  const MEDIA_ZONES = ["Asia/Seoul", "Asia/Taipei"];
  const ok = MEDIA_ZONES.includes(tz) && (/^https:\/\/[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.pages\.dev$/.test(m)
    || (/^http:\/\/127\.0\.0\.1:[0-9]{2,5}$/.test(m) && location.hostname === "127.0.0.1"));   // (the local stand only)
  const MEDIA_WAIT = 3000, MEDIA_STALL = 8000;
  const media = { origin: ok ? m : "", down: false, ok: false, armed: false, last: 0 };
  window.WT_MEDIA = media;
  const ours = (u) => typeof u === "string" && u.startsWith(media.origin + "/showcase/");
  const here = (u) => "/static" + u.slice(media.origin.length);
  /** true for an address on the second host: its <img> / preload carries crossorigin="anonymous" */
  window.wtMediaCors = (u) => !!media.origin && typeof u === "string" && u.startsWith(media.origin + "/");
  /** a sample picture's folder address: the second host while it answers, else this one (the first call starts the
   *  MEDIA_WAIT clock; each call the stall watch) */
  let watch = 0, look = 0, idle = 0;   // the stall watch's timers and its looks with nothing asked (stallLook)
  window.wtMediaBase = () => {
    if (!media.origin || media.down) return "/static/showcase/";
    if (!media.armed) { media.armed = true; setTimeout(() => { if (!media.ok) mediaDown(); }, MEDIA_WAIT); }
    if (!watch) watch = setInterval(stallLook, 500);
    if (!look) look = setTimeout(stallLook, 0);   // (the picture about to be asked: its first sight noted at once)
    idle = 0;
    return media.origin + "/showcase/";
  };
  const gone = [];   // <img>s of the second host taken out of the page while asked, before the load event (see the top)
  /** the second host is down: every later picture from this host, and the ones still waiting move here now */
  function mediaDown() {
    if (media.down) return;
    media.down = true;
    clearInterval(watch);
    for (const el of [...document.querySelectorAll("img, link[rel=preload]"), ...gone]) {
      if (el instanceof HTMLImageElement && ours(el.currentSrc || el.src) && !el.complete) el.src = here(el.currentSrc || el.src);
      else if (el instanceof HTMLLinkElement && ours(el.href)) {   // (its onload / onerror stay; asked as the page's
        el.removeAttribute("crossorigin");                         // <img> then asks: without crossorigin)
        el.href = here(el.href);
      }
    }
    gone.length = 0;
  }
  /** a lazy <img> is asked only near the screen: one out of sight is not waited for */
  const inSight = (el) => { const r = el.getBoundingClientRect();
    return r.width > 0 && r.bottom > 0 && r.right > 0 && r.top < innerHeight && r.left < innerWidth; };
  /** the host stalls (see the top): twice a second while one of its pictures is asked (or not yet asked: a lazy one out
   *  of sight), and just after each new picture's address, each waited picture's first sight noted; one still waiting
   *  after MEDIA_STALL ms, with no picture from the host in that time -> mediaDown. Waited for: a preload still in the
   *  page (each removes itself once in), an <img> in the page not complete (a lazy one only in sight). 20 looks in a
   *  row with nothing asked stop the timer; the next picture's address starts it again */
  const since = new WeakMap();
  function stallLook() {
    look = 0;
    if (media.down) return;
    const now = Date.now();
    let asked = false;
    for (const el of document.querySelectorAll("img, link[rel=preload]")) {
      const img = el instanceof HTMLImageElement, u = img ? el.currentSrc || el.src : el.href;
      if (!ours(u) || (img && el.complete)) continue;
      asked = true;
      if (img && el.loading === "lazy" && !inSight(el)) continue;
      const s = since.get(el);
      if (!s || s.u !== u) since.set(el, { u, t: now });
      else if (now - s.t >= MEDIA_STALL && now - media.last >= MEDIA_STALL) { mediaDown(); return; }
    }
    if (asked) idle = 0;
    else if (++idle >= 20) { clearInterval(watch); watch = 0; }
  }
  if (!media.origin) return;
  if (document.readyState !== "complete") {   // (see the top: a picture asked and then taken out of the page)
    const mo = new MutationObserver((recs) => {
      if (media.down) return;
      for (const r of recs) for (const n of r.removedNodes) {
        if (!(n instanceof Element) || n.isConnected) continue;
        for (const im of n instanceof HTMLImageElement ? [n] : n.querySelectorAll("img")) {
          if (!im.complete && ours(im.currentSrc || im.src) && !gone.includes(im)) gone.push(im);
        }
      }
    });
    mo.observe(document.documentElement, { childList: true, subtree: true });
    addEventListener("load", () => { mo.disconnect(); gone.length = 0; }, { once: true });
  }
  // its connection opened now, while the page's scripts load (the left bar's sample cards ask for its thumbnails at once);
  // crossorigin as the pictures are asked: a connection for anonymous requests
  const pc = document.createElement("link");
  pc.rel = "preconnect"; pc.href = media.origin; pc.crossOrigin = "anonymous";
  document.head.appendChild(pc);
  // a picture the second host does not give (down, or a network's filter blocks pages.dev): the same picture from this
  // host at once, and every later one from here as well (the error of an <img> or a preload does not bubble: caught here)
  document.addEventListener("error", (e) => {
    const el = e.target;
    const u = el instanceof HTMLImageElement ? el.currentSrc || el.src : el instanceof HTMLLinkElement ? el.href : "";
    if (!ours(u)) return;
    if (el instanceof HTMLImageElement) el.src = here(u);
    mediaDown();
  }, true);
  // a picture the second host gave: it answers (the MEDIA_WAIT clock no longer counts; MEDIA_STALL counts from here)
  document.addEventListener("load", (e) => {
    const el = e.target;
    const u = el instanceof HTMLImageElement ? el.currentSrc || el.src : el instanceof HTMLLinkElement ? el.href : "";
    if (ours(u)) { media.ok = true; media.last = Date.now(); }
  }, true);
})();
(function () {
  let q = "";
  try { q = new URL(location.href).searchParams.get("sample") || ""; } catch (e) { return; }
  const id = /^(s[1-9][0-9]{0,2})-([a-z]{2}(?:-[a-z]{4})?)$/.exec(q);   // web/showcase.js SC_ID: <folder>-<language>
  if (!id) return;
  const base = "/static/showcase/", dir = id[1], lang = id[2];
  const PICS_WAIT = 6000;
  let picsEnd = () => {};
  const early = { files: {}, pics: [], picsDone: new Promise((r) => { picsEnd = r; }) };
  setTimeout(picsEnd, PICS_WAIT);
  window.SC_EARLY = early;
  const ask = (rel) => {
    const p = fetch(base + rel, { credentials: "omit", redirect: "error", priority: "high" });
    p.catch(() => {});   // (a failed one: web/showcase.js asks again)
    early.files[rel] = p;
    return p;
  };
  ask("index.json");
  ask(dir + "/lines/" + lang + ".json");
  ask(dir + "/meta.json")
    .then((r) => (r.ok ? r.clone().json() : null))
    .then((m) => {
      if (!m || m.v !== 1 || m.id !== dir || !Array.isArray(m.langs) || !m.langs.includes(lang) || !Array.isArray(m.pages) || !m.pages.length) return picsEnd();
      // (a preload: the page's <img> takes it as it is, whatever the file's Cache-Control says; its address with the
      // picture's "?v=" as web/showcase.js scVer makes it, or the page would ask again)
      const files = typeof m.files === "object" && m.files ? m.files : {};
      const tb = window.wtMediaBase();
      if (window.wtMediaCors(tb)) {   // the second host: this sample's small thumbnail first (see the top; its card shows it)
        const t = document.createElement("link");
        t.rel = "preload"; t.as = "image"; t.fetchPriority = "high"; t.crossOrigin = "anonymous";
        t.href = tb + dir + "/thumb.webp";
        t.onload = t.onerror = () => t.remove();
        document.head.appendChild(t);
      }
      let left = 2;
      for (const rel of ["src/001.webp", "out/" + lang + "/001.webp"]) {
        const h = Object.hasOwn(files, rel) ? files[rel] : null;
        const l = document.createElement("link");
        l.rel = "preload"; l.as = "image"; l.fetchPriority = "high";
        l.href = window.wtMediaBase() + dir + "/" + rel + (typeof h === "string" && /^[0-9a-f]{64}$/.test(h) ? "?v=" + h.slice(0, 16) : "");
        if (window.wtMediaCors(l.href)) l.crossOrigin = "anonymous";   // (as the page's <img> asks: the same request)
        l.onload = l.onerror = () => { l.remove(); if (--left === 0) picsEnd(); };   // (taken all the same)
        document.head.appendChild(l);
        early.pics.push(l);
      }
    })
    .catch(() => picsEnd());
})();
