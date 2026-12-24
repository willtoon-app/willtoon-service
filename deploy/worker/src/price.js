// SPDX-License-Identifier: AGPL-3.0-only
// Who translates (this app's model, the user's own AI agent, the user by hand) and what a page costs for each: the one
// place where pages become whole billed pages. The Worker sees numbers only: the project's clear `options.who`, the
// clear counts of a who change (`who_n`), and the counts the GPU job writes into status.json (`who_n`, `bill`,
// `agent_done`, `me_done`). Which page is whose is sealed (the GPU job checks the clear counts against it).
//
// A page is billed in ONE bucket of `bill`:
//   app     a page this app translated and lettered                      rate 100
//   agent   a page prepared (found, read, cleared) for the user's agent  rate PRICE_AGENT_PCT
//   me      a page prepared for the user's own words                      rate PRICE_ME_PCT
//   choose  a prepared page of a Mix project that is in neither yet       rate min(agent, me)
// billed pages = ceil(sum(bill[k] * rate[k]) / 100), per project, and every hold is the difference between the bill a
// task aims at and the bill reached so far. So a page finished by this app costs one app page in total, whatever it
// was billed as before, and no page ever costs more than its final kind.
//
// Which model translates this app's pages (switch HY4_TRANSLATOR): Gemma 4 on our own server (the default,
// rate 100 as above) or Hy4 through the Fireworks API (rate PRICE_HY4_PCT; missing = 100 = Gemma's price). The clear
// `options.translator` says "hy4" (left out = Gemma 4). An app page Hy4 translated is billed at Hy4's rate: the GPU job
// writes their count into status.json (`tr_hy4`, part of bill.app); a project switched to Gemma 4 during an Hy4 outage
// keeps that count for the pages Hy4 did, and its later pages are Gemma's.
import { err } from "./http.js";

export const KINDS = ["app", "agent", "me"];
export const BUCKETS = ["app", "agent", "me", "choose"];
export const WHO_MODES = ["app", "agent", "me", "mix"];

const isObj = (v) => !!v && typeof v === "object" && !Array.isArray(v);
const n0 = (v) => (Number.isSafeInteger(v) && v >= 0 ? v : 0);
const on = (v) => String(v ?? "").trim() === "1";

// ---------------------------------------------------------------- switches (as MULTI_PAGE_EDITS / ADD_TEXT_BOX)
/** WHO_TRANSLATES = "1": the deployed GPU job knows the waiting flow (who, who change, finish, style note). */
export const whoOn = (env) => on(env && env.WHO_TRANSLATES);
/** AGENT_LETTERING = "1": the deployed GPU job knows the sealed `letter` field. Only with WHO_TRANSLATES. */
export const letterOn = (env) => whoOn(env) && on(env && env.AGENT_LETTERING);
/** AGENT_SVG = "1": an agent's own SVG lettering is taken on hosted. Only with AGENT_LETTERING. */
export const svgOn = (env) => letterOn(env) && on(env && env.AGENT_SVG);
/** HY4_TRANSLATOR = "1": the deployed GPU job knows the translator choice and holds the Fireworks key. */
export const hy4On = (env) => on(env && env.HY4_TRANSLATOR);
/** LIGHT_RUN = "1": the Worker passes the page's 🪶 mark on and marks a free ↶ ↷ itself (projects.js lightOf, boxTask;
 * deploy/modal_app.py LIGHT_RUN routes it). */
export const lightOn = (env) => on(env && env.LIGHT_RUN);
/** ASK_LANGUAGE = "1": the deployed GPU job can ask for a project's page language (projects.js mayAsk, boxTask). */
export const askLangOn = (env) => on(env && env.ASK_LANGUAGE);

/** A rate setting: a whole number 0 … 100 (per cent of one page). Anything else = 100 (the full price). */
function pct(v) {
  const s = String(v ?? "").trim();
  if (!/^[0-9]{1,3}$/.test(s)) return 100;
  const n = Number(s);
  return n <= 100 ? n : 100;
}

/** -> {app: 100, agent, me, choose}: per cent of one page per bucket. */
export function rateOf(env) {
  const agent = pct(env && env.PRICE_AGENT_PCT);
  const me = pct(env && env.PRICE_ME_PCT);
  return { app: 100, agent, me, choose: Math.min(agent, me) };
}

/** PRICE_BILL_AT: "prepared" (the default: an agent / me page is billed once it is prepared) or "lettered". */
export const billAt = (env) => (String((env && env.PRICE_BILL_AT) ?? "").trim() === "lettered" ? "lettered" : "prepared");

