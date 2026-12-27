// SPDX-License-Identifier: AGPL-3.0-only
// The GPU pipeline's front door: one POST of a task (DESIGN.md "Task sent to Modal": {user, job, action, options,
// max_pages, envelope}) to the Modal web endpoint, which spawns the work and answers at once {"ok": true, "call": "<id>"}.
// Modal docs "Proxy auth tokens" (modal.com/docs/guide/webhook-proxy-auth, read 2026-11-24): a web endpoint with
// requires_proxy_auth=True needs the headers Modal-Key (token id) and Modal-Secret (token secret); without them: 401.
//
// A refusal is either clear or unsure. The endpoint (deploy/modal_app.py start) checks the task, spawns it and
// only then answers, so an answer that never arrived (the fetch threw: a reset connection, a timeout), a gateway's
// answer (502 / 504: the proxy got no valid answer from the endpoint) or a success status without the endpoint's
// {"ok": true} may follow a spawn: the error then carries `unsure: true`, and the caller keeps the task's hold and
// marks the project as sent (the read after the task's grace time settles it from its own counts: nothing ran,
// everything comes back). Any other status is the endpoint's or Modal's clear "no" (400 a refused task, 401 the keys,
// 500 an error before the spawn): nothing ran, and the caller gives the hold back at once.
import { err, logLine } from "./http.js";

const UNSURE_STATUS = [502, 504];

export async function sendTask(env, fetchFn, task) {
  if (!env.MODAL_START_URL || !env.MODAL_KEY || !env.MODAL_SECRET)
    throw err(503, "translator_not_set_up", "the translator service is not set up yet");
  let r;
  try {
    r = await fetchFn(env.MODAL_START_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json", "Modal-Key": env.MODAL_KEY, "Modal-Secret": env.MODAL_SECRET },
      body: JSON.stringify(task),
    });
  } catch (e) {
    logLine("modal start answer lost", "-", "-", task.user, task.job, task.action);
    throw unsure(err(502, "translator_unreachable", "the translator service could not be reached; try again in a minute"));
  }
  let body = null;
  try {
    body = await r.json();
  } catch (e) {
    body = null;
  }
  if (!r.ok || !body || body.ok !== true) {
    // the log gets the status and the service's error code when it is a short word; never its text
    const code = body && typeof body.code === "string" && /^[a-z_]{1,40}$/.test(body.code) ? body.code : "-";
    const maybe = r.ok || UNSURE_STATUS.includes(r.status);
    logLine(maybe ? "modal start answer unclear" : "modal start refused", r.status, code, task.user, task.job, task.action);
    const e = err(502, "translator_refused", "the translator service refused the work; try again in a minute");
    e.badTask = r.status === 400;   // refused for what is in it, not for a fault of ours (onepage.js asks; not part of the answer's body)
    throw maybe ? unsure(e) : e;
  }
  return body;
}

/** The error of a send whose task may have been spawned all the same (the header). Not part of the answer's body. */
function unsure(e) {
  e.unsure = true;
  return e;
}
