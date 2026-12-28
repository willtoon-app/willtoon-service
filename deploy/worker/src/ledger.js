// SPDX-License-Identifier: AGPL-3.0-only
// Accounts and credits in Supabase (schema.sql), through its REST API (PostgREST) with the service key. The Worker is
// the only writer; a signed-in user may only read its own rows (Row Level Security).
//   credits_ledger  append-only; balance = sum(delta) (view credit_balances); every row has a unique `ref`, so a retried
//                   write (webhook replay, a second settle) cannot count twice
//   jobs            one row per project that was started: pages held at start, used when the project ended
//   webhook_events  every payment event seen (unique per provider + event id)
//   profiles        plan ("free" | "paid"), made by a trigger at sign-up
// Credits are pages: 1 credit = 1 lettered page. Each month a user also has FREE_PAGES_PER_MONTH free pages, used first.
// Hold at start (free pages first, then credits as a negative ledger row); settle when a final state is first read, and
// before every new hold: the pages not lettered come back (a positive ledger row). A task's max_pages never exceeds what
// is held for it (projects.js), so pages beyond the hold cannot occur; were there any, they are logged and not taken.
// Both run inside the SQL functions hold_pages / settle_pages (schema.sql) under a row lock.
// The box rule (box.js; jobs.unit = 'credit'): a project is held and settled in credits by hold_credits /
// settle_credits (holdCredits, settleCredits below). The same ledger and the same free allowance; nothing is ever taken
// beyond a hold, and every hold and release writes its row with the free part beside the paid one (credits_ledger.free).
// A project keeps its rule from its start to its end (projects.js: the row's marker `bx`).
// Nothing is held without a price a person said yes to: every hold goes through _holdRpc with the price question it
// answers and the most that was agreed to (`yes`, projects.js yesOf). It refuses a hold without one or above it before
// any call goes out; hold_credits refuses it again; the ledger row keeps both (credits_ledger.asked, agreed), a check on
// the table refuses a row without them, and the daily self-check (c10) reports one that is there all the same.
import { err, logLine } from "./http.js";
import { freePerMonth } from "./limits.js";
import { FREE_STATES, IP_KEEP_DAYS } from "./freeguard.js";

const enc = encodeURIComponent;
const n0 = (v) => Math.max(0, Math.floor(Number(v || 0)) || 0);
let warnedFirstHold = false;   // one alarm per Worker instance
let warnedAsked = false;   // (the same: a database whose holds do not keep their price question yet)
let warnedMonth = false;   // (the same: a database without free_month)
const warnedMissing = new Set();   // functions of the refund rules (2026-12-21) a database lacks: one alarm each
const missing = (fn) => {
  if (!warnedMissing.has(fn)) { warnedMissing.add(fn); logLine(`alarm: ${fn} missing: run schema.sql`); }
};
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;   // a sign-in user's id
const ISO_RE = /^\d{4}-\d{2}-\d{2}T/;
/**
 * The account's purchase block as schema.sql pay_block / credit_lots answer it ({block, until}). -> null (none) |
 * {why: "refunds", until (ISO)} (after the second refund of used credits within 12 months) | {why: "dispute"} (a
 * chargeback of one of its purchases is open)
 */
export function blockOf(b) {
  if (!b || typeof b !== "object") return null;
  if (b.block === "refunds") return { why: "refunds", until: typeof b.until === "string" && ISO_RE.test(b.until) ? b.until : null };
  if (b.block === "dispute") return { why: "dispute" };
  return null;
}
/** 403 refund_block: no new job of any kind (and no free credits) until `until`, after two refunds of used credits. */
export const refundBlockErr = (until) => err(403, "refund_block",
  "after two refunds that included used credits, this account cannot start new jobs (start, continue, edit, redo) or buy credits until the date shown",
  { until });
const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;
const CURRENCY_RE = /^[A-Z]{3}$/;
export const ORDER_RE = /^[A-Za-z0-9_.:-]{1,100}$/;
export const PAY_REF_RE = /^wo_[0-9a-f]{32}$/;   // schema.sql pay_refs.ref
export const LOT_CODES = ["full_within_14_days", "fee", "past_12_months", "jp_restricted", "price_unknown", "full"];
const SKIP_CODES = ["not_found", "nothing_unused", "past_12_months", "jp_restricted"];
export const COUNTRY_RE = /^[A-Z]{2}$/;   // schema.sql credits_ledger.country (ISO 3166-1 alpha-2)
export const BILLING_CHECKS = ["c1", "c2", "c3", "c4", "c5", "c6", "c7", "c8", "c9", "c10"];   // schema.sql billing_check
/**
 * The price questions a hold can answer (credits_ledger.asked; schema.sql has the same list twice: hold_credits and the
 * table's check). start: the reading (+ the setup, + the limit the person set for it) · quote: the confirmed quote ·
 * continue / switch: ▶ Continue, the switch to Gemma 4 · extra: a paid edit · fix: pages lettered again · extra_fix: both
 * in one edit · pages: the page rule (no price question of its own: a page is a page, the hold is the pages left).
 * Undo, redo, hide / show / delete a page, the style note and every other free step have no word here.
 */
export const ASKED = ["start", "quote", "continue", "switch", "extra", "fix", "extra_fix", "pages"];

/** May `n` be held for `yes` = {asked, agreed}, the price question it answers and the most the person said yes to? */
export const agreedTo = (yes, n) => !!yes && ASKED.includes(yes.asked) && Number.isSafeInteger(yes.agreed)
  && Number.isSafeInteger(n) && n >= 1 && n <= yes.agreed;

/** A hold nobody agreed to: refused, nothing was taken (`refused`: a clear "no", so the caller's row rests again). */
const notAgreed = () => Object.assign(err(500, "hold_failed", "the credits could not be held"), { refused: true });

// The percents lot_answer may give: 100 (within 14 days, or the operator's full refund), 90 (the 10 % fee), 0 (past 12
// months, or the Japan switch); 95 only from a database whose schema.sql run is older than 2026-12-10. Anything else
// reads as 0, so a wrong number never shows as a promise.
export const LOT_PERCENTS = [100, 95, 90, 0];
/** A lot of schema.sql lot_answer as the page gets it (the ledger's own ref stays here). */
export function lotOf(l) {
  const amount = l.amount_minor === null || l.amount_minor === undefined ? null : n0(l.amount_minor);
  return { order: String(l.order || "").slice(0, 100), provider: /^[a-z]{1,20}$/.test(l.provider || "") ? l.provider : null,
    day: DAY_RE.test(l.day || "") ? l.day : null, credits: n0(l.credits), unused: n0(l.unused), amount_minor: amount,
    currency: CURRENCY_RE.test(l.currency || "") ? l.currency : null, percent: LOT_PERCENTS.includes(Number(l.percent)) ? Number(l.percent) : 0,
    code: LOT_CODES.includes(l.code) ? l.code : "price_unknown", expires: DAY_RE.test(l.expires || "") ? l.expires : null };
}
const lotsOf = (a) => (Array.isArray(a) ? a.map(lotOf) : []);

/**
 * What a purchase webhook reports as paid: the amount in the currency's minor unit (a whole number, or a string of
 * digits) and the ISO 4217 code (any case). -> {price, currency} or both null when either is missing or malformed.
 */
export function priceOf(amount, currency) {
  const a = typeof amount === "number" ? amount : /^\d{1,15}$/.test(String(amount ?? "")) ? Number(amount) : NaN;
  const c = String(currency || "").toUpperCase();
  if (!Number.isSafeInteger(a) || a < 0 || !CURRENCY_RE.test(c)) return { price: null, currency: null };
  return { price: a, currency: c };
}

/** A request of a closed account (its token outlives the deletion by up to an hour). */
export const closedErr = () => err(401, "account_closed", "this account was closed; sign up again to use the service");

