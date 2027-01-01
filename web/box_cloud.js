// SPDX-License-Identifier: AGPL-3.0-only
// Comic translation app, the hosted service: the box rule's prices on the page (the Worker's BOX_BILLING; CONTRACT §5.2
// "The box rule"). Only where GET /api/info names features.box_billing {read, box, art, free, est, hy4}; the local app
// and a service without the switch show none of it, and every word stays the page rule's.
// What the person sees and agrees to, and what travels with it (numbers only; the Worker and the GPU job check them):
// - New project: what the start holds for the reading (a known page count: pages x the reading's price; an archive, a
//   PDF or a strip: "up to" as many pages as the account can have read), the estimate per page, the limit's line.
//   cloudUpload asks again when create's `start` differs from what the form showed, and sends it back as the clear
//   `next`; a limit above 0 goes sealed and in the clear (`quote_auto`); the answer's `auto` = the budget it got.
// - ▶ Continue: its label holds the view's `next` (credits, "up to" pages), sent back as `next` (the switch to Gemma 4:
//   `next_switch`, asked first: boxSwitchAsk). The Worker's 409 hold_changed carries the numbers of now: asked again,
//   sent with them.
// - The quote (a project that rests after its reading, state awaiting + note quote): the head's banner and the dialog
//   (what the project was charged so far; the Worker's lines (quote.parts: failed pages read again, pages read now,
//   text boxes, signs at their art price; an Hy4 project's at its rate) in whole credits that add up to the total; the
//   most it costs; what the account keeps (a project started in an earlier month: its bought credits, said); when the
//   month starts again in the person's time; the pages with their boxes and a 🙈 each; the limit for new projects);
//   Translate = ▶ Continue with the sealed quote_ok {n, a} and the clear quote {n, a, credits}; 409 quote_changed
//   carries the new quote's numbers and the dialog shows it (its lines from the project's view, read again).
// - A paid edit (a lettered project at rest whose view has `extra`): an edit that gives its page more text boxes than
//   its room (the confirmed places: a place used once its box was lettered, kept by that box while it is a text box,
//   plus the added boxes that have a free place: 3 places a page for the project's life, a place used once its box
//   was lettered) costs credits; a text box = a line with a source text or a translation that is not kept
//  . The page counts them from the detail's per-page numbers (pages[].bx {ok, hand, of, fu, fh, lu, lh}) and
//   the edit, asks, and sends the sealed extra_ok {n} and the clear extra {n, credits}. The GPU job's count is the
//   one that holds (a different n is refused, nothing billed).
// - The project's lines: the reading of failed pages given back, the final charge of a finished project (GET
//   /api/account/history), and the account box in credits (cloud.js acctRender reads features.box_billing itself).
// - Pricing v2 (features.box_billing and the project's view `price` have `setup` and `fix`; CONTRACT §5.2 "Pricing
//   v2"): the price line in its confirmed form ("3 credits a page · 2 a text box · + 80 fixed setup per project"), the start's
//   hold with the fixed setup, the quote's fixed setup line (last), and a fix: an edit or a redo that letters pages
//   already lettered asks first with its price ("This fix: 1 page × 3 + 7 text boxes × 2 + 40 fixed setup = 57
//   credits"), counted as the GPU job counts it (boxFixOf), and sends the sealed fix_ok {p, b} and the clear fix {p, b,
//   credits}. A list v 1 project keeps every line of the box rule as it was.
// Loaded after cloud.js, projects.js, newproject.js, lines.js, missed.js and translator.js; the page works without it.
"use strict";
// (quoteOf: the project whose price the window shows)
const BOXC = { hist: null, histAt: 0, histKey: "", histBusy: null, headHtml: "", quoteOf: "" };
const BOX_FREE_ADD = 3;   // the free places for added boxes a page has for the project's life (deploy/pipeline.py BOX_FREE_ADD)
const boxFeat = () => (typeof APP !== "undefined" && typeof inCloud === "function" && inCloud() && APP.info?.features?.box_billing) || null;
const boxWhole = (v) => (Number.isSafeInteger(v) && v >= 0 ? v : 0);
const boxF = (n) => (typeof fmtN === "function" ? fmtN(n) : String(n));
const boxPct = (hy4) => { const r = boxFeat()?.hy4; return hy4 && Number.isSafeInteger(r) && r >= 0 && r <= 100 ? r : 100; };
const boxLimit = () => { const v = APP.settings?.form?.quote_limit; return Number.isSafeInteger(v) && v > 0 ? v : 0; };
const boxCancelled = () => Object.assign(new Error(t("whoc.cancelled")), { cancelled: true });
// pricing v2: a list with a fixed setup of a job and of a fix (features.box_billing, or a project's view `price`), or null
const boxV2Of = (p) => (p && Number.isSafeInteger(p.setup) && p.setup >= 0 && Number.isSafeInteger(p.fix) && p.fix >= 0 ? p : null);
const boxSetup = () => boxV2Of(boxFeat())?.setup ?? 0;
// a project's own view (GET /api/projects/{id} `box`) as the page holds it: the open project, else its list row
const boxJob = (id) => (MG.job?.id === id ? MG.job : null);
// {credits, up_to} as the Worker writes them (box.js checkNext), or null
function boxNext(v) {
  if (!v || typeof v !== "object" || !Number.isSafeInteger(v.credits) || v.credits < 0) return null;
  if (v.up_to !== null && !(Number.isSafeInteger(v.up_to) && v.up_to >= 0)) return null;
  return { credits: v.credits, up_to: v.up_to };
}
// the question when what a start / ▶ Continue holds is not what was shown
const boxHoldText = (s) => (s.up_to ? tn("box.holdChangedUpTo", s.up_to, { pages: boxF(s.up_to), credits: boxF(s.credits) })
  : tn("box.holdChanged", s.credits, { credits: boxF(s.credits) }));
// when the next month starts, in the person's own time: the Worker counts months in UTC; a project counts to
// the month it was started in, and the month's free credits come back then
// (paid: credits are on sale and this project may still use free ones: from the new month on it takes bought ones)
function boxMonthReset(paid) {
  const d = new Date(), at = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1));
  let when;
  try { when = new Intl.DateTimeFormat(typeof uiLang === "function" ? uiLang() : undefined, { dateStyle: "long", timeStyle: "short" }).format(at); }
  catch (e) { when = at.toLocaleString(); }
  return t(paid ? "box.monthResetSale" : "box.monthReset", { when });
}
// the quote's lines as the Worker gives them (quote.parts) -> [{label, credits}]: whole credits that add up to
// the total; [] when the view has none or they do not add up (the dialog then shows the total alone). `pct`: every line
// at Hy4's rate (an Hy4 project). `price` = the view's box.price: the sign line says the project's own boxes per sign
// (its row's price), /api/info's only for a view without one; a text outside a found balloon priced as one text box
// gets the line without the "counted as" words (box.quoteLineArtSame*).
function boxQuoteLines(q, price) {
  const parts = Array.isArray(q?.parts) ? q.parts : [];
  const pct = Number.isSafeInteger(q?.pct) && q.pct >= 0 && q.pct <= 100 ? q.pct : null;
  const P = pct === null ? "" : "Pct", v = { pct: boxF(pct ?? 100) }, art = boxWhole(Number.isSafeInteger(price?.art) ? price.art : boxFeat()?.art);
  const say = {
    back: (n) => tn("box.quoteLineBack", n, { pages: boxF(n) }),
    read: (n) => tn("box.quoteLineRead" + P, n, { pages: boxF(n), ...v }),
    text: (n) => tn("box.quoteLineText" + P, n, { boxes: boxF(n), ...v }),
    art: (n) => tn("box.quoteLineArt" + (art === 1 ? "Same" : "") + P, n, { signs: boxF(n), art: boxF(art), ...v }),
    // (pricing v2: the fixed setup this confirm adds, last: a job's first, or a further run's on this project)
    setup: () => t(q.again ? "box.quoteLineSetupAgain" : "box.quoteLineSetup"),
  };
  const lines = parts.map((p) => (p && typeof p.k === "string" && Object.hasOwn(say, p.k) && Number.isSafeInteger(p.n) && p.n > 0
    && Number.isSafeInteger(p.credits) && p.credits >= 0 ? { label: say[p.k](p.n), credits: p.credits } : null));
  return lines.length && lines.every(Boolean) && lines.reduce((s, l) => s + l.credits, 0) === q.credits ? lines : [];
}

