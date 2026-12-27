// SPDX-License-Identifier: AGPL-3.0-only
// In-memory stand-ins for the Worker's outside world: the R2 binding, the Rate Limiting binding, Supabase's REST API
// (only what ledger.js asks), the Modal start endpoint and the Supabase JWKS. Plus a key pair that signs test tokens.
import "./webcrypto.mjs";
import { appendFileSync, readFileSync } from "node:fs";

// ---------------------------------------------------------------- the clear objects the Worker writes, for verify_stored
// deploy/verify_stored.py is what a person runs over their own storage (web/security.html points to it). A field of a
// jobs.json row that it does not name is a false alarm on every such project, so every list written in a test is held to
// its names: one that is missing there makes the test file red. With CLEAR_SEEN=<file> the rows and the meta.json
// written are kept there too, one JSON line each, for tests/test_release.py (it runs verify_stored's own check on them).
// A test that plants a hostile list on purpose says so: put(key, value, {planted: true}).
const clearSeen = new Set(), rowsOdd = new Set();
let rowNames = null;
function noteClear(key, bytes) {
  const name = key.slice(key.lastIndexOf("/") + 1);
  let obj;
  try { obj = JSON.parse(new TextDecoder().decode(bytes)); } catch (e) { return; }
  if (name === "jobs.json") {
    if (!rowNames) {
      const py = readFileSync(new URL("../../verify_stored.py", import.meta.url), "utf8");
      rowNames = new Set([...py.matchAll(/^ROW_\w+ = \{([^}]*)\}/gm)].flatMap((m) => [...m[1].matchAll(/"(\w+)"/g)].map((x) => x[1])));
      if (!rowNames.has("title_enc")) throw new Error("deploy/verify_stored.py: the names of a row were not found");
    }
    for (const r of Array.isArray(obj) ? obj : []) for (const k of Object.keys(r || {})) if (!rowNames.has(k)) rowsOdd.add(k);
  }
  if (process.env.CLEAR_SEEN) for (const o of name === "jobs.json" && Array.isArray(obj) ? obj : [obj]) clearSeen.add(JSON.stringify([name, o]));
}
process.on("exit", () => {
  if (clearSeen.size) appendFileSync(process.env.CLEAR_SEEN, [...clearSeen].join("\n") + "\n");
  if (!rowsOdd.size) return;
  console.error(`jobs.json: a row field deploy/verify_stored.py does not name (ROW_MORE there): ${[...rowsOdd].join(", ")}`);
  process.exitCode = 1;
});

// ---------------------------------------------------------------- R2 binding
export class FakeR2 {
  constructor() {
    this.objects = new Map();   // key -> {bytes, etag, uploaded, contentType}
    this.n = 0;
  }

  _obj(key, o) {
    const bytes = o.bytes;
    return {
      key, size: bytes.length, etag: o.etag, httpEtag: `"${o.etag}"`, uploaded: o.uploaded,
      httpMetadata: { contentType: o.contentType },
      text: async () => new TextDecoder().decode(bytes),
      json: async () => JSON.parse(new TextDecoder().decode(bytes)),
      arrayBuffer: async () => bytes.slice().buffer,
      get body() { return new Response(bytes.slice()).body; },   // (R2ObjectBody.body: a stream, new at each read)
    };
  }

  async get(key, opts) {
    const o = this.objects.get(key);
    if (!o) return null;
    if (opts && opts.range) {
      const r = opts.range;
      let part;
      if (r.suffix !== undefined) part = o.bytes.slice(Math.max(0, o.bytes.length - r.suffix));
      else part = o.bytes.slice(r.offset, r.offset + r.length);
      return this._obj(key, { ...o, bytes: part });
    }
    return this._obj(key, o);
  }

  async head(key) {
    const o = this.objects.get(key);
    return o ? this._obj(key, o) : null;
  }

  async put(key, value, opts = {}) {
    const cur = this.objects.get(key);
    const c = opts.onlyIf;
    if (c && c.etagMatches !== undefined && (!cur || cur.etag !== c.etagMatches)) return null;
    // (conditional headers, as the real binding takes them: "If-None-Match: *" = only when there is no such object;
    // tried on the Workers runtime itself, workerd 1.20260426.1: of six at once one is stored)
    if (c instanceof Headers && c.get("If-None-Match") === "*" && cur) return null;
    const bytes = typeof value === "string" ? new TextEncoder().encode(value) : new Uint8Array(value);
    const o = { bytes, etag: `e${++this.n}`, uploaded: new Date(), contentType: (opts.httpMetadata || {}).contentType };
    this.objects.set(key, o);
    if (!opts.planted && /^(u\/.+\/jobs|ch\/.+\/meta)\.json$/.test(key)) noteClear(key, bytes);
    return this._obj(key, o);
  }

  async delete(keys) {
    for (const k of Array.isArray(keys) ? keys : [keys]) this.objects.delete(k);
  }

  async list({ prefix = "", cursor, limit = 1000, delimiter } = {}) {
    const all = [...this.objects.keys()].filter((k) => k.startsWith(prefix)).sort();
    // with a delimiter, the keys that hold it past the prefix come back once each as their common prefix
    // (R2's delimitedPrefixes, e.g. prefix "u/" + delimiter "/" -> "u/<user>/"); a page counts both kinds
    const entries = [];
    const seen = new Set();
    for (const k of all) {
      const i = delimiter ? k.indexOf(delimiter, prefix.length) : -1;
      if (i < 0) { entries.push({ key: k }); continue; }
      const p = k.slice(0, i + delimiter.length);
      if (!seen.has(p)) { seen.add(p); entries.push({ prefix: p }); }
    }
    const start = cursor ? Number(cursor) : 0;
    const page = entries.slice(start, start + limit);
    const truncated = start + limit < entries.length;
    return { objects: page.filter((e) => e.key).map((e) => this._obj(e.key, this.objects.get(e.key))), truncated,
      cursor: truncated ? String(start + limit) : undefined, delimitedPrefixes: page.filter((e) => e.prefix).map((e) => e.prefix) };
  }

  // test helpers
  putText(key, text) {
    return this.put(key, text);
  }

  json(key) {
    const o = this.objects.get(key);
    return o ? JSON.parse(new TextDecoder().decode(o.bytes)) : null;
  }

  keys(prefix = "") {
    return [...this.objects.keys()].filter((k) => k.startsWith(prefix)).sort();
  }
}

// ---------------------------------------------------------------- Rate Limiting binding
export class FakeLimiter {
  constructor(limit) {
    this.limitN = limit;
    this.counts = new Map();
  }

  async limit({ key }) {
    const n = this.counts.get(key) || 0;
    if (n >= this.limitN) return { success: false };
    this.counts.set(key, n + 1);
    return { success: true };
  }
}

// ---------------------------------------------------------------- Supabase REST (PostgREST subset)
const UNIQUE = { credits_ledger: ["ref"], webhook_events: ["provider", "event_id"], jobs: ["user_id", "id"], profiles: ["id"],
  pay_refs: ["ref"] };
// schema.sql pay_refs' check: "wo_" + 32 hex digits, provider = a provider's word
const PROVIDER_OK = (p) => /^[a-z]{1,20}$/.test(p ?? "");
const PAY_REF_OK = (r) => /^wo_[0-9a-f]{32}$/.test(String(r.ref)) && PROVIDER_OK(r.provider) && UUID_RE.test(String(r.user_id));

// schema.sql retention.records: every column, in its order (a kept row has exactly these keys)
export const RETAINED_COLUMNS = ["id", "retention_id", "kind", "record_date", "provider", "provider_ref", "credits", "pages",
  "engine", "note", "delete_after", "unused", "price_minor", "amount_minor", "currency", "bought_at", "claim_until"];
const SPENT = ["hold", "release", "extra"];
// PostgREST's like filter: * (or %) = any run of characters, _ = any one character
const likeChar = (c) => (c === "*" || c === "%" ? ".*" : c === "_" ? "." : /[.+?^$|()[\]{}\\]/.test(c) ? "\\" + c : c);
const likeRe = (p) => new RegExp("^" + [...p].map(likeChar).join("") + "$", "s");
const dayOf = (iso) => String(iso).slice(0, 10);
// a moment's Korean day (Asia/Seoul: UTC+9, no summer time), as schema.sql's (x at time zone 'Asia/Seoul')::date
const kstDay = (iso) => dayOf(new Date(Date.parse(iso) + 9 * 3600000).toISOString());
// a moment plus whole years, as timestamptz + interval 'n years' in UTC (the time of day kept)
const plusYears = (iso, n) => { const t = new Date(Date.parse(iso)).toISOString(); return addYears(dayOf(t), n) + t.slice(10); };
const dayDiff = (a, b) => Math.round((Date.parse(`${a}T00:00:00Z`) - Date.parse(`${b}T00:00:00Z`)) / 86400000);
const cleanRef = (s, max = 100) => String(s).replace(/[^A-Za-z0-9_.:-]/g, "").slice(0, max) || null;
const UUID_RE = /^[0-9a-fA-F]{8}-([0-9a-fA-F]{4}-){3}[0-9a-fA-F]{12}$/;
const NIL_ID = "00000000-0000-0000-0000-000000000000";   // Supabase Auth's actor id when the service key acts
const DELETED_NOTE ="pending; deleted: pages, translations, project names, file names, settings, keys, e-mail, sign-in, profile, usage details";

/** A day (YYYY-MM-DD) plus whole years, as Postgres' date + interval 'n years' (29 February -> 28 February). */
export function addYears(day, n) {
  const [y, m, d] = day.split("-").map(Number);
  const last = new Date(Date.UTC(y + n, m, 0)).getUTCDate();
  return `${String(y + n).padStart(4, "0")}-${String(m).padStart(2, "0")}-${String(Math.min(d, last)).padStart(2, "0")}`;
}

/** A moment (ms) plus whole months, as Postgres' timestamptz + interval 'n months' in UTC (29 February + 12 months -> 28 February). */
export function addMonthsMs(ms, n) {
  const d = new Date(ms);
  const y = d.getUTCFullYear();
  const m = d.getUTCMonth() + n;
  const last = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
  return Date.UTC(y, m, Math.min(d.getUTCDate(), last), d.getUTCHours(), d.getUTCMinutes(), d.getUTCSeconds(), d.getUTCMilliseconds());
}

/** schema.sql lot_is_kr: billing country KR; without a country, paid in KRW. */
const lotIsKr = (country, currency) => (country == null ? (currency || "") === "KRW" : country === "KR");
/** schema.sql lot_is_jp: billing country JP; without a country, paid in JPY. */
const lotIsJp = (country, currency) => (country == null ? (currency || "") === "JPY" : country === "JP");
const DAY_MS = 86400000;
/** schema.sql hold_credits p_asked: the price questions a hold of a box project can answer. */
const ASKED_BOX = ["start", "quote", "continue", "switch", "extra", "fix", "extra_fix"];
/** schema.sql credits_ledger_agreed: may this row be written? */
export const ledgerRowOk = (r) => {
  const delta = Number(r.delta || 0), free = Number(r.free || 0);
  if (r.reason === "hold") return delta <= 0 && free <= 0 && [...ASKED_BOX, "pages"].includes(r.asked)
    && Number.isInteger(r.agreed) && 0 - delta - free <= r.agreed;
  return delta < 0 || free < 0 ? r.lot != null && r.reason !== "extra" : true;
};
const NO_FN = (name) => ({ code: "PGRST202", message: `Could not find the function public.${name} in the schema cache` });

export class FakeSupabase {
  constructor() {
    // "retention.records" / "retention.pending": schema.sql's separate store (not served by the REST API)
    // "auth.*": what Supabase Auth itself writes about a user (sessions, refresh tokens, audit rows; not served either)
    this.tables = { profiles: [], credits_ledger: [], jobs: [], webhook_events: [], pay_refs: [], "retention.records": [], "retention.pending": [],
      free_mailboxes: [], free_ips: [], free_bans: [], "auth.sessions": [], "auth.refresh_tokens": [], "auth.audit_log_entries": [],
      waitlist: [], waitlist_links: [], used_refunds: [], service_days: [], service_outages: [], retired_lots: [],
      onepage_runs: [], onepage_days: [] };
    this.calls = [];
    this.seq = 0;
    this.closed = new Set();   // users whose profiles row retire_account or the Auth delete removed
  }

  _rows(table) {
    if (table.startsWith("retention.") || table.startsWith("auth.")) throw new Error(`${table} is not served by the REST API`);
    if (table === "credit_balances") {
      const by = new Map();
      for (const r of this.tables.credits_ledger) by.set(r.user_id, (by.get(r.user_id) || 0) + r.delta);
      return [...by].map(([user_id, balance]) => ({ user_id, balance }));
    }
    if (!this.tables[table]) throw new Error(`no table ${table}`);
    return this.tables[table];
  }

  /**
   * schema.sql's sign-up trigger: every user has a profiles row from sign-up on (here: made when first asked for), until
   * retire_account or the Auth delete removes it; a user closed that way never gets one back (no row = a closed account).
   */
  _signedUp(params) {
    const id = (params.find(([k, v]) => k === "id" && /^(eq|in)\./.test(v)) || [])[1];
    if (!id) return;
    for (const user of id.slice(3).replace(/^\(|\)$/g, "").split(",")) {
      if (this.closed.has(user) || (this.deletedUsers || []).includes(user)) continue;
      if (!this.tables.profiles.some((p) => p.id === user)) this.tables.profiles.push({ id: user, plan: "free", created_at: this._nowIso() });
    }
  }

  /** schema.sql free_mailbox_gone (after delete on profiles): the account's mailbox hash stays, without the account. */
  _profileGone(user) {
    for (const m of this.tables.free_mailboxes) if (m.user_id === user) Object.assign(m, { user_id: null, deleted_at: this._nowIso() });
    this.tables.free_bans = this.tables.free_bans.filter((b) => b.user_id !== user);   // (free_bans.user_id: on delete cascade)
  }

  /** schema.sql free_allowance: the month's free units, 0 for an account refused the allowance. */
  _allowance(user, fpm) {
    const p = this.tables.profiles.find((r) => r.id === user);
    if (p && p.refund_block_until && Date.parse(p.refund_block_until) > this._nowMs()) return 0;
    return p && p.free_state != null && p.free_state !== "ok" ? 0 : Number(fpm || 0);
  }

  /** schema.sql free_ip_until: when the network's count within `days` days falls below `cap` (at most a day ahead). */
  _freeIpUntil(ip, cap, days) {
    const now = this.now ? this.now() : Date.now();
    const since = new Date(now - days * 86400000).toISOString();
    const rows = this.tables.free_ips.filter((r) => r.ip_hash === ip && r.created_at > since)
      .map((r) => r.created_at).sort().reverse();
    const nth = rows[Math.max(cap, 1) - 1];
    const day = now + 86400000;
    return new Date(nth ? Math.min(Date.parse(nth) + days * 86400000 + 1000, day) : day).toISOString();
  }

  /** schema.sql free_decide, the same rules in JS (one call = one transaction: no await inside). */
  _freeDecide({ p_user: user, p_mail_hash: mail, p_disposable: disp, p_ip_hash: ip, p_ip_cap: cap0, p_ip_days: days0, p_mailbox_months: months }) {
    const p = this.tables.profiles.find((r) => r.id === user);
    if (!p) return { ok: false, reason: "closed" };
    const HEX = /^[0-9a-f]{64}$/;
    if (p.free_state === "banned" && mail != null) {   // a ban naming the account becomes its mailbox's
      if (!HEX.test(mail)) throw new Error("bad hash");
      const pend = this.tables.free_bans.find((b) => b.user_id === user);
      if (pend) {
        if (!this.tables.free_bans.some((b) => b.mail_hash === mail)) Object.assign(pend, { mail_hash: mail, user_id: null });
        for (const q of this.tables.profiles)
          if (q.free_state !== "banned" && (q.free_mail_hash === mail || this.tables.free_mailboxes.some((m) => m.user_id === q.id && m.mail_hash === mail)))
            Object.assign(q, { free_state: "banned", free_checked_at: this._nowIso(), free_recheck_at: null });
      }
      if (p.free_mail_hash == null) p.free_mail_hash = mail;
    }
    if (p.free_state === "ok" || p.free_state === "banned") return { ok: true, state: p.free_state };
    if ((mail != null && !HEX.test(mail)) || (ip != null && !HEX.test(ip))) throw new Error("bad hash");
    const now = this.now ? this.now() : Date.now();
    const cap = Math.max(Number(cap0 || 0), 0), days = Math.min(Math.max(Number(days0 || 30), 1), 30);
    const owned = (this.tables.free_mailboxes.find((m) => m.user_id === user) || {}).mail_hash || null;
    let state = null, at = null;
    if (mail == null) state = "no_mail";
    else if (this.tables.free_bans.some((b) => (b.mail_hash != null && (b.mail_hash === mail || b.mail_hash === owned)) || b.user_id === user)) state = "banned";
    else if (disp) state = "disposable";
    else {
      if (owned == null) {
        const gone = new Date(addMonthsMs(now, -Math.max(Number(months || 12), 1))).toISOString();
        this.tables.free_mailboxes = this.tables.free_mailboxes.filter((m) => !(m.mail_hash === mail && m.user_id == null && m.deleted_at < gone));
        if (this.tables.free_mailboxes.some((m) => m.mail_hash === mail)) state = "mailbox";
      }
      if (state === null) {
        const capped = !p.free_legacy && ip != null && cap > 0;
        const since = new Date(now - days * 86400000).toISOString();
        const n = capped ? this.tables.free_ips.filter((r) => r.ip_hash === ip && r.created_at > since).length : 0;
        if (capped && n >= cap) {
          state = "ip";
          at = this._freeIpUntil(ip, cap, days);
        } else {
          if (owned == null) this.tables.free_mailboxes.push({ mail_hash: mail, user_id: user, created_at: this._nowIso(), deleted_at: null });
          state = "ok";
        }
      }
    }
    Object.assign(p, { free_state: state, free_checked_at: this._nowIso(), free_mail_hash: mail ?? null,
      free_recheck_at: state === "ok" || state === "banned" ? null : state === "ip" ? at : new Date(now + 86400000).toISOString() });
    if (mail != null) {   // the block after two refunds of used credits follows the mailbox
      const until = this.tables.used_refunds.filter((u) => u.mail_hash === mail && u.block_until && Date.parse(u.block_until) > now)
        .map((u) => u.block_until).sort().at(-1);
      if (until && !(p.refund_block_until && p.refund_block_until >= until)) p.refund_block_until = until;
    }
    return { ok: true, state };
  }