export function monthStartIso(nowMs) {
  const d = new Date(nowMs);
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1)).toISOString();
}

export class Ledger {
  constructor(env, fetchFn) {
    this.url = String(env.SUPABASE_URL || "").replace(/\/+$/, "");
    this.key = env.SUPABASE_SERVICE_KEY || "";
    this.fetch = fetchFn;
  }

  _headers() {
    if (!this.url || !this.key) throw err(503, "accounts_not_set_up", "the accounts service is not set up yet");
    const headers = { apikey: this.key, "Content-Type": "application/json", Accept: "application/json" };
    // a legacy service_role key is a JWT and also goes in Authorization; a new "sb_secret_…" key goes in apikey only
    if (this.key.startsWith("eyJ")) headers.Authorization = `Bearer ${this.key}`;
    return headers;
  }

  async _req(method, path, body, prefer) {
    const headers = this._headers();
    if (prefer) headers.Prefer = prefer;
    let r;
    try {
      r = await this.fetch(`${this.url}/rest/v1/${path}`, {
        method, headers, body: body === undefined ? undefined : JSON.stringify(body),
      });
    } catch (e) {
      throw err(503, "accounts_unreachable", "the accounts service could not be reached; try again in a minute");
    }
    if (!r.ok) {
      // PostgREST's message may quote row values: the log keeps its short error code only
      let code = "-";
      try {
        const c = (await r.json()).code;
        if (typeof c === "string" && /^[A-Za-z0-9_]{1,12}$/.test(c)) code = c;
      } catch (e) { /* not JSON */ }
      logLine("supabase", method, path.split("?")[0], r.status, code);
      const e = err(503, "accounts_error", "the accounts service had a problem; try again in a minute");
      e.dbCode = code;   // (addCredits: a database without the country column yet)
      throw e;
    }
    const t = await r.text();
    return t ? JSON.parse(t) : null;
  }

  /**
   * Remove the sign-in user (Supabase Auth admin API: DELETE /auth/v1/admin/users/<id>, the secret key). Call retire()
   * first: credits_ledger and jobs refuse it while the user still has rows (schema.sql: `on delete restrict`); the
   * retention.pending row goes with it (its trigger writes the done day). A user that is gone already counts as removed.
   */
  async deleteUser(user) {
    const headers = this._headers();
    // a legacy JWT key goes as a bearer token as well; a "sb_secret_…" key in apikey alone (run on the sandbox 2026-12-12)
    let r;
    try {
      r = await this.fetch(`${this.url}/auth/v1/admin/users/${enc(user)}`, { method: "DELETE", headers });
    } catch (e) {
      throw err(503, "accounts_unreachable", "the accounts service could not be reached; try again in a minute");
    }
    if (!r.ok && r.status !== 404) {
      logLine("supabase admin delete", r.status, user);
      throw err(503, "accounts_error", "the accounts service had a problem; try again in a minute");
    }
    return true;
  }

  /** For the daily clean-up's count: how many of these users are asked about (only sign-in ids), and which have no profile. An
   *  answer that is short or empty looks the same as accounts that are gone: nothing may be deleted by it. */
  async withoutProfile(users) {
    const ids = users.filter((u) => UUID_RE.test(u));
    const rows = ids.length ? await this._req("GET", `profiles?id=in.(${ids.join(",")})&select=id`) : [];
    const there = new Set(rows.map((r) => r.id));
    return { asked: ids.length, none: ids.filter((u) => !there.has(u)) };
  }

  /**
   * Account deletion (schema.sql retire_account): move what the law asks us to keep to the retention store, delete the
   * rest of the user's rows; one transaction, safe to repeat. dry: count only. refund: the user's choice (true = owed
   * now, false = claimable: a Korean purchase for 5 years, any other until 120 days after it); jp: the Japan switch.
   * A purchase past 120 days that is not Korean (code past_12_months) is forfeited either way.
   * -> {gone, paid, free, lots: [lot], kept: {purchase, refund, usage, closing, deletion}}
   */
  async retire(user, refund, dry, jp) {
    const r = await this._rpc("retire_account", { p_user: user, p_refund: !!refund, p_dry: !!dry, p_jp: !!jp });
    if (r.ok === false) throw err(500, "server_error", "something went wrong on the server; please try again");
    const k = r.kept || {};
    return { gone: !!r.gone, paid: n0(r.paid), free: n0(r.free), lots: lotsOf(r.lots),
      kept: { purchase: n0(k.purchase), refund: n0(k.refund), usage: n0(k.usage), closing: n0(k.closing), deletion: r.gone ? 0 : n0(k.deletion) } };
  }

  /**
   * The account's paid and free credits and its lots with unused credits (schema.sql credit_lots). held: credits held
   * for a running project, counted as unused. -> {balance, paid, free, lots: [lot], expiring: [{credits, on, days}],
   * block (blockOf: null on a database older than it)}
   */
  async lots(user, jp, held = 0) {
    const r = await this._rpc("credit_lots", { p_user: user, p_jp: !!jp, p_held: n0(held) });
    const expiring = (Array.isArray(r.expiring) ? r.expiring : []).map((e) => ({ credits: n0(e.credits),
      on: DAY_RE.test(e.on || "") ? e.on : null, days: n0(e.days) })).filter((e) => e.on);
    return { balance: Math.floor(Number(r.balance || 0)), paid: n0(r.paid), free: n0(r.free), lots: lotsOf(r.lots), expiring,
      block: blockOf(r.block) };
  }

  /**
   * The account's purchase block (schema.sql pay_block): the buy steps refuse while one holds. -> blockOf's answer; null
   * on a database without the function (an alarm line once: buying stays open as before)
   */
  async payBlock(user) {
    try {
      return blockOf(await this._rpc("pay_block", { p_user: user }));
    } catch (e) {
      if (e.dbCode !== "PGRST202") throw e;
      missing("pay_block");
      return null;
    }
  }

  /**
   * A chargeback event of the reseller (pay_common.js): what = "take" (opened: the purchase's unused credits go, the
   * account cannot buy while it is open) | "back" (decided for us: the same credits come back) | "end" (ended without
   * them: lost, or refunded at the reseller). kind / id name the dispute (pay_refund.js disputeOf). schema.sql
   * dispute_take / dispute_back / dispute_end, under the account's lock. -> {state: "taken" | "open" | "late" | "back" |
   * "held" | "ended" | "early" | "done" | "none", kept_in, credits} | null (no purchase with this order: an order never
   * credited; or no dispute named) | undefined (a database without the functions: alarm once)
   */
  async dispute(what, provider, order, kind, id = null) {
    const fn = what === "back" ? "dispute_back" : what === "end" ? "dispute_end" : "dispute_take";
    let r;
    try {
      r = await this._rpc(fn, { p_provider: provider, p_order: order, p_kind: kind, p_dispute: id });
    } catch (e) {
      if (e.dbCode !== "PGRST202") throw e;
      missing(fn);
      return undefined;
    }
    if (r.ok === false) return null;
    return { state: ["taken", "open", "late", "back", "held", "ended", "early", "done"].includes(r.state) ? r.state : "none",
      kept_in: r.kept_in === "deleted" ? "deleted" : "account", credits: n0(r.credits) };
  }

  /**
   * The refund rules' daily watch (schema.sql refund_watch; counts and sums only). -> {used_refunds, used_value:
   * {"<currency>": minor}, used_12m, blocked, parts, disputes, sent, done, outage} | null (a database without it)
   */
  async refundWatch() {
    let r;
    try {
      r = await this._rpc("refund_watch", {});
    } catch (e) {
      if (e.dbCode !== "PGRST202") throw e;
      return null;
    }
    const used_value = {};
    for (const [c, v] of Object.entries(r.used_value || {})) if (CURRENCY_RE.test(c)) used_value[c] = n0(v);
    return { used_refunds: n0(r.used_refunds), used_value, used_12m: n0(r.used_12m), blocked: n0(r.blocked),
      parts: n0(r.parts), disputes: n0(r.disputes), sent: n0(r.sent), done: n0(r.done), outage: r.outage === true };
  }