// ---------------------------------------------------------------- New project: what the start holds
// the reading of `pages` pages (the Worker's readHold): one rounding upward, at least 1; pricing v2: + the job's fixed
// setup (whole credits, at no rate)
const boxReadHold = (pages, hy4) => Math.max(1, Math.ceil((boxPct(hy4) * boxFeat().read * pages) / 100) + boxSetup());
// the Worker's knownPages: a count it knows before the reading (only pictures, and not a strip) -> pages, or 0
function boxKnownPages(files, o) {
  if (!files.length || files.some((f) => KIND(f.name) !== "page")) return 0;
  if (o.strip === true) return 0;
  if (o.strip !== false) {
    const r = Number(APP.info?.langs?.[o.src]?.source?.strip_ratio);
    if (!Number.isFinite(r) || r > 0) return 0;
  }
  return files.length;
}
// the most pages in [1, hi] whose reading fits `available` (the Worker's fitPages), 0 when not even one
function boxFit(cost, hi, available) {
  if (hi < 1 || cost(1) > available) return 0;
  let a = 1, b = hi;
  while (a < b) { const m = Math.ceil((a + b) / 2); if (cost(m) <= available) a = m; else b = m - 1; }
  return a;
}
// the pages counted in these files (cloudUpload's `pages`; web/firstpages.js): 0 while an archive among them is not counted yet
const boxCounted = (files, o) => window.firstPages?.(files, o.first) ?? 0;
// what the start of these files with these options holds, as the Worker reckons it (boxStartHold, nextOf):
// {credits, up_to, known}; up_to = null for a known count, 0 when not even one page fits (credits = one page's reading).
// A plan of more than 200 pages a project: above 200 only what the saved limit leaves counts, but never fewer pages than
// counted in the files
const BOX_BASE = 200;
function boxStartNext(files, o) {
  const a = CLOUD.acct, hy4 = o.translator === "hy4", avail = a ? boxWhole(a.available) : Infinity;
  const kn = boxKnownPages(files, o);
  if (kn) return { credits: boxReadHold(kn, hy4), up_to: null, known: kn };
  const per = boxWhole(Number(a?.limits?.pages_per_job ?? APP.info?.limits?.pages_per_job));
  const cost = (n) => boxReadHold(n, hy4), usual = boxFit(cost, Math.min(per, BOX_BASE), avail);
  const fit = per <= BOX_BASE ? usual
    : Math.max(usual, boxFit(cost, per, avail - boxLimit()), Math.min(boxCounted(files, o), boxFit(cost, per, avail)));
  return fit >= 1 ? { credits: cost(fit), up_to: fit, known: 0 } : { credits: cost(1), up_to: 0, known: 0 };
}
window.boxStartNext = boxStartNext;
// the pages whose reading the form names a price for, n: known, or counted here (web/firstpages.js); 0 = "up to"
function boxPriced(files, o, s) {
  const here = s.known ? null : window.firstCounted?.(files, o) || null, n = s.known || (here?.sure ? here.n : 0);
  return { here, n, cost: n ? boxReadHold(n, o.translator === "hy4") : s.credits };
}
// the start button's words: what its press costs, the price beside the files. With a "without asking" limit the start goes on
// to the translation, and some files are counted only by the reading: then the button keeps its usual words
window.boxGoLabel = () => {
  const files = typeof MG !== "undefined" ? MG.files || [] : [];
  if (!boxFeat() || !files.length || boxLimit() > 0) return "";
  const o = typeof mgFormOptions === "function" ? mgFormOptions() : {}, x = boxPriced(files, o, boxStartNext(files, o));
  return x.n ? tn("box.readGo", x.cost, { credits: boxF(x.cost) }) : "";
};
function boxFormTexts() { boxStartTexts(); window.mgGoText?.(); }
function boxStartTexts() {
  const box = document.getElementById("box-start");
  if (!box) return;
  const f = boxFeat(), files = typeof MG !== "undefined" ? MG.files || [] : [];
  box.hidden = !f || !files.length;
  if (box.hidden) { box.innerHTML = ""; return; }
  const o = typeof mgFormOptions === "function" ? mgFormOptions() : {}, hy4 = o.translator === "hy4", pct = boxPct(hy4);
  const s = boxStartNext(files, o), a = CLOUD.acct, avail = a ? boxWhole(a.available) : null;
  const read = boxF(Math.round(f.read * pct) / 100), est = Math.round((f.est * f.box * pct) / 100), lines = [];
  // pricing v2: the list in its confirmed form first, and the start's hold with the job's fixed setup (V2 keys)
  const v2 = boxV2Of(f), setup = boxSetup(), V = v2 ? "V2" : "";
  if (v2) lines.push(t("box.priceLineV2", { read: boxF(f.read), box: boxF(f.box), setup: boxF(setup) }));
  // (an archive's or a PDF's pages, counted here: their price. The Worker takes no page's word for it: it holds as many as
  // may come, s.credits, and what the reading does not use comes back)
  const { here, n, cost } = boxPriced(files, o, s);
  if (n) lines.push(tn("box.startRead" + V, n, { pages: boxF(n), read, setup: boxF(setup), credits: boxF(cost) }));
  else if (s.up_to > 0) lines.push(tn("box.startReadUpTo" + V, s.up_to, { pages: boxF(s.up_to), read, setup: boxF(setup), credits: boxF(s.credits) }));
  // under the price, before every project starts (the refund policy): what a started project uses is not refunded,
  // also not by withdrawal; a page that fails on our side is not charged (its reading comes back by itself)
  lines.push(t("box.startNoRefund"));
  // the limit: its budget beside the reading, as the Worker grants it (never above what the account has after it)
  const L = boxLimit(), room = L > 0 && s.up_to !== 0 ? (avail === null ? L : Math.max(0, Math.min(L, avail - s.credits))) : 0;
  // with a budget the translation goes on without asking: "you can stop there" is true only when the limit is not enough
  lines.push(t(room > 0 ? "box.startNoteLimit" : "box.startNote", { est: boxF(est) }));
  lines.push(t("box.startMost"));
  // the reading and the typical text boxes of every page: more than the account has -> about how many pages it covers
  // (v2: after the job's fixed setup)
  const perPage = (pct * (f.read + f.est * f.box)) / 100;
  if (avail !== null && perPage > 0 && (s.up_to === 0 || (n && n * perPage + setup > avail))) {
    const fit = Math.max(0, Math.floor((avail - setup) / perPage));
    lines.push(tn("box.startShort", fit, { available: boxF(avail), fit: boxF(fit) }));
  }
  if (L > 0 && s.up_to !== 0) lines.push(room > 0 ? tn("box.startLimit", room, { credits: boxF(room) }) : t("box.quoteWillAsk"));
  if (!s.known && s.up_to > 0) {
    if (!here) lines.push(t("box.startUpToNote"));
    else if (!here.sure || cost < s.credits) lines.push(tn("first.held", s.credits, { credits: boxF(s.credits) }));
  }
  const more = window.firstLine?.(files, o);   // (files nobody can count here: the first pages are taken if there are more)
  if (more) lines.push(more);
  box.innerHTML = lines.map((x) => `<div>${esc(x)}</div>`).join("");
}
window.boxFormTexts = boxFormTexts;
// the choices that change the start's numbers (the translator, the strip choice, the source language)
document.addEventListener("change", (e) => {
  const el = e.target;
  if (el && (el.id === "mg-strip" || el.id === "mg-src" || el.closest?.("#tr-form"))) boxFormTexts();
});
// cloudUpload, after create: {sealed, clear} for the start task, or null (not a box project). Asked again when the
// Worker's numbers (create's `start`) are not what the form shows; Cancel throws (the project is removed again)
window.boxStart = async (c, files, o) => {
  const s = boxFeat() ? boxNext(c?.start) : null;
  if (!s) return null;
  if (s.up_to === 0) {   // not even one page's reading fits: the account box says so (cloud.js cloudStartFailed)
    const e = new Error(t("code.not_enough_credits", { credits: boxF(s.credits), available: boxF(boxWhole(CLOUD.acct?.available)) }));
    e.status = 402; e.body = { code: "not_enough_credits", credits: s.credits, available: boxWhole(CLOUD.acct?.available) };
    throw e;
  }
  const shown = boxStartNext(files, o);
  if ((shown.credits !== s.credits || shown.up_to !== s.up_to) && !confirm(boxHoldText(s))) throw boxCancelled();
  const L = boxLimit();
  return { sealed: L > 0 ? { quote_auto: L } : {}, clear: { next: s, ...(L > 0 ? { quote_auto: L } : {}) } };
};
// the start went through: the line that says what the limit got (null = nothing to say)
window.boxStarted = (r, bx) => {
  if (!bx) return "";
  const auto = boxWhole(r?.auto);
  if (auto > 0) return tn("box.startAuto", auto, { credits: boxF(auto) });
  return bx.clear.quote_auto > 0 ? t("box.quoteWillAsk") : "";
};

