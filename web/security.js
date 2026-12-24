// SPDX-License-Identifier: AGPL-3.0-only
// One language at a time on the legal pages (legal/*.html: one <section lang="…"> per part and language, in English,
// Japanese and Korean; the security page is English only and does not load this file).
// The language: the visitor's click in nav.langs or an #anchor inside a section (a link from the app), else the language
// the app saved (web/i18n.js, same key), else the browser's, else English: the app's other languages show the English
// sections, never an empty page. Without this script every section shows.
// A plain file, not inline: the page's Content-Security-Policy allows no inline script (web/_headers).
(function () {
  "use strict";
  var KEY = "transapp_ui_lang";
  var LANGS = ["en", "ja", "ko"];
  function saved() {
    try { var s = localStorage.getItem(KEY); if (LANGS.indexOf(s) >= 0) return s; } catch (e) { /* storage blocked */ }
    return "";
  }
  function browser() {
    var list = navigator.languages || [navigator.language || ""];
    for (var i = 0; i < list.length; i++) {
      var tag = String(list[i]).toLowerCase().split("-")[0];   // a full tag (ja-JP, ko-KR): its language subtag
      if (LANGS.indexOf(tag) >= 0) return tag;
    }
    return "en";
  }
  function target() {   // the element the address's #anchor names, if any
    var id = "";
    try { id = decodeURIComponent(location.hash.slice(1)); } catch (e) { return null; }
    return id ? document.getElementById(id) : null;
  }
  function langOf(el) {
    if (!el) return "";
    // the link's #anchor names the section itself (terms#s1-ja) or something inside it
    if (el.matches && el.matches("section[lang]")) return el.getAttribute("lang");
    var sec = el.closest ? el.closest("section[lang]") : null;
    return sec ? sec.getAttribute("lang") : "";
  }
  function show(lang) {
    var secs = document.querySelectorAll("section[lang]");
    if (!document.querySelector('section[lang="' + lang + '"]')) lang = "en";   // (a page without that language)
    for (var i = 0; i < secs.length; i++) secs[i].hidden = secs[i].getAttribute("lang") !== lang;
    var links = document.querySelectorAll("nav.langs a[data-lang]");
    for (var j = 0; j < links.length; j++) links[j].classList.toggle("on", links[j].getAttribute("data-lang") === lang);
    document.documentElement.lang = lang;
  }
  function pick() {
    var el = target(), lang = langOf(el);
    show(lang || saved() || browser());
    // an #anchor on a folded block or inside it (terms#seller, the Korean seller details the app and the Korean landing
    // page link): the block opens
    var fold = el && el.closest ? el.closest("details") : null;
    if (fold) fold.open = true;
    if (el && lang) el.scrollIntoView();   // it was hidden when the browser tried
  }
  // The Korean terms' seller box (terms#seller, 제15조): the name, address and phone are in no served file, so no
  // search engine reads them from the page. Opening the box (a click, or a link to #seller) asks the API once
  // (GET /api/seller: deploy/worker/src/seller.js) and shows them as text; never on page load.
  function sellerBox() {
    var box = document.getElementById("seller");
    if (!box || !box.querySelector("[data-seller]")) return;
    var state = "";   // "" (not asked) · "loading" · "done" · "failed" (a retry may ask again)
    var api = (box.getAttribute("data-seller-api") || "").trim().replace(/\/+$/, "");
    function line(which) {
      var ls = box.querySelectorAll("[data-seller-state]");
      for (var i = 0; i < ls.length; i++) ls[i].hidden = ls[i].getAttribute("data-seller-state") !== which;
    }
    function fail() { state = "failed"; line("failed"); }
    function load() {
      if (state === "loading" || state === "done") return;
      // the API's origin (deploy/RUNBOOK.md P1 writes it in); empty in a copy not yet deployed: the page's own host,
      // where nothing answers the route, so the contact line shows
      if (api && !/^https?:\/\/[^\/?#\s]+$/.test(api)) return fail();
      if (!window.fetch) return fail();
      state = "loading";
      line("loading");
      window.fetch(api + "/api/seller", { method: "GET", credentials: "omit", cache: "no-store", redirect: "error",
        headers: { Accept: "application/json" } }).then(function (r) {
        if (!r.ok) throw new Error("status " + r.status);
        return r.json();
      }).then(function (d) {
        var spans = box.querySelectorAll("[data-seller]"), i, k, v;
        for (i = 0; i < spans.length; i++) {
          k = spans[i].getAttribute("data-seller");
          v = d && typeof d[k] === "string" ? d[k] : "";
          if (!v || v.length > 300) throw new Error("no " + k);
        }
        for (i = 0; i < spans.length; i++) spans[i].textContent = d[spans[i].getAttribute("data-seller")];   // text, never markup
        state = "done";
        line("");
      })["catch"](fail);
    }
    box.addEventListener("toggle", function () { if (box.open) load(); });
    var retry = box.querySelector("[data-seller-retry]");
    if (retry) retry.addEventListener("click", function () { if (state === "failed") { state = ""; load(); } });
    if (box.open) load();
  }
  document.addEventListener("DOMContentLoaded", function () {
    sellerBox();   // before pick(): an #seller link opens the box, and that open loads it
    var links = document.querySelectorAll("nav.langs a[data-lang]");
    for (var i = 0; i < links.length; i++) {
      links[i].addEventListener("click", function (ev) {
        var lang = this.getAttribute("data-lang");
        try { localStorage.setItem(KEY, lang); } catch (e) { /* this visit only */ }
        ev.preventDefault();
        history.replaceState(null, "", location.pathname + location.search);
        show(lang);
        window.scrollTo(0, 0);
      });
    }
    pick();
  });
  window.addEventListener("hashchange", pick);
})();
