// SPDX-License-Identifier: AGPL-3.0-only
// The opening mail: one mail to every confirmed address of the opening alert (deploy/worker/src/waitlist.js), sent ONCE
// by the operator at the opening (deploy/RUNBOOK.md section 6a); never automatic. Each row is marked sent before its
// mail goes (schema.sql waitlist_opening_take), so a run cut short never mails an address twice. A mail the mail service
// refuses keeps its row marked until the run ends (so the run never takes it again), then every such row is given back
// once (waitlist_opening_undo) for the next run, however the run ends: also on an error (the database) half-way, with
// the taken rows not tried yet, before the error is reported. The run stops at once when the mail service refuses the
// key (401 / 403) or says its quota is used up (429 daily / monthly quota); the rows of the batch not tried yet are
// given back too. Every mail carries the Idempotency-Key "opening-<sha256 of the address>" (the mail service keeps it 24
// hours): a mail whose answer was lost on the way but did go is not sent again by a next run within 24 hours; that
// run's answer 409 invalid_idempotent_request (the key used before) counts as sent; a 409
// concurrent_idempotent_requests (a try with the key still in progress, which may yet fail) counts as failed and its
// row is given back. Korean rows only between 08:00 and 21:00 Korean time: our own rule, to be considerate, not a legal
// duty (정보통신망법 §50 ③'s separate consent for advertising sent at night does not apply to e-mail: 시행령 제61조 ②).
// It is checked when a batch is taken and again before every Korean mail (a Korean row whose turn comes at 21:00 waits:
// given back with the others); a run outside the window sends the others and says how many Korean rows wait. Every
// mail: the sender, its contact, the remove link (a fresh
// token per mail, kept with the row's other links; also as List-Unsubscribe for a mail program's one-click), and the
// seller lines. The rows are deleted 30 days later by the Worker's daily clean-up.
//   node deploy/tools/waitlist_opening.mjs            the counts only (nothing is sent)
//   node deploy/tools/waitlist_opening.mjs --send     send (--max <n>: at most n mails this run, 0 = none, no --max =
//                                                     no limit; --rate <n>: mails a second, 0.2 to 10, 2 by default,
//                                                     within the mail service's limit; --batch <n>: rows taken at a
//                                                     time, 1 to 100, 50 by default); Ctrl-C stops after the mail on
//                                                     its way and gives the failed rows back
// Each option's value follows it after a space, written in plain digits (--rate may have a decimal point); anything
// else (--max=5, -1, 1e3, a missing value, an unknown option) is refused before anything is read or sent.
// Settings from the environment (read here only; never printed): SUPABASE_URL, SUPABASE_SERVICE_KEY, RESEND_API_KEY,
// WAITLIST_FROM ("Willtoon <address>"), CONTACT_TO, WAITLIST_API (the API Worker's origin: the remove links),
// WAITLIST_SITE (the site's origin: the mail's button); WAITLIST_SELLER (the seller's name, address and phone, lines
// separated by "|", shown under the sender in every mail: needed for --send, as advertising mail must name them).
// Output: counts only (no address, no token).
import { pathToFileURL } from "node:url";
import "../worker/testlib/webcrypto.mjs";   // (WebCrypto as a global on Node 18 too)
import { Ledger } from "../worker/src/ledger.js";
import { openingMail } from "../worker/src/waitlist_mail.js";
import { linkToken, sha256Hex, resendSend, linkOf } from "../worker/src/waitlist.js";

const ORIGIN_RE = /^https?:\/\/[A-Za-z0-9.-]+(?::\d{1,5})?$/;
/**
 * Resend's answer to a key used before with another payload (resend.com/docs/api-reference/errors; every try has a
 * fresh remove link, so a repeat always differs): the mail went before. Not its 409 concurrent_idempotent_requests
 * (another try with the key still in progress, which may yet fail): that one counts as failed, its row given back.
 */
const ALREADY = new Set(["invalid_idempotent_request"]);
/** Resend's 429s that no wait within this run cures. */
const QUOTA = new Set(["daily_quota_exceeded", "monthly_quota_exceeded"]);
/** Korean time's hour of a moment (ms). */
export const kstHour = (ms) => new Date(ms + 9 * 3600000).getUTCHours();
/** May a Korean row be mailed now? 08:00 <= Korean time < 21:00 */
export const koWindow = (ms) => kstHour(ms) >= 8 && kstHour(ms) < 21;

