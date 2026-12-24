// SPDX-License-Identifier: AGPL-3.0-only
// The box rule in the stand's fake GPU job (FakePipeline, pipeline.mjs), for a task the Worker marks `bx: 1` (a project
// priced by its text boxes: BOX_BILLING=1) or `bx: 2` (pricing v2, price list v 2: as bx 1, and a fix / a further run
// counted once in status.json bx.fix {r, p, b}; the stand takes a fix's p / b as priced, but a change that letters a
// page and brings no fix at all is refused, quote_needed: needFix; the real
// job's own count and gate are deploy/pipeline.py fix_gate, modelled for the Worker's tests by testlib/box_gpu.mjs).
// What it does is what deploy/pipeline.py ("The box rule", _Bill) promises the
// Worker and the page, at the stand's size (text boxes only: no signs / sound effects, so qa, oka and a stay 0):
//   - a start reads every page and counts its boxes; no box is translated before a confirm holds it: the project rests
//     at its quote (awaiting, note_code quote). A start whose task carries `auto` (the limit) confirms the quote itself
//     when it costs no more than the lower of the clear budget and the sealed N (`quote_auto`; src/box.js autoCost)
//   - a text box: a line with a source text or a translation (typed too) that is not kept as drawn
//   - a page is lettered only when all its boxes are within its room: the boxes confirmed for it and the boxes a person
//     added (➕; free, never billed) that have a free place: FREE_ADD places a page for the project's life, a place used
//     once a box added to it was lettered (the record's fx keeps that box: its id and frame), never refilled by ➖, only
//     by ↶ of the step that added the box, FREE_BACK times a page (placeBack);
//     a box taken away before it was lettered gives its place back, the same box back holds its place. A
//     confirmed place is used once a box was lettered in it, and stays used: the record's lx keeps the boxes
//     a task that holds credits billed, lf the ones a free task lettered in a place confirmed before (by line id, an
//     added box by its mark); the room = the text boxes holding a used place + the places not used yet (ok - lx - lf)
//     + the free part, so a box kept as drawn or taken away does not refill it, the same line back holds its place
//   - a confirm (a continue with `quote` {n, a, credits}) whose n / a are not the project's own now, or of a project
//     that does not wait for a quote, is refused: error_code quote_changed, nothing changed. Taken: every box of the
//     read, shown pages is held, and the run letters them
//   - a page lettered by a task that holds credits bills its lettered boxes beyond its free ones, at most its confirmed
//     ones; a free task (an edit, a redo) bills nothing; counts never fall (a page deleted keeps what it was
//     billed)
//   - an edit (a kept line set to be lettered, a ➕ box) that gives a page more boxes than its room is a paid edit: the
//     task's `extra.n` (and the sealed one, if sent) must be what it adds beyond the room as the edit leaves it, else it
//     is refused (quote_needed: none sent, or the page is hidden; quote_changed: another n, or an extra with nothing to
//     pay). Any edit or redo of a page beyond its room already is refused (quote_needed), whatever it adds. Taken, the page's ok rises by n and the edit bills at most those n boxes; what it did not
//     letter is given back (deploy/pipeline.py _settle_took)
//   - status.json carries `bx` (the totals); each page of the sealed detail carries `bx` {ok, hand, of, fu, fh, lu,
//     lh}: its confirmed boxes, its added boxes, its boxes now, its free places used and the ids of its added boxes that
//     hold one, its confirmed places used and the ids of its lines that hold one, from which the page prices a paid
//     edit (the Worker's view `extra`)
// The stand keeps each project's record in this process's memory (the real job: the sealed bill.json), as the history.
import { autoCost } from "../src/box.js";

