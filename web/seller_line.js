// SPDX-License-Identifier: AGPL-3.0-only
// The seller's details as one line at the bottom of the Korean front page (web/ko/index.html) and of the app in Korean
// (web/index.html #ab-seller-line, web/about.js): the Korean law on online shops (전자상거래법 제10조) wants them on the
// shop's first screen, so nobody has to open or press anything to read them. On a wide screen one line, on a narrow one
// it wraps between its items, on a phone one item under the other (landing.css, about.css).
// The values come from GET /api/seller?at=front (deploy/worker/src/seller.js), never from a page file: search engines must
// not index them, and the registration number stands in no page but the terms page. Until real payments are on the answer
// is {front: false} and nothing shows; the link 사업자 정보 to the terms page's box (web/security.js) is always there.
// Values go in as text, never as markup. An answer that lacks one shows nothing at all (never half a line).
(function () {
  "use strict";
  var MAIL = "contact@willtoon.com";
  var HOST = "Cloudflare, Inc.";                                             // who hosts the site (deploy/site, deploy/worker)
  var FTC = "https://www.ftc.go.kr/bizCommPop.do?wrkr_no=";                  // the Trade Commission's page for one registration number
  var NEED = ["business", "name", "reg_no", "address", "phone"];
  var AGAIN_MS = 5000, TRIES = 2;                                            // no answer: asked once more, then left for the next load
  var S = { el: null, url: "", want: false, state: "", tries: 0 };           // state: "" · "asking" · "done" · "none"

  function item(line) {
    var el = document.createElement("span");
    el.className = "sl-it";
    if (line.childNodes.length) line.appendChild(document.createTextNode(" "));   // (a place to wrap)
    line.appendChild(el);
    return el;
  }
  function link(href, words) {
    var a = document.createElement("a");
    a.href = href;
    a.textContent = words;
    return a;
  }
  function fill(el, d) {
    var it, a, digits = d.reg_no.replace(/\D/g, "");
    el.textContent = "";
    item(el).textContent = "상호 " + d.business;
    item(el).textContent = "대표자 " + d.name;
    it = item(el);
    it.textContent = "사업자등록번호 " + d.reg_no;
    if (digits.length === 10) {
      a = link(FTC + digits, "사업자정보확인");
      a.target = "_blank";
      a.rel = "noopener noreferrer";
      it.appendChild(document.createTextNode(" ("));
      it.appendChild(a);
      it.appendChild(document.createTextNode(")"));
    }
    item(el).textContent = "주소 " + d.address;
    item(el).textContent = "전화 " + d.phone;
    it = item(el);
    it.textContent = "전자우편 ";
    it.appendChild(link("mailto:" + MAIL, MAIL));
    item(el).textContent = "호스팅서비스 제공: " + HOST;
  }
  function whole(d) {
    for (var i = 0; i < NEED.length; i++) {
      var v = d[NEED[i]];
      if (typeof v !== "string" || !v.trim() || v.length > 300) return false;
    }
    return true;
  }
  function ask() {
    S.state = "asking";
    S.tries++;
    window.fetch(S.url, { method: "GET", credentials: "omit", cache: "no-store", redirect: "error", headers: { Accept: "application/json" } })
      .then(function (r) {
        if (!r.ok) throw new Error("status " + r.status);
        return r.json();
      }).then(function (d) {
        if (!d || d.front !== true) { S.state = "none"; return; }            // real payments are not on: as before
        if (!whole(d)) throw new Error("a value is missing");
        fill(S.el, d);
        S.state = "done";
        S.el.hidden = !S.want;
      })["catch"](function () {
        S.state = S.tries < TRIES ? "" : "none";
        if (S.state === "") setTimeout(function () { if (S.want && S.state === "") ask(); }, AGAIN_MS);
      });
  }
  /** The line in `el`: `url` = the route's address, asked once per page load; "" = not here (another language, or real
   *  payments are not on): the line is hidden, and what it holds stays for the way back. */
  window.sellerLine = function (el, url) {
    if (!el) return;
    S.el = el;
    S.want = !!url;
    el.hidden = !url || S.state !== "done";
    if (!url || S.state !== "" || !window.fetch) return;
    S.url = url;
    ask();
  };
  // the front page: its line names the API's origin (deploy/RUNBOOK.md P1 writes it in; empty in a copy not yet deployed:
  // the page's own host, where nothing answers the route, so nothing shows)
  var own = document.querySelector("[data-seller-line]");
  if (own) {
    var api = (own.getAttribute("data-seller-api") || "").trim().replace(/\/+$/, "");
    if (!api || /^https?:\/\/[^\/?#\s]+$/.test(api)) window.sellerLine(own, api + "/api/seller?at=front");
  }
})();
