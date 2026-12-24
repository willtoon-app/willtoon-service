// SPDX-License-Identifier: AGPL-3.0-only
// Small HTTP helpers shared by every module: JSON answers, the one error type, body reading.
// Every failure is {"error": "<a fixed English sentence>", "code": "<short_word>", …numbers the sentence needs} with a
// 4xx / 5xx status (CONTRACT §5.2): the page shows its own sentence for the code in three languages. No sentence ever
// carries a title, a file name or anything else the user wrote; every code is listed in README.md "Error codes".

// every answer for one person (and every error, index.js withSafeHeaders) is kept by no cache at all
export const NO_CACHE = { "Cache-Control": "no-store" };

// Errors thrown by modules that pass no code (the payment webhooks, answered to the payment provider): one code each
const CODES_BY_SENTENCE = {
  "payments are not set up yet": "payments_off",
  "the signature header is missing or malformed": "webhook_bad_headers",
  "the signature headers are missing or malformed": "webhook_bad_headers",
  "the event is too old (or the clock is off)": "webhook_too_old",
  "the signature does not match": "webhook_bad_signature",
  "the event is not JSON": "webhook_not_json",
  "the event has no id": "webhook_no_id",
};
const CODE_RE = /^[a-z][a-z0-9_]{0,39}$/;
const WHY_RE = /^[a-z][a-z_]{0,30}$/;
const UNTIL_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,6})?(Z|[+-]\d{2}:\d{2})$/;

export class HttpError extends Error {
  /** @param {number} status  @param {string} message  @param {{code?: string, headers?: object, …numbers}} extra */
  constructor(status, message, extra = {}) {
    super(message);
    const { code, headers, ...nums } = extra || {};
    this.status = status;
    this.code = code || CODES_BY_SENTENCE[message] || (status >= 500 ? "server_error" : "refused");
    this.headers = headers || {};
    this.nums = {};
    for (const [k, v] of Object.entries(nums)) if (typeof v === "number" && Number.isFinite(v)) this.nums[k] = v;
    // two words besides numbers, each only in its own shape: why (a lowercase word) and until (an ISO time) of a block
    if (typeof nums.why === "string" && WHY_RE.test(nums.why)) this.nums.why = nums.why;
    if (typeof nums.until === "string" && UNTIL_RE.test(nums.until)) this.nums.until = nums.until;
  }
}

/** The usual way to refuse: err(400, "bad_json", "send a JSON body", {max: 3}). */
export const err = (status, code, message, nums) => {
  if (!CODE_RE.test(code)) throw new Error("bad error code");
  return new HttpError(status, message, { code, ...(nums || {}) });
};

export function json(obj, status = 200, headers = {}) {
  return new Response(JSON.stringify(obj), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", ...headers },
  });
}

/** One log line without content: what happened, the route, the status, the user id at most (PRIVACY_DESIGN §1.3). */
export function logLine(...parts) {
  console.error(parts.map((p) => String(p)).join(" "));
}

export function errorResponse(e, where = "") {
  if (e instanceof HttpError) return json({ error: e.message, code: e.code, ...e.nums }, e.status, e.headers);
  // an unexpected fault: the error's message may quote data (a parse error shows a piece of its input), so the log gets
  // the error's type and the code location of its first stack frame only
  const frame = String((e && e.stack) || "").split("\n").find((l) => /^\s+at /.test(l)) || "";
  const loc = (/\(([^()]*)\)\s*$/.exec(frame) || [, frame.trim().replace(/^at /, "")])[1].split("/").pop();
  logLine("fault", where, 500, (e && e.name) || typeof e, loc);
  return json({ error: "something went wrong on the server; please try again", code: "server_error" }, 500);
}

export const BODY_MAX = 64 * 1024;   // every JSON body but a task's (an envelope may hold edited lines: up to 1 MiB)

/**
 * A request's body, at most `max` bytes: refused from its Content-Length, or as soon as the stream passes the limit (a
 * chunked body declares no length; the rest is never read). Each piece is copied into one buffer as it comes and not
 * kept (a body in very many tiny pieces costs no more memory than the bytes: at most twice the limit, while it grows).
 */
export async function readBytes(request, max) {
  const tooLarge = () => err(413, "body_too_large", "the request is too large", { max_kb: Math.floor(max / 1024) });
  if (Number(request.headers.get("Content-Length") || 0) > max) throw tooLarge();
  if (!request.body) return new Uint8Array(0);
  const reader = request.body.getReader();
  let buf = new Uint8Array(Math.max(Math.min(max, 16 * 1024), 1));
  let n = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    if (n + value.byteLength > max) {
      try { await reader.cancel(); } catch (e) { /* gone already */ }
      throw tooLarge();
    }
    if (n + value.byteLength > buf.byteLength) {
      let size = buf.byteLength * 2;
      while (size < n + value.byteLength) size *= 2;
      const grown = new Uint8Array(Math.min(size, max));
      grown.set(buf.subarray(0, n));
      buf = grown;
    }
    buf.set(value, n);
    n += value.byteLength;
  }
  return buf.subarray(0, n);
}

/**
 * readBytes as text, decoded as request.text() decodes (UTF-8, a bad byte becomes U+FFFD, a leading BOM dropped), so a
 * signature over it sees the same text.
 */
export async function readText(request, max) {
  return new TextDecoder("utf-8").decode(await readBytes(request, max));
}

export async function readJSON(request, { optional = false, max = BODY_MAX } = {}) {
  const text = await readText(request, max);
  if (!text.trim()) {
    if (optional) return {};
    throw err(400, "bad_json", "send a JSON body");
  }
  let body;
  try {
    body = JSON.parse(text);
  } catch (e) {
    throw err(400, "bad_json", "send a JSON body");
  }
  if (!body || typeof body !== "object" || Array.isArray(body)) throw err(400, "bad_json", "send a JSON object");
  return body;
}

export function redirect(url) {
  return new Response(null, { status: 302, headers: { Location: url, ...NO_CACHE } });
}
