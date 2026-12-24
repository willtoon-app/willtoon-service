// SPDX-License-Identifier: AGPL-3.0-only
// The opening alert's words, all in one file (src/waitlist.js; deploy/tools/waitlist_opening.mjs): the confirmation
// mail, the opening mail, and the two small pages its links open (confirm, remove the address). English, Korean and
// Japanese only: the pop-up's words exist in these three (web/cloud.js SOON_WL_WORDS), so a sign-up from any other page
// language gets the English mail. Plain HTML, no image, no tracking, no remote style; every value that is not ours is
// escaped. Times are Korean time (the service's own), written out with their zone.
// Korean rules for the opening mail (an advertisement: 정보통신망법 §50): the subject starts with "(광고)", the body names
// the sender and how to refuse at once (the remove link); the operator's seller lines (name, address, phone) come from
// the sender script's settings, never from this file.

export const WL_LANGS = ["en", "ko", "ja"];
export const wlLang = (l) => (WL_LANGS.includes(l) ? l : "en");

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

/** A moment (ms) as Korean time in the mail's language: "18 December 2026, 21:40 (KST)" / "2026년 12월 18일 21:40 (한국 시간)" /
 *  "2026年12月18日 21:40（韓国時間）" */
export function kstTime(ms, lang) {
  const d = new Date(Number(ms) + 9 * 3600000);
  const y = d.getUTCFullYear(), mo = d.getUTCMonth() + 1, day = d.getUTCDate();
  const hm = `${String(d.getUTCHours()).padStart(2, "0")}:${String(d.getUTCMinutes()).padStart(2, "0")}`;
  if (lang === "ko") return `${y}년 ${mo}월 ${day}일 ${hm} (한국 시간)`;
  if (lang === "ja") return `${y}年${mo}月${day}日 ${hm}（韓国時間）`;
  return `${day} ${MONTHS[mo - 1]} ${y}, ${hm} (KST)`;
}

// ---------------------------------------------------------------- the confirmation mail
// {site} = the page's host (willtoon.com), {contact} = CONTACT_TO, {time} = kstTime of the sign-up; [link]…[/link] =
// the remove link
const CONFIRM = {
  en: {
    subject: "Confirm your Willtoon opening alert",
    intro: "Just confirm below to get one email when Willtoon opens.",
    button: "Confirm",
    facts: ["Sender: Willtoon ({contact})", "Signed up: {time}", "Status: waiting for your confirmation"],
    until: "We won't send anything else until you confirm. Unconfirmed addresses are deleted after 7 days.",
    after: "Once we send the opening email, we'll delete your address (within 30 days at the latest). You can opt out anytime: [link]remove my address[/link].",
    why: "You're receiving this because this address was entered in the “Opening soon” popup at {site}. If that wasn't you, just ignore this email.",
  },
  ko: {
    subject: "[Willtoon] 오픈 알림 신청을 확인해 주세요",
    intro: "Willtoon이 오픈할 때 안내 메일을 한 번 받으시려면 아래 버튼을 눌러 확인해 주세요.",
    button: "신청 확인하기",
    facts: ["보낸 곳: Willtoon ({contact})", "신청(수신 동의) 일시: {time}", "처리 결과: 확인 대기 중 (위 버튼을 누르면 완료)"],
    until: "확인하시기 전에는 다른 메일을 보내지 않아요. 7일 안에 확인되지 않은 주소는 삭제돼요.",
    after: "오픈 안내 메일(광고성 정보)을 보낸 뒤 주소는 늦어도 30일 안에 삭제해요. 원치 않으시면 언제든 [link]신청 취소하기[/link]를 눌러 주세요.",
    why: "{site}의 ‘곧 오픈’ 팝업에 이 주소가 입력되어 보내 드렸어요. 직접 신청하지 않으셨다면 이 메일은 무시하셔도 괜찮아요.",
  },
  ja: {
    subject: "【Willtoon】オープン通知の登録をご確認ください",
    intro: "Willtoonのオープン時にお知らせを1通受け取るには、下のボタンを押して登録を確認してください。",
    button: "確認する",
    facts: ["送信元：Willtoon（{contact}）", "登録日時：{time}", "状況：確認待ち（上のボタンで登録完了）"],
    until: "確認が完了するまで、これ以上メールはお送りしません。7日以内に確認されないアドレスは削除します。",
    after: "オープンのお知らせをお送りしたあと、アドレスは遅くとも30日以内に削除します。登録はいつでも[link]解除[/link]できます。",
    why: "{site} の「まもなくオープン」ポップアップにこのアドレスが入力されたためお送りしています。お心当たりがない場合は、そのまま無視してください。",
  },
};

