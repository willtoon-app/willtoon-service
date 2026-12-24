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