export const FREE_ADD = 3;   // deploy/pipeline.py BOX_FREE_ADD
const FREE_BACK = 3;         // deploy/pipeline.py BOX_FREE_BACK
const isObj = (v) => !!v && typeof v === "object" && !Array.isArray(v);
const z3 = (app = 0) => ({ app, agent: 0, me: 0 });
const z4 = (app = 0) => ({ app, agent: 0, me: 0, choose: 0 });
// an added box's mark (deploy/pipeline.py _box_key: its id and the frame it was added with; the stand keeps it as text)
const boxKey = (u) => `${Number(u.id) || 0}|${JSON.stringify(u.bbox ?? null)}`;
// a line's key in the record's lx / lf (deploy/pipeline.py _line_key): an added box's mark, a read line's id
const lineKey = (u) => (u.hand ? boxKey(u) : Number(u.id));
// the free part of a page's room (deploy/pipeline.py _free): its added boxes that hold a place of fx + the places left
const free = (c, fx = [], more = 0) => {
  const held = c.hk.filter((k) => fx.includes(k)).length;
  return held + Math.min(c.hand - held + more, Math.max(0, FREE_ADD - fx.length));
};
// the confirmed places a page used (deploy/pipeline.py _placed): the record's lx and lf
const placed = (r) => new Set([...(r.lx || []), ...(r.lf || [])]);
// the page's room for its boxes c (deploy/pipeline.py _room_of) and what a confirm holds of it (_need)
const roomOf = (r, c, fx = [], more = 0) => {
  const L = placed(r), held = c.bk.filter((k) => L.has(k)).length;
  return held + Math.max(0, r.ok - L.size) + free(c, fx, more);
};
const need = (r, c, fx = []) => {
  const L = placed(r), held = c.bk.filter((k) => L.has(k)).length;
  return L.size + Math.max(0, c.of - free(c, fx) - held);
};
const refuse = (code) => { throw Object.assign(new Error(code), { code, unchanged: true }); };

/**
 * Every task, before anything is read (deploy/pipeline.py _box_pair): a confirm's sealed numbers (`quote_ok`) and the
 * Worker's clear `quote`, a paid edit's sealed `extra_ok` and its clear `extra`, travel together (bad_task otherwise)
 * and say the same n / a (quote_changed otherwise). Throws {code, unchanged}.
 */
export function boxPair(task, fields) {
  const f = isObj(fields) ? fields : {};
  if (("quote_ok" in f) !== ("quote" in task) || ("extra_ok" in f) !== ("extra" in task)) refuse("bad_task");
  if ("quote" in task && (!isObj(f.quote_ok) || !isObj(task.quote) || f.quote_ok.n !== task.quote.n || f.quote_ok.a !== task.quote.a)) refuse("quote_changed");
  if ("extra" in task && (!isObj(f.extra_ok) || !isObj(task.extra) || f.extra_ok.n !== task.extra.n)) refuse("quote_changed");
  // pricing v2: a fix's sealed fix_ok {p, b} beside the clear fix {p, b, credits} (deploy/pipeline.py _box_pair); the
  // stand's edit and redo then see their own fields only (as check_fields hands them on)
  if (("fix_ok" in f) !== ("fix" in task)) refuse("bad_task");
  if ("fix" in task) {
    if (task.bx !== 2 || !["edit", "redo"].includes(task.action)) refuse("bad_task");
    if (!isObj(f.fix_ok) || !isObj(task.fix) || f.fix_ok.p !== task.fix.p || f.fix_ok.b !== task.fix.b) refuse("quote_changed");
    delete f.fix_ok;
  }
}

/**
 * One page's boxes as its lines are now (deploy/pipeline.py _box_page): of = lines with a source text or a translation
 * not kept as drawn, hand = the added ones among them, lettered = those with a translation (counted as if the
 * page's picture were drawn), hlet = the added ones among those; hk / hu = the added ones' marks and ids (by id), hl =
 * the marks of the lettered ones; bk / bl = the keys (lineKey) of the boxes / of the lettered ones; ak / au = the keys
 * and ids of every line (a kept one too). edits: an edit's `units` laid over the lines (its keep choices, corrected
 * sources, typed translations, ➖ remove); more: boxes an ➕ adds (counted in of and hand, never in hk / bk: a new box
 * holds no place).
 */
export function boxPage(p, edits = null, more = 0) {
  const over = new Map((Array.isArray(edits) ? edits : []).filter(isObj).map((u) => [Number(u.id), u]));
  const out = { of: more, hand: more, lettered: 0, hlet: 0, hk: [], hu: [], hl: [], bk: [], bl: [], ak: [], au: [] };
  const hands = [];
  for (const u of p.units || []) {
    const ed = over.get(Number(u.id)) || {};
    if (ed.remove === true) continue;
    out.ak.push(lineKey(u)); out.au.push(Number(u.id));
    const tr = typeof ed.tr === "string" ? ed.tr : String(u.tr || "");
    if (!(typeof ed.src === "string" ? ed.src : u.src) && !tr.trim()) continue;
    if (typeof ed.keep === "boolean" ? ed.keep : !!u.keep) continue;
    out.of += 1;
    out.hand += !!u.hand;
    const done = !!String(u.tr || "").trim();
    out.bk.push(lineKey(u));
    if (u.hand) hands.push([Number(u.id) || 0, boxKey(u), done]);
    if (done) { out.lettered += 1; out.hlet += !!u.hand; out.bl.push(lineKey(u)); }
  }
  hands.sort((x, y) => x[0] - y[0]);
  for (const [id, k, done] of hands) { out.hu.push(id); out.hk.push(k); if (done) out.hl.push(k); }
  return out;
}

