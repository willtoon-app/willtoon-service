// SPDX-License-Identifier: AGPL-3.0-only
// Marked lines on the hosted service: the store behind web/marks.js (window.markStore) when the page runs in the cloud.
//
// The whole set of a project (the ticks, the comments, the answers; the shape of transapp/marks.py) is ONE object,
// ch/<user>/<project>/marks/marks.<rev>.json.enc. This tab writes it and reads it, nobody else: the JSON is padded with
// blanks to whole 4 KiB steps, sealed here under the project key with that path as its name, the set's rev in it
// (docs/CRYPTO_FORMAT.md §8), and moved straight to and from the store through short-lived links
// (GET | POST /api/projects/{id}/marks/links, deploy/worker/src/marks.js). The service sees that a project has such an
// object, its size in 4 KiB steps and when it is written; never a page, a line, a comment or an answer. The GPU job
// never opens it (deploy/r2sync.py BROWSER_DIRS).
//
// What this file does, in the order of a change:
//   * a change is applied to the set in memory at once (the page shows it) and goes into a short journal;
//   * a write = read the stored set, put the journal's changes on it, seal, upload. One write at a time per project, in
//     this tab (a chain) and across the tabs of this browser (Web Locks); at least 1.2 s between the starts of two
//     writes, so quick ticks share one upload (the links are counted like the drawing's: RATE_DRAW);
//   * every written set names its own write and the last writes before it (`w`, `ws`). A set read later that does not
//     know one of this tab's writes was made from an older copy (another device wrote at the same moment): that
//     write's changes are put on it again. Nothing a person ticked or wrote is lost silently;
//   * `rev` grows with every write (never below the clock's seconds) and is bound into the seal: the object's path,
//     the name it is sealed with, carries it, and the Worker names the rev of the newest set with its link. A set is
//     opened with the name of that rev and refused when it does not open so or holds another rev (code "unsafe").
//     The highest rev this browser opened is kept beside the key (keys.js keyRevCheck, wiped with it): any lower one
//     is an old copy served again and is refused too, as the detail's (the marks in memory stay). Two devices writing
//     at the same moment leave two objects: the Worker serves the newest (and an upload link only above it, else
//     marks_moved: this tab reads again and writes on it), and the other tab's journal puts its change on it;
//   * other tabs of this browser hear of a write through BroadcastChannel("willtoon-marks") (the project id and the
//     rev, nothing else).
//
// "Redo with this app" here = what the page's own "translate this line again" is, for all pages at once: ONE sealed edit
// task {edits: [{page, units: [{id, retranslate: true, hint, was}]}], what: "edit"} (cloud.js cloudTask; the comment
// travels inside the sealed task and is stored nowhere), its whole price asked once before anything is sent or marked.
// A service that takes one page's lines per task (no features.edits_full) gets {page, units} per page, one after the
// other: the first now, each next one when the project is idle again (settle). When a task has ended, each of its lines
// is compared with what it read before: changed = done by this app, the same = answered ("same"), a failed task or a
// page whose lines did not come (the detail's lines_failed: not charged) = the mark waits again. A tab that is closed
// meanwhile leaves the marks saying "this app is redoing it": the next tab that reads them (three minutes later at the
// earliest) settles them from what the lines read then.
//
// An agent's change (web/agent_backend.js -> window.marks.agentChanged) is settled the same way: the edit task is
// only queued when the tool answers, so the mark is done when the task has ended and the line really changed.
//
// Loaded as a classic script after marks.js; cloud.js cloudStart sets window.markStore = window.marksCloudStore and
// cloudWipe calls window.marksCloudWipe. The page's functions (api, postJSON, cloudJob, cloudTask, storeFetch, putFile,
// keyCk, keyRevCheck, mgActive, MG, KEYS, CLOUD, WTCrypto) are globals of its classic scripts, looked up when used.
"use strict";
(() => {
  const STEP = 4096;
  /** The set's path in the project folder = the name its seal binds: its rev in it (deploy/worker/src/marks.js). */
  const nameOf = (rev) => `marks/marks.${rev}.json.enc`;
  const revOk = (rev) => Number.isSafeInteger(rev) && rev >= 1;
  const NOTE_MAX = 500, REPLY_MAX = 1000, TR_MAX = 2000, MARKS_MAX = 3000, FINISHED_MAX = 500, FINISHED_AGE = 30 * 86400,
    OPS_MAX = 600, IOU_MIN = 0.5, LINE_MAX = 100000;
  // one line's own lettering (`look`) kept whole in was / got (compact JSON, UTF-8); a larger one only as its
  // fingerprint (the whole set is one sealed object of at most LIMIT_MARKS_KB, so less is kept here than locally)
  const LOOK_KEEP = 8 * 1024;
  const STATES = ["waiting", "done", "answered"], DOERS = ["agent", "app"], APP_CODES = ["same", "kept", "no_source", "failed"];
  const USER_OPS = ["set", "clear", "page_note", "remove", "clear_finished", "seen", "keep", "keep_all", "left_ok", "left_ok_undo"], AGENT_OPS = ["reply"];
  const OK_MAX = 60;   // "Not a miss" leftover spots kept a page, the newest (transapp/marks.py OK_MAX; web/missed.js)
  const WRITE_GAP = 1200;        // ms between the starts of two writes of one project
  const FIRST_WAIT = 40;         // ms a first change waits for the ones made in the same breath (a whole page ticked)
  const RETRY_MS = [2000, 6000, 15000];
  const LOG_AGE = 600;           // seconds a change of this tab is put back on a set that does not know it
  const LOG_MAX = 400;
  const LOCK_WAIT = 12000;       // ms to wait for another tab's write before going on without the lock
  const QUEUED_HEAL = 180;       // seconds before a tab that did not send a redo settles its marks
  const TASK_WAIT = 120000;      // ms after which a sent task that never showed as running is taken as ended
  const WATCH_MS = 3000, WATCH_HIDDEN_MS = 10000, SEND_AGAIN_MS = 15000, SEND_TRIES = 8;
  // one many-page edit (deploy/pipeline.py MANY_PAGES, MANY_UNITS; a sealed task's 1 MiB, crypto.js TASK_MAX, with room
  // for its other fields)
  const TASK_PAGES = 500, TASK_LINES = 500, TASK_BYTES = 1000000;
  const LOST_MS = 600000;        // ms a task whose answer was lost may still be sent (its marks then wait again)
  const ZWJ = String.fromCharCode(0x200d), ZWNJ = String.fromCharCode(0x200c);
  const MC = { p: new Map(), chan: null, watch: null };

  // ---------------------------------------------------------------- small things
  const enc = encodeURIComponent;
  const nowS = () => Date.now() / 1000;
  const clone = (o) => JSON.parse(JSON.stringify(o));
  const own = (o, k) => (o && Object.prototype.hasOwnProperty.call(o, k) ? o[k] : undefined);
  // JSON with the keys of every object in order: one text for one value, whatever order its keys came in
  function canon(v) {
    if (Array.isArray(v)) return "[" + v.map(canon).join(",") + "]";
    if (v && typeof v === "object") return "{" + Object.keys(v).sort().map((k) => JSON.stringify(k) + ":" + canon(v[k])).join(",") + "}";
    return JSON.stringify(v ?? null);
  }
  const sameFields = (a, b) => canon(a || {}) === canon(b || {});
  // a fingerprint of a text (two 32-bit FNV-style hashes of its UTF-8): enough to see that a look changed, nothing more
  function fingerprint(bytes) {
    let h1 = 0x811c9dc5, h2 = 0x5bd1e995;
    for (const x of bytes) { h1 = Math.imul(h1 ^ x, 0x01000193) >>> 0; h2 = Math.imul(h2 ^ x, 0x5bd1e995) >>> 0; h2 = (h2 ^ (h2 >>> 13)) >>> 0; }
    return h1.toString(16).padStart(8, "0") + h2.toString(16).padStart(8, "0");
  }
  /** true: a look kept whole, false: only its fingerprint {sha, n}, null: no look. */
  function lookKept(l) {
    if (!l || typeof l !== "object" || Array.isArray(l)) return null;
    const ks = Object.keys(l);
    return !(ks.length === 2 && typeof l.sha === "string" && Number.isInteger(l.n));
  }
  /** A line's own lettering as a mark keeps it: a copy of the stored record (any form), or the fingerprint of a larger one. */
  function lookCopy(l) {
    const k = lookKept(l);
    if (k === null) return null;
    if (k === false) return { sha: l.sha, n: l.n };
    const s = canon(l), b = new TextEncoder().encode(s);
    return b.length > LOOK_KEEP ? { sha: fingerprint(b), n: b.length } : JSON.parse(s);
  }
  /** What the edit task's unit carries to put a look back (the hosted edit's `look`): null = none (removed),
   * {restore: {by, t, off?, spec}} / {restore: {by, t, default: true}} = the look exactly as the detail gave it, its
   * maker, time and move kept (the core re-checks it: line_looks.restore). A stale look (made for another
   * text, so not drawn) goes back as none: the line is lettered the same. A look without its maker and time (an older
   * detail) goes back as before: "app" / {spec}. An SVG look (the detail has no SVG text) cannot be sent back. */
  function lookBack(l) {
    if (!l) return null;
    if (l.state === "stale") return null;
    const who = typeof l.by === "string" && Number.isInteger(l.t) ? { by: l.by, t: l.t } : null;
    if (l.default === true) return who ? { restore: { ...who, default: true } } : "app";
    if (l.spec && typeof l.spec === "object" && !Array.isArray(l.spec)) {
      const spec = JSON.parse(JSON.stringify(l.spec));
      if (!who) return { spec };
      const off = Array.isArray(l.off) && l.off.length === 2 && l.off.every(Number.isInteger) && (l.off[0] || l.off[1]) ? { off: [l.off[0], l.off[1]] } : {};
      return { restore: { ...who, ...off, spec } };
    }
    return undefined;
  }
  function mkErr(code, msg, status = 400) { const e = new Error(msg); e.code = code; e.status = status; return e; }
  const live = (epoch) => { if (CLOUD.epoch !== epoch) throw staleErr(); };
  function rid() {
    const b = crypto.getRandomValues(new Uint8Array(9));
    return Array.from(b, (x) => (x % 36).toString(36)).join("");
  }
  const WID = /^[a-z0-9]{6,24}$/;

  // ---------------------------------------------------------------- the set (transapp/marks.py, the same rules)
  function checkPage(page) {
    if (typeof page !== "string" || !page || page.length > 200 || page.startsWith(".") || /[\/\\\0]/.test(page) || page === "__proto__")
      throw mkErr("no_page", "no such page in this project", 404);
    return page;
  }
  function lineKey(line) {
    const ok = typeof line === "number" ? Number.isInteger(line) : typeof line === "string" && /^(0|[1-9][0-9]{0,5})$/.test(line);
    const n = ok ? Number(line) : -1;
    if (!(n >= 0 && n <= LINE_MAX)) throw mkErr("bad_input", "line: a whole number");
    return String(n);
  }
  /** Plain text as stored: NFC, line ends as one "\n", every other control and format character removed (the two
   * joiners stay: Korean and emoji sequences need them), outer blanks cut. Longer than `most` is refused, not cut. */
  function cleanText(text, most, what = "note") {
    if (text === null || text === undefined) return "";
    if (typeof text !== "string") throw mkErr("bad_input", `${what}: text`);
    if (text.length > most * 8) throw mkErr("too_long", `${what}: at most ${most} characters`);
    let s = text.replace(/\r\n?/g, "\n").replace(/\t/g, " ").normalize("NFC");
    s = s.replace(/[\p{Cc}\p{Cf}\p{Cs}\p{Co}\p{Cn}]/gu, (c) => (c === "\n" || c === ZWJ || c === ZWNJ ? c : ""));
    s = s.split("\n").map((x) => x.trimEnd()).join("\n").trim();
    if ([...s].length > most) throw mkErr("too_long", `${what}: at most ${most} characters`);
    return s;
  }
  /** A comment as it goes to this app's translator with a line (the edit's `hint`): on one line; "" for nothing. */
  const cleanHint = (text) => cleanText(text, NOTE_MAX, "hint").split(/\s+/).filter(Boolean).join(" ");
  const num = (v) => typeof v === "number" && Number.isFinite(v) && v >= 0 && v < 1e12;
  function box(v) {
    if (!Array.isArray(v) || v.length !== 4) return null;
    const out = [];
    for (const x of v) { if (typeof x !== "number" || !Number.isFinite(x) || Math.abs(x) > 1e7) return null; out.push(Math.round(x)); }
    return out[0] < out[2] && out[1] < out[3] ? out : null;
  }
  function iou(a, b) {
    a = box(a); b = box(b);
    if (!a || !b) return 0;
    const w = Math.min(a[2], b[2]) - Math.max(a[0], b[0]), h = Math.min(a[3], b[3]) - Math.max(a[1], b[1]);
    if (w <= 0 || h <= 0) return 0;
    const inter = w * h;
    return inter / ((a[2] - a[0]) * (a[3] - a[1]) + (b[2] - b[0]) * (b[3] - b[1]) - inter);
  }
  /** The fields of a line that an edit can set, as kept in a mark (`was` / `got`): what "Undo this change" puts back
   * and compares. From a line of the opened project (its `keep` is always there) or from a stored mark. */
  function lineFields(u) {
    const e = u && typeof u === "object" ? u : {};
    const out = { tr: String(e.tr ?? "").slice(0, TR_MAX) };
    if (typeof e.keep === "boolean") out.keep = e.keep;
    if (typeof e.scale === "number" && Number.isFinite(e.scale) && e.scale) out.scale = Math.round(e.scale * 100) / 100;
    if (typeof e.font === "string" && e.font) out.font = e.font.slice(0, 80);
    if (e.dir === "v" || e.dir === "h") out.dir = e.dir;
    const b = box(e.box);
    if (b) { out.box = b; if (Number.isInteger(e.px) && e.px >= 9 && e.px <= 400) out.px = e.px; }
    const lk = lookCopy(e.look);
    if (lk) out.look = lk;
    return out;
  }
  const fieldsOk = (v) => !!v && typeof v === "object" && !Array.isArray(v) && sameFields(lineFields(v), v);
  function cleanMark(m) {
    if (!m || typeof m !== "object" || Array.isArray(m) || !STATES.includes(m.state) || !num(m.t)) return null;
    const out = { state: m.state, t: m.t, seq: num(m.seq) ? Math.floor(m.seq) : 0 };
    try {
      out.note = cleanText(m.note, NOTE_MAX);
      if (m.reply) out.reply = cleanText(m.reply, REPLY_MAX, "reply");
    } catch (e) { return null; }
    const at = box(m.at);
    if (at) out.at = at;
    if ("reply" in out && num(m.reply_t)) out.reply_t = m.reply_t;
    if (APP_CODES.includes(m.code)) out.code = m.code;
    if (DOERS.includes(m.by)) out.by = m.by;
    if (out.state === "waiting") {
      if (m.queued === "app") {
        out.queued = "app";
        if (fieldsOk(m.was)) out.was = lineFields(m.was);
        if (num(m.qt)) out.qt = m.qt;   // (the cloud only: when this app took the mark)
      }
      return out;
    }
    if (num(m.done_t)) out.done_t = m.done_t;
    for (const k of ["was", "got"]) if (fieldsOk(m[k])) out[k] = lineFields(m[k]);
    for (const k of ["seen", "kept", "undone"]) if (m[k] === true) out[k] = true;
    return out;
  }
  const emptySet = () => ({ v: 1, rev: 0, seq: 0, pages: {}, ws: [] });
  /** The set as it may be used: anything that is not a well-formed mark is left out (never an error). */
  function clean(data) {
    const out = emptySet();
    if (!data || typeof data !== "object" || Array.isArray(data) || data.v !== 1 || !data.pages || typeof data.pages !== "object" || Array.isArray(data.pages)) return out;
    out.rev = num(data.rev) ? Math.floor(data.rev) : 0;
    let top = num(data.seq) ? Math.floor(data.seq) : 0, n = 0;
    for (const [page, pd] of Object.entries(data.pages)) {
      try { checkPage(page); } catch (e) { continue; }
      if (!pd || typeof pd !== "object" || Array.isArray(pd)) continue;
      const entry = { lines: {} };
      let note = "";
      try { note = cleanText(pd.note, NOTE_MAX); } catch (e) { note = ""; }
      if (note) entry.note = note;
      const ok = Array.isArray(pd.ok) ? pd.ok.map(box).filter(Boolean).slice(-OK_MAX) : [];
      if (ok.length) entry.ok = ok;
      for (const [k0, m0] of Object.entries(pd.lines && typeof pd.lines === "object" && !Array.isArray(pd.lines) ? pd.lines : {})) {
        let k;
        try { k = lineKey(k0); } catch (e) { continue; }
        const m = cleanMark(m0);
        if (!m || n >= MARKS_MAX) continue;
        entry.lines[k] = m; top = Math.max(top, m.seq); n++;
      }
      if (Object.keys(entry.lines).length || entry.note || entry.ok) out.pages[page] = entry;
    }
    out.seq = top;
    if (typeof data.w === "string" && WID.test(data.w)) out.w = data.w;
    out.ws = Array.isArray(data.ws) ? data.ws.filter((x) => typeof x === "string" && WID.test(x)).slice(-12) : [];
    return out;
  }
  const count = (data, state = "waiting") => Object.values(data.pages).reduce((a, pd) => a + Object.values(pd.lines).filter((m) => m.state === state).length, 0);
  const finishedTime = (m) => m.done_t || m.reply_t || m.t;
  const tidy = (data) => { for (const [p, pd] of Object.entries(data.pages)) if (!Object.keys(pd.lines).length && !pd.note && !pd.ok?.length) delete data.pages[p]; };
  /** Finished records older than FINISHED_AGE, or beyond FINISHED_MAX (the oldest first), go; pages left empty go. */
  function trim(data, now) {
    const fin = [];
    for (const [page, pd] of Object.entries(data.pages)) for (const [k, m] of Object.entries(pd.lines)) if (m.state !== "waiting") fin.push([finishedTime(m), page, k]);
    fin.sort((a, b) => a[0] - b[0]);
    const old = fin.filter((x) => now - x[0] > FINISHED_AGE), rest = fin.filter((x) => now - x[0] <= FINISHED_AGE);
    for (const [, page, k] of [...old, ...rest.slice(0, Math.max(0, rest.length - FINISHED_MAX))]) delete data.pages[page].lines[k];
    tidy(data);
  }
  const pageOf = (data, page, make = false) => {
    let pd = own(data.pages, page);
    if (!pd && make) pd = data.pages[page] = { lines: {} };
    return pd || null;
  };
  const markOf = (data, page, k) => own(pageOf(data, page)?.lines, k) || null;
  const nextSeq = (data) => (data.seq += 1);

  /** The person's (or, for `reply`, the agent's) changes on a set, as marks.py apply. lines(page) -> {key: {bbox}} of
   * the page as the opened project reads it, or null when it has no such page. Throws mkErr; the caller applies it to
   * a copy, so a refused list changes nothing. */
  function applyOps(data, ops, who, lines, now) {
    if (!Array.isArray(ops) || !ops.length || ops.length > OPS_MAX) throw mkErr("bad_input", `ops: a list of 1 to ${OPS_MAX} changes`);
    const allowed = who === "agent" ? AGENT_OPS : USER_OPS, known = new Map();
    const pageLines = (page) => {
      if (!known.has(page)) known.set(page, lines ? lines(page) : null);
      if (known.get(page) === null) throw mkErr("no_page", "no such page in this project", 404);
      return known.get(page);
    };
    for (const op of ops) {
      if (!op || typeof op !== "object" || Array.isArray(op) || typeof op.op !== "string") throw mkErr("bad_input", "ops: objects with an op");
      const name = op.op;
      if (!USER_OPS.includes(name) && !AGENT_OPS.includes(name)) throw mkErr("bad_input", "unknown op");
      if (!allowed.includes(name))
        throw mkErr("not_allowed", who === "agent" ? "marks are made and removed by the person only; an agent answers with reply" : "reply is the agent's answer", 403);
      const page = "page" in op ? checkPage(op.page) : null, k = "line" in op ? lineKey(op.line) : null;
      if (["set", "clear", "remove", "keep", "reply"].includes(name) && (page === null || k === null)) throw mkErr("bad_input", `${name}: page and line`);
      if (name === "set") {
        const cur = own(pageLines(page), k);
        if (!cur) throw mkErr("no_line", `no line ${k} on this page`, 404);
        const m = markOf(data, page, k), note = "note" in op ? cleanText(op.note, NOTE_MAX) : null;
        if (m && m.state === "waiting") {
          if (note !== null && note !== m.note) { m.note = note; m.seq = nextSeq(data); }
          continue;
        }
        if (count(data) >= MARKS_MAX) throw mkErr("too_many", `at most ${MARKS_MAX} marked lines in a project`, 409);
        const fresh = { state: "waiting", note: note || "", t: now, seq: nextSeq(data) };
        if (box(cur.bbox)) fresh.at = box(cur.bbox);
        pageOf(data, page, true).lines[k] = fresh;
      } else if (name === "clear") {
        const m = markOf(data, page, k);
        if (m && m.state === "waiting") delete data.pages[page].lines[k];
      } else if (name === "page_note") {
        if (page === null) throw mkErr("bad_input", "page_note: page");
        const note = cleanText(op.note, NOTE_MAX);
        if (note) { pageLines(page); pageOf(data, page, true).note = note; }
        else if (pageOf(data, page)) delete data.pages[page].note;
      } else if (name === "remove") {
        const m = markOf(data, page, k);
        if (m && m.state !== "waiting") delete data.pages[page].lines[k];
      } else if (name === "clear_finished") {
        for (const [p, pd] of Object.entries(data.pages))
          if (page === null || p === page) for (const [x, m] of Object.entries(pd.lines)) if (m.state !== "waiting") delete pd.lines[x];
      } else if (name === "seen" || name === "keep_all") {
        for (const pd of Object.values(data.pages)) for (const m of Object.values(pd.lines)) {
          if (m.state === "waiting") continue;
          m.seen = true;
          if (name === "keep_all" && m.state === "done") m.kept = true;
        }
      } else if (name === "left_ok") {
        const b = box(op.box);
        if (page === null || !b) throw mkErr("bad_input", "left_ok: page and box (four numbers, x0 < x1, y0 < y1)");
        pageLines(page);
        const pd = pageOf(data, page, true), ok = pd.ok || [];
        if (!ok.some((x) => iou(b, x) >= IOU_MIN)) pd.ok = [...ok, b].slice(-OK_MAX);
      } else if (name === "left_ok_undo") {   // its Undo: the kept boxes overlapping it go (transapp/marks.py)
        const b = box(op.box);
        if (page === null || !b) throw mkErr("bad_input", "left_ok_undo: page and box (four numbers, x0 < x1, y0 < y1)");
        const pd = data.pages[page];
        if (pd?.ok?.length) { const rest = pd.ok.filter((x) => iou(b, x) < IOU_MIN); if (rest.length) pd.ok = rest; else delete pd.ok; }
      } else if (name === "keep") {
        const m = markOf(data, page, k);
        if (m && m.state !== "waiting") m.seen = m.kept = true;
      } else if (name === "reply") {
        const text = cleanText(op.text, REPLY_MAX, "text");
        if (!text) throw mkErr("bad_input", "text: the answer, 1 to 1000 characters");
        const m = markOf(data, page, k);
        if (!m) throw mkErr("not_found", `line ${k} of page ${page} is not marked`, 404);
        m.reply = text; m.reply_t = now; m.seq = nextSeq(data);
        delete m.code;
        if (m.state === "waiting") { m.state = "answered"; m.by = "agent"; delete m.queued; delete m.was; delete m.qt; }
        delete m.seen;
      }
    }
    tidy(data);
  }
  function finish(m, by, now, was, got) {
    m.state = "done"; m.by = by; m.done_t = now;
    for (const k of ["queued", "qt", "seen", "kept", "undone", "code"]) delete m[k];
    if (by === "app") { delete m.reply; delete m.reply_t; }
    if (was) m.was = was; else delete m.was;
    if (got) m.got = got; else delete m.got;
  }
  /** `by` changed these lines of one page (before / after: {key: fields}): marks.py changed. -> the keys done now.
   * A line that is done already keeps its first `was` while only the doer changed it; changed by the person since (it
   * reads otherwise than the doer left it), its `was` is what the person made of it: "Undo this change" goes back there.
   * (Two of the doer's changes settled at the same moment: the first one's `got` is already the line as it is now.) */
  function changedSet(data, page, keys, by, before, after, now) {
    const pd = pageOf(data, page), out = [];
    if (!pd) return out;
    for (const k of keys) {
      const m = own(pd.lines, k);
      if (!m) continue;
      let was = own(before, k) || null;
      const got = own(after, k) || null;
      if (was && got && sameFields(was, got)) continue;
      if (m.state === "done" && !m.undone && m.was && (!was || !m.got || m.done_t === now || sameFields(was, m.got))) was = m.was;
      else if (m.state === "waiting" && m.queued === "app" && m.was && !was) was = m.was;
      finish(m, by, now, was, got);
      m.seq = nextSeq(data);
      out.push(k);
    }
    return out;
  }
  /** "Redo with this app" took these waiting marks of one page (fields: {key: the line's fields now}). */
  function queueApp(data, page, keys, fields, now) {
    const pd = pageOf(data, page), out = [];
    if (!pd) return out;
    for (const k of keys) {
      const m = own(pd.lines, k);
      if (!m || m.state !== "waiting" || m.queued) continue;
      m.queued = "app"; m.was = own(fields, k) || lineFields(null); m.qt = now; m.seq = nextSeq(data);
      out.push(k);
    }
    return out;
  }
  /** This app's answer to the marks it took: results {key: "changed" | one of APP_CODES}; marks.py app_result. */
  function appResult(data, page, results, after, now) {
    const pd = pageOf(data, page), out = [];
    if (!pd) return out;
    for (const [k, res] of Object.entries(results)) {
      const m = own(pd.lines, k);
      if (!m || m.state !== "waiting" || m.queued !== "app") continue;
      if (res === "changed") finish(m, "app", now, m.was || null, own(after, k) || null);
      else if (APP_CODES.includes(res) && res !== "failed") {
        m.state = "answered"; m.by = "app"; m.code = res; m.reply_t = now;
        for (const x of ["queued", "qt", "was", "seen", "reply"]) delete m[x];
      } else { delete m.queued; delete m.was; delete m.qt; }
      m.seq = nextSeq(data);
      out.push(k);
    }
    return out;
  }
  function undoneSet(data, page, k) {
    const m = markOf(data, page, k);
    if (!m || m.state !== "done") return false;
    m.undone = true; m.seen = true; m.seq = nextSeq(data);
    delete m.kept;
    return true;
  }
  /** ... and it was not undone after all: the task was refused, the line as it was. */
  function undoneNot(data, page, k) {
    const m = markOf(data, page, k);
    if (!m || !m.undone) return;
    delete m.undone;
    m.seq = nextSeq(data);
  }
  /** The identity guard, when the marks are read beside the opened project: a mark whose page or line is gone, or
   * whose line's box no longer overlaps the box it was ticked at, is dropped. A mark that says "this app is redoing
   * it" while nobody watches that redo (info.active: the project is at work; info.mine: this tab sent it) and the
   * line does not wait for the translator is settled from what the line reads: changed = done by this app, else it
   * waits again. */
  function guardSet(data, lines, info, now) {
    for (const [page, pd] of Object.entries(data.pages)) {
      const cur = lines(page);
      if (cur === null) { delete data.pages[page]; continue; }
      for (const [k, m] of Object.entries(pd.lines)) {
        const u = own(cur, k);
        if (!u || (m.at && iou(m.at, u.bbox) < IOU_MIN)) { delete pd.lines[k]; continue; }
        if (m.queued !== "app" || info.active || info.mine(page, k) || u.pending || now - (m.qt || 0) < QUEUED_HEAL) continue;
        if (m.was && !sameFields(u.f, m.was)) finish(m, "app", now, m.was, u.f);
        else { delete m.queued; delete m.was; delete m.qt; }
        m.seq = nextSeq(data);
      }
    }
    tidy(data);
  }

  // ---------------------------------------------------------------- the opened project
  /** lines(page) -> {key: {bbox, pending, src, stray, keep, f: the line's fields}} | null, from an opened project. */
  function linesOf(job) {
    const cache = new Map();
    return (page) => {
      if (cache.has(page)) return cache.get(page);
      const p = (job?.pages || []).find((x) => x && x.name === page);
      let out = null;
      if (p && Array.isArray(p.units)) {
        out = {};
        for (const u of p.units) {
          let k;
          try { k = lineKey(u?.id); } catch (e) { continue; }
          out[k] = { bbox: u.bbox, pending: !!u.pending, src: typeof u.src === "string" ? u.src : "", stray: !!u.stray, keep: !!u.keep, f: lineFields(u) };
        }
      }
      cache.set(page, out);
      return out;
    };
  }
  const opened = (job) => !!job && !job.lock && Array.isArray(job.pages) && job.pages.length > 0;
  const pageJob = (id) => (typeof MG !== "undefined" && MG.job?.id === id ? MG.job : null);
  const jobFor = async (id) => pageJob(id) || cloudJob(id);
  /** {key: fields} of some lines, from {key: line} / a list of lines / lines(page)'s answer. */
  function fieldsMap(src, keys) {
    const out = {};
    if (!src || typeof src !== "object") return out;
    const get = Array.isArray(src) ? (k) => src.find((u) => u && String(u.id) === k) : (k) => own(src, k);
    for (const k of keys) { const u = get(k); if (u && typeof u === "object") out[k] = u.f && typeof u.f === "object" ? u.f : lineFields(u); }
    return out;
  }

  // ---------------------------------------------------------------- one project's state in this tab
  // mem: the set as this tab knows it (the stored one + its own changes not written yet); log: the journal
  // [{fn(set, now), at, w}] (w = the write that carried it, "" = not written yet); work: what this tab watches
  // (todo: pages of "Redo with this app" not sent yet; curs: tasks sent, [{by, page, keys, before?, rev, upd, at, seen}];
  // by "app", "agent", or "back": an "Undo this change"; asked: the price question that stands open, a promise)
  function S(id) {
    let st = MC.p.get(id);
    if (!st) {
      st = { id, mem: null, log: [], chain: Promise.resolve(), timer: null, flying: null, wroteAt: 0, fails: 0, settling: false,
        work: { todo: [], curs: [], sending: false, tries: 0, notBefore: 0, asked: null } };
      MC.p.set(id, st);
    }
    return st;
  }
  const tell = (st, err) => {
    if (!err && !st.mem) return;
    try { window.mkOnStore?.(st.id, err ? null : clone(st.mem), err || null); } catch (e) { /* the page's own trouble */ }
  };
  function serial(st, fn) {
    const p = st.chain.then(fn, fn), tail = p.catch(() => {});
    st.chain = tail;
    return p;
  }
  /** One write at a time across this browser's tabs. A lock another tab holds too long is not waited for. */
  async function locked(id, fn) {
    const L = typeof navigator !== "undefined" ? navigator.locks : null;
    if (!L || typeof L.request !== "function") return fn();
    const ac = new AbortController(), timer = setTimeout(() => ac.abort(), LOCK_WAIT);
    let ran = false;
    try { return await L.request("willtoon-marks|" + id, { signal: ac.signal }, async () => { ran = true; clearTimeout(timer); return fn(); }); }
    catch (e) { if (ran || e?.name !== "AbortError") throw e; return fn(); }
    finally { clearTimeout(timer); }
  }
  async function ckOf(id, job) {
    const have = KEYS.cks.get(id);
    if (have) return have.ck;
    const j = job || await jobFor(id);
    return (await keyCk(id, j.key || null)).ck;
  }
  const revKey = (id) => "marks|" + id;
  const unsafe = () => mkErr("unsafe", "the stored marked lines are an older copy; they were not loaded", 409);
  /** The rev guard: a stored set older than the newest this browser opened is refused, as the detail's. */
  async function revCheck(id, rev) {
    try { await keyRevCheck(revKey(id), rev); }
    catch (e) { if (e instanceof WTCrypto.CryptError && e.code === "stale") throw unsafe(); throw e; }
  }
  const revKnown = (id) => Number(KEYS.revs?.[revKey(id)] || 0);
  /** The stored set, opened ({} of no marks when the project has no object): the newest one, under the name of the rev
   * the Worker names; one that does not open so, or holds another rev, is refused ("unsafe"). */
  async function readStored(id, epoch, job) {
    const ck = await ckOf(id, job); live(epoch);
    let L, r;
    for (let k = 0; ; k++) {   // (a newer set written meanwhile removes the one named: 404 -> ask for the links again, once)
      L = await api(`/api/projects/${enc(id)}/marks/links`); live(epoch);
      if (!L.get) return emptySet();   // (none yet, or removed with nothing else: marks are lost, nothing else)
      if (!revOk(L.get.rev)) throw unsafe();
      r = await storeFetch(L.get.url);
      if (r.status !== 404 || k >= 1) break;
    }
    const rev = L.get.rev;
    if (!r.ok) throw new Error(t("cloud.fileFail", { status: r.status }));
    const sealed = new Uint8Array(await r.arrayBuffer()); live(epoch);
    let plain;
    try { plain = await WTCrypto.decryptBytes(ck, sealed, { job: id, name: nameOf(rev) }); }
    catch (e) { if (e instanceof WTCrypto.CryptError && e.code === "auth") throw unsafe(); throw e; }   // (sealed for another rev)
    live(epoch);
    let data;
    try { data = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(plain)); } catch (e) { throw new WTCrypto.CryptError("bad_format"); }
    if (!data || typeof data !== "object" || data.v !== 1) throw new WTCrypto.CryptError("bad_format");
    const set = clean(data);
    if (set.rev !== rev) throw unsafe();
    await revCheck(id, set.rev); live(epoch);
    return set;
  }
  async function put(u, bytes, epoch) {   // three tries; the link binds the type and the size
    const blob = new Blob([bytes], { type: "application/octet-stream" });
    for (let k = 0; k < 3; k++) {
      live(epoch);
      try { await putFile(u, blob, () => {}); return; } catch (e) { /* tried again */ }
    }
    throw Object.assign(new Error(t("toast.netFail")), { net: true });
  }
  /** Seal and upload: the JSON padded with blanks to the next whole 4 KiB step, so the size says little. */
  async function writeSet(id, set, epoch, job) {
    const ck = await ckOf(id, job); live(epoch);
    const body = new TextEncoder().encode(JSON.stringify(set));
    const plain = new Uint8Array(Math.max(STEP, Math.ceil(body.length / STEP) * STEP)).fill(32);
    plain.set(body);
    const sealed = await WTCrypto.encryptBytes(ck, plain, { job: id, name: nameOf(set.rev) }); live(epoch);
    let L;
    try { L = await postJSON(`/api/projects/${enc(id)}/marks/links`, { size: sealed.length, rev: set.rev }); }
    catch (e) {
      if (e.body?.code === "marks_too_large") throw mkErr("too_many", "too many marked lines in this project", 413);
      if (e.body?.code === "marks_moved") throw Object.assign(mkErr("moved", "the marked lines were written meanwhile", 409), { moved: true });
      throw e;
    }
    live(epoch);
    await put(L.put, sealed, epoch);
    await revCheck(id, set.rev);
  }
  /** One read (and, when there is something to write, one write) of a project. Inside serial + locked.
   * job: the opened project, when the identity guard is to run. -> st.mem */
  async function cycle(st, epoch, job) {
    const take = st.log.slice();
    const stored = await readStored(st.id, epoch, job);
    const now = nowS();
    // the writes of this tab that the stored set knows are done with; the rest is put on it (again)
    let known = -1;
    take.forEach((e, i) => { if (e.w && stored.ws.includes(e.w)) known = i; });
    let base = clone(stored);
    const kept = [];
    for (const e of take.slice(known + 1)) {
      if (now - e.at > LOG_AGE) continue;
      const next = clone(base);
      try { e.fn(next, now); base = next; kept.push(e); } catch (err) { /* refused on this set (its line is gone): dropped */ }
    }
    if (opened(job)) {
      const mine = new Set();
      for (const c of [...st.work.curs, ...st.work.todo.flatMap((T) => T.items)]) if (c.by === "app") for (const k of c.keys) mine.add(c.page + "|" + k);
      guardSet(base, linesOf(job), { active: mgActive(job.state), mine: (page, k) => mine.has(page + "|" + k) }, now);
    }
    trim(base, now);
    const wrote = JSON.stringify(base.pages) !== JSON.stringify(stored.pages);
    if (!wrote) kept.length = 0;   // (the stored set holds all of it already)
    if (wrote) {
      base.rev = Math.max(stored.rev + 1, revKnown(st.id) + 1, Math.floor(now));
      base.w = rid(); base.ws = [...stored.ws.slice(-11), base.w];
      st.wroteAt = Date.now();
      await writeSet(st.id, base, epoch, job);
      for (const e of kept) e.w = base.w;
      try { MC.chan?.postMessage({ id: st.id, rev: base.rev }); } catch (e) { /* no channel */ }
    }
    live(epoch);
    // changes made while this ran: after the ones written, and on the set in memory again
    const late = st.log.filter((e) => !take.includes(e));
    const mem = clone(base);
    for (const e of late) { try { e.fn(mem, nowS()); } catch (err) { /* dropped at its own write */ } }
    st.log = [...kept, ...late].slice(-LOG_MAX);
    const differs = !st.mem || JSON.stringify(st.mem.pages) !== JSON.stringify(mem.pages) || st.mem.rev !== mem.rev;
    st.mem = mem;
    return { mem, differs };
  }
  /** A cycle; when another tab or device wrote between its read and its upload link (marks_moved), read again (3 tries:
   * nothing of this tab is written or dropped by a cycle that ends so). */
  async function cycles(st, epoch, job) {
    for (let k = 0; ; k++) {
      try { return await cycle(st, epoch, job); } catch (e) { if (!e?.moved || k >= 2) throw e; }
    }
  }
  const run = (st, job) => { const epoch = CLOUD.epoch; return serial(st, () => locked(st.id, () => cycles(st, epoch, job))); };
  const unwritten = (st) => st.log.some((e) => !e.w);
  function schedule(st, wait = 0) {
    if (st.timer) return;
    st.timer = setTimeout(() => { st.timer = null; flush(st); }, Math.max(FIRST_WAIT, st.wroteAt + WRITE_GAP - Date.now(), wait));
  }
  /** Write what waits. Never rejects: a failure is tried again a few times, then the page is told and the unwritten
   * changes are dropped (the page reads the stored set again). */
  function flush(st) {
    const p = run(st, null).then((r) => {
      st.fails = 0;
      if (r.differs) tell(st);
      if (unwritten(st)) schedule(st);
    }, (e) => {
      if (e?.stale) return;
      const again = e?.code !== "too_many" && e?.code !== "unsafe" && !(e instanceof WTCrypto.CryptError) && (e?.moved || e?.net || !e?.status || e.status === 429 || e.status >= 500);
      if (again && st.fails < RETRY_MS.length) { schedule(st, RETRY_MS[st.fails++]); return; }
      st.fails = 0; st.log = st.log.filter((x) => x.w); st.mem = null;
      tell(st, e);
    }).finally(() => { if (st.flying === p) st.flying = null; });
    st.flying = p;
    return p;
  }
  /** Everything of this project written (or given up): before a task is sent, and for the tests. -> written? */
  async function flushNow(st) {
    for (let k = 0; k < 12; k++) {
      if (st.flying) { await st.flying; continue; }
      if (st.timer) { clearTimeout(st.timer); st.timer = null; }
      if (!st.mem) return false;
      if (!unwritten(st)) return true;
      await flush(st);
      if (st.timer) await new Promise((ok) => setTimeout(ok, 300));   // (a retry waits: once more after a moment)
    }
    return !!st.mem && !unwritten(st);
  }
  /** A change of the set: applied in memory at once (a refused one throws and changes nothing), written soon. */
  function mutate(st, fn) {
    if (!st.mem) throw mkErr("not_loaded", t("toast.netFail"), 503);
    const mem = clone(st.mem), now = nowS();
    fn(mem, now);
    tidy(mem);
    if (JSON.stringify(mem.pages) === JSON.stringify(st.mem.pages)) return clone(st.mem);
    st.mem = mem;
    st.log.push({ fn, at: now, w: "" });
    schedule(st);
    return clone(mem);
  }
  async function ready(st, job) {
    if (!st.mem) await run(st, job || null);
    return st;
  }

  // ---------------------------------------------------------------- tasks this tab watches (this app's redo, an agent's edit)
  async function follow(id) {   // the page shows what changed (the open project only; unsaved lines stay in their boxes)
    try {
      if (!pageJob(id)) return;
      await mgLoad();
      if (!pageJob(id)) return;
      if (MG.dirty.size) await mgRefresh(); else await mgOpen(id, true);
    } catch (e) { /* the page catches up at its next poll */ }
  }
  const failAll = (st, items) => st.mem && mutate(st, (set, now) => { for (const it of items) appResult(set, it.page, Object.fromEntries(it.keys.map((k) => [k, "failed"])), null, now); });
  /** The tasks of a redo: [{fields, items: [{by, page, keys}]}]. A service whose GPU job takes every field in the
   * many-page edit (features.edits_full): all pages in one task (one price, one of the day's tasks), more only where a
   * sealed task's limits want it. Each line goes with the text it has now (`was`): a task that came twice finds its lines
   * done, letters nothing and costs nothing. Any other service: one task per page, as before. */
  function redoTasks(items) {
    const some = items.filter((it) => it.keys.length);
    if (APP.info?.features?.edits_full !== true)
      return some.map((it) => ({ fields: { page: it.page, units: it.units }, items: [{ by: "app", page: it.page, keys: it.keys }] }));
    const tasks = [], size = (u) => new TextEncoder().encode(JSON.stringify(u)).length + 1;
    let T = null, room = 0;
    for (const it of some) it.units.forEach((u0, i) => {
      const u = { ...u0, was: it.raw.get(it.keys[i]) ?? "" }, n = size(u);
      let k = T ? T.items.findIndex((x) => x.page === it.page) : -1;
      if (!T || n > room || (k < 0 ? T.items.length >= TASK_PAGES : T.items[k].keys.length >= TASK_LINES)) {
        tasks.push(T = { fields: { edits: [], what: "edit" }, items: [] });
        room = TASK_BYTES; k = -1;
      }
      if (k < 0) {
        T.fields.edits.push({ page: it.page, units: [] });
        k = T.items.push({ by: "app", page: it.page, keys: [] }) - 1;
        room -= 64;   // (the page's own part)
      }
      T.fields.edits[k].units.push(u); T.items[k].keys.push(it.keys[i]);
      room -= n;
    });
    return tasks;
  }
  const movedOn = (job, T) => mgActive(job.state) || Number(job.rev || 0) > T.rev || Number(job.updated || 0) > T.upd;
  const itemsLeft = (W) => W.todo.splice(0).flatMap((T) => T.items);
  async function sendNext(st, job) {
    const W = st.work, T = W.todo[0];
    if (!T || W.sending) return;
    const taken = () => {
      W.todo.shift(); W.tries = 0;
      for (const it of T.items) W.curs.push({ by: "app", page: it.page, keys: it.keys, rev: T.rev, upd: T.upd, at: Date.now(), seen: false });
    };
    // its answer was lost on the way: a project that moved on since has it, and it is not sent a second time; nor is one
    // whose price was agreed to long ago
    if (T.lost && movedOn(job, T)) { taken(); return; }
    if (T.lost && Date.now() - T.lost > LOST_MS) throw Object.assign(new Error(t("toast.netFail")), { net: true });
    W.sending = true;
    T.rev = Number(job.rev || 0); T.upd = Number(job.updated || 0);
    try {
      await cloudTask(st.id, "edit", T.fields, null, T.clear || null);
      taken();
    } catch (e) {
      if (e?.stale) throw e;
      const c = e?.body?.code || "";
      if (e?.net || e?.status >= 500) {
        T.lost ||= Date.now();
        let now = null;
        try { now = await cloudJob(st.id); } catch (e2) { if (e2?.stale) throw e2; }
        if (now && movedOn(now, T)) { taken(); return; }
        if (!now) { W.notBefore = Date.now() + SEND_AGAIN_MS; return; }   // (nobody can say yet: asked before anything is sent again)
      }
      if ((e?.net || c === "busy" || c === "rate_limited" || c === "rate_limited_starts" || e?.status >= 500) && ++W.tries <= SEND_TRIES) { W.notBefore = Date.now() + SEND_AGAIN_MS; return; }
      throw e;
    } finally { W.sending = false; }
  }
  /** What became of the tasks sent for this project, and the next page of a redo. job: the project as read just now. */
  async function settleNow(st, job, own_) {
    const W = st.work;
    if (!opened(job) || !(W.curs.length || W.todo.length)) return;
    await ready(st, job);
    const active = mgActive(job.state), now = Date.now(), ended = [];
    for (const c of [...W.curs]) {
      if (active) { c.seen = true; continue; }
      const moved = c.seen || Number(job.rev || 0) > c.rev || Number(job.updated || 0) > c.upd;
      if (!moved && now - c.at < TASK_WAIT) continue;   // not taken up yet
      W.curs.splice(W.curs.indexOf(c), 1); ended.push(c);
    }
    if (ended.length) {
      const lines = linesOf(job), failed = !!job.error_code;
      const left = new Set(Array.isArray(job.lines_failed) ? job.lines_failed : []);   // (the pages whose lines did not come, the others did)
      const before = JSON.stringify(st.mem.pages);
      mutate(st, (set, t0) => {
        for (const c of ended) {
          if (c.by === "back") { if (failed) for (const k of c.keys) undoneNot(set, c.page, k); continue; }
          const cur = lines(c.page) || {}, after = fieldsMap(cur, c.keys);
          if (c.by !== "app") { changedSet(set, c.page, c.keys.filter((k) => own(cur, k) && !cur[k].pending), "agent", c.before, after, t0); continue; }
          const res = {};
          for (const k of c.keys) {
            const m = markOf(set, c.page, k), u = own(cur, k);
            if (!m || m.queued !== "app") continue;
            res[k] = !u || u.pending ? "failed" : !sameFields(u.f, m.was) ? "changed" : failed || left.has(c.page) ? "failed" : "same";
          }
          appResult(set, c.page, res, after, t0);
        }
      });
      if (JSON.stringify(st.mem.pages) !== before) tell(st);
      if (failed && ended.some((c) => c.by === "back") && ["no_undo", "undo_paused"].includes(job.error_code))
        try { toast(tLater(t, "code." + job.error_code), true, 9000); } catch (e) { /* no page */ }
      if (own_) follow(st.id);   // (read by this file, not by the page: the page reads the lines again)
    }
    if (!active && !W.curs.some((c) => c.by === "app") && W.todo.length && now >= W.notBefore) {
      try { await sendNext(st, job); if (W.curs.some((c) => c.by === "app")) follow(st.id); }
      catch (e) {
        if (e?.stale) return;
        failAll(st, itemsLeft(W)); tell(st);
        try { toast(e.message, true, 8000); } catch (e2) { /* no page */ }
      }
    }
    if (!(W.curs.length || W.todo.length)) schedule(st);
  }
  function settle(job, own_ = false) {
    const st = job && MC.p.get(job.id);
    if (!st || st.settling || !(st.work.curs.length || st.work.todo.length)) return Promise.resolve();
    st.settling = true;
    return settleNow(st, job, own_).catch(() => {}).finally(() => { st.settling = false; });
  }
  /** While something is watched: the project asked now and then (the page's own poll stops when it thinks nothing is
   * on its way, and does not ask while the tab is hidden). */
  function watch() {
    if (MC.watch) return;
    const tick = async () => {
      MC.watch = true;   // (running: no second one beside it)
      const epoch = CLOUD.epoch;
      for (const st of [...MC.p.values()]) {
        if (!(st.work.curs.length || st.work.todo.length) || st.settling) continue;
        try {
          const pj = pageJob(st.id), fresh = pj && MG.poll && !document.hidden;
          const job = fresh ? pj : await cloudJob(st.id);
          if (CLOUD.epoch !== epoch) break;
          await settle(job, !fresh);
        } catch (e) { if (e?.stale) break; }
      }
      MC.watch = CLOUD.epoch === epoch && [...MC.p.values()].some((st) => st.work.curs.length || st.work.todo.length)
        ? setTimeout(tick, document.hidden ? WATCH_HIDDEN_MS : WATCH_MS) : null;
    };
    MC.watch = setTimeout(tick, WATCH_MS);
  }

  // ---------------------------------------------------------------- the store (window.markStore in the cloud)
  const store = {
    hosted: true,
    /** The project's marks, read from the store now (the identity guard runs beside the opened project). */
    async load(id) {
      const st = S(id);
      let job = null;
      try { job = await jobFor(id); } catch (e) { if (e?.stale) throw e; }
      try { return clone((await run(st, job)).mem); }
      catch (e) { if (e instanceof WTCrypto.CryptError && e.code === "stale") throw unsafe(); throw e; }
    },
    /** The person's changes (marks.py USER_OPS) -> the set after them; written a moment later. */
    async apply(id, ops) {
      const job = await jobFor(id), lines = linesOf(job);
      const st = await ready(S(id), job);
      return mutate(st, (set, now) => applyOps(set, ops, "user", lines, now));
    },
    /** The agent's answer to a mark (web/agent_backend.js markReply) -> the set after it. */
    async reply(id, page, line, text) {
      const st = await ready(S(id));
      const set = mutate(st, (s, now) => applyOps(s, [{ op: "reply", page, line, text }], "agent", null, now));
      tell(st);
      return set;
    },
    /** The marks for an agent's tool: what its own finished edits made of them is settled first. */
    async forAgent(id) {
      const st = S(id);
      if (st.work.curs.length) { try { await settle(await cloudJob(id), true); } catch (e) { if (e?.stale) throw e; } }
      return this.load(id);
    },
    /** "Redo with this app": the waiting marks of these pages (null = all) go to this app's translator as one sealed
     * edit task (redoTasks), its whole price asked once, before a mark is touched (Cancel: nothing sent, nothing changed).
     * -> {queued: lines sent or to be sent, answered: lines settled at once, skipped: [{page, why}]} */
    async redoApp(id, pages) {
      const st = S(id), W = st.work;
      if (pages != null && (!Array.isArray(pages) || pages.length > 2000 || !pages.every((p) => typeof p === "string"))) throw mkErr("bad_input", "pages: a list of page names");
      const job = await cloudJob(id);
      if (!opened(job)) throw mkErr("locked", "this project does not open in this tab", 409);
      if (mgActive(job.state) || W.todo.length || W.curs.some((c) => c.by === "app")) throw mkErr("busy", "this project is being worked on right now", 409);
      await run(st, job);
      while (W.asked) await W.asked;   // (one question at a time: a second press finds the marks as the first one left them)
      const lines = linesOf(job), items = [], skipped = [];
      for (const p of job.pages) {
        const pd = pageOf(st.mem, p.name);
        if (!pd || (pages && !pages.includes(p.name))) continue;
        const keys = Object.keys(pd.lines).filter((k) => pd.lines[k].state === "waiting" && !pd.lines[k].queued);
        if (!keys.length) continue;
        const who = typeof window.whoOfPage === "function" ? window.whoOfPage(id, p.name) : "app";
        const cur = lines(p.name) || {};
        const why = p.hidden === true ? "page_hidden" : who && who !== "app" ? "who" : Object.values(cur).some((u) => u.pending) ? "page_waiting" : "";
        if (why) { skipped.push({ page: p.name, why }); continue; }
        const it = { by: "app", page: p.name, keys: [], units: [], at: {}, was: {}, raw: new Map(p.units.map((u) => [String(u?.id), String(u?.tr ?? "")])) };
        for (const k of keys) {
          const u = own(cur, k);
          if (!u) continue;
          it.was[k] = u.f;
          if (u.keep) it.at[k] = "kept";
          else if (!u.src.trim() || u.stray) it.at[k] = "no_source";
          else { it.keys.push(k); it.units.push({ id: Number(k), retranslate: true, hint: cleanHint(pd.lines[k].note || pd.note || "") }); }
        }
        // (a page with text boxes beyond the confirmed ones waits for its own price; among others it would refuse them all)
        if (it.keys.length && window.boxEditPrice?.(job, { page: p.name, units: it.units })) { skipped.push({ page: p.name, why: "page_waiting" }); continue; }
        if (it.keys.length || Object.keys(it.at).length) items.push(it);
      }
      const queued = items.reduce((a, it) => a + it.keys.length, 0), answered = items.reduce((a, it) => a + Object.keys(it.at).length, 0);
      if (!items.length) return { queued: 0, answered: 0, skipped };
      let tasks = redoTasks(items);
      if (APP.info?.features?.edits_full === true && typeof window.boxTasksAsk === "function") {
        const asked = window.boxTasksAsk(job, tasks.map((T) => T.fields));
        W.asked = asked.then(() => {}, () => {});
        try { tasks = (await asked).map((x, i) => ({ ...tasks[i], ...x })); } finally { W.asked = null; }
        // (a mark that was answered or taken while the question stood open is not redone behind the person's back)
        const waits = (page, k) => { const m = own(pageOf(st.mem, page)?.lines || {}, k); return m?.state === "waiting" && !m.queued; };
        if (W.todo.length || W.curs.some((c) => c.by === "app") || !items.every((it) => [...it.keys, ...Object.keys(it.at)].every((k) => waits(it.page, k))))
          throw mkErr("busy", "this project was worked on meanwhile", 409);
      }
      mutate(st, (set, now) => {
        for (const it of items) { queueApp(set, it.page, [...it.keys, ...Object.keys(it.at)], it.was, now); appResult(set, it.page, it.at, null, now); }
      });
      // the stored marks say "this app is redoing it" before a task goes
      if (!(await flushNow(st))) throw Object.assign(new Error(t("toast.netFail")), { net: true });
      W.todo.push(...tasks);
      W.tries = SEND_TRIES;   // (the first task: refused = said now, not tried again behind the person's back)
      try { await sendNext(st, job); }
      catch (e) { failAll(st, itemsLeft(W)); W.tries = 0; tell(st); throw e; }
      W.tries = 0;
      if (W.todo.length || W.curs.length) watch();
      return { queued, answered, skipped };
    },
    /** "Undo this change" of one finished mark: the line's text and lettering as before the doer changed it, sent as
     * one sealed edit (the person's own); the mark stays done and says "undone". On price list v2 it goes as `back`: free,
     * the GPU job finds in the page's own history that the line read so before (else no_undo, and the mark is as it was),
     * and takes back only a change the line still shows: changed again since, it is no_undo here, before anything is sent
     * (the page's Undo takes both back). Refused: no_undo, changed_since (unless force), busy, look_not_kept (the line's
     * own lettering before cannot be sent back: see lookBack). */
    async undoLine(id, page, line, force) {
      const st = S(id);
      checkPage(page);
      const k = lineKey(line), job = await cloudJob(id);
      await run(st, opened(job) ? job : null);
      const m = markOf(st.mem, page, k);
      if (!m || m.state !== "done" || m.undone || !m.was) throw mkErr("no_undo", "this mark has no change to undo", 409);
      if (!opened(job)) throw mkErr("locked", "this project does not open in this tab", 409);
      if (mgActive(job.state)) throw mkErr("busy", "this project is being worked on right now", 409);
      const u = own(linesOf(job)(page) || {}, k);
      if (!u) throw mkErr("no_undo", "this mark has no change to undo", 409);
      const free = !!window.boxLineBack?.(job), since = !m.got || !sameFields(u.f, m.got);
      if (since && free) throw mkErr("no_undo", "the line was changed again after that; the page's own Undo can take both back", 409);
      if (since && !force) throw mkErr("changed_since", "the line was changed again after that; undo it all the same?", 409);
      const was = m.was;
      // the line's own lettering: the one it had is sent back, one it did not have is removed (look: null);
      // a look kept only as a fingerprint, or one the hosted edit cannot take back, refuses here (the page's Undo can)
      const back = lookBack(was.look);
      if (lookKept(was.look) === false || back === undefined) throw mkErr("look_not_kept", "the lettering before this change cannot be put back here; the page's own Undo can", 409);
      if (!sameFields(u.f, was)) {
        const unit = { id: Number(k), tr: was.tr, keep: !!was.keep, scale: was.scale || 0, font: was.font || "", dir: was.dir || "", box: was.box || null };
        if (was.box && "px" in was) unit.px = was.px;
        if (was.look || u.f.look) unit.look = back;   // (a line without a look before or now: no look field, as before 37)
        await cloudTask(id, "edit", { page, units: [unit], ...(free ? { back: 1 } : {}) });
        if (free) st.work.curs.push({ by: "back", page, keys: [k], rev: Number(job.rev || 0), upd: Number(job.updated || 0), at: Date.now(), seen: false });
      }
      await ready(st);
      mutate(st, (set) => { undoneSet(set, page, k); });
      if (st.work.curs.length) watch();
      return { ok: true, page, line: Number(k) };
    },
    /** An agent changed these lines of one page (window.marks.agentChanged). With o.after (the lines after the change)
     * their marks are done now; without it the change is a task that was only queued: the project is watched and the
     * marks are done when the task has ended and the lines really changed. o.before: the lines before the change
     * ({key: line} or a list of lines); o.job: the project as read before the task was sent.
     * -> the line keys done now. */
    async agentChanged(id, page, lineIds, o = {}) {
      const st = S(id);
      checkPage(page);
      const keys = [];
      for (const x of Array.isArray(lineIds) ? lineIds.slice(0, 5000) : []) { try { keys.push(lineKey(x)); } catch (e) { /* no line */ } }
      if (!keys.length) return [];
      await ready(st);
      const marked = keys.filter((k) => markOf(st.mem, page, k));
      if (!marked.length) return [];
      const job = o.job?.id === id ? o.job : await jobFor(id);
      const before = fieldsMap(o.before || (linesOf(job)(page) || {}), marked);
      await ready(st);
      if (o.after) {
        const after = fieldsMap(o.after, marked);
        let done = [];
        mutate(st, (set, now) => { done = changedSet(set, page, marked, "agent", before, after, now); });
        if (done.length) tell(st);
        return done;
      }
      st.work.curs.push({ by: "agent", page, keys: marked, before, rev: Number(job.rev || 0), upd: Number(job.updated || 0), at: Date.now(), seen: false });
      watch();
      return [];
    },
    /** The page shows a project (marks.js mkAfterRender): what its sent tasks made of the marks; the next page of a redo. */
    settle(job) { settle(job, false); },
    /** The marks for a project file (web/projfile_cloud.js): this tab's own changes in it, the store's own fields left
     * out; null: there are none. */
    async forFile(id) {
      const { v, rev, seq, pages } = (await run(S(id), null)).mem;
      return Object.keys(pages).length ? clone({ v, rev, seq, pages }) : null;
    },
    /** A project file's marks as the first set of a new project. More than one object holds: the finished ones stay behind. */
    async fromFile(id, data) {
      const set = clean(data), epoch = CLOUD.epoch;
      delete set.w; set.ws = []; set.rev = Math.floor(nowS());
      if (!Object.keys(set.pages).length) return;
      try { await writeSet(id, set, epoch, null); }
      catch (e) {
        if (e.code !== "too_many") throw e;
        for (const pd of Object.values(set.pages)) for (const [k, m] of Object.entries(pd.lines)) if (m.state !== "waiting") delete pd.lines[k];
        tidy(set);
        await writeSet(id, set, epoch, null);
      }
    },
    /** Everything of a project written (for the tests, and before the tab hands a project on). */
    async flush(id) { const st = MC.p.get(id); if (st) await flushNow(st); },
  };
  window.marksCloudStore = store;
  /** The account left the page (cloud.js cloudWipe): nothing of its marks stays in this file. */
  window.marksCloudWipe = () => {
    for (const st of MC.p.values()) { clearTimeout(st.timer); st.timer = null; st.log = []; st.mem = null; st.work.todo = []; st.work.curs = []; }
    MC.p.clear();
    if (MC.watch !== true) clearTimeout(MC.watch);
    MC.watch = null;
    try { window.mkWipe?.(); } catch (e) { /* the page's own trouble */ }
  };
  // another tab of this browser wrote a project's marks: the page reads them again (ids and revs only on the channel)
  try {
    MC.chan = new BroadcastChannel("willtoon-marks");
    MC.chan.onmessage = (e) => {
      const d = e.data;
      if (!d || typeof d.id !== "string" || !MC.p.has(d.id) || typeof inCloud !== "function" || !inCloud()) return;
      try { window.mkOnEvent?.({ id: d.id, rev: Number(d.rev) || 0 }); } catch (err) { /* the page's own trouble */ }
    };
  } catch (e) { MC.chan = null; }
})();
