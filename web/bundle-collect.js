// /static/collect.js
// SPDX-License-Identifier: AGPL-3.0-only
// 💾 One Apply for the changes of several pages. A page with changes not applied can be left without a question: what was
// changed on it is kept in this tab's memory (MG_BACK, projects.js: the same store that gives a failed edit's lines back),
// is laid over the page when it is shown again (lines.js mgBackApply), and goes out with the next 💾 Apply together with
// the other pages' changes: on the hosted service one task, one fixed setup, one ↶ for all its pages.
// MG.dirty (page numbers) holds every page with changes, shown or not, so what asks about unsaved pages stays right.
// One page goes as {page, units}, as ever; several as {edits: [{page, units}], what: "edit"} (your own PC: POST …/edits),
// each changed line with the text it was changed from (`was`): a line somebody else changed meanwhile is never overwritten.
// A service that does not take several pages at once (GET /api/info, features.edits_full) keeps the question at the turn.
// While your own PC letters what an Apply sent, pages turn too: a page left meanwhile is shown as sent until the answer, and
// what was not applied after all comes back as changes, the pages named (kpGone, kpRefused; the hosted service: MG_SENT).
// Not kept: a drawing's strokes (a picture, saved by itself, free): the question at the turn is about them alone.
// A sign-out, another project, a deleted project and a reload end what this tab holds (projects.js, cloud.js). Another
// project, a sample, the sign-out button and a reload ask first, also when the only page with changes is hidden (kpLost).
/* hosted */
// The hosted page keeps the changes in the browser too (web/kept_cloud.js): then nothing is lost, and nothing is asked.
/* /hosted */
"use strict";
const KP_PAGES = 500, KP_BYTES = 900000;   // of one task (transapp/jobs.py, deploy/pipeline.py MANY_PAGES; a sealed task's size)
const KP_SEALED = 1040000, KP_UTF8 = new TextEncoder();   // (the pages of a sealed task as they go: crypto.js TASK_MAX, with room for the rest of it)
const KP_FIELDS = ["tr", "src", "keep", "scale", "font", "dir", "box"];
const KP_TASKS = new WeakMap();   // the fields of the tasks made here -> {now, rest}: the pages in it, those that stay (box_cloud.js, cloud.js)

const kpOn = () => !!MG.job && !MG.job.sample && (!inCloud() || APP.info?.features?.edits_full === true);
const kpKey = (id, name) => id + "|" + name;
const kpPlace = (u) => JSON.stringify(u?.bbox ?? null);
const kpSpace = (k, v) => mgNorm(k, k === "tr" || k === "src" ? String(v ?? "").replace(/\s+/g, " ").trim() : v);
/** A line's field as its row shows it: the font is the one its letters stand in (lines.js lnFontOf). A lettering by numbers of
 * its own can stand in another font than the line's stored one, which stays as it was when the project's is chosen for it. */
const kpOf = (u, k) => (k === "font" ? lnFontOf(u) : u[k]);
/** Where a lettering of its own was dragged to: such a move is no text box of the line (transapp/letter_write.py edit_look). */
const kpOff = (u) => JSON.stringify(u?.look?.off ?? null);
/** What a line was when it was changed: its fields and its place on the page. */
const kpWas = (u) => ({ ...Object.fromEntries(KP_FIELDS.map((k) => [k, kpOf(u, k)])), at: kpPlace(u), off: kpOff(u) });
/** A size that would change nothing: the line's own lettering has no more room, or this app's letters stay as they are
 * (lines.js lnSizeFit, lnSizeAt). */
const kpFull = (u, now, p) => "scale" in u && (lnOwnStays(now, u) ? mgNorm("scale", lnSizeFit(now, Number(u.scale) || 1, p)) === mgNorm("scale", now.scale)
  : !lnOwnFont(now) && !!now.fit && Object.keys(u).every((k) => k === "id" || k === "scale") && lnSizeAt(now, Number(u.scale) || 1) === Number(now.fit.size));

/** The open page's changes, as they are kept: {job, page, body: {page, units: the changed lines}, on: {line: kpWas}}, or
 * null when no line and no text box is changed. (`leave`: the page is about to be left, kpBase) */
function kpForm(p, leave = false) {
  const units = lnEditUnits(p).filter((u) => Object.keys(u).length > 1);
  if (!units.length) return null;
  return { job: MG.job.id, page: p.name, body: { page: p.name, units }, on: kpBase(p, units, leave), kept: true };
}
/** What the open page's changed lines were when they were changed: as their rows were drawn. But a line somebody else changed
 * since keeps what it was before that (MG.drawn.back = {on: {line: kpWas}, told: {line: the kept change}}), else the next
 * 💾 Apply would take their text for the one that was changed here, and write over it without a word. The person was told
 * of it (`told`: the page said so when it opened, kpTold): an Apply on this page sends the line, and once it is changed
 * again it counts as drawn; only passed by (`leave`), its page is held back as before. */
function kpBase(p, units, leave = false) {
  const d = MG.drawn, b = d?.job === MG.job.id && d.page === p.name ? d.back : null, drawn = lnDrawn(p), on = {};
  units.forEach((x) => {
    const u = p.units.find((y) => y.id === x.id), c = b?.told[x.id]; if (!u) return;
    const same = !!c && KP_FIELDS.every((k) => (k in c) === (k in x) && kpSpace(k, c[k]) === kpSpace(k, x[k]));
    on[x.id] = b?.on[x.id] && (!c || (leave && same)) ? b.on[x.id] : kpWas({ ...drawn(u), bbox: u.bbox });
  });
  return on;
}
/** The open page's rows are about to be drawn again (lines.js mgRenderUnits), and the page was read again elsewhere: a line
 * changed here has another place or number by now, or is not there (the page is still being read, or the line is gone).
 * Its change goes the way of a page not shown: kept, it finds its line (kpSync) and is laid over it (lines.js mgBackApply). */
function kpCarry(p) {
  const d = MG.drawn; if (!kpOn() || d?.job !== MG.job.id || d.page !== p.name || !MG.dirty.has(MG.page)) return;
  const at = (list, id) => kpPlace(list.find((y) => y.id === id)), was = { ...(d.p || p), units: d.units };
  const units = lnEditUnits(was).filter((u) => Object.keys(u).length > 1 && at(d.units, u.id) !== at(p.units, u.id));
  if (!units.length) return;
  kpKeep({ job: MG.job.id, page: p.name, body: { page: p.name, units }, on: kpBase(was, units, true), kept: true });
  if (typeof FR !== "undefined" && FR.ed) units.forEach((u) => { FR.ed.units.delete(Number(u.id)); FR.ed.at.delete(Number(u.id)); });   // (a moved text box goes with its line)
  kpSync();
}
/** A line's newer change over an older one, field by field. A translation typed since is the line's text: it is not
 * translated again any more (as in the open page's rows, lines.js lnEditUnits). */
function kpOver(x, u) {
  if ("tr" in u && !("tr" in x) && !u.retranslate) delete x.retranslate;
  return Object.assign(x, u);
}
/** Changes to keep of a page, over what is kept of it and not laid over its lines yet. */
function kpKeep(e) {
  const k = kpKey(e.job, e.page), s = MG_BACK.get(k); if (!s?.on) { MG_BACK.set(k, e); return; }
  // (what waits has the numbers of before: each goes to its line as the rows stand now; one without a line gets a number no line has)
  const d = MG.drawn, to = kpTo({ units: d?.job === e.job && d.page === e.page ? d.units : [] }, s), on = { ...e.on };
  let none = Math.min(0, ...s.body.units.map((u) => u.id));
  const units = s.body.units.map((u, n) => { const id = to[n] ? to[n].id : --none; on[id] = s.on[u.id]; return { ...u, id }; });
  e.body.units.forEach((u) => { const x = units.find((y) => y.id === u.id); if (x) kpOver(x, u); else units.push(u); });
  MG_BACK.set(k, { ...e, body: { page: e.page, units }, on, kept: s.kept && e.kept });
}
/** The open page's rows are about to be drawn again, under changes not applied (lines.js mgRenderUnits): -> its new
 * MG.drawn.back. A line that stands elsewhere by now has none (its change: kpCarry). */
function kpAgain(p) {
  const d = MG.drawn; if (!kpOn() || d?.job !== MG.job.id || d.page !== p.name || !MG.dirty.has(MG.page)) return null;
  const at = (list, id) => kpPlace(list.find((y) => y.id === id)), was = d.back?.told || {};
  const units = lnEditUnits(p).filter((u) => Object.keys(u).length > 1 && at(d.units, u.id) === at(p.units, u.id)), on = kpBase(p, units, true);
  return { on, told: Object.fromEntries(units.filter((u) => was[u.id] && on[u.id] === d.back.on[u.id]).map((u) => [u.id, was[u.id]])) };
}
/** Kept changes (`s`) were laid over the open page. Lines somebody else changed since: that is said (`s.said`: it was, a
 * moment ago), and what they were stays known. */
function kpTold(p, s) {
  if (!kpOn() || !s.on || !MG.drawn) return;
  const on = { ...MG.drawn.back?.on }, told = { ...MG.drawn.back?.told }; let n = 0;
  s.body.units.forEach((u) => {
    if (s.on[u.id] && kpMoved(u, s.on[u.id], p.units.find((l) => l.id === u.id))) { on[u.id] = s.on[u.id]; told[u.id] = u; n++; }
    else { delete on[u.id]; delete told[u.id]; }
  });
  MG.drawn.back = { on, told };
  if (n && !s.said) kpSay([MG.page]);
}
/** The open page is about to be left. -> true: it may be (its changes, if any, are kept); false: the caller asks first.
 * (`own`: 💾 Apply itself goes to another page, its strokes are saved by then) */
function kpLeave(own = false) {
  const wait = !own && !!MG.applyRun && !kpGone(MG.applyRun), at = MG.page, p = MG.job && mgCur();
  if (!p || !MG.dirty.has(at)) return true;
  if (!kpOn() || wait || (typeof drDirty === "function" && drDirty())) return false;
  const e = kpForm(p, true);
  if (e) kpKeep(e); else if (!kpWaits(p)) MG.dirty.delete(at);
  return true;
}
/** An edit that did not take effect (lines.js mgSentSync: it failed; below: a line left as it was) is a change not applied
 * again. What was changed on the page since then, and is kept, wins field by field; both are measured against the line as
 * the project has it (never against the text of the edit that failed: kpMoved would take that for somebody's change). */
function kpBack(k, s, said = false) {   // (said: the caller says that the page changed, kpSay)
  MG_BACK.n = (MG_BACK.n || 0) + 1;   // (projects.js mgRefresh: something came back)
  if (!kpOn()) { MG_BACK.set(k, s); return; }
  const j = MG.job, i = j.pages.findIndex((p) => p.name === s.page), now = MG_BACK.get(k), on = { ...now?.on };
  const units = (s.body.units || []).filter((u) => Object.keys(u).length > 1).map(({ was, ...u }) => u);
  units.forEach((u) => { const l = j.pages[i]?.units?.find((x) => x.id === u.id), was = s.on?.[u.id] || (l && kpWas(l)); if (was) on[u.id] = was; });
  (now?.body.units || []).forEach((u) => { const x = units.find((y) => y.id === u.id); if (x) kpOver(x, u); else units.push(u); });
  if (!units.length) return;
  MG_BACK.set(k, { job: s.job, page: s.page, body: { page: s.page, units }, on, kept: !!now, said: said && i === MG.page });
  if (i >= 0) MG.dirty.add(i);
}
/** The project was read again: a kept change that the project has by now is none any more. On a page whose text was read
 * again elsewhere the lines can have other places and numbers: a change goes with its line (kpLine) and waits until the
 * person has looked at it (kpMoved). Only a line that is gone takes its change with it, and that is said; not while a run has
 * the project, or the page has no picture yet (its lines come). The flags of the pages follow (pages can come and go). */
function kpSync() {
  const j = MG.job, gone = []; if (!j || !kpOn()) return;
  for (const [k, s] of MG_BACK) {
    if (s.job !== j.id || !s.on) continue;
    const i = j.pages.findIndex((x) => x.name === s.page), p = j.pages[i]; if (!p) continue;   // (hidden meanwhile: kept until it is shown again)
    if (kpWaits(p)) continue;
    const to = kpTo(p, s); if (to.includes(undefined)) gone.push(i);
    const units = [], on = {};
    s.body.units.forEach((u, n) => { const l = to[n], r = l && kpRest(u, l, p); if (r) { units.push({ ...r, id: l.id }); on[l.id] = s.on[u.id]; } });
    if (units.length) Object.assign(s, { body: { page: s.page, units }, on }); else MG_BACK.delete(k);
  }
  kpFlags();
  const pages = kpNums(gone);
  if (pages) toast(() => lnT("gone", { pages }), true, 12000);
}
/** The lines of the page that its kept changes belong to, one for each (undefined: it has none). */
function kpTo(p, s) {
  const taken = new Set();
  return s.body.units.map((u) => { const l = kpLine(p.units || [], u.id, s.on[u.id], taken); if (l) taken.add(l.id); return l; });
}
/** Kept changes of a page that is being read again and does not have all their lines yet: they wait, also while it is open. */
function kpWaits(p) {
  const s = p && MG.job && MG_BACK.get(kpKey(MG.job.id, p.name));
  return !!s?.on && kpOn() && (mgActive(MG.job.state) || !p.done) && kpTo(p, s).includes(undefined);
}
/** The line a kept change belongs to, among the page's lines as they are now (`taken`: those that have theirs): its number at
 * its place; else, of the lines with the same original text, the one nearest to its place. None: the line is gone. */
function kpLine(units, id, on, taken) {
  const l = units.find((x) => x.id === id && !taken.has(id)); if (l && (!on || on.at === kpPlace(l))) return l;
  const at = on && JSON.parse(on.at), far = (x) => (at && x.bbox ? at.reduce((n, v, i) => n + Math.abs(v - x.bbox[i]), 0) : 0);
  return units.filter((x) => on && !taken.has(x.id) && kpSpace("src", x.src) === kpSpace("src", on.src)).sort((a, b) => far(a) - far(b))[0];
}
function kpRest(u, now, p) {
  const r = { ...u }; if (kpFull(u, now, p)) delete r.scale;
  if ("look" in r && !now.lettering) delete r.look;   // (🤖 "Use this app's lettering": it has it)
  KP_FIELDS.forEach((k) => {
    if (!(k in r) || mgNorm(k, r[k]) !== mgNorm(k, kpOf(now, k))) return;
    delete r[k];
    if (k === "src" && !("tr" in u)) delete r.retranslate;
    if (k === "box") delete r.px;
  });
  return Object.keys(r).length > 1 ? r : null;
}
function kpFlags() {
  const j = MG.job, names = new Set([...MG_BACK.values()].filter((s) => s.job === j.id).map((s) => s.page));
  const want = new Set(j.pages.flatMap((p, i) => (names.has(p.name) ? [i] : [])));
  [...MG.dirty].forEach((i) => { if (i !== MG.page && !want.has(i)) MG.dirty.delete(i); });
  want.forEach((i) => { if (!MG.dirty.has(i)) MG.dirty.add(i); });
}
/** Kept changes let go: of one page, or of the whole project (thrown away, deleted, another one opened). */
function kpDrop(id, name = null) {
  for (const [k, s] of MG_BACK) if (s.job === id && (name == null || s.page === name)) MG_BACK.delete(k);
}
window.kpDrop = kpDrop;
/** The project as its lines stand with the changes not applied yet, for Find (web/find.js): a copy, the same pages. */
function kpLines() {
  const j = MG.job, here = mgCur(), own = here && MG.dirty.has(MG.page) ? kpForm(here) : null;
  return { ...j, pages: j.pages.map((p) => {
    const s = p === here ? own : MG_BACK.get(kpKey(j.id, p.name)); if (!s?.on) return p;
    return { ...p, units: (p.units || []).map((u) => {
      const c = s.body.units.find((x) => x.id === u.id); if (!c) return u;
      return { ...u, ...("tr" in c ? { tr: c.tr } : {}), ...("src" in c ? { src: c.src } : {}), ...("keep" in c ? { keep: c.keep } : {}), ...(c.retranslate ? { pending: true } : {}) };
    }) };
  }) };
}
/** New texts for lines of any pages, made by one press (Find's Replace, a proper noun's new reading): changes like typed
 * ones, in the open page's lines or kept for a page not shown. list: [{page, units: [{id, tr, was}]}]; a line that reads
 * otherwise than `was` by now is left alone. -> {pages, lines, put: what was changed, as `list`} */
function kpPut(list) {
  const j = MG.job, now = kpLines(), did = { pages: 0, lines: 0, put: [] };
  list.forEach(({ page, units }) => {
    const i = j.pages.findIndex((p) => p.name === page), p = j.pages[i]; if (!p) return;
    const field = (u) => $(`#mg-units textarea[data-tr="${u.id}"]`), open = i === MG.page;
    const some = units.filter((u) => (!open || field(u)) && now.pages[i].units?.some((x) => x.id === u.id && String(x.tr ?? "") === String(u.was ?? ""))); if (!some.length) return;
    did.pages++; did.lines += some.length; did.put.push({ page, units: some });
    // (Undo all: what the line had before any change here is no change, also when somebody else changed the line since: theirs stands)
    const none = (u, was) => !!was && kpSpace("tr", u.tr) === kpSpace("tr", was.tr);
    if (open) { some.forEach((u) => { const el = field(u); el.value = none(u, MG.drawn?.back?.on[u.id]) ? el.defaultValue : u.tr; el.dispatchEvent(new Event("input", { bubbles: true })); }); return; }
    const k = kpKey(j.id, page), s = MG_BACK.get(k), on = { ...s?.on }, all = (s?.body.units || []).map((u) => ({ ...u }));
    some.forEach((u) => {
      on[u.id] = on[u.id] || kpWas(p.units.find((x) => x.id === u.id));
      const x = all.find((y) => y.id === u.id) || all[all.push({ id: u.id }) - 1];
      if (none(u, on[u.id])) delete x.tr; else x.tr = u.tr;
    });
    const left = all.filter((u) => Object.keys(u).length > 1);
    if (left.length) MG_BACK.set(k, { job: j.id, page, body: { page, units: left }, on, kept: s ? s.kept : true }); else MG_BACK.delete(k);
  });
  kpSync();   // (a line that reads as it is saved is no change)
  window.rdPull?.(); lnApplySet(); kpLabel();
  return did;
}

/** Of what kpPut changed: the lines whose new text is not on the page yet (neither applied nor sent, nor thrown away). */
function kpPutOpen(list) {
  const j = MG.job; if (!j || !kpOn()) return [];
  return (list || []).map(({ page, units }) => {
    const i = j.pages.findIndex((p) => p.name === page), p = j.pages[i];
    return { page, units: p && MG.dirty.has(i) ? units.filter((u) => p.units?.some((x) => x.id === u.id && String(x.tr ?? "") !== String(u.tr ?? ""))) : [] };
  }).filter((x) => x.units.length);
}

/** What 💾 Apply sends as things stand now, in page order: {send: [{i, p, s, open}], alone, moved}. A page that has to go
 * alone (it needs text boxes beyond the paid ones, or lines this app may not translate: the price and the question of a
 * one-page edit) goes alone, the open page first; `alone` = the pages that wait for that, and those one task has no
 * more room for: they stay for the next Apply. `moved` = kept pages with a line somebody else changed since: not sent
 * before the person has seen them. The price on the button, the question and the task are all made from this one answer. */
function kpPlan() {
  const j = MG.job, here = j && mgCur(), all = [], moved = [], alone = [];
  if (!here) return { send: [], alone, moved };
  const own = MG.dirty.has(MG.page) ? kpForm(here) : null;
  if (own) all.push({ i: MG.page, p: here, s: own, open: true });
  if (kpOn()) j.pages.forEach((p, i) => { const s = p === here && !kpWaits(p) ? null : MG_BACK.get(kpKey(j.id, p.name)); if (s?.on) all.push({ i, p, s: { ...s }, open: false }); });   // (as it is now)
  const send = [];
  all.sort((a, b) => a.i - b.i).forEach((x) => {
    const f = { page: x.p.name, units: x.s.body.units };
    if (!x.open && f.units.some((u) => kpMoved(u, x.s.on[u.id], x.p.units.find((l) => l.id === u.id)))) moved.push(x);
    /* hosted */
    else if (window.boxEditPrice?.(j, f)?.n > 0) alone.push(x);
    /* /hosted */
    else if (window.WhoCore?.refusedForPage(j, x.p.name, "edit", f)) alone.push(x);
    else send.push(x);
  });
  const first = alone.find((x) => x.open) || (!send.length && alone[0]);
  if (first) return { send: [first], alone: [...send, ...alone.filter((x) => x !== first)], moved };
  let room = KP_BYTES, seal = KP_SEALED, n = 0;   // (what does not fit in one task stays for the next Apply; the open page always goes)
  const fit = new Set([...send].sort((a, b) => b.open - a.open).filter((x) => {
    room -= JSON.stringify(x.s.body).length * 3; if (inCloud()) seal -= KP_UTF8.encode(JSON.stringify(kpWith(x))).length + 1;
    return !n++ || (n <= KP_PAGES && room > 0 && seal > 0);
  }));
  return { send: send.filter((x) => fit.has(x)), alone: [...alone, ...send.filter((x) => !fit.has(x))], moved };
}
const kpMoved = (u, on, now) => !now || !on || on.at !== kpPlace(now) || ["tr", ...Object.keys(u)].some((k) => KP_FIELDS.includes(k) && kpSpace(k, on[k]) !== kpSpace(k, kpOf(now, k)));
/** The fields of the edit for these pages: one page as ever, several with `was` on every line (and `dir` on one whose text
 * alone changed, so that it goes by the rules of a one-page edit: transapp/jobs.py _many_read). Both as the project has
 * them now: it keeps a typed text without the spaces at its ends, and a direction somebody else chose stays. */
function kpFields(send) {
  if (send.length === 1) return { page: send[0].p.name, units: send[0].open ? lnEditUnits(send[0].p) : send[0].s.body.units };
  return { edits: send.map(kpWith), what: "edit" };
}
/** One of several pages, as it goes in their task. */
function kpWith({ p, s }) {
  const as = (u, on) => { const l = p.units.find((x) => x.id === u.id), same = l && kpSpace("tr", l.tr) === kpSpace("tr", on?.tr);
    return { dir: (l || on)?.dir || "", ...u, was: String((same ? l : on)?.tr ?? "") }; };
  return { page: p.name, units: s.body.units.map((u) => as(u, s.on[u.id])) };
}
/** The pages of a sent edit: shown as sent (the hosted service), no change any more. `from` = the project it was sent from. */
function kpSent(send, body, from) {
  const on = (typeof CLOUD_SENT_ON !== "undefined" && CLOUD_SENT_ON.get(body)) || from;
  const now = MG.job?.id === from.id ? MG.job.pages.map((x) => x.name) : null;
  send.forEach(({ p, s, open }) => {
    // (what waits for its lines was not sent; of a page hidden meanwhile what is kept stays: kpSync settles it once it is shown)
    if ((!open || !kpWaits(p)) && (!now || now.includes(p.name))) MG_BACK.delete(kpKey(from.id, p.name));
    if (inCloud()) mgSentAdd({ id: from.id, rev: on.rev, updated: on.updated }, p, body.edits ? s.body : body, body.edits ? s.on : null, s.on);
    if (!open && now) MG.dirty.delete(now.indexOf(p.name));
  });
  /* hosted */
  window.kcSave?.();   // (what is kept in this browser follows at once: these are paid for)
  /* /hosted */
}
/** The open page is about to be left while your own PC letters what `run` sent (run.out: lines.js mgApplySend). The pages in
 * it are shown as sent until its answer and are no changes any more; what was changed on the open one since stays one.
 * -> false: the turn waits (nothing is out yet, the answer is just there, strokes not saved; the hosted service) */
