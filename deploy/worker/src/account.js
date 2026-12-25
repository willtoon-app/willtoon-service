// SPDX-License-Identifier: AGPL-3.0-only
// The account's key routes and its deletion (CONTRACT §5.2; PRIVACY_DESIGN §2 and §5 "Deletion"). The Worker keeps only
// what names a key (the account id, 16 hex letters: it reveals nothing of the key) and the key box as the page made it
// (the account key under the user's passphrase: useless without it). Neither is ever opened here.
import { err, json, readJSON, logLine, NO_CACHE } from "./http.js";
import { takeNotes } from "./refund_notes.js";
import { publicLimits, RETAIN_YEARS, RETAIN_DISPUTE_YEARS, REFUND_FEE_PERCENT, FULL_REFUND_DAYS, REFUND_DAYS,
  REFUND_KR_YEARS, CLAIM_YEARS, PAYOUT_BUSINESS_DAYS, DISPUTE_BLOCK_DAYS } from "./limits.js";
import { ORDER_RE } from "./ledger.js";
import { checkAccountId, checkKeyBox } from "./blobs.js";
import { anyBusy, removeEvery, settleAllHolds, settleFinished, tasksUsed, claimWord, ID_RE } from "./projects.js";
import { boxOn } from "./box.js";

const keyKey = (cx) => `u/${cx.user}/key.json`;
const boxKey = (cx) => `u/${cx.user}/keybox.json`;
const busyAccount = () => err(409, "account_busy", "a project is being worked on right now; try again when it is done");

// {v: 1, id, was?, next?}: was: the ids that "start over" put out of use; next: the id of one that is not finished (resetKey)
async function accountId(cx) {
  const k = await cx.store.getJSON(keyKey(cx));
  return k && typeof k.id === "string" ? k.id : null;
}

/** The key box as far as it is one of the account's key `id`, else null: a start over leaves `null` there (dropBox), and one
 *  cut short right before that the box of the old key, with which nothing can be opened any more. */
const boxFor = (box, id) => (box && (!id || box.id === id) ? box : null);
/** Is there a key box? (one that cannot be read is there) */
const hasBox = (cx, id) => cx.store.getJSON(boxKey(cx)).then(async (b) => !!boxFor(b, await id), (e) => { if (e.broken) return true; throw e; });

/**
 * The box rule's `held` of GET /api/account: the credits held now for running projects charged in credits (jobs.unit
 * "credit"), as far as they come back to `available` when the projects end (ledger.heldPages: every bought credit
 * held, the free ones of a project started this month). Not part of `available`. null while the box rule is off.
 */
async function heldCredits(cx) {
  if (!boxOn(cx.env)) return null;
  const box = new Set((await cx.ledger.heldUnits(cx.user)).filter((u) => u.box).map((u) => u.id));
  if (!box.size) return 0;
  return (await cx.ledger.heldPages(cx.user, cx.now(), "credit")).filter((h) => box.has(h.id)).reduce((s, h) => s + h.pages, 0);
}

// ---------------------------------------------------------------- GET /api/account
export async function account(cx) {
  const key = accountId(cx);
  const [acct, id, box, lots, edits, held, ackAt] = await Promise.all([
    cx.ledger.account(cx.user, cx.now(), cx.L, cx.plan), key, hasBox(cx, key),
    cx.ledger.lots(cx.user, cx.L.jpRefundRestricted, 0), tasksUsed(cx), heldCredits(cx), cx.ledger.ackAt(cx.user),
  ]);
  // free_back: when this month's free pages come back (the ledger counts them per UTC month)
  const d = new Date(cx.now());
  const freeBack = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1)).toISOString();
  // expiring: paid credits that lapse within 30 days (the page's notice: there is no mail sender)
  // tasks_used: tasks sent to the GPU job today (UTC; start, continue, edit, redo), against limits.tasks_per_day
  // held (the box rule only): credits held for running projects (heldCredits)
  // free_block (only for an account refused the free allowance; freeguard.js): why, as a word of FREE_STATES but "ok"
  // ("mailbox" | "disposable" | "ip" | "no_mail"); its limits then say 0 free pages / credits a month
  // ack_at: when the account ticked "each project is deleted 14 days after I start it" (ISO), null while it has not; absent
  // on a database without the column (the page then asks nothing)
  // pay_block (only while one holds; schema.sql pay_block): {why: "refunds", until} after the second refund of used
  // credits within 12 months (no buying, no free credits, no new project until then), {why: "dispute", days} while a
  // chargeback of one of its purchases is open (no buying; days: the most it lasts if the reseller tells no end)
  const payBlock = lots.block && lots.block.why === "dispute" ? { ...lots.block, days: DISPUTE_BLOCK_DAYS } : lots.block;
  return json({ user: cx.user, plan: acct.plan, credits: acct.balance, free_left: acct.freeLeft,
    available: acct.available, free_back: freeBack, limits: publicLimits(cx.L, acct.plan), tasks_used: edits, key: { id, box },
    paid_credits: lots.paid, free_credits: lots.free, expiring: lots.expiring, ...(held === null ? {} : { held }),
    ...(cx.freeState ? { free_block: cx.freeState } : {}), ...(ackAt === undefined ? {} : { ack_at: ackAt }),
    ...(payBlock ? { pay_block: payBlock } : {}) }, 200, NO_CACHE);
}

