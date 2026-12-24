// SPDX-License-Identifier: AGPL-3.0-only
// The free allowance's guards (the month's FREE_CREDITS_PER_MONTH / FREE_PAGES_PER_MONTH; buying and signing in stay
// open to every account but a banned one). Each account is looked at at its first request that needs the allowance
// (index.js: every write, GET /api/account and its history), and gets a state on its profile (schema.sql free_decide):
//   ok          the free allowance, as before
//   mailbox     another account (live, or deleted less than 12 months ago) has the same mailbox: see canonicalEmail
//   disposable  the address is at a throwaway domain (src/disposable_domains.js, built by build_disposable.py) or at
//               a relay (forwarding alias) service (RELAY_DOMAINS below)
//   ip          FREE_NEW_ACCOUNTS_PER_IP accounts took the allowance from this network within FREE_IP_WINDOW_DAYS
//               days (IPv4 /32, IPv6 /64)
//   no_mail     the sign-in names no e-mail address
//   banned      the mailbox was banned when an account of it was closed for fraud or abuse (schema.sql ban_mailbox, the
//               operator's only): the account is refused (403 account_refused), not only the allowance; a ban of an
//               account whose mailbox was not known yet names the account and takes its mailbox at its next request
// Any state but ok = free allowance 0 (the Worker passes 0, and schema.sql's hold / settle functions read the state
// themselves). A refused state is decided again when its cause may be gone: "ip" when the network's rows that block
// leave the window, the others a day later or at once when the sign-in's mailbox is another one (free_recheck_at).
// A network counts an account only when the account takes free units for the first time (schema.sql free_first_hold,
// called by ledger.js hold / holdCredits while cx.L.freeNet is set): accounts that never use their allowance take no
// network's place. Nothing plain is kept: the mailbox and the network are stored only as HMAC-SHA256 under the Worker
// secret FREE_GUARD_KEY ("mail:" / "ip:" + the value), the network's hash for 30 days (schema.sql purge_retained), the
// mailbox's for the account's life and 12 months after its deletion (a banned one until the ban is lifted). No e-mail
// address or IP address is ever logged. Without FREE_GUARD_KEY the guards are off (every account keeps the allowance;
// one alarm line per Worker instance).
import { logLine, err } from "./http.js";
import DISPOSABLE from "./disposable_domains.js";
import { ipNetwork } from "./netkey.js";

export { ipNetwork, rateKeyOf } from "./netkey.js";   // (moved to netkey.js; kept here for older imports)

export const FREE_STATES = ["ok", "mailbox", "disposable", "ip", "no_mail", "banned"];
export const MAILBOX_MONTHS = 12;         // a deleted account's mailbox keeps its allowance used this long
export const IP_KEEP_DAYS = 30;           // the network hashes' life (schema.sql purge_retained)
const RECHECKED = ["mailbox", "disposable", "no_mail", "ip"];   // decided again (schema.sql free_recheck_at)
const KEY_MIN = 32;                       // FREE_GUARD_KEY: at least 32 characters (e.g. `openssl rand -hex 32`)
export const CONTACT = "contact@willtoon.com";
/** A banned account's answer on every route that reads its allowance (index.js: writes, GET /api/account, history). */
export const refusedErr = () => err(403, "account_refused",
  `this account cannot be used; if you think this is a mistake, write to ${CONTACT}`);

// withheld: abuse-guard settings. Which other mail providers' address spellings count as one mailbox, and how,
// is left out of this published copy: otherMailbox below is a stub that folds none. Google's own rule is public
// and kept: at Gmail a "+tag" and dots do not change the mailbox (support.google.com/mail/answer/7436150), and
// googlemail.com is gmail.com.
const GMAIL = new Set(["gmail.com", "googlemail.com"]);
/** The mailbox [local, domain] at another provider: withheld: abuse-guard settings (this stub: as given). */
const otherMailbox = (local, domain) => [local, domain];

