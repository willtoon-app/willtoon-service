// SPDX-License-Identifier: AGPL-3.0-only
// A refund made at the reseller takes the refunded credits back out of the ledger:
// Polar's order.refunded. No schema change: it uses the refund line's own rows and functions (schema.sql "paid
// credits"): request_refund takes a purchase's unused credits under the account's row lock (a refund_owed row), and a
// `refund:<provider>` row records the money the reseller paid back, as the operator's mark_refund_paid does.
import { err, logLine } from "./http.js";
import { ORDER_RE, priceOf } from "./ledger.js";
import { FULL_REFUND_DAYS, REFUND_FEE_PERCENT } from "./limits.js";

const KEY_RE = /^[A-Za-z0-9_-]{1,64}$/;
const whole = (v) => (typeof v === "number" ? (Number.isSafeInteger(v) && v >= 0 ? v : null)
  : /^\d{1,15}$/.test(String(v ?? "")) ? Number(v) : null);
const text = (v) => (typeof v === "string" ? v : "");
const cleanId = (id) => String(id).replace(/[^A-Za-z0-9_.:-]/g, "").slice(0, 100);

// A refund whose purchase is not in the ledger waits (503, the reseller delivers it again) only this long after the
// event happened; then it is answered 2xx, unrecorded, with an alarm line (takeBack). The reseller delivers again after
// a failure (Polar: 10 attempts, at most 20 minutes apart; it
// turns an endpoint off after 10 events in a row that failed all their attempts: README "Refunds made at the reseller").
export const UNKNOWN_ORDER_WAIT_MS = 60 * 60 * 1000;
const CLOCK_AHEAD_MS = 5 * 60 * 1000;   // an event time further ahead of our clock than this is not believed
const RFC3339_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,9})?(Z|[+-]\d{2}:\d{2})$/;
/**
 * The event's own time in ms (Polar's body timestamp: RFC 3339, the same on every retry and
 * redelivery of the event; not Polar's webhook-timestamp header, which is the attempt's); null when missing or of
 * another form (a date alone, no zone, a number).
 */
export function eventTime(v) {
  if (typeof v !== "string" || !RFC3339_RE.test(v)) return null;
  const t = Date.parse(v);
  return Number.isFinite(t) ? t : null;
}
/** Still within the wait above; a missing, odd or future time counts as old. */
export function stillWaits(at, nowMs) {
  return at !== null && at !== undefined && Number.isFinite(nowMs) && nowMs - at < UNKNOWN_ORDER_WAIT_MS
    && at - nowMs <= CLOCK_AHEAD_MS;
}

/**
 * The refund in a payment event; null when the event is no refund (the operator's line then stays as it was).
 * Polar (polar.sh/docs/api-reference/webhooks/order.refunded, /api-reference/orders/get, /features/refunds, read
 *   2026-12-10): order.refunded is "sent when an order is fully or partially refunded", data = the order. status
 *   refunded | partially_refunded; refunded_amount = all refunds so far, in cents (a refund is of the amount before
 *   tax, the tax goes back in proportion: refunded_tax_amount); net_amount = "after discounts but before taxes".
 * -> null | {order, key, full, num, den, amount, currency, cumulative, at}: num / den = the refunded
 *   share of the price paid; amount = the money of
 *   all refunds so far (tax included: cumulative), currency as given; key = the refund's id (the
 *   amount so far, which only grows); at = the event's time (eventTime: Polar timestamp) or null.
 */
export function refundOf(provider, type, body) {
  const d = (body && body.data && typeof body.data === "object" && body.data) || {};
  if (provider === "polar" && type === "order.refunded") {
    const refunded = whole(d.refunded_amount);
    const tax = whole(d.refunded_tax_amount ?? 0);
    const { price, currency } = priceOf(refunded === null || tax === null ? null : refunded + tax, d.currency);
    return { order: text(d.id), key: refunded !== null ? String(refunded) : d.status === "refunded" ? "full" : "",
      full: d.status === "refunded", num: refunded, den: whole(d.net_amount), amount: price, currency, cumulative: true,
      at: eventTime(body.timestamp) };
  }
  return null;
}

