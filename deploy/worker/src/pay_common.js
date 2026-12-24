// SPDX-License-Identifier: AGPL-3.0-only
// The payment webhook's shared parts: HMAC, constant-time compare, the credit pack table, the handler skeleton.
import { HttpError, json, logLine, readText } from "./http.js";
import { USER_RE } from "./auth.js";
import { refundOf, disputeOf, disputeAct } from "./pay_refund.js";
import { takeRefund, noteRefund } from "./refund_notes.js";

const enc = new TextEncoder();
// a payment event's body, at most (the reseller's events are a few KB; a bigger one is refused, 413, before it is read)
export const WEBHOOK_BODY_MAX = 2 * 1024 * 1024;

export async function hmacSha256(keyBytes, text) {
  const k = await crypto.subtle.importKey("raw", keyBytes, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return new Uint8Array(await crypto.subtle.sign("HMAC", k, enc.encode(text)));
}

export const toB64 = (b) => btoa(String.fromCharCode(...b));
export const utf8 = (s) => enc.encode(s);

export function sameText(a, b) {
  a = String(a);
  b = String(b);
  let d = a.length ^ b.length;
  for (let i = 0; i < Math.max(a.length, b.length); i++) d |= (a.charCodeAt(i) || 0) ^ (b.charCodeAt(i) || 0);
  return d === 0;
}

/** CREDIT_PACKS (a [vars] JSON object): product id at the payment provider -> credits (pages) it buys. */
export function creditPacks(env) {
  try {
    const p = JSON.parse(env.CREDIT_PACKS || "{}");
    return p && typeof p === "object" ? p : {};
  } catch (e) {
    return {};
  }
}

/**
 * Events that change money at the reseller: a chargeback (Polar
 * "dispute.created": a chargeback opened on a payment, polar.sh/docs/api-reference/2026-10/dispute_created, read
 * 2026-12-10): an alarm line for the operator, with the event's type only (no order, amount or address). A chargeback
 * also acts at once, with a line of its own for every event of it, Polar's dispute.updated too (pay_refund.js
 * disputeAct: its credits taken, buying blocked while it is open; given back when it is decided for us). A refund
 * (Polar's order.refunded) takes its credits back instead (pay_refund.js) and has no such
 * line.
 */
export const POLAR_OPERATOR_EVENTS = new Set(["order.refunded", "dispute.created"]);
export function operatorCheck(provider, type) {
  return provider === "polar" && POLAR_OPERATOR_EVENTS.has(type);
}

/**
 * The common path of a webhook: verify (throws), parse, read the user back from the order reference, add the credits
 * once, remember the event. The reseller never had the account id: the buy step gave it only a random order reference
 * (ledger.newPayRef: Polar reference_id), and the user is looked up here (schema.sql pay_refs).
 * provider.verify(raw, headers, env, nowMs) -> {eventId}; provider.parse(body, env) -> {type, grant|null};
 * grant = {payRef, credits, ref (the payment's own id), price, currency, country (from the order; null when it has none)}
 */
export async function handleWebhook(provider, request, env, deps, ledger) {
  // (after the route's limit per address, index.js RATE_WEBHOOK; the body at most WEBHOOK_BODY_MAX, then its signature)
  const raw = await readText(request, WEBHOOK_BODY_MAX);
  const { eventId } = await provider.verify(raw, request.headers, env, deps.now());
  let body;
  try {
    body = JSON.parse(raw);
  } catch (e) {
    throw new HttpError(400, "the event is not JSON");
  }
  const id = eventId;
  if (!id) throw new HttpError(400, "the event has no id");
  if (await ledger.seenEvent(provider.name, id)) return json({ ok: true, duplicate: true }, provider.okStatus);
  const { type, grant } = provider.parse(body, env);
  const refund = refundOf(provider.name, type, body);
  if (!refund && operatorCheck(provider.name, type)) console.error(`payment event ${provider.name} ${type}: operator check`);
  let added = false;
  const credits = grant ? Number(grant.credits) : 0;
  const known = grant && credits > 0 && typeof grant.ref === "string" && grant.ref !== "";
  // a lookup only for a known pack: an unknown ref, a purged one (30 days) or a closed account's gives ""
  const user = known ? await ledger.userOfPayRef(String(grant.payRef || ""), provider.name) : "";
  if (known && USER_RE.test(user)) {
    // the ledger's unique ref (the payment's id) makes this safe to repeat, even if two deliveries race (false then =
    // the other delivery credited it)
    // the billing country, for the refund rule only (schema.sql lot_is_kr; the privacy page names it)
    added = await ledger.addCredits(user, credits, grant.ref, `purchase:${provider.name}`,
      grant.price ?? null, grant.currency ?? null, grant.country ?? null);
  } else if (grant) {
    // a payment credited already whose reference is gone (after 30
    // days): the same payment again under another event id, as the race above: recorded, nothing added, no alarm
    if (known && (await ledger.hasLedgerRef(grant.ref))) {
      await ledger.recordEvent(provider.name, id, type);
      return json({ ok: true, added: false }, provider.okStatus);
    }
    // a paid order that credits nothing: the buyer paid and got no pages (an unknown, purged or closed account's
    // order reference; a product missing from CREDIT_PACKS; a checkout opened without our reference). The
    // operator's alarm (README "Logs"), with the event id only (the handle to find it at the reseller; no account id).
    // The event is not recorded, so a replay from the reseller's dashboard after a fix (CREDIT_PACKS) credits it; the
    // answer stays 2xx, so the reseller does not retry on its own.
    const why = known ? "unknown_ref" : !(credits > 0) ? "unknown_pack" : "no_order_id";
    logLine("alarm: paid order not credited", provider.name, String(id).replace(/[^A-Za-z0-9_.:-]/g, "").slice(0, 100), why);
    return json({ ok: true, added: false }, provider.okStatus);
  }
  // a refund: its credits taken back before the event is recorded (a failure, 503 refund_busy while a project is still
  // at work, or 503 refund_unknown_order in the first hour while its purchase is not in, leaves it unrecorded: the
  // reseller delivers it again, but only within its retries, so each 503 also writes an alarm line: README "Refunds made
  // at the reseller"). Still no purchase after that hour: 2xx so the reseller stops, unrecorded (as a paid order not
  // credited above) so a redelivery once the purchase is in takes it. One that waits for a project also leaves a note:
  // the hourly job takes it when the reseller has stopped delivering (refund_notes.js).
  if (refund) {
    try {
      await takeRefund(ledger, provider.name, id, type, refund, deps);
    } catch (e) {
      if (e && e.code === "refund_busy" && e.user && deps.store)
        await noteRefund(deps.store, e.user, provider.name, id, type, refund, deps.now());
      throw e;
    }
    return json({ ok: true, added: false }, provider.okStatus);
  }
  // a chargeback: its credits taken back and buying blocked, or given back when decided for us, before the event is
  // recorded (a failure leaves it unrecorded: the reseller delivers it again)
  const dispute = disputeOf(provider.name, type, body);
  if (dispute) await disputeAct(ledger, provider.name, id, dispute);
  await ledger.recordEvent(provider.name, id, type);
  // The order reference stays its 30 days: Polar's Checkout Link may be paid again with
  // the same reference_id (each payment its own order, credited once by its own id).
  return json({ ok: true, added }, provider.okStatus);
}
