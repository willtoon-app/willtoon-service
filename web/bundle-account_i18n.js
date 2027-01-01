// /static/account_i18n.js
// SPDX-License-Identifier: AGPL-3.0-only
// The words of the account screens (sign-in, your pages) in English, Japanese and Korean: the same keys in
// all three. They join the page's dictionary (web/i18n.js I18N) once the page's scripts have loaded (this file is loaded in
// <head>, before i18n.js), so data-i18n attributes and t() find them like any other word.
// Counts: a key followed by "One" and the names of the counts that are 1 ("exp.lineOneN", "exp.lineOneNDays") is the form
// for that count (web/cloud.js tCount). English needs it; Japanese and Korean repeat their one form.
"use strict";
const ACCOUNT_I18N = {
  en: {
    "acct.codeLabel": "Code from the e-mail",
    "acct.hPages": "Credits",
    "acct.hAccount": "Your account",
    "acct.histNote": "Every change of your credits, with dates and order numbers, as a spreadsheet file.",
    "acct.delOpen": "Delete my account…",
    "acct.delNote": "First you see what is deleted, what is kept and what you get back. Nothing is deleted before you confirm.",
    "cloud.packOneN": "{n} page",
    "cloud.freeBackOneMax": "{max} free page comes back on {date}.",
    "big.done": "{n} pictures were over {mb} MB. They were compressed to fit.",
    "big.done.one": "{n} picture was over {mb} MB. It was compressed to fit.",
    "big.busy": "Compressing large pictures… {i} of {n}",
    "first.ask": "This has {n} pages. Your plan takes {max} per project.",
    "first.rest": "The rest is left out and costs nothing.",
    "first.take": "Take the first {max} pages",
    "first.other": "Choose other files",
    "first.said": "The first {n} of {total} pages will be translated.",
    "first.ifMore": "If there are more than {n} pages, the first {n} will be translated.",
    "first.done": "First {n} of {total} pages",
    "first.held": "{credits} credits are reserved at the start. What the reading does not use comes back.",
    "cloud.perProjectOneN": "Up to {n} page per project, {mb} MB per picture.",
    "cloud.fewLeftOneN": "This is {n} page and you have {left} left. Add fewer pages (at most {left}), or wait until your free pages are topped up.",
    "lot.unusedOneOf": "{n} of {of} credit unused",
    "lot.jpNoteOneN": "{n} of these bought credits was bought in Japan: Japan's Payment Services Act restricts refunds of it, so it is not refunded.",
    "lot.past12NoteOneN": "{n} of these bought credits was bought more than {rdays} days ago: it is no longer refunded, but you can use it until it expires.",
    "rf.doneOneN": "Done: {n} bought credit was taken off your balance.",
    "exp.chipOneN": "{n} expires on {date}",
    "exp.lineOneN": "{n} bought page expires on {date} ({days} days left). Use it before then, or have it refunded below.",
    "exp.lineOneDays": "{n} bought pages expire on {date} ({days} day left). Use them before then, or have them refunded below.",
    "exp.lineOneNDays": "{n} bought page expires on {date} ({days} day left). Use it before then, or have it refunded below.",
    "exp.lineTodayOneN": "{n} bought page expires today ({date}). Use it, or have it refunded below.",
    "del.paidOneN": "You have {n} bought credit left unused. Its purchase below shows what it gives back if you have it refunded now.",
    "del.paidNoneOneN": "You have {n} bought credit left unused.",
    "del.forfeitOneN": "{n} of these bought credits was bought more than {rdays} days ago and is not refunded. It is lost when you delete the account. Keep your account to use it.",
    "del.freeNOneN": "Your {n} free credit is deleted and not refunded.",
  },
  ja: {
    "acct.codeLabel": "メールに届いたコード",
    "acct.hPages": "クレジット",
    "acct.hAccount": "アカウント",
    "acct.histNote": "クレジットの増減を、日付と注文番号つきの表計算ファイルで保存します。",
    "acct.delOpen": "アカウントを削除…",
    "acct.delNote": "何が削除され、何が残り、何が返金されるかを先に表示します。確認するまで何も削除されません。",
    "cloud.packOneN": "{n}ページ",
    "cloud.freeBackOneMax": "{date}に無料ページが{max}ページに戻ります。",
    "big.done": "{mb} MBを超える画像が{n}枚ありました。上限に収まるように圧縮しました。",
    "big.done.one": "{mb} MBを超える画像が{n}枚ありました。上限に収まるように圧縮しました。",
    "big.busy": "大きい画像を圧縮しています…{i}/{n}",
    "first.ask": "全部で{n}ページあります。今のプランは1プロジェクト{max}ページまでです。",
    "first.rest": "残りのページは入らず、その分のクレジットもかかりません。",
    "first.take": "最初の{max}ページを使う",
    "first.other": "ほかのファイルを選ぶ",
    "first.said": "全{total}ページのうち、最初の{n}ページを翻訳します。",
    "first.ifMore": "{n}ページを超える場合は、最初の{n}ページを翻訳します。",
    "first.done": "全{total}ページのうち最初の{n}ページ",
    "first.held": "開始時に{credits}クレジットを確保します。読み取りで使わなかった分は戻ります。",
    "cloud.perProjectOneN": "1プロジェクト最大{n}ページ、画像1枚{mb} MBまでです。",
    "cloud.fewLeftOneN": "このプロジェクトは{n}ページですが、残りは{left}ページです。追加するページを{left}ページ以下にするか、無料ページが補充されるまでお待ちください。",
    "lot.unusedOneOf": "{of}クレジットのうち未使用{n}クレジット",
    "lot.jpNoteOneN": "このうち{n}クレジットは日本でのご購入です。資金決済法により払戻しが制限されるため、返金されません。",
    "lot.past12NoteOneN": "このうち{n}クレジットは購入から{rdays}日を過ぎているため返金されませんが、有効期限まで使えます。",
    "rf.doneOneN": "完了しました：購入済みの{n}クレジットを残高から差し引きました。",
    "exp.chipOneN": "{date}に{n}ページ失効",
    "exp.lineOneN": "購入したページのうち{n}ページが{date}に失効します（あと{days}日）。それまでに使うか、下から返金を受けてください。",
    "exp.lineOneDays": "購入したページのうち{n}ページが{date}に失効します（あと{days}日）。それまでに使うか、下から返金を受けてください。",
    "exp.lineOneNDays": "購入したページのうち{n}ページが{date}に失効します（あと{days}日）。それまでに使うか、下から返金を受けてください。",
    "exp.lineTodayOneN": "購入したページのうち{n}ページが今日（{date}）失効します。使うか、下から返金を受けてください。",
    "del.paidOneN": "使っていない購入済みのクレジットが{n}クレジットあります。今返金した場合に戻る金額は、下の購入内容に表示されています。",
    "del.paidNoneOneN": "使っていない購入済みのクレジットが{n}クレジットあります。",
    "del.forfeitOneN": "このうち{n}クレジットはご購入から{rdays}日を過ぎているため、返金されません。アカウントを削除すると失われます。使い続けるにはアカウントを残してください。",
    "del.freeNOneN": "無料クレジット（{n}）は削除され、返金されません。",
  },
  ko: {
    "acct.codeLabel": "메일로 받은 코드",
    "acct.hPages": "크레딧",
    "acct.hAccount": "내 계정",
    "acct.histNote": "모든 크레딧 변동 내역을 날짜·주문번호와 함께 스프레드시트 파일로 저장해요.",
    "acct.delOpen": "계정 삭제…",
    "acct.delNote": "무엇이 삭제되고, 무엇이 남고, 무엇을 돌려받는지 먼저 보여 드려요. 확인하기 전에는 아무것도 삭제되지 않아요.",
    "cloud.packOneN": "{n}페이지",
    "cloud.freeBackOneMax": "{date}에 무료 페이지가 {max}페이지로 다시 채워져요.",
    "big.done": "{mb} MB가 넘는 이미지 {n}장을 한도에 맞게 압축했어요.",
    "big.done.one": "{mb} MB가 넘는 이미지 {n}장을 한도에 맞게 압축했어요.",
    "big.busy": "큰 이미지를 압축하는 중… {i}/{n}",
    "first.ask": "모두 {n}페이지예요. 지금 요금제는 프로젝트당 {max}페이지까지예요.",
    "first.rest": "나머지는 빠지고, 그만큼은 크레딧도 들지 않아요.",
    "first.take": "처음 {max}페이지만 넣기",
    "first.other": "다른 파일 고르기",
    "first.said": "전체 {total}페이지 중 처음 {n}페이지를 번역해요.",
    "first.ifMore": "{n}페이지가 넘으면 처음 {n}페이지를 번역해요.",
    "first.done": "전체 {total}페이지 중 처음 {n}페이지",
    "first.held": "시작할 때 {credits}크레딧을 먼저 잡아 둬요. 읽기에 쓰지 않은 만큼은 돌아와요.",
    "cloud.perProjectOneN": "프로젝트당 최대 {n}페이지, 이미지 한 장당 {mb} MB까지예요.",
    "cloud.fewLeftOneN": "이 프로젝트는 {n}페이지인데 남은 페이지는 {left}페이지예요. 페이지를 {left}장 이하로 줄이거나 무료 페이지가 다시 채워질 때까지 기다리세요.",
    "lot.unusedOneOf": "{of}크레딧 중 {n}크레딧 안 씀",
    "lot.jpNoteOneN": "이 중 {n}크레딧은 일본에서 구매했어요. 일본 「자금결제법」에 따라 환불이 제한되어 환불되지 않아요.",
    "lot.past12NoteOneN": "이 중 {n}크레딧은 구매 후 {rdays}일이 지나 환불되지 않지만, 유효기간까지 쓸 수 있어요.",
    "rf.doneOneN": "완료됐어요. 구매 크레딧 {n}개를 잔액에서 차감했어요.",
    "exp.chipOneN": "{date}에 {n}페이지 만료",
    "exp.lineOneN": "구매한 페이지 중 {n}페이지가 {date}에 만료돼요({days}일 남음). 그 전에 쓰거나, 아래에서 환불받으세요.",
    "exp.lineOneDays": "구매한 페이지 중 {n}페이지가 {date}에 만료돼요({days}일 남음). 그 전에 쓰거나, 아래에서 환불받으세요.",
    "exp.lineOneNDays": "구매한 페이지 중 {n}페이지가 {date}에 만료돼요({days}일 남음). 그 전에 쓰거나, 아래에서 환불받으세요.",
    "exp.lineTodayOneN": "구매한 페이지 중 {n}페이지가 오늘({date}) 만료돼요. 쓰거나, 아래에서 환불받으세요.",
    "del.paidOneN": "쓰지 않은 구매 크레딧이 {n}개 있어요. 지금 환불하면 구매마다 돌려받는 금액은 아래와 같아요.",
    "del.paidNoneOneN": "쓰지 않은 구매 크레딧이 {n}개 있어요.",
    "del.forfeitOneN": "이 중 {n}크레딧은 구매한 지 {rdays}일이 지나 환불되지 않아요. 계정을 삭제하면 사라져요. 계속 쓰려면 계정을 유지하세요.",
    "del.freeNOneN": "무료 크레딧 {n}개는 삭제되며 환불되지 않아요.",
  },
};
// into the page's dictionary: at once when web/i18n.js is already loaded, else when the document has loaded (before
// i18n.js and app.js run their own start, whose listeners come later); without i18n.js the page keeps its English texts
function accountI18nJoin() {
  if (typeof I18N !== "undefined") for (const l of Object.keys(ACCOUNT_I18N)) if (I18N[l]) Object.assign(I18N[l], ACCOUNT_I18N[l]);
}
if (typeof I18N !== "undefined") accountI18nJoin(); else document.addEventListener("DOMContentLoaded", accountI18nJoin);
;
// /static/layout_i18n.js
// SPDX-License-Identifier: AGPL-3.0-only
// The words of the page's frame (the top bar's menu and light / dark toggle, the project screen's page size) in English,
// Japanese and Korean: the same keys in all three. They join the page's dictionary (web/i18n.js I18N) once the page's
// scripts have loaded (this file is loaded in <head>, before i18n.js), so data-i18n attributes and t() find them like any
// other word.
"use strict";
const LAYOUT_I18N = {
  en: {
    "lay.more": "More",
    "lay.moreTitle": "More: the translator model, its memory and the other page tools",
    "lay.fit": "Page size",
    "lay.fitPage": "Fit to screen",
    "lay.fitPageTitle": "The whole page in the window, without scrolling",
    "lay.fitWidth": "Fit to width",
    "lay.fitWidthTitle": "The page as wide as the column (scroll down to read it)",
    "lay.dark": "Dark mode",
    "lay.toDark": "Switch to dark mode",
    "lay.toLight": "Switch to light mode",
  },
  ja: {
    "lay.more": "その他",
    "lay.moreTitle": "その他：翻訳モデル、メモリ、その他のページツール",
    "lay.fit": "ページの大きさ",
    "lay.fitPage": "全体を表示",
    "lay.fitPageTitle": "スクロールせずにページ全体をウィンドウに収めます",
    "lay.fitWidth": "幅に合わせる",
    "lay.fitWidthTitle": "ページを表示幅に合わせます（下へスクロールして読みます）",
    "lay.dark": "ダークモード",
    "lay.toDark": "ダークモードに切り替えます",
    "lay.toLight": "ライトモードに切り替えます",
  },
  ko: {
    "lay.more": "더 보기",
    "lay.moreTitle": "더 보기: 번역 모델, 모델 메모리, 다른 페이지 도구",
    "lay.fit": "페이지 크기",
    "lay.fitPage": "화면에 맞춤",
    "lay.fitPageTitle": "스크롤 없이 페이지 전체를 창 안에 보여 줘요",
    "lay.fitWidth": "너비에 맞춤",
    "lay.fitWidthTitle": "페이지를 영역 너비에 맞춰요 (아래로 스크롤해서 읽기)",
    "lay.dark": "다크 모드",
    "lay.toDark": "다크 모드로 전환",
    "lay.toLight": "라이트 모드로 전환",
  },
};
// into the page's dictionary: at once when web/i18n.js is already loaded, else when the document has loaded (before
// i18n.js and app.js run their own start, whose listeners come later); without i18n.js the page keeps its English texts
function layoutI18nJoin() {
  if (typeof I18N !== "undefined") for (const l of Object.keys(LAYOUT_I18N)) if (I18N[l]) Object.assign(I18N[l], LAYOUT_I18N[l]);
}
if (typeof I18N !== "undefined") layoutI18nJoin(); else document.addEventListener("DOMContentLoaded", layoutI18nJoin);
;
// /static/access_i18n.js
// SPDX-License-Identifier: AGPL-3.0-only
// The words of the access key box (a server of this app with an access key, web/access.js) in English, Japanese and
// Korean: the same keys in all three. They join the page's dictionary (web/i18n.js I18N) once the page's scripts have
// loaded (this file is loaded in <head>, before i18n.js), so data-i18n attributes and t() find them like any other word.
"use strict";
const ACCESS_I18N = {
  en: {
    "access.h2": "Access key",
    "access.label": "Access key",
    "access.remember": "Remember on this device",
    "access.note": "The key stays in this browser and is sent only to this server. Not ticked: this tab keeps it until you close it. Ticked: this browser keeps it until you forget it in Settings.",
    "access.ok": "Continue",
    "access.cancel": "Cancel",
    "access.setH": "Access key",
    "access.setHelp": "This browser keeps the access key of this server. On a shared device, forget it when you are done.",
    "access.forget": "Forget the access key on this device",
    "access.dlFail": "The download did not start: {msg}",
  },
  ja: {
    "access.h2": "アクセスキー",
    "access.label": "アクセスキー",
    "access.remember": "この端末に保存する",
    "access.note": "キーはこのブラウザ内に残り、このサーバーにだけ送られます。チェックなし：このタブを閉じるまで保持します。チェックあり：設定で消すまで、このブラウザが保持します。",
    "access.ok": "続ける",
    "access.cancel": "キャンセル",
    "access.setH": "アクセスキー",
    "access.setHelp": "このブラウザは、このサーバーのアクセスキーを保持しています。共用の端末では、使い終わったら消してください。",
    "access.forget": "この端末のアクセスキーを消す",
    "access.dlFail": "ダウンロードを開始できませんでした：{msg}",
  },
  ko: {
    "access.h2": "접속 키",
    "access.label": "접속 키",
    "access.remember": "이 기기에 저장",
    "access.note": "키는 이 브라우저 안에만 저장되며 이 서버로만 전송돼요. 체크하지 않으면 이 탭을 닫을 때까지만, 체크하면 설정에서 지울 때까지 이 브라우저에 보관돼요.",
    "access.ok": "계속",
    "access.cancel": "취소",
    "access.setH": "접속 키",
    "access.setHelp": "이 브라우저가 이 서버의 접속 키를 보관하고 있어요. 함께 쓰는 기기라면 다 쓴 뒤 지우세요.",
    "access.forget": "이 기기의 접속 키 지우기",
    "access.dlFail": "내려받기를 시작하지 못했어요: {msg}",
  },
};
// into the page's dictionary: at once when web/i18n.js is already loaded, else when the document has loaded (before
// i18n.js and app.js run their own start, whose listeners come later); without i18n.js the page keeps its English texts
function accessI18nJoin() {
  if (typeof I18N !== "undefined") for (const l of Object.keys(ACCESS_I18N)) if (I18N[l]) Object.assign(I18N[l], ACCESS_I18N[l]);
}
if (typeof I18N !== "undefined") accessI18nJoin(); else document.addEventListener("DOMContentLoaded", accessI18nJoin);
;
// /static/access.js
// SPDX-License-Identifier: AGPL-3.0-only
// A server of this app with an access key (config server.token): the key travels in the Authorization header only, never
// in an address the page builds (an address ends up in the browser's history, copied links and proxy logs).
// - The key: asked in a small box after a 401 (accessAsk), kept in sessionStorage (this tab) or, with "Remember on this
//   device" ticked, in localStorage (app.js token() reads both); "Forget the access key" clears both.
// - Pictures: fetched with the header and shown through blob: addresses (accessPicUrl / accessPicLoad), opened when they
//   come near the view, released when no page shows them any more and when another project opens.
// - Live events: GET /api/events read through fetch() as a text/event-stream (an EventSource cannot send a header),
//   connected again after a break with a growing pause (accessEvents).
// - The .cbz download: POST …/download-ticket answers an address with a one-time ticket (60 s, that project only), opened
//   as a download, so a large file still streams to disk.
// Without a key (the default 127.0.0.1 server) pictures and the download keep their plain addresses. The hosted mode
// (web/cloud.js) has its own pictures, polling and download; nothing here runs there.
"use strict";
const ACCESS = { pics: new Map(), gen: 0, asking: null, ev: null, io: null, ioRoot: null, ioStrip: null, watchSoon: false, pruneT: 0 };
const accessOn = () => !inCloud() && !!token();