/** The settings, checked (send: for --send, which needs the seller's three lines too). -> {cfg} or {missing: [names]} */
export function settingsOf(env, send = false) {
  const v = (k) => String(env[k] || "").trim();
  const cfg = { supa: v("SUPABASE_URL"), key: v("SUPABASE_SERVICE_KEY"), resend: v("RESEND_API_KEY"), from: v("WAITLIST_FROM"),
    contact: v("CONTACT_TO"), api: v("WAITLIST_API").replace(/\/+$/, ""), site: v("WAITLIST_SITE").replace(/\/+$/, ""),
    seller: v("WAITLIST_SELLER").split("|").map((s) => s.trim()).filter(Boolean) };
  const names = { supa: "SUPABASE_URL", key: "SUPABASE_SERVICE_KEY", resend: "RESEND_API_KEY", from: "WAITLIST_FROM", contact: "CONTACT_TO",
    api: "WAITLIST_API", site: "WAITLIST_SITE" };
  const missing = Object.keys(names).filter((k) => !cfg[k] || ((k === "api" || k === "site") && !ORIGIN_RE.test(cfg[k]))).map((k) => names[k]);
  if (send && cfg.seller.length < 3) missing.push("WAITLIST_SELLER (name|address|phone)");
  return missing.length ? { missing } : { cfg };
}

/**
 * The run's numbers, checked strictly (a CLI's text, or a number from a caller): max absent = no limit, else a whole
 * number 0 or more (0: nothing is sent); rate 0.2 to 10 (2 when absent); batch a whole number 1 to 100 (50 when absent).
 * -> {max, rate, batch}; a wrong value throws, naming its option.
 */
export function numbersOf(o) {
  const num = (v, re) => (typeof v === "number" ? v : typeof v === "string" && re.test(v) ? Number(v) : NaN);
  const max = o.max == null ? Infinity : num(o.max, /^\d{1,9}$/);
  if (max !== Infinity && !(Number.isInteger(max) && max >= 0))
    throw new Error("--max must be a whole number, 0 or more (0 sends nothing; leave it out for no limit)");
  const rate = o.rate == null ? 2 : num(o.rate, /^\d{1,2}(?:\.\d{1,3})?$/);
  if (!(Number.isFinite(rate) && rate >= 0.2 && rate <= 10)) throw new Error("--rate must be a number from 0.2 to 10 (mails a second)");
  const batch = o.batch == null ? 50 : num(o.batch, /^\d{1,3}$/);
  if (!(Number.isInteger(batch) && batch >= 1 && batch <= 100)) throw new Error("--batch must be a whole number from 1 to 100");
  return { max, rate, batch };
}

/** The command line: --send, --max <n>, --rate <n>, --batch <n>; anything else throws (no value is echoed). */
export function parseArgs(argv) {
  const o = { send: false };
  for (let i = 0; i < argv.length; i++) {
    const a = String(argv[i]);
    if (a === "--send") { o.send = true; continue; }
    const k = ["--max", "--rate", "--batch"].find((x) => a === x || a.startsWith(`${x}=`));
    if (!k) throw new Error("unknown option (known: --send, --max <n>, --rate <n>, --batch <n>)");
    if (a !== k) throw new Error(`write ${k} <n> with a space, not "="`);
    const name = k.slice(2);
    if (name in o) throw new Error(`${k} given twice`);
    const v = argv[i + 1];
    if (v === undefined || /^--/.test(String(v))) throw new Error(`${k} needs a value: ${k} <n>`);
    o[name] = String(v);
    i++;
  }
  numbersOf(o);
  return o;
}

/** The rows whose mail failed (or was not tried after a stop): given back once, 100 at a time. -> {n: given back, lost} */
async function giveBack(ledger, emails, log) {
  let n = 0, lost = 0;
  for (let k = 0; k < emails.length; k += 100) {
    const part = emails.slice(k, k + 100);
    let done = false;
    for (let t = 0; t < 2 && !done; t++) {
      try { n += await ledger.waitlistOpeningUndo(part); done = true; } catch (e) { /* once more */ }
    }
    if (!done) lost += part.length;
  }
  if (lost) log("waitlist give-back FAILED for", lost, "rows: they stay marked sent (RUNBOOK section 6a, step 4)");
  return { n, lost };
}

/**
 * One run. o = {env, fetch, now, send (bool), max, rate (mails a second), batch, sleep(ms), log(...words), ctl ({stop})}
 * -> {counts, sent, already, failed, givenBack, giveBackLost, koWaiting, stopped}
 */