  /**
   * A refund without deleting (schema.sql request_refund): the chosen lots' unused credits off the balance now, the
   * amounts owed recorded for the operator. most (reseller, one order): not more unused credits than these, or nothing is
   * taken. -> {busy} | {gone} (reseller only: the account was deleted) | {changed} (more than `most`) |
   * {refunded: [lot], skipped: [{order, code}], creditsTaken}
   */
  async refund(user, orders, jp, reseller = false, most = null) {
    // reseller: the money went back at the reseller already (pay_refund.js): a purchase past its 12 months gives its
    // unused credits up too, and a deleted account is answered gone (never made again)
    const r = await this._rpc("request_refund", { p_user: user, p_orders: orders, p_jp: !!jp, ...(reseller ? { p_reseller: true } : {}),
      ...(most === null ? {} : { p_most: n0(most) }) });
    if (r.ok === false) {
      if (r.reason === "busy") return { busy: true };
      if (r.reason === "gone" && reseller) return { gone: true };
      if (r.reason === "changed" && most !== null) return { changed: true };
      throw err(500, "server_error", "something went wrong on the server; please try again");
    }
    const skipped = (Array.isArray(r.skipped) ? r.skipped : []).map((s) => ({ order: String(s.order || "").slice(0, 100),
      code: SKIP_CODES.includes(s.code) ? s.code : "not_found" }));
    return { busy: false, refunded: lotsOf(r.refunded), skipped, creditsTaken: n0(r.credits_taken) };
  }

  /** A claim after deletion (schema.sql claim_refund). The answer is not passed on (no way to probe order numbers). */
  async claim(order) {
    await this._rpc("claim_refund", { p_order: order });
    return true;
  }

  /**
   * After the sign-in user is deleted: what Supabase Auth keeps of it outside our tables (schema.sql purge_auth_traces:
   * its audit rows with the e-mail address and IP addresses; any session / refresh token left). Never fails the
   * deletion: a table it may not reach (-1) or a failed call is one fixed alarm line, with no id and no e-mail.
   * -> {audit, sessions, refresh_tokens} (rows deleted; -1 = not reached) | null (the call failed)
   */
  async purgeAuth(user) {
    let r;
    try {
      r = await this._rpc("purge_auth_traces", { p_user: user });
    } catch (e) {
      logLine("alarm: auth traces not purged at deletion (call failed)");
      return null;
    }
    const out = { audit: Number(r.audit ?? -1), sessions: Number(r.sessions ?? -1), refresh_tokens: Number(r.refresh_tokens ?? -1) };
    if (r.ok !== true || Object.values(out).some((v) => !(v >= 0)))
      logLine("alarm: auth traces not purged at deletion:", "audit", out.audit, "sessions", out.sessions, "refresh_tokens", out.refresh_tokens);
    return out;
  }

  /**
   * The daily purge (schema.sql purge_retained), then the sweep of audit rows naming users that no longer exist
   * (purge_auth_orphans: rows written after a deletion's purge). -> {records, webhook_events, pay_refs, auth_audit} (rows deleted;
   * auth_audit -1 = not reached or the call failed: an alarm line, the purge itself still counts as done)
   */
  async purge() {
    const r = await this._rpc("purge_retained", {});
    let a = -1;
    try {
      a = Number((await this._rpc("purge_auth_orphans", {})).audit ?? -1);
    } catch (e) { /* logged below */ }
    if (!(a >= 0)) logLine("alarm: auth audit sweep not done");
    return { records: Number(r.records || 0), webhook_events: Number(r.webhook_events || 0), pay_refs: Number(r.pay_refs || 0),
      auth_audit: a >= 0 ? a : -1,
      // the free allowance's guards (schema.sql: network hashes after 30 days, a deleted account's mailbox after 12
      // months); absent on a database whose schema.sql run is older than them
      ...("free_ips" in r ? { free_ips: Number(r.free_ips || 0), free_mailboxes: Number(r.free_mailboxes || 0) } : {}),
      ...("used_refunds" in r ? { used_refunds: Number(r.used_refunds || 0) } : {}) };
  }

  /**
   * A purchase's order reference (schema.sql pay_refs): "wo_" + 32 random hex digits, kept here with the user. The
   * reseller is given only this ref, never the account id (the privacy page's promise); the webhook reads the user back
   * with userOfPayRef. -> ref
   */
  async newPayRef(user, provider) {
    const b = new Uint8Array(16);
    crypto.getRandomValues(b);
    const ref = `wo_${[...b].map((x) => x.toString(16).padStart(2, "0")).join("")}`;
    await this._req("POST", "pay_refs", { ref, user_id: user, provider }, "return=minimal");
    return ref;
  }

  /** The user an order reference of this provider was made for; "" if unknown, purged (30 days) or the account closed. */
  async userOfPayRef(ref, provider) {
    if (!PAY_REF_RE.test(ref || "")) return "";
    const rows = await this._req("GET", `pay_refs?ref=eq.${enc(ref)}&provider=eq.${enc(provider)}&select=user_id&limit=1`);
    return rows && rows[0] && typeof rows[0].user_id === "string" ? rows[0].user_id : "";
  }

  /**
   * The daily cap on new order references, before the buy step makes one: the user's pay_refs rows of the last 24 h
   * (read through the REST API, at most `cap` rows, so no count header and no schema change). `cap`
   * of them already -> 429 too_many_orders {max}. A failed read throws (503 accounts_*), so no reference is made then
   * (closed on failure). Two clicks at the same moment can both pass at cap - 1: a brake on rows
   * made without paying (RATE_PAY is the per-minute one), not a count to the unit.
   */
  async capPayRefs(user, nowMs, cap) {
    const since = new Date(nowMs - 86400000).toISOString();
    const rows = await this._req("GET",
      `pay_refs?user_id=eq.${enc(user)}&created_at=gte.${enc(since)}&select=created_at&limit=${cap}`);
    if (!Array.isArray(rows)) throw err(503, "accounts_error", "the accounts service had a problem; try again in a minute");
    if (rows.length >= cap)
      throw err(429, "too_many_orders", "too many orders started in the last 24 hours; try again later", { max: cap });
  }

  /** Whether the ledger holds a row with this ref (a payment's own id, e.g. polar:<order id>), i.e. it was credited. */
  async hasLedgerRef(ref) {
    const rows = await this._req("GET", `credits_ledger?ref=eq.${enc(ref)}&select=id&limit=1`);
    return Array.isArray(rows) && rows.length > 0;
  }

  /**
   * A purchase row by its ref (the payment's own id: polar:<order id>): the account is found by the
   * order, not by its order reference (gone after 30 days). -> {user_id, delta, amount_minor, currency, created_at}
   * | null (no such purchase: an unknown order, or a deleted account's: retire_account moved it to the retention store)
   */
  async purchaseOf(ref) {
    const rows = await this._req("GET",
      `credits_ledger?ref=eq.${enc(ref)}&select=user_id,reason,delta,amount_minor,currency,created_at&limit=1`);
    const r = Array.isArray(rows) ? rows[0] : null;
    return r && typeof r.user_id === "string" && String(r.reason || "").startsWith("purchase:") ? r : null;
  }