  /** schema.sql free_first_hold: a hold of an account not yet counted against a network (the same rules in JS). */
  _freeFirstHold(a) {
    if (a.p_rule !== "page" && a.p_rule !== "credit") throw new Error("bad rule");
    if (a.p_ip_hash != null && !/^[0-9a-f]{64}$/.test(a.p_ip_hash)) throw new Error("bad hash");
    const p = this.tables.profiles.find((r) => r.id === a.p_user);
    const cap = Math.max(Number(a.p_ip_cap || 0), 0), days = Math.min(Math.max(Number(a.p_ip_days || 30), 1), 30);
    let state = p ? p.free_state ?? null : null, claim = false;
    if (p && state === "ok" && !p.free_legacy && !p.free_net_counted && Number(a.p_free_per_month || 0) > 0) {
      const since = new Date((this.now ? this.now() : Date.now()) - days * 86400000).toISOString();
      const n = a.p_ip_hash != null && cap > 0 ? this.tables.free_ips.filter((r) => r.ip_hash === a.p_ip_hash && r.created_at > since).length : 0;
      if (a.p_ip_hash != null && cap > 0 && n >= cap) {
        state = "ip";
        Object.assign(p, { free_state: "ip", free_checked_at: this._nowIso(), free_recheck_at: this._freeIpUntil(a.p_ip_hash, cap, days) });
      } else claim = true;
    }
    const h = { p_user: a.p_user, p_job: a.p_job, p_free_per_month: a.p_free_per_month, p_since: a.p_since, p_engine: a.p_engine,
      ...(a.p_rule === "credit" ? { p_asked: a.p_asked, p_agreed: a.p_agreed } : {}) };
    const r = a.p_rule === "page" ? this._holdPages({ ...h, p_pages: a.p_n }) : this._holdCredits({ ...h, p_credits: a.p_n });
    if (claim && r.ok && Number(r.free || 0) > 0) {
      if (a.p_ip_hash != null) this.tables.free_ips.push({ id: ++this.seq, ip_hash: a.p_ip_hash, created_at: this._nowIso() });
      p.free_net_counted = true;
    }
    return { ...r, free_state: state };
  }

  /** schema.sql ban_mailbox (the operator's: the SQL editor only, so tests call it directly). */
  banMailbox(user) {
    const p = this.tables.profiles.find((r) => r.id === user);
    if (!p) return { ok: false, reason: "closed" };
    const hashes = [...new Set([...this.tables.free_mailboxes.filter((m) => m.user_id === user).map((m) => m.mail_hash),
      ...(p.free_mail_hash ? [p.free_mail_hash] : [])])];
    if (!hashes.length) {   // the mailbox not known yet: the ban names the account until its next request
      let b = this.tables.free_bans.find((x) => x.user_id === user);
      if (!b) this.tables.free_bans.push(b = { id: ++this.seq, mail_hash: null, user_id: user, created_at: this._nowIso() });
      Object.assign(p, { free_state: "banned", free_checked_at: this._nowIso(), free_recheck_at: null });
      return { ok: true, bans: [b.id], accounts: 1, pending: true };
    }
    for (const h of hashes)
      if (!this.tables.free_bans.some((b) => b.mail_hash === h)) this.tables.free_bans.push({ id: ++this.seq, mail_hash: h, created_at: this._nowIso() });
    const has = (q, set) => set.includes(q.free_mail_hash) || this.tables.free_mailboxes.some((m) => m.user_id === q.id && set.includes(m.mail_hash));
    let n = 0;
    for (const q of this.tables.profiles)
      if (has(q, hashes)) { Object.assign(q, { free_state: "banned", free_checked_at: this._nowIso(), free_recheck_at: null }); n++; }
    return { ok: true, bans: this.tables.free_bans.filter((b) => hashes.includes(b.mail_hash)).map((b) => b.id).sort((x, y) => x - y), accounts: n };
  }

  /** schema.sql lift_mailbox_ban (the operator's). */
  liftMailboxBan(id) {
    const b = this.tables.free_bans.find((x) => x.id === id);
    if (!b) return { ok: false, reason: "no_ban" };
    this.tables.free_bans = this.tables.free_bans.filter((x) => x !== b);
    let n = 0;
    const named = (q, x) => x.user_id === q.id || (x.mail_hash != null && (q.free_mail_hash === x.mail_hash
      || this.tables.free_mailboxes.some((m) => m.user_id === q.id && m.mail_hash === x.mail_hash)));
    for (const q of this.tables.profiles)
      if (q.free_state === "banned" && named(q, b) && !this.tables.free_bans.some((x) => named(q, x))) {
        Object.assign(q, { free_state: null, free_recheck_at: null });
        n++;
      }
    return { ok: true, accounts: n };
  }

  _filter(rows, params) {
    return rows.filter((r) => {
      for (const [k, v] of params) {
        if (["select", "on_conflict", "order", "limit", "offset"].includes(k)) continue;
        const i = v.indexOf(".");
        const op = v.slice(0, i);
        const val = v.slice(i + 1);
        // (jobs.unit: not null default 'page' in schema.sql; the fake's page-rule rows leave it out)
        const cur = k === "unit" && r[k] == null ? "page" : r[k];
        if (op === "eq" && String(cur) !== val) return false;
        if (op === "in" && !val.slice(1, -1).split(",").includes(String(cur))) return false;
        if (op === "gte" && !(cur != null && String(cur) >= val)) return false;   // (null compares with nothing, as in SQL)
        if (op === "lt" && !(cur != null && String(cur) < val)) return false;
        if (op === "is" && val === "null" && cur != null) return false;
        // PostgREST like: * (or %) = any run of characters, _ = any one character
        if (op === "like" && !likeRe(val).test(String(cur ?? ""))) return false;
      }
      return true;
    });
  }

  /**
   * What Supabase Auth keeps of a user that the deletion notice reads (schema.sql notice_to): a test sets it with
   * authUser(user, {email, email_confirmed_at, deleted_at, banned_until, lang}).
   */
  authUser(user, fields) {
    this.authUsers = this.authUsers || new Map();
    this.authUsers.set(user, { ...(this.authUsers.get(user) || {}), ...fields });
  }

  /** schema.sql notice_to: the address and page language, only for an account that may get mail. -> {email, lang} | {} */
  _noticeTo({ p_user: user }) {
    this.noticeToCalls = (this.noticeToCalls || 0) + 1;
    this._signedUp([["id", `eq.${user}`]]);
    const p = this.tables.profiles.find((r) => r.id === user);
    const a = this.authUsers && this.authUsers.get(user);
    const now = this.now ? this.now() : Date.now();
    if (!p || !a || !a.email || !a.email_confirmed_at || a.deleted_at || (a.banned_until && Date.parse(a.banned_until) > now)
      || p.free_state === "banned" || this.tables["retention.pending"].some((r) => r.user_id === user)) return {};
    return { email: a.email, lang: typeof a.lang === "string" ? a.lang : "" };
  }

  /** schema.sql account_ack: the first tick's time stays. -> {ok: true, ack_at} | {ok: false, reason: 'closed'} */
  _accountAck({ p_user: user }) {
    this._signedUp([["id", `eq.${user}`]]);
    const p = this.tables.profiles.find((r) => r.id === user);
    if (!p) return { ok: false, reason: "closed" };
    if (!p.ack_at) p.ack_at = this._nowIso();
    return { ok: true, ack_at: p.ack_at };
  }