/** features.who of GET /api/info, or null while the switch is off. */
export function whoFeature(env) {
  if (!whoOn(env)) return null;
  const r = rateOf(env);
  return { modes: [...WHO_MODES], rate: { app: r.app, agent: r.agent, me: r.me }, bill_at: billAt(env) };
}

// ---------------------------------------------------------------- the formula
export const zeroBill = () => ({ app: 0, agent: 0, me: 0, choose: 0 });

/** A bill with every bucket a whole number >= 0 (anything else counts as 0). */
export function cleanBill(b) {
  const out = zeroBill();
  if (isObj(b)) for (const k of BUCKETS) out[k] = n0(b[k]);
  return out;
}

export const pagesIn = (bill) => BUCKETS.reduce((s, k) => s + n0(bill && bill[k]), 0);

/**
 * Whole pages billed for a bill: ceil(sum(bill[k] * rate[k]) / 100). `hy4` = how many of its app pages Hy4 translated
 * (at most bill.app): those at rate.hy4 instead of rate.app (rate.hy4 missing = the app's rate).
 */
export function billedPages(bill, rate, hy4 = 0) {
  const b = cleanBill(bill);
  let sum = 0;
  for (const k of BUCKETS) sum += b[k] * n0(rate[k]);
  const h = Math.min(n0(hy4), b.app);
  if (h) sum -= h * (n0(rate.app) - (Number.isSafeInteger(rate.hy4) && rate.hy4 >= 0 ? rate.hy4 : n0(rate.app)));
  return Math.ceil(Math.max(0, sum) / 100);
}

/**
 * The pages a task holds: what its target bill costs beyond what the bill reached so far costs; never below 0.
 * `hy4` = {target, bill}: the Hy4 pages in each (hy4Pages), none when left out.
 */
export function holdFor(target, bill, rate, hy4 = null) {
  const h = hy4 || {};
  return Math.max(0, billedPages(target, rate, h.target) - billedPages(bill, rate, h.bill));
}

// ---------------------------------------------------------------- the translator
export const TRANSLATORS = ["gemma", "hy4"];

/** -> {...rateOf(env), hy4}: the rates with Hy4's (PRICE_HY4_PCT, a whole number 0 … 100; anything else = 100). */
export function ratesWithHy4(env) {
  return { ...rateOf(env), hy4: pct(env && env.PRICE_HY4_PCT) };
}

/** A project's translator (its clear option at the start): "hy4", or "gemma" when it says anything else. */
export const translatorOf = (options) => (isObj(options) && options.translator === "hy4" ? "hy4" : "gemma");

/**
 * The Hy4 pages of a bill: the app pages of a bill an Hy4 project aims at (every one is Hy4's); else the pages Hy4
 * translated so far (status.json tr_hy4), never more than the bill's app pages.
 */
export function hy4Pages(bill, status, options = null) {
  const app = cleanBill(bill).app;
  if (translatorOf(options) === "hy4") return app;
  return Math.min(n0(status && status.tr_hy4), app);
}

/** `translator` of a new project's options / the Settings default -> "gemma" (left out) or "hy4", or 400 bad_translator. */
export function checkTranslator(v) {
  if (v === undefined || v === null || v === "") return "gemma";
  if (typeof v !== "string" || !TRANSLATORS.includes(v))
    throw err(400, "bad_translator", `translator: one of ${TRANSLATORS.join(", ")}`);
  return v;
}

/** features.translators of GET /api/info, or null while the switch is off. */
export function translatorFeature(env) {
  if (!hy4On(env)) return null;
  return { choices: [...TRANSLATORS], default: "gemma", rate: { gemma: 100, hy4: pct(env && env.PRICE_HY4_PCT) } };
}

// ---------------------------------------------------------------- bills from a status.json
/** The project's mode (the clear option at its start): "app" unless it says agent, me or mix. */
export const whoOf = (options) => (isObj(options) && WHO_MODES.includes(options.who) ? options.who : "app");

/** Where a page goes that no count names yet: the project's own mode; a Mix project's undecided pages wait in choose. */
export const restBucket = (who) => (who === "mix" ? "choose" : KINDS.includes(who) ? who : "app");

/**
 * The bill a clean status.json has reached. Without `bill` (every project started before who-translates, and every
 * plain project): the lettered pages, as before. `at` = "lettered": an agent / me page counts once it is lettered
 * (`agent_done`, `me_done`), a waiting one not at all.
 */
