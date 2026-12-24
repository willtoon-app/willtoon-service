// SPDX-License-Identifier: AGPL-3.0-only
// The box rule (2026-12-10): a project is priced in credits — PRICE_READ_CREDITS for a page that was read (found, read,
// cleared) and PRICE_BOX_CREDITS for a text box lettered with a translation; a sign / sound effect whose art lettering
// was kept counts as PRICE_ART_BOXES boxes. Re-lettering, edits and failed pages cost nothing (list v 1; under v 2 a
// page already lettered is a fix, below). This file is the one
// place where counts become credits under that rule (price.js stays the page rule's).
//
// The Worker sees numbers only: the GPU job writes project totals into status.json (`bx`; never a count per page, never
// text) and this file prices them:
//
//   credits = ceil( sum over kinds k of  pct[k] x ( READ x rd[k] + BOX x ( n[k] + (ART - 1) x a[k] ) ) / 100 )
//
//   rd  pages read            n  boxes billed            a  those of n whose art lettering was kept
//   kinds: app (this app's model; the part Hy4 translated at pct.hy4), agent, me, choose (read, not decided: the lower
//   of agent / me). One rounding per project, upward, over the whole sum. A box of this app is billed once it is
//   lettered; an agent / me box at the confirm (price.at = "prepared") or once lettered ("lettered").
//
// The Hy4 -> Gemma 4 switch (rule (c)): a text box a person confirmed while the project translated with Hy4
// keeps Hy4's rate, whoever letters it, so a confirmed quote's "at most" holds across the switch. The Worker counts
// those boxes itself (hy4Confirmed: all of ok while the project translates with Hy4, the row's `hy4_ok` from the switch
// on) and prices max(the GPU job's hy4 count, the confirmed ones among the boxes counted) at pct.hy4.
//
// The charge is a function of the counts, told to the ledger as the project's whole credits so far (schema.sql
// settle_credits is cumulative), and every hold is a difference: credits(counts a task aims at) - credits(counts now).
// So a retry, a duplicate delivery or a re-letter, which change no count, cannot charge twice.
//
// A project keeps its price list: it is written into the project's row when the project is made (`price`), and every
// later hold and settle of that project uses the row's list, whatever the vars say then. The row's marker `bx: 1` says
// the project lives under this rule from its start to its end (BOX_BILLING decides it for new projects only).
//
// Failed pages: the GPU job marks a page that was read and confirmed and that a run of ours failed
// to letter, and counts the marked pages in `bx.rf`. The mark is the GPU job's alone: it goes when the page is lettered,
// or when a person stops a run that still had the page to letter (then it is unfinished by the person's choice). While
// a page is marked its reading is left out of the price, and what was charged for it before comes back (settle_credits
// p_back). A later ▶ Continue holds that reading again and charges it when the page is lettered: once in total.
//
// Only a task that holds credits moves the counts behind the price: a start (rd), a confirm or a plain continue (rd, n,
// a, rf), a paid edit (ok, n: its own boxes, below), a fix (v 2: fix, below). Any other edit or redo is free and leaves rd, ok, oka, n, a and rf
// as they are (the GPU job's promise; CONTRACT 5.2): the Worker logs an alarm when they rose with nothing held, and
// charges nothing for it.
//
// Our loss stays our loss: credits the counts would cost that were never charged (a rise with nothing held; the
// part of a run's bill above its hold, `over` at its settle) are written off in the row's record, `billed.w`. The ledger
// is told c - rc - w (the view's `credits`), and every hold, quote, next and extra is sized from c - rc (the counts'
// whole cost): what was written off is never asked for again, and the price of new work is the new work alone.
//
// The paid edit (phase 3): each page has a room, the boxes confirmed for it plus up to BOX_FREE_ADD (3) boxes a person
// added with ➕ (free; the GPU job counts them from the page's files). A line a person sets to be lettered (one kept
// before) or a box added beyond that room on a page whose boxes are all within it is paid: the page prices it from the
// view's `extra` and sends `extra {n, credits}` in the clear beside the envelope (sealed `extra_ok {n}`). The Worker
// holds the credits of n boxes of this app more at the project's translator now (their art lettering not counted:
// flat); the GPU job letters the edit only when n is its own count for the page, and bills at most those n boxes.
//
// Pricing v2 ("3 credits a page · 2 a text box · + 80 fixed setup per project"): a
// list `v: 2` has two more entries, the fixed setup of a job (`setup`, PRICE_SETUP_CREDITS 80) and of a fix (`fix`,
// PRICE_FIX_CREDITS 40), and its defaults are box 2, art 1 (a sign / sound effect is a text box like any other). Its
// formula is the one above + a flat part, at no rate:
//
//   + setup  x [the counts bill anything: a page read (the failed pages' left out) or a box, but those a paid edit
//               billed on a page that came with a project file (bx.ex)]
//   + fix    x fix.r      (further runs and fixes charged: each pays the fix's setup)
//   + read   x fix.p  +  box x fix.b      (the pages fixes lettered again and the text boxes on them)
//
// so a project's first job pays the setup once (from its first page read; it comes back only when every page it read
// failed on our side: rf), and `bx.fix` {r, p, b} are counts the GPU job writes like the others (never falling; a task
// counted once by its mark), so the charge stays a function of the counts. A further run is a confirm or a ▶ Continue of
// a project that had a confirm before (againOf: not after a run of ours that failed or was cut off): its task carries `again: 1`
// and the GPU job counts r once it letters a page. A fix (an edit / redo that letters pages already lettered: new
// wording, a new translation, a redo, an added box beyond the free ones, the lettering task, the many-page edit) carries
// `fix {p, b, credits}` in the
// clear (sealed `fix_ok {p, b}`): the page's count of the pages it letters again and the boxes on them, held as
// fixCredits; the GPU job refuses it when its own count is higher (quote_changed) and counts at most those numbers,
// only for pages it lettered again (nothing when the task failed). A list `v: 1` keeps its formula (no flat part;
// edits free): PRICE_LIST "1" gives new projects that list again (a way back).
import { KINDS, BUCKETS, billAt } from "./price.js";