function kpGone(run) {
  const { id, send, late } = run.out || {};
  if (run.gone || (id && MG.job?.id !== id)) return true;
  if (!id || (typeof drDirty === "function" && drDirty())) return false;
  run.gone = true;
  send.forEach(({ p, s, open }) => {
    const k = kpKey(id, p.name); MG_SENT.set(k, { job: id, page: p.name, body: s.body, on: s.on, run });
    const n = MG.job.pages.findIndex((x) => x.name === p.name);
    if ((!open || !kpWaits(p)) && n >= 0) MG_BACK.delete(k);   // (as kpSent)
    if (n !== MG.page) MG.dirty.delete(n);
  });
  const after = late(); mgSentSync(); mgRender(); after?.();
  return true;
}
/** Its answer is there: its pages are no longer on their way, their lines are what the project has. -> [[key, entry]] */
function kpLanded(run) {
  return [...MG_SENT].filter(([, s]) => s.run === run).map(([k, s]) => {
    MG_SENT.delete(k);
    const i = MG.job?.id === s.job ? MG.job.pages.indexOf(s.over) : -1; if (i >= 0) MG.job.pages[i] = s.was;
    return [k, s];
  });
}
/** It was not applied (`why`): its changes are changes again, over the project as it is now (lines.js mgSentSync, kpFailed).
 * Another project is open: they are back when this one is opened again. */
async function kpRefused(run, why) {
  const { id } = run.out; run.why = why || "?";
  if (MG.job?.id === id) {
    await mgRefresh();
    if (MG.job?.id === id && mgSentFor(id)) { mgSentSync(); mgRender(); }   // (it could not be read)
    return;
  }
  if (!MG.jobs.some((j) => j.id === id)) kpLanded(run);   // (deleted meanwhile)
  toast(() => t("toast.applyFail", { msg: why }), true);
}
function kpFailed(run) {
  const all = kpLanded(run); all.forEach(([k, s]) => kpBack(k, s));
  kpSync();   // (saved, and only its lettering failed: no change any more)
  const back = all.filter(([k]) => MG_BACK.has(k)).map(([, s]) => s.page);
  toast(() => (back.length ? t("edit.back", { page: back.map((x) => mgPageName(x)).join(", "), code: run.why }) : t("toast.applyFail", { msg: run.why })), true, 12000);
}
/* hosted */
/** A sent Apply arrived after all (its answer was lost: cloud.js cloudCaughtUp): its pages are shown as sent, and of the
 * changes kept, what was sent is none any more. */
function kpCaught(id, from, f) {
  (f.edits || [f]).forEach((e) => {
    const k = kpKey(id, e.page), s = MG_BACK.get(k), p = MG.job.pages.find((x) => x.name === e.page); if (!p) return;
    if (f.edits) mgSentAdd({ id, ...from }, p, { page: e.page, units: e.units.map(({ was, ...u }) => u) }, s?.on);
    if (!s) return;
    const units = s.body.units.map((u) => {
      const x = e.units.find((y) => y.id === u.id), r = { ...u }; if (!x) return r;
      Object.keys(r).forEach((q) => { if (q !== "id" && q in x && mgNorm(q, r[q]) === mgNorm(q, x[q])) delete r[q]; });
      return r;
    }).filter((u) => Object.keys(u).length > 1);
    if (units.length) s.body = { page: e.page, units }; else MG_BACK.delete(k);
  });
  kpFlags();
}
/* /hosted */
/** Does a line read as this text was sent? The project keeps a label typed into it ("SFX: …", "[SFX] …") and shows the text
 * without it (transapp/translate.py strip_tag): only something left out, and only from a text with a label's sign. */