// ---------------------------------------------------------------- the tasks: what travels beside the envelope
// a page's free added boxes (the GPU job's _free): its added boxes hand, up to the places it has: the ones its boxes
// of fh hold + the ones left (boxLeft); a detail without fu / fh (an older GPU job): up to 3
const boxFreeAdd = (hand, left, held) => Math.min(hand, left + held);
// ... the places page numbers bx have left. A page that came with a project file has those given to it and not used yet
// (bx.op), and one more for a new box while the account has one of the day's pages left (none: the view's own0)
const boxLeft = (bx, more, none) => {
  const n = Math.max(0, BOX_FREE_ADD - boxWhole(bx.fu));
  return Number.isSafeInteger(bx.op) ? Math.min(n, boxWhole(bx.op) + (more && !none ? 1 : 0)) : n;
};
const boxHeld = (bx) => (Array.isArray(bx?.fh) ? bx.fh.map(String) : []);
const boxPlaced = (bx) => (Array.isArray(bx?.lh) ? bx.lh.map(String) : []);
// a line the letterer letters: a source text or a translation, not kept as drawn (the GPU job's _box_page)
const boxIsBox = (src, tr, keep) => !!((src && String(src).trim()) || (tr && String(tr).trim())) && !keep;
// page p's boxes after the edit's units (none: as it is), from the detail's numbers (the GPU job's edit_gate): of',
// hand', held' (its added boxes that hold a free place) and inl' (its lines of lh that are text boxes: they hold a
// confirmed place they used); ➖ removes an added box
function boxAfter(p, bx, units) {
  const fh = new Set(boxHeld(bx)), lh = new Set(boxPlaced(bx)), over = new Map();
  for (const e of Array.isArray(units) ? units : []) if (e && typeof e === "object") over.set(String(e.id), e);
  let of = boxWhole(bx.of), hand = boxWhole(bx.hand), held = fh.size, inl = 0;
  for (const u of Array.isArray(p.units) ? p.units : []) {
    const id = String(u?.id), e = over.get(id) || {};
    const was = boxIsBox(u.src, u.tr, u.keep);
    const now = e.remove === true ? false : boxIsBox(typeof e.src === "string" ? e.src : u.src,
      typeof e.tr === "string" ? e.tr : u.tr, typeof e.keep === "boolean" ? e.keep : u.keep);
    if (was !== now) {
      of += now ? 1 : -1;
      if (u.hand) hand += now ? 1 : -1;
      if (fh.has(id)) held += now ? 1 : -1;
    }
    if (now && lh.has(id)) inl += 1;
  }
  return { of, hand, held, inl };
}
// the page's room for a: the boxes holding a confirmed place they used + the places not used yet (ok - lu) + the free
// part; more = 1 for an added box. A detail without lu / lh (an older GPU job): ok + the free part
const boxRoom = (bx, a, more = 0, none = false) => a.inl + Math.max(0, boxWhole(bx.ok) - boxWhole(bx.lu)) + boxFreeAdd(a.hand + more, boxLeft(bx, more, none), a.held);
// -> the boxes beyond the page's room the edit adds (0 = free), or null when the page has no numbers. The room is the
// one the edit leaves, never the boxes the page had (a box taken away and another lettered in one edit: a price)
function boxEditN(job, fields, none = job?.box?.own0 === 1) {
  const p = (job?.pages || []).find((x) => x && x.name === fields.page), bx = p?.bx;
  if (!bx || !Number.isSafeInteger(bx.of)) return null;
  const more = fields.addbox ? 1 : 0, a = boxAfter(p, bx, fields.units);
  return Math.max(0, a.of + more - boxRoom(bx, a, more, none));
}
// what a paid edit of n boxes holds (the view's extra {base, per}; box.js extraTerms)
const boxExtraCredits = (box, n) => Math.max(0, Math.ceil((box.extra.base + box.extra.per * n) / 100) - boxWhole(box.credits));
window.boxEditPrice = (job, fields) => {
  if (!boxFeat() || !job?.box?.extra || boxFree("edit", fields)) return null;
  const n = boxEditN(job, fields);
  return n > 0 ? { n, credits: boxExtraCredits(job.box, n) } : null;
};
// ---------------------------------------------------------------- pricing v2: a fix
// the pages a task names (the GPU job's _named_pages): a many-page edit's, a lettering task's, else its one page
function boxNamed(fields) {
  if (Array.isArray(fields.edits)) return fields.edits.map((e) => ({ page: String(e?.page), units: e?.units }));
  if (Array.isArray(fields.pages)) return fields.pages.map((p) => ({ page: String(p) }));   // (a redo of several pages)
  if (fields.letter) return (Array.isArray(fields.letter.pages) ? fields.letter.pages : []).map((x) => ({ page: String(x?.page) }));
  return fields.page ? [{ page: String(fields.page), units: fields.units }] : [];
}
// The free group: what never has a price, whatever the page needs for it (the GPU job says the same of the sealed fields:
// deploy/pipeline.py _Bill.edit_gate, `free`; the Worker lets none of it hold a credit). A page action, the style note, a
// change of the names list alone; ↶ / ↷; "Undo this change" of a marked line (`back`); ➖, an edit that only takes added
// boxes away. Where a page has no saved copy to go back to, it is lettered on the service's own cost
const boxOnlyOut = (fields) => {
  const items = Array.isArray(fields.edits) ? fields.edits : Array.isArray(fields.units) ? [fields] : [];
  return items.length > 0 && !fields.names && !fields.addbox && (fields.what === undefined || fields.what === "edit")
    && items.every((e) => e && !("panels" in e) && Array.isArray(e.units) && e.units.length > 0
      && e.units.every((u) => u && u.remove === true && Object.keys(u).every((k) => k === "id" || k === "remove")));
};
const boxFree = (route, fields) => route === "edit" && ("page_action" in fields || "style_note" in fields || "history" in fields
  || "back" in fields || cloudNamesOnly(fields) || boxOnlyOut(fields));
