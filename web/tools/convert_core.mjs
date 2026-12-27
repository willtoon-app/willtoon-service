// SPDX-License-Identifier: AGPL-3.0-only
// The free tool "Convert comic files": everything about the files themselves, without the page (tests/ui_tool_convert.js runs it
// too). A ZIP is read entry by entry from the file on the disk, never as a whole; the names in it only put the pages in order
// (the saved file gets names of its own); what an entry really unpacks to is counted, not believed.
"use strict";

export const LIMIT = { pages: 3000, entries: 20000, one: 150e6, all: 3.6e9, dir: 64e6 };
/** What went wrong, as a word the page has a friendly line for: locked, broken, empty, inside, big, many, ebook, office, other. */
export class Sorry extends Error { constructor(kind) { super(kind); this.kind = kind; } }

export const u8 = async (blob, from = 0, to = blob.size) => new Uint8Array(await blob.slice(from, to).arrayBuffer());
const view = (b) => new DataView(b.buffer, b.byteOffset, b.byteLength);
const latin = (b, from, to) => { let s = ""; for (let i = Math.max(0, from); i < Math.min(b.length, to); i++) s += String.fromCharCode(b[i]); return s; };

// ---------------------------------------------------------------- what kind of file is it? (by its first bytes: names are often wrong)
export function kindOf(b) {
  const s = latin(b, 0, 16), brand = latin(b, 8, 12);
  if (s.startsWith("PK\x03\x04") || s.startsWith("PK\x05\x06")) return "zip";
  if (s.startsWith("Rar!\x1a\x07")) return "rar";
  if (s.startsWith("7z\xbc\xaf\x27\x1c")) return "7z";
  if (s.startsWith("\xff\xd8\xff")) return "jpg";
  if (s.startsWith("\x89PNG\r\n\x1a\n")) return "png";
  if (s.startsWith("GIF8")) return "gif";
  if (s.startsWith("RIFF") && brand === "WEBP") return "webp";
  if (s.slice(4, 8) === "ftyp") return /avi[fs]/.test(brand) ? "avif" : /hei[cfsx]|hev|mif1|msf1/.test(brand) ? "heic" : "";
  if (s.startsWith("\xff\x0a") || s.startsWith("\0\0\0\x0cJXL ")) return "jxl";
  if (s.startsWith("II*\0") || s.startsWith("MM\0*")) return "tif";
  if (s.startsWith("\xd0\xcf\x11\xe0") || s.startsWith("{\\rtf")) return "office";
  if (s.startsWith("BM") && b.length > 26 && view(b).getUint32(14, true) >= 12 && view(b).getUint32(14, true) < 200) return "bmp";
  return latin(b, 0, 1024).includes("%PDF-") ? "pdf" : "";
}
export const PICTURE = /^(jpg|png|gif|webp|avif|heic|jxl|tif|bmp)$/;
/** Pictures a comic reader opens as they are; every other kind is made into a JPG on the way. */
export const KEEP = /^(jpg|png|gif|webp|avif)$/;