// ---------------------------------------------------------------- the key: asked, kept, forgotten
function accessKeep(key, remember) {
  for (const s of [sessionStorage, localStorage]) { try { s.removeItem(TOKEN_KEY); } catch (e) { /* storage blocked */ } }
  try { (remember ? localStorage : sessionStorage).setItem(TOKEN_KEY, key); } catch (e) { /* storage blocked */ }
  accessSetRow();
}
// the box after a 401: -> true when a key was given (the caller asks again), false when it was cancelled; calls that
// meet a 401 meanwhile wait for the same box
function accessAsk() {
  /* hosted */
  if (HOSTED_PAGE) return Promise.resolve(false);   // (web/app.js: the hosted service has no access key, whatever it answers)
  /* /hosted */
  if (inCloud()) return Promise.resolve(false);
  if (ACCESS.asking) return ACCESS.asking;
  const box = $("#access");
  if (!box) return Promise.resolve(false);
  ACCESS.asking = new Promise((done) => {
    let settled = false;
    const finish = (ok) => { if (settled) return; settled = true; OV.onClose.access = null; ACCESS.asking = null; done(ok); };
    const go = () => {
      const key = $("#ak-key").value.trim();
      if (!key) { $("#ak-key").focus(); return; }
      accessKeep(key, $("#ak-remember").checked);
      $("#ak-key").value = "";
      finish(true); ovClose("access");
      accessAgain();
    };
    $("#ak-key").value = ""; $("#ak-remember").checked = false;
    $("#ak-ok").onclick = go;
    $("#ak-key").onkeydown = (e) => { if (e.key === "Enter") { e.preventDefault(); go(); } };
    $("#ak-cancel").onclick = () => ovClose("access");
    OV.onClose.access = () => finish(false);   // ✕, Esc
    ovOpen("access", true);
    $("#ak-key").focus();
  });
  return ACCESS.asking;
}
// a new key: pictures that could not open and a waiting event stream try again at once
function accessAgain() {
  $$('img[data-awatch]').forEach((im) => { delete im.dataset.awatch; });
  accessPicsWatch();
  if (ACCESS.ev) ACCESS.ev.now();
}
/* oss: // unsaved edits on the page: asked once (the page's own words) before a reload that drops them; yes = no second question */
/* oss: // from the browser */
/* oss: function mgLeaveOk() { */
/* oss:   if (typeof MG === "undefined" || !MG.job || !kpLost()) return true; */
/* oss:   if (!confirm(kpLeaveWords())) return false; */
/* oss:   MG.dirty.clear(); kpDrop(MG.job.id); */
/* oss:   return true; */
/* oss: } */
function accessForget() {
  if (!mgLeaveOk()) return;
  for (const s of [sessionStorage, localStorage]) { try { s.removeItem(TOKEN_KEY); } catch (e) { /* storage blocked */ } }
  accessPicsDrop();
  location.reload();   // a clean page: it asks for the key again
}
// ⚙ Settings: the "forget" row, shown while this browser keeps a key of a local server
function accessSetRow() {
  const sec = $("#set-sec-access"); if (sec) sec.hidden = inCloud() || !token();
}