// ↶ / ↷ {page, history, step?}: what the GPU job's own history plan does (its hist_plan), as the detail tells it
// (pages[].hist.steps; `g` = a change over many pages, one step for all of them). -> {pages}: the pages it moves (the
// page, or every page of its group while the group is whole: each has it as its next step on that side); null when the
// page's arrow has no such step (or not the one the task names)
function boxHistPlan(job, fields) {
  if (fields.history !== "undo" && fields.history !== "redo") return null;
  const back = fields.history === "undo", pages = job?.pages || [];
  const next = (pg) => {
    const h = pg?.hist;
    if (!h || !Array.isArray(h.steps) || !Number.isSafeInteger(h.cursor)) return null;
    return h.steps[back ? h.cursor - 1 : h.cursor] || null;
  };
  const own = pages.find((x) => x && x.name === fields.page), s = next(own);
  if (!s || !!s.undone === back || (fields.step !== undefined && s.id !== fields.step)) return null;
  let group = [own];
  if (typeof s.g === "string" && s.g) {
    const others = pages.filter((x) => x && x !== own && Array.isArray(x.hist?.steps) && x.hist.steps.some((y) => y && y.g === s.g));
    // (as the GPU job's hist_plan: a group page that is locked or that the model owes work moves on its own, later;
    // the clicked page then moves alone)
    if (others.every((x) => next(x)?.g === s.g && !x.hist.locked && !x.hist.pending)) group = [own, ...others];
  }
  return { pages: group.map((x) => x.name) };
}
// a fix's numbers as the GPU job counts them (its fix_gate) -> {p, b, credits, letter}, or null (no fix: a project of
// list v 1, a free task, no page lettered before). p = the named pages already lettered (a many-page edit leaves a
// hidden one as it is), b = their text boxes as the task leaves them (an added box counted; a redo: as they are now)
// less the boxes a paid edit of `extraN` bills on its page; credits = fix + read x p + box x b (at no rate). 🈂 (a redo
// "translate"): only the boxes it translates, and no page where it translates nothing (web/redo_pages.js rpAsks, rpNothing).
// Free: the free group (boxFree), an added box with a free place. A lettering task is a further run: always one.
function boxFixOf(job, route, fields, extraN = 0) {
  const price = boxV2Of(job?.box?.price);
  if (!boxFeat() || !price || (route !== "edit" && route !== "redo")) return null;
  if (boxFree(route, fields) || (fields.addbox && !(extraN > 0))) return null;
  const many = Array.isArray(fields.edits) || Array.isArray(fields.pages), asNow = route === "redo", more = fields.addbox ? 1 : 0;
  const anew = asNow && fields.what === "translate";
  let p = 0, b = 0;
  for (const n of boxNamed(fields)) {
    const pg = (job.pages || []).find((x) => x && x.name === n.page);
    if (!pg || !pg.done || (many && pg.hidden === true) || (anew && rpNothing(pg))) continue;
    const bx = pg.bx && Number.isSafeInteger(pg.bx.of) ? pg.bx : null;
    const typed = anew ? (pg.units || []).filter((u) => u && boxIsBox(u.src, u.tr, u.keep) && !rpAsks(u)).length : 0;
    const of = !bx ? 0 : asNow ? Math.max(0, boxWhole(bx.of) - typed) : boxAfter(pg, bx, n.units).of;
    p += 1;
    b += Math.max(0, of + more - (n.page === fields.page ? extraN : 0));
  }
  const letter = !!fields.letter;
  if (!p && !letter) return null;
  return { p, b, credits: price.fix + price.read * p + price.box * b, letter };
}
// the fix's line in its confirmed form: "This fix: 1 page × 3 + 7 text boxes × 2 + 40 fixed setup = 57 credits"
function boxFixText(fx, price) {
  const parts = [];
  if (fx.p > 0) parts.push(tn("box.fixPages", fx.p, { pages: boxF(fx.p), read: boxF(price.read) }));
  if (fx.b > 0) parts.push(tn("box.fixBoxes", fx.b, { boxes: boxF(fx.b), box: boxF(price.box) }));
  parts.push(t("box.fixSetup", { fix: boxF(price.fix) }));
  return tn(fx.letter && !fx.p ? "box.fixLetter" : "box.fixLine", fx.credits, { parts: parts.join(" + "), credits: boxF(fx.credits) });
}
// what an edit / a redo costs as the form now stands (a paid edit's boxes and a fix together), 0 when it is free
function boxEditCost(job, route, fields) {
  const ex = route === "edit" && (fields.units || fields.addbox) ? window.boxEditPrice(job, fields) : null;
  const fx = boxFixOf(job, route, fields, ex ? ex.n : 0);
  return (ex ? ex.credits : 0) + (fx ? fx.credits : 0);
}
window.boxEditCost = boxEditCost;
// 🔍 a change over many pages (Replace all) is one undo step for all of its pages: a project of price list v2 on this
// service (the GPU job keeps each page's saved page and makes their steps one group; web/find.js says so first)
window.boxManyOneStep = (job) => !!boxFeat() && !!boxV2Of(job?.box?.price);
// ☑ "Undo this change" of a marked line goes as what it is (`back`) on such a project: free (web/marks_cloud.js undoLine)
window.boxLineBack = (job) => !!boxFeat() && !!boxV2Of(job?.box?.price);
// an edit / a redo of a project that is not the open one (the person's AI agent works in another than the one on the
// screen): the project read as the page reads the open one, so its price is counted, asked and sent the same way. One
// that does not open here is refused before anything is sent: the GPU job would refuse the task without its price, for
// one of the day's tasks and a started card. (The free group has no price: nothing to read)
async function boxReadOther(id) {
  const j = await cloudJob(id);
  if (j.lock) throw cryptErr(j.lock);
  if (j.box && !j.pages.length)
    throw Object.assign(new Error(t("code.server_error")), { status: 503, body: { code: "server_error",
      error: "the project could not be read in the tab, so the price of this change is not known: nothing was sent; try again in a moment" } });
  return j;
}
// ---- the price question: one window of the app, before anything is sent. In it: the price in words; under it, where more
// changes could still go into the same start, the reminder to make them all first (the other button then says "Keep
// editing"); Start with the sum on it. says = the texts in order, each a function (a language switch rewords them); more
// = the fixed setup the reminder names (0 = no reminder). -> true: Start; false: the other button, Esc, the browser's
// Back, a press beside the window, the session's end. One at a time: a second question (the person's AI agent works in
// the same tab) waits for the first one's answer
const BOX_ASK = { line: Promise.resolve(), yes: false };
window.boxAsking = () => { const box = document.getElementById("box-ask"); return !!box && !box.hidden; };
function boxAskPaid(says, credits, more = 0) {
  const epoch = CLOUD.epoch, turn = BOX_ASK.line.then(() => CLOUD.epoch === epoch && boxAskShow(says, credits, more));
  BOX_ASK.line = turn.catch(() => false);
  return turn;
}
function boxAskShow(says, credits, more) {
  let box = document.getElementById("box-ask");
  if (!box) {
    box = document.createElement("div"); box.id = "box-ask"; box.className = "overlay"; box.hidden = true;
    document.body.appendChild(box);
  }
  const make = (tag, cls, id, say) => { const el = document.createElement(tag); el.className = cls; el.id = id; tSay(el, say); return el; };
  const texts = says.map((say, i) => make("p", "box-ask-p", "box-ask-p" + i, say));
  if (more > 0) texts.push(make("p", "box-quote-note box-ask-more", "box-ask-more", () => t("app.moreFirst", { fix: boxF(more) })));
  const no = make("button", "ghost", "box-ask-no", () => t(more > 0 ? "app.moreFirstBack" : "whoc.cancel"));
  const go = make("button", "primary", "box-ask-go", () => t("app.moreFirstGo") + " · " + tn("acct.credits", credits, { credits: boxF(credits) }));
  no.type = go.type = "button";
  const foot = document.createElement("div"), win = document.createElement("div");
  foot.className = "box-quote-go"; foot.append(no, go);
  win.className = "overlay-box box-quote-in box-ask-in"; win.append(...texts, foot);
  win.setAttribute("role", "alertdialog"); win.setAttribute("aria-modal", "true"); win.setAttribute("aria-labelledby", texts[0].id);
  if (texts.length > 1) win.setAttribute("aria-describedby", texts.slice(1).map((el) => el.id).join(" "));
  box.replaceChildren(win);
  return new Promise((done) => {
    const since = performance.now(), word = () => { if (MG.applyRun) lnApplySet(); };   // (💾 Apply says "Lettering…" once Start was pressed, not while it is asked)
    BOX_ASK.yes = false;
    box.onclick = (e) => {
      if (e.detail > 0 && performance.now() - since < 400) return;   // (the second press of a double click that opened the window answers nothing)
      if (e.target === go) BOX_ASK.yes = true;
      if (e.target === go || e.target === no || e.target === box) ovClose("box-ask");
    };
    OV.onClose["box-ask"] = () => { box.onclick = null; box.replaceChildren(); word(); done(BOX_ASK.yes); };
    ovOpen("box-ask", true);
    word();
  });
}
// the tasks of one press (marks_cloud.js redoApp: one, more only where the sealed task's limits want it), each an edit's
// fields that adds no text box: ONE question with the whole price, before anything is sent (Cancel throws) -> [{fields,
// clear}] as cloudTask takes them (boxTaskAdd asks nothing more for a task that brings its numbers)
window.boxTasksAsk = async (job, list) => {
  const fixes = list.map((fields) => boxFixOf(job, "edit", fields));
  const all = fixes.filter(Boolean), sum = (k) => all.reduce((n, fx) => n + fx[k], 0), price = job?.box?.price;
  if (all.length && !(await boxAskPaid([() => boxFixText({ p: sum("p"), b: sum("b"), credits: sum("credits") }, { ...price, fix: price.fix * all.length }),
    () => t("box.fixGo")], sum("credits")))) throw boxCancelled();
  return list.map((fields, i) => {
    const fx = fixes[i];
    return fx ? { fields: { ...fields, fix_ok: { p: fx.p, b: fx.b } }, clear: { fix: { p: fx.p, b: fx.b, credits: fx.credits } } }
      : { fields, clear: null };
  });
};
// a redo's price for the box that asks (web/redo_pages.js): {fields, clear} as cloudTask takes them (boxTaskAdd asks nothing
// more for a task that brings its numbers) and `text`, the price in words; no price = the fields as they are, text ""
window.boxRedoPrice = (job, fields) => {
  const fx = boxFixOf(job, "redo", fields);
  if (!fx) return { fields, clear: null, text: "" };
  return { fields: { ...fields, fix_ok: { p: fx.p, b: fx.b } }, clear: { fix: { p: fx.p, b: fx.b, credits: fx.credits } },
    text: boxFixText(fx, job.box.price) };
};
// cloud.js cloudTask, before the envelope is sealed: -> {fields, clear}
// (here: the project as the page showed it when the task was pressed: ▶ Continue goes with that price, also when the
// project was read again since or another one is open by now)
window.boxTaskAdd = async (id, route, fields, clear, here = null) => {
  if (!boxFeat()) return { fields, clear };
  const open = (route === "resume" && here) || boxJob(id), other = !open && (route === "edit" || route === "redo") && !boxFree(route, fields);
  const job = other ? await boxReadOther(id) : open;
  if (!job?.box) return { fields, clear };
  if (route === "resume" && !(clear && ("quote" in clear || "next" in clear))) {
    const next = boxNext(clear?.translator === "gemma" ? job.box.next_switch : job.box.next);
    // (the start again, after one that failed before a page was read: its limit goes with it, as with the start; boxHeadRender says it)
    const L = next && !clear?.translator && next.up_to !== 0 ? boxWhole(job.box.limit) : 0;
    if (L > 0) fields = { ...fields, quote_auto: L };
    if (next) clear = { ...(clear || {}), next, ...(L > 0 ? { quote_auto: L } : {}) };
  }
  if ((route === "edit" || route === "redo") && !clear?.extra && !clear?.fix) {
    const ex = route === "edit" && (fields.units || fields.addbox) ? window.boxEditPrice(job, fields) : null;
    const fx = boxFixOf(job, route, fields, ex ? ex.n : 0);
    const says = [], all = (ex ? ex.credits : 0) + (fx ? fx.credits : 0);
    // (a page that came with a project file: a free place is there, but none of the account's pages of the day)
    const today = !!ex && boxEditN(job, fields, false) < ex.n;
    if (today) says.push(() => tn("box.addedToday", ex.n, { boxes: boxF(ex.n), credits: boxF(ex.credits) }));
    else if (ex) says.push(() => tn("box.editPaid", ex.n, { boxes: boxF(ex.n), free: boxF(BOX_FREE_ADD), credits: boxF(ex.credits) }));
    if (fx) says.push(() => boxFixText(fx, job.box.price), () => (ex ? tn("box.fixGoAll", all, { credits: boxF(all) }) : t("box.fixGo")));
    if (says.length && other) says.unshift(() => job.title || id);   // (which project: it is not the one on the screen)
    const part = KP_TASKS.get(fields);   // (💾 Apply over several pages: which go now, which stay for the next one)
    if (says.length && part?.rest) { says.unshift(() => lnT("part", part)); part.said = true; }
    // the reminder: at 💾 Apply alone (every other change is a task of its own: nothing more fits into its start), and only
    // where one start takes every page's changes (with a page that has a price of its own, a second one follows anyway)
    const more = part && !part.rest && fx && !ex && kpOn() ? job.box.price.fix : 0;
    if (says.length && !(await boxAskPaid(says, all, more))) throw boxCancelled();
    if (ex) {
      fields = { ...fields, extra_ok: { n: ex.n } };
      clear = { ...(clear || {}), extra: { n: ex.n, credits: ex.credits } };
    }
    if (fx) {
      fields = { ...fields, fix_ok: { p: fx.p, b: fx.b } };
      clear = { ...(clear || {}), fix: { p: fx.p, b: fx.b, credits: fx.credits } };
    }
  }
  return { fields, clear };
};
// cloud.js cloudTask, a refusal: the hold or the price moved since it was shown -> {fields, clear} with the numbers of
// now after the person said yes (Cancel throws), or null (not this page's to ask: the caller shows the refusal)
window.boxTaskAgain = async (id, route, fields, clear, e) => {
  if (!boxFeat() || e?.status !== 409) return null;
  const code = e.body?.code;
  // (also when the view had no numbers to send: the Worker wants them for every start / plain ▶ Continue / switch)
  if (code === "hold_changed" && (route === "start" || route === "resume") && !(clear && "quote" in clear)) {
    const s = boxNext(e.body);
    if (!s) return null;
    const row = boxJob(id) ? null : MG.jobs.find((x) => x.id === id);   // (which project: it is not the one on the screen)
    if (!confirm((row ? mgName(row) + "\n\n" : "") + boxHoldText(s))) throw boxCancelled();
    return { fields, clear: { ...(clear || {}), next: s } };
  }
  // (pricing v2: the Worker's answer for a fix names its p and b; a paid edit's names n)
  const fixed = clear?.fix && e.body?.p === clear.fix.p && e.body?.b === clear.fix.b;
  if (code === "quote_changed" && fixed && Number.isSafeInteger(e.body?.credits)) {
    const credits = e.body.credits, all = credits + (clear.extra ? clear.extra.credits : 0);
    if (!(await boxAskPaid([() => tn("box.editPriceChanged", all, { credits: boxF(all) })], all))) throw boxCancelled();
    return { fields, clear: { ...clear, fix: { p: clear.fix.p, b: clear.fix.b, credits } } };
  }
  if (code === "quote_changed" && clear?.extra && !fixed && Number.isSafeInteger(e.body?.credits)) {
    const credits = e.body.credits, all = credits + (clear.fix ? clear.fix.credits : 0);
    if (!(await boxAskPaid([() => tn("box.editPriceChanged", all, { credits: boxF(all) })], all))) throw boxCancelled();
    return { fields, clear: { ...clear, extra: { n: clear.extra.n, credits } } };
  }
  return null;
};
// cloud.js cloudTask, the refusal "not enough credits" of a change somebody made in this tab: the account box says how many are
// missing and when the free ones come back, as for a new project; nothing was sent, what was typed stays. The person's AI agent
// gets the refusal itself, and so do the price window and the start, which open the account box themselves. -> was it opened?
window.boxTaskShort = (route, fields, clear, e) => {
  if (!boxFeat() || e?.status !== 402 || e.body?.code !== "not_enough_credits" || fields?.who === "agent") return false;
  if (!["edit", "redo", "resume"].includes(route) || (clear && "quote" in clear)) return false;
  acctShow({ credits: boxWhole(e.body.credits), left: boxWhole(e.body.available), from: "fix" }); cloudAcctLoad();
  return true;
};
// translator.js trAct("gemma"), before anything is sent: the switch to Gemma 4 holds the view's next_switch, so it is
// asked first with those numbers. The Worker keeps the confirmed boxes at the rate they were confirmed at (box.js
// rule (c)), which the question says. -> the {credits, up_to} the person saw (yes, or nothing to ask: no hold; up_to 0:
// the Worker's 402 opens the account box), which trAct sends as the clear `next` itself, so a view refreshed before the
// send cannot send other numbers (they get 409 hold_changed and are asked again); false: Cancel, nothing sent;
// true: no numbers (not the box rule)
window.boxSwitchAsk = (j) => {
  const s = boxFeat() && j?.box ? boxNext(j.box.next_switch) : null;
  if (!s) return true;
  if (s.credits <= 0 || s.up_to === 0) return s;
  return confirm(s.up_to ? tn("box.switchHoldUpTo", s.up_to, { pages: boxF(s.up_to), credits: boxF(s.credits) })
    : tn("box.switchHold", s.credits, { credits: boxF(s.credits) })) ? s : false;
};
// app.js api(): a code whose words differ under the box rule (credits, not pages)
window.boxCodeKey = (code) => (boxFeat() && code === "continue_needs_credits" ? "box.continueNeedsCredits" : "");
// cloud.js cloudErrText: an edit refused while the project waits for its quote
window.boxErrText = (j) => (boxFeat() && j?.state === "awaiting" && j.error_code === "quote_needed" ? t("box.editBeforeQuote") : "");

