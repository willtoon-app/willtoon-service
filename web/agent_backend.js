// SPDX-License-Identifier: AGPL-3.0-only
// The tab's back end for the user's own AI agent (route C, docs/MCP.md §10): the methods mcp/tools.mjs needs for the hosted
// tools (reading and editing inside a project; tools.json "routes" holds "hosted"), each done with what the page already
// does, so a request goes exactly the way the page's own button goes:
//   - reading: cloud.js cloudJob (the clear status + the sealed detail, opened here), cloudRows (titles opened here),
//     cloudOpenFile (a sealed picture fetched and opened here);
//   - changing: cloudTask (edit, redo: an envelope sealed to the GPU job; the Worker counts them as for the buttons),
//     cloudPageAct (🙈 🗑 hide / show / delete a page: an edit task the same way), cloudRename (the name sealed here),
//     the clear reader route;
//   - 🎨 a page's drawing: window.drawStore (web/draw_cloud.js: the layers sealed in this tab, stored through upload
//     links), the lettered page through cloudOpenFile; the pixel work itself is mcp/tools.mjs with the shared core.
//   - ↶ ↷ the page's history: window.historySource (web/history_cloud.js: the GPU job's text steps and the drawing steps
//     kept in the sealed drawing JSON, one list), the same the page's Undo / Redo take.
//   - 🔍 📛 find, replace and the names list: the search runs in this tab on the opened detail (mcp/tools.mjs with the
//     shared find core; no request), a pattern in the page's search worker with a time limit (runFind); the change is ONE
//     sealed edit task for all pages (editMany), on a service whose GPU job knows it (features.edits).
//   - ☑ the marked lines: window.markStore (web/marks_cloud.js: one object sealed in this tab) for list_marked_lines
//     and reply_to_mark; an edit of marked lines is told to it (window.marks.agentChanged), and it marks them done once
//     the edit task has ended and the lines really changed.
// Nothing here keeps what it read. Every edit task a tool sends carries who "agent", and a drawing tool's save is stored
// as the agent's step: the page's history labels them "Agent".
// The page's functions are globals of its classic scripts (app.js, cloud.js, keys.js, projects.js, draw.js), looked up
// when a method runs. Errors become ToolError codes of docs/MCP.md "Errors" with the Worker's English sentence (it never
// holds content), not the page's translated one: the agent's model reads it.
import { ToolError } from "./mcp/tools.mjs";
import * as D from "./mcp/draw_core.mjs";
import { whoBackend, ownTranslatorGate, agentPagePic } from "./agent_backend_who.js";

const enc = encodeURIComponent;

/** Any failure of the page's functions -> a ToolError the agent can act on. */
export function toolErr(e) {
  if (e instanceof ToolError) return e;
  if (e?.short) e = e.short;   // (too few credits: the tab's account box says it, cloud.js cloudTask; the agent gets the refusal itself)
  if (e?.stale) return new ToolError("not_signed_in", "the Willtoon tab signed out or changed account; nothing more was done");
  if (e?.cancelled) return new ToolError("refused", "the person did not accept the price shown in their tab: nothing was sent, changed or charged; ask them before you try it again");
  if (typeof WTCrypto !== "undefined" && e instanceof WTCrypto.CryptError)
    return new ToolError("locked", `this project does not open in this tab (${e.code})`);
  const st = Number(e?.status || 0), b = e?.body && typeof e.body === "object" ? e.body : {};
  const say = typeof b.error === "string" && b.error ? b.error : "";
  if (st === 404) return new ToolError("not_found", say || "no such project");
  if (st === 402) return new ToolError("credits", say || "not enough credits left in the account");
  if (st === 429) return new ToolError("limit", say || "a limit of the hosted service was reached; try again later");
  if (st === 409 && b.code === "busy") return new ToolError("busy", say);
  if (st === 401) return new ToolError("not_signed_in", "the Willtoon tab is signed out; the person must sign in there again");
  if (st >= 500) return new ToolError("server_error", say || `the Willtoon service failed (${st})`);
  if (st >= 400) return new ToolError("refused", say || `the Willtoon service refused it (${st})`);
  if (e instanceof TypeError) return new ToolError("server_unreachable", "the Willtoon service did not answer the tab");
  return new ToolError("server_error", "the Willtoon tab failed to do it");
}