// ---------------------------------------------------------------- pictures: fetched with the header, shown from memory
// Until a picture has been fetched its <img> shows a blank picture whose address names the file (#apic=…, after the # of
// a data: address); it is fetched when it comes near the view and swapped in.
const ACCESS_BLANK = "data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7";
const accessBlankFor = (path) => ACCESS_BLANK + "#apic=" + encodeURIComponent(path);
const accessPicOfBlank = (src) => { const i = String(src || "").indexOf("#apic="); return src?.startsWith(ACCESS_BLANK) && i > 0 ? decodeURIComponent(src.slice(i + 6)) : ""; };
const accessHeaders = () => (token() ? { Authorization: "Bearer " + token() } : {});
function accessPicUrl(path) {
  const c = ACCESS.pics.get(path);
  if (c?.url) { c.used = Date.now(); return c.url; }
  return accessBlankFor(path);   // (accessPicsWatch fetches it when it comes into view)
}
// only the page's own pictures are fetched with the key: an address that markup names (#apic=, data-apic) and that is
// not a project file of this server is refused before any request. The path must stay the same once resolved on this
// origin, so no ../ or %2e%2e segment walks from a project file to another route.
const ACCESS_PIC_PATH = /^\/api\/projects\/[^/?#]+\/file\//;
function accessPicOk(path) {
  const s = String(path || "");
  if (!ACCESS_PIC_PATH.test(s)) return false;
  try { const u = new URL(s, location.origin); return u.origin === location.origin && u.pathname + u.search === s; } catch (e) { return false; }
}
function accessPicLoad(path) {
  if (!accessPicOk(path)) return Promise.reject(new Error("not a page picture"));
  const have = ACCESS.pics.get(path);
  if (have?.url) { have.used = Date.now(); return Promise.resolve(have.url); }
  if (have?.wait) return have.wait;
  const c = { wait: null, url: "", used: Date.now() }, gen = ACCESS.gen;
  ACCESS.pics.set(path, c);
  c.wait = (async () => {
    let r;
    try { r = await fetch(apiUrl(path), { headers: accessHeaders() }); } catch (err) { throw new Error(t("toast.netFail")); }
    if (!r.ok) throw new Error(String(r.status));
    const blob = await r.blob();
    if (ACCESS.gen !== gen || ACCESS.pics.get(path) !== c) throw new Error("stale");
    c.url = URL.createObjectURL(blob); c.wait = null; c.used = Date.now();
    const mark = accessBlankFor(path);
    $$("img").forEach((im) => { if (im.getAttribute("src") === mark) { im.dataset.apic = path; im.src = c.url; } });
    accessPicsPrune();
    return c.url;
  })();
  c.wait.catch(() => { if (ACCESS.pics.get(path) === c) ACCESS.pics.delete(path); });
  return c.wait;
}
// the blank pictures on the page: fetched when they come near the view (the reader's strip scrolls inside #mgr-stage)
function accessPicsWatch() {
  if (ACCESS.watchSoon || !accessOn()) return;
  ACCESS.watchSoon = true;
  queueMicrotask(() => {
    ACCESS.watchSoon = false;
    const seen = (ents, io) => ents.forEach((en) => { if (!en.isIntersecting) return; io.unobserve(en.target);
      const p = accessPicOfBlank(en.target.getAttribute("src")); if (p) accessPicLoad(p).catch(() => {}); });
    ACCESS.io ||= new IntersectionObserver(seen, { rootMargin: "600px" });
    const st = $("#mgr-stage");
    if (ACCESS.ioRoot !== st) { ACCESS.ioRoot = st; ACCESS.ioStrip = st ? new IntersectionObserver(seen, { root: st, rootMargin: "150% 0px" }) : null; }
    $$('img[src^="data:image/gif"]').forEach((im) => {
      const src = im.getAttribute("src");
      if (im.dataset.awatch === src || !accessPicOfBlank(src)) return;
      im.dataset.awatch = src;
      (st && ACCESS.ioStrip && st.contains(im) ? ACCESS.ioStrip : ACCESS.io).observe(im);
    });
    accessPicsPrune();
  });
}
// fetched pictures that no page shows any more leave memory (a few recent ones of the open project stay for turning back
// and forth); pictures of another project leave at once
function accessPicsPrune() {
  clearTimeout(ACCESS.pruneT);
  ACCESS.pruneT = setTimeout(() => {
    const shown = new Set($$("img").map((im) => im.getAttribute("src")));
    const here = typeof MG !== "undefined" && MG.job ? `/api/projects/${encodeURIComponent(MG.job.id)}/` : "\u0000";
    const idle = [...ACCESS.pics.entries()].filter(([, c]) => c.url && !shown.has(c.url)).sort((a, b) => b[1].used - a[1].used);
    idle.forEach(([p, c], i) => { if (i >= 6 || !p.startsWith(here)) { URL.revokeObjectURL(c.url); ACCESS.pics.delete(p); } });
  }, 1500);
}
// every fetched picture leaves memory (the key is forgotten)
function accessPicsDrop() {
  ACCESS.gen++;
  ACCESS.pics.forEach((c) => { if (c.url) URL.revokeObjectURL(c.url); });
  ACCESS.pics.clear();
}

// ---------------------------------------------------------------- live events: a text/event-stream read through fetch()
// on = {event name: (parsed data) => …}; onOpen() after each connection, onBreak() when one ends or fails. The pause
// before the next try grows from 1 s to 30 s while connections keep failing; -> {close(), now()}
function accessEvents(on, onOpen, onBreak) {
  const ctl = { stop: false, ac: null, timer: 0, wait: 1000 };
  const fire = (block) => {
    let name = "message", data = [];
    for (const line of block.split("\n")) {
      if (!line || line.startsWith(":")) continue;
      const i = line.indexOf(":"), k = i < 0 ? line : line.slice(0, i), v = i < 0 ? "" : line.slice(i + 1).replace(/^ /, "");
      if (k === "event") name = v; else if (k === "data") data.push(v);
    }
    if (!data.length || !on[name]) return;
    try { on[name](JSON.parse(data.join("\n"))); } catch (e) { /* a broken line */ }
  };
  const run = async () => {
    ctl.timer = 0;
    if (ctl.stop) return;
    ctl.ac = new AbortController();
    const t0 = Date.now();
    try {
      const r = await fetch(apiUrl("/api/events"), { headers: { Accept: "text/event-stream", ...accessHeaders() }, cache: "no-store", signal: ctl.ac.signal });
      if (!r.ok || !r.body) throw new Error(String(r.status));
      onOpen();
      const rd = r.body.getReader(), dec = new TextDecoder();
      let buf = "";
      for (;;) {
        const { value, done } = await rd.read();
        if (done) break;
        buf = (buf + dec.decode(value, { stream: true })).replace(/\r\n?/g, "\n");
        let i;
        while ((i = buf.indexOf("\n\n")) >= 0) { fire(buf.slice(0, i)); buf = buf.slice(i + 2); }
      }
    } catch (e) { /* the server went away, refused, or close() */ }
    if (ctl.stop) return;
    onBreak();
    if (Date.now() - t0 > 30000) ctl.wait = 1000;   // a connection that held a while: the next try comes soon again
    ctl.timer = setTimeout(run, ctl.wait);
    ctl.wait = Math.min(30000, ctl.wait * 2);
  };
  run();
  return {
    close() { ctl.stop = true; clearTimeout(ctl.timer); ctl.ac?.abort(); },
    now() { if (ctl.stop || !ctl.timer) return; clearTimeout(ctl.timer); ctl.timer = 0; ctl.wait = 1000; run(); },
  };
}

// ---------------------------------------------------------------- the .cbz download with a one-time ticket
async function accessDownload(id) {
  try {
    const r = await postJSON(`/api/projects/${encodeURIComponent(id)}/download-ticket`, {});
    const a = document.createElement("a");
    a.href = apiUrl(r.url); a.download = ""; a.hidden = true;
    document.body.appendChild(a); a.click(); a.remove();
  } catch (e) { if (!e.stale) toast(tLater(t, "access.dlFail", { msg: e.message }), true); }
}

document.addEventListener("DOMContentLoaded", () => {
  $("#ak-close")?.addEventListener("click", () => ovClose("access"));
  $("#set-access-forget")?.addEventListener("click", accessForget);
  accessSetRow();
  // a page link opened with the key: the ticket's address instead of the plain one
  $("#mg-download")?.addEventListener("click", (e) => {
    if (!accessOn() || typeof MG === "undefined" || !MG.job) return;
    e.preventDefault(); accessDownload(MG.job.id);
  });
  new MutationObserver(() => { if (accessOn()) accessPicsWatch(); }).observe(document.body, { childList: true, subtree: true });
  // a fetched picture released while it still showed: fetched again, without a reload
  document.addEventListener("error", (e) => {
    const im = e.target; if (!(im instanceof HTMLImageElement) || !accessOn()) return;
    const path = im.dataset.apic; if (!path || !im.src.startsWith("blob:")) return;
    if (ACCESS.retried?.[path] && Date.now() - ACCESS.retried[path] < 10000) return;   // not again and again
    ACCESS.retried = { ...(ACCESS.retried || {}), [path]: Date.now() };
    const c = ACCESS.pics.get(path); if (c?.url === im.src) ACCESS.pics.delete(path);
    im.src = accessBlankFor(path);
    accessPicLoad(path).catch(() => {});
  }, true);
});
;
// /static/exports_i18n.js
// SPDX-License-Identifier: AGPL-3.0-only
// The words of the Export box (web/exports.js: the script, its import, the cleaned pages, the layered PSDs) in English,
// Japanese and Korean: the same keys in all three. The six other languages are in the packs (web/i18n/<code>.js, table
// EXPORTS_I18N). They join the page's dictionary (web/i18n.js I18N) at once when i18n.js is already loaded, else when the
// document has loaded, so data-i18n attributes and t() find them like any other word. A file type (.csv, .xlsx …) is no
// word: it is written as it is, never looked up here.
"use strict";
const EXPORTS_I18N = {
  en: {
    "ex.open": "Export",
    "ex.openTitle": "The script, the cleaned pages and layered Photoshop files of this project",
    "ex.openOnline": "The script of this project for Excel or Word, and its pages without text",
    "ex.h2": "Export",
    "ex.script": "Script",
    "ex.scriptNote": "Every lettered line in one table: page, number, original, translation, font and size.",
    "ex.scriptOnline": "The file is a copy for you: what you change in it does not change the project.",
    "ex.txt": "Text (.txt)",
    "ex.scriptAs": "Script as {ext}",
    "ex.back": "Send translations back",
    "ex.backNote": "Choose a script exported here and edited elsewhere. Only the translation column is written, and only to lines that did not change since the export. Each page is lettered again and gets one undo step.",
    "ex.backPick": "Choose a script file",
    "ex.pages": "Pages",
    "ex.clean": "Cleaned pages (.zip)",
    "ex.cleanNote": "Each page with its text erased, and a mask that shows what was erased.",
    "ex.noText": "Pages without text (.zip)",
    "ex.noTextNote": "The pages with their text erased and no translation on them, as PNG pictures: for writing the text yourself in another program.",
    "ex.noTextLeft": "Not in the file, because there is no picture without text: page {pages}",
    "ex.pagesNote": "The lettered pages as PNG pictures: the same pages as the .cbz.",
    "ex.jpg": "Pages as JPG (.zip, smaller file)",
    "ex.jpgNote": "The same pages as JPG pictures. The file is much smaller, and you will hardly see a difference. Some websites only take JPG.",
    "ex.jpgAsPng": "Could not be made into JPG, so in the file as PNG: page {pages}",
    "ex.pdf": "Pages as one PDF (.pdf)",
    "ex.pdfNote": "The same lettered pages as one PDF file, lossless, opening right to left for a manga project.",
    "ex.psd": "Layered PSD",
    "ex.psdText": "Layered PSD with editable text",
    "ex.psdNote": "Photoshop files with their layers: the original, the cleaned page, one group per line and your drawings. In the version with editable text, each line set in a horizontal speech balloon also gets a text layer with its translation, hidden under the lettered picture; show that layer and hide the picture to change the words. Vertical lines, captions and sound effects outside a balloon, and lines kept as drawn, stay pictures.",
    "ex.all": "All pages",
    "ex.thisPage": "This page ({n})",
    "ex.pageNotDone": "This page is not lettered yet.",
    "ex.what.script": "the script ({ext})",
    "ex.what.clean": "the cleaned pages",
    "ex.what.pages": "the pages as pictures",
    "ex.what.jpg": "the pages as JPG",
    "ex.what.pdf": "the pages as one PDF",
    "ex.what.psd": "the layered PSD",
    "ex.what.psdPage": "the layered PSD of page {n}",
    "ex.what.psdText": "the layered PSD with editable text",
    "ex.what.psdTextPage": "the layered PSD with editable text of page {n}",
    "ex.working": "Making {what} for {name}. This can take a few minutes.",
    "ex.sending": "Sending the script for {name}.",
    "ex.canLeave": "You can close this box and keep reading: the file is saved when it is ready.",
    "ex.stop": "Stop",
    "ex.saved": "Saved: {file}",
    "ex.stopped": "Stopped: {what}",
    "ex.fail": "Could not make {what}.",
    "ex.said": "The server says: {msg}",
    "ex.err.not_ready": "No page of this project is lettered yet.",
    "ex.err.missing_library": "This export needs a part that is not installed on this computer.",
    "ex.err.too_many": "Too many pages for one file. Use This page to export the pages one at a time.",
    "ex.err.too_slow": "It took too long and was stopped. Export fewer pages at a time.",
    "ex.err.busy": "The server is busy with another page. Try again in a moment.",
    "ex.err.fileTooBig": "The file is too big for a script.",
    "ex.err.pageTooBig": "A page is too big for a layered file.",
    "ex.err.bad_script": "This file cannot be read as a script exported here.",
    "ex.err.bad_format": "Choose a .csv, .tsv, .xlsx, .docx or .txt file.",
    "ex.err.bad_line": "A line of a page cannot name a layer.",
    "ex.err.no_file": "This file is empty.",
    "ex.err.letterFail": "The lines were written, but lettering the pages failed. Continue the project to letter them.",
    "ex.backUnsaved": "Save or undo the changes on this project first.",
    "ex.backDone": "Lines written: {n} · Pages: {p}",
    "ex.backLettered": "The pages are lettered again.",
    "ex.backQueued": "The pages are lettered by the project's run that is going on.",
    "ex.backNone": "Nothing was written.",
    "ex.backSkipped": "Not written: {n}",
    "ex.backRow": "Page {page}, line {line}: {why}",
    "ex.backMore": "and {n} more",
    "ex.backIgnored": "Rows without text, left out: {n}",
    "ex.why.page": "no such page",
    "ex.why.balloon": "the page has no such line",
    "ex.why.original": "the original changed",
    "ex.why.kept": "kept as drawn",
    "ex.why.same": "the same as now",
    "ex.why.nocheck": "no check value",
    "ex.why.changed": "changed since the export",
    "ex.why.bar": "a second line without | in front",
    "ex.why.empty": "the translation is empty",
    "ex.why.twice": "in the script twice",
    "ex.why.long": "longer than {n} characters",
    "ex.why.waiting": "still waits for its translation",
    "ex.why.changedNow": "changed while it was written",
  },
  ja: {
    "ex.open": "書き出し",
    "ex.openTitle": "このプロジェクトの台本、文字を消したページ、レイヤー付きの Photoshop ファイル",
    "ex.openOnline": "このプロジェクトの台本（Excel・Word 用）と、文字なしのページ",
    "ex.h2": "書き出し",
    "ex.script": "台本",
    "ex.scriptNote": "写植したすべてのセリフを1つの表に：ページ、番号、原文、訳文、フォント、サイズ。",
    "ex.scriptOnline": "保存されるのは手元用のコピーです。ファイルを書き換えても、プロジェクトは変わりません。",
    "ex.txt": "テキスト（.txt）",
    "ex.scriptAs": "台本を {ext} で",
    "ex.back": "訳文を戻す",
    "ex.backNote": "ここで書き出し、ほかのソフトで直した台本を選んでください。書き込むのは訳文の列だけで、書き出しのあと変わっていないセリフだけです。各ページは写植し直され、ページごとに「元に戻す」の手順が1つ残ります。",
    "ex.backPick": "台本ファイルを選ぶ",
    "ex.pages": "ページ",
    "ex.clean": "文字を消したページ（.zip）",
    "ex.cleanNote": "文字を消した各ページと、消した場所を示すマスク。",
    "ex.noText": "文字なしのページ（.zip）",
    "ex.noTextNote": "文字を消し、訳文も入れていないページを PNG 画像で保存します。ほかのソフトで自分で文字を入れるときに使えます。",
    "ex.noTextLeft": "文字なしの画像がないため、入っていないページ：{pages}",
    "ex.pagesNote": "写植したページを PNG 画像で。.cbz と同じページです。",
    "ex.jpg": "ページを JPG で（.zip、小さいファイル）",
    "ex.jpgNote": "同じページを JPG 画像で保存します。ファイルがずっと小さくなり、違いはほとんど見えません。JPG しか受け付けないサイトもあります。",
    "ex.jpgAsPng": "JPG にできず、PNG のまま入れたページ：{pages}",
    "ex.pdf": "ページを1つの PDF で（.pdf）",
    "ex.pdfNote": "写植した同じページを1つの PDF ファイルで。無劣化で、マンガのプロジェクトでは右から左に開きます。",
    "ex.psd": "レイヤー付き PSD",
    "ex.psdText": "文字を編集できるレイヤー付き PSD",
    "ex.psdNote": "レイヤー付きの Photoshop ファイルです（原画、文字を消したページ、セリフごとのグループ、あなたの描き込み）。文字を編集できる版では、横書きの吹き出しに入ったセリフに、訳文入りのテキストレイヤーも写植画像の下に非表示で付きます。そのレイヤーを表示して画像を隠すと、文字を直せます。縦書きのセリフ、吹き出しの外のキャプションや効果音、原画のままにしたセリフは画像のままです。",
    "ex.all": "全ページ",
    "ex.thisPage": "このページ（{n}）",
    "ex.pageNotDone": "このページはまだ写植されていません。",
    "ex.what.script": "台本（{ext}）",
    "ex.what.clean": "文字を消したページ",
    "ex.what.pages": "画像のページ",
    "ex.what.jpg": "JPG のページ",
    "ex.what.pdf": "ページをまとめた PDF",
    "ex.what.psd": "レイヤー付き PSD",
    "ex.what.psdPage": "{n}ページのレイヤー付き PSD",
    "ex.what.psdText": "文字を編集できるレイヤー付き PSD",
    "ex.what.psdTextPage": "{n}ページの文字を編集できるレイヤー付き PSD",
    "ex.working": "{name} の{what}を作っています。数分かかることがあります。",
    "ex.sending": "{name} の台本を送っています。",
    "ex.canLeave": "この画面を閉じて読み続けられます。できあがると、ファイルが保存されます。",
    "ex.stop": "止める",
    "ex.saved": "保存しました：{file}",
    "ex.stopped": "止めました：{what}",
    "ex.fail": "{what}を作れませんでした。",
    "ex.said": "サーバーの説明：{msg}",
    "ex.err.not_ready": "このプロジェクトには、写植済みのページがまだありません。",
    "ex.err.missing_library": "この書き出しに必要な部品が、このパソコンに入っていません。",
    "ex.err.too_many": "1つのファイルにはページが多すぎます。「このページ」で1ページずつ書き出してください。",
    "ex.err.too_slow": "時間がかかりすぎたため止めました。少ないページずつ書き出してください。",
    "ex.err.busy": "サーバーがほかのページを処理中です。少し待ってから、もう一度試してください。",
    "ex.err.fileTooBig": "台本としては大きすぎるファイルです。",
    "ex.err.pageTooBig": "レイヤー付きファイルにするには大きすぎるページがあります。",
    "ex.err.bad_script": "ここで書き出した台本として読めないファイルです。",
    "ex.err.bad_format": ".csv、.tsv、.xlsx、.docx、.txt のファイルを選んでください。",
    "ex.err.bad_line": "レイヤーの名前にできないセリフがあります。",
    "ex.err.no_file": "このファイルは空です。",
    "ex.err.letterFail": "セリフは書き込みましたが、ページの写植に失敗しました。プロジェクトを続けると写植されます。",
    "ex.backUnsaved": "先にこのプロジェクトの変更を保存するか、取り消してください。",
    "ex.backDone": "書き込んだセリフ：{n} · ページ：{p}",
    "ex.backLettered": "ページを写植し直しました。",
    "ex.backQueued": "ページは、進行中のプロジェクトの処理で写植されます。",
    "ex.backNone": "何も書き込まれませんでした。",
    "ex.backSkipped": "書き込まなかったもの：{n}",
    "ex.backRow": "{page}ページ、セリフ {line}：{why}",
    "ex.backMore": "ほか {n} 件",
    "ex.backIgnored": "文字のない行（対象外）：{n}",
    "ex.why.page": "そのページがありません",
    "ex.why.balloon": "ページにそのセリフがありません",
    "ex.why.original": "原文が変わっています",
    "ex.why.kept": "原画のままです",
    "ex.why.same": "今と同じです",
    "ex.why.nocheck": "確認用の値がありません",
    "ex.why.changed": "書き出しのあとに変わっています",
    "ex.why.bar": "| のない2行目があります",
    "ex.why.empty": "訳文が空です",
    "ex.why.twice": "台本に2回あります",
    "ex.why.long": "{n}文字を超えています",
    "ex.why.waiting": "まだ翻訳を待っています",
    "ex.why.changedNow": "書き込み中に変わりました",
  },
  ko: {
    "ex.open": "내보내기",
    "ex.openTitle": "이 프로젝트의 대본, 글자를 지운 페이지, 레이어가 있는 포토샵 파일",
    "ex.openOnline": "이 프로젝트의 대본(Excel·Word용)과 글자 없는 페이지",
    "ex.h2": "내보내기",
    "ex.script": "대본",
    "ex.scriptNote": "식자된 모든 대사를 표 하나로: 페이지, 번호, 원문, 번역, 글꼴, 크기.",
    "ex.scriptOnline": "파일은 내가 보관하는 사본이에요. 파일을 고쳐도 프로젝트는 바뀌지 않아요.",
    "ex.txt": "텍스트 (.txt)",
    "ex.scriptAs": "{ext} 대본",
    "ex.back": "번역 되돌려 보내기",
    "ex.backNote": "여기서 내보낸 뒤 다른 곳에서 고친 대본을 고르세요. 번역 열만 반영하며, 내보낸 뒤 바뀌지 않은 대사에만 써요. 페이지마다 다시 식자되고, 실행 취소 단계가 하나씩 생겨요.",
    "ex.backPick": "대본 파일 고르기",
    "ex.pages": "페이지",
    "ex.clean": "글자를 지운 페이지 (.zip)",
    "ex.cleanNote": "글자를 지운 각 페이지와, 지운 곳을 보여 주는 마스크.",
    "ex.noText": "글자 없는 페이지 (.zip)",
    "ex.noTextNote": "글자를 지우고 번역도 넣지 않은 페이지를 PNG 이미지로 받아요. 다른 프로그램에서 직접 글자를 넣을 때 쓰세요.",
    "ex.noTextLeft": "글자 없는 이미지가 없어 넣지 못한 페이지: {pages}",
    "ex.pagesNote": "식자한 페이지를 PNG 이미지로. .cbz와 같은 페이지예요.",
    "ex.jpg": "페이지를 JPG로 (.zip, 더 작은 파일)",
    "ex.jpgNote": "같은 페이지를 JPG 이미지로 받아요. 파일이 훨씬 작아지고, 차이는 거의 보이지 않아요. JPG만 받는 사이트도 있어요.",
    "ex.jpgAsPng": "JPG로 만들지 못해 PNG로 넣은 페이지: {pages}",
    "ex.pdf": "페이지를 PDF 하나로 (.pdf)",
    "ex.pdfNote": "식자한 같은 페이지를 PDF 파일 하나로. 무손실이고, 만화 프로젝트에서는 오른쪽에서 왼쪽으로 열려요.",
    "ex.psd": "레이어 PSD",
    "ex.psdText": "글자를 고칠 수 있는 레이어 PSD",
    "ex.psdNote": "레이어가 있는 포토샵 파일: 원본, 글자를 지운 페이지, 대사마다 그룹 하나, 직접 그린 것. 글자를 고칠 수 있는 파일에서는 가로 말풍선에 들어간 대사에 번역을 담은 글자 레이어가 식자한 그림 아래에 숨은 채로 붙어요. 그 레이어를 표시하고 그림을 숨기면 글자를 고칠 수 있어요. 세로쓰기 대사, 말풍선 밖의 캡션과 효과음, 원본 유지 대사는 그림으로만 남아요.",
    "ex.all": "모든 페이지",
    "ex.thisPage": "이 페이지 ({n})",
    "ex.pageNotDone": "이 페이지는 아직 식자되지 않았어요.",
    "ex.what.script": "대본 ({ext})",
    "ex.what.clean": "글자를 지운 페이지",
    "ex.what.pages": "이미지 페이지",
    "ex.what.jpg": "JPG 페이지",
    "ex.what.pdf": "PDF 하나로 묶은 페이지",
    "ex.what.psd": "레이어 PSD",
    "ex.what.psdPage": "{n}페이지의 레이어 PSD",
    "ex.what.psdText": "글자를 고칠 수 있는 레이어 PSD",
    "ex.what.psdTextPage": "{n}페이지의 글자를 고칠 수 있는 레이어 PSD",
    "ex.working": "{name}: {what} 만드는 중이에요. 몇 분 걸릴 수 있어요.",
    "ex.sending": "{name}: 대본을 보내는 중이에요.",
    "ex.canLeave": "이 창을 닫고 계속 읽어도 돼요. 다 되면 파일이 저장돼요.",
    "ex.stop": "멈추기",
    "ex.saved": "저장했어요: {file}",
    "ex.stopped": "멈췄어요: {what}",
    "ex.fail": "만들지 못했어요: {what}",
    "ex.said": "서버의 설명: {msg}",
    "ex.err.not_ready": "이 프로젝트에는 아직 식자된 페이지가 없어요.",
    "ex.err.missing_library": "이 내보내기에 필요한 구성 요소가 이 컴퓨터에 설치되어 있지 않아요.",
    "ex.err.too_many": "파일 하나에 담기에는 페이지가 너무 많아요. ‘이 페이지’로 한 페이지씩 내보내세요.",
    "ex.err.too_slow": "너무 오래 걸려서 멈췄어요. 더 적은 페이지씩 내보내세요.",
    "ex.err.busy": "서버가 다른 페이지를 처리하고 있어요. 잠시 뒤 다시 해 보세요.",
    "ex.err.fileTooBig": "대본으로 쓰기에는 너무 큰 파일이에요.",
    "ex.err.pageTooBig": "레이어 파일로 만들기에는 너무 큰 페이지가 있어요.",
    "ex.err.bad_script": "여기서 내보낸 대본으로 읽을 수 없는 파일이에요.",
    "ex.err.bad_format": ".csv, .tsv, .xlsx, .docx, .txt 파일을 고르세요.",
    "ex.err.bad_line": "레이어 이름으로 쓸 수 없는 대사가 있어요.",
    "ex.err.no_file": "이 파일은 비어 있어요.",
    "ex.err.letterFail": "대사는 썼지만 페이지 식자에 실패했어요. 프로젝트를 이어서 하면 식자돼요.",
    "ex.backUnsaved": "먼저 이 프로젝트의 변경을 저장하거나 되돌리세요.",
    "ex.backDone": "쓴 대사: {n} · 페이지: {p}",
    "ex.backLettered": "페이지를 다시 식자했어요.",
    "ex.backQueued": "페이지는 진행 중인 프로젝트 작업에서 식자돼요.",
    "ex.backNone": "아무것도 쓰지 않았어요.",
    "ex.backSkipped": "쓰지 않은 것: {n}",
    "ex.backRow": "{page}페이지 {line}번 대사: {why}",
    "ex.backMore": "그 밖에 {n}개",
    "ex.backIgnored": "글자가 없는 줄 (빼고 읽음): {n}",
    "ex.why.page": "그런 페이지가 없어요",
    "ex.why.balloon": "페이지에 그런 대사가 없어요",
    "ex.why.original": "원문이 바뀌었어요",
    "ex.why.kept": "원본 유지 대사예요",
    "ex.why.same": "지금과 같아요",
    "ex.why.nocheck": "확인 값이 없어요",
    "ex.why.changed": "내보낸 뒤에 바뀌었어요",
    "ex.why.bar": "| 없이 이어진 둘째 줄이 있어요",
    "ex.why.empty": "번역이 비어 있어요",
    "ex.why.twice": "대본에 두 번 있어요",
    "ex.why.long": "{n}자보다 길어요",
    "ex.why.waiting": "아직 번역을 기다리고 있어요",
    "ex.why.changedNow": "쓰는 동안 바뀌었어요",
  },
};
// into the page's dictionary: at once when web/i18n.js is already loaded, else when the document has loaded (before
// i18n.js and app.js run their own start); without i18n.js the page keeps the box's English texts
function exportsI18nJoin() {
  if (typeof I18N !== "undefined") for (const l of Object.keys(EXPORTS_I18N)) if (I18N[l]) Object.assign(I18N[l], EXPORTS_I18N[l]);
}
if (typeof I18N !== "undefined") exportsI18nJoin(); else document.addEventListener("DOMContentLoaded", exportsI18nJoin);
;
// /static/exports.js
// SPDX-License-Identifier: AGPL-3.0-only
// 📤 Export: the project's pages as pictures (the .cbz's pages as a plain .zip, PNG or JPG), its script (five formats) and its way
// back in, the cleaned pages, and the layered Photoshop files (all pages or the open one, with or without editable text).
// The ⋯ menu's Export item (#ex-open, next to the .cbz)
// opens the #ex box; each button there asks GET /api/projects/<id>/download?what=… (docs/CONTRACT.md §5) and the
// browser saves what comes back. The words: web/exports_i18n.js (en / ja / ko) and the packs' EXPORTS_I18N.
//
/* hosted */
// The online service: the box has the script for Excel, Word or as plain text and the pages without text, both written in
// this tab (web/exports_cloud.js); a script is not sent back in there, and there are no Photoshop files. The pages as
// pictures, JPG and PDF are in the ⋯ menu itself.
/* /hosted */
// Shown only once a page of the project is lettered (as the .cbz). Each group shows only when the server
// lists its kind in GET /api/info `exports` (exKinds; a layered PSD the server does not build yet is no dead button), and
// the Export item only when one group does. With an access key the address is a
// one-time ticket (POST …/download-ticket, as web/access.js does for the .cbz): the key goes in a header, never in an
// address. Without a key the address carries link=1, so a busy server lets the export wait its turn rather than answer
// "busy" (a layered file of a long project can take minutes). The answer is read here, not by a link, so a refusal shows
// the page's own sentence for it (with the server's own words below), and a long build shows that it is working, can be
// stopped (the server stops the build once its client has gone) and can be left: the file is saved when it comes, and a
// toast says so if the box was closed meanwhile (an open box says it in its own status line).
"use strict";
const EX_FORMATS = ["csv", "tsv", "xlsx", "docx", "txt"];
const EX = { run: null, told: [] };   // run: the export under way, {ctrl, what} (one at a time); told: exTell's toasts
const exId = (j) => encodeURIComponent(j.id);
// the query of one export: what the server's download_kind reads (format; page = a page's name; text=1 = editable text)
function exQuery(kind, fmt, page) {
  if (kind === "script") return `what=script&format=${fmt}`;
  if (kind === "clean" || kind === "pages" || kind === "jpg" || kind === "pdf") return `what=${kind}`;
  return "what=psd" + (page ? `&page=${encodeURIComponent(page.name)}` : "") + (kind === "psdText" ? "&text=1" : "");
}
// what is being made, as a recipe (worded again in a new page language)
function exWhat(kind, fmt, n) {
  if (kind === "script") return () => t("ex.what.script", { ext: fmt.toUpperCase() });
  if (kind === "clean") return () => t("ex.what.clean");
  if (kind === "pages") return () => t("ex.what.pages");
  if (kind === "jpg") return () => t("ex.what.jpg");
  if (kind === "pdf") return () => t("ex.what.pdf");
  const k = kind === "psdText" ? "ex.what.psdText" : "ex.what.psd";
  return n ? () => t(k + "Page", { n }) : () => t(k);
}
// the server's file name (Content-Disposition: attachment; filename*=UTF-8''…), else one made from the project's id
function exFileName(cd, fallback) {
  const m = /filename\*=UTF-8''([^;]+)/i.exec(cd || "") || /filename="?([^";]+)"?/i.exec(cd || "");
  if (m) { try { return decodeURIComponent(m[1].trim()); } catch (e) { return m[1].trim(); } }
  return fallback;
}
// a refusal -> [the page's sentence, the server's own words below it or null], both recipes. The page's sentence comes
// from the refusal's code (CONTRACT §5); a fixed server sentence the page knows (i18n.js srvText) is shown in the page's
// language; any other is shown as it came, under "The server says:". A bare status (an "NNN: reason" text answer, a
// proxy's page) never shows its number.
function exRefusal(status, body, kind, what) {
  const code = body && typeof body === "object" && typeof body.code === "string" ? body.code : "";
  let raw = typeof body === "string" ? body : String(body?.error?.message || body?.error || "");
  raw = raw.replace(/^\s*\d{3}:\s*/, "").replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim().slice(0, 300);
  const bare = raw.replace(/^page \S+: /, ""), known = !!raw && srvText(bare) !== bare;   // one of the server's fixed sentences
  let key = ["not_ready", "missing_library", "too_many", "too_slow", "busy", "bad_format", "no_file", "bad_line"].includes(code) ? "ex.err." + code : "";
  if (code === "too_big" || (!code && status === 413)) key = kind === "import" ? "ex.err.fileTooBig" : "ex.err.pageTooBig";
  if (code === "bad_script") key = /^the lines were written/.test(raw) ? "ex.err.letterFail" : known ? "" : "ex.err.bad_script";
  if (!code && status === 503) key = "ex.err.busy";
  if (!key && known) return [() => srvText(raw), null];
  const main = key ? () => t(key) : () => t("ex.fail", { what: tWords(what) });
  return [main, raw && !(key && known) ? () => t("ex.said", { msg: srvText(raw) }) : null];
}
async function exBody(r) {
  const ct = r.headers.get("content-type") || "";
  try { return ct.includes("json") ? await r.json() : await r.text(); } catch (e) { return ""; }
}

