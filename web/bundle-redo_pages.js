// /static/redo_pages.js
// SPDX-License-Identifier: AGPL-3.0-only
// 🈂 Re-translate / 🔎 Re-read of several pages (the ⋯ menu's two items): one box with the pages to tick (the open page is
// ticked), what is replaced or lost, the price on the hosted service, and one button. That button is the only question: its
// task goes out with the price shown here (box_cloud.js boxRedoPrice), so cloud.js cloudTask asks nothing more. One task,
// one fixed setup, one ↶ for all its pages. One page goes as {page, what}, several as {pages, what}: only where the server
// takes a list (your own PC; the hosted service with features.redo_pages, GET /api/info), else the open page alone with
// the question as before (projects.js mgRedo).
"use strict";
const RP = { what: "", id: "", box: null };
const RP_MAX = 500;   // pages of one task (transapp/jobs.py, deploy/pipeline.py MANY_PAGES)

const rpOn = () => !inCloud() || APP.info?.features?.redo_pages === true;
// whose page it is: this app's translator writes on no page the person or the person's agent translates
const rpApps = (job, p) => (window.WhoCore ? WhoCore.kindOf(job, p.name) : p.who || "app") === "app";
// a line a new translation asks for (the core's translate.asked): it has an original text, no stray letter of the drawing
const rpAsks = (u) => !!String(u?.src || "").trim() && !u.stray;
/** 🈂 has nothing to translate on this page: it is lettered, was read (w: a page left out of the run never was), and none of
 *  its lines has an original text (no text at all, or only boxes whose words were typed). The server leaves it as it is. */
const rpNothing = (p) => !!p && !!p.done && !!p.w && Array.isArray(p.units) && !p.units.some(rpAsks);
/** The pages that can be ticked, in order: not a hidden one; for a new translation only this app's pages with something to
 *  translate; on the hosted service only lettered ones (a page that is not waits for its own quote, or for ▶ Continue). */
const rpPages = (job, what) => (job?.pages || []).filter((p) => !p.hidden && (!inCloud() || p.done)
  && (what !== "translate" || (rpApps(job, p) && !rpNothing(p))));

