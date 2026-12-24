// SPDX-License-Identifier: AGPL-3.0-only
// Polar webhooks. Polar docs (polar.sh/docs, read 2026-11-24):
//  - "Webhook delivery" (/integrate/webhooks/delivery): headers webhook-id, webhook-timestamp, webhook-signature.
//    Secrets made on or after 2026-09-08 00:00 UTC follow Standard Webhooks (the whsec_… secret as is); older ones use
//    "Polar HMAC" (the UTF-8 bytes of the whole whsec_… string as the key). Polar's SDKs try both keys; so does this.
//    Timeout 10 s (answer within 2 s), up to 10 attempts; unknown event types: answer 2xx so Polar stops retrying.
//    The signed content and header format are those of the Standard Webhooks specification (not on Polar's page):
//    "<webhook-id>.<webhook-timestamp>.<raw body>", HMAC-SHA256, base64, header "v1,<sig>" (several, space-separated).
//  - "Webhook events" (/integrate/webhooks/events): order.paid = the order is paid.
//  - Order schema (/api-reference/orders/get.md): id, status, paid, customer_id, product_id, metadata,
//    customer.external_id, items[].product_price_id, total_amount, currency. (Since 2026-12-10 the page sets only
//    reference_id = a random order reference, never the account id: checkout() below.)
//  Read again 2026-12-10 (API version 2026-10, the Current one): "Handle webhook deliveries" (/integrate/webhooks/
//  delivery) now states the signed content "{webhook-id}.{webhook-timestamp}.{body}" (base64 HMAC-SHA256, "v1,"), the
//  two key kinds by the secret's date (as above), webhook-id "the same on every retry and redelivery, so use it to
//  deduplicate", 5 minutes of clock difference, 2xx within 10 s, 10 attempts, an endpoint disabled after 10 failed
//  events in a row. The order.paid body (/api-reference/2026-10/order_paid) is {type, timestamp, api_version, data:
//  Order} (no event id in the body: the id is the webhook-id header); data.total_amount an integer in cents,
//  data.currency lower case ("usd"), data.metadata, data.customer.external_id. "Checkout Links" (/features/checkout/
//  links): reference_id in the link's address "saved in the session's metadata, and copied to the order".
import { HttpError, err, json, NO_CACHE } from "./http.js";
import { hmacSha256, toB64, utf8, sameText, creditPacks } from "./pay_common.js";
import { priceOf } from "./ledger.js";

export const name = "polar";
export const okStatus = 202;
const TOLERANCE_S = 5 * 60;   // the Standard Webhooks libraries' default

function keyCandidates(secret) {
  const keys = [utf8(secret)];   // Polar HMAC (older secrets)
  const b64 = secret.startsWith("whsec_") ? secret.slice(6) : secret;
  try {   // Standard Webhooks: base64 after the prefix
    const bin = atob(b64);
    const k = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) k[i] = bin.charCodeAt(i);
    if (k.length) keys.push(k);
  } catch (e) { /* not base64: only the first kind applies */ }
  return keys;
}

export async function verify(raw, headers, env, nowMs) {
  const secret = env.POLAR_WEBHOOK_SECRET;
  if (!secret) throw new HttpError(503, "payments are not set up yet");
  const id = headers.get("webhook-id") || "";
  const ts = headers.get("webhook-timestamp") || "";
  const sigHeader = headers.get("webhook-signature") || "";
  if (!id || !/^\d+$/.test(ts) || !sigHeader) throw new HttpError(400, "the signature headers are missing or malformed");
  if (Math.abs(nowMs / 1000 - Number(ts)) > TOLERANCE_S) throw new HttpError(400, "the event is too old (or the clock is off)");
  const sigs = sigHeader.split(" ").map((s) => s.split(",")).filter((p) => p[0] === "v1" && p[1]).map((p) => p[1]);
  const content = `${id}.${ts}.${raw}`;
  for (const k of keyCandidates(secret)) {
    const want = toB64(await hmacSha256(k, content));
    if (sigs.some((s) => sameText(s, want))) return { eventId: id };
  }
  throw new HttpError(401, "the signature does not match");
}

export function parse(body, env) {
  const type = String(body.type || "");
  if (type !== "order.paid") return { type, grant: null };
  const d = body.data || {};
  const packs = creditPacks(env);
  let credits = Number(packs[d.product_id] ?? 0);
  if (!credits) for (const it of d.items || []) credits += Number(packs[it && it.product_price_id] ?? 0);
  // the page's buy button opens the Checkout Link with ?reference_id=<the order reference checkout() below made>;
  // Polar's "Checkout Links" page (read 2026-11-24, again 2026-12-10) says reference_id is saved in the session's
  // metadata and copied to the order (the key name reference_id on a real order is checked by the first sandbox
  // purchase: PAYMENTS_SANDBOX E2E step). Only the ref: no account id is read from the order (customer.external_id is
  // never set by us), handleWebhook reads the user back from the ref.
  const md = d.metadata || {};
  const payRef = typeof md.reference_id === "string" ? md.reference_id : "";
  // the price paid (the refund line: schema.sql "paid credits"): total_amount = "Amount in cents, after discounts and
  // taxes"; currency as given (the docs' example is lower case: "usd")
  const { price, currency } = priceOf(d.total_amount, d.currency);
  // the billing country (the refund rule: schema.sql lot_is_kr): the Order schema's billing_address = Address or null,
  // Address.country required, a two-letter code (CountryAlpha2; /api-reference/orders/get, API 2026-10, read
  // 2026-12-10); null when the order has none
  const ba = d.billing_address && typeof d.billing_address === "object" ? d.billing_address : {};
  const c = typeof ba.country === "string" ? ba.country.toUpperCase() : "";
  const country = /^[A-Z]{2}$/.test(c) ? c : null;
  // the ledger's unique ref is the order id; an order without one gets no ref (handleWebhook credits nothing and
  // writes its alarm line) instead of "polar:undefined", on which later orders would collide
  const ref = typeof d.id === "string" && d.id ? `polar:${d.id}` : "";
  return { type, grant: { payRef, credits, ref, price, currency, country } };
}

/**
 * The Polar buy step (POST /api/pay/polar): a random order reference kept with the signed-in user (ledger.newPayRef);
 * the page opens the pack's Checkout Link with ?reference_id=<it>. Polar never gets the account id. Off (503
 * payments_off) without POLAR_WEBHOOK_SECRET (a purchase would be paid and never credited). -> {reference_id}
 */
export async function checkout(cx) {
  if (!cx.env.POLAR_WEBHOOK_SECRET) throw err(503, "payments_off", "payments are not set up yet");
  return json({ reference_id: await cx.ledger.newPayRef(cx.user, "polar") }, 200, NO_CACHE);
}