export class BoxRule {
  /** pipe: the FakePipeline (its `bills` map), job, d(): the project's detail as it is now, hy4(): an Hy4 project,
   *  task: the task (a start / continue holds credits: it bills what it letters; a paid edit too, its own boxes). */
  constructor(pipe, job, d, hy4, task = {}) {
    this.bills = pipe.bills || (pipe.bills = new Map());
    this.job = job;
    this.d = d;
    this.hy4 = hy4;
    this.credit = task.action === "start" || task.action === "continue";
    this.paid = null;   // {page, base, more, ok0}: this task's paid edit
    // pricing v2 (a task with bx: 2): a fix (an edit / a redo with the clear fix) and a further run (a continue with
    // again 1) are counted once, when the task letters its first page. The stand takes the fix's p / b as priced (the
    // real job counts its own and bills at most those: deploy/pipeline.py fix_gate, _fix_count)
    this.fixTask = task.bx === 2 && isObj(task.fix) && ["edit", "redo"].includes(task.action) ? task.fix : null;
    this.again = task.bx === 2 && task.again === 1 && task.action === "continue";
    this.counted = false;
    this.v2 = task.bx === 2;
    this.mayOwn = this.v2 && Number.isSafeInteger(task.own) ? task.own : 0;   // the pages a free step may letter on our cost
  }

  get rec() {
    let r = this.bills.get(this.job);
    if (!r) {   // (a project read before the stand kept records, or being read now: its pages read, nothing confirmed)
      r = { pages: {} };
      for (const p of (this.d() || {}).pages || []) r.pages[p.name] = { rd: true, ok: 0, n: 0, hn: 0, hy4r: this.hy4() };
      this.bills.set(this.job, r);
    }
    return r;
  }
  page(p) { return this.rec.pages[p.name] || (this.rec.pages[p.name] = { rd: true, ok: 0, n: 0, hn: 0, hy4r: this.hy4() }); }
  /** the page's free places used: the marks of the added boxes that took one (the record's fx; only grows) */
  fx(p) { return this.page(p).fx || []; }
  /** page p was lettered (c: its boxes now): its lettered added boxes take the free places left, but those that hold a
   *  confirmed place (deploy/pipeline.py claim) */
  claim(p, c) {
    const r = this.page(p), fx = r.fx || [], L = placed(r);
    const add = c.hl.filter((k) => !fx.includes(k) && !L.has(k)).slice(0, Math.max(0, FREE_ADD - fx.length));
    if (add.length) r.fx = [...fx, ...add];
  }
  /** ↶ / ↷ of a step that added a box (c0: page p's boxes before the move): ↶ gives the box's free place back, at most
   *  FREE_BACK times a page; ↷ takes the place and the giving back again (deploy/pipeline.py place_back) */
  placeBack(p, c0, back) {
    const r = this.page(p), c = boxPage(p), L = placed(r);
    let fx = [...(r.fx || [])], fb = r.fb || 0;
    for (const k of back ? c0.hk.filter((x) => !c.hk.includes(x)) : c.hk.filter((x) => !c0.hk.includes(x))) {
      if (back && fx.includes(k) && fb < FREE_BACK) { fx = fx.filter((x) => x !== k); fb += 1; }
      else if (!back && !fx.includes(k) && !L.has(k) && fb > 0 && fx.length < FREE_ADD) { fx.push(k); fb -= 1; }
    }
    r.fx = fx; r.fb = fb;
  }
  /** ... and its other lettered boxes the confirmed places left, as lf (deploy/pipeline.py _claim_placed) */
  claimPlaced(p, c) {
    const r = this.page(p), L = placed(r), fx = r.fx || [];
    const add = c.bl.filter((k) => !L.has(k) && !fx.includes(k)).slice(0, Math.max(0, r.ok - L.size));
    if (add.length) r.lf = [...(r.lf || []), ...add];
  }
  /** a task that holds credits bills page p's lettered boxes (deploy/pipeline.py _claim_billed): into lx while the
   *  page has confirmed places (a paid edit: at most its own n, never one of lf), one of lf moves to lx -> the page's n */
  claimBilled(p, c) {
    const r = this.page(p), fx = r.fx || [], first = !r.lx;
    const lx = [...(r.lx || [])], lf = [...(r.lf || [])], paid = this.paid;
    const cap = !paid || first ? Infinity : paid.base + paid.more - r.n;
    let add = 0;
    for (const k of c.bl) {
      if (fx.includes(k) || lx.includes(k)) continue;
      if (add >= cap) break;
      if (lf.includes(k)) {
        if (paid && !first) continue;
        lf.splice(lf.indexOf(k), 1);
      } else if (lx.length + lf.length >= r.ok) continue;
      lx.push(k); add += 1;
    }
    r.lx = lx;
    if (lf.length) r.lf = lf; else delete r.lf;
    if (!first) return Math.min(r.n + add, r.ok);
    const n = Math.max(r.n, Math.min(lx.length, r.ok));
    return paid ? Math.min(n, paid.base + paid.more) : n;
  }
  shown() { return ((this.d() || {}).pages || []).filter((p) => p.hidden !== true); }
  room(p, c = boxPage(p)) { return roomOf(this.page(p), c, this.fx(p)); }
  /** boxes of shown pages beyond their room: no quote holds them yet */
  unconfirmed() { return this.shown().reduce((s, p) => { const c = boxPage(p); return s + Math.max(0, c.of - this.room(p, c)); }, 0); }
  waits() { return this.unconfirmed() > 0; }