// ---------------------------------------------------------------- the box's state line
function exSay(msg, detail, list) {
  tSay($("#ex-msg"), msg || "");
  tSay($("#ex-detail"), detail || "");
  $("#ex-detail").hidden = !detail;
  const ul = $("#ex-list"); ul.replaceChildren();
  for (const r of list || []) { const li = document.createElement("li"); tSay(li, r); ul.appendChild(li); }
  ul.hidden = !ul.children.length;
  // (the live region itself stays in the page, so what is written into it is read out)
  $("#ex-status").classList.toggle("ex-on", !!msg);
}
// the same news as a toast, but only when the box was closed meanwhile: an open box says it in its status line, and
// a toast (drawn above the boxes) would cover its lower buttons for seconds; such a toast still shown when the box is
// opened again goes, as its news is in the box (EX.told)
function exTell(m, err) {
  if (!$("#ex").hidden) return;
  const d = toast(m, err, err ? 9000 : undefined);
  if (d) EX.told.push(d);
}
function exBusy(on) {
  $("#ex-stop").hidden = !on;
  $("#ex").classList.toggle("ex-working", on);
  $("#ex-status").setAttribute("aria-busy", on ? "true" : "false");
  exRender();
}

// "Pages as JPG": the pages that are in the file as PNG after all (their names), as a recipe; none -> null
const jpgAsPng = (names) => (names.length ? () => t("ex.jpgAsPng", { pages: names.slice(0, 12).join(", ") + (names.length > 12 ? " …" : "") }) : null);

