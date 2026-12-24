// SPDX-License-Identifier: AGPL-3.0-only
// The stand's fake GPU pipeline with the page history: the Worker tests' fake (deploy/worker/testlib/pipeline.mjs) plus
// what the real job (deploy/pipeline.py around transapp/history.py) does for ↶ ↷ in the hosted service:
//   - an edit task's sealed fields may carry who ("user" default, "agent"; anything else: bad_task): the edit becomes a
//     step of the page's history with that label;
//   - an edit task {page, history: "undo" | "redo", step?} (no units) is one step back or forward: the page's lines put
//     back and the page lettered again (an undo on a page whose model work did not end calls that off instead: no step
//     moves); step = the text step's id the page means (s0007): when this job's next step to move is another one, refused
//     as no_undo / no_redo (a task without step moves this job's own); refused as history_locked (a page never lettered),
//     no_undo, no_redo, no_such_page,
//     the project left done as it was (status.json note_code edit_failed, as every refused edit of a finished project;
//     one that is not finished keeps its state and codes: these refusals change nothing, `unchanged`); a line edit of a
//     page or a line the project does not have is refused the same way (no_such_page, bad_edit), as the real job's _edit;
//   - pricing v2: ↶ ↷ are free, whatever they letter. loseSaved = n: the next n steps sent to the light class find no
//     saved copy of their page: move_letters, nothing changed (the step sent again carries `letters` and is made);
//     "Undo this change" (`back`: 1, one line, the values it had before the newest step that changed it and whose change it
//     still shows: else no_undo; the history's own values are written, never the page's word) and an edit that only takes
//     added boxes away (➖) are free too; each page lettered so counts (`own`: undo_paused with none left); any other
//     change of a lettered page without a fix: quote_needed;
//   - the sealed detail carries each page's history: hist {undo, redo, locked, n, cursor, steps: [{id, who, what, n?, t,
//     undone}]} (t = the stand's clock, seconds).
// The page's snapshots are kept in this process's memory only (the real job keeps them sealed with the project, hist/**);
// enough for the page's tests, which never restart the stand in the middle of a project.
//   - a multi-page edit {edits, what, names?, who?} (find and replace, the names list): the Worker tests' fake does it
//     (FakePipeline._editMany); here each changed page gets one step {who, what: "replace" | "names" | …, n}. Pricing v2:
//     the steps of two or more pages are one group, which ↶ / ↷ on any of them move as one, for nothing, as long as each
//     of its pages has it as its next step (else the page alone; transapp/history.py group_mark, group_of).
//   - 🙈 a page action {page, page_action, confirm?, who?}: the Worker tests' fake does it (FakePipeline._pageAction);
//     here a hide / show is one step {who, what: "hide" | "show"} (no snapshot of its own: undoing a hide shows the page
//     again, redoing it hides it, and nothing is lettered, as transapp/history.py's "hide" part), and a deleted page's
//     history goes with it.
//   - ➕ an added text box {page, addbox: {box, src?, tr?, kind?}, who?}: the Worker tests' fake does it
//     (FakePipeline._addbox); here it is one step {who, what: "addbox", n: 1}, and ↶ takes the line away again (the
//     page lettered, its leftover piece under the box back).
import { FakePipeline, WT, LINE_KEYS, asRead, countOf, markHidden, withText } from "../worker/testlib/pipeline.mjs";
import { ownTranslatorGate } from "../worker/testlib/pipeline_who.mjs";   // T17
import { BoxRule, boxPage } from "../worker/testlib/pipeline_box.mjs";   // the box rule (a task with bx: 1, or 2: pricing v2)

const te = new TextEncoder();
const DEPTH = 30;
const KEYS = LINE_KEYS;   // tr, keep, scale, font, dir, src, box, px
const copy = (v) => JSON.parse(JSON.stringify(v ?? null));
const fail = (code) => Object.assign(new Error(code), { code });
// a refusal before anything is written (the real job: the field check, a refused history step; FakePipeline.run keeps a
// project that is not finished as it was)
const kept = (code) => Object.assign(new Error(code), { code, unchanged: true });
const snapOf = (p) => ({ units: copy(p.units || []), panels: copy(p.panels ?? null), panels_user: !!p.panels_user });

