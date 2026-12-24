// SPDX-License-Identifier: AGPL-3.0-only
// Who translates, the parts the hosted tab works out itself (no words, no network, no page state):
//   - a page's kind and a project's counts, as the GPU job counts them (deploy/pipeline.py _who_kind / _who_counts; the
//     core: transapp/who.py kind_of / counts): the clear numbers of a who change must equal the GPU job's own count of
//     the sealed map, or the change is refused (T5);
//   - the price of pages (the Worker's deploy/worker/src/price.js, the same formula: the cases of
//     deploy/worker/testlib/price_vectors.json pass both): what a who change will hold, shown before it is sent. The
//     Worker decides; this is only what the person is told first;
//   - an agent address's reach: its projects ("*" = all, or a list of project ids; an address made before lists holds
//     one id as a text) and its picture right (false, "agent_pages" = only pages the agent translates, "all");
//   - which tasks would run this app's own translator on a page that is not this app's (T17: the GPU job refuses them;
//     the tab never sends one).
// A classic script (window.WhoCore) that Node can require (tests/test_who_core.mjs), as web/namecap.js.
"use strict";
(function (root) {
  const KINDS = ["app", "agent", "me"];
  const BUCKETS = ["app", "agent", "me", "choose"];
  const MODES = ["app", "agent", "me", "mix"];
  const CHOOSE = "choose";
  const isObj = (v) => !!v && typeof v === "object" && !Array.isArray(v);
  const n0 = (v) => (Number.isSafeInteger(v) && v >= 0 ? v : 0);
  const own = (o, k) => Object.prototype.hasOwnProperty.call(o, k);

  // ---------------------------------------------------------------- kinds and counts
  /** The project's start choice: "app" unless its options say agent, me or mix. */
  const modeOf = (job) => (isObj(job) && isObj(job.options) && MODES.includes(job.options.who) ? job.options.who : "app");
  /** A page's kind: a change first, then the stored map, then the start choice (Mix: nobody decided yet = "choose"). */
  function kindOf(job, page, change) {
    if (isObj(change) && own(change, page) && KINDS.includes(change[page])) return change[page];
    const map = isObj(job) && isObj(job.who_pages) ? job.who_pages : {};
    if (own(map, page) && KINDS.includes(map[page])) return map[page];
    const m = modeOf(job);
    return m === "mix" ? CHOOSE : m;
  }
  /** The names of every page of the opened project, hidden pages too (the GPU job counts them all). */
  const pageNames = (job) => (isObj(job) && Array.isArray(job.pages) ? job.pages : []).map((p) => (isObj(p) ? p.name : null)).filter((n) => typeof n === "string");
  /** {app, agent, me, choose}: every page in exactly one. */
  function counts(job, change) {
    const out = { app: 0, agent: 0, me: 0, choose: 0 };
    for (const name of pageNames(job)) out[kindOf(job, name, change)]++;
    return out;
  }
  /** The clear numbers a who change travels with: the decided pages per kind after it. */
  function whoN(job, change) {
    const c = counts(job, change);
    return { app: c.app, agent: c.agent, me: c.me };
  }
  /** A who change as the page drafted it -> only real changes of real pages ({} = nothing to send). */
  function cleanChange(job, change) {
    const out = {}, names = new Set(pageNames(job));
    if (!isObj(change)) return out;
    for (const [page, kind] of Object.entries(change))
      if (names.has(page) && KINDS.includes(kind) && kindOf(job, page) !== kind) out[page] = kind;
    return out;
  }

  // ---------------------------------------------------------------- the price (the Worker's formula)
  /** features.who.rate {app, agent, me} of GET /api/info -> the four rates (anything odd = the full price). */
  function rateOf(feature) {
    const r = isObj(feature) && isObj(feature.rate) ? feature.rate : {};
    const pct = (v) => (Number.isSafeInteger(v) && v >= 0 && v <= 100 ? v : 100);
    const agent = pct(r.agent), me = pct(r.me);
    return { app: 100, agent, me, choose: Math.min(agent, me) };
  }
  const cleanBill = (b) => { const out = { app: 0, agent: 0, me: 0, choose: 0 }; if (isObj(b)) for (const k of BUCKETS) out[k] = n0(b[k]); return out; };
  function billedPages(bill, rate) {
    const b = cleanBill(bill);
    let sum = 0;
    for (const k of BUCKETS) sum += b[k] * n0(rate[k]);
    return Math.ceil(sum / 100);
  }
  const holdFor = (target, bill, rate) => Math.max(0, billedPages(target, rate) - billedPages(bill, rate));
  const restBucket = (who) => (who === "mix" ? CHOOSE : KINDS.includes(who) ? who : "app");
  function whoTarget(n, pages, who) {
    const t = { app: 0, agent: 0, me: 0, choose: 0 };
    for (const k of KINDS) t[k] = n0(n && n[k]);
    t[restBucket(who)] += Math.max(0, n0(pages) - (t.app + t.agent + t.me));
    return t;
  }
  /** The bill a project's clear status has reached (price.js billOf). */
  function billOf(status, at) {
    const s = status || {};
    if (!isObj(s.bill)) return { app: n0(s.n_done), agent: 0, me: 0, choose: 0 };
    const b = cleanBill(s.bill);
    if (at !== "lettered") return b;
    return { app: b.app, agent: Math.min(b.agent, n0(s.agent_done)), me: Math.min(b.me, n0(s.me_done)), choose: 0 };
  }
  /** The pages a who change with these counts would hold for this project (0 = nothing more).
   *  job: the project as the tab holds it (its clear status numbers and options); feature: features.who. */
  function changeHold(job, n, feature) {
    const at = isObj(feature) && feature.bill_at === "lettered" ? "lettered" : "prepared";
    const pages = Math.max(n0(job && job.n_pages), pageNames(job).length);
    return holdFor(whoTarget(n, pages, modeOf(job)), billOf(job, at), rateOf(feature));
  }

  // ---------------------------------------------------------------- an address's reach
  const ID_OK = (v) => typeof v === "string" && v.length > 0 && v.length <= 80 && v !== "*";
  const SCOPE_MAX = 200;   // project ids one address may list
  /** A stored scope -> "*" or a list of project ids (an address made before lists: one id as a text). */
  function scopeIds(scope) {
    if (scope === "*") return "*";
    const list = Array.isArray(scope) ? scope : [scope];
    return [...new Set(list.filter(ID_OK))].slice(0, SCOPE_MAX);
  }
  const inScope = (scope, id) => { const s = scopeIds(scope); return s === "*" || (ID_OK(id) && s.includes(id)); };
  /** The scope with one more project; an address for all projects stays as it is; nothing is ever widened to "*". */
  function scopeAdd(scope, id) {
    const s = scopeIds(scope);
    if (s === "*" || !ID_OK(id) || s.includes(id)) return s;
    return [...s, id].slice(-SCOPE_MAX);
  }
  const scopeDrop = (scope, id) => { const s = scopeIds(scope); return s === "*" ? s : s.filter((x) => x !== id); };
  /** A stored pictures switch -> false, "agent_pages" or "all" (an address made before levels: true = all). */
  const picLevel = (v) => (v === true || v === "all" ? "all" : v === "agent_pages" ? "agent_pages" : false);
  /** The project a call names (`project_id`). undefined = it names none. */
  const projectOf = (args) => (isObj(args) && own(args, "project_id") ? args.project_id : undefined);
  /** The page names a call names: `page`, `pages` (names or {page}), and the pages of a lettering body. */
  function pagesOf(args) {
    const out = [];
    const add = (v) => { if (typeof v === "string" && v) out.push(v); else if (Number.isInteger(v)) out.push(v); };
    if (!isObj(args)) return out;
    add(args.page);
    for (const k of ["pages", "lines"]) if (Array.isArray(args[k])) for (const x of args[k]) add(isObj(x) ? x.page : k === "pages" ? x : null);
    return [...new Set(out)];
  }
  /** May this call see pictures? level: picLevel(); pages: the pages it names (a name, or a number = the n-th page
   *  the reader shows: hidden pages do not count, as mcp/tools.mjs pageOf); job: the opened project (for
   *  "agent_pages"), null = not known. "agent_pages" holds only when the call names at least one page and every
   *  named page is one the agent translates. */
  function picRight(level, pages, job) {
    if (level === "all") return true;
    if (level !== "agent_pages" || !isObj(job) || !Array.isArray(pages) || !pages.length) return false;
    const names = pageNames(job);
    const shown = (Array.isArray(job.pages) ? job.pages : []).filter((p) => isObj(p) && typeof p.name === "string" && !p.hidden).map((p) => p.name);
    return pages.every((p) => {
      const name = Number.isInteger(p) ? shown[p - 1] : p;
      return typeof name === "string" && names.includes(name) && kindOf(job, name) === "agent";
    });
  }
  /** The picture gate of one call. flag: the tool's "pictures" in tools.json ("required", "optional" or none; a tool
   *  from before the flag that hands out a page picture counts as required).
   *  -> {refuse: true} (pictures_off) | {allowed: bool} (the call runs; allowed = it may see pictures). */
  function picGate(flag, level, pages, job) {
    const right = picRight(level, pages, job);
    if (flag === "required") return right ? { allowed: true } : { refuse: true };
    if (flag === "optional") return { allowed: right };
    return { allowed: level === "all" };
  }

  // ---------------------------------------------------------------- this app's translator on a page of someone else's (T17)
  /** Would this task ask this app's own translator for a line? A redo "translate"; an edit whose lines are marked
   *  retranslate; an added box whose translated line is left out. (The GPU job's _own_translator_gate.) */
  function asksOwnTranslator(action, fields) {
    const f = isObj(fields) ? fields : {};
    if (action === "redo") return f.what === "translate";
    if (action !== "edit") return false;
    if (isObj(f.addbox)) return !(typeof f.addbox.tr === "string" && f.addbox.tr.trim());
    return Array.isArray(f.units) && f.units.some((u) => isObj(u) && u.retranslate === true);
  }
  /** Is this task refused because the page is not this app's (the agent's, the person's, undecided)? */
  const refusedForPage = (job, page, action, fields) => typeof page === "string" && kindOf(job, page) !== "app" && asksOwnTranslator(action, fields);

  const api = { KINDS, BUCKETS, MODES, CHOOSE, SCOPE_MAX, modeOf, kindOf, pageNames, counts, whoN, cleanChange, rateOf, billedPages, holdFor,
    restBucket, whoTarget, billOf, changeHold, scopeIds, inScope, scopeAdd, scopeDrop, picLevel, projectOf, pagesOf, picRight, picGate,
    asksOwnTranslator, refusedForPage };
  root.WhoCore = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
