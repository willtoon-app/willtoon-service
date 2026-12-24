// SPDX-License-Identifier: AGPL-3.0-only
// A small model of the GPU job under the box rule (src/box.js; CONTRACT §5.2 "The box rule"), for the Worker's tests.
// It keeps a made-up project's pages (text boxes, signs / sound effects), runs the task the Worker sent and writes the
// clear status.json the Worker reads: state, codes and the `bx` totals. No pictures and no sealed files: the Worker
// reads none of them. What the model does per task is what the GPU job promises the Worker:
//   - a page is read once; its boxes are counted when it is read
//   - no box is translated before a person confirmed a quote that holds it (the gate), whatever the task
//   - a confirm whose numbers are not the project's own now is refused (error code quote_changed, nothing changed)
//   - a task delivered a second time is run once (the second delivery changes nothing)
//   - the counts never fall: a page that was read stays read, a box that was lettered stays billed, hidden or not
//   - a box that was lettered keeps its billing: a sign / sound effect whose art lettering was not kept stays one box,
//     whatever a later run of its page does (a run bills as art only signs it letters for the first time)
//   - rf: the pages marked as failed ("failed pages are free", to the letter). A run that fails on our side marks every
//     shown page it left unfinished: the confirmed pages it still had to letter, and the pages it had read itself (a
//     run that breaks before it rests at the quote leaves its own reading free too). The mark goes when the page is
//     lettered, when a later run ends by itself (the page then rests at its quote), or when a person stops a run (then
//     it is unfinished by the person's choice). Hiding a marked page changes nothing
//   - only a task that holds credits moves the counts behind the price: an edit / a redo leaves rd, ok, oka, n, a, rf
//     as they are (it may hide, show, add or remove boxes: that changes q / qa, the next quote); a paid edit (below)
//     holds credits and moves ok and n of its own page
//   - the room of a page: the boxes confirmed for it and the boxes a person added (➕; free, never billed) that have a
//     free place: FREE_ADD places a page for the project's life (fu = used: a box added and lettered took one; held =
//     the added boxes here that hold one). A box taken away (➖, o.edit's removeAdded) keeps its place used:
//     free = min(hand, FREE_ADD - fu + held), deploy/pipeline.py _free. A confirmed place is used once a box was
//     lettered in it, and stays used (lu = used; inl = the text boxes here that hold one, hin = the added ones
//     among them, keptIn = the lines kept as drawn since that hold one): the room = inl + (conf - lu) + free, so a box
//     kept as drawn (keep) or taken away (removeAdded) does not refill it, and un-keeping a line that holds its place
//     is free (deploy/pipeline.py _room_of). A lettering takes the places left: the read lines first, then the added
//     boxes (the GPU job claims them by line id).
//     A ➕ box (o.add) or a kept line set to be lettered (o.unkeep) beyond the room of a page whose boxes are all within
//     it is a paid edit: the task's `extra.n` (and the sealed one, o.sealedExtra) must be the page's own count o,
//     else it is refused (quote_needed: none sent or the page is past its room / hidden; quote_changed: another n, or
//     an extra with nothing to pay); taken, the page's ok rises by o and the edit bills at most those o boxes (no art).
//     A refused or failed edit (o.failEdit) of a finished project leaves it as it was: note_code edit_failed (one at
//     its quote goes on waiting for it: note_code quote)
//   - hy4: hn / ha count the boxes billed while the project translated with Hy4 (a switch to Gemma bills the boxes
//     after it at the app's rate; those before keep Hy4's)
//   - the limit: a start whose task carries `auto` confirms its own quote at the quote point when the quote's boxes cost
//     no more than the lower of the clear budget and the sealed N (src/box.js autoCost), and letters on in that run
//   - the question on the page language (o.asks: the pages speak another one): a start or plain continue whose task
//     carries `may_ask` rests with note code other_lang, no page read, nothing confirmed, whatever its limit; only a
//     continue with `lang` answers it (o.sealedLang false: its sealed answer fits no question), and then runs as the
//     start would have, its limit too. Asked once: any later run goes on without asking
//   - pricing v2 (a task with bx 2; deploy/pipeline.py _Bill.fix_gate / _fix_count): `fix` = {r, p, b} in the status
//     once a further run or a fix was counted. A continue with `again` counts r + 1 once it lettered a page (however it
//     ended). An edit / redo whose own count (o.fix = {p, b}: the pages it letters again and their boxes) needs a fix:
//     none sent -> quote_needed, p or b below its count (or a sealed fix_ok, o.sealedFix, that differs) ->
//     quote_changed, failed (o.failEdit) -> internal: nothing counted. Taken: r + 1, p and b at most the task's numbers.
//     A task of the free group (o.free: ↶ ↷, "Undo this change", ➖, a page action …) needs none and counts none,
//     whatever it letters (o.fix) and whatever came with it. The pages it letters on the service's own cost (o.own: no
//     saved page puts them back) are counted apart, `own` in every status (0 too): never more than the task's `own`
//     (left out: 0), and none from the task's `own_by` on, else undo_paused, nothing changed
import { statusWrites } from "./world.mjs";
import { autoCost } from "../src/box.js";
import { envelopeHash, b64urlBytes } from "../src/blobs.js";