/**
 * The rows of a purchase that close it (schema.sql lot_row_closes): all but a chargeback given back (its
 * `chargeback_back:` row names its ref), that row itself, a `dispute_end:` row (it moves no credit) and a `late_back:`
 * row (credits a project gave back to the purchase after it was closed: schema.sql late_back).
 */
export function closingRows(rows) {
  const back = new Set(rows.filter((r) => String(r.reason || "").startsWith("chargeback_back:"))
    .map((r) => String(r.ref || "").slice("chargeback_back:".length)));
  return rows.filter((r) => {
    const why = String(r.reason || "");
    if (/^(chargeback_back|dispute_end|late_back):/.test(why)) return false;
    return !(why.startsWith("chargeback:") && back.has(String(r.ref || "")));
  });
}

/** The purchase's rows of a dispute that is not decided: a take row neither given back (closingRows) nor ended. */
const DISPUTE_RE = /^chargeback:[^:]*:dispute$/;
/** The rows that hold what disputes took of a purchase: the takes, what was given back, what came back late. */
const DISPUTE_TOOK_RE = /^(chargeback:[^:]*:dispute$|chargeback_back:|late_back:[^:]*:dispute$)/;
function openDispute(row, rows) {
  return DISPUTE_RE.test(String(row.reason || "")) && !rows.some((e) => String(e.ref || "") === `dispute_end:${row.ref}`);
}

/**
 * The amount before tax that a refund's share is measured against. Polar's net_amount; when that cannot be right (missing,
 * 0, not a whole number, less than what was refunded, above the price recorded with the purchase in the same currency: a
 * share too small, credits left with the refund): the price recorded with the purchase, brought to before tax by
 * this refund's own money (`num` before tax, `amount` with it) and rounded up, so that never more credits are taken than
 * the money justifies (all of them once it reaches the price); only in the purchase's own currency. Else null: the share
 * is not known, the credits stay, and the alarm asks the operator.
 */
function netOf(rf, buy) {
  const price = whole(buy.amount_minor);
  const above = price !== null && !!rf.currency && rf.currency === buy.currency && rf.den > price;
  if (rf.num !== null && rf.den !== null && rf.den > 0 && rf.num <= rf.den && !above) return rf.den;
  if (!(price > 0) || !(rf.num > 0) || !(rf.amount > 0) || !rf.currency || rf.currency !== buy.currency) return null;
  return Number((BigInt(price) * BigInt(rf.num) + BigInt(rf.amount) - 1n) / BigInt(rf.amount));
}

/**
 * The credits a refund that pays the purchase's listed lines (refund_owed rows: their amount is from the price with tax)
 * can show above the credits those lines took only because the listed amount was refunded at a reseller whose refunds
 * are before tax (Polar: net = net_amount below the price paid; the share is refunded / net): bought × owed × (price −
 * net) / (net × price), rounded up. 0 when nothing was listed or the amounts are not all known in the refund's currency.
 */
export function taxSlack(buy, rf, asked, net, bought) {
  const price = whole(buy.amount_minor);
  if (!asked.length || price === null || !(net > 0) || net >= price || buy.currency !== rf.currency) return 0n;
  if (!asked.every((r) => r.currency === rf.currency && whole(r.amount_minor) !== null)) return 0n;
  const owed = BigInt(asked.reduce((s, r) => s + whole(r.amount_minor), 0));
  const num = bought * owed * BigInt(price - net);
  const den = BigInt(net) * BigInt(price);
  return (num + den - 1n) / den;
}

