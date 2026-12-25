// SPDX-License-Identifier: AGPL-3.0-only
// One test world: the Worker (makeApp) wired to the fakes, a signed-in user, a small call() helper, the page's side of
// the encrypted dialect (web/crypto.js: account key, project keys, sealed uploads, envelopes) and a fake pipeline that
// opens what the page sealed (testlib/pipeline.mjs).
import "./webcrypto.mjs";
import { createHash } from "node:crypto";
import { makeApp } from "../src/index.js";
import { clearKeyCache } from "../src/auth.js";
import { FakeR2, FakeLimiter, FakeSupabase, FakeModal, makeSigner } from "./fakes.mjs";
import { WT, makePipelineKey, FakePipeline } from "./pipeline.mjs";
import { readFileSync } from "node:fs";

export const SUPA = "https://proj.supabase.test";
export const MODAL = "https://modal.test/start";
export const ORIGIN = "https://app.example.test";
export const PACKS = { polar: { packs: [{ credits: 100, link: "https://sandbox.polar.sh/made-up" }] } };   // a pack on sale
export const USER = "11111111-2222-3333-4444-555555555555";
export const OTHER = "99999999-8888-7777-6666-555555555555";
/** Pages per project with bought credits as wrangler.toml has it: the switch of large projects ("200" off, "500" on). Every
 * world runs with it, so the suite tests the position that ships; a test about one position sets it in its own env. */
export const PAID_PAGES = Number(/^LIMIT_PAID_PAGES_PER_JOB = "(\d+)"$/m.exec(
  readFileSync(new URL("../wrangler.toml", import.meta.url), "utf8"))[1]);
export { WT };

// the shape of transapp.langs.describe() (+ build_info.py), with a few fonts only
export const INFO = {
  version: "test", installed: { layout: true, lama: true, ocr: { "manga-ocr": true, vlm: true, "paddle-ko": true, "paddle-en": true }, llm: true },
  langs: {
    ja: { name: "Japanese", native: "日本語", source: { page_rtl: true, strip_ratio: 0, ocr: ["manga-ocr", "vlm"] },
      target: { direction: "vertical", directions: ["auto", "vertical", "horizontal"], fonts: { ja_antique: "Antique", ja_gothic: "Gothic" },
        default_font: "ja_antique", css: {}, size_factor: 1.0, caps: false, honorifics: false } },
    ko: { name: "Korean", native: "한국어", source: { page_rtl: false, strip_ratio: 3, ocr: ["paddle-ko", "vlm"] },
      target: { direction: "horizontal", directions: ["horizontal"], fonts: { round: "Round", gothic: "Gothic" },
        default_font: "round", css: {}, size_factor: 1.0, caps: false, honorifics: false } },
    en: { name: "English", native: "English", source: { page_rtl: false, strip_ratio: 3, ocr: ["paddle-en", "vlm"] },
      target: { direction: "horizontal", directions: ["horizontal"], fonts: { en_comic: "Comic", en_sans: "Sans" },
        default_font: "en_comic", css: {}, size_factor: 0.9, caps: true, honorifics: true } },
    // a target-only language (no source profile), as six languages were until 2026-12-17: the Worker still refuses it as From
    "zh-hans": { name: "Chinese (Simplified)", native: "简体中文", source: null,
      target: { direction: "horizontal", directions: ["auto", "horizontal", "vertical"], fonts: { zhs_round: "Round" },
        default_font: "zhs_round", css: {}, size_factor: 1.0, caps: false, honorifics: false } },
  },
  faces: [{ family: "Test Round", weight: 400, style: "normal", file: "TestRound.ttf" }],
  sources: ["ja", "ko", "en"],
  pairs: [["ja", "ko"], ["ja", "en"], ["ja", "zh-hans"], ["ko", "ja"], ["ko", "en"], ["ko", "zh-hans"], ["en", "ja"], ["en", "ko"],
    ["en", "zh-hans"]],
  default: { src: "ja", dst: "ko" }, honorifics: ["drop", "keep"],
  features: { cloud: true, links: false, uploads: "direct", events: "poll" }, limits: {},
  models: { default: { label: "cloud translator", default: true } },
};

const pipeKeyOnce = makePipelineKey();   // one pair for the whole test process (made fresh, never stored)

/**
 * An order reference as the buy step keeps it (schema.sql pay_refs: "wo_" + 32 hex -> user), put straight into the
 * world's fake database; a webhook's metadata.reference_id names the user through it. -> ref
 */