const off = (what) => () => { throw new ToolError("not_available", `${what} is not available on the hosted service`); };

// ---------------------------------------------------------------- ☑ the marked lines (web/marks_cloud.js)
const markStoreOf = () => {
  const s = typeof window !== "undefined" ? window.markStore : null;
  if (!s || !s.hosted) throw new ToolError("not_available", "the marked lines are not available in this tab");
  return s;
};
/** A failure of the marks store -> a ToolError in English. */
function markErr(e) {
  if (e instanceof ToolError) return e;
  const c = typeof e?.code === "string" ? e.code : "";
  if (c === "not_found" || c === "no_line" || c === "no_page") return new ToolError("not_found", e.message);
  if (c === "bad_input" || c === "too_long") return new ToolError("bad_arguments", e.message);
  if (c === "not_allowed") return new ToolError("refused", e.message);
  if (c === "unsafe") return new ToolError("server_error", "the stored marked lines are an older copy and were not loaded; try again in a moment");
  if (c === "too_many") return new ToolError("limit", "this project holds as many marked lines as it may");
  if (e?.body?.code === "rate_limited_marks") return new ToolError("limit", "too many changes of the marked lines in a short time; try again in a minute");
  return toolErr(e);
}
/** An agent's edit task was taken: the marks of the lines it sets itself (not the ones it only sends to the translator
 * again) are done when the task has ended and the lines changed. Never throws: a mark is a note beside the work. */
function marksFollow(id, page, units, job) {
  try {
    const ids = (Array.isArray(units) ? units : []).filter((u) => u && typeof u === "object" && u.retranslate !== true).map((u) => Number(u.id)).filter(Number.isInteger);
    if (!ids.length || typeof window.marks?.agentChanged !== "function") return;
    const p = job?.id === id ? (job.pages || []).find((x) => x.name === page) : null;
    Promise.resolve(window.marks.agentChanged(page, ids, { projectId: id, ...(p ? { before: p.units, job } : {}) })).catch(() => {});
  } catch (e) { /* the marks stay as they are */ }
}

/** The page shows what an agent changed: the list, and the open project when it is the one changed. */
async function pageFollows(id) {
  try {
    await mgLoad();
    if (MG.job?.id !== id) return;
    // the person's own unsaved lines stay in the boxes (projects.js mgRefresh draws only the head while something is unsaved)
    if (MG.dirty.size) await mgRefresh(); else await mgOpen(id, true);
  } catch (e) { /* the page catches up at its next poll */ }
}

// ---------------------------------------------------------------- 🎨 the page's drawing
// The engine module of the page's editor: its exact PNG reader (a canvas would round half-transparent colours). Loaded on
// the first drawing call only.
let ENGINE = null;
const engine = () => (ENGINE ||= import("./draw_worker.mjs"));
const DRAW_CRYPT = ["auth", "bad_format", "truncated", "bad_args", "no_storage"];