const isObj = (v) => !!v && typeof v === "object" && !Array.isArray(v);
const n0 = (v) => (Number.isSafeInteger(v) && v >= 0 ? v : 0);
const on = (v) => String(v ?? "").trim() === "1";

/** No count above this (far above any real project; keeps every sum a safe whole number). */
export const BOX_MAX = 10000000;

// ---------------------------------------------------------------- the switch and the price list
/** BOX_BILLING = "1": new projects live under the box rule (the deployed GPU job writes `bx` and knows the quote). */
export const boxOn = (env) => on(env && env.BOX_BILLING);

/** A whole number min … max from a var; anything else = the default. */
function whole(v, d, min, max) {
  const s = String(v ?? "").trim();
  if (!/^[0-9]{1,6}$/.test(s)) return d;
  const n = Number(s);
  return n >= min && n <= max ? n : d;
}
const pct = (v) => whole(v, 100, 0, 100);

/** The highest fixed setup a list may have (far above any real one). */
const SETUP_MAX = 100000;

/** The list new projects get: PRICE_LIST "1" = the list before pricing v2; anything else (the default) = 2. */
export const priceVersion = (env) => (String((env && env.PRICE_LIST) ?? "").trim() === "1" ? 1 : 2);

/**
 * The price list of the vars: -> {v, read, box, art, pct: {app: 100, agent, me, hy4}, at}; a list v 2 has setup and fix
 * too (after art). Defaults: v 2 box 2, art 1, setup 80, fix 40; v 1 box 1, art 2.
 */
export function priceList(env) {
  const e = env || {};
  const v = priceVersion(e);
  const base = { v, read: whole(e.PRICE_READ_CREDITS, 3, 0, 1000), box: whole(e.PRICE_BOX_CREDITS, v === 2 ? 2 : 1, 0, 1000),
    art: whole(e.PRICE_ART_BOXES, v === 2 ? 1 : 2, 1, 100) };
  return {
    ...base,
    ...(v === 2 ? { setup: whole(e.PRICE_SETUP_CREDITS, 80, 0, SETUP_MAX), fix: whole(e.PRICE_FIX_CREDITS, 40, 0, SETUP_MAX) } : {}),
    pct: { app: 100, agent: pct(e.PRICE_AGENT_PCT), me: pct(e.PRICE_ME_PCT), hy4: pct(e.PRICE_HY4_PCT) },
    at: billAt(e),
  };
}

/** A row's price list, each number checked: -> a fresh list, or null when it is not one. */
export function cleanPrice(p) {
  if (!isObj(p) || (p.v !== 1 && p.v !== 2) || !isObj(p.pct)) return null;
  const int = (v, min, max) => Number.isSafeInteger(v) && v >= min && v <= max;
  if (!int(p.read, 0, 1000) || !int(p.box, 0, 1000) || !int(p.art, 1, 100)) return null;
  if (p.v === 2 && (!int(p.setup, 0, SETUP_MAX) || !int(p.fix, 0, SETUP_MAX))) return null;
  for (const k of ["agent", "me", "hy4"]) if (!int(p.pct[k], 0, 100)) return null;
  return { v: p.v, read: p.read, box: p.box, art: p.art, ...(p.v === 2 ? { setup: p.setup, fix: p.fix } : {}),
    pct: { app: 100, agent: p.pct.agent, me: p.pct.me, hy4: p.pct.hy4 }, at: p.at === "lettered" ? "lettered" : "prepared" };
}

/** A list of pricing v2 (a fixed setup per project, fixes charged)? */
export const isV2 = (price) => !!price && price.v === 2;

/** The price list a project lives under: its row's own, else (a row without one) the vars'. */
export const priceOf = (row, env) => cleanPrice(row && row.price) || priceList(env);

/**
 * features.box_billing of GET /api/info, or null while the switch is off. est = typical boxes on a page (the estimate);
 * hy4 = the per cent of the price a project Hy4 translates pays (its reading too), so the page's New project line can
 * show a start's hold for either translator (web/box_cloud.js; the Worker's own number is create's `start`). A list v 2:
 * setup and fix too (the fixed setup of a job and of a fix), so the page writes the line in its confirmed form.
 */
export function boxFeature(env, L) {
  if (!boxOn(env)) return null;
  const p = priceList(env);
  return { read: p.read, box: p.box, art: p.art, ...(isV2(p) ? { setup: p.setup, fix: p.fix } : {}),
    free: n0(L && L.freeCreditsPerMonth), est: whole(env && env.PRICE_EST_BOXES, 8, 0, 1000), hy4: p.pct.hy4 };
}

// ---------------------------------------------------------------- the counts of a status.json
const zeroKinds = () => ({ app: 0, agent: 0, me: 0 });
const zeroBuckets = () => ({ app: 0, agent: 0, me: 0, choose: 0 });

