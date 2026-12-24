// SPDX-License-Identifier: AGPL-3.0-only
// Runs in <head>, before the page is drawn (the hosted page): asks the service's GET /api/info now, while the page's
// scripts load, instead of once they all ran (web/app.js appStart, at DOMContentLoaded: about a second later on a
// phone; the project list, the sign-in box and a sample link's sample all wait for this answer). GET /api/info needs no
// sign-in and is the same for everyone (deploy/worker/src/index.js): asked without credentials and without an
// Authorization header, it needs no CORS preflight either. web/app.js takes the answer from here once (INFO_EARLY), and
// only an ok JSON answer: anything else (a network failure, a refusal, a limit) and app.js asks again itself, as before,
// with its own messages.
"use strict";
(function () {
  const meta = document.querySelector('meta[name="transapp-api"]');
  const api = (meta ? meta.content || "" : "").replace(/\/+$/, "");   // (web/app.js API_BASE)
  let p = null;
  try {
    p = fetch(api + "/api/info", { credentials: "omit", redirect: "error" })
      .then((r) => (r.ok && (r.headers.get("content-type") || "").includes("json") ? r.json() : null))
      .then((j) => (j && typeof j === "object" && !Array.isArray(j) ? j : null), () => null);
  } catch (e) { return; }
  // the answer (a promise of the object, or of null), once: a later call gets null (then app.js asks itself)
  window.INFO_EARLY = () => { const q = p; p = null; return q; };
})();
