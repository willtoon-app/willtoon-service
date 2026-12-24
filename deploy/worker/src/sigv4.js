// SPDX-License-Identifier: AGPL-3.0-only
// AWS Signature Version 4, written by hand with WebCrypto so the Worker needs no npm package: the query-string form
// (presigned URLs; R2's S3 API takes the same signature, region "auto", service "s3") and the header form (an
// Authorization header over a signed body: Amazon SES's SendEmail, src/contact.js). Checked in test/sigv4.test.mjs against
// the presigned GET example of the S3 API reference ("Authenticating Requests: Using Query Parameters") and the
// get-vanilla / post-vanilla requests of AWS's Signature Version 4 test suite.

const enc = new TextEncoder();

function hex(buf) {
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

async function sha256Hex(text) {
  return hex(await crypto.subtle.digest("SHA-256", enc.encode(text)));
}

async function hmac(key, text) {
  const k = await crypto.subtle.importKey("raw", typeof key === "string" ? enc.encode(key) : key,
    { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return crypto.subtle.sign("HMAC", k, enc.encode(text));
}

// RFC 3986 encoding as SigV4 wants it: every byte but A-Z a-z 0-9 - . _ ~ is %XX (upper case); "/" kept in paths.
export function uriEncode(s, keepSlash = false) {
  let out = "";
  for (const b of enc.encode(String(s))) {
    const c = String.fromCharCode(b);
    if (/[A-Za-z0-9\-._~]/.test(c) || (keepSlash && c === "/")) out += c;
    else out += "%" + b.toString(16).toUpperCase().padStart(2, "0");
  }
  return out;
}

// 2013-05-24T00:00:00.000Z -> 20130524T000000Z
export function amzDate(date) {
  return date.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
}

/**
 * A presigned URL.
 * @param {object} o
 *   method, host, path (the object path, not encoded: "/bucket/key with spaces"), region, service,
 *   accessKeyId, secretAccessKey, date (Date), expires (seconds), headers ({name: value} to sign besides host;
 *   the client must send exactly these), query (extra query parameters to sign)
 * @returns {Promise<string>} https URL
 */
export async function presign(o) {
  const date = o.date || new Date();
  const stamp = amzDate(date);
  const day = stamp.slice(0, 8);
  const scope = `${day}/${o.region}/${o.service}/aws4_request`;
  const { hdrs, names, signedHeaders } = headerList(o.host, o.headers);
  const q = {
    ...(o.query || {}),
    "X-Amz-Algorithm": "AWS4-HMAC-SHA256",
    "X-Amz-Credential": `${o.accessKeyId}/${scope}`,
    "X-Amz-Date": stamp,
    "X-Amz-Expires": String(o.expires),
    "X-Amz-SignedHeaders": signedHeaders,
  };
  const canonicalQuery = Object.keys(q).sort().map((k) => `${uriEncode(k)}=${uriEncode(q[k])}`).join("&");
  const canonicalUri = uriEncode(o.path, true);
  const canonicalRequest = [
    o.method, canonicalUri, canonicalQuery,
    names.map((n) => `${n}:${hdrs[n]}\n`).join(""),
    signedHeaders, "UNSIGNED-PAYLOAD",
  ].join("\n");
  const signature = await signatureOf(o, stamp, scope, canonicalRequest);
  return `https://${o.host}${canonicalUri}?${canonicalQuery}&X-Amz-Signature=${signature}`;
}

/**
 * The headers of a request signed in the header form (the body's SHA-256 is part of the signature, so the body cannot be
 * changed on the way).
 * @param {object} o
 *   method, host, path (not encoded), region, service, accessKeyId, secretAccessKey, date (Date), headers ({name: value}
 *   to sign besides host and x-amz-date; sent as given), body (string; "" for none)
 * @returns {Promise<object>} the headers to send: the given ones, X-Amz-Date and Authorization (not Host: fetch sets it
 *   from the URL, and the signature covers it as `host`)
 */
export async function signRequest(o) {
  const stamp = amzDate(o.date || new Date());
  const day = stamp.slice(0, 8);
  const scope = `${day}/${o.region}/${o.service}/aws4_request`;
  const { hdrs, names, signedHeaders } = headerList(o.host, { ...(o.headers || {}), "x-amz-date": stamp });
  const canonicalRequest = [
    o.method, uriEncode(o.path, true), "",
    names.map((n) => `${n}:${hdrs[n]}\n`).join(""),
    signedHeaders, await sha256Hex(o.body || ""),
  ].join("\n");
  const signature = await signatureOf(o, stamp, scope, canonicalRequest);
  return { ...(o.headers || {}), "X-Amz-Date": stamp,
    Authorization: `AWS4-HMAC-SHA256 Credential=${o.accessKeyId}/${scope}, SignedHeaders=${signedHeaders}, Signature=${signature}` };
}

// the signed headers: host + the given ones, names in lower case, values trimmed with inner runs of spaces as one
function headerList(host, extra) {
  const hdrs = { host };
  for (const [k, v] of Object.entries(extra || {})) hdrs[k.toLowerCase()] = String(v).trim().replace(/\s+/g, " ");
  const names = Object.keys(hdrs).sort();
  return { hdrs, names, signedHeaders: names.join(";") };
}

async function signatureOf(o, stamp, scope, canonicalRequest) {
  const stringToSign = ["AWS4-HMAC-SHA256", stamp, scope, await sha256Hex(canonicalRequest)].join("\n");
  let key = await hmac("AWS4" + o.secretAccessKey, stamp.slice(0, 8));
  key = await hmac(key, o.region);
  key = await hmac(key, o.service);
  key = await hmac(key, "aws4_request");
  return hex(await hmac(key, stringToSign));
}