/** A picture's size and shape from its own bytes, nothing opened: {type, w, h, whole} and for a JPG {parts, turn, adobe, plain, steps, cut}. */
export function lookAt(b) {
  const type = kindOf(b), v = view(b), n = b.length, p = { type, w: 0, h: 0, whole: true };
  try {
    if (type === "jpg") {
      p.turn = 1; p.whole = false; let from = n;                       // (where the picture itself begins. Nowhere: an end mark in the head is that of the small preview in it)
      for (let i = 2; i + 9 < n;) {
        if (b[i] !== 0xff) { i++; continue; }
        const m = b[i + 1]; if (m === 0xff) { i++; continue; } if (m === 1 || (m >= 0xd0 && m <= 0xd9)) { i += 2; continue; }
        const len = v.getUint16(i + 2);
        if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) { p.h = v.getUint16(i + 5); p.w = v.getUint16(i + 7); p.parts = b[i + 9]; p.plain = m <= 0xc2 && b[i + 4] === 8; p.steps = m === 0xc2; }
        if (m === 0xe1 && latin(b, i + 4, i + 8) === "Exif") p.turn = turnOf(b.subarray(i + 10, i + 2 + len)) || 1;
        if (m === 0xee && latin(b, i + 4, i + 9) === "Adobe") p.adobe = true;
        if (m === 0xda) { from = i; break; }
        i += 2 + len;
      }
      p.cut = true; for (let i = n - 2; i > from; i--) if (b[i] === 0xff && b[i + 1] === 0xd9) { p.cut = false; p.whole = i > n - 70000; break; }   // (its end mark; a phone may put a film behind it. None after the picture began: the file is cut off)
    } else if (type === "png") {
      p.w = v.getUint32(16); p.h = v.getUint32(20); p.depth = b[24]; p.colour = b[25]; p.lace = b[28]; p.whole = false;
      for (let i = 8; i + 12 <= n;) { const len = v.getUint32(i), name = latin(b, i + 4, i + 8); if (name === "tRNS") p.clear = true; if (name === "PLTE") p.list = len > 0 && len % 3 === 0; if (name === "IEND") { p.whole = true; break; } i += 12 + len; }
    } else if (type === "gif") { p.w = v.getUint16(6, true); p.h = v.getUint16(8, true); }
    else if (type === "bmp") { p.w = Math.abs(v.getInt32(18, true)); p.h = Math.abs(v.getInt32(22, true)); }
    else if (type === "webp") {
      const k = latin(b, 12, 16);
      if (k === "VP8X") { p.w = 1 + (b[24] | b[25] << 8 | b[26] << 16); p.h = 1 + (b[27] | b[28] << 8 | b[29] << 16); }
      else if (k === "VP8L") { const x = v.getUint32(21, true); p.w = 1 + (x & 0x3fff); p.h = 1 + (x >>> 14 & 0x3fff); }
      else { p.w = v.getUint16(26, true) & 0x3fff; p.h = v.getUint16(28, true) & 0x3fff; }
      p.whole = v.getUint32(4, true) + 8 <= n + 1;
    } else if (type === "avif" || type === "heic") {
      for (let i = 0; i < Math.min(n - 16, 65536); i++) if (b[i] === 0x69 && latin(b, i, i + 4) === "ispe") { const w = v.getUint32(i + 8), h = v.getUint32(i + 12); if (w * h > p.w * p.h) { p.w = w; p.h = h; } }
    }
  } catch (e) { p.whole = false; }                                 // (it ends in the middle of its own description)
  return p;
}
/** How a camera held the picture (1 to 8), from its Exif part. */
function turnOf(b) {
  const v = view(b), le = b[0] === 0x49, at = v.getUint32(4, le), n = v.getUint16(at, le);
  for (let i = 0; i < n; i++) if (v.getUint16(at + 2 + i * 12, le) === 0x0112) { const t = v.getUint16(at + 10 + i * 12, le); return t >= 1 && t <= 8 ? t : 1; }
  return 1;
}

// ---------------------------------------------------------------- the order of the pages
const COLLATE = new Intl.Collator("en", { numeric: true, sensitivity: "base" });
const front = (s) => /^(front ?|book ?)?cover\b/i.test(s) ? 0 : 1;
/** 2 before 10, folder by folder, a cover first. */
export function byName(a, b) {
  const x = a.split(/[\\/]/), y = b.split(/[\\/]/);
  for (let i = 0; ; i++) {
    const last = i === x.length - 1, end = i === y.length - 1;
    if (last !== end) return last ? -1 : 1;
    const d = (last ? front(x[i]) - front(y[i]) : 0) || COLLATE.compare(x[i], y[i]) || (x[i] < y[i] ? -1 : x[i] > y[i] ? 1 : 0);
    if (d || last) return d;
  }
}
const JUNK = /(^|[\\/])(__MACOSX|\.(?!\.?[\\/])[^\\/]+|Thumbs\.db)([\\/]|$)|[\\/]$/i, PIC = /(\.(jpe?g|jfif|jpe|png|webp|gif|avif|heic|heif|jxl|tiff?|bmp)|(^|[\\/])[^\\/.]+)$/i;
export const isPage = (path) => !JUNK.test(path) && PIC.test(path);
const INFO = /^([^\\/]*[\\/])?ComicInfo\.xml$/i, BOOK = /\.(cbz|zip|cbr|rar|cb7|7z|pdf)$/i;
/** A whole comic packed inside another file. */
export const isComic = (path) => !JUNK.test(path) && BOOK.test(path);

