// SPDX-License-Identifier: AGPL-3.0-only
// ↶ ↷ The page's undo / redo history in the online service: window.historySource for web/history.js (the page's Undo /
// Redo, the keys, the 🕘 list, the 🎨 editor's stored steps) and for the agent tools of this tab (web/agent_backend.js),
// set by cloud.js cloudStart. One list per page, merged from two places:
//   - the text steps (hand edits, an agent's edits, the translator model's) are kept by the GPU job with the project
//     (sealed like every project file); the opened detail carries each page's steps (pages[].hist {cursor, steps}).
//     Undoing or redoing one is one edit task {page, history: "undo" | "redo"} sealed to the GPU job (one of the day's
//     tasks; pricing v2: one of the day's free changes instead, cloud.js cloudMove), which letters the page
//     again (pricing v2: a step that lettered the page keeps the page before and after it, so its ↶ / ↷ puts the page
//     back from that saved page; where there is none the service letters it on its own cost, histCloudAgain; never a
//     price; a change over many pages (🔍 Replace all) is one step for all its pages, moved together from any of them:
//     box_cloud.js boxHistPlan); the page (each page of such
//     a group) follows it as it follows a 💾 Apply (the project shows as being worked on until the job is done);
//   - the drawing steps (a 💾 Save or 🗑 of the 🎨 editor, an agent's drawing tool) are kept by this tab: listed in the
//     sealed drawing JSON (web/draw_cloud.js `hist`), the layers each step left in own sealed objects beside it, read
//     only for an undo or a redo; undoing one puts the layers back at once, with no task. 30 are kept per page (fewer only
//     when the project's drawing storage is full, or a page's frame shapes are very many); a step whose stored layer is
//     gone is passed over.
// The order: the text steps by their number (the GPU job counts them); a drawing step keeps the number of the newest text
// step there was when it was made (`ta`) and goes right after that one (two clocks a second apart never swap two steps).
// The time shown: the GPU job's clock for a text step; for a drawing step this tab's clock corrected by its offset to GET
// /api/time (the clock sealed tasks are stamped with). The newest applied step is what Undo takes, the oldest undone one
// what Redo takes. A new drawing step drops the undone text steps from the redo side (named in the
// drawing JSON, `tvoid`, until the GPU job's next text step cuts them); a new text step drops the undone drawing steps
// (an undone drawing step keeps the newest text step's number of that moment, `ut`: a text step made after it voids it).
// Locked (history.js says why) while the project is being worked on (a task of it on its way included), while the page
// is not lettered yet, and while the project is not wholly lettered (no edit task is taken then; but one that waits for
// its quote takes ↶ ↷, for a page without its picture too: hcLock). A text step's undo /
// redo names the step the page means (`step`): the GPU job refuses (no_undo / no_redo) when its own next one is another,
// so a list older than the job's never moves a step it does not show. A drawing save waits (refused, histCloudStamp)
// while the project is being worked on or a history task of the page is on its way: its place in the list is read from
// the text steps, which are about to change then.
"use strict";
// off: the service's clock minus this tab's (seconds), asked again every 10 minutes; sent: "job|page" -> the history
// task this tab sent {rev, upd (the project's at sending), at, seen (the project was seen at work since), task (its
// fields), again (it went out a second time: histCloudAgain)}, one for all the pages the task moves
const HC = { off: null, offAt: 0, sent: new Map() };
// the GPU job's refusals said in the page's words (page_waiting: the page waits for its 🈂 / 🔎; projects.js says it
// for a 💾 Apply, the list keeps it here with the others; undo_paused: a step the service would letter on its own cost, and
// the account's pages for that are used up for today; move_letters: one that was not sent again, this tab knows nothing of it)
const HC_CODES = ["history_locked", "no_undo", "no_redo", "page_waiting", "undo_paused", "move_letters"];