/** A failure of the drawing store (web/draw_cloud.js codes) -> a ToolError in English. */
function drawErr(e, page) {
  if (e instanceof ToolError) return e;
  const c = typeof e?.code === "string" ? e.code : "", say = typeof e?.body?.error === "string" && e.body.error ? e.body.error : "";
  if (c === "stale") return new ToolError("stale", `the drawing of page ${page} changed meanwhile: read it again (get_page_drawing or list_fill_areas), then repeat the call`);
  if (e?.stale) return toolErr(e);
  if (c === "draw_wait") return new ToolError("busy", `the project is being worked on right now (or an undo / redo of page ${page} is on its way), so a drawing change cannot be placed in the page's history yet: wait_for_project, then repeat the call`);
  if (c === "stamp_failed") return new ToolError("server_error", `the history of page ${page} could not be read, so nothing was saved; try again in a moment`);
  if (c === "draw_steps_full") return new ToolError("limit", `page ${page} holds as many kept drawing steps as it may; try again in a moment`);
  if (c === "wrong_key") return new ToolError("locked", "this project opens only in the browser where it was made; its drawing does not open in this tab");
  if (c === "replayed") return new ToolError("server_error", `the store served an older copy of page ${page}'s drawing; try again in a moment`);
  if (DRAW_CRYPT.includes(c)) return new ToolError("server_error", `page ${page}'s stored drawing does not open in the tab (${c})`);
  if (c === "draw_too_large" || c === "too_large") return new ToolError("too_big", say || "a layer of the drawing is over the store's limit (24 MB a layer)");
  if (c === "draw_full") return new ToolError("limit", say || "the account's room for drawings is full");
  if (c === "rate_limited_draw") return new ToolError("limit", say || "too many drawing changes in a short time; try again later");
  if (c === "deleting") return new ToolError("not_found", say || "the project is being deleted");
  if (c === "upload_failed") return new ToolError("server_unreachable", "the drawing could not be uploaded from the tab");
  if (["bad_page", "bad_part", "bad_draw_size", "bad_size", "bad_picture"].includes(c)) return new ToolError("server_error", say || `the store refused the drawing (${c})`);
  return toolErr(e);
}
const drawStoreOf = () => {
  const s = typeof window !== "undefined" ? window.drawStore : null;
  if (!s || !s.hosted) throw new ToolError("not_available", "the page's drawing is not available in this tab");
  return s;
};
/** The page's drawing editor (web/draw.js) when it holds this page, else null. */
function drawEditor(id, page) {
  try { const ed = typeof DR !== "undefined" ? DR.ed : null; return ed && ed.job === id && ed.page === page ? ed : null; } catch (e) { return null; }
}
/** The person draws on this page right now (unsaved): the agent waits, as for the lines (edit). */
function notWhileDrawing(id, page) {
  const ed = drawEditor(id, page);
  if (ed && typeof drDirty === "function" && drDirty(ed))
    throw new ToolError("user_editing", `the person is drawing on page ${page} in the tab right now (not saved yet); ask them to save it (💾) or close the drawing, then try again`);
}
/** After an agent's drawing change the page shows it: the viewer's layers are read again, and an open editor without
 * unsaved drawing loads the new state (one with unsaved drawing is refused above, and its own 💾 Save would answer
 * "changed meanwhile" and ask the person: nothing is overwritten silently). */
function drawFollows(id, page) {
  try {
    if (typeof drForget === "function") drForget(id, page);
    const show = () => { try { if (MG.job?.id === id && typeof drOverlays === "function") drOverlays(document.body); } catch (e) { /* not drawn */ } };
    const ed = drawEditor(id, page);
    if (ed && typeof drQ === "function" && typeof drReload === "function")
      drQ(async () => { if (DR.ed === ed && ed.ready && !drDirty(ed)) await drReload(); show(); }).catch(() => {});
    else show();
  } catch (e) { /* the page catches up when it draws itself again */ }
}
/** A picture as RGBA {width, height, data}: ImageData and {width, height, data} as they are, a PNG (bytes or Blob) through
 * the exact reader, else through a canvas. */
async function rgbaOf(v) {
  if (!v) return null;
  if (v.data && v.width) return { width: v.width, height: v.height, data: v.data };
  const bytes = v instanceof Blob ? new Uint8Array(await v.arrayBuffer()) : v;
  let p = null;
  try { p = await (await engine()).pngDecode(bytes); } catch (e) { p = null; }
  if (p) return p;
  const bm = await createImageBitmap(new Blob([bytes]), { premultiplyAlpha: "none", colorSpaceConversion: "none" });
  const c = document.createElement("canvas"); c.width = bm.width; c.height = bm.height;
  const x = c.getContext("2d", { willReadFrequently: true }); x.drawImage(bm, 0, 0); bm.close?.();
  const d = x.getImageData(0, 0, c.width, c.height);
  return { width: d.width, height: d.height, data: d.data };
}