/**
 * Take a refund's credits back (handleWebhook, before the event is recorded: a failed call, a running project or a
 * purchase not in yet leaves it unrecorded, and the reseller delivers it again, within its retries: README "Refunds made
 * at the reseller"). The purchase is found by its order in the ledger, never by its order reference (gone once
 * credited). Every refund gets one `refund:<provider>` row, ref "refund:<purchase ref>:<key>" (once per refund, whatever
 * event or delivery brings it).
 * `settle(user)` (index.js): the account's finished projects nobody read yet settled first, as the account's own
 * refund does (account.js refund), so that only a project still at work makes the take wait.
 * Credits refunded = the credits bought × the share of the price refunded so far, rounded down. Then:
 *   The share is of the order's amount before tax; when the event says none that can be right, of the price recorded with
 *   the purchase (netOf); when that does not do either, not known: the credits stay, `alarm: refund not taken back …
 *   no_share` (never 503: ten deliveries of the same event would change nothing).
 * - the purchase still open: a full refund, or a part that pays at least what the refund line pays for the purchase's
 *   unused credits (schema.sql lot_answer: 100 % within 14 days, then 90 %; for a purchase past its 120 days, which the
 *   line no longer refunds, the 90 % it paid before), takes all its unused credits (request_refund with p_reseller: also
 *   past 120 days) and closes it; never free credits (they are no purchase's), never below 0;
 * - the purchase closed already (its unused credits were taken when the refund was asked: refund_owed; or by an earlier
 *   refund here): the row pays it (refunds_owed lists it no more); `alarm: refund below the amount owed` when the
 *   refunds so far pay less than refund_owed recorded, or cannot be compared with it (another currency, no amount): the
 *   rest is still owed, and refunds_owed no longer shows it;
 * - credits refunded above what was taken, worked out under the account's lock with the refund's row (schema.sql
 *   refund_part p_paid; never here: a project may give credits back between two calls): first the credits that a project
 *   gave back since the purchase closed, as far as the account still has them, go (a `late_back` row); the rest are used
 *   credits refunded: `alarm: refund exceeds unused credits`, and the purchase counted as a refund of used credits (the
 *   second within 12 months blocks the account, `alarm: refund of used credits: account blocked`: no buying, no free
 *   credits, no new project); a later refund of the purchase raises its credits and money, the count stays one;
 *   not counted when the purchase's listed refund was paid and the excess is no more than its tax part (taxSlack: the
 *   listed amount, with tax, typed at Polar, which refunds before tax): `alarm: refund exceeds unused credits … tax`;
 * - a smaller part on an open purchase: recorded without `lot` (the credits stay), `alarm: refund not taken back … partial`
 *   (taking a part and leaving the purchase open needs a schema change: REFUND_TAKEBACK report); parts that reach the
 *   refund line's amount together take it (Polar's amounts are totals so far: the latest decides);
 *   a refund of the purchase asked later (the account's, its deletion's, the operator's) pays that much less
 *   (schema.sql lot_answer), so the purchase never pays back more than the refund line in all;
 * - a purchase closed by an open dispute only: the bank holds its credits, and they come back if it is won. A part that
 *   would leave the credits on the open purchase leaves the same here (recorded without `lot`, `partial` or `no_share`),
 *   so the order the two come in changes nothing; any other refund closes the purchase for good (`alarm: refund of a
 *   charged-back or lapsed order`; used credits are not counted for a purchase charged back). A part that would close it
 *   is measured against what the dispute took, so it waits for a project that holds paid credits as on an open purchase
 *   (503, below): what the project gives back may make it too small; a full refund need not wait: what the project gives
 *   back is taken along when it ends (schema.sql late_back);
 * - every row here is written under the account's lock while the purchase is still the account's (schema.sql
 *   refund_part; the take's request_refund too): the account's refund, its deletion, the operator's or a dispute won at
 *   the same moment counts it, or came first, and the refund is then looked at again as one that came after it (a deleted
 *   account's: an unknown order, below); changed twice in one delivery: `alarm: refund waits for a changing
 *   purchase` and 503, unrecorded. The row's own amount is worked out there too: two events of one order at the same
 *   moment are recorded as the later total, whichever comes first;
 * - no purchase with this order in the ledger, but a deleted account's kept purchase (schema.sql retained_refund, under
 *   that record's lock, once per refund): what was owed or claimable is paid by it (never twice), credits refunded above
 *   those unused at the deletion count as a refund of used credits for the account's mailbox (the second within 12
 *   months blocks it); alarms as below (`refund exceeds unused credits`, `refund below the amount owed`, `refund of a
 *   charged-back or lapsed order`, `refund not taken back … no_share`), with `deleted`;
 * - no purchase with this order, within UNKNOWN_ORDER_WAIT_MS (1 h) of the event's time: `alarm: refund for unknown
 *   order` and 503, unrecorded: a refund delivered before its purchase (the reseller keeps no order of delivery; a
 *   purchase delivery that failed comes again later) is taken once the purchase is in. Later (or with no usable event
 *   time): `alarm: refund not taken back … no_purchase` and {unrecorded: true}: handleWebhook answers 2xx without
 *   recording it, so the reseller stops (an order that never comes: a deleted account's, a paid order that credited
 *   nothing; Polar's endpoint is never turned off for it) and a redelivery from the reseller's dashboard once the
 *   purchase is in still takes it (a recorded event would be a duplicate: the reseller redelivers under the same id);
 * - a project of the account still at work (on an open purchase; on a closed one only when it holds given-back credits that
 *   the refund paid back): `alarm: refund waits for a running project` and 503, unrecorded;
 * - the take took fewer credits than were read unused, or none from a purchase closed since its first read (another
 *   delivery or event of the refund, the account's own refund or the operator's took them meanwhile): looked at again
 *   from the start, as a refund after that one (a closed purchase), so unused credits are never counted as used ones.
 * Alarm lines carry the event id only (no order, amount or account), as the paid-order alarm.
 * -> undefined (handled: record the event) | {unrecorded: true}
 */
