// /static/settings_i18n.js
// SPDX-License-Identifier: AGPL-3.0-only
// The words of the Settings screen in English, Japanese and Korean: the same keys in all three. They join the page's
// dictionary (web/i18n.js I18N) when this file loads, so data-i18n attributes and t() find them like any other word.
"use strict";
const SETTINGS_I18N = {
  en: {
    "setx.iface": "Interface",
    "setx.keys": "One-key shortcuts",
    "setx.keysHelp": "In the reader: 1 2 3, S, W, F, D, ? (and R on an open project). Off: the same keys only with Alt, so a stray key or speech input does nothing.",
    "setx.keysOn": "On",
    "setx.uiLang": "Language of this page",
    "setx.uiLangHelp": "Automatic: your browser's language, else English. A language you choose is remembered in this browser only.",
    "setx.auto": "Automatic (browser)",
    "setx.autoNow": "Automatic picks:",
    "setx.theme": "Light or dark",
    "setx.themeHelp": "Match the system: light or dark as this device is set, and it changes with it. A choice is remembered in this browser only. The comic pages keep their own colours.",
    "setx.themeSystem": "Match the system",
    "setx.themeLight": "Light",
    "setx.themeDark": "Dark",
    "setx.themeNowLight": "This device is set to light now.",
    "setx.themeNowDark": "This device is set to dark now.",
    "setx.defaults": "Defaults per language",
    "setx.tr": "Translation",
    "setx.agent": "Agent connection",
    "setx.agentHelp": "Let an AI agent you run read and correct lines in this page.",
    "setx.agentOpen": "Open the agent connection",
    "setx.about": "About",
  },
  ja: {
    "setx.iface": "表示",
    "setx.keys": "1 キーのショートカット",
    "setx.keysHelp": "読書モードの 1 2 3、S、W、F、D、?（開いているプロジェクトでは R も）。オフにすると Alt と一緒に押したときだけ働き、うっかり押したキーや音声入力では何も起きません。",
    "setx.keysOn": "オン",
    "setx.uiLang": "このページの言語",
    "setx.uiLangHelp": "自動：ブラウザの言語、なければ英語。選んだ言語はこのブラウザにだけ記憶されます。",
    "setx.auto": "自動（ブラウザ）",
    "setx.autoNow": "自動で選ばれる言語：",
    "setx.theme": "ライト / ダーク",
    "setx.themeHelp": "システムに合わせる：この端末の設定に合わせてライトかダークになり、端末の設定を変えると一緒に変わります。選んだモードはこのブラウザにだけ記憶されます。マンガのページの色は変わりません。",
    "setx.themeSystem": "システムに合わせる",
    "setx.themeLight": "ライト",
    "setx.themeDark": "ダーク",
    "setx.themeNowLight": "この端末は今ライトに設定されています。",
    "setx.themeNowDark": "この端末は今ダークに設定されています。",
    "setx.defaults": "言語ごとの初期設定",
    "setx.tr": "翻訳",
    "setx.agent": "エージェント接続",
    "setx.agentHelp": "自分で動かすAIエージェントが、このページのセリフを読んで修正できます。",
    "setx.agentOpen": "エージェント接続を開く",
    "setx.about": "このアプリについて",
  },
  ko: {
    "setx.iface": "화면",
    "setx.keys": "한 키 단축키",
    "setx.keysHelp": "읽기 모드에서 1 2 3, S, W, F, D, ? 키를 써요(열린 프로젝트에서는 R 포함). 끄면 Alt와 함께 누를 때만 작동하므로, 잘못 누른 키나 음성 입력에는 반응하지 않아요.",
    "setx.keysOn": "켜짐",
    "setx.uiLang": "이 페이지의 언어",
    "setx.uiLangHelp": "자동: 브라우저 언어, 없으면 영어를 써요. 직접 고른 언어는 이 브라우저에만 저장돼요.",
    "setx.auto": "자동 (브라우저)",
    "setx.autoNow": "자동 선택 언어:",
    "setx.theme": "라이트 / 다크",
    "setx.themeHelp": "시스템 설정에 맞춤: 이 기기의 설정에 따라 라이트나 다크로 바뀌며, 기기 설정을 바꾸면 함께 바뀌어요. 고른 모드는 이 브라우저에만 저장돼요. 만화 페이지의 색은 바뀌지 않아요.",
    "setx.themeSystem": "시스템 설정에 맞춤",
    "setx.themeLight": "라이트",
    "setx.themeDark": "다크",
    "setx.themeNowLight": "이 기기는 지금 라이트로 설정돼 있어요.",
    "setx.themeNowDark": "이 기기는 지금 다크로 설정돼 있어요.",
    "setx.defaults": "언어별 기본 설정",
    "setx.tr": "번역",
    "setx.agent": "에이전트 연결",
    "setx.agentHelp": "직접 실행하는 AI 에이전트가 이 페이지의 대사를 읽고 고칠 수 있어요.",
    "setx.agentOpen": "에이전트 연결 열기",
    "setx.about": "정보",
  },
};
// into the page's dictionary (web/i18n.js loads first; without it the page keeps its English texts)
if (typeof I18N !== "undefined") for (const l of Object.keys(SETTINGS_I18N)) if (I18N[l]) Object.assign(I18N[l], SETTINGS_I18N[l]);
;
// /static/history.js
// SPDX-License-Identifier: AGPL-3.0-only
// 🕘 The page's undo / redo history: one per page for every saved change of it, whoever made it (the user in the page, an
// AI agent through the agent tools, the translator model when it translates or reads a page or lines again). ↶ Undo,
// ↷ Redo and 🕘 (a drawer at the right edge, a sheet from the bottom on a phone: the page's steps as a timeline, who made
// each one as a chip, ↶ ↷ at its foot, why the steps cannot move when they cannot) beside 💾 Apply; the keys Ctrl+Z, Ctrl+Shift+Z and Ctrl+Y (⌘ on a Mac)
// while a page is open, but not while a text field has the focus (there the browser's own undo of the typing works) and
// not in the 📖 reader; a toast after each step. The 🎨 editor (web/draw.js) undoes its unsaved strokes first and comes
// here when none are left (histDo).
// The history comes from a source, read at every call: window.historySource = {get(project, page), undo(project, page),
// redo(project, page)}, each a promise of {page, cursor, steps: [{id, who, what, n?, t, undone}] (the oldest first),
// can_undo, can_redo, locked} (undo / redo: the state after the step, + queued when the page went into the queue). A
// refusal is an Error whose .code is "history_locked" (.locked = the reason), "no_undo" or "no_redo". This file sets the
// local app's routes (GET /api/projects/{id}/history/{page}, POST …/undo, …/redo) unless another file set its own first;
// the online service shows no history until its own source is set.
// Hooked into projects.js by: mgRender -> histRender(), mgWipe -> histWipe(). Words: web/i18n.js hist.*, code.*.
"use strict";
const HIST_WHO = { user: "hist.who.user", agent: "hist.who.agent", model: "hist.who.model" };
// (replace = find and replace over the project, names = a name change: one step per page, n = the lines changed on it;
// hide / show = "Hide this page" and "Show again": undoing a hide shows the page again; letter = only lines' lettering
// changed: 🤖 the agent's own lettering (letter_lines) or "Use this app's lettering", n = the lines)
const HIST_WHAT = ["edit", "frames", "line", "retranslate", "reread", "draw", "draw_clear", "replace", "names", "hide", "show", "letter"];
const HIST_LOCKS = ["running", "waiting", "no_base", "project"];
const HIST_CODES = ["history_locked", "no_undo", "no_redo"];
// st: what the source said about the open page {cursor, steps (null = not asked yet), can_undo, can_redo, locked};
// key: "project|page" of the page shown; sig: what st was taken from; none: the server has no history for it
const HI = { st: null, key: "", cid: "", page: "", sig: "", hsig: "", none: false, busy: false, pop: false, asking: 0, wired: false, lang: "", run: null, next: [] };

// ---------------------------------------------------------------- the local app's source
const histPath = (cid, page) => `/api/projects/${encodeURIComponent(cid)}/history/${encodeURIComponent(page)}`;
/** a refusal of the routes as .code (+ .locked): the body's code, or its error when that is one of the codes */
function histErr(e) {
  const b = e && e.body && typeof e.body === "object" ? e.body : {};
  const code = typeof b.code === "string" ? b.code : HIST_CODES.includes(b.error) ? b.error : "";
  if (code && !e.code) e.code = code;
  if (typeof b.locked === "string" && e.locked == null) e.locked = b.locked;
  return e;
}
const histCall = (f) => async (cid, page) => { try { return await f(cid, page); } catch (e) { throw histErr(e); } };
const histLocalSource = {
  get: histCall((cid, page) => api(histPath(cid, page))),
  undo: histCall((cid, page) => postJSON(histPath(cid, page) + "/undo", {})),
  redo: histCall((cid, page) => postJSON(histPath(cid, page) + "/redo", {})),
};
if (!window.historySource) window.historySource = histLocalSource;
const histSrc = () => window.historySource || histLocalSource;
// the online service keeps its history elsewhere (the GPU job the text steps, the tab the drawing steps): until a file sets
// its own source, the local routes do not exist there and nothing is shown
const histOk = () => !inCloud() || (!!window.historySource && window.historySource !== histLocalSource);

// ---------------------------------------------------------------- the answers, checked (they go into markup and titles)
function histNorm(r) {
  if (!r || typeof r !== "object") return null;
  const steps = Array.isArray(r.steps) ? r.steps.filter((s) => s && typeof s === "object").map((s) => ({
    id: String(s.id ?? ""), who: String(s.who ?? "user"), what: String(s.what ?? ""),
    n: s.n != null && Number.isFinite(Number(s.n)) ? Math.max(0, Math.round(Number(s.n))) : null,
    t: Number(s.t) || 0, undone: !!s.undone })) : null;
  const cursor = Number.isInteger(Number(r.cursor)) && r.cursor !== null && r.cursor !== "" ? Number(r.cursor) : null;
  const locked = typeof r.locked === "string" ? r.locked : r.locked ? "running" : "";
  // pending: what the translator model did not finish on the page (↶ calls it off); cancelled: an undo that did that (no
  // step moved)
  const word = (v) => (typeof v === "string" && /^[a-z_]{1,20}$/.test(v) ? v : "");
  return { cursor, steps, can_undo: !!r.can_undo, can_redo: !!r.can_redo, locked, queued: Number(r.queued) || 0,
    pending: word(r.pending), cancelled: word(r.cancelled) };
}
// the project detail's per-page summary {undo, redo, locked, n}: enough for the buttons, not for the list
const histFromDetail = (h) => ({ ...histNorm({ can_undo: h.undo, can_redo: h.redo, locked: h.locked, pending: h.pending }), steps: null });

// ---------------------------------------------------------------- words
const histWho = (s) => (HIST_WHO[s?.who] ? t(HIST_WHO[s.who]) : String(s?.who || ""));
function histWhat(s) {
  const w = s?.what;
  if (!HIST_WHAT.includes(w)) return t("hist.what.other");
  if (s.n != null && tHas(`hist.what.${w}N`)) return t(s.n === 1 ? `hist.what.${w}1` : `hist.what.${w}N`, { n: s.n });
  return t("hist.what." + w);
}
const histLockText = (why) => t(HIST_LOCKS.includes(why) ? "hist.lock." + why : "hist.lock.other");
const histLockTitle = (why) => t("hist.lockedTitle", { why: histLockText(why) });
const histMac = () => /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent || "");
const histKeys = (dir) => (dir === "undo" ? (histMac() ? "⌘Z" : "Ctrl+Z") : (histMac() ? "⌘⇧Z · ⌘Y" : "Ctrl+Shift+Z · Ctrl+Y"));
const histAgo = (ts) => (ts > 0 ? t("now.ago", { took: fmtTook(Math.max(0, Date.now() / 1000 - ts)) }) : "");
function histErrText(e) {
  if (e.code === "history_locked") return e.locked ? histLockTitle(e.locked) : t("code.history_locked");
  if (HIST_CODES.includes(e.code)) return t("code." + e.code);
  return inCloud() && typeof cryptText === "function" ? cryptText(e) : e.message;
}

// ---------------------------------------------------------------- the open page's state
/** Is a step of the open page on its way here, one that takes another press meanwhile? Then the project is at that very step:
 * "running" is no lock, ↶ ↷ stay as they are, and the step's own answer brings the new state. */
const histOwn = () => !!HI.st && HI.busy && HI.run?.key === HI.key && !HI.run.alone;
async function histFetch() {
  const { key, cid, page } = HI, n = ++HI.asking;
  if (!key) return;
  try {
    const r = histNorm(await histSrc().get(cid, page));
    if (n !== HI.asking || key !== HI.key) return;
    HI.st = r?.locked === "running" && histOwn() ? { ...r, locked: "", can_undo: HI.st.can_undo, can_redo: HI.st.can_redo } : r;
  } catch (e) {
    if (n !== HI.asking || key !== HI.key || e.stale) return;
    histErr(e);
    // no such route (a server without the history) or no such page: no buttons; anything else: shown off until the next try
    if (e.status === 404 && !HIST_CODES.includes(e.code)) HI.none = true;
    else HI.st = { cursor: null, steps: null, can_undo: false, can_redo: false, locked: "", failed: true };
  }
  histRender();
  if (HI.pop) histPopRender();
}
/** After every drawing of the viewer (projects.js mgRender): the buttons follow the page shown. */
function histRender() {
  histWire();
  const ctl = $("#hi-ctl"); if (!ctl) return;
  const p = typeof mgCur === "function" ? mgCur() : null, key = MG.job && p ? MG.job.id + "|" + p.name : "";
  if (key !== HI.key) {
    Object.assign(HI, { key, cid: MG.job?.id || "", page: p?.name || "", st: null, sig: "", hsig: "", none: false });
    histPopClose(false);
  }
  ctl.hidden = !key || !histOk() || HI.none;
  if (ctl.hidden) { window.drHistBar?.(); return; }
  /* hosted */
  if (MG.job.sample) { histPaint(); return; }   // 📚 a sample (web/showcase.js): no history to ask for
  /* /hosted */
  // a new summary of the page in the detail (the local app) is enough for the buttons; anything else that changed the page
  // (a new picture, the project's state), any other source, or the open list: the source is asked. (A summary that did not
  // change is not taken again: a step made since, e.g. a drawing saved, is newer than it.)
  const hsig = JSON.stringify(p.hist ?? null), sig = [key, p.v, MG.job.state, (MG.job.redo || []).length].join("|");
  const local = p.hist && typeof p.hist === "object" && histSrc() === histLocalSource;
  if (local && hsig !== HI.hsig) {
    HI.hsig = hsig; HI.sig = sig;
    if (HI.pop) histFetch(); else if (!histOwn()) HI.st = histFromDetail(p.hist);
  } else if (sig !== HI.sig) { HI.sig = sig; histFetch(); }
  histPaint();
}
function histPaint() {
  const u = $("#hi-undo"), r = $("#hi-redo"), l = $("#hi-list-btn"); if (!u) return;
  const st = HI.st, lock = st?.locked || "";
  btnText(u, t("hist.undo")); btnText(r, t("hist.redo"));
  // (while a step is on its way they look at rest and can be pressed all the same: that press is the next step, histDo. An
  // undo on its way leaves something to redo, a redo something to undo: both take a press then, in the order pressed)
  const own = !histDraws() && !HI.run?.alone, way = HI.busy ? [HI.run, ...HI.next].filter((w) => w && w.key === HI.key).map((w) => w.dir) : [];
  u.disabled = (HI.busy && !own) || !st || !!lock || !(st.can_undo || way.includes("redo"));
  r.disabled = (HI.busy && !own) || !st || !!lock || !(st.can_redo || way.includes("undo"));
  for (const b of [u, r]) b.classList.toggle("hi-on", HI.busy && !b.disabled);
  u.title = lock ? histLockTitle(lock) : st?.can_undo ? (st.pending ? t("hist.cancelTitle") + " · " : "") + t("hist.undoTitle", { keys: histKeys("undo") }) : t("hist.noUndo");
  r.title = lock ? histLockTitle(lock) : st?.can_redo ? t("hist.redoTitle", { keys: histKeys("redo") }) : t("hist.noRedo");
  l.title = t("hist.listTitle"); l.setAttribute("aria-label", t("hist.listTitle"));
  l.setAttribute("aria-expanded", HI.pop ? "true" : "false");
  l.classList.toggle("on", HI.pop);
  if (HI.pop && HI.lang !== uiLang()) histPopRender(); else histPopButtons();
  window.drHistBar?.();   // the 🎨 editor's ↶ ↷ follow
}

// ---------------------------------------------------------------- 🕘 the drawer: the page's steps as a timeline (newest on top)
const HIST_ICON_X = '<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg>';
const HIST_ICON_LOCK = '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg>';
function histPopRender() {
  const box = $("#hi-pop"); if (!box || !HI.pop) return;
  HI.lang = uiLang();
  // the focus stays on the drawer's button it was on (the drawer is drawn again after each step)
  const st = HI.st, had = box.contains(document.activeElement) ? document.activeElement.id : "";
  let h = `<div class="hi-pop-head"><b id="hi-pop-title">${esc(t("hist.head"))}</b>`
    + `<button type="button" class="ghost sm" id="hi-pop-close" aria-label="${esc(t("hist.close"))}" title="${esc(t("hist.close"))}">${HIST_ICON_X}</button></div>`
    + `<div class="hi-pop-body">`;
  if (st?.locked) h += `<div class="hi-lock" role="status">${HIST_ICON_LOCK}<span>${esc(histLockTitle(st.locked))}</span></div>`;
  if (!st || !st.steps) h += `<div class="hint">${esc(t(st?.failed ? "hist.loadFail" : "hist.loading"))}</div>`;
  else {
    const row = (s) => `<li class="hi-step${s.undone ? " undone" : ""}">`
      + `<span class="hi-who${HIST_WHO[s.who] ? " hi-" + s.who : ""}">${esc(histWho(s))}</span>`
      + `<span class="hi-what">${esc(histWhat(s))}</span>`
      + `<span class="hi-ago">${esc(histAgo(s.t))}${s.undone ? ` · ${esc(t("hist.undoneTag"))}` : ""}</span></li>`;
    h += `<ol class="hi-list" aria-labelledby="hi-pop-title">${st.steps.slice().reverse().map(row).join("")}`
      + `<li class="hi-step hi-base"><span class="hi-what">${esc(t("hist.base"))}</span></li></ol>`;
    if (!st.steps.length) h += `<div class="hint">${esc(t("hist.empty"))}</div>`;
  }
  // ↶ ↷ in the drawer too: the same steps as the buttons beside Apply
  h += `</div><div class="hi-pop-foot"><button type="button" class="ghost sm" id="hi-pop-undo"></button>`
    + `<button type="button" class="ghost sm" id="hi-pop-redo"></button></div>`;
  box.innerHTML = h;
  $("#hi-pop-close").onclick = () => histPopClose(true);
  $("#hi-pop-undo").onclick = () => histDo("undo");
  $("#hi-pop-redo").onclick = () => histDo("redo");
  histPopButtons();
  if (had && $("#" + had) && !$("#" + had).disabled) $("#" + had).focus();
  else if (had) $("#hi-pop-close").focus();
}
/** The drawer's ↶ ↷: as the buttons beside Apply (enabled, titles). */
function histPopButtons() {
  const u = $("#hi-undo"), r = $("#hi-redo"), pu = $("#hi-pop-undo"), pr = $("#hi-pop-redo");
  if (!u || !pu || !pr) return;
  for (const [a, b] of [[u, pu], [r, pr]]) { btnText(b, a.textContent); b.disabled = a.disabled; b.title = a.title; b.classList.toggle("hi-on", a.classList.contains("hi-on")); }
}
function histPopOpen() {
  if (!HI.key || HI.pop) return;
  HI.pop = true; $("#hi-pop").hidden = false;
  histPopRender(); histPaint();
  $("#hi-pop-close")?.focus();   // the focus goes into the drawer (Esc or ✕ brings it back to 🕘)
  histFetch();   // the list: always as the source has it now
}
function histPopClose(back) {
  if (!HI.pop) return;
  HI.pop = false;
  const box = $("#hi-pop"); if (box) { box.hidden = true; box.replaceChildren(); }
  histPaint();
  if (back) $("#hi-list-btn")?.focus();
}

// ---------------------------------------------------------------- one step back or forward
/** dir "undo" | "redo" on the open page; true when the step was made. Unsaved edits of the page (lines, frames, drawing)
 * would be thrown away by the page drawn again: asked first, as a page turn does. Pressed again while a step is on its way: one
 * more step, made when that one is over (histNext). */
async function histDo(dir) {
  const p = mgCur();
  if (!MG.job || !p || !histOk() || HI.none) return false;
  if (HI.busy) return histDraws() || HI.run?.alone ? false : new Promise((ok) => { HI.next.push({ dir, ok, key: MG.job.id + "|" + p.name }); histPaint(); });
  // an Apply is on its way: its lines are no unsaved edits, they are being saved. The step is taken once they are (web/
  // reader.js edAfterApply: it says so meanwhile, the last wish counts, and nothing follows an Apply that failed)
  if (MG.applyRun) return typeof ED !== "undefined" && ED.open ? edAfterApply(() => histDo(dir)) : false;
  const st = HI.st;
  if (st?.locked) { toast(tLater(histLockTitle, st.locked), true); return false; }
  if (st && !(dir === "undo" ? st.can_undo : st.can_redo)) { toast(tLater(t, "code.no_" + dir), true); return false; }
  if (MG.dirty.has(MG.page) && !confirm(t("hist.dirtyAsk"))) return false;
  const cid = MG.job.id, page = p.name;
  // what is typed or moved from now on, while the step is on its way, stays over the page as it comes back (as during an
  // Apply); what was unsaved before goes, as asked
  const strokes = typeof drDirty === "function" && drDirty(), run = HI.run = { dir, key: cid + "|" + page, alone: histAlone(st, dir) };
  const late = typeof mgLateEdits === "function" ? mgLateEdits(run, window.frApplyFields?.() || null) : null;
  let made = false;
  HI.busy = true; histPaint();
  try {
    const r = histNorm(await histSrc()[dir](cid, page));
    // (a question about this page asked before now knows it as it was during the step, "running": an answer to it that comes
    // after this one is no news any more)
    if (r && HI.key === run.key) HI.asking++;
    if (MG.job?.id !== cid) return true;
    made = true;
    // the restored lines and picture: the page read again and drawn, as after 💾 Apply
    if (strokes || !late) MG.dirty.delete(MG.job.pages.findIndex((x) => x.name === page));
    await mgOpen(cid, true, late);
    if (late && !run.drawn) late()?.();   // (not drawn: its read failed, or a newer one drew the page)
    if (r && HI.key === cid + "|" + page) { HI.st = r; histPaint(); if (HI.pop) histPopRender(); }
    window.drHistChanged?.(cid, page);
    if (r?.queued) { await mgLoad(); toast(tLater(t, "hist.queued"), false, 7000); }
    // the step just undone is the first of the undone ones; the step just redone is the newest applied one (an undo that
    // called the model's unfinished work off moved no step: said so, no step named)
    if (r?.cancelled) { toast(tLater(t, "hist.cancelled")); return true; }
    const s = r?.steps && r.cursor != null ? r.steps[dir === "undo" ? r.cursor : r.cursor - 1] : null;
    toast(() => (s ? t(dir === "undo" ? "hist.undone" : "hist.redone", { who: histWho(s), what: histWhat(s) }) : t(dir === "undo" ? "hist.undoneShort" : "hist.redoneShort")));
    return true;
  } catch (e) {
    if (e.stale) return false;
    histErr(e);
    toast(tLater(histErrText, e), true);
    if (e.code === "history_locked" && HI.st) HI.st = { ...HI.st, locked: e.locked || "running" };
    HI.sig = ""; histFetch();
    return false;
  } finally { HI.busy = false; if (HI.run === run) HI.run = null; histPaint(); histNext(made); }
}
/** 🎨 Draw is open: its ↶ ↷ take the unsaved strokes first and load the drawing again after a step, one at a time. */
const histDraws = () => typeof DR !== "undefined" && !!DR.open;
/** The online service: a text step is a task of its own, and until it is done the project takes no other. So nothing is kept
 * behind it, and ↶ ↷ go off at the press; behind a drawing step, which needs no task, a press is kept. */
const histAlone = (st, dir) => inCloud() && (!!st?.pending || !/^draw/.test(st?.steps?.[dir === "undo" ? st.cursor - 1 : st.cursor]?.what || ""));
/** The steps asked for while the last one was on its way: the next one is made now, on the page it was pressed on. One that
 * cannot be made is passed over, as a press on it alone would be (none is left that way, or its page was left). None is made
 * after a step that failed or was not taken (the question before it answered No), over an Apply sent since, or under 🎨 Draw
 * opened since; none stays behind for a later press. */
function histNext(made) {
  const p = mgCur(), key = MG.job && p ? MG.job.id + "|" + p.name : "", st = HI.st;
  const go = made && !MG.applyRun && !histDraws() && !!key && key === HI.key && !!st && !st.locked;
  for (let w; (w = HI.next.shift());) {
    if (!go || w.key !== key || !(w.dir === "undo" ? st.can_undo : st.can_redo)) { w.ok(false); continue; }
    const end = (ok) => { w.ok(ok); if (!ok && !HI.busy) histNext(false); };
    histDo(w.dir).then(end, () => end(false));
    return;
  }
}
// a field where the browser's own undo belongs (the typing in a line, a name, a link)
const histTyping = (el) => !!el && (el.isContentEditable || el.tagName === "TEXTAREA" || el.tagName === "SELECT"
  || (el.tagName === "INPUT" && !/^(checkbox|radio|button|submit|reset|range|color|file|image)$/i.test(el.type || "")));
function histKey(e) {
  if (e.defaultPrevented || e.altKey || !(e.ctrlKey || e.metaKey)) return;
  const k = String(e.key || "").toLowerCase();
  if (k !== "z" && k !== "y") return;
  // not behind the reader, ⚙, 💳, the agent's box, the "Add a project" screen or the 🎨 editor (which has its own: web/draw.js)
  if ($("#manga")?.hidden || (typeof MGR !== "undefined" && MGR.open) || OV.open || (typeof mgHiddenBehind === "function" && mgHiddenBehind())) return;
  if (histTyping(document.activeElement)) return;
  if (!MG.job || !mgCur() || $("#hi-ctl")?.hidden) return;
  e.preventDefault();
  if (e.repeat && HI.busy) return;   // (a key held down goes on step by step, it does not pile them up)
  histDo(k === "y" || e.shiftKey ? "redo" : "undo");
}
function histWire() {
  if (HI.wired || !$("#hi-ctl")) return;
  HI.wired = true;
  $("#hi-undo").onclick = () => histDo("undo");
  $("#hi-redo").onclick = () => histDo("redo");
  $("#hi-list-btn").onclick = () => (HI.pop ? histPopClose(false) : histPopOpen());
  document.addEventListener("keydown", histKey);
  document.addEventListener("keydown", (e) => {
    if (HI.pop && e.key === "Escape" && !OV.open && !(typeof MGR !== "undefined" && MGR.open)) { e.preventDefault(); histPopClose(true); }
  });
  document.addEventListener("click", (e) => { if (HI.pop && !e.target.closest?.("#hi-ctl")) histPopClose(false); });
}
/** The account left the page (projects.js mgWipe): nothing of it stays. */
function histWipe() {
  histPopClose(false);
  for (const x of HI.next.splice(0)) x.ok(false);
  Object.assign(HI, { st: null, key: "", cid: "", page: "", sig: "", hsig: "", none: false, busy: false, asking: HI.asking + 1 });
  const c = $("#hi-ctl"); if (c) c.hidden = true;
}
/** For the 🎨 editor: the open page's history as known ({can_undo, can_redo, locked} or null), and a fresh look after a
 * drawing was saved or removed (the server made a step of it). */
window.histState = (cid, page) => (histOk() && !HI.none && HI.key === cid + "|" + page ? HI.st : null);
window.histRefresh = () => { if (HI.key) { HI.sig = ""; histFetch(); } };
window.histRender = histRender;
window.histWipe = histWipe;
window.histDo = histDo;
;
// /static/history_cloud.js
// SPDX-License-Identifier: AGPL-3.0-only
// ↶ ↷ The page's undo / redo history in the online service: window.historySource for web/history.js (the page's Undo /
// Redo, the keys, the 🕘 list, the 🎨 editor's stored steps) and for the agent tools of this tab (web/agent_backend.js),
// set by cloud.js cloudStart. One list per page, merged from two places:
//   - the text steps (hand edits, an agent's edits, the translator model's) are kept by the GPU job with the project
//     (sealed like every project file); the opened detail carries each page's steps (pages[].hist {cursor, steps}).
//     Undoing or redoing one is one edit task {page, history: "undo" | "redo"} sealed to the GPU job (one of the day's
//     tasks; pricing v2: one of the day's free changes instead, cloud.js cloudMove), which letters the page
//     again (pricing v2: a step that lettered the page keeps the page before and after it, so its ↶ / ↷ puts the page
//     back from that saved page; where there is none the service letters it on its own cost, histCloudAgain; never a
//     price; a change over many pages (🔍 Replace all) is one step for all its pages, moved together from any of them:
//     box_cloud.js boxHistPlan); the page (each page of such
//     a group) follows it as it follows a 💾 Apply (the project shows as being worked on until the job is done);
//   - the drawing steps (a 💾 Save or 🗑 of the 🎨 editor, an agent's drawing tool) are kept by this tab: listed in the
//     sealed drawing JSON (web/draw_cloud.js `hist`), the layers each step left in own sealed objects beside it, read
//     only for an undo or a redo; undoing one puts the layers back at once, with no task. 30 are kept per page (fewer only
//     when the project's drawing storage is full, or a page's frame shapes are very many); a step whose stored layer is
//     gone is passed over.
// The order: the text steps by their number (the GPU job counts them); a drawing step keeps the number of the newest text
// step there was when it was made (`ta`) and goes right after that one (two clocks a second apart never swap two steps).
// The time shown: the GPU job's clock for a text step; for a drawing step this tab's clock corrected by its offset to GET
// /api/time (the clock sealed tasks are stamped with). The newest applied step is what Undo takes, the oldest undone one
// what Redo takes. A new drawing step drops the undone text steps from the redo side (named in the
// drawing JSON, `tvoid`, until the GPU job's next text step cuts them); a new text step drops the undone drawing steps
// (an undone drawing step keeps the newest text step's number of that moment, `ut`: a text step made after it voids it).
// Locked (history.js says why) while the project is being worked on (a task of it on its way included), while the page
// is not lettered yet, and while the project is not wholly lettered (no edit task is taken then; but one that waits for
// its quote takes ↶ ↷, for a page without its picture too: hcLock). A text step's undo /
// redo names the step the page means (`step`): the GPU job refuses (no_undo / no_redo) when its own next one is another,
// so a list older than the job's never moves a step it does not show. A drawing save waits (refused, histCloudStamp)
// while the project is being worked on or a history task of the page is on its way: its place in the list is read from
// the text steps, which are about to change then.
"use strict";
// off: the service's clock minus this tab's (seconds), asked again every 10 minutes; sent: "job|page" -> the history
// task this tab sent {rev, upd (the project's at sending), at, seen (the project was seen at work since), task (its
// fields), again (it went out a second time: histCloudAgain)}, one for all the pages the task moves
const HC = { off: null, offAt: 0, sent: new Map() };
// the GPU job's refusals said in the page's words (page_waiting: the page waits for its 🈂 / 🔎; projects.js says it
// for a 💾 Apply, the list keeps it here with the others; undo_paused: a step the service would letter on its own cost, and
// the account's pages for that are used up for today; move_letters: one that was not sent again, this tab knows nothing of it)
const HC_CODES = ["history_locked", "no_undo", "no_redo", "page_waiting", "undo_paused", "move_letters"];

async function hcOffset() {
  if (HC.off !== null && Date.now() - HC.offAt < 600000) return HC.off;
  try {   // (the answer is whole seconds, taken somewhere between the ask and the answer: the middle of both)
    const t0 = Date.now(), now = Number((await api("/api/time"))?.now), t1 = Date.now();
    if (Number.isFinite(now) && now > 0) { HC.off = now + 0.5 - (t0 + t1) / 2000; HC.offAt = t1; }
  } catch (e) { if (e.stale) throw e; }
  return HC.off ?? 0;
}
const hcSeq = (id) => { const m = /^s(\d+)$/.exec(String(id || "")); return m ? Number(m[1]) : 0; };
/** a refusal as history.js and the agent tools read it: .code (+ .locked), the page's sentence */
function hcRefuse(code, locked = "") {
  const e = new Error(code === "history_locked" && locked && typeof histLockTitle === "function" ? histLockTitle(locked) : t("code." + code));
  e.code = code;
  if (code === "history_locked") e.locked = locked || "running";
  return e;
}
/** the project as the page knows it (the open one, kept fresh by the page's polling), or read now */
const hcJob = async (cid, fresh) => (!fresh && MG.job?.id === cid ? MG.job : cloudJob(cid));
const hcTextSteps = (p) => (p && p.hist && Array.isArray(p.hist.steps) ? p.hist.steps.filter((s) => s && typeof s.id === "string") : null);

/** a history task this tab sent: settled once the project was at work and is not any more (or moved on); a refusal of
 * the GPU job (the project left as it was, its code clear) said in the page's words */
function hcSettle(job, page) {
  const k = job.id + "|" + page, s = HC.sent.get(k);
  if (!s) return;
  if (mgActive(job.state)) { s.seen = true; return; }
  const moved = s.seen || Number(job.rev || 0) > s.rev || Number(job.updated || 0) > s.upd;
  if (!moved && Date.now() - s.at < 120000) return;   // not taken up yet
  HC.sent.delete(k);
  if (moved && job.note_code === "edit_failed" && HC_CODES.includes(job.error_code)) toast(tLater(t, "code." + job.error_code), true, 9000);
}
/** one history task sent now, for the pages it moves */
function hcSent(job, pages, task) {
  const s = { rev: Number(job.rev || 0), upd: Number(job.updated || 0), at: Date.now(), seen: false, task };
  for (const pg of pages) HC.sent.set(job.id + "|" + pg, s);
}
/** ↶ ↷ The service puts a step back from the page's saved copy, with no card; where there is no such copy it changes
 * nothing and says move_letters. The same step then goes out once more by itself, no question, no price: the service
 * letters the page on its own cost now (deploy/worker/src/projects.js boxTask, `letters`). Called for every project read,
 * before anything of it shows (cloud.js cloudJob): the page, its toasts and an agent's wait see one step on its way,
 * never a failure in between. A step sent by another tab, or before a reload, is not this tab's: its words say so. */
window.histCloudAgain = (job) => {
  if (job.error_code !== "move_letters" || mgActive(job.state)) return;
  const s = [...HC.sent].filter(([k, x]) => k.startsWith(job.id + "|") && x.task).map(([, x]) => x).sort((a, b) => b.at - a.at)[0];
  const newer = s && (Number(job.rev || 0) > s.rev || Number(job.updated || 0) > s.upd);
  if (!s || (s.again ? newer : !newer && !s.seen)) return;   // (said of an older step; or of this one's second try)
  if (!s.again) {
    Object.assign(s, { again: true, rev: Number(job.rev || 0), upd: Number(job.updated || 0), at: Date.now(), seen: false });
    cloudTask(job.id, "edit", s.task).catch((e) => {
      for (const [k, x] of [...HC.sent]) if (x === s) HC.sent.delete(k);
      if (!e.stale) toast(e.message, true, 9000);
    });
  }
  Object.assign(job, { state: "queued", note_code: "", error_code: "" });   // (as the next reading will say)
};
function hcLock(job, p) {
  const s = HC.sent.get(job.id + "|" + (p ? p.name : ""));
  if (mgActive(job.state) || s) return "running";
  if (!p) return "no_base";
  // (a page whose 🈂 / 🔎 or lines sent to the model did not end is not locked: nothing is queued between two tasks, and
  // ↶ calls that work off; while a task of the project is queued or runs, the project is active: "running" above)
  // a project that waits for its quote takes ↶ ↷ all the same: a finished page read again that found more text has its
  // finished picture one ↶ away, free (the GPU job keeps it), whether or not the quote is ever confirmed
  const quote = job.state === "awaiting" && job.note_code === "quote";
  if (!p.done) return quote && (hcTextSteps(p) || []).length ? "" : "no_base";
  if (quote) return "";
  // a project not wholly lettered takes no edit task (the service answers not_finished until ▶ Continue letters the rest)
  return Number(job.n_pages) > 0 && Number(job.n_done) < Number(job.n_pages) ? "project" : "";
}

/** The merged history of one page -> {view (history.js's shape), job, tseq (the newest text step's number), tids}.
 * fresh: the project read now (an undo / redo, the agent tools); strict: a drawing history that cannot be read fails. */
async function hcView(cid, page, o = {}) {
  const job = await hcJob(cid, o.fresh);
  const p = (job.pages || []).find((x) => x.name === page) || null;
  hcSettle(job, page);
  const off = await hcOffset();
  const all = hcTextSteps(p) || [];
  let dr = { steps: [], tvoid: [] };
  if (p && p.done && window.drawStore && typeof window.drawStore.history === "function") {
    try { dr = await window.drawStore.history(cid, page); } catch (e) { if (e.stale || o.strict) throw e; }
  }
  const tvoid = new Set(dr.tvoid || []);
  const tseq = all.reduce((m, s) => Math.max(m, hcSeq(s.id)), 0);
  // (a voided step is hidden while it is undone only: one the GPU job redid after the drawing step named it is shown)
  const text = all.filter((s) => !(s.undone && tvoid.has(s.id))).map((s) => ({ id: s.id, who: String(s.who || "user"), what: String(s.what || "edit"),
    ...(Number.isInteger(s.n) ? { n: s.n } : {}), ts: Number(s.t) || 0, undone: !!s.undone, kind: "text" }));
  const draw = (dr.steps || []).filter((s) => !(s.undone && Number.isFinite(s.ut) && tseq > s.ut)).map((s) => ({ id: s.id, who: s.who,
    what: s.what, ...(Number.isInteger(s.n) ? { n: s.n } : {}), ts: Number(s.t) || 0, undone: !!s.undone, kind: "draw",
    // (a step without its text step's number: placed by time)
    ta: Number.isFinite(s.ta) ? s.ta : all.filter((x) => (Number(x.t) || 0) <= (Number(s.t) || 0)).reduce((m, x) => Math.max(m, hcSeq(x.id)), 0) }));
  // each drawing step after the text step it followed, before the next one; the text steps in their own order
  const merged = [];
  let di = 0;
  for (const s of text) {
    while (di < draw.length && draw[di].ta < hcSeq(s.id)) merged.push(draw[di++]);
    merged.push(s);
  }
  merged.push(...draw.slice(di));
  // applied steps first, then the undone ones (each in time order): steps[cursor - 1] is Undo's, steps[cursor] Redo's
  const steps = [...merged.filter((s) => !s.undone), ...merged.filter((s) => s.undone)];
  const cursor = steps.filter((s) => !s.undone).length, locked = hcLock(job, p);
  // what the model still owes the page (a 🈂 / 🔎 or lines that did not end): ↶ calls it off (the GPU job's history_step)
  const pending = !locked && p && p.hist && ["read", "translate", "line"].includes(p.hist.pending) ? p.hist.pending : "";
  const view = { page, cursor, locked, can_undo: !locked && (cursor > 0 || !!pending), can_redo: !locked && cursor < steps.length,
    ...(pending ? { pending } : {}), steps: steps.map(({ ts, ta, ...s }) => ({ ...s, t: ts ? ts - off : 0 })) };
  return { view, job, tseq, tids: all.map((s) => s.id), tvoid };
}

/** ↶ / ↷ one step of the page's merged history. A text step: one edit task to the GPU job (o.who "agent" for an agent
 * tool's call), answered at once with the state it will bring (queued: 1, locked until the job lettered the page); a
 * drawing step: put back in the drawing store now. */
async function hcStep(cid, page, dir, o = {}) {
  const { view, job, tseq, tvoid } = await hcView(cid, page, { fresh: true, strict: true });
  if (view.locked) throw hcRefuse("history_locked", view.locked);
  if (dir === "undo" && view.pending) {   // ↶ calls the model's unfinished work off: the GPU job puts the text in force back
    const off = { page, history: "undo", ...(o.who === "agent" ? { who: "agent" } : {}) };
    await cloudTask(cid, "edit", off);
    hcSent(job, [page], off);
    const { pending, ...rest } = view;
    return { ...rest, can_undo: false, can_redo: false, locked: "running", queued: 1, cancelled: pending };
  }
  const k = dir === "undo" ? view.cursor - 1 : view.cursor, s = view.steps[k];
  if (!s) throw hcRefuse("no_" + dir);
  if (s.kind === "draw") {
    try { await window.drawStore.histMove(cid, page, dir, { id: s.id, tseq }); }
    catch (e) { throw e.code === "no_undo" || e.code === "no_redo" ? hcRefuse(e.code) : e; }
    return (await hcView(cid, page, { fresh: true })).view;
  }
  // an applied step a drawing step once dropped from the redo side (the GPU job redid it since, e.g. for an older page):
  // undone now, it belongs on the redo side again, so the drawing JSON stops naming it first
  if (dir === "undo" && tvoid.has(s.id) && typeof window.drawStore?.histUnvoid === "function") await window.drawStore.histUnvoid(cid, page, [s.id]);
  // (the step this list shows as the one to move: the GPU job moves it or refuses, never another one)
  const task = { page, history: dir, step: s.id, ...(o.who === "agent" ? { who: "agent" } : {}) };
  await cloudTask(cid, "edit", task);
  // (a change over many pages moves as one: each page of its group waits for the job, as this one does)
  const plan = typeof boxHistPlan === "function" ? boxHistPlan(job, task) : null;
  hcSent(job, plan ? plan.pages : [page], task);
  const moved = view.steps.map((x) => (x === s ? { ...x, undone: dir === "undo" } : x));
  const steps = [...moved.filter((x) => !x.undone), ...moved.filter((x) => x.undone)];
  return { page, cursor: view.cursor + (dir === "undo" ? -1 : 1), steps, can_undo: false, can_redo: false, locked: "running", queued: 1 };
}

const historyCloudSource = {
  online: true,
  /** o.fresh: the project read now (the agent tools), else as the page knows it */
  get: async (cid, page, o = {}) => (await hcView(cid, page, { fresh: !!o.fresh })).view,
  undo: (cid, page, o) => hcStep(cid, page, "undo", o),
  redo: (cid, page, o) => hcStep(cid, page, "redo", o),
};
window.historyCloudSource = historyCloudSource;
/** For web/draw_cloud.js: the stamp of a new drawing step (the service's clock; the text steps undone now, which it drops
 * from the redo side; the text steps there are; the newest one's number). Refused (code "draw_wait") while the project is
 * being worked on or a history task of the page is on its way: the text steps are about to change, so the drawing step's
 * place and what it drops cannot be known yet. */
window.histCloudStamp = async (cid, page) => {
  // (the project read now: the newest text step decides where this step goes)
  const job = await hcJob(cid, true), p = (job.pages || []).find((x) => x.name === page) || null, all = hcTextSteps(p);
  hcSettle(job, page);
  if (mgActive(job.state) || HC.sent.has(cid + "|" + page)) throw Object.assign(new Error(t("hist.drawWait")), { code: "draw_wait" });
  return { t: Date.now() / 1000 + await hcOffset(), tvoid: (all || []).filter((s) => s.undone).map((s) => s.id),
    tids: all ? all.map((s) => s.id) : null, tseq: (all || []).reduce((m, s) => Math.max(m, hcSeq(s.id)), 0) };
};
/** The account left the page (cloud.js cloudWipe): nothing of it stays here. */
window.histCloudWipe = () => { HC.sent.clear(); HC.off = null; HC.offAt = 0; };
;
// /static/frames_i18n.js
// SPDX-License-Identifier: AGPL-3.0-only
// The words of the ▭ frame editor (web/frames.js) in English, Japanese and Korean: the same keys in all three
// (tests/ui_frames.js checks it). The page's language comes from web/i18n.js (uiLang), else <html lang>, else English
// (as web/agent_i18n.js does). Wording rule: Willtoon translates comics; nothing here says it makes pictures.
"use strict";
const FRAMES_I18N = {
  en: {
    "move.btn": "Move the text",
    "move.btnTitle": "Show this line on the page and drag its text to a better place",
    "move.btnLine": "Move the text of line {n}",
    "move.box": "Line {n}: drag to move, click to edit",
    "move.sent": "Line {n}: being lettered",
    "move.wait": "Not on the page yet. Press {apply} to letter it here.",
    "size.full": "The text already fills its place. Make the box larger or the text shorter.",
    "nudge.left": "Move left",
    "nudge.up": "Move up",
    "nudge.down": "Move down",
    "nudge.right": "Move right",
    "line.auto": "Text box: automatic",
    "line.autoTitle": "Give this line's text box back to the automatic lettering (with Apply)",
    "box.autoTitle": "Text box of line {n}: automatic",
  },
  ja: {
    "move.btn": "文字を動かす",
    "move.btnTitle": "このセリフをページの上に表示します。文字を見やすい場所へドラッグできます",
    "move.btnLine": "セリフ {n} の文字を動かす",
    "move.box": "セリフ {n}: ドラッグで移動、クリックで編集",
    "move.sent": "セリフ {n}: 写植中",
    "move.wait": "まだページに反映されていません。ここに文字入れするには{apply}を押してください。",
    "size.full": "文字はすでにスペースいっぱいです。テキスト枠を広げるか、セリフを短くしてください。",
    "nudge.left": "左へ動かす",
    "nudge.up": "上へ動かす",
    "nudge.down": "下へ動かす",
    "nudge.right": "右へ動かす",
    "line.auto": "テキスト枠を自動に",
    "line.autoTitle": "「反映」で、このセリフのテキスト枠を自動の写植に戻します",
    "box.autoTitle": "セリフ {n} のテキスト枠を自動に",
  },
  ko: {
    "move.btn": "글자 옮기기",
    "move.btnTitle": "이 대사를 페이지에서 보여 줘요. 글자를 더 알맞은 자리로 끌어 옮길 수 있어요.",
    "move.btnLine": "{n}번 대사 글자 옮기기",
    "move.box": "{n}번 대사: 끌면 이동, 누르면 편집",
    "move.sent": "{n}번 대사: 식자 중",
    "move.wait": "아직 페이지에 반영되지 않았어요. 여기에 식자하려면 {apply}을 누르세요.",
    "size.full": "글자가 이미 칸을 꽉 채웠어요. 텍스트 상자를 키우거나 대사를 줄여 보세요.",
    "nudge.left": "왼쪽으로 옮기기",
    "nudge.up": "위로 옮기기",
    "nudge.down": "아래로 옮기기",
    "nudge.right": "오른쪽으로 옮기기",
    "line.auto": "텍스트 상자 자동으로",
    "line.autoTitle": "이 대사의 텍스트 상자를 자동 식자로 되돌려요 (적용 시)",
    "box.autoTitle": "{n}번 대사의 텍스트 상자를 자동으로",
  },
};
const FRAMES_LANGS = ["en", "ja", "ko"];
/** The language now: the page's (web/i18n.js uiLang), else <html lang>, else English. */
function frLang() {
  if (typeof i18nTableLang === "function") return i18nTableLang("FRAMES_I18N", FRAMES_I18N);   // web/i18n.js: uiLang, <html lang>
  const h = String(document.documentElement.lang || "");
  return FRAMES_I18N[h] ? h : "en";
}
/** ft("box.line", {n}) in the language now; English, then the key itself, when a word is missing. */
function ft(key, vars) {
  let s = (typeof i18nTableWord === "function" ? i18nTableWord("FRAMES_I18N", FRAMES_I18N, frLang(), key) : undefined) ?? FRAMES_I18N.en[key] ?? key;
  if (vars) s = s.replace(/\{(\w+)\}/g, (m, k) => (k in vars ? String(vars[k]) : m));
  return s;
}
;
// /static/frames.js
// SPDX-License-Identifier: AGPL-3.0-only
// ▭ The text boxes in a page's line editor (docs/CONTRACT.md §2, §5): the rectangle a line is lettered in, moved and
// resized by hand over the page picture. Hooked into projects.js by three calls: mgRender -> frRender(), mgApply ->
// frApplyFields(), mgWipe -> frWipe(). Without this file the page works as before.
// Coordinates are page pixels (the picture's own pixels, as the server stores them: docs/CONTRACT.md §5 edit `box`):
// a pointer move of d screen pixels is d × page width / the drawn picture's width, measured on the picture at
// the moment the drag starts, so the zoom, the view (side by side / one page), a strip's tall pieces and the reading
// direction change nothing. Frames are placed with percentages through the CSSOM (el.style, which the site's
// Content-Security-Policy allows; never style="…" in HTML). Words: web/frames_i18n.js (ft).
// Unsaved frames are unsaved edits of the page (MG.dirty): they ride on 💾 Apply in the one `edit` call, locally and in
// the cloud (cloud.js cloudTask seals the same body).
// Moving a text in ✎ Edit mode (web/reader.js edOpen -> frEdit): the boxes of the translated page are then the lines'
// text boxes themselves (frAdopt): the same element stays the line's button (a click chooses its line), a press that
// moves 6 screen px or more drags it. The unsaved moves count on 💾 Apply's badge (web/reader.js edCount). Outside Edit
// mode no text box shows (the project screen only reads). A moved or resized text takes its letters along at once and
// leaves the erased page behind (frShow), so the page never shows a box in one place and its letters in another.
"use strict";
const FR_MIN = 12;   // spec §2: each side at least 12 px
const FR_DRAG = 6;   // a press that moves this many screen px is a drag; less is a click
// on: the text boxes (on while ✎ Edit mode is open); ed: this page's unsaved frame edits {key "job|page", units Map
// id -> box | null (= automatic), at Map id -> the letter size it was moved at (a box that was only moved: it grows and
// shrinks with its letters; none = its sides were set by hand)}; sel: the chosen box "u:<id>"; drag: the pointer at work; undo: what Esc puts back;
// noClick / noAt: when and where a drag ended (the click the browser sends after it is not a choice)
const FR = { on: false, ed: null, sel: null, drag: null, undo: null, wired: false, noClick: 0, noAt: null };
const FR_HANDLES = ["nw", "n", "ne", "e", "se", "s", "sw", "w"];
// ✎ Edit mode open: the translated page's own boxes are the text boxes
const frLive = () => !!(MG.boxes && FR.on);

const frKey = () => (MG.job && mgCur() ? MG.job.id + "|" + mgCur().name : "");
function frEd(create) {
  const k = frKey();
  if (FR.ed && FR.ed.key !== k) FR.ed = null;
  if (!FR.ed && create && k) FR.ed = { key: k, units: new Map(), at: new Map() };
  return FR.ed;
}
/** A box as spec §2 wants it: integers, x0 < x1, y0 < y1, inside the page, each side at least 12 px. */
function frClamp(b, w, h) {
  let [x0, y0, x1, y1] = (b || []).map(Number);
  if (![x0, y0, x1, y1].every(Number.isFinite)) return null;
  if (x0 > x1) [x0, x1] = [x1, x0];
  if (y0 > y1) [y0, y1] = [y1, y0];
  x0 = Math.max(0, Math.min(w - FR_MIN, Math.round(x0))); y0 = Math.max(0, Math.min(h - FR_MIN, Math.round(y0)));
  x1 = Math.min(w, Math.max(x0 + FR_MIN, Math.round(x1))); y1 = Math.min(h, Math.max(y0 + FR_MIN, Math.round(y1)));
  return [x0, y0, x1, y1];
}
/** b moved (handle "move") or resized by one of the eight handles by (dx, dy) page pixels, kept inside the page. */
function frShift(b, hd, dx, dy, w, h) {
  let [x0, y0, x1, y1] = b;
  if (hd === "move") {
    dx = Math.max(-x0, Math.min(w - x1, dx)); dy = Math.max(-y0, Math.min(h - y1, dy));
    return [x0 + dx, y0 + dy, x1 + dx, y1 + dy].map(Math.round);
  }
  if (hd.includes("w")) x0 = Math.max(0, Math.min(x1 - FR_MIN, x0 + dx));
  if (hd.includes("e")) x1 = Math.min(w, Math.max(x0 + FR_MIN, x1 + dx));
  if (hd.includes("n")) y0 = Math.max(0, Math.min(y1 - FR_MIN, y0 + dy));
  if (hd.includes("s")) y1 = Math.min(h, Math.max(y0 + FR_MIN, y1 + dy));
  return [x0, y0, x1, y1].map(Math.round);
}
const frSame = (a, b) => !!a && !!b && a.length === 4 && b.length === 4 && a.every((v, i) => v === b[i]);

// ---------------------------------------------------------------- what is drawn
function frKept(u) {   // the line list's tick (unsaved too), else the line's state
  const kp = document.querySelector(`#mg-units input[data-keep="${u.id}"]`);
  return kp ? kp.checked : !!u.keep;
}
/** A line's frame now: {b, hand}. A hand frame (unsaved or stored), else `area` (where the letters were set at the last
 * lettering), else the old letters' place (`bbox`: a server without `area` yet); with a letter size changed and not applied
 * a frame goes along with its letters (frGrows). */
function frUnitBox(u, p) {
  const e = FR.ed?.units, mine = !!e && e.has(u.id);
  const hand = mine ? e.get(u.id) : u.box || null, set = mine ? hand : frOwn(u) || frRides(u) ? null : hand;
  return { b: frGrown(frClamp(set || u.area || hand || u.bbox, p.w, p.h), frGrows(u, p, !!set, mine), p), hand: !!hand };
}
/** A stored frame that was only moved (`px`: the letter size it keeps, transapp/jobs.py): it stands close round its letters,
 * so it goes along with their size, like one that is moved here and not applied yet. */
const frRides = (u) => !!u.box && Number(u.px) > 0 && !u.sent && !frOwn(u);
/** Is the line's frame changed here? */
const frTouched = (id) => !!frEd(false)?.units.has(id);
/** Is any frame of the open page changed here? */
const frAny = () => !!frEd(false)?.units.size;
/** A box made larger or smaller about its middle, on the page. */
function frGrown(b, k, p) {
  if (!b || Math.abs(k - 1) < .001) return b;
  const w = Math.min(p.w, (b[2] - b[0]) * k), h = Math.min(p.h, (b[3] - b[1]) * k);
  const x = Math.max(0, Math.min(p.w - w, (b[0] + b[2] - w) / 2)), y = Math.max(0, Math.min(p.h - h, (b[1] + b[3] - h) / 2));
  return frClamp([x, y, x + w, y + h], p.w, p.h);
}
/** A line's letter size, × the automatic one: [the one its letters on the page have, the one asked for now]. (`lit`: the
 * size before an edit that is being lettered, web/lines.js.) A number still being typed (the 1 of 120) is no size yet: the
 * one before it stays; `sent`: as 💾 Apply takes it. */
function frAsk(u, p, sent = false) {
  const one = (s) => Number(s) || 1, was = one("lit" in u ? u.lit : u.scale), f = document.querySelector(`#mg-units input[data-scale="${u.id}"]`);
  if (!f || f.value === f.defaultValue || typeof lnOf !== "function" || !lnOf(p)) return [was, one(u.scale)];
  const at = document.activeElement;   // (the row's field, or the one of a phone's line card)
  if (!sent && at?.matches?.(`input[data-scale="${u.id}"]`) && String(lnPct(at.value)) !== at.value.trim()) return [was, FR_SHOW.key === frKey() ? FR_SHOW.ask.get(u.id) ?? was : was];
  if (!lnOwnFont(u) && lnSizeSame(lnDrawn(p)(u), lnScaleOf(f))) return [was, was];
  return [was, frOwnStays(u, p) ? lnSizeFit(u, lnScaleOf(f), p) : lnScaleOf(f)];
}
/** Does the line keep a lettering of its own by numbers (the agent's) with what is changed here? Its letters take any size
 * asked for (lines.js lnSizeFit); this app's stop where their room ends. */
const frOwnStays = (u, p) => !!lnOwnFont(u) && u.fit?.mode === "agent" && !!u.area && (!!u.sent || lnOwnStays(u, lnEditUnits(p, null).find((c) => c.id === u.id) || {}));
/** How much larger a line's frame is shown than it is kept: one that this app or the agent set, and one that was only moved,
 * go along with their letters; a frame whose sides were set by hand stays as it is, its letters change in it. */
function frGrows(u, p, set, mine) {
  const [was, now] = frAsk(u, p);
  if (mine && set) return FR.ed.at.has(u.id) ? now / FR.ed.at.get(u.id) : 1;
  if (set || now === was) return 1;
  return frRides(u) || frOwnStays(u, p) ? now / was : (FR_SHOW.key === frKey() && FR_SHOW.by.get(u.id)) || 1;
}
/** A line with a lettering of its own (the agent's) stands where that put it (`area`): the box the line may keep beside it
 * is this app's letterer's, so it is no move. */
const frOwn = (u) => !u.sent && u.lettering === "agent" && u.fit?.mode === "agent" && !!u.area;
function frBoxOf(k, p) { const u = p.units.find((x) => String(x.id) === k.slice(2)); return u ? frUnitBox(u, p).b : null; }
function frPlace(el, b, p) {
  el.style.left = (b[0] / p.w) * 100 + "%"; el.style.top = (b[1] / p.h) * 100 + "%";
  el.style.width = ((b[2] - b[0]) / p.w) * 100 + "%"; el.style.height = ((b[3] - b[1]) / p.h) * 100 + "%";
  el.classList.toggle("at-top", b[1] / p.h < 0.06);   // (no room above it for its ↺: frames.css)
}
/** Where the line numbers stand in ✎ Edit mode: outside their boxes, which fit the letters closely. Of the places round a
 * box (its top left corner, its left, above, its right, below; the chosen one's left first: its bar floats above it) each
 * number takes the first that stays on the page and covers no other line's box and no number placed before it, else the
 * one that covers least. Measured on the page as it is shown, for the original and the translation alike. */
function frNums() {
  if (!FR.on) return;
  // (a side needs twice its bar's length for the bar: shorter, it has its corners only, so that the handles of a small box
  // neither touch each other nor hide its letters: frames.css thin-w, thin-h)
  const hd = matchMedia("(pointer: coarse)").matches ? 18 : 10, bar = hd === 18 ? 64 : 48;
  document.querySelectorAll("#mg-stage .mg-imgwrap").forEach((wrap) => {
    const W = wrap.clientWidth, H = wrap.clientHeight, L = [...wrap.querySelectorAll(":scope > .mg-box")]; if (!W || !H || !L.length) return;
    const R = L.map((el) => [el.offsetLeft, el.offsetTop, el.offsetWidth, el.offsetHeight]), put = [], at = [];
    const over = (a, b) => Math.max(0, Math.min(a[0] + a[2], b[0] + b[2]) - Math.max(a[0], b[0])) * Math.max(0, Math.min(a[1] + a[3], b[1] + b[3]) - Math.max(a[1], b[1]));
    L.forEach((el, i) => {
      const s = el.querySelector(":scope > span"); if (!s) return;
      const [x, y, w, h] = R[i], n = s.offsetWidth, m = s.offsetHeight, sel = el.classList.contains("mv") && el.classList.contains("sel"), g = sel ? hd + 3 : 3;
      const corner = [x - n + (sel ? 2 - hd : 2), y - m + (sel ? 2 - hd : 2)], left = [x - n - g, y], above = [x, y - m - g], right = [x + w + g, y], below = [x, y + h + g];
      let best = null, low = Infinity;
      for (const c of sel ? [left, right, below, corner, above] : [corner, left, above, right, below]) {
        const r = [c[0], c[1], n, m], out = n * m - over(r, [0, 0, W, H]);
        const cost = out * 4 + put.reduce((a, q) => a + over(r, q) * 2, 0) + R.reduce((a, q, j) => a + (j === i ? 0 : over(r, q)), 0);
        if (cost < low - 0.5) { low = cost; best = r; }
      }
      put.push(best); at.push([s, best[0] - x - el.clientLeft, best[1] - y - el.clientTop]);
      if (el.classList.contains("mv")) { el.classList.toggle("thin-w", w < bar); el.classList.toggle("thin-h", h < bar); }
    });
    at.forEach(([s, l, t]) => { s.style.left = Math.round(l) + "px"; s.style.top = Math.round(t) + "px"; });
  });
}
// (before the next paint: every class and size of this change is in place by then)
let frNumsRaf = 0;
const frNumsSoon = () => { if (!frNumsRaf) frNumsRaf = requestAnimationFrame(() => { frNumsRaf = 0; frNums(); }); };
function frPlaceAll(k, b) {
  const p = mgCur();
  document.querySelectorAll(`#mg-stage .fr-box[data-k="${k}"]`).forEach((el) => frPlace(el, b, p));
  const m = FR_SHOW.now.get(k); if (!m) return;
  frLay({ ...m, to: b, held: FR.drag?.k === k ? FR.drag.hd : m.held }, p);
}
const frHandlesHtml = () => FR_HANDLES.map((h) => `<i class="fr-h" data-h="${h}"></i>`).join("");
function frWire(el) {
  el.addEventListener("pointerdown", frDown);
  el.addEventListener("pointermove", frMove);
  el.addEventListener("pointerup", frUp);
  el.addEventListener("pointercancel", frUp);
  el.addEventListener("keydown", frKeydown);
  el.addEventListener("click", (e) => {
    const a = e.target.closest("[data-fr-auto]"); if (a) { e.stopPropagation(); frAuto(+a.dataset.frAuto); }
  });
}
/** ✎ Edit mode: the boxes of the translated page become the lines' text boxes (the hand box, else where the letters were
 * set). The element stays the line's button (web/reader.js: its name, a click or Enter opens the line); it gets the
 * frame's look, handles and drag. A kept line, a page without a size, or Edit mode closed: the box as web/lines.js drew it. */
function frAdopt(p) {
  document.querySelectorAll("#mg-stage .mg-tr .mg-box[data-u]").forEach((el) => {
    const u = p?.units?.find((x) => String(x.id) === el.dataset.u);
    const fb = u && frLive() && p.w && p.h && !frKept(u) ? frUnitBox(u, p) : null;
    if (!fb?.b) {
      if (!el.classList.contains("mv")) return;
      el.classList.remove("fr-box", "fr-u", "mv", "hand", "sel", "sent", "wait");
      delete el.dataset.k; el.removeAttribute("title");
      el.querySelectorAll(".fr-h, .fr-auto").forEach((x) => x.remove());
      if (u && p.w && p.h && Array.isArray(u.bbox)) frPlace(el, u.bbox.map(Number), p);
      return;
    }
    const k = `u:${u.id}`;
    el.removeAttribute("data-css");   // (the page's data-css pass would put the box back at the old letters' place)
    el.classList.add("fr-box", "fr-u", "mv");
    el.classList.toggle("hand", fb.hand); el.classList.toggle("sel", FR.sel === k); el.classList.toggle("sent", !!u.sent);
    el.dataset.k = k;
    el.title = ft(u.sent ? "move.sent" : "move.box", { n: u.id });
    el.classList.toggle("wait", !u.sent && (!!FR.ed?.units.has(u.id) || FR_SHOW.ask.has(u.id)));   // (not on the page yet: 💾 Apply letters it here)
    frPlace(el, fb.b, p);
    if (!el.querySelector(".fr-h")) el.insertAdjacentHTML("beforeend", frHandlesHtml());
    const auto = el.querySelector(".fr-auto");
    if (fb.hand && !auto) el.insertAdjacentHTML("beforeend", `<button type="button" class="fr-auto" data-fr-auto="${Number(u.id)}" title="${esc(ft("box.autoTitle", { n: u.id }))}" aria-label="${esc(ft("box.autoTitle", { n: u.id }))}">↺</button>`);
    else if (!fb.hand && auto) auto.remove();
    if (!el._fr) { el._fr = true; frWire(el); }
  });
}
/** A picture in ✎ Edit mode: a click beside its boxes chooses none; the picture is not dragged away by the mouse. */
function frWrapWire(wrap) {
  if (wrap._fr) return;
  wrap._fr = true;
  wrap.addEventListener("click", (e) => {
    if (!FR.on || e.target.tagName !== "IMG") return;
    if (FR.sel) frSelect(null);
  }, true);
  wrap.addEventListener("dragstart", (e) => { if (FR.on) e.preventDefault(); });
}
/** ✎ Edit mode: the text boxes are the translated page's own boxes (frAdopt), with what was moved shown at once (frShow). */
function frDraw() {
  const p = mgCur();
  frShow();   // (first: a frame goes along with its letters)
  frAdopt(p);
  frNumsSoon();
  if (FR.on && p?.w && p.h) document.querySelectorAll("#mg-stage .mg-imgwrap").forEach(frWrapWire);
  frDecor();
}

// ---------------------------------------------------------------- the line list
/** The line list follows: the chosen frame's line is marked; a line with a hand frame gets "↺ automatic frame". */
function frDecor() {
  const p = mgCur(); if (!p) return;
  document.querySelectorAll("#mg-units .mg-unit").forEach((el) => {
    const u = p.units.find((x) => String(x.id) === el.dataset.u); if (!u) return;
    el.classList.toggle("fr-sel", FR.sel === `u:${u.id}` && FR.on);
    const tools = el.querySelector(".mg-u-tools"); if (!tools) return;
    let b = tools.querySelector("[data-fr-line-auto]");
    const hand = frUnitBox(u, p).hand && !frKept(u);
    if (hand && !b) {
      b = document.createElement("button"); b.type = "button"; b.className = "ghost sm"; b.dataset.frLineAuto = String(u.id);
      b.onclick = () => frAuto(u.id);
      tools.appendChild(b);
    } else if (!hand && b) { b.remove(); b = null; }
    if (b) { b.textContent = ft("line.auto"); b.title = ft("line.autoTitle"); }
  });
}
function frSelect(k) {
  if (k !== FR.sel) FR.full = "";
  FR.sel = k; FR.selAt = k ? frKey() : "";   // (its page: the next page's box of the same number is another line)
  document.querySelectorAll("#mg-stage .fr-box").forEach((el) => el.classList.toggle("sel", el.dataset.k === k));
  frNumsSoon();
  frDecor();
}

// ---------------------------------------------------------------- changes (all unsaved until 💾 Apply)
// (a box put back where it stood, by Esc or by hand, is no change: nothing to apply then, as for a line typed back, lines.js)
function frDirty() {
  if (typeof lnDirtySet === "function") { lnSizeHold(); lnDirtySet(MG.applyRun); return; }
  MG.dirty.add(MG.page);
  const a = $("#mg-apply"); if (a && !MG.applyRun) a.disabled = false;
}
// the state of one frame's edit, for Esc
function frSnap(k) {
  const e = frEd(true), id = +k.slice(2);
  return { k, has: e.units.has(id), v: e.units.get(id), at: e.at.get(id) };
}
function frRestore(s) {
  const e = frEd(true), id = +s.k.slice(2);
  if (s.has) e.units.set(id, s.v); else e.units.delete(id);
  if (s.has && s.at) e.at.set(id, s.at); else e.at.delete(id);
}
/** Frame k gets box b (page pixels); `before` = the edit state Esc puts back. */
function frSet(k, b, before) {
  const p = mgCur(), e = frEd(true), id = +k.slice(2), u = p.units.find((x) => x.id === id);
  b = frClamp(b, p.w, p.h); if (!b) return;
  // only moved: its sides are still the letters' own (or were set by hand before, and stay so); else they are set by hand now
  const was = u && frUnitBox(u, p).b, moved = !!was && b[2] - b[0] === was[2] - was[0] && b[3] - b[1] === was[3] - was[1];
  const free = moved && (e.units.get(id) ? e.at.has(id) : e.units.has(id) || !u.box || frOwn(u) || frRides(u));
  e.units.delete(id); e.at.delete(id);
  if (!u || !(frSame(b, frUnitBox(u, p).b) || frSame(b, frClamp(u.box || u.area || u.bbox, p.w, p.h)))) { e.units.set(id, b); if (free) e.at.set(id, frAsk(u, p)[1]); }
  FR.undo = before;
  frDirty(); frDraw();
}
function frAuto(id) {   // ↺ a line's frame: back to automatic
  const p = mgCur(), u = p?.units.find((x) => x.id === id); if (!u) return;
  const e = frEd(true), before = frSnap(`u:${id}`);
  if (u.box) e.units.set(id, null); else e.units.delete(id);
  e.at.delete(id);
  FR.undo = before; frDirty(); frDraw();
}

// ---------------------------------------------------------------- pointer (mouse, touch, pen) and keys
function frDown(e) {
  if (e.pointerType === "mouse" && e.button !== 0) return;
  if (e.target.closest("button")) return;   // ↺ on a frame: its click
  const fb = e.target.closest(".fr-box"); if (!fb) return;
  // a finger moves only the text that is chosen already (a tap chooses it): on any other one it scrolls the page, which
  // the boxes cover for a good part, and no text moves without being meant (frames.css: the same rule for the browser)
  if ((e.pointerType === "touch" || e.pointerType === "pen") && FR.sel !== fb.dataset.k) return;
  const ref = fb.parentElement;   // the picture's own wrap: 0 … 100 % of it = the page
  e.preventDefault();   // (no text selection, no picture drag)
  const k = fb.dataset.k, p = mgCur(), r = ref.getBoundingClientRect(), b0 = frBoxOf(k, p);
  if (!b0 || !r.width || !r.height) return;
  if (FR.sel !== k) frSelect(k);
  fb.focus({ preventScroll: true });
  if (fb.classList.contains("sent")) return;   // being lettered: chosen, not moved
  const hd = e.target.closest(".fr-h")?.dataset.h || "move";
  // a move starts once the pointer went FR_DRAG screen px (a press without that is a click); a handle resizes at once
  FR.drag = { k, hd, x: e.clientX, y: e.clientY, sx: p.w / r.width, sy: p.h / r.height, b0, cur: b0, before: frSnap(k), id: e.pointerId, el: fb, live: hd !== "move" };
  try { fb.setPointerCapture(e.pointerId); } catch (err) { /* a pointer the browser already let go */ }
}
// ---- what 💾 Apply will show, at once: the letters ride along with their box, from the drag on until the page comes back
// lettered. at: the address of the page's erased picture (its version too); pic: that picture, state "" | wait | here |
// none; cut: a line's cut-out letters and what lies under them, "id|place" -> {old, now, ink}. key: the page these are of:
// ask: the lines whose letter size on the page is another one than asked for -> that one; by: how much larger this app would
// letter them where it places them itself; now: the lines shown (frLay)
const FR_SHOW = { at: "", pic: null, state: "", cut: new Map(), key: "", ask: new Map(), by: new Map(), now: new Map() };
/** The page's erased picture (the letters gone, the drawing there), asked for with the first text that moves. */
function frErased(p) {
  const at = mgPath("clean", p);
  if (FR_SHOW.at !== at) Object.assign(FR_SHOW, { at, pic: null, state: "", cut: new Map() });
  if (FR_SHOW.state) return FR_SHOW.pic;
  FR_SHOW.state = "wait";
  const none = () => { if (FR_SHOW.at === at) { FR_SHOW.state = "none"; frDraw(); } };
  const got = (url, own = false) => {
    const im = new Image(), over = () => { if (own) URL.revokeObjectURL(url); };
    im.onload = () => { over(); if (FR_SHOW.at === at) { FR_SHOW.pic = im; FR_SHOW.state = "here"; FR_SHOW.cut.clear(); frDraw(); } };
    im.onerror = () => { over(); none(); }; im.src = url;
  };
  // (hosted: opened here and not through cloudPicLoad, which says so when a picture cannot be had; without this one the
  // letters still ride along, on a veil)
  if (inCloud()) cloudOpenFile(at).then((bytes) => got(URL.createObjectURL(new Blob([bytes], { type: cloudObjOf(at).type })), true)).catch(none);
  else if (accessOn()) accessPicLoad(at).then(got, none);
  else got(apiUrl(at));
  return null;
}
/** The texts whose letters stand elsewhere than their box, or have another size than asked for: [{u, from, was, now, held}]
 * (page pixels). from = where the last lettering set them (`area`); a server without `area`: the old letters' place, for a
 * box that was moved just now or is being lettered. held: the handle of the one being dragged (always among them). */
function frMoved(p) {
  const e = FR.ed && FR.ed.key === frKey() ? FR.ed.units : null, d = FR.drag, out = [];
  for (const u of p.units || []) {
    if (frKept(u)) continue;
    const held = d?.live && d.k === `u:${u.id}` ? d.hd : "", [was, now] = frAsk(u, p), sized = now !== was;
    const from = frClamp(u.area || (held || e?.has(u.id) || u.sent || sized ? u.bbox : null), p.w, p.h);
    if (from && (held || sized || !frSame(from, frUnitBox(u, p).b))) out.push({ u, from, was, now, held });
  }
  return out;
}
/** A line's letters cut out of the lettered picture (the pixels in which it differs from the erased one, their edge soft)
 * and, for their old place, the erased picture. A place other lines' letters share stays theirs. Without the erased
 * picture: the whole piece, and a veil over the old place (never the same letters twice). */
function frCut(p, m, img, pic) {
  const key = m.u.id + "|" + m.from.join(), have = FR_SHOW.cut.get(key);
  if (have) return have;
  const sx = img.naturalWidth / p.w, sy = img.naturalHeight / p.h, [x0, y0, x1, y1] = m.from;
  const w = Math.max(1, Math.round((x1 - x0) * sx)), h = Math.max(1, Math.round((y1 - y0) * sy)), f = Math.min(1, Math.sqrt(4e6 / (w * h)));
  const W = Math.max(1, Math.round(w * f)), H = Math.max(1, Math.round(h * f));
  const piece = (im, kx = 1, ky = 1) => {
    const c = document.createElement("canvas"); c.width = W; c.height = H;
    const g = c.getContext("2d", { willReadFrequently: true });
    g.drawImage(im, x0 * sx * kx, y0 * sy * ky, w * kx, h * ky, 0, 0, W, H);
    return [c, g];
  };
  let cut = null;
  try {
    const [now, gn] = piece(img);
    if (!pic) cut = { now, old: null };
    else {
      const [old, go] = piece(pic, pic.naturalWidth / img.naturalWidth, pic.naturalHeight / img.naturalHeight);
      const a = gn.getImageData(0, 0, W, H), b = go.getImageData(0, 0, W, H), A = a.data, B = b.data, mine = (x1 - x0) * (y1 - y0);
      const theirs = (p.units || []).filter((v) => v.id !== m.u.id && !frKept(v)).map((v) => frClamp(v.area, p.w, p.h)).filter(Boolean)
        .map((r) => [Math.max(r[0], x0), Math.max(r[1], y0), Math.min(r[2], x1), Math.min(r[3], y1)])
        .filter((r) => r[2] > r[0] && r[3] > r[1] && (r[2] - r[0]) * (r[3] - r[1]) < mine / 2)
        .map((r) => [((r[0] - x0) / (x1 - x0)) * W, ((r[1] - y0) / (y1 - y0)) * H, ((r[2] - x0) / (x1 - x0)) * W, ((r[3] - y0) / (y1 - y0)) * H]);
      const far = new Uint16Array(W * H);   // how far a pixel is from the erased page (0: not of these letters)
      for (let y = 0, j = 0; y < H; y++) for (let x = 0; x < W; x++, j++) {
        const i = j * 4;
        if (theirs.some((r) => x >= r[0] && x < r[2] && y >= r[1] && y < r[3])) { B[i + 3] = 0; continue; }
        const d = Math.abs(A[i] - B[i]) + Math.abs(A[i + 1] - B[i + 1]) + Math.abs(A[i + 2] - B[i + 2]);
        if (d >= 12) far[j] = d;
      }
      // a letter's edge is half letter, half the ground it stood on: it takes the colour of the strongest pixel beside it
      // and only its share of it, so no rim of the old ground comes along
      const src = A.slice();
      for (let y = 0, j = 0; y < H; y++) for (let x = 0; x < W; x++, j++) {
        const i = j * 4;
        if (!far[j]) { A[i + 3] = 0; continue; }
        if (x && y && x < W - 1 && y < H - 1 && far[j - 1] && far[j + 1] && far[j - W] && far[j + W]) continue;
        let top = j;
        for (let v = Math.max(0, y - 1); v <= Math.min(H - 1, y + 1); v++) for (let h = Math.max(0, x - 1); h <= Math.min(W - 1, x + 1); h++) {
          if (far[v * W + h] > far[top]) top = v * W + h;
        }
        A[i] = src[top * 4]; A[i + 1] = src[top * 4 + 1]; A[i + 2] = src[top * 4 + 2]; A[i + 3] = Math.round((255 * far[j]) / far[top]);
      }
      gn.putImageData(a, 0, 0); go.putImageData(b, 0, 0);
      cut = { now, old, ink: frRows(A, W, H, m.from) };
      now._ink = frInk(A);
    }
  } catch (err) { return null; }   // (a picture whose pixels cannot be read: nothing is shown moved)
  if (pic) FR_SHOW.cut.set(key, cut);
  return cut;
}
/** How light the cut-out letters are (0 … 255); null: they have both, dark and light (an outline of their own), or none. */
function frInk(A) {
  let n = 0, sum = 0, dark = 0, light = 0;
  for (let i = 0; i < A.length; i += 4) {
    if (A[i + 3] < 200) continue;
    const v = frLight(A, i); n++; sum += v; if (v < 100) dark++; else if (v > 155) light++;
  }
  return !n || (dark > n * .15 && light > n * .15) ? null : sum / n;
}
const frLight = (A, i) => A[i] * .299 + A[i + 1] * .587 + A[i + 2] * .114;
/** The cut-out letters' own place in page pixels: {b: their box, rows: [[y, from x, to x]]}; null: there are none. */
function frRows(A, W, H, at) {
  const kx = (at[2] - at[0]) / W, ky = (at[3] - at[1]) / H, rows = [], b = [Infinity, Infinity, -Infinity, -Infinity];
  for (let y = 0; y < H; y += Math.max(1, Math.floor(H / 120))) {
    let l = 0, r = W - 1;
    while (l < W && A[(y * W + l) * 4 + 3] < 100) l++;
    if (l === W) continue;
    while (A[(y * W + r) * 4 + 3] < 100) r--;
    const q = [at[1] + (y + .5) * ky, at[0] + l * kx, at[0] + (r + 1) * kx]; rows.push(q);
    b[0] = Math.min(b[0], q[1]); b[1] = Math.min(b[1], q[0]); b[2] = Math.max(b[2], q[2]); b[3] = Math.max(b[3], q[0]);
  }
  return rows.length ? { b, rows } : null;
}
// ---- another letter size (A− / A+, the row's − / + / ↺, a typed number): what 💾 Apply would make of it, at most
/** The size aimed at for the line at 100 % (0: not known). */
const frAim = (u) => lnFit(u)?.aim || 0;
/** How much larger the letters come out where this app places them itself: as the letterer's own numbers tell it (lines.js
 * lnSizeAt); larger letters that still have room: up to the size asked for, as far as the place takes them as they stand. */
function frAuto1(p, m, cut) {
  const s = lnPx(m.u.fit?.size), n = s && lnSizeAt(m.u, m.now), aim = frAim(m.u); if (n) return n / s;
  if (m.now < m.was) return m.now / m.was;
  return Math.max(1, frRoom(p, m, cut, Math.max(1, s && aim ? Math.round(aim * m.now) / s : m.now / m.was)));
}
const FR_MOST = 40;   // (no letters grow to more times their size than that; it bounds frRoom's steps, whatever a report says)
/** How far (1 … most) a line's letters can grow about their middle where they stand, for a line whose report does not tell it:
 * in a balloon as far as its paper goes (looked at on the erased page), less a margin; elsewhere the old letters' place and a
 * little round it, on its own ground. The letterer sets the words anew and keeps more room than the eye would: the margins
 * are wide, so that no larger letters are shown than 💾 Apply brings (it may bring larger ones). */
function frRoom(p, m, cut, most) {
  const u = m.u, s = lnPx(u.fit?.size) || 12, ink = cut?.ink || { b: m.from.map((v, i) => v + (i < 2 ? s / 4 : -s / 4)), rows: null };
  const bb = u.bbox.map(Number), bub = !!u.bubble, gw = (bb[2] - bb[0]) * .12 + 4, gh = (bb[3] - bb[1]) * .08 + 4;
  const wide = u.fit?.wide ? Math.max(gw, (Math.min((bb[3] - bb[1]) * .9, .45 * p.w) - (bb[2] - bb[0])) / 2) : gw;
  const R = frClamp(bub ? u.balloon || frGrown(m.from, 2, p) : [bb[0] - wide, bb[1] - gh, bb[2] + wide, bb[3] + gh], p.w, p.h);
  const cx = (ink.b[0] + ink.b[2]) / 2, cy = (ink.b[1] + ink.b[3]) / 2, rows = ink.rows || [[ink.b[1], ink.b[0], ink.b[2]], [ink.b[3], ink.b[0], ink.b[2]]];
  const free = frFree(p, u, R, bub, ink.b, bub ? Math.max(.08 * Math.min(R[2] - R[0], R[3] - R[1]), .35 * s) : 0);
  const fits = (k) => rows.every(([y, a, b]) => { const yy = cy + (y - cy) * k, d = .35 * s * k;
    return [yy - d, yy + d].every((v) => free(cx + (a - cx) * k, v) && free(cx + (b - cx) * k, v)); });
  let k = Math.min(most, FR_MOST); while (k > 1 && !fits(k)) k -= .01;
  return Math.max(1, k);
}
/** Which places of the box R may take letters: -> (x, y) => yes or no. */
function frFree(p, u, R, bub, ink, margin) {
  const w = R[2] - R[0], h = R[3] - R[1], inR = (x, y) => x >= R[0] && x <= R[2] && y >= R[1] && y <= R[3], pic = FR_SHOW.pic;
  const rx = Math.max(0, w / 2 - margin), ry = Math.max(0, h / 2 - margin);   // (a margin that takes all of it leaves no place)
  const oval = (x, y) => ((x - R[0] - w / 2) / rx) ** 2 + ((y - R[1] - h / 2) / ry) ** 2 <= 1;
  if (!pic) return bub ? oval : inR;
  const q = Math.max(1, Math.max(w, h) / 120), W = Math.max(2, Math.ceil(w / q)), H = Math.max(2, Math.ceil(h / q)), sx = pic.naturalWidth / p.w, sy = pic.naturalHeight / p.h;
  let A;
  try {
    const c = document.createElement("canvas"); c.width = W; c.height = H;
    const g = c.getContext("2d", { willReadFrequently: true }); g.imageSmoothingQuality = "high";
    g.drawImage(pic, R[0] * sx, R[1] * sy, w * sx, h * sy, 0, 0, W, H); A = g.getImageData(0, 0, W, H).data;
  } catch (err) { return bub ? oval : inR; }   // (a picture whose pixels cannot be read)
  const cx = (x) => Math.max(0, Math.min(W - 1, Math.floor(((x - R[0]) / w) * W))), cy = (y) => Math.max(0, Math.min(H - 1, Math.floor(((y - R[1]) / h) * H)));
  const at = []; for (let y = cy(ink[1]); y <= cy(ink[3]); y++) for (let x = cx(ink[0]); x <= cx(ink[2]); x++) at.push(y * W + x);
  const mid = [0, 1, 2].map((n) => at.map((j) => A[j * 4 + n]).sort((a, b) => a - b)[at.length >> 1]);   // (the ground under the letters)
  const ok = new Uint8Array(W * H), like = (j) => Math.abs(A[j * 4] - mid[0]) + Math.abs(A[j * 4 + 1] - mid[1]) + Math.abs(A[j * 4 + 2] - mid[2]) < 90;
  if (bub) {   // the paper that hangs together with the letters' ground, less the margin
    const todo = at.filter(like); todo.forEach((j) => { ok[j] = 1; });
    while (todo.length) {
      const j = todo.pop(), x = j % W, y = (j - x) / W;
      for (const [i, on] of [[j - 1, x > 0], [j + 1, x < W - 1], [j - W, y > 0], [j + W, y < H - 1]]) if (on && !ok[i] && like(i)) { ok[i] = 1; todo.push(i); }
    }
    const n = Math.max(1, Math.min(W, H, Math.round(margin / q)));   // (by then nothing is left of it)
    for (let pass = 0; pass < n; pass++) {
      const was = ok.slice();
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (was[y * W + x] && (!x || !y || x === W - 1 || y === H - 1 || !was[y * W + x - 1] || !was[y * W + x + 1] || !was[(y - 1) * W + x] || !was[(y + 1) * W + x])) ok[y * W + x] = 0;
    }
  } else {
    const b = u.bbox; for (let j = 0; j < W * H; j++) { const x = R[0] + ((j % W) + .5) * w / W, y = R[1] + (Math.floor(j / W) + .5) * h / H; ok[j] = (x >= b[0] && x <= b[2] && y >= b[1] && y <= b[3]) || like(j) ? 1 : 0; }
  }
  // (not on other lines' letters)
  for (const v of p.units || []) if (v.id !== u.id && !v.bubble && Array.isArray(v.bbox)) for (let y = cy(v.bbox[1] - 4), y1 = cy(v.bbox[3] + 4); y <= y1; y++) for (let x = cx(v.bbox[0] - 4), x1 = cx(v.bbox[2] + 4); x <= x1; x++) {
    if (v.bbox[2] + 4 > R[0] && v.bbox[0] - 4 < R[2] && v.bbox[3] + 4 > R[1] && v.bbox[1] - 4 < R[3]) ok[y * W + x] = 0;
  }
  return (x, y) => inR(x, y) && ok[cy(y) * W + cx(x)] === 1;
}
/** How much larger the letters stand in a frame whose sides were set by hand: as large as they fit it, but no larger than
 * the size aimed at (a frame pulled larger alone brings letters that have that size no larger ones); smaller: × that. */
function frInFrame(m, cut) {
  const u = m.u, f = m.from, W = m.to[2] - m.to[0], H = m.to[3] - m.to[1], s = lnPx(u.fit?.size), box = Math.min(W / (f[2] - f[0]), H / (f[3] - f[1]));
  if (!s) return box;
  if (u.sent && Number(u.px) > 0) return Number(u.px) / s;
  const at = W === f[2] - f[0] && H === f[3] - f[1] ? lnSizeAt(u, m.now) : 0; if (at) return at / s;
  const n = Math.max(1, Number(u.fit?.lines) || 1), v = u.fit?.dir === "v", ink = cut?.ink?.b || f, iw = ink[2] - ink[0], ih = ink[3] - ink[1];
  // (the letterer keeps a little room; a frame no smaller than the letters' place holds them as they are)
  const fit = s * Math.max(W >= f[2] - f[0] && H >= f[3] - f[1] ? 1 : 0, .95 * Math.min(W / (v ? Math.max(iw, n * 1.2 * s) : iw), H / (v ? ih : Math.max(ih, n * 1.18 * s)))), aim = frAim(u);
  if (!aim) return Math.min(fit / s, (box * m.now) / m.was);
  return Math.max(9, m.now < 1 ? Math.min(aim, fit) * m.now : Math.min(aim * m.now, fit)) / s;
}
/** Moved letters over a ground they are hard to read on (black ones from a balloon, now over a dark drawing) get a rim of
 * the other colour, as the lettering will give them an outline there. The ground: the erased page under the box. */
function frRim(el, b, p) {
  const pic = FR_SHOW.pic, ink = el._ink;
  if (!pic || ink == null) return;
  const N = 24, c = frRim.c || (frRim.c = Object.assign(document.createElement("canvas"), { width: N, height: N })), g = c.getContext("2d", { willReadFrequently: true });
  const sx = pic.naturalWidth / p.w, sy = pic.naturalHeight / p.h;
  let near = 0;
  try {
    g.drawImage(pic, b[0] * sx, b[1] * sy, Math.max(1, (b[2] - b[0]) * sx), Math.max(1, (b[3] - b[1]) * sy), 0, 0, N, N);
    const A = g.getImageData(0, 0, N, N).data;
    for (let i = 0; i < A.length; i += 4) if (Math.abs(frLight(A, i) - ink) < 90) near++;
  } catch (err) { return; }   // (a picture whose pixels cannot be read)
  el.classList.toggle("rim-l", near > N * N * .15 && ink < 128);
  el.classList.toggle("rim-d", near > N * N * .15 && ink >= 128);
}
/** A line's cut-out letters laid in their box: they fill it as they filled the one they were set in; in a frame whose sides
 * were set by hand they stand in the middle, at the size they get there. */
function frLay(m, p) {
  const el = m.cut.now; let b = m.to;
  if (m.held ? m.held !== "move" || !m.free : !m.free) {
    const k = frInFrame(m, m.cut), w = (m.from[2] - m.from[0]) * k, h = (m.from[3] - m.from[1]) * k, x = (b[0] + b[2] - w) / 2, y = (b[1] + b[3] - h) / 2;
    b = [x, y, x + w, y + h];
  }
  frPlace(el, b, p); frRim(el, b, p);
}
/** The moved and resized texts on the translated page: their old places as the erased page has them, their letters in their boxes. */
function frShow() {
  const p = mgCur(), wrap = document.querySelector("#mg-stage .mg-tr .mg-imgwrap"), img = wrap?.querySelector(":scope > img");
  let list = frLive() && p?.w && p.h && img ? frMoved(p) : [];
  /* hosted */
  if (MG.job?.sample) list = [];   // (a read-only sample: nothing in it is moved)
  /* /hosted */
  Object.assign(FR_SHOW, { key: frKey(), ask: new Map(list.filter((m) => m.now !== m.was).map((m) => [m.u.id, m.now])), by: new Map(), now: new Map() });
  let l = wrap?.querySelector(":scope > .mv-show");
  if (!list.length) { l?.remove(); return; }
  if (!img.complete || !img.naturalWidth) {
    if (!img._mv) { img._mv = true; img.addEventListener("load", () => { img._mv = false; if (img.isConnected) frDraw(); }, { once: true }); }
    return;
  }
  const pic = frErased(p);
  if (!l) { l = document.createElement("div"); l.className = "mv-show"; l.setAttribute("aria-hidden", "true"); img.after(l); }
  const olds = [], news = [];
  for (const m of list) {
    const cut = m.cut = frCut(p, m, img, pic), id = m.u.id, k = `u:${id}`, e = FR.ed?.units; if (!cut) continue;
    if (m.now !== m.was) FR_SHOW.by.set(id, frAuto1(p, m, cut));
    m.to = m.held ? FR.drag.cur : frUnitBox(m.u, p).b;
    // (free: the frame is the letters' own, or was only moved; else its sides were set by hand)
    m.free = e?.get(id) ? FR.ed.at.has(id) : !m.u.box || !!e?.has(id) || frOwn(m.u) || frRides(m.u);
    if (!m.held && m.free && frSame(m.from, m.to)) continue;   // (a size at which nothing changes)
    const old = cut.old || document.createElement("i");
    old.className = "mv-old"; cut.now.className = "mv-new"; old.dataset.of = cut.now.dataset.k = k;
    FR_SHOW.now.set(k, m);
    frPlace(old, m.from, p); frLay(m, p);
    olds.push(old); news.push(cut.now);
  }
  l.replaceChildren(...olds, ...news);
}
function frDragEnd(d) {
  try { d.el.releasePointerCapture(d.id); } catch (err) { /* released */ }
  document.querySelectorAll("#mg-stage .fr-box.drag").forEach((x) => x.classList.remove("drag"));
  $("#mg-stage")?.classList.remove("fr-dragging");
}
function frMove(e) {
  const d = FR.drag; if (!d || e.pointerId !== d.id) return;
  const dx = e.clientX - d.x, dy = e.clientY - d.y;
  if (!d.live) {
    if (Math.hypot(dx, dy) < FR_DRAG) return;
    d.live = true;
    document.querySelectorAll(`#mg-stage .fr-box[data-k="${d.k}"]`).forEach((x) => x.classList.add("drag"));
    $("#mg-stage")?.classList.add("fr-dragging");
  }
  const p = mgCur();
  d.cur = frShift(d.b0, d.hd, dx * d.sx, dy * d.sy, p.w, p.h);
  if (!d.shown) { d.shown = true; frShow(); }
  frPlaceAll(d.k, d.cur);
}
function frUp(e) {
  const d = FR.drag; if (!d || e.pointerId !== d.id) return;
  FR.drag = null; frDragEnd(d);
  if (e.type === "pointercancel") { frPlaceAll(d.k, d.b0); frShow(); return; }
  if (!d.live) return;   // a click: the frame is chosen (✎ Edit mode: its line is chosen, web/reader.js)
  if (d.hd === "move" || !frSame(d.cur, d.b0)) { FR.noClick = Date.now(); FR.noAt = [e.clientX, e.clientY]; }   // (the click that follows a drag opens no line)
  if (!frSame(d.cur, d.b0)) { frSet(d.k, d.cur, d.before); frSay(); } else frShow();
}
/** A line's letter size was changed (the bar's A− / A+, its row's − / + / ↺, a typed number): its letters show in it at once.
 * What a move says is said with the first change of the line's size, not at every press. */
function frSized(id) {
  const p = mgCur(), u = p?.units?.find((x) => x.id === id); if (!u || !frLive()) return;
  const told = FR_SHOW.key === frKey() && FR_SHOW.ask.has(id); frDraw();
  if (FR_SHOW.ask.has(id) && !told) frSay();
  else if (!FR_SHOW.ask.size && !FR.ed?.units.size && $("#ed-note-w")?.textContent === frWait()) edNoteHide();   // (the size it had: nothing is left to letter)
}
/** Said after a move, a resize or another letter size: the page itself has it only after 💾 Apply. */
const frWait = () => ft("move.wait", { apply: t("edit.apply") });
function frSay() {
  window.edNote?.(frWait(), null, 8000, typeof edStep === "function" ? edStep() : "");
}
/** A larger size was asked for, and the line's text fills its place: said once for the line, not at every press. */
function frFull(id) {
  const k = frKey() + "|" + id; if (FR.full === k) return;
  FR.full = k; window.edNote?.(ft("size.full"), null, 8000, typeof edStep === "function" ? edStep() : "");
}
function frCancelDrag() {
  const d = FR.drag; if (!d) return false;
  FR.drag = null; frDragEnd(d);
  if (d.live && d.hd === "move") { FR.noClick = Date.now(); FR.noAt = null; }   // (Esc: the button goes up anywhere)
  frPlaceAll(d.k, d.b0); frShow();
  return true;
}
const FR_ARROWS = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
function frKeydown(e) {
  const fb = e.target.closest?.(".fr-box"); if (!fb) return;
  const k = fb.dataset.k, p = mgCur(), done = () => { e.preventDefault(); e.stopPropagation(); };
  if (FR_ARROWS[e.key] && !e.ctrlKey && !e.metaKey && !e.altKey) {   // (before the page's ← → page turning)
    done();
    if (FR.drag || fb.classList.contains("sent")) return;
    const b = frBoxOf(k, p); if (!b) return;
    const s = e.shiftKey ? 10 : 1, [ax, ay] = FR_ARROWS[e.key];
    // a run of nudges on one frame is one step for Esc
    const before = FR.undo?.k === k && FR.undo.nudge ? FR.undo : { ...frSnap(k), nudge: true };
    if (FR.sel !== k) frSelect(k);
    frSet(k, frShift(b, "move", ax * s, ay * s, p.w, p.h), before); frSay();
    return;
  }
  if (e.key === "Escape") {
    if (frCancelDrag()) return done();
    if (FR.undo?.k === k) { done(); frRestore(FR.undo); FR.undo = null; frDirty(); frDraw(); }
  }
}

// ---------------------------------------------------------------- the hooks projects.js calls
/** After every drawing of the viewer (projects.js mgRender). The page's unsaved frames live while the page is dirty. */
function frRender() {
  if (!FR.wired) {
    FR.wired = true;
    // Esc while a drag runs, wherever the focus is
    document.addEventListener("keydown", (e) => { if (e.key === "Escape" && frCancelDrag()) { e.preventDefault(); e.stopPropagation(); } }, true);
    const units = $("#mg-units");
    // the line list -> the frame: a click or the focus in a line chooses its frame
    const pick = (e) => { const el = e.target.closest?.(".mg-unit"); if (el && FR.on && FR.sel !== `u:${el.dataset.u}`) frSelect(`u:${el.dataset.u}`); };
    units.addEventListener("focusin", pick); units.addEventListener("pointerdown", pick);
    units.addEventListener("change", (e) => { if (e.target.matches?.("input[data-keep]")) frDraw(); });
    // "Move the text" on a line whose text spills (web/lines.js draws the button; in the lines table and in the line card)
    const go = (e) => { const b = e.target.closest?.("[data-move-line]"); if (b) { e.preventDefault(); e.stopPropagation(); frMoveLine(Number(b.dataset.moveLine)); } };
    units.addEventListener("click", go); $("#rd-card-body")?.addEventListener("click", go);
    // the click the browser sends after a drag is not a choice of the line (before web/reader.js opens its card). It
    // comes where the pointer went up; the browser sends none when the frame was drawn again under the pointer, so a
    // click anywhere else (↺ on a frame, another line) right after a drag is a click of its own and is not held back
    $("#mg-stage")?.addEventListener("click", (e) => {
      if (Date.now() - FR.noClick >= 400) return;
      const own = !FR.noAt || Math.hypot(e.clientX - FR.noAt[0], e.clientY - FR.noAt[1]) < 3;
      FR.noClick = 0;
      if (own) { e.stopPropagation(); e.preventDefault(); }
    }, true);
    // (a picture that came in, another page size, a turned phone: the numbers are placed again)
    if (typeof ResizeObserver === "function" && $("#mg-stage")) new ResizeObserver(frNumsSoon).observe($("#mg-stage"));
  }
  if (FR.drag && !FR.drag.el.isConnected) FR.drag = null;   // (the page was drawn again under a drag)
  const clean = !MG.dirty.has(MG.page);
  if (clean || (FR.ed && FR.ed.key !== frKey())) FR.ed = null;
  if (FR.sel && mgCur() && (FR.selAt !== frKey() || !frBoxOf(FR.sel, mgCur()))) FR.sel = null;
  if (FR.undo && !FR.ed) FR.undo = null;
  frDraw();
}
/** The letter size a new hand frame keeps (the edit's `px`, spec edit features §5.1 Rule M), or null: line u had no hand
 * frame and b is the place its letters were set in, moved but not resized, so the letters stay as large as they are
 * (`fit.size`, a whole number 9 … 400). A frame that was a hand frame already, or whose size was changed, sends no `px`:
 * the server keeps the size it has, or fits the letters to the new frame. (One that went along with its letters' size:
 * frApplyFields.) */
function frKeepPx(u, b, p) {
  if (!u || !b || u.box || !p) return null;
  const a = frClamp(u.area || u.bbox, p.w, p.h), n = Math.round(Number(u.fit?.size));
  if (!a || b[2] - b[0] !== a[2] - a[0] || b[3] - b[1] !== a[3] - a[1]) return null;
  return Number.isFinite(n) && n >= 9 && n <= 400 ? n : null;
}
/** For 💾 Apply (lines.js mgApply): this page's unsaved text boxes, or null. units: {id: box | null}; px: {id: size} for
 * the lines whose first frame keeps their letter size. */
function frApplyFields(p = mgCur()) {
  const e = frEd(false), px = {}, units = {};
  for (const u of p?.units || []) {
    const mine = !!e?.units.has(u.id); if (!mine && !frRides(u)) continue;
    const b = mine ? e.units.get(u.id) : frClamp(u.area || u.box, p.w, p.h), n = b && (mine ? e.at.get(u.id) : 1), [was, now] = b ? frAsk(u, p, true) : [1, 1], k = String(u.id);
    if (!mine && now === was) continue;
    // a frame that was only moved goes as large as its letters, with their size; the agent's own lettering is moved by a
    // frame of its old size; one whose sides were set by hand goes as it is
    const own = !!n && frOwnStays(u, p), at = lnPx(u.fit?.size);
    const to = units[k] = n ? frGrown(b, (own ? was : now) / (mine ? n : was), p) : b;
    const size = n && !own && at && (now !== was || (frRides(u) && !frSame([to[2] - to[0], to[3] - to[1], 0, 0], [u.box[2] - u.box[0], u.box[3] - u.box[1], 0, 0])))
      ? Math.max(9, Math.min(400, Math.round((at * now) / was))) : now === was ? frKeepPx(u, to, p) : null;
    if (size) px[k] = size;
  }
  // (a line that is not there, its page is being read again elsewhere: its frame as it was put)
  e?.units.forEach((b, id) => { if (!p?.units?.some((u) => u.id === id)) units[String(id)] = b; });
  return Object.keys(units).length ? { units, px } : null;
}
/** ✎ Edit mode opened or closed (web/reader.js): the text boxes show while it is open, and only then. */
function frEdit(on) {
  FR.on = !!on; FR.full = ""; if (!FR.on) FR.sel = null;
  frDraw();
}
/** The line card opened on a line (web/reader.js rdCardOpen): its text box is the chosen one (handles, arrow keys). */
function frChoose(id) { if (frLive() && FR.sel !== `u:${id}` && mgCur() && frBoxOf(`u:${id}`, mgCur())) frSelect(`u:${id}`); }
/** A line whose text spills (web/lines.js mgSpills): outside its balloon, over another text, on the drawing, or too long. */
const frSpills = (u) => (typeof mgSpills === "function" ? mgSpills(u) : !!u.fit?.overflow);
/** "Move the text" (the lines table, the line card): ✎ Edit mode open, the translated page in view, the line chosen, its
 * text box in sight and under the keyboard (arrow keys move it). */
function frMoveLine(id) {
  const p = mgCur(), u = p?.units?.find((x) => x.id === id); if (!u || !p.done || frKept(u)) return;
  if (typeof edOpen === "function" && !edOpen()) return;   // (it cannot open here: the reader or a dialog is open)
  FR.on = true;
  if (MG.view === "src" && typeof edView === "function") edView("tr");   // (Edit mode's Original is a reference: its texts do not move)
  else frDraw();
  if (typeof edPick === "function") edPick(id, { scroll: false });   // (its row marked in the lines column; a phone: its card)
  if (frBoxOf(`u:${id}`, mgCur())) frSelect(`u:${id}`);
  const el = document.querySelector(`#mg-stage .mg-tr .fr-box[data-k="u:${id}"]`) || document.querySelector(`#mg-stage .fr-box[data-k="u:${id}"]`);
  if (el) { el.scrollIntoView({ block: "center" }); el.focus({ preventScroll: true }); }
}
/** A 💾 Apply whose task failed (projects.js mgBackApply): the frames it sent become this page's unsaved frames again
 * (body = the edit as sent: units [{id, box?}]). The caller marks the page dirty first. */
function frPutBack(body) {
  const e = frEd(true); if (!e) return;
  (body?.units || []).forEach((u) => {
    if (!u || !("box" in u)) return;
    const id = Number(u.id), l = mgCur()?.units?.find((x) => x.id === id), a = l && (!l.box || frOwn(l) || frRides(l)) && l.area, b = u.box;
    // (a stored frame that only went along with its letters' size: it does so again)
    if (a && b && frRides(l) && "scale" in u && frSame(frClamp(b, mgCur().w, mgCur().h), frGrown(frClamp(a, mgCur().w, mgCur().h), (Number(u.scale) || 1) / (Number(l.scale) || 1), mgCur()))) return;
    e.units.set(id, b); e.at.delete(id);
    if (!a || !b) return;
    // (as wide and high as its letters' place in the size it has here, to a rounding, or both by the same share: it was only moved)
    const w = a[2] - a[0], h = a[3] - a[1], k = lnOwnFont(l) ? 1 : (Number(u.scale) || Number(l.scale) || 1) / (Number(l.scale) || 1);
    const as = Math.abs(b[2] - b[0] - w * k) <= 2 && Math.abs(b[3] - b[1] - h * k) <= 2;
    if (as || Math.abs((b[2] - b[0]) / w - (b[3] - b[1]) / h) * Math.max(w, h) <= 3) e.at.set(id, lnOwnFont(l) ? Number(l.scale) || 1 : Number(u.scale) || Number(l.scale) || 1);
  });
}
/** The account left the page (projects.js mgWipe): nothing of it stays. */
function frWipe() {
  frCancelDrag(); Object.assign(FR, { ed: null, sel: null, drag: null, undo: null });
  Object.assign(FR_SHOW, { at: "", pic: null, state: "", cut: new Map(), key: "", ask: new Map(), by: new Map(), now: new Map() });
}
window.frRender = frRender;
window.frApplyFields = frApplyFields;
window.frPutBack = frPutBack;
window.frWipe = frWipe;
window.frEdit = frEdit;
window.frChoose = frChoose;
window.frMoveLine = frMoveLine;
window.frSized = frSized;
window.frFull = frFull;
window.frRides = frRides;
window.frTouched = frTouched;
window.frAny = frAny;
;
// /static/missed_i18n.js
// SPDX-License-Identifier: AGPL-3.0-only
// The words of the ▯ missed-text feature (web/missed.js) in English, Japanese and Korean: the same keys in all three
// (tests/ui_missed.js checks it). The other twelve languages come from their pack (web/i18n/<code>.js, MISSED_I18N), and
// web/i18n.js hands a pack's table to this one the way it does for frames / draw / find.
// Wording rule: Willtoon translates comics; nothing here says it makes pictures.
"use strict";
const MISSED_I18N = {
  en: {
    // the "+ Text box" button (✎ Edit mode's tools)
    "box.add": "+ Text box",
    "box.addTitle": "Draw a box around text the translation missed and translate it here (a caption, a shout, any letters on the page)",
    "box.hint": "Drag a box on the page around the text that was missed. Its letters are read, translated and set in the box; Esc cancels.",
    "box.hintDrag": "Drag a box on the page around the text that was missed. Esc cancels.",
    "box.hintTouch": "Drag a box on the page around the text that was missed.",
    // the card
    "card.headAdd": "Add a text box",
    "card.headFix": "Fix this text",
    "card.src": "Original",
    "card.srcTitle": "The letters in the box. Read from the picture; type over them if the reading is wrong.",
    "card.srcPlace": "The text in the box (read from the page)",
    "card.tr": "Translation",
    "card.trTitle": "What the box says in the target language. Written for you; type over it to change it.",
    "card.trPlace": "The translation (written for you)",
    "card.sfx": "Sound effect",
    "card.sfxTitle": "This text is a sound effect: it is set in the sound-effect style and goes with the page's sound effects",
    "card.box": "Box: {x0}, {y0} – {x1}, {y1} px",
    "card.add": "Add",
    "card.addTitle": "Add this text to the page: the letters are erased and yours are set in the box",
    "card.fix": "Add this text",
    "card.fixTitle": "Add this missed text to the page: the letters are erased and the translation is set in the box",
    "card.cancel": "Cancel",
    "card.cancelTitle": "Close this card and change nothing (Esc)",
    "card.busy": "Adding the box",
    "card.reading": "Reading the box and translating it",
    "card.readFailed": "The letters could not be read for you. Type the original and the translation yourself; Add still works.",
    "card.needBox": "Drag a box on the page first",
    "card.tooLong": "That is too long: at most {n} characters",
    "card.addedLeft": "Text added. The page needed no lettering: it already shows this text.",
    "card.willRead": "Leave a field empty and Add reads the box and translates it for you.",
    "card.noLetters": "No letters were found in this box. Nothing was erased, and your text goes over the picture.",
    "card.noRoute": "This server cannot add a text box yet.",
    "card.addFailed": "The text could not be added.",
    "card.sent": "The box is on its way: it is read, translated and lettered, and the page changes when it is done.",
    "box.back": "The text box on {page} was not added ({code}). Nothing on the page changed: drag the box again to try once more.",
    "box.backText": "The text box on {page} was not added: its letters cannot be read for you in this project. Drag the box again and type what it says.",
    "left.head": "{n} spots may still be in {lang}",
    "left.headOne": "{n} spot may still be in {lang}",
    "left.show": "Show the first",
    "left.showTitle": "Open the page of the first spot and outline it on the picture",
    "left.page": "{n} spots on this page",
    "left.pageOne": "{n} spot on this page",
    "left.pageShort": "{n} spots",
    "left.pageShortOne": "{n} spot",
    "left.pageShow": "Show",
    "left.pageShowTitle": "Outline the first spot of this page on the picture",
    "spot.title": "May still be in {lang}: {text}. Show this spot.",
    "spot.noText": "letters the reader could not read",
    "spot.head": "May still be in {lang}",
    "spot.kind.sfx": "Looks like a sound effect",
    "spot.kind.bubble": "Looks like a line in a speech bubble",
    "spot.kind.text": "Looks like a caption or words in the art",
    "spot.fix": "Fix it",
    "spot.fixTitle": "Read, translate and letter this text as a text box",
    "spot.ok": "Not a miss",
    "spot.okTitle": "This text stays as it is on purpose: it is not shown or counted again, on any device",
    "spot.okDone": "Not counted again.",
    "spot.okUndo": "Undo",
    "spot.okUndoTitle": "Count this spot again",
    "spot.okBack": "Counted again.",
    "spot.of": "{i} of {n}",
    "spot.prev": "Previous spot",
    "spot.next": "Next spot",
    // the leftover spots (the head line, the spot's card)
  },
  ja: {
    "box.add": "+ テキスト枠",
    "box.addTitle": "翻訳で見落とされた文字（キャプション、叫び、ページ上の文字）を囲んで、ここで翻訳します",
    "box.hint": "見落とされた文字をページ上で囲んでください。その文字を読み取り、翻訳して枠内に写植します。Esc で取り消します。",
    "box.hintDrag": "見落とされた文字をページ上で囲んでください。Esc で取り消します。",
    "box.hintTouch": "見落とされた文字をページ上で囲んでください。",
    "card.headAdd": "テキスト枠を追加",
    "card.headFix": "この文字を直す",
    "card.src": "原文",
    "card.srcTitle": "枠内の文字。画像から読み取ります。読み取りが違うときは打ち直してください。",
    "card.srcPlace": "枠内の文字（ページから読み取り）",
    "card.tr": "訳文",
    "card.trTitle": "翻訳先の言語での訳文です。自動で入りますが、打ち直して変えられます。",
    "card.trPlace": "訳文（自動で入ります）",
    "card.sfx": "効果音",
    "card.sfxTitle": "この文字は効果音です。効果音のスタイルで写植し、ページの効果音の設定に従います",
    "card.box": "枠: {x0}, {y0} – {x1}, {y1} px",
    "card.add": "追加",
    "card.addTitle": "この文字をページに追加します。文字を消して、枠内に写植し直します",
    "card.fix": "この文字を追加",
    "card.fixTitle": "見落とされた文字をページに追加します。文字を消して、翻訳を枠内に写植します",
    "card.cancel": "キャンセル",
    "card.cancelTitle": "このカードを閉じます。何も変わりません（Esc）",
    "card.busy": "テキスト枠を追加中",
    "card.reading": "枠を読み取って翻訳中",
    "card.readFailed": "文字を読み取れませんでした。原文と翻訳を自分で打ち込んでください。追加はできます。",
    "card.needBox": "先にページ上で枠を描いてください",
    "card.tooLong": "長すぎます。{n} 文字までです",
    "card.addedLeft": "文字を追加しました。この文字はすでに表示されているため、写植の必要はありませんでした。",
    "card.willRead": "欄を空のままにすると、追加のときに読み取って翻訳します。",
    "card.noLetters": "この枠内に文字は見つかりませんでした。何も消さず、テキストを絵の上に配置します。",
    "card.noRoute": "このサーバーはまだテキスト枠を追加できません。",
    "card.addFailed": "文字を追加できませんでした。",
    "card.sent": "枠を送りました。読み取り・翻訳・写植が終わるとページが変わります。",
    "box.back": "{page}のテキスト枠は追加されませんでした（{code}）。ページは何も変わっていません。もう一度枠を描いて試してください。",
    "box.backText": "{page}のテキスト枠は追加されませんでした。このプロジェクトでは枠の文字を読み取れません。もう一度枠を描いて、書かれている文字を入力してください。",
    "left.head": "{lang}のまま残っているかもしれない箇所: {n}か所",
    "left.headOne": "{lang}のまま残っているかもしれない箇所: {n}か所",
    "left.show": "最初の箇所を表示",
    "left.showTitle": "最初の箇所があるページを開き、絵の上で枠を付けて示します",
    "left.page": "このページに{n}か所",
    "left.pageOne": "このページに{n}か所",
    "left.pageShort": "{n}か所",
    "left.pageShortOne": "{n}か所",
    "left.pageShow": "表示",
    "left.pageShowTitle": "このページの最初の箇所に絵の上で枠を付けます",
    "spot.title": "{lang}のままかもしれません: {text}。この箇所を表示します。",
    "spot.noText": "読み取れなかった文字",
    "spot.head": "{lang}のままかもしれない箇所",
    "spot.kind.sfx": "効果音のようです",
    "spot.kind.bubble": "吹き出しのセリフのようです",
    "spot.kind.text": "ナレーションか絵の中の文字のようです",
    "spot.fix": "直す",
    "spot.fixTitle": "この文字を読み取り、翻訳してテキスト枠として写植します",
    "spot.ok": "見落としではない",
    "spot.okTitle": "この文字はわざとそのままにしています。今後はどの端末でも表示・集計されません",
    "spot.okDone": "今後は数えません。",
    "spot.okUndo": "元に戻す",
    "spot.okUndoTitle": "この箇所をまた数えます",
    "spot.okBack": "また数えます。",
    "spot.of": "{n}か所中 {i}か所目",
    "spot.prev": "前の箇所",
    "spot.next": "次の箇所",
  },
  ko: {
    "box.add": "+ 텍스트 상자",
    "box.addTitle": "번역에서 놓친 글자(캡션, 외침, 페이지의 글자)를 상자로 잡고 여기서 번역해요",
    "box.hint": "놓친 글자를 페이지에서 상자로 잡아요. 그 글자를 읽고 번역해서 상자 안에 식자해요. Esc로 취소해요.",
    "box.hintDrag": "놓친 글자를 페이지에서 상자로 잡아요. Esc로 취소해요.",
    "box.hintTouch": "놓친 글자를 페이지에서 상자로 잡아요.",
    "card.headAdd": "텍스트 상자 추가",
    "card.headFix": "이 글자 고치기",
    "card.src": "원문",
    "card.srcTitle": "상자 안의 글자예요. 그림에서 읽어 와요. 읽은 값이 다르면 고쳐 주세요.",
    "card.srcPlace": "상자 안의 글자(페이지에서 읽음)",
    "card.tr": "번역",
    "card.trTitle": "상자 안 글자의 번역문이에요. 자동으로 채워져요. 고쳐 쓸 수 있어요.",
    "card.trPlace": "번역(자동으로 채워짐)",
    "card.sfx": "효과음",
    "card.sfxTitle": "이 글자는 효과음이에요. 효과음 스타일로 식자하고 페이지의 효과음 설정을 따라요",
    "card.box": "상자: {x0}, {y0} – {x1}, {y1} px",
    "card.add": "추가",
    "card.addTitle": "이 글자를 페이지에 추가해요. 글자를 지우고 상자 안에 다시 식자해요",
    "card.fix": "이 글자 추가",
    "card.fixTitle": "놓친 글자를 페이지에 추가해요. 글자를 지우고 번역을 상자 안에 식자해요",
    "card.cancel": "취소",
    "card.cancelTitle": "이 카드를 닫아요. 아무것도 바뀌지 않아요(Esc)",
    "card.busy": "상자 추가 중",
    "card.reading": "상자를 읽고 번역 중",
    "card.readFailed": "글자를 읽지 못했어요. 원문과 번역을 직접 입력하세요. 추가는 돼요.",
    "card.needBox": "먼저 페이지에서 상자를 잡으세요",
    "card.tooLong": "너무 길어요. {n}자까지예요",
    "card.addedLeft": "글자를 추가했어요. 이 페이지에는 이 글자가 이미 있어서 다시 식자할 필요가 없었어요.",
    "card.willRead": "입력란을 비워 두면 추가할 때 상자를 읽고 번역해요.",
    "card.noLetters": "이 상자에서 글자를 찾지 못했어요. 아무것도 지우지 않았고, 글자가 그림 위에 올라가요.",
    "card.noRoute": "이 서버는 아직 텍스트 상자를 추가할 수 없어요.",
    "card.addFailed": "글자를 추가하지 못했어요.",
    "card.sent": "상자를 보냈어요. 읽기·번역·식자가 끝나면 페이지가 바뀌어요.",
    "box.back": "{page}의 텍스트 상자가 추가되지 않았어요({code}). 페이지는 바뀌지 않았어요. 상자를 다시 그려서 시도해 보세요.",
    "box.backText": "{page}의 텍스트 상자가 추가되지 않았어요. 이 프로젝트에서는 상자 속 글자를 읽어 드릴 수 없어요. 상자를 다시 그리고 적힌 글자를 입력해 주세요.",
    "left.head": "{lang} 그대로일 수 있는 곳 {n}개",
    "left.headOne": "{lang} 그대로일 수 있는 곳 {n}개",
    "left.show": "첫 번째 보기",
    "left.showTitle": "첫 번째 위치가 있는 페이지를 열고 그림 위에 테두리로 표시해요",
    "left.page": "이 페이지에 {n}곳",
    "left.pageOne": "이 페이지에 {n}곳",
    "left.pageShort": "{n}곳",
    "left.pageShortOne": "{n}곳",
    "left.pageShow": "보기",
    "left.pageShowTitle": "이 페이지의 첫 번째 위치를 그림 위에 테두리로 표시해요",
    "spot.title": "{lang} 그대로일 수 있음: {text}. 이 위치를 보여 줘요.",
    "spot.noText": "읽지 못한 글자",
    "spot.head": "{lang} 그대로일 수 있는 곳",
    "spot.kind.sfx": "효과음으로 보여요",
    "spot.kind.bubble": "말풍선 대사로 보여요",
    "spot.kind.text": "내레이션이나 그림 속 글자로 보여요",
    "spot.fix": "고치기",
    "spot.fixTitle": "이 글자를 읽고 번역해서 텍스트 상자로 식자해요",
    "spot.ok": "놓친 게 아님",
    "spot.okTitle": "일부러 그대로 둔 글자예요. 앞으로 어느 기기에서도 표시하거나 세지 않아요",
    "spot.okDone": "앞으로 세지 않아요.",
    "spot.okUndo": "실행 취소",
    "spot.okUndoTitle": "이 위치를 다시 세어요",
    "spot.okBack": "다시 세어요.",
    "spot.of": "{n}개 중 {i}번째",
    "spot.prev": "이전 위치",
    "spot.next": "다음 위치",
  },
};
const MISSED_LANGS = ["en", "ja", "ko"];
/** The language now: the page's (web/i18n.js uiLang), else <html lang>, else English. */
function msLang() {
  if (typeof i18nTableLang === "function") return i18nTableLang("MISSED_I18N", MISSED_I18N);
  const h = String(document.documentElement.lang || "");
  return MISSED_I18N[h] ? h : "en";
}
/** ms("card.head") in the language now; English, then the key itself, when a word is missing. */
function ms(key, vars) {
  let s = (typeof i18nTableWord === "function" ? i18nTableWord("MISSED_I18N", MISSED_I18N, msLang(), key) : undefined) ?? MISSED_I18N.en[key] ?? key;
  // a language's name inside a sentence ({lang}: "pueden seguir en japonés"), as the page's own words do (web/i18n.js)
  if (vars && typeof i18nLangCase === "function") s = i18nLangCase(s, vars, msLang());
  if (vars) s = s.replace(/\{(\w+)\}/g, (m, k) => (k in vars ? String(vars[k]) : m));
  return s;
}
/** msn("left.head", n): the words for n, in the form the table uses for one.
 *  A table writes either "<key>" plus "<key>One" (left.head / left.headOne), or "<key>.one" plus "<key>",
 *  so both shapes are accepted and English decides which exists. */
function msn(key, n, vars) {
  const one = MISSED_I18N.en[key + "One"] != null ? key + "One" : key + ".one";
  const many = MISSED_I18N.en[key] != null ? key : key.replace(/\.one$/, "");
  const k = n === 1 && MISSED_I18N.en[one] != null ? one : many;
  return ms(k, { n, ...(vars || {}) });
}
;
// /static/missed.js
// SPDX-License-Identifier: AGPL-3.0-only
// Missed text (PLAN §C): the "+ Text box" button in the edit bar, the card that reads / translates a box and adds it as a
// line, and the spots the leftover check found: one line in the project's head ("{n} spots may still be in <language> ·
// Show the first"), the spot outlined on the picture, and its card (what was read and what it looks like, Fix it, Not a
// miss, "1 of N ‹ ›" through every spot of the project).
//
// Contract it builds against (PLAN §A, §B): a page carries `left: <count>`; GET /api/projects/{id}/pages/{page}/left
// answers {rev, left: [{box, text, score}]}; POST …/pages/{page}/addbox takes {box, src?, tr?, kind?} and answers
// {unit, queued}. Until slices 1 and 2 land, the routes answer 404 and the page works as it does today: the card's Add
// still posts, the flags simply never appear.
// The hosted service (inCloud()) has neither route: everything of this feature shows only while GET /api/info names
// features.addbox (the Worker's ADD_TEXT_BOX switch, on once the GPU job knows the sealed task); without it there is no
// "+ Text box", no spot and no head line (a dead end is never shown). With it, Add is an edit task sealed to the GPU
// job (cloud.js cloudTask: {page, addbox: {box, src?, tr?, kind?}}, as 💾 Apply's edit; no preview there: a blank field is
// read / translated on Add), shown as sent until a newer detail has it (lines.js mgSentSync), and the flags come from the
// sealed detail's `left_list` of each lettered page (the GPU job's leftover check), never from a request.
// "Not a miss" is kept in the project's marked-lines set (web/marks.js mkDo, op left_ok -> the page's `ok` boxes;
// transapp/marks.py on your own PC, the set sealed in this browser on the hosted service, web/marks_cloud.js): a spot
// whose box overlaps one of them is not shown or counted again, on any device; the service learns nothing new.
// Uses the page's globals: $, $$, api, postJSON, toast, esc, t, mgCur, MG, inCloud, cloudTask, mgSentAdd, MG_SENT
// (app.js / projects.js / cloud.js / lines.js).
"use strict";
const MS_ICO = '<svg class="ico" aria-hidden="true"><use href="#i-missed"/></svg>';   // a dashed box: the feature's mark
const MS = {
  box: null,          // {x0,y0,x1,y1} in the page's pixels, the box being added / fixed
  adding: false,      // a drag is in progress on the page
  drag: null,         // {x0,y0} where the drag began (page pixels)
  finger: null,       // the pointer that draws it (a second finger is not part of it)
  at: null,           // the open card's page: {job, page} (its box belongs there)
  away: [],           // the cards of pages that are not shown: {card, box, flag, cur, at} (msCardTurn)
  edit: null,         // the dragged rectangle while the finger is down
  left: new Map(),    // page name -> {rev, left: [...]} the leftover check's answer, as last read
  asking: new Set(),  // page names asked for and not answered yet
  failed: new Set(),  // page names whose answer failed (a broken file, a server error)
  noRoute: new Set(), // page names whose server has no leftover check at all (404): no badge is invented for them
  flag: null,         // the leftover spot the fix card was opened for
  cur: null,          // the spot shown: {page, box, f, t (when Show / a step chose it: the outline flashes MS_PULSE_MS)}
  job: null,          // the project the answers in `left` belong to (another one opened: they are forgotten)
  wait: null,         // the timer that asks for the checks still to come (msWait)
  waited: 0,          // how often it asked since the last answer came in
  failRev: new Map(), // page name -> the version whose answer failed (not asked again on every render)
};
const MS_PULSE_MS = 1500;   // how long a spot's outline flashes when it is shown (then it stays, steady, while it is chosen)
/** Is the feature there? Always on your own PC; on the hosted service only with features.addbox (see the head). */
const msCloud = () => typeof inCloud === "function" && inCloud();
const msOn = () => !msCloud() || !!(typeof APP !== "undefined" && APP.info?.features?.addbox);

// ---------------------------------------------------------------- the edit bar: the button, the hint
/** "+ Text box", the first of ✎ Edit mode's tools: it is an edit action. */
function msControls() {
  const head = $("#mg-viewer .mg-edit-head"); if (!head) return;
  if (!msOn()) {   // the hosted service without the feature: nothing of it is drawn
    $("#ms-ctl")?.remove(); $("#ms-hint")?.remove(); $("#ms-head")?.remove(); $("#ms-chip")?.remove(); $("#ms-flags")?.remove();
    MS.adding = false; MS.drag = null; msAddingClass();
    return;
  }
  let c = $("#ms-ctl");
  if (!c) { c = document.createElement("span"); c.id = "ms-ctl"; c.className = "ms-ctl"; }
  if (c.parentElement !== head) head.insertBefore(c, $("#dr-ctl"));   // (Draw stands after it: web/draw.js)
  const p = mgCur();
  c.innerHTML = `<button type="button" class="ghost sm" id="ms-add" title="${esc(ms("box.addTitle"))}"${p && p.w ? "" : " disabled"}>${esc(ms("box.add"))}</button>`;
  $("#ms-add").setAttribute("aria-pressed", String(MS.adding));
  $("#ms-add").onclick = () => (MS.adding ? msEndAdd() : msBeginAdd());
  if (inCloud() && p) window.boxAddLabel?.($("#ms-add"), p, true);   // the box rule: one more box's price, where it costs (web/box_cloud.js)
  let hint = $("#ms-hint");
  if (!hint) { hint = document.createElement("div"); hint.id = "ms-hint"; hint.className = "ms-hint"; head.after(hint); }
  hint.hidden = !MS.adding;
  // (a finger has no Esc key: the button, pressed again, ends it there)
  hint.textContent = window.matchMedia?.("(hover: none) and (pointer: coarse)").matches ? ms("box.hintTouch") : MS.drag ? ms("box.hintDrag") : ms("box.hint");
  msAddingClass();
  if (MS.adding) document.querySelectorAll("#mg-stage .mg-imgwrap").forEach(msWireWrap);   // (the page was drawn again meanwhile)
}
/** While a box is being added the page's picture is for drawing: a finger's drag is the box, not a scroll (missed.css). */
function msAddingClass() {
  const st = $("#mg-stage"), was = !!st?.classList.contains("ms-adding");
  st?.classList.toggle("ms-adding", MS.adding);
  if (st && was !== MS.adding && typeof edBarDraw === "function") edBarDraw();   // (the chosen line's bar lies over the page: away while a box is drawn there)
  if (MS.adding) return;
  document.querySelectorAll('#mg-stage .mg-imgwrap[role="application"]').forEach((w) => {
    const had = document.activeElement === w;
    for (const a of ["role", "aria-label", "tabindex"]) w.removeAttribute(a);
    if (had) msCardCloseFocus();
  });
}
/** ✎ Edit mode is open: a box is added nowhere else. */
const msHere = () => typeof window.edOn !== "function" || window.edOn();
/** ✎ Edit mode closed: no box is being drawn any more, the page is only read (and scrolls under a finger again). A card with
 * nothing typed goes; one with words typed into it waits with them until Edit mode opens again. */
function msLeave() {
  if (MS.adding) msEndAdd();
  const c = $("#ms-card:not(.ms-spot)");
  if (c && !msTyped(c) && !c.dataset.sent) { MS.box = null; MS.flag = null; msCardClose(); }
  MS.away = MS.away.filter((a) => msTyped(a.card) || a.card.dataset.sent);
}
/** Words typed into a card by hand (not only what was read for it), not sent yet. */
const msTyped = (c = $("#ms-card")) => !!c?.dataset.typed && !c.dataset.sent && [...c.querySelectorAll("textarea")].some((x) => x.value.trim());
/** Is this card still there: open, or away with its page? (An answer for it comes in either way.) */
const msLive = (card) => $("#ms-card") === card || MS.away.some((a) => a.card === card);
/** + Text box pressed again (or Esc): no box, nothing asked. */
function msEndAdd() { MS.adding = false; MS.drag = null; MS.wrap = null; MS.finger = null; msRectClear(); msControls(); }

// ---------------------------------------------------------------- the drag: a rectangle on the page
/** + Text box pressed: the next drag on the page makes the box. The drag is caught on
 * the picture's wrapper in the capture phase, before the boxes on it (web/frames.js) see it. */
function msBeginAdd() {
  const p = mgCur(); if (!p?.w || !msOn()) return;
  if (typeof MGR !== "undefined" && MGR.open) return;   // the reader is open over the page
  if (msTyped() && !confirm(t("confirm.leave"))) return;   // (as Esc: the open card's typed words are not lost to one press)
  MS.adding = true; MS.box = null; MS.flag = null; MS.drag = null; MS.cur = null;
  if (typeof tipWatch === "function") tipWatch();   // (a tip over the page leaves: a box may begin there)
  msCardClose(); msFlagsDraw();
  // a phone: the chosen line's card leaves too, the whole page is free to draw on (what was typed in it stands in its row)
  if (typeof rdCardClose === "function" && $("#rd-card") && !$("#rd-card").hidden) { rdCardClose(false); if (window.edOn?.()) edPick(null); }
  msControls();
  const wraps = [...document.querySelectorAll("#mg-stage .mg-imgwrap")];
  wraps.forEach((w) => msWireWrap(w));
  msWireEsc();
  // the first picture that is on screen takes the focus, so Tab reaches the page's drag area and a keyboard user can see
  const first = wraps.find((w) => w.getClientRects().length);
  if (first) { first.tabIndex = 0; first.setAttribute("role", "application"); first.setAttribute("aria-label", ms("box.hint")); first.focus({ preventScroll: true }); }
}

function msWireWrap(w) {
  if (w._ms) return;
  w._ms = true;
  w.addEventListener("pointerdown", msDown, true);
  w.addEventListener("pointermove", msMove, true);
  w.addEventListener("pointerup", msUp, true);
  w.addEventListener("pointercancel", msGone, true);
}

/** Page pixels of a pointer event: the picture's drawn size is its natural size scaled, and the page's own `w`/`h` are
 * the coordinates the contract (and the lines) use, so a point maps by the picture's ratio, not by the screen's. */
function msPoint(w, e) {
  const p = mgCur(), img = w.querySelector("img"); if (!p?.w || !img) return null;
  const r = img.getBoundingClientRect();
  if (!r.width || !r.height) return null;
  const x = ((e.clientX - r.left) / r.width) * p.w, y = ((e.clientY - r.top) / r.height) * p.h;
  return [Math.max(0, Math.min(p.w, x)), Math.max(0, Math.min(p.h, y))];
}
function msDown(e) {
  if (!MS.adding) return;
  const p = mgCur(), w = e.currentTarget, pt = msPoint(w, e);
  if (!p?.w || !pt) return;
  if (e.button != null && e.button > 0) return;   // a right / middle click is not a drag
  e.preventDefault(); e.stopPropagation();
  // (another one is down already; not when the page was drawn again under it, its end is never heard then)
  const two = MS.drag && MS.finger != null && e.pointerId !== MS.finger && MS.wrap?.isConnected, finger = e.pointerType === "touch";
  if (two && MS.how !== "touch") return;   // (the hand on the glass: the pen's box goes on)
  // a second finger is no box, and ends the first one's: the next drag draws it; a pen ends the hand's and draws its own
  if (finger && (two || (e.isTrusted && !e.isPrimary))) { MS.drag = null; MS.wrap = null; MS.finger = null; msRectClear(); return; }
  if (two) msRectClear();   // (side by side the hand's dashed box may stand in the other picture)
  MS.drag = pt; MS.wrap = w; MS.finger = e.pointerId ?? null; MS.how = e.pointerType; MS.from = { x: e.clientX, y: e.clientY, t: e.timeStamp };
  try { w.setPointerCapture?.(e.pointerId); } catch (err) { /* not an active pointer (a synthetic drag): the drag works without the capture */ }
  msRect(pt, pt, p);
}
const msOther = (e) => MS.finger != null && e.pointerId != null && e.pointerId !== MS.finger;
/** The browser took the pointer away (a scroll, a call, the window lost it): that is no box, and nothing is read or
 * added. The next drag draws it. */
function msGone(e) {
  if (!MS.adding || !MS.drag || msOther(e)) return;
  MS.drag = null; MS.wrap = null; MS.finger = null; msRectClear();
}
function msMove(e) {
  if (!MS.adding || !MS.drag || msOther(e)) return;
  const p = mgCur(), pt = msPoint(e.currentTarget, e); if (!p?.w || !pt) return;
  e.preventDefault(); e.stopPropagation();
  msRect(MS.drag, pt, p);
}
function msUp(e) {
  if (!MS.adding || !MS.drag || msOther(e)) return;
  const p = mgCur(), pt = msPoint(e.currentTarget, e); if (!p?.w || !pt) return;
  e.preventDefault(); e.stopPropagation();
  const [ax, ay] = MS.drag, [bx, by] = pt;
  const box = [Math.round(Math.min(ax, bx)), Math.round(Math.min(ay, by)), Math.round(Math.max(ax, bx)), Math.round(Math.max(ay, by))];
  MS.drag = null; MS.wrap = null; MS.finger = null;
  msRectClear();
  // a finger's swipe is no box (too small on the screen, or quick and nearly straight up or down): the tool stays taken, nothing is said
  if (e.pointerType === "touch") {
    const z = window.visualViewport?.scale || 1, dx = Math.abs(e.clientX - MS.from.x) * z, dy = Math.abs(e.clientY - MS.from.y) * z;
    if (dx < 12 || dy < 12 || (dy > dx * 4 && e.timeStamp - MS.from.t < 250) || box[2] - box[0] < 8 || box[3] - box[1] < 8) return;
  }
  // the contract's floor (PLAN §B): four finite numbers inside the page, x0<x1, y0<y1, at least 8x8 px
  if (box[2] - box[0] < 8 || box[3] - box[1] < 8) { MS.adding = false; msControls(); toast(tLater(ms, "card.needBox"), true); return; }
  MS.adding = false; msControls();
  MS.box = box; MS.flag = null;
  msCardOpen("add");
}

/** The rectangle being dragged, drawn over the picture (the CSSOM: the CSP allows no style="…"). */
function msRect(a, b, p) {
  let el = $("#ms-rect");
  if (!el) { el = document.createElement("div"); el.id = "ms-rect"; el.className = "ms-rect"; (MS.wrap || $("#mg-stage")).appendChild(el); }
  const box = [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[0], b[0]), Math.max(a[1], b[1])];
  el.style.left = (box[0] / p.w) * 100 + "%"; el.style.top = (box[1] / p.h) * 100 + "%";
  el.style.width = ((box[2] - box[0]) / p.w) * 100 + "%"; el.style.height = ((box[3] - box[1]) / p.h) * 100 + "%";
}
function msRectClear() { $("#ms-rect")?.remove(); }
/** The box its open card is for, on the page (nothing of it is lettered yet); not over another page. */
function msBoxDraw() {
  const p = mgCur(), b = MS.box, on = b && $("#ms-card:not(.ms-spot)") && msCardPage() === p && !MS.adding && msHere();
  if (!on) { if (!MS.drag) msRectClear(); return; }
  const w = document.querySelector("#mg-stage .mg-tr .mg-imgwrap") || document.querySelector("#mg-stage .mg-imgwrap");
  if (!w || !p.w) return;
  if ($("#ms-rect")?.parentElement !== w) msRectClear();
  MS.wrap = w; msRect([b[0], b[1]], [b[2], b[3]], p); MS.wrap = null;
}
/** The open card's page in the project as it is now; null: another project is open, or the page is gone. */
function msCardPage() {
  const a = MS.at;
  return a && MG.job?.id === a.job ? (MG.job.pages || []).find((q) => q.name === a.page) || null : null;
}

/** Esc anywhere while adding or with the card open: change nothing (PLAN §C). Esc in the Find bar goes to the bar first. */
function msWireEsc() {
  if (msWireEsc._on) return;
  msWireEsc._on = true;
  document.addEventListener("keydown", (e) => {
    if (e.key !== "Escape" || e.defaultPrevented) return;   // (a window over the card, its price, took this one: web/app.js)
    if (!msHere() || (!MS.adding && !$("#ms-card"))) return;
    if (e.target?.closest?.("#fd")) return;   // (Esc in the Find bar is the bar's own: it closes the bar; the next Esc the card)
    e.preventDefault(); e.stopPropagation();
    if ($("#ms-card") && e.target?.closest?.(".ms-undo")) { msCardRefocus(); return; }   // (Esc on Undo: back to the card)
    const inCard = !!$("#ms-card")?.contains(document.activeElement);
    // (text typed into the card by hand is not lost to one key: asked first; Cancel and ✕ say what they do)
    if (msTyped() && !confirm(t("confirm.leave"))) return;
    MS.adding = false; MS.drag = null; MS.finger = null; MS.box = null; MS.flag = null; MS.cur = null;
    msRectClear(); msCardClose(); msControls(); msFlagsDraw();
    if (inCard) msCardCloseFocus();   // (as the card's ✕: the focus goes to "+ Text box", not to the page body)
    msCardTurn();
  }, true);
}

// ---------------------------------------------------------------- the card
/** The card for a box: "Original" (read from the picture, editable), "Translation" (written for you, editable), the sound
 * effect toggle, Add / Cancel. `mode` is "add" (a dragged box) or "fix" (a leftover flag). PLAN §C. */
/** Edit mode on a desk: the card stands under the lines in their column. Its buttons and its note stay in sight there, between
 * the list's head and the marked lines' bar; where the column is too low for all of the card, it begins under the head, and
 * the note stands on top of it (missed.css). `opened`: the card has just come here; else the note changed or the window did:
 * then only while the keyboard is in the card (a pressed button that takes no focus counts), and a field being typed in stays. */
function msCardSee(opened) {
  const c = $("#ms-card"), a = document.activeElement; if (!c || !c.getClientRects().length) return;
  if (opened !== true && a !== document.body && !c.contains(a)) return;
  const col = c.closest("#ed-lines"), note = $("#ms-note"), text = a?.tagName === "TEXTAREA" && c.contains(a);
  const foot = (col && $("#ed-foot")?.offsetHeight) || 0, head = col?.querySelector(".ln-dhead")?.offsetHeight || 0;
  const whole = !col ? c.scrollHeight <= c.clientHeight + 1 : c.offsetHeight + foot + head + 16 <= col.clientHeight;
  for (const e of [c, note, a]) if (e && c.contains(e)) e.style.scrollMargin = `${head + 8}px 0 ${foot + (col ? 8 : 4)}px`;
  if (whole) { if (col) c.scrollIntoView({ block: "nearest" }); }
  else if (opened === true) { if (col) c.scrollIntoView({ block: "start" }); else c.scrollTop = 0; }
  else if (text) a.scrollIntoView({ block: "nearest" });
  else if (note?.textContent) note.scrollIntoView({ block: "nearest" });
  if (col) c._at = msCardAt(c, col);
}
/** The card stays in sight in the lines' column when the column gets another size (a view, the window) or the list above it does
 * (a line added): then it comes into sight again, wherever the keyboard is. Scrolled away by hand, it stays away; and while
 * somebody is at a line (its field or a button in the list, its box on the page), that line stays where it is: choosing it
 * opens its controls, and the card pulled back then would push it out of sight. */
const msCardAt = (c, col) => [col.clientWidth, col.clientHeight, c.offsetTop].join();
function msCardKeep(e) {
  const c = $("#ms-card:not(.ms-spot)"), col = c?.closest("#ed-lines"), a = document.activeElement; if (!col || !c.getClientRects().length) return;
  const at = msCardAt(c, col);
  if (e?.type === "scroll") {
    if (c._at !== at) return;   // (the new size's own scroll: that comes in a moment)
    const r = c.getBoundingClientRect(), b = col.getBoundingClientRect(), top = b.top + (col.querySelector(".ln-dhead")?.offsetHeight || 0), end = b.bottom - ($("#ed-foot")?.offsetHeight || 0);
    c._away = Math.min(r.bottom, end) - Math.max(r.top, top) < Math.min(r.height, end - top) / 2;
  } else if (c._at !== at) {
    c._at = at; if (c._away || (!c.contains(a) && a?.closest("#mg-units, #rd-card, #mg-stage .mg-box"))) return;
    msCardSee(!(a?.tagName === "TEXTAREA" && c.contains(a)));
  }
}
/** Where the card stands now (web/reader.js edLayout asks after every change of the window): in the lines column while that is
 * open; a spot's card, and every card while the column is folded or on a phone, over the page. The words typed in it, the
 * keyboard's place and the box stay. */
function msCardHome() {
  const c = $("#ms-card"), root = document.documentElement.classList; if (!c || c.classList.contains("ms-spot")) return;
  const over = root.contains("ed-on") && (c.dataset.over === "1" || root.contains("ed-phone") || $("#ed")?.classList.contains("ed-folded"));
  const to = over ? msCardHost() : document.querySelector("#mg-viewer .mg-edit") || document.body;
  if (c.parentElement === to) return;
  const a = document.activeElement, mine = c.contains(a), sel = mine && a.tagName === "TEXTAREA" ? [a.selectionStart, a.selectionEnd] : null;
  to.appendChild(c);
  if (mine && root.contains("ed-on")) { a.focus({ preventScroll: true }); if (sel) a.setSelectionRange(...sel); }
  msCardSee(true); msBoxSee();
}
window.msCardHome = msCardHome; window.msCardSee = msCardSee;
/** A card stays with its page: while another page (or project) is shown it is away, with its words and its box, and it is back
 * when its page is shown again in ✎ Edit mode. A spot's card goes by itself (msSpotSync). */
function msCardTurn() {
  const c = $("#ms-card:not(.ms-spot)"), here = (at) => !!at && MG.job?.id === at.job && mgCur()?.name === at.page;
  // (a page or a project deleted meanwhile takes its card with it; a hidden page keeps it: shown again, the card is back)
  const there = ({ job, page }) => (MG.job?.id === job ? !MG.job.pages?.length || [...MG.job.pages, ...(MG.job.pages_hidden || [])].some((q) => q.name === page) : MG.jobs.some((j) => j.id === job));
  if (c && !here(MS.at)) {
    const cur = MS.cur?.page === MS.at?.page ? MS.cur : null, top = window.edCardBack?.(c);
    if (MS.at) MS.away.push({ card: c, box: MS.box, flag: MS.flag, cur, at: MS.at });
    c.remove(); MS.box = null; MS.flag = null; MS.at = null; if (cur) MS.cur = null;
    msRectClear(); window.edCard?.(false, top);
    if (typeof edBarDraw === "function") edBarDraw();
  }
  MS.away = MS.away.filter((x) => there(x.at));
  if ($("#ms-card") || !msHere()) return;
  const a = MS.away.filter((x) => here(x.at)).pop(); if (!a) return;
  if (MS.adding) msEndAdd();
  MS.away.splice(MS.away.indexOf(a), 1);
  MS.box = a.box; MS.flag = a.flag; MS.at = a.at; MS.cur = MS.cur || a.cur;
  if (a.card.dataset.over !== "1") window.edCard?.(true);
  msCardHost().appendChild(a.card); msCardHome(); msCardWhy(true);
  if (typeof edBarDraw === "function") edBarDraw();
  msCardSee(true); msBoxSee();
}
/** While a run has the project, Add would be refused: it is greyed, with the reason that stands beside 💾 Apply (the project's
 * state, and what to wait for). It lights up by itself when the run has ended, and a box that could not be read meanwhile is
 * read then. web/lines.js lnApplySet calls this whenever the project's state is drawn; `back`: the card has just come back
 * with its page (the run may have come and gone meanwhile). */
function msCardWhy(back = false) {
  const card = $("#ms-card:not(.ms-spot)"), w = $("#ms-why"), go = $("#ms-add-go"); if (!card || !w || !go) return;
  const run = typeof lnRunWhy === "function" ? lnRunWhy() : "", why = card.dataset.sent ? "" : run, was = !w.hidden;
  go.disabled = !!card.dataset.sent || !!why;
  // (what Add says: the card may have been away meanwhile)
  const said = go.textContent, mode = card.dataset.mode; go.textContent = ms(mode === "fix" ? "card.fix" : "card.add");
  if (inCloud() && mode !== "fix" && mgCur()) window.boxAddLabel?.($("#ms-add-go"), mgCur(), false);   // (with the price as it is now, box_cloud.js)
  if (go.textContent !== said) msCardSee();
  w.hidden = !why; w.textContent = why && `${mgStatusLine(MG.job, true)} · ${why}`;
  if (why) go.setAttribute("aria-describedby", "ms-why"); else go.removeAttribute("aria-describedby");
  if (why && card.dataset.refused) { delete card.dataset.refused; $("#ms-note").textContent = ""; }   // (the same, in the server's words)
  if (why && !was) msCardSee();
  if (!run && (was || back) && card.dataset.wait && !card.dataset.sent) msCardPrefill(card.dataset.mode);
}
window.msCardWhy = msCardWhy;
/** The box of the open card, on the page and in sight there (its page may have been made smaller for the card). */
function msBoxSee() { msBoxDraw(); const r = $("#ms-rect"); if (r && !MS.drag) window.edSee?.(r); }
function msCardOpen(mode) {
  const p = mgCur(), box = MS.box; if (!p || !box) return;
  msCardClose();
  MS.at = { job: MG.job.id, page: p.name };
  const card = document.createElement("div");
  card.id = "ms-card"; card.className = "ms-card"; card.setAttribute("role", "dialog");
  card.setAttribute("aria-modal", "false"); card.setAttribute("aria-labelledby", "ms-card-head");
  card.setAttribute("aria-describedby", "ms-card-box"); card.dataset.head = ms("card.head"); card.dataset.mode = mode;
  card.innerHTML = `<div class="ms-card-head"><b id="ms-card-head">${esc(ms(mode === "fix" ? "card.headFix" : "card.headAdd"))}</b>
      <button type="button" class="ghost sm ms-x" id="ms-cancel-x" title="${esc(ms("card.cancelTitle"))}" aria-label="${esc(ms("card.cancelTitle"))}">✕</button></div>
    <div class="ms-card-box" id="ms-card-box">${esc(ms("card.box", { x0: box[0], y0: box[1], x1: box[2], y1: box[3] }))}</div>
    <label class="ms-f"><span>${esc(ms("card.src"))}</span>
      <textarea id="ms-src" rows="2" maxlength="2000" title="${esc(ms("card.srcTitle"))}" placeholder="${esc(ms("card.srcPlace"))}"></textarea></label>
    <label class="ms-f"><span>${esc(ms("card.tr"))}</span>
      <textarea id="ms-tr" rows="2" maxlength="2000" title="${esc(ms("card.trTitle"))}" placeholder="${esc(ms("card.trPlace"))}"></textarea></label>
    <label class="inline ms-sfx" title="${esc(ms("card.sfxTitle"))}"><input type="checkbox" id="ms-sfx"> ${esc(ms("card.sfx"))}</label>
    <div class="ms-card-btns">
      <button type="button" class="primary sm" id="ms-add-go" title="${esc(ms(mode === "fix" ? "card.fixTitle" : "card.addTitle"))}">${esc(ms(mode === "fix" ? "card.fix" : "card.add"))}</button>
      <button type="button" class="ghost sm" id="ms-cancel">${esc(ms("card.cancel"))}</button></div>
    <div class="ms-card-note" id="ms-note" role="status" aria-live="polite"></div><div class="ms-card-note" id="ms-why" hidden></div>`;
  // the sheet goes over the page on a phone and beside it on a desk, so it is never off screen (web/missed.css); the fix
  // of a spot that is shown goes where the spot's card was, beside the page; so does every card on a phone in ✎ Edit mode
  // (docked at the window's bottom, reader.css; the lines there are a sheet moved off screen while it is closed)
  // On a desk the lines column opens for it (web/reader.js edCard) and goes back to how it was with it (msCardClose)
  if (mode === "fix" && MS.cur) card.dataset.over = "1"; else window.edCard?.(true);
  msCardHost().appendChild(card); msCardHome();
  $("#ms-cancel").onclick = msCardCancel;
  $("#ms-cancel-x").onclick = msCardCancel;
  $("#ms-add-go").onclick = msCardAdd;
  card.addEventListener("input", (e) => { if (e.target.tagName === "TEXTAREA") { card.dataset.typed = "1"; msCardHint(card); } });
  card.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && !e.shiftKey && e.target.tagName !== "BUTTON" && e.target.tagName !== "TEXTAREA") { e.preventDefault(); msCardAdd(); }
  });
  // Tab stays in the card while it is open (a modal-ish sheet over the page; Esc leaves it)
  card.addEventListener("keydown", (e) => {
    if (e.key !== "Tab") return;
    const f = [...card.querySelectorAll("textarea, input, button")].filter((x) => !x.disabled && x.getClientRects().length);
    if (!f.length) return;
    const i = f.indexOf(document.activeElement);
    if (e.shiftKey && (i <= 0)) { e.preventDefault(); f[f.length - 1].focus(); }
    else if (!e.shiftKey && (i === f.length - 1 || i === -1)) { e.preventDefault(); f[0].focus(); }
  });
  // a leftover flag's own text is already read: show it, and ask for the translation of that text (§C: "one click to fix")
  if (mode === "fix" && MS.flag) {
    $("#ms-src").value = MS.flag.text || "";
    $("#ms-sfx").checked = /^(sfx|sound)$/i.test(MS.flag.kind || "");
  }
  $("#ms-src").focus({ preventScroll: true });
  new MutationObserver(() => msCardSee()).observe($("#ms-note"), { childList: true });
  if (typeof edBarDraw === "function") edBarDraw();   // (a phone: the page's arrows leave the card, web/reader.js edArrows)
  msCardPrefill(mode); msCardWhy();
  msCardSee(true); msBoxSee();
}

/** The box is looked at (`"look": true`, a server with features.addbox_look: which letters are there to erase) and read, both at
 * once: neither waits for the other. The look is the longest part of adding a box, so it is made while the person reads the
 * card and types, and Add finds it done.
 *
 * The preview: the contract's `"dry": true` on addbox (PLAN §B, "Preview"): it changes neither the page nor its lines nor the
 * history. Two steps: the reading alone (`"only": "src"`) is shown as soon as it is there, then the translation of what was
 * read. It reads the page as it came, whatever the look finds: letters erased already still stand there. Nothing read and
 * nothing to erase: the card says so. Words read where letters stand that the look did not find: the server looks once more,
 * and Add says it when nothing could be erased. A person who types both never waits for a model to load.
 *
 * What is typed wins, always: an answer goes only into a field that is still empty, and a translation only beside the very
 * original it was made from. The fields can be used meanwhile, and Add sends whatever is in them.
 *   an error — said in the card, and the fields still take the user's own text (the feature never traps anyone behind a
 *              server that cannot read: they type it themselves and Add sends it).
 * A 404 means a server without the route (slices 1-2 not landed): the card says nothing and Add still works, because
 * empty fields on a real addbox make the server do the same work. */
async function msCardPrefill(mode) {
  const p = msCardPage(), box = MS.box, srcEl = $("#ms-src"), trEl = $("#ms-tr"), note = $("#ms-note");
  if (!p || !box || !srcEl || !trEl || !note) return;
  const card = $("#ms-card"), sfx = $("#ms-sfx"), jid = MG.job.id;   // (the box's own project: another may be open when its translation is asked for)
  for (const k of ["wait", "refused", "added", "letters", "hint"]) delete card.dataset[k];
  const ask = (more) => api(`/api/projects/${encodeURIComponent(jid)}/pages/${encodeURIComponent(p.name)}/addbox`, {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ box, ...more, ...(sfx.checked ? { kind: "sfx" } : {}) }) });
  // (a run has the project: nothing can be read on your own PC until it has ended, msCardWhy)
  if (!msCloud() && typeof lnRunWhy === "function" && lnRunWhy()) { note.textContent = ""; card.dataset.wait = "1"; return; }
  if (!msCloud() && typeof APP !== "undefined" && APP.info?.features?.addbox_look) {
    const look = () => { ask({ look: true }).catch(() => {}); };   // (its answer is the server's: Add takes it from there)
    sfx.onchange = look; look();   // (a sound effect is looked at another way: a project that keeps them as drawn erases nothing)
  }
  if (mode === "fix" && MS.flag?.text) { note.textContent = ""; return; }   // the check's own text is already there
  const src = () => srcEl.value.trim(), tr = () => trEl.value.trim();
  // the hosted service has no preview (a task's answer comes back only as the sealed project, and a preview writes
  // nothing): the card says that Add reads and translates what is left blank, and asks nothing
  if (msCloud() || tr() || src() && src() !== card.dataset.read) { msCardHint(card, true); return; }
  note.textContent = ms("card.reading");
  card.classList.add("ms-busy");
  // (is there nothing more to say: the card was closed, or Add was pressed meanwhile; the card says that now, a failure too)
  const past = () => !msLive(card) || card.dataset.added === "1";
  try {
    if (!src()) {
      const got = await ask({ dry: true, only: "src" }), read = String(got?.src || "").trim();
      if (past()) return;
      if (!src() && read) srcEl.value = card.dataset.read = read;
      if (!read && !src() && !tr()) {
        if (got?.letters === false) card.dataset.letters = "no";
        note.textContent = ms(got?.letters === false ? "card.noLetters" : "card.readFailed");
        return;
      }
      // (a server that knows no single reading has translated it as well)
      if (got?.tr && src() === read && !tr()) trEl.value = got.tr;
      if (tr() || src() !== read) { msCardHint(card, true); return; }
    }
    const of = src(), got = await ask({ dry: true, src: of });
    if (past()) return;
    if (got?.tr && !tr() && src() === of) trEl.value = got.tr;
    if (tr() || src() !== of) msCardHint(card, true); else note.textContent = ms("card.readFailed");
  } catch (e) {
    if (past()) return;
    // 409: a run took the project meanwhile, or the page waits for its new lines. Add would be refused as well: the server's
    // reason is said, and the box is read when the run has ended
    if (e?.status === 409) { card.dataset.refused = card.dataset.wait = "1"; note.textContent = e.message; msCardWhy(); return; }
    // 404: no such route yet (the server reads it on Add instead). Anything else: said, and the user can type.
    if (e?.status === 404) msCardHint(card, true); else note.textContent = ms("card.readFailed");
  } finally {
    card.classList.remove("ms-busy");
  }
}
/** The card says what Add does with a field that is left empty, as long as there is something for it to do: a translation that is
 * typed is taken as it is. `on`: from now on (typing in the card asks again, msCardOpen). */
function msCardHint(card, on = false) {
  if (on) card.dataset.hint = "1";
  if (card.dataset.hint) card.querySelector("#ms-note").textContent = card.querySelector("#ms-tr").value.trim() ? "" : ms("card.willRead");
}

/** Add: POST …/addbox with what the card holds (PLAN §B). One history step on the page; the page is lettered again when
 * the server says it queued one. */
async function msCardAdd() {
  const p = msCardPage(), box = MS.box, srcEl = $("#ms-src"), trEl = $("#ms-tr");
  if (!p || !box || !srcEl || !trEl) return;
  const src = srcEl.value.trim(), tr = trEl.value.trim();
  const note = $("#ms-note");
  // The final fields go as they are: the preview (dry) filled them, the user may have typed over them, and whatever is in
  // them now is what the user accepted. An empty field is still not an error — the contract reads / translates only what is
  // missing (PLAN §B), so a server whose preview was refused still gets the box and does the work on Add.
  if (src.length > 2000 || tr.length > 2000) { note.textContent = ms("card.tooLong", { n: 2000 }); return; }
  const go = $("#ms-add-go"); if (go.disabled) return;
  const card = $("#ms-card"), jid = MG.job.id;
  card.dataset.added = card.dataset.sent = "1"; delete card.dataset.refused; delete card.dataset.hint; note.textContent = ms("card.busy"); msCardWhy();
  if (msCloud()) return msCardAddCloud(p, box, src, tr, note);
  const had = new Set((p.units || []).map((u) => u.id));   // (✎ Edit mode marks the new line: reader.js edAdded)
  try {
    const r = await postJSON(`/api/projects/${encodeURIComponent(MG.job.id)}/pages/${encodeURIComponent(p.name)}/addbox`,
      { box, ...(src ? { src } : {}), ...(tr ? { tr } : {}), ...($("#ms-sfx")?.checked ? { kind: "sfx" } : {}) });
    const told = card.dataset.letters === "no";   // (the card said already that there were no letters)
    msCardSent(card);
    if (MG.job?.id !== jid) return;   // (another project is open by now)
    msLeftCovered(p.name, box);
    const edit = !!window.edOn?.() && mgCur()?.name === p.name;
    // (its page is not shown any more, or ✎ Edit mode is closed: said here, not by the note on the page)
    if (!edit || r?.queued) toast(r?.queued ? tLater(tNow, "toast.queuedOne", { n: 1 }) : typeof rdW === "function" && r?.unit != null ? () => rdW("added", { n: r.unit }) : tLater(ms, "card.addedLeft"), false, 6000);
    // the page's own list and picture follow: the new line is a normal unit, so the lettering / the lines are as usual
    await mgOpen(MG.job.id, true);
    if (edit) window.edAdded?.(had);
    if (r?.letters === false && !told) toast(tLater(ms, "card.noLetters"), false, 8000);
    // (its check is still to come: the other spots stay until the answer is in)
    if (!MG.job?.pages?.some((q) => q.name === p.name && q.left_pending)) msLeftForget(p.name);
  } catch (e) {
    delete card.dataset.sent; if (e?.status === 409) card.dataset.refused = "1";
    // 409 busy / history_locked / stale have the app's own words already (api() builds them); a 404 is a server without
    // the route yet (slice 2 not landed) and says so plainly; anything else is the server's own sentence
    msCardSay(card, note, e?.status === 404 ? ms("card.noRoute")
      : inCloud() && typeof cryptText === "function" ? cryptText(e) : (e.message || ms("card.addFailed")));
  }
}
/** An Add was answered: its own card goes (closed by hand already, or another box's card open by now: that one stays). */
function msCardSent(card) {
  MS.away = MS.away.filter((a) => a.card !== card);
  if ($("#ms-card") !== card) return;
  msCardClose(); MS.box = null; MS.flag = null; MS.cur = null; msControls();
}
/** What went wrong with an Add: in its card, and as a toast when that card is not in sight (gone, or away with its page). */
function msCardSay(card, note, text) { note.textContent = text; if ($("#ms-card") === card) msCardWhy(); else toast(text, true); }

/* hosted */
/** Add on the hosted service: one edit task sealed to the GPU job (cloud.js cloudTask), {page, addbox: {box, src?, tr?,
 * kind?}}; the Worker sees an edit and nothing of it. The box shows as sent on the page until a detail with a higher rev
 * has it (lines.js mgSentSync, msSentDraw); a task that failed or was refused says so in a toast of its own (msBackText).
 * Free like every edit (list v 1; under v 2 a page already lettered is a fix, see A fix): one of the day's tasks, no pages held (CONTRACT §5.2). */
/* /hosted */
async function msCardAddCloud(p, box, src, tr, note) {
  const fields = { page: p.name, addbox: { box, ...(src ? { src } : {}), ...(tr ? { tr } : {}), ...($("#ms-sfx")?.checked ? { kind: "sfx" } : {}) } };
  const card = $("#ms-card"), job = MG.job;
  try {
    await cloudTask(job.id, "edit", fields);
  } catch (e) {
    delete card.dataset.sent; msCardWhy();
    if (!e.stale) msCardSay(card, note, typeof cryptText === "function" ? cryptText(e) : (e.message || ms("card.addFailed")));
    return;
  }
  mgSentAdd(job, p, fields);   // shown as sent until the GPU job lettered it (mgSentSync)
  msCardSent(card);
  if (MG.job?.id !== job.id) return;   // (another project is open by now)
  toast(tLater(ms, "card.sent"), false, 6000);
  try { await mgOpen(MG.job.id, true); await mgLoad(); mgOpen(MG.job.id, true); } catch (e) { /* the poll follows the task */ }
}

/** A sent box is a line now (lines.js mgSentSync): no letters were found in it, so nothing was erased under it. It is said once,
 * as on your own PC. */
function msArrived(j, s) {
  const u = (j.pages?.find((p) => p.name === s.page)?.units || []).find((x) => x.hand && x.no_letters && !s.had.includes(x.id));
  if (u) toast(tLater(ms, "card.noLetters"), false, 8000);
}

/** The words of a sent box that did not come back (lines.js mgSentSync): `code` = the project's error code of the failed
 * edit, "no_news" when nothing came of it in time, "" when it was refused before anything changed. */
function msBackText(page, code) {
  return code === "addbox_text" ? ms("box.backText", { page }) : ms("box.back", { page, code: code || "unchanged" });
}
window.msBackText = msBackText;

/** The boxes sent from this page and not lettered yet (MG_SENT entries with `addbox`): dashed boxes where they go. */
function msSentDraw() {
  const p = mgCur(), layer = $("#ms-sent");
  const sent = p && MG.job && typeof MG_SENT !== "undefined"
    ? [...MG_SENT.values()].filter((s) => s.job === MG.job.id && s.page === p.name && s.body?.addbox) : [];
  if (!sent.length) { layer?.remove(); return; }
  let l = layer;
  const wrap = document.querySelector("#mg-stage .mg-tr .mg-imgwrap") || document.querySelector("#mg-stage .mg-imgwrap") || $("#mg-stage");
  if (!l || l.parentElement !== wrap) { l?.remove(); l = document.createElement("div"); l.id = "ms-sent"; l.className = "ms-flags"; wrap?.appendChild(l); }
  l.innerHTML = sent.map(() => `<div class="ms-sent" role="img" aria-label="${esc(ms("card.busy"))}" title="${esc(ms("card.busy"))}"></div>`).join("");
  l.querySelectorAll(".ms-sent").forEach((el, i) => {
    const b = sent[i].body.addbox.box;
    el.style.left = (b[0] / p.w) * 100 + "%"; el.style.top = (b[1] / p.h) * 100 + "%";
    el.style.width = ((b[2] - b[0]) / p.w) * 100 + "%"; el.style.height = ((b[3] - b[1]) / p.h) * 100 + "%";
  });
}

function msCardCancel() { MS.box = null; MS.flag = null; MS.cur = null; msCardClose(); msFlagsDraw(); msCardCloseFocus(); msCardTurn(); }
function msCardClose() {
  const c = $("#ms-card"), line = !!c && !!document.activeElement?.matches?.("#mg-units textarea"), top = c && !line ? window.edCardBack?.(c) : null;
  // (somebody types in a line meanwhile, its Add was on its way: the list stays where it is, and open)
  if (line && ED.card && !edPhone() && !edSizes(MG.view, rdFitNow()).col) ED.lhand = "open";
  c?.remove(); MS.at = null; msRectClear();
  window.edCard?.(false, top);
  if (c && typeof edBarDraw === "function") edBarDraw();
}
/** Esc / Cancel: the keyboard goes back to the button it came from (a card that vanishes leaves it nowhere). */
function msCardCloseFocus() { const b = $("#ms-add"); if (b && b.getClientRects().length) b.focus({ preventScroll: true }); }

// ---------------------------------------------------------------- the leftover spots
/** The project's source language by name ("may still be in Japanese"), in the page's language. */
const msSrcName = () => (typeof langName === "function" && typeof mgSrc === "function" ? langName(mgSrc()) : "");
const msReduced = () => !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
/** A spot's box as four whole page pixels, x0 < x1, y0 < y1; null for anything else. */
function msBoxOf(f) {
  const b = Array.isArray(f?.box) ? f.box.map(Number) : null;
  return b && b.length === 4 && b.every(Number.isFinite) && b[0] < b[2] && b[1] < b[3] ? b : null;
}
function msIou(a, b) {
  const w = Math.min(a[2], b[2]) - Math.max(a[0], b[0]), h = Math.min(a[3], b[3]) - Math.max(a[1], b[1]);
  if (w <= 0 || h <= 0) return 0;
  const inter = w * h;
  return inter / ((a[2] - a[0]) * (a[3] - a[1]) + (b[2] - b[0]) * (b[3] - b[1]) - inter);
}
const msSameBox = (a, b) => !!a && !!b && a.every((v, i) => v === b[i]);
/** Can "Not a miss" be kept? Only in the open project's marked-lines set (web/marks.js MK), once it is loaded; a server
 * without marked lines (MK.off) has nowhere to keep it, and the button is not shown. */
const msOkStore = () => typeof MK !== "undefined" && typeof mkDo === "function" && !!MG.job && MK.id === MG.job.id && !!MK.set && MK.off !== MK.id;
/** The page's "Not a miss" boxes (the set's `ok`, transapp/marks.py). */
function msOkBoxes(page) {
  if (typeof MK === "undefined" || !MG.job || MK.id !== MG.job.id) return [];
  const ok = MK.set?.pages?.[page]?.ok;
  return Array.isArray(ok) ? ok.filter((b) => Array.isArray(b) && b.length === 4) : [];
}
/** A page's spots: the check's pieces with a box, less the ones called "Not a miss" (IoU >= 0.5 with a kept box, so a
 * page lettered again keeps them away too). A page whose answer is missing, failed or has no route has none. */
function msPageSpots(p) {
  const rec = p && MS.left.get(p.name);
  if (!rec || MS.noRoute.has(p.name) || MS.failed.has(p.name)) return [];
  const ok = msOkBoxes(p.name);
  return rec.left.filter((f) => { const b = msBoxOf(f); return b && !ok.some((k) => msIou(b, k.map(Number)) >= 0.5); });
}
/** Every spot of the project, page after page in the project's order, top to bottom on a page: [{p, i, f}]. */
function msSpots() {
  const pages = Array.isArray(MG.job?.pages) ? MG.job.pages : [];
  const out = [];
  pages.forEach((p, i) => { for (const f of msPageSpots(p)) out.push({ p, i, f }); });
  return out;
}
const msSpotAt = (spots, c) => (c ? spots.findIndex((s) => s.p.name === c.page && msSameBox(msBoxOf(s.f), c.box)) : -1);

/** The head line: "{n} spots may still be in <language> · Show the first", under the project's state; nothing when there
 * is no spot. It replaces the page badge and the ⋯ count of before (one place, one wording). */
function msHeadRender() {
  const anchor = $("#mg-state");
  let el = $("#ms-head");
  const n = MG.job && msOn() ? msSpots().length : 0;
  if (!n || !anchor) { el?.remove(); return; }
  if (!el || el.previousElementSibling !== anchor) {
    el?.remove();
    el = document.createElement("div"); el.id = "ms-head"; el.className = "ms-head"; anchor.after(el);
  }
  const lang = msSrcName(), sig = JSON.stringify([n, lang, msLang()]);
  if (el.dataset.sig === sig) return;   // (redrawn only when it changed: a keyboard user's focus on Show stays)
  el.dataset.sig = sig;
  el.innerHTML = `${MS_ICO}<span class="ms-head-n">${esc(msn("left.head", n, { lang }))}</span><span class="ms-dot" aria-hidden="true">·</span>`
    + `<button type="button" class="link ms-show" id="ms-show" title="${esc(ms("left.showTitle"))}">${esc(ms("left.show"))}</button>`;
  $("#ms-show").onclick = () => msShow(0);
}

/** The page's chip beside its page number: "{n} spots on this page · Show" ("{n} spots · Show" on a phone, missed.css),
 * so the project page itself says it has spots (✎ Edit mode lists them among the lines). Show = the page's first
 * spot (msShow). The same count as the head's (msPageSpots), so the two never disagree; nothing when the page has none. */
function msChipRender() {
  const turn = $("#mg-viewer .mg-bar .rd-turn"), p = mgCur();
  let el = $("#ms-chip");
  const n = p && MG.job && msOn() ? msPageSpots(p).length : 0;
  if (!n || !turn) { el?.remove(); return; }
  if (!el || el.previousElementSibling !== turn) {
    el?.remove();
    el = document.createElement("span"); el.id = "ms-chip"; el.className = "ms-chip"; turn.after(el);
  }
  const sig = JSON.stringify([p.name, n, msLang()]);
  if (el.dataset.sig === sig) return;   // (redrawn only when it changed: a keyboard user's focus on Show stays)
  el.dataset.sig = sig;
  el.innerHTML = `${MS_ICO}<span class="ms-chip-long">${esc(msn("left.page", n))}</span>`
    + `<span class="ms-chip-short">${esc(msn("left.pageShort", n))}</span><span class="ms-dot" aria-hidden="true">·</span>`
    + `<button type="button" class="link ms-show" id="ms-chip-show" title="${esc(ms("left.pageShowTitle"))}">${esc(ms("left.pageShow"))}</button>`;
  $("#ms-chip-show").onclick = () => {
    const q = mgCur(), k = q ? msSpots().findIndex((s) => s.p.name === q.name) : -1;
    if (k >= 0) msShow(k);
  };
}

/** The spots of the open page over the picture (the translated one, where the letters still stand), in ✎ Edit mode: each a
 * button that shows its card. The spot shown flashes for MS_PULSE_MS (a steady thick outline with reduced motion), then
 * keeps a steady outline while it is chosen. */
function msFlagsDraw() {
  const p = mgCur(), layer = $("#ms-flags");
  const list = p && msOn() && MG.boxes ? msPageSpots(p) : [];   // only in ✎ Edit mode (reader.js rdEditSet): an edit affordance
  const wrap = document.querySelector("#mg-stage .mg-tr .mg-imgwrap") || document.querySelector("#mg-stage .mg-imgwrap");
  if (!list.length || !wrap || !p.w || !p.h) { layer?.remove(); return; }
  let l = layer;
  if (!l || l.parentElement !== wrap) { l?.remove(); l = document.createElement("div"); l.id = "ms-flags"; l.className = "ms-flags"; wrap.appendChild(l); }
  const cur = MS.cur && MS.cur.page === p.name ? MS.cur : null, lang = msSrcName();
  const sig = JSON.stringify([p.name, p.w, p.h, list.map((f) => [msBoxOf(f), f.text]), cur && cur.box, cur && cur.t, lang, msLang()]);
  if (l.dataset.sig === sig) return;   // (unchanged: a flash under way is not started again)
  l.dataset.sig = sig;
  l.innerHTML = list.map((f, i) => {
    const label = ms("spot.title", { lang, text: String(f.text || "").trim() || ms("spot.noText") });
    return `<button type="button" class="ms-flag" data-ms-flag="${i}" title="${esc(label)}" aria-label="${esc(label)}"></button>`;
  }).join("");
  l.querySelectorAll("[data-ms-flag]").forEach((el) => {
    const b = msBoxOf(list[+el.dataset.msFlag]);
    el.style.left = (b[0] / p.w) * 100 + "%"; el.style.top = (b[1] / p.h) * 100 + "%";
    el.style.width = ((b[2] - b[0]) / p.w) * 100 + "%"; el.style.height = ((b[3] - b[1]) / p.h) * 100 + "%";
    if (cur && msSameBox(cur.box, b)) {
      el.classList.add("ms-cur"); el.setAttribute("aria-current", "true");
      const age = Date.now() - cur.t;
      // the flash goes on from where it was when the layer is drawn again (a render in the middle of it)
      if (age < MS_PULSE_MS && !msReduced()) { el.classList.add("ms-pulse"); el.style.animationDelay = `-${Math.max(0, age)}ms`; }
    }
    el.onclick = () => { const k = msSpotAt(msSpots(), { page: p.name, box: b }); if (k >= 0) msShow(k); };
  });
}

/** Show spot k of the project (Show the first, a spot's click, ‹ ›): open its page in ✎ Edit mode, scroll the spot into view,
 * flash its outline and open its card. A page with unsaved changes asks first (projects.js mgGo); kept = nothing moves. */
function msShow(k) {
  const spots = msSpots();
  if (!spots.length) { msSpotEnd(); return; }
  const s = spots[Math.max(0, Math.min(spots.length - 1, k))];
  if (MG.page !== s.i) {
    // (the page's question first: once it is answered and the page is turned, this spot, if it is still there)
    const at = { page: s.p.name, box: msBoxOf(s.f) };
    mgGo(s.i - MG.page, () => { const n = msSpotAt(msSpots(), at); if (n >= 0) msShow(n); });
    if (MG.page !== s.i) return;
  }
  if (MS.adding) msEndAdd();
  MS.cur = { page: s.p.name, box: msBoxOf(s.f), f: s.f, t: Date.now() };
  if (!MG.boxes && typeof rdEditSet === "function") rdEditSet(true);   // Edit turns on by itself
  if (typeof mgToViewer === "function") mgToViewer();
  msLeftPaint();
  msSpotCard();
  msScrollTo();
}
window.msShow = msShow;
/** The spot shown, into view (centred, on a phone in what its card leaves free); once its picture is there, as its place is a
 * share of the picture's size. */
function msScrollTo() {
  const go = () => {
    const f = $("#ms-flags .ms-flag.ms-cur"); if (!f) return;
    msSpotAside(f);
    if (document.documentElement.classList.contains("ed-phone")) { window.edSee?.(f); return; }
    f.scrollIntoView({ block: "center", inline: "nearest", behavior: msReduced() ? "auto" : "smooth" });
  };
  const img = $("#ms-flags")?.parentElement?.querySelector("img");
  if (img && !img.complete) img.addEventListener("load", () => requestAnimationFrame(go), { once: true });
  else requestAnimationFrame(go);
}
/** On a desk a spot's card stands over the page area's right side; where its own spot comes to lie under it there (`f`: its
 * outline, before the page is scrolled to it), it stands at the left. */
function msSpotAside(f) {
  const c = $("#ms-card.ms-spot"), pa = $("#ed-page"), root = document.documentElement.classList; if (!c || !pa) return;
  c.style.left = c.style.right = "";
  if (!f || !root.contains("ed-on") || root.contains("ed-phone")) return;
  const r = f.getBoundingClientRect(), a = pa.getBoundingClientRect(), b = c.getBoundingClientRect();
  const to = Math.max(0, Math.min(pa.scrollHeight - pa.clientHeight, pa.scrollTop + (r.top + r.bottom - a.top - a.bottom) / 2)), dy = pa.scrollTop - to;
  const left = a.left + 12, under = (x) => r.left < x + b.width && r.right > x && r.top + dy < b.bottom && r.bottom + dy > b.top;
  if (under(b.left) && !under(left)) { c.style.left = left + "px"; c.style.right = "auto"; }
}
/** No spot left: the card and the outline go. */
function msSpotEnd() { MS.cur = null; if ($("#ms-card.ms-spot")) msCardClose(); msLeftPaint(); }
/** Where a spot's card goes: beside the page (as the line card, #rd-card), a sheet over the page on a phone (missed.css). */
const msCardHost = () => $("#rd-body") || document.querySelector("#mg-viewer .mg-edit") || document.body;

/** The spot's card: what was read and what it looks like, Fix it (today's fix: read, translate and letter it as a text
 * box; on the hosted service the box rule asks its price first, as for + Text box), Not a miss, and "1 of N ‹ ›". */
function msSpotCard() {
  const c = MS.cur, spots = msSpots(), k = msSpotAt(spots, c);
  if (k < 0) { msSpotEnd(); return; }
  msCardClose();
  if (typeof rdCardClose === "function" && !$("#rd-card")?.hidden) rdCardClose(false);   // one card beside the page
  const lang = msSrcName(), text = String(c.f.text || "").trim(), src = typeof mgSrc === "function" ? mgSrc() : "";
  const kind = ["sfx", "bubble", "text"].includes(c.f.kind) ? c.f.kind : "";
  const card = document.createElement("div");
  card.id = "ms-card"; card.className = "ms-card ms-spot"; card.setAttribute("role", "dialog");
  card.setAttribute("aria-modal", "false"); card.setAttribute("aria-labelledby", "ms-card-head");
  card.innerHTML = `<div class="ms-card-head"><b id="ms-card-head" tabindex="-1">${esc(ms("spot.head", { lang }))}</b>
      <button type="button" class="ghost sm ms-x" id="ms-cancel-x" title="${esc(ms("card.cancelTitle"))}" aria-label="${esc(ms("card.cancelTitle"))}">✕</button></div>
    <div class="ms-found"${text && /^[a-z]{2,3}$/.test(src) ? ` lang="${esc(src)}"` : ""}>${esc(text || ms("spot.noText"))}</div>
    ${kind ? `<div class="ms-kind">${esc(ms("spot.kind." + kind))}</div>` : ""}
    <div class="ms-card-btns">
      <button type="button" class="primary sm" id="ms-fix" title="${esc(ms("spot.fixTitle"))}">${esc(ms("spot.fix"))}</button>
      ${msOkStore() ? `<button type="button" class="ghost sm" id="ms-ok" title="${esc(ms("spot.okTitle"))}">${esc(ms("spot.ok"))}</button>` : ""}</div>
    <div class="ms-step">
      <button type="button" class="ghost sm ms-ic" id="ms-prev" title="${esc(ms("spot.prev"))}" aria-label="${esc(ms("spot.prev"))}">‹</button>
      <span id="ms-of" aria-live="polite"></span>
      <button type="button" class="ghost sm ms-ic" id="ms-next" title="${esc(ms("spot.next"))}" aria-label="${esc(ms("spot.next"))}">›</button></div>
    <div class="ms-card-note" id="ms-note" role="status" aria-live="polite"></div>`;
  msCardHost().appendChild(card);
  msTrapTab(card);
  $("#ms-cancel-x").onclick = msCardCancel;
  $("#ms-fix").onclick = () => { MS.box = c.box.slice(); MS.flag = c.f; msCardOpen("fix"); };
  if ($("#ms-ok")) $("#ms-ok").onclick = msNotAMiss;
  $("#ms-prev").onclick = () => msShow(msSpotAt(msSpots(), MS.cur) - 1);
  $("#ms-next").onclick = () => msShow(msSpotAt(msSpots(), MS.cur) + 1);
  msSpotSync();
  $("#ms-card-head").focus({ preventScroll: true });
}
/** The open spot card follows the spots: its "i of N" and ‹ ›; it closes when its spot is gone (fixed, "Not a miss" on
 * another device), when its page is no longer shown, or when Edit is turned off. */
function msSpotSync() {
  const card = $("#ms-card.ms-spot");
  if (!card) return;
  const spots = msSpots(), k = msSpotAt(spots, MS.cur);
  if (k < 0 || !MG.boxes || mgCur()?.name !== MS.cur.page) { MS.cur = null; card.remove(); msFlagsDraw(); return; }
  $("#ms-of").textContent = ms("spot.of", { i: k + 1, n: spots.length });
  $("#ms-prev").disabled = k === 0;
  $("#ms-next").disabled = k === spots.length - 1;
}
/** Not a miss: the spot's box goes into the project's marked-lines set (op left_ok), so it is not shown or counted again,
 * on any device; the next spot is shown. A write that failed is said by the marked lines (a toast) and the spot stays. */
async function msNotAMiss() {
  const c = MS.cur, btn = $("#ms-ok");
  if (!c || !btn || btn.disabled || !msOkStore()) return;
  const k = msSpotAt(msSpots(), c);
  btn.disabled = true;
  await mkDo([{ op: "left_ok", page: c.page, box: c.box }]);
  if (msSpotAt(msSpots(), c) >= 0) { if (btn.isConnected) btn.disabled = false; return; }
  msUndoToast(c);
  const rest = msSpots();
  if (!rest.length) { msSpotEnd(); msCardCloseFocus(); return; }
  msShow(Math.min(Math.max(0, k), rest.length - 1));
}
/** "Not counted again." with Undo (a mis-tap is taken back): the toast stays MS_UNDO_MS, longer while the pointer or the
 * focus is on it. Undo takes the box out of the marked-lines set again (op left_ok_undo) and shows the spot. */
const MS_UNDO_MS = 8000;
function msUndoToast(c) {
  const box = $("#toast"); if (!box) { toast(tLater(ms, "spot.okDone"), false, 4000); return; }
  let q = box.querySelector("#toast-say");
  if (!q) { q = document.createElement("section"); q.id = "toast-say"; q.setAttribute("role", "status"); q.setAttribute("aria-live", "polite"); box.prepend(q); }
  box.querySelector(".ms-undo")?.remove();   // (one at a time: the last "Not a miss" is the one Undo takes back)
  const d = document.createElement("div");
  d.className = "ms-undo";
  d.innerHTML = `<span>${esc(ms("spot.okDone"))}</span><button type="button" class="ms-undo-btn" title="${esc(ms("spot.okUndoTitle"))}">${esc(ms("spot.okUndo"))}</button>`;
  q.appendChild(d);
  let timer = 0, held = false;
  const later = (t) => { clearTimeout(timer); timer = setTimeout(() => { if (!held) d.remove(); }, t); };
  const hold = (on) => { held = on; if (!on) later(3000); };
  d.addEventListener("pointerenter", () => hold(true)); d.addEventListener("pointerleave", () => hold(false));
  d.addEventListener("focusin", () => hold(true)); d.addEventListener("focusout", () => hold(false));
  later(MS_UNDO_MS);
  const b = d.querySelector("button"), jid = MG.job?.id;
  b.addEventListener("keydown", (e) => {   // (Undo is the last stop of an open card's Tab cycle, msTrapTab)
    const card = $("#ms-card"); if (e.key !== "Tab" || !card) return;
    const f = msTabStops(card); if (!f.length) return;
    e.preventDefault(); (e.shiftKey ? f[f.length - 1] : f[0]).focus();
  });
  b.onclick = async () => {
    if (MG.job?.id !== jid) { clearTimeout(timer); d.remove(); return; }   // (another project is open now: nothing to take back here)
    if (b.disabled || !msOkStore()) return;
    b.disabled = true;
    await mkDo([{ op: "left_ok_undo", page: c.page, box: c.box }]);
    const k = msSpotAt(msSpots(), c);
    if (k < 0) { b.disabled = false; return; }   // (the write failed: the marked lines said so; Undo stays)
    clearTimeout(timer); d.remove();
    toast(tLater(ms, "spot.okBack"), false, 3000);
    msShow(k);
  };
}
/** A card's controls in Tab order (enabled, shown). */
function msTabStops(card) {
  return [...card.querySelectorAll("textarea, input, button")].filter((x) => !x.disabled && x.getClientRects().length);
}
/** The toast's Undo after "Not a miss", while it is there and can be pressed (msUndoToast). */
function msUndoStop() {
  const u = $("#toast .ms-undo .ms-undo-btn");
  return u && !u.disabled && u.getClientRects().length ? u : null;
}
/** Focus back into the open card: its head when it takes focus (a spot's card), else its first control. */
function msCardRefocus() {
  const card = $("#ms-card"); if (!card) return;
  (card.querySelector("#ms-card-head[tabindex]") || msTabStops(card)[0])?.focus({ preventScroll: true });
}
/** Tab stays in a card while it is open (a modal-ish sheet over the page; Esc leaves it). The toast's Undo, while it is
 * there, is the cycle's last stop, so a keyboard can take a "Not a miss" back while the next spot's card is open; Tab,
 * Shift+Tab and Esc on it come back to the card (msUndoToast, msWireEsc). */
function msTrapTab(card) {
  card.addEventListener("keydown", (e) => {
    if (e.key !== "Tab") return;
    const f = msTabStops(card);
    if (!f.length) return;
    const i = f.indexOf(document.activeElement), u = msUndoStop();
    if (e.shiftKey && (i <= 0)) { e.preventDefault(); (u || f[f.length - 1]).focus(); }
    else if (!e.shiftKey && (i === f.length - 1 || i === -1)) { e.preventDefault(); (i === -1 || !u ? f[0] : u).focus(); }
  });
}
/** The head line, the spots on the page and the open spot card, as the answers and the marked-lines set now stand. */
function msLeftPaint() {
  try { msHeadRender(); msChipRender(); msFlagsDraw(); msSpotSync(); window.edSpots?.(); } catch (e) { /* the viewer is not drawn yet */ }
}

/** The page's leftover boxes: asked once per page and page version, kept in MS.left. A 404 is a server without the check
 * yet (slices 1 and 2 not landed) and is remembered quietly; any other failure is not asked again for that version. */
async function msLoadLeft(p = mgCur()) {
  if (!p || !MG.job || MS.asking.has(p.name)) return;
  const rec = MS.left.get(p.name);
  const rev = Number(p.left_rev ?? p.v ?? 0);
  if (p.left_pending) return;   // its check is still to come (msWait): the spots from before stay until then
  if (msCloud()) {
    // the hosted service: the GPU job's answer is in the sealed detail (`left_list`, at most 30 pieces a page; a piece
    // whose text was too long carries none, and its card then reads the box), so there is no request and nothing new
    // for the Worker to see. No list (a GPU job without it, the feature off): no spot, as no route. A Japanese page's list
    // without `left_v` 3 is of the days when the check named our own letters (transapp/leftover.py misread): none of it.
    const old = MG.job.options?.src === "ja" && !(Number(p.left_v) >= 3);
    const list = msOn() && !old && Array.isArray(p.left_list) ? p.left_list : null;
    MS.left.set(p.name, { rev, left: list || [] });
    if (list) MS.noRoute.delete(p.name); else MS.noRoute.add(p.name);
    MS.failed.delete(p.name);
    return;
  }
  if (rec && rec.rev === rev) return;
  if (!(Number(p.left) > 0) && !MS.left.has(p.name)) return;
  if (MS.failed.has(p.name) && MS.failRev.get(p.name) === rev) return;   // (failed for this version: not asked on every render)
  MS.asking.add(p.name);
  const job = MG.job.id;
  try {
    const r = await api(`/api/projects/${encodeURIComponent(job)}/pages/${encodeURIComponent(p.name)}/left`);
    if (MG.job?.id !== job) return;
    MS.left.set(p.name, { rev, left: Array.isArray(r?.left) ? r.left : [] });
    MS.failed.delete(p.name); MS.failRev.delete(p.name);
  } catch (e) {
    if (MG.job?.id !== job) return;
    // A 404 with the contract's own code is a real answer: this page is not in the project (no_page) or the project is
    // gone (no_project) — a page that is being shown is neither, so in practice this means the server has no such route
    // yet (slices 1-2 not landed). Anything else — a 500, a broken body — is "could not check", kept apart from "no
    // route": both are shown as nothing rather than as a false count, but only a no-route server is remembered as such.
    if (e?.status === 404) { MS.noRoute.add(p.name); MS.left.set(p.name, { rev, left: [] }); }
    else { MS.failed.add(p.name); MS.failRev.set(p.name, rev); }
  } finally { MS.asking.delete(p.name); }
  msLeftPaint();
}
/** Every page's answer that can hold a spot (the head line counts the whole project, ‹ › walks it): the pages with
 * `left > 0` on your own PC, every page's sealed list on the hosted service. Another project opened: forget the last. */
function msLoadAll() {
  const id = MG.job?.id ?? null;
  if (MS.job !== id) { MS.job = id; msLeftForget(); MS.failed.clear(); MS.failRev.clear(); MS.cur = null; }
  if (!MG.job || !msOn()) return;
  for (const p of MG.job.pages || []) if (msCloud() || Number(p.left) > 0 || MS.left.has(p.name)) msLoadLeft(p);
  msWait();
}
/** On your own PC an Apply, ↶ ↷ and + Text box answer before the page's check has run (the detail's `left_pending`). While a
 * page of the open project waits for it, its answer is asked for: the shown page first, one page at a time, every 2 s for a
 * minute, then every 10 s (a check waits for a translation's work on the graphics card). Only the spots are drawn again, so
 * an open line, a selection and unsaved edits stay as they are. */
const MS_WAIT_MS = 2000, MS_WAIT_LONG_MS = 10000;
function msWait() {
  const next = () => {
    const cur = mgCur();
    return cur?.left_pending ? cur : (MG.job?.pages || []).find((p) => p.left_pending);
  };
  if (MS.wait || msCloud() || !msOn() || !next()) return;
  MS.wait = setTimeout(async () => {
    const p = document.hidden ? null : next(), job = MG.job?.id;
    if (p) {
      MS.waited++;
      try {
        const r = await api(`/api/projects/${encodeURIComponent(job)}/pages/${encodeURIComponent(p.name)}/left`);
        // (another project, or a page lettered again meanwhile: a new detail, whose own page says what it waits for)
        if (MG.job?.id === job && MG.job.pages.includes(p) && !r?.pending) {
          const left = Array.isArray(r?.left) ? r.left : [];
          p.left_pending = false; p.left_rev = Number(r?.rev) || 0; p.left = left.length;
          MS.left.set(p.name, { rev: p.left_rev, left });
          MS.failed.delete(p.name); MS.failRev.delete(p.name); MS.waited = 0;
          msLeftPaint();
        }
      } catch (e) {
        if (e?.status === 404 && MG.job?.id === job) p.left_pending = false;   // the page or the project is gone
      }
    }
    MS.wait = null; msWait();
  }, MS.waited < 30 ? MS_WAIT_MS : MS_WAIT_LONG_MS);
}
/** A text box was just added here: the spots under it go at once (they are dealt with), before the page's new check. */
function msLeftCovered(name, box) {
  const rec = MS.left.get(name), a = msBoxOf({ box }); if (!rec || !a) return;
  const over = (b) => Math.max(0, Math.min(a[2], b[2]) - Math.max(a[0], b[0])) * Math.max(0, Math.min(a[3], b[3]) - Math.max(a[1], b[1]));
  rec.left = rec.left.filter((f) => { const b = msBoxOf(f); return !b || over(b) < 0.5 * (b[2] - b[0]) * (b[3] - b[1]); });
}
/** The session ended (web/projects.js mgWipe): the spots, what was read there and their card go with the account's lines. */
function msWipe() {
  msCardClose(); ["#ms-head", "#ms-sent", "#ms-chip", "#ms-flags"].forEach((s) => $(s)?.remove());
  msLeftForget(); MS.failed.clear(); MS.failRev.clear();
  Object.assign(MS, { box: null, flag: null, cur: null, drag: null, finger: null, at: null, away: [], adding: false, job: null });
  msAddingClass();
}
/** The page changed (a line moved, an edit landed): ask again when the page is shown. */
function msLeftForget(name) { if (name) { MS.left.delete(name); MS.noRoute.delete(name); } else { MS.left.clear(); MS.noRoute.clear(); } }

// ---------------------------------------------------------------- wiring into the page's own drawing
/** Called from the page's render passes: the button and the head line follow the open project, and the spots follow
 * the page. Everything here is idempotent (it is called on every render). */
function msSync() {
  msCardTurn();
  msControls();
  msLoadAll();
  msLeftPaint();
  msSentDraw();
  msBoxDraw();
}
window.msSync = msSync;
window.msLeftPaint = msLeftPaint;   // the marked-lines set changed (web/marks.js mkPaint): a spot may be "Not a miss" now
window.msState = MS;   // the feature's own state, for the tests and the page's console (MS is a top-level const)
/** ✎ Edit mode opened or closed (web/reader.js rdEditSet calls this beside frEdit and drEdit): the button and the spots follow. */
window.msEdit = () => { try { if (!msHere()) msLeave(); msCardHome(); msSync(); } catch (e) { /* the edit bar may not be drawn yet */ } };

// the page draws itself often; the feature joins the same passes rather than a timer of its own
document.addEventListener("DOMContentLoaded", () => {
  msWireEsc();
  // (the window made low, a screen keyboard: once Edit mode has its new sizes)
  const sized = () => requestAnimationFrame(() => { if ($("#ms-card:not(.ms-spot)") && msHere()) { msCardSee(); msBoxSee(); } else msSpotAside($("#ms-flags .ms-flag.ms-cur")); });
  addEventListener("resize", sized); window.visualViewport?.addEventListener("resize", sized);
  const col = $("#ed-lines"), ro = typeof ResizeObserver === "function" ? new ResizeObserver(() => msCardKeep()) : null;
  if (col) { for (const el of [col, $("#mg-viewer .mg-edit")]) if (el) ro?.observe(el); col.addEventListener("scroll", msCardKeep, { passive: true }); }
  // (the window closed or loaded again: the browser asks first, as it does for typed lines, web/projects.js)
  addEventListener("beforeunload", (e) => { if (msTyped() || MS.away.some((a) => msTyped(a.card))) { e.preventDefault(); e.returnValue = ""; } });
  // mgRender draws the viewer; hook it once it exists (app.js / projects.js are classic scripts, so the function is global)
  const hook = () => {
    if (typeof mgRender !== "function") return false;
    if (mgRender._ms) return true;
    const orig = mgRender;
    const wrapped = function (...a) { const r = orig.apply(this, a); try { msSync(); } catch (e) { /* the page is drawn; this feature must not break it */ } return r; };
    wrapped._ms = true;
    window.mgRender = wrapped;
    return true;
  };
  if (!hook()) {
    // projects.js may still be loading: try again on the first renders it makes
    let n = 0; const iv = setInterval(() => { if (hook() || ++n > 200) clearInterval(iv); }, 25);
  }
  if (typeof mgRender === "function") { try { msSync(); } catch (e) { /* not ready */ } }
});
;
// /static/who_i18n.js
// SPDX-License-Identifier: AGPL-3.0-only
// The words of "who translates" (web/who.js): the start choice of a new project, its style note, the waiting
// lines of a project, the page grid and the Settings default. English here; the other fourteen languages come with the
// wording step as ja / ko here and the WHO_I18N table of the packs. They join the page's dictionary (web/i18n.js
// I18N) at once when i18n.js is already loaded, else when the document has loaded, so t() and data-i18n find them.
// Wording rules (deploy/PRIVACY_DESIGN.md §7b): Willtoon translates comics, it never makes them; "project", never "chapter".
"use strict";
const WHO_I18N = {
  en: {
    "state.awaiting": "Waiting for translations",
    // the start choice (new project form)
    "who.legend": "Who translates?",
    "who.app": "This app",
    "who.agent": "My AI agent",
    "who.me": "Me",
    "who.mix": "Mix",
    "who.hint.app": "This app's models translate and letter every page.",
    "who.hint.agent": "Your own AI agent translates and letters every line; this app finds, reads and clears the text.",
    "who.hint.me": "You type every translation; this app finds, reads, clears and letters.",
    "who.hint.mix": "Choose for each page once the pages are read: this app, your AI agent or you.",
    "who.dimAgent": "Connect your AI agent first: use the My AI Agent button at the top.",
    "who.usualAgent": "Your usual choice is My AI agent: connect it to use it.",
    "who.goAgent": "Prepare for my AI agent",
    "who.goMe": "Prepare for my translation",
    "who.goMix": "Start",
    // the style note (form and project)
    "who.noteLabel": "Note for whoever translates (optional): style, tone, names",
    "who.notePh": "e.g. casual speech between the friends, polite to the teacher",
    "who.noteRoom": "{n} of {max} characters",
    "who.noteH": "Style note",
    "who.noteGoes": "The note goes to this app's translator and to your AI agent.",
    "who.noteSave": "Save the note",
    "who.noteSaved": "Style note saved",
    "who.noteCleared": "Style note removed",
    "who.noteLong": "The note is too long: at most {max} characters.",
    // the project's waiting lines
    "who.waitAgent": "🤖 Waiting for your AI agent — {done} of {n} lines",
    "who.waitMe": "✍ Your translation — {done} of {n} lines filled",
    "who.waitChoose": "▦ Choose who translates each page, then press Start translating.",
    "who.agentGone": "Your AI agent is not connected. Connect it with the My AI Agent button at the top to continue.",
    "who.copy": "Copy the request",
    "who.copyTitle": "Copy a short request to paste into your AI agent app",
    "who.copyText": "Translate my Willtoon project \"{name}\" (id {id}) end to end.",
    "who.copied": "Copied. Paste it into your AI agent app.",
    "who.copyFail": "Copying did not work. Paste this into your AI agent app: {text}",
    // Finish the rest with this app (the agent stopped halfway)
    "who.finish": "Finish the rest with this app",
    "who.finishTitle": "This app translates and letters what your AI agent has not done yet. Your ✍ pages stay yours.",
    "who.finishAskBoth": "Let this app translate the {empty} on {pages} and letter the {waiting} still waiting for your AI agent's lettering? Lines already filled stay as they are.",
    "who.finishAskEmpty": "Let this app translate the {empty} on {pages}? Lines already filled stay as they are.",
    "who.finishAskLetter": "Let this app letter the {waiting} still waiting for your AI agent's lettering? Lines already filled stay as they are.",
    "who.finishAsk": "Let this app finish the pages still waiting for your AI agent? Lines already filled stay as they are.",
    "who.nEmpty": "{n} empty lines",
    "who.nEmpty.one": "{n} empty line",
    "who.nPages": "{n} pages",
    "who.nPages.one": "{n} page",
    "who.nWaiting": "{n} translated lines",
    "who.nWaiting.one": "{n} translated line",
    "who.finishing": "This app is finishing the rest",
    // the page grid
    "who.gridOpen": "Change who translates each page",
    "who.gridLabel": "Who translates each page",
    "who.allApp": "All ⚙",
    "who.allAgent": "All 🤖",
    "who.allMe": "All ✍",
    "who.allTitle": "All pages not translated yet",
    "who.start": "Start translating",
    "who.save": "Save the choices",
    "who.sum": "⚙ {app} · 🤖 {agent} · ✍ {me}",
    "who.tile": "Page {n}: {who}",
    "who.tileLocked": "Page {n}: translated by this app",
    "who.lockedTip": "Already translated by this app: mark its lines for your AI agent to redo, or re-translate the page.",
    "who.gridKeys": "Click a page to change it (⚙ → 🤖 → ✍). Shift + click gives the pages in between the same choice. Keyboard: arrows move, Space changes, Shift + Space fills.",
    "who.saved": "Saved: {n} pages changed",
    "who.saved.one": "Saved: {n} page changed",
    "who.started": "Started: this app translates its pages; the others are ready for you or your AI agent",
    // the Lines panel of a ✍ / 🤖 page (counts typed lines too)
    "who.lnMe": "✍ {done} of {n} lines filled",
    "who.lnAgent": "🤖 translated {done} · lettered {lettered} of {n}",
    // the list cover
    "who.badgeAgent": "🤖 {done}/{n}",
    "who.badgeMe": "✍ {done}/{n}",
    "who.badgeChoose": "▦",
    // ⚙ Settings › New projects
    "who.setLabel": "Who translates new projects",
    // ⚙ Settings › Agent connection (the app on your own computer)
    "who.agOn": "Connected — your AI agent was here {ago}",
    "who.agReady": "Not connected now — your AI agent was last here {ago}",
    "who.agOff": "Not connected — no AI agent has used this app yet",
    "who.agCopy": "Copy",
    // 🤖 connecting your own AI agent (web/who.js acCmds / whoAgentSetRender, web/agent.js boxBuild): read through acT
    // the top: one line, then the sentence to give an agent that asks how
    "ac.lead": "Just ask your AI agent to connect to Willtoon, and give it this address.",
    "ac.leadL": "Just ask your AI agent to connect to Willtoon.",
    "ac.sayIntro": "If your agent asks how, copy this sentence:",
    "ac.say": "Connect yourself to Willtoon. It is a remote MCP server at this address: {address} — instructions for agents: https://willtoon.com/connect",
    "ac.sayL": "Connect yourself to my Willtoon app on this computer. It is installed in {folder}. Follow AGENTS.md in that folder (also at https://willtoon.com/connect).",
    "ac.sayL0": "Connect yourself to my Willtoon app on this computer. Follow AGENTS.md in the folder it is installed in (also at https://willtoon.com/connect).",
    // the fold
    "ac.fold": "Set it up by hand",
    "ac.chatH": "Chat apps: paste the address in their settings",
    "ac.chat.claude": "(claude.ai and the desktop app): Customize → Connectors → Add → Add custom connector, paste the address, then Add. The Free plan allows one custom connector; on Team and Enterprise an Owner adds it for the organization.",
    "ac.chat.gpt": "(Business, Enterprise and Edu, on the web): Plugins → + → Add custom MCP server, paste the address as its URL. In a Business workspace only admins and owners can add it.",
    "ac.chat.gptDesk": "Settings → MCP servers → Add server, paste the address as its URL, Save, then Restart.",
    "ac.gptDesk": "ChatGPT desktop app",
    "ac.cmdH": "Agents that run commands: one line each",
    "ac.other": "Any other app or agent that supports MCP can connect too: give it the address above.",
    "ac.deskH": "Desktop apps",
    "ac.desk.claude": "Settings → Developer → Edit Config opens its settings file: add the JSON block below to it, then quit Claude Desktop and start it again.",
    "ac.desk.gpt": "Settings → MCP servers → Add server, choose STDIO, command node with the arguments below; Save, then Restart. Or run the Codex line below: the two share one setup.",
    "ac.desk.browser": "Claude or ChatGPT in a browser can't reach an app on your computer: use willtoon.com for them.",
    "ac.args": "Command node, arguments:",
    "ac.json": "JSON block (Claude Desktop, Cursor and other apps that take one):",
    "ac.keyL": "If this app has an access key, add --env WILLTOON_TOKEN=<your key> to the Claude Code and Codex lines, or \"env\": {\"WILLTOON_TOKEN\": \"<your key>\"} to the JSON block.",
    "ac.otherL": "Any other app or agent that supports MCP can connect too: just ask it to connect to Willtoon.",
    "ac.noFolder": "Replace <folder> with the folder this app is installed in.",
    "ac.copied": "Copied.",
  },
  ja: {
    "state.awaiting": "翻訳待ち",
    "who.legend": "誰が翻訳しますか？",
    "who.app": "このアプリ",
    "who.agent": "自分のAIエージェント",
    "who.me": "自分",
    "who.mix": "ミックス",
    "who.hint.app": "このアプリのモデルが、すべてのページを翻訳して写植します。",
    "who.hint.agent": "自分のAIエージェントがすべてのセリフを翻訳して写植します。このアプリは文字を見つけて読み取り、消去します。",
    "who.hint.me": "翻訳はすべて自分で入力します。このアプリは文字を見つけ、読み取り、消去して、写植します。",
    "who.hint.mix": "ページを読み取ったあと、ページごとに選びます：このアプリ、自分のAIエージェント、または自分。",
    "who.dimAgent": "先にAIエージェントを接続してください：上の「自分のAIエージェント」ボタンを使います。",
    "who.usualAgent": "いつもの選択は自分のAIエージェントです。使うには接続してください。",
    "who.goAgent": "自分のAIエージェント用に準備する",
    "who.goMe": "自分の翻訳用に準備する",
    "who.goMix": "開始",
    "who.noteLabel": "翻訳する人へのメモ（任意）：文体、口調、名前",
    "who.notePh": "例：友だち同士はくだけた口調、先生には敬語",
    "who.noteRoom": "{n} / {max} 文字",
    "who.noteH": "スタイルメモ",
    "who.noteGoes": "メモはこのアプリの翻訳機能と自分のAIエージェントに伝わります。",
    "who.noteSave": "メモを保存",
    "who.noteSaved": "スタイルメモを保存しました",
    "who.noteCleared": "スタイルメモを削除しました",
    "who.noteLong": "メモが長すぎます：最大 {max} 文字です。",
    "who.waitAgent": "🤖 自分のAIエージェントを待っています — セリフ {n} 件中 {done} 件",
    "who.waitMe": "✍ 自分の翻訳 — セリフ {n} 件中 {done} 件入力済み",
    "who.waitChoose": "▦ ページごとに誰が翻訳するかを選んでから、「翻訳を開始」を押してください。",
    "who.agentGone": "自分のAIエージェントが接続されていません。続けるには、上の「自分のAIエージェント」ボタンで接続してください。",
    "who.copy": "依頼文をコピー",
    "who.copyTitle": "短い依頼文をコピーして、AIエージェントのアプリに貼り付けます",
    "who.copyText": "Willtoon の自分のプロジェクト「{name}」（ID {id}）を、最初から最後まで翻訳してください。",
    "who.copied": "コピーしました。AIエージェントのアプリに貼り付けてください。",
    "who.copyFail": "コピーできませんでした。これをAIエージェントのアプリに貼り付けてください：{text}",
    "who.finish": "残りをこのアプリで仕上げる",
    "who.finishTitle": "AIエージェントがまだ終えていない部分を、このアプリが翻訳して写植します。✍ のページは自分のままです。",
    "who.finishAskBoth": "{pages}にある{empty}をこのアプリで翻訳し、AIエージェントの写植を待っている{waiting}をこのアプリで写植しますか？入力済みのセリフはそのまま残ります。",
    "who.finishAskEmpty": "{pages}にある{empty}をこのアプリで翻訳しますか？入力済みのセリフはそのまま残ります。",
    "who.finishAskLetter": "AIエージェントの写植を待っている{waiting}をこのアプリで写植しますか？入力済みのセリフはそのまま残ります。",
    "who.finishAsk": "AIエージェントを待っているページの残りを、このアプリで仕上げますか？入力済みのセリフはそのまま残ります。",
    "who.nEmpty": "空のセリフ {n} 件",
    "who.nEmpty.one": "空のセリフ {n} 件",
    "who.nPages": "{n} ページ",
    "who.nPages.one": "{n} ページ",
    "who.nWaiting": "翻訳済みのセリフ {n} 件",
    "who.nWaiting.one": "翻訳済みのセリフ {n} 件",
    "who.finishing": "このアプリが残りを仕上げています",
    "who.gridOpen": "ページごとの翻訳担当を変更",
    "who.gridLabel": "ページごとの翻訳担当",
    "who.allApp": "すべて ⚙",
    "who.allAgent": "すべて 🤖",
    "who.allMe": "すべて ✍",
    "who.allTitle": "まだ翻訳していないすべてのページ",
    "who.start": "翻訳を開始",
    "who.save": "選択を保存",
    "who.sum": "⚙ {app} · 🤖 {agent} · ✍ {me}",
    "who.tile": "{n}ページ目：{who}",
    "who.tileLocked": "{n}ページ目：このアプリが翻訳済み",
    "who.lockedTip": "すでにこのアプリが翻訳済みです：セリフにチェックを付けてAIエージェントにやり直してもらうか、ページを再翻訳してください。",
    "who.gridKeys": "ページをクリックすると切り替わります（⚙ → 🤖 → ✍）。Shift + クリックで、間のページも同じ選択になります。キーボード：矢印キーで移動、Space で切り替え、Shift + Space でまとめて設定。",
    "who.saved": "保存しました：{n} ページを変更",
    "who.saved.one": "保存しました：{n} ページを変更",
    "who.started": "開始しました：このアプリが担当のページを翻訳します。ほかのページは、自分またはAIエージェントが作業できる状態です。",
    "who.lnMe": "✍ セリフ {n}件中 {done}件入力済み",
    "who.lnAgent": "🤖 翻訳 {done} 件 · 写植 {lettered} 件（全 {n} 件）",
    "who.badgeAgent": "🤖 {done}/{n}",
    "who.badgeMe": "✍ {done}/{n}",
    "who.badgeChoose": "▦",
    "who.setLabel": "新しいプロジェクトの翻訳担当",
    "who.agOn": "接続中 — AIエージェントの最終アクセス：{ago}",
    "who.agReady": "いまは未接続 — AIエージェントの最終アクセス：{ago}",
    "who.agOff": "未接続 — まだどのAIエージェントもこのアプリを使っていません",
    "who.agCopy": "コピー",
    // 🤖 connecting your own AI agent (acT)
    "ac.lead": "AIエージェントに「Willtoon に接続して」と頼み、このアドレスを渡すだけです。",
    "ac.leadL": "AIエージェントに「Willtoon に接続して」と頼むだけです。",
    "ac.sayIntro": "やり方を聞かれたら、この文をコピーして渡してください：",
    "ac.say": "Willtoon に接続してください。このアドレスのリモート MCP サーバーです：{address} — エージェント向けの手順：https://willtoon.com/connect",
    "ac.sayL": "このパソコンの Willtoon アプリに接続してください。{folder} にインストールされています。そのフォルダー内の AGENTS.md に従ってください（https://willtoon.com/connect にもあります）。",
    "ac.sayL0": "このパソコンの Willtoon アプリに接続してください。インストール先フォルダー内の AGENTS.md に従ってください（https://willtoon.com/connect にもあります）。",
    "ac.fold": "手動で設定する",
    "ac.chatH": "チャットアプリ：設定にアドレスを貼り付けます",
    "ac.chat.claude": "（claude.ai とデスクトップアプリ）：Customize → Connectors → Add → Add custom connector でアドレスを貼り付け、Add を押します。Free プランではカスタムコネクタを1つ追加でき、Team と Enterprise では Owner が組織向けに追加します。",
    "ac.chat.gpt": "（Web版の Business・Enterprise・Edu）：Plugins → + → Add custom MCP server を開き、URL にアドレスを貼り付けます。Business ワークスペースでは管理者とオーナーのみ追加できます。",
    "ac.chat.gptDesk": "Settings → MCP servers → Add server を開き、URL にアドレスを貼り付けて Save、次に Restart を押します。",
    "ac.gptDesk": "ChatGPT デスクトップアプリ",
    "ac.cmdH": "コマンドを実行するエージェント：各1行",
    "ac.other": "MCP に対応した他のアプリやエージェントも接続できます。上のアドレスを渡してください。",
    "ac.deskH": "デスクトップアプリ",
    "ac.desk.claude": "Settings → Developer → Edit Config で設定ファイルを開き、下の JSON ブロックを追加してから Claude Desktop を終了し、再起動します。",
    "ac.desk.gpt": "Settings → MCP servers → Add server で STDIO を選び、コマンドに node と下の引数を入力して Save、次に Restart します。下の Codex の1行を実行しても同じ設定が使えます。",
    "ac.desk.browser": "ブラウザ版の Claude や ChatGPT はこのパソコンのアプリに接続できません。その場合は willtoon.com を使ってください。",
    "ac.args": "コマンド node、引数：",
    "ac.json": "JSON ブロック（Claude Desktop、Cursor など対応アプリ用）：",
    "ac.keyL": "このアプリにアクセスキーがある場合は、Claude Code と Codex の行に --env WILLTOON_TOKEN=<あなたのキー> を、JSON ブロックには \"env\": {\"WILLTOON_TOKEN\": \"<あなたのキー>\"} を追加してください。",
    "ac.otherL": "MCP に対応した他のアプリやエージェントも接続できます。Willtoon に接続するよう頼むだけです。",
    "ac.noFolder": "<folder> をこのアプリがインストールされているフォルダーに置き換えてください。",
    "ac.copied": "コピーしました。",
  },
  ko: {
    "state.awaiting": "번역 대기 중",
    "who.legend": "누가 번역할까요?",
    "who.app": "이 앱",
    "who.agent": "내 AI 에이전트",
    "who.me": "나",
    "who.mix": "혼합",
    "who.hint.app": "이 앱의 모델이 모든 페이지를 번역하고 식자해요.",
    "who.hint.agent": "내 AI 에이전트가 모든 대사를 번역하고 식자해요. 이 앱은 글자를 찾고, 읽고, 지워요.",
    "who.hint.me": "번역은 모두 내가 직접 입력해요. 이 앱은 글자를 찾고, 읽고, 지우고, 식자해요.",
    "who.hint.mix": "페이지를 읽은 뒤 페이지마다 골라요: 이 앱, 내 AI 에이전트, 또는 나.",
    "who.dimAgent": "먼저 AI 에이전트를 연결하세요: 위쪽의 “내 AI 에이전트” 버튼을 쓰세요.",
    "who.usualAgent": "평소 선택은 내 AI 에이전트예요. 쓰려면 먼저 연결하세요.",
    "who.goAgent": "내 AI 에이전트용으로 준비하기",
    "who.goMe": "내 번역용으로 준비하기",
    "who.goMix": "시작",
    "who.noteLabel": "번역하는 쪽에 남기는 메모(선택): 문체, 말투, 이름",
    "who.notePh": "예: 친구끼리는 편한 말투, 선생님께는 존댓말",
    "who.noteRoom": "{max}자 중 {n}자",
    "who.noteH": "스타일 메모",
    "who.noteGoes": "메모는 이 앱의 번역기와 내 AI 에이전트 모두에게 전달돼요.",
    "who.noteSave": "메모 저장",
    "who.noteSaved": "스타일 메모를 저장했어요",
    "who.noteCleared": "스타일 메모를 지웠어요",
    "who.noteLong": "메모가 너무 길어요: 최대 {max}자예요.",
    "who.waitAgent": "🤖 내 AI 에이전트를 기다리는 중 — 대사 {n}개 중 {done}개",
    "who.waitMe": "✍ 내 번역 — 대사 {n}개 중 {done}개 채움",
    "who.waitChoose": "▦ 페이지마다 누가 번역할지 고른 다음 “번역 시작”을 누르세요.",
    "who.agentGone": "내 AI 에이전트가 연결되어 있지 않아요. 계속하려면 위쪽의 “내 AI 에이전트” 버튼으로 연결하세요.",
    "who.copy": "요청문 복사",
    "who.copyTitle": "짧은 요청문을 복사해서 AI 에이전트 앱에 붙여 넣어요",
    "who.copyText": "내 Willtoon 프로젝트 “{name}”(ID {id}): 처음부터 끝까지 번역해 주세요.",
    "who.copied": "복사했어요. AI 에이전트 앱에 붙여 넣으세요.",
    "who.copyFail": "복사하지 못했어요. 이 내용을 AI 에이전트 앱에 붙여 넣으세요: {text}",
    "who.finish": "나머지는 이 앱으로 마무리",
    "who.finishTitle": "AI 에이전트가 아직 하지 않은 부분을 이 앱이 번역하고 식자해요. ✍ 페이지는 그대로 내 몫이에요.",
    "who.finishAskBoth": "{pages}에서 {empty}를 이 앱이 번역하고, AI 에이전트의 식자를 기다리는 {waiting}를 이 앱이 식자하게 할까요? 이미 채운 대사는 그대로 둬요.",
    "who.finishAskEmpty": "{pages}에서 {empty}를 이 앱이 번역하게 할까요? 이미 채운 대사는 그대로 둬요.",
    "who.finishAskLetter": "AI 에이전트의 식자를 기다리는 {waiting}를 이 앱이 식자하게 할까요? 이미 채운 대사는 그대로 둬요.",
    "who.finishAsk": "AI 에이전트를 기다리는 나머지 페이지를 이 앱이 마무리하게 할까요? 이미 채운 대사는 그대로 둬요.",
    "who.nEmpty": "빈 대사 {n}개",
    "who.nEmpty.one": "빈 대사 {n}개",
    "who.nPages": "페이지 {n}개",
    "who.nPages.one": "페이지 {n}개",
    "who.nWaiting": "번역한 대사 {n}개",
    "who.nWaiting.one": "번역한 대사 {n}개",
    "who.finishing": "이 앱이 나머지를 마무리하는 중이에요",
    "who.gridOpen": "페이지마다 번역 담당 바꾸기",
    "who.gridLabel": "페이지별 번역 담당",
    "who.allApp": "전체 ⚙",
    "who.allAgent": "전체 🤖",
    "who.allMe": "전체 ✍",
    "who.allTitle": "아직 번역하지 않은 모든 페이지",
    "who.start": "번역 시작",
    "who.save": "선택 저장",
    "who.sum": "⚙ {app} · 🤖 {agent} · ✍ {me}",
    "who.tile": "{n} 페이지: {who}",
    "who.tileLocked": "{n} 페이지: 이 앱이 번역함",
    "who.lockedTip": "이미 이 앱이 번역했어요: 대사를 체크해서 AI 에이전트에게 다시 맡기거나 페이지를 다시 번역하세요.",
    "who.gridKeys": "페이지를 클릭하면 바뀌어요(⚙ → 🤖 → ✍). Shift + 클릭하면 사이의 페이지도 같은 선택이 돼요. 키보드: 화살표로 이동, Space로 바꾸기, Shift + Space로 채우기.",
    "who.saved": "저장했어요: 페이지 {n}개 변경",
    "who.saved.one": "저장했어요: 페이지 {n}개 변경",
    "who.started": "시작했어요: 이 앱이 맡은 페이지를 번역해요. 나머지는 직접 또는 AI 에이전트가 작업할 수 있게 준비되어 있어요.",
    "who.lnMe": "✍ 대사 {n}개 중 {done}개 채움",
    "who.lnAgent": "🤖 번역 {done}개 · 식자 {lettered}개 (전체 대사 {n}개)",
    "who.badgeAgent": "🤖 {done}/{n}",
    "who.badgeMe": "✍ {done}/{n}",
    "who.badgeChoose": "▦",
    "who.setLabel": "새 프로젝트의 번역 담당",
    "who.agOn": "연결됨 — AI 에이전트 마지막 접속: {ago}",
    "who.agReady": "지금은 연결 안 됨 — AI 에이전트 마지막 접속: {ago}",
    "who.agOff": "연결 안 됨 — 아직 이 앱을 쓴 AI 에이전트가 없어요",
    "who.agCopy": "복사",
    // 🤖 connecting your own AI agent (acT)
    "ac.lead": "AI 에이전트에게 Willtoon에 연결해 달라고 말하고 이 주소만 알려 주면 돼요.",
    "ac.leadL": "AI 에이전트에게 Willtoon에 연결해 달라고 말하기만 하면 돼요.",
    "ac.sayIntro": "에이전트가 방법을 물으면 이 문장을 복사해 주세요:",
    "ac.say": "Willtoon에 연결해 주세요. 이 주소의 원격 MCP 서버예요: {address} — 에이전트 안내: https://willtoon.com/connect",
    "ac.sayL": "이 컴퓨터에 있는 제 Willtoon 앱에 연결해 주세요. {folder}에 설치되어 있어요. 그 폴더의 AGENTS.md를 따라 해 주세요(같은 안내: https://willtoon.com/connect).",
    "ac.sayL0": "이 컴퓨터에 있는 제 Willtoon 앱에 연결해 주세요. 설치된 폴더의 AGENTS.md를 따라 해 주세요(같은 안내: https://willtoon.com/connect).",
    "ac.fold": "직접 설정하기",
    "ac.chatH": "채팅 앱: 각 앱 설정에 주소 붙여넣기",
    "ac.chat.claude": "(claude.ai 및 데스크톱 앱): Customize → Connectors → Add → Add custom connector에서 주소를 붙여넣고 Add를 누르세요. Free 플랜은 커스텀 커넥터 1개를 추가할 수 있으며, Team과 Enterprise에서는 Owner가 조직용으로 추가해요.",
    "ac.chat.gpt": "(웹의 Business, Enterprise, Edu): Plugins → + → Add custom MCP server에서 URL에 주소를 붙여넣으세요. Business 워크스페이스에서는 관리자와 소유자만 추가할 수 있어요.",
    "ac.chat.gptDesk": "Settings → MCP servers → Add server에서 URL에 주소를 붙여넣고 Save를 누른 뒤 Restart하세요.",
    "ac.gptDesk": "ChatGPT 데스크톱 앱",
    "ac.cmdH": "명령을 실행하는 에이전트: 각 1줄",
    "ac.other": "MCP를 지원하는 다른 앱이나 에이전트도 연결할 수 있어요. 위 주소를 알려 주면 돼요.",
    "ac.deskH": "데스크톱 앱",
    "ac.desk.claude": "Settings → Developer → Edit Config로 설정 파일을 열고 아래 JSON 블록을 추가한 뒤 Claude Desktop을 종료했다가 다시 시작하세요.",
    "ac.desk.gpt": "Settings → MCP servers → Add server에서 STDIO를 선택하고 명령에 node와 아래 인수를 입력한 뒤 Save, Restart하세요. 아래 Codex 한 줄을 실행해도 같은 설정이 공유돼요.",
    "ac.desk.browser": "브라우저의 Claude나 ChatGPT는 이 컴퓨터의 앱에 연결할 수 없어요. 이 경우 willtoon.com을 이용해 주세요.",
    "ac.args": "명령 node, 인수:",
    "ac.json": "JSON 블록(Claude Desktop, Cursor 등 지원하는 앱용):",
    "ac.keyL": "이 앱에 액세스 키가 있다면 Claude Code와 Codex 줄에 --env WILLTOON_TOKEN=<내 키>를, JSON 블록에 \"env\": {\"WILLTOON_TOKEN\": \"<내 키>\"}를 추가하세요.",
    "ac.otherL": "MCP를 지원하는 다른 앱이나 에이전트도 연결할 수 있어요. Willtoon에 연결해 달라고 말하기만 하면 돼요.",
    "ac.noFolder": "<folder>를 이 앱이 설치된 폴더로 바꿔 주세요.",
    "ac.copied": "복사했어요.",
  },
};
// into the page's dictionary: at once when web/i18n.js is already loaded, else when the document has loaded
function whoI18nJoin() {
  if (typeof I18N !== "undefined") for (const l of Object.keys(WHO_I18N)) if (I18N[l]) Object.assign(I18N[l], WHO_I18N[l]);
}
if (typeof I18N !== "undefined") whoI18nJoin(); else document.addEventListener("DOMContentLoaded", whoI18nJoin);
// 🤖 Connecting your own AI agent: the words of ⚙ Settings → Agent connection (web/who.js whoAgentSetRender, the app on
// your own computer) and of the hosted 🤖 box's "Connect an agent" (web/agent.js boxBuild), the ac.* keys of WHO_I18N
// (every language: en / ja / ko above, the other twelve in the packs). acT takes the page's dictionary, else English.
// No line here holds a local address (127.0.0.1, localhost, a port): those appear only inside the command blocks
// (tests/ui_who.js, tests/ui_agent.js). Places: {address} = the agent's willtoon.com address, {folder} = this app's folder.
// the English of the agent-connection words (WHO_I18N.en's ac.* keys), for acT when the page has no dictionary
const AC_EN = Object.fromEntries(Object.entries(WHO_I18N.en).filter(([k]) => k.startsWith("ac.")));
/** acT("ac.say", {address}): the page's dictionary (every language), else the English (AC_EN). */
function acT(key, vars) {
  let s = typeof I18N !== "undefined" && I18N.en && key in I18N.en && typeof t === "function" ? t(key) : AC_EN[key] ?? key;
  if (vars) s = s.replace(/\{(\w+)\}/g, (m, k) => (k in vars ? String(vars[k]) : m));
  return s;
}
window.acT = acT;
;
// /static/who.js
// SPDX-License-Identifier: AGPL-3.0-only
// Comic translation app: who translates a project's pages (the server: transapp/who.py, docs/CONTRACT.md).
// - The start choice in the new-project form: ⚙ This app · 🤖 My AI agent · ✍ Me · ▦ Mix, its hint, the 🤖 choice dimmed
//   while no agent was ever seen, and the style note box. newproject.js sends whoFormOptions() with the options and asks
//   whoGoLabel() for the ▶ button's words; the default is ⚙ Settings › New projects "Who translates new projects".
// - The open project (projects.js mgRenderHead calls whoRender): its waiting lines (🤖 n of m lines, ✍ n of m filled,
//   ▦ choose), Copy the request, the page grid (Mix's "Start translating", later changes of pages that still wait) and
//   the project's style note.
// - The list cover's badge (whoBadge, in projects.js mgStatusLine) and the Settings row (whoSetRender / whoSetValue).
// - The agent's state for every part of the page: whoAgentState(projectId) -> {state: "off" | "ready" | "connected"},
//   also as AgentPresence.state(projectId) (the top bar's "My AI Agent" button reads it). It comes from the one
//   AgentPresence (web/agent_presence.js): off = never seen, ready = seen but not in the last 10 minutes,
//   connected = seen in the last 10 minutes. The 🤖 choices are offered when the state is not off (the same rule in
//   the hosted page, whose AgentPresence answers from its relay links).
// Finish the rest with this app: a button in the 🤖 waiting line (a confirm with the counts; window.whoFinishPrice(c, j)
// may add the hosted price), POST finish.
// The hosted page sends who / finish / style_note through cloudWho(id, action, body) (web/cloud.js, the hosted part);
// without it these parts stay hidden there (its /api/info names no features.who until then).
// Loaded after projects.js and newproject.js; the page works without this file (every project is then this app's).
"use strict";
const WHO = { pick: "", touched: false, sub: null, cache: {}, draft: null, last: -1, kbAt: 0, saving: false,
  gridOpen: false, noteOpen: false, noteDirty: "", noteText: "", lang: "" };
const WHO_KINDS = ["app", "agent", "me"];
const WHO_ICO = { app: "⚙", agent: "🤖", me: "✍", mix: "▦" };
const WHO_GO = { agent: "who.goAgent", me: "who.goMe", mix: "who.goMix" };
const WHO_NOTE_MAX = 2000;            // characters of a style note (transapp/who.py STYLE_MAX)
const whoFeat = () => APP.info?.features?.who || null;
const whoOn = () => !!whoFeat() && (!inCloud() || typeof window.cloudWho === "function");
const whoModes = () => (Array.isArray(whoFeat()?.modes) ? whoFeat().modes.filter((m) => Object.hasOwn(WHO_ICO, m)) : []);
const whoNoteOn = () => whoOn() && whoFeat().style_note !== false;
const whoFinishOn = () => whoOn() && whoFeat().finish_rest !== false;
// may a project's pages wait for words (the server's who.waits_for_words)? Only then the grid is offered
const whoWaits = (j) => { const w = j?.options?.who; return (!!w && w !== "app") || Object.values(j?.who_pages || {}).some((k) => k === "agent" || k === "me"); };

// ---------------------------------------------------------------- the agent's state (the one AgentPresence)
// off / ready / connected = web/agent_presence.js state(projectId) (never seen / not in the last 10 minutes / in them),
// with get(projectId).lastSeen for the words; without AgentPresence (the page works without it) the agent is off
function whoAgentState(projectId = null) {
  const P = window.AgentPresence, id = projectId == null ? null : String(projectId);
  try {
    if (P && typeof P.state === "function") {
      const s = P.state(id);
      if (s === "off" || s === "ready" || s === "connected") return { state: s, lastSeen: s === "off" ? 0 : Number(P.get(id)?.lastSeen) || 0 };
    }
  } catch (e) { /* no answer: off */ }
  return { state: "off", lastSeen: 0 };
}
window.whoAgentState = whoAgentState;
const whoAgentOk = (id) => whoAgentState(id).state !== "off";
// redraw what depends on the agent when the answer may have changed (AgentPresence.on also ticks every 30 s)
function whoSub() {
  if (WHO.sub || typeof window.AgentPresence?.on !== "function") return;
  WHO.sub = window.AgentPresence.on(() => { whoFormRedraw(); whoAgentSetRender(); if (typeof MG !== "undefined" && MG.job) whoRender(); });
}
// the form with the ▶ button's words (newproject.js mgFormTexts, once the form has its languages; it calls whoFormTexts)
function whoFormRedraw() {
  if (typeof mgFormTexts === "function" && $("#mg-src")?.options.length) mgFormTexts(); else whoFormTexts();
}

// ---------------------------------------------------------------- the new-project form
function whoFormBox() {
  const box = $("#who-form");
  if (!box) return null;
  const on = whoOn() && whoModes().length > 1;
  box.hidden = !on;
  if (!on) return null;
  if (box.dataset.built !== "1") {
    box.dataset.built = "1";
    box.innerHTML = `<fieldset class="who-pick"><legend id="who-legend"></legend>
      <div class="who-opts" role="radiogroup" aria-labelledby="who-legend" aria-describedby="who-hint">${whoModes().map((m) => `<label class="who-opt" data-who="${m}"><input type="radio" name="who-pick" value="${m}"><span class="who-ico" aria-hidden="true">${WHO_ICO[m]}</span><span class="who-name"></span></label>`).join("")}</div>
      <p class="mg-hint who-hint" id="who-hint"></p><p class="mg-hint who-usual" id="who-usual" hidden></p></fieldset>
      <div class="who-note-part" id="who-note-part"><label for="who-note" id="who-note-label"></label>
        <textarea id="who-note" rows="2" maxlength="${WHO_NOTE_MAX}" aria-describedby="who-note-room who-note-goes"></textarea>
        <small class="hint who-room" id="who-note-room" hidden></small><p class="mg-hint who-hint" id="who-note-goes"></p></div>`;
    box.querySelectorAll('input[name="who-pick"]').forEach((r) => {
      // a dimmed choice stays focusable (its tooltip says why) but cannot be taken: mouse, touch and arrow keys alike
      r.addEventListener("click", (e) => { if (r.getAttribute("aria-disabled") === "true") { e.preventDefault(); toast(tLater(t, "who.dimAgent"), true, 6000); } });
      r.addEventListener("change", () => {
        if (r.getAttribute("aria-disabled") === "true") { whoFormTexts(); return; }
        WHO.pick = r.value; WHO.touched = true;
        whoFormRedraw();   // (the ▶ button's words follow)
      });
    });
    const ta = $("#who-note");
    ta.addEventListener("input", () => whoRoom(ta, $("#who-note-room")));
  }
  return box;
}
// the default: ⚙ Settings › New projects; "My AI agent" there while no agent was ever seen = ⚙ with a note
function whoDefault() {
  const usual = APP.settings?.form?.who;
  if (usual === "agent" && !whoAgentOk(null)) return "app";
  return whoModes().includes(usual) ? usual : "app";
}
function whoRoom(ta, out) {
  const n = ta.value.length;
  out.hidden = n < WHO_NOTE_MAX * 0.8;   // (said only near the end)
  out.textContent = t("who.noteRoom", { n, max: WHO_NOTE_MAX });
}
// the form's words and marks; newproject.js mgFormTexts calls it (also after a language switch and after Settings were saved)
function whoFormTexts() {
  const box = whoFormBox();
  if (!box) return;
  whoSub();
  if (!WHO.touched || !whoModes().includes(WHO.pick)) WHO.pick = whoDefault();
  const ok = whoAgentOk(null);
  $("#who-legend").textContent = t("who.legend");
  box.querySelectorAll(".who-opt").forEach((l) => {
    const m = l.dataset.who, inp = l.querySelector("input"), dim = m === "agent" && !ok;
    l.querySelector(".who-name").textContent = t("who." + m);
    l.classList.toggle("dim", dim);
    l.title = dim ? t("who.dimAgent") : t("who.hint." + m);
    if (dim) inp.setAttribute("aria-disabled", "true"); else inp.removeAttribute("aria-disabled");
    inp.checked = m === WHO.pick;
    l.classList.toggle("on", inp.checked);
  });
  $("#who-hint").textContent = t("who.hint." + WHO.pick);
  const usual = $("#who-usual");
  usual.hidden = !(APP.settings?.form?.who === "agent" && !ok && WHO.pick !== "agent");
  usual.textContent = t("who.usualAgent");
  $("#who-note-part").hidden = !whoNoteOn();
  $("#who-note-label").textContent = t("who.noteLabel");
  $("#who-note").placeholder = t("who.notePh");
  $("#who-note-goes").textContent = t("who.noteGoes");
  whoRoom($("#who-note"), $("#who-note-room"));
}
window.whoFormTexts = whoFormTexts;
// what the form adds to a new project's options: who always (a ⚙ choice must win over a Settings default of 🤖),
// the note only when written
window.whoFormOptions = () => {
  if (!whoFormBox()) return {};
  const o = { who: whoModes().includes(WHO.pick) ? WHO.pick : "app" };
  const note = whoNoteOn() ? $("#who-note").value.trim() : "";
  if (note) o.style_note = note.slice(0, WHO_NOTE_MAX);
  return o;
};
// the ▶ button's words for a choice other than ⚙ ("" = newproject.js keeps its own "Translate KO → EN")
window.whoGoLabel = () => (whoFormBox() && WHO_GO[WHO.pick] ? t(WHO_GO[WHO.pick]) : "");
// after a start: the next project begins from the default again, without the last note
window.whoFormReset = () => {
  WHO.touched = false;
  const ta = $("#who-note"); if (ta) ta.value = "";
  whoFormTexts();
};

// ---------------------------------------------------------------- the open project
// the server's answer to who / finish / style_note: locally the routes, hosted the sealed task (cloud.js cloudWho)
function whoSend(id, act, body) {
  if (inCloud()) return window.cloudWho(id, act, body);
  return postJSON(`/api/projects/${encodeURIComponent(id)}/${act}`, body);
}
// a part of the box drawn again only when its markup changed (the keyboard keeps its place)
function whoPart(el, html, wire) {
  if (!el || WHO.cache[el.id] === html) return false;
  WHO.cache[el.id] = html;
  const f = document.activeElement, key = el.contains(f) ? f.getAttribute("data-who-key") : null;
  el.innerHTML = html;
  if (html && wire) wire(el);
  if (key) el.querySelector(`[data-who-key="${CSS.escape(key)}"]`)?.focus({ preventScroll: true });
  return true;
}
function whoRender() {
  const box = $("#who-box"), j = typeof MG !== "undefined" ? MG.job : null;
  if (!box) return;
  if (!j || !whoOn()) { box.hidden = true; if (box.innerHTML) { box.innerHTML = ""; delete box.dataset.for; WHO.cache = {}; } return; }
  whoSub();
  if (box.dataset.for !== j.id) {   // another project: its own parts, its own draft
    box.dataset.for = j.id; WHO.cache = {}; WHO.draft = null; WHO.last = -1; WHO.gridOpen = false; WHO.noteOpen = false;
    WHO.noteDirty = ""; WHO.noteText = "";
    box.innerHTML = '<div class="who-wait" id="who-wait"></div><div class="who-grid-part" id="who-grid-part"></div><div class="who-note-edit" id="who-note-edit"></div>';
  }
  // the folds as they are now (read from the page, not from their toggle events, which come a moment after a click):
  // a part drawn again opens as its fold was
  const gb = $("#who-grid-box"), nb = $("#who-note-box");
  if (gb) WHO.gridOpen = gb.open;
  if (nb) WHO.noteOpen = nb.open;
  const wait = whoWaitHtml(j), grid = whoGridHtml(j), note = whoNoteHtml(j);
  whoPart($("#who-wait"), wait, whoWireWait);
  whoPart($("#who-grid-part"), grid, whoWireGrid);
  whoPart($("#who-note-edit"), note, whoWireNote);
  whoGridSync();
  whoNoteSync(j);
  box.hidden = !(wait || grid || note);
}
window.whoRender = whoRender;

// ---- the waiting lines (state "awaiting"; the counts are job.json "awaiting", transapp/who.py summary)
function whoWaitHtml(j) {
  const aw = j.awaiting;
  if (j.state !== "awaiting" || !aw || typeof aw !== "object") return "";
  const n = (v) => Math.max(0, Number(v) || 0), rows = [];
  if (n(aw.choose)) rows.push(`<p class="who-line who-l-choose">${esc(t("who.waitChoose"))}</p>`);
  const a = aw.agent || {}, m = aw.me || {};
  if (n(a.pages_done) < n(a.pages)) {
    // n of m = translated AND lettered (decision c)
    rows.push(`<p class="who-line who-l-agent"><span>${esc(t("who.waitAgent", { done: n(a.lettered), n: n(a.lines) }))}</span>
      <button type="button" class="ghost sm" data-who-key="copy" data-who-act="copy" title="${esc(t("who.copyTitle"))}">${esc(t("who.copy"))}</button>${whoFinishOn()
        ? `<button type="button" class="ghost sm" data-who-key="finish" data-who-act="finish" title="${esc(t("who.finishTitle"))}">${esc(t("who.finish"))}</button>` : ""}</p>`);
    if (whoAgentState(j.id).state !== "connected") rows.push(`<p class="mg-hint who-gone">${esc(t("who.agentGone"))}</p>`);
    // on the hosted site: the agent works through this open tab: keep it open, or why it cannot reach the project
    // (web/who_cloud.js)
    const cn = inCloud() && typeof window.whoCloudNote === "function" ? window.whoCloudNote(j) : "";
    if (cn) rows.push(`<p class="mg-hint who-cloud-note">${esc(cn)}</p>`);
  }
  if (n(m.pages_done) < n(m.pages)) rows.push(`<p class="who-line who-l-me">${esc(t("who.waitMe", { done: n(m.filled), n: n(m.lines) }))}</p>`);
  return rows.join("");
}
function whoWireWait(el) {
  el.querySelector('[data-who-act="copy"]')?.addEventListener("click", whoCopy);
  el.querySelector('[data-who-act="finish"]')?.addEventListener("click", whoFinish);
}
// ---- Finish the rest with this app (the agent stopped halfway; transapp/who.py finish): every 🤖 page that still waits
// goes to this app's model (its filled lines stay, the empty ones are translated), and filled lines still waiting for the
// agent's lettering get this app's lettering. ✍ pages stay yours. The counts come from the pages' "lines".
function whoFinishCounts(j) {
  const c = { empty: 0, pages: 0, waiting: 0 };
  for (const p of j.pages || []) {
    if (p.who !== "agent" || !p.lines || p.hidden) continue;   // (as the server's plan: shown pages only)
    const of = Math.max(0, Number(p.lines.of) || 0), filled = Math.min(of, Math.max(0, Number(p.lines.filled) || 0));
    const lettered = Math.min(filled, Math.max(0, Number(p.lines.lettered) || 0));
    if (of > filled) { c.empty += of - filled; c.pages++; }
    c.waiting += filled - lettered;
  }
  return c;
}
async function whoFinish() {
  const j = MG.job; if (!j || WHO.saving) return;
  const c = whoFinishCounts(j), v = { empty: tn("who.nEmpty", c.empty), pages: tn("who.nPages", c.pages), waiting: tn("who.nWaiting", c.waiting) };
  let ask = t(c.empty && c.waiting ? "who.finishAskBoth" : c.empty ? "who.finishAskEmpty" : c.waiting ? "who.finishAskLetter" : "who.finishAsk", v);
  /* hosted */
  const price = typeof window.whoFinishPrice === "function" ? String(window.whoFinishPrice(c, j) || "") : "";   // (hosted: the price of those pages)
  if (price) ask += "\n\n" + price;
  /* /hosted */
  if (!confirm(ask)) return;
  WHO.saving = true;
  try {
    await whoSend(j.id, "finish", {});
    toast(tLater(t, "who.finishing"), false, 6000);
    WHO.draft = null;
    // the list again, then this project again - unless the person opened another one meanwhile (the newest open owns
    // the screen: a re-open after it would replace their choice)
    const gen0 = mgOpenGen;
    await mgLoad(); if (mgOpenGen === gen0 && MG.job?.id === j.id) await mgOpen(j.id, true);
  } catch (e) { if (!e.stale) toast(() => (inCloud() && typeof cryptText === "function" ? cryptText(e) : e.message), true, 9000); }
  finally { WHO.saving = false; whoGridSync(); }
}
// "Copy the request": a short sentence for the person to paste to their agent (the agent's own prompt is the MCP's)
async function whoCopy() {
  const j = MG.job; if (!j) return;
  const text = t("who.copyText", { name: mgName(j), id: j.id });
  try { await navigator.clipboard.writeText(text); toast(tLater(t, "who.copied")); }
  catch (e) { toast(tLater(t, "who.copyFail", { text }), false, 12000); }   // (no clipboard here: the words to copy by hand)
}

// ---- the page grid: one tile per page, its mark ⚙ / 🤖 / ✍ (✓ = translated by this app: locked)
const whoLocked = (p) => p.who === "app" && !!p.done;
function whoGridHtml(j) {
  if (!whoWaits(j) || !j.pages.length || mgJobActive(j)) return "";
  const choose = j.pages.some((p) => p.who === "choose");
  const tiles = j.pages.map((p, i) => {
    const base = WHO_KINDS.includes(p.who) || p.who === "choose" ? p.who : "app", lock = whoLocked(p);
    return `<button type="button" class="who-tile" data-who-key="t${i}" data-i="${i}" data-page="${esc(p.name)}" data-base="${base}"${lock ? ' data-locked="1" aria-disabled="true"' : ""}>`
      + `<span class="who-thumb"><img loading="lazy" decoding="async" alt=""${mgCors(mgUrl("src", p))} src="${esc(mgUrl("src", p))}"></span>`
      + `<span class="who-n">${i + 1}</span><span class="who-mark" aria-hidden="true"></span></button>`;
  }).join("");
  const tools = `<div class="who-tools" role="group" aria-label="${esc(t("who.gridLabel"))}">`
    + WHO_KINDS.map((k) => `<button type="button" class="ghost sm" data-who-key="all-${k}" data-who-all="${k}" title="${esc(t("who.allTitle"))}">${esc(t("who.all" + k[0].toUpperCase() + k.slice(1)))}</button>`).join("")
    + `<span class="who-sum" id="who-sum" aria-live="polite"></span>`
    /* hosted */
    + `<span class="who-price" id="who-price" hidden></span>`
    /* /hosted */
    + `<button type="button" class="primary sm who-save" id="who-save" data-who-key="save" data-who-act="save">${esc(t(choose ? "who.start" : "who.save"))}</button></div>`;
  const body = `<div class="who-grid" id="who-grid" data-choose="${choose ? 1 : 0}" role="group" aria-label="${esc(t("who.gridLabel"))}" aria-describedby="who-keys">${tiles}</div>`
    + tools + `<p class="hint who-keys" id="who-keys">${esc(t("who.gridKeys"))}</p>`;
  // Mix before its start: the grid is the next step, always open; later changes: folded
  return choose ? `<div class="who-grid-box open">${body}</div>`
    : `<details class="who-grid-box" id="who-grid-box"><summary data-who-key="gsum">${esc(t("who.gridOpen"))}</summary>${body}</details>`;
}
// the draft: the marks chosen here and not sent yet (an undecided page starts as ⚙)
function whoDraft(j) {
  if (!WHO.draft || WHO.draft.id !== j.id) WHO.draft = { id: j.id, kinds: {} };
  for (const p of j.pages) if (!Object.hasOwn(WHO.draft.kinds, p.name)) WHO.draft.kinds[p.name] = WHO_KINDS.includes(p.who) ? p.who : "app";
  return WHO.draft;
}
const whoTiles = () => [...document.querySelectorAll("#who-grid .who-tile")];
function whoGridSync() {
  const j = MG.job, grid = $("#who-grid");
  if (!j || !grid) return;
  const d = whoDraft(j), ok = whoAgentOk(j.id), counts = { app: 0, agent: 0, me: 0 };
  let changes = 0;
  for (const b of whoTiles()) {
    const lock = !!b.dataset.locked, k = lock ? "app" : d.kinds[b.dataset.page] || "app", n = +b.dataset.i + 1;
    counts[k]++;
    if (!lock && k !== b.dataset.base) changes++;
    b.className = `who-tile k-${k}${lock ? " locked" : ""}${!lock && k !== b.dataset.base ? " changed" : ""}`;
    b.querySelector(".who-mark").textContent = lock ? "✓" : WHO_ICO[k];
    b.setAttribute("aria-label", lock ? t("who.tileLocked", { n }) : t("who.tile", { n, who: t("who." + k) }));
    b.title = lock ? t("who.lockedTip") : t("who.tile", { n, who: t("who." + k) });
  }
  $("#who-sum").textContent = t("who.sum", counts);
  /* hosted */
  const price = typeof window.whoPrice === "function" ? String(window.whoPrice(counts, j) || "") : "";   // (hosted: the price line)
  $("#who-price").textContent = price; $("#who-price").hidden = !price;
  /* /hosted */
  const all = grid.parentElement.querySelector('[data-who-all="agent"]');
  if (all) { all.setAttribute("aria-disabled", ok ? "false" : "true"); all.title = ok ? t("who.allTitle") : t("who.dimAgent"); all.classList.toggle("dim", !ok); }
  const save = $("#who-save");
  if (save) save.disabled = WHO.saving || (grid.dataset.choose !== "1" && !changes);
}
function whoWireGrid(el) {
  const grid = el.querySelector("#who-grid");
  const fold = el.querySelector("#who-grid-box"); if (fold) fold.open = WHO.gridOpen;
  grid.addEventListener("click", (e) => {
    const b = e.target.closest(".who-tile"); if (!b) return;
    if (Date.now() - WHO.kbAt < 400) return;   // (Shift + Space filled already; the button's own click follows it)
    whoTile(b, e.shiftKey);
  });
  grid.addEventListener("keydown", whoGridKey);
  el.querySelectorAll("[data-who-all]").forEach((b) => b.addEventListener("click", () => whoAll(b.dataset.whoAll)));
  el.querySelector('[data-who-act="save"]')?.addEventListener("click", whoSave);
}
// a click: the next mark (⚙ → 🤖 → ✍; 🤖 left out while no agent was ever seen); Shift: the pages from the last tile
// clicked to this one get the last tile's mark
function whoTile(b, shift) {
  const j = MG.job; if (!j) return;
  if (b.dataset.locked) { toast(tLater(t, "who.lockedTip"), false, 7000); return; }
  const d = whoDraft(j), tiles = whoTiles(), i = +b.dataset.i;
  if (shift && WHO.last >= 0 && WHO.last !== i && tiles[WHO.last]) {
    const k = d.kinds[tiles[WHO.last].dataset.page] || "app";
    for (let x = Math.min(i, WHO.last); x <= Math.max(i, WHO.last); x++) if (!tiles[x].dataset.locked) d.kinds[tiles[x].dataset.page] = k;
  } else {
    const order = whoAgentOk(j.id) ? WHO_KINDS : ["app", "me"], cur = d.kinds[b.dataset.page];
    d.kinds[b.dataset.page] = order[(order.indexOf(cur) + 1) % order.length];
    WHO.last = i;
  }
  whoGridSync();
}
function whoAll(k) {
  const j = MG.job; if (!j || !WHO_KINDS.includes(k)) return;
  if (k === "agent" && !whoAgentOk(j.id)) { toast(tLater(t, "who.dimAgent"), true, 6000); return; }
  const d = whoDraft(j);
  for (const b of whoTiles()) if (!b.dataset.locked) d.kinds[b.dataset.page] = k;
  whoGridSync();
}
// keyboard: arrows move between the tiles (up / down by a row as the grid wraps), Space / Enter change the mark (the
// button's own click), Shift + Space fills the range
function whoGridKey(e) {
  const b = e.target.closest?.(".who-tile"); if (!b) return;
  const tiles = whoTiles(), i = +b.dataset.i;
  if (e.key === " " && e.shiftKey) { e.preventDefault(); WHO.kbAt = Date.now(); whoTile(b, true); return; }
  const top = tiles[0]?.offsetTop ?? 0, cols = Math.max(1, tiles.findIndex((x) => x.offsetTop !== top) === -1 ? tiles.length : tiles.findIndex((x) => x.offsetTop !== top));
  const to = { ArrowRight: i + 1, ArrowLeft: i - 1, ArrowDown: i + cols, ArrowUp: i - cols, Home: 0, End: tiles.length - 1 }[e.key];
  if (to == null) return;
  e.preventDefault();
  tiles[Math.max(0, Math.min(tiles.length - 1, to))]?.focus();
}
// Start translating (Mix) / Save the choices: only the pages whose mark changed (an undecided page always does)
async function whoSave() {
  const j = MG.job, grid = $("#who-grid"); if (!j || !grid || WHO.saving) return;
  const d = whoDraft(j), pages = {};
  for (const b of whoTiles()) if (!b.dataset.locked && d.kinds[b.dataset.page] !== b.dataset.base) pages[b.dataset.page] = d.kinds[b.dataset.page];
  const n = Object.keys(pages).length, start = grid.dataset.choose === "1";
  if (!n) return;
  WHO.saving = true; whoGridSync();
  try {
    await whoSend(j.id, "who", { pages });
    toast(() => (start ? t("who.started") : tn("who.saved", n)), false, 6000);
    WHO.draft = null; WHO.last = -1;
    const gen0 = mgOpenGen;   // (as in whoFinish: a project the person opened meanwhile keeps the screen)
    await mgLoad(); if (mgOpenGen === gen0 && MG.job?.id === j.id) await mgOpen(j.id, true);
  } catch (e) { if (!e.stale) toast(() => (inCloud() && typeof cryptText === "function" ? cryptText(e) : e.message), true, 9000); }
  finally { WHO.saving = false; whoGridSync(); }
}

// ---- the project's style note (options.style_note): for its AI agent and for this app's translator alike
function whoNoteHtml() {
  if (!whoNoteOn()) return "";
  return `<details class="who-note-box" id="who-note-box"><summary data-who-key="nsum">${esc(t("who.noteH"))}</summary>
    <label for="who-pnote" class="who-label">${esc(t("who.noteLabel"))}</label>
    <textarea id="who-pnote" data-who-key="pnote" rows="3" maxlength="${WHO_NOTE_MAX}" placeholder="${esc(t("who.notePh"))}" aria-describedby="who-pnote-room who-pnote-goes"></textarea>
    <div class="who-note-row"><small class="hint who-room" id="who-pnote-room" hidden></small>
      <button type="button" class="ghost sm" data-who-key="nsave" data-who-act="nsave">${esc(t("who.noteSave"))}</button></div>
    <p class="mg-hint who-hint" id="who-pnote-goes">${esc(t("who.noteGoes"))}</p></details>`;
}
function whoWireNote(el) {
  const ta = el.querySelector("#who-pnote"), id = MG.job?.id;
  el.querySelector("#who-note-box").open = WHO.noteOpen;
  ta.addEventListener("input", () => { WHO.noteDirty = id; WHO.noteText = ta.value; whoRoom(ta, $("#who-pnote-room")); });
  el.querySelector('[data-who-act="nsave"]').addEventListener("click", whoNoteSave);
  // (a part drawn again, e.g. after a language switch, gets the words being written back)
  ta.value = WHO.noteDirty === id ? WHO.noteText : MG.job?.options?.style_note || "";
}
function whoNoteSync(j) {
  const ta = $("#who-pnote"), box = $("#who-note-box");
  if (!ta || !box) return;
  const stored = typeof j.options?.style_note === "string" ? j.options.style_note : "";
  if (WHO.noteDirty !== j.id && document.activeElement !== ta && ta.value !== stored) ta.value = stored;
  box.classList.toggle("has", !!stored);
  whoRoom(ta, $("#who-pnote-room"));
}
async function whoNoteSave() {
  const j = MG.job, ta = $("#who-pnote"); if (!j || !ta) return;
  const v = ta.value.trim();
  if (v.length > WHO_NOTE_MAX) { toast(tLater(t, "who.noteLong", { max: WHO_NOTE_MAX }), true); return; }
  try {
    const r = await whoSend(j.id, "style_note", { style_note: v });
    const kept = typeof r?.style_note === "string" ? r.style_note : v;
    if (MG.job?.id === j.id) MG.job.options = { ...(MG.job.options || {}), style_note: kept };
    WHO.noteDirty = ""; WHO.noteText = "";
    ta.value = kept;
    toast(tLater(t, kept ? "who.noteSaved" : "who.noteCleared"));
    whoRender();
  } catch (e) { if (!e.stale) toast(() => (inCloud() && typeof cryptText === "function" ? cryptText(e) : e.message), true, 9000); }
}

// ---------------------------------------------------------------- the Lines panel's counter (a ✍ / 🤖 page)
// "✍ 3 of 12 lines filled" / "🤖 translated 9 · lettered 7 of 12" beside the panel's line count (lines.js lnHead calls
// whoLinesHead). Counted as the server counts (transapp/who.py line_counts): lines with a source text that are not kept as
// drawn; filled = a translation that is not empty — here the fields as typed, saved or not, so it moves while you type.
// "lettered" is the server's (p.lines.lettered: the page drawn with the line's lettering in force).
function whoLinesCount(p) {
  let of = 0, filled = 0;
  for (const u of p.units || []) {
    if (!u.src) continue;
    const row = document.querySelector(`#mg-units .mg-unit[data-u="${CSS.escape(String(u.id))}"]`);
    const kp = row?.querySelector("input[data-keep]"), ta = row?.querySelector("textarea[data-tr]");
    if (kp ? kp.checked : u.keep) continue;
    of++;
    if (String(ta ? ta.value : u.tr || "").trim()) filled++;
  }
  return { of, filled };
}
window.whoLinesHead = () => {
  const el = $("#who-ln"); if (!el) return;
  const p = whoOn() && typeof MG !== "undefined" && MG.job ? mgCur() : null, k = p?.who;
  if (!p || (k !== "agent" && k !== "me")) { el.hidden = true; if (el.textContent) el.textContent = ""; return; }
  const c = whoLinesCount(p);
  const s = k === "me" ? t("who.lnMe", { done: c.filled, n: c.of })
    : t("who.lnAgent", { done: c.filled, lettered: Math.min(c.filled, Math.max(0, Number(p.lines?.lettered) || 0)), n: c.of });
  if (el.textContent !== s) el.textContent = s;   // (a polite live region: read out when it changes)
  el.hidden = !c.of;
  el.classList.toggle("all", c.of > 0 && c.filled === c.of);
};
// every change in the panel's fields (their own handlers are oninput / onchange): once a frame
let whoLnFrame = 0;
const whoLinesQueue = (e) => {
  if (!e.target?.closest?.("#mg-units") || whoLnFrame) return;
  whoLnFrame = requestAnimationFrame(() => { whoLnFrame = 0; window.whoLinesHead(); });
};
document.addEventListener("input", whoLinesQueue);
document.addEventListener("change", whoLinesQueue);

// ---------------------------------------------------------------- the list cover and ⚙ Settings
// " · 🤖 7/30 · ✍ 3/12 · ▦" after the state of a waiting project (projects.js mgStatusLine), else ""
window.whoBadge = (j) => {
  const aw = j?.awaiting;
  if (!j || j.state !== "awaiting" || !aw || typeof aw !== "object") return "";
  const n = (v) => Math.max(0, Number(v) || 0), out = [];
  if (n(aw.choose)) out.push(t("who.badgeChoose"));
  const a = aw.agent || {}, m = aw.me || {};
  if (n(a.pages_done) < n(a.pages)) out.push(t("who.badgeAgent", { done: n(a.lettered), n: n(a.lines) }));
  if (n(m.pages_done) < n(m.pages)) out.push(t("who.badgeMe", { done: n(m.filled), n: n(m.lines) }));
  return out.length ? " · " + out.join(" · ") : "";
};
// ⚙ Settings › New projects "Who translates new projects" (app.js settingsRender / settingsSave)
window.whoSetRender = () => {
  whoAgentSetRender();
  const row = $("#who-set-row");
  if (!row) return;
  const on = whoOn() && whoModes().length > 1;
  row.hidden = !on;
  if (!on) { row.innerHTML = ""; return; }
  const cur = whoModes().includes(APP.settings?.form?.who) ? APP.settings.form.who : "app";
  row.innerHTML = `<label for="set-who">${esc(t("who.setLabel"))}</label> <select id="set-who">${whoModes().map((m) => `<option value="${m}"${m === cur ? " selected" : ""}>${WHO_ICO[m]} ${esc(t("who." + m))}</option>`).join("")}</select>`;
};
window.whoSetValue = () => (whoOn() && $("#set-who") ? $("#set-who").value : null);

// ⚙ Settings › Agent connection, the local app: its agent connects through the MCP bridge on this computer (docs/MCP.md
// §3), not through the relay's box (hosted, web/agent.js), so the section gets its own part here: the state with its
// dot (● seen in the last 10 minutes, ○ not), then the agent connection (acFold below). app.js shows the section
// in the local app (whoAgentLocal); the top bar's "My AI Agent" button opens it there (web/agent_status.js click).
// (not before GET /api/info has answered: until then the hosted page looks like the local app)
const whoAgentLocal = () => !inCloud() && !!APP.info;
window.whoAgentLocal = whoAgentLocal;
function whoAgo(ms) {
  const s = Math.max(0, (Date.now() - ms) / 1000);
  let f;
  try { f = new Intl.RelativeTimeFormat(typeof UI_LANG === "string" ? UI_LANG : "en", { numeric: "auto" }); }
  catch (e) { f = new Intl.RelativeTimeFormat("en", { numeric: "auto" }); }
  return s < 60 ? f.format(0, "minute") : s < 3600 ? f.format(-Math.round(s / 60), "minute")
    : s < 48 * 3600 ? f.format(-Math.round(s / 3600), "hour") : f.format(-Math.round(s / 86400), "day");
}
// ---------------------------------------------------------------- 🤖 connect your own agent: the parts of both places
// One design in ⚙ Settings → Agent connection (here, the app on your own computer) and in the hosted 🤖 box's "Connect an
// agent" (web/agent.js): 💬 one line, the sentence for an agent that asks how (+ Copy), then the fold "Set it up by hand":
// the apps that take the address or the bridge in their own settings first, then one line per agent that runs commands,
// then the line for any other app. Words: WHO_I18N ac.* via acT (web/who_i18n.js). A local address (this page's origin) appears only
// inside the command blocks, never in a line meant for people.
// a path in a command line, quoted so that no shell expands or ends it: plain when it holds only safe characters, else
// in double quotes (a space, "<folder>"…); a POSIX path holding $ ` " \ or ! (which bash still reads inside double quotes)
// in single quotes, a ' in it written '\''; a Windows folder (backslashes) holding $ or ` (PowerShell reads them inside
// double quotes) in PowerShell's single quotes, a ' in it written ''
const acWin = (p) => p.includes("\\") && !p.includes("/");
const acSq = (s, win) => `'${s.replace(/'/g, win ? "''" : "'\\''")}'`;
const acQ = (p) => {
  const win = acWin(p);
  if ((win ? /^[A-Za-z0-9_.:\\@%+,=-]+$/ : /^[A-Za-z0-9_./:@%+,=-]+$/).test(p)) return p;
  return (win ? /[$`]/ : /[$`"\\!]/).test(p) ? acSq(p, win) : `"${p}"`;
};
// the bridge's file in the app's folder (a Windows folder keeps its backslashes); no folder known: "<folder>/…"
function acBridge(folder) {
  const f = folder || "<folder>", sep = folder && folder.includes("\\") && !folder.includes("/") ? "\\" : "/";
  return f.replace(/[\\/]+$/, "") + sep + "mcp" + sep + "willtoon_mcp.mjs";
}
/** The command lines: [label, line] per agent app. hosted: the willtoon.com address; local: the folder + this server. */
window.acCmds = (o) => {
  if (o.address !== undefined) {
    const a = o.address;
    return [["Claude Code", `claude mcp add --scope user --transport http willtoon ${a}`],
      ["Codex", `codex mcp add willtoon --url ${a}`],
      ["Gemini CLI", `gemini mcp add -s user --transport http willtoon ${a}`],
      ["VS Code · Copilot", `code --add-mcp '${JSON.stringify({ name: "willtoon", type: "http", url: a })}'`]];
  }
  const br = acBridge(o.folder), q = acQ(br), srv = o.server;
  return [["Claude Code", `claude mcp add --scope user --transport stdio willtoon -- node ${q} --server ${srv}`],
    ["Codex", `codex mcp add willtoon -- node ${q} --server ${srv}`],
    ["Gemini CLI", `gemini mcp add -s user willtoon node ${q} -- --server ${srv}`],
    ["VS Code · Copilot", `code --add-mcp ${acSq(JSON.stringify({ name: "willtoon", type: "stdio", command: "node", args: [br, "--server", srv] }), acWin(br))}`],
    [acT("ac.args"), `${q} --server ${srv}`],
    [acT("ac.json"), JSON.stringify({ mcpServers: { willtoon: { command: "node", args: [br, "--server", srv] } } })]];
};
/** A text to copy: <code class="ac-clip">; on a phone it shows its first lines and opens fully when tapped (acClipSet). */
window.acClip = (text, id = "") => `<code class="ac-clip"${id ? ` id="${id}"` : ""} data-ac-text><span class="ac-t">${esc(text)}</span></code>`;
const acCopyB = (copy, main) => `<button type="button" class="${main ? "ac-main " : ""}ghost sm" data-ac-copy>${esc(copy)}</button>`;
/** A line to copy and its Copy button (window.acCopyWire); main: the panel's first Copy (full-width accent on a phone). */
window.acLine = (text, copy, id = "", main = false) => `<div class="ac-line">${window.acClip(text, id)}${acCopyB(copy, main)}</div>`;
/** One row per app: its name, its line, Copy (a phone puts Copy on the name's row, the line below). */
window.acRows = (rows, copy) => rows.map(([lab, line]) => `<div class="ac-cmd ac-line"><span class="ac-lab">${esc(lab)}</span>${window.acClip(line)}${acCopyB(copy)}</div>`).join("");
// the phone's "tap to show all": only under 520 px is a text to copy a button (role, tab stop, aria-expanded); wider,
// the whole text shows and nothing is added (the one toggle of design A)
const acPhone = typeof matchMedia === "function" ? matchMedia("(max-width: 520px)") : null;
function acClipSet(root) {
  const on = !!acPhone?.matches;
  root.querySelectorAll(".ac-clip").forEach((c) => {
    if (on) { c.setAttribute("role", "button"); c.tabIndex = 0; if (!c.hasAttribute("aria-expanded")) c.setAttribute("aria-expanded", "false"); }
    else { c.removeAttribute("role"); c.removeAttribute("tabindex"); c.removeAttribute("aria-expanded"); }
  });
}
acPhone?.addEventListener?.("change", () => acClipSet(document));
/** The fold "Set it up by hand" around its body; open as the person left it (the part is drawn again on a change). */
window.acFold = (body, open) => `<details class="ac-fold"${open ? " open" : ""}><summary data-who-key="acfold">${esc(acT("ac.fold"))}</summary><div class="ac-body">${body}</div></details>`;
/** Copy buttons: the text before each button goes to the clipboard ("Copied." after it for a moment); no clipboard here:
 * the text is selected, to copy by hand. onFold(open) follows the fold's state; word: the "Copied." of the caller's table. */
window.acCopyWire = (root, onFold, word) => {
  acClipSet(root);
  root.querySelectorAll(".ac-clip").forEach((c) => {
    const tog = () => { if (c.getAttribute("role") === "button") c.setAttribute("aria-expanded", c.getAttribute("aria-expanded") === "true" ? "false" : "true"); };
    c.addEventListener("click", tog);
    c.addEventListener("keydown", (e) => { if ((e.key === "Enter" || e.key === " ") && c.getAttribute("role") === "button") { e.preventDefault(); tog(); } });
  });
  root.querySelectorAll("[data-ac-copy]").forEach((b) => b.addEventListener("click", async () => {
    const el = b.closest(".ac-line, .agent-addr")?.querySelector("[data-ac-text]"), v = el ? el.textContent : "";
    root.querySelectorAll(".ac-copied").forEach((s) => s.remove());
    try {
      await navigator.clipboard.writeText(v);
      const s = document.createElement("span"); s.className = "ac-copied"; s.setAttribute("role", "status"); s.textContent = word || acT("ac.copied");
      b.after(s); setTimeout(() => s.remove(), 2500);
    } catch (e) {
      if (el) { const r = document.createRange(); r.selectNodeContents(el); getSelection().removeAllRanges(); getSelection().addRange(r); }
    }
  }));
  const f = root.querySelector(".ac-fold");
  if (f && onFold) f.addEventListener("toggle", () => onFold(f.open));
};
let whoAcOpen = false;   // the Settings fold's state while the page is open
function whoAgentSetRender() {
  const box = $("#who-agent-set");
  if (!box) return;
  const on = whoAgentLocal();
  box.hidden = !on;
  // the relay box's row ("Open the agent connection") is the hosted page's: locally the top bar's button opens this section
  const relay = $("#set-agent-open")?.closest(".set-row");
  if (relay) relay.hidden = on;
  if (!on) { if (box.innerHTML) { box.innerHTML = ""; delete WHO.cache["who-agent-set"]; } return; }
  whoSub();   // (the words follow the agent, also without features.who)
  // the fold as the person left it, read before drawing (its "toggle" event comes a task later than the click)
  const shown = box.querySelector(".ac-fold");
  if (shown) whoAcOpen = shown.open;
  const g = whoAgentState(null);
  const say = g.state === "connected" ? t("who.agOn", { ago: whoAgo(g.lastSeen) })
    : g.state === "ready" ? t("who.agReady", { ago: whoAgo(g.lastSeen) }) : t("who.agOff");
  // the app's folder: GET /api/info `folder`, told only to this computer or behind the access key (transapp/server.py
  // install_folder); not told: "<folder>" in the lines and a sentence that asks the agent to find it
  const folder = typeof APP !== "undefined" && typeof APP.info?.folder === "string" ? APP.info.folder : "";
  const copy = t("who.agCopy");
  const apps = [["Claude Desktop", acT("ac.desk.claude")], [acT("ac.gptDesk"), acT("ac.desk.gpt")]];
  const body = `<h4 class="ac-h">${esc(acT("ac.deskH"))}</h4>
    <ul class="ac-apps">${apps.map(([n, l]) => `<li><b>${esc(n)}</b>: ${esc(l)}</li>`).join("")}<li>${esc(acT("ac.desk.browser"))}</li></ul>
    <h4 class="ac-h">${esc(acT("ac.cmdH"))}</h4>
    ${window.acRows(window.acCmds({ folder, server: location.origin }), copy)}
    ${folder ? "" : `<p class="ac-note">${esc(acT("ac.noFolder"))}</p>`}
    <p class="ac-note">${esc(acT("ac.keyL"))}</p>
    <p class="ac-other">${esc(acT("ac.otherL"))}</p>`;
  const html = `<p class="who-ag-state ${g.state}"><span class="who-dot" aria-hidden="true"></span>${esc(say)}</p>
    <p class="ac-lead"><span aria-hidden="true">💬 </span>${esc(acT("ac.leadL"))}</p>
    <p class="ac-intro">${esc(acT("ac.sayIntro"))}</p>
    ${window.acLine(folder ? acT("ac.sayL", { folder }) : acT("ac.sayL0"), copy, "who-ag-say", true)}
    ${window.acFold(body, whoAcOpen)}`;
  whoPart(box, html, (el) => window.acCopyWire(el, (open) => { whoAcOpen = open; }));
}
;
// /static/draw_i18n.js
// SPDX-License-Identifier: AGPL-3.0-only
// The words of the 🎨 drawing editor (web/draw.js) in English, Japanese and Korean: the same keys in all three
// (tests/ui_draw.js checks it). The page's language comes from web/i18n.js (uiLang), else <html lang>, else English
// (as web/frames_i18n.js does). Wording rule: Willtoon translates comics; nothing here says it makes pictures.
"use strict";
const DRAW_I18N = {
  en: {
    "sw.draw": "Draw",
    "sw.drawTitle": "Paint on this page: fill, brush, eraser and frame shapes, on layers above the translated page",
    "sw.notYet": "The page needs its translated picture first",
    "straight": "Straight line",
    "straightTitle": "Draw straight lines: drag from one end to the other; a click joins the last end to that point. Shift while drawing does the same without this switch.",
    "st.pickedW": "Colour {c} taken; the line there is about {w} px wide.",
    "useWidth": "Use {w} px",
    "st.straight": "Straight line: {w} px long",
    "ed.tools": "Drawing tools",
    "ed.stage": "The page. Arrow keys move the cross (Shift: faster), Enter uses the tool there.",
    "tool.fill": "Fill",
    "tool.fillTitle": "Click inside an area to fill it with the colour",
    "tool.brush": "Brush",
    "tool.brushTitle": "Paint with the colour",
    "tool.eraser": "Eraser",
    "tool.eraserTitle": "Erase where you drag",
    "tool.frames": "Frame shapes",
    "tool.framesTitle": "Panel borders as shapes: move their corners, change thickness and colour",
    "tool.pan": "Scroll",
    "tool.panTitle": "Move the page with a finger or the mouse; nothing is drawn",
    "undo": "Undo",
    "undoTitle": "Undo (Ctrl+Z)",
    "redo": "Redo",
    "redoTitle": "Redo (Ctrl+Shift+Z)",
    "zoom": "Zoom",
    "zoomTitle": "Show the page {n} times as big",
    "save": "Save",
    "saveTitle": "Save this page's drawing",
    "clear": "Remove",
    "clearTitle": "Remove this page's drawing",
    "done": "Done drawing",
    "color": "Colour",
    "colorField": "Colour field",
    "swatch": "Colour {c}",
    "pick": "From the page",
    "pickTitle": "Take a colour from the page: click a place on it (key I, or Alt + click)",
    "gap": "Gap tolerance",
    "gapTitle": "Openings in a line up to about twice this many pixels count as closed",
    "mode": "Fill mode",
    "mode.keep": "Keep the lines",
    "mode.keepTitle": "The colour goes under the page's lines and letters: they stay visible",
    "mode.cover": "Cover",
    "mode.coverTitle": "The colour covers the area completely",
    "size": "Size",
    "ekind": "Eraser kind",
    "ekind.paper": "To paper",
    "ekind.paperTitle": "Paints paper white over the page's own drawing and removes your edits there",
    "ekind.edits": "My edits only",
    "ekind.editsTitle": "Removes only your painting: the page shows through again",
    "shape": "Shape",
    "shape.none": "No shape chosen",
    "shape.n": "Shape {n}",
    "shape.panel": "Shape {n} (panel {p})",
    "panel": "Panel",
    "panel.n": "Panel {n}",
    "panel.none": "No panel borders on this page",
    "fromPanel": "Shape from this panel",
    "fromPanelTitle": "The panel's border becomes a shape with its measured thickness and colour; the old border is painted over",
    "newShape": "+ New shape",
    "newShapeTitle": "A new four-cornered shape in the middle of what you see",
    "addCorner": "+ Corner",
    "addCornerTitle": "Add a corner after the chosen one",
    "delCorner": "− Corner",
    "delCornerTitle": "Remove the chosen corner (at least 3 stay)",
    "delShape": "Remove shape",
    "delShapeTitle": "Remove the chosen shape (Del)",
    "nudge.label": "Move the chosen corner, else the whole shape (arrow keys on a corner do the same)",
    "nudge.left": "Move left",
    "nudge.up": "Move up",
    "nudge.down": "Move down",
    "nudge.right": "Move right",
    "width": "Thickness",
    "fcolor": "Line colour",
    "cover": "Paint over the old border",
    "corner": "Corner {k} of shape {n}",
    "st.loading": "Loading the page…",
    "st.busy": "Working…",
    "st.saving": "Saving…",
    "st.saved": "Saved.",
    "st.unsaved": "Unsaved drawing",
    "st.filled": "Filled {n} px.",
    "st.leak": "This filled almost the whole page: undo, or raise the gap tolerance.",
    "st.nothing": "Nothing to fill there.",
    "st.picked": "Colour {c} taken.",
    "st.pickNow": "Click the page to take a colour (Esc: cancel).",
    "st.staleSize": "This drawing was made for another size of this page: its pictures are not shown, its frame shapes are kept. Save replaces it.",
    "st.slow": "Drawing runs in the page itself here (it may pause on a big page).",
    "stale.ask": "This page's drawing was saved from somewhere else meanwhile (an agent or another tab).\nOK: keep mine and save over it.\nCancel: load that one (my unsaved drawing is dropped).",
    "clear.ask": "Remove this page's drawing? (Undo brings it back.)",
    "toast.saveFail": "Could not save the drawing: {msg}",
    "toast.loadFail": "Could not open the drawing: {msg}",
    "toast.removed": "This page's drawing was removed.",
    "cloud.stale": "This page's drawing was saved from somewhere else meanwhile: read it again.",
    "cloud.upFail": "A part of the drawing could not be uploaded. Check the connection and save again.",
    "cloud.mismatch": "A part of this page's drawing does not match its saved list (a save was cut off, or ran in two places at once) and is left out. Save writes the whole drawing again.",
    "cloud.badPicture": "A layer is not a picture of this page's size.",
    "cloud.refused": "The service refused this drawing ({code}). Reload the page and try again.",
    "cloud.bad_page": "This page is no longer in the project.",
    "cloud.draw_too_large": "A layer of this drawing is over {max_mb} MB, more than the service keeps.",
    "cloud.draw_full": "This project's drawings would be over {max_mb} MB. Remove the drawing of some pages first.",
    "cloud.deleting": "This project is being deleted.",
    "cloud.rate_limited_draw": "Too many saves in a short time. Wait a minute, then save again.",
  },
  ja: {
    "sw.draw": "描く",
    "sw.drawTitle": "このページに描きます。塗りつぶし、ブラシ、消しゴム、枠線の図形を、訳したページの上のレイヤーに重ねて使えます。",
    "sw.notYet": "先に翻訳済みのページ画像が必要です",
    "straight": "直線",
    "straightTitle": "直線を引きます。端から端へドラッグします。クリックすると、前の線の終わりからその点までつなぎます。このスイッチなしでも、描くときに Shift を押せば同じです。",
    "st.pickedW": "色 {c} を取りました。そこの線の太さは約 {w} px です。",
    "useWidth": "{w} px を使う",
    "st.straight": "直線: 長さ {w} px",
    "ed.tools": "描画ツール",
    "ed.stage": "ページです。矢印キーで十字カーソルを動かし（Shift: 速く）、Enter でその場所にツールを使います。",
    "tool.fill": "塗りつぶし",
    "tool.fillTitle": "領域の中をクリックすると、その色で塗りつぶします",
    "tool.brush": "ブラシ",
    "tool.brushTitle": "その色で塗ります",
    "tool.eraser": "消しゴム",
    "tool.eraserTitle": "ドラッグした所を消します",
    "tool.frames": "枠線の図形",
    "tool.framesTitle": "コマの枠線を図形にします。角を動かし、太さと色を変えられます",
    "tool.pan": "スクロール",
    "tool.panTitle": "指やマウスでページを動かします。何も描きません",
    "undo": "元に戻す",
    "undoTitle": "元に戻す（Ctrl+Z）",
    "redo": "やり直す",
    "redoTitle": "やり直す（Ctrl+Shift+Z）",
    "zoom": "拡大",
    "zoomTitle": "ページを {n} 倍で表示します",
    "save": "保存",
    "saveTitle": "このページの描画を保存します",
    "clear": "削除",
    "clearTitle": "このページの描画を削除します",
    "done": "描画を終了",
    "color": "色",
    "colorField": "色の選択",
    "swatch": "色 {c}",
    "pick": "ページから",
    "pickTitle": "ページから色を取ります。ページ上の取りたい場所をクリック（I キー、または Alt + クリック）",
    "gap": "すき間の許容",
    "gapTitle": "線のすき間がこのピクセル数の約 2 倍までなら、閉じているとみなします",
    "mode": "塗り方",
    "mode.keep": "線を残す",
    "mode.keepTitle": "色はページの線と文字の下に入り、線と文字は見えたままです",
    "mode.cover": "覆う",
    "mode.coverTitle": "色で領域を完全に覆います",
    "size": "大きさ",
    "ekind": "消しゴムの種類",
    "ekind.paper": "紙の色に",
    "ekind.paperTitle": "ページ自体の絵の上を紙の白で塗り、その場所の自分の描画も消します",
    "ekind.edits": "自分の描画だけ",
    "ekind.editsTitle": "自分で塗った部分だけを消し、下のページが再び見えるようになります",
    "shape": "図形",
    "shape.none": "図形を選んでいません",
    "shape.n": "図形 {n}",
    "shape.panel": "図形 {n}（コマ {p}）",
    "panel": "コマ",
    "panel.n": "コマ {n}",
    "panel.none": "このページにはコマ枠がありません",
    "fromPanel": "このコマを図形にする",
    "fromPanelTitle": "コマの枠線を、計測した太さと色の図形にします。元の枠線は上から塗りつぶされます",
    "newShape": "+ 新しい図形",
    "newShapeTitle": "見えている範囲の中央に、角が 4 つの図形を作ります",
    "addCorner": "+ 角",
    "addCornerTitle": "選んだ角の次に角を足します",
    "delCorner": "− 角",
    "delCornerTitle": "選んだ角を消します（3 つは残ります）",
    "delShape": "図形を消す",
    "delShapeTitle": "選んだ図形を消します（Del）",
    "nudge.label": "選んだ角を動かします。角を選んでいない場合は図形全体を動かします（角の選択中に矢印キーでも同じです）",
    "nudge.left": "左へ動かす",
    "nudge.up": "上へ動かす",
    "nudge.down": "下へ動かす",
    "nudge.right": "右へ動かす",
    "width": "太さ",
    "fcolor": "線の色",
    "cover": "元の枠線を塗りつぶす",
    "corner": "図形 {n} の角 {k}",
    "st.loading": "ページを読み込んでいます…",
    "st.busy": "処理中…",
    "st.saving": "保存しています…",
    "st.saved": "保存しました。",
    "st.unsaved": "保存していない描画があります",
    "st.filled": "{n} px を塗りました。",
    "st.leak": "ページのほぼ全体が塗られました。元に戻すか、すき間の許容を上げてください。",
    "st.nothing": "そこには塗れる場所がありません。",
    "st.picked": "色 {c} を取りました。",
    "st.pickNow": "ページをクリックして色を取ります（Esc: キャンセル）。",
    "st.staleSize": "この描画は、このページの別の大きさのときに描かれました。画像は表示せず、枠線の図形は残します。保存で置き換わります。",
    "st.slow": "ここでは描画をページ自体で処理します（大きなページでは一時的に止まることがあります）。",
    "stale.ask": "このページの描画が、その間に別の場所（エージェントや別のタブ）から保存されました。\nOK: 自分の描画を残して上書き保存します。\nキャンセル: 保存されたものを読み込みます（未保存の自分の描画は破棄されます）。",
    "clear.ask": "このページの描画を削除しますか？（元に戻すで戻せます）",
    "toast.saveFail": "描画を保存できませんでした: {msg}",
    "toast.loadFail": "描画を開けませんでした: {msg}",
    "toast.removed": "このページの描画を削除しました。",
    "cloud.stale": "このページの描画が、その間に別の場所から保存されました。もう一度読み込んでください。",
    "cloud.upFail": "描画の一部をアップロードできませんでした。接続を確認して、もう一度保存してください。",
    "cloud.mismatch": "このページの描画の一部が保存された一覧と合わないため、表示していません（保存が途中で切れたか、2 か所で同時に保存されました）。保存で描画全体をもう一度書き込みます。",
    "cloud.badPicture": "レイヤーがこのページの大きさの画像ではありません。",
    "cloud.refused": "サービスがこの描画を受け付けませんでした（{code}）。ページを再読み込みして、もう一度お試しください。",
    "cloud.bad_page": "このページはもうプロジェクトにありません。",
    "cloud.draw_too_large": "この描画のレイヤーが {max_mb} MB を超えており、サービスが保存できる上限を上回っています。",
    "cloud.draw_full": "このプロジェクトの描画が {max_mb} MB を超えてしまいます。先にいくつかのページの描画を削除してください。",
    "cloud.deleting": "このプロジェクトは削除中です。",
    "cloud.rate_limited_draw": "短い間に保存が多すぎます。1分待ってから、もう一度保存してください。",
  },
  ko: {
    "sw.draw": "그리기",
    "sw.drawTitle": "이 페이지에 직접 그려요. 채우기, 붓, 지우개, 테두리 도형으로 번역한 페이지 위의 레이어에 작업해요.",
    "sw.notYet": "먼저 번역된 페이지 이미지가 있어야 해요.",
    "straight": "직선",
    "straightTitle": "직선을 그려요. 한쪽 끝에서 다른 끝까지 끌어요. 클릭하면 이전 선의 끝에서 그 점까지 이어져요. 이 스위치를 켜지 않아도 Shift를 누른 채 그리면 똑같이 작동해요.",
    "st.pickedW": "{c} 색상을 가져왔어요. 그곳의 선 굵기는 약 {w} px예요.",
    "useWidth": "{w} px 쓰기",
    "st.straight": "직선: 길이 {w} px",
    "ed.tools": "그리기 도구",
    "ed.stage": "페이지예요. 화살표 키로 십자선을 옮기고(Shift: 빠르게), Enter로 그 자리에 도구를 써요.",
    "tool.fill": "채우기",
    "tool.fillTitle": "영역 안을 클릭하면 그 색으로 채워요",
    "tool.brush": "붓",
    "tool.brushTitle": "그 색으로 칠해요",
    "tool.eraser": "지우개",
    "tool.eraserTitle": "드래그한 곳을 지워요",
    "tool.frames": "테두리 도형",
    "tool.framesTitle": "칸 테두리를 도형으로 만들어요. 모서리를 옮기고 두께와 색을 바꿀 수 있어요",
    "tool.pan": "스크롤",
    "tool.panTitle": "손가락이나 마우스로 페이지를 움직여요. 아무것도 그리지 않아요",
    "undo": "실행 취소",
    "undoTitle": "실행 취소(Ctrl+Z)",
    "redo": "다시 실행",
    "redoTitle": "다시 실행(Ctrl+Shift+Z)",
    "zoom": "확대",
    "zoomTitle": "페이지를 {n}배로 보여 줘요",
    "save": "저장",
    "saveTitle": "이 페이지에 그린 것을 저장해요",
    "clear": "그림 지우기",
    "clearTitle": "이 페이지에 그린 것을 지워요",
    "done": "그리기 끝내기",
    "color": "색",
    "colorField": "색 고르기",
    "swatch": "색 {c}",
    "pick": "페이지에서",
    "pickTitle": "페이지에서 색을 가져와요. 페이지의 한 곳을 클릭 (I 키, 또는 Alt + 클릭)",
    "gap": "틈 허용",
    "gapTitle": "선의 틈이 이 픽셀 수의 약 2배까지면 닫힌 것으로 봐요",
    "mode": "채우는 방식",
    "mode.keep": "선 살리기",
    "mode.keepTitle": "색이 페이지의 선과 글자 아래로 들어가서 선과 글자가 그대로 보여요",
    "mode.cover": "덮기",
    "mode.coverTitle": "색이 영역을 완전히 덮어요",
    "size": "크기",
    "ekind": "지우개 종류",
    "ekind.paper": "종이 색으로",
    "ekind.paperTitle": "페이지 자체의 그림 위를 종이 흰색으로 칠하고 그 자리의 내 편집도 지워요",
    "ekind.edits": "내 편집만",
    "ekind.editsTitle": "내가 칠한 것만 지워서 페이지가 다시 보여요",
    "shape": "도형",
    "shape.none": "고른 도형 없음",
    "shape.n": "도형 {n}",
    "shape.panel": "도형 {n}({p}번 칸)",
    "panel": "칸",
    "panel.n": "{n}번 칸",
    "panel.none": "이 페이지에는 칸 테두리가 없어요.",
    "fromPanel": "이 칸으로 도형 만들기",
    "fromPanelTitle": "측정한 두께와 색을 적용해 칸 테두리를 도형으로 만들어요. 원래 테두리는 덮어 칠해요.",
    "newShape": "+ 새 도형",
    "newShapeTitle": "보이는 범위 가운데에 모서리가 4개인 도형을 만들어요",
    "addCorner": "+ 모서리",
    "addCornerTitle": "고른 모서리 다음에 모서리를 추가해요",
    "delCorner": "− 모서리",
    "delCornerTitle": "고른 모서리를 지워요(3개는 남아요)",
    "delShape": "도형 지우기",
    "delShapeTitle": "고른 도형을 지워요(Del)",
    "nudge.label": "선택한 모서리를 옮겨요. 없으면 도형 전체를 옮겨요(모서리에서 화살표 키도 같아요)",
    "nudge.left": "왼쪽으로 옮기기",
    "nudge.up": "위로 옮기기",
    "nudge.down": "아래로 옮기기",
    "nudge.right": "오른쪽으로 옮기기",
    "width": "두께",
    "fcolor": "선 색",
    "cover": "원래 테두리 덧칠하기",
    "corner": "도형 {n}의 모서리 {k}",
    "st.loading": "페이지를 불러오고 있어요…",
    "st.busy": "처리하고 있어요…",
    "st.saving": "저장하고 있어요…",
    "st.saved": "저장했어요.",
    "st.unsaved": "저장하지 않은 그림이 있어요",
    "st.filled": "{n} px를 채웠어요.",
    "st.leak": "페이지 거의 전체가 채워졌어요. 되돌리거나 틈 허용을 올려 주세요.",
    "st.nothing": "거기에는 채울 곳이 없어요.",
    "st.picked": "{c} 색을 가져왔어요.",
    "st.pickNow": "페이지를 클릭해 색을 가져오세요(Esc: 취소).",
    "st.staleSize": "이 그림은 이 페이지가 다른 크기일 때 그려졌어요. 그림은 표시하지 않고 테두리 도형은 유지해요. 저장하면 덮어써요.",
    "st.slow": "여기서는 그리기를 페이지 안에서 처리해요(큰 페이지에서는 잠깐 멈출 수 있어요).",
    "stale.ask": "그 사이에 이 페이지의 그림이 다른 곳(에이전트나 다른 탭)에서 저장됐어요.\n확인: 내 것을 남기고 덮어써서 저장해요.\n취소: 그쪽 것을 불러와요(저장하지 않은 내 그림은 없어져요).",
    "clear.ask": "이 페이지의 그림을 지울까요? (실행 취소로 되돌릴 수 있어요.)",
    "toast.saveFail": "그림을 저장하지 못했어요: {msg}",
    "toast.loadFail": "그림을 열지 못했어요: {msg}",
    "toast.removed": "이 페이지에 그린 것을 지웠어요.",
    "cloud.stale": "그 사이에 이 페이지의 그림이 다른 곳에서 저장됐어요. 다시 불러와 주세요.",
    "cloud.upFail": "그림의 일부를 업로드하지 못했어요. 연결을 확인하고 다시 저장해 주세요.",
    "cloud.mismatch": "이 페이지 그림의 일부가 저장된 목록과 맞지 않아서 빼고 보여 줘요(저장이 중간에 끊겼거나 두 곳에서 동시에 저장됐어요). 저장하면 그림 전체를 다시 써요.",
    "cloud.badPicture": "레이어가 이 페이지 크기의 그림이 아니에요.",
    "cloud.refused": "서비스가 이 그림을 거부했어요({code}). 페이지를 새로 고친 뒤 다시 시도해 보세요.",
    "cloud.bad_page": "이 페이지는 이제 프로젝트에 없어요.",
    "cloud.draw_too_large": "이 그림의 레이어가 {max_mb} MB를 넘어 서비스가 보관할 수 있는 크기를 초과했어요.",
    "cloud.draw_full": "이 프로젝트의 그림이 {max_mb}MB를 넘게 돼요. 먼저 몇 페이지의 그림을 지워 주세요.",
    "cloud.deleting": "이 프로젝트를 삭제하는 중이에요.",
    "cloud.rate_limited_draw": "짧은 시간에 저장이 너무 많아요. 1분 기다린 뒤 다시 저장해 주세요.",
  },
};
const DRAW_LANGS = ["en", "ja", "ko"];
/** The language now: the page's (web/i18n.js uiLang), else <html lang>, else English. */
function drLang() {
  if (typeof i18nTableLang === "function") return i18nTableLang("DRAW_I18N", DRAW_I18N);   // web/i18n.js: uiLang, <html lang>
  const h = String(document.documentElement.lang || "");
  return DRAW_I18N[h] ? h : "en";
}
/** dt("shape.n", {n}) in the language now; English, then the key itself, when a word is missing. */
function dt(key, vars) {
  let s = (typeof i18nTableWord === "function" ? i18nTableWord("DRAW_I18N", DRAW_I18N, drLang(), key) : undefined) ?? DRAW_I18N.en[key] ?? key;
  if (vars) s = s.replace(/\{(\w+)\}/g, (m, k) => (k in vars ? String(vars[k]) : m));
  return s;
}
;
// /static/draw.js
// SPDX-License-Identifier: AGPL-3.0-only
// 🎨 The drawing editor of a page (spec: page drawing edits §1, §2, §4): bucket fill with gap tolerance, brush, eraser and
// panel borders as frame shapes, all on three layers above the translated page (`mul` multiplied, `top` and `frames` laid
// over it); the lettered page itself never changes. Every pixel operation runs in the shared core (web/mcp/draw_core.mjs)
// through web/draw_worker.mjs, in a module Worker so that a fill of a big page does not freeze the page (in the page
// itself when no Worker may start). This file adds only the pointers, the canvases and the controls.
// Hooked into projects.js by: mgRender -> drRender() (the 🎨 button and the layers over the viewer's page), the reader's
// pictures -> drOverlays(), mgApply -> drBeforeApply() (💾 Apply saves the drawing too), mgWipe -> drWipe().
// Storage goes through window.drawStore (list / load / save / clear / undo); this file sets the local app's routes
// (docs: spec §3) unless another file (the hosted service) set its own first. Unsaved drawing is an unsaved edit of the
// page (MG.dirty), so leaving the page asks first, as for lines and frames. Words: web/draw_i18n.js (dt).
// Positions on screen go through the CSSOM (el.style), never style="…" in HTML: the site's Content-Security-Policy.
"use strict";
const DR_ENGINE_URL = "/static/draw_worker.mjs";
const DR_PARTS = ["mul", "top", "frames"];
const DR_SWATCHES = ["#000000", "#ffffff", "#f6d7b8", "#e0524a", "#f2b632", "#4caf50", "#3b82f6", "#8b5cf6", "#9ca3af"];
// undo: at least 30 steps per page; older steps go when the steps' memory passes 256 MB (a step keeps only the region it
// changed, packed as runs of equal pixels) or past 200 steps
const DR_UNDO_MIN = 30, DR_UNDO_MAX = 200, DR_UNDO_BYTES = 256 * 1048576;
const DR_ZOOMS = [1, 2, 4];
const DR_HEX = /^#[0-9a-f]{6}$/;
// ed: the open page's drawing {key "job|page", job, page, idx, v, w, h, rev, frames, sel (shape id), corner, undo, redo,
// bytes, saved (the undo step id that matches the store), cv: the screen's canvases, ready, …}
// straight: the "Straight line" switch of the brush and the erasers (Shift while drawing does the same)
const DR = { ed: null, open: false, tool: "fill", color: "#e0524a", gap: 2, mode: "keep", size: 12, esize: 30, ekind: "paper", straight: false,
  zoom: 1, pop: false, popBy: "", said: 0, quiet: false, shown: "", eng: null, mod: null, wired: false, queue: Promise.resolve(), drag: null, cur: null, picking: false,
  lists: new Map(), cache: new Map(), seq: 0, ovSeq: 0, built: false };

// ---------------------------------------------------------------- the engine (a module Worker, else the page itself)
const drErr = (code, msg) => Object.assign(new Error(msg || code), { code });
function drMod() { return DR.mod || (DR.mod = import(DR_ENGINE_URL)); }
function drEngine() { return DR.eng || (DR.eng = drStartEngine()); }
async function drStartEngine() {
  if (typeof Worker === "function") {
    let w = null;
    try {
      w = new Worker(DR_ENGINE_URL, { type: "module" });
      const pend = new Map(); let n = 0, dead = "";
      const fail = (why) => { dead = why || "the drawing engine stopped"; pend.forEach((p) => p.bad(drErr("engine", dead))); pend.clear(); };
      w.onmessage = (e) => { const p = pend.get(e.data?.id); if (!p) return; pend.delete(e.data.id); if (e.data.ok) p.ok(e.data.r); else p.bad(drErr(e.data.code, e.data.message)); };
      w.onerror = (e) => { e.preventDefault?.(); fail(e.message); };
      const call = (op, args = {}, tr = []) => (dead ? Promise.reject(drErr("engine", dead))
        : new Promise((ok, bad) => { const id = ++n; pend.set(id, { ok, bad }); w.postMessage({ id, op, ...args }, tr); }));
      await Promise.race([call("ping"), new Promise((ok, bad) => setTimeout(() => bad(drErr("engine", "no answer")), 8000))]);
      return { call, kind: "worker" };
    } catch (e) { try { w?.terminate(); } catch (e2) { /* gone */ } }   // no Worker allowed here: the page runs the core
  }
  const m = await drMod();
  return { call: async (op, args = {}) => (await m.handle({ op, ...args })).r, kind: "page" };
}
async function drCall(op, args, tr) { return (await drEngine()).call(op, args, tr); }
// one operation after the other (an answer may wait for the next frame; the layers must not change under a save)
function drQ(fn) { const p = DR.queue.then(fn, fn); DR.queue = p.catch(() => {}); return p; }

// ---------------------------------------------------------------- pictures
const drCopy = (o) => JSON.parse(JSON.stringify(o));
function drCanvas(w, h, data) {
  const c = document.createElement("canvas"); c.width = w; c.height = h;
  if (data) c.getContext("2d").putImageData(new ImageData(new Uint8ClampedArray(data), w, h), 0, 0);
  return c;
}
/** A layer as RGBA bytes of w × h (or null): ImageData / {width, height, data} as they are, a PNG Blob through the
 * engine's exact reader, an ImageBitmap / canvas / picture through a canvas (half-transparent colours may round by a few). */
async function drRGBA(v, w, h) {
  if (!v) return null;
  let pic = null;
  if (v.data && v.width) pic = v;
  else if (typeof Blob !== "undefined" && v instanceof Blob) {
    pic = await (await drMod()).pngDecode(new Uint8Array(await v.arrayBuffer()));
    if (!pic) v = await createImageBitmap(v, { premultiplyAlpha: "none", colorSpaceConversion: "none" });
  }
  if (!pic) {
    const c = drCanvas(v.naturalWidth || v.width, v.naturalHeight || v.height), x = c.getContext("2d", { willReadFrequently: true });
    x.drawImage(v, 0, 0); pic = x.getImageData(0, 0, c.width, c.height);
  }
  if (pic.width !== w || pic.height !== h) return null;
  return new Uint8ClampedArray(pic.data);
}
/** The frame shapes as stored, checked: numbers through Number, colours "#rrggbb", 3 – 24 corners; anything else is left out. */
function drFramesOk(list) {
  const pt = (p) => (Array.isArray(p) && p.length === 2 && p.every((v) => Number.isFinite(Number(v))) ? [Number(p[0]), Number(p[1])] : null);
  const outline = (a) => (Array.isArray(a) && a.length >= 3 && a.length <= 24 && a.every(pt) ? a.map(pt) : null);
  const seen = new Set();
  return (Array.isArray(list) ? list : []).map((f) => {
    if (!f || typeof f !== "object") return null;
    const id = Number(f.id), pts = outline(f.pts), width = Number(f.width), color = String(f.color || "#000000").toLowerCase();
    if (!Number.isInteger(id) || id < 0 || seen.has(id) || !pts || !(width >= 1 && width <= 60) || !DR_HEX.test(color)) return null;
    seen.add(id);
    const panel = f.panel == null ? null : Number.isInteger(Number(f.panel)) ? Number(f.panel) : null;
    const cover = f.cover == null ? null : outline(f.cover), cw = Number(f.cover_width);
    return { id, panel, pts, width, color, cover, cover_width: cover ? (cw >= 1 && cw <= 120 ? cw : Math.min(120, width + 2)) : Math.min(120, width + 2) };
  }).filter(Boolean);
}

// ---------------------------------------------------------------- the local app's store
const drPath = (cid, page) => `/api/projects/${encodeURIComponent(cid)}/draw/${encodeURIComponent(page)}`;
function drStoreErr(e) { if (e?.status === 409 && e.body?.code === "stale") e.code = "stale"; else if (e?.body?.code) e.code = e.body.code; return e; }
function drB64(blob) {
  return new Promise((ok, bad) => { const r = new FileReader(); r.onload = () => ok(String(r.result).split(",", 2)[1] || ""); r.onerror = () => bad(r.error); r.readAsDataURL(blob); });
}
async function drFetchLayer(addr, raw) {
  let r;
  try { r = await fetch(apiUrl(addr), { headers: accessHeaders() }); } catch (e) { throw new Error(t("toast.netFail")); }
  if (!r.ok) throw drErr("load", `${r.status}`);
  const blob = await r.blob();
  if (raw) {
    const p = await (await drMod()).pngDecode(new Uint8Array(await blob.arrayBuffer()));
    if (p) return new ImageData(p.data, p.width, p.height);
  }
  return createImageBitmap(blob, { premultiplyAlpha: "none", colorSpaceConversion: "none" });
}
const drLocalStore = {
  /** projectId -> Map(page -> rev) of the pages that carry a drawing (the project detail's `draw`) */
  async list(cid) {
    const j = MG.job?.id === cid ? MG.job : await api(`/api/projects/${encodeURIComponent(cid)}`);
    return new Map((j.pages || []).filter((p) => Number(p.draw) > 0).map((p) => [String(p.name), Number(p.draw)]));
  },
  /** -> {rev, w, h, frames, layers: {mul, top, frames: ImageBitmap | null}, undo, stale_size?}; with {raw: true} the layers
   * come as ImageData with their exact stored pixels (the editor's own reading) */
  async load(cid, page, o = {}) {
    let m;
    try { m = await api(drPath(cid, page)); } catch (e) { throw drStoreErr(e); }
    const layers = {};
    for (const k of DR_PARTS) { const a = m.layers?.[k]; layers[k] = typeof a === "string" && a.startsWith("/api/") ? await drFetchLayer(a, !!o.raw) : null; }
    return { rev: Number(m.rev) || 0, w: Number(m.w) || null, h: Number(m.h) || null, frames: drFramesOk(m.frames), layers, undo: !!m.undo,
      ...(m.stale_size ? { stale_size: true } : {}) };
  },
  /** {base_rev, w, h, frames, layers: {mul, top, frames: PNG Blob | null (remove) | undefined (unchanged)}} -> {rev};
   * an error with code "stale" when the stored rev is no longer base_rev */
  async save(cid, page, b) {
    const body = { base_rev: b.base_rev };
    if (b.frames !== undefined) body.frames = b.frames;
    for (const k of DR_PARTS) {
      const v = b.layers?.[k], name = k === "frames" ? "frames_png" : k;
      if (v === null) body[name] = null; else if (v) body[name] = await drB64(v);
    }
    try { const r = await putJSON(drPath(cid, page), body); return { rev: Number(r.rev) }; } catch (e) { throw drStoreErr(e); }
  },
  async clear(cid, page) {
    try { const r = await api(drPath(cid, page), { method: "DELETE" }); return { rev: Number(r.rev) }; } catch (e) { throw drStoreErr(e); }
  },
  async undo(cid, page) {
    try { const r = await postJSON(drPath(cid, page) + "/undo", {}); return { rev: Number(r.rev) }; }
    catch (e) { drStoreErr(e); if (e.code === "no_undo") return null; throw e; }
  },
};
if (!window.drawStore) window.drawStore = drLocalStore;
// the online service needs its own store (sealed layers through upload links): until a file sets one, no 🎨 there
const drStoreOk = () => !inCloud() || (!!window.drawStore && window.drawStore !== drLocalStore);

/** The flattened page (page × mul, then top, then frames: the core's composite) as a PNG Blob. page: an ImageBitmap,
 * canvas, picture or ImageData; layers: {mul, top, frames} each ImageBitmap / ImageData / PNG Blob / null. */
window.drawFlatten = async (pg, layers = {}) => {
  const w = pg.naturalWidth || pg.width, h = pg.naturalHeight || pg.height;   // (a picture element: its own pixels, not its size on screen)
  let data;
  if (pg.data && pg.width) data = pg.data;
  else { const c = drCanvas(w, h), x = c.getContext("2d", { willReadFrequently: true }); x.drawImage(pg, 0, 0); data = x.getImageData(0, 0, w, h).data; }
  const L = {};
  for (const k of DR_PARTS) { const d = await drRGBA(layers?.[k], w, h); L[k] = d ? { width: w, height: h, data: d } : null; }
  return (await drMod()).flattenPNG({ width: w, height: h, data }, L);
};

// ---------------------------------------------------------------- the layers over the viewer's, pair view's and reader's pages
async function drRevOf(cid, page) {
  /* hosted */
  if (MG.job?.sample && MG.job.id === cid) return 0;   // 📚 a sample (web/showcase.js) carries no drawing: nothing to ask
  /* /hosted */
  if (!inCloud() && MG.job?.id === cid) { const p = MG.job.pages.find((x) => x.name === page); if (p && "draw" in p) return Number(p.draw) || 0; }
  let l = DR.lists.get(cid);
  if (!l || Date.now() - l.at > 60000) { l = { at: Date.now(), map: window.drawStore.list(cid).catch(() => new Map()) }; DR.lists.set(cid, l); }
  return (await l.map).get(page) || 0;
}
function drCached(cid, page, rev) {
  const k = `${cid}|${page}|${rev}`;
  if (!DR.cache.has(k)) {
    DR.cache.set(k, window.drawStore.load(cid, page).then((s) => (s.stale_size ? null : s.layers), () => null));
    while (DR.cache.size > 8) DR.cache.delete(DR.cache.keys().next().value);
  }
  return DR.cache.get(k);
}
function drForget(cid, page) {
  DR.lists.delete(cid);
  for (const k of [...DR.cache.keys()]) if (k.startsWith(`${cid}|${page}|`)) DR.cache.delete(k);
}
function drOvPlace(img, ov) {
  ov.style.left = img.offsetLeft + img.clientLeft + "px"; ov.style.top = img.offsetTop + img.clientTop + "px";
  ov.style.width = img.clientWidth + "px"; ov.style.height = img.clientHeight + "px";
}
/** The page's layers over one picture of the translated page (a CSS stack: mul multiplied, top and frames over it, which
 * gives the flattened page). Unsaved drawing of the open page is shown as it is in the editor. */
async function drawOverlay(img, cid, page) {
  if (!img || !img.parentNode) return;
  const tag = ++DR.ovSeq; img._drTag = tag;
  const ed = DR.ed;
  let src = null;
  if (ed && ed.ready && ed.job === cid && ed.page === page) src = { mul: ed.cv.mul, top: ed.cv.top, frames: ed.cv.frames };
  else {
    const rev = await drRevOf(cid, page);
    src = rev ? await drCached(cid, page, rev) : null;
  }
  if (img._drTag !== tag || !img.isConnected) return;
  const old = img.nextElementSibling?.classList?.contains("dr-ov") ? img.nextElementSibling : null;
  if (old) old.remove();
  if (!src || !DR_PARTS.some((k) => src[k])) return;
  const ov = document.createElement("div");
  ov.className = "dr-ov"; ov.dataset.page = page;
  for (const k of DR_PARTS) {
    const s = src[k]; if (!s) continue;
    const c = drCanvas(s.width, s.height); c.className = "dr-l dr-" + k; c.dataset.part = k;
    c.getContext("2d").drawImage(s, 0, 0);
    ov.appendChild(c);
  }
  img.after(ov);
  drOvPlace(img, ov);
  // (a picture that stays while the page is drawn anew, web/projects.js mgPicKeep: what watched it for the layers before these ends)
  img._drOff?.abort(); const off = img._drOff = new AbortController();
  if (typeof ResizeObserver === "function") { const ro = new ResizeObserver(() => { if (!ov.isConnected) ro.disconnect(); else drOvPlace(img, ov); }); ro.observe(img); off.signal.addEventListener("abort", () => ro.disconnect()); }
  img.addEventListener("load", () => drOvPlace(img, ov), { signal: off.signal });
}
/** Every translated picture marked data-dr="<page>" under root gets its layers. */
function drOverlays(root) {
  if (!root || !MG.job || !drStoreOk()) return;
  root.querySelectorAll("img[data-dr]").forEach((im) => { drawOverlay(im, MG.job.id, im.dataset.dr); });
}
window.drawOverlay = drawOverlay;
window.drOverlays = drOverlays;

// ---------------------------------------------------------------- the page's drawing state
const drKey = () => (MG.job && mgCur() ? MG.job.id + "|" + mgCur().name : "");
const drTop = (ed) => (ed.undo.length ? ed.undo[ed.undo.length - 1].id : 0);
function drDirty(ed = DR.ed) { return !!ed && ed.ready && (ed.work > 0 || drTop(ed) !== ed.saved); }
/** A change of the drawing whose work takes a moment (a stroke, a fill, a corner): the page counts as changed from the press on, so
 *  a page turn, Close or a page that comes back lettered meanwhile never loses it. */
function drWork(fn) {
  const ed = DR.ed; if (!ed?.ready) return drQ(fn);
  ed.work++; drChanged(ed);
  return drQ(() => (DR.ed === ed ? fn() : null)).finally(() => { ed.work--; if (DR.ed === ed) drChanged(ed); });
}
function drNewEd(p) {
  return { key: MG.job.id + "|" + p.name, job: MG.job.id, page: p.name, idx: MG.page, v: p.v, w: 0, h: 0, rev: 0, frames: [], sel: null,
    corner: null, undo: [], redo: [], bytes: 0, saved: 0, cv: {}, ready: false, loading: null, other: false, wasDirty: false, work: 0, staleSize: false, merge: null };
}
async function drPagePixels(ed) {
  const p = MG.job?.id === ed.job ? MG.job.pages.find((x) => x.name === ed.page) : null;
  if (!p) throw drErr("no_page", "the page is gone");
  const src = inCloud() ? await cloudPicLoad(mgPath("out", p)) : accessOn() ? await accessPicLoad(mgPath("out", p)) : mgUrl("out", p);
  const img = new Image(); img.src = src; await img.decode();
  const w = img.naturalWidth, h = img.naturalHeight, c = drCanvas(w, h), x = c.getContext("2d", { willReadFrequently: true });
  x.drawImage(img, 0, 0);
  return { src, w, h, v: p.v, data: x.getImageData(0, 0, w, h).data };
}
async function drLoad(ed) {
  const pg = await drPagePixels(ed);
  const st = await window.drawStore.load(ed.job, ed.page, { raw: true });
  let mul = await drRGBA(st.layers?.mul, pg.w, pg.h), top = await drRGBA(st.layers?.top, pg.w, pg.h);
  const sized = st.rev > 0 && st.w && st.h && (st.w !== pg.w || st.h !== pg.h);
  ed.staleSize = !!st.stale_size || !!sized || (!!st.layers?.mul && !mul) || (!!st.layers?.top && !top);
  if (ed.staleSize) mul = top = null;
  Object.assign(ed, { w: pg.w, h: pg.h, v: pg.v, src: pg.src, rev: st.rev, frames: drFramesOk(st.frames) });
  ed.cv = { mul: drCanvas(pg.w, pg.h, mul), top: drCanvas(pg.w, pg.h, top), frames: drCanvas(pg.w, pg.h), prev: drCanvas(pg.w, pg.h) };
  const tr = [pg.data.buffer, ...(mul ? [mul.buffer] : []), ...(top ? [top.buffer] : [])];
  const r = await drCall("init", { w: pg.w, h: pg.h, page: pg.data.buffer, mul: mul ? mul.buffer : null, top: top ? top.buffer : null, list: ed.frames }, tr);
  drPutAll(ed, "frames", r.frames);
  ed.ready = true;
}
/** the page was lettered again while drawing was unsaved: the new pixels under the same layers */
async function drNewPage(ed) {
  const pg = await drPagePixels(ed);
  if (pg.w !== ed.w || pg.h !== ed.h) throw drErr("bad_size", "the page changed its size");
  await drCall("page", { page: pg.data.buffer }, [pg.data.buffer]);
  ed.v = pg.v; ed.src = pg.src;
}
/** The open page's picture is another one while its editor is open (its signs got better letters: web/signs_later.js): the new
 * pixels under the same layers, the zoom, the place and the tool as they were. */
async function drPicNew() {
  const ed = DR.ed, p = mgCur();
  if (!DR.open || !ed?.ready || ed.key !== drKey() || ed.v === p.v) return;
  try { await drQ(() => (ed.v === mgCur()?.v ? null : drNewPage(ed))); } catch (e) { return; }   // (read anew when it is opened again)
  const im = $("#dr-stage .dr-page");
  if (DR.ed === ed && DR.open && im && im.getAttribute("src") !== ed.src) im.src = ed.src;
}
window.drPicNew = drPicNew;
function drPutAll(ed, layer, buf) {
  ed.cv[layer].getContext("2d").putImageData(new ImageData(new Uint8ClampedArray(buf), ed.w, ed.h), 0, 0);
}
function drShowParts(ed, parts) {
  for (const p of parts) {
    const [x0, y0, x1, y1] = p.bbox;
    ed.cv[p.layer].getContext("2d").putImageData(new ImageData(new Uint8ClampedArray(p.after.buffer || p.after), x1 - x0, y1 - y0), x0, y0);
  }
}
const drPackedBytes = (d) => (d.raw ? d.raw.byteLength : d.runs.byteLength) + 32;
const drEntryBytes = (e) => (e.parts || []).reduce((s, p) => s + drPackedBytes(p.data), 0) + (e.list ? JSON.stringify(e.list).length * 2 : 0) + 64;
const drBefore = (parts) => parts.map((p) => ({ layer: p.layer, bbox: p.bbox, data: p.before }));
/** One undo step: {parts?: regions as they were, list?: the frame shapes as they were, sel?} */
function drPush(ed, e, merge = null) {
  e.id = ++DR.seq; e.bytes = drEntryBytes(e);
  ed.undo.push(e); ed.bytes += e.bytes;
  ed.redo.forEach((x) => { ed.bytes -= x.bytes; }); ed.redo = [];
  ed.merge = merge;
  while (ed.undo.length > DR_UNDO_MAX || (ed.bytes > DR_UNDO_BYTES && ed.undo.length > DR_UNDO_MIN)) { const x = ed.undo.shift(); ed.bytes -= x.bytes; }
  drChanged(ed);
}
/** After every change: the page's unsaved state (MG.dirty) follows the drawing's. */
function drChanged(ed) {
  if (DR.ed !== ed) return;   // (let go meanwhile: thrown away, or another page)
  const d = drDirty(ed);
  if (MG.job?.id === ed.job) {
    if (d) {
      if (!ed.wasDirty) ed.other = MG.dirty.has(ed.idx);
      MG.dirty.add(ed.idx);
      lnApplySet();   // (💾 Apply saves the drawing too)
    }
    else if (ed.wasDirty && !ed.other && !(ed.idx === MG.page ? window.lnFormChanged?.() : window.frApplyFields?.())) {
      MG.dirty.delete(ed.idx);
      lnApplySet();
    }
  }
  ed.wasDirty = d;
  drBar(); drControls();
  /* hosted */
  window.boxApplyLabel?.();   // (💾 Apply's price: none for the drawing alone)
  /* /hosted */
}
/** The page's drawing is let go; keep = Draw stays on (the page shown now comes next: drShow) */
function drDrop(keep = false) {
  if (DR.open && !keep) ovClose("dr-ed", false);
  DR.ed = null; DR.drag = null; DR.picking = false; DR.shown = "";
}

// ---------------------------------------------------------------- the tools' work
async function drFill(x, y) {
  const ed = DR.ed; if (!ed?.ready) return null;
  const r = await drCall("fill", { x, y, color: DR.color, gap: DR.gap, mode: DR.mode === "cover" ? "cover" : "keep" });
  if (!r.area) { drStatus(() => dt("st.nothing")); return r; }
  drShowParts(ed, r.parts);
  drPush(ed, { parts: drBefore(r.parts) });
  const n = r.area; drStatus(r.leaked ? () => dt("st.leak") : () => dt("st.filled", { n }), r.leaked, null, !r.leaked);
  return r;
}
async function drStroke(chunks, kind) {
  const ed = DR.ed; if (!ed?.ready) return null;
  const size = kind === "brush" ? DR.size : DR.esize;
  const r = await drCall("stroke", { chunks, size, color: DR.color, kind });
  drPrevClear();
  if (!r.parts.length) return r;
  drShowParts(ed, r.parts);
  drPush(ed, { parts: drBefore(r.parts) });
  drStatus("");
  return r;
}
async function drUndo(redo = false) {
  const ed = DR.ed; if (!ed?.ready) return;
  const from = redo ? ed.redo : ed.undo, to = redo ? ed.undo : ed.redo, e = from.pop(); if (!e) return;
  ed.bytes -= e.bytes;
  const back = { id: e.id };
  if (e.parts) { const r = await drCall("put", { parts: e.parts }); drShowParts(ed, r.parts); back.parts = drBefore(r.parts); }
  if (e.list) { back.list = drCopy(ed.frames); back.sel = ed.sel; ed.frames = e.list; ed.sel = ed.frames.some((f) => f.id === e.sel) ? e.sel : null; ed.corner = null; await drFramesRender(ed); }
  back.bytes = drEntryBytes(back); ed.bytes += back.bytes;
  to.push(back); ed.merge = null;
  drChanged(ed); drOpts();
}
// The editor's ↶ ↷ are the page's one Undo and one Redo: the strokes since the last save are an in-tab tail on top of the
// page's stored history (web/history.js, where a 💾 Save or 🗑 is one step). Undo takes the newest unsaved step first; when
// none is left, the stored history's newest step, after which the drawing is loaded again. Without a stored history (the
// online service until it has its own source) the in-tab steps are all there is, and they outlive a save as before.
const drHist = (ed) => (ed && typeof window.histState === "function" ? window.histState(ed.job, ed.page) : null);
async function drUndoAny(redo = false) {
  const ed = DR.ed; if (!ed?.ready) return;
  if ((redo ? ed.redo : ed.undo).length) return drUndo(redo);
  const hs = drHist(ed);
  if (!hs || typeof window.histDo !== "function") return;
  if (await window.histDo(redo ? "redo" : "undo") && DR.ed === ed && DR.open) await drReload();
}
/** A stored step was undone or redone (web/history.js histDo): the cached layers of that page go; a closed editor's state
 * of it too (the open editor loads the drawing again itself: drUndoAny). */
window.drHistChanged = (cid, page) => {
  drForget(cid, page);
  if (!DR.open && DR.ed && DR.ed.job === cid && DR.ed.page === page && !drDirty(DR.ed)) drDrop();
};
window.drHistBar = () => drBar();
/** After a 💾 Save or 🗑 the stored history holds the drawing: the in-tab steps before it are no longer needed. */
function drTailCut(ed) {
  if (!drHist(ed)) return false;
  ed.undo = []; ed.redo = []; ed.bytes = 0; ed.saved = 0; ed.merge = null;
  return true;
}
async function drFramesRender(ed) {
  const r = await drCall("frames", { list: ed.frames });
  drPutAll(ed, "frames", r.frames);
  drShapes();
}
/** The frame shapes become list (one undo step; a run of steps with the same merge key, e.g. arrow nudges of one corner, is one). */
async function drSetFrames(list, sel, merge = null) {
  const ed = DR.ed; if (!ed?.ready) return;
  const top = ed.undo[ed.undo.length - 1];
  if (!(merge && ed.merge === merge && top?.list && !ed.redo.length)) drPush(ed, { list: drCopy(ed.frames), sel: ed.sel }, merge);
  ed.frames = drFramesOk(list); ed.sel = ed.frames.some((f) => f.id === sel) ? sel : null;
  if (ed.corner != null && !(drShape()?.pts.length > ed.corner)) ed.corner = null;
  await drFramesRender(ed);
  drChanged(ed); drOpts();
}
const drShape = () => DR.ed?.frames.find((f) => f.id === DR.ed.sel) || null;
const drNextId = () => DR.ed.frames.reduce((m, f) => Math.max(m, f.id + 1), 1);
function drPanels() {
  const l = mgCur()?.panels;
  return (Array.isArray(l) ? l : []).filter((b) => Array.isArray(b) && b.length === 4 && b.every((v) => Number.isFinite(Number(v)))).map((b) => b.map(Number));
}
async function drFromPanel(i) {
  const ed = DR.ed, b = drPanels()[i]; if (!ed?.ready || !b) return;
  const m = await drCall("measure", { box: b });
  const id = drNextId(), cover = $("#dr-fcover") ? $("#dr-fcover").checked : true;
  const f = { id, panel: i + 1, pts: m.pts, width: m.width, color: m.color, cover: cover ? drCopy(m.pts) : null, cover_width: Math.min(120, m.width + 4) };
  await drSetFrames([...drCopy(ed.frames), f], id);
}
async function drNewShape() {
  const ed = DR.ed; if (!ed?.ready) return;
  const sc = $("#dr-scroll"), st = $("#dr-stage"), k = ed.w / st.offsetWidth;
  const cx = (sc.scrollLeft + sc.clientWidth / 2 - st.offsetLeft) * k, cy = (sc.scrollTop + sc.clientHeight / 2 - st.offsetTop) * k;
  const hw = Math.max(12, Math.min(ed.w, sc.clientWidth * k) * 0.25), hh = Math.max(12, Math.min(ed.h, sc.clientHeight * k) * 0.25);
  const cl = (v, m) => Math.max(0, Math.min(m - 1, Math.round(v)));
  const id = drNextId();
  const f = { id, panel: null, pts: [[cl(cx - hw, ed.w), cl(cy - hh, ed.h)], [cl(cx + hw, ed.w), cl(cy - hh, ed.h)], [cl(cx + hw, ed.w), cl(cy + hh, ed.h)], [cl(cx - hw, ed.w), cl(cy + hh, ed.h)]],
    width: 4, color: "#000000", cover: null, cover_width: 6 };
  await drSetFrames([...drCopy(ed.frames), f], id);
}
async function drShapeEdit(fn, merge = null) {
  const ed = DR.ed, s = drShape(); if (!s) return;
  const list = drCopy(ed.frames), f = list.find((x) => x.id === s.id);
  if (fn(f) === false) return;
  await drSetFrames(list, s.id, merge);
}
/** a step button (no drag needed): moves the chosen corner, else the whole shape, by 10 page pixels */
const drNudge = (key) => drShapeEdit((f) => {
  const ed = DR.ed, d = DR_ARROWS[key]; if (!d) return false;
  const cl = (p) => [Math.max(0, Math.min(ed.w - 1, p[0] + d[0] * 10)), Math.max(0, Math.min(ed.h - 1, p[1] + d[1] * 10))];
  if (ed.corner != null && f.pts[ed.corner]) f.pts[ed.corner] = cl(f.pts[ed.corner]);
  else f.pts = f.pts.map(cl);
}, `nudge:${DR.ed?.sel}:${DR.ed?.corner ?? "all"}`);
const drAddCorner = () => drShapeEdit((f) => {
  if (f.pts.length >= 24) return false;
  const k = DR.ed.corner ?? f.pts.length - 1, a = f.pts[k], b = f.pts[(k + 1) % f.pts.length];
  f.pts.splice(k + 1, 0, [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]); DR.ed.corner = k + 1;
});
const drDelCorner = () => drShapeEdit((f) => {
  if (f.pts.length <= 3) return false;
  const k = DR.ed.corner ?? f.pts.length - 1; f.pts.splice(k, 1); DR.ed.corner = Math.min(k, f.pts.length - 1);
});
async function drDelShape() {
  const ed = DR.ed, s = drShape(); if (!s) return;
  await drSetFrames(ed.frames.filter((f) => f.id !== s.id), null);
}
/** The colour of the page at a point becomes the colour in use; where the point lies on a line, the status also says how
 * wide the line is and offers that width for the brush (to redraw a piece of an erased edge with the same pen). */
async function drPickAt(pt) {
  const r = await drCall("pick", { x: pt.x, y: pt.y });
  DR.picking = false; drSetColor(r.color);
  $("#dr-stage")?.classList.remove("picking"); drChips();
  const w = Math.round(Number(r.width));
  const c = r.color;
  if (w >= 1 && w <= 200) drStatus(() => dt("st.pickedW", { c, w }), false, { label: () => dt("useWidth", { w }), run: () => drUseWidth(w) });
  else drStatus(() => dt("st.picked", { c }));
}
/** "From the page" (the options, the key I on the page): the next click on the page takes its colour; again = not after all */
function drPickStart() {
  if (!DR.ed?.ready) return;
  DR.picking = !DR.picking;
  $("#dr-stage")?.classList.toggle("picking", DR.picking);
  if (DR.picking) drPopAside();   // (the page is clicked next)
  drStatus(DR.picking ? () => dt("st.pickNow") : "");
}
/** "Use 4 px": the brush gets the width of the line the colour was taken from */
function drUseWidth(w) {
  DR.size = Math.max(1, Math.min(200, Math.round(w)));
  if (DR.tool !== "brush") drTool("brush"); else { drOpts(); drBar(); }
  drStatus("");
  $("#dr-stage")?.focus({ preventScroll: true });
}
function drSetColor(c) {
  c = String(c || "").toLowerCase(); if (!DR_HEX.test(c)) return;
  DR.color = c; if ($("#dr-color")) $("#dr-color").value = c;
  document.querySelectorAll("#dr-opts .dr-sw").forEach((b) => b.setAttribute("aria-pressed", b.dataset.c === c ? "true" : "false"));
  drChips();
}

// ---------------------------------------------------------------- save, 🗑, the store's newer drawing
async function drSave() {
  const ed = DR.ed; if (!ed?.ready) return false;
  drStatus(() => dt("st.saving"));
  const top = drTop(ed);
  try {
    const enc = await drCall("encode");
    const body = (base) => ({ base_rev: base, w: ed.w, h: ed.h, frames: drCopy(ed.frames), layers: { mul: enc.mul, top: enc.top, frames: enc.frames } });
    let r;
    try { r = await window.drawStore.save(ed.job, ed.page, body(ed.rev)); }
    catch (e) {
      if (e.code !== "stale") throw e;
      if (!confirm(dt("stale.ask"))) { await drReload(); return false; }
      const cur = await window.drawStore.load(ed.job, ed.page);
      r = await window.drawStore.save(ed.job, ed.page, body(cur.rev));
    }
    ed.rev = r.rev; ed.saved = top; ed.staleSize = false;
    drTailCut(ed);
    drStored(ed, r.rev);
    drChanged(ed); drStatus(() => dt("st.saved"));
    window.histRefresh?.();   // the save is a step of the page's history now
    return true;
  } catch (e) {
    if (!e.stale) toast(() => dt("toast.saveFail", { msg: inCloud() && typeof cryptText === "function" ? cryptText(e) : e.message }), true);
    drStatus("");
    return false;
  }
}
/** the store holds rev now: the viewer's list follows */
function drStored(ed, rev) {
  if (!inCloud() && MG.job?.id === ed.job) { const p = MG.job.pages.find((x) => x.name === ed.page); if (p) p.draw = rev; }
  drForget(ed.job, ed.page);
}
/** load the stored drawing (the other one, after a stale save): this page's unsaved drawing and its history go */
async function drReload() {
  const old = DR.ed; if (!old) return;
  const ed = drNewEd(MG.job.pages[old.idx] || { name: old.page, v: old.v });
  ed.idx = old.idx; DR.ed = ed;
  if (old.wasDirty && !old.other && !window.frApplyFields?.()) MG.dirty.delete(old.idx);
  await drLoad(ed);
  if (DR.open) drMount();
  drBar(); drControls();
}
async function drClear() {
  const ed = DR.ed; if (!ed?.ready || !confirm(dt("clear.ask"))) return;
  try {
    const r = await window.drawStore.clear(ed.job, ed.page);
    const all = [0, 0, ed.w, ed.h], none = { n: ed.w * ed.h, runs: new Uint32Array([ed.w * ed.h, 0]) };
    const res = await drCall("put", { parts: [{ layer: "mul", bbox: all, data: none }, { layer: "top", bbox: all, data: none }] });
    drShowParts(ed, res.parts);
    // with a stored history ↶ undoes the removal there; without one it comes back as an unsaved in-tab step
    if (!drHist(ed)) drPush(ed, { parts: drBefore(res.parts), list: drCopy(ed.frames), sel: ed.sel });
    ed.frames = []; ed.sel = null; ed.corner = null;
    await drFramesRender(ed);
    ed.rev = r.rev; ed.saved = drTop(ed); ed.staleSize = false;
    drTailCut(ed);
    drStored(ed, 0);
    drChanged(ed); drOpts(); drStatus(() => dt("toast.removed"));
    window.histRefresh?.();
    toast(tLater(dt, "toast.removed"));
  } catch (e) { if (!e.stale) toast(tLater(dt, "toast.saveFail", { msg: e.message }), true); }
}
/** 💾 Apply of the lines (projects.js mgApply) saves unsaved drawing first; false = it could not, Apply waits. */
window.drBeforeApply = async () => (drDirty() ? drQ(() => (DR.ed?.ready && drTop(DR.ed) === DR.ed.saved ? true : drSave())) : true);   // (a fill that found nothing: nothing to save)
/** 💾 Apply saved the drawing and had nothing else to do: said here when Draw, whose own line says it, is closed */
window.drSaid = () => { if (!DR.open) toast(() => dt("st.saved")); };

// ---------------------------------------------------------------- the tools inside ✎ Edit mode (web/reader.js #ed)
// Draw has no window of its own: the rail (a phone: the tool row) becomes the drawing tools and ends with "Done drawing",
// row 1 stays (its Undo / Redo take the strokes first, its Apply saves the drawing too), and the page keeps its size and
// its place: the stage lies exactly over the translated picture and shares the page area's scroll (drPlace). The chosen
// tool's options stand in a small panel beside the rail (drPop).
const DR_TOOLS = ["fill", "brush", "eraser", "frames", "pan"];
const DR_ICON = {
  fill: '<path d="m5 11 7-7 7 7-7 7z"/><path d="M20 15c0 2-1 3-1 4a1 1 0 0 0 2 0c0-1-1-2-1-4"/>',
  brush: '<path d="M4 20c2 0 4-1 4-3a2 2 0 0 0-4 0c0 1-1 2-2 2"/><path d="M9.5 14.5 20 4"/>',
  eraser: '<path d="M7 20h12"/><path d="m4 14 9-9 6 6-9 9H7z"/>',
  frames: '<rect x="3" y="4" width="8" height="7"/><rect x="13" y="4" width="8" height="7"/><rect x="3" y="13" width="18" height="7"/>',
  pan: '<path d="M12 3v18"/><path d="M3 12h18"/><path d="m9 6 3-3 3 3"/><path d="m9 18 3 3 3-3"/><path d="m6 9-3 3 3 3"/><path d="m18 9 3 3-3 3"/>',
  undo: '<path d="M9 14 4 9l5-5"/><path d="M4 9h11a5 5 0 0 1 0 10h-3"/>',
  redo: '<path d="m15 14 5-5-5-5"/><path d="M20 9H9a5 5 0 0 0 0 10h3"/>',
  save: '<path d="M5 4h11l3 3v13H5z"/><path d="M8 4v5h7V4"/><path d="M8 20v-6h8v6"/>',
  clear: '<path d="M4 7h16"/><path d="M9 7V4h6v3"/><path d="M6 7l1 13h10l1-13"/>',
  close: '<path d="m5 13 4 4L19 7"/>',
};
const drIcon = (k) => `<svg class="dr-ic" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${DR_ICON[k]}</svg>`;
function drBuild() {
  if (DR.built) return;
  DR.built = true;
  const box = document.createElement("div");
  box.id = "dr-ed"; box.className = "dr-ed"; box.hidden = true;
  box.setAttribute("role", "group");
  const btn = (id, cls = "") => `<button type="button" id="dr-${id}"${cls ? ` class="${cls}"` : ""}>${drIcon(id)}<span></span></button>`;
  box.innerHTML = `<div class="dr-rail" id="dr-bar" role="toolbar">
      <span class="dr-tools" id="dr-tools">${DR_TOOLS.map((k) => `<button type="button" data-tool="${k}">${drIcon(k)}<span></span></button>`).join("")}</span>
      <button type="button" id="dr-col" aria-controls="dr-pop" aria-expanded="false"><i class="dr-chip" aria-hidden="true"></i><span></span></button>
      <button type="button" id="dr-sz" aria-controls="dr-pop" aria-expanded="false"><b class="dr-chip-n" aria-hidden="true"></b><span></span></button>
      <span class="dr-more" id="dr-more"><span class="dr-zoom" id="dr-zoom" role="group">${DR_ZOOMS.map((z) => `<button type="button" data-zoom="${z}">×${z}</button>`).join("")}</span>
      ${btn("undo")}${btn("redo")}${btn("save")}${btn("clear", "danger")}</span>
      ${btn("close", "dr-done")}</div>
    <div class="dr-pop" id="dr-pop" role="group" hidden><div class="dr-opts" id="dr-opts"></div></div>
    <div class="dr-scroll" id="dr-scroll"><div class="dr-room" id="dr-room"></div><div class="dr-stage" id="dr-stage" tabindex="0"></div></div>
    <p class="dr-status" id="dr-status" role="status" aria-live="polite"></p>`;
  $("#ed-tools").after(box);
  $$("#dr-tools [data-tool]").forEach((b) => { b.onclick = () => drTool(b.dataset.tool, b); });
  $$("#dr-zoom [data-zoom]").forEach((b) => { b.onclick = () => drZoom(+b.dataset.zoom); });
  $("#dr-col").onclick = () => drPopFor($("#dr-col"), DR.tool === "frames" ? "#dr-fc" : '#dr-opts .dr-sw[aria-pressed="true"], #dr-color');
  $("#dr-sz").onclick = () => drPopFor($("#dr-sz"), DR.tool === "frames" ? "#dr-fw" : DR.tool === "eraser" ? "#dr-esize" : "#dr-size");
  $("#dr-undo").onclick = () => drQ(() => drUndoAny(false));
  $("#dr-redo").onclick = () => drQ(() => drUndoAny(true));
  $("#dr-save").onclick = () => drQ(() => (drDirty() || DR.ed?.staleSize ? drSave() : true));   // (pressed twice: one save, one step to undo)
  $("#dr-clear").onclick = () => drQ(() => drClear());
  $("#dr-close").onclick = () => ovClose("dr-ed");
  // drMore: are there tools behind Done drawing? (web/draw.css .more; its height differs by language, so not in CSS alone)
  const bar = $("#dr-bar"), drMore = () => bar.classList.toggle("more", (edPhone() ? bar.scrollWidth - bar.clientWidth - bar.scrollLeft : bar.scrollHeight - bar.clientHeight - bar.scrollTop) > 4);
  bar.addEventListener("scroll", drMore, { passive: true });
  if (typeof ResizeObserver === "function") { const ro = new ResizeObserver(drMore); ro.observe(bar); $$("#dr-bar button").forEach((b) => ro.observe(b)); }
  const st = $("#dr-stage"), sc = $("#dr-scroll"), pa = $("#ed-page");
  st.addEventListener("pointerdown", drDown);
  st.addEventListener("pointermove", drMove);
  st.addEventListener("pointerup", drUp);
  st.addEventListener("pointercancel", drUp);
  st.addEventListener("keydown", drStageKey);
  st.addEventListener("focus", () => { if (!DR.cur && DR.ed?.ready) { DR.cur = [Math.round(DR.ed.w / 2), Math.round(DR.ed.h / 2)]; } drCursor(); });
  st.addEventListener("blur", () => drCursor());
  $("#dr-opts").addEventListener("input", drOptInput);
  $("#dr-opts").addEventListener("change", drOptInput);
  $("#dr-opts").addEventListener("click", drOptClick);
  // ×1: one scroll for the page area and the stage over it
  const same = (from, to) => { if (DR.open && DR.zoom === 1 && Math.abs(from.scrollTop - to.scrollTop) >= 1) to.scrollTop = from.scrollTop; };
  sc.addEventListener("scroll", () => same(sc, pa), { passive: true });
  pa.addEventListener("scroll", () => same(pa, sc), { passive: true });
  // row 1's Undo / Redo (and the drawer's): the strokes not saved yet first, then the page's saved steps (drUndoAny)
  $("#ed-top").addEventListener("click", (e) => {
    const b = DR.open ? e.target.closest?.("#hi-undo, #hi-redo, #hi-pop-undo, #hi-pop-redo") : null; if (!b) return;
    e.stopPropagation();
    drQ(() => drUndoAny(/redo$/.test(b.id)));
  }, true);
  // the lines are for the text: a press there ends Draw and does what it does (the strokes stay, as an unsaved change)
  $("#ed-lines").addEventListener("click", (e) => { if (DR.open && e.target !== e.currentTarget) ovClose("dr-ed", false); }, true);
  OV.onClose["dr-ed"] = drClosed;
  const again = () => { drPlace(); drPopPlace(); };   // (the options too: a window turned into a phone's has another place for them)
  window.addEventListener("resize", again);
  if (typeof ResizeObserver === "function") new ResizeObserver(again).observe(pa);
}
const drWord = (b, s) => { const x = b.querySelector("span"); if (x.textContent !== s) x.textContent = s; };
/** a tool's name on the rail: a very long word may break at its joint (a soft hyphen), so all the names there keep readable letters */
const drToolWord = (k) => dt("tool." + k).replace(/Rahmen(?=formen)|Preenchi(?=mento)|Прокручу(?=вання)/, "$&\u00ad");
/** the words on the rail, for its width (web/reader.js edRailFit): it is the same with Draw on and off */
window.drRailWords = () => (drStoreOk() ? [...DR_TOOLS.map(drToolWord), ...["color", "size", "save", "clear", "done"].map((k) => dt(k))] : []);
function drTexts() {
  if (!DR.built) return;
  $("#dr-ed").setAttribute("aria-label", dt("sw.draw"));
  $("#dr-bar").setAttribute("aria-label", dt("ed.tools"));
  $$("#dr-tools [data-tool]").forEach((b) => {
    const k = b.dataset.tool; drWord(b, drToolWord(k)); b.title = dt("tool." + k + "Title");
    b.classList.toggle("on", DR.tool === k); b.setAttribute("aria-pressed", DR.tool === k ? "true" : "false");
  });
  for (const k of ["undo", "redo", "save", "clear"]) { const b = $("#dr-" + k); drWord(b, dt(k)); b.title = dt(k + "Title"); }
  drWord($("#dr-close"), dt("done")); $("#dr-close").title = dt("done") + " (Esc)";
  drWord($("#dr-col"), dt("color")); drWord($("#dr-sz"), dt("size"));
  $("#dr-zoom").setAttribute("aria-label", dt("zoom"));
  $$("#dr-zoom [data-zoom]").forEach((b) => { b.title = dt("zoomTitle", { n: b.dataset.zoom }); });
  $("#dr-stage").setAttribute("aria-label", dt("ed.stage"));
  drOpts(); drBar(); drStatusShow();
}
function drBar() {
  if (!DR.built || !DR.open) return;
  const ed = DR.ed, ok = !!ed?.ready;
  // the unsaved steps, else the page's stored history (locked: its title says why)
  const hs = ok ? drHist(ed) : null, lock = hs?.locked || "";
  const can = (tail, stored) => ok && (tail.length > 0 || (!!hs && !lock && !!stored));
  $("#dr-undo").disabled = !can(ok ? ed.undo : [], hs?.can_undo); $("#dr-redo").disabled = !can(ok ? ed.redo : [], hs?.can_redo);
  const why = lock && typeof histLockTitle === "function" ? histLockTitle(lock) : "";
  $("#dr-undo").title = why && ok && !ed.undo.length ? why : dt("undoTitle");
  $("#dr-redo").title = why && ok && !ed.redo.length ? why : dt("redoTitle");
  // row 1 has its Undo / Redo: they follow the drawing; without them (a page without a history) the rail has its own
  const row1 = !!$("#hi-ctl") && !$("#hi-ctl").hidden;
  for (const k of ["undo", "redo"]) {
    const own = $("#dr-" + k), b = $("#hi-" + k);
    own.hidden = row1;
    if (row1) { b.disabled = own.disabled || (typeof HI !== "undefined" && HI.busy); b.title = own.title; }
  }
  if (row1 && typeof histPopButtons === "function") histPopButtons();
  $("#dr-save").disabled = !ok || (!drDirty(ed) && !ed.staleSize);
  $("#dr-clear").disabled = !ok || (!ed.rev && !drDirty(ed));
  drChips();
  // a focused button that just went off (↶ at the first step): the focus moves on instead of leaving the tools
  const a = document.activeElement;
  if (a?.disabled && $("#dr-ed").contains(a)) ((a.id === "dr-undo" && !$("#dr-redo").disabled ? $("#dr-redo") : a.id === "dr-redo" && !$("#dr-undo").disabled ? $("#dr-undo") : null) || $("#dr-stage")).focus({ preventScroll: true });
}
/** Colour and Size on the rail show what the tool draws with now (Frame shapes: the chosen shape's line) */
function drChips() {
  if (!DR.built) return;
  const s = DR.tool === "frames" ? drShape() : null, c = $("#dr-col"), z = $("#dr-sz");
  const col = DR.tool === "fill" || DR.tool === "brush" ? DR.color : s ? s.color : "";
  const n = DR.tool === "brush" ? DR.size : DR.tool === "eraser" ? DR.esize : s ? Math.round(s.width) : 0;
  c.disabled = !col; c.querySelector("i").style.background = DR_HEX.test(col) ? col : "transparent";
  z.disabled = !n; z.querySelector("b").textContent = n ? String(n) : "–";
  c.setAttribute("aria-label", dt("color") + (col ? " " + col : "")); z.setAttribute("aria-label", dt("size") + (n ? ` ${n} px` : ""));
  $$("#dr-zoom [data-zoom]").forEach((b) => { const on = +b.dataset.zoom === DR.zoom; b.classList.toggle("on", on); b.setAttribute("aria-pressed", on ? "true" : "false"); });
}
/** The status line; msg = a recipe (web/i18n.js tSay: a new page language words it again) or ""; act = {label, run}: one
 *  button after the words (the picked line's width for the brush), its label a recipe too; quiet: read out, not shown.
 *  It floats at the page area's foot and goes after a few seconds, unless it asks for something. */
function drStatus(msg, warn = false, act = null, quiet = false, stay = false) {
  const s = $("#dr-status"); if (!s) return;
  const say = msg || (DR.ed?.staleSize ? () => dt("st.staleSize") : "");
  const w = document.createElement("span");
  s.replaceChildren(w); tSay(w, say); s.classList.toggle("warn", !!warn || (!msg && !!DR.ed?.staleSize));
  DR.quiet = quiet; drStatusShow(!warn && !act && !stay && !DR.picking && !(!msg && DR.ed?.staleSize) ? 4000 : 0);
  if (!msg || !act) return;
  const b = document.createElement("button");
  b.type = "button"; b.className = "ghost sm"; b.id = "dr-usew"; tSay(b, act.label); b.onclick = act.run;
  s.append(" ", b);
}
function drStatusShow(ms = null) {
  const s = $("#dr-status"); if (!s) return;
  if (ms != null) { clearTimeout(DR.said); DR.said = ms ? setTimeout(() => { DR.said = 0; s.classList.remove("on"); }, ms) : 0; }
  if (ms != null) s.classList.toggle("on", !!s.textContent && !DR.quiet);
}
// the options of the tool in use
function drColorRow() {
  return `<span class="dr-row dr-colors" role="group" aria-label="${esc(dt("color"))}">`
    + DR_SWATCHES.map((c) => `<button type="button" class="dr-sw" data-c="${c}" aria-pressed="${c === DR.color}" aria-label="${esc(dt("swatch", { c }))}" title="${c}"></button>`).join("")
    + `</span><span class="dr-row"><label class="inline">${esc(dt("colorField"))} <input type="color" id="dr-color" value="${DR_HEX.test(DR.color) ? DR.color : "#000000"}"></label>`
    + `<button type="button" class="ghost sm" id="dr-pick" title="${esc(dt("pickTitle"))}">${esc(dt("pick"))}</button></span>`;
}
const drStraightSw = () => `<label class="inline dr-straight" title="${esc(dt("straightTitle"))}"><input type="checkbox" id="dr-straight"${DR.straight ? " checked" : ""}> ${esc(dt("straight"))}</label>`;
const drRange = (id, label, min, max, v, title = "") => `<label class="inline dr-range"${title ? ` title="${esc(title)}"` : ""}>${esc(label)} <input type="range" id="${id}" min="${min}" max="${max}" step="1" value="${Number(v)}"> <output id="${id}-v">${Number(v)}</output></label>`;
const drRadios = (name, legend, list, cur) => `<fieldset class="dr-radio"><legend>${esc(legend)}</legend>`
  + list.map(([v, k]) => `<label class="inline" title="${esc(dt(k + "Title"))}"><input type="radio" name="${name}" value="${v}"${cur === v ? " checked" : ""}> ${esc(dt(k))}</label>`).join("") + "</fieldset>";
function drOpts() {
  const o = $("#dr-opts"); if (!o || !DR.open) return;
  const ed = DR.ed, focusId = document.activeElement && o.contains(document.activeElement) ? document.activeElement.id : "";
  let h = "";
  if (DR.tool === "fill") h = drColorRow() + drRange("dr-gap", dt("gap"), 0, 12, DR.gap, dt("gapTitle")) + drRadios("dr-mode", dt("mode"), [["keep", "mode.keep"], ["cover", "mode.cover"]], DR.mode);
  else if (DR.tool === "brush") h = drColorRow() + drRange("dr-size", dt("size"), 1, 200, DR.size) + drStraightSw();
  else if (DR.tool === "eraser") h = drRadios("dr-ekind", dt("ekind"), [["paper", "ekind.paper"], ["edits", "ekind.edits"]], DR.ekind) + drRange("dr-esize", dt("size"), 1, 200, DR.esize) + drStraightSw();
  else if (DR.tool === "frames" && ed) {
    const s = drShape(), panels = drPanels();
    h = `<label class="inline">${esc(dt("shape"))} <select id="dr-shape"><option value="">${esc(dt("shape.none"))}</option>`
      + ed.frames.map((f, i) => `<option value="${Number(f.id)}"${f.id === ed.sel ? " selected" : ""}>${esc(f.panel != null ? dt("shape.panel", { n: i + 1, p: Number(f.panel) }) : dt("shape.n", { n: i + 1 }))}</option>`).join("") + "</select></label>"
      + (panels.length ? `<label class="inline">${esc(dt("panel"))} <select id="dr-panel">${panels.map((b, i) => `<option value="${i}">${esc(dt("panel.n", { n: i + 1 }))}</option>`).join("")}</select></label>`
        + `<button type="button" class="ghost sm" id="dr-from" title="${esc(dt("fromPanelTitle"))}">${esc(dt("fromPanel"))}</button>`
        + `<label class="inline"><input type="checkbox" id="dr-fcover"${DR.fcover === false ? "" : " checked"}> ${esc(dt("cover"))}</label>`
        : `<span class="hint">${esc(dt("panel.none"))}</span>`)
      + `<button type="button" class="ghost sm" id="dr-newshape" title="${esc(dt("newShapeTitle"))}">${esc(dt("newShape"))}</button>`
      + (s ? `<button type="button" class="ghost sm" id="dr-addc" title="${esc(dt("addCornerTitle"))}"${s.pts.length >= 24 ? " disabled" : ""}>${esc(dt("addCorner"))}</button>`
        + `<button type="button" class="ghost sm" id="dr-delc" title="${esc(dt("delCornerTitle"))}"${s.pts.length <= 3 ? " disabled" : ""}>${esc(dt("delCorner"))}</button>`
        + `<button type="button" class="ghost sm danger" id="dr-delshape" title="${esc(dt("delShapeTitle"))}">${esc(dt("delShape"))}</button>`
        + `<span class="dr-nudge" role="group" aria-label="${esc(dt("nudge.label"))}">${[["ArrowLeft", "left", "←"], ["ArrowUp", "up", "↑"], ["ArrowDown", "down", "↓"], ["ArrowRight", "right", "→"]]
          .map(([k, w, a]) => `<button type="button" class="ghost sm" id="dr-nudge-${w}" data-nudge="${k}" aria-label="${esc(dt("nudge." + w))}" title="${esc(dt("nudge." + w))}">${a}</button>`).join("")}</span>`
        + drRange("dr-fw", dt("width"), 1, 60, Math.round(s.width))
        + `<label class="inline">${esc(dt("fcolor"))} <input type="color" id="dr-fc" value="${DR_HEX.test(s.color) ? s.color : "#000000"}"></label>` : "");
  } else if (DR.tool === "pan") h = `<span class="hint">${esc(dt("tool.panTitle"))}</span>`;
  o.innerHTML = h;
  o.querySelectorAll(".dr-sw").forEach((b) => { b.style.background = b.dataset.c; });
  if (focusId && $("#" + focusId)) $("#" + focusId).focus();
  drChips(); drPopPlace();
  drShapes();
}
function drOptInput(e) {
  const el = e.target, v = el.value;
  if (el.id === "dr-color" && e.type === "input") drSetColor(v);
  else if (el.id === "dr-gap") { DR.gap = +v; $("#dr-gap-v").textContent = v; }
  else if (el.id === "dr-size") { DR.size = +v; $("#dr-size-v").textContent = v; }
  else if (el.id === "dr-esize") { DR.esize = +v; $("#dr-esize-v").textContent = v; }
  else if (el.name === "dr-mode") DR.mode = v;
  else if (el.name === "dr-ekind") DR.ekind = v;
  else if (el.id === "dr-fcover") DR.fcover = el.checked;
  else if (el.id === "dr-straight") DR.straight = el.checked;
  else if (el.id === "dr-shape" && e.type === "change") { DR.ed.sel = v === "" ? null : +v; DR.ed.corner = null; drOpts(); }
  else if (el.id === "dr-fw") { $("#dr-fw-v").textContent = v; if (e.type === "change") drWork(() => drShapeEdit((f) => { f.width = +v; f.cover_width = Math.max(f.cover_width, Math.min(120, +v + 2)); })); }
  else if (el.id === "dr-fc" && e.type === "change") drWork(() => drShapeEdit((f) => { f.color = String(v).toLowerCase(); }));
  if (el.id === "dr-size" || el.id === "dr-esize") drChips();
}
function drOptClick(e) {
  const b = e.target.closest("button"); if (!b) return;
  if (b.classList.contains("dr-sw")) drSetColor(b.dataset.c);
  else if (b.id === "dr-pick") drPickStart();
  else if (b.id === "dr-from") drWork(() => drFromPanel(+$("#dr-panel").value));
  else if (b.id === "dr-newshape") drWork(() => drNewShape());
  else if (b.id === "dr-addc") drWork(() => drAddCorner());
  else if (b.id === "dr-delc") drWork(() => drDelCorner());
  else if (b.id === "dr-delshape") drWork(() => drDelShape());
  else if (b.dataset.nudge) drWork(() => drNudge(b.dataset.nudge));
}
/** Choose a tool. btn = its button on the rail was pressed: its options open beside it, a press on the tool in use shows or
 *  hides them. */
function drTool(k, btn = null) {
  const again = DR.tool === k;
  DR.tool = k; DR.picking = false;
  const st = $("#dr-stage"); st.classList.toggle("pan", k === "pan"); st.classList.remove("picking");
  if (btn) drPop(k !== "pan" && !(again && DR.pop), k);
  drTexts();
}
// ---- the options panel beside the rail (a phone: under the tool row)
function drPop(on, by = "") {
  const p = $("#dr-pop"); if (!p) return;
  const back = !on && p.contains(document.activeElement);
  DR.pop = !!on; DR.popBy = on ? by : "";
  p.hidden = !on;
  for (const b of [$("#dr-col"), $("#dr-sz")]) b.setAttribute("aria-expanded", on ? "true" : "false");
  if (on) drPopPlace();
  else if (back) $("#dr-tools [data-tool].on")?.focus({ preventScroll: true });
}
/** Colour / Size on the rail: the panel opens at that field; pressed again it closes */
function drPopFor(b, field) {
  if (DR.pop && DR.popBy === b.id) { drPop(false); return; }
  drPop(true, b.id);
  $("#dr-pop").querySelector(field)?.focus({ preventScroll: true });
}
function drPopPlace() {
  const p = $("#dr-pop"), ed = $("#ed"); if (!DR.pop || !p || !ed) return;
  p.setAttribute("aria-label", dt("tool." + DR.tool));
  if (edPhone()) { p.style.top = ""; return; }
  const b = (/^dr-/.test(DR.popBy) && $("#" + DR.popBy)) || $("#dr-tools [data-tool].on"), e = ed.getBoundingClientRect();
  const low = $("#ed-top").offsetHeight + 6, top = b ? b.getBoundingClientRect().top - e.top : low;
  p.style.top = Math.round(Math.max(low, Math.min(top, e.height - p.offsetHeight - 8))) + "px";
}
/** The panel lies over the page (a phone, a wide page): the first stroke closes it. Frame shapes keep it (their corners and
 *  their fields are used in turns). */
function drPopAside() {
  if (!DR.pop || DR.tool === "frames") return;
  const a = $("#dr-pop").getBoundingClientRect(), b = $("#dr-stage").getBoundingClientRect();
  if (a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom) drPop(false);
}
// ---- the stage over the page
/** the translated picture on the screen now (Side by side: the right one) */
const drPic = () => $("#mg-stage .mg-tr img[data-dr]");
/** ×1: the stage lies exactly on the translated picture and scrolls with the page area; ×2 and ×4 fill that area (Side by
 *  side: its right half) and scroll by themselves. at = the place of the page ([0..1, 0..1]) that comes to the middle. */
function drPlace(at = null) {
  const ed = DR.ed, sc = $("#dr-scroll"), st = $("#dr-stage"), room = $("#dr-room"), pa = $("#ed-page");
  if (!DR.open || !sc || !pa) return;
  if (DR.zoom > 1 && !at && ed?.ready) { drZoom(DR.zoom); return; }
  const im = drPic(), r = im?.getBoundingClientRect(), a = pa.getBoundingClientRect();
  if (im && !im.complete && DR.waits !== im) { DR.waits = im; im.addEventListener("load", () => { if (DR.waits === im) DR.waits = null; drPlace(); }, { once: true }); }
  st.hidden = !r || !r.width; if (st.hidden) return;
  const px = (el, k, v) => { const s = Math.round(v * 100) / 100 + "px"; if (el.style[k] !== s) el.style[k] = s; };
  const x0 = MG.view === "side" ? Math.max(0, Math.floor(r.left - a.left - ED_SIZE.gap / 2)) : 0, one = DR.zoom === 1;
  px(sc, "marginLeft", x0);
  sc.classList.toggle("one", one);
  if (one) {
    sc.style.overflow = getComputedStyle(pa).overflowY === "hidden" ? "hidden" : "auto";
    px(st, "left", r.left - a.left + pa.scrollLeft - x0); px(st, "top", r.top - a.top + pa.scrollTop);
    px(st, "width", r.width); px(st, "height", r.height);
    px(room, "width", Math.max(0, pa.scrollWidth - x0)); px(room, "height", pa.scrollHeight);
    sc.scrollTop = pa.scrollTop; sc.scrollLeft = 0;
    return;
  }
  sc.style.overflow = "auto";
  const W = Math.round(r.width * DR.zoom), H = Math.round((W * ed.h) / ed.w), left = Math.max(16, (sc.clientWidth - W) / 2), top = Math.max(16, (sc.clientHeight - H) / 2);
  px(st, "left", left); px(st, "top", top); px(st, "width", W); px(st, "height", H);
  px(room, "width", W + 32); px(room, "height", H + 32);
  if (at) { sc.scrollLeft = left + at[0] * W - sc.clientWidth / 2; sc.scrollTop = top + at[1] * H - sc.clientHeight / 2; }
}
function drZoom(z) {
  const ed = DR.ed, sc = $("#dr-scroll"), st = $("#dr-stage"); if (!ed?.ready) return;
  const a = sc.getBoundingClientRect(), r = st.getBoundingClientRect(), part = (p, q, n) => (n ? Math.max(0, Math.min(1, (p - q) / n)) : 0.5);
  const at = [part(a.left + sc.clientWidth / 2, r.left, r.width), part(a.top + sc.clientHeight / 2, r.top, r.height)];
  DR.zoom = DR_ZOOMS.includes(z) ? z : 1;
  drPlace(at);
  drChips(); drShapes(); drCursor();
}
/** the open page's picture and canvases into the stage */
function drMount() {
  const ed = DR.ed, st = $("#dr-stage"); if (!ed?.ready) return;
  const img = document.createElement("img");
  img.className = "dr-page"; img.alt = ""; img.draggable = false; img.src = ed.src;
  ed.cv.mul.className = "dr-l dr-mul"; ed.cv.top.className = "dr-l dr-top"; ed.cv.frames.className = "dr-l dr-frames"; ed.cv.prev.className = "dr-l dr-prev";
  const hd = document.createElement("div"); hd.className = "dr-handles"; hd.id = "dr-handles";
  const cur = document.createElement("div"); cur.className = "dr-cur"; cur.id = "dr-cur"; cur.hidden = true;
  st.replaceChildren(img, ed.cv.mul, ed.cv.top, ed.cv.frames, ed.cv.prev, hd, cur);
  drPlace(); drStatus(""); drBar(); drOpts(); drCursor();
}
/** Draw in the tools of ✎ Edit mode: the rail becomes the drawing tools; the page stays where it is. */
async function drOpen() {
  const p = mgCur(); if (!p?.done || !MG.job || !drStoreOk() || !ED.open) return;
  drBuild();
  // one thing at a time on the page: Find, the wait for a new text box and a phone's list of lines end
  window.fdClose?.(false);
  if (typeof MS !== "undefined" && MS.adding) msEndAdd();
  if (edPhone()) edSheet(false);
  if (MG.view === "src") edView("tr");   // (the drawing lies on the translated page)
  DR.open = true;
  $("#ed").classList.add("ed-draw");
  ovOpen("dr-ed");
  edBar();
  await drShow();
}
/** The page shown now goes into the stage: at the start, after a page turn, after its lines were lettered again. */
async function drShow() {
  const p = mgCur(); if (!p) return;
  if (DR.ed && (DR.ed.key !== drKey() || (DR.ed.ready && !drDirty(DR.ed) && !DR.drag && DR.ed.v !== p.v))) drDrop(true);   // (a stroke being drawn goes on)
  DR.shown = drKey() + "|" + p.v;
  $("#dr-stage").replaceChildren(); drPlace();
  if (!DR.ed) { const ed = DR.ed = drNewEd(p); ed.loading = drQ(() => drLoad(ed)); }
  const ed = DR.ed;
  drTexts(); drStatus(() => dt("st.loading"), false, null, false, true);
  try {
    await ed.loading;
    if (ed.v !== p.v) await drQ(() => drNewPage(ed));
  } catch (e) {
    if (DR.ed !== ed) return;
    toast(tLater(dt, "toast.loadFail", { msg: e.message }), true);
    if (drDirty(ed)) { if (DR.open) ovClose("dr-ed", false); } else drDrop();   // (strokes not saved stay with the page: Draw opens with them again)
    return;
  }
  if (DR.ed !== ed || !DR.open) return;
  drMount();
  if ((await drEngine()).kind !== "worker") drStatus(() => dt("st.slow"));
}
function drClosed() {
  DR.open = false; DR.picking = false; DR.shown = "";
  drCancelDrag(); drPop(false); drStatusShow(0);
  $("#dr-status").classList.remove("on"); $("#dr-stage").classList.remove("picking");
  $("#ed")?.classList.remove("ed-draw");
  drControls();
  drOverlays($("#mg-stage"));
  if (typeof histPaint === "function") histPaint();   // (row 1's Undo / Redo are the page's own again)
  if (ED.open) edBar();
}

// ---------------------------------------------------------------- the frame shapes on the stage
function drShapes() {
  const ed = DR.ed, hd = $("#dr-handles"); if (!hd || !ed?.ready) return;
  const s = DR.tool === "frames" ? drShape() : null;
  const focusK = document.activeElement?.closest?.(".dr-h")?.dataset.k;
  hd.innerHTML = s ? s.pts.map((p, k) => `<button type="button" class="dr-h${ed.corner === k ? " sel" : ""}" data-k="${k}" aria-label="${esc(dt("corner", { k: k + 1, n: ed.frames.indexOf(s) + 1 }))}"></button>`).join("") : "";
  if (s) hd.querySelectorAll(".dr-h").forEach((b) => { const p = s.pts[+b.dataset.k]; b.style.left = ((p[0] + 0.5) / ed.w) * 100 + "%"; b.style.top = ((p[1] + 0.5) / ed.h) * 100 + "%"; });
  if (focusK != null) hd.querySelector(`.dr-h[data-k="${focusK}"]`)?.focus({ preventScroll: true });
  drPrevShape(s);
}
function drPrevClear() { const ed = DR.ed; if (ed?.cv.prev) ed.cv.prev.getContext("2d").clearRect(0, 0, ed.w, ed.h); }
/** the chosen shape's outline (dashed; while a corner moves, the line itself) on the preview canvas */
function drPrevShape(s, live = false) {
  const ed = DR.ed; if (!ed?.cv.prev) return;
  drPrevClear(); if (!s) return;
  const x = ed.cv.prev.getContext("2d"), st = $("#dr-stage"), k = st && st.offsetWidth ? ed.w / st.offsetWidth : 1;
  x.save(); x.beginPath();
  s.pts.forEach(([px, py], i) => (i ? x.lineTo(px + 0.5, py + 0.5) : x.moveTo(px + 0.5, py + 0.5)));
  x.closePath();
  if (live) { x.lineJoin = "miter"; x.lineWidth = s.width; x.strokeStyle = s.color; x.stroke(); }
  x.setLineDash([6 * k, 4 * k]); x.lineWidth = Math.max(1, 2 * k); x.strokeStyle = "#0ea5e9"; x.stroke();
  x.restore();
}
function drHit(pt) {
  const ed = DR.ed, st = $("#dr-stage"), k = ed.w / st.offsetWidth;
  const seg = (p, a, b) => { const dx = b[0] - a[0], dy = b[1] - a[1], l = dx * dx + dy * dy, u = l ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l)) : 0; return Math.hypot(p[0] - a[0] - u * dx, p[1] - a[1] - u * dy); };
  for (let i = ed.frames.length - 1; i >= 0; i--) {
    const f = ed.frames[i], P = [pt.x, pt.y];
    if (f.pts.some((a, j) => seg(P, a, f.pts[(j + 1) % f.pts.length]) <= f.width / 2 + 8 * k)) return f.id;
  }
  return null;
}

// ---------------------------------------------------------------- pointer (mouse, touch, pen) and keys
function drPt(e) {
  const ed = DR.ed, r = $("#dr-stage").getBoundingClientRect();
  return { x: ((e.clientX - r.left) * ed.w) / r.width - 0.5, y: ((e.clientY - r.top) * ed.h) / r.height - 0.5 };
}
function drDown(e) {
  const ed = DR.ed; if (!ed?.ready || (e.pointerType === "mouse" && e.button !== 0)) return;
  const two = DR.drag && DR.drag.id !== e.pointerId, finger = e.pointerType === "touch";
  if (two && finger && DR.how !== "touch") { e.preventDefault(); return; }   // (the hand on the glass: the pen's stroke goes on)
  // a second finger draws nothing and ends what the first one began; a pen ends the hand's and draws its own
  if (two && DR.how === "touch") drUp({ type: "pointercancel", pointerId: DR.drag.id });
  if (finger && (two || (e.isTrusted && !e.isPrimary))) { e.preventDefault(); return; }
  DR.how = e.pointerType;
  const st = $("#dr-stage");
  // "From the page" was chosen, or Alt is held: this click takes the page's colour there (nothing is drawn)
  drPopAside();
  if (DR.picking || e.altKey) { e.preventDefault(); const pt = drPt(e); drQ(() => drPickAt(pt)); return; }
  if (DR.tool === "pan") {
    if (e.pointerType !== "mouse") return;   // a finger scrolls by itself (touch-action)
    const sc = $("#dr-scroll"); DR.drag = { kind: "pan", id: e.pointerId, x: e.clientX, y: e.clientY, sl: sc.scrollLeft, stp: sc.scrollTop };
    st.setPointerCapture?.(e.pointerId); return;
  }
  e.preventDefault(); st.focus({ preventScroll: true });
  const pt = drPt(e);
  if (DR.tool === "fill") { drWork(() => drFill(pt.x, pt.y)); return; }
  if (DR.tool === "brush" || DR.tool === "eraser") {
    // line: a straight segment instead of the path (the switch, or Shift held); far: the pointer left the press point
    // (a press without that is a click: with `line` it joins the last stroke's end to the click)
    DR.drag = { kind: "stroke", id: e.pointerId, pts: [[pt.x, pt.y]], x0: e.clientX, y0: e.clientY, far: false, line: DR.straight || e.shiftKey, said: "" };
    try { st.setPointerCapture(e.pointerId); } catch (err) { /* let go already */ }
    drPrevStroke(); return;
  }
  if (DR.tool === "frames") {
    const h = e.target.closest(".dr-h"), s = drShape();
    if (h && s) {
      const k = +h.dataset.k; ed.corner = k;
      DR.drag = { kind: "corner", id: e.pointerId, k, x: e.clientX, y: e.clientY, p0: s.pts[k].slice(), work: drCopy(s), sc: ed.w / st.getBoundingClientRect().width };
      try { st.setPointerCapture(e.pointerId); } catch (err) { /* let go already */ }
      h.focus({ preventScroll: true }); drShapes(); return;
    }
    const id = drHit(pt);
    ed.sel = id; ed.corner = null; drOpts();
  }
}
function drMove(e) {
  const d = DR.drag; if (!d || e.pointerId !== d.id) return;
  if (d.kind === "pan") { const sc = $("#dr-scroll"); sc.scrollLeft = d.sl - (e.clientX - d.x); sc.scrollTop = d.stp - (e.clientY - d.y); return; }
  if (d.kind === "stroke") {
    const evs = e.getCoalescedEvents ? e.getCoalescedEvents() : [e];
    for (const ce of evs.length ? evs : [e]) { const p = drPt(ce); d.pts.push([p.x, p.y]); }
    d.line = DR.straight || e.shiftKey;
    if (Math.hypot(e.clientX - d.x0, e.clientY - d.y0) >= 4) d.far = true;
    drPrevStroke(); return;
  }
  if (d.kind === "corner") {
    const ed = DR.ed, nx = Math.max(0, Math.min(ed.w - 1, d.p0[0] + (e.clientX - d.x) * d.sc)), ny = Math.max(0, Math.min(ed.h - 1, d.p0[1] + (e.clientY - d.y) * d.sc));
    d.work.pts[d.k] = [Math.round(nx * 2) / 2, Math.round(ny * 2) / 2];
    const b = $(`#dr-handles .dr-h[data-k="${d.k}"]`);
    if (b) { b.style.left = ((d.work.pts[d.k][0] + 0.5) / ed.w) * 100 + "%"; b.style.top = ((d.work.pts[d.k][1] + 0.5) / ed.h) * 100 + "%"; }
    drPrevShape(d.work, true);
  }
}
function drUp(e) {
  const d = DR.drag; if (!d || e.pointerId !== d.id) return;
  DR.drag = null;
  try { $("#dr-stage").releasePointerCapture(d.id); } catch (err) { /* released */ }
  if (e.type === "pointercancel") { drPrevClear(); drShapes(); return; }
  if (d.kind === "stroke") {
    const kind = DR.tool === "brush" ? "brush" : DR.ekind === "edits" ? "edits" : "paper";
    d.line = DR.straight || e.shiftKey;
    const pts = drLinePts(d, DR.ed), ch = drChunks(pts, kind === "brush" ? DR.size : DR.esize);
    if (DR.ed) DR.ed.last = pts[pts.length - 1].slice();   // (where Shift + click goes on from)
    drWork(() => drStroke(ch, kind));
  }
  if (d.kind === "corner") {
    const s = drShape();
    if (s && (d.work.pts[d.k][0] !== d.p0[0] || d.work.pts[d.k][1] !== d.p0[1])) drWork(() => drShapeEdit((f) => { f.pts[d.k] = d.work.pts[d.k]; }));
    else drShapes();
  }
}
function drCancelDrag() {
  const d = DR.drag; if (!d) return false;
  DR.drag = null;
  try { $("#dr-stage")?.releasePointerCapture(d.id); } catch (err) { /* released */ }
  drPrevClear(); drShapes();
  return true;
}
/** the points of a stroke: one every size / 6 px or so, in pieces of at most 2000 (the core's limit; pieces join at a point) */
function drChunks(pts, size) {
  const step = Math.max(0.5, size / 6), keep = [pts[0]];
  for (let i = 1; i < pts.length; i++) { const l = keep[keep.length - 1]; if (Math.hypot(pts[i][0] - l[0], pts[i][1] - l[1]) >= step || i === pts.length - 1) keep.push(pts[i]); }
  const out = [];
  for (let i = 0; i < keep.length; i += 1999) out.push(keep.slice(i, i + 2000));
  return out;
}
/** b as the end of a straight segment from a: within 4° of level or upright it is exactly level / upright */
function drSnap(a, b) {
  const dx = Math.abs(b[0] - a[0]), dy = Math.abs(b[1] - a[1]); if (!dx && !dy) return b;
  const deg = (Math.atan2(dy, dx) * 180) / Math.PI;
  return deg < 4 ? [b[0], a[1]] : deg > 86 ? [a[0], b[1]] : b;
}
/** The points a stroke is drawn with: the pointer's path, or (the "Straight line" switch, or Shift held) only its two
 * ends: a drag = from the first point to the last; a click = from the end of the last stroke to the click, so a round
 * edge is drawn in short pieces. The core draws two points as one straight line. */
function drLinePts(d, ed) {
  const first = d.pts[0], end = d.pts[d.pts.length - 1];
  if (!d.line) return d.pts;
  if (!d.far) return ed?.last ? [ed.last, drSnap(ed.last, first)] : [first];
  return [first, drSnap(first, end)];
}
function drPrevStroke() {
  const ed = DR.ed, d = DR.drag; if (!ed || !d) return;
  const x = ed.cv.prev.getContext("2d"), er = DR.tool === "eraser", pts = drLinePts(d, ed);
  drPrevClear();
  x.save(); x.lineCap = "round"; x.lineJoin = "round"; x.lineWidth = er ? DR.esize : DR.size;
  x.strokeStyle = er ? (DR.ekind === "edits" ? "rgba(236,72,153,.45)" : "rgba(255,255,255,.9)") : DR.color;
  x.beginPath(); pts.forEach(([px, py], i) => (i ? x.lineTo(px + 0.5, py + 0.5) : x.moveTo(px + 0.5, py + 0.5)));
  if (pts.length === 1) x.lineTo(pts[0][0] + 0.51, pts[0][1] + 0.5);
  x.stroke(); x.restore();
  // a straight segment says its length (only when the number changes: the status line is read out)
  const w = d.line && pts.length === 2 ? Math.round(Math.hypot(pts[1][0] - pts[0][0], pts[1][1] - pts[0][1])) : null;
  if (w !== d.said) { d.said = w; drStatus(w == null ? "" : () => dt("st.straight", { w })); }
}
function drCursor() {
  const c = $("#dr-cur"), ed = DR.ed; if (!c || !ed?.ready) return;
  c.hidden = !DR.cur || document.activeElement !== $("#dr-stage");
  if (DR.cur) { c.style.left = ((DR.cur[0] + 0.5) / ed.w) * 100 + "%"; c.style.top = ((DR.cur[1] + 0.5) / ed.h) * 100 + "%"; }
}
const DR_ARROWS = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
/** the stage by keyboard: arrows move the cross, Enter / Space use the tool there, Del removes the chosen shape;
 * on a corner: arrows move it by 1 px (Shift: 10 px) */
function drStageKey(e) {
  const ed = DR.ed; if (!ed?.ready || e.ctrlKey || e.metaKey || e.altKey) return;
  const h = e.target.closest?.(".dr-h"), done = () => { e.preventDefault(); e.stopPropagation(); };
  if (h && DR_ARROWS[e.key]) {
    done(); const k = +h.dataset.k, s = e.shiftKey ? 10 : 1, [ax, ay] = DR_ARROWS[e.key]; ed.corner = k;
    drWork(() => drShapeEdit((f) => { const p = f.pts[k]; f.pts[k] = [Math.max(0, Math.min(ed.w - 1, p[0] + ax * s)), Math.max(0, Math.min(ed.h - 1, p[1] + ay * s))]; }, `nudge:${ed.sel}:${k}`));
    return;
  }
  if ((e.key === "Delete" || e.key === "Backspace") && DR.tool === "frames" && drShape()) { done(); drWork(() => drDelShape()); return; }
  if (h) return;
  // I: take a colour from the page (the next click, or Enter at the cross); only while the page has the focus
  if (e.key === "i" || e.key === "I") { done(); drPickStart(); return; }
  const st = $("#dr-stage"), px = ed.w / st.offsetWidth;
  if (DR_ARROWS[e.key]) {
    done(); const s = Math.max(1, Math.round(8 * px)) * (e.shiftKey ? 5 : 1), [ax, ay] = DR_ARROWS[e.key];
    const c = DR.cur || [Math.round(ed.w / 2), Math.round(ed.h / 2)];
    DR.cur = [Math.max(0, Math.min(ed.w - 1, c[0] + ax * s)), Math.max(0, Math.min(ed.h - 1, c[1] + ay * s))];
    drCursor(); return;
  }
  if ((e.key === "Enter" || e.key === " ") && DR.cur) {
    done(); const pt = { x: DR.cur[0], y: DR.cur[1] };
    if (DR.picking) drQ(() => drPickAt(pt));
    else if (DR.tool === "fill") drWork(() => drFill(pt.x, pt.y));
    else if (DR.tool === "brush" || DR.tool === "eraser") {
      const kind = DR.tool === "brush" ? "brush" : DR.ekind === "edits" ? "edits" : "paper";
      // with the "Straight line" switch or Shift: a segment from the end of the last stroke to the cross
      const pts = drLinePts({ pts: [[pt.x, pt.y]], far: false, line: DR.straight || e.shiftKey }, ed);
      ed.last = pts[pts.length - 1].slice();
      drWork(() => drStroke([pts], kind));
    }
    else if (DR.tool === "frames") { ed.sel = drHit(pt); ed.corner = null; drOpts(); }
  }
}
function drBoxKey(e) {
  if (!(e.ctrlKey || e.metaKey) || e.altKey || OV.open !== "dr-ed") return;
  const a = document.activeElement;
  if (a && !$("#dr-ed").contains(a) && (/TEXTAREA|SELECT/.test(a.tagName) || (a.tagName === "INPUT" && /^(text|search|number)$/.test(a.type)))) return;   // (a line's own text)
  const k = e.key.toLowerCase();
  if (k === "z" || k === "y") { e.preventDefault(); e.stopPropagation(); drQ(() => drUndoAny(k === "y" || e.shiftKey)); }
}

// ---------------------------------------------------------------- the hooks projects.js calls
function drControls() {
  const head = $("#mg-viewer .mg-edit-head"); if (!head) return;
  let c = $("#dr-ctl");
  if (!c) {
    c = document.createElement("span"); c.id = "dr-ctl"; c.className = "dr-ctl";
    c.innerHTML = `<button type="button" class="ghost sm" id="dr-open"></button><span class="dr-dot" id="dr-dot" hidden>●</span>`;
    head.appendChild(c);
    $("#dr-open").onclick = drOpen;
  } else if (c !== head.lastElementChild) head.appendChild(c);   // (after + Text box)
  const p = mgCur(), b = $("#dr-open");
  c.hidden = !drStoreOk();
  b.textContent = dt("sw.draw"); b.disabled = !p?.done; b.title = dt(p?.done ? "sw.drawTitle" : "sw.notYet");
  const dot = $("#dr-dot"); dot.hidden = !drDirty(); dot.title = dt("st.unsaved");
}
/** ✎ Edit mode opened or closed (web/reader.js rdBoxes): the 🎨 button follows. */
function drEdit() { drControls(); }
/** After every drawing of the viewer (projects.js mgRender): the 🎨 button, the layers over the translated page; the
 * page's unsaved drawing lives while the page is dirty. */
function drRender() {
  if (!DR.wired) {
    DR.wired = true;
    // Esc, one step at a time: a stroke or a corner drag that runs, the picking of a colour; the open history list; the
    // options; then Draw itself (app.js OV)
    // Ctrl+Z / Ctrl+Shift+Z (Ctrl+Y) anywhere while the editor is open (the focus may sit on a button that just went off)
    window.addEventListener("keydown", (e) => { if (DR.open) drBoxKey(e); });
    window.addEventListener("keydown", (e) => {
      if (!DR.open || e.key !== "Escape" || OV.open !== "dr-ed") return;
      if (drCancelDrag() || DR.picking) { DR.picking = false; $("#dr-stage")?.classList.remove("picking"); drStatus(""); }
      else if (typeof HI !== "undefined" && HI.pop) histPopClose(true);
      else if (DR.pop) drPop(false);
      else return;
      e.preventDefault(); e.stopPropagation();
    }, true);
    // a line edited while drawing is unsaved: saving the drawing must not mark the page clean
    const units = $("#mg-units");
    const other = () => { if (DR.ed) DR.ed.other = true; };
    units?.addEventListener("input", other); units?.addEventListener("change", other);
  }
  const ed = DR.ed;
  if (ed && (ed.key !== drKey() || (ed.wasDirty && !MG.dirty.has(ed.idx)))) drDrop(true);
  if (DR.open && DR.built) {
    // a page turn or a new lettering: Draw stays on, with the page shown now; no translated page in sight: it ends
    const p = mgCur();
    if (!ED.open || !p?.done || MG.view === "src") ovClose("dr-ed", false);
    else { if (DR.shown !== drKey() + "|" + p.v) drShow(); drTexts(); drPlace(); }
  }
  drControls();
  drOverlays($("#mg-stage"));
}
/** The account left the page (projects.js mgWipe): nothing of it stays. */
function drWipe() {
  drDrop(); DR.lists.clear(); DR.cache.clear(); DR.cur = null;
  if (DR.built) $("#dr-stage").replaceChildren();
}
window.drRender = drRender;
window.drWipe = drWipe;
window.drOpen = drOpen;
window.drEdit = drEdit;
;
// /static/find_i18n.js
// SPDX-License-Identifier: AGPL-3.0-only
// The words of the Find bar, its proper-noun card and its Proper nouns list (web/find.js) in English, Japanese and
// Korean: the same keys in all three (tests/ui_i18n.js checks it). The page's language comes from web/i18n.js (uiLang), else <html lang>, else
// English. A key ending in ".one" is the form for one thing (only English differs). Fixed words as web/i18n.js:
// line セリフ / 대사, lettering 写植 / 식자, project プロジェクト / 프로젝트, kept as drawn 原文のまま / 원본 유지.
"use strict";
const FIND_I18N = {
  en: {
    "n.pages": "{n} pages",
    "n.pages.one": "{n} page",
    "n.lines": "{n} lines",
    "n.lines.one": "{n} line",
    "find.open": "Find",
    "find.openTitle": "Find a word or phrase in the whole project and replace it ({key})",
    "find.title": "Find in this project",
    "names.title": "Proper nouns in this project",
    "find.close": "Close",
    "find.ph": "Find",
    "find.replacePh": "Replace with",
    "find.case": "Match case",
    "find.word": "Whole word",
    "find.regex": "Pattern (regular expression)",
    "find.wordTitle": "Whole word. Japanese and Chinese: by the change of script",
    "find.in": "Where to look",
    "find.inTr": "In the translation",
    "find.inSrc": "In the original",
    "find.more": "More",
    "find.where": "Only lines whose original holds",
    "find.wherePh": "a word as printed",
    "find.showReplace": "Show or hide Replace",
    "find.count": "{hits} · {pages}",
    "find.countMore": "More than {n} hits: the first {n} are listed",
    "find.empty": "Type a word or phrase. Spaces and capitals count as you set them.",
    "find.none": "No hit for “{q}”.",
    "find.noneHint": "Spaces count. Try without Match case or Whole word.",
    "find.badPattern": "This pattern cannot be used: {msg}",
    "find.slowPattern": "This pattern takes too long. Make it simpler.",
    "find.noWorker": "Patterns do not work in this browser right now. Search without Pattern.",
    "find.page": "Page {n}",
    "find.pageHits": "{n} hits",
    "find.pageHits.one": "{n} hit",
    "find.colSrc": "Original",
    "find.colTr": "Translation",
    "find.line": "Line {n}",
    "find.go": "Go to this line",
    "find.next": "Next hit",
    "find.prev": "Previous hit",
    "find.neighbours": "Lines before and after",
    "find.tick": "Replace in line {n}",
    "find.replaceOne": "Replace",
    "find.replacePage": "Replace on this page ({n})",
    "find.replaceAll": "Replace all ({n})",
    "find.confirmAll": "Replace {hits} on {pages}? Each page gets one undo step.",
    "find.confirmAllOne": "Replace {hits} on {pages}? It is one undo step for all of these pages.",
    "find.chipKept": "Kept",
    "find.chipWaiting": "Waiting",
    "find.kept": "Kept as drawn: not changed",
    "find.waiting": "Waiting for the translator: not changed",
    "find.wouldEmpty": "Would leave the line empty: not changed",
    "find.tooLong": "The line would get too long: not changed",
    "find.unchanged": "The line would stay the same",
    "find.changedMeanwhile": "The line changed meanwhile: not changed",
    "find.pageWaiting": "The page waits for the translator: not changed",
    "find.unsaved": "This page has unsaved changes: apply or drop them first",
    "find.busy": "The project is being worked on. You can find now and replace when it is done.",
    "find.srcOnly": "Replace changes the translation. To fix a misread original line, use Correct the source on that line.",
    "find.working": "Replacing…",
    "find.queued": "The pages are being lettered again.",
    "find.notYet": "Not applied yet.",
    "find.done": "Replaced {n} on {pages}.",
    "find.doneNone": "Nothing was replaced.",
    "find.skipped": "{n} lines were not changed",
    "find.skipped.one": "{n} line was not changed",
    "find.skippedLine": "Page {page}, line {line}: {why}",
    "find.undoAll": "Undo all",
    "find.undone": "Undone on {pages}.",
    "find.undoSome": "Undone on {pages}; {q} had changed since.",
    "find.failed": "The replace did not go through: {msg}",
    "find.sent": "Sent. Our GPU job letters the pages again; the lines follow when it is done.",
    "find.sentDone": "The pages are lettered again.",
    "find.sentFail": "The change did not go through ({code}). Nothing was changed.",
    "find.sentRefused": "The change did not go through. Nothing was changed.",
    "find.sentPartial": "The lines are changed, but lettering their pages stopped. Press ▶ Continue.",
    "find.cloudOne": "On the online service, replacing on several pages at once is coming. For now, replace page by page.",
    "find.cloudOpen": "For now only hits on the open page can be replaced here. Go to this line first.",
    "names.open": "Proper nouns",
    "names.openN": "Proper nouns · {n}",
    "names.dot": "{n} proper nouns to check",
    "names.dot.one": "{n} proper noun to check",
    "names.intro": "How each proper noun (a name of a person or a place, a fixed word) is written in {dst}. Change one and every line that holds it is lettered again; later pages use it too.",
    "names.colSrc": "As printed ({src})",
    "names.colTr": "Written as ({dst})",
    "names.colUse": "Used",
    "names.colBy": "Set by",
    "names.use": "{lines} · {pages}",
    "names.byModel": "Translator",
    "names.byUser": "You",
    "names.byAgent": "Agent",
    "names.check.differs": "written differently in {n} lines",
    "names.check.differs.one": "written differently in {n} line",
    "names.check.reading": "can be read in more than one way",
    "names.check.spelling": "can be spelled in more than one way",
    "names.check.characters": "the characters are a guess",
    "names.edit": "Change",
    "names.editOf": "Change how “{src}” is written",
    "names.reading": "How to write “{src}”",
    "names.cancel": "Cancel",
    "names.save": "Save and update {n} lines",
    "names.save.one": "Save and update {n} line",
    "names.saveNone": "Save",
    "names.also": "Also replace these spellings",
    "names.alsoPh": "other spellings, with commas between them",
    "names.saved": "“{src}” is now “{tr}”: {lines} updated on {pages}.",
    "names.savedNone": "“{src}” is now “{tr}”.",
    "names.unmatched": "{n} lines print this proper noun but write it another way.",
    "names.unmatched.one": "{n} line prints this proper noun but writes it another way.",
    "names.show": "Show the lines",
    "names.again": "Translate these {n} lines again",
    "names.again.one": "Translate this {n} line again",
    "names.againAsk": "Translate {lines} on {pages} again with the translator?",
    "names.againSent": "The lines are being translated again.",
    "names.remove": "Not a proper noun",
    "names.removeTitle": "Take this entry off the list; the translator stops using it in this project",
    "names.removed": "“{src}” is off the list.",
    "names.offHead": "Not proper nouns ({n})",
    "names.restore": "Use again",
    "names.restored": "“{src}” can be a proper noun again. Type how to write it.",
    "names.add": "+ Proper noun",
    "names.card": "Proper noun",
    "names.changeAll": "Change spelling everywhere",
    "names.back": "Back to the results",
    "find.pos": "{i} of {n}",
    "find.posNone": "No hits",
    "find.listShow": "Show the results",
    "find.listHide": "Hide the results",
    "names.addSrcPh": "as printed in the original",
    "names.addTrPh": "how to write it",
    "names.empty": "No proper nouns yet. They appear here as the project is translated; you can add one yourself.",
    "names.running": "Saved. Pages translated from now on use it; earlier pages can be updated when the project is done.",
    "names.later": "Changed while translating: {n} earlier lines still have the old spelling.",
    "names.later.one": "Changed while translating: {n} earlier line still has the old spelling.",
    "names.laterDo": "Update them",
    "names.updated": "{lines} updated on {pages}.",
    "names.bad": "A proper noun is 1 to 40 letters on one line.",
    "names.full": "A project keeps at most 200 proper nouns of your own.",
    "names.failed": "The change did not go through: {msg}",
    "names.cloudOff": "On the online service, changing proper nouns is coming. For now the list can be read.",
  },
  ja: {
    "n.pages": "{n}ページ",
    "n.pages.one": "{n}ページ",
    "n.lines": "{n}件のセリフ",
    "n.lines.one": "{n}件のセリフ",
    "find.open": "検索",
    "find.openTitle": "プロジェクト全体から言葉を探して置き換えます（{key}）",
    "find.title": "このプロジェクトを検索",
    "names.title": "このプロジェクトの固有名詞",
    "find.close": "閉じる",
    "find.ph": "検索",
    "find.replacePh": "置き換える言葉",
    "find.case": "大文字と小文字を区別",
    "find.word": "単語単位",
    "find.regex": "パターン（正規表現）",
    "find.wordTitle": "単語単位。日本語と中国語は文字の種類の変わり目で区切ります",
    "find.in": "検索する場所",
    "find.inTr": "訳文から",
    "find.inSrc": "原文から",
    "find.more": "詳細",
    "find.where": "原文にこの言葉があるセリフだけ",
    "find.wherePh": "ページに書かれている言葉",
    "find.showReplace": "置き換えを表示・非表示",
    "find.count": "{hits} · {pages}",
    "find.countMore": "{n}件を超えています。最初の{n}件を表示します",
    "find.empty": "言葉を入力してください。空白と大文字・小文字は設定どおりに区別します。",
    "find.none": "「{q}」は見つかりませんでした。",
    "find.noneHint": "空白も区別します。「大文字と小文字を区別」や「単語単位」を外してみてください。",
    "find.badPattern": "このパターンは使えません：{msg}",
    "find.slowPattern": "このパターンは時間がかかりすぎます。もっと簡単にしてください。",
    "find.noWorker": "いまこのブラウザではパターンを使えません。パターンなしで検索してください。",
    "find.page": "{n}ページ",
    "find.pageHits": "{n}件",
    "find.pageHits.one": "{n}件",
    "find.colSrc": "原文",
    "find.colTr": "訳文",
    "find.line": "セリフ {n}",
    "find.go": "このセリフへ移動",
    "find.next": "次の結果",
    "find.prev": "前の結果",
    "find.neighbours": "前後のセリフ",
    "find.tick": "セリフ {n} を置き換える",
    "find.replaceOne": "置き換え",
    "find.replacePage": "このページで置き換え（{n}）",
    "find.replaceAll": "すべて置き換え（{n}）",
    "find.confirmAll": "{pages}の{hits}を置き換えますか？ ページごとに「元に戻す」の手順が1つ増えます。",
    "find.confirmAllOne": "{pages}の{hits}を置き換えますか？ これらのページ全体で「元に戻す」の手順は1つです。",
    "find.chipKept": "原文のまま",
    "find.chipWaiting": "待機中",
    "find.kept": "原画のままのセリフです。変更しません",
    "find.waiting": "翻訳モデルの処理待ちのため変更しません",
    "find.wouldEmpty": "セリフが空になるため変更しません",
    "find.tooLong": "セリフが長くなりすぎるため変更しません",
    "find.unchanged": "置き換えてもセリフは変わりません",
    "find.changedMeanwhile": "その間にセリフが変わったため変更しません",
    "find.pageWaiting": "ページが翻訳モデルの処理待ちのため変更しません",
    "find.unsaved": "このページには反映していない変更があります。先に反映するか破棄してください",
    "find.busy": "プロジェクトは処理中です。検索はいまできますが、置き換えは終わってからできます。",
    "find.srcOnly": "置き換えは訳文を変えます。読み取りが間違った原文は、そのセリフの「原文を直す」で直してください。",
    "find.working": "置き換え中…",
    "find.queued": "ページを写植し直しています。",
    "find.notYet": "まだ反映していません。",
    "find.done": "{pages}で{n}件を置き換えました。",
    "find.doneNone": "置き換えたものはありません。",
    "find.skipped": "{n}件のセリフは変更しませんでした",
    "find.skipped.one": "{n}件のセリフは変更しませんでした",
    "find.skippedLine": "{page}ページ、セリフ {line}：{why}",
    "find.undoAll": "すべて元に戻す",
    "find.undone": "{pages}で元に戻しました。",
    "find.undoSome": "{pages}で元に戻しました。{q}ページはその後に変更されていました。",
    "find.failed": "置き換えできませんでした：{msg}",
    "find.sent": "送信しました。GPU ジョブがページを写植し直し、終わるとセリフに反映されます。",
    "find.sentDone": "ページを写植し直しました。",
    "find.sentFail": "変更できませんでした（{code}）。何も変わっていません。",
    "find.sentRefused": "変更できませんでした。何も変わっていません。",
    "find.sentPartial": "セリフは変わりましたが、そのページの写植が止まりました。▶ 再開を押してください。",
    "find.cloudOne": "オンラインサービスでは、複数ページの一括置き換えは準備中です。いまはページごとに置き換えてください。",
    "find.cloudOpen": "いまは開いているページの結果だけ置き換えられます。先にこのセリフへ移動してください。",
    "names.open": "固有名詞",
    "names.openN": "固有名詞 · {n}",
    "names.dot": "確認が必要な固有名詞が{n}件",
    "names.dot.one": "確認が必要な固有名詞が{n}件",
    "names.intro": "それぞれの固有名詞（人や場所の名前、決まった言葉）の{dst}での書き方です。変えると、それがあるセリフをすべて写植し直します。あとのページにも使われます。",
    "names.colSrc": "ページの表記（{src}）",
    "names.colTr": "書き方（{dst}）",
    "names.colUse": "使用",
    "names.colBy": "決めた人",
    "names.use": "{lines} · {pages}",
    "names.byModel": "翻訳モデル",
    "names.byUser": "あなた",
    "names.byAgent": "エージェント",
    "names.check.differs": "{n}件のセリフで書き方が違います",
    "names.check.differs.one": "{n}件のセリフで書き方が違います",
    "names.check.reading": "読み方が複数あります",
    "names.check.spelling": "つづりが複数あります",
    "names.check.characters": "漢字は推測です",
    "names.edit": "変更",
    "names.editOf": "「{src}」の書き方を変更",
    "names.reading": "「{src}」の書き方",
    "names.cancel": "キャンセル",
    "names.save": "保存して{n}件のセリフを更新",
    "names.save.one": "保存して{n}件のセリフを更新",
    "names.saveNone": "保存",
    "names.also": "これらの書き方も置き換える",
    "names.alsoPh": "ほかの書き方（カンマで区切る）",
    "names.saved": "「{src}」を「{tr}」にしました。{pages}で{lines}を更新しました。",
    "names.savedNone": "「{src}」を「{tr}」にしました。",
    "names.unmatched": "{n}件のセリフは原文にこの固有名詞がありますが、別の書き方になっています。",
    "names.unmatched.one": "{n}件のセリフは原文にこの固有名詞がありますが、別の書き方になっています。",
    "names.show": "セリフを表示",
    "names.again": "この{n}件のセリフを再翻訳",
    "names.again.one": "この{n}件のセリフを再翻訳",
    "names.againAsk": "{pages}の{lines}を翻訳モデルで翻訳し直しますか？",
    "names.againSent": "セリフを翻訳し直しています。",
    "names.remove": "固有名詞ではない",
    "names.removeTitle": "この項目を一覧から外します。このプロジェクトでは翻訳モデルが使わなくなります",
    "names.removed": "「{src}」を一覧から外しました。",
    "names.offHead": "固有名詞ではないもの（{n}）",
    "names.restore": "もう一度使う",
    "names.restored": "「{src}」をもう一度固有名詞にできます。書き方を入力してください。",
    "names.add": "+ 固有名詞",
    "names.card": "固有名詞",
    "names.changeAll": "書き方をまとめて変える",
    "names.back": "検索結果に戻る",
    "find.pos": "{n}件中{i}件目",
    "find.posNone": "見つかりません",
    "find.listShow": "検索結果を表示",
    "find.listHide": "検索結果を隠す",
    "names.addSrcPh": "原文での表記",
    "names.addTrPh": "書き方",
    "names.empty": "固有名詞はまだありません。プロジェクトを翻訳すると表示されます。自分で追加することもできます。",
    "names.running": "保存しました。これから翻訳するページに使われます。前のページはプロジェクトが終わってから更新できます。",
    "names.later": "翻訳中に変更しました。前の{n}件のセリフは古い書き方のままです。",
    "names.later.one": "翻訳中に変更しました。前の{n}件のセリフは古い書き方のままです。",
    "names.laterDo": "更新する",
    "names.updated": "{pages}で{lines}を更新しました。",
    "names.bad": "固有名詞は1行で1～40文字です。",
    "names.full": "1つのプロジェクトに自分で決められる固有名詞は200件までです。",
    "names.failed": "変更できませんでした：{msg}",
    "names.cloudOff": "オンラインサービスでは、固有名詞の変更は準備中です。いまは一覧を見ることができます。",
  },
  ko: {
    "n.pages": "{n}페이지",
    "n.pages.one": "{n}페이지",
    "n.lines": "대사 {n}개",
    "n.lines.one": "대사 {n}개",
    "find.open": "찾기",
    "find.openTitle": "프로젝트 전체에서 단어나 문구를 찾아 바꿔요 ({key})",
    "find.title": "이 프로젝트에서 찾기",
    "names.title": "이 프로젝트의 고유명사",
    "find.close": "닫기",
    "find.ph": "찾기",
    "find.replacePh": "바꿀 말",
    "find.case": "대소문자 구분",
    "find.word": "단어 단위",
    "find.regex": "패턴 (정규식)",
    "find.wordTitle": "단어 단위. 일본어와 중국어는 글자 종류가 바뀌는 곳으로 나눠요",
    "find.in": "찾을 곳",
    "find.inTr": "번역에서",
    "find.inSrc": "원문에서",
    "find.more": "더 보기",
    "find.where": "원문에 이 말이 있는 대사만",
    "find.wherePh": "페이지에 쓰인 말",
    "find.showReplace": "바꾸기 보이기·숨기기",
    "find.count": "{hits} · {pages}",
    "find.countMore": "{n}개가 넘어요. 처음 {n}개만 보여 줘요",
    "find.empty": "단어나 문구를 입력하세요. 띄어쓰기와 대소문자는 설정한 대로 구분해요.",
    "find.none": "“{q}”을(를) 찾지 못했어요.",
    "find.noneHint": "띄어쓰기도 구분해요. ‘대소문자 구분’이나 ‘단어 단위’를 꺼 보세요.",
    "find.badPattern": "이 패턴은 쓸 수 없어요: {msg}",
    "find.slowPattern": "이 패턴은 너무 오래 걸려요. 더 간단하게 해 주세요.",
    "find.noWorker": "지금 이 브라우저에서는 패턴을 쓸 수 없어요. 패턴 없이 찾아 주세요.",
    "find.page": "{n}페이지",
    "find.pageHits": "{n}개",
    "find.pageHits.one": "{n}개",
    "find.colSrc": "원문",
    "find.colTr": "번역",
    "find.line": "{n}번 대사",
    "find.go": "이 대사로 가기",
    "find.next": "다음 결과",
    "find.prev": "이전 결과",
    "find.neighbours": "앞뒤 대사",
    "find.tick": "{n}번 대사에서 바꾸기",
    "find.replaceOne": "바꾸기",
    "find.replacePage": "이 페이지에서 바꾸기 ({n})",
    "find.replaceAll": "모두 바꾸기 ({n})",
    "find.confirmAll": "{pages}의 {hits}를 바꿀까요? 페이지마다 실행 취소 단계가 하나씩 생겨요.",
    "find.confirmAllOne": "{pages}의 {hits}를 바꿀까요? 이 페이지들 전체가 실행 취소 한 단계로 묶여요.",
    "find.chipKept": "원본 유지",
    "find.chipWaiting": "대기 중",
    "find.kept": "원본 유지 대사라서 바꾸지 않아요",
    "find.waiting": "번역 모델을 기다리는 대사라서 바꾸지 않아요",
    "find.wouldEmpty": "대사가 비게 되어 바꾸지 않아요",
    "find.tooLong": "대사가 너무 길어져서 바꾸지 않아요",
    "find.unchanged": "바꿔도 대사가 그대로예요",
    "find.changedMeanwhile": "그사이 대사가 바뀌어서 바꾸지 않았어요",
    "find.pageWaiting": "페이지가 번역 모델을 기다리고 있어서 바꾸지 않았어요",
    "find.unsaved": "이 페이지에 적용하지 않은 변경이 있어요. 먼저 적용하거나 버리세요",
    "find.busy": "프로젝트 작업이 진행 중이에요. 찾기는 지금 할 수 있고, 바꾸기는 끝난 뒤에 할 수 있어요.",
    "find.srcOnly": "바꾸기는 번역을 바꿔요. 잘못 읽은 원문은 그 대사의 ‘원문 고치기’로 고치세요.",
    "find.working": "바꾸는 중…",
    "find.queued": "페이지를 다시 식자하고 있어요.",
    "find.notYet": "아직 적용되지 않았어요.",
    "find.done": "{pages}에서 {n}개를 바꿨어요.",
    "find.doneNone": "바꾼 것이 없어요.",
    "find.skipped": "대사 {n}개는 바꾸지 않았어요",
    "find.skipped.one": "대사 {n}개는 바꾸지 않았어요",
    "find.skippedLine": "{page}페이지 {line}번 대사: {why}",
    "find.undoAll": "모두 실행 취소",
    "find.undone": "{pages}에서 실행 취소했어요.",
    "find.undoSome": "{pages}에서 실행 취소했어요. {q}페이지는 그 뒤에 바뀌어 있었어요.",
    "find.failed": "바꾸지 못했어요: {msg}",
    "find.sent": "보냈어요. 저희 GPU 작업이 페이지를 다시 식자하고, 끝나면 대사에 반영돼요.",
    "find.sentDone": "페이지를 다시 식자했어요.",
    "find.sentFail": "변경하지 못했어요 ({code}). 바뀐 것이 없어요.",
    "find.sentRefused": "변경하지 못했어요. 바뀐 것이 없어요.",
    "find.sentPartial": "대사는 바뀌었지만, 그 페이지들의 식자가 멈췄어요. ▶ 이어서 하기를 누르세요.",
    "find.cloudOne": "온라인 서비스에서는 여러 페이지를 한 번에 바꾸는 기능을 준비 중이에요. 지금은 한 페이지씩 바꿔 주세요.",
    "find.cloudOpen": "지금은 열어 둔 페이지의 결과만 바꿀 수 있어요. 먼저 이 대사로 가세요.",
    "names.open": "고유명사",
    "names.openN": "고유명사 · {n}",
    "names.dot": "확인할 고유명사 {n}개",
    "names.dot.one": "확인할 고유명사 {n}개",
    "names.intro": "각 고유명사(사람이나 장소의 이름, 정해진 말)를 {dst}로 쓰는 법이에요. 하나를 바꾸면 그 말이 들어간 대사를 모두 다시 식자하고, 이후 페이지에도 적용해요.",
    "names.colSrc": "페이지 표기 ({src})",
    "names.colTr": "쓰는 법 ({dst})",
    "names.colUse": "쓰임",
    "names.colBy": "정한 쪽",
    "names.use": "{lines} · {pages}",
    "names.byModel": "번역 모델",
    "names.byUser": "나",
    "names.byAgent": "에이전트",
    "names.check.differs": "대사 {n}개에서 다르게 썼어요",
    "names.check.differs.one": "대사 {n}개에서 다르게 썼어요",
    "names.check.reading": "여러 가지로 읽을 수 있어요",
    "names.check.spelling": "여러 가지로 적을 수 있어요",
    "names.check.characters": "글자는 추측이에요",
    "names.edit": "바꾸기",
    "names.editOf": "“{src}” 쓰는 법 바꾸기",
    "names.reading": "“{src}” 쓰는 법",
    "names.cancel": "취소",
    "names.save": "저장하고 대사 {n}개 고치기",
    "names.save.one": "저장하고 대사 {n}개 고치기",
    "names.saveNone": "저장",
    "names.also": "이 표기들도 함께 바꾸기",
    "names.alsoPh": "다른 표기 (쉼표로 구분)",
    "names.saved": "“{src}”을(를) “{tr}”(으)로 정했어요. {pages}에서 {lines}를 고쳤어요.",
    "names.savedNone": "“{src}”을(를) “{tr}”(으)로 정했어요.",
    "names.unmatched": "대사 {n}개는 페이지에 이 고유명사가 있지만 다르게 썼어요.",
    "names.unmatched.one": "대사 {n}개는 페이지에 이 고유명사가 있지만 다르게 썼어요.",
    "names.show": "대사 보기",
    "names.again": "이 대사 {n}개 다시 번역",
    "names.again.one": "이 대사 {n}개 다시 번역",
    "names.againAsk": "{pages}의 {lines}를 번역 모델로 다시 번역할까요?",
    "names.againSent": "대사를 다시 번역하고 있어요.",
    "names.remove": "고유명사 아님",
    "names.removeTitle": "이 항목을 목록에서 빼요. 이 프로젝트에서는 번역 모델이 쓰지 않아요",
    "names.removed": "“{src}”을(를) 목록에서 뺐어요.",
    "names.offHead": "고유명사가 아닌 것 ({n})",
    "names.restore": "다시 쓰기",
    "names.restored": "“{src}”을(를) 다시 고유명사로 쓸 수 있어요. 쓰는 법을 입력하세요.",
    "names.add": "+ 고유명사",
    "names.card": "고유명사",
    "names.changeAll": "표기를 모두 바꾸기",
    "names.back": "검색 결과로 돌아가기",
    "find.pos": "{n}개 중 {i}번째",
    "find.posNone": "결과 없음",
    "find.listShow": "검색 결과 보기",
    "find.listHide": "검색 결과 숨기기",
    "names.addSrcPh": "원문 표기",
    "names.addTrPh": "쓰는 법",
    "names.empty": "아직 고유명사가 없어요. 프로젝트를 번역하면 여기에 나와요. 직접 추가할 수도 있어요.",
    "names.running": "저장했어요. 지금부터 번역하는 페이지에 적용해요. 앞 페이지는 프로젝트가 끝난 뒤에 고칠 수 있어요.",
    "names.later": "번역 중에 바꿨어요. 앞의 대사 {n}개는 아직 예전 표기예요.",
    "names.later.one": "번역 중에 바꿨어요. 앞의 대사 {n}개는 아직 예전 표기예요.",
    "names.laterDo": "고치기",
    "names.updated": "{pages}에서 {lines}를 고쳤어요.",
    "names.bad": "고유명사는 한 줄에 1~40자예요.",
    "names.full": "한 프로젝트에 직접 정할 수 있는 고유명사는 200개까지예요.",
    "names.failed": "변경하지 못했어요: {msg}",
    "names.cloudOff": "온라인 서비스에서는 고유명사 바꾸기를 준비 중이에요. 지금은 목록을 볼 수 있어요.",
  },
};
function fdLang() {
  if (typeof i18nTableLang === "function") return i18nTableLang("FIND_I18N", FIND_I18N);   // web/i18n.js: uiLang, <html lang>, the packs
  const h = String(document.documentElement.lang || "");
  return FIND_I18N[h] ? h : "en";
}
/** fdT("find.page", {n}) in the language now; English, then the key itself, when a word is missing. */
function fdT(key, vars) {
  let s = (typeof i18nTableWord === "function" ? i18nTableWord("FIND_I18N", FIND_I18N, fdLang(), key) : FIND_I18N[fdLang()]?.[key]) ?? FIND_I18N.en[key] ?? key;
  if (vars) s = s.replace(/\{(\w+)\}/g, (m, k) => (k in vars ? String(vars[k]) : m));
  return s;
}
/** fdTn("find.count", 1, {p: 1}): the form for n things ("….one" where the language counts n as one and the words have it). */
function fdTn(key, n, vars) {
  let one = false;
  try { one = new Intl.PluralRules(fdLang()).select(Number(n)) === "one" && Number(n) !== 0; } catch (e) { one = fdLang() === "en" && Number(n) === 1; }
  return fdT(one && FIND_I18N.en[key + ".one"] ? key + ".one" : key, { n, ...vars });
}
;
// /static/find.js
// SPDX-License-Identifier: AGPL-3.0-only
// 🔍 Find and replace over the open project, with 📛 the proper nouns folded in: ONE slim bar at the top of the project
// (under its head, as a browser's or an editor's Find), opened by the Find button of the project's bar (#fd-open) or
// Ctrl / ⌘ + F (projects.js calls window.findKey). The results drop down right under the bar; a click on one (or Enter)
// folds them away, opens its page, outlines and flashes the spot and marks its row in the lines. A typed proper noun
// shows its card first; the whole list of proper nouns is behind the bar's ⋯. The page works without this file (the
// button stays hidden).
// - The search runs in this tab on the project detail the page already holds (MG.job): the shared engine
//   web/mcp/find_core.mjs (the same file the agent tools use). No request is made; a server never gets a pattern. A
//   pattern (regular expression) runs in web/find_worker.mjs, ended after 3 s.
// - A change is the finished new text of each line: POST /api/projects/{id}/edits {what, pages, names} on a server
//   that has it (GET /api/info features.edits; docs/CONTRACT.md §5), where the server changes a line only while it still
//   reads `was`, makes one undo step per page and letters the pages again. The online service with features.edits: the
//   same body inside ONE sealed edit task (cloud.js cloudTask, fields {edits, what, names?}). Without features.edits:
//   only the hits on the open page, through that page's own edit; the Proper nouns list can be read, not changed.
// - Names: the project's glossary with the layer a person set (job.names: set / off / later). A change of a reading =
//   the name stored + the lines whose original prints it and that hold the old reading (find_core namePlan).
// Hooked to the project screen without a call from it: whenever projects.js draws the project's head (#mg-state) this
// file looks at MG.job again. Words: web/find_i18n.js (fdT, fdTn); the bar's help web/i18n.js help.find.
"use strict";
const FD_CORE_URL = "/static/mcp/find_core.mjs", FD_WORKER_URL = "/static/find_worker.mjs", FD_LIMIT_MS = 3000;
const FD_DRAWN = 20;        // result groups past this many start folded and are drawn when opened
const FD_SENT_WAIT = 60000; // a sealed task the service shows no sign of after this long is taken as lost
// (tab "find" = the results under the bar, "names" = the list of proper nouns there; fold = the results folded away, the
// bar alone; menu = the ⋯ menu open)
const FD = { core: null, open: false, tab: "find", built: "", job: null, jid: "", rows: null, todo: 0, opener: null, fold: false, menu: false, lit: null, litT: 0, roomOn: false, roomT: 0,
  q: "", rep: "", mc: false, ww: false, re: false, src: false, where: "", more: false, showRep: false,
  res: null, plan: null, err: "", seq: 0, timer: 0, worker: null, cur: -1, groups: [], planMap: new Map(), skipMap: new Map(),
  off: new Set(), folded: new Map(), ctx: new Set(), busy: false, after: null, sent: null, sentT: 0, gate: "", gateT: 0,
  nm: { edit: null, tr: "", also: "", add: false, addSrc: "", addTr: "", msg: null, toMsg: null, at: "list" } };   // (toMsg: nmSend;
// at: where the proper noun's form and the answer of its change are, "card" = the card under the bar, "list" = the list)
// (FD.err, FD.after.text / .note and FD.nm.msg.text / .sent are recipes, web/i18n.js tWords: a new page language words them again)
const fdW = (k, v) => (typeof fdT === "function" ? fdT(k, v) : k);
const fdWn = (k, n, v) => (typeof fdTn === "function" ? fdTn(k, n, v) : k);
const fdMac = () => /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent || "");
const fdKeyName = () => (fdMac() ? "⌘F" : "Ctrl + F");
const fdMulti = () => !!APP.info?.features?.edits;   // the server takes a change of many pages and of the proper-noun list
// is the project at work? On your own PC one that only waits behind another takes a change, as Apply does (lines.js lnRunWhy)
const fdActive = () => !!MG.job && (typeof mgJobActive === "function" ? mgJobActive(MG.job) : false) && (inCloud() || MG.job.state !== "queued");
// ✎ Edit mode: 💾 Apply takes the changes of all pages together (web/collect.js), so Find reads the lines as they stand there,
// changes not applied yet included, and Replace and a proper noun's new reading become changes there: nothing is sent
const fdKeeps = () => typeof ED !== "undefined" && ED.open && typeof kpOn === "function" && kpOn() && fdMulti();
const fdJob = () => (fdKeeps() ? kpLines() : MG.job);
const fdPageNo = (name) => { const i = MG.job ? MG.job.pages.findIndex((p) => p.name === name) : -1; return i < 0 ? String(name) : String(i + 1); };
const fdIco = (name) => `<svg class="ico" aria-hidden="true"><use href="#i-${name}"/></svg>`;
const fdMotion = () => (matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth");

// ---------------------------------------------------------------- the Find button of the project's bar
function fdNameRows() {
  if (FD.rows) return FD.rows;
  let rows = [];
  try { rows = FD.core && MG.job ? FD.core.nameRows(MG.job) : []; } catch (e) { rows = []; }
  const order = new Map((MG.job?.pages || []).map((p, i) => [p.name, i]));
  const look = (r) => r.check.includes("differs") || r.check.includes("reading");
  // to check first, then by the first page that prints the name (a name no page prints: last)
  rows = rows.map((r, i) => ({ ...r, look: look(r), at: r.first == null ? 1e9 : order.get(r.first) ?? 1e9, i }))
    .sort((a, b) => Number(b.look) - Number(a.look) || a.at - b.at || a.i - b.i);
  FD.todo = rows.filter((r) => r.look).length;
  return (FD.rows = rows);
}
function fdButtons() {
  const b = $("#fd-open"); if (!b) return;
  const j = MG.job, has = !!j && !!FD.core;
  b.hidden = !has;
  if (!has) return;
  // a project that does not open with this key (the online service), or without pages yet: nothing to look through
  b.disabled = !!j.lock || !j.pages.length;
  btnText(b, fdW("find.open"));
  fdNameRows();
  // proper nouns to check: a dot on the button (and on the bar's ⋯, where their list is)
  const dot = FD.todo ? fdWn("names.dot", FD.todo) : "";
  b.title = fdW("find.openTitle", { key: fdKeyName() }) + (dot ? " · " + dot : "");
  if (dot) b.setAttribute("aria-label", fdW("find.open") + ", " + dot); else b.removeAttribute("aria-label");
  let d = b.querySelector(".fd-dot");
  if (!d && FD.todo) { d = document.createElement("span"); d.className = "fd-dot"; d.setAttribute("aria-hidden", "true"); b.append(d); }
  if (d) d.hidden = !FD.todo;
  b.setAttribute("aria-keyshortcuts", fdMac() ? "Meta+F" : "Control+F");
  b.setAttribute("aria-expanded", String(FD.open));
  fdMenuMarks();
}

// ---------------------------------------------------------------- the project was drawn again (or another one opened)
// another project, or none: the hits, what a replace did and the proper nouns' forms of the last one are gone
function fdForget() {
  clearInterval(FD.sentT);
  Object.assign(FD, { res: null, plan: null, lines: null, err: "", cur: -1, groups: [], after: null, sent: null, sentT: 0, busy: false });
  FD.off.clear(); FD.folded.clear(); FD.ctx.clear();
  FD.nm = { edit: null, tr: "", also: "", add: false, addSrc: "", addTr: "", msg: null, toMsg: null, at: "list" };
}
/** The session ended (web/projects.js mgWipe): also the words looked for and the bar itself (hidden, it still holds the
 * hits' lines and the proper nouns); it is built anew when it is opened again. */
function fdWipe() {
  fdClose(false); fdForget();
  clearTimeout(FD.timer); FD.seq++; FD.worker?.();
  $("#fd")?.replaceChildren();
  Object.assign(FD, { built: "", job: null, jid: "", rows: null, todo: 0, opener: null, tab: "find", q: "", rep: "", where: "",
    more: false, showRep: false, timer: 0, planMap: new Map(), skipMap: new Map() });
}
function fdSync() {
  const j = MG.job || null, changed = j !== FD.job, other = (j?.id || "") !== FD.jid;
  FD.job = j; FD.jid = j?.id || "";
  if (changed) FD.rows = null;
  if (other) fdForget();
  fdButtons();
  if (!j || $("#mg-viewer")?.hidden || $(".mg-wrap")?.classList.contains("nc-on")) { if (FD.open) fdClose(false); return; }
  fdSentSettle();
  if (FD.lit && FD.lit.page !== mgCur()?.name) fdUnflash();   // another page: the outline of a hit goes
  if (!FD.open) return;
  if (FD.built !== fdLangNow()) fdBuild();
  if (changed) { if (FD.tab === "find") fdRun(); else fdNames(); FD.gate = fdGateSig(); }
  else fdGate();
  fdStatus();
}
const fdLangNow = () => (typeof uiLang === "function" ? uiLang() : "en");
// what decides which hits can be replaced now: the project at work, the pages with unsaved edits, the open page
const fdGateSig = () => [fdActive(), [...MG.dirty].join(","), MG.page, fdMulti(), FD.busy, !!FD.sent, fdKeeps()].join("|");
function fdGate() {
  const sig = fdGateSig();
  if (sig === FD.gate || !FD.open) return;
  FD.gate = sig;
  const keeps = fdKeeps(), again = keeps || FD.keeps; FD.keeps = keeps;   // (Edit mode opened, closed or changed: other lines to read)
  if (FD.tab !== "find") fdNames(); else if (again && FD.q) fdRun(); else fdDraw();
}
function fdGateSoon() { if (FD.open && !FD.gateT) FD.gateT = setTimeout(() => { FD.gateT = 0; fdGate(); }, 0); }

// ---------------------------------------------------------------- open, close; the results or the proper nouns under the bar
function fdSelText() {   // the text selected in the lines table or the line card, for the Find field
  const a = document.activeElement;
  let s = "";
  if (a && /^(TEXTAREA|INPUT)$/.test(a.tagName) && a.closest("#mg-units, #rd-card") && typeof a.selectionStart === "number") s = a.value.slice(a.selectionStart, a.selectionEnd);
  else { const sel = getSelection(); if (sel && !sel.isCollapsed && $$("#mg-units, #rd-card").some((el) => el.contains(sel.anchorNode))) s = String(sel); }
  s = s.trim();
  return s && !/[\r\n]/.test(s) && [...s].length <= 200 ? s : "";
}
// the bar's place: under ✎ Edit mode's tool row while that window is open (web/reader.js), else right under the project's
// head, across the project (index.html keeps an empty #fd for it)
function fdPlace() {
  const fd = $("#fd"), head = window.edOn?.() ? $("#ed-tools") : $("#mg-viewer .mg-head");
  if (fd && head && head.nextElementSibling !== fd) head.after(fd);
}
/** Open the bar: tab "find" (the results under it) or "names" (the list of proper nouns there). */
function fdOpen(tab) {
  /* hosted */
  if (MG.job?.sample) return false;   // 📚 a sample: no finder (Ctrl + F gives the browser's own find)
  /* /hosted */
  const btn = $("#fd-open");
  // (Find is a tool of ✎ Edit mode: Ctrl + F on the project screen opens that window first)
  if (MG.job && FD.core && btn && !btn.hidden && !btn.disabled && !window.edOn?.() && !window.edOpen?.({ keepFocus: true })) return false;
  if (!MG.job || !FD.core || !btn || btn.hidden || btn.disabled || (typeof MGR !== "undefined" && MGR.open) || OV.open || mgHiddenBehind()) return false;
  const sel = tab === "names" ? "" : fdSelText();
  if (!FD.open) {
    FD.opener = document.activeElement && document.activeElement !== document.body ? document.activeElement : btn;
    FD.open = true;
    fdPlace();
    $("#fd").hidden = false; document.body.classList.add("fd-on");
  }
  if (FD.built !== fdLangNow()) fdBuild();
  if (sel) { FD.q = sel; $("#fd-q").value = sel; FD.after = null; }
  FD.fold = false;
  fdTab(tab, true);
  fdPin(); fdBarH(); fdRoomWatch();
  return true;
}
function fdClose(back = true) {
  if (!FD.open) return;
  FD.open = false;
  fdMenu(false);
  $("#fd").hidden = true; document.body.classList.remove("fd-on");
  fdUnflash();
  fdButtons();
  const o = FD.opener; FD.opener = null;
  if (back) { if (o && document.contains(o) && o.getClientRects().length) o.focus(); else $("#fd-open")?.focus(); }
}
function fdTab(tab, focus) {
  FD.tab = tab === "names" ? "names" : "find";
  const f = FD.tab === "find";
  $("#fd-find").hidden = !f; $("#fd-names").hidden = f;
  if (!f) FD.fold = false;
  fdFold(FD.fold);
  fdButtons();
  FD.gate = fdGateSig();
  if (f) { fdRun(); if (focus) { const q = $("#fd-q"); q.focus(); q.select(); } }
  else { fdNames(); if (focus) ($("#fd-names .nm-row") || $("#nm-add-sw") || $("#fd-names-back"))?.focus(); }
}
/** The results folded away (the bar alone: the page in view) or shown under the bar. */
function fdFold(on) {
  FD.fold = !!on;
  const d = $("#fd-drop"), sw = $("#fd-list-sw"); if (!d || !sw) return;
  d.hidden = FD.fold;
  sw.setAttribute("aria-expanded", String(!FD.fold));
  const k = FD.fold ? "find.listShow" : "find.listHide";
  sw.setAttribute("aria-label", fdW(k)); sw.title = fdW(k);
}
// the bar's height, for what scrolls into view under it (find.css: a hit's outline, scroll-margin)
function fdBarH() {
  const fd = $("#fd"); if (!fd || fd.hidden) return;
  document.documentElement.style.setProperty("--fd-bar-h", Math.ceil(fd.getBoundingClientRect().height) + "px");
  fdRoom();
}
// what drops down under the bar ends above the window's bottom (a phone: above its tab bar, the page's scroll padding)
// wherever the bar is: stuck at the top or still in its place under the project's head (find.css .fd-drop --fd-room;
// set on the drop alone, so a scroll restyles nothing else)
function fdRoom() {
  const fd = $("#fd"), d = $("#fd-drop"); if (!fd || !d || fd.hidden) return;
  // (✎ Edit mode: the drop lies over the page and the card, down to the window's bottom; reader.css caps it at 60 %)
  const pad = window.edOn?.() ? 0 : parseFloat(getComputedStyle(document.documentElement).scrollPaddingBottom) || 0;
  // (never under 160 px where the page can scroll the bar up; Edit mode's window can't, so there it is what is left: a phone held sideways)
  d.style.setProperty("--fd-room", Math.max(window.edOn?.() ? 72 : 160, Math.floor(innerHeight - pad - fd.getBoundingClientRect().bottom - 20)) + "px");
}
// little room under the bar (it sits low in the window: a phone, a window made smaller with the bar open): the window
// scrolls so the bar goes to the top, where it stays (sticky), as a phone browser's own find bar
function fdPin() {
  const fd = $("#fd"); if (!fd || fd.hidden || window.edOn?.()) return;   // (✎ Edit mode: a fixed window, no page scroll)
  const pad = parseFloat(getComputedStyle(document.documentElement).scrollPaddingBottom) || 0;
  const r = fd.getBoundingClientRect(), top = parseFloat(getComputedStyle(fd).top) || 0;
  if (innerHeight - pad - r.bottom - 20 < 240 && r.top > top + 1) scrollTo({ top: scrollY + r.top - top, behavior: "auto" });
}
function fdRoomWatch() {
  if (FD.roomOn) return;
  FD.roomOn = true;
  const f = () => { if (FD.open && !FD.roomT) FD.roomT = requestAnimationFrame(() => { FD.roomT = 0; fdRoom(); }); };
  addEventListener("scroll", f, { passive: true }); addEventListener("resize", f);
}
// Ctrl / ⌘ + F on an open project (projects.js): true = taken; with the Find field focused already the browser's own find
window.findKey = () => (FD.open && FD.tab === "find" && document.activeElement === $("#fd-q") ? false : fdOpen("find"));
window.findOpen = fdOpen;

// ---------------------------------------------------------------- the ⋯ menu: Pattern, Only lines whose original holds, the proper nouns
function fdMenu(on, focus) {
  FD.menu = !!on;
  const m = $("#fd-menu"), b = $("#fd-more"); if (!m || !b) return;
  m.hidden = !FD.menu; b.setAttribute("aria-expanded", String(FD.menu));
  if (FD.menu) { fdMenuMarks(); if (focus) fdMenuItems()[0]?.focus(); }
}
const fdMenuItems = () => $$("#fd-menu .fd-mi").filter((x) => !x.disabled && x.getClientRects().length);
function fdMenuMarks() {
  const sw = $("#fd-names-sw"); if (!sw) return;
  const rows = fdNameRows(), w = rows.length ? fdW("names.openN", { n: rows.length }) : fdW("names.open");
  const dot = FD.todo ? fdWn("names.dot", FD.todo) : "";
  sw.querySelector(".fd-mt").textContent = w;
  sw.setAttribute("aria-label", w + (dot ? ", " + dot : ""));
  sw.setAttribute("aria-pressed", String(FD.tab === "names"));
  for (const d of [sw.querySelector(".fd-dot"), $("#fd-more .fd-dot")]) if (d) d.hidden = !FD.todo;
  $("#fd-more").setAttribute("aria-label", fdW("find.more") + (dot ? ", " + dot : ""));
  $("#fd-name-add").hidden = !nmCanChange();
}

// ---------------------------------------------------------------- the bar (drawn once per page language)
// row 1: field · "3 of 12" · ↑ ↓ · Aa ab · Translation / Original · Replace ▾ · ⋯ · ≡ (the results) · ✕
// row 2 (Replace ▾): Replace with · Replace · Replace all; row 3 (⋯ Only lines whose original holds): that field.
// Under the bar, over the page: the results (the count, what a replace did, a proper noun's card, the hits by page),
// or the list of proper nouns.
function fdBuild() {
  const box = $("#fd"); if (!box) return;
  FD.built = fdLangNow();
  const W = (k, v) => esc(fdW(k, v)), mod = fdMac() ? "⌘" : "Ctrl";
  const tog = (id, text, k, key) => `<button type="button" class="fd-tog" id="${id}" aria-pressed="false" aria-label="${W(k)}" title="${esc(fdW(id === "fd-ww" ? "find.wordTitle" : k) + ` (Alt + ${key})`)}" aria-keyshortcuts="Alt+${key}">${text}</button>`;
  const dots = `<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><circle cx="5" cy="12" r="2"/><circle cx="12" cy="12" r="2"/><circle cx="19" cy="12" r="2"/></svg>`;
  // (the results' switch: a list, not an arrow beside ↑ ↓; "+ Proper noun" in the menu without a second "+")
  const list = `<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6h11M9 12h11M9 18h11M4.5 6h.01M4.5 12h.01M4.5 18h.01"/></svg>`;
  // (only the lines whose original holds a word: a funnel, not a second list sign)
  const funnel = `<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 5h16l-6 7.5V19l-4-2v-4.5z"/></svg>`;
  const add = fdW("names.add").replace(/^\+\s*/, "");
  box.setAttribute("role", "search"); box.removeAttribute("aria-labelledby"); box.setAttribute("aria-label", fdW("find.title"));
  box.innerHTML = `<div class="fd-row1">`
    + `<span class="fd-field">${fdIco("search")}<input type="text" id="fd-q" maxlength="200" autocomplete="off" autocapitalize="off" spellcheck="false" enterkeyhint="search" placeholder="${W("find.ph")}" aria-label="${W("find.ph")}" aria-describedby="fd-pos fd-status" aria-controls="fd-drop">`
    + `<span class="fd-pos" id="fd-pos" role="status"></span></span>`
    + `<span class="fd-nav"><button type="button" class="ghost sm" id="fd-prev" aria-label="${W("find.prev")}" title="${W("find.prev")} (Shift + Enter)">${fdIco("chev-left")}</button>`
    + `<button type="button" class="ghost sm" id="fd-next" aria-label="${W("find.next")}" title="${W("find.next")} (Enter)">${fdIco("chev-right")}</button></span>`
    + `<span class="fd-togs">${tog("fd-mc", "Aa", "find.case", "C")}${tog("fd-ww", "ab", "find.word", "W")}</span>`
    + `<div class="seg sm" id="fd-in" role="group" aria-label="${W("find.in")}"><button type="button" data-in="tr" title="${W("find.inTr")}">${W("find.colTr")}</button><button type="button" data-in="src" title="${W("find.inSrc")}">${W("find.colSrc")}</button></div>`
    + `<button type="button" class="ghost sm fd-repsw" id="fd-rep-sw" aria-expanded="false" aria-controls="fd-rep-row" title="${W("find.showReplace")} (${mod} + Shift + H)"><span>${W("find.replaceOne")}</span>${fdIco("chev-down")}</button>`
    + `<span class="fd-mwrap"><button type="button" class="ghost sm fd-more" id="fd-more" aria-expanded="false" aria-controls="fd-menu" title="${W("find.more")}">${dots}<span class="fd-dot" hidden aria-hidden="true"></span></button>`
    + `<div class="fd-menu" id="fd-menu" hidden>`
    // (on a phone Replace ▾ has no room in the bar: it is the menu's first line there; find.css shows one of the two)
    + `<button type="button" class="fd-mi" id="fd-rep-mi" aria-expanded="false" aria-controls="fd-rep-row"><span class="fd-mk" aria-hidden="true">⇄</span><span class="fd-mt">${W("find.replaceOne")}</span></button>`
    + `<button type="button" class="fd-mi" id="fd-re" aria-pressed="false" title="${W("find.regex")} (Alt + R)" aria-keyshortcuts="Alt+R"><span class="fd-mk" aria-hidden="true">.*</span><span class="fd-mt">${W("find.regex")}</span></button>`
    + `<button type="button" class="fd-mi" id="fd-where-sw" aria-pressed="false" aria-controls="fd-more-box"><span class="fd-mk" aria-hidden="true">${funnel}</span><span class="fd-mt">${W("find.where")}…</span></button>`
    + `<button type="button" class="fd-mi" id="fd-names-sw" aria-pressed="false" aria-controls="fd-names"><span class="fd-mk" aria-hidden="true">${fdIco("tag")}</span><span class="fd-mt"></span><span class="fd-dot" hidden aria-hidden="true"></span></button>`
    + `<button type="button" class="fd-mi" id="fd-name-add"><span class="fd-mk" aria-hidden="true">+</span><span class="fd-mt">${esc(add)}</span></button></div></span>`
    + `<button type="button" class="ghost sm fd-listsw" id="fd-list-sw" aria-expanded="true" aria-controls="fd-drop">${list}</button>`
    + `<button type="button" class="ghost sm fd-x" id="fd-close" aria-label="${W("find.close")}" title="${W("find.close")} (Esc)">${fdIco("close")}</button></div>`
    + `<div class="fd-row2" id="fd-rep-row" hidden><input type="text" id="fd-rep" maxlength="500" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="${W("find.replacePh")}" aria-label="${W("find.replacePh")}" aria-describedby="fd-rep-note">`
    + `<button type="button" class="ghost sm" id="fd-rep-one" title="${W("find.replaceOne")} (Enter)">${W("find.replaceOne")}</button>`
    + `<button type="button" class="primary sm" id="fd-rep-all" title="(${mod} + Enter)"></button></div>`
    + `<p class="fd-note" id="fd-rep-note" hidden></p>`
    + `<div class="fd-row2 fd-more-box" id="fd-more-box" hidden><label for="fd-where">${W("find.where")}</label><input type="text" id="fd-where" maxlength="200" autocomplete="off" spellcheck="false" placeholder="${W("find.wherePh")}"></div>`
    + `<div class="fd-drop" id="fd-drop">`
    // (a proper noun's card first, above the count and the hits)
    + `<div class="fd-find" id="fd-find"><div class="fd-card" id="fd-card" hidden></div><p class="fd-status" id="fd-status" role="status"></p><div class="fd-empty" id="fd-empty" hidden></div>`
    + `<div class="fd-after" id="fd-after" role="status" hidden></div><div class="fd-results" id="fd-results"></div></div>`
    + `<div class="fd-names" id="fd-names" hidden></div></div>`;
  $("#fd-q").value = FD.q; $("#fd-rep").value = FD.rep; $("#fd-where").value = FD.where;
  fdFormMarks(); fdFold(FD.fold); fdMenuMarks(); fdMenu(FD.menu);   // (drawn again in a new language: the ⋯ menu as it was)
  // ---- the bar
  $("#fd-close").onclick = () => fdClose(true);
  // what is typed: the results come back under the bar (from the list of proper nouns too)
  const again = (ms) => {
    FD.after = null; FD.cur = -1; fdUnflash();
    if (FD.nm.msg && FD.nm.at === "card") FD.nm.msg = null;
    if (FD.tab !== "find") { FD.tab = "find"; $("#fd-find").hidden = false; $("#fd-names").hidden = true; fdMenuMarks(); }
    if (FD.fold) fdFold(false);
    fdRunSoon(ms);
  };
  $("#fd-q").oninput = () => { FD.q = $("#fd-q").value; FD.off.clear(); again(200); };
  $("#fd-where").oninput = () => { FD.where = $("#fd-where").value; again(200); };
  $("#fd-rep").oninput = () => { FD.rep = $("#fd-rep").value; fdRunSoon(200); };
  for (const [id, k] of [["#fd-mc", "mc"], ["#fd-ww", "ww"], ["#fd-re", "re"]]) $(id).onclick = () => { FD[k] = !FD[k]; fdFormMarks(); again(0); };
  $$("#fd-in button").forEach((b) => { b.onclick = () => { FD.src = b.dataset.in === "src"; fdFormMarks(); again(0); }; });
  $("#fd-rep-sw").onclick = () => fdRepShow(!FD.showRep, true);
  $("#fd-rep-mi").onclick = () => { fdMenu(false); fdRepShow(!FD.showRep, true); };
  // a click in the field brings the results back (a phone has no other room for them)
  $("#fd-q").addEventListener("pointerdown", () => { if (FD.fold && FD.tab === "find") { fdFold(false); fdDraw(); } });
  $("#fd-prev").onclick = () => fdStep(-1); $("#fd-next").onclick = () => fdStep(1);
  $("#fd-rep-one").onclick = () => fdReplace("hit");
  $("#fd-rep-all").onclick = () => fdReplace("all");
  $("#fd-list-sw").onclick = () => { fdFold(!FD.fold); if (!FD.fold) { if (FD.tab === "find") fdDraw(); else fdNames(); } };
  // ---- the ⋯ menu (a switch stays open in it to show its state; the rest close it)
  $("#fd-more").onclick = () => fdMenu(!FD.menu, true);
  $("#fd-where-sw").onclick = () => {
    FD.more = !FD.more; fdMenu(false); fdFormMarks(); fdBarH();
    if (FD.more) $("#fd-where").focus();
    else { $("#fd-q").focus(); if (FD.where.trim()) again(0); }
  };
  $("#fd-names-sw").onclick = () => { fdMenu(false); fdTab(FD.tab === "names" ? "find" : "names", true); };
  $("#fd-name-add").onclick = () => {
    fdMenu(false); Object.assign(FD.nm, { edit: null, add: true, addSrc: "", addTr: "", at: "list" });
    fdTab("names", false); $("#nm-add-src")?.focus(); nmSee();
  };
  $("#fd-q").onkeydown = (e) => {
    if (e.key === "Enter" && !e.isComposing) { e.preventDefault(); if (FD.timer) fdRun().then(() => fdStep(e.shiftKey ? -1 : 1)); else fdStep(e.shiftKey ? -1 : 1); }
    else if (e.key === "ArrowDown") {
      if (FD.fold) { fdFold(false); fdDraw(); }
      const r = $("#fd-results .fd-go"); if (r) { e.preventDefault(); r.focus(); }
    }
  };
  $("#fd-rep").onkeydown = (e) => {
    if (e.key !== "Enter" || e.isComposing) return;
    e.preventDefault();
    if (e.ctrlKey || e.metaKey) fdReplace("all"); else fdReplace("hit");
  };
  // ---- under the bar: the results
  const res = $("#fd-results");
  res.addEventListener("click", (e) => {
    const g = e.target.closest("[data-g]"), grp = g ? FD.groups[+g.dataset.g] : null; if (!grp) return;
    const row = e.target.closest(".fd-hit"), line = row ? Number(row.dataset.line) : null;
    if (e.target.closest(".fd-gfold")) { FD.folded.set(grp.page, !fdFolded(grp, +g.dataset.g)); fdDraw(); }
    else if (e.target.closest(".fd-ctx-sw")) { if (FD.ctx.has(grp.page)) FD.ctx.delete(grp.page); else FD.ctx.add(grp.page); fdDraw(); }
    else if (e.target.closest(".fd-rep-page")) fdReplace("page", grp);
    else if (e.target.closest(".fd-rep1")) fdReplace("line", grp, line);
    else if (e.target.closest(".fd-go")) { FD.cur = FD.res.hits.findIndex((h) => h.page === grp.page && h.line === line); fdDraw(); fdJump(grp.page, line, "row"); }
  });
  res.addEventListener("change", (e) => {
    const tick = e.target.closest(".fd-tick"); if (!tick) return;
    const row = tick.closest(".fd-hit"), grp = FD.groups[+row.dataset.g], k = grp.page + "|" + row.dataset.line;
    if (tick.checked) FD.off.delete(k); else FD.off.add(k);
    fdCounts();
  });
  res.addEventListener("keydown", (e) => {
    if ((e.key !== "ArrowDown" && e.key !== "ArrowUp") || !e.target.closest(".fd-go")) return;
    const all = $$("#fd-results .fd-go"), to = all[all.indexOf(e.target.closest(".fd-go")) + (e.key === "ArrowDown" ? 1 : -1)];
    e.preventDefault();
    if (to) to.focus(); else if (e.key === "ArrowUp") $("#fd-q").focus();
  });
  $("#fd-empty").addEventListener("click", (e) => { if (e.target.closest("#fd-todo")) fdTab("names", true); });
  // ---- the bar's own keys: Esc closes the ⋯ menu, an open name form, then the bar; ↑ ↓ in the menu; Alt + C / W / R
  // the three switches, Ctrl / ⌘ + Shift + H the Replace row
  box.onkeydown = (e) => {
    if (e.key === "Escape") {
      if (e.defaultPrevented) return;
      e.preventDefault(); e.stopPropagation();
      if (FD.menu) { fdMenu(false); $("#fd-more").focus(); return; }
      if ((FD.nm.edit != null || FD.nm.add) && e.target.closest(".nm-form")) { nmEditEnd(true); return; }
      fdClose(true); return;
    }
    if (FD.menu && e.target.closest("#fd-menu, #fd-more") && ["ArrowDown", "ArrowUp", "Home", "End"].includes(e.key)) {
      e.preventDefault();
      const all = fdMenuItems(), i = all.indexOf(document.activeElement), n = all.length;
      const to = e.key === "Home" ? 0 : e.key === "End" ? n - 1 : i < 0 ? 0 : (i + (e.key === "ArrowDown" ? 1 : -1) + n) % n;
      all[to]?.focus(); return;
    }
    if (FD.tab !== "find") return;
    if (e.altKey && !e.ctrlKey && !e.metaKey && ["KeyC", "KeyW", "KeyR"].includes(e.code)) {
      e.preventDefault(); $({ KeyC: "#fd-mc", KeyW: "#fd-ww", KeyR: "#fd-re" }[e.code]).click();
    } else if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.code === "KeyH") { e.preventDefault(); fdRepShow(true, true); }
  };
  fdNamesWire();
  fdTab(FD.tab, false);
}
function fdFormMarks() {
  if (!$("#fd-q")) return;
  for (const [id, on] of [["#fd-mc", FD.mc], ["#fd-ww", FD.ww], ["#fd-re", FD.re], ["#fd-where-sw", FD.more]]) { $(id).setAttribute("aria-pressed", String(on)); $(id).classList.toggle("on", on); }
  $$("#fd-in button").forEach((b) => { const on = (b.dataset.in === "src") === FD.src; b.classList.toggle("on", on); b.setAttribute("aria-pressed", String(on)); });
  $("#fd-more-box").hidden = !FD.more;
  $("#fd-more").classList.toggle("on", FD.re || FD.more);   // a switch of the menu is on: the ⋯ shows it
  for (const b of [$("#fd-rep-sw"), $("#fd-rep-mi")]) { b.setAttribute("aria-expanded", String(FD.showRep)); b.classList.toggle("on", FD.showRep); }
  $("#fd-rep-row").hidden = !FD.showRep;
}
function fdRepShow(on, focus) {
  FD.showRep = !!on; fdFormMarks(); fdRun(); fdBarH();
  if (FD.showRep && FD.fold) fdFold(false);   // Replace works on the listed hits: the list comes back
  if (focus) (FD.showRep && !fdRepOff() ? $("#fd-rep") : $("#fd-q")).focus();
}

// ---------------------------------------------------------------- the search
const fdQuery = () => ({ query: FD.q, in: FD.src ? "source" : "translation", match_case: FD.mc, whole_word: FD.ww, regex: FD.re,
  ...(FD.more && FD.where.trim() ? { source_contains: FD.where } : {}) });   // (only while its field is shown under the bar)
// the project as the search needs it (what goes to the worker: no pictures' data, nothing that cannot be copied)
const fdLite = (j) => ({ options: { src: j.options?.src, dst: j.options?.dst }, pages: j.pages.map((p) => ({ name: p.name,
  units: (p.units || []).map((u) => ({ id: u.id, src: u.src, tr: u.tr, keep: !!u.keep, pending: !!u.pending, sent: !!u.sent })) })) });
/** One call of the engine with a pattern, in the search worker, ended after FD_LIMIT_MS (code slow_pattern). */
function fdWorker(op, args) {
  return new Promise((ok, bad) => {
    let w = null, timer = 0, over = false;
    const err = (code, message) => Object.assign(new Error(message || code), { code });
    const end = (fn, v) => { if (over) return; over = true; clearTimeout(timer); try { w?.terminate(); } catch (e) { /* gone */ } if (FD.worker === stop) FD.worker = null; fn(v); };
    const stop = () => end(bad, err("stale"));
    try { w = new Worker(FD_WORKER_URL, { type: "module" }); } catch (e) { bad(err("no_worker")); return; }
    FD.worker?.(); FD.worker = stop;   // a newer search ends the one before
    timer = setTimeout(() => end(bad, err("slow_pattern")), FD_LIMIT_MS);
    w.onmessage = (e) => { const m = e.data; if (!m || m.id !== 1) return; if (m.ok) end(ok, m.r); else end(bad, err(String(m.code || ""), String(m.message || ""))); };
    w.onerror = (e) => { e.preventDefault?.(); end(bad, err("no_worker")); };
    w.postMessage({ id: 1, op, args });
  });
}
const fdCall = (op, args) => (FD.re ? fdWorker(op, [fdLite(args[0]), ...args.slice(1)]) : Promise.resolve().then(() => FD.core[op](...args)));
function fdRunSoon(ms) { clearTimeout(FD.timer); FD.timer = setTimeout(() => { FD.timer = 0; fdRun(); }, ms); }
async function fdRun() {
  clearTimeout(FD.timer); FD.timer = 0;
  const seq = ++FD.seq, j = MG.job && fdJob();
  if (!j || !FD.core || !FD.open) return;
  FD.err = "";
  if (!FD.q) { FD.res = null; FD.plan = null; fdIndex(); fdDraw(); return; }
  const q = fdQuery();
  try {
    FD.core.compile(q);   // a pattern that does not compile says so at once
    const res = await fdCall("findInProject", [j, q]);
    const plan = FD.showRep && !FD.src && res.total ? await fdCall("replacePlan", [j, q, FD.rep]) : null;
    if (seq !== FD.seq) return;
    FD.res = res; FD.plan = plan; FD.lines = j;   // (the lines the hits are counted in)
  } catch (e) {
    if (seq !== FD.seq || e.code === "stale") return;
    FD.res = null; FD.plan = null;
    const msg = e.message;
    FD.err = e.code === "slow_pattern" ? () => fdW("find.slowPattern") : e.code === "no_worker" ? () => fdW("find.noWorker") : () => fdW("find.badPattern", { msg });
  }
  if (FD.res && FD.cur >= FD.res.hits.length) FD.cur = -1;
  fdIndex(); fdDraw();
}
// the hits by page and line; the plan's new text and hit count per line; why a line of the plan is left out
function fdIndex() {
  FD.groups = []; FD.planMap = new Map(); FD.skipMap = new Map();
  const j = MG.job; if (!j || !FD.res) return;
  const at = new Map(j.pages.map((p, i) => [p.name, i]));
  let g = null;
  FD.res.hits.forEach((h, i) => {
    if (!g || g.page !== h.page) FD.groups.push(g = { page: h.page, pi: at.get(h.page) ?? -1, lines: [], n: 0 });
    let l = g.lines[g.lines.length - 1];
    if (!l || l.line !== h.line) g.lines.push(l = { line: h.line, state: h.state, hits: [] });
    l.hits.push({ ...h, i }); g.n++;
  });
  if (!FD.plan) return;
  let k = 0;
  for (const pg of FD.plan.pages) for (const u of pg.units) FD.planMap.set(pg.page + "|" + u.id, { ...u, n: FD.plan.per?.[k++] || 1 });
  for (const s of FD.plan.skipped) FD.skipMap.set(s.page + "|" + s.line, s.why);
}
const FD_WHY = { kept: "find.kept", waiting: "find.waiting", would_empty: "find.wouldEmpty", too_long: "find.tooLong", unchanged: "find.unchanged",
  same: "find.unchanged", changed: "find.changedMeanwhile", page_waiting: "find.pageWaiting" };
const fdWhy = (why) => fdW(FD_WHY[why] || "find.unchanged");
/** Why no Replace is offered at all right now ("" = it is offered). */
function fdRepOff() {
  if (FD.src) return fdW("find.srcOnly");
  if (fdActive() || FD.busy) return fdW("find.busy");
  if (FD.sent) return fdW("find.sent");
  return "";
}
/** Why this hit line cannot be replaced now ("" = it can). */
function fdLineOff(g, l) {
  if (l.state === "kept") return fdW("find.kept");
  if (l.state === "waiting") return fdW("find.waiting");
  // (before the plan's own reasons: the plan is made from the saved lines, not from what is typed on that page)
  if (MG.dirty.has(g.pi) && !fdKeeps()) return fdW("find.unsaved");
  const k = g.page + "|" + l.line;
  if (FD.skipMap.has(k)) return fdWhy(FD.skipMap.get(k));
  if (!FD.planMap.has(k)) return fdW("find.unchanged");
  if (!fdMulti() && g.pi !== MG.page) return fdW("find.cloudOpen");
  return "";
}
const fdReplacing = () => FD.showRep && !!FD.plan && !fdRepOff();
const fdFolded = (g, gi) => (FD.folded.has(g.page) ? FD.folded.get(g.page) : gi >= FD_DRAWN);
// the ticked lines of a group that can be replaced now -> [{line, unit, n}]
function fdTicked(g) {
  if (!fdReplacing()) return [];
  return g.lines.filter((l) => !fdLineOff(g, l) && !FD.off.has(g.page + "|" + l.line)).map((l) => ({ line: l.line, ...FD.planMap.get(g.page + "|" + l.line) }));
}

// ---------------------------------------------------------------- the results, drawn
function fdMark(text, hits, cur, old) {   // the searched text with its hits marked
  let out = "", at = 0;
  for (const h of hits) {
    out += esc(text.slice(at, h.start)) + `<mark class="${old ? "fd-old" : ""}${h.i === cur ? " cur" : ""}">${esc(text.slice(h.start, h.end))}</mark>`;
    at = h.end;
  }
  return out + esc(text.slice(at));
}
function fdGroupBody(g, gi) {
  const j = FD.lines || MG.job, p = j.pages[g.pi]; if (!p) return "";
  const sl = esc(j.options?.src || ""), dl = esc(j.options?.dst || ""), rep = fdReplacing();
  const byId = new Map(g.lines.map((l) => [l.line, l])), units = p.units || [], show = new Set();
  units.forEach((u, i) => { if (byId.has(u.id)) { show.add(i - 1); show.add(i); show.add(i + 1); } });
  let h = "";
  units.forEach((u, i) => {
    if (!show.has(i)) return;
    const l = byId.get(u.id);
    if (!l) {   // a neighbour line: dimmed, only to read
      h += `<div class="fd-row fd-ctx"><span class="fd-n">${u.id}</span><span class="fd-src" lang="${sl}">${esc(u.src || "")}</span><span class="fd-tr" lang="${dl}">${esc(u.tr || "")}</span></div>`;
      return;
    }
    const off = rep ? fdLineOff(g, l) : "", pl = rep && !off ? FD.planMap.get(g.page + "|" + u.id) : null;
    const cur = FD.cur >= 0 && l.hits.some((x) => x.i === FD.cur);
    const src = FD.src ? fdMark(u.src || "", l.hits, FD.cur, false) : esc(u.src || "");
    const tr = FD.src ? esc(u.tr || "") : fdMark(u.tr || "", l.hits, FD.cur, !!pl) + (pl ? `<span class="fd-new">→ ${esc(pl.tr)}</span>` : "");
    // under the translation: the line's state as a chip (kept, waiting), or in words why it has no tick box
    const chip = l.state === "kept" ? `<span class="fd-chip" title="${esc(fdW("find.kept"))}">${esc(fdW("find.chipKept"))}</span>`
      : l.state === "waiting" ? `<span class="fd-chip" title="${esc(fdW("find.waiting"))}">${esc(fdW("find.chipWaiting"))}</span>` : "";
    const why = rep && off && !chip ? `<span class="fd-why">${esc(off)}</span>` : "";
    const tick = !rep ? "" : off ? `<span class="fd-notick" title="${esc(off)}">${why ? "" : `<span class="fd-sr">${esc(off)}</span>`}</span>`
      : `<input type="checkbox" class="fd-tick"${FD.off.has(g.page + "|" + u.id) ? "" : " checked"} aria-label="${esc(fdW("find.tick", { n: u.id }))}" title="${esc(fdW("find.tick", { n: u.id }))}">`;
    // a row: [tick box] [line number, original, translation: one button that goes to the line] [its own Replace]
    h += `<div class="fd-row fd-hit${cur ? " cur" : ""}${rep ? " fd-rep" : ""}" data-g="${gi}" data-line="${u.id}">${tick}`
      + `<button type="button" class="fd-go" title="${esc(fdW("find.go"))}"><span class="fd-n">${u.id}</span><span class="fd-src" lang="${sl}">${src}</span>`
      + `<span class="fd-trc"><span class="fd-tr" lang="${dl}">${tr}</span>${chip}${why}</span></button>`
      + (rep ? `<span class="fd-side">${off ? "" : `<button type="button" class="ghost sm fd-rep1">${esc(fdW("find.replaceOne"))}</button>`}</span>` : "") + `</div>`;
  });
  return h;
}
function fdDraw() {
  const box = $("#fd-results"); if (!box || !FD.open) return;
  const j = MG.job, a = document.activeElement;
  // a redraw keeps the keyboard's place in the results (the row's button, its tick box or its Replace)
  const row = a && box.contains(a) ? a.closest(".fd-hit, .fd-ghead") : null;
  const keep = row ? { g: (row.closest("[data-g]") || row).dataset.g, line: row.dataset.line, cls: ["fd-go", "fd-tick", "fd-rep1", "fd-gfold", "fd-rep-page"].find((c) => a.classList.contains(c)) } : null;
  let h = "";
  if (j && FD.res && FD.groups.length) {
    h = `<div class="fd-cols" aria-hidden="true"><span></span><span>${esc(fdW("find.colSrc"))}</span><span>${esc(fdW("find.colTr"))}</span></div>`;
    FD.groups.forEach((g, gi) => {
      const fold = fdFolded(g, gi), n = fdTicked(g).reduce((s, x) => s + x.n, 0);
      h += `<section class="fd-group${FD.ctx.has(g.page) ? " ctx-open" : ""}" data-g="${gi}"><div class="fd-ghead" data-g="${gi}">`
        + `<button type="button" class="fd-gfold" aria-expanded="${!fold}" aria-controls="fd-gb-${gi}">${fdIco(fold ? "chev-right" : "chev-down")}<span>${esc(fdW("find.page", { n: fdPageNo(g.page) }))} · ${esc(fdWn("find.pageHits", g.n))}</span></button>`
        + (fdReplacing() && !fold ? `<button type="button" class="ghost sm fd-rep-page"${n ? "" : " disabled"}>${esc(fdW("find.replacePage", { n }))}</button>` : "")
        + `</div><div class="fd-gbody" id="fd-gb-${gi}"${fold ? " hidden" : ""}>`
        + (fold ? "" : `<button type="button" class="link fd-ctx-sw" aria-expanded="${FD.ctx.has(g.page)}">${esc(fdW("find.neighbours"))}</button>` + fdGroupBody(g, gi)) + `</div></section>`;
    });
  }
  box.innerHTML = h;
  // with Replace open every row ends in a column for its own Replace: one width for all rows (the widest), so that the
  // translations stay in line with each other and with the heads above them
  box.classList.toggle("rep", fdReplacing());
  box.style.removeProperty("--fd-side");
  let sw = 0; for (const s of box.querySelectorAll(".fd-side")) sw = Math.max(sw, Math.ceil(s.getBoundingClientRect().width));
  if (sw) box.style.setProperty("--fd-side", sw + "px");
  if (keep) {
    const g = box.querySelector(`.fd-group[data-g="${keep.g}"]`);
    const el = g && keep.cls ? (keep.line != null ? g.querySelector(`.fd-hit[data-line="${keep.line}"] .${keep.cls}`) : g.querySelector("." + keep.cls)) : null;
    (el && !el.disabled ? el : g?.querySelector(".fd-go, .fd-gfold") || $("#fd-q")).focus({ preventScroll: true });
  }
  fdCardDraw(); fdEmptyDraw();
  fdStatus();
}
// nothing typed yet: the proper nouns to check, as a way to their list
function fdEmptyDraw() {
  const em = $("#fd-empty"); if (!em) return;
  const show = !FD.q && !!FD.todo;
  em.hidden = !show;
  const h = show ? `<button type="button" class="link fd-todo" id="fd-todo">${fdIco("tag")}<span>${esc(fdWn("names.dot", FD.todo))}</span> ›</button>` : "";
  if (em.innerHTML !== h) em.innerHTML = h;
}
// the Replace buttons' numbers after a tick changed (no redraw)
function fdCounts() {
  $$("#fd-results .fd-group").forEach((el) => {
    const g = FD.groups[+el.dataset.g], b = el.querySelector(".fd-rep-page"); if (!g || !b) return;
    const n = fdTicked(g).reduce((s, x) => s + x.n, 0);
    b.textContent = fdW("find.replacePage", { n }); b.disabled = !n;
  });
  fdStatus();
}
// the count line, the Replace row's state, what the last replace did
function fdStatus() {
  const st = $("#fd-status"); if (!st || !FD.open) return;
  const q = $("#fd-q"), res = FD.res;
  q.setAttribute("aria-invalid", String(!!FD.err));
  let s;
  if (FD.err) s = tWords(FD.err);
  else if (!FD.q) s = fdW("find.empty");
  else if (!res) s = "";
  else if (!res.total) s = fdW("find.none", { q: FD.q }) + " " + fdW("find.noneHint");
  else s = fdW("find.count", { hits: fdWn("find.pageHits", res.total), pages: fdWn("n.pages", res.pages) }) + (res.truncated ? " · " + fdW("find.countMore", { n: res.hits.length }) : "");
  st.classList.toggle("err", !!FD.err);
  if (st.textContent !== s) st.textContent = s;
  $("#fd-prev").disabled = $("#fd-next").disabled = !res?.hits.length;
  // in the field's end: "3 of 12" (the hit shown), the number of hits before one is shown, "No hits"
  const pos = $("#fd-pos"), n0 = res ? res.hits.length + (res.truncated ? "+" : "") : "";
  const ps = !FD.q || FD.err || !res ? "" : !res.total ? fdW("find.posNone") : FD.cur >= 0 ? fdW("find.pos", { i: FD.cur + 1, n: n0 }) : fdWn("find.pageHits", res.total);
  if (pos.textContent !== ps) pos.textContent = ps;
  pos.classList.toggle("none", !!res && !res.total && !!FD.q);
  // the Replace row
  const off = fdRepOff(), all = $("#fd-rep-all"), note = $("#fd-rep-note");
  let n = 0, pages = 0, why = FD.showRep ? off : "";
  if (FD.showRep && !off) for (const g of FD.groups) { const t = fdTicked(g); if (t.length) { pages++; n += t.reduce((x, y) => x + y.n, 0); } }
  // more hits than listed: Replace all acts on every hit unless a tick was taken out (the plan holds them all)
  if (FD.showRep && !off && res?.truncated && FD.plan && !FD.off.size && fdMulti()) { n = FD.plan.hits; pages = FD.plan.pages.length; }
  if (FD.showRep && !off && !fdMulti()) why = fdW(inCloud() ? "find.cloudOne" : "find.cloudOpen");
  all.textContent = fdW("find.replaceAll", { n });
  all.disabled = !!off || !n || !fdMulti();
  $("#fd-rep-one").disabled = !!off || !FD.plan || !res?.hits.length;
  $("#fd-rep").disabled = !!off && !FD.busy && FD.src;
  if (FD.busy) why = MG.job?.state === "lettering" ? prWord(MG.job, { stage: true }) : fdW("find.working");
  note.hidden = !why; if (note.textContent !== why) note.textContent = why;
  fdAfterDraw();
}
function fdAfterDraw() {
  const box = $("#fd-after"), a = FD.after; if (!box) return;
  box.hidden = !a;
  if (!a) { box.innerHTML = ""; return; }
  const had = box.contains(document.activeElement);
  let h = `<p class="${a.fail ? "err" : ""}">${esc(tWords(a.text))}</p>`;
  const note = a.note ? tWords(a.note) : "";
  if (note) h += `<p>${esc(note)}</p>`;
  if (a.skipped?.length) h += `<details class="fd-skips"><summary>${esc(fdWn("find.skipped", a.skipped.length))}</summary><ul>`
    + a.skipped.slice(0, 200).map((s) => `<li>${esc(fdW("find.skippedLine", { page: fdPageNo(s.page), line: s.line, why: fdWhy(s.why) }))}</li>`).join("") + `</ul></details>`;
  // Undo all: the local app, while the answer's steps are the pages' newest ones (until the next change or search)
  if ((a.steps?.length && !inCloud()) || (a.put && fdKeeps() && kpPutOpen(a.put).length)) h += `<button type="button" class="ghost sm" id="fd-undo-all"${fdActive() || FD.busy ? " disabled" : ""}>${fdIco("undo")}<span>${esc(fdW("find.undoAll"))}</span></button>`;
  box.innerHTML = h;
  const u = $("#fd-undo-all"); if (u) { u.onclick = fdUndoAll; if (had) u.focus({ preventScroll: true }); }
}

// ---------------------------------------------------------------- next / previous hit, going to a line
function fdStep(d) {
  const hits = FD.res?.hits || []; if (!hits.length) return;
  FD.cur = FD.cur < 0 ? (d > 0 ? 0 : hits.length - 1) : (FD.cur + d + hits.length) % hits.length;
  const h = hits[FD.cur];
  FD.folded.set(h.page, false);
  fdDraw();
  $("#fd-results .fd-hit.cur")?.scrollIntoView({ block: "nearest" });
  fdJump(h.page, h.line, "step");
}
/** Show a hit's line: its page (asking as a page turn does when the open one has unsaved edits), its row in the lines
 *  table marked, its place on the page outlined and flashing. The results fold away under the bar so that the page is in
 *  view (≡ or typing brings them back). how "row": a click or Enter on a result (the keyboard goes to the line's row);
 *  "step": next / previous from the bar (the keyboard stays there). */
function fdJump(page, line, how) {
  const j = MG.job, i = j ? j.pages.findIndex((p) => p.name === page) : -1;
  if (i < 0) return false;
  // (✎ Edit mode with changes not applied: the question first; the hit is gone to once it is answered)
  if (i !== MG.page) { mgGo(i - MG.page, () => { if (MG.page === i) fdJump(page, line, how); }); if (MG.page !== i) return false; }
  fdFold(true);
  const row = $(`#mg-units .mg-unit[data-u="${Number(line)}"]`);
  if (row) {
    $$("#mg-units .mg-unit").forEach((r) => { r.classList.toggle("sel", r === row); if (how === "row") r.setAttribute("tabindex", r === row ? "0" : "-1"); });
    if (how === "row") row.focus({ preventScroll: true });   // (as lines.js lnFocusRow, without scrolling away from the page)
  }
  fdFlash(line);
  if (window.edOn?.()) window.edPick?.(Number(line), { open: true });   // (✎ Edit mode: its box chosen, the row and the box in sight)
  return true;
}
// the outline of a hit on the page: flashes three times, stays a few seconds, fades (another hit, another page or the
// bar closed: it goes at once)
const FD_LIT_MS = 6000;
function fdUnflash() {
  clearTimeout(FD.litT); FD.litT = 0; FD.lit = null;
  $$("#mg-stage .fd-flash").forEach((e) => e.remove());
}
function fdFlash(line) {
  const p = mgCur(), u = p?.units?.find((x) => x.id === Number(line));
  fdUnflash();
  if (!u || !p.w || !p.h) return;
  FD.lit = { page: p.name, line: Number(line) };
  const ok = (b) => Array.isArray(b) && b.length === 4 && b.every((v) => Number.isFinite(Number(v)));
  // on the translated page the place of the new letters (the line's own text box, else where it was lettered)
  // (a box moved here and not applied yet: where it stands now)
  const mv = window.frApplyFields?.()?.units?.[String(u.id)];
  const boxOf = (tr) => (tr && ok(mv) ? mv : tr && ok(u.box) ? u.box : tr && ok(u.area) ? u.area : u.bbox).map(Number);
  let first = null;
  for (const wrap of $$("#mg-stage .mg-imgwrap")) {
    const tr = !!wrap.closest(".mg-tr");
    if ($$("#mg-stage .mg-imgwrap").length > 1 && tr === FD.src) continue;   // side by side: on the searched side only
    const [x0, y0, x1, y1] = boxOf(tr), el = document.createElement("div");
    el.className = "fd-flash"; el.setAttribute("aria-hidden", "true");
    el.style.cssText = `left:${x0 / p.w * 100}%;top:${y0 / p.h * 100}%;width:${(x1 - x0) / p.w * 100}%;height:${(y1 - y0) / p.h * 100}%`;
    wrap.append(el); first = first || el;
  }
  if (!first) { FD.lit = null; return; }
  FD.litT = setTimeout(() => {
    $$("#mg-stage .fd-flash").forEach((e) => e.classList.add("out"));
    FD.litT = setTimeout(fdUnflash, 700);
  }, FD_LIT_MS);
  // into sight between the bar and the window's bottom (a phone: above its tab bar), the window scrolled by hand as the
  // reader does; only once the page just turned to has its pictures (until then they take no room: the place measured
  // would be wrong), at most 3 s, and only if no other hit was gone to meanwhile
  const lit = FD.lit, wait = $$("#mg-stage img").filter((i) => !i.complete)
    .map((i) => new Promise((ok) => { i.addEventListener("load", ok, { once: true }); i.addEventListener("error", ok, { once: true }); }));
  Promise.race([Promise.all(wait), new Promise((ok) => setTimeout(ok, 3000))]).then(() => requestAnimationFrame(() => {
    if (FD.lit !== lit || !first.isConnected || window.edOn?.()) return;   // (✎ Edit mode: edPick brought it into sight)
    const r = first.getBoundingClientRect(), top = ($("#fd")?.getBoundingClientRect().bottom || 0) + 16;
    const bot = innerHeight - (parseFloat(getComputedStyle(document.documentElement).scrollPaddingBottom) || 0) - 24;
    if (r.top < top || r.bottom > bot) scrollTo({ top: Math.max(0, scrollY + r.top - top - Math.max(0, (bot - top - r.height) / 2)), behavior: fdMotion() });
  }));
}

// ---------------------------------------------------------------- a change, sent
/** what "replace" | "names"; pages [{page, units: [{id, tr, was}]}]; names {set?, done?} | null.
 *  -> {pages: [{page, lines, step}], lines, skipped, lettering} (the local app's answer; the online service: sent). */
async function fdSend(what, pages, names) {
  const id = MG.job.id, path = `/api/projects/${encodeURIComponent(id)}`;
  if (fdMulti()) {
    if (!inCloud()) return postJSON(path + "/edits", { what, ...(pages.length ? { pages } : {}), ...(names ? { names } : {}) });
    // the online service: one sealed task; its outcome comes with the next detail (a higher rev, or the project's code)
    const s = { job: id, rev: Number(MG.job.rev || 0), upd: Number(MG.job.updated || 0), at: Date.now(), seen: false };
    await cloudTask(id, "edit", { edits: pages, what, ...(names ? { names } : {}) });
    FD.sent = s;
    clearInterval(FD.sentT); FD.sentT = setInterval(() => { if (FD.sent) mgRefresh(); else { clearInterval(FD.sentT); FD.sentT = 0; } }, 2000);
    return { sent: true, pages: pages.map((p) => ({ page: p.page, lines: p.units.length, step: null })), lines: pages.reduce((n, p) => n + p.units.length, 0), skipped: [], lettering: "queued" };
  }
  // without the multi-page edit: one page, through its own edit (the lines' new text only)
  if (pages.length !== 1 || names) { const k = inCloud() ? "find.cloudOne" : "find.cloudOpen", e = new Error(fdW(k)); e.say = () => fdW(k); throw e; }
  const body = { page: pages[0].page, units: pages[0].units.map((u) => ({ id: u.id, tr: u.tr })) };
  if (inCloud()) { const j = MG.job, p = j.pages.find((x) => x.name === body.page); await cloudTask(id, "edit", body); if (p) mgSentAdd(j, p, body); }
  else await postJSON(path + "/edit", body);
  return { sent: inCloud(), pages: [{ page: body.page, lines: body.units.length, step: null }], lines: body.units.length, skipped: [], lettering: inCloud() ? "queued" : "done" };
}
// the sealed task of fdSend, settled by the project read again (as lines.js mgSentSync does for a page's edit).
// status.json after the task (deploy/pipeline.py): done = rev up; refused on a finished project = still done, the
// refusal's error_code and note_code "edit_failed"; refused on a project that is not finished = as it was (its own earlier
// codes, a new `updated`); lines written but their lettering stopped = failed, note_code "edit_partial", rev up (the lines
// stay changed; ▶ Continue letters the pages)
function fdSentSettle() {
  const s = FD.sent, j = MG.job; if (!s || !j || j.id !== s.job) return;
  if (mgActive(j.state)) { s.seen = true; return; }
  const up = Number(j.rev || 0) > s.rev, fresh = s.seen || Number(j.updated || 0) > s.upd;
  const failed = !!j.error_code && j.note_code === "edit_failed", partial = up && j.note_code === "edit_partial";
  const fail = (text) => {
    FD.sent = null;
    if (FD.after) FD.after = { text, fail: true }; if (FD.nm.msg) FD.nm.msg = { text, fail: true };
    toast(text, true, 9000);
  };
  if (partial) fail(() => fdW("find.sentPartial"));
  else if (!failed && up) { FD.sent = null; if (FD.after) FD.after.note = () => fdW("find.sentDone"); if (FD.nm.msg?.sent) FD.nm.msg.sent = () => fdW("find.sentDone"); }
  // the code is the edit's own only with "edit_failed" (a project kept as it was shows its earlier code); none came: no_news
  else if (fresh) { const code = j.error_code; fail(failed ? () => fdW("find.sentFail", { code }) : () => fdW("find.sentRefused")); }
  else if (Date.now() - s.at > FD_SENT_WAIT) fail(() => fdW("find.sentFail", { code: "no_news" }));
  else return;
  if (FD.open) { if (FD.tab === "names") fdNames(); FD.gate = ""; }
}
// (called inside a recipe: our own words for the refusal are worded again; a server's sentence stays as it came)
const fdErrText = (e) => (e.say ? tWords(e.say) : inCloud() && typeof cryptText === "function" ? cryptText(e) : e.message);
/** What a change came to, over the page while its place in the list is out of sight (the list folded, the bar closed). */
function fdTold(m) { if (m && (FD.fold || !FD.open)) toast(m.text, !!m.fail, m.fail ? 9000 : 6000); }
/** Replace: kind "all" (every ticked hit), "page" (a group's), "line" (one row's), "hit" (the current hit, then the next). */
async function fdReplace(kind, g, line) {
  /* hosted */
  if (MG.job?.sample) return;   // (📚 a sample changes nothing)
  /* /hosted */
  if (!MG.job || !FD.showRep || !FD.plan || fdRepOff() || FD.busy) return;
  // an Apply is on its way: the replace is taken once its lines are saved, from the lines as they are then (as Undo waits)
  if (MG.applyRun && typeof ED !== "undefined" && ED.open) {
    const page = g?.page;
    edAfterApply(async () => { await fdRun(); const now = page && FD.groups.find((x) => x.page === page); if (!page || now) return fdReplace(kind, now, line); });
    return;
  }
  const j = MG.job, keeps = fdKeeps(), per = new Map();   // "page|line" -> its hits, for the count
  let pages = [], skipped = [];
  const add = (page, units) => { if (units.length) pages.push({ page, units: units.map((u) => { per.set(page + "|" + u.id, u.n || 1); return { id: u.id, tr: u.tr, was: u.was }; }) }); };
  if (kind === "hit") {
    if (FD.cur < 0) { fdStep(1); return; }
    const h = FD.res.hits[FD.cur], grp = FD.groups.find((x) => x.page === h.page), l = grp?.lines.find((x) => x.line === h.line);
    if (!l || fdLineOff(grp, l)) { fdStep(1); return; }
    let one;
    try { one = await fdCall("replacePlan", [FD.lines || j, fdQuery(), FD.rep, [{ page: h.page, line: h.line, start: h.start }]]); }
    catch (e) { toast(tLater(fdW, "find.failed", { msg: e.message }), true); return; }
    for (const pg of one.pages) add(pg.page, pg.units.map((u) => ({ ...u, n: 1 })));
    if (!pages.length) { fdStep(1); return; }
  } else if (kind === "line") {
    const l = g.lines.find((x) => x.line === line); if (!l || fdLineOff(g, l)) return;
    add(g.page, [FD.planMap.get(g.page + "|" + line)]);
  } else {
    const whole = kind === "all" && FD.res.truncated && !FD.off.size && fdMulti();   // more hits than listed: the whole plan
    if (whole) for (const pg of FD.plan.pages) { if (keeps || !MG.dirty.has(j.pages.findIndex((p) => p.name === pg.page))) add(pg.page, pg.units.map((u) => FD.planMap.get(pg.page + "|" + u.id))); }
    else for (const grp of kind === "page" ? [g] : FD.groups) add(grp.page, fdTicked(grp).map((x) => FD.planMap.get(grp.page + "|" + x.line)));
    const inScope = (s) => kind === "all" || s.page === g.page;
    skipped = FD.plan.skipped.filter((s) => s.why !== "unchanged" && inScope(s));
  }
  if (!pages.length) return;
  const hits = [...per.values()].reduce((a, b) => a + b, 0);
  if (keeps) {
    if (MG.job !== j || !fdKeeps()) return;   // (another project, or Edit mode closed, while the plan was made)
    const at = kind === "hit" ? FD.cur : -1, did = kpPut(pages);
    FD.after = { text: did.lines ? () => fdW("find.done", { n: hits, pages: fdWn("n.pages", did.pages) }) : () => fdW("find.doneNone"),
      note: () => (kpPutOpen(did.put).length ? fdW("find.notYet") : ""), skipped, steps: [], put: did.put };
    FD.off.clear(); if (kind !== "hit" || !did.lines) fdTold(FD.after);   // (one hit replaced: the page shows it)
    await fdRun(); FD.gate = fdGateSig();
    if (kind === "hit" && FD.res?.hits.length) { FD.cur = Math.min(at, FD.res.hits.length) - 1; fdStep(1); }
    return;
  }
  /* hosted */
  // (online, price list v2: one undo step for all the pages, web/box_cloud.js boxManyOneStep; else one step a page)
  const one = typeof window.boxManyOneStep === "function" && window.boxManyOneStep(j);
  if (pages.length > 1 && !confirm(fdW(one ? "find.confirmAllOne" : "find.confirmAll", { hits: fdWn("find.pageHits", hits), pages: fdWn("n.pages", pages.length) }))) return;
  /* /hosted */
  /* oss: if (pages.length > 1 && !confirm(fdW("find.confirmAll", { hits: fdWn("find.pageHits", hits), pages: fdWn("n.pages", pages.length) }))) return; */
  const id = j.id, next = kind === "hit" ? FD.cur : -1;
  let shown = false;   // (one hit replaced: the page shows it, and the next hit is gone to)
  FD.busy = true; FD.after = null; fdStatus(); fdDraw();
  try {
    const r = await fdSend("replace", pages, null);
    const left = new Set((r.skipped || []).map((s) => s.page + "|" + s.line));
    const done = [...per].filter(([k]) => !left.has(k)).reduce((a, [, n]) => a + n, 0), np = (r.pages || []).length;
    FD.after = { text: r.sent ? () => fdW("find.sent") : done ? () => fdW("find.done", { n: done, pages: fdWn("n.pages", np) }) : () => fdW("find.doneNone"),
      note: !r.sent && r.lettering === "queued" ? () => fdW("find.queued") : "", skipped: [...skipped, ...(r.skipped || [])],
      steps: (r.pages || []).filter((p) => p.step).map((p) => ({ page: p.page, step: p.step })) };
    FD.off.clear(); shown = kind === "hit" && !r.sent && done > 0;
  } catch (e) {
    if (!e.stale) FD.after = { text: () => fdW("find.failed", { msg: fdErrText(e) }), fail: true };
  } finally { FD.busy = false; }
  if (MG.job?.id !== id) return;
  if (!shown) fdTold(FD.after);
  // the project read again: the lines table, the pictures, and this search over the new lines
  await mgLoad(); await mgOpen(id, true);
  window.histRefresh?.();
  if (!FD.open) return;
  await fdRun();   // (the read above started one too: the newer one counts)
  FD.gate = fdGateSig();
  if (kind === "hit" && FD.res?.hits.length) { FD.cur = Math.min(next, FD.res.hits.length) - 1; fdStep(1); }
}
async function fdUndoAll() {
  const a = FD.after, j = MG.job;
  if (a?.put && j && !FD.busy && fdKeeps()) {   // (not applied yet: the lines read as before the Replace; one changed by hand since stays)
    const did = kpPut(kpPutOpen(a.put).map(({ page, units }) => ({ page, units: units.map((u) => ({ id: u.id, tr: u.was, was: u.tr })) })));
    FD.after = { text: () => fdW("find.undone", { pages: fdWn("n.pages", did.pages) }) }; fdTold(FD.after);
    await fdRun(); FD.gate = fdGateSig();
    return;
  }
  if (!a?.steps?.length || !j || FD.busy || fdActive()) return;
  const id = j.id, steps = a.steps;
  let ok = 0, bad = 0;
  FD.busy = true; a.steps = []; fdStatus();
  for (const s of steps) {
    try { await postJSON(`/api/projects/${encodeURIComponent(id)}/history/${encodeURIComponent(s.page)}/undo`, { step: s.step }); ok++; }
    catch (e) { bad++; }   // (the page moved on since: its newest step is another one; it is left as it is)
  }
  FD.busy = false;
  FD.after = { text: bad ? () => fdW("find.undoSome", { pages: fdWn("n.pages", ok), q: bad }) : () => fdW("find.undone", { pages: fdWn("n.pages", ok) }) };
  if (MG.job?.id !== id) return;
  fdTold(FD.after);
  await mgLoad(); await mgOpen(id, true);
  window.histRefresh?.();
  if (FD.open) { await fdRun(); FD.gate = fdGateSig(); }
}

// ---------------------------------------------------------------- 📛 the proper nouns: their change, shared by their card and their list
const nmCanChange = () => fdMulti();
const nmSplit = (s) => String(s || "").split(/[,、，]/).map((x) => x.trim()).filter(Boolean);
// (the core's rule, the server's: 1 … 40 characters on one line, no control character; without the core nothing is sent)
const nmBadName = (s) => !FD.core || FD.core.badName(String(s ?? ""));
// what is typed, in the form nmBadName checks and the server counts (NFC, trimmed: find_core nameForm). A row's source is
// sent as the list has it (it names that entry)
const nmForm = (s) => (FD.core ? FD.core.nameForm(String(s ?? "")) : String(s ?? "").trim());
// the name fields' own cap (UTF-16 units): never below what a name nmBadName passes can take as typed (written decomposed,
// a Hangul syllable is 3 units; a character outside the BMP is 2), so a paste is never cut short; the rule is nmBadName's
const NM_INPUT_MAX = 160;
const nmLater = () => (Array.isArray(MG.job?.names?.later) ? MG.job.names.later.filter((it) => it && typeof it.src === "string") : []);
const nmOff = () => (Array.isArray(MG.job?.names?.off) ? MG.job.names.off.filter((s) => typeof s === "string") : []);
/** The line changes of several name changes at once, one after the other on a copy of the lines (a line that holds two
 *  of the names is changed once, from its text now to its last text). items: [{src, from: [..], to}] -> {pages, lines} */
function nmPlanMany(items) {
  const j = MG.job, work = fdLite(j), first = new Map();
  for (const it of items) {
    if (!it.from.length) continue;
    let plan; try { plan = FD.core.namePlan(work, it.src, it.from, it.to); } catch (e) { continue; }
    for (const pg of plan.pages) {
      const wp = work.pages.find((p) => p.name === pg.page);
      for (const u of pg.units) { const k = pg.page + "|" + u.id; if (!first.has(k)) first.set(k, u.was); wp.units.find((x) => x.id === u.id).tr = u.tr; }
    }
  }
  const pages = [];
  for (const p of work.pages) {
    const units = p.units.filter((u) => first.has(p.name + "|" + u.id) && first.get(p.name + "|" + u.id) !== u.tr).map((u) => ({ id: u.id, tr: u.tr, was: first.get(p.name + "|" + u.id) }));
    if (units.length) pages.push({ page: p.name, units });
  }
  return { pages, lines: pages.reduce((n, p) => n + p.units.length, 0) };
}
// what saving the open editor (a row's, or + Proper noun) would do: {to, plan, lines, why (cannot be saved: the reason, or "-")}
function nmDraft() {
  const j = MG.job, add = FD.nm.add, src = add ? nmForm(FD.nm.addSrc) : FD.nm.edit, to = nmForm(add ? FD.nm.addTr : FD.nm.tr);
  const row = add ? null : fdNameRows().find((r) => r.source === src), old = row ? row.reading : "";
  const out = { src, to, old, plan: null, lines: 0, why: "" };
  if (!String(src || "").trim() || !to) { out.why = "-"; return out; }   // (a field still empty: nothing to save yet, nothing to say)
  if (nmBadName(src) || nmBadName(to)) { out.why = fdW("names.bad"); return out; }
  const also = add ? [] : nmSplit(FD.nm.also);
  if (!add && to === old && !also.length && row?.by !== "model") { out.why = "-"; return out; }   // (saving a model's reading as it is makes it yours)
  if (fdActive()) return out;   // at work: the name is stored for the pages to come, no line is changed now
  const from = [old, ...also, ...nmLater().filter((it) => it.src === src).map((it) => it.from)].filter((f) => f && f !== to);
  try { out.plan = FD.core.namePlan(fdJob(), src, from, to); } catch (e) { out.why = fdW("names.bad"); return out; }
  out.lines = out.plan.lines;
  if (!fdKeeps() && out.plan.pages.some((pg) => MG.dirty.has(j.pages.findIndex((p) => p.name === pg.page)))) out.why = fdW("find.unsaved");
  return out;
}
// a proper noun is changed in its card under the bar (tab "find") or in the list (tab "names"): the box shown, drawn again
const nmBox = () => $(FD.tab === "names" ? "#fd-names" : "#fd-card");
const nmRedraw = () => (FD.tab === "names" ? fdNames() : fdCardDraw());
function nmEditStart(src) {
  const row = fdNameRows().find((r) => r.source === src); if (!row || !nmCanChange()) return;
  Object.assign(FD.nm, { edit: src, tr: row.reading, also: "", add: false, at: FD.tab === "names" ? "list" : "card" });
  nmRedraw();
  const f = nmBox()?.querySelector(".nm-in-tr"); if (f) { f.focus(); f.select(); }
  nmSee();
}
/** A form just opened, its buttons too, into sight: the list or the card scrolls as far as that needs, no further. */
function nmSee() { nmBox()?.querySelector(".nm-form:not([hidden]) .nm-form-btns")?.scrollIntoView({ block: "nearest" }); }
function nmEditEnd(focus) {
  const src = FD.nm.edit, add = FD.nm.add;
  Object.assign(FD.nm, { edit: null, tr: "", also: "", add: false, addSrc: "", addTr: "" });
  nmRedraw();
  if (!focus) return;
  if (FD.tab === "find") ($("#fd-card .nm-edit") || $("#fd-q"))?.focus();
  else (add ? $("#nm-add-sw") : $$("#fd-names .nm-row").find((r) => r.dataset.src === src) || $("#fd-names-back"))?.focus();
}
function nmFormSync() {   // the open editor's button and note follow what is typed
  const box = nmBox(), b = box?.querySelector(".nm-save"), note = box?.querySelector(".nm-why"); if (!b) return;
  const d = nmDraft();
  b.textContent = d.lines ? fdWn("names.save", d.lines) : fdW("names.saveNone");
  b.disabled = !!d.why || FD.busy;
  const why = d.why && d.why !== "-" ? d.why : "";
  if (note) { note.hidden = !why; note.textContent = why; }
  const use = box.querySelector(".nm-add-use");
  if (use) {   // + Proper noun: how many lines print what is typed
    const s = nmForm(FD.nm.addSrc); let n = 0, p = 0;
    if (s && !nmBadName(s)) for (const pg of MG.job.pages) { let any = false; for (const u of pg.units || []) if (FD.core.sourcePrints(u.src, s)) { n++; any = true; } if (any) p++; }
    use.textContent = s ? fdW("names.use", { lines: fdWn("n.lines", n), pages: fdWn("n.pages", p) }) : "";
  }
}
async function nmSend(names, pages, say, put = null) {   // (put: ✎ Edit mode, the lines' new texts: changes there once the name is saved)
  /* hosted */
  if (MG.job?.sample) return;   // (📚 a sample changes nothing)
  /* /hosted */
  const id = MG.job.id;
  FD.busy = true; nmFormSync();
  try {
    const r = await fdSend("names", pages, names);
    FD.nm.msg = say(put && MG.job?.id === id ? { ...r, ...kpPut(put) } : r);
    if (r.sent && !put) FD.nm.msg.sent = () => fdW("find.sent");
    Object.assign(FD.nm, { edit: null, tr: "", also: "", add: false, addSrc: "", addTr: "" });
  } catch (e) {
    if (!e.stale) FD.nm.msg = { text: () => fdW("names.failed", { msg: fdErrText(e) }), fail: true };
  } finally { FD.busy = false; }
  if (MG.job?.id !== id) return;
  fdTold(FD.nm.msg);
  // the answer takes the keyboard where it is drawn first: the project's event (the cloud's poll) can draw it before the
  // reread below ends; a place the keyboard moves to after the answer stays (fdNames)
  FD.nm.toMsg = document.activeElement || document.body;
  try {
    // (changes not applied yet: read again without drawing the open page anew, as while somebody types)
    if (put) await mgRefresh(); else { await mgLoad(); await mgOpen(id, true); }
    window.histRefresh?.();
    if (FD.open) nmRedraw();
  } finally { FD.nm.toMsg = null; }
}
async function nmSave() {
  if (MG.applyRun && !FD.busy && typeof ED !== "undefined" && ED.open) { edAfterApply(nmSave); return; }   // (as fdReplace)
  const d = nmDraft(); if (d.why || FD.busy || !nmCanChange()) return;
  const active = fdActive(), later = !active && nmLater().some((it) => it.src === d.src);
  const names = { set: { [d.src]: d.to }, ...(later ? { done: [d.src] } : {}) };
  const un = d.plan?.unmatched || [], put = !active && fdKeeps() ? d.plan?.pages || [] : null;
  await nmSend(names, put ? [] : d.plan?.pages || [], (r) => ({
    text: active ? () => fdW("names.running") : r.lines ? () => fdW("names.saved", { src: d.src, tr: d.to, lines: fdWn("n.lines", r.lines), pages: fdWn("n.pages", put ? r.pages : (r.pages || []).length) })
      : () => fdW("names.savedNone", { src: d.src, tr: d.to }),
    ...(r.put?.length ? { note: () => (kpPutOpen(r.put).length ? fdW("find.notYet") : "") } : {}),
    src: d.src, unmatched: active ? [] : un }), put);
}
async function nmSet(src, value, key) {   // null = not a name; "" = may be a name again
  if (FD.busy || !nmCanChange()) return;
  await nmSend({ set: { [src]: value } }, [], () => ({ text: () => fdW(key, { src }) }));
  if (value === "" && FD.open && FD.tab === "names") { Object.assign(FD.nm, { add: true, addSrc: src, addTr: "" }); fdNames(); $("#nm-add-tr")?.focus(); nmSee(); }
}
async function nmLaterDo() {
  const items = nmLater(); if (!items.length || FD.busy || fdActive() || !nmCanChange()) return;
  const plan = nmPlanMany(items.map((it) => ({ src: it.src, from: [it.from].filter(Boolean), to: it.to })));
  if (plan.pages.some((pg) => MG.dirty.has(MG.job.pages.findIndex((p) => p.name === pg.page)))) { FD.nm.msg = { text: () => fdW("find.unsaved"), fail: true }; nmRedraw(); return; }
  await nmSend({ done: [...new Set(items.map((it) => it.src))] }, plan.pages,
    (r) => ({ text: () => fdW("names.updated", { lines: fdWn("n.lines", r.lines || 0), pages: fdWn("n.pages", (r.pages || []).length) }) }));
}
// the lines that print a name but write it another way: translated again by the model, page by page (as the line's own button)
async function nmAgain() {
  /* hosted */
  if (MG.job?.sample) return;   // (📚 a sample changes nothing)
  /* /hosted */
  const m = FD.nm.msg, j = MG.job; if (!m?.unmatched?.length || FD.busy || fdActive()) return;
  const by = new Map();
  for (const u of m.unmatched) { if (!by.has(u.page)) by.set(u.page, []); by.get(u.page).push({ id: u.line, retranslate: true }); }
  if (inCloud() && by.size > 1) return;
  if (!confirm(fdW("names.againAsk", { lines: fdWn("n.lines", m.unmatched.length), pages: fdWn("n.pages", by.size) }))) return;
  const id = j.id;
  FD.busy = true;
  try {
    for (const [page, units] of by) {
      const body = { page, units };
      if (inCloud()) { await cloudTask(id, "edit", body); const p = j.pages.find((x) => x.name === page); if (p) mgSentAdd(j, p, body); }
      else await postJSON(`/api/projects/${encodeURIComponent(id)}/edit`, body);
    }
    FD.nm.msg = { text: () => fdW("names.againSent") };
  } catch (e) { if (!e.stale) FD.nm.msg = { text: () => fdW("names.failed", { msg: fdErrText(e) }), fail: true }; }
  finally { FD.busy = false; }
  if (MG.job?.id !== id) return;
  fdTold(FD.nm.msg);
  await mgLoad(); await mgOpen(id, true);
  if (FD.open) nmRedraw();
}
// what a change of a proper noun did (with the lines that print it but write it another way)
function nmMsgHtml(m, active) {
  const un = m.unmatched || [], pagesOf = new Set(un.map((u) => u.page)).size;
  return `<div class="nm-msg${m.fail ? " err" : ""}" role="status" tabindex="-1"><p>${esc(tWords(m.text))}</p>` + [m.sent, m.note].map((x) => (x ? tWords(x) : "")).filter(Boolean).map((x) => `<p>${esc(x)}</p>`).join("")
    + (un.length ? `<p>${esc(fdWn("names.unmatched", un.length))}</p><div class="nm-msg-btns"><button type="button" class="ghost sm" id="nm-show">${esc(fdW("names.show"))}</button>`
      + (!active && !(inCloud() && pagesOf > 1) ? `<button type="button" class="ghost sm" id="nm-again">${esc(fdWn("names.again", un.length))}</button>` : "") + `</div>` : "") + `</div>`;
}
// the form that changes how a proper noun is written (in its card or its row of the list)
function nmFormHtml(r, dl) {
  const W = (k, v) => esc(fdW(k, v));
  return `<div class="nm-form"><input type="text" class="nm-in-tr" maxlength="${NM_INPUT_MAX}" autocomplete="off" spellcheck="false" lang="${dl}" aria-label="${W("names.reading", { src: r.source })}" value="${esc(FD.nm.tr)}">`
    + `<label class="nm-also"><span>${W("names.also")}</span><input type="text" class="nm-in-also" maxlength="200" autocomplete="off" spellcheck="false" lang="${dl}" placeholder="${W("names.alsoPh")}" value="${esc(FD.nm.also)}"></label>`
    + `<p class="fd-note nm-why" hidden></p><div class="nm-form-btns"><button type="button" class="primary sm nm-save"></button><button type="button" class="ghost sm nm-cancel">${W("names.cancel")}</button></div></div>`;
}
// a redraw of the card or the list keeps the keyboard's place (the open field with its caret, a button; the message);
// a save's answer takes it while the keyboard is still where the save left it (nmSend), whichever redraw draws it first
function nmKeep(box) {
  const a = document.activeElement, inBox = a && box.contains(a);
  return { toMsg: !!FD.nm.toMsg && (a === FD.nm.toMsg || !a || a === document.body),
    keep: inBox ? { cls: ["nm-in-tr", "nm-in-also", "nm-save", "nm-cancel", "nm-edit", "nm-off", "nm-lines", "nm-msg"].find((c) => a.classList.contains(c)), id: a.id, src: a.closest(".nm-row")?.dataset.src, s: a.selectionStart, e: a.selectionEnd } : null };
}
function nmKeepDo(box, k, rowOf) {
  const msg = box.querySelector(".nm-msg");
  if (k.toMsg && msg) { msg.focus(); return; }
  const keep = k.keep; if (!keep) return;
  const row = rowOf ? rowOf(keep) : null;
  const el = (keep.id && document.getElementById(keep.id)) || (keep.cls === "nm-msg" && msg) || ((row || box) && keep.cls && (row || box).querySelector("." + keep.cls)) || row;
  if (el && !el.disabled) { el.focus({ preventScroll: true }); if (typeof keep.s === "number" && el.setSelectionRange) { try { el.setSelectionRange(keep.s, keep.e); } catch (e) { /* not a text field */ } } }
}

// ---------------------------------------------------------------- 📛 a proper noun's card: the typed text is one
/** The proper noun the typed text is, as printed in the original or as written in the translation (not a pattern). */
function fdCardRow() {
  if (!FD.q || FD.re) return null;
  const q = nmForm(FD.q).toLowerCase();
  return fdNameRows().find((r) => nmForm(r.source).toLowerCase() === q || nmForm(r.reading).toLowerCase() === q) || null;
}
function fdCardDraw() {
  const box = $("#fd-card"); if (!box || !FD.open || !MG.job) return;
  const r = FD.tab === "find" ? fdCardRow() : null, m = FD.nm.at === "card" ? FD.nm.msg : null;
  if (!r && !m) { box.hidden = true; if (box.innerHTML) box.innerHTML = ""; return; }
  const j = MG.job, W = (k, v) => esc(fdW(k, v)), can = nmCanChange(), active = fdActive();
  const sl = esc(j.options?.src || ""), dl = esc(j.options?.dst || "");
  const font = esc(mgFontStyle(j.options?.font || targetOf(mgDst()).default_font));
  const k = nmKeep(box);
  let h = m ? nmMsgHtml(m, active) : "";
  if (r) {
    const src = esc(r.source), editing = FD.nm.edit === r.source && FD.nm.at === "card";
    const looks = r.check.filter((c) => c === "differs" || c === "reading").map((c) => (c === "differs" ? esc(fdWn("names.check.differs", r.differs)) : W("names.check.reading")));
    h += `<div class="fd-cardin${r.look ? " look" : ""}" data-src="${src}">`
      + `<div class="fd-ctop"><span class="fd-ctag">${fdIco("tag")}<span>${W("names.card")}</span></span>`
      + `<span class="nm-use">${esc(fdW("names.use", { lines: fdWn("n.lines", r.lines), pages: fdWn("n.pages", r.pages) }))}</span></div>`
      + `<div class="fd-cname"><span class="nm-src" lang="${sl}">${src}</span><span class="fd-carrow" aria-hidden="true">→</span><span class="nm-tr" lang="${dl}" data-css="${font}">${esc(r.reading)}</span></div>`
      + (looks.length ? `<p class="fd-clook">${looks.join(" · ")}</p>` : "");
    if (editing) h += nmFormHtml(r, dl);
    else if (can || (r.differs && !FD.src)) {
      h += `<div class="fd-cacts">` + (can ? `<button type="button" class="primary sm nm-edit">${W("names.changeAll")}</button>` : "")
        + (r.differs && !FD.src ? `<button type="button" class="ghost sm nm-lines">${W("names.show")}</button>` : "")
        + (can ? `<button type="button" class="link nm-off" title="${W("names.removeTitle")}">${W("names.remove")}</button>` : "") + `</div>`;
    }
    h += `</div>`;
  }
  box.innerHTML = h; box.hidden = false;
  if (typeof cssApply === "function") cssApply(box);
  nmFormSync();
  nmKeepDo(box, k, null);
}

// ---------------------------------------------------------------- 📛 the list of proper nouns (⋯ under the bar)
function fdNames() {
  const box = $("#fd-names"); if (!box || !FD.open || !MG.job) return;
  const j = MG.job, W = (k, v) => esc(fdW(k, v)), rows = fdNameRows(), can = nmCanChange(), active = fdActive();
  const sl = esc(j.options?.src || ""), dl = esc(j.options?.dst || ""), SL = langName(mgSrc()), DL = langName(mgDst());
  const font = esc(mgFontStyle(j.options?.font || targetOf(mgDst()).default_font));
  const k = nmKeep(box);
  let h = `<div class="nm-head"><b class="nm-title">${W("names.title")}</b><button type="button" class="ghost sm" id="fd-names-back">${fdIco("chev-left")}<span>${W("names.back")}</span></button></div>`
    + `<p class="nm-intro">${W("names.intro", { dst: DL })}</p>`;
  if (!can && inCloud()) h += `<p class="fd-note">${W("names.cloudOff")}</p>`;
  if (FD.nm.msg && FD.nm.at !== "card") h += nmMsgHtml(FD.nm.msg, active);
  // readings changed while the project was at work: the earlier pages, by one click when it is done
  if (can && !active && nmLater().length) {
    const n = nmPlanMany(nmLater().map((it) => ({ src: it.src, from: [it.from].filter(Boolean), to: it.to }))).lines;
    if (n) h += `<div class="nm-banner" role="status"><span>${esc(fdWn("names.later", n))}</span><button type="button" class="primary sm" id="nm-later-do">${W("names.laterDo")}</button></div>`;
  }
  if (!rows.length) h += `<p class="hint nm-empty">${W("names.empty")}</p>`;
  else {
    h += `<div class="nm-cols" aria-hidden="true"><span>${W("names.colSrc", { src: SL })}</span><span>${W("names.colTr", { dst: DL })}</span><span>${W("names.colUse")}</span><span>${W("names.colBy")}</span></div><ul class="nm-list">`;
    rows.forEach((r, i) => {
      const src = esc(r.source), by = { user: "names.byUser", agent: "names.byAgent" }[r.by] || "names.byModel";
      const chips = r.check.map((c) => (c === "differs" ? `<span class="nm-chip look">${esc(fdWn("names.check.differs", r.differs))}</span>`
        : c === "reading" ? `<span class="nm-chip look">${W("names.check.reading")}</span>` : `<span class="nm-chip quiet">ℹ ${W("names.check." + c)}</span>`)).join("");
      if (FD.nm.edit === r.source && FD.nm.at !== "card") {
        h += `<li class="nm-row editing" data-src="${src}"><span class="nm-src" lang="${sl}">${src}</span>${nmFormHtml(r, dl)}</li>`;
        return;
      }
      h += `<li class="nm-row${r.look ? " look" : ""}" data-src="${src}" tabindex="${i ? "-1" : "0"}"><span class="nm-src" lang="${sl}">${src}</span>`
        + `<span class="nm-tr" lang="${dl}" data-css="${font}">${esc(r.reading)}</span>`
        + `<span class="nm-use">${esc(fdW("names.use", { lines: fdWn("n.lines", r.lines), pages: fdWn("n.pages", r.pages) }))}</span>`
        + `<span class="nm-by by-${esc(r.by)}">${W(by)}</span>`
        // under them, on one line where it fits: the check chips, and at the right end the row's two actions
        + (chips || can ? `<span class="nm-foot">${chips ? `<span class="nm-chips">${chips}</span>` : ""}`
          + (can ? `<span class="nm-acts"><button type="button" class="ghost sm nm-edit" aria-label="${W("names.editOf", { src: r.source })}">${W("names.edit")}</button>`
            + `<button type="button" class="link nm-off" title="${W("names.removeTitle")}">${W("names.remove")}</button></span>` : "") + `</span>` : "") + `</li>`;
    });
    h += `</ul>`;
  }
  if (can) {
    h += `<div class="nm-add"><button type="button" class="ghost sm" id="nm-add-sw" aria-expanded="${FD.nm.add}" aria-controls="nm-add-form">${W("names.add")}</button>`
      + `<div class="nm-form" id="nm-add-form"${FD.nm.add ? "" : " hidden"}><input type="text" id="nm-add-src" maxlength="${NM_INPUT_MAX}" autocomplete="off" spellcheck="false" lang="${sl}" placeholder="${W("names.addSrcPh")}" aria-label="${W("names.addSrcPh")}" value="${esc(FD.nm.addSrc)}">`
      + `<input type="text" id="nm-add-tr" class="nm-in-tr" maxlength="${NM_INPUT_MAX}" autocomplete="off" spellcheck="false" lang="${dl}" placeholder="${W("names.addTrPh")}" aria-label="${W("names.addTrPh")}" value="${esc(FD.nm.addTr)}">`
      + `<span class="hint nm-add-use"></span><p class="fd-note nm-why" hidden></p>`
      + `<div class="nm-form-btns"><button type="button" class="primary sm nm-save"></button><button type="button" class="ghost sm nm-cancel">${W("names.cancel")}</button></div></div></div>`;
  }
  const off = nmOff();
  if (off.length) h += `<details class="nm-offs"><summary>${W("names.offHead", { n: off.length })}</summary><ul>`
    + off.map((s) => `<li data-src="${esc(s)}"><span lang="${sl}">${esc(s)}</span>${can ? `<button type="button" class="ghost sm nm-restore">${W("names.restore")}</button>` : ""}</li>`).join("") + `</ul></details>`;
  box.innerHTML = h;
  if (typeof cssApply === "function") cssApply(box);
  // the last column ("Set by") as wide as its widest badge or its head, in every row: the columns stay in line
  box.style.removeProperty("--nm-by");
  let bw = 0; for (const el of box.querySelectorAll(".nm-by, .nm-cols > span:last-child")) bw = Math.max(bw, Math.ceil(el.getBoundingClientRect().width));
  if (bw) box.style.setProperty("--nm-by", bw + "px");
  nmFormSync();
  nmKeepDo(box, k, (keep) => (keep.src != null ? $$("#fd-names .nm-row").find((r) => r.dataset.src === keep.src) : null));
}
// the card and the list share their buttons and fields
function fdNamesWire() {
  const srcOf = (el) => el.closest("[data-src]")?.dataset.src;
  // the lines that print a proper noun, under the bar: the noun looked for in the original
  const lines = (src) => {
    Object.assign(FD, { q: src || "", src: true, re: false, ww: false, more: false, where: "", after: null, cur: -1 });
    $("#fd-q").value = FD.q; $("#fd-where").value = ""; fdFormMarks(); fdBarH(); fdTab("find", true);
  };
  for (const box of [$("#fd-names"), $("#fd-card")]) {
    const at = box.id === "fd-card" ? "card" : "list";
    box.addEventListener("click", (e) => {
      const on = (s) => e.target.closest(s);
      if (on(".nm-edit, .nm-off, .nm-restore, #nm-add-sw, #nm-later-do")) FD.nm.at = at;   // (its answer is shown here)
      if (on(".nm-edit")) nmEditStart(srcOf(e.target));
      else if (on(".nm-off")) nmSet(srcOf(e.target), null, "names.removed");
      else if (on(".nm-restore")) nmSet(srcOf(e.target), "", "names.restored");
      else if (on(".nm-cancel")) nmEditEnd(true);
      else if (on(".nm-save")) nmSave();
      else if (on("#nm-add-sw")) { const open = !FD.nm.add; Object.assign(FD.nm, { edit: null, add: open, addSrc: "", addTr: "" }); fdNames(); (open ? $("#nm-add-src") : $("#nm-add-sw"))?.focus(); if (open) nmSee(); }
      else if (on("#nm-later-do")) nmLaterDo();
      else if (on("#nm-again")) nmAgain();
      else if (on("#nm-show")) lines(FD.nm.msg?.src);
      else if (on(".nm-lines")) lines(srcOf(e.target));
      else if (on("#fd-names-back")) fdTab("find", true);
    });
    box.addEventListener("input", (e) => {
      const el = e.target;
      if (el.id === "nm-add-src") FD.nm.addSrc = el.value; else if (el.id === "nm-add-tr") FD.nm.addTr = el.value;
      else if (el.classList.contains("nm-in-tr")) FD.nm.tr = el.value; else if (el.classList.contains("nm-in-also")) FD.nm.also = el.value;
      nmFormSync();
    });
    box.addEventListener("keydown", (e) => {
      const row = e.target.closest?.(".nm-row");
      if (e.target.matches?.(".nm-form input[type=text]") && e.key === "Enter" && !e.isComposing) { e.preventDefault(); nmSave(); return; }   // (also with Ctrl / ⌘)
      if (!row || e.target !== row) return;
      const rows = $$("#fd-names .nm-row"), i = rows.indexOf(row), to = { ArrowDown: rows[i + 1], ArrowUp: rows[i - 1], Home: rows[0], End: rows[rows.length - 1] };
      if (e.key === "Enter") { e.preventDefault(); nmEditStart(row.dataset.src); }
      else if (e.key in to) { e.preventDefault(); if (to[e.key]) { rows.forEach((r) => { if (!r.classList.contains("editing")) r.tabIndex = r === to[e.key] ? 0 : -1; }); to[e.key].focus(); } }
    });
  }
}

// ---------------------------------------------------------------- start
function fdStart() {
  const b = $("#fd-open"), st = $("#mg-state"); if (!b || !st || !$("#fd")) return;
  b.onclick = () => (FD.open ? fdClose(true) : fdOpen("find"));
  // the project's head is drawn again at every read of the project, every event and every page turn: the button, the
  // open bar's search and its states follow
  new MutationObserver(fdSync).observe(st, { childList: true });
  const wrap = $(".mg-wrap"), v = $("#mg-viewer");
  if (wrap) new MutationObserver(() => { if (FD.open && wrap.classList.contains("nc-on")) fdClose(false); }).observe(wrap, { attributes: true, attributeFilter: ["class"] });
  if (v) new MutationObserver(fdSync).observe(v, { attributes: true, attributeFilter: ["hidden"] });
  // unsaved edits come and go without a redraw of the head: the tick boxes follow
  ["add", "delete", "clear"].forEach((m) => { const f = MG.dirty[m].bind(MG.dirty); MG.dirty[m] = (...a) => { const r = f(...a); fdGateSoon(); return r; }; });
  // the Library tab: the bar closes
  $$('header a[href="#mg-lib"], header a[href="#manga"]').forEach((a) => a.addEventListener("click", () => { if (FD.open) fdClose(false); }));
  // a press outside the ⋯ menu closes it; a press on the project outside the bar folds the results away (as a browser's find);
  // not one on 💾 Apply: it sends what the bar changed, and the list stays for the next one
  document.addEventListener("pointerdown", (e) => {
    if (!FD.open || !(e.target instanceof Element)) return;
    if (FD.menu && !e.target.closest("#fd-menu, #fd-more")) fdMenu(false);
    if (!FD.fold && e.target.closest("#mg-viewer") && !e.target.closest("#fd, #mg-apply")) fdFold(true);
  }, true);
  addEventListener("resize", () => { if (FD.open) { fdPin(); fdBarH(); } });
  // (a line typed in ✎ Edit mode: the hits are looked for in it as it reads now)
  document.addEventListener("input", (e) => { if (FD.open && FD.tab === "find" && FD.q && e.target.matches?.("#mg-units textarea, #rd-card textarea") && fdKeeps()) fdRunSoon(400); });
  import(FD_CORE_URL).then((m) => { FD.core = m; FD.rows = null; fdSync(); }, () => { /* without the engine the button stays hidden */ });
}
if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", fdStart); else fdStart();
;
// /static/who_core.js
// SPDX-License-Identifier: AGPL-3.0-only
// Who translates, the parts the hosted tab works out itself (no words, no network, no page state):
//   - a page's kind and a project's counts, as the GPU job counts them (deploy/pipeline.py _who_kind / _who_counts; the
//     core: transapp/who.py kind_of / counts): the clear numbers of a who change must equal the GPU job's own count of
//     the sealed map, or the change is refused (T5);
//   - the price of pages (the Worker's deploy/worker/src/price.js, the same formula: the cases of
//     deploy/worker/testlib/price_vectors.json pass both): what a who change will hold, shown before it is sent. The
//     Worker decides; this is only what the person is told first;
//   - an agent address's reach: its projects ("*" = all, or a list of project ids; an address made before lists holds
//     one id as a text) and its picture right (false, "agent_pages" = only pages the agent translates, "all");
//   - which tasks would run this app's own translator on a page that is not this app's (T17: the GPU job refuses them;
//     the tab never sends one).
// A classic script (window.WhoCore) that Node can require (tests/test_who_core.mjs), as web/namecap.js.
"use strict";
(function (root) {
  const KINDS = ["app", "agent", "me"];
  const BUCKETS = ["app", "agent", "me", "choose"];
  const MODES = ["app", "agent", "me", "mix"];
  const CHOOSE = "choose";
  const isObj = (v) => !!v && typeof v === "object" && !Array.isArray(v);
  const n0 = (v) => (Number.isSafeInteger(v) && v >= 0 ? v : 0);
  const own = (o, k) => Object.prototype.hasOwnProperty.call(o, k);

  // ---------------------------------------------------------------- kinds and counts
  /** The project's start choice: "app" unless its options say agent, me or mix. */
  const modeOf = (job) => (isObj(job) && isObj(job.options) && MODES.includes(job.options.who) ? job.options.who : "app");
  /** A page's kind: a change first, then the stored map, then the start choice (Mix: nobody decided yet = "choose"). */
  function kindOf(job, page, change) {
    if (isObj(change) && own(change, page) && KINDS.includes(change[page])) return change[page];
    const map = isObj(job) && isObj(job.who_pages) ? job.who_pages : {};
    if (own(map, page) && KINDS.includes(map[page])) return map[page];
    const m = modeOf(job);
    return m === "mix" ? CHOOSE : m;
  }
  /** The names of every page of the opened project, hidden pages too (the GPU job counts them all). */
  const pageNames = (job) => (isObj(job) && Array.isArray(job.pages) ? job.pages : []).map((p) => (isObj(p) ? p.name : null)).filter((n) => typeof n === "string");
  /** {app, agent, me, choose}: every page in exactly one. */
  function counts(job, change) {
    const out = { app: 0, agent: 0, me: 0, choose: 0 };
    for (const name of pageNames(job)) out[kindOf(job, name, change)]++;
    return out;
  }
  /** The clear numbers a who change travels with: the decided pages per kind after it. */
  function whoN(job, change) {
    const c = counts(job, change);
    return { app: c.app, agent: c.agent, me: c.me };
  }
  /** A who change as the page drafted it -> only real changes of real pages ({} = nothing to send). */
  function cleanChange(job, change) {
    const out = {}, names = new Set(pageNames(job));
    if (!isObj(change)) return out;
    for (const [page, kind] of Object.entries(change))
      if (names.has(page) && KINDS.includes(kind) && kindOf(job, page) !== kind) out[page] = kind;
    return out;
  }

  // ---------------------------------------------------------------- the price (the Worker's formula)
  /** features.who.rate {app, agent, me} of GET /api/info -> the four rates (anything odd = the full price). */
  function rateOf(feature) {
    const r = isObj(feature) && isObj(feature.rate) ? feature.rate : {};
    const pct = (v) => (Number.isSafeInteger(v) && v >= 0 && v <= 100 ? v : 100);
    const agent = pct(r.agent), me = pct(r.me);
    return { app: 100, agent, me, choose: Math.min(agent, me) };
  }
  const cleanBill = (b) => { const out = { app: 0, agent: 0, me: 0, choose: 0 }; if (isObj(b)) for (const k of BUCKETS) out[k] = n0(b[k]); return out; };
  function billedPages(bill, rate) {
    const b = cleanBill(bill);
    let sum = 0;
    for (const k of BUCKETS) sum += b[k] * n0(rate[k]);
    return Math.ceil(sum / 100);
  }
  const holdFor = (target, bill, rate) => Math.max(0, billedPages(target, rate) - billedPages(bill, rate));
  const restBucket = (who) => (who === "mix" ? CHOOSE : KINDS.includes(who) ? who : "app");
  function whoTarget(n, pages, who) {
    const t = { app: 0, agent: 0, me: 0, choose: 0 };
    for (const k of KINDS) t[k] = n0(n && n[k]);
    t[restBucket(who)] += Math.max(0, n0(pages) - (t.app + t.agent + t.me));
    return t;
  }
  /** The bill a project's clear status has reached (price.js billOf). */
  function billOf(status, at) {
    const s = status || {};
    if (!isObj(s.bill)) return { app: n0(s.n_done), agent: 0, me: 0, choose: 0 };
    const b = cleanBill(s.bill);
    if (at !== "lettered") return b;
    return { app: b.app, agent: Math.min(b.agent, n0(s.agent_done)), me: Math.min(b.me, n0(s.me_done)), choose: 0 };
  }
  /** The pages a who change with these counts would hold for this project (0 = nothing more).
   *  job: the project as the tab holds it (its clear status numbers and options); feature: features.who. */
  function changeHold(job, n, feature) {
    const at = isObj(feature) && feature.bill_at === "lettered" ? "lettered" : "prepared";
    const pages = Math.max(n0(job && job.n_pages), pageNames(job).length);
    return holdFor(whoTarget(n, pages, modeOf(job)), billOf(job, at), rateOf(feature));
  }

  // ---------------------------------------------------------------- an address's reach
  const ID_OK = (v) => typeof v === "string" && v.length > 0 && v.length <= 80 && v !== "*";
  const SCOPE_MAX = 200;   // project ids one address may list
  /** A stored scope -> "*" or a list of project ids (an address made before lists: one id as a text). */
  function scopeIds(scope) {
    if (scope === "*") return "*";
    const list = Array.isArray(scope) ? scope : [scope];
    return [...new Set(list.filter(ID_OK))].slice(0, SCOPE_MAX);
  }
  const inScope = (scope, id) => { const s = scopeIds(scope); return s === "*" || (ID_OK(id) && s.includes(id)); };
  /** The scope with one more project; an address for all projects stays as it is; nothing is ever widened to "*". */
  function scopeAdd(scope, id) {
    const s = scopeIds(scope);
    if (s === "*" || !ID_OK(id) || s.includes(id)) return s;
    return [...s, id].slice(-SCOPE_MAX);
  }
  const scopeDrop = (scope, id) => { const s = scopeIds(scope); return s === "*" ? s : s.filter((x) => x !== id); };
  /** A stored pictures switch -> false, "agent_pages" or "all" (an address made before levels: true = all). */
  const picLevel = (v) => (v === true || v === "all" ? "all" : v === "agent_pages" ? "agent_pages" : false);
  /** The project a call names (`project_id`). undefined = it names none. */
  const projectOf = (args) => (isObj(args) && own(args, "project_id") ? args.project_id : undefined);
  /** The page names a call names: `page`, `pages` (names or {page}), and the pages of a lettering body. */
  function pagesOf(args) {
    const out = [];
    const add = (v) => { if (typeof v === "string" && v) out.push(v); else if (Number.isInteger(v)) out.push(v); };
    if (!isObj(args)) return out;
    add(args.page);
    for (const k of ["pages", "lines"]) if (Array.isArray(args[k])) for (const x of args[k]) add(isObj(x) ? x.page : k === "pages" ? x : null);
    return [...new Set(out)];
  }
  /** May this call see pictures? level: picLevel(); pages: the pages it names (a name, or a number = the n-th page
   *  the reader shows: hidden pages do not count, as mcp/tools.mjs pageOf); job: the opened project (for
   *  "agent_pages"), null = not known. "agent_pages" holds only when the call names at least one page and every
   *  named page is one the agent translates. */
  function picRight(level, pages, job) {
    if (level === "all") return true;
    if (level !== "agent_pages" || !isObj(job) || !Array.isArray(pages) || !pages.length) return false;
    const names = pageNames(job);
    const shown = (Array.isArray(job.pages) ? job.pages : []).filter((p) => isObj(p) && typeof p.name === "string" && !p.hidden).map((p) => p.name);
    return pages.every((p) => {
      const name = Number.isInteger(p) ? shown[p - 1] : p;
      return typeof name === "string" && names.includes(name) && kindOf(job, name) === "agent";
    });
  }
  /** The picture gate of one call. flag: the tool's "pictures" in tools.json ("required", "optional" or none; a tool
   *  from before the flag that hands out a page picture counts as required).
   *  -> {refuse: true} (pictures_off) | {allowed: bool} (the call runs; allowed = it may see pictures). */
  function picGate(flag, level, pages, job) {
    const right = picRight(level, pages, job);
    if (flag === "required") return right ? { allowed: true } : { refuse: true };
    if (flag === "optional") return { allowed: right };
    return { allowed: level === "all" };
  }

  // ---------------------------------------------------------------- this app's translator on a page of someone else's (T17)
  /** Would this task ask this app's own translator for a line? A redo "translate"; an edit whose lines are marked
   *  retranslate; an added box whose translated line is left out. (The GPU job's _own_translator_gate.) */
  function asksOwnTranslator(action, fields) {
    const f = isObj(fields) ? fields : {};
    if (action === "redo") return f.what === "translate";
    if (action !== "edit") return false;
    if (isObj(f.addbox)) return !(typeof f.addbox.tr === "string" && f.addbox.tr.trim());
    return Array.isArray(f.units) && f.units.some((u) => isObj(u) && u.retranslate === true);
  }
  /** Is this task refused because the page is not this app's (the agent's, the person's, undecided)? */
  const refusedForPage = (job, page, action, fields) => typeof page === "string" && kindOf(job, page) !== "app" && asksOwnTranslator(action, fields);

  const api = { KINDS, BUCKETS, MODES, CHOOSE, SCOPE_MAX, modeOf, kindOf, pageNames, counts, whoN, cleanChange, rateOf, billedPages, holdFor,
    restBucket, whoTarget, billOf, changeHold, scopeIds, inScope, scopeAdd, scopeDrop, picLevel, projectOf, pagesOf, picRight, picGate,
    asksOwnTranslator, refusedForPage };
  root.WhoCore = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
;
// /static/who_cloud_i18n.js
// SPDX-License-Identifier: AGPL-3.0-only
// The words of "who translates" on the hosted service (web/who_cloud.js): the consent step that lets the
// person's own AI agent work on a project, the price line of a who change, and what the page says when a task would
// ask this app's translator for a page that is not this app's. English here; the other fourteen languages come with
// the wording step. They join the page's dictionary (web/i18n.js I18N) like web/who_i18n.js.
// Wording rules (deploy/PRIVACY_DESIGN.md §7b): Willtoon translates comics, it never makes them; "project", never "chapter".
"use strict";
const WHOC_I18N = {
  en: {
    // the consent step (a project's pages are given to the person's AI agent)
    "whoc.h2": "Let your AI agent work on this project",
    "whoc.say": "{name} will read this project's text and the pictures of the pages it translates, and write their translations and lettering.",
    "whoc.sayAll": "{name} can already read every project's text; it will also see the pictures of the pages it translates here.",
    "whoc.pick": "Which connection address does your agent use?",
    "whoc.picsNow": "sees pictures: {level}",
    "whoc.pics.all": "every page",
    "whoc.pics.agent_pages": "only the pages it translates",
    "whoc.pics.off": "none yet",
    "whoc.keep": "Your pages stay sealed: your agent reads them through this open tab only. Keep this tab open while it works.",
    "whoc.none": "You have no connection address for an AI agent yet. Make one first, add it in your agent app, then choose My AI agent again.",
    "whoc.paused": "Your agent connections are paused. Resume them in the My AI Agent box first.",
    "whoc.openBox": "Open My AI Agent",
    "whoc.allow": "Allow and continue",
    "whoc.cancel": "Cancel",
    "whoc.cancelled": "Nothing was changed.",
    // the 🤖 box's list of addresses
    "whoc.nProjects": "{n} projects",
    "whoc.nProjects.one": "{n} project",
    "whoc.picsTag": "sees the pages it translates",
    "whoc.picsStop": "Stop showing it these pages",
    // the price of a who change (the page grid)
    "whoc.price": "Uses {n} more pages of your account",
    "whoc.price.one": "Uses {n} more page of your account",
    // this app's translator on a page that is not this app's
    "whoc.toApp": "Page {page} is not this app's to translate. Give it to this app and translate it now?",
    "whoc.toAppPrice": "Page {page} is not this app's to translate. Give it to this app and translate it now? This uses {n} more of your pages.",
    "whoc.notApps": "This app does not translate on a page that you or your AI agent translate. Type the line yourself, or change who translates the page.",
    "whoc.boxNeedsLine": "On a page your AI agent or you translate, a new text box needs its translation typed in.",
    // the open project while it waits for the agent
    "whoc.tabOpen": "Keep this tab open while your agent works.",
    "whoc.noAddress": "None of your connection addresses includes this project, so your agent cannot reach it.",
    "whoc.picsOff": "Pictures are off for your agent: it works from the text only.",
  },
  ja: {
    "whoc.h2": "AIエージェントにこのプロジェクトを任せる",
    "whoc.say": "{name} がこのプロジェクトの文字を読み、翻訳するページの画像を見て、翻訳と写植を書き込みます。",
    "whoc.sayAll": "{name} はすでにすべてのプロジェクトの文字を読めます。ここで翻訳するページの画像も見られるようになります。",
    "whoc.pick": "AIエージェントはどの接続アドレスを使っていますか？",
    "whoc.picsNow": "画像の表示：{level}",
    "whoc.pics.all": "すべてのページ",
    "whoc.pics.agent_pages": "翻訳するページだけ",
    "whoc.pics.off": "まだなし",
    "whoc.keep": "ページは暗号化されたままです。エージェントは、開いているこのタブを通してだけページを読み取ります。作業中はこのタブを開いたままにしてください。",
    "whoc.none": "AIエージェント用の接続アドレスがまだありません。先に作成してエージェントアプリに追加し、もう一度「自分のAIエージェント」を選んでください。",
    "whoc.paused": "エージェントの接続は一時停止中です。先に「自分のAIエージェント」画面で再開してください。",
    "whoc.openBox": "自分のAIエージェントを開く",
    "whoc.allow": "許可して続ける",
    "whoc.cancel": "キャンセル",
    "whoc.cancelled": "何も変更していません。",
    "whoc.nProjects": "{n} 件のプロジェクト",
    "whoc.nProjects.one": "{n} 件のプロジェクト",
    "whoc.picsTag": "翻訳するページを見られます",
    "whoc.picsStop": "これらのページを見せるのをやめる",
    "whoc.price": "アカウントのページをさらに {n} ページ使います",
    "whoc.price.one": "アカウントのページをさらに {n} ページ使います",
    "whoc.toApp": "{page} ページはこのアプリの翻訳対象ではありません。このアプリに任せて、いま翻訳しますか？",
    "whoc.toAppPrice": "{page} ページはこのアプリの翻訳対象ではありません。このアプリに任せて、いま翻訳しますか？アカウントのページをさらに {n} ページ使います。",
    "whoc.notApps": "このアプリは、自分またはAIエージェントが翻訳するページでは翻訳しません。セリフを自分で入力するか、ページの翻訳担当を変更してください。",
    "whoc.boxNeedsLine": "AIエージェントまたは自分が翻訳するページでは、新しいテキスト枠に翻訳を入力する必要があります。",
    "whoc.tabOpen": "エージェントの作業中は、このタブを開いたままにしてください。",
    "whoc.noAddress": "どの接続アドレスにもこのプロジェクトが含まれていないため、エージェントはアクセスできません。",
    "whoc.picsOff": "エージェントへの画像表示はオフになっています。文字だけで作業します。",
  },
  ko: {
    "whoc.h2": "AI 에이전트에게 이 프로젝트 맡기기",
    "whoc.say": "{name}이(가) 이 프로젝트의 글자와 번역할 페이지의 그림을 읽고, 번역과 식자를 작성해요.",
    "whoc.sayAll": "{name}은(는) 이미 모든 프로젝트의 글자를 읽을 수 있으며, 여기서 번역할 페이지의 그림도 볼 수 있게 돼요.",
    "whoc.pick": "내 에이전트는 어떤 연결 주소를 쓰나요?",
    "whoc.picsNow": "그림 보기: {level}",
    "whoc.pics.all": "모든 페이지",
    "whoc.pics.agent_pages": "번역할 페이지만",
    "whoc.pics.off": "아직 없음",
    "whoc.keep": "페이지는 봉인된 채로 있어요. 에이전트는 열려 있는 이 탭을 통해서만 페이지를 읽어요. 작업하는 동안 이 탭을 열어 두세요.",
    "whoc.none": "AI 에이전트용 연결 주소가 아직 없어요. 먼저 만들어 에이전트 앱에 추가한 다음, 다시 “내 AI 에이전트”를 고르세요.",
    "whoc.paused": "에이전트 연결이 일시 중지됐어요. 먼저 “내 AI 에이전트” 창에서 다시 시작하세요.",
    "whoc.openBox": "내 AI 에이전트 열기",
    "whoc.allow": "허용하고 계속",
    "whoc.cancel": "취소",
    "whoc.cancelled": "바뀐 것이 없어요.",
    "whoc.nProjects": "프로젝트 {n}개",
    "whoc.nProjects.one": "프로젝트 {n}개",
    "whoc.picsTag": "번역하는 페이지를 볼 수 있음",
    "whoc.picsStop": "이 페이지 보여 주기 중지",
    "whoc.price": "계정의 페이지를 {n}개 더 써요",
    "whoc.price.one": "계정의 페이지를 {n}개 더 써요",
    "whoc.toApp": "{page} 페이지는 이 앱이 번역하는 페이지가 아니에요. 이 앱에 맡겨서 지금 번역할까요?",
    "whoc.toAppPrice": "{page} 페이지는 이 앱이 번역하는 페이지가 아니에요. 이 앱에 맡겨서 지금 번역할까요? 계정의 페이지를 {n}개 더 써요.",
    "whoc.notApps": "직접 또는 AI 에이전트가 번역하는 페이지에서는 이 앱이 번역하지 않아요. 대사를 직접 입력하거나 페이지의 번역 담당을 바꾸세요.",
    "whoc.boxNeedsLine": "AI 에이전트나 내가 번역하는 페이지에서는 새 텍스트 상자에 번역을 입력해야 해요.",
    "whoc.tabOpen": "에이전트가 작업하는 동안 이 탭을 열어 두세요.",
    "whoc.noAddress": "어떤 연결 주소에도 이 프로젝트가 들어 있지 않아서 에이전트가 접근할 수 없어요.",
    "whoc.picsOff": "에이전트의 그림 보기가 꺼져 있어요. 글자만으로 작업해요.",
  },
};
function whocI18nJoin() {
  if (typeof I18N !== "undefined") for (const l of Object.keys(WHOC_I18N)) if (I18N[l]) Object.assign(I18N[l], WHOC_I18N[l]);
}
if (typeof I18N !== "undefined") whocI18nJoin(); else document.addEventListener("DOMContentLoaded", whocI18nJoin);
;
// /static/who_cloud.js
// SPDX-License-Identifier: AGPL-3.0-only
// Comic translation app, the hosted service: who translates a project's pages (the page's own part is
// web/who.js, the arithmetic web/who_core.js, the Worker deploy/worker/src/projects.js + price.js, the GPU job
// deploy/pipeline.py). Which page is whose never leaves this tab in the clear: it travels sealed to the GPU job, and the
// Worker gets counts only.
//   cloudWho(id, "who", {pages: {name: "app" | "agent" | "me"}})   a who change = ▶ continue with the sealed map
//       `who_pages` and, in the clear, `who_n` {app, agent, me}: the decided pages per kind after it (the Worker holds
//       pages by these numbers; the GPU job refuses the task unless its own count of the sealed map gives the same);
//   cloudWho(id, "finish")              "Finish the rest with this app": continue with sealed {finish: "app"} and the
//                                       clear flag finish_rest;
//   cloudWho(id, "style_note", {style_note})   the project's style note: an edit task whose only sealed field it is;
//   whoPrice(counts, job)               the price line of a drafted who change (what the Worker will hold; "" = nothing);
//   cloudWhoConsent(projectId | null)   the consent step when pages are given to the person's AI agent: which of the
//                                       tab's connection addresses may work on the project, said in plain words. On
//                                       "Allow" the project joins that address's projects and its picture right
//                                       becomes at least "only the pages it translates". Nothing is ever widened to
//                                       all projects here;
//   cloudWhoGate(id, route, fields)     (cloud.js cloudTask asks it) the person's own 🈂 on a page that is not this
//                                       app's: offered as a who change of that page; a line left to this app's
//                                       translator on such a page is refused with the reason (T17: the GPU job would
//                                       refuse it, and a refused task still counts as one of the day's tasks);
//   cloudWhoStart(options)              a new project's options split: -> {clear, sealed}: the style note is sealed
//                                       into the start task, `who` stays a clear option (the Worker prices by it);
//   whoCloudNote(job)                   for the open project that waits for the agent: "keep this tab open", or why
//                                       the agent cannot work (no address covers it / pictures off).
// Loaded after cloud.js and who_core.js; the page works without this file (who.js then hides its parts on hosted).
"use strict";
const whocFeat = () => (typeof APP !== "undefined" && APP.info?.features?.who) || null;
const whocEsc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const whocLinks = () => { try { return window.AgentLinks?.list() || []; } catch (e) { return []; } };
const whocPageName = (page) => { try { return typeof mgPageName === "function" ? mgPageName(page) : String(page); } catch (e) { return String(page); } };

async function cloudWho(id, act, body = {}) {
  if (act === "style_note") {
    const v = String(body?.style_note ?? "").trim();
    const r = await cloudTask(id, "edit", { style_note: v });
    return { ...r, style_note: v };
  }
  if (act === "finish") return cloudTask(id, "resume", { finish: "app" }, null, { finish_rest: true });
  if (act !== "who") throw new Error("cloudWho: who, finish or style_note");
  const job = await cloudJob(id);   // the newest opened detail: the counts must be the GPU job's own
  const change = WhoCore.cleanChange(job, body?.pages);
  if (!Object.keys(change).length) return { unchanged: true };
  let grant = null;
  if (Object.values(change).includes("agent")) {
    grant = await cloudWhoConsent(id);
    if (!grant) throw new Error(t("whoc.cancelled"));
  }
  const r = await cloudTask(id, "resume", { who_pages: change }, null, { who_n: WhoCore.whoN(job, change) });
  if (grant) await grant.apply(id);
  return r;
}
window.cloudWho = cloudWho;

window.whoPrice = (counts, j) => {
  if (!inCloud() || !j || !whocFeat()) return "";
  const n = WhoCore.changeHold(j, counts, whocFeat());
  return n > 0 ? tn("whoc.price", n) : "";
};

window.cloudWhoStart = (options) => {
  const { style_note, ...clear } = options || {};
  const note = typeof style_note === "string" ? style_note.trim() : "";
  if (!whocFeat()) delete clear.who;   // a service without who-translates: every project is this app's
  return { clear, sealed: note && whocFeat() ? { style_note: note } : {} };
};

// ---------------------------------------------------------------- the consent step
/** -> {apply(projectId)} once the person allowed it (or nothing needs allowing), null = cancelled / no address. */
function cloudWhoConsent(projectId = null) {
  const all = whocLinks(), links = all.filter((l) => !l.paused);
  // an address already covers this project (a new one: an address for all projects) and sees the agent's pages:
  // nothing new is granted, nothing is asked
  const has = (l) => (projectId ? WhoCore.inScope(l.scope, projectId) : WhoCore.scopeIds(l.scope) === "*");
  if (links.some((l) => has(l) && l.pictures)) return Promise.resolve({ apply: async () => {} });
  let box = document.getElementById("whoc-box");
  if (!box) {
    box = document.createElement("div"); box.id = "whoc-box"; box.className = "overlay"; box.hidden = true;
    document.body.appendChild(box);
    box.addEventListener("click", (e) => { if (e.target === box) ovClose("whoc-box"); });
  }
  const first = links.find(has) || links[0] || null;
  const say = (l) => t(WhoCore.scopeIds(l.scope) === "*" ? "whoc.sayAll" : "whoc.say", { name: l.label });
  const row = (l) => `<label class="whoc-link"><input type="radio" name="whoc-link" value="${whocEsc(l.lid)}"${l === first ? " checked" : ""}> <b>${whocEsc(l.label)}</b>
      <span class="agent-dim">· ${whocEsc(t("whoc.picsNow", { level: t("whoc.pics." + (l.pictures || "off")) }))}</span></label>`;
  box.innerHTML = `<div class="overlay-box whoc-in" role="dialog" aria-modal="true" aria-labelledby="whoc-h2">
    <div class="overlay-head"><h2 id="whoc-h2">${whocEsc(t("whoc.h2"))}</h2></div>
    ${links.length ? `${links.length > 1 ? `<p>${whocEsc(t("whoc.pick"))}</p>` : ""}<div class="whoc-links">${links.map(row).join("")}</div>
      <p id="whoc-say"></p><p class="agent-dim">${whocEsc(t("whoc.keep"))}</p>
      <div class="whoc-go"><button type="button" class="primary" id="whoc-allow">${whocEsc(t("whoc.allow"))}</button>
        <button type="button" class="ghost" id="whoc-cancel">${whocEsc(t("whoc.cancel"))}</button></div>`
    : `<p>${whocEsc(t(all.length ? "whoc.paused" : "whoc.none"))}</p>
      <div class="whoc-go"><button type="button" class="primary" id="whoc-open">${whocEsc(t("whoc.openBox"))}</button>
        <button type="button" class="ghost" id="whoc-cancel">${whocEsc(t("whoc.cancel"))}</button></div>`}</div>`;
  return new Promise((resolve) => {
    let out = null, open = false;
    const picked = () => links.find((l) => l.lid === box.querySelector('input[name="whoc-link"]:checked')?.value) || null;
    const sync = () => { const p = box.querySelector("#whoc-say"), l = picked(); if (p) p.textContent = l ? say(l) : ""; };
    box.querySelectorAll('input[name="whoc-link"]').forEach((r) => r.addEventListener("change", sync));
    sync();
    OV.onClose["whoc-box"] = () => { delete OV.onClose["whoc-box"]; box.innerHTML = ""; resolve(out); if (open) { try { window.AgentLinks?.open(); } catch (e) { /* no box */ } } };
    box.querySelector("#whoc-cancel").onclick = () => ovClose("whoc-box");
    const allow = box.querySelector("#whoc-allow");
    if (allow) allow.onclick = () => {
      const l = picked(); if (!l) return;
      out = { lid: l.lid, apply: async (id) => { await window.AgentLinks.grant(l.lid, id, "agent_pages"); } };
      ovClose("whoc-box");
    };
    const ob = box.querySelector("#whoc-open");
    if (ob) ob.onclick = () => { open = true; ovClose("whoc-box", false); };
    ovOpen("whoc-box", true);
  });
}
window.cloudWhoConsent = cloudWhoConsent;
/** The account left the page (agent.js agentWipe): an open consent step closes, nothing is granted. */
window.whoCloudWipe = () => { if (document.getElementById("whoc-box") && !document.getElementById("whoc-box").hidden) ovClose("whoc-box", false); };

// ---------------------------------------------------------------- this app's translator on a page that is not this app's
window.cloudWhoGate = async (id, route, fields) => {
  if (!whocFeat() || !fields || fields.who === "agent" || (route !== "redo" && route !== "edit")) return null;
  const job = typeof MG !== "undefined" && MG.job?.id === id ? MG.job : null;
  if (!job || !WhoCore.refusedForPage(job, fields.page, route, fields)) return null;
  if (route !== "redo") throw new Error(t(fields.addbox ? "whoc.boxNeedsLine" : "whoc.notApps"));
  const change = { [fields.page]: "app" }, page = whocPageName(fields.page);
  const n = WhoCore.changeHold(job, WhoCore.whoN(job, change), whocFeat());
  if (!confirm(n > 0 ? t("whoc.toAppPrice", { page, n }) : t("whoc.toApp", { page }))) throw new Error(t("whoc.cancelled"));
  return { value: await cloudWho(id, "who", { pages: change }) };
};

// ---------------------------------------------------------------- the open project while it waits for the agent
window.whoCloudNote = (j) => {
  const aw = j?.awaiting?.agent;
  if (!inCloud() || !j || j.state !== "awaiting" || !aw || !(Number(aw.pages_done) < Number(aw.pages))) return "";
  const links = whocLinks().filter((l) => !l.paused && WhoCore.inScope(l.scope, j.id));
  if (!links.length) return t("whoc.noAddress");
  return links.some((l) => l.pictures) ? t("whoc.tabOpen") : `${t("whoc.tabOpen")} ${t("whoc.picsOff")}`;
};
;
// /static/translator_i18n.js
// SPDX-License-Identifier: AGPL-3.0-only
// The words of the translator choice on the hosted service (web/translator.js): Gemma 4 or Hy4 Flash at New
// project and in Settings, the 14-day line, the project's line, the question when Hy4 Flash cannot be reached, the Worker's
// codes about it and the mark of a line Hy4 Flash gave nothing for. The choice's own lines (tr.legend, tr.gemma, tr.hy4,
// tr.keep, tr.downAsk) are fixed wording (tests/ui_translator.js pins them): their
// translations say the same, sentence by sentence. English, Japanese and Korean here; the other twelve languages are in
// the packs (web/i18n/<code>.js, table TR_I18N). They join the page's dictionary (web/i18n.js I18N) like
// web/who_cloud_i18n.js. "Gemma 4", "Hy4 Flash" and "Fireworks" are names: never translated.
// Wording rules (deploy/PRIVACY_DESIGN.md §7b): Willtoon translates comics, it never makes them; "project", never "chapter".
"use strict";
const TR_I18N = {
  en: {
    // the choice at New project
    "tr.legend": "This app translates with:",
    "tr.gemma": "Gemma 4 (better for keeping the tone) — our own server, no data retention",
    "tr.hy4": "Hy4 Flash — sentences read more naturally — via the Fireworks API (the platform's data policy applies)",
    "tr.keep": "On our server, your finished project is stored encrypted for 14 days from when you start it, so you can keep editing it in the app; after that, it is deleted completely.",
    "tr.same": "Note: Gemma 4 and Hy4 Flash cost the same.",
    // what Hy4 Flash sends where (said beside the choice while Hy4 Flash is picked, and on an Hy4 Flash project)
    "tr.sends": "With Hy4 Flash, the page pictures and their text are sent to Fireworks: to translate them, and to plan the lettering of text drawn on the artwork.",
    "tr.rate": "Each Hy4 Flash page counts as {pct} % of a page of your account.",
    // ⚙ Settings › New projects
    "tr.setLabel": "Translator for new projects",
    "tr.short.gemma": "Gemma 4 (better for keeping the tone)",
    "tr.short.hy4": "Hy4 Flash (via the Fireworks API)",
    // the open project
    "tr.lineGemma": "Translated with Gemma 4 (better for keeping the tone) — our own server, no data retention.",
    "tr.lineHy4": "Translated with Hy4 Flash — via the Fireworks API (the platform's data policy applies).",
    "tr.lineSwitched": "Translated with Gemma 4 (better for keeping the tone) since {date}, when Hy4 Flash could not be reached. Before that, {n} pages were translated with Hy4 Flash via the Fireworks API.",
    "tr.lineSwitchedOneN": "Translated with Gemma 4 (better for keeping the tone) since {date}, when Hy4 Flash could not be reached. Before that, {n} page was translated with Hy4 Flash via the Fireworks API.",
    "tr.lineSwitchedNoDate": "Translated with Gemma 4 (better for keeping the tone) since Hy4 Flash could not be reached. Before that, {n} pages were translated with Hy4 Flash via the Fireworks API.",
    "tr.lineSwitchedNoDateOneN": "Translated with Gemma 4 (better for keeping the tone) since Hy4 Flash could not be reached. Before that, {n} page was translated with Hy4 Flash via the Fireworks API.",
    "tr.badge": "Hy4 Flash",
    // Hy4 Flash cannot be reached (the project is paused until the person answers)
    "tr.downAsk": "Hy4 Flash is not reachable right now. Use Gemma 4 for this project instead, or your own AI agent, or wait?",
    "tr.downAskNoAgent": "Hy4 Flash is not reachable right now. Use Gemma 4 for this project instead, or wait?",
    "tr.downUseGemma": "Use Gemma 4",
    "tr.downUseAgent": "Use my AI agent",
    "tr.downWait": "Wait",
    "tr.downHint": "Until you choose, the project stays paused, and the failed try is not charged. Continue tries Hy4 Flash again; if it still cannot be reached, you are asked again.",
    "tr.downGemmaHint": "Gemma 4 translates the rest of this project, and every later re-translation in it, on our own server. The pages Hy4 Flash already translated stay as they are.",
    "tr.downAgentAsk": "Give the {n} pages that are not translated yet to your own AI agent?",
    "tr.downAgentAsk.one": "Give the {n} page that is not translated yet to your own AI agent?",
    "tr.downAgentNone": "Every page is translated already, so there is nothing to give your AI agent. Re-translate a page, or choose Gemma 4.",
    "tr.switching": "This project now continues with Gemma 4.",
    "tr.switched": "This project now uses Gemma 4. Make your last change again.",
    "tr.waiting": "The project stays paused. Press Continue to try Hy4 Flash again.",
    "err.hy4_down": "Paused: Hy4 Flash is not reachable right now. The failed try is not charged.",
    // the Worker's answers (POST /api/projects, /resume)
    "code.translator_off": "Choosing a translator is switched off on this service. Use Gemma 4.",
    "code.bad_translator": "This translator is not offered here. Choose Gemma 4 or Hy4 Flash.",
    "code.not_hy4": "This project no longer uses Hy4 Flash.",
    // a line Hy4 Flash gave nothing for, also when asked again (lines.js fault chips)
    "fault.untranslated": "no translation",
    "fault.untranslatedT": "Hy4 Flash gave no translation for this line, even when asked again (it may have refused the content). Type the translation yourself, or re-translate the line.",
  },
  ja: {
    "tr.legend": "このアプリの翻訳に使うモデル：",
    "tr.gemma": "Gemma 4（トーンを保つのが得意）— 自社サーバー、データは保持しません",
    "tr.hy4": "Hy4 Flash — 文章がより自然に読める — Fireworks API 経由（同プラットフォームのデータポリシーが適用されます）",
    "tr.keep": "当社のサーバーでは、完成したプロジェクトを暗号化して開始から14日間保存するため、アプリで編集を続けられます。その後は完全に削除されます。",
    "tr.same": "※ Gemma 4 と Hy4 Flash の料金は同じです。",
    "tr.sends": "Hy4 Flash では、ページの画像とその文字が Fireworks に送られます。翻訳のためと、絵に描かれた文字の写植を決めるためです。",
    "tr.rate": "Hy4 Flash のページは、アカウントの1ページの {pct} % として数えます。",
    "tr.setLabel": "新しいプロジェクトの翻訳モデル",
    "tr.short.gemma": "Gemma 4（トーンを保つのが得意）",
    "tr.short.hy4": "Hy4 Flash（Fireworks API 経由）",
    "tr.lineGemma": "Gemma 4（トーンを保つのが得意）で翻訳 — 自社サーバー、データは保持しません。",
    "tr.lineHy4": "Hy4 Flash で翻訳 — Fireworks API 経由（同プラットフォームのデータポリシーが適用されます）。",
    "tr.lineSwitched": "{date} に Hy4 Flash につながらなくなってから、Gemma 4（トーンを保つのが得意）で翻訳しています。それ以前の {n} ページは Fireworks API 経由の Hy4 Flash で翻訳しました。",
    "tr.lineSwitchedOneN": "{date} に Hy4 Flash につながらなくなってから、Gemma 4（トーンを保つのが得意）で翻訳しています。それ以前の {n} ページは Fireworks API 経由の Hy4 Flash で翻訳しました。",
    "tr.lineSwitchedNoDate": "Hy4 Flash につながらなくなってから、Gemma 4（トーンを保つのが得意）で翻訳しています。それ以前の {n} ページは Fireworks API 経由の Hy4 Flash で翻訳しました。",
    "tr.lineSwitchedNoDateOneN": "Hy4 Flash につながらなくなってから、Gemma 4（トーンを保つのが得意）で翻訳しています。それ以前の {n} ページは Fireworks API 経由の Hy4 Flash で翻訳しました。",
    "tr.badge": "Hy4 Flash",
    "tr.downAsk": "Hy4 Flash に今つながりません。このプロジェクトでは代わりに Gemma 4 か自分のAIエージェントを使いますか、それとも待ちますか？",
    "tr.downAskNoAgent": "Hy4 Flash に今つながりません。このプロジェクトでは代わりに Gemma 4 を使いますか、それとも待ちますか？",
    "tr.downUseGemma": "Gemma 4 を使う",
    "tr.downUseAgent": "自分のAIエージェントを使う",
    "tr.downWait": "待つ",
    "tr.downHint": "選ぶまでプロジェクトは一時停止したままで、失敗した処理は課金されません。「再開」を押すと Hy4 Flash をもう一度試します。それでもつながらない場合は、もう一度確認します。",
    "tr.downGemmaHint": "このプロジェクトの残りと、今後の再翻訳はすべて Gemma 4 が自社サーバーで翻訳します。Hy4 Flash が翻訳済みのページはそのままです。",
    "tr.downAgentAsk": "まだ翻訳されていない {n} ページを自分のAIエージェントに任せますか？",
    "tr.downAgentAsk.one": "まだ翻訳されていない {n} ページを自分のAIエージェントに任せますか？",
    "tr.downAgentNone": "すべてのページが翻訳済みなので、AIエージェントに任せるページはありません。ページを再翻訳するか、Gemma 4 を選んでください。",
    "tr.switching": "このプロジェクトは Gemma 4 で続けます。",
    "tr.switched": "このプロジェクトは今後 Gemma 4 を使います。最後の変更をもう一度行ってください。",
    "tr.waiting": "プロジェクトは一時停止したままです。「再開」を押すと Hy4 Flash をもう一度試します。",
    "err.hy4_down": "一時停止中：Hy4 Flash に今つながりません。失敗した処理は課金されません。",
    "code.translator_off": "このサービスでは翻訳モデルを選べません。Gemma 4 を使ってください。",
    "code.bad_translator": "この翻訳モデルはここでは使えません。Gemma 4 か Hy4 Flash を選んでください。",
    "code.not_hy4": "このプロジェクトはもう Hy4 Flash を使っていません。",
    "fault.untranslated": "翻訳なし",
    "fault.untranslatedT": "もう一度試しても、Hy4 Flash はこのセリフの翻訳を返しませんでした（内容を拒否した可能性があります）。翻訳を自分で入力するか、このセリフを再翻訳してください。",
  },
  ko: {
    "tr.legend": "이 앱의 번역에 쓰는 모델:",
    "tr.gemma": "Gemma 4(어조를 더 잘 살림) — 자체 서버, 데이터 보관 없음",
    "tr.hy4": "Hy4 Flash — 문장이 더 자연스럽게 읽힘 — Fireworks API 경유(해당 플랫폼의 데이터 정책이 적용돼요)",
    "tr.keep": "저희 서버에는 완성된 프로젝트가 시작 시점부터 14일 동안 암호화되어 보관되므로 앱에서 계속 편집할 수 있어요. 그 뒤에는 완전히 삭제돼요.",
    "tr.same": "참고: Gemma 4와 Hy4 Flash의 요금은 같습니다.",
    "tr.sends": "Hy4 Flash를 쓰면 페이지 그림과 글자가 Fireworks로 전송돼요. 번역과 그림 위에 그려진 글자의 식자 계획에 쓰여요.",
    "tr.rate": "Hy4 Flash 페이지는 계정의 페이지 1개의 {pct}%로 계산돼요.",
    "tr.setLabel": "새 프로젝트의 번역 모델",
    "tr.short.gemma": "Gemma 4(어조를 더 잘 살림)",
    "tr.short.hy4": "Hy4 Flash(Fireworks API 경유)",
    "tr.lineGemma": "Gemma 4(어조를 더 잘 살림)로 번역 — 자체 서버, 데이터 보관 없음.",
    "tr.lineHy4": "Hy4 Flash로 번역 — Fireworks API 경유(해당 플랫폼의 데이터 정책이 적용돼요).",
    "tr.lineSwitched": "{date}에 Hy4 Flash에 연결할 수 없게 된 뒤로 Gemma 4(어조를 더 잘 살림)로 번역해요. 그 전의 {n}페이지는 Fireworks API를 거쳐 Hy4 Flash로 번역했어요.",
    "tr.lineSwitchedOneN": "{date}에 Hy4 Flash에 연결할 수 없게 된 뒤로 Gemma 4(어조를 더 잘 살림)로 번역해요. 그 전의 {n}페이지는 Fireworks API를 거쳐 Hy4 Flash로 번역했어요.",
    "tr.lineSwitchedNoDate": "Hy4 Flash에 연결할 수 없게 된 뒤로 Gemma 4(어조를 더 잘 살림)로 번역해요. 그 전의 {n}페이지는 Fireworks API를 거쳐 Hy4 Flash로 번역했어요.",
    "tr.lineSwitchedNoDateOneN": "Hy4 Flash에 연결할 수 없게 된 뒤로 Gemma 4(어조를 더 잘 살림)로 번역해요. 그 전의 {n}페이지는 Fireworks API를 거쳐 Hy4 Flash로 번역했어요.",
    "tr.badge": "Hy4 Flash",
    "tr.downAsk": "지금은 Hy4 Flash에 연결할 수 없어요. 이 프로젝트에 대신 Gemma 4나 내 AI 에이전트를 쓸까요, 아니면 기다릴까요?",
    "tr.downAskNoAgent": "지금은 Hy4 Flash에 연결할 수 없어요. 이 프로젝트에 대신 Gemma 4를 쓸까요, 아니면 기다릴까요?",
    "tr.downUseGemma": "Gemma 4 쓰기",
    "tr.downUseAgent": "내 AI 에이전트 쓰기",
    "tr.downWait": "기다리기",
    "tr.downHint": "고를 때까지 프로젝트는 멈춘 채로 있고, 실패한 시도에는 요금이 들지 않아요. 이어서 하기를 누르면 Hy4 Flash를 다시 시도해요. 그래도 연결할 수 없으면 다시 물어봐요.",
    "tr.downGemmaHint": "이 프로젝트의 나머지와 이후의 모든 재번역은 Gemma 4가 자체 서버에서 번역해요. Hy4 Flash가 이미 번역한 페이지는 그대로예요.",
    "tr.downAgentAsk": "아직 번역되지 않은 {n}페이지를 내 AI 에이전트에게 맡길까요?",
    "tr.downAgentAsk.one": "아직 번역되지 않은 {n}페이지를 내 AI 에이전트에게 맡길까요?",
    "tr.downAgentNone": "모든 페이지가 이미 번역돼서 AI 에이전트에게 맡길 페이지가 없어요. 페이지를 다시 번역하거나 Gemma 4를 고르세요.",
    "tr.switching": "이 프로젝트는 이제 Gemma 4로 계속해요.",
    "tr.switched": "이 프로젝트는 이제 Gemma 4를 써요. 마지막 변경을 다시 해 주세요.",
    "tr.waiting": "프로젝트는 멈춘 채로 있어요. 이어서 하기를 누르면 Hy4 Flash를 다시 시도해요.",
    "err.hy4_down": "일시 중지: 지금은 Hy4 Flash에 연결할 수 없어요. 실패한 시도에는 요금이 들지 않아요.",
    "code.translator_off": "이 서비스에서는 번역 모델을 고를 수 없어요. Gemma 4를 쓰세요.",
    "code.bad_translator": "이 번역 모델은 여기서 쓸 수 없어요. Gemma 4나 Hy4 Flash를 고르세요.",
    "code.not_hy4": "이 프로젝트는 더 이상 Hy4 Flash를 쓰지 않아요.",
    "fault.untranslated": "번역 없음",
    "fault.untranslatedT": "다시 요청해도 Hy4 Flash가 이 대사의 번역을 반환하지 않았어요(내용을 거부했을 수 있어요). 번역을 직접 입력하거나 이 대사를 다시 번역하세요.",
  },
};
function trI18nJoin() {
  if (typeof I18N !== "undefined") for (const l of Object.keys(TR_I18N)) if (I18N[l]) Object.assign(I18N[l], TR_I18N[l]);
}
if (typeof I18N !== "undefined") trI18nJoin(); else if (typeof document !== "undefined") document.addEventListener("DOMContentLoaded", trI18nJoin);
;
// /static/translator.js
// SPDX-License-Identifier: AGPL-3.0-only
// Comic translation app, the hosted service: which model translates a project. Gemma 4 (this app's own
// model on our server, the default) or Hy4 (through the Fireworks API). Only where GET /api/info names
// features.translators {choices, default, rate} (the Worker's switch HY4_TRANSLATOR); the local app and a service
// without the switch show none of it, and every project there is Gemma 4's.
// - New project: the choice next to "Who translates" with the 14-day line, fixed wording;
//   newproject.js adds trFormOptions() to the options ({translator: "hy4"} travels in the clear: the Worker prices by
//   it, the GPU job seals it into the project; nothing is sent for Gemma 4). The default is ⚙ Settings › New projects (the
//   account's settings form.translator; trSetRender / trSetValue, app.js settingsRender / settingsSave).
// - The open project (projects.js mgRenderHead calls trRender): its translator and the 14-day line; after a switch, since
//   when Gemma 4 translates and how many pages Hy4 did before (status tr_hy4, the sealed detail's translator_log).
// - Hy4 cannot be reached (status error_code hy4_down: the GPU job paused the project, deploy/pipeline.py HY4_DOWN):
//   the question "Use Gemma 4 for this project instead, or your own AI agent, or wait?". Use Gemma 4 = ▶ Continue with
//   the sealed {translator: "gemma"} and the same word in the clear (the Worker holds the rest at Gemma's price; a
//   finished or waiting project only records it); My AI agent = a who change of the pages not yet translated (the who
//   feature's consent step, web/who_cloud.js); Wait = nothing is sent, the project stays paused (▶ Continue tries Hy4
//   again; a later failure asks again). Nothing is switched without the person's click.
// Loaded after cloud.js, projects.js, newproject.js and who.js; the page works without this file.
"use strict";
const TR = { pick: "", touched: false, waited: new Set(), busy: false };
const TR_CHOICES = ["gemma", "hy4"];
const trFeat = () => (typeof APP !== "undefined" && typeof inCloud === "function" && inCloud() && APP.info?.features?.translators) || null;
const trChoices = () => { const f = trFeat(); return f && Array.isArray(f.choices) ? f.choices.filter((c) => TR_CHOICES.includes(c)) : []; };
const trOn = () => trChoices().length > 1;
const trOf = (j) => (j?.options?.translator === "hy4" ? "hy4" : "gemma");
const trRate = () => { const r = trFeat()?.rate?.hy4; return Number.isSafeInteger(r) && r >= 0 && r <= 100 ? r : 100; };
// the two names on the buttons (names: never translated)
const TR_NAMES = { gemma: "Gemma 4", hy4: "Hy4 Flash" };
// a line as shown: the names and "word —" kept on one line (no-break spaces; a word joiner where ja / zh write no space
// before the dash), and "50 %" together, so a phone never breaks "Hy4 | Flash" or starts a line with "—" or "%"; the
// words themselves are unchanged
const trNb = (s) => String(s).replace(/Gemma 4/g, "Gemma 4").replace(/Hy4 Flash/g, "Hy4 Flash")
  .replace(/ —/g, " —").replace(/([^\s⁠])—/g, "$1⁠—").replace(/(\d) %/g, "$1 %");
// the two buttons with real radios underneath (one group per name: "tr-pick" at New project, built once with every choice
// and the ones not offered hidden by trFormTexts; "set-tr" in Settings, drawn each time with the offered ones)
const trSegHtml = (name, cur, label, list) => `<div class="tr-seg" role="radiogroup" aria-labelledby="${label}">${list.map((c) =>
  `<label class="tr-opt${c === cur ? " on" : ""}" data-tr="${c}"><input type="radio" name="${name}" value="${c}"${c === cur ? " checked" : ""}><span class="tr-name">${esc(TR_NAMES[c])}</span></label>`).join("")}</div>`;
function trSegMark(box) { box.querySelectorAll(".tr-opt").forEach((l) => l.classList.toggle("on", l.querySelector("input").checked)); }
function trDefault() {
  const usual = APP.settings?.form?.translator;
  return trChoices().includes(usual) ? usual : "gemma";
}

// ---------------------------------------------------------------- the new-project form
function trFormBox() {
  const box = $("#tr-form");
  if (!box) return null;
  const on = trOn();
  box.hidden = !on;
  if (!on) return null;
  if (box.dataset.built !== "1") {
    box.dataset.built = "1";
    // the chosen one's words (#tr-desc) are read out when the choice changes (aria-live); its Fireworks and price lines
    // follow, then the side note while both cost the same (how long a project is kept: the line under the upload box)
    box.innerHTML = `<fieldset class="tr-pick"><legend id="tr-legend"></legend>${trSegHtml("tr-pick", "", "tr-legend", TR_CHOICES)}
      <p class="mg-hint tr-desc" id="tr-desc" aria-live="polite"></p>
      <p class="mg-hint tr-sends" id="tr-sends" hidden></p><p class="mg-hint tr-rate" id="tr-rate" hidden></p>
      <p class="mg-hint tr-same" id="tr-same" hidden></p></fieldset>`;
    box.closest("details")?.addEventListener("toggle", trOutLine);
    box.querySelectorAll('input[name="tr-pick"]').forEach((r) => r.addEventListener("change", () => {
      TR.pick = r.value; TR.touched = true; trFormTexts();
    }));
  }
  return box;
}
function trFormTexts() {
  const box = trFormBox();
  if (!box) return;
  if (!TR.touched || !trChoices().includes(TR.pick)) TR.pick = trDefault();
  $("#tr-legend").textContent = t("tr.legend");
  box.querySelectorAll(".tr-opt").forEach((l) => {
    const c = l.dataset.tr, inp = l.querySelector("input");
    l.hidden = !trChoices().includes(c);
    inp.checked = c === TR.pick;
  });
  trSegMark(box);
  const hy4 = TR.pick === "hy4", rate = trRate();
  const d = trNb(t("tr." + TR.pick));   // only on a change: #tr-desc is aria-live, redraws come every 30 s
  if ($("#tr-desc").textContent !== d) $("#tr-desc").textContent = d;
  $("#tr-sends").textContent = trNb(t("tr.sends")); $("#tr-sends").hidden = !hy4;
  $("#tr-rate").textContent = trNb(t("tr.rate", { pct: rate })); $("#tr-rate").hidden = !hy4 || rate === 100;
  $("#tr-same").textContent = trNb(t("tr.same")); $("#tr-same").hidden = rate !== 100;
  trOutLine();
}
window.trFormTexts = trFormTexts;
// the choice stands in "More for this project": while that is closed and Hy4 Flash is chosen, its name and what goes to
// Fireworks stand under it
function trOutLine() {
  const el = $("#tr-out"), more = $("#tr-form")?.closest("details");
  if (!el) return;
  el.hidden = !(trOn() && TR.pick === "hy4" && more && !more.open);
  el.innerHTML = el.hidden ? "" : `${esc(trNb(t("tr.hy4")))}<br>${esc(trNb(t("tr.sends")))}`;
}
// what the form adds to a new project's options: the choice always where it is shown ("gemma" must win over a Settings
// default of Hy4: the Worker takes the options before the saved form, and keeps only "hy4"); {} where it is not shown
window.trFormOptions = () => {
  if (!trFormBox()) return {};
  return { translator: TR.pick === "hy4" && trChoices().includes("hy4") ? "hy4" : "gemma" };
};
window.trFormReset = () => { TR.touched = false; trFormTexts(); };

// ---------------------------------------------------------------- ⚙ Settings › New projects
window.trSetRender = () => {
  const row = $("#tr-set-row");
  if (!row) return;
  const on = trOn();
  row.hidden = !on;
  if (!on) { row.innerHTML = ""; return; }
  // the same two buttons as New project (a closed picker cut the long names with "…" on a phone); the value is read on
  // Save (trSetValue), a language switch draws the row again from the saved default
  const cur = trDefault();
  row.innerHTML = `<span class="tr-set-label" id="tr-set-label">${esc(t("tr.setLabel"))}</span>${trSegHtml("set-tr", cur, "tr-set-label", trChoices())}`
    + `<p class="hint tr-desc" id="tr-set-desc" aria-live="polite">${esc(trNb(t("tr." + cur)))}</p>`
    + `<div class="hint tr-set-keep">${esc(trNb(t("tr.keep")))}</div>`
    + (trRate() === 100 ? `<div class="hint tr-same">${esc(trNb(t("tr.same")))}</div>` : "");   // (the side note while both cost the same)
  row.querySelectorAll('input[name="set-tr"]').forEach((r) => r.addEventListener("change", () => {
    trSegMark(row); $("#tr-set-desc").textContent = trNb(t("tr." + r.value));
  }));
};
window.trSetValue = () => (trOn() ? $('#tr-set-row input[name="set-tr"]:checked')?.value || null : null);

// ---------------------------------------------------------------- the open project
// an Hy4 project's own small chip under its state in the list (projects.js mgRenderJobs; markup), and " · Hy4 Flash"
// after the state where the state is one line of text (the open project's head, the Now box)
window.trChip = (j) => (trFeat() && trOf(j) === "hy4" ? `<span class="tr-chip">${esc(trNb(t("tr.badge")))}</span>` : "");
window.trBadge = (j) => (trFeat() && trOf(j) === "hy4" ? " · " + trNb(t("tr.badge")) : "");
function trSwitchedAt(j) {
  const log = Array.isArray(j?.translator_log) ? j.translator_log : [];
  const e = [...log].reverse().find((x) => x && x.from === "hy4" && x.to === "gemma" && Number.isFinite(x.t));
  return e ? new Date(e.t * 1000).toISOString() : "";
}
function trLineHtml(j) {
  const n = Math.max(0, Number(j.tr_hy4) || 0);
  let line = "";
  if (trOf(j) === "hy4") line = `${esc(trNb(t("tr.lineHy4")))} ${esc(trNb(t("tr.sends")))}`;
  else if (n > 0) {
    const at = trSwitchedAt(j), fmt = typeof fmtDay === "function" ? fmtDay : (x) => x.slice(0, 10);
    const key = at ? "tr.lineSwitched" : "tr.lineSwitchedNoDate";
    line = esc(trNb(typeof tCount === "function" ? tCount(key, { n, date: at ? fmt(at) : "" }, { n }) : t(key, { n, date: at ? fmt(at) : "" })));
  }
  return `${line ? `<p class="mg-hint tr-line-what">${line}</p>` : ""}<p class="mg-hint tr-line-keep">${esc(trNb(t("tr.keep")))}</p>`;
}
// the question: shown while the project's last task ended with hy4_down and the project still uses Hy4, not
// after Wait for that same failure (a later one asks again: its status has another `updated`), nor for one that does not
// open in this browser (its answer has a price)
const trDownKey = (j) => `${j.id}|${j.updated || 0}|${j.rev || 0}`;
const trIsDown = (j) => !!j && !j.lock && j.error_code === "hy4_down" && trOf(j) === "hy4" && !mgJobActive(j);
const trAgentOn = () => typeof window.cloudWho === "function" && Array.isArray(APP.info?.features?.who?.modes) && APP.info.features.who.modes.includes("agent");
function trDownHtml(j) {
  if (!trIsDown(j) || TR.waited.has(trDownKey(j))) return "";
  const agent = trAgentOn(), ok = agent && (typeof whoAgentState !== "function" || whoAgentState(j.id).state !== "off");
  return `<div class="tr-down" role="alertdialog" aria-labelledby="tr-down-ask" aria-describedby="tr-down-hint">
    <p class="tr-down-ask" id="tr-down-ask"><b>${esc(trNb(t(agent ? "tr.downAsk" : "tr.downAskNoAgent")))}</b></p>
    <div class="tr-down-acts"><button type="button" class="primary sm" data-tr-act="gemma" title="${esc(trNb(t("tr.downGemmaHint")))}">${esc(trNb(t("tr.downUseGemma")))}</button>`
    + (agent ? `<button type="button" class="ghost sm${ok ? "" : " dim"}" data-tr-act="agent"${ok ? "" : ` aria-disabled="true" title="${esc(t("who.dimAgent"))}"`}>${esc(t("tr.downUseAgent"))}</button>` : "")
    + `<button type="button" class="ghost sm" data-tr-act="wait">${esc(t("tr.downWait"))}</button></div>
    <p class="mg-hint" id="tr-down-hint">${esc(trNb(t("tr.downHint")))}</p></div>`;
}
function trRender() {
  const box = $("#tr-box"), j = typeof MG !== "undefined" ? MG.job : null;
  if (!box) return;
  const src = $("#mg-src-tr"), own = j && trFeat() && trOf(j) !== "hy4" && !(Number(j.tr_hy4) > 0);   // (Gemma 4 alone: behind "Source")
  if (src) { src.hidden = !own; src.textContent = own ? trNb(t("tr.lineGemma")) : ""; }
  if (!j || !trFeat()) { box.hidden = true; box.innerHTML = ""; delete box.dataset.html; return; }
  const html = trDownHtml(j) + trLineHtml(j);
  if (box.dataset.html !== html) {
    box.dataset.html = html;
    const f = document.activeElement, act = box.contains(f) ? f.getAttribute("data-tr-act") : null;
    box.innerHTML = html;
    box.querySelectorAll("[data-tr-act]").forEach((b) => b.addEventListener("click", () => trAct(b.dataset.trAct, b)));
    if (act) box.querySelector(`[data-tr-act="${act}"]`)?.focus({ preventScroll: true });
  }
  box.hidden = false;
}
window.trRender = trRender;
async function trAfter(id) { await mgLoad(); await mgOpen(id, true); }
const trErr = (e) => { if (!e?.stale && !e?.cancelled) toast(() => (typeof cryptText === "function" && e instanceof (window.WTCrypto?.CryptError || Error) ? cryptText(e) : e.message), true, 9000); };
async function trAct(act, b) {
  const j = MG.job;
  if (!j || TR.busy || !trIsDown(j)) return;
  if (act === "wait") { TR.waited.add(trDownKey(j)); toast(tLater(t, "tr.waiting"), false, 6000); trRender(); return; }
  if (act === "agent") {
    if (b?.getAttribute("aria-disabled") === "true") { toast(tLater(t, "who.dimAgent"), true, 6000); return; }
    const pages = {};
    for (const p of j.pages || []) if (!p.hidden && !(p.done && (p.who || "app") === "app") && p.who !== "agent") pages[p.name] = "agent";
    const n = Object.keys(pages).length;
    if (!n) { toast(tLater(t, "tr.downAgentNone"), true, 8000); return; }
    let ask = tn("tr.downAgentAsk", n);
    const counts = { app: 0, agent: 0, me: 0 };
    for (const p of j.pages || []) if (!p.hidden) counts[pages[p.name] || (["agent", "me"].includes(p.who) ? p.who : "app")]++;
    const price = typeof window.whoPrice === "function" ? String(window.whoPrice(counts, j) || "") : "";
    if (price) ask += "\n\n" + price;
    if (!confirm(ask)) return;
    TR.busy = true;
    try { await window.cloudWho(j.id, "who", { pages }); toast(tLater(tn, "who.saved", n), false, 6000); await trAfter(j.id); }
    catch (e) { trErr(e); }
    finally { TR.busy = false; }
    return;
  }
  if (act !== "gemma") return;
  // the box rule (web/box_cloud.js): the switch holds the view's next_switch (confirmed boxes keep their quoted rate);
  // asked first with its numbers, and exactly those are sent (`next`), not the view's of a later moment
  const asked = typeof window.boxSwitchAsk === "function" ? window.boxSwitchAsk(j) : true;
  if (asked === false) return;   // Cancel: nothing sent
  TR.busy = true;
  const atRest = j.state === "done" || j.state === "awaiting";
  try {
    // the sealed field for the GPU job, the same word in the clear for the Worker (its price, the project's options)
    await cloudTask(j.id, "resume", { translator: "gemma" }, null, { translator: "gemma", ...(asked && typeof asked === "object" ? { next: asked } : {}) });
    toast(tLater(t, atRest ? "tr.switched" : "tr.switching"), false, 7000);
    await trAfter(j.id);
  } catch (e) { trErr(e); }
  finally { TR.busy = false; }
}
;
// /static/box_cloud_i18n.js
// SPDX-License-Identifier: AGPL-3.0-only
// The words of the box rule on the hosted service (web/box_cloud.js; the Worker's BOX_BILLING, CONTRACT §5.2 "The box
// rule"): the reading's price at New project, the quote and its confirm, ▶ Continue's hold, a paid edit's price, the
// limit ("don't ask up to N credits"), the account in credits and the Worker's codes about them. English, Japanese and
// Korean here; the other twelve languages are in the packs (web/i18n/<code>.js, table BOX_I18N). They join the page's
// dictionary (web/i18n.js I18N) like web/who_cloud_i18n.js. `.one` = the form for the number 1 of the count the text
// names (tn). Wording rules (deploy/PRIVACY_DESIGN.md §7b): Willtoon translates comics, it never makes them; "project",
// never "chapter".
"use strict";
const BOX_I18N = {
  en: {
    "box.startRead": "Reading: {pages} pages × {read} credits = {credits} credits",
    "box.startRead.one": "Reading: {pages} page × {read} credits = {credits} credits",
    "box.startNote": "After the reading you see the price of the translation (about {est} credits for a typical page). You can stop there: then you pay only for the reading.",
    "box.startNoteLimit": "The translation costs about {est} credits for a typical page. If your limit is not enough, you see the price first and can stop there: then you pay only for the reading.",
    "box.startNoRefund": "Once the project starts, the credits it uses are excluded from withdrawal and refunds. Failed pages are not charged.",
    "box.startMost": "You never pay more than the price you agree to.",
    "box.readGo": "Read my pages · {credits} credits",
    "box.readGo.one": "Read my pages · {credits} credit",
    "box.startShort": "You have {available} credits: enough to read and translate about {fit} pages.",
    "box.startShort.one": "You have {available} credits: enough to read and translate about {fit} page.",
    "box.quoteTitle": "The price of the translation",
    "box.quoteWaits": "Waiting for your OK on the price",
    "box.quoteSoFar": "Paid so far for this project: {credits} credits",
    "box.quoteSoFar.one": "Paid so far for this project: {credits} credit",
    "box.quoteColCredits": "Credits",
    "box.quoteLineText": "{boxes} text boxes to translate and letter",
    "box.quoteLineText.one": "{boxes} text box to translate and letter",
    "box.quoteLineTextPct": "{boxes} text boxes to translate and letter, at the Hy4 Flash rate ({pct} %)",
    "box.quoteLineTextPct.one": "{boxes} text box to translate and letter, at the Hy4 Flash rate ({pct} %)",
    "box.quoteLineArt": "{signs} texts with no balloon found around them, to translate and letter on the picture, each counted as {art} text boxes",
    "box.quoteLineArt.one": "{signs} text with no balloon found around it, to translate and letter on the picture, counted as {art} text boxes",
    "box.quoteLineArtPct": "{signs} texts with no balloon found around them, to translate and letter on the picture, each counted as {art} text boxes, at the Hy4 Flash rate ({pct} %)",
    "box.quoteLineArtPct.one": "{signs} text with no balloon found around it, to translate and letter on the picture, counted as {art} text boxes, at the Hy4 Flash rate ({pct} %)",
    "box.quoteLineArtSame": "{signs} texts with no balloon found around them, to translate and letter on the picture",
    "box.quoteLineArtSame.one": "{signs} text with no balloon found around it, to translate and letter on the picture",
    "box.quoteLineArtSamePct": "{signs} texts with no balloon found around them, to translate and letter on the picture, at the Hy4 Flash rate ({pct} %)",
    "box.quoteLineArtSamePct.one": "{signs} text with no balloon found around it, to translate and letter on the picture, at the Hy4 Flash rate ({pct} %)",
    "box.quoteLineRead": "Reading {pages} more pages",
    "box.quoteLineRead.one": "Reading {pages} more page",
    "box.quoteLineReadPct": "Reading {pages} more pages, at the Hy4 Flash rate ({pct} %)",
    "box.quoteLineReadPct.one": "Reading {pages} more page, at the Hy4 Flash rate ({pct} %)",
    "box.quoteLineBack": "Reading again {pages} pages that failed earlier (charged only once they are lettered)",
    "box.quoteLineBack.one": "Reading again {pages} page that failed earlier (charged only once it is lettered)",
    "box.quoteRounded": "Lines are in whole credits. The project's price is rounded up once, so a line can differ from its exact price by less than 1 credit.",
    "box.oldBought": "This project was started in an earlier month, so this month's free credits do not apply to it: it uses bought credits.",
    "box.monthReset": "A new month starts on {when} (your time): your free credits go back to the monthly amount, and projects started from then on count to the new month.",
    "box.monthResetSale": "A new month starts on {when} (your time): you get new free credits then, for projects started from then on. Work on this project after that uses bought credits.",
    "box.quoteTotal": "At most {credits} credits",
    "box.quoteTotal.one": "At most {credits} credit",
    "box.quoteBalance": "You have {available} credits; at least {left} remain after this.",
    "box.quoteUpper": "This is the most it can cost. Text left as drawn costs nothing, and what is not used comes back by itself.",
    "box.quoteFree": "Pages that fail on our side are free.",
    "box.quoteNoRefund": "Translated text boxes can't be refunded. Hide the pages you don't want translated now.",
    "box.quoteGo": "Translate · {credits} credits",
    "box.quoteGo.one": "Translate · {credits} credit",
    "box.quoteLater": "Not now",
    "box.quotePerPage": "Per page",
    "box.quoteShort": "You need {short} more credits.",
    "box.quoteShort.one": "You need {short} more credit.",
    "box.quoteBuy": "Buy credits",
    "box.quoteHideHint": "Hide pages to make the price smaller.",
    "box.quoteBanner": "Read, waiting for your OK: at most {credits} credits for {boxes} text boxes.",
    "box.quoteBanner.one": "Read, waiting for your OK: at most {credits} credits for {boxes} text box.",
    "box.cardFinal": "Final: {credits} credits · {back} returned",
    "box.cardFailedBack": "The reading of {pages} failed pages has been given back. It is charged again only if they are lettered later, or if you stop a run before they are lettered.",
    "box.cardFailedBack.one": "The reading of {pages} failed page has been given back. It is charged again only if the page is lettered later, or if you stop a run before it is lettered.",
    "box.continueGo": "▶ Continue · {credits} credits",
    "box.continueGo.one": "▶ Continue · {credits} credit",
    "code.quote_needed": "This project is waiting for your OK on the price.",
    "code.quote_changed": "The project has changed since you saw the price. Here is the new one.",
    "code.no_quote": "This project is not waiting for your OK.",
    "box.editBeforeQuote": "This page is not translated yet. Please OK the price first.",
    "code.not_enough_credits": "This needs {credits} credits and you have {available}.",
    "box.continueNeedsCredits": "This project was started last month, so this month's free credits do not cover the rest. Continuing it needs bought credits.",
    "acct.credits": "{credits} credits",
    "acct.credits.one": "{credits} credit",
    "acct.freeMonth": "Free this month: {left} of {free}",
    "acct.heldCredits": "{credits} credits reserved for running projects",
    "acct.heldCredits.one": "{credits} credit reserved for running projects",
    "acct.histProject": "Pages read: {pages} · text boxes: {boxes} · quote: {quote} · final: {final} ({free} free + {paid} bought)",
    "acct.histHeld": "Reserved: {credits}",
    "acct.histBack": "Returned: {credits}",
    "box.startReadUpTo": "Reading: up to {pages} pages × {read} credits = at most {credits} credits",
    "box.startReadUpTo.one": "Reading: up to {pages} page × {read} credits = at most {credits} credits",
    "box.continueGoUpTo": "▶ Continue · up to {credits} credits (reads up to {pages} pages)",
    "box.continueGoUpTo.one": "▶ Continue · up to {credits} credits (reads up to {pages} page)",
    "box.continueGoUpToShort": "▶ Continue · max {credits}",
    "box.limitLabel": "Translate without asking if a project's text boxes cost at most this many credits",
    "box.limitHint": "0 = always ask (the default). When the text boxes cost more, you see the price first.",
    "box.limitOnce": "The limit is used once for each new project, when it starts. Every later run shows its price first.",
    "box.limitSaved": "Saved. From now on, a new project is translated without asking when its text boxes cost at most {credits} credits and your credits cover them.",
    "box.limitSaved.one": "Saved. From now on, a new project is translated without asking when its text boxes cost at most {credits} credit and your credits cover them.",
    "box.limitSavedOff": "Saved. You will see the price before every translation.",
    "box.startLimit": "Your limit: up to {credits} more credits are reserved for the text boxes. If that is enough, the translation goes on without asking. What is not used comes back.",
    "box.startLimit.one": "Your limit: up to {credits} more credit is reserved for the text boxes. If that is enough, the translation goes on without asking. What is not used comes back.",
    "box.startAuto": "{credits} credits are reserved for the text boxes. What is not used comes back.",
    "box.startAuto.one": "{credits} credit is reserved for the text boxes. What is not used comes back.",
    "box.quoteWillAsk": "Your credits do not cover your limit this time: you will see the price after the reading.",
    "box.startUpToNote": "We can't see the page count of this file before the reading. So credits for as many pages as you can pay for are reserved first, and your limit gets what is left. What is not used comes back.",
    "code.credits_held": "{held} credits are reserved for projects that are running. What they don't use comes back when they are done. Please try again then.",
    "code.credits_held.one": "{held} credit is reserved for projects that are running. What they don't use comes back when they are done. Please try again then.",
    "code.hold_changed": "The price changed since it was shown. Here is the new one.",
    "box.holdChanged": "This has changed since you saw it. Going on now reserves {credits} credits (not paid yet). Go on?",
    "box.holdChanged.one": "This has changed since you saw it. Going on now reserves {credits} credit (not paid yet). Go on?",
    "box.holdChangedUpTo": "This has changed since you saw it. Going on now reads up to {pages} pages and reserves at most {credits} credits (not paid yet). Go on?",
    "box.holdChangedUpTo.one": "This has changed since you saw it. Going on now reads up to {pages} page and reserves at most {credits} credits (not paid yet). Go on?",
    "box.applyPaid": "Apply · {credits} credits",
    "box.applyPaid.one": "Apply · {credits} credit",
    "box.addPaid": "+ Text box · {credits} credits",
    "box.addPaid.one": "+ Text box · {credits} credit",
    "box.addPaidShort": "+ Text box · {credits} credits",
    "box.addPaidShort.one": "+ Text box · {credits} credit",
    "box.editPaid": "This adds {boxes} text boxes beyond the confirmed ones and the {free} you can add for free (credits: {credits}).",
    "box.editPaid.one": "This adds {boxes} text box beyond the confirmed ones and the {free} you can add for free (credits: {credits}).",
    "box.addedToday": "Today's free text boxes for projects opened from a .willtoon file are used up. This adds {boxes} text boxes (credits: {credits}).",
    "box.addedToday.one": "Today's free text boxes for projects opened from a .willtoon file are used up. This adds {boxes} text box (credits: {credits}).",
    "box.editPriceChanged": "The price of this change is now {credits} credits.",
    "box.editPriceChanged.one": "The price of this change is now {credits} credit.",
    "acct.available": "{credits} credits you can use now",
    "acct.available.one": "{credits} credit you can use now",
    "acct.bought": "Bought credits: {credits}",
    "acct.freeBack": "Your free credits go back to {free} on {date}.",
    "acct.freeBack.one": "Your free credits go back to {free} on {date}.",
    "acct.buyNote": "Credits arrive right after payment. They work only in Willtoon and can't be passed on or paid out. Payment is handled by our reseller, Polar (the merchant of record).",
    "acct.noneLeft": "You have no credits left.",
    "acct.buyOr": "Buy credits below, or add fewer pages.",
    "acct.buyOrHide": "Buy credits below, or hide some pages.",
    "acct.buySoon": "Buying credits is not open yet.",
    "acct.expLine": "{n} bought credits expire on {date}. Use them before then, or have them refunded below.",
    "acct.expLine.one": "{n} bought credit expires on {date}. Use it before then, or have it refunded below.",
    "acct.expLineToday": "{n} bought credits expire today ({date}). Use them, or have them refunded below.",
    "acct.expLineToday.one": "{n} bought credit expires today ({date}). Use it, or have it refunded below.",
    "box.switchHold": "Gemma 4 translates the rest of this project. Going on reserves {credits} credits (not paid yet). Text boxes you already said OK to keep their price. If more text boxes come, you see their price first. Go on?",
    "box.switchHold.one": "Gemma 4 translates the rest of this project. Going on reserves {credits} credit (not paid yet). Text boxes you already said OK to keep their price. If more text boxes come, you see their price first. Go on?",
    "box.switchHoldUpTo": "Gemma 4 translates the rest of this project. Going on reads up to {pages} pages and reserves at most {credits} credits (not paid yet). Text boxes you already said OK to keep their price. If more text boxes come, you see their price first. Go on?",
    "box.switchHoldUpTo.one": "Gemma 4 translates the rest of this project. Going on reads up to {pages} page and reserves at most {credits} credits (not paid yet). Text boxes you already said OK to keep their price. If more text boxes come, you see their price first. Go on?",
    // pricing v2 (a project whose price list has a fixed setup per project)
    "box.priceLineV2": "{read} credits a page · {box} a text box · + {setup} fixed setup per project",
    "box.startReadV2": "Reading: {pages} pages × {read} + {setup} fixed setup = {credits} credits",
    "box.startReadV2.one": "Reading: {pages} page × {read} + {setup} fixed setup = {credits} credits",
    "box.startReadUpToV2": "Reading: up to {pages} pages × {read} + {setup} fixed setup = at most {credits} credits",
    "box.startReadUpToV2.one": "Reading: up to {pages} page × {read} + {setup} fixed setup = at most {credits} credits",
    "box.quoteLineSetup": "Fixed setup per project",
    "box.quoteLineSetupAgain": "Fixed setup of a further run on this project",
    "box.fixPages": "{pages} pages × {read}",
    "box.fixPages.one": "{pages} page × {read}",
    "box.fixBoxes": "{boxes} text boxes × {box}",
    "box.fixBoxes.one": "{boxes} text box × {box}",
    "box.fixSetup": "{fix} fixed setup",
    "box.fixLine": "This fix: {parts} = {credits} credits",
    "box.fixLine.one": "This fix: {parts} = {credits} credit",
    "box.fixLetter": "This lettering run: {parts} = {credits} credits, besides the pages and text boxes it letters for the first time.",
    "box.fixLetter.one": "This lettering run: {parts} = {credits} credit, besides the pages and text boxes it letters for the first time.",
    "box.fixGo": "Pages that are not lettered again are not charged. Go on?",
    "box.fixGoAll": "In all: at most {credits} credits. Pages that are not lettered again are not charged. Go on?",
    "box.fixGoAll.one": "In all: at most {credits} credit. Pages that are not lettered again are not charged. Go on?",
    "app.moreFirst": "Anything else to change? Every start costs {fix} credits for setup. Make all your changes first, then start once and pay it only once.",
    "app.moreFirstBack": "Keep editing",
    "app.moreFirstGo": "Start",
  },
  ja: {
    "box.startRead": "読み取り：{pages}ページ × {read}クレジット = {credits}クレジット",
    "box.startRead.one": "読み取り：{pages}ページ × {read}クレジット = {credits}クレジット",
    "box.startNote": "読み取りのあとに翻訳の料金を表示します（ふつうのページで約{est}クレジット）。そこでやめても大丈夫です。その場合にかかるのは読み取りの分だけです。",
    "box.startNoteLimit": "翻訳の料金は、ふつうのページで約{est}クレジットです。上限が足りないときは、先に料金を表示します。そこでやめても大丈夫です。その場合にかかるのは読み取りの分だけです。",
    "box.startNoRefund": "開始すると、このプロジェクトで使われたクレジットは撤回・返金の対象外です。失敗したページは課金されません。",
    "box.startMost": "同意した金額より多く請求されることはありません。",
    "box.readGo": "ページを読み取る · {credits}クレジット",
    "box.readGo.one": "ページを読み取る · {credits}クレジット",
    "box.startShort": "残り{available}クレジット：約{fit}ページを読み取って翻訳できる分です。",
    "box.startShort.one": "残り{available}クレジット：約{fit}ページを読み取って翻訳できる分です。",
    "box.quoteTitle": "翻訳の料金",
    "box.quoteWaits": "料金の確認待ち",
    "box.quoteSoFar": "このプロジェクトでこれまでに使った分：{credits}クレジット",
    "box.quoteSoFar.one": "このプロジェクトでこれまでに使った分：{credits}クレジット",
    "box.quoteColCredits": "クレジット",
    "box.quoteLineText": "翻訳して写植するテキスト枠 {boxes}個",
    "box.quoteLineText.one": "翻訳して写植するテキスト枠 {boxes}個",
    "box.quoteLineTextPct": "翻訳して写植するテキスト枠 {boxes}個・Hy4 Flash料金（{pct}%）",
    "box.quoteLineTextPct.one": "翻訳して写植するテキスト枠 {boxes}個・Hy4 Flash料金（{pct}%）",
    "box.quoteLineArt": "吹き出しが見つからなかった文字 {signs}個（翻訳して絵に直接写植・1個をテキスト枠{art}個として計算）",
    "box.quoteLineArt.one": "吹き出しが見つからなかった文字 {signs}個（翻訳して絵に直接写植・1個をテキスト枠{art}個として計算）",
    "box.quoteLineArtPct": "吹き出しが見つからなかった文字 {signs}個（翻訳して絵に直接写植・1個をテキスト枠{art}個として計算）・Hy4 Flash料金（{pct}%）",
    "box.quoteLineArtPct.one": "吹き出しが見つからなかった文字 {signs}個（翻訳して絵に直接写植・1個をテキスト枠{art}個として計算）・Hy4 Flash料金（{pct}%）",
    "box.quoteLineArtSame": "吹き出しが見つからなかった文字 {signs}個（翻訳して絵に直接写植）",
    "box.quoteLineArtSame.one": "吹き出しが見つからなかった文字 {signs}個（翻訳して絵に直接写植）",
    "box.quoteLineArtSamePct": "吹き出しが見つからなかった文字 {signs}個（翻訳して絵に直接写植）・Hy4 Flash料金（{pct}%）",
    "box.quoteLineArtSamePct.one": "吹き出しが見つからなかった文字 {signs}個（翻訳して絵に直接写植）・Hy4 Flash料金（{pct}%）",
    "box.quoteLineRead": "追加で{pages}ページの読み取り",
    "box.quoteLineRead.one": "追加で{pages}ページの読み取り",
    "box.quoteLineReadPct": "追加で{pages}ページの読み取り・Hy4 Flash料金（{pct}%）",
    "box.quoteLineReadPct.one": "追加で{pages}ページの読み取り・Hy4 Flash料金（{pct}%）",
    "box.quoteLineBack": "以前失敗した{pages}ページの読み直し（写植されたときにだけ課金）",
    "box.quoteLineBack.one": "以前失敗した{pages}ページの読み直し（写植されたときにだけ課金）",
    "box.quoteRounded": "各行は整数のクレジットで表示します。プロジェクトの料金は1回だけ切り上げるため、各行は正確な料金と1クレジット未満の差が出ることがあります。",
    "box.oldBought": "このプロジェクトは前の月に始めたため、今月の無料クレジットは使えません。購入したクレジットを使います。",
    "box.monthReset": "新しい月は{when}（現地時間）に始まります。そのとき無料クレジットは毎月の付与分に戻り、それ以降に始めたプロジェクトは新しい月の分になります。",
    "box.monthResetSale": "新しい月は{when}（現地時間）に始まります。そのとき新しい無料クレジットが付与され、それ以降に始めたプロジェクトに使えます。このプロジェクトのその後の作業には、購入したクレジットが使われます。",
    "box.quoteTotal": "最大{credits}クレジット",
    "box.quoteTotal.one": "最大{credits}クレジット",
    "box.quoteBalance": "残り{available}クレジット。このあとも少なくとも{left}クレジット残ります。",
    "box.quoteUpper": "これより高くなることはありません。原画のまま残す文字は無料で、使わなかった分は自動で戻ります。",
    "box.quoteFree": "当社側の不具合で失敗したページは無料です。",
    "box.quoteNoRefund": "翻訳したテキスト枠は返金できません。今は翻訳しないページを非表示にしてください。",
    "box.quoteGo": "翻訳する · {credits}クレジット",
    "box.quoteGo.one": "翻訳する · {credits}クレジット",
    "box.quoteLater": "今はしない",
    "box.quotePerPage": "ページごと",
    "box.quoteShort": "あと{short}クレジット必要です。",
    "box.quoteShort.one": "あと{short}クレジット必要です。",
    "box.quoteBuy": "クレジットを購入",
    "box.quoteHideHint": "ページを非表示にすると料金が下がります。",
    "box.quoteBanner": "読み取り済み・確認待ち：テキスト枠{boxes}個の翻訳で最大{credits}クレジット。",
    "box.quoteBanner.one": "読み取り済み・確認待ち：テキスト枠{boxes}個の翻訳で最大{credits}クレジット。",
    "box.cardFinal": "確定：{credits}クレジット · {back}クレジット返却",
    "box.cardFailedBack": "失敗した{pages}ページの読み取り分は戻しました。あとで写植されたとき、または写植の前に実行を止めたときにだけ、再び課金されます。",
    "box.cardFailedBack.one": "失敗した{pages}ページの読み取り分は戻しました。あとで写植されたとき、または写植の前に実行を止めたときにだけ、再び課金されます。",
    "box.continueGo": "▶ 再開 · {credits}クレジット",
    "box.continueGo.one": "▶ 再開 · {credits}クレジット",
    "code.quote_needed": "このプロジェクトは料金の確認を待っています。",
    "code.quote_changed": "料金を表示したあとにプロジェクトが変わりました。新しい料金はこちらです。",
    "code.no_quote": "このプロジェクトには確認する料金がありません。",
    "box.editBeforeQuote": "このページはまだ翻訳されていません。先に料金を確認してください。",
    "code.not_enough_credits": "{credits}クレジット必要ですが、残りは{available}クレジットです。",
    "box.continueNeedsCredits": "先月に始めたプロジェクトなので、今月の無料クレジットは残りに使えません。再開するには購入したクレジットが必要です。",
    "acct.credits": "{credits}クレジット",
    "acct.credits.one": "{credits}クレジット",
    "acct.freeMonth": "今月の無料分：{free}のうち残り{left}",
    "acct.heldCredits": "実行中のプロジェクトのために{credits}クレジットを確保中",
    "acct.heldCredits.one": "実行中のプロジェクトのために{credits}クレジットを確保中",
    "acct.histProject": "読み取りページ：{pages} · テキスト枠：{boxes} · 見積もり：{quote} · 確定：{final}（無料{free} + 購入{paid}）",
    "acct.histHeld": "確保：{credits}",
    "acct.histBack": "返却：{credits}",
    "box.startReadUpTo": "読み取り：最大{pages}ページ × {read}クレジット = 最大{credits}クレジット",
    "box.startReadUpTo.one": "読み取り：最大{pages}ページ × {read}クレジット = 最大{credits}クレジット",
    "box.continueGoUpTo": "▶ 再開 · 最大{credits}クレジット（最大{pages}ページを読み取り）",
    "box.continueGoUpTo.one": "▶ 再開 · 最大{credits}クレジット（最大{pages}ページを読み取り）",
    "box.continueGoUpToShort": "▶ 再開 · 最大{credits}クレジット",
    "box.limitLabel": "テキスト枠の料金がこのクレジット数以下なら、確認せずに翻訳する",
    "box.limitHint": "0 = 毎回確認する（初期設定）。テキスト枠の料金がこれを超えるときは、先に料金が表示されます。",
    "box.limitOnce": "上限は新しいプロジェクトを開始するときに1回だけ使われます。その後の実行では毎回先に料金が表示されます。",
    "box.limitSaved": "保存しました。これから始めるプロジェクトは、テキスト枠の料金が{credits}クレジット以下で、クレジットが足りていれば、確認せずに翻訳します。",
    "box.limitSaved.one": "保存しました。これから始めるプロジェクトは、テキスト枠の料金が{credits}クレジット以下で、クレジットが足りていれば、確認せずに翻訳します。",
    "box.limitSavedOff": "保存しました。翻訳の前に毎回料金が表示されます。",
    "box.startLimit": "上限：テキスト枠のために最大{credits}クレジットを追加で確保します。料金がその範囲内なら、確認せずに翻訳を続けます。使わなかった分は戻ります。",
    "box.startLimit.one": "上限：テキスト枠のために最大{credits}クレジットを追加で確保します。料金がその範囲内なら、確認せずに翻訳を続けます。使わなかった分は戻ります。",
    "box.startAuto": "テキスト枠のために{credits}クレジットを確保しました。使わなかった分は戻ります。",
    "box.startAuto.one": "テキスト枠のために{credits}クレジットを確保しました。使わなかった分は戻ります。",
    "box.quoteWillAsk": "今回はクレジットが上限に足りないため、読み取りのあとに料金が表示されます。",
    "box.startUpToNote": "このファイルは、読み取りの前にページ数がわかりません。そのため、クレジットで払える限りのページ分を先に確保し、残りを上限に回します。使わなかった分は戻ります。",
    "code.credits_held": "実行中のプロジェクトのために{held}クレジットが確保されています。使われなかった分はプロジェクトが終わると戻るので、そのあとでもう一度お試しください。",
    "code.credits_held.one": "実行中のプロジェクトのために{held}クレジットが確保されています。使われなかった分はプロジェクトが終わると戻るので、そのあとでもう一度お試しください。",
    "code.hold_changed": "表示したあとに料金が変わりました。新しい料金はこちらです。",
    "box.holdChanged": "表示したときから内容が変わりました。続けると{credits}クレジットを確保します（まだ課金されません）。続けますか？",
    "box.holdChanged.one": "表示したときから内容が変わりました。続けると{credits}クレジットを確保します（まだ課金されません）。続けますか？",
    "box.holdChangedUpTo": "表示したときから内容が変わりました。続けると最大{pages}ページを読み取り、最大{credits}クレジットを確保します（まだ課金されません）。続けますか？",
    "box.holdChangedUpTo.one": "表示したときから内容が変わりました。続けると最大{pages}ページを読み取り、最大{credits}クレジットを確保します（まだ課金されません）。続けますか？",
    "box.applyPaid": "反映 · {credits}クレジット",
    "box.applyPaid.one": "反映 · {credits}クレジット",
    "box.addPaid": "+ テキスト枠 · {credits}クレジット",
    "box.addPaid.one": "+ テキスト枠 · {credits}クレジット",
    "box.addPaidShort": "+ テキスト枠 · {credits}クレジット",
    "box.addPaidShort.one": "+ テキスト枠 · {credits}クレジット",
    "box.editPaid": "確認済みの枠と無料で追加できる{free}個を超えて、テキスト枠が{boxes}個増えます（{credits}クレジット）。",
    "box.editPaid.one": "確認済みの枠と無料で追加できる{free}個を超えて、テキスト枠が{boxes}個増えます（{credits}クレジット）。",
    "box.addedToday": ".willtoon ファイルから開いたプロジェクトで本日無料で追加できるテキスト枠は使い切りました。テキスト枠が{boxes}個増えます（{credits}クレジット）。",
    "box.addedToday.one": ".willtoon ファイルから開いたプロジェクトで本日無料で追加できるテキスト枠は使い切りました。テキスト枠が{boxes}個増えます（{credits}クレジット）。",
    "box.editPriceChanged": "この変更の料金は{credits}クレジットになりました。",
    "box.editPriceChanged.one": "この変更の料金は{credits}クレジットになりました。",
    "acct.available": "{credits}クレジットを今使えます",
    "acct.available.one": "{credits}クレジットを今使えます",
    "acct.bought": "購入したクレジット：{credits}",
    "acct.freeBack": "{date}に無料クレジットが{free}クレジットに戻ります。",
    "acct.freeBack.one": "{date}に無料クレジットが{free}クレジットに戻ります。",
    "acct.buyNote": "クレジットはお支払い後すぐに届きます。使えるのはWilltoonだけで、譲渡や換金はできません。決済は当社の販売代理店 Polar（マーチャント・オブ・レコード）が行います。",
    "acct.noneLeft": "クレジットが残っていません。",
    "acct.buyOr": "下でクレジットを購入するか、ページ数を減らしてください。",
    "acct.buyOrHide": "下でクレジットを購入するか、一部のページを非表示にしてください。",
    "acct.buySoon": "クレジットの購入は、まだご利用いただけません。",
    "acct.expLine": "購入したクレジットのうち{n}クレジットが{date}に失効します。それまでに使うか、下から返金を受けてください。",
    "acct.expLine.one": "購入したクレジットのうち{n}クレジットが{date}に失効します。それまでに使うか、下から返金を受けてください。",
    "acct.expLineToday": "購入したクレジットのうち{n}クレジットが今日（{date}）失効します。使うか、下から返金を受けてください。",
    "acct.expLineToday.one": "購入したクレジットのうち{n}クレジットが今日（{date}）失効します。使うか、下から返金を受けてください。",
    "box.switchHold": "このプロジェクトの残りはGemma 4が翻訳します。続けると{credits}クレジットを確保します（まだ課金されません）。確認済みのテキスト枠の料金は変わりません。テキスト枠が増えた場合は、先に料金を表示します。続けますか？",
    "box.switchHold.one": "このプロジェクトの残りはGemma 4が翻訳します。続けると{credits}クレジットを確保します（まだ課金されません）。確認済みのテキスト枠の料金は変わりません。テキスト枠が増えた場合は、先に料金を表示します。続けますか？",
    "box.switchHoldUpTo": "このプロジェクトの残りはGemma 4が翻訳します。続けると最大{pages}ページを読み取り、最大{credits}クレジットを確保します（まだ課金されません）。確認済みのテキスト枠の料金は変わりません。テキスト枠が増えた場合は、先に料金を表示します。続けますか？",
    "box.switchHoldUpTo.one": "このプロジェクトの残りはGemma 4が翻訳します。続けると最大{pages}ページを読み取り、最大{credits}クレジットを確保します（まだ課金されません）。確認済みのテキスト枠の料金は変わりません。テキスト枠が増えた場合は、先に料金を表示します。続けますか？",
    // pricing v2 (a fixed setup per project, fixes of lettered pages)
    "box.priceLineV2": "1ページ{read}クレジット · テキスト枠1個{box}クレジット · + プロジェクトごとに固定セットアップ{setup}クレジット",
    "box.startReadV2": "読み取り：{pages}ページ × {read} + 固定セットアップ{setup} = {credits}クレジット",
    "box.startReadV2.one": "読み取り：{pages}ページ × {read} + 固定セットアップ{setup} = {credits}クレジット",
    "box.startReadUpToV2": "読み取り：最大{pages}ページ × {read} + 固定セットアップ{setup} = 最大{credits}クレジット",
    "box.startReadUpToV2.one": "読み取り：最大{pages}ページ × {read} + 固定セットアップ{setup} = 最大{credits}クレジット",
    "box.quoteLineSetup": "プロジェクトごとの固定セットアップ",
    "box.quoteLineSetupAgain": "このプロジェクトの追加実行の固定セットアップ",
    "box.fixPages": "{pages}ページ × {read}",
    "box.fixPages.one": "{pages}ページ × {read}",
    "box.fixBoxes": "テキスト枠{boxes}個 × {box}",
    "box.fixBoxes.one": "テキスト枠{boxes}個 × {box}",
    "box.fixSetup": "固定セットアップ{fix}",
    "box.fixLine": "この修正：{parts} = {credits}クレジット",
    "box.fixLine.one": "この修正：{parts} = {credits}クレジット",
    "box.fixLetter": "この写植：{parts} = {credits}クレジット（初めて写植するページとテキスト枠の分とは別です）。",
    "box.fixLetter.one": "この写植：{parts} = {credits}クレジット（初めて写植するページとテキスト枠の分とは別です）。",
    "box.fixGo": "写植し直さないページには課金されません。続けますか？",
    "box.fixGoAll": "合計：最大{credits}クレジット。写植し直さないページには課金されません。続けますか？",
    "box.fixGoAll.one": "合計：最大{credits}クレジット。写植し直さないページには課金されません。続けますか？",
    "app.moreFirst": "ほかに直すところはありますか？開始するたびに準備費として{fix}クレジットかかります。変更をすべて済ませてから一度に開始すれば、1回だけの支払いで済みます。",
    "app.moreFirstBack": "編集を続ける",
    "app.moreFirstGo": "開始",
  },
  ko: {
    "box.startRead": "읽기: {pages}페이지 × {read}크레딧 = {credits}크레딧",
    "box.startRead.one": "읽기: {pages}페이지 × {read}크레딧 = {credits}크레딧",
    "box.startNote": "읽기가 끝나면 번역 요금을 보여 드려요(보통 페이지당 약 {est}크레딧). 거기서 멈춰도 돼요. 그러면 읽기 요금만 내면 돼요.",
    "box.startNoteLimit": "번역 요금은 보통 페이지 한 장에 약 {est}크레딧이에요. 한도가 부족하면 먼저 요금을 보여 드리고, 거기서 멈출 수도 있어요. 그러면 읽기 요금만 내요.",
    "box.startNoRefund": "시작하면 이 프로젝트에 쓰인 크레딧은 청약철회·환불 대상이 아니에요. 실패한 페이지에는 크레딧이 차감되지 않아요.",
    "box.startMost": "동의한 요금보다 더 많이 결제되는 일은 없어요.",
    "box.readGo": "페이지 읽기 · {credits}크레딧",
    "box.readGo.one": "페이지 읽기 · {credits}크레딧",
    "box.startShort": "{available}크레딧이 있어요. 약 {fit}페이지를 읽고 번역할 수 있는 양이에요.",
    "box.startShort.one": "{available}크레딧이 있어요. 약 {fit}페이지를 읽고 번역할 수 있는 양이에요.",
    "box.quoteTitle": "번역 요금",
    "box.quoteWaits": "요금 확인을 기다리는 중",
    "box.quoteSoFar": "이 프로젝트에 지금까지 쓴 크레딧: {credits}크레딧",
    "box.quoteSoFar.one": "이 프로젝트에 지금까지 쓴 크레딧: {credits}크레딧",
    "box.quoteColCredits": "크레딧",
    "box.quoteLineText": "번역·식자할 텍스트 상자 {boxes}개",
    "box.quoteLineText.one": "번역·식자할 텍스트 상자 {boxes}개",
    "box.quoteLineTextPct": "번역·식자할 텍스트 상자 {boxes}개 · Hy4 Flash 요금({pct}%)",
    "box.quoteLineTextPct.one": "번역·식자할 텍스트 상자 {boxes}개 · Hy4 Flash 요금({pct}%)",
    "box.quoteLineArt": "말풍선을 찾지 못한 글자 {signs}개(번역해서 그림에 바로 식자, 1개를 텍스트 상자 {art}개로 계산)",
    "box.quoteLineArt.one": "말풍선을 찾지 못한 글자 {signs}개(번역해서 그림에 바로 식자, 1개를 텍스트 상자 {art}개로 계산)",
    "box.quoteLineArtPct": "말풍선을 찾지 못한 글자 {signs}개(번역해서 그림에 바로 식자, 1개를 텍스트 상자 {art}개로 계산) · Hy4 Flash 요금({pct}%)",
    "box.quoteLineArtPct.one": "말풍선을 찾지 못한 글자 {signs}개(번역해서 그림에 바로 식자, 1개를 텍스트 상자 {art}개로 계산) · Hy4 Flash 요금({pct}%)",
    "box.quoteLineArtSame": "말풍선을 찾지 못한 글자 {signs}개(번역해서 그림에 바로 식자)",
    "box.quoteLineArtSame.one": "말풍선을 찾지 못한 글자 {signs}개(번역해서 그림에 바로 식자)",
    "box.quoteLineArtSamePct": "말풍선을 찾지 못한 글자 {signs}개(번역해서 그림에 바로 식자) · Hy4 Flash 요금({pct}%)",
    "box.quoteLineArtSamePct.one": "말풍선을 찾지 못한 글자 {signs}개(번역해서 그림에 바로 식자) · Hy4 Flash 요금({pct}%)",
    "box.quoteLineRead": "페이지 {pages}장 추가 읽기",
    "box.quoteLineRead.one": "페이지 {pages}장 추가 읽기",
    "box.quoteLineReadPct": "페이지 {pages}장 추가 읽기 · Hy4 Flash 요금({pct}%)",
    "box.quoteLineReadPct.one": "페이지 {pages}장 추가 읽기 · Hy4 Flash 요금({pct}%)",
    "box.quoteLineBack": "이전에 실패한 페이지 {pages}장 다시 읽기(식자될 때만 차감)",
    "box.quoteLineBack.one": "이전에 실패한 페이지 {pages}장 다시 읽기(식자될 때만 차감)",
    "box.quoteRounded": "각 항목은 정수 크레딧으로 표시돼요. 프로젝트 요금은 한 번만 올림하므로, 항목별 금액은 정확한 요금과 1크레딧 미만으로 다를 수 있어요.",
    "box.oldBought": "이 프로젝트는 이전 달에 시작해서 이번 달 무료 크레딧은 쓸 수 없어요. 구매한 크레딧을 써요.",
    "box.monthReset": "새 달은 {when}(현지 시간)에 시작돼요. 그때 무료 크레딧이 매달 받는 양으로 다시 채워지고, 그 뒤에 시작한 프로젝트는 새 달로 계산돼요.",
    "box.monthResetSale": "새 달은 {when}(현지 시간)에 시작돼요. 그때 새 무료 크레딧이 들어오고, 그 뒤에 시작하는 프로젝트에 쓸 수 있어요. 그 이후 이 프로젝트의 작업에는 구매한 크레딧이 쓰여요.",
    "box.quoteTotal": "최대 {credits}크레딧",
    "box.quoteTotal.one": "최대 {credits}크레딧",
    "box.quoteBalance": "지금 {available}크레딧이 있어요. 이번 번역 뒤에도 최소 {left}크레딧이 남아요.",
    "box.quoteUpper": "이보다 더 나오지 않아요. 그려진 그대로 두는 글자는 무료이고, 쓰지 않은 만큼은 자동으로 돌아와요.",
    "box.quoteFree": "저희 측 오류로 실패한 페이지는 무료예요.",
    "box.quoteNoRefund": "번역된 텍스트 상자는 환불되지 않아요. 지금 번역하지 않을 페이지는 숨겨 주세요.",
    "box.quoteGo": "번역하기 · {credits}크레딧",
    "box.quoteGo.one": "번역하기 · {credits}크레딧",
    "box.quoteLater": "나중에",
    "box.quotePerPage": "페이지별",
    "box.quoteShort": "{short}크레딧이 더 필요해요.",
    "box.quoteShort.one": "{short}크레딧이 더 필요해요.",
    "box.quoteBuy": "크레딧 구매",
    "box.quoteHideHint": "페이지를 숨기면 요금이 줄어요.",
    "box.quoteBanner": "읽기 완료, 확인 대기 중: 텍스트 상자 {boxes}개 번역에 최대 {credits}크레딧.",
    "box.quoteBanner.one": "읽기 완료, 확인 대기 중: 텍스트 상자 {boxes}개 번역에 최대 {credits}크레딧.",
    "box.cardFinal": "최종: {credits}크레딧 · {back}크레딧 돌려받음",
    "box.cardFailedBack": "실패한 {pages}페이지의 읽기 크레딧은 돌려드렸어요. 나중에 식자되거나, 식자되기 전에 실행을 멈출 때만 다시 차감돼요.",
    "box.cardFailedBack.one": "실패한 {pages}페이지의 읽기 크레딧은 돌려드렸어요. 나중에 식자되거나, 식자되기 전에 실행을 멈출 때만 다시 차감돼요.",
    "box.continueGo": "▶ 이어서 하기 · {credits}크레딧",
    "box.continueGo.one": "▶ 이어서 하기 · {credits}크레딧",
    "code.quote_needed": "이 프로젝트는 요금 확인을 기다리고 있어요.",
    "code.quote_changed": "요금을 보여 드린 뒤 프로젝트가 바뀌었어요. 새 요금은 아래와 같아요.",
    "code.no_quote": "이 프로젝트는 확인할 요금이 없어요.",
    "box.editBeforeQuote": "이 페이지는 아직 번역되지 않았어요. 먼저 요금을 확인해 주세요.",
    "code.not_enough_credits": "{credits}크레딧이 필요한데 지금 {available}크레딧이 있어요.",
    "box.continueNeedsCredits": "지난달에 시작한 프로젝트라서 이번 달 무료 크레딧으로는 나머지를 처리할 수 없어요. 이어서 하려면 구매한 크레딧이 필요해요.",
    "acct.credits": "{credits}크레딧",
    "acct.credits.one": "{credits}크레딧",
    "acct.freeMonth": "이번 달 무료: {free} 중 {left} 남음",
    "acct.heldCredits": "진행 중인 프로젝트를 위해 {credits}크레딧을 잡아 두었어요",
    "acct.heldCredits.one": "진행 중인 프로젝트를 위해 {credits}크레딧을 잡아 두었어요",
    "acct.histProject": "읽은 페이지: {pages} · 텍스트 상자: {boxes} · 견적: {quote} · 최종: {final}(무료 {free} + 구매 {paid})",
    "acct.histHeld": "잡아 둠: {credits}",
    "acct.histBack": "돌려받음: {credits}",
    "box.startReadUpTo": "읽기: 최대 {pages}페이지 × {read}크레딧 = 최대 {credits}크레딧",
    "box.startReadUpTo.one": "읽기: 최대 {pages}페이지 × {read}크레딧 = 최대 {credits}크레딧",
    "box.continueGoUpTo": "▶ 이어서 하기 · 최대 {credits}크레딧(최대 {pages}페이지 읽기)",
    "box.continueGoUpTo.one": "▶ 이어서 하기 · 최대 {credits}크레딧(최대 {pages}페이지 읽기)",
    "box.continueGoUpToShort": "▶ 이어서 · 최대 {credits}크레딧",
    "box.limitLabel": "프로젝트의 텍스트 상자 요금이 이 크레딧 이하이면 묻지 않고 번역하기",
    "box.limitHint": "0 = 항상 묻기(기본값). 텍스트 상자 요금이 이보다 더 나오면 먼저 요금을 보여 드려요.",
    "box.limitOnce": "한도는 새 프로젝트를 시작할 때 한 번만 적용돼요. 이후 실행할 때는 매번 요금을 먼저 보여 드려요.",
    "box.limitSaved": "저장했어요. 이제부터 새 프로젝트는 텍스트 상자 요금이 {credits}크레딧 이하이고 크레딧이 충분하면 묻지 않고 번역해요.",
    "box.limitSaved.one": "저장했어요. 이제부터 새 프로젝트는 텍스트 상자 요금이 {credits}크레딧 이하이고 크레딧이 충분하면 묻지 않고 번역해요.",
    "box.limitSavedOff": "저장했어요. 번역할 때마다 먼저 요금을 보여 드려요.",
    "box.startLimit": "한도: 텍스트 상자용으로 최대 {credits}크레딧을 더 잡아 둬요. 요금이 그 이하이면 묻지 않고 번역을 이어 가요. 쓰지 않은 만큼은 돌아와요.",
    "box.startLimit.one": "한도: 텍스트 상자용으로 최대 {credits}크레딧을 더 잡아 둬요. 요금이 그 이하이면 묻지 않고 번역을 이어 가요. 쓰지 않은 만큼은 돌아와요.",
    "box.startAuto": "텍스트 상자용으로 {credits}크레딧을 잡아 두었어요. 쓰지 않은 만큼은 돌아와요.",
    "box.startAuto.one": "텍스트 상자용으로 {credits}크레딧을 잡아 두었어요. 쓰지 않은 만큼은 돌아와요.",
    "box.quoteWillAsk": "이번에는 크레딧이 한도만큼 없어서, 읽기가 끝난 뒤 요금을 보여 드려요.",
    "box.startUpToNote": "이 파일은 읽기 전에는 페이지 수를 알 수 없어요. 그래서 보유한 크레딧으로 읽을 수 있는 만큼을 먼저 잡아 두고, 남은 크레딧을 한도로 써요. 쓰지 않은 만큼은 돌아와요.",
    "code.credits_held": "진행 중인 프로젝트용으로 {held}크레딧이 잡혀 있어요. 쓰지 않은 만큼은 프로젝트가 끝나면 돌아오니, 그때 다시 해 보세요.",
    "code.credits_held.one": "진행 중인 프로젝트용으로 {held}크레딧이 잡혀 있어요. 쓰지 않은 만큼은 프로젝트가 끝나면 돌아오니, 그때 다시 해 보세요.",
    "code.hold_changed": "보여 드린 뒤 요금이 바뀌었어요. 새 요금은 다음과 같아요.",
    "box.holdChanged": "보여 드린 뒤 내용이 바뀌었어요. 계속하면 {credits}크레딧을 잡아 둬요(아직 차감되지 않아요). 계속할까요?",
    "box.holdChanged.one": "보여 드린 뒤 내용이 바뀌었어요. 계속하면 {credits}크레딧을 잡아 둬요(아직 차감되지 않아요). 계속할까요?",
    "box.holdChangedUpTo": "보여 드린 뒤 내용이 바뀌었어요. 계속하면 최대 {pages}페이지를 읽고 최대 {credits}크레딧을 잡아 둬요(아직 차감되지 않아요). 계속할까요?",
    "box.holdChangedUpTo.one": "보여 드린 뒤 내용이 바뀌었어요. 계속하면 최대 {pages}페이지를 읽고 최대 {credits}크레딧을 잡아 둬요(아직 차감되지 않아요). 계속할까요?",
    "box.applyPaid": "적용 · {credits}크레딧",
    "box.applyPaid.one": "적용 · {credits}크레딧",
    "box.addPaid": "+ 텍스트 상자 · {credits}크레딧",
    "box.addPaid.one": "+ 텍스트 상자 · {credits}크레딧",
    "box.addPaidShort": "+ 텍스트 상자 · {credits}크레딧",
    "box.addPaidShort.one": "+ 텍스트 상자 · {credits}크레딧",
    "box.editPaid": "이미 확인한 텍스트 상자와 무료로 추가할 수 있는 {free}개를 넘어 {boxes}개가 더 추가돼요({credits}크레딧).",
    "box.editPaid.one": "이미 확인한 텍스트 상자와 무료로 추가할 수 있는 {free}개를 넘어 {boxes}개가 더 추가돼요({credits}크레딧).",
    "box.addedToday": ".willtoon 파일로 연 프로젝트에서 오늘 무료로 추가할 수 있는 텍스트 상자를 모두 썼어요. 텍스트 상자 {boxes}개가 더 추가돼요({credits}크레딧).",
    "box.addedToday.one": ".willtoon 파일로 연 프로젝트에서 오늘 무료로 추가할 수 있는 텍스트 상자를 모두 썼어요. 텍스트 상자 {boxes}개가 더 추가돼요({credits}크레딧).",
    "box.editPriceChanged": "이제 이 변경 사항의 요금은 {credits}크레딧이에요.",
    "box.editPriceChanged.one": "이제 이 변경 사항의 요금은 {credits}크레딧이에요.",
    "acct.available": "{credits}크레딧을 지금 쓸 수 있어요",
    "acct.available.one": "{credits}크레딧을 지금 쓸 수 있어요",
    "acct.bought": "구매한 크레딧: {credits}",
    "acct.freeBack": "{date}에 무료 크레딧이 {free}크레딧으로 다시 채워져요.",
    "acct.freeBack.one": "{date}에 무료 크레딧이 {free}크레딧으로 다시 채워져요.",
    "acct.buyNote": "크레딧은 결제 후 바로 들어와요. Willtoon에서만 쓸 수 있고, 다른 사람에게 넘기거나 현금으로 바꿀 수 없어요. 결제는 저희 판매대행사 Polar(Merchant of Record, 판매 책임 사업자)가 처리해요.",
    "acct.noneLeft": "남은 크레딧이 없어요.",
    "acct.buyOr": "아래에서 크레딧을 구매하거나 페이지 수를 줄이세요.",
    "acct.buyOrHide": "아래에서 크레딧을 구매하거나 몇 페이지를 숨기세요.",
    "acct.buySoon": "크레딧 구매는 아직 이용할 수 없어요.",
    "acct.expLine": "구매한 크레딧 중 {n}크레딧이 {date}에 만료돼요. 그 전에 쓰거나, 아래에서 환불받으세요.",
    "acct.expLine.one": "구매한 크레딧 중 {n}크레딧이 {date}에 만료돼요. 그 전에 쓰거나, 아래에서 환불받으세요.",
    "acct.expLineToday": "구매한 크레딧 중 {n}크레딧이 오늘({date}) 만료돼요. 쓰거나, 아래에서 환불받으세요.",
    "acct.expLineToday.one": "구매한 크레딧 중 {n}크레딧이 오늘({date}) 만료돼요. 쓰거나, 아래에서 환불받으세요.",
    "box.switchHold": "이 프로젝트의 나머지는 Gemma 4가 번역해요. 계속하면 {credits}크레딧을 잡아 둬요(아직 차감되지 않아요). 이미 확인한 텍스트 상자는 요금이 그대로예요. 텍스트 상자가 더 나오면 요금을 먼저 보여 드려요. 계속할까요?",
    "box.switchHold.one": "이 프로젝트의 나머지는 Gemma 4가 번역해요. 계속하면 {credits}크레딧을 잡아 둬요(아직 차감되지 않아요). 이미 확인한 텍스트 상자는 요금이 그대로예요. 텍스트 상자가 더 나오면 요금을 먼저 보여 드려요. 계속할까요?",
    "box.switchHoldUpTo": "이 프로젝트의 나머지는 Gemma 4가 번역해요. 계속하면 최대 {pages}페이지를 읽고 최대 {credits}크레딧을 잡아 둬요(아직 차감되지 않아요). 이미 확인한 텍스트 상자는 요금이 그대로예요. 텍스트 상자가 더 나오면 요금을 먼저 보여 드려요. 계속할까요?",
    "box.switchHoldUpTo.one": "이 프로젝트의 나머지는 Gemma 4가 번역해요. 계속하면 최대 {pages}페이지를 읽고 최대 {credits}크레딧을 잡아 둬요(아직 차감되지 않아요). 이미 확인한 텍스트 상자는 요금이 그대로예요. 텍스트 상자가 더 나오면 요금을 먼저 보여 드려요. 계속할까요?",
    // pricing v2 (a fixed setup per project, fixes of lettered pages)
    "box.priceLineV2": "페이지당 {read}크레딧 · 텍스트 상자당 {box}크레딧 · + 프로젝트당 고정 준비비 {setup}크레딧",
    "box.startReadV2": "읽기: {pages}페이지 × {read} + 고정 준비비 {setup} = {credits}크레딧",
    "box.startReadV2.one": "읽기: {pages}페이지 × {read} + 고정 준비비 {setup} = {credits}크레딧",
    "box.startReadUpToV2": "읽기: 최대 {pages}페이지 × {read} + 고정 준비비 {setup} = 최대 {credits}크레딧",
    "box.startReadUpToV2.one": "읽기: 최대 {pages}페이지 × {read} + 고정 준비비 {setup} = 최대 {credits}크레딧",
    "box.quoteLineSetup": "프로젝트당 고정 준비비",
    "box.quoteLineSetupAgain": "이 프로젝트의 추가 실행에 붙는 고정 준비비",
    "box.fixPages": "{pages}페이지 × {read}",
    "box.fixPages.one": "{pages}페이지 × {read}",
    "box.fixBoxes": "텍스트 상자 {boxes}개 × {box}",
    "box.fixBoxes.one": "텍스트 상자 {boxes}개 × {box}",
    "box.fixSetup": "고정 준비비 {fix}",
    "box.fixLine": "이번 수정: {parts} = {credits}크레딧",
    "box.fixLine.one": "이번 수정: {parts} = {credits}크레딧",
    "box.fixLetter": "이번 식자: {parts} = {credits}크레딧(처음 식자하는 페이지와 텍스트 상자 요금은 별도예요).",
    "box.fixLetter.one": "이번 식자: {parts} = {credits}크레딧(처음 식자하는 페이지와 텍스트 상자 요금은 별도예요).",
    "box.fixGo": "다시 식자하지 않는 페이지에는 요금이 붙지 않아요. 계속할까요?",
    "box.fixGoAll": "모두 합쳐 최대 {credits}크레딧이에요. 다시 식자하지 않는 페이지에는 요금이 붙지 않아요. 계속할까요?",
    "box.fixGoAll.one": "모두 합쳐 최대 {credits}크레딧이에요. 다시 식자하지 않는 페이지에는 요금이 붙지 않아요. 계속할까요?",
    "app.moreFirst": "더 바꿀 부분이 있나요? 시작할 때마다 준비 비용으로 {fix}크레딧이 들어요. 수정할 내용을 모두 끝낸 뒤 한 번에 시작하면 한 번만 내면 돼요.",
    "app.moreFirstBack": "계속 편집하기",
    "app.moreFirstGo": "시작",
  },
};
function boxI18nJoin() {
  if (typeof I18N !== "undefined") for (const l of Object.keys(BOX_I18N)) if (I18N[l]) Object.assign(I18N[l], BOX_I18N[l]);
}
if (typeof I18N !== "undefined") boxI18nJoin(); else if (typeof document !== "undefined") document.addEventListener("DOMContentLoaded", boxI18nJoin);
;
// /static/box_cloud.js
// SPDX-License-Identifier: AGPL-3.0-only
// Comic translation app, the hosted service: the box rule's prices on the page (the Worker's BOX_BILLING; CONTRACT §5.2
// "The box rule"). Only where GET /api/info names features.box_billing {read, box, art, free, est, hy4}; the local app
// and a service without the switch show none of it, and every word stays the page rule's.
// What the person sees and agrees to, and what travels with it (numbers only; the Worker and the GPU job check them):
// - New project: what the start holds for the reading (a known page count: pages x the reading's price; an archive, a
//   PDF or a strip: "up to" as many pages as the account can have read), the estimate per page, the limit's line.
//   cloudUpload asks again when create's `start` differs from what the form showed, and sends it back as the clear
//   `next`; a limit above 0 goes sealed and in the clear (`quote_auto`); the answer's `auto` = the budget it got.
// - ▶ Continue: its label holds the view's `next` (credits, "up to" pages), sent back as `next` (the switch to Gemma 4:
//   `next_switch`, asked first: boxSwitchAsk). The Worker's 409 hold_changed carries the numbers of now: asked again,
//   sent with them.
// - The quote (a project that rests after its reading, state awaiting + note quote): the head's banner and the dialog
//   (what the project was charged so far; the Worker's lines (quote.parts: failed pages read again, pages read now,
//   text boxes, signs at their art price; an Hy4 project's at its rate) in whole credits that add up to the total; the
//   most it costs; what the account keeps (a project started in an earlier month: its bought credits, said); when the
//   month starts again in the person's time; the pages with their boxes and a 🙈 each; the limit for new projects);
//   Translate = ▶ Continue with the sealed quote_ok {n, a} and the clear quote {n, a, credits}; 409 quote_changed
//   carries the new quote's numbers and the dialog shows it (its lines from the project's view, read again).
// - A paid edit (a lettered project at rest whose view has `extra`): an edit that gives its page more text boxes than
//   its room (the confirmed places: a place used once its box was lettered, kept by that box while it is a text box,
//   plus the added boxes that have a free place: 3 places a page for the project's life, a place used once its box
//   was lettered) costs credits; a text box = a line with a source text or a translation that is not kept
//  . The page counts them from the detail's per-page numbers (pages[].bx {ok, hand, of, fu, fh, lu, lh}) and
//   the edit, asks, and sends the sealed extra_ok {n} and the clear extra {n, credits}. The GPU job's count is the
//   one that holds (a different n is refused, nothing billed).
// - The project's lines: the reading of failed pages given back, the final charge of a finished project (GET
//   /api/account/history), and the account box in credits (cloud.js acctRender reads features.box_billing itself).
// - Pricing v2 (features.box_billing and the project's view `price` have `setup` and `fix`; CONTRACT §5.2 "Pricing
//   v2"): the price line in its confirmed form ("3 credits a page · 2 a text box · + 80 fixed setup per project"), the start's
//   hold with the fixed setup, the quote's fixed setup line (last), and a fix: an edit or a redo that letters pages
//   already lettered asks first with its price ("This fix: 1 page × 3 + 7 text boxes × 2 + 40 fixed setup = 57
//   credits"), counted as the GPU job counts it (boxFixOf), and sends the sealed fix_ok {p, b} and the clear fix {p, b,
//   credits}. A list v 1 project keeps every line of the box rule as it was.
// Loaded after cloud.js, projects.js, newproject.js, lines.js, missed.js and translator.js; the page works without it.
"use strict";
// (quoteOf: the project whose price the window shows)
const BOXC = { hist: null, histAt: 0, histKey: "", histBusy: null, headHtml: "", quoteOf: "" };
const BOX_FREE_ADD = 3;   // the free places for added boxes a page has for the project's life (deploy/pipeline.py BOX_FREE_ADD)
const boxFeat = () => (typeof APP !== "undefined" && typeof inCloud === "function" && inCloud() && APP.info?.features?.box_billing) || null;
const boxWhole = (v) => (Number.isSafeInteger(v) && v >= 0 ? v : 0);
const boxF = (n) => (typeof fmtN === "function" ? fmtN(n) : String(n));
const boxPct = (hy4) => { const r = boxFeat()?.hy4; return hy4 && Number.isSafeInteger(r) && r >= 0 && r <= 100 ? r : 100; };
const boxLimit = () => { const v = APP.settings?.form?.quote_limit; return Number.isSafeInteger(v) && v > 0 ? v : 0; };
const boxCancelled = () => Object.assign(new Error(t("whoc.cancelled")), { cancelled: true });
// pricing v2: a list with a fixed setup of a job and of a fix (features.box_billing, or a project's view `price`), or null
const boxV2Of = (p) => (p && Number.isSafeInteger(p.setup) && p.setup >= 0 && Number.isSafeInteger(p.fix) && p.fix >= 0 ? p : null);
const boxSetup = () => boxV2Of(boxFeat())?.setup ?? 0;
// a project's own view (GET /api/projects/{id} `box`) as the page holds it: the open project, else its list row
const boxJob = (id) => (MG.job?.id === id ? MG.job : null);
// {credits, up_to} as the Worker writes them (box.js checkNext), or null
function boxNext(v) {
  if (!v || typeof v !== "object" || !Number.isSafeInteger(v.credits) || v.credits < 0) return null;
  if (v.up_to !== null && !(Number.isSafeInteger(v.up_to) && v.up_to >= 0)) return null;
  return { credits: v.credits, up_to: v.up_to };
}
// the question when what a start / ▶ Continue holds is not what was shown
const boxHoldText = (s) => (s.up_to ? tn("box.holdChangedUpTo", s.up_to, { pages: boxF(s.up_to), credits: boxF(s.credits) })
  : tn("box.holdChanged", s.credits, { credits: boxF(s.credits) }));
// when the next month starts, in the person's own time: the Worker counts months in UTC; a project counts to
// the month it was started in, and the month's free credits come back then
// (paid: credits are on sale and this project may still use free ones: from the new month on it takes bought ones)
function boxMonthReset(paid) {
  const d = new Date(), at = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1));
  let when;
  try { when = new Intl.DateTimeFormat(typeof uiLang === "function" ? uiLang() : undefined, { dateStyle: "long", timeStyle: "short" }).format(at); }
  catch (e) { when = at.toLocaleString(); }
  return t(paid ? "box.monthResetSale" : "box.monthReset", { when });
}
// the quote's lines as the Worker gives them (quote.parts) -> [{label, credits}]: whole credits that add up to
// the total; [] when the view has none or they do not add up (the dialog then shows the total alone). `pct`: every line
// at Hy4's rate (an Hy4 project). `price` = the view's box.price: the sign line says the project's own boxes per sign
// (its row's price), /api/info's only for a view without one; a text outside a found balloon priced as one text box
// gets the line without the "counted as" words (box.quoteLineArtSame*).
function boxQuoteLines(q, price) {
  const parts = Array.isArray(q?.parts) ? q.parts : [];
  const pct = Number.isSafeInteger(q?.pct) && q.pct >= 0 && q.pct <= 100 ? q.pct : null;
  const P = pct === null ? "" : "Pct", v = { pct: boxF(pct ?? 100) }, art = boxWhole(Number.isSafeInteger(price?.art) ? price.art : boxFeat()?.art);
  const say = {
    back: (n) => tn("box.quoteLineBack", n, { pages: boxF(n) }),
    read: (n) => tn("box.quoteLineRead" + P, n, { pages: boxF(n), ...v }),
    text: (n) => tn("box.quoteLineText" + P, n, { boxes: boxF(n), ...v }),
    art: (n) => tn("box.quoteLineArt" + (art === 1 ? "Same" : "") + P, n, { signs: boxF(n), art: boxF(art), ...v }),
    // (pricing v2: the fixed setup this confirm adds, last: a job's first, or a further run's on this project)
    setup: () => t(q.again ? "box.quoteLineSetupAgain" : "box.quoteLineSetup"),
  };
  const lines = parts.map((p) => (p && typeof p.k === "string" && Object.hasOwn(say, p.k) && Number.isSafeInteger(p.n) && p.n > 0
    && Number.isSafeInteger(p.credits) && p.credits >= 0 ? { label: say[p.k](p.n), credits: p.credits } : null));
  return lines.length && lines.every(Boolean) && lines.reduce((s, l) => s + l.credits, 0) === q.credits ? lines : [];
}

// ---------------------------------------------------------------- New project: what the start holds
// the reading of `pages` pages (the Worker's readHold): one rounding upward, at least 1; pricing v2: + the job's fixed
// setup (whole credits, at no rate)
const boxReadHold = (pages, hy4) => Math.max(1, Math.ceil((boxPct(hy4) * boxFeat().read * pages) / 100) + boxSetup());
// the Worker's knownPages: a count it knows before the reading (only pictures, and not a strip) -> pages, or 0
function boxKnownPages(files, o) {
  if (!files.length || files.some((f) => KIND(f.name) !== "page")) return 0;
  if (o.strip === true) return 0;
  if (o.strip !== false) {
    const r = Number(APP.info?.langs?.[o.src]?.source?.strip_ratio);
    if (!Number.isFinite(r) || r > 0) return 0;
  }
  return files.length;
}
// the most pages in [1, hi] whose reading fits `available` (the Worker's fitPages), 0 when not even one
function boxFit(cost, hi, available) {
  if (hi < 1 || cost(1) > available) return 0;
  let a = 1, b = hi;
  while (a < b) { const m = Math.ceil((a + b) / 2); if (cost(m) <= available) a = m; else b = m - 1; }
  return a;
}
// the pages counted in these files (cloudUpload's `pages`; web/firstpages.js): 0 while an archive among them is not counted yet
const boxCounted = (files, o) => window.firstPages?.(files, o.first) ?? 0;
// what the start of these files with these options holds, as the Worker reckons it (boxStartHold, nextOf):
// {credits, up_to, known}; up_to = null for a known count, 0 when not even one page fits (credits = one page's reading).
// A plan of more than 200 pages a project: above 200 only what the saved limit leaves counts, but never fewer pages than
// counted in the files
const BOX_BASE = 200;
function boxStartNext(files, o) {
  const a = CLOUD.acct, hy4 = o.translator === "hy4", avail = a ? boxWhole(a.available) : Infinity;
  const kn = boxKnownPages(files, o);
  if (kn) return { credits: boxReadHold(kn, hy4), up_to: null, known: kn };
  const per = boxWhole(Number(a?.limits?.pages_per_job ?? APP.info?.limits?.pages_per_job));
  const cost = (n) => boxReadHold(n, hy4), usual = boxFit(cost, Math.min(per, BOX_BASE), avail);
  const fit = per <= BOX_BASE ? usual
    : Math.max(usual, boxFit(cost, per, avail - boxLimit()), Math.min(boxCounted(files, o), boxFit(cost, per, avail)));
  return fit >= 1 ? { credits: cost(fit), up_to: fit, known: 0 } : { credits: cost(1), up_to: 0, known: 0 };
}
window.boxStartNext = boxStartNext;
// the pages whose reading the form names a price for, n: known, or counted here (web/firstpages.js); 0 = "up to"
function boxPriced(files, o, s) {
  const here = s.known ? null : window.firstCounted?.(files, o) || null, n = s.known || (here?.sure ? here.n : 0);
  return { here, n, cost: n ? boxReadHold(n, o.translator === "hy4") : s.credits };
}
// the start button's words: what its press costs, the price beside the files. With a "without asking" limit the start goes on
// to the translation, and some files are counted only by the reading: then the button keeps its usual words
window.boxGoLabel = () => {
  const files = typeof MG !== "undefined" ? MG.files || [] : [];
  if (!boxFeat() || !files.length || boxLimit() > 0) return "";
  const o = typeof mgFormOptions === "function" ? mgFormOptions() : {}, x = boxPriced(files, o, boxStartNext(files, o));
  return x.n ? tn("box.readGo", x.cost, { credits: boxF(x.cost) }) : "";
};
function boxFormTexts() { boxStartTexts(); window.mgGoText?.(); }
function boxStartTexts() {
  const box = document.getElementById("box-start");
  if (!box) return;
  const f = boxFeat(), files = typeof MG !== "undefined" ? MG.files || [] : [];
  box.hidden = !f || !files.length;
  if (box.hidden) { box.innerHTML = ""; return; }
  const o = typeof mgFormOptions === "function" ? mgFormOptions() : {}, hy4 = o.translator === "hy4", pct = boxPct(hy4);
  const s = boxStartNext(files, o), a = CLOUD.acct, avail = a ? boxWhole(a.available) : null;
  const read = boxF(Math.round(f.read * pct) / 100), est = Math.round((f.est * f.box * pct) / 100), lines = [];
  // pricing v2: the list in its confirmed form first, and the start's hold with the job's fixed setup (V2 keys)
  const v2 = boxV2Of(f), setup = boxSetup(), V = v2 ? "V2" : "";
  if (v2) lines.push(t("box.priceLineV2", { read: boxF(f.read), box: boxF(f.box), setup: boxF(setup) }));
  // (an archive's or a PDF's pages, counted here: their price. The Worker takes no page's word for it: it holds as many as
  // may come, s.credits, and what the reading does not use comes back)
  const { here, n, cost } = boxPriced(files, o, s);
  if (n) lines.push(tn("box.startRead" + V, n, { pages: boxF(n), read, setup: boxF(setup), credits: boxF(cost) }));
  else if (s.up_to > 0) lines.push(tn("box.startReadUpTo" + V, s.up_to, { pages: boxF(s.up_to), read, setup: boxF(setup), credits: boxF(s.credits) }));
  // under the price, before every project starts (the refund policy): what a started project uses is not refunded,
  // also not by withdrawal; a page that fails on our side is not charged (its reading comes back by itself)
  lines.push(t("box.startNoRefund"));
  // the limit: its budget beside the reading, as the Worker grants it (never above what the account has after it)
  const L = boxLimit(), room = L > 0 && s.up_to !== 0 ? (avail === null ? L : Math.max(0, Math.min(L, avail - s.credits))) : 0;
  // with a budget the translation goes on without asking: "you can stop there" is true only when the limit is not enough
  lines.push(t(room > 0 ? "box.startNoteLimit" : "box.startNote", { est: boxF(est) }));
  lines.push(t("box.startMost"));
  // the reading and the typical text boxes of every page: more than the account has -> about how many pages it covers
  // (v2: after the job's fixed setup)
  const perPage = (pct * (f.read + f.est * f.box)) / 100;
  if (avail !== null && perPage > 0 && (s.up_to === 0 || (n && n * perPage + setup > avail))) {
    const fit = Math.max(0, Math.floor((avail - setup) / perPage));
    lines.push(tn("box.startShort", fit, { available: boxF(avail), fit: boxF(fit) }));
  }
  if (L > 0 && s.up_to !== 0) lines.push(room > 0 ? tn("box.startLimit", room, { credits: boxF(room) }) : t("box.quoteWillAsk"));
  if (!s.known && s.up_to > 0) {
    if (!here) lines.push(t("box.startUpToNote"));
    else if (!here.sure || cost < s.credits) lines.push(tn("first.held", s.credits, { credits: boxF(s.credits) }));
  }
  const more = window.firstLine?.(files, o);   // (files nobody can count here: the first pages are taken if there are more)
  if (more) lines.push(more);
  box.innerHTML = lines.map((x) => `<div>${esc(x)}</div>`).join("");
}
window.boxFormTexts = boxFormTexts;
// the choices that change the start's numbers (the translator, the strip choice, the source language)
document.addEventListener("change", (e) => {
  const el = e.target;
  if (el && (el.id === "mg-strip" || el.id === "mg-src" || el.closest?.("#tr-form"))) boxFormTexts();
});
// cloudUpload, after create: {sealed, clear} for the start task, or null (not a box project). Asked again when the
// Worker's numbers (create's `start`) are not what the form shows; Cancel throws (the project is removed again)
window.boxStart = async (c, files, o) => {
  const s = boxFeat() ? boxNext(c?.start) : null;
  if (!s) return null;
  if (s.up_to === 0) {   // not even one page's reading fits: the account box says so (cloud.js cloudStartFailed)
    const e = new Error(t("code.not_enough_credits", { credits: boxF(s.credits), available: boxF(boxWhole(CLOUD.acct?.available)) }));
    e.status = 402; e.body = { code: "not_enough_credits", credits: s.credits, available: boxWhole(CLOUD.acct?.available) };
    throw e;
  }
  const shown = boxStartNext(files, o);
  if ((shown.credits !== s.credits || shown.up_to !== s.up_to) && !confirm(boxHoldText(s))) throw boxCancelled();
  const L = boxLimit();
  return { sealed: L > 0 ? { quote_auto: L } : {}, clear: { next: s, ...(L > 0 ? { quote_auto: L } : {}) } };
};
// the start went through: the line that says what the limit got (null = nothing to say)
window.boxStarted = (r, bx) => {
  if (!bx) return "";
  const auto = boxWhole(r?.auto);
  if (auto > 0) return tn("box.startAuto", auto, { credits: boxF(auto) });
  return bx.clear.quote_auto > 0 ? t("box.quoteWillAsk") : "";
};

// ---------------------------------------------------------------- the tasks: what travels beside the envelope
// a page's free added boxes (the GPU job's _free): its added boxes hand, up to the places it has: the ones its boxes
// of fh hold + the ones left (boxLeft); a detail without fu / fh (an older GPU job): up to 3
const boxFreeAdd = (hand, left, held) => Math.min(hand, left + held);
// ... the places page numbers bx have left. A page that came with a project file has those given to it and not used yet
// (bx.op), and one more for a new box while the account has one of the day's pages left (none: the view's own0)
const boxLeft = (bx, more, none) => {
  const n = Math.max(0, BOX_FREE_ADD - boxWhole(bx.fu));
  return Number.isSafeInteger(bx.op) ? Math.min(n, boxWhole(bx.op) + (more && !none ? 1 : 0)) : n;
};
const boxHeld = (bx) => (Array.isArray(bx?.fh) ? bx.fh.map(String) : []);
const boxPlaced = (bx) => (Array.isArray(bx?.lh) ? bx.lh.map(String) : []);
// a line the letterer letters: a source text or a translation, not kept as drawn (the GPU job's _box_page)
const boxIsBox = (src, tr, keep) => !!((src && String(src).trim()) || (tr && String(tr).trim())) && !keep;
// page p's boxes after the edit's units (none: as it is), from the detail's numbers (the GPU job's edit_gate): of',
// hand', held' (its added boxes that hold a free place) and inl' (its lines of lh that are text boxes: they hold a
// confirmed place they used); ➖ removes an added box
function boxAfter(p, bx, units) {
  const fh = new Set(boxHeld(bx)), lh = new Set(boxPlaced(bx)), over = new Map();
  for (const e of Array.isArray(units) ? units : []) if (e && typeof e === "object") over.set(String(e.id), e);
  let of = boxWhole(bx.of), hand = boxWhole(bx.hand), held = fh.size, inl = 0;
  for (const u of Array.isArray(p.units) ? p.units : []) {
    const id = String(u?.id), e = over.get(id) || {};
    const was = boxIsBox(u.src, u.tr, u.keep);
    const now = e.remove === true ? false : boxIsBox(typeof e.src === "string" ? e.src : u.src,
      typeof e.tr === "string" ? e.tr : u.tr, typeof e.keep === "boolean" ? e.keep : u.keep);
    if (was !== now) {
      of += now ? 1 : -1;
      if (u.hand) hand += now ? 1 : -1;
      if (fh.has(id)) held += now ? 1 : -1;
    }
    if (now && lh.has(id)) inl += 1;
  }
  return { of, hand, held, inl };
}
// the page's room for a: the boxes holding a confirmed place they used + the places not used yet (ok - lu) + the free
// part; more = 1 for an added box. A detail without lu / lh (an older GPU job): ok + the free part
const boxRoom = (bx, a, more = 0, none = false) => a.inl + Math.max(0, boxWhole(bx.ok) - boxWhole(bx.lu)) + boxFreeAdd(a.hand + more, boxLeft(bx, more, none), a.held);
// -> the boxes beyond the page's room the edit adds (0 = free), or null when the page has no numbers. The room is the
// one the edit leaves, never the boxes the page had (a box taken away and another lettered in one edit: a price)
function boxEditN(job, fields, none = job?.box?.own0 === 1) {
  const p = (job?.pages || []).find((x) => x && x.name === fields.page), bx = p?.bx;
  if (!bx || !Number.isSafeInteger(bx.of)) return null;
  const more = fields.addbox ? 1 : 0, a = boxAfter(p, bx, fields.units);
  return Math.max(0, a.of + more - boxRoom(bx, a, more, none));
}
// what a paid edit of n boxes holds (the view's extra {base, per}; box.js extraTerms)
const boxExtraCredits = (box, n) => Math.max(0, Math.ceil((box.extra.base + box.extra.per * n) / 100) - boxWhole(box.credits));
window.boxEditPrice = (job, fields) => {
  if (!boxFeat() || !job?.box?.extra || boxFree("edit", fields)) return null;
  const n = boxEditN(job, fields);
  return n > 0 ? { n, credits: boxExtraCredits(job.box, n) } : null;
};
// ---------------------------------------------------------------- pricing v2: a fix
// the pages a task names (the GPU job's _named_pages): a many-page edit's, a lettering task's, else its one page
function boxNamed(fields) {
  if (Array.isArray(fields.edits)) return fields.edits.map((e) => ({ page: String(e?.page), units: e?.units }));
  if (Array.isArray(fields.pages)) return fields.pages.map((p) => ({ page: String(p) }));   // (a redo of several pages)
  if (fields.letter) return (Array.isArray(fields.letter.pages) ? fields.letter.pages : []).map((x) => ({ page: String(x?.page) }));
  return fields.page ? [{ page: String(fields.page), units: fields.units }] : [];
}
// The free group: what never has a price, whatever the page needs for it (the GPU job says the same of the sealed fields:
// deploy/pipeline.py _Bill.edit_gate, `free`; the Worker lets none of it hold a credit). A page action, the style note, a
// change of the names list alone; ↶ / ↷; "Undo this change" of a marked line (`back`); ➖, an edit that only takes added
// boxes away. Where a page has no saved copy to go back to, it is lettered on the service's own cost
const boxOnlyOut = (fields) => {
  const items = Array.isArray(fields.edits) ? fields.edits : Array.isArray(fields.units) ? [fields] : [];
  return items.length > 0 && !fields.names && !fields.addbox && (fields.what === undefined || fields.what === "edit")
    && items.every((e) => e && !("panels" in e) && Array.isArray(e.units) && e.units.length > 0
      && e.units.every((u) => u && u.remove === true && Object.keys(u).every((k) => k === "id" || k === "remove")));
};
const boxFree = (route, fields) => route === "edit" && ("page_action" in fields || "style_note" in fields || "history" in fields
  || "back" in fields || cloudNamesOnly(fields) || boxOnlyOut(fields));
// ↶ / ↷ {page, history, step?}: what the GPU job's own history plan does (its hist_plan), as the detail tells it
// (pages[].hist.steps; `g` = a change over many pages, one step for all of them). -> {pages}: the pages it moves (the
// page, or every page of its group while the group is whole: each has it as its next step on that side); null when the
// page's arrow has no such step (or not the one the task names)
function boxHistPlan(job, fields) {
  if (fields.history !== "undo" && fields.history !== "redo") return null;
  const back = fields.history === "undo", pages = job?.pages || [];
  const next = (pg) => {
    const h = pg?.hist;
    if (!h || !Array.isArray(h.steps) || !Number.isSafeInteger(h.cursor)) return null;
    return h.steps[back ? h.cursor - 1 : h.cursor] || null;
  };
  const own = pages.find((x) => x && x.name === fields.page), s = next(own);
  if (!s || !!s.undone === back || (fields.step !== undefined && s.id !== fields.step)) return null;
  let group = [own];
  if (typeof s.g === "string" && s.g) {
    const others = pages.filter((x) => x && x !== own && Array.isArray(x.hist?.steps) && x.hist.steps.some((y) => y && y.g === s.g));
    // (as the GPU job's hist_plan: a group page that is locked or that the model owes work moves on its own, later;
    // the clicked page then moves alone)
    if (others.every((x) => next(x)?.g === s.g && !x.hist.locked && !x.hist.pending)) group = [own, ...others];
  }
  return { pages: group.map((x) => x.name) };
}
// a fix's numbers as the GPU job counts them (its fix_gate) -> {p, b, credits, letter}, or null (no fix: a project of
// list v 1, a free task, no page lettered before). p = the named pages already lettered (a many-page edit leaves a
// hidden one as it is), b = their text boxes as the task leaves them (an added box counted; a redo: as they are now)
// less the boxes a paid edit of `extraN` bills on its page; credits = fix + read x p + box x b (at no rate). 🈂 (a redo
// "translate"): only the boxes it translates, and no page where it translates nothing (web/redo_pages.js rpAsks, rpNothing).
// Free: the free group (boxFree), an added box with a free place. A lettering task is a further run: always one.
function boxFixOf(job, route, fields, extraN = 0) {
  const price = boxV2Of(job?.box?.price);
  if (!boxFeat() || !price || (route !== "edit" && route !== "redo")) return null;
  if (boxFree(route, fields) || (fields.addbox && !(extraN > 0))) return null;
  const many = Array.isArray(fields.edits) || Array.isArray(fields.pages), asNow = route === "redo", more = fields.addbox ? 1 : 0;
  const anew = asNow && fields.what === "translate";
  let p = 0, b = 0;
  for (const n of boxNamed(fields)) {
    const pg = (job.pages || []).find((x) => x && x.name === n.page);
    if (!pg || !pg.done || (many && pg.hidden === true) || (anew && rpNothing(pg))) continue;
    const bx = pg.bx && Number.isSafeInteger(pg.bx.of) ? pg.bx : null;
    const typed = anew ? (pg.units || []).filter((u) => u && boxIsBox(u.src, u.tr, u.keep) && !rpAsks(u)).length : 0;
    const of = !bx ? 0 : asNow ? Math.max(0, boxWhole(bx.of) - typed) : boxAfter(pg, bx, n.units).of;
    p += 1;
    b += Math.max(0, of + more - (n.page === fields.page ? extraN : 0));
  }
  const letter = !!fields.letter;
  if (!p && !letter) return null;
  return { p, b, credits: price.fix + price.read * p + price.box * b, letter };
}
// the fix's line in its confirmed form: "This fix: 1 page × 3 + 7 text boxes × 2 + 40 fixed setup = 57 credits"
function boxFixText(fx, price) {
  const parts = [];
  if (fx.p > 0) parts.push(tn("box.fixPages", fx.p, { pages: boxF(fx.p), read: boxF(price.read) }));
  if (fx.b > 0) parts.push(tn("box.fixBoxes", fx.b, { boxes: boxF(fx.b), box: boxF(price.box) }));
  parts.push(t("box.fixSetup", { fix: boxF(price.fix) }));
  return tn(fx.letter && !fx.p ? "box.fixLetter" : "box.fixLine", fx.credits, { parts: parts.join(" + "), credits: boxF(fx.credits) });
}
// what an edit / a redo costs as the form now stands (a paid edit's boxes and a fix together), 0 when it is free
function boxEditCost(job, route, fields) {
  const ex = route === "edit" && (fields.units || fields.addbox) ? window.boxEditPrice(job, fields) : null;
  const fx = boxFixOf(job, route, fields, ex ? ex.n : 0);
  return (ex ? ex.credits : 0) + (fx ? fx.credits : 0);
}
window.boxEditCost = boxEditCost;
// 🔍 a change over many pages (Replace all) is one undo step for all of its pages: a project of price list v2 on this
// service (the GPU job keeps each page's saved page and makes their steps one group; web/find.js says so first)
window.boxManyOneStep = (job) => !!boxFeat() && !!boxV2Of(job?.box?.price);
// ☑ "Undo this change" of a marked line goes as what it is (`back`) on such a project: free (web/marks_cloud.js undoLine)
window.boxLineBack = (job) => !!boxFeat() && !!boxV2Of(job?.box?.price);
// an edit / a redo of a project that is not the open one (the person's AI agent works in another than the one on the
// screen): the project read as the page reads the open one, so its price is counted, asked and sent the same way. One
// that does not open here is refused before anything is sent: the GPU job would refuse the task without its price, for
// one of the day's tasks and a started card. (The free group has no price: nothing to read)
async function boxReadOther(id) {
  const j = await cloudJob(id);
  if (j.lock) throw cryptErr(j.lock);
  if (j.box && !j.pages.length)
    throw Object.assign(new Error(t("code.server_error")), { status: 503, body: { code: "server_error",
      error: "the project could not be read in the tab, so the price of this change is not known: nothing was sent; try again in a moment" } });
  return j;
}
// ---- the price question: one window of the app, before anything is sent. In it: the price in words; under it, where more
// changes could still go into the same start, the reminder to make them all first (the other button then says "Keep
// editing"); Start with the sum on it. says = the texts in order, each a function (a language switch rewords them); more
// = the fixed setup the reminder names (0 = no reminder). -> true: Start; false: the other button, Esc, the browser's
// Back, a press beside the window, the session's end. One at a time: a second question (the person's AI agent works in
// the same tab) waits for the first one's answer
const BOX_ASK = { line: Promise.resolve(), yes: false };
window.boxAsking = () => { const box = document.getElementById("box-ask"); return !!box && !box.hidden; };
function boxAskPaid(says, credits, more = 0) {
  const epoch = CLOUD.epoch, turn = BOX_ASK.line.then(() => CLOUD.epoch === epoch && boxAskShow(says, credits, more));
  BOX_ASK.line = turn.catch(() => false);
  return turn;
}
function boxAskShow(says, credits, more) {
  let box = document.getElementById("box-ask");
  if (!box) {
    box = document.createElement("div"); box.id = "box-ask"; box.className = "overlay"; box.hidden = true;
    document.body.appendChild(box);
  }
  const make = (tag, cls, id, say) => { const el = document.createElement(tag); el.className = cls; el.id = id; tSay(el, say); return el; };
  const texts = says.map((say, i) => make("p", "box-ask-p", "box-ask-p" + i, say));
  if (more > 0) texts.push(make("p", "box-quote-note box-ask-more", "box-ask-more", () => t("app.moreFirst", { fix: boxF(more) })));
  const no = make("button", "ghost", "box-ask-no", () => t(more > 0 ? "app.moreFirstBack" : "whoc.cancel"));
  const go = make("button", "primary", "box-ask-go", () => t("app.moreFirstGo") + " · " + tn("acct.credits", credits, { credits: boxF(credits) }));
  no.type = go.type = "button";
  const foot = document.createElement("div"), win = document.createElement("div");
  foot.className = "box-quote-go"; foot.append(no, go);
  win.className = "overlay-box box-quote-in box-ask-in"; win.append(...texts, foot);
  win.setAttribute("role", "alertdialog"); win.setAttribute("aria-modal", "true"); win.setAttribute("aria-labelledby", texts[0].id);
  if (texts.length > 1) win.setAttribute("aria-describedby", texts.slice(1).map((el) => el.id).join(" "));
  box.replaceChildren(win);
  return new Promise((done) => {
    const since = performance.now(), word = () => { if (MG.applyRun) lnApplySet(); };   // (💾 Apply says "Lettering…" once Start was pressed, not while it is asked)
    BOX_ASK.yes = false;
    box.onclick = (e) => {
      if (e.detail > 0 && performance.now() - since < 400) return;   // (the second press of a double click that opened the window answers nothing)
      if (e.target === go) BOX_ASK.yes = true;
      if (e.target === go || e.target === no || e.target === box) ovClose("box-ask");
    };
    OV.onClose["box-ask"] = () => { box.onclick = null; box.replaceChildren(); word(); done(BOX_ASK.yes); };
    ovOpen("box-ask", true);
    word();
  });
}
// the tasks of one press (marks_cloud.js redoApp: one, more only where the sealed task's limits want it), each an edit's
// fields that adds no text box: ONE question with the whole price, before anything is sent (Cancel throws) -> [{fields,
// clear}] as cloudTask takes them (boxTaskAdd asks nothing more for a task that brings its numbers)
window.boxTasksAsk = async (job, list) => {
  const fixes = list.map((fields) => boxFixOf(job, "edit", fields));
  const all = fixes.filter(Boolean), sum = (k) => all.reduce((n, fx) => n + fx[k], 0), price = job?.box?.price;
  if (all.length && !(await boxAskPaid([() => boxFixText({ p: sum("p"), b: sum("b"), credits: sum("credits") }, { ...price, fix: price.fix * all.length }),
    () => t("box.fixGo")], sum("credits")))) throw boxCancelled();
  return list.map((fields, i) => {
    const fx = fixes[i];
    return fx ? { fields: { ...fields, fix_ok: { p: fx.p, b: fx.b } }, clear: { fix: { p: fx.p, b: fx.b, credits: fx.credits } } }
      : { fields, clear: null };
  });
};
// a redo's price for the box that asks (web/redo_pages.js): {fields, clear} as cloudTask takes them (boxTaskAdd asks nothing
// more for a task that brings its numbers) and `text`, the price in words; no price = the fields as they are, text ""
window.boxRedoPrice = (job, fields) => {
  const fx = boxFixOf(job, "redo", fields);
  if (!fx) return { fields, clear: null, text: "" };
  return { fields: { ...fields, fix_ok: { p: fx.p, b: fx.b } }, clear: { fix: { p: fx.p, b: fx.b, credits: fx.credits } },
    text: boxFixText(fx, job.box.price) };
};
// cloud.js cloudTask, before the envelope is sealed: -> {fields, clear}
// (here: the project as the page showed it when the task was pressed: ▶ Continue goes with that price, also when the
// project was read again since or another one is open by now)
window.boxTaskAdd = async (id, route, fields, clear, here = null) => {
  if (!boxFeat()) return { fields, clear };
  const open = (route === "resume" && here) || boxJob(id), other = !open && (route === "edit" || route === "redo") && !boxFree(route, fields);
  const job = other ? await boxReadOther(id) : open;
  if (!job?.box) return { fields, clear };
  if (route === "resume" && !(clear && ("quote" in clear || "next" in clear))) {
    const next = boxNext(clear?.translator === "gemma" ? job.box.next_switch : job.box.next);
    // (the start again, after one that failed before a page was read: its limit goes with it, as with the start; boxHeadRender says it)
    const L = next && !clear?.translator && next.up_to !== 0 ? boxWhole(job.box.limit) : 0;
    if (L > 0) fields = { ...fields, quote_auto: L };
    if (next) clear = { ...(clear || {}), next, ...(L > 0 ? { quote_auto: L } : {}) };
  }
  if ((route === "edit" || route === "redo") && !clear?.extra && !clear?.fix) {
    const ex = route === "edit" && (fields.units || fields.addbox) ? window.boxEditPrice(job, fields) : null;
    const fx = boxFixOf(job, route, fields, ex ? ex.n : 0);
    const says = [], all = (ex ? ex.credits : 0) + (fx ? fx.credits : 0);
    // (a page that came with a project file: a free place is there, but none of the account's pages of the day)
    const today = !!ex && boxEditN(job, fields, false) < ex.n;
    if (today) says.push(() => tn("box.addedToday", ex.n, { boxes: boxF(ex.n), credits: boxF(ex.credits) }));
    else if (ex) says.push(() => tn("box.editPaid", ex.n, { boxes: boxF(ex.n), free: boxF(BOX_FREE_ADD), credits: boxF(ex.credits) }));
    if (fx) says.push(() => boxFixText(fx, job.box.price), () => (ex ? tn("box.fixGoAll", all, { credits: boxF(all) }) : t("box.fixGo")));
    if (says.length && other) says.unshift(() => job.title || id);   // (which project: it is not the one on the screen)
    const part = KP_TASKS.get(fields);   // (💾 Apply over several pages: which go now, which stay for the next one)
    if (says.length && part?.rest) { says.unshift(() => lnT("part", part)); part.said = true; }
    // the reminder: at 💾 Apply alone (every other change is a task of its own: nothing more fits into its start), and only
    // where one start takes every page's changes (with a page that has a price of its own, a second one follows anyway)
    const more = part && !part.rest && fx && !ex && kpOn() ? job.box.price.fix : 0;
    if (says.length && !(await boxAskPaid(says, all, more))) throw boxCancelled();
    if (ex) {
      fields = { ...fields, extra_ok: { n: ex.n } };
      clear = { ...(clear || {}), extra: { n: ex.n, credits: ex.credits } };
    }
    if (fx) {
      fields = { ...fields, fix_ok: { p: fx.p, b: fx.b } };
      clear = { ...(clear || {}), fix: { p: fx.p, b: fx.b, credits: fx.credits } };
    }
  }
  return { fields, clear };
};
// cloud.js cloudTask, a refusal: the hold or the price moved since it was shown -> {fields, clear} with the numbers of
// now after the person said yes (Cancel throws), or null (not this page's to ask: the caller shows the refusal)
window.boxTaskAgain = async (id, route, fields, clear, e) => {
  if (!boxFeat() || e?.status !== 409) return null;
  const code = e.body?.code;
  // (also when the view had no numbers to send: the Worker wants them for every start / plain ▶ Continue / switch)
  if (code === "hold_changed" && (route === "start" || route === "resume") && !(clear && "quote" in clear)) {
    const s = boxNext(e.body);
    if (!s) return null;
    const row = boxJob(id) ? null : MG.jobs.find((x) => x.id === id);   // (which project: it is not the one on the screen)
    if (!confirm((row ? mgName(row) + "\n\n" : "") + boxHoldText(s))) throw boxCancelled();
    return { fields, clear: { ...(clear || {}), next: s } };
  }
  // (pricing v2: the Worker's answer for a fix names its p and b; a paid edit's names n)
  const fixed = clear?.fix && e.body?.p === clear.fix.p && e.body?.b === clear.fix.b;
  if (code === "quote_changed" && fixed && Number.isSafeInteger(e.body?.credits)) {
    const credits = e.body.credits, all = credits + (clear.extra ? clear.extra.credits : 0);
    if (!(await boxAskPaid([() => tn("box.editPriceChanged", all, { credits: boxF(all) })], all))) throw boxCancelled();
    return { fields, clear: { ...clear, fix: { p: clear.fix.p, b: clear.fix.b, credits } } };
  }
  if (code === "quote_changed" && clear?.extra && !fixed && Number.isSafeInteger(e.body?.credits)) {
    const credits = e.body.credits, all = credits + (clear.fix ? clear.fix.credits : 0);
    if (!(await boxAskPaid([() => tn("box.editPriceChanged", all, { credits: boxF(all) })], all))) throw boxCancelled();
    return { fields, clear: { ...clear, extra: { n: clear.extra.n, credits } } };
  }
  return null;
};
// cloud.js cloudTask, the refusal "not enough credits" of a change somebody made in this tab: the account box says how many are
// missing and when the free ones come back, as for a new project; nothing was sent, what was typed stays. The person's AI agent
// gets the refusal itself, and so do the price window and the start, which open the account box themselves. -> was it opened?
window.boxTaskShort = (route, fields, clear, e) => {
  if (!boxFeat() || e?.status !== 402 || e.body?.code !== "not_enough_credits" || fields?.who === "agent") return false;
  if (!["edit", "redo", "resume"].includes(route) || (clear && "quote" in clear)) return false;
  acctShow({ credits: boxWhole(e.body.credits), left: boxWhole(e.body.available), from: "fix" }); cloudAcctLoad();
  return true;
};
// translator.js trAct("gemma"), before anything is sent: the switch to Gemma 4 holds the view's next_switch, so it is
// asked first with those numbers. The Worker keeps the confirmed boxes at the rate they were confirmed at (box.js
// rule (c)), which the question says. -> the {credits, up_to} the person saw (yes, or nothing to ask: no hold; up_to 0:
// the Worker's 402 opens the account box), which trAct sends as the clear `next` itself, so a view refreshed before the
// send cannot send other numbers (they get 409 hold_changed and are asked again); false: Cancel, nothing sent;
// true: no numbers (not the box rule)
window.boxSwitchAsk = (j) => {
  const s = boxFeat() && j?.box ? boxNext(j.box.next_switch) : null;
  if (!s) return true;
  if (s.credits <= 0 || s.up_to === 0) return s;
  return confirm(s.up_to ? tn("box.switchHoldUpTo", s.up_to, { pages: boxF(s.up_to), credits: boxF(s.credits) })
    : tn("box.switchHold", s.credits, { credits: boxF(s.credits) })) ? s : false;
};
// app.js api(): a code whose words differ under the box rule (credits, not pages)
window.boxCodeKey = (code) => (boxFeat() && code === "continue_needs_credits" ? "box.continueNeedsCredits" : "");
// cloud.js cloudErrText: an edit refused while the project waits for its quote
window.boxErrText = (j) => (boxFeat() && j?.state === "awaiting" && j.error_code === "quote_needed" ? t("box.editBeforeQuote") : "");

// ---------------------------------------------------------------- 🈯 the answer on the page language (web/lang_ask.js)
// It holds what the start held (the view's `next`), with the limit the start was agreed at (`agreed`), so its price is said
// only where it differs from that: the start of an archive or a strip was agreed as "up to N pages". -> the lines
window.boxAnswerText = (j) => {
  const b = boxFeat() && j?.box, s = b ? boxNext(b.next) : null, was = b ? b.agreed : null;
  if (!s || (was && was.credits === s.credits && was.up_to === s.up_to)) return [];
  const v2 = boxV2Of(b.price), pct = boxPct(j.options?.translator === "hy4"), n = boxWhole(j.n_pages), setup = v2 ? v2.setup : 0;
  const sum = Math.max(1, Math.ceil((pct * b.price.read * n) / 100) + setup), L = Math.min(boxWhole(was?.auto), Math.max(0, boxWhole(CLOUD.acct?.available) - s.credits));
  return [n > 0 && s.up_to === null && sum === s.credits ? tn("box.startRead" + (v2 ? "V2" : ""), n, { pages: boxF(n), read: boxF(Math.round(b.price.read * pct) / 100),
    setup: boxF(setup), credits: boxF(s.credits) }) : boxHoldText(s), ...(L > 0 ? [tn("box.startLimit", L, { credits: boxF(L) })] : [])];
};
// what travels with it: {sealed, clear} beside its sealed page_lang
window.boxAnswer = (j) => {
  const next = boxNext(j.box?.next), L = boxWhole(j.box?.agreed?.auto), auto = L > 0 ? { quote_auto: L } : {};
  return { sealed: auto, clear: { lang: 1, ...(next ? { next } : {}), ...auto } };
};

// ---------------------------------------------------------------- the labels: ▶ Continue, 💾 Apply, + Text box
function boxResumeLabel(j) {
  const b = document.getElementById("mg-resume"), span = b?.querySelector("span"), ico = b?.querySelector("svg");
  if (!span) return;
  const next = boxFeat() && j?.box ? boxNext(j.box.next) : null;
  if (!next) {
    if (span.dataset.boxI18n) { span.setAttribute("data-i18n", span.dataset.boxI18n); delete span.dataset.boxI18n; span.textContent = t("view.resume"); }
    if (ico) ico.hidden = false;
    return;
  }
  if (span.hasAttribute("data-i18n")) { span.dataset.boxI18n = span.getAttribute("data-i18n"); span.removeAttribute("data-i18n"); }
  const narrow = typeof matchMedia === "function" && matchMedia("(max-width: 600px)").matches;
  span.textContent = next.up_to ? (narrow ? t("box.continueGoUpToShort", { credits: boxF(next.credits) })
    : tn("box.continueGoUpTo", next.up_to, { credits: boxF(next.credits), pages: boxF(next.up_to) }))
    : tn("box.continueGo", next.credits, { credits: boxF(next.credits) });
  if (ico) ico.hidden = true;   // (the label begins with ▶)
}
// 💾 Apply (lines.js): the price of the edit as the form now stands, where it costs credits
window.boxApplyLabel = () => kpLabel();   // (web/collect.js: the word, the pages, the price)
// what 💾 Apply costs: the edit it would send now (web/collect.js kpPlan; only a drawing changed: none, so no price). A paid
// edit's boxes and, pricing v2, the fix of a lettered page: together. The view has no `extra` while the project is being
// worked on: the fix's price shows all the same, never a plain "Apply" for an edit that costs credits
window.boxApplyCost = (fields) => (MG.job?.box ? boxEditCost(MG.job, "edit", fields) : 0);
window.boxApplyPaid = (cost) => tn("box.applyPaid", cost, { credits: boxF(cost) });
// + Text box (missed.js): the toolbar button and the card's Add, where one more box on this page costs credits
window.boxAddLabel = (el, p, short) => {
  if (!el || !p) return;
  const cost = MG.job?.box?.extra ? boxEditCost(MG.job, "edit", { page: p.name, addbox: {} }) : 0;
  if (cost > 0) el.textContent = tn(short ? "box.addPaidShort" : "box.addPaid", cost, { credits: boxF(cost) });
};

// ---------------------------------------------------------------- the open project: banner, lines, the final charge
// (one that does not open in this browser asks for no price here: j.lock)
const boxWaits = (j) => !!(j?.box?.quote && !j.lock && j.state === "awaiting" && j.note_code === "quote");
// the quote rest lets pages be hidden (projects.js mgCloudUnfinished): the Worker takes a page action while it waits
window.boxQuoteRest = boxWaits;
// the project's line in the account history (settled: final + what came back), fetched once per state of the project
function boxFinalOf(j) {
  const key = `${j.id}|${j.rev}|${j.state}`;
  if (BOXC.histKey !== key && !BOXC.histBusy && Date.now() - BOXC.histAt > 3000) {
    const me = BOXC.histBusy = {}; BOXC.histKey = key;
    api("/api/account/history").then((h) => { if (BOXC.histBusy === me) BOXC.hist = h; }, () => {}).finally(() => {
      if (BOXC.histBusy !== me) return;   // (the account left the page meanwhile)
      BOXC.histBusy = null; BOXC.histAt = Date.now(); if (MG.job?.id === j.id) boxHeadRender(MG.job); });
  }
  const h = BOXC.hist, line = (h?.projects || []).find((x) => x && x.project === j.id && x.unit === "credit");
  if (!line || line.status !== "settled" || line.final === null || line.final === undefined) return null;
  const back = (h.ledger || []).filter((x) => x && x.project === j.id && x.kind === "release")
    .reduce((s, x) => s + boxWhole(x.credits) + boxWhole(x.free_credits), 0);
  return { credits: boxWhole(line.final), back };
}
function boxHeadRender(j) {
  const box = document.getElementById("box-head");
  if (!box) return;
  const b = boxFeat() && j?.box ? j.box : null;
  const parts = [], shut = window.pwHeadBanner?.(j) || "";   // (what opens it here: keys.js)
  if (shut) parts.push(shut);
  if (b && boxWaits(j)) {
    const q = b.quote;
    parts.push(`<div class="box-banner"><span>${esc(tn("box.quoteBanner", q.new, { credits: boxF(q.credits), boxes: boxF(q.new) }))}</span>
      <button type="button" class="primary sm" id="box-quote-open">${esc(t("box.quoteTitle"))}</button></div>`);
  }
  // the limit ▶ Continue holds beside its number (boxTaskAdd), in the start's own words
  if (b && boxWhole(b.limit) > 0 && document.getElementById("mg-resume")?.hidden === false)
    parts.push(`<p class="mg-hint">${esc(tn("box.startLimit", b.limit, { credits: boxF(b.limit) }))}</p>`);
  // (a project started in an earlier month whose next step costs credits: bought ones pay for it)
  if (b && b.old === true) parts.push(`<p class="mg-hint">${esc(t("box.oldBought"))}</p>`);
  if (b && boxWhole(b.failed_pages) > 0) parts.push(`<p class="mg-hint">${esc(tn("box.cardFailedBack", b.failed_pages, { pages: boxF(b.failed_pages) }))}</p>`);
  const fin = b && j.state === "done" && !mgJobActive(j) ? boxFinalOf(j) : null, end = document.getElementById("mg-src-final");
  if (end) { end.hidden = !fin; end.textContent = fin ? t("box.cardFinal", { credits: boxF(fin.credits), back: boxF(fin.back) }) : ""; }   // (behind the arrow "Source")
  box.hidden = !parts.length;
  // written only when it says something else: the head is drawn every 2 s while any project is at work, and a button
  // replaced between press and release takes the press with it. Another project's button is another one
  const html = parts.join(""), key = `${j?.id || ""}|${html}`;
  if (BOXC.headHtml === key && box.childElementCount === parts.length) return;
  BOXC.headHtml = key; box.innerHTML = html;
  const open = document.getElementById("box-quote-open"), here = document.getElementById("box-open-here");
  if (open) open.onclick = () => boxQuoteOpen();
  if (here) here.onclick = () => pwShow("open");
}
// projects.js mgRenderHead
window.boxRender = () => {
  const j = MG.job;
  boxResumeLabel(j);
  boxHeadRender(j);
  window.boxApplyLabel();
  const q = document.getElementById("box-quote");
  if (q && !q.hidden && BOXC.quoteOf === j.id && boxHideRuns(j)) return;   // (a page is being hidden: the window waits for the new price)
  if (q && !q.hidden && (!boxWaits(j) || BOXC.quoteOf !== j.id)) ovClose("box-quote", false);   // the quote was confirmed or changed elsewhere, or another project is open by now
};
// the account leaves the page (projects.js mgWipe): nothing of its prices stays
window.boxWipe = () => {
  Object.assign(BOXC, { hist: null, histAt: 0, histKey: "", histBusy: null, headHtml: "", quoteOf: "", quoteAsks: "", quoteOpen: "", hides: null, quoteShort: false });
  const q = document.getElementById("box-quote"); if (q) { ovClose("box-quote", false); q.replaceChildren(); }
};

// ---------------------------------------------------------------- the quote dialog
function boxQuoteBox() {
  let box = document.getElementById("box-quote");
  if (!box) {
    box = document.createElement("div"); box.id = "box-quote"; box.className = "overlay"; box.hidden = true;
    document.body.appendChild(box);
    box.addEventListener("click", (e) => { if (e.target === box) ovClose("box-quote"); });
    OV.onClose["box-quote"] = () => { BOXC.hides = null; };   // (put away while a page is being hidden: it does not come back by itself)
  }
  return box;
}
function boxQuoteRender(note = "") {
  const box = boxQuoteBox(), j = MG.job, b = j?.box, q = b?.quote;
  if (!q) { if (!box.hidden) ovClose("box-quote", false); return; }
  BOXC.quoteOf = j.id;
  // a project started in an earlier month is paid from bought credits only: the balance is those
  const old = b.old === true;
  const avail = boxQuoteAvail(b), lacks = Math.max(0, q.credits - avail);
  // too few by the balance this page has: asked anew first (boxQuoteOpen), meanwhile neither "You need" nor a button to buy;
  // no answer (quoteOpen): the old number says nothing, the button works and the Worker decides (402: the account box)
  const asks = lacks > 0 && BOXC.quoteAsks === j.id, open = lacks > 0 && !asks && BOXC.quoteOpen === j.id, short = asks || open ? 0 : lacks;
  BOXC.quoteAvail = avail;
  // the pages with boxes beyond their room (what this confirm translates on them), each with 🙈
  const pages = (j.pages || []).map((p) => {
    const a = p.bx ? boxAfter(p, p.bx) : null;
    return { name: p.name, n: a ? Math.max(0, a.of - boxRoom(p.bx, a)) : 0 };
  })
    .filter((p) => p.n > 0);
  const lines = boxQuoteLines(q, b.price), sofar = boxWhole(b.credits);
  const sells = cloudPacks().length > 0;   // no pack on sale: no button that leads to none, the line of the account box
  const more = !!box.querySelector(".box-quote-more")?.open;   // (drawn again while it is open: the open part stays open)
  const works = BOXC.hides?.id === j.id;   // (a page is being hidden: nothing to press but Later)
  BOXC.quoteShort = short > 0;
  box.innerHTML = `<div class="overlay-box box-quote-in" role="dialog" aria-modal="true" aria-labelledby="box-quote-h2">
    <div class="overlay-head"><h2 id="box-quote-h2">${esc(t("box.quoteTitle"))}</h2></div>
    ${note ? `<p class="box-quote-note" role="status">${esc(note)}</p>` : ""}
    <div class="box-quote-lines">
      <div>${esc(tn("box.quoteSoFar", sofar, { credits: boxF(sofar) }))}</div>
      ${lines.length ? `<table class="box-quote-table"><thead><tr><td></td><th scope="col">${esc(t("box.quoteColCredits"))}</th></tr></thead>
        <tbody>${lines.map((l) => `<tr><td>${esc(l.label)}</td><td class="box-quote-cr">${esc(boxF(l.credits))}</td></tr>`).join("")}</tbody></table>` : ""}
      <div class="box-quote-total"><b>${esc(tn("box.quoteTotal", q.credits, { credits: boxF(q.credits) }))}</b></div>
      ${short ? `<div class="danger-text">${esc(tn("box.quoteShort", short, { short: boxF(short) }))}</div>${sells ? "" : `<div>${esc(t("acct.buySoon"))}</div>`}`
        : asks || open ? "" : `<div>${esc(t("box.quoteBalance", { available: boxF(avail), left: boxF(avail - q.credits) }))}</div>`}
    </div>
    ${old ? `<p class="box-quote-note">${esc(t("box.oldBought"))}</p>` : ""}
    <p class="mg-hint">${esc(t("box.quoteNoRefund"))}</p>
    ${short ? `<p class="mg-hint">${esc(boxMonthReset(sells && !old))}</p>` : ""}
    ${pages.length ? `<details class="box-quote-pages"${short ? " open" : ""}><summary>${esc(t("box.quotePerPage"))}</summary>
      <p class="mg-hint">${esc(t("box.quoteHideHint"))}</p>
      <ul>${pages.map((p) => `<li><span>${esc(mgPageName(p.name))} · ${esc(tn("box.quoteLineText", p.n, { boxes: boxF(p.n) }))}</span>
        <button type="button" class="ghost sm" data-box-hide="${esc(p.name)}"${works ? " disabled" : ""}>${esc(t("pgact.hide"))}</button></li>`).join("")}</ul></details>` : ""}
    <details class="box-quote-pages box-quote-more"${more ? " open" : ""}><summary>${esc(t("rf.details"))}</summary>
      <p class="mg-hint">${esc(t("box.quoteUpper"))} ${esc(t("box.quoteFree"))}</p>
      ${short ? "" : `<p class="mg-hint">${esc(boxMonthReset(sells && !old))}</p>`}
      ${lines.length && q.round ? `<p class="mg-hint">${esc(t("box.quoteRounded"))}</p>` : ""}</details>
    <div class="box-quote-go">
      ${works ? `<button type="button" class="primary" disabled>${esc(t("key.working"))}</button><span class="rd-sr" role="status">${esc(t("key.working"))}</span>`
        : short ? (sells ? `<button type="button" class="primary" id="box-quote-buy">${esc(t("box.quoteBuy"))}</button>` : "")
        : `<button type="button" class="primary" id="box-quote-go"${asks ? " disabled" : ""}>${esc(tn("box.quoteGo", q.credits, { credits: boxF(q.credits) }))}</button>`}
      <button type="button" class="ghost" id="box-quote-later">${esc(t("box.quoteLater"))}</button></div></div>`;
  box.querySelector("#box-quote-later").onclick = () => ovClose("box-quote");
  const go = box.querySelector("#box-quote-go");
  if (go) go.onclick = () => boxQuoteConfirm(go, q);   // (the price on this button, whatever was read since)
  const buy = box.querySelector("#box-quote-buy");
  if (buy) buy.onclick = () => { ovClose("box-quote", false); acctShow({ credits: q.credits, left: avail, from: boxFrom(j) }); };
  box.querySelectorAll("[data-box-hide]").forEach((el) => el.onclick = () => boxQuoteHide(el, el.dataset.boxHide));
}
// which way out the account box names beside buying (boxAcctMsg): pages of this project can be hidden, or there is none
const boxFrom = (j) => ((j?.pages || []).length > 1 ? "quote" : "fix");
// what this project can be paid from (one started in an earlier month: bought credits only)
const boxQuoteAvail = (b) => (b.old === true ? boxWhole(Number(CLOUD.acct?.credits)) : boxWhole(CLOUD.acct?.available));
// the open window drawn again, the focus where it was
function boxQuoteAgain() {
  const box = boxQuoteBox(), el = box.contains(document.activeElement) ? document.activeElement : null, at = el?.id;
  const folds = () => [...box.querySelectorAll("summary")], k = el ? folds().indexOf(el) : -1;
  const per = () => box.querySelector(".box-quote-pages:not(.box-quote-more)"), wide = !!per()?.open, top = box.firstElementChild?.scrollTop || 0, short = BOXC.quoteShort;
  boxQuoteRender(box.querySelector(".box-quote-note[role=status]")?.textContent || "");
  if (box.hidden) return;
  if (per() && (wide || short)) per().open = wide;
  if (box.firstElementChild) box.firstElementChild.scrollTop = top;
  // (never onto the button that pays: a key meant for "Per page" or "Buy credits" would press it)
  if (el) ((at && document.getElementById(at)) || folds()[k] || box.querySelector("#box-quote-later"))?.focus({ preventScroll: true });
}
const boxQuoteShown = (id) => MG.job?.id === id && BOXC.quoteOf === id && !boxQuoteBox().hidden && !QUOTE_SENT.has(id);
// a newer balance (cloud.js cloudAcctLoad): while a project is read, credits for its text boxes are held too, so the balance
// of a moment ago can be far too low
window.boxQuoteAcct = () => {
  const j = MG.job;
  if (!j?.box?.quote || !boxQuoteShown(j.id)) return;
  const said = BOXC.quoteOpen !== j.id; BOXC.quoteOpen = "";
  if (!said || boxQuoteAvail(j.box) !== BOXC.quoteAvail) boxQuoteAgain();
};
function boxQuoteOpen(note = "") {
  if (!boxWaits(MG.job)) return;
  const id = MG.job.id;
  const was = CLOUD.acct;
  BOXC.quoteAsks = boxQuoteAvail(MG.job.box) < (MG.job.box?.quote?.credits || 0) ? id : ""; BOXC.quoteOpen = "";
  boxQuoteRender(note);
  ovOpen("box-quote", true);
  if (BOXC.quoteAsks) Promise.race([cloudAcctLoad(), new Promise((r) => setTimeout(r, 6000))]).catch(() => {}).then(() => {
    if (BOXC.quoteAsks !== id) return;
    BOXC.quoteAsks = ""; BOXC.quoteOpen = CLOUD.acct === was ? id : "";
    if (boxQuoteShown(id)) boxQuoteAgain();
  });
  // (a small window: the focus on "Per page" scrolled the price out of view; the window starts at its top)
  for (const b of [boxQuoteBox(), boxQuoteBox().firstElementChild]) if (b) b.scrollTop = 0;
}
window.boxQuoteOpen = boxQuoteOpen;
const QUOTE_SENT = new Set();   // the projects whose confirm is on its way (the window opened again meanwhile has a new button)
async function boxQuoteConfirm(go, q) {
  const j = MG.job;
  if (j?.id !== BOXC.quoteOf) { ovClose("box-quote", false); return; }   // (the price of another project)
  if (!j.box?.quote || go.disabled || QUOTE_SENT.has(j.id)) return;
  const here = () => MG.job?.id === j.id;
  go.disabled = true; QUOTE_SENT.add(j.id);
  try {
    await cloudTask(j.id, "resume", { quote_ok: { n: q.n, a: q.a } }, null, { quote: { n: q.n, a: q.a, credits: q.credits } });
  } catch (e) {
    QUOTE_SENT.delete(j.id);
    if (e.stale) return;
    go.disabled = false;
    const c = e.body?.code;
    // the project changed since the quote was shown: the new one, in the dialog
    if (e.status === 409 && c === "quote_changed" && Number.isSafeInteger(e.body?.credits)) {
      const b = e.body;
      j.box = { ...j.box, quote: { n: b.n, a: b.a, new: b.new ?? b.n, new_a: b.new_a ?? b.a, read: b.read ?? 0, credits: b.credits } };
      // (the 409 carries numbers only: the lines come with the project's view; without it, the total alone)
      try { const f = await mgFetch(j.id); if (MG.job === j && f?.box?.quote) j.box = f.box; } catch (e2) { /* the total alone */ }
      if (!here()) { toast(tLater(t, "code.quote_changed"), true); return; }   // (its window went with it)
      boxQuoteRender(t("code.quote_changed"));
      return;
    }
    // not enough credits: the account box says how many and what to do (credits held by running projects: said here)
    if (e.status === 402) {
      ovClose("box-quote", false);
      acctShow(c === "not_enough_credits" ? { credits: boxWhole(e.body?.credits), left: boxWhole(e.body?.available), from: boxFrom(j) } : { none: true });
      cloudAcctLoad();
      return;
    }
    if (!here()) { if (!e.cancelled) toast(() => (typeof cryptText === "function" ? cryptText(e) : e.message), true); return; }
    if (!e.cancelled) boxQuoteRender(typeof cryptText === "function" ? cryptText(e) : e.message);
    // (confirmed in another window: the project as it is now, which closes this one)
    if (e.status === 409 && MG.job === j) mgOpen(j.id, true).catch(() => {});
    return;
  }
  if (BOXC.quoteOf === j.id) ovClose("box-quote", false);
  toast(tLater(t, "toast.resumed"), false, 5000);
  try { await mgLoad(); if (here()) await mgOpen(j.id, true); } catch (e) { /* the poll follows the task */ }
  finally { QUOTE_SENT.delete(j.id); }
  cloudAcctLoad();
}
async function boxQuoteHide(el, name) {
  const id = BOXC.quoteOf, j = MG.job;
  if (el.disabled || j?.id !== id || BOXC.hides) return;
  const row = [...boxQuoteBox().querySelectorAll("[data-box-hide]")].indexOf(el);
  const me = BOXC.hides = { id, name, row, rev: Number(j.rev || 0), sent: false, seen: false };
  boxQuoteAgain();
  try { await cloudPageAct(id, name, "hide"); me.sent = true; }
  catch (e) {
    if (BOXC.hides === me) { BOXC.hides = null; if (boxQuoteShown(id)) { boxQuoteAgain(); boxHideFocus(row); } }
    if (!e.stale) toast(() => (typeof cryptText === "function" ? cryptText(e) : e.message), true); return;
  }
  try { await mgLoad(); if (MG.job?.id === id) await mgOpen(id, true); } catch (e) { /* the poll follows the task */ }
}
/** A page is being hidden from the price window (boxRender, at every new state of the project): the window stays, and is drawn
 * once more with the new price when that is there. -> true while it waits for it */
function boxHideRuns(j) {
  const h = BOXC.hides; if (h?.id !== j.id) return false;
  if (!boxWaits(j)) { h.seen = true; if (h.sent && !mgJobActive(j)) BOXC.hides = null; return !!BOXC.hides; }   // (it ended another way: the window closes)
  if (!h.seen && j.pages.some((p) => p.name === h.name) && Number(j.rev || 0) <= h.rev) return true;
  BOXC.hides = null; boxQuoteAgain(); boxHideFocus(h.row);
  return true;
}
// the keyboard stays in the list: on the page that took the place of the hidden one
function boxHideFocus(row) {
  const box = boxQuoteBox(), all = box.querySelectorAll("[data-box-hide]"), on = document.activeElement;
  if (row >= 0 && all.length && (!on || on === document.body || on.id === "box-quote-later")) all[Math.min(row, all.length - 1)].focus({ preventScroll: true });
}

// ---------------------------------------------------------------- the account box in credits (cloud.js acctRender)
// a: GET /api/account (under the box rule: `held`, limits.free_credits_per_month); o = {bought, ex (the soonest
// lapsing lot or null)} -> {chip, title, lines (HTML), buyH, pack(k), buyNote}, or null (not the box rule)
// the account button's words for n credits (web/cloud.js acctChip, acctWait)
window.boxChip = (n) => tn("acct.credits", n, { credits: boxF(n) });
window.boxAcct = (a, o) => {
  if (!boxFeat() || !a) return null;
  const max = boxWhole(Number(a.limits?.free_credits_per_month ?? boxFeat().free ?? 0));
  const avail = boxWhole(Number(a.available)), held = boxWhole(Number(a.held)), paid = boxWhole(Number(a.paid_credits ?? a.credits));
  const ex = o.ex;
  const exVars = ex ? { n: boxF(ex.credits), date: fmtDay(ex.on), days: boxF(ex.days) } : null;
  queueMicrotask(boxFormTexts);   // (the New project form's numbers follow what the account has)
  return { chip: window.boxChip(avail),
    num: acctPut(tn("acct.available", avail, { credits: ACCT_AT }), boxF(avail)),
    free: t("acct.freeMonth", { left: boxF(boxWhole(Number(a.free_left))), free: boxF(max) }),
    bought: o.bought ? esc(t("acct.bought", { credits: buyWord(paid, boxF(paid)) })) : "",
    lines: [
      held > 0 ? esc(tn("acct.heldCredits", held, { credits: boxF(held) })) : "",
      ex ? `<span class="exp-line">${esc(tn(Number(ex.days) === 0 ? "acct.expLineToday" : "acct.expLine", Number(ex.credits), exVars))}</span>` : "",
      // (once: while the box says why it opened, the date is in that message)
      a.free_back && max && !CLOUD.need ? esc(tn("acct.freeBack", max, { free: boxF(max), date: fmtDay(a.free_back) })) : "",
      esc(tCount("cloud.perProject", { n: boxF(a.limits?.pages_per_job), mb: a.limits?.page_mb }, { n: a.limits?.pages_per_job })),
    ],
    buyH: t("box.quoteBuy"), pack: (k) => tn("acct.credits", Number(k.credits), { credits: boxF(k.credits) }), buyNote: t("acct.buyNote") };
};
// why the box opened, in credits: need = {credits, left} | {none: true} (| {n, left} from a page-rule caller) -> the
// lines, or null (not the box rule)
window.boxAcctMsg = (need, a) => {
  if (!boxFeat() || !need) return null;
  const max = boxWhole(Number(a.limits?.free_credits_per_month ?? boxFeat().free ?? 0));
  const want = boxWhole(Number(need.credits ?? need.n));
  const lines = [need.none || !(want > 0) ? t("acct.noneLeft")
    : t("code.not_enough_credits", { credits: boxF(want), available: boxF(boxWhole(Number(need.left ?? a.available))) })];
  if (a.free_back && max) lines.push(tn("acct.freeBack", max, { free: boxF(max), date: fmtDay(a.free_back) }));
  // (pages cannot be added any more once the price waits: they can be hidden; for a correction there is nothing of the kind)
  const buy = { quote: "acct.buyOrHide", fix: "" }[need.from] ?? "acct.buyOr", last = cloudPacks().length ? buy : "acct.buySoon";
  if (last) lines.push(t(last));
  return lines;
};
// cloud.js cloudCheckFiles: the reading of the pictures the Worker can count, against what the account has -> true
// when the account box opened (not enough), false when it fits, null when this is not the box rule's to say
window.boxCheckFiles = (files, o) => {
  if (!boxFeat() || !CLOUD.acct) return null;
  const a = CLOUD.acct, avail = boxWhole(Number(a.available));
  if (avail < 1) { acctShow({ none: true }); return true; }
  const s = boxStartNext(files, o || (typeof mgFormOptions === "function" ? mgFormOptions() : {}));
  if (s.up_to === 0 || (s.known && s.credits > avail)) { acctShow({ credits: s.credits, left: avail }); return true; }
  return false;
};

// ---------------------------------------------------------------- the limit (⚙ Settings and the quote dialog)
// a whole number 0 … 1,000,000 from a field, or null
function boxLimitOf(v) {
  const s = String(v ?? "").trim();
  if (!/^\d{1,7}$/.test(s)) return null;
  const n = Number(s);
  return n <= 1000000 ? n : null;
}
const boxLimitSavedText = (n) => (n > 0 ? tn("box.limitSaved", n, { credits: boxF(n) }) : t("box.limitSavedOff"));
async function boxLimitSave(v) {
  const n = boxLimitOf(v);
  if (n === null) { toast(tLater(t, "box.limitHint"), true); return; }
  try { APP.settings = await putJSON("/api/settings", { form: { quote_limit: n } }); toast(tLater(boxLimitSavedText, n), false, 7000); }
  catch (e) { if (!e.stale) toast(tLater(t, "toast.saveFail", { msg: e.message }), true); }
}
window.boxSetRender = () => {
  const row = document.getElementById("box-set-row");
  if (!row) return;
  row.hidden = !boxFeat();
  if (row.hidden) { row.innerHTML = ""; return; }
  row.innerHTML = `<label for="set-quote-limit">${esc(t("box.limitLabel"))}</label>
    <input type="number" id="set-quote-limit" min="0" max="1000000" step="1" inputmode="numeric" value="${boxLimit()}">
    <div class="hint">${esc(t("box.limitHint"))}</div><div class="hint">${esc(t("box.limitOnce"))}</div>`;
};
// app.js settingsSave: the limit to save, or null (not shown, or not a whole number in range: left as saved)
window.boxSetValue = () => {
  const el = document.getElementById("set-quote-limit");
  return boxFeat() && el && !document.getElementById("box-set-row").hidden ? boxLimitOf(el.value) : null;
};
// app.js settingsSave, after the save: the limit's own line when it changed (else "")
window.boxSetSavedText = (was) => {
  const n = boxLimit();
  return boxFeat() && n !== (Number.isSafeInteger(was) ? was : 0) ? boxLimitSavedText(n) : "";
};
