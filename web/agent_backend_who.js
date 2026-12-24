// SPDX-License-Identifier: AGPL-3.0-only
// The tab's back end for the user's own AI agent, the part of "who translates" (web/agent_backend.js spreads
// these methods into the object mcp/tools.mjs works with). An agent that translates and letters a project's pages:
//   - letter(id, body): the agent's lines and their lettering, body = {pages: [{page, lines: [{id, tr?, was?,
//     lettering?}]}]} (the ONE body of the local route too). Here it travels as ONE edit task sealed to the GPU job,
//     fields {letter: body, who: "agent"} (cloud.js cloudTask): the Worker and the relay see an edit task of a project and
//     nothing of it. The GPU job checks the body again (deploy/pipeline.py _check_letter) and the app's core writes it.
//     A service that takes no agent's lettering (no features.letter) still takes new translations alone: several pages
//     as ONE many-page edit {edits: [{page, units: [{id, tr, was}]}], what: "edit", who: "agent"} (features.edits_full),
//     one page as that page's own edit. One task, one fix, its price asked once (web/box_cloud.js).
//   - crop(id, kind, name, rect, maxSide): a part of one page picture as RGBA, for the review sheet the agent's review
//     tool composes (mcp/review_core.mjs). The sealed picture is fetched and opened in this tab exactly as for the
//     person's own view; only the rectangle's pixels are handed to the tool. Never without the address's picture right.
//   - addBox(id, page, {box, src?, tr?, kind?, dry?}): a text box the detector missed, the page's own sealed "+ Text
//     box" task with who "agent". No preview on the hosted service (dry -> not_available).
//   - encodePNG(picture): RGBA -> PNG bytes in the browser (the shared core's PNG writer runs only under Node).
// T17: on a page that is not this app's (the agent's, the person's, undecided) this app's own translator is never asked:
// a box there needs its translated line, and redo / edit refuse what would ask the translator (ownTranslatorGate).
// Nothing here keeps what it read.
import { ToolError } from "./mcp/tools.mjs";

const enc = encodeURIComponent;
const CROP_KINDS = ["src", "out", "clean"];
const CROP_MAX_SIDE = 2048, CROP_MIN_SIDE = 16;
const isObj = (v) => !!v && typeof v === "object" && !Array.isArray(v);
const LETTER_LINES = 500, LETTER_BYTES = 200 * 1024;   // one lettering task (deploy/pipeline.py LETTER_LINES / LETTER_BYTES)
/** The person is changing these pages by hand right now (unsaved lines): -> their names. */
function editing(id, pages) {
  if (typeof MG === "undefined" || MG.job?.id !== id) return [];
  return pages.filter((p) => MG.dirty.has(MG.job.pages.findIndex((x) => x.name === p)));
}
/** ☑ marked lines: an agent's task changed these lines; their marks are settled when it has ended. Never
 * throws: a mark is a note beside the work. */
function marksTold(id, page, ids, job) {
  try {
    if (!ids.length || typeof window.marks?.agentChanged !== "function") return;
    const p = job?.id === id ? (job.pages || []).find((x) => x.name === page) : null;
    Promise.resolve(window.marks.agentChanged(page, ids, { projectId: id, ...(p ? { before: p.units, job } : {}) })).catch(() => {});
  } catch (e) { /* the marks stay as they are */ }
}
const features = async () => (APP.info || (APP.info = await api("/api/info"))).features || {};
const left = (r) => (Number.isSafeInteger(r?.tasks_left_today) ? { tasks_left_today: r.tasks_left_today } : {});

/** RGBA {width, height, data} -> PNG bytes (Uint8Array), with the colours as they are (no colour management). */
export async function encodePNG(pic) {
  const w = pic?.width | 0, h = pic?.height | 0;
  if (!(w > 0 && h > 0) || !pic.data || pic.data.length !== w * h * 4) throw new ToolError("server_error", "the tab could not make that picture");
  const img = new ImageData(new Uint8ClampedArray(pic.data.buffer, pic.data.byteOffset, pic.data.length), w, h);
  let blob;
  if (typeof OffscreenCanvas !== "undefined") {
    const c = new OffscreenCanvas(w, h);
    c.getContext("2d").putImageData(img, 0, 0);
    blob = await c.convertToBlob({ type: "image/png" });
  } else {
    const c = document.createElement("canvas"); c.width = w; c.height = h;
    c.getContext("2d").putImageData(img, 0, 0);
    blob = await new Promise((ok, bad) => c.toBlob((b) => (b ? ok(b) : bad(new Error("no picture"))), "image/png"));
  }
  return new Uint8Array(await blob.arrayBuffer());
}