// ---------------------------------------------------------------- POST /api/account/ack
/**
 * The first project's acknowledgement: the page sends it when the account ticks the box on the start
 * screen of its first project, before that project's upload. The time is kept on the profile (schema.sql account_ack;
 * the first tick only). Nothing else is sent or kept. -> {ok: true, ack_at}; 404 ack_off on a database without it.
 */
export async function ack(cx) {
  const at = await cx.ledger.accountAck(cx.user);
  if (at === undefined) throw err(404, "ack_off", "this service does not keep that yet");
  if (at === null) throw err(401, "account_closed", "this account was closed; sign up again to use the service");
  return json({ ok: true, ack_at: at }, 200, NO_CACHE);
}

// ---------------------------------------------------------------- PUT /api/key {id}
export async function putKey(cx, request) {
  const id = checkAccountId((await readJSON(request)).id);
  await cx.store.update(keyKey(cx), (cur) => {
    if (cur && cur.id && cur.id !== id)
      throw err(409, "account_key_exists", "this account has another key already");
    return cur && cur.id ? cur : { v: 1, id };
  });
  return json({ ok: true });
}

// ---------------------------------------------------------------- POST /api/key/reset {id}
const WAS_MAX = 100;   // (ids put out of use that are kept: the newest)
const otherKey = () => err(409, "account_key_exists", "this account has another key now");

/**
 * A new account key ("start over"): nothing sealed under the old one can be opened with it, so every project and the key box
 * go with it. The account's key changes once, forward, with the last write: until then the old one is the account's for every
 * device, and a call cut short anywhere has changed none; the next one, with the same id or another, begins again.
 * An id never comes back: one that was the key, or that a call began with before another id took its place, is in `was` and
 * refused. The key's own id once more (its answer was lost) is answered, and no project goes.
 * next = {id, by}: the id begun and the word of the call under way. Another call puts its own word there, and a project made
 * meanwhile on another device takes it away (projects.js callOff): this call ends there, and that project stays.
 */
export async function resetKey(cx, request) {
  const id = checkAccountId((await readJSON(request)).id), by = claimWord();
  const file = async () => (await cx.store.getJSON(keyKey(cx))) || {};
  const turn = (fn) => cx.store.update(keyKey(cx), (k) => fn(k || {}));
  const out = (k, x) => ({ was: [...(k.was || []), x].slice(-WAS_MAX) });
  const first = await file();
  const may = (k) => { if (k.id !== first.id || (k.was || []).includes(id)) throw otherKey(); };
  const mine = (k) => { may(k); if (first.id && k.next?.by !== by) throw busyAccount(); };
  if (first.id !== id) try {
    if (first.id) await turn((k) => { may(k); return { ...k, ...(k.next && k.next.id !== id ? out(k, k.next.id) : {}), next: { id, by } }; });
    if (!(await removeEvery(cx, async () => mine(await file())))) throw busyAccount();
    if (first.id) await turn((k) => { mine(k); return { v: 1, id, ...out(k, k.id) }; });
    else if (!(await cx.store.create(keyKey(cx), { v: 1, id }))) throw otherKey();
  } catch (e) {
    if ((await file()).id !== id) throw e;   // (else the same call, sent twice at once: the other one has finished it)
  }
  await dropBox(cx, id);
  return json({ ok: true });
}