  /**
   * A refund at the reseller of a deleted account's purchase (schema.sql retained_refund: its kept record, once per
   * refund). rf: refundOf's answer. -> {state: "none" | "in" | "old" | "void" | "done", credits, used, counted, count,
   * blocked, below, paid} | undefined (a database without the function: alarm once; the caller goes on as before)
   */
  async retainedRefund(provider, rf) {
    const big = (v) => (v === null || v === undefined || !Number.isFinite(Number(v)) ? null : Math.floor(Number(v)));
    let r;
    try {
      r = await this._rpc("retained_refund", { p_provider: provider, p_order: rf.order, p_key: rf.key, p_full: !!rf.full,
        p_num: big(rf.num), p_den: big(rf.den), p_amount: big(rf.amount),
        p_currency: CURRENCY_RE.test(rf.currency || "") ? rf.currency : null, p_cumulative: !!rf.cumulative });
    } catch (e) {
      if (e.dbCode !== "PGRST202") throw e;
      missing("retained_refund");
      return undefined;
    }
    const state = ["none", "in", "old", "void", "done"].includes(r && r.state) ? r.state : null;
    if (!state) throw err(503, "accounts_error", "the accounts service had a problem; try again in a minute");
    return { state, credits: r.credits === null || r.credits === undefined ? null : n0(r.credits), used: n0(r.used),
      counted: r.counted === true, count: n0(r.count), blocked: r.blocked === true, below: r.below === true, paid: r.paid === true };
  }

  /** The rows about one purchase (`lot` = its ref): refund_owed / refund / chargeback / lapse (schema.sql "Reasons"). */
  async lotRows(lot) {
    const rows = await this._req("GET", `credits_ledger?lot=eq.${enc(lot)}&select=reason,delta,ref,amount_minor,currency&limit=1000`);
    return Array.isArray(rows) ? rows : [];
  }

  /**
   * The refunds at the reseller recorded for one purchase: the account's rows whose ref starts with `prefix`
   * ("refund:<purchase ref>:"; with or without `lot`, see pay_refund.js). LIKE's `_` matches any one character, so the
   * prefix is checked here once more, and that only the refund's own key follows it (with a ":" in it, it is another
   * order's, whose number starts with this one's). -> [{ref, lot, amount_minor, currency}]
   */
  async refundRows(user, prefix) {
    const rows = await this._req("GET",
      `credits_ledger?user_id=eq.${enc(user)}&ref=like.${enc(`${prefix}*`)}&select=ref,lot,amount_minor,currency&limit=1000`);
    return (Array.isArray(rows) ? rows : []).filter((r) => String(r.ref || "").startsWith(prefix)
      && !String(r.ref).slice(prefix.length).includes(":"));
  }

  /**
   * A refund paid at the reseller (pay_refund.js): a `refund:<provider>` row of delta 0, as mark_refund_paid writes it,
   * written by schema.sql refund_part under the account's lock while the purchase (`lot`) is still the account's, so the
   * account's refund, its deletion or the operator's read it in or came first. soFar: the money of ALL refunds of the
   * order so far (or null: not known); the row's own amount, what the rows recorded before do not hold yet, is worked
   * out there, under the lock, never here (two events of one order at the same moment read the same rows). onLot: the
   * row names the purchase (closes it, pays what refund_owed recorded); else, only while the purchase is open (or closed
   * by nothing but an open dispute), a refund whose credits stay with the account: no count changes (schema.sql paid_lots:
   * a row of delta 0 without a lot adds 0 to the free credits). Its unique ref makes it once per refund. paid
   * (onLot): the credits the refunds so far paid back. What they are above the credits the purchase's rows took is worked
   * out there too, under the lock: first the credits a project gave back since, as far as the account still has them, go;
   * the rest are used credits refunded, counted in the same call, once per purchase and only with a row that is written
   * (schema.sql record_used_refund: the second purchase within 12 months blocks the account for 12 months); an excess of
   * at most `slack` is not counted, nor one of a purchase charged back or lapsed.
   * closed: the purchase was read as closed (onLot): open now is "open" also with nothing unused. took: a part of the
   * price, measured against these credits that open disputes took: "busy" while a project holds paid credits, "open" when
   * the disputes hold another number now.
   * -> {state: "written" | "in" (its ref is in already) | "old" (a later state of the order's refunds is in) | "closed"
   * (closed since it was read; not onLot) | "open" (open again since it was read: a dispute won; or other credits than
   * `took`) | "busy" (also when a project holds the given-back credits) | "gone" (the account deleted since), since
   * (written: the money of the refund rows that name the purchase, this one included), void (charged back or lapsed), over
   * (the used credits refunded), slack (they are within `slack`), counted (this purchase counted now, not before), count
   * (such purchases within 12 months)}
   */
  async refundPart(user, provider, lot, ref, soFar, currency, onLot = false, paid = 0, { closed = false, took = null, slack = 0 } = {}) {
    const r = await this._rpc("refund_part", { p_user: user, p_provider: provider, p_lot: lot, p_ref: ref,
      p_amount: soFar, p_currency: currency, p_on_lot: !!onLot, p_cumulative: true, ...(paid > 0 ? { p_paid: n0(paid) } : {}),
      ...(closed ? { p_closed: true } : {}), ...(took !== null ? { p_took: Math.trunc(took) } : {}), ...(slack > 0 ? { p_slack: n0(slack) } : {}) });
    if (!["written", "in", "old", "closed", "open", "busy", "gone"].includes(r.state)) throw err(503, "accounts_error", "the accounts service had a problem; try again in a minute");
    return { state: r.state, since: n0(r.since), void: r.void === true, over: n0(r.over), slack: r.slack === true,
      counted: r.counted === true, count: n0(r.count) };
  }

  /** The daily expiry (schema.sql expire_lots). -> {lapsed, credits, remind_30, remind_14, remind_7} (counts) */
  async expire() {
    const r = await this._rpc("expire_lots", {});
    return { lapsed: n0(r.lapsed), credits: n0(r.credits), remind_30: n0(r.remind_30), remind_14: n0(r.remind_14),
      remind_7: n0(r.remind_7) };
  }

  /**
   * The unused paid value (schema.sql unused_paid_value): per currency, all of it (what refunding every unused paid
   * credit in full would cost that day) and the part bought in Japan (the Japan watch). -> {value: {"<currency>": <minor
   * units>}, jp: {…} (null on a database older than it), unpriced} (numbers only)
   */
  async paidValue() {
    const r = await this._rpc("unused_paid_value", {});
    const value = {}, jp = r.jp && typeof r.jp === "object" ? {} : null;
    for (const [c, v] of Object.entries(r.value || {})) if (CURRENCY_RE.test(c)) value[c] = n0(v);
    for (const [c, v] of Object.entries(r.jp || {})) if (jp && CURRENCY_RE.test(c)) jp[c] = n0(v);
    return { value, jp, unpriced: n0(r.unpriced) };
  }

  /** Every row of a table for one user, 1000 at a time (PostgREST answers at most its max-rows, 1000 on Supabase). */
  async _all(table, user, select, order) {
    const out = [];
    for (let offset = 0; ; offset += 1000) {
      const rows = await this._req("GET",
        `${table}?user_id=eq.${enc(user)}&select=${select}&order=${order}&limit=1000&offset=${offset}`);
      out.push(...(rows || []));
      if (!rows || rows.length < 1000) return out;
    }
  }

  /** The user's own credit history (GET /api/account/history): its ledger rows and its projects' page counts. */
  async history(user) {
    const L0 = "reason,delta,job_id,ref,lot,created_at";
    const J0 = "id,status,pages_done,free_used,free_held,paid_used,paid_held,engine,created_at,updated_at";
    const read = (more) => Promise.all([
      this._all("credits_ledger", user, more ? `${L0},free,amount_minor,currency` : L0, "created_at.asc,id.asc"),
      this._all("jobs", user, more ? `${J0},unit,pages_read,boxes,quote` : J0, "created_at.asc"),
    ]);
    let ledger, jobs;
    try {
      [ledger, jobs] = await read(true);   // with the box rule's columns (the free part of a row; a project's counts)
    } catch (e) {
      // a database whose schema.sql run is older than the box rule: the history as before it
      if (e.dbCode !== "42703") throw e;
      [ledger, jobs] = await read(false);
    }
    return { ledger, jobs };
  }

