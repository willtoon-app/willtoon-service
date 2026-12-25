// SPDX-License-Identifier: AGPL-3.0-only
// The project file (.willtoon, docs/CONTRACT.md §2.9) in the online service: the file is taken apart and put together in
// this tab, so the service sees sealed bytes only. window.pfcOpen and window.pfcSave for web/projfile.js; on a local server
// nothing here runs (there the server reads and writes the file: transapp/projfile.py).
//
// Opening: every entry read and checked against the file's own list (a damaged or cut-off file is refused before anything
// is sent), then sealed as a new project's uploads: one bundle a page (its entries' bytes in the list's order) and the
// list. The drawings and the marked lines are this browser's own objects (draw_cloud.js, marks_cloud.js): stored before the
// start, so that the job's end (deploy/openfile.py, which checks everything again and trusts nothing from here) is the
// last. Anything refused removes the new project again.
// Saving: every stored object of the project fetched and opened here, the page's text and drawing steps joined into one
// history as the page lists them (history_cloud.js hcView), the saved pages' contents named by their sha256 again. Read
// between two looks at the project's rev: a project that changed meanwhile is read once more.
"use strict";
(() => {
  const PAGE = /^[A-Za-z0-9][A-Za-z0-9-]{0,39}$/, SHA = /^[0-9a-f]{64}$/, STEP = /^s\d{4,9}$/;
  const FIRST = "manifest.json", LIST_MAX = 16 * 1048576, STEPS = 30, SEAL_TYPE = "application/octet-stream";
  // the undo history's saved pages a file brings: so many bytes a page and together (transapp/saved_pages.py CAPS), and never
  // more than an opening here takes (OPENS times the plan's bytes a project: deploy/worker/src/projfile.js OPEN_TIMES)
  const CAPS = { page: 128 * 1048576, all: 1024 * 1048576 }, OPENS = 4;
  // a page's files: the entry's name, the project's folder, what follows the page's name there (transapp/history.py BOX_FILES)
  const FILES = [["layout.json", "layout", ".json"], ["trans.json", "trans", ".json"], ["mask_text.png", "masks", "_text.png"],
    ["mask_bubbles.png", "masks", "_bubbles.png"], ["clean.png", "clean", ".png"], ["clean.json", "clean", ".json"], ["out.png", "out", ".png"],
    ["fit.json", "out", "_fit.json"], ["left.json", "out", "_left.json"], ["facts.json", "out", "_facts.json"]];
  const OPTIONS = ["src", "dst", "rtl", "strip", "font", "direction", "size", "caps", "honorifics", "sfx", "picture", "skip_plain", "finder", "art_text"];
  const KEPT = ["glossary", "names", "who_pages", "strip_cut", "finder_todo", "caption_look", "lang_answer"];   // (job.json's own fields that go on as they are)
  const REFUSED = { bad_project_file: "damaged", newer_file: "newer", open_timeout: "slow" };   // the job's refusals that need their own words
  const HEAD = ["willtoon", "format", "app", "src", "dst", "strip", "pages", "files"];   // (all the file's own list may hold: transapp/projfile.py MANIFEST_SPEC)
  const SAID = ["memory_full", "too_many_pages"];   // (... and those the page has a sentence for, t("err.…"))
  const te = new TextEncoder(), dec = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true });
  const isObj = (v) => !!v && typeof v === "object" && !Array.isArray(v);
  const pad = (n) => String(n).padStart(4, "0");
  const wait = (ms) => new Promise((ok) => setTimeout(ok, ms));
  const urlOf = (id) => `/api/projects/${encodeURIComponent(id)}`;
  /** a file that is not opened: the reason, worded by projfile.js pfWhy */
  const fail = (k) => Object.assign(new Error(k), { pf: k });
  const liveNow = () => { const epoch = CLOUD.epoch; return () => { if (CLOUD.epoch !== epoch) throw staleErr(); }; };
  /** a failure in the page's words: what does not open with this account's key */
  const plainly = (fn) => async (...a) => {
    try { return await fn(...a); } catch (e) { throw e instanceof WTCrypto.CryptError ? new Error(cryptText(e)) : e; }
  };
  /** the projects this tab is opening a file for (projects.js mgUploadCut: their uploads may take longer than others') */
  const OPENING = window.pfcOpening = new Set();

  // ---------------------------------------------------------------- the file taken apart
  const newer = (v) => {
    const a = String(v).split(".").map(Number), b = String(APP.info?.version || "").split(".").map(Number);
    for (let i = 0; i < 3; i++) if ((a[i] || 0) !== (b[i] || 0)) return (a[i] || 0) > (b[i] || 0);
    return false;
  };
  /** -> {man, list (its text), project, projectText, marks, marksText, per: Map(page -> [{name, at, size, sha}])}, every
   * entry's bytes hashed against the list. Only a file as write() makes it: the entries one after another, not packed, in
   * the list's order, nothing between them, the ZIP's own list behind the last one. */
  async function takeApart(f, live, pct) {
    let at = 0, man = null;
    const entry = async (name, size) => {   // the entry that begins at `at` -> its bytes
      const n = 30 + name.length, b = new Uint8Array(await f.slice(at, at + n + size).arrayBuffer());
      live();
      const v = new DataView(b.buffer);
      if (b.length !== n + size || v.getUint32(0, true) !== 0x04034b50 || v.getUint16(6, true) & 0x49 || v.getUint16(8, true)
        || v.getUint32(22, true) !== size || v.getUint16(26, true) !== name.length || v.getUint16(28, true)
        || new TextDecoder().decode(b.subarray(30, n)) !== name) throw fail("damaged");
      at += n + size;
      return b.subarray(n);
    };
    const parse = (b) => { try { return JSON.parse(dec.decode(b)); } catch (e) { throw fail("damaged"); } };
    try {
      const end = new DataView(await f.slice(Math.max(0, f.size - 22)).arrayBuffer()), head = new DataView(await f.slice(0, 30).arrayBuffer());
      if (end.byteLength < 22 || end.getUint32(0, true) !== 0x06054b50 || head.getUint32(22, true) > LIST_MAX) throw fail("damaged");
      const first = await entry(FIRST, head.getUint32(22, true)), list = dec.decode(first);
      man = parse(first);
      if (!isObj(man) || man.willtoon !== "project" || !Number.isInteger(man.format) || man.format < 1) throw fail("damaged");
      if (man.format > 1) throw fail("newer");
      if (Object.keys(man).some((k) => !HEAD.includes(k))) throw fail("damaged");
      const ps = man.pages, rows = man.files;
      if (!Array.isArray(ps) || !ps.length || !ps.every((p) => typeof p === "string" && PAGE.test(p)) || new Set(ps.map((p) => p.toLowerCase())).size !== ps.length
        || !Array.isArray(rows) || !rows.every((r) => Array.isArray(r) && r.length === 3 && typeof r[0] === "string" && r[0].length <= 120 && Number.isSafeInteger(r[1]) && r[1] >= 0 && SHA.test(r[2])))
        throw fail("damaged");
      const per = new Map(ps.map((p) => [p, []])), beside = {}, seen = new Set();
      for (const [name, size, sha] of rows) {
        const m = /^(?:pages|hist)\/([^/]+)\/[^/]+$/.exec(name), start = at + 30 + name.length;
        if (seen.has(name) || (m ? !per.has(m[1]) : name !== "project.json" && name !== "marks.json")) throw fail("damaged");
        seen.add(name);
        const b = await entry(name, size);
        if (await drcSha(b) !== sha) throw fail("damaged");
        live();
        if (m) per.get(m[1]).push({ name, at: start, size, sha }); else beside[name] = b;
        pct(Math.floor((100 * at) / f.size));
      }
      if (!beside["project.json"] || new DataView(await f.slice(at, at + 4).arrayBuffer()).getUint32(0, true) !== 0x02014b50) throw fail("damaged");
      const project = parse(beside["project.json"]), marks = beside["marks.json"] ? parse(beside["marks.json"]) : null;
      if (!isObj(project) || !isObj(project.options)) throw fail("damaged");
      return { man, list, project, projectText: dec.decode(beside["project.json"]), marks,
        marksText: beside["marks.json"] ? dec.decode(beside["marks.json"]) : "", per };
    } catch (e) {
      if (e.stale || e.pf === "newer") throw e;
      if (e instanceof DOMException) throw ["NotReadableError", "NotFoundError"].includes(e.name) ? e : fail("unread");   // (the browser could not read it)
      throw fail(isObj(man) && newer(man.app) ? "newer" : "damaged");   // (a newer version may write what this one does not know)
    }
  }
  /** The new project's options, out of the file's (the service checks them again); what this side does not have is left to
   * its usual choice (transapp/projfile.py project_fields) -> [options, notes]. */
  function optionsOf(project) {
    const o = {}, notes = [], tg = APP.info?.langs?.[project.options.dst]?.target;
    for (const k of OPTIONS) if (project.options[k] !== undefined && project.options[k] !== null) o[k] = project.options[k];
    if (!tg || !APP.info?.langs?.[o.src]?.source || o.src === o.dst) throw fail("damaged");
    if (o.font && !tg.fonts?.[o.font]) { delete o.font; notes.push("font"); }
    if (!(tg.directions || ["horizontal"]).includes(o.direction)) delete o.direction;
    if (!(o.size >= 0.6 && o.size <= 1.6)) delete o.size;
    if (!["drop", "keep"].includes(o.honorifics) || tg.honorifics === false) o.honorifics = "drop";
    return [o, notes];
  }

  // ---------------------------------------------------------------- a page's drawing and its steps, as this service keeps them
  const NONE = { mul: null, top: null, frames: null, fl: [] };
  const same = (a, b, k) => (k === "fl" ? JSON.stringify(a.fl) === JSON.stringify(b.fl) : a[k] === b[k]);
  /** One step less in a drawing history: the oldest applied one becomes part of what it starts from; when only undone ones
   * are left, the last of them goes. */
  const foldOne = (h) => { if (h.steps[0].undone) h.steps.pop(); else Object.assign(h.base, h.steps.shift().s); };
  /** The file's drawing of one page (draw.json, the history's steps that hold a drawing: each the whole drawing after it)
   * -> {meta: the drawing's JSON (draw_cloud.js), its steps with only what each one changed, need(): Map(object's part name ->
   * sha256)}, or null (the page has none). read(name) -> the entry's JSON or null; sum(name) -> its sha256 or null. */
  async function drawingIn(p, read, sum) {
    const state = (prefix, m) => ({ ...Object.fromEntries(DRC_PARTS.map((k) => [k, m.parts.includes(k) ? sum(`${prefix}.${k}.png`) : null])), fl: m.frames });
    const ok = (m) => (isObj(m) && Array.isArray(m.parts) && Array.isArray(m.frames) ? m : null);
    const cur = ok(await read(`pages/${p}/draw.json`)), idx = await read(`hist/${p}/index.json`);
    const list = isObj(idx) && Array.isArray(idx.steps) ? idx.steps.filter((s) => isObj(s) && STEP.test(s.id) && Array.isArray(s.parts)) : [];
    if (!cur && !list.some((s) => s.parts.includes("draw"))) return null;
    const m0 = list.length && idx.base?.parts?.includes("draw") ? ok(await read(`hist/${p}/base.draw.json`)) : null;
    const h = drcHistNew(), nums = new Map(), num = (s) => Number(s.id.slice(1)), isText = (s) => s.parts.some((x) => x !== "draw");
    const ref = (k, v, n) => {   // (a layer the page had before under the same name: one object, however many steps hold it)
      if (k === "fl" || v === null) return v;
      if (!nums.has(k + v)) nums.set(k + v, n());
      return { h: nums.get(k + v), sha: v };
    };
    const newest = list.filter(isText).reduce((a, s) => Math.max(a, num(s)), 0);
    let at = m0 ? state(`hist/${p}/base.draw`, m0) : NONE, now = at, ta = 0, size = cur || m0;
    const start = at, made = [];
    for (const [k, s] of list.entries()) {
      if (isText(s)) ta = num(s);
      if (!s.parts.includes("draw")) continue;
      const m = ok(await read(`hist/${p}/${s.id}.draw.json`));
      if (!m) continue;
      const st = state(`hist/${p}/${s.id}.draw`, m), undone = k >= idx.cursor;
      const ch = [...DRC_PARTS, "fl"].filter((x) => !same(st, at, x));
      made.push({ s, ta, undone, st, ch: ch.length ? ch : ["fl"] });
      at = st; size = size?.w ? size : m;
      if (!undone) now = st;
    }
    const cu = cur ? state(`pages/${p}/draw`, cur) : NONE;
    // (steps that do not lead to the drawing as it is are not this drawing's: it starts from itself)
    const fits = [...DRC_PARTS, "fl"].every((x) => same(now, cu, x));
    if (fits) {
      const one = () => (h.seq += 1);
      for (const x of new Set(made.flatMap((m) => m.ch))) h.base[x] = ref(x, start[x], one);
      for (const m of made) {
        const n = one();
        h.steps.push({ id: "d" + pad(n), who: m.s.who === "agent" ? "agent" : "user", what: m.s.what === "draw_clear" ? "draw_clear" : "draw",
          ...(Number.isInteger(m.s.n) ? { n: m.s.n } : {}), t: Number(m.s.t) || 0, ta: m.ta, undone: m.undone, ...(m.undone ? { ut: newest } : {}),
          s: Object.fromEntries(m.ch.map((x) => [x, ref(x, m.st[x], () => n)])) });
      }
      while (h.steps.length && (h.steps.length > DRC_HIST_STEPS || JSON.stringify(h).length + JSON.stringify(cu.fl).length > DRC_HIST_JSON)) foldOne(h);
    }
    const parts = DRC_PARTS.filter((k) => cu[k]);
    const d = { hist: h, cut: !fits || h.steps.length < made.length,
      meta: () => ({ v: 1, rev: 1, w: size?.w || null, h: size?.h || null, frames: cu.fl, parts, sha: Object.fromEntries(parts.map((k) => [k, cu[k]])),
        ...(h.steps.length ? { hist: h } : {}) }),
      need: () => {
        const out = new Map(parts.map((k) => [k, cu[k]]));
        if (h.steps.length) for (const o of [h.base, ...h.steps.map((s) => s.s)]) for (const k of DRC_PARTS) if (o[k]) out.set(drcSnap(o[k].h, k), o[k].sha);
        return out;
      } };
    return d;
  }
  /** Too many link requests in a minute (429): waits and asks again. */
  async function patient(fn, live) {
    for (let k = 0; ; k++) {
      try { return await fn(); } catch (e) { if (e.status !== 429 || k > 9) throw e; }
      await wait(10000); live();
    }
  }
  /** The drawing stored for a new project: its objects ten at a time, the JSON with the last. No room left for the steps
   * (draw_full, draw_steps_full): the older half of them goes, then the rest. */
  async function storeDrawing(id, ck, p, d, bytes, live) {
    const epoch = CLOUD.epoch, there = new Set();
    for (;;) {
      const need = d.need(), todo = [...need].filter(([k]) => !there.has(k)), del = [...there].filter((k) => !need.has(k));
      try {
        for (let i = 0; ; i += 9) {
          const seal = {}, last = i + 9 >= todo.length;
          for (const [k, sha] of todo.slice(i, i + 9)) seal[k] = await WTCrypto.encryptBytes(ck, await bytes(sha), { job: id, name: drcName(p, k) });
          if (last) seal.json = await WTCrypto.encryptJSON(ck, d.meta(), { job: id, name: drcName(p, "json") });
          live();
          await patient(() => drcWrite(id, p, seal, i ? [] : del, epoch), live);
          Object.keys(seal).forEach((k) => there.add(k));
          if (last) return;
        }
      } catch (e) {
        if (!drcFull(e) || !d.hist.steps.length) throw drcErr(e);
        for (let k = Math.ceil(d.hist.steps.length / 2); k > 0; k--) foldOne(d.hist);
        there.delete("json"); d.cut = true;
      }
    }
  }

  // ---------------------------------------------------------------- opening
  /** A project file as a new project of this account. show(key, pct) says how far it is. -> {id, notes}. */
  window.pfcOpen = plainly(async (f, show) => {
    const live = liveNow(), user = KEYS.user;
    CLOUD.upLeft = false;   // (as for a new upload: it has its question again)
    if (!KEYS.ak) throw new Error(t("crypt.bad_args"));
    await keyReady();
    if (keepAckCheck()) throw new Error(t("keep.ackErr"));   // (the first project's box: asked before a long file is read)
    const x = await takeApart(f, live, (pct) => show("checking", pct)), pages = x.man.pages;
    const [options, notes] = optionsOf(x.project);
    const title = NameCap.cut(NameCap.clean(typeof x.project.title === "string" ? x.project.title : "")) || cloudDefaultName([], options);
    await keyPipe();   // the start task could not be sealed to a pinned key: refused before anything is sent
    await keepAckSend();   // the first project: the box's tick, as for an upload
    live();
    const objs = pages.map((_, i) => "f" + String(i + 1).padStart(3, "0"));
    const bundles = pages.map((p) => new Blob(x.per.get(p).map((e) => f.slice(e.at, e.at + e.size))));
    const list = te.encode(JSON.stringify({ v: 1, open: 1, title, files: pages.map((p, i) => ({ obj: objs[i], name: p, size: bundles[i].size })),
      list: x.list, project: x.projectText, marks: x.marksText }));
    const c = await keyAgain(() => postJSON("/api/projects", { options, pages: pages.length, open: 1,
      files: [...bundles.map((b, i) => ({ obj: objs[i], size: sealedSize(b.size) })), { obj: "manifest", size: sealedSize(list.length) }] }));
    const id = c.id, url = urlOf(id), drop = () => upDrop(id);
    OPENING.add(id); upOn(id);
    try {
      KEYS.kids.set(id, KEYS.id);
      const { ck, wrapped } = await WTCrypto.makeProjectKey(KEYS.ak, { user, job: id });
      KEYS.cks.set(id, { ck, wrapped });
      live();
      const title_enc = await keySealTitle(id, title);
      await keyAgain(() => putJSON(`${url}/key`, { key: wrapped, title_enc, ...keyOwn(id) }));
      const r = x.project.reader, reader = isObj(r) ? Object.fromEntries(["rtl", "strip"].filter((k) => typeof r[k] === "boolean").map((k) => [k, r[k]])) : {};
      if (Object.keys(reader).length) await postJSON(`${url}/reader`, reader);
      const link = new Map(c.uploads.map((u) => [u.obj, u])), total = bundles.reduce((a, b) => a + b.size, 0) || 1;
      let done = 0;
      for (const [i, b] of bundles.entries()) {
        const parts = [];
        await WTCrypto.encryptFile(ck, b, { job: id, name: objs[i], onChunk: (s) => { parts.push(new Blob([s])); } });
        live();
        await cloudPut(link.get(objs[i]), new Blob(parts, { type: SEAL_TYPE }), (n) => show("opening", Math.min(95, Math.floor((95 * (done + n)) / total))), live, mgPageName(pages[i]));
        done += b.size;
      }
      const sealed = await WTCrypto.encryptBytes(ck, list, { job: id, name: "manifest" });
      await cloudPut(link.get("manifest"), new Blob([sealed], { type: SEAL_TYPE }), () => {}, live, f.name);
      for (const p of pages) {
        const by = new Map(x.per.get(p).map((e) => [e.name, e])), of = new Map(x.per.get(p).map((e) => [e.sha, e]));
        const bytes = async (e) => new Uint8Array(await f.slice(e.at, e.at + e.size).arrayBuffer());
        const d = await drawingIn(p, async (n) => (by.has(n) ? JSON.parse(dec.decode(await bytes(by.get(n)))) : null), (n) => by.get(n)?.sha || null);
        if (d) await storeDrawing(id, ck, p, d, (sha) => bytes(of.get(sha)), live);
        if (d?.cut && !notes.includes("history")) notes.push("history");
        live();
      }
      if (x.marks) await patient(() => window.marksCloudStore.fromFile(id, x.marks), live);
      live();
      show("opening", 97);
      upEnd(id);
      await cloudTask(id, "start", { title, open: 1 }, wrapped, { next: c.start });
      const s = await atRest(url, live);
      if (s.state === "failed" && SAID.includes(s.error_code)) throw new Error(t("err." + s.error_code));
      if (s.state === "failed") throw fail(REFUSED[s.error_code] || "ours");
      // (it is there: without an answer here only these notes are missing, and it must not be deleted)
      for (const n of (await cloudJob(id).catch((e) => { if (e.stale) throw e; return {}; })).opened?.notes || []) if (!notes.includes(n)) notes.push(n);
      if (s.state === "done") keepMark(id);   // (it comes from a file: "Download this project now?" has its answer)
      return { id, notes };
    } catch (e) {
      if (e.stale) upStale(id); else if (!e.open) await drop();   // (e.open: no answer came, so it may be running: it stays in the list)
      if (!e.open) KEYS.cks.delete(id);
      throw e;
    } finally { OPENING.delete(id); }
  });
  /** The project's state once nothing works on it. A lost connection is waited out. */
  async function atRest(url, live) {
    for (;;) {
      await wait(2500); live();
      let s;
      try { s = await api(url); } catch (e) { if (e.net || e.status === 429 || e.status >= 500) continue; throw e; }
      if (!mgActive(s.state)) return s;
    }
  }

  // ---------------------------------------------------------------- saving
  /** `fn` for every item, `n` at a time -> the results in order. */
  async function pool(items, n, fn) {
    const out = new Array(items.length);
    let i = 0;
    await Promise.all(Array.from({ length: Math.min(n, items.length) }, async () => { while (i < items.length) { const k = i++; out[k] = await fn(items[k], k); } }));
    return out;
  }
  /** job.json (opened) as the file's project.json: the same fields as transapp/projfile.py _project_json. */
  function projectOf(raw, job, pages) {
    const o = isObj(raw.options) ? raw.options : {}, has = (v) => (Array.isArray(v) ? v.length : isObj(v) ? Object.keys(v).length : v !== undefined && v !== null);
    const lk = isObj(raw.looks) && !raw.looks.error ? (({ measures, error, ...rest }) => rest)(raw.looks) : null;
    const all = { title: job.title || "", options: Object.fromEntries([...OPTIONS, "model", "ocr", "who", "style_note"].filter((k) => o[k] !== undefined).map((k) => [k, o[k]])),
      reader: { rtl: !!job.reader?.rtl, strip: !!job.reader?.strip }, ...Object.fromEntries(KEPT.map((k) => [k, raw[k]])), looks: lk,
      hidden: (Array.isArray(raw.hidden) ? raw.hidden : []).filter((p) => pages.includes(p)),
      redo: (Array.isArray(raw.redo) ? raw.redo : []).filter((r) => isObj(r) && pages.includes(r.page) && ["read", "translate", "line", "letter"].includes(r.what)).map(({ page, what }) => ({ page, what })),
      added_used: Object.fromEntries(job.pages.map((p) => [p.name, Math.min(3, Number(p.bx?.fu) || 0)]).filter(([, n]) => n > 0)) };
    return Object.fromEntries(Object.entries(all).filter(([k, v]) => k === "title" || k === "options" || has(v)));
  }
  /** One page's steps in the order the page lists them (history_cloud.js hcView): the text steps by their number, each drawing
   * step after the text step it followed; the undone ones last. -> [{text | draw, undone}] */
  function joined(idx, dh) {
    const num = (s) => Number(s.id.slice(1)), all = idx ? idx.steps : [], tvoid = new Set(dh.tvoid), tseq = all.reduce((a, s) => Math.max(a, num(s)), 0);
    const text = all.map((s, k) => ({ text: s, undone: k >= idx.cursor, at: num(s) })).filter((x) => !(x.undone && tvoid.has(x.text.id)));
    const draw = dh.steps.map((s, k) => ({ draw: k, step: s, undone: s.undone,
      at: Number.isFinite(s.ta) ? s.ta : all.filter((x) => (Number(x.t) || 0) <= (Number(s.t) || 0)).reduce((a, x) => Math.max(a, num(x)), 0) }))
      .filter((x) => !(x.undone && Number.isFinite(x.step.ut) && tseq > x.step.ut));
    const out = [];
    let i = 0;
    for (const x of text) { while (i < draw.length && draw[i].at < x.at) out.push(draw[i++]); out.push(x); }
    out.push(...draw.slice(i));
    return [...out.filter((x) => !x.undone), ...out.filter((x) => x.undone)];
  }
  /** The bytes of saved pages each page may bring, from what every page has (`sizes`): `most`, or the one lower number that
   * keeps them within `all` together. */
  function savedMost(sizes, most, all) {
    const s = sizes.map((n) => Math.min(n, most)).sort((a, b) => a - b);
    let left = Math.max(0, all);
    for (const [i, n] of s.entries()) { const each = left / (s.length - i); if (n > each) return Math.floor(each); left -= n; }
    return most;
  }
  /** One page's entries: put(entry, bytes) for each. names: the page's stored objects (under the project's folder). `most`:
   * the bytes of saved pages it may bring; `held`: … when the page waits for its quote (the finished page before it). */
  async function pageOut(p, names, read, put, most, held) {
    const json = async (n) => (names.has(n) ? JSON.parse(dec.decode(await read(n))) : null), own = (n, b) => put(`pages/${p}/${n}`, b);
    const src = [...names].find((n) => n.startsWith(`src/${p}.`));
    if (!src) throw new Error(t("crypt.bad_format"));
    await own("src" + src.slice(src.lastIndexOf(".")).toLowerCase(), await read(src));
    // (as opening asks for them, transapp/projfile.py Checker.page: a deletion of this page that the store refused half-way)
    if (names.has(`layout/${p}.json`) ? !["text", "bubbles"].every((k) => names.has(`masks/${p}_${k}.png`)) : names.has(`trans/${p}.json`)) throw new Error(t("crypt.bad_format"));
    for (const [n, dir, rest] of FILES) if (names.has(`${dir}/${p}${rest}`)) await own(n, await read(`${dir}/${p}${rest}`));
    // 🎨 the drawing: only layers that are what its JSON says
    const m = await json(drcName(p, "json")), snaps = new Map([...names].filter((n) => n.startsWith(`draw/${p}.h`)).map((n) => [n.slice(`draw/${p}.`.length, -4), 1]));
    const dh = (m && drcPrune(drcHistOk(m.hist), snaps)) || drcHistNew(), layers = new Map();
    const layer = async (part, sha) => {   // a stored layer or snapshot -> its bytes, once; null: gone, or another picture
      const k = `${part}|${sha}`;
      if (!layers.has(k)) {
        const b = names.has(drcName(p, part)) ? await read(drcName(p, part)) : null;
        layers.set(k, b && await drcSha(b) === sha ? new Blob([b]) : null);
      }
      return layers.get(k);
    };
    const now = m ? { ...NONE, ...Object.fromEntries(DRC_PARTS.filter((k) => m.parts?.includes(k) && m.sha?.[k]).map((k) => [k, { sha: m.sha[k] }])), fl: Array.isArray(m.frames) ? m.frames : [] } : NONE;
    /** the drawing after its step k (-1: before the first), written as `prefix`.json and its layers */
    const drawAt = async (prefix, k, rev) => {
      const at = (x) => { for (let i = k; i >= 0; i--) if (x in dh.steps[i].s) return dh.steps[i].s[x]; return x in dh.base ? dh.base[x] : now[x]; };
      const parts = [];
      for (const x of DRC_PARTS) {
        const r = k === null ? now[x] : at(x);
        const b = !r ? null : typeof r === "string" ? new Blob([drcUnB64(r)]) : await layer(Number.isInteger(r.h) ? drcSnap(r.h, x) : x, r.sha);
        if (b) { parts.push(x); await put(`${prefix}.${x}.png`, b); }
      }
      const fl = k === null ? now.fl : at("fl");
      await put(`${prefix}.json`, te.encode(JSON.stringify({ v: 1, ...(rev ? { rev } : {}), w: m.w || null, h: m.h || null, frames: fl, parts })));
    };
    if (m) await drawAt(`pages/${p}/draw`, null, Number(m.rev) || 1);
    // ↶ ↷ the history: one list again, its steps numbered anew
    const raw = await json(`hist/${p}.json`), idx = isObj(raw) && Array.isArray(raw.steps) && isObj(raw.base) ? raw : null;
    if (!idx && !dh.steps.length) return;
    const pre = `hist/${p}/`, has = (sid, n) => names.has(`${pre}${sid}.${n}`), steps = joined(idx, dh), gone = [];
    while (steps.length > STEPS) { if (steps[0].undone) steps.pop(); else gone.push(steps.shift()); }
    const copy = async (from, n, to) => { if (has(from, n)) await put(`${pre}${to}.${n}`, await read(`${pre}${from}.${n}`)); };
    const last = (n) => gone.filter((x) => x.text && has(x.text.id, n)).pop()?.text.id || "base";
    const parts = [];
    if (idx?.base.parts?.includes("text") || gone.some((x) => x.text?.parts.includes("text"))) {
      parts.push("text");
      await copy(last("text.json"), "text.json", "base");
      for (const n of ["mask_text.png", "mask_bubbles.png"]) await copy(last("mask_text.png"), n, "base");
    }
    const d0 = steps.find((x) => x.draw !== undefined);
    if (d0) { parts.push("draw"); await drawAt(`${pre}base.draw`, d0.draw - 1); }
    // the saved pages' contents, under names only the project's key makes: opened once, then named by their sha256
    const blobs = new Map();
    for (const n of names) {
      const b = n.startsWith(pre) && /^[0-9a-f]{64}\.(png|json)$/.exec(n.slice(pre.length));
      if (b) { const v = await read(n); blobs.set(`${await drcSha(v)}.${b[1]}`, { size: v.length, blob: new Blob([v]) }); }
    }
    // … the steps nearest to now first, as many as fit (a step without its saved page stays a step: it ends ↶ ↷ in the
    // online service, and letters the page again on an own PC)
    const out = [], saved = new Set(), took = new Set(), now0 = steps.filter((x) => !x.undone).length, far = (k) => Math.abs(k + 0.5 - now0);
    let sum = 0;
    for (const k of [...steps.keys()].filter((i) => steps[i].text?.parts.includes("text")).sort((a, b) => far(a) - far(b))) {
      const s = steps[k].text, rec = await json(`${pre}${s.id}.box.json`);
      if (!(rec?.v === 2 && rec.t === s.t && isObj(rec.pre) && isObj(rec.post))) continue;
      const want = new Map(FILES.flatMap(([n]) => (rec.pre[n] === rec.post[n] && rec.whole !== true ? [] : [rec.pre[n], rec.post[n]].filter(Boolean).map((h) => [`${h}.${n.split(".").pop()}`, h]))));
      if (![...want].every(([n, h]) => blobs.get(n)?.size === rec.size?.[h])) continue;
      const more = [...want.keys()].filter((n) => !took.has(n));
      sum += more.reduce((a, n) => a + blobs.get(n).size, 0);
      if (sum > (s.wait === true ? held : most)) break;
      more.forEach((n) => took.add(n));
      saved.add(k);
    }
    for (const n of took) await put(pre + n, blobs.get(n).blob);
    const ids = new Map(steps.map((x, k) => [x.text?.id, "s" + pad(k + 1)]));
    for (const [k, x] of steps.entries()) {
      const id = "s" + pad(k + 1), s = x.text || x.step;
      if (x.text) {
        for (const n of ["text.json", "mask_text.png", "mask_bubbles.png"]) if (s.parts.includes("text")) await copy(s.id, n, id);
        if (saved.has(k)) await copy(s.id, "box.json", id);
      } else await drawAt(`${pre}${id}.draw`, x.draw);
      out.push({ id, who: s.who, what: s.what, ...(Number.isInteger(s.n) ? { n: s.n } : {}), t: s.t, parts: x.text ? s.parts.filter((y) => y !== "draw") : ["draw"],
        ...(x.text ? { ...(s.g ? { g: s.g } : {}), ...(s.back ? { back: ids.get(s.back) || id } : {}), ...(s.wait === true ? { wait: true } : {}) } : {}) });
    }
    await put(`${pre}index.json`, te.encode(JSON.stringify({ v: 1, seq: steps.length, cursor: steps.filter((x) => !x.undone).length,
      base: { t: gone.length ? (gone[gone.length - 1].text || gone[gone.length - 1].step).t : idx?.base.t || out[0]?.t || 0, parts }, steps: out })));
  }
  /** The ZIP as transapp/projfile.py _put writes it: nothing packed, one fixed date, ZIP64 numbers only where they are needed. */
  function zipOf(files) {
    const parts = [], dir = [], big = 0xffffffff;
    const rec = (n, f) => { const v = new DataView(new ArrayBuffer(n)); f.forEach(([o, x, s]) => (s === 8 ? v.setBigUint64(o, BigInt(x), true) : s === 4 ? v.setUint32(o, x, true) : v.setUint16(o, x, true))); return v; };
    let off = 0, len = 0;
    for (const f of files) {
      const name = te.encode(f.name), far = off >= big;
      parts.push(rec(30, [[0, 0x04034b50, 4], [4, 20, 2], [12, 0x21, 2], [14, f.crc, 4], [18, f.size, 4], [22, f.size, 4], [26, name.length, 2]]), name, f.blob);
      dir.push(rec(46, [[0, 0x02014b50, 4], [4, 0x0300 | (far ? 45 : 20), 2], [6, far ? 45 : 20, 2], [14, 0x21, 2], [16, f.crc, 4], [20, f.size, 4], [24, f.size, 4],
        [28, name.length, 2], [30, far ? 12 : 0, 2], [38, 0o600 * 65536, 4], [42, far ? big : off, 4]]), name);
      if (far) dir.push(rec(12, [[0, 1, 2], [2, 8, 2], [4, off, 8]]));
      len += 46 + name.length + (far ? 12 : 0);
      off += 30 + name.length + f.size;
    }
    const n = files.length;
    if (n >= 0xffff || off >= big) dir.push(rec(56, [[0, 0x06064b50, 4], [4, 44, 8], [12, 45, 2], [14, 45, 2], [24, n, 8], [32, n, 8], [40, len, 8], [48, off, 8]]),
      rec(20, [[0, 0x07064b50, 4], [8, off + len, 8], [16, 1, 4]]));
    dir.push(rec(22, [[0, 0x06054b50, 4], [8, Math.min(n, 0xffff), 2], [10, Math.min(n, 0xffff), 2], [12, len, 4], [16, Math.min(off, big), 4]]));
    return new Blob([...parts, ...dir], { type: SEAL_TYPE });
  }
  /** The project read whole -> the file's Blob, or null (it changed meanwhile). */
  async function saveOnce(id, pct) {
    const live = liveNow(), url = urlOf(id), job = await cloudJob(id);
    live();
    if (mgActive(job.state)) throw new Error(t("pf.wait"));
    const first = window.pfFirst?.(job);   // (as it is now: another tab or the person's agent may have changed it since the page looked)
    if (first) throw new Error(t(first));
    if (job.lock || !job.pages.length || !job.pages.every((p) => PAGE.test(p.name))) throw new Error(t("crypt.bad_format"));
    const { ck } = await keyCk(id, job.key), L = await api(`${url}/objects?links=1`);
    const link = new Map(L.objects.filter((o) => o.area === "ch").map((o) => [o.name, o.url])), blob = /^hist\/([^/]+)\/[0-9a-f]{64}\.(?:png|json)$/;
    let moved = false;
    const read = async (name) => {
      let r = null, got = null;
      for (let k = 0; k < 3 && !got; k++) {   // (a connection that drops in the middle of a file: asked again as well)
        live();
        try {
          r = await storeFetch(link.get(name));
          if (!r.ok) break;
          got = new Uint8Array(await r.arrayBuffer().catch(() => { throw new Error(t("toast.netFail")); }));
        } catch (e) { if (k > 1) throw e; await wait(1500); }
      }
      if (!r.ok) { moved = true; throw new Error(t("cloud.fileFail", { status: r.status })); }
      const b = await WTCrypto.decryptBytes(ck, got, { job: id, name });
      live();
      return b;
    };
    const files = new Map(), put = async (name, v) => {
      if (files.has(name)) return;
      const b = v instanceof Blob ? new Uint8Array(await v.arrayBuffer()) : v;
      files.set(name, { name, size: b.length, crc: crc32(b), sha: await drcSha(b), blob: v instanceof Blob ? v : new Blob([b]) });
    };
    const pages = job.pages.map((p) => p.name), per = new Map(pages.map((p) => [p, new Set()]));
    for (const n of link.keys()) {   // (the page's name ends at the first "/", "." or "_" behind the folder)
      const p = /^(?:src|layout|trans|masks|clean|out|draw|hist)\/([A-Za-z0-9-]+)[/._]/.exec(n)?.[1];
      per.get(p)?.add(n);
    }
    try {
      const raw = JSON.parse(dec.decode(await read("job.json")));
      await put("project.json", te.encode(JSON.stringify(projectOf(raw, job, pages))));
      const marks = await window.marksCloudStore.forFile(id);
      if (marks) await put("marks.json", te.encode(JSON.stringify(marks)));
      // (what an opening here takes on the plan now, less everything that is no saved page and a little for the lists)
      const sizes = new Map(pages.map((p) => [p, 0])), plan = Number((CLOUD.acct?.limits || APP.info?.limits)?.project_mb) || 0;
      let rest = 16 * 1048576, done = 0;
      for (const o of L.objects) {
        const p = o.area === "ch" && blob.exec(o.name)?.[1];
        if (p && sizes.has(p)) sizes.set(p, sizes.get(p) + o.size); else if (o.area === "ch") rest += o.size;
      }
      const room = plan ? OPENS * plan * 1048576 - rest : Infinity, all = [...sizes.values()];
      const most = savedMost(all, CAPS.page, Math.min(room, CAPS.all)), held = savedMost(all, Infinity, room);
      await pool(pages, 4, async (p) => { await pageOut(p, per.get(p), read, put, most, held); pct(Math.floor((100 * ++done) / pages.length)); });
      const now = await api(url);
      if (now.rev !== job.rev || mgActive(now.state)) return null;
      const order = new Map(["index.json", ...FILES.map(([n]) => n), "draw.json", ...DRC_PARTS.map((k) => `draw.${k}.png`)].map((n, i) => [n, i]));
      const key = (e) => { const [top, p, n] = e.split("/"); return n ? [top === "pages" ? 1 : 2, pages.indexOf(p), n.startsWith("src.") ? 0 : 1, order.get(n) ?? 99, n] : [0, 0, 0, 0, e === "project.json" ? "" : e]; };
      const keys = new Map([...files.keys()].map((e) => [e, key(e)]));
      const list = [...files.values()].sort((a, b) => { const x = keys.get(a.name), y = keys.get(b.name), i = x.findIndex((v, k) => v !== y[k]); return i < 0 ? 0 : x[i] < y[i] ? -1 : 1; });
      const o = job.options, man = te.encode(JSON.stringify({ willtoon: "project", format: 1, app: String(APP.info?.version || ""), src: o.src, dst: o.dst,
        strip: !!job.reader?.strip, pages, files: list.map((f) => [f.name, f.size, f.sha]) }));
      return zipOf([{ name: FIRST, size: man.length, crc: crc32(man), blob: man }, ...list]);
    } catch (e) { if (moved && !e.stale) return null; throw e; }
  }
  /** The project as one .willtoon file -> its Blob. pct(n): how much of it is read. */
  window.pfcSave = plainly(async (id, pct) => {
    const b = await saveOnce(id, pct) || await saveOnce(id, pct);
    if (!b) throw new Error(t("code.changed_meanwhile"));
    return b;
  });
  window.pfcSave.caps = CAPS;   // (tests/ui_projfile_cloud.js makes them small)
})();