/** The key box goes, unless it is one of the new key, which its page may have put already. The file stays as `null`. */
async function dropBox(cx, id) {
  try {
    if (await cx.store.getJSON(boxKey(cx))) await cx.store.update(boxKey(cx), (cur) => (cur && cur.id === id ? cur : null));
  } catch (e) {
    if (!e.broken) throw e;
    await cx.store.remove(boxKey(cx));   // (one that cannot be read)
  }
}

// ---------------------------------------------------------------- GET / PUT / DELETE /api/keybox
export async function keybox(cx, method, request) {
  if (method === "GET") {
    const [stored, id] = await Promise.all([cx.store.getJSON(boxKey(cx)), accountId(cx)]);
    const box = boxFor(stored, id);
    if (!box) throw err(404, "no_keybox", "there is no key box");
    return json(box, 200, NO_CACHE);
  }
  if (method === "PUT") {
    const box = checkKeyBox(await readJSON(request));
    const id = await accountId(cx);
    if (id && id !== box.id) throw err(409, "keybox_wrong_key", "the key box holds another account key");
    await cx.store.putJSON(boxKey(cx), box);
    return json({ ok: true });
  }
  if (method === "DELETE") {
    await cx.store.remove(boxKey(cx));
    return json({ ok: true });
  }
  throw err(405, "method", "this address does not take that method");
}

// ---------------------------------------------------------------- POST /api/account/delete[?dry=1]
// The least the EU, US, Korean and Japanese rules allow us to keep (Korean e-commerce act §6, decree §6 ①): a
// pseudonymous record of purchases (with their unused paid credits and refund amounts), refunds, paid usage per
// project, the closing count and the deletion log moves to a separate store (schema.sql retention.records: 5 years,
// disputes 3; purged daily by the Cron Trigger), everything else goes now. Order: held pages settled (the usage rows
// need them), the move (one SQL transaction that also deletes the account's rows in credits_ledger, jobs and
// profiles), the stored objects (u/<user>/: settings, stars, order, the list, the key id, the key box, the day's task
// count, the times of projects added, the open drawing links; every project under in/ and ch/), the sign-in user (its e-mail). Each step is safe to repeat, so a deletion cut
// short half-way is finished by asking again (index.js lets this route through for an account without a profile; every
// other write of such an account is refused: 401 account_closed).
// Unused paid credits follow the refund rules (schema.sql lot_answer): the body's {refund: true} records the refund of
// each refundable purchase as owed now (the operator pays it at the reseller to the original payment method within 3
// business days); {refund: false} or no body keeps the same amounts claimable with the order number (POST
// /api/refund/claim: until 120 days after the purchase; a Korean purchase until its credits lapse, 5 years after it). A
// purchase that is not Korean and more than 120 days old (past_12_months) is forfeited either way: the dry answer warns
// (paid_credits_forfeited).
// Free credits go with the account. ?dry=1 deletes and refunds nothing: the per-purchase refund amounts and what would
// be kept, for the page's screen; finished projects are settled first, so the amounts are the ones the real call pays.
const NO_MONEY = ["jp_restricted", "past_12_months"];
const sumBy = (lots) => {
  const by = new Map();
  for (const l of lots) {
    if (l.amount_minor === null || !l.currency || NO_MONEY.includes(l.code)) continue;
    by.set(l.currency, (by.get(l.currency) || 0) + l.amount_minor);
  }
  return [...by].sort((a, b) => (a[0] < b[0] ? -1 : 1)).map(([currency, amount_minor]) => ({ currency, amount_minor }));
};
const REFUND_TERMS = { fee_percent: REFUND_FEE_PERCENT, full_refund_days: FULL_REFUND_DAYS, refund_days: REFUND_DAYS,
  kr_refund_years: REFUND_KR_YEARS };
const unusedOf = (lots, code) => lots.filter((l) => l.code === code).reduce((s, l) => s + l.unused, 0);

function deletionAnswer(r) {
  const jp = unusedOf(r.lots, "jp_restricted");
  const gone = unusedOf(r.lots, "past_12_months");
  const warnings = [];
  if (r.paid - jp - gone > 0) warnings.push({ code: "paid_credits_refundable", credits: r.paid - jp - gone, years: CLAIM_YEARS });
  if (gone > 0) warnings.push({ code: "paid_credits_forfeited", credits: gone, days: REFUND_DAYS });
  if (jp > 0) warnings.push({ code: "jp_restricted", credits: jp });
  if (r.free > 0) warnings.push({ code: "free_credits_deleted", credits: r.free });
  if (r.kept.purchase + r.kept.refund + r.kept.usage + r.kept.closing > 0)
    warnings.push({ code: "records_kept", purchases: r.kept.purchase + r.kept.refund, projects: r.kept.usage, years: RETAIN_YEARS });
  return { paid_credits: r.paid, free_credits: r.free, lots: r.lots, totals: sumBy(r.lots), ...REFUND_TERMS,
    claim_years: CLAIM_YEARS, payout_business_days: PAYOUT_BUSINESS_DAYS,
    kept: r.kept, keep_years: RETAIN_YEARS, dispute_years: RETAIN_DISPUTE_YEARS,
    balance: r.paid + r.free, warnings };
}