  // ------------------------------------------------------------ reading
  /**
   * The profile's plan; null when the user has no profiles row. The row is made at sign-up (schema.sql trigger) and
   * goes at account deletion (retire_account, before the sign-in user): no row = a closed account, whose access token
   * may still be valid for up to an hour.
   */
  async plan(user) {
    const rows = await this._req("GET", `profiles?id=eq.${enc(user)}&select=plan`);
    if (!rows || !rows[0]) return null;
    return rows[0].plan === "paid" ? "paid" : "free";
  }

  /**
   * The profile with its free allowance's state (src/freeguard.js; schema.sql free_decide). -> {plan, freeState (null =
   * not decided yet), recheckAt (when a refused state is decided again), mailHash (the mailbox hash it was decided
   * with), counted (its allowance counted against a network: free_first_hold), legacy (an account from before the
   * guards), guarded: true}, {plan, freeState: null, guarded: false} on a database whose schema.sql run is older than
   * the guards (2026-12-17: these columns), or null when the user has no profiles row (a closed account, as plan()).
   */
  async profile(user) {
    let rows, guarded = true;
    const cols = "plan,free_state,free_recheck_at,free_mail_hash,free_net_counted,free_legacy";
    try {
      rows = await this._req("GET", `profiles?id=eq.${enc(user)}&select=${cols},refund_block_until`);
    } catch (e) {
      if (e.dbCode !== "42703") throw e;
      try {
        rows = await this._req("GET", `profiles?id=eq.${enc(user)}&select=${cols}`);
      } catch (e2) {
        if (e2.dbCode !== "42703") throw e2;
        guarded = false;
        rows = await this._req("GET", `profiles?id=eq.${enc(user)}&select=plan`);
      }
    }
    if (!rows || !rows[0]) return null;
    const r = rows[0];
    const until = typeof r.refund_block_until === "string" && ISO_RE.test(r.refund_block_until) ? r.refund_block_until : null;
    return { plan: r.plan === "paid" ? "paid" : "free", guarded, blockUntil: until,
      freeState: guarded && FREE_STATES.includes(r.free_state) ? r.free_state : null,
      recheckAt: guarded && typeof r.free_recheck_at === "string" ? r.free_recheck_at : null,
      mailHash: guarded && typeof r.free_mail_hash === "string" ? r.free_mail_hash : null,
      counted: guarded && r.free_net_counted === true, legacy: guarded && r.free_legacy === true };
  }

  /**
   * Decide the account's free allowance (schema.sql free_decide: under the profile's row lock; the mailbox claim and
   * the network count in the same transaction). h: {mail, ip} (keyed hashes or null), disposable, perIp, days, months.
   * -> the state (FREE_STATES), null when the account has no profile, undefined when the function is missing.
   */
  async freeDecide(user, h) {
    let r;
    try {
      r = await this._rpc("free_decide", { p_user: user, p_mail_hash: h.mail || null, p_disposable: !!h.disposable,
        p_ip_hash: h.ip || null, p_ip_cap: n0(h.perIp), p_ip_days: n0(h.days) || IP_KEEP_DAYS, p_mailbox_months: n0(h.months) || 12 });
    } catch (e) {
      if (e.dbCode === "PGRST202") return undefined;
      throw e;
    }
    if (r.ok === false && r.reason === "closed") return null;
    if (r.ok !== true || !FREE_STATES.includes(r.state)) throw err(500, "server_error", "something went wrong on the server; please try again");
    return r.state;
  }

  /**
   * The deletion notice's address (schema.sql notice_to: the sign-in service's confirmed address and the page language
   * the page last told it, only for an account with a profile that is open, not being deleted and not banned).
   * -> {email, lang} or null (no mail). A database without the function: its error (dbCode PGRST202) goes up.
   */
  async noticeTo(user) {
    const r = await this._rpc("notice_to", { p_user: user });
    if (!r || typeof r.email !== "string" || !r.email.trim()) return null;
    return { email: r.email.trim(), lang: typeof r.lang === "string" ? r.lang : "" };
  }

  /**
   * The first project's acknowledgement (schema.sql account_ack): the time the account ticked "each
   * project is deleted 14 days after I start it", kept on its profile; the first tick only (a later call keeps it).
   * -> its time (ISO), null when the account has no profile, undefined when the database has no such function yet.
   */
  async accountAck(user) {
    let r;
    try {
      r = await this._rpc("account_ack", { p_user: user });
    } catch (e) {
      if (e.dbCode === "PGRST202") return undefined;
      throw e;
    }
    return r && typeof r.ack_at === "string" && r.ack_at ? r.ack_at : null;
  }

  /** The acknowledgement's time: an ISO time, null (not ticked; or no profile), undefined (no such column yet). */
  async ackAt(user) {
    let rows;
    try {
      rows = await this._req("GET", `profiles?id=eq.${enc(user)}&select=ack_at`);
    } catch (e) {
      if (e.dbCode === "42703") return undefined;
      throw e;
    }
    const v = rows && rows[0] ? rows[0].ack_at : null;
    return typeof v === "string" && v ? v : null;
  }

  async balance(user) {
    const rows = await this._req("GET", `credit_balances?user_id=eq.${enc(user)}&select=balance`);
    return Number((rows && rows[0] && rows[0].balance) || 0);
  }

  /**
   * The month's free units used and held by the projects of one rule (jobs.unit: "page" or "credit"; free pages
   * and free credits are two allowances, each counted over its own projects, as schema.sql hold_pages / hold_credits
   * count them). A database whose schema.sql run is older than the box rule has page projects only.
   */
  async freeUsed(user, nowMs, unit = "page") {
    const q = `jobs?user_id=eq.${enc(user)}&created_at=gte.${enc(monthStartIso(nowMs))}`;
    const mine = async () => {
      try {
        return await this._req("GET", `${q}&unit=eq.${unit === "credit" ? "credit" : "page"}&select=free_used,free_held`);
      } catch (e) {
        if (e.dbCode !== "42703") throw e;
        return unit === "credit" ? [] : this._req("GET", `${q}&select=free_used,free_held`);
      }
    };
    const [rows, moved] = await Promise.all([mine(), unit === "credit" ? this._movedIn(user, nowMs) : []]);
    return [...(rows || []), ...moved].reduce((s, r) => s + Number(r.free_used || 0) - Number(r.free_prev || 0) + Number(r.free_held || 0), 0);
  }

  /** The rows of earlier months that count to this one now (freeMonth); a database without the two columns has none. */
  async _movedIn(user, nowMs) {
    const since = enc(monthStartIso(nowMs));
    try {
      return (await this._req("GET", `jobs?user_id=eq.${enc(user)}&created_at=lt.${since}&free_since=gte.${since}`
        + "&unit=eq.credit&select=id,free_used,free_prev,free_held")) || [];
    } catch (e) {
      if (e.dbCode !== "42703") throw e;
      return [];
    }
  }

  /**
   * Before a hold of a project of an earlier month while nothing is on sale (schema.sql free_month): the project counts
   * to this month from now on and takes its free credits; what it had used stays the earlier month's. Safe to repeat. A
   * database without the function: nothing happens (one alarm line), the hold is refused as before (not_enough_credits).
   */
  async freeMonth(user, job, nowMs) {
    try {
      await this._rpc("free_month", { p_user: user, p_job: job, p_since: monthStartIso(nowMs) });
    } catch (e) {
      if (e.dbCode !== "PGRST202") throw e;
      if (!warnedMonth) { warnedMonth = true; logLine("alarm: free_month missing: run schema.sql"); }
    }
  }