  /** status.json's `bx` (project totals only; src/box.js cleanBx). */
  totals() {
    let rd = 0, n = 0, ok = 0, hrd = 0, hn = 0, open = 0;
    for (const r of Object.values(this.rec.pages)) {
      if (!r.rd) continue;
      rd += 1; n += r.n; ok += r.ok; hn += r.hn; hrd += r.hy4r ? 1 : 0;
    }
    for (const p of this.shown()) {   // (billed: the boxes of lx it has; a record without lx: its n)
      const c = boxPage(p), r = this.page(p);
      const have = r.lx ? c.bk.filter((k) => r.lx.includes(k)).length : r.n;
      open += Math.max(0, c.of - free(c, this.fx(p)) - have);
    }
    return { v: 1, rd: z4(rd), q: z4(n + open), qa: z4(), ok: z3(ok), oka: z3(), n: z3(n), a: z3(),
      hy4: { rd: hrd, n: hn, a: 0, rf: 0 }, rf: 0, ...(this.rec.fix ? { fix: { ...this.rec.fix } } : {}),
      ...(this.v2 ? { own: this.rec.own || 0 } : {}) };
  }
  /** each page's numbers in the sealed detail, `bx` (deploy/pipeline.py _Bill.numbers): {ok, hand, of, fu, fh, lu, lh} */
  numbers(p) {
    const c = boxPage(p), fx = this.fx(p), L = placed(this.page(p));
    return { ok: this.page(p).ok, hand: c.hand, of: c.of, fu: fx.length, fh: c.hu.filter((_, i) => fx.includes(c.hk[i])),
      lu: L.size, lh: c.au.filter((_, i) => L.has(c.ak[i])) };
  }

  /** a confirm: every box of a shown page beyond its free ones is held (what was confirmed stays confirmed, the places
   *  used stay used: deploy/pipeline.py _need) */
  confirmAll() { for (const p of this.shown()) { const c = boxPage(p), r = this.page(p); r.ok = Math.max(r.ok, need(r, c, this.fx(p))); } }

  /** 🈯 A start that rests with the question on the page language: its pages are known, none counts as read. */
  unread() {
    const pages = {};
    for (const p of this.d().pages) pages[p.name] = { rd: false, ok: 0, n: 0, hn: 0, hy4r: this.hy4() };
    this.bills.set(this.job, { pages });
  }

  /** A start read its pages (🈯 or the answer it waited for did): their records, no line translated yet; the limit's
   *  own confirm. */
  read(task, sealed) {
    const pages = {};
    for (const p of this.d().pages) { pages[p.name] = { rd: true, ok: 0, n: 0, hn: 0, hy4r: this.hy4() }; p.units.forEach((u) => { u.tr = ""; }); }
    this.bills.set(this.job, { pages });
    const auto = isObj(task.auto) ? task.auto : null;
    if (auto && this.waits()) {
      const budget = Math.min(Number.isSafeInteger(sealed.quote_auto) ? sealed.quote_auto : 0, Number(auto.credits) || 0);
      const t = this.totals();
      if (budget > 0 && autoCost(auto, t.rd.app, t.q.app, t.qa.app, t.n.app, t.a.app) <= budget) this.confirmAll();
    }
  }

  /** A confirm (a continue's `quote`, the sealed one beside it): -> true when taken (refused: false, nothing changed). */
  confirm(task, sealed) {
    const q = task.quote, t = this.totals();
    const s = isObj(sealed.quote_ok) ? sealed.quote_ok : null;   // (boxPair already refused one that differs)
    if (!this.waits() || q.n !== t.q.app || q.a !== t.qa.app || (s && (s.n !== q.n || s.a !== q.a))) return false;
    this.confirmAll();
    return true;
  }

