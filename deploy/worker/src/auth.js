// SPDX-License-Identifier: AGPL-3.0-only
// Sign-in check: the page sends the Supabase access token (a JWT) as "Authorization: Bearer <jwt>". The Worker checks it
// with the project's public keys (JWKS) only: no shared secret is held here.
// Supabase docs "JSON Web Token (JWT)" (supabase.com/docs/guides/auth/jwts, read 2026-11-24): JWKS at
// <project URL>/auth/v1/.well-known/jwks.json, iss = <project URL>/auth/v1, keys ES256 / RS256, the JWKS is cached at
// their edge for 10 minutes and a client should not cache it longer. "JWT Claims Reference" (…/auth/jwt-fields, read
// 2026-11-24): aud = "authenticated" for signed-in users, sub = the user's id, exp = Unix seconds.
import { HttpError } from "./http.js";

const JWKS_TTL_MS = 10 * 60 * 1000;     // Supabase: do not cache longer than 10 minutes
const REFETCH_GAP_MS = 30 * 1000;       // an unknown kid fetches again, but not more often than this
const LEEWAY_S = 30;                    // clock difference allowed on exp / nbf
const ALGS = {
  ES256: { kty: "EC", imp: { name: "ECDSA", namedCurve: "P-256" }, ver: { name: "ECDSA", hash: "SHA-256" } },
  RS256: { kty: "RSA", imp: { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, ver: { name: "RSASSA-PKCS1-v1_5" } },
};
export const USER_RE = /^[A-Za-z0-9_-]{1,64}$/;   // DESIGN.md: <user> = the JWT's sub (letters, digits, -, _)

const dec = new TextDecoder();

function b64urlBytes(s) {
  if (typeof s !== "string" || !/^[A-Za-z0-9_-]*$/.test(s)) throw new Error("not base64url");
  const b64 = s.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((s.length + 3) % 4);
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

const b64urlJSON = (s) => JSON.parse(dec.decode(b64urlBytes(s)));

// one cache per isolate (a Worker instance lives for many requests)
const cache = new Map();   // jwks url -> {at, keys: Map(kid -> {jwk, cryptoKey?}), lastFetch}

async function loadKeys(url, fetchFn, now, force) {
  let c = cache.get(url);
  if (c && !force && now - c.at < JWKS_TTL_MS) return c;
  if (c && force && now - c.lastFetch < REFETCH_GAP_MS) return c;
  const r = await fetchFn(url, { headers: { Accept: "application/json" } });
  if (!r.ok) throw new HttpError(503, "the sign-in service could not be reached; try again in a minute", { code: "signin_unreachable" });
  const body = await r.json();
  const keys = new Map();
  for (const k of (body && body.keys) || []) if (k && k.kid) keys.set(k.kid, { jwk: k });
  c = { at: now, lastFetch: now, keys };
  cache.set(url, c);
  return c;
}

export function clearKeyCache() {
  cache.clear();
}

/**
 * Verify a Supabase access token. -> the claims. Throws HttpError(401) with a plain sentence.
 * @param {string} token
 * @param {{issuer: string, audience: string, jwksUrl: string, fetch: Function, now: number (ms)}} o
 */
export async function verifyJwt(token, o) {
  // the reasons are fixed words of this file; the page shows its own sentence for the code
  const bad = (why) => new HttpError(401, `please sign in again (${why})`, { code: "signin_invalid" });
  if (!token) throw new HttpError(401, "please sign in (no access token was sent)", { code: "signin_missing" });
  const parts = String(token).split(".");
  if (parts.length !== 3) throw bad("the token is malformed");
  let header, claims, sig;
  try {
    header = b64urlJSON(parts[0]);
    claims = b64urlJSON(parts[1]);
    sig = b64urlBytes(parts[2]);
  } catch (e) {
    throw bad("the token is malformed");
  }
  const alg = ALGS[header && header.alg];
  if (!alg) throw bad("the token's signature type is not accepted");   // also "none" and HS256
  let c = await loadKeys(o.jwksUrl, o.fetch, o.now, false);
  let entry = c.keys.get(header.kid);
  if (!entry) {   // keys rotated since the last fetch
    c = await loadKeys(o.jwksUrl, o.fetch, o.now, true);
    entry = c.keys.get(header.kid);
  }
  if (!entry) throw bad("the token was signed with an unknown key");
  const jwk = entry.jwk;
  if (jwk.kty !== alg.kty || (jwk.alg && jwk.alg !== header.alg)) throw bad("the token does not match its key");
  if (!entry.cryptoKey) {
    try {
      const { kid, alg: a, key_ops, use, ext, ...pub } = jwk;   // import only the public numbers
      entry.cryptoKey = await crypto.subtle.importKey("jwk", pub, alg.imp, false, ["verify"]);
    } catch (e) {
      throw bad("the sign-in key could not be read");
    }
  }
  const data = new TextEncoder().encode(parts[0] + "." + parts[1]);
  const ok = await crypto.subtle.verify(alg.ver, entry.cryptoKey, sig, data).catch(() => false);
  if (!ok) throw bad("the token's signature does not match");
  const nowS = o.now / 1000;
  if (typeof claims.exp !== "number" || claims.exp + LEEWAY_S < nowS) throw bad("the sign-in has expired");
  if (typeof claims.nbf === "number" && claims.nbf - LEEWAY_S > nowS) throw bad("the token is not valid yet");
  if (claims.iss !== o.issuer) throw bad("the token is from another service");
  const aud = Array.isArray(claims.aud) ? claims.aud : [claims.aud];
  if (!aud.includes(o.audience)) throw bad("the token is not meant for this app");
  if (typeof claims.sub !== "string" || !USER_RE.test(claims.sub)) throw bad("the token names no user");
  // Supabase "Anonymous Sign-Ins" (supabase.com/docs/guides/auth/auth-anonymous, read 2026-11-24): an anonymous user
  // has the `authenticated` role like a permanent one and is told apart only by is_anonymous. Each would get its own
  // free pages without an e-mail, so they are refused here even if the setting is switched on by mistake.
  if (claims.is_anonymous === true)
    throw new HttpError(401, "please sign in with your e-mail (guest sessions cannot translate)", { code: "signin_guest" });
  return claims;
}

/** The token of a request: "Authorization: Bearer …" only. No ?token= in any address (it would end up in logs,
 *  the browser's history and Referer headers); the page asks for picture links with the header (DESIGN.md). */
export function tokenOf(request) {
  const h = request.headers.get("Authorization") || "";
  if (h.startsWith("Bearer ")) return h.slice(7).trim();
  return "";
}