  /**
   * -> {plan, balance, freeLeft, available, unit}. "paid" = the profile says so or the user holds credits. known: the
   * profile's plan when the request read it already (index.js, before every write), so it is not read twice. unit: the
   * allowance of which rule ("page" | "credit"; a project's own rule for its holds); left out: the rule new projects get
   * (limits.js freePerMonth: credits under BOX_BILLING, else pages).
   * Throws 401 account_closed when the user has no profile (a closed account).
   */
  async account(user, nowMs, L, known, unit) {
    const u = unit === "credit" || unit === "page" ? unit : L.boxBilling ? "credit" : "page";
    const [plan, balance, used] = await Promise.all([known || this.plan(user), this.balance(user), this.freeUsed(user, nowMs, u)]);
    if (!plan) throw closedErr();
    const freeLeft = Math.max(0, (u === "credit" ? L.freeCreditsPerMonth : L.freePagesPerMonth) - used);
    return { plan: plan === "paid" || balance > 0 ? "paid" : "free", balance, freeLeft, available: freeLeft + Math.max(0, balance), unit: u };
  }

  async job(user, job) {
    const rows = await this._req("GET", `jobs?user_id=eq.${enc(user)}&id=eq.${enc(job)}&select=*`);
    return (rows && rows[0]) || null;
  }

  async heldJobs(user) {
    const rows = await this._req("GET", `jobs?user_id=eq.${enc(user)}&status=eq.held&select=id`);
    return (rows || []).map((r) => r.id);
  }

  /**
   * The held projects with the rule each lives under (jobs.unit): -> [{id, box}]. A database whose schema.sql run is
   * older than the box rule has page projects only.
   */
  async heldUnits(user) {
    let rows;
    try {
      rows = await this._req("GET", `jobs?user_id=eq.${enc(user)}&status=eq.held&select=id,unit`);
    } catch (e) {
      if (e.dbCode !== "42703") throw e;
      return (await this.heldJobs(user)).map((id) => ({ id, box: false }));
    }
    return (rows || []).map((r) => ({ id: r.id, box: r.unit === "credit" }));
  }

  /**
   * The pages held now for projects that run, per project, as far as they come back to `available` (of the allowance
   * `unit`: "page" | "credit") when it ends: every bought credit held, and the free units held by a project of that rule
   * started this month or moved into it (one of an earlier month gives its free units back to that month; the other
   * rule's free units go back to the other allowance). -> [{id, pages}]
   */
  async heldPages(user, nowMs, unit = "page") {
    const since = Date.parse(monthStartIso(nowMs));
    const q = `jobs?user_id=eq.${enc(user)}&status=eq.held`;
    let rows;
    try {
      rows = await this._req("GET", `${q}&select=id,free_held,paid_held,created_at,unit`);
    } catch (e) {
      if (e.dbCode !== "42703") throw e;
      rows = await this._req("GET", `${q}&select=id,free_held,paid_held,created_at`);
    }
    const mine = (r) => (r.unit === "credit" ? "credit" : "page") === (unit === "credit" ? "credit" : "page");
    const moved = unit === "credit" && (rows || []).some((r) => mine(r) && Date.parse(r.created_at) < since)
      ? new Set((await this._movedIn(user, nowMs)).map((r) => r.id)) : new Set();
    return (rows || []).map((r) => ({ id: r.id,
      pages: n0(r.paid_held) + (mine(r) && (Date.parse(r.created_at) >= since || moved.has(r.id)) ? n0(r.free_held) : 0) }));
  }

  /** Was this project's row made (its first start) before this month? Then a ▶ Continue takes no free pages (hold_pages). */
  async startedBefore(user, job, nowMs) {
    const rows = await this._req("GET", `jobs?user_id=eq.${enc(user)}&id=eq.${enc(job)}&select=created_at`);
    const at = rows && rows[0] ? Date.parse(rows[0].created_at) : NaN;
    return Number.isFinite(at) && at < Date.parse(monthStartIso(nowMs));
  }

  // ------------------------------------------------------------ writing
  async _ledgerRow(row) {
    // ignore-duplicates: a row whose ref exists already is skipped and nothing comes back
    const out = await this._req("POST", "credits_ledger?on_conflict=ref", row,
      "resolution=ignore-duplicates,return=representation");
    return Array.isArray(out) && out.length > 0;
  }

  /** POST /rest/v1/rpc/<fn>: a function of schema.sql. PostgREST answers a jsonb result as the value itself. */
  async _rpc(fn, args) {
    const out = await this._req("POST", `rpc/${fn}`, args);
    const v = Array.isArray(out) ? out[0] : out;
    return v && typeof v === "object" && fn in v && Object.keys(v).length === 1 ? v[fn] : (v || {});
  }

  /**
   * Hold `pages` for a project (free pages first, then credits), in one SQL function (schema.sql hold_pages) that
   * locks the user's profile row: two projects started at the same moment cannot both spend the same pages.
   * A first start makes the jobs row; a later ▶ Continue of a settled project holds again (with no free pages when the
   * row was made before this month: its free use counts to that month).
   * -> {free, paid}. Throws 402 when the pages are not there, 409 when the project is held already (a second start).
   */
  async hold(user, job, pages, nowMs, L, engine) {
    const r = await this._holdRpc("hold_pages", "page", {
      p_user: user, p_job: job, p_pages: pages, p_free_per_month: L.freePagesPerMonth, p_since: monthStartIso(nowMs),
      p_engine: engine || null,
    }, L, { asked: "pages", agreed: pages });
    if (r.ok) return { free: Number(r.free || 0), paid: Number(r.paid || 0) };
    if (r.reason === "held") throw err(409, "started_already", "this project has started already");
    const available = Number.isFinite(Number(r.available)) ? Number(r.available) : 0;
    throw err(402, "not_enough_pages", "not enough pages left: buy a page pack or wait for next month's free pages",
      { pages, available });
  }

  /**
   * The project reached a final state: keep what was lettered, give the rest back; pages lettered beyond the hold are
   * never taken, nobody agreed to them (schema.sql settle_pages; same lock as hold). Runs once per hold.
   * -> {settled, refund, used, extra (0; more only from a database whose schema.sql run is older), unpaid}
   */
  async settle(user, job, pagesDone, nowMs, L) {
    const r = await this._rpc("settle_pages", {
      p_user: user, p_job: job, p_done: Math.max(0, Math.floor(Number(pagesDone || 0))),
      p_free_per_month: L.freePagesPerMonth, p_since: monthStartIso(nowMs),
    });
    // an alarm: a task lettered more than was held for it (max_pages should make this impossible); logged, not charged
    if (Number(r.unpaid || 0) > 0)
      logLine("settle", user, job, "pages beyond the hold not covered:", Number(r.unpaid));
    return { settled: !!r.settled, refund: Number(r.refund || 0), used: Number(r.used || 0), extra: Number(r.extra || 0),
      unpaid: Number(r.unpaid || 0) };
  }