function kpReads(now, sent) {
  const [a, b] = [now, sent].map((v) => String(v ?? "").replace(/\s+/g, "")); if (a === b) return true;
  let i = 0;
  if (/[[【〔<＜(（:：]/.test(b)) for (const c of b.split("")) if (c === a[i]) i++;
  return i > 0 && i === a.length;
}
/** A sent page as the project has it after its lettering: the lines that are still what they were (the page was left as it
 * is, or the line), or that hold somebody else's text by now (the service leaves such a line, `was`), come back as changes
 * not applied. -> are there any? */
function kpMissed(j, k, s) {
  const p = s.on && j.pages.find((x) => x.name === s.page), units = p ? kpLeft(p, s, s.on, s.still) : [];   // (s.still: kept_cloud.js)
  if (!units.length) return false;
  kpBack(k, { ...s, body: { page: s.page, units } }, true);
  return true;
}
/** The lines of a sent page that the edit did not change (`on`: what they were; `still`: only those that are still that,
 * not those with somebody else's text). */
function kpLeft(p, s, on, still = false) {
  return s.body.units.filter((u) => {
    const now = p.units?.find((x) => x.id === u.id), was = on[u.id], ks = KP_FIELDS.filter((x) => x in u && kpSpace(x, u[x]) !== kpSpace(x, was?.[x]));
    if (now && ks.includes("scale") && kpFull(u, now, p)) ks.splice(ks.indexOf("scale"), 1);   // (asked again, it would be the same)
    if (!now || !was || !ks.length) return false;
    return ks.every((x) => kpSpace(x, kpOf(now, x)) === kpSpace(x, was[x]) && !(x === "box" && was.off !== kpOff(now)))
      || (!still && ks.includes("tr") && !u.retranslate && !kpReads(now.tr, u.tr) && kpSpace("tr", now.tr) !== kpSpace("tr", was.tr));
  });
}
/** Your own PC's answer to an edit of several pages: the lines it left as they are, by page. -> the pages' numbers
 * (`on`: what they were when they were changed; the project can have been read again since, with somebody else's text) */
function kpSkipped(r, send, id) {
  const left = (r?.skipped || []).filter((x) => x.why !== "same"), out = [];
  send.forEach(({ i, p, s }) => {
    const units = s.body.units.filter((u) => left.some((x) => x.page === p.name && Number(x.line) === Number(u.id)));
    if (!units.length || MG.job?.id !== id) return;
    kpBack(kpKey(id, p.name), { job: id, page: p.name, body: { page: p.name, units }, on: s.on }, true);
    out.push(i);
  });
  return out;
}
/** The words on 💾 Apply: "Apply", with the pages when others than the open one go with it, with the price where there is
 * one ("Apply · 3 pages · 91 credits"). Word, pages and price stand apart: where the row is too narrow the word is cut,
 * then the pages go, never the price. */
function kpLabel() {
  const a = $("#mg-apply"); if (!a || MG.applying) return;
  const { send } = kpPlan(), word = t("edit.apply"), el = a.querySelector("span") || a, parts = [["ap-w", word]];
  if (send.length > 1 || (send.length && !send[0].open)) parts.push(["ap-s ap-n", " · "], ["ap-n", tn("who.nPages", send.length)]);
  /* hosted */
  const cost = send.length ? window.boxApplyCost?.(kpFields(send)) || 0 : 0;
  if (cost > 0) {   // ("Apply · 47 credits": the words before the number belong to the price where a language has some)
    const said = window.boxApplyPaid(cost), rest = said.startsWith(word) ? said.slice(word.length) : " · " + said, sep = rest.match(/^[\s·]*/)[0];
    parts.push(["ap-s", sep], ["ap-p", rest.slice(sep.length)]);
  }
  /* /hosted */
  const full = parts.map((x) => x[1]).join("");
  if (el.textContent === full && (parts.length > 1) === !!el.querySelector(".ap-w")) return;
  if (parts.length === 1) { el.textContent = full; return; }
  el.replaceChildren(...parts.map(([c, s]) => { const x = document.createElement("span"); x.className = c; x.textContent = s; return x; }));
}
/** The number of changes on the pages not shown (web/reader.js edCount counts the open one's; a page hidden meanwhile has none to apply). */
const kpCount = () => (MG.job && kpOn() ? [...MG_BACK.values()].filter((s) => s.job === MG.job.id && s.on && s.page !== mgCur()?.name && MG.job.pages.some((p) => p.name === s.page)).reduce((n, s) => n + s.body.units.length, 0) : 0);
/** Is any page's change not applied? (without several pages in one Apply: the open page's) */
const kpAny = () => (kpOn() ? MG.dirty.size > 0 : MG.dirty.has(MG.page));
/** The hidden pages with changes kept (hidden in another tab or by an agent, or typed on while they were being hidden here):
 * they come back with their page, so what would end them asks about them too. MG.dirty has only pages that are there. */
const kpHid = () => (MG.job && kpOn() ? mgHiddenOf(MG.job).filter((p) => MG_BACK.get(kpKey(MG.job.id, p.name))?.on).length : 0);
/** How many pages have changes that would be lost with the project, the tab or the session: hidden ones count too. */
const kpAll = () => MG.dirty.size + kpHid();
/** Would leaving lose changes not applied? */
function kpLost() {
  /* hosted */
  if (window.kcSafe?.()) return false;
  /* /hosted */
  return kpAll() > 0;
}
/** The question before every page's changes are lost (another project, a sample, the sign-out): their number first where
 * they are on more than the open page. */
const kpLeaveWords = () => (edMany() || kpHid() ? lnTn("pages", kpAll()) + "\n\n" : "") + t("confirm.leave");
/** The changes not applied of one page as they are now, as kpKeep takes them: the open page's from its rows. */
const kpNow = (name) => { const p = mgCur(); return p?.name !== name ? MG_BACK.get(kpKey(MG.job.id, name)) : MG.dirty.has(MG.page) ? kpForm(p, true) : null; };
const kpList = (e) => (e?.body.units || []).map((u) => JSON.stringify(Object.entries(u).sort()));
/** What was changed on a page since `asked` (kpList(kpNow(name)) at that moment), or null: its lines, each with all its changes. */
function kpSince(name, asked) {
  const e = kpNow(name), now = kpList(e), units = (e?.on ? e.body.units : []).filter((u, i) => !asked.includes(now[i]));
  return units.length ? { ...e, body: { ...e.body, units }, kept: true } : null;
}
/** "3, 5": pages by their numbers, counted from 1; in a project of more than 200 pages three and more in a row as "1–250"
 * (Replace all changes hundreds of them). */
function kpNums(list) {
  const ns = [...new Set(list)].filter((i) => i >= 0).sort((a, b) => a - b).map((i) => i + 1);
  if (!(MG.job?.pages?.length > 200)) return ns.join(", ");
  const runs = [];
  ns.forEach((n) => { const r = runs[runs.length - 1]; if (r && r[1] === n - 1) r[1] = n; else runs.push([n, n]); });
  return runs.map(([a, b]) => (b - a > 1 ? `${a}–${b}` : b > a ? `${a}, ${b}` : `${a}`)).join(", ");
}
const kpPart = ({ send, alone, moved }) => ({ now: kpNums(send.map((x) => x.i)), rest: kpNums([...alone, ...moved].map((x) => x.i)) });
/** Pages whose changes were not applied, because the page itself changed meanwhile (their numbers): said once, together. */
function kpSay(list) {
  const pages = kpNums(list);
  if (pages) toast(() => lnT("moved", { pages }), true, 12000);
}
;
// /static/kept_cloud.js
// SPDX-License-Identifier: AGPL-3.0-only
// Changes not applied yet outlive the tab (the hosted page). web/collect.js holds them in this tab's memory; here they are
// kept in this browser as well, about half a second after each change, sealed under the project's own key (crypto.js,
// docs/CRYPTO_FORMAT.md §8). When the project is opened again (the tab was closed, the phone dropped it, another project was
// open, a sign-in ran out) they are back in their lines, and one line says so: Go on · Throw away. Nobody has to answer it.
// - A line that was changed since keeps its newer text: the older change to it goes, and that is said (kcBack).
// - An edit that was sent and not lettered yet is kept too: if it fails while no tab is open, its changes come back as they
//   would have in the tab (web/lines.js mgSentSync). Once the project is newer than that, it is over.
// - Each tab has a record of its own and holds a lock on it (navigator.locks) while its project is open. What another open tab
//   holds is not offered here: two tabs would pay for the same changes twice. A record without its tab is taken over.
// - A record goes when its changes are applied or thrown away, with its project (deleted here, or gone from the list), 14 days
//   after the last change, when another account signs in, and with the account (kcSave, kcGone, kcSweep, kcForget). A browser
//   can only delete while the page is open: what is too old is never offered, whenever the page comes back. The time lies in
//   the clear beside the sealed changes, and a clock can be wrong: only kcTime says what it is worth.
// - Not kept: a drawing's strokes. With those, or where the browser stores nothing, leaving asks as before (kcSafe).
// In the clear beside a sealed record: the account's id, the project's id, a random number and the time of the last change.
"use strict";
const KC = { s: null, said: null, bad: false, t: null, end: null, swept: 0, sweptOf: "", off: "" };
const KC_DB = "willtoon-changes", KC_STORE = "kept", KC_NAME = "browser/changes.json", KC_LOCK = "willtoon-changes|";
const KC_AGE = 14 * 86400000, KC_SOON = 400, KC_LOOK = 1500, KC_LATE = 5000, KC_WAIT = 2500;

/** fn(store, out) makes its requests in one transaction; what it leaves in out.v is the answer. A storage that does not
 * answer (it happens in Safari) is taken as none after KC_WAIT: nothing the person does waits for it any longer, and what
 * had not begun by then is not begun later (it would write something old over something newer). */
function kcDo(mode, fn) {
  const o = { late: false }; let timer;
  const work = kcAsk(mode, fn, o), end = new Promise((ok, bad) => { timer = setTimeout(() => { o.late = true; bad(new Error("no storage")); }, KC_WAIT); });
  return Promise.race([work, end]).finally(() => clearTimeout(timer));
}
async function kcAsk(mode, fn, o) {
  const db = await new Promise((ok, bad) => {
    const r = indexedDB.open(KC_DB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(KC_STORE);
    r.onsuccess = () => ok(r.result);
    r.onerror = r.onblocked = () => bad(new Error("no storage"));
  });
  try {
    if (o.late) throw new Error("no storage");
    return await new Promise((ok, bad) => {
      const t = db.transaction(KC_STORE, mode, mode === "readwrite" ? { durability: "strict" } : {}), out = {};
      t.oncomplete = () => ok(out.v);
      t.onerror = t.onabort = () => bad(new Error("no storage"));
      fn(t.objectStore(KC_STORE), out);
    });
  } finally { db.close(); }
}
/** What a record's time is worth: the time itself; now, if it lies in the future (a clock that ran ahead: from now on it
 * grows old); 0 = the record goes: older than 14 days, or no number. */
function kcTime(at) { const now = Date.now(); return Number.isFinite(at) && now - at <= KC_AGE ? Math.min(at, now) : 0; }
const kcRange = (...of) => IDBKeyRange.bound(of.join("|") + "|", of.join("|") + "|\uffff");
/** The lock of one record -> how to let go of it; null: somebody else holds it. */
const kcLock = (key, o = {}) => new Promise((ok) => {
  navigator.locks.request(KC_LOCK + key, o, (l) => (l ? new Promise((free) => { ok(free); }) : ok(null))).catch(() => ok(null));
});
function kcFree(S) { S.over = true; [S.free, ...S.list.map((x) => x.free), ...S.take.map((x) => x.free)].forEach((f) => f?.()); S.free = null; S.list = []; S.take = []; }
/** Can this browser keep a project's changes? (without locks nobody could tell whose tab is still open) */
const kcCan = (id) => inCloud() && APP.info?.features?.edits_full === true && !!cloudUser() && cloudUser() !== KC.off && typeof indexedDB !== "undefined" && !!navigator.locks?.request && !!KEYS.cks.get(id)?.ck;
const kcMine = (S) => KC.s === S && MG.job?.id === S.job && cloudUser() === S.user && !CLOUD.held;

/** What this tab holds of the open project, as text: {kept, sent}; "" = nothing; null = its rows are just being drawn. Pages,
 * lines and fields in one order: the same changes are the same text, so a page only looked at stores nothing anew (the 14
 * days count from the last change). */
function kcText() {
  const by = (f) => (a, b) => (f(a) < f(b) ? -1 : 1), line = (u) => Object.fromEntries(Object.entries(u).sort(by((x) => x[0])));
  const j = MG.job, p = mgCur(), of = (s) => ({ page: s.page, body: { ...s.body, units: s.body.units.map(line).sort(by((u) => u.id)) }, on: s.on });
  const kept = [...MG_BACK.values()].filter((s) => s.job === j.id && s.on);
  if (p && MG.dirty.has(MG.page)) {
    if (MG.drawn?.job !== j.id || MG.drawn.page !== p.name) return null;
    const e = kpForm(p, true), i = e ? kept.findIndex((s) => s.page === p.name) : -1;
    if (i >= 0) kept[i] = kcOver(kept[i], e); else if (e) kept.push(e);
  }
  const sent = [...MG_SENT.values()].filter((s) => s.job === j.id && s.body.units && !s.body.addbox).map((s) => ({ ...of(s), base: s.base, rev: s.rev, upd: s.upd, at: s.at }));
  return kept.length || sent.length ? JSON.stringify({ kept: kept.map(of).sort(by((x) => x.page)), sent }) : "";
}
/** Changes of one page over older ones of the same page, line by line and field by field. A line that was changed elsewhere
 * between the two keeps only the newer; lines that only share a number (the page was read again) both stay (kpSync finds them). */
function kcOver(a, b) {
  const units = a.body.units.map((u) => ({ ...u })), on = { ...a.on };
  let none = Math.min(0, ...units.map((u) => u.id));
  b.body.units.forEach((u) => {
    const x = units.find((y) => y.id === u.id), was = on[u.id], now = b.on[u.id];
    if (!x) units.push({ ...u });
    else if (was?.at !== now?.at) { x.id = --none; on[x.id] = was; units.push({ ...u }); }
    else if (KP_FIELDS.every((k) => kpSpace(k, was[k]) === kpSpace(k, now[k]))) kpOver(x, u);
    else units[units.indexOf(x)] = { ...u };
    on[u.id] = now;
  });
  return { page: a.page, body: { page: a.page, units }, on };
}

// ---------------------------------------------------------------- writing
/** Something may have changed (lines.js lnApplySet, reader.js edSync, collect.js kpSent): stored a moment later. */
function kcSoon() {
  if (KC.t || !MG.job || (!KC.s && !kpAll())) return;
  KC.t = setTimeout(() => { KC.t = null; kcSave(); }, KC_SOON);
}
window.kcSoon = kcSoon;
/** Stores what this tab holds now. -> true: it is on the disk, as it is now. */
async function kcSave() {
  if (!KC.s && MG.job && kpAll() && kcCan(MG.job.id)) {   // (the project was made here and never opened: it has no record yet)
    const S = await kcFind(MG.job.id); if (S) { if (!KC.s && MG.job?.id === S.job) { kcOpen(S); mgShowNew(); } else kcFree(S); }
  }
  const S = KC.s; if (!S) return false;
  S.run ||= (async () => {
    try {
      for (;;) {   // (typed on while it was being stored: once more)
        if (!kcMine(S)) { S.had = null; return; }
        const s = kcText(); if (s == null) { kcSoon(); return; }   // (first: had is null, too, while nothing is stored)
        if (s === S.had) return;
        await kcWrite(S, s);
      }
    } catch (e) { S.had = null; KC.bad = true; }   // (nothing can be stored: leaving asks; tried again with the next change)
  })().finally(() => { S.run = null; });
  await S.run;
  kcLine();
  return kcSafe();
}
async function kcWrite(S, s) {
  const take = S.take.slice();
  if (s) {
    S.free ||= await kcLock(S.key);
    const data = await WTCrypto.encryptBytes(S.ck, new TextEncoder().encode(s), { job: S.job, name: KC_NAME }), at = S.from || Date.now();
    await kcDo("readwrite", (st) => { st.put({ v: 1, at, data }, S.key); take.forEach((x) => st.delete(x.key)); });
  } else await kcDo("readwrite", (st) => { [S, ...take].forEach((x) => st.delete(x.key)); });
  KC.bad = false; S.had = s; S.from = 0;   // (the 14 days count from the last change, not from the last visit)
  S.take = S.take.filter((x) => !take.includes(x)); take.forEach((x) => x.free());
}
/** Is everything not applied on the disk as it stands now? Then leaving needs no question. */
function kcSafe() {
  const S = KC.s; if (!S || !kcMine(S) || (typeof drDirty === "function" && drDirty())) return false;
  const s = kcText(); return s != null && s === S.had;
}
window.kcSafe = kcSafe;
/** The page was covered while nobody was signed in here (cloud.js CLOUD.held), and the same account is back: another one
 * may have taken what was stored along (kcSweep), so all of it is stored again. */
window.kcAgain = () => { if (KC.s) { KC.s.had = null; kcSave(); } };
/** Will what is kept for later outlast the tab? (the question on closing Edit mode says so: reader.js edAskP) */
window.kcKeeps = () => !!MG.job && kcCan(MG.job.id) && !CLOUD.held && !KC.bad && !(typeof drDirty === "function" && drDirty());
window.kcSave = kcSave;
/** The project is about to be left, its rows still stand: the last of it is stored, then its lock goes (-> a promise). */
function kcLeave() {
  const S = KC.s; if (!S) return KC.end;
  const s = kcMine(S) ? kcText() : null;
  clearTimeout(KC.t); KC.t = null; KC.s = null; KC.said = null;
  KC.end = (async () => { try { await S.run; if (s != null && s !== S.had) await kcWrite(S, s); } catch (e) { /* (it was asked about) */ } kcFree(S); })();
  return KC.end;
}
window.kcLeave = kcLeave;

// ---------------------------------------------------------------- finding them again
/** What this browser keeps of a project no open tab holds: read before the project is drawn, never waited for long. */
async function kcFind(id) {
  if (KC.s?.job === id || !kcCan(id)) return null;
  await KC.end;
  const S = { job: id, user: cloudUser(), ck: KEYS.cks.get(id).ck, key: "", had: "", from: 0, free: null, run: null, list: [], take: [], busy: [], late: null };
  S.key = [S.user, id, Array.from(crypto.getRandomValues(new Uint8Array(12)), (b) => b.toString(16).padStart(2, "0")).join("")].join("|");
  const look = (async () => {
    for (const key of await kcDo("readonly", (st, out) => { const q = st.getAllKeys(kcRange(S.user, id)); q.onsuccess = () => { out.v = q.result; }; })) await kcTake(S, key, { ifAvailable: true });
  })().catch(() => { /* (nothing can be read: nothing is offered) */ });
  if (!(await Promise.race([look.then(() => true), new Promise((ok) => { setTimeout(ok, KC_LOOK, false); })]))) S.late = look;
  return S;
}
window.kcFind = kcFind;
window.kcFree = kcFree;
/** One record whose tab is gone, opened, into S.list; S.busy: a tab holds it (or the page before this one, still closing). */
async function kcTake(S, key, o) {
  const free = await kcLock(key, o); if (!free) { if (o.ifAvailable) S.busy.push(key); return; }
  try {
    const r = await kcDo("readonly", (st, out) => { const q = st.get(key); q.onsuccess = () => { out.v = q.result; }; });
    const at = kcTime(r?.at);
    if (r && (!at || at !== r.at)) await kcDo("readwrite", (st) => { if (at) st.put({ ...r, at }, key); else st.delete(key); });
    if (r && at) {
      const what = await WTCrypto.decryptJSON(S.ck, r.data, { job: S.job, name: KC_NAME });
      if (!S.over) { S.list.push({ ...what, key, free, at }); return; }   // (the project was left meanwhile: its lock goes at once)
    }
  } catch (e) { /* (it does not open: it stays until its 14 days are over) */ }
  free();
}
/** The project is open (projects.js mgOpen, right before its page is drawn): what was found goes back into its lines. */
function kcOpen(S) {
  KC.s = S; KC.said = null;
  kcBack(S);
  (async () => {
    await S.late;
    const stop = new AbortController(), timer = setTimeout(() => stop.abort(), KC_LATE);
    await Promise.all(S.busy.splice(0).map((key) => kcTake(S, key, { signal: stop.signal })));
    clearTimeout(timer);
    if (KC.s !== S) { kcFree(S); return; }
    if (S.list.length && kcMine(S)) { kcBack(S); mgRenderHead(); mgShowNew(); kcLine(); }
  })();
}
window.kcOpen = kcOpen;
function kcBack(S) {
  const j = MG.job, list = S.list.splice(0).sort((a, b) => a.at - b.at); if (!list.length) return;
  const all = [...j.pages, ...mgHiddenOf(j)], names = new Set(all.map((p) => p.name)), back = new Map(), newer = [], undone = [];
  // an edit is over once the project is newer than it; not while a task has the project (each page done makes it newer), and
  // not when it failed (a project put back as it was is newer, too: deploy/pipeline.py _kept_done). The task or the failure
  // can be another edit's: a line changed since stays as it is, and a line still as it was before is a change not applied
  // again once that task is done (`still`: collect.js kpMissed)
  const rev = Number(j.rev || 0), busy = mgActive(j.state), failed = !!j.error_code && j.note_code === "edit_failed";
  S.take.push(...list); S.from = S.had ? 0 : list[list.length - 1].at; S.had = null;
  list.forEach((r) => {
    r.sent.forEach((s) => {
      const k = kpKey(j.id, s.page), on = s.base || s.on, p = all.find((x) => x.name === s.page), past = rev > s.rev; if (!p) return;
      let units = s.body.units;
      if (past && !busy && !failed) {   // (it failed, and another edit came after it: the lines that are still what they were are changes not applied again)
        units = on ? kpLeft(p, s, on, true) : [];
        if (units.length) undone.push([k, { job: j.id, page: s.page, body: { page: s.page, units }, on }]);
        return;
      }
      if (past && on) units = units.filter((u) => {
        const now = p.units?.find((l) => l.id === u.id);
        return !kcNewer(u, on[u.id], now) || (busy && (u.retranslate || !kpRest(u, now, p)));   // (at work: the task may be this edit, its first lines there)
      });
      // (its time: one in the future would wait until then, lines.js mgSentSync)
      if (units.length && !MG_SENT.has(k)) MG_SENT.set(k, { ...s, body: { ...s.body, units }, job: j.id, seen: false, at: kcTime(s.at), ...(past && on ? { on, still: true } : {}) });
    });
    r.kept.forEach((e) => { if (names.has(e.page)) back.set(e.page, back.has(e.page) ? kcOver(back.get(e.page), e) : e); });
  });
  back.forEach((e, page) => {   // (what was changed here since the project was opened wins)
    const k = kpKey(j.id, page), now = MG_BACK.get(k);
    MG_BACK.set(k, { job: j.id, ...(now?.on ? kcOver(e, now) : e), kept: true });
  });
  mgSentSync(); undone.forEach(([k, s]) => kpBack(k, s, true)); kpSync();
  for (const page of back.keys()) {
    const k = kpKey(j.id, page), s = MG_BACK.get(k), i = j.pages.findIndex((p) => p.name === page), p = MG.job.pages[i]; if (!s?.on || !p || kpWaits(p)) continue;
    const units = s.body.units.filter((u) => !kcNewer(u, s.on[u.id], p.units.find((l) => l.id === u.id)));
    if (units.length === s.body.units.length) continue;
    newer.push(i);
    if (units.length) s.body = { page: s.page, units }; else MG_BACK.delete(k);
  }
  kpFlags();
  if (back.size || undone.length) KC.said = { job: j.id, at: list[list.length - 1].at };
  const pages = kpNums(newer); if (pages) toast(() => t("kept.newer", { pages }), false, 12000);
  kcSoon();
}
/** Was the line changed since this change was made? (where it stands may differ: the page was read again) */
const kcNewer = (u, on, now) => !!now && !!on && ["tr", ...Object.keys(u)].some((k) => KP_FIELDS.includes(k) && kpSpace(k, on[k]) !== kpSpace(k, kpOf(now, k)));

// ---------------------------------------------------------------- the line: Go on · Throw away
/** When the last change was made: nothing within the hour, then hours, "yesterday", days (in the page's language). */
function kcWhen(at) {
  const day = (x) => { const d = new Date(x); return Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 86400000; }, days = day(Date.now()) - day(at), h = Math.round((Date.now() - at) / 3600000);
  if (h < 1) return "";
  try { const f = new Intl.RelativeTimeFormat(uiLang(), { numeric: "auto" }); return days > 0 ? f.format(-days, "day") : f.format(-h, "hour"); } catch (e) { return ""; }
}
/** Shown until Edit mode opens or nothing is left to apply (reader.js edKeptRender, with every drawing of the page). */
function kcLine() {
  const el = $("#kept"); if (!el) return;
  if (KC.said && (window.edOn?.() || MG.job?.id !== KC.said.job)) KC.said = null;
  const n = KC.said ? (MG.dirty.has(MG.page) ? edCountKept() : 0) + kpCount() : 0; el.hidden = !n; if (!n) return;
  const when = kcWhen(KC.said.at), s = tn("kept.back", n) + (when ? " · " + when : "");
  if ($("#kept-t").textContent !== s) $("#kept-t").textContent = s;
  $("#kept-go").textContent = t("kept.go"); $("#kept-x").textContent = rdW("askThrow");
}
window.kcLine = kcLine;
function kcWire() {
  $("#kept-go").onclick = () => { ED.kept = { job: MG.job.id, page: MG.page }; edKeptGo(); };
  $("#kept-x").onclick = () => {
    const n = edCountKept() + kpCount(); if (!confirm(tn("kept.ask", n))) return;
    edThrow(); kcSave(); $("#rd-edit")?.focus({ preventScroll: true });
  };
}
if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", kcWire); else kcWire();
// (hidden: the last chance on a phone; seen again: what the browser stopped half-way is stored now)
document.addEventListener("visibilitychange", () => { if (KC.s) kcSave(); });
// (Back to this page as the browser kept it: its lock may have gone meanwhile, and its changes with another tab)
window.addEventListener("pageshow", (e) => { if (e.persisted && KC.s && kpAll()) location.reload(); });

// ---------------------------------------------------------------- going
const kcDrop = (...of) => kcDo("readwrite", (st) => { st.delete(kcRange(...of)); }).catch(() => { /* nothing is stored here */ });
/** The project was deleted here. */
function kcGone(id) {
  const S = KC.s; if (S?.job === id) { clearTimeout(KC.t); KC.t = null; KC.s = null; KC.said = null; }
  return (async () => { if (S?.job === id) { await S.run; kcFree(S); } await kcDrop(cloudUser(), id); })();
}
window.kcGone = kcGone;
/** The account was deleted here: nothing more is stored for it, also not what is changed before the page is new. */
window.kcForget = async (user) => { const S = KC.s; KC.off = user; clearTimeout(KC.t); KC.t = null; KC.s = null; await S?.run; await KC.end; if (user) await kcDrop(user); };
/** After a sign-in, and with the list (`rows`) now and then: what is too old, another account's, or of a project that is gone. */
async function kcSweep(rows = null) {
  const me = cloudUser(); if (!me || typeof indexedDB === "undefined" || (rows && KC.sweptOf === me && Date.now() - KC.swept < 600000)) return;
  if (rows) { KC.swept = Date.now(); KC.sweptOf = me; }
  await KC.end;
  const ids = rows && new Set([...rows.map((j) => j.id), KC.s?.job, MG.job?.id]);
  await kcDo("readwrite", (st) => {
    const q = st.openCursor();
    q.onsuccess = () => {
      const c = q.result; if (!c) return;
      const [user, job] = String(c.key).split("|"), at = kcTime(c.value?.at);
      if (user !== me || !at || (ids && !ids.has(job))) c.delete(); else if (at !== c.value.at) c.update({ ...c.value, at });
      c.continue();
    };
  }).catch(() => { /* nothing is stored here */ });
}
window.kcSweep = kcSweep;
;
// /static/marks_i18n.js
// SPDX-License-Identifier: AGPL-3.0-only
// The words of the marked lines (web/marks.js: the ticks in ✎ Edit mode's lines, their comment boxes, the two buttons in its foot
// and the panel) in English, Japanese and Korean: the same keys in all three (tests/ui_i18n.js checks it). The other
// languages come from their packs (table name MARKS_I18N); a word a pack lacks shows in English.
"use strict";
const MARKS_I18N = {
  en: {
    tick: "Mark line {id} to be redone",
    all: "All lines on this page",
    allTitle: "Tick or untick every line on this page",
    "note.label": "What should change? (optional)",
    "note.aria": "What should change in line {id}? (optional)",
    "note.page": "About every line on this page (optional)",
    "note.ph": "e.g. “more casual”, “use her nickname”, “fit the text inside the sign”",
    "note.hint": "Saved with the mark. Your AI agent can change the wording and the lettering; this app can change only the wording.",
    "st.waiting": "Marked",
    "st.queued": "This app is redoing it",
    "st.doneAgent": "Redone by your agent",
    "st.doneApp": "Redone by this app",
    "st.answeredAgent": "Your agent answered",
    "st.answeredApp": "This app answered",
    "st.undone": "Change undone",
    mine: "Your comment:",
    "answer.agent": "Your agent's answer:",
    "answer.app": "This app's answer:",
    noAnswer: "(no message: the line was changed)",
    "app.same": "This app translated the line again and the wording stayed the same. It changes only the wording: for the font, size or position, use the line's own controls or your AI agent.",
    "app.kept": "This line is set to “keep original”, so this app did not translate it. Untick “keep original” on the line first.",
    "app.no_source": "This line has no source text to translate. Fill in its source text first, or ask your AI agent.",
    "app.failed": "This app could not redo the line. It is marked again.",
    again: "Mark again",
    remove: "Remove from the list",
    peek: "Hold to see original",
    peekTitle: "Hold this button (or the Space key) to show the original in place of the new lettering",
    undo: "Undo this change",
    undoTitle: "Put this line's text and lettering back to what they were before the change",
    undoAsk: "Line {id} was changed again after that. Put back its text and lettering from before the first change anyway?",
    undoDone: "Line {id} is back as it was before the change.",
    undoNo: "This change can no longer be undone here. Use the page's history (Undo) instead.",
    "btn.agent": "Let my AI agent do these",
    "btn.agentTitle": "Let my AI agent do these: {n} marked lines",
    "btn.agentTitle.one": "Let my AI agent do these: {n} marked line",
    "btn.doneTitle": "All marked lines are done: see the results",
    "btn.off": "No AI agent is connected. Connect yours with the My AI Agent button at the top, or use “Redo with this app”.",
    "btn.app": "Redo with this app",
    "btn.appTitle": "Redo with this app: its translator translates {n} marked lines again",
    "btn.appTitle.one": "Redo with this app: its translator translates {n} marked line again",
    "panel.title": "Marked lines",
    "conn.on": "AI agent connected",
    "conn.off": "No AI agent connected",
    "conn.how": "How to connect",
    "panel.marked": "Waiting, by page",
    pg: "Page {p}",
    "pg.n": "{n} lines",
    "pg.n.one": "{n} line",
    "pg.all": "all lines ({n})",
    line: "line {id}",
    go: "Go to line",
    goPage: "Open page",
    copy: "Copy the request",
    copied: "Copied. Paste it into your agent app.",
    copyFail: "Copying did not work. Select the text and copy it.",
    "copy.hint": "In agent apps that show prompts, choose “Do my marked lines” instead.",
    request: "Do my marked lines in Willtoon project {id}: call list_marked_lines, redo each line as its comment asks, send all new texts together in one hand_in_translations call (a page where more than the text changes: all its changes together in one apply_page_edits call), and answer with reply_to_mark where you change nothing.",
    "sec.waiting": "Waiting",
    "sec.done": "Done",
    "sec.answered": "Answered",
    none: "Nothing here.",
    clear: "Clear finished",
    close: "Close",
    "rv.orig": "Original",
    "rv.new": "New lettering",
    "rv.keep": "Keep",
    "rv.kept": "Kept",
    "rv.keepAll": "Keep all the rest",
    "appdlg.title": "Redo with this app",
    "appdlg.body": "This app's translator will translate {n} marked lines again. Each comment goes to it as a hint for the wording.",
    "appdlg.body.one": "This app's translator will translate {n} marked line again. Its comment goes to it as a hint for the wording.",
    "appdlg.limit": "It cannot follow lettering requests (font, size, text box, position): use the line's own controls for those, or your AI agent.",
    "appdlg.go": "Redo {n} lines",
    "appdlg.go.one": "Redo {n} line",
    cancel: "Cancel",
    "app.started": "This app is redoing {n} lines.",
    "app.started.one": "This app is redoing {n} line.",
    "app.unsaved": "Apply or discard your unsaved changes first (pages: {pages}).",
    "app.busy": "The project is being worked on right now. Try again when it is done.",
    "app.who": "Page {p} is not translated by this app. Change who translates it first.",
    "app.none": "None of the marked lines can be redone by this app.",
    "err.load": "Your marked lines could not be loaded.",
    "err.save": "The mark could not be saved: {msg}",
    "err.unsafe": "Your marked lines could not be loaded safely. The marks you see stay as they were.",
    "err.full": "A project holds at most 3,000 marked lines.",
  },
  ja: {
    tick: "セリフ {id} をやり直しの対象にする",
    all: "このページのすべてのセリフ",
    allTitle: "このページのすべてのセリフにチェックを付ける・外す",
    "note.label": "どこを変えますか？（任意）",
    "note.aria": "セリフ {id} のどこを変えますか？（任意）",
    "note.page": "このページの全セリフについて（任意）",
    "note.ph": "例：「もっとくだけた口調で」「あだ名で呼ばせて」「看板の中に文字を収めて」",
    "note.hint": "チェックと一緒に保存されます。AIエージェントは訳も写植も変えられます。このアプリが変えられるのは訳だけです。",
    "st.waiting": "チェック済み",
    "st.queued": "このアプリがやり直し中",
    "st.doneAgent": "エージェントがやり直し済み",
    "st.doneApp": "このアプリがやり直し済み",
    "st.answeredAgent": "エージェントから返事",
    "st.answeredApp": "このアプリから返事",
    "st.undone": "変更を元に戻しました",
    mine: "あなたのコメント：",
    "answer.agent": "AIエージェントの返事：",
    "answer.app": "このアプリの返事：",
    noAnswer: "（返事はありません：セリフが変更されました）",
    "app.same": "このアプリがこのセリフをもう一度翻訳しましたが、訳文は同じままでした。このアプリが変えられるのは訳文だけです。フォント・サイズ・位置はセリフの設定で変えるか、AIエージェントに頼んでください。",
    "app.kept": "このセリフは「原文のまま」に設定されているため、このアプリは翻訳しませんでした。先にセリフの「原文のまま」を外してください。",
    "app.no_source": "このセリフには翻訳する原文がありません。先に原文を入力するか、AIエージェントに頼んでください。",
    "app.failed": "このアプリはこのセリフをやり直せませんでした。もう一度チェックを付けました。",
    again: "もう一度チェック",
    remove: "一覧から外す",
    peek: "長押しで原画を表示",
    peekTitle: "このボタン（またはスペースキー）を押している間、新しい写植の代わりに原画を表示します",
    undo: "この変更を元に戻す",
    undoTitle: "このセリフの訳文と写植を変更前の状態に戻します",
    undoAsk: "セリフ {id} はそのあとにも変更されています。それでも最初の変更前の訳文と写植に戻しますか？",
    undoDone: "セリフ {id} を変更前の状態に戻しました。",
    undoNo: "この変更はここではもう元に戻せません。代わりにページの履歴（元に戻す）を使ってください。",
    "btn.agent": "自分のAIエージェントに任せる",
    "btn.agentTitle": "自分のAIエージェントに任せる：チェックしたセリフ {n} 件",
    "btn.agentTitle.one": "自分のAIエージェントに任せる：チェックしたセリフ {n} 件",
    "btn.doneTitle": "チェックしたセリフはすべて完了しました：結果を見る",
    "btn.off": "AIエージェントが接続されていません。上の「自分のAIエージェント」ボタンで接続するか、「このアプリでやり直す」を使ってください。",
    "btn.app": "このアプリでやり直す",
    "btn.appTitle": "このアプリでやり直す：チェックしたセリフ {n} 件をこのアプリの翻訳モデルが翻訳し直します",
    "btn.appTitle.one": "このアプリでやり直す：チェックしたセリフ {n} 件をこのアプリの翻訳モデルが翻訳し直します",
    "panel.title": "チェックしたセリフ",
    "conn.on": "AIエージェント接続中",
    "conn.off": "AIエージェント未接続",
    "conn.how": "接続のしかた",
    "panel.marked": "待機中（ページ別）",
    pg: "{p} ページ",
    "pg.n": "セリフ {n}件",
    "pg.n.one": "セリフ {n}件",
    "pg.all": "すべてのセリフ（{n}）",
    line: "セリフ {id}",
    go: "セリフへ移動",
    goPage: "ページを開く",
    copy: "依頼文をコピー",
    copied: "コピーしました。エージェントアプリに貼り付けてください。",
    copyFail: "コピーできませんでした。テキストを選択してコピーしてください。",
    "copy.hint": "プロンプトを表示できるエージェントアプリでは「Do my marked lines」を選んでください。",
    request: "Willtoon のプロジェクト {id} でチェックしたセリフをやり直してください：list_marked_lines を呼び、各セリフをコメントのとおりにやり直し、新しい訳文はすべてまとめて hand_in_translations の1回の呼び出しで送り（訳文以外も変えるページは、そのページの変更をまとめて apply_page_edits の1回の呼び出しで）、変更しないセリフには reply_to_mark で答えてください。",
    "sec.waiting": "待機中",
    "sec.done": "完了",
    "sec.answered": "返答あり",
    none: "ありません。",
    clear: "完了済みを消す",
    close: "閉じる",
    "rv.orig": "原画",
    "rv.new": "新しい写植",
    "rv.keep": "これでOK",
    "rv.kept": "確認済み",
    "rv.keepAll": "残りをすべてOKにする",
    "appdlg.title": "このアプリでやり直す",
    "appdlg.body": "チェックしたセリフ {n} 件を、このアプリの翻訳モデルがもう一度翻訳します。コメントは訳文のヒントとして渡されます。",
    "appdlg.body.one": "チェックしたセリフ {n} 件を、このアプリの翻訳モデルがもう一度翻訳します。コメントは訳文のヒントとして渡されます。",
    "appdlg.limit": "写植の指示（フォント、サイズ、テキスト枠、位置）は反映できません。セリフの設定で変えるか、AIエージェントに頼んでください。",
    "appdlg.go": "セリフ{n}件をやり直す",
    "appdlg.go.one": "セリフ{n}件をやり直す",
    cancel: "キャンセル",
    "app.started": "このアプリがセリフ {n} 件をやり直しています。",
    "app.started.one": "このアプリがセリフ {n} 件をやり直しています。",
    "app.unsaved": "先に未保存の変更を適用するか取り消してください（ページ：{pages}）。",
    "app.busy": "このプロジェクトはいま処理中です。終わってからもう一度お試しください。",
    "app.who": "{p} ページはこのアプリの翻訳対象ではありません。先に翻訳の担当を変えてください。",
    "app.none": "このアプリでやり直せるチェック済みのセリフがありません。",
    "err.load": "チェックしたセリフを読み込めませんでした。",
    "err.save": "チェックを保存できませんでした：{msg}",
    "err.unsafe": "チェックしたセリフを安全に読み込めませんでした。表示中のチェックはそのまま残っています。",
    "err.full": "1つのプロジェクトでチェックできるのはセリフ 3,000 件までです。",
  },
  ko: {
    tick: "{id}번 대사를 다시 하도록 체크",
    all: "이 페이지의 모든 대사",
    allTitle: "이 페이지의 모든 대사를 체크하거나 해제해요",
    "note.label": "무엇을 바꿀까요? (선택)",
    "note.aria": "{id}번 대사에서 무엇을 바꿀까요? (선택)",
    "note.page": "이 페이지의 모든 대사에 대해 (선택)",
    "note.ph": "예: “더 편한 말투로”, “별명으로 부르게”, “글자가 간판 안에 들어가게”",
    "note.hint": "체크와 함께 저장돼요. AI 에이전트는 번역과 식자를 모두 바꿀 수 있고, 이 앱은 번역만 바꿀 수 있어요.",
    "st.waiting": "체크됨",
    "st.queued": "이 앱이 다시 하는 중",
    "st.doneAgent": "에이전트가 다시 함",
    "st.doneApp": "이 앱이 다시 함",
    "st.answeredAgent": "에이전트 답변",
    "st.answeredApp": "이 앱의 답변",
    "st.undone": "변경을 되돌림",
    mine: "내 코멘트:",
    "answer.agent": "AI 에이전트의 답변:",
    "answer.app": "이 앱의 답변:",
    noAnswer: "(답변 없음: 대사가 바뀌었어요)",
    "app.same": "이 앱이 대사를 다시 번역했지만 문구가 그대로예요. 이 앱은 번역만 바꿔요. 글꼴, 크기, 위치는 대사의 설정에서 바꾸거나 AI 에이전트에게 맡기세요.",
    "app.kept": "이 대사는 “원본 유지”로 설정되어 있어서 이 앱이 번역하지 않았어요. 먼저 대사의 “원본 유지”를 해제하세요.",
    "app.no_source": "이 대사에는 번역할 원문이 없어요. 먼저 원문을 입력하거나 AI 에이전트에게 맡기세요.",
    "app.failed": "이 앱이 대사를 다시 처리하지 못했어요. 다시 체크해 두었어요.",
    again: "다시 체크",
    remove: "목록에서 빼기",
    peek: "눌러서 원본 보기",
    peekTitle: "이 버튼(또는 스페이스 키)을 누르고 있는 동안 새 식자 대신 원본을 보여 줘요",
    undo: "이 변경 되돌리기",
    undoTitle: "이 대사의 번역과 식자를 변경 전 상태로 되돌려요",
    undoAsk: "{id}번 대사는 그 뒤에도 바뀌었어요. 그래도 처음 변경 전의 번역과 식자로 되돌릴까요?",
    undoDone: "{id}번 대사를 변경 전 상태로 되돌렸어요.",
    undoNo: "이 변경은 여기서 더 이상 되돌릴 수 없어요. 대신 페이지의 기록(실행 취소)을 사용하세요.",
    "btn.agent": "내 AI 에이전트에게 맡기기",
    "btn.agentTitle": "내 AI 에이전트에게 맡기기: 체크한 대사 {n}개",
    "btn.agentTitle.one": "내 AI 에이전트에게 맡기기: 체크한 대사 {n}개",
    "btn.doneTitle": "체크한 대사가 모두 끝났어요: 결과 보기",
    "btn.off": "연결된 AI 에이전트가 없어요. 위쪽의 “내 AI 에이전트” 버튼으로 연결하거나 “이 앱으로 다시 하기”를 사용하세요.",
    "btn.app": "이 앱으로 다시 하기",
    "btn.appTitle": "이 앱으로 다시 하기: 체크한 대사 {n}개를 이 앱의 번역 모델이 다시 번역해요",
    "btn.appTitle.one": "이 앱으로 다시 하기: 체크한 대사 {n}개를 이 앱의 번역 모델이 다시 번역해요",
    "panel.title": "체크한 대사",
    "conn.on": "AI 에이전트 연결됨",
    "conn.off": "연결된 AI 에이전트 없음",
    "conn.how": "연결 방법",
    "panel.marked": "대기 중 (페이지별)",
    pg: "{p} 페이지",
    "pg.n": "대사 {n}개",
    "pg.n.one": "대사 {n}개",
    "pg.all": "모든 대사 ({n})",
    line: "{id}번 대사",
    go: "대사로 이동",
    goPage: "페이지 열기",
    copy: "요청문 복사",
    copied: "복사했어요. 에이전트 앱에 붙여 넣으세요.",
    copyFail: "복사하지 못했어요. 텍스트를 선택해서 복사하세요.",
    "copy.hint": "프롬프트를 보여 주는 에이전트 앱에서는 대신 “Do my marked lines”를 고르세요.",
    request: "Willtoon 프로젝트 {id}에서 체크한 대사를 다시 처리해 주세요: list_marked_lines를 호출하고, 각 대사를 코멘트대로 수정하고, 새 문구는 모두 모아 hand_in_translations 한 번으로 보내고(문구 말고 다른 것도 바꾸는 페이지는 그 페이지의 변경 사항을 모두 모아 apply_page_edits 한 번으로), 바꾸지 않는 대사는 reply_to_mark로 답해 주세요.",
    "sec.waiting": "대기 중",
    "sec.done": "완료",
    "sec.answered": "답변 있음",
    none: "없어요.",
    clear: "끝난 항목 지우기",
    close: "닫기",
    "rv.orig": "원본",
    "rv.new": "새 식자",
    "rv.keep": "유지",
    "rv.kept": "유지됨",
    "rv.keepAll": "나머지 모두 유지",
    "appdlg.title": "이 앱으로 다시 하기",
    "appdlg.body": "이 앱의 번역 모델이 체크한 대사 {n}개를 다시 번역해요. 각 코멘트는 번역 문구의 힌트로 전달돼요.",
    "appdlg.body.one": "이 앱의 번역 모델이 체크한 대사 {n}개를 다시 번역해요. 코멘트는 번역 문구의 힌트로 전달돼요.",
    "appdlg.limit": "식자에 대한 요청(글꼴, 크기, 텍스트 상자, 위치)은 반영하지 못해요. 대사의 설정에서 바꾸거나 AI 에이전트에게 맡기세요.",
    "appdlg.go": "대사 {n}개 다시 하기",
    "appdlg.go.one": "대사 {n}개 다시 하기",
    cancel: "취소",
    "app.started": "이 앱이 대사 {n}개를 다시 하고 있어요.",
    "app.started.one": "이 앱이 대사 {n}개를 다시 하고 있어요.",
    "app.unsaved": "먼저 저장하지 않은 변경 사항을 적용하거나 취소하세요(페이지: {pages}).",
    "app.busy": "이 프로젝트는 지금 작업 중이에요. 끝난 뒤에 다시 시도하세요.",
    "app.who": "{p} 페이지는 이 앱이 번역하는 페이지가 아니에요. 먼저 번역 담당을 바꾸세요.",
    "app.none": "체크한 대사 중 이 앱으로 다시 할 수 있는 대사가 없어요.",
    "err.load": "체크한 대사를 불러오지 못했어요.",
    "err.save": "체크를 저장하지 못했어요: {msg}",
    "err.unsafe": "체크한 대사를 안전하게 불러오지 못했어요. 지금 보이는 체크는 그대로 남아 있어요.",
    "err.full": "한 프로젝트에서 체크할 수 있는 대사는 최대 3,000개예요.",
  },
};
/** The language of these words: the page's (web/i18n.js uiLang), else <html lang>, else English. */
function mkLang() {
  if (typeof i18nTableLang === "function") return i18nTableLang("MARKS_I18N", MARKS_I18N);
  const h = String(document.documentElement.lang || "");
  return MARKS_I18N[h] ? h : "en";
}
/** mkT("pg", {p}) in the language now; English, then the key itself, when a word is missing. */
function mkT(key, vars) {
  let s = (typeof i18nTableWord === "function" ? i18nTableWord("MARKS_I18N", MARKS_I18N, mkLang(), key) : MARKS_I18N[mkLang()]?.[key]) ?? MARKS_I18N.en[key] ?? key;
  if (vars) s = s.replace(/\{(\w+)\}/g, (m, k) => (k in vars ? String(vars[k]) : m));
  return s;
}
/** mkTn("pg.n", 1) = "1 line": mkT() with the form for n ("pg.n.one" when the language counts n as one). */
function mkTn(key, n, vars) {
  const l = mkLang();
  let one = false;
  try { one = new Intl.PluralRules(l).select(Number(n)) === "one" && Number(n) !== 0; } catch (e) { one = l === "en" && Number(n) === 1; }
  const twinned = typeof i18nTableHas === "function" ? i18nTableHas("MARKS_I18N", MARKS_I18N, l, key + ".one") : (key + ".one") in (MARKS_I18N[l] || {});
  return mkT(one && twinned ? key + ".one" : key, { n, ...vars });
}
;
// /static/agent_presence.js
// SPDX-License-Identifier: AGPL-3.0-only
// Comic translation app: is the person's own AI agent connected? One small answer for the parts of the page that depend
// on it (marked lines: the "Let my AI agent do these" button and its dot).
//
//   AgentPresence.get(projectId) -> { connected, lastSeen }
//       connected: an agent that may work on this project was seen at least once (and, in the cloud, an address that
//                  covers the project still exists and is not paused)
//       lastSeen:  when it was last seen, in ms since 1970 (0 = never); the page calls it "live" for 10 minutes after
//   AgentPresence.state(projectId) -> "off" | "ready" | "connected"   (never seen / seen, not in the last 10 min / seen in the last 10 min)
//   AgentPresence.on(fn) -> off()      fn() whenever the answer may have changed (also every 30 s, so a dot can go grey)
//   AgentPresence.seen(scope, at)      an agent was seen: scope "*" (every project) or a project id; at = ms, default now
//   AgentPresence.setCover(fn)         the cloud: fn(projectId) -> does a live, unpaused address cover this project?
//   AgentPresence.wipe()               forget everything (sign-out, account switch)
//
// Where "seen" comes from:
//   the local app: the server notes every request of the agent bridge (GET /api/agent/presence, the "agent" event of
//                  the page's event stream -> seen("*", at)); the bridge reaches every project;
//   the cloud:     this tab runs the agent's requests itself (web/agent.js run -> seen(the address's scope)); the times
//                  are kept in this browser only (localStorage, times and project ids, nothing else).
// Loaded as a classic script before marks.js; the page works without it (the dot stays grey).
"use strict";
(() => {
  const KEY = "wt.agent.seen.v1", TICK = 30000, MOST = 200, LIVE = 10 * 60 * 1000;   // LIVE: "connected" for 10 minutes after the last sighting
  const fns = new Set();
  let seen = {}, cover = null, asked = false, timer = null;
  const cloud = () => typeof inCloud === "function" && inCloud();
  const load = () => {
    try {
      const o = JSON.parse(localStorage.getItem(KEY) || "{}"), out = {};
      if (o && typeof o === "object" && !Array.isArray(o)) for (const [k, v] of Object.entries(o).slice(0, MOST)) if (Number.isFinite(v) && v > 0 && k.length <= 80) out[k] = v;
      return out;
    } catch (e) { return {}; }
  };
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(seen)); } catch (e) { /* (kept for this visit only) */ } };
  const fire = () => { for (const fn of [...fns]) { try { fn(); } catch (e) { /* a listener's own trouble */ } } };
  // the local app: what the server knows, asked once (later news comes with the event stream). Not before GET /api/info
  // has answered: until then nobody knows whether this page is the local app or the hosted one, cloud() says no in both,
  // and the question would be refused (401) and open a key or sign-in box that nobody asked for
  function ask() {
    if (asked || cloud() || typeof api !== "function" || typeof APP === "undefined" || !APP.info) return;
    asked = true;
    api("/api/agent/presence").then((r) => { const at = Number(r?.last_seen) || 0; if (at > (seen["*"] || 0)) { seen["*"] = at; fire(); } })
      .catch(() => { asked = false; });
  }
  const P = {
    get(projectId) {
      ask();
      const id = projectId == null ? "" : String(projectId);
      // "" = a project not made yet (the new-project form) or the top bar's button: any project's agent counts. The cloud
      // reads every scope that was seen and still has a live, unpaused address; the local bridge reaches every project.
      if (!id && cloud()) {
        let best = 0;
        for (const [k, v] of Object.entries(seen)) {
          if (!(v > best)) continue;
          let ok = true;
          if (cover) { try { ok = !!cover(k); } catch (e) { ok = false; } }
          if (ok) best = v;
        }
        return { connected: best > 0, lastSeen: best };
      }
      const lastSeen = Math.max(Number(seen["*"]) || 0, id ? Number(seen[id]) || 0 : 0);
      let ok = lastSeen > 0;
      // (the cloud's addresses live in this tab; the local app's bridge needs none: its server's word is enough)
      if (ok && cover && cloud()) { try { ok = !!cover(id); } catch (e) { ok = false; } }
      return { connected: ok, lastSeen: ok ? lastSeen : 0 };
    },
    // off = never seen · ready = seen, but not in the last 10 minutes · connected = seen in the last 10 minutes (the
    // 🤖 choices are offered unless "off"; the top bar's "My AI Agent" button shows ● for "connected" only)
    state(projectId) {
      const g = P.get(projectId);
      return !g.connected ? "off" : Date.now() - g.lastSeen < LIVE ? "connected" : "ready";
    },
    LIVE,
    on(fn) {
      if (typeof fn !== "function") return () => {};
      fns.add(fn);
      if (!timer) timer = setInterval(fire, TICK);
      return () => { fns.delete(fn); if (!fns.size && timer) { clearInterval(timer); timer = null; } };
    },
    seen(scope, at) {
      const k = scope == null || scope === "" ? "*" : String(scope), when = Number(at) > 0 ? Number(at) : Date.now();
      if (k.length > 80 || !(when > (seen[k] || 0))) return;
      seen[k] = when;
      const keys = Object.keys(seen);
      if (keys.length > MOST) for (const old of keys.sort((a, b) => seen[a] - seen[b]).slice(0, keys.length - MOST)) delete seen[old];
      if (cloud()) save();
      fire();
    },
    setCover(fn) { cover = typeof fn === "function" ? fn : null; fire(); },
    changed: fire,
    wipe() { seen = {}; asked = false; try { localStorage.removeItem(KEY); } catch (e) { /* nothing kept */ } fire(); },
  };
  // the cloud keeps its times over a reload; the local app asks its server (get() -> ask)
  seen = load();
  window.AgentPresence = P;
})();
;
// /static/agent_status.js
// SPDX-License-Identifier: AGPL-3.0-only
// Comic translation app: the "My AI Agent" button of the top bar (#agent-btn), one button in both versions.
//   the name, then a round pill that says the state: "● Connected" (green) / "Not connected" (grey)
// No red. Its hover text and its name for screen readers say the same words ("My AI Agent: Connected" / "My AI Agent: Not
// connected"), so the visible words are part of the name. On a narrow bar only the 🤖 and a round mark show (a check on green /
// a dash on grey: the shape differs as well as the colour); in the list behind ⋯ the 🤖, the name and the pill (agent_status.css).
// Click: the hosted page opens its agent box (web/agent.js); the local app opens Settings at "Agent connection".
// State: AgentPresence.state("") === "connected" (an agent was seen in the last 10 minutes; web/agent_presence.js), or, in the
// cloud, this tab holds a live, unpaused address and its relay socket is working or watching (web/agent.js window.agentState).
// Loaded as a classic script after agent_presence.js and before agent.js; the page works without it (the button stays plain).
"use strict";
(() => {
  const btn = () => document.getElementById("agent-btn");
  const word = (k, fb) => { try { const s = typeof t === "function" ? t(k) : k; return s && s !== k ? s : fb; } catch (e) { return fb; } };
  function connected() {
    // (before the page has started it is not known whether this is the local app or the hosted page, and the local app's
    // question to its server must not go out before the access key is in: nothing is asked yet)
    if (typeof APP === "undefined" || !APP.started) return false;
    let st = "off";
    try { st = window.AgentPresence?.state("") || "off"; } catch (e) { st = "off"; }
    if (st === "connected") return true;
    // the cloud: this tab is the agent's hands (exec) or ear (watch) for a live, unpaused address
    try {
      const a = typeof inCloud === "function" && inCloud() ? window.agentState?.() : null;
      if (a && !a.paused && a.links > 0 && (a.state === "exec" || a.state === "watch")) return true;
    } catch (e) { /* agent.js not loaded */ }
    return false;
  }
  function paint() {
    const b = btn(); if (!b) return;
    const on = connected();
    const name = word("top.agent", "My AI Agent");
    const state = on ? word("top.agentOn", "Connected") : word("top.agentOff", "Not connected");
    // French puts a space before the colon ("Mon agent d'IA : Connecté")
    const sep = /^fr\b/i.test(document.documentElement.lang || "") ? " : " : ": ";
    const text = name + sep + state;
    const sig = [on, text].join("|");
    if (b.dataset.sig === sig) return;
    b.dataset.sig = sig;
    b.classList.toggle("on", on);
    b.title = text; b.setAttribute("aria-label", text);
    const lab = b.querySelector(".as-lab"); if (lab) lab.textContent = name;
    const dot = b.querySelector(".as-dot"); if (dot) dot.classList.toggle("on", on);
    const st = b.querySelector(".as-st"); if (st) st.textContent = state;
  }
  // the local app: Settings at "Agent connection" (the hosted page's click is web/agent.js: its box)
  function click() {
    if (typeof inCloud === "function" && inCloud()) return;
    try { settingsOpen(); settingsJump("set-sec-agent"); } catch (e) { /* the page's Settings are not there */ }
  }
  function start() {
    const b = btn(); if (!b) return;
    b.addEventListener("click", click);
    paint();
    try { window.AgentPresence?.on(paint); } catch (e) { /* no presence: the button stays grey */ }
    new MutationObserver(() => { delete b.dataset.sig; paint(); }).observe(document.documentElement, { attributes: true, attributeFilter: ["lang"] });
  }
  window.agentStatusPaint = paint;
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start); else start();
})();
;
// /static/marks.js
// SPDX-License-Identifier: AGPL-3.0-only
// Comic translation app: marked lines. A tick at the start of every row of ✎ Edit mode's lines column marks the line to be
// done again, with an optional comment; two doers can take the marks: the person's own AI agent (it reads them with the
// MCP tool list_marked_lines, changes the lines or answers with reply_to_mark) or this app's translator ("Redo with this
// app": the comment goes along as a hint about the wording; lettering wishes are not followed). A finished mark stays as
// a record under its line and in the panel (Original | New lettering, Keep, Tick again, Undo this change) until removed.
// Loaded after lines.js (lnRows, mgRenderUnits calls window.mkAfterRender) and marks_i18n.js (mkT, mkTn).
//
// Storage goes through window.markStore:
//   load(projectId) -> the mark set          apply(projectId, ops) -> the set after the changes
//   redoApp(projectId, pages) -> {queued, skipped}          undoLine(projectId, page, line, force) -> {ok}
//   a store tells of changes made elsewhere (the agent, another tab) with window.mkOnEvent({id, rev}); a store that
//   keeps the set itself (the cloud's) hands a set it changed to window.mkOnStore(id, set), and a write that failed for
//   good to window.mkOnStore(id, null, error)
// This file sets the local app's routes; the cloud sets its own (marks_cloud.js: one object sealed in this browser).
// A tick is saved at once and is no unsaved change of the page: it is neither part of Apply nor a step of the history.
"use strict";
const MK = { id: null, set: null, off: null, gen: 0, panel: false, dlg: false, drafts: new Map(), timers: new Map(), focus: null, chain: Promise.resolve(),
  sig: new Map(), wired: false, peekEl: null, peekCard: null, lastTop: "" };