export function billOf(status, at = "prepared") {
  const s = status || {};
  if (!isObj(s.bill)) return { ...zeroBill(), app: n0(s.n_done) };
  const b = cleanBill(s.bill);
  if (at !== "lettered") return b;
  return { app: b.app, agent: Math.min(b.agent, n0(s.agent_done)), me: Math.min(b.me, n0(s.me_done)), choose: 0 };
}

/**
 * What a settle is told: the whole billed pages of the project so far (the ledger's settle is cumulative). The app
 * pages Hy4 translated (status.json tr_hy4) at Hy4's rate.
 */
export function billedOf(status, env) {
  const s = status || {};
  if (!isObj(s.bill) && !n0(s.tr_hy4)) return n0(s.n_done);
  const bill = billOf(s, billAt(env));
  return billedPages(bill, ratesWithHy4(env), hy4Pages(bill, s));
}

// ---------------------------------------------------------------- the bill a task aims at
/** A start: every page in the bucket of the project's mode (a Mix project is prepared only: choose). */
export function startTarget(who, pages) {
  return { ...zeroBill(), [restBucket(who)]: n0(pages) };
}

/** Decided pages per kind + the rest of `pages` where the project's mode puts it. */
export function whoTarget(whoN, pages, who) {
  const t = zeroBill();
  for (const k of KINDS) t[k] = n0(whoN && whoN[k]);
  t[restBucket(who)] += Math.max(0, n0(pages) - (t.app + t.agent + t.me));
  return t;
}

/** A plain continue after a stop or a failure: the status's own counts when it has them, the rest by the mode. */
export function continueTarget(status, who, pages) {
  return whoTarget(isObj(status && status.who_n) ? status.who_n : null, pages, who);
}

/**
 * "Finish the rest with this app's model": every agent page that still waits (who_n.agent − agent_done) becomes an
 * app page. -> {target, waiting}; waiting = 0 when the status has no counts or nothing waits.
 */
export function finishTarget(status, who) {
  const s = status || {};
  const w = isObj(s.who_n) ? s.who_n : {};
  const agent = n0(w.agent);
  const waiting = Math.max(0, agent - Math.min(agent, n0(s.agent_done)));
  const target = whoTarget({ app: n0(w.app) + waiting, agent: agent - waiting, me: n0(w.me) }, n0(s.n_pages), who);
  return { target, waiting };
}

// ---------------------------------------------------------------- clear fields
/** `who` of a new project's options -> one of WHO_MODES ("app" when left out), or 400 bad_who. */
export function checkWho(v) {
  if (v === undefined || v === null || v === "") return "app";
  if (typeof v !== "string" || !WHO_MODES.includes(v))
    throw err(400, "bad_who", `who: one of ${WHO_MODES.join(", ")}`);
  return v;
}

/**
 * The clear counts of a who change: {app, agent, me}, whole numbers >= 0, no other key, sum <= the project's pages.
 * -> a fresh object, or 400 bad_who_n. Numbers only: which page is whose is sealed.
 */
export function checkWhoN(v, nPages) {
  const bad = () => err(400, "bad_who_n", "who_n: {app, agent, me}, whole numbers, together at most the project's pages",
    { pages: n0(nPages) });
  if (!isObj(v) || Object.keys(v).length !== KINDS.length) throw bad();
  const out = {};
  for (const k of KINDS) {
    if (!Number.isSafeInteger(v[k]) || v[k] < 0) throw bad();
    out[k] = v[k];
  }
  if (out.app + out.agent + out.me > n0(nPages) || n0(nPages) < 1) throw bad();
  return out;
}

/** The who numbers of a status.json, each checked: -> {who_n?, bill?, agent_done?, me_done?, tr_hy4?} (only what is there). */
export function cleanWho(s) {
  const out = {};
  if (!isObj(s)) return out;
  const cap = n0(s.n_pages) || Number.MAX_SAFE_INTEGER;   // no count above the project's pages
  const num = (v) => Math.min(n0(v), cap);
  if (isObj(s.who_n)) out.who_n = { app: num(s.who_n.app), agent: num(s.who_n.agent), me: num(s.who_n.me) };
  if (isObj(s.bill)) out.bill = { app: num(s.bill.app), agent: num(s.bill.agent), me: num(s.bill.me), choose: num(s.bill.choose) };
  if (s.agent_done !== undefined) out.agent_done = num(s.agent_done);
  if (s.me_done !== undefined) out.me_done = num(s.me_done);
  if (s.tr_hy4 !== undefined) out.tr_hy4 = num(s.tr_hy4);   // the lettered app pages Hy4 translated
  return out;
}