  /**
   * A hold (hold_pages / hold_credits: fn, rule "page" / "credit", their arguments). While L.freeNet is set (freeguard.js
   * freeGate: an "ok" account whose allowance has not counted against a network yet) and the hold may take free units,
   * the hold goes through schema.sql free_first_hold: the network's place is taken there, at the account's first hold
   * that takes free units, or the account turns "ip" (a full network) and the hold takes none (a hold refused there
   * counts nothing; the next one goes there again: free_first_hold checks the account's count under its lock). L is the
   * request's own (cx.L): after an "ip" its allowances read 0; once counted, its holds go straight on. -> the hold's answer.
   * Every hold of the service goes through here, with `yes` = the price question it answers and the most the person
   * agreed to: without one, or above it, it is refused before any call goes out (one alarm line; nothing is taken).
   */
  async _holdRpc(fn, rule, a, L, yes) {
    if (L && L.blockedUntil) throw refundBlockErr(L.blockedUntil);
    const n = rule === "page" ? a.p_pages : a.p_credits;
    if (!agreedTo(yes, n)) {
      logLine("alarm: hold without an agreed price refused", a.p_user, a.p_job, n0(n),
        yes && ASKED.includes(yes.asked) ? yes.asked : "none", yes ? n0(yes.agreed) : 0);
      throw notAgreed();
    }
    const go = () => (rule === "page" ? this._rpc(fn, a) : this._named(fn, a, yes));   // (hold_pages names its rows itself)
    const net = L && L.freeNet;
    if (!net || !(n0(a.p_free_per_month) > 0)) return go();
    let r;
    try {
      r = await this._named("free_first_hold", { p_rule: rule, p_user: a.p_user, p_job: a.p_job,
        p_n: n, p_free_per_month: a.p_free_per_month, p_since: a.p_since,
        p_engine: a.p_engine, p_ip_hash: net.ip || null, p_ip_cap: n0(net.perIp), p_ip_days: n0(net.days) || IP_KEEP_DAYS }, yes);
    } catch (e) {
      if (e.dbCode !== "PGRST202") throw e;
      if (!warnedFirstHold) { warnedFirstHold = true; logLine("alarm: free_first_hold missing: run schema.sql"); }
      L.freeNet = null;
      return go();
    }
    if (r && typeof r.free_state === "string" && r.free_state !== "ok") {
      if (r.free_state === "ip") logLine("free allowance refused", "ip");   // the state's word only
      Object.assign(L, { freePagesPerMonth: 0, freeCreditsPerMonth: 0, freeNet: null });
    } else if (r && r.ok && n0(r.free) > 0) L.freeNet = null;   // counted now
    return r;
  }

  /**
   * A hold's SQL function called with its price question (p_asked, p_agreed). A database whose schema.sql run is older
   * does not know the two (PGRST202): called as before then, with one alarm line; once schema.sql ran, the call without
   * them is refused there ('unnamed'), so this way back is shut for good.
   */
  async _named(fn, a, yes) {
    try {
      return await this._rpc(fn, { ...a, p_asked: yes.asked, p_agreed: yes.agreed });
    } catch (e) {
      if (e.dbCode !== "PGRST202") throw e;
      const r = await this._rpc(fn, a);
      if (!warnedAsked) { warnedAsked = true; logLine("alarm: holds do not keep their price question: run schema.sql"); }
      return r;
    }
  }

  /** Does the ledger hold anything for this project now, whatever its row in the list says? */
  async isHeld(user, job) {
    const j = await this.job(user, job);
    return !!j && j.status === "held";
  }

  /**
   * Settle a project as if every page held were lettered: for a project whose own status cannot be read (nothing is
   * given back that is not proven unused). -> as settle(); {settled: false} when it is not held.
   */
  async settleAllHeld(user, job, nowMs, L) {
    const j = await this.job(user, job);
    if (!j || j.status !== "held") return { settled: false, refund: 0, used: 0, extra: 0, unpaid: 0 };
    return this.settle(user, job, n0(j.free_used) + n0(j.paid_used) + n0(j.free_held) + n0(j.paid_held), nowMs, L);
  }

  // ------------------------------------------------------------ the box rule (schema.sql hold_credits / settle_credits)
  /**
   * Hold `credits` for a project of the box rule (free credits first, then paid ones), as hold() does for pages: one
   * SQL function under the profile's row lock. -> {free, paid, holds (the hold's number: a settle may name it;
   * null when the answer has none)}. Throws 402 not_enough_credits, 409 started_already (a hold is open), 409
   * billing_rule (the project's record is of the page rule: never mixed).
   * yes: {asked, agreed} = the price question this hold answers and the most the person said yes to (projects.js yesOf);
   * null, or credits above it: 500 hold_failed (`refused`), nothing taken.
   */
  async holdCredits(user, job, credits, nowMs, L, engine, yes) {
    const r = await this._holdRpc("hold_credits", "credit", {
      p_user: user, p_job: job, p_credits: credits, p_free_per_month: L.freeCreditsPerMonth, p_since: monthStartIso(nowMs),
      p_engine: engine || null,
    }, L, yes);
    if (r.ok) return { free: Number(r.free || 0), paid: Number(r.paid || 0),
      holds: Number.isSafeInteger(r.holds) && r.holds > 0 ? r.holds : null };
    if (r.reason === "held") throw err(409, "started_already", "this project has started already");
    if (r.reason === "unit") {
      logLine("alarm: hold", user, job, "the project's record is of the other billing rule");
      throw err(409, "billing_rule", "this project is billed under another rule");
    }
    if (r.reason === "unnamed") {   // the database's own refusal of the same thing
      logLine("alarm: hold without an agreed price refused by the database", user, job, credits);
      throw notAgreed();
    }
    if (r.reason !== "short") throw err(500, "hold_failed", "the credits could not be held");
    const available = Number.isFinite(Number(r.available)) ? Number(r.available) : 0;
    throw err(402, "not_enough_credits", "not enough credits left: buy credits or wait for next month's free credits",
      { credits, available });
  }

  /**
   * Tell the ledger a box project's whole credits so far (box.js chargeOf): the open hold pays what is new, never more
   * than it holds, and the rest of it comes back. back = true: the total may fall (the reading of failed pages), and the
   * difference comes back, paid credits first. pages / boxes: the counts behind `used`, kept in the project's record
   * (null = as they are). Safe to repeat: a second call with the same numbers changes nothing. idle = true: a give-back
   * for a project seen with no hold open; nothing happens while a hold is open (one opened since: its settle gives back).
   * holds: the number of the hold the caller knows of (hold_credits' answer, the row's hold_n): nothing happens when the
   * ledger's last hold is another one (a newer hold, made since the caller read the project); null: any.
   * flat (pricing v2, box.js setupsOf): the credits of `used` that are fixed setups, kept in the record for the
   * daily check (c4); null / left out: not sent (a project of the list before; the record keeps what it had).
   * -> {settled, used, over, refund, back, total, open (nothing happened: a hold is open that the call did not name)}
   */
  async settleCredits(user, job, used, pages, boxes, back = false, idle = false, holds = null, flat = null) {
    const whole = (v) => (v === null || v === undefined ? null : Math.max(0, Math.floor(Number(v) || 0)));
    const r = await this._rpc("settle_credits", {
      p_user: user, p_job: job, p_used: whole(used) || 0, p_pages: whole(pages), p_boxes: whole(boxes), p_back: back === true,
      ...(idle === true ? { p_idle: true } : {}),
      ...(Number.isSafeInteger(holds) && holds > 0 ? { p_holds: holds } : {}),
      ...(Number.isSafeInteger(flat) && flat >= 0 ? { p_flat: flat } : {}),
    });
    if (r.ok === false) {
      logLine("alarm: settle", user, job, "the project's record is of the other billing rule");
      return { settled: false, used: 0, over: 0, refund: 0, back: 0, total: 0 };
    }
    // an alarm: the counts cost more than was held (a task's hold covers all it may letter); logged, never charged
    if (Number(r.over || 0) > 0) logLine("alarm: settle", user, job, "credits beyond the hold not charged:", Number(r.over));
    // open: an idle give-back found a hold open and did nothing (the caller then keeps its record as it was)
    return { settled: !!r.settled, used: Number(r.used || 0), over: Number(r.over || 0), refund: Number(r.refund || 0),
      back: Number(r.back || 0), total: Number(r.total || 0), open: r.open === true };
  }