const rpTicked = () => [...RP.box.querySelectorAll("input[data-rp]:checked")].map((el) => el.dataset.rp);
/** What is sent for these pages, with its price: {fields, clear, text}. */
function rpTask(names) {
  const fields = names.length === 1 ? { page: names[0], what: RP.what } : { pages: names, what: RP.what };
  return inCloud() && typeof window.boxRedoPrice === "function" ? window.boxRedoPrice(MG.job, fields) : { fields, clear: null, text: "" };
}
function rpSync() {
  const names = rpTicked(), all = RP.box.querySelector("#rp-all"), go = RP.box.querySelector("#rp-go");
  const total = RP.box.querySelectorAll("input[data-rp]").length;
  all.checked = names.length === total;
  all.indeterminate = names.length > 0 && names.length < total;
  go.disabled = !names.length || names.length > RP_MAX;
  go.textContent = tn(RP.what === "read" ? "rp.rd.go" : "rp.tr.go", names.length);
  RP.box.querySelector("#rp-sum").textContent = go.disabled ? "" : rpTask(names).text;
}
function rpBuild() {
  const box = document.createElement("div");
  box.id = "rp"; box.className = "overlay"; box.hidden = true;
  document.body.appendChild(box);
  box.addEventListener("change", (e) => {
    if (e.target.id === "rp-all") box.querySelectorAll("input[data-rp]").forEach((el) => { el.checked = e.target.checked; });
    rpSync();
  });
  box.addEventListener("click", (e) => {
    if (e.target.closest("#rp-close")) ovClose("rp");
    else if (e.target.closest("#rp-go")) rpGo();
  });
  return box;
}
/** Opens the box; false = not for this project or this page (the caller asks about the open page alone). */
function rpOpen(what) {
  const job = typeof MG !== "undefined" ? MG.job : null, cur = typeof mgCur === "function" ? mgCur() : null;
  const pages = rpOn() && job ? rpPages(job, what) : [];
  if (!cur || !pages.some((p) => p.name === cur.name)) return false;
  RP.box = RP.box || rpBuild();
  RP.what = what; RP.id = job.id;
  const read = what === "read";
  RP.box.innerHTML = `<div class="overlay-box ex-box" role="dialog" aria-modal="true" aria-labelledby="rp-h2" aria-describedby="rp-warn">
    <div class="overlay-head"><h2 id="rp-h2">${esc(t(read ? "rp.rd.title" : "rp.tr.title"))}</h2><button type="button" class="ghost sm" id="rp-close">${esc(t("set.close"))}</button></div>
    <label class="rp-tick rp-all"><input type="checkbox" id="rp-all"> ${esc(t("ex.all"))}</label>
    <div class="rp-pages" role="group" aria-label="${esc(t("ex.pages"))}">${pages.map((p) =>
    `<label class="rp-tick"><input type="checkbox" data-rp="${esc(p.name)}"${p.name === cur.name ? " checked" : ""}> ${esc(mgPageName(p.name))}</label>`).join("")}</div>
    <p class="ex-note" id="rp-warn">${esc(t(read ? "rp.rd.warn" : "rp.tr.warn"))}</p>
    <p class="ex-note" id="rp-sum" role="status" aria-live="polite"></p>
    <div class="ex-row"><button type="button" id="rp-go"></button></div>
  </div>`;
  rpSync();
  $("#rd-more")?.focus();   // closing the box gives the keyboard back to ⋯ (the menu closes behind it)
  ovOpen("rp");
  return true;
}
function rpGo() {
  const names = rpTicked();
  // (another project, or one that is at work by now: nothing is sent)
  if (!names.length || names.length > RP_MAX || !RP.id || MG.job?.id !== RP.id || mgJobActive(MG.job)) { ovClose("rp"); return; }
  const { fields, clear } = rpTask(names);
  RP.id = "";      // (one press, one task: a second one before the box is gone does nothing)
  ovClose("rp");
  mgAction("redo", fields, "", clear);
}
// the account leaves the page (projects.js mgWipe)
function rpWipe() { if (!RP.box) return; ovClose("rp", false); RP.id = ""; RP.box.replaceChildren(); }
Object.assign(window, { rpOpen, rpAsks, rpNothing, rpWipe });
;
// /static/lang_ask.js
// SPDX-License-Identifier: AGPL-3.0-only
// 🈯 The question on the page language. The first pages clearly speak another language than the one chosen: the run stopped
// before anything was erased or translated, and the project waits (state "awaiting") with other_lang {found, src} in its
// detail; the hosted service's clear status says only that it asks (note_code "other_lang"). Two buttons in the project's
// head: change to the language found (its pages are read again from the first), or keep the one chosen. Nothing runs
// or costs anything while it waits. Asked once a project; the answer is ▶ Continue with the language: {src} on your own PC,
// sealed as page_lang on the hosted service (web/box_cloud.js boxAnswer: the price the start was agreed at).
// Loaded after projects.js, which works without it (such a project then waits; no new one asks on the hosted service).
"use strict";
const LANGQ = { busy: "" };   // the project whose answer is on its way
/** Does this project wait for the answer? (a row of the hosted list knows the clear word only) */
window.langqWaits = (j) => !!j && j.state === "awaiting" && (inCloud() ? j.note_code === "other_lang" : !!j.other_lang);
/** The two languages, {found, src}, or null (also while the sealed detail is not open). */
window.langqOf = (j) => {
  const q = window.langqWaits(j) ? j.other_lang : null;
  return q && typeof q.found === "string" && typeof q.src === "string" && q.found && q.src && q.found !== q.src ? q : null;
};
// projects.js mgRenderHead
window.langqRender = () => {
  const box = $("#langq"), j = MG.job, q = langqOf(j);
  if (!box) return;
  const busy = !!q && LANGQ.busy === j.id, names = q ? { found: langName(q.found), chosen: langName(q.src) } : null;
  const more = q && inCloud() ? window.boxAnswerText?.(j) || [] : [];
  const html = q ? `<p id="langq-ask"><b>${esc(t("langq.ask", names))}</b></p>${more.map((s) => `<p class="mg-hint">${esc(s)}</p>`).join("")}
    <div class="langq-acts"><button type="button" class="primary sm" data-langq="found">${esc(t("langq.change", names))}</button><button
      type="button" class="ghost sm" data-langq="src">${esc(t("langq.keep", names))}</button></div>` : "";
  if (box.dataset.html !== html) {   // (drawn again only when it changed: a poll never takes the focus from a button)
    const had = box.contains(document.activeElement) ? document.activeElement.dataset.langq : "";
    box.dataset.html = html;
    box.innerHTML = html;
    box.querySelectorAll("[data-langq]").forEach((b) => { b.onclick = () => langqAnswer(b.dataset.langq); });
    if (had) box.querySelector(`[data-langq="${had}"]`)?.focus({ preventScroll: true });
  }
  box.querySelectorAll("[data-langq]").forEach((b) => { b.disabled = busy; });
  box.hidden = !q;
};
async function langqAnswer(which) {
  const j = MG.job, q = langqOf(j);
  if (!q || LANGQ.busy) return;   // (pressed twice: one answer)
  LANGQ.busy = j.id;
  window.langqRender();
  const src = which === "found" ? q.found : q.src;
  try {
    let said = "";
    if (inCloud()) {
      const a = window.boxAnswer(j), r = await cloudTask(j.id, "resume", { page_lang: src, ...a.sealed }, null, a.clear);
      said = window.boxStarted?.(r, a) || "";
    } else await postJSON(`/api/projects/${encodeURIComponent(j.id)}/resume`, { src });
    toast(said || tLater(t, "toast.resumed"), false, said ? 8000 : 5000);
  } catch (e) {
    // (answered in another tab or by the person's agent: the project as it is now says so)
    const there = e.status === 409 && ["no_question", "lang_answered", "busy"].includes(e.body?.code);
    if (e.stale) return;
    if (e.status === 402 && inCloud()) cloudStartFailed(e);
    else if (!there && !e.cancelled) toast(() => (inCloud() ? cryptText(e) : e.message), true);
  } finally {
    LANGQ.busy = "";
    window.langqRender();
  }
  await mgLoad();
  if (MG.job?.id === j.id) await mgOpen(j.id, true);
}
;
// /static/signs_later.js
// SPDX-License-Identifier: AGPL-3.0-only
// 🖌 The second round (the app on your own PC, transapp/signs_later.py): a run letters every page with this app's plain letters,
// then the signs and sound effects get better ones, page by page. The project is finished meanwhile: it is read, edited and
// exported. Its detail says what is to come (`signs`: {left, of}). Here:
//   - a page that gets its better signs while it is on the screen (the viewer, Edit mode, the reader, the drawing editor)
//     changes its picture in place: nothing is drawn anew, so the scroll, the zoom, the chosen line, the focus and a
//     half-typed line stay as they are; the picture is loaded and decoded first, so nothing flickers;
//   - a download says once that the signs are still being improved (Export: web/exports.js).
// Loaded after projects.js, whose sgWorks / sgQuiet ask here. The hosted service has no second round.
"use strict";
window.signsLater = (() => {
  const works = (j) => !!j && !inCloud() && !!j.signs && (j.state === "done" || j.state === "awaiting");
  // what a page's new picture changes in its detail, and a line's of it; everything else means the page itself changed
  const PAGE = new Set(["v", "left", "left_rev", "left_pending", "hist", "units"]), LINE = new Set(["fit", "area", "look", "lettering", "facts"]);
  const rest = (o, skip) => JSON.stringify(Object.entries(o || {}).filter(([k]) => !skip.has(k)));
  /** The page as it is drawn (MG.drawn) and as it is now: the same but for its picture? */
  const same = (d, p) => !inCloud() && !!d?.p?.done && !!p.done && d.units.length === p.units.length
    && rest(d.p, PAGE) === rest(p, PAGE) && d.units.every((u, i) => rest(u, LINE) === rest(p.units[i], LINE));
  /** A refresh of the open project (projects.js mgRefresh; `was` = its detail before) that draws nothing anew by itself: only
   * the second round is, or was, at work, and the page in sight is the one drawn. mgShowNew then looks at that page. */
  const quiet = (was) => {
    const j = MG.job, p = mgCur();
    return !!was && !!j && was.id === j.id && was.state === j.state && (works(was) || works(j)) && !!p && MG.drawn?.job === j.id && MG.drawn.page === p.name
      && was.pages.length === j.pages.length && was.pages.every((q, i) => q.name === j.pages[i].name && !!q.done === !!j.pages[i].done)
      && JSON.stringify([was.reader, was.options]) === JSON.stringify([j.reader, j.options]);
  };
  /** Every picture of the page on the screen gets the new one, once that is loaded. */
  async function picture(p) {
    const id = MG.job.id, path = mgPath("out", p), here = () => $$("img[data-dr]").filter((im) => im.dataset.dr === p.name);
    if (!here().length) return;
    let url = mgUrl("out", p);
    try {
      if (accessOn()) url = await accessPicLoad(path);
      const im = new Image(); im.src = url; await im.decode();
    } catch (e) { /* the page's own <img> asks for it then */ }
    // (another project, or a newer picture meanwhile: that one is on its way by itself)
    const now = MG.job?.id === id && MG.job.pages.find((q) => q.name === p.name);
    if (!now || now.v !== p.v) return;
    for (const im of here()) {
      if (im.getAttribute("src") === url) continue;
      if (accessOn()) im.dataset.apic = path;   // (the picture kept in memory is in use: web/access.js)
      im.src = url;
    }
  }
  // what a line's row and its box on the page show of its lettering
  const shown = (u) => JSON.stringify([mgFlagged(u), !!u.fit?.overflow, u.fit?.dir, u.lettering, u.look, lnPctOf(u.scale) === 100 ? 0 : u.fit?.size]);
  /** The viewer's page `d` as drawn, `p` as it is now (same() is true): its picture in place. -> true: nothing else to do. */
  function show(d, p) {
    if (d.p.v !== p.v) { picture(p); window.drPicNew?.(); }
    if (p.units.some((u, i) => shown(u) !== shown(d.units[i]))) return false;   // (its rows once nothing is under the hand: rows)
    MG.drawn.p = p; MG.drawn.units = p.units;
    marks(p);
    return true;
  }
  /** The rows of the lines whose chips changed, with what is typed in them kept (web/lines.js mgRenderUnits). */
  function rows() {
    mgRenderUnits();
    marks(mgCur());
    window.rdRender?.();
  }
  // the boxes and the letter size's hover text follow the new lettering; no box is made anew
  function marks(p) {
    const by = new Map(p.units.map((u) => [String(u.id), u]));
    $$("#mg-stage .mg-box[data-u]").forEach((b) => { const u = by.get(b.dataset.u); if (u) b.classList.toggle("over", mgFlagged(u)); });
    $$("#mg-units .mg-unit").forEach((r) => {
      const u = by.get(r.dataset.u), el = r.querySelector(".ln-size"), px = u?.fit?.size;
      if (el) el.title = t("unit.sizeTitle") + (px ? "\n" + t("unit.nowPx", { px }) : "");
    });
    window.frRender?.();   // (Edit mode: a sign's text box stands where its letters are now)
    window.msSync?.();     // 🔎 what is still in the source language, checked again for the new picture
  }
  /** The reader (web/reader.js): `was` / `key` = what it shows and what it should show. Only the pictures of `pages` are other
   * ones: they change in place. -> false: it draws the page itself. */
  function reader(was, key, pages) {
    if (inCloud() || !was) return false;
    const strip = key.startsWith("strip|"), a = was.split("|"), b = key.split("|"), n = strip ? 2 : 3;
    if (a.length !== b.length || a.some((x, i) => i !== n && x !== b[i])) return false;
    if (!strip) { if (!pages[0].done) return false; if (b[1] !== "src") picture(pages[0]); return true; }
    const from = a[2].split(","), to = b[2].split(",");
    if (from.length !== to.length || from.some((x, i) => x.slice(-1) !== to[i].slice(-1))) return false;   // (a page more is lettered)
    if (b[1] !== "src") pages.forEach((p, i) => { if (from[i] !== to[i] && p.done) picture(p); });
    return true;
  }
  document.addEventListener("DOMContentLoaded", () => {
    $("#mg-download")?.addEventListener("click", () => { if (works(MG.job)) toast(tLater(t, "prog.signs"), false, 7000); });
  });
  return { works, same, quiet, show, rows, reader };
})();
;
// /static/lines_i18n.js
// SPDX-License-Identifier: AGPL-3.0-only
// The words of the lines table and its drawer (web/lines.js) in English, Japanese and Korean: the same keys in all three
// (tests/ui_i18n.js checks it). The page's language comes from web/i18n.js (uiLang), else <html lang>, else English.
"use strict";
const LINES_I18N = {
  en: {
    title: "Lines",
    count: "{n} lines on this page",
    "count.one": "{n} line on this page",
    stDone: "Done",
    stEdited: "Changed",
    stCheck: "Check",
    stKept: "Kept",
    stWaiting: "Waiting",
    stSent: "Lettering",
    pages: "Unsaved changes on {n} pages",
    "pages.one": "Unsaved changes on {n} page",
    moved: "Pages that changed in the meantime: {pages}. Your changes there were not applied yet: look at them, then press Apply again.",
    gone: "Pages that changed in the meantime: {pages}. Some lines you had changed there no longer exist, so your changes to them are lost.",
    hid: "Pages hidden in the meantime: {pages}. Your changes there are not applied. They are kept and come back when you show the page again.",
    del: "Pages no longer in the project: {pages}. Your changes there were not applied.",
    hidDraw: "Page {page} was hidden in the meantime: the drawing you had not saved there is lost.",
    part: "Pages applied now: {now}. Pages that stay for the next Apply: {rest}.",
    next: "Next to check ({n})",
    noCheck: "No line needs a check",
    aSize: "Letter size of line {id}",
    aFont: "Font of line {id}",
    aDir: "Direction of line {id}",
    aSrc: "Corrected source of line {id}",
  },
  ja: {
    title: "セリフ",
    count: "このページのセリフ {n} 件",
    "count.one": "このページのセリフ {n} 件",
    stDone: "完了",
    stEdited: "変更あり",
    stCheck: "要確認",
    stKept: "原画のまま",
    stWaiting: "待機中",
    stSent: "写植中",
    pages: "未保存の変更があるページ：{n}",
    "pages.one": "未保存の変更があるページ：{n}",
    moved: "その間に変わったページ：{pages}。そこでの変更はまだ反映されていません。確認して、もう一度反映を押してください。",
    gone: "その間に変わったページ：{pages}。変更したセリフの一部がなくなったため、その変更は失われました。",
    hid: "その間に非表示になったページ：{pages}。そこでの変更は反映されていません。変更は残っていて、ページを再表示すると戻ります。",
    del: "プロジェクトからなくなったページ：{pages}。そこでの変更は反映されませんでした。",
    hidDraw: "ページ{page}がその間に非表示になったため、保存していなかった描画は失われました。",
    part: "今回反映するページ：{now}。次の反映に残るページ：{rest}。",
    next: "次の要確認（{n}）",
    noCheck: "確認が必要なセリフはありません",
    aSize: "セリフ {id} の文字サイズ",
    aFont: "セリフ {id} のフォント",
    aDir: "セリフ {id} の向き",
    aSrc: "セリフ {id} の原文の修正",
  },
  ko: {
    title: "대사",
    count: "이 페이지의 대사 {n}개",
    "count.one": "이 페이지의 대사 {n}개",
    stDone: "완료",
    stEdited: "변경됨",
    stCheck: "확인 필요",
    stKept: "원본 유지",
    stWaiting: "대기 중",
    stSent: "식자 중",
    pages: "저장하지 않은 변경이 있는 페이지: {n}",
    "pages.one": "저장하지 않은 변경이 있는 페이지: {n}",
    moved: "그사이 바뀐 페이지: {pages}. 그 페이지의 변경은 아직 적용되지 않았어요. 확인하고 적용을 다시 눌러 주세요.",
    gone: "그사이 바뀐 페이지: {pages}. 거기서 고친 대사 일부가 없어져서 그 변경도 사라졌어요.",
    hid: "그사이 숨겨진 페이지: {pages}. 그 페이지의 변경은 적용되지 않았어요. 변경은 남아 있고, 페이지를 다시 보이게 하면 돌아와요.",
    del: "프로젝트에서 없어진 페이지: {pages}. 그 페이지의 변경은 적용되지 않았어요.",
    hidDraw: "그사이 {page}페이지가 숨겨져서, 거기서 저장하지 않은 그림은 사라졌어요.",
    part: "지금 적용하는 페이지: {now}. 다음 적용으로 남는 페이지: {rest}.",
    next: "다음 확인할 대사 ({n})",
    noCheck: "확인이 필요한 대사가 없어요",
    aSize: "대사 {id}의 글자 크기",
    aFont: "대사 {id}의 글꼴",
    aDir: "대사 {id}의 방향",
    aSrc: "대사 {id}의 원문 수정",
  },
};
/** The language of the lines words: the page's (web/i18n.js uiLang), else <html lang>, else English. */
function lnLang() {
  if (typeof i18nTableLang === "function") return i18nTableLang("LINES_I18N", LINES_I18N);   // web/i18n.js: uiLang, <html lang>
  const h = String(document.documentElement.lang || "");
  return LINES_I18N[h] ? h : "en";
}
/** ltn("count", 1) = "1 line on this page": lt() with the form for n ("count.one" when the language counts n as one). */
function ltn(key, n, vars) {
  const l = lnLang();
  let one = false;
  try { one = new Intl.PluralRules(l).select(Number(n)) === "one" && Number(n) !== 0; } catch (e) { one = l === "en" && Number(n) === 1; }
  const twinned = typeof i18nTableHas === "function" ? i18nTableHas("LINES_I18N", LINES_I18N, l, key + ".one") : (key + ".one") in LINES_I18N[l];
  return lt(one && twinned ? key + ".one" : key, { n, ...vars });
}
/** lt("count", {n}) in the language now; English, then the key itself, when a word is missing. */
function lt(key, vars) {
  let s = (typeof i18nTableWord === "function" ? i18nTableWord("LINES_I18N", LINES_I18N, lnLang(), key) : undefined) ?? LINES_I18N.en[key] ?? key;
  if (vars) s = s.replace(/\{(\w+)\}/g, (m, k) => (k in vars ? String(vars[k]) : m));
  return s;
}