/** Counts with nothing read and nothing lettered (the shape the price function takes; fix: pricing v2's, below). */
export const zeroCounts = () => ({ rd: zeroBuckets(), n: zeroKinds(), a: zeroKinds(), hy4: { rd: 0, n: 0, a: 0 }, fix: zeroFix() });
const FIX_KEYS = ["r", "p", "b"];
const zeroFix = () => ({ r: 0, p: 0, b: 0 });

/**
 * The `bx` of a status.json, each number checked and bound: -> a fresh object, or null when the status has none.
 *   rd {app, agent, me, choose}   pages read, together at most the project's pages
 *   q, qa {…4}                    what a confirm now leads to: the boxes lettered so far and every box of a read, shown
 *                                 page not lettered yet; of them the art kept so far and the lines the art step will try
 *   ok, oka {app, agent, me}      the boxes a person confirmed so far (each once, whatever happened to its page since);
 *                                 oka <= ok
 *   n, a {app, agent, me}         boxes lettered with a translation (n <= ok: nothing is billed beyond a confirm); of them
 *                                 the ones whose art lettering was kept (a <= oka, a <= n)
 *   hy4 {rd, n, a, rf}            the part of app that Hy4 translated (each at most app's)
 *   rf                            app pages marked as failed, <= rd.app: read, shown pages that a run failing on our side
 *                                 left unfinished (confirmed pages it still had to letter, and the pages it had read
 *                                 itself before it could rest); the GPU job alone sets and clears the mark
 *   fix {r, p, b}                 pricing v2, only once something of it was charged: further runs and fixes charged, the
 *                                 pages fixes lettered again and the text boxes on them (fixCredits)
 *   own                           how many pages were lettered on the service's own cost (a free ↶ ↷ without its saved page,
 *                                 "Undo this change", ➖); nothing is charged from it (projects.js ownUsed)
 *   op                            only when there are any: the pages here that came read with a project file
 *                                 (projfile.js): not in rd, and no task holds a reading for them
 *   ex                            only when there are any: the boxes of n.app that paid edits billed on such pages: each is
 *                                 paid with its fix, and the project's fixed setup is not due for them (flatOf, againOf)
 */
export function cleanBx(bx, nPages) {
  if (!isObj(bx) || bx.v !== 1) return null;
  const num = (v) => Math.min(n0(v), BOX_MAX);
  const pick = (o, keys) => Object.fromEntries(keys.map((k) => [k, num(isObj(o) ? o[k] : 0)]));
  const out = { v: 1, rd: pick(bx.rd, BUCKETS), q: pick(bx.q, BUCKETS), qa: pick(bx.qa, BUCKETS), ok: pick(bx.ok, KINDS),
    oka: pick(bx.oka, KINDS), n: pick(bx.n, KINDS), a: pick(bx.a, KINDS) };
  let left = n0(nPages) || BOX_MAX;   // no more pages read than the project has
  for (const k of BUCKETS) {
    out.rd[k] = Math.min(out.rd[k], left);
    left -= out.rd[k];
    out.qa[k] = Math.min(out.qa[k], out.q[k]);
  }
  for (const k of KINDS) {
    out.oka[k] = Math.min(out.oka[k], out.ok[k]);
    out.n[k] = Math.min(out.n[k], out.ok[k]);
    out.a[k] = Math.min(out.a[k], out.oka[k], out.n[k]);
  }
  const h = isObj(bx.hy4) ? bx.hy4 : {};
  out.rf = Math.min(num(bx.rf), out.rd.app);
  out.hy4 = { rd: Math.min(num(h.rd), out.rd.app), n: Math.min(num(h.n), out.n.app), a: 0, rf: 0 };
  out.hy4.a = Math.min(num(h.a), out.a.app, out.hy4.n);
  out.hy4.rf = Math.min(num(h.rf), out.rf, out.hy4.rd);
  if (isObj(bx.fix)) out.fix = pick(bx.fix, FIX_KEYS);
  if (Number.isSafeInteger(bx.own) && bx.own >= 0) out.own = num(bx.own);   // (left out = not told, which 0 is not)
  const op = Math.min(num(bx.op), n0(nPages) || BOX_MAX);
  if (op) out.op = op;
  const ex = Math.min(num(bx.ex), out.n.app);
  if (ex) out.ex = ex;
  return out;
}

/**
 * Rule (c) of the Hy4 switch: a clean `bx` with hy4.ok / hy4.oka = how many of ok / oka a person confirmed at Hy4's
 * rate (the Worker's count, not the GPU job's): k = true, the project translates with Hy4: all of them; k = {n, a}, the
 * row's `hy4_ok` written at the switch to Gemma 4 (what was confirmed until then); else none. -> a fresh object (null
 * stays null). billedCounts and the targets price max(hy4.n, the confirmed ones among the boxes they count) at pct.hy4.
 * Counted in totals: a confirmed Hy4 box that is never lettered (its page hidden, its box deleted) lets a later box
 * take Hy4's rate in its place, so the error is always below the confirmed price, never above it.
 */
export function hy4Confirmed(bx, k) {
  if (!bx) return bx;
  const ok = k === true ? bx.ok.app : isObj(k) ? Math.min(n0(k.n), bx.ok.app) : 0;
  const oka = k === true ? bx.oka.app : isObj(k) ? Math.min(n0(k.a), bx.oka.app, ok) : 0;
  return { ...bx, hy4: { ...bx.hy4, ok, oka } };
}

/**
 * The counts a clean `bx` is billed for (null = nothing yet). An agent / me box: the confirmed ones (price.at =
 * "prepared") or the lettered ones. back: the reading of the failed pages (rf) is left out.
 */