export class HistoryPipeline extends FakePipeline {
  constructor(o) {
    super(o);
    this.loseSaved = 0;
    this.hist = new Map();   // "job|page" -> {seq, cursor, base: snapshot, steps: [{id, who, what, n?, t, snap}]}
  }

  _h(job, p) {
    const k = job + "|" + p.name;
    if (!this.hist.has(k)) this.hist.set(k, { seq: 0, cursor: 0, base: snapOf(p), steps: [] });
    return this.hist.get(k);
  }

  // the multi-page edit (FakePipeline._editMany): the page's base before its first step, one step after the change
  _beforeEdit(c, page) { this._h(c.job, page); }
  _afterEdit(c, page, who, what, n) { const s = this._step(c, page, { who, what, n }); c.made?.push(s); }
  async _editMany(c, ...rest) {
    c.made = [];
    try { return await super._editMany(c, ...rest); }
    finally { if (c.box?.v2 && c.made.length > 1) { const g = {}; c.made.forEach((s) => { s.g = g; }); } }
  }
  /** The pages that move with this page's next step (undo or redo): its whole group, or the page alone. */
  _groupOf(job, d, page, undo) {
    const next = (p) => { const h = this._h(job, p); return h.steps[undo ? h.cursor - 1 : h.cursor]; }, g = next(page)?.g;
    if (!g) return [page];
    const all = d.pages.filter((p) => p !== page && this.hist.get(job + "|" + p.name)?.steps.some((s) => s.g === g));
    return all.every((p) => next(p)?.g === g) ? [page, ...all] : [page];
  }
  // a hide / show (FakePipeline._pageAction): one step that only says the mark; a deleted page's history goes
  _markStep(c, page, who, what) { this._step(c, page, { who, what }); }
  _pageGone(c, page) { this.hist.delete(c.job + "|" + page.name); }
  _step(c, page, { who, what, n }) {
    const h = this._h(c.job, page);
    h.steps.splice(h.cursor);
    h.seq += 1;
    const s = { id: "s" + String(h.seq).padStart(4, "0"), who, what, ...(n != null ? { n } : {}), t: this.nowS(), snap: snapOf(page) };
    h.steps.push(s);
    while (h.steps.length > DEPTH) h.base = h.steps.shift().snap;
    h.cursor = h.steps.length;
    this._histOf(c.job, page);
    return s;
  }

  /** The page's hist in the sealed detail (see the head of this file). */
  _histOf(job, page) {
    const h = this._h(job, page);
    page.hist = { undo: h.cursor > 0, redo: h.cursor < h.steps.length, locked: "", n: h.steps.length, cursor: h.cursor,
      steps: h.steps.map((s, i) => ({ id: s.id, who: s.who, what: s.what, ...(s.n != null ? { n: s.n } : {}), t: s.t, undone: i >= h.cursor })) };
  }

