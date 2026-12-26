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
