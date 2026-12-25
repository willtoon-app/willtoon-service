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