/** The rectangle [x0, y0, x1, y1] inside a w × h picture, whole pixels; null when nothing of it is inside. */
export function cropRect(rect, w, h) {
  if (!Array.isArray(rect) || rect.length !== 4 || !rect.every((v) => Number.isFinite(v))) return null;
  const x0 = Math.max(0, Math.min(w, Math.floor(Math.min(rect[0], rect[2])))), x1 = Math.max(0, Math.min(w, Math.ceil(Math.max(rect[0], rect[2]))));
  const y0 = Math.max(0, Math.min(h, Math.floor(Math.min(rect[1], rect[3])))), y1 = Math.max(0, Math.min(h, Math.ceil(Math.max(rect[1], rect[3]))));
  return x1 > x0 && y1 > y0 ? [x0, y0, x1, y1] : null;
}
/** The size a crop is handed out in: its longer side at most maxSide, never enlarged. */
export function cropSize(w, h, maxSide) {
  const most = Math.max(CROP_MIN_SIDE, Math.min(CROP_MAX_SIDE, Number.isFinite(maxSide) ? Math.floor(maxSide) : 512));
  const k = Math.min(1, most / Math.max(w, h));
  return [Math.max(1, Math.round(w * k)), Math.max(1, Math.round(h * k))];
}

/** T17: refuse, before anything is sent, a task that would ask this app's own translator for a line of a page that is
 * not this app's. job: the opened project (null = not known: the GPU job still refuses it). */
export function ownTranslatorGate(job, page, action, fields) {
  const W = typeof window !== "undefined" ? window.WhoCore : null;
  if (!W || !job || !W.refusedForPage(job, page, action, fields)) return;
  const kind = W.kindOf(job, page);
  const whose = kind === "agent" ? "your own to translate" : kind === "me" ? "the person's own to translate" : "not decided yet (the person chooses who translates it)";
  throw new ToolError("refused", `page ${page} is ${whose}: this app's translator is not used on it. `
    + (kind === "agent" ? "Write the lines yourself (hand_in_translations / letter_lines), or ask the person to give the page to this app in the tab."
      : "Ask the person to give the page to this app, or to your agent, in the tab."));
}

/** T16: an address that sees only the pages its agent translates (level "agent_pages"): the picture asked for must be
 * one of such a page, looked up in the opened project right where it is fetched (the call's gate in agent.js looked at
 * what the call named; this looks at what a tool really asks for). Other levels: nothing to check here. */
export function agentPagePic(level, job, kind, name) {
  if (level !== "agent_pages") return;
  const W = typeof window !== "undefined" ? window.WhoCore : null;
  const pg = (job?.pages || []).find((p) => p.name === name || (kind === "src" && p.src === name));
  if (!W || !pg || W.kindOf(job, pg.name) !== "agent")
    throw new ToolError("pictures_off", "this address shows your agent only the pictures of the pages it translates itself; work with get_page_lines here");
}

/**
 * The methods. x = {inScope(id), guard(fn), project(id) -> the opened project, follow(id): the page shows the change,
 * pictures: may this call see pictures, level: the address's picture level ("off" | "agent_pages" | "all")}.
 */
