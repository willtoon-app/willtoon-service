// SPDX-License-Identifier: AGPL-3.0-only
// The deletion notice's words (src/notice.js; the English text first, the other fourteen languages written from it
// and checked; used as they are, with only no-break spaces
// added: a number and its day unit, French's space before ; : ! ?). One mail per project, 3 days before its deletion: no
// project name, no title, no id, no page (the service cannot read them: the mail says so), only the site's address.
// Two languages: an account whose page language is not English gets its own language on top and English below (it may
// have picked a page language it does not read; the English part makes sure the mail is still understood): its block
// (hello, p1, p2, the button to the page in its language, p3), a rule, the English block (marked lang="en"; its button
// opens the English page), then "———", its footer and the English footer; the subject "<its subject> / <English
// subject>" (noticeSubject). An English account gets the English mail alone, as it always did.
// The mail's look is the opening alert's (src/waitlist_mail.js mailHtml / mailText): plain HTML, no image, no tracking,
// no remote style; the plain-text part carries the same words in the same order.
import { mailHtml, mailText } from "./waitlist_mail.js";

export const NOTICE_LANGS = ["en", "ko", "ja", "de", "es", "fr", "id", "it", "pl", "pt", "ru", "uk", "vi", "zh-hans", "zh-hant"];
/** The account's page language (the sign-in service's user_metadata.lang, set by the page: web/cloud.js) -> a language of
 *  the mail; anything else (none, an old value, a typo) -> English. */
export const noticeLang = (l) => {
  const c = typeof l === "string" ? l.trim().toLowerCase() : "";
  return NOTICE_LANGS.includes(c) ? c : "en";
};