export function billedCounts(bx, price, back = false) {
  const c = zeroCounts();
  if (!bx) return c;
  const lettered = price.at === "lettered";
  for (const k of BUCKETS) c.rd[k] = n0(bx.rd[k]);
  c.n.app = n0(bx.n.app);
  c.a.app = n0(bx.a.app);
  for (const k of ["agent", "me"]) {
    c.n[k] = n0(lettered ? bx.n[k] : bx.ok[k]);
    c.a[k] = n0(lettered ? bx.a[k] : bx.oka[k]);
  }
  // (rule (c): the boxes billed that were confirmed at Hy4's rate keep it, also when Gemma 4 lettered them)
  c.hy4 = { rd: n0(bx.hy4.rd), n: Math.max(n0(bx.hy4.n), Math.min(n0(bx.hy4.ok), c.n.app)),
    a: Math.max(n0(bx.hy4.a), Math.min(n0(bx.hy4.oka), c.a.app)) };
  if (isObj(bx.fix)) c.fix = { r: n0(bx.fix.r), p: n0(bx.fix.p), b: n0(bx.fix.b) };
  if (n0(bx.ex)) c.ex = n0(bx.ex);
  if (back) {
    c.rd.app -= n0(bx.rf);
    c.hy4.rd -= n0(bx.hy4.rf);
  }
  return c;
}

// ---------------------------------------------------------------- the formula
/**
 * Pricing v2's flat part of counts, in whole credits (the header's v2 lines; 0 under a list v 1): the fixed setup once
 * the counts bill anything, and what the fixes and further runs counted in `fix` cost. The boxes that paid edits billed
 * on pages that came with a project file (ex) bring no setup: nothing of the project was read or translated here yet.
 */
export function flatOf(counts, price) {
  if (!isV2(price)) return 0;
  const c = counts || zeroCounts();
  const any = BUCKETS.some((k) => n0(c.rd[k]) > 0) || KINDS.some((k) => n0(c.n[k]) > (k === "app" ? n0(c.ex) : 0));
  const f = c.fix || zeroFix();
  return (any ? price.setup : 0) + price.fix * n0(f.r) + price.read * n0(f.p) + price.box * n0(f.b);
}

/** Credits for counts under a price list: one rounding, upward, over the whole sum (the header's formula). */
export function credits(counts, price, raw = false) {
  const c = counts || zeroCounts();
  const units = (rd, n, a) => price.read * n0(rd) + price.box * (n0(n) + (price.art - 1) * n0(a));
  const rate = { app: 100, agent: price.pct.agent, me: price.pct.me, choose: Math.min(price.pct.agent, price.pct.me) };
  let sum = 0;
  for (const k of BUCKETS) sum += rate[k] * units(c.rd[k], k === "choose" ? 0 : c.n[k], k === "choose" ? 0 : c.a[k]);
  // the part of app that Hy4 translated: at Hy4's rate instead of the app's
  const h = c.hy4 || {};
  sum -= (100 - price.pct.hy4) * units(Math.min(n0(h.rd), n0(c.rd.app)), Math.min(n0(h.n), n0(c.n.app)), Math.min(n0(h.a), n0(c.a.app)));
  const flat = flatOf(c, price);   // (whole credits: after the one rounding, so ceil(sumOf / 100) is still credits)
  return raw ? Math.max(0, sum) + 100 * flat : Math.ceil(Math.max(0, sum) / 100) + flat;
}

/** The sum behind credits() before its one rounding (credits = ceil(sumOf / 100)); never below 0. */
export const sumOf = (counts, price) => credits(counts, price, true);

/** What a hold takes: the credits its target costs beyond what the counts now cost; never below 0. */
export const holdOf = (target, now, price) => Math.max(0, credits(target, price) - credits(now, price));

/**
 * The counts behind a charge, for the project's record (the credit history shows them): the pages paid for (read, or
 * lettered again by a fix) and the box units paid for (lettered, or on a page a fix lettered again).
 */
export function unitsOf(counts, price) {
  const c = counts || zeroCounts();
  const f = (isV2(price) && c.fix) || zeroFix();
  return { pages: BUCKETS.reduce((s, k) => s + n0(c.rd[k]), 0) + n0(f.p),
    boxes: KINDS.reduce((s, k) => s + n0(c.n[k]) + (price.art - 1) * n0(c.a[k]), 0) + n0(f.b) };
}

/**
 * The credits of a charge that unitsOf's counts do not explain: the fixed setups (flatOf without the pages and boxes of
 * the fixes, which unitsOf counts). So read x pages + box x boxes + this is never below the charge (billing_check c4).
 */
export function setupsOf(counts, price) {
  const f = (isV2(price) && counts && counts.fix) || zeroFix();
  return flatOf(counts, price) - price.read * n0(f.p) - price.box * n0(f.b);
}

// ---------------------------------------------------------------- the counts a task aims at
/**
 * hy4: the project's own translator is Hy4, so every page and box of this app in a target is Hy4's. Else the pages Hy4
 * read, and of the boxes the target counts the ones billed under Hy4 or confirmed at its rate (rule (c), hy4Confirmed).
 */
function withHy4(c, bx, hy4) {
  const h = bx ? bx.hy4 : {};
  c.hy4 = hy4 ? { rd: c.rd.app, n: c.n.app, a: c.a.app }
    : { rd: Math.min(n0(h.rd), c.rd.app), n: Math.min(Math.max(n0(h.n), n0(h.ok)), c.n.app),
      a: Math.min(Math.max(n0(h.a), n0(h.oka)), c.a.app) };
  return c;
}

/** A start: `pages` pages read by this app. */
export function startCounts(pages, hy4 = false) {
  const c = zeroCounts();
  c.rd.app = n0(pages);
  return withHy4(c, null, hy4);
}