export function whoBackend(x) {
  const scoped = (id) => { if (!x.inScope(id)) throw new ToolError("not_found", `no project ${id}`); };
  const notEditing = (id, pages) => {
    const mine = editing(id, pages);
    if (mine.length) throw new ToolError("user_editing", `the person is editing page ${mine.join(", ")} in the tab right now; ask them to save it, then try again`);
  };
  /** New translations alone, on a service that takes no agent's lettering (letter, below, checked them). What the tab
   * can see would be left alone is not sent (and so not in the price): a hidden page, a page that waits for the
   * translator model, a line kept as drawn, one that says something else than `was`, one that says it already. */
  const sendTexts = async (id, pages, f) => {
    const job = await x.project(id), skipped = [], edits = [];
    const waits = (pg) => pg.units.some((u) => u.pending);
    for (const p of pages) {
      const pg = (job.pages || []).find((y) => y.name === p.page);
      if (!pg) throw new ToolError("not_found", `project ${id} has no page ${String(p.page)}`);
      const units = [];
      for (const l of p.lines) {
        const u = pg.units.find((y) => y.id === l.id);
        if (!u) throw new ToolError("not_found", `page ${pg.name} has no line ${String(l.id)}`);
        const why = pg.hidden ? "page_hidden" : pages.length > 1 && waits(pg) ? "page_waiting" : u.keep ? "kept"
          : typeof l.was === "string" && l.was !== (u.tr ?? "") ? "changed" : l.tr === (u.tr ?? "") ? "same" : "";
        if (why) skipped.push({ page: pg.name, line: u.id, why });
        else units.push({ id: u.id, tr: l.tr, was: u.tr ?? "" });
      }
      if (units.length) edits.push({ page: pg.name, units });
    }
    if (!edits.length) return { pages: [], lines: 0, skipped, lettering: "none" };
    // (a page that needs more paid text boxes than it has is a price of its own, asked for that page alone)
    const paid = edits.filter((e) => window.boxEditPrice?.(job, e)).map((e) => e.page);
    if (paid.length && edits.length > 1)
      throw new ToolError("refused", `page ${paid.join(", ")} would get more text boxes than are paid for, which is a price of its own: send that page in a call of its own; nothing was sent`);
    if (edits.length > 1 && !f.edits_full)
      throw new ToolError("not_available", "the hosted service takes the new translations of one page per call yet: send one page at a time");
    const one = edits[0], alone = edits.length === 1 && (!f.edits_full || paid.length > 0 || waits(job.pages.find((y) => y.name === one.page)));
    const r = await cloudTask(id, "edit", alone ? { page: one.page, units: one.units.map((u) => ({ id: u.id, tr: u.tr })), who: "agent" }
      : { edits, what: "edit", who: "agent" });
    for (const e of edits) marksTold(id, e.page, e.units.map((u) => u.id), job);
    await x.follow(id);
    return { pages: edits.map((e) => ({ page: e.page, lines: e.units.length, step: null })), lines: edits.reduce((n, e) => n + e.units.length, 0),
      skipped, lettering: "queued", ...left(r) };
  };
  return {
    letter: x.guard(async (id, body) => {
      scoped(id);
      const f = await features();
      const pages = isObj(body) && Array.isArray(body.pages) ? body.pages.filter(isObj) : [];
      const texts = !f.letter && !!f.edits;   // (new translations alone, sendTexts)
      if (!f.letter && (!texts || pages.some((p) => !Array.isArray(p.lines) || p.lines.some((l) => !isObj(l) || "lettering" in l || typeof l.tr !== "string"))))
        throw new ToolError("not_available", "the hosted service does not take an agent's lettering yet"
          + (texts ? "; it takes new translations alone (hand_in_translations without lettering)" : ""));
      if (!pages.length) throw new ToolError("bad_arguments", "no page with lines was given");
      // (a blank translation is refused here, as the core refuses it, before a task is spent; null / left out = the
      // line's text stays)
      const blank = (l) => isObj(l) && l.tr !== undefined && l.tr !== null && (typeof l.tr !== "string" || !l.tr.trim());
      const bad = pages.find((p) => (Array.isArray(p.lines) ? p.lines : []).some(blank));
      if (bad) throw new ToolError("bad_arguments", `page ${String(bad.page)}: a line's text is the new translation (text, not blank) or left out`);
      const svg =pages.some((p) => (Array.isArray(p.lines) ? p.lines : []).some((l) => isObj(l) && isObj(l.lettering) && "svg" in l.lettering));
      if (svg && !f.letter_svg)
        throw new ToolError("not_available", "an SVG lettering is not taken on the hosted service; send a lettering spec instead (get_lettering_guide)");
      // (the GPU job's limits, said before a task is spent on a refusal)
      const lines = pages.reduce((n, p) => n + (Array.isArray(p.lines) ? p.lines.length : 0), 0);
      if (lines > LETTER_LINES || new TextEncoder().encode(JSON.stringify(pages)).length > LETTER_BYTES)
        throw new ToolError("too_big", `one call takes at most ${LETTER_LINES} lines and ${LETTER_BYTES / 1024} KB; send the pages in several calls`);
      notEditing(id, pages.map((p) => p.page));
      if (texts) return sendTexts(id, pages, f);
      const job = await x.project(id);
      // (only what the sealed task knows travels: page and lines; a line's id, tr, was, lettering)
      const sent = pages.map((p) => ({ page: p.page, lines: (Array.isArray(p.lines) ? p.lines : []).filter(isObj).map((l) => ({ id: l.id,
        ...("tr" in l ? { tr: l.tr } : {}), ...("was" in l ? { was: l.was } : {}), ...("lettering" in l ? { lettering: l.lettering } : {}) })) }));
      const r = await cloudTask(id, "edit", { letter: { pages: sent }, who: "agent" });
      for (const p of pages) marksTold(id, p.page, (Array.isArray(p.lines) ? p.lines : []).map((l) => Number(l?.id)).filter(Number.isInteger), job);
      await x.follow(id);
      return { lettering: "queued", ...left(r) };
    }),
    crop: x.guard(async (id, kind, name, rect, maxSide) => {
      scoped(id);
      if (!x.pictures) throw new ToolError("pictures_off", "the user has not allowed this agent to see the pictures; work with get_page_lines");
      if (!CROP_KINDS.includes(kind) || typeof name !== "string" || !name) throw new ToolError("bad_arguments", "no such picture");
      if (x.level === "agent_pages") agentPagePic(x.level, await x.project(id), kind, name);   // T16, before anything is fetched
      const path = `/api/projects/${enc(id)}/file/${kind}/${enc(name)}`;
      const bytes = await cloudOpenFile(path);
      const bm = await createImageBitmap(new Blob([bytes], { type: cloudObjOf(path)?.type || "image/png" }), { premultiplyAlpha: "none", colorSpaceConversion: "none" });
      try {
        const r = cropRect(rect, bm.width, bm.height);
        if (!r) throw new ToolError("bad_arguments", "the rectangle is outside the page");
        const [w, h] = cropSize(r[2] - r[0], r[3] - r[1], maxSide);
        const c = typeof OffscreenCanvas !== "undefined" ? new OffscreenCanvas(w, h) : Object.assign(document.createElement("canvas"), { width: w, height: h });
        const g = c.getContext("2d", { willReadFrequently: true });
        g.imageSmoothingEnabled = true; g.imageSmoothingQuality = "high";
        g.drawImage(bm, r[0], r[1], r[2] - r[0], r[3] - r[1], 0, 0, w, h);
        const d = g.getImageData(0, 0, w, h);
        return { width: w, height: h, data: d.data, rect: r, page_size: [bm.width, bm.height] };
      } finally { bm.close?.(); }
    }),
    addBox: x.guard(async (id, page, b) => {
      scoped(id);
      if (b?.dry) throw new ToolError("not_available", "a preview of a new text box is not available on the hosted service; add the box, then read the page's lines");
      const f = await features();
      if (!f.addbox) throw new ToolError("not_available", "the hosted service cannot add a text box yet");
      const box = Array.isArray(b?.box) ? b.box : null;
      if (!box || box.length !== 4 || !box.every((v) => Number.isFinite(v))) throw new ToolError("bad_arguments", "box: [x0, y0, x1, y1] in page pixels");
      const src = typeof b.src === "string" ? b.src : "", tr = typeof b.tr === "string" ? b.tr : "";
      const fields = { page, addbox: { box, ...(src ? { src } : {}), ...(tr ? { tr } : {}), ...(b.kind ? { kind: b.kind } : {}) }, who: "agent" };
      notEditing(id, [page]);
      ownTranslatorGate(await x.project(id), page, "edit", fields);
      const r = await cloudTask(id, "edit", fields);
      await x.follow(id);
      return { page, queued: 1, lettering: "queued", ...left(r) };
    }),
  };
}
