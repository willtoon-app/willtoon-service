// SPDX-License-Identifier: AGPL-3.0-only
// A local cloud stand: the Worker's own fetch handler (deploy/worker/src/index.js) behind a local HTTP port, with fake R2
// (in memory, presigned links served by this process), fake Supabase (Auth: e-mail link / code, one OAuth provider,
// refresh, sign-out, the admin delete; REST: the ledger tables), a fake GPU pipeline that behaves like the real one
// towards the page (CONTRACT §5.2: it opens each task's envelope with the stand's own pipeline key pair, reads the
// sealed uploads and the manifest, writes sealed pictures, a sealed detail.enc and the clear status.json:
// deploy/worker/testlib/pipeline.mjs), and web/ served with <meta name="transapp-api"> set to the Worker's address.
// Nothing leaves this machine; no account, no package. For the page's test (tests/ui_cloud.js) and by hand:
//
//   node deploy/devstand/stand.mjs [--port 8790 | --page-port 8790] [--credits 10] [--no-pay] [--env NAME=VALUE …]
// (Node 20+, e.g. deploy/tools/node/bin/node; --page-port: the page on that port, the other three on free ports;
// --env sets a Worker [vars] entry, e.g. LIMIT_PAID_PAGES_PER_JOB=3;
// STAND_STEP_MS = the fake pipeline's step, STAND_FAIL_PUTS = how many uploads fail once; MULTI_PAGE_EDITS=1 = GET
// /api/info features.edits, as a service whose GPU job knows the sealed multi-page edit: the stand's pipeline does it
// (deploy/worker/testlib/pipeline.mjs _editMany, one history step per changed page); off by default, as deployed).
// The stand's pipeline also does the page actions of an edit task, {page, page_action: "hide" | "show" | "delete",
// confirm?, who?} (pipeline.mjs _pageAction: the mark in the sealed detail, one history step; a delete removes the page's
// stored objects), as the real GPU job does; the page's 🎨 drawing objects of a deleted page go through the drawing route),
// and ➕ an added text box {page, addbox: {box, src?, tr?, kind?}, who?} (pipeline.mjs _addbox: a `hand` line, one
// "addbox" history step, the page lettered again). ADD_TEXT_BOX=1 = GET /api/info features.addbox (off by default, as
// deployed); STAND_LEFT=<n> = n made-up leftover pieces on each lettered page (`left_list` in the sealed detail).
// STAND_GPU=<http address> = the tasks are run by the real GPU job (deploy/pipeline.py with the stand-in worker and
// model) in another process of this machine: tests/stand_gpu.py, whose pipeline key the stand then takes.
// STAND_SITE_PAGE=1 = the page at / is web/site.html (index.html with its scripts and style sheets joined, as the site
// serves it: deploy/make_release.py), also when set in the stand's own environment.
// STAND_ACK=1 = the database has the first project's acknowledgement (profiles.ack_at, account_ack: GET /api/account
// ack_at, POST /api/account/ack; the page asks nothing and does not call it); off by default (the stand's database
// as before the column), also POST
// /devstand/ack?on=0|1 while running (the page reads /api/account again at its next load).
// BOX_BILLING=1 = new projects are priced by their text boxes (the Worker marks their tasks bx: 1): the stand's pipeline
// rests each at its quote after the reading, letters only confirmed boxes and up to 3 added ones per page, takes a
// paid edit, and writes the counts (status.json bx, each page's {ok, hand, of} in the sealed detail:
// deploy/worker/testlib/pipeline_box.mjs); FREE_CREDITS_PER_MONTH / PRICE_* set the free month and the price list
// (the stand's own default is price list 1, PRICE_LIST=1, as the Worker's tests: --env PRICE_LIST=2 = pricing v2, as
// wrangler.toml deploys, its tasks bx: 2)
//
// Four ports (page, api, auth, files: the page talks to the API from another origin, as on Cloudflare); the first line
// printed is JSON with their addresses and the pipeline's public key {kid, pub} (also in GET /api/info features.crypto;
// the key pair is made at start and lives in this process only). Control (on the page's port, for tests):
// GET /devstand/mail?email=…, POST /devstand/clock?advance=<s>, POST /devstand/account?email=…&credits=<n>&free_used=<n>
// [&unit=page|credit] (the free pages or, under BOX_BILLING=1 by default, the free credits used this month),
// POST /devstand/buy?email=…&credits=<n>&price=<minor unit>&currency=<ISO>&days_ago=<n>&order=…
// &country=<ISO 3166 alpha-2> (a purchase with its price and the buyer's country, as a webhook records it), POST /devstand/pay?on=0|1
// [&live=0|1: the packs as a build with live payments names them; at start they are the sandbox's], POST /devstand/revoke?email=…,
// GET /devstand/state (tasks without their envelopes, the
// pipeline's runs {job, action, ok, code}, counts, R2 keys, the hints of the lines sent to the translator again), POST /devstand/pipekey?other=0|1 (GET /api/info names a key
// the page does not pin), POST /devstand/snap?op=save|put&name=…&key=… (serve older stored objects again),
// POST /devstand/copy?from=…&to=… (a stored object put under another key), POST /devstand/env?name=LIMIT_…&value=… (a
// limit changed while running; also name=MULTI_PAGE_EDITS&value=1|2, name=ADD_TEXT_BOX&value=1, name=WHY_FIRST&value=1), POST /devstand/left?n=<n>|off
// (the leftover pieces of each page lettered from then on), GET /devstand/object?key=… (a stored object's
// bytes as they are), POST /devstand/fail_lines?pages=<a,b> (the next many-page edit gets no new lines for these pages
// from the translator), POST /devstand/fail_lettering?n=<count> (the next n multi-page edits stop in their lettering after
// the lines were written, as the real job's partial failure: the project failed, note_code edit_partial),
// POST /devstand/fail_back?n=<count>[&hold=1] (the next n multi-page edits fail once their first page is there: the project
// is as it was, done, note_code edit_failed, its rev higher; hold: they wait in between until ?go=1; {held}: one waits),
// GET /devstand/contact_mails (what the contact box's SES call would have mailed; its settings: /devstand/env),
// GET /devstand/waitlist_mails (what the opening alert's Resend calls would have mailed: from, to, subject, html, text,
// headers; on while opening soon with CONTACT_TO, TURNSTILE_SITEKEY and WAITLIST_FROM set by --env or /devstand/env),
// GET /devstand/pay_refs (the order references the buy step kept: ref, user_id, provider; tests answer the Polar link
// with a stand-in),
// POST /devstand/hy4?down=1|0&after=<pages> (Hy4 cannot be reached; an Hy4 project — options.translator,
// GET /api/info features.translators with --env HY4_TRANSLATOR=1 — pauses with error_code hy4_down: pipeline.mjs hy4Down),
// POST /devstand/speaks?lang=<code> (the pages of projects started from then on speak that language: with --env
// ASK_LANGUAGE=1 a project started in another one rests with the question on the page language; no lang = the chosen one),
// POST /devstand/lose_saved?n=<count> (the next n undo / redo steps sent to the light class find no saved copy of their
// page: error_code move_letters, nothing changed),
// POST /devstand/stall?n=<count> (the next n tasks are taken by the start endpoint but no container runs them: every
// GPU busy; the Worker shows queued + starting, after gpuWaitSeconds queued + gpu_wait) and POST /devstand/unstall
// (the waiting tasks run now, in the order they came),
// POST /devstand/oauth?error=<e>&code=<error_code>&desc=<text>[&only=query] (the next OAuth sign-ins come back with that
// error, as supabase/auth's redirectErrors sends it: in the query and in the fragment, with its `sb` mark; only=query:
// in the query only; no error = sign in),
// POST /devstand/soon?on=0|1&allow=<e-mails>&signups=0|1&make=<e-mails> ("opening soon": GET /api/info
// features.opening_soon, the Worker's OPENING_SOON_ALLOW = those accounts (made now), and the sign-in service's
// sign-ups off as Supabase Auth refuses a new account: 422 otp_disabled, an OAuth return with signup_disabled; the
// landing pages /xx/ show their line, as a release made with --opening-soon),
// POST /devstand/relay?pair=http://127.0.0.1:<port>/__pair (the Worker's RELAY_PAIR binding to a test's relay: POST
// /api/agent/pair then pairs a tab there; without it 503 agent_unpaired; deploy/relay/testlib/pairhttp.mjs).
// The page's pinned keys (/static/pipeline_keys.json) are the stand's own key, not the repo's empty file.
import "../worker/testlib/webcrypto.mjs";
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { createHmac, createHash, randomBytes } from "node:crypto";
import { fileURLToPath } from "node:url";
import { makeApp } from "../worker/src/index.js";
import { Store } from "../worker/src/r2.js";
import { boxOn } from "../worker/src/box.js";
import { FakeR2, FakeLimiter, FakeSupabase, makeSigner } from "../worker/testlib/fakes.mjs";
import { makePipelineKey } from "../worker/testlib/pipeline.mjs";
import { HistoryPipeline } from "./history_pipe.mjs";   // the fake pipeline + the page history (who, ↶ ↷ edit tasks)
import { makePage, pngSize } from "./png.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, "..", "..");
const WEB = path.join(REPO, "web");
const FONTS = path.join(REPO, "fonts");