// ---------------------------------------------------------------- one download
async function exGet(kind, fmt, onePage) {
  /* hosted */
  if (inCloud()) return window.exportsCloud?.get(kind, fmt);
  /* /hosted */
  const j = MG.job;
  if (!j || inCloud() || EX.run || !exKinds().has(exKindOf(kind))) return;   // (a kind this server does not build: no button)
  const page = onePage ? mgCur() : null;
  if (onePage && !page?.done) return;
  const n = page ? MG.page + 1 : 0, what = exWhat(kind, fmt, n), name = mgName(j);
  const query = exQuery(kind, fmt, page);
  const base = `/api/projects/${exId(j)}/download`;
  const ctrl = new AbortController();
  EX.run = { ctrl, what };
  exSay(() => t("ex.working", { what: tWords(what), name }), () => t("ex.canLeave"));
  exBusy(true);
  // with a key: a one-time ticket bound to exactly this file (the key stays in the header of the ticket's request)
  const viaTicket = async () => fetch(apiUrl((await postJSON(`${base}-ticket?${query}`, {})).url), { signal: ctrl.signal });
  try {
    let r = accessOn() ? await viaTicket() : await fetch(apiUrl(`${base}?${query}&link=1`), { signal: ctrl.signal });
    if (r.status === 401 && !accessOn() && await accessAsk()) r = await viaTicket();   // the server asks for its key
    if (!r.ok) {
      const [m, d] = exRefusal(r.status, await exBody(r), kind, what);
      exSay(m, d); exTell(m, true);
      return;
    }
    const ext = kind === "script" ? fmt : kind === "pdf" ? "pdf" : kind === "clean" || kind === "pages" || kind === "jpg" || !page ? "zip" : "psd";
    const file = exFileName(r.headers.get("Content-Disposition"), `${j.id}-${["script", "clean", "pages", "jpg", "pdf"].includes(kind) ? kind : "psd"}.${ext}`);
    const blob = await r.blob();
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob); a.download = file; a.hidden = true;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 60000);
    const saved = () => t("ex.saved", { file });
    // (its signs are still being improved: the file has them as they are now, and none is made again by itself)
    const plain = kind !== "script" && kind !== "clean" && !!window.signsLater?.works(MG.job) && MG.job.id === j.id;
    const asPng = kind === "jpg" ? jpgAsPng((r.headers.get("X-Willtoon-Png") || "").split(",").filter(Boolean).map(decodeURIComponent)) : null;
    const more = plain || asPng ? () => [asPng?.(), plain ? t("prog.signs") : ""].filter(Boolean).join(" ") : null;
    exSay(saved, more); exTell(more ? () => `${saved()} ${more()}` : saved);
  } catch (e) {
    if (e?.name === "AbortError") { exSay(() => t("ex.stopped", { what: tWords(what) })); return; }
    // a refusal of the ticket (api() threw with the server's answer), else the network
    const [m, d] = e?.status ? exRefusal(e.status, e.body, kind, what) : [() => t("toast.netFail"), null];
    exSay(m, d); exTell(m, true);
  } finally {
    EX.run = null;
    exBusy(false);
  }
}