// ---------------------------------------------------------------- 🈯 the answer on the page language (web/lang_ask.js)
// It holds what the start held (the view's `next`), with the limit the start was agreed at (`agreed`), so its price is said
// only where it differs from that: the start of an archive or a strip was agreed as "up to N pages". -> the lines
window.boxAnswerText = (j) => {
  const b = boxFeat() && j?.box, s = b ? boxNext(b.next) : null, was = b ? b.agreed : null;
  if (!s || (was && was.credits === s.credits && was.up_to === s.up_to)) return [];
  const v2 = boxV2Of(b.price), pct = boxPct(j.options?.translator === "hy4"), n = boxWhole(j.n_pages), setup = v2 ? v2.setup : 0;
  const sum = Math.max(1, Math.ceil((pct * b.price.read * n) / 100) + setup), L = Math.min(boxWhole(was?.auto), Math.max(0, boxWhole(CLOUD.acct?.available) - s.credits));
  return [n > 0 && s.up_to === null && sum === s.credits ? tn("box.startRead" + (v2 ? "V2" : ""), n, { pages: boxF(n), read: boxF(Math.round(b.price.read * pct) / 100),
    setup: boxF(setup), credits: boxF(s.credits) }) : boxHoldText(s), ...(L > 0 ? [tn("box.startLimit", L, { credits: boxF(L) })] : [])];
};
// what travels with it: {sealed, clear} beside its sealed page_lang
window.boxAnswer = (j) => {
  const next = boxNext(j.box?.next), L = boxWhole(j.box?.agreed?.auto), auto = L > 0 ? { quote_auto: L } : {};
  return { sealed: auto, clear: { lang: 1, ...(next ? { next } : {}), ...auto } };
};