export const isDry = (url) => !!url && /^(1|true)$/.test(url.searchParams.get("dry") || "");

// ---- nothing stays behind
/** The mark of a closed account, outside its folders: {v: 1, at (s), done?: the sign-in user is gone too}. Written once the account is
 *  closed for good and before its files go; the daily clean-up (sweep.js) goes by it and takes it away. */
export const GONE = "gone/";
export const goneKey = (user) => `${GONE}${user}.json`;
const dropFiles = (cx) => cx.store.deletePrefix(`in/${cx.user}/`, `ch/${cx.user}/`, `u/${cx.user}/`);

/**
 * At the end of a request that stored a file or signed an upload link: was the account deleted meanwhile? Then what the request
 * stored goes again, and it is answered as closed: no link is given out. A file is stored before this look and the mark before
 * the deletion's own round, so one of the two finds it. (The look or the round failed: the daily clean-up.)
 */
export async function closedMeanwhile(cx) {
  if (!cx.store.used) return false;
  try {
    if (!(await cx.store.exists(goneKey(cx.user)))) return false;
  } catch (e) { return false; }
  try { await dropFiles(cx); } catch (e) { logLine("files of a closed account left for the daily clean-up"); }
  return true;
}

export async function deleteAccount(cx, url, request) {
  const jp = cx.L.jpRefundRestricted;
  if (isDry(url)) {
    // nothing deleted, nothing refunded; but the holds are settled first as the real call settles them (the bookkeeping
    // a read of each project does anyway), so the amounts shown are the ones the real call pays. While a project runs
    // (the real call is refused) only the finished ones are settled: a running project's hold is never touched.
    const busy = await anyBusy(cx);
    if (busy) await settleFinished(cx);
    else await settleAllHolds(cx);
    const r = await cx.ledger.retire(cx.user, false, true, jp);
    return json({ ok: true, dry: true, busy, ...deletionAnswer(r) }, 200, NO_CACHE);
  }
  const body = request ? await readJSON(request, { optional: true }) : {};
  if (body.refund !== undefined && typeof body.refund !== "boolean") throw err(400, "bad_refund", "refund: true or false");
  const refund = body.refund === true;
  if (await anyBusy(cx)) throw busyAccount();
  // every hold settled from its project's own status.json while the jobs rows still exist (the usage records and the
  // refund amounts follow from it; none left: nothing happens)
  await settleAllHolds(cx);
  // a refund made at the reseller that waited for a project's end is taken first (refund_notes.js): the deletion then
  // owes nothing that was paid already, and leaves no note. One that can't be taken now never stops the deletion: the
  // hourly job takes it from the kept record (pay_refund.js retainedRefund), and its note goes then
  try {
    await takeNotes(cx.store, cx.ledger, { settle: () => settleFinished(cx), now: cx.now }, cx.user);
  } catch (e) { logLine("refund notes failed at a deletion", (e && (e.code || e.name)) || "error"); }
  const r = await cx.ledger.retire(cx.user, refund, false, jp);
  const mark = { v: 1, at: Math.floor(cx.nowS()) };
  await cx.store.putJSON(goneKey(cx.user), mark);
  await dropFiles(cx);
  await cx.ledger.deleteUser(cx.user);
  // after the Auth delete (it writes an audit row of its own): the sign-in provider's audit rows and any session left;
  // a failure is an alarm line only, the deletion stands (the daily sweep retries the audit rows)
  await cx.ledger.purgeAuth(cx.user);
  // the deletion stands; one more round, and whatever fails from here on is the daily clean-up's
  try {
    await cx.store.putJSON(goneKey(cx.user), { ...mark, done: true });
    await dropFiles(cx);
  } catch (e) { logLine("files of a closed account left for the daily clean-up"); }
  return json({ ok: true, refund, ...deletionAnswer(r) });
}