const MK_NOTE_MAX = 500;
const mkPath = (id, tail = "") => `/api/projects/${encodeURIComponent(id)}/marks${tail}`;
const mkLocalStore = {
  hosted: false,
  load: (id) => api(mkPath(id)),
  apply: (id, ops) => postJSON(mkPath(id), { ops }),
  redoApp: (id, pages) => postJSON(mkPath(id, "/redo"), { pages }),
  undoLine: (id, page, line, force) => postJSON(mkPath(id, "/undo"), { page, line, force: !!force }),
};
if (!window.markStore) window.markStore = mkLocalStore;
const mkStore = () => window.markStore;
// marks changed elsewhere: the local app's event stream (web/app.js eventsStart, the "marks" event) and the cloud's store call this
window.mkOnEvent = (d) => { if (d && d.id === MK.id && !(MK.set && Number(d.rev) <= Number(MK.set.rev))) mkLoad(MK.id); };
window.mkOnStore = (id, set, err) => {
  if (id !== MK.id) return;
  if (err) {
    if (err.stale) return;
    toast(() => (err.code === "too_many" ? mkT("err.full") : err.code === "unsafe" ? mkT("err.unsafe") : mkT("err.save", { msg: err.message })), true, 8000);
    if (err.code !== "unsafe") { MK.set = null; mkLoad(id); }
    return;
  }
  mkTake(set); mkPaint();
};
// the account left the page (cloud.js cloudWipe -> marks_cloud.js marksCloudWipe): nothing of its marks stays here
window.mkWipe = () => {
  MK.gen++; MK.id = null; MK.set = null; MK.off = null; MK.focus = null; MK.lastTop = "";
  for (const t of MK.timers.values()) clearTimeout(t);
  MK.timers.clear(); MK.drafts.clear(); MK.sig.clear(); MK.chain = Promise.resolve();
  try { mkAppClose(); mkPanel(false); } catch (e) { /* not built yet */ }
  const pop = $("#mk-pop"); if (pop) pop.innerHTML = "";
  mkTop();
};

// ---------------------------------------------------------------- the set
const mkPageSet = (page) => MK.set?.pages?.[page] || null;
const mkOf = (page, id) => mkPageSet(page)?.lines?.[String(id)] || null;
const mkKey = (page, id) => page + "|" + id;
function mkEach(state) {
  const out = [];
  if (!MK.set || !MG.job) return out;
  for (const p of MG.job.pages) {
    const ps = mkPageSet(p.name); if (!ps) continue;
    for (const u of p.units || []) { const m = ps.lines[String(u.id)]; if (m && m.state === state) out.push({ p, u, m }); }
  }
  return out;
}
// (marks of pages the open project does not show, e.g. a hidden page, still count: they wait all the same)
function mkCount(state = "waiting") {
  let n = 0;
  for (const ps of Object.values(MK.set?.pages || {})) for (const m of Object.values(ps.lines || {})) if (m.state === state) n++;
  return n;
}
const mkUnseen = () => Object.values(MK.set?.pages || {}).some((ps) => Object.values(ps.lines || {}).some((m) => m.state !== "waiting" && !m.seen));
const mkPageNo = (p) => (MG.job ? MG.job.pages.indexOf(p) + 1 : 0);
function mkTake(set) {
  if (!set || typeof set !== "object" || typeof set.pages !== "object") return;
  if (!MK.set || !(Number(set.rev) < Number(MK.set.rev))) MK.set = set;
}
async function mkLoad(projectId) {
  const gen = ++MK.gen;
  if (MK.id !== projectId) { MK.id = projectId; MK.set = null; MK.off = null; MK.drafts.clear(); MK.sig.clear(); mkPaint(); }
  /* hosted */
  // 📚 a sample (web/showcase.js): no ticks of one's own to ask for; shown as a project without marked lines
  if (MG.job?.sample && MG.job.id === projectId) { MK.off = projectId; mkStrip(); mkTop(); return; }
  /* /hosted */
  try {
    const set = await mkStore().load(projectId);
    if (gen !== MK.gen || MK.id !== projectId) return;
    MK.set = null; mkTake(set);
  } catch (e) {
    if (gen !== MK.gen || e.stale) return;
    // a server without marked lines (one from before them; the cloud's service before its marks route): no ticks, and
    // no word about it — the page works as it did
    if (e.status === 404 || e.status === 405) { MK.off = projectId; MK.set = null; mkStrip(); mkTop(); return; }
    if (!MK.set) MK.set = { v: 1, rev: 0, pages: {} };
    toast(tLater(mkT, e.code === "unsafe" ? "err.unsafe" : "err.load"), true, 8000);
  }
  mkPaint();
}
window.mkLoad = mkLoad;
// one change after the other: the answer of each is the set the next one starts from
function mkDo(ops) {
  const id = MK.id;
  const run = MK.chain.then(async () => {
    if (!id || MK.id !== id) return;
    try { mkTake(await mkStore().apply(id, ops)); }
    catch (e) {
      if (e.stale) return;
      toast(() => (e.body?.code === "too_many" || e.code === "too_many" ? mkT("err.full") : mkT("err.save", { msg: e.message })), true, 8000);
      try { MK.set = null; mkTake(await mkStore().load(id)); } catch (e2) { /* the marks as they were */ }
    }
    if (MK.id === id) mkPaint();
  });
  MK.chain = run.catch(() => {});
  return run;
}

// ---------------------------------------------------------------- words of a mark
function mkStateKey(m) {
  if (m.state === "waiting") return m.queued === "app" ? "st.queued" : "st.waiting";
  if (m.undone) return "st.undone";
  const app = m.by === "app";
  return m.state === "done" ? (app ? "st.doneApp" : "st.doneAgent") : (app ? "st.answeredApp" : "st.answeredAgent");
}
const mkChip = (m) => `<span class="mk-chip ${m.state === "waiting" ? "" : m.state === "done" ? "fin" : "ans"}">${esc(mkT(mkStateKey(m)))}</span>`;
function mkAnswer(m) {
  if (m.reply) return { lab: mkT("answer.agent"), text: m.reply };
  if (m.code) return { lab: mkT("answer.app"), text: mkT("app." + m.code) };
  return m.state === "done" && m.by !== "app" ? { lab: mkT("answer.agent"), text: mkT("noAnswer") } : null;
}
const mkCanUndo = (m) => m.state === "done" && !m.undone && !!m.was;

// ---------------------------------------------------------------- the lines table: the ticks and what shows under a line
function mkNoteBox(page, u, m) {
  const k = mkKey(page, u.id), v = MK.drafts.has(k) ? MK.drafts.get(k) : m.note || "", id = "mk-nt-" + u.id;
  return `<div class="mk-note"><div class="mk-head">${mkChip(m)}<label for="${id}">${esc(mkT("note.label"))}</label></div>
    <textarea id="${id}" rows="2" maxlength="${MK_NOTE_MAX}" data-mknote="${esc(String(u.id))}" aria-label="${esc(mkT("note.aria", { id: u.id }))}" placeholder="${esc(mkT("note.ph"))}"${m.queued ? " disabled" : ""}>${esc(v)}</textarea>
    <div class="hint">${esc(mkT("note.hint"))}</div></div>`;
}
function mkRecBox(page, u, m) {
  const a = mkAnswer(m), id = esc(String(u.id));
  return `<div class="mk-rec"><div class="mk-head">${mkChip(m)}</div>
    ${m.note ? `<div><span class="mk-lab">${esc(mkT("mine"))}</span><span class="mk-txt">${esc(m.note)}</span></div>` : ""}
    ${a ? `<div><span class="mk-lab">${esc(a.lab)}</span><span class="mk-txt">${esc(a.text)}</span></div>` : ""}
    <div class="mk-acts">${m.state === "done" && !m.undone ? `<button type="button" class="ghost sm" data-mk-peek="${id}" title="${esc(mkT("peekTitle"))}">${esc(mkT("peek"))}</button>` : ""}
      ${mkCanUndo(m) ? `<button type="button" class="ghost sm" data-mk-undo="${id}" title="${esc(mkT("undoTitle"))}">${esc(mkT("undo"))}</button>` : ""}
      <button type="button" class="ghost sm" data-mk-again="${id}">${esc(mkT("again"))}</button>
      <button type="button" class="link" data-mk-remove="${id}">${esc(mkT("remove"))}</button></div></div>`;
}
function mkRows() {
  const p = mgCur(), box = $("#mg-units"); if (!p || !box) return;
  for (const row of lnRows()) {
    const u = lnUnitOf(row); if (!u) continue;
    const m = mkOf(p.name, u.id), tick = row.querySelector("input[data-mk]"), holder = row.querySelector(".ln-mkbox");
    if (tick) { tick.checked = !!m && m.state === "waiting"; tick.disabled = !MK.set || !!m?.queued; }
    if (!holder) continue;
    // the box is built again only when the mark itself changed (a comment being typed stays as it is)
    const sig = !m ? "" : JSON.stringify([m.state, m.queued || "", m.by || "", m.reply || "", m.code || "", !!m.undone, !!m.was, m.state === "waiting" ? "" : m.note, mkLang()]);
    if (holder.dataset.sig === sig && (sig === "" ? !holder.firstChild : holder.firstChild)) continue;
    holder.dataset.sig = sig;
    holder.innerHTML = !m ? "" : m.state === "waiting" ? mkNoteBox(p.name, u, m) : mkRecBox(p.name, u, m);
  }
  // the comment being typed keeps the keyboard over a redraw of the table
  const f = MK.focus;
  if (f && MG.job && f.job === MG.job.id && f.page === p.name) {
    const ta = box.querySelector(`textarea[data-mknote="${CSS.escape(f.id)}"]`), a = document.activeElement;
    if (ta && !ta.disabled && a !== ta && (!a || a === document.body || a.closest?.("#mg-units"))) {
      ta.focus({ preventScroll: true }); try { ta.setSelectionRange(f.s, f.e); } catch (e) { /* (the text is shorter now) */ }
    }
  }
}
function mkPageHead() {
  const list = $("#mg-units"), p = MG.job ? mgCur() : null; if (!list) return;
  let lab = $("#mk-all");
  if (!lab) {
    // its own row right above the lines (not in the tools' head: that goes into ✎ Edit mode's rail)
    lab = document.createElement("label"); lab.id = "mk-all"; lab.className = "mk-all";
    lab.innerHTML = '<input type="checkbox" id="mk-all-box"> <span></span>';
    list.before(lab);
    lab.querySelector("input").addEventListener("change", mkAllToggle);
  }
  const units = p?.units || [], n = units.filter((u) => mkOf(p.name, u.id)?.state === "waiting").length, inp = lab.querySelector("input");
  lab.hidden = !units.length;
  lab.querySelector("span").textContent = mkT("all"); lab.title = mkT("allTitle");
  inp.checked = !!units.length && n === units.length; inp.indeterminate = n > 0 && n < units.length; inp.disabled = !MK.set;
  // the page's comment: while every line is ticked, or while a comment written before still has lines waiting
  const ps = p ? mkPageSet(p.name) : null, show = !!units.length && n > 0 && (n === units.length || !!ps?.note || MK.drafts.has(mkKey(p.name, "page")));
  let box = $("#mk-page-note");
  if (!show) { box?.remove(); return; }
  if (!box) {
    box = document.createElement("div"); box.id = "mk-page-note"; box.className = "mk-note mk-page-note";
    box.innerHTML = '<label for="mk-page-ta"></label><textarea id="mk-page-ta" rows="2" data-mkpage="1"></textarea>';
    $("#mg-units").before(box);
  }
  const ta = box.querySelector("textarea"), k = mkKey(p.name, "page");
  box.querySelector("label").textContent = mkT("note.page");
  ta.maxLength = MK_NOTE_MAX; ta.placeholder = mkT("note.ph");
  if (box.dataset.pg !== MG.job.id + ":" + p.name || document.activeElement !== ta) ta.value = MK.drafts.has(k) ? MK.drafts.get(k) : ps?.note || "";
  box.dataset.pg = MG.job.id + ":" + p.name;
}
function mkAllToggle(e) {
  const p = mgCur(); if (!p || !MK.set) return;
  const units = p.units || [], all = units.every((u) => mkOf(p.name, u.id)?.state === "waiting");
  const ops = all ? units.map((u) => ({ op: "clear", page: p.name, line: u.id }))
    : units.filter((u) => mkOf(p.name, u.id)?.state !== "waiting").map((u) => ({ op: "set", page: p.name, line: u.id, note: "" }));
  if (all) { ops.push({ op: "page_note", page: p.name, note: "" }); MK.drafts.delete(mkKey(p.name, "page")); }
  e.target.blur?.();
  if (ops.length) mkDo(ops).then(() => { if (!all) $("#mk-page-ta")?.focus({ preventScroll: true }); });
}
/** Called by lines.js after the table of the page was drawn: the tick cells, the boxes, the page tick, the buttons. */
function mkAfterRender() {
  mkWire();
  const box = $("#mg-units"); if (!box || !MG.job) { mkTop(); return; }
  if (MK.id !== MG.job.id) mkLoad(MG.job.id);
  if (MK.off === MG.job.id) { mkStrip(); mkTop(); return; }
  const p = mgCur(), rows = lnRows();
  box.classList.toggle("mk-on", rows.length > 0);
  for (const row of rows) {
    const grid = row.querySelector(".ln-grid"), id = row.dataset.u; if (!grid || grid.querySelector(".ln-mk")) continue;
    grid.insertAdjacentHTML("afterbegin", `<label class="ln-mk"><input type="checkbox" data-mk="${esc(id)}" aria-label="${esc(mkT("tick", { id }))}"></label>`);
    row.insertAdjacentHTML("beforeend", `<div class="ln-mkbox" data-mkbox="${esc(id)}"></div>`);
  }
  if (p) mkStore().settle?.(MG.job);   // (the cloud: what this app's redo made of the marks it took)
  mkRows(); mkPageHead(); mkTop();
  if (MK.panel) mkPanelRender();
}
window.mkAfterRender = mkAfterRender;
// the ticks and what shows under the lines taken out again (a server without marked lines: MK.off)
function mkStrip() {
  $("#mg-units")?.classList.remove("mk-on");
  document.querySelectorAll("#mg-units .ln-mk, #mg-units .ln-mkbox, #mk-all, #mk-page-note").forEach((el) => el.remove());
}
function mkPaint() {
  if (MK.off && MK.off === MK.id) { mkStrip(); mkTop(); return; }
  if (MG.job && MK.id === MG.job.id && $("#mg-units .mg-unit")) { mkRows(); mkPageHead(); }
  mkTop();
  if (MK.panel) mkPanelRender();
  window.msLeftPaint?.();   // the leftover spots called "Not a miss" are kept in this set (web/missed.js)
}