/** The pages of a project this app reads: all but the ones read by others and the ones that came read (op). */
const toRead = (c, bx, pages) => Math.max(c.rd.app, n0(pages) - c.rd.agent - c.rd.me - c.rd.choose - (bx ? n0(bx.op) : 0));

/**
 * A ▶ Continue of a project of `pages` pages: every page read (the ones not read yet by this app), every confirmed
 * box lettered. No box beyond the confirmed ones: those need a quote first. again (pricing v2, againOf): a further run,
 * one fixed setup of a fix more.
 */
export function restCounts(bx, pages, price, hy4 = false, again = false) {
  const c = billedCounts(bx, price);
  c.rd.app = toRead(c, bx, pages);
  if (bx) {
    c.n.app = Math.max(c.n.app, n0(bx.ok.app));
    c.a.app = Math.max(c.a.app, n0(bx.oka.app));
  }
  if (again) c.fix.r += 1;
  return withHy4(c, bx, hy4);
}

/**
 * Pricing v2: is a confirm or a ▶ Continue of a project (its clean bx, its state now) a further run, which pays the fix's
 * fixed setup? Yes once the project had a confirm (a box of any kind confirmed, or billed; not one that a paid edit
 * billed on a page that came with a project file: ex), unless the run before
 * failed or was cut off on our side (state failed or stopped: its ▶ Continue goes on with that job, as the failed pages
 * do). "stopped" is a cut of ours, or an opened project file with pages still to do (its first job): nobody can stop a
 * run here (projects.js stop: 409 no_stop), and only the GPU job names a state, never the file. (A Stop button would
 * need a state of its own.) A project's first confirm, and the reading of a start that was cut off and continued, are
 * its first job: no.
 */
export function againOf(bx, state, price) {
  if (!isV2(price) || !bx || state === "failed" || state === "stopped") return false;
  return KINDS.some((k) => Math.max(n0(bx.ok[k]), n0(bx.n[k])) > (k === "app" ? n0(bx.ex) : 0));
}

/**
 * The confirm of a quote for a project of `pages` pages: every page read, and the boxes of the quote lettered. The
 * status's q.app is the whole count the confirm leads to: the boxes lettered so far and every box of a read, shown page
 * that is not lettered yet (qa.app: the art kept so far and the signs / sound effects among those the art step will
 * try). Not max(…, ok): a confirmed box on a page that was hidden since is not lettered by this task, so not quoted.
 */
export function quoteCounts(bx, pages, price, hy4 = false, again = false) {
  const c = billedCounts(bx, price);
  c.rd.app = toRead(c, bx, pages);
  if (bx) {
    c.n.app = Math.max(c.n.app, n0(bx.q.app));
    c.a.app = Math.max(c.a.app, Math.min(n0(bx.qa.app), c.n.app));
  }
  if (again) c.fix.r += 1;
  return withHy4(c, bx, hy4);
}

/**
 * The most pages (lo … hi) whose cost fits `available`: cost(p) must not fall as p grows. -> that number, lo - 1 when
 * not even lo fits.
 */
export function fitPages(cost, lo, hi, available) {
  if (hi < lo || cost(lo) > available) return lo - 1;
  let a = lo, b = hi;
  while (a < b) {
    const m = Math.ceil((a + b) / 2);
    if (cost(m) <= available) a = m;
    else b = m - 1;
  }
  return a;
}

// ---------------------------------------------------------------- the limit ("don't ask up to N credits")
// A person may let a start go on past its quote without being asked, up to N credits for the boxes (the account's saved
// settings form.quote_limit; 0 = always ask). The browser seals N in the start's envelope (`quote_auto`) and sends it in
// the clear beside it; the start holds the reading and the boxes' budget in one hold: min(N, the saved limit, what the
// account has after the reading), never more than N (G12: lowered, never raised). The task tells the GPU job the budget
// and the project's price numbers (`auto`). At its quote point the GPU job prices its own count with them
// (autoCost); within the budget and the sealed N it confirms the quote itself ("by limit") and letters in the same
// container, else it rests at the quote as without a limit, and the settle gives the unused budget back. The GPU job's
// arithmetic only decides "go on or ask": the charge is still the Worker's (chargeOf), never above the hold.

/** The highest limit a person may set or a start may send (far above any real project). */
export const QUOTE_LIMIT_MAX = 1000000;

/**
 * The price of counts of a project this app translates alone, under a start's clear numbers p = {read, box, art, pct}
 * (pct: the project's rate, Hy4's for an Hy4 project): the header's formula with one kind. deploy/pipeline.py
 * _auto_price is the same function; test/box_price_vectors.json holds the vectors both are tested against.
 */
export function autoPrice(p, rd, n, a) {
  return Math.ceil(Math.max(0, p.pct * (p.read * n0(rd) + p.box * (n0(n) + (p.art - 1) * n0(a)))) / 100);
}

/** What a confirm of q / qa boxes costs beyond the boxes n / a billed before, with rd pages read (pipeline _auto_cost). */
export const autoCost = (p, rd, q, qa, n = 0, a = 0) => Math.max(0, autoPrice(p, rd, q, qa) - autoPrice(p, rd, n, a));

/** The clear `auto` of a start's task: the budget and the price numbers of the project's own list. */
export const autoOf = (price, hy4, credits) => ({ credits: n0(credits), read: price.read, box: price.box, art: price.art,
  pct: hy4 ? price.pct.hy4 : 100 });

