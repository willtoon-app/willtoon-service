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