const sum = (a, f) => a.reduce((s, x) => s + f(x), 0);
export const FREE_ADD = 3;   // deploy/pipeline.py BOX_FREE_ADD

export class BoxGpu {
  /**
   * pages: [{t, s}] per page: text boxes, and signs / sound effects (made-up numbers). hy4: an Hy4 project.
   * whole: a project with more pages than a task allows is refused whole (too_many_pages, nothing read), as the core
   * does today; without it the model reads as many pages as the task allows and a later task reads on.
   */
  constructor(w, ch, pages, { hy4 = false, user, whole = false } = {}) {
    this.w = w;
    this.whole = whole;
    this.id = ch.id;
    this.user = user || ch.user;
    this.hy4 = hy4;
    this.rev = 1;
    this.ahead = 0;   // seconds the GPU container's clock is ahead of the Worker's (its status.json `updated`)
    this.state = "queued";
    this.codes = { note_code: "", error_code: "" };
    this.runs = 0;
    this.answered = false;   // the question on the page language: once a project
    this.ran = new WeakSet();   // the tasks that were run
    // per page: t text boxes to letter (hand of them added with ➕), kept lines (not lettered), s signs / sound effects;
    // conf / confArt: boxes / signs held by a confirm or a paid edit; done / ds: boxes / signs billed (never falling);
    // lt: boxes lettered on its picture now; art: signs whose art lettering was kept; failed: the mark; hn / ha: of
    // done / art, those billed while the project translated with Hy4
    // fu / held: the free places used, the added boxes here that hold one (made-up added boxes: lettered, holding one);
    // lu / inl / hin / keptIn: the confirmed places used, the text boxes here that hold one, the added ones among
    // them, the kept lines that hold one
    this.pages = pages.map((p) => ({ t: p.t, s: p.s, hand: p.hand || 0, kept: p.kept || 0, read: false, hidden: false, conf: 0,
      confArt: 0, done: 0, ds: 0, lt: 0, art: 0, failed: false, hy4r: false, hn: 0, ha: 0, tr: false,
      fu: p.fu ?? Math.min(FREE_ADD, p.hand || 0), held: p.held ?? Math.min(FREE_ADD, p.hand || 0),
      lu: 0, inl: 0, hin: 0, keptIn: 0 }));
    this.fixc = null;   // pricing v2: {r, p, b} once counted
    this.v2 = false;    // a task of pricing v2 ran: the status tells `own`
    this.own = 0;       // the pages free steps lettered on the service's own cost, for the project's life
  }

  /** pricing v2: a further run or a fix counted (the status's bx.fix) */
  addFix(r, p, b) {
    this.fixc = this.fixc || { r: 0, p: 0, b: 0 };
    this.fixc.r += r; this.fixc.p += p; this.fixc.b += b;
  }