// ---------------------------------------------------------------- the labels: ▶ Continue, 💾 Apply, + Text box
function boxResumeLabel(j) {
  const b = document.getElementById("mg-resume"), span = b?.querySelector("span"), ico = b?.querySelector("svg");
  if (!span) return;
  const next = boxFeat() && j?.box ? boxNext(j.box.next) : null;
  if (!next) {
    if (span.dataset.boxI18n) { span.setAttribute("data-i18n", span.dataset.boxI18n); delete span.dataset.boxI18n; span.textContent = t("view.resume"); }
    if (ico) ico.hidden = false;
    return;
  }
  if (span.hasAttribute("data-i18n")) { span.dataset.boxI18n = span.getAttribute("data-i18n"); span.removeAttribute("data-i18n"); }
  const narrow = typeof matchMedia === "function" && matchMedia("(max-width: 600px)").matches;
  span.textContent = next.up_to ? (narrow ? t("box.continueGoUpToShort", { credits: boxF(next.credits) })
    : tn("box.continueGoUpTo", next.up_to, { credits: boxF(next.credits), pages: boxF(next.up_to) }))
    : tn("box.continueGo", next.credits, { credits: boxF(next.credits) });
  if (ico) ico.hidden = true;   // (the label begins with ▶)
}
// 💾 Apply (lines.js): the price of the edit as the form now stands, where it costs credits
window.boxApplyLabel = () => kpLabel();   // (web/collect.js: the word, the pages, the price)
// what 💾 Apply costs: the edit it would send now (web/collect.js kpPlan; only a drawing changed: none, so no price). A paid
// edit's boxes and, pricing v2, the fix of a lettered page: together. The view has no `extra` while the project is being
// worked on: the fix's price shows all the same, never a plain "Apply" for an edit that costs credits
window.boxApplyCost = (fields) => (MG.job?.box ? boxEditCost(MG.job, "edit", fields) : 0);
window.boxApplyPaid = (cost) => tn("box.applyPaid", cost, { credits: boxF(cost) });
// + Text box (missed.js): the toolbar button and the card's Add, where one more box on this page costs credits
window.boxAddLabel = (el, p, short) => {
  if (!el || !p) return;
  const cost = MG.job?.box?.extra ? boxEditCost(MG.job, "edit", { page: p.name, addbox: {} }) : 0;
  if (cost > 0) el.textContent = tn(short ? "box.addPaidShort" : "box.addPaid", cost, { credits: boxF(cost) });
};

// ---------------------------------------------------------------- the open project: banner, lines, the final charge
// (one that does not open in this browser asks for no price here: j.lock)
const boxWaits = (j) => !!(j?.box?.quote && !j.lock && j.state === "awaiting" && j.note_code === "quote");
// the quote rest lets pages be hidden (projects.js mgCloudUnfinished): the Worker takes a page action while it waits
window.boxQuoteRest = boxWaits;
// the project's line in the account history (settled: final + what came back), fetched once per state of the project
function boxFinalOf(j) {
  const key = `${j.id}|${j.rev}|${j.state}`;
  if (BOXC.histKey !== key && !BOXC.histBusy && Date.now() - BOXC.histAt > 3000) {
    const me = BOXC.histBusy = {}; BOXC.histKey = key;
    api("/api/account/history").then((h) => { if (BOXC.histBusy === me) BOXC.hist = h; }, () => {}).finally(() => {
      if (BOXC.histBusy !== me) return;   // (the account left the page meanwhile)
      BOXC.histBusy = null; BOXC.histAt = Date.now(); if (MG.job?.id === j.id) boxHeadRender(MG.job); });
  }
  const h = BOXC.hist, line = (h?.projects || []).find((x) => x && x.project === j.id && x.unit === "credit");
  if (!line || line.status !== "settled" || line.final === null || line.final === undefined) return null;
  const back = (h.ledger || []).filter((x) => x && x.project === j.id && x.kind === "release")
    .reduce((s, x) => s + boxWhole(x.credits) + boxWhole(x.free_credits), 0);
  return { credits: boxWhole(line.final), back };
}
function boxHeadRender(j) {
  const box = document.getElementById("box-head");
  if (!box) return;
  const b = boxFeat() && j?.box ? j.box : null;
  const parts = [], shut = window.pwHeadBanner?.(j) || "";   // (what opens it here: keys.js)
  if (shut) parts.push(shut);
  if (b && boxWaits(j)) {
    const q = b.quote;
    parts.push(`<div class="box-banner"><span>${esc(tn("box.quoteBanner", q.new, { credits: boxF(q.credits), boxes: boxF(q.new) }))}</span>
      <button type="button" class="primary sm" id="box-quote-open">${esc(t("box.quoteTitle"))}</button></div>`);
  }
  // the limit ▶ Continue holds beside its number (boxTaskAdd), in the start's own words
  if (b && boxWhole(b.limit) > 0 && document.getElementById("mg-resume")?.hidden === false)
    parts.push(`<p class="mg-hint">${esc(tn("box.startLimit", b.limit, { credits: boxF(b.limit) }))}</p>`);
  // (a project started in an earlier month whose next step costs credits: bought ones pay for it)
  if (b && b.old === true) parts.push(`<p class="mg-hint">${esc(t("box.oldBought"))}</p>`);
  if (b && boxWhole(b.failed_pages) > 0) parts.push(`<p class="mg-hint">${esc(tn("box.cardFailedBack", b.failed_pages, { pages: boxF(b.failed_pages) }))}</p>`);
  const fin = b && j.state === "done" && !mgJobActive(j) ? boxFinalOf(j) : null, end = document.getElementById("mg-src-final");
  if (end) { end.hidden = !fin; end.textContent = fin ? t("box.cardFinal", { credits: boxF(fin.credits), back: boxF(fin.back) }) : ""; }   // (behind the arrow "Source")
  box.hidden = !parts.length;
  // written only when it says something else: the head is drawn every 2 s while any project is at work, and a button
  // replaced between press and release takes the press with it. Another project's button is another one
  const html = parts.join(""), key = `${j?.id || ""}|${html}`;
  if (BOXC.headHtml === key && box.childElementCount === parts.length) return;
  BOXC.headHtml = key; box.innerHTML = html;
  const open = document.getElementById("box-quote-open"), here = document.getElementById("box-open-here");
  if (open) open.onclick = () => boxQuoteOpen();
  if (here) here.onclick = () => pwShow("open");
}
// projects.js mgRenderHead
window.boxRender = () => {
  const j = MG.job;
  boxResumeLabel(j);
  boxHeadRender(j);
  window.boxApplyLabel();
  const q = document.getElementById("box-quote");
  if (q && !q.hidden && BOXC.quoteOf === j.id && boxHideRuns(j)) return;   // (a page is being hidden: the window waits for the new price)
  if (q && !q.hidden && (!boxWaits(j) || BOXC.quoteOf !== j.id)) ovClose("box-quote", false);   // the quote was confirmed or changed elsewhere, or another project is open by now
};
// the account leaves the page (projects.js mgWipe): nothing of its prices stays
window.boxWipe = () => {
  Object.assign(BOXC, { hist: null, histAt: 0, histKey: "", histBusy: null, headHtml: "", quoteOf: "", quoteAsks: "", quoteOpen: "", hides: null, quoteShort: false });
  const q = document.getElementById("box-quote"); if (q) { ovClose("box-quote", false); q.replaceChildren(); }
};