// ---------------------------------------------------------------- reading a ZIP
function nameOf(b, utf8) {
  try { return new TextDecoder("utf-8", { fatal: !utf8 }).decode(b); } catch (e) { return new TextDecoder("windows-1252").decode(b); }   // (it only sorts)
}
export async function zipList(file) {
  const size = file.size, from = Math.max(0, size - 65557 - 20), tail = await u8(file, from), v = view(tail);
  let at = tail.length - 22; while (at >= 0 && !(v.getUint32(at, true) === 0x06054b50 && at + 22 + v.getUint16(at + 20, true) <= tail.length)) at--;
  if (at < 0) throw new Sorry("broken");
  let n = v.getUint16(at + 10, true), len = v.getUint32(at + 12, true), off = v.getUint32(at + 16, true), end = from + at;
  if ((n === 0xffff || len === 0xffffffff || off === 0xffffffff) && at >= 20 && v.getUint32(at - 20, true) === 0x07064b50) {
    const far = Number(v.getBigUint64(at - 12, true)), z = await u8(file, far, far + 56);
    if (z.length < 56 || view(z).getUint32(0, true) !== 0x06064b50) throw new Sorry("broken");
    n = Number(view(z).getBigUint64(32, true)); len = Number(view(z).getBigUint64(40, true)); off = Number(view(z).getBigUint64(48, true)); end = far;
  }
  if (n > LIMIT.entries || len > LIMIT.dir) throw new Sorry("many");
  const shift = end - len - off;                                   // (something stands before the ZIP: its places all move)
  if (shift < 0 || off < 0) throw new Sorry("broken");
  const d = await u8(file, off + shift, off + shift + len), w = view(d), list = [];
  for (let i = 0; i + 46 <= d.length && list.length < n;) {
    if (w.getUint32(i, true) !== 0x02014b50) throw new Sorry("broken");
    const nl = w.getUint16(i + 28, true), xl = w.getUint16(i + 30, true), cl = w.getUint16(i + 32, true), flags = w.getUint16(i + 8, true);
    const e = { path: nameOf(d.subarray(i + 46, i + 46 + nl), flags & 0x800), locked: !!(flags & 1), method: w.getUint16(i + 10, true), crc: w.getUint32(i + 16, true), packed: w.getUint32(i + 20, true), size: w.getUint32(i + 24, true), at: w.getUint32(i + 42, true) };
    for (let x = i + 46 + nl, stop = Math.min(x + xl, d.length); x + 4 <= stop;) {                     // the long numbers, when it has them
      const id = w.getUint16(x, true), l = w.getUint16(x + 2, true); let q = x + 4; if (q + l > stop) break;
      if (id === 1) for (const k of ["size", "packed", "at"]) if (e[k] === 0xffffffff && q + 8 <= x + 4 + l) { e[k] = Number(w.getBigUint64(q, true)); q += 8; }
      x += 4 + l;
    }
    e.at += shift; list.push(e); i += 46 + nl + xl + cl;
  }
  if (list.length < n) throw new Sorry("broken");
  return list;
}
/** One entry's bytes as a Blob; more than `most` bytes are never unpacked. */
export async function zipTake(file, e, most = LIMIT.one) {
  if (e.locked) throw new Sorry("locked"); if (e.method !== 0 && e.method !== 8) throw new Sorry("odd");
  const h = await u8(file, e.at, e.at + 30); if (h.length < 30 || view(h).getUint32(0, true) !== 0x04034b50) throw new Sorry("broken");
  const from = e.at + 30 + view(h).getUint16(26, true) + view(h).getUint16(28, true), part = file.slice(from, from + e.packed);
  if (part.size < e.packed) throw new Sorry("broken");
  if (e.method === 0) { if (part.size > most) throw new Sorry("big"); return part; }
  const out = [], r = part.stream().pipeThrough(new DecompressionStream("deflate-raw")).getReader(); let n = 0;
  for (;;) {
    let x; try { x = await r.read(); } catch (err) { throw new Sorry("broken"); }
    if (x.done) break;
    n += x.value.length; if (n > most) { r.cancel().catch(() => {}); throw new Sorry("big"); }
    out.push(x.value);
  }
  return new Blob(out);
}
/** What is in it for us: the pages in their order, whole comics packed in it, the file about the comic, and whether another reader has to open it. */
export function sortOut(list) {
  const [pages, more] = [isPage, isComic].map((is) => list.filter((e) => is(e.path)).sort((a, b) => byName(a.path, b.path)));
  if (!pages.length && list.some((e) => /(^|\/)META-INF\/container\.xml$/.test(e.path))) throw new Sorry("ebook");
  if (list.some((e) => /^META-INF\/container\.xml$/.test(e.path))) throw new Sorry("ebook");       // its pages stand in an order of their own
  const has = (name) => list.some((e) => e.path === name);
  if (has("[Content_Types].xml") || has("mimetype") && has("content.xml") || has("Index/Document.iwa")) throw new Sorry("office");   // (a letter or a table: its pictures alone are not what is in it)
  if (!pages.length && !more.length) throw new Sorry("empty");
  if (pages.length > LIMIT.pages) throw new Sorry("many");
  return { pages, more, info: list.find((e) => INFO.test(e.path) && !e.locked && e.size < 200000), odd: pages.some((e) => e.method !== undefined && e.method !== 0 && e.method !== 8) };
}