/** The domain part, IDNA-mapped to its ASCII (punycode) lower-case form; null when it is not one domain name. */
export function domainOf(raw) {
  const d = String(raw || "").normalize("NFC").trim().replace(/\.$/, "");
  if (!d || /[\s/\\?#@:%[\]<>"'`,;]/.test(d)) return null;
  let host;
  try {
    host = new URL(`http://${d}/`).hostname;   // the URL parser's IDNA mapping: full-width letters, upper case, IDN
  } catch (e) {
    return null;
  }
  host = host.replace(/\.$/, "");
  if (!/^(?=.{3,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z0-9-]{2,63}$/.test(host)) return null;   // (no IP literal)
  if (/^\d+$/.test(host.slice(host.lastIndexOf(".") + 1))) return null;
  return host;
}

/**
 * One mailbox, one text: lower case; the domain IDNA-mapped (domainOf); googlemail.com written as
 * gmail.com, and at Gmail everything from "+" and the dots dropped (Google's own rule); at another provider the
 * address as otherMailbox gives it (withheld: abuse-guard settings). -> "local@domain", or
 * null when the text is not one e-mail address.
 */
export function canonicalEmail(raw) {
  const s = String(raw || "").normalize("NFC").trim();
  const at = s.lastIndexOf("@");
  if (at < 1 || at === s.length - 1 || s.length > 254) return null;
  let local = s.slice(0, at).toLowerCase();
  let domain = domainOf(s.slice(at + 1));
  if (!domain || local.length > 64 || /[\s"\\<>(),;:@\u0000-\u001f\u007f]/.test(local)) return null;
  if (domain === "googlemail.com") domain = "gmail.com";
  if (GMAIL.has(domain)) local = local.split("+")[0].replace(/\./g, "");
  else [local, domain] = otherMailbox(local, domain);   // (withheld: abuse-guard settings)
  if (!local) return null;
  return `${local}@${domain}`;
}

// Relay (forwarding alias) services: one real inbox behind any number of addresses, so each address could take
// its own free allowance. Treated as throwaway (state "disposable"). The list: withheld: abuse-guard settings.
export const RELAY_DOMAINS = new Set([]);   // withheld: abuse-guard settings

/** Is the domain (or a domain above it: a.b.example.com -> b.example.com, example.com) on the throwaway list or a relay? */
export function isDisposable(domain, list = DISPOSABLE, relays = RELAY_DOMAINS) {
  const d = domainOf(domain);
  if (!d) return false;
  const labels = d.split(".");
  for (let i = 0; i < labels.length - 1; i++) {
    const up = labels.slice(i).join(".");
    if (list.has(up) || relays.has(up)) return true;
  }
  return false;
}

const keyCache = new Map();   // the secret's text -> its imported HMAC key (one per isolate)
/** HMAC-SHA256(FREE_GUARD_KEY, kind + ":" + value) as 64 hex letters. */
export async function keyedHash(secret, kind, value) {
  let k = keyCache.get(secret);
  if (!k) {
    k = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
    keyCache.set(secret, k);
  }
  const mac = await crypto.subtle.sign("HMAC", k, new TextEncoder().encode(`${kind}:${value}`));
  return [...new Uint8Array(mac)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

const PER_IP_DEFAULT = 0, DAYS_DEFAULT = 1;   // withheld: abuse-guard settings (the deployment sets both)
const whole = (v, d, lo, hi) => (/^\d{1,6}$/.test(String(v ?? "").trim()) ? Math.min(hi, Math.max(lo, Number(v))) : d);
/**
 * The guards' settings, or null while FREE_GUARD_KEY is missing or short (the guards off). perIp: new free allowances
 * per network within `days` days (FREE_NEW_ACCOUNTS_PER_IP, its default withheld: abuse-guard settings; 0 = no network cap); days:
 * FREE_IP_WINDOW_DAYS (its default withheld: abuse-guard settings; 1 … 30: the hashes live 30 days).
 */
export function guardOf(env = {}) {
  const key = typeof env.FREE_GUARD_KEY === "string" ? env.FREE_GUARD_KEY.trim() : "";
  if (key.length < KEY_MIN || /^YOUR-/i.test(key)) return null;
  return { key, perIp: whole(env.FREE_NEW_ACCOUNTS_PER_IP, PER_IP_DEFAULT, 0, 1000), days: whole(env.FREE_IP_WINDOW_DAYS, DAYS_DEFAULT, 1, IP_KEEP_DAYS) };
}

let warnedOff = false;
let warnedSchema = false;
let warnedIp = false;

/** The limits of a request whose account has no free allowance: the same, with both monthly allowances 0. */
export const noFree = (L) => ({ ...L, freePagesPerMonth: 0, freeCreditsPerMonth: 0, freeNet: null });

/**
 * The block after two refunds of used credits within 12 months (schema.sql record_used_refund; the profile's
 * refund_block_until, ISO): until then no free credits (cx.L as noFree) and no new job (cx.L.blockedUntil: projects.js
 * blockedGate refuses every start / task with 403 refund_block before anything is sent, ledger.js every hold); the
 * reads, the downloads, the deletion and a refund stay open. It is read
 * whether or not the free guards are on (FREE_GUARD_KEY).
 */
export function blockGate(cx, until) {
  if (!until || !(cx.now() < Date.parse(until))) return;
  cx.L = { ...noFree(cx.L), blockedUntil: until };
}

/**
 * The account's profile read once for the request (replacing the plan read of index.js), its free state decided when it
 * has none yet or a refused state is due again, and cx.L / cx.freeState set from it. A banned account: 403
 * account_refused. An "ok" account not yet counted against a network: cx.L.freeNet = {ip, perIp, days} for its first
 * hold that takes free units (ledger.js). An account blocked after two refunds of used credits: blockGate. -> the plan
 * ("free" | "paid"), or null for a closed account (no profile).
 * email: the sign-in's address (the access token's email claim); ip: CF-Connecting-IP.
 */
export async function freeGate(cx, email, ip) {
  const p = await cx.ledger.profile(cx.user);
  if (!p) return null;
  blockGate(cx, p.blockUntil);
  const g = guardOf(cx.env);
  if (!g) {
    if (!warnedOff) { warnedOff = true; logLine("alarm: FREE_GUARD_KEY not set: the free-credit guards are off"); }
    return p.plan;
  }
  if (!p.guarded) {   // a database whose schema.sql run is older than the guards
    if (!warnedSchema) { warnedSchema = true; logLine("alarm: free guard columns missing: run schema.sql"); }
    return p.plan;
  }
  let state = p.freeState;
  const mail = canonicalEmail(email);
  const mailHash = mail ? await keyedHash(g.key, "mail", mail) : null;
  if (state === "banned") {
    // a ban made while the account's mailbox was not known (schema.sql ban_mailbox: it names the account): this request
    // gives the mailbox, which is banned now too (once: free_decide keeps the hash on the profile)
    if (mailHash && !p.mailHash) {
      try {
        await cx.ledger.freeDecide(cx.user, { mail: mailHash, disposable: false, ip: null, perIp: g.perIp, days: g.days,
          months: MAILBOX_MONTHS });
      } catch (e) {
        // (the refusal stands; the next request tries again)
      }
    }
    throw refusedErr();
  }
  const net = ipNetwork(ip);
  // (Cloudflare always sends it; another way in, or a proxy before the Worker, would leave the network cap off unseen)
  if (!net && !warnedIp) { warnedIp = true; logLine("alarm: CF-Connecting-IP missing or unreadable: the free-credit network cap is off for such requests"); }
  const ipHash = net ? await keyedHash(g.key, "ip", net) : null;
  const due = state === null || (RECHECKED.includes(state)
    && (!(cx.now() < Date.parse(p.recheckAt || "")) || mailHash !== p.mailHash));
  if (due) {
    const r = await cx.ledger.freeDecide(cx.user, {
      mail: mailHash, disposable: !!mail && isDisposable(mail.slice(mail.lastIndexOf("@") + 1)), ip: ipHash,
      perIp: g.perIp, days: g.days, months: MAILBOX_MONTHS,
    });
    if (r === null) return null;          // closed meanwhile
    if (r === undefined) {                // the function is missing: schema.sql not run
      if (!warnedSchema) { warnedSchema = true; logLine("alarm: free_decide missing: run schema.sql"); }
      return p.plan;
    }
    if (r !== "ok" && r !== state) logLine("free allowance refused", r);   // the state's word only (a new one)
    state = r;
    if (state === "banned") throw refusedErr();
    // a new account with the mailbox of one blocked after two refunds of used credits gets that block at this
    // decision (schema.sql free_decide): read once more, so this request is refused as the next ones will be
    if (mailHash && !cx.L.blockedUntil) {
      const q = await cx.ledger.profile(cx.user);
      if (q) blockGate(cx, q.blockUntil);
    }
  }
  if (state && state !== "ok") {
    cx.L = noFree(cx.L);
    cx.freeState = state;
  } else if (state === "ok" && !p.counted && !p.legacy) {
    cx.L = { ...cx.L, freeNet: { ip: ipHash, perIp: g.perIp, days: g.days } };
  }
  return p.plan;
}