// ---------------------------------------------------------------- the quote dialog
function boxQuoteBox() {
  let box = document.getElementById("box-quote");
  if (!box) {
    box = document.createElement("div"); box.id = "box-quote"; box.className = "overlay"; box.hidden = true;
    document.body.appendChild(box);
    box.addEventListener("click", (e) => { if (e.target === box) ovClose("box-quote"); });
    OV.onClose["box-quote"] = () => { BOXC.hides = null; };   // (put away while a page is being hidden: it does not come back by itself)
  }
  return box;
}
function boxQuoteRender(note = "") {
  const box = boxQuoteBox(), j = MG.job, b = j?.box, q = b?.quote;
  if (!q) { if (!box.hidden) ovClose("box-quote", false); return; }
  BOXC.quoteOf = j.id;
  // a project started in an earlier month is paid from bought credits only: the balance is those
  const old = b.old === true;
  const avail = boxQuoteAvail(b), lacks = Math.max(0, q.credits - avail);
  // too few by the balance this page has: asked anew first (boxQuoteOpen), meanwhile neither "You need" nor a button to buy;
  // no answer (quoteOpen): the old number says nothing, the button works and the Worker decides (402: the account box)
  const asks = lacks > 0 && BOXC.quoteAsks === j.id, open = lacks > 0 && !asks && BOXC.quoteOpen === j.id, short = asks || open ? 0 : lacks;
  BOXC.quoteAvail = avail;
  // the pages with boxes beyond their room (what this confirm translates on them), each with 🙈
  const pages = (j.pages || []).map((p) => {
    const a = p.bx ? boxAfter(p, p.bx) : null;
    return { name: p.name, n: a ? Math.max(0, a.of - boxRoom(p.bx, a)) : 0 };
  })
    .filter((p) => p.n > 0);
  const lines = boxQuoteLines(q, b.price), sofar = boxWhole(b.credits);
  const sells = cloudPacks().length > 0;   // no pack on sale: no button that leads to none, the line of the account box
  const more = !!box.querySelector(".box-quote-more")?.open;   // (drawn again while it is open: the open part stays open)
  const works = BOXC.hides?.id === j.id;   // (a page is being hidden: nothing to press but Later)
  BOXC.quoteShort = short > 0;
  box.innerHTML = `<div class="overlay-box box-quote-in" role="dialog" aria-modal="true" aria-labelledby="box-quote-h2">
    <div class="overlay-head"><h2 id="box-quote-h2">${esc(t("box.quoteTitle"))}</h2></div>
    ${note ? `<p class="box-quote-note" role="status">${esc(note)}</p>` : ""}
    <div class="box-quote-lines">
      <div>${esc(tn("box.quoteSoFar", sofar, { credits: boxF(sofar) }))}</div>
      ${lines.length ? `<table class="box-quote-table"><thead><tr><td></td><th scope="col">${esc(t("box.quoteColCredits"))}</th></tr></thead>
        <tbody>${lines.map((l) => `<tr><td>${esc(l.label)}</td><td class="box-quote-cr">${esc(boxF(l.credits))}</td></tr>`).join("")}</tbody></table>` : ""}
      <div class="box-quote-total"><b>${esc(tn("box.quoteTotal", q.credits, { credits: boxF(q.credits) }))}</b></div>
      ${short ? `<div class="danger-text">${esc(tn("box.quoteShort", short, { short: boxF(short) }))}</div>${sells ? "" : `<div>${esc(t("acct.buySoon"))}</div>`}`
        : asks || open ? "" : `<div>${esc(t("box.quoteBalance", { available: boxF(avail), left: boxF(avail - q.credits) }))}</div>`}
    </div>
    ${old ? `<p class="box-quote-note">${esc(t("box.oldBought"))}</p>` : ""}
    <p class="mg-hint">${esc(t("box.quoteNoRefund"))}</p>
    ${short ? `<p class="mg-hint">${esc(boxMonthReset(sells && !old))}</p>` : ""}
    ${pages.length ? `<details class="box-quote-pages"${short ? " open" : ""}><summary>${esc(t("box.quotePerPage"))}</summary>
      <p class="mg-hint">${esc(t("box.quoteHideHint"))}</p>
      <ul>${pages.map((p) => `<li><span>${esc(mgPageName(p.name))} · ${esc(tn("box.quoteLineText", p.n, { boxes: boxF(p.n) }))}</span>
        <button type="button" class="ghost sm" data-box-hide="${esc(p.name)}"${works ? " disabled" : ""}>${esc(t("pgact.hide"))}</button></li>`).join("")}</ul></details>` : ""}
    <details class="box-quote-pages box-quote-more"${more ? " open" : ""}><summary>${esc(t("rf.details"))}</summary>
      <p class="mg-hint">${esc(t("box.quoteUpper"))} ${esc(t("box.quoteFree"))}</p>
      ${short ? "" : `<p class="mg-hint">${esc(boxMonthReset(sells && !old))}</p>`}
      ${lines.length && q.round ? `<p class="mg-hint">${esc(t("box.quoteRounded"))}</p>` : ""}</details>
    <div class="box-quote-go">
      ${works ? `<button type="button" class="primary" disabled>${esc(t("key.working"))}</button><span class="rd-sr" role="status">${esc(t("key.working"))}</span>`
        : short ? (sells ? `<button type="button" class="primary" id="box-quote-buy">${esc(t("box.quoteBuy"))}</button>` : "")
        : `<button type="button" class="primary" id="box-quote-go"${asks ? " disabled" : ""}>${esc(tn("box.quoteGo", q.credits, { credits: boxF(q.credits) }))}</button>`}
      <button type="button" class="ghost" id="box-quote-later">${esc(t("box.quoteLater"))}</button></div></div>`;
  box.querySelector("#box-quote-later").onclick = () => ovClose("box-quote");
  const go = box.querySelector("#box-quote-go");
  if (go) go.onclick = () => boxQuoteConfirm(go, q);   // (the price on this button, whatever was read since)
  const buy = box.querySelector("#box-quote-buy");
  if (buy) buy.onclick = () => { ovClose("box-quote", false); acctShow({ credits: q.credits, left: avail, from: boxFrom(j) }); };
  box.querySelectorAll("[data-box-hide]").forEach((el) => el.onclick = () => boxQuoteHide(el, el.dataset.boxHide));
}
// which way out the account box names beside buying (boxAcctMsg): pages of this project can be hidden, or there is none
const boxFrom = (j) => ((j?.pages || []).length > 1 ? "quote" : "fix");
// what this project can be paid from (one started in an earlier month: bought credits only)
const boxQuoteAvail = (b) => (b.old === true ? boxWhole(Number(CLOUD.acct?.credits)) : boxWhole(CLOUD.acct?.available));
// the open window drawn again, the focus where it was
function boxQuoteAgain() {
  const box = boxQuoteBox(), el = box.contains(document.activeElement) ? document.activeElement : null, at = el?.id;
  const folds = () => [...box.querySelectorAll("summary")], k = el ? folds().indexOf(el) : -1;
  const per = () => box.querySelector(".box-quote-pages:not(.box-quote-more)"), wide = !!per()?.open, top = box.firstElementChild?.scrollTop || 0, short = BOXC.quoteShort;
  boxQuoteRender(box.querySelector(".box-quote-note[role=status]")?.textContent || "");
  if (box.hidden) return;
  if (per() && (wide || short)) per().open = wide;
  if (box.firstElementChild) box.firstElementChild.scrollTop = top;
  // (never onto the button that pays: a key meant for "Per page" or "Buy credits" would press it)
  if (el) ((at && document.getElementById(at)) || folds()[k] || box.querySelector("#box-quote-later"))?.focus({ preventScroll: true });
}
const boxQuoteShown = (id) => MG.job?.id === id && BOXC.quoteOf === id && !boxQuoteBox().hidden && !QUOTE_SENT.has(id);
// a newer balance (cloud.js cloudAcctLoad): while a project is read, credits for its text boxes are held too, so the balance
// of a moment ago can be far too low
window.boxQuoteAcct = () => {
  const j = MG.job;
  if (!j?.box?.quote || !boxQuoteShown(j.id)) return;
  const said = BOXC.quoteOpen !== j.id; BOXC.quoteOpen = "";
  if (!said || boxQuoteAvail(j.box) !== BOXC.quoteAvail) boxQuoteAgain();
};
function boxQuoteOpen(note = "") {
  if (!boxWaits(MG.job)) return;
  const id = MG.job.id;
  const was = CLOUD.acct;
  BOXC.quoteAsks = boxQuoteAvail(MG.job.box) < (MG.job.box?.quote?.credits || 0) ? id : ""; BOXC.quoteOpen = "";
  boxQuoteRender(note);
  ovOpen("box-quote", true);
  if (BOXC.quoteAsks) Promise.race([cloudAcctLoad(), new Promise((r) => setTimeout(r, 6000))]).catch(() => {}).then(() => {
    if (BOXC.quoteAsks !== id) return;
    BOXC.quoteAsks = ""; BOXC.quoteOpen = CLOUD.acct === was ? id : "";
    if (boxQuoteShown(id)) boxQuoteAgain();
  });
  // (a small window: the focus on "Per page" scrolled the price out of view; the window starts at its top)
  for (const b of [boxQuoteBox(), boxQuoteBox().firstElementChild]) if (b) b.scrollTop = 0;
}
window.boxQuoteOpen = boxQuoteOpen;
const QUOTE_SENT = new Set();   // the projects whose confirm is on its way (the window opened again meanwhile has a new button)
async function boxQuoteConfirm(go, q) {
  const j = MG.job;
  if (j?.id !== BOXC.quoteOf) { ovClose("box-quote", false); return; }   // (the price of another project)
  if (!j.box?.quote || go.disabled || QUOTE_SENT.has(j.id)) return;
  const here = () => MG.job?.id === j.id;
  go.disabled = true; QUOTE_SENT.add(j.id);
  try {
    await cloudTask(j.id, "resume", { quote_ok: { n: q.n, a: q.a } }, null, { quote: { n: q.n, a: q.a, credits: q.credits } });
  } catch (e) {
    QUOTE_SENT.delete(j.id);
    if (e.stale) return;
    go.disabled = false;
    const c = e.body?.code;
    // the project changed since the quote was shown: the new one, in the dialog
    if (e.status === 409 && c === "quote_changed" && Number.isSafeInteger(e.body?.credits)) {
      const b = e.body;
      j.box = { ...j.box, quote: { n: b.n, a: b.a, new: b.new ?? b.n, new_a: b.new_a ?? b.a, read: b.read ?? 0, credits: b.credits } };
      // (the 409 carries numbers only: the lines come with the project's view; without it, the total alone)
      try { const f = await mgFetch(j.id); if (MG.job === j && f?.box?.quote) j.box = f.box; } catch (e2) { /* the total alone */ }
      if (!here()) { toast(tLater(t, "code.quote_changed"), true); return; }   // (its window went with it)
      boxQuoteRender(t("code.quote_changed"));
      return;
    }
    // not enough credits: the account box says how many and what to do (credits held by running projects: said here)
    if (e.status === 402) {
      ovClose("box-quote", false);
      acctShow(c === "not_enough_credits" ? { credits: boxWhole(e.body?.credits), left: boxWhole(e.body?.available), from: boxFrom(j) } : { none: true });
      cloudAcctLoad();
      return;
    }
    if (!here()) { if (!e.cancelled) toast(() => (typeof cryptText === "function" ? cryptText(e) : e.message), true); return; }
    if (!e.cancelled) boxQuoteRender(typeof cryptText === "function" ? cryptText(e) : e.message);
    // (confirmed in another window: the project as it is now, which closes this one)
    if (e.status === 409 && MG.job === j) mgOpen(j.id, true).catch(() => {});
    return;
  }
  if (BOXC.quoteOf === j.id) ovClose("box-quote", false);
  toast(tLater(t, "toast.resumed"), false, 5000);
  try { await mgLoad(); if (here()) await mgOpen(j.id, true); } catch (e) { /* the poll follows the task */ }
  finally { QUOTE_SENT.delete(j.id); }
  cloudAcctLoad();
}
async function boxQuoteHide(el, name) {
  const id = BOXC.quoteOf, j = MG.job;
  if (el.disabled || j?.id !== id || BOXC.hides) return;
  const row = [...boxQuoteBox().querySelectorAll("[data-box-hide]")].indexOf(el);
  const me = BOXC.hides = { id, name, row, rev: Number(j.rev || 0), sent: false, seen: false };
  boxQuoteAgain();
  try { await cloudPageAct(id, name, "hide"); me.sent = true; }
  catch (e) {
    if (BOXC.hides === me) { BOXC.hides = null; if (boxQuoteShown(id)) { boxQuoteAgain(); boxHideFocus(row); } }
    if (!e.stale) toast(() => (typeof cryptText === "function" ? cryptText(e) : e.message), true); return;
  }
  try { await mgLoad(); if (MG.job?.id === id) await mgOpen(id, true); } catch (e) { /* the poll follows the task */ }
}
/** A page is being hidden from the price window (boxRender, at every new state of the project): the window stays, and is drawn
 * once more with the new price when that is there. -> true while it waits for it */