  size(p) { return p.t + p.s; }
  /** the free part of page p's room (deploy/pipeline.py _free); more: added boxes an edit adds */
  free(p, more = 0) { return Math.min(p.hand + more, Math.max(0, FREE_ADD - p.fu) + p.held); }
  /** what an edit of page p that adds one box (add: ➕, else a kept line set to be lettered: one that holds its place
   *  while the page has such a line) adds beyond its room as the edit leaves it */
  over(p, add) {
    const placed = !add && p.keptIn > 0 ? 1 : 0;
    return this.size(p) + 1 - (p.inl + placed + Math.max(0, p.conf - p.lu) + this.free(p, add ? 1 : 0));
  }
  /** ➖ an added box taken away (a free edit, in o.edit): a box that held a place keeps it used (held: take one of
   *  those; else one that holds a confirmed place while there is one) */
  removeAdded(p, held = true) {
    if (p.hand < 1) return false;
    const h = held ? p.held > 0 : p.hand <= p.held;
    p.t -= 1; p.hand -= 1;
    if (h) p.held -= 1;
    else if (p.hin > 0) { p.hin -= 1; p.inl -= 1; }
    return true;
  }
  /** a read line kept as drawn (a free edit, in o.edit): one that holds a confirmed place keeps it used */
  keep(p) {
    if (p.t - p.hand < 1) return false;
    p.t -= 1; p.kept += 1;
    if (p.inl - p.hin > 0) { p.inl -= 1; p.keptIn += 1; }
    return true;
  }
  room(p) { return p.inl + Math.max(0, p.conf - p.lu) + this.free(p); }
  /** the boxes here that are billed (deploy/pipeline.py totals: the text boxes in the record's lx) */
  have(p) { return Math.min(p.done, p.inl); }
  /** read, shown pages with a box a confirm would bill (beyond those billed and the free ones) */
  open() { return this.pages.filter((p) => p.read && !p.hidden && this.size(p) - this.free(p) > this.have(p)); }

  /** The `bx` of the status.json: project totals only. */
  bx() {
    const P = this.pages;
    const zero3 = () => ({ app: 0, agent: 0, me: 0 });
    const zero4 = () => ({ app: 0, agent: 0, me: 0, choose: 0 });
    const n = sum(P, (p) => p.done), a = sum(P, (p) => p.art);
    const open = this.open();
    const rf = P.filter((p) => p.failed).length;
    return {
      v: 1,
      rd: { ...zero4(), app: P.filter((p) => p.read).length },
      q: { ...zero4(), app: n + sum(open, (p) => this.size(p) - this.free(p) - this.have(p)) },
      qa: { ...zero4(), app: a + sum(open, (p) => Math.max(0, p.s - p.ds)) },
      ok: { ...zero3(), app: sum(P, (p) => p.conf) },
      oka: { ...zero3(), app: sum(P, (p) => p.confArt) },
      n: { ...zero3(), app: n },
      a: { ...zero3(), app: a },
      hy4: { rd: P.filter((p) => p.hy4r).length, n: sum(P, (p) => p.hn), a: sum(P, (p) => p.ha),
        rf: P.filter((p) => p.hy4r && p.failed).length },
      rf,
      ...(this.fixc ? { fix: { ...this.fixc } } : {}),
      ...(this.v2 ? { own: this.own } : {}),
    };
  }