// subject, hello, p1, p2, button, p3, footer
export const NOTICE_WORDS = {
  "en": { subject: "A Willtoon project will be deleted in 3 days", hello: "Hello,", p1: "A project you started 11\u00a0days ago will be deleted for good in 3\u00a0days. A deleted project cannot be restored.", p2: "Sign in to Willtoon and download it if you want to keep it. In the app, it is marked in red. If you already have it, you don't need to do anything.", button: "Open Willtoon", p3: "To protect your privacy, we never see your project's name or pages, so this e-mail cannot show them.", footer: "You get this e-mail because you have a Willtoon account. It is a service notice, sent once per project, 3\u00a0days before it is deleted." },
  "ko": { subject: "Willtoon 프로젝트가 3일 후 삭제돼요", hello: "안녕하세요,", p1: "11일 전에 시작한 프로젝트가 3일 후 영구 삭제돼요. 삭제된 프로젝트는 복구할 수 없어요.", p2: "보관하고 싶다면 Willtoon에 로그인해서 다운로드하세요. 앱에서는 빨간색으로 표시돼요. 이미 가지고 있다면 따로 할 일은 없어요.", button: "Willtoon 열기", p3: "개인정보 보호를 위해 저희는 프로젝트 이름이나 페이지를 전혀 볼 수 없어서, 이 메일에는 표시할 수 없어요.", footer: "Willtoon 계정이 있어 받으시는 메일이에요. 프로젝트가 삭제되기 3일 전에 프로젝트당 한 번 발송되는 서비스 안내예요." },
  "ja": { subject: "Willtoon プロジェクトが3日後に削除されます", hello: "こんにちは。", p1: "11日前に開始したプロジェクトが、3日後に完全に削除されます。削除されたプロジェクトは復元できません。", p2: "保存しておきたい場合は、Willtoon にログインしてダウンロードしてください。アプリ内では赤く表示されています。すでにお手元にある場合は、何もする必要はありません。", button: "Willtoon を開く", p3: "プライバシー保護のため、プロジェクト名やページをこちらから見ることはできないため、このメールには表示できません。", footer: "このメールは Willtoon アカウントをお持ちの方にお送りしています。プロジェクト削除の3日前に、プロジェクトごとに1回送信されるサービス通知です。" },
  "de": { subject: "Ein Projekt in Willtoon wird in 3 Tagen gelöscht", hello: "Hallo,", p1: "Ein Projekt, das du vor 11\u00a0Tagen gestartet hast, wird in 3\u00a0Tagen endgültig gelöscht. Ein gelöschtes Projekt kann nicht wiederhergestellt werden.", p2: "Melde dich bei Willtoon an und lade es herunter, wenn du es behalten möchtest. In der App ist es rot markiert. Wenn du es bereits hast, musst du nichts tun.", button: "Willtoon öffnen", p3: "Um deine Privatsphäre zu schützen, sehen wir weder den Namen noch die Seiten deines Projekts – deshalb können sie in dieser E-Mail nicht angezeigt werden.", footer: "Du erhältst diese E-Mail, weil du ein Konto bei Willtoon hast. Dies ist eine Servicemitteilung, die einmal pro Projekt 3\u00a0Tage vor der Löschung gesendet wird." },
  "es": { subject: "Un proyecto de Willtoon se borrará en 3 días", hello: "Hola:", p1: "Un proyecto que empezaste hace 11\u00a0días se borrará de forma permanente en 3\u00a0días. Un proyecto borrado no se puede recuperar.", p2: "Inicia sesión en Willtoon y descárgalo si quieres conservarlo. En la app aparece marcado en rojo. Si ya lo tienes, no tienes que hacer nada.", button: "Abrir Willtoon", p3: "Para proteger tu privacidad, nunca vemos el nombre ni las páginas de tu proyecto, así que este correo no puede mostrarlos.", footer: "Recibes este correo porque tienes una cuenta de Willtoon. Es un aviso del servicio que se envía una vez por proyecto, 3\u00a0días antes de borrarse." },
  "fr": { subject: "Un projet Willtoon sera supprimé dans 3 jours", hello: "Bonjour,", p1: "Un projet que vous avez commencé il y a 11\u00a0jours sera définitivement supprimé dans 3\u00a0jours. Un projet supprimé ne peut pas être restauré.", p2: "Connectez-vous à Willtoon et téléchargez-le si vous souhaitez le conserver. Dans l'application, il est marqué en rouge. Si vous l'avez déjà, vous n'avez rien à faire.", button: "Ouvrir Willtoon", p3: "Pour protéger votre vie privée, nous ne voyons jamais le nom ni les pages de votre projet\u00a0; cet e-mail ne peut donc pas les afficher.", footer: "Vous recevez cet e-mail parce que vous avez un compte Willtoon. Il s'agit d'une notification de service, envoyée une fois par projet, 3\u00a0jours avant sa suppression." },
  "id": { subject: "Proyek Willtoon akan dihapus dalam 3 hari", hello: "Halo,", p1: "Proyek yang Anda mulai 11\u00a0hari lalu akan dihapus permanen dalam 3\u00a0hari. Proyek yang sudah dihapus tidak dapat dipulihkan.", p2: "Masuk ke Willtoon dan unduh proyek tersebut jika Anda ingin menyimpannya. Di aplikasi, proyek ini ditandai merah. Jika Anda sudah memilikinya, Anda tidak perlu melakukan apa pun.", button: "Buka Willtoon", p3: "Untuk melindungi privasi Anda, kami tidak pernah melihat nama atau halaman proyek Anda, sehingga email ini tidak dapat menampilkannya.", footer: "Anda menerima email ini karena Anda memiliki akun Willtoon. Ini adalah pemberitahuan layanan yang dikirim sekali per proyek, 3\u00a0hari sebelum dihapus." },
  "it": { subject: "Un progetto Willtoon sarà eliminato tra 3 giorni", hello: "Ciao,", p1: "Un progetto che hai iniziato 11\u00a0giorni fa sarà eliminato definitivamente tra 3\u00a0giorni. Un progetto eliminato non può essere ripristinato.", p2: "Accedi a Willtoon e scaricalo se vuoi conservarlo. Nell'app è contrassegnato in rosso. Se ce l'hai già, non devi fare nulla.", button: "Apri Willtoon", p3: "Per proteggere la tua privacy, non vediamo mai il nome o le pagine del tuo progetto, quindi questa e-mail non può mostrarli.", footer: "Ricevi questa e-mail perché hai un account Willtoon. È una notifica di servizio, inviata una volta per progetto, 3\u00a0giorni prima della sua eliminazione." },
  "pl": { subject: "Projekt w Willtoon zostanie usunięty za 3 dni", hello: "Cześć,", p1: "Projekt rozpoczęty 11\u00a0dni temu zostanie trwale usunięty za 3\u00a0dni. Usuniętego projektu nie można przywrócić.", p2: "Zaloguj się do Willtoon i pobierz go, jeśli chcesz go zachować. W aplikacji jest oznaczony na czerwono. Jeśli już go masz, nie musisz nic robić.", button: "Otwórz Willtoon", p3: "Aby chronić Twoją prywatność, nigdy nie widzimy nazwy ani stron projektu, dlatego ten e-mail nie może ich wyświetlić.", footer: "Otrzymujesz tego e-maila, ponieważ masz konto Willtoon. To powiadomienie serwisowe wysyłane raz na projekt, 3\u00a0dni przed jego usunięciem." },
  "pt": { subject: "Um projeto do Willtoon será apagado em 3 dias", hello: "Olá,", p1: "Um projeto que você começou há 11\u00a0dias será apagado permanentemente em 3\u00a0dias. Um projeto apagado não pode ser restaurado.", p2: "Entre no Willtoon e baixe-o se quiser mantê-lo. No app, ele está marcado em vermelho. Se você já o tem, não precisa fazer nada.", button: "Abrir Willtoon", p3: "Para proteger sua privacidade, nunca vemos o nome nem as páginas do seu projeto, por isso este e-mail não pode mostrá-los.", footer: "Você recebeu este e-mail porque tem uma conta no Willtoon. Este é um aviso de serviço, enviado uma vez por projeto, 3\u00a0dias antes de ele ser apagado." },
  "ru": { subject: "Проект в Willtoon будет удалён через 3 дня", hello: "Здравствуйте,", p1: "Проект, который вы начали 11\u00a0дней назад, будет навсегда удалён через 3\u00a0дня. Удалённый проект нельзя восстановить.", p2: "Войдите в Willtoon и скачайте его, если хотите сохранить. В приложении он отмечен красным. Если он у вас уже есть, ничего делать не нужно.", button: "Открыть Willtoon", p3: "Для защиты вашей конфиденциальности мы никогда не видим название и страницы вашего проекта, поэтому не можем показать их в этом письме.", footer: "Вы получили это письмо, потому что у вас есть аккаунт Willtoon. Это сервисное уведомление: оно отправляется один раз для каждого проекта за 3\u00a0дня до его удаления." },
  "uk": { subject: "Проєкт у Willtoon буде видалено через 3 дні", hello: "Вітаємо,", p1: "Проєкт, який ви розпочали 11\u00a0днів тому, буде назавжди видалено через 3\u00a0дні. Видалений проєкт неможливо відновити.", p2: "Увійдіть у Willtoon і завантажте його, якщо хочете зберегти. У застосунку він позначений червоним. Якщо він у вас уже є, нічого робити не потрібно.", button: "Відкрити Willtoon", p3: "Щоб захистити вашу конфіденційність, ми ніколи не бачимо назву чи сторінки вашого проєкту, тому не можемо показати їх у цьому листі.", footer: "Ви отримали цей лист, оскільки маєте обліковий запис Willtoon. Це сервісне сповіщення, яке надсилається один раз для кожного проєкту за 3\u00a0дні до його видалення." },
  "vi": { subject: "Một dự án Willtoon sẽ bị xóa sau 3 ngày", hello: "Xin chào,", p1: "Một dự án bạn bắt đầu 11\u00a0ngày trước sẽ bị xóa vĩnh viễn sau 3\u00a0ngày nữa. Dự án đã xóa không thể khôi phục.", p2: "Hãy đăng nhập vào Willtoon và tải xuống nếu bạn muốn giữ lại. Trong ứng dụng, dự án này được đánh dấu màu đỏ. Nếu bạn đã có rồi, bạn không cần làm gì cả.", button: "Mở Willtoon", p3: "Để bảo vệ quyền riêng tư của bạn, chúng tôi không bao giờ thấy tên hay các trang trong dự án của bạn, nên email này không thể hiển thị chúng.", footer: "Bạn nhận được email này vì bạn có tài khoản Willtoon. Đây là thông báo dịch vụ, chỉ gửi một lần cho mỗi dự án vào 3\u00a0ngày trước khi xóa." },
  "zh-hans": { subject: "一个 Willtoon 项目将在 3 天后删除", hello: "你好，", p1: "你 11\u00a0天前开始的一个项目将在 3\u00a0天后永久删除。项目一经删除便无法恢复。", p2: "如果想保留该项目，请登录 Willtoon 并下载。它在应用中标为红色。如果你已经有了，就不需要做任何操作。", button: "打开 Willtoon", p3: "为了保护你的隐私，我们无法看到你的项目名称或页面，因此这封邮件无法显示这些信息。", footer: "你收到这封邮件是因为你拥有 Willtoon 账号。这是一封服务通知，每个项目仅在删除前 3\u00a0天发送一次。" },
  "zh-hant": { subject: "一個 Willtoon 專案將在 3 天後刪除", hello: "你好，", p1: "你 11\u00a0天前開始的一個專案將在 3\u00a0天後永久刪除。專案一旦刪除便無法復原。", p2: "如果想保留這個專案，請登入 Willtoon 並下載。它在應用程式中標示為紅色。如果你已經有了，就不需要做任何事。", button: "開啟 Willtoon", p3: "為了保護你的隱私，我們永遠不會看到你的專案名稱或頁面，因此這封郵件無法顯示這些內容。", footer: "你收到這封郵件是因為你擁有 Willtoon 帳號。這是一封服務通知，每個專案僅在刪除前 3\u00a0天寄送一次。" },
};