// ---------------------------------------------------------------- writing a ZIP (or CBZ): nothing packed, the pictures are packed already
const TABLE = new Uint32Array(256); for (let i = 0; i < 256; i++) { let c = i; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; TABLE[i] = c >>> 0; }
export function crc32(b) { let c = 0xffffffff; for (let i = 0; i < b.length; i++) c = TABLE[(c ^ b[i]) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; }
/** files = [{name (plain letters), crc, blob}] -> a Blob */
export function zipWrite(files, mime) {
  const parts = [], dir = []; let off = 0, len = 0;
  const rec = (n, f) => { const v = new DataView(new ArrayBuffer(n)); for (const [o, x, s] of f) s === 4 ? v.setUint32(o, x, true) : v.setUint16(o, x, true); return v; };
  for (const f of files) {
    const name = new TextEncoder().encode(f.name), n = f.blob.size;
    parts.push(rec(30, [[0, 0x04034b50, 4], [4, 20, 2], [12, 0x21, 2], [14, f.crc, 4], [18, n, 4], [22, n, 4], [26, name.length, 2]]), name, f.blob);
    dir.push(rec(46, [[0, 0x02014b50, 4], [4, 20, 2], [6, 20, 2], [14, 0x21, 2], [16, f.crc, 4], [20, n, 4], [24, n, 4], [28, name.length, 2], [42, off, 4]]), name);
    off += 30 + name.length + n; len += 46 + name.length;
  }
  if (off + len > 0xfffffff0) throw new Sorry("big");
  dir.push(rec(22, [[0, 0x06054b50, 4], [8, files.length, 2], [10, files.length, 2], [12, len, 4], [16, off, 4]]));
  return new Blob([...parts, ...dir], { type: mime });
}

/** The file a comic reader looks into: the one the comic came with (its count and page list no longer fit), or a short one. */
export function comicInfo(old, count, rtl) {
  const manga = `<Manga>${rtl ? "YesAndRightToLeft" : /<Manga>\s*Yes\s*<\/Manga>/i.test(old || "") ? "Yes" : "No"}</Manga>`;
  if (old && /<\/ComicInfo>\s*$/.test(old) && !/<!DOCTYPE/i.test(old)) {
    const from = old.search(/\s{0,40}<Pages>/), to = old.lastIndexOf("</Pages>"), s = (from >= 0 && to > from ? old.slice(0, from) + old.slice(to + 8) : old).replace(/\s{0,40}<Pages\s{0,40}\/>|\s{0,40}<PageCount>[^<]*<\/PageCount>/g, "").replace(/\s{0,40}<Manga>[^<]*<\/Manga>/g, "");
    return s.replace(/<\/ComicInfo>\s*$/, `  <PageCount>${count}</PageCount>\n  ${manga}\n</ComicInfo>\n`);
  }
  return `<?xml version="1.0" encoding="utf-8"?>\n<ComicInfo xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xsi:noNamespaceSchemaLocation="ComicInfo.xsd">\n  <PageCount>${count}</PageCount>\n  ${manga}\n</ComicInfo>\n`;
}

// ---------------------------------------------------------------- writing a PDF
/** Can this picture go into a PDF as it is, not one dot changed? A JPG, and a PNG without see-through parts. */
export const pdfReady = (p) => (p.type === "jpg" && p.plain && p.whole && [1, 3, 4].includes(p.parts) && p.w > 0 && p.h > 0)
  || (p.type === "png" && p.whole && !p.lace && !p.clear && (p.colour === 0 || p.colour === 2 && p.depth === 8 || p.colour === 3 && p.list) && p.depth <= 8 && p.w > 0 && p.h > 0);
/** -> {head: the picture's lines for the PDF, data: its bytes} */
async function pdfPicture(p) {
  const base = `/Type /XObject /Subtype /Image /Width ${p.w} /Height ${p.h}`;
  if (p.type === "jpg") return { head: `${base} /ColorSpace /${{ 1: "DeviceGray", 3: "DeviceRGB", 4: "DeviceCMYK" }[p.parts]} /BitsPerComponent 8 /Filter /DCTDecode${p.parts === 4 && p.adobe ? " /Decode [1 0 1 0 1 0 1 0]" : ""}`, data: p.blob };
  const b = await u8(p.blob), v = view(b), idat = []; let plte = null;
  for (let i = 8; i + 12 <= b.length;) { const n = v.getUint32(i), k = latin(b, i + 4, i + 8), d = b.subarray(i + 8, i + 8 + n); if (k === "IDAT") idat.push(d); if (k === "PLTE") plte = d; if (k === "IEND") break; i += 12 + n; }
  const hex = plte ? [...plte].map((x) => x.toString(16).padStart(2, "0")).join("") : "", space = p.colour === 3 ? `[/Indexed /DeviceRGB ${plte.length / 3 - 1} <${hex}>]` : p.colour === 2 ? "/DeviceRGB" : "/DeviceGray";
  return { head: `${base} /ColorSpace ${space} /BitsPerComponent ${p.depth} /Filter /FlateDecode /DecodeParms << /Predictor 15 /Colors ${p.colour === 2 ? 3 : 1} /BitsPerComponent ${p.depth} /Columns ${p.w} >>`, data: new Blob(idat) };
}
/** pages = pictures that are pdfReady, one asked for after the other; a page of the usual width comes out as wide as A4. */
export async function pdfWrite(count, take, { rtl = false, widths = [], tell = () => {} } = {}) {
  const parts = [new Uint8Array([...new TextEncoder().encode("%PDF-1.7\n%"), 0xe2, 0xe3, 0xcf, 0xd3, 10])], at = []; let size = parts[0].length;
  const put = (...xs) => { for (const x of xs) { const y = typeof x === "string" ? new TextEncoder().encode(x) : x; parts.push(y); size += y.size ?? y.length; } };
  const object = (n, ...xs) => { at[n] = size; put(`${n} 0 obj\n`, ...xs, "\nendobj\n"); };
  const mid = [...widths].sort((a, b) => a - b)[widths.length >> 1] || 595, s0 = 595 / mid, kids = [];
  for (let i = 0; i < count; i++) {
    const p = await take(i), n = 3 + i * 3, side = (p.turn || 1) > 4, w = side ? p.h : p.w, h = side ? p.w : p.h, s = Math.min(s0, 14000 / Math.max(w, h)), f = (x) => String(+Math.max(x * s, 0).toFixed(3)), W = f(w), H = f(h);
    const m = { 1: [W, 0, 0, H, 0, 0], 2: ["-" + W, 0, 0, H, W, 0], 3: ["-" + W, 0, 0, "-" + H, W, H], 4: [W, 0, 0, "-" + H, 0, H], 5: [0, "-" + H, "-" + W, 0, W, H], 6: [0, "-" + H, W, 0, 0, H], 7: [0, H, W, 0, 0, 0], 8: [0, H, "-" + W, 0, W, 0] }[p.turn || 1];
    const pic = await pdfPicture(p), draw = `q\n${m.join(" ")} cm\n/P Do\nQ`;
    object(n, `<< ${pic.head} /Length ${pic.data.size} >>\nstream\n`, pic.data, "\nendstream");
    object(n + 1, `<< /Length ${draw.length} >>\nstream\n${draw}\nendstream`);
    object(n + 2, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${W} ${H}] /Resources << /XObject << /P ${n} 0 R >> >> /Contents ${n + 1} 0 R >>`);
    kids.push(`${n + 2} 0 R`); tell(i + 1);
  }
  object(2, `<< /Type /Pages /Kids [${kids.join(" ")}] /Count ${count} >>`);
  object(1, `<< /Type /Catalog /Pages 2 0 R${rtl ? " /ViewerPreferences << /Direction /R2L >>" : ""} >>`);
  const x = size; let table = `xref\n0 ${at.length}\n0000000000 65535 f \n`; for (let i = 1; i < at.length; i++) table += `${String(at[i]).padStart(10, "0")} 00000 n \n`;
  put(`${table}trailer\n<< /Size ${at.length} /Root 1 0 R >>\nstartxref\n${x}\n%%EOF\n`);
  return new Blob(parts, { type: "application/pdf" });
}

/** The JPGs that lie in a PDF just as they were put in: [{id, from, to, w, h}], in the order of the file; id = the picture's number in the PDF, written as the PDF reader does. One that was replaced later in the file (a PDF that was changed) is not among them. */
export function jpgsIn(b) {
  const out = [], last = new Map(), name = (s) => { const n = s.slice(-27).match(/(?:^|\D)(\d+)\s+(\d+)\s*$/); return n && `${+n[1]}R${+n[2] || ""}`; }; let done = 0;
  const note = (to) => { for (let i = b.indexOf(0x6a, done); i >= 0 && i < to; i = b.indexOf(0x6a, i + 1)) if (b[i - 1] === 0x62 && b[i - 2] === 0x6f) { const id = name(latin(b, i - 29, i - 2)); if (id) last.set(id, i - 2); } };   // (where each number stands last; blanks or a new line may stand before "obj")
  for (let i = b.indexOf(0xff); i >= 0 && i < b.length - 20; i = b.indexOf(0xff, i + 1)) {
    if (b[i + 1] !== 0xd8 || b[i + 2] !== 0xff || (b[i - 1] !== 10 && b[i - 1] !== 13)) continue;
    if (!/stream\r?\n?$/.test(latin(b, i - 9, i))) continue;        // (a short look first)
    const before = latin(b, i - 1500, i), k = before.lastIndexOf("obj"), head = before.slice(k + 3);
    if (k < 0 || !/stream\r?\n?$/.test(head) || !/\/DCTDecode/.test(head) || /Flate|LZW|ASCII|\/(S?Mask|Decode)\b/.test(head)) continue;
    const len = +(head.match(/\/Length\s+(\d+)(?!\s+\d+\s+R)\b/) || [])[1]; let to = i + len;
    if (!len || !/^\s*endstream/.test(latin(b, to, to + 14))) { to = i; do { to = b.indexOf(0x65, to + 1); } while (to >= 0 && latin(b, to, to + 9) !== "endstream"); if (to < 0) break; }
    const p = lookAt(b.subarray(i, to)); if (p.plain && p.whole && p.turn === 1 && p.parts < 4) { note(i); done = to; out.push({ id: name(before.slice(0, k)), at: i - before.length + k, from: i, to, w: p.w, h: p.h }); }
    i = to;
  }
  note(b.length); return out.filter((x) => x.id && last.get(x.id) === x.at);
}
export const cleanName = (s) => s.replace(/\.(cbz|zip|cbr|rar|cb7|7z|pdf|jpe?g|jfif|png|webp|gif|avif|bmp|heic|heif|jxl|tiff?)$/i, "").replace(/[\u0000-\u001f\u007f\u200e\u200f\u202a-\u202e\u2066-\u2069<>:"/\\|?*\s]+/g, " ").replace(/^[\s.]+|[\s.]+$/g, "").slice(0, 80).trim();
/** One name for several files: "Volume 1 and 2", "Volume 1 to 5", else "Volume 1 and 3 more". */
export function joinName(names) {
  if (names.length < 2) return names[0] || "";
  const cut = names.map((n) => n.split(/(\d+)/)), a = cut[0], differ = a.map((x, i) => i).filter((i) => cut.some((c) => c[i] !== a[i])), at = differ[0];
  if (differ.length === 1 && at % 2 && cut.every((c, k) => c.length === a.length && +c[at] === +a[at] + k)) return a.map((x, i) => i === at ? x + (names.length === 2 ? " and " : " to ") + cut.at(-1)[at] : x).join("");
  return `${names[0].slice(0, 60).trim()} and ${names.length - 1} more`;
}