// ---------------------------------------------------------------- ↶ ↷ the page's history (web/history_cloud.js)
const HIST_CODES = ["history_locked", "no_undo", "no_redo", "undo_paused"];
const histSource = () => {
  const s = typeof window !== "undefined" ? window.historySource : null;
  if (!s || !s.online) throw new ToolError("not_available", "the page's history is not available in this tab");
  return s;
};
/** A refusal of the history -> its ToolError (mcp/tools.mjs words it; history_locked carries the reason). */
function histErr(e) {
  if (e instanceof ToolError) return e;
  if (HIST_CODES.includes(e?.code))
    return new ToolError(e.code, e.code, e.code === "history_locked" ? { locked: e.locked || "running" } : undefined);
  if (e?.code === "stale") return new ToolError("stale", "the page's drawing changed meanwhile: read the history again, then repeat the call");
  return toolErr(e);
}
const isDrawStep = (s) => !!s && (s.what === "draw" || s.what === "draw_clear");
/** One step back or forward, as the page's own buttons take it (o.who "agent": the edit task carries it). A text step is
 * one edit task to the GPU job (answered queued: the page is lettered again there; wait_for_project follows it); a drawing
 * step is put back in the drawing store at once. The page shows the result. */
async function historyMove(id, page, dir) {
  let r;
  try { r = await histSource()[dir](id, page, { who: "agent" }); } catch (e) { throw histErr(e); }
  // (an undo that called the model's unfinished work off moved no step: a text task, as a text step)
  const s = r?.steps && !r.cancelled ? (dir === "undo" ? r.steps[r.cursor] : r.steps[r.cursor - 1]) : null;
  if (isDrawStep(s)) drawFollows(id, page);
  else await pageFollows(id);
  return r;
}

// ---------------------------------------------------------------- 🔍 a search with a pattern, off the page's thread
// A regular expression an agent sends can run for a very long time on some text, and on this thread it would freeze
// the person's tab. So a pattern search runs in the page's search worker (web/find_worker.mjs: a module worker over
// mcp/find_core.mjs), which is ended after FIND_LIMIT_MS: slow_pattern. Messages, as the drawing worker's:
// {id, op, args} -> {id, ok: true, r} | {id, ok: false, code, message}; op = "findInProject" | "replacePlan".
// A tab whose worker does not load never runs a pattern on its own thread: not_available (plain searches still work).
const FIND_LIMIT_MS = 3000;
function runFind(op, args) {
  return new Promise((ok, bad) => {
    let w = null, timer = null, over = false;
    const end = (fn, v) => { if (over) return; over = true; clearTimeout(timer); try { w?.terminate(); } catch (e) { /* gone */ } fn(v); };
    const none = () => new ToolError("not_available", "a search with a pattern is not available in this tab right now (its search worker did not start); search without regex");
    try { w = new Worker(new URL("./find_worker.mjs", import.meta.url), { type: "module" }); } catch (e) { bad(none()); return; }
    timer = setTimeout(() => end(bad, Object.assign(new Error("the pattern takes too long"), { code: "slow_pattern" })), FIND_LIMIT_MS);
    w.onmessage = (e) => {
      const m = e.data;
      if (!m || m.id !== 1) return;
      if (m.ok) end(ok, m.r); else end(bad, Object.assign(new Error(String(m.message || "the search failed")), { code: String(m.code || "") }));
    };
    w.onerror = (e) => { e.preventDefault?.(); end(bad, none()); };
    w.postMessage({ id: 1, op, args });
  });
}

/** The back end for one request. o.scope: "*" (all projects), one project id or a list of them (who_core.js scopeIds):
 * the list then shows only those. o.pictures: may this request see page pictures (agent.js picsFor; undefined = the
 * caller checks it itself, as before). o.level: the address's picture level ("agent_pages": only the pictures of the
 * pages its agent translates, checked again where a picture is fetched). */