// ---------------------------------------------------------------- options
const argv = process.argv.slice(2);
const opt = (name, d) => { const i = argv.indexOf(name); return i >= 0 ? argv[i + 1] : d; };
const extraEnv = {};
argv.forEach((a, i) => { if (a === "--env") { const [k, ...v] = String(argv[i + 1]).split("="); extraEnv[k] = v.join("="); } });
const BASE_PORT = Number(opt("--port", 0));
const PAGE_PORT = Number(opt("--page-port", 0));
const SEED_CREDITS = Number(opt("--credits", 10));
let PAY_ON = !argv.includes("--no-pay");
// STAND_SITE_PAGE=1 (--env, or in the stand's own environment, so any page test runs unchanged against it): the page at
// / is web/site.html, as the site serves it (deploy/make_release.py writes it; run that after changing a page file)
const SITE_PAGE = (extraEnv.STAND_SITE_PAGE || process.env.STAND_SITE_PAGE) === "1";

// ---------------------------------------------------------------- the clock (tests move it: links and tokens expire)
const clock = { offset: 0, now: () => Date.now() + clock.offset, s: () => (Date.now() + clock.offset) / 1000 };

// ---------------------------------------------------------------- servers (addresses known after listen)
const servers = {};
const origin = (k) => `http://127.0.0.1:${servers[k].address().port}`;
function listen(name, port, handler) {
  return new Promise((ok) => {
    const s = http.createServer((req, res) => handler(req, res).catch((e) => {
      console.error(`[${name}]`, e && e.stack ? e.stack : e);
      if (!res.headersSent) res.writeHead(500, { "Content-Type": "text/plain" });
      res.end("stand fault");
    }));
    servers[name] = s;
    s.listen(port, "127.0.0.1", ok);
  });
}
async function bodyOf(req) {
  const chunks = [];
  for await (const c of req) chunks.push(c);
  return Buffer.concat(chunks);
}
function send(res, status, body, headers = {}) {
  const buf = Buffer.isBuffer(body) ? body : Buffer.from(typeof body === "string" ? body : JSON.stringify(body));
  res.writeHead(status, { "Content-Type": typeof body === "string" || Buffer.isBuffer(body) ? "text/plain; charset=utf-8" : "application/json", ...headers });
  res.end(buf);
}

// ---------------------------------------------------------------- fakes
const r2 = new FakeR2();
const supa = new FakeSupabase();
supa.now = clock.now;
supa.noNotice = (extraEnv.STAND_ACK || process.env.STAND_ACK) !== "1";   // (STAND_ACK, above; /devstand/ack)
const signer = await makeSigner("ES256", "stand-key");
const users = new Map();    // email -> {id, email}
const mail = new Map();     // email -> {code, link}
const refresh = new Map();  // refresh token -> user id
const tasks = [];
let stallN = 0;            // /devstand/stall: the next n tasks wait for a free GPU ...
const stalled = [];        // ... here, until /devstand/unstall
let oauthFail = null;      // /devstand/oauth: {error, code, desc} for the next OAuth sign-ins, or null (they sign in)
// /devstand/soon: "opening soon" (GET /api/info features.opening_soon, the Worker's OPENING_SOON_ALLOW) and the sign-in
// service's sign-ups off (a new e-mail or Google user refused as Supabase Auth refuses it; known accounts sign in)
const soon = { on: false, signups: true };
const counts = { puts: 0, failedPuts: 0, picGets: 0, expired: 0, otp: 0 };
let failPuts = Number(extraEnv.STAND_FAIL_PUTS || 0);   // the first n uploads fail once (the page must try again)
const PUB_KEY = "sb_publishable_devstand";
const LINK_SECRET = randomBytes(16);

// ---------------------------------------------------------------- R2 presigned links, served by the "files" port
// the shipped fonts, from the repo's fonts/ (as the operator uploads them): put into the fake bucket when first asked;
// the page's are their WOFF2 copies in fonts/web/ (deploy/tools/put_fonts.sh)
async function standFont(key) {
  if (!key.startsWith("fonts/") || (await r2.head(key))) return;
  const name = path.basename(key), web = name.endsWith(".woff2");
  const f = path.join(FONTS, ...(web ? ["web", name] : [name]));
  if (fs.existsSync(f)) await r2.put(key, fs.readFileSync(f), { httpMetadata: { contentType: web ? "font/woff2" : "font/ttf" } });
}
class StandStore extends Store {
  constructor(bucket) { super(bucket, {}); }
  // the Worker streams /fonts/<file> from the bucket itself (index.js fontResponse)
  async object(key) { await standFont(key); return super.object(key); }
  async headObject(key) { await standFont(key); return super.headObject(key); }
  _link(method, key, expMs, type = "", len = "") {   // len: the body size a PUT must have (r2.js signs Content-Length)
    const sig = createHmac("sha256", LINK_SECRET).update(`${method}\n${key}\n${expMs}\n${type}\n${len}`).digest("hex");
    const p = key.split("/").map(encodeURIComponent).join("/");
    return `${origin("files")}/${p}?exp=${expMs}&ct=${encodeURIComponent(type)}${len !== "" ? `&len=${len}` : ""}&sig=${sig}`;
  }
  async putUrl(key, contentType, seconds, now, size) {
    return this._link("PUT", key, now + seconds * 1000, contentType, Number.isSafeInteger(size) ? String(size) : "");
  }
  async getUrl(key, seconds, now, { fresh = false } = {}) {   // like r2.js: rounded to the half hour unless fresh
    if (fresh) return this._link("GET", key, now + seconds * 1000);
    const t = Math.floor(now / 1800000) * 1800000;
    return this._link("GET", key, t + (seconds + 1800) * 1000);
  }
}
const store = new StandStore(r2);