async function hcOffset() {
  if (HC.off !== null && Date.now() - HC.offAt < 600000) return HC.off;
  try {   // (the answer is whole seconds, taken somewhere between the ask and the answer: the middle of both)
    const t0 = Date.now(), now = Number((await api("/api/time"))?.now), t1 = Date.now();
    if (Number.isFinite(now) && now > 0) { HC.off = now + 0.5 - (t0 + t1) / 2000; HC.offAt = t1; }
  } catch (e) { if (e.stale) throw e; }
  return HC.off ?? 0;
}
const hcSeq = (id) => { const m = /^s(\d+)$/.exec(String(id || "")); return m ? Number(m[1]) : 0; };
/** a refusal as history.js and the agent tools read it: .code (+ .locked), the page's sentence */
function hcRefuse(code, locked = "") {
  const e = new Error(code === "history_locked" && locked && typeof histLockTitle === "function" ? histLockTitle(locked) : t("code." + code));
  e.code = code;
  if (code === "history_locked") e.locked = locked || "running";
  return e;
}
/** the project as the page knows it (the open one, kept fresh by the page's polling), or read now */
const hcJob = async (cid, fresh) => (!fresh && MG.job?.id === cid ? MG.job : cloudJob(cid));
const hcTextSteps = (p) => (p && p.hist && Array.isArray(p.hist.steps) ? p.hist.steps.filter((s) => s && typeof s.id === "string") : null);

/** a history task this tab sent: settled once the project was at work and is not any more (or moved on); a refusal of
 * the GPU job (the project left as it was, its code clear) said in the page's words */
function hcSettle(job, page) {
  const k = job.id + "|" + page, s = HC.sent.get(k);
  if (!s) return;
  if (mgActive(job.state)) { s.seen = true; return; }
  const moved = s.seen || Number(job.rev || 0) > s.rev || Number(job.updated || 0) > s.upd;
  if (!moved && Date.now() - s.at < 120000) return;   // not taken up yet
  HC.sent.delete(k);
  if (moved && job.note_code === "edit_failed" && HC_CODES.includes(job.error_code)) toast(tLater(t, "code." + job.error_code), true, 9000);
}
/** one history task sent now, for the pages it moves */
function hcSent(job, pages, task) {
  const s = { rev: Number(job.rev || 0), upd: Number(job.updated || 0), at: Date.now(), seen: false, task };
  for (const pg of pages) HC.sent.set(job.id + "|" + pg, s);
}
/** ↶ ↷ The service puts a step back from the page's saved copy, with no card; where there is no such copy it changes
 * nothing and says move_letters. The same step then goes out once more by itself, no question, no price: the service
 * letters the page on its own cost now (deploy/worker/src/projects.js boxTask, `letters`). Called for every project read,
 * before anything of it shows (cloud.js cloudJob): the page, its toasts and an agent's wait see one step on its way,
 * never a failure in between. A step sent by another tab, or before a reload, is not this tab's: its words say so. */
window.histCloudAgain = (job) => {
  if (job.error_code !== "move_letters" || mgActive(job.state)) return;
  const s = [...HC.sent].filter(([k, x]) => k.startsWith(job.id + "|") && x.task).map(([, x]) => x).sort((a, b) => b.at - a.at)[0];
  const newer = s && (Number(job.rev || 0) > s.rev || Number(job.updated || 0) > s.upd);
  if (!s || (s.again ? newer : !newer && !s.seen)) return;   // (said of an older step; or of this one's second try)
  if (!s.again) {
    Object.assign(s, { again: true, rev: Number(job.rev || 0), upd: Number(job.updated || 0), at: Date.now(), seen: false });
    cloudTask(job.id, "edit", s.task).catch((e) => {
      for (const [k, x] of [...HC.sent]) if (x === s) HC.sent.delete(k);
      if (!e.stale) toast(e.message, true, 9000);
    });
  }
  Object.assign(job, { state: "queued", note_code: "", error_code: "" });   // (as the next reading will say)
};
function hcLock(job, p) {
  const s = HC.sent.get(job.id + "|" + (p ? p.name : ""));
  if (mgActive(job.state) || s) return "running";
  if (!p) return "no_base";
  // (a page whose 🈂 / 🔎 or lines sent to the model did not end is not locked: nothing is queued between two tasks, and
  // ↶ calls that work off; while a task of the project is queued or runs, the project is active: "running" above)
  // a project that waits for its quote takes ↶ ↷ all the same: a finished page read again that found more text has its
  // finished picture one ↶ away, free (the GPU job keeps it), whether or not the quote is ever confirmed
  const quote = job.state === "awaiting" && job.note_code === "quote";
  if (!p.done) return quote && (hcTextSteps(p) || []).length ? "" : "no_base";
  if (quote) return "";
  // a project not wholly lettered takes no edit task (the service answers not_finished until ▶ Continue letters the rest)
  return Number(job.n_pages) > 0 && Number(job.n_done) < Number(job.n_pages) ? "project" : "";
}

