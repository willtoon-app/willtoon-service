// /static/pdfwrite.js
// SPDX-License-Identifier: AGPL-3.0-only
// A project's pages as a PDF, losslessly, in the page — the same file transapp/pdfout.py writes (tests/test_pdfwrite.mjs
// compares the two): one page per picture, the PNG's own zlib stream carried as /FlateDecode wherever the picture is the
// 8-bit non-interlaced gray / RGB shape a PDF image can describe (so no pixel is touched), else decoded with
// createImageBitmap + OffscreenCanvas and compressed with CompressionStream("deflate"). A colour picture with alpha keeps
// it as an /SMask; a fully opaque one gets none. The page is the picture's pixel size in PDF units (1 px = 1 pt); a side
// past PDF's 14 400-unit limit keeps its 1:1 scale by dividing the MediaBox and writing /UserUnit (the PDF 1.6 feature:
// a reader that knows it shows the strip whole at its own size, one that does not still shows the whole picture). A
// manga project gets /ViewerPreferences << /Direction /R2L >>; `lang` (BCP 47) gets /Lang. Nothing names the user, the
// machine or a path: no title, author, dates or the pictures' own metadata.
//
// Usage: const blob = await PdfWrite.pdfBlob([{name:"001.png", bytes}], {rtl:true, lang:"ja"});
//        or, one page in memory at a time: const pdf = PdfWrite.pdfWriter({rtl, lang}); await pdf.add(bytes); …; pdf.end()
(function (root) {
  "use strict";

  var MAX_SIDE = 14400;      // PDF's own page limit in units a side (see transapp/pdfout.py)
  var PRODUCER = "Willtoon";

  // ---------------------------------------------------------------- bytes
  function u8(b) { return b instanceof Uint8Array ? b : new Uint8Array(b); }
  function ascii(s) { var a = new Uint8Array(s.length), i = 0; for (; i < s.length; i++) a[i] = s.charCodeAt(i) & 255; return a; }
  function concat(parts) {
    var n = 0, i = 0; for (; i < parts.length; i++) n += parts[i].length;
    var out = new Uint8Array(n), at = 0;
    for (i = 0; i < parts.length; i++) { out.set(parts[i], at); at += parts[i].length; }
    return out;
  }
  function be32(v) { return new Uint8Array([(v >>> 24) & 255, (v >>> 16) & 255, (v >>> 8) & 255, v & 255]); }
  function u16(b, o) { return (b[o] << 8) | b[o + 1]; }
  function u32(b, o) { return ((b[o] << 24) | (b[o + 1] << 16) | (b[o + 2] << 8) | b[o + 3]) >>> 0; }

  // ---------------------------------------------------------------- the PNG's chunks
  // Read here rather than through the canvas because the untouched path needs the IDAT stream itself: only the chunk walk
  // can tell whether the file is the plain 8-bit shape a PDF image carries, and take the stream out without decoding it.
  function pngParts(bytes) {
    var b = u8(bytes), i;
    if (b.length < 8 || b[0] !== 0x89 || b[1] !== 0x50 || b[2] !== 0x4e || b[3] !== 0x47) throw new Error("not a PNG (no PNG signature)");
    var pos = 8, chunks = [], ihdr = null;
    while (pos + 8 <= b.length) {
      var len = u32(b, pos), type = String.fromCharCode(b[pos + 4], b[pos + 5], b[pos + 6], b[pos + 7]);
      if (pos + 12 + len > b.length) throw new Error("a truncated chunk");
      var payload = b.subarray(pos + 8, pos + 8 + len);
      if (type === "IHDR") {
        if (len !== 13) throw new Error("a bad IHDR");
        ihdr = { w: u32(payload, 0), h: u32(payload, 4), depth: payload[8], colour: payload[9],
                 compression: payload[10], filter: payload[11], interlace: payload[12] };
      } else chunks.push({ type: type, data: payload });
      pos += 12 + len;
      if (type === "IEND") break;
    }
    if (!ihdr) throw new Error("no IHDR");
    var has = false; for (i = 0; i < chunks.length; i++) if (chunks[i].type === "IDAT") has = true;
    if (!has) throw new Error("no IDAT (no picture data)");
    if (!(ihdr.w > 0) || !(ihdr.h > 0)) throw new Error("the picture is " + ihdr.w + "x" + ihdr.h + " px (a side must be more than 0)");
    if (ihdr.compression !== 0 || ihdr.filter !== 0) throw new Error("a compression or filter method the PNG format does not define");
    return { chunks: chunks, ihdr: ihdr };
  }

  async function inflateLength(bytes) {
    if (typeof DecompressionStream !== "function") return null;   // (no way to check: the decoded path will say)
    try {
      var ds = new DecompressionStream("deflate"), w = ds.writable.getWriter();
      w.write(bytes); w.close();
      return (await new Response(ds.readable).arrayBuffer()).byteLength;
    } catch (e) { return -1; }        // (a stream that will not decompress)
  }

  async function passthrough(parts) {
    var h = parts.ihdr;
    // a PDF image XObject with /Predictor 15 takes exactly these bytes for an 8-bit, 1- or 3-colour, non-interlaced image
    if (h.depth !== 8 || h.interlace !== 0 || (h.colour !== 0 && h.colour !== 2)) return null;
    var idat = [];
    for (var i = 0; i < parts.chunks.length; i++) if (parts.chunks[i].type === "IDAT") idat.push(parts.chunks[i].data);
    var raw = concat(idat);
    if (!raw.length) return null;
    // The stream has to be exactly the length the IHDR promises (one filter byte + `colors` bytes a pixel, every row).
    // A PNG whose IHDR lies would otherwise become a page whose stated size and data disagree, which a reader shows as
    // garbage or refuses outright. Such a file falls through to the decoder, which refuses it too (or reads the picture's
    // real size), and the page is reported by its index.
    var colors = h.colour === 0 ? 1 : 3, want = (h.w * colors + 1) * h.h;
    var got = await inflateLength(raw);
    if (got !== null && got !== want) return null;
    return { data: raw, colors: colors, w: h.w, h: h.h, alpha: null, flate: false };
  }

  // ---------------------------------------------------------------- a 16-bit grey page, decoded here
  // Chromium's createImageBitmap CLAMPS a 16-bit grey PNG to 0 or 1 per sample instead of scaling it, so a 16-bit page
  // would come out black-and-white with no shading. Such a page is therefore decoded here: the PNG's rows are undone
  // (its five filter types) and the 16-bit samples are brought down by their TOP byte, which is what transapp/pdfout.py
  // does for the same file, so the two writers still make the same bytes.
  function paeth(a, b, c) {
    var p = a + b - c, pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c);
    return pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
  }

  // Chromium's createImageBitmap is not usable for a lossless copy of a picture that carries alpha: the canvas stores
  // PREMULTIPLIED alpha, so an L of 90 at alpha 140 comes back 89 (90 * 140/255 = 49, then 49 * 255/140 = 89), and a
  // 16-bit grey is CLAMPED to 0/1 instead of scaled. Both would make this writer's bytes differ from
  // transapp/pdfout.py's for the same input. So the shapes that go through the decoded path are read from the PNG's own
  // rows here — the five row filters undone exactly as the PNG spec says — and the canvas is left for the shapes that
  // need an index or Adam7 (palette, interlaced, 1-bit), where it agrees with Pillow.
  function paeth(a, b, c) {
    var p = a + b - c, pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c);
    return pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
  }

  async function inflateRaw(bytes) {
    if (typeof DecompressionStream !== "function") return null;
    try {
      var ds = new DecompressionStream("deflate"), w = ds.writable.getWriter();
      w.write(bytes); w.close();
      return new Uint8Array(await new Response(ds.readable).arrayBuffer());
    } catch (e) { return null; }
  }

  // -> {samples (8-bit, per channel), alpha (or null), colors, w, h} or null when this shape is not read here
  async function decodeRows(parts) {
    var h = parts.ihdr;
    if (h.interlace !== 0) return null;                              // (Adam7: the canvas handles it)
    var chans = h.colour === 0 ? 1 : h.colour === 2 ? 3 : h.colour === 4 ? 2 : h.colour === 6 ? 4 : 0;
    if (!chans) return null;                                         // (palette: the canvas handles it)
    var depth = h.depth, bits = chans * depth;
    if (depth !== 8 && depth !== 16) return null;                    // (1/2/4-bit: the canvas handles it)
    var idat = [];
    for (var i = 0; i < parts.chunks.length; i++) if (parts.chunks[i].type === "IDAT") idat.push(parts.chunks[i].data);
    var raw = await inflateRaw(concat(idat));
    if (raw === null) return null;
    var bpp = Math.ceil(bits / 8), stride = Math.ceil(h.w * bits / 8);
    if (raw.length < (stride + 1) * h.h) return null;
    var prev = new Uint8Array(stride), line = new Uint8Array(stride);
    var n = h.w * h.h, samples = new Uint8Array(n * (chans >= 3 ? 3 : 1)), alpha = chans === 2 || chans === 4 ? new Uint8Array(n) : null;
    var opaque = true, grey = true, step = depth / 8;
    for (var y = 0; y < h.h; y++) {
      var ft = raw[y * (stride + 1)], row = y * (stride + 1) + 1;
      for (var x = 0; x < stride; x++) {
        var rb = raw[row + x], left = x >= bpp ? line[x - bpp] : 0, up = prev[x], ul = x >= bpp ? prev[x - bpp] : 0, v;
        if (ft === 0) v = rb;
        else if (ft === 1) v = rb + left;
        else if (ft === 2) v = rb + up;
        else if (ft === 3) v = rb + ((left + up) >> 1);
        else if (ft === 4) v = rb + paeth(left, up, ul);
        else return null;
        line[x] = v & 255;
      }
      for (var px = 0; px < h.w; px++) {
        var o = y * h.w + px, base = px * bpp;
        // a 16-bit sample is brought down by its top byte, exactly as transapp/pdfout.py does
        var s0 = depth === 16 ? line[base] : line[base];
        if (chans === 1) { samples[o] = s0; }
        else if (chans === 2) { samples[o * 3] = samples[o * 3 + 1] = samples[o * 3 + 2] = s0; alpha[o] = depth === 16 ? line[base + 2] : line[base + 1]; }
        else if (chans === 3) {
          var r = s0, g = depth === 16 ? line[base + 2] : line[base + 1], b = depth === 16 ? line[base + 4] : line[base + 2];
          samples[o * 3] = r; samples[o * 3 + 1] = g; samples[o * 3 + 2] = b;
          if (r !== g || g !== b) grey = false;
        } else {
          var r4 = s0, g4 = depth === 16 ? line[base + 2] : line[base + 1], b4 = depth === 16 ? line[base + 4] : line[base + 2];
          var a4 = depth === 16 ? line[base + 6] : line[base + 3];
          samples[o * 3] = r4; samples[o * 3 + 1] = g4; samples[o * 3 + 2] = b4; alpha[o] = a4;
          if (a4 !== 255) opaque = false;
          if (r4 !== g4 || g4 !== b4) grey = false;
        }
        if (alpha && chans === 2 && alpha[o] !== 255) opaque = false;
      }
      var t = prev; prev = line; line = t;
    }
    return { samples: samples, alpha: opaque ? null : alpha, grey: chans === 2 ? true : grey, w: h.w, h: h.h };
  }

  // ---------------------------------------------------------------- a picture a PDF image cannot carry
  async function deflate(bytes) {
    if (typeof CompressionStream !== "function") throw new Error("CompressionStream is not available");
    var cs = new CompressionStream("deflate"), writer = cs.writable.getWriter();
    writer.write(bytes); writer.close();
    var buf = await new Response(cs.readable).arrayBuffer();
    return new Uint8Array(buf);
  }

  async function decode(bytes, w, h) {
    if (typeof createImageBitmap !== "function" || typeof OffscreenCanvas !== "function") throw new Error("this browser cannot decode the picture");
    var bitmap = await createImageBitmap(new Blob([u8(bytes)], { type: "image/png" }));
    try {
      var canvas = new OffscreenCanvas(bitmap.width, bitmap.height), g = canvas.getContext("2d", { willReadFrequently: true });
      g.clearRect(0, 0, bitmap.width, bitmap.height);
      g.drawImage(bitmap, 0, 0);
      var rgba = g.getImageData(0, 0, bitmap.width, bitmap.height).data;
      var n = bitmap.width * bitmap.height, alpha = new Uint8Array(n), rgb = new Uint8Array(n * 3);
      var opaque = true, grey = true, i = 0, o = 0, k = 0;
      for (; i < n; i++, o += 4, k += 3) {
        var r = rgba[o], gg = rgba[o + 1], bb = rgba[o + 2], a = rgba[o + 3];
        alpha[i] = a; if (a !== 255) opaque = false;
        if (r !== gg || gg !== bb) grey = false;
        rgb[k] = r; rgb[k + 1] = gg; rgb[k + 2] = bb;
      }
      if (opaque) alpha = null;
      // a picture whose three channels are equal is carried as one gray channel: same pixels, a third of the bytes
      return { data: await deflate(grey ? grayOf(rgb) : rgb), colors: grey ? 1 : 3,
               w: bitmap.width, h: bitmap.height, alpha: alpha, flate: true };
    } finally { bitmap.close && bitmap.close(); }
  }

  function grayOf(rgb) {
    var n = rgb.length / 3, g = new Uint8Array(n);
    for (var i = 0; i < n; i++) g[i] = rgb[i * 3];
    return g;
  }

  // ---------------------------------------------------------------- the file
  // A PDF text string: a literal string for printable ASCII (with the characters a literal must escape), else a
  // UTF-16BE hex string with its byte-order mark (<FEFF...>) — the form PDF defines for text outside ASCII. The file's
  // bytes stay ASCII either way, so the object offsets stay right. Characters PDF cannot carry are dropped first.
  // transapp/pdfout.py's _pdf_string writes exactly this (tests/test_pdfwrite.mjs compares the two files byte for byte).
  function pdfString(text) {
    var raw = "";
    for (var i = 0; i < text.length; i++) {
      var c = text.charCodeAt(i), ch = text[i];
      if (ch === "\t") { raw += ch; continue; }
      if (c < 32 || c === 0xfffe || c === 0xffff) continue;
      if (c >= 0xd800 && c <= 0xdbff) {          // (a surrogate pair is one character: keep both halves together)
        var low = text.charCodeAt(i + 1);
        if (low >= 0xdc00 && low <= 0xdfff) { raw += text[i] + text[i + 1]; i++; }
        continue;                                // (a lone high half cannot be encoded: dropped)
      }
      if (c >= 0xdc00 && c <= 0xdfff) continue;  // (a lone low half: dropped)
      raw += ch;
    }
    if (/^[\x20-\x7e]*$/.test(raw))
      return "(" + raw.replace(/\\/g, "\\\\").replace(/\(/g, "\\(").replace(/\)/g, "\\)") + ")";
    var hex = "FEFF";
    for (var j = 0; j < raw.length; j++) {
      var u = raw.charCodeAt(j);
      if (u >= 0xd800 && u <= 0xdbff) { var lo = raw.charCodeAt(++j); u = 0x10000 + ((u - 0xd800) << 10) + (lo - 0xdc00); }
      if (u > 0xffff) { var v = u - 0x10000; u = 0xd800 + (v >> 10); hex += u.toString(16).toUpperCase().padStart(4, "0"); u = 0xdc00 + (v & 1023); }
      hex += u.toString(16).toUpperCase().padStart(4, "0");
    }
    return "<" + hex + ">";
  }

  function userUnit(w, h) {
    var side = Math.max(w, h), unit = 1;
    if (side <= MAX_SIDE) return 1;
    while (side / Math.pow(10, unit) > MAX_SIDE && unit < 9) unit++;
    return Math.pow(10, unit);
  }

  // The file, one page at a time: add(png bytes) writes a page's objects and hands them to the browser's blob store at once,
  // so a project of any length holds one page's picture in memory; end() -> the Blob. A page that cannot be read is refused
  // by its index ("page 3: ..."), and nothing of it is kept. One add after the other.
  function pdfWriter(opts) {
    var o = opts || {}, rtl = !!o.rtl, lang = o.lang || null;
    // objects: 1 catalog, 2 pages, then whatever each page needs; the first two are known last. `at`: an object's place
    // counted from the first page's object
    var head = concat([ascii("%PDF-1.7\n"), new Uint8Array([0x25, 0xe2, 0xe3, 0xcf, 0xd3, 0x0a])]);
    var parts = [], at = [], size = 0, pageNums = [], done = 0;
    function object(num, body) {
      var b = typeof body === "string" ? ascii(body) : body;
      return [ascii(num + " 0 obj\n"), b, ascii("\nendobj\n")];
    }
    function length(list) { return list.reduce(function (s, p) { return s + p.length; }, 0); }

    async function picture(bytes) {
      var i = done, got;
      try {
        var png = pngParts(bytes);
        got = await passthrough(png);
        // the shapes the canvas cannot carry losslessly (alpha is premultiplied there; 16-bit is clamped) are read
        // from the PNG's own rows; a palette / interlaced / 1-bit page still goes through the canvas, which agrees
        // with Pillow for those
        if (!got) {
          var rows = await decodeRows(png);
          if (rows) {
            var data = rows.grey && rows.samples.length !== rows.w * rows.h
              ? grayOf(rows.samples) : rows.samples;
            got = { data: await deflate(data), colors: rows.grey ? 1 : 3, w: rows.w, h: rows.h,
                    alpha: rows.alpha, flate: true };
          }
        }
        if (!got) got = await decode(bytes, png.ihdr.w, png.ihdr.h);
      } catch (e) { throw new Error("page " + i + ": " + (e && e.message ? e.message : e)); }
      if (got.w > MAX_SIDE * 9 || got.h > MAX_SIDE * 9)
        throw new Error("page " + i + ": the picture is " + got.w + "x" + got.h + " px, larger than a PDF page can hold");
      return got;
    }

    async function add(bytes) {
      var g = await picture(bytes), w = g.w, h = g.h, smask = null, mine = [];
      function put(body) {
        var b = object(at.length + 3, body);
        at.push(size); size += length(b); mine = mine.concat(b);
        return at.length + 2;               // its number (1 and 2 are the catalog and the page tree)
      }
      if (g.alpha) {
        var az = await deflate(g.alpha);
        smask = put(concat([ascii("<< /Type /XObject /Subtype /Image /Width " + w + " /Height " + h +
          " /ColorSpace /DeviceGray /BitsPerComponent 8 /Filter /FlateDecode /Length " + az.length + " >>\nstream\n"), az, ascii("\nendstream")]));
      }
      var params = g.flate ? "" : " /DecodeParms << /Predictor 15 /Colors " + g.colors + " /BitsPerComponent 8 /Columns " + w + " >>";
      var maskS = smask ? " /SMask " + smask + " 0 R" : "";
      var imgNum = put(concat([ascii("<< /Type /XObject /Subtype /Image /Width " + w + " /Height " + h + " /ColorSpace " +
        (g.colors === 1 ? "/DeviceGray" : "/DeviceRGB") + " /BitsPerComponent 8 /Filter /FlateDecode" + params + maskS +
        " /Length " + g.data.length + " >>\nstream\n"), g.data, ascii("\nendstream")]));
      var unit = userUnit(w, h), wpt = w / unit, hpt = h / unit;
      var extra = unit > 1 ? " /UserUnit " + unit : "";
      var draw = ascii("q\n" + wpt.toFixed(4) + " 0 0 " + hpt.toFixed(4) + " 0 0 cm\n/Im" + imgNum + " Do\nQ\n");
      var contentNum = put(concat([ascii("<< /Length " + draw.length + " >>\nstream\n"), draw, ascii("endstream")]));
      pageNums.push(put("<< /Type /Page /Parent 2 0 R /MediaBox [0 0 " + wpt.toFixed(4) + " " + hpt.toFixed(4) + "]" + extra +
        " /Resources << /XObject << /Im" + imgNum + " " + imgNum + " 0 R >> >> /Contents " + contentNum + " 0 R >>"));
      parts.push(new Blob(mine)); done++;
    }

    function end() {
      if (!pageNums.length) throw new Error("no pages");
      var prefs = rtl ? " /ViewerPreferences << /Direction /R2L >>" : "";
      var langS = lang ? " /Lang " + pdfString(lang) : "";
      var cat = object(1, "<< /Type /Catalog /Pages 2 0 R" + prefs + langS + " >>");
      var tree = object(2, "<< /Type /Pages /Kids [" + pageNums.map(function (n) { return n + " 0 R"; }).join(" ") + "] /Count " + pageNums.length + " >>");
      var infoNum = at.length + 3, info = object(infoNum, "<< /Producer " + pdfString(PRODUCER) + " >>");
      // the body, then the cross-reference table: an offset per object, 1-based, zero-padded to ten digits
      var first = head.length + length(cat) + length(tree), infoAt = first + size, xrefAt = infoAt + length(info);
      var offsets = [head.length, head.length + length(cat)].concat(at.map(function (n) { return first + n; }), infoAt);
      var xref = "xref\n0 " + (infoNum + 1) + "\n0000000000 65535 f \n";
      for (var m = 0; m < offsets.length; m++) xref += ("0000000000" + offsets[m]).slice(-10) + " 00000 n \n";
      xref += "trailer\n<< /Size " + (infoNum + 1) + " /Root 1 0 R /Info " + infoNum + " 0 R >>\nstartxref\n" + xrefAt + "\n%%EOF\n";
      return new Blob([head].concat(cat, tree, parts, info, ascii(xref)), { type: "application/pdf" });
    }
    return { add: add, end: end };
  }

  async function pdfBlob(pages, opts) {
    var pdf = pdfWriter(opts), i = 0;
    for (; i < (pages || []).length; i++) await pdf.add((pages[i] || {}).bytes);
    return pdf.end();
  }

  var api = { pdfBlob: pdfBlob, pdfWriter: pdfWriter, MAX_SIDE: MAX_SIDE };
  root.PdfWrite = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
