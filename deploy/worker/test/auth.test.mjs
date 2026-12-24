// SPDX-License-Identifier: AGPL-3.0-only
// JWT check against a JWKS made in the test (ES256 and RS256), and the refusals.
import "../testlib/webcrypto.mjs";
import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { verifyJwt, clearKeyCache } from "../src/auth.js";
import { makeSigner, unsignedToken } from "../testlib/fakes.mjs";

const ISS = "https://proj.supabase.test/auth/v1";
const JWKS = `${ISS}/.well-known/jwks.json`;
const NOW = Date.UTC(2026, 10, 24, 3, 0, 0);
const claims = (extra = {}) => ({ sub: "user-1", aud: "authenticated", iss: ISS, exp: NOW / 1000 + 600, ...extra });

function world(keys) {
  let fetches = 0;
  const fetch = async (url) => {
    assert.equal(url, JWKS);
    fetches++;
    return new Response(JSON.stringify({ keys }), { status: 200 });
  };
  const opts = { issuer: ISS, audience: "authenticated", jwksUrl: JWKS, fetch, now: NOW };
  return { opts, fetches: () => fetches };
}

beforeEach(() => clearKeyCache());

test("good ES256 token -> claims; keys fetched once and cached", async () => {
  const s = await makeSigner("ES256", "e1");
  const w = world([s.jwk]);
  const c = await verifyJwt(await s.sign(claims()), w.opts);
  assert.equal(c.sub, "user-1");
  await verifyJwt(await s.sign(claims()), w.opts);
  assert.equal(w.fetches(), 1);
});

test("good RS256 token -> claims", async () => {
  const s = await makeSigner("RS256", "r1");
  const w = world([s.jwk]);
  assert.equal((await verifyJwt(await s.sign(claims()), w.opts)).sub, "user-1");
});

test("expired token refused", async () => {
  const s = await makeSigner("ES256", "e1");
  const w = world([s.jwk]);
  await assert.rejects(verifyJwt(await s.sign(claims({ exp: NOW / 1000 - 120 })), w.opts), (e) => e.status === 401 && /expired/.test(e.message));
});

test("wrong audience refused", async () => {
  const s = await makeSigner("ES256", "e1");
  const w = world([s.jwk]);
  await assert.rejects(verifyJwt(await s.sign(claims({ aud: "anon" })), w.opts), (e) => e.status === 401 && /not meant/.test(e.message));
});

test("wrong issuer refused", async () => {
  const s = await makeSigner("ES256", "e1");
  const w = world([s.jwk]);
  await assert.rejects(verifyJwt(await s.sign(claims({ iss: "https://evil.test/auth/v1" })), w.opts), (e) => e.status === 401);
});

test("signed by another key with the same kid refused", async () => {
  const good = await makeSigner("ES256", "e1");
  const evil = await makeSigner("ES256", "e1");
  const w = world([good.jwk]);
  await assert.rejects(verifyJwt(await evil.sign(claims()), w.opts), (e) => e.status === 401 && /signature/.test(e.message));
});

test("unknown kid refused (after one fresh fetch of the keys)", async () => {
  const good = await makeSigner("ES256", "e1");
  const evil = await makeSigner("ES256", "zz");
  const w = world([good.jwk]);
  await verifyJwt(await good.sign(claims()), w.opts);
  // within 30 s of the last fetch an unknown kid does not fetch again (no hammering of the sign-in service)
  await assert.rejects(verifyJwt(await evil.sign(claims()), w.opts), (e) => e.status === 401 && /unknown key/.test(e.message));
  assert.equal(w.fetches(), 1);
  const later = { ...w.opts, now: NOW + 60 * 1000 };
  await assert.rejects(verifyJwt(await evil.sign(claims()), later), (e) => e.status === 401 && /unknown key/.test(e.message));
  assert.equal(w.fetches(), 2);
});

test("alg none refused", async () => {
  const s = await makeSigner("ES256", "e1");
  const w = world([s.jwk]);
  await assert.rejects(verifyJwt(unsignedToken(claims()), w.opts), (e) => e.status === 401 && /not accepted/.test(e.message));
});

test("HS256 and alg/key mismatch refused", async () => {
  const s = await makeSigner("ES256", "e1");
  const w = world([s.jwk]);
  const t = await s.sign(claims());
  const [, p, sig] = t.split(".");
  const hs = Buffer.from(JSON.stringify({ alg: "HS256", kid: "e1" })).toString("base64url");
  await assert.rejects(verifyJwt(`${hs}.${p}.${sig}`, w.opts), (e) => e.status === 401);
  const rs = Buffer.from(JSON.stringify({ alg: "RS256", kid: "e1" })).toString("base64url");
  await assert.rejects(verifyJwt(`${rs}.${p}.${sig}`, w.opts), (e) => e.status === 401 && /does not match its key/.test(e.message));
});

test("tampered payload refused; missing token refused", async () => {
  const s = await makeSigner("ES256", "e1");
  const w = world([s.jwk]);
  const [h, , sig] = (await s.sign(claims())).split(".");
  const p2 = Buffer.from(JSON.stringify(claims({ sub: "someone-else" }))).toString("base64url");
  await assert.rejects(verifyJwt(`${h}.${p2}.${sig}`, w.opts), (e) => e.status === 401);
  await assert.rejects(verifyJwt("", w.opts), (e) => e.status === 401 && /sign in/.test(e.message));
});