  async _work(c, task, fields) {
    if (task.action !== "edit" || (fields && ["edits", "page_action", "addbox", "letter", "style_note"].some((k) => k in fields))) return super._work(c, task, fields);
    await this._sleep();   // (as the fake: a task never answers at once)
    const st0 = (await this._getJSON(c.base + "status.json")) || {};
    let rev = Number(st0.rev || 0);
    const encDetail = await this._bytes(c.base + "detail.enc");
    let d = encDetail ? await WT.decryptJSON(c.ck, encDetail, { job: c.job, name: "detail.enc" }) : null;
    if (!d) throw fail("no_project");
    if (Number.isInteger(d.rev) && d.rev > rev) rev = d.rev;
    if ("who" in fields && !["user", "agent"].includes(fields.who)) throw kept("bad_task");
    if ("confirm" in fields) throw kept("bad_task");   // (only a page action's delete carries it: deploy/pipeline.py check_fields)
    ownTranslatorGate("edit", fields, d);   // (T17: a line left to this app's translator on a page that is not this app's)
    // the box rule (pipeline_box.mjs): a line edit past the page's room asks a quote or a paid edit; ↶ ↷ are not gated
    // (every step was gated when it was made, and a page's confirmed boxes never fall); the lettered page bills
    // (pricing v2, bx 2: the same, and a fix counted once: pipeline_box.mjs, which reads the task for it)
    if (task.bx === 1 || task.bx === 2) c.box = new BoxRule(this, c.job, () => d, () => ((d && d.options) || {}).translator === "hy4", task);
    const page = d.pages.find((p) => p.name === fields.page);
    const count = () => countOf(d);
    let pages = [page];   // (the pages this task letters again)
    if ("history" in fields) {
      if (!["undo", "redo"].includes(fields.history) || "units" in fields || "panels" in fields) throw kept("bad_task");
      if (!page) throw kept("no_such_page");
      const h = this._h(c.job, page);
      // what the model did not finish on the page (nothing is queued between two tasks): ↶ calls it off, no step moves
      const waits = (d.redo || []).some((r) => r && r.page === page.name) || (page.units || []).some((u) => u.pending);
      if (!page.done) throw kept("history_locked");   // no_base
      const cancel = waits && fields.history === "undo";
      if (!cancel && fields.history === "undo" && h.cursor === 0) throw kept("no_undo");
      if (fields.history === "redo" && h.cursor >= h.steps.length) throw kept("no_redo");
      // the step the page means (optional): another one is this job's next to move (the page's list was older) -> refused,
      // nothing moves
      if ("step" in fields) {
        if (typeof fields.step !== "string" || !/^s\d{4,}$/.test(fields.step)) throw kept("bad_task");
        const mine = h.steps[fields.history === "undo" ? h.cursor - 1 : h.cursor];
        if (!cancel && (!mine || mine.id !== fields.step)) throw kept("no_" + fields.history);
      }
      const moved = cancel ? null : h.steps[fields.history === "undo" ? h.cursor - 1 : h.cursor];
      if (task.light === 1 && this.loseSaved > 0 && !(moved && ["hide", "show"].includes(moved.what))) { this.loseSaved -= 1; throw kept("move_letters"); }
      const undo = fields.history === "undo";
      if (!cancel) pages = this._groupOf(c.job, d, page, undo);
      if (c.box) c.box.needFix(task, true, task.letters === 1 ? pages.length : 0);
      await this._status(c, { state: "lettering", progress: null, ...count(), rev });
      await this._sleep();
      if (!cancel) for (const p of pages) this._h(c.job, p).cursor += undo ? -1 : 1;
      d.redo = (d.redo || []).filter((r) => !(r && pages.some((p) => p.name === r.page)));
      if (moved && (moved.what === "hide" || moved.what === "show")) {
        // 🙈 a hide / show step: the mark goes back (undoing a hide shows the page), the lines stay, nothing is lettered
        page.hidden = (moved.what === "hide") !== (fields.history === "undo");
        markHidden(d);
        this._histOf(c.job, page);
        rev += 1;
        d = { ...d, state: "done", redo: [], progress: null, updated: this.nowS(), rev };
        await this._seal(c, "detail.enc", te.encode(JSON.stringify(d)));
        await this._status(c, { state: "done", progress: null, ...count(), rev });
        return;
      }
      const was = boxPage(page);
      for (const p of pages) {
        const x = this._h(c.job, p), s = x.cursor ? x.steps[x.cursor - 1].snap : x.base;
        p.units = copy(s.units); p.panels = copy(s.panels); p.panels_user = s.panels_user;
      }
      if (c.box && moved && moved.what === "addbox") c.box.placeBack(page, was, fields.history === "undo");
    } else {
      // refused before anything is written, as the real job's _edit (the core: a page or a line it does not have)
      if (!page) throw kept("no_such_page");
      if (!Array.isArray(fields.units) || fields.units.some((u0) => !page.units.some((x) => x.id === Number(u0 && u0.id)))) throw kept("bad_edit");
      fields = withText(d, fields);
      const h = this._h(c.job, page), lineOf = (id) => page.units.find((x) => x.id === Number(id));
      const same = (u, u0) => !!u && KEYS.every((k) => !(k in u0) || JSON.stringify(u[k] ?? null) === JSON.stringify(u0[k] ?? null));
      let took = null;   // ("Undo this change": the step it takes back)
      const back = "back" in fields, out = fields.units.length > 0 && !("panels" in fields) && fields.units.every((u0) => u0.remove === true && lineOf(u0.id).hand);
      if (back) {   // (the line read so before one of the page's own steps: the values are the history's, never the page's word)
        if (fields.back !== 1 || fields.units.length !== 1 || "panels" in fields) throw kept("bad_task");
        const id = Number(fields.units[0].id), at = (x) => (x ? x.units.find((u) => u.id === id) : null), shows = (u) => JSON.stringify(u ?? null);
        // (as the page writes them: 0 and "" say "none", which this job's lines keep as null)
        const none = (k, v) => (k === "keep" ? !!v : v === undefined || v === "" || v === 0 ? null : v);
        const like = (u, u0) => !!u && KEYS.every((k) => !(k in u0) || JSON.stringify(none(k, u[k])) === JSON.stringify(none(k, u0[k])));
        for (let i = h.cursor - 1; i >= 0 && !took; i--) {
          const now = at(h.steps[i].snap), was = at(i ? h.steps[i - 1].snap : h.base);
          if (now && was && !h.steps[i].took && shows(now) !== shows(was) && shows(now) === shows(lineOf(id)) && like(was, fields.units[0])) took = [h.steps[i].id, was];
        }
        if (!took) throw kept("no_undo");
      }
      if (c.box && !back) c.box.gate(task, fields, page, fields.units, 0);
      if (c.box && (back || out || (page.done && ("panels" in fields || fields.units.some((u0) => u0.retranslate === true || u0.remove === true || !same(lineOf(u0.id), u0))))))
        c.box.needFix(task, back || out, back || out ? 1 : 0);
      await this._status(c, { state: "lettering", progress: null, ...count(), rev });
      let n = 0;
      for (const u0 of fields.units) {
        const u = page.units.find((x) => x.id === Number(u0 && u0.id));
        if (!u) continue;
        let changed = false;
        if (u0.remove === true && u.hand) { page.units = page.units.filter((x) => x !== u); n++; continue; }   // ➖
        if (took) { page.units[page.units.indexOf(u)] = copy(took[1]); n++; continue; }
        for (const k of KEYS) if (k in u0 && JSON.stringify(u[k] ?? null) !== JSON.stringify(u0[k] ?? null)) { u[k] = asRead(k, u0[k]); changed = true; }
        // 🈂 translated again (FakePipeline's one-page edit does the same): " (again)" at the line's end, unless its
        // hint holds "ZZSAME" (the translator kept its wording); a kept line is left as it is; the hints are kept in
        // memory (this.hints)
        if (u0.retranslate === true) {
          (this.hints ||= []).push({ page: page.name, id: u.id, hint: typeof u0.hint === "string" ? u0.hint : null });
          if (!u.keep && !String(u0.hint || "").includes("ZZSAME")) { u.tr = `${u.tr} (again)`; changed = true; }
        }
        if (changed) n++;
      }
      // the page's panel frames by hand (null = the detector's again)
      const frames = "panels" in fields;
      if (frames) { page.panels = fields.panels || []; page.panels_user = fields.panels !== null; }
      await this._sleep();
      if (n || frames) {   // a step after it, the undone ones dropped; more than DEPTH fold into the base
        h.steps.splice(h.cursor);
        h.seq += 1;
        h.steps.push({ id: "s" + String(h.seq).padStart(4, "0"), who: fields.who || "user", what: n ? "edit" : "frames",
          ...(n ? { n } : {}), ...(took ? { took: took[0] } : {}), t: this.nowS(), snap: snapOf(page) });
        while (h.steps.length > DEPTH) h.base = h.steps.shift().snap;
        h.cursor = h.steps.length;
      }
    }
    for (const p of pages) {
      this._histOf(c.job, p);
      p.v += 1;
      if (c.box) c.box.translate(p);
      await this._seal(c, `out/${p.name}.png`, this.picture(p.w, p.h, 17 + p.v * 7));
      this._checkLeft(p);   // (an undone ➕ box: its leftover piece is back)
      if (c.box) c.box.lettered(p);
    }
    rev += 1;
    d = { ...d, state: "done", redo: [], progress: null, updated: this.nowS(), rev };
    await this._seal(c, "detail.enc", te.encode(JSON.stringify(d)));
    await this._status(c, { state: "done", progress: null, ...count(), rev });
  }
}