// ---------------------------------------------------------------- the opening mail (sent once, at the opening: deploy/tools/waitlist_opening.mjs)
// {signed} = kstTime of the sign-up; [link]…[/link] = the remove link
const OPENING = {
  en: {
    subject: "Willtoon is open",
    intro: "Willtoon is now open. Head to {site} to sign up and start your first project.",
    button: "Open Willtoon",
    why: "You signed up for this one-time alert in the “Opening soon” popup ({signed}). Your address will now be deleted (within 30 days at the latest), or you can [link]remove it right away[/link].",
    sender: "Sender: Willtoon · {contact}",
  },
  ko: {
    subject: "(광고) Willtoon이 오픈했어요",
    intro: "기다려 주셔서 감사해요. Willtoon이 오픈했어요. {site}에서 가입하고 첫 프로젝트를 시작해 보세요.",
    button: "Willtoon 열기",
    why: "‘곧 오픈’ 팝업에서 신청하신({signed}) 오픈 안내 메일(광고성 정보)이에요. 이제 이메일 주소는 늦어도 30일 안에 삭제돼요. 바로 삭제하시려면 [link]수신거부[/link]를 눌러 주세요.",
    sender: "보낸 곳: Willtoon · {contact}",
  },
  ja: {
    subject: "Willtoonがオープンしました",
    intro: "お待たせしました。Willtoonがオープンしました。{site} から登録して、最初のプロジェクトを始めてみてください。",
    button: "Willtoonを開く",
    why: "「まもなくオープン」ポップアップでご登録いただいた（{signed}）1回限りのお知らせです。ご登録のアドレスは遅くとも30日以内に削除します。今すぐ削除したい場合は[link]配信停止[/link]からお手続きください。",
    sender: "送信元：Willtoon・{contact}",
  },
};