let refSeq = 0;
export function payRefFor(w, user, provider, createdAtMs = w.now) {
  const ref = `wo_${(++refSeq).toString(16).padStart(32, "0")}`;
  w.supa.tables.pay_refs.push({ ref, user_id: user, provider, created_at: new Date(createdAtMs).toISOString() });
  return ref;
}

/** A made-up address per user (198.18.x.y): the same user always gets the same one. */
export function ipOfUser(user) {
  let h = 7;
  for (const c of String(user)) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return `198.${18 + (h >>> 16 & 1)}.${h >>> 8 & 255}.${h & 255}`;
}

export async function makeWorld(opts = {}) {
  clearKeyCache();
  const r2 = new FakeR2();
  const supa = new FakeSupabase();
  const modal = new FakeModal();
  const signer = await makeSigner("ES256", "k1");
  const pipeKey = await pipeKeyOnce;
  const jwks = { keys: [signer.jwk] };
  let now = opts.now || Date.UTC(2026, 10, 24, 3, 0, 0);
  supa.now = () => now;
  const fetchLog = [];
  const fakeFetch = async (url, init = {}) => {
    const u = String(url);
    fetchLog.push(u);
    if (u === `${SUPA}/auth/v1/.well-known/jwks.json`) return new Response(JSON.stringify(jwks), { status: 200 });
    if (u.startsWith(`${SUPA}/rest/v1/`)) return supa.handle(u, init);
    if (u.startsWith(`${SUPA}/auth/v1/admin/`)) return supa.handleAdmin(u, init);
    if (u === MODAL) return modal.handle(u, init);
    // a test's own stand-in for one more outside service (e.g. the mail service): a Response, or undefined = not its URL
    if (opts.fetch) {
      const r = await opts.fetch(u, init);
      if (r) return r;
    }
    throw new Error(`unexpected fetch ${u}`);
  };
  const env = {
    BUCKET: r2, RATE_API: new FakeLimiter(1000), RATE_TASKS: new FakeLimiter(opts.taskLimit || 1000),
    R2_ACCOUNT_ID: "acct0", R2_BUCKET_NAME: "bucket0", R2_ACCESS_KEY_ID: "AKTEST", R2_SECRET_ACCESS_KEY: "SKTEST",
    SUPABASE_URL: SUPA, SUPABASE_SERVICE_KEY: "eyJ.test.service", MODAL_START_URL: MODAL, MODAL_KEY: "wk-test", MODAL_SECRET: "ws-test",
    ALLOWED_ORIGINS: ORIGIN, POLAR_WEBHOOK_SECRET: "whsec_dGVzdHNlY3JldA==",
    // (the world is pricing list 2, the deployed default: box.js priceList "2" — box 2, art 1, setup 80, fix 40. A test
    // about a list-1 rule sets PRICE_LIST "1" in its own env and says why; test/box.test.mjs and the V1 blocks of
    // test/pv2_billing.test.mjs keep list 1 on purpose: a project keeps the list it started under; the free plan stays
    // the one before v2 (100 tasks a day, 100 free credits: the code defaults are 20 / 300, limits.js, caps.test.mjs)
    CREDIT_PACKS: JSON.stringify({ pro_polar_100: 100 }), PRICE_LIST: "2",
    LIMIT_FREE_TASKS_PER_DAY: "100", FREE_CREDITS_PER_MONTH: "100", LIMIT_PAID_PAGES_PER_JOB: String(PAID_PAGES),
    // the free allowance's guards on (src/freeguard.js; a test value): each test user signs in with a mailbox of its own
    // (tokenFor) and the test requests carry no client address, so every account gets its allowance unless a test says
    FREE_GUARD_KEY: "test-free-guard-key-0123456789abcdef", ...(opts.env || {}),
  };
  const base = opts.info || INFO;
  const info = { ...base, features: { ...base.features, crypto: { v: 1, pipeline: { kid: pipeKey.kid, pub: pipeKey.pub }, build: "test" } } };
  if (opts.noPipelineKey) info.features.crypto.pipeline = null;
  // onSale: the page offers a pack (the built info's features.pay; nothing is on sale otherwise); w.sell(on) turns it
  const sell = (on) => { if (on) info.features.pay = PACKS; else delete info.features.pay; };
  if (opts.onSale) sell(true);
  const handle = makeApp({ fetch: fakeFetch, now: () => now, info, ...(opts.cache !== undefined ? { cache: opts.cache } : {}) });
  const tokenFor = (sub = USER, extra = {}) => signer.sign({
    sub, aud: "authenticated", iss: `${SUPA}/auth/v1`, exp: Math.floor(now / 1000) + 3600, iat: Math.floor(now / 1000), role: "authenticated",
    email: `user-${String(sub).slice(0, 8)}@example.test`, ...extra,
  });
  async function call(method, path, { body, user = USER, token, headers = {}, raw } = {}) {
    // Cloudflare names the caller's address on every request (CF-Connecting-IP): a made-up one per user (198.18.0.0/15, a
    // test range), so the free allowance's network cap sees one network per user unless a test names the address
    const h = { Origin: ORIGIN, "CF-Connecting-IP": ipOfUser(user), ...headers };
    const t = token !== undefined ? token : await tokenFor(user);   // a fresh token at the world's current time
    if (t) h.Authorization = `Bearer ${t}`;
    let b;
    if (raw !== undefined) b = raw;
    else if (body !== undefined) {
      b = JSON.stringify(body);
      h["Content-Type"] = "application/json";
    }
    const resp = await handle(new Request(`https://api.example.test${path}`, { method, headers: h, body: b }), env);
    const text = await resp.text();
    let data = null;
    try {
      data = text ? JSON.parse(text) : null;
    } catch (e) {
      data = text;
    }
    return { status: resp.status, data, headers: resp.headers };
  }
  const pipe = new FakePipeline({ r2, keys: [pipeKey], nowS: () => now / 1000 });
  const accounts = new Map();   // user -> {ak, id}: the page's account key (web/crypto.js), one per user
  return {
    r2, supa, modal, env, handle, call, signer, tokenFor, fetchLog, info, pipeKey, pipe, accounts, fetch: fakeFetch, sell,
    get now() { return now; },
    set now(v) { now = v; },
    advance(seconds) { now += seconds * 1000; },
  };
}