// ---------------------------------------------------------------- 📄 a script sent back in
// the server's reasons for a row it did not write (transapp/jobs.py script_rows / edit_many) -> the page's words; a
// reason not listed here is shown as it came
const EX_WHY = {
  "no such page": "page", "no such balloon": "balloon", "the original changed": "original", "kept as drawn": "kept",
  kept: "kept", same: "same", "no check value": "nocheck", "changed since the export": "changed",
  "a line without | in the translation": "bar", "the translation is empty": "empty",
  "the line is in the script twice": "twice", waiting: "waiting", page_waiting: "waiting", changed: "changedNow",
};
function exWhy(why) {
  const s = String(why ?? "");
  const long = /^longer than (\d+) characters$/.exec(s);
  if (long) return t("ex.why.long", { n: long[1] });
  return EX_WHY[s] ? t("ex.why." + EX_WHY[s]) : srvText(s);
}
const EX_ROWS = 8;   // skipped rows listed in the box; the rest counted
async function exImport(file) {
  const j = MG.job;
  if (!j || inCloud() || EX.run || !file || !exKinds().has("script")) return;
  const ext = (file.name.match(/\.([A-Za-z0-9]+)$/)?.[1] || "").toLowerCase();
  const what = () => t("ex.back");
  if (!EX_FORMATS.includes(ext)) { const m = () => t("ex.err.bad_format"); exSay(m); exTell(m, true); return; }
  // unsaved edits on the page would be drawn over by the lines that come back
  if (MG.dirty?.size) { const m = () => t("ex.backUnsaved"); exSay(m); exTell(m, true); return; }
  const name = mgName(j);
  EX.run = { ctrl: null, what };
  exSay(() => t("ex.sending", { name }));
  exBusy(true);
  $("#ex-stop").hidden = true;   // (a script is small: it is sent at once, nothing to stop)
  try {
    const fd = new FormData();
    fd.append("script", file, file.name);
    const a = await apiUpload(`/api/projects/${exId(j)}/script?format=${ext}`, fd);
    const lines = +a?.lines || 0, pages = (a?.pages || []).length, skipped = a?.skipped || [], ignored = a?.ignored || [];
    const lt = { done: "ex.backLettered", queued: "ex.backQueued" }[a?.lettering];
    const notes = [];
    if (lines && lt) notes.push(() => t(lt));
    if (skipped.length) notes.push(() => t("ex.backSkipped", { n: skipped.length }));
    if (ignored.length) notes.push(() => t("ex.backIgnored", { n: ignored.length }));
    const rows = skipped.slice(0, EX_ROWS).map((r) => () => t("ex.backRow", { page: r.page, line: r.line, why: exWhy(r.why) }));
    if (skipped.length > EX_ROWS) rows.push(() => t("ex.backMore", { n: skipped.length - EX_ROWS }));
    const msg = lines ? () => t("ex.backDone", { n: lines, p: pages }) : () => t("ex.backNone");
    exSay(msg, notes.length ? () => notes.map((f) => f()).join(" ") : null, rows);
    exTell(msg);
    if (lines && MG.job?.id === j.id) mgRefresh();
  } catch (e) {
    const [m, d] = e?.status ? exRefusal(e.status, e.body, "import", what) : [() => e?.message || t("toast.netFail"), null];
    exSay(m, d); exTell(m, true);
    if (e?.status === 400 && /^the lines were written/.test(String(e.body?.error || "")) && MG.job?.id === j.id) mgRefresh();
  } finally {
    EX.run = null;
    exBusy(false);
  }
}

