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
