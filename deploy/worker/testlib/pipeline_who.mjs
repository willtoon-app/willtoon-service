// SPDX-License-Identifier: AGPL-3.0-only
// The stand-in GPU job's part of "who translates" (the real one: deploy/pipeline.py around transapp/who.py and
// Session.letter). Made-up work, the real job's rules: a page is this app's (⚙ "app"), the person's AI agent's (🤖
// "agent") or the person's own (✍ "me"); in a Mix project a page nobody decided yet is "choose". A 🤖 / ✍ page is read
// and cleaned, its lines stay blank, and the project rests in the state "awaiting" until every such line is in (🤖: and
// carries the agent's lettering). What the tests need of it:
//   start                  options.who (clear) sets the project's kind; the sealed style_note joins the detail's options;
//   continue {who_pages}   a who change, with the task's clear who_n checked against the count of the sealed map
//                          (T5: refused bad_task, nothing changed, when they differ);
//   continue {finish}      "finish the rest with this app": only with the task's clear finish_rest;
//   edit {letter}          the agent's lines and lettering ({pages: [{page, lines: [{id, tr?, was?, lettering?}]}]});
//   edit {style_note}      the style note alone;
//   T17                    never this app's translator on a page that is not this app's (bad_task, nothing changed);
//   status.json            who_n, bill, agent_done, me_done (numbers), state "awaiting", note_code await_*.
export const KINDS = ["app", "agent", "me"];
const MODES = ["app", "agent", "me", "mix"];
const isObj = (v) => !!v && typeof v === "object" && !Array.isArray(v);
const own = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
const refuse = (code) => { throw Object.assign(new Error(code), { code, unchanged: true }); };