;
// /static/comicinfo.js
// SPDX-License-Identifier: AGPL-3.0-only
// The ComicInfo.xml a .cbz carries, so comic readers open a manga project in manga mode — the same bytes
// transapp/comicinfo.py's comicinfo_xml() writes (tests/test_pdfwrite.mjs compares the two). `Manga` is the field that
// tells the reader which way the pages turn: YesAndRightToLeft for a right-to-left (Japanese / manga) project, No for a
// left-to-right one (the schema has no `Yes` that promises right-to-left, so `Yes` is not used).
//
// Only what the app actually knows is written: the page count, the reading direction, and the language when one is
// given. No title, series, writer, publisher, date, web link, user name, machine name or path: a .cbz is a file people
// share, and whatever is written here travels with it. The text is spelled out character for character rather than built
// through the DOM's XML serializer, because the server's copy has to be byte-identical and an XML library's choice of
// quotes, attribute order and self-closing form is the library's, not ours.
(function (root) {
  "use strict";

  var HEAD = '<?xml version="1.0" encoding="utf-8"?>\n' +
             '<ComicInfo xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" ' +
             'xsi:noNamespaceSchemaLocation="ComicInfo.xsd">\n';

  // the characters XML 1.0 forbids anywhere in a document: C0 except tab / LF / CR, a lone surrogate half, U+FFFE/FFFF.
  // A language tag holding one is not a language tag: it is dropped, because no escape can make it legal.
  var BAD = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\ud800-\udfff\ufffe\uffff]/g;

  function text(value) {
    var s = String(value === null || value === undefined ? "" : value).replace(BAD, "");
    return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
            .replace(/"/g, "&quot;").replace(/'/g, "&apos;");
  }

  function xml(pageCount, rtl, lang) {
    if (typeof pageCount !== "number" || !isFinite(pageCount) || Math.floor(pageCount) !== pageCount)
      throw new Error("pageCount: a whole number");
    if (pageCount <= 0) throw new Error("pageCount: more than 0");
    var out = HEAD + "  <PageCount>" + pageCount + "</PageCount>\n" +
              "  <Manga>" + (rtl ? "YesAndRightToLeft" : "No") + "</Manga>\n";
    var tag = (lang === null || lang === undefined) ? "" : text(lang).trim();
    if (tag) out += "  <LanguageISO>" + tag + "</LanguageISO>\n";
    return out + "</ComicInfo>\n";
  }

  var api = { xml: xml };
  root.ComicInfo = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
;
// /static/exports_cloud.js
// SPDX-License-Identifier: AGPL-3.0-only
// 📤 The Export box in the online service (web/exports.js hands a click over here): the script for Excel, for Word or as plain
// text, and the pages without text. This tab writes them from the project it has open; the service makes neither, and
// nothing is kept. They cost nothing and change nothing.
// The script is the one the app on your own PC writes (transapp/script.py): the same columns, the same rows, the same
// files (tests/test_exports_cloud.mjs compares them). It holds what the project holds: a change not applied yet is not in it.
(function (root) {
  "use strict";
  const COLUMNS = ["page", "balloon", "original", "translation", "font", "size", "direction", "kind", "check"];
  const TYPES = { xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document", txt: "text/plain;charset=utf-8" };
  const enc = new TextEncoder();

  // ---------------------------------------------------------------- the rows (script.py rows)
  const words = (s) => String(s || "").replace(/[ \t]{2,}/g, " ").trim();
  const dirOf = (d) => (d === "v" || d === "vertical" ? "vertical" : d === "h" || d === "horizontal" ? "horizontal" : "");
  // the line's check value (script.py line_check): the own PC's import takes a row only for a line that still has it
  async function lineCheck(page, u) {
    const key = "[" + [String(page), String(u.id), u.src || "", u.tr || ""].map((x) => JSON.stringify(x)).join(", ") + "]";
    const h = new Uint8Array(await crypto.subtle.digest("SHA-256", enc.encode(key)));
    return "k" + Array.from(h.slice(0, 6), (b) => b.toString(16).padStart(2, "0")).join("");
  }
  /** an opened project -> its rows; fonts = the target language's fonts (their keys) */
  async function rows(job, fonts) {
    const out = [];
    for (const p of job.pages || []) {
      if (p.hidden) continue;
      for (const u of p.units || []) {
        const rep = !p.relettering && u.fit && typeof u.fit === "object" ? u.fit : {};
        out.push({ page: p.name, balloon: u.id, original: words(u.src), translation: words(u.tr),
          font: rep.font || (fonts.includes(u.font) && !rep.font_fallback && rep.look !== "spec" ? u.font : ""),
          size: u.scale == null || rep.look === "svg" ? "" : u.scale,
          direction: dirOf(rep.dir || u.dir) || (job.options?.vertical ? "vertical" : "horizontal"),
          kind: u.kind === "sfx" ? "sfx" : u.bubble ? "balloon" : "text",
          check: await lineCheck(p.name, u), keep: !!u.keep });
      }
    }
    return out;
  }

  // ---------------------------------------------------------------- the files (script.py to_xlsx, to_docx, to_txt)
  // a cell's text: no half of a character, one kind of line break; and one a spreadsheet would take for a formula gets an
  // apostrophe in front (one that begins with an apostrophe gets a second)
  const text = (v) => String(v ?? "").replace(/[\ud800-\udfff\ufffe\uffff]/gu, "").replace(/\r\n/g, "\n");
  const cell = (v) => { const s = text(v); return /^['=+\-@\t\r]/.test(s) ? "'" + s : s; };
  const xml = (s) => s.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "").replace(/&/g, "&amp;").replace(/</g, "&lt;")
    .replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/\n/g, "&#10;").replace(/\r/g, "&#13;");
  const HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
  const PACK = "http://schemas.openxmlformats.org/package/2006/", OFFICE = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
  const types = (parts) => `${HEAD}<Types xmlns="${PACK}content-types">`
    + `<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>`
    + `<Default Extension="xml" ContentType="application/xml"/>`
    + parts.map(([name, type]) => `<Override PartName="${name}" ContentType="application/vnd.openxmlformats-officedocument.${type}+xml"/>`).join("") + "</Types>";
  const rels = (type, target) => `${HEAD}<Relationships xmlns="${PACK}relationships">`
    + `<Relationship Id="rId1" Type="${OFFICE}/${type}" Target="${target}"/></Relationships>`;

  /** the parts of the .xlsx: one sheet, a header row, one row a line */
  function xlsx(script) {
    const col = (i) => String.fromCharCode(65 + i);
    const head = COLUMNS.map((h, i) => `<c r="${col(i)}1" t="inlineStr"><is><t>${xml(h)}</t></is></c>`).join("");
    const body = script.map((r, n) => `<row r="${n + 2}">` + COLUMNS.map((k, i) => (k === "balloon" ? `<c r="${col(i)}${n + 2}"><v>${Number(r[k])}</v></c>`
      : `<c r="${col(i)}${n + 2}" t="inlineStr"><is><t xml:space="preserve">${xml(cell(r[k]))}</t></is></c>`)).join("") + "</row>").join("");
    const MAIN = "http://schemas.openxmlformats.org/spreadsheetml/2006/main";
    return [["[Content_Types].xml", types([["/xl/workbook.xml", "spreadsheetml.sheet.main"], ["/xl/worksheets/sheet1.xml", "spreadsheetml.worksheet"]])],
      ["_rels/.rels", rels("officeDocument", "xl/workbook.xml")],
      ["xl/workbook.xml", `${HEAD}<workbook xmlns="${MAIN}" xmlns:r="${OFFICE}"><sheets><sheet name="Script" sheetId="1" r:id="rId1"/></sheets></workbook>`],
      ["xl/_rels/workbook.xml.rels", rels("worksheet", "worksheets/sheet1.xml")],
      ["xl/worksheets/sheet1.xml", `${HEAD}<worksheet xmlns="${MAIN}"><sheetData><row r="1">${head}</row>${body}</sheetData></worksheet>`]];
  }
  /** the parts of the .docx: one table, a header row, one row a line; each line of a text is a paragraph of its own */
  function docx(script) {
    const td = (s, bold = "") => "<w:tc>" + s.split("\n").map((x) => `<w:p><w:r>${bold}<w:t xml:space="preserve">${xml(x)}</w:t></w:r></w:p>`).join("") + "</w:tc>";
    const tr = (cells) => "<w:tr>" + cells.join("") + "</w:tr>";
    const table = '<w:tbl><w:tblPr><w:tblW w:w="0" w:type="auto"/></w:tblPr>' + tr(COLUMNS.map((h) => td(h, "<w:rPr><w:b/></w:rPr>")))
      + script.map((r) => tr(COLUMNS.map((k) => td(cell(r[k]))))).join("") + "</w:tbl>";
    return [["[Content_Types].xml", types([["/word/document.xml", "wordprocessingml.document.main"]])],
      ["_rels/.rels", rels("officeDocument", "word/document.xml")],
      ["word/document.xml", `${HEAD}<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${table}<w:sectPr/></w:body></w:document>`]];
  }
  const TXT_HOWTO = "A line that goes on is written on the next line starting with | (for example: | and the rest).";
  /** the plain script: a block a page, the original and the translation under each line's number */
  function txt(script, title) {
    const out = title ? [title, TXT_HOWTO, ""] : [];
    const field = (label, v) => { const [a, ...more] = cell(v).split("\n"); out.push(`${label}: ${a}`, ...more.map((x) => "| " + x)); };
    let page = null;
    for (const r of script) {
      if (r.page !== page) { page = r.page; if (out.length) out.push(""); out.push(`=== page ${page} ===`); }
      out.push(`[balloon ${r.balloon}]`);
      field("original", r.original); field("translation", r.translation);
      if (r.keep) out.push("kept: as drawn");
      out.push(`(${[r.kind, r.font, String(r.size), r.direction].filter(Boolean).join(" · ")})`, `check: ${r.check}`);
    }
    return out.join("\n") + "\n";
  }

  // ---------------------------------------------------------------- the pages without text
  // each lettered page's erased picture, opened here one after another, as cloud.js cloudZip does with the lettered ones;
  // the server's "too many requests" is waited for there (cloudGoOn). -> the .zip, and the pages that have no such picture
  async function noText(j, signal) {
    const pages = (j.pages || []).filter((p) => p.done && p.hidden !== true), files = [], left = [];
    let none = null;
    const ended = () => new DOMException("stopped", "AbortError");
    const stop = new Promise((_, no) => { signal.addEventListener("abort", () => no(ended()), { once: true }); });
    stop.catch(() => {});
    CLOUD.zipping = true;   // (one such download at a time)
    try {
      for (const [i, p] of pages.entries()) {
        exSay(() => t("cloud.zipping", { i: i + 1, n: pages.length }), () => t("ex.canLeave"));
        const path = `/api/projects/${encodeURIComponent(j.id)}/file/clean/${encodeURIComponent(p.name + ".png")}?v=${p.v || 0}`;
        try {
          const bytes = await Promise.race([cloudGoOn(() => { if (signal.aborted) throw ended(); return cloudOpenFile(path); }), stop]);
          files.push({ name: `${p.name}.png`, crc: crc32(bytes), size: bytes.length, blob: new Blob([bytes]) });
        } catch (e) { if (e.file !== 404) throw e; none = e; left.push(p.name); }
      }
    } finally { CLOUD.zipping = false; }
    if (!files.length) throw none || new Error(t("cloud.zipNone"));   // (zipNone: every page is hidden)
    return { blob: zipStore(files, "application/zip"), left };
  }

  // ---------------------------------------------------------------- a click in the box
  async function get(kind, fmt) {
    const j = MG.job, clean = kind === "clean";
    if (!j || EX.run || !(clean || (kind === "script" && TYPES[fmt]))) return;
    if (clean && CLOUD.zipping) { exSay(() => t("cloud.zipBusy")); return; }
    const what = clean ? () => t("ex.noText") : () => t("ex.what.script", { ext: fmt.toUpperCase() });
    const name = String(mgName(j)).replace(/[\\/:*?"<>|]+/g, "_").slice(0, 100), epoch = CLOUD.epoch, ctrl = new AbortController();
    const run = EX.run = { ctrl, what };
    if (clean) exBusy(true);   // (a script is there at once: nothing to stop, no button to grey)
    try {
      let blob, left = [];
      if (clean) ({ blob, left } = await noText(j, ctrl.signal));
      else {
        const dst = APP.info?.langs?.[j.options?.dst], script = await rows(j, Object.keys(dst?.target?.fonts || {}));
        blob = fmt === "txt" ? new Blob([txt(script, mgName(j))], { type: TYPES.txt })
          : zipStore((fmt === "xlsx" ? xlsx : docx)(script).map(([n, s]) => ({ name: n, bytes: enc.encode(s) })), TYPES[fmt]);
      }
      if (CLOUD.epoch !== epoch || run.gone) throw staleErr();
      const file = clean ? `${name} (clean).zip` : `${name}.${fmt}`, a = document.createElement("a");
      a.href = URL.createObjectURL(blob); a.download = file; a.hidden = true;
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 60000);
      const saved = () => t("ex.saved", { file });
      // (a project still at work, or stopped: the file has what is there now, and says of how many pages)
      const all = (j.pages || []).filter((p) => p.hidden !== true), done = all.filter((p) => p.done).length;
      const notes = [left.length ? () => t("ex.noTextLeft", { pages: left.slice(0, 12).join(", ") + (left.length > 12 ? " …" : "") }) : null,
        done < all.length ? () => tn("now.lettered", all.length, { done }) : null].filter(Boolean);
      const more = notes.length ? () => notes.map((f) => f()).join(" · ") : null;
      exSay(saved, more); exTell(more ? () => `${saved()} ${more()}` : saved);
    } catch (e) {
      if (e.stale || run.gone) { exSay(""); return; }
      if (e.name === "AbortError") { exSay(() => t("ex.stopped", { what: tWords(what) })); return; }
      const m = () => t("cloud.zipFail", { msg: e instanceof WTCrypto.CryptError ? cryptText(e) : e.message });
      exSay(m); exTell(m, true);
    } finally {
      EX.run = null;
      if (clean) exBusy(false);
    }
  }

  // nobody is signed in on this page any more (web/cloud.js siShow, cloudWipe): the box lies above the sign-in page, and its words
  // name a project
  function wipe() {
    if (EX.run) { EX.run.gone = true; EX.run.ctrl.abort(); }
    EX.told = [];
    exSay("");
    ovClose("ex", false);
  }

  const api = { kinds: ["script", "clean"], get, wipe, rows, xlsx, docx, txt };
  root.exportsCloud = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