async function files(req, res) {
  const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Expose-Headers": "ETag" };
  if (req.method === "OPTIONS")
    return send(res, 204, "", { ...cors, "Access-Control-Allow-Methods": "GET, PUT, HEAD", "Access-Control-Allow-Headers": "Content-Type", "Access-Control-Max-Age": "600" });
  const u = new URL(req.url, origin("files"));
  const key = u.pathname.slice(1).split("/").map(decodeURIComponent).join("/");
  const exp = Number(u.searchParams.get("exp")), type = u.searchParams.get("ct") || "", len = u.searchParams.get("len") || "";
  const want = createHmac("sha256", LINK_SECRET).update(`${req.method === "HEAD" ? "GET" : req.method}\n${key}\n${exp}\n${type}\n${len}`).digest("hex");
  if (u.searchParams.get("sig") !== want) return send(res, 403, "SignatureDoesNotMatch", cors);
  if (!(exp > clock.now())) { counts.expired++; return send(res, 403, "Request has expired", cors); }
  if (req.method === "PUT") {
    if ((req.headers["content-type"] || "") !== type) return send(res, 403, "SignatureDoesNotMatch (Content-Type)", cors);
    if (failPuts > 0) { failPuts--; counts.failedPuts++; await bodyOf(req); return send(res, 500, "InternalError (the stand's made-up failure)", cors); }
    const body = await bodyOf(req);
    if (len !== "" && body.length !== Number(len)) return send(res, 403, "SignatureDoesNotMatch (Content-Length)", cors);
    const o = await r2.put(key, body, { httpMetadata: { contentType: type } });
    counts.puts++;
    return send(res, 200, "", { ...cors, ETag: o.httpEtag });
  }
  await standFont(key);
  const o = await r2.get(key);
  if (!o) return send(res, 404, "NoSuchKey", cors);
  if (key.includes("/out/") || key.includes("/src/")) counts.picGets++;
  const bytes = Buffer.from(await o.arrayBuffer());
  return send(res, 200, req.method === "HEAD" ? Buffer.alloc(0) : bytes,
    { ...cors, "Content-Type": o.httpMetadata?.contentType || "application/octet-stream", "Cache-Control": "private, max-age=3600" });
}

