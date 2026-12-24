// SPDX-License-Identifier: AGPL-3.0-only
// How much of a project's work is done on the hosted service: one percentage over the whole of it, and whether every page can
// be read already. `work: {pct, readable}`, the same two fields the app on your own PC gets from its server
// (transapp/work_left.py). Worked out here, from the clear status alone (state, progress, n_pages, n_done, note_code):
// nothing more about a project leaves the sealed way for it.
//   - The number is time: the seconds of what is done ÷ the seconds of all there is to do, each stage at what it takes on the
//     service's card (PACE). Inside a piece it goes on with the clock, up to nearly the piece's end, and waits there.
//   - It never goes back; 99 at most while the project is at work, 100 when it is finished. Work asked for after the end (a
//     page translated again, an edit) is a new count, over that work alone. It is kept in this page's memory only, nothing of
//     it in the browser's storage: a page loaded anew counts from the status again.
//   - The signs are planned beside the translation there, so every page can be read shortly before the end.
// cloud.js asks for it: cloudJob (the open project), cloudRows (the list), cloudWipe (signing out).
"use strict";
window.workLeft = (() => {
  // the stages in their order: [seconds until its first page, seconds a page], four pages at a time on the card
  const PACE = { start: [20, 0], read: [12, 2], find: [10, 3.3], copy: [8, 1.2], make: [30, 7.5] };
  const ORDER = Object.keys(PACE), NEARLY = 0.95;
  const mem = new Map();   // project -> {pct, n: its pages, at: what was at work, since: when that began}
  const whole = (v) => (Number.isFinite(Number(v)) ? Math.max(0, Number(v)) : 0);
  /** The stage at work: finding the text is the reading's only note the service sends as "other" (pipeline.py CORE_NOTES). */
  const stage = (j) => j.state === "reading"
    ? (["cutting_strip", "shrinking", "loading"].includes(j.note_code) ? "start" : ["reading_model", "reading_again"].includes(j.note_code) ? "copy"
      : j.note_code === "other" ? "find" : "read")
    : ["erasing", "translating", "lettering"].includes(j.state) ? "make" : "start";
  /** {done, piece, all}: seconds done, of the piece at work and of everything. */
  function seconds(j) {
    const total = whole(j.n_pages), ready = whole(j.n_done), p = j.progress || {}, at = stage(j);
    const again = total > 0 && ready >= total;   // (every page was there before: this work is about the pages it names)
    const n = Math.max(1, again ? whole(p.of) : total);
    const todo = again && ["start", "make"].includes(at) ? ["start", "make"] : ORDER;   // (such work reads a page only when asked to)
    const of = (k) => PACE[k][0] + PACE[k][1] * n;
    const step = Math.max(0, whole(p.step) - 1);   // (the page it names is at work, not over)
    // (a stage that looks at some of the pages only: its share of them)
    const over = at === "make" && !again ? Math.min(ready, n) : at === "start" ? 0 : Math.min(n, whole(p.of) ? (step / whole(p.of)) * n : 0);
    const before = todo.slice(0, todo.indexOf(at)).reduce((s, k) => s + of(k), 0);
    return { done: before + (over > 0 ? PACE[at][0] + over * PACE[at][1] : 0), piece: over > 0 ? PACE[at][1] : PACE[at][0] + PACE[at][1],
      all: todo.reduce((s, k) => s + of(k), 0), at: `${at}|${over}|${n}` };
  }
  function of(j, now = Date.now()) {
    if (!j || !j.id) return null;
    const active = mgJobActive(j);   // (an upload that was cut off is not at work)
    const total = whole(j.n_pages), readable = total > 0 && whole(j.n_done) >= total, id = String(j.id);
    if (j.state === "done") {
      mem.delete(id);
      return { pct: 100, readable: true };
    }
    const was = mem.get(id);
    const m = was && !(was.n && total > was.n) ? was : { pct: 0, n: total, at: "", since: now };   // (pages were added: a longer way than the one shown)
    const s = seconds(j);
    if (m.at !== s.at) { m.at = s.at; m.since = now; }
    if (active) {
      const inside = j.state === "waiting" ? 0 : Math.min(NEARLY * s.piece, Math.max(0, now - m.since) / 1000);
      m.pct = Math.min(99, Math.max(m.pct, Math.floor((100 * (s.done + inside)) / s.all)));
    } else if (!was && whole(j.n_done) > 0) {   // at rest, and never seen at work here: the pages it has
      m.pct = readable ? 99 : Math.min(99, Math.floor((100 * seconds({ ...j, state: "translating", progress: null }).done) / s.all));
    }
    m.n = total || m.n;
    mem.set(id, m);
    return { pct: m.pct, readable };
  }
  return { of, wipe: () => mem.clear() };
})();