export async function takeBack(ledger, provider, eventId, rf, { settle = null, now = Date.now(), again = false } = {}) {
  const id = cleanId(eventId);
  const alarm = (what, ...why) => logLine(`alarm: ${what}`, provider, id, ...why);
  const lot = `${provider}:${rf.order}`;
  if (!ORDER_RE.test(rf.order || "")) return alarm("refund for unknown order");   // no order number at all: never in
  const buy = await ledger.purchaseOf(lot);
  if (!buy && KEY_RE.test(rf.key || "")) {
    // a deleted account's purchase (its kept record): nothing paid twice, used credits still counted
    const k = await ledger.retainedRefund(provider, rf);
    if (k && k.state !== "none") {
      if (k.state === "void") alarm("refund of a charged-back or lapsed order", "deleted");
      if (k.state !== "done") return;
      if (k.credits === null) alarm("refund not taken back", "no_share", "deleted");
      if (k.used > 0) alarm("refund exceeds unused credits", "deleted");
      if (k.counted && k.count >= 2) alarm("refund of used credits: account blocked", "deleted");
      if (k.below) alarm("refund below the amount owed", "deleted");
      return;
    }
  }
  if (!buy) {
    if (!stillWaits(rf.at, now)) {
      alarm("refund not taken back", "no_purchase");
      return { unrecorded: true };
    }
    alarm("refund for unknown order");
    throw err(503, "refund_unknown_order", "no purchase with this order yet; the refund is taken on a later delivery");
  }
  if (!KEY_RE.test(rf.key || "")) return alarm("refund not taken back", "no_id");
  const ref = `refund:${lot}:${rf.key}`;
  // (a chargeback decided for us closes nothing: closingRows)
  const [lotRows, mine] = await Promise.all([ledger.lotRows(lot), ledger.refundRows(buy.user_id, `refund:${lot}:`)]);
  const rows = closingRows(lotRows);
  // in already (another delivery, or another event of the same refund): nothing more
  if (mine.some((r) => r.ref === ref)) return;
  const { num } = rf, den = netOf(rf, buy);
  // Polar: the order's refunds so far. Not above one recorded already = a late delivery of an older state: nothing.
  if (mine.some((r) => Number(r.ref.slice(r.ref.lastIndexOf(":") + 1)) >= Number(rf.key))) return;
  const bought = BigInt(Math.max(Math.floor(Number(buy.delta) || 0), 0));
  const share = rf.full ? null : num !== null && den !== null ? [BigInt(Math.min(num, den)), BigInt(den)] : undefined;
  const credits = rf.full ? bought : share ? (bought * share[0]) / share[1] : null;
  // a part of the price against the refund line's amount for `n` unused credits at `percent` (one minor unit of rounding
  // allowed); false when the price is not known
  const price = whole(buy.amount_minor);
  const enough = (n, percent) => price !== null && bought > 0n && (BigInt(price) * share[0]) / share[1] + 1n
    >= (BigInt(n) * BigInt(price) * BigInt(percent)) / (bought * 100n);
  // the purchase changed since the read: closed (the account's refund, the operator's), open again (a dispute won) or
  // gone (the deletion). This refund is looked at once more from the start, as a refund after those (no count read before
  // them stays in use)
  const AGAIN = {};
  // unrecorded: the reseller delivers it again, within its retries only (README), and the delivery leaves a note for the
  // hourly job (refund_notes.js; `user`: whose note, never part of an answer)
  const busyErr = (words) => Object.assign(err(503, "refund_busy", words), { user: buy.user_id });
  const waits = () => {
    alarm("refund waits for a running project");
    return busyErr("a project of this account holds credits; the refund is taken back on the next delivery");
  };
  const changed = () => {
    if (!again) return AGAIN;
    alarm("refund waits for a changing purchase");
    throw busyErr("the purchase changed while the refund was recorded; it is taken on the next delivery");
  };
  // every row under the account's lock, only while the purchase is still the account's (schema.sql refund_part):
  // onLot = the row names the purchase (closes it); without, a row whose credits stay, only while the purchase is open.
  // Its amount (what the rows recorded before do not hold of the refunds so far) is worked out there too: another event
  // of the order may have written its row since the read above. paid = the credits the refunds so far paid back: what they
  // are above those taken is worked out there as well (a project may have given some back since). closed = the purchase was
  // read as closed; took = the part of the price was measured against these credits of a dispute; slack = taxSlack.
  // -> {since, void, over, slack} | null (in, or a later state is in) | AGAIN
  const record = async (onLot, paid = 0n, { closed = false, took = null, slack = 0n } = {}) => {
    const r = await ledger.refundPart(buy.user_id, provider, lot, ref, rf.amount, rf.amount !== null ? rf.currency : null, onLot,
      Number(paid), { closed, took, slack: Number(slack) });
    if (["closed", "open", "gone"].includes(r.state)) return changed();
    if (r.state === "busy") throw waits();
    if (r.counted && r.count >= 2) alarm("refund of used credits: account blocked");
    return r.state === "written" ? r : null;
  };
  const anew = () => takeBack(ledger, provider, eventId, rf, { settle, now, again: true });

  // the alarms below come from the delivery that wrote the row (null = another delivery of this refund, at the same
  // moment, wrote it, or one of a later state: it raised them)
  if (rows.length) {
    let took = null;
    if (rows.every((r) => openDispute(r, lotRows))) {
      // a part is measured against the unused credits: the finished projects settled first, as below, and all read again
      if (share && settle) {
        await settle(buy.user_id);
        return takeBack(ledger, provider, eventId, rf, { now, again });
      }
      // closed by an open dispute only: what it took counts as unused. A refund that leaves these credits on the open
      // purchase leaves them here too (a dispute won gives them back, then less this part: schema.sql lot_answer)
      took = 0 - lotRows.filter((r) => DISPUTE_TOOK_RE.test(String(r.reason))).reduce((s, r) => s + Number(r.delta || 0), 0);
      const percent = Date.parse(buy.created_at) >= now - FULL_REFUND_DAYS * 86400000 ? 100 : 100 - REFUND_FEE_PERCENT;
      const why = credits === null ? "no_share" : share && took > 0 && !enough(took, percent) ? "partial" : null;
      if (why) {
        // (too small for what the dispute took is too small for more of it: no project to wait for)
        const w = await record(false);
        if (w === AGAIN) return anew();
        if (w) alarm("refund not taken back", why);
        return;
      }
    }
    // closed already: by the account's refund or the operator's (refund_owed), an earlier refund here, a chargeback or
    // the 5-year lapse (void: no credits to take, the money went back anyway)
    const asked = rows.filter((r) => String(r.reason).startsWith("refund_owed:"));
    // the line refunds_owed listed is from the price with tax; Polar's refund is of the amount before tax (it adds the
    // tax itself), so the listed amount typed as is pays the tax twice: an excess up to that (taxSlack) is our
    // over-payment, not used credits refunded: the alarm only, not counted
    const w = await record(true, credits ?? 0n, { closed: true, took: share ? took : null, slack: taxSlack(buy, rf, asked, den, bought) });
    if (w === AGAIN) return anew();
    if (!w) return;
    if (w.void) return alarm("refund of a charged-back or lapsed order");
    if (credits === null) return alarm("refund not taken back", "no_share");
    if (w.over > 0) alarm("refund exceeds unused credits", ...(w.slack ? ["tax"] : []));
    // the amount refund_owed recorded against the refunds paid since (same currency; one minor unit of rounding
    // allowed): less = the rest is still owed, and refunds_owed no longer lists it (the row above paid it); so too when
    // the two cannot be compared (as schema.sql retained_refund). Those since carry the purchase; the ones before it
    // (without) were taken off that amount already (lot_answer)
    const due = asked.length && asked.every((r) => r.currency === rf.currency && whole(r.amount_minor) !== null)
      ? asked.reduce((s, r) => s + whole(r.amount_minor), 0) : null;
    if (asked.length && (due === null || rf.amount === null || w.since + 1 < due)) alarm("refund below the amount owed");
    return;
  }
  if (credits === null) {
    const w = await record(false);
    if (w === AGAIN) return anew();
    if (w) alarm("refund not taken back", "no_share");
    return;
  }
  // a finished project nobody read yet still holds its credits: settled first (what it did not use comes back to the
  // purchase), as the account's own refund does; only a project still at work makes the take wait (503 below)
  if (settle) await settle(buy.user_id);
  const { lots } = await ledger.lots(buy.user_id, false, 0);
  const open = lots.find((l) => l.provider === provider && l.order === rf.order);
  const unused = open ? open.unused : 0;
  if (unused > 0 && share) {
    // a part of the price: the refund line's amount for the unused credits (one minor unit of rounding allowed); past
    // 120 days the line says 0, so the 90 % it paid before is the measure (a small goodwill refund takes nothing).
    // The lot's amount is less by the refunds recorded so far (lot_answer), which the share counts too, so the measure is
    // the line's own amount before them, from this one read: unused credits, their percent and the price paid (never the
    // lot's amount plus the refund rows read before it: another event of the order may have written its row between the
    // two; and also when the line has no amount, because an earlier refund came in another currency)
    if (!enough(unused, open.code === "past_12_months" ? 100 - REFUND_FEE_PERCENT : open.percent)) {
      const w = await record(false);
      if (w === AGAIN) return anew();
      if (w) alarm("refund not taken back", "partial");
      return;
    }
  }
  // also with nothing unused: its busy check keeps a running project's held credits from coming back to a closed
  // purchase (they would count as free credits); it takes nothing then ("nothing_unused")
  // (as the reseller: a lot past its 120 days gives its credits up too; an account deleted since the read is gone; a part
  // was measured against these unused credits: more of them now, it is measured again)
  const r = await ledger.refund(buy.user_id, [rf.order], false, true, share ? unused : null);
  if (r.gone || r.changed) {
    changed();
    return anew();
  }
  if (r.busy) throw waits();
  const taken = r.creditsTaken;
  // fewer taken than read: another delivery of this refund (or of another one), the account's refund or the operator's
  // closed the purchase meanwhile. Looked at again as a refund after that (closed: only credits above what it took
  // count as used), never as used credits here
  if (taken < unused) {
    changed();
    return anew();
  }
  // nothing unused and nothing taken: used up, or closed between the two reads above (its credits went then, as unused
  // ones): only a purchase still open now had nothing left
  if (!taken && closingRows(await ledger.lotRows(lot)).length) {
    changed();
    return anew();
  }
  // a full refund, and a project ended between the read and the take (its held credits came back): more taken than read
  if (taken > unused) alarm("refund took more credits than read");
  const w = await record(true, credits);
  if (w === AGAIN) return anew();   // deleted since the take: its kept record says what is owed (an unknown order now)
  if (w && w.over > 0) alarm("refund exceeds unused credits");
}