// ---------------------------------------------------------------- saving a comment
function mkNoteSave(page, id, now = false) {
  const k = mkKey(page, id);
  clearTimeout(MK.timers.get(k));
  const go = () => {
    MK.timers.delete(k);
    if (!MK.drafts.has(k)) return;
    const note = MK.drafts.get(k).slice(0, MK_NOTE_MAX);
    const done = () => { if (MK.drafts.get(k) === note) MK.drafts.delete(k); };
    if (id === "page") { if ((mkPageSet(page)?.note || "") === note.trim()) { done(); return; } mkDo([{ op: "page_note", page, note }]).then(done); return; }
    const m = mkOf(page, id);
    if (!m || m.state !== "waiting" || m.note === note.trim()) { done(); return; }
    mkDo([{ op: "set", page, line: Number(id), note }]).then(done);
  };
  if (now) go(); else MK.timers.set(k, setTimeout(go, 600));
}
function mkFlush() { for (const k of [...MK.timers.keys()]) { const i = k.lastIndexOf("|"); mkNoteSave(k.slice(0, i), k.slice(i + 1), true); } }

// ---------------------------------------------------------------- the two buttons (✎ Edit mode's lines' foot)
function mkAgentState() {
  let st = "off";
  try { st = window.AgentPresence?.state(MG.job?.id) || "off"; } catch (e) { st = "off"; }   // off / ready / connected (10 min)
  return { connected: st !== "off", live: st === "connected" };
}
function mkTop() {
  let top = $("#mk-top");
  if (!top) {
    const home = $("#ed-foot-b"); if (!home) return;   // (✎ Edit mode's lines' foot, index.html)
    top = document.createElement("span"); top.id = "mk-top"; top.hidden = true;
    top.innerHTML = `<button type="button" class="ghost sm" id="mk-agent" aria-expanded="false" aria-controls="mk-pop"><span class="mk-ico" aria-hidden="true">🤖<span class="mk-badge"></span></span><span class="mk-lbl"></span></button><button type="button" class="ghost sm" id="mk-app"><span aria-hidden="true">⚙</span><span class="mk-lbl"></span></button>`;
    home.append(top);
    top.querySelector("#mk-agent").addEventListener("click", () => mkPanel(!MK.panel));
    top.querySelector("#mk-app").addEventListener("click", mkAppAsk);
  }
  const v = $("#mg-viewer");   // (✎ Edit mode's: in its lines' foot; none on the reading page)
  const open = !!MG.job && !!v && !v.hidden && v.classList.contains("ed-open") && MK.id === MG.job.id && !!MK.set;
  const n = open ? mkCount() : 0, unseen = open && mkUnseen(), show = open && (n > 0 || unseen || MK.panel);
  const free = open ? Object.values(MK.set.pages).reduce((a, ps) => a + Object.values(ps.lines).filter((m) => m.state === "waiting" && !m.queued).length, 0) : 0;
  const ag = mkAgentState(), a = top.querySelector("#mk-agent"), b = top.querySelector("#mk-app");
  const sig = [show, n, unseen, free, ag.connected, ag.live, MK.panel, mkLang()].join("|");
  if (sig === MK.lastTop) return;
  MK.lastTop = sig;
  top.hidden = !show;
  if (typeof edFootRender === "function") edFootRender();   // (the foot shows while they do)
  const badge = a.querySelector(".mk-badge");
  badge.textContent = n ? (n > 99 ? "99+" : String(n)) : "✓"; badge.classList.toggle("ok", !n);
  a.querySelector(".mk-lbl").textContent = mkT("btn.agent");
  a.classList.toggle("off", !ag.connected);   // (no dot of its own: the top bar's "My AI Agent" button shows the state)
  const title = (n ? mkTn("btn.agentTitle", n) : mkT("btn.doneTitle")) + (ag.connected ? "" : "\n" + mkT("btn.off"));
  a.title = title; a.setAttribute("aria-label", title); a.setAttribute("aria-expanded", String(MK.panel));
  b.hidden = !free;
  b.querySelector(".mk-lbl").textContent = mkT("btn.app");
  b.title = mkTn("btn.appTitle", free); b.setAttribute("aria-label", b.title);
  window.topFit?.();
}

// ---------------------------------------------------------------- the pictures of a line: the original and the new lettering
function mkRegion(p, u, pad = 0.12) {
  let [x0, y0, x1, y1] = u.bbox.map(Number);
  if (Array.isArray(u.box) && u.box.length === 4) { x0 = Math.min(x0, u.box[0]); y0 = Math.min(y0, u.box[1]); x1 = Math.max(x1, u.box[2]); y1 = Math.max(y1, u.box[3]); }
  const d = Math.max(16, Math.round(Math.max(x1 - x0, y1 - y0) * pad)), W = Number(p.w) || x1, H = Number(p.h) || y1;
  return [Math.max(0, x0 - d), Math.max(0, y0 - d), Math.min(W, x1 + d), Math.min(H, y1 + d), W, H];
}
// a piece of a page picture: the whole picture, moved and sized so that only the region shows (sizes through the CSSOM)
function mkCropFit(el, r) {
  const [x0, y0, x1, y1, W, H] = r, w = Math.max(1, x1 - x0), h = Math.max(1, y1 - y0), im = el.querySelector("img");
  el.style.aspectRatio = `${w} / ${h}`;
  if (el.classList.contains("mk-crop")) el.style.maxWidth = Math.round(220 * w / h) + "px";
  if (!im) return;
  im.style.width = (W / w * 100) + "%"; im.style.height = (H / h * 100) + "%";
  im.style.left = (-x0 / w * 100) + "%"; im.style.top = (-y0 / h * 100) + "%";
}
function mkCrop(kind, p, u) {
  if (kind === "out" && !p.done) return `<div class="mk-empty">–</div>`;
  return `<div class="mk-crop" data-crop="${esc(mkRegion(p, u).join(","))}"><img alt=""${mgCors(mgUrl(kind, p))} src="${esc(mgUrl(kind, p))}"></div>`;
}
// hold to see the original in the line's place, over the translated page; when that place is not on the screen (that
// part of a tall page scrolled away, a view without the translated page), the same piece shows in a small card beside the button
function mkPeek(id) {
  MK.peekEl?.remove(); MK.peekEl = null;
  MK.peekCard?.remove(); MK.peekCard = null;
  $$("[data-mk-peek].down").forEach((b) => b.classList.remove("down"));
  if (id == null) return;
  const p = mgCur(), u = p?.units.find((x) => String(x.id) === String(id)), btn = $(`[data-mk-peek="${CSS.escape(String(id))}"]`); if (!u || !p.w) return;
  const wrap = $("#mg-stage .mg-tr .mg-imgwrap");
  let seen = false;
  if (wrap) {
    const r = mkRegion(p, u, 0.05), el = document.createElement("div");
    el.className = "mk-peek"; el.innerHTML = `<img alt=""${mgCors(mgUrl("src", p))} src="${esc(mgUrl("src", p))}">`;
    el.style.left = (r[0] / r[4] * 100) + "%"; el.style.top = (r[1] / r[5] * 100) + "%";
    el.style.width = ((r[2] - r[0]) / r[4] * 100) + "%"; el.style.height = ((r[3] - r[1]) / r[5] * 100) + "%";
    wrap.appendChild(el); mkCropFit(el, r); el.style.aspectRatio = "";
    MK.peekEl = el;
    const b = el.getBoundingClientRect(), cx = (b.left + b.right) / 2, cy = (b.top + b.bottom) / 2;
    seen = b.width > 4 && b.height > 4 && cx > 0 && cx < innerWidth && cy > 0 && cy < innerHeight && !!document.elementFromPoint(cx, cy)?.closest?.(".mg-imgwrap");
  }
  if (!seen && btn) {
    const card = document.createElement("div"), k = btn.getBoundingClientRect();
    card.className = "mk-peek-card"; card.innerHTML = `<div class="mk-lab">${esc(mkT("rv.orig"))}</div>${mkCrop("src", p, u)}`;
    document.body.appendChild(card);
    const crop = card.querySelector("[data-crop]"); if (crop) mkCropFit(crop, crop.dataset.crop.split(",").map(Number));
    const c = card.getBoundingClientRect(), above = k.top - c.height - 8;
    card.style.left = Math.max(8, Math.min(k.left, innerWidth - c.width - 8)) + "px";
    card.style.top = (above >= 8 ? above : Math.min(k.bottom + 8, innerHeight - c.height - 8)) + "px";
    MK.peekCard = card;
  }
  btn?.classList.add("down");
}

// ---------------------------------------------------------------- the panel
function mkItem(x, kind) {
  const { p, u, m } = x, key = esc(p.name) + "|" + esc(String(u.id)), a = mkAnswer(m);
  const where = `<div class="mk-where">${esc(mkT("pg", { p: mkPageNo(p) }))} · ${esc(mkT("line", { id: u.id }))} ${mkChip(m)}<button type="button" class="link" data-mk-go="${key}">${esc(mkT("go"))}</button></div>`;
  const note = m.note ? `<div><span class="mk-lab">${esc(mkT("mine"))}</span><span class="mk-txt">${esc(m.note)}</span></div>` : "";
  const ans = a ? `<div><span class="mk-lab">${esc(a.lab)}</span><span class="mk-txt">${esc(a.text)}</span></div>` : "";
  const lines = `<div class="mk-lines"><span lang="${esc(mgSrc())}">${esc(u.src || "")}</span> → <span lang="${esc(mgDst())}">${esc(u.tr || "")}</span></div>`;
  if (kind === "waiting") return `<div class="mk-item">${where}${lines}${note}</div>`;
  const pair = kind === "done" ? `<div class="mk-pair"><figure><figcaption>${esc(mkT("rv.orig"))}</figcaption>${mkCrop("src", p, u)}</figure><figure><figcaption>${esc(mkT("rv.new"))}</figcaption>${mkCrop("out", p, u)}</figure></div>` : "";
  const keep = kind !== "done" || m.undone ? "" : m.kept ? `<span class="mk-chip fin">${esc(mkT("rv.kept"))}</span>` : `<button type="button" class="primary sm" data-mk-keep="${key}">✓ ${esc(mkT("rv.keep"))}</button>`;
  return `<div class="mk-item mk-rec${m.kept ? " kept" : ""}">${where}${pair}${lines}${note}${ans}
    <div class="mk-acts">${keep}<button type="button" class="ghost sm" data-mk-again2="${key}">${esc(mkT("again"))}</button>
      ${mkCanUndo(m) ? `<button type="button" class="ghost sm" data-mk-undo2="${key}" title="${esc(mkT("undoTitle"))}">${esc(mkT("undo"))}</button>` : ""}
      <button type="button" class="link" data-mk-remove2="${key}">${esc(mkT("remove"))}</button></div></div>`;
}
function mkPanelRender() {
  const pop = $("#mk-pop"); if (!pop || !MG.job) return;
  const w = mkEach("waiting"), d = mkEach("done"), a = mkEach("answered"), ag = mkAgentState();
  const byPage = MG.job.pages.map((p) => { const n = w.filter((x) => x.p === p).length;
    return n ? `<li><b>${esc(mkT("pg", { p: mkPageNo(p) }))}</b><span>${esc(n === p.units.length && n > 1 ? mkT("pg.all", { n }) : mkTn("pg.n", n))}</span><button type="button" class="link" data-mk-page="${esc(p.name)}">${esc(mkT("goPage"))}</button></li>` : ""; }).join("");
  const sec = (key, list) => `<section class="mk-sec"><h4><span class="mk-chip ${key === "waiting" ? "" : key === "done" ? "fin" : "ans"}">${esc(mkT("sec." + key))}</span> ${list.length}${key === "done" && list.some((x) => !x.m.kept && !x.m.undone) ? `<button type="button" class="link" data-mk-keep-all>${esc(mkT("rv.keepAll"))}</button>` : ""}</h4>${list.length ? list.map((x) => mkItem(x, key)).join("") : `<div class="mk-empty">${esc(mkT("none"))}</div>`}</section>`;
  const keepScroll = pop.querySelector(".mk-pop-body")?.scrollTop || 0;
  pop.innerHTML = `<div class="mk-pop-head"><b id="mk-pop-title" tabindex="-1">${esc(mkT("panel.title"))}</b><button type="button" class="ghost sm" data-mk-close aria-label="${esc(mkT("close"))}">✕</button></div>
    <div class="mk-pop-body">
      <div class="mk-conn"><span class="mk-dot${ag.live ? " on" : ""}" aria-hidden="true"></span>${esc(mkT(ag.connected ? "conn.on" : "conn.off"))}${ag.connected ? "" : ` · <button type="button" class="link" data-mk-how>${esc(mkT("conn.how"))}</button>`}</div>
      ${ag.connected ? "" : `<div class="mk-off">${esc(mkT("btn.off"))}</div>`}
      ${w.length ? `<div><div class="mk-lab">${esc(mkT("panel.marked"))}</div><ul class="mk-pages">${byPage}</ul></div>
      <div class="mk-copy"><button type="button" class="primary sm" data-mk-copy>${esc(mkT("copy"))}</button><code id="mk-req">${esc(mkT("request", { id: MG.job.id }))}</code><div class="hint">${esc(mkT("copy.hint"))}</div></div>` : ""}
      ${sec("waiting", w)}${sec("done", d)}${sec("answered", a)}
      ${d.length + a.length ? `<div class="mk-foot"><button type="button" class="link" data-mk-clear>${esc(mkT("clear"))}</button></div>` : ""}</div>`;
  pop.querySelectorAll("[data-crop]").forEach((el) => mkCropFit(el, el.dataset.crop.split(",").map(Number)));
  const body = pop.querySelector(".mk-pop-body"); if (body) body.scrollTop = keepScroll;
}
function mkPanel(open) {
  mkWire();
  let pop = $("#mk-pop"), scrim = $("#mk-scrim");
  if (!pop) {
    scrim = document.createElement("div"); scrim.id = "mk-scrim"; scrim.className = "mk-scrim"; scrim.hidden = true;
    pop = document.createElement("div"); pop.id = "mk-pop"; pop.className = "mk-pop"; pop.hidden = true;
    pop.setAttribute("role", "dialog"); pop.setAttribute("aria-labelledby", "mk-pop-title");
    document.body.append(scrim, pop);
    scrim.addEventListener("click", () => mkPanel(false));
    pop.addEventListener("click", mkPanelClick);
  }
  open = !!open && !!MG.job && !!MK.set;
  if (open === MK.panel) return;
  MK.panel = open; pop.hidden = scrim.hidden = !open;
  if (open) {
    mkFlush();
    mkPanelRender();
    pop.querySelector("#mk-pop-title")?.focus({ preventScroll: true });
    if (mkUnseen()) mkDo([{ op: "seen" }]);   // the results were looked at: the button's ✓ has done its work
  } else { pop.innerHTML = ""; $("#mk-agent")?.focus({ preventScroll: true }); }
  MK.lastTop = ""; mkTop();
}
const mkSplit = (s) => { const i = s.lastIndexOf("|"); return [s.slice(0, i), s.slice(i + 1)]; };
function mkPanelClick(e) {
  const q = (s) => e.target.closest?.(s);
  let b;
  if (q("[data-mk-close]")) { mkPanel(false); return; }
  if ((b = q("[data-mk-go]"))) { mkGo(...mkSplit(b.dataset.mkGo)); return; }
  if ((b = q("[data-mk-page]"))) { mkGo(b.dataset.mkPage, null); return; }
  if (q("[data-mk-how]")) { mkPanel(false); mkHow(); return; }
  if (q("[data-mk-copy]")) { mkCopy(); return; }
  if ((b = q("[data-mk-keep]"))) { const [page, id] = mkSplit(b.dataset.mkKeep); mkDo([{ op: "keep", page, line: Number(id) }]); return; }
  if (q("[data-mk-keep-all]")) { mkDo([{ op: "keep_all" }]); return; }
  if ((b = q("[data-mk-again2]"))) { const [page, id] = mkSplit(b.dataset.mkAgain2); mkDo([{ op: "set", page, line: Number(id), note: "" }]).then(() => mkGo(page, id, true)); return; }
  if ((b = q("[data-mk-remove2]"))) { const [page, id] = mkSplit(b.dataset.mkRemove2); mkDo([{ op: "remove", page, line: Number(id) }]); return; }
  if ((b = q("[data-mk-undo2]"))) { mkUndo(...mkSplit(b.dataset.mkUndo2)); return; }
  if (q("[data-mk-clear]")) { mkDo([{ op: "clear_finished" }]); }
}
async function mkCopy() {
  const text = mkT("request", { id: MG.job.id });
  try { await navigator.clipboard.writeText(text); toast(tLater(mkT, "copied"), false, 5000); }
  catch (e) {
    const code = $("#mk-req"), sel = getSelection();
    if (code && sel) { const r = document.createRange(); r.selectNodeContents(code); sel.removeAllRanges(); sel.addRange(r); }
    toast(tLater(mkT, "copyFail"), true, 6000);
  }
}
// "Agent connection": the place where an agent is connected (the cloud: the agent box; the local app: Settings)
function mkHow() {
  if (typeof window.agentConnectOpen === "function") { window.agentConnectOpen(); return; }
  const b = $("#agent-btn");
  if (b && !b.hidden) b.click(); else if (typeof settingsOpen === "function") settingsOpen();
}
/** Go to a line: ✎ Edit mode at its page (Edit mode's own question first when this page has changes not applied), the
 * line chosen (its box and its row in sight; a phone: its card), the row marked for a moment (note = its comment box). */
function mkGo(page, id, note = false) {
  if (!MG.job) return;
  const i = MG.job.pages.findIndex((p) => p.name === page); if (i < 0) return;
  const ed = typeof ED !== "undefined" && ED.open;
  if (i !== MG.page) {
    if (!mgLeave(() => mkGo(page, id, note))) return;
    MG.page = i;
  }
  if (matchMedia("(max-width: 520px)").matches || id == null) mkPanel(false);
  mgRender();
  if (!ed && typeof edOpen === "function") edOpen({ keepFocus: true });
  if (id == null) { if (!ed) window.mgToViewer?.(); return; }
  if (typeof edPick === "function") edPick(Number(id), { open: true });
  const row = lnRows().find((r) => r.dataset.u === String(id)); if (!row) return;
  row.classList.remove("mk-flash"); void row.offsetWidth; row.classList.add("mk-flash");
  if (typeof edPhone === "function" && edPhone()) return;   // (a phone: the line's card has it)
  const ta = note ? row.querySelector("textarea[data-mknote]") : null;
  if (ta) ta.focus({ preventScroll: true }); else lnFocusRow(row);
}
async function mkUndo(page, id) {
  if (MK.undoing) return;   // (a double click: one undo)
  MK.undoing = true;
  try { await mkUndoRun(page, id); } finally { MK.undoing = false; }
}
async function mkUndoRun(page, id) {
  const store = mkStore(), pid = MK.id;
  const run = (force) => store.undoLine(pid, page, Number(id), force);
  try {
    try { await run(false); }
    catch (e) {
      if ((e.body?.code || e.code) !== "changed_since") throw e;
      if (!confirm(mkT("undoAsk", { id }))) return;
      await run(true);
    }
    toast(tLater(mkT, "undoDone", { id }), false, 5000);
    if (MG.job?.id === pid) { await mgLoad(); mgOpen(pid, true); mkLoad(pid); }
  } catch (e) {
    if (e.stale) return;
    const code = e.body?.code || e.code;
    // (look_not_kept: the line's own lettering before was too large to keep in the mark; the page's history has it)
    toast(() => (code === "no_undo" || code === "look_not_kept" ? mkT("undoNo") : code === "busy" ? mkT("app.busy") : e.message), true, 8000);
  }
}

