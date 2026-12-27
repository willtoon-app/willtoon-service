// SPDX-License-Identifier: AGPL-3.0-only
// The page for an address the site does not have (web/404.html): its words and links in the visitor's language. Runs in
// <head>. The language: the address's own first part (/ja/…), else the order of web/lang_boot.js: ?lang=, the saved
// choice, the browser's languages, English (which stands in the page itself, so it is also what shows without a script).
// Until the words are in, the page stays hidden, so no English shows first. It only reads and keeps nothing.
(function () {
  "use strict";
  // headline, sentence, start page, free tools, guides
  var WORDS = {
    "de": ["Seite nicht gefunden", "Der Link ist vielleicht alt oder unvollständig, aber du kannst hier weitermachen.", "Startseite", "Kostenlose Tools (Englisch)", "Ratgeber (Englisch)"],
    "es": ["Página no encontrada", "Puede que el enlace sea antiguo o esté incompleto, pero puedes seguir desde aquí.", "Página de inicio", "Herramientas gratuitas", "Guías"],
    "fr": ["Page introuvable", "Le lien est peut-être ancien ou incomplet, mais vous pouvez continuer à partir d'ici.", "Accueil", "Outils gratuits (en anglais)", "Guides (en anglais)"],
    "id": ["Halaman tidak ditemukan", "Tautannya mungkin sudah lama atau kurang lengkap, tapi Anda bisa lanjut dari sini.", "Beranda", "Alat gratis", "Panduan"],
    "it": ["Pagina non trovata", "Il link potrebbe essere vecchio o incompleto, ma puoi continuare da qui.", "Pagina iniziale", "Strumenti gratuiti (inglese)", "Guide e consigli (inglese)"],
    "ja": ["ページが見つかりません", "リンクが古いか、途中で切れているかもしれませんが、ここから先に進めます。", "トップページ", "無料ツール", "ガイド"],
    "ko": ["페이지를 찾을 수 없어요", "링크가 오래되었거나 일부가 빠졌을 수 있지만, 여기에서 계속할 수 있어요.", "홈으로", "무료 도구", "가이드"],
    "pl": ["Nie znaleziono strony", "Link może być stary albo niepełny, ale stąd możesz przejść dalej.", "Strona główna", "Darmowe narzędzia (ang.)", "Poradniki (ang.)"],
    "pt": ["Página não encontrada", "O link pode estar antigo ou incompleto, mas você pode continuar por aqui.", "Página inicial", "Ferramentas gratuitas", "Guias"],
    "ru": ["Страница не найдена", "Ссылка может быть старой или неполной, но вы можете продолжить отсюда.", "Главная", "Бесплатные инструменты", "Руководства"],
    "uk": ["Сторінку не знайдено", "Посилання може бути застарілим або неповним, але ви можете продовжити звідси.", "Головна", "Безкоштовні інструменти (англ.)", "Посібники (англ.)"],
    "vi": ["Không tìm thấy trang", "Liên kết có thể đã cũ hoặc chưa đầy đủ, nhưng bạn có thể tiếp tục từ đây.", "Trang chủ", "Công cụ miễn phí", "Hướng dẫn"],
    "zh-hans": ["找不到页面", "链接可能已过期或不完整，但你可以从这里继续。", "首页", "免费工具", "指南"],
    "zh-hant": ["找不到頁面", "連結可能已過期或不完整，但你可以從這裡繼續。", "首頁", "免費工具（英文）", "指南（英文）"]
  };
  var IN_ENGLISH = ["de", "fr", "it", "pl", "uk", "zh-hant"];   // no guides of their own: the two buttons lead to the English list and say so

  function known(c) { return c === "en" || Object.prototype.hasOwnProperty.call(WORDS, c); }
  // a language tag -> the page's language (the mapping of web/lang_boot.js)
  function codeOf(tag) {
    var c = String(tag || "").toLowerCase();
    if (/^zh-hant(-|$)|^zh-(tw|hk|mo)(-|$)/.test(c)) return "zh-hant";
    if (/^zh(-|$)/.test(c)) return "zh-hans";
    if (/^in(-|$)/.test(c)) return "id";
    c = c.split("-")[0];
    return known(c) ? c : "";
  }
  function pick() {
    var i, c = "", first = location.pathname.split("/")[1], tags = navigator.languages || [navigator.language];
    if (/^[a-z]{2}(-[a-z]{2,4})?$/i.test(first)) c = codeOf(first);
    if (!c) { try { c = new URLSearchParams(location.search).get("lang"); } catch (e) { /* none */ } if (!known(c)) c = ""; }
    if (!c) { try { c = localStorage.getItem("transapp_ui_lang"); } catch (e) { /* storage blocked */ } if (!known(c)) c = ""; }
    for (i = 0; !c && i < tags.length; i++) c = codeOf(tags[i]);
    return c || "en";
  }

  var code = pick(), root = document.documentElement, w = WORDS[code];
  if (!w) return;
  root.lang = code;
  root.style.visibility = "hidden";
  document.addEventListener("DOMContentLoaded", function () {
    var list = IN_ENGLISH.indexOf(code) < 0 ? "/" + code + "/guides/" : "";
    function put(id, words, href) {
      var el = document.getElementById(id);
      if (words) el.textContent = words;
      if (href) el.href = href;
      else if (href === "") el.hreflang = "en";
    }
    document.title = w[0] + " · Willtoon";
    put("lost-home", "", "/" + code + "/");
    put("lost-title", w[0]);
    put("lost-line", w[1]);
    put("lost-start", w[2], "/" + code + "/");
    put("lost-tools", w[3], list && list + "#tools");
    put("lost-guides", w[4], list && list + "#guides");
    root.style.visibility = "";
  });
})();