/**
 * The chargeback in a payment event; null when the event is none.
 * Polar (polar.sh/docs/features/disputes, read 2026-12-21): dispute.created / dispute.updated, data = the dispute
 *   (id, order_id, status early_warning | needs_response | under_review | prevented | won | lost). won = "back"; lost
 *   and prevented (Polar refunded the payment to stop it) = "end"; any other status = "take". The dispute is named by its
 *   id.
 * -> null | {what: "take" | "back" | "end", order, kind: "dispute", id}
 */
export function disputeOf(provider, type, body) {
  const d = (body && body.data && typeof body.data === "object" && body.data) || {};
  if (provider === "polar" && (type === "dispute.created" || type === "dispute.updated")) {
    const what = d.status === "won" ? "back" : d.status === "lost" || d.status === "prevented" ? "end" : "take";
    return { what, order: text(d.order_id), kind: "dispute", id: text(d.id) };
  }
  return null;
}

/**
 * Act on a chargeback event (handleWebhook, before the event is recorded: a failed call leaves it unrecorded and the
 * reseller delivers it again). take: the purchase's unused credits go at once and the account cannot buy while the
 * dispute is open; back: they come back and buying opens; end: buying opens, the purchase stays void (schema.sql
 * dispute_take / dispute_back / dispute_end, safe to repeat; each event names its dispute, so one delivered late or out
 * of order does nothing wrong: a take of a dispute decided already is ignored, "late"; a back before its take is kept,
 * "early", and that take is then ignored; an end before its take does the take with it, "ended" (the purchase closes,
 * or a deleted account's record is voided), and that take is then ignored). Every one also writes the operator's line `alarm: chargeback
 * <provider> <event id> <what> <state>` (no order, amount or account): state taken | open | late | back | held (decided
 * for us, but another dispute of the purchase is still open: the credits stay until it is decided) | ended | early |
 * done (decided already) | none. An order never credited: `… unknown`; a Polar dispute without a usable id: `… no_id`
 * (nothing done: the operator looks at it).
 */
export async function disputeAct(ledger, provider, eventId, dp) {
  const id = cleanId(eventId);
  if (!ORDER_RE.test(dp.order || "")) return logLine("alarm: chargeback", provider, id, dp.what, "unknown");
  if (dp.kind === "dispute" && !KEY_RE.test(dp.id || "")) return logLine("alarm: chargeback", provider, id, dp.what, "no_id");
  const r = await ledger.dispute(dp.what, provider, dp.order, dp.kind, dp.id);
  if (r === undefined) return;   // a database older than the functions: the operator line of handleWebhook stays
  logLine("alarm: chargeback", provider, id, dp.what, r === null ? "unknown" : r.state, ...(r && r.kept_in === "deleted" ? ["deleted"] : []));
}