// ---------------------------------------------------------------- the page's side (web/crypto.js)
/** The user's account key, made once and registered with PUT /api/key (as the page's first-run step does). */
export async function accountOf(w, user = USER) {
  if (!w.accounts.has(user)) {
    const k = await WT.makeAccountKey();
    w.accounts.set(user, k);
    const r = await w.call("PUT", "/api/key", { body: { id: k.id, nocode: true }, user });
    if (r.status !== 200) throw new Error(`PUT /api/key: ${r.status} ${JSON.stringify(r.data)}`);
  }
  return w.accounts.get(user);
}

/** An account from before several keys: its first key may have a recovery code (key.json without `nocode`). -> key.json */
export async function withCode(w, user = USER) {
  const at = `u/${user}/key.json`, { nocode, ...key } = w.r2.json(at) || {};
  await w.r2.put(at, JSON.stringify(key));
  return key;
}

export const picture = (n, extra = "") => new TextEncoder().encode(`made-up picture ${n}${extra}`);
export const pics = (n) => Array.from({ length: n }, (_, i) => ({ name: `${String(i + 1).padStart(3, "0")}.png`, bytes: picture(i + 1) }));

/**
 * A project as the page makes it: POST /api/projects (sealed sizes, the page's page count), PUT …/key (wrapped project
 * key + sealed title), the sealed uploads and the sealed manifest put where the presigned links point.
 * files: [{name, bytes, kind?}] (plain). -> {id, ck, wrapped, create (the answer), files}
 */