export async function runOpening(o) {
  const log = o.log || ((...a) => console.log(...a));
  const now = o.now || (() => Date.now());
  const sleep = o.sleep || ((ms) => new Promise((r) => setTimeout(r, ms)));
  const ctl = o.ctl || { stop: false };
  const { max, rate, batch } = numbersOf(o);   // (before anything is read or sent)
  const s = settingsOf(o.env || {}, !!o.send);
  if (s.missing) throw new Error(`missing settings: ${s.missing.join(", ")}`);
  const cfg = s.cfg;
  const ledger = new Ledger({ SUPABASE_URL: cfg.supa, SUPABASE_SERVICE_KEY: cfg.key }, o.fetch);
  const counts = await ledger.waitlistOpeningCount();
  log("waitlist ready", counts.ready, "of them korean", counts.ready_ko, "sent before", counts.sent, "not confirmed", counts.waiting,
    "korean window", koWindow(now()) ? "open" : "closed (08:00-21:00 KST)");
  const out = { counts, sent: 0, already: 0, failed: 0, givenBack: 0, giveBackLost: 0, koWaiting: 0, stopped: "" };
  if (!o.send) {
    if (cfg.seller.length < 3) log("note: --send needs WAITLIST_SELLER (name|address|phone)");
    out.stopped = "dry run";
    return out;
  }
  const gap = Math.ceil(1000 / rate);
  let host = cfg.site;
  try { host = new URL(cfg.site).host; } catch (e) { /* as given */ }
  const back = [];   // marked sent, not mailed: given back once, at the end (so this run never takes them again)
  let taken = [], settled = 0;   // the batch's rows; the first `settled` of them are sent or in `back`
  let fatal = null;
  try {
    for (;;) {
      if (ctl.stop) { out.stopped = "interrupted"; break; }
      const left = max - out.sent - out.failed;
      if (left <= 0) { out.stopped = "max reached"; break; }
      const tokens = Array.from({ length: Math.min(batch, left) }, () => linkToken());
      const hashes = await Promise.all(tokens.map((t) => sha256Hex(t)));
      const rows = await ledger.waitlistOpeningTake(hashes, koWindow(now()));
      if (!rows.length) { out.stopped = "nothing left"; break; }
      taken = rows;
      settled = 0;
      let bSent = 0, bFailed = 0;
      for (const r of rows) {
        // after a stop: not tried; a Korean row whose turn comes outside 08:00-21:00 KST: waits; both given back
        if (out.stopped || (r.lang === "ko" && !koWindow(now()))) { back.push(r.email); settled++; continue; }
        const token = tokens[Number(r.i) - 1];
        const removeUrl = linkOf(cfg.api, "unsubscribe", token, r.lang);
        const m = openingMail({ lang: r.lang, site: host, siteUrl: `${cfg.site}/`, contact: cfg.contact, signed: Date.parse(r.created),
          removeUrl, seller: cfg.seller });
        const mail = { from: cfg.from, to: r.email, reply_to: cfg.contact, subject: m.subject, html: m.html, text: m.text,
          headers: { "List-Unsubscribe": `<${removeUrl}>`, "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" } };
        const idem = `opening-${await sha256Hex(r.email)}`;
        let res = await resendSend(o.fetch, cfg.resend, mail, idem);
        if (!res.ok && res.status === 429 && !QUOTA.has(res.name)) { await sleep(2000); res = await resendSend(o.fetch, cfg.resend, mail, idem); }
        if (res.ok || (res.status === 409 && ALREADY.has(res.name))) {
          out.sent++; bSent++;
          if (!res.ok) out.already++;
        } else {
          out.failed++; bFailed++;
          back.push(r.email);
          if (res.status === 401 || res.status === 403) out.stopped = `the mail service refused the key (${res.status})`;
          else if (res.status === 429 && QUOTA.has(res.name)) out.stopped = `the mail service's quota is used up (${res.name})`;
        }
        settled++;
        if (ctl.stop && !out.stopped) out.stopped = "interrupted";
        await sleep(gap);
      }
      taken = [];
      log("waitlist batch sent", bSent, "failed", bFailed);
      if (out.stopped) break;
    }
  } catch (e) {
    // an error half-way (the database): the rows taken and not settled join the failed ones, all given back below,
    // then the error is reported (exit code 2)
    fatal = e;
    for (const r of taken.slice(settled)) back.push(r.email);
    out.stopped = "error";
  }
  if (back.length) {
    const g = await giveBack(ledger, back, log);
    out.givenBack = g.n;
    out.giveBackLost = g.lost;
  }
  if (!koWindow(now())) {
    try { out.koWaiting = (await ledger.waitlistOpeningCount()).ready_ko; } catch (e) { out.koWaiting = -1; }
  }
  log("waitlist opening mail sent", out.sent, "of them sent before (409)", out.already, "failed", out.failed, "given back", out.givenBack,
    "korean rows waiting for 08:00-21:00 KST", out.koWaiting, "stopped:", out.stopped);
  if (fatal) throw fatal;
  return out;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const ctl = { stop: false };
  process.once("SIGINT", () => { ctl.stop = true; console.log("waitlist opening: stopping after the mail on its way (Ctrl-C again quits at once)"); });
  Promise.resolve()
    .then(() => runOpening({ env: process.env, fetch: (...x) => fetch(...x), ...parseArgs(process.argv.slice(2)), ctl }))
    .then((r) => { process.exitCode = r.giveBackLost ? 2 : r.failed || r.stopped === "interrupted" ? 1 : 0; })
    .catch((e) => { console.error("waitlist opening:", String((e && e.message) || e).slice(0, 200)); process.exitCode = 2; });
}