export function tabBackend(o = {}) {
  const scope = o.scope || "*";
  const guard = (fn) => async (...a) => { try { return await fn(...a); } catch (e) { throw toolErr(e); } };
  const inScope = (id) => (window.WhoCore ? window.WhoCore.inScope(scope, id) : scope === "*" || id === scope);
  // this request's reads: the project (its pages' sizes) and, per page, the drawing as drawLoad read it (what a change
  // replaces, kept for undo)
  const seen = { job: null, draw: new Map() };
  const pageRow = (id, page) => (seen.job?.id === id ? (seen.job.pages || []).find((p) => p.name === page) : null) || null;
  /** the lettered page + the stored layers, opened in the tab */
  async function drawLoad(id, page) {
    let st, pg;
    try {
      st = await drawStoreOf().load(id, page, { raw: true });
      pg = await rgbaOf(await cloudOpenFile(`/api/projects/${enc(id)}/file/out/${enc(page)}`));
    } catch (e) { throw drawErr(e, page); }
    const W = pg.width, H = pg.height;
    let stale = !!(st.rev > 0 && st.w && st.h && (st.w !== W || st.h !== H)), mul = null, top = null;
    if (!stale) {
      mul = await rgbaOf(st.layers?.mul); top = await rgbaOf(st.layers?.top);
      if ((mul && (mul.width !== W || mul.height !== H)) || (top && (top.width !== W || top.height !== H))) stale = true;
    }
    if (stale) mul = top = null;   // layers of another page size: the next change replaces them
    const frames = Array.isArray(st.frames) ? st.frames : [];
    const parts = D.DRAW_PARTS.filter((k) => st.layers?.[k]);
    // (undo: answered from the page's history by mcp/tools.mjs; the store keeps the drawing steps itself)
    const s = { rev: st.rev, size: [W, H], frames, parts, undo: false, stale_size: stale, page: pg, mul, top,
      mismatch: st.mismatch || [] };
    seen.draw.set(page, s);
    return s;
  }
  /** b: {base_rev, frames?, mul?, top?, frames_png?, what?} (a picture, null = remove, left out = unchanged) -> {rev}; the
   * store keeps it as the agent's step of the page's history ("draw", or "draw_clear" for a removal) */
  async function drawSave(id, page, b) {
    notWhileDrawing(id, page);
    let s = seen.draw.get(page);
    if (!s || s.rev !== b.base_rev) s = await drawLoad(id, page);
    const layers = {};
    if (b.mul !== undefined) layers.mul = b.mul;
    if (b.top !== undefined) layers.top = b.top;
    if (b.frames_png !== undefined) layers.frames = b.frames_png;
    if (s.mismatch.length) {   // a layer was left out on reading (it did not match the stored list): all is written whole again
      if (layers.mul === undefined) layers.mul = s.mul;
      if (layers.top === undefined) layers.top = s.top;
      if (layers.frames === undefined) { const f = b.frames ?? s.frames; layers.frames = f.length ? D.renderFrames(s.size[0], s.size[1], f) : null; }
    }
    let r;
    try {
      r = await drawStoreOf().save(id, page, { base_rev: b.base_rev, w: s.size[0], h: s.size[1], frames: b.frames, layers,
        who: "agent", what: b.what === "draw_clear" ? "draw_clear" : "draw" });
    } catch (e) { throw drawErr(e, page); }
    seen.draw.delete(page);
    drawFollows(id, page);
    return { rev: r.rev };
  }
  const be = {
    info: guard(async () => APP.info || (APP.info = await api("/api/info"))),
    listProjects: guard(async () => {
      const list = await api("/api/projects");
      list.jobs = (list.jobs || []).filter((j) => inScope(j.id));   // a one-project link sees that project only
      await cloudRows(list.jobs);
      return { jobs: list.jobs, current: list.current && inScope(list.current) ? list.current : null, queue: (list.queue || []).filter(inScope) };
    }),
    project: guard(async (id) => {
      if (!inScope(id)) throw new ToolError("not_found", `no project ${id}`);
      const j = await cloudJob(id);
      if (j.lock) throw new ToolError("locked", `project ${id} opens only in the browser where it was made; it does not open in this tab`);
      seen.job = j;
      return j;
    }),
    picture: guard(async (id, kind, name) => {
      if (!inScope(id)) throw new ToolError("not_found", `no project ${id}`);
      if (o.pictures === false) throw new ToolError("pictures_off", "the user has not allowed this agent to see the pictures; work with get_page_lines");
      if (o.level === "agent_pages") agentPagePic(o.level, seen.job?.id === id ? seen.job : await be.project(id), kind, name);   // T16, before the fetch
      const p = `/api/projects/${enc(id)}/file/${kind}/${enc(name)}`;
      return { bytes: await cloudOpenFile(p), mimeType: cloudObjOf(p).type };
    }),
    // units may carry `box` (a line's frame) and `panels` the page's panel frames (undefined = unchanged, null = the
    // detector's): the same sealed body as the page's 💾 Apply (projects.js mgApply), so the frames travel the same way
    edit: guard(async (id, page, units, panels) => {
      // the person is changing this very page by hand: a 💾 Apply later would put back the old lines, so the agent waits
      const i = MG.job?.id === id ? MG.job.pages.findIndex((p) => p.name === page) : -1;
      if (i >= 0 && MG.dirty.has(i))
        throw new ToolError("user_editing", `the person is editing page ${page} in the tab right now; ask them to save it, then try again`);
      ownTranslatorGate(seen.job?.id === id ? seen.job : null, page, "edit", { units });   // (T17: never this app's translator on a page that is not this app's)
      // who "agent": the page's history labels the step this edit makes as the agent's
      const r = await cloudTask(id, "edit", { page, units, ...(panels !== undefined ? { panels } : {}), who: "agent" });
      marksFollow(id, page, units, seen.job);
      await pageFollows(id);
      return r;
    }),
    // 🔍 📛 the multi-page edit (find and replace, a name change): ONE sealed edit task whose fields hold every page's
    // lines (`edits`: [{page, units: [{id, tr, was}]}]; an empty list when only the names list changes), the step's
    // kind and the names part; the GPU job changes a line only while it still reads `was` and letters the changed
    // pages. Only on a service whose GPU job knows it (features.edits; else mcp/tools.mjs sends one page's own edit).
    // b = {what: "replace" | "names", pages?, names?}
    editMany: guard(async (id, b) => {
      if (!inScope(id)) throw new ToolError("not_found", `no project ${id}`);
      const info = APP.info || (APP.info = await api("/api/info"));
      if (!info.features?.edits)
        throw new ToolError("not_available", "the hosted service cannot change several pages or the proper nouns in one task yet");
      const pages = Array.isArray(b?.pages) ? b.pages : [];
      // the person is changing one of these pages by hand: a 💾 Apply later would put back the old lines, so the agent waits
      const mine = MG.job?.id === id ? pages.filter((p) => MG.dirty.has(MG.job.pages.findIndex((x) => x.name === p.page))).map((p) => p.page) : [];
      if (mine.length)
        throw new ToolError("user_editing", `the person is editing page ${mine.join(", ")} in the tab right now; ask them to save it, then try again`);
      await cloudTask(id, "edit", { edits: pages, what: b?.what === "names" ? "names" : "replace", ...(b?.names ? { names: b.names } : {}), who: "agent" });
      for (const p of pages) marksFollow(id, p?.page, p?.units, seen.job);
      await pageFollows(id);
      return { lettering: pages.length ? "queued" : "none" };   // (the task's own answer comes with the next detail)
    }),
    runFind,
    // ↶ ↷ the page's history: the merged list (the GPU job's text steps, the drawing steps) as the page shows it
    history: async (id, page) => {
      if (!inScope(id)) throw new ToolError("not_found", `no project ${id}`);
      try { return await histSource().get(id, page, { fresh: true }); } catch (e) { throw histErr(e); }
    },
    historyUndo: (id, page) => (inScope(id) ? historyMove(id, page, "undo") : Promise.reject(new ToolError("not_found", `no project ${id}`))),
    historyRedo: (id, page) => (inScope(id) ? historyMove(id, page, "redo") : Promise.reject(new ToolError("not_found", `no project ${id}`))),
    redo: guard(async (id, page, what) => {
      const job = seen.job?.id === id ? seen.job : null;
      // (the GPU job refuses it too, but only once the task ran: said at once, as the local app answers)
      if (what === "translate" && window.rpNothing?.(job?.pages?.find((p) => p.name === page)))
        throw new ToolError("refused", `page ${page} has no original text to translate: nothing was sent, changed or charged`);
      ownTranslatorGate(job, page, "redo", { what });   // (T17)
      const r = await cloudTask(id, "redo", { page, what }); await pageFollows(id); return r;
    }),
    // 🙈 🗑 a page hidden, shown again or deleted for good (cloud.js cloudPageAct: one sealed edit task {page, page_action,
    // confirm?, who: "agent"}; a delete's drawing is removed by this tab once the task ended). The answer says the page as
    // it will be when the queued task is done (mcp/tools.mjs reads hidden, hidden_pages, pages).
    pageAction: guard(async (id, page, action) => {
      if (!inScope(id)) throw new ToolError("not_found", `no project ${id}`);
      // the person is changing this very page by hand: the action moves the pages' places, so the agent waits
      const i = MG.job?.id === id ? MG.job.pages.findIndex((p) => p.name === page) : -1;
      if (i >= 0 && MG.dirty.has(i))
        throw new ToolError("user_editing", `the person is editing page ${page} in the tab right now; ask them to save it, then try again`);
      const j = seen.job?.id === id ? seen.job : await cloudJob(id);
      // (the GPU job refuses it too, but only once the task ran: said at once, as the local app answers)
      if (action === "delete" && j.pages.length <= 1)
        throw new ToolError("refused", `page ${page} is the project's only page: a project keeps one; delete the project instead`);
      await cloudPageAct(id, page, action, { who: "agent", job: j });
      await pageFollows(id);
      if (action === "delete") return { page, deleted: true, pages: j.pages.filter((p) => p.name !== page).length, queued: 1 };
      const hidden = action === "hide";
      const hidden_pages = j.pages.filter((p) => (p.name === page ? hidden : p.hidden === true)).length;
      return { page, hidden, hidden_pages, queued: 1 };
    }),
    rename: guard(async (id, title) => {
      const r = await cloudRename(id, title);
      if (MG.job?.id === id) { MG.job.title = r.title; try { mgRenderHead(); } catch (e) { /* not drawn */ } }
      const row = MG.jobs.find((j) => j.id === id); if (row) row.title = r.title;
      try { mgRenderJobs(); } catch (e) { /* not drawn */ }
      return r;
    }),
    reader: guard(async (id, patch) => {
      const r = await postJSON(`/api/projects/${enc(id)}/reader`, patch);
      // (🈯 the direction of a project changed to its pages' language is in the sealed detail: cloud.js cloudSpoken)
      if (r?.reader && !r.reader.turned) r.reader = { ...r.reader, rtl: !!(await cloudJob(id)).reader.rtl };
      if (MG.job?.id === id && r?.reader) {
        MG.job.reader = r.reader; MG.rtl = MGR.rtl = !!r.reader.rtl; MGR.strip = !!r.reader.strip;
        try { mgRender(); mgrSync(); } catch (e) { /* not drawn */ }
      }
      return r;
    }),
    // 🎨 a page's drawing (docs/MCP.md §10): read and stored through window.drawStore, as the page's editor does; makeTools
    // has checked the project (scope, lock) and the page (lettered, size) before any of these runs
    drawInfo: guard(async (id, page) => {
      let st;
      try { st = await drawStoreOf().load(id, page, { raw: true }); } catch (e) { throw drawErr(e, page); }
      const p = pageRow(id, page), parts = D.DRAW_PARTS.filter((k) => st.layers?.[k]);
      const size = p?.w && p?.h ? [p.w, p.h] : st.w && st.h ? [st.w, st.h] : null;
      return { rev: st.rev, size, frames: Array.isArray(st.frames) ? st.frames : [], parts, undo: false,
        stale_size: !!(size && st.rev > 0 && st.w && st.h && (parts.length || (st.frames || []).length) && (st.w !== size[0] || st.h !== size[1])) };
    }),
    drawLoad: guard(drawLoad),
    drawSave: guard(drawSave),
    // undo_drawing: the same as the local one, a narrow alias of undo: only when the page's newest step is a drawing step
    // that is not undone (nothing undone after it), else nothing_to_do -> the history after it
    drawUndo: async (id, page, rev) => {
      notWhileDrawing(id, page);
      let v;
      try { v = await histSource().get(id, page, { fresh: true }); } catch (e) { throw histErr(e); }
      if (v.locked) throw new ToolError("history_locked", "history_locked", { locked: v.locked });
      if (!(v.cursor > 0 && v.cursor === v.steps.length && isDrawStep(v.steps[v.cursor - 1])))
        throw new ToolError("nothing_to_do", `the newest step of page ${page} is not a drawing step that can be undone`);
      if (rev != null) {   // only the caller's own step: the drawing must still have the rev that step answered
        let st;
        try { st = await drawStoreOf().load(id, page, { raw: true }); } catch (e) { throw drawErr(e, page); }
        if (st.rev !== rev) throw new ToolError("stale", `the drawing of page ${page} changed meanwhile`);
      }
      return historyMove(id, page, "undo");
    },
    // 🗑 stored as an empty drawing against the rev just read (one step "draw_clear" of the page's history, so undo brings
    // it back; a change made meanwhile is not removed unseen: read once more, then stale, as every other change)
    drawClear: guard(async (id, page) => {
      notWhileDrawing(id, page);
      for (let k = 0; ; k++) {
        const s = await drawLoad(id, page);
        if (!s.parts.length && !s.frames.length) return { rev: s.rev, removed: false };
        try { return { ...(await drawSave(id, page, { base_rev: s.rev, frames: [], mul: null, top: null, frames_png: null, what: "draw_clear" })), removed: true }; }
        catch (e) { if (e?.code !== "stale" || k >= 1) throw e; }
      }
    }),
    // ☑ the marked lines: the set as the page reads it (what this tab's own finished edits made of the marks first),
    // and the agent's answer to one mark
    marks: async (id) => {
      if (!inScope(id)) throw new ToolError("not_found", `no project ${id}`);
      try { const s = markStoreOf(); return await (s.forAgent ? s.forAgent(id) : s.load(id)); } catch (e) { throw markErr(e); }
    },
    markReply: async (id, page, line, text) => {
      if (!inScope(id)) throw new ToolError("not_found", `no project ${id}`);
      try { return await markStoreOf().reply(id, page, line, text); } catch (e) { throw markErr(e); }
    },
    // list_projects puts the starred projects first and follows the own order, as the page does (read only)
    favorites: guard(() => api("/api/favorites")),
    orders: guard(() => api("/api/orders")),
    // the local app's tools (not "hosted" in tools.json; makeTools never offers them here)
    links: off("changing source links"), stop: off("stopping a project"), resume: off("continuing a project"),
    remove: off("deleting a project"), exportProject: off("downloading a project"), setFavorite: off("starring"),
    orderFavorites: off("ordering"), setOrders: off("ordering"), settings: off("the settings"), putSettings: off("the settings"),
    llm: off("the translator model's state"), llmStop: off("unloading the translator model"), create: off("adding a project"),
  };
  // 🤖 who translates (agent_backend_who.js): the agent's lettering, a crop of a page picture, an added text box
  return Object.assign(be, whoBackend({ inScope, guard, pictures: o.pictures === true, level: o.level || "", follow: pageFollows,
    project: async (id) => (seen.job?.id === id ? seen.job : be.project(id)) }));
}