export async function newProject(w, { files = pics(2), pages, title = "Made-up project", options = { src: "ja", dst: "ko" },
  user = USER, upload = true, key = true, extra = {}, own = null } = {}) {
  const acct = own || await accountOf(w, user);   // own: the key of a browser that began without the password
  const objs = files.map((f, i) => ({ ...f, obj: `f${String(i + 1).padStart(3, "0")}`, kind: f.kind || "page" }));
  const manifest = new TextEncoder().encode(JSON.stringify({ v: 1, title, files: objs.map((f) => ({ obj: f.obj, name: f.name, size: f.bytes.length })) }));
  const sealed = (n) => 20 + n + 16 * Math.max(1, Math.ceil(n / 1048576));
  const list = [...objs.map((f) => ({ obj: f.obj, size: sealed(f.bytes.length), kind: f.kind })), { obj: "manifest", size: sealed(manifest.length), kind: "manifest" }];
  const c = await w.call("POST", "/api/projects", { body: { options, pages: pages ?? objs.filter((f) => f.kind === "page").length, files: list, ...extra }, user });
  if (c.status !== 200) return { create: c };
  const id = c.data.id;
  const { ck, wrapped } = await WT.makeProjectKey(acct.ak, { user, job: id });
  if (key) {
    const title_enc = await WT.encryptText(acct.ak, title, { user, ctx: `title:${id}` });
    const k = await w.call("PUT", `/api/projects/${id}/key`, { body: { key: wrapped, title_enc, ...(own ? { own: true } : {}) }, user });
    if (k.status !== 200) throw new Error(`PUT key: ${k.status} ${JSON.stringify(k.data)}`);
  }
  if (upload) {
    for (const f of objs) await w.r2.put(`in/${user}/${id}/${f.obj}`, await WT.encryptBytes(ck, f.bytes, { job: id, name: f.obj }));
    await w.r2.put(`in/${user}/${id}/manifest`, await WT.encryptBytes(ck, manifest, { job: id, name: "manifest" }));
  }
  return { id, ck, wrapped, create: c, files: objs, user, title, acct };
}

/** Seal a task for the project (the page's sealTask with the Worker's time) and POST it to the route. */
export async function sealFor(w, ch, action, fields = {}, { t, user = ch.user || USER, job = ch.id } = {}) {
  const acct = ch.acct || await accountOf(w, user);
  const time = t ?? Math.floor(w.now / 1000);
  return WT.sealTask(w.info.features.crypto.pipeline, { ak: acct.ak, wrapped: ch.wrapped, user, job, action, fields, time });
}
const ROUTE = { start: "start", continue: "resume", edit: "edit", redo: "redo" };
// o.next: the box rule's start / ▶ Continue send back the numbers they showed (point 1 A), as the page does: left out =
// the view's `box.next` read just before (none for a project of the page rule); null = sent without it; else as given
export async function sendTask(w, ch, action, fields = {}, o = {}) {
  const envelope = o.envelope || (await sealFor(w, ch, action, fields, o));
  const user = o.user || ch.user || USER;
  let next = o.next;
  if (next === undefined && (action === "start" || action === "continue")) next = await shownNext(w, ch, user);
  const body = { envelope, ...(next ? { next } : {}) };
  const r = await w.call("POST", `/api/projects/${ch.id}/${ROUTE[action]}`, { body, user });
  return { ...r, envelope };
}
/** The view's `box.next` of a project (what the page shows on Start / ▶ Continue), or null (page rule, nothing to hold). */
export async function shownNext(w, ch, user = ch.user || USER, key = "next") {
  const v = await w.call("GET", `/api/projects/${ch.id}`, { user });
  return (v.status === 200 && v.data && v.data.box && v.data.box[key]) || null;
}

/** create + key + uploads + start (title as the envelope field), asserting each answer. -> the project */
export async function startedProject(w, o = {}) {
  const ch = await newProject(w, o);
  if (!ch.id) throw new Error(`create: ${ch.create.status} ${JSON.stringify(ch.create.data)}`);
  const s = await sendTask(w, ch, "start", { title: ch.title });
  if (s.status !== 200) throw new Error(`start: ${s.status} ${JSON.stringify(s.data)}`);
  return ch;
}

/** Run the last task the Worker sent through the fake pipeline (it opens the envelope, works, writes back). */
export async function runLastTask(w) {
  w.advance(1);   // the job starts a moment after the task was sent (its writes are newer than the task)
  return w.pipe.run(w.modal.tasks.at(-1));
}

/** The mark the GPU job writes into every status.json: of the last task sent for project `id` ({} before any). */
export function taskMark(w, id) {
  const t = w.modal.tasks.filter((x) => x.job === id).at(-1);
  return t ? { task: { m: createHash("sha256").update(Buffer.from(t.envelope.ct, "base64url")).digest("hex").slice(0, 24), at: Math.floor(w.now / 1000) } } : {};
}
/** Simulate the pipeline writing a project's clear status.json (numbers and codes only). */
export async function statusWrites(w, id, status, user = USER) {
  await w.r2.put(`ch/${user}/${id}/status.json`, JSON.stringify({ v: 1, progress: null, n_pages: 0, n_done: 0, note_code: "",
    error_code: "", rev: 1, build: "test", updated: w.now / 1000, ...status }));
}
