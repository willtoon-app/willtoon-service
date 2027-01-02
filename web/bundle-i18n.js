// /static/i18n.js
// SPDX-License-Identifier: AGPL-3.0-only
// Comic translation app: the page's own words in English, Japanese and Korean. Loaded before app.js (no build step).
// Static texts in index.html carry data-i18n (text), data-i18n-html (our own text with <b> <i> <br> <code> <small> <span>),
// data-i18n-title, data-i18n-placeholder and data-i18n-aria; texts built by app.js / projects.js call t(key, vars).
// The English text also stays in index.html, so the static page still reads in English if this file does not load.
// Fixed words (one per concept, Japanese / Korean): speech bubble 吹き出し / 말풍선, caption キャプション / 캡션, sound effect
// 効果音 / 효과음, lettering 写植 / 식자, project プロジェクト / 프로젝트, line (of the lines list) セリフ / 대사, reading the text (OCR)
// 読み取り / 인식, ⏳ Now 進行状況 / 진행 상황, the line (queue) 順番待ち / 대기열, reader mode 読書モード / 읽기 모드,
// 📜 strip 縦スクロール / 세로 스크롤, graphics card GPU / 그래픽카드. Japanese in です・ます, Korean in 해요체.
"use strict";
const I18N_KEY = "transapp_ui_lang";
const I18N = {
  en: {
    "brand": "Willtoon",
    "doc.title": "Willtoon · Privacy-first comic & manhwa & manga translator, free monthly credits",
    "top.uiLang": "Language of this page",
    "top.settings": "Settings",
    "top.settingsTitle": "Defaults per language: font, letter size, direction, reading direction",
    "top.agent": "My AI Agent",
    "top.agentOn": "Connected",
    "top.agentOff": "Not connected",
    "llm.chipTitle": "The translator model is loaded when a project needs it and rests after a while without work",
    "llm.loading": "Translator: loading…",
    "llm.working": "Translator: working",
    "llm.loaded": "Translator: loaded",
    "llm.resting": "Translator: resting",
    "llm.stop": "Free memory",
    "llm.stopTitle": "Stop the translator model now and free its graphics memory (it starts again by itself when needed)",
    "lang.ja": "Japanese",
    "lang.ko": "Korean",
    "lang.en": "English",
    "lang.es": "Spanish",
    "lang.pt": "Portuguese",
    "lang.de": "German",
    "lang.ru": "Russian",
    "lang.zh-hans": "Chinese (Simplified)",
    "lang.zh-hant": "Chinese (Traditional)",
    "lang.fr": "French",
    "lang.id": "Indonesian",
    "lang.it": "Italian",
    "lang.pl": "Polish",
    "lang.uk": "Ukrainian",
    "lang.vi": "Vietnamese",
    "time.s": "{s} s",
    "time.ms": "{m} min {s} s",
    "time.hm": "{h} h {m} min",
    "took.download": "Download {t}",
    "took.read": "Reading {t}",
    "took.erase": "Erasing {t}",
    "took.translate": "Translating and lettering {t}",
    "took.letter": "Lettering {t}",
    "auth.prompt": "This server asks for its access key:",

    "form.h2": "Translate a comic project",
    "form.missing": "Translating is not available right now: this server is not set up yet.",
    "form.missingMore": "For the administrator",
    "form.missingAdmin": "The reading / erasing models or the translator model are not installed (see <code>README.md</code>: <code>models/</code> and the <code>[llm]</code> part of <code>config.toml</code>).",
    "form.from": "From",
    "form.into": "Into",
    "form.drop": "Drop page pictures / a .zip, .cbz, .rar, .cbr, .7z, .cb7, .epub, .pdf, .tif, .tiff, .psd or .psb here (click or Enter to choose)",
    "form.dropTouch": "Choose pictures or a comic file",
    "form.dropMore": "Add more pages",
    "form.perProject": "Up to {n} pages per project.",
    "form.clear": "Clear",
    "form.linksLabel": '…or a link to the project <small class="hint">(one per line)</small>',
    "form.urlsPh": "https://… a picture link, or a .zip / .cbz / .rar / .cbr / .7z / .cb7 / .epub / .pdf / .tif / .tiff / .psd / .psb link",
    "form.titleLabel": 'Name <small class="hint">(optional, for the list and the download)</small>',
    "form.titlePh": "e.g. Episode 1",
    "form.font": "Lettering",
    "form.more": "More for this project",
    "form.size": "Letter size of the project",
    "form.size100": "100 % (the original lettering's size)",
    "form.direction": "Direction of the lettering",
    "form.strip": "Page layout",
    "form.stripFixed": "This cannot be changed later.",
    "strip.auto": "Automatic (from the pictures' shape)",
    "strip.yes": "Vertical scroll (webtoon)",
    "strip.no": "Separate pages",
    "form.order": "Reading direction",
    "form.fixedLater": "The languages and the order of the balloons cannot be changed later. To change them, add the pages again as a new project.",
    "dir.rtl": "Right to left (manga)",
    "dir.ltr": "Left to right",
    "form.caps": "ALL CAPS lettering (comic style)",
    "form.honorifics": "Honorifics (-san, 씨, 선배 …)",
    "hon.drop": "Turn into the natural forms of the language",
    "hon.keep": "Keep (-san, -kun, oppa …)",
    "form.model": "Translator model",
    "form.modelDefault": "{label} (default)",
    "form.picture": "Show the translator each page picture",
    "form.sfx": "Also translate sound effects",
    "form.skipPlain": "Leave blank and text-only pages out of the reading",
    "form.skipPlainHint": "Such pages stay as they came, untranslated.",
    "form.finder": "Find text outside balloons too (signs, clothes, sound effects)",
    "form.finderHint": "Slower: a second model looks at every page.",
    "form.artText": "Text on the artwork",
    "form.artTextAll": "Translate everything",
    "form.artTextNarration": "Speech bubbles and narration only",
    "form.artTextAllHint": "Signs, clothes and screens drawn in the art are translated and lettered to match.",
    "form.artTextNarrationHint": "Text in the art and sound effects stay as drawn; you can translate one in the lines list.",
    "form.sfxNarration": "With “Speech bubbles and narration only”, sound effects always stay as drawn.",
    "form.finderMissing": "This machine does not have the text finder's model files, so the pages are read the usual way.",
    "looks.doc": "This project does not look like a comic: most of its pages are plain text. It is translated all the same.",
    "looks.docOn": "Blank and text-only pages are left out and kept as they came.",
    "looks.docOff": "To leave such pages out, add the project again with “Leave blank and text-only pages out of the reading” on, under “More for this project”.",
    "looks.left": "Pages left out:",
    "looks.pageKind": "page {n} ({kind})",
    "looks.mark": "Left out ({kind}): kept as it came, not translated.",
    "looks.markAny": "Left out: kept as it came, not translated.",
    "looks.kind.blank": "blank page",
    "looks.kind.text": "text page",
    "looks.anyway": "Translate it anyway",
    "looks.anywayTitle": "Read, erase, translate and letter this page like the others",
    "looks.anywayWait": "Possible once the project has stopped or finished",
    "pgact.hide": "Hide this page",
    "pgact.hideTitle": "Leave this page out of the reader, the .cbz and every export; its files stay in the project, and Show again brings it back",
    "pgact.delete": "Delete this page for good",
    "pgact.deleteTitle": "Delete this page; you can't get it back",
    "pgact.confirmDelete": "Delete {page}? You can't get it back.",
    "pgact.hidden": "Hidden pages ({n}):",
    "pgact.show": "Show again",
    "pgact.showTitle": "Put {page} back into the reader, the .cbz and the exports",
    "pgact.didHide": "Hidden: {page}. It is out of the reader and the downloads; Show again brings it back.",
    "pgact.didShow": "Shown again: {page}.",
    "pgact.didDelete": "Deleted for good: {page}.",
    "pgact.lastPage": "A project keeps at least one page: delete the project instead.",
    "pgact.fail": "Could not change the page: {msg}",
    "form.go": "Translate",
    "form.goPair": "Translate {src} → {dst}",
    "form.uploading": "Uploading {pct} %",
    "form.checking": "Checking the files…",
    "form.ocrNote": "{lang} pages are read by the translator model itself for now (slower; a dedicated reader for {lang} is not installed).",
    "dirOpt.auto": "Automatic (vertical; flat boxes horizontal)",
    "dirOpt.autoLines": "Automatic (horizontal; vertical where lines do not fit)",
    "dirOpt.vertical": "Always vertical",
    "dirOpt.verticalLong": "Always vertical (columns, right to left)",
    "dirOpt.horizontal": "Always horizontal",
    "files.one": "{n} file: {names}",
    "files.many": "{n} files: {names}",
    // notes of the lettering fonts (the family name is not translated); the server's own label for any other font
    "font.round": "rounded, comic-like",
    "font.gothic": "plain",
    "font.square": "square, bold",
    "font.myeongjo": "serif",
    "font.soft": "thin, soft: whispers, thoughts",
    "font.heavy": "very bold: shouts",
    "font.serif_heavy": "heavy serif: dramatic captions",
    "font.hand": "handwriting: notes, asides",
    "font.hand_bold": "handwriting, bold",
    "font.ja_antique": "the manga dialogue face",
    "font.ja_gothic": "gothic, the usual manga look",
    "font.ja_heavy": "very bold: shouts",
    "font.ja_mincho": "mincho: narration, thoughts",
    "font.ja_mincho_heavy": "heavy mincho: dramatic captions",
    "font.ja_ipa_gothic": "thin, plain",
    "font.ja_ipa_mincho": "thin serif: whispers",
    "font.ja_shout": "fat: shouts, titles",
    "font.ja_sfx": "rough brush: sound effects",
    "font.en_comic": "comic hand",
    "font.en_comic_italic": "thoughts, emphasis",
    "font.en_comic_light": "thin: whispers",
    "font.en_comic_light_italic": "thin: whispered thoughts",
    "font.en_shout": "loud: shouts, sound effects",
    "font.en_round": "round",
    "font.en_sans": "plain",
    "font.en_condensed": "narrow: long lines",
    "font.en_heavy": "very bold: shouts",
    "font.en_serif": "serif: captions",
    "font.gothic_shipped": "plain; every syllable",
    "font.soft_shipped": "thin; every syllable",
    "font.ru_comic": "comic hand",
    "font.ru_comic_italic": "thoughts, emphasis",
    "font.ru_comic_light": "thin: whispers",
    "font.ru_comic_light_italic": "thin: whispered thoughts",
    "font.ru_shout": "fat: shouts",
    "font.zhs_round": "round dialogue face",
    "font.zh_comic": "marker-pen comic hand",
    "font.zhs_brush": "brush: sound effects",
    "font.zhs_gothic": "gothic",
    "font.zhs_heavy": "very bold: shouts",
    "font.zhs_song": "song: narration, thoughts",
    "font.zhs_song_heavy": "heavy song: dramatic captions",
    "font.zht_round": "round dialogue face",
    "font.zht_gothic": "gothic",
    "font.zht_heavy": "very bold: shouts",
    "font.zht_song": "song: narration, thoughts",
    "font.zht_song_heavy": "heavy song: dramatic captions",
    "font.vi_comic": "round, every Vietnamese mark",
    "font.vi_comic_light": "thin: whispers, every mark",
    "font.vi_shout": "loud: shouts, sound effects; every mark",

    "list.h2": "Projects",
    "list.empty": "No projects yet.",
    "list.locked": "Project {id}",
    "list.lockedTitle": "This project's name can't be read. You can give it a new one.",
    "shell.library": "Library",
    "shell.new": "New project",
    "shell.now": "Now",
    "shell.navAria": "Parts of the page",
    "list.all": "All projects",
    "list.dragStar": "Drag, or Alt + ← / → on the focused cover, to change the order of the starred ones",
    "list.drag": "Drag, or Alt + ← / → on the focused cover, to move this project to another place in the list",
    "list.moved": "{name}: place {i} of {n}",
    "list.open": "Open {name}",
    "list.pages": "{done}/{n} pages",
    "list.pages.one": "{done}/{n} page",
    "fav.starred": "Starred",
    "fav.drag": "drag to change the order",
    "fav.showTitle": "Click to show the starred ones",
    "fav.foldTitle": "Click to fold the starred ones",
    "fav.onTitle": "Starred: also shown in the Starred group at the top. Click to remove the star",
    "fav.offTitle": "Star it: it is also shown in the Starred group at the top (newest star first) and stays in its usual place",
    "state.queued": "Waiting in line",
    "state.downloading": "Downloading",
    "state.waiting": "Waiting for the graphics card",
    "state.reading": "Reading the text",
    "state.translating": "Translating",
    "state.erasing": "Erasing the original lettering",
    "state.lettering": "Lettering",
    "state.done": "Done",
    "state.failed": "Failed",
    "state.stopped": "Stopped",

    "now.title": "Now",
    "now.page": "page {n}",
    "now.pageNamed": "page “{name}”",
    "now.redoMany": "Re-translate: {n} pages ({list} …)",
    "now.redoFew": "Re-translate: {list}",
    "now.rereadMany": "Re-read: {n} pages ({list} …)",
    "now.rereadFew": "Re-read: {list}",
    "now.linesMany": "Re-translate lines: {n} pages ({list} …)",
    "now.linesFew": "Re-translate lines: {list}",
    "hist.undo": "Undo",
    "hist.redo": "Redo",
    "hist.undoTitle": "Undo the newest change of this page ({keys})",
    "hist.redoTitle": "Redo the change undone last ({keys})",
    "hist.noUndo": "Nothing to undo on this page",
    "hist.noRedo": "Nothing to redo on this page",
    "hist.listTitle": "History of this page: every change, who made it and when",
    "hist.head": "History of this page",
    "hist.close": "Close the history",
    "hist.loading": "Loading…",
    "hist.loadFail": "The history could not be loaded. Try again in a moment.",
    "hist.empty": "No change since the first translation.",
    "hist.base": "First translation",
    "hist.undoneTag": "undone",
    "hist.who.user": "You",
    "hist.who.agent": "Agent",
    "hist.who.model": "Gemma",
    "hist.what.edit": "lines edited",
    "hist.what.edit1": "1 line edited",
    "hist.what.editN": "{n} lines edited",
    "hist.what.frames": "text boxes changed",
    "hist.what.line": "lines re-translated",
    "hist.what.line1": "1 line re-translated",
    "hist.what.lineN": "{n} lines re-translated",
    "hist.what.retranslate": "page re-translated",
    "hist.what.reread": "page re-read",
    "hist.what.draw": "drawing saved",
    "hist.what.draw1": "drawing saved (1 stroke)",
    "hist.what.drawN": "drawing saved ({n} strokes)",
    "hist.what.draw_clear": "drawing removed",
    "hist.what.hide": "page hidden",
    "hist.what.show": "page shown again",
    "hist.what.replace": "find and replace",
    "hist.what.replace1": "find and replace: 1 line",
    "hist.what.replaceN": "find and replace: {n} lines",
    "hist.what.names": "proper noun change",
    "hist.what.names1": "proper noun change: 1 line",
    "hist.what.namesN": "proper noun change: {n} lines",
    "hist.what.letter": "lettering changed",
    "hist.what.letter1": "lettering changed: 1 line",
    "hist.what.letterN": "lettering changed: {n} lines",
    "hist.what.other": "a change",
    "hist.lock.running": "the project is being worked on right now",
    "hist.lock.waiting": "this page waits for the translator model (see Now)",
    "hist.lock.no_base": "this page is not lettered yet",
    "hist.lock.other": "this page is locked right now",
    "hist.lock.project": "not every page of this project is lettered yet (Continue letters the rest)",
    "hist.drawWait": "The drawing is not saved yet: the project is being worked on (an undo or redo of the lines may be on its way). Save again once it is done.",
    "hist.stampFail": "The drawing is not saved: the page's history could not be read. Try again.",
    "hist.lockedTitle": "Undo and redo are off: {why}.",
    "hist.undone": "Undone: {who}, {what}",
    "hist.redone": "Redone: {who}, {what}",
    "hist.undoneShort": "Undone.",
    "hist.cancelled": "Called off: the page is as it was before.",
    "hist.cancelTitle": "Undo takes back the translator model's work on this page: what it finished as a step (Redo brings it back), what it did not finish is called off",
    "hist.redoneShort": "Redone.",
    "hist.queued": "The page waits in Now to be finished.",
    "hist.dirtyAsk": "Your unsaved edits on this page (lines, frames or drawing) are lost when the page steps back or forward. Go on?",
    "code.history_locked": "Undo and redo are off while the project is being worked on or this page waits for the translator model.",
    "code.no_undo": "There is nothing to undo on this page.",
    "code.no_redo": "There is nothing to redo on this page.",
    "now.running": "1 running",
    "now.waiting": "{n} waiting",
    "now.lettered": "{done}/{n} pages lettered",
    "now.lettered.one": "{done}/{n} page lettered",
    "now.inLine": "#{i} in line",
    "now.inLineNext": "#{i} in line (next)",
    "now.finIn": "{state} in {took}",
    "now.ago": "{took} ago",
    "now.stopTitle": "Stop this project (finished pages stay; Continue goes on later)",
    "now.outTitle": "Take this project out of the line (Continue puts it back)",
    "now.idle": "Idle: nothing is being translated or waiting.",
    "now.waitSec": "Waiting",
    "now.finSec": "Recently ended",
    "now.more": "More",
    "now.less": "Less",
    "now.foldTitle": "Show or hide the waiting and recently ended projects",

    "view.empty": "Choose the languages, drop pages, then press Translate.",
    "view.noServer": "The server does not answer: {msg}",
    "view.titleDbl": "Double-click to change the name",
    "view.titleAria": "Project name",
    "view.rename": "Rename",
    "view.renameTitle": "Change this project's name (Enter saves, Esc cancels)",
    "view.sourceTitle": "Show or hide where this project came from",
    "view.linksPh": "https://… (several links: put a space between them; empty = no link)",
    "view.linksAria": "Source links",
    "view.linksEditTitle": "Add, change or remove this project's source link (Enter saves, Esc cancels)",
    "view.edit": "Edit",
    "view.stop": "Stop",
    "view.resume": "Continue",
    "view.resumeTitle": "Continue where it stopped (finished pages are kept)",
    "view.download": "Download .cbz",
    "view.downloadTitle": "All translated pages as one .cbz file (a zip of PNG pages; comic readers open it)",
    "view.downloadZip": "Pages as pictures (.zip)",
    "view.downloadPdf": "Pages as one PDF (.pdf)",
    "view.downloadPdfTitle": "The same translated pages as one PDF file (lossless; opens right to left for a manga project)",
    "cloud.pdfFail": "Could not make the PDF: {msg}",
    "cloud.pdfPageBig": "page {page} is {w} × {h} px: more than {mp} megapixels, too large for a PDF download",
    "view.downloadZipTitle": "All translated pages as PNG pictures in one .zip file (the same pages as the .cbz)",
    "view.deleteTitle": "Delete this project",
    "nav.leftNext": "Next",
    "nav.leftPrev": "Previous",
    "nav.rightPrev": "Previous",
    "nav.rightNext": "Next",
    "view.dirTitle": "Page turning of this project (also in the reader; D key there). Right to left = like a printed Japanese manga book: the left button and the ← key go to the next page. Left to right = the right button and → go to the next page. This changes only the page turning: the order of the balloons (and of the lines below) was set by Reading direction when the project was added; add the project again to change that.",
    "view.side": "Side by side",
    "view.tr": "Translated",
    "view.src": "Original",
    "view.boxes": "Text boxes",
    "view.boxesTitle": "Show the numbered boxes of the text the reader found (point at a line below to light it up)",
    "view.read": "Reader mode",
    "view.save": "Download",
    "view.readTitle": "Read the project page by page in a full-window reader (Alt + R; Esc closes it)",
    "view.total": "total {t}",
    "view.noPages": "No pages yet.",
    "view.noPagesDl": "No pages yet (still downloading).",
    "view.altSrc": "original page",
    "view.altTr": "translated page",
    "view.capOrig": "{lang} (original)",
    "view.notYet": "This page is not lettered yet…",
    "view.notLettered": "Not lettered (the job stopped before this page).",
    "view.afterOk": "This page is translated after your OK.",
    "view.failedPage": "This page could not be done: see the error above.",
    "src.toggle": "Source · {sum} {arrow}",
    "src.nLinks": "{hosts} ({n} links)",
    "src.upOne": "{n} file uploaded",
    "src.upMany": "{n} files uploaded",
    "src.none": "no link saved",
    "src.noneLong": "No link saved for this project.",
    "src.open": "Open in a new tab",
    "src.copy": "Copy this",
    "src.copyTitle": "Copy this link",
    "src.edit": "Edit links",
    "src.add": "＋ Add link",
    "src.link": "link",

    "edit.apply": "Apply",
    "edit.applyTitle": "Letter the page again with my lines",
    "edit.lettering": "Lettering…",
    "edit.retranslate": "Re-translate page",
    "edit.retranslateTitle": "Ask the translator model again for this page",
    "edit.reread": "Re-read page",
    "edit.rereadTitle": "Find and read this page's text again, then translate, erase and letter it",
    "rp.tr.title": "Re-translate pages",
    "rp.rd.title": "Re-read pages",
    "rp.tr.warn": "Your edited lines on these pages are replaced.",
    "rp.rd.warn": "The text on these pages is found, translated and lettered again. Your edited lines are replaced. The text boxes you set by hand on these pages are lost.",
    "rp.tr.go": "Re-translate {n} pages",
    "rp.tr.go.one": "Re-translate {n} page",
    "rp.rd.go": "Re-read {n} pages",
    "rp.rd.go.one": "Re-read {n} page",
    // 🈯 the question on the page language (web/lang_ask.js)
    "langq.ask": "The text on these pages looks like {found}. You chose {chosen}.",
    "langq.change": "Change to {found} and continue",
    "langq.keep": "Keep {chosen}",
    "langq.waits": "Waiting for your answer",
    // 🖌 the second round on your own PC (web/signs_later.js)
    "prog.read": "You can start reading",
    "prog.signs": "Signs and sound effects are still being improved.",
    "unit.noText": "No text found on this page.",
    "unit.notRead": "Not read yet.",
    "unit.sfx": "Sound effect",
    "unit.bubble": "balloon",
    "unit.caption": "Caption",
    "unit.whySfx": "Sound effect (was off): untick to erase it and letter the translation",
    "unit.whyLow": "Unsure this is text (maybe a drawing): untick to erase it and letter the translation",
    "unit.whyKeep": "Leave this piece as it is on the original page (it is not erased)",
    "unit.whyArt": "Text on the art (this project translates speech bubbles and narration only): untick to erase it and letter the translation",
    "unit.artLeft": "🖼 kept as in the original",
    "unit.fontProject": "{font} (project's)",
    "unit.size": "Letter size",
    "unit.sizeLess": "5 % smaller",
    "unit.sizeMore": "5 % bigger",
    "unit.sizeReset": "Back to 100 % (the automatic size)",
    "unit.unsure": "Unsure",
    "unit.unsureTitle": "Found outside a balloon with low confidence",
    "unit.tooLong": "Too long",
    "unit.tooLongTitle": "Even the smallest letters did not fit; shorten the line",
    "unit.pending": "Re-translating",
    "unit.pendingTitle": "Waiting in Now to be re-translated (the line below is the old one until then)",
    "unit.keep": "keep original",
    "unit.nothing": "(nothing read)",
    "unit.nothingShort": "(nothing)",
    "unit.readHad": "The reader had read: {text}",
    "unit.corrected": "Corrected",
    "unit.srcEditTitle": "Correct the {src} when the reader got it wrong. On Apply the {dst} line is translated again from your correction (unless you also change the {dst} yourself).",
    "unit.srcPh": "The {src} as written on the page",
    "unit.srcEdit": "Correct the source",
    "unit.sizeTitle": "Letter size of this line, 60 to 200 %. 100 % = the size that fits the bubble (the lettering picks it, the same for all dialogue of the project). Above 100 % = bigger, as far as it fits inside the balloon (using more of it), never smaller than at 100 %; a line that only just fits at 100 % stays as it is. Below 100 % always fits.",
    "unit.nowPx": "now {px} px",
    "unit.fontTitle": "Font of this line. The first entry = the project's Lettering (chosen when the project was added). The box above shows the style; Apply letters the page with it. A bolder or wider font takes more room, so a long line may come out a little smaller.",
    "unit.dirTitle": "Direction of this line: the project's choice, vertical (columns, right to left) or horizontal.",
    "unit.dirProject": "project's",
    "unit.dirProjectIs": "project's ({dir})",
    "unit.vertical": "vertical",
    "unit.horizontal": "horizontal",
    "unit.redo": "Re-translate this line",
    "unit.redoOn": "Re-translate (on Apply)",
    "unit.redoTitle": "Re-translate only this line with the translator model (the other lines of the page are kept and given as context). Marked on Apply; it waits in Now.",
    "unit.agentLook": "🤖 lettered by your AI agent",
    "unit.agentLookT": "Your AI agent lettered this line itself (its own size, font, angle and colours). Apply keeps it, unless you change the text or direction or tick “keep original”: then this app letters the line.",
    "unit.agentDrawnT": "Your AI agent lettered this line itself (its own size, font, angle and colours). Apply keeps it, unless you change the text, size, font or direction or tick “keep original”: then this app letters the line.",
    "unit.appLook": "Use this app's lettering",
    "unit.appLookOn": "This app's lettering (on Apply)",
    "unit.appLookTitle": "Letter this line with this app's lettering instead of your AI agent's (on Apply). On a page your agent letters, the line then counts as lettered, and your agent sees your choice.",
    "unit.modelLook": "🖌 planned by the translator model",
    "unit.modelLookT": "The translator model planned how this line on the artwork is lettered (its size, font, angle and colours), and this app checked that it reads well. Apply keeps it; a new text or direction, or “keep original”, gives the line back to this app's lettering.",
    "unit.appLookModelTitle": "Letter this line with this app's lettering instead of the translator model's plan (on Apply). The line is then not planned again.",

    "keys.head": "Reader keys",
    "keys.arrows": "turn the page in the project's reading direction: <b>Right to left</b> (manga) ← = next; Left to right and the strip → = next",
    "keys.updown": "↑ = previous page, ↓ = next page, in every project (in Fit to width and in the strip: scroll)",
    "keys.d": "page turning of this project: right to left ⇄ left to right (the balloon order stays as added)",
    "keys.s": "strip (all pages under each other, scroll) ⇄ one page at a time",
    "keys.space": "next / previous page (in Fit to width and in the strip: scroll)",
    "keys.pgdn": "next / previous page (in Fit to width and in the strip: scroll)",
    "keys.home": "first / last page",
    "keys.views": "Side by side · <span data-k-src>Original</span> · <span data-k-tr>Translated</span>",
    "keys.w": "page size: Fit to screen ⇄ Fit to width",
    "keys.f": "full screen on / off (the bars hide at once)",
    "keys.barsK": "bars",
    "keys.bars": "click the page to show them, click again to hide them at once; they also hide by themselves after 2–3 s; keys and mouse moves never bring them back",
    "keys.q": "this list",
    "keys.esc": "close the reader (in full screen: leave full screen first)",
    "keys.touchK": "touch",
    "keys.touch": "swipe left / right",
    "keys.close": "Click anywhere to close this list.",
    "mgr.viewTitle": "Keys 1 2 3",
    "mgr.dirTitle": "Page turning of this project (D key). Right to left = like a printed Japanese manga book: ← key, the left ‹ button and a swipe to the right turn to the next page. Left to right = → turns to the next page. Only the page turning changes; the balloon order was set when the project was added.",
    "mgr.stripTitle": "S key: Strip = all pages under each other, scroll down (scroll comics) · Pages = one page at a time",
    "mgr.pages": "Pages",
    "mgr.strip": "Strip",
    "mgr.fitTitle": "Page size (W key): the whole page on the screen, or the page as wide as the screen (scroll down to read it)",
    "mgr.whole": "Fit to screen",
    "mgr.width": "↔ Fit to width",
    "mgr.fullTitle": "F key",
    "mgr.full": "Full screen",
    "mgr.leaveFull": "Leave full screen",
    "mgr.keysTitle": "? key",
    "mgr.keys": "Keys",
    "mgr.close": "Close (Esc)",
    "mgr.prev": "Previous page",
    "mgr.next": "Next page",
    "mgr.prevKey": "Previous page ({key})",
    "mgr.nextKey": "Next page ({key})",
    "mgr.sliderTitle": "Drag to jump to a page",
    "mgr.pending": "Not lettered yet: showing the original page",
    "mgr.pendingRun": "Not lettered yet (still translating): showing the original page",
    "flash.rtl": "Right to left: ← = next page",
    "flash.ltr": "Left to right: → = next page",
    "flash.strip": "Strip: scroll down to read",
    "flash.pages": "Page by page",
    "flash.width": "↔ Fit to width (scroll down)",
    "flash.last": "Last page",
    "flash.first": "First page",

    "set.save": "Save",
    "set.close": "Close",
    "set.hint": "The usual choices for new projects. Each project can still differ (More for this project), and each line too (size, font and direction in the lines list).",
    // ⚙ Settings: the From → Into pair and the New projects card
    "set.newProjects": "New projects",
    "set.pairNote": "Each half is kept per language: the reading direction with the language of the pages, the lettering with the language you translate into.",
    "set.changed": "changed",
    "set.usualBack": "Back to the usual",
    "set.changedList": "Changed from the usual:",
    "set.into": "When I translate INTO {lang}",
    "set.from": "When I translate FROM {lang}",
    "set.font": "Lettering font",
    "set.size": "Letter size",
    "set.sizeUsual": "{pct} % (usual)",
    "set.direction": "Direction of the lettering (vertical / horizontal)",
    "set.horiz": "Lettered horizontally, left to right.",
    "set.honorifics": "Honorifics (-san, 씨 …)",
    "set.readDir": "Reading direction of the pages",
    "set.strip": "Very tall pages (scroll comics) open as a strip, read top to bottom.",
    "set.vert": "Text can be vertical; columns are read right to left.",

    "confirm.stop": "Stop “{title}”? Its finished pages stay; Continue goes on later.",
    "confirm.out": "Take “{title}” out of the line? Continue puts it back.",
    "confirm.leave": "Your edited lines on this page are not applied yet. Leave them?",
    "confirm.retranslate": "Re-translate this page with the translator model? Your edited lines on it are replaced.",
    "confirm.reread": "Read this page again from the start? It is translated and lettered again. Your changes on this page are lost, also the text boxes you set by hand.",
    "confirm.delete": "Delete this project with all its pages? You can't get it back.",
    "toast.orderFail": "Could not change the order: {msg}",
    "toast.orderSaveFail": "Could not save the order: {msg}",
    "toast.starFail": "Could not change the star: {msg}",
    "toast.setSaved": "Saved. New projects use these; projects already added keep theirs.",
    "toast.saveFail": "Could not save: {msg}",
    "toast.llmStopped": "The translator model was stopped; its graphics memory is free.",
    "toast.loadFail": "Could not load the projects: {msg}",
    "toast.badFiles": "Only pictures, .zip/.cbz, .rar/.cbr, .7z/.cb7, .epub, .pdf, .tif/.tiff and .psd/.psb files are used; the others were left out.",
    "toast.tooBig": "{name} is too big: {size} MB (at most {max} MB). It was left out.",
    "toast.netFail": "The server cannot be reached.",
    "toast.resumed": "Continuing. Watch it in Now.",
    "toast.noInput": "Drop some comic pages (or paste a link) first.",
    "toast.noFiles": "Add some comic pages first.",
    "toast.started": "Started. Each page shows up as soon as it is done.",
    "toast.startFail": "Could not start: {msg}",
    "toast.done": "“{title}” is done.",
    "toast.nameEmpty": "Give the project a name (or press Esc to keep the old one).",
    "name.left": "{n} left",
    "name.over": "{n} too many",
    "toast.renamed": "Renamed to “{title}”.",
    "toast.renameFail": "Could not rename: {msg}",
    "toast.badLink": "Not a web link: {url} (links start with https:// or http://; Esc keeps the old ones)",
    "toast.linkSaved": "Link saved.",
    "toast.linkRemoved": "Link removed.",
    "toast.linkFail": "Could not save the link: {msg}",
    "toast.srcEmpty": "A source line is empty. To leave a piece alone, tick “keep original” instead.",
    "toast.queuedOne": "{n} line will be re-translated (the others are kept); then the page is lettered. Watch it in Now.",
    "toast.queuedMany": "{n} lines will be re-translated (the others are kept); then the page is lettered. Watch it in Now.",
    "toast.applied": "Page lettered again with your lines.",
    "toast.looksDropped": "You changed lines your AI agent had lettered: this app letters them now.",
    "toast.applyFail": "Could not apply: {msg}",
    "toast.copied": "Link copied.",
    "toast.pressCopy": "Press Ctrl+C to copy the selected link.",
    "toast.saveDirFail": "Could not save the reading direction: {msg}",
    "toast.noPages": "No pages to read yet.",
    "toast.noFull": "Full screen is not allowed here; F11 does the same.",
    "redo.now": "{page} joined the line and is being worked on now. Its progress is in Now.",
    "redo.ahead": "{page} joined the line ({n} ahead of it). Its progress is in Now.",
    "redo.starts": "{page} joined the line and starts now. Its progress is in Now.",

    // texts the server writes (transapp/jobs.py, gpu.py, llm.py): looked up by srvText(); English = the server's own words
    "srv.restart": "continued after a restart",
    "srv.stopped": "stopped",
    "srv.withLlm": "with the translator model",
    "srv.rereading": "reading unsure text again with the translator model",
    "srv.linesAgain": "lines marked again",
    "srv.loadingModels": "loading layout + OCR models",
    "srv.reading": "reading",
    "srv.erasing": "erasing",
    "srv.lettering": "lettering",
    "srv.waiting": "waiting: {reason}",
    "srv.gpuOther": "another program is using the graphics card",
    "srv.gpuInUse": "the graphics card is in use",
    "srv.gpuInUseLlm": "the graphics card is in use (translator model)",
    "srv.gpuOtherLlm": "another program is using the graphics card; the translator model starts when it is done",
    "srv.gpuPicture": "a picture stage holds the graphics card; the translator model starts when it is done",
    "srv.linksOff": "links are switched off: add the pages as files",
    "srv.notNow": "this project is being worked on right now; ask again when it is done (or Stop it first)",
    "srv.notReady": "this project has no lettered page yet: letter a page, then export its layered PSDs",
    "srv.notNowEdit": "this project is being worked on right now; edit when it is done (or Stop it first)",
    "srv.pageWaits": "this page waits for its re-translate or re-read: continue the project, or undo to call it off",
    "srv.noPagesLink": "no comic pages found at that link. The site may only show its pages inside a protected reader; save the pages as pictures (or a zip) and drop them in instead.",
    "srv.needVlm": "these pages need the vlm reader, but the translator model takes no pictures (llm.vision = false): install an OCR engine for this language or use a vision model",
    "srv.giveInput": "give a link or some page pictures",
    "srv.noPictures": "no page pictures in those files (pictures, .zip / .cbz, .rar / .cbr, .7z / .cb7, .epub, .pdf, .tif / .tiff or .psd / .psb)",
    "srv.looksText": "These pages look like a text document, not a comic: the reading may find little to translate. You can go on anyway.",
    "srv.giveName": "give the project a name",
    "srv.nameLong": "a project name is at most {max} characters ({half} in Korean, Japanese or Chinese; a letter with its accents counts once)",
    "srv.stopFirst": "stop the project first",
    "srv.noPage": "no such page in this project",
    "srv.tooMany": "{n} pages is more than {max}; split the project",
    "srv.cutting": "cutting the strip into pages",
    "srv.stripTooMany": "the strip gives more than {max} pages; split the project",
    "srv.notLink": "not a web link: {url}",
    "srv.maxLinks": "at most {n} links",
    "srv.ram": "not enough free RAM to load the translator model ({free} GB free, needs {need} GB: gpu.min_free_ram_gb)",
    "srv.llmNotInstalled": "the translator model is not installed: set {keys} in config.toml",
    "srv.llmStoppedLoading": "the translator model stopped while loading: {tail}",
    "srv.llmSlow": "the translator model did not start within 4 minutes: {tail}",
    "srv.llmAnswered": "the translator model answered {code}: {detail}",
    "srv.llmUnreachable": "the translator model cannot be reached at {url}: {reason}",
    "srv.llmGone": "the translator model stopped in the middle of its answer; press Continue to go on",
    "srv.lineEmpty": "line {k}: the source text is empty (tick “keep original” to leave a piece alone)",
    "srv.noLine": "no line {k} on this page",
    "srv.lineBlank": "line {k}: the text is empty",
    "srv.lineLong": "line {k}: the text is longer than {max} characters",
    "srv.lineBroken": "line {k}: the text holds a broken character",
    "srv.unitsKeys": "units: only id, tr and was",
    "srv.unitsOnce": "units: each line once",
    "srv.unitsList": "units: a list of 1 to {max} lines",
    "srv.pagesOnce": "pages: each page once",
    "srv.pagesList": "pages: a list of at most {max} objects with page and units",
    "srv.whatKind": "what: replace or names",
    "srv.giveEdits": "give pages (the lines to change) or names (changes to the proper nouns)",
    "srv.onlyEdits": "send only what, pages and names",
    "srv.nameBad": "A proper noun is 1 to {max} letters on one line.",
    "srv.namesFull": "A project keeps at most {max} proper nouns of your own.",
    "srv.namesShape": "names: an object with set ({source: reading, null or \"\"}) and done ([source])",
    "srv.workerStopped": "Stopped while {step} (code {code}). Check that the page pictures are not damaged.",
    "step.detect": "finding the text",
    "step.inpaint": "erasing",
    "step.typeset": "lettering",
    "srv.badPicture": "a page picture cannot be opened",
    "srv.notPicture": "{name} is not a picture file",
    "srv.pdfPageBig": "{page} is too large for a PDF download: {w} × {h} px is more than {mp} megapixels",
    "srv.noPageExport": "there is no finished page to export yet",
    "srv.notZip": "{name} is not a zip file",
    "srv.pageTooBig": "{name} is too big: a page may have at most {mb} MB",
    "srv.pageMegapixels": "{name} has too many pixels: a page may have at most {mp} megapixels (cut a long strip into parts)",
    "srv.zipTooBig": "{name} is too big: its pages unpack to more than {mb} MB",
    "srv.notPdf": "{name} is not a readable PDF",
    "srv.notArchive": "{name} is not a readable archive",
    "srv.archiveLocked": "{name} is password-protected (it is not translated)",
    "srv.epubLocked": "this epub is protected (it is not translated; protection is never worked around)",
    "srv.epubText": "this epub is a text book, not a comic (it has no picture for every page)",
    "srv.archiveLink": "{name} holds a link, not a page picture",
    "srv.archiveNested": "{name} holds another archive, not a page picture",
    "srv.archivePath": "{name}: an entry names a path outside the project",
    "srv.noLibarchive": "RAR and 7z files cannot be read on this server (its libarchive reader is not available). Send the pictures as a .zip, or send them one by one",
    "srv.notEpub": "{name} is not an epub",
    "srv.epubBroken": "this epub is not readable ({what} is broken)",
    "srv.epubEntity": "this epub is not readable ({what} declares an entity)",
    "srv.epubDtd": "this epub is not readable ({what} declares a DTD with an internal subset)",
    "srv.archiveFilled": "{name} has too many entries: an archive may have at most {max}",
    "srv.archiveSameName": "{name} holds two entries with the same name ({entry})",
    "srv.archiveEmpty": "{name} holds no page pictures",
    "srv.archiveTooBig": "{name} is too big: an archive may have at most {mb} MB",
    "srv.noPsdTools": "{name}: a Photoshop file cannot be read on this server (it needs psd-tools); save the page as PNG, JPEG or TIFF",
    "srv.psdMode": "{name} is a Photoshop file in a colour mode this server cannot read; save it in RGB, CMYK or Grayscale",
    "srv.psdFlat": "{name} has no flattened picture inside (Photoshop: save it with Maximize Compatibility on, or save the page as PNG or TIFF)",
    "srv.psdDeep": "{name} has 32-bit samples; save it with 8 or 16 bits per channel",
    "srv.pdfLocked": "{name} is locked (a password or copy protection); save it without the protection first",
    "srv.decodeTooBig": "the pages were too large to decode on this server; send smaller pages",
    "srv.decodeSlow": "decoding the pages took longer than {s} seconds; send fewer or smaller files at once",
    "srv.decodeFailed": "the pages could not be decoded; send them as PNG or JPEG",
    "srv.decodeUnreadable": "{name} cannot be read here; re-pack it as .cbz",
    "srv.noPoppler": "PDF files cannot be read on this server (poppler-utils is missing)",
    "srv.tooBig": "a file is too big: at most {mb} MB per file",
    "srv.readFiles": "could not read the files: {msg}",
    "srv.findAgain": "finding text again",
    "srv.placeText": "placing the text that was found",
    "srv.page": "page {page}: {msg}",
    "srv.letterAgain": "lettering again: {msg}",
    "srv.memoryFull": "a page was too large for the graphics card's memory",
    "srv.cardFull": "the graphics card had too little free memory just now; close other programs that use it and try again, nothing is lost",
    "srv.failed": "the project failed",
    "srv.textTooLong": "its text is too long for the translator model even asked in four parts (about {tokens} tokens for one part, room for {limit} of the model's {ctx}): give the model a larger context (llm.ctx in config.toml) or cut the page in two, then continue the project",
    "srv.needPicture": "these pages need the translator model to read them, which sends it a picture of each text block, and this project does not allow page pictures: install the reader for this language (python tools/install.py) or turn on \"{name}\"",
    "srv.nameTwin": "this name is in the list already in another spelling (capitals or spaces): change that one",
    "srv.epubTooBig": "this epub is not readable ({what} is too big)",
    "srv.epubAllTooBig": "this epub is not readable (its XML files come to more than {mb} MB)",
    "srv.stripTooLarge": "the strip was too large to cut into pages; split the project or send it as pages",
    "srv.stripSlow": "cutting the strip into pages took longer than {s} seconds; split the project or send it as pages",
    "srv.stripFailed": "the strip could not be cut into pages; split the project or send it as pages",
    "srv.stripBroken": "an earlier cut of this strip was broken off; make the project again from its pictures",
    "srv.boxNoText": "this box has no text and this project's translator model takes no pictures: type what the box says",
    "srv.loading": "loading the models",
    "srv.shrinking": "making large pages smaller",
    "srv.linkHttp": "the link answered with an error ({code})",
    "srv.linkDown": "the link cannot be reached",
    "srv.linkOpen": "could not open the link",
    "srv.linkPrivate": "the link points to this computer or a private network",
    "srv.httpOnly": "only http and https links can be read",
    "srv.notFile": "this link is a web page, not a file: save its pages on your device and add them as files, or link straight to a .zip, .cbz, .pdf or picture",
    "srv.notLinkBare": "not a web link",
    "srv.linkTooMany": "the link gives more than {max} pages; split the project",
    // the cloud (web/cloud.js): sign-in, the account, direct uploads; the legal lines as in the legal draft §6.2
    "cloud.uploadNote": "Please add only pages you have the right to translate: no pirated scans. Your project is kept for 14 days. After that, it is deleted for good, with everything you uploaded.",
    "cloud.sizeLine": "Pages above {mp} megapixels are made smaller. The download has that size too.",
    "cloud.siH2": "Sign in to Willtoon",
    "si.sub": "No password needed: we e-mail you a sign-in link.",
    "si.new": "New here? Signing in with your e-mail creates your account.",
    "si.open": "Log in / Sign up",
    "si.list": "Log in to see your comics here.",
    "si.title": "Log in / Sign up to Willtoon",
    "si.perksH": "What you get",
    "si.p1": "<b>300 free credits every month.</b> One free allowance per person; no card needed.",
    "si.p2": "<b>Many languages and more to come</b>, lettered back into the same speech bubbles.",
    "si.p3": "<b>Private:</b> pages are encrypted in your browser before upload. After 14 days, your project and everything you uploaded are deleted for good.",
    "si.p4": "<span><b>Credit packs from $2.99</b>, valid 5 years. </span>Pages that fail are never charged.",
    "si.prices": "Prices and credits ›",
    "si.where": "Where your account is stored",
    "cloud.what1": "Drop comic pages and get the same pages back, lettered in your choice of many languages.",
    "cloud.what2": "Every line can be corrected, then the page is lettered again.",
    "cloud.what3": "Your project is kept for 14 days from the day you start it; after that, it is deleted for good, with everything you uploaded.",
    "cloud.age": "I am 14 or older.",
    "cloud.agree": "I agree to the <a href=\"legal/terms.html#s1-2\" target=\"_blank\" rel=\"noopener\">Terms</a> and the <a href=\"legal/terms.html#s3-2\" target=\"_blank\" rel=\"noopener\">Acceptable Use Policy</a>.",
    "cloud.dataNote": "Your account is stored by Supabase (data in Seoul, South Korea). The website, the API and your encrypted files run on Cloudflare (US and its data centres); pages are processed on Modal's GPUs in the US; sign-in e-mails are sent by Resend (from Tokyo). Details: Privacy Policy, section 5. With Hy4 Flash, the page pictures and their text also go to Fireworks.",
    "cloud.email": "E-mail",
    "cloud.emailPh": "you@example.com",
    "cloud.send": "Send me a sign-in link",
    "cloud.codePh": "6-digit code",
    "cloud.verify": "Sign in",
    "cloud.acctH2": "Account",
    "cloud.signOut": "Sign out",
    "cloud.terms": "Terms",
    "cloud.privacy": "Privacy",
    "cloud.source": "Source code",
    "cloud.refund": "Refunds",
    "cloud.pricing": "Pricing",
    "cloud.needBoxes": "Please tick both boxes first.",
    "cloud.needEmail": "Type your e-mail address first.",
    "cloud.sent": "A sign-in link and a 6-digit code went to {email}. Open the link, or type the code here.",
    "cloud.sendFail": "The e-mail could not be sent. Try again in a moment.",
    "cloud.codeFail": "Could not sign in. Try again, or send yourself a new link.",
    "cloud.codeBad": "The code is wrong or has run out. Check the code, or send yourself a new link.",
    "cloud.linkBad": "This sign-in link has run out. Send yourself a new link.",
    "cloud.linkElsewhere": "This sign-in link works only in the browser where you asked for it. Open it there, or type the 6-digit code from the e-mail in that window.",
    "cloud.sendLimit": "Too many sign-in e-mails in a short time. Wait a minute, then try again.",
    "cloud.with": "Sign in with {name}",
    "cloud.again": "Please sign in again.",
    "cloud.signedIn": "Signed in.",
    "cloud.chip": "{n} pages left",
    "cloud.chipOne": "{n} page left",
    "cloud.available": "Pages you can translate now: {n}",
    "cloud.free": "Free pages left this month: {n} of {max}",
    "cloud.credits": "Bought pages: {n}",
    "cloud.freeBack": "{max} free pages come back on {date}.",
    "cloud.perProject": "Up to {n} pages per project, {mb} MB per picture.",
    "cloud.buyH": "Buy pages",
    "cloud.pack": "{n} pages",
    "cloud.once": "One-time payment",
    "cloud.buyNote": "Credits (1 credit = 1 page) are added right after payment. Credits work only in this Service and can't be transferred or cashed. Payment is handled by our reseller, Polar (the merchant of record).",
    "cloud.buyTerms1": "Credits are valid for 5 years. Unused credits: full refund within 14 days of purchase (your right of withdrawal), 90 % within 120 days (buyers in Korea: within 5 years).",
    "cloud.buyTerms2": "Used credits are not refunded; failed pages are never charged.",
    "cloud.buyTermsLink": "Refund rules ›",
    "cloud.who": "Signed in as {email}",
    "cloud.noneLeft": "You have no pages left.",
    "cloud.fewLeft": "These are {n} pages and you have {left} left. Add fewer pages (at most {left}), or wait until your free pages are topped up.",
    "cloud.buyOr": "Buy pages below, or add fewer pages.",
    "cloud.buySoon": "Buying more pages is not open yet.",
    "cloud.payFail": "The payment window did not open: {msg}",
    "cloud.upFile": "{name}: {pct} % (file {i} of {n})",
    "cloud.upFail": "{name} could not be uploaded. Try again.",
    "cloud.upLeave": "Your project is still uploading. If you leave now, the upload stops. Leave anyway?",
    "cloud.zipping": "Packing page {i} of {n}…",
    "cloud.zipFail": "Could not make the file: {msg}",
    "cloud.zipNone": "This project has no finished page to download yet.",
    "cloud.zipBusy": "A download is already being packed: wait until it is done, then try again.",
    // ⬇ a project ended with lettered pages: download it now? (cloud.js keepShow; the date = its creation + GET /api/info
    // features.keep_days, in this browser's time zone; keep.soon / keep.cardSoon when no date can be given)
    "keep.h": "Your comic is ready.",
    "keep.until": "Kept until {date}, then deleted. Please finish your changes and download it before then.",
    "keep.soon": "Kept for a short time only, then deleted. Please download it now and finish your changes soon.",
    "keep.more": "You have {n} more finished projects. The list shows when each one will be deleted.",
    "keep.more.one": "You have {n} more finished project. The list shows when it will be deleted.",
    "keep.download": "Download now (.cbz)",
    "keep.later": "Later",
    "keep.read": "Read it",
    "keep.card": "Will be deleted on {date}",
    "keep.cardSoon": "Kept for a limited time",
    // the countdown to the deletion (cloud.js keepLeft), rounded down: days, then the red marks of the last 72 hours
    // (keep.badge3 … badge0, below), then keep.inNow; keep.card is its tooltip; keep.inHours / inMinutes: not shown now
    "keep.inDays": "Will be deleted in {n} days",
    "keep.inDays.one": "Will be deleted in {n} day",
    "keep.inHours": "Deleted in {n} hours",
    "keep.inHours.one": "Deleted in {n} hour",
    "keep.inMinutes": "Deleted in {n} minutes",
    "keep.inMinutes.one": "Deleted in {n} minute",
    "keep.inNow": "Being deleted",
    // the last 72 hours (cloud.js keepLeft, as the deletion notice's mail): red, by calendar days in the browser's zone; the
    // banner above the list while one shows
    "keep.badge3": "Will be deleted in 3 days",
    "keep.badge2": "Will be deleted in 2 days",
    "keep.badge1": "Will be deleted tomorrow",
    "keep.badge0": "Will be deleted today",
    "keep.banner": "Projects marked in red will be deleted within 3 days. Download what you want to keep.",
    "cloud.applying": "Your lines are being lettered; the page changes in a moment.",
    "cloud.noAnswer": "No answer came back, so it isn't clear yet whether this was done. Try again: the same request is never done or charged twice.",
    "cloud.didArrive": "Your last request did arrive after all. It is never done or charged twice.",
    "cloud.arrivedFirst": "Your request before this one did arrive after all. Look at the result first, then send this one.",
    // the cloud Worker's fixed sentences (deploy/worker/src)
    "srv.largerThan": "{name} is larger than {mb} MB",
    "srv.perPlan": "{n} pages is more than {max} per project on your plan; split the project",
    "srv.anotherRunning": "another project is being translated; start this one when it is done",
    "srv.manyRunning": "{n} projects are being translated; start this one when one of them is done",
    "srv.whoTranslated": "Page {page} is already translated by this app: mark its lines for your AI agent to redo, or re-translate the page.",
    "srv.finishOff": "“Finish the rest with this app” is switched off in this app's settings (config.toml).",
    "srv.styleOff": "The style note is switched off in this app's settings (config.toml).",
    "srv.manyRunning.one": "{n} project is being translated; start this one when it is done",
    "srv.tooQuick": "too many project starts in a short time; wait a minute and try again",
    "srv.waitUploads": "waiting for the uploads",
    "srv.starting": "starting",
    "srv.noStart": "the project did not start; press Continue to try again",
    "srv.uploadLate": "the upload did not finish in time; add the project again",
    "srv.noNews": "the project stopped; press Continue to go on",
    "srv.notNowCloud": "this project is being worked on right now; ask again when it is done",
    // page turning, a cut-off upload, how the text is read
    "turn.rtl": "Page turning: right to left",
    "turn.ltr": "Page turning: left to right",
    "state.upCut": "Upload not finished",
    "view.upCut": "The upload of this project did not finish: the page was closed, the connection was lost, or it took too long. Add the project again, and delete this one. On a slow connection, smaller files help.",
    "pf.save": "Save to continue later",
    "pf.saveTitle": "Save the whole project as one .willtoon file. Open it later on willtoon.com or on your own PC and continue where you stopped.",
    "pf.running": "Wait until the translation has finished, or stop it first",
    "pf.wait": "Wait until the translation has finished",
    "pf.saving": "Saving…",
    "pf.savingPct": "Saving… {pct} %",
    "pf.opening": "Opening {name}… {pct} %",
    "pf.checking": "Checking {name}…",
    "pf.opened": "Project opened",
    "pf.drop": "Drop page pictures / a .zip, .cbz, .rar, .cbr, .7z, .cb7, .epub, .pdf, .tif, .tiff, .psd or .psb here, or a .willtoon file to continue a saved project (click or Enter to choose)",
    "pf.banner": "Projects marked in red will be deleted within 3 days. To continue later, save the .willtoon file. Other downloads hold only the finished pages.",
    "pf.badKind": "{name} is not a Willtoon project file, or it is damaged.",
    "pf.badDamaged": "{name} was not opened: it is damaged or incomplete. Save the project again and open the new file.",
    "pf.badNewer": "{name} was not opened: it was saved by a newer version of Willtoon.",
    "pf.badOurs": "{name} was not opened: something went wrong on our side. Please try again.",
    "pf.badSlow": "{name} was not opened: it took too long. Please try again later, or open it on your own PC.",
    "pf.badChanged": "{name} was not opened: it changed in the meantime. Please try again.",
    "pf.badRead": "{name} was not opened: this browser cannot read it.",
    "pf.badToday": "{name} was not opened. You have already opened {max} project files today. You can open the next one from {when}.",
    "pf.openFail": "{name} was not opened: {msg}",
    "pf.saveFail": "The project was not saved: {msg}",
    "pf.noHistory": "Undo does not go back as far as before. Everything else is as you left it.",
    "pf.noFont": "The project's font is not available here: new lettering uses the standard font. Finished pages stay as they are.",
    "pf.noModel": "The project's translator is not available here: new translations use the standard one.",
    "view.noPagesPrep": "No pages yet (getting ready…).",
    "view.deleteBusy": "Delete: possible once this project is done",
    "view.noteParen": " ({note})",
    /* hosted */
    // the sealed cloud (web/keys.js, web/cloud.js; CONTRACT §5.2): the landing, the key, the release window, and every code in the page's words
    /* /hosted */
    "brand.slogan": "",
    "cloud.promise": "Your pages are encrypted in your browser before upload and stay encrypted in storage. Only our own job on Modal opens them, in memory, for the one task you started (the GPU job or, for light actions that letter no page, such as hide, show, delete, undo and redo, a small CPU task with the same key), and forgets them when it ends. The one exception is the Hy4 Flash translator, if you choose it: your page pictures and their text then go to Fireworks' API, which processes them only for us (its no-training and no-retention commitments: Fireworks' privacy policy). We keep no logs of your content and never train on it. All the code that touches your pages is public, and you can run the same app on your own PC if you prefer to trust no server.",
    "cloud.howCheck": "How to check this",
    "cloud.whatIs": "What is Willtoon?",
    "cloud.security": "Security",
    "cloud.sealFile": "{name}: getting ready {pct} % (file {i} of {n})",
    "cloud.fileFail": "A file could not be loaded ({status}). Please reload the page and try again.",
    "about.title": "Version of this page",
    "about.page": "This page: {build}",
    "about.gpu": "The translator (when you last opened a project): {build}",
    "about.gpuNone": "The translator's version shows here once you open a finished project.",
    "about.key": "Tasks are locked to the GPU job's key {kid}, pinned in this page's release (pipeline_keys.json).",
    "about.keyNone": "The service names no GPU job key that this page pins: no task can be sent. Reload the page.",
    "pw.h": "Open your comics on another device",
    "pw.notSignIn": "This isn't for signing in. It opens your comics on your other devices.",
    "pw.why": "At least 12 characters. We never see it. If you forget it, your comics open only in this browser, and only until its data is cleared.",
    "pw.setWhy": "Choose a password. Then type it on your other phone or computer.",
    "pw.setOnly": "Without a password, your comics open only in this browser, and only until its data is cleared.",
    "pw.codeOnly": "Without a password, your comics open on another device only with your key file.",
    "pw.setDone": "Type your password on your other phone or computer.",
    "pw.setBare": "Your older comics open only in this browser. Did you save a key file? Add it when you change the password, and they open on your other devices too.",
    "pw.typeWhy": "Type your password once. Then all your comics open in this browser, and the ones you make here open on your other devices.",
    "pw.choose": "Choose a password",
    "pw.change": "Change the password",
    "pw.type": "Type your password",
    "pw.chooseNew": "Choose a new password",
    "pw.l1": "New password",
    "pw.l2": "The same password again",
    "pw.save": "Save",
    "pw.short": "The password needs at least {n} characters.",
    "pw.differ": "The two passwords differ.",
    "pw.weak": "This password is easy to guess. Use several words that don't belong together.",
    "pw.saved": "Password saved. On your other device, sign in and type it there.",
    "pw.oldL": "Your password until now",
    "pw.oldLP": "Your password until now (or your passphrase)",
    "pw.skip": "Don't have it any more? Leave it empty. The comics you have here then still open only in this browser. New ones open with the new password.",
    "pw.skipOther": "Don't have it any more? Leave it empty. The new password then opens this browser's comics, but not the ones from your other browser.",
    "pw.shut": "You have comics that don't open here yet.",
    "pw.shutType": "Type your password to open your comics here.",
    "pw.shutStore": "This browser can't read what it saved, so your comics don't open. Reload the page, or open them with your password.",
    "pw.shutReload": "This browser can't read what it saved, so your comics don't open. Reload the page.",
    "pw.openHere": "Open them here",
    "pw.openH": "Open your comics here",
    "pw.typeL": "Type your password",
    "pw.typeLP": "Type your password (or your passphrase)",
    "pw.open": "Open",
    "pw.forgot": "Forgot it? In the browser where you made them, open Settings and choose a new one. If that browser's data was cleared, they can't be opened any more.",
    "pw.none": "In the browser where you made them, open Settings and choose a password. Then come back and press “Open them here” again.",
    "pw.there": "In the browser where you made them, open Settings. It says there how to open them here too.",
    "pw.cleared": "Made them in this browser and cleared its data since? Then they can't be opened any more.",
    "pw.bad": "This password does not open your comics. Check it and try again (capitals count).",
    "pw.boxBad": "Your comics could not be opened. Reload the page and try again.",
    "pw.opened": "All your comics open here now.",
    "pw.later": "Your other devices can't open the comics from this browser yet. Press “Open” to try again.",
    "pw.partly": "Some of your comics open here now. For the others, see above.",
    "pw.partlyType": "Some of your comics open here now. Type the password for the others.",
    "pw.changed": "Your password was changed on another device meanwhile. Type the new one.",
    "pw.codeLink": "I saved a key file",
    "pw.thereFile": "Did you save a key file? It opens your older comics here. Without it, they open in the browser where you made them.",
    "pw.codeForgot": "Forgot it? In the browser where you made them, open Settings and choose a new one. Or open them with your key file.",
    "pw.codeL": "The code in your key file",
    "pw.fresh": "Start fresh",
    "pw.freshH": "Start fresh?",
    "pw.fresh1": "The {n} comics that don't open here are deleted for good, also in the browser where they still open. The comics that open here, your credits and your account stay.",
    "pw.fresh1.one": "The {n} comic that doesn't open here is deleted for good, also in the browser where it still opens. The comics that open here, your credits and your account stay.",
    "pw.keep": "Keep them",
    "pw.keep.one": "Keep it",
    "pw.del": "Delete them",
    "pw.del.one": "Delete it",
    "pw.far": "{n} comics from your other browser",
    "pw.far.one": "{n} comic from your other browser",
    "pw.farFirst": "The first will be deleted on {date}",
    "pw.freshed": "Done. The old comics are deleted.",
    "pw.offer": "Choose a password to open your comics on any device. Without one, they open only in this browser.",
    "pw.week": "Choose a password to open your comics any time, on any device. Without one, Safari forgets them after a week without a visit.",
    "pw.weekThis": "Choose a password to open your comics any time, on any device. Without one, this browser forgets them after a week without a visit.",
    "pw.gone": "These comics don't open here.",
    "kept.back": "Your {n} changes are still here",
    "kept.back.one": "Your change is still here",
    "kept.go": "Go on",
    "kept.askClose": "Apply them now, keep them for later, or throw them away? Kept changes wait in this browser for up to 14 days.",
    "kept.ask": "Throw away your {n} changes?",
    "kept.ask.one": "Throw away your change?",
    "kept.newer": "Pages that changed in the meantime: {pages}. The newer lines stay. Your older changes to them are not used.",
    "pw.help": "What helps?",
    "pw.goneWhy": "Did you make them in another browser or on another device? Choose a password in Settings there, then type it here.",
    "pw.goneWeek": "Did you make them here? After a week without a visit this browser forgets them, and they can't be opened any more. Start fresh, and choose a password this time.",
    "pw.noStore": "This browser keeps nothing after you close it. With a password, your comics can be opened again.",
    "pw.delAcct1": "Delete your account? Every project, your password and your sign-in are removed.",
    "key.str_short": "Too short: at least {n} characters.",
    "key.str_weak": "Strength: weak. Longer is better (several words).",
    "key.str_fair": "Strength: fair.",
    "key.str_strong": "Strength: strong.",
    "key.or": "or",
    "key.working": "One moment…",
    "key.codePh": "W1XX-XXXX-…",
    "key.openFile": "Open with my key file",
    "key.codeLen": "The code has 60 letters; this one has {n}. Check that nothing is missing or doubled.",
    "key.codeChar": "The code has a character that no key code has. Check it letter by letter.",
    "key.codeNot": "This is not the code of a Willtoon key (those start with W1).",
    "key.fileHint": "The small file you saved when your key was made: willtoon-recovery-code-….txt. If it is on another device, copy it to this one first.",
    "key.codeSum": "Type the code instead",
    "key.codeSlip": "A letter is wrong (a typing slip). Check the code letter by letter.",
    "key.codeOther": "This code does not fit this account. It belongs to another account or to an old key.",
    "key.noFile": "This is not your key file. Its name starts with willtoon-recovery-code.",
    "key.fileOther": "This key file does not fit this account. It belongs to another account, or it is an old one.",
    "key.delAcct": "Delete my account",
    "key.delAcct2": "Really delete the account? This cannot be undone.",
    "key.delAcctNote": "Deleting the account removes every project, your password and your sign-in at once.",
    "del.h": "Before you delete your account",
    "del.now": "Deleted at once: all your projects, your password, your settings and your sign-in. For 12 months (longer after some refunds) we keep a scrambled form of your e-mail address, never the address itself, with your order numbers, so that free credits are given only once and a pause after refunds stays. The Privacy Policy has the details.",
    "del.kept": "Kept for {years} years because the law asks for it: a short record of your purchases ({purchases}), of your projects that used bought credits ({projects}) and of your balance at the end: dates, order numbers, page counts and credits. Nothing of your comics, no e-mail address.",
    "del.keptNone": "You bought no credits, so no purchase record is kept.",
    "del.noCredits": "You have no bought credits left.",
    "del.hist": "You can download your credit history first (a CSV file). It is gone after the deletion.",
    "del.busy": "A project is still running. You can delete the account when it is done.",
    "del.go": "Delete my account now",
    "del.keep": "Keep my account",
    "cloud.siCheckWait": "Loading a quick check…",
    "cloud.siCheckNeed": "Please finish the quick check above first.",
    "cloud.siCheckLoad": "The check could not load. Please reload the page and try again.",
    "cloud.siCheckFail": "The check did not pass. Please do the check again, then send again.",
    "acct.freeBlock.mailbox": "No free credits on this account: this e-mail address has already had them on another account. Bought credits work as usual.",
    "acct.freeBlock.disposable": "There are no free credits for this kind of e-mail address. Bought credits work as usual.",
    "acct.freeBlock.ip": "There are no free credits on this account for now, because several new accounts came from the same network. We look again every day. Bought credits work as usual.",
    "acct.freeBlock.no_mail": "No free credits on this account: it has no e-mail address. Bought credits work as usual.",
    "acct.payBlock.refunds": "Until {date}, you can't buy credits or start new work on projects, and there are no free credits, because two purchases (on this account or an earlier one with the same e-mail address) were refunded including credits that were already used. You can still open and download your projects, ask for a refund of unused bought credits, and delete your account.",
    "acct.payBlock.dispute": "Buying credits is paused on this account until the chargeback on one of its purchases ends (at most {days} days if the reseller does not tell us that it has ended). That purchase's unused credits were taken back; if the chargeback is withdrawn or rejected, they come back.",
    "acct.refused": "This account can't be used right now. If you think this is a mistake, please write to contact@willtoon.com.",
    "cloud.gpuWait": "Waiting in line",
    "hist.btn": "Credit history",
    "hist.fail": "The credit history could not be downloaded: {msg}",
    /* hosted */
    // a lock that did not open (WTCrypto CryptError codes)
    /* /hosted */
    "crypt.wrong_key": "This project opens only in the browser where you made it.",
    "crypt.auth": "A file did not load correctly. Please reload the page.",
    "crypt.bad_format": "A file did not load correctly. Please reload the page.",
    "crypt.truncated": "A file did not load completely. Please reload the page.",
    "crypt.bad_params": "Your comics could not be opened with a password from this page. Reload the page and try again.",
    "crypt.bad_args": "This page is not ready yet. Reload it and try again.",
    "crypt.bad_code": "This code does not read. Check it letter by letter.",
    "crypt.too_large": "This project is too big to do at once. Please split it.",
    "crypt.no_storage": "This browser keeps nothing after you close it (a private window, or site data switched off). Use a normal window.",
    "crypt.unpinned_key": "Willtoon was updated and nothing was sent. Please reload the page, then try again.",
    "crypt.stale": "An older version of this project arrived, so it was not used. The page asks again in a moment.",
    "crypt.other": "That didn't work. Reload the page and try again.",
    /* hosted */
    // the Worker's refusals (deploy/worker/README.md "Error codes"); numbers come with the refusal
    /* /hosted */
    /* oss: // the server's refusals ("code." + its answer code: web/history.js, web/lines.js) */
    "code.unknown": "That didn't work. Please reload the page and try again. If it happens again, tell us this code: {code}",
    "code.bad_json": "That didn't work. Please reload the page and try again.",
    "code.body_too_large": "Too much at once (at most {max_kb} KB). Send less at a time.",
    "code.bad_setting": "A setting has a value the service does not take. Choose another one.",
    "code.bad_options": "A project setting is not accepted. Check the choices and try again.",
    "code.bad_language_pair": "This pair of languages is not offered. Choose another pair.",
    "code.bad_font": "This font is not offered for that language. Choose another one.",
    "code.bad_direction": "This lettering direction is not offered for that language.",
    "code.bad_size": "The letter size must be between {min} and {max}.",
    "code.links_off": "Links are switched off here: add the pages as files.",
    "code.no_files": "No files were given. Add page pictures or a .zip / .cbz / .rar / .cbr / .7z / .cb7 / .epub / .pdf / .tif / .tiff / .psd / .psb.",
    "code.bad_file_size": "A file's size is not right. Add it again.",
    "code.file_too_large": "A file is too large: at most {max_mb} MB for that kind of file.",
    "code.too_many_files": "Too many files for one project (at most {max}). Split the project.",
    "code.project_too_large": "The files of this project are too big together ({mb} MB; at most {max_mb} MB on your plan). Split the project.",
    "code.bad_pages": "The page count is not right. Add the files again.",
    "code.too_many_pages": "{pages} pages is more than {max} per project on your plan. Split the project.",
    "code.no_pages_left": "You have no pages left. Wait for next month's free pages, or buy pages.",
    "code.not_enough_pages": "These are {pages} pages and you have {available} left. Add fewer pages.",
    "code.not_enough_pages.one": "This is {pages} page and you have {available} left. Add fewer pages.",
    "code.pages_held": "Your pages are held for a project that is being translated. What it does not use comes back when it ends: start this one then.",
    "code.continue_needs_credits": "This project was started last month, so this month's free pages do not cover the rest. Continuing it needs bought pages.",
    "code.not_finished": "This project is not finished yet. Continue it first, then change its pages.",
    "code.page_waiting": "This page waits for its Re-translate page or Re-read page. Continue the project, or Undo to call it off.",
    "code.too_many_tasks": "You have used today's {max} tasks (starts, continues, edits, re-translations, re-reads). They come back at midnight UTC. Undo, redo, and hiding, showing or deleting a page are not counted: you can go on using them.",
    "code.too_many_moves": "You have used today's {max} free changes (undo, redo, hiding, showing or deleting a page, names, style note). They come back at midnight UTC.",
    "code.undo_paused": "This step can't be undone right now. Nothing was changed or charged.",
    "code.move_letters": "The last undo or redo did not go through yet; nothing was changed or charged. Press it once more: it is free.",
    "code.account_closed": "This account was closed. Sign up again to use the service.",
    "code.purchase_blocked": "This account cannot buy credits at the moment. The note under your account says why.",
    "code.refund_block": "You can't start new work on projects at the moment, because two purchases were refunded including credits that were already used. The note under your account says until when. You can still open and download your projects.",
    "code.nothing_to_continue": "This project is finished: there is nothing left to continue.",
    "code.too_many_pending": "{pending} projects were added and not started in the last 24 hours (at most {max}). Start one of them, or add this one later.",
    "code.bad_key": "That didn't work. Please add the project again.",
    "code.bad_title": "The name is too long. Choose a shorter one.",
    "code.key_exists": "This project is here already. Reload the page.",
    "code.wrong_account_key": "Your account changed on another device a moment ago. Try again.",
    "code.no_key": "This project is not complete yet. Add it again.",
    "code.upload_incomplete": "The upload did not finish in time. Add the project again.",
    "code.uploads_missing": "{missing} files did not arrive. Add the project again.",
    "code.uploads_missing.one": "{missing} file did not arrive. Add the project again.",
    "code.upload_too_large": "An uploaded file is larger than it may be (at most {max_mb} MB).",
    "code.started_already": "This project has started already.",
    "code.not_started": "This project has not started yet. Add it again if its upload broke off.",
    "code.busy": "This project is being worked on right now. Ask again when it is done.",
    "code.jobs_at_once": "{running} of your projects are at work (at most {max} at once). Start this one when one of them is done.",
    "code.bad_envelope": "That didn't work. Please reload the page and try again.",
    "code.envelope_too_large": "Too much in one task. Edit fewer lines at once.",
    "code.envelope_key": "Willtoon was updated. Please reload the page and try again.",
    "code.envelope_mismatch": "That didn't work. Please reload the page and try again.",
    "code.envelope_expired": "That took too long. Please check the clock of this device, then try again.",
    "code.envelope_future": "The clock of this device seems to be ahead. Please check it, then try again.",
    "code.envelope_reused": "This request was already sent. It is never done or charged twice.",
    "code.project_moved": "The project has changed since this page loaded it, so nothing was sent or charged. You now see the newest version. If your change is still needed, send it again.",
    "code.no_project": "This project is gone (deleted, or older than 14 days).",
    "code.no_file": "This file is gone (deleted, or older than 14 days).",
    "code.no_keybox": "This account has no password for other devices yet.",
    "code.not_found": "Not found. Reload the page.",
    "code.no_stop": "Stopping is not available here: the project ends by itself.",
    "code.no_download": "The server-side download is not available here: use Download .cbz in the page.",
    "code.bad_account_id": "This was not accepted. Reload the page and try again.",
    "code.bad_keybox": "The password was not saved. Try again.",
    "code.account_key_exists": "This account is in use in another browser already. Reload the page.",
    "code.keybox_wrong_key": "The password was not saved. Reload the page and try again.",
    "code.account_busy": "A project is at work right now. Try again when it is done.",
    "code.keybox_changed": "Your password was changed on another device meanwhile. Reload the page and try again.",
    "code.box_needed": "Your projects changed meanwhile. Reload the page and try again.",
    "code.list_changed": "Your projects changed meanwhile. Nothing was deleted. Look at them and try again.",
    "code.too_many_keys": "You have comics in 8 browsers already, and no more fit. Make new ones in one of those. Or, if you chose a password, type it here first (Settings).",
    "code.deleting": "This project is being deleted.",
    "code.bad_fresh": "Nothing was deleted. Reload the page and try again.",
    "code.changed_meanwhile": "Something changed at the same moment elsewhere. Try again.",
    "code.signin_missing": "Please sign in again.",
    "code.signin_invalid": "Please sign in again.",
    "code.signin_guest": "Sign in with an e-mail address or an account to use this.",
    "code.rate_limited": "Too many requests in a short time. Wait a minute, then try again.",
    "code.rate_limited_starts": "Too many project starts in a short time. Wait a minute, then try again.",
    "code.rate_limited_signin": "Too many tries from this network. Wait a minute, then try again.",
    "code.signin_unreachable": "Signing in doesn't work right now. Please try again in a moment.",
    "code.accounts_not_set_up": "Signing in doesn't work right now. Please try again later.",
    "code.accounts_unreachable": "Your account can't be reached right now. Please try again in a moment.",
    "code.accounts_error": "Something went wrong with your account page. Please try again in a moment.",
    "code.translator_not_set_up": "New projects can't start right now. Please try again later.",
    "code.crypto_not_set_up": "New projects can't start right now. Please try again later.",
    "code.translator_unreachable": "The translator can't be reached right now. Please try again in a moment.",
    "code.translator_refused": "That didn't work. Please try again in a moment.",
    "code.store_not_set_up": "Files can't be saved right now. Please try again later.",
    "code.server_error": "That didn't work. Please try again in a moment.",
    /* hosted */
    // a project's error (status.json error_code: the GPU job's and the Worker's), with what to do
    /* /hosted */
    "err.unknown": "That didn't work ({code}). Press ▶ Continue to try again.",
    "err.failed": "That didn't work. Press Continue to try again.",
    "err.envelope": "That didn't work. Press ▶ Continue to try again.",
    "err.envelope_refused": "That didn't work. Press Continue to try again.",
    "err.envelope_expired": "It was too busy just now. Press Continue to try again.",
    "err.queue_timeout": "It is very busy right now. Please press Continue in a few minutes.",
    "err.bad_task": "That didn't work. Please add the project again.",
    "err.plain_fields": "That didn't work. Please reload the page and add the project again.",
    "err.no_uploads": "Your files did not arrive. Please add the project again.",
    "err.bad_manifest": "Your files could not be opened. Please add the project again.",
    "err.no_project": "The files of this project are gone. Please add the project again.",
    "err.sealed_object": "A file of this project could not be opened. Please add the project again.",
    "err.memory_full": "This project is too big to do at once. Please split it into smaller ones.",
    "err.no_memory_folder": "It could not start just now. Please try again later.",
    "err.store": "That didn't work. Press Continue to try again.",
    "err.internal": "That didn't work. Press Continue to try again.",
    "err.too_many_pages": "More pages than one project may have. Split the project.",
    "err.bad_zip": "A .zip / .cbz / .rar / .cbr / .7z / .cb7 / .epub file does not open. Check the file and add the project again.",
    "err.too_big": "A page inside an archive is too big, or its pages are too big together. Make the pictures smaller or split the project.",
    "err.bad_pdf": "A PDF does not open. Check the file and add the project again.",
    "err.bad_picture": "A file is not a picture. Remove it and add the project again.",
    "err.bad_files": "The files could not be read. Check them and add the project again.",
    "err.no_pages": "No page pictures in those files. Add pictures, an archive (.zip, .cbz, .rar, .cbr, .7z, .cb7, .epub), a .pdf, a .tif / .tiff or a .psd / .psb.",
    "err.no_reader": "These pages need a reader for their language that is not available. Choose another source language.",
    "err.bad_options": "A project setting is not accepted. Add the project again with other choices.",
    "err.setup": "This kind of file doesn't work here right now. Please try pictures or a .zip.",
    "err.translator": "The translation didn't work just now. Press Continue to try again.",
    "err.memory": "That was too much at once. Press Continue to try again.",
    "err.busy": "The project was being worked on already. Try again when it is done.",
    "err.no_such_page": "That page is not in this project. Reload the page.",
    "err.bad_edit": "The edited lines were not accepted. Check them and press Apply again.",
    "err.upload_incomplete": "The upload did not finish in time. Add the project again.",
    "err.not_picked_up": "The project did not start. Press Continue to try again.",
    "err.no_news": "The project stopped. Press Continue to go on.",
    "err.who_translated": "This page is already translated by this app, so it stays with this app. Mark its lines for your AI agent to redo, or re-translate the page.",
    "err.not_available": "This is switched off on this service.",
    /* hosted */
    // a project's note while it works (status.json note_code)
    /* /hosted */
    "note.opening": "getting your pages ready",
    "note.waiting": "waiting in line",
    "note.loading": "getting ready",
    "note.cutting_strip": "cutting the strip into pages",
    "note.shrinking": "making large pages smaller",
    "note.reading_model": "taking a close look",
    "note.reading_again": "taking a second look at unclear text",
    "note.lines_again": "lines marked again",
    "note.interrupted": "continued after an interruption",
    "note.stopped": "stopped",
    "note.other": "working",
    "note.waiting_uploads": "waiting for the uploads",
    "note.starting": "starting",
    "note.await_choose": "choose who translates each page",
    "note.await_agent": "waiting for your AI agent",
    "note.await_me": "waiting for your translation",
    "note.await_both": "waiting for you and your AI agent",
    "del.refundsLink": "Refunds",
    // the refund line (web/legal/refund.html items 3, 5, 6): deleting, refunding without deleting, expiry, a claim
    "del.paid": "You have {n} bought credits left unused. Each purchase below shows what it gives back if you have it refunded now.",
    "del.paidNone": "You have {n} bought credits left unused.",
    "del.forfeit": "{n} of these bought credits were bought more than {rdays} days ago and are not refunded. They are lost when you delete the account. Keep your account to use them.",
    "del.refundMeans": "If you refund and delete, the amounts above go back to the payment method you used, within {days} business days.",
    "del.noRefundMeans": "If you delete without a refund, you can still ask for it later with the order number on your receipt (see {refunds}): until {rdays} days after the purchase, or, if you bought in Korea, until {years} years after it.",
    "del.free": "Free credits are deleted and not refunded.",
    "del.freeN": "Your {n} free credits are deleted and not refunded.",
    "del.refundGo": "Refund and delete",
    "del.noRefundGo": "Delete without refund",
    "lot.order": "order",
    "lot.unused": "{n} of {of} credits unused",
    "lot.full": "full refund",
    "lot.fee": "{pct} %",
    "lot.amount": "{amount} back ({kind})",
    "lot.priceUnknown": "we look the price up ({kind})",
    "lot.jp": "not refunded: bought in Japan (Japan's Payment Services Act)",
    "lot.past12": "not refunded: bought more than {rdays} days ago",
    "lot.total": "Total: {amounts}",
    "lot.unknownNote": "A purchase from before prices were recorded: we look its price up and refund it the same way.",
    "lot.jpNote": "{n} of these bought credits were bought in Japan: Japan's Payment Services Act restricts refunds of them, so they are not refunded.",
    "lot.past12Note": "{n} of these bought credits were bought more than {rdays} days ago: they are no longer refunded, but you can use them until they expire.",
    "cloud.freeCredits": "Free credits: {n} (used first, never refunded)",
    "exp.chip": "{n} expire on {date}",
    "exp.line": "{n} bought pages expire on {date} ({days} days left). Use them before then, or have them refunded below.",
    "exp.lineToday": "{n} bought pages expire today ({date}). Use them, or have them refunded below.",
    "rf.btn": "Refund unused bought credits…",
    "rf.h": "Refund unused bought credits",
    "rf.line": "{n} credits, {date}",
    "rf.line.one": "{n} credit, {date}",
    "rf.back": "You get back {amounts}",
    "rf.rules": "Full refund for {days} days after the purchase, then {back} % until day {rdays} (Korea: {years} years).",
    "rf.details": "Details",
    "rf.none": "No purchase holds unused bought credits.",
    "rf.payout": "The credits leave your balance at once. The money goes back to your payment method within {days} business days.",
    "rf.busy": "A project is still running: you can ask for the refund once it has ended.",
    "rf.tickOne": "Tick at least one purchase.",
    "rf.go": "Refund",
    "rf.cancel": "Cancel",
    "rf.done": "Done: {n} bought credits were taken off your balance.",
    "rf.arrives": "The money goes back to your payment method within {days} business days.",
    "rf.notBack": "Nothing was taken off. The reason is under Details.",
    "rf.already": "Already refunded or used.",
    "rf.balance": "Bought credits left: {n}.",
    "rf.skip_not_found": "Order {order}: not among your purchases. Nothing was taken.",
    "rf.skip_nothing_unused": "Order {order}: no unused credits left. Nothing was taken.",
    "rf.skip_past_12_months": "Order {order}: bought more than {rdays} days ago, not refunded.",
    "rf.skip_jp_restricted": "Order {order}: bought in Japan, not refunded (Japan's Payment Services Act).",
    "claim.link": "Refund claim",
    "claim.h": "Refund claim",
    "claim.intro": "Deleted your account without a refund? Ask for the refund of its unused bought credits here, with the order number on the reseller's receipt. No sign-in needed.",
    "claim.same": "The answer is the same whether or not the order is found, and the money only ever goes back to the payment method used for that order.",
    "claim.label": "Order number",
    "claim.ph": "The order number on the receipt",
    "claim.go": "Send",
    "claim.received": "Thank you. If this order holds unused bought credits of a deleted account, they are refunded to the payment method used for it, within 3 business days.",
    "code.bad_order": "That is not an order number. Copy it from the reseller's receipt (letters, digits and _ . : - only).",
    "code.bad_orders": "The chosen purchases were not accepted. Close this box and open it again.",
    "code.bad_refund": "The choice was not accepted. Reload the page and try again.",
    "code.rate_limited_claim": "Too many claims from this network in a short time. Wait a minute, then try again.",
    "unit.sent": "Being lettered",
    "unit.relettering": "Lettering again",
    "unit.sentTitle": "Sent with Apply: the GPU job is lettering the page with this line. If that fails, your line comes back here, not applied.",
    "unit.trAria": "Line {id}, {lang}",
    "edit.back": "{page} was not lettered ({code}). Your lines and frames are back in the list, not applied yet: check them and press Apply again.",
    "edit.backRefused": "{page} was not lettered: the change did not go through, nothing was changed. Your lines and frames are back in the list, not applied yet: check them and press Apply again.",
    "err.editFailed": "Your last Apply didn't go through, so the project is as it was before. You can try it again.",
    "err.redoFailed": "Translating or reading a page again didn't go through, so the project is as it was before. You can try it again.",
    "cloud.elsewhere": "You signed out in another tab. Sign in again to keep the lines you have not applied on this page.",
    "cloud.deleted": "Your account was deleted.",
    "fault.over": "past the balloon's edge",
    "fault.overT": "The letters reach past the balloon's edge (or past your frame). Shorten the line, make the letters smaller, or move the text.",
    "fault.small": "small letters",
    "fault.smallT": "Lettered smaller than usual so that it fits. A shorter line reads better.",
    "fault.below": "very small",
    "fault.belowT": "Lettered below the readable size. Shorten the line or give it a bigger frame.",
    "fault.outside": "outside the balloon",
    "fault.outsideT": "Part of the letters lies outside the balloon. Drag the text to a better place: Move the text.",
    "fault.on_ink": "on the drawing",
    "fault.on_inkT": "Part of the letters lies on lines of the drawing (an outline, a panel border). Drag the text to a better place: Move the text.",
    "fault.blank": "hard to see",
    "fault.blankT": "The letters can hardly be told from what they are drawn on. Check the page.",
    "fault.empty": "empty balloon",
    "fault.emptyT": "The original lettering was erased, but no new letters were set here. Check the line's text.",
    "fault.mixed_dir": "other direction",
    "fault.mixed_dirT": "This balloon is lettered in the other direction than the rest of the project. Choose a direction for the line if needed.",
    "fault.ink_left": "old letters left",
    "fault.ink_leftT": "Some of the original lettering is still visible in this balloon. Try Re-read page.",
    "fault.order": "check the order",
    "fault.orderT": "The pieces in this balloon may be out of reading order. Check the line's text.",
    "fault.repeated": "read twice",
    "fault.repeatedT": "Another piece of this page holds the same original text, so its words may be lettered twice. Check the page and the line's text.",
    "fault.shift": "line may be misplaced",
    "fault.shiftT": "The model may have moved this page's lines one piece along: its words look like another piece's. Please check it.",
    "fault.clock": "time may be lost",
    "fault.clockT": "The original shows a time in digits, but this line has none. Please check it.",
    "fault.dropped": "The translation of this line may be incomplete.",
    "fault.droppedT": "This line seems to say less than the original: it stops in the middle, or it is much shorter than these languages usually run. Please check it.",
    "fault.reading": "The app is not sure that it read this line correctly.",
    "fault.foreign_script": "This line has words or letters from another language.",
    "fault.joined": "line put back together",
    "fault.joinedT": "The model wrote this piece over two lines with the same number. They were joined back into one line; the piece may still want a read-through.",
    "fault.not_erased": "not erased",
    "fault.not_erasedT": "The original lettering of this piece is still on the page; the translation sits on or beside it. Try Re-read page.",
    "fault.not_measured": "erase not checked",
    "fault.not_measuredT": "Whether the original lettering of this piece was erased could not be checked. Look at the page.",
    "fault.look_stale": "agent's lettering out of date",
    "fault.look_staleT": "Your AI agent lettered an earlier text of this line, so this app letters it instead. Ask your agent to letter it again, or use this app's lettering.",
    "fault.look_failed": "agent's lettering failed",
    "fault.look_failedT": "Your AI agent's lettering of this line could not be placed on the page, so this app lettered it instead. Ask your agent to letter it again, or use this app's lettering.",
    "fault.clipped": "letters cut off",
    "fault.clippedT": "Some letters are cut off at the edge of the page or of the area your AI agent lettered. Move the text, or ask your agent to letter it again.",
    "fault.on_letters": "over other letters",
    "fault.on_lettersT": "These letters overlap another line that your AI agent lettered. Move the text, or ask your agent to letter it again.",
  },

  ja: {
    "brand": "Willtoon",
    "doc.title": "Willtoon · 漫画翻訳：自然な翻訳、プライバシー保護",
    "top.uiLang": "この画面の言語",
    "top.settings": "設定",
    "top.settingsTitle": "言語ごとの標準：フォント、文字サイズ、向き、読む方向",
    "top.agent": "自分のAIエージェント",
    "top.agentOn": "接続中",
    "top.agentOff": "未接続",
    "llm.chipTitle": "翻訳モデルはプロジェクトで必要になったときに読み込まれ、しばらく作業がないと休止します",
    "llm.loading": "翻訳モデル：読み込み中…",
    "llm.working": "翻訳モデル：作業中",
    "llm.loaded": "翻訳モデル：準備完了",
    "llm.resting": "翻訳モデル：休止中",
    "llm.stop": "メモリを解放",
    "llm.stopTitle": "翻訳モデルを今すぐ止めて GPU メモリを解放します（必要になれば自動でまた起動します）",
    "lang.ja": "日本語",
    "lang.ko": "韓国語",
    "lang.en": "英語",
    "lang.es": "スペイン語",
    "lang.pt": "ポルトガル語",
    "lang.de": "ドイツ語",
    "lang.ru": "ロシア語",
    "lang.zh-hans": "中国語（簡体字）",
    "lang.zh-hant": "中国語（繁体字）",
    "lang.fr": "フランス語",
    "lang.id": "インドネシア語",
    "lang.it": "イタリア語",
    "lang.pl": "ポーランド語",
    "lang.uk": "ウクライナ語",
    "lang.vi": "ベトナム語",
    "time.s": "{s}秒",
    "time.ms": "{m}分{s}秒",
    "time.hm": "{h}時間{m}分",
    "took.download": "ダウンロード {t}",
    "took.read": "読み取り {t}",
    "took.erase": "消去 {t}",
    "took.translate": "翻訳と写植 {t}",
    "took.letter": "写植 {t}",
    "auth.prompt": "このサーバーにはアクセスキーが必要です：",

    "form.h2": "マンガのプロジェクトを翻訳",
    "form.missing": "いまは翻訳を使えません。このサーバーはまだ設定されていません。",
    "form.missingMore": "管理者向けの情報",
    "form.missingAdmin": "読み取り・消去モデルか翻訳モデルが入っていません（<code>README.md</code> の <code>models/</code> と、<code>config.toml</code> の <code>[llm]</code> を参照してください）。",
    "form.from": "翻訳元",
    "form.into": "翻訳先",
    "form.drop": "ページ画像、または .zip・.cbz・.rar・.cbr・.7z・.cb7・.epub・.pdf・.tif・.tiff・.psd・.psb をここにドロップ（クリックか Enter で選択）",
    "form.dropTouch": "画像かマンガのファイルを選ぶ",
    "form.dropMore": "ページをもっと追加",
    "form.perProject": "1プロジェクト最大{n}ページまでです。",
    "form.clear": "クリア",
    "form.linksLabel": '…またはプロジェクトのリンク <small class="hint">（1行に1つ）</small>',
    "form.urlsPh": "https://… 画像のリンク、または .zip / .cbz / .rar / .cbr / .7z / .cb7 / .epub / .pdf / .tif / .tiff / .psd / .psb のリンク",
    "form.titleLabel": '名前 <small class="hint">（任意、一覧とダウンロードに使います）</small>',
    "form.titlePh": "例：第1話",
    "form.font": "写植フォント",
    "form.more": "このプロジェクトの詳細設定",
    "form.size": "プロジェクトの文字サイズ",
    "form.size100": "100 %（元の写植の大きさ）",
    "form.direction": "写植の向き",
    "form.strip": "ページの形式",
    "form.stripFixed": "あとから変えられません。",
    "strip.auto": "自動（画像の縦横比で判断）",
    "strip.yes": "縦スクロール（ウェブトゥーン）",
    "strip.no": "1ページずつ",
    "form.order": "ページを読む方向",
    "form.fixedLater": "言語と吹き出しの順番はあとから変えられません。変える場合は、ページを新しいプロジェクトとして追加し直してください。",
    "dir.rtl": "右から左（マンガ）",
    "dir.ltr": "左から右",
    "form.caps": "すべて大文字で写植（アメコミ風）",
    "form.honorifics": "敬称（-san、씨、선배 …）",
    "hon.drop": "その言語の自然な言い方にする",
    "hon.keep": "そのまま残す（-san、-kun、oppa …）",
    "form.model": "翻訳モデル",
    "form.modelDefault": "{label}（標準）",
    "form.picture": "翻訳モデルにページの画像も見せる",
    "form.sfx": "効果音も翻訳する",
    "form.skipPlain": "白紙や文字だけのページは読み取らない",
    "form.skipPlainHint": "そのようなページは翻訳せず、元のまま残します。",
    "form.finder": "吹き出しの外の文字も探す（看板、服、効果音）",
    "form.finderHint": "遅くなります：2つ目のモデルが全ページを見ます。",
    "form.artText": "絵の上の文字",
    "form.artTextAll": "すべて翻訳する",
    "form.artTextNarration": "吹き出しとナレーションのみ",
    "form.artTextAllHint": "絵に描かれた看板・服・画面の文字も翻訳し、絵に合わせて写植します。",
    "form.artTextNarrationHint": "絵の中の文字と効果音は元のまま残し、セリフ一覧で個別に翻訳できます。",
    "form.sfxNarration": "「吹き出しとナレーションのみ」では、効果音は常に元のまま残します。",
    "form.finderMissing": "このパソコンには文字探しのモデルファイルがないため、ページは通常どおり読み取ります。",
    "looks.doc": "このプロジェクトはマンガには見えません。ページの大半が文章だけです。それでも翻訳します。",
    "looks.docOn": "白紙や文字だけのページは外し、元のまま残しています。",
    "looks.docOff": "このようなページを外すには、「このプロジェクトの詳細設定」で「白紙や文字だけのページは読み取らない」をオンにして、プロジェクトをもう一度追加してください。",
    "looks.left": "外したページ：",
    "looks.pageKind": "{n}ページ目（{kind}）",
    "looks.mark": "外したページ（{kind}）：翻訳せず、元のままです。",
    "looks.markAny": "外したページ：翻訳せず、元のままです。",
    "looks.kind.blank": "白紙",
    "looks.kind.text": "文章のページ",
    "looks.anyway": "それでも翻訳する",
    "looks.anywayTitle": "このページもほかのページと同じように読み取り、消去、翻訳、写植します",
    "looks.anywayWait": "プロジェクトが止まるか終わってから押せます",
    "pgact.hide": "このページを非表示にする",
    "pgact.hideTitle": "このページを読書モード、.cbz、すべての書き出しから外します。ファイルはプロジェクトに残り、「再表示」で戻せます",
    "pgact.delete": "このページを完全に削除",
    "pgact.deleteTitle": "このページを削除します。元に戻せません",
    "pgact.confirmDelete": "{page}を削除しますか？元に戻せません。",
    "pgact.hidden": "非表示のページ（{n}）：",
    "pgact.show": "再表示",
    "pgact.showTitle": "{page}を読書モード、.cbz、書き出しに戻します",
    "pgact.didHide": "非表示にしました：{page}。読書モードとダウンロードには入りません。「再表示」で戻せます。",
    "pgact.didShow": "再表示しました：{page}。",
    "pgact.didDelete": "完全に削除しました：{page}。",
    "pgact.lastPage": "プロジェクトには少なくとも1ページが必要です。代わりにプロジェクトを削除してください。",
    "pgact.fail": "ページを変更できませんでした：{msg}",
    "form.go": "翻訳を開始",
    "form.goPair": "翻訳開始（{src} → {dst}）",
    "form.uploading": "アップロード中 {pct} %",
    "form.checking": "ファイルを確認中…",
    "form.ocrNote": "{lang}のページは今のところ翻訳モデル自身が読み取ります（遅めです。{lang}専用の読み取りモデルが入っていません）。",
    "dirOpt.auto": "自動（縦書き、平たいテキスト枠は横書き）",
    "dirOpt.autoLines": "自動（横書き、収まらないところは縦書き）",
    "dirOpt.vertical": "常に縦書き",
    "dirOpt.verticalLong": "常に縦書き（右から左へ）",
    "dirOpt.horizontal": "常に横書き",
    "files.one": "ファイル {n} 個：{names}",
    "files.many": "ファイル {n} 個：{names}",
    "font.round": "丸ゴシック、マンガ風",
    "font.gothic": "標準のゴシック",
    "font.square": "角ばった太字",
    "font.myeongjo": "明朝体",
    "font.soft": "細く柔らかい：ささやき、心の声",
    "font.heavy": "極太：叫び",
    "font.serif_heavy": "太い明朝：印象的なキャプション",
    "font.hand": "手書き：メモ、独り言",
    "font.hand_bold": "太い手書き",
    "font.ja_antique": "マンガのセリフ用の書体",
    "font.ja_gothic": "ゴシック、マンガの定番",
    "font.ja_heavy": "極太：叫び",
    "font.ja_mincho": "明朝：ナレーション、心の声",
    "font.ja_mincho_heavy": "太い明朝：印象的なキャプション",
    "font.ja_ipa_gothic": "細い標準のゴシック",
    "font.ja_ipa_mincho": "細い明朝：ささやき",
    "font.ja_shout": "極太：叫び、タイトル",
    "font.ja_sfx": "荒い筆文字：効果音",
    "font.en_comic": "マンガ風の手書き",
    "font.en_comic_italic": "心の声、強調",
    "font.en_comic_light": "細字：ささやき",
    "font.en_comic_light_italic": "細い斜体：ささやく心の声",
    "font.en_shout": "派手：叫び、効果音",
    "font.en_round": "丸文字",
    "font.en_sans": "標準",
    "font.en_condensed": "幅が狭い：長いセリフ",
    "font.en_heavy": "極太：叫び",
    "font.en_serif": "欧文の明朝系：キャプション",
    "font.gothic_shipped": "標準のゴシック、ハングル全文字対応",
    "font.soft_shipped": "細字、ハングル全文字対応",
    "font.ru_comic": "マンガ風の手書き",
    "font.ru_comic_italic": "心の声、強調",
    "font.ru_comic_light": "細字：ささやき",
    "font.ru_comic_light_italic": "細い斜体：ささやく心の声",
    "font.ru_shout": "極太：叫び",
    "font.zhs_round": "丸ゴシックのセリフ用書体",
    "font.zh_comic": "マーカー風のマンガ手書き文字",
    "font.zhs_brush": "筆文字：効果音",
    "font.zhs_gothic": "ゴシック",
    "font.zhs_heavy": "極太：叫び",
    "font.zhs_song": "明朝：ナレーション、心の声",
    "font.zhs_song_heavy": "太い明朝：印象的なキャプション",
    "font.zht_round": "丸ゴシックのセリフ用書体",
    "font.zht_gothic": "ゴシック",
    "font.zht_heavy": "極太：叫び",
    "font.zht_song": "明朝：ナレーション、心の声",
    "font.zht_song_heavy": "太い明朝：印象的なキャプション",
    "font.vi_comic": "丸文字、ベトナム語の記号すべて対応",
    "font.vi_comic_light": "細字：ささやき、ベトナム語の記号すべて対応",
    "font.vi_shout": "派手：叫び、効果音、ベトナム語の記号すべて対応",

    "list.h2": "プロジェクト",
    "list.empty": "まだプロジェクトがありません。",
    "list.locked": "プロジェクト {id}",
    "list.lockedTitle": "このプロジェクトの名前を読み取れません。新しい名前を付けられます。",
    "shell.library": "ライブラリ",
    "shell.new": "新しいプロジェクト",
    "shell.now": "処理中",
    "shell.navAria": "ページの各部",
    "list.all": "すべてのプロジェクト",
    "list.dragStar": "ドラッグか、表紙を選んで Alt + ← / → で、お気に入りの並び順を変えます",
    "list.drag": "ドラッグか、表紙を選んで Alt + ← / → で、このプロジェクトを一覧の別の位置へ動かします",
    "list.moved": "{name}：{n} 件中 {i} 番目",
    "list.open": "{name} を開く",
    "list.pages": "{done}/{n} ページ",
    "list.pages.one": "{done}/{n} ページ",
    "fav.starred": "お気に入り",
    "fav.drag": "ドラッグで並べ替え",
    "fav.showTitle": "クリックでお気に入りを表示します",
    "fav.foldTitle": "クリックでお気に入りを折りたたみます",
    "fav.onTitle": "お気に入り：上のお気に入りグループにも表示されます。クリックで外します",
    "fav.offTitle": "お気に入りに追加：上のお気に入りグループにも表示され（新しいものが先）、いつもの位置にも残ります",
    "state.queued": "順番待ち",
    "state.downloading": "ダウンロード中",
    "state.waiting": "GPU の空き待ち",
    "state.reading": "文字を読み取り中",
    "state.translating": "翻訳中",
    "state.erasing": "元の写植を消去中",
    "state.lettering": "写植中",
    "state.done": "完了",
    "state.failed": "失敗",
    "state.stopped": "停止",

    "now.title": "処理中",
    "now.page": "{n}ページ目",
    "now.pageNamed": "ページ「{name}」",
    "now.redoMany": "再翻訳：{n} ページ（{list} …）",
    "now.redoFew": "再翻訳：{list}",
    "now.rereadMany": "読み直し：{n} ページ（{list} …）",
    "now.rereadFew": "ページを読み直す：{list}",
    "now.linesMany": "セリフを再翻訳：{n} ページ（{list} …）",
    "now.linesFew": "セリフを再翻訳：{list}",
    "hist.undo": "元に戻す",
    "hist.redo": "やり直す",
    "hist.undoTitle": "このページの最新の変更を元に戻します（{keys}）",
    "hist.redoTitle": "最後に元に戻した変更をやり直します（{keys}）",
    "hist.noUndo": "このページに元に戻せる変更はありません",
    "hist.noRedo": "このページにやり直せる変更はありません",
    "hist.listTitle": "このページの履歴：すべての変更と、誰がいつ行ったか",
    "hist.head": "このページの履歴",
    "hist.close": "履歴を閉じる",
    "hist.loading": "読み込み中…",
    "hist.loadFail": "履歴を読み込めませんでした。少し待ってからもう一度試してください。",
    "hist.empty": "最初の翻訳から変更はありません。",
    "hist.base": "最初の翻訳",
    "hist.undoneTag": "元に戻し済み",
    "hist.who.user": "あなた",
    "hist.who.agent": "エージェント",
    "hist.who.model": "Gemma",
    "hist.what.edit": "セリフを編集",
    "hist.what.edit1": "セリフ1件を編集",
    "hist.what.editN": "セリフ{n}件を編集",
    "hist.what.frames": "テキスト枠を変更",
    "hist.what.line": "セリフを再翻訳",
    "hist.what.line1": "セリフ1件を再翻訳",
    "hist.what.lineN": "セリフ{n}件を再翻訳",
    "hist.what.retranslate": "ページを再翻訳",
    "hist.what.reread": "ページを読み直し",
    "hist.what.draw": "描画を保存",
    "hist.what.draw1": "描画を保存（1画）",
    "hist.what.drawN": "描画を保存（{n}画）",
    "hist.what.draw_clear": "描画を削除",
    "hist.what.hide": "ページを非表示",
    "hist.what.show": "ページを再表示",
    "hist.what.replace": "検索と置き換え",
    "hist.what.replace1": "検索と置き換え：セリフ1件",
    "hist.what.replaceN": "検索と置き換え：セリフ{n}件",
    "hist.what.names": "固有名詞の変更",
    "hist.what.names1": "固有名詞の変更：セリフ1件",
    "hist.what.namesN": "固有名詞の変更：セリフ{n}件",
    "hist.what.letter": "写植を変更",
    "hist.what.letter1": "セリフ1件の写植を変更",
    "hist.what.letterN": "セリフ{n}件の写植を変更",
    "hist.what.other": "変更",
    "hist.lock.running": "プロジェクトの作業中です",
    "hist.lock.waiting": "このページは翻訳モデルを待っています（「処理中」で確認）",
    "hist.lock.no_base": "このページはまだ写植されていません",
    "hist.lock.other": "このページはいまロックされています",
    "hist.lock.project": "このプロジェクトのページがまだすべて写植されていません（再開で残りを写植します）",
    "hist.drawWait": "描画はまだ保存されていません。プロジェクトの作業中です（セリフの元に戻す・やり直すが進行中かもしれません）。終わってからもう一度保存してください。",
    "hist.stampFail": "描画は保存されていません。ページの履歴を読み込めませんでした。もう一度試してください。",
    "hist.lockedTitle": "元に戻す・やり直すは使えません：{why}。",
    "hist.undone": "元に戻しました：{who}・{what}",
    "hist.redone": "やり直しました：{who}・{what}",
    "hist.undoneShort": "元に戻しました。",
    "hist.cancelled": "取り消しました。ページは前のとおりです。",
    "hist.cancelTitle": "元に戻すと、このページの翻訳モデルの作業を取り消します。終えた作業は1つの手順として取り消し（「やり直す」で戻せます）、終えていない作業は中止します",
    "hist.redoneShort": "やり直しました。",
    "hist.queued": "ページは「処理中」で仕上げを待っています。",
    "hist.dirtyAsk": "このページの保存していない編集（セリフ・テキスト枠・描画）は、ページを元に戻したりやり直したりすると失われます。続けますか？",
    "code.history_locked": "プロジェクトの作業中や、このページが翻訳モデルを待っている間は、元に戻す・やり直すは使えません。",
    "code.no_undo": "このページに元に戻せる変更はありません。",
    "code.no_redo": "このページにやり直せる変更はありません。",
    "now.running": "1 件作業中",
    "now.waiting": "{n} 件順番待ち",
    "now.lettered": "{done}/{n} ページ写植済み",
    "now.lettered.one": "{done}/{n} ページ写植済み",
    "now.inLine": "順番待ち {i} 番目",
    "now.inLineNext": "順番待ち {i} 番目（次）",
    "now.finIn": "{state}（{took}）",
    "now.ago": "{took}前",
    "now.stopTitle": "このプロジェクトを停止します（済んだページは残り、あとで再開で続けられます）",
    "now.outTitle": "このプロジェクトを順番待ちから外します（再開で戻せます）",
    "now.idle": "待機中：翻訳中や順番待ちのプロジェクトはありません。",
    "now.waitSec": "順番待ち",
    "now.finSec": "最近終わったもの",
    "now.more": "もっと見る",
    "now.less": "たたむ",
    "now.foldTitle": "順番待ちと最近終わったプロジェクトを表示・非表示にします",

    "view.empty": "言語を選び、ページをドロップしてから翻訳開始を押してください。",
    "view.noServer": "サーバーが応答しません：{msg}",
    "view.titleDbl": "ダブルクリックで名前を変更できます",
    "view.titleAria": "プロジェクト名",
    "view.rename": "名前を変更",
    "view.renameTitle": "このプロジェクトの名前を変えます（Enter で保存、Esc で取り消し）",
    "view.sourceTitle": "このプロジェクトの取得元を表示・非表示にします",
    "view.linksPh": "https://…（複数のリンクは空白で区切る。空 = リンクなし）",
    "view.linksAria": "取得元のリンク",
    "view.linksEditTitle": "このプロジェクトの取得元リンクを追加・変更・削除します（Enter で保存、Esc で取り消し）",
    "view.edit": "編集",
    "view.stop": "停止",
    "view.resume": "再開",
    "view.resumeTitle": "止まったところから続けます（済んだページは残ります）",
    "view.download": ".cbz をダウンロード",
    "view.downloadTitle": "翻訳済みの全ページを1つの .cbz ファイルで（PNG ページの zip。マンガビューアで開けます）",
    "view.downloadZip": "ページを画像で（.zip）",
    "view.downloadPdf": "ページを1つの PDF で（.pdf）",
    "view.downloadPdfTitle": "翻訳した同じページを1つの PDF ファイルで（無劣化。マンガのプロジェクトでは右から左に開きます）",
    "cloud.pdfFail": "PDF を作れませんでした：{msg}",
    "cloud.pdfPageBig": "{page} ページは {w}×{h} px です。{mp} メガピクセルを超えるため、PDF としてダウンロードできません",
    "view.downloadZipTitle": "翻訳済みの全ページを PNG 画像にして1つの .zip ファイルで（.cbz と同じページ）",
    "view.deleteTitle": "このプロジェクトを削除",
    "nav.leftNext": "次へ",
    "nav.leftPrev": "前へ",
    "nav.rightPrev": "前へ",
    "nav.rightNext": "次へ",
    "view.dirTitle": "このプロジェクトのページめくり（読書モードにもあり、そこでは D キー）。右から左 = 日本のマンガ本と同じく、左のボタンと ← キーで次のページへ。左から右 = 右のボタンと → キーで次のページへ。変わるのはページめくりだけです。吹き出し（下のセリフ）の順番はプロジェクトを追加したときにページを読む方向で決まりました。それを変えるにはプロジェクトをもう一度追加してください。",
    "view.side": "並べて表示",
    "view.tr": "翻訳",
    "view.src": "原画",
    "view.boxes": "テキスト枠",
    "view.boxesTitle": "読み取った文字の番号付きのテキスト枠を表示します（下のセリフにマウスを乗せると強調されます）",
    "view.read": "読書モード",
    "view.save": "ダウンロード",
    "view.readTitle": "ウィンドウ全体の読書モードで1ページずつ読みます（Alt + R、Esc で閉じる）",
    "view.total": "合計 {t}",
    "view.noPages": "まだページがありません。",
    "view.noPagesDl": "まだページがありません（ダウンロード中）。",
    "view.altSrc": "元のページ",
    "view.altTr": "翻訳したページ",
    "view.capOrig": "{lang}（原文）",
    "view.notYet": "このページはまだ写植されていません…",
    "view.notLettered": "写植されていません（このページの前で作業が止まりました）。",
    "view.afterOk": "このページは、料金をご確認いただいたあとに翻訳されます。",
    "view.failedPage": "このページは処理できませんでした。上のエラーを見てください。",
    "src.toggle": "取得元 · {sum} {arrow}",
    "src.nLinks": "{hosts}（リンク {n} 件）",
    "src.upOne": "アップロードしたファイル {n} 個",
    "src.upMany": "アップロードしたファイル {n} 個",
    "src.none": "保存されたリンクなし",
    "src.noneLong": "このプロジェクトに保存されたリンクはありません。",
    "src.open": "新しいタブで開きます",
    "src.copy": "コピー",
    "src.copyTitle": "このリンクをコピーします",
    "src.edit": "リンクを編集",
    "src.add": "＋ リンクを追加",
    "src.link": "リンク",

    "edit.apply": "反映",
    "edit.applyTitle": "自分のセリフでページを写植し直します",
    "edit.lettering": "写植中…",
    "edit.retranslate": "ページを再翻訳",
    "edit.retranslateTitle": "このページを翻訳モデルで翻訳し直します",
    "edit.reread": "ページを読み直す",
    "edit.rereadTitle": "このページの文字を見つけ直して読み取り、翻訳・消去・写植をし直します",
    "rp.tr.title": "ページを再翻訳",
    "rp.rd.title": "ページを読み直す",
    "rp.tr.warn": "選んだページで編集したセリフは置き換わります。",
    "rp.rd.warn": "選んだページのテキストの検出、翻訳、文字入れをやり直します。編集したセリフは置き換わります。選んだページで手動設定したテキスト枠は失われます。",
    "rp.tr.go": "{n}ページ分を再翻訳",
    "rp.tr.go.one": "{n}ページ分を再翻訳",
    "rp.rd.go": "{n}ページ分を読み直す",
    "rp.rd.go.one": "{n}ページ分を読み直す",
    "langq.ask": "このページの文字は{found}のようです。選択した言語は{chosen}です。",
    "langq.change": "{found}に変更して続ける",
    "langq.keep": "{chosen}のままにする",
    "langq.waits": "回答を待っています",
    "prog.read": "読み始められます",
    "prog.signs": "看板や効果音は引き続き調整しています。",
    "unit.noText": "このページに文字は見つかりませんでした。",
    "unit.notRead": "まだ読み取っていません。",
    "unit.sfx": "効果音",
    "unit.bubble": "吹き出し",
    "unit.caption": "キャプション",
    "unit.whySfx": "効果音（オフ）：チェックを外すと消して翻訳を写植します",
    "unit.whyLow": "文字かどうか不確か（絵かもしれません）：チェックを外すと消して翻訳を写植します",
    "unit.whyKeep": "この部分を元のページのままにします（消しません）",
    "unit.whyArt": "絵の上の文字（このプロジェクトは吹き出しとナレーションのみ翻訳します）：チェックを外すと消して翻訳を写植します",
    "unit.artLeft": "🖼 原画のまま",
    "unit.fontProject": "{font}（プロジェクトのフォント）",
    "unit.size": "文字サイズ",
    "unit.sizeLess": "5 % 小さく",
    "unit.sizeMore": "5 % 大きく",
    "unit.sizeReset": "100 %（自動の大きさ）に戻す",
    "unit.unsure": "不確か",
    "unit.unsureTitle": "吹き出しの外で低い確度で見つかりました",
    "unit.tooLong": "長すぎます",
    "unit.tooLongTitle": "いちばん小さい文字でも収まりません。セリフを短くしてください",
    "unit.pending": "再翻訳中",
    "unit.pendingTitle": "「処理中」で再翻訳を待っています（それまで下のセリフは古いままです）",
    "unit.keep": "原文のまま",
    "unit.nothing": "（読み取れた文字なし）",
    "unit.nothingShort": "（なし）",
    "unit.readHad": "最初の読み取り結果：{text}",
    "unit.corrected": "修正済み",
    "unit.srcEditTitle": "読み取りが間違っているときに{src}を直します。反映すると、直した原文から{dst}のセリフを翻訳し直します（{dst}も自分で変えた場合を除く）。",
    "unit.srcPh": "ページに書かれている{src}の原文",
    "unit.srcEdit": "原文を直す",
    "unit.sizeTitle": "このセリフの文字サイズ（60〜200 %）。100 % = 吹き出しに合う大きさ（写植が選びます。プロジェクトの全セリフで同じ）。100 % より上 = 吹き出しに収まる範囲で大きく（吹き出しをより広く使います）。100 % のときより小さくはなりません。100 % でぎりぎり収まるセリフはそのままです。100 % より下は必ず収まります。",
    "unit.nowPx": "現在 {px} px",
    "unit.fontTitle": "このセリフのフォント。最初の項目 = プロジェクトの写植フォント（プロジェクト追加時に選んだもの）。上の欄に見た目が表示され、反映するとそのフォントでページを写植します。太いフォントや幅の広いフォントは場所をとるので、長いセリフは少し小さくなることがあります。",
    "unit.dirTitle": "このセリフの向き：プロジェクトの設定、縦書き（右から左へ）、横書きから選びます。",
    "unit.dirProject": "プロジェクトの設定",
    "unit.dirProjectIs": "プロジェクトの設定（{dir}）",
    "unit.vertical": "縦書き",
    "unit.horizontal": "横書き",
    "unit.redo": "このセリフを再翻訳",
    "unit.redoOn": "再翻訳（反映時）",
    "unit.redoTitle": "このセリフだけを翻訳モデルで翻訳し直します（ページの他のセリフはそのまま残し、文脈として渡します）。反映で予約され、「処理中」で順番を待ちます。",
    "unit.agentLook": "🤖 AIエージェントが写植",
    "unit.agentLookT": "このセリフはAIエージェントが自分で写植しました（大きさ・フォント・角度・色も独自）。そのまま反映すれば残ります。訳文・向きを変えるか「原文のまま」にすると、このアプリの写植に戻ります。",
    "unit.agentDrawnT": "このセリフはAIエージェントが自分で写植しました（大きさ・フォント・角度・色も独自）。そのまま反映すれば残ります。訳文・大きさ・フォント・向きを変えるか「原文のまま」にすると、このアプリの写植に戻ります。",
    "unit.appLook": "このアプリの写植にする",
    "unit.appLookOn": "このアプリの写植（反映時）",
    "unit.appLookTitle": "AIエージェントの写植の代わりに、このアプリの写植でこのセリフを写植します（反映時）。エージェントが写植するページでは、このセリフは写植済みとして数えられ、エージェントにもあなたの選択が伝わります。",
    "unit.modelLook": "🖌 翻訳モデルが設計",
    "unit.modelLookT": "翻訳モデルが、絵の上のこのセリフの写植（大きさ・フォント・角度・色）を設計し、このアプリが読みやすいか確認しました。そのまま反映すれば残ります。訳文・向きを変えるか「原文のまま」にすると、このアプリの写植に戻ります。",
    "unit.appLookModelTitle": "翻訳モデルの設計の代わりに、このアプリの写植でこのセリフを写植します（反映時）。このセリフは、もう設計し直されません。",

    "keys.head": "読書モードのキー操作",
    "keys.arrows": "プロジェクトの読む向きでページをめくる：<b>右から左</b>（マンガ）は ← = 次、左から右と縦スクロールは → = 次",
    "keys.updown": "↑ = 前のページ、↓ = 次のページ（どのプロジェクトでも。幅に合わせる・縦スクロールではスクロール）",
    "keys.d": "このプロジェクトのページめくり：右から左 ⇄ 左から右（吹き出しの順番は追加したときのまま）",
    "keys.s": "縦スクロール（全ページを縦につなげてスクロール）⇄ 1ページずつ",
    "keys.space": "次 / 前のページ（幅に合わせる・縦スクロールではスクロール）",
    "keys.pgdn": "次 / 前のページ（幅に合わせる・縦スクロールではスクロール）",
    "keys.home": "最初 / 最後のページ",
    "keys.views": "並べて表示 · <span data-k-src>原画</span> · <span data-k-tr>翻訳</span>",
    "keys.w": "ページの大きさ：全体を表示 ⇄ 幅に合わせる",
    "keys.f": "全画面のオン / オフ（バーはすぐに隠れます）",
    "keys.barsK": "バー",
    "keys.bars": "ページをクリックすると表示、もう一度クリックですぐに隠れます。2〜3秒で自動的にも隠れます。キー操作やマウスの動きでは再表示されません",
    "keys.q": "この一覧",
    "keys.esc": "読書モードを閉じる（全画面ではまず全画面を終了）",
    "keys.touchK": "タッチ",
    "keys.touch": "左右にスワイプ",
    "keys.close": "どこかをクリックするとこの一覧を閉じます。",
    "mgr.viewTitle": "1 2 3 キー",
    "mgr.dirTitle": "このプロジェクトのページめくり（D キー）。右から左 = 日本のマンガ本と同じく、← キー、左の ‹ ボタン、右へのスワイプで次のページへ。左から右 = → で次のページへ。変わるのはページめくりだけで、吹き出しの順番はプロジェクトを追加したときに決まりました。",
    "mgr.stripTitle": "S キー：縦スクロール = 全ページを縦につなげて下へスクロール（縦読みマンガ）· ページ = 1ページずつ",
    "mgr.pages": "ページ",
    "mgr.strip": "縦スクロール",
    "mgr.fitTitle": "ページの大きさ（W キー）：ページ全体を画面に収めるか、画面の横幅に合わせます（下へスクロールして読む）",
    "mgr.whole": "全体を表示",
    "mgr.width": "↔ 幅に合わせる",
    "mgr.fullTitle": "F キー",
    "mgr.full": "全画面",
    "mgr.leaveFull": "全画面を終了",
    "mgr.keysTitle": "? キー",
    "mgr.keys": "キー操作",
    "mgr.close": "閉じる（Esc）",
    "mgr.prev": "前のページ",
    "mgr.next": "次のページ",
    "mgr.prevKey": "前のページ（{key}）",
    "mgr.nextKey": "次のページ（{key}）",
    "mgr.sliderTitle": "ドラッグでページへ移動します",
    "mgr.pending": "まだ写植されていないため、元のページを表示しています",
    "mgr.pendingRun": "まだ写植されていません（翻訳中）。元のページを表示しています",
    "flash.rtl": "右から左：← = 次のページ",
    "flash.ltr": "左から右：→ = 次のページ",
    "flash.strip": "縦スクロール：下へスクロールして読みます",
    "flash.pages": "1ページずつ",
    "flash.width": "↔ 幅に合わせる（下へスクロール）",
    "flash.last": "最後のページです",
    "flash.first": "最初のページです",

    "set.save": "保存",
    "set.close": "閉じる",
    "set.hint": "新しいプロジェクトの標準です。プロジェクトごと（このプロジェクトの詳細設定）やセリフごと（セリフ一覧の文字サイズ・フォント・向き）に変えることもできます。",
    "set.newProjects": "新規プロジェクト",
    "set.pairNote": "左右はそれぞれ言語ごとに保存されます。読む方向はページの言語に、文字入れは翻訳先の言語に紐づきます。",
    "set.changed": "変更済み",
    "set.usualBack": "標準に戻す",
    "set.changedList": "標準から変更した項目：",
    "set.into": "翻訳先が{lang}のとき",
    "set.from": "翻訳元が{lang}のとき",
    "set.font": "写植フォント",
    "set.size": "文字サイズ",
    "set.sizeUsual": "{pct} %（標準）",
    "set.direction": "写植の向き（縦書き・横書き）",
    "set.horiz": "左から右への横書きで写植します。",
    "set.honorifics": "敬称（-san、씨 …）",
    "set.readDir": "ページを読む方向",
    "set.strip": "とても縦長のページ（縦読みマンガ）は縦スクロールで開き、上から下へ読みます。",
    "set.vert": "文字は縦書きのこともあり、行は右から左へ読みます。",

    "confirm.stop": "「{title}」を停止しますか？済んだページは残り、あとで再開で続けられます。",
    "confirm.out": "「{title}」を順番待ちから外しますか？再開で戻せます。",
    "confirm.leave": "このページで編集したセリフがまだ反映されていません。破棄して移動しますか？",
    "confirm.retranslate": "このページを翻訳モデルで翻訳し直しますか？このページで編集したセリフは置き換えられます。",
    "confirm.reread": "このページを最初から読み直しますか？翻訳と文字入れももう一度行います。このページでの変更と、手動で設定したテキスト枠は失われます。",
    "confirm.delete": "このプロジェクトをすべてのページごと削除しますか？元に戻せません。",
    "toast.orderFail": "並び順を変えられませんでした：{msg}",
    "toast.orderSaveFail": "並び順を保存できませんでした：{msg}",
    "toast.starFail": "お気に入りを変更できませんでした：{msg}",
    "toast.setSaved": "保存しました。新しいプロジェクトに使われ、追加済みのプロジェクトはそのままです。",
    "toast.saveFail": "保存できませんでした：{msg}",
    "toast.llmStopped": "翻訳モデルを止めました。GPU メモリが解放されました。",
    "toast.loadFail": "プロジェクトを読み込めませんでした：{msg}",
    "toast.badFiles": "画像、.zip/.cbz、.rar/.cbr、.7z/.cb7、.epub、.pdf、.tif/.tiff、.psd/.psb だけを使います。それ以外は外しました。",
    "toast.tooBig": "ファイルが大きすぎます：{name} {size} MB（上限 {max} MB）。このファイルは外しました。",
    "toast.netFail": "サーバーに接続できません。",
    "toast.resumed": "再開しました。「処理中」で確認できます。",
    "toast.noInput": "先にマンガのページをドロップしてください（またはリンクを貼り付けてください）。",
    "toast.noFiles": "先に漫画のページを追加してください。",
    "toast.started": "開始しました。できたページから順に表示されます。",
    "toast.startFail": "開始できませんでした：{msg}",
    "toast.done": "「{title}」が完了しました。",
    "toast.nameEmpty": "プロジェクト名を入力してください（元の名前のままにするには Esc）。",
    "name.left": "残り {n}",
    "name.over": "{n} オーバー",
    "toast.renamed": "名前を「{title}」に変更しました。",
    "toast.renameFail": "名前を変更できませんでした：{msg}",
    "toast.badLink": "ウェブのリンクではありません：{url}（リンクは https:// か http:// で始まります。Esc で元のままにできます）",
    "toast.linkSaved": "リンクを保存しました。",
    "toast.linkRemoved": "リンクを削除しました。",
    "toast.linkFail": "リンクを保存できませんでした：{msg}",
    "toast.srcEmpty": "原文のセリフが空です。その部分をそのままにするには、代わりに「原文のまま」にチェックを入れてください。",
    "toast.queuedOne": "セリフ {n} 件を翻訳し直します（他はそのまま）。そのあとページを写植します。「処理中」で確認できます。",
    "toast.queuedMany": "セリフ {n} 件を翻訳し直します（他はそのまま）。そのあとページを写植します。「処理中」で確認できます。",
    "toast.applied": "編集したセリフでページを写植し直しました。",
    "toast.looksDropped": "AIエージェントが写植したセリフを変更したので、それらはこのアプリが写植します。",
    "toast.applyFail": "反映できませんでした：{msg}",
    "toast.copied": "リンクをコピーしました。",
    "toast.pressCopy": "選択したリンクを Ctrl+C でコピーしてください。",
    "toast.saveDirFail": "読む方向を保存できませんでした：{msg}",
    "toast.noPages": "まだ読めるページがありません。",
    "toast.noFull": "ここでは全画面にできません。F11 で同じことができます。",
    "redo.now": "{page}が順番待ちに入り、いま作業中です。進み具合は「処理中」で確認できます。",
    "redo.ahead": "{page}が順番待ちに入りました（前に {n} 件）。進み具合は「処理中」で確認できます。",
    "redo.starts": "{page}が順番待ちに入り、すぐに始まります。進み具合は「処理中」で確認できます。",

    "srv.restart": "再起動後に再開",
    "srv.stopped": "停止",
    "srv.withLlm": "翻訳モデルで",
    "srv.rereading": "不確かな文字を翻訳モデルで読み直し中",
    "srv.linesAgain": "指定したセリフを再翻訳",
    "srv.loadingModels": "レイアウト・文字認識モデルを読み込み中",
    "srv.reading": "読み取り",
    "srv.erasing": "消去",
    "srv.lettering": "写植",
    "srv.waiting": "待機中：{reason}",
    "srv.gpuOther": "別のプログラムが GPU を使用中です",
    "srv.gpuInUse": "GPU は使用中です",
    "srv.gpuInUseLlm": "GPU は使用中です（翻訳モデル）",
    "srv.gpuOtherLlm": "別のプログラムが GPU を使用中です。終わると翻訳モデルが起動します",
    "srv.gpuPicture": "画像処理が GPU を使用中です。終わると翻訳モデルが起動します",
    "srv.linksOff": "リンクは無効になっています。ページをファイルとして追加してください",
    "srv.notNow": "このプロジェクトはいま作業中です。終わってからもう一度お試しください（または先に停止）",
    "srv.notReady": "このプロジェクトにはまだ写植したページがありません。ページを写植してから、レイヤー付き PSD を書き出してください",
    "srv.notNowEdit": "このプロジェクトはいま作業中です。終わってから編集してください（または先に停止）",
    "srv.pageWaits": "このページは再翻訳または読み直し待ちです。プロジェクトを再開するか、「元に戻す」で取り消してください",
    "srv.noPagesLink": "そのリンクにマンガのページが見つかりませんでした。保護されたビューアの中でしかページを表示しないサイトかもしれません。ページを画像（または zip）として保存し、代わりにドロップしてください。",
    "srv.needVlm": "これらのページには vlm での読み取りが必要ですが、翻訳モデルは画像を受け付けません（llm.vision = false）。この言語の OCR エンジンを入れるか、画像を扱えるモデルを使ってください",
    "srv.giveInput": "リンクかページ画像を指定してください",
    "srv.noPictures": "そのファイルにページ画像がありません（画像、.zip / .cbz、.rar / .cbr、.7z / .cb7、.epub、.pdf、.tif / .tiff、.psd / .psb）",
    "srv.looksText": "これらのページはマンガではなくテキスト文書のように見えます。読み取りで翻訳できる文字がほとんど見つからないかもしれません。そのまま続けることもできます。",
    "srv.giveName": "プロジェクト名を入力してください",
    "srv.nameLong": "プロジェクト名は {max} 文字まで（日本語・中国語・韓国語は {half} 文字まで。アクセント付きの文字は1文字）",
    "srv.stopFirst": "先にプロジェクトを停止してください",
    "srv.noPage": "このプロジェクトにそのページはありません",
    "srv.tooMany": "{n} ページは上限の {max} ページを超えています。プロジェクトを分けてください",
    "srv.cutting": "縦スクロールをページに切り分け中",
    "srv.stripTooMany": "縦スクロールを切り分けると {max} ページを超えます。プロジェクトを分けてください",
    "srv.notLink": "ウェブのリンクではありません：{url}",
    "srv.maxLinks": "リンクは {n} 件までです",
    "srv.ram": "翻訳モデルを読み込むための空きメモリ（RAM）が足りません（空き {free} GB、必要 {need} GB：gpu.min_free_ram_gb）",
    "srv.llmNotInstalled": "翻訳モデルが入っていません：config.toml で {keys} を設定してください",
    "srv.llmStoppedLoading": "翻訳モデルが読み込み中に停止しました：{tail}",
    "srv.llmSlow": "翻訳モデルが4分以内に起動しませんでした：{tail}",
    "srv.llmAnswered": "翻訳モデルが {code} を返しました：{detail}",
    "srv.llmUnreachable": "翻訳モデルに接続できません（{url}）：{reason}",
    "srv.llmGone": "翻訳モデルが応答の途中で停止しました。「再開」を押すと続きから進みます",
    "srv.lineEmpty": "セリフ {k}：原文が空です（その部分をそのままにするには「原文のまま」にチェック）",
    "srv.noLine": "このページにセリフ {k} はありません",
    "srv.lineBlank": "セリフ {k}：訳文が空です",
    "srv.lineLong": "セリフ {k}：訳文が{max}文字を超えています",
    "srv.lineBroken": "セリフ {k}：訳文に不正な文字が含まれています",
    "srv.unitsKeys": "units：使えるのは id、tr、was だけです",
    "srv.unitsOnce": "units：同じセリフは1回だけ指定できます",
    "srv.unitsList": "units：1～{max}件のセリフのリストにしてください",
    "srv.pagesOnce": "pages：同じページは1回だけ指定できます",
    "srv.pagesList": "pages：page と units を持つオブジェクトのリスト（最大{max}件）にしてください",
    "srv.whatKind": "what：replace か names を指定してください",
    "srv.giveEdits": "pages（変更するセリフ）か names（固有名詞の変更）を指定してください",
    "srv.onlyEdits": "送れるのは what、pages、names だけです",
    "srv.nameBad": "固有名詞は1行で1～{max}文字です。",
    "srv.namesFull": "1つのプロジェクトに自分で決められる固有名詞は{max}件までです。",
    "srv.namesShape": "names：set（{原文の表記: 書き方、null または \"\"}）と done（[原文の表記]）を持つオブジェクトにしてください",
    "srv.workerStopped": "{step}中に停止しました（コード {code}）。ページ画像が壊れていないか確認してください。",
    "step.detect": "文字の検出",
    "step.inpaint": "消去",
    "step.typeset": "写植",
    "srv.badPicture": "開けないページ画像があります",
    "srv.notPicture": "{name} は画像ファイルではありません",
    "srv.pdfPageBig": "{page} は大きすぎて PDF でダウンロードできません：{w}×{h} px は {mp} メガピクセルを超えています",
    "srv.noPageExport": "書き出せる完成ページがまだありません",
    "srv.notZip": "{name} は zip ファイルではありません",
    "srv.pageTooBig": "{name} は大きすぎます（1 ページは {mb} MB まで）",
    "srv.pageMegapixels": "{name} はピクセル数が多すぎます（1 ページは {mp} メガピクセルまで。長い縦スクロールは分割してください）",
    "srv.zipTooBig": "{name} は大きすぎます（展開したページの合計が {mb} MB を超えます）",
    "srv.notPdf": "{name} は読める PDF ではありません",
    "srv.notArchive": "{name} は読み込めるアーカイブではありません",
    "srv.archiveLocked": "{name} はパスワードで保護されています（翻訳しません）",
    "srv.epubLocked": "この epub は保護されています（翻訳しません。保護を回避することは一切しません）",
    "srv.epubText": "この epub はマンガではなくテキストの本です（全ページに画像があるわけではありません）",
    "srv.archiveLink": "{name} に入っているのはページ画像ではなくリンクです",
    "srv.archiveNested": "{name} に入っているのはページ画像ではなく別のアーカイブです",
    "srv.archivePath": "{name}：プロジェクトの外のパスを指す項目があります",
    "srv.noLibarchive": "このサーバーでは RAR・7z ファイルを読めません（libarchive が使えません）。画像を .zip にまとめるか、1 枚ずつ送ってください",
    "srv.notEpub": "{name} は epub ファイルではありません",
    "srv.epubBroken": "この epub は読めません（{what} が壊れています）",
    "srv.epubEntity": "この epub は読めません（{what} にエンティティ宣言があります）",
    "srv.epubDtd": "この epub は読めません（{what} に内部サブセット付きの DTD 宣言があります）",
    "srv.archiveFilled": "{name} は項目が多すぎます（アーカイブは {max} 項目まで）",
    "srv.archiveSameName": "{name} に同じ名前の項目が 2 つあります（{entry}）",
    "srv.archiveEmpty": "{name} にページ画像が入っていません",
    "srv.archiveTooBig": "{name} は大きすぎます（アーカイブは {mb} MB まで）",
    "srv.noPsdTools": "{name}：このサーバーでは Photoshop ファイルを読めません（psd-tools が必要です）。ページを PNG・JPEG・TIFF で保存してください",
    "srv.psdMode": "{name} はこのサーバーが読めないカラーモードの Photoshop ファイルです。RGB・CMYK・グレースケールで保存してください",
    "srv.psdFlat": "{name} に統合画像が入っていません（Photoshop で「互換性を優先」をオンにして保存するか、ページを PNG か TIFF で保存してください）",
    "srv.psdDeep": "{name} は 32 ビット/チャンネルの画像です。8 ビットまたは 16 ビット/チャンネルで保存してください",
    "srv.pdfLocked": "{name} はロックされています（パスワードまたはコピー防止）。先に保護を解除して保存してください",
    "srv.decodeTooBig": "ページが大きすぎてこのサーバーで展開できません。もっと小さいページを送ってください",
    "srv.decodeSlow": "ページの展開に {s} 秒以上かかりました。一度に送るファイルを減らすか、小さくしてください",
    "srv.decodeFailed": "ページを展開できませんでした。PNG か JPEG で送ってください",
    "srv.decodeUnreadable": "{name} はここで読めません。.cbz でまとめ直してください",
    "srv.noPoppler": "このサーバーでは PDF ファイルを読めません（poppler-utils がありません）",
    "srv.tooBig": "ファイルが大きすぎます：1ファイル {mb} MB までです",
    "srv.readFiles": "ファイルを読めませんでした：{msg}",
    "srv.findAgain": "文字をもう一度検出中",
    "srv.placeText": "見つけた文字を配置中",
    "srv.page": "ページ {page}：{msg}",
    "srv.letterAgain": "写植のやり直し：{msg}",
    "srv.memoryFull": "ページが大きすぎて GPU のメモリに収まりませんでした",
    "srv.cardFull": "さきほど GPU の空きメモリが足りませんでした。GPU を使っているほかのプログラムを閉じて、もう一度お試しください。何も失われていません",
    "srv.failed": "プロジェクトの処理に失敗しました",
    "srv.textTooLong": "文字が多すぎて、4 つに分けても翻訳モデルに収まりません（1 つ分が約 {tokens} トークン、モデルの {ctx} のうち使えるのは {limit}）。モデルのコンテキストを大きくする（config.toml の llm.ctx）か、ページを 2 つに分けてから、プロジェクトを再開してください",
    "srv.needPicture": "これらのページは翻訳モデルが読み取る必要があり、文字のまとまりごとの画像がモデルに送られますが、このプロジェクトではページ画像を見せない設定です。この言語の読み取り機能を入れる（python tools/install.py）か、「{name}」をオンにしてください",
    "srv.nameTwin": "この名前は別の書き方（大文字・小文字やスペースの違い）ですでに一覧にあります。そちらを変更してください",
    "srv.epubTooBig": "この epub は読めません（{what} が大きすぎます）",
    "srv.epubAllTooBig": "この epub は読めません（中の XML ファイルが合計 {mb} MB を超えています）",
    "srv.stripTooLarge": "縦スクロールが大きすぎて、ページに切り分けられませんでした。プロジェクトを分けるか、ページごとの画像で送ってください",
    "srv.stripSlow": "縦スクロールの切り分けに {s} 秒以上かかりました。プロジェクトを分けるか、ページごとの画像で送ってください",
    "srv.stripFailed": "縦スクロールをページに切り分けられませんでした。プロジェクトを分けるか、ページごとの画像で送ってください",
    "srv.stripBroken": "この縦スクロールの前回の切り分けが途中で止まっていました。元の画像からプロジェクトを作り直してください",
    "srv.boxNoText": "このテキスト枠には文字が入力されておらず、このプロジェクトの翻訳モデルは画像を受け付けません。枠に書かれている文字を入力してください",
    "srv.loading": "モデルを読み込んでいます",
    "srv.shrinking": "大きなページを小さくしています",
    "srv.linkHttp": "リンク先がエラーを返しました（{code}）",
    "srv.linkDown": "リンク先に接続できません",
    "srv.linkOpen": "リンクを開けませんでした",
    "srv.linkPrivate": "このリンクは、このパソコンかプライベートネットワークを指しています",
    "srv.httpOnly": "読めるのは http と https のリンクだけです",
    "srv.notFile": "このリンクはファイルではなくウェブページです。ページをこの端末に保存してファイルとして追加するか、.zip・.cbz・.pdf・画像へ直接リンクしてください",
    "srv.notLinkBare": "ウェブのリンクではありません",
    "srv.linkTooMany": "リンクのページが {max} ページを超えます。プロジェクトを分けてください",
    "cloud.uploadNote": "翻訳する権利のあるページだけを追加してください。海賊版のスキャンは追加できません。プロジェクトは14⁠日間保存されます。その後、アップロードしたものもすべて含めて完全に削除されます。",
    "cloud.sizeLine": "{mp}メガピクセルを超えるページは縮小されます。ダウンロードもそのサイズになります。",
    "cloud.siH2": "Willtoon にログイン",
    "si.sub": "パスワード不要。ログインリンクをメールでお送りします。",
    "si.new": "初めての方は、このメールアドレスでそのまま登録されます。",
    "si.open": "ログイン / 新規登録",
    "si.list": "ログインすると、ここにあなたの漫画が表示されます。",
    "si.title": "Willtoon ログイン / 新規登録",
    "si.perksH": "ご利用のメリット",
    "si.p1": "<b>毎月300クレジット無料。</b>無料分はおひとりにつき1つです。カード登録は不要です。",
    "si.p2": "<b>多くの言語に対応（順次追加予定）</b>。元の吹き出しにそのまま文字入れします。",
    "si.p3": "<b>プライバシー保護：</b>ページはアップロード前にブラウザで暗号化。14⁠日後にプロジェクトとアップロードしたファイルはすべて完全に削除されます。",
    "si.p4": "<span><b>クレジットパックは$2.99から</b>（有効期限5年）。</span>失敗したページはクレジットを消費しません。",
    "si.prices": "料金とクレジット ›",
    "si.where": "アカウントの保存先",
    "cloud.what1": "マンガのページを入れると、同じページを多くの言語から選んだ言語で写植して返します。",
    "cloud.what2": "セリフはすべて直せます。直すとページを写植し直します。",
    "cloud.what3": "プロジェクトは開始日から14⁠日間保管され、その後はアップロードしたファイルもすべて完全に削除されます。",
    "cloud.age": "14歳以上です。",
    "cloud.agree": "<a href=\"legal/terms.html#s1-ja\" target=\"_blank\" rel=\"noopener\">利用規約</a>と<a href=\"legal/terms.html#s3-ja\" target=\"_blank\" rel=\"noopener\">利用ポリシー</a>に同意します。",
    "cloud.dataNote": "アカウントは Supabase（データは韓国のソウル）に保存されます。ウェブサイト、API、暗号化されたファイルは Cloudflare（米国とそのデータセンター）で動き、ページは米国の Modal の GPU で処理され、ログインメールは Resend（東京から）が送ります。詳しくはプライバシーポリシーの第5項をご覧ください。Hy4 Flashでは、ページの画像とその文字は Fireworks にも送られます。",
    "cloud.email": "メールアドレス",
    "cloud.emailPh": "you@example.com",
    "cloud.send": "ログインリンクを送る",
    "cloud.codePh": "6桁のコード",
    "cloud.verify": "ログイン",
    "cloud.acctH2": "アカウント",
    "cloud.signOut": "ログアウト",
    "cloud.terms": "利用規約",
    "cloud.privacy": "プライバシーポリシー",
    "cloud.source": "ソースコード",
    "cloud.refund": "返金ポリシー",
    "cloud.pricing": "料金",
    "cloud.needBoxes": "先に2つの項目にチェックを入れてください。",
    "cloud.needEmail": "先にメールアドレスを入力してください。",
    "cloud.sent": "{email} にログインリンクと6桁のコードを送りました。リンクを開くか、ここにコードを入力してください。",
    "cloud.sendFail": "メールを送れませんでした。少し待ってからもう一度お試しください。",
    "cloud.codeFail": "ログインできませんでした。もう一度試すか、新しいリンクを送ってください。",
    "cloud.codeBad": "コードが違うか、期限が切れています。コードを確認するか、新しいリンクを送ってください。",
    "cloud.linkBad": "ログインリンクの期限が切れています。新しいリンクを送ってください。",
    "cloud.linkElsewhere": "このログインリンクは、ログインを始めたブラウザでしか使えません。そのブラウザで開くか、メールの6桁のコードをその画面に入力してください。",
    "cloud.sendLimit": "短時間にログインメールを送信しすぎました。1分待ってからもう一度お試しください。",
    "cloud.with": "{name} でログイン",
    "cloud.again": "もう一度ログインしてください。",
    "cloud.signedIn": "ログインしました。",
    "cloud.chip": "残り{n}ページ",
    "cloud.chipOne": "残り{n}ページ",
    "cloud.available": "今翻訳できるページ：{n}",
    "cloud.free": "今月残りの無料ページ：{n} / {max}",
    "cloud.credits": "購入したページ：{n}",
    "cloud.freeBack": "{date}に無料ページが{max}ページに戻ります。",
    "cloud.perProject": "1プロジェクト最大{n}ページ、画像1枚{mb} MBまでです。",
    "cloud.buyH": "ページを購入",
    "cloud.pack": "{n}ページ",
    "cloud.once": "1回限りのお支払い",
    "cloud.buyNote": "クレジット（1クレジット = 1ページ）はお支払い後すぐに付与されます。クレジットは本サービスでのみ使用でき、譲渡・換金はできません。決済は当社の販売代理店 Polar（マーチャント・オブ・レコード）が行います。",
    "cloud.buyTerms1": "クレジットの有効期限はご購入から5年です。未使用のクレジットは、ご購入から14日以内なら全額（撤回権）、120日以内なら90%を返金します（韓国のお客様は5年以内）。",
    "cloud.buyTerms2": "使用済みのクレジットは返金できません。失敗したページは課金されません。",
    "cloud.buyTermsLink": "返金ポリシー ›",
    "cloud.who": "{email} でログイン中",
    "cloud.noneLeft": "残りのページがありません。",
    "cloud.fewLeft": "このプロジェクトは{n}ページですが、残りは{left}ページです。{left}ページ以下に減らすか、無料ページが戻るまでお待ちください。",
    "cloud.buyOr": "下でページを購入するか、ページ数を減らしてください。",
    "cloud.buySoon": "ページの追加購入は、まだご利用いただけません。",
    "cloud.payFail": "支払い画面を開けませんでした：{msg}",
    "cloud.upFile": "{name}：{pct}%（ファイル{i}/{n}）",
    "cloud.upFail": "{name} をアップロードできませんでした。もう一度お試しください。",
    "cloud.upLeave": "プロジェクトをまだアップロードしています。いま離れると、アップロードは止まります。このまま離れますか？",
    "cloud.zipping": "ページをまとめています（{i}/{n}）…",
    "cloud.zipFail": "ファイルを作れませんでした：{msg}",
    "cloud.zipNone": "このプロジェクトにはまだダウンロードできる完成ページがありません。",
    "cloud.zipBusy": "別のダウンロードを準備中です。終わってからもう一度お試しください。",
    "keep.h": "漫画ができました。",
    "keep.until": "{date} まで保存され、その後削除されます。それまでに修正を済ませて、ダウンロードしてください。",
    "keep.soon": "保存されるのは短い間だけで、その後削除されます。今ダウンロードし、修正は早めに済ませてください。",
    "keep.more": "ほかに完成したプロジェクトが{n}件あります。いつ削除されるかは一覧に表示されます。",
    "keep.more.one": "ほかに完成したプロジェクトが{n}件あります。いつ削除されるかは一覧に表示されます。",
    "keep.download": "今ダウンロード（.cbz）",
    "keep.later": "あとで",
    "keep.read": "読む",
    "keep.card": "{date} に削除",
    "keep.cardSoon": "保存は一定期間のみ",
    "keep.inDays": "あと{n}日で削除",
    "keep.inDays.one": "あと{n}日で削除",
    "keep.inHours": "あと{n}時間で削除",
    "keep.inHours.one": "あと{n}時間で削除",
    "keep.inMinutes": "あと{n}分で削除",
    "keep.inMinutes.one": "あと{n}分で削除",
    "keep.inNow": "削除中",
    "keep.badge3": "3日後に削除",
    "keep.badge2": "2日後に削除",
    "keep.badge1": "明日削除",
    "keep.badge0": "今日削除",
    "keep.banner": "赤く表示されているプロジェクトは3日以内に削除されます。残しておきたいものをダウンロードしてください。",
    "cloud.applying": "編集したセリフで写植しています。まもなくページが変わります。",
    "cloud.noAnswer": "応答が返ってこなかったため、処理されたかどうかまだわかりません。もう一度お試しください。同じ依頼が二重に実行・請求されることはありません。",
    "cloud.didArrive": "先ほどの依頼は届いていました。二重に実行・請求されることはありません。",
    "cloud.arrivedFirst": "ひとつ前の依頼は届いていました。先に結果を確認してから、今回の依頼を送ってください。",
    "srv.largerThan": "{name} は {mb} MB より大きいです",
    "srv.perPlan": "{n}ページは今のプランの1プロジェクト上限{max}ページを超えます。プロジェクトを分けてください",
    "srv.anotherRunning": "別のプロジェクトを翻訳中です。終わってからこのプロジェクトを始めてください",
    "srv.manyRunning": "{n}件のプロジェクトを翻訳中です。どれかが終わってから始めてください",
    "srv.whoTranslated": "{page} ページはすでにこのアプリで翻訳されています。セリフにチェックを付けてAIエージェントにやり直してもらうか、ページを再翻訳してください。",
    "srv.finishOff": "「このアプリで残りを仕上げる」は、このアプリの設定でオフになっています（config.toml）。",
    "srv.styleOff": "スタイルメモは、このアプリの設定でオフになっています（config.toml）。",
    "srv.manyRunning.one": "{n}件のプロジェクトを翻訳中です。終わってから始めてください",
    "srv.tooQuick": "短時間にプロジェクトを開始しすぎました。1分待ってからもう一度お試しください",
    "srv.waitUploads": "アップロードの完了待ち",
    "srv.starting": "開始中",
    "srv.noStart": "プロジェクトが開始されませんでした。「再開」を押してもう一度お試しください",
    "srv.uploadLate": "アップロードが時間内に終わりませんでした。プロジェクトをもう一度追加してください",
    "srv.noNews": "プロジェクトが止まりました。「再開」を押すと続きます",
    "srv.notNowCloud": "このプロジェクトはいま作業中です。終わってからもう一度お試しください",
    "turn.rtl": "ページめくり：右から左",
    "turn.ltr": "ページめくり：左から右",
    "state.upCut": "アップロード未完了",
    "view.upCut": "このプロジェクトのアップロードが終わっていません。ページが閉じられたか、接続が切れたか、時間がかかりすぎました。プロジェクトをもう一度追加し、これは削除してください。回線が遅い場合は、小さいファイルにするとうまくいきやすくなります。",
    "pf.save": "あとで続けるために保存",
    "pf.saveTitle": "プロジェクト全体を1つの .willtoon ファイルに保存します。あとで willtoon.com や自分のPCで開いて続きから再開できます。",
    "pf.running": "翻訳が終わるまで待つか、先に停止してください",
    "pf.wait": "翻訳が終わるまでお待ちください",
    "pf.saving": "保存中…",
    "pf.savingPct": "保存中… {pct}%",
    "pf.opening": "{name} を開いています… {pct}%",
    "pf.checking": "{name} を確認中…",
    "pf.opened": "プロジェクトを開きました",
    "pf.drop": "ページ画像、または .zip・.cbz・.rar・.cbr・.7z・.cb7・.epub・.pdf・.tif・.tiff・.psd・.psb、あるいは保存したプロジェクトを続ける .willtoon ファイルをここにドロップ（クリックか Enter で選択）",
    "pf.banner": "赤く表示されているプロジェクトは3日以内に削除されます。あとで続けるには、.willtoon ファイルを保存してください。ほかのダウンロードには完成したページだけが入ります。",
    "pf.badKind": "{name} は Willtoon のプロジェクトファイルではないか、破損しています。",
    "pf.badDamaged": "{name} を開けませんでした。破損しているか不完全です。プロジェクトを保存し直してから新しいファイルを開いてください。",
    "pf.badNewer": "{name} を開けませんでした。より新しいバージョンの Willtoon で保存されたファイルです。",
    "pf.badOurs": "{name} を開けませんでした。こちら側で問題が発生しました。もう一度お試しください。",
    "pf.badSlow": "{name} を開けませんでした。時間がかかりすぎました。あとでもう一度お試しいただくか、自分のPCで開いてください。",
    "pf.badChanged": "{name} を開けませんでした。読み込み中にファイルが変更されました。もう一度お試しください。",
    "pf.badRead": "{name} を開けませんでした。このブラウザでは読み込めません。",
    "pf.badToday": "{name} を開けませんでした。本日はすでにプロジェクトファイルを {max} 件開いています。次のファイルは{when}から開けます。",
    "pf.openFail": "{name} を開けませんでした：{msg}",
    "pf.saveFail": "プロジェクトを保存できませんでした：{msg}",
    "pf.noHistory": "元に戻す履歴は以前ほどさかのぼれません。それ以外は元のままです。",
    "pf.noFont": "このプロジェクトのフォントはここでは使えません。新しく入れる文字には標準フォントが使われます。完成済みのページはそのままです。",
    "pf.noModel": "このプロジェクトの翻訳モデルはここでは使えません。新しい翻訳には標準のモデルが使われます。",
    "view.noPagesPrep": "まだページがありません（準備中）。",
    "view.deleteBusy": "削除：このプロジェクトの完了後にできます",
    "view.noteParen": "（{note}）",
    /* hosted */
    // 鍵をかけたクラウド（web/keys.js, web/cloud.js; CONTRACT §5.2）
    /* /hosted */
    "brand.slogan": "",
    "cloud.promise": "原稿はアップロード前にブラウザで暗号化され、保存中も暗号化されたままです。原稿を開くのは、ご依頼の処理中だけ、Modal 上の当社自身のジョブのメモリ内のみです。開くのはGPUジョブ、または非表示・表示・削除・元に戻す・やり直すなど、ページに文字入れをしない軽い操作では同じ鍵を使う小さなCPUタスクで、処理が終われば消去します。例外は、翻訳モデルの Hy4 Flashをお選びになった場合だけです。そのときはページの画像とその文字が Fireworks の API に送られ、Fireworks は当社のためだけにそれらを処理します（学習に使わない・保持しないという約束：Fireworks のプライバシーポリシー）。内容のログは残さず、学習にも使いません。原稿を扱うコードはすべて公開しており、サーバーを信頼したくない場合は同じアプリをご自身のPCで動かせます。",
    "cloud.howCheck": "確認する方法",
    "cloud.whatIs": "Willtoonとは？",
    "cloud.security": "セキュリティ",
    "cloud.sealFile": "{name}：準備しています…{pct}%（ファイル{i}/{n}）",
    "cloud.fileFail": "ファイルを読み込めませんでした（{status}）。ページを再読み込みして、もう一度お試しください。",
    "about.title": "このページのバージョン",
    "about.page": "このページ：{build}",
    "about.gpu": "翻訳機能（最後にプロジェクトを開いたとき）：{build}",
    "about.gpuNone": "完成したプロジェクトを開くと、翻訳機能のバージョンがここに表示されます。",
    "about.key": "依頼はGPUジョブの鍵 {kid} で暗号化されます。この鍵はこのページのリリース（pipeline_keys.json）に固定されています。",
    "about.keyNone": "サービスが示す鍵は、このページに固定された鍵ではありません。依頼は送れません。ページを再読み込みしてください。",
    "pw.h": "ほかの端末で漫画を開く",
    "pw.notSignIn": "ログイン用ではありません。ほかの端末で漫画を開くためのパスワードです。",
    "pw.why": "12文字以上にしてください。当社がこのパスワードを見ることはありません。忘れると、漫画はこのブラウザでしか開けず、ブラウザのデータを消去すると開けなくなります。",
    "pw.setWhy": "パスワードを決めて、ほかのスマートフォンやパソコンで入力してください。",
    "pw.setOnly": "パスワードがないと、漫画はこのブラウザでしか開けず、ブラウザのデータを消去すると開けなくなります。",
    "pw.codeOnly": "パスワードがない場合、ほかの端末で漫画を開くには鍵のファイルが必要です。",
    "pw.setDone": "ほかのスマートフォンやパソコンで、このパスワードを入力してください。",
    "pw.setBare": "以前の漫画は、このブラウザでのみ開けます。鍵のファイルを保存してありますか？パスワードを変更するときに追加すると、ほかの端末でも開けます。",
    "pw.typeWhy": "パスワードを一度入力すると、すべての漫画がこのブラウザで開きます。ここで作る漫画も、ほかの端末で開けます。",
    "pw.choose": "パスワードを決める",
    "pw.change": "パスワードを変更",
    "pw.type": "パスワードを入力",
    "pw.chooseNew": "新しいパスワードを決める",
    "pw.l1": "新しいパスワード",
    "pw.l2": "同じパスワードをもう一度",
    "pw.save": "保存",
    "pw.short": "パスワードは{n}文字以上にしてください。",
    "pw.differ": "2つのパスワードが一致しません。",
    "pw.weak": "このパスワードは推測されやすいです。互いに関係のない単語をいくつか並べてください。",
    "pw.saved": "パスワードを保存しました。ほかの端末でログインして、このパスワードを入力してください。",
    "pw.oldL": "これまでのパスワード",
    "pw.oldLP": "これまでのパスワード（またはパスフレーズ）",
    "pw.skip": "わからない場合は、空欄のままにしてください。今ここにある漫画は引き続きこのブラウザでのみ開け、新しい漫画は新しいパスワードで開けます。",
    "pw.skipOther": "わからない場合は、空欄のままにしてください。新しいパスワードでこのブラウザの漫画は開けますが、別のブラウザの漫画は開けません。",
    "pw.shut": "まだここで開けない漫画があります。",
    "pw.shutType": "パスワードを入力すると、漫画がここで開きます。",
    "pw.shutStore": "このブラウザに保存した情報を読み取れないため、漫画が開きません。ページを再読み込みするか、パスワードで開いてください。",
    "pw.shutReload": "このブラウザに保存した情報を読み取れないため、漫画が開きません。ページを再読み込みしてください。",
    "pw.openHere": "ここで開く",
    "pw.openH": "漫画をここで開く",
    "pw.typeL": "パスワードを入力してください",
    "pw.typeLP": "パスワード（またはパスフレーズ）を入力してください",
    "pw.open": "開く",
    "pw.forgot": "お忘れですか？漫画を作ったブラウザで設定を開き、新しいパスワードを決めてください。そのブラウザのデータを消去した場合は、もう開けません。",
    "pw.none": "漫画を作ったブラウザで設定を開き、パスワードを決めてください。それからここに戻り、もう一度「ここで開く」を押してください。",
    "pw.there": "漫画を作ったブラウザで設定を開くと、ここでも開く方法が表示されます。",
    "pw.cleared": "このブラウザで作ったあとに、ブラウザのデータを消去しましたか？その場合は、もう開けません。",
    "pw.bad": "このパスワードでは漫画を開けません。確認して、もう一度お試しください（大文字と小文字は区別されます）。",
    "pw.boxBad": "漫画を開けませんでした。ページを再読み込みして、もう一度お試しください。",
    "pw.opened": "すべての漫画がここで開けるようになりました。",
    "pw.later": "ほかの端末では、まだこのブラウザの漫画を開けません。「開く」を押して、もう一度お試しください。",
    "pw.partly": "一部の漫画がここで開けるようになりました。残りについては、上の案内をご覧ください。",
    "pw.partlyType": "一部の漫画がここで開けるようになりました。残りを開くには、パスワードを入力してください。",
    "pw.changed": "その間に、別の端末でパスワードが変更されました。新しいパスワードを入力してください。",
    "pw.codeLink": "鍵のファイルを保存してあります",
    "pw.thereFile": "鍵のファイルを保存してありますか？そのファイルで、以前の漫画をここで開けます。ない場合は、漫画を作ったブラウザで開けます。",
    "pw.codeForgot": "お忘れですか？漫画を作ったブラウザで設定を開き、新しいパスワードを決めてください。鍵のファイルで開くこともできます。",
    "pw.codeL": "鍵のファイルに書かれたコード",
    "pw.fresh": "新しく始める",
    "pw.freshH": "新しく始めますか？",
    "pw.fresh1": "ここで開けない漫画{n}作品が完全に削除されます。まだ開けるブラウザからも削除されます。ここで開ける漫画、クレジット、アカウントはそのまま残ります。",
    "pw.fresh1.one": "ここで開けない漫画{n}作品が完全に削除されます。まだ開けるブラウザからも削除されます。ここで開ける漫画、クレジット、アカウントはそのまま残ります。",
    "pw.keep": "残す",
    "pw.keep.one": "残す",
    "pw.del": "削除する",
    "pw.del.one": "削除する",
    "pw.far": "別のブラウザの漫画：{n}作品",
    "pw.far.one": "別のブラウザの漫画：{n}作品",
    "pw.farFirst": "最初の漫画は{date}に削除されます",
    "pw.freshed": "完了しました。以前の漫画を削除しました。",
    "pw.offer": "パスワードを決めると、どの端末でも漫画を開けます。ない場合は、このブラウザでのみ開けます。",
    "pw.week": "パスワードを決めると、いつでもどの端末でも漫画を開けます。ない場合、1週間アクセスがないとSafariが漫画を忘れます。",
    "pw.weekThis": "パスワードを決めると、いつでもどの端末でも漫画を開けます。ない場合、1週間アクセスがないとこのブラウザが漫画を忘れます。",
    "pw.gone": "これらの漫画はここでは開けません。",
    "kept.back": "まだ反映していない変更 {n} 件が残っています",
    "kept.back.one": "まだ反映していない変更が残っています",
    "kept.go": "続ける",
    "kept.askClose": "今すぐ反映するか、残しておくか、破棄するかを選んでください。残した変更は、このブラウザに最長14日間残ります。",
    "kept.ask": "変更 {n} 件を破棄しますか？",
    "kept.ask.one": "この変更を破棄しますか？",
    "kept.newer": "その間に変わったページ：{pages}。新しいほうのセリフを残し、それより前の変更は使いません。",
    "pw.help": "どうすればよいですか？",
    "pw.goneWhy": "別のブラウザや別の端末で作りましたか？そちらの設定でパスワードを決めてから、ここで入力してください。",
    "pw.goneWeek": "ここで作りましたか？1週間アクセスがないと、このブラウザは漫画を忘れ、もう開けなくなります。新しく始めて、今回はパスワードを決めてください。",
    "pw.noStore": "このブラウザでは、閉じると何も残りません。パスワードがあれば、漫画をまた開けます。",
    "pw.delAcct1": "アカウントを削除しますか？すべてのプロジェクト、パスワード、ログイン情報が削除されます。",
    "key.str_short": "短すぎます：{n}文字以上にしてください。",
    "key.str_weak": "強さ：弱い。長いほど安全です（いくつかの単語）。",
    "key.str_fair": "強さ：ふつう。",
    "key.str_strong": "強さ：強い。",
    "key.or": "または",
    "key.working": "少々お待ちください…",
    "key.codePh": "W1XX-XXXX-…",
    "key.openFile": "鍵のファイルで開く",
    "key.codeLen": "コードは60文字ですが、入力されたのは{n}文字です。抜けや重複がないか確認してください。",
    "key.codeChar": "コードに使われない文字が含まれています。1文字ずつ確認してください。",
    "key.codeNot": "Willtoon の鍵のコードではありません（W1で始まります）。",
    "key.fileHint": "鍵を作ったときに保存した小さなファイル（willtoon-recovery-code-….txt）です。別の端末にある場合は、先にこの端末へコピーしてください。",
    "key.codeSum": "代わりにコードを入力する",
    "key.codeSlip": "どこかの文字が違います（入力ミス）。1文字ずつ確認してください。",
    "key.codeOther": "このコードはこのアカウントに合いません。別のアカウントのコードか、古い鍵のコードです。",
    "key.noFile": "これは鍵のファイルではありません。ファイル名は willtoon-recovery-code で始まります。",
    "key.fileOther": "この鍵のファイルはこのアカウントに合いません。別のアカウントのものか、古いものです。",
    "key.delAcct": "アカウントを削除",
    "key.delAcct2": "本当にアカウントを削除しますか？元に戻せません。",
    "key.delAcctNote": "アカウントを削除すると、すべてのプロジェクト、パスワード、ログイン情報がすぐに削除されます。",
    "del.h": "アカウントを削除する前に",
    "del.now": "すぐに削除されるもの：すべてのプロジェクト、パスワード、設定、ログイン情報。メールアドレスそのものは残しません。元のアドレスがわからない形に変えた値だけを、注文番号とともに12か月間（一部の返金のあとはそれより長く）保存します。無料クレジットの付与を1回だけにし、返金による利用制限を引き継ぐためです。詳しくはプライバシーポリシーをご覧ください。",
    "del.kept": "法律により{years}年間保管されるもの：購入（{purchases}件）、購入したクレジットを使ったプロジェクト（{projects}件）、退会時の残高の簡単な記録（日付、注文番号、ページ数、クレジット）。漫画の内容やメールアドレスは含まれません。",
    "del.keptNone": "クレジットを購入していないため、購入の記録は残りません。",
    "del.noCredits": "購入済みのクレジットは残っていません。",
    "del.hist": "先にクレジット履歴をダウンロードできます（CSVファイル）。削除後は見られません。",
    "del.busy": "まだ処理中のプロジェクトがあります。終わるとアカウントを削除できます。",
    "del.go": "今すぐアカウントを削除",
    "del.keep": "アカウントを残す",
    "cloud.siCheckWait": "簡単な確認を読み込んでいます…",
    "cloud.siCheckNeed": "先に上の簡単な確認を完了してください。",
    "cloud.siCheckLoad": "確認を読み込めませんでした。ページを再読み込みして、もう一度お試しください。",
    "cloud.siCheckFail": "確認を通過できませんでした。もう一度確認してから、再度送信してください。",
    "acct.freeBlock.mailbox": "このアカウントには無料クレジットがありません。このメールアドレスの別のアカウントで、すでに受け取っています。購入したクレジットは通常どおり使えます。",
    "acct.freeBlock.disposable": "この種類のメールアドレスには無料クレジットがありません。購入したクレジットは通常どおり使えます。",
    "acct.freeBlock.ip": "今はこのアカウントに無料クレジットがありません。同じネットワークから新しいアカウントがいくつも作られたためです。毎日あらためて確認します。購入したクレジットは通常どおり使えます。",
    "acct.freeBlock.no_mail": "このアカウントは無料クレジットの対象外です：メールアドレスが登録されていません。購入したクレジットは通常どおり使えます。",
    "acct.payBlock.refunds": "{date}まで、クレジットの購入とプロジェクトの新しい処理の開始はできず、無料クレジットもありません。使用済みのクレジットの分まで返金された購入が2件あったためです（このアカウント、または同じメールアドレスの以前のアカウント）。プロジェクトを開くこととダウンロード、未使用の購入済みクレジットの返金請求、アカウントの削除はこれまでどおりできます。",
    "acct.payBlock.dispute": "このアカウントのご購入のひとつに申し立てられたチャージバックの紛争が終了するまで（販売代理店から紛争終了の通知がない場合は最長{days}日間）、クレジットを購入できません。そのご購入の未使用クレジットは回収されました。チャージバックが取り下げられた場合または認められなかった場合は戻ります。",
    "acct.refused": "今はこのアカウントを利用できません。誤りだと思われる場合は、contact@willtoon.com までお知らせください。",
    "cloud.gpuWait": "順番を待っています",
    "hist.btn": "クレジット履歴",
    "hist.fail": "クレジット履歴をダウンロードできませんでした：{msg}",
    "crypt.wrong_key": "このプロジェクトは、作成したブラウザでのみ開けます。",
    "crypt.auth": "ファイルを正しく読み込めませんでした。ページを再読み込みしてください。",
    "crypt.bad_format": "ファイルを正しく読み込めませんでした。ページを再読み込みしてください。",
    "crypt.truncated": "ファイルを最後まで読み込めませんでした。ページを再読み込みしてください。",
    "crypt.bad_params": "このページでは、パスワードで漫画を開けませんでした。ページを再読み込みして、もう一度お試しください。",
    "crypt.bad_args": "ページの準備がまだできていません。再読み込みして、もう一度お試しください。",
    "crypt.bad_code": "このコードは読めません。1文字ずつ確認してください。",
    "crypt.too_large": "プロジェクトが大きすぎて、一度に処理できません。分けてください。",
    "crypt.no_storage": "このブラウザでは、閉じると何も残りません（プライベートウィンドウ、またはサイトデータが無効です）。通常のウィンドウをお使いください。",
    "crypt.unpinned_key": "Willtoonが更新されたため、何も送信していません。ページを再読み込みして、もう一度お試しください。",
    "crypt.stale": "このプロジェクトの古い版が届いたため、使いませんでした。少ししてからもう一度取りに行きます。",
    "crypt.other": "うまくいきませんでした。ページを再読み込みして、もう一度お試しください。",
    "code.unknown": "うまくいきませんでした。ページを再読み込みして、もう一度お試しください。また起きる場合は、このコードをお知らせください：{code}",
    "code.bad_json": "うまくいきませんでした。ページを再読み込みして、もう一度お試しください。",
    "code.body_too_large": "一度に送るデータ量が多すぎます（最大{max_kb}KB）。分けて送信してください。",
    "code.bad_setting": "受け付けられない設定値があります。別の値を選んでください。",
    "code.bad_options": "受け付けられないプロジェクト設定があります。選択を確認して、もう一度お試しください。",
    "code.bad_language_pair": "この言語の組み合わせは使えません。別の組み合わせを選んでください。",
    "code.bad_font": "このフォントはその言語では使えません。別のフォントを選んでください。",
    "code.bad_direction": "この写植の向きはその言語では使えません。",
    "code.bad_size": "文字サイズは{min}から{max}の間にしてください。",
    "code.links_off": "ここではリンクは使えません。ページをファイルで追加してください。",
    "code.no_files": "ファイルが指定されていません。ページの画像か、.zip / .cbz / .rar / .cbr / .7z / .cb7 / .epub / .pdf / .tif / .tiff / .psd / .psb ファイルを追加してください。",
    "code.bad_file_size": "ファイルのサイズが正しくありません。もう一度追加してください。",
    "code.file_too_large": "ファイルが大きすぎます。その種類のファイルは最大{max_mb}MBです。",
    "code.too_many_files": "1プロジェクトのファイルが多すぎます（最大{max}）。プロジェクトを分けてください。",
    "code.project_too_large": "このプロジェクトのファイルは合計が大きすぎます（{mb}MB。現在のプランでは最大{max_mb}MB）。プロジェクトを分けてください。",
    "code.bad_pages": "ページ数が正しくありません。ファイルをもう一度追加してください。",
    "code.too_many_pages": "{pages}ページは、ご利用のプランの1プロジェクト{max}ページを超えています。プロジェクトを分けてください。",
    "code.no_pages_left": "残りのページがありません。来月の無料ページを待つか、ページを購入してください。",
    "code.not_enough_pages": "{pages}ページありますが、残りは{available}ページです。ページを減らしてください。",
    "code.not_enough_pages.one": "{pages}ページありますが、残りは{available}ページです。ページを減らしてください。",
    "code.pages_held": "翻訳中のプロジェクトがページを確保しています。終了すると使わなかった分が戻ります。終わってから始めてください。",
    "code.continue_needs_credits": "先月に始めたプロジェクトなので、今月の無料ページは残りに使えません。再開するには購入したページが必要です。",
    "code.not_finished": "このプロジェクトはまだ終わっていません。先に「再開」で仕上げてから、ページを直してください。",
    "code.page_waiting": "このページは「ページを再翻訳」か「ページを読み直す」を待っています。再開でプロジェクトを続けるか、元に戻すで取り消してください。",
    "code.too_many_tasks": "本日分のタスク（開始・再開・編集・再翻訳・読み直し、合わせて {max} 回まで）を使い切りました。UTCの午前0時にリセットされます。元に戻す・やり直しと、ページの非表示・表示・削除は数えないため、引き続き使えます。",
    "code.too_many_moves": "本日分の無料の変更（元に戻す・やり直し、ページの非表示・表示・削除、名前、スタイルメモ。合わせて {max} 回まで）を使い切りました。UTCの午前0時にリセットされます。",
    "code.undo_paused": "この手順は今は元に戻せません。何も変更されず、料金もかかっていません。",
    "code.move_letters": "直前の「元に戻す」または「やり直し」はまだ反映されていません。何も変更されず、料金もかかっていません。もう一度押してください。無料です。",
    "code.account_closed": "このアカウントは削除されました。ご利用には新しく登録してください。",
    "code.purchase_blocked": "このアカウントでは現在クレジットを購入できません。理由はアカウント欄の案内をご覧ください。",
    "code.refund_block": "今はプロジェクトの新しい処理を開始できません。使用済みのクレジットの分まで返金された購入が2件あったためです。いつまでかは、アカウントの下の案内に書いてあります。プロジェクトを開くこととダウンロードはこれまでどおりできます。",
    "code.nothing_to_continue": "このプロジェクトはもう終わっています。再開する残りはありません。",
    "code.too_many_pending": "この 24 時間に追加して開始していないプロジェクトが{pending}件あります（最大{max}件）。どれかを開始するか、時間をおいて追加してください。",
    "code.bad_key": "うまくいきませんでした。プロジェクトをもう一度追加してください。",
    "code.bad_title": "名前が長すぎます。もっと短い名前にしてください。",
    "code.key_exists": "このプロジェクトはすでにあります。ページを再読み込みしてください。",
    "code.wrong_account_key": "少し前に、別の端末でアカウントの情報が変わりました。もう一度お試しください。",
    "code.no_key": "このプロジェクトは最後まで追加されていません。もう一度追加してください。",
    "code.upload_incomplete": "アップロードが時間内に終わりませんでした。プロジェクトをもう一度追加してください。",
    "code.uploads_missing": "{missing}件のファイルが届いていません。プロジェクトをもう一度追加してください。",
    "code.uploads_missing.one": "{missing}件のファイルが届いていません。プロジェクトをもう一度追加してください。",
    "code.upload_too_large": "アップロードしたファイルが大きすぎます（最大{max_mb}MB）。",
    "code.started_already": "このプロジェクトはもう開始しています。",
    "code.not_started": "このプロジェクトはまだ開始していません。アップロードが途切れた場合は、もう一度追加してください。",
    "code.busy": "このプロジェクトは今処理中です。終わってからもう一度お試しください。",
    "code.jobs_at_once": "あなたのプロジェクトが{running}件処理中です（同時に最大{max}件）。どれかが終わってから開始してください。",
    "code.bad_envelope": "うまくいきませんでした。ページを再読み込みして、もう一度お試しください。",
    "code.envelope_too_large": "1回の依頼の量が多すぎます。一度に直すセリフを減らしてください。",
    "code.envelope_key": "Willtoonが更新されました。ページを再読み込みして、もう一度お試しください。",
    "code.envelope_mismatch": "うまくいきませんでした。ページを再読み込みして、もう一度お試しください。",
    "code.envelope_expired": "時間がかかりすぎました。端末の時計を確認して、もう一度お試しください。",
    "code.envelope_future": "端末の時計が進んでいるようです。時計を確認して、もう一度お試しください。",
    "code.envelope_reused": "この依頼はすでに送られています。二重に実行・請求されることはありません。",
    "code.project_moved": "このページで読み込んだあとにプロジェクトが変更されたため、何も送信・請求されていません。最新の内容を表示しました。変更がまだ必要な場合は、もう一度送ってください。",
    "code.no_project": "このプロジェクトはもうありません（削除されたか、14日を過ぎました）。",
    "code.no_file": "このファイルはもうありません（削除されたか、14日を過ぎました）。",
    "code.no_keybox": "このアカウントには、ほかの端末用のパスワードがまだありません。",
    "code.not_found": "見つかりません。ページを再読み込みしてください。",
    "code.no_stop": "ここでは停止できません。プロジェクトは自動的に終わります。",
    "code.no_download": "ここではサーバーからのダウンロードは使えません。ページの「.cbz をダウンロード」を使ってください。",
    "code.bad_account_id": "受け付けられませんでした。ページを再読み込みして、もう一度お試しください。",
    "code.bad_keybox": "パスワードを保存できませんでした。もう一度お試しください。",
    "code.account_key_exists": "このアカウントは、すでに別のブラウザで使われています。ページを再読み込みしてください。",
    "code.keybox_wrong_key": "パスワードを保存できませんでした。ページを再読み込みして、もう一度お試しください。",
    "code.account_busy": "今処理中のプロジェクトがあります。終わってからもう一度お試しください。",
    "code.keybox_changed": "その間に、別の端末でパスワードが変更されました。ページを再読み込みして、もう一度お試しください。",
    "code.box_needed": "その間に、プロジェクトに変更がありました。ページを再読み込みして、もう一度お試しください。",
    "code.list_changed": "その間に、プロジェクトに変更がありました。何も削除していません。確認してから、もう一度お試しください。",
    "code.too_many_keys": "すでに8つのブラウザに漫画があり、これ以上は増やせません。新しい漫画は、そのどれかで作成してください。パスワードを決めてある場合は、先にここで入力してください（設定）。",
    "code.deleting": "このプロジェクトは削除中です。",
    "code.bad_fresh": "何も削除していません。ページを再読み込みして、もう一度お試しください。",
    "code.changed_meanwhile": "同時に別の場所で変更がありました。もう一度お試しください。",
    "code.signin_missing": "もう一度ログインしてください。",
    "code.signin_invalid": "もう一度ログインしてください。",
    "code.signin_guest": "使うには、メールアドレスかアカウントでログインしてください。",
    "code.rate_limited": "短い間に依頼が多すぎます。1分待ってから、もう一度お試しください。",
    "code.rate_limited_starts": "短い間にプロジェクトの開始が多すぎます。1分待ってから、もう一度お試しください。",
    "code.rate_limited_signin": "このネットワークからの試行が多すぎます。1分待ってから、もう一度お試しください。",
    "code.signin_unreachable": "今はログインできません。少ししてから、もう一度お試しください。",
    "code.accounts_not_set_up": "今はログインできません。後でもう一度お試しください。",
    "code.accounts_unreachable": "今はアカウントにつながりません。少ししてから、もう一度お試しください。",
    "code.accounts_error": "アカウントページで問題が起きました。少ししてから、もう一度お試しください。",
    "code.translator_not_set_up": "今は新しいプロジェクトを開始できません。後でもう一度お試しください。",
    "code.crypto_not_set_up": "今は新しいプロジェクトを開始できません。後でもう一度お試しください。",
    "code.translator_unreachable": "今は翻訳機能につながりません。少ししてから、もう一度お試しください。",
    "code.translator_refused": "うまくいきませんでした。少ししてから、もう一度お試しください。",
    "code.store_not_set_up": "今はファイルを保存できません。後でもう一度お試しください。",
    "code.server_error": "うまくいきませんでした。少ししてから、もう一度お試しください。",
    "err.unknown": "うまくいきませんでした（{code}）。▶ 再開を押して、もう一度お試しください。",
    "err.failed": "うまくいきませんでした。再開を押して、もう一度お試しください。",
    "err.envelope": "うまくいきませんでした。▶ 再開を押して、もう一度お試しください。",
    "err.envelope_refused": "うまくいきませんでした。再開を押して、もう一度お試しください。",
    "err.envelope_expired": "さきほど混み合っていました。再開を押して、もう一度お試しください。",
    "err.queue_timeout": "今とても混み合っています。数分後に「再開」を押してください。",
    "err.bad_task": "うまくいきませんでした。プロジェクトをもう一度追加してください。",
    "err.plain_fields": "うまくいきませんでした。ページを再読み込みして、プロジェクトをもう一度追加してください。",
    "err.no_uploads": "ファイルが届きませんでした。プロジェクトをもう一度追加してください。",
    "err.bad_manifest": "ファイルを開けませんでした。プロジェクトをもう一度追加してください。",
    "err.no_project": "このプロジェクトのファイルはもうありません。プロジェクトをもう一度追加してください。",
    "err.sealed_object": "このプロジェクトのファイルを1つ開けませんでした。プロジェクトをもう一度追加してください。",
    "err.memory_full": "プロジェクトが大きすぎて、一度に処理できません。小さなプロジェクトに分けてください。",
    "err.no_memory_folder": "今は開始できませんでした。後でもう一度お試しください。",
    "err.store": "うまくいきませんでした。再開を押して、もう一度お試しください。",
    "err.internal": "うまくいきませんでした。再開を押して、もう一度お試しください。",
    "err.too_many_pages": "1プロジェクトのページ数の上限を超えています。プロジェクトを分けてください。",
    "err.bad_zip": ".zip / .cbz / .rar / .cbr / .7z / .cb7 / .epub ファイルが開けません。ファイルを確認して、プロジェクトをもう一度追加してください。",
    "err.too_big": "圧縮ファイルの中のページが大きすぎるか、ページの合計が大きすぎます。画像を小さくするか、プロジェクトを分けてください。",
    "err.bad_pdf": "PDFが開けません。ファイルを確認して、プロジェクトをもう一度追加してください。",
    "err.bad_picture": "画像ではないファイルがあります。それを外して、プロジェクトをもう一度追加してください。",
    "err.bad_files": "ファイルを読めませんでした。確認して、プロジェクトをもう一度追加してください。",
    "err.no_pages": "ファイルにページの画像がありません。画像、.zip / .cbz / .rar / .cbr / .7z / .cb7 / .epub、.pdf、.tif / .tiff、.psd / .psb を追加してください。",
    "err.no_reader": "このページには、使えない言語の読み取りモデルが必要です。別の元の言語を選んでください。",
    "err.bad_options": "受け付けられないプロジェクト設定があります。別の選択でプロジェクトをもう一度追加してください。",
    "err.setup": "この種類のファイルは今は使えません。画像か .zip でお試しください。",
    "err.translator": "今回は翻訳がうまくいきませんでした。再開を押して、もう一度お試しください。",
    "err.memory": "一度に処理するには多すぎました。再開を押して、もう一度お試しください。",
    "err.busy": "このプロジェクトはすでに処理中でした。終わってからもう一度お試しください。",
    "err.no_such_page": "そのページはこのプロジェクトにありません。ページを再読み込みしてください。",
    "err.bad_edit": "直したセリフが受け付けられませんでした。確認して、もう一度「反映」を押してください。",
    "err.upload_incomplete": "アップロードが時間内に終わりませんでした。プロジェクトをもう一度追加してください。",
    "err.not_picked_up": "プロジェクトが開始されませんでした。再開を押して、もう一度お試しください。",
    "err.no_news": "プロジェクトが止まりました。「再開」を押すと続きます。",
    "err.who_translated": "このページはすでにこのアプリが翻訳したので、このアプリの担当のままです。行にチェックを付けてAIエージェントにやり直してもらうか、ページを再翻訳してください。",
    "err.not_available": "この機能はこのサービスではオフになっています。",
    "note.opening": "ページを準備しています",
    "note.waiting": "順番を待っています",
    "note.loading": "準備しています",
    "note.cutting_strip": "縦スクロールをページに切り分けています",
    "note.shrinking": "大きなページを小さくしています",
    "note.reading_model": "詳しく見ています",
    "note.reading_again": "読みにくい文字をもう一度見ています",
    "note.lines_again": "セリフに再度印を付けました",
    "note.interrupted": "中断の後に再開しました",
    "note.stopped": "停止しました",
    "note.other": "作業中",
    "note.waiting_uploads": "アップロードを待っています",
    "note.starting": "開始しています",
    "note.await_choose": "ページごとに誰が訳すかを選んでください",
    "note.await_agent": "AIエージェントを待っています",
    "note.await_me": "あなたの翻訳を待っています",
    "note.await_both": "あなたとAIエージェントを待っています",
    "del.refundsLink": "返金ポリシー",
    "del.paid": "使っていない購入済みのクレジットが{n}クレジットあります。今返金した場合に各ご購入で戻る金額は下のとおりです。",
    "del.paidNone": "使っていない購入済みのクレジットが{n}クレジットあります。",
    "del.forfeit": "このうち{n}クレジットはご購入から{rdays}日を過ぎているため、返金されません。アカウントを削除すると失われます。使い続けるにはアカウントを残してください。",
    "del.refundMeans": "返金して退会すると、上の金額がお支払いに使った方法に{days}営業日以内に戻ります。",
    "del.noRefundMeans": "返金せずに削除しても、あとから領収書の注文番号で返金を請求できます（{refunds}を参照）。期限はご購入から{rdays}日まで、韓国でのご購入は{years}年までです。",
    "del.free": "無料のクレジットは削除され、返金されません。",
    "del.freeN": "無料のクレジット（{n}）は削除され、返金されません。",
    "del.refundGo": "返金して退会",
    "del.noRefundGo": "返金せずに退会",
    "lot.order": "注文番号",
    "lot.unused": "{of}クレジットのうち未使用{n}クレジット",
    "lot.full": "全額返金",
    "lot.fee": "{pct}%",
    "lot.amount": "{amount}を返金（{kind}）",
    "lot.priceUnknown": "金額は当方で確認します（{kind}）",
    "lot.jp": "返金されません：日本でのご購入（資金決済法）",
    "lot.past12": "返金されません：ご購入から{rdays}日を過ぎています",
    "lot.total": "合計：{amounts}",
    "lot.unknownNote": "価格を記録する前のご購入です。当方で価格を確認し、同じように返金します。",
    "lot.jpNote": "このうち{n}クレジットは日本でのご購入です。資金決済法により払戻しが制限されるため、返金されません。",
    "lot.past12Note": "このうち{n}クレジットはご購入から{rdays}日を過ぎているため返金されませんが、有効期限まではお使いいただけます。",
    "cloud.freeCredits": "無料クレジット：{n}（先に使われ、返金されません）",
    "exp.chip": "{date}に{n}ページ失効",
    "exp.line": "購入したページのうち{n}ページが{date}に失効します（あと{days}日）。それまでに使うか、下から返金を受けてください。",
    "exp.lineToday": "購入したページのうち{n}ページが今日（{date}）失効します。使うか、下から返金を受けてください。",
    "rf.btn": "未使用の購入済みクレジットを返金…",
    "rf.h": "未使用の購入済みクレジットを返金",
    "rf.line": "{n}クレジット、{date}",
    "rf.line.one": "{n}クレジット、{date}",
    "rf.back": "{amounts}が返金されます",
    "rf.rules": "ご購入から{days}日以内は全額、その後{rdays}日目までは{back}%を返金します（韓国は{years}年）。",
    "rf.details": "詳細",
    "rf.none": "未使用のクレジットが残っているご購入はありません。",
    "rf.payout": "クレジットはすぐに残高から差し引かれます。お金はお支払いに使った方法に{days}営業日以内に戻ります。",
    "rf.busy": "まだ処理中のプロジェクトがあります。終わってから返金をお申し込みいただけます。",
    "rf.tickOne": "ご購入を1つ以上チェックしてください。",
    "rf.go": "返金する",
    "rf.cancel": "キャンセル",
    "rf.done": "完了しました：購入済みの{n}クレジットを残高から差し引きました。",
    "rf.arrives": "お金はお支払いに使った方法に{days}営業日以内に戻ります。",
    "rf.notBack": "何も差し引いていません。理由は「詳細」にあります。",
    "rf.already": "すでに返金済みか、使用済みです。",
    "rf.balance": "残っている購入済みのクレジット：{n}",
    "rf.skip_not_found": "注文番号{order}：ご購入の中に見つかりません。何も差し引いていません。",
    "rf.skip_nothing_unused": "注文番号{order}：未使用のクレジットは残っていません。何も差し引いていません。",
    "rf.skip_past_12_months": "注文番号{order}：ご購入から{rdays}日を過ぎているため返金されません。",
    "rf.skip_jp_restricted": "注文番号{order}：日本でのご購入のため返金されません（資金決済法）。",
    "claim.link": "返金の請求",
    "claim.h": "返金の請求",
    "claim.intro": "返金せずにアカウントを削除しましたか？販売代理店の領収書にある注文番号で、未使用の購入済みクレジットの返金をここから請求できます。ログインは不要です。",
    "claim.same": "注文が見つかってもいなくても、同じ返事をお送りします。お金は、その注文のお支払いに使った方法にしか戻りません。",
    "claim.label": "注文番号",
    "claim.ph": "領収書にある注文番号",
    "claim.go": "送信",
    "claim.received": "ありがとうございます。この注文に、削除されたアカウントの未使用の購入済みクレジットがあれば、その注文のお支払いに使った方法に3営業日以内に返金します。",
    "code.bad_order": "注文番号の形ではありません。販売代理店の領収書からコピーしてください（英数字と _ . : - のみ）。",
    "code.bad_orders": "選んだご購入が受け付けられませんでした。この画面を閉じて、もう一度開いてください。",
    "code.bad_refund": "選択が受け付けられませんでした。ページを再読み込みして、もう一度お試しください。",
    "code.rate_limited_claim": "このネットワークからの申請が短時間に多すぎます。1分待ってから、もう一度お試しください。",
    "unit.sent": "写植中",
    "unit.relettering": "写植し直し中",
    "unit.sentTitle": "反映で送信済み：GPUジョブがこのセリフでページを写植しています。失敗した場合、セリフは未反映のままここに戻ります。",
    "unit.trAria": "セリフ {id}（{lang}）",
    "edit.back": "{page}は写植されませんでした（{code}）。セリフとテキスト枠は未反映のまま一覧に戻りました。確認して、もう一度反映を押してください。",
    "edit.backRefused": "{page}は写植されませんでした。変更は反映されず、何も変わっていません。セリフとテキスト枠は未反映のまま一覧に戻りました。確認して、もう一度反映を押してください。",
    "err.editFailed": "直前の反映は完了しませんでした。プロジェクトは元の状態のままです。もう一度お試しいただけます。",
    "err.redoFailed": "ページの再翻訳や読み直しは完了しませんでした。プロジェクトは元の状態のままです。もう一度お試しいただけます。",
    "cloud.elsewhere": "別のタブでログアウトしました。このページのまだ反映していないセリフを残すには、もう一度ログインしてください。",
    "cloud.deleted": "アカウントを削除しました。",
    "fault.over": "吹き出しからはみ出し",
    "fault.overT": "文字が吹き出し（または指定したテキスト枠）の端からはみ出しています。セリフを短くするか、文字を小さくするか、文字を動かしてください。",
    "fault.small": "小さい文字",
    "fault.smallT": "収めるために、ふだんより小さい文字で写植しました。短いセリフのほうが読みやすくなります。",
    "fault.below": "とても小さい",
    "fault.belowT": "読みやすい大きさより小さく写植しました。セリフを短くするか、テキスト枠を大きくしてください。",
    "fault.outside": "吹き出しの外",
    "fault.outsideT": "文字の一部が吹き出しの外に出ています。「文字を動かす」で、見やすい場所へドラッグしてください。",
    "fault.on_ink": "絵の上",
    "fault.on_inkT": "文字の一部が絵の線（輪郭線やコマの枠線など）に重なっています。「文字を動かす」で、見やすい場所へドラッグしてください。",
    "fault.blank": "見えにくい",
    "fault.blankT": "文字が下の絵とほとんど見分けられません。ページを確認してください。",
    "fault.empty": "空の吹き出し",
    "fault.emptyT": "元の文字は消しましたが、新しい文字が入っていません。セリフの文を確認してください。",
    "fault.mixed_dir": "向きが違う",
    "fault.mixed_dirT": "この吹き出しは、プロジェクトのほかの部分とは違う向きで写植されています。必要ならセリフの向きを選んでください。",
    "fault.ink_left": "元の文字が残っている",
    "fault.ink_leftT": "この吹き出しに元の文字が一部残っています。「ページを読み直す」を試してください。",
    "fault.order": "順番を確認",
    "fault.orderT": "この吹き出しの中の文が、読む順番になっていない可能性があります。セリフの文を確認してください。",
    "fault.repeated": "二重に読み取り",
    "fault.repeatedT": "このページのほかの部分に同じ原文があり、同じ言葉が二度写植されている可能性があります。ページとセリフの文を確認してください。",
    "fault.shift": "別の部分のセリフかもしれない",
    "fault.shiftT": "このページのセリフが一つずれた可能性があります。セリフを確認してください。",
    "fault.clock": "時刻が消えたかも",
    "fault.clockT": "原画には数字で時刻が入っていますが、このセリフにはありません。セリフを確認してください。",
    "fault.dropped": "このセリフの翻訳は途中までの可能性があります。",
    "fault.droppedT": "このセリフは原画より内容が少ないようです。途中で終わっているか、この言語の組み合わせで一般的な長さよりずっと短くなっています。確認してください。",
    "fault.reading": "このセリフを正しく読み取れたか確信がありません。",
    "fault.foreign_script": "このセリフには別の言語の文字が含まれています。",
    "fault.joined": "セリフをつなぎ直し",
    "fault.joinedT": "モデルがこの部分を同じ番号の二つの行に分けて書いていたので、一つの行につなぎ直しました。一度読んで確認してください。",
    "fault.not_erased": "消えていない",
    "fault.not_erasedT": "この部分の元の文字がページに残っていて、訳文がその上か横にあります。「ページを読み直す」を試してください。",
    "fault.not_measured": "消去未確認",
    "fault.not_measuredT": "この部分の元の文字が消えたかどうかを確認できませんでした。ページを確認してください。",
    "fault.look_stale": "エージェントの写植が古い",
    "fault.look_staleT": "AIエージェントはこのセリフの前の訳文を写植していたので、代わりにこのアプリが写植しています。エージェントにもう一度写植を頼むか、このアプリの写植にしてください。",
    "fault.look_failed": "エージェントの写植に失敗",
    "fault.look_failedT": "AIエージェントの写植をページに配置できなかったため、代わりにこのアプリが写植しました。エージェントにもう一度写植を頼むか、このアプリの写植にしてください。",
    "fault.clipped": "文字が切れている",
    "fault.clippedT": "文字の一部がページの端、またはAIエージェントが写植した範囲の端で切れています。文字を動かすか、エージェントにもう一度写植を頼んでください。",
    "fault.on_letters": "ほかの文字に重なる",
    "fault.on_lettersT": "この文字が、AIエージェントが写植したほかのセリフの文字に重なっています。文字を動かすか、エージェントにもう一度写植を頼んでください。",
  },

  ko: {
    "brand": "Willtoon",
    "doc.title": "Willtoon · 만화 번역기: 자연스러운 번역, 지켜지는 프라이버시",
    "top.uiLang": "이 화면의 언어",
    "top.settings": "설정",
    "top.settingsTitle": "언어별 기본값: 글꼴, 글자 크기, 방향, 읽는 방향",
    "top.agent": "내 AI 에이전트",
    "top.agentOn": "연결됨",
    "top.agentOff": "연결 안 됨",
    "llm.chipTitle": "번역 모델은 프로젝트에 필요할 때 불러오고, 한동안 일이 없으면 쉬어요",
    "llm.loading": "번역 모델: 불러오는 중…",
    "llm.working": "번역 모델: 작업 중",
    "llm.loaded": "번역 모델: 준비됨",
    "llm.resting": "번역 모델: 쉬는 중",
    "llm.stop": "메모리 비우기",
    "llm.stopTitle": "번역 모델을 지금 멈추고 그래픽 메모리를 비워요 (필요하면 저절로 다시 시작해요)",
    "lang.ja": "일본어",
    "lang.ko": "한국어",
    "lang.en": "영어",
    "lang.es": "스페인어",
    "lang.pt": "포르투갈어",
    "lang.de": "독일어",
    "lang.ru": "러시아어",
    "lang.zh-hans": "중국어(간체)",
    "lang.zh-hant": "중국어(번체)",
    "lang.fr": "프랑스어",
    "lang.id": "인도네시아어",
    "lang.it": "이탈리아어",
    "lang.pl": "폴란드어",
    "lang.uk": "우크라이나어",
    "lang.vi": "베트남어",
    "time.s": "{s}초",
    "time.ms": "{m}분 {s}초",
    "time.hm": "{h}시간 {m}분",
    "took.download": "내려받기 {t}",
    "took.read": "읽기 {t}",
    "took.erase": "지우기 {t}",
    "took.translate": "번역과 식자 {t}",
    "took.letter": "식자 {t}",
    "auth.prompt": "이 서버는 접속 키가 필요해요:",

    "form.h2": "만화 프로젝트 번역하기",
    "form.missing": "지금은 번역 기능을 쓸 수 없어요. 이 서버가 아직 설정되지 않았어요.",
    "form.missingMore": "관리자용 안내",
    "form.missingAdmin": "인식·지우기 모델이나 번역 모델이 설치되어 있지 않아요 (<code>README.md</code>의 <code>models/</code>와 <code>config.toml</code>의 <code>[llm]</code> 부분을 보세요).",
    "form.from": "원본 언어",
    "form.into": "번역 언어",
    "form.drop": "페이지 이미지나 .zip / .cbz / .rar / .cbr / .7z / .cb7 / .epub / .pdf / .tif / .tiff / .psd / .psb 파일을 여기에 끌어 놓으세요 (클릭하거나 Enter로 고르기)",
    "form.dropTouch": "이미지나 만화 파일을 고르세요",
    "form.dropMore": "페이지를 더 추가하세요",
    "form.perProject": "프로젝트당 최대 {n}페이지까지예요.",
    "form.clear": "비우기",
    "form.linksLabel": '…또는 프로젝트 링크 <small class="hint">(한 줄에 하나씩)</small>',
    "form.urlsPh": "https://… 이미지 링크, 또는 .zip / .cbz / .rar / .cbr / .7z / .cb7 / .epub / .pdf / .tif / .tiff / .psd / .psb 링크",
    "form.titleLabel": '이름 <small class="hint">(선택 사항, 목록과 내려받기 파일 이름에 써요)</small>',
    "form.titlePh": "예: 1화",
    "form.font": "식자 글꼴",
    "form.more": "이 프로젝트의 추가 설정",
    "form.size": "프로젝트의 글자 크기",
    "form.size100": "100 % (원래 식자 크기)",
    "form.direction": "식자 방향",
    "form.strip": "페이지 형식",
    "form.stripFixed": "나중에 바꿀 수 없어요.",
    "strip.auto": "자동 (이미지 비율로 판단)",
    "strip.yes": "세로 스크롤 (웹툰)",
    "strip.no": "낱장 페이지",
    "form.order": "페이지 읽는 방향",
    "form.fixedLater": "언어와 말풍선 순서는 나중에 바꿀 수 없어요. 바꾸려면 페이지를 새 프로젝트로 다시 추가해야 해요.",
    "dir.rtl": "오른쪽에서 왼쪽 (만화)",
    "dir.ltr": "왼쪽에서 오른쪽",
    "form.caps": "모두 대문자로 식자 (만화 스타일)",
    "form.honorifics": "호칭 (-san, 씨, 선배 …)",
    "hon.drop": "그 언어의 자연스러운 표현으로 바꾸기",
    "hon.keep": "그대로 두기 (-san, -kun, oppa …)",
    "form.model": "번역 모델",
    "form.modelDefault": "{label} (기본)",
    "form.picture": "번역 모델에 페이지 이미지도 보여 주기",
    "form.sfx": "효과음도 번역하기",
    "form.skipPlain": "빈 페이지와 글만 있는 페이지는 읽지 않기",
    "form.skipPlainHint": "그런 페이지는 번역하지 않고 들어온 그대로 둬요.",
    "form.finder": "말풍선 밖의 글자도 찾기 (간판, 옷, 효과음)",
    "form.finderHint": "느려져요: 두 번째 모델이 모든 페이지를 봐요.",
    "form.artText": "그림 위의 글자",
    "form.artTextAll": "모두 번역하기",
    "form.artTextNarration": "말풍선과 내레이션만",
    "form.artTextAllHint": "그림에 그려진 간판·옷·화면의 글자도 번역하고 그림에 맞춰 식자해요.",
    "form.artTextNarrationHint": "그림 속 글자와 효과음은 원본 그대로 둬요. 대사 목록에서 하나씩 번역할 수도 있어요.",
    "form.sfxNarration": "“말풍선과 내레이션만”에서는 효과음이 항상 원본 그대로 남아요.",
    "form.finderMissing": "이 컴퓨터에는 글자 찾기 모델 파일이 없어서 페이지를 평소대로 읽어요.",
    "looks.doc": "이 프로젝트는 만화처럼 보이지 않아요. 페이지 대부분이 글만 있어요. 그래도 평소처럼 번역해요.",
    "looks.docOn": "빈 페이지와 글만 있는 페이지는 빼고 들어온 그대로 뒀어요.",
    "looks.docOff": "이런 페이지를 빼려면 “이 프로젝트의 추가 설정”에서 “빈 페이지와 글만 있는 페이지는 읽지 않기”를 켜고 프로젝트를 다시 추가하세요.",
    "looks.left": "뺀 페이지:",
    "looks.pageKind": "{n}페이지 ({kind})",
    "looks.mark": "뺀 페이지 ({kind}): 번역하지 않고 들어온 그대로예요.",
    "looks.markAny": "뺀 페이지: 번역하지 않고 들어온 그대로예요.",
    "looks.kind.blank": "빈 페이지",
    "looks.kind.text": "글 페이지",
    "looks.anyway": "그래도 번역하기",
    "looks.anywayTitle": "이 페이지도 다른 페이지처럼 읽고 지우고 번역하고 식자해요",
    "looks.anywayWait": "프로젝트가 멈추거나 끝난 뒤에 할 수 있어요",
    "pgact.hide": "이 페이지 숨기기",
    "pgact.hideTitle": "이 페이지를 읽기 모드, .cbz, 모든 내보내기에서 빼요. 파일은 프로젝트에 남고 ‘다시 보이기’로 되돌릴 수 있어요",
    "pgact.delete": "이 페이지 완전히 삭제",
    "pgact.deleteTitle": "이 페이지를 삭제해요. 되돌릴 수 없어요",
    "pgact.confirmDelete": "{page}를 삭제할까요? 되돌릴 수 없어요.",
    "pgact.hidden": "숨긴 페이지 ({n}):",
    "pgact.show": "다시 보이기",
    "pgact.showTitle": "{page}를 읽기 모드, .cbz, 내보내기에 다시 넣어요",
    "pgact.didHide": "숨겼어요: {page}. 읽기 모드와 내려받기에서 빠져요. ‘다시 보이기’로 되돌릴 수 있어요.",
    "pgact.didShow": "다시 보여요: {page}.",
    "pgact.didDelete": "완전히 삭제했어요: {page}.",
    "pgact.lastPage": "프로젝트에는 페이지가 적어도 하나 있어야 해요. 대신 프로젝트를 삭제하세요.",
    "pgact.fail": "페이지를 바꾸지 못했어요: {msg}",
    "form.go": "번역하기",
    "form.goPair": "{src} → {dst} 번역하기",
    "form.uploading": "업로드 중 {pct} %",
    "form.checking": "파일 확인 중…",
    "form.ocrNote": "{lang} 페이지는 지금은 번역 모델이 직접 인식해요 (더 느려요. {lang} 전용 인식 모델이 설치되어 있지 않아요).",
    "dirOpt.auto": "자동 (세로쓰기, 납작한 텍스트 상자는 가로쓰기)",
    "dirOpt.autoLines": "자동 (가로쓰기, 들어가지 않는 곳은 세로쓰기)",
    "dirOpt.vertical": "항상 세로쓰기",
    "dirOpt.verticalLong": "항상 세로쓰기 (오른쪽에서 왼쪽으로)",
    "dirOpt.horizontal": "항상 가로쓰기",
    "files.one": "파일 {n}개: {names}",
    "files.many": "파일 {n}개: {names}",
    "font.round": "둥근 글꼴, 만화 느낌",
    "font.gothic": "기본 고딕",
    "font.square": "각진 굵은 글꼴",
    "font.myeongjo": "명조",
    "font.soft": "가늘고 부드러움: 속삭임, 생각",
    "font.heavy": "아주 굵음: 외침",
    "font.serif_heavy": "굵은 명조: 극적인 캡션",
    "font.hand": "손글씨: 메모, 혼잣말",
    "font.hand_bold": "굵은 손글씨",
    "font.ja_antique": "일본 만화 대사용 글꼴",
    "font.ja_gothic": "고딕, 일본 만화의 흔한 글꼴",
    "font.ja_heavy": "아주 굵음: 외침",
    "font.ja_mincho": "명조: 내레이션, 생각",
    "font.ja_mincho_heavy": "굵은 명조: 극적인 캡션",
    "font.ja_ipa_gothic": "가늘고 평범한 고딕",
    "font.ja_ipa_mincho": "가는 명조: 속삭임",
    "font.ja_shout": "아주 두꺼움: 외침, 제목",
    "font.ja_sfx": "거친 붓글씨: 효과음",
    "font.en_comic": "만화 손글씨",
    "font.en_comic_italic": "생각, 강조",
    "font.en_comic_light": "가는 글씨: 속삭임",
    "font.en_comic_light_italic": "가는 기울임: 속삭이는 생각",
    "font.en_shout": "강렬함: 외침, 효과음",
    "font.en_round": "둥근 글꼴",
    "font.en_sans": "기본",
    "font.en_condensed": "좁은 폭: 긴 대사",
    "font.en_heavy": "아주 굵음: 외침",
    "font.en_serif": "세리프: 캡션",
    "font.gothic_shipped": "기본 고딕, 모든 한글 지원",
    "font.soft_shipped": "가는 고딕, 모든 한글 지원",
    "font.ru_comic": "만화 손글씨",
    "font.ru_comic_italic": "생각, 강조",
    "font.ru_comic_light": "가는 글씨: 속삭임",
    "font.ru_comic_light_italic": "가는 기울임: 속삭이는 생각",
    "font.ru_shout": "아주 굵음: 외침",
    "font.zhs_round": "대사용 둥근 글꼴",
    "font.zh_comic": "마커펜 느낌의 만화 손글씨",
    "font.zhs_brush": "붓글씨: 효과음",
    "font.zhs_gothic": "고딕",
    "font.zhs_heavy": "아주 굵음: 외침",
    "font.zhs_song": "명조: 내레이션, 생각",
    "font.zhs_song_heavy": "굵은 명조: 극적인 캡션",
    "font.zht_round": "대사용 둥근 글꼴",
    "font.zht_gothic": "고딕",
    "font.zht_heavy": "아주 굵음: 외침",
    "font.zht_song": "명조: 내레이션, 생각",
    "font.zht_song_heavy": "굵은 명조: 극적인 캡션",
    "font.vi_comic": "둥근 글꼴, 베트남어 기호 모두 지원",
    "font.vi_comic_light": "가는 글씨: 속삭임, 베트남어 기호 모두 지원",
    "font.vi_shout": "강렬함: 외침, 효과음, 베트남어 기호 모두 지원",

    "list.h2": "프로젝트",
    "list.empty": "아직 프로젝트가 없어요.",
    "list.locked": "프로젝트 {id}",
    "list.lockedTitle": "이 프로젝트의 이름을 읽을 수 없어요. 새 이름으로 바꿀 수 있어요.",
    "shell.library": "서재",
    "shell.new": "새 프로젝트",
    "shell.now": "진행 중",
    "shell.navAria": "페이지의 각 부분",
    "list.all": "전체 프로젝트",
    "list.dragStar": "끌거나 표지를 선택한 뒤 Alt + ← / →로 즐겨찾기 순서를 바꿔요",
    "list.drag": "끌거나 표지를 선택한 뒤 Alt + ← / →로 이 프로젝트를 목록의 다른 자리로 옮겨요",
    "list.moved": "{name}: {n}개 중 {i}번째",
    "list.open": "{name} 열기",
    "list.pages": "{done}/{n} 페이지",
    "list.pages.one": "{done}/{n} 페이지",
    "fav.starred": "즐겨찾기",
    "fav.drag": "끌어서 순서 바꾸기",
    "fav.showTitle": "클릭하면 즐겨찾기가 펼쳐져요",
    "fav.foldTitle": "클릭하면 즐겨찾기가 접혀요",
    "fav.onTitle": "즐겨찾기: 맨 위 즐겨찾기 묶음에도 보여요. 클릭하면 즐겨찾기에서 빠져요",
    "fav.offTitle": "즐겨찾기에 추가: 맨 위 즐겨찾기 묶음(최근 순)과 원래 자리에 동시에 표시돼요",
    "state.queued": "대기 중",
    "state.downloading": "내려받는 중",
    "state.waiting": "그래픽카드 대기 중",
    "state.reading": "글자 인식 중",
    "state.translating": "번역 중",
    "state.erasing": "원문 지우는 중",
    "state.lettering": "식자 중",
    "state.done": "완료",
    "state.failed": "실패",
    "state.stopped": "중지됨",

    "now.title": "진행 중",
    "now.page": "{n}페이지",
    "now.pageNamed": "“{name}” 페이지",
    "now.redoMany": "페이지 다시 번역: {n}개 페이지 ({list} …)",
    "now.redoFew": "페이지 다시 번역: {list}",
    "now.rereadMany": "페이지 다시 읽기: {n}개 페이지 ({list} …)",
    "now.rereadFew": "페이지 다시 읽기: {list}",
    "now.linesMany": "대사 다시 번역: {n}개 페이지 ({list} …)",
    "now.linesFew": "대사 다시 번역: {list}",
    "hist.undo": "실행 취소",
    "hist.redo": "다시 실행",
    "hist.undoTitle": "이 페이지의 가장 최근 변경을 취소해요 ({keys})",
    "hist.redoTitle": "마지막으로 취소한 변경을 다시 실행해요 ({keys})",
    "hist.noUndo": "이 페이지에는 취소할 변경이 없어요",
    "hist.noRedo": "이 페이지에는 다시 실행할 변경이 없어요",
    "hist.listTitle": "이 페이지의 기록: 모든 변경과 누가 언제 했는지",
    "hist.head": "이 페이지의 기록",
    "hist.close": "기록 닫기",
    "hist.loading": "불러오는 중…",
    "hist.loadFail": "기록을 불러오지 못했어요. 잠시 뒤에 다시 해 보세요.",
    "hist.empty": "첫 번역 뒤로 바뀐 것이 없어요.",
    "hist.base": "첫 번역",
    "hist.undoneTag": "취소됨",
    "hist.who.user": "나",
    "hist.who.agent": "에이전트",
    "hist.who.model": "Gemma",
    "hist.what.edit": "대사 편집함",
    "hist.what.edit1": "대사 1개 편집",
    "hist.what.editN": "대사 {n}개 편집",
    "hist.what.frames": "텍스트 상자 변경됨",
    "hist.what.line": "대사 다시 번역됨",
    "hist.what.line1": "대사 1개 다시 번역",
    "hist.what.lineN": "대사 {n}개 다시 번역",
    "hist.what.retranslate": "페이지 다시 번역됨",
    "hist.what.reread": "페이지 다시 읽기함",
    "hist.what.draw": "그림 저장됨",
    "hist.what.draw1": "그림 저장 (1획)",
    "hist.what.drawN": "그림 저장 ({n}획)",
    "hist.what.draw_clear": "그림 지워짐",
    "hist.what.hide": "페이지 숨김",
    "hist.what.show": "페이지 다시 보임",
    "hist.what.replace": "찾아 바꾸기 수행",
    "hist.what.replace1": "찾아 바꾸기: 대사 1개",
    "hist.what.replaceN": "찾아 바꾸기: 대사 {n}개",
    "hist.what.names": "고유명사 변경됨",
    "hist.what.names1": "고유명사 변경: 대사 1개",
    "hist.what.namesN": "고유명사 변경: 대사 {n}개",
    "hist.what.letter": "식자 변경됨",
    "hist.what.letter1": "대사 1개 식자 변경",
    "hist.what.letterN": "대사 {n}개 식자 변경",
    "hist.what.other": "변경 사항",
    "hist.lock.running": "프로젝트가 지금 작업 중이에요",
    "hist.lock.waiting": "이 페이지는 번역 모델을 기다리고 있어요 (‘진행 중’)",
    "hist.lock.no_base": "이 페이지는 아직 식자되지 않았어요",
    "hist.lock.other": "이 페이지는 지금 잠겨 있어요",
    "hist.lock.project": "이 프로젝트의 페이지가 아직 모두 식자되지 않았어요 (이어서 하기로 나머지를 식자해요)",
    "hist.drawWait": "그림이 아직 저장되지 않았어요. 프로젝트가 작업 중입니다(대사의 실행 취소·다시 실행이 진행 중일 수 있어요). 작업이 끝난 뒤 다시 저장해 주세요.",
    "hist.stampFail": "그림이 저장되지 않았어요. 페이지의 기록을 읽지 못했어요. 다시 시도해 주세요.",
    "hist.lockedTitle": "실행 취소와 다시 실행을 쓸 수 없어요: {why}.",
    "hist.undone": "실행 취소했어요: {who}, {what}",
    "hist.redone": "다시 실행했어요: {who}, {what}",
    "hist.undoneShort": "실행 취소했어요.",
    "hist.cancelled": "취소됨: 페이지 상태가 이전으로 돌아갔어요.",
    "hist.cancelTitle": "실행 취소하면 번역 모델이 수행한 작업을 되돌려요. 완료된 단계는 되돌리고(‘다시 실행’ 가능), 끝내지 못한 작업은 취소해요.",
    "hist.redoneShort": "다시 실행했어요.",
    "hist.queued": "페이지가 ‘진행 중’에서 마무리를 기다려요.",
    "hist.dirtyAsk": "이 페이지에서 저장하지 않은 편집(대사, 텍스트 상자, 그림)은 페이지를 실행 취소하거나 다시 실행하면 사라져요. 계속할까요?",
    "code.history_locked": "프로젝트가 작업 중이거나 이 페이지가 번역 모델을 기다리는 동안에는 실행 취소와 다시 실행을 쓸 수 없어요.",
    "code.no_undo": "이 페이지에는 취소할 변경이 없어요.",
    "code.no_redo": "이 페이지에는 다시 실행할 변경이 없어요.",
    "now.running": "1개 작업 중",
    "now.waiting": "{n}개 대기 중",
    "now.lettered": "{done}/{n} 페이지 식자됨",
    "now.lettered.one": "{done}/{n} 페이지 식자됨",
    "now.inLine": "대기 {i}번째",
    "now.inLineNext": "대기 {i}번째 (다음 차례)",
    "now.finIn": "{state} ({took} 걸림)",
    "now.ago": "{took} 전",
    "now.stopTitle": "이 프로젝트를 중지해요 (끝난 페이지는 남고, 나중에 이어서 하기로 계속해요)",
    "now.outTitle": "이 프로젝트를 대기열에서 빼요 (이어서 하기로 다시 넣어요)",
    "now.idle": "쉬는 중: 번역 중이거나 기다리는 프로젝트가 없어요.",
    "now.waitSec": "대기 중",
    "now.finSec": "최근 끝난 작업",
    "now.more": "더 보기",
    "now.less": "접기",
    "now.foldTitle": "기다리는 프로젝트와 최근 끝난 작업을 보이거나 숨겨요",

    "view.empty": "언어를 고르고 페이지를 끌어 놓은 다음 번역하기를 누르세요.",
    "view.noServer": "서버가 응답하지 않아요: {msg}",
    "view.titleDbl": "더블클릭하면 이름을 바꿀 수 있어요",
    "view.titleAria": "프로젝트 이름",
    "view.rename": "이름 바꾸기",
    "view.renameTitle": "이 프로젝트의 이름을 바꿔요 (Enter 저장, Esc 취소)",
    "view.sourceTitle": "이 프로젝트의 출처를 보이거나 숨겨요",
    "view.linksPh": "https://… (링크가 여러 개면 띄어 쓰기, 비우면 링크 없음)",
    "view.linksAria": "출처 링크",
    "view.linksEditTitle": "이 프로젝트의 출처 링크를 추가·변경·삭제해요 (Enter 저장, Esc 취소)",
    "view.edit": "편집",
    "view.stop": "중지",
    "view.resume": "이어서 하기",
    "view.resumeTitle": "멈춘 곳부터 이어서 해요 (끝난 페이지는 남아요)",
    "view.download": ".cbz 내려받기",
    "view.downloadTitle": "번역된 모든 페이지를 .cbz 파일 하나로 (PNG 페이지를 묶은 zip, 만화 뷰어에서 열려요)",
    "view.downloadZip": "페이지를 이미지로 (.zip)",
    "view.downloadPdf": "페이지를 PDF 하나로 (.pdf)",
    "view.downloadPdfTitle": "번역한 같은 페이지를 PDF 파일 하나로 (무손실. 만화 프로젝트에서는 오른쪽에서 왼쪽으로 열려요)",
    "cloud.pdfFail": "PDF를 만들지 못했어요: {msg}",
    "cloud.pdfPageBig": "{page} 페이지는 {w}×{h} px예요. {mp} 메가픽셀을 넘어 PDF로 저장할 수 없어요",
    "view.downloadZipTitle": "번역된 모든 페이지를 PNG 이미지로 .zip 파일 하나에 (.cbz와 같은 페이지)",
    "view.deleteTitle": "이 프로젝트 삭제",
    "nav.leftNext": "다음",
    "nav.leftPrev": "이전",
    "nav.rightPrev": "이전",
    "nav.rightNext": "다음",
    "view.dirTitle": "이 프로젝트의 페이지 넘김 방향이에요(읽기 모드에서도 D 키로 변경 가능). '오른쪽에서 왼쪽'은 일반적인 만화책 방식이며, ← 키나 왼쪽 버튼이 다음 페이지로 이동해요. '왼쪽에서 오른쪽'은 반대예요. 페이지 넘김 방향만 바뀔 뿐, 말풍선(및 아래 대사) 순서는 프로젝트를 추가할 때 '페이지 읽는 방향'으로 정해졌어요. 이 순서를 바꾸려면 프로젝트를 다시 추가하세요.",
    "view.side": "나란히 보기",
    "view.tr": "번역본",
    "view.src": "원본",
    "view.boxes": "텍스트 상자",
    "view.boxesTitle": "인식된 글자의 번호 상자를 보여 줘요 (아래 대사에 마우스를 올리면 강조돼요)",
    "view.read": "읽기 모드",
    "view.save": "내려받기",
    "view.readTitle": "창 전체를 쓰는 읽기 모드에서 한 페이지씩 읽어요 (Alt + R, Esc로 닫기)",
    "view.total": "합계 {t}",
    "view.noPages": "아직 페이지가 없어요.",
    "view.noPagesDl": "아직 페이지가 없어요 (내려받는 중).",
    "view.altSrc": "원본 페이지",
    "view.altTr": "번역된 페이지",
    "view.capOrig": "{lang} (원본)",
    "view.notYet": "이 페이지는 아직 식자되지 않았어요…",
    "view.notLettered": "식자되지 않았어요 (이 페이지 전에 작업이 멈췄어요).",
    "view.afterOk": "이 페이지는 요금을 확인해 주시면 번역돼요.",
    "view.failedPage": "이 페이지는 처리하지 못했어요. 위의 오류를 보세요.",
    "src.toggle": "출처 · {sum} {arrow}",
    "src.nLinks": "{hosts} (링크 {n}개)",
    "src.upOne": "올린 파일 {n}개",
    "src.upMany": "올린 파일 {n}개",
    "src.none": "저장된 링크 없음",
    "src.noneLong": "이 프로젝트에 저장된 링크가 없어요.",
    "src.open": "새 탭에서 열기",
    "src.copy": "복사",
    "src.copyTitle": "이 링크를 복사해요",
    "src.edit": "링크 편집",
    "src.add": "＋ 링크 추가",
    "src.link": "링크",

    "edit.apply": "적용",
    "edit.applyTitle": "내 대사로 페이지를 다시 식자해요",
    "edit.lettering": "식자 중…",
    "edit.retranslate": "페이지 다시 번역",
    "edit.retranslateTitle": "이 페이지를 번역 모델에 다시 맡겨요",
    "edit.reread": "페이지 다시 읽기",
    "edit.rereadTitle": "이 페이지의 글자를 다시 찾아 인식한 다음 번역하고, 지우고, 식자해요",
    "rp.tr.title": "페이지 다시 번역",
    "rp.rd.title": "페이지 다시 읽기",
    "rp.tr.warn": "고른 페이지에서 수정한 대사는 바뀌어요.",
    "rp.rd.warn": "고른 페이지의 글자를 다시 찾아 번역하고 식자해요. 수정한 대사는 바뀌어요. 고른 페이지에서 직접 맞춘 텍스트 상자는 사라져요.",
    "rp.tr.go": "{n}개 페이지 다시 번역",
    "rp.tr.go.one": "{n}개 페이지 다시 번역",
    "rp.rd.go": "{n}개 페이지 다시 읽기",
    "rp.rd.go.one": "{n}개 페이지 다시 읽기",
    "langq.ask": "이 페이지의 글자는 {found}로 보여요. 선택한 언어는 {chosen}예요.",
    "langq.change": "{found}로 바꾸고 계속하기",
    "langq.keep": "{chosen} 유지",
    "langq.waits": "답변을 기다리고 있어요",
    "prog.read": "지금부터 읽을 수 있어요",
    "prog.signs": "간판과 효과음은 아직 다듬고 있어요.",
    "unit.noText": "이 페이지에서 찾은 글자가 없어요.",
    "unit.notRead": "아직 인식하지 않았어요.",
    "unit.sfx": "효과음",
    "unit.bubble": "말풍선",
    "unit.caption": "캡션",
    "unit.whySfx": "효과음 (꺼짐): 체크를 해제하면 지우고 번역문을 식자해요",
    "unit.whyLow": "글자인지 불확실해요 (그림일 수도 있어요): 체크를 해제하면 지우고 번역문을 식자해요",
    "unit.whyKeep": "이 부분을 원본 페이지 그대로 둬요 (지우지 않아요)",
    "unit.whyArt": "그림 위의 글자 (이 프로젝트는 말풍선과 내레이션만 번역해요): 체크를 해제하면 지우고 번역문을 식자해요",
    "unit.artLeft": "🖼 원본 그대로",
    "unit.fontProject": "{font} (프로젝트 글꼴)",
    "unit.size": "글자 크기",
    "unit.sizeLess": "5 % 작게",
    "unit.sizeMore": "5 % 크게",
    "unit.sizeReset": "100 % (자동 크기)로 되돌리기",
    "unit.unsure": "불확실",
    "unit.unsureTitle": "말풍선 밖에서 낮은 확신으로 찾았어요",
    "unit.tooLong": "너무 길어요",
    "unit.tooLongTitle": "가장 작은 글자로도 들어가지 않아요. 대사를 줄이세요",
    "unit.pending": "다시 번역 중",
    "unit.pendingTitle": "‘진행 중’에서 다시 번역을 기다리는 중 (그때까지 아래 대사는 예전 것이에요)",
    "unit.keep": "원본 유지",
    "unit.nothing": "(인식된 글자 없음)",
    "unit.nothingShort": "(없음)",
    "unit.readHad": "처음 인식된 글자: {text}",
    "unit.corrected": "고침",
    "unit.srcEditTitle": "인식이 틀렸을 때 {src}를 고쳐요. 적용하면 고친 원문으로 {dst} 대사를 다시 번역해요 ({dst}도 직접 고쳤다면 그대로 둬요).",
    "unit.srcPh": "페이지에 쓰인 {src} 원문",
    "unit.srcEdit": "원문 고치기",
    "unit.sizeTitle": "이 대사의 글자 크기 (60~200 %). 100 % = 말풍선에 맞는 크기 (식자가 골라요. 프로젝트의 모든 대사에 같은 크기). 100 %보다 크게 = 말풍선 안에 들어가는 만큼 크게 (말풍선을 더 넓게 써요), 100 %일 때보다 작아지지는 않아요. 100 %에서 겨우 들어가는 대사는 그대로예요. 100 %보다 작게는 항상 들어가요.",
    "unit.nowPx": "현재 {px} px",
    "unit.fontTitle": "이 대사의 글꼴. 첫 번째 항목 = 프로젝트의 식자 글꼴 (프로젝트를 추가할 때 고른 것). 위 입력란에 모양이 보이고, 적용하면 그 글꼴로 페이지를 식자해요. 굵거나 넓은 글꼴은 자리를 더 차지해서 긴 대사는 조금 작게 나올 수 있어요.",
    "unit.dirTitle": "이 대사의 방향: 프로젝트 설정, 세로쓰기 (오른쪽에서 왼쪽으로), 가로쓰기 중에서 골라요.",
    "unit.dirProject": "프로젝트 설정",
    "unit.dirProjectIs": "프로젝트 설정 ({dir})",
    "unit.vertical": "세로쓰기",
    "unit.horizontal": "가로쓰기",
    "unit.redo": "이 줄 다시 번역",
    "unit.redoOn": "다시 번역 (적용 때)",
    "unit.redoTitle": "이 대사만 번역 모델로 다시 번역해요 (페이지의 다른 대사는 그대로 두고 문맥으로 줘요). 적용할 때 예약되고 ‘진행 중’에서 기다려요.",
    "unit.agentLook": "🤖 AI 에이전트가 식자함",
    "unit.agentLookT": "이 대사는 AI 에이전트가 직접 식자했어요(크기·글꼴·각도·색도 따로). 그대로 적용하면 남아요. 번역·방향을 바꾸거나 원본 유지를 켜면 이 앱의 식자로 돌아가요.",
    "unit.agentDrawnT": "이 대사는 AI 에이전트가 직접 식자했어요(크기·글꼴·각도·색도 따로). 그대로 적용하면 남아요. 번역·크기·글꼴·방향을 바꾸거나 원본 유지를 켜면 이 앱의 식자로 돌아가요.",
    "unit.appLook": "이 앱의 식자 쓰기",
    "unit.appLookOn": "이 앱의 식자 (적용 때)",
    "unit.appLookTitle": "AI 에이전트의 식자 대신 이 앱의 식자로 이 대사를 식자해요(적용 때). 에이전트가 식자하는 페이지에서는 이 대사가 식자 완료로 세어지고, 에이전트도 내 선택을 알 수 있어요.",
    "unit.modelLook": "🖌 번역 모델이 계획함",
    "unit.modelLookT": "번역 모델이 그림에 그려진 이 대사의 식자(크기·글꼴·각도·색)를 계획했고, 이 앱이 읽기 좋은지 확인했어요. 그대로 적용하면 남아요. 번역·방향을 바꾸거나 원본 유지를 켜면 이 앱의 식자로 돌아가요.",
    "unit.appLookModelTitle": "번역 모델의 계획 대신 이 앱의 식자로 이 대사를 식자해요(적용 때). 이 대사는 더 이상 다시 계획되지 않아요.",

    "keys.head": "읽기 모드 단축키",
    "keys.arrows": "프로젝트의 읽는 방향으로 페이지 넘기기: <b>오른쪽에서 왼쪽</b> (만화)은 ← = 다음, 왼쪽에서 오른쪽과 세로 스크롤은 → = 다음",
    "keys.updown": "↑ = 이전 페이지, ↓ = 다음 페이지 (모든 프로젝트, 너비에 맞춤과 세로 스크롤에서는 스크롤)",
    "keys.d": "이 프로젝트의 페이지 넘김: 오른쪽에서 왼쪽 ⇄ 왼쪽에서 오른쪽 (말풍선 순서는 추가할 때 그대로)",
    "keys.s": "세로 스크롤 (모든 페이지를 위아래로 이어서 스크롤) ⇄ 한 장씩",
    "keys.space": "다음 / 이전 페이지 (너비에 맞춤과 세로 스크롤에서는 스크롤)",
    "keys.pgdn": "다음 / 이전 페이지 (너비에 맞춤과 세로 스크롤에서는 스크롤)",
    "keys.home": "첫 / 마지막 페이지",
    "keys.views": "나란히 · <span data-k-src>원본</span> · <span data-k-tr>번역본</span>",
    "keys.w": "페이지 크기: 화면에 맞춤 ⇄ 너비에 맞춤",
    "keys.f": "전체 화면 켜기 / 끄기 (막대가 바로 숨겨져요)",
    "keys.barsK": "막대",
    "keys.bars": "페이지를 클릭하면 보이고, 다시 클릭하면 바로 숨겨져요. 2–3초 뒤에 저절로 숨기도 해요. 키나 마우스 움직임으로는 다시 나타나지 않아요",
    "keys.q": "이 목록",
    "keys.esc": "읽기 모드 닫기 (전체 화면에서는 먼저 전체 화면 끝내기)",
    "keys.touchK": "터치",
    "keys.touch": "왼쪽 / 오른쪽으로 밀기",
    "keys.close": "아무 곳이나 클릭하면 이 목록이 닫혀요.",
    "mgr.viewTitle": "1 2 3 키",
    "mgr.dirTitle": "이 프로젝트의 페이지 넘김 방향 (D 키). 오른쪽에서 왼쪽 = 인쇄된 일본 만화책처럼 ← 키, 왼쪽 ‹ 버튼, 오른쪽으로 밀기로 다음 페이지로 넘어가요. 왼쪽에서 오른쪽 = →로 다음 페이지로 넘어가요. 바뀌는 건 페이지 넘김뿐이고, 말풍선 순서는 프로젝트를 추가할 때 정해졌어요.",
    "mgr.stripTitle": "S 키: 세로 스크롤 = 모든 페이지를 위아래로 이어서 아래로 스크롤 (스크롤 만화) · 한 장씩 = 한 번에 한 페이지",
    "mgr.pages": "한 장씩",
    "mgr.strip": "세로 스크롤",
    "mgr.fitTitle": "페이지 크기 (W 키): 페이지 전체를 화면에 맞추거나, 페이지를 화면 너비에 맞춰요 (아래로 스크롤해서 읽기)",
    "mgr.whole": "화면에 맞춤",
    "mgr.width": "↔ 너비에 맞춤",
    "mgr.fullTitle": "F 키",
    "mgr.full": "전체 화면",
    "mgr.leaveFull": "전체 화면 끝내기",
    "mgr.keysTitle": "? 키",
    "mgr.keys": "단축키",
    "mgr.close": "닫기 (Esc)",
    "mgr.prev": "이전 페이지",
    "mgr.next": "다음 페이지",
    "mgr.prevKey": "이전 페이지 ({key})",
    "mgr.nextKey": "다음 페이지 ({key})",
    "mgr.sliderTitle": "끌어서 원하는 페이지로 이동해요",
    "mgr.pending": "아직 식자되지 않아서 원본 페이지를 보여 줘요",
    "mgr.pendingRun": "아직 식자되지 않아서 (번역 중) 원본 페이지를 보여 줘요",
    "flash.rtl": "오른쪽에서 왼쪽: ← = 다음 페이지",
    "flash.ltr": "왼쪽에서 오른쪽: → = 다음 페이지",
    "flash.strip": "세로 스크롤: 아래로 스크롤해서 읽어요",
    "flash.pages": "한 장씩",
    "flash.width": "↔ 너비에 맞춤 (아래로 스크롤)",
    "flash.last": "마지막 페이지",
    "flash.first": "첫 페이지",

    "set.save": "저장",
    "set.close": "닫기",
    "set.hint": "새 프로젝트의 기본값이에요. 프로젝트마다 (이 프로젝트의 추가 설정), 대사마다 (대사 목록의 크기, 글꼴, 방향) 따로 정할 수도 있어요.",
    "set.newProjects": "새 프로젝트",
    "set.pairNote": "각 항목은 언어별로 저장돼요. 읽기 방향은 페이지 언어에, 식자는 번역할 언어에 맞춰져요.",
    "set.changed": "변경됨",
    "set.usualBack": "기본값으로 되돌리기",
    "set.changedList": "기본값에서 바뀐 항목:",
    "set.into": "번역 언어가 {lang}일 때",
    "set.from": "원본 언어가 {lang}일 때",
    "set.font": "식자 글꼴",
    "set.size": "글자 크기",
    "set.sizeUsual": "{pct} % (기본)",
    "set.direction": "식자 방향 (세로/가로)",
    "set.horiz": "왼쪽에서 오른쪽으로 가로쓰기로 식자해요.",
    "set.honorifics": "호칭 (-san, 씨 …)",
    "set.readDir": "페이지 읽는 방향",
    "set.strip": "아주 긴 페이지(스크롤 만화)는 세로 스크롤로 열려서 위에서 아래로 읽어요.",
    "set.vert": "글자가 세로쓰기일 수 있고, 세로줄은 오른쪽에서 왼쪽으로 읽어요.",

    "confirm.stop": "“{title}” 프로젝트를 중지할까요? 끝난 페이지는 남고, 나중에 이어서 하기로 계속할 수 있어요.",
    "confirm.out": "“{title}” 프로젝트를 대기열에서 뺄까요? 이어서 하기로 다시 넣을 수 있어요.",
    "confirm.leave": "이 페이지에서 고친 대사가 아직 적용되지 않았어요. 그래도 나갈까요?",
    "confirm.retranslate": "이 페이지를 번역 모델로 다시 번역할까요? 이 페이지에서 고친 대사는 바뀌어요.",
    "confirm.reread": "이 페이지를 처음부터 다시 읽을까요? 번역과 식자도 다시 해요. 이 페이지에서 수정한 내용과 직접 맞춘 텍스트 상자는 사라져요.",
    "confirm.delete": "이 프로젝트를 모든 페이지와 함께 삭제할까요? 되돌릴 수 없어요.",
    "toast.orderFail": "순서를 바꾸지 못했어요: {msg}",
    "toast.orderSaveFail": "순서를 저장하지 못했어요: {msg}",
    "toast.starFail": "즐겨찾기를 바꾸지 못했어요: {msg}",
    "toast.setSaved": "저장했어요. 새 프로젝트에 적용되고, 이미 추가한 프로젝트는 그대로예요.",
    "toast.saveFail": "저장하지 못했어요: {msg}",
    "toast.llmStopped": "번역 모델을 멈췄어요. 그래픽 메모리가 비었어요.",
    "toast.loadFail": "프로젝트를 불러오지 못했어요: {msg}",
    "toast.badFiles": "이미지, .zip/.cbz, .rar/.cbr, .7z/.cb7, .epub, .pdf, .tif/.tiff, .psd/.psb 파일만 써요. 나머지는 뺐어요.",
    "toast.tooBig": "파일이 너무 커요: {name} {size} MB (최대 {max} MB). 이 파일은 뺐어요.",
    "toast.netFail": "서버에 연결할 수 없어요.",
    "toast.resumed": "이어서 해요. ‘진행 중’에서 볼 수 있어요.",
    "toast.noInput": "먼저 만화 페이지를 끌어 놓으세요 (또는 링크를 붙여 넣으세요).",
    "toast.noFiles": "먼저 만화 페이지를 추가하세요.",
    "toast.started": "시작했어요. 페이지가 완성되는 대로 바로 보여 줘요.",
    "toast.startFail": "시작하지 못했어요: {msg}",
    "toast.done": "“{title}” 프로젝트가 완료됐어요.",
    "toast.nameEmpty": "프로젝트 이름을 입력하세요 (원래 이름을 유지하려면 Esc).",
    "name.left": "남은 칸 {n}",
    "name.over": "{n}칸 초과",
    "toast.renamed": "이름을 바꿨어요: “{title}”",
    "toast.renameFail": "이름을 바꾸지 못했어요: {msg}",
    "toast.badLink": "웹 링크가 아니에요: {url} (링크는 https:// 또는 http://로 시작해요. Esc를 누르면 원래 링크가 유지돼요)",
    "toast.linkSaved": "링크를 저장했어요.",
    "toast.linkRemoved": "링크를 지웠어요.",
    "toast.linkFail": "링크를 저장하지 못했어요: {msg}",
    "toast.srcEmpty": "원문 대사가 비어 있어요. 그 부분을 그대로 두려면 “원본 유지”에 체크하세요.",
    "toast.queuedOne": "대사 {n}개를 다시 번역하고(나머지는 그대로), 페이지를 식자해요. ‘진행 중’에서 볼 수 있어요.",
    "toast.queuedMany": "대사 {n}개를 다시 번역하고(나머지는 그대로), 페이지를 식자해요. ‘진행 중’에서 볼 수 있어요.",
    "toast.applied": "고친 대사로 페이지를 다시 식자했어요.",
    "toast.looksDropped": "AI 에이전트가 식자한 대사를 바꿔서, 그 대사는 이제 이 앱이 식자해요.",
    "toast.applyFail": "적용하지 못했어요: {msg}",
    "toast.copied": "링크를 복사했어요.",
    "toast.pressCopy": "선택된 링크를 Ctrl+C로 복사하세요.",
    "toast.saveDirFail": "읽는 방향을 저장하지 못했어요: {msg}",
    "toast.noPages": "아직 읽을 페이지가 없어요.",
    "toast.noFull": "여기서는 전체 화면을 쓸 수 없어요. F11로 똑같이 할 수 있어요.",
    "redo.now": "{page}가 대기열에 추가되었고 작업 중이에요. ‘진행 중’에서 볼 수 있어요.",
    "redo.ahead": "{page}가 대기열에 추가되었어요 (앞에 {n}개). ‘진행 중’에서 볼 수 있어요.",
    "redo.starts": "{page}가 대기열에 추가되었고 바로 시작해요. ‘진행 중’에서 볼 수 있어요.",

    "srv.restart": "재시작 후 이어서 함",
    "srv.stopped": "중지됨",
    "srv.withLlm": "번역 모델로",
    "srv.rereading": "번역 모델로 불확실한 글자를 다시 읽는 중",
    "srv.linesAgain": "표시한 대사 다시 번역",
    "srv.loadingModels": "레이아웃·글자 인식 모델 불러오는 중",
    "srv.reading": "인식",
    "srv.erasing": "지우기",
    "srv.lettering": "식자",
    "srv.waiting": "대기 중: {reason}",
    "srv.gpuOther": "다른 프로그램이 그래픽카드를 쓰고 있어요",
    "srv.gpuInUse": "그래픽카드가 사용 중이에요",
    "srv.gpuInUseLlm": "그래픽카드가 사용 중이에요 (번역 모델)",
    "srv.gpuOtherLlm": "다른 프로그램이 그래픽카드를 쓰고 있어요. 끝나면 번역 모델이 시작돼요",
    "srv.gpuPicture": "이미지 처리 단계가 그래픽카드를 쓰고 있어요. 끝나면 번역 모델이 시작돼요",
    "srv.linksOff": "링크는 꺼져 있어요: 페이지를 파일로 추가하세요",
    "srv.notNow": "이 프로젝트는 지금 작업 중이에요. 끝난 뒤에 다시 요청하세요 (또는 먼저 중지)",
    "srv.notReady": "이 프로젝트에는 아직 식자한 페이지가 없어요. 페이지를 식자한 뒤 레이어 PSD로 내보내세요",
    "srv.notNowEdit": "이 프로젝트는 지금 작업 중이에요. 끝난 뒤에 고치세요 (또는 먼저 중지)",
    "srv.pageWaits": "이 페이지는 재번역이나 다시 읽기를 기다리고 있어요. 프로젝트를 계속하거나 실행 취소로 그만두세요.",
    "srv.noPagesLink": "그 링크에서 만화 페이지를 찾지 못했어요. 보호된 뷰어 안에서만 페이지를 보여 주는 사이트일 수 있어요. 페이지를 이미지(또는 zip)로 저장해서 대신 끌어 놓으세요.",
    "srv.needVlm": "이 페이지는 VLM 인식이 필요하지만 번역 모델이 이미지를 받지 않아요(llm.vision = false). 이 언어용 OCR을 설치하거나 비전 모델을 쓰세요.",
    "srv.giveInput": "링크나 페이지 이미지를 주세요",
    "srv.noPictures": "그 파일에 페이지 이미지가 없어요 (이미지, .zip / .cbz, .rar / .cbr, .7z / .cb7, .epub, .pdf, .tif / .tiff, .psd / .psb)",
    "srv.looksText": "이 페이지들은 만화가 아니라 글 문서처럼 보여요. 읽을 글자가 거의 없을 수 있어요. 그래도 계속할 수 있어요.",
    "srv.giveName": "프로젝트 이름을 입력하세요",
    "srv.nameLong": "프로젝트 이름은 최대 {max}자예요 (한국어·일본어·중국어는 {half}자, 악센트가 붙은 글자는 1자)",
    "srv.stopFirst": "먼저 프로젝트를 중지하세요",
    "srv.noPage": "이 프로젝트에 그런 페이지가 없어요",
    "srv.tooMany": "{n}페이지는 최대 {max}페이지보다 많아요. 프로젝트를 나누세요",
    "srv.cutting": "스크롤을 페이지로 자르는 중",
    "srv.stripTooMany": "스크롤을 자르면 {max}페이지가 넘어요. 프로젝트를 나누세요",
    "srv.notLink": "웹 링크가 아니에요: {url}",
    "srv.maxLinks": "링크는 최대 {n}개까지예요",
    "srv.ram": "번역 모델을 불러올 여유 메모리(RAM)가 부족해요 ({free} GB 남음, {need} GB 필요: gpu.min_free_ram_gb)",
    "srv.llmNotInstalled": "번역 모델이 설치되어 있지 않아요: config.toml에 {keys}를 설정하세요",
    "srv.llmStoppedLoading": "번역 모델이 불러오는 중에 멈췄어요: {tail}",
    "srv.llmSlow": "번역 모델이 4분 안에 시작되지 않았어요: {tail}",
    "srv.llmAnswered": "번역 모델이 {code} 오류로 답했어요: {detail}",
    "srv.llmUnreachable": "번역 모델에 연결할 수 없어요 ({url}): {reason}",
    "srv.llmGone": "번역 모델이 답하는 도중에 멈췄어요. ‘이어서 하기’를 누르면 이어서 진행돼요",
    "srv.lineEmpty": "{k}번 대사: 원문이 비어 있어요 (그 부분을 그대로 두려면 “원본 유지”에 체크하세요)",
    "srv.noLine": "이 페이지에 {k}번 대사가 없어요",
    "srv.lineBlank": "{k}번 대사: 번역이 비어 있어요",
    "srv.lineLong": "{k}번 대사: 번역이 {max}자를 넘어요",
    "srv.lineBroken": "{k}번 대사: 번역에 깨진 글자가 있어요",
    "srv.unitsKeys": "units: id, tr, was만 쓸 수 있어요",
    "srv.unitsOnce": "units: 같은 대사는 한 번만 넣을 수 있어요",
    "srv.unitsList": "units: 대사 1~{max}개의 목록이어야 해요",
    "srv.pagesOnce": "pages: 같은 페이지는 한 번만 넣을 수 있어요",
    "srv.pagesList": "pages: page와 units가 있는 항목을 {max}개까지 담은 목록이어야 해요",
    "srv.whatKind": "what: replace 또는 names여야 해요",
    "srv.giveEdits": "pages(바꿀 대사)나 names(고유명사 변경)를 주세요",
    "srv.onlyEdits": "what, pages, names만 보낼 수 있어요",
    "srv.nameBad": "고유명사는 한 줄에 1~{max}자예요.",
    "srv.namesFull": "한 프로젝트에 직접 정할 수 있는 고유명사는 {max}개까지예요.",
    "srv.namesShape": "names: set({원문 표기: 쓰는 법, null 또는 \"\"})과 done([원문 표기])이 있는 객체여야 해요",
    "srv.workerStopped": "{step} 단계에서 멈췄어요 (코드 {code}). 페이지 이미지가 깨지지 않았는지 확인하세요.",
    "step.detect": "글자 찾기",
    "step.inpaint": "지우기",
    "step.typeset": "식자",
    "srv.badPicture": "열 수 없는 페이지 이미지가 있어요",
    "srv.notPicture": "{name}: 이미지 파일이 아니에요",
    "srv.pdfPageBig": "{page}은(는) PDF로 저장할 수 없어요: {w}×{h} px는 {mp} 메가픽셀을 넘어요",
    "srv.noPageExport": "내보낼 완성된 페이지가 아직 없어요",
    "srv.notZip": "{name}: zip 파일이 아니에요",
    "srv.pageTooBig": "{name}: 너무 커요. 한 페이지는 {mb} MB까지예요",
    "srv.pageMegapixels": "{name}: 픽셀이 너무 많아요. 한 페이지는 최대 {mp}메가픽셀까지예요 (긴 스크롤은 잘라서 나누세요)",
    "srv.zipTooBig": "{name}: 너무 커요. 압축을 푼 페이지를 합치면 {mb} MB가 넘어요",
    "srv.notPdf": "{name}: 읽을 수 있는 PDF가 아니에요",
    "srv.notArchive": "{name}: 읽을 수 있는 압축 파일이 아니에요",
    "srv.archiveLocked": "{name}: 비밀번호로 보호되어 있어요 (번역하지 않아요)",
    "srv.epubLocked": "이 epub은 보호되어 있어요 (번역하지 않아요. 보호를 우회하는 일은 없어요)",
    "srv.epubText": "이 epub은 만화가 아니라 텍스트 책이에요 (페이지마다 그림이 있지 않아요)",
    "srv.archiveLink": "{name}: 페이지 이미지가 아니라 링크가 들어 있어요",
    "srv.archiveNested": "{name}: 페이지 이미지가 아니라 또 다른 압축 파일이 들어 있어요",
    "srv.archivePath": "{name}: 프로젝트 밖의 경로를 가리키는 항목이 있어요",
    "srv.noLibarchive": "이 서버에서는 RAR·7z 파일을 읽을 수 없어요 (libarchive를 쓸 수 없어요). 이미지를 .zip으로 묶거나 한 장씩 보내세요",
    "srv.notEpub": "{name}: epub 파일이 아니에요",
    "srv.epubBroken": "이 epub은 읽을 수 없어요 ({what} 부분이 망가졌어요)",
    "srv.epubEntity": "이 epub은 읽을 수 없어요 ({what}에 엔티티 선언이 있어요)",
    "srv.epubDtd": "이 epub은 읽을 수 없어요 ({what}에 내부 서브셋이 있는 DTD 선언이 있어요)",
    "srv.archiveFilled": "{name}: 항목이 너무 많아요. 압축 파일 하나에 최대 {max}개까지예요",
    "srv.archiveSameName": "{name}: 이름이 같은 항목이 두 개 있어요 ({entry})",
    "srv.archiveEmpty": "{name}: 페이지 이미지가 들어 있지 않아요",
    "srv.archiveTooBig": "{name}: 너무 커요. 압축 파일은 최대 {mb} MB까지예요",
    "srv.noPsdTools": "{name}: 이 서버에서는 Photoshop 파일을 읽을 수 없어요 (psd-tools가 필요해요). 페이지를 PNG, JPEG, TIFF로 저장하세요",
    "srv.psdMode": "{name}: 이 서버가 읽을 수 없는 색상 모드의 Photoshop 파일이에요. RGB, CMYK, 회색음영으로 저장하세요",
    "srv.psdFlat": "{name}: 안에 병합된 그림이 없어요 (Photoshop에서 “호환성 최대화”를 켜고 저장하거나, 페이지를 PNG나 TIFF로 저장하세요)",
    "srv.psdDeep": "{name}: 32비트 샘플이에요. 채널당 8비트나 16비트로 저장하세요",
    "srv.pdfLocked": "{name}: 잠겨 있어요 (비밀번호나 복사 방지). 먼저 보호를 풀고 저장하세요",
    "srv.decodeTooBig": "페이지가 너무 커서 이 서버에서 해독할 수 없어요. 더 작은 페이지로 보내세요",
    "srv.decodeSlow": "페이지 해독이 {s}초를 넘었어요. 한 번에 더 적거나 더 작은 파일을 보내세요",
    "srv.decodeFailed": "페이지를 해독하지 못했어요. PNG나 JPEG로 보내세요",
    "srv.decodeUnreadable": "{name}: 여기서 읽을 수 없어요. .cbz로 다시 묶어 주세요",
    "srv.noPoppler": "이 서버에서는 PDF 파일을 읽을 수 없어요 (poppler-utils가 없어요)",
    "srv.tooBig": "파일이 너무 커요: 파일 하나에 최대 {mb} MB예요",
    "srv.readFiles": "파일을 읽지 못했어요: {msg}",
    "srv.findAgain": "글자 다시 찾는 중",
    "srv.placeText": "찾은 글자 배치하는 중",
    "srv.page": "{page}페이지: {msg}",
    "srv.letterAgain": "식자 다시 하기: {msg}",
    "srv.memoryFull": "페이지가 너무 커서 그래픽카드 메모리에 들어가지 않았어요",
    "srv.cardFull": "방금 그래픽카드에 남은 메모리가 부족했어요. 그래픽카드를 쓰는 다른 프로그램을 닫고 다시 시도해 보세요. 아무것도 사라지지 않았어요",
    "srv.failed": "프로젝트 작업이 실패했어요",
    "srv.textTooLong": "글이 너무 길어서 넷으로 나눠도 번역 모델에 들어가지 않아요 (한 부분이 약 {tokens}토큰, 모델의 {ctx} 중 쓸 수 있는 건 {limit}). 모델의 컨텍스트를 늘리거나(config.toml의 llm.ctx) 페이지를 둘로 나눈 뒤 프로젝트를 계속하세요",
    "srv.needPicture": "이 페이지는 번역 모델이 읽어야 해서 글자 부분마다 이미지를 보내는데, 이 프로젝트는 페이지 이미지를 보여 주지 않게 되어 있어요. 이 언어용 OCR을 설치하거나(python tools/install.py) “{name}” 설정을 켜세요",
    "srv.nameTwin": "이 이름은 다른 표기(대소문자나 띄어쓰기)로 이미 목록에 있어요. 그쪽을 바꾸세요",
    "srv.epubTooBig": "이 epub은 읽을 수 없어요 ({what} 부분이 너무 커요)",
    "srv.epubAllTooBig": "이 epub은 읽을 수 없어요 (안의 XML 파일이 모두 합쳐 {mb} MB를 넘어요)",
    "srv.stripTooLarge": "스크롤이 너무 커서 페이지로 자르지 못했어요. 프로젝트를 나누거나 페이지별 이미지로 보내세요",
    "srv.stripSlow": "스크롤을 페이지로 자르는 시간이 {s}초를 넘었어요. 프로젝트를 나누거나 페이지별 이미지로 보내세요",
    "srv.stripFailed": "스크롤을 페이지로 자르지 못했어요. 프로젝트를 나누거나 페이지별 이미지로 보내세요",
    "srv.stripBroken": "이 스크롤을 전에 자르다가 중간에 끊겼어요. 원래 이미지로 프로젝트를 다시 만드세요",
    "srv.boxNoText": "이 텍스트 상자에는 글자가 없고, 이 프로젝트의 번역 모델은 이미지를 받지 않아요. 상자에 적힌 글자를 입력해 주세요",
    "srv.loading": "모델을 불러오는 중",
    "srv.shrinking": "큰 페이지를 작게 줄이는 중",
    "srv.linkHttp": "링크가 오류로 답했어요 ({code})",
    "srv.linkDown": "링크에 연결할 수 없어요",
    "srv.linkOpen": "링크를 열지 못했어요",
    "srv.linkPrivate": "이 링크는 이 컴퓨터나 사설 네트워크를 가리켜요",
    "srv.httpOnly": "http와 https 링크만 읽을 수 있어요",
    "srv.notFile": "이 링크는 파일이 아니라 웹 페이지예요. 페이지를 이 기기에 저장해 파일로 추가하거나, .zip / .cbz / .pdf / 이미지로 바로 연결되는 링크를 쓰세요",
    "srv.notLinkBare": "웹 링크가 아니에요",
    "srv.linkTooMany": "링크의 페이지가 {max}페이지보다 많아요. 프로젝트를 나누세요",
    "cloud.uploadNote": "번역할 권리가 있는 페이지만 올려 주세요. 불법 스캔본은 안 돼요. 프로젝트는 14⁠일 동안 보관돼요. 그 뒤에는 올린 파일과 함께 영구 삭제돼요.",
    "cloud.sizeLine": "{mp}메가픽셀을 넘는 페이지는 작게 줄여요. 내려받는 파일도 그 크기예요.",
    "cloud.siH2": "Willtoon 로그인",
    "si.sub": "비밀번호는 필요 없어요. 이메일로 로그인 링크를 보내드려요.",
    "si.new": "처음이시면 이 이메일로 바로 가입돼요. 따로 회원가입할 필요가 없어요.",
    "si.open": "로그인 / 회원가입",
    "si.list": "로그인하면 여기에 내 만화가 보여요.",
    "si.title": "Willtoon 로그인 / 회원가입",
    "si.perksH": "이용 혜택",
    "si.p1": "<b>매달 300 크레딧 무료.</b> 무료 혜택은 한 사람당 하나예요. 카드 등록은 필요 없어요.",
    "si.p2": "<b>다양한 언어 지원(계속 추가 예정)</b>, 원래 말풍선에 그대로 넣어드려요.",
    "si.p3": "<b>프라이버시 보호:</b> 업로드 전 브라우저에서 페이지를 암호화해요. 14⁠일이 지나면 프로젝트와 업로드한 모든 파일이 영구 삭제돼요.",
    "si.p4": "<span><b>크레딧 팩 $2.99부터</b>, 5년간 유효해요. </span>실패한 페이지는 차감되지 않아요.",
    "si.prices": "요금 및 크레딧 ›",
    "si.where": "계정 정보 보관 위치",
    "cloud.what1": "만화 페이지를 올리면 같은 페이지를 다양한 언어 중 원하는 언어로 식자해서 돌려줘요.",
    "cloud.what2": "대사는 모두 고칠 수 있고, 고치면 페이지를 다시 식자해요.",
    "cloud.what3": "프로젝트는 시작한 날부터 14⁠일 동안 보관되고, 그 뒤에는 업로드한 모든 파일과 함께 영구 삭제돼요.",
    "cloud.age": "만 14세 이상입니다. (필수)",
    "cloud.agree": "<a href=\"legal/terms.html#s1-1\" target=\"_blank\" rel=\"noopener\">이용약관</a>과 <a href=\"legal/terms.html#s3-1\" target=\"_blank\" rel=\"noopener\">허용 정책(금지 행위)</a>에 동의합니다. (필수)",
    "cloud.dataNote": "계정은 Supabase(데이터는 한국 서울)에 저장돼요. 웹사이트, API, 암호화된 파일은 Cloudflare(미국과 그 데이터센터)에서 돌아가고, 페이지는 미국의 Modal GPU에서 처리되며, 로그인 메일은 Resend(도쿄에서)가 보내요. 자세한 내용은 개인정보 처리방침 5.를 보세요. Hy4 Flash를 쓰면 페이지 그림과 그 글자는 Fireworks로도 보내져요.",
    "cloud.email": "이메일",
    "cloud.emailPh": "you@example.com",
    "cloud.send": "로그인 링크 받기",
    "cloud.codePh": "6자리 코드",
    "cloud.verify": "로그인",
    "cloud.acctH2": "계정",
    "cloud.signOut": "로그아웃",
    "cloud.terms": "이용약관",
    "cloud.privacy": "개인정보 처리방침",
    "cloud.source": "소스 코드",
    "cloud.refund": "환불 정책",
    "cloud.pricing": "요금",
    "cloud.needBoxes": "먼저 두 항목에 모두 체크해 주세요.",
    "cloud.needEmail": "먼저 이메일 주소를 입력하세요.",
    "cloud.sent": "{email} 주소로 로그인 링크와 6자리 코드를 보냈어요. 링크를 열거나 여기에 코드를 입력하세요.",
    "cloud.sendFail": "메일을 보내지 못했어요. 잠시 뒤에 다시 해 보세요.",
    "cloud.codeFail": "로그인하지 못했어요. 다시 해 보거나 새 링크를 받으세요.",
    "cloud.codeBad": "코드가 틀렸거나 만료됐어요. 코드를 확인하거나 새 링크를 받으세요.",
    "cloud.linkBad": "로그인 링크가 만료됐어요. 새 링크를 받으세요.",
    "cloud.linkElsewhere": "이 로그인 링크는 로그인을 시작한 브라우저에서만 쓸 수 있어요. 그 브라우저에서 열거나, 메일의 6자리 코드를 그 화면에 입력하세요.",
    "cloud.sendLimit": "짧은 시간에 로그인 메일을 너무 많이 요청했어요. 1분 뒤에 다시 해 보세요.",
    "cloud.with": "{name} 계정으로 로그인",
    "cloud.again": "다시 로그인하세요.",
    "cloud.signedIn": "로그인했어요.",
    "cloud.chip": "{n}페이지 남음",
    "cloud.chipOne": "{n}페이지 남음",
    "cloud.available": "지금 번역할 수 있는 페이지: {n}",
    "cloud.free": "이번 달 남은 무료 페이지: {n} / {max}",
    "cloud.credits": "구매한 페이지: {n}",
    "cloud.freeBack": "{date}에 무료 페이지가 {max}페이지로 다시 채워져요.",
    "cloud.perProject": "프로젝트당 최대 {n}페이지, 이미지 한 장당 {mb} MB까지예요.",
    "cloud.buyH": "페이지 구매",
    "cloud.pack": "{n}페이지",
    "cloud.once": "1회 결제",
    "cloud.buyNote": "크레딧(1크레딧 = 1페이지)은 결제 즉시 지급돼요. 크레딧은 이 서비스에서만 쓸 수 있고 양도·현금 교환은 안 돼요. 결제는 저희 판매대행사 Polar(Merchant of Record, 판매 책임 사업자)가 처리해요.",
    "cloud.buyTerms1": "크레딧은 구매 후 5년간 쓸 수 있어요. 쓰지 않은 크레딧은 구매 후 14일 안에는 전액, 120일 안에는 90%를 환불해요(한국 구매자는 5년 안에).",
    "cloud.buyTerms2": "쓴 크레딧은 청약철회·환불할 수 없어요. 실패한 페이지에는 크레딧이 차감되지 않아요.",
    "cloud.buyTermsLink": "환불 정책 ›",
    "cloud.who": "로그인한 계정: {email}",
    "cloud.noneLeft": "남은 페이지가 없어요.",
    "cloud.fewLeft": "이 프로젝트는 {n}페이지인데 남은 페이지는 {left}페이지예요. 페이지를 {left}장 이하로 줄이거나 무료 페이지가 다시 채워질 때까지 기다리세요.",
    "cloud.buyOr": "아래에서 페이지를 구매하거나 페이지 수를 줄이세요.",
    "cloud.buySoon": "페이지 추가 구매는 아직 열려 있지 않아요.",
    "cloud.payFail": "결제 창을 열지 못했어요: {msg}",
    "cloud.upFile": "{name}: {pct} % (파일 {i}/{n})",
    "cloud.upFail": "{name} 파일을 올리지 못했어요. 다시 해 보세요.",
    "cloud.upLeave": "프로젝트를 아직 업로드하고 있어요. 지금 나가면 업로드가 멈춰요. 그래도 나갈까요?",
    "cloud.zipping": "페이지를 묶는 중 {i}/{n}…",
    "cloud.zipFail": "파일을 만들지 못했어요: {msg}",
    "cloud.zipNone": "이 프로젝트에는 아직 다운로드할 완성된 페이지가 없어요.",
    "cloud.zipBusy": "다른 다운로드를 준비하고 있어요. 끝난 뒤 다시 시도해 주세요.",
    "keep.h": "만화가 완성됐어요.",
    "keep.until": "{date}까지 보관되고 그 뒤에 삭제돼요. 그 전에 수정을 마치고 내려받아 주세요.",
    "keep.soon": "짧은 기간만 보관되고 그 뒤에 삭제돼요. 지금 내려받고, 수정은 빨리 마쳐 주세요.",
    "keep.more": "완성된 프로젝트가 {n}개 더 있어요. 언제 삭제되는지는 목록에서 볼 수 있어요.",
    "keep.more.one": "완성된 프로젝트가 {n}개 더 있어요. 언제 삭제되는지는 목록에서 볼 수 있어요.",
    "keep.download": "지금 내려받기 (.cbz)",
    "keep.later": "나중에",
    "keep.read": "바로 읽기",
    "keep.card": "{date}에 삭제돼요",
    "keep.cardSoon": "정해진 기간만 보관",
    "keep.inDays": "{n}일 후 삭제",
    "keep.inDays.one": "{n}일 후 삭제",
    "keep.inHours": "{n}시간 후 삭제",
    "keep.inHours.one": "{n}시간 후 삭제",
    "keep.inMinutes": "{n}분 후 삭제",
    "keep.inMinutes.one": "{n}분 후 삭제",
    "keep.inNow": "삭제 중",
    "keep.badge3": "3일 후 삭제",
    "keep.badge2": "2일 후 삭제",
    "keep.badge1": "내일 삭제",
    "keep.badge0": "오늘 삭제",
    "keep.banner": "빨간색으로 표시된 프로젝트는 3일 이내에 삭제돼요. 보관하고 싶은 내용은 다운로드하세요.",
    "cloud.applying": "고친 대사로 식자하는 중이에요. 곧 페이지가 바뀌어요.",
    "cloud.noAnswer": "응답이 오지 않아서 처리됐는지 아직 알 수 없어요. 다시 해 보세요. 같은 요청은 두 번 처리되거나 두 번 청구되지 않아요.",
    "cloud.didArrive": "방금 전 요청은 잘 도착했어요. 두 번 처리되거나 두 번 청구되지 않아요.",
    "cloud.arrivedFirst": "바로 전 요청이 이미 도착해 있었어요. 결과를 먼저 확인한 다음 이번 요청을 보내 주세요.",
    "srv.largerThan": "{name} 파일이 {mb} MB보다 커요",
    "srv.perPlan": "{n}페이지는 지금 요금제의 프로젝트당 한도 {max}페이지보다 많아요. 프로젝트를 나누세요",
    "srv.anotherRunning": "다른 프로젝트를 번역하는 중이에요. 그게 끝나면 이 프로젝트를 시작하세요",
    "srv.manyRunning": "프로젝트 {n}개를 번역하는 중이에요. 하나가 끝나면 이 프로젝트를 시작하세요",
    "srv.whoTranslated": "{page} 페이지는 이미 이 앱이 번역했어요. 줄을 체크해서 AI 에이전트에게 다시 맡기거나 페이지를 다시 번역하세요.",
    "srv.finishOff": "“이 앱으로 나머지 마무리”는 이 앱의 설정에서 꺼져 있어요(config.toml).",
    "srv.styleOff": "스타일 메모는 이 앱의 설정에서 꺼져 있어요(config.toml).",
    "srv.manyRunning.one": "프로젝트 {n}개를 번역하는 중이에요. 하나가 끝나면 이 프로젝트를 시작하세요",
    "srv.tooQuick": "짧은 시간에 프로젝트를 너무 많이 시작했어요. 1분 뒤에 다시 해 보세요",
    "srv.waitUploads": "파일이 다 올라오기를 기다리는 중",
    "srv.starting": "시작하는 중",
    "srv.noStart": "프로젝트가 시작되지 않았어요. 이어서 하기를 눌러 다시 해 보세요",
    "srv.uploadLate": "업로드가 제시간에 끝나지 않았어요. 프로젝트를 다시 추가하세요",
    "srv.noNews": "프로젝트가 멈췄어요. 이어서 하기를 누르면 계속돼요",
    "srv.notNowCloud": "이 프로젝트는 지금 작업 중이에요. 끝난 뒤에 다시 요청하세요",
    "turn.rtl": "페이지 넘김: 오른쪽에서 왼쪽",
    "turn.ltr": "페이지 넘김: 왼쪽에서 오른쪽",
    "state.upCut": "업로드가 끝나지 않음",
    "view.upCut": "이 프로젝트의 업로드가 끝나지 않았어요. 페이지가 닫혔거나 연결이 끊겼거나 시간이 너무 오래 걸렸어요. 프로젝트를 다시 추가하고, 이 프로젝트는 삭제하세요. 연결이 느릴 때는 파일 크기를 줄이면 도움이 돼요.",
    "pf.save": "나중에 이어서 하도록 저장",
    "pf.saveTitle": "프로젝트 전체를 하나의 .willtoon 파일로 저장해요. 나중에 willtoon.com이나 내 PC에서 열어 멈춘 곳부터 이어서 할 수 있어요.",
    "pf.running": "번역이 끝날 때까지 기다리거나 먼저 중지해 주세요",
    "pf.wait": "번역이 끝날 때까지 기다려 주세요",
    "pf.saving": "저장 중…",
    "pf.savingPct": "저장 중… {pct}%",
    "pf.opening": "{name} 여는 중… {pct}%",
    "pf.checking": "{name} 확인 중…",
    "pf.opened": "프로젝트를 열었어요",
    "pf.drop": "페이지 이미지나 .zip / .cbz / .rar / .cbr / .7z / .cb7 / .epub / .pdf / .tif / .tiff / .psd / .psb 파일, 또는 저장한 프로젝트를 이어서 할 .willtoon 파일을 여기에 끌어 놓으세요 (클릭하거나 Enter로 고르기)",
    "pf.banner": "빨간색으로 표시된 프로젝트는 3일 이내에 삭제돼요. 나중에 이어서 하려면 .willtoon 파일을 저장하세요. 다른 다운로드에는 완성된 페이지만 들어 있어요.",
    "pf.badKind": "{name} 파일은 Willtoon 프로젝트 파일이 아니거나 손상되었어요.",
    "pf.badDamaged": "{name} 파일을 열지 못했어요. 손상되었거나 불완전해요. 프로젝트를 다시 저장한 뒤 새 파일을 열어 주세요.",
    "pf.badNewer": "{name} 파일을 열지 못했어요. 더 새 버전의 Willtoon에서 저장한 파일이에요.",
    "pf.badOurs": "{name} 파일을 열지 못했어요. 저희 쪽에 문제가 생겼어요. 다시 시도해 주세요.",
    "pf.badSlow": "{name} 파일을 열지 못했어요. 시간이 너무 오래 걸렸어요. 나중에 다시 시도하거나 내 PC에서 열어 주세요.",
    "pf.badChanged": "{name} 파일을 열지 못했어요. 읽는 도중 파일이 바뀌었어요. 다시 시도해 주세요.",
    "pf.badRead": "{name} 파일을 열지 못했어요. 이 브라우저에서는 읽을 수 없어요.",
    "pf.badToday": "{name} 파일을 열지 못했어요. 오늘은 이미 프로젝트 파일을 {max}개 열었어요. 다음 파일은 {when}부터 열 수 있어요.",
    "pf.openFail": "{name} 파일을 열지 못했어요: {msg}",
    "pf.saveFail": "프로젝트를 저장하지 못했어요: {msg}",
    "pf.noHistory": "실행 취소가 이전만큼 오래전까지 돌아가지는 않아요. 나머지 내용은 모두 그대로예요.",
    "pf.noFont": "이 프로젝트의 글꼴을 여기에서 쓸 수 없어요. 새로 넣는 글자에는 기본 글꼴이 쓰여요. 완성된 페이지는 그대로 남아요.",
    "pf.noModel": "이 프로젝트의 번역기를 여기에서 쓸 수 없어요. 새 번역에는 기본 번역기가 쓰여요.",
    "view.noPagesPrep": "아직 페이지가 없어요 (준비 중).",
    "view.deleteBusy": "삭제: 이 프로젝트가 끝나면 할 수 있어요",
    "view.noteParen": " ({note})",
    /* hosted */
    // 잠긴 클라우드 (web/keys.js, web/cloud.js; CONTRACT §5.2)
    /* /hosted */
    "brand.slogan": "",
    "cloud.promise": "원고는 업로드 전에 브라우저에서 암호화되고, 저장 중에도 암호화된 상태로 있어요. 원고를 여는 것은 사용자가 시작한 작업을 처리하는 동안 Modal 위의 저희 작업의 메모리 안뿐이에요. GPU 작업이거나, 숨기기·보이기·삭제·실행 취소·다시 실행처럼 페이지에 글자를 넣지 않는 가벼운 동작을 할 때는 같은 키를 쓰는 작은 CPU 작업이고, 작업이 끝나면 지워요. 예외는 Hy4 Flash 번역을 직접 고른 경우뿐이에요. 그러면 페이지 그림과 그 글자가 Fireworks의 API로 보내지고, Fireworks는 저희만을 위해 그것을 처리해요(학습에 쓰지 않고 보관하지 않겠다는 약속: Fireworks의 개인정보 처리방침). 내용은 기록하지 않고 학습에도 쓰지 않아요. 원고를 다루는 코드는 모두 공개되어 있고, 서버를 믿고 싶지 않다면 같은 앱을 내 PC에서 실행할 수 있어요.",
    "cloud.howCheck": "확인하는 방법",
    "cloud.whatIs": "Willtoon이란?",
    "cloud.security": "보안",
    "cloud.sealFile": "{name}: 준비하는 중 {pct} % (파일 {i}/{n})",
    "cloud.fileFail": "파일을 불러오지 못했어요 ({status}). 페이지를 새로 고친 뒤 다시 해 보세요.",
    "about.title": "이 페이지의 버전",
    "about.page": "이 페이지: {build}",
    "about.gpu": "번역기(마지막으로 프로젝트를 열었을 때): {build}",
    "about.gpuNone": "완성된 프로젝트를 열면 번역기 버전이 여기에 보여요.",
    "about.key": "작업 요청은 GPU 작업의 키 {kid}로 잠겨요. 이 키는 이 페이지의 릴리스(pipeline_keys.json)에 고정되어 있어요.",
    "about.keyNone": "서비스가 알려 준 키가 이 페이지에 고정된 키가 아니에요. 작업을 보낼 수 없어요. 페이지를 새로 고치세요.",
    "pw.h": "다른 기기에서 내 만화 열기",
    "pw.notSignIn": "로그인 비밀번호가 아니에요. 다른 기기에서 내 만화를 열 때 써요.",
    "pw.why": "12자 이상으로 정해 주세요. 저희는 이 비밀번호를 볼 수 없어요. 잊어버리면 내 만화는 이 브라우저에서만, 브라우저 데이터를 지우기 전까지만 열려요.",
    "pw.setWhy": "비밀번호를 정한 다음, 다른 휴대폰이나 컴퓨터에서 입력하면 돼요.",
    "pw.setOnly": "비밀번호가 없으면 내 만화는 이 브라우저에서만, 브라우저 데이터를 지우기 전까지만 열려요.",
    "pw.codeOnly": "비밀번호가 없으면 다른 기기에서는 열쇠 파일이 있어야 내 만화를 열 수 있어요.",
    "pw.setDone": "다른 휴대폰이나 컴퓨터에서 비밀번호를 입력하면 돼요.",
    "pw.setBare": "예전에 만든 만화는 이 브라우저에서만 열려요. 저장해 둔 열쇠 파일이 있나요? 비밀번호를 바꿀 때 함께 넣으면 다른 기기에서도 열려요.",
    "pw.typeWhy": "비밀번호를 한 번만 입력하면 내 만화가 모두 이 브라우저에서 열려요. 여기서 만드는 만화도 다른 기기에서 열려요.",
    "pw.choose": "비밀번호 정하기",
    "pw.change": "비밀번호 바꾸기",
    "pw.type": "비밀번호 입력하기",
    "pw.chooseNew": "새 비밀번호 정하기",
    "pw.l1": "새 비밀번호",
    "pw.l2": "같은 비밀번호 한 번 더",
    "pw.save": "저장",
    "pw.short": "비밀번호는 {n}자 이상이어야 해요.",
    "pw.differ": "두 비밀번호가 서로 달라요.",
    "pw.weak": "짐작하기 쉬운 비밀번호예요. 서로 관계없는 단어를 여러 개 이어서 써 보세요.",
    "pw.saved": "비밀번호를 저장했어요. 다른 기기에서 로그인한 뒤 이 비밀번호를 입력하세요.",
    "pw.oldL": "지금까지 쓰던 비밀번호",
    "pw.oldLP": "지금까지 쓰던 비밀번호(또는 암호 문구)",
    "pw.skip": "기억나지 않으면 비워 두세요. 지금 여기 있는 만화는 그대로 이 브라우저에서만 열리고, 새로 만드는 만화는 새 비밀번호로 열려요.",
    "pw.skipOther": "기억나지 않으면 비워 두세요. 그러면 새 비밀번호로 이 브라우저의 만화는 열리지만, 다른 브라우저에서 만든 만화는 열리지 않아요.",
    "pw.shut": "아직 여기서 열리지 않는 만화가 있어요.",
    "pw.shutType": "비밀번호를 입력하면 내 만화가 여기서 열려요.",
    "pw.shutStore": "이 브라우저가 저장해 둔 내용을 읽지 못해 만화가 열리지 않아요. 페이지를 새로 고치거나 비밀번호로 열어 주세요.",
    "pw.shutReload": "이 브라우저가 저장해 둔 내용을 읽지 못해 만화가 열리지 않아요. 페이지를 새로 고쳐 주세요.",
    "pw.openHere": "여기서 열기",
    "pw.openH": "여기서 내 만화 열기",
    "pw.typeL": "비밀번호를 입력하세요",
    "pw.typeLP": "비밀번호(또는 암호 문구)를 입력하세요",
    "pw.open": "열기",
    "pw.forgot": "잊어버렸나요? 만화를 만든 브라우저에서 설정을 열고 새 비밀번호를 정하세요. 그 브라우저의 데이터를 지웠다면 더는 열 수 없어요.",
    "pw.none": "만화를 만든 브라우저에서 설정을 열고 비밀번호를 정하세요. 그런 다음 여기로 돌아와 “여기서 열기”를 다시 누르세요.",
    "pw.there": "만화를 만든 브라우저에서 설정을 열어 보세요. 여기서도 여는 방법이 거기에 나와 있어요.",
    "pw.cleared": "이 브라우저에서 만든 뒤 브라우저 데이터를 지웠나요? 그렇다면 더는 열 수 없어요.",
    "pw.bad": "이 비밀번호로는 만화가 열리지 않아요. 확인한 뒤 다시 입력해 보세요(대문자와 소문자를 구분해요).",
    "pw.boxBad": "만화를 열지 못했어요. 페이지를 새로 고친 뒤 다시 해 보세요.",
    "pw.opened": "이제 내 만화가 모두 여기서 열려요.",
    "pw.later": "다른 기기에서는 아직 이 브라우저의 만화를 열 수 없어요. “열기”를 눌러 다시 해 보세요.",
    "pw.partly": "이제 만화 일부가 여기서 열려요. 나머지는 위의 안내를 봐 주세요.",
    "pw.partlyType": "이제 만화 일부가 여기서 열려요. 나머지를 열려면 비밀번호를 입력해 주세요.",
    "pw.changed": "그사이 다른 기기에서 비밀번호가 바뀌었어요. 새 비밀번호를 입력해 주세요.",
    "pw.codeLink": "저장해 둔 열쇠 파일이 있어요",
    "pw.thereFile": "저장해 둔 열쇠 파일이 있나요? 그 파일로 예전 만화를 여기서 열 수 있어요. 파일이 없으면 만화를 만든 브라우저에서 열려요.",
    "pw.codeForgot": "잊어버렸나요? 만화를 만든 브라우저에서 설정을 열고 새 비밀번호를 정하세요. 열쇠 파일로 열어도 돼요.",
    "pw.codeL": "열쇠 파일에 적힌 코드",
    "pw.fresh": "새로 시작하기",
    "pw.freshH": "새로 시작할까요?",
    "pw.fresh1": "여기서 열리지 않는 만화 {n}편이 완전히 삭제돼요. 아직 열리는 브라우저에서도 삭제돼요. 여기서 열리는 만화와 크레딧, 계정은 그대로 남아요.",
    "pw.fresh1.one": "여기서 열리지 않는 만화 {n}편이 완전히 삭제돼요. 아직 열리는 브라우저에서도 삭제돼요. 여기서 열리는 만화와 크레딧, 계정은 그대로 남아요.",
    "pw.keep": "그대로 두기",
    "pw.keep.one": "그대로 두기",
    "pw.del": "삭제하기",
    "pw.del.one": "삭제하기",
    "pw.far": "다른 브라우저에서 만든 만화 {n}편",
    "pw.far.one": "다른 브라우저에서 만든 만화 {n}편",
    "pw.farFirst": "첫 번째 만화는 {date}에 삭제돼요",
    "pw.freshed": "다 됐어요. 예전 만화를 삭제했어요.",
    "pw.offer": "비밀번호를 정하면 어느 기기에서나 내 만화를 열 수 있어요. 비밀번호가 없으면 이 브라우저에서만 열려요.",
    "pw.week": "비밀번호를 정하면 언제든 어느 기기에서나 내 만화를 열 수 있어요. 정하지 않고 일주일 동안 들어오지 않으면 Safari가 만화를 잊어버려요.",
    "pw.weekThis": "비밀번호를 정하면 언제든 어느 기기에서나 내 만화를 열 수 있어요. 정하지 않고 일주일 동안 들어오지 않으면 이 브라우저가 만화를 잊어버려요.",
    "pw.gone": "이 만화들은 여기서 열리지 않아요.",
    "kept.back": "아직 적용하지 않은 변경 사항 {n}건이 그대로 있어요",
    "kept.back.one": "아직 적용하지 않은 변경 사항이 그대로 있어요",
    "kept.go": "이어서 하기",
    "kept.askClose": "지금 적용할지, 남겨 둘지, 버릴지 골라 주세요. 남겨 둔 변경 사항은 이 브라우저에 최대 14일 동안 남아 있어요.",
    "kept.ask": "변경 사항 {n}건을 버릴까요?",
    "kept.ask.one": "이 변경 사항을 버릴까요?",
    "kept.newer": "그사이 바뀐 페이지: {pages}. 최신 대사를 그대로 두고, 예전에 바꾼 내용은 쓰지 않아요.",
    "pw.help": "어떻게 하면 되나요?",
    "pw.goneWhy": "다른 브라우저나 다른 기기에서 만들었나요? 그곳 설정에서 비밀번호를 정한 뒤 여기에 입력하세요.",
    "pw.goneWeek": "여기서 만들었나요? 일주일 동안 들어오지 않으면 이 브라우저가 만화를 잊어버려서 더는 열 수 없어요. 새로 시작하고, 이번에는 비밀번호를 정해 주세요.",
    "pw.noStore": "이 브라우저에서는 창을 닫으면 아무것도 남지 않아요. 비밀번호가 있으면 만화를 다시 열 수 있어요.",
    "pw.delAcct1": "계정을 삭제할까요? 모든 프로젝트와 비밀번호, 로그인 정보가 삭제돼요.",
    "key.str_short": "너무 짧아요: {n}자 이상 입력하세요.",
    "key.str_weak": "강도: 약함. 길수록 좋아요 (단어 여러 개).",
    "key.str_fair": "강도: 보통.",
    "key.str_strong": "강도: 강함.",
    "key.or": "또는",
    "key.working": "잠시만요…",
    "key.codePh": "W1XX-XXXX-…",
    "key.openFile": "내 열쇠 파일로 열기",
    "key.codeLen": "코드는 60자인데 입력한 코드는 {n}자예요. 빠지거나 중복된 글자가 없는지 확인하세요.",
    "key.codeChar": "열쇠 코드에 쓰이지 않는 글자가 들어 있어요. 한 글자씩 확인하세요.",
    "key.codeNot": "Willtoon 열쇠 코드가 아니에요(W1로 시작해요).",
    "key.fileHint": "열쇠를 만들 때 저장한 작은 파일(willtoon-recovery-code-….txt)이에요. 다른 기기에 있다면 먼저 이 기기로 복사해 주세요.",
    "key.codeSum": "대신 코드 입력하기",
    "key.codeSlip": "글자가 틀렸어요 (입력 실수). 한 글자씩 확인하세요.",
    "key.codeOther": "이 코드는 이 계정과 맞지 않아요. 다른 계정의 코드이거나 예전 열쇠의 코드예요.",
    "key.noFile": "이 파일은 열쇠 파일이 아니에요. 열쇠 파일의 이름은 willtoon-recovery-code로 시작해요.",
    "key.fileOther": "이 열쇠 파일은 이 계정과 맞지 않아요. 다른 계정의 파일이거나 예전 파일이에요.",
    "key.delAcct": "계정 삭제",
    "key.delAcct2": "정말 계정을 삭제할까요? 되돌릴 수 없어요.",
    "key.delAcctNote": "계정을 삭제하면 모든 프로젝트와 비밀번호, 로그인 정보가 바로 삭제돼요.",
    "del.h": "계정을 삭제하기 전에",
    "del.now": "바로 삭제되는 항목: 모든 프로젝트, 비밀번호, 설정, 로그인 정보. 이메일 주소는 그대로 남기지 않고, 알아볼 수 없게 바꾼 값만 주문번호와 함께 12개월 동안(일부 환불 뒤에는 더 오래) 보관해요. 무료 크레딧을 한 번만 드리고, 환불에 따른 이용 제한이 이어지게 하기 위해서예요. 자세한 내용은 개인정보처리방침에 있어요.",
    "del.kept": "법에 따라 {years}년 동안 보관되는 항목: 구매({purchases}건), 구매한 크레딧을 쓴 프로젝트({projects}개), 탈퇴할 때의 잔액에 관한 간단한 기록(날짜, 주문번호, 페이지 수, 크레딧). 만화 내용과 이메일 주소는 들어 있지 않아요.",
    "del.keptNone": "크레딧을 구매한 적이 없어서 보관되는 구매 기록도 없어요.",
    "del.noCredits": "남은 구매 크레딧이 없어요.",
    "del.hist": "먼저 크레딧 내역을 내려받을 수 있어요(CSV 파일). 삭제한 뒤에는 볼 수 없어요.",
    "del.busy": "아직 진행 중인 프로젝트가 있어요. 끝나면 계정을 삭제할 수 있어요.",
    "del.go": "지금 계정 삭제",
    "del.keep": "계정 유지",
    "cloud.siCheckWait": "간단한 확인을 불러오는 중이에요…",
    "cloud.siCheckNeed": "위의 간단한 확인을 먼저 완료해 주세요.",
    "cloud.siCheckLoad": "확인을 불러오지 못했어요. 페이지를 새로고침한 뒤 다시 시도해 주세요.",
    "cloud.siCheckFail": "확인을 통과하지 못했어요. 확인을 다시 진행한 뒤 다시 보내 주세요.",
    "acct.freeBlock.mailbox": "이 계정에는 무료 크레딧이 없어요. 이 이메일 주소로 만든 다른 계정에서 이미 받았어요. 구매한 크레딧은 평소처럼 쓸 수 있어요.",
    "acct.freeBlock.disposable": "이런 종류의 이메일 주소에는 무료 크레딧이 없어요. 구매한 크레딧은 평소처럼 쓸 수 있어요.",
    "acct.freeBlock.ip": "지금은 이 계정에 무료 크레딧이 없어요. 같은 네트워크에서 새 계정이 여러 개 만들어졌기 때문이에요. 매일 다시 확인해요. 구매한 크레딧은 평소처럼 쓸 수 있어요.",
    "acct.freeBlock.no_mail": "이 계정에는 무료 크레딧이 제공되지 않아요. 계정에 이메일 주소가 없어요. 구매한 크레딧은 평소처럼 사용할 수 있어요.",
    "acct.payBlock.refunds": "{date}까지 크레딧을 구매하거나 프로젝트의 새 작업을 시작할 수 없고, 무료 크레딧도 없어요. 이미 쓴 크레딧까지 환불된 구매가 두 건 있었기 때문이에요(이 계정 또는 같은 이메일 주소로 전에 만든 계정). 프로젝트를 열고 내려받는 것, 쓰지 않은 구매 크레딧의 환불 신청, 계정 삭제는 그대로 할 수 있어요.",
    "acct.payBlock.dispute": "이 계정의 구매 한 건에 제기된 결제 취소(차지백) 분쟁이 끝날 때까지(판매대행사가 분쟁 종료를 알려 주지 않으면 최대 {days}일) 크레딧을 구매할 수 없어요. 그 구매의 쓰지 않은 크레딧은 회수됐어요. 차지백이 철회되거나 받아들여지지 않으면 돌아와요.",
    "acct.refused": "지금은 이 계정을 쓸 수 없어요. 착오라고 생각하시면 contact@willtoon.com으로 알려 주세요.",
    "cloud.gpuWait": "순서를 기다리는 중",
    "hist.btn": "크레딧 내역",
    "hist.fail": "크레딧 내역을 내려받지 못했어요: {msg}",
    "crypt.wrong_key": "이 프로젝트는 처음 만든 브라우저에서만 열려요.",
    "crypt.auth": "파일을 제대로 불러오지 못했어요. 페이지를 새로 고쳐 주세요.",
    "crypt.bad_format": "파일을 제대로 불러오지 못했어요. 페이지를 새로 고쳐 주세요.",
    "crypt.truncated": "파일을 끝까지 불러오지 못했어요. 페이지를 새로 고쳐 주세요.",
    "crypt.bad_params": "이 페이지에서는 비밀번호로 만화를 열지 못했어요. 페이지를 새로 고친 뒤 다시 해 보세요.",
    "crypt.bad_args": "페이지가 아직 준비되지 않았어요. 새로 고친 뒤 다시 해 보세요.",
    "crypt.bad_code": "이 코드를 읽을 수 없어요. 한 글자씩 확인하세요.",
    "crypt.too_large": "프로젝트가 너무 커서 한 번에 할 수 없어요. 나눠 주세요.",
    "crypt.no_storage": "이 브라우저에서는 창을 닫으면 아무것도 남지 않아요(시크릿 창이거나 사이트 데이터 저장이 꺼져 있어요). 일반 창을 사용해 주세요.",
    "crypt.unpinned_key": "Willtoon이 업데이트되어 아무것도 보내지 않았어요. 페이지를 새로 고친 뒤 다시 해 보세요.",
    "crypt.stale": "이 프로젝트의 이전 버전이 도착해서 쓰지 않았어요. 잠시 뒤에 다시 받아 올게요.",
    "crypt.other": "잘되지 않았어요. 페이지를 새로 고친 뒤 다시 해 보세요.",
    "code.unknown": "잘 안 됐어요. 페이지를 새로 고친 뒤 다시 해 보세요. 또 그러면 이 코드를 알려 주세요: {code}",
    "code.bad_json": "잘 안 됐어요. 페이지를 새로 고친 뒤 다시 해 보세요.",
    "code.body_too_large": "한 번에 보내는 양이 너무 많아요 (최대 {max_kb} KB). 나눠서 보내세요.",
    "code.bad_setting": "허용되지 않는 설정값이 있어요. 다른 값을 고르세요.",
    "code.bad_options": "허용되지 않는 프로젝트 설정이 있어요. 선택 항목을 확인하고 다시 해 보세요.",
    "code.bad_language_pair": "이 언어 조합은 쓸 수 없어요. 다른 조합을 고르세요.",
    "code.bad_font": "이 글꼴은 그 언어에서 쓸 수 없어요. 다른 글꼴을 고르세요.",
    "code.bad_direction": "이 식자 방향은 그 언어에서 쓸 수 없어요.",
    "code.bad_size": "글자 크기는 {min}에서 {max} 사이여야 해요.",
    "code.links_off": "여기서는 링크를 쓸 수 없어요. 페이지를 파일로 추가하세요.",
    "code.no_files": "파일이 없어요. 페이지 그림이나 .zip / .cbz / .rar / .cbr / .7z / .cb7 / .epub / .pdf / .tif / .tiff / .psd / .psb를 추가하세요.",
    "code.bad_file_size": "파일 크기가 맞지 않아요. 다시 추가하세요.",
    "code.file_too_large": "파일이 너무 커요. 그 종류의 파일은 최대 {max_mb} MB예요.",
    "code.too_many_files": "한 프로젝트의 파일이 너무 많아요 (최대 {max}개). 프로젝트를 나누세요.",
    "code.project_too_large": "이 프로젝트의 파일을 합친 크기가 너무 커요 ({mb} MB, 지금 요금제는 최대 {max_mb} MB). 프로젝트를 나누세요.",
    "code.bad_pages": "페이지 수가 맞지 않아요. 파일을 다시 추가하세요.",
    "code.too_many_pages": "{pages}페이지는 내 요금제의 프로젝트당 {max}페이지보다 많아요. 프로젝트를 나누세요.",
    "code.no_pages_left": "남은 페이지가 없어요. 다음 달 무료 페이지를 기다리거나 페이지를 구매하세요.",
    "code.not_enough_pages": "{pages}페이지인데 남은 페이지는 {available}페이지예요. 페이지를 줄이세요.",
    "code.not_enough_pages.one": "{pages}페이지인데 남은 페이지는 {available}페이지예요. 페이지를 줄이세요.",
    "code.pages_held": "번역 중인 프로젝트에 페이지가 잡혀 있어요. 쓰지 않은 페이지는 끝나면 돌아와요. 그때 시작해 주세요.",
    "code.continue_needs_credits": "지난달에 시작한 프로젝트라서 이번 달 무료 페이지로는 나머지를 처리할 수 없어요. 이어서 하려면 구매한 페이지가 필요해요.",
    "code.not_finished": "아직 끝나지 않은 프로젝트예요. 먼저 ‘이어서 하기’로 끝낸 뒤에 페이지를 고쳐 주세요.",
    "code.page_waiting": "이 페이지는 페이지 다시 번역이나 페이지 다시 읽기를 기다리고 있어요. 이어서 하기로 프로젝트를 계속하거나 실행 취소로 그만두세요.",
    "code.too_many_tasks": "오늘 쓸 수 있는 작업 요청(시작·이어서 하기·편집·다시 번역·다시 읽기) {max}회를 모두 썼어요. UTC 자정에 다시 쓸 수 있어요. 실행 취소·다시 실행과 페이지 숨기기·보이기·삭제는 세지 않으니 계속 쓸 수 있어요.",
    "code.too_many_moves": "오늘 쓸 수 있는 무료 변경(실행 취소·다시 실행, 페이지 숨기기·보이기·삭제, 이름, 스타일 메모) {max}회를 모두 썼어요. UTC 자정에 다시 쓸 수 있어요.",
    "code.undo_paused": "지금은 이 단계를 실행 취소할 수 없어요. 바뀌거나 청구된 것은 없어요.",
    "code.move_letters": "마지막 실행 취소나 다시 실행이 아직 반영되지 않았어요. 바뀌거나 청구된 것은 없어요. 한 번 더 눌러 주세요. 무료예요.",
    "code.account_closed": "이 계정은 삭제되었어요. 다시 이용하려면 새로 가입하세요.",
    "code.purchase_blocked": "이 계정은 지금 크레딧을 구매할 수 없어요. 이유는 계정 칸의 안내를 확인하세요.",
    "code.refund_block": "지금은 프로젝트의 새 작업을 시작할 수 없어요. 이미 쓴 크레딧까지 환불된 구매가 두 건 있었기 때문이에요. 언제까지인지는 계정 아래의 안내에 있어요. 프로젝트를 열고 내려받는 것은 그대로 할 수 있어요.",
    "code.nothing_to_continue": "이미 끝난 프로젝트예요. 이어서 할 부분이 없어요.",
    "code.too_many_pending": "최근 24시간 동안 추가하고 시작하지 않은 프로젝트가 {pending}개예요 (최대 {max}개). 그중 하나를 시작하거나 나중에 다시 추가해 주세요.",
    "code.bad_key": "잘 안 됐어요. 프로젝트를 다시 추가해 주세요.",
    "code.bad_title": "이름이 너무 길어요. 더 짧은 이름으로 해 주세요.",
    "code.key_exists": "이미 있는 프로젝트예요. 페이지를 새로 고쳐 주세요.",
    "code.wrong_account_key": "방금 다른 기기에서 계정 정보가 바뀌었어요. 다시 해 보세요.",
    "code.no_key": "프로젝트가 아직 다 추가되지 않았어요. 다시 추가해 주세요.",
    "code.upload_incomplete": "업로드가 제시간에 끝나지 않았어요. 프로젝트를 다시 추가하세요.",
    "code.uploads_missing": "파일 {missing}개가 도착하지 않았어요. 프로젝트를 다시 추가하세요.",
    "code.uploads_missing.one": "파일 {missing}개가 도착하지 않았어요. 프로젝트를 다시 추가하세요.",
    "code.upload_too_large": "업로드한 파일이 허용 크기를 넘었어요(최대 {max_mb} MB).",
    "code.started_already": "이 프로젝트는 이미 시작했어요.",
    "code.not_started": "이 프로젝트는 아직 시작하지 않았어요. 업로드가 끊겼다면 다시 추가하세요.",
    "code.busy": "이 프로젝트는 지금 작업 중이에요. 끝난 뒤 다시 요청하세요.",
    "code.jobs_at_once": "내 프로젝트 {running}개가 작업 중이에요 (동시에 최대 {max}개). 하나가 끝나면 시작하세요.",
    "code.bad_envelope": "잘 안 됐어요. 페이지를 새로 고친 뒤 다시 해 보세요.",
    "code.envelope_too_large": "한 번의 작업 요청이 너무 커요. 한 번에 고치는 대사를 줄이세요.",
    "code.envelope_key": "Willtoon이 업데이트됐어요. 페이지를 새로 고친 뒤 다시 해 보세요.",
    "code.envelope_mismatch": "잘 안 됐어요. 페이지를 새로 고친 뒤 다시 해 보세요.",
    "code.envelope_expired": "시간이 너무 오래 걸렸어요. 기기 시계를 확인하고 다시 해 보세요.",
    "code.envelope_future": "기기 시계가 실제보다 빠른 것 같아요. 시계를 확인하고 다시 해 보세요.",
    "code.envelope_reused": "이 요청은 이미 보냈어요. 두 번 처리되거나 두 번 청구되지 않아요.",
    "code.project_moved": "이 화면에서 불러온 뒤에 프로젝트가 바뀌어서, 아무것도 보내거나 청구하지 않았어요. 지금은 최신 내용이 보여요. 변경이 아직 필요하면 다시 보내 주세요.",
    "code.no_project": "이 프로젝트는 이제 없어요 (지웠거나 14일이 지났어요).",
    "code.no_file": "이 파일은 이제 없어요 (지웠거나 14일이 지났어요).",
    "code.no_keybox": "이 계정에는 아직 다른 기기에서 쓸 비밀번호가 없어요.",
    "code.not_found": "찾을 수 없어요. 페이지를 새로 고치세요.",
    "code.no_stop": "여기서는 멈출 수 없어요. 프로젝트는 저절로 끝나요.",
    "code.no_download": "여기서는 서버 내려받기를 쓸 수 없어요. 페이지의 ‘.cbz 내려받기’를 쓰세요.",
    "code.bad_account_id": "요청을 처리하지 못했어요. 페이지를 새로 고친 뒤 다시 해 보세요.",
    "code.bad_keybox": "비밀번호를 저장하지 못했어요. 다시 해 보세요.",
    "code.account_key_exists": "이 계정은 이미 다른 브라우저에서 쓰고 있어요. 페이지를 새로 고쳐 주세요.",
    "code.keybox_wrong_key": "비밀번호를 저장하지 못했어요. 페이지를 새로 고친 뒤 다시 해 보세요.",
    "code.account_busy": "지금 작업 중인 프로젝트가 있어요. 끝난 뒤 다시 해 보세요.",
    "code.keybox_changed": "그사이 다른 기기에서 비밀번호가 바뀌었어요. 페이지를 새로 고친 뒤 다시 해 보세요.",
    "code.box_needed": "그사이 프로젝트에 바뀐 내용이 있어요. 페이지를 새로 고친 뒤 다시 해 보세요.",
    "code.list_changed": "그사이 프로젝트에 바뀐 내용이 있어서 아무것도 삭제하지 않았어요. 확인한 뒤 다시 해 보세요.",
    "code.too_many_keys": "이미 브라우저 8개에 내 만화가 있어서 더 늘릴 수 없어요. 새 만화는 그중 한 곳에서 만들어 주세요. 비밀번호를 정해 두었다면 먼저 여기에 입력해 주세요(설정).",
    "code.deleting": "이 프로젝트를 삭제하는 중이에요.",
    "code.bad_fresh": "아무것도 삭제되지 않았어요. 페이지를 새로 고친 뒤 다시 해 보세요.",
    "code.changed_meanwhile": "동시에 다른 곳에서 바뀐 내용이 있어요. 다시 해 보세요.",
    "code.signin_missing": "다시 로그인해 주세요.",
    "code.signin_invalid": "다시 로그인해 주세요.",
    "code.signin_guest": "이 기능을 쓰려면 이메일 주소나 계정으로 로그인하세요.",
    "code.rate_limited": "짧은 시간에 요청이 너무 많아요. 1분 기다린 뒤 다시 해 보세요.",
    "code.rate_limited_starts": "짧은 시간에 프로젝트 시작이 너무 많아요. 1분 기다린 뒤 다시 해 보세요.",
    "code.rate_limited_signin": "이 네트워크에서 시도가 너무 많아요. 1분 기다린 뒤 다시 해 보세요.",
    "code.signin_unreachable": "지금은 로그인할 수 없어요. 잠시 뒤 다시 해 보세요.",
    "code.accounts_not_set_up": "지금은 로그인할 수 없어요. 나중에 다시 해 보세요.",
    "code.accounts_unreachable": "지금은 계정에 연결할 수 없어요. 잠시 뒤 다시 해 보세요.",
    "code.accounts_error": "계정 페이지에 문제가 생겼어요. 잠시 뒤 다시 해 보세요.",
    "code.translator_not_set_up": "지금은 새 프로젝트를 시작할 수 없어요. 나중에 다시 해 보세요.",
    "code.crypto_not_set_up": "지금은 새 프로젝트를 시작할 수 없어요. 나중에 다시 해 보세요.",
    "code.translator_unreachable": "지금은 번역기에 연결할 수 없어요. 잠시 뒤 다시 해 보세요.",
    "code.translator_refused": "잘 안 됐어요. 잠시 뒤 다시 해 보세요.",
    "code.store_not_set_up": "지금은 파일을 저장할 수 없어요. 나중에 다시 해 보세요.",
    "code.server_error": "잘 안 됐어요. 잠시 뒤 다시 해 보세요.",
    "err.unknown": "잘 안 됐어요 ({code}). ▶ 이어서 하기로 다시 해 보세요.",
    "err.failed": "잘 안 됐어요. 이어서 하기로 다시 해 보세요.",
    "err.envelope": "잘 안 됐어요. ▶ 이어서 하기로 다시 해 보세요.",
    "err.envelope_refused": "잘 안 됐어요. 이어서 하기로 다시 해 보세요.",
    "err.envelope_expired": "방금은 이용자가 너무 많았어요. 이어서 하기로 다시 해 보세요.",
    "err.queue_timeout": "지금은 이용자가 아주 많아요. 몇 분 뒤에 이어서 하기를 눌러 주세요.",
    "err.bad_task": "잘 안 됐어요. 프로젝트를 다시 추가해 주세요.",
    "err.plain_fields": "잘 안 됐어요. 페이지를 새로 고치고 프로젝트를 다시 추가해 주세요.",
    "err.no_uploads": "파일이 도착하지 않았어요. 프로젝트를 다시 추가해 주세요.",
    "err.bad_manifest": "파일을 열 수 없었어요. 프로젝트를 다시 추가해 주세요.",
    "err.no_project": "이 프로젝트의 파일이 없어졌어요. 프로젝트를 다시 추가해 주세요.",
    "err.sealed_object": "이 프로젝트의 파일 하나를 열 수 없었어요. 프로젝트를 다시 추가해 주세요.",
    "err.memory_full": "프로젝트가 너무 커서 한 번에 할 수 없어요. 작은 프로젝트로 나눠 주세요.",
    "err.no_memory_folder": "방금은 시작할 수 없었어요. 나중에 다시 해 보세요.",
    "err.store": "잘 안 됐어요. 이어서 하기로 다시 해 보세요.",
    "err.internal": "잘 안 됐어요. 이어서 하기로 다시 해 보세요.",
    "err.too_many_pages": "한 프로젝트에 넣을 수 있는 페이지보다 많아요. 프로젝트를 나누세요.",
    "err.bad_zip": ".zip / .cbz / .rar / .cbr / .7z / .cb7 / .epub 파일이 열리지 않아요. 파일을 확인하고 프로젝트를 다시 추가하세요.",
    "err.too_big": "압축 파일 안의 페이지가 너무 크거나, 페이지를 합친 크기가 너무 커요. 그림 크기를 줄이거나 프로젝트를 나누세요.",
    "err.bad_pdf": "PDF가 열리지 않아요. 파일을 확인하고 프로젝트를 다시 추가하세요.",
    "err.bad_picture": "그림이 아닌 파일이 있어요. 그 파일을 빼고 프로젝트를 다시 추가하세요.",
    "err.bad_files": "파일을 읽을 수 없었어요. 확인하고 프로젝트를 다시 추가하세요.",
    "err.no_pages": "파일에 페이지 그림이 없어요. 그림, .zip / .cbz / .rar / .cbr / .7z / .cb7 / .epub, .pdf, .tif / .tiff, .psd / .psb를 추가하세요.",
    "err.no_reader": "이 페이지에는 지금 쓸 수 없는 언어의 인식 모델이 필요해요. 다른 원본 언어를 고르세요.",
    "err.bad_options": "허용되지 않는 프로젝트 설정이 있어요. 다른 선택으로 프로젝트를 다시 추가하세요.",
    "err.setup": "지금은 이 종류의 파일을 쓸 수 없어요. 이미지나 .zip으로 해 보세요.",
    "err.translator": "방금은 번역이 잘 안 됐어요. 이어서 하기로 다시 해 보세요.",
    "err.memory": "한 번에 하기에는 너무 많았어요. 이어서 하기로 다시 해 보세요.",
    "err.busy": "이 프로젝트는 이미 작업 중이었어요. 끝난 뒤 다시 해 보세요.",
    "err.no_such_page": "그 페이지는 이 프로젝트에 없어요. 페이지를 새로 고치세요.",
    "err.bad_edit": "고친 대사가 수락되지 않았어요. 확인하고 내 대사 적용을 다시 누르세요.",
    "err.upload_incomplete": "업로드가 제시간에 끝나지 않았어요. 프로젝트를 다시 추가하세요.",
    "err.not_picked_up": "프로젝트가 시작되지 않았어요. 이어서 하기로 다시 해 보세요.",
    "err.no_news": "프로젝트가 멈췄어요. 이어서 하기를 누르면 계속돼요.",
    "err.who_translated": "이 페이지는 이미 이 앱에서 번역했으므로 이 앱이 계속 맡아요. AI 에이전트에게 다시 맡길 대사를 체크하거나 페이지를 다시 번역하세요.",
    "err.not_available": "이 기능은 이 서비스에서 꺼져 있어요.",
    "note.opening": "페이지를 준비하는 중",
    "note.waiting": "순서를 기다리는 중",
    "note.loading": "준비하는 중",
    "note.cutting_strip": "세로 스크롤을 페이지로 자르는 중",
    "note.shrinking": "큰 페이지를 작게 줄이는 중",
    "note.reading_model": "자세히 살펴보는 중",
    "note.reading_again": "흐릿한 글자를 다시 보는 중",
    "note.lines_again": "대사가 다시 체크됨",
    "note.interrupted": "중단된 뒤 이어서 하는 중",
    "note.stopped": "멈춤",
    "note.other": "작업 중",
    "note.waiting_uploads": "업로드를 기다리는 중",
    "note.starting": "시작하는 중",
    "note.await_choose": "페이지마다 누가 번역할지 고르세요",
    "note.await_agent": "AI 에이전트를 기다리는 중",
    "note.await_me": "내 번역을 기다리는 중",
    "note.await_both": "나와 AI 에이전트를 기다리는 중",
    "del.refundsLink": "환불 정책",
    "del.paid": "구매한 크레딧 중 쓰지 않은 {n}크레딧이 남아 있어요. 지금 환불하면 각 구매별로 돌려받는 금액은 아래와 같아요.",
    "del.paidNone": "구매한 크레딧 중 쓰지 않은 {n}크레딧이 남아 있어요.",
    "del.forfeit": "이 중 {n}크레딧은 구매한 지 {rdays}일이 지나 환불되지 않아요. 계정을 삭제하면 사라져요. 계속 쓰려면 계정을 유지하세요.",
    "del.refundMeans": "환불 후 탈퇴하면 위 금액이 결제한 수단으로 {days}영업일 안에 돌아와요.",
    "del.noRefundMeans": "환불 없이 삭제해도 나중에 영수증의 주문번호로 환불을 신청할 수 있어요({refunds} 참고). 기한은 구매 후 {rdays}일까지, 한국에서 구매했다면 구매 후 {years}년까지예요.",
    "del.free": "무료 크레딧은 삭제되며 환불되지 않아요.",
    "del.freeN": "무료 크레딧 {n}개는 삭제되며 환불되지 않아요.",
    "del.refundGo": "환불 후 탈퇴",
    "del.noRefundGo": "환불 없이 탈퇴",
    "lot.order": "주문번호",
    "lot.unused": "{of}크레딧 중 {n}크레딧 미사용",
    "lot.full": "전액 환불",
    "lot.fee": "{pct}%",
    "lot.amount": "{amount} 환불({kind})",
    "lot.priceUnknown": "금액은 저희가 확인해요({kind})",
    "lot.jp": "환불되지 않아요: 일본에서 구매(일본 「자금결제법」)",
    "lot.past12": "환불되지 않아요: 구매 후 {rdays}일이 지났어요",
    "lot.total": "합계: {amounts}",
    "lot.unknownNote": "가격을 기록하기 전의 구매예요. 저희가 가격을 확인해 같은 방식으로 환불해요.",
    "lot.jpNote": "이 중 {n}크레딧은 일본에서 구매했어요. 일본 「자금결제법」에 따라 환불이 제한되어 환불되지 않아요.",
    "lot.past12Note": "이 중 {n}크레딧은 구매 후 {rdays}일이 지나 환불되지 않지만, 유효기간까지 쓸 수 있어요.",
    "cloud.freeCredits": "무료 크레딧: {n}개(먼저 쓰이고, 환불되지 않아요)",
    "exp.chip": "{date}에 {n}페이지 만료",
    "exp.line": "구매한 페이지 중 {n}페이지가 {date}에 만료돼요({days}일 남음). 그 전에 쓰거나, 아래에서 환불받으세요.",
    "exp.lineToday": "구매한 페이지 중 {n}페이지가 오늘({date}) 만료돼요. 쓰거나, 아래에서 환불받으세요.",
    "rf.btn": "쓰지 않은 구매 크레딧 환불…",
    "rf.h": "쓰지 않은 구매 크레딧 환불",
    "rf.line": "{n}크레딧, {date}",
    "rf.line.one": "{n}크레딧, {date}",
    "rf.back": "돌려받는 금액: {amounts}",
    "rf.rules": "구매 후 {days}일까지 전액, 그 뒤 {rdays}일까지 {back}%를 환불해요(한국은 {years}년까지).",
    "rf.details": "자세히",
    "rf.none": "쓰지 않은 크레딧이 남은 구매가 없어요.",
    "rf.payout": "크레딧은 잔액에서 바로 빠져요. 돈은 결제한 수단으로 {days}영업일 안에 환불돼요.",
    "rf.busy": "아직 작업 중인 프로젝트가 있어요. 끝난 뒤에 환불을 신청할 수 있어요.",
    "rf.tickOne": "구매를 하나 이상 체크하세요.",
    "rf.go": "환불하기",
    "rf.cancel": "취소",
    "rf.done": "완료됐어요. 구매 크레딧 {n}개를 잔액에서 차감했어요.",
    "rf.arrives": "돈은 결제한 수단으로 {days}영업일 안에 환불돼요.",
    "rf.notBack": "아무것도 차감하지 않았어요. 이유는 아래 ‘자세히’에 있어요.",
    "rf.already": "이미 환불했거나 사용한 크레딧이에요.",
    "rf.balance": "남은 구매 크레딧: {n}",
    "rf.skip_not_found": "주문번호 {order}: 구매 내역에 없어요. 아무것도 차감하지 않았어요.",
    "rf.skip_nothing_unused": "주문번호 {order}: 쓰지 않은 크레딧이 남아 있지 않아요. 아무것도 차감하지 않았어요.",
    "rf.skip_past_12_months": "주문번호 {order}: 구매 후 {rdays}일이 지나 환불되지 않아요.",
    "rf.skip_jp_restricted": "주문번호 {order}: 일본에서 구매해 환불되지 않아요(일본 「자금결제법」).",
    "claim.link": "환불 신청",
    "claim.h": "환불 신청",
    "claim.intro": "환불 없이 계정을 삭제했나요? 판매대행사 영수증의 주문번호로, 쓰지 않은 구매 크레딧의 환불을 여기서 신청할 수 있어요. 로그인은 필요 없어요.",
    "claim.same": "주문을 찾든 못 찾든 같은 안내를 드려요. 결제 금액은 그 주문에 쓴 결제 수단으로만 환불돼요.",
    "claim.label": "주문번호",
    "claim.ph": "영수증에 있는 주문번호",
    "claim.go": "보내기",
    "claim.received": "감사해요. 이 주문에 삭제된 계정의 쓰지 않은 구매 크레딧이 있으면, 그 주문에 쓴 결제 수단으로 3영업일 안에 환불해 드려요.",
    "code.bad_order": "주문번호 형식이 아니에요. 판매대행사 영수증에서 복사해 주세요(영문, 숫자, _ . : -만 사용 가능).",
    "code.bad_orders": "선택한 구매 내역을 처리하지 못했어요. 이 창을 닫고 다시 열어 주세요.",
    "code.bad_refund": "선택한 내용을 처리하지 못했어요. 페이지를 새로 고친 뒤 다시 시도해 주세요.",
    "code.rate_limited_claim": "이 네트워크에서 짧은 시간에 신청이 너무 많아요. 1분 기다린 뒤 다시 해 보세요.",
    "unit.sent": "식자 중",
    "unit.relettering": "다시 식자 중",
    "unit.sentTitle": "적용으로 보냈어요: GPU 작업이 이 대사로 페이지를 식자하고 있어요. 실패하면 대사는 적용되지 않은 채로 여기에 돌아와요.",
    "unit.trAria": "{id}번 대사 ({lang})",
    "edit.back": "{page}: 식자되지 않았어요({code}). 대사와 텍스트 상자는 적용되지 않은 채 목록으로 돌아왔어요. 확인하고 적용을 다시 눌러 주세요.",
    "edit.backRefused": "{page}: 식자되지 않았어요. 변경 사항이 반영되지 않아 바뀐 것이 없어요. 대사와 텍스트 상자는 적용되지 않은 채 목록으로 돌아왔어요. 확인하고 적용을 다시 눌러 주세요.",
    "err.editFailed": "마지막 적용이 되지 않아서 프로젝트는 이전 상태 그대로예요. 다시 시도할 수 있어요.",
    "err.redoFailed": "페이지 다시 번역이나 다시 읽기가 되지 않아서 프로젝트는 이전 상태 그대로예요. 다시 시도할 수 있어요.",
    "cloud.elsewhere": "다른 탭에서 로그아웃했어요. 이 페이지에서 아직 적용하지 않은 대사를 유지하려면 다시 로그인해 주세요.",
    "cloud.deleted": "계정이 삭제됐어요.",
    "fault.over": "말풍선 밖으로 넘침",
    "fault.overT": "글자가 말풍선(또는 직접 정한 텍스트 상자) 가장자리를 넘어가요. 대사를 줄이거나 글자를 작게 하거나 글자를 옮기세요.",
    "fault.small": "작은 글자",
    "fault.smallT": "들어가게 하려고 평소보다 작은 글자로 식자했어요. 대사가 짧을수록 읽기 좋아요.",
    "fault.below": "아주 작음",
    "fault.belowT": "읽기 좋은 크기보다 작게 식자했어요. 대사를 줄이거나 텍스트 상자를 키우세요.",
    "fault.outside": "말풍선 밖",
    "fault.outsideT": "글자 일부가 말풍선 밖에 있어요. ‘글자 옮기기’로 글자를 알맞은 자리로 끌어 옮기세요.",
    "fault.on_ink": "그림 위",
    "fault.on_inkT": "글자 일부가 그림의 선(윤곽선, 칸 테두리 등) 위에 있어요. ‘글자 옮기기’로 글자를 알맞은 자리로 끌어 옮기세요.",
    "fault.blank": "잘 안 보임",
    "fault.blankT": "글자가 아래 그림과 거의 구별되지 않아요. 페이지를 확인하세요.",
    "fault.empty": "빈 말풍선",
    "fault.emptyT": "원래 글자는 지웠지만 새 글자가 들어가지 않았어요. 대사 내용을 확인하세요.",
    "fault.mixed_dir": "다른 방향",
    "fault.mixed_dirT": "이 말풍선은 프로젝트의 다른 부분과 다른 방향으로 식자됐어요. 필요하면 대사의 방향을 선택하세요.",
    "fault.ink_left": "원래 글자가 남음",
    "fault.ink_leftT": "이 말풍선에 원래 글자가 일부 남아 있어요. 페이지 다시 읽기를 해 보세요.",
    "fault.order": "순서 확인",
    "fault.orderT": "이 말풍선 안의 내용이 읽는 순서와 다를 수 있어요. 대사 내용을 확인하세요.",
    "fault.repeated": "두 번 읽힘",
    "fault.repeatedT": "이 페이지의 다른 부분에 같은 원문이 있어서, 같은 내용이 두 번 식자됐을 수 있어요. 페이지와 대사 내용을 확인하세요.",
    "fault.shift": "다른 부분의 대사일 수 있음",
    "fault.shiftT": "모델이 이 페이지의 대사를 한 부분씩 밀어 옮겼을 수 있어요. 다른 부분의 대사처럼 보여요. 대사를 확인해 주세요.",
    "fault.clock": "시간이 빠졌을 수 있음",
    "fault.clockT": "원본에는 숫자로 된 시각이 있는데 이 대사에는 없어요. 대사를 확인해 주세요.",
    "fault.dropped": "이 대사의 번역이 일부 빠졌을 수 있어요.",
    "fault.droppedT": "이 대사는 원문보다 내용이 적어 보여요. 중간에 끊겼거나, 이 언어들에서 보통 나오는 길이보다 훨씬 짧아요. 확인해 주세요.",
    "fault.reading": "이 대사를 제대로 읽었는지 확실하지 않아요.",
    "fault.foreign_script": "이 대사에 다른 언어의 글자가 섞여 있어요.",
    "fault.joined": "대사를 다시 이어 붙임",
    "fault.joinedT": "모델이 이 부분을 같은 번호의 두 줄로 나누어 썼기 때문에 한 줄로 다시 이어 붙였어요. 한 번 읽어 확인해 주세요.",
    "fault.not_erased": "안 지워짐",
    "fault.not_erasedT": "이 부분의 원래 글자가 페이지에 남아 있고, 번역문이 그 위나 옆에 있어요. 페이지 다시 읽기를 해 보세요.",
    "fault.not_measured": "지워짐 확인 못 함",
    "fault.not_measuredT": "이 부분의 원래 글자가 지워졌는지 확인하지 못했어요. 페이지를 확인하세요.",
    "fault.look_stale": "에이전트 식자가 오래됨",
    "fault.look_staleT": "AI 에이전트가 이 대사의 이전 내용으로 식자해서 대신 이 앱이 식자해요. 에이전트에게 다시 식자해 달라고 하거나 이 앱의 식자를 쓰세요.",
    "fault.look_failed": "에이전트 식자 실패",
    "fault.look_failedT": "AI 에이전트의 식자를 페이지에 넣지 못해서 대신 이 앱이 식자했어요. 에이전트에게 다시 식자해 달라고 하거나 이 앱의 식자를 쓰세요.",
    "fault.clipped": "글자가 잘림",
    "fault.clippedT": "글자 일부가 페이지 가장자리나 AI 에이전트가 식자한 영역의 가장자리에서 잘렸어요. 글자를 옮기거나 에이전트에게 다시 식자해 달라고 하세요.",
    "fault.on_letters": "다른 글자와 겹침",
    "fault.on_lettersT": "이 글자가 AI 에이전트가 식자한 다른 대사의 글자와 겹쳐 있어요. 글자를 옮기거나 에이전트에게 다시 식자해 달라고 하세요.",
  },
};

// ---------------------------------------------------------------- the language: ?lang= in the address (a link from a language's
// landing page: saved as the choice, then taken out of the address), else the saved choice, else the browser's, else English
// (web/lang_boot.js does the same in <head> before the first paint)
let I18N_URL = "";   // the ?lang= of this visit, when storage is blocked
// A language pack (es, pt, de, ru, zh-hans, zh-hant) adds its words only when it is chosen: a visitor never downloads a
// language they do not use. web/index.html holds one inert tag per pack,
// <script type="text/plain" data-lang-pack="es" src="/static/i18n/es.js"></script>: a browser never runs it, and
// deploy/make_release.py writes its integrity. i18nLoadPack() appends a real script with the same address and hash, so the
// page's Content-Security-Policy stays as it is. Each pack file calls i18nPack(code, tables) once.
const I18N_PACKS = {};        // code -> the fourteen tables the pack registered
const I18N_PACK_LOADS = {};   // code -> the promise of its script (a pack is asked for once)
function i18nPackTag(code) {
  try { return document.querySelector('script[data-lang-pack="' + code + '"]'); } catch (e) { return null; }
}
function i18nPackCodes() {
  try { return [...document.querySelectorAll("script[data-lang-pack]")].map((s) => s.getAttribute("data-lang-pack")).filter(Boolean); }
  catch (e) { return []; }
}
/** A pack table by name, or null: the stand-alone files ask this when their own table has no such language (no load-order luck). */
function i18nPackTable(name, code) {
  const p = I18N_PACKS[code];
  return p && Object.hasOwn(p, name) ? p[name] : null;
}
// the stand-alone table files (lines, now, reader, frames, draw, agent) use these three: the page's language, a word of
// theirs (in the page's language, the pack's, else undefined), and whether a key (e.g. "count.one") exists in it
/** The language of a stand-alone table: the page's (uiLang), else <html lang> (zh-hans / zh-hant whole), else English. */
function i18nTableLang(name, table) {
  let l = "";
  try { if (typeof uiLang === "function") l = I18N_WAS || uiLang(); } catch (e) { l = ""; }
  if (!i18nTableHas(name, table, l, null)) {
    const h = String(document.documentElement.lang || "").toLowerCase();
    if (i18nTableHas(name, table, h, null)) l = h;
    else if (i18nTableHas(name, table, h.slice(0, 2), null)) l = h.slice(0, 2);
  }
  return i18nTableHas(name, table, l, null) ? l : "en";
}
/** A word of a stand-alone table (or of its pack) for a language: the table's own, the pack's, else undefined. */
function i18nTableWord(name, table, lang, key) {
  const own = table[lang];
  if (own && Object.hasOwn(own, key)) return own[key];
  const pack = i18nPackTable(name, lang);
  return pack && Object.hasOwn(pack, key) ? pack[key] : undefined;
}
/** Whether a table (or its pack) has a language at all (key == null) or a key in it. */
function i18nTableHas(name, table, lang, key) {
  if (!lang) return false;
  const own = table[lang], pack = i18nPackTable(name, lang);
  if (key == null) return !!own || !!pack;
  return !!(own && Object.hasOwn(own, key)) || !!(pack && Object.hasOwn(pack, key));
}
/** i18nPack("es", { I18N: { … }, ACCOUNT_I18N: { … }, … }): called by a pack file when its script runs. */
function i18nPack(code, tables) {
  if (typeof code !== "string" || !tables || typeof tables !== "object") return;
  code = code.toLowerCase();
  I18N_PACKS[code] = tables;
  const dict = Object.hasOwn(I18N, code) ? I18N[code] : (I18N[code] = {});
  for (const name of ["I18N", "ACCOUNT_I18N", "LAYOUT_I18N", "ACCESS_I18N", "SETTINGS_I18N", "EXPORTS_I18N", "WHO_I18N", "WHOC_I18N", "TR_I18N", "BOX_I18N"]) {
    if (tables[name]) Object.assign(dict, tables[name]);
  }
  // the stand-alone tables are top-level consts of classic scripts loaded after this file: put the pack into them too. Their
  // lookups also ask i18nPackTable(), so a pack that arrived before one of their files still works (the AGENT table is in a
  // module, which this cannot reach: at() asks i18nPackTable()).
  try { if (typeof LINES_I18N !== "undefined" && tables.LINES_I18N) LINES_I18N[code] = tables.LINES_I18N; } catch (e) { /* not loaded */ }
  try { if (typeof NOW_I18N !== "undefined" && tables.NOW_I18N) NOW_I18N[code] = tables.NOW_I18N; } catch (e) { /* not loaded */ }
  try { if (typeof READER_I18N !== "undefined" && tables.READER_I18N) READER_I18N[code] = tables.READER_I18N; } catch (e) { /* not loaded */ }
  try { if (typeof FRAMES_I18N !== "undefined" && tables.FRAMES_I18N) FRAMES_I18N[code] = tables.FRAMES_I18N; } catch (e) { /* not loaded */ }
  try { if (typeof DRAW_I18N !== "undefined" && tables.DRAW_I18N) DRAW_I18N[code] = tables.DRAW_I18N; } catch (e) { /* not loaded */ }
  try { if (typeof FIND_I18N !== "undefined" && tables.FIND_I18N) FIND_I18N[code] = tables.FIND_I18N; } catch (e) { /* not loaded */ }
  try { if (typeof MISSED_I18N !== "undefined" && tables.MISSED_I18N) MISSED_I18N[code] = tables.MISSED_I18N; } catch (e) { /* not loaded */ }
}
/** Loads a pack's script (once) and resolves when its words have registered; rejects on a load or integrity error. */
function i18nLoadPack(code) {
  code = String(code || "").toLowerCase();
  if (Object.hasOwn(I18N_PACKS, code)) return Promise.resolve(code);
  if (Object.hasOwn(I18N_PACK_LOADS, code)) return I18N_PACK_LOADS[code];
  const tag = i18nPackTag(code);
  if (!tag) return Promise.reject(new Error("no tag for the language pack " + code));
  const p = new Promise((resolve, reject) => {
    const s = document.createElement("script");
    s.src = tag.getAttribute("src");
    const sum = tag.getAttribute("integrity"); if (sum) s.integrity = sum;
    if (tag.hasAttribute("crossorigin")) s.crossOrigin = tag.getAttribute("crossorigin") || "anonymous";
    s.onload = () => { if (Object.hasOwn(I18N_PACKS, code)) resolve(code); else reject(new Error("the language pack " + code + " did not register")); };
    s.onerror = () => reject(new Error("the language pack " + code + " could not be loaded"));
    (document.head || document.documentElement).appendChild(s);
  });
  I18N_PACK_LOADS[code] = p;
  p.catch(() => { delete I18N_PACK_LOADS[code]; });   // (chosen again: asked for again)
  return p;
}
// true while the page's language is a pack whose words are not in place yet
const i18nPackNeeded = (code) => !Object.hasOwn(I18N, code) && (Object.hasOwn(I18N_PACKS, code) || !!i18nPackTag(code));
// one of the page's languages: the three built in (their own keys only: "constructor" … are none) and every pack the page
// names in a tag (asked for, maybe not loaded yet)
const i18nHas = (x) => typeof x === "string" && x === x.toLowerCase()
  && (Object.hasOwn(I18N, x) || Object.hasOwn(I18N_PACKS, x) || i18nPackCodes().includes(x));
function i18nDetect() {
  try {
    const u = new URL(location.href), q = u.searchParams.get("lang");
    if (q != null) {
      u.searchParams.delete("lang"); history.replaceState(history.state, "", u.pathname + u.search + u.hash);
      if (i18nHas(q)) { I18N_URL = q; try { localStorage.setItem(I18N_KEY, q); } catch (e) { /* storage blocked: this visit only */ } }
    }
  } catch (e) { /* no address to read */ }
  try { const s = localStorage.getItem(I18N_KEY); if (i18nHas(s)) return s; } catch (e) { /* storage blocked */ }
  if (I18N_URL) return I18N_URL;
  return i18nBrowser();
}
// a browser language tag -> the page's language: "pt-BR" -> "pt"; Chinese: zh-TW / zh-HK / zh-MO / zh-Hant* -> zh-hant,
// every other zh* -> zh-hans (the same mapping as web/lang_boot.js, which runs before this file)
function i18nCodeOf(tag) {
  const c = String(tag || "").toLowerCase();
  if (!c) return "";
  if (c === "zh-hant" || c.startsWith("zh-hant-") || /^zh-(tw|hk|mo)(-|$)/.test(c)) return "zh-hant";
  if (c.startsWith("zh")) return "zh-hans";
  if (c === "in" || c.startsWith("in-")) return "id";   // Indonesian: the old ISO code some browsers still send
  for (const code of ["en", "de", "es", "fr", "id", "it", "ja", "ko", "pl", "pt", "ru", "uk", "vi", "zh-hans", "zh-hant"]) if (c === code || c.startsWith(code + "-")) return code;
  return "";
}
// the first of the browser's languages that the page has, else English
function i18nBrowser() {
  for (const l of navigator.languages || [navigator.language || ""]) {
    const c = i18nCodeOf(l);
    if (c && i18nHas(c)) return c;
  }
  return "en";
}
let UI_LANG = i18nDetect();
let I18N_WAS = "";   // the language still shown while the chosen one's words are on their way (setUiLangPacked), else ""
const uiLang = () => UI_LANG;
const tHas = (key) => key in I18N.en;
// A language's name inside a sentence is written in lower case in Spanish and Portuguese (inglés, japonés, coreano),
// while it keeps its capital where it stands alone: at the start of a sentence, in a menu, a list or a heading. Those
// standing-alone texts are their own keys (lang.en / lang.ja / lang.ko, which langName() reads) and are never touched;
// this rule only reaches the {lang}, {src}, {dst}, {from} and {to} places of t() and tn(), and only for the languages
// that do it. It lives here, in the page's words, not in the packs: it is a rule of the language, not of one text.
// Only the page language's OWN names count: a native name the server sends ("English", "日本語") is no word of Spanish,
// so it is left exactly as it came.
const LANG_NAME_LOWER = new Set(["es", "pt"]);   // the page languages that spell other languages' names in lower case
const LANG_VARS = ["lang", "src", "dst", "from", "to"];
const LANG_NAME_CACHE = {};                      // page language -> its own words for languages
function i18nLangNames(lang) {
  if (LANG_NAME_CACHE[lang]) return LANG_NAME_CACHE[lang];
  const names = new Set();
  const dict = I18N[lang];
  if (dict) for (const [k, v] of Object.entries(dict)) if (k.startsWith("lang.") && typeof v === "string" && v) names.add(v);
  if (names.size) LANG_NAME_CACHE[lang] = names;   // none yet: the pack is still on its way, so ask again next time
  return names;
}
// a language name with its first letter down; a script without capitals (Chinese, Japanese) keeps it as it is
function langNameLower(v) {
  const s = String(v);
  for (let i = 0; i < s.length; i++) {
    if (!/\p{L}/u.test(s[i])) continue;            // the first letter, past a space or a bracket
    const down = s[i].toLocaleLowerCase();
    return down === s[i] ? s : s.slice(0, i) + down + s.slice(i + 1);
  }
  return s;
}
// does the place at i sit inside a sentence? No when the text starts there, or a full stop, a colon, a dash or an
// opening bracket comes just before it (a sentence, a list item or a heading starts anew): the name keeps its capital
function langNameInSentence(text, i) {
  const before = text.slice(0, i).replace(/\s+$/, "");
  if (!before) return false;
  return !/[.!?:;…¡¿([{\"'«»„“—–\-·|\/]/.test(before[before.length - 1]);
}
// one text with its language-name places made lower case where this language asks for it
function i18nLangCase(text, vars, lang) {
  if (!LANG_NAME_LOWER.has(lang) || !vars) return text;
  const names = i18nLangNames(lang);
  if (!names.size) return text;
  let out = "", at = 0;
  for (const m of text.matchAll(/\{(\w+)\}/g)) {
    const v = vars[m[1]];
    if (!LANG_VARS.includes(m[1]) || typeof v !== "string" || !names.has(v)) continue;   // not this page's own name
    out += text.slice(at, m.index) + (langNameInSentence(text, m.index) ? langNameLower(v) : v);
    at = m.index + m[0].length;
  }
  return out + text.slice(at);
}
// t("now.lettered", { done: 3, n: 9 }): the current language, else English, else the key itself
function t(key, vars) {
  const lang = I18N_WAS || UI_LANG;
  let s = I18N[lang]?.[key] ?? I18N.en[key] ?? key;
  if (vars) s = i18nLangCase(s, vars, lang).replace(/\{(\w+)\}/g, (m, k) => (k in vars ? String(vars[k]) : m));
  return s;
}
// the key for n things: "key.one" when the language counts n as one (English: 1) and the words have it, else "key"
// (Japanese and Korean have one form, so their ".one" texts are the same as the plain ones and never picked)
function pluralKey(key, n, lang, has) {
  let one = false;
  try { one = new Intl.PluralRules(lang).select(Number(n)) === "one" && Number(n) !== 0; } catch (e) { one = lang === "en" && Number(n) === 1; }
  return one && has(key + ".one") ? key + ".one" : key;
}
// tn("list.pages", 1, { done: 0 }) = "0/1 page": t() with the form for n; {n} is n unless vars name it
function tn(key, n, vars) { return t(pluralKey(key, n, I18N_WAS || UI_LANG, tHas), n == null ? vars : { n, ...vars }); }

// ---------------------------------------------------------------- texts from the server (notes, errors): the fixed ones are
// translated, everything else is shown as it came. English: the server's own words, except the few the page words better
// (srv.workerStopped: step names and advice; srv.badPicture: no server path).
const SRV_EXACT = Object.fromEntries(["restart", "stopped", "withLlm", "rereading","linesAgain", "loadingModels", "reading", "erasing", "lettering", "cutting",
  "gpuOther", "gpuInUse", "gpuInUseLlm", "gpuOtherLlm", "gpuPicture", "linksOff", "notNow", "notNowEdit", "pageWaits", "noPagesLink", "needVlm", "notReady",
  "giveInput", "noPictures", "giveName", "stopFirst", "noPage", "noPoppler", "linkDown", "linkOpen", "badPicture",
  "noLibarchive", "epubLocked", "epubText", "memoryFull", "cardFull", "failed", "stripTooLarge", "stripFailed", "stripBroken", "boxNoText",
  "linkPrivate", "httpOnly", "notLinkBare", "notFile",
  // the cloud Worker's (deploy/worker/src)
  "anotherRunning", "tooQuick", "waitUploads", "starting", "noStart", "uploadLate", "noNews", "notNowCloud",
  // the multi-page edit (POST …/edits: find and replace, a name change)
  "unitsKeys", "unitsOnce", "pagesOnce", "whatKind", "giveEdits", "onlyEdits", "namesShape"].map((k) => [I18N.en["srv." + k], "srv." + k]));
// server sentences the page words differently in English too (the server's own words → the key)
SRV_EXACT["unsure text again, with the translator model"] = "srv.rereading";   // (transapp/jobs.py reading stage 3)
SRV_EXACT["found text, with the translator model"] = "srv.withLlm";   // (transapp/jobs.py: the finder's pieces copied)
// what a project is doing (transapp/worker/finder.py, transapp/jobs.py SIZE_LINE_NOTE); a page of a PDF download
Object.assign(SRV_EXACT, { "finding text": "step.detect", "finding text again": "srv.findAgain", "placing found text": "srv.placeText",
  "making large pages smaller": "srv.shrinking", "the picture cannot be read": "srv.badPicture" });
// (transapp/jobs.py, transapp/who.py NOT_NOW: the page's words name no sign of a button)
SRV_EXACT["this project is being worked on right now; ask again when it is done (or ⏹ Stop it first)"] = "srv.notNow";
SRV_EXACT["this project is being worked on right now; edit when it is done (or ⏹ Stop it first)"] = "srv.notNowEdit";
const SRV_PATTERNS = [
  [/^waiting: ([\s\S]+)$/, "srv.waiting", (m) => ({ reason: srvText(m[1]) })],
  [/^loading [\s\S]+$/, "srv.loading", () => ({})],   // (the finder's, the eraser's; the reader's has its own line above)
  [/^lettering again: ([\s\S]+)$/, "srv.letterAgain", (m) => ({ msg: srvText(m[1]) })],
  [/^(\d+) pages is more than (\d+); split the project$/, "srv.tooMany", (m) => ({ n: m[1], max: m[2] })],
  [/^the strip gives more than (\d+) pages; split the project$/, "srv.stripTooMany", (m) => ({ max: m[1] })],
  [/^cutting the strip into pages took longer than ([\d.]+) seconds; split the project or send it as pages$/, "srv.stripSlow", (m) => ({ s: m[1] })],
  [/^not a web link: ([\s\S]*)$/, "srv.notLink", (m) => ({ url: m[1] })],
  [/^at most (\d+) links$/, "srv.maxLinks", (m) => ({ n: m[1] })],
  // a page too large for a PDF download (?what=pdf): the server refuses it by page, size and the limit
  [/^page (.+?) is (\d+) x (\d+) px: more than ([\d.]+) megapixels, too large for a PDF download$/, "srv.pdfPageBig",
   (m) => ({ page: m[1], w: m[2], h: m[3], mp: m[4] })],
  [/^no finished page to export yet$/, "srv.noPageExport", () => ({})],
  [/^not enough free RAM to load the translator model \((\d+) GB free, needs (\d+) GB: gpu\.min_free_ram_gb\)$/, "srv.ram", (m) => ({ free: m[1], need: m[2] })],
  [/^the translator model is not installed: set (.+) in config\.toml$/, "srv.llmNotInstalled", (m) => ({ keys: m[1] })],
  [/^the translator model stopped while loading: ([\s\S]*)$/, "srv.llmStoppedLoading", (m) => ({ tail: m[1] })],
  [/^the translator model did not start within 4 minutes: ([\s\S]*)$/, "srv.llmSlow", (m) => ({ tail: m[1] })],
  [/^the translator model answered (\d+): ([\s\S]*)$/, "srv.llmAnswered", (m) => ({ code: m[1], detail: m[2] })],
  [/^the translator model cannot be reached at (\S+): ([\s\S]*)$/, "srv.llmUnreachable", (m) => ({ url: m[1], reason: m[2] })],
  [/^(?:Remote end closed connection without response|\[Errno \d+\] Connection reset by peer|IncompleteRead\([\s\S]*\))$/, "srv.llmGone", () => ({})],
  [/^line (\d+): the source text is empty \(tick “keep original” to leave a piece alone\)$/, "srv.lineEmpty", (m) => ({ k: m[1] })],
  [/^no line (\d+) on this page$/, "srv.noLine", (m) => ({ k: m[1] })],
  [/^line (\d+): the text is empty$/, "srv.lineBlank", (m) => ({ k: m[1] })],
  [/^line (\d+): the text is longer than (\d+) characters$/, "srv.lineLong", (m) => ({ k: m[1], max: m[2] })],
  [/^line (\d+): the text holds a broken character$/, "srv.lineBroken", (m) => ({ k: m[1] })],
  [/^units: a list of 1 to (\d+) lines$/, "srv.unitsList", (m) => ({ max: m[1] })],
  [/^pages: a list of at most (\d+) objects with page and units$/, "srv.pagesList", (m) => ({ max: m[1] })],
  // (the two a person can meet in the Proper nouns list are worded for a reader in English too)
  [/^name: 1 to (\d+) characters on one line$/, "srv.nameBad", (m) => ({ max: m[1] })],
  [/^names: at most (\d+)$/, "srv.namesFull", (m) => ({ max: m[1] })],
  [/^names: this name is in the list already in another spelling \(capitals or spaces\): change that one$/, "srv.nameTwin", () => ({})],
  [/^(detect|finder|inpaint|typeset|lettering) stopped \(code (-?\d+)\)$/, "srv.workerStopped",
   (m) => ({ step: t("step." + ({ finder: "detect", lettering: "typeset" }[m[1]] || m[1])), code: m[2] })],
  [/^its text is too long for the translator model even asked in four parts \(about (\d+) tokens for one part, room for (\d+) of the model's (\d+)\)/,
   "srv.textTooLong", (m) => ({ tokens: m[1], limit: m[2], ctx: m[3] })],
  [/^these pages need the translator model to read them, which sends it a picture of each text block/, "srv.needPicture", () => ({ name: t("form.picture") })],
  // a picture the page worker could not open (its exception names a path of the server: never shown)
  [/cannot identify image file|UnidentifiedImageError/, "srv.badPicture", () => ({})],
  [/^could not read the files: ([\s\S]*)$/, "srv.readFiles", (m) => ({ msg: srvText(m[1]) })],
  [/^([\s\S]+) is not a picture file$/, "srv.notPicture", (m) => ({ name: m[1] })],
  [/^([\s\S]+) is not a zip file$/, "srv.notZip", (m) => ({ name: m[1] })],
  [/^a project name is at most (\d+) characters \((\d+) in Korean, Japanese or Chinese; a letter with its accents counts once\)$/, "srv.nameLong", (m) => ({ max: m[1], half: m[2] })],
  [/^([\s\S]+) is too big: a page may have at most ([\d.]+) MB$/, "srv.pageTooBig", (m) => ({ name: m[1], mb: m[2] })],
  [/^([\s\S]+) is too big: its pages unpack to more than ([\d.]+) MB$/, "srv.zipTooBig", (m) => ({ name: m[1], mb: m[2] })],
  [/^([\s\S]+) is not a readable PDF$/, "srv.notPdf", (m) => ({ name: m[1] })],
  [/^([\s\S]+) is not a readable archive$/, "srv.notArchive", (m) => ({ name: m[1] })],
  // ---- the master files and the decode (transapp/pageimport.py): a TIFF / PSD / PDF page, and the decode's refusals
  [/^([\s\S]+) is not an epub$/, "srv.notEpub", (m) => ({ name: m[1] })],
  [/^this epub is not readable \(([\s\S]+) declares an entity\)$/, "srv.epubEntity", (m) => ({ what: m[1] })],
  [/^this epub is not readable \(([\s\S]+) declares a DTD with an internal subset\)$/, "srv.epubDtd", (m) => ({ what: m[1] })],
  [/^this epub is not readable \(([\s\S]+) is broken\)$/, "srv.epubBroken", (m) => ({ what: m[1] })],
  [/^this epub is not readable \(([\s\S]+) is too big\)$/, "srv.epubTooBig", (m) => ({ what: m[1] })],
  [/^this epub is not readable \(its XML files come to more than ([\d.]+) MB\)$/, "srv.epubAllTooBig", (m) => ({ mb: m[1] })],
  [/^([\s\S]+) has too many entries: an archive may have at most (\d+)$/, "srv.archiveFilled", (m) => ({ name: m[1], max: m[2] })],
  [/^([\s\S]+) holds two entries with the same name \(([\s\S]+)\)$/, "srv.archiveSameName", (m) => ({ name: m[1], entry: m[2] })],
  [/^([\s\S]+) holds no page pictures$/, "srv.archiveEmpty", (m) => ({ name: m[1] })],
  [/^([\s\S]+) is too big: an archive may have at most ([\d.]+) MB$/, "srv.archiveTooBig", (m) => ({ name: m[1], mb: m[2] })],
  [/^([\s\S]+): a Photoshop file cannot be read on this server \(it needs psd-tools\); save the page as PNG, JPEG or TIFF$/, "srv.noPsdTools", (m) => ({ name: m[1] })],
  [/^([\s\S]+) is a Photoshop file in a colour mode this server cannot read; save it in RGB, CMYK or Grayscale$/, "srv.psdMode", (m) => ({ name: m[1] })],
  [/^([\s\S]+) has no flattened picture inside \(Photoshop: save it with Maximize Compatibility on, or save the page as PNG or TIFF\)$/, "srv.psdFlat", (m) => ({ name: m[1] })],
  [/^([\s\S]+) has 32-bit samples; save it with 8 or 16 bits per channel$/, "srv.psdDeep", (m) => ({ name: m[1] })],
  [/^([\s\S]+) is locked \(a password or copy protection\); save it without the protection first$/, "srv.pdfLocked", (m) => ({ name: m[1] })],
  [/^the pages were too large to decode on this server; send smaller pages$/, "srv.decodeTooBig", () => ({})],
  [/^decoding the pages took longer than ([\d.]+) seconds; send fewer or smaller files at once$/, "srv.decodeSlow", (m) => ({ s: m[1] })],
  [/^the pages could not be decoded; send them as PNG or JPEG$/, "srv.decodeFailed", () => ({})],
  [/^([\s\S]+) cannot be read here; re-pack it as \.cbz$/, "srv.decodeUnreadable", (m) => ({ name: m[1] })],
  [/^([\s\S]+) has too many pixels: a page may have at most ([\d.]+) megapixels \(cut a long strip into parts\)$/, "srv.pageMegapixels", (m) => ({ name: m[1], mp: m[2] })],
  [/^([\s\S]+) is password-protected \(it is not translated\)$/, "srv.archiveLocked", (m) => ({ name: m[1] })],
  [/^([\s\S]+) holds a link, not a page picture$/, "srv.archiveLink", (m) => ({ name: m[1] })],
  [/^([\s\S]+) holds another archive, not a page picture$/, "srv.archiveNested", (m) => ({ name: m[1] })],
  [/^([\s\S]+): an entry names a path outside the project$/, "srv.archivePath", (m) => ({ name: m[1] })],
  [/^a file is too big: at most ([\d.]+) MB per file$/, "srv.tooBig", (m) => ({ mb: m[1] })],
  [/^the link answered with an error \((\d+)\)$/, "srv.linkHttp", (m) => ({ code: m[1] })],
  [/^the link gives more than (\d+) pages; split the project$/, "srv.linkTooMany", (m) => ({ max: m[1] })],
  [/^(\d+) pages is more than (\d+) per project on your plan; split the project$/, "srv.perPlan", (m) => ({ n: m[1], max: m[2] })],
  [/^([\s\S]+) is larger than (\d+) MB$/, "srv.largerThan", (m) => ({ name: m[1], mb: m[2] })],
  // 🤖 ✍ who translates (transapp/who.py TRANSLATED and the two switches of [agent] in config.toml)
  [/^page (.+?) is translated by this app already: tick its lines to let your AI agent redo them, or re-translate it$/, "srv.whoTranslated", (m) => ({ page: m[1] })],
  [/^"Finish the rest" is switched off in this app's settings \(config\.toml \[agent\] finish_rest\)$/, "srv.finishOff", () => ({})],
  [/^the style note is switched off in this app's settings \(config\.toml \[agent\] style_note\)$/, "srv.styleOff", () => ({})],
  [/^(\d+) projects are being translated; start this one when one of them is done$/, "srv.manyRunning", (m) => ({ n: m[1] })],
  // 🈂 of a page whose original texts another tab took away meanwhile (transapp/jobs.py redo): as the button says it
  [/^nothing to translate: no original text on [\s\S]+$/, "unit.noText", () => ({})],
  // a page's own error with the page before it
  [/^page (\S+): ([\s\S]+)$/, "srv.page", (m) => ({ page: m[1], msg: srvText(m[2]) })],
];
function srvText(s) {
  if (!s) return s;
  const str = String(s);
  if (SRV_EXACT[str]) return t(SRV_EXACT[str]);
  for (const [re, key, vars] of SRV_PATTERNS) {
    const m = str.match(re);
    if (m) { const v = vars(m); return "n" in v ? tn(key, v.n, v) : t(key, v); }
  }
  return str;
}

// ---------------------------------------------------------------- static texts in the page
function applyI18n(root = document) {
  const each = (attr, put) => root.querySelectorAll(`[${attr}]`).forEach((el) => { const k = el.getAttribute(attr); if (tHas(k)) put(el, t(k)); });
  each("data-i18n", (el, s) => { el.textContent = s; });
  each("data-i18n-html", (el, s) => { el.innerHTML = s; });   // our own dictionary text, never user input
  each("data-i18n-title", (el, s) => { el.title = s; });
  each("data-i18n-placeholder", (el, s) => { el.placeholder = s; });
  each("data-i18n-aria", (el, s) => { el.setAttribute("aria-label", s); });
  if (root === document && tHas("doc.title")) { if (window.prTitle) window.prTitle(); else document.title = t("doc.title"); }   // (projects.js: the open project's)
  if (root === document) i18nResay();
}
// ---------------------------------------------------------------- sentences said at a moment (a status line, a drawer's note)
// A sentence the page writes when something happens (saved, refused, 3 lines updated) is kept as its recipe, a function
// that words it in the page's language at the time it is called (e.g. () => t("key", { n })), never as the finished
// words, so a new page language words it again. A server's own sentence goes into the recipe's places as it came
// (captured once), so it stays exactly as the server sent it. tWords(x): the words of a recipe, or of a plain string.
// tSay(el, recipe): writes the words into el and keeps the recipe for el until el's text is written otherwise (or el
// leaves the page); applyI18n words every kept one again. A drawer drawn from its own state keeps the recipe in that
// state and calls tWords when it draws.
const tWords = (x) => (typeof x === "function" ? String(x() ?? "") : String(x ?? ""));
// tLater(t, "toast.done", { title }): the recipe of a sentence: its values are taken now (title as it is now), its words
// each time it is worded (the page's language then); toast() and the tips take recipes (a new language words them again)
const tLater = (f, ...a) => () => f(...a);
const I18N_SAID = new Map();   // element -> [its recipe, the words last written]
// every toast keeps its recipe here: the ones gone from the page are let go a moment later (not at once: an element is
// often worded before it is put on the page)
let i18nSaidSweep = 0;
function tSay(el, recipe) {
  if (!el) return "";
  const s = tWords(recipe);
  el.textContent = s;
  if (typeof recipe === "function" && s) I18N_SAID.set(el, [recipe, s]); else I18N_SAID.delete(el);
  if (I18N_SAID.size > 100 && !i18nSaidSweep) {
    i18nSaidSweep = setTimeout(() => { i18nSaidSweep = 0; for (const e of [...I18N_SAID.keys()]) if (!e.isConnected) I18N_SAID.delete(e); }, 2000);
  }
  return s;
}
function i18nResay() {
  for (const [el, [recipe, was]] of [...I18N_SAID]) {
    if (!el.isConnected || el.textContent !== was) { I18N_SAID.delete(el); continue; }   // gone, or written otherwise since
    let s;
    try { s = tWords(recipe); } catch (e) { I18N_SAID.delete(el); continue; }   // (a recipe that fails keeps its words; the rest go on)
    if (!s) { I18N_SAID.delete(el); continue; }
    el.textContent = s; I18N_SAID.set(el, [recipe, s]);
  }
}
// a new language: kept in this browser, static texts swapped, then app.js draws its built texts again (uiRelang)
function setUiLang(code, keep = true) {
  if (!i18nHas(code)) return;
  if (i18nPackNeeded(code)) { setUiLangPacked(code, keep); return; }
  UI_LANG = code; I18N_WAS = "";
  if (keep) { try { localStorage.setItem(I18N_KEY, code); } catch (e) { /* storage blocked: this visit only */ } }
  document.documentElement.lang = code;
  const sel = document.getElementById("ui-lang"); if (sel) sel.value = code;
  applyI18n(document);
  window.uiRelang?.();
}
// a language whose words are in a pack: the menu shows the choice at once, the pack is loaded, then the words swap. A pack that
// fails to load (no network; a tab opened before a release, whose sum for the file is the old one) leaves the page in the language
// it had and says to reload: the choice is saved, so the page comes back in it
function setUiLangPacked(code, keep = true) {
  const was = i18nPackNeeded(UI_LANG) ? I18N_WAS || "en" : UI_LANG;
  UI_LANG = code; I18N_WAS = was;
  if (keep) { try { localStorage.setItem(I18N_KEY, code); } catch (e) { /* storage blocked: this visit only */ } }
  document.documentElement.lang = code;
  const sel = document.getElementById("ui-lang"); if (sel) sel.value = code;
  i18nLoadPack(code).then(() => {
    if (UI_LANG !== code) return;   // another language was chosen meanwhile
    I18N_WAS = "";
    applyI18n(document);
    window.uiRelang?.();
  }, (e) => {
    console.warn(e.message + ": the page stays in " + was);
    if (UI_LANG !== code) return;
    UI_LANG = was; I18N_WAS = "";
    document.documentElement.lang = was;
    if (sel) sel.value = was;
    applyI18n(document);
    window.uiRelang?.();
    window.toast?.(tLater(t, "crypt.other"), false, 8000);   // (not as a failure: signed out, the page holds those back)
  });
}
// "Automatic": the saved choice is forgotten, so the browser's language counts again (now and on later visits)
function setUiLangAuto() {
  try { localStorage.removeItem(I18N_KEY); } catch (e) { /* storage blocked */ }
  I18N_URL = "";
  setUiLang(i18nBrowser(), false);
}
// the language saved in this browser ("" = none: automatic)
function uiLangSaved() { try { const s = localStorage.getItem(I18N_KEY); return i18nHas(s) ? s : ""; } catch (e) { return ""; } }
// the pages' words in place, then shown: a pack language loads its pack first (web/lang_boot.js hides the page meanwhile)
function i18nStart() {
  document.documentElement.lang = UI_LANG;
  const sel = document.getElementById("ui-lang");
  if (sel) { sel.value = UI_LANG; sel.onchange = () => setUiLang(sel.value); }
  if (!i18nPackNeeded(UI_LANG)) { applyI18n(document); document.documentElement.style.visibility = ""; return; }
  const code = UI_LANG;
  i18nLoadPack(code).then(() => {
    if (UI_LANG !== code) return;
    applyI18n(document);
    window.uiRelang?.();
    document.documentElement.style.visibility = "";
  }, (e) => {
    console.warn(e.message + ": the page shows in English");
    if (UI_LANG === code) { UI_LANG = "en"; document.documentElement.lang = "en"; if (sel) sel.value = "en"; }
    applyI18n(document);
    window.uiRelang?.();
    document.documentElement.style.visibility = "";
  });
}
document.addEventListener("DOMContentLoaded", i18nStart);   // before app.js's start (this file is loaded first)
// Shown sooner (another language than English, which web/lang_boot.js hides until its words are in place): this file
// runs right after the page's markup (its first script at the end of <body>, right after the #toast box: web/index.html
// and web/site.html), while the rest of the page's scripts still load (DOMContentLoaded waits for all of them, about a
// second more on a phone). A built-in language has its words now: they are put in place and the page is shown at once,
// if every text in sight has its word by then (a word that comes with a file loaded later would show in English: then
// the page stays hidden until i18nStart, as before). A pack language's pack is asked for now, and the page shown on the
// same terms once it is in. On a link to a sample, all this waits until its first page's two pictures are in (web/
// sample_boot.js SC_EARLY.picsDone): the page's words in sight make the browser ask for their language's UI fonts
// (web/uifonts/) at the highest priority, and those would share the line with the pictures. i18nStart still runs at
// DOMContentLoaded (the later files' words, the menu, uiRelang).
const I18N_SEEN = ["data-i18n", "data-i18n-html", "data-i18n-placeholder"];   // the attributes whose words are in sight
const I18N_HEAD_JOINS = ["accountI18nJoin", "layoutI18nJoin", "accessI18nJoin", "exportsI18nJoin"];   // files in <head>
function i18nShowSooner() {
  const root = document.documentElement;
  // (#toast: the page's markup is in; this file loaded anywhere else, and nothing changes)
  if (document.readyState !== "loading" || root.style.visibility !== "hidden" || !document.getElementById("toast")) return;
  const show = () => {
    if (document.readyState !== "loading" || root.style.visibility !== "hidden") return;
    // (the files loaded before this one join the dictionary at DOMContentLoaded: now too, so their words count)
    for (const f of I18N_HEAD_JOINS) if (typeof window[f] === "function") window[f]();
    applyI18n(document);
    const sel = I18N_SEEN.map((a) => `[${a}]`).join(",");
    const unworded = [...document.body.querySelectorAll(sel)].some((el) =>
      I18N_SEEN.some((a) => el.hasAttribute(a) && !tHas(el.getAttribute(a))) && el.getClientRects().length > 0);
    // the top bar's language picker names this language too (its first option, English, until i18nStart otherwise)
    const pick = document.getElementById("ui-lang");
    if (pick && [...pick.options].some((o) => o.value === UI_LANG)) pick.value = UI_LANG;
    if (!unworded) root.style.visibility = "";
  };
  const go = () => {
    if (document.readyState !== "loading") return;
    if (!i18nPackNeeded(UI_LANG)) show();
    else { const code = UI_LANG; i18nLoadPack(code).then(() => { if (UI_LANG === code) show(); }, () => { /* i18nStart says it */ }); }
  };
  const first = window.SC_EARLY?.picsDone;   // a link to a sample: its first page's two pictures first
  if (first) first.then(go, go); else go();
}
try { i18nShowSooner(); } catch (e) { /* shown at DOMContentLoaded, as before */ }
;
// /static/namecap.js
// SPDX-License-Identifier: AGPL-3.0-only
// A project name's one cap, the same rule as the server's transapp/namecap.py (both read tests/vectors/name_cap.json).
// Cleaned first: line breaks and tabs become spaces, other control and format characters go (a zero-width joiner, a
// zero-width non-joiner and the tag letters of a flag stay), runs of spaces become one, the ends are trimmed. Counted in
// grapheme clusters by the server's own rule (not Intl.Segmenter, whose answer differs by browser and even by Unicode
// version: this counts the same everywhere, and the same as the server), each 1 width unit, or 2 when it starts with a
// character of East Asian width W or F. At most NC_UNITS units and NC_BYTES bytes of UTF-8 (the hosted service seals at
// most that many). Change the cap here and in transapp/namecap.py; tests compare the two. A typed name is refused past
// the cap (the box keeps what was typed); a name made from a file name is cut at a word boundary (cut).
"use strict";
(function (root) {
  const NC_UNITS = 100, NC_BYTES = 1024;
  // East Asian Width W or F, as first, last pairs (Unicode 15.0; the same list as transapp/namecap.py WIDE)
  const NC_WIDE = [
// WIDE-BEGIN
    0x1100, 0x115F, 0x231A, 0x231B, 0x2329, 0x232A, 0x23E9, 0x23EC, 0x23F0, 0x23F0, 0x23F3, 0x23F3, 0x25FD, 0x25FE,
    0x2614, 0x2615, 0x2648, 0x2653, 0x267F, 0x267F, 0x2693, 0x2693, 0x26A1, 0x26A1, 0x26AA, 0x26AB, 0x26BD, 0x26BE,
    0x26C4, 0x26C5, 0x26CE, 0x26CE, 0x26D4, 0x26D4, 0x26EA, 0x26EA, 0x26F2, 0x26F3, 0x26F5, 0x26F5, 0x26FA, 0x26FA,
    0x26FD, 0x26FD, 0x2705, 0x2705, 0x270A, 0x270B, 0x2728, 0x2728, 0x274C, 0x274C, 0x274E, 0x274E, 0x2753, 0x2755,
    0x2757, 0x2757, 0x2795, 0x2797, 0x27B0, 0x27B0, 0x27BF, 0x27BF, 0x2B1B, 0x2B1C, 0x2B50, 0x2B50, 0x2B55, 0x2B55,
    0x2E80, 0x2E99, 0x2E9B, 0x2EF3, 0x2F00, 0x2FD5, 0x2FF0, 0x2FFB, 0x3000, 0x303E, 0x3041, 0x3096, 0x3099, 0x30FF,
    0x3105, 0x312F, 0x3131, 0x318E, 0x3190, 0x31E3, 0x31F0, 0x321E, 0x3220, 0x3247, 0x3250, 0x4DBF, 0x4E00, 0xA48C,
    0xA490, 0xA4C6, 0xA960, 0xA97C, 0xAC00, 0xD7A3, 0xF900, 0xFAFF, 0xFE10, 0xFE19, 0xFE30, 0xFE52, 0xFE54, 0xFE66,
    0xFE68, 0xFE6B, 0xFF01, 0xFF60, 0xFFE0, 0xFFE6, 0x16FE0, 0x16FE4, 0x16FF0, 0x16FF1, 0x17000, 0x187F7, 0x18800,
    0x18CD5, 0x18D00, 0x18D08, 0x1AFF0, 0x1AFF3, 0x1AFF5, 0x1AFFB, 0x1AFFD, 0x1AFFE, 0x1B000, 0x1B122, 0x1B132,
    0x1B132, 0x1B150, 0x1B152, 0x1B155, 0x1B155, 0x1B164, 0x1B167, 0x1B170, 0x1B2FB, 0x1F004, 0x1F004, 0x1F0CF,
    0x1F0CF, 0x1F18E, 0x1F18E, 0x1F191, 0x1F19A, 0x1F200, 0x1F202, 0x1F210, 0x1F23B, 0x1F240, 0x1F248, 0x1F250,
    0x1F251, 0x1F260, 0x1F265, 0x1F300, 0x1F320, 0x1F32D, 0x1F335, 0x1F337, 0x1F37C, 0x1F37E, 0x1F393, 0x1F3A0,
    0x1F3CA, 0x1F3CF, 0x1F3D3, 0x1F3E0, 0x1F3F0, 0x1F3F4, 0x1F3F4, 0x1F3F8, 0x1F43E, 0x1F440, 0x1F440, 0x1F442,
    0x1F4FC, 0x1F4FF, 0x1F53D, 0x1F54B, 0x1F54E, 0x1F550, 0x1F567, 0x1F57A, 0x1F57A, 0x1F595, 0x1F596, 0x1F5A4,
    0x1F5A4, 0x1F5FB, 0x1F64F, 0x1F680, 0x1F6C5, 0x1F6CC, 0x1F6CC, 0x1F6D0, 0x1F6D2, 0x1F6D5, 0x1F6D7, 0x1F6DC,
    0x1F6DF, 0x1F6EB, 0x1F6EC, 0x1F6F4, 0x1F6FC, 0x1F7E0, 0x1F7EB, 0x1F7F0, 0x1F7F0, 0x1F90C, 0x1F93A, 0x1F93C,
    0x1F945, 0x1F947, 0x1F9FF, 0x1FA70, 0x1FA7C, 0x1FA80, 0x1FA88, 0x1FA90, 0x1FABD, 0x1FABF, 0x1FAC5, 0x1FACE,
    0x1FADB, 0x1FAE0, 0x1FAE8, 0x1FAF0, 0x1FAF8, 0x20000, 0x2FFFD, 0x30000, 0x3FFFD,
// WIDE-END
  ];
  const SPACES = /[\t\n\v\f\r \x85\xa0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000]/g;
  const DROP = /[\p{Cc}\p{Cs}\u2028\u2029]|(?![\u200c\u200d\u{e0020}-\u{e007f}])\p{Cf}/gu;
  // Extend: combining marks that join a base (Mn, Me, ZWNJ, kana voiced marks, skin tones, tag letters) (347 ranges)
  const NC_EX = [
    0x0300, 0x036F, 0x0483, 0x0489, 0x0591, 0x05BD, 0x05BF, 0x05BF, 0x05C1, 0x05C2, 0x05C4, 0x05C5, 0x05C7,
    0x05C7, 0x0610, 0x061A, 0x064B, 0x065F, 0x0670, 0x0670, 0x06D6, 0x06DC, 0x06DF, 0x06E4, 0x06E7, 0x06E8,
    0x06EA, 0x06ED, 0x0711, 0x0711, 0x0730, 0x074A, 0x07A6, 0x07B0, 0x07EB, 0x07F3, 0x07FD, 0x07FD, 0x0816,
    0x0819, 0x081B, 0x0823, 0x0825, 0x0827, 0x0829, 0x082D, 0x0859, 0x085B, 0x0898, 0x089F, 0x08CA, 0x08E1,
    0x08E3, 0x0902, 0x093A, 0x093A, 0x093C, 0x093C, 0x0941, 0x0948, 0x094D, 0x094D, 0x0951, 0x0957, 0x0962,
    0x0963, 0x0981, 0x0981, 0x09BC, 0x09BC, 0x09C1, 0x09C4, 0x09CD, 0x09CD, 0x09E2, 0x09E3, 0x09FE, 0x09FE,
    0x0A01, 0x0A02, 0x0A3C, 0x0A3C, 0x0A41, 0x0A42, 0x0A47, 0x0A48, 0x0A4B, 0x0A4D, 0x0A51, 0x0A51, 0x0A70,
    0x0A71, 0x0A75, 0x0A75, 0x0A81, 0x0A82, 0x0ABC, 0x0ABC, 0x0AC1, 0x0AC5, 0x0AC7, 0x0AC8, 0x0ACD, 0x0ACD,
    0x0AE2, 0x0AE3, 0x0AFA, 0x0AFF, 0x0B01, 0x0B01, 0x0B3C, 0x0B3C, 0x0B3F, 0x0B3F, 0x0B41, 0x0B44, 0x0B4D,
    0x0B4D, 0x0B55, 0x0B56, 0x0B62, 0x0B63, 0x0B82, 0x0B82, 0x0BC0, 0x0BC0, 0x0BCD, 0x0BCD, 0x0C00, 0x0C00,
    0x0C04, 0x0C04, 0x0C3C, 0x0C3C, 0x0C3E, 0x0C40, 0x0C46, 0x0C48, 0x0C4A, 0x0C4D, 0x0C55, 0x0C56, 0x0C62,
    0x0C63, 0x0C81, 0x0C81, 0x0CBC, 0x0CBC, 0x0CBF, 0x0CBF, 0x0CC6, 0x0CC6, 0x0CCC, 0x0CCD, 0x0CE2, 0x0CE3,
    0x0D00, 0x0D01, 0x0D3B, 0x0D3C, 0x0D41, 0x0D44, 0x0D4D, 0x0D4D, 0x0D62, 0x0D63, 0x0D81, 0x0D81, 0x0DCA,
    0x0DCA, 0x0DD2, 0x0DD4, 0x0DD6, 0x0DD6, 0x0E31, 0x0E31, 0x0E34, 0x0E3A, 0x0E47, 0x0E4E, 0x0EB1, 0x0EB1,
    0x0EB4, 0x0EBC, 0x0EC8, 0x0ECE, 0x0F18, 0x0F19, 0x0F35, 0x0F35, 0x0F37, 0x0F37, 0x0F39, 0x0F39, 0x0F71,
    0x0F7E, 0x0F80, 0x0F84, 0x0F86, 0x0F87, 0x0F8D, 0x0F97, 0x0F99, 0x0FBC, 0x0FC6, 0x0FC6, 0x102D, 0x1030,
    0x1032, 0x1037, 0x1039, 0x103A, 0x103D, 0x103E, 0x1058, 0x1059, 0x105E, 0x1060, 0x1071, 0x1074, 0x1082,
    0x1082, 0x1085, 0x1086, 0x108D, 0x108D, 0x109D, 0x109D, 0x135D, 0x135F, 0x1712, 0x1714, 0x1732, 0x1733,
    0x1752, 0x1753, 0x1772, 0x1773, 0x17B4, 0x17B5, 0x17B7, 0x17BD, 0x17C6, 0x17C6, 0x17C9, 0x17D3, 0x17DD,
    0x17DD, 0x180B, 0x180D, 0x180F, 0x180F, 0x1885, 0x1886, 0x18A9, 0x18A9, 0x1920, 0x1922, 0x1927, 0x1928,
    0x1932, 0x1932, 0x1939, 0x193B, 0x1A17, 0x1A18, 0x1A1B, 0x1A1B, 0x1A56, 0x1A56, 0x1A58, 0x1A5E, 0x1A60,
    0x1A60, 0x1A62, 0x1A62, 0x1A65, 0x1A6C, 0x1A73, 0x1A7C, 0x1A7F, 0x1A7F, 0x1AB0, 0x1ACE, 0x1B00, 0x1B03,
    0x1B34, 0x1B34, 0x1B36, 0x1B3A, 0x1B3C, 0x1B3C, 0x1B42, 0x1B42, 0x1B6B, 0x1B73, 0x1B80, 0x1B81, 0x1BA2,
    0x1BA5, 0x1BA8, 0x1BA9, 0x1BAB, 0x1BAD, 0x1BE6, 0x1BE6, 0x1BE8, 0x1BE9, 0x1BED, 0x1BED, 0x1BEF, 0x1BF1,
    0x1C2C, 0x1C33, 0x1C36, 0x1C37, 0x1CD0, 0x1CD2, 0x1CD4, 0x1CE0, 0x1CE2, 0x1CE8, 0x1CED, 0x1CED, 0x1CF4,
    0x1CF4, 0x1CF8, 0x1CF9, 0x1DC0, 0x1DFF, 0x200C, 0x200C, 0x20D0, 0x20F0, 0x2CEF, 0x2CF1, 0x2D7F, 0x2D7F,
    0x2DE0, 0x2DFF, 0x302A, 0x302D, 0x3099, 0x309A, 0xA66F, 0xA672, 0xA674, 0xA67D, 0xA69E, 0xA69F, 0xA6F0,
    0xA6F1, 0xA802, 0xA802, 0xA806, 0xA806, 0xA80B, 0xA80B, 0xA825, 0xA826, 0xA82C, 0xA82C, 0xA8C4, 0xA8C5,
    0xA8E0, 0xA8F1, 0xA8FF, 0xA8FF, 0xA926, 0xA92D, 0xA947, 0xA951, 0xA980, 0xA982, 0xA9B3, 0xA9B3, 0xA9B6,
    0xA9B9, 0xA9BC, 0xA9BD, 0xA9E5, 0xA9E5, 0xAA29, 0xAA2E, 0xAA31, 0xAA32, 0xAA35, 0xAA36, 0xAA43, 0xAA43,
    0xAA4C, 0xAA4C, 0xAA7C, 0xAA7C, 0xAAB0, 0xAAB0, 0xAAB2, 0xAAB4, 0xAAB7, 0xAAB8, 0xAABE, 0xAABF, 0xAAC1,
    0xAAC1, 0xAAEC, 0xAAED, 0xAAF6, 0xAAF6, 0xABE5, 0xABE5, 0xABE8, 0xABE8, 0xABED, 0xABED, 0xFB1E, 0xFB1E,
    0xFE00, 0xFE0F, 0xFE20, 0xFE2F, 0xFF9E, 0xFF9F, 0x101FD, 0x101FD, 0x102E0, 0x102E0, 0x10376, 0x1037A,
    0x10A01, 0x10A03, 0x10A05, 0x10A06, 0x10A0C, 0x10A0F, 0x10A38, 0x10A3A, 0x10A3F, 0x10A3F, 0x10AE5, 0x10AE6,
    0x10D24, 0x10D27, 0x10EAB, 0x10EAC, 0x10EFD, 0x10EFF, 0x10F46, 0x10F50, 0x10F82, 0x10F85, 0x11001, 0x11001,
    0x11038, 0x11046, 0x11070, 0x11070, 0x11073, 0x11074, 0x1107F, 0x11081, 0x110B3, 0x110B6, 0x110B9, 0x110BA,
    0x110C2, 0x110C2, 0x11100, 0x11102, 0x11127, 0x1112B, 0x1112D, 0x11134, 0x11173, 0x11173, 0x11180, 0x11181,
    0x111B6, 0x111BE, 0x111C9, 0x111CC, 0x111CF, 0x111CF, 0x1122F, 0x11231, 0x11234, 0x11234, 0x11236, 0x11237,
    0x1123E, 0x1123E, 0x11241, 0x11241, 0x112DF, 0x112DF, 0x112E3, 0x112EA, 0x11300, 0x11301, 0x1133B, 0x1133C,
    0x11340, 0x11340, 0x11366, 0x1136C, 0x11370, 0x11374, 0x11438, 0x1143F, 0x11442, 0x11444, 0x11446, 0x11446,
    0x1145E, 0x1145E, 0x114B3, 0x114B8, 0x114BA, 0x114BA, 0x114BF, 0x114C0, 0x114C2, 0x114C3, 0x115B2, 0x115B5,
    0x115BC, 0x115BD, 0x115BF, 0x115C0, 0x115DC, 0x115DD, 0x11633, 0x1163A, 0x1163D, 0x1163D, 0x1163F, 0x11640,
    0x116AB, 0x116AB, 0x116AD, 0x116AD, 0x116B0, 0x116B5, 0x116B7, 0x116B7, 0x1171D, 0x1171F, 0x11722, 0x11725,
    0x11727, 0x1172B, 0x1182F, 0x11837, 0x11839, 0x1183A, 0x1193B, 0x1193C, 0x1193E, 0x1193E, 0x11943, 0x11943,
    0x119D4, 0x119D7, 0x119DA, 0x119DB, 0x119E0, 0x119E0, 0x11A01, 0x11A0A, 0x11A33, 0x11A38, 0x11A3B, 0x11A3E,
    0x11A47, 0x11A47, 0x11A51, 0x11A56, 0x11A59, 0x11A5B, 0x11A8A, 0x11A96, 0x11A98, 0x11A99, 0x11C30, 0x11C36,
    0x11C38, 0x11C3D, 0x11C3F, 0x11C3F, 0x11C92, 0x11CA7, 0x11CAA, 0x11CB0, 0x11CB2, 0x11CB3, 0x11CB5, 0x11CB6,
    0x11D31, 0x11D36, 0x11D3A, 0x11D3A, 0x11D3C, 0x11D3D, 0x11D3F, 0x11D45, 0x11D47, 0x11D47, 0x11D90, 0x11D91,
    0x11D95, 0x11D95, 0x11D97, 0x11D97, 0x11EF3, 0x11EF4, 0x11F00, 0x11F01, 0x11F36, 0x11F3A, 0x11F40, 0x11F40,
    0x11F42, 0x11F42, 0x13440, 0x13440, 0x13447, 0x13455, 0x16AF0, 0x16AF4, 0x16B30, 0x16B36, 0x16F4F, 0x16F4F,
    0x16F8F, 0x16F92, 0x16FE4, 0x16FE4, 0x1BC9D, 0x1BC9E, 0x1CF00, 0x1CF2D, 0x1CF30, 0x1CF46, 0x1D167, 0x1D169,
    0x1D17B, 0x1D182, 0x1D185, 0x1D18B, 0x1D1AA, 0x1D1AD, 0x1D242, 0x1D244, 0x1DA00, 0x1DA36, 0x1DA3B, 0x1DA6C,
    0x1DA75, 0x1DA75, 0x1DA84, 0x1DA84, 0x1DA9B, 0x1DA9F, 0x1DAA1, 0x1DAAF, 0x1E000, 0x1E006, 0x1E008, 0x1E018,
    0x1E01B, 0x1E021, 0x1E023, 0x1E024, 0x1E026, 0x1E02A, 0x1E08F, 0x1E08F, 0x1E130, 0x1E136, 0x1E2AE, 0x1E2AE,
    0x1E2EC, 0x1E2EF, 0x1E4EC, 0x1E4EF, 0x1E8D0, 0x1E8D6, 0x1E944, 0x1E94A, 0x1F3FB, 0x1F3FF, 0xE0020, 0xE007F,
    0xE0100, 0xE01EF,
  ];
  // SpacingMark: Mc less UAX #29's exclusions, plus Thai SARA AM and Lao VOWEL SIGN AM (172 ranges)
  const NC_SM = [
    0x0903, 0x0903, 0x093B, 0x093B, 0x093E, 0x0940, 0x0949, 0x094C, 0x094E, 0x094F, 0x0982, 0x0983, 0x09BE,
    0x09C0, 0x09C7, 0x09C8, 0x09CB, 0x09CC, 0x09D7, 0x09D7, 0x0A03, 0x0A03, 0x0A3E, 0x0A40, 0x0A83, 0x0A83,
    0x0ABE, 0x0AC0, 0x0AC9, 0x0AC9, 0x0ACB, 0x0ACC, 0x0B02, 0x0B03, 0x0B3E, 0x0B3E, 0x0B40, 0x0B40, 0x0B47,
    0x0B48, 0x0B4B, 0x0B4C, 0x0B57, 0x0B57, 0x0BBE, 0x0BBF, 0x0BC1, 0x0BC2, 0x0BC6, 0x0BC8, 0x0BCA, 0x0BCC,
    0x0BD7, 0x0BD7, 0x0C01, 0x0C03, 0x0C41, 0x0C44, 0x0C82, 0x0C83, 0x0CBE, 0x0CBE, 0x0CC0, 0x0CC4, 0x0CC7,
    0x0CC8, 0x0CCA, 0x0CCB, 0x0CD5, 0x0CD6, 0x0CF3, 0x0CF3, 0x0D02, 0x0D03, 0x0D3E, 0x0D40, 0x0D46, 0x0D48,
    0x0D4A, 0x0D4C, 0x0D57, 0x0D57, 0x0D82, 0x0D83, 0x0DCF, 0x0DD1, 0x0DD8, 0x0DDF, 0x0DF2, 0x0DF3, 0x0E33,
    0x0E33, 0x0EB3, 0x0EB3, 0x0F3E, 0x0F3F, 0x0F7F, 0x0F7F, 0x1031, 0x1031, 0x103B, 0x103C, 0x1056, 0x1057,
    0x1084, 0x1084, 0x1715, 0x1715, 0x1734, 0x1734, 0x17B6, 0x17B6, 0x17BE, 0x17C5, 0x17C7, 0x17C8, 0x1923,
    0x1926, 0x1929, 0x192B, 0x1930, 0x1931, 0x1933, 0x1938, 0x1A19, 0x1A1A, 0x1A55, 0x1A55, 0x1A57, 0x1A57,
    0x1A6D, 0x1A72, 0x1B04, 0x1B04, 0x1B35, 0x1B35, 0x1B3B, 0x1B3B, 0x1B3D, 0x1B41, 0x1B43, 0x1B44, 0x1B82,
    0x1B82, 0x1BA1, 0x1BA1, 0x1BA6, 0x1BA7, 0x1BAA, 0x1BAA, 0x1BE7, 0x1BE7, 0x1BEA, 0x1BEC, 0x1BEE, 0x1BEE,
    0x1BF2, 0x1BF3, 0x1C24, 0x1C2B, 0x1C34, 0x1C35, 0x1CE1, 0x1CE1, 0x1CF7, 0x1CF7, 0x302E, 0x302F, 0xA823,
    0xA824, 0xA827, 0xA827, 0xA880, 0xA881, 0xA8B4, 0xA8C3, 0xA952, 0xA953, 0xA983, 0xA983, 0xA9B4, 0xA9B5,
    0xA9BA, 0xA9BB, 0xA9BE, 0xA9C0, 0xAA2F, 0xAA30, 0xAA33, 0xAA34, 0xAA4D, 0xAA4D, 0xAAEB, 0xAAEB, 0xAAEE,
    0xAAEF, 0xAAF5, 0xAAF5, 0xABE3, 0xABE4, 0xABE6, 0xABE7, 0xABE9, 0xABEA, 0xABEC, 0xABEC, 0x11000, 0x11000,
    0x11002, 0x11002, 0x11082, 0x11082, 0x110B0, 0x110B2, 0x110B7, 0x110B8, 0x1112C, 0x1112C, 0x11145, 0x11146,
    0x11182, 0x11182, 0x111B3, 0x111B5, 0x111BF, 0x111C0, 0x111CE, 0x111CE, 0x1122C, 0x1122E, 0x11232, 0x11233,
    0x11235, 0x11235, 0x112E0, 0x112E2, 0x11302, 0x11303, 0x1133E, 0x1133F, 0x11341, 0x11344, 0x11347, 0x11348,
    0x1134B, 0x1134D, 0x11357, 0x11357, 0x11362, 0x11363, 0x11435, 0x11437, 0x11440, 0x11441, 0x11445, 0x11445,
    0x114B0, 0x114B2, 0x114B9, 0x114B9, 0x114BB, 0x114BE, 0x114C1, 0x114C1, 0x115AF, 0x115B1, 0x115B8, 0x115BB,
    0x115BE, 0x115BE, 0x11630, 0x11632, 0x1163B, 0x1163C, 0x1163E, 0x1163E, 0x116AC, 0x116AC, 0x116AE, 0x116AF,
    0x116B6, 0x116B6, 0x11726, 0x11726, 0x1182C, 0x1182E, 0x11838, 0x11838, 0x11930, 0x11935, 0x11937, 0x11938,
    0x1193D, 0x1193D, 0x11940, 0x11940, 0x11942, 0x11942, 0x119D1, 0x119D3, 0x119DC, 0x119DF, 0x119E4, 0x119E4,
    0x11A39, 0x11A39, 0x11A57, 0x11A58, 0x11A97, 0x11A97, 0x11C2F, 0x11C2F, 0x11C3E, 0x11C3E, 0x11CA9, 0x11CA9,
    0x11CB1, 0x11CB1, 0x11CB4, 0x11CB4, 0x11D8A, 0x11D8E, 0x11D93, 0x11D94, 0x11D96, 0x11D96, 0x11EF5, 0x11EF6,
    0x11F03, 0x11F03, 0x11F34, 0x11F35, 0x11F3E, 0x11F3F, 0x11F41, 0x11F41, 0x16F51, 0x16F87, 0x16FF0, 0x16FF1,
    0x1D165, 0x1D166, 0x1D16D, 0x1D172,
  ];
  // Extended_Pictographic (the server's _PICT): an emoji after ZWJ joins it (57 ranges)
  const NC_PICT = [
    0x00A9, 0x00A9, 0x00AE, 0x00AE, 0x203C, 0x203C, 0x2049, 0x2049, 0x2122, 0x2122, 0x2139, 0x2139, 0x2194,
    0x2199, 0x21A9, 0x21AA, 0x231A, 0x231B, 0x2328, 0x2328, 0x2388, 0x2388, 0x23CF, 0x23CF, 0x23E9, 0x23F3,
    0x23F8, 0x23FA, 0x24C2, 0x24C2, 0x25AA, 0x25AB, 0x25B6, 0x25B6, 0x25C0, 0x25C0, 0x25FB, 0x25FE, 0x2600,
    0x27BF, 0x2934, 0x2935, 0x2B05, 0x2B07, 0x2B1B, 0x2B1C, 0x2B50, 0x2B50, 0x2B55, 0x2B55, 0x3030, 0x3030,
    0x303D, 0x303D, 0x3297, 0x3297, 0x3299, 0x3299, 0x1F000, 0x1F0FF, 0x1F10D, 0x1F10F, 0x1F12F, 0x1F12F,
    0x1F16C, 0x1F171, 0x1F17E, 0x1F17F, 0x1F18E, 0x1F18E, 0x1F191, 0x1F19A, 0x1F1AD, 0x1F1E5, 0x1F201, 0x1F20F,
    0x1F21A, 0x1F21A, 0x1F22F, 0x1F22F, 0x1F232, 0x1F23A, 0x1F23C, 0x1F23F, 0x1F249, 0x1F3FA, 0x1F400, 0x1F53D,
    0x1F546, 0x1F64F, 0x1F680, 0x1F6FF, 0x1F774, 0x1F77F, 0x1F7D5, 0x1F7FF, 0x1F80C, 0x1F80F, 0x1F848, 0x1F84F,
    0x1F85A, 0x1F85F, 0x1F888, 0x1F88F, 0x1F8AE, 0x1F8FF, 0x1F90C, 0x1F93A, 0x1F93C, 0x1F945, 0x1F947, 0x1FAFF,
    0x1FC00, 0x1FFFD,
  ];
  const enc = new TextEncoder();

  // a code point in a [first, last, …] table, by binary search
  function inRanges(cp, table) {
    let lo = 0, hi = table.length / 2 - 1;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      if (cp < table[2 * mid]) hi = mid - 1;
      else if (cp > table[2 * mid + 1]) lo = mid + 1;
      else return true;
    }
    return false;
  }
  const wide = (cp) => inRanges(cp, NC_WIDE);
  const pict = (cp) => inRanges(cp, NC_PICT);
  // the name as it is stored
  function clean(s) {
    return String(s ?? "").replace(SPACES, " ").replace(DROP, "").split(" ").filter(Boolean).join(" ");
  }
  // a cleaned name's clusters, by the server's rule (UAX #29: marks, joiners, emoji and jamo join their base)
  function _kind(cp) {
    if (cp >= 0x1F1E6 && cp <= 0x1F1FF) return "RI";
    if (cp === 0x200D) return "ZWJ";
    if ((cp >= 0x1100 && cp <= 0x115F) || (cp >= 0xA960 && cp <= 0xA97C)) return "L";
    if ((cp >= 0x1160 && cp <= 0x11A7) || (cp >= 0xD7B0 && cp <= 0xD7C6)) return "V";
    if ((cp >= 0x11A8 && cp <= 0x11FF) || (cp >= 0xD7CB && cp <= 0xD7FB)) return "T";
    if (cp >= 0xAC00 && cp <= 0xD7A3) return (cp - 0xAC00) % 28 === 0 ? "LV" : "LVT";
    if (inRanges(cp, NC_EX)) return "EX";
    if (inRanges(cp, NC_SM)) return "SM";
    if (pict(cp)) return "PICT";
    return "";
  }
  function clusters(s) {
    const out = [];
    let prev = null, ri = 0, ep = false, epZwj = false;
    for (const ch of s) {
      const cp = ch.codePointAt(0), k = _kind(cp);
      let join = false;
      if (prev !== null) {
        if (k === "EX" || k === "ZWJ" || k === "SM") join = true;
        else if (prev === "L" && (k === "L" || k === "V" || k === "LV" || k === "LVT")) join = true;
        else if ((prev === "LV" || prev === "V") && (k === "V" || k === "T")) join = true;
        else if ((prev === "LVT" || prev === "T") && k === "T") join = true;
        else if (k === "PICT" && epZwj) join = true;
        else if (prev === "RI" && k === "RI" && ri % 2 === 1) join = true;
      }
      if (join) out[out.length - 1] += ch; else out.push(ch);
      if (k === "PICT") { ep = true; epZwj = false; }
      else if (k === "EX") { epZwj = false; }
      else if (k === "ZWJ") { epZwj = ep; ep = false; }
      else { ep = false; epZwj = false; }
      ri = k === "RI" ? ri + 1 : 0;
      prev = k;
    }
    return out;
  }
  const width = (c) => (wide(c.codePointAt(0)) ? 2 : 1);
  const bytes = (s) => enc.encode(s).length;
  function units(s) { let u = 0; for (const c of clusters(s)) u += width(c); return u; }
  const fits = (s) => units(s) <= NC_UNITS && bytes(s) <= NC_BYTES;
  // the room a typed name leaves (negative = over), counted like the cap: units, and the bytes' share of the cap
  function room(s) {
    const c = clean(s), byU = NC_UNITS - units(c), byB = Math.floor((NC_BYTES - bytes(c)) / (NC_BYTES / NC_UNITS));
    return Math.min(byU, byB);
  }
  const BREAK_AFTER = new Set(["/", "_", "-"]);
  // a name made from a file name -> cut to the cap at the last space (or after the last "/", "_", "-") keeping at least
  // half of the cap, else where the cap falls; no mark is added
  function cut(s) {
    const c = clean(s);
    if (fits(c)) return c;
    const cl = clusters(c);
    let kept = 0, u = 0, b = 0;
    for (const x of cl) {
      const xu = width(x), xb = bytes(x);
      if (u + xu > NC_UNITS || b + xb > NC_BYTES) break;
      u += xu; b += xb; kept += 1;
    }
    if (cl[kept] !== " ") {
      let best = null, run = 0;
      for (let i = 0; i < kept; i++) {
        run += width(cl[i]);
        if (run < NC_UNITS / 2) continue;
        if (cl[i] === " ") best = i; else if (BREAK_AFTER.has(cl[i])) best = i + 1;
      }
      if (best !== null) kept = best;
    }
    const k = cl.slice(0, kept).join("");
    return k.replace(/[ /_-]+$/, "") || k;
  }
  const api = { UNITS: NC_UNITS, BYTES: NC_BYTES, clean, clusters, units, fits, room, cut };
  root.NameCap = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
;
// /static/crypto.js
// SPDX-License-Identifier: AGPL-3.0-only
// Willtoon: the page's encryption (deploy/PRIVACY_DESIGN.md §2-3). The exact bytes are in docs/CRYPTO_FORMAT.md; the GPU
// job's twin is deploy/crypt.py; tests/vectors/crypto_v1.json proves both write the same bytes. WebCrypto only (no library,
// no home-made cryptography): AES-256-GCM, HKDF-SHA-256, PBKDF2-HMAC-SHA-256, ECDH P-256, crypto.getRandomValues.
// Loaded as a plain <script> (one global, WTCrypto) and by Node for the tests (module.exports). Every failure throws a
// WTCrypto.CryptError with a .code (docs/CRYPTO_FORMAT.md §9) and a message without content; nothing returns part of a
// plaintext. Keys are non-extractable CryptoKeys; raw key bytes exist only inside one call (comments say where) and are
// zero-filled after it (best effort: a JS engine may have copied them; strings such as the recovery code cannot be wiped).
"use strict";
const WTCrypto = (() => {
  const CHUNK = 1048576, TAG = 16, SALT = 16, NONCE = 12, HEADER = 20, MAX_CHUNKS = 2 ** 32;
  const ITER_DEFAULT = 600000, ITER_MAX = 10000000, TEXT_MAX = 65536, FIELD_MAX = 1024, TASK_MAX = 1048576;
  const INFO = { file: "willtoon file v1", wrap: "willtoon wrap v1", text: "willtoon text v1", id: "willtoon account id v1",
    task: "willtoon task v1" };
  const te = new TextEncoder();
  const MAGIC = te.encode("WTN1");
  const cr = () => globalThis.crypto;   // looked up at each call (Node 18 tests install it after loading this file)
  const sub = () => cr().subtle;

  class CryptError extends Error {
    constructor(code, msg) { super(msg ? code + ": " + msg : code); this.name = "CryptError"; this.code = code; }
  }
  const fail = (code, msg) => { throw new CryptError(code, msg); };

  // ---------------------------------------------------------------- bytes
  const u8 = (x) => x instanceof Uint8Array ? x : x instanceof ArrayBuffer ? new Uint8Array(x)
    : ArrayBuffer.isView(x) ? new Uint8Array(x.buffer, x.byteOffset, x.byteLength) : fail("bad_args", "bytes expected");
  function concat(...parts) {
    const all = parts.map((p) => Array.isArray(p) ? Uint8Array.from(p) : u8(p));
    const out = new Uint8Array(all.reduce((n, p) => n + p.length, 0));
    let o = 0; for (const p of all) { out.set(p, o); o += p.length; }
    return out;
  }
  const u32 = (n) => { const b = new Uint8Array(4); new DataView(b.buffer).setUint32(0, n); return b; };
  const u64 = (n) => { const b = new Uint8Array(8), d = new DataView(b.buffer); d.setUint32(0, Math.floor(n / 2 ** 32)); d.setUint32(4, n >>> 0); return b; };
  // a length-prefixed UTF-8 field of the additional data: "a|b" + "c" can never equal "a" + "b|c"
  function wellFormed(s) {   // TextEncoder would turn a lone surrogate into U+FFFD silently; Python refuses it: so do we
    for (let i = 0; i < s.length; i++) {
      const c = s.charCodeAt(i);
      if (c >= 0xd800 && c <= 0xdbff) { const d = s.charCodeAt(i + 1); if (!(d >= 0xdc00 && d <= 0xdfff)) return false; i++; }
      else if (c >= 0xdc00 && c <= 0xdfff) return false;
    }
    return true;
  }
  function field(s, what) {
    if (typeof s !== "string" || !s) fail("bad_args", what + " missing");
    if (!wellFormed(s)) fail("bad_args", what + " not valid Unicode");
    const b = te.encode(s);
    if (b.length > FIELD_MAX) fail("bad_args", what + " too long");
    return concat(u32(b.length), b);
  }
  const hex = (b) => Array.from(u8(b), (x) => x.toString(16).padStart(2, "0")).join("");
  function b64e(b) {
    b = u8(b); let s = "";
    for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode.apply(null, b.subarray(i, i + 0x8000));
    return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  }
  function b64d(s, what) {   // base64url without padding; only the one canonical spelling is accepted
    if (typeof s !== "string" || !/^[A-Za-z0-9_-]*$/.test(s) || s.length % 4 === 1) fail("bad_format", what);
    const bin = atob(s.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((s.length + 3) % 4));
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    if (b64e(out) !== s) fail("bad_format", what);
    return out;
  }
  const rand = (n) => cr().getRandomValues(new Uint8Array(n));
  function utf8(b) {
    try { return new TextDecoder("utf-8", { fatal: true }).decode(b); } catch (e) { return fail("bad_format", "not UTF-8"); }
  }

  // ---------------------------------------------------------------- primitives (WebCrypto)
  const isHkdf = (k) => !!k && typeof k === "object" && k.algorithm && k.algorithm.name === "HKDF";
  const needKey = (k, what) => isHkdf(k) || fail("bad_args", what + " must be a CryptoKey of WTCrypto");
  const hkdfBase = (raw) => sub().importKey("raw", raw, "HKDF", false, ["deriveKey", "deriveBits"]);
  const hkdfAes = (base, salt, info, usages) => sub().deriveKey({ name: "HKDF", hash: "SHA-256", salt, info },
    base, { name: "AES-GCM", length: 256 }, false, usages || ["encrypt", "decrypt"]);
  const gcmEnc = async (key, iv, ad, pt) =>
    new Uint8Array(await sub().encrypt({ name: "AES-GCM", iv, additionalData: ad, tagLength: 128 }, key, pt));
  async function gcmDec(key, iv, ad, ct) {
    try { return new Uint8Array(await sub().decrypt({ name: "AES-GCM", iv, additionalData: ad, tagLength: 128 }, key, ct)); }
    catch (e) { return fail("auth", "does not open (wrong key, wrong context or changed bytes)"); }
  }
  // subkeys of the account key: one purpose each (the AK itself never encrypts anything)
  const akSub = (ak, info) => { needKey(ak, "account key"); return hkdfAes(ak, new Uint8Array(0), te.encode(info)); };

  // ---------------------------------------------------------------- the account key and its recovery code
  async function accountKeyId(ak) {
    needKey(ak, "account key");
    return hex(await sub().deriveBits({ name: "HKDF", hash: "SHA-256", salt: new Uint8Array(0), info: te.encode(INFO.id) }, ak, 64));
  }
  // Crockford base32 letters (no I L O U); "W1" + 52 letters of key + 6 check letters = 60, shown as 15 groups of 4.
  // The check is the BCH checksum of bech32m (BIP-173 generator, BIP-350 constant) over the 60 five-bit values: every
  // error touching at most 4 letters is caught (tests/: every single wrong letter and every swapped pair, exhaustively).
  const B32 = "0123456789ABCDEFGHJKMNPQRSTVWXYZ", PREFIX = [28, 1], BCH_CONST = 0x2bc830a3;
  const GEN = [0x3b6a57b2, 0x26508e6d, 0x1ea119fa, 0x3d4233dd, 0x2a1462b3];
  function polymod(vals) {
    let c = 1;
    for (const v of vals) {
      const top = c >>> 25;
      c = (((c & 0x1ffffff) << 5) ^ v) >>> 0;
      for (let i = 0; i < 5; i++) if ((top >>> i) & 1) c = (c ^ GEN[i]) >>> 0;
    }
    return c;
  }
  function codeOf(raw) {   // 32 bytes -> "W1XX-XXXX-…"
    const vals = [...PREFIX]; let acc = 0, bits = 0;
    for (const byte of raw) {
      acc = (acc << 8) | byte; bits += 8;
      while (bits >= 5) { bits -= 5; vals.push((acc >>> bits) & 31); }
      acc &= (1 << bits) - 1;
    }
    vals.push((acc << (5 - bits)) & 31);   // 256 = 51*5 + 1: the last letter carries 1 bit and 4 zero bits
    const pm = (polymod([...vals, 0, 0, 0, 0, 0, 0]) ^ BCH_CONST) >>> 0;
    for (let i = 0; i < 6; i++) vals.push((pm >>> (5 * (5 - i))) & 31);
    return vals.map((v) => B32[v]).join("").match(/.{4}/g).join("-");
  }
  function codeBytes(text) {   // typed text -> 32 raw bytes (the caller zero-fills them); spaces, dashes, case, O/I/L forgiven
    if (typeof text !== "string") fail("bad_code", "not text");
    const s = text.normalize("NFKC").toUpperCase().replace(/[\s\-\u2010-\u2015\u30fc]+/g, "").replace(/O/g, "0").replace(/[IL]/g, "1");
    if (s.length !== 60) fail("bad_code", "60 letters expected");
    const v = Array.from(s, (c) => B32.indexOf(c));
    if (v.some((x) => x < 0)) fail("bad_code", "a letter that is not in the code's alphabet");
    if (v[0] !== PREFIX[0] || v[1] !== PREFIX[1]) fail("bad_code", "not a Willtoon v1 code");
    if (polymod(v) !== BCH_CONST) fail("bad_code", "check letters do not match (a typing slip)");
    const out = new Uint8Array(32); let acc = 0, bits = 0, j = 0;
    for (const x of v.slice(2, 54)) {
      acc = (acc << 5) | x; bits += 5;
      if (bits >= 8) { bits -= 8; out[j++] = (acc >>> bits) & 255; acc &= (1 << bits) - 1; }
    }
    if (j !== 32 || acc !== 0) fail("bad_code", "padding bits not zero");
    return out;
  }
  function checkRecoveryCode(text) { try { codeBytes(text).fill(0); return true; } catch (e) { return false; } }
  function normalizeRecoveryCode(text) { const raw = codeBytes(text); try { return codeOf(raw); } finally { raw.fill(0); } }

  // Raw AK bytes exist only inside the calls that make a key, read one from a code, open one from a box, or seal a box.
  // Each key comes with its `hold`: the raw AK sealed under an AES key of its own that cannot be exported, so that a box can
  // be made later without asking for a code. A script inside the page could open it, as it could use the key itself
  // (docs/CRYPTO_FORMAT.md §3 says what that means).
  const holdAD = (id) => concat(te.encode("WTH1"), field(id, "id"));
  async function fromRaw(raw) {
    const ak = await hkdfBase(raw), id = await accountKeyId(ak), nonce = rand(NONCE);
    const k = await sub().generateKey({ name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
    return { ak, id, hold: { k, nonce, ct: await gcmEnc(k, nonce, holdAD(id), raw) } };
  }
  const hasHold = (e) => !!(e && e.hold && e.hold.k && e.hold.nonce && e.hold.ct);
  const openHold = (e) => gcmDec(e.hold.k, e.hold.nonce, holdAD(e.id), e.hold.ct);   // the caller zero-fills the result
  // code: true = the recovery code too (the tests; the page makes none any more)
  async function makeAccountKey({ code = false } = {}) {
    const raw = rand(32);
    try { return { ...(await fromRaw(raw)), ...(code ? { code: codeOf(raw) } : {}) }; } finally { raw.fill(0); }
  }
  async function readRecoveryCode(text) { const raw = codeBytes(text); try { return await fromRaw(raw); } finally { raw.fill(0); } }

  // ---------------------------------------------------------------- IndexedDB: the keys this browser holds, per user id
  const DB_NAME = "willtoon-keys", STORE = "account";
  function idbOpen() {
    const I = globalThis.indexedDB;
    if (!I) fail("no_storage", "this browser keeps no keys (IndexedDB missing)");
    return new Promise((ok, bad) => {
      const r = I.open(DB_NAME, 1);
      r.onupgradeneeded = () => r.result.createObjectStore(STORE);
      r.onsuccess = () => ok(r.result);
      r.onerror = () => bad(new CryptError("no_storage", "IndexedDB refused"));
      r.onblocked = () => bad(new CryptError("no_storage", "IndexedDB blocked by another tab"));
    });
  }
  // fn(store, out) makes its requests in one transaction; what it leaves in out.v is the answer
  async function idbDo(mode, fn) {
    let db;
    try {
      db = await idbOpen();
      return await new Promise((ok, bad) => {
        // (strict: said done only when it is on the disk; Chrome answers earlier by default, and this may be the only copy)
        const t = db.transaction(STORE, mode, mode === "readwrite" ? { durability: "strict" } : {}), out = {};
        t.oncomplete = () => ok(out.v);
        t.onerror = t.onabort = () => bad(new CryptError("no_storage", "IndexedDB transaction failed"));
        fn(t.objectStore(STORE), out);
      });
    } catch (e) {   // (a browser with its site data switched off throws at the first call instead of answering)
      throw e instanceof CryptError ? e : new CryptError("no_storage", "IndexedDB: " + (e?.name || e));
    } finally { db?.close(); }
  }
  // An account may have several keys: one per browser that began without the password. "ring|<user>" holds those this
  // browser knows, {v: 1, keys: [{ak, id, hold?}], use: the id new projects take}. "<user>" holds one of them alone,
  // {v: 1, ak, id, saved}: the record of the page before this one, still written, so that page finds its key if it comes back.
  // That page's "forget the key on this device" takes out its own record alone. So a ring without it = forgotten: its keys
  // count no more, and their ids are kept in the ring for a week (gone, at: since when), so that a page still open with such
  // a key does not put it back. Both records missing = the browser cleared its storage: there the open page may.
  const RING = "ring|", GONE_MS = 7 * 86400000, entryOk = (e) => !!e && isHkdf(e.ak) && typeof e.id === "string";
  function ringOf(one, ring) {   // -> {keys, use, gone: [ids], at, loose: the ring does not know that page's key yet}
    const r = ring && ring.v === 1 ? ring : {}, keys = Array.isArray(r.keys) ? r.keys.filter(entryOk) : [];
    const ids = Array.isArray(r.gone) ? r.gone.filter((x) => typeof x === "string") : [], at = Number(r.at) || Date.now();
    if (!entryOk(one)) return { keys: [], use: null, gone: [...new Set([...ids, ...keys.map((e) => e.id)])], at: keys.length ? Date.now() : at };
    const gone = ids.filter((x) => x !== one.id);
    if (keys.some((e) => e.id === one.id)) return { keys, use: keys.some((e) => e.id === r.use) ? r.use : one.id, gone, at };
    return { keys: [...keys, { ak: one.ak, id: one.id }], use: one.id, gone, at, loose: true };   // (that page opened or made this one)
  }
  const ringPut = (st, user, { keys, use, gone, at }) => st.put({ v: 1, keys, use, ...(gone.length ? { gone, at } : {}) }, RING + user);
  function readRing(st, user, then) {
    const one = st.get(user), ring = st.get(RING + user);
    ring.onsuccess = () => then(ringOf(one.result, ring.result));   // (requests of one transaction are answered in order)
  }
  async function loadKeys({ user } = {}) {
    field(user, "user");
    const r = await idbDo("readonly", (st, out) => readRing(st, user, (x) => { out.v = x; }));
    // into the ring with it, else that page's "forget" would look like cleared storage
    if (r.loose) await idbDo("readwrite", (st) => readRing(st, user, (x) => { if (x.loose) ringPut(st, user, x); })).catch(() => {});
    return r;
  }
  // Adds keys to those this browser holds; none ever leaves by it. -> all of them, as stored. use: the id new projects take
  // from now on. main: the account's first key (GET /api/account key.id): the one the older page asks for. first: only if
  // this browser holds none yet, else the answer is what it holds (two tabs at the first sign-in: one key). back: the keys
  // the page has had open: put back where they are missing, but not a forgotten one (`entries` brings such a one back:
  // somebody opened it again).
  async function keepKeys(entries, { user, use, main, first = false, back = [] } = {}) {
    field(user, "user");
    for (const e of [...back, ...entries]) {
      needKey(e.ak, "account key");
      if (e.ak.extractable) fail("bad_args", "only a non-extractable key is kept");
      if (await accountKeyId(e.ak) !== e.id) fail("bad_args", "the key has another id");
    }
    return idbDo("readwrite", (st, out) => readRing(st, user, (was) => {
      out.v = was;
      if (first && was.keys.length) return;
      const keys = was.keys.map((e) => ({ ...e })), gone = was.gone.filter((x) => !entries.some((e) => e.id === x));
      for (const e of [...back.filter((x) => !gone.includes(x.id)), ...entries]) {
        const have = keys.find((x) => x.id === e.id);
        if (!have) keys.push({ ak: e.ak, id: e.id, ...(hasHold(e) ? { hold: e.hold } : {}) });
        else if (!hasHold(have) && hasHold(e)) have.hold = e.hold;
      }
      const by = (id) => keys.find((e) => e.id === id), now = by(use) || by(was.use) || keys[0], one = by(main) || now;
      if (!now) return;
      out.v = { keys, use: now.id, gone, at: was.at };
      ringPut(st, user, out.v);
      st.put({ v: 1, ak: one.ak, id: one.id, saved: Date.now() }, user);
    }));
  }
  // every key of the user leaves this browser, with the detail revisions kept beside them (loadRevs)
  async function forgetAccountKey({ user } = {}) {
    field(user, "user");
    await idbDo("readwrite", (st) => { [REVS + user, RING + user, user].forEach((k) => st.delete(k)); });
  }
  // At the start of a page, whoever is signed in: the keys the page before this one was told to forget leave their ring (see
  // ringOf); after GONE_MS their ids too. -> the users of whom this browser holds a key
  async function sweepKeys() {
    return idbDo("readwrite", (st, out) => {
      const q = st.getAllKeys();
      q.onsuccess = () => {
        out.v = q.result.filter((k) => typeof k === "string" && !/^(ring|rev)\|/.test(k));
        q.result.filter((k) => typeof k === "string" && k.startsWith(RING)).forEach((k) => {
          const user = k.slice(RING.length);
          readRing(st, user, (r) => {
            if (!r.gone.length && r.keys.length) return;
            if (Date.now() - r.at > GONE_MS) r.gone = [];
            if (r.keys.length || r.gone.length) ringPut(st, user, r); else st.delete(k);
          });
        });
      };
    });
  }
  // per project, the highest `rev` of a detail.enc this browser has opened (numbers only, beside the key, under
  // "rev|<user>"); a detail sealed with a lower rev is an older version served again (the page refuses it: code "stale")
  const REVS = "rev|";
  const revsOnly = (o) => Object.fromEntries(Object.entries(o && typeof o === "object" ? o : {})
    .filter(([k, v]) => typeof k === "string" && k.length <= 200 && Number.isSafeInteger(v) && v >= 0));
  async function loadRevs({ user } = {}) {
    field(user, "user");
    const r = await idbDo("readonly", (st, out) => { const q = st.get(REVS + user); q.onsuccess = () => { out.v = q.result; }; });
    return r && r.v === 1 ? revsOnly(r.revs) : {};
  }
  async function saveRevs(revs, { user } = {}) {
    field(user, "user");
    await idbDo("readwrite", (st) => { st.put({ v: 1, revs: revsOnly(revs) }, REVS + user); });
  }

  // ---------------------------------------------------------------- the key boxes (one AK each, under the password)
  const boxAD = (iter, salt, id, user) => concat(te.encode("WTB1"), u32(iter), salt, field(id, "id"), field(user, "user"));
  function checkIter(iter, minIter) {
    if (!Number.isInteger(minIter) || minIter < 1) fail("bad_args", "minIter");
    if (!Number.isInteger(iter) || iter < minIter || iter > ITER_MAX) fail("bad_params", "round count out of bounds");
  }
  async function passKey(pass, salt, iter) {
    if (typeof pass !== "string" || !pass) fail("bad_args", "passphrase missing");
    const base = await sub().importKey("raw", te.encode(pass.normalize("NFC")), "PBKDF2", false, ["deriveKey"]);
    return sub().deriveKey({ name: "PBKDF2", hash: "SHA-256", salt, iterations: iter }, base,
      { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
  }
  const BOXES_MAX = 16;
  // One v1 box per key (each needs its `hold`), all under one password. like: a box of the same password: its salt and
  // rounds are taken over, so that one stretch of the password (half a second and more on a phone) opens them all.
  async function sealKeyBoxes(entries, passphrase, { user, like, iter = ITER_DEFAULT, minIter = ITER_DEFAULT } = {}) {
    const rounds = like ? like.iter : iter;
    checkIter(rounds, minIter); field(user, "user");
    if (!Array.isArray(entries) || !entries.length || entries.length > BOXES_MAX) fail("bad_args", "keys");
    if (!entries.every(hasHold)) fail("no_hold", "this browser cannot seal that key again");
    const salt = like ? b64d(like.salt, "salt") : rand(SALT), out = [];
    if (salt.length !== SALT) fail("bad_format", "lengths");
    const pk = await passKey(passphrase, salt, rounds);
    for (const e of entries) {
      const raw = await openHold(e);
      try {
        const nonce = rand(NONCE), ct = await gcmEnc(pk, nonce, boxAD(rounds, salt, e.id, user), raw);
        out.push({ v: 1, kdf: "pbkdf2-sha256", iter: rounds, salt: b64e(salt), nonce: b64e(nonce), id: e.id, ct: b64e(ct) });
      } finally { raw.fill(0); }
    }
    return out;
  }
  // minIter: tests only (a cheap box); the page leaves it at 600 000 so a changed box cannot lower the work
  async function openBox(box, pkOf, user, minIter) {
    if (!box || typeof box !== "object" || box.v !== 1 || box.kdf !== "pbkdf2-sha256") fail("bad_format", "not a v1 key box");
    checkIter(box.iter, minIter);
    if (typeof box.id !== "string" || !/^[0-9a-f]{16}$/.test(box.id)) fail("bad_format", "id");
    const salt = b64d(box.salt, "salt"), nonce = b64d(box.nonce, "nonce"), ct = b64d(box.ct, "ct");
    if (salt.length !== SALT || nonce.length !== NONCE || ct.length !== 32 + TAG) fail("bad_format", "lengths");
    const raw = await gcmDec(await pkOf(salt, box.iter), nonce, boxAD(box.iter, salt, box.id, user), ct);
    try {
      const r = await fromRaw(raw);
      if (r.id !== box.id) fail("auth", "key id differs");
      return r;
    } finally { raw.fill(0); }
  }
  // -> {keys: the keys of the boxes this password opens, left: the ids of the others}. None opens: the first one's reason.
  async function openKeyBoxes(boxes, passphrase, { user, minIter = ITER_DEFAULT } = {}) {
    field(user, "user");
    if (typeof passphrase !== "string" || !passphrase) fail("bad_args", "passphrase missing");
    if (!Array.isArray(boxes) || !boxes.length || boxes.length > BOXES_MAX) fail("bad_format", "key boxes");
    const pks = new Map(), keys = [], left = [];
    const pkOf = (salt, iter) => {
      const at = iter + "|" + b64e(salt);
      if (!pks.has(at)) pks.set(at, passKey(passphrase, salt, iter));
      return pks.get(at);
    };
    let why = null;
    for (const box of boxes) {
      try { keys.push(await openBox(box, pkOf, user, minIter)); }
      catch (e) {
        if (!(e instanceof CryptError) || e.code === "bad_args") throw e;
        why = why || e; left.push(box && box.id);
      }
    }
    if (!keys.length) throw why;
    return { keys, left };
  }

  // ---------------------------------------------------------------- project keys (CK wrapped under the AK)
  const wrapAD = (user, job) => concat(te.encode("WTK1"), field(user, "user"), field(job, "job"));
  async function makeProjectKey(ak, { user, job } = {}) {
    const ad = wrapAD(user, job), id = await accountKeyId(ak), wk = await akSub(ak, INFO.wrap);
    const raw = rand(32);   // raw CK: only inside this call
    try {
      const nonce = rand(NONCE);
      const ct = await gcmEnc(wk, nonce, ad, raw);
      return { ck: await hkdfBase(raw), wrapped: { v: 1, id, nonce: b64e(nonce), ct: b64e(ct) } };
    } finally { raw.fill(0); }
  }
  async function unwrapRaw(ak, wrapped, user, job) {   // the caller zero-fills the result
    const ad = wrapAD(user, job);
    if (!wrapped || typeof wrapped !== "object" || wrapped.v !== 1) fail("bad_format", "not a v1 wrapped key");
    const id = await accountKeyId(ak);
    if (wrapped.id !== id) fail("wrong_key", "made with another account key");
    const nonce = b64d(wrapped.nonce, "nonce"), ct = b64d(wrapped.ct, "ct");
    if (nonce.length !== NONCE || ct.length !== 32 + TAG) fail("bad_format", "lengths");
    return gcmDec(await akSub(ak, INFO.wrap), nonce, ad, ct);
  }
  async function openProjectKey(ak, wrapped, { user, job } = {}) {
    const raw = await unwrapRaw(ak, wrapped, user, job);
    try { return await hkdfBase(raw); } finally { raw.fill(0); }
  }

  // ---------------------------------------------------------------- short texts under the AK (a project's title)
  const textAD = (user, ctx) => concat(te.encode("WTS1"), field(user, "user"), field(ctx, "ctx"));
  async function encryptText(ak, text, { user, ctx } = {}) {
    if (typeof text !== "string") fail("bad_args", "text expected");
    const ad = textAD(user, ctx), pt = te.encode(text);
    if (pt.length > TEXT_MAX) fail("too_large", "text over 64 KiB");
    const key = await akSub(ak, INFO.text), nonce = rand(NONCE);
    return b64e(concat([1], nonce, await gcmEnc(key, nonce, ad, pt)));
  }
  async function decryptText(ak, s, { user, ctx } = {}) {
    const ad = textAD(user, ctx), b = b64d(s, "text");
    if (b.length < 1 + NONCE + TAG || b[0] !== 1) fail("bad_format", "not a v1 text");
    if (b.length > 1 + NONCE + TEXT_MAX + TAG) fail("too_large", "text over 64 KiB");
    return utf8(await gcmDec(await akSub(ak, INFO.text), b.subarray(1, 1 + NONCE), ad, b.subarray(1 + NONCE)));
  }

  // ---------------------------------------------------------------- files: "WTN1" · salt · chunks (1 MiB plaintext each)
  const fileKey = (ck, salt) => hkdfAes(ck, salt, te.encode(INFO.file));
  function chunkNonce(i, last) {   // 11-byte big-endian counter · last-chunk flag
    const n = new Uint8Array(NONCE), d = new DataView(n.buffer);
    d.setUint32(3, Math.floor(i / 2 ** 32)); d.setUint32(7, i >>> 0); n[11] = last ? 1 : 0;
    return n;
  }
  const chunkAD = (ad0, i, last) => concat(ad0, u64(i), [last ? 1 : 0]);
  function source(data) {   // Blob/File (read slice by slice) or bytes
    if (typeof Blob !== "undefined" && data instanceof Blob)
      return { size: data.size, read: async (a, b) => new Uint8Array(await data.slice(a, b).arrayBuffer()) };
    const b = u8(data);
    return { size: b.length, read: async (a, e) => b.subarray(a, e) };
  }
  async function encParts(ck, data, { job, name, onProgress, onChunk } = {}) {
    needKey(ck, "project key");
    const tail = concat(field(job, "job"), field(name, "name")), src = source(data);
    const n = Math.max(1, Math.ceil(src.size / CHUNK));
    if (n > MAX_CHUNKS) fail("too_large", "file too large");
    const salt = rand(SALT), key = await fileKey(ck, salt), ad0 = concat(MAGIC, salt, tail);
    const parts = [], put = async (b) => { if (onChunk) await onChunk(b); else parts.push(b); };
    await put(concat(MAGIC, salt));
    for (let i = 0; i < n; i++) {
      const last = i === n - 1, end = Math.min(src.size, (i + 1) * CHUNK);
      await put(await gcmEnc(key, chunkNonce(i, last), chunkAD(ad0, i, last), await src.read(i * CHUNK, end)));
      if (onProgress) onProgress(end, src.size);
    }
    return parts;
  }
  async function decParts(ck, data, { job, name, onProgress } = {}) {
    needKey(ck, "project key");
    const tail = concat(field(job, "job"), field(name, "name")), src = source(data);
    if (src.size < MAGIC.length) fail("truncated", "shorter than the header");
    const head = await src.read(0, Math.min(src.size, HEADER));
    if (MAGIC.some((x, i) => head[i] !== x)) fail("bad_format", "not a WTN1 file");
    if (src.size < HEADER + TAG) fail("truncated", "no final chunk");
    const salt = head.slice(MAGIC.length, HEADER), body = src.size - HEADER, full = CHUNK + TAG;
    const n = Math.ceil(body / full), lastLen = body - (n - 1) * full;
    if (lastLen < TAG) fail("truncated", "last chunk shorter than its tag");
    if (n > MAX_CHUNKS) fail("too_large", "file too large");
    const key = await fileKey(ck, salt), ad0 = concat(MAGIC, salt, tail), parts = [];
    try {
      for (let i = 0; i < n; i++) {
        const last = i === n - 1, a = HEADER + i * full;
        parts.push(await gcmDec(key, chunkNonce(i, last), chunkAD(ad0, i, last), await src.read(a, a + (last ? lastLen : full))));
        if (onProgress) onProgress(Math.min(body, (i + 1) * full) + HEADER, src.size);
      }
    } catch (e) { for (const p of parts) p.fill(0); throw e; }   // nothing of a broken file goes out
    return parts;
  }
  // encryptFile: a Blob (or null when opts.onChunk takes each piece: header first, then each chunk, in order)
  async function encryptFile(ck, data, opts = {}) {
    const parts = await encParts(ck, data, opts);
    return opts.onChunk ? null : new Blob(parts, { type: "application/octet-stream" });
  }
  const encryptBytes = async (ck, data, opts = {}) => concat(...(await encParts(ck, data, { ...opts, onChunk: null })));
  async function decryptFile(ck, data, opts = {}) { return new Blob(await decParts(ck, data, opts), { type: opts.type || "" }); }
  const decryptBytes = async (ck, data, opts = {}) => concat(...(await decParts(ck, data, opts)));
  const encryptJSON = (ck, obj, opts = {}) => encryptBytes(ck, te.encode(JSON.stringify(obj)), opts);
  async function decryptJSON(ck, data, opts = {}) {
    const s = utf8(await decryptBytes(ck, data, opts));
    try { return JSON.parse(s); } catch (e) { return fail("bad_format", "not JSON"); }
  }

  // ---------------------------------------------------------------- the task envelope (to the pipeline's public key)
  async function pipelineKey(pk) {   // info.json's {kid, pub}: the kid must be the key's own hash (catches a mixed-up file)
    if (!pk || typeof pk !== "object" || typeof pk.kid !== "string") fail("bad_format", "pipeline key");
    const pub = b64d(pk.pub, "pipeline key");
    if (pub.length !== 65 || pub[0] !== 4) fail("bad_format", "pipeline key is not an uncompressed P-256 point");
    if (hex(new Uint8Array(await sub().digest("SHA-256", pub))).slice(0, 16) !== pk.kid) fail("bad_format", "pipeline key id");
    let key;
    try { key = await sub().importKey("raw", pub, { name: "ECDH", namedCurve: "P-256" }, false, []); }
    catch (e) { fail("bad_format", "pipeline key is not on P-256"); }
    return { pub, key, kid: pk.kid };
  }
  // the key a task may be sealed to. doc = the page's own web/pipeline_keys.json {v: 1, keys: [{kid, pub}]} (it comes
  // with the page's release); current = GET /api/info features.crypto.pipeline, which only names WHICH pinned key is in use.
  // -> the pinned entry {kid, pub} (its own pub, never the API's); a kid this page does not pin: CryptError unpinned_key
  // (nothing is sealed: the page is older than the service). sealTask checks kid = the hash of the pinned pub again.
  function pinnedKey(doc, current) {
    if (!doc || typeof doc !== "object" || doc.v !== 1 || !Array.isArray(doc.keys)) fail("bad_format", "pinned pipeline keys");
    const kid = current && typeof current === "object" ? current.kid : null;
    if (typeof kid !== "string" || !/^[0-9a-f]{16}$/.test(kid)) fail("unpinned_key", "no pipeline key id");
    const k = doc.keys.find((x) => x && typeof x === "object" && x.kid === kid && typeof x.pub === "string");
    if (!k) fail("unpinned_key", "the service's pipeline key is not pinned in this page");
    return { kid: k.kid, pub: k.pub };
  }
  // time: Unix seconds; pass the server's clock (the job refuses an envelope older than 10 minutes by its own clock)
  async function sealTask(pk, { ak, wrapped, user, job, action, fields = {}, time = Math.floor(Date.now() / 1000) } = {}) {
    if (!fields || typeof fields !== "object" || Array.isArray(fields)) fail("bad_args", "fields must be an object");
    if (!Number.isSafeInteger(time) || time < 0) fail("bad_args", "time");
    const P = await pipelineKey(pk);
    const ad = concat(te.encode("WTT1"), field(P.kid, "kid"), field(user, "user"), field(job, "job"), field(action, "action"), u64(time));
    const raw = await unwrapRaw(ak, wrapped, user, job);   // raw CK: only inside this call, then it lives in the sealed bytes
    let pt = null;
    try {
      const eph = await sub().generateKey({ name: "ECDH", namedCurve: "P-256" }, false, ["deriveBits"]);
      const epk = new Uint8Array(await sub().exportKey("raw", eph.publicKey));
      const z = new Uint8Array(await sub().deriveBits({ name: "ECDH", public: P.key }, eph.privateKey, 256));
      let key;
      try { key = await hkdfAes(await hkdfBase(z), new Uint8Array(0), concat(te.encode(INFO.task), epk, P.pub), ["encrypt"]); }
      finally { z.fill(0); }
      pt = te.encode(JSON.stringify({ ck: b64e(raw), job, action, fields }));
      if (pt.length > TASK_MAX) fail("too_large", "task over 1 MiB");
      const nonce = rand(NONCE);
      const ct = await gcmEnc(key, nonce, ad, pt);
      return { v: 1, kid: P.kid, user, job, action, t: time, epk: b64e(epk), nonce: b64e(nonce), ct: b64e(ct) };
    } finally { raw.fill(0); if (pt) pt.fill(0); }
  }

  return Object.freeze({
    VERSION: 1, CHUNK, CryptError,
    makeAccountKey, readRecoveryCode, checkRecoveryCode, normalizeRecoveryCode, accountKeyId,
    loadKeys, keepKeys, forgetAccountKey, sweepKeys, loadRevs, saveRevs,
    sealKeyBoxes, openKeyBoxes,
    makeProjectKey, openProjectKey,
    encryptText, decryptText,
    encryptFile, decryptFile, encryptBytes, decryptBytes, encryptJSON, decryptJSON,
    pinnedKey, sealTask,
  });
})();
if (typeof module !== "undefined" && module.exports) module.exports = WTCrypto;
;
// /static/app.js
// SPDX-License-Identifier: AGPL-3.0-only
// Comic translation app: page helpers shared by projects.js (the project panel + reader).
// Server: transapp/server.py (docs/CONTRACT.md §5). No framework, no build step.
"use strict";
const $ = (s) => document.querySelector(s);
const $$ = (s) => [...document.querySelectorAll(s)];
const APP = { info: null, settings: null, llm: null };
const TOKEN_KEY = "transapp_token_v1";
// (web/cloud.js adds the cloud mode; without it, or on a local server, the page works as before)
// the page's words come from i18n.js (t, srvText, uiLang); if it did not load, the page still runs (built texts show their keys)
if (typeof t !== "function") { window.t = (k) => k; window.tHas = () => false; window.srvText = (s) => s; window.uiLang = () => "en"; window.tn = (k) => k; }
if (typeof tLater !== "function") window.tLater = (f, ...a) => () => f(...a);

// ---------------------------------------------------------------- utilities
// msg: the words, or their recipe (tLater(t, "key", vars) or () => …): a toast still showing is worded again in a new
// page language (web/i18n.js tSay). -> the note that says it
// a failure stands as long as it takes to read it: 50 ms a character, twice that for Korean, Japanese and Chinese, 12 s at most
const toastMs = (text, ms) => Math.max(ms, Math.min(12000, [...text].reduce((n, c) => n + (c > "\u2e7f" ? 100 : 50), 0)));
function toast(msg, err = false, ms = 3500) {
  /* hosted */
  // the cloud, signed out: the sign-in box says what happened; a refusal of a call made before is not news
  if (err && typeof CLOUD !== "undefined" && CLOUD.on && !CLOUD.sess) return;
  /* /hosted */
  const d = document.createElement("div");
  if (typeof tSay === "function") tSay(d, msg); else d.textContent = typeof msg === "function" ? msg() : msg;
  if (!d.textContent) return;
  if (err) { d.className = "err"; ms = toastMs(d.textContent, ms); }
  // news is read out politely, a failure at once: two live regions inside #toast (made again if something emptied #toast)
  const box = $("#toast"); if (!box) return;
  const id = err ? "toast-alert" : "toast-say";
  let q = box.querySelector("#" + id);
  if (!q) {
    q = document.createElement("section"); q.id = id; q.setAttribute("role", err ? "alert" : "status");
    if (!err) q.setAttribute("aria-live", "polite");
    if (err) box.appendChild(q); else box.prepend(q);
  }
  // a failure said again in the same words (a key held down) is the note that stands or waits already: one that stands has its
  // full time again. Nothing new comes into the region, so a screen reader reads it once
  const same = err && [...q.children].find((x) => x.textContent === d.textContent);
  if (same) { same.stand = Math.max(same.stand, ms); if (!same.hidden) toastStand(same); return same; }
  q.appendChild(d);
  if (!err) { setTimeout(() => d.remove(), ms); return d; }
  d.onclick = () => { clearTimeout(d.timer); d.remove(); toastTurn(); };   // (it may lie over a button: a tap puts it away)
  d.hidden = true; d.stand = ms; toastTurn();
  return d;
}
function toastStand(d) { clearTimeout(d.timer); d.timer = setTimeout(() => { d.remove(); toastTurn(); }, d.stand); }
// Failure notes stand longer and are longer: on a phone three of them lay over the middle of the page and took the finger's
// touch. Together they take at most TOAST_ROOM of the window's height (one alone may be higher): one that finds no room
// takes the place of the oldest, once that has stood TOAST_READ ms, and waits (hidden, in its place) until then. None is lost
const TOAST_ROOM = 0.35, TOAST_READ = 3500;
let toastTimer = 0;
function toastTurn() {
  clearTimeout(toastTimer);
  const q = $("#toast-alert"); if (!q) return;
  for (let d; (d = [...q.children].find((x) => x.hidden));) {
    const up = [...q.children].filter((x) => !x.hidden), now = Date.now();
    d.hidden = false;
    while (up.length && q.offsetHeight > innerHeight * TOAST_ROOM && now - up[0].since >= TOAST_READ) up.shift().remove();
    if (up.length && q.offsetHeight > innerHeight * TOAST_ROOM) {
      d.hidden = true;
      toastTimer = setTimeout(toastTurn, Math.max(50, TOAST_READ - (now - up[0].since)));
      return;
    }
    d.since = now; toastStand(d);
  }
}
/* hosted */
// the cloud (web/cloud.js, GET /api/info features.cloud) signs in with Supabase: its access token instead of the access key
const inCloud = () => typeof CLOUD !== "undefined" && CLOUD.on;
/* /hosted */
/* oss: const inCloud = () => false;   // the shared scripts' switch to the hosted service: always off in this build */
// a local server's access key: this tab's (sessionStorage), else the one remembered on this device (localStorage); it is
// sent in the Authorization header only, never in an address (web/access.js asks for it and forgets it)
const tokenKept = () => { for (const s of ["sessionStorage", "localStorage"]) { try { const v = window[s].getItem(TOKEN_KEY); if (v) return v; } catch (e) { /* storage blocked */ } } return ""; };
/* hosted */
const token = () => (inCloud() ? cloudToken() : HOSTED_PAGE ? "" : tokenKept());
/* /hosted */
/* oss: const token = () => tokenKept(); */
// Where the API lives: the same origin by default; a page served from somewhere else (a static host) names the server in
// <meta name="transapp-api" content="https://…"> (no slash at the end). Every "/api/…" address goes through apiUrl().
const API_BASE = (document.querySelector('meta[name="transapp-api"]')?.content || "").replace(/\/+$/, "");
const apiUrl = (path) => (path.startsWith("/api") || path.startsWith("/fonts/") ? API_BASE + path : path);
/* hosted */
// 📚 a sample (web/showcase.js) is no project of any server: a request naming one ("sample:<id>", also encoded) is refused
// here, before it leaves, always, with its own mark (e.sample; never e.stale, which says the account is gone). The
// person's own requests go on as usual while a sample is open (an upload, an agent run, the list).
const SC_PATH = /(^|[/=])sample(%3A|:)/i;
const scRefused = (path) => {
  window.scRefusedSeen?.(path);
  const e = new Error(window.scWord?.("pop.title") || "This is a sample"); e.sample = true; return e;
};
// The lock on the way out. Is this the hosted service's own page? Its release says so in <head> (the API's address, the
// agent relay's, the samples' host; all three are empty on a person's own PC), not the answer of GET /api/info. On such a
// page the ways of a server on the own PC, which take pages and lines as they are, are shut for good, whatever that
// answer says and also while it is late, fails or is wrong: pages leave only sealed (web/cloud.js cloudUpload, putFile).
const HOSTED_PAGE = ["transapp-api", "willtoon-relay", "willtoon-media"].some((n) => (document.querySelector(`meta[name="${n}"]`)?.content || "").trim() !== "");
// May a request leave? The hosted page: once the service has answered as itself (web/cloud.js cloudStart); until then
// nothing but GET /api/info. A page of the own PC: once that question is answered (APP.info), or refused for want of the
// access key (a 401: APP.keyed); before that a refused call would open the key box unasked.
const appKnown = () => (HOSTED_PAGE ? inCloud() : !!APP.info || APP.keyed === true);
// an answer to GET /api/info that can be one (on the hosted page: the hosted service's), else null
const infoGood = (j) => (HOSTED_PAGE && !(j && typeof j === "object" && j.features?.cloud) ? null : j);
const INFO_PATH = /^\/api\/info(\?|$)/;
// Once the hosted service is on: its routes take a project's words and pictures only inside an envelope or a sealed file.
// These are the fields in which a server on the own PC takes them as they are (lines, notes, names, a drawing's layers):
// a request to a project's routes that holds one, or a body that is no JSON text, took a wrong turn and stays here.
const PLAIN_FIELDS = ["units", "edits", "names", "ops", "title", "src", "tr", "note", "style_note", "mul", "top", "frames_png"];
const plainOut = (path, body) => {
  if (!HOSTED_PAGE || body == null || !/^\/api\/projects(\/|\?|$)/.test(path)) return false;
  let b; try { b = JSON.parse(body); } catch (e) { return true; }
  return !!b && typeof b === "object" && (PLAIN_FIELDS.some((k) => k in b) || "style_note" in (b.options || {})
    || Array.isArray(b.pages) && b.pages.some((p) => p && typeof p === "object"));
};
const appUnknown = () => { const e = new Error(t("toast.netFail")); e.net = true; return e; };
/* /hosted */
async function api(path, opts = {}, again = true) {
  /* hosted */
  if (SC_PATH.test(path)) throw scRefused(path);
  if (!appKnown() && !INFO_PATH.test(path) || plainOut(path, opts.body)) throw appUnknown();
  // the cloud, signed out in another tab while this one has unsaved edits (cloud.js CLOUD.held): nothing is asked until
  // the account is back
  if (inCloud() && CLOUD.held) { const e = new Error(t("cloud.again")); e.stale = true; throw e; }
  if (inCloud() && CLOUD.guest) return soonGuestApi(path, opts);   // "opening soon", no account: nothing leaves (cloud.js)
  if (inCloud()) await cloudFresh();   // an access token about to run out is refreshed first
  // the cloud: an answer for an account that has left the page since (signed out, another one signed in) is dropped, so
  // nothing of it comes back after cloud.js cloudWipe; callers see e.stale
  const epoch = inCloud() ? CLOUD.epoch : 0;
  /* /hosted */
  const headers = { ...(opts.headers || {}), ...(token() ? { Authorization: "Bearer " + token() } : {}) };
  // a network failure (offline, the server down) in the page's own words, not the browser's English "Failed to fetch"
  let r;
  try { r = await fetch(apiUrl(path), { ...opts, headers }); }
  catch (err) { const e = new Error(t("toast.netFail")); e.net = true; throw e; }
  const ct = r.headers.get("content-type") || "";
  const body = ct.includes("json") ? await r.json() : await r.text();
  /* hosted */
  if (inCloud() && CLOUD.epoch !== epoch) { const e = new Error(t("cloud.again")); e.stale = true; e.status = r.status; throw e; }
  if (r.status === 401 && INFO_PATH.test(path) && !HOSTED_PAGE) APP.keyed = true;   // (a person's own server, with an access key)
  if (r.status === 401 && inCloud()) {   // the cloud: refresh the sign-in once, else the sign-in box opens
    // a closed account (the Worker's account_closed): no refresh mends it; the sign-in box says why
    const closed = !!body && typeof body === "object" && body.code === "account_closed";
    if (!closed && again && await cloudRefresh()) return api(path, opts, false);
    // not refreshed and not refused either: the sign-in service has trouble. The page and what was typed stay; status 401
    // = this request was not taken (cloud.js cloudNoWord)
    if (!closed && again && CLOUD.sess?.refresh_token) throw Object.assign(appUnknown(), { status: 401 });
    cloudSignedOut(closed ? () => t("code.account_closed") : "");
    const e = new Error(t("cloud.again")); e.stale = true; e.status = 401; throw e;
  } else if (r.status === 401 && again) {   // a server with an access key: asked once (web/access.js), then this call again
  /* /hosted */
  /* oss: if (r.status === 401 && again) {   // a server with an access key: asked once (web/access.js), then this call again */
    if (await accessAsk()) return api(path, opts, false);
  }
  if (!r.ok) {   // the server's fixed messages in the page's language (i18n.js srvText), others as they came
    /* hosted */
    // the cloud Worker's refusals carry a code (CONTRACT §5.2): the page's own sentence for it, with what to do; its
    // English sentence never shows inside a Korean or Japanese page
    const code = body && typeof body === "object" && typeof body.code === "string" ? body.code : "";
    // (a refusal that counts something takes the plural form for that number: "1 file did not arrive")
    const count = { not_enough_pages: body?.pages, uploads_missing: body?.missing, not_enough_credits: body?.credits, credits_held: body?.held }[code];
    // (a code whose words differ under the box rule: credits, not pages; web/box_cloud.js)
    // (the day's free undo / redo moves used up: their own sentence, not the day's tasks)
    const own = inCloud() && code === "too_many_tasks" && body?.moves === 1 ? "code.too_many_moves"
      : inCloud() && code && typeof window.boxCodeKey === "function" ? window.boxCodeKey(code) : "";
    // (an account the operator refused: the account box's sentence with the address to write to, web/cloud.js)
    const msg = inCloud() && code === "account_refused" && typeof fgT === "function" ? fgT("acct.refused")
      : inCloud() && code === "opening_soon" && typeof soonT === "function" ? soonT("account")   // (web/cloud.js "opening soon")
      : inCloud() && code ? tn(own || (tHas("code." + code) ? "code." + code : "code.unknown"), count, { ...body, code })
      : srvText(typeof body === "string" ? body : (body.error?.message || body.error || JSON.stringify(body)));
    /* /hosted */
    /* oss: const msg = srvText(typeof body === "string" ? body : (body.error?.message || body.error || JSON.stringify(body))); */
    const e = new Error(msg);
    e.body = body; e.status = r.status; throw e;
  }
  return body;
}
const sendJSON = (method) => (path, data) => api(path, { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(data) });
const postJSON = sendJSON("POST"), putJSON = sendJSON("PUT");
// exact form for measured times: 48 s · 3 min 21 s · 1 h 05 min; Korean and Japanese write no leading zero (1분 3초, 1分3秒)
const fmtTook = (s) => {
  s = Math.round(s);
  const pad = (v) => (uiLang() === "en" ? String(v).padStart(2, "0") : String(v));
  return s < 60 ? t("time.s", { s }) : s < 3600 ? t("time.ms", { m: Math.floor(s / 60), s: pad(s % 60) })
    : t("time.hm", { h: Math.floor(s / 3600), m: pad(Math.round((s % 3600) / 60)) });
};
// POST a form with files, reporting the upload's progress (fetch cannot): onProgress(percent). Same answers and errors as api().
function apiUpload(path, fd, onProgress, again = true) {
  return new Promise((resolve, reject) => {
    /* hosted */
    if (SC_PATH.test(path)) { reject(scRefused(path)); return; }
    if (inCloud() && CLOUD.guest) { soonGuestApi(path, { method: "POST" }).then(resolve, reject); return; }   // (as api)
    // a form of files as they are: only ever to a server on the own PC (HOSTED_PAGE, above)
    if (HOSTED_PAGE || !appKnown()) { reject(appUnknown()); return; }
    /* /hosted */
    const x = new XMLHttpRequest();
    x.open("POST", apiUrl(path));
    if (token()) x.setRequestHeader("Authorization", "Bearer " + token());
    x.upload.onprogress = (e) => { if (e.lengthComputable) onProgress?.(Math.min(100, Math.floor((100 * e.loaded) / e.total))); };
    x.onerror = () => reject(new Error(t("toast.netFail")));
    x.onload = async () => {
      let body = x.responseText;
      try { body = JSON.parse(body); } catch (e) { /* a plain text answer */ }
      if (x.status === 401 && again && await accessAsk()) {   // a server with an access key: asked once (as api())
        apiUpload(path, fd, onProgress, false).then(resolve, reject); return;
      }
      if (x.status < 200 || x.status >= 300) {
        const e = new Error(srvText(typeof body === "string" ? body : (body?.error?.message || body?.error || JSON.stringify(body))));
        e.body = body; e.status = x.status; reject(e); return;
      }
      resolve(body);
    };
    x.send(fd);
  });
}
const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

// ---------------------------------------------------------------- ⚙ Settings and 💳 account boxes by keyboard: the focus
// goes into the box when it opens, Tab stays inside it, Esc closes it, and the focus goes back to what opened it
// over = true: a small box opened from inside another one (the refund list over 💳) stays on top of it; closing it
// gives the keyboard back to the box below, and closing the box below closes it too
const OV = { open: null, opener: null, onClose: {}, below: [] };   // onClose[id]: what else closing that box does (cloud.js: the account box)
// (what lies in a closed <details> has a place on the page but takes no focus: only checkVisibility tells; its summary does.
// Round buttons of one group are one stop: the marked one)
const ovFocusables = (box) => [...box.querySelectorAll('button, select, input, textarea, summary, a[href], [tabindex]:not([tabindex="-1"])')]
  .filter((el) => !el.disabled && el.getClientRects().length > 0 && el.checkVisibility?.() !== false)
  .filter((el, _, all) => el.type !== "radio" || el.checked || !el.name || !all.some((r) => r.type === "radio" && r.checked && r.name === el.name && r.form === el.form));
function ovOpen(id, over = false) {
  const el = document.getElementById(id);
  /* hosted */
  window.scOvOpen?.(id);   // (📚 a sample's pop-up never stays over or under an app box; a box of the person's own closes the sample first: web/showcase.js)
  /* /hosted */
  if (OV.open !== id) {
    if (over && OV.open) OV.below.push({ open: OV.open, opener: OV.opener });
    else { while (OV.open) ovClose(OV.open, false); }
    OV.opener = document.activeElement;
  }
  OV.open = id; el.hidden = false;
  ovFocusables(el)[0]?.focus();
}
function ovClose(id, back = true) {
  const el = document.getElementById(id);
  // a box below this one: the boxes opened over it close first
  if (OV.open !== id && OV.below.some((b) => b.open === id)) { while (OV.open && OV.open !== id) ovClose(OV.open, false); }
  if (el && !el.hidden) { el.hidden = true; OV.onClose[id]?.(); }
  if (OV.open !== id) return;
  const o = OV.opener, prev = OV.below.pop();
  OV.open = prev?.open || null; OV.opener = prev?.opener || null;
  if (back && o && document.contains(o) && o.getClientRects().length) o.focus();
}
document.addEventListener("keydown", (e) => {
  if (!OV.open) return;
  const box = document.getElementById(OV.open);
  if (!box || box.hidden) { const p = OV.below.pop(); OV.open = p?.open || null; OV.opener = p?.opener || null; return; }
  if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); ovClose(OV.open); return; }
  if (e.key !== "Tab" || box.id === "dr-ed") return;   // (Draw is a part of ✎ Edit mode's window: Tab goes round there, reader.js)
  const f = ovFocusables(box), i = f.indexOf(document.activeElement);
  if (!f.length) { e.preventDefault(); return; }
  // (the focus on something that is no stop itself, such as the heading a link led to: on from there, not from the top)
  const a = document.activeElement;
  if (i < 0 && a && a !== box && box.contains(a)) {
    const n = f.findIndex((el) => a.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING), to = e.shiftKey ? (n < 0 ? f.length : n) - 1 : n;
    e.preventDefault(); (f[to] || f[e.shiftKey ? f.length - 1 : 0]).focus(); return;
  }
  if (e.shiftKey && i <= 0) { e.preventDefault(); f[f.length - 1].focus(); }
  else if (!e.shiftKey && (i < 0 || i === f.length - 1)) { e.preventDefault(); f[0].focus(); }
}, true);

// ---------------------------------------------------------------- languages (from GET /api/info = langs.describe())
// the comic languages' names in the page's language (i18n.js lang.*); the server's English name for any other code
const langName = (code) => (tHas("lang." + code) ? t("lang." + code) : APP.info?.langs?.[code]?.name || code);
// the comic languages wherever the page lists them, in the server's own order (langs.LANGS): English first (the default
// and fallback language), then by ISO 639 language code; a code not named here goes last
const LANG_ORDER = ["en", "de", "es", "fr", "id", "it", "ja", "ko", "pl", "pt", "ru", "uk", "vi", "zh-hans", "zh-hant"];
// (only keys that are language codes: the list comes from the server and goes into markup)
const langCodes = (L) => Object.keys(L || {}).filter((c) => /^[a-z]{2,3}(-[A-Za-z0-9]{2,8})?$/.test(c)).sort((a, b) => ((LANG_ORDER.indexOf(a) + 1) || 99) - ((LANG_ORDER.indexOf(b) + 1) || 99));
const langNative = (code) => APP.info?.langs?.[code]?.native || code;
const targetOf = (code) => APP.info?.langs?.[code]?.target || { fonts: {}, css: {}, directions: ["horizontal"], default_font: "" };
// a direction's label in a picker (⚙ Settings: long = the vertical one says columns, right to left); "Automatic" says what
// the engine does for that target (transapp/worker/typeset.py pick_direction): a target lettered vertically by default
// starts in columns (flat wide boxes in lines), any other in lines (columns tried only where lines do not fit)
function dirLabel(tg, d, long = false) {
  const k = d === "auto" ? (tg?.direction === "vertical" ? "dirOpt.auto" : "dirOpt.autoLines")
    : d === "vertical" ? (long ? "dirOpt.verticalLong" : "dirOpt.vertical") : d === "horizontal" ? "dirOpt.horizontal" : "";
  return k ? t(k) : d;
}
const sourceOf = (code) => APP.info?.langs?.[code]?.source || { page_rtl: false, strip_ratio: 0 };
const fontLabel = (dst, key) => String(targetOf(dst).fonts[key] || key).split(" (")[0];
// a font in the pickers: the family name as it is, its note in the page's language (i18n.js font.<key>), else the server's label
const fontText = (dst, key) => (tHas("font." + key) ? `${fontLabel(dst, key)} (${t("font." + key)})` : String(targetOf(dst).fonts[key] || key));
function fontStyle(dst, key) { const f = targetOf(dst).css?.[key]; return f ? `font-family:'${f[0]}',sans-serif;font-weight:${f[1]};font-style:${f[2] || "normal"}` : ""; }
// the fonts shipped with the app (info.faces): the page loads them from the server, so a line's preview is in its real font
// on any device; fonts of the server's machine are named by family only (shown when this device has them too)
// (the FontFace API, not an inline <style>: the hosted site's Content-Security-Policy allows no inline styles)
/* hosted */
// A link to a sample (web/sample_boot.js) adds them once its first page's two pictures are in (SC_EARLY.picsDone, at
// most a few seconds): a font is asked when a text uses it, at the browser's highest priority, and would share the
// line with the pictures; until then a line's preview shows in the page's own font.
/* /hosted */
function fontFaces() {
  if (typeof FontFace === "undefined" || !document.fonts) return;
  APP.faces?.forEach((ff) => document.fonts.delete(ff));
  APP.faceUrls = [];
  const faces = (APP.info?.faces || []).map((f) => {
    const url = apiUrl("/fonts/" + encodeURIComponent(f.file));
    APP.faceUrls.push(url);
    return new FontFace(String(f.family).replace(/['"\\]/g, ""), `url("${url}")`,
      { weight: String(Number(f.weight) || 400), style: f.style === "italic" ? "italic" : "normal", display: "swap" });
  });
  APP.faces = faces;
  const add = () => { if (APP.faces === faces) faces.forEach((ff) => document.fonts.add(ff)); };
  const first = window.SC_EARLY?.picsDone;
  if (first) first.then(add, add); else add();
}
// Styles computed in script (a progress bar's width, a text box's place, a line's font) are written into HTML as
// data-css="…" and set here through the CSSOM: the Content-Security-Policy refuses style="…" attributes, not el.style
function cssApply(root = document) {
  root.querySelectorAll("[data-css]").forEach((el) => { el.style.cssText = el.dataset.css; el.removeAttribute("data-css"); });
}
new MutationObserver((list) => { if (list.some((m) => m.addedNodes.length)) cssApply(); })
  .observe(document.documentElement, { childList: true, subtree: true });

// ---------------------------------------------------------------- what draws itself (the clock, the readings) and a press
// A press counts only when what was pressed is still there at the release. So while a finger, the mouse button or the space
// bar is down, whatever draws by itself waits: `await pressEnd()` after its answer came, or afterPress(draw). It goes on right
// after the click, or after 2 s of holding (the clock must not stand); presses one after another without a click (a finger
// that draws) hold it back 5 s, then it goes on between two of them.
// of: each press that is on, with the project that was open when it began: a finger or the mouse by its number, a key by its
// name. So a key pressed while the mouse is held (or a second finger) changes nothing about the first press. What acts on the
// open project asks for it at the release; when another one is there by then (held for longer than the drawing waits), the
// click does nothing. hand, key: the press a click comes from, the last one of its kind (a key's click has detail 0). The same
// for the second click of a double click (first: the project at its first one) and for Enter held down, which clicks again
// and again: the other project comes right after the first click.
const PRESS = { on: false, p: null, go: null, t: 0, at: 0, of: new Map(), hand: null, key: null, first: "" };
const pressOpen = () => (typeof MG !== "undefined" && MG.job?.id) || "";
// (these name their own project, or are about none: the bar, the list, Now, the form, the boxes of the account)
const PRESS_FREE = "header, footer, .mg-side, #now-pop, #nc-screen, #toast, #agent-live, .overlay:not(#box-quote, #rp, #ex, #ed-ask, #dr-ed)";
// (a press that became no click, a drag or a scroll, is forgotten: a later click without one, a screen reader's, is its own)
const pressGone = (by) => { const x = PRESS.of.get(by); setTimeout(() => { if (PRESS.of.get(by) === x) PRESS.of.delete(by); }, 1000); };
const pressEnd = () => (PRESS.on ? PRESS.p : null);
const afterPress = (draw) => { if (PRESS.on) PRESS.p.then(() => draw()); else draw(); };
function pressOver(ms) {
  clearTimeout(PRESS.t);
  PRESS.t = setTimeout(() => { const go = PRESS.go; PRESS.on = false; PRESS.p = PRESS.go = null; go?.(); }, ms);
}
function pressBegin(by) {
  PRESS.on = true; PRESS.of.set(by, { id: pressOpen() }); PRESS.p ||= new Promise((ok) => { PRESS.go = ok; PRESS.at = Date.now(); });
  pressOver(2000);
}
const pressKey = (e) => e.isTrusted && e.key === " " && !!e.target.closest?.("button, summary, [role=button], input[type=checkbox], input[type=radio]");
window.addEventListener("pointerdown", (e) => { if (e.isTrusted && !(e.button > 0)) { PRESS.hand = e.pointerId; if (e.isPrimary) pressBegin(e.pointerId); else PRESS.of.set(e.pointerId, { id: pressOpen() }); } }, true);
window.addEventListener("keydown", (e) => {
  if (!e.repeat && pressKey(e)) pressBegin(" ");
  else if (e.isTrusted && e.key === "Enter") { PRESS.key = "Enter"; if (!e.repeat || !PRESS.of.has("Enter")) PRESS.of.set("Enter", { id: pressOpen() }); }
}, true);
// (the click follows its release at once, on a touch screen a moment later, up to 350 ms on a page made larger with two
// fingers; the page's own answer to it comes first)
window.addEventListener("pointerup", (e) => { PRESS.hand = e.pointerId; pressGone(e.pointerId); if (PRESS.on) pressOver(Date.now() - PRESS.at > 5000 ? 0 : 500); }, true);
window.addEventListener("keyup", (e) => { if (e.key === " ") { PRESS.key = " "; pressGone(" "); } else if (e.key === "Enter") PRESS.of.delete("Enter"); if (PRESS.on && e.key === " ") pressOver(350); }, true);
window.addEventListener("click", (e) => {
  if (!e.isTrusted) return;
  const kind = e.detail > 0 ? "hand" : "key", by = PRESS[kind], now = pressOpen(), of = PRESS.of.get(by)?.id ?? now;
  PRESS.hand = PRESS.key = null;   // (a press on keeps its project until its release, which names it again: a click in between may be another's)
  if (!(e.detail > 1)) PRESS.first = of;
  if (PRESS.on) { PRESS.on = false; pressOver(0); }
  if ((of !== now || (e.detail > 1 && PRESS.first !== now)) && !e.target.closest?.(PRESS_FREE)) { e.preventDefault(); e.stopImmediatePropagation(); }
}, true);
for (const n of ["pointercancel", "dragstart", "blur"]) window.addEventListener(n, (e) => {
  // (no click follows: the finger's, or of a drag the mouse's; a key that is held stays)
  if (n !== "blur") for (const by of [...PRESS.of.keys()]) if (n === "dragstart" ? typeof by === "number" : by === e.pointerId) PRESS.of.delete(by);
  if (PRESS.on && (n !== "blur" || e.target === window)) pressOver(0);
}, true);

/** `html` into `box`, which the clock draws again and again: what is there already stays the same node, and only its words
 * and attributes change. So the keyboard's place stays, and a bar's light goes on. Another project's row or button (its
 * data-…) is a new node; the keyboard then follows the project it was on. */
function drawKeep(box, html) {
  const next = document.createElement("template"); next.innerHTML = html;
  const who = (e) => Object.keys(e.dataset).filter((k) => k !== "css").map((k) => k + "=" + e.dataset[k]).join("&");
  const css = (e) => e.hasAttribute("data-css") || e.hasAttribute("style");
  const same = (a, b) => a.nodeType === b.nodeType && (a.nodeType !== 1 || (a.tagName === b.tagName && who(a) === who(b)
    && css(a) === css(b) && (!css(b) || a.getAttribute("class") === b.getAttribute("class"))));
  const put = (at, to) => {
    const old = [...at.childNodes], now = [...to.childNodes];
    now.forEach((n, i) => {
      const o = old[i];
      if (!o) { at.append(n); return; }
      if (!same(o, n)) { o.replaceWith(n); return; }
      if (n.nodeType !== 1) { if (o.nodeValue !== n.nodeValue) o.nodeValue = n.nodeValue; return; }
      for (const a of [...o.attributes]) if (a.name !== "style" && !n.hasAttribute(a.name)) o.removeAttribute(a.name);
      for (const a of n.attributes) if (a.name !== "data-css" && o.getAttribute(a.name) !== a.value) o.setAttribute(a.name, a.value);
      if (n.dataset.css) {   // (its length, not its movement: that one is on its way)
        const s = document.createElement("i").style; s.cssText = n.dataset.css;
        for (const k of [...s]) if (!k.startsWith("animation")) o.style.setProperty(k, s.getPropertyValue(k));
      }
      put(o, n);
    });
    old.slice(now.length).forEach((o) => o.remove());
  };
  const its = (e) => (e && e !== box && box.contains(e) ? who(e) : ""), now = (id) => [...box.querySelectorAll("*")].find((e) => who(e) === id);
  const f = document.activeElement, id = its(f);
  // (a box is open over it: closed, it gives the keyboard back to the button or row it was on)
  const back = [OV, ...OV.below].map((o) => [o, its(o.opener)]).filter((x) => x[1]);
  put(box, next.content); cssApply(box);
  if (id && !box.contains(f)) now(id)?.focus({ preventScroll: true });
  for (const [o, was] of back) if (!box.contains(o.opener)) o.opener = now(was) || o.opener;
}

// a button's word: into its <span> when it also holds an icon, else the whole button
// (the same word again is not written: Safari drops the press on a button whose text is put in anew before the release)
function btnText(el, s) { const e = el && (el.querySelector("span") || el); if (e && e.textContent !== String(s)) e.textContent = s; }
// an icon of the page's sprite (index.html <!-- icons -->), hidden from screen readers: the button's word or aria-label names it
const icoSvg = (name) => `<svg class="ico" aria-hidden="true"><use href="#i-${name}"/></svg>`;
// ---------------------------------------------------------------- stars: starred projects are also listed in a ★ Starred group
// on top (newest star first, drag to reorder, click the heading to fold); every project keeps its place under All.
let FAV = { projects: {} }, favLoaded = null;
function favLoad(force = false) {
  if (!favLoaded || force) favLoaded = api("/api/favorites").then((d) => { FAV = { projects: {}, ...d }; }).catch(() => {});
  return favLoaded;
}
const favOn = (kind, id) => FAV[kind]?.[String(id)] !== undefined;
function favStarred(list, kind, idOf) {
  const f = FAV[kind] || {}, t = (x) => f[String(idOf(x))];
  return list.filter((x) => t(x) !== undefined).sort((a, b) => t(b) - t(a));
}
function favSort(list, kind, idOf) {
  const f = FAV[kind] || {}, star = favStarred(list, kind, idOf);
  return star.length ? [...star, ...list.filter((x) => f[String(idOf(x))] === undefined)] : list;
}
const FAV_FOLD_KEY = "transapp_fav_fold_v1";
function favFolded(kind) { try { return !!JSON.parse(localStorage.getItem(FAV_FOLD_KEY) || "{}")[kind]; } catch (e) { return false; } }
function favGrouped(list, kind, idOf, render, allLabel, tag = "div") {   // -> html: ★ Starred heading + group, All heading, every item
  const star = favStarred(list, kind, idOf);
  if (!star.length) return list.map((x) => render(x, false)).join("");
  const fold = favFolded(kind);
  return `<${tag} class="fav-sec" data-fav-sec="${kind}" role="button" tabindex="0" aria-expanded="${!fold}" title="${esc(t(fold ? "fav.showTitle" : "fav.foldTitle"))}">` +
    `${icoSvg(fold ? "chev-right" : "chev-down")} ${esc(t("fav.starred"))} <span>${star.length}</span>${star.length > 1 && !fold ? `<em>${esc(t("fav.drag"))}</em>` : ""}</${tag}>` +
    (fold ? "" : star.map((x) => render(x, true)).join("")) +
    `<${tag} class="fav-sec all">${allLabel} <span>${list.length}</span></${tag}>` + list.map((x) => render(x, false)).join("");
}
const LIST_RERENDER = { projects: () => window.mgRenderJobs?.() };
let favDrag = null;
const favKindOf = (el) => (el.closest("#mg-jobs") ? "projects" : null);
const favMarks = () => $$(".fav-drop-before, .fav-drop-after").forEach((x) => x.classList.remove("fav-drop-before", "fav-drop-after"));
document.addEventListener("dragstart", (e) => {
  const el = e.target.closest?.(".in-star"); if (!el) return;
  const kind = favKindOf(el); if (!kind) return;
  e.stopPropagation();
  favDrag = { kind, id: el.dataset.id, target: null };
  e.dataTransfer.setData("application/x-transapp-fav", favDrag.id); e.dataTransfer.effectAllowed = "move";
  setTimeout(() => el.classList.add("fav-dragging"), 0);
}, true);
document.addEventListener("dragover", (e) => {
  if (!favDrag) return;
  const el = e.target.closest?.(".in-star");
  favMarks(); favDrag.target = null;
  if (!el || favKindOf(el) !== favDrag.kind || el.dataset.id === favDrag.id) return;
  e.preventDefault(); e.dataTransfer.dropEffect = "move";
  const r = el.getBoundingClientRect(), after = ORD_HOOKS[favDrag.kind]?.horizontal ? e.clientX > r.left + r.width / 2 : e.clientY > r.top + r.height / 2;
  el.classList.add(after ? "fav-drop-after" : "fav-drop-before");
  favDrag.target = { id: el.dataset.id, after };
});
document.addEventListener("drop", async (e) => {
  if (!favDrag?.target) return;
  e.preventDefault(); e.stopPropagation();
  const { kind, id, target } = favDrag; favDrag = null; favMarks();
  const f = FAV[kind] || {};
  const order = Object.keys(f).sort((a, b) => f[b] - f[a]).filter((x) => x !== String(id));
  let i = order.indexOf(String(target.id)); if (i < 0) return;
  if (target.after) i++;
  order.splice(i, 0, String(id));
  try { FAV = { projects: {}, ...(await postJSON("/api/favorites/order", { kind, ids: order })) }; }
  catch (err) { toast(tLater(t, "toast.orderFail", { msg: err.message }), true); }
  LIST_RERENDER[kind]?.();
}, true);
document.addEventListener("dragend", () => { if (!favDrag) return; favDrag = null; favMarks(); $$(".fav-dragging").forEach((x) => x.classList.remove("fav-dragging")); });
document.addEventListener("click", (e) => {   // fold / unfold the ★ Starred group
  const h = e.target.closest?.("[data-fav-sec]"); if (!h) return;
  e.preventDefault(); e.stopPropagation();
  let st = {}; try { st = JSON.parse(localStorage.getItem(FAV_FOLD_KEY) || "{}"); } catch (err) { st = {}; }
  st[h.dataset.favSec] = !st[h.dataset.favSec];
  try { localStorage.setItem(FAV_FOLD_KEY, JSON.stringify(st)); } catch (err) { /* ignore */ }
  LIST_RERENDER[h.dataset.favSec]?.();
}, true);
document.addEventListener("keydown", (e) => {   // the ★ Starred heading by keyboard: Enter / Space folds it like a click
  if ((e.key !== "Enter" && e.key !== " ") || !e.target.matches?.("[data-fav-sec]")) return;
  e.preventDefault(); e.target.click();
  $(`[data-fav-sec="${e.target.dataset.favSec}"]`)?.focus();
});
function favBtn(kind, id, cls = "") {
  const on = favOn(kind, id);
  return `<button class="fav ${cls}${on ? " on" : ""}" data-fav-kind="${kind}" data-fav-id="${esc(String(id))}" aria-pressed="${on}" title="${esc(t(on ? "fav.onTitle" : "fav.offTitle"))}" aria-label="${esc(t(on ? "fav.onTitle" : "fav.offTitle"))}">${icoSvg(on ? "star-fill" : "star")}</button>`;
}
async function favToggle(kind, id) {
  try { FAV = { projects: {}, ...(await postJSON("/api/favorites", { kind, id: String(id), on: !favOn(kind, id) })) }; }
  catch (e) { toast(tLater(t, "toast.starFail", { msg: e.message }), true); return; }
  LIST_RERENDER[kind]?.();
}
document.addEventListener("click", (e) => {   // before the row's own click, so a star click does not open the project
  const b = e.target.closest?.("[data-fav-id]"); if (!b) return;
  e.preventDefault(); e.stopPropagation(); favToggle(b.dataset.favKind, b.dataset.favId);
}, true);

// ---------------------------------------------------------------- ✋ own order: drag any project under "All projects" to a new place
// A list joins with ORD_HOOKS[kind] = { ids() (every id, top first), rerender(), horizontal } and items carrying
// data-ord="<kind>" data-ord-id="<id>" draggable="true". New projects (not in the saved order) come first.
const ORD_HOOKS = {};
let ORD = { projects: [] }, ordLoaded = null, ordDrag = null;
function ordLoad(force = false) {
  if (!ordLoaded || force) ordLoaded = api("/api/orders").then((d) => { ORD = { projects: [], ...d }; }).catch(() => {});
  return ordLoaded;
}
function ordSort(list, kind, idOf) {
  const o = ORD[kind] || []; if (!o.length) return list;
  const pos = new Map(o.map((id, i) => [String(id), i])), p = (x) => pos.get(String(idOf(x)));
  return [...list.filter((x) => p(x) === undefined), ...list.filter((x) => p(x) !== undefined).sort((a, b) => p(a) - p(b))];
}
async function ordSave(kind, ids) {
  ORD = { ...ORD, [kind]: ids.map(String) };
  try { ORD = { projects: [], ...(await postJSON("/api/orders", { kind, ids: ORD[kind] })) }; return true; }
  catch (e) { toast(tLater(t, "toast.orderSaveFail", { msg: e.message }), true); return false; }
}
document.addEventListener("dragstart", (e) => {
  const el = e.target.closest?.("[data-ord]"); if (!el || el.closest(".in-star") || !ORD_HOOKS[el.dataset.ord]) return;
  e.stopPropagation();
  ordDrag = { kind: el.dataset.ord, id: el.dataset.ordId, target: null };
  e.dataTransfer.setData("application/x-transapp-order", ordDrag.id); e.dataTransfer.effectAllowed = "move";
  setTimeout(() => el.classList.add("fav-dragging"), 0);
}, true);
document.addEventListener("dragover", (e) => {
  if (!ordDrag) return;
  const el = e.target.closest?.("[data-ord]");
  favMarks(); ordDrag.target = null;
  if (!el || el.dataset.ord !== ordDrag.kind || el.dataset.ordId === ordDrag.id) return;
  e.preventDefault(); e.dataTransfer.dropEffect = "move";
  const r = el.getBoundingClientRect();
  const after = ORD_HOOKS[ordDrag.kind].horizontal ? e.clientX > r.left + r.width / 2 : e.clientY > r.top + r.height / 2;
  el.classList.add(after ? "fav-drop-after" : "fav-drop-before");
  ordDrag.target = { id: el.dataset.ordId, after };
});
document.addEventListener("drop", async (e) => {
  if (!ordDrag?.target) return;
  e.preventDefault(); e.stopPropagation();
  const { kind, id, target } = ordDrag; ordDrag = null; favMarks();
  const h = ORD_HOOKS[kind], ids = h.ids().map(String).filter((x) => x !== String(id));
  let i = ids.indexOf(String(target.id)); if (i < 0) return;
  if (target.after) i++;
  ids.splice(i, 0, String(id));
  await ordSave(kind, ids);
  h.rerender();
}, true);
document.addEventListener("dragend", () => { if (!ordDrag) return; ordDrag = null; favMarks(); $$(".fav-dragging").forEach((x) => x.classList.remove("fav-dragging")); });
// the same moves without dragging (WCAG 2.5.7): Alt + ← / ↑ one place earlier, Alt + → / ↓ one place later, on a focused cover of
// the ★ group (its own order) or of the whole list; the focus stays on the moved cover and the new place is said politely
async function ordStep(el, d) {
  const star = el.closest(".in-star");
  if (star) {
    const kind = favKindOf(star); if (!kind) return null;
    const f = FAV[kind] || {}, order = Object.keys(f).sort((a, b) => f[b] - f[a]), id = String(star.dataset.id);
    const i = order.indexOf(id), j = i + d;
    if (i < 0 || j < 0 || j >= order.length) return null;
    order.splice(i, 1); order.splice(j, 0, id);
    try { FAV = { projects: {}, ...(await postJSON("/api/favorites/order", { kind, ids: order })) }; }
    catch (err) { toast(tLater(t, "toast.orderFail", { msg: err.message }), true); return null; }
    LIST_RERENDER[kind]?.();
    return { kind, id, star: true, i: j, n: order.length };
  }
  const it = el.closest("[data-ord]"); if (!it || !ORD_HOOKS[it.dataset.ord]) return null;
  const kind = it.dataset.ord, h = ORD_HOOKS[kind], ids = h.ids().map(String), id = String(it.dataset.ordId);
  const i = ids.indexOf(id), j = i + d;
  if (i < 0 || j < 0 || j >= ids.length) return null;
  ids.splice(i, 1); ids.splice(j, 0, id);
  if (!(await ordSave(kind, ids))) return null;
  h.rerender();
  return { kind, id, star: false, i: j, n: ids.length };
}
document.addEventListener("keydown", async (e) => {
  if (!e.altKey || e.ctrlKey || e.metaKey || e.shiftKey || !["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(e.key)) return;
  const el = e.target.closest?.(".in-star, [data-ord]"); if (!el || /INPUT|TEXTAREA|SELECT/.test(e.target.tagName || "")) return;
  e.preventDefault(); e.stopPropagation();   // (also keeps Alt + ← from going back in the browser's history)
  const r = await ordStep(el, e.key === "ArrowLeft" || e.key === "ArrowUp" ? -1 : 1); if (!r) return;
  const h = ORD_HOOKS[r.kind];
  h?.focus?.(r.id, r.star);
  toast(tLater(t, "list.moved", { name: h?.name ? h.name(r.id) : r.id, i: r.i + 1, n: r.n }));
}, true);

// ---------------------------------------------------------------- live events (Server-Sent Events) + the translator model's state
function llmRender() {
  const el = $("#llm-chip"); if (!el) return;
  const s = APP.llm || {};
  el.textContent = t(s.loading ? "llm.loading" : s.loaded ? (s.busy ? "llm.working" : "llm.loaded") : "llm.resting");
  el.className = "chip" + (s.loaded || s.loading ? " ok" : "");
  // 🧹 only for a translator this server starts itself: an external one (reached by URL) has nothing here to stop
  $("#llm-stop").hidden = s.mode === "external" || s.mode === "cloud" || !s.loaded || !!s.busy;
  // the same state in Settings > Translation (a local server only: the cloud has no model of its own here)
  const sec = $("#set-sec-tr"); if (!sec) return;
  sec.hidden = !APP.llm || s.mode === "cloud";
  $("#set-llm").textContent = el.textContent; $("#set-llm-stop").hidden = $("#llm-stop").hidden;
}
function eventsStart() {
  /* hosted */
  if (inCloud()) { cloudPollStart(); return; }   // no /api/events in the cloud: the page asks every 2 s (cloud.js)
  /* /hosted */
  ACCESS.ev?.close();
  // read through fetch() with the Authorization header (web/access.js), connected again after a break; after a break the
  // lists are fetched again so nothing is missed
  ACCESS.ev = accessEvents({ project: (d) => window.mgOnEvent?.("project", d), llm: (d) => { APP.llm = d; llmRender(); },
    marks: (d) => window.mkOnEvent?.(d), agent: (d) => window.AgentPresence?.seen("*", d?.last_seen) },   // ☑ marked lines, the agent's dot
    () => { if (eventsStart.broken) { eventsStart.broken = false; window.mgNowSyncSoon?.(0); } }, () => { eventsStart.broken = true; });
}

// ---------------------------------------------------------------- ⚙ settings: defaults per language (CONTRACT §6)
async function settingsLoad() {
  try { APP.settings = await api("/api/settings"); } catch (e) { APP.settings = { targets: {}, sources: {}, form: {} }; }
  return APP.settings;
}
const setTarget = (dst) => ({ ...(APP.settings?.targets?.[dst] || {}) });
const setSource = (src) => ({ ...(APP.settings?.sources?.[src] || {}) });
// the letter sizes of a target: the steps, the language's own usual size (de 0.85, fr 0.88 …) and the value in use, sorted
// once each, so the list always holds what is saved and a Save never changes a size nobody touched
const SET_SIZES = [0.7, 0.8, 0.9, 1, 1.1, 1.2, 1.3];
const setSizes = (tg, cur) => [...new Set([...SET_SIZES, tg.size_factor ?? 1, cur].filter((v) => Number.isFinite(v)))].sort((a, b) => a - b);
// the language that keeps ALL CAPS and the honorifics choice (English always; the others whose target says so)
const setHon = (c, tg) => c === "en" || tg.honorifics === true;
// a target's usual choices / a source's, as the server gives them (what "Back to the usual" restores, what "changed" means)
function setUsualT(c) {
  const tg = targetOf(c), u = { font: tg.default_font, size: tg.size_factor ?? 1 };
  if (tg.directions.length > 1) u.direction = "auto";
  if (setHon(c, tg)) { u.caps = !!tg.caps; u.honorifics = "drop"; }
  return u;
}
const setUsualS = (c) => ({ rtl: !!sourceOf(c).page_rtl });
// the open screen's choices for every language (not saved yet): the pair shows two halves of it, Save writes all of it
const SET = { t: {}, s: {}, from: "", into: "" };
function setDraft() {
  const L = APP.info?.langs || {};
  SET.t = {}; SET.s = {};
  langCodes(L).filter((c) => L[c].target).forEach((c) => {
    const tg = targetOf(c), ts = setTarget(c), u = setUsualT(c), d = SET.t[c] = {};
    d.font = tg.fonts[ts.font] !== undefined ? ts.font : u.font;
    d.size = Number.isFinite(+ts.size) && ts.size !== null && ts.size !== "" ? +ts.size : u.size;
    if ("direction" in u) d.direction = tg.directions.includes(ts.direction) ? ts.direction : u.direction;
    if ("caps" in u) { d.caps = typeof ts.caps === "boolean" ? ts.caps : u.caps; d.honorifics = ts.honorifics === "keep" ? "keep" : "drop"; }
  });
  langCodes(L).filter((c) => L[c].source).forEach((c) => { const r = setSource(c).rtl; SET.s[c] = { rtl: typeof r === "boolean" ? r : setUsualS(c).rtl }; });
  // the pair starts at the new-project form's languages (else Japanese → the page's language, else the first ones)
  const srcs = Object.keys(SET.s), dsts = Object.keys(SET.t), ui = typeof uiLang === "function" ? uiLang() : "en";
  const pick = (list, ...want) => want.find((c) => c && list.includes(c)) || list[0] || "";
  SET.from = pick(srcs, $("#mg-src")?.value, "ja");
  SET.into = pick(dsts, $("#mg-dst")?.value, ui, "en");
}
const setSame = (a, b) => Object.keys(b).every((k) => String(a?.[k]) === String(b[k]));
const setChgT = (c) => !!SET.t[c] && !setSame(SET.t[c], setUsualT(c));
const setChgS = (c) => !!SET.s[c] && !setSame(SET.s[c], setUsualS(c));
// keep = true: draw the screen again from the open choices (a language switch); else start from the saved settings
function settingsRender(keep = false) {
  if (!keep || !SET.from && !SET.into) setDraft();
  settingsPair();
  if (!keep) {
    $("#set-finder").checked = APP.settings?.form?.finder !== false;   // 🔍 the text finder's default for new projects
    $("#set-atx").value = APP.settings?.form?.art_text === "narration" ? "narration" : "all";   // 🖼 text on the artwork
  }
  setAtxHint();
  const who = keep ? $("#set-who")?.value : null;
  window.whoSetRender?.();   // 🤖 / ✍ who translates new projects (web/who.js; a language switch keeps the open choice)
  if (who && $("#set-who")) $("#set-who").value = who;
  setWhoHint();
  /* hosted */
  window.trSetRender?.();    // Gemma 4 / Hy4 for new projects, the hosted service only (web/translator.js)
  window.boxSetRender?.();   // the box rule's limit for new projects, the hosted service only (web/box_cloud.js)
  /* /hosted */
}
// the From → Into pair, its two halves and the changed line, from the open choices (SET)
function settingsPair() {
  const L = APP.info?.langs || {};
  const opt = (v, label, cur) => `<option value="${esc(v)}"${String(cur) === String(v) ? " selected" : ""}>${esc(label)}</option>`;
  const name = (c) => langName(c), both = (c) => (langNative(c) !== name(c) ? `${langNative(c)} · ${name(c)}` : name(c));
  const chgTag = `<span class="set-tag">${esc(t("set.changed"))}</span>`;
  // the pair: each language named in its own words and the page's; the ones changed from the usual say so
  $("#set-from").innerHTML = Object.keys(SET.s).map((c) => opt(c, both(c) + (setChgS(c) ? ` — ${t("set.changed")}` : ""), SET.from)).join("");
  $("#set-into").innerHTML = Object.keys(SET.t).map((c) => opt(c, both(c) + (setChgT(c) ? ` — ${t("set.changed")}` : ""), SET.into)).join("");
  // the From half: the reading direction of the pages of that language
  const f = SET.from, i = SET.into;
  $("#set-read").innerHTML = f ? `<fieldset class="set-half set-src" data-lang="${esc(f)}"><legend>${esc(t("set.from", { lang: name(f) }))}${setChgS(f) ? chgTag : ""}</legend>
      <label class="set-fld"><span>${esc(t("set.readDir"))}</span><select data-src="rtl">${opt("true", t("dir.rtl"), String(SET.s[f].rtl))}${opt("false", t("dir.ltr"), String(SET.s[f].rtl))}</select></label>
      <div class="hint">${esc(t(L[f].source.strip_ratio ? "set.strip" : "set.vert"))}</div>
      ${setChgS(f) ? `<div><button type="button" class="ghost sm" data-set-usual="src"><span aria-hidden="true">↺</span> ${esc(t("set.usualBack"))}</button></div>` : ""}</fieldset>` : "";
  // the Into half: the lettering of that language
  let into = "";
  if (i) {
    const tg = targetOf(i), d = SET.t[i];
    into = `<fieldset class="set-half set-lang" data-lang="${esc(i)}"><legend>${esc(t("set.into", { lang: name(i) }))}${setChgT(i) ? chgTag : ""}</legend>
      <label class="set-fld"><span>${esc(t("set.font"))}</span><select data-set="font">${Object.keys(tg.fonts).map((k) => opt(k, fontText(i, k), d.font)).join("")}</select></label>
      <label class="set-fld"><span>${esc(t("set.size"))}</span><select data-set="size">${setSizes(tg, d.size).map((v) => opt(v, v === (tg.size_factor ?? 1) ? t("set.sizeUsual", { pct: Math.round(v * 100) }) : `${Math.round(v * 100)} %`, d.size)).join("")}</select></label>
      ${tg.directions.length > 1 ? `<label class="set-fld"><span>${esc(t("set.direction"))}</span><select data-set="direction">${tg.directions.map((x) => opt(x, dirLabel(tg, x, true), d.direction)).join("")}</select></label>` : `<div class="hint">${esc(t("set.horiz"))}</div>`}
      ${"caps" in d ? `<label class="inline"><input type="checkbox" data-set="caps"${d.caps ? " checked" : ""}> ${esc(t("form.caps"))}</label>
      <label class="set-fld"><span>${esc(t("set.honorifics"))}</span><select data-set="honorifics">${opt("drop", t("hon.drop"), d.honorifics)}${opt("keep", t("hon.keep"), d.honorifics)}</select></label>` : ""}
      ${setChgT(i) ? `<div><button type="button" class="ghost sm" data-set-usual="tgt"><span aria-hidden="true">↺</span> ${esc(t("set.usualBack"))}</button></div>` : ""}</fieldset>`;
  }
  $("#set-body").innerHTML = into;
  // one line names every half changed from the usual; a click shows that half
  const chg = [...Object.keys(SET.s).filter(setChgS).map((c) => ["src", c]), ...Object.keys(SET.t).filter(setChgT).map((c) => ["tgt", c])];
  const line = $("#set-chg");
  line.hidden = !chg.length;
  line.innerHTML = chg.length ? `${esc(t("set.changedList"))} ${chg.map(([h, c]) => `<button type="button" class="link" data-set-go="${h}" data-lang="${esc(c)}">${esc(t(h === "src" ? "set.from" : "set.into", { lang: name(c) }))}</button>`).join(", ")}` : "";
}
// the explanation under "Text on the artwork" and under "Who translates new projects" follows the choice
const setAtxHint = () => { $("#set-atx-hint").textContent = t($("#set-atx").value === "narration" ? "form.artTextNarrationHint" : "form.artTextAllHint"); };
function setWhoHint() {
  const sel = $("#set-who"), row = $("#who-set-row");
  $("#set-who-wrap").hidden = !row || row.hidden;
  $("#set-who-hint").textContent = sel && tHas("who.hint." + sel.value) ? t("who.hint." + sel.value) : "";
}
// a choice in a half goes into the open choices; the screen is drawn again (marks, the changed line) with the focus kept
function settingsEdit(el) {
  const half = el.closest(".set-half"); if (!half) return;
  const c = half.dataset.lang;
  if (el.dataset.src) SET.s[c].rtl = el.value === "true";
  else { const k = el.dataset.set; SET.t[c][k] = el.type === "checkbox" ? el.checked : k === "size" ? +el.value : el.value; }
  const sel = el.dataset.src ? `[data-src="${el.dataset.src}"]` : `[data-set="${el.dataset.set}"]`, side = el.dataset.src ? "#set-read" : "#set-body";
  settingsPair();
  $(`${side} ${sel}`)?.focus();
}
function settingsClick(e) {
  const usual = e.target.closest("[data-set-usual]"), go = e.target.closest("[data-set-go]");
  if (usual) {
    const src = usual.dataset.setUsual === "src";
    if (src) SET.s[SET.from] = setUsualS(SET.from); else SET.t[SET.into] = setUsualT(SET.into);
    settingsPair();
    $(src ? "#set-from" : "#set-into").focus();   // (the button is gone: the half's language is where it was used)
  } else if (go) {
    if (go.dataset.setGo === "src") SET.from = go.dataset.lang; else SET.into = go.dataset.lang;
    settingsPair();
    $(go.dataset.setGo === "src" ? "#set-from" : "#set-into").focus();
  }
}
async function settingsSave() {
  const out = { targets: {}, sources: {}, form: { finder: $("#set-finder").checked, art_text: $("#set-atx").value === "narration" ? "narration" : "all" } };
  const who = window.whoSetValue?.(); if (who) out.form.who = who;   // 🤖 / ✍ (web/who.js; left out where it is not shown)
  /* hosted */
  const tr = window.trSetValue?.(); if (tr) out.form.translator = tr;   // Gemma 4 / Hy4 (web/translator.js; the same)
  const lim = window.boxSetValue?.(); if (Number.isSafeInteger(lim)) out.form.quote_limit = lim;   // the box rule's limit (web/box_cloud.js)
  const limWas = APP.settings?.form?.quote_limit;
  /* /hosted */
  // every language's choices, the shown pair and the rest alike (SET: the saved ones, else the usual, unless changed here).
  // A reading direction only for a language with a source profile in /api/info: a `sources` entry for any other is
  // refused by the server and the Worker.
  Object.keys(SET.t).forEach((c) => { out.targets[c] = { ...SET.t[c] }; });
  Object.keys(SET.s).forEach((c) => { out.sources[c] = { ...SET.s[c] }; });
  // the languages whose defaults changed: their remembered form choices in this browser give way to the new defaults
  const same = (a, b) => Object.keys(b).every((k) => String(a?.[k]) === String(b[k]));
  const tChanged = Object.keys(out.targets).filter((c) => !same(setTarget(c), out.targets[c]));
  const sChanged = Object.keys(out.sources).filter((c) => !same(setSource(c), out.sources[c]));
  try {
    APP.settings = await putJSON("/api/settings", out);
    /* hosted */
    const limSaid = window.boxSetSavedText?.(limWas);   // (the limit's own line when it changed)
    toast(() => (limSaid || t("toast.setSaved")), false, limSaid ? 7000 : undefined); ovClose("settings");
    /* /hosted */
    /* oss: toast(tLater(t, "toast.setSaved")); ovClose("settings"); */
    window.mgFormForget?.(tChanged, sChanged); window.mgFormDefaults?.();
  }
  catch (e) { toast(tLater(t, "toast.saveFail", { msg: e.message }), true); }
}

// ---------------------------------------------------------------- 🌐 page language (i18n.js setUiLang calls this after the static
// texts): every built text is drawn again; open things stay open (⚙ Settings with its unsaved choices, the project, the reader)
// the Settings screen's page-language list shows the page's language; the agent and release rows only when their parts exist
const UI_LANG_NAMES = { "en": "English", "de": "Deutsch", "es": "Español", "fr": "Français", "id": "Bahasa Indonesia", "it": "Italiano", "ja": "日本語", "ko": "한국어", "pl": "Polski", "pt": "Português", "ru": "Русский", "uk": "Українська", "vi": "Tiếng Việt", "zh-hans": "简体中文", "zh-hant": "繁體中文" };   // each language in its own words
function settingsMarks() {
  const cur = typeof uiLang === "function" ? uiLang() : "en", saved = typeof uiLangSaved === "function" ? uiLangSaved() : cur;
  const on = saved || "auto";   // no saved choice: "Automatic" is the one pressed
  const pick = $("#set-ui-lang"); if (pick) pick.value = on;
  // what "Automatic" gives in this browser, named in that language
  const now = $("#set-ui-auto-now");
  if (now && typeof i18nBrowser === "function") {
    const c = i18nBrowser(), name = document.createElement("span");
    name.lang = c; name.textContent = UI_LANG_NAMES[c] || c;
    now.replaceChildren(t("setx.autoNow") + " ", name);
  }
  /* hosted */
  const ag = $("#agent-btn");
  $("#set-sec-agent").hidden = inCloud() ? (!ag || ag.hidden) : !window.whoAgentLocal?.();   // (hosted: the relay box; the local app: its bridge part, web/who.js)
  /* /hosted */
  /* oss: $("#set-sec-agent").hidden = !window.whoAgentLocal?.();   // (the bridge part of the agent connection, web/who.js) */
}
// a section (the top bar's agent button opens Agent connection): scrolled to the top of the box (at once when the system asks for less motion), its heading focused
function settingsJump(id) {
  const sec = document.getElementById(id); if (!sec) return;
  const still = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  sec.scrollIntoView({ block: "start", behavior: still ? "auto" : "smooth" });
  const h = sec.querySelector("h3"); if (h) { h.tabIndex = -1; h.focus({ preventScroll: true }); }
}
/* hosted */
function settingsOpen() { settingsRender(); window.keysSetRender?.(); settingsMarks(); ovOpen("settings"); }
/* /hosted */
/* oss: function settingsOpen() { settingsRender(); settingsMarks(); ovOpen("settings"); } */
// ---------------------------------------------------------------- ◐ light / dark (web/theme_boot.js applies the choice before the
// first paint): the top bar's toggle shows the other look with one click (a choice kept in this browser), its tooltip says
// which; Settings > Interface offers Match the system / Light / Dark, the same choice; both follow the system's setting
// while nothing is chosen
const themeOn = () => typeof themeShown === "function";
function themeMarks() {
  if (!themeOn()) return;
  const dark = themeShown() === "dark", tip = t(dark ? "lay.toLight" : "lay.toDark");
  $$("#theme-btn, #theme-item").forEach((b) => { b.setAttribute("aria-pressed", dark ? "true" : "false"); b.title = tip; });
  $$("#set-theme [data-ui-theme]").forEach((b) => b.setAttribute("aria-pressed", b.dataset.uiTheme === themeChoice() ? "true" : "false"));
  const now = $("#set-theme-now"); if (now) now.textContent = t(themeSystem() === "dark" ? "setx.themeNowDark" : "setx.themeNowLight");
}
function themeStart() {
  if (!themeOn()) { $$("#theme-btn, #theme-item").forEach((b) => { b.hidden = true; }); $("#set-theme")?.closest(".set-row")?.setAttribute("hidden", ""); return; }
  $$("#theme-btn, #theme-item").forEach((b) => { b.onclick = () => { themeSet(themeShown() === "dark" ? "light" : "dark"); themeMarks(); }; });
  $$("#set-theme [data-ui-theme]").forEach((b) => { b.onclick = () => { themeSet(b.dataset.uiTheme); themeMarks(); }; });
  themeWatch(themeMarks);
  themeMarks();
}
function uiRelang() {
  settingsMarks();
  themeMarks();
  llmRender();
  if (!$("#settings").hidden && APP.info) settingsRender(true);
  if (APP.noServer != null) $("#mg-noview").textContent = t("view.noServer", { msg: APP.noServer });
  window.mgRelang?.();
  /* hosted */
  window.cloudRelang?.();
  window.contactRelang?.();
  /* /hosted */
  window.barRelang?.();
  topFit();   // (another name in the language list)
  /* hosted */
  window.scRelang?.();
  /* /hosted */
  // the My AI Agent button's words (web/agent_status.js): a language from a pack arrives after <html lang> changed
  try { window.agentStatusPaint?.(); } catch (e) { /* agent_status.js not loaded */ }
}

// ---------------------------------------------------------------- the top bar: its real height, its ⋯ menu
// --top-h is the bar's real height (it grows when it wraps or the text is bigger), so the drawers, popovers, the lines
// anchors and the scroll padding sit under it; set through the CSSOM (no inline style)
function topHeight() {
  const bar = document.querySelector("body > header"); if (!bar) return;
  const set = () => document.documentElement.style.setProperty("--top-h", Math.ceil(bar.getBoundingClientRect().height) + "px");
  set();
  if (typeof ResizeObserver === "function") new ResizeObserver(set).observe(bar); else window.addEventListener("resize", set);
}
// An open menu and a press beside it: the press only closes the menu, nothing else hears it, up to its click. The press itself
// is heard, not the click: WebKit (iPhone) makes no click on a plain part of the page. Listened for from the start, before
// any other listener that stops a press. popShut({ open: is it open, inside: its selector, shut: closes it })
const POPS = { list: [], on: false, touched: false, heard: false, t: 0 };
const popShut = (p) => { POPS.list.push(p); };
/** After a menu opened or closed: a finger's events are listened to only meanwhile (a listener that may stop them costs scrolling). */
function popHear() {
  const on = POPS.on || POPS.list.some((p) => p.open()); if (on === POPS.heard) return;
  POPS.heard = on;
  ["touchstart", "touchmove", "touchend", "touchcancel"].forEach((k) => window[on ? "addEventListener" : "removeEventListener"](k, popPress, { capture: true, passive: false }));
}
const popEnd = () => { clearTimeout(POPS.t); POPS.on = false; popHear(); };
function popPress(e) {
  const press = e.type === "pointerdown" || e.type === "touchstart";
  if (POPS.on && press && (e.type === "pointerdown" ? e.isPrimary : POPS.touched && e.touches.length === 1)) popEnd();   // (the next press)
  if (!POPS.on) {
    const open = press ? POPS.list.filter((p) => p.open()) : [];
    if (!open.length || open.some((p) => e.target.closest?.(p.inside))) return;
    // (a mouse's or a pen's press closes the menu and goes on; so does a finger's in a window over the menu)
    const over = (e.type === "pointerdown" && e.pointerType !== "touch") || !!e.target.closest?.(".overlay");
    if (!over) { clearTimeout(POPS.t); POPS.on = true; POPS.touched = false; }
    open.forEach((p) => p.shut());
    if (over) return;
  }
  if (e.type === "touchstart") POPS.touched = true;
  if (e.cancelable) e.preventDefault();
  e.stopImmediatePropagation();
  if (/^(pointerup|pointercancel|touchend|touchcancel)$/.test(e.type)) { clearTimeout(POPS.t); POPS.t = setTimeout(popEnd, 400); }
}
["pointerdown", "pointermove", "pointerup", "pointercancel", "mousedown", "mousemove", "mouseup", "click", "auxclick", "contextmenu"].forEach((k) => window.addEventListener(k, popPress, true));
// ⋯ opens the bar's other tools (on a desk the list under it; on narrow screens every tool of the bar); Esc, a click
// elsewhere or a chosen tool closes it; the keyboard lands on its first tool and comes back to ⋯ on Esc
function topMenu(open, focusBack = false) {
  const m = $("#top-menu"), b = $("#top-more"); if (!m || !b) return;
  m.classList.toggle("open", open); b.setAttribute("aria-expanded", open ? "true" : "false");
  popHear();
  if (open) {
    const list = getComputedStyle(m).display === "contents" ? $("#top-more-items") : m;
    const first = [...list.querySelectorAll("button")].find((x) => x.getClientRects().length && !x.disabled);
    (first || $("#top-more-items")).focus({ preventScroll: true });
  } else if (focusBack) b.focus();
}
function topMenuStart() {
  const m = $("#top-menu"), b = $("#top-more"); if (!m || !b) return;
  b.onclick = () => topMenu(!m.classList.contains("open"));
  m.addEventListener("click", (e) => { if (e.target.closest("button")) topMenu(false); });
  popShut({ open: () => m.classList.contains("open"), inside: "#top-menu, #top-more", shut: () => topMenu(false, true) });
  document.addEventListener("click", (e) => { if (m.classList.contains("open") && !e.target.closest("#top-menu, #top-more")) topMenu(false); });   // (a click without a press: a script, a screen reader)
  document.addEventListener("keydown", (e) => { if (e.key === "Escape" && m.classList.contains("open")) { topMenu(false, true); } });
  // Tab out of the menu (or of ⋯) closes it, so the next focused control is not under it (only when the focus lands
  // outside: a click on a tool may leave no focused element)
  const out = (e) => { if (m.classList.contains("open") && e.relatedTarget && !e.relatedTarget.closest?.("#top-menu, #top-more")) topMenu(false); };
  m.addEventListener("focusout", out); b.addEventListener("focusout", out);
}
// the bar keeps one row: while its parts reach past its right edge, wider than 760 px the word of Settings goes
// first, then the tabs' words, then the tools go behind ⋯; last, at any width, smaller gaps and no globe (style.css "fit-");
// signed in on a phone, after those, the globe without the language's name (account.css fit-globe: the logo's name stays);
// measured again whenever the bar or one of its parts changes size (the window, the page's language, the credits, a tool
// shown or hidden), once per frame
// fit-out, fit-si: smaller gaps, then the last step, signed out (style.css) and signed in (account.css; signed out, fit-si: the long "Log in / Sign up" words on a 320 px phone)
const TOP_FIT = ["fit-tools", "fit-tabs", "fit-fold", "fit-tight", "fit-out", "fit-globe", "fit-si"];
// a browser without CSS field-sizing makes the language list as wide as the longest of the fifteen names, too wide for a
// phone's bar beside a long "Log in / Sign up": there it gets the width of the name it shows (style.css #ui-lang)
const LANG_FIT = !window.CSS?.supports?.("field-sizing", "content");
function langFit() {
  const s = LANG_FIT && $("#ui-lang"), o = s && s.selectedOptions[0]; if (!o) return;
  const g = (langFit.g ||= document.createElement("canvas").getContext("2d")); if (!g) return;
  const c = getComputedStyle(s), px = (k) => parseFloat(c[k]) || 0, name = o.textContent;
  g.font = `${c.fontWeight} ${c.fontSize} ${c.fontFamily}`;
  const w = g.measureText(name).width + [...name].length * px("letterSpacing") + px("paddingLeft") + px("paddingRight") + px("borderLeftWidth") + px("borderRightWidth");
  s.style.width = Math.ceil(w) + 10 + "px";   // (10: the room such a browser keeps between a list's edge and its words)
}
function topFits(bar) {
  const edge = bar.getBoundingClientRect().right - (parseFloat(getComputedStyle(bar).paddingRight) || 0);
  return [...bar.children].every((e) => !e.getClientRects().length || getComputedStyle(e).position === "fixed"
    || e.getBoundingClientRect().right <= edge + 0.5);
}
function topFit() {
  const bar = document.querySelector("body > header"); if (!bar) return;
  const before = TOP_FIT.filter((c) => bar.classList.contains(c)).join(" ");
  bar.classList.remove(...TOP_FIT);
  const steps = matchMedia("(max-width: 760px)").matches ? ["fit-tight", "fit-out", "fit-globe", "fit-si"] : TOP_FIT;   // narrow: the tools are behind ⋯ already
  langFit();
  for (const c of steps) { if (topFits(bar)) break; bar.classList.add(c); langFit(); }
  const after = TOP_FIT.filter((c) => bar.classList.contains(c)).join(" ");
  if (after !== before && $("#top-menu")?.classList.contains("open")) topMenu(false);   // the list's place changed under it
}
function topFitStart() {
  const bar = document.querySelector("body > header"); if (!bar) return;
  topFit();
  // the page's own fonts (web/uifonts.css, font-display: swap) arrive after the first measure and change the words' widths
  document.fonts?.addEventListener?.("loadingdone", () => topFit());
  if (typeof ResizeObserver !== "function") { window.addEventListener("resize", topFit); return; }
  let queued = false;
  const ro = new ResizeObserver(() => { if (queued) return; queued = true; requestAnimationFrame(() => { queued = false; topFit(); }); });
  [bar, ...bar.querySelectorAll(":scope > .brand, :scope > .topnav, :scope > .actions")].forEach((el) => ro.observe(el));
}

// the Library tab while the line card is open (the library is folded then; on a phone the card is a sheet over the lower
// half of the library): the card closes, the library comes back, is scrolled to and takes the focus (its heading), so the
// next Tab goes on in the library as when nothing was folded
function libTabStart() {
  $$('header a[href="#mg-lib"]').forEach((a) => a.addEventListener("click", (e) => {
    const side = $(".mg-side"), card = $("#rd-card");
    if (!side || !card || card.hidden) return;
    const sheet = matchMedia("(max-width: 520px)").matches;
    if (side.getClientRects().length && !sheet) return;
    e.preventDefault();
    rdCardClose(false);
    const h = $("#mg-lib"); if (!h) return;
    h.scrollIntoView({ block: "start" });
    h.focus({ preventScroll: true });
  }));
}

// ---------------------------------------------------------------- start
/* hosted */
// 🤖 the AI-agent box: web/agent.js, the eight files it imports and the two lists it reads at its start (web/mcp/; in
// all about 460 KB before compression). Its tag in
// web/index.html is inert (type="text/plain"), so the page's DOMContentLoaded never waits for them and they never share
// the line with a sample's first pictures: started here as a module when the page starts, on a link to a sample once
// its first page's two pictures are in (web/sample_boot.js SC_EARLY.picsDone). agent.js starts itself when it runs.
let agentLoading = false;
function agentLoad() {
  const tag = document.querySelector('script[type="text/plain"][data-agent="module"]');
  if (!tag || agentLoading) return;
  agentLoading = true;
  const go = () => {
    const s = document.createElement("script");
    s.type = "module";
    s.src = tag.getAttribute("src");
    const sum = tag.getAttribute("integrity"); if (sum) s.integrity = sum;
    s.crossOrigin = tag.getAttribute("crossorigin") || "anonymous";
    tag.after(s);
  };
  const first = window.SC_EARLY?.picsDone;
  if (first) first.then(go, go); else go();
}
/* /hosted */
async function appStart() {
  /* hosted */
  document.documentElement.classList.add("up");   // (web/account.css #load-note)
  agentLoad();
  /* /hosted */
  topHeight(); topMenuStart(); topFitStart(); libTabStart(); themeStart();
  $("#btn-settings").onclick = settingsOpen;
  $("#set-ui-lang").onchange = (e) => {
    const v = e.target.value;
    if (v === "auto") { if (typeof setUiLangAuto === "function") setUiLangAuto(); }
    else if (typeof setUiLang === "function") setUiLang(v);
    settingsMarks();
  };
  // the pair, its halves, Back to the usual, the changed line; the explanations that follow a choice
  $("#set-from").onchange = (e) => { SET.from = e.target.value; settingsPair(); };
  $("#set-into").onchange = (e) => { SET.into = e.target.value; settingsPair(); };
  $("#set-sec-defaults").addEventListener("change", (e) => { if (e.target.closest(".set-half")) settingsEdit(e.target); });
  $("#set-sec-defaults").addEventListener("click", settingsClick);
  $("#set-atx").addEventListener("change", setAtxHint);
  $("#set-sec-new").addEventListener("change", (e) => { if (e.target.id === "set-who") setWhoHint(); });
  $("#set-agent-open").onclick = () => { ovClose("settings", false); $("#agent-btn")?.click(); };
  $("#set-llm-stop").onclick =() => $("#llm-stop").click();
  settingsMarks();
  $("#set-close").onclick = () => ovClose("settings");
  $("#set-save").onclick = settingsSave;
  $("#settings").onclick = (e) => { if (e.target.id === "settings") ovClose("settings"); };
  $("#llm-stop").onclick = async () => { try { await postJSON("/api/llm/stop", {}); toast(tLater(t, "toast.llmStopped")); } catch (e) { toast(e.message, true); } };
  /* hosted */
  // (asked in <head> already: web/info_boot.js; anything but an ok answer there, and it is asked here)
  // (the hosted page takes only the hosted service's answer: any other is no answer)
  try { APP.info = infoGood(await window.INFO_EARLY?.()) || infoGood(await api("/api/info")); if (HOSTED_PAGE && !APP.info) throw appUnknown(); }
  /* /hosted */
  /* oss: try { APP.info = await api("/api/info"); } */
  catch (e) {
    infoNone(e);
    /* hosted */
    if (HOSTED_PAGE) await infoAgain(); else
    /* /hosted */
    return;
  }
  fontFaces();
  /* hosted */
  // the cloud, signed out: the sign-in box; the rest (appRest) runs once the visitor has signed in
  const cloudHas = typeof cloudStart === "function" && await cloudStart();
  window.aboutAt?.();   // web/cloud.js: the Security page's link to the release window, signed in or not
  if (cloudHas) {
    // signed out: the main screen ("Add a project") in sight behind the sign-in box; what needs an account opens the box
    if (document.body.classList.contains("signed-out")) { try { mgFillOptions(); mgRenderJobs(); } catch (e) { /* the box works without */ } window.scReady?.(); }
    // the leftover-text feature (web/missed.js) follows the info and the cloud being on; its first pass (DOMContentLoaded)
    // may have come before either was known, so once more now that both are
    try { window.msSync?.(); } catch (e) { /* the box works without */ }
    // signed out, and pressed before the answer: the sign-in box, once, as the same press opens it from now on
    if (INFO.pressed && document.body.classList.contains("signed-out") && $("#signin").hidden) siShow();
    INFO.pressed = false;
    window.whyFirst?.();   // web/about.js: a new visitor's "Why Willtoon?" window
    return;
  }
  /* /hosted */
  window.barRender?.();   // web/about.js: the bottom bar, as the app on your own PC (the hosted site: cloudStart)
  await appRest();
  /* hosted */
  window.whyFirst?.();   // ("opening soon": the page without an account)
  /* /hosted */
}
function infoNone(e) { APP.noServer = e.message; $("#mg-noview").textContent = t("view.noServer", { msg: e.message }); }
/* hosted */
// The hosted page while GET /api/info has not answered. After an error it asks again by itself, a few times with growing
// pauses; at once when the browser is online again, and at any press. A press on what waits for the answer is kept until it
// is there, or told when that try fails too. Translate never starts by itself: its price is not on the button yet. Pages
// dropped meanwhile stay and stand in the form once it works (appRest)
const INFO_PAUSES = [2, 5, 10, 20, 40, 80], INFO_WAITS = "#mg-drop, #nc-pick, #mg-go, #mg-new";
// files: [{f, who}], typed: {field: who}: who was signed in when it came (sessWho), until the form is the page's own (done)
const INFO = { ask: null, n: 0, pressed: false, files: [], typed: {}, done: false };
// who is signed in in this browser, as its stored session says (web/cloud.js SESS_KEY): "" = nobody, "?" = not to be read
function sessWho() {
  let s = null; try { s = localStorage.getItem("transapp_session_v1"); } catch (e) { return ""; }   // (storage blocked: no session is kept)
  try { const k = JSON.parse(s || "null")?.access_token; return k ? JSON.parse(atob(k.split(".")[1].replace(/-/g, "+").replace(/_/g, "/"))).sub || "?" : ""; }
  catch (e) { return "?"; }
}
// (dropped again because nothing seemed to happen: once)
function infoTake(list) {
  const who = sessWho(), same = (f) => INFO.files.some((x) => x.who === who && x.f.name === f.name && x.f.size === f.size && x.f.lastModified === f.lastModified);
  INFO.files.push(...[...list].filter((f) => !same(f)).map((f) => ({ f, who })));
}
// The page starts for `user` ("" = signed out). Another tab may have changed the account since the page was opened: of what
// waits in the form only this person's stays, and what came with nobody signed in; also nothing the browser filled in again
function infoMine(user) {
  const mine = (who) => !HOSTED_PAGE || who === "" || who === user;
  INFO.files = INFO.files.filter((x) => mine(x.who)); $("#mg-file").value = "";
  for (const id of ["mg-title", "mg-urls"]) if (!mine(INFO.typed[id])) $("#" + id).value = "";
}
async function infoAgain() {
  while (!APP.info) {
    let own = 0;   // (only a pause that ran out counts: presses use up none of the page's own tries)
    await new Promise((ok) => { INFO.ask = ok; if (INFO.n < INFO_PAUSES.length) own = setTimeout(() => { INFO.n++; ok(); }, INFO_PAUSES[INFO.n] * 1000); });
    clearTimeout(own); INFO.ask = null;
    try { APP.info = infoGood(await api("/api/info")); if (!APP.info) throw appUnknown(); }
    catch (e) { infoNone(e); if (INFO.pressed) { INFO.pressed = false; toast(tLater(t, "toast.netFail"), true); } }
  }
  APP.noServer = null; $("#mg-noview").textContent = t("view.empty");
}
const infoWaits = () => HOSTED_PAGE && !APP.started && !document.body.classList.contains("signed-out");
const infoPress = (e) => { if (!infoWaits()) return; if (e.target.closest?.(INFO_WAITS)) INFO.pressed = true; INFO.ask?.(); };
document.addEventListener("click", infoPress, true);
document.addEventListener("keydown", (e) => { if ((e.key === "Enter" || e.key === " ") && e.target.closest?.("#mg-drop")) infoPress(e); }, true);
addEventListener("online", () => { INFO.n = 0; INFO.ask?.(); });
// (until appRest: without this a dropped picture would open in the tab in place of the page)
document.addEventListener("dragover", (e) => { if (HOSTED_PAGE && !APP.started && [...(e.dataTransfer?.types || [])].includes("Files")) e.preventDefault(); });
document.addEventListener("drop", (e) => {
  if (!infoWaits() || !e.dataTransfer?.files?.length) return;
  e.preventDefault(); infoTake(e.dataTransfer.files); INFO.pressed = true; INFO.ask?.();
}, true);
// (chosen or typed before the form is the page's own: projects.js mgWire)
document.addEventListener("change", (e) => { if (INFO.done || e.target.id !== "mg-file") return; e.stopPropagation(); infoTake(e.target.files); e.target.value = ""; }, true);
document.addEventListener("input", (e) => { if (!INFO.done && /^mg-(title|urls)$/.test(e.target.id)) INFO.typed[e.target.id] = sessWho(); }, true);
/* /hosted */
async function appRest() {
  if (APP.started) return;
  APP.started = true;
  await settingsLoad();
  try { APP.llm = await api("/api/llm"); } catch (e) { APP.llm = null; }
  llmRender();
  eventsStart();
  // a page-wide drop adds the files to the new project
  document.addEventListener("dragover", (e) => { if ([...(e.dataTransfer?.types || [])].includes("Files")) e.preventDefault(); });
  document.addEventListener("drop", (e) => { if (e.dataTransfer?.files?.length && !e.defaultPrevented) { e.preventDefault(); window.mgAddFiles?.(e.dataTransfer.files); } });
  /* hosted */
  // (mgShow wires the form first, then loads the list: what is chosen or typed meanwhile is in the form at once)
  infoMine(typeof CLOUD === "undefined" ? "" : CLOUD.user); INFO.done = true;
  /* /hosted */
  await window.mgShow();
  /* hosted */
  if (INFO.files.length) { window.ncShow?.(true); window.mgAddFiles(INFO.files.splice(0).map((x) => x.f)); }   // (dropped or chosen before the page could take them)
  window.scReady?.();   // 📚 a sample may open now (the account's page is loaded: web/showcase.js)
  /* /hosted */
}
document.addEventListener("DOMContentLoaded", appStart);