// ---------------------------------------------------------------- POST /api/account/refund[?dry=1]
// A refund without deleting: {orders: [<order number> …]} takes those purchases' unused paid credits off the balance at
// once (schema.sql request_refund: one refund_owed row each, with the amount owed); the operator pays it at the reseller
// to the original payment method within 3 business days. ?dry=1: the purchases and amounts, nothing refunded (finished
// projects are settled first, as the real call does).
const MAX_ORDERS = 50;

export async function refund(cx, url, request) {
  const jp = cx.L.jpRefundRestricted;
  // both: every finished project's hold settled first (what it did not letter comes back and is refundable; a finished
  // project nobody read yet would otherwise make request_refund answer busy); a running project is not touched
  if (isDry(url)) {
    await settleFinished(cx);
    const [busy, l] = await Promise.all([anyBusy(cx), cx.ledger.lots(cx.user, jp, 0)]);
    return json({ ok: true, dry: true, busy, paid_credits: l.paid, free_credits: l.free, lots: l.lots, totals: sumBy(l.lots),
      ...REFUND_TERMS, payout_business_days: PAYOUT_BUSINESS_DAYS }, 200, NO_CACHE);
  }
  const orders = (await readJSON(request)).orders;
  if (!Array.isArray(orders) || !orders.length || orders.length > MAX_ORDERS || !orders.every((o) => typeof o === "string" && ORDER_RE.test(o)))
    throw err(400, "bad_orders", "orders: a list of 1 to 50 order numbers", { max: MAX_ORDERS });
  await settleFinished(cx);
  const r = await cx.ledger.refund(cx.user, [...new Set(orders)], jp);
  if (r.busy) throw busyAccount();
  const l = await cx.ledger.lots(cx.user, jp, 0);
  return json({ ok: true, refunded: r.refunded, skipped: r.skipped, totals: sumBy(r.refunded), credits_taken: r.creditsTaken,
    paid_credits: l.paid, free_credits: l.free, payout_business_days: PAYOUT_BUSINESS_DAYS });
}

// ---------------------------------------------------------------- POST /api/refund/claim {order} (no sign-in)
// A former user asks for the refund of a deleted account's unused paid credits with the reseller's order number. The
// answer is the same whether or not the order exists or holds anything (no way to probe order numbers), and carries
// nothing personal; the money can only go back to the original payment method, paid by the operator.
export const CLAIM_NOTE = "if this order holds unused paid credits of a deleted account, they will be refunded to the original payment method";

export async function claimRefund(cx, request) {
  const order = (await readJSON(request)).order;
  if (typeof order !== "string" || !ORDER_RE.test(order)) throw err(400, "bad_order", "order: the order number of the purchase");
  await cx.ledger.claim(order);
  return json({ ok: true, code: "claim_received", note: CLAIM_NOTE }, 200, NO_CACHE);
}

// ---------------------------------------------------------------- GET /api/account/history[?format=csv]
// The user's own credit history, to read or save before deleting the account (decree §6 ② 1: the consumer can view and
// keep the records): purchases and refunds (day, credits, the reseller and its order number), credits held, given back
// and taken per project, every project's pages, free pages and credits, and the balance. Numbers and ids only: a project
// is its id (the page knows its title), never a title or a file name.
// The box rule (box.js; schema.sql hold_credits / settle_credits): a project charged in credits (jobs.unit "credit")
// also says its pages read, box units, quote (the most it may have cost so far) and final (free + paid credits charged;
// null while a hold is open), and every line its free credits. These fields ("wide") are there once the rule is on or
// the account has such a project; until then the history is the page rule's, to the byte.
const day = (t) => (typeof t === "string" && /^\d{4}-\d{2}-\d{2}/.test(t) ? t.slice(0, 10) : "");
const n0 = (v) => (Number.isFinite(Number(v)) ? Math.trunc(Number(v)) : 0);
const REFUND_REF_RE = /^refund:[a-z]+:([^:]+):[^:]+$/;   // pay_refund.js: refund:<provider>:<order>:<key>

