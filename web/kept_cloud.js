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
