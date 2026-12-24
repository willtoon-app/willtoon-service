// SPDX-License-Identifier: AGPL-3.0-only
// The words of "who translates" on the hosted service (web/who_cloud.js): the consent step that lets the
// person's own AI agent work on a project, the price line of a who change, and what the page says when a task would
// ask this app's translator for a page that is not this app's. English here; the other fourteen languages come with
// the wording step. They join the page's dictionary (web/i18n.js I18N) like web/who_i18n.js.
// Wording rules (deploy/PRIVACY_DESIGN.md §7b): Willtoon translates comics, it never makes them; "project", never "chapter".
"use strict";
const WHOC_I18N = {
  en: {
    // the consent step (a project's pages are given to the person's AI agent)
    "whoc.h2": "Let your AI agent work on this project",
    "whoc.say": "{name} will read this project's text and the pictures of the pages it translates, and write their translations and lettering.",
    "whoc.sayAll": "{name} can already read every project's text; it will also see the pictures of the pages it translates here.",
    "whoc.pick": "Which connection address does your agent use?",
    "whoc.picsNow": "sees pictures: {level}",
    "whoc.pics.all": "every page",
    "whoc.pics.agent_pages": "only the pages it translates",
    "whoc.pics.off": "none yet",
    "whoc.keep": "Your pages stay sealed: your agent reads them through this open tab only. Keep this tab open while it works.",
    "whoc.none": "You have no connection address for an AI agent yet. Make one first, add it in your agent app, then choose My AI agent again.",
    "whoc.paused": "Your agent connections are paused. Resume them in the My AI Agent box first.",
    "whoc.openBox": "Open My AI Agent",
    "whoc.allow": "Allow and continue",
    "whoc.cancel": "Cancel",
    "whoc.cancelled": "Nothing was changed.",
    // the 🤖 box's list of addresses
    "whoc.nProjects": "{n} projects",
    "whoc.nProjects.one": "{n} project",
    "whoc.picsTag": "sees the pages it translates",
    "whoc.picsStop": "Stop showing it these pages",
    // the price of a who change (the page grid)
    "whoc.price": "Uses {n} more pages of your account",
    "whoc.price.one": "Uses {n} more page of your account",
    // this app's translator on a page that is not this app's
    "whoc.toApp": "Page {page} is not this app's to translate. Give it to this app and translate it now?",
    "whoc.toAppPrice": "Page {page} is not this app's to translate. Give it to this app and translate it now? This uses {n} more of your pages.",
    "whoc.notApps": "This app does not translate on a page that you or your AI agent translate. Type the line yourself, or change who translates the page.",
    "whoc.boxNeedsLine": "On a page your AI agent or you translate, a new text box needs its translation typed in.",
    // the open project while it waits for the agent
    "whoc.tabOpen": "Keep this tab open while your agent works.",
    "whoc.noAddress": "None of your connection addresses includes this project, so your agent cannot reach it.",
    "whoc.picsOff": "Pictures are off for your agent: it works from the text only.",
  },
  ja: {
    "whoc.h2": "AIエージェントにこのプロジェクトを任せる",
    "whoc.say": "{name} がこのプロジェクトの文字を読み、翻訳するページの画像を見て、翻訳と写植を書き込みます。",
    "whoc.sayAll": "{name} はすでにすべてのプロジェクトの文字を読めます。ここで翻訳するページの画像も見られるようになります。",
    "whoc.pick": "AIエージェントはどの接続アドレスを使っていますか？",
    "whoc.picsNow": "画像の表示：{level}",
    "whoc.pics.all": "すべてのページ",
    "whoc.pics.agent_pages": "翻訳するページだけ",
    "whoc.pics.off": "まだなし",
    "whoc.keep": "ページは暗号化されたままです。エージェントは、開いているこのタブを通してだけページを読み取ります。作業中はこのタブを開いたままにしてください。",
    "whoc.none": "AIエージェント用の接続アドレスがまだありません。先に作成してエージェントアプリに追加し、もう一度「自分のAIエージェント」を選んでください。",
    "whoc.paused": "エージェントの接続は一時停止中です。先に「自分のAIエージェント」画面で再開してください。",
    "whoc.openBox": "自分のAIエージェントを開く",
    "whoc.allow": "許可して続ける",
    "whoc.cancel": "キャンセル",
    "whoc.cancelled": "何も変更していません。",
    "whoc.nProjects": "{n} 件のプロジェクト",
    "whoc.nProjects.one": "{n} 件のプロジェクト",
    "whoc.picsTag": "翻訳するページを見られます",
    "whoc.picsStop": "これらのページを見せるのをやめる",
    "whoc.price": "アカウントのページをさらに {n} ページ使います",
    "whoc.price.one": "アカウントのページをさらに {n} ページ使います",
    "whoc.toApp": "{page} ページはこのアプリの翻訳対象ではありません。このアプリに任せて、いま翻訳しますか？",
    "whoc.toAppPrice": "{page} ページはこのアプリの翻訳対象ではありません。このアプリに任せて、いま翻訳しますか？アカウントのページをさらに {n} ページ使います。",
    "whoc.notApps": "このアプリは、自分またはAIエージェントが翻訳するページでは翻訳しません。セリフを自分で入力するか、ページの翻訳担当を変更してください。",
    "whoc.boxNeedsLine": "AIエージェントまたは自分が翻訳するページでは、新しいテキスト枠に翻訳を入力する必要があります。",
    "whoc.tabOpen": "エージェントの作業中は、このタブを開いたままにしてください。",
    "whoc.noAddress": "どの接続アドレスにもこのプロジェクトが含まれていないため、エージェントはアクセスできません。",
    "whoc.picsOff": "エージェントへの画像表示はオフになっています。文字だけで作業します。",
  },
  ko: {
    "whoc.h2": "AI 에이전트에게 이 프로젝트 맡기기",
    "whoc.say": "{name}이(가) 이 프로젝트의 글자와 번역할 페이지의 그림을 읽고, 번역과 식자를 작성해요.",
    "whoc.sayAll": "{name}은(는) 이미 모든 프로젝트의 글자를 읽을 수 있으며, 여기서 번역할 페이지의 그림도 볼 수 있게 돼요.",
    "whoc.pick": "내 에이전트는 어떤 연결 주소를 쓰나요?",
    "whoc.picsNow": "그림 보기: {level}",
    "whoc.pics.all": "모든 페이지",
    "whoc.pics.agent_pages": "번역할 페이지만",
    "whoc.pics.off": "아직 없음",
    "whoc.keep": "페이지는 봉인된 채로 있어요. 에이전트는 열려 있는 이 탭을 통해서만 페이지를 읽어요. 작업하는 동안 이 탭을 열어 두세요.",
    "whoc.none": "AI 에이전트용 연결 주소가 아직 없어요. 먼저 만들어 에이전트 앱에 추가한 다음, 다시 “내 AI 에이전트”를 고르세요.",
    "whoc.paused": "에이전트 연결이 일시 중지됐어요. 먼저 “내 AI 에이전트” 창에서 다시 시작하세요.",
    "whoc.openBox": "내 AI 에이전트 열기",
    "whoc.allow": "허용하고 계속",
    "whoc.cancel": "취소",
    "whoc.cancelled": "바뀐 것이 없어요.",
    "whoc.nProjects": "프로젝트 {n}개",
    "whoc.nProjects.one": "프로젝트 {n}개",
    "whoc.picsTag": "번역하는 페이지를 볼 수 있음",
    "whoc.picsStop": "이 페이지 보여 주기 중지",
    "whoc.price": "계정의 페이지를 {n}개 더 써요",
    "whoc.price.one": "계정의 페이지를 {n}개 더 써요",
    "whoc.toApp": "{page} 페이지는 이 앱이 번역하는 페이지가 아니에요. 이 앱에 맡겨서 지금 번역할까요?",
    "whoc.toAppPrice": "{page} 페이지는 이 앱이 번역하는 페이지가 아니에요. 이 앱에 맡겨서 지금 번역할까요? 계정의 페이지를 {n}개 더 써요.",
    "whoc.notApps": "직접 또는 AI 에이전트가 번역하는 페이지에서는 이 앱이 번역하지 않아요. 대사를 직접 입력하거나 페이지의 번역 담당을 바꾸세요.",
    "whoc.boxNeedsLine": "AI 에이전트나 내가 번역하는 페이지에서는 새 텍스트 상자에 번역을 입력해야 해요.",
    "whoc.tabOpen": "에이전트가 작업하는 동안 이 탭을 열어 두세요.",
    "whoc.noAddress": "어떤 연결 주소에도 이 프로젝트가 들어 있지 않아서 에이전트가 접근할 수 없어요.",
    "whoc.picsOff": "에이전트의 그림 보기가 꺼져 있어요. 글자만으로 작업해요.",
  },
};
function whocI18nJoin() {
  if (typeof I18N !== "undefined") for (const l of Object.keys(WHOC_I18N)) if (I18N[l]) Object.assign(I18N[l], WHOC_I18N[l]);
}
if (typeof I18N !== "undefined") whocI18nJoin(); else document.addEventListener("DOMContentLoaded", whocI18nJoin);