function historyOf(h, acct, nowMs, wide = false, freeUnit = "page") {
  const ledger = h.ledger.map((r) => {
    const [kind0, prov] = String(r.reason || "").split(":");
    const kind = /^[a-z_]{1,20}$/.test(kind0) ? kind0 : "other";
    const paid = ["purchase", "refund", "refund_owed", "chargeback", "lapse", "late_back"].includes(kind);
    // a refund the account asked for: what comes back, as the row has it (no price known: not said)
    const back = kind === "refund_owed" && Number.isSafeInteger(r.amount_minor) && /^[A-Z]{3}$/.test(r.currency || "")
      ? { amount_minor: r.amount_minor, currency: r.currency } : {};
    return { date: day(r.created_at), kind, credits: n0(r.delta), ...(wide ? { free_credits: n0(r.free) } : {}),
      provider: paid && /^[a-z]{1,20}$/.test(prov || "") ? prov : null,
      // rows about a purchase name it by its order number (the lot), a purchase by its own ref, a refund recorded
      // without its lot (pay_refund.js) by the order in its ref "refund:<provider>:<order>:<key>"
      order: paid ? String(r.lot || (REFUND_REF_RE.exec(r.ref || "") || [])[1] || r.ref || "").replace(/^[a-z]+:/, "").slice(0, 100)
        || null : null,
      project: ID_RE.test(r.job_id || "") ? r.job_id : null, ...back };
  }).sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  const projects = h.jobs.map((j) => {
    const box = j.unit === "credit";   // charged in credits: its free part is credits, not pages
    const free = n0(j.free_used) + n0(j.free_held);
    const line = { project: ID_RE.test(j.id || "") ? j.id : null, date: day(j.created_at),
      status: j.status === "held" ? "held" : "settled", pages: n0(j.pages_done),
      free_pages: box ? 0 : free, credits: n0(j.paid_used) + n0(j.paid_held),
      engine: /^[a-z0-9_.-]{1,40}$/.test(j.engine || "") ? j.engine : null };
    if (wide) Object.assign(line, { unit: box ? "credit" : "page", free_credits: box ? free : 0,
      boxes: box ? n0(j.boxes) : null, quote: box ? n0(j.quote) : null,
      final: box && j.status !== "held" ? n0(j.free_used) + n0(j.paid_used) : null });
    return line;
  }).sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  return { date: new Date(nowMs).toISOString().slice(0, 10), balance: acct.balance, free_left: acct.freeLeft,
    ...(wide ? { free_unit: freeUnit } : {}), ledger, projects };
}

/** One CSV cell (RFC 4180). Text that a spreadsheet would run as a formula (= + - @ tab CR at its start) gets a ' first. */
export function csvCell(v) {
  if (v === null || v === undefined) return "";
  if (typeof v === "number") return String(v);
  let s = String(v);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",;\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export const CSV_COLUMNS = ["date", "kind", "project", "pages", "free_pages", "credits", "provider", "order"];

// the box rule's columns, after the page rule's (a file saved before the rule keeps its meaning column by column)
export const CSV_COLUMNS_BOX = [...CSV_COLUMNS, "free_credits", "boxes", "quote", "final"];

function historyCsv(o, wide = false) {
  const rows = [wide ? CSV_COLUMNS_BOX : CSV_COLUMNS];
  const more = (...v) => (wide ? v : []);
  for (const r of o.ledger) rows.push([r.date, r.kind, r.project, null, null, r.credits, r.provider, r.order,
    ...more(r.free_credits, null, null, null)]);
  for (const c of o.projects) rows.push([c.date, "project", c.project, c.pages, c.free_pages, c.credits, null, null,
    ...more(c.free_credits, c.boxes, c.quote, c.final)]);
  rows.push([o.date, "balance", null, null, null, o.balance, null, null, ...more(null, null, null, null)]);
  return rows.map((r) => r.map(csvCell).join(",")).join("\r\n") + "\r\n";
}

export async function history(cx, url) {
  const format = url.searchParams.get("format") || "json";
  if (format !== "json" && format !== "csv") throw err(400, "bad_format", "format: json or csv");
  const [h, acct] = await Promise.all([cx.ledger.history(cx.user), cx.ledger.account(cx.user, cx.now(), cx.L, cx.plan)]);
  const wide = !!cx.L.boxBilling || h.jobs.some((j) => j.unit === "credit");
  const o = historyOf(h, acct, cx.now(), wide, cx.L.boxBilling ? "credit" : "page");
  if (format === "json") return json(o, 200, NO_CACHE);
  return new Response(historyCsv(o, wide), { status: 200, headers: { "Content-Type": "text/csv; charset=utf-8", ...NO_CACHE,
    "Content-Disposition": `attachment; filename="willtoon-credits-${o.date.replace(/-/g, "")}.csv"` } });
}