// ---------------------------------------------------------------- the pages the mail's links open (src/waitlist.js)
// ask = before the button is pressed (a link opened by a mail scanner does nothing); the others = after it; open /
// opened = the confirmation link's page after the opening (src/waitlist.js linkPage) and after its button; unknown =
// the confirmation link's page while "opening soon" for a row that is gone (removed, or not confirmed within 7 days:
// every link of a row works until the row goes; after the opening a confirmation link gets open / opened instead)
export const PAGE_WORDS = {
  en: {
    back: "Back to Willtoon",
    confirm: { title: "Confirm your opening alert", text: "Press Confirm below to get one email when Willtoon opens.", button: "Confirm" },
    confirmed: { title: "Confirmed", text: "Thanks. We'll send you one email when Willtoon opens, then delete your address." },
    already: { title: "Already confirmed", text: "This address is already confirmed. We'll send you one email when Willtoon opens." },
    unknown: { title: "This link is no longer valid", text: "The address may have been removed, or it wasn't confirmed within 7 days. You can sign up again in the “Opening soon” popup at {site}." },
    remove: { title: "Remove your address", text: "Press the button below to remove your address from the opening alert list right away.", button: "Remove my address" },
    removed: { title: "Address removed", text: "Your address isn't on the list, and we won't email you." },
    open: { title: "Willtoon is open now", text: "The opening alert has ended: you can use Willtoon at {site} now. Press the button below to remove your address from the opening alert list right away.", button: "Remove my address" },
    opened: { title: "Willtoon is open now", text: "Your address isn't on the list, and we won't email you. You can use Willtoon at {site} now." },
    error: { title: "Please try again later", text: "We couldn't reach the waitlist right now. Please open this link again in a few minutes." },
  },
  ko: {
    back: "Willtoon으로 돌아가기",
    confirm: { title: "오픈 알림 신청 확인", text: "아래 버튼을 누르시면 Willtoon이 오픈할 때 안내 메일을 한 번 보내 드려요.", button: "신청 확인하기" },
    confirmed: { title: "신청이 완료됐어요", text: "신청해 주셔서 감사해요. Willtoon이 오픈할 때 한 번 알려 드리고, 그 뒤 주소는 삭제할게요." },
    already: { title: "이미 확인된 주소예요", text: "Willtoon이 오픈할 때 한 번 알려 드릴게요." },
    unknown: { title: "유효하지 않은 링크예요", text: "이미 삭제된 주소이거나 7일 안에 확인되지 않은 주소일 수 있어요. {site}의 ‘곧 오픈’ 팝업에서 다시 신청하실 수 있어요." },
    remove: { title: "신청 취소", text: "아래 버튼을 누르시면 오픈 알림 명단에서 주소를 바로 삭제해 드려요.", button: "주소 삭제하기" },
    removed: { title: "주소를 삭제했어요", text: "이 주소는 명단에 없으며, 앞으로 메일을 보내지 않아요." },
    open: { title: "Willtoon이 오픈했어요", text: "오픈 알림은 종료됐어요. 이제 {site}에서 Willtoon을 이용하실 수 있어요. 아래 버튼을 누르시면 오픈 알림 명단에서 주소를 바로 삭제해 드려요.", button: "주소 삭제하기" },
    opened: { title: "Willtoon이 오픈했어요", text: "이 주소는 명단에 없으며, 앞으로 메일을 보내지 않아요. 이제 {site}에서 Willtoon을 이용하실 수 있어요." },
    error: { title: "잠시 후 다시 시도해 주세요", text: "지금은 알림 명단에 연결할 수 없어요. 몇 분 뒤에 이 링크를 다시 열어 주세요." },
  },
  ja: {
    back: "Willtoonに戻る",
    confirm: { title: "オープン通知の登録確認", text: "下のボタンを押すと、Willtoonのオープン時にお知らせを1通お送りします。", button: "確認する" },
    confirmed: { title: "登録が完了しました", text: "ご登録ありがとうございます。Willtoonのオープン時に一度だけお知らせし、その後アドレスは削除します。" },
    already: { title: "このアドレスは確認済みです", text: "Willtoonのオープン時に一度だけお知らせをお送りします。" },
    unknown: { title: "このリンクは無効です", text: "すでにアドレスが削除されたか、7日以内に確認されなかった可能性があります。{site} の「まもなくオープン」ポップアップから再度ご登録いただけます。" },
    remove: { title: "登録の解除", text: "下のボタンを押すと、オープン通知のリストからアドレスをすぐに削除します。", button: "アドレスを削除" },
    removed: { title: "アドレスを削除しました", text: "このアドレスはリストに登録されていません。今後メールはお送りしません。" },
    open: { title: "Willtoonがオープンしました", text: "オープン通知は終了しました。Willtoonは {site} でご利用いただけます。下のボタンを押すと、オープン通知のリストからアドレスをすぐに削除します。", button: "アドレスを削除" },
    opened: { title: "Willtoonがオープンしました", text: "このアドレスはリストに登録されていません。今後メールはお送りしません。Willtoonは {site} でご利用いただけます。" },
    error: { title: "しばらくしてからもう一度お試しください", text: "現在リストに接続できません。数分後にもう一度このリンクを開いてください。" },
  },
};

const fill = (s, v) => String(s).replace(/\{(\w+)\}/g, (m, k) => (k in v ? String(v[k]) : m));
const BTN = "display:inline-block;padding:12px 26px;background:#c2381f;color:#ffffff;border-radius:10px;font-weight:700;text-decoration:none;font-size:16px";
const FACTS = "background:#f6f4f0;border-radius:8px;padding:10px 12px;font-size:14px;line-height:1.6;color:#333333";
const A = 'style="color:#c2381f"';
const RULE = "border:0;border-top:1px solid #d8d4cc;margin:28px 0";
/** The plain-text part's line for a rule block (no word: it reads the same in every language). */
export const RULE_TEXT = "--------------------";

