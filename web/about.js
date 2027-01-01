// SPDX-License-Identifier: AGPL-3.0-only
// The bottom bar (#legal-foot), its "Useful tools" box (on willtoon.com our own free tools first, then the external ones) and the way into the "Why Willtoon?" window. The tools
// box's conditions:
// general-purpose open-source tools only, no comic-site names or addresses, no fetch-then-upload button,
// "for files you have the right to use" with the notice, no money from any tool, no link to a site that hosts comics.
// Its words: web/about_i18n.js. One code base, two versions:
//   the hosted site (GET /api/info features.cloud): Why Willtoon? · How to use · Useful tools · GitHub · Contact us (web/contact.js:
//     shown only while /api/info names a contact address); "Or write to" that address; the legal pages in a small line
//     (only with features.legal: Terms · Privacy · Refunds · Refund claim · Security);
//   the app on your own computer: Why Willtoon? · How to use · Useful tools · GitHub · E-mail us (config.toml [about] contact, a
//     default address a copy of the app changes or empties); Licence (AGPL-3.0) · Security policy (SECURITY.md).
// How to use opens the page of that name in a new tab, in the bar's language (web/howto/<code>.html; the site's:
// /<code>/how-to-use).
// GitHub, the licence and the security policy use the GitHub link's own address (index.html's repository blank, written in at
// a release): until it is written, the app on your own computer shows no GitHub button and no licence line.
// Why Willtoon? opens the window of web/why.js (its files load when it first opens); its privacy and security answers are on
// the How to use page (tools/make_howto.mjs takes their words from about_i18n.js).
// The tools box opens as the contact box does (app.js ovOpen / ovClose): the focus goes in, Tab stays inside, Esc closes and
// the focus goes back to what opened it. The import box's "Have a link? See useful tools" opens the tools box only: no
// tool is started or linked from the import step itself.
(function () {
  "use strict";
  const CHECKED = "2026-12-28";   // the day the tools list was checked (research list §5: checked again before each release)
  // a plain address for a mailto: link (the letters only, as web/contact.js TO_RE: it can hold no ?, & or #)
  const TO_RE = /^[A-Za-z0-9._+-]{1,64}@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+$/;
  const $id = (id) => document.getElementById(id);

  // ---------------------------------------------------------------- the tools (the official pages only)
  // name: a key of about_i18n.js, or lit: a tool's own name (never translated); meta: keys, or [key, places];
  // own: listed in the app on your own computer only
  const PICKA = "https://addons.mozilla.org/firefox/addon/image-picka/";
  const TOOLS = [
    { h: "g.browser", rows: [
      { name: "t.browser.name", kind: "k.browser", line: "t.browser.line", meta: ["t.browser.meta"],
        links: [["t.browser.link", "https://support.google.com/chrome/answer/7343019"]] } ] },
    { h: "g.ext", rows: [
      { lit: "Image Picka", kind: "k.ffExt", line: "t.picka.line", fact: "t.picka.fact",
        meta: ["t.picka.meta", ["m.open", { lic: "MIT" }]], links: [["m.ffstore", PICKA]] },
      { lit: "Download All Images", kind: "k.ext3", line: "t.dai.line", fact: "t.dai.fact",
        meta: [["m.open", { lic: "MPL-2.0" }]],
        links: [["m.ffstore", "https://addons.mozilla.org/firefox/addon/save-all-images-webextension/"],
          ["m.chrome", "https://chromewebstore.google.com/detail/nnffbdeachhbpfapjklmpnmjcgamcdmm"]] } ] },
    { h: "g.desktop", rows: [
      { lit: "HTTrack Website Copier", kind: "k.desktop", line: "t.httrack.line", meta: ["m.os3", ["m.open", { lic: "GPL-3.0" }]],
        links: [["httrack.com", "https://www.httrack.com/"]] } ] },
    { h: "g.cli", rows: [
      { lit: "gallery-dl", own: true, kind: "k.cli", line: "t.gallerydl.line", meta: ["m.os3", ["m.open", { lic: "GPL-2.0" }]],
        links: [["codeberg.org/mikf/gallery-dl", "https://codeberg.org/mikf/gallery-dl"]] },
      { lit: "GNU Wget", kind: "k.cli", line: "t.wget.line", meta: ["m.os3", ["m.open", { lic: "GPL-3.0-or-later" }]],
        links: [["gnu.org/software/wget", "https://www.gnu.org/software/wget/"]] } ] },
    { h: "g.phone", rows: [
      { name: "t.android.name", kind: "k.phone", line: "t.android.line", meta: [],
        links: [["Image Picka", PICKA]] },
      { name: "t.ios.name", kind: "k.phone", line: "t.ios.line", meta: ["t.ios.meta"], links: [] } ] },
  ];
  /* hosted */
  // the languages that have a list of guides of their own (folders of tools/guides; tests/test_seo.py compares)
  const GUIDES_IN = ["en", "de", "es", "fr", "id", "it", "ja", "ko", "pt", "ru", "vi", "zh-hans"];
  // our own free tools (pages of willtoon.com, tools/make_guides.py): the picture, the keys of its name and of its
  // half a sentence, the page. A tool stands here only once its page is live.
  const TOOLS_IN = ["en", "ja", "ko"];   // the languages the tools have pages in (folders of tools/freetools; tests/test_seo.py compares)
  const FREE = [{ pic: "/tools/translate.svg", name: "free.page", line: "free.pageL", at: "translate-comic-page" },
    { pic: "/tools/empty.svg", name: "free.empty", line: "free.emptyL", at: "empty-bubbles" },
    { pic: "/tools/cut.svg", name: "free.cut", line: "free.cutL", at: "cut-join-webtoons" },
    { pic: "/tools/letter.svg", name: "free.letter", line: "free.letterL", at: "text-into-bubbles" },
    { pic: "/tools/convert.svg", name: "free.convert", line: "free.convertL", at: "convert-comic-files" }];
  const freeTools = () => `<h3 class="ab-sec">${esc(abT("free.h"))}</h3><ul class="ab-tools ab-free">`
    + FREE.map((f) => `<li><a class="ab-tool" href="/${TOOLS_IN.includes(aboutLang()) ? aboutLang() : "en"}/tools/${f.at}" target="_blank" rel="noopener"><img src="${f.pic}" width="44" height="44" alt=""><span><b>${esc(abT(f.name))}</b><span>${esc(abT(f.line))}</span></span></a></li>`).join("")
    + `</ul><h3 class="ab-sec" id="ab-others" tabindex="-1">${esc(abT("free.other"))}</h3>`;
  /* /hosted */
  // a link's words: a key of about_i18n.js, else the address's own text (a host name, a tool's name)
  const linkWord = (w) => (w in ABOUT_I18N.en ? abT(w) : w);

  // ---------------------------------------------------------------- the version and its addresses
  const hosted = () => typeof inCloud === "function" && inCloud();
  const info = () => (typeof APP !== "undefined" && APP.info) || null;
  /** The repository's address from the GitHub link (index.html's repository blank, written in at a release), or "". */
  function repo() {
    const h = ($id("ab-git") && $id("ab-git").getAttribute("href")) || "";
    return /^https:\/\/[^\s"'<>{}]+$/.test(h) ? h.replace(/\/+$/, "") : "";
  }
  /** The address the bar names: the hosted contact address (web/contact.js), else config.toml [about] contact. */
  function mailTo() {
    /* hosted */
    if (hosted()) return (typeof window.contactTo === "function" && window.contactTo()) || "";
    /* /hosted */
    const c = info()?.features?.about?.contact;
    return typeof c === "string" && c.length <= 254 && TO_RE.test(c) ? c : "";
  }
  const codeHref = (p) => (repo() ? `${repo()}/blob/HEAD/${p}` : "");

  // ---------------------------------------------------------------- the bar
  function words() {
    document.querySelectorAll("[data-ab]").forEach((el) => { el.textContent = abT(el.getAttribute("data-ab")); });
    // our own words; data-ab-own: the app on your own PC's text where it reads links itself (features.links)
    const ownLinks = !hosted() && info()?.features?.links === true;
    document.querySelectorAll("[data-ab-html]").forEach((el) => {
      el.innerHTML = abT((ownLinks && el.getAttribute("data-ab-own")) || el.getAttribute("data-ab-html")); });
    document.querySelectorAll("[data-ab-aria]").forEach((el) => { el.setAttribute("aria-label", abT(el.getAttribute("data-ab-aria"))); });
  }
  /** The bar as GET /api/info says (app.js after /api/info; cloud.js cloudStart; a new page language). */
  function render() {
    const foot = $id("legal-foot");
    if (!foot || !info()) return;
    const h = hosted(), r = repo(), to = mailTo();
    words();
    foot.classList.toggle("ab-own", !h);
    $id("ab-howto").setAttribute("href", `/static/howto/${aboutLang()}.html`);
    /* hosted */
    if (h) $id("ab-howto").setAttribute("href", `/${aboutLang()}/how-to-use`);
    // the guides: the list in the bar's language where there is one, else the English one
    const gl = GUIDES_IN.includes(aboutLang()) ? aboutLang() : "en";
    $id("ab-guides").setAttribute("href", `/${gl}/guides/`);
    $id("ab-guides").setAttribute("hreflang", gl);
    /* /hosted */
    // GitHub: once the address is written (a release), and always on the live hosted site (features.legal: AGPL-3.0 §13,
    // the source of the page served from the network, as the old footer's "Source code")
    /* hosted */
    const f = (h && typeof CLOUD !== "undefined" && CLOUD.f) || {};
    /* /hosted */
    /* oss: const f = {}; */
    $id("ab-git").hidden = !(r || f.legal);
    // E-mail us (own computer): a mailto: link; the hosted Contact us is web/contact.js's entry
    const pill = $id("ab-mail-pill");
    pill.hidden = h || !to;
    pill.setAttribute("href", pill.hidden ? "#" : "mailto:" + to);
    $id("ab-mail-line").hidden = !to;
    $id("ab-mail-l").textContent = abT(h ? "bar.orWrite" : "bar.write");
    $id("ab-mail").textContent = to;
    $id("ab-mail").setAttribute("href", to ? "mailto:" + to : "#");
    /* hosted */
    // "Missing your language?" under the address (plain text: the address above is the link): hosted only, only while
    // the address shows, only in a language of ABOUT_LANG_ASK_IN that has its own sentence (about_i18n.js)
    const al = aboutLang(), ask = $id("ab-lang-ask");
    const askWord = (h && to && ABOUT_LANG_ASK_IN.includes(al) && Object.hasOwn(ABOUT_LANG_ASK, al)) ? ABOUT_LANG_ASK[al] : "";
    ask.hidden = !askWord;
    ask.textContent = askWord;
    if (askWord) ask.setAttribute("lang", al); else ask.removeAttribute("lang");
    /* /hosted */
    // the small line: the legal pages (hosted, with features.legal) or the licence and the security policy (own computer,
    // once the repository's address is written)
    /* hosted */
    $id("ab-low-hosted").hidden = !(h && f.legal);
    // under it, on a Korean page of the live site once real payments are on: the seller's line (web/seller_line.js)
    window.sellerLine?.($id("ab-seller-line"), h && f.legal && f.seller_front === true && al === "ko" ? apiUrl("/api/seller?at=front") : "");
    /* /hosted */
    $id("ab-low-own").hidden = h || !r;
    if (!h && r) { $id("ab-licence").setAttribute("href", codeHref("LICENSE")); $id("ab-secpol").setAttribute("href", codeHref("SECURITY.md")); }
    foot.hidden = false;
  }

  // ---------------------------------------------------------------- the tools box, the window
  const nowrap = (s) => `<span class="ab-nowrap">${s}</span>`;
  function docTools(h) {
    const meta = (m) => (Array.isArray(m) ? abT(m[0], m[1]) : abT(m));
    const row = (t) => `<li class="ab-tool"><div class="ab-t-head"><span class="ab-t-name">${esc(t.lit || abT(t.name))}</span>`
      + `<span class="ab-t-kind">${esc(abT(t.kind))}</span></div><p class="ab-t-line">${esc(abT(t.line))}</p>`
      + (t.fact ? `<p class="ab-t-fact">${esc(abT(t.fact))}</p>` : "")
      + `<div class="ab-t-meta">${t.meta.map((m) => `<span>${esc(meta(m))}</span>`).join("")}`
      + t.links.map(([w, href]) => `<a href="${esc(href)}" target="_blank" rel="noopener noreferrer">${esc(linkWord(w))}</a>`).join("")
      + "</div></li>";
    let groups = TOOLS;
    /* hosted */
    if (h) groups = TOOLS.map((g) => ({ ...g, rows: g.rows.filter((t) => !t.own) })).filter((g) => g.rows.length);
    /* /hosted */
    let own = "";
    /* hosted */
    if (h) own = freeTools();
    /* /hosted */
    return `<div class="ab-doc">${own}<p class="ab-lede">${esc(abT("tools.lede"))}</p>`
      + `<p class="ab-rights">${esc(abT("tools.rights"))}</p>`
      + `<div class="ab-notice"><b>${esc(abT("tools.noticeH"))}</b> ${abT(h ? "tools.notice" : "tools.noticeOwn", { date: nowrap(CHECKED) })}</div>`
      + groups.map((g) => `<h3 class="ab-sec">${esc(abT(g.h))}</h3><ul class="ab-tools">${g.rows.map(row).join("")}</ul>`).join("")
      + `<p class="ab-checked">${abT("tools.checked", { date: nowrap(CHECKED) })}</p></div>`;
  }
  /** The box's title and body in the page's language. */
  function fill() {
    let title = "tools.h";
    /* hosted */
    if (hosted()) title = "bar.tools";   // (our own tools stand in it too)
    /* /hosted */
    $id("ab-h2").textContent = abT(title);
    $id("ab-body").innerHTML = docTools(hosted());
  }
  // the "Why Willtoon?" window (web/why.js, why_i18n.js, why.css): its inert tags started once, when it first opens
  let whyGot = null;
  function whyLoad() {
    whyGot = whyGot || Promise.all([...document.querySelectorAll('script[type="text/plain"][data-why]')].map((tag) => new Promise((ok, no) => {
      const src = tag.getAttribute("src"), css = src.endsWith(".css"), el = document.createElement(css ? "link" : "script");
      if (css) { el.rel = "stylesheet"; el.href = src; } else { el.async = false; el.src = src; }
      const sum = tag.getAttribute("integrity"); if (sum) el.integrity = sum;
      el.crossOrigin = tag.getAttribute("crossorigin") || "anonymous";
      el.onload = () => { tag.removeAttribute("data-why"); ok(); }; el.onerror = () => { el.remove(); no(new Error(src)); };
      tag.after(el);
    }))).catch((e) => { whyGot = null; throw e; });
    return whyGot;
  }
  function openWhy() {
    /* hosted */
    if (hosted()) keep("sessionStorage", WHY_SEEN);   // (seen in this visit: it does not come by itself any more)
    // (a file that does not come is no error toast: app.js toast keeps those from a visitor without an account)
    /* /hosted */
    whyLoad().then(() => window.whyOpen(), (e) => toast(() => t("view.noServer", { msg: e.message })));
  }
  /* hosted */
  // The window by itself: once per visit (this tab) for a visitor without an account, until "Do not show this again". Never
  // over something else: a sign-in on its way, a link to a sample or any other address with something to say, an open box
  // or project; and only once the page has loaded and has nothing to do.
  const WHY_OFF = "transapp_why_off", WHY_SEEN = "transapp_why_seen";
  const kept = (store, key) => { try { return window[store].getItem(key) === "1"; } catch (e) { return false; } };
  const keep = (store, key) => { try { window[store].setItem(key, "1"); } catch (e) { /* storage blocked: this visit only */ } };
  // (the address now, and the one this page was opened with: a sign-in answer and a payment's return are taken out of it)
  const plainAddress = () => [location.href, performance.getEntriesByType("navigation")[0]?.name].filter(Boolean).map((a) => new URL(a))
    .every((u) => (!u.hash || u.hash === "#manga")
      && [...u.searchParams.keys()].every((k) => /^(lang|preview|soon|ref|utm_[a-z]+|gclid|fbclid)$/.test(k)));
  const whyFree = () => !CLOUD.sess && !CLOUD.msg && plainAddress() && !OV.open && !(typeof MG !== "undefined" && (MG.job || MG.files.length))
    && !document.querySelector(".overlay:not([hidden]), #soon-pop:not([hidden])") && document.visibilityState === "visible";
  window.whyOff = () => keep("localStorage", WHY_OFF);
  window.whyFirst = () => {
    if (!hosted() || CLOUD.f.why_first !== true) return;   // (the Worker's WHY_FIRST)
    if (CLOUD.sess) { window.whyOff(); return; }   // (someone with an account is no new visitor, also once signed out)
    if (kept("localStorage", WHY_OFF) || kept("sessionStorage", WHY_SEEN)) return;
    // (a tab opened in the background: once the visitor turns to it)
    if (document.visibilityState !== "visible") { document.addEventListener("visibilitychange", () => window.whyFirst(), { once: true }); return; }
    if (!whyFree()) return;
    const idle = window.requestIdleCallback ? (f) => requestIdleCallback(f, { timeout: 2500 }) : (f) => setTimeout(f, 400);
    const go = () => idle(() => { if (whyFree()) whyLoad().then(() => window.whyReady()).then(() => {
      if (!whyFree()) return;
      keep("sessionStorage", WHY_SEEN);
      window.whyOpen(true);
    }).catch(() => {}); });
    if (document.readyState === "complete") go(); else addEventListener("load", go, { once: true });
  };
  /* /hosted */
  function open(which, at) {
    if (which === "why") { openWhy(); return; }
    if (which !== "tools") return;
    fill();
    $id("ab-box").scrollTop = 0;   // (the overlay scrolls, not the box inside it)
    ovOpen("ab-box", !!OV.open && OV.open !== "ab-box");
    // from the import box: straight to the programs that save pages. The heading takes the focus: Safari brings a newly
    // focused button (here Close) into sight a moment later, and the box would jump back to its top
    if (at) { $id(at)?.focus({ preventScroll: true }); $id(at)?.scrollIntoView({ block: "start" }); }
  }

  // ---------------------------------------------------------------- wiring
  document.addEventListener("click", (e) => {
    const b = e.target && e.target.closest ? e.target.closest("[data-about]") : null;
    if (!b) return;
    e.preventDefault();
    open(b.getAttribute("data-about"), b.getAttribute("data-about-at"));
  });
  $id("ab-close").onclick = () => ovClose("ab-box");
  $id("ab-box").onclick = (e) => { if (e.target.id === "ab-box") ovClose("ab-box"); };
  // (not "aboutRender": web/cloud.js has a function of that name, for the release window)
  window.barRender = render;
  window.barOpen = open;
  window.barRelang = () => { render(); if (!$id("ab-box").hidden) fill(); window.whyRelang?.(); };
  words();
})();