  /** The pages a run letters now: shown, all their boxes within the room, not lettered yet (or marked to be again). */
  toLetter() { return this.shown().filter((p) => (!p.done || p.relettering) && boxPage(p).of <= this.room(p)); }

  /** A page's lines get their translation when it is lettered (the gate let it through). */
  translate(p) {
    const i = this.d().pages.indexOf(p) + 1;
    for (const u of p.units) if (u.src && !u.keep && !String(u.tr || "").trim()) u.tr = `Made-up line ${i}.${u.id}`;
  }

  /** Page p was lettered: its lettered added boxes take the free places left (claim); a task that holds credits bills
   *  its lettered boxes beyond the free ones (those of fx it has), at most its confirmed ones (a paid edit: its own
   *  page, at most its n more: claimBilled); the boxes left take the confirmed places left (claimPlaced, lf). */
  lettered(p) {
    const r = this.page(p), c = boxPage(p);
    if ((this.fixTask || this.again) && !this.counted) {   // (pricing v2: this fix / further run, once)
      const f = this.rec.fix || (this.rec.fix = { r: 0, p: 0, b: 0 });
      f.r += 1;
      if (this.fixTask) { f.p += this.fixTask.p; f.b += this.fixTask.b; }
      this.counted = true;
    }
    this.claim(p, c);
    if (this.paid && p.name !== this.paid.page) return;
    if (this.credit || this.paid) {
      const n = this.claimBilled(p, c);
      if (n > r.n) { if (this.hy4()) r.hn += n - r.n; r.n = n; }
    }
    if (this.paid) {   // what the paid edit did not letter is given back
      const billed = r.n - this.paid.base;
      if (billed < this.paid.more) r.ok = Math.max(this.paid.ok0, r.ok - (this.paid.more - billed));
      this.paid.done = true;
    }
    this.claimPlaced(p, c);
  }

  /**
   * An edit's gate (deploy/pipeline.py edit_gate), before anything is written: edits = its `units` (a line edit), more =
   * 1 for a ➕ box. A paid edit raises the page's ok by its n.
   */
  gate(task, sealed, page, edits, more) {
    const r = this.page(page), c = boxPage(page), a = boxPage(page, edits, more);
    // (a page beyond its room already waits for its quote, whatever the edit adds: deploy/pipeline.py edit_gate)
    if (c.of > this.room(page, c)) refuse("quote_needed");
    // (the room as the edit leaves it: a lettered box it takes away or keeps keeps its place used)
    const o = a.of - roomOf(r, a, this.fx(page));
    const extra = isObj(task.extra) ? task.extra : null;
    if (o <= 0) {
      if (extra) refuse("quote_changed");   // (the page priced boxes this edit does not add)
      return;
    }
    if (page.hidden === true) refuse("quote_needed");
    if (!extra) refuse("quote_needed");
    if (extra.n !== o || (isObj(sealed.extra_ok) && sealed.extra_ok.n !== extra.n)) refuse("quote_changed");
    this.paid = { page: page.name, base: r.n, more: o, ok0: r.ok, done: false };
    r.ok += o;
  }

  /** Pricing v2: a change that letters pages lettered before has a price, and this task named none: nothing is done.
   *  A task of the free group has none, whatever it brings (`free`): a fix an older page sent with it counts nothing. own:
   *  the pages such a task letters on the service's own cost, counted first (status `own`); more than the task was
   *  given: undo_paused (deploy/pipeline.py own_gate). */
  needFix(task, free = false, own = 0) {
    if (free) {
      this.fixTask = null;
      if (this.v2 && own > this.mayOwn) refuse("undo_paused");
      if (own) this.rec.own = (this.rec.own || 0) + own;
    } else if (task.bx === 2 && !this.fixTask) refuse("quote_needed");
  }

  /** A redo of a page waiting for its quote (beyond its room, or not translated yet) is refused (the stand reads no page twice). */
  redoGate(page) {
    const c = boxPage(page);
    const untranslated = page.units.some((u) => u.src && !u.keep && !String(u.tr || "").trim());
    if (c.of > this.room(page, c) || untranslated) refuse("quote_needed");
  }

  /** The task failed: a paid edit that lettered nothing gives its room back. */
  giveBack() {
    if (this.paid && !this.paid.done) this.page({ name: this.paid.page }).ok = this.paid.ok0;
  }
}