/** The merged history of one page -> {view (history.js's shape), job, tseq (the newest text step's number), tids}.
 * fresh: the project read now (an undo / redo, the agent tools); strict: a drawing history that cannot be read fails. */
async function hcView(cid, page, o = {}) {
  const job = await hcJob(cid, o.fresh);
  const p = (job.pages || []).find((x) => x.name === page) || null;
  hcSettle(job, page);
  const off = await hcOffset();
  const all = hcTextSteps(p) || [];
  let dr = { steps: [], tvoid: [] };
  if (p && p.done && window.drawStore && typeof window.drawStore.history === "function") {
    try { dr = await window.drawStore.history(cid, page); } catch (e) { if (e.stale || o.strict) throw e; }
  }
  const tvoid = new Set(dr.tvoid || []);
  const tseq = all.reduce((m, s) => Math.max(m, hcSeq(s.id)), 0);
  // (a voided step is hidden while it is undone only: one the GPU job redid after the drawing step named it is shown)
  const text = all.filter((s) => !(s.undone && tvoid.has(s.id))).map((s) => ({ id: s.id, who: String(s.who || "user"), what: String(s.what || "edit"),
    ...(Number.isInteger(s.n) ? { n: s.n } : {}), ts: Number(s.t) || 0, undone: !!s.undone, kind: "text" }));
  const draw = (dr.steps || []).filter((s) => !(s.undone && Number.isFinite(s.ut) && tseq > s.ut)).map((s) => ({ id: s.id, who: s.who,
    what: s.what, ...(Number.isInteger(s.n) ? { n: s.n } : {}), ts: Number(s.t) || 0, undone: !!s.undone, kind: "draw",
    // (a step without its text step's number: placed by time)
    ta: Number.isFinite(s.ta) ? s.ta : all.filter((x) => (Number(x.t) || 0) <= (Number(s.t) || 0)).reduce((m, x) => Math.max(m, hcSeq(x.id)), 0) }));
  // each drawing step after the text step it followed, before the next one; the text steps in their own order
  const merged = [];
  let di = 0;
  for (const s of text) {
    while (di < draw.length && draw[di].ta < hcSeq(s.id)) merged.push(draw[di++]);
    merged.push(s);
  }
  merged.push(...draw.slice(di));
  // applied steps first, then the undone ones (each in time order): steps[cursor - 1] is Undo's, steps[cursor] Redo's
  const steps = [...merged.filter((s) => !s.undone), ...merged.filter((s) => s.undone)];
  const cursor = steps.filter((s) => !s.undone).length, locked = hcLock(job, p);
  // what the model still owes the page (a 🈂 / 🔎 or lines that did not end): ↶ calls it off (the GPU job's history_step)
  const pending = !locked && p && p.hist && ["read", "translate", "line"].includes(p.hist.pending) ? p.hist.pending : "";
  const view = { page, cursor, locked, can_undo: !locked && (cursor > 0 || !!pending), can_redo: !locked && cursor < steps.length,
    ...(pending ? { pending } : {}), steps: steps.map(({ ts, ta, ...s }) => ({ ...s, t: ts ? ts - off : 0 })) };
  return { view, job, tseq, tids: all.map((s) => s.id), tvoid };
}

/** ↶ / ↷ one step of the page's merged history. A text step: one edit task to the GPU job (o.who "agent" for an agent
 * tool's call), answered at once with the state it will bring (queued: 1, locked until the job lettered the page); a
 * drawing step: put back in the drawing store now. */
