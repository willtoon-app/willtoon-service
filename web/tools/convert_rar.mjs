// SPDX-License-Identifier: AGPL-3.0-only
// The free tool "Convert comic files": the helper that opens a CBR or CB7 (RAR, 7z), off the page's thread and only for such a
// file (web/tools/convert.js starts it, stops it after the file and when it stays silent too long). The reading itself is
// libarchive's (web/tools/arc/, unchanged from the npm package libarchive-wasm). What comes out is counted block by block: the
// sizes written in the file are not believed. The names only put the pages in order.
"use strict";
importScripts("/tools/arc/libarchive.js");

const LOCKED = /encrypt|passphrase|password/i, BLOCK = 1 << 20;
// {file, most: {pages, entries, one, all}} -> {page, path, bytes} for each picture and each comic packed in it, {other: path}, {info: bytes}; then {end: true} or {why}
onmessage = async ({ data: { file, most } }) => {
  const say = (m, move) => postMessage(m, move || []), stop = (why) => { say({ why }); close(); };
  let seen = 0, pages = 0, all = 0;
  try {
    const m = await self.libarchive({ locateFile: (n) => "/tools/arc/" + n, print() {}, printErr() {} });
    const f = (n, back, ...of) => m.cwrap("archive_" + n, back, of), why = f("error_string", "string", "number"), next = f("read_next_entry", "number", "number");
    const nameOf = f("entry_pathname_utf8", "string", "number"), typeOf = f("entry_filetype", "number", "number"), lockedOf = f("entry_is_encrypted", "number", "number");
    const read = f("read_data", "number", "number", "number", "number"), skip = f("read_data_skip", "number", "number");
    const text = async (from, to) => new TextDecoder("latin1").decode(await file.slice(from, to).arrayBuffer());
    const size = file.size + ((await text(0, 4)) === "Rar!" && (await text(-20000)).includes("PK\x05\x06") ? 40000 : 0);   // (a ZIP that lies last in a RAR would be taken for the file itself: empty room after it prevents that)
    const at = m._malloc(size), room = m._malloc(BLOCK); if (!at || !room) return stop("big"); m.HEAPU8.fill(0, at + file.size, at + size);
    for (let i = 0; i < file.size; i += 8 * BLOCK) m.HEAPU8.set(new Uint8Array(await file.slice(i, i + 8 * BLOCK).arrayBuffer()), at + i);
    const a = f("read_new_memory", "number", "number", "number", "string")(at, size, null); if (!a) return stop("broken");
    const { isPage, isComic } = await import("/tools/convert_core.mjs");
    for (let e; (e = next(a)) !== 0;) {
      if (++seen > most.entries) return stop("many");
      const path = nameOf(e) || "page " + seen, info = /^([^\\/]*[\\/])?ComicInfo\.xml$/i.test(path), comic = isComic(path), plain = !typeOf(e) || typeOf(e) === 0o100000;   // (no folder, no link)
      if (!plain || !(info || comic || isPage(path))) { if (plain) say({ other: path }); skip(a); continue; }
      if (lockedOf(e)) return stop("locked");
      if (!info && ++pages > most.pages) return stop("many");
      const parts = []; let n = 0, got = 0;
      while ((got = read(a, room, BLOCK)) > 0) { n += got; all += got; if (n > (comic ? most.comic : most.one) || all > most.all) return stop("big"); parts.push(m.HEAPU8.slice(room, room + got)); }
      if (got < 0 && LOCKED.test(why(a) || "")) return stop("locked");
      const bytes = new Uint8Array(n); let o = 0; for (const p of parts) { bytes.set(p, o); o += p.length; }
      say(info ? { info: bytes } : { page: true, path, bytes, broken: got < 0 }, [bytes.buffer]);
    }
    const w = why(a) || "";
    if (LOCKED.test(w)) return stop("locked");
    say({ end: true, broken: !!w && !pages, cut: !!w && pages > 0 }); close();
  } catch (e) { stop(/memory|allocat/i.test(String(e && e.message)) ? "big" : /fetch|network|import|load/i.test(String(e && e.message)) ? "net" : "broken"); }
};