/**
 * A start's clear `quote_auto` (absent or null = 0): -> a whole number 0 … QUOTE_LIMIT_MAX, or null when it is not one.
 */
export function checkAuto(v) {
  if (v === undefined || v === null) return 0;
  return Number.isSafeInteger(v) && v >= 0 && v <= QUOTE_LIMIT_MAX ? v : null;
}

// ---------------------------------------------------------------- the charge of a project
/**
 * What the Worker keeps of a project's charge in its row (`billed`; never shown), checked: -> {c, p, b, rc, rp, w} | null.
 *   c       the most the project's counts have cost (before the failed pages' reading is left out)
 *   p, b    the pages and the box units behind c (unitsOf)
 *   rc, rp  the failed pages of the status last read: what their reading costs, and how many they are
 *   w       credits written off: what no hold paid for, so it is never charged: what a settle asked beyond its
 *           hold (`over`) and what counts that rose with nothing held cost. Kept, so that no later hold or settle takes
 *           them: the ledger is told c - rc - w (the net), and every hold is sized from c - rc (the gross: new work only).
 *           Written only when above 0 (a record without it, as every older record: none)
 */
export function cleanSeen(v) {
  if (!isObj(v)) return null;
  const c = n0(v.c), p = n0(v.p);
  return seenOf(c, p, n0(v.b), Math.min(n0(v.rc), c), Math.min(n0(v.rp), p), n0(v.w));
}

/** A record (cleanSeen's form): w only when above 0, never above c. */
const seenOf = (c, p, b, rc, rp, w) => {
  const off = Math.min(Math.max(0, w), c);
  return off > 0 ? { c, p, b, rc, rp, w: off } : { c, p, b, rc, rp };
};
const wOf = (s) => (s ? n0(s.w) : 0);

/**
 * The record after credits were written off: w more (a settle's `over`), or w such that the net stays `net` (counts
 * that rose with nothing held). -> a fresh record (null stays null).
 */
export function writeOff(seen, more, net = null) {
  const s = cleanSeen(seen);
  if (!s) return null;
  const w = net === null ? wOf(s) + n0(more) : s.c - s.rc - n0(net);
  return seenOf(s.c, s.p, s.b, s.rc, s.rp, w);
}

/**
 * What a settle is told for a clean status: -> {credits (the project's whole credits so far, as the ledger holds them:
 * the net), gross (the same before the credits written off: what every hold is sized from), w (those credits), pages,
 * boxes (the counts behind them), back (true: the total may fall, settle_credits p_back: the failed pages' reading is
 * left out), bare (the status has no counts although pages are lettered), fell (the counts cost less than they did
 * before), seen (the row's new `billed`)}.
 * seen = the row's `billed` so far: the charge never falls below the most the counts have cost, whatever a later
 * status.json says, for any other reason than the failed pages' reading. That reading is left out while the status
 * counts the pages as failed (bx.rf), in whatever state the project rests. The credits written off (w) stay written off.
 */
export function chargeOf(status, price, seen = null) {
  const s = status || {};
  const bx = isObj(s.bx) ? s.bx : null;
  const was = cleanSeen(seen);
  const w = wOf(was);
  let now = billedCounts(bx, price);
  // a box project without counts whose pages are lettered (a GPU job older than the rule): the reading of those pages
  const bare = !bx && n0(s.n_done) > 0;
  if (bare) now = startCounts(Math.min(n0(s.n_done), n0(s.n_pages) || n0(s.n_done)));
  const own = credits(now, price);
  const u = unitsOf(now, price);
  const fell = !!was && own < was.c;
  const top = fell ? { c: was.c, p: was.p, b: was.b } : { c: own, p: u.pages, b: u.boxes };
  // the failed pages as the status counts them now, and what their reading costs
  const rp = bx ? Math.min(n0(bx.rf), top.p) : 0;
  const rc = rp > 0 ? Math.min(own - credits(billedCounts(bx, price, true), price), top.c) : 0;
  const rest = rc > 0;
  const gross = top.c - (rest ? rc : 0);
  return {
    credits: Math.max(0, gross - w), gross, w, pages: top.p - (rest ? rp : 0), boxes: top.b, back: rest, bare, fell,
    seen: seenOf(top.c, top.p, top.b, rc, rp, w),
    // (pricing v2: the fixed setups of the counts charged, for the ledger's record c4; absent under a list v 1. Counts
    // that fell: the record's older pages and boxes stand beside it, which may not have the fixes' in them: the whole
    // flat part then)
    ...(isV2(price) ? { flat: Math.min((fell ? flatOf : setupsOf)(bx ? billedCounts(bx, price, rest) : now, price), gross) } : {}),
  };
}

/**
 * What counts cost beyond the row's record `was` with no hold for them, from a clean charge c (chargeOf's
 * answer for the same record): rise = the counts' cost that rose (c over was's c) + the failed pages' reading charged
 * again (was's rc over c's). Each is tested on its own, before any reading that comes back: a rise is never masked by a
 * page marked failed in the same status. back: the reading that comes back (c's rc over was's) may be in the record now
 * (a settled status, told to the ledger with it); else the record keeps was's rc and rp.
 * -> {rise, seen}: seen = the record with the rise written off (its w grows by the rise), or null without a record.
 */
export function roseOf(c, was, back = false) {
  const s = cleanSeen(c && c.seen), ws = cleanSeen(was);
  if (!s || !ws) return { rise: 0, seen: s };
  const rise = Math.max(0, s.c - ws.c) + Math.max(0, ws.rc - s.rc);
  const keep = !back && s.rc > ws.rc;
  const rc = keep ? Math.min(ws.rc, s.c) : s.rc, rp = keep ? Math.min(ws.rp, s.p) : s.rp;
  return { rise, seen: seenOf(s.c, s.p, s.b, rc, rp, wOf(ws) + rise) };
}

