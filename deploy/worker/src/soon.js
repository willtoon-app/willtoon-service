// SPDX-License-Identifier: AGPL-3.0-only
// "Opening soon": the site is public (landing pages, samples, prices, help, legal pages) while new accounts are not
// taken yet. One switch, set when the service is built: features.opening_soon in GET /api/info (deploy/worker/
// build_info.py --opening-soon; the page reads it there, web/cloud.js soon*). While it is on, only the accounts named
// in the Worker secret OPENING_SOON_ALLOW may use the service; every other account gets 403 opening_soon on every
// write, on GET /api/account and on its history (index.js, the same requests freeguard.js looks at): no project, no
// task, no free credit, no purchase, no key, no setting. Its deletion stays open (POST /api/account/delete), as do the
// reads (an account refused here has nothing stored to read). The sign-in service's own switch ("Allow new users to
// sign up" off in Supabase Auth) keeps new accounts from being made at all; this check holds even if that switch is on.
// OPENING_SOON_ALLOW: the sign-in service's user ids (the JWT's sub, e.g. 0b6d…-…), separated by commas, spaces or
// new lines; an entry that is no user id is ignored. Missing or empty while the switch is on = no account may use the
// service (closed, never open). Without the switch the secret is not read. Launch day: build without --opening-soon
// (deploy/RUNBOOK.md section 6a).
import { err } from "./http.js";
import { USER_RE } from "./auth.js";

/** Is the opening-soon switch on in this build (GET /api/info features.opening_soon)? */
export const soonOn = (info) => info?.features?.opening_soon === true;

let cached = { raw: null, ids: new Set() };
/** OPENING_SOON_ALLOW -> the Set of user ids (lower case) it names. */
export function allowedIds(env) {
  const raw = typeof env?.OPENING_SOON_ALLOW === "string" ? env.OPENING_SOON_ALLOW : "";
  if (cached.raw !== raw) {
    const ids = new Set(raw.split(/[\s,]+/).map((s) => s.trim().toLowerCase()).filter((s) => s && USER_RE.test(s)));
    cached = { raw, ids };
  }
  return cached.ids;
}

export const soonErr = () => err(403, "opening_soon",
  "Willtoon opens soon: new accounts can use it from the opening day");

/** Throws 403 opening_soon while the switch is on and this account is not on the list. */
export function soonGate(cx) {
  if (!soonOn(cx.info)) return;
  if (!allowedIds(cx.env).has(String(cx.user || "").toLowerCase())) throw soonErr();
}