async function hcStep(cid, page, dir, o = {}) {
  const { view, job, tseq, tvoid } = await hcView(cid, page, { fresh: true, strict: true });
  if (view.locked) throw hcRefuse("history_locked", view.locked);
  if (dir === "undo" && view.pending) {   // ↶ calls the model's unfinished work off: the GPU job puts the text in force back
    const off = { page, history: "undo", ...(o.who === "agent" ? { who: "agent" } : {}) };
    await cloudTask(cid, "edit", off);
    hcSent(job, [page], off);
    const { pending, ...rest } = view;
    return { ...rest, can_undo: false, can_redo: false, locked: "running", queued: 1, cancelled: pending };
  }
  const k = dir === "undo" ? view.cursor - 1 : view.cursor, s = view.steps[k];
  if (!s) throw hcRefuse("no_" + dir);
  if (s.kind === "draw") {
    try { await window.drawStore.histMove(cid, page, dir, { id: s.id, tseq }); }
    catch (e) { throw e.code === "no_undo" || e.code === "no_redo" ? hcRefuse(e.code) : e; }
    return (await hcView(cid, page, { fresh: true })).view;
  }
  // an applied step a drawing step once dropped from the redo side (the GPU job redid it since, e.g. for an older page):
  // undone now, it belongs on the redo side again, so the drawing JSON stops naming it first
  if (dir === "undo" && tvoid.has(s.id) && typeof window.drawStore?.histUnvoid === "function") await window.drawStore.histUnvoid(cid, page, [s.id]);
  // (the step this list shows as the one to move: the GPU job moves it or refuses, never another one)
  const task = { page, history: dir, step: s.id, ...(o.who === "agent" ? { who: "agent" } : {}) };
  await cloudTask(cid, "edit", task);
  // (a change over many pages moves as one: each page of its group waits for the job, as this one does)
  const plan = typeof boxHistPlan === "function" ? boxHistPlan(job, task) : null;
  hcSent(job, plan ? plan.pages : [page], task);
  const moved = view.steps.map((x) => (x === s ? { ...x, undone: dir === "undo" } : x));
  const steps = [...moved.filter((x) => !x.undone), ...moved.filter((x) => x.undone)];
  return { page, cursor: view.cursor + (dir === "undo" ? -1 : 1), steps, can_undo: false, can_redo: false, locked: "running", queued: 1 };
}

const historyCloudSource = {
  online: true,
  /** o.fresh: the project read now (the agent tools), else as the page knows it */
  get: async (cid, page, o = {}) => (await hcView(cid, page, { fresh: !!o.fresh })).view,
  undo: (cid, page, o) => hcStep(cid, page, "undo", o),
  redo: (cid, page, o) => hcStep(cid, page, "redo", o),
};
window.historyCloudSource = historyCloudSource;
/** For web/draw_cloud.js: the stamp of a new drawing step (the service's clock; the text steps undone now, which it drops
 * from the redo side; the text steps there are; the newest one's number). Refused (code "draw_wait") while the project is
 * being worked on or a history task of the page is on its way: the text steps are about to change, so the drawing step's
 * place and what it drops cannot be known yet. */
window.histCloudStamp = async (cid, page) => {
  // (the project read now: the newest text step decides where this step goes)
  const job = await hcJob(cid, true), p = (job.pages || []).find((x) => x.name === page) || null, all = hcTextSteps(p);
  hcSettle(job, page);
  if (mgActive(job.state) || HC.sent.has(cid + "|" + page)) throw Object.assign(new Error(t("hist.drawWait")), { code: "draw_wait" });
  return { t: Date.now() / 1000 + await hcOffset(), tvoid: (all || []).filter((s) => s.undone).map((s) => s.id),
    tids: all ? all.map((s) => s.id) : null, tseq: (all || []).reduce((m, s) => Math.max(m, hcSeq(s.id)), 0) };
};
/** The account left the page (cloud.js cloudWipe): nothing of it stays here. */
window.histCloudWipe = () => { HC.sent.clear(); HC.off = null; HC.offAt = 0; };