// ---------------------------------------------------------------- fake Supabase Auth (/auth/v1) + REST (/rest/v1)
const userIdOf = (email) => {
  const h = createHash("sha256").update(email.toLowerCase()).digest("hex");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20, 32)}`;
};
function userFor(email) {
  email = String(email).toLowerCase();
  if (!users.has(email)) {
    const u = { id: userIdOf(email), email };
    users.set(email, u);
    // what the sign-up trigger (schema.sql) and the seed credits would give a new account
    supa.tables.profiles.push({ id: u.id, plan: "free" });
    if (SEED_CREDITS > 0) supa.tables.credits_ledger.push({ id: ++supa.seq, user_id: u.id, delta: SEED_CREDITS, reason: "seed", ref: `seed:${u.id}`, created_at: new Date(clock.now()).toISOString() });
  }
  return users.get(email);
}
// sid = the sign-in session (Supabase's session_id claim): a refresh keeps it; a sign-out with ?scope=local ends only it
const sessionOf = new Map();   // refresh token -> session id
async function session(u, sid = randomBytes(8).toString("hex")) {
  const now = Math.floor(clock.s());
  const access_token = await signer.sign({ sub: u.id, aud: "authenticated", iss: `${origin("auth")}/auth/v1`, exp: now + 3600, iat: now, email: u.email, role: "authenticated", session_id: sid });
  const refresh_token = randomBytes(12).toString("hex");
  refresh.set(refresh_token, u.id);
  sessionOf.set(refresh_token, sid);
  return { access_token, token_type: "bearer", expires_in: 3600, expires_at: now + 3600, refresh_token, user: { id: u.id, email: u.email } };
}
// PKCE as supabase/auth speaks it (internal/api/pkce.go, token.go, verify.go, models/flow_state.go; read 2026-12-18):
// code_challenge + code_challenge_method (s256 | plain) on /otp and /authorize; the e-mail link (its token "pkce_…") and
// the provider come back to redirect_to with ?code=<auth code>; POST /token?grant_type=pkce {auth_code, code_verifier}
// gives the session once, within 300 s (an existing account's link: from its click; a new account's link and a
// provider's: from the request; the stand's clock). Without code_challenge: the implicit flow, the session in the fragment.
const flows = new Map();   // auth code -> {challenge, method, email, from (ms)}
const FLOW_S = 300;
// the e-mail's code and link: 1 hour from the request (Email OTP Expiration 3600, deploy/RUNBOOK.md E4; the stand's clock)
const OTP_S = 3600;
const otpPast = (m) => clock.now() > (m.at || 0) + OTP_S * 1000;
function pkceParams(challenge, method) {   // null = the implicit flow; {error} = refused, as the service refuses it
  challenge = String(challenge || ""); method = String(method || "");
  if (!challenge && !method) return null;
  if (!challenge || !method) return { error: "PKCE flow requires code_challenge_method and code_challenge" };
  if (challenge.length < 43 || challenge.length > 128 || !/^[a-zA-Z._~0-9-]+$/.test(challenge)) return { error: "code challenge has to be between 43 and 128 characters" };
  const m = method.toLowerCase();
  if (m !== "s256" && m !== "plain") return { error: "Invalid code_challenge_method" };
  return { challenge, method: m };
}
const withCode = (back, code) => { const to = new URL(back); to.searchParams.set("code", code); return String(to); };
function newFlow(pk, email, from) { const ac = randomBytes(16).toString("hex"); flows.set(ac, { ...pk, email, from }); return ac; }
const fragment = (s) => new URLSearchParams({ access_token: s.access_token, expires_at: String(s.expires_at), expires_in: "3600",
  refresh_token: s.refresh_token, token_type: "bearer", type: "magiclink" }).toString();

async function auth(req, res) {
  const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "apikey, authorization, content-type, x-client-info",
    "Access-Control-Allow-Methods": "GET, POST, PATCH, OPTIONS" };
  if (req.method === "OPTIONS") return send(res, 204, "", cors);
  const u = new URL(req.url, origin("auth"));
  const p = u.pathname;
  const raw = await bodyOf(req);
  if (p === "/auth/v1/.well-known/jwks.json") return send(res, 200, { keys: [signer.jwk] }, cors);
  if (p.startsWith("/rest/v1/")) {   // only the Worker (through fakeFetch) uses REST; kept here for looking at by hand
    const r = await supa.handle(u.toString(), { method: req.method, headers: { Prefer: req.headers.prefer || "" }, body: raw.length ? raw.toString() : undefined });
    return send(res, r.status, Buffer.from(await r.arrayBuffer()), { ...cors, "Content-Type": "application/json" });
  }
  if (req.method === "GET" && p === "/auth/v1/verify") {   // the service's own link ({{ .ConfirmationURL }}; not in our e-mails)
    const email = [...mail].find(([, m]) => m.linkToken === u.searchParams.get("token") && !otpPast(m))?.[0];
    const back = u.searchParams.get("redirect_to") || origin("page") + "/";
    if (!email) { res.writeHead(303, { Location: `${back}#error=access_denied&error_description=${encodeURIComponent("Email link is invalid or has expired")}` }); return res.end(); }
    const m = mail.get(email);
    m.linkToken = null; m.code = null;   // one token behind the code and the link: either use ends both
    if (m.pkce) {   // PKCE: an auth code in redirect_to's query, no session in the address
      res.writeHead(303, { Location: withCode(back, newFlow(m.pkce, email, m.pkce.signup ? m.pkce.at : clock.now())) });
      userFor(email);
      return res.end();
    }
    res.writeHead(303, { Location: `${back}#${fragment(await session(userFor(email)))}` });
    return res.end();
  }
  if (req.method === "GET" && p === "/auth/v1/authorize") {   // the OAuth provider signs in a made-up user at once
    const back = u.searchParams.get("redirect_to") || origin("page") + "/";
    if (u.searchParams.get("provider") !== "google") { res.writeHead(303, { Location: `${back}#error=validation_failed&error_description=Unsupported+provider` }); return res.end(); }
    const pk = pkceParams(u.searchParams.get("code_challenge"), u.searchParams.get("code_challenge_method"));
    if (pk?.error) return send(res, 400, { code: 400, error_code: "validation_failed", msg: pk.error }, cors);
    if (oauthFail) {   // as supabase/auth internal/api/external.go redirectErrors (a provider's error: OAuthError): the query
      // gets error, error_code when there is one and error_description even when empty; the fragment the set ones + sb
      const to = new URL(back), hq = new URLSearchParams();
      for (const [k, v] of [["error", oauthFail.error], ["error_code", oauthFail.code], ["error_description", oauthFail.desc]]) {
        if (v || k === "error_description") to.searchParams.set(k, v);
        if (v) hq.set(k, v);
      }
      hq.set("sb", "");
      if (!oauthFail.queryOnly) to.hash = String(hq);   // queryOnly: once the service drops the fragment's copy
      res.writeHead(302, { Location: String(to) });
      return res.end();
    }
    if (!soon.signups && !users.has("google-user@example.test")) {   // sign-ups off: a new user, as supabase/auth answers it
      const to = new URL(back), e = [["error", "access_denied"], ["error_code", "signup_disabled"], ["error_description", "Signups not allowed for this instance"]];
      for (const [k, v] of e) to.searchParams.set(k, v);
      to.hash = String(new URLSearchParams([...e, ["sb", ""]]));
      res.writeHead(302, { Location: String(to) });
      return res.end();
    }
    if (pk) { res.writeHead(303, { Location: withCode(back, newFlow(pk, "google-user@example.test", clock.now())) }); return res.end(); }
    res.writeHead(303, { Location: `${back}#${fragment(await session(userFor("google-user@example.test")))}` });
    return res.end();
  }
  if (req.headers.apikey !== PUB_KEY) return send(res, 401, { message: "No API key found in request" }, cors);
  let body = {};
  try { body = raw.length ? JSON.parse(raw.toString()) : {}; } catch (e) { return send(res, 400, { msg: "bad json" }, cors); }
  if (req.method === "POST" && p === "/auth/v1/otp") {
    if (!/^\S+@\S+\.\S+$/.test(body.email || "")) return send(res, 400, { code: 400, error_code: "validation_failed", msg: "Unable to validate email address: invalid format" }, cors);
    // sign-ups off: an address without an account gets no mail (Supabase Auth: 422 otp_disabled)
    if (!soon.signups && !users.has(body.email.toLowerCase())) return send(res, 422, { code: 422, error_code: "otp_disabled", msg: "Signups not allowed for otp" }, cors);
    const pk = pkceParams(body.code_challenge, body.code_challenge_method);
    if (pk?.error) return send(res, 400, { code: 400, error_code: "validation_failed", msg: pk.error }, cors);
    const code = String(100000 + Math.floor(Math.random() * 900000)), linkToken = (pk ? "pkce_" : "") + randomBytes(10).toString("hex");
    const back = u.searchParams.get("redirect_to") || origin("page") + "/";
    const signup = !users.has(body.email.toLowerCase());
    // link: as our e-mails carry it (deploy/EMAIL_TEMPLATES.md: {{ .RedirectTo }}#token_hash={{ .TokenHash }}&type=email);
    // confirmationURL: the service's own link ({{ .ConfirmationURL }}), which anyone can still get and forward
    mail.set(body.email.toLowerCase(), { code, linkToken, at: clock.now(), link: `${back}#token_hash=${linkToken}&type=email`,
      confirmationURL: `${origin("auth")}/auth/v1/verify?token=${linkToken}&type=${signup ? "signup" : "magiclink"}&redirect_to=${encodeURIComponent(back)}`,
      ...(pk ? { pkce: { ...pk, signup, at: clock.now() } } : {}) });
    counts.otp++;
    return send(res, 200, {}, cors);
  }
  if (req.method === "POST" && p === "/auth/v1/verify" && body.token_hash !== undefined) {   // our e-mails' link (sessLoad)
    // as supabase/auth verify.go: token_hash with the type only; type email finds the sign-up's or the sign-in's token
    if (body.token || body.email || body.phone || body.redirect_to) return send(res, 400, { code: 400, error_code: "validation_failed", msg: "Only the token_hash and type should be provided" }, cors);
    if (!["email", "signup", "magiclink"].includes(body.type)) return send(res, 400, { code: 400, error_code: "validation_failed", msg: "Invalid email verification type" }, cors);
    const email = [...mail].find(([, x]) => x.linkToken && x.linkToken === String(body.token_hash) && !otpPast(x))?.[0];
    if (!email) return send(res, 403, { code: 403, error_code: "otp_expired", msg: "Email link is invalid or has expired" }, cors);
    const m = mail.get(email);
    m.code = null; m.linkToken = null;   // one token behind the code and the link: either use ends both
    counts.verifyHash = (counts.verifyHash || 0) + 1;
    return send(res, 200, await session(userFor(email)), cors);
  }
  if (req.method === "POST" && p === "/auth/v1/verify") {
    const m = mail.get(String(body.email || "").toLowerCase());
    if (body.type !== "email" || !m || m.code !== String(body.token) || otpPast(m)) return send(res, 403, { code: 403, error_code: "otp_expired", msg: "Token has expired or is invalid" }, cors);
    m.code = null; m.linkToken = null;   // one token behind the code and the link: either use ends both
    return send(res, 200, await session(userFor(body.email)), cors);
  }
  if (req.method === "POST" && p === "/auth/v1/token" && u.searchParams.get("grant_type") === "pkce") {
    const ac = String(body.auth_code || ""), v = String(body.code_verifier || "");
    if (!ac || !v) return send(res, 400, { code: 400, error_code: "validation_failed", msg: "invalid request: both auth code and code verifier should be non-empty" }, cors);
    const f = flows.get(ac);
    if (!f) return send(res, 404, { code: 404, error_code: "flow_state_not_found", msg: "invalid flow state, no valid flow state found" }, cors);
    if (clock.now() > f.from + FLOW_S * 1000) return send(res, 422, { code: 422, error_code: "flow_state_expired", msg: "invalid flow state, flow state has expired" }, cors);
    const got = f.method === "plain" ? v : createHash("sha256").update(v).digest("base64url");
    if (got !== f.challenge) return send(res, 400, { code: 400, error_code: "bad_code_verifier", msg: "code challenge does not match previously saved code verifier" }, cors);
    flows.delete(ac); counts.pkce = (counts.pkce || 0) + 1;
    return send(res, 200, await session(userFor(f.email)), cors);
  }
  if (req.method === "POST" && p === "/auth/v1/token" && u.searchParams.get("grant_type") === "refresh_token") {
    const id = refresh.get(body.refresh_token);
    if (!id) return send(res, 400, { code: 400, error_code: "refresh_token_not_found", msg: "Invalid Refresh Token: Refresh Token Not Found" }, cors);
    const sid = sessionOf.get(body.refresh_token);
    refresh.delete(body.refresh_token); sessionOf.delete(body.refresh_token);   // rotated (the session stays the same)
    return send(res, 200, await session([...users.values()].find((x) => x.id === id), sid), cors);
  }
  if (req.method === "POST" && p === "/auth/v1/logout") {
    // scope: global (Supabase's default) = every session of the user; local = this one; others = all but this one
    const claims = (() => { try { return JSON.parse(Buffer.from(String(req.headers.authorization || "").split(".")[1], "base64url")); } catch (e) { return {}; } })();
    const scope = u.searchParams.get("scope") || "global";
    for (const [t, id] of refresh) {
      if (id !== claims.sub) continue;
      const mine = sessionOf.get(t) === claims.session_id;
      if (scope === "global" || (scope === "local" && mine) || (scope === "others" && !mine)) { refresh.delete(t); sessionOf.delete(t); }
    }
    counts.logouts = [...(counts.logouts || []), scope];
    return send(res, 204, "", cors);
  }
  return send(res, 404, { msg: "not in the stand" }, cors);
}