/**
 * A started project whose status.json cannot be read (only the GPU job writes it): charged as the Worker last saw it,
 * with the reading of the pages that were not lettered then left out, and the credits written off left out. Never
 * seen: nothing.
 * -> {credits (the net), gross, w, pages, boxes, back} for settle_credits (pages / boxes null: the record's counts stay).
 */
export function lastCharge(seen) {
  const was = cleanSeen(seen);
  if (!was) return { credits: 0, gross: 0, w: 0, pages: null, boxes: null, back: false };
  const gross = was.c - was.rc;
  return { credits: Math.max(0, gross - wOf(was)), gross, w: wOf(was), pages: was.p - was.rp, boxes: was.b, back: was.rc > 0 };
}

/**
 * The quote a project at rest waits for (state awaiting, note code quote), or null when the status asks for none.
 * -> {n, a, new, new_a, read, credits}:
 *   n, a        the check numbers: the boxes of this app the project counts with this quote done (those billed before
 *               and those it would translate now) and the signs / sound effects of them the art step tries; the confirm
 *               sends n, a and credits back, and the GPU job seals n and a
 *   new, new_a  what the page shows: the boxes this confirm translates and its signs / sound effects (n, a less what
 *               the project was billed for before; from a project's second quote on, n counts the boxes already paid)
 *   read        pages not read yet that the confirm's task reads too
 *   credits     what the confirm holds = what the project costs with all of that done, less `paid` (what its counts
 *               cost so far: chargeOf's gross, without the credits written off; left out = what its counts cost now)
 *   parts       the dialog's lines, in whole credits that add up to `credits` exactly: [{k, n, credits}], k =
 *               "back" (n failed pages whose reading is charged again once lettered), "read" (n pages read now),
 *               "text" (n text boxes), "art" (n signs / sound effects, each PRICE_ART_BOXES boxes), and, pricing v2,
 *               "setup" last (n 1: the fixed setup this confirm adds: a further run's, or a job's whose reading came
 *               back); only lines with n > 0
 *   again       (pricing v2: a further run, againOf) 1, else absent; the confirm's task carries it
 *   pct         (an Hy4 project whose rate is not 100: every line is at it) the rate, else absent
 *   round       1 when a line is not a whole number of credits before the one rounding (the dialog says why lines are
 *               whole), else absent
 */
export function quoteOf(status, price, pages, hy4 = false, paid = null) {
  const s = status || {};
  if (s.state !== "awaiting" || s.note_code !== "quote" || !isObj(s.bx)) return null;
  const sofar = paid === null ? credits(billedCounts(s.bx, price), price) : n0(paid);
  const again = againOf(s.bx, s.state, price);
  const target = quoteCounts(s.bx, pages, price, hy4, again);
  const sum = (rd) => BUCKETS.reduce((t, k) => t + n0(rd[k]), 0);
  const n = n0(s.bx.q.app), a = n0(s.bx.qa.app);
  const total = Math.max(0, credits(target, price) - sofar);
  return { n, a, new: Math.max(0, n - n0(s.bx.n.app)), new_a: Math.max(0, a - n0(s.bx.a.app)),
    read: Math.max(0, sum(target.rd) - sum(s.bx.rd)), credits: total, ...quoteParts(s.bx, price, target, hy4, sofar, total),
    ...(again ? { again: 1 } : {}) };
}

/**
 * The quote's lines (quoteOf `parts`): the counts go from what was charged to the quote's target one kind at a time
 * (the failed pages' reading, the pages not read, the text boxes, the signs' art), and each line is the whole credits
 * its step adds to the running total, ceil(sum / 100) - paid, bound by the quote's total. So the lines are whole
 * credits and add up to the total exactly; the one rounding upward lands on the line where the running sum crosses a
 * credit. An Hy4 project's lines are all at Hy4's rate (`pct`); after a switch to Gemma 4 some boxes keep Hy4's rate
 * (rule (c)): the lines then say no rate, and their credits are still exact. Pricing v2: the steps before the last are
 * reckoned with the flat part of what was charged (flatOf), and the fixed setup the target adds is its own line, last.
 */
function quoteParts(bx, price, target, hy4, paid, total) {
  const copy = (c) => ({ rd: { ...c.rd }, n: { ...c.n }, a: { ...c.a }, hy4: { ...c.hy4 }, fix: { ...(c.fix || zeroFix()) },
    ...(n0(c.ex) ? { ex: c.ex } : {}) });
  const base = billedCounts(bx, price, true);
  const back = billedCounts(bx, price);
  const read = copy(back);
  read.rd.app = target.rd.app;
  const dn = Math.max(0, target.n.app - back.n.app), da = Math.max(0, target.a.app - back.a.app);
  const text = copy(read);
  text.n.app += Math.max(0, dn - da);
  const art = copy(target);
  art.fix = { ...(back.fix || zeroFix()) };
  const flat0 = flatOf(base, price), setup = flatOf(target, price) - flat0;
  const steps = [
    { k: "back", n: n0(bx.rf), c: back },
    { k: "read", n: Math.max(0, target.rd.app - back.rd.app), c: read },
    { k: "text", n: Math.max(0, dn - da), c: text },
    { k: "art", n: da, c: art },
    { k: "setup", n: setup > 0 ? 1 : 0, c: target, flat: true },
  ].filter((x) => x.n > 0);
  // (each step's Hy4 part as quoteCounts reckons the target's: an Hy4 project's whole app part, else rule (c)'s; its
  // flat part: what was charged, but on the setup line)
  const flatless = { ...price, v: 1 };
  const sumAt = (c, flat = false) => flat ? sumOf(withHy4(copy(c), bx, hy4), price)
    : sumOf(withHy4(copy(c), bx, hy4), flatless) + 100 * flat0;
  const parts = [];
  let before = 0, raw = hy4 ? sumAt(base) : sumOf(base, flatless) + 100 * flat0, round = false;
  steps.forEach((x, i) => {
    const s = sumAt(x.c, x.flat);
    if ((s - raw) % 100 !== 0) round = true;
    raw = s;
    const upTo = i === steps.length - 1 ? total : Math.min(total, Math.max(0, Math.ceil(s / 100) - paid));
    parts.push({ k: x.k, n: x.n, credits: Math.max(0, upTo - before) });
    before = Math.max(before, upTo);
  });
  const pct = price.pct.hy4;
  return { parts, ...(hy4 && pct !== 100 ? { pct } : {}), ...(round ? { round: 1 } : {}) };
}