// ---------------------------------------------------------------- "Redo with this app"
function mkAppList() {
  // the waiting marks this app can take, by page; a page another doer translates (window.whoOfPage: "agent" / "me") is left out
  const pages = [], other = [];
  for (const p of MG.job?.pages || []) {
    const n = (p.units || []).filter((u) => { const m = mkOf(p.name, u.id); return m && m.state === "waiting" && !m.queued; }).length;
    if (!n) continue;
    const who = typeof window.whoOfPage === "function" ? window.whoOfPage(MG.job.id, p.name) : "app";
    if (who && who !== "app") other.push(p); else pages.push({ p, n });
  }
  return { pages, other, n: pages.reduce((a, x) => a + x.n, 0) };
}
function mkAppAsk() {
  mkWire(); mkFlush();
  const L = mkAppList();
  if (L.other.length) {
    toast(tLater(mkT, "app.who", { p: L.other.map(mkPageNo).join(", ") }), true, 9000);
    try { window.whoChangeAsk?.(MG.job.id, L.other.map((p) => p.name), "app"); } catch (e) { /* (the who map is not there) */ }
  }
  if (!L.n) { if (!L.other.length) toast(tLater(mkT, "app.none"), true); return; }
  if (MG.dirty.size) { toast(tLater(mkT, "app.unsaved", { pages: kpNums(MG.dirty) }), true, 8000); return; }
  let dlg = $("#mk-dlg");
  if (!dlg) {
    dlg = document.createElement("div"); dlg.id = "mk-dlg"; dlg.className = "mk-dlg";
    document.body.appendChild(dlg);
    dlg.addEventListener("click", (e) => { if (e.target === dlg || e.target.closest("[data-mk-cancel]")) mkAppClose(); else if (e.target.closest("[data-mk-app-go]")) mkAppGo(); });
  }
  dlg.innerHTML = `<div class="mk-dlg-box" role="dialog" aria-modal="true" aria-labelledby="mk-dlg-title"><h3 id="mk-dlg-title" tabindex="-1">⚙ ${esc(mkT("appdlg.title"))}</h3>
    <p>${esc(mkTn("appdlg.body", L.n))}</p><div class="mk-callout">${esc(mkT("appdlg.limit"))}</div>
    <div class="mk-acts"><button type="button" class="primary" data-mk-app-go>${esc(mkTn("appdlg.go", L.n))}</button><button type="button" class="ghost" data-mk-cancel>${esc(mkT("cancel"))}</button></div></div>`;
  dlg.hidden = false; MK.dlg = true;
  dlg.querySelector("[data-mk-app-go]").focus({ preventScroll: true });
}
function mkAppClose() { const d = $("#mk-dlg"); if (d) { d.hidden = true; d.innerHTML = ""; } if (MK.dlg) { MK.dlg = false; $("#mk-app")?.focus({ preventScroll: true }); } }
async function mkAppGo() {
  const L = mkAppList(), pid = MK.id, go = $("#mk-dlg [data-mk-app-go]");
  if (!L.n || !pid) { mkAppClose(); return; }
  if (go) go.disabled = true;
  try {
    await MK.chain;
    const r = await mkStore().redoApp(pid, L.pages.map((x) => x.p.name));
    mkAppClose();
    const n = Number(r?.queued) || 0;
    if (n) toast(tLater(mkTn, "app.started", n), false, 6000); else toast(tLater(mkT, "app.none"), true, 6000);
    if (MG.job?.id === pid) { await mkLoad(pid); await mgLoad(); mgOpen(pid, true); }
  } catch (e) {
    mkAppClose();
    if (!e.stale && !e.cancelled) toast(() => ((e.body?.code || e.code) === "busy" ? mkT("app.busy") : e.message), true, 8000);   // (cancelled: the price was not accepted)
  }
}

// ---------------------------------------------------------------- wiring (once)
function mkWire() {
  if (MK.wired) return;
  const box = $("#mg-units"); if (!box) return;
  MK.wired = true;
  box.addEventListener("change", (e) => {
    const tick = e.target.closest?.("input[data-mk]");
    if (tick) {
      const p = mgCur(), id = tick.dataset.mk; if (!p || !MK.set) { tick.checked = false; return; }
      if (tick.checked) { MK.focus = { job: MG.job.id, page: p.name, id, s: 0, e: 0 }; mkDo([{ op: "set", page: p.name, line: Number(id), note: "" }]); }
      else { MK.drafts.delete(mkKey(p.name, id)); MK.focus = null; mkDo([{ op: "clear", page: p.name, line: Number(id) }]); }
      return;
    }
    const ta = e.target.closest?.("textarea[data-mknote]");
    if (ta && mgCur()) mkNoteSave(mgCur().name, ta.dataset.mknote, true);
  });
  box.addEventListener("input", (e) => {
    const ta = e.target.closest?.("textarea[data-mknote]"); if (!ta || !mgCur()) return;
    e.stopPropagation();
    MK.drafts.set(mkKey(mgCur().name, ta.dataset.mknote), ta.value);
    MK.focus = { job: MG.job.id, page: mgCur().name, id: ta.dataset.mknote, s: ta.selectionStart, e: ta.selectionEnd };
    mkNoteSave(mgCur().name, ta.dataset.mknote);
  });
  box.addEventListener("focusin", (e) => { const ta = e.target.closest?.("textarea[data-mknote]"); if (ta && mgCur()) MK.focus = { job: MG.job.id, page: mgCur().name, id: ta.dataset.mknote, s: ta.selectionStart, e: ta.selectionEnd }; });
  box.addEventListener("focusout", (e) => { if (e.target.closest?.("textarea[data-mknote]") && e.target.isConnected) MK.focus = null; });
  // keys typed in a comment are the comment's: the table's own keys (↑ ↓ Enter) do not act on them; Esc goes back to the row
  box.addEventListener("keydown", (e) => {
    const ta = e.target.closest?.("textarea[data-mknote]");
    if (ta && e.key !== "Escape") { e.stopPropagation(); return; }
    const pk = e.target.closest?.("[data-mk-peek]");
    if (pk && (e.key === " " || e.key === "Enter")) { e.preventDefault(); e.stopPropagation(); if (!e.repeat) mkPeek(pk.dataset.mkPeek); }
  }, true);
  box.addEventListener("keyup", (e) => { if (e.target.closest?.("[data-mk-peek]") && (e.key === " " || e.key === "Enter")) { e.preventDefault(); mkPeek(null); } });
  box.addEventListener("pointerdown", (e) => { const pk = e.target.closest?.("[data-mk-peek]"); if (pk && e.button === 0) { try { pk.setPointerCapture(e.pointerId); } catch (err) { /* no capture */ } mkPeek(pk.dataset.mkPeek); } });
  for (const ev of ["pointerup", "pointercancel", "lostpointercapture"]) box.addEventListener(ev, (e) => { if ((MK.peekEl || MK.peekCard) && e.target.closest?.("[data-mk-peek]")) mkPeek(null); });
  box.addEventListener("focusout", (e) => { if ((MK.peekEl || MK.peekCard) && e.target.closest?.("[data-mk-peek]")) mkPeek(null); });
  box.addEventListener("click", (e) => {
    const p = mgCur(); if (!p) return;
    let b;
    if ((b = e.target.closest?.("[data-mk-again]"))) { const id = b.dataset.mkAgain; MK.focus = { job: MG.job.id, page: p.name, id, s: 0, e: 0 }; mkDo([{ op: "set", page: p.name, line: Number(id), note: "" }]); }
    else if ((b = e.target.closest?.("[data-mk-remove]"))) mkDo([{ op: "remove", page: p.name, line: Number(b.dataset.mkRemove) }]);
    else if ((b = e.target.closest?.("[data-mk-undo]"))) mkUndo(p.name, b.dataset.mkUndo);
  });
  // the page comment sits above the table
  document.addEventListener("input", (e) => {
    const ta = e.target.closest?.("textarea[data-mkpage]"); if (!ta || !mgCur()) return;
    MK.drafts.set(mkKey(mgCur().name, "page"), ta.value); mkNoteSave(mgCur().name, "page");
  });
  document.addEventListener("change", (e) => { if (e.target.closest?.("textarea[data-mkpage]") && mgCur()) mkNoteSave(mgCur().name, "page", true); });
  document.addEventListener("keydown", (e) => {
    if (e.key !== "Escape") return;
    if (MK.dlg) { e.preventDefault(); e.stopPropagation(); mkAppClose(); }
    else if (MK.panel && !e.defaultPrevented) { e.preventDefault(); mkPanel(false); }
  });
  window.addEventListener("pagehide", mkFlush);
  // the buttons belong to ✎ Edit mode of the open project: they go when it closes or the project's view goes
  const v = $("#mg-viewer");
  if (v) new MutationObserver(() => {
    const on = !v.hidden && v.classList.contains("ed-open"); if (on === MK.edOn) return;
    MK.edOn = on; MK.lastTop = ""; if (!on && MK.panel) mkPanel(false); mkTop();
  }).observe(v, { attributes: true, attributeFilter: ["hidden", "class"] });
  try { window.AgentPresence?.on(() => { MK.lastTop = ""; mkTop(); if (MK.panel) mkPanelRender(); }); } catch (e) { /* no presence: the dot stays grey */ }
}
if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", mkWire); else mkWire();

// ---------------------------------------------------------------- for the agent's side of this tab (the cloud)
/** window.marks.agentChanged(page, lineIds, {projectId, before, after}): an agent task of this tab changed these lines;
    their marks are done (the cloud: the store of this browser keeps them; the local app's server does it itself). */