// ---------------------------------------------------------------- fake Modal: the encrypted pipeline (testlib/pipeline.mjs)
// The pipeline key pair is made here at start (WebCrypto, the private half not extractable); its public half goes into
// GET /api/info features.crypto and the first printed line. The pipeline opens each envelope against the time the task
// arrived (CRYPTO_FORMAT §9.3), so the stand's clock control ages envelopes as a queue would.
const MODAL_URL = "https://stand.modal.test/start";
const STEP_MS = Number(extraEnv.STAND_STEP_MS || 350);
const GPU = extraEnv.STAND_GPU || "";
const PIPE_KEY = GPU ? await (await fetch(GPU + "/key")).json() : await makePipelineKey();
// The page seals only to a key its own release pins (web/pipeline_keys.json): the stand serves that file holding
// PIPE_KEY. OTHER_KEY is a second pair nobody pins: POST /devstand/pipekey?other=1 makes GET /api/info (and the Worker's
// envelope check) name it, as a Worker that hands out its own key would; ?other=0 goes back.
const OTHER_KEY = await makePipelineKey();
let pipeOther = false;
const PINNED = JSON.stringify({ v: 1, keys: [{ kid: PIPE_KEY.kid, pub: PIPE_KEY.pub }] });
const pipe = new HistoryPipeline({
  r2, keys: [PIPE_KEY], nowS: () => clock.s(), stepMs: STEP_MS, build: "devstand",
  picture: (w, h, mark) => makePage(w, h, [210, 228, 250], mark), size: (bytes) => pngSize(bytes),
  // STAND_LEFT=<n>: each lettered page's leftover check finds n made-up pieces (left_list in the sealed detail); unset =
  // a GPU job without the list (POST /devstand/left?n=<n> | ?n=off changes it while running)
  leftPieces: extraEnv.STAND_LEFT != null && extraEnv.STAND_LEFT !== "" ? Number(extraEnv.STAND_LEFT) : null,
  letterSvg: extraEnv.AGENT_SVG === "1",   // (as the real job's [agent] letter_svg: an agent's SVG lettering is taken)
});

// STAND_GPU: the project's objects as they are now and the task go there; what the job stored and removed comes back
async function gpuRun(task) {
  const objects = {};
  for (const root of ["ch", "in"]) for (const k of r2.keys(`${root}/${task.user}/${task.job}/`)) objects[k] = Buffer.from(r2.objects.get(k).bytes).toString("base64");
  const r = await (await fetch(GPU + "/run", { method: "POST", body: JSON.stringify({ task, objects }) })).json();
  for (const [k, b] of Object.entries(r.put)) await r2.put(k, Buffer.from(b, "base64"));
  await r2.delete(r.del);
  pipe.runs.push({ job: task.job, action: task.action, ok: r.ok, code: r.code, light: r.light });
}
const runTask = (task) => (GPU ? gpuRun(task) : pipe.run(task));

// ---------------------------------------------------------------- the Worker
const INFO0 = JSON.parse(fs.readFileSync(path.join(REPO, "deploy", "worker", "info.json"), "utf8"));
const info = JSON.parse(JSON.stringify(INFO0));
// a made-up Polar product id (a UUID): the pack CREDIT_PACKS knows
const DEV_PRODUCT = "00000000-0000-4000-8000-000000003500";
// made-up Polar Checkout Links, the sandbox's and (PAY_LIVE) a live one (the page takes https links on any host;
// build_info.py takes polar.sh hosts only): tests/ui_cloud.js answers it; a click by hand would open Polar's real site
// with a link that does not exist
const DEV_POLAR_LINK = "https://sandbox.polar.sh/polar_cl_devstandmadeup0000000000";
const DEV_POLAR_LIVE = "https://buy.polar.sh/polar_cl_devstandmadeup0000000000";
let PAY_LIVE = false;   // POST /devstand/pay?live=1: real payments (GET /api/info features.seller_front; seller.js payLive)
function payInfo() {
  if (!PAY_ON) return {};
  // Polar: its Checkout Link, in a new window
  return {
    polar: { packs: [{ credits: 3500, link: PAY_LIVE ? DEV_POLAR_LIVE : DEV_POLAR_LINK, label: "$14.99" }] },
  };
}
function setInfo() {
  const k = pipeOther ? OTHER_KEY : PIPE_KEY;
  info.features = { ...INFO0.features, signin: { provider: "supabase", url: origin("auth"), key: PUB_KEY, providers: ["google"] },
    legal: true, pay: payInfo(), crypto: { v: 1, pipeline: { kid: k.kid, pub: k.pub }, build: "devstand" },
    ...(soon.on ? { opening_soon: true } : {}) };
}
const fakeFetch = async (url, init = {}) => {
  const u = String(url);
  const SUPA = origin("auth");
  if (u === `${SUPA}/auth/v1/.well-known/jwks.json`) return new Response(JSON.stringify({ keys: [signer.jwk] }), { status: 200 });
  if (u.startsWith(`${SUPA}/rest/v1/`)) return supa.handle(u, init);
  if (u.startsWith(`${SUPA}/auth/v1/admin/`)) return supa.handleAdmin(u, init);
  if (u === MODAL_URL) {
    const task = JSON.parse(init.body);
    tasks.push(task);
    if (stallN > 0) { stallN--; stalled.push(task); }   // (taken, as Modal takes it; no container runs it yet)
    else runTask(task).catch((e) => console.error("[pipeline]", e && e.name, e && e.code));
    return new Response(JSON.stringify({ ok: true, call: `fc-stand-${tasks.length}` }), { status: 200 });
  }
  // the contact box (deploy/worker/src/contact.js): Turnstile's siteverify passes a token made by the test's own
  // stand-in for Turnstile's script ("stand-ok-…"); SES's SendEmail keeps the mail in this process (GET
  // /devstand/contact_mails), nothing is sent
  // (the opening alert's widget: a "stand-ok-waitlist-…" token, or the dummy token of Cloudflare's test site keys, passes
  // with its action "waitlist"; Resend's send keeps the mail in this process: GET /devstand/waitlist_mails)
  if (u === "https://challenges.cloudflare.com/turnstile/v0/siteverify") {
    const token = new URLSearchParams(String(init.body || "")).get("response") || "";
    const ok = /^stand-ok-/.test(token) || token === "XXXX.DUMMY.TOKEN.XXXX";
    const action = /^stand-ok-waitlist-/.test(token) || token === "XXXX.DUMMY.TOKEN.XXXX" ? "waitlist" : "contact";
    return new Response(JSON.stringify(ok ? { success: true, action, hostname: new URL(origin("api")).hostname }
      : { success: false, "error-codes": ["invalid-input-response"] }), { status: 200 });
  }
  if (u === "https://api.resend.com/emails") {
    const m = JSON.parse(init.body);
    waitlistMails.push({ keyed: /^Bearer re_/.test(String(init.headers?.Authorization || "")), from: m.from, to: m.to, reply_to: m.reply_to,
      subject: m.subject, html: m.html, text: m.text, headers: m.headers || {} });
    return new Response(JSON.stringify({ id: `stand-wl-${waitlistMails.length}` }), { status: 200 });
  }
  if (/^https:\/\/email\.[a-z0-9-]+\.amazonaws\.com\/v2\/email\/outbound-emails$/.test(u)) {
    contactMails.push({ url: u, signed: /^AWS4-HMAC-SHA256 Credential=/.test(String(init.headers?.Authorization || "")), mail: JSON.parse(init.body) });
    return new Response(JSON.stringify({ MessageId: `stand-${contactMails.length}` }), { status: 200 });
  }
  throw new Error(`the stand has no outside world: ${u}`);
};
const contactMails = [];
const waitlistMails = [];
let env;
const handle = makeApp({ fetch: fakeFetch, now: clock.now, info, store });

async function api(req, res) {
  const raw = await bodyOf(req);
  const headers = new Headers();
  for (const [k, v] of Object.entries(req.headers)) if (v !== undefined) headers.set(k, Array.isArray(v) ? v.join(", ") : v);
  const request = new Request(origin("api") + req.url, { method: req.method, headers, body: ["GET", "HEAD"].includes(req.method) ? undefined : raw });
  const resp = await handle(request, env);
  const h = {};
  resp.headers.forEach((v, k) => { h[k] = v; });
  res.writeHead(resp.status, h);
  res.end(Buffer.from(await resp.arrayBuffer()));
}