  /** (a page is marked failed only while its lettered picture is not stored, also one without any text: it is not finished,
   *  so a ▶ Continue holds its reading; deploy/pipeline.py counts, _Bill.settle) */
  nDone() { return this.pages.filter((p) => p.hidden || (p.read && !p.failed && p.lt >= this.size(p) && this.room(p) >= this.size(p))).length; }
  /** boxes of read, shown pages beyond their room (no quote holds them yet) */
  unconfirmed() { return sum(this.pages.filter((p) => p.read && !p.hidden), (p) => Math.max(0, this.size(p) - this.room(p))); }
  /** the pages a lettering run has to letter now: read, shown, wholly within the room, with a box not lettered yet (or marked) */
  left() { return this.pages.filter((p) => p.read && !p.hidden && this.room(p) >= this.size(p) && (p.lt < this.size(p) || p.failed)); }
  /** a confirm: every box of a read, shown page beyond its free ones is held (what was confirmed stays confirmed; the
   *  places used stay used: deploy/pipeline.py _need) */
  confirmAll() {
    for (const p of this.pages) {
      if (!p.read || p.hidden) continue;
      p.conf = Math.max(p.conf, p.lu + Math.max(0, this.size(p) - this.free(p) - p.inl));
      p.confArt = Math.max(p.confArt, p.s);
    }
  }
  /** page p is lettered now: its boxes that hold no place take the confirmed places left (the read lines first, then
   *  the added boxes), billed up to its ok (cap: a paid edit's own boxes), art for the signs lettered first */
  letter(p, keepArt, cap = Infinity, art = true) {
    let take = Math.max(0, p.conf - p.lu);
    const r = Math.min(take, Math.max(0, this.size(p) - p.hand - (p.inl - p.hin)));
    take -= r;
    const h = Math.min(take, Math.max(0, p.hand - p.held - p.hin));
    p.lu += r + h; p.inl += r + h; p.hin += h;
    p.lt = this.size(p);
    p.tr = true;
    const n = Math.max(p.done, Math.min(this.size(p), p.conf, cap));
    if (this.hy4) p.hn += n - p.done;
    p.done = n;
    if (art) {
      const fresh = Math.max(0, p.s - p.ds);   // (a sign lettered before keeps its billing)
      const a = Math.max(0, Math.min(fresh, keepArt ? keepArt(p, fresh) : fresh));
      p.art += a;
      if (this.hy4) p.ha += a;
      p.ds = Math.max(p.ds, p.s);
    }
    p.failed = false;
  }

  /** Write the status.json (a moment later than the last write). extra: fields that replace the model's own. */
  async write(state, codes = {}, extra = {}) {
    this.state = state;
    this.codes = { note_code: "", error_code: "", ...codes };
    this.w.advance(2);
    // the mark of the task that writes (deploy/pipeline.py): the first 24 letters of its envelope's hash (a write beside
    // a run: of the project's last task), and when that task arrived
    const by = this.task || this.w.modal.tasks.filter((t) => t.job === this.id).at(-1);
    const ct = by && by.envelope && by.envelope.ct;
    const mark = ct ? { task: { m: (await envelopeHash(b64urlBytes(ct))).slice(0, 24), at: Math.floor((this.task ? this.arrived : this.w.now) / 1000) } } : {};
    await statusWrites(this.w, this.id, { ...mark, state, n_pages: this.pages.length, n_done: this.nDone(), ...this.codes, rev: ++this.rev,
      bx: this.bx(), ...(this.ahead ? { updated: this.w.now / 1000 + this.ahead } : {}), ...extra }, this.user);
  }

  /** At rest after a run that neither failed nor was stopped. */
  restState() {
    if (this.unconfirmed() > 0) return ["awaiting", { note_code: "quote" }];
    return ["done", {}];
  }