// ---------------------------------------------------------------- what this server builds
// GET /api/info `exports`: the kinds of file …/download builds here (the server's DOWNLOAD_KINDS: cbz, pages, script,
// clean, psd and psd_text). A server without the field builds the script and the cleaned pages, never a PSD
const EX_KINDS_UNLISTED = ["script", "clean"];
function exKinds() {
  /* hosted */
  if (inCloud()) return new Set(window.exportsCloud?.kinds || []);
  /* /hosted */
  const k = typeof APP !== "undefined" ? APP.info?.exports : null;
  return new Set(Array.isArray(k) ? k : EX_KINDS_UNLISTED);
}
const exKindOf = (kind) => (kind === "psdText" ? "psd_text" : kind);   // a button's data-ex -> its kind

// ---------------------------------------------------------------- shown / greyed with the project (projects.js mgRenderHead)
function exRender() {
  const open = $("#ex-open"), box = $("#ex");
  if (!open || !box) return;
  // each part of the box needs one of its data-kind kinds, and one with data-at is only for the app on your own PC ("own")
  // or only for the online page; the Export item needs one shown group
  const kinds = exKinds(), placed = (el) => !el.dataset.at || (el.dataset.at === "own") !== inCloud();
  box.querySelectorAll("[data-kind]").forEach((el) => { el.hidden = !placed(el) || !el.dataset.kind.split(" ").some((k) => kinds.has(k)); });
  /* hosted */
  open.dataset.i18nTitle = inCloud() ? "ex.openOnline" : "ex.openTitle"; open.title = t(open.dataset.i18nTitle);
  /* /hosted */
  const groups = ["pages", "jpg", "pdf", "script", "clean", "psd", "psd_text"].some((k) => kinds.has(k));
  const j = typeof MG !== "undefined" ? MG.job : null;
  const show = groups && !!j && (j.pages || []).some((p) => p.done);
  open.hidden = !show;
  if (!show && !box.hidden && !EX.run) ovClose("ex");
  const cur = typeof mgCur === "function" ? mgCur() : null, here = !!cur?.done, busy = !!EX.run;
  box.querySelectorAll("button[data-ex]").forEach((b) => { b.disabled = busy || (b.dataset.scope === "page" && !here); });
  $("#ex-back-pick").disabled = busy;
  const n = j ? (MG.page || 0) + 1 : 1;
  box.querySelectorAll('button[data-scope="page"]').forEach((b) => { b.textContent = t("ex.thisPage", { n }); });
  // a script button shows its file type; a screen reader hears "Script as CSV" (the name holds the shown word)
  box.querySelectorAll('button[data-ex="script"]').forEach((b) => b.setAttribute("aria-label", t("ex.scriptAs", { ext: b.textContent.trim() })));
  $("#ex-page-note").hidden = here || !(kinds.has("psd") || kinds.has("psd_text"));
}
window.exRender = exRender;