  async handle(url, init) {
    const u = new URL(url);
    const table = u.pathname.replace(/^\/rest\/v1\//, "");
    const method = (init && init.method) || "GET";
    const prefer = (init && init.headers && init.headers.Prefer) || "";
    this.calls.push({ method, table, query: u.search });
    const params = [...u.searchParams];
    const ok = (body, status = 200) => new Response(body === undefined ? "" : JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
    if (table.startsWith("rpc/")) {
      // the functions schema.sql grants to service_role (refunds_owed, mark_refund_paid, operator_refund and
      // record_chargeback are the SQL editor's only: tests call those methods directly)
      const fn = { "rpc/hold_pages": this._holdPages, "rpc/settle_pages": this._settlePages,
        "rpc/retire_account": this._retireAccount, "rpc/purge_retained": this._purgeRetained,
        "rpc/credit_lots": this._creditLots, "rpc/request_refund": this._requestRefund, "rpc/refund_part": this._refundPart,
        "rpc/claim_refund": this._claimRefund, "rpc/expire_lots": this._expireLots,
        "rpc/unused_paid_value": this._unusedPaidValue, "rpc/purge_auth_traces": this._purgeAuthTraces,
        "rpc/purge_auth_orphans": this._purgeAuthOrphans, "rpc/set_purchase_country": this._setPurchaseCountry,
        "rpc/hold_credits": this._holdCredits, "rpc/settle_credits": this._settleCredits, "rpc/free_month": this._freeMonth,
        "rpc/billing_check": this._billingCheck, "rpc/free_decide": this._freeDecide,
        "rpc/free_first_hold": this._freeFirstHold, "rpc/waitlist_join": this._waitlistJoin,
        "rpc/waitlist_mail_failed": this._waitlistMailFailed, "rpc/waitlist_confirm": this._waitlistConfirm,
        "rpc/waitlist_unsubscribe": this._waitlistUnsubscribe, "rpc/waitlist_clean": this._waitlistClean,
        "rpc/waitlist_opening_take": this._waitlistOpeningTake, "rpc/waitlist_opening_undo": this._waitlistOpeningUndo,
        "rpc/waitlist_opening_count": this._waitlistOpeningCount, "rpc/notice_to": this._noticeTo,
        "rpc/account_ack": this._accountAck, "rpc/pay_block": this._payBlock, "rpc/dispute_take": this._disputeTake,
        "rpc/dispute_back": this._disputeBack, "rpc/dispute_end": this._disputeEnd,
        "rpc/record_used_refund": this._recordUsedRefund, "rpc/refund_watch": this._refundWatch,
        "rpc/retained_refund": this._retainedRefund, "rpc/onepage_take": this._onepageTake, "rpc/onepage_end": this._onepageEnd,
        "rpc/onepage_no_check": this._onepageNoCheck, "rpc/onepage_left": this._onepageLeft, "rpc/onepage_clean": this._onepageClean }[table];
      // a database whose schema.sql run is older than the free one-page translator (2026-12-28)
      if (this.noOnepage && /^rpc\/onepage_/.test(table)) return ok(NO_FN(table.slice(4)), 404);
      // a database whose schema.sql run is older than the refund rules of 2026-12-21
      if (this.noRefundRules && ["rpc/pay_block", "rpc/dispute_take", "rpc/dispute_back", "rpc/dispute_end",
        "rpc/record_used_refund", "rpc/refund_watch", "rpc/retained_refund"].includes(table)) return ok(NO_FN(table.slice(4)), 404);
      // a database whose schema.sql run is older than the deletion notice (2026-12-19)
      if (this.noNotice && (table === "rpc/notice_to" || table === "rpc/account_ack"))
        return ok({ code: "PGRST202", message: `Could not find the function public.${table.slice(4)} in the schema cache` }, 404);
      // a database whose schema.sql run is older than the opening alert (2026-12-18)
      if (this.noWaitlist && /^rpc\/waitlist_/.test(table))
        return ok({ code: "PGRST202", message: `Could not find the function public.${table.slice(4)} in the schema cache` }, 404);
      // a database whose schema.sql run is older than the free allowance's guards (2026-12-17)
      if ((this.noFreeGuard && (table === "rpc/free_decide" || table === "rpc/free_first_hold")) || (this.noFirstHold && table === "rpc/free_first_hold"))
        return ok({ code: "PGRST202", message: `Could not find the function public.${table.slice(4)} in the schema cache` }, 404);
      // a database whose schema.sql run is older than the function (2026-12-10): PostgREST's answer
      if (table === "rpc/set_purchase_country" && this.noCountryColumn)
        return ok({ code: "PGRST202", message: "Could not find the function public.set_purchase_country in the schema cache" }, 404);
      // the same for the box rule's three (a database whose schema.sql run is older than the box rule)
      if (this.noBoxRule && ["rpc/hold_credits", "rpc/settle_credits", "rpc/billing_check", "rpc/free_first_hold"].includes(table))
        return ok({ code: "PGRST202", message: `Could not find the function public.${table.slice(4)} in the schema cache` }, 404);
      if (this.noFreeMonth && table === "rpc/free_month") return ok(NO_FN("free_month"), 404);   // (older than 2026-12-24)
      // a database whose schema.sql run is older than the holds' price question (2026-12-22): it knows no p_asked / p_agreed
      if (this.noAgreed && ["rpc/hold_credits", "rpc/free_first_hold"].includes(table) && init.body && "p_asked" in JSON.parse(init.body))
        return ok(NO_FN(table.slice(4)), 404);
      if (fn && this.failRpc && this.failRpc(table)) return ok({ code: "XX000", message: "made-up failure" }, 500);
      if (method !== "POST" || !fn) return ok({ message: "no such function in the fake" }, 404);
      this.rpcCalls = (this.rpcCalls || 0) + 1;
      if (this.beforeRpc) await this.beforeRpc(table);   // a test may make two calls meet here
      return ok(fn.call(this, JSON.parse(init.body)));   // no await inside: atomic, as the row lock makes it in SQL
    }
    if (method === "GET") {
      if (table === "profiles") this._signedUp(params);
      // a database without the country column: PostgREST passes Postgres' undefined_column on
      if (table === "credits_ledger" && this.noCountryColumn && params.some(([k, v]) => k === "country" || (k === "select" && /\bcountry\b/.test(v))))
        return ok({ code: "42703", message: "column credits_ledger.country does not exist" }, 400);
      // the same for the box rule's columns (a database whose schema.sql run is older than the box rule)
      if (this.noBoxRule && params.some(([k, v]) => (k === "select" && ((table === "jobs" && /(^|,)(unit|quote|pages_read|boxes)(,|$)/.test(v))
        || (table === "credits_ledger" && /(^|,)free(,|$)/.test(v)))) || (table === "jobs" && k === "unit")))
        return ok({ code: "42703", message: "column does not exist" }, 400);
      if ((this.noFreeMonth || this.noBoxRule) && table === "jobs" && params.some(([k]) => k === "free_since"))
        return ok({ code: "42703", message: "column jobs.free_since does not exist" }, 400);
      if (this.noFreeGuard && table === "profiles" && params.some(([k, v]) => k === "select" && /free_/.test(v)))
        return ok({ code: "42703", message: "column profiles.free_state does not exist" }, 400);
      if (this.noRefundRules && table === "profiles" && params.some(([k, v]) => k === "select" && /\brefund_block_until\b/.test(v)))
        return ok({ code: "42703", message: "column profiles.refund_block_until does not exist" }, 400);
      if (this.noNotice && table === "profiles" && params.some(([k, v]) => k === "select" && /\back_at\b/.test(v)))
        return ok({ code: "42703", message: "column profiles.ack_at does not exist" }, 400);
      if (this.failGet && this.failGet(table, u.search)) return ok({ code: "XX000", message: "made-up failure" }, 500);
      return ok(this._filter(this._rows(table), params).map((r) => ({ ...r })));
    }
    if (method === "POST") {
      const body = JSON.parse(init.body);
      const rows = Array.isArray(body) ? body : [body];
      const out = [];
      for (const r0 of rows) {
        const r = { created_at: new Date(this.now ? this.now() : Date.now()).toISOString(), ...r0 };
        const uk = UNIQUE[table] || [];
        if (table === "pay_refs" && !PAY_REF_OK(r)) return ok({ code: "23514", message: "check constraint" }, 400);
        if (table === "credits_ledger" && "country" in r) {
          // a database whose schema.sql run is older than the country column (2026-12-10): PostgREST's answer
          if (this.noCountryColumn) return ok({ code: "PGRST204", message: "Could not find the 'country' column of 'credits_ledger' in the schema cache" }, 400);
          if (r.country !== null && !/^[A-Z]{2}$/.test(String(r.country))) return ok({ code: "23514", message: "check constraint" }, 400);
        }
        if (table === "credits_ledger" && !this.noAgreed && !ledgerRowOk(r)) return ok({ code: "23514", message: "check constraint" }, 400);
        const clash = uk.length && this.tables[table].find((x) => uk.every((k) => String(x[k]) === String(r[k])));
        if (clash) {
          if (prefer.includes("ignore-duplicates")) continue;
          return ok({ message: "duplicate key" }, 409);
        }
        if (table === "credits_ledger") r.id = ++this.seq;
        this.tables[table].push(r);
        out.push({ ...r });
      }
      return prefer.includes("return=representation") ? ok(out, 201) : ok(undefined, 201);
    }
    if (method === "PATCH") {
      const body = JSON.parse(init.body);
      const hit = this._filter(this.tables[table], params);
      for (const r of hit) Object.assign(r, body);
      return prefer.includes("return=representation") ? ok(hit.map((r) => ({ ...r }))) : ok(undefined, 204);
    }
    if (method === "DELETE") {   // as PostgREST: the rows the filters match (a test may make it fail: failDelete)
      if (this.failDelete && this.failDelete(table)) return ok({ code: "XX000", message: "made-up failure" }, 500);
      const hit = this._filter(this._rows(table), params);
      this.tables[table] = this.tables[table].filter((r) => !hit.includes(r));
      return prefer.includes("return=representation") ? ok(hit.map((r) => ({ ...r }))) : ok(undefined, 204);
    }
    return ok({ message: "not in the fake" }, 400);
  }

  /**
   * Auth admin API: DELETE /auth/v1/admin/users/<id>. As schema.sql: refused (500) while credits_ledger or jobs hold a
   * row of the user (on delete restrict); profiles and retention.pending go with it (cascade), and the pending row's
   * trigger writes the done day into the deletion row.
   */
  async handleAdmin(url, init) {
    const u = new URL(url);
    const m = /^\/auth\/v1\/admin\/users\/([^/]+)$/.exec(u.pathname);
    const method = (init && init.method) || "GET";
    this.calls.push({ method, table: "auth.users", query: u.pathname });
    if (!m || method !== "DELETE") return new Response(JSON.stringify({ msg: "not in the fake" }), { status: 400 });
    const id = decodeURIComponent(m[1]);
    if (this.failAdmin && this.failAdmin(id)) return new Response(JSON.stringify({ msg: "made-up failure" }), { status: 500 });
    if ((this.deletedUsers || []).includes(id)) return new Response(JSON.stringify({ code: "user_not_found", msg: "User not found" }), { status: 404 });
    if (this.tables.credits_ledger.some((r) => r.user_id === id) || this.tables.jobs.some((r) => r.user_id === id))
      return new Response(JSON.stringify({ code: "unexpected_failure", msg: "Database error deleting user" }), { status: 500 });
    if (!(this.deletedUsers || []).includes(id)) this.deletedUsers = [...(this.deletedUsers || []), id];
    if (this.tables.profiles.some((r) => r.id === id)) this._profileGone(id);
    this.tables.profiles = this.tables.profiles.filter((r) => r.id !== id);
    this.tables.pay_refs = this.tables.pay_refs.filter((r) => r.user_id !== id);   // on delete cascade
    this.closed.add(id);
    for (const p of this.tables["retention.pending"].filter((r) => r.user_id === id)) {
      for (const r of this.tables["retention.records"])
        if (r.retention_id === p.retention_id && r.kind === "deletion") r.note = r.note.replace("pending", `done ${this._today()}`);
    }
    this.tables["retention.pending"] = this.tables["retention.pending"].filter((r) => r.user_id !== id);
    // Supabase Auth: sessions and refresh tokens go with the user (cascade); the delete writes an audit row of its own
    // (the service key as actor, the user as the target in traits), which nothing links to the user
    this.tables["auth.sessions"] = this.tables["auth.sessions"].filter((r) => r.user_id !== id);
    this.tables["auth.refresh_tokens"] = this.tables["auth.refresh_tokens"].filter((r) => r.user_id !== id);
    this._auditRow({ actor_id: NIL_ID, actor_username: "service_role", action: "user_deleted", traits: { user_id: id } }, "");
    if (this.onDeleteUser) this.onDeleteUser(id);
    return new Response("{}", { status: 200 });
  }

  _today() {
    return this._nowIso().slice(0, 10);
  }

  // ------------------------------------------------ Supabase Auth's own rows (schema.sql purge_auth_traces / _orphans)
  _auditRow(payload, ip) {
    this.tables["auth.audit_log_entries"].push({ id: `audit-${++this.seq}`, payload, ip_address: ip, created_at: this._nowIso() });
  }

  /** What a sign-in and a token refresh leave in the auth schema (a test's stand-in for Supabase Auth). */
  signInTrace(user, email, ip = "198.51.100.20") {
    const sid = `session-${++this.seq}`;
    this.tables["auth.sessions"].push({ id: sid, user_id: user, ip, user_agent: "made-up browser" });
    this.tables["auth.refresh_tokens"].push({ id: ++this.seq, token: `tok-${this.seq}`, user_id: user, session_id: sid });
    this._auditRow({ actor_id: user, actor_username: email, actor_name: "", action: "login", traits: { provider: "email" } }, ip);
    this._auditRow({ actor_id: user, actor_username: email, action: "token_refreshed" }, ip);
  }

  /** schema.sql purge_auth_traces. this.authBlocked(table) = the table is missing or not ours to delete from: -1. */
  _purgeAuthTraces({ p_user: user }) {
    if (!user) return { ok: false, reason: "user" };
    const id = String(user);
    const isObj = (o) => !!o && typeof o === "object" && !Array.isArray(o);
    const hasId = (o) => isObj(o) && Object.values(o).some((v) => v !== null && typeof v !== "object" && String(v) === id);
    const names = (p) => isObj(p) && (String(p.actor_id) === id || hasId(p) || hasId(p.traits) || hasId(p.metadata));
    const drop = (t, hit) => {
      if (this.authBlocked && this.authBlocked(t)) return -1;
      const n0 = this.tables[t].length;
      this.tables[t] = this.tables[t].filter((r) => !hit(r));
      return n0 - this.tables[t].length;
    };
    return { ok: true, audit: drop("auth.audit_log_entries", (r) => names(r.payload)),
      sessions: drop("auth.sessions", (r) => String(r.user_id) === id),
      refresh_tokens: drop("auth.refresh_tokens", (r) => String(r.user_id) === id) };
  }

  /** schema.sql purge_auth_orphans: audit rows naming (actor_id, user_id, traits.user_id) a user id no longer there. */
  _purgeAuthOrphans() {
    const t = "auth.audit_log_entries";
    if (this.authBlocked && this.authBlocked(t)) return { ok: true, audit: -1 };
    const gone = (v) => typeof v === "string" && UUID_RE.test(v) && v !== NIL_ID && (this.deletedUsers || []).includes(v.toLowerCase());
    const n0 = this.tables[t].length;
    this.tables[t] = this.tables[t].filter((r) => {
      const p = r.payload && typeof r.payload === "object" ? r.payload : {};
      return !(gone(p.actor_id) || gone(p.user_id) || gone(p.traits && typeof p.traits === "object" ? p.traits.user_id : undefined));
    });
    return { ok: true, audit: n0 - this.tables[t].length };
  }

  // ------------------------------------------------ schema.sql "paid credits: lots, refunds, expiry", the same rules in JS
  _nowMs() {
    return this.now ? this.now() : Date.now();
  }

  /**
   * schema.sql lot_row_closes: every lot row closes its lot but a chargeback given back (its chargeback_back row), that
   * row, a dispute_end row and a late_back row.
   */
  _closes(r) {
    const why = String(r.reason || "");
    if (/^(chargeback_back|dispute_end|late_back):/.test(why)) return false;
    return !(why.startsWith("chargeback:") && this.tables.credits_ledger.some((b) => b.ref === `chargeback_back:${r.ref}`));
  }

  /** schema.sql paid_lots: one entry per purchase, oldest first, with its unused credits (free first, then oldest lot). */
  _paidLots(user, held = 0) {
    const rows = this.tables.credits_ledger.filter((r) => r.user_id === user);
    let spent = -rows.filter((r) => SPENT.includes(r.reason)).reduce((s, r) => s + r.delta, 0) - (Number(held) || 0);
    let free = rows.filter((r) => r.lot == null && !r.reason.startsWith("purchase:") && !SPENT.includes(r.reason))
      .reduce((s, r) => s + r.delta, 0);
    if (free < 0) {
      spent -= free;
      free = 0;
    }
    spent = Math.max(spent, 0);
    const buys = rows.filter((r) => r.reason.startsWith("purchase:"))
      .sort((a, b) => (String(a.created_at) < String(b.created_at) ? -1 : String(a.created_at) > String(b.created_at) ? 1 : a.id - b.id));
    const lotRows = (ref) => rows.filter((l) => l.lot != null && l.lot === ref && this._closes(l));
    let fixed = 0;
    const back = this._closedLots(user, Number(held || 0) > 0);   // (came back to a closed one since: free credits, not another one's)
    for (const p of buys) {
      if (lotRows(p.ref).length) fixed += Math.max(p.delta - Math.max(this._tookOf(user, p.ref), back[p.ref] ?? 0), 0);
    }
    let left = Math.max(spent - free - fixed, 0), past = 0;
    // (what the open ones have lost at least: with less they would show more than the balance)
    let must = Math.max(spent - free - buys.filter((p) => lotRows(p.ref).length).reduce((n, p) => n + p.delta - this._tookOf(user, p.ref), 0), 0);
    return buys.map((p) => {
      const lr = lotRows(p.ref);
      const state = lr.some((l) => l.reason.startsWith("chargeback:")) ? "chargeback"
        : lr.some((l) => l.reason.startsWith("lapse:")) ? "lapsed" : lr.length ? "refunded" : null;
      let take = p.delta;
      if (state === null) {
        const before = back[`+${p.ref}`] ?? 0;   // spent before this one was bought, above all there was then: no purchase's
        if (before > past) {
          left = Math.max(left - (before - past), must);
          past = before;
        }
        take = Math.min(p.delta, left);
        left -= take;
        must = Math.max(must - take, 0);
      }
      return { lot_ref: p.ref, lot_provider: p.reason.split(":")[1] ?? "", lot_order: p.ref.replace(/^[a-z]+:/, ""),
        lot_bought: p.created_at, lot_credits: p.delta, lot_price: p.amount_minor ?? null, lot_currency: p.currency ?? null,
        lot_unused: p.delta - take, lot_state: state, lot_country: p.country ?? null };
    });
  }

  /** what the rows naming a purchase took of its credits (less what they gave back) */
  _tookOf(user, ref) {
    return 0 - this.tables.credits_ledger.filter((l) => l.user_id === user && l.lot === ref).reduce((s, l) => s + l.delta, 0);
  }

  /**
   * schema.sql closed_lots: {purchase ref: its unused credits if it were open still, from what was spent before it closed;
   * "@<purchase ref>": what the holds made before the last row that closes it have spent by now; "+<purchase ref>": of one
   * bought (or won back) after another was closed, the most that had been spent above all there was, whenever credits came in}
   */
  _closedLots(user, rest = false) {
    // (id = the place in the table: the order of writing, as a real database numbers its rows; a test's own rows bring any id)
    const rows = this.tables.credits_ledger.map((r, i) => ({ ...r, id: i })).filter((r) => r.user_id === user);
    const buys = rows.filter((r) => r.reason.startsWith("purchase:"));
    if (!rows.some((r) => r.lot != null && this._closes(r))) return {};
    const spending = rows.filter((r) => SPENT.includes(r.reason));
    const idOf = (ref, other) => (spending.find((h) => h.ref === ref) || { id: other }).id;
    const jobs = [...new Set(spending.map((r) => r.job_id ?? null))].map((job) => {
      let total = 0;
      return { job, rows: spending.filter((r) => (r.job_id ?? null) === job).map((r) => ({ delta: r.delta, id: r.id, total: (total -= r.delta),
        back: String(r.ref).startsWith("back:"), first: String(r.ref).startsWith("release:") ? idOf(`hold${r.ref.slice(7)}`, r.id) : r.id })) };
    });
    const heldAt = (job, id) => {
      const j = rest && this.tables.jobs.find((o) => o.user_id === user && o.id === job && o.status === "held");
      return j && idOf(`hold:${user}:${job}:${j.holds}`, Infinity) < id ? Number(j.paid_held || 0) : 0;
    };
    const used = new Map(), by = new Map(), last = {};
    let past = 0;
    for (const row of rows) {
      const r = row.reason.startsWith("purchase:") ? { ...row, lot: row.ref } : row;
      const gift = r.lot == null && r.delta > 0 && !SPENT.includes(r.reason);
      const comes = gift || r !== row || r.reason.startsWith("chargeback_back:");   // credits come in: free ones, a purchase, one won
      if ((r.lot == null && !gift) || /^(dispute_end|late_back):/.test(r.reason) || (comes && !used.size)) continue;
      const buy = buys.find((p) => p.ref === r.lot);
      if (!buy && !gift) continue;
      if (r.reason.startsWith("chargeback_back:") && by.get(r.lot) > 1) {
        by.set(r.lot, by.get(r.lot) - 1);
        continue;
      }
      const spent = jobs.reduce((s, j) => s + Math.min(0 - j.rows.filter((x) => x.first < r.id).reduce((t, x) => t + x.delta, 0) - heldAt(j.job, r.id),
        ...j.rows.filter((x) => x.back && x.id > r.id).map((x) => x.total)), 0);
      if (!comes && this._closes(r)) last[`@${r.lot}`] = spent;
      if (!comes && used.has(r.lot)) {
        by.set(r.lot, by.get(r.lot) + 1);
        continue;
      }
      const free = rows.filter((l) => l.id < r.id && l.lot == null && !l.reason.startsWith("purchase:") && !SPENT.includes(l.reason))
        .reduce((s, l) => s + l.delta, 0);
      const older = (p) => (p.created_at === buy.created_at ? p.id < buy.id : String(p.created_at) < String(buy.created_at));
      // (what the closed ones had left then: "+" is never more; what one took from credits given later has paid for some of it)
      const loose = buys.filter((p) => used.has(p.ref)).reduce((n, p) => n + Math.max(p.delta - used.get(p.ref)
        + rows.filter((l) => l.lot === p.ref && l.id < r.id).reduce((t, l) => t + l.delta, 0), 0), 0);
      past = Math.min(past, loose);
      const others = buys.filter((p) => (comes || p !== buy) && p.id < r.id)
        .reduce((s, p) => s + (used.has(p.ref) ? used.get(p.ref) : comes || older(p) ? p.delta : 0), comes ? 0 : Math.min(last[`+${r.lot}`] ?? 0, loose));
      if (comes) {
        past = Math.max(past, spent - free - others);   // (stays so for all that comes later)
        if (buy) last[`+${r.lot}`] = past;
        used.delete(r.lot);   // (won: open again)
        by.delete(r.lot);
        continue;
      }
      used.set(r.lot, Math.min(Math.max(spent - free - others, 0), buy.delta));
      by.set(r.lot, 1);
    }
    return { ...last, ...Object.fromEntries(buys.filter((p) => used.has(p.ref)).map((p) => [p.ref, p.delta - used.get(p.ref)])) };
  }

  /** schema.sql lot_refunded: the credits the purchase's refunds paid back by their money; null: not known */
  _lotRefunded(user, ref) {
    const p = this.tables.credits_ledger.find((r) => r.user_id === user && r.ref === ref && r.reason.startsWith("purchase:"));
    const pfx = `refund:${ref}:`;
    const rs = this.tables.credits_ledger.filter((r) => r.user_id === user && r.reason.startsWith("refund:") && r.ref.startsWith(pfx)
      && !r.ref.slice(pfx.length).includes(":"));
    if (!rs.length) return 0;
    if (!(p.amount_minor > 0) || !rs.every((r) => r.amount_minor != null && (r.currency ?? null) === (p.currency ?? null))) return null;
    return Math.min(Number(BigInt(p.delta) * BigInt(rs.reduce((s, r) => s + Number(r.amount_minor), 0)) / BigInt(p.amount_minor)), p.delta);
  }

  /** schema.sql given_back: what came back to a closed purchase and no row took, and the credits beside the open purchases */
  _givenBack(user, ref) {
    const open = this._paidLots(user, 0).reduce((s, l) => s + l.lot_unused, 0);
    const all = this.tables.credits_ledger.filter((r) => r.user_id === user).reduce((s, r) => s + r.delta, 0);
    return { back: Math.max((this._closedLots(user)[ref] ?? 0) - this._tookOf(user, ref), 0), free: Math.max(all - open, 0) };
  }

  /** what a chargeback's row takes: the unused credits; of a purchase closed before, what came back since and is there */
  _chargeTakes(user, l) {
    if (l.lot_state === null) return Math.max(l.lot_unused, 0);
    const g = this._givenBack(user, l.lot_ref);
    return Math.min(g.back, g.free);
  }

  /** schema.sql late_back: what came back to purchases closed before it is taken along, or stays with the account */
  _lateBack(user, before, most, ref, rest = false) {
    if (!before || !Object.keys(before).length || !(most > 0)) return;
    const after = this._closedLots(user, rest);
    const L = this.tables.credits_ledger;
    const buys = L.filter((r) => r.user_id === user && r.ref in before && r.ref in after)
      .sort((a, b) => (String(a.created_at) < String(b.created_at) ? -1 : String(a.created_at) > String(b.created_at) ? 1 : a.id - b.id));
    // step 2: what an earlier closing row could not take (another project held or had used it), from a hold made before that row
    for (const [step, p] of [...buys.map((b) => [1, b]), ...(rest ? [] : buys.map((b) => [2, b]))]) {
      const took = this._tookOf(user, p.ref);
      let n = Math.min(after[p.ref] - before[p.ref], most, p.delta - took);
      if (step === 2) {
        n = Math.min((before[`@${p.ref}`] ?? 0) - (after[`@${p.ref}`] ?? 0), most);
        const g = n > 0 ? this._givenBack(user, p.ref) : null;
        if (g) n = Math.min(n, g.back, g.free);
      }
      if (!(n > 0)) continue;
      const closing = L.filter((l) => l.user_id === user && l.lot === p.ref && this._closes(l)).map((l) => l.reason);
      const is = (re) => closing.some((why) => re.test(why));
      const prov = p.reason.split(":")[1] ?? "";
      const strike = this.tables.used_refunds.find((u) => u.lot === p.ref);
      const back = is(/^refund(_owed)?:/) ? Math.min(n, Math.max((this._lotRefunded(user, p.ref) ?? 0) - took, strike ? strike.credits : 0, 0)) : 0;
      if (step === 2 && !is(/^(chargeback|lapse):/)) n = back;   // (the rest was the account's already)
      most -= n;
      const held = step === 2 ? ":held" : "";
      if (back > 0) {
        this._ledgerAdd(user, 0 - back, `late_back:${prov}:refund`, null, `late:${p.ref}:refund:${ref}${held}`, { lot: p.ref });
        if (strike) this._lessUsedRefund(user, strike, p, back);
      }
      if (n > back && is(/^(chargeback|lapse):/)) {
        const why = is(/^chargeback:/) ? "dispute" : "lapse";
        this._ledgerAdd(user, back - n, `late_back:${prov}:${why}`, null, `late:${p.ref}:${why}:${ref}${held}`, { lot: p.ref });
      }
    }
  }

  /** late_back's part on used_refunds: `n` of the used credits refunded are used no more */
  _lessUsedRefund(user, strike, buy, n) {
    if (strike.credits > n) {
      strike.credits -= n;
      if (strike.amount_minor != null) strike.amount_minor = Number(BigInt(buy.amount_minor) * BigInt(strike.credits) / BigInt(buy.delta));
      return;
    }
    this.tables.used_refunds = this.tables.used_refunds.filter((u) => u !== strike);
    const prof = this.tables.profiles.find((r) => r.id === user) || {};
    const mine = this.tables.used_refunds.filter((u) => u.user_id === user || (prof.free_mail_hash != null && u.mail_hash === prof.free_mail_hash));
    for (const u of mine.filter((x) => x.block_until != null)) {
      const from = new Date(addMonthsMs(Date.parse(u.created_at), -12)).toISOString();
      if (mine.filter((o) => String(o.created_at) <= String(u.created_at) && String(o.created_at) > from).length < 2) u.block_until = null;
    }
    if (prof.refund_block_until) prof.refund_block_until = mine.map((u) => u.block_until).filter(Boolean).sort().at(-1) ?? null;
  }

  /**
   * schema.sql lot_answer: 100 % within 14 days, 90 % to 120 days (a Korean lot: to its lapse; anyAge: the operator's
   * closure for a breach), then 0 (past_12_months).
   */
  _lotAnswer(l, jp = false, full = false, anyAge = false) {
    const bought = Date.parse(l.lot_bought);
    const now = this._nowMs();
    const pct = full || bought >= now - 14 * DAY_MS ? 100
      : bought >= now - 120 * DAY_MS || lotIsKr(l.lot_country, l.lot_currency) || anyAge ? 90 : 0;
    const isJp = !!jp && lotIsJp(l.lot_country, l.lot_currency) && !full;
    // less the refunds the reseller paid while the credits stayed (ref "refund:<lot>:<id>"); another currency or no
    // amount among them: no amount
    const buyer = this.tables.credits_ledger.find((r) => r.ref === l.lot_ref && r.reason.startsWith("purchase:"));
    const pfx = `refund:${l.lot_ref}:`;
    const back = buyer ? this.tables.credits_ledger.filter((r) => r.user_id === buyer.user_id && r.reason.startsWith("refund:")
      && r.ref.startsWith(pfx) && !r.ref.slice(pfx.length).includes(":")) : [];
    const cur = l.lot_currency ?? null;
    const odd = back.some((r) => r.amount_minor == null || (r.currency ?? null) !== cur);
    const paid = back.reduce((s, r) => s + (cur !== null && r.currency === cur ? Number(r.amount_minor) : 0), 0);
    const amount = l.lot_price == null || !(l.lot_credits > 0) || odd ? null
      : Math.max(Number(BigInt(Math.max(l.lot_unused, 0)) * BigInt(l.lot_price) * BigInt(pct) / (BigInt(l.lot_credits) * 100n)) - paid, 0);
    const day = kstDay(l.lot_bought);
    return { lot: l.lot_ref, order: l.lot_order, provider: l.lot_provider, day, credits: l.lot_credits, unused: l.lot_unused,
      amount_minor: isJp || pct === 0 ? 0 : amount, currency: l.lot_currency, percent: isJp ? 0 : pct,
      code: isJp ? "jp_restricted" : pct === 0 ? "past_12_months" : amount === null ? "price_unknown" : full ? "full"
        : pct === 100 ? "full_within_14_days" : "fee",
      expires: kstDay(plusYears(l.lot_bought, 5)) };
  }

  /** schema.sql credit_lots. */
  _creditLots({ p_user: user, p_jp: jp = false, p_held: held = 0 }) {
    const bal = this.balance(user) + (Number(held) || 0);
    const today = kstDay(this._nowIso());
    let paid = 0;
    const lots = [];
    const expiring = [];
    for (const l of this._paidLots(user, held).filter((x) => x.lot_unused > 0)) {
      paid += l.lot_unused;
      lots.push(this._lotAnswer(l, jp));
      const until = kstDay(plusYears(l.lot_bought, 5));
      const days = dayDiff(until, today);
      if (days <= 30) expiring.push({ credits: l.lot_unused, on: until, days: Math.max(days, 0) });
    }
    paid = Math.min(paid, Math.max(bal, 0));
    return { ok: true, balance: bal, paid, free: Math.max(bal - paid, 0), lots, expiring, ...(this.noRefundRules ? {} : { block: this._payBlock({ p_user: user }) }) };
  }

  _profileFor(user) {
    if (!this.tables.profiles.some((p) => p.id === user)) this.tables.profiles.push({ id: user, plan: "free", created_at: this._nowIso() });
  }

  /** schema.sql request_refund. */
  _requestRefund({ p_user: user, p_orders: orders, p_jp: jp = false, p_reseller: reseller = false, p_most: most = null }) {
    // every user has a profiles row until retire_account or the Auth delete removes it (here: made when first asked
    // for): the reseller's take answers a closed account 'gone' and never makes it again
    if (reseller && (this.closed.has(user) || (this.deletedUsers || []).includes(user))) return { ok: false, reason: "gone" };
    this._profileFor(user);
    if (this.tables.jobs.some((j) => j.user_id === user && j.status === "held" && Number(j.paid_held || 0) > 0))
      return { ok: false, reason: "busy" };
    if (most !== null && this._paidLots(user, 0).some((x) => (orders || []).includes(x.lot_order) && x.lot_unused > most))
      return { ok: false, reason: "changed" };
    const done = [];
    const skipped = [];
    let taken = 0;
    for (const order of orders || []) {
      const l = this._paidLots(user, 0).find((x) => x.lot_order === order);
      if (!l) { skipped.push({ order, code: "not_found" }); continue; }
      if (l.lot_unused <= 0) { skipped.push({ order, code: "nothing_unused" }); continue; }
      const a = this._lotAnswer(l, jp);
      if (a.code === "jp_restricted" || (a.code === "past_12_months" && !reseller)) { skipped.push({ order, code: a.code }); continue; }
      this._ledgerAdd(user, -l.lot_unused, `refund_owed:${l.lot_provider}:request`, null, `owed:${l.lot_ref}`,
        { lot: l.lot_ref, amount_minor: a.amount_minor, currency: l.lot_currency });
      taken += l.lot_unused;
      done.push(a);
    }
    return { ok: true, refunded: done, skipped, credits_taken: taken };
  }

  /** schema.sql refund_part (one call = one transaction under the account's lock: no await inside). */
  _refundPart({ p_user: user, p_provider: provider, p_lot: lot, p_ref: ref, p_amount: amount, p_currency: currency,
    p_on_lot: onLot = false, p_cumulative: soFar = false, p_paid: paid = 0, p_closed: closed = false, p_took: took = null, p_slack: slack = 0 }) {
    const L = this.tables.credits_ledger;
    const buy = L.find((r) => r.user_id === user && r.ref === lot && r.reason.startsWith("purchase:"));
    if (!buy) return { state: "gone" };
    if (!onLot && L.some((r) => r.lot === lot && this._closes(r) && !this._openDispute(r))) return { state: "closed" };
    if (onLot && this._paidLots(user, 0).some((l) => l.lot_ref === lot && l.lot_state === null && (l.lot_unused > 0 || closed))) return { state: "open" };
    if (took !== null) {
      if (this.tables.jobs.some((j) => j.user_id === user && j.status === "held" && Number(j.paid_held || 0) > 0)) return { state: "busy" };
      if (took !== this._disputesTook(lot)) return { state: "open" };
    }
    const pre = `refund:${lot}:`, keyOf = (r) => r.slice(pre.length), num = (k) => (/^[0-9]{1,18}$/.test(k) ? Number(k) : null);
    const mine = soFar ? L.filter((r) => r.user_id === user && r.reason.startsWith("refund:") && r.ref.startsWith(pre)
      && !keyOf(r.ref).includes(":")) : [];
    const sum = (rs) => rs.reduce((s, r) => s + (currency !== null && r.currency === currency ? Number(r.amount_minor ?? 0) : 0), 0);
    if (num(keyOf(ref)) !== null && mine.some((r) => num(keyOf(r.ref)) > num(keyOf(ref)))) return { state: "old" };
    if (L.some((r) => r.ref === ref)) return { state: "in" };
    const part = soFar && amount !== null ? Math.max(amount - sum(mine), 0) : amount;
    const isVoid = onLot && L.some((r) => r.user_id === user && r.lot === lot && this._closes(r) && /^(chargeback|lapse):/.test(r.reason));
    let over = onLot ? Math.max(Math.min(paid, buy.delta) - this._tookOf(user, lot), 0) : 0, more = 0;
    const ours = over > 0 && over <= slack;
    if (over > 0) {
      const g = this._givenBack(user, lot);
      more = Math.min(over, g.back, g.free);
      if (more < Math.min(over, g.back) && this.tables.jobs.some((j) => j.user_id === user && j.status === "held" && Number(j.paid_held || 0) > 0))
        return { state: "busy" };
    }
    this._ledgerAdd(user, 0, `refund:${provider}`, null, ref, { lot: onLot ? lot : null, amount_minor: part, currency });
    if (more > 0) this._ledgerAdd(user, 0 - more, `late_back:${provider}:refund`, null, `late:${lot}:refund:${keyOf(ref)}`, { lot });
    over = isVoid ? 0 : over - more;
    const c = over > 0 && !ours ? this._recordUsedRefund({ p_user: user, p_lot: lot, p_credits: over, p_currency: buy.amount_minor != null ? buy.currency : null,
      p_amount: buy.amount_minor != null && buy.delta > 0 ? Number(BigInt(buy.amount_minor) * BigInt(over) / BigInt(buy.delta)) : null }) : null;
    return { state: "written", ...(soFar ? { since: sum(mine.filter((r) => r.lot === lot)) + (onLot ? part ?? 0 : 0) } : {}),
      ...((onLot && paid > 0) || isVoid ? { void: isVoid, over, slack: over > 0 && ours } : {}), ...(c ? { counted: c.recorded, count: c.count } : {}) };
  }

  /** schema.sql retire_account, the same rules in JS (one call = one transaction: no await inside). */
  _retireAccount({ p_user: user, p_refund: refund = false, p_dry: dry = false, p_jp: jp = false }) {
    if ((this.deletedUsers || []).includes(user)) return { ok: true, gone: true };
    const today = this._today();
    const keep = addYears(today, 5);
    const rec = this.tables["retention.records"];
    const pend = this.tables["retention.pending"].find((p) => p.user_id === user);
    let rid = pend ? pend.retention_id : null;
    const heldNow = this.tables.jobs.filter((j) => j.user_id === user && j.status === "held").reduce((s, j) => s + Number(j.paid_held || 0), 0);
    if (!dry && heldNow > 0) this._lateBack(user, this._closedLots(user), heldNow, "closing", true);
    const ledger = this.tables.credits_ledger.filter((r) => r.user_id === user);
    const nBuy = ledger.filter((r) => r.reason.startsWith("purchase:")).length;
    const nRefund = ledger.filter((r) => /^(refund|chargeback|chargeback_back):/.test(r.reason)).length;
    const jobs = this.tables.jobs.filter((j) => j.user_id === user);
    const held = jobs.filter((j) => j.status === "held").reduce((s, j) => s + Number(j.paid_held || 0), 0);
    const used = jobs.filter((j) => Number(j.paid_used || 0) > 0 || j.ours_fail2_at != null);
    const info = this._creditLots({ p_user: user, p_jp: jp, p_held: held });
    const old = rid ? rec.find((r) => r.retention_id === rid && r.kind === "closing") : null;
    const ex = (k) => (rid ? rec.filter((r) => r.retention_id === rid && r.kind === k).length : 0);
    const left = (old ? old.credits : 0) + info.paid;
    const closing = !!old || nBuy + nRefund + used.length > 0 || left !== 0;
    const out = { ok: true, dry, paid: left, free: info.free, lots: info.lots,
      kept: { purchase: ex("purchase") + nBuy, refund: ex("refund") + nRefund, usage: ex("usage") + used.length, closing: closing ? 1 : 0, deletion: 1 } };
    if (dry) return out;
    this._profileFor(user);
    const row = (o) => Object.fromEntries(RETAINED_COLUMNS.map((c) => [c, c === "id" ? crypto.randomUUID() : (o[c] ?? null)]));
    if (!rid) {
      rid = crypto.randomUUID();
      this.tables["retention.pending"].push({ user_id: user, retention_id: rid });
      rec.push(row({ retention_id: rid, kind: "deletion", record_date: today, note: DELETED_NOTE, delete_after: keep }));
    }
    let open = 0;   // unused paid credits of this call's lots that are owed / claimable (or Japan-held)
    for (const l of this._paidLots(user, held)) {
      const day = dayOf(l.lot_bought);
      const lr = ledger.filter((o) => o.lot != null && o.lot === l.lot_ref && this._closes(o));
      let unused = l.lot_unused;
      let amount = null;
      let note = null;
      const claim = lotIsKr(l.lot_country, l.lot_currency) ? plusYears(l.lot_bought, 5)
        : new Date(Date.parse(l.lot_bought) + 120 * DAY_MS).toISOString();
      // a lot voided by open disputes only: what they took counts as unused, kept as 'void dispute; was …'
      const isDispute = (o) => /^chargeback:[a-z]+:dispute$/.test(o.reason);
      const openDsp = (o) => isDispute(o) && !ledger.some((e) => e.ref === `dispute_end:${o.ref}`);
      // the refund asked for (or paid) under open disputes only: its owed row says what it is, kept the same way
      const heldBy = l.lot_state === "chargeback" && lr.some((o) => o.reason.startsWith("refund_owed:"))
        && lr.every((o) => openDsp(o) || /^refund(_owed)?:/.test(o.reason));
      const dsp = l.lot_state === "chargeback" && lr.every(openDsp)
        ? Math.max(this._disputesTook(l.lot_ref), 0) : 0;
      if (l.lot_unused > 0 || dsp > 0) {
        unused = Math.max(l.lot_unused, dsp);
        const a = this._lotAnswer({ ...l, lot_unused: unused }, jp);
        amount = a.amount_minor;
        note = a.code === "jp_restricted" ? "jp_restricted" : a.code === "past_12_months" ? "forfeited"
          : refund ? `owed ${today}` : `claimable until ${kstDay(claim)}`;
        if (dsp > 0) {
          note = `void dispute; was ${note}; amount ${amount ?? "-"}`;
          amount = 0;
        } else if (note !== "forfeited") open += l.lot_unused;
      } else if (l.lot_state === "refunded" || heldBy) {
        const o = lr.find((x) => x.reason.startsWith("refund_owed:"));
        [unused, amount, note] = o ? [-o.delta, o.amount_minor ?? null, `owed ${dayOf(o.created_at)}`] : [null, null, null];
        const p = lr.find((x) => x.reason.startsWith("refund:"));
        if (p) note = `paid ${dayOf(p.created_at)}`;
        if (heldBy) [note, amount] = [`void dispute; was ${note}; amount ${amount ?? "-"}`, 0];
      } else if (l.lot_state === "chargeback") {
        unused = 0;
        amount = 0;
        const c = lr.find((x) => x.reason.startsWith("chargeback:"));
        note = `void ${(c && c.reason.split(":")[2]) || "chargeback"}`;
      } else if (l.lot_state === "lapsed") {
        unused = 0;
        note = "lapsed";
      }
      rec.push(row({ retention_id: rid, kind: "purchase", record_date: day,
        provider: PROVIDER_OK(l.lot_provider) ? l.lot_provider : null, provider_ref: cleanRef(l.lot_order),
        credits: l.lot_credits, note, delete_after: addYears(day, 5), unused, price_minor: l.lot_price,
        amount_minor: amount, currency: l.lot_currency, bought_at: l.lot_bought,
        claim_until: /^(void dispute; was )?claimable until /.test(note || "") ? claim : null }));
    }
    for (const l of ledger.filter((r) => /^(refund|chargeback|chargeback_back):/.test(r.reason))) {
      const day = dayOf(l.created_at);
      const prov = l.reason.split(":")[1];
      const owed = l.lot != null ? ledger.find((o) => o.lot === l.lot && o.reason.startsWith("refund_owed:")) : null;
      rec.push(row({ retention_id: rid, kind: "refund", record_date: day, provider: PROVIDER_OK(prov) ? prov : null,
        provider_ref: cleanRef(String(l.lot == null || l.ref.startsWith(`refund:${l.lot}:`) ? l.ref : l.lot).replace(/^[a-z]+:/, ""), 200),
        credits: l.reason.startsWith("refund:") && l.lot != null ? (owed ? owed.delta : null) : l.delta,
        note: l.reason.startsWith("chargeback:") ? "chargeback" : l.reason.startsWith("chargeback_back:") ? "chargeback back"
          : l.lot != null ? "paid" : null,
        delete_after: addYears(day, 5), amount_minor: l.amount_minor ?? null, currency: l.currency ?? null }));
    }
    // the disputes, so that a late event of one still finds where it stands (schema.sql retire_account)
    for (const l of ledger.filter((r) => /^chargeback:[a-z]+:dispute$/.test(r.reason) || r.reason.startsWith("dispute_early:"))) {
      const prov = l.reason.split(":")[1];
      const take = l.ref.replace(/^dispute_early:/, "");
      const orderKey = take.slice(`chargeback:${prov}:`.length);
      const re = prov === "polar" ? /^[A-Za-z0-9_.:-]{1,100}:dispute:[A-Za-z0-9_-]{1,64}$/ : /^[A-Za-z0-9_.:-]{1,100}:(chargeback|warning)$/;
      if (!PROVIDER_OK(prov) || !take.startsWith(`chargeback:${prov}:`) || !re.test(orderKey)) continue;
      const end = ledger.find((e) => e.ref === `dispute_end:${take}`);
      const won = ledger.find((e) => e.ref === `chargeback_back:${take}`);
      const day = dayOf(l.created_at);
      const note = l.reason.endsWith(":end") && l.reason.startsWith("dispute_early:") ? `dispute lost ${day}; early`
        : l.reason.startsWith("dispute_early:") ? `dispute won ${day}; early`
        : end ? `dispute lost ${dayOf(end.created_at)}` : won ? `dispute won ${dayOf(won.created_at)}` : "dispute open";
      rec.push(row({ retention_id: rid, kind: "dispute", record_date: day, provider: prov, provider_ref: orderKey, note,
        delete_after: addYears(day, 3) }));
    }
    for (const j of used) {
      const day = dayOf(j.updated_at || j.created_at);
      rec.push(row({ retention_id: rid, kind: "usage", record_date: day, pages: Number(j.pages_done || 0), credits: Number(j.paid_used || 0),
        engine: String(j.engine || "").toLowerCase().replace(/[^a-z0-9_.-]/g, "").slice(0, 40) || null, delete_after: addYears(day, 5),
        note: j.ours_fail2_at != null ? `failed on our side twice ${dayOf(j.ours_fail2_at)}` : null }));
    }
    // the mailbox hash beside each purchase (schema.sql retired_lots), for a refund of used credits after this
    const prof = this.tables.profiles.find((r) => r.id === user);
    const mail = (prof && prof.free_mail_hash) || (this.tables.free_mailboxes.find((m) => m.user_id === user) || {}).mail_hash || null;
    if (/^[0-9a-f]{64}$/.test(mail || ""))
      for (const b of ledger.filter((r) => r.reason.startsWith("purchase:") && /^[a-z]{1,20}:[A-Za-z0-9_.:-]{1,200}$/.test(r.ref)))
      if (!this.tables.retired_lots.some((x) => x.lot === b.ref)) this.tables.retired_lots.push({ lot: b.ref, mail_hash: mail, created_at: this._nowIso() });
    if (closing) {
      const note = left === 0 ? "none" : info.paid === 0 ? ((old && old.note) || "none") : open === 0 ? "forfeited"
        : refund ? "refund_owed" : "claimable";
      if (old) Object.assign(old, { credits: left, note });
      else rec.push(row({ retention_id: rid, kind: "closing", record_date: today, credits: left, note, delete_after: keep }));
    }
    this.tables.credits_ledger = this.tables.credits_ledger.filter((r) => r.user_id !== user);
    this.tables.jobs = this.tables.jobs.filter((r) => r.user_id !== user);
    if (this.tables.profiles.some((r) => r.id === user)) this._profileGone(user);
    this.tables.profiles = this.tables.profiles.filter((r) => r.id !== user);
    this.tables.pay_refs = this.tables.pay_refs.filter((r) => r.user_id !== user);
    this.closed.add(user);
    return out;
  }

  /** schema.sql kept_amount: a kept purchase's refund at pct %, less the reseller's refunds kept without a note. */
  _keptAmount(k, pct) {
    const pfx = `${k.provider}:${k.provider_ref}:`;
    const back = k.provider == null || k.provider_ref == null ? [] : this.tables["retention.records"].filter((x) => x.retention_id === k.retention_id
      && x.kind === "refund" && x.note == null && String(x.provider_ref ?? "").startsWith(pfx) && !String(x.provider_ref).slice(pfx.length).includes(":"));
    const odd = back.some((x) => x.amount_minor == null || (x.currency ?? null) !== (k.currency ?? null));
    const paid = back.reduce((s, x) => s + (k.currency != null && x.currency === k.currency ? Number(x.amount_minor) : 0), 0);
    return k.price_minor == null || !(k.credits > 0) || odd ? null
      : Math.max(Number(BigInt(Math.max(k.unused || 0, 0)) * BigInt(k.price_minor) * BigInt(pct) / (BigInt(k.credits) * 100n)) - paid, 0);
  }

  /** a kept purchase's time (schema.sql: bought_at, or the start of its record_date) */
  _keptBought(k) {
    return Date.parse(k.bought_at ?? `${k.record_date}T00:00:00.000Z`);
  }

  /** schema.sql claim_refund: up to claim_until (or the day in the note), the amount at the claim's moment. */
  _claimRefund({ p_order: order }) {
    let n = 0;
    const now = this._nowMs();
    const open = (r) => r.note === "claimable" || (/^claimable until \d{4}-\d{2}-\d{2}$/.test(r.note || "")
      && (r.claim_until != null ? now <= Date.parse(r.claim_until) : r.note.slice(16) >= this._today()));
    for (const r of this.tables["retention.records"])
      if (r.kind === "purchase" && r.provider_ref === order && open(r) && (r.unused || 0) > 0) {
        const amt = this._keptAmount(r, this._keptBought(r) >= now - 14 * DAY_MS ? 100 : 90);
        Object.assign(r, { note: `claimed ${this._today()}`, amount_minor: amt === null || r.amount_minor == null ? null : Math.min(amt, r.amount_minor) });
        n++;
      }
    return { ok: true, claimed: n };
  }

  /** schema.sql expire_lots. */
  _expireLots() {
    const today = kstDay(this._nowIso());
    const out = { ok: true, lapsed: 0, credits: 0, remind_30: 0, remind_14: 0, remind_7: 0 };
    const users = [...new Set(this.tables.credits_ledger.filter((l) => l.reason.startsWith("purchase:")).map((l) => l.user_id))];
    for (const user of users) {
      this._profileFor(user);
      for (const l of this._paidLots(user, 0).filter((x) => x.lot_unused > 0 && x.lot_state === null)) {
        const until = kstDay(plusYears(l.lot_bought, 5));
        const d = dayDiff(until, today);
        if (Date.parse(plusYears(l.lot_bought, 5)) <= this._nowMs()) {
          if (this.tables.jobs.some((j) => j.user_id === user && j.status === "held" && Number(j.paid_held || 0) > 0)) continue;
          if (!this.tables.credits_ledger.some((r) => r.ref === `lapse:${l.lot_ref}`))
            this._ledgerAdd(user, -l.lot_unused, `lapse:${l.lot_provider}`, null, `lapse:${l.lot_ref}`, { lot: l.lot_ref });
          out.lapsed++;
          out.credits += l.lot_unused;
        } else if (d === 30) out.remind_30++;
        else if (d === 14) out.remind_14++;
        else if (d === 7) out.remind_7++;
      }
    }
    return out;
  }

  /** schema.sql unused_paid_value. */
  _unusedPaidValue() {
    const value = {}, jp = {};
    let unpriced = 0;
    const users = [...new Set(this.tables.credits_ledger.filter((l) => l.reason.startsWith("purchase:")).map((l) => l.user_id))];
    for (const user of users)
      for (const l of this._paidLots(user, 0).filter((x) => x.lot_unused > 0)) {
        if (l.lot_price == null || l.lot_currency == null || !(l.lot_credits > 0)) unpriced += l.lot_unused;
        else {
          const x = Number(BigInt(l.lot_unused) * BigInt(l.lot_price) / BigInt(l.lot_credits));
          value[l.lot_currency] = (value[l.lot_currency] || 0) + x;
          if (lotIsJp(l.lot_country, l.lot_currency)) jp[l.lot_currency] = (jp[l.lot_currency] || 0) + x;
        }
      }
    return { ok: true, value, ...(this.noRefundRules ? {} : { jp }), unpriced };
  }

  /** schema.sql set_purchase_country: a purchase's billing country, once; never over one that is set. */
  _setPurchaseCountry({ p_order: order, p_country: country }) {
    if (!/^[A-Z]{2}$/.test(String(country ?? ""))) return { ok: false, reason: "bad_country" };
    const p = this.tables.credits_ledger.find((l) => l.ref.replace(/^[a-z]+:/, "") === order && l.reason.startsWith("purchase:"));
    if (!p) return { ok: false, reason: "not_found" };
    if (p.country != null) return { ok: true, set: false, country: p.country };
    p.country = country;
    return { ok: true, set: true, country };
  }

  // ---- the operator's side (schema.sql: SQL editor only)
  _ownerOf(order) {
    return this.tables.credits_ledger.find((l) => l.reason.startsWith("purchase:") && l.ref.replace(/^[a-z]+:/, "") === order) || null;
  }

  _openOwed(o) {
    return !this.tables.credits_ledger.some((x) => x.lot === o.lot && /^(refund|chargeback):/.test(x.reason) && this._closes(x));
  }

  /** schema.sql refunds_owed. */
  _refundsOwed() {
    const live = this.tables.credits_ledger.filter((o) => o.reason.startsWith("refund_owed:") && this._openOwed(o))
      .map((o) => ({ since: dayOf(o.created_at), kept_in: "account", provider: o.reason.split(":")[1], order_ref: o.lot.replace(/^[a-z]+:/, ""),
        amount_minor: o.amount_minor ?? null, currency: o.currency ?? null, credits: -o.delta, why: o.reason.split(":")[2] || "" }));
    const gone = this.tables["retention.records"].filter((r) => r.kind === "purchase" && /^(owed|claimed) /.test(r.note || ""))
      .map((r) => ({ since: (/\d{4}-\d{2}-\d{2}/.exec(r.note) || [null])[0], kept_in: "deleted", provider: r.provider, order_ref: r.provider_ref,
        amount_minor: r.amount_minor, currency: r.currency, credits: r.unused, why: r.note }));
    return [...live, ...gone].sort((a, b) => (a.since < b.since ? -1 : a.since > b.since ? 1 : 0));
  }

  /** schema.sql mark_refund_paid. */
  _markRefundPaid(order) {
    const today = this._today();
    const o = this.tables.credits_ledger.find((l) => l.reason.startsWith("refund_owed:") && l.lot.replace(/^[a-z]+:/, "") === order && this._openOwed(l));
    if (o) {
      this._ledgerAdd(o.user_id, 0, `refund:${o.reason.split(":")[1]}`, null, `refund:${o.lot}`,
        { lot: o.lot, amount_minor: o.amount_minor ?? null, currency: o.currency ?? null });
      return { ok: true, kept_in: "account" };
    }
    const rec = this.tables["retention.records"];
    const k = rec.find((x) => x.kind === "purchase" && x.provider_ref === order && /^(owed|claimed) /.test(x.note || ""));
    if (k) {
      rec.push(Object.fromEntries(RETAINED_COLUMNS.map((c) => [c, null])));
      Object.assign(rec.at(-1), { id: crypto.randomUUID(), retention_id: k.retention_id, kind: "refund", record_date: today,
        provider: k.provider, provider_ref: k.provider_ref, credits: -k.unused, note: "paid", delete_after: addYears(today, 5),
        amount_minor: k.amount_minor, currency: k.currency });
      k.note = `paid ${today}`;
      return { ok: true, kept_in: "deleted" };
    }
    return { ok: false, reason: "not_owed" };
  }

  /** schema.sql operator_refund. */
  _operatorRefund(order, why) {
    if (!["closure", "service_end", "service_failure", "closure_breach"].includes(why)) return { ok: false, reason: "why" };
    const breach = why === "closure_breach";
    // (a) and (b) count only when they happened after the purchase (the refund text, item 5)
    const outageSince = (day) => this.tables.service_outages.some((o) => o.day >= day);
    const p = this._ownerOf(order);
    if (p) {
      this._profileFor(p.user_id);
      const l = this._paidLots(p.user_id, 0).find((x) => x.lot_ref === p.ref);
      if (l && l.lot_state === null && this.tables.jobs.some((j) => j.user_id === p.user_id && j.status === "held" && Number(j.paid_held || 0) > 0))
        return { ok: false, reason: "busy" };
      if (!l || l.lot_state !== null || l.lot_unused <= 0) return { ok: false, reason: "nothing_unused" };
      if (why === "service_failure" && !this.tables.jobs.some((j) => j.user_id === p.user_id && j.ours_fail2_at != null
        && Date.parse(j.ours_fail2_at) >= Date.parse(l.lot_bought))
        && !outageSince(dayOf(l.lot_bought))) return { ok: false, reason: "not_met" };
      const a = this._lotAnswer(l, false, !breach, breach);
      this._ledgerAdd(p.user_id, -l.lot_unused, `refund_owed:${l.lot_provider}:${why}`, null, `owed:${l.lot_ref}`,
        { lot: l.lot_ref, amount_minor: a.amount_minor, currency: l.lot_currency });
      return { ok: true, kept_in: "account", credits: l.lot_unused, amount_minor: a.amount_minor, currency: l.lot_currency };
    }
    const k = this.tables["retention.records"].find((x) => x.kind === "purchase" && x.provider_ref === order && (x.unused || 0) > 0
      && !/^(paid|void|lapsed)/.test(x.note || ""));
    if (k) {
      const bought = this._keptBought(k);
      const boughtDay = dayOf(new Date(bought).toISOString());
      const twice = this.tables["retention.records"].some((u) => u.retention_id === k.retention_id && u.kind === "usage"
        && /^failed on our side twice \d{4}-\d{2}-\d{2}$/.test(u.note || "") && u.note.slice(25) >= boughtDay);
      if (why === "service_failure" && !twice && !outageSince(boughtDay)) return { ok: false, reason: "not_met" };
      const amt = this._keptAmount(k, breach && bought < this._nowMs() - 14 * DAY_MS ? 90 : 100);
      Object.assign(k, { amount_minor: amt, note: `owed ${this._today()}${breach ? " breach" : ` full ${why}`}` });
      return { ok: true, kept_in: "deleted", credits: k.unused, amount_minor: amt, currency: k.currency };
    }
    return { ok: false, reason: "not_found" };
  }

  /** schema.sql record_chargeback. */
  _recordChargeback(order, why = "chargeback") {
    if (!["chargeback", "fraud", "sandbox"].includes(why)) return { ok: false, reason: "why" };
    const p = this._ownerOf(order);
    if (p) {
      this._profileFor(p.user_id);
      const cbs = this.tables.credits_ledger.filter((r) => r.lot === p.ref && /^chargeback:/.test(r.reason));
      if (cbs.some((r) => this._closes(r))) return { ok: true, kept_in: "account" };
      const l = this._paidLots(p.user_id, 0).find((x) => x.lot_ref === p.ref);
      const ref = `chargeback:${p.ref}` + (cbs.length > 0 ? `:${cbs.length}` : "");
      if (!this.tables.credits_ledger.some((r) => r.ref === ref))
        this._ledgerAdd(p.user_id, 0 - this._chargeTakes(p.user_id, l), `chargeback:${l.lot_provider}:${why}`, null,
          ref, { lot: p.ref });
      return { ok: true, kept_in: "account" };
    }
    let n = 0;
    for (const r of this.tables["retention.records"])
      if (r.kind === "purchase" && r.provider_ref === order && !/^paid/.test(r.note || "")) {
        Object.assign(r, { note: `void ${why}`, amount_minor: 0 });
        n++;
      }
    return n > 0 ? { ok: true, kept_in: "deleted" } : { ok: false, reason: "not_found" };
  }

  /** schema.sql retained_refund: a reseller's refund of a deleted account's purchase (one call = one transaction). */
  _retainedRefund({ p_provider: provider, p_order: order, p_key: key, p_full: full, p_num: num, p_den: den, p_amount: amount,
    p_currency: currency, p_cumulative: cumulative = false }) {
    if (!PROVIDER_OK(provider) || !/^[A-Za-z0-9_.:-]{1,100}$/.test(order || "") || !/^[A-Za-z0-9_-]{1,64}$/.test(key || ""))
      return { state: "none" };
    const rec = this.tables["retention.records"];
    const k = rec.filter((x) => x.kind === "purchase" && x.provider === provider && x.provider_ref === order)
      .sort((a, b) => (a.record_date < b.record_date ? -1 : 1))[0];
    if (!k) return { state: "none" };
    const pfx = `${provider}:${order}:`;
    const ref = pfx + key;
    const mine = rec.filter((x) => x.retention_id === k.retention_id && x.kind === "refund");
    if (mine.some((x) => x.provider_ref === ref)) return { state: "in" };
    const before = mine.filter((x) => (x.note ?? "paid") === "paid" && String(x.provider_ref).startsWith(pfx)
      && !String(x.provider_ref).slice(pfx.length).includes(":"))
      .reduce((t, x) => t + (x.currency === currency ? Number(x.amount_minor || 0) : 0), 0);
    let inc, n, d;
    if (cumulative) {
      if (/^[0-9]{1,18}$/.test(key) && mine.some((x) => String(x.provider_ref).startsWith(pfx)
        && /^[0-9]{1,18}$/.test(String(x.provider_ref).slice(pfx.length)) && Number(String(x.provider_ref).slice(pfx.length)) >= Number(key)))
        return { state: "old" };
      inc = amount == null ? null : Math.max(amount - before, 0);
      n = num;
      d = den > 0 && num != null && num <= den && !(currency != null && currency === k.currency && k.price_minor != null && den > k.price_minor) ? den
        : k.price_minor > 0 && num > 0 && amount > 0 && currency != null && currency === k.currency
          ? Number((BigInt(k.price_minor) * BigInt(num) + BigInt(amount) - 1n) / BigInt(amount)) : null;
    } else {
      inc = amount;
      n = amount == null ? null : amount + before;
      d = currency === k.currency ? k.price_minor : null;
    }
    const cr = full ? k.credits : n != null && d > 0 && k.credits > 0 ? Number(BigInt(k.credits) * BigInt(Math.min(n, d)) / BigInt(d)) : null;
    const today = this._today();
    rec.push(Object.fromEntries(RETAINED_COLUMNS.map((c) => [c, null])));
    Object.assign(rec.at(-1), { id: crypto.randomUUID(), retention_id: k.retention_id, kind: "refund", record_date: today, provider,
      provider_ref: ref, credits: cr === null ? null : -cr, note: null, delete_after: addYears(today, 5), amount_minor: inc ?? null,
      currency: /^[A-Z]{3}$/.test(currency || "") ? currency : null });
    // void by an open dispute: the money rules on what the record said before it, kept in the same form
    const isVoid = /^(void|lapsed)/.test(k.note || "");
    const m = /^void dispute; was (.*); amount ([0-9]+|-)$/.exec(k.note || "");
    if (isVoid && !m) return { state: "void" };
    const was = { ...k, ...(isVoid ? { note: m[1], amount_minor: m[2] === "-" ? null : Number(m[2]) } : {}) };
    const owes = /^(owed|claimed) /.test(was.note || "");
    let left = null, paid = false, below = false;
    if (owes) {
      if (inc == null || currency !== k.currency || was.amount_minor == null) [paid, below] = [true, true];
      else {
        left = Math.max(was.amount_minor - inc, 0);
        paid = left <= 1;
        below = !paid;
      }
    } else if (/^claimable/.test(was.note || "")) {
      const due = this._keptAmount(k, this._keptBought(k) >= this._nowMs() - 14 * DAY_MS ? 100 : 90);
      paid = !!full || due === null || (inc != null && currency === k.currency && due <= 1);
    }
    if (isVoid) {
      if (paid || owes) k.note = `void dispute; was ${paid ? `paid ${today}` : was.note}; amount ${(paid ? was.amount_minor : left) ?? "-"}`;
      return { state: "void" };
    }
    if (paid) k.note = `paid ${today}`;
    else if (owes) k.amount_minor = left;
    let used = cr === null ? 0 : Math.max(cr - (k.unused || 0), 0);
    let slack = 0;
    if (used > 0 && cumulative && owes && was.amount_minor != null && d > 0 && d < k.price_minor && currency === k.currency && k.credits > 0)
      slack = Number((BigInt(k.credits) * BigInt(was.amount_minor) * BigInt(k.price_minor - d) + BigInt(d) * BigInt(k.price_minor) - 1n)
        / (BigInt(d) * BigInt(k.price_minor)));
    let row = null, count = 0, blocked = false;
    if (used > 0 && used > slack) {
      const mail = (this.tables.retired_lots.find((x) => x.lot === `${provider}:${order}`) || {}).mail_hash ?? null;
      const so_far = { credits: used,
        amount_minor: k.price_minor == null || !(k.credits > 0) ? null : Number(BigInt(k.price_minor) * BigInt(used) / BigInt(k.credits)),
        currency: /^[A-Z]{3}$/.test(k.currency || "") ? k.currency : null };
      const had = this.tables.used_refunds.find((u) => u.lot === `${provider}:${order}`);
      if (had) {
        if (had.credits < used) Object.assign(had, so_far);
      } else {
        row = { id: ++this.seq, user_id: null, mail_hash: mail, lot: `${provider}:${order}`, ...so_far, block_until: null,
          created_at: this._nowIso() };
        this.tables.used_refunds.push(row);
      }
      const yearAgo = new Date(addMonthsMs(this._nowMs(), -12)).toISOString();
      count = this.tables.used_refunds.filter((u) => String(u.created_at) > yearAgo && (u === row || (mail != null && u.mail_hash === mail))).length;
      if (count >= 2 && row) {
        const until = new Date(addMonthsMs(this._nowMs(), 12)).toISOString();
        row.block_until = until;
        blocked = true;
        for (const p of this.tables.profiles)
          if (p.free_mail_hash === mail || this.tables.free_mailboxes.some((m) => m.user_id === p.id && m.mail_hash === mail))
            if (!(p.refund_block_until && p.refund_block_until > until)) p.refund_block_until = until;
      }
    } else used = 0;
    return { state: "done", credits: cr, used, counted: !!row, count, blocked, left, below, paid };
  }

  /** schema.sql purge_retained. */
  _purgeRetained() {
    const today = this._today();
    const monthAgo = new Date((this.now ? this.now() : Date.now()) - 30 * 86400000).toISOString();
    const r0 = this.tables["retention.records"].length;
    this.tables["retention.records"] = this.tables["retention.records"].filter((r) => !(r.delete_after < today));
    const w0 = this.tables.webhook_events.length;
    this.tables.webhook_events = this.tables.webhook_events.filter((e) => !(String(e.received_at || e.created_at) < monthAgo));
    const p0 = this.tables.pay_refs.length;
    this.tables.pay_refs = this.tables.pay_refs.filter((e) => !(String(e.created_at) < monthAgo));
    const i0 = this.tables.free_ips.length;
    this.tables.free_ips = this.tables.free_ips.filter((e) => !(String(e.created_at) < monthAgo));
    const yearAgo = new Date(addMonthsMs(this.now ? this.now() : Date.now(), -12)).toISOString();
    const m0 = this.tables.free_mailboxes.length;
    this.tables.free_mailboxes = this.tables.free_mailboxes.filter((m) => !(m.user_id == null && String(m.deleted_at) < yearAgo));
    this.tables.retired_lots = this.tables.retired_lots.filter((x) => !(String(x.created_at) < yearAgo));
    const u0 = this.tables.used_refunds.length;
    const nowMs = this._nowMs();
    this.tables.used_refunds = this.tables.used_refunds.filter((u) => !(String(u.created_at) < yearAgo
      && Date.parse(u.block_until || u.created_at) < nowMs));
    return { ok: true, records: r0 - this.tables["retention.records"].length, webhook_events: w0 - this.tables.webhook_events.length,
      pay_refs: p0 - this.tables.pay_refs.length, free_ips: i0 - this.tables.free_ips.length,
      free_mailboxes: m0 - this.tables.free_mailboxes.length, ...(this.noRefundRules ? {} : { used_refunds: u0 - this.tables.used_refunds.length }) };
  }

  // ---- the refund rules of 2026-12-21 (schema.sql: pay_block, dispute_*, record_used_refund, refund_watch)
  /** an open dispute row: a 'chargeback:<p>:dispute' row not given back and not ended */
  _openDispute(r) {
    return /^chargeback:[a-z]+:dispute$/.test(r.reason) && this._closes(r)
      && !this.tables.credits_ledger.some((e) => e.ref === `dispute_end:${r.ref}`);
  }

  /** the credits that the disputes of a purchase hold now: taken, or come back late, and not given back */
  _disputesTook(ref) {
    return 0 - this.tables.credits_ledger.filter((o) => o.lot === ref && /^(chargeback:[a-z]+:dispute$|chargeback_back:|late_back:[a-z]+:dispute$)/.test(o.reason))
      .reduce((s, o) => s + o.delta, 0);
  }

  _payBlock({ p_user: user }) {
    const p = this.tables.profiles.find((r) => r.id === user);
    const now = this._nowMs();
    if (p && p.refund_block_until && Date.parse(p.refund_block_until) > now) return { block: "refunds", until: p.refund_block_until };
    const since = new Date(now - 180 * DAY_MS).toISOString();
    if (this.tables.credits_ledger.some((l) => l.user_id === user && String(l.created_at) > since && this._openDispute(l))) return { block: "dispute" };
    return { block: null };
  }

  /** schema.sql dispute_key + the purchase and the take's ref; null when the event names no dispute */
  _disputeLot(provider, order, kind, id) {
    const key = provider !== "polar" && PROVIDER_OK(provider) && ["chargeback", "warning"].includes(kind) ? kind
      : provider === "polar" && kind === "dispute" && /^[A-Za-z0-9_-]{1,64}$/.test(id || "") ? `dispute:${id}` : null;
    if (!key || !/^[A-Za-z0-9_.:-]{1,100}$/.test(order || "")) return null;
    const ref = `${provider}:${order}`;
    const take = `chargeback:${ref}:${key}`;
    const L = this.tables.credits_ledger;
    return { ref, key, take, buy: L.find((l) => l.ref === ref && l.reason.startsWith("purchase:")) || null,
      decided: L.some((e) => [`chargeback_back:${take}`, `dispute_end:${take}`, `dispute_early:${take}`].includes(e.ref)),
      taken: L.some((e) => e.ref === take) };
  }

  /** schema.sql dispute_kept: a deleted account's purchase record and the dispute's record */
  _disputeKept(provider, order, key) {
    const rec = this.tables["retention.records"];
    const purchase = rec.filter((r) => r.kind === "purchase" && r.provider === provider && r.provider_ref === order)
      .sort((a, b) => String(a.record_date).localeCompare(String(b.record_date)))[0] || null;
    const dispute = rec.find((r) => r.kind === "dispute" && r.provider === provider && r.provider_ref === `${order}:${key}`) || null;
    return { purchase, dispute };
  }

  _disputeRecord(k, provider, order, key, note) {
    const today = this._today();
    this.tables["retention.records"].push(Object.fromEntries(RETAINED_COLUMNS.map((c) => [c, ({ id: crypto.randomUUID(),
      retention_id: k.purchase.retention_id, kind: "dispute", record_date: today, provider, provider_ref: `${order}:${key}`, note,
      delete_after: addYears(today, 3) })[c] ?? null])));
  }

  _disputeTake({ p_provider: provider, p_order: order, p_kind: kind, p_dispute: id = null }) {
    const d = this._disputeLot(provider, order, kind, id);
    if (!d) return { ok: false, reason: "why" };
    if (d.buy) {
      const user = d.buy.user_id;
      if (d.decided) return { ok: true, kept_in: "account", state: "late", credits: 0 };
      if (d.taken) return { ok: true, kept_in: "account", state: "open", credits: 0 };
      const l = this._paidLots(user, 0).find((x) => x.lot_ref === d.ref);
      const n = l ? this._chargeTakes(user, l) : 0;
      this._ledgerAdd(user, 0 - n, `chargeback:${provider}:dispute`, null, d.take, { lot: d.ref });
      return { ok: true, kept_in: "account", state: "taken", credits: n };
    }
    const k = this._disputeKept(provider, order, d.key);
    if (!k.purchase) return { ok: false, reason: "not_found" };
    if (k.dispute) return { ok: true, kept_in: "deleted", state: k.dispute.note === "dispute open" ? "open" : "late", credits: 0 };
    this._disputeRecord(k, provider, order, d.key, "dispute open");
    if (!/^(paid|void|lapsed)/.test(k.purchase.note || "")) {
      Object.assign(k.purchase, { note: `void dispute; was ${k.purchase.note || ""}; amount ${k.purchase.amount_minor ?? "-"}`, amount_minor: 0 });
    }
    return { ok: true, kept_in: "deleted", state: "taken", credits: 0 };
  }

  _disputeBack({ p_provider: provider, p_order: order, p_kind: kind, p_dispute: id = null }) {
    const d = this._disputeLot(provider, order, kind, id);
    if (!d) return { ok: false, reason: "why" };
    const L = () => this.tables.credits_ledger;
    if (d.buy) {
      const user = d.buy.user_id;
      if (d.decided) return { ok: true, kept_in: "account", state: "done", credits: 0 };
      if (!d.taken) {
        this._ledgerAdd(user, 0, `dispute_early:${provider}:back`, null, `dispute_early:${d.take}`);
        return { ok: true, kept_in: "account", state: "early", credits: 0 };
      }
      const others = L().filter((o) => o.lot === d.ref && o.ref !== d.take && this._closes(o));
      let n = 0;
      if (!others.length) n = Math.max(this._disputesTook(d.ref), 0);
      else if (others.every((o) => /^refund(_owed)?:/.test(o.reason))) {
        // refunded beside it: only what came back since that refund (taken when the dispute came, or late), as far as no refund has paid it back
        const of = L().filter((o) => o.lot === d.ref);
        const since = Math.max(Math.min(...of.filter((o) => /^refund(_owed)?:/.test(o.reason)).map((o) => o.id)),
          ...of.filter((o) => o.reason.startsWith("chargeback_back:") && o.delta > 0).map((o) => o.id));
        const late = 0 - of.filter((o) => /^(late_back|chargeback):[a-z]+:dispute$/.test(o.reason) && o.id > since).reduce((s, o) => s + o.delta, 0);
        const paid = this._lotRefunded(user, d.ref);
        n = Math.max(Math.min(late, paid === null ? 0 : this._tookOf(user, d.ref) - paid), 0);
      }
      this._ledgerAdd(user, n, `chargeback_back:${provider}`, null, `chargeback_back:${d.take}`, { lot: d.ref });
      const held = L().some((o) => o.lot === d.ref && this._openDispute(o));
      return { ok: true, kept_in: "account", state: held ? "held" : "back", credits: n };
    }
    const k = this._disputeKept(provider, order, d.key);
    if (!k.purchase) return { ok: false, reason: "not_found" };
    if (!k.dispute) {
      this._disputeRecord(k, provider, order, d.key, `dispute won ${this._today()}; early`);
      return { ok: true, kept_in: "deleted", state: "early", credits: 0 };
    }
    if (k.dispute.note !== "dispute open") return { ok: true, kept_in: "deleted", state: "done", credits: 0 };
    k.dispute.note = `dispute won ${this._today()}`;
    const key = provider === "polar" ? /^dispute:[A-Za-z0-9_-]{1,64}$/ : /^(chargeback|warning)$/;   // of this very order
    const other = this.tables["retention.records"].some((r) => r.kind === "dispute" && r.provider === provider && r !== k.dispute
      && String(r.provider_ref || "").startsWith(`${order}:`) && key.test(r.provider_ref.slice(order.length + 1))
      && (r.note === "dispute open" || (/^dispute lost /.test(r.note || "") && !/; early$/.test(r.note))));
    if (other) return { ok: true, kept_in: "deleted", state: "held", credits: 0 };
    const m = /^void dispute; was (.*); amount ([0-9]+|-)$/.exec(k.purchase.note || "");
    if (m) Object.assign(k.purchase, { note: m[1] === "" ? null : m[1], amount_minor: m[2] === "-" ? null : Number(m[2]) });
    return { ok: true, kept_in: "deleted", state: "back", credits: 0 };
  }

  _disputeEnd({ p_provider: provider, p_order: order, p_kind: kind, p_dispute: id = null }) {
    const d = this._disputeLot(provider, order, kind, id);
    if (!d) return { ok: false, reason: "why" };
    if (d.buy) {
      const user = d.buy.user_id;
      if (d.decided) return { ok: true, kept_in: "account", state: "done", credits: 0 };
      // lost / prevented before its take: the take with it, then the end (schema.sql dispute_end)
      let n = 0;
      if (!d.taken) {
        const l = this._paidLots(user, 0).find((x) => x.lot_ref === d.ref);
        n = l ? this._chargeTakes(user, l) : 0;
        this._ledgerAdd(user, 0 - n, `chargeback:${provider}:dispute`, null, d.take, { lot: d.ref });
      }
      this._ledgerAdd(user, 0, `dispute_end:${provider}`, null, `dispute_end:${d.take}`, { lot: d.ref });
      return { ok: true, kept_in: "account", state: "ended", credits: n };
    }
    const k = this._disputeKept(provider, order, d.key);
    if (!k.purchase) return { ok: false, reason: "not_found" };
    if (!k.dispute) {
      this._disputeRecord(k, provider, order, d.key, `dispute lost ${this._today()}`);
      if (!/^(paid|void|lapsed)/.test(k.purchase.note || "")) {
        Object.assign(k.purchase, { note: `void dispute; was ${k.purchase.note || ""}; amount ${k.purchase.amount_minor ?? "-"}`, amount_minor: 0 });
      }
      return { ok: true, kept_in: "deleted", state: "ended", credits: 0 };
    }
    if (k.dispute.note !== "dispute open") return { ok: true, kept_in: "deleted", state: "done", credits: 0 };
    k.dispute.note = `dispute lost ${this._today()}`;
    return { ok: true, kept_in: "deleted", state: "ended", credits: 0 };
  }

  _recordUsedRefund({ p_user: user, p_lot: lot, p_credits: credits, p_amount: amount, p_currency: currency }) {
    if (!user || !lot || !(Number(credits) > 0)) return { ok: false, reason: "why" };
    const p = this.tables.profiles.find((r) => r.id === user);
    const mail = p ? p.free_mail_hash ?? null : null;
    const now = this._nowMs();
    let row = null;
    const had = this.tables.used_refunds.find((u) => u.lot === lot);
    if (had) {
      if (had.credits < Number(credits)) Object.assign(had, { credits: Number(credits), amount_minor: amount ?? null,
        currency: /^[A-Z]{3}$/.test(currency || "") ? currency : null });
    } else {
      row = { id: ++this.seq, user_id: user, mail_hash: mail, lot, credits: Number(credits), amount_minor: amount ?? null,
        currency: /^[A-Z]{3}$/.test(currency || "") ? currency : null, block_until: null, created_at: this._nowIso() };
      this.tables.used_refunds.push(row);
    }
    const yearAgo = new Date(addMonthsMs(now, -12)).toISOString();
    const n = this.tables.used_refunds.filter((u) => String(u.created_at) > yearAgo && (u.user_id === user || (mail != null && u.mail_hash === mail))).length;
    if (n >= 2 && row) {
      const until = new Date(addMonthsMs(now, 12)).toISOString();
      row.block_until = until;
      if (p && !(p.refund_block_until && p.refund_block_until > until)) p.refund_block_until = until;
    }
    const until = p && p.refund_block_until && Date.parse(p.refund_block_until) > now ? p.refund_block_until : null;
    return { ok: true, recorded: !!row, count: n, block_until: until };
  }

  _refundWatch() {
    const now = this._nowMs();
    const dayAgo = new Date(now - DAY_MS).toISOString();
    const today = this._today();
    const sent = this.tables.credits_ledger.filter((l) => l.reason === "hold" && String(l.created_at) > dayAgo).length;
    const done = this.tables.jobs.filter((j) => j.ok_at && String(j.ok_at) > dayAgo).length;
    const d = this.tables.service_days.find((x) => x.day === today);
    if (d) Object.assign(d, { sent: Math.max(d.sent, sent), done: Math.max(d.done, done) });
    else this.tables.service_days.push({ day: today, sent, done });
    const week = this.tables.service_days.filter((x) => dayDiff(today, x.day) < 7);
    if (week.length === 7 && week.every((x) => x.sent > 0 && x.done === 0)
      && !this.tables.service_outages.some((o) => o.day === today)) this.tables.service_outages.push({ day: today, how: "auto", created_at: this._nowIso() });
    this.tables.service_days = this.tables.service_days.filter((x) => dayDiff(today, x.day) <= 60);
    const used = this.tables.used_refunds.filter((u) => String(u.created_at) > dayAgo);
    const used_value = {};
    for (const u of used) if (u.currency && u.amount_minor != null) used_value[u.currency] = (used_value[u.currency] || 0) + Number(u.amount_minor);
    const yearAgo = new Date(addMonthsMs(now, -12)).toISOString();
    const since = new Date(now - 180 * DAY_MS).toISOString();
    return { ok: true, used_refunds: used.length, used_value,
      used_12m: this.tables.used_refunds.filter((u) => String(u.created_at) > yearAgo).length,
      blocked: this.tables.profiles.filter((p) => p.refund_block_until && Date.parse(p.refund_block_until) > now).length,
      parts: this.tables.credits_ledger.filter((l) => l.reason.startsWith("refund:") && l.lot == null && String(l.created_at) > dayAgo).length,
      disputes: this.tables.credits_ledger.filter((l) => String(l.created_at) > since && this._openDispute(l)).length,
      sent, done, outage: this.tables.service_outages.some((o) => o.day === today) };
  }

  balance(user) {
    return this.tables.credits_ledger.filter((r) => r.user_id === user).reduce((s, r) => s + r.delta, 0);
  }

  // ------------------------------------------------ schema.sql hold_pages / settle_pages, the same rules in JS
  // ------------------------------------------------ schema.sql "the opening alert" (waitlist_*), the same rules in JS
  _wlCheck(email, lang, h1, h2) {
    const HEX = /^[0-9a-f]{64}$/;
    if (typeof email !== "string" || email !== email.toLowerCase() || email.length < 3 || email.length > 254 || email.indexOf("@") < 1)
      throw new Error("waitlist_join: bad address");
    if (!["en", "ko", "ja"].includes(lang)) throw new Error("waitlist_join: bad language");
    if (!HEX.test(h1 || "") || !HEX.test(h2 || "")) throw new Error("waitlist_join: bad hash");
  }

  // the rows' links (schema.sql waitlist_links): every link a row was given, until the row goes (on delete cascade)
  _wlLink(hash, email, kind) {
    if (this.tables.waitlist_links.some((l) => l.hash === hash)) throw new Error("waitlist_links: duplicate hash");
    this.tables.waitlist_links.push({ hash, email, kind });
  }

  _wlDelete(pred) {
    const gone = new Set(this.tables.waitlist.filter(pred).map((x) => x.email));
    this.tables.waitlist = this.tables.waitlist.filter((x) => !gone.has(x.email));
    this.tables.waitlist_links = this.tables.waitlist_links.filter((l) => !gone.has(l.email));
    return gone.size;
  }

  _wlOwner(hash, kind) {
    const l = this.tables.waitlist_links.find((x) => x.hash === hash && x.kind === kind);
    return l ? this.tables.waitlist.find((x) => x.email === l.email) || null : null;
  }

  _waitlistJoin({ p_email: email, p_lang: lang, p_confirm_hash: ch, p_unsub_hash: uh, p_gap_minutes: gap, p_max_mails: max }) {
    this._wlCheck(email, lang, ch, uh);
    if (ch === uh) throw new Error("waitlist_join: bad hash");
    const now = this._nowIso();
    const r = this.tables.waitlist.find((x) => x.email === email);
    if (!r) {
      this.tables.waitlist.push({ email, lang, created: now, confirmed_at: null, opening_sent_at: null, mail_at: now, mails: 1 });
      this._wlLink(ch, email, "confirm");
      this._wlLink(uh, email, "remove");
      return { mail: true, at: now };
    }
    if (r.confirmed_at != null) return { mail: false };
    const nowMs = Date.parse(now);
    if (r.mails >= Math.max(Number(max), 1) || (r.mail_at != null && Date.parse(r.mail_at) > nowMs - Math.max(Number(gap), 0) * 60000))
      return { mail: false };
    Object.assign(r, { lang, created: now, mail_at: now, mails: r.mails + 1 });
    this._wlLink(ch, email, "confirm");
    this._wlLink(uh, email, "remove");
    return { mail: true, at: now };
  }

  _waitlistMailFailed({ p_email: email, p_confirm_hash: ch }) {
    if (!this.tables.waitlist_links.some((l) => l.hash === ch && l.email === email && l.kind === "confirm")) return { ok: true };
    const hit = (x) => x.email === email && x.confirmed_at == null;
    this._wlDelete((x) => hit(x) && x.mails <= 1);
    for (const x of this.tables.waitlist) if (hit(x)) Object.assign(x, { mails: Math.max(x.mails - 1, 0), mail_at: null });
    return { ok: true };
  }

  _waitlistConfirm({ p_hash: h, p_open: open }) {
    if (!/^[0-9a-f]{64}$/.test(h || "")) return { state: "unknown" };
    const r = this._wlOwner(h, "confirm");
    if (!r) return { state: "unknown" };
    if (open === true) {
      this._wlDelete((x) => x.email === r.email);
      return { state: "open", lang: r.lang };
    }
    if (r.confirmed_at != null) return { state: "already", lang: r.lang };
    r.confirmed_at = this._nowIso();
    return { state: "confirmed", lang: r.lang };
  }

  _waitlistUnsubscribe({ p_hash: h }) {
    if (!/^[0-9a-f]{64}$/.test(h || "")) return { state: "unknown" };
    const r = this._wlOwner(h, "remove");
    return { state: r && this._wlDelete((x) => x.email === r.email) ? "removed" : "unknown" };
  }

  _waitlistClean({ p_pending_days: pd, p_after_days: ad }) {
    const now = Date.parse(this._nowIso()), day = 86400000;
    const old = (iso, days) => iso != null && Date.parse(iso) < now - Math.max(Number(days), 1) * day;
    const pending = this._wlDelete((x) => x.confirmed_at == null && old(x.created, pd));
    const sent = this._wlDelete((x) => x.opening_sent_at != null && old(x.opening_sent_at, ad));
    return { pending, sent };
  }

  // ---- the free one-page translator (schema.sql onepage_*)
  _onepageDay(iso = this._nowIso()) {
    const day = iso.slice(0, 10), t = this.tables.onepage_days;
    let d = t.find((x) => x.day === day);
    if (!d) t.push(d = { day, taken: 0, made: 0, failed: 0, no_visitor: 0, no_day: 0, no_check: 0, micro: 0 });
    return d;
  }

  _onepageTake({ p_id: id, p_net: net, p_visitor: perVisitor, p_day: perDay }) {
    if (!/^[0-9a-f]{32}$/.test(id) || !/^[0-9a-f]{64}$/.test(net)) throw new Error("onepage_take: bad id or hash");
    if (!(perDay > 0) || !(perVisitor > 0)) return { ok: false, why: "off" };
    const day = this._onepageDay(), runs = this.tables.onepage_runs, since = Date.parse(this._nowIso()) - 86400000;
    if (runs.some((r) => r.id === id)) return { ok: false, why: "again" };
    const mine = runs.filter((r) => r.net === net && Date.parse(r.at) > since), bad = mine.filter((r) => r.state === "failed").length;
    if (mine.length - bad >= perVisitor || bad >= 2 * perVisitor) { day.no_visitor++; return { ok: false, why: mine.length - bad >= perVisitor ? "visitor" : "failing" }; }
    if (day.taken - Math.min(day.failed, Math.floor(perDay / 2)) >= perDay || day.micro > 178000) { day.no_day++; return { ok: false, why: "day" }; }
    if (day.micro + (runs.filter((r) => r.state === "open").length + 1) * 12000 > 190000) return { ok: false, why: "busy" };
    runs.push({ id, net, at: this._nowIso(), state: "open" });
    day.taken++;
    return { ok: true };
  }

  _onepageEnd({ p_id: id, p_ok: ok, p_micro: micro = 0, p_nothing: nothing = false }) {
    const r = this.tables.onepage_runs.find((x) => x.id === id && x.state === "open");
    if (!r) return { ended: false };
    if (nothing && !ok) this.tables.onepage_runs.splice(this.tables.onepage_runs.indexOf(r), 1);
    else r.state = ok ? "done" : "failed";
    const day = this._onepageDay(r.at);
    day[ok ? "made" : "failed"]++;
    day.micro += Math.min(Math.max(micro ?? 12000, 0), 1000000);
    return { ended: true };
  }

  _onepageNoCheck() {
    this._onepageDay().no_check++;
    return { ok: true };
  }

  _onepageLeft({ p_day: perDay }) {
    const d = this.tables.onepage_days.find((x) => x.day === this._nowIso().slice(0, 10) && (x.taken - Math.min(x.failed, Math.floor(perDay / 2)) >= perDay || x.micro > 178000));
    if (d) d.no_day++;
    return { left: !d };
  }

  _onepageClean() {
    const now = Date.parse(this._nowIso()), t = this.tables, old = (r, h) => Date.parse(r.at) < now - h * 3600000;
    const stuck = t.onepage_runs.filter((r) => r.state === "open" && old(r, 1));
    for (const r of stuck) this._onepageEnd({ p_id: r.id, p_ok: false, p_micro: null });
    const n = t.onepage_runs.length;
    t.onepage_runs = t.onepage_runs.filter((r) => r.state === "open" || !old(r, 24));
    t.onepage_days = t.onepage_days.filter((d) => Date.parse(d.day) >= now - 401 * 86400000);
    return { stuck: stuck.length, runs: n - t.onepage_runs.length };
  }

  _waitlistOpeningTake({ p_hashes: hashes, p_ko: ko }) {
    const rows = [];
    if (!Array.isArray(hashes) || !hashes.length) return { rows };
    const ready = this.tables.waitlist.filter((x) => x.confirmed_at != null && x.opening_sent_at == null && (ko || x.lang !== "ko"))
      .sort((a, b) => (a.created < b.created ? -1 : a.created > b.created ? 1 : a.email < b.email ? -1 : 1)).slice(0, hashes.length);
    // one statement in SQL: a bad or reused hash refuses the whole take (nothing marked)
    ready.forEach((r, k) => {
      if (!/^[0-9a-f]{64}$/.test(hashes[k] || "")) throw new Error("waitlist_opening_take: bad hash");
      if (this.tables.waitlist_links.some((l) => l.hash === hashes[k]) || hashes.indexOf(hashes[k]) !== k)
        throw new Error("waitlist_links: duplicate hash");
    });
    let i = 0;
    for (const r of ready) {
      i++;
      r.opening_sent_at = this._nowIso();
      this._wlLink(hashes[i - 1], r.email, "remove");
      rows.push({ email: r.email, lang: r.lang, created: r.created, i });
    }
    return { rows };
  }

  _waitlistOpeningUndo({ p_emails: emails }) {
    let n = 0;
    for (const x of this.tables.waitlist)
      if ((emails || []).includes(x.email) && x.opening_sent_at != null) { x.opening_sent_at = null; n++; }
    return { undone: n };
  }

  _waitlistOpeningCount() {
    const w = this.tables.waitlist;
    const ready = w.filter((x) => x.confirmed_at != null && x.opening_sent_at == null);
    return { ready: ready.length, ready_ko: ready.filter((x) => x.lang === "ko").length,
      sent: w.filter((x) => x.opening_sent_at != null).length, waiting: w.filter((x) => x.confirmed_at == null).length };
  }

  _nowIso() {
    return new Date(this.now ? this.now() : Date.now()).toISOString();
  }

  // the month's free units of one rule (schema.sql: the page functions count unit 'page' rows, hold_credits unit
  // 'credit' rows: two allowances)
  _freeIn(user, since, unit = "page") {
    return this.tables.jobs.filter((j) => j.user_id === user && String(j.free_since ?? j.created_at) >= since && (j.unit || "page") === unit)
      .reduce((s, j) => s + Number(j.free_used || 0) + Number(j.free_held || 0)
        - (String(j.created_at) < since ? Number(j.free_prev || 0) : 0), 0);
  }

  /** schema.sql free_month: a settled box project of an earlier month counts to this one from now on. */
  _freeMonth({ p_user: user, p_job: job, p_since: since }) {
    const j = this.tables.jobs.find((r) => r.user_id === user && r.id === job && r.unit === "credit" && r.status === "settled"
      && String(r.free_since ?? r.created_at) < since);
    if (j) Object.assign(j, { free_prev: Number(j.free_used || 0), free_since: this._nowIso() > since ? this._nowIso() : since });
    return { ok: true, moved: !!j };
  }

  _ledgerAdd(user, delta, reason, job, ref, extra = {}) {
    if (this.tables.credits_ledger.some((r) => r.ref === ref)) throw new Error(`duplicate ref ${ref}`);
    if (!this.noAgreed && !ledgerRowOk({ delta, reason, ...extra }))
      throw new Error(`violates check constraint "credits_ledger_agreed" (${reason})`);
    this.tables.credits_ledger.push({ id: ++this.seq, user_id: user, delta, reason, job_id: job, ref, created_at: this._nowIso(), ...extra });
  }

  _holdPages({ p_user: user, p_job: job, p_pages: pages, p_free_per_month: fpm, p_since: since, p_engine: engine }) {
    if (!(pages >= 1)) return { ok: false, reason: "pages" };
    if (!this.tables.profiles.some((p) => p.id === user)) this.tables.profiles.push({ id: user, plan: "free", created_at: this._nowIso() });
    const row = this.tables.jobs.find((j) => j.user_id === user && j.id === job);
    if (row && row.status === "held") return { ok: false, reason: "held" };
    const balance = this.balance(user);
    // a row made before this month (a ▶ Continue after the month turned): no free pages of this month
    const freeLeft = row && String(row.created_at) < since ? 0 : Math.max(this._allowance(user, fpm) - this._freeIn(user, since), 0);
    const free = Math.min(freeLeft, pages);
    const paid = pages - free;
    if (paid > Math.max(balance, 0)) return { ok: false, reason: "short", available: freeLeft + Math.max(balance, 0) };
    let n;
    if (!row) {
      n = 1;
      this.tables.jobs.push({ user_id: user, id: job, status: "held", pages, free_held: free, paid_held: paid, free_used: 0,
        paid_used: 0, pages_done: 0, holds: 1, engine: engine ?? null, created_at: this._nowIso(), updated_at: this._nowIso() });
    } else {
      n = Number(row.holds || 1) + 1;
      Object.assign(row, { status: "held", holds: n, free_held: free, paid_held: paid, pages: Number(row.pages || 0) + pages, updated_at: this._nowIso() });
    }
    if (paid > 0) this._ledgerAdd(user, -paid, "hold", job, `hold:${user}:${job}:${n}`, { asked: "pages", agreed: pages });
    return { ok: true, free, paid, holds: n };
  }

  _settlePages({ p_user: user, p_job: job, p_done: done }) {
    const j = this.tables.jobs.find((r) => r.user_id === user && r.id === job);
    if (!j || j.status !== "held") return { ok: true, settled: false };
    const want = Math.max(Number(done || 0) - (Number(j.free_used || 0) + Number(j.paid_used || 0)), 0);
    const used = Math.min(want, Number(j.free_held || 0) + Number(j.paid_held || 0));
    const freeUse = Math.min(Number(j.free_held || 0), used);
    const paidUse = used - freeUse;
    const refund = Number(j.paid_held || 0) - paidUse;
    Object.assign(j, { status: "settled", free_held: 0, paid_held: 0, free_used: Number(j.free_used || 0) + freeUse,
      paid_used: Number(j.paid_used || 0) + paidUse, pages_done: Number(done || 0), updated_at: this._nowIso(), ...(want > 0 ? { ok_at: this._nowIso() } : {}) });
    if (refund > 0) {
      const closed = this._closedLots(user);
      this._ledgerAdd(user, refund, "release", job, `release:${user}:${job}:${j.holds}`);
      this._lateBack(user, closed, refund, `${job}:${j.holds}`);
    }
    return { ok: true, settled: true, refund, used, extra: 0, unpaid: want - used };   // (nothing beyond the hold is taken)
  }

  // ------------------------------------------------ schema.sql hold_credits / settle_credits / billing_check (the box rule)
  /** A hold a test makes by hand (another call's, a hold no row knows of): its price question filled in. */
  holdNamed(a) {
    return this._holdCredits({ p_asked: "quote", p_agreed: a.p_credits, ...a });
  }

  _holdCredits({ p_user: user, p_job: job, p_credits: credits, p_free_per_month: fpm, p_since: since, p_engine: engine,
    p_asked: asked = null, p_agreed: agreed = null }) {
    if (!(Number.isInteger(credits) && credits >= 1)) return { ok: false, reason: "credits" };
    if (!this.noAgreed && !(ASKED_BOX.includes(asked) && Number.isInteger(agreed) && credits <= agreed)) return { ok: false, reason: "unnamed" };
    if (!this.tables.profiles.some((p) => p.id === user)) this.tables.profiles.push({ id: user, plan: "free", created_at: this._nowIso() });
    const row = this.tables.jobs.find((j) => j.user_id === user && j.id === job);
    if (row && (row.unit || "page") !== "credit") return { ok: false, reason: "unit" };
    if (row && row.status === "held") return { ok: false, reason: "held" };
    const balance = this.balance(user);
    const freeLeft = row && String(row.free_since ?? row.created_at) < since ? 0
      : Math.max(this._allowance(user, fpm) - this._freeIn(user, since, "credit"), 0);
    const free = Math.min(freeLeft, credits);
    const paid = credits - free;
    if (paid > Math.max(balance, 0)) return { ok: false, reason: "short", available: freeLeft + Math.max(balance, 0) };
    let n;
    if (!row) {
      n = 1;
      this.tables.jobs.push({ user_id: user, id: job, status: "held", pages: credits, free_held: free, paid_held: paid, free_used: 0,
        paid_used: 0, pages_done: 0, holds: 1, engine: engine ?? null, created_at: this._nowIso(), updated_at: this._nowIso(),
        unit: "credit", pages_read: null, boxes: null, quote: credits, held_at: this._nowIso() });
    } else {
      n = Number(row.holds || 1) + 1;
      Object.assign(row, { status: "held", holds: n, free_held: free, paid_held: paid, pages: Number(row.pages || 0) + credits,
        quote: Math.max(Number(row.quote || 0), Number(row.free_used || 0) + Number(row.paid_used || 0) + credits), updated_at: this._nowIso(),
        held_at: this._nowIso() });
    }
    this._ledgerAdd(user, 0 - paid, "hold", job, `hold:${user}:${job}:${n}`,
      { free: 0 - free, ...(this.noAgreed ? {} : { asked, agreed }) });   // (0 - x: never -0, as in SQL)
    return { ok: true, free, paid, holds: n };
  }

  _settleCredits({ p_user: user, p_job: job, p_used: usedNow, p_pages: pages, p_boxes: boxes, p_back: back, p_idle: idle,
    p_holds: holds, p_flat: flat }) {
    const j = this.tables.jobs.find((r) => r.user_id === user && r.id === job);
    if (!j) return { ok: true, settled: false };
    if ((j.unit || "page") !== "credit") return { ok: false, reason: "unit" };
    const held = j.status === "held";
    if (held && idle === true) return { ok: true, settled: false, open: true };
    // a settle that names another hold than the open one (a newer hold) changes nothing
    if (held && holds != null && Number(j.holds) !== Number(holds)) return { ok: true, settled: false, open: true, stale: true };
    const before = Number(j.free_used || 0) + Number(j.paid_used || 0);
    const now = Math.max(Number(usedNow || 0), 0);
    let want = 0, take = 0, freeUse = 0, paidUse = 0, relPaid = 0, relFree = 0, bk = 0, bkPaid = 0, bkFree = 0;
    if (held) {
      want = Math.max(now - before, 0);
      take = Math.min(want, Number(j.free_held || 0) + Number(j.paid_held || 0));
      freeUse = Math.min(Number(j.free_held || 0), take);
      paidUse = take - freeUse;
      relPaid = Number(j.paid_held || 0) - paidUse;
      relFree = Number(j.free_held || 0) - freeUse;
    }
    if (back === true && now < before) {
      bk = before - now;
      bkPaid = Math.min(bk, Number(j.paid_used || 0));
      bkFree = bk - bkPaid;
    }
    if (!held && bk === 0) return { ok: true, settled: false };
    // the job record for operator_refund 'service_failure' (schema.sql settle_credits)
    const h = Number(j.holds || 0);
    if (back === true) {
      // a page completed by any job of the user since the first failure starts the count again
      const again = j.ours_fail_at != null && j.ours_fail2_at == null && this.tables.jobs.some((o) => o.user_id === user
        && o.ok_at != null && Date.parse(o.ok_at) > Date.parse(j.ours_fail_at));
      const second = j.ours_fail_at != null && j.ours_fail2_at == null && h > Number(j.ours_fail_hold || 0)
        && j.held_at != null && Date.parse(j.held_at) >= Date.parse(j.ours_fail_at) + 72 * 3600000 && !again;   // the run's start
      Object.assign(j, { ours_fail2_at: second ? this._nowIso() : j.ours_fail2_at ?? null,
        ours_fail_hold: j.ours_fail_at == null || again ? h : j.ours_fail_hold,
        ours_fail_at: j.ours_fail_at == null || again ? this._nowIso() : j.ours_fail_at });
    } else if (held && want > 0) {
      // a run that lettered pages (used credits); a stop before any page or a user-file error changes nothing
      const reset = j.ours_fail2_at == null && h > Number(j.ours_fail_hold || 0);
      Object.assign(j, { ok_at: this._nowIso(), ...(reset ? { ours_fail_at: null, ours_fail_hold: null } : {}) });
    }
    Object.assign(j, { status: "settled", free_held: 0, paid_held: 0, free_used: Number(j.free_used || 0) + freeUse - bkFree,
      ...(j.free_prev ? { free_prev: Math.min(j.free_prev, Number(j.free_used || 0) + freeUse - bkFree) } : {}),
      paid_used: Number(j.paid_used || 0) + paidUse - bkPaid, pages_read: pages ?? j.pages_read ?? null, boxes: boxes ?? j.boxes ?? null,
      ...(flat !== undefined && flat !== null ? { flat } : {}), pages_done: pages ?? j.pages_done, updated_at: this._nowIso() });
    const closed = relPaid + bkPaid > 0 ? this._closedLots(user) : null;
    let k = null;
    if (held) this._ledgerAdd(user, relPaid, "release", job, `release:${user}:${job}:${j.holds}`, { free: relFree });
    if (bk > 0) {
      k = this.tables.credits_ledger.filter((r) => r.user_id === user && r.job_id === job && String(r.ref).startsWith("back:")).length + 1;
      this._ledgerAdd(user, bkPaid, "release", job, `back:${user}:${job}:${k}`, { free: bkFree });
    }
    this._lateBack(user, closed, relPaid + bkPaid, `${job}:${j.holds}${k === null ? "" : `:${k}`}`);
    return { ok: true, settled: held, used: take, over: want - take, refund: relPaid, free_back: relFree, back: bk, back_paid: bkPaid,
      back_free: bkFree, total: before + take - bk };
  }

  _billingCheck({ p_free_per_month: fpm, p_since: since, p_keep_days: keep, p_read: read, p_box: box, p_free_credits: fpc }) {
    const c = { c1: 0, c2: 0, c3: 0, c4: 0, c5: 0, c6: 0, c7: 0, c8: 0, c9: 0, c10: 0 };
    let projects = 0;
    const nowMs = this.now ? this.now() : Date.now();
    for (const j of this.tables.jobs) {
      const rows = this.tables.credits_ledger.filter((l) => l.user_id === j.user_id && l.job_id === j.id && ["hold", "release", "extra"].includes(l.reason));
      const paid = -rows.reduce((s, l) => s + Number(l.delta || 0), 0);
      const free = -rows.reduce((s, l) => s + Number(l.free || 0), 0);
      const credit = (j.unit || "page") === "credit";
      const used = Number(j.free_used || 0) + Number(j.paid_used || 0);
      const heldNow = Number(j.free_held || 0) + Number(j.paid_held || 0);
      if (credit) projects++;
      if (paid !== Number(j.paid_used || 0) + Number(j.paid_held || 0)) c.c1++;
      if (credit && free !== Number(j.free_used || 0) + Number(j.free_held || 0)) c.c2++;
      if (credit && used > Number(j.quote || 0)) c.c3++;
      if (credit && used > Number(read || 0) * Number(j.pages_read || 0) + Number(box || 0) * Number(j.boxes || 0)
        + Number(j.flat || 0)) c.c4++;
      if (j.status === "held" && Date.parse(j.updated_at) < nowMs - (Number(keep || 0) + 2) * 86400000) c.c7++;
      if ((j.status === "settled" && heldNow !== 0) || (j.status === "held" && heldNow < 1)) c.c8++;
      if (credit && (rows.filter((l) => String(l.ref).startsWith("hold:")).length !== Number(j.holds)
        || rows.filter((l) => String(l.ref).startsWith("release:")).length !== Number(j.holds) - (j.status === "held" ? 1 : 0))) c.c9++;
    }
    const users = [...new Set(this.tables.credits_ledger.map((l) => l.user_id))];
    c.c5 = users.filter((u) => this.balance(u) < 0).length;
    // (per allowance: free pages against p_free_per_month, free credits against p_free_credits)
    c.c6 = [...new Set(this.tables.jobs.map((j) => j.user_id))].filter((u) => this._freeIn(u, since, "page") > Number(fpm || 0)
      || this._freeIn(u, since, "credit") > Number(fpc ?? fpm ?? 0)).length;
    // (from the first row that names its price question on)
    const first = this.tables.credits_ledger.filter((l) => l.asked != null).map((l) => String(l.created_at)).sort()[0];
    if (first) c.c10 = this.tables.credits_ledger.filter((l) => String(l.created_at) >= first
      && (l.reason === "hold" ? l.asked == null || l.agreed == null || -(Number(l.delta || 0) + Number(l.free || 0)) > l.agreed
        : l.lot == null && (Number(l.delta || 0) < 0 || Number(l.free || 0) < 0))).length;
    return { ok: Object.values(c).every((v) => v === 0), projects, ...c };
  }
}

// ---------------------------------------------------------------- Modal start endpoint
export class FakeModal {
  constructor() {
    this.tasks = [];
    this.headers = [];
    this.fail = false;
  }

  async handle(url, init) {
    this.headers.push(init.headers);
    if (this.fail) return new Response(JSON.stringify({ error: "down" }), { status: 500 });
    this.tasks.push(JSON.parse(init.body));
    return new Response(JSON.stringify({ ok: true, call: `fc-${this.tasks.length}` }), { status: 200 });
  }
}

// ---------------------------------------------------------------- JWT signing for tests
const b64url = (bytes) => Buffer.from(bytes).toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const b64urlJSON = (o) => b64url(new TextEncoder().encode(JSON.stringify(o)));

export async function makeSigner(alg = "ES256", kid = "k1") {
  const params = alg === "ES256"
    ? { name: "ECDSA", namedCurve: "P-256" }
    : { name: "RSASSA-PKCS1-v1_5", modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: "SHA-256" };
  const kp = await crypto.subtle.generateKey(params, true, ["sign", "verify"]);
  const jwk = { ...(await crypto.subtle.exportKey("jwk", kp.publicKey)), kid, alg, use: "sig" };
  const signParams = alg === "ES256" ? { name: "ECDSA", hash: "SHA-256" } : { name: "RSASSA-PKCS1-v1_5" };
  return {
    jwk,
    async sign(claims, header = {}) {
      const h = b64urlJSON({ alg, typ: "JWT", kid, ...header });
      const p = b64urlJSON(claims);
      const sig = await crypto.subtle.sign(signParams, kp.privateKey, new TextEncoder().encode(`${h}.${p}`));
      return `${h}.${p}.${b64url(new Uint8Array(sig))}`;
    },
  };
}

export const unsignedToken = (claims) => `${b64urlJSON({ alg: "none", typ: "JWT" })}.${b64urlJSON(claims)}.`;