window.marks = {
  async agentChanged(page, lineIds, opts = {}) {
    const id = opts.projectId || MG.job?.id, store = mkStore();
    if (!id || typeof store.agentChanged !== "function") return [];
    try {
      const done = await store.agentChanged(id, page, lineIds, opts);
      if (done?.length && id === MK.id) mkLoad(id);
      return done || [];
    } catch (e) { return []; }
  },
  count: () => mkCount(),
};
;
// /static/marks_cloud.js
// SPDX-License-Identifier: AGPL-3.0-only
// Marked lines on the hosted service: the store behind web/marks.js (window.markStore) when the page runs in the cloud.
//
// The whole set of a project (the ticks, the comments, the answers; the shape of transapp/marks.py) is ONE object,
// ch/<user>/<project>/marks/marks.<rev>.json.enc. This tab writes it and reads it, nobody else: the JSON is padded with
// blanks to whole 4 KiB steps, sealed here under the project key with that path as its name, the set's rev in it
// (docs/CRYPTO_FORMAT.md §8), and moved straight to and from the store through short-lived links
// (GET | POST /api/projects/{id}/marks/links, deploy/worker/src/marks.js). The service sees that a project has such an
// object, its size in 4 KiB steps and when it is written; never a page, a line, a comment or an answer. The GPU job
// never opens it (deploy/r2sync.py BROWSER_DIRS).
//
// What this file does, in the order of a change:
//   * a change is applied to the set in memory at once (the page shows it) and goes into a short journal;
//   * a write = read the stored set, put the journal's changes on it, seal, upload. One write at a time per project, in
//     this tab (a chain) and across the tabs of this browser (Web Locks); at least 1.2 s between the starts of two
//     writes, so quick ticks share one upload (the links are counted like the drawing's: RATE_DRAW);
//   * every written set names its own write and the last writes before it (`w`, `ws`). A set read later that does not
//     know one of this tab's writes was made from an older copy (another device wrote at the same moment): that
//     write's changes are put on it again. Nothing a person ticked or wrote is lost silently;
//   * `rev` grows with every write (never below the clock's seconds) and is bound into the seal: the object's path,
//     the name it is sealed with, carries it, and the Worker names the rev of the newest set with its link. A set is
//     opened with the name of that rev and refused when it does not open so or holds another rev (code "unsafe").
//     The highest rev this browser opened is kept beside the key (keys.js keyRevCheck, wiped with it): any lower one
//     is an old copy served again and is refused too, as the detail's (the marks in memory stay). Two devices writing
//     at the same moment leave two objects: the Worker serves the newest (and an upload link only above it, else
//     marks_moved: this tab reads again and writes on it), and the other tab's journal puts its change on it;
//   * other tabs of this browser hear of a write through BroadcastChannel("willtoon-marks") (the project id and the
//     rev, nothing else).
//
// "Redo with this app" here = what the page's own "translate this line again" is, for all pages at once: ONE sealed edit
// task {edits: [{page, units: [{id, retranslate: true, hint, was}]}], what: "edit"} (cloud.js cloudTask; the comment
// travels inside the sealed task and is stored nowhere), its whole price asked once before anything is sent or marked.
// A service that takes one page's lines per task (no features.edits_full) gets {page, units} per page, one after the
// other: the first now, each next one when the project is idle again (settle). When a task has ended, each of its lines
// is compared with what it read before: changed = done by this app, the same = answered ("same"), a failed task or a
// page whose lines did not come (the detail's lines_failed: not charged) = the mark waits again. A tab that is closed
// meanwhile leaves the marks saying "this app is redoing it": the next tab that reads them (three minutes later at the
// earliest) settles them from what the lines read then.
//
// An agent's change (web/agent_backend.js -> window.marks.agentChanged) is settled the same way: the edit task is
// only queued when the tool answers, so the mark is done when the task has ended and the line really changed.
//
// Loaded as a classic script after marks.js; cloud.js cloudStart sets window.markStore = window.marksCloudStore and
// cloudWipe calls window.marksCloudWipe. The page's functions (api, postJSON, cloudJob, cloudTask, storeFetch, putFile,
// keyCk, keyRevCheck, mgActive, MG, KEYS, CLOUD, WTCrypto) are globals of its classic scripts, looked up when used.
"use strict";
(() => {
  const STEP = 4096;
  /** The set's path in the project folder = the name its seal binds: its rev in it (deploy/worker/src/marks.js). */
  const nameOf = (rev) => `marks/marks.${rev}.json.enc`;
  const revOk = (rev) => Number.isSafeInteger(rev) && rev >= 1;
  const NOTE_MAX = 500, REPLY_MAX = 1000, TR_MAX = 2000, MARKS_MAX = 3000, FINISHED_MAX = 500, FINISHED_AGE = 30 * 86400,
    OPS_MAX = 600, IOU_MIN = 0.5, LINE_MAX = 100000;
  // one line's own lettering (`look`) kept whole in was / got (compact JSON, UTF-8); a larger one only as its
  // fingerprint (the whole set is one sealed object of at most LIMIT_MARKS_KB, so less is kept here than locally)
  const LOOK_KEEP = 8 * 1024;
  const STATES = ["waiting", "done", "answered"], DOERS = ["agent", "app"], APP_CODES = ["same", "kept", "no_source", "failed"];
  const USER_OPS = ["set", "clear", "page_note", "remove", "clear_finished", "seen", "keep", "keep_all", "left_ok", "left_ok_undo"], AGENT_OPS = ["reply"];
  const OK_MAX = 60;   // "Not a miss" leftover spots kept a page, the newest (transapp/marks.py OK_MAX; web/missed.js)
  const WRITE_GAP = 1200;        // ms between the starts of two writes of one project
  const FIRST_WAIT = 40;         // ms a first change waits for the ones made in the same breath (a whole page ticked)
  const RETRY_MS = [2000, 6000, 15000];
  const LOG_AGE = 600;           // seconds a change of this tab is put back on a set that does not know it
  const LOG_MAX = 400;
  const LOCK_WAIT = 12000;       // ms to wait for another tab's write before going on without the lock
  const QUEUED_HEAL = 180;       // seconds before a tab that did not send a redo settles its marks
  const TASK_WAIT = 120000;      // ms after which a sent task that never showed as running is taken as ended
  const WATCH_MS = 3000, WATCH_HIDDEN_MS = 10000, SEND_AGAIN_MS = 15000, SEND_TRIES = 8;
  // one many-page edit (deploy/pipeline.py MANY_PAGES, MANY_UNITS; a sealed task's 1 MiB, crypto.js TASK_MAX, with room
  // for its other fields)
  const TASK_PAGES = 500, TASK_LINES = 500, TASK_BYTES = 1000000;
  const LOST_MS = 600000;        // ms a task whose answer was lost may still be sent (its marks then wait again)
  const ZWJ = String.fromCharCode(0x200d), ZWNJ = String.fromCharCode(0x200c);
  const MC = { p: new Map(), chan: null, watch: null };

  // ---------------------------------------------------------------- small things
  const enc = encodeURIComponent;
  const nowS = () => Date.now() / 1000;
  const clone = (o) => JSON.parse(JSON.stringify(o));
  const own = (o, k) => (o && Object.prototype.hasOwnProperty.call(o, k) ? o[k] : undefined);
  // JSON with the keys of every object in order: one text for one value, whatever order its keys came in
  function canon(v) {
    if (Array.isArray(v)) return "[" + v.map(canon).join(",") + "]";
    if (v && typeof v === "object") return "{" + Object.keys(v).sort().map((k) => JSON.stringify(k) + ":" + canon(v[k])).join(",") + "}";
    return JSON.stringify(v ?? null);
  }
  const sameFields = (a, b) => canon(a || {}) === canon(b || {});
  // a fingerprint of a text (two 32-bit FNV-style hashes of its UTF-8): enough to see that a look changed, nothing more
  function fingerprint(bytes) {
    let h1 = 0x811c9dc5, h2 = 0x5bd1e995;
    for (const x of bytes) { h1 = Math.imul(h1 ^ x, 0x01000193) >>> 0; h2 = Math.imul(h2 ^ x, 0x5bd1e995) >>> 0; h2 = (h2 ^ (h2 >>> 13)) >>> 0; }
    return h1.toString(16).padStart(8, "0") + h2.toString(16).padStart(8, "0");
  }
  /** true: a look kept whole, false: only its fingerprint {sha, n}, null: no look. */
  function lookKept(l) {
    if (!l || typeof l !== "object" || Array.isArray(l)) return null;
    const ks = Object.keys(l);
    return !(ks.length === 2 && typeof l.sha === "string" && Number.isInteger(l.n));
  }
  /** A line's own lettering as a mark keeps it: a copy of the stored record (any form), or the fingerprint of a larger one. */
  function lookCopy(l) {
    const k = lookKept(l);
    if (k === null) return null;
    if (k === false) return { sha: l.sha, n: l.n };
    const s = canon(l), b = new TextEncoder().encode(s);
    return b.length > LOOK_KEEP ? { sha: fingerprint(b), n: b.length } : JSON.parse(s);
  }
  /** What the edit task's unit carries to put a look back (the hosted edit's `look`): null = none (removed),
   * {restore: {by, t, off?, spec}} / {restore: {by, t, default: true}} = the look exactly as the detail gave it, its
   * maker, time and move kept (the core re-checks it: line_looks.restore). A stale look (made for another
   * text, so not drawn) goes back as none: the line is lettered the same. A look without its maker and time (an older
   * detail) goes back as before: "app" / {spec}. An SVG look (the detail has no SVG text) cannot be sent back. */
  function lookBack(l) {
    if (!l) return null;
    if (l.state === "stale") return null;
    const who = typeof l.by === "string" && Number.isInteger(l.t) ? { by: l.by, t: l.t } : null;
    if (l.default === true) return who ? { restore: { ...who, default: true } } : "app";
    if (l.spec && typeof l.spec === "object" && !Array.isArray(l.spec)) {
      const spec = JSON.parse(JSON.stringify(l.spec));
      if (!who) return { spec };
      const off = Array.isArray(l.off) && l.off.length === 2 && l.off.every(Number.isInteger) && (l.off[0] || l.off[1]) ? { off: [l.off[0], l.off[1]] } : {};
      return { restore: { ...who, ...off, spec } };
    }
    return undefined;
  }
  function mkErr(code, msg, status = 400) { const e = new Error(msg); e.code = code; e.status = status; return e; }
  const live = (epoch) => { if (CLOUD.epoch !== epoch) throw staleErr(); };
  function rid() {
    const b = crypto.getRandomValues(new Uint8Array(9));
    return Array.from(b, (x) => (x % 36).toString(36)).join("");
  }
  const WID = /^[a-z0-9]{6,24}$/;

  // ---------------------------------------------------------------- the set (transapp/marks.py, the same rules)
  function checkPage(page) {
    if (typeof page !== "string" || !page || page.length > 200 || page.startsWith(".") || /[\/\\\0]/.test(page) || page === "__proto__")
      throw mkErr("no_page", "no such page in this project", 404);
    return page;
  }
  function lineKey(line) {
    const ok = typeof line === "number" ? Number.isInteger(line) : typeof line === "string" && /^(0|[1-9][0-9]{0,5})$/.test(line);
    const n = ok ? Number(line) : -1;
    if (!(n >= 0 && n <= LINE_MAX)) throw mkErr("bad_input", "line: a whole number");
    return String(n);
  }
  /** Plain text as stored: NFC, line ends as one "\n", every other control and format character removed (the two
   * joiners stay: Korean and emoji sequences need them), outer blanks cut. Longer than `most` is refused, not cut. */
  function cleanText(text, most, what = "note") {
    if (text === null || text === undefined) return "";
    if (typeof text !== "string") throw mkErr("bad_input", `${what}: text`);
    if (text.length > most * 8) throw mkErr("too_long", `${what}: at most ${most} characters`);
    let s = text.replace(/\r\n?/g, "\n").replace(/\t/g, " ").normalize("NFC");
    s = s.replace(/[\p{Cc}\p{Cf}\p{Cs}\p{Co}\p{Cn}]/gu, (c) => (c === "\n" || c === ZWJ || c === ZWNJ ? c : ""));
    s = s.split("\n").map((x) => x.trimEnd()).join("\n").trim();
    if ([...s].length > most) throw mkErr("too_long", `${what}: at most ${most} characters`);
    return s;
  }
  /** A comment as it goes to this app's translator with a line (the edit's `hint`): on one line; "" for nothing. */
  const cleanHint = (text) => cleanText(text, NOTE_MAX, "hint").split(/\s+/).filter(Boolean).join(" ");
  const num = (v) => typeof v === "number" && Number.isFinite(v) && v >= 0 && v < 1e12;
  function box(v) {
    if (!Array.isArray(v) || v.length !== 4) return null;
    const out = [];
    for (const x of v) { if (typeof x !== "number" || !Number.isFinite(x) || Math.abs(x) > 1e7) return null; out.push(Math.round(x)); }
    return out[0] < out[2] && out[1] < out[3] ? out : null;
  }
  function iou(a, b) {
    a = box(a); b = box(b);
    if (!a || !b) return 0;
    const w = Math.min(a[2], b[2]) - Math.max(a[0], b[0]), h = Math.min(a[3], b[3]) - Math.max(a[1], b[1]);
    if (w <= 0 || h <= 0) return 0;
    const inter = w * h;
    return inter / ((a[2] - a[0]) * (a[3] - a[1]) + (b[2] - b[0]) * (b[3] - b[1]) - inter);
  }
  /** The fields of a line that an edit can set, as kept in a mark (`was` / `got`): what "Undo this change" puts back
   * and compares. From a line of the opened project (its `keep` is always there) or from a stored mark. */
  function lineFields(u) {
    const e = u && typeof u === "object" ? u : {};
    const out = { tr: String(e.tr ?? "").slice(0, TR_MAX) };
    if (typeof e.keep === "boolean") out.keep = e.keep;
    if (typeof e.scale === "number" && Number.isFinite(e.scale) && e.scale) out.scale = Math.round(e.scale * 100) / 100;
    if (typeof e.font === "string" && e.font) out.font = e.font.slice(0, 80);
    if (e.dir === "v" || e.dir === "h") out.dir = e.dir;
    const b = box(e.box);
    if (b) { out.box = b; if (Number.isInteger(e.px) && e.px >= 9 && e.px <= 400) out.px = e.px; }
    const lk = lookCopy(e.look);
    if (lk) out.look = lk;
    return out;
  }
  const fieldsOk = (v) => !!v && typeof v === "object" && !Array.isArray(v) && sameFields(lineFields(v), v);
  function cleanMark(m) {
    if (!m || typeof m !== "object" || Array.isArray(m) || !STATES.includes(m.state) || !num(m.t)) return null;
    const out = { state: m.state, t: m.t, seq: num(m.seq) ? Math.floor(m.seq) : 0 };
    try {
      out.note = cleanText(m.note, NOTE_MAX);
      if (m.reply) out.reply = cleanText(m.reply, REPLY_MAX, "reply");
    } catch (e) { return null; }
    const at = box(m.at);
    if (at) out.at = at;
    if ("reply" in out && num(m.reply_t)) out.reply_t = m.reply_t;
    if (APP_CODES.includes(m.code)) out.code = m.code;
    if (DOERS.includes(m.by)) out.by = m.by;
    if (out.state === "waiting") {
      if (m.queued === "app") {
        out.queued = "app";
        if (fieldsOk(m.was)) out.was = lineFields(m.was);
        if (num(m.qt)) out.qt = m.qt;   // (the cloud only: when this app took the mark)
      }
      return out;
    }
    if (num(m.done_t)) out.done_t = m.done_t;
    for (const k of ["was", "got"]) if (fieldsOk(m[k])) out[k] = lineFields(m[k]);
    for (const k of ["seen", "kept", "undone"]) if (m[k] === true) out[k] = true;
    return out;
  }
  const emptySet = () => ({ v: 1, rev: 0, seq: 0, pages: {}, ws: [] });
  /** The set as it may be used: anything that is not a well-formed mark is left out (never an error). */
  function clean(data) {
    const out = emptySet();
    if (!data || typeof data !== "object" || Array.isArray(data) || data.v !== 1 || !data.pages || typeof data.pages !== "object" || Array.isArray(data.pages)) return out;
    out.rev = num(data.rev) ? Math.floor(data.rev) : 0;
    let top = num(data.seq) ? Math.floor(data.seq) : 0, n = 0;
    for (const [page, pd] of Object.entries(data.pages)) {
      try { checkPage(page); } catch (e) { continue; }
      if (!pd || typeof pd !== "object" || Array.isArray(pd)) continue;
      const entry = { lines: {} };
      let note = "";
      try { note = cleanText(pd.note, NOTE_MAX); } catch (e) { note = ""; }
      if (note) entry.note = note;
      const ok = Array.isArray(pd.ok) ? pd.ok.map(box).filter(Boolean).slice(-OK_MAX) : [];
      if (ok.length) entry.ok = ok;
      for (const [k0, m0] of Object.entries(pd.lines && typeof pd.lines === "object" && !Array.isArray(pd.lines) ? pd.lines : {})) {
        let k;
        try { k = lineKey(k0); } catch (e) { continue; }
        const m = cleanMark(m0);
        if (!m || n >= MARKS_MAX) continue;
        entry.lines[k] = m; top = Math.max(top, m.seq); n++;
      }
      if (Object.keys(entry.lines).length || entry.note || entry.ok) out.pages[page] = entry;
    }
    out.seq = top;
    if (typeof data.w === "string" && WID.test(data.w)) out.w = data.w;
    out.ws = Array.isArray(data.ws) ? data.ws.filter((x) => typeof x === "string" && WID.test(x)).slice(-12) : [];
    return out;
  }
  const count = (data, state = "waiting") => Object.values(data.pages).reduce((a, pd) => a + Object.values(pd.lines).filter((m) => m.state === state).length, 0);
  const finishedTime = (m) => m.done_t || m.reply_t || m.t;
  const tidy = (data) => { for (const [p, pd] of Object.entries(data.pages)) if (!Object.keys(pd.lines).length && !pd.note && !pd.ok?.length) delete data.pages[p]; };
  /** Finished records older than FINISHED_AGE, or beyond FINISHED_MAX (the oldest first), go; pages left empty go. */
  function trim(data, now) {
    const fin = [];
    for (const [page, pd] of Object.entries(data.pages)) for (const [k, m] of Object.entries(pd.lines)) if (m.state !== "waiting") fin.push([finishedTime(m), page, k]);
    fin.sort((a, b) => a[0] - b[0]);
    const old = fin.filter((x) => now - x[0] > FINISHED_AGE), rest = fin.filter((x) => now - x[0] <= FINISHED_AGE);
    for (const [, page, k] of [...old, ...rest.slice(0, Math.max(0, rest.length - FINISHED_MAX))]) delete data.pages[page].lines[k];
    tidy(data);
  }
  const pageOf = (data, page, make = false) => {
    let pd = own(data.pages, page);
    if (!pd && make) pd = data.pages[page] = { lines: {} };
    return pd || null;
  };
  const markOf = (data, page, k) => own(pageOf(data, page)?.lines, k) || null;
  const nextSeq = (data) => (data.seq += 1);

  /** The person's (or, for `reply`, the agent's) changes on a set, as marks.py apply. lines(page) -> {key: {bbox}} of
   * the page as the opened project reads it, or null when it has no such page. Throws mkErr; the caller applies it to
   * a copy, so a refused list changes nothing. */
  function applyOps(data, ops, who, lines, now) {
    if (!Array.isArray(ops) || !ops.length || ops.length > OPS_MAX) throw mkErr("bad_input", `ops: a list of 1 to ${OPS_MAX} changes`);
    const allowed = who === "agent" ? AGENT_OPS : USER_OPS, known = new Map();
    const pageLines = (page) => {
      if (!known.has(page)) known.set(page, lines ? lines(page) : null);
      if (known.get(page) === null) throw mkErr("no_page", "no such page in this project", 404);
      return known.get(page);
    };
    for (const op of ops) {
      if (!op || typeof op !== "object" || Array.isArray(op) || typeof op.op !== "string") throw mkErr("bad_input", "ops: objects with an op");
      const name = op.op;
      if (!USER_OPS.includes(name) && !AGENT_OPS.includes(name)) throw mkErr("bad_input", "unknown op");
      if (!allowed.includes(name))
        throw mkErr("not_allowed", who === "agent" ? "marks are made and removed by the person only; an agent answers with reply" : "reply is the agent's answer", 403);
      const page = "page" in op ? checkPage(op.page) : null, k = "line" in op ? lineKey(op.line) : null;
      if (["set", "clear", "remove", "keep", "reply"].includes(name) && (page === null || k === null)) throw mkErr("bad_input", `${name}: page and line`);
      if (name === "set") {
        const cur = own(pageLines(page), k);
        if (!cur) throw mkErr("no_line", `no line ${k} on this page`, 404);
        const m = markOf(data, page, k), note = "note" in op ? cleanText(op.note, NOTE_MAX) : null;
        if (m && m.state === "waiting") {
          if (note !== null && note !== m.note) { m.note = note; m.seq = nextSeq(data); }
          continue;
        }
        if (count(data) >= MARKS_MAX) throw mkErr("too_many", `at most ${MARKS_MAX} marked lines in a project`, 409);
        const fresh = { state: "waiting", note: note || "", t: now, seq: nextSeq(data) };
        if (box(cur.bbox)) fresh.at = box(cur.bbox);
        pageOf(data, page, true).lines[k] = fresh;
      } else if (name === "clear") {
        const m = markOf(data, page, k);
        if (m && m.state === "waiting") delete data.pages[page].lines[k];
      } else if (name === "page_note") {
        if (page === null) throw mkErr("bad_input", "page_note: page");
        const note = cleanText(op.note, NOTE_MAX);
        if (note) { pageLines(page); pageOf(data, page, true).note = note; }
        else if (pageOf(data, page)) delete data.pages[page].note;
      } else if (name === "remove") {
        const m = markOf(data, page, k);
        if (m && m.state !== "waiting") delete data.pages[page].lines[k];
      } else if (name === "clear_finished") {
        for (const [p, pd] of Object.entries(data.pages))
          if (page === null || p === page) for (const [x, m] of Object.entries(pd.lines)) if (m.state !== "waiting") delete pd.lines[x];
      } else if (name === "seen" || name === "keep_all") {
        for (const pd of Object.values(data.pages)) for (const m of Object.values(pd.lines)) {
          if (m.state === "waiting") continue;
          m.seen = true;
          if (name === "keep_all" && m.state === "done") m.kept = true;
        }
      } else if (name === "left_ok") {
        const b = box(op.box);
        if (page === null || !b) throw mkErr("bad_input", "left_ok: page and box (four numbers, x0 < x1, y0 < y1)");
        pageLines(page);
        const pd = pageOf(data, page, true), ok = pd.ok || [];
        if (!ok.some((x) => iou(b, x) >= IOU_MIN)) pd.ok = [...ok, b].slice(-OK_MAX);
      } else if (name === "left_ok_undo") {   // its Undo: the kept boxes overlapping it go (transapp/marks.py)
        const b = box(op.box);
        if (page === null || !b) throw mkErr("bad_input", "left_ok_undo: page and box (four numbers, x0 < x1, y0 < y1)");
        const pd = data.pages[page];
        if (pd?.ok?.length) { const rest = pd.ok.filter((x) => iou(b, x) < IOU_MIN); if (rest.length) pd.ok = rest; else delete pd.ok; }
      } else if (name === "keep") {
        const m = markOf(data, page, k);
        if (m && m.state !== "waiting") m.seen = m.kept = true;
      } else if (name === "reply") {
        const text = cleanText(op.text, REPLY_MAX, "text");
        if (!text) throw mkErr("bad_input", "text: the answer, 1 to 1000 characters");
        const m = markOf(data, page, k);
        if (!m) throw mkErr("not_found", `line ${k} of page ${page} is not marked`, 404);
        m.reply = text; m.reply_t = now; m.seq = nextSeq(data);
        delete m.code;
        if (m.state === "waiting") { m.state = "answered"; m.by = "agent"; delete m.queued; delete m.was; delete m.qt; }
        delete m.seen;
      }
    }
    tidy(data);
  }
  function finish(m, by, now, was, got) {
    m.state = "done"; m.by = by; m.done_t = now;
    for (const k of ["queued", "qt", "seen", "kept", "undone", "code"]) delete m[k];
    if (by === "app") { delete m.reply; delete m.reply_t; }
    if (was) m.was = was; else delete m.was;
    if (got) m.got = got; else delete m.got;
  }
  /** `by` changed these lines of one page (before / after: {key: fields}): marks.py changed. -> the keys done now.
   * A line that is done already keeps its first `was` while only the doer changed it; changed by the person since (it
   * reads otherwise than the doer left it), its `was` is what the person made of it: "Undo this change" goes back there.
   * (Two of the doer's changes settled at the same moment: the first one's `got` is already the line as it is now.) */
  function changedSet(data, page, keys, by, before, after, now) {
    const pd = pageOf(data, page), out = [];
    if (!pd) return out;
    for (const k of keys) {
      const m = own(pd.lines, k);
      if (!m) continue;
      let was = own(before, k) || null;
      const got = own(after, k) || null;
      if (was && got && sameFields(was, got)) continue;
      if (m.state === "done" && !m.undone && m.was && (!was || !m.got || m.done_t === now || sameFields(was, m.got))) was = m.was;
      else if (m.state === "waiting" && m.queued === "app" && m.was && !was) was = m.was;
      finish(m, by, now, was, got);
      m.seq = nextSeq(data);
      out.push(k);
    }
    return out;
  }
  /** "Redo with this app" took these waiting marks of one page (fields: {key: the line's fields now}). */
  function queueApp(data, page, keys, fields, now) {
    const pd = pageOf(data, page), out = [];
    if (!pd) return out;
    for (const k of keys) {
      const m = own(pd.lines, k);
      if (!m || m.state !== "waiting" || m.queued) continue;
      m.queued = "app"; m.was = own(fields, k) || lineFields(null); m.qt = now; m.seq = nextSeq(data);
      out.push(k);
    }
    return out;
  }
  /** This app's answer to the marks it took: results {key: "changed" | one of APP_CODES}; marks.py app_result. */
  function appResult(data, page, results, after, now) {
    const pd = pageOf(data, page), out = [];
    if (!pd) return out;
    for (const [k, res] of Object.entries(results)) {
      const m = own(pd.lines, k);
      if (!m || m.state !== "waiting" || m.queued !== "app") continue;
      if (res === "changed") finish(m, "app", now, m.was || null, own(after, k) || null);
      else if (APP_CODES.includes(res) && res !== "failed") {
        m.state = "answered"; m.by = "app"; m.code = res; m.reply_t = now;
        for (const x of ["queued", "qt", "was", "seen", "reply"]) delete m[x];
      } else { delete m.queued; delete m.was; delete m.qt; }
      m.seq = nextSeq(data);
      out.push(k);
    }
    return out;
  }
  function undoneSet(data, page, k) {
    const m = markOf(data, page, k);
    if (!m || m.state !== "done") return false;
    m.undone = true; m.seen = true; m.seq = nextSeq(data);
    delete m.kept;
    return true;
  }
  /** ... and it was not undone after all: the task was refused, the line as it was. */
  function undoneNot(data, page, k) {
    const m = markOf(data, page, k);
    if (!m || !m.undone) return;
    delete m.undone;
    m.seq = nextSeq(data);
  }
  /** The identity guard, when the marks are read beside the opened project: a mark whose page or line is gone, or
   * whose line's box no longer overlaps the box it was ticked at, is dropped. A mark that says "this app is redoing
   * it" while nobody watches that redo (info.active: the project is at work; info.mine: this tab sent it) and the
   * line does not wait for the translator is settled from what the line reads: changed = done by this app, else it
   * waits again. */
  function guardSet(data, lines, info, now) {
    for (const [page, pd] of Object.entries(data.pages)) {
      const cur = lines(page);
      if (cur === null) { delete data.pages[page]; continue; }
      for (const [k, m] of Object.entries(pd.lines)) {
        const u = own(cur, k);
        if (!u || (m.at && iou(m.at, u.bbox) < IOU_MIN)) { delete pd.lines[k]; continue; }
        if (m.queued !== "app" || info.active || info.mine(page, k) || u.pending || now - (m.qt || 0) < QUEUED_HEAL) continue;
        if (m.was && !sameFields(u.f, m.was)) finish(m, "app", now, m.was, u.f);
        else { delete m.queued; delete m.was; delete m.qt; }
        m.seq = nextSeq(data);
      }
    }
    tidy(data);
  }

  // ---------------------------------------------------------------- the opened project
  /** lines(page) -> {key: {bbox, pending, src, stray, keep, f: the line's fields}} | null, from an opened project. */
  function linesOf(job) {
    const cache = new Map();
    return (page) => {
      if (cache.has(page)) return cache.get(page);
      const p = (job?.pages || []).find((x) => x && x.name === page);
      let out = null;
      if (p && Array.isArray(p.units)) {
        out = {};
        for (const u of p.units) {
          let k;
          try { k = lineKey(u?.id); } catch (e) { continue; }
          out[k] = { bbox: u.bbox, pending: !!u.pending, src: typeof u.src === "string" ? u.src : "", stray: !!u.stray, keep: !!u.keep, f: lineFields(u) };
        }
      }
      cache.set(page, out);
      return out;
    };
  }
  const opened = (job) => !!job && !job.lock && Array.isArray(job.pages) && job.pages.length > 0;
  const pageJob = (id) => (typeof MG !== "undefined" && MG.job?.id === id ? MG.job : null);
  const jobFor = async (id) => pageJob(id) || cloudJob(id);
  /** {key: fields} of some lines, from {key: line} / a list of lines / lines(page)'s answer. */
  function fieldsMap(src, keys) {
    const out = {};
    if (!src || typeof src !== "object") return out;
    const get = Array.isArray(src) ? (k) => src.find((u) => u && String(u.id) === k) : (k) => own(src, k);
    for (const k of keys) { const u = get(k); if (u && typeof u === "object") out[k] = u.f && typeof u.f === "object" ? u.f : lineFields(u); }
    return out;
  }

  // ---------------------------------------------------------------- one project's state in this tab
  // mem: the set as this tab knows it (the stored one + its own changes not written yet); log: the journal
  // [{fn(set, now), at, w}] (w = the write that carried it, "" = not written yet); work: what this tab watches
  // (todo: pages of "Redo with this app" not sent yet; curs: tasks sent, [{by, page, keys, before?, rev, upd, at, seen}];
  // by "app", "agent", or "back": an "Undo this change"; asked: the price question that stands open, a promise)
  function S(id) {
    let st = MC.p.get(id);
    if (!st) {
      st = { id, mem: null, log: [], chain: Promise.resolve(), timer: null, flying: null, wroteAt: 0, fails: 0, settling: false,
        work: { todo: [], curs: [], sending: false, tries: 0, notBefore: 0, asked: null } };
      MC.p.set(id, st);
    }
    return st;
  }
  const tell = (st, err) => {
    if (!err && !st.mem) return;
    try { window.mkOnStore?.(st.id, err ? null : clone(st.mem), err || null); } catch (e) { /* the page's own trouble */ }
  };
  function serial(st, fn) {
    const p = st.chain.then(fn, fn), tail = p.catch(() => {});
    st.chain = tail;
    return p;
  }
  /** One write at a time across this browser's tabs. A lock another tab holds too long is not waited for. */
  async function locked(id, fn) {
    const L = typeof navigator !== "undefined" ? navigator.locks : null;
    if (!L || typeof L.request !== "function") return fn();
    const ac = new AbortController(), timer = setTimeout(() => ac.abort(), LOCK_WAIT);
    let ran = false;
    try { return await L.request("willtoon-marks|" + id, { signal: ac.signal }, async () => { ran = true; clearTimeout(timer); return fn(); }); }
    catch (e) { if (ran || e?.name !== "AbortError") throw e; return fn(); }
    finally { clearTimeout(timer); }
  }
  async function ckOf(id, job) {
    const have = KEYS.cks.get(id);
    if (have) return have.ck;
    const j = job || await jobFor(id);
    return (await keyCk(id, j.key || null)).ck;
  }
  const revKey = (id) => "marks|" + id;
  const unsafe = () => mkErr("unsafe", "the stored marked lines are an older copy; they were not loaded", 409);
  /** The rev guard: a stored set older than the newest this browser opened is refused, as the detail's. */
  async function revCheck(id, rev) {
    try { await keyRevCheck(revKey(id), rev); }
    catch (e) { if (e instanceof WTCrypto.CryptError && e.code === "stale") throw unsafe(); throw e; }
  }
  const revKnown = (id) => Number(KEYS.revs?.[revKey(id)] || 0);
  /** The stored set, opened ({} of no marks when the project has no object): the newest one, under the name of the rev
   * the Worker names; one that does not open so, or holds another rev, is refused ("unsafe"). */
  async function readStored(id, epoch, job) {
    const ck = await ckOf(id, job); live(epoch);
    let L, r;
    for (let k = 0; ; k++) {   // (a newer set written meanwhile removes the one named: 404 -> ask for the links again, once)
      L = await api(`/api/projects/${enc(id)}/marks/links`); live(epoch);
      if (!L.get) return emptySet();   // (none yet, or removed with nothing else: marks are lost, nothing else)
      if (!revOk(L.get.rev)) throw unsafe();
      r = await storeFetch(L.get.url);
      if (r.status !== 404 || k >= 1) break;
    }
    const rev = L.get.rev;
    if (!r.ok) throw new Error(t("cloud.fileFail", { status: r.status }));
    const sealed = new Uint8Array(await r.arrayBuffer()); live(epoch);
    let plain;
    try { plain = await WTCrypto.decryptBytes(ck, sealed, { job: id, name: nameOf(rev) }); }
    catch (e) { if (e instanceof WTCrypto.CryptError && e.code === "auth") throw unsafe(); throw e; }   // (sealed for another rev)
    live(epoch);
    let data;
    try { data = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(plain)); } catch (e) { throw new WTCrypto.CryptError("bad_format"); }
    if (!data || typeof data !== "object" || data.v !== 1) throw new WTCrypto.CryptError("bad_format");
    const set = clean(data);
    if (set.rev !== rev) throw unsafe();
    await revCheck(id, set.rev); live(epoch);
    return set;
  }
  async function put(u, bytes, epoch) {   // three tries; the link binds the type and the size
    const blob = new Blob([bytes], { type: "application/octet-stream" });
    for (let k = 0; k < 3; k++) {
      live(epoch);
      try { await putFile(u, blob, () => {}); return; } catch (e) { /* tried again */ }
    }
    throw Object.assign(new Error(t("toast.netFail")), { net: true });
  }
  /** Seal and upload: the JSON padded with blanks to the next whole 4 KiB step, so the size says little. */
  async function writeSet(id, set, epoch, job) {
    const ck = await ckOf(id, job); live(epoch);
    const body = new TextEncoder().encode(JSON.stringify(set));
    const plain = new Uint8Array(Math.max(STEP, Math.ceil(body.length / STEP) * STEP)).fill(32);
    plain.set(body);
    const sealed = await WTCrypto.encryptBytes(ck, plain, { job: id, name: nameOf(set.rev) }); live(epoch);
    let L;
    try { L = await postJSON(`/api/projects/${enc(id)}/marks/links`, { size: sealed.length, rev: set.rev }); }
    catch (e) {
      if (e.body?.code === "marks_too_large") throw mkErr("too_many", "too many marked lines in this project", 413);
      if (e.body?.code === "marks_moved") throw Object.assign(mkErr("moved", "the marked lines were written meanwhile", 409), { moved: true });
      throw e;
    }
    live(epoch);
    await put(L.put, sealed, epoch);
    await revCheck(id, set.rev);
  }
  /** One read (and, when there is something to write, one write) of a project. Inside serial + locked.
   * job: the opened project, when the identity guard is to run. -> st.mem */
  async function cycle(st, epoch, job) {
    const take = st.log.slice();
    const stored = await readStored(st.id, epoch, job);
    const now = nowS();
    // the writes of this tab that the stored set knows are done with; the rest is put on it (again)
    let known = -1;
    take.forEach((e, i) => { if (e.w && stored.ws.includes(e.w)) known = i; });
    let base = clone(stored);
    const kept = [];
    for (const e of take.slice(known + 1)) {
      if (now - e.at > LOG_AGE) continue;
      const next = clone(base);
      try { e.fn(next, now); base = next; kept.push(e); } catch (err) { /* refused on this set (its line is gone): dropped */ }
    }
    if (opened(job)) {
      const mine = new Set();
      for (const c of [...st.work.curs, ...st.work.todo.flatMap((T) => T.items)]) if (c.by === "app") for (const k of c.keys) mine.add(c.page + "|" + k);
      guardSet(base, linesOf(job), { active: mgActive(job.state), mine: (page, k) => mine.has(page + "|" + k) }, now);
    }
    trim(base, now);
    const wrote = JSON.stringify(base.pages) !== JSON.stringify(stored.pages);
    if (!wrote) kept.length = 0;   // (the stored set holds all of it already)
    if (wrote) {
      base.rev = Math.max(stored.rev + 1, revKnown(st.id) + 1, Math.floor(now));
      base.w = rid(); base.ws = [...stored.ws.slice(-11), base.w];
      st.wroteAt = Date.now();
      await writeSet(st.id, base, epoch, job);
      for (const e of kept) e.w = base.w;
      try { MC.chan?.postMessage({ id: st.id, rev: base.rev }); } catch (e) { /* no channel */ }
    }
    live(epoch);
    // changes made while this ran: after the ones written, and on the set in memory again
    const late = st.log.filter((e) => !take.includes(e));
    const mem = clone(base);
    for (const e of late) { try { e.fn(mem, nowS()); } catch (err) { /* dropped at its own write */ } }
    st.log = [...kept, ...late].slice(-LOG_MAX);
    const differs = !st.mem || JSON.stringify(st.mem.pages) !== JSON.stringify(mem.pages) || st.mem.rev !== mem.rev;
    st.mem = mem;
    return { mem, differs };
  }
  /** A cycle; when another tab or device wrote between its read and its upload link (marks_moved), read again (3 tries:
   * nothing of this tab is written or dropped by a cycle that ends so). */
  async function cycles(st, epoch, job) {
    for (let k = 0; ; k++) {
      try { return await cycle(st, epoch, job); } catch (e) { if (!e?.moved || k >= 2) throw e; }
    }
  }
  const run = (st, job) => { const epoch = CLOUD.epoch; return serial(st, () => locked(st.id, () => cycles(st, epoch, job))); };
  const unwritten = (st) => st.log.some((e) => !e.w);
  function schedule(st, wait = 0) {
    if (st.timer) return;
    st.timer = setTimeout(() => { st.timer = null; flush(st); }, Math.max(FIRST_WAIT, st.wroteAt + WRITE_GAP - Date.now(), wait));
  }
  /** Write what waits. Never rejects: a failure is tried again a few times, then the page is told and the unwritten
   * changes are dropped (the page reads the stored set again). */
  function flush(st) {
    const p = run(st, null).then((r) => {
      st.fails = 0;
      if (r.differs) tell(st);
      if (unwritten(st)) schedule(st);
    }, (e) => {
      if (e?.stale) return;
      const again = e?.code !== "too_many" && e?.code !== "unsafe" && !(e instanceof WTCrypto.CryptError) && (e?.moved || e?.net || !e?.status || e.status === 429 || e.status >= 500);
      if (again && st.fails < RETRY_MS.length) { schedule(st, RETRY_MS[st.fails++]); return; }
      st.fails = 0; st.log = st.log.filter((x) => x.w); st.mem = null;
      tell(st, e);
    }).finally(() => { if (st.flying === p) st.flying = null; });
    st.flying = p;
    return p;
  }
  /** Everything of this project written (or given up): before a task is sent, and for the tests. -> written? */
  async function flushNow(st) {
    for (let k = 0; k < 12; k++) {
      if (st.flying) { await st.flying; continue; }
      if (st.timer) { clearTimeout(st.timer); st.timer = null; }
      if (!st.mem) return false;
      if (!unwritten(st)) return true;
      await flush(st);
      if (st.timer) await new Promise((ok) => setTimeout(ok, 300));   // (a retry waits: once more after a moment)
    }
    return !!st.mem && !unwritten(st);
  }
  /** A change of the set: applied in memory at once (a refused one throws and changes nothing), written soon. */
  function mutate(st, fn) {
    if (!st.mem) throw mkErr("not_loaded", t("toast.netFail"), 503);
    const mem = clone(st.mem), now = nowS();
    fn(mem, now);
    tidy(mem);
    if (JSON.stringify(mem.pages) === JSON.stringify(st.mem.pages)) return clone(st.mem);
    st.mem = mem;
    st.log.push({ fn, at: now, w: "" });
    schedule(st);
    return clone(mem);
  }
  async function ready(st, job) {
    if (!st.mem) await run(st, job || null);
    return st;
  }

  // ---------------------------------------------------------------- tasks this tab watches (this app's redo, an agent's edit)
  async function follow(id) {   // the page shows what changed (the open project only; unsaved lines stay in their boxes)
    try {
      if (!pageJob(id)) return;
      await mgLoad();
      if (!pageJob(id)) return;
      if (MG.dirty.size) await mgRefresh(); else await mgOpen(id, true);
    } catch (e) { /* the page catches up at its next poll */ }
  }
  const failAll = (st, items) => st.mem && mutate(st, (set, now) => { for (const it of items) appResult(set, it.page, Object.fromEntries(it.keys.map((k) => [k, "failed"])), null, now); });
  /** The tasks of a redo: [{fields, items: [{by, page, keys}]}]. A service whose GPU job takes every field in the
   * many-page edit (features.edits_full): all pages in one task (one price, one of the day's tasks), more only where a
   * sealed task's limits want it. Each line goes with the text it has now (`was`): a task that came twice finds its lines
   * done, letters nothing and costs nothing. Any other service: one task per page, as before. */
  function redoTasks(items) {
    const some = items.filter((it) => it.keys.length);
    if (APP.info?.features?.edits_full !== true)
      return some.map((it) => ({ fields: { page: it.page, units: it.units }, items: [{ by: "app", page: it.page, keys: it.keys }] }));
    const tasks = [], size = (u) => new TextEncoder().encode(JSON.stringify(u)).length + 1;
    let T = null, room = 0;
    for (const it of some) it.units.forEach((u0, i) => {
      const u = { ...u0, was: it.raw.get(it.keys[i]) ?? "" }, n = size(u);
      let k = T ? T.items.findIndex((x) => x.page === it.page) : -1;
      if (!T || n > room || (k < 0 ? T.items.length >= TASK_PAGES : T.items[k].keys.length >= TASK_LINES)) {
        tasks.push(T = { fields: { edits: [], what: "edit" }, items: [] });
        room = TASK_BYTES; k = -1;
      }
      if (k < 0) {
        T.fields.edits.push({ page: it.page, units: [] });
        k = T.items.push({ by: "app", page: it.page, keys: [] }) - 1;
        room -= 64;   // (the page's own part)
      }
      T.fields.edits[k].units.push(u); T.items[k].keys.push(it.keys[i]);
      room -= n;
    });
    return tasks;
  }
  const movedOn = (job, T) => mgActive(job.state) || Number(job.rev || 0) > T.rev || Number(job.updated || 0) > T.upd;
  const itemsLeft = (W) => W.todo.splice(0).flatMap((T) => T.items);
  async function sendNext(st, job) {
    const W = st.work, T = W.todo[0];
    if (!T || W.sending) return;
    const taken = () => {
      W.todo.shift(); W.tries = 0;
      for (const it of T.items) W.curs.push({ by: "app", page: it.page, keys: it.keys, rev: T.rev, upd: T.upd, at: Date.now(), seen: false });
    };
    // its answer was lost on the way: a project that moved on since has it, and it is not sent a second time; nor is one
    // whose price was agreed to long ago
    if (T.lost && movedOn(job, T)) { taken(); return; }
    if (T.lost && Date.now() - T.lost > LOST_MS) throw Object.assign(new Error(t("toast.netFail")), { net: true });
    W.sending = true;
    T.rev = Number(job.rev || 0); T.upd = Number(job.updated || 0);
    try {
      await cloudTask(st.id, "edit", T.fields, null, T.clear || null);
      taken();
    } catch (e) {
      if (e?.stale) throw e;
      const c = e?.body?.code || "";
      if (e?.net || e?.status >= 500) {
        T.lost ||= Date.now();
        let now = null;
        try { now = await cloudJob(st.id); } catch (e2) { if (e2?.stale) throw e2; }
        if (now && movedOn(now, T)) { taken(); return; }
        if (!now) { W.notBefore = Date.now() + SEND_AGAIN_MS; return; }   // (nobody can say yet: asked before anything is sent again)
      }
      if ((e?.net || c === "busy" || c === "rate_limited" || c === "rate_limited_starts" || e?.status >= 500) && ++W.tries <= SEND_TRIES) { W.notBefore = Date.now() + SEND_AGAIN_MS; return; }
      throw e;
    } finally { W.sending = false; }
  }
  /** What became of the tasks sent for this project, and the next page of a redo. job: the project as read just now. */
  async function settleNow(st, job, own_) {
    const W = st.work;
    if (!opened(job) || !(W.curs.length || W.todo.length)) return;
    await ready(st, job);
    const active = mgActive(job.state), now = Date.now(), ended = [];
    for (const c of [...W.curs]) {
      if (active) { c.seen = true; continue; }
      const moved = c.seen || Number(job.rev || 0) > c.rev || Number(job.updated || 0) > c.upd;
      if (!moved && now - c.at < TASK_WAIT) continue;   // not taken up yet
      W.curs.splice(W.curs.indexOf(c), 1); ended.push(c);
    }
    if (ended.length) {
      const lines = linesOf(job), failed = !!job.error_code;
      const left = new Set(Array.isArray(job.lines_failed) ? job.lines_failed : []);   // (the pages whose lines did not come, the others did)
      const before = JSON.stringify(st.mem.pages);
      mutate(st, (set, t0) => {
        for (const c of ended) {
          if (c.by === "back") { if (failed) for (const k of c.keys) undoneNot(set, c.page, k); continue; }
          const cur = lines(c.page) || {}, after = fieldsMap(cur, c.keys);
          if (c.by !== "app") { changedSet(set, c.page, c.keys.filter((k) => own(cur, k) && !cur[k].pending), "agent", c.before, after, t0); continue; }
          const res = {};
          for (const k of c.keys) {
            const m = markOf(set, c.page, k), u = own(cur, k);
            if (!m || m.queued !== "app") continue;
            res[k] = !u || u.pending ? "failed" : !sameFields(u.f, m.was) ? "changed" : failed || left.has(c.page) ? "failed" : "same";
          }
          appResult(set, c.page, res, after, t0);
        }
      });
      if (JSON.stringify(st.mem.pages) !== before) tell(st);
      if (failed && ended.some((c) => c.by === "back") && ["no_undo", "undo_paused"].includes(job.error_code))
        try { toast(tLater(t, "code." + job.error_code), true, 9000); } catch (e) { /* no page */ }
      if (own_) follow(st.id);   // (read by this file, not by the page: the page reads the lines again)
    }
    if (!active && !W.curs.some((c) => c.by === "app") && W.todo.length && now >= W.notBefore) {
      try { await sendNext(st, job); if (W.curs.some((c) => c.by === "app")) follow(st.id); }
      catch (e) {
        if (e?.stale) return;
        failAll(st, itemsLeft(W)); tell(st);
        try { toast(e.message, true, 8000); } catch (e2) { /* no page */ }
      }
    }
    if (!(W.curs.length || W.todo.length)) schedule(st);
  }
  function settle(job, own_ = false) {
    const st = job && MC.p.get(job.id);
    if (!st || st.settling || !(st.work.curs.length || st.work.todo.length)) return Promise.resolve();
    st.settling = true;
    return settleNow(st, job, own_).catch(() => {}).finally(() => { st.settling = false; });
  }
  /** While something is watched: the project asked now and then (the page's own poll stops when it thinks nothing is
   * on its way, and does not ask while the tab is hidden). */
  function watch() {
    if (MC.watch) return;
    const tick = async () => {
      MC.watch = true;   // (running: no second one beside it)
      const epoch = CLOUD.epoch;
      for (const st of [...MC.p.values()]) {
        if (!(st.work.curs.length || st.work.todo.length) || st.settling) continue;
        try {
          const pj = pageJob(st.id), fresh = pj && MG.poll && !document.hidden;
          const job = fresh ? pj : await cloudJob(st.id);
          if (CLOUD.epoch !== epoch) break;
          await settle(job, !fresh);
        } catch (e) { if (e?.stale) break; }
      }
      MC.watch = CLOUD.epoch === epoch && [...MC.p.values()].some((st) => st.work.curs.length || st.work.todo.length)
        ? setTimeout(tick, document.hidden ? WATCH_HIDDEN_MS : WATCH_MS) : null;
    };
    MC.watch = setTimeout(tick, WATCH_MS);
  }

  // ---------------------------------------------------------------- the store (window.markStore in the cloud)
  const store = {
    hosted: true,
    /** The project's marks, read from the store now (the identity guard runs beside the opened project). */
    async load(id) {
      const st = S(id);
      let job = null;
      try { job = await jobFor(id); } catch (e) { if (e?.stale) throw e; }
      try { return clone((await run(st, job)).mem); }
      catch (e) { if (e instanceof WTCrypto.CryptError && e.code === "stale") throw unsafe(); throw e; }
    },
    /** The person's changes (marks.py USER_OPS) -> the set after them; written a moment later. */
    async apply(id, ops) {
      const job = await jobFor(id), lines = linesOf(job);
      const st = await ready(S(id), job);
      return mutate(st, (set, now) => applyOps(set, ops, "user", lines, now));
    },
    /** The agent's answer to a mark (web/agent_backend.js markReply) -> the set after it. */
    async reply(id, page, line, text) {
      const st = await ready(S(id));
      const set = mutate(st, (s, now) => applyOps(s, [{ op: "reply", page, line, text }], "agent", null, now));
      tell(st);
      return set;
    },
    /** The marks for an agent's tool: what its own finished edits made of them is settled first. */
    async forAgent(id) {
      const st = S(id);
      if (st.work.curs.length) { try { await settle(await cloudJob(id), true); } catch (e) { if (e?.stale) throw e; } }
      return this.load(id);
    },
    /** "Redo with this app": the waiting marks of these pages (null = all) go to this app's translator as one sealed
     * edit task (redoTasks), its whole price asked once, before a mark is touched (Cancel: nothing sent, nothing changed).
     * -> {queued: lines sent or to be sent, answered: lines settled at once, skipped: [{page, why}]} */
    async redoApp(id, pages) {
      const st = S(id), W = st.work;
      if (pages != null && (!Array.isArray(pages) || pages.length > 2000 || !pages.every((p) => typeof p === "string"))) throw mkErr("bad_input", "pages: a list of page names");
      const job = await cloudJob(id);
      if (!opened(job)) throw mkErr("locked", "this project does not open in this tab", 409);
      if (mgActive(job.state) || W.todo.length || W.curs.some((c) => c.by === "app")) throw mkErr("busy", "this project is being worked on right now", 409);
      await run(st, job);
      while (W.asked) await W.asked;   // (one question at a time: a second press finds the marks as the first one left them)
      const lines = linesOf(job), items = [], skipped = [];
      for (const p of job.pages) {
        const pd = pageOf(st.mem, p.name);
        if (!pd || (pages && !pages.includes(p.name))) continue;
        const keys = Object.keys(pd.lines).filter((k) => pd.lines[k].state === "waiting" && !pd.lines[k].queued);
        if (!keys.length) continue;
        const who = typeof window.whoOfPage === "function" ? window.whoOfPage(id, p.name) : "app";
        const cur = lines(p.name) || {};
        const why = p.hidden === true ? "page_hidden" : who && who !== "app" ? "who" : Object.values(cur).some((u) => u.pending) ? "page_waiting" : "";
        if (why) { skipped.push({ page: p.name, why }); continue; }
        const it = { by: "app", page: p.name, keys: [], units: [], at: {}, was: {}, raw: new Map(p.units.map((u) => [String(u?.id), String(u?.tr ?? "")])) };
        for (const k of keys) {
          const u = own(cur, k);
          if (!u) continue;
          it.was[k] = u.f;
          if (u.keep) it.at[k] = "kept";
          else if (!u.src.trim() || u.stray) it.at[k] = "no_source";
          else { it.keys.push(k); it.units.push({ id: Number(k), retranslate: true, hint: cleanHint(pd.lines[k].note || pd.note || "") }); }
        }
        // (a page with text boxes beyond the confirmed ones waits for its own price; among others it would refuse them all)
        if (it.keys.length && window.boxEditPrice?.(job, { page: p.name, units: it.units })) { skipped.push({ page: p.name, why: "page_waiting" }); continue; }
        if (it.keys.length || Object.keys(it.at).length) items.push(it);
      }
      const queued = items.reduce((a, it) => a + it.keys.length, 0), answered = items.reduce((a, it) => a + Object.keys(it.at).length, 0);
      if (!items.length) return { queued: 0, answered: 0, skipped };
      let tasks = redoTasks(items);
      if (APP.info?.features?.edits_full === true && typeof window.boxTasksAsk === "function") {
        const asked = window.boxTasksAsk(job, tasks.map((T) => T.fields));
        W.asked = asked.then(() => {}, () => {});
        try { tasks = (await asked).map((x, i) => ({ ...tasks[i], ...x })); } finally { W.asked = null; }
        // (a mark that was answered or taken while the question stood open is not redone behind the person's back)
        const waits = (page, k) => { const m = own(pageOf(st.mem, page)?.lines || {}, k); return m?.state === "waiting" && !m.queued; };
        if (W.todo.length || W.curs.some((c) => c.by === "app") || !items.every((it) => [...it.keys, ...Object.keys(it.at)].every((k) => waits(it.page, k))))
          throw mkErr("busy", "this project was worked on meanwhile", 409);
      }
      mutate(st, (set, now) => {
        for (const it of items) { queueApp(set, it.page, [...it.keys, ...Object.keys(it.at)], it.was, now); appResult(set, it.page, it.at, null, now); }
      });
      // the stored marks say "this app is redoing it" before a task goes
      if (!(await flushNow(st))) throw Object.assign(new Error(t("toast.netFail")), { net: true });
      W.todo.push(...tasks);
      W.tries = SEND_TRIES;   // (the first task: refused = said now, not tried again behind the person's back)
      try { await sendNext(st, job); }
      catch (e) { failAll(st, itemsLeft(W)); W.tries = 0; tell(st); throw e; }
      W.tries = 0;
      if (W.todo.length || W.curs.length) watch();
      return { queued, answered, skipped };
    },
    /** "Undo this change" of one finished mark: the line's text and lettering as before the doer changed it, sent as
     * one sealed edit (the person's own); the mark stays done and says "undone". On price list v2 it goes as `back`: free,
     * the GPU job finds in the page's own history that the line read so before (else no_undo, and the mark is as it was),
     * and takes back only a change the line still shows: changed again since, it is no_undo here, before anything is sent
     * (the page's Undo takes both back). Refused: no_undo, changed_since (unless force), busy, look_not_kept (the line's
     * own lettering before cannot be sent back: see lookBack). */
    async undoLine(id, page, line, force) {
      const st = S(id);
      checkPage(page);
      const k = lineKey(line), job = await cloudJob(id);
      await run(st, opened(job) ? job : null);
      const m = markOf(st.mem, page, k);
      if (!m || m.state !== "done" || m.undone || !m.was) throw mkErr("no_undo", "this mark has no change to undo", 409);
      if (!opened(job)) throw mkErr("locked", "this project does not open in this tab", 409);
      if (mgActive(job.state)) throw mkErr("busy", "this project is being worked on right now", 409);
      const u = own(linesOf(job)(page) || {}, k);
      if (!u) throw mkErr("no_undo", "this mark has no change to undo", 409);
      const free = !!window.boxLineBack?.(job), since = !m.got || !sameFields(u.f, m.got);
      if (since && free) throw mkErr("no_undo", "the line was changed again after that; the page's own Undo can take both back", 409);
      if (since && !force) throw mkErr("changed_since", "the line was changed again after that; undo it all the same?", 409);
      const was = m.was;
      // the line's own lettering: the one it had is sent back, one it did not have is removed (look: null);
      // a look kept only as a fingerprint, or one the hosted edit cannot take back, refuses here (the page's Undo can)
      const back = lookBack(was.look);
      if (lookKept(was.look) === false || back === undefined) throw mkErr("look_not_kept", "the lettering before this change cannot be put back here; the page's own Undo can", 409);
      if (!sameFields(u.f, was)) {
        const unit = { id: Number(k), tr: was.tr, keep: !!was.keep, scale: was.scale || 0, font: was.font || "", dir: was.dir || "", box: was.box || null };
        if (was.box && "px" in was) unit.px = was.px;
        if (was.look || u.f.look) unit.look = back;   // (a line without a look before or now: no look field, as before 37)
        await cloudTask(id, "edit", { page, units: [unit], ...(free ? { back: 1 } : {}) });
        if (free) st.work.curs.push({ by: "back", page, keys: [k], rev: Number(job.rev || 0), upd: Number(job.updated || 0), at: Date.now(), seen: false });
      }
      await ready(st);
      mutate(st, (set) => { undoneSet(set, page, k); });
      if (st.work.curs.length) watch();
      return { ok: true, page, line: Number(k) };
    },
    /** An agent changed these lines of one page (window.marks.agentChanged). With o.after (the lines after the change)
     * their marks are done now; without it the change is a task that was only queued: the project is watched and the
     * marks are done when the task has ended and the lines really changed. o.before: the lines before the change
     * ({key: line} or a list of lines); o.job: the project as read before the task was sent.
     * -> the line keys done now. */
    async agentChanged(id, page, lineIds, o = {}) {
      const st = S(id);
      checkPage(page);
      const keys = [];
      for (const x of Array.isArray(lineIds) ? lineIds.slice(0, 5000) : []) { try { keys.push(lineKey(x)); } catch (e) { /* no line */ } }
      if (!keys.length) return [];
      await ready(st);
      const marked = keys.filter((k) => markOf(st.mem, page, k));
      if (!marked.length) return [];
      const job = o.job?.id === id ? o.job : await jobFor(id);
      const before = fieldsMap(o.before || (linesOf(job)(page) || {}), marked);
      await ready(st);
      if (o.after) {
        const after = fieldsMap(o.after, marked);
        let done = [];
        mutate(st, (set, now) => { done = changedSet(set, page, marked, "agent", before, after, now); });
        if (done.length) tell(st);
        return done;
      }
      st.work.curs.push({ by: "agent", page, keys: marked, before, rev: Number(job.rev || 0), upd: Number(job.updated || 0), at: Date.now(), seen: false });
      watch();
      return [];
    },
    /** The page shows a project (marks.js mkAfterRender): what its sent tasks made of the marks; the next page of a redo. */
    settle(job) { settle(job, false); },
    /** The marks for a project file (web/projfile_cloud.js): this tab's own changes in it, the store's own fields left
     * out; null: there are none. */
    async forFile(id) {
      const { v, rev, seq, pages } = (await run(S(id), null)).mem;
      return Object.keys(pages).length ? clone({ v, rev, seq, pages }) : null;
    },
    /** A project file's marks as the first set of a new project. More than one object holds: the finished ones stay behind. */
    async fromFile(id, data) {
      const set = clean(data), epoch = CLOUD.epoch;
      delete set.w; set.ws = []; set.rev = Math.floor(nowS());
      if (!Object.keys(set.pages).length) return;
      try { await writeSet(id, set, epoch, null); }
      catch (e) {
        if (e.code !== "too_many") throw e;
        for (const pd of Object.values(set.pages)) for (const [k, m] of Object.entries(pd.lines)) if (m.state !== "waiting") delete pd.lines[k];
        tidy(set);
        await writeSet(id, set, epoch, null);
      }
    },
    /** Everything of a project written (for the tests, and before the tab hands a project on). */
    async flush(id) { const st = MC.p.get(id); if (st) await flushNow(st); },
  };
  window.marksCloudStore = store;
  /** The account left the page (cloud.js cloudWipe): nothing of its marks stays in this file. */
  window.marksCloudWipe = () => {
    for (const st of MC.p.values()) { clearTimeout(st.timer); st.timer = null; st.log = []; st.mem = null; st.work.todo = []; st.work.curs = []; }
    MC.p.clear();
    if (MC.watch !== true) clearTimeout(MC.watch);
    MC.watch = null;
    try { window.mkWipe?.(); } catch (e) { /* the page's own trouble */ }
  };
  // another tab of this browser wrote a project's marks: the page reads them again (ids and revs only on the channel)
  try {
    MC.chan = new BroadcastChannel("willtoon-marks");
    MC.chan.onmessage = (e) => {
      const d = e.data;
      if (!d || typeof d.id !== "string" || !MC.p.has(d.id) || typeof inCloud !== "function" || !inCloud()) return;
      try { window.mkOnEvent?.({ id: d.id, rev: Number(d.rev) || 0 }); } catch (err) { /* the page's own trouble */ }
    };
  } catch (e) { MC.chan = null; }
})();
;
// /static/now_i18n.js
// SPDX-License-Identifier: AGPL-3.0-only
// The words of the Now button in the top bar, its popover and the "Add a project" heading (web/newproject.js) in English,
// Japanese and Korean: the same keys and {placeholders} in all three. The page's language comes from web/i18n.js (uiLang).
"use strict";
const NOW_I18N = {
  en: {
    "pill": "Now",
    "pillTitle": "What runs now and what waits",
    "idle": "Nothing runs right now.",
    "running": "Working on",
    "waiting": "Waiting ({n})",
    "ended": "Recently ended",
    "open": "Open",
    "stop": "Stop",
    "panel": "Now",
    "newTitle": "Add a project",
    "newLede": "Drop the pages or paste a link, choose the languages, then start. Each page shows as soon as it is lettered.",
    "newLedeFiles": "Add the pages, choose the languages, then start. Each page shows as soon as it is lettered.",
    "close": "Close",
    "pick": "Choose files",
  },
  ja: {
    "pill": "処理中",
    "pillTitle": "処理中のプロジェクトと順番待ちのプロジェクト",
    "idle": "いま処理中のプロジェクトはありません。",
    "running": "処理中",
    "waiting": "待機中（{n}）",
    "ended": "最近終わったプロジェクト",
    "open": "開く",
    "stop": "停止",
    "panel": "処理中",
    "newTitle": "プロジェクトを追加",
    "newLede": "ページをドロップするかリンクを貼り、言語を選んで開始します。写植が終わったページから順に表示されます。",
    "newLedeFiles": "ページを追加し、言語を選んで開始します。写植が終わったページから順に表示されます。",
    "close": "閉じる",
    "pick": "ファイルを選ぶ",
  },
  ko: {
    "pill": "진행 중",
    "pillTitle": "지금 처리 중인 프로젝트와 대기 중인 프로젝트",
    "idle": "지금 처리 중인 프로젝트가 없어요.",
    "running": "처리 중",
    "waiting": "대기 중 ({n})",
    "ended": "최근 끝난 프로젝트",
    "open": "열기",
    "stop": "중지",
    "panel": "진행 중",
    "newTitle": "프로젝트 추가",
    "newLede": "페이지를 끌어다 놓거나 링크를 붙여 넣고, 언어를 고른 뒤 시작하세요. 식자가 끝난 페이지부터 바로 보여요.",
    "newLedeFiles": "페이지를 추가하고 언어를 고른 뒤 시작하세요. 식자가 끝난 페이지부터 바로 보여요.",
    "close": "닫기",
    "pick": "파일 선택",
  },
};
/** The language of the Now words: the page's (web/i18n.js uiLang), else <html lang>, else English; packs included. */
function nowLang() {
  if (typeof i18nTableLang === "function") return i18nTableLang("NOW_I18N", NOW_I18N);
  const l = typeof uiLang === "function" ? uiLang() : document.documentElement.lang;
  return NOW_I18N[l] ? l : "en";
}
// a word of this file in the page's language (else English), {name} filled from vars
function nowT(key, vars) {
  const lang = nowLang();
  const s = (typeof i18nTableWord === "function" ? i18nTableWord("NOW_I18N", NOW_I18N, lang, key) : undefined)
    ?? (NOW_I18N[lang] || NOW_I18N.en)[key] ?? NOW_I18N.en[key] ?? key;
  return String(s).replace(/\{(\w+)\}/g, (m, k) => (vars && k in vars ? String(vars[k]) : m));
}