document.addEventListener("DOMContentLoaded", () => {
  const box = $("#ex");
  if (!box) return;
  $("#ex-open").addEventListener("click", () => {
    if (typeof MG === "undefined" || !MG.job) return;
    window.rdMenuBtn?.().focus();   // closing the box gives the keyboard back to ⋯ or Download (the menu closes behind it)
    exRender();
    // news told by a toast while the box was closed, still on the screen: it stays in the box's status line, the toast goes
    const told = EX.told.filter((d) => d.isConnected);
    EX.told = [];
    for (const d of told) d.remove();
    if (!EX.run && !told.length) exSay("");
    ovOpen("ex");
  });
  $("#ex-close").addEventListener("click", () => ovClose("ex"));
  box.addEventListener("click", (e) => {
    const b = e.target.closest("button[data-ex]");
    if (!b || b.disabled) return;
    exGet(b.dataset.ex, b.dataset.fmt || "", b.dataset.scope === "page");
  });
  $("#ex-stop").addEventListener("click", () => EX.run?.ctrl?.abort());
  $("#ex-back-pick").addEventListener("click", () => $("#ex-back-file").click());
  $("#ex-back-file").addEventListener("change", (e) => {
    const f = e.target.files?.[0];
    e.target.value = "";   // the same file can be sent again
    exImport(f);
  });
});