export const whoMode = (d) => (isObj(d?.options) && MODES.includes(d.options.who) ? d.options.who : "app");
export function whoKind(d, page, change = null) {
  if (isObj(change) && own(change, page) && KINDS.includes(change[page])) return change[page];
  const m = isObj(d?.who_pages) ? d.who_pages : {};
  if (own(m, page) && KINDS.includes(m[page])) return m[page];
  const mode = whoMode(d);
  return mode === "mix" ? "choose" : mode;
}
/** Does the project know kinds at all (one from before: no)? */
export const whoProject = (d) => whoMode(d) !== "app" || (isObj(d?.who_pages) && Object.keys(d.who_pages).length > 0);
export function whoCounts(d, change = null) {
  const out = { app: 0, agent: 0, me: 0, choose: 0 };
  for (const p of d.pages || []) out[whoKind(d, p.name, change)]++;
  return out;
}
const counted = (u) => typeof u.src === "string" && u.src.trim() !== "" && !u.keep;
const filled = (u) => typeof u.tr === "string" && u.tr.trim() !== "";
/** One page's {of, filled, lettered}: 🤖 a line is lettered once it carries the agent's lettering and the page shows it. */
export function pageLines(d, p) {
  const kind = whoKind(d, p.name), us = (p.units || []).filter(counted);
  const f = us.filter(filled);
  return { of: us.length, filled: f.length, lettered: f.filter((u) => p.drawn !== false && (kind !== "agent" || u.look !== undefined)).length };
}
/** The waiting counts (the detail's "awaiting"), null when nothing waits. */
export function awaitingOf(d) {
  if (!whoProject(d)) return null;
  const zero = () => ({ pages: 0, pages_done: 0, lines: 0, filled: 0, lettered: 0 });
  const out = { agent: zero(), me: zero(), choose: 0 };
  for (const p of d.pages || []) {
    const k = whoKind(d, p.name);
    if (k === "choose") { out.choose++; continue; }
    if (k === "app") continue;
    const c = pageLines(d, p), b = out[k];
    b.pages++; b.lines += c.of; b.filled += c.filled; b.lettered += c.lettered;
    if (c.filled === c.of && c.lettered === c.of) b.pages_done++;
  }
  return out.choose || ["agent", "me"].some((k) => out[k].pages_done < out[k].pages) ? out : null;
}
export function noteOf(aw) {
  if (!aw) return "";
  if (aw.choose) return "await_choose";
  const owe = ["agent", "me"].filter((k) => aw[k].pages_done < aw[k].pages);
  return { agent: "await_agent", me: "await_me", "agent,me": "await_both" }[owe.join(",")] || "";
}
/** status.json's clear numbers of a project with kinds ({} for one without). */
export function whoNumbers(d) {
  if (!d || !whoProject(d)) return {};
  const c = whoCounts(d), aw = awaitingOf(d);
  const doneOf = (k) => (d.pages || []).filter((p) => whoKind(d, p.name) === k && p.done).length;
  return { who_n: { app: c.app, agent: c.agent, me: c.me }, bill: c, agent_done: aw ? aw.agent.pages_done : doneOf("agent"),
    me_done: aw ? aw.me.pages_done : doneOf("me") };
}
/** A page's `done` and the project's end state after any change: {state, awaiting, note_code}. */
export function whoEnd(d) {
  for (const p of d.pages || []) {
    const k = whoKind(d, p.name);
    if (k === "choose") p.done = false;
    else if (k !== "app") { const c = pageLines(d, p); p.done = c.filled === c.of && c.lettered === c.of; }
    p.who = k;
  }
  const aw = awaitingOf(d);
  return { state: aw ? "awaiting" : "done", awaiting: aw, note_code: noteOf(aw) };
}
/** T17: would this task ask this app's translator for a line of a page that is not this app's? */
export function ownTranslatorGate(action, fields, d) {
  const page = fields?.page;
  if (typeof page !== "string" || !d || !whoProject(d) || whoKind(d, page) === "app") return;
  const asks = (action === "redo" && fields.what === "translate")
    || (action === "edit" && Array.isArray(fields.units) && fields.units.some((u) => isObj(u) && u.retranslate))
    || (action === "edit" && isObj(fields.addbox) && !fields.addbox.tr);
  if (asks) refuse("bad_task");
}
/** The fields of a who task as the real job checks them (check_fields): which action may carry what. */
export function checkWhoFields(action, f) {
  if (action !== "edit" && "letter" in f) refuse("bad_task");
  if (!["start", "edit"].includes(action) && "style_note" in f) refuse("bad_task");
  if (action !== "continue" && ("who_pages" in f || "finish" in f)) refuse("bad_task");
  if ("who_pages" in f && "finish" in f) refuse("bad_task");
  if ("style_note" in f && (typeof f.style_note !== "string" || f.style_note.length > 2000)) refuse("bad_task");
  if (action === "edit" && "style_note" in f && Object.keys(f).some((k) => k !== "style_note")) refuse("bad_task");
  if (action === "edit" && "letter" in f && Object.keys(f).some((k) => !["letter", "who"].includes(k))) refuse("bad_task");
}
const LINE_KEYS = ["id", "tr", "was", "lettering"];
function checkLetter(body, svg) {
  if (!isObj(body) || Object.keys(body).join() !== "pages" || !Array.isArray(body.pages) || !body.pages.length) refuse("bad_edit");
  const seen = new Set();
  for (const it of body.pages) {
    if (!isObj(it) || Object.keys(it).sort().join() !== "lines,page" || typeof it.page !== "string" || seen.has(it.page)) refuse("bad_edit");
    seen.add(it.page);
    if (!Array.isArray(it.lines) || !it.lines.length) refuse("bad_edit");
    for (const l of it.lines) {
      // (as deploy/pipeline.py _check_letter and the core: tr a text, not blank, or null / left out = the text stays;
      // lettering {spec} | {svg} | "app" | null = the line's own lettering removed)
      if (!isObj(l) || Object.keys(l).some((k) => !LINE_KEYS.includes(k)) || !Number.isInteger(l.id)) refuse("bad_edit");
      const tr = l.tr ?? null;
      if (tr === null && !("lettering" in l)) refuse("bad_edit");
      if (tr !== null && (typeof tr !== "string" || !tr.trim())) refuse("bad_edit");
      if ("lettering" in l && !(l.lettering === null || l.lettering === "app" || isObj(l.lettering))) refuse("bad_edit");
      if (isObj(l.lettering) && "svg" in l.lettering && !svg) refuse("not_available");
    }
  }
  return body.pages;
}