function boxHideRuns(j) {
  const h = BOXC.hides; if (h?.id !== j.id) return false;
  if (!boxWaits(j)) { h.seen = true; if (h.sent && !mgJobActive(j)) BOXC.hides = null; return !!BOXC.hides; }   // (it ended another way: the window closes)
  if (!h.seen && j.pages.some((p) => p.name === h.name) && Number(j.rev || 0) <= h.rev) return true;
  BOXC.hides = null; boxQuoteAgain(); boxHideFocus(h.row);
  return true;
}
// the keyboard stays in the list: on the page that took the place of the hidden one
function boxHideFocus(row) {
  const box = boxQuoteBox(), all = box.querySelectorAll("[data-box-hide]"), on = document.activeElement;
  if (row >= 0 && all.length && (!on || on === document.body || on.id === "box-quote-later")) all[Math.min(row, all.length - 1)].focus({ preventScroll: true });
}

// ---------------------------------------------------------------- the account box in credits (cloud.js acctRender)
// a: GET /api/account (under the box rule: `held`, limits.free_credits_per_month); o = {bought, ex (the soonest
// lapsing lot or null)} -> {chip, title, lines (HTML), buyH, pack(k), buyNote}, or null (not the box rule)
// the account button's words for n credits (web/cloud.js acctChip, acctWait)
window.boxChip = (n) => tn("acct.credits", n, { credits: boxF(n) });
window.boxAcct = (a, o) => {
  if (!boxFeat() || !a) return null;
  const max = boxWhole(Number(a.limits?.free_credits_per_month ?? boxFeat().free ?? 0));
  const avail = boxWhole(Number(a.available)), held = boxWhole(Number(a.held)), paid = boxWhole(Number(a.paid_credits ?? a.credits));
  const ex = o.ex;
  const exVars = ex ? { n: boxF(ex.credits), date: fmtDay(ex.on), days: boxF(ex.days) } : null;
  queueMicrotask(boxFormTexts);   // (the New project form's numbers follow what the account has)
  return { chip: window.boxChip(avail),
    num: acctPut(tn("acct.available", avail, { credits: ACCT_AT }), boxF(avail)),
    free: t("acct.freeMonth", { left: boxF(boxWhole(Number(a.free_left))), free: boxF(max) }),
    bought: o.bought ? esc(t("acct.bought", { credits: buyWord(paid, boxF(paid)) })) : "",
    lines: [
      held > 0 ? esc(tn("acct.heldCredits", held, { credits: boxF(held) })) : "",
      ex ? `<span class="exp-line">${esc(tn(Number(ex.days) === 0 ? "acct.expLineToday" : "acct.expLine", Number(ex.credits), exVars))}</span>` : "",
      // (once: while the box says why it opened, the date is in that message)
      a.free_back && max && !CLOUD.need ? esc(tn("acct.freeBack", max, { free: boxF(max), date: fmtDay(a.free_back) })) : "",
      esc(tCount("cloud.perProject", { n: boxF(a.limits?.pages_per_job), mb: a.limits?.page_mb }, { n: a.limits?.pages_per_job })),
    ],
    buyH: t("box.quoteBuy"), pack: (k) => tn("acct.credits", Number(k.credits), { credits: boxF(k.credits) }), buyNote: t("acct.buyNote") };
};
// why the box opened, in credits: need = {credits, left} | {none: true} (| {n, left} from a page-rule caller) -> the
// lines, or null (not the box rule)
window.boxAcctMsg = (need, a) => {
  if (!boxFeat() || !need) return null;
  const max = boxWhole(Number(a.limits?.free_credits_per_month ?? boxFeat().free ?? 0));
  const want = boxWhole(Number(need.credits ?? need.n));
  const lines = [need.none || !(want > 0) ? t("acct.noneLeft")
    : t("code.not_enough_credits", { credits: boxF(want), available: boxF(boxWhole(Number(need.left ?? a.available))) })];
  if (a.free_back && max) lines.push(tn("acct.freeBack", max, { free: boxF(max), date: fmtDay(a.free_back) }));
  // (pages cannot be added any more once the price waits: they can be hidden; for a correction there is nothing of the kind)
  const buy = { quote: "acct.buyOrHide", fix: "" }[need.from] ?? "acct.buyOr", last = cloudPacks().length ? buy : "acct.buySoon";
  if (last) lines.push(t(last));
  return lines;
};
// cloud.js cloudCheckFiles: the reading of the pictures the Worker can count, against what the account has -> true
// when the account box opened (not enough), false when it fits, null when this is not the box rule's to say
window.boxCheckFiles = (files, o) => {
  if (!boxFeat() || !CLOUD.acct) return null;
  const a = CLOUD.acct, avail = boxWhole(Number(a.available));
  if (avail < 1) { acctShow({ none: true }); return true; }
  const s = boxStartNext(files, o || (typeof mgFormOptions === "function" ? mgFormOptions() : {}));
  if (s.up_to === 0 || (s.known && s.credits > avail)) { acctShow({ credits: s.credits, left: avail }); return true; }
  return false;
};

// ---------------------------------------------------------------- the limit (⚙ Settings and the quote dialog)
// a whole number 0 … 1,000,000 from a field, or null
function boxLimitOf(v) {
  const s = String(v ?? "").trim();
  if (!/^\d{1,7}$/.test(s)) return null;
  const n = Number(s);
  return n <= 1000000 ? n : null;
}
const boxLimitSavedText = (n) => (n > 0 ? tn("box.limitSaved", n, { credits: boxF(n) }) : t("box.limitSavedOff"));
async function boxLimitSave(v) {
  const n = boxLimitOf(v);
  if (n === null) { toast(tLater(t, "box.limitHint"), true); return; }
  try { APP.settings = await putJSON("/api/settings", { form: { quote_limit: n } }); toast(tLater(boxLimitSavedText, n), false, 7000); }
  catch (e) { if (!e.stale) toast(tLater(t, "toast.saveFail", { msg: e.message }), true); }
}
window.boxSetRender = () => {
  const row = document.getElementById("box-set-row");
  if (!row) return;
  row.hidden = !boxFeat();
  if (row.hidden) { row.innerHTML = ""; return; }
  row.innerHTML = `<label for="set-quote-limit">${esc(t("box.limitLabel"))}</label>
    <input type="number" id="set-quote-limit" min="0" max="1000000" step="1" inputmode="numeric" value="${boxLimit()}">
    <div class="hint">${esc(t("box.limitHint"))}</div><div class="hint">${esc(t("box.limitOnce"))}</div>`;
};
// app.js settingsSave: the limit to save, or null (not shown, or not a whole number in range: left as saved)
window.boxSetValue = () => {
  const el = document.getElementById("set-quote-limit");
  return boxFeat() && el && !document.getElementById("box-set-row").hidden ? boxLimitOf(el.value) : null;
};
// app.js settingsSave, after the save: the limit's own line when it changed (else "")
window.boxSetSavedText = (was) => {
  const n = boxLimit();
  return boxFeat() && n !== (Number.isSafeInteger(was) ? was : 0) ? boxLimitSavedText(n) : "";
};