  /**
   * The daily self-check of the money records (schema.sql billing_check): the projects' records against the ledger's
   * movements. -> {ok, projects, c1 … c10} (counts only), or null on a database whose schema.sql run is older.
   */
  async billingCheck(nowMs, L, price) {
    let r;
    try {
      // (c6 per allowance: the page projects' free pages against the free pages, the box projects' free credits
      // against the free credits)
      r = await this._rpc("billing_check", {
        p_free_per_month: L.freePagesPerMonth, p_free_credits: L.freeCreditsPerMonth,
        p_since: monthStartIso(nowMs), p_keep_days: L.keepDays, p_read: price.read, p_box: price.box,
      });
    } catch (e) {
      if (e.dbCode !== "PGRST202") throw e;
      return null;
    }
    const out = { ok: r.ok === true, projects: n0(r.projects) };
    for (const k of BILLING_CHECKS) out[k] = n0(r[k]);
    out.ok = out.ok && BILLING_CHECKS.every((k) => out[k] === 0);
    return out;
  }

  /**
   * Credits bought: one lot. `ref` = the payment's own id (one purchase adds once, whatever events report it); price
   * (minor unit) and currency as the webhook reported them, null when it did not; country = the billing country
   * (ISO 3166-1 alpha-2, the refund rule's Korean test: schema.sql lot_is_kr), null when the reseller gave none.
   * -> added?
   */
  async addCredits(user, credits, ref, reason, price = null, currency = null, country = null) {
    const row = { user_id: user, delta: credits, reason, job_id: null, ref, amount_minor: price, currency };
    if (!COUNTRY_RE.test(country || "")) return this._ledgerRow(row);
    try {
      return await this._ledgerRow({ ...row, country });
    } catch (e) {
      // a database whose schema.sql run is older than the country column (2026-12-10): the purchase is credited
      // without it (the lot then counts as Korean only when paid in KRW) and the operator's alarm says to run schema.sql
      if (e.dbCode !== "PGRST204") throw e;
      logLine("alarm: credits_ledger has no country column: run schema.sql");
      return this._ledgerRow(row);
    }
  }

  /** -> true when this event id is new. */
  async recordEvent(provider, eventId, type) {
    const out = await this._req("POST", "webhook_events?on_conflict=provider,event_id",
      { provider, event_id: eventId, event_type: type || null }, "resolution=ignore-duplicates,return=representation");
    return Array.isArray(out) && out.length > 0;
  }

  async seenEvent(provider, eventId) {
    const rows = await this._req("GET",
      `webhook_events?provider=eq.${enc(provider)}&event_id=eq.${enc(eventId)}&select=event_id`);
    return !!(rows && rows.length);
  }

  // ------------------------------------------------ the opening alert (waitlist.js; schema.sql "the opening alert")
  /** A sign-up: schema.sql waitlist_join. -> {mail: whether the confirmation mail goes now, at: the sign-up time (ISO) or null} */
  async waitlistJoin(email, lang, confirmHash, unsubHash, gapMinutes, maxMails) {
    const r = await this._rpc("waitlist_join", { p_email: email, p_lang: lang, p_confirm_hash: confirmHash, p_unsub_hash: unsubHash,
      p_gap_minutes: gapMinutes, p_max_mails: maxMails });
    return { mail: r.mail === true, at: typeof r.at === "string" ? r.at : null };
  }

  /** The confirmation mail could not be sent: schema.sql waitlist_mail_failed. */
  async waitlistMailFailed(email, confirmHash) {
    await this._rpc("waitlist_mail_failed", { p_email: email, p_confirm_hash: confirmHash });
  }

  /**
   * The confirmation link: schema.sql waitlist_confirm. open: after the opening (the row goes instead).
   * -> {state: "confirmed" | "already" | "open" | "unknown", lang}
   */
  async waitlistConfirm(hash, open = false) {
    const r = await this._rpc("waitlist_confirm", { p_hash: hash, p_open: !!open });
    return { state: ["confirmed", "already", "open"].includes(r.state) ? r.state : "unknown", lang: typeof r.lang === "string" ? r.lang : "" };
  }

  /** The remove link: schema.sql waitlist_unsubscribe. -> {state: "removed" | "unknown"} */
  async waitlistUnsubscribe(hash) {
    const r = await this._rpc("waitlist_unsubscribe", { p_hash: hash });
    return { state: r.state === "removed" ? "removed" : "unknown" };
  }

  /** The daily clean-up: schema.sql waitlist_clean. -> {pending, sent} (rows deleted) */
  async waitlistClean(pendingDays, afterDays) {
    const r = await this._rpc("waitlist_clean", { p_pending_days: pendingDays, p_after_days: afterDays });
    return { pending: n0(r.pending), sent: n0(r.sent) };
  }

  // ------------------------------------------------ the free one-page translator (onepage.js; schema.sql "the free one-page translator")
  /** A page is asked for: schema.sql onepage_take. -> {ok, why: "" | "off" | "visitor" | "failing" | "day" | "busy" | "again"} */
  async onepageTake(id, net, perVisitor, perDay) {
    const r = await this._rpc("onepage_take", { p_id: id, p_net: net, p_visitor: perVisitor, p_day: perDay });
    return { ok: r.ok === true, why: r.ok === true ? "" : String(r.why || "off") };
  }

  /** A page's end, once: schema.sql onepage_end. micro: its cost in millionths of a dollar, null: unknown; nothing: our own side could not begin it. */
  async onepageEnd(id, ok, micro = 0, nothing = false) {
    return (await this._rpc("onepage_end", { p_id: id, p_ok: !!ok, p_micro: micro, p_nothing: !!nothing })).ended === true;
  }

  /** The pages at work (onepage_take lets about 15 be at a time). -> [{id, at: milliseconds}] */
  async onepageOpen() {
    const rows = await this._req("GET", "onepage_runs?state=eq.open&select=id,at&order=at.asc&limit=100");
    return (rows || []).map((r) => ({ id: r.id, at: Date.parse(r.at) }));
  }

  /** Was this page closed as made (and not as failed)? */
  async onepageMade(id) {
    const rows = await this._req("GET", `onepage_runs?id=eq.${enc(id)}&select=state&limit=1`);
    return !!rows && rows.length === 1 && rows[0].state === "done";
  }

  /** The bot check refused somebody: a number for the daily report. */
  async onepageNoCheck() {
    await this._rpc("onepage_no_check", {});
  }

  /** Is a page left today for anybody (a no is counted)? schema.sql onepage_left. */
  async onepageLeft(perDay) {
    return (await this._rpc("onepage_left", { p_day: perDay })).left !== false;
  }

  /** The hourly clean-up: schema.sql onepage_clean. -> {stuck, runs} */
  async onepageClean() {
    const r = await this._rpc("onepage_clean", {});
    return { stuck: n0(r.stuck), runs: n0(r.runs) };
  }

  // the opening mail's (deploy/tools/waitlist_opening.mjs, the operator's; never the Worker's routes)
  /** schema.sql waitlist_opening_take: rows marked sent now, each with the next hash. -> [{email, lang, created, i}] */
  async waitlistOpeningTake(hashes, ko) {
    const r = await this._rpc("waitlist_opening_take", { p_hashes: hashes, p_ko: !!ko });
    return Array.isArray(r.rows) ? r.rows : [];
  }

  /** schema.sql waitlist_opening_undo: rows whose opening mail failed wait for the next run. -> rows given back */
  async waitlistOpeningUndo(emails) {
    return n0((await this._rpc("waitlist_opening_undo", { p_emails: emails })).undone);
  }

  /** schema.sql waitlist_opening_count. -> {ready, ready_ko, sent, waiting} */
  async waitlistOpeningCount() {
    const r = await this._rpc("waitlist_opening_count", {});
    return { ready: n0(r.ready), ready_ko: n0(r.ready_ko), sent: n0(r.sent), waiting: n0(r.waiting) };
  }
}