/** One mail's HTML: paragraphs (escaped, [link]…[/link] made the given link), its button, its fact lines, a rule
 *  ({rule: true}: a line between two parts). A block's own `lang` (a part in another language than the mail's, whose
 *  root holds `lang`) marks its paragraph; a block without one is written as it always was. */
export function mailHtml(lang, blocks) {
  const keep = lang === "ko" ? ";word-break:keep-all" : "";
  const out = [];
  for (const b of blocks) {
    const la = b.lang ? ` lang="${esc(b.lang)}"` : "";
    if (b.rule) out.push(`<hr style="${RULE}">`);
    else if (b.button) out.push(`<p${la} style="margin:20px 0"><a href="${esc(b.url)}" style="${BTN}">${esc(b.button)}</a></p>`);
    else if (b.facts) out.push(`<p${la} style="${FACTS}">${b.facts.map(esc).join("<br>")}</p>`);
    else {
      const t = esc(b.text).replace(/\[link\]([\s\S]*?)\[\/link\]/, (m, w) => `<a href="${esc(b.url || "")}" ${A}>${w}</a>`);
      out.push(`<p${la}${b.small ? ' style="color:#555555;font-size:13px"' : ""}>${t}</p>`);
    }
  }
  return `<!doctype html><html lang="${lang}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"></head>`
    + `<body style="margin:0;padding:16px;background:#ffffff;color:#1d1b19;font-family:system-ui,-apple-system,'Segoe UI',sans-serif;font-size:15px;line-height:1.6">`
    + `<div style="max-width:600px${keep}">${out.join("\n")}</div></body></html>`;
}
/** The same mail as plain text: [link]w[/link] -> "w: <url>", the button -> "<label>: <url>" (French: a no-break space
 *  before the colon, as its words write it; by the block's own `lang` when it has one), a rule -> RULE_TEXT. */
export function mailText(blocks, lang = "") {
  return blocks.map((b) => {
    const sep = (b.lang || lang) === "fr" ? "\u00a0: " : ": ";
    return b.rule ? RULE_TEXT : b.button ? `${b.button}${sep}${b.url}` : b.facts ? b.facts.join("\n")
      : b.text.replace(/\[link\]([\s\S]*?)\[\/link\]/, (m, w) => `${w}${sep}${b.url || ""}`);
  }).join("\n\n") + "\n";
}

/**
 * The confirmation mail. o = {lang, site (host), contact (address), at (ms of the sign-up), confirmUrl, removeUrl}
 * -> {subject, html, text}
 */
export function confirmMail(o) {
  const lang = wlLang(o.lang), w = CONFIRM[lang];
  const v = { site: o.site, contact: o.contact, time: kstTime(o.at, lang) };
  const blocks = [
    { text: fill(w.intro, v) },
    { button: w.button, url: o.confirmUrl },
    { facts: w.facts.map((f) => fill(f, v)) },
    { text: fill(w.until, v) },
    { text: fill(w.after, v), url: o.removeUrl },
    { text: fill(w.why, v) },
    { text: `Willtoon · ${o.site} · ${o.contact}`, small: true },
  ];
  return { subject: w.subject, html: mailHtml(lang, blocks), text: mailText(blocks, lang) };
}

/**
 * The opening mail. o = {lang, site (host), siteUrl, contact, signed (ms of the sign-up), removeUrl, seller: [lines] (the
 * operator's seller lines, from the sender script's settings; may be empty)} -> {subject, html, text}
 */
export function openingMail(o) {
  const lang = wlLang(o.lang), w = OPENING[lang];
  const v = { site: o.site, contact: o.contact, signed: kstTime(o.signed, lang) };
  const blocks = [
    { text: fill(w.intro, v) },
    { button: w.button, url: o.siteUrl },
    { text: fill(w.why, v), url: o.removeUrl },
    { facts: [fill(w.sender, v), ...(Array.isArray(o.seller) ? o.seller.filter((s) => typeof s === "string" && s.trim()).map((s) => s.trim()) : [])] },
  ];
  return { subject: w.subject, html: mailHtml(lang, blocks), text: mailText(blocks, lang) };
}