  /**
   * Run a task as the Worker sent it (default: the last one). o:
   *   failRead k    the reading fails on our side after k more pages
   *   failAfter k   the lettering fails on our side after k more pages
   *   stopAfter k   the person stops the run after k more pages were lettered
   *   keepArt f     (page, fresh) -> how many of the page's `fresh` signs / sound effects (those this run letters for
   *                 the first time) keep their art lettering (default: all)
   *   sealed {n, a} the numbers sealed in a confirm's envelope when they differ from the clear ones
   *   sealedAuto N  the limit sealed in a start's envelope when it differs from the clear budget (`auto.credits`)
   *   asks          the first pages clearly speak another language than the project's
   *   sealedLang    false: the sealed answer is none of the two languages asked about
   *   edit fn       (pages, model) -> an edit / redo the GPU job's gate lets through as it is: changes the pages (hide,
   *                 show, a history step or a redo that brings boxes back, remove boxes)
   *   add i         an edit adds a box with ➕ on page index i (gated: free within the room, else a paid edit)
   *   unkeep i      an edit sets a kept line of page index i to be lettered (gated the same way)
   *   sealedExtra n the n sealed in a paid edit's envelope when it differs from the clear one
   *   free          a task of the free group: never a price, no fix counted (o.fix: what it letters all the same)
   *   own n         ... n of its pages are lettered on the service's own cost
   *   failEdit      the edit's lettering fails on our side (nothing of it is kept; failRead / failAfter / stopAfter
   *                 do the same to an `add` / `unkeep` edit)
   */
  async run(task = this.w.modal.tasks.at(-1), o = {}) {
    this.task = task;
    this.arrived = this.w.now;
    try { return await this.work(task, o); } finally { this.task = null; }
  }
  async work(task, o) {
    if (task.job !== this.id) throw new Error("the task is another project's");
    if (task.bx !== 1 && task.bx !== 2) throw new Error("a task of a box project without bx: 1 or 2");
    if ((task.fix || task.again) && task.bx !== 2) throw new Error("fix / again on a task without bx: 2");
    this.runs++;
    if (this.ran.has(task)) return undefined;   // a second delivery: nothing run, nothing written (deploy/pipeline.py _outdated)
    this.ran.add(task);
    this.v2 = task.bx === 2;
    const st0 = [this.state, { ...this.codes }];
    if (task.action === "edit" || task.action === "redo") {
      // (a project at its quote goes on waiting for it, note_code quote: pipeline _Bill.rest with the old counts)
      const atQuote = st0[0] === "awaiting" && st0[1].note_code === "quote";
      const refuse = (code) => this.write(st0[0], { ...st0[1], note_code: atQuote ? "quote" : "edit_failed", error_code: code });
      // pricing v2, the fix gate (before anything is written) and its count at the end
      const own = o.free ? null : o.fix || null;
      if (own && !task.fix) return refuse("quote_needed");
      if (o.free && o.own) {
        if (o.own > (task.own || 0) || this.w.now / 1000 >= (task.own_by ?? Infinity)) return refuse("undo_paused");
        this.own += o.own;   // (before the lettering: it stays when that fails)
      }
      if (task.fix && own) {
        const sealed = o.sealedFix || task.fix;
        if (sealed.p !== task.fix.p || sealed.b !== task.fix.b || own.p > task.fix.p || own.b > task.fix.b) return refuse("quote_changed");
      }
      if (own && o.failEdit) return refuse("internal");
      const fixed = () => { if (own && task.fix) this.addFix(1, Math.min(own.p, task.fix.p), Math.min(own.b, task.fix.b)); };
      const i = o.add ?? o.unkeep;
      if (i !== undefined || task.extra) {
        // the gate of an edit with its line edits or its added box (deploy/pipeline.py edit_gate)
        if (i === undefined) return refuse("quote_changed");   // an extra with nothing to pay
        const p = this.pages[i];
        if (o.unkeep !== undefined && p.kept < 1) throw new Error("no kept line on that page");
        if (!p.read || !p.tr) return refuse("quote_needed");   // (a page not translated yet waits for its quote)
        const of = this.size(p), over = this.over(p, o.add !== undefined);
        const n = task.extra ? task.extra.n : 0;
        if (over > 0) {
          if (of > this.room(p) || p.hidden || !task.extra) return refuse("quote_needed");
          if ((o.sealedExtra ?? n) !== n || n !== over) return refuse("quote_changed");
        } else if (task.extra) return refuse("quote_changed");
        // (a failure on our side or a person's stop: nothing of the edit is kept)
        if (o.failEdit || o.failRead !== undefined || o.failAfter !== undefined || o.stopAfter !== undefined) return refuse("internal");
        p.t += 1;
        if (o.add !== undefined) {   // (lettered in this task: it takes a free place while one is left)
          p.hand += 1;
          if (p.fu < FREE_ADD) { p.fu += 1; p.held += 1; }
        } else {   // (a kept line that holds its confirmed place takes it again)
          p.kept -= 1;
          if (p.keptIn > 0) { p.keptIn -= 1; p.inl += 1; }
        }
        p.conf += Math.max(0, over);
        // a paid edit bills at most its own boxes, its page only, no art; a free one bills nothing new
        this.letter(p, null, over > 0 ? p.done + n : p.done, false);
        fixed();
        const [s, c] = ["done", "awaiting"].includes(st0[0]) ? this.restState() : st0;
        return this.write(s, c);
      }
      if (o.edit) o.edit(this.pages, this);
      fixed();
      // an edit translates nothing new; a project that was done or waited rests as its boxes say now, any other keeps its state
      // (one that asks for its page language still asks)
      const [s, c] = ["done", "awaiting"].includes(st0[0]) && st0[1].note_code !== "other_lang" ? this.restState() : st0;
      return this.write(s, c);
    }
    // (the person's side, not ours: no page is marked)
    if (this.whole && this.pages.length > task.max_pages) return this.write("failed", { error_code: "too_many_pages" });
    const asking = st0[0] === "awaiting" && st0[1].note_code === "other_lang";
    if (task.lang) {
      if (!asking || o.sealedLang === false) return this.write(st0[0], { ...st0[1], error_code: "no_question" });
      this.answered = true;
    } else if (asking || (o.asks && task.may_ask && !this.answered)) return this.write("awaiting", { note_code: "other_lang" });
    if (task.quote) {
      const mine = this.bx();
      const sealed = o.sealed || task.quote;
      if (this.state !== "awaiting" || sealed.n !== task.quote.n || sealed.a !== task.quote.a
        || task.quote.n !== mine.q.app || task.quote.a !== mine.qa.app)
        return this.write(st0[0] === "queued" ? "failed" : st0[0], { ...st0[1], error_code: "quote_changed" });
      // (what was confirmed stays confirmed: boxes removed since do not lower the counts)
      this.confirmAll();
    }
    if (task.translator === "gemma") this.hy4 = false;
    const readNow = [];    // the pages this run reads itself
    const letteredNow = new Set();   // ... and the pages it letters (a start with the limit reads and letters)
    // pricing v2: a further run counts its fixed setup once it lettered a page, however it ended
    const again = () => { if (task.again && letteredNow.size > 0) this.addFix(1, 0, 0); };
    const ours = () => {   // the run failed on our side: the shown pages it left unfinished are marked
      for (const p of this.left()) p.failed = true;                       // confirmed, still to letter
      for (const p of readNow) if (!p.hidden && !letteredNow.has(p)) p.failed = true;   // read by this run, not finished
      again();
      return this.write("failed", { error_code: "fault" });
    };
    const stopped = () => {   // a person's stop: what this run had left is unfinished by choice
      for (const p of this.pages) if (!p.hidden) p.failed = false;
      again();
      return this.write("stopped");
    };
    // reading: the pages not read yet, up to the task's page limit
    let k = 0;
    for (const p of this.pages) {
      if (p.read) continue;
      if (this.pages.filter((x) => x.read).length >= task.max_pages) break;
      if (o.failRead !== undefined && k >= o.failRead) return ours();
      p.read = true;
      p.hy4r = this.hy4;
      readNow.push(p);
      k++;
    }
    if (o.failRead !== undefined) return ours();
    // the limit (a start's `auto`, a failed start's ▶ Continue too): at the quote point the quote is priced with the task's numbers; within the budget
    // and the N sealed in the envelope (o.sealedAuto; left out: the budget) it is confirmed here, as a person's confirm
    if (task.auto && this.unconfirmed() > 0) {
      const b = this.bx();
      const budget = Math.min(o.sealedAuto ?? task.auto.credits, task.auto.credits);
      this.byLimit = budget > 0 && autoCost(task.auto, b.rd.app, b.q.app, b.qa.app, b.n.app, b.a.app) <= budget;
      if (this.byLimit) this.confirmAll();
    }
    // lettering: confirmed boxes only (the gate)
    k = 0;
    for (const p of this.left()) {
      if (o.stopAfter !== undefined && k >= o.stopAfter) return stopped();
      if (o.failAfter !== undefined && k >= o.failAfter) return ours();
      this.letter(p, o.keepArt);
      letteredNow.add(p);
      k++;
    }
    if (o.stopAfter !== undefined) return stopped();
    if (o.failAfter !== undefined) return ours();
    // the run ended by itself: its confirmed pages are lettered, the others rest at the quote. No shown page stays marked
    for (const p of this.pages) if (!p.hidden) p.failed = false;
    again();
    const [s, c] = this.restState();
    return this.write(s, c);
  }

  /** What the counts cost under a price list {read, box, art} at full rates; back: the failed pages' reading left out. */
  cost(price, back = true) {
    const b = this.bx();
    return price.read * (b.rd.app - (back ? b.rf : 0)) + price.box * (b.n.app + (price.art - 1) * b.a.app);
  }
}
