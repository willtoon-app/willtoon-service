// /static/load_guard.js
// SPDX-License-Identifier: AGPL-3.0-only
// The first script of the hosted page: sees to it that a visit gets the whole page. The page's scripts come as about fifteen
// files; on a phone, over a VPN or in a tunnel one of them can be lost (an error) or never end (a dead connection), and the
// page is then half a page. The looks are inside the page itself (deploy/make_release.py), so it is never bare. For the
// scripts, until all of them ran (DOMContentLoaded):
// - one that fails, or is refused because it is another release's: the page loads again by itself, twice at most in a visit
//   (what came already is in the browser's cache). The app does not start in between (away): its start takes a sign-in's one-time
//   code and a purchase's return out of the address, and the reload would throw them away;
// - nothing more comes for 20 s: once again, by itself;
// - after that, or offline: a line at the page's top with a Reload button; it was offline and is back: again by itself.
// It asks nobody anything and stores nothing: how often it tried stands in this page's own history entry (history.state), which
// outlives a reload and goes once all is there.
"use strict";
(function () {
  const MOST = 2, STILL = 20000, root = document.documentElement;
  // (the words of crypt.truncated in web/i18n.js and web/i18n/*.js: those files may be the ones that did not come)
  const WORDS = {
    "en": ["A file did not load completely. Please reload the page.", "Reload"],
    "de": ["Eine Datei wurde nicht vollständig geladen. Bitte lade die Seite neu.", "Neu laden"],
    "es": ["Un archivo no se cargó por completo. Recarga la página.", "Recargar"],
    "fr": ["Un fichier ne s'est pas chargé en entier. Rechargez la page.", "Recharger"],
    "id": ["Ada berkas yang tidak termuat seluruhnya. Muat ulang halaman.", "Muat ulang"],
    "it": ["Un file non è stato caricato per intero. Ricarica la pagina.", "Ricarica"],
    "ja": ["ファイルを最後まで読み込めませんでした。ページを再読み込みしてください。", "再読み込み"],
    "ko": ["파일을 끝까지 불러오지 못했어요. 페이지를 새로 고쳐 주세요.", "새로 고침"],
    "pl": ["Jeden z plików nie wczytał się w całości. Odśwież stronę.", "Odśwież"],
    "pt": ["Um arquivo não carregou por completo. Recarregue a página.", "Recarregar"],
    "ru": ["Один файл загрузился не полностью. Перезагрузите страницу.", "Перезагрузить"],
    "uk": ["Один файл завантажився не повністю. Оновіть сторінку.", "Оновити"],
    "vi": ["Có một tệp tải chưa đủ. Hãy tải lại trang.", "Tải lại"],
    "zh-hans": ["有一个文件没有加载完整。请刷新页面。", "刷新"],
    "zh-hant": ["有一個檔案沒有載入完整。請重新整理頁面。", "重新整理"],
  };
  let over = false, away = false, seen = -1, at = Date.now(), line = null;
  const entry = () => (history.state && typeof history.state === "object" ? history.state : {});
  // (loaded again and no count: a browser that keeps none, or a person's own reload: never by itself then, so never a loop)
  const tries = Number(entry().loadTries) || (performance.getEntriesByType("navigation")[0]?.type === "reload" ? MOST : 0);
  root.classList.add("guarded");   // (web/account.css: #load-note is for a page without this script)
  const lang = () => {
    const c = root.lang && WORDS[root.lang] ? root.lang : "";
    const n = String(navigator.language || "").toLowerCase();
    return (c && c !== "en" && c) || (/^zh-(hant|tw|hk|mo)/.test(n) ? "zh-hant" : n.startsWith("zh") ? "zh-hans" : WORDS[n.slice(0, 2)] ? n.slice(0, 2) : "en");
  };
  function say() {
    if (line) return;
    const w = WORDS[lang()], b = document.createElement("button");
    line = document.createElement("div"); line.id = "load-line"; line.setAttribute("role", "alert");
    b.type = "button"; b.textContent = w[1]; b.onclick = () => { left(0); location.reload(); };
    line.append(w[0] + " ", b); root.append(line);   // (the body may not be there yet)
    // (only when it was the connection: a page with a blocked script can still be in use later, and is never loaded again under someone's hands)
    if (navigator.onLine === false) { away = true; const t = setInterval(() => { if (!line.isConnected) clearInterval(t); else if (navigator.onLine) { clearInterval(t); location.reload(); } }, 1000); }
  }
  const left = (n) => {
    const { loadTries, ...rest } = entry(); if (!n && !loadTries) return true;
    try { history.replaceState(n ? { ...rest, loadTries: n } : Object.keys(rest).length ? rest : null, ""); return true; } catch (e) { return false; }
  };
  function again(most) {
    if (over) return;
    over = true; clearInterval(clock);
    if (tries < most && navigator.onLine !== false && left(tries + 1)) { away = true; setTimeout(() => location.reload(), tries ? 2500 : 400); }
    else say();
  }
  addEventListener("error", (e) => {
    const s = e.target;
    if (s && s.tagName === "SCRIPT" && document.readyState === "loading" && /^\/static\/bundle-/.test(s.getAttribute("src") || "")) again(MOST);
  }, true);
  const clock = setInterval(() => {
    const n = performance.getEntriesByType("resource").length + document.getElementsByTagName("*").length;
    if (n !== seen || document.hidden) { seen = n; at = Date.now(); return; }
    if (Date.now() - at < STILL) return;
    if (tries < 1) again(1); else { say(); at = Infinity; }   // (still coming, only slowly: the line goes when all is there)
  }, 1000);
  document.addEventListener("DOMContentLoaded", (e) => {   // (the first of its listeners: this is the page's first script)
    if (away && over) { e.stopImmediatePropagation(); return; }
    if (over) return;
    over = true; clearInterval(clock); left(0); if (line) line.remove();
  });
})();
