// SPDX-License-Identifier: AGPL-3.0-only
// R2: small JSON state through the Worker binding, pictures through presigned URLs (the binding cannot presign).
// Cloudflare docs "Workers API reference" (developers.cloudflare.com/r2/api/workers/workers-api-reference/, updated
// 2026-11-04): get -> null when missing, put with onlyIf / httpMetadata, delete takes up to 1000 keys, list max 1000.
// "Presigned URLs" (developers.cloudflare.com/r2/api/s3/presigned-urls/, updated 2026-11-12): host
// <ACCOUNT_ID>.r2.cloudflarestorage.com, region "auto", GET / HEAD / PUT / DELETE, expiry 1 s … 7 days, a signed
// Content-Type is enforced (403 on a different one), presigned URLs work only on the S3 API domain, not custom domains.
import { presign } from "./sigv4.js";
import { err, logLine } from "./http.js";

export class Store {
  /** @param {R2Bucket} bucket  @param {object} s3  {accountId, bucket, accessKeyId, secretAccessKey} */
  constructor(bucket, s3) {
    if (!bucket) throw err(500, "store_not_set_up", "the file store is not set up");
    this.b = bucket;
    this.s3 = s3;
  }

  /** The same store for one request. `used`: it has stored a file or signed an upload link (account.js closedMeanwhile). */
  forRequest() {
    return Object.assign(Object.create(this), { used: false });
  }

  /** One read, parsed. A body that does not parse, or breaks off on its way, is read once more (after a task was sent a
   *  refusal would come too late for it). -> {o: the object or null, val, bad: it is there and cannot be read} */
  async _parsed(key) {
    for (let again = false; ; again = true) {
      const o = await this.b.get(key);
      if (!o) return { o: null, val: null, bad: false };
      try {
        return { o, val: JSON.parse(await o.text()), bad: false };
      } catch (e) {
        if (again) return { o, val: null, bad: true };
      }
    }
  }

  /** A file that is there and cannot be read is not a missing one: taken for missing, the user's list, key id or settings
   *  would be begun anew over it. Refused, with one alarm line: the file's name (ids only). broken: for the daily jobs,
   *  which go on with the next user. */
  _broken(key) {
    logLine("alarm: stored file unreadable", key);
    return Object.assign(err(503, "accounts_error", "a file of this account could not be read; try again in a minute"), { broken: true });
  }

  /** The parsed file, null when there is none; 503 when it is there and cannot be read (_broken). */
  async getJSON(key) {
    const { val, bad } = await this._parsed(key);
    if (bad) throw this._broken(key);
    return val;
  }

  /** The same, but null for one that cannot be read too: only where the caller has its own rule for that (a project's
   *  status.json: settled as last seen; the daily jobs' place: a new pass; a number that is only shown). */
  async getJSONOrNull(key) {
    return (await this._parsed(key)).val;
  }

  async putJSON(key, obj, onlyIf) {
    this.used = true;
    return this.b.put(key, JSON.stringify(obj), {
      httpMetadata: { contentType: "application/json" }, ...(onlyIf ? { onlyIf } : {}),
    });
  }

  /** A file made only when there is none yet ("If-None-Match: *", RFC 7232: the binding's onlyIf takes conditional headers;
   *  a refused put answers null and stores nothing): one that is there is never written over. -> was it made now? */
  async create(key, obj) {
    return !!(await this.putJSON(key, obj, new Headers({ "If-None-Match": "*" })));
  }

  /** Read-modify-write with the etag as a guard (two tabs saving at once): fn(old|null) -> new. -> new. fn sees null only
   *  when there is no file; one that cannot be read is never written over (503, _broken; fn is not called). */
  async update(key, fn, tries = 4) {
    for (let i = 0; i < tries; i++) {
      const { o, val, bad } = await this._parsed(key);
      if (bad) throw this._broken(key);
      const next = await fn(val);
      // a file that does not exist yet is written without a guard (the binding's "only if missing" was not checked)
      const put = await this.putJSON(key, next, o ? { etagMatches: o.etag } : undefined);
      if (put) return next;   // null = someone else wrote in between: read again
    }
    throw err(409, "changed_meanwhile", "this was changed at the same moment somewhere else; please try again");
  }

