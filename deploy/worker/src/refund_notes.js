// SPDX-License-Identifier: AGPL-3.0-only
// A refund made at the reseller that has to wait. takeBack (pay_refund.js) answers 503 while a project of the account is
// at work, and the reseller delivers the event again, but only within its retries (Polar: 10 attempts, some hours), while
// a large project may work for hours and the next one may start right after it. So the delivery that has to wait also
// leaves a note in the file store, and the hourly job (index.js hourlyJob) takes the refund as soon as the project is
// over: by takeRefund, the delivery's own path, so whichever comes first takes it, and the other finds the event recorded
// or the refund's row there (nothing counts twice).
//   refund_wait/<user>/<reseller>/<order>/<key>.json   key = the refund's (refundOf: the order's refunds so far, or "full")
//   {v, since (Unix seconds: the order's first delivery that had to wait), id, type (the event's), refund (refundOf's answer)}
// Written only by a delivery whose signature was proven. Numbers and the reseller's order number only: no name, no address.
// One note per order counts, the one of the highest total: a higher one takes the place of a lower one, a lower one is
// never written beside a higher one. Each note is a file of its own that is never written over, so no removal can take a
// later note along. It stays until its refund is taken (or its purchase is gone for good, with no kept record of it:
// takeBack's alarm line `no_purchase` tells it); one that waits for more than SHOW_S gets an alarm line at every
// run of the hourly and the daily job. An account's deletion takes its notes first (account.js deleteAccount), so nothing is
// left under its id.
import { logLine, HttpError } from "./http.js";
import { takeBack } from "./pay_refund.js";

export const NOTES = "refund_wait/";
export const SHOW_S = 6 * 3600;
const NOTE_RE = /^refund_wait\/([^/]+\/[^/]+\/[^/]+)\/(full|\d{1,15})\.json$/;
const rankOf = (key) => (key === "full" ? Infinity : Number(key));
const codeOf = (e) => (e instanceof HttpError ? e.code : (e && e.name) || "error");
const clean = (id) => String(id).replace(/[^A-Za-z0-9_.:-]/g, "").slice(0, 100);

/**
 * A refund event's own part of a delivery (pay_common.js handleWebhook) and of a note: its credits taken back, then the
 * event recorded (a failure leaves it unrecorded). -> was it recorded? (false: no such purchase, takeBack's
 * `unrecorded`)
 */
export async function takeRefund(ledger, provider, id, type, refund, { settle = null, now }) {
  const done = await takeBack(ledger, provider, id, refund, { settle, now: now() });
  if (done && done.unrecorded) return false;
  await ledger.recordEvent(provider, id, type);
  return true;
}

/** The notes as {dir: "<user>/<reseller>/<order>", key, rank}, the highest of each order first. */
async function listed(store, prefix) {
  const all = [];
  for (const o of await store.list(prefix)) {
    const m = NOTE_RE.exec(o.key);
    if (m) all.push({ file: o.key, dir: m[1], rank: rankOf(m[2]) });
  }
  return all.sort((a, b) => (a.dir < b.dir ? -1 : a.dir > b.dir ? 1 : b.rank - a.rank));
}

/** Leave a note of a refund that has to wait (a delivery whose signature was proven). A failure is an alarm line only:
 * the delivery is answered 503 all the same, so the reseller comes again. */
export async function noteRefund(store, user, provider, id, type, refund, nowMs) {
  try {
    const dir = `${NOTES}${user}/${provider}/${refund.order}/`, rank = rankOf(refund.key);
    const there = await listed(store, dir);
    if (there.some((n) => n.rank >= rank)) return;   // this state or a later one waits already
    let since = Math.floor(nowMs / 1000);
    for (const n of there) since = Math.min(since, Number(((await store.getJSONOrNull(n.file)) || {}).since) || since);
    await store.create(`${dir}${refund.key}.json`, { v: 1, since, id, type, refund });
    for (const n of there) await store.remove(n.file);
  } catch (e) {
    logLine("alarm: refund note not written", provider, clean(id), codeOf(e));
  }
}

/**
 * Take the refunds that wait (user: one account's only). A note whose refund is taken, or was meanwhile by the reseller's
 * own delivery, goes; any other stays for the next run. -> {notes (orders), taken, waiting, old (waiting for more than SHOW_S)}
 */
export async function takeNotes(store, ledger, { settle, now }, user = "") {
  const out = { notes: 0, taken: 0, waiting: 0, old: 0 };
  const all = await listed(store, user ? `${NOTES}${user}/` : NOTES);
  for (const [i, top] of all.entries()) {
    if (i && all[i - 1].dir === top.dir) continue;   // (a lower state of the same order: gone with the highest one)
    out.notes++;
    const provider = top.dir.split("/")[1];
    let n = null, why = "unreadable";
    try {
      n = await store.getJSONOrNull(top.file);
      if (n && n.refund && n.id) {
        if (!(await ledger.seenEvent(provider, n.id))) await takeRefund(ledger, provider, n.id, n.type, n.refund, { settle, now });
        for (const f of all) if (f.dir === top.dir) await store.remove(f.file);
        out.taken++;
        continue;
      }
    } catch (e) {
      why = codeOf(e);
    }
    out.waiting++;
    if (n && now() / 1000 - Number(n.since) <= SHOW_S) continue;
    out.old++;
    logLine("alarm: refund still not taken back", provider, clean((n && n.id) || "-"), why,
      "hours", n && Number(n.since) > 0 ? Math.floor((now() / 1000 - Number(n.since)) / 3600) : "-");
  }
  if (out.notes) logLine("refund notes", out.notes, "taken", out.taken, "waiting", out.waiting, "old", out.old);
  return out;
}

/** The daily job's look (nothing is taken): how many orders' refunds wait for more than SHOW_S. */
export async function oldNotes(store, nowMs) {
  const dirs = new Set();
  for (const n of await listed(store, NOTES)) {
    const since = Number(((await store.getJSONOrNull(n.file)) || {}).since) || 0;
    if (nowMs / 1000 - since > SHOW_S) dirs.add(n.dir);
  }
  if (dirs.size) logLine("alarm: refunds at the reseller not taken back for more than 6 hours", dirs.size);
  return dirs.size;
}
