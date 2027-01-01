// SPDX-License-Identifier: AGPL-3.0-only
// The online service only: files of more pages than the plan takes in one project. They are not refused: one small window asks,
// as soon as they are in the form, "Take the first {max} pages" or "Choose other files". With the first answer the form holds
// those pages and says so in one line under the files; the price beside it is theirs, and nothing of the rest is paid.
//
// Pictures past the number leave the form (they are not sent). A file that goes on past it is sent whole with the project's
// options `first` (the number) and `first_out` (the pages that were not sent): the service takes the first pages of it and
// leaves the rest out (transapp/download.py First). The number is always the plan's own (limits.pages_per_job).
//
// The browser counts pictures, a .zip / .cbz (cloud.js zipPictures) and a .pdf (pdfPages below). What it cannot count (.rar,
// .7z, .epub, a master file, a very tall picture the service cuts into pages) is not asked about: a line beside the price says
// before the start that the first pages are taken if there are more (firstLine), and the project says afterwards what was
// left out (job.json `first` {n, of}; projects.js mgRenderHead).
"use strict";
(() => {
  const COUNT = new WeakMap();   // a File -> its pages; 0 = not to be counted here
  const TALL = new WeakMap();    // a picture's File -> its height by its width; 0 = the browser cannot open it
  const LARGE = new WeakSet();   // the pictures above the size line (cloud.js SIZE_LINE_MP)
  // transapp/strips.py: slices of one strip are three pictures or more, flat or tall ones; a piece of a strip is at least 0.9
  // times its width high
  const SLICES = 3, FLAT = 0.55, SLIM = 1.8, PIECE = 0.9;
  let run = null;                // the counting going on: a promise
  let fresh = [];                // files that came in since the last look
  let asked = 0;                 // the questions so far
  let took = null;               // the answer "take the first": {list: the form's list, max, total, out, all: the files before it}

  const most = () => (inCloud() ? +(cloudLimits().pages_per_job) || 0 : 0);
  const loose = (f) => KIND(f.name) === "page";
  const known = (f) => (loose(f) ? 1 : COUNT.get(f));
  const pagesOf = (files) => files.reduce((n, f) => n + (known(f) || 1), 0);
  const mine = () => (took && took.list === MG.files && MG.files.length ? took : null);   // (Clear, a start, a sign-out: another list)
  // the order the pages run in (cloud.js cloudUpload)
  const inOrder = (files) => [...files].sort((a, b) => a.name.localeCompare(b.name, "en", { numeric: true }));

  // ---------------------------------------------------------------- the pages of a PDF
  // the count its page tree names (Root -> Pages -> Count), found through its cross-reference table or streams; only those
  // parts of the file are read. 0 = not found: a damaged or locked file, or one put together in a way not known here
  const latin = (b) => { let s = ""; for (let i = 0; i < b.length; i += 8192) s += String.fromCharCode(...b.subarray(i, i + 8192)); return s; };
  async function unpack(bytes) {   // (what comes after the stream's own end is no part of it: what was read until then counts)
    const s = new DecompressionStream("deflate"), w = s.writable.getWriter(), r = s.readable.getReader(), parts = [];
    w.write(bytes).catch(() => {}); w.close().catch(() => {});
    let n = 0;
    try { for (let x; !(x = await r.read()).done && n < 3e7;) { parts.push(x.value); n += x.value.length; } } catch (e) { if (!n) throw e; }
    const out = new Uint8Array(n); let at = 0;
    for (const p of parts) { out.set(p, at); at += p.length; }
    return out;
  }
  function unpredict(b, cols) {   // a PNG predictor's rows (one byte a point, as cross-reference streams are)
    const rows = Math.floor(b.length / (cols + 1)), out = new Uint8Array(rows * cols);
    for (let y = 0; y < rows; y++) {
      const kind = b[y * (cols + 1)];
      for (let x = 0; x < cols; x++) {
        const at = y * cols + x, l = x ? out[at - 1] : 0, u = y ? out[at - cols] : 0, c = x && y ? out[at - cols - 1] : 0, p = l + u - c;
        const pa = Math.abs(p - l), pb = Math.abs(p - u), pc = Math.abs(p - c);
        const add = kind === 1 ? l : kind === 2 ? u : kind === 3 ? (l + u) >> 1 : kind === 4 ? (pa <= pb && pa <= pc ? l : pb <= pc ? u : c) : 0;
        out[at] = b[y * (cols + 1) + 1 + x] + add;
      }
    }
    return out;
  }
  const num = (s, key) => { const m = s.match(new RegExp("/" + key + "\\s+(\\d+)(?!\\s+\\d+\\s+R)(?!\\d)")); return m ? +m[1] : null; };
  const ref = (s, key) => { const m = s.match(new RegExp("/" + key + "\\s+(\\d+)\\s+\\d+\\s+R")); return m ? +m[1] : null; };
  async function pdfPages(f) {
    const read = async (at, n) => new Uint8Array(await f.slice(at, at + n).arrayBuffer());
    const base = Math.max(0, latin(await read(0, 1024)).indexOf("%PDF-"));   // (a few bytes before the head: every place counts from it)
    const where = new Map();   // object -> {at} or {box: the object stream that holds it, i}
    // the object written at `at`: its text up to its end or its stream, and where the stream begins
    async function written(at) {
      for (let n = 4096; n <= 4194304; n *= 8) {
        const b = await read(base + at, n), s = latin(b), m = s.match(/^\s*\d+\s+\d+\s+obj\b/);
        if (!m) return null;
        const end = s.search(/\bendobj\b|>>\s*stream\r?\n/);
        if (end >= 0) {
          const st = s.slice(end).match(/^>>\s*stream\r?\n/);
          return { text: s.slice(m[0].length, end + 2), data: st ? base + at + end + st[0].length : 0 };
        }
        if (b.length < n) return null;
      }
      return null;
    }
    async function stream(o, depth) {
      if (!o || !o.data || (/\/Filter/.test(o.text) && !/\/Filter\s*\[?\s*\/FlateDecode\s*\]?/.test(o.text))) return null;
      const far = ref(o.text, "Length"), n = far === null ? num(o.text, "Length") : +((await object(far, depth + 1) || "").match(/\d+/) || [0])[0];
      if (!n || n > 3e7) return null;
      const raw = await read(o.data, n);
      if (!/\/Filter/.test(o.text)) return raw;
      const b = await unpack(raw);
      return (num(o.text, "Predictor") || 1) >= 10 ? unpredict(b, num(o.text, "Columns") || 1) : b;
    }
    async function object(id, depth = 0) {
      const w = where.get(id);
      if (!w || depth > 4) return null;
      if (w.at !== undefined) return (await written(w.at))?.text ?? null;
      const box = where.get(w.box), o = box && box.at !== undefined ? await written(box.at) : null, b = await stream(o, depth);
      if (!b) return null;
      const s = latin(b), first = num(o.text, "First"), head = s.slice(0, first).trim().split(/\s+/).map(Number);
      for (let i = 0; i + 1 < head.length; i += 2) if (head[i] === id) return s.slice(first + head[i + 1], head[i + 3] === undefined ? s.length : first + head[i + 3]);
      return null;
    }
    const tail = latin(await read(Math.max(0, f.size - 2048), 2048)), last = [...tail.matchAll(/startxref\s+(\d+)/g)].pop();
    const todo = [last ? +last[1] : -1], seen = new Set();
    let root = null;
    while (todo.length && seen.size < 200) {   // the newest part first: what it says of an object holds
      const at = todo.shift();
      if (at < 0 || seen.has(at)) continue;
      seen.add(at);
      let text = "", more = [];
      if (/^\s*xref\b/.test(latin(await read(base + at, 32)))) {
        let p = base + at + latin(await read(base + at, 32)).match(/^\s*xref\s*/)[0].length;
        for (let m; (m = latin(await read(p, 64)).match(/^\s*(\d+)\s+(\d+)\s*?\r?\n?(?=\d{10} |\s*\d+\s+\d+\s|\s*trailer)/));) {
          const from = +m[1], n = +m[2];
          p += m[0].length;
          if (n > 1e6) return 0;
          const rows = latin(await read(p, n * 20));
          for (let i = 0; i < n; i++) {
            const e = rows.slice(i * 20, i * 20 + 18).match(/^(\d{10}) \d{5} ([nf])/);
            if (!e) return 0;
            if (!where.has(from + i)) where.set(from + i, e[2] === "n" ? { at: +e[1] } : {});
          }
          p += n * 20;
        }
        const t0 = latin(await read(p, 8192)).match(/^\s*trailer([\s\S]*?)startxref/);
        if (!t0) return 0;
        text = t0[1];
        more = [num(text, "XRefStm"), num(text, "Prev")];
      } else {
        const o = await written(at), b = o && /\/XRef\b/.test(o.text) ? await stream(o, 5) : null;
        if (!b) return 0;
        text = o.text;
        const w = (text.match(/\/W\s*\[([^\]]*)\]/) || [])[1]?.trim().split(/\s+/).map(Number), size = num(text, "Size");
        const parts = (text.match(/\/Index\s*\[([^\]]*)\]/) || [])[1]?.trim().split(/\s+/).map(Number) || [0, size];
        if (!w || w.length !== 3) return 0;
        const wide = w[0] + w[1] + w[2], val = (i, k) => { let v = 0; for (let j = i; j < i + k; j++) v = v * 256 + b[j]; return v; };
        for (let k = 0, i = 0; k + 1 < parts.length; k += 2) for (let id = parts[k]; id < parts[k] + parts[k + 1] && i + wide <= b.length; id++, i += wide) {
          const kind = w[0] ? val(i, w[0]) : 1, a = val(i + w[0], w[1]);
          if (!where.has(id)) where.set(id, kind === 1 ? { at: a } : kind === 2 ? { box: a } : {});
        }
        more = [num(text, "Prev")];
      }
      if (/\/Encrypt\b/.test(text)) return 0;   // (locked: the service says so)
      root ??= ref(text, "Root");
      todo.unshift(...more.filter((x) => x !== null));
    }
    const top = root === null ? null : await object(root), pages = top === null ? null : ref(top, "Pages"), tree = pages === null ? null : await object(pages);
    if (!tree) return 0;
    const far = ref(tree, "Count");
    return far === null ? num(tree, "Count") || 0 : +((await object(far) || "").match(/\d+/) || [0])[0];
  }

  // ---------------------------------------------------------------- the files of the form
  async function counted(files = MG.files) {
    for (const f of [...files]) {
      if (loose(f) || COUNT.has(f)) continue;
      let n = 0;
      try { n = /\.(zip|cbz)$/i.test(f.name) ? await zipPictures(f) : /\.pdf$/i.test(f.name) ? await pdfPages(f) : 0; } catch (e) { /* not counted here */ }
      COUNT.set(f, Number.isSafeInteger(n) && n > 0 && n < 100000 ? n : 0);
    }
  }
  // the shapes of loose pictures (nothing is drawn: the browser reads a picture's head for its size)
  const shape = (f) => new Promise((ok) => {
    const url = URL.createObjectURL(f), im = new Image(), end = (r) => { URL.revokeObjectURL(url); im.onload = im.onerror = null; im.removeAttribute("src"); ok(r); };
    im.onload = () => {
      if (im.naturalWidth * im.naturalHeight > SIZE_LINE_MP * 1e6) LARGE.add(f);
      end(im.naturalWidth ? im.naturalHeight / im.naturalWidth : 0);
    };
    im.onerror = () => end(0);
    im.src = url;
  });
  let shaping = null;
  const shapes = () => (shaping ??= (async () => {
    for (let f; (f = MG.files.find((x) => loose(x) && !TALL.has(x)));) TALL.set(f, await shape(f));
  })().finally(() => { shaping = null; sizeSay(); window.boxFormTexts?.(); }));
  // the line on the size: only while a picture above it is in the form
  function sizeSay() {
    const el = $("#mg-size-note");
    if (!el || !inCloud()) return;
    el.hidden = !MG.files.some((f) => LARGE.has(f) || LARGE.has(window.bigFrom?.(f)));
    if (MG.files.some((f) => loose(f) && !TALL.has(f))) shapes();
  }
  const unshaped = (files, o) => ratio(o) > 0 && files.every(loose) && files.some((f) => !TALL.has(f));

  // from this height by width on a page is a strip, which the service cuts into pages: the source language's own number;
  // 0 = never (as box_cloud.js boxKnownPages)
  function ratio(o) {
    if (o.strip === false) return 0;
    const r = Number(APP.info?.langs?.[o.src]?.source?.strip_ratio);
    return o.strip === true || !Number.isFinite(r) ? r || 1 : r;
  }
  // can these files be a strip, which is cut into pages of its own? (an archive's pictures are not looked at: they can)
  function strips(files, o) {
    const r = ratio(o);
    if (!r) return false;
    if (o.strip === true || files.some((f) => !loose(f) || TALL.get(f) === 0)) return true;
    const tall = files.map((f) => TALL.get(f) || 0).sort((a, b) => a - b), mid = tall[tall.length >> 1];
    return mid > r || (tall.length >= SLICES && (mid <= FLAT || mid >= SLIM));
  }
  // may more pages than `max` come out of these files, and nobody could count them here?
  function unsure(files, o, max) {
    if (files.some((f) => !known(f))) return true;
    if (!strips(files, o)) return false;
    return files.some((f) => !loose(f)) || Math.ceil(files.reduce((s, f) => s + (TALL.get(f) || 0), 0) / PIECE) > max;
  }

  // the question: one window, two buttons. -> true: take the first ones; false: the other button, Esc, a press beside it
  function ask(total, max) {
    let box = document.getElementById("first-ask");
    if (!box) {
      box = document.createElement("div"); box.id = "first-ask"; box.className = "overlay"; box.hidden = true;
      document.body.appendChild(box);
    }
    const make = (tag, cls, id, say) => { const el = document.createElement(tag); el.className = cls; el.id = id; tSay(el, say); return el; };
    const v = { n: boxF(total), max: boxF(max) };
    const say = make("p", "box-ask-p", "first-ask-p", tLater(tn, "first.ask", total, v)), rest = make("p", "box-quote-note", "first-ask-rest", tLater(t, "first.rest"));
    const no = make("button", "ghost", "first-ask-no", tLater(t, "first.other")), go = make("button", "primary", "first-ask-go", tLater(tn, "first.take", max, v));
    no.type = go.type = "button";
    const foot = document.createElement("div"), win = document.createElement("div");
    foot.className = "box-quote-go"; foot.append(no, go);
    win.className = "overlay-box box-quote-in box-ask-in"; win.append(say, rest, foot);
    win.setAttribute("role", "alertdialog"); win.setAttribute("aria-modal", "true"); win.setAttribute("aria-labelledby", say.id); win.setAttribute("aria-describedby", rest.id);
    box.replaceChildren(win);
    return new Promise((done) => {
      const since = performance.now();
      let yes = false;
      box.onclick = (e) => {
        if (e.detail > 0 && performance.now() - since < 400) return;   // (a double click that opened it answers nothing)
        const other = e.target === no;
        yes = e.target === go;
        if (yes || other || e.target === box) ovClose("first-ask");
        if (other) $("#mg-file").click();   // (the file chooser, at the press itself: later a browser opens none)
      };
      OV.onClose["first-ask"] = () => { box.onclick = null; box.replaceChildren(); done(yes); };
      ovOpen("first-ask", true);
    });
  }

  // the files are counted, and asked about when they are too many. "Take the first": the form keeps the files that hold them,
  // in the order they run in. The other answer takes out what came in last; what stood there before stays as it was
  async function look() {
    const list = MG.files, epoch = CLOUD.epoch;
    await counted();
    if (MG.files !== list || !list.length) return;
    const max = most();
    // (what came in last, by the files the person chose: web/bigpics.js puts a compressed picture in a file's place, also while
    // the question is open)
    const chosen = (f) => window.bigFrom?.(f) ?? f, came = new Set(fresh);
    let was = mine(), last = list.filter((f) => came.has(chosen(f)));
    if (max) fresh = [];
    if (max && was && was.max !== max) {   // another plan meanwhile: its own number, of all the files
      list.splice(0, list.length, ...was.all, ...last.filter((f) => !was.all.includes(f)));
      was = took = null; last = [];
      window.bigRun?.();   // (among them pictures over the size again: web/bigpics.js)
    }
    mgRenderFiles();
    const all = was ? [...was.all, ...last] : [...list], total = pagesOf(list) + (was?.out || 0);
    if (!max || total <= max || (was && !last.length)) return;
    asked++;
    const yes = await ask(total, max);
    if (MG.files !== list || CLOUD.epoch !== epoch) return;
    if (yes) {
      let n = 0;
      const stay = new Set();
      for (const f of inOrder(list)) if (n < max) { stay.add(f); n += known(f) || 1; }
      const out = pagesOf(list.filter((f) => !stay.has(f))) + (was?.out || 0);
      list.splice(0, list.length, ...list.filter((f) => stay.has(f)));
      took = { list, max, total, out, all };
    } else {
      const left = list.filter((f) => !came.has(chosen(f)));
      list.splice(0, list.length, ...(last.length && (was || pagesOf(left) <= max) ? left : []));
    }
    mgRenderFiles();
  }
  const next = () => {
    const p = (run || Promise.resolve()).then(look).catch(() => {});
    run = p; p.then(() => { if (run === p) run = null; });
    return p;
  };
  // files came in (newproject.js mgAddFiles), or a project was sent. While one is sent, what comes in is the next one's: looked
  // at when the sending has ended
  window.firstRun = (files = []) => {
    if (!inCloud()) return;
    fresh.push(...files);
    if (MG.files.length && !MG.starting && (fresh.length || files.length)) next();
  };
  // the plan is known now, or it is another one (newproject.js mgPagesLine)
  window.firstPlan = () => { if (most() && MG.files.length && !MG.starting && (mine() ? mine().max !== most() : pagesOf(MG.files) > most())) next(); };
  // Start: true = go on. A question that comes up now is asked, and the form then shows what is taken before anything starts
  window.firstReady = async () => {
    if (!most() || !MG.files.length) return true;
    const was = asked;
    await next();
    if (unshaped(MG.files, mgFormOptions())) await shapes();
    return asked === was && MG.files.length > 0;
  };

  // the pages of these files as the project is told them (box_cloud.js; cloud.js cloudUpload: firstCount, which counts what is
  // not counted yet), never more than the first ones taken; 0 = a file is not counted yet
  window.firstPages = (files, first = mine()?.max) => (files.some((f) => known(f) === undefined) ? 0 : Math.min(pagesOf(files), first || Infinity));
  window.firstCount = async (files, first) => { await counted(files); return window.firstPages(files, first); };
  // the number to be said beside the price, when the first pages are taken if there are more: only where the start holds the
  // plan's whole number (with fewer credits a longer file is refused as ever, never cut shorter than was said). Else 0
  function ifMore(files, o) {
    const max = files.length && !mine() ? most() : 0;
    if (!max) return 0;
    if (unshaped(files, o)) { shapes(); return 0; }
    return boxFeat() && unsure(files, o, max) && boxStartNext(files, o).up_to === max ? max : 0;   // (box_cloud.js)
  }
  window.firstLine = (files, o) => { const max = ifMore(files, o); return max ? tn("first.ifMore", max, { n: boxF(max) }) : ""; };
  // the pages counted here, for the price beside the files (box_cloud.js boxFormTexts): {n, sure: no strip among them, which
  // gives pages of its own}, or null
  window.firstCounted = (files, o) => {
    if (!files.length || !files.every(known)) return null;
    if (unshaped(files, o)) { shapes(); return null; }
    const strip = strips(files, o);
    return strip && files.every(loose) ? null : { n: window.firstPages(files), sure: !strip };
  };
  // the start's options for it
  window.firstOptions = (files, o) => {
    const x = mine(), max = x ? x.max : ifMore(files, o);
    return max ? { first: max, ...(x?.out ? { first_out: x.out } : {}) } : {};
  };
  // the line under the files: what is taken, or how many pages an archive holds
  window.firstSay = () => {
    sizeSay();
    const el = $("#mg-first"), files = MG.files, x = mine();
    if (!el) return;
    const n = Math.min(pagesOf(files), x ? x.max : Infinity);
    const say = x ? tLater(tn, "first.said", x.total, { n: boxF(n), total: boxF(x.total) })
      : most() && files.some((f) => !loose(f)) && files.every(known) ? () => fdTn("n.pages", n, { n: boxF(n) }) : "";
    el.hidden = !say; tSay(el, say);
  };
  // the project's own line, for good, on a phone too (projects.js mgRenderHead; not .mg-times, which a phone leaves out)
  window.firstHead = (j) => {
    const f = j.first, ok = f && [f.n, f.of].every(Number.isSafeInteger) && f.n > 0 && f.of > f.n;
    return ok ? `<div class="mg-first">${esc(tn("first.done", f.of, { n: boxF(f.n), total: boxF(f.of) }))}</div>` : "";
  };
  window.firstPdf = pdfPages;   // (tests/ui_first_pages.js)
})();