  /** Bytes as they are (sealed by the browser). */
  async put(key, body, contentType) {
    this.used = true;
    return this.b.put(key, body, { httpMetadata: { contentType } });
  }

  async exists(key) {
    return !!(await this.b.head(key));
  }

  /** An object with its body (a stream, `.body`), size and `httpEtag`, or null: for a file the Worker streams itself
   *  (the shipped fonts, index.js fontResponse). */
  async object(key) {
    return this.b.get(key);
  }

  /** The same without the body, or null. */
  async headObject(key) {
    return this.b.head(key);
  }

  async remove(key) {
    await this.b.delete(key);
  }

  async list(prefix) {
    const out = [];
    let cursor;
    do {
      const r = await this.b.list({ prefix, cursor, limit: 1000 });
      out.push(...r.objects);
      cursor = r.truncated ? r.cursor : undefined;
    } while (cursor);
    return out;
  }

  /** Every object under one or more prefixes: listed page by page (1000 a page), removed 1000 keys a call. -> count. */
  async deletePrefix(...prefixes) {
    let n = 0;
    for (const prefix of prefixes) {
      // list a page, delete it, list again from the start: a cursor into keys that are gone is not relied on
      for (;;) {
        const r = await this.b.list({ prefix, limit: 1000 });
        const keys = r.objects.map((o) => o.key);
        if (!keys.length) break;
        await this.b.delete(keys);
        n += keys.length;
        if (!r.truncated && keys.length < 1000) break;
      }
    }
    return n;
  }

  _signer() {
    const s = this.s3 || {};
    if (!s.accountId || !s.bucket || !s.accessKeyId || !s.secretAccessKey)
      throw err(500, "store_not_set_up", "the file store's signing key is not set up");
    return s;
  }

  /** Presigned PUT: the browser must send exactly this Content-Type. With `size` (a whole number of bytes) the
   *  Content-Length is signed too, so the store takes a body of exactly that size only (the browser sets the header
   *  itself from the body). */
  async putUrl(key, contentType, seconds, now, size) {
    this.used = true;
    const s = this._signer();
    const headers = { "Content-Type": contentType };
    if (Number.isSafeInteger(size) && size >= 0) headers["Content-Length"] = String(size);
    return presign({
      method: "PUT", host: `${s.accountId}.r2.cloudflarestorage.com`, path: `/${s.bucket}/${key}`,
      region: "auto", service: "s3", accessKeyId: s.accessKeyId, secretAccessKey: s.secretAccessKey,
      date: new Date(now), expires: seconds, headers,
    });
  }

  /** Presigned GET. The signing time is rounded down to a half hour so one picture keeps the same address for a while
   *  (the browser's cache works); the URL is valid for at least `seconds` after `now`. `fresh`: signed at `now`, valid
   *  `seconds` (an object the browser itself rewrites, whose old bytes must not come back from a cache). */
  async getUrl(key, seconds, now, { fresh = false } = {}) {
    const s = this._signer();
    const step = 1800 * 1000;
    const t = fresh ? now : Math.floor(now / step) * step;
    return presign({
      method: "GET", host: `${s.accountId}.r2.cloudflarestorage.com`, path: `/${s.bucket}/${key}`,
      region: "auto", service: "s3", accessKeyId: s.accessKeyId, secretAccessKey: s.secretAccessKey,
      date: new Date(t), expires: fresh ? seconds : seconds + 1800,
    });
  }
}

export function storeFromEnv(env) {
  return new Store(env.BUCKET, {
    accountId: env.R2_ACCOUNT_ID, bucket: env.R2_BUCKET_NAME,
    accessKeyId: env.R2_ACCESS_KEY_ID, secretAccessKey: env.R2_SECRET_ACCESS_KEY,
  });
}