/** The site's page the mail's button opens: the page in the mail's language (web/lang_boot.js takes ?lang=). */
export const noticeLink = (site, lang) => `${String(site).replace(/\/+$/, "")}/${lang === "en" ? "" : `?lang=${encodeURIComponent(lang)}`}`;

/** The subject in a language of the mail (noticeLang's): English alone, else "<its subject> / <English subject>". */
export const noticeSubject = (lang) =>
  (lang === "en" ? NOTICE_WORDS.en.subject : `${NOTICE_WORDS[lang].subject} / ${NOTICE_WORDS.en.subject}`);

/** One language's part: hello, p1, p2, the button (to the page in that language), p3; mark = the part's own lang
 *  attribute (the English part inside another language's mail), none for the mail's own language. */
function noticeBlocks(lang, site, mark) {
  const w = NOTICE_WORDS[lang];
  const part = [{ text: w.hello }, { text: w.p1 }, { text: w.p2 }, { button: w.button, url: noticeLink(site, lang) }, { text: w.p3 }];
  return mark ? part.map((b) => ({ ...b, lang: mark })) : part;
}

/** The mail. o = {lang (any: noticeLang), site (the page's origin)} -> {lang, subject, html, text} */
export function noticeMail(o) {
  const lang = noticeLang(o.lang), w = NOTICE_WORDS[lang], en = NOTICE_WORDS.en;
  const blocks = lang === "en"
    ? [...noticeBlocks("en", o.site), { text: "———", small: true }, { text: en.footer, small: true }]
    : [...noticeBlocks(lang, o.site), { rule: true }, ...noticeBlocks("en", o.site, "en"),
      { text: "———", small: true }, { text: w.footer, small: true }, { text: en.footer, small: true, lang: "en" }];
  return { lang, subject: noticeSubject(lang), html: mailHtml(lang, blocks), text: mailText(blocks, lang) };
}