/**
 * The who tasks of a project that exists. x = {task, d, fields, letter(p, i), translate(p), svg}. -> null (not a who
 * task: the caller goes on) | {extra, codes}: what to write (state, awaiting, …; the detail `d` is changed in place).
 */
export async function whoWork(x) {
  const { task, d, fields: f } = x;
  checkWhoFields(task.action, f);
  if (task.action === "continue") {
    // (the Worker's clear word and the sealed field belong together: one without the other is refused)
    if (("who_pages" in f) !== (task.who_n !== undefined) || ("finish" in f) !== (task.finish_rest !== undefined)) refuse("bad_task");
  }
  ownTranslatorGate(task.action, f, d);
  if (task.action === "continue" && "who_pages" in f) {
    const m = f.who_pages, names = new Set(d.pages.map((p) => p.name));
    if (!isObj(m) || !Object.keys(m).length || Object.entries(m).some(([k, v]) => !names.has(k) || !KINDS.includes(v))) refuse("bad_task");
    const c = whoCounts(d, m), n = task.who_n;   // T5: the clear numbers are this count, or nothing happens
    if (!isObj(n) || KINDS.some((k) => n[k] !== c[k])) refuse("bad_task");
    d.who_pages = { ...(isObj(d.who_pages) ? d.who_pages : {}), ...m };
    for (let i = 0; i < d.pages.length; i++) {
      const p = d.pages[i];
      if (m[p.name] === "app" && !(p.units || []).filter(counted).every(filled)) { x.translate(p); p.v += 1; await x.letter(p, i); p.done = true; }
    }
    return { extra: { ...whoEnd(d) } };
  }
  if (task.action === "continue" && "finish" in f) {
    if (f.finish !== "app" || task.finish_rest !== true) refuse("bad_task");
    const m = {};
    for (let i = 0; i < d.pages.length; i++) {
      const p = d.pages[i], k = whoKind(d, p.name);
      if (k === "app" || k === "me") continue;
      const c = pageLines(d, p);
      if (k === "agent" && c.filled === c.of && c.of > 0) { for (const u of p.units) if (counted(u) && u.look === undefined) u.look = null; continue; }   // (accepted with this app's lettering)
      m[p.name] = "app"; x.translate(p); p.v += 1; await x.letter(p, i); p.done = true;
    }
    d.who_pages = { ...(isObj(d.who_pages) ? d.who_pages : {}), ...m };
    return { extra: { ...whoEnd(d) } };
  }
  if (task.action === "edit" && "style_note" in f) {
    d.options = { ...(d.options || {}) };
    if (f.style_note.trim()) d.options.style_note = f.style_note.trim(); else delete d.options.style_note;
    return { extra: { ...whoEnd(d) } };
  }
  if (task.action === "edit" && "letter" in f) {
    const pages = checkLetter(f.letter, x.svg);
    for (const it of pages) {   // every page and line first: a refusal writes nothing
      const p = d.pages.find((q) => q.name === it.page);
      if (!p) refuse("no_such_page");
      if (it.lines.some((l) => !(p.units || []).some((u) => u.id === l.id))) refuse("bad_edit");
    }
    let lines = 0, skipped = 0;
    for (const it of pages) {
      const i = d.pages.findIndex((q) => q.name === it.page), p = d.pages[i];
      for (const l of it.lines) {
        const u = p.units.find((q) => q.id === l.id);
        if ("was" in l && typeof l.was === "string" && (u.tr || "") !== l.was) { skipped++; continue; }
        if (typeof l.tr === "string") u.tr = l.tr;
        if (l.lettering === null) delete u.look;   // (removed: this app letters the line)
        else if (l.lettering === "app") u.look = { v: 1, by: f.who === "user" ? "user" : "agent", default: true };
        else if ("lettering" in l) u.look = l.lettering;
        lines++;
      }
      p.v += 1; await x.letter(p, i);
      (p.hist ||= []).push({ what: "letter", who: f.who === "user" ? "user" : "agent", n: it.lines.length });
    }
    d.letter = { pages: pages.length, lines, skipped };
    return { extra: { ...whoEnd(d) } };
  }
  return null;
}