// ---------------------------------------------------------------- the paid edit (the header's last part)
/**
 * The counts a paid edit of k boxes aims at: those billed so far and k boxes of this app more (no art: flat). The k
 * boxes are confirmed now, at the project's rate now (after a switch: the app's), so they never take the place of a box
 * confirmed at Hy4's rate (rule (c)): the price stays linear in k (extraTerms). In a project opened from a file they bring
 * no fixed setup (ex), as the GPU job counts them.
 */
export function extraCounts(bx, price, k, hy4 = false) {
  const c = billedCounts(bx, price);
  c.n.app += n0(k);
  if (bx && n0(bx.op) && n0(k)) c.ex = n0(c.ex) + n0(k);
  return hy4 ? withHy4(c, bx, true) : c;
}

/**
 * What a paid edit of k boxes holds: what the project costs with them, less `paid` (what its counts cost so far:
 * chargeOf's gross, the credits written off included). The view's `extra` = {base, per} gives the page the same
 * number for any k without a call: hold(k) = max(0, ceil((base + per x k) / 100) - credits) (the sum is linear in the
 * app's boxes, one rounding; the view's base folds in -100 x the write-off its net applied (gross - net = min(w, gross)), so
 * `credits` there is the view's, net of the write-off).
 */
export const extraHold = (bx, price, k, hy4, paid) => Math.max(0, credits(extraCounts(bx, price, k, hy4), price) - n0(paid));
export const extraTerms = (bx, price, hy4 = false) => ({ base: sumOf(extraCounts(bx, price, 0, hy4), price),
  per: price.box * (hy4 ? price.pct.hy4 : 100) });

/**
 * Pricing v2: what a fix of p pages lettered again and b text boxes on them holds (and costs, once the GPU job counted
 * them: flatOf): the fix's fixed setup + read x p + box x b, at no rate. A list v 1 has no fix: null.
 */
export const fixCredits = (price, p, b) => (isV2(price) ? price.fix + price.read * n0(p) + price.box * n0(b) : null);

/** The clear `fix` of a fix: {p, b, credits}, whole numbers, no other key. -> a fresh object, or null. */
export function checkFix(v) {
  if (!isObj(v) || Object.keys(v).length !== 3) return null;
  for (const k of ["p", "b", "credits"]) if (!Number.isSafeInteger(v[k]) || v[k] < 0 || v[k] > BOX_MAX * 1000) return null;
  return v.p <= BOX_MAX && v.b <= BOX_MAX ? { p: v.p, b: v.b, credits: v.credits } : null;
}

/** The clear `extra` of a paid edit: {n, credits}, n from 1, whole numbers, no other key. -> a fresh object, or null. */
export function checkExtra(v) {
  if (!isObj(v) || Object.keys(v).length !== 2) return null;
  for (const k of ["n", "credits"]) if (!Number.isSafeInteger(v[k]) || v[k] < 0 || v[k] > BOX_MAX * 1000) return null;
  return v.n >= 1 && v.n <= BOX_MAX ? { n: v.n, credits: v.credits } : null;
}

/**
 * The clear `next` of a start or a ▶ Continue: {credits, up_to}, the numbers the page showed for it (the view's `next`,
 * create's `start`); credits a whole number, up_to a whole number or null, no other key. -> a fresh object, or null.
 */
export function checkNext(v) {
  if (!isObj(v) || Object.keys(v).length !== 2 || !("credits" in v) || !("up_to" in v)) return null;
  if (!Number.isSafeInteger(v.credits) || v.credits < 0 || v.credits > BOX_MAX * 1000) return null;
  if (v.up_to !== null && (!Number.isSafeInteger(v.up_to) || v.up_to < 0 || v.up_to > BOX_MAX)) return null;
  return { credits: v.credits, up_to: v.up_to };
}

/** 🈯 Does this project rest with the question on its page language (nothing read is billed, nothing is held)? */
export const asksLang = (st) => !!st && st.state === "awaiting" && st.note_code === "other_lang";

/** The clear `quote` of a confirm: {n, a, credits}, whole numbers, no other key. -> a fresh object, or null. */
export function checkQuote(v) {
  if (!isObj(v) || Object.keys(v).length !== 3) return null;
  for (const k of ["n", "a", "credits"]) if (!Number.isSafeInteger(v[k]) || v[k] < 0 || v[k] > BOX_MAX * 1000) return null;
  return { n: v.n, a: v.a, credits: v.credits };
}