// ---------------------------------------------------------------- the page (web/) + the stand's control routes
const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8", ".json": "application/json", ".webp": "image/webp",
  ".svg": "image/svg+xml", ".png": "image/png", ".woff2": "font/woff2" };   // .webp: the samples (web/showcase/)
function webFile(rel) {
  const f = path.resolve(WEB, rel);
  if (!f.startsWith(WEB + path.sep) || !fs.existsSync(f) || !fs.statSync(f).isFile()) return null;
  return f;
}
const snaps = new Map();   // POST /devstand/snap: name -> [[R2 key, bytes, contentType]] (an older version served again)

async function page(req, res) {
  const u = new URL(req.url, origin("page"));
  const p = u.pathname, q = u.searchParams;
  if (p.startsWith("/devstand/")) {
    if (p === "/devstand/mail") return send(res, 200, mail.get(String(q.get("email") || "").toLowerCase()) || {});
    if (p === "/devstand/clock") { clock.offset += Number(q.get("advance") || 0) * 1000; return send(res, 200, { offset: clock.offset / 1000 }); }
    if (p === "/devstand/pay") { PAY_ON = q.get("on") !== "0"; if (q.has("live")) PAY_LIVE = q.get("live") === "1"; setInfo(); return send(res, 200, { pay: info.features.pay }); }
    if (p === "/devstand/pay_refs") return send(res, 200, { refs: supa.tables.pay_refs.map((r) => ({ ref: r.ref, user_id: r.user_id, provider: r.provider })) });
    if (p === "/devstand/revoke") {
      const id = userIdOf(String(q.get("email") || ""));
      for (const [t, uid] of refresh) if (uid === id) refresh.delete(t);
      return send(res, 200, { ok: true });
    }
    if (p === "/devstand/account") {   // set an account's bought credits and the free pages used this month
      const id = userFor(String(q.get("email") || "")).id;
      if (q.has("credits")) {
        const delta = Number(q.get("credits")) - supa.balance(id);
        if (delta) supa.tables.credits_ledger.push({ id: ++supa.seq, user_id: id, delta, reason: "stand", ref: `stand:${supa.seq}`, created_at: new Date(clock.now()).toISOString() });
      }
      if (q.has("free_used")) {
        // (each rule has its own month's allowance: free pages (unit page) or free credits (unit credit; the
        // default while the stand runs BOX_BILLING=1))
        const unit = q.get("unit") === "credit" || (!q.has("unit") && boxOn(env)) ? "credit" : "page";
        supa.tables.jobs = supa.tables.jobs.filter((j) => !(j.user_id === id && j.id === "stand-free"));
        supa.tables.jobs.push({ user_id: id, id: "stand-free", status: "settled", free_used: Number(q.get("free_used")), free_held: 0,
          created_at: new Date(clock.now()).toISOString(), ...(unit === "credit" ? { unit } : {}) });
      }
      return send(res, 200, { ok: true, balance: supa.balance(id) });
    }
    if (p === "/devstand/buy") {   // a made-up purchase as a payment webhook records it: credits, the price paid, the day
      const id = userFor(String(q.get("email") || "")).id;
      const order = String(q.get("order") || `ord_stand_${supa.seq + 1}`).replace(/[^A-Za-z0-9_.:-]/g, "").slice(0, 90);
      const when = new Date(clock.now() - Number(q.get("days_ago") || 0) * 86400000).toISOString();
      supa.tables.credits_ledger.push({ id: ++supa.seq, user_id: id, delta: Number(q.get("credits") || 0), reason: "purchase:polar",
        ref: `polar:${order}`, created_at: when, amount_minor: q.has("price") ? Number(q.get("price")) : null,
        currency: q.has("currency") ? String(q.get("currency")) : null,
        country: /^[A-Z]{2}$/.test(q.get("country") || "") ? q.get("country") : null });
      return send(res, 200, { ok: true, order, balance: supa.balance(id) });
    }
    if (p === "/devstand/state")
      return send(res, 200, { tasks: tasks.map(({ envelope, ...t }) => ({ ...t, sealed: !!envelope })), runs: pipe.runs, counts, keys: r2.keys(),
        pay: info.features.pay, clock: clock.offset / 1000, hints: pipe.hints || [] });   // (hints: what each 🈂 line sent again carried, history_pipe.mjs)
    if (p === "/devstand/object") {   // ?key=<R2 key>: the stored bytes as they are (tests check that they are sealed)
      const o = await r2.get(String(q.get("key") || ""));
      return o ? send(res, 200, Buffer.from(await o.arrayBuffer()), { "Content-Type": "application/octet-stream" }) : send(res, 404, "no such object");
    }
    if (p === "/devstand/pipekey") { pipeOther = q.get("other") === "1"; setInfo(); return send(res, 200, { kid: info.features.crypto.pipeline.kid, pinned: PIPE_KEY.kid }); }
    if (p === "/devstand/snap") {   // ?op=save|put&name=…&key=<R2 key>… : keep objects as they are now, or put a kept set back
      const name = String(q.get("name") || "");
      if (q.get("op") === "save") {
        const kept = [];
        for (const k of q.getAll("key")) { const o = await r2.get(k); if (o) kept.push([k, Buffer.from(await o.arrayBuffer()), o.httpMetadata?.contentType || ""]); }
        snaps.set(name, kept);
        return send(res, 200, { kept: kept.map(([k]) => k) });
      }
      const kept = snaps.get(name) || [];
      for (const [k, b, type] of kept) await r2.put(k, b, { httpMetadata: { contentType: type } });
      return send(res, 200, { put: kept.map(([k]) => k) });
    }
    if (p === "/devstand/copy") {   // ?from=<R2 key>&to=<R2 key>: a stored object put under another name (a swapped object)
      const o = await r2.get(String(q.get("from") || ""));
      if (!o) return send(res, 404, "no such object");
      await r2.put(String(q.get("to") || ""), Buffer.from(await o.arrayBuffer()), { httpMetadata: { contentType: o.httpMetadata?.contentType || "" } });
      return send(res, 200, { ok: true });
    }
    if (p === "/devstand/fail_lines") {   // ?pages=<page,page>: the translator does not bring these pages' marked lines in the next many-page edit
      pipe.failLines = String(q.get("pages") || "").split(",").filter(Boolean);
      return send(res, 200, { fail_lines: pipe.failLines });
    }
    if (p === "/devstand/fail_lettering") {   // ?n=<count>: the next n multi-page edits stop after their lines were written
      pipe.failLettering = Math.max(0, Math.min(100, Math.floor(Number(q.get("n") ?? 1)) || 0));
      return send(res, 200, { fail_lettering: pipe.failLettering });
    }
    if (p === "/devstand/fail_back") {   // ?n=<count>[&hold=1] | ?go=1: the next n multi-page edits fail after their first page
      if (q.has("n")) {
        pipe.failBack = Math.max(0, Math.min(100, Math.floor(Number(q.get("n"))) || 0));
        pipe.backHold = null;
        if (q.get("hold") === "1") { const h = { held: false }; h.until = new Promise((ok) => { h.go = ok; }); pipe.backHold = h; }
      }
      const held = !!pipe.backHold?.held;
      if (q.get("go") === "1") { pipe.backHold?.go(); pipe.backHold = null; }
      return send(res, 200, { fail_back: pipe.failBack, held });
    }
    if (p === "/devstand/lose_saved") {   // ?n=<count>: the next n ↶ / ↷ on the light class find no saved copy (history_pipe.mjs)
      pipe.loseSaved = Math.max(0, Math.min(100, Math.floor(Number(q.get("n") ?? 1)) || 0));
      return send(res, 200, { lose_saved: pipe.loseSaved });
    }
    if (p === "/devstand/stall") {   // ?n=<count>: the next n tasks wait for a free GPU until /devstand/unstall
      stallN = Math.max(0, Math.min(100, Math.floor(Number(q.get("n") ?? 1)) || 0));
      return send(res, 200, { stall: stallN, waiting: stalled.length });
    }
    if (p === "/devstand/oauth") {   // ?error=&code=&desc=: the next OAuth sign-ins come back with that error (none: sign in)
      oauthFail = q.get("error") ? { error: q.get("error"), code: q.get("code") || "", desc: q.get("desc") || "",
        queryOnly: q.get("only") === "query" } : null;
      return send(res, 200, { oauth_fail: oauthFail });
    }
    // ?on=0|1&allow=<e-mail,…>&signups=0|1&make=<e-mail,…>: "opening soon" (features.opening_soon; OPENING_SOON_ALLOW =
    // the ids of the allow e-mails, whose accounts are made now, as the operator makes them), the sign-in service's
    // sign-ups, more accounts made now (not on the list); the page reads /api/info again at its next load
    if (p === "/devstand/soon") {
      if (q.has("on")) soon.on = q.get("on") === "1";
      if (q.has("signups")) soon.signups = q.get("signups") !== "0";
      const list = (k) => String(q.get(k) || "").split(",").map((s) => s.trim().toLowerCase()).filter(Boolean);
      for (const e of [...list("allow"), ...list("make")]) userFor(e);
      if (q.has("allow")) env.OPENING_SOON_ALLOW = list("allow").map(userIdOf).join(",");
      setInfo();
      return send(res, 200, { opening_soon: !!info.features.opening_soon, signups: soon.signups, allow: env.OPENING_SOON_ALLOW || "" });
    }
    if (p === "/devstand/ack") {   // ?on=0|1: the database with or without the first project's acknowledgement (STAND_ACK)
      if (q.has("on")) supa.noNotice = q.get("on") !== "1";
      return send(res, 200, { ack: !supa.noNotice });
    }
    if (p === "/devstand/unstall") {   // the waiting tasks run now
      const run = stalled.splice(0);
      (async () => { for (const t of run) await runTask(t).catch((e) => console.error("[pipeline]", e && e.name, e && e.code)); })();   // (one after another, as a project's tasks do)
      return send(res, 200, { ran: run.length });
    }
    if (p === "/devstand/speaks") {   // ?lang=<code>|: the language the made-up pages speak ("" = the chosen one)
      pipe.speaks = q.get("lang") || "";
      return send(res, 200, { speaks: pipe.speaks });
    }
    if (p === "/devstand/hy4") {   // ?down=1|0&after=<pages>: Hy4 cannot be reached (an Hy4 project's run pauses, hy4_down)
      pipe.hy4Down = q.get("down") === "1";
      if (q.get("after") != null) pipe.hy4DownAfter = Math.max(0, Math.min(100, Math.floor(Number(q.get("after"))) || 0));
      return send(res, 200, { hy4_down: pipe.hy4Down, after: pipe.hy4DownAfter });
    }
    if (p === "/devstand/left") {   // ?n=<count>: the leftover pieces each page lettered from now on has; ?n=off: no list
      const v = String(q.get("n") ?? "off");
      pipe.leftPieces = v === "off" ? null : Math.max(0, Math.min(40, Math.floor(Number(v)) || 0));
      return send(res, 200, { left: pipe.leftPieces });
    }
    if (p === "/devstand/relay") {
      // ?pair=http://127.0.0.1:<port>/<path>: the API Worker's service binding RELAY_PAIR (the relay's Pairing entrypoint,
      // deploy/relay/src/worker.js) as a POST of {user, exp, hash} to a test's relay in its own process
      // (deploy/relay/testlib/pairhttp.mjs); no pair: no binding (POST /api/agent/pair: 503 agent_unpaired, as a service
      // without the relay). Only an address on this machine.
      const to = String(q.get("pair") || "");
      if (!to) { delete env.RELAY_PAIR; return send(res, 200, { pair: null }); }
      if (!/^http:\/\/127\.0\.0\.1:\d{1,5}\/[A-Za-z0-9_\/-]*$/.test(to)) return send(res, 400, "only http://127.0.0.1:<port>/<path>");
      env.RELAY_PAIR = {
        pair: async (x) => {
          const r = await fetch(to, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(x) });
          if (r.status !== 200) throw new Error("pairing refused");
          return r.json();
        },
      };
      return send(res, 200, { pair: to });
    }
    if (p === "/devstand/env") {   // ?name=<a Worker [vars] entry>&value=…: changed while the stand runs (no value: back to unset)
      const k = String(q.get("name") || "");
      // (MULTI_PAGE_EDITS: /api/info features.edits on "1"; the stand's pipeline knows the multi-page edit either way;
      // ADD_TEXT_BOX: features.addbox on "1"; the stand's pipeline knows the added box either way;
      // WHY_FIRST: features.why_first on "1": the "Why Willtoon?" window comes by itself on a first visit)
      // (CONTACT_TO, CONTACT_FROM, SES_REGION, TURNSTILE_SITEKEY: the contact box's public settings; its three secrets
      // are always set here with made-up values, so these four decide: no CONTACT_TO = no Contact entry, CONTACT_TO
      // alone = a mailto: link, all four = the box)
      // (WAITLIST_FROM: the opening alert's sender; with CONTACT_TO and TURNSTILE_SITEKEY, its form shows while opening soon)
      const CONTACT_VARS = ["CONTACT_TO", "CONTACT_FROM", "SES_REGION", "TURNSTILE_SITEKEY", "WAITLIST_FROM"];
      // (SELLER_NAME, SELLER_ADDRESS, SELLER_PHONE: the Korean terms page's seller box, with SELLER_BUSINESS and
      // SELLER_REG_NO the Korean pages' bottom line; made-up values at start, no value = unset: GET /api/seller then
      // answers 503 seller_unset)
      const SELLER_VARS = ["SELLER_NAME", "SELLER_ADDRESS", "SELLER_PHONE", "SELLER_BUSINESS", "SELLER_REG_NO"];
      // (BOX_BILLING: projects added from then on are priced by their text boxes)
      if (!/^LIMIT_[A-Z_]+$/.test(k) && !/^PRICE_[A-Z0-9_]+$/.test(k) && !["MULTI_PAGE_EDITS", "ADD_TEXT_BOX", "WHY_FIRST", "BOX_BILLING", "PROJECT_FILE", "FREE_CREDITS_PER_MONTH"].includes(k)
          && !CONTACT_VARS.includes(k) && !SELLER_VARS.includes(k)) return send(res, 400, "only LIMIT_* and PRICE_* entries, MULTI_PAGE_EDITS, ADD_TEXT_BOX, WHY_FIRST, BOX_BILLING, PROJECT_FILE, FREE_CREDITS_PER_MONTH, the contact settings and the seller secrets");
      if (q.get("value")) env[k] = String(q.get("value")); else delete env[k];
      return send(res, 200, { [k]: env[k] ?? null });
    }
    if (p === "/devstand/contact_mails") return send(res, 200, contactMails);   // what the contact box's SES call would have mailed
    if (p === "/devstand/waitlist_mails") return send(res, 200, waitlistMails);   // what the opening alert's Resend calls would have mailed
    if (p === "/devstand/sample.png") return send(res, 200, makePage(Number(q.get("w") || 300), Number(q.get("h") || 420), [236, 232, 220], Number(q.get("n") || 0)), { "Content-Type": "image/png" });
    return send(res, 404, "no such stand route");
  }
  // as the site Worker (deploy/site) would serve it, with the API Worker's address in the meta tag
  // STAND_SITE_PAGE=1: / is web/site.html, the page the site serves (index.html with its files joined, written by
  // deploy/make_release.py; web/_redirects), and /index.html leads there; without it / is index.html, as in the repo
  if (SITE_PAGE && p === "/index.html") return send(res, 301, "", { Location: "/" + new URL(req.url, origin("page")).search });
  if (p === "/" || p === "/index.html") return send(res, 200, withApi(path.join(WEB, SITE_PAGE ? "site.html" : "index.html")), { "Content-Type": TYPES[".html"], "Cache-Control": "no-cache" });
  // a landing page (/ko/, as the site serves it, with the API's address in its seller line); with /devstand/soon on, its "opening soon" line shown, as a release
  // made with deploy/make_release.py --opening-soon shows it
  const land = /^\/([a-z]{2}(?:-[a-z]+)?)\/$/.exec(p), landFile = land && webFile(`${land[1]}/index.html`);
  if (landFile) {
    const html = withApi(landFile);
    return send(res, 200, soon.on ? html.replace(/<!--soon (.*?) \/soon-->/gs, "<!--soon-->$1<!--/soon-->") : html, { "Content-Type": TYPES[".html"], "Cache-Control": "no-cache" });
  }
  // the terms page with the API's address in its seller box (data-seller-api, as RUNBOOK P1 sets it); /legal/terms as the
  // site serves it without .html
  if (p === "/legal/terms.html" || p === "/legal/terms") return send(res, 200, withApi(path.join(WEB, "legal", "terms.html")), { "Content-Type": TYPES[".html"], "Cache-Control": "no-cache" });
  // the stand's own pinned key (the repo's web/pipeline_keys.json is empty; a deploy writes the real key in)
  if (p === "/static/pipeline_keys.json" || p === "/pipeline_keys.json") return send(res, 200, PINNED, { "Content-Type": TYPES[".json"], "Cache-Control": "no-cache" });
  // web/_redirects: /static/* is the root on the site (Cloudflare applies the rewrite)
  const rel = p.startsWith("/static/") ? p.slice(8) : p.slice(1);
  const f = webFile(decodeURIComponent(rel));
  if (!f || path.basename(f).startsWith("_")) return send(res, 404, "not found");
  // with an ETag, as the site sends one: a browser that holds the file asks again with If-None-Match and gets a 304
  // while the file is unchanged (how a file without a rule of its own in web/_headers is answered on the site)
  const body = fs.readFileSync(f);
  const hdrs = { "Content-Type": TYPES[path.extname(f)] || "application/octet-stream", "Cache-Control": siteCache(p),
    ETag: `"${createHash("sha256").update(body).digest("hex").slice(0, 32)}"` };
  if (req.headers["if-none-match"] === hdrs.ETag) return send(res, 304, "", hdrs);
  return send(res, 200, body, hdrs);
}
// the Cache-Control web/_headers gives a path, as the site applies it (deploy/make_release.py TEMPLATE: a sample's
// pictures are kept an hour); its patterns as Cloudflare reads them (exact characters, one "*", ":name" = one path part;
// two rules' values joined); a path no rule names: "no-cache", so the stand always serves the files as they are now
function siteCache(p) {
  let text;
  try { text = fs.readFileSync(path.join(WEB, "_headers"), "utf8"); } catch (e) { return "no-cache"; }
  let on = false, cc = "";
  for (const line of text.split("\n")) {
    if (!line.trim() || line.trim().startsWith("#")) continue;
    if (!/^\s/.test(line)) {
      const rx = line.trim().split(/(\*|:[A-Za-z]\w*)/).map((x) => (x === "*" ? ".*" : /^:[A-Za-z]/.test(x) ? "[^/]+" : x.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"))).join("");
      on = new RegExp("^" + rx + "$").test(p);
      continue;
    }
    const m = /^\s+Cache-Control:\s*(.+)$/i.exec(line);
    if (on && m) cc = cc ? cc + ", " + m[1].trim() : m[1].trim();
  }
  return cc || "no-cache";
}
// an HTML file with the API Worker's address in its meta tag, in the terms page's seller box and in the Korean front
// page's seller line (as RUNBOOK P1 sets them)
function withApi(file) {
  return fs.readFileSync(file, "utf8").replace(/<meta name="transapp-api" content="[^"]*">/, `<meta name="transapp-api" content="${origin("api")}">`)
    .replace(/<details id="seller" data-seller-api="[^"]*">/, `<details id="seller" data-seller-api="${origin("api")}">`)
    .replace(/ data-seller-line data-seller-api="[^"]*"/, ` data-seller-line data-seller-api="${origin("api")}"`);
}

// ---------------------------------------------------------------- start
const ports = BASE_PORT ? [BASE_PORT, BASE_PORT + 1, BASE_PORT + 2, BASE_PORT + 3] : [PAGE_PORT, 0, 0, 0];
await listen("page", ports[0], page);
await listen("api", ports[1], api);
await listen("auth", ports[2], auth);
await listen("files", ports[3], files);
env = {
  // RATE_CLAIM: the refund claim's strict per-address limit (3; the fake never resets it)
  BUCKET: r2, RATE_API: new FakeLimiter(100000), RATE_TASKS: new FakeLimiter(100000), RATE_CLAIM: new FakeLimiter(3),
  SUPABASE_URL: origin("auth"), SUPABASE_SERVICE_KEY: "eyJ.stand.service", MODAL_START_URL: MODAL_URL, MODAL_KEY: "wk-stand", MODAL_SECRET: "ws-stand",
  ALLOWED_ORIGINS: origin("page"), CREDIT_PACKS: JSON.stringify({ [DEV_PRODUCT]: 3500 }), FREE_PAGES_PER_MONTH: "3",
  POLAR_WEBHOOK_SECRET: "whsec_ZGV2c3RhbmQtbWFkZXVw",   // made-up: the Polar buy step (its order reference) is on
  // the contact box's secrets and limit (made-up; the box is off until --env / /devstand/env sets its public settings)
  RATE_CONTACT: new FakeLimiter(100000), SES_ACCESS_KEY_ID: "AKSTAND", SES_SECRET_ACCESS_KEY: "SKSTAND", TURNSTILE_SECRET: "0xSTANDSECRET",
  // the Korean terms page's seller box (made-up; /devstand/env name=SELLER_… without a value empties one: 503 seller_unset)
  // the opening alert's secret and limit (made-up; off until --env / /devstand/env sets CONTACT_TO, TURNSTILE_SITEKEY and
  // WAITLIST_FROM, and only while opening soon)
  RATE_WAITLIST: new FakeLimiter(100000), RESEND_API_KEY: "re_stand_madeup_notakey",
  RATE_SELLER: new FakeLimiter(100000), SELLER_NAME: "가상 대표 Stand", SELLER_ADDRESS: "가상시 표본구 1 (stand)", SELLER_PHONE: "000-0000-0000",
  SELLER_BUSINESS: "가상상회 (Stand Studio)", SELLER_REG_NO: "000-00-00000",   // (the Korean pages' bottom line; /devstand/pay?live=1)
  PRICE_LIST: "1",   // (the price list before pricing v2 unless --env PRICE_LIST=2: see the head of this file)
  // (the free plan before pricing v2, as the page suites are written: 100 tasks a day, 100 free credits; the code
  // defaults and wrangler.toml say 20 / 300: --env LIMIT_FREE_TASKS_PER_DAY=20 / FREE_CREDITS_PER_MONTH=300)
  LIMIT_FREE_TASKS_PER_DAY: "100", FREE_CREDITS_PER_MONTH: "100",
  ...extraEnv,
};
setInfo();
// a deleted account (POST /api/account/delete -> the admin API): its sign-in is gone; signing in again makes a new one
supa.onDeleteUser = (id) => {
  for (const [email, u] of users) if (u.id === id) users.delete(email);
  for (const [t, uid] of refresh) if (uid === id) refresh.delete(t);
};
console.log(JSON.stringify({ page: origin("page"), api: origin("api"), auth: origin("auth"), files: origin("files"),
  pipeline: { kid: PIPE_KEY.kid, pub: PIPE_KEY.pub } }));
const stop = () => { for (const s of Object.values(servers)) s.close(); process.exit(0); };
process.on("SIGTERM", stop);
process.on("SIGINT", stop);
