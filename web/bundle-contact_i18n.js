// /static/contact_i18n.js
// SPDX-License-Identifier: AGPL-3.0-only
// The contact box's words (web/contact.js), all its languages in this one table (it is not part of the language
// packs: web/i18n/<lang>.js keep their thirteen tables). Short words that wrap; no word is cut with "…" anywhere.
// {email} = the reply address the person typed, {max} = a limit, {n} = letters written so far.
const CONTACT_I18N = {
  en: {
    "entry": "Contact", "h": "Contact us",
    "intro": "A question, a bug, your data: write to us here. We reply by e-mail.",
    "email": "Your e-mail (for our reply)", "name": "Your name (optional)", "topic": "Topic",
    "t.general": "General", "t.account": "Account and credits", "t.bug": "Something does not work",
    "t.privacy": "Privacy and my data", "t.legal": "Legal",
    "msg": "Message", "count": "{n} of {max}",
    "check": "Spam check", "checkTitle": "Spam check (Cloudflare Turnstile)", "checkWait": "The check is loading.",
    "send": "Send", "sending": "Sending", "sent": "Sent. We reply to {email}.",
    "e.email": "Enter one e-mail address, like name@example.com.", "e.name": "Use up to {max} letters on one line.",
    "e.msg": "Write a message.", "e.long": "Use up to {max} letters.", "e.text": "Remove the special characters from the message.",
    "e.check": "Finish the spam check first.", "e.checkFail": "The spam check did not pass. Please do it again.",
    "e.checkLoad": "The spam check could not load. Please write to us by e-mail instead.",
    "e.busy": "Too many messages from here. Wait a minute, then try again.",
    "e.down": "The message could not be sent now. Try again later, or write to us by e-mail.",
    "alt": "Or write to:",
    "kept": "What you send goes only to our mailbox (through Amazon SES), to answer you. This site keeps no copy. To have it deleted, write to us.",
  },
  ja: {
    "entry": "お問い合わせ", "h": "お問い合わせ",
    "intro": "質問、不具合、データのことなど、ここから送れます。メールで返信します。",
    "email": "メールアドレス（返信先）", "name": "お名前（任意）", "topic": "ご用件",
    "t.general": "一般", "t.account": "アカウントとクレジット", "t.bug": "うまく動かない",
    "t.privacy": "プライバシーとデータ", "t.legal": "法的なこと",
    "msg": "メッセージ", "count": "{n} / {max} 文字",
    "check": "スパム対策の確認", "checkTitle": "スパム対策の確認（Cloudflare Turnstile）", "checkWait": "確認を読み込んでいます。",
    "send": "送信", "sending": "送信中", "sent": "送信しました。{email} に返信します。",
    "e.email": "メールアドレスを1つ入力してください（例：name@example.com）。", "e.name": "1行、{max}文字以内で入力してください。",
    "e.msg": "メッセージを入力してください。", "e.long": "{max}文字以内にしてください。", "e.text": "メッセージから特殊な文字を消してください。",
    "e.check": "先にスパム対策の確認を済ませてください。", "e.checkFail": "スパム対策の確認に失敗しました。もう一度お試しください。",
    "e.checkLoad": "スパム対策の確認を読み込めませんでした。代わりにメールでお送りください。",
    "e.busy": "ここからの送信が多すぎます。1分ほど待ってからお試しください。",
    "e.down": "今は送信できませんでした。後でもう一度試すか、メールでお送りください。",
    "alt": "メールで送る：",
    "kept": "送信内容は、返信のためだけにこちらのメールボックスへ届きます（Amazon SES経由）。このサイトには残りません。削除をご希望の場合もご連絡ください。",
  },
  ko: {
    "entry": "문의하기", "h": "문의하기",
    "intro": "질문, 오류, 내 데이터 관련 문의 등은 여기서 보내 주세요. 답장은 이메일로 드려요.",
    "email": "이메일 (답장 받을 주소)", "name": "이름 (선택)", "topic": "주제",
    "t.general": "일반", "t.account": "계정과 크레딧", "t.bug": "제대로 작동하지 않아요",
    "t.privacy": "개인정보와 내 데이터", "t.legal": "법률 문의",
    "msg": "메시지", "count": "{n} / {max}자",
    "check": "스팸 방지 확인", "checkTitle": "스팸 방지 확인 (Cloudflare Turnstile)", "checkWait": "확인을 불러오는 중이에요.",
    "send": "보내기", "sending": "보내는 중", "sent": "보냈어요. {email}(으)로 답장드릴게요.",
    "e.email": "이메일 주소를 하나 입력해 주세요. 예: name@example.com", "e.name": "한 줄, {max}자 이내로 입력해 주세요.",
    "e.msg": "메시지를 입력해 주세요.", "e.long": "{max}자 이내로 줄여 주세요.", "e.text": "메시지에서 특수 문자를 지워 주세요.",
    "e.check": "먼저 스팸 방지 확인을 마쳐 주세요.", "e.checkFail": "스팸 방지 확인을 통과하지 못했어요. 다시 시도해 주세요.",
    "e.checkLoad": "스팸 방지 확인을 불러오지 못했어요. 대신 이메일로 보내 주세요.",
    "e.busy": "이곳에서 보낸 메시지가 너무 많아요. 1분 뒤에 다시 시도해 주세요.",
    "e.down": "지금은 메시지를 보내지 못했어요. 나중에 다시 시도하거나 이메일로 보내 주세요.",
    "alt": "이메일로 보내기:",
    "kept": "보낸 내용은 답장을 위해 저희 메일함으로만 전달돼요(Amazon SES 경유). 이 사이트에는 사본이 남지 않아요. 삭제를 원하시면 저희에게 알려 주세요.",
  },
  es: {
    "entry": "Contacto", "h": "Contacto",
    "intro": "Una pregunta, un fallo, tus datos: escríbenos aquí. Respondemos por correo.",
    "email": "Tu correo (para responderte)", "name": "Tu nombre (opcional)", "topic": "Tema",
    "t.general": "General", "t.account": "Cuenta y créditos", "t.bug": "Algo no funciona",
    "t.privacy": "Privacidad y mis datos", "t.legal": "Legal",
    "msg": "Mensaje", "count": "{n} de {max}",
    "check": "Control antispam", "checkTitle": "Control antispam (Cloudflare Turnstile)", "checkWait": "Cargando el control.",
    "send": "Enviar", "sending": "Enviando", "sent": "Enviado. Te responderemos a {email}.",
    "e.email": "Escribe una sola dirección de correo, como nombre@example.com.", "e.name": "Usa hasta {max} letras en una línea.",
    "e.msg": "Escribe un mensaje.", "e.long": "Usa hasta {max} letras.", "e.text": "Quita los caracteres especiales del mensaje.",
    "e.check": "Completa primero el control antispam.", "e.checkFail": "No se superó el control antispam. Hazlo de nuevo.",
    "e.checkLoad": "No se pudo cargar el control antispam. Escríbenos por correo.",
    "e.busy": "Demasiados mensajes desde aquí. Espera un minuto y vuelve a intentarlo.",
    "e.down": "No se pudo enviar el mensaje ahora. Inténtalo más tarde o escríbenos por correo.",
    "alt": "O escribe a:",
    "kept": "Lo que envías va solo a nuestro buzón (a través de Amazon SES), para responderte. Este sitio no guarda copia. Para borrarlo, escríbenos.",
  },
  pt: {
    "entry": "Contato", "h": "Fale conosco",
    "intro": "Uma dúvida, um erro, seus dados: escreva para nós aqui. Respondemos por e-mail.",
    "email": "Seu e-mail (para a resposta)", "name": "Seu nome (opcional)", "topic": "Assunto",
    "t.general": "Geral", "t.account": "Conta e créditos", "t.bug": "Algo não funciona",
    "t.privacy": "Privacidade e meus dados", "t.legal": "Jurídico",
    "msg": "Mensagem", "count": "{n} de {max}",
    "check": "Verificação antispam", "checkTitle": "Verificação antispam (Cloudflare Turnstile)", "checkWait": "Carregando a verificação.",
    "send": "Enviar", "sending": "Enviando", "sent": "Enviado. Responderemos para {email}.",
    "e.email": "Digite um único endereço de e-mail, como nome@example.com.", "e.name": "Use até {max} letras em uma linha.",
    "e.msg": "Escreva uma mensagem.", "e.long": "Use até {max} letras.", "e.text": "Remova os caracteres especiais da mensagem.",
    "e.check": "Conclua a verificação antispam primeiro.", "e.checkFail": "A verificação antispam falhou. Faça de novo.",
    "e.checkLoad": "Não foi possível carregar a verificação antispam. Escreva para nós por e-mail.",
    "e.busy": "Muitas mensagens enviadas daqui. Espere um minuto e tente de novo.",
    "e.down": "Não foi possível enviar a mensagem agora. Tente mais tarde ou escreva para nós por e-mail.",
    "alt": "Ou escreva para:",
    "kept": "O que você envia vai só para a nossa caixa de e-mail (pelo Amazon SES), para respondermos a você. Este site não guarda cópia. Para apagarmos, escreva para nós.",
  },
  de: {
    "entry": "Kontakt", "h": "Kontakt",
    "intro": "Eine Frage, ein Fehler, deine Daten: Schreib uns hier. Wir antworten per E-Mail.",
    "email": "Deine E-Mail (für die Antwort)", "name": "Dein Name (freiwillig)", "topic": "Thema",
    "t.general": "Allgemein", "t.account": "Konto und Guthaben", "t.bug": "Etwas klappt nicht",
    "t.privacy": "Datenschutz", "t.legal": "Rechtliches",
    "msg": "Nachricht", "count": "{n} von {max}",
    "check": "Spam-Prüfung", "checkTitle": "Spam-Prüfung (Cloudflare Turnstile)", "checkWait": "Die Prüfung wird geladen.",
    "send": "Senden", "sending": "Wird gesendet", "sent": "Gesendet. Wir antworten an {email}.",
    "e.email": "Gib eine E-Mail-Adresse ein, z. B. name@example.com.", "e.name": "Höchstens {max} Zeichen in einer Zeile.",
    "e.msg": "Schreib eine Nachricht.", "e.long": "Höchstens {max} Zeichen.", "e.text": "Entferne die Sonderzeichen aus der Nachricht.",
    "e.check": "Schließe zuerst die Spam-Prüfung ab.", "e.checkFail": "Die Prüfung ist fehlgeschlagen. Bitte noch einmal.",
    "e.checkLoad": "Die Prüfung ließ sich nicht laden. Schreib uns bitte per E-Mail.",
    "e.busy": "Zu viele Nachrichten von hier. Warte eine Minute und versuche es erneut.",
    "e.down": "Das Senden ging gerade nicht. Versuche es später oder schreib per E-Mail.",
    "alt": "Oder schreib an:",
    "kept": "Was du sendest, geht nur in unser Postfach (über Amazon SES), um dir zu antworten. Diese Seite behält keine Kopie. Für die Löschung schreib uns.",
  },
  ru: {
    "entry": "Связаться", "h": "Связаться с нами",
    "intro": "Вопрос, ошибка, ваши данные: напишите нам здесь. Ответим по почте.",
    "email": "Ваша эл. почта (для ответа)", "name": "Ваше имя (по желанию)", "topic": "Тема",
    "t.general": "Общее", "t.account": "Аккаунт и кредиты", "t.bug": "Что-то не работает",
    "t.privacy": "Мои данные", "t.legal": "Юридические вопросы",
    "msg": "Сообщение", "count": "{n} из {max}",
    "check": "Проверка на спам", "checkTitle": "Проверка на спам (Cloudflare Turnstile)", "checkWait": "Проверка загружается.",
    "send": "Отправить", "sending": "Отправляем", "sent": "Отправлено. Ответим на {email}.",
    "e.email": "Введите один адрес, например name@example.com.", "e.name": "Не больше {max} знаков в одной строке.",
    "e.msg": "Напишите сообщение.", "e.long": "Не больше {max} знаков.", "e.text": "Уберите из сообщения специальные символы.",
    "e.check": "Сначала пройдите проверку на спам.", "e.checkFail": "Проверка не пройдена. Попробуйте ещё раз.",
    "e.checkLoad": "Проверка не загрузилась. Напишите нам по почте.",
    "e.busy": "Слишком много сообщений отсюда. Подождите минуту и попробуйте снова.",
    "e.down": "Сейчас отправить не удалось. Попробуйте позже или напишите по почте.",
    "alt": "Или напишите на:",
    "kept": "Ваше сообщение попадает только в наш почтовый ящик (через Amazon SES), чтобы мы могли вам ответить. Сайт не хранит копию. Чтобы удалить сообщение, напишите нам.",
  },
  "zh-hans": {
    "entry": "联系我们", "h": "联系我们",
    "intro": "有问题、遇到故障，或咨询你的数据，都可以在这里留言。我们会通过邮件回复。",
    "email": "你的邮箱（用于回复）", "name": "你的名字（选填）", "topic": "主题",
    "t.general": "一般问题", "t.account": "账户和点数", "t.bug": "有功能不正常",
    "t.privacy": "隐私和我的数据", "t.legal": "法律事务",
    "msg": "留言", "count": "{n} / {max} 字",
    "check": "防垃圾验证", "checkTitle": "防垃圾验证（Cloudflare Turnstile）", "checkWait": "正在加载验证。",
    "send": "发送", "sending": "正在发送", "sent": "已发送。我们会回复到 {email}。",
    "e.email": "请输入一个邮箱地址，例如 name@example.com。", "e.name": "请写在一行内，最多 {max} 个字。",
    "e.msg": "请写下留言。", "e.long": "最多 {max} 个字。", "e.text": "请删除留言里的特殊字符。",
    "e.check": "请先完成防垃圾验证。", "e.checkFail": "验证未通过，请再试一次。",
    "e.checkLoad": "验证无法加载，请直接发邮件给我们。",
    "e.busy": "此处发送的留言太多了。请等一分钟再试。",
    "e.down": "现在无法发送。请稍后再试，或直接发邮件。",
    "alt": "或发邮件至：",
    "kept": "你发送的内容只会经 Amazon SES 送到我们的邮箱，用于回复你。本网站不留副本。如需删除，请写信告诉我们。",
  },
  "zh-hant": {
    "entry": "聯絡我們", "h": "聯絡我們",
    "intro": "有疑問、錯誤回報，或關於你的資料：都可以在這裡寫信給我們。我們會以電子郵件回覆。",
    "email": "你的電子郵件（用於回覆）", "name": "你的名字（選填）", "topic": "主題",
    "t.general": "一般", "t.account": "帳戶和點數", "t.bug": "有功能不正常",
    "t.privacy": "隱私和我的資料", "t.legal": "法律事務",
    "msg": "留言", "count": "{n} / {max} 字",
    "check": "防垃圾驗證", "checkTitle": "防垃圾驗證（Cloudflare Turnstile）", "checkWait": "正在載入驗證。",
    "send": "送出", "sending": "正在送出", "sent": "已送出。我們會回覆到 {email}。",
    "e.email": "請輸入一個電子郵件地址，例如 name@example.com。", "e.name": "請寫在一行內，最多 {max} 個字。",
    "e.msg": "請寫下留言。", "e.long": "最多 {max} 個字。", "e.text": "請刪除留言裡的特殊字元。",
    "e.check": "請先完成防垃圾驗證。", "e.checkFail": "驗證未通過，請再試一次。",
    "e.checkLoad": "驗證無法載入，請直接寄信給我們。",
    "e.busy": "這裡送出的訊息太多了。請等一分鐘再試。",
    "e.down": "現在無法送出。請稍後再試，或直接寄信。",
    "alt": "或寄信至：",
    "kept": "你送出的內容只會經 Amazon SES 送到我們的信箱，用於回覆你。本網站不留副本。如需刪除，請寫信告訴我們。",
  },
  uk: {
    "entry": "Зв’язатися", "h": "Зв’язатися з нами",
    "intro": "Запитання, помилка, ваші дані: напишіть нам тут. Відповімо електронною поштою.",
    "email": "Ваша е-пошта (для відповіді)", "name": "Ваше ім’я (необов’язково)", "topic": "Тема",
    "t.general": "Загальне", "t.account": "Обліковий запис і кредити", "t.bug": "Щось не працює",
    "t.privacy": "Приватність і мої дані", "t.legal": "Юридичні питання",
    "msg": "Повідомлення", "count": "{n} з {max}",
    "check": "Перевірка на спам", "checkTitle": "Перевірка на спам (Cloudflare Turnstile)", "checkWait": "Перевірка завантажується.",
    "send": "Надіслати", "sending": "Надсилаємо", "sent": "Надіслано. Відповімо на {email}.",
    "e.email": "Введіть одну адресу е-пошти, наприклад name@example.com.", "e.name": "Не більше ніж {max} символів в одному рядку.",
    "e.msg": "Напишіть повідомлення.", "e.long": "Не більше ніж {max} символів.", "e.text": "Приберіть із повідомлення спеціальні символи.",
    "e.check": "Спершу пройдіть перевірку на спам.", "e.checkFail": "Перевірку на спам не пройдено. Спробуйте ще раз.",
    "e.checkLoad": "Не вдалося завантажити перевірку на спам. Напишіть нам електронною поштою.",
    "e.busy": "Звідси надіслано забагато повідомлень. Зачекайте хвилину й спробуйте знову.",
    "e.down": "Зараз надіслати не вдалося. Спробуйте пізніше або напишіть електронною поштою.",
    "alt": "Або напишіть на:",
    "kept": "Ваше повідомлення потрапляє лише до нашої поштової скриньки (через Amazon SES), щоб ми могли відповісти. Сайт не зберігає копію. Щоб його видалити, напишіть нам.",
  },
  vi: {
    "entry": "Liên hệ", "h": "Liên hệ với chúng tôi",
    "intro": "Câu hỏi, lỗi hay dữ liệu của bạn: hãy viết cho chúng tôi tại đây. Chúng tôi sẽ trả lời qua email.",
    "email": "Email của bạn (để chúng tôi trả lời)", "name": "Tên của bạn (không bắt buộc)", "topic": "Chủ đề",
    "t.general": "Chung", "t.account": "Tài khoản và tín dụng", "t.bug": "Có gì đó không hoạt động",
    "t.privacy": "Quyền riêng tư và dữ liệu", "t.legal": "Pháp lý",
    "msg": "Tin nhắn", "count": "{n} / {max}",
    "check": "Kiểm tra chống spam", "checkTitle": "Kiểm tra chống spam (Cloudflare Turnstile)", "checkWait": "Đang tải phần kiểm tra.",
    "send": "Gửi", "sending": "Đang gửi", "sent": "Đã gửi. Chúng tôi sẽ trả lời tới {email}.",
    "e.email": "Hãy nhập một địa chỉ email, ví dụ name@example.com.", "e.name": "Dùng tối đa {max} ký tự trên một dòng.",
    "e.msg": "Hãy viết tin nhắn.", "e.long": "Dùng tối đa {max} ký tự.", "e.text": "Hãy xóa các ký tự đặc biệt khỏi tin nhắn.",
    "e.check": "Hãy hoàn tất phần kiểm tra chống spam trước.", "e.checkFail": "Kiểm tra chống spam chưa đạt. Vui lòng thử lại.",
    "e.checkLoad": "Không tải được phần kiểm tra chống spam. Vui lòng gửi email cho chúng tôi.",
    "e.busy": "Có quá nhiều tin nhắn từ đây. Hãy đợi một phút rồi thử lại.",
    "e.down": "Lúc này chưa gửi được tin nhắn. Hãy thử lại sau hoặc gửi email cho chúng tôi.",
    "alt": "Hoặc gửi đến:",
    "kept": "Nội dung bạn gửi chỉ được chuyển đến hộp thư của chúng tôi (qua Amazon SES) để trả lời bạn. Trang này không lưu bản sao. Muốn xóa, hãy viết cho chúng tôi.",
  },
  fr: {
    "entry": "Contact", "h": "Nous contacter",
    "intro": "Une question, un bug, vos données : écrivez-nous ici. Nous répondons par e-mail.",
    "email": "Votre e-mail (pour notre réponse)", "name": "Votre nom (facultatif)", "topic": "Sujet",
    "t.general": "Général", "t.account": "Compte et crédits", "t.bug": "Ça ne marche pas",
    "t.privacy": "Vie privée et données", "t.legal": "Mentions légales",
    "msg": "Message", "count": "{n} sur {max}",
    "check": "Contrôle antispam", "checkTitle": "Contrôle antispam (Cloudflare Turnstile)", "checkWait": "Le contrôle se charge.",
    "send": "Envoyer", "sending": "Envoi en cours", "sent": "Envoyé. Nous répondons à {email}.",
    "e.email": "Saisissez une seule adresse e-mail, comme nom@example.com.", "e.name": "Utilisez au plus {max} lettres sur une ligne.",
    "e.msg": "Écrivez un message.", "e.long": "Utilisez au plus {max} lettres.", "e.text": "Retirez les caractères spéciaux du message.",
    "e.check": "Terminez d'abord le contrôle antispam.", "e.checkFail": "Le contrôle antispam a échoué. Recommencez.",
    "e.checkLoad": "Le contrôle antispam n'a pas pu se charger. Écrivez-nous plutôt par e-mail.",
    "e.busy": "Trop de messages depuis ici. Attendez une minute, puis réessayez.",
    "e.down": "Le message n'a pas pu être envoyé pour l'instant. Réessayez plus tard ou écrivez-nous par e-mail.",
    "alt": "Ou écrivez à :",
    "kept": "Ce que vous envoyez n'arrive que dans notre boîte mail (via Amazon SES) pour vous répondre. Ce site n'en garde aucune copie. Pour toute suppression, écrivez-nous.",
  },
  id: {
    "entry": "Kontak", "h": "Hubungi kami",
    "intro": "Pertanyaan, masalah, data Anda: hubungi kami di sini. Kami membalas lewat e-mail.",
    "email": "E-mail Anda (untuk balasan)", "name": "Nama Anda (opsional)", "topic": "Topik",
    "t.general": "Umum", "t.account": "Akun dan kredit", "t.bug": "Ada yang tidak berfungsi",
    "t.privacy": "Privasi dan data saya", "t.legal": "Hukum",
    "msg": "Pesan", "count": "{n} dari {max}",
    "check": "Pemeriksaan spam", "checkTitle": "Pemeriksaan spam (Cloudflare Turnstile)", "checkWait": "Pemeriksaan sedang dimuat.",
    "send": "Kirim", "sending": "Mengirim", "sent": "Terkirim. Kami akan membalas ke {email}.",
    "e.email": "Masukkan satu alamat e-mail, seperti nama@example.com.", "e.name": "Gunakan paling banyak {max} huruf dalam satu baris.",
    "e.msg": "Tulis pesan.", "e.long": "Gunakan paling banyak {max} huruf.", "e.text": "Hapus karakter khusus dari pesan.",
    "e.check": "Selesaikan dulu pemeriksaan spam.", "e.checkFail": "Pemeriksaan spam tidak lolos. Silakan ulangi.",
    "e.checkLoad": "Pemeriksaan spam tidak dapat dimuat. Silakan hubungi kami lewat e-mail.",
    "e.busy": "Terlalu banyak pesan dari sini. Tunggu semenit, lalu coba lagi.",
    "e.down": "Pesan tidak dapat dikirim sekarang. Coba lagi nanti, atau hubungi kami lewat e-mail.",
    "alt": "Atau hubungi:",
    "kept": "Yang Anda kirim hanya masuk ke kotak surat kami (lewat Amazon SES), untuk membalas Anda. Situs ini tidak menyimpan salinan. Untuk menghapusnya, hubungi kami.",
  },
  it: {
    "entry": "Contatti", "h": "Contattaci",
    "intro": "Una domanda, un errore, i tuoi dati: scrivici qui. Rispondiamo via e-mail.",
    "email": "La tua e-mail (per la risposta)", "name": "Il tuo nome (facoltativo)", "topic": "Argomento",
    "t.general": "Generale", "t.account": "Account e crediti", "t.bug": "Qualcosa non funziona",
    "t.privacy": "Privacy e i miei dati", "t.legal": "Aspetti legali",
    "msg": "Messaggio", "count": "{n} di {max}",
    "check": "Controllo antispam", "checkTitle": "Controllo antispam (Cloudflare Turnstile)", "checkWait": "Il controllo si sta caricando.",
    "send": "Invia", "sending": "Invio in corso", "sent": "Inviato. Risponderemo a {email}.",
    "e.email": "Inserisci un solo indirizzo e-mail, come nome@example.com.", "e.name": "Usa al massimo {max} lettere su una riga.",
    "e.msg": "Scrivi un messaggio.", "e.long": "Usa al massimo {max} lettere.", "e.text": "Rimuovi i caratteri speciali dal messaggio.",
    "e.check": "Completa prima il controllo antispam.", "e.checkFail": "Il controllo antispam non è riuscito. Riprova.",
    "e.checkLoad": "Impossibile caricare il controllo antispam. Scrivici invece via e-mail.",
    "e.busy": "Troppi messaggi da qui. Aspetta un minuto, poi riprova.",
    "e.down": "Impossibile inviare il messaggio ora. Riprova più tardi o scrivici via e-mail.",
    "alt": "Oppure scrivi a:",
    "kept": "Quello che invii va solo nella nostra casella (tramite Amazon SES), per risponderti. Questo sito non ne conserva copia. Per farlo eliminare, scrivici.",
  },
  pl: {
    "entry": "Kontakt", "h": "Napisz do nas",
    "intro": "Pytanie, błąd, twoje dane: napisz do nas tutaj. Odpowiadamy e-mailem.",
    "email": "Twój e-mail (na odpowiedź)", "name": "Twoje imię (opcjonalnie)", "topic": "Temat",
    "t.general": "Ogólne", "t.account": "Konto i kredyty", "t.bug": "Coś nie działa",
    "t.privacy": "Prywatność i moje dane", "t.legal": "Sprawy prawne",
    "msg": "Wiadomość", "count": "{n} z {max}",
    "check": "Kontrola antyspamowa", "checkTitle": "Kontrola antyspamowa (Cloudflare Turnstile)", "checkWait": "Kontrola się ładuje.",
    "send": "Wyślij", "sending": "Wysyłanie", "sent": "Wysłano. Odpowiemy na {email}.",
    "e.email": "Wpisz jeden adres e-mail, na przykład nazwa@example.com.", "e.name": "Użyj najwyżej {max} liter w jednym wierszu.",
    "e.msg": "Napisz wiadomość.", "e.long": "Użyj najwyżej {max} liter.", "e.text": "Usuń znaki specjalne z wiadomości.",
    "e.check": "Najpierw dokończ kontrolę antyspamową.", "e.checkFail": "Kontrola antyspamowa się nie powiodła. Spróbuj jeszcze raz.",
    "e.checkLoad": "Nie udało się załadować kontroli antyspamowej. Zamiast tego napisz do nas e-mailem.",
    "e.busy": "Wysłano stąd za dużo wiadomości. Poczekaj minutę i spróbuj ponownie.",
    "e.down": "Nie udało się teraz wysłać wiadomości. Spróbuj później albo napisz do nas e-mailem.",
    "alt": "Albo napisz na:",
    "kept": "To, co wyślesz, trafia tylko do naszej skrzynki (przez Amazon SES), żeby ci odpowiedzieć. Ta strona nie przechowuje kopii. Aby usunąć wiadomość, napisz do nas.",
  },
};
/** The box's language: the page's (web/i18n.js i18nTableLang), else <html lang>, else English. */
function contactLang() {
  if (typeof i18nTableLang === "function") return i18nTableLang("CONTACT_I18N", CONTACT_I18N);
  const h = String(document.documentElement.lang || "").toLowerCase();
  return CONTACT_I18N[h] ? h : "en";
}
/** cT("e.long", {max}) in the language now; English, then the key itself, when a word is missing. */
function cT(key, vars) {
  const l = contactLang();
  let s = (Object.hasOwn(CONTACT_I18N[l] || {}, key) ? CONTACT_I18N[l][key] : undefined) ?? CONTACT_I18N.en[key] ?? key;
  if (vars) s = s.replace(/\{(\w+)\}/g, (m, k) => (k in vars ? String(vars[k]) : m));
  return s;
}
;
// /static/contact.js
// SPDX-License-Identifier: AGPL-3.0-only
// The Contact entries and the contact box (the Worker side: deploy/worker/src/contact.js; docs/CONTRACT.md "Contact").
// One code base: what shows is what GET /api/info says under features.contact. Nothing there (the local app, a copy of
// the app without that setting) = no Contact entry anywhere: a copy never sends its users to someone else's address.
// {to, box: false} = each entry is a mailto: link to that address. {to, box: true} = the entries open this box.
// The box sends with a plain fetch (no sign-in token, no cookie): the reply address, the name if given, the topic, the
// message, the page's language and release, and the spam check's token; the answer echoes none of it. The spam check is a
// frame of the Worker's origin (Turnstile's script runs there, never in this page), never of this page's own origin (an
// API on the site's host gets no frame: the box then points to the mailto: link); its token comes by postMessage, taken
// only from that frame and that origin, and is good for one try (the frame loads again after each). Nothing of the box
// is stored in this browser: no storage; the fields are emptied once the message is sent.
(function () {
  "use strict";
  // the Worker's own checks (the same rules; the Worker decides)
  const EMAIL_RE = /^(?=.{3,254}$)(?=[^@]{1,64}@)(?!.*=\?)[A-Za-z0-9!#$%&'*+/=?^_`{|}~-]+(?:\.[A-Za-z0-9!#$%&'*+/=?^_`{|}~-]+)*@(?:[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?\.)+(?:[A-Za-z]{2,63}|xn--[A-Za-z0-9-]{1,59})$/;
  // our own address (from the service's settings), as a mailto: target: the plain letters only, so it can hold no ?, & or #
  const TO_RE = /^[A-Za-z0-9._+-]{1,64}@[A-Za-z0-9.-]{3,190}$/;
  const CTRL_NAME = /[\u0000-\u001f\u007f-\u009f\u2028\u2029\u202a-\u202e\u2066-\u2069]/;
  const CTRL_TEXT = /[\u0000-\u0008\u000b-\u001f\u007f-\u009f\u2028\u2029\u202a-\u202e\u2066-\u2069]/;
  const LONE_HALF = /[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/;
  const TOKEN_RE = /^[\x21-\x7e]{1,2048}$/;
  const TOPICS = ["general", "account", "bug", "privacy", "legal"];
  const NAME_MAX = 100, MESSAGE_MAX = 5000;
  const FIELD = { email: "ct-email", name: "ct-name", msg: "ct-msg", check: "ct-check" };
  const S = { token: "", ready: false, busy: false, origin: "", off: false, timer: 0 };
  const $id = (id) => document.getElementById(id);

  /** -> null (no Contact entry), or {to, box}: from GET /api/info features.contact, in the online service only */
  function state() {
    if (typeof inCloud !== "function" || !inCloud() || typeof CLOUD === "undefined") return null;
    const c = CLOUD.f && CLOUD.f.contact;
    if (!c || typeof c !== "object" || typeof c.to !== "string" || !TO_RE.test(c.to) || !EMAIL_RE.test(c.to)) return null;
    return { to: c.to, box: c.box === true };
  }
  const mailHref = (to) => "mailto:" + to;

  /** Every Contact entry as the state says: hidden, a mailto: link, or a link that opens the box. */
  function render() {
    const s = state();
    document.querySelectorAll(".ct-entry").forEach((el) => { el.hidden = !s; });
    document.querySelectorAll("[data-contact]").forEach((a) => {
      if (!s) { a.setAttribute("href", "#"); a.removeAttribute("aria-haspopup"); return; }
      a.setAttribute("href", mailHref(s.to));
      // the bottom bar's button keeps its icon: only its word changes ("Contact us", data-ct-word="h"; web/about.js)
      const w = a.querySelector("[data-ct-word]");
      if (w) w.textContent = cT(w.getAttribute("data-ct-word")); else a.textContent = cT("entry");
      if (s.box) a.setAttribute("aria-haspopup", "dialog"); else a.removeAttribute("aria-haspopup");
    });
  }
  /** The sign-in box's link line (web/cloud.js legalLinks): " · Contact", or "" without the setting. */
  function linkHtml() {
    const s = state();
    if (!s) return "";
    return ` · <a href="${esc(mailHref(s.to))}" data-contact${s.box ? ' aria-haspopup="dialog"' : ""}>${esc(cT("entry"))}</a>`;
  }

  // ---------------------------------------------------------------- the box's words
  function texts() {
    const set = (id, key) => { const el = $id(id); if (el) el.textContent = cT(key); };
    [["ct-h2", "h"], ["ct-intro", "intro"], ["ct-email-l", "email"], ["ct-name-l", "name"], ["ct-topic-l", "topic"],
      ["ct-msg-l", "msg"], ["ct-check-l", "check"], ["ct-send", "send"], ["ct-kept", "kept"], ["ct-alt-l", "alt"],
      ["ct-check-wait", "checkWait"]].forEach(([id, key]) => set(id, key));
    $id("ct-check").title = cT("checkTitle");
    document.querySelectorAll("#ct-topic option").forEach((o) => { o.textContent = cT("t." + o.value); });
    count();
  }
  function count() {
    const l = contactLang(), n = $id("ct-msg").value.length;
    $id("ct-msg-n").textContent = cT("count", { n: n.toLocaleString(l), max: MESSAGE_MAX.toLocaleString(l) });
  }
  function empty() {
    ["ct-email", "ct-name", "ct-msg"].forEach((id) => { $id(id).value = ""; });
    $id("ct-topic").value = "general";
    count();
  }
  function fieldErr(k, key, vars) {
    const box = $id(`ct-${k}-err`), input = $id(FIELD[k]);
    if (key) {
      tSay(box, () => cT(key, vars));
      box.hidden = false;
      if (k !== "check") input.setAttribute("aria-invalid", "true");
    } else {
      box.textContent = ""; box.hidden = true;
      input.removeAttribute("aria-invalid");
    }
  }
  function status(key, vars, bad) {
    const el = $id("ct-status");
    if (!key) { el.hidden = true; el.textContent = ""; el.className = "ct-status"; return; }
    tSay(el, () => cT(key, vars));
    el.hidden = false;
    el.className = "ct-status" + (bad ? " ct-bad" : key === "sent" ? " ct-ok" : "");
  }

  // ---------------------------------------------------------------- the spam check (a frame of the Worker's origin)
  const checkUrl = (q) => apiUrl("/api/contact/check") + (q ? "?" + q : "");
  function frameLoad() {
    const f = $id("ct-check");
    S.token = ""; S.ready = false;
    clearTimeout(S.timer);
    let o = "";
    try { o = new URL(checkUrl(""), location.href).origin; } catch (e) { o = ""; }
    // never a check frame of this page's own origin (an API served on the site's host): the frame keeps allow-same-origin
    // for Turnstile, so Cloudflare's script would run in this origin, beside the keys. Then no frame: the check's line
    // says to write by e-mail, and the box's mailto: link is the way (the Worker refuses such a frame too)
    S.off = !o || o === "null" || o === location.origin;
    S.origin = S.off ? "" : o;
    f.parentElement.hidden = S.off;
    if (S.off) {
      f.setAttribute("src", "about:blank");
      $id("ct-check-wait").hidden = true;
      fieldErr("check", "e.checkLoad");
      return;
    }
    const root = document.documentElement;
    const theme = root.getAttribute("data-theme") || (typeof matchMedia === "function" && matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light");
    f.style.height = "";
    $id("ct-check-wait").hidden = false;
    f.src = checkUrl(new URLSearchParams({ origin: location.origin, lang: contactLang(), theme }).toString());
    S.timer = setTimeout(() => { if (!S.ready && !$id("contact").hidden) { $id("ct-check-wait").hidden = true; fieldErr("check", "e.checkLoad"); } }, 20000);
  }
  function frameStop() {
    clearTimeout(S.timer);
    S.token = ""; S.ready = false;
    $id("ct-check").setAttribute("src", "about:blank");
  }
  window.addEventListener("message", (e) => {
    const f = $id("ct-check");
    if (!f || !S.origin || e.source !== f.contentWindow || e.origin !== S.origin) return;
    const d = e.data;
    if (!d || typeof d !== "object" || d.wt !== "contact-check") return;
    if (typeof d.token === "string") {
      if (TOKEN_RE.test(d.token)) { S.token = d.token; fieldErr("check", ""); }
      return;
    }
    if (d.state === "ready") {
      S.ready = true; clearTimeout(S.timer);
      $id("ct-check-wait").hidden = true;
      const h = Number(d.h);
      if (h >= 50 && h <= 200) f.style.height = h + "px";
    } else if (d.state === "expired") {
      S.token = "";
    } else if (d.state === "error") {
      S.token = ""; $id("ct-check-wait").hidden = true;
      fieldErr("check", S.ready ? "e.checkFail" : "e.checkLoad");
    }
  });

  // ---------------------------------------------------------------- open, check, send
  function open() {
    const s = state();
    if (!s || !s.box) return;
    // at this page's first opening only the browser can have put anything in (a reload, Back), maybe what another person wrote;
    // later the words of somebody who isn't signed in any more go (the sign-in box over their page has a Contact link too)
    const who = CLOUD.sess ? CLOUD.user : "";
    if (!S.opened || (S.who && S.who !== who)) empty();
    S.opened = true; S.who = who;
    texts();
    Object.keys(FIELD).forEach((k) => fieldErr(k, ""));
    status("");
    $id("ct-mail").setAttribute("href", mailHref(s.to));
    $id("ct-mail").textContent = s.to;
    const em = $id("ct-email");
    if (!em.value && CLOUD.sess && typeof CLOUD.sess.email === "string") em.value = CLOUD.sess.email;
    ovOpen("contact", !!OV.open);
    frameLoad();
  }
  function fields() {
    const email = $id("ct-email").value.trim(), name = $id("ct-name").value.trim(), topic = $id("ct-topic").value;
    const message = $id("ct-msg").value.replace(/\r\n?/g, "\n").trim();
    const errs = [];
    if (!EMAIL_RE.test(email)) errs.push(["email", "e.email"]);
    if (name.length > NAME_MAX || CTRL_NAME.test(name) || LONE_HALF.test(name)) errs.push(["name", "e.name", { max: NAME_MAX }]);
    if (!message) errs.push(["msg", "e.msg"]);
    else if (message.length > MESSAGE_MAX) errs.push(["msg", "e.long", { max: MESSAGE_MAX.toLocaleString(contactLang()) }]);
    else if (CTRL_TEXT.test(message) || LONE_HALF.test(message)) errs.push(["msg", "e.text"]);
    if (!S.token) errs.push(["check", S.off ? "e.checkLoad" : "e.check"]);
    return { email, name, message, topic: TOPICS.includes(topic) ? topic : "general", errs };
  }
  // the Worker's refusals: the field it names, or the box's line
  const REFUSED = { contact_bad_email: ["email", "e.email"], contact_bad_name: ["name", "e.name", { max: NAME_MAX }],
    contact_no_message: ["msg", "e.msg"], contact_too_long: ["msg", "e.long", { max: MESSAGE_MAX }],
    body_too_large: ["msg", "e.long", { max: MESSAGE_MAX }], contact_bad_text: ["msg", "e.text"],
    contact_no_check: ["check", "e.check"], contact_check_failed: ["check", "e.checkFail"] };
  function build() {
    if (typeof CLOUD === "undefined") return "";
    const b = CLOUD.release || (CLOUD.f && CLOUD.f.crypto && CLOUD.f.crypto.build) || "";
    return typeof b === "string" ? b.slice(0, 80) : "";
  }
  async function send(ev) {
    ev.preventDefault();
    if (S.busy || !state()?.box) return;
    const f = fields();
    Object.keys(FIELD).forEach((k) => fieldErr(k, ""));
    status("");
    if (f.errs.length) {
      f.errs.forEach(([k, key, vars]) => fieldErr(k, key, vars));
      $id(FIELD[f.errs[0][0]]).focus();
      return;
    }
    const body = { email: f.email, name: f.name, topic: f.topic, message: f.message, lang: contactLang(), build: build(), token: S.token };
    S.token = ""; S.busy = true;
    $id("ct-send").disabled = true;
    status("sending");
    let r = null, d = null;
    try {
      r = await fetch(apiUrl("/api/contact"), { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body), credentials: "omit", cache: "no-store", referrerPolicy: "no-referrer" });
      d = await r.json().catch(() => null);
    } catch (e) {
      r = null;
    }
    S.busy = false;
    $id("ct-send").disabled = false;
    frameLoad();   // a token is good for one try: a new check for the next message
    if (r && r.ok && d && d.ok === true) {
      empty();
      status("sent", { email: f.email });
      return;
    }
    const code = d && typeof d.code === "string" ? d.code : "";
    if (Object.hasOwn(REFUSED, code)) {
      const [k, key, vars] = REFUSED[code];
      status("");
      fieldErr(k, key, key === "e.long" ? { max: MESSAGE_MAX.toLocaleString(contactLang()) } : vars);
      $id(FIELD[k]).focus();
      return;
    }
    status(code === "rate_limited_contact" || code === "rate_limited" ? "e.busy" : "e.down", null, true);
  }

  // ---------------------------------------------------------------- wiring
  document.addEventListener("click", (e) => {
    const a = e.target && e.target.closest ? e.target.closest("[data-contact]") : null;
    if (!a) return;
    const s = state();
    if (!s) { e.preventDefault(); return; }
    if (!s.box) return;   // the mailto: link opens the mail program
    e.preventDefault();
    open();
  });
  $id("ct-form").addEventListener("submit", send);
  $id("ct-msg").addEventListener("input", () => { count(); fieldErr("msg", ""); });
  $id("ct-email").addEventListener("input", () => fieldErr("email", ""));
  $id("ct-name").addEventListener("input", () => fieldErr("name", ""));
  $id("ct-close").onclick = () => ovClose("contact");
  $id("contact").onclick = (e) => { if (e.target.id === "contact") ovClose("contact"); };
  OV.onClose.contact = frameStop;   // (app.js: closing the box stops the check; what was typed stays until the page closes)
  window.contactRender = render;
  window.contactLinkHtml = linkHtml;
  window.contactTo = () => state()?.to || "";   // the bottom bar's "Or write to:" line (web/about.js)
  // the person changed (cloud.js cloudWipe). Somebody who writes at this moment keeps their words: the sign-in box closes this one
  // (siShow), the same person finds them again; they go when another person signs in, or opens the box before that (open)
  window.contactWipe = () => { if ($id("contact").hidden) { empty(); status(""); } };
  window.contactRelang = () => { render(); if (!$id("contact").hidden) texts(); };
  render();
})();
;
// /static/seller_line.js
// SPDX-License-Identifier: AGPL-3.0-only
// The seller's details as one line at the bottom of the Korean front page (web/ko/index.html) and of the app in Korean
// (web/index.html #ab-seller-line, web/about.js): the Korean law on online shops (전자상거래법 제10조) wants them on the
// shop's first screen, so nobody has to open or press anything to read them. On a wide screen one line, on a narrow one
// it wraps between its items, on a phone one item under the other (landing.css, about.css).
// The values come from GET /api/seller?at=front (deploy/worker/src/seller.js), never from a page file: search engines must
// not index them, and the registration number stands in no page but the terms page. Until real payments are on the answer
// is {front: false} and nothing shows; the link 사업자 정보 to the terms page's box (web/security.js) is always there.
// Values go in as text, never as markup. An answer that lacks one shows nothing at all (never half a line).
(function () {
  "use strict";
  var MAIL = "contact@willtoon.com";
  var HOST = "Cloudflare, Inc.";                                             // who hosts the site (deploy/site, deploy/worker)
  var FTC = "https://www.ftc.go.kr/bizCommPop.do?wrkr_no=";                  // the Trade Commission's page for one registration number
  var NEED = ["business", "name", "reg_no", "address", "phone"];
  var AGAIN_MS = 5000, TRIES = 2;                                            // no answer: asked once more, then left for the next load
  var S = { el: null, url: "", want: false, state: "", tries: 0 };           // state: "" · "asking" · "done" · "none"

  function item(line) {
    var el = document.createElement("span");
    el.className = "sl-it";
    if (line.childNodes.length) line.appendChild(document.createTextNode(" "));   // (a place to wrap)
    line.appendChild(el);
    return el;
  }
  function link(href, words) {
    var a = document.createElement("a");
    a.href = href;
    a.textContent = words;
    return a;
  }
  function fill(el, d) {
    var it, a, digits = d.reg_no.replace(/\D/g, "");
    el.textContent = "";
    item(el).textContent = "상호 " + d.business;
    item(el).textContent = "대표자 " + d.name;
    it = item(el);
    it.textContent = "사업자등록번호 " + d.reg_no;
    if (digits.length === 10) {
      a = link(FTC + digits, "사업자정보확인");
      a.target = "_blank";
      a.rel = "noopener noreferrer";
      it.appendChild(document.createTextNode(" ("));
      it.appendChild(a);
      it.appendChild(document.createTextNode(")"));
    }
    item(el).textContent = "주소 " + d.address;
    item(el).textContent = "전화 " + d.phone;
    it = item(el);
    it.textContent = "전자우편 ";
    it.appendChild(link("mailto:" + MAIL, MAIL));
    item(el).textContent = "호스팅서비스 제공: " + HOST;
  }
  function whole(d) {
    for (var i = 0; i < NEED.length; i++) {
      var v = d[NEED[i]];
      if (typeof v !== "string" || !v.trim() || v.length > 300) return false;
    }
    return true;
  }
  function ask() {
    S.state = "asking";
    S.tries++;
    window.fetch(S.url, { method: "GET", credentials: "omit", cache: "no-store", redirect: "error", headers: { Accept: "application/json" } })
      .then(function (r) {
        if (!r.ok) throw new Error("status " + r.status);
        return r.json();
      }).then(function (d) {
        if (!d || d.front !== true) { S.state = "none"; return; }            // real payments are not on: as before
        if (!whole(d)) throw new Error("a value is missing");
        fill(S.el, d);
        S.state = "done";
        S.el.hidden = !S.want;
      })["catch"](function () {
        S.state = S.tries < TRIES ? "" : "none";
        if (S.state === "") setTimeout(function () { if (S.want && S.state === "") ask(); }, AGAIN_MS);
      });
  }
  /** The line in `el`: `url` = the route's address, asked once per page load; "" = not here (another language, or real
   *  payments are not on): the line is hidden, and what it holds stays for the way back. */
  window.sellerLine = function (el, url) {
    if (!el) return;
    S.el = el;
    S.want = !!url;
    el.hidden = !url || S.state !== "done";
    if (!url || S.state !== "" || !window.fetch) return;
    S.url = url;
    ask();
  };
  // the front page: its line names the API's origin (deploy/RUNBOOK.md P1 writes it in; empty in a copy not yet deployed:
  // the page's own host, where nothing answers the route, so nothing shows)
  var own = document.querySelector("[data-seller-line]");
  if (own) {
    var api = (own.getAttribute("data-seller-api") || "").trim().replace(/\/+$/, "");
    if (!api || /^https?:\/\/[^\/?#\s]+$/.test(api)) window.sellerLine(own, api + "/api/seller?at=front");
  }
})();
;
// /static/about_i18n.js
// SPDX-License-Identifier: AGPL-3.0-only
// The bottom bar's words (web/about.js): its buttons, the How to use page's privacy answers (questions and answers, one set for
// the hosted site and one for the app on your own computer), the "Useful external tools" box and the import box's hint. All
// its languages in this one table, as web/contact_i18n.js (not part of the language packs); a language without a word
// shows the English one. Short words that wrap; no word is cut with "…" anywhere ("Save page as…" is the browser's own
// menu name). Places in a sentence: {agpl} = the licence's name kept on one line, {policy} = the link to Fireworks'
// privacy policy, {date} = the day the tools were checked. A sentence may hold <b>; nothing typed by a person is put in.
const ABOUT_I18N = {
  en: {
    // ---- the bar
    "bar.label": "About Willtoon",
    "bar.why": "Why Willtoon?", "bar.howto": "How to use", "bar.tools": "Useful tools", "bar.git": "GitHub", "bar.gitFull": "Source code (GitHub)",
    "bar.mailUs": "E-mail us", "bar.orWrite": "Or write to:", "bar.write": "Write to:",
    "bar.licence": "Licence (AGPL-3.0)", "bar.secpol": "Security policy",
    // ---- the import box's hint
    "hint.have": "Have a link?", "hint.see": "See useful tools",
    // ---- the boxes
    /* hosted */
    "bar.guides": "Guides",
    /* /hosted */
    "tools.h": "Useful external tools",
    /* hosted */
    "free.h": "Free tools by Willtoon", "free.other": "Other useful programs", "free.empty": "Empty the bubbles", "free.emptyL": "Get a page back with blank speech bubbles.",
    "free.page": "Translate one page", "free.pageL": "Drop in a Japanese or Korean page and get it back in English.",
    "free.convert": "Convert files (CBZ, ZIP, PDF)", "free.convertL": "Turn a CBZ, ZIP, PDF or pictures into the kind of file you need.",
    "free.letter": "Put text into bubbles", "free.letterL": "Type your own words and they fit into the speech bubble.",
    "free.cut": "Cut and join long strips", "free.cutL": "Cut a long strip into pages, or join pages into one strip.",
    /* /hosted */
    // the hosted site
    "q.see": "Who can see my pages?",
    "a.see.1": "Your pages are encrypted in your browser before they leave your device, and they stay encrypted wherever they are stored. On our side only our own job on Modal opens them, in its memory, for the one task you started: the GPU job, or, for light actions that letter no page, such as hide, show, delete, undo and redo, a small CPU task on the same host with the same key. When the task ends, it forgets them.",
    "a.see.2": "We are privacy first. The translator model (Gemma 4, the default) runs inside our own GPU job. The one exception is Hy4 Flash, a translator you can choose: your page pictures and their text then go to Fireworks' API, which processes them only for us (its no-training and no-retention commitments: {policy}).",
    "a.see.policy": "Fireworks' privacy policy",
    "q.keep": "How long do you keep my files?",
    "a.keep.1": "Not long. Your project is kept for 14 days from the day you start it; after that, it is deleted for good, with everything you uploaded. Each project shows the date it will be deleted, and you can delete it yourself sooner.",
    "q.open": "Is Willtoon really open source?",
    "a.open.1": "Yes. All the code that touches your pages is public under the {agpl} licence: this web page, the API server and the GPU job, with the encryption format and its test vectors. The page your browser gets is the repository's own files, listed with their checksums in each release, so you can check what runs.",
    "q.agent": "Can my own AI agent edit my projects?",
    "a.agent.1": "Yes, through MCP (Model Context Protocol). An AI app that speaks MCP can read a project and edit it the way you do: change a translation, fix a name on every page, resize or move lettering, add a missed text box, touch up the page with the fill and brush tools, undo and redo.",
    "a.agent.2": "Here you connect it with the 🤖 My AI Agent button. Our relay only passes each request to your open Willtoon tab, which holds your key and does the work; what your agent reads or writes passes through the relay on its way, and the relay stores none of it and logs none of it (its log line names only the kind of request and its size). What your agent reads also goes to the AI service your agent uses, under that service's terms.",
    "q.run": "Can I run Willtoon on my own computer?",
    "a.run.1": "Yes. The same app is on GitHub. On your own computer it reads, translates and letters your pages with its own models, without an account.",
    // the security answers (the hosted site): the English security page (web/security.html) in short, facts only from it
    "sec.h": "Security",
    "q.parts": "What does each part of the service see?",
    "a.parts.1": "Your browser makes the keys, encrypts your files and opens them. The web page host sees nothing of yours. Our API sees your account id, project ids, times, progress, page counts, a project's settings, the kind and encrypted size of each file, and your credits, but never your pages, their text, project names, file names, edits or any key. Storage holds encrypted files under names that say nothing about the content (a picture's name keeps its picture type), and small clear files with only numbers, codes and ids.",
    "a.parts.2": "The sign-in service holds your e-mail address, sign-in times, the page language you use, the time you confirmed that each project is deleted 14 days after you start it, the IP address and browser of each signed-in session, and the credit ledger. Sizes, counts, file kinds and times are visible to our servers. We keep no logs of your content and never train on it.",
    "q.limits": "Could you or your hosts read my pages anyway?",
    "a.limits.1": "In principle, during a task. The GPU job must see your pages to read, erase and letter them, and our GPU host (Modal) could read the memory of a running job; nobody outside can verify which code it runs. Modal keeps each sealed task up to 7 days, and whoever holds the GPU job's private key, as we and Modal's secret store do, and a copy of a task could open that project.",
    "a.limits.2": "What limits it: memory only, one project's key per task, nothing kept after the task, and the code public. Our code never opens a project outside your task, and we do not look into stored pages, so abuse is handled on reports.",
    "q.lost": "What if I forget my password?",
    "a.lost.1": "Choose a new one in Settings, in the browser where you made your projects. If that browser is gone too, your stored projects can't be opened any more (unless you saved a file for this when you signed up), and we can't restore them.",
    "a.lost.2": "Choose one that is hard to guess: someone who got into your account or our storage could try guessing it. So the app asks for at least 12 characters and refuses a weak one.",
    "q.check": "How can I check this myself?",
    "a.check.1": "The site serves the repository's own files, listed with their SHA-256 hashes in each release (the terms page, which holds the seller's registration number, by its hash only): a script in the repository (verify_site.py) downloads every file, compares it byte for byte and checks the security headers. In your browser's developer tools, an upload to the storage starts with the letters WTN1 and holds no picture; another script (verify_stored.py) checks every file stored for one of your projects.",
    "a.check.2": "The limit: a check covers what it received, at that moment. Whoever serves the page or runs the API or the job could change the code; the checks let anyone catch a changed page, but cannot stop a different page being served to one person once.",
    "q.report": "How do I report a security problem?",
    "a.report.1": "SECURITY.md in the repository says how. Good-faith research is welcome and not pursued.",
    "sec.more": "Full details, in English: {page}.",
    "sec.page": "the security page",
    // the app on your own computer
    "q.where": "Where do my pages go?",
    "a.where.1": "They stay on this computer. This app reads, translates and letters your pages here, with its own models, and out of the box it answers only this computer (127.0.0.1). The hosted site's Hy4 Flash translator is not offered here.",
    "a.where.2": "They go elsewhere only if you set that up yourself: a translator at another address in config.toml ([llm] mode = \"external\"), or your own AI agent connected to a project, which sees what it reads.",
    "q.kept": "How long are my projects kept?",
    "a.kept.1": "Until you delete them. They are in this app's data folder on your computer. The 1-day and 14-day limits are the hosted site's only.",
    "q.openOwn": "Is it really open source?",
    "a.openOwn.1": "Yes. This app is the public code from GitHub under the {agpl} licence: you can read every line that touches your pages.",
    "q.agentOwn": "Can my own AI agent edit my projects?",
    // ---- the tools box (the list of tools)
    "tools.lede": "General-purpose, open-source tools that save pictures or pages from the web to your device. Willtoon takes pictures, .zip / .cbz, .pdf and more from your device.",
    "tools.rights": "For files you have the right to use.",
    "tools.noticeH": "Notice.",
    "tools.notice": "Other people make these tools. We are not connected with them, don't recommend any of them and get nothing for them. Use them only for pages you are allowed to use, and follow each website's rules and the law: that is your responsibility. Willtoon works only with the files you add and fetches nothing for you. Checked on {date}; tools can change, so read their own pages before installing.",
    "tools.noticeOwn": "These are independent, open-source tools made by other people. We are not affiliated with them, we do not endorse them, and we receive nothing from them. Use them only for pages and pictures you have the right to use; you are responsible for how you use them and for following each website's terms and the law. Willtoon works with the files you import, wherever they come from, and these tools are not part of it. Each tool was checked on {date} (open-source licence, maintained, official page); tools can change after that, so read their own pages before installing.",
    "tools.checked": "Checked on {date}. No tool here pays us or is paid by us.",
    "g.browser": "Your browser (nothing to install)", "g.ext": "Browser extensions", "g.desktop": "Desktop app",
    "g.cli": "Command line", "g.phone": "Phones",
    "k.browser": "browser feature", "k.ffExt": "Firefox extension (also on Android)", "k.ext3": "Firefox, Chrome and Edge extension",
    "k.desktop": "desktop app", "k.cli": "command line", "k.phone": "phone",
    "t.browser.name": "Your browser's own “Save page as…”",
    "t.browser.line": "Every browser can save a page with its pictures (Save page as…), or a single picture (right-click → Save image as). In Safari, save the pictures one by one.",
    "t.browser.meta": "Every desktop browser", "t.browser.link": "Chrome help",
    "t.picka.line": "A browser extension that saves the pictures of the open tab, one by one or together as a ZIP file.",
    "t.picka.fact": "When you save many at once, choose ZIP in the add-on's options: the import box takes .zip, not .tar.",
    "t.picka.meta": "Firefox (desktop and Android)",
    "t.dai.line": "A browser extension that lists the pictures of the open page, filters them by size or type, and saves them as a ZIP file.",
    "t.dai.fact": "Opens its author's web page after install and after some updates (you can turn this off in its options).",
    "t.httrack.line": "A desktop program that copies web pages, with their pictures, to a folder for offline reading.",
    "t.gallerydl.line": "A command-line program that downloads the pictures of a web gallery or collection to a folder.",
    "t.wget.line": "A command-line program that downloads files from the web, including a page and the pictures it shows.",
    "t.android.name": "Android",
    "t.android.line": "Firefox with the Image Picka extension, or long-press a picture to save it. Then choose the pictures in the import box.",
    "t.ios.name": "iPhone and iPad",
    "t.ios.line": "Long-press a picture → Save to Photos or Save to Files. Then choose the pictures in the import box.",
    "t.ios.meta": "Built in; no other tool is listed",
    "m.os3": "Windows, macOS, Linux", "m.open": "Open source: {lic}", "m.ffstore": "Firefox add-ons", "m.chrome": "Chrome Web Store",
    // 🤖 how to connect your own AI agent (Why Willtoon? answers)
    "a.agent.ask": "To connect it, just ask your AI agent to connect to Willtoon: open 🤖 My AI Agent, make an address and give it to your agent. If it asks how, copy the ready sentence there.",
    "a.agent.chat": "Chat apps such as Claude and ChatGPT add the address in their own settings; “Set it up by hand” shows where, and the lines for each app.",
    "a.agentOwn.ask": "Yes, through MCP (Model Context Protocol). Just ask your AI agent to connect to Willtoon. If it asks how, copy the ready sentence from ⚙ Settings → Agent connection.",
    "a.agentOwn.desk": "Claude Desktop and the ChatGPT desktop app add it in their own settings; “Set it up by hand” there shows where, and the lines for each app, with this computer's folder filled in.",
    "a.agentOwn.can": "Your agent can read and edit a project the way you do, and also start, stop and export projects. What your agent reads also goes to the AI service your agent uses, under that service's terms.",
  },
  ja: {
    "bar.label": "Willtoonについて",
    "bar.why": "Willtoonを選ぶ理由",
    "bar.howto": "使い方",
    "bar.tools": "便利なツール",
    "bar.git": "GitHub",
    "bar.gitFull": "ソースコード（GitHub）",
    "bar.mailUs": "メールで連絡",
    "bar.orWrite": "または次のアドレスへ：",
    "bar.write": "連絡先：",
    "bar.licence": "ライセンス（AGPL-3.0）",
    "bar.secpol": "セキュリティポリシー",
    "hint.have": "リンクをお持ちですか？",
    "hint.see": "便利なツールを見る",
    /* hosted */
    "bar.guides": "ガイド",
    /* /hosted */
    "tools.h": "外部の便利なツール",
    /* hosted */
    "free.h": "Willtoonの無料ツール", "free.other": "その他の便利なツール", "free.empty": "吹き出しを空にする", "free.emptyL": "吹き出しを空にしたページを受け取れます。",
    "free.page": "1ページを翻訳", "free.pageL": "日本語か韓国語の漫画を1ページ入れると、英語で返ってきます。",
    "free.convert": "ファイル変換（CBZ・ZIP・PDF）", "free.convertL": "CBZ・ZIP・PDFや画像を、必要な形式のファイルに変換します。",
    "free.letter": "吹き出しに文字を入れる", "free.letterL": "好きな文字を入力すると、吹き出しに収まります。",
    "free.cut": "長い画像を切る・つなげる", "free.cutL": "長い画像をページに分けたり、ページを1枚につなげたりできます。",
    /* /hosted */
    "q.see": "ページは誰が見られますか？",
    "a.see.1": "ページは端末を出る前にブラウザで暗号化され、どこに保管されても暗号化されたままです。こちら側でページを開くのは、Modal 上の当社自身のジョブだけです。あなたが開始した一つの処理のあいだ、そのメモリの中でだけ開きます。開くのはGPUジョブ、または非表示・表示・削除・元に戻す・やり直すなど、ページに文字入れをしない軽い操作の場合は、同じホスト上で同じ鍵を使う小さなCPUタスクです。処理が終わると、ページは忘れられます。",
    "a.see.2": "プライバシーを第一に考えています。翻訳モデル（初期設定のGemma 4）は当社のGPUジョブの中で動きます。例外は、選択できる翻訳モデルのHy4 Flashだけです。Hy4 Flashを選ぶと、ページの画像とその文字がFireworksのAPIに送られ、Fireworksは当社のためだけにそれらを処理します（学習に使わない・保持しないという約束：{policy}）。",
    "a.see.policy": "Fireworksのプライバシーポリシー",
    "q.keep": "ファイルはどれくらい保存されますか？",
    "a.keep.1": "長くはありません。プロジェクトは開始日から14⁠日間保管され、その後はアップロードしたファイルもすべて完全に削除されます。各プロジェクトに削除される日付が表示され、それより早くご自身で削除することもできます。",
    "q.open": "Willtoonは本当にオープンソースですか？",
    "a.open.1": "はい。ページに触れるコードはすべて{agpl}ライセンスで公開されています。このウェブページ、APIサーバー、GPUジョブ、そして暗号化の形式とそのテストベクターです。ブラウザが受け取るページはリポジトリのファイルそのもので、リリースごとにチェックサムが一覧になっているので、動いているものを確かめられます。",
    "q.agent": "自分のAIエージェントでプロジェクトを編集できますか？",
    "a.agent.1": "はい、MCP（Model Context Protocol）を通して使えます。MCPに対応したAIアプリは、あなたと同じようにプロジェクトを読み、編集できます。翻訳の変更、全ページでの名前の修正、写植のサイズ変更や移動、見落としたテキスト枠の追加、塗りつぶしとブラシでのページの手直し、元に戻す・やり直しなどです。",
    "a.agent.2": "ここでは「🤖 自分のAIエージェント」ボタンで接続します。当社の中継は、開いているWilltoonのタブに各リクエストを渡すだけで、鍵の保持と実際の作業はそのタブが行います。エージェントが読み書きした内容は途中で中継を通りますが、中継はそれを保存も記録もしません（ログにはリクエストの種類とサイズだけが残ります）。エージェントが読んだ内容は、エージェントが使うAIサービスにも、そのサービスの規約に従って渡ります。",
    "q.run": "自分のパソコンでWilltoonを動かせますか？",
    "a.run.1": "はい。同じアプリがGitHubにあります。ご自身のパソコンでは、アカウントなしで、アプリ自身のモデルを使ってページを読み取り、翻訳し、写植します。",
    "sec.h": "セキュリティ",
    "q.parts": "サービスの各部分には何が見えますか？",
    "a.parts.1": "ブラウザが鍵を作り、ファイルを暗号化し、開きます。ウェブページのホストには、あなたのデータは何も見えません。当社のAPIに見えるのは、アカウントID、プロジェクトID、時刻、進み具合、ページ数、プロジェクトの設定、各ファイルの種類と暗号化後のサイズ、そしてクレジットですが、ページ、その文字、プロジェクト名、ファイル名、編集内容、鍵は一切見えません。ストレージにあるのは、中身を示さない名前の暗号化ファイル（画像の名前には画像の種類が残ります）と、数字・コード・IDだけの小さな平文ファイルです。",
    "a.parts.2": "ログインサービスが保持するのは、メールアドレス、ログイン時刻、使っているページの言語、各プロジェクトが開始から14日後に削除されることを確認した時刻、ログイン中の各セッションのIPアドレスとブラウザ、そしてクレジットの台帳です。サイズ、数、ファイルの種類、時刻は当社のサーバーから見えます。内容のログは残さず、学習にも使いません。",
    "q.limits": "それでも、運営側やホスト先がページを読めてしまうのでは？",
    "a.limits.1": "理論上は、処理の最中なら読めます。GPUジョブはページを読み取り、消去し、写植するために中身を見る必要があり、当社のGPUホスト（Modal）は実行中のジョブのメモリを読めます。どのコードが動いているかを、外部から確認することはできません。Modalは封をした依頼を最長7日間保存します。GPUジョブの秘密鍵（当社とModalのシークレットストアが保持しています）と依頼のコピーの両方を手にすれば、そのプロジェクトを開けます。",
    "a.limits.2": "それを制限するのは、メモリの中だけで扱うこと、処理ごとに一つのプロジェクトの鍵だけを使うこと、処理後は何も残さないこと、そしてコードの公開です。当社のコードは、あなたの処理以外のプロジェクトを開くことはなく、保管されたページの中身を見ることもしません。そのため、不正は通報を受けて対応します。",
    "q.lost": "パスワードを忘れたらどうなりますか？",
    "a.lost.1": "プロジェクトを作ったブラウザで設定を開き、新しいパスワードを決めてください。そのブラウザもない場合、保存したプロジェクトはもう開けず（登録時にそのためのファイルを保存していた場合を除きます）、当社でも復元できません。",
    "a.lost.2": "推測されにくいパスワードにしてください。誰かがアカウントや当社のストレージに入り込んだ場合、パスワードを推測しようとするおそれがあります。そのため、12文字以上が必要で、弱いものは受け付けません。",
    "q.check": "自分で確かめるにはどうすればいいですか？",
    "a.check.1": "サイトが配信するのはリポジトリそのもののファイルで、リリースごとに SHA-256 ハッシュとともに一覧にしています（販売者の登録番号が記載された利用規約ページはハッシュのみです）。リポジトリのスクリプト（verify_site.py）がすべてのファイルをダウンロードして 1 バイトずつ比較し、セキュリティヘッダーも確認します。ブラウザの開発者ツールで見ると、ストレージへのアップロードは WTN1 の文字で始まり、画像は含まれていません。別のスクリプト（verify_stored.py）は、あなたのプロジェクトの一つに保存されたすべてのファイルを確認します。",
    "a.check.2": "限界：確認できるのは、その時点で受け取ったものだけです。ページを配信する者や、API やジョブを動かす者はコードを変えられます。確認によって誰でも変更されたページを見つけられますが、ある一人にだけ一度別のページを配信することは防げません。",
    "q.report": "セキュリティ上の問題はどう報告すればいいですか？",
    "a.report.1": "方法はリポジトリのSECURITY.mdに書いてあります。善意の調査は歓迎し、責任を問いません。",
    "sec.more": "詳細は英語の{page}にあります。",
    "sec.page": "セキュリティのページ",
    "q.where": "ページはどこに送られますか？",
    "a.where.1": "このパソコンの中にとどまります。このアプリは自身のモデルを使ってここでページを読み取り、翻訳し、写植します。初期設定ではこのパソコン（127.0.0.1）にしか応答しません。ホスト版の翻訳モデルHy4 Flashはここでは提供されません。",
    "a.where.2": "ほかへ送られるのは、ご自身で設定した場合だけです。config.tomlで別のアドレスの翻訳モデルを指定した場合（[llm] mode = \"external\"）、またはプロジェクトに接続したご自身のAIエージェント（読んだ内容を参照します）です。",
    "q.kept": "プロジェクトはどれくらい保存されますか？",
    "a.kept.1": "削除するまで保存されます。お使いのパソコンにあるこのアプリのデータフォルダーに入っています。1日と14日の期限は、ホスト版だけのものです。",
    "q.openOwn": "本当にオープンソースですか？",
    "a.openOwn.1": "はい。このアプリはGitHubの公開コードそのもので、{agpl}ライセンスです。ページに触れるコードは1行残らず読めます。",
    "q.agentOwn": "自分のAIエージェントでプロジェクトを編集できますか？",
    "tools.lede": "ウェブの画像やページを端末に保存する、汎用のオープンソースツールです。Willtoonは、端末から画像、.zip / .cbz、.pdfなどを取り込みます。",
    "tools.rights": "利用する権利のあるファイル向けです。",
    "tools.noticeH": "ご注意。",
    "tools.notice": "ほかの人が作ったツールです。当社はこれらと関係がなく、推奨もせず、対価も受け取っていません。使用が許可されているページにだけ使い、各サイトの規則と法律を守ってください。その責任はご利用者にあります。Willtoonが扱うのは追加したファイルだけで、代わりに取得することはありません。{date}に確認しました。ツールは変わることがあるので、インストール前に各ページをお読みください。",
    "tools.noticeOwn": "これらは他の人が作った独立したオープンソースツールです。当社は提携しておらず、推奨もせず、何も受け取っていません。利用する権利のあるページや画像にだけお使いください。使い方と、各ウェブサイトの規約や法律の順守は、ご自身の責任です。Willtoonは、どこから入手したかに関わらず、取り込んだファイルを使って動作し、これらのツールはその一部ではありません。各ツールは{date}に確認しました（オープンソースのライセンス、更新されていること、公式ページ）。その後変わることもあるので、インストール前に各ツールのページをお読みください。",
    "tools.checked": "{date}に確認しました。ここにあるツールとの間で金銭のやり取りはありません。",
    "g.browser": "お使いのブラウザ（インストール不要）",
    "g.ext": "ブラウザ拡張機能",
    "g.desktop": "デスクトップアプリ",
    "g.cli": "コマンドライン",
    "g.phone": "スマートフォン",
    "k.browser": "ブラウザの機能",
    "k.ffExt": "Firefox拡張機能（Androidでも使えます）",
    "k.ext3": "Firefox、Chrome、Edgeの拡張機能",
    "k.desktop": "デスクトップアプリ",
    "k.cli": "コマンドライン",
    "k.phone": "スマートフォン",
    "t.browser.name": "ブラウザ標準の「名前を付けて保存…」",
    "t.browser.line": "どのブラウザでも、ページを画像ごと保存したり（「名前を付けて保存…」）、画像1枚を保存したり（右クリック →「名前を付けて画像を保存…」）できます。Safariでは、画像を1枚ずつ保存してください。",
    "t.browser.meta": "すべてのデスクトップブラウザ",
    "t.browser.link": "Chromeヘルプ",
    "t.picka.line": "開いているタブの画像を、1枚ずつ、またはZIPファイルにまとめて保存するブラウザ拡張機能です。",
    "t.picka.fact": "一度にたくさん保存するときは拡張機能のオプションでZIPを選んでください。取り込み欄は.zipに対応しており、.tarには対応していません。",
    "t.picka.meta": "Firefox（デスクトップとAndroid）",
    "t.dai.line": "開いているページの画像を一覧にし、サイズや種類で絞り込んで、ZIPファイルとして保存するブラウザ拡張機能です。",
    "t.dai.fact": "インストール後と一部の更新後に、作者のウェブページを開きます（オプションでオフにできます）。",
    "t.httrack.line": "ウェブページを画像ごとフォルダーにコピーして、オフラインで読めるようにするデスクトッププログラムです。",
    "t.gallerydl.line": "ウェブギャラリーやコレクションの画像をフォルダーにダウンロードするコマンドラインプログラムです。",
    "t.wget.line": "ウェブからファイルをダウンロードするコマンドラインプログラムです。ページと、そこに表示される画像もダウンロードできます。",
    "t.android.name": "Android",
    "t.android.line": "FirefoxにImage Picka拡張機能を入れるか、画像を長押しして保存します。そのあと、取り込み欄で画像を選んでください。",
    "t.ios.name": "iPhoneとiPad",
    "t.ios.line": "画像を長押し →「“写真”に保存」または「“ファイル”に保存」。そのあと、取り込み欄で画像を選んでください。",
    "t.ios.meta": "標準機能です。ほかのツールは載せていません",
    "m.os3": "Windows、macOS、Linux",
    "m.open": "オープンソース：{lic}",
    "m.ffstore": "Firefoxアドオン",
    "m.chrome": "Chromeウェブストア",
    // 🤖 how to connect your own AI agent (Why Willtoon? answers)
    "a.agent.ask": "接続するには、AIエージェントに Willtoon への接続を頼むだけです。🤖 自分のAIエージェント を開いてアドレスを作成し、エージェントに渡してください。やり方を聞かれたら、そこにある文をコピーしてください。",
    "a.agent.chat": "Claude や ChatGPT などのチャットアプリは、それぞれの設定でアドレスを追加します。場所やアプリごとのコマンド行は「手動で設定する」で確認できます。",
    "a.agentOwn.ask": "はい、MCP（Model Context Protocol）経由でできます。AIエージェントに Willtoon に接続するよう頼むだけです。やり方を聞かれたら、⚙ 設定 → エージェント接続 にある文をコピーしてください。",
    "a.agentOwn.desk": "Claude Desktop や ChatGPT デスクトップアプリは、それぞれの設定で追加します。「手動で設定する」に場所とアプリごとのコマンド行があり、このパソコンのフォルダーも入力済みです。",
    "a.agentOwn.can": "エージェントはあなたと同じようにプロジェクトを読み書きでき、開始・停止・書き出しも行えます。エージェントが読み取った内容は、そのエージェントが使うAIサービスの規約のもとで送信されます。",
  },
  ko: {
    "bar.label": "Willtoon 소개",
    "bar.why": "왜 Willtoon일까요?",
    "bar.howto": "사용법",
    "bar.tools": "유용한 도구",
    "bar.git": "GitHub",
    "bar.gitFull": "소스 코드(GitHub)",
    "bar.mailUs": "이메일 보내기",
    "bar.orWrite": "또는 여기로 보내세요:",
    "bar.write": "보낼 곳:",
    "bar.licence": "라이선스(AGPL-3.0)",
    "bar.secpol": "보안 정책",
    "hint.have": "링크가 있나요?",
    "hint.see": "유용한 도구 보기",
    /* hosted */
    "bar.guides": "가이드",
    /* /hosted */
    "tools.h": "유용한 외부 도구",
    /* hosted */
    "free.h": "Willtoon 무료 도구", "free.other": "그 밖의 유용한 프로그램", "free.empty": "말풍선 비우기", "free.emptyL": "말풍선을 비운 페이지를 받을 수 있어요.",
    "free.page": "한 페이지 번역하기", "free.pageL": "일본어나 한국어 만화 한 페이지를 넣으면 영어로 바꿔 드려요.",
    "free.convert": "파일 변환 (CBZ, ZIP, PDF)", "free.convertL": "CBZ, ZIP, PDF나 이미지를 원하는 파일 형식으로 바꿀 수 있어요.",
    "free.letter": "말풍선에 글자 넣기", "free.letterL": "원하는 말을 적으면 말풍선 안에 알맞게 들어가요.",
    "free.cut": "긴 이미지 자르고 붙이기", "free.cutL": "긴 이미지를 페이지별로 자르거나 여러 페이지를 하나로 붙일 수 있어요.",
    /* /hosted */
    "q.see": "내 페이지는 누가 볼 수 있나요?",
    "a.see.1": "페이지는 기기를 떠나기 전에 브라우저에서 암호화되고, 어디에 보관되든 암호화된 상태로 유지돼요. 저희 쪽에서 페이지를 여는 것은 Modal에서 실행되는 저희 작업뿐이에요. 사용자가 시작한 그 한 작업 동안, 그 작업의 메모리 안에서만 열어요. GPU 작업이거나, 숨기기·보이기·삭제·실행 취소·다시 실행처럼 페이지에 글자를 넣지 않는 가벼운 동작을 할 때는 같은 호스트에서 같은 키를 쓰는 작은 CPU 작업이에요. 작업이 끝나면 바로 지워져요.",
    "a.see.2": "저희는 개인정보 보호를 가장 먼저 생각해요. 번역 모델(기본값 Gemma 4)은 저희 GPU 작업 안에서 실행돼요. 유일한 예외는 선택할 수 있는 번역 모델인 Hy4 Flash예요. Hy4 Flash를 선택하면 페이지 그림과 글자가 Fireworks의 API로 전송되며, Fireworks는 저희만을 위해 이를 처리해요(학습에 쓰지 않고 보관하지 않겠다는 약속: {policy}).",
    "a.see.policy": "Fireworks의 개인정보 처리방침",
    "q.keep": "파일은 얼마나 보관하나요?",
    "a.keep.1": "오래 보관하지 않아요. 프로젝트는 시작한 날부터 14⁠일 동안 보관되고, 그 뒤에는 업로드한 모든 파일과 함께 영구 삭제돼요. 프로젝트마다 삭제될 날짜가 표시되고, 그보다 일찍 직접 삭제할 수도 있어요.",
    "q.open": "Willtoon은 정말 오픈소스인가요?",
    "a.open.1": "네. 내 페이지를 다루는 모든 코드가 {agpl} 라이선스로 공개돼 있어요. 이 웹 페이지, API 서버, GPU 작업, 그리고 암호화 형식과 테스트 벡터까지요. 브라우저가 받는 페이지는 저장소의 파일 그대로이고, 릴리스마다 체크섬과 함께 기재돼 있어서 무엇이 실행되는지 직접 확인할 수 있어요.",
    "q.agent": "내 AI 에이전트가 프로젝트를 편집할 수 있나요?",
    "a.agent.1": "네, MCP(Model Context Protocol)를 통해서요. MCP를 지원하는 AI 앱은 프로젝트를 읽고, 내가 하는 것처럼 편집할 수 있어요. 번역 바꾸기, 모든 페이지의 이름 고치기, 식자 크기 조절과 위치 이동, 놓친 텍스트 상자 추가, 채우기와 붓 도구로 페이지 손보기, 실행 취소와 다시 실행까지요.",
    "a.agent.2": "여기서는 🤖 내 AI 에이전트 버튼으로 연결해요. 저희 중계 서버는 각 요청을 열려 있는 내 Willtoon 탭에 전달하기만 하고, 내 키를 가진 그 탭이 실제 작업을 해요. 에이전트가 읽거나 쓰는 내용은 전달 과정에서 중계 서버를 지나가지만, 중계 서버는 이를 저장하거나 로그에 남기지 않아요(로그에는 요청의 종류와 크기만 남아요). 에이전트가 읽은 내용은 에이전트가 사용하는 AI 서비스로도 전송되며, 그 서비스의 약관을 따라요.",
    "q.run": "내 컴퓨터에서 Willtoon을 실행할 수 있나요?",
    "a.run.1": "네. 같은 앱이 GitHub에 있어요. 내 컴퓨터에서는 계정 없이, 앱에 들어 있는 모델로 페이지를 읽고 번역하고 식자해요.",
    "sec.h": "보안",
    "q.parts": "서비스의 각 부분에서는 무엇을 볼 수 있나요?",
    "a.parts.1": "브라우저가 키를 만들고, 파일을 암호화하고, 열어요. 웹페이지 호스트는 내 정보를 아무것도 볼 수 없어요. 저희 API는 계정 ID, 프로젝트 ID, 시각, 진행 상황, 페이지 수, 프로젝트 설정, 각 파일의 종류와 암호화된 크기, 크레딧을 볼 수 있지만, 페이지, 그 안의 글, 프로젝트 이름, 파일 이름, 편집 내용, 키는 전혀 볼 수 없어요. 저장소에는 내용을 알 수 없는 이름의 암호화된 파일(그림 파일 이름에는 그림 형식이 남아요)과, 숫자·코드·ID만 담은 작은 평문 파일이 보관돼요.",
    "a.parts.2": "로그인 서비스는 이메일 주소, 로그인 시각, 사용 중인 페이지 언어, 각 프로젝트가 시작 14일 후 삭제된다는 점을 확인한 시각, 로그인된 각 세션의 IP 주소와 브라우저, 크레딧 내역을 보관해요. 크기, 개수, 파일 종류, 시각은 저희 서버에서 볼 수 있어요. 내용에 대한 로그는 남기지 않고, 그 내용으로 학습하지도 않아요.",
    "q.limits": "그래도 Willtoon이나 호스트가 내 페이지를 읽을 수 있나요?",
    "a.limits.1": "원칙적으로는 작업 중에 가능해요. GPU 작업은 페이지를 읽고, 지우고, 식자하려면 페이지를 봐야 하고, 저희 GPU 호스트(Modal)는 실행 중인 작업의 메모리를 읽을 수 있어요. 어떤 코드가 실행되는지 외부에서는 확인할 수 없어요. Modal은 봉인된 작업 요청을 최대 7일 보관해요. GPU 작업의 비공개 키를 가진 쪽(저희와 Modal의 비밀 저장소가 여기에 해당해요)이 작업 요청의 사본까지 얻으면 그 프로젝트를 열 수 있어요.",
    "a.limits.2": "이를 제한하는 장치는 메모리 안에서만 처리하기, 작업마다 프로젝트 하나의 키만 쓰기, 작업이 끝난 뒤에는 아무것도 남기지 않기, 코드 공개예요. 저희 코드는 해당 작업 외의 프로젝트를 열지 않고, 저희는 저장된 페이지를 들여다보지 않아요. 그래서 남용은 신고를 받아 처리해요.",
    "q.lost": "비밀번호를 잊어버리면 어떻게 되나요?",
    "a.lost.1": "프로젝트를 만든 브라우저에서 설정을 열고 새 비밀번호를 정하면 돼요. 그 브라우저도 없다면 저장된 프로젝트를 더는 열 수 없고(가입할 때 이런 경우를 위한 파일을 저장해 두었다면 예외예요), 저희도 복구해 드릴 수 없어요.",
    "a.lost.2": "짐작하기 어려운 비밀번호로 정하세요. 누군가 내 계정이나 저희 저장소에 들어오면 비밀번호를 맞혀 보려 할 수 있어요. 그래서 12자 이상이어야 하고 약한 비밀번호는 받지 않아요.",
    "q.check": "직접 확인하려면 어떻게 하나요?",
    "a.check.1": "사이트는 저장소의 파일 그대로를 제공하고, 릴리스마다 SHA-256 해시와 함께 목록으로 올려요(판매자 등록번호가 담긴 약관 페이지는 해시만 올려요). 저장소의 스크립트(verify_site.py)가 모든 파일을 내려받아 바이트 단위로 비교하고 보안 헤더도 확인해요. 브라우저 개발자 도구에서 보면 저장소로 올라가는 파일은 WTN1이라는 글자로 시작하고 그림은 들어 있지 않아요. 다른 스크립트(verify_stored.py)는 내 프로젝트 하나에 저장된 모든 파일을 확인해요.",
    "a.check.2": "한계: 확인은 그 순간에 받은 내용만 검증해요. 페이지를 제공하거나 API나 작업을 실행하는 쪽에서 코드를 바꿀 수 있어요. 확인을 통해 누구나 바뀐 페이지를 발견할 수 있지만, 한 사람에게만 한 번 다른 페이지를 보내는 것까지는 막지 못해요.",
    "q.report": "보안 문제는 어떻게 신고하나요?",
    "a.report.1": "방법은 저장소의 SECURITY.md에 나와 있어요. 선의의 연구는 환영하며 책임을 묻지 않아요.",
    "sec.more": "자세한 내용은 영문 {page}에서 확인하세요.",
    "sec.page": "보안 페이지",
    "q.where": "내 페이지는 어디로 가나요?",
    "a.where.1": "이 컴퓨터 안에 머물러요. 이 앱은 자체 모델로 여기서 페이지를 읽고 번역하고 식자하며, 기본 설정에서는 이 컴퓨터(127.0.0.1)에만 응답해요. 호스팅 사이트의 Hy4 Flash 번역 모델은 여기서는 제공하지 않아요.",
    "a.where.2": "직접 설정한 경우에만 다른 곳으로 가요. config.toml에서 다른 주소의 번역 모델을 지정했거나([llm] mode = \"external\"), 프로젝트에 내 AI 에이전트를 연결한 경우예요(에이전트는 읽은 내용을 봐요).",
    "q.kept": "프로젝트는 얼마나 보관되나요?",
    "a.kept.1": "삭제할 때까지요. 내 컴퓨터의 이 앱 데이터 폴더에 있어요. 1일과 14일 제한은 호스팅 사이트에만 있어요.",
    "q.openOwn": "정말 오픈소스인가요?",
    "a.openOwn.1": "네. 이 앱은 {agpl} 라이선스로 GitHub에 공개된 코드 그대로예요. 내 페이지를 다루는 코드는 한 줄도 빠짐없이 읽을 수 있어요.",
    "q.agentOwn": "내 AI 에이전트가 프로젝트를 편집할 수 있나요?",
    "tools.lede": "웹의 그림이나 페이지를 내 기기에 저장해 주는 범용 오픈소스 도구예요. Willtoon은 내 기기에서 그림, .zip / .cbz, .pdf 등을 가져와요.",
    "tools.rights": "사용할 권리가 있는 파일용이에요.",
    "tools.noticeH": "안내.",
    "tools.notice": "다른 사람들이 만든 도구예요. 저희는 이 도구들과 관련이 없고, 추천하지도 않으며, 대가를 받지도 않아요. 사용이 허용된 페이지에만 쓰고, 각 웹사이트의 규칙과 법을 지켜 주세요. 그 책임은 사용하는 분에게 있어요. Willtoon은 직접 추가한 파일만 다루고, 대신 가져오지 않아요. {date}에 확인했어요. 도구는 바뀔 수 있으니 설치하기 전에 해당 페이지를 읽어 보세요.",
    "tools.noticeOwn": "이 도구들은 다른 사람들이 만든 독립적인 오픈소스 도구예요. 저희는 이들과 제휴하지 않고, 보증하지 않으며, 이들로부터 아무것도 받지 않아요. 사용할 권리가 있는 페이지와 그림에만 쓰세요. 도구를 어떻게 쓰는지, 각 웹사이트의 약관과 법을 지키는지는 사용자 책임이에요. Willtoon은 어디서 왔든 가져온 파일로 작동하고, 이 도구들은 그 일부가 아니에요. 각 도구는 {date}에 확인했어요(오픈소스 라이선스, 유지·관리 여부, 공식 페이지). 그 뒤에 바뀔 수 있으니 설치하기 전에 각 도구의 공식 페이지를 읽어 보세요.",
    "tools.checked": "{date}에 확인했어요. 여기 있는 도구는 저희에게 돈을 내지도, 저희에게서 돈을 받지도 않아요.",
    "g.browser": "내 브라우저(설치할 것 없음)",
    "g.ext": "브라우저 확장 프로그램",
    "g.desktop": "데스크톱 앱",
    "g.cli": "명령줄",
    "g.phone": "휴대폰",
    "k.browser": "브라우저 기능",
    "k.ffExt": "Firefox 확장 프로그램(Android에서도 가능)",
    "k.ext3": "Firefox, Chrome, Edge 확장 프로그램",
    "k.desktop": "데스크톱 앱",
    "k.cli": "명령줄",
    "k.phone": "휴대폰",
    "t.browser.name": "브라우저 자체의 “다른 이름으로 저장…”",
    "t.browser.line": "모든 브라우저는 페이지를 그림과 함께 저장하거나(다른 이름으로 저장…), 그림 한 장을 저장할 수 있어요(오른쪽 클릭 → 이미지를 다른 이름으로 저장…). Safari에서는 그림을 한 장씩 저장하세요.",
    "t.browser.meta": "모든 데스크톱 브라우저",
    "t.browser.link": "Chrome 도움말",
    "t.picka.line": "열려 있는 탭의 그림을 한 장씩, 또는 ZIP 파일로 한꺼번에 저장하는 브라우저 확장 프로그램이에요.",
    "t.picka.fact": "한꺼번에 많이 저장할 때는 확장 프로그램 옵션에서 ZIP을 고르세요. 가져오기 상자는 .zip은 받고 .tar는 받지 않아요.",
    "t.picka.meta": "Firefox(데스크톱과 Android)",
    "t.dai.line": "열려 있는 페이지의 그림을 목록으로 보여 주고, 크기나 종류로 걸러서 ZIP 파일로 저장하는 브라우저 확장 프로그램이에요.",
    "t.dai.fact": "설치한 뒤와 일부 업데이트 뒤에 제작자의 웹 페이지를 열어요(옵션에서 끌 수 있어요).",
    "t.httrack.line": "웹 페이지를 그림과 함께 폴더에 복사해서 오프라인으로 볼 수 있게 하는 데스크톱 프로그램이에요.",
    "t.gallerydl.line": "웹 갤러리나 모음의 그림을 폴더로 내려받는 명령줄 프로그램이에요.",
    "t.wget.line": "웹에서 파일을 내려받는 명령줄 프로그램이에요. 페이지와 거기 보이는 그림도 내려받을 수 있어요.",
    "t.android.name": "Android",
    "t.android.line": "Firefox에 Image Picka 확장 프로그램을 설치하거나, 그림을 길게 눌러 저장하세요. 그다음 가져오기 상자에서 그림을 고르세요.",
    "t.ios.name": "iPhone과 iPad",
    "t.ios.line": "그림을 길게 누르기 → 사진에 저장 또는 파일에 저장. 그다음 가져오기 상자에서 그림을 고르세요.",
    "t.ios.meta": "기본 기능이에요. 다른 도구는 목록에 없어요.",
    "m.os3": "Windows, macOS, Linux",
    "m.open": "오픈소스: {lic}",
    "m.ffstore": "Firefox 부가 기능",
    "m.chrome": "Chrome 웹 스토어",
    // 🤖 how to connect your own AI agent (Why Willtoon? answers)
    "a.agent.ask": "연결하려면 AI 에이전트에게 Willtoon에 연결해 달라고 말하기만 하면 돼요. 🤖 내 AI 에이전트를 열어 주소를 만들고 에이전트에게 알려 주세요. 방법을 물으면 거기 있는 문장을 복사하세요.",
    "a.agent.chat": "Claude나 ChatGPT 같은 채팅 앱은 각 앱 설정에서 주소를 추가해요. “직접 설정하기”에서 위치와 앱별 한 줄 명령을 볼 수 있어요.",
    "a.agentOwn.ask": "네, MCP(Model Context Protocol)로 가능해요. AI 에이전트에게 Willtoon에 연결해 달라고 말하기만 하면 돼요. 방법을 물으면 ⚙ 설정 → 에이전트 연결에 있는 문장을 복사하세요.",
    "a.agentOwn.desk": "Claude Desktop과 ChatGPT 데스크톱 앱은 각 앱 설정에서 추가해요. 거기의 “직접 설정하기”에서 위치와 이 컴퓨터 폴더가 채워진 앱별 명령을 볼 수 있어요.",
    "a.agentOwn.can": "에이전트는 나처럼 프로젝트를 읽고 편집할 수 있으며, 시작·중지·내보내기도 할 수 있어요. 에이전트가 읽은 내용은 해당 AI 서비스의 약관에 따라 그 서비스로 전달돼요.",
  },
  es: {
    "bar.label": "Acerca de Willtoon",
    "bar.why": "¿Por qué Willtoon?",
    "bar.howto": "Cómo usar",
    "bar.tools": "Herramientas útiles",
    "bar.git": "GitHub",
    "bar.gitFull": "Código fuente (GitHub)",
    "bar.mailUs": "Escríbenos",
    "bar.orWrite": "O escribe a:",
    "bar.write": "Escribe a:",
    "bar.licence": "Licencia (AGPL-3.0)",
    "bar.secpol": "Política de seguridad",
    "hint.have": "¿Tienes un enlace?",
    "hint.see": "Ver herramientas útiles",
    /* hosted */
    "bar.guides": "Guías",
    /* /hosted */
    "tools.h": "Herramientas externas útiles",
    /* hosted */
    "free.h": "Herramientas gratuitas de Willtoon", "free.other": "Otros programas útiles", "free.empty": "Vaciar los globos", "free.emptyL": "Recibe la página con los globos de texto en blanco.",
    "free.page": "Traducir una página", "free.pageL": "Elige una página en japonés o coreano y recíbela en inglés.",
    "free.convert": "Convertir archivos (CBZ, ZIP, PDF)", "free.convertL": "Pasa CBZ, ZIP, PDF o imágenes al archivo que necesites.",
    "free.letter": "Poner texto en los globos", "free.letterL": "Escribe tu texto y se ajusta dentro del globo.",
    "free.cut": "Cortar y unir tiras largas", "free.cutL": "Corta una tira en páginas o une páginas en una tira.",
    /* /hosted */
    "q.see": "¿Quién puede ver mis páginas?",
    "a.see.1": "Tus páginas se cifran en tu navegador antes de salir de tu dispositivo y siguen cifradas dondequiera que se guarden. De nuestro lado, solo nuestro propio trabajo en Modal las abre, en su memoria, para la única tarea que iniciaste: el trabajo de GPU o, para acciones ligeras que no rotulan ninguna página, como ocultar, mostrar, borrar, deshacer y rehacer, una pequeña tarea de CPU en el mismo host con la misma clave. Cuando la tarea termina, las olvida.",
    "a.see.2": "Primero la privacidad. El modelo de traducción (por defecto, Gemma 4) se ejecuta dentro de nuestro propio trabajo de GPU. La única excepción es Hy4 Flash, un traductor que puedes elegir: entonces las imágenes de tus páginas y su texto van a la API de Fireworks, que los procesa solo para nosotros (sus compromisos de no entrenar modelos con ellos y no conservarlos: {policy}).",
    "a.see.policy": "política de privacidad de Fireworks",
    "q.keep": "¿Cuánto tiempo guardan mis archivos?",
    "a.keep.1": "No mucho. Tu proyecto se guarda 14 días desde el día en que lo inicias; después se elimina para siempre junto con todo lo que subiste. Cada proyecto muestra la fecha en que se borrará, y puedes borrarlo tú antes.",
    "q.open": "¿Willtoon es de verdad de código abierto?",
    "a.open.1": "Sí. Todo el código que toca tus páginas es público bajo la licencia {agpl}: esta página web, el servidor de la API y el trabajo de GPU, con el formato de cifrado y sus vectores de prueba. La página que recibe tu navegador son los propios archivos del repositorio, listados con sus sumas de comprobación en cada versión, así que puedes comprobar lo que se ejecuta.",
    "q.agent": "¿Puede mi propio agente de IA editar mis proyectos?",
    "a.agent.1": "Sí, mediante MCP (Model Context Protocol). Una aplicación de IA que hable MCP puede leer un proyecto y editarlo como tú: cambiar una traducción, corregir un nombre en todas las páginas, cambiar el tamaño o mover la rotulación, añadir una caja de texto que se pasó por alto, retocar la página con las herramientas Relleno y Pincel, deshacer y rehacer.",
    "a.agent.2": "Aquí lo conectas con el botón 🤖 Mi agente de IA. Nuestro relé solo pasa cada petición a tu pestaña de Willtoon abierta, que guarda tu clave y hace el trabajo; lo que tu agente lee o escribe pasa por el relé de camino, y el relé no guarda ni registra nada de ello (su línea de registro solo indica el tipo de petición y su tamaño). Lo que lee tu agente también va al servicio de IA que usa tu agente, bajo las condiciones de ese servicio.",
    "q.run": "¿Puedo ejecutar Willtoon en mi propia computadora?",
    "a.run.1": "Sí. La misma aplicación está en GitHub. En tu propia computadora lee, traduce y rotula tus páginas con sus propios modelos, sin cuenta.",
    "sec.h": "Seguridad",
    "q.parts": "¿Qué ve cada parte del servicio?",
    "a.parts.1": "Tu navegador crea las claves, cifra tus archivos y los abre. El host de la página web no ve nada tuyo. Nuestra API ve el id de tu cuenta, los ids de tus proyectos, las horas, el progreso, el número de páginas, los ajustes de un proyecto, el tipo y el tamaño cifrado de cada archivo y tus créditos, pero nunca tus páginas, su texto, los nombres de tus proyectos o archivos, tus ediciones ni ninguna clave. El almacenamiento guarda archivos cifrados con nombres que no dicen nada del contenido (el nombre de una imagen conserva su tipo de imagen) y pequeños archivos sin cifrar con solo números, códigos e ids.",
    "a.parts.2": "El servicio de inicio de sesión guarda tu correo electrónico, las horas de inicio de sesión, el idioma de página que usas, la hora en que confirmaste que cada proyecto se borra 14 días después de empezarlo, la dirección IP y el navegador de cada sesión iniciada, y el registro de créditos. Nuestros servidores ven los tamaños, los recuentos, los tipos de archivo y las horas. No guardamos registros de tu contenido ni entrenamos nunca con él.",
    "q.limits": "¿Podrían ustedes o sus proveedores leer mis páginas de todos modos?",
    "a.limits.1": "En principio, sí, durante una tarea. El trabajo de GPU tiene que ver tus páginas para leerlas, borrarlas y rotularlas, y nuestro host de GPU (Modal) podría leer la memoria de un trabajo en ejecución; nadie de fuera puede verificar qué código ejecuta. Modal guarda cada tarea sellada hasta 7 días, y quien tenga la clave privada del trabajo de GPU, como nosotros y el almacén de secretos de Modal, junto con una copia de una tarea, podría abrir ese proyecto.",
    "a.limits.2": "Lo que lo limita: solo en memoria, la clave de un solo proyecto por tarea, nada guardado tras la tarea y el código público. Nuestro código nunca abre un proyecto ajeno a tu tarea y no inspeccionamos las páginas guardadas, así que los abusos se tratan a partir de denuncias.",
    "q.lost": "¿Y si olvido mi contraseña?",
    "a.lost.1": "Elige una nueva en Ajustes, en el navegador donde creaste tus proyectos. Si tampoco tienes ya ese navegador, tus proyectos guardados ya no se pueden abrir (salvo que guardaras un archivo para esto al registrarte) y no podemos recuperarlos.",
    "a.lost.2": "Elige una difícil de adivinar: alguien que entrara en tu cuenta o en nuestro almacenamiento podría intentar adivinarla. Por eso la app exige al menos 12 caracteres y rechaza las débiles.",
    "q.check": "¿Cómo puedo comprobarlo yo mismo?",
    "a.check.1": "El sitio sirve los propios archivos del repositorio, listados con sus hashes SHA-256 en cada versión (la página de términos, que contiene el número de registro del vendedor, solo mediante su hash): un script del repositorio (verify_site.py) descarga cada archivo, lo compara byte a byte y comprueba los encabezados de seguridad. En las herramientas de desarrollo de tu navegador, una subida al almacenamiento empieza por las letras WTN1 y no contiene ninguna imagen; otro script (verify_stored.py) comprueba cada archivo guardado para uno de tus proyectos.",
    "a.check.2": "El límite: una comprobación cubre lo que recibió, en ese momento. Quien sirve la página o ejecuta la API o el trabajo podría cambiar el código; las comprobaciones permiten a cualquiera detectar una página modificada, pero no pueden impedir que se sirva una página distinta a una sola persona una sola vez.",
    "q.report": "¿Cómo informo de un problema de seguridad?",
    "a.report.1": "SECURITY.md, en el repositorio, explica cómo. La investigación de buena fe es bienvenida y no se persigue.",
    "sec.more": "Todos los detalles, en inglés: {page}.",
    "sec.page": "la página de seguridad",
    "q.where": "¿Adónde van mis páginas?",
    "a.where.1": "Se quedan en esta computadora. Esta aplicación lee, traduce y rotula tus páginas aquí, con sus propios modelos, y por defecto solo responde a esta computadora (127.0.0.1). El traductor Hy4 Flash del servicio alojado no se ofrece aquí.",
    "a.where.2": "Van a otra parte solo si lo configuras tú: un traductor en otra dirección en config.toml ([llm] mode = \"external\"), o tu propio agente de IA conectado a un proyecto, que ve lo que lee.",
    "q.kept": "¿Cuánto tiempo se guardan mis proyectos?",
    "a.kept.1": "Hasta que los borres. Están en la carpeta de datos de esta aplicación en tu computadora. Los límites de 1 día y 14 días son solo del servicio alojado.",
    "q.openOwn": "¿Es de verdad de código abierto?",
    "a.openOwn.1": "Sí. Esta aplicación es el código público de GitHub bajo la licencia {agpl}: puedes leer cada línea que toca tus páginas.",
    "q.agentOwn": "¿Puede mi propio agente de IA editar mis proyectos?",
    "tools.lede": "Herramientas de código abierto de uso general que guardan imágenes o páginas de la web en tu dispositivo. Willtoon acepta imágenes, .zip / .cbz, .pdf y más desde tu dispositivo.",
    "tools.rights": "Para archivos que tengas derecho a usar.",
    "tools.noticeH": "Aviso.",
    "tools.notice": "Estas herramientas las hacen otras personas. No tenemos relación con ellas, no recomendamos ninguna y no recibimos nada por ellas. Úsalas solo con páginas que tengas permiso para usar y sigue las normas de cada sitio web y la ley: es tu responsabilidad. Willtoon solo trabaja con los archivos que añades y no descarga nada por ti. Revisado el {date}; las herramientas pueden cambiar, así que lee sus propias páginas antes de instalarlas.",
    "tools.noticeOwn": "Son herramientas de código abierto independientes, hechas por otras personas. No estamos afiliados a ellas, no las respaldamos y no recibimos nada de ellas. Úsalas solo para páginas e imágenes que tengas derecho a usar; eres responsable de cómo las usas y de cumplir las condiciones de cada sitio web y la ley. Willtoon trabaja con los archivos que importas, vengan de donde vengan, y estas herramientas no forman parte de él. Cada herramienta se comprobó el {date} (licencia de código abierto, mantenida, página oficial); las herramientas pueden cambiar después, así que lee sus propias páginas antes de instalarlas.",
    "tools.checked": "Comprobado el {date}. Ninguna de estas herramientas nos paga ni nosotros les pagamos.",
    "g.browser": "Tu navegador (nada que instalar)",
    "g.ext": "Extensiones del navegador",
    "g.desktop": "Aplicación de escritorio",
    "g.cli": "Línea de comandos",
    "g.phone": "Teléfonos",
    "k.browser": "función del navegador",
    "k.ffExt": "extensión de Firefox (también en Android)",
    "k.ext3": "extensión de Firefox, Chrome y Edge",
    "k.desktop": "aplicación de escritorio",
    "k.cli": "línea de comandos",
    "k.phone": "teléfono",
    "t.browser.name": "«Guardar como…» de tu navegador",
    "t.browser.line": "Todos los navegadores pueden guardar una página con sus imágenes (Guardar como…) o una sola imagen (clic derecho → Guardar imagen como…). En Safari, guarda las imágenes una por una.",
    "t.browser.meta": "Todos los navegadores de escritorio",
    "t.browser.link": "Ayuda de Chrome",
    "t.picka.line": "Una extensión del navegador que guarda las imágenes de la pestaña abierta, una a una o juntas en un archivo ZIP.",
    "t.picka.fact": "Cuando guardes muchas a la vez, elige ZIP en las opciones de la extensión: el cuadro de importación acepta .zip, no .tar.",
    "t.picka.meta": "Firefox (escritorio y Android)",
    "t.dai.line": "Una extensión del navegador que lista las imágenes de la página abierta, las filtra por tamaño o tipo y las guarda en un archivo ZIP.",
    "t.dai.fact": "Abre la página web de su autor tras la instalación y tras algunas actualizaciones (puedes desactivarlo en sus opciones).",
    "t.httrack.line": "Un programa de escritorio que copia páginas web, con sus imágenes, a una carpeta para leerlas sin conexión.",
    "t.gallerydl.line": "Un programa de línea de comandos que descarga a una carpeta las imágenes de una galería o colección web.",
    "t.wget.line": "Un programa de línea de comandos que descarga archivos de la web, incluida una página y las imágenes que muestra.",
    "t.android.name": "Android",
    "t.android.line": "Firefox con la extensión Image Picka, o mantén pulsada una imagen para guardarla. Después elige las imágenes en el cuadro de importación.",
    "t.ios.name": "iPhone y iPad",
    "t.ios.line": "Mantén pulsada una imagen → Guardar en Fotos o Guardar en Archivos. Después elige las imágenes en el cuadro de importación.",
    "t.ios.meta": "Integrado; no se incluye ninguna otra herramienta",
    "m.os3": "Windows, macOS, Linux",
    "m.open": "Código abierto: {lic}",
    "m.ffstore": "Complementos de Firefox",
    "m.chrome": "Chrome Web Store",
    // 🤖 how to connect your own AI agent (Why Willtoon? answers)
    "a.agent.ask": "Para conectarlo, pide a tu agente de IA que se conecte a Willtoon: abre 🤖 Mi agente de IA, crea una dirección y dásela. Si pregunta cómo, copia la frase lista que hay allí.",
    "a.agent.chat": "Las apps de chat como Claude y ChatGPT añaden la dirección en sus ajustes; «Configurar a mano» muestra dónde y las líneas de cada app.",
    "a.agentOwn.ask": "Sí, mediante MCP (Model Context Protocol). Solo pide a tu agente de IA que se conecte a Willtoon. Si pregunta cómo, copia la frase lista en ⚙ Ajustes → Conexión del agente.",
    "a.agentOwn.desk": "Claude Desktop y la app de escritorio de ChatGPT lo añaden en sus ajustes; «Configurar a mano» muestra dónde y las líneas de cada app, ya con la carpeta de este equipo.",
    "a.agentOwn.can": "Tu agente puede leer y editar un proyecto como tú, y además iniciarlo, detenerlo y exportarlo. Lo que lea también llega al servicio de IA que use, bajo sus condiciones.",
  },
  pt: {
    "bar.label": "Sobre o Willtoon",
    "bar.why": "Por que o Willtoon?",
    "bar.howto": "Como usar",
    "bar.tools": "Ferramentas úteis",
    "bar.git": "GitHub",
    "bar.gitFull": "Código-fonte (GitHub)",
    "bar.mailUs": "Escreva para nós",
    "bar.orWrite": "Ou escreva para:",
    "bar.write": "Escreva para:",
    "bar.licence": "Licença (AGPL-3.0)",
    "bar.secpol": "Política de segurança",
    "hint.have": "Tem um link?",
    "hint.see": "Ver ferramentas úteis",
    /* hosted */
    "bar.guides": "Guias",
    /* /hosted */
    "tools.h": "Ferramentas externas úteis",
    /* hosted */
    "free.h": "Ferramentas gratuitas do Willtoon", "free.other": "Outros programas úteis", "free.empty": "Esvaziar os balões", "free.emptyL": "Receba a página com os balões de fala em branco.",
    "free.page": "Traduzir uma página", "free.pageL": "Escolha uma página em japonês ou coreano e receba de volta em inglês.",
    "free.convert": "Converter arquivos (CBZ, ZIP, PDF)", "free.convertL": "Transforme CBZ, ZIP, PDF ou imagens no arquivo que quiser.",
    "free.letter": "Colocar texto nos balões", "free.letterL": "Digite o texto e ele se ajusta dentro do balão.",
    "free.cut": "Cortar e juntar tiras longas", "free.cutL": "Corte uma tira em páginas ou junte páginas em uma tira.",
    /* /hosted */
    "q.see": "Quem pode ver minhas páginas?",
    "a.see.1": "Suas páginas são criptografadas no seu navegador antes de saírem do seu aparelho e continuam criptografadas onde quer que sejam guardadas. Do nosso lado, só o nosso próprio processo na Modal as abre, na memória dele, para a única tarefa que você iniciou: o processo de GPU ou, para ações leves que não letreiram nenhuma página, como ocultar, mostrar, excluir, desfazer e refazer, uma pequena tarefa de CPU no mesmo host, com a mesma chave. Quando a tarefa termina, ele as esquece.",
    "a.see.2": "Para nós, a privacidade vem primeiro. O modelo tradutor (por padrão, o Gemma 4) roda dentro do nosso próprio processo de GPU. A única exceção é o Hy4 Flash, um tradutor que você pode escolher: as imagens das suas páginas e o texto delas vão então para a API da Fireworks, que os processa só para nós (os compromissos dela de não treinar modelos com eles e não guardá-los: {policy}).",
    "a.see.policy": "política de privacidade da Fireworks",
    "q.keep": "Por quanto tempo vocês guardam meus arquivos?",
    "a.keep.1": "Por pouco tempo. Seu projeto fica guardado por 14 dias a partir do dia em que você o inicia; depois, é excluído para sempre junto com tudo o que você enviou. Cada projeto mostra a data em que será apagado, e você pode apagá-lo antes por conta própria.",
    "q.open": "O Willtoon é mesmo de código aberto?",
    "a.open.1": "Sim. Todo o código que toca suas páginas é público sob a licença {agpl}: esta página da web, o servidor da API e o processo de GPU, com o formato de criptografia e seus vetores de teste. A página que o seu navegador recebe são os próprios arquivos do repositório, listados com seus checksums em cada versão, para que você possa conferir o que está rodando.",
    "q.agent": "O meu próprio agente de IA pode editar meus projetos?",
    "a.agent.1": "Sim, por meio do MCP (Model Context Protocol). Um app de IA que fala MCP pode ler um projeto e editá-lo como você: mudar uma tradução, corrigir um nome em todas as páginas, redimensionar ou mover o letreiramento, adicionar uma caixa de texto esquecida, retocar a página com as ferramentas Preenchimento e Pincel, desfazer e refazer.",
    "a.agent.2": "Aqui você o conecta com o botão 🤖 Meu agente de IA. Nosso relay só repassa cada pedido para a sua aba aberta do Willtoon, que guarda a sua chave e faz o trabalho; o que o seu agente lê ou escreve passa pelo relay no caminho, e o relay não guarda nem registra nada disso (a linha de registro dele indica só o tipo do pedido e o tamanho). O que o seu agente lê também vai para o serviço de IA que o seu agente usa, sob os termos desse serviço.",
    "q.run": "Posso rodar o Willtoon no meu próprio computador?",
    "a.run.1": "Sim. O mesmo app está no GitHub. No seu próprio computador ele lê, traduz e letreira suas páginas com os próprios modelos, sem conta.",
    "sec.h": "Segurança",
    "q.parts": "O que cada parte do serviço enxerga?",
    "a.parts.1": "Seu navegador cria as chaves, criptografa seus arquivos e os abre. O host da página web não vê nada seu. Nossa API vê o id da sua conta, os ids dos projetos, horários, progresso, número de páginas, as configurações de um projeto, o tipo e o tamanho criptografado de cada arquivo e seus créditos, mas nunca suas páginas, o texto delas, nomes de projetos, nomes de arquivos, edições nem qualquer chave. O armazenamento guarda arquivos criptografados com nomes que nada dizem sobre o conteúdo (o nome de uma imagem mantém o tipo da imagem) e pequenos arquivos sem criptografia só com números, códigos e ids.",
    "a.parts.2": "O serviço de login guarda seu e-mail, os horários de login, o idioma de página que você usa, o horário em que você confirmou que cada projeto é apagado 14 dias após iniciá-lo, o endereço IP e o navegador de cada sessão iniciada e o registro de créditos. Tamanhos, contagens, tipos de arquivo e horários são visíveis para os nossos servidores. Não guardamos registros do seu conteúdo e nunca treinamos com ele.",
    "q.limits": "Vocês ou seus provedores poderiam ler minhas páginas mesmo assim?",
    "a.limits.1": "Em princípio, sim, durante uma tarefa. O processo de GPU precisa ver suas páginas para lê-las, apagá-las e aplicar o letreiramento, e o nosso host de GPU (a Modal) poderia ler a memória de um processo em execução; ninguém de fora consegue verificar qual código ele executa. A Modal guarda cada tarefa lacrada por até 7 dias, e quem tiver a chave privada do processo de GPU, como nós e o cofre de segredos da Modal, junto com uma cópia de uma tarefa, poderia abrir aquele projeto.",
    "a.limits.2": "O que limita isso: só memória, a chave de um único projeto por tarefa, nada guardado depois da tarefa e o código público. Nosso código nunca abre um projeto fora da sua tarefa, e nós não olhamos dentro das páginas guardadas; por isso, abusos são tratados a partir de denúncias.",
    "q.lost": "E se eu esquecer minha senha?",
    "a.lost.1": "Escolha uma nova nas Configurações, no navegador em que você criou seus projetos. Se esse navegador também não existir mais, não é mais possível abrir seus projetos guardados (a não ser que você tenha salvado um arquivo para isso ao se cadastrar), e nós não podemos restaurá-los.",
    "a.lost.2": "Escolha uma difícil de adivinhar: alguém que entrasse na sua conta ou no nosso armazenamento poderia tentar adivinhá-la. Por isso o app pede pelo menos 12 caracteres e recusa uma senha fraca.",
    "q.check": "Como posso conferir isso por conta própria?",
    "a.check.1": "O site serve os próprios arquivos do repositório, listados com seus hashes SHA-256 em cada versão (a página de termos, que contém o número de registro do vendedor, apenas pelo seu hash): um script no repositório (verify_site.py) baixa cada arquivo, compara byte a byte e verifica os cabeçalhos de segurança. Nas ferramentas de desenvolvedor do seu navegador, um envio para o armazenamento começa com as letras WTN1 e não contém nenhuma imagem; outro script (verify_stored.py) verifica cada arquivo armazenado para um dos seus projetos.",
    "a.check.2": "O limite: uma conferência cobre o que recebeu, naquele momento. Quem serve a página ou executa a API ou o processo poderia mudar o código; as conferências permitem que qualquer pessoa perceba uma página alterada, mas não impedem que uma página diferente seja servida a uma só pessoa, uma só vez.",
    "q.report": "Como relato um problema de segurança?",
    "a.report.1": "O SECURITY.md, no repositório, explica como. Pesquisa de boa-fé é bem-vinda e não gera processo.",
    "sec.more": "Detalhes completos, em inglês: {page}.",
    "sec.page": "a página de segurança",
    "q.where": "Para onde vão minhas páginas?",
    "a.where.1": "Ficam neste computador. Este app lê, traduz e letreira suas páginas aqui, com os próprios modelos, e por padrão responde só a este computador (127.0.0.1). O tradutor Hy4 Flash do serviço hospedado não é oferecido aqui.",
    "a.where.2": "Elas só vão para outro lugar se você configurar isso por conta própria: um tradutor em outro endereço no config.toml ([llm] mode = \"external\"), ou o seu próprio agente de IA conectado a um projeto, que vê o que lê.",
    "q.kept": "Por quanto tempo meus projetos ficam guardados?",
    "a.kept.1": "Até você apagá-los. Eles ficam na pasta de dados deste app no seu computador. Os limites de 1 dia e de 14 dias existem só no serviço hospedado.",
    "q.openOwn": "É mesmo de código aberto?",
    "a.openOwn.1": "Sim. Este app é o código público do GitHub sob a licença {agpl}: você pode ler cada linha que toca suas páginas.",
    "q.agentOwn": "O meu próprio agente de IA pode editar meus projetos?",
    "tools.lede": "Ferramentas de código aberto de uso geral que salvam no seu aparelho imagens ou páginas da web. O Willtoon aceita imagens, .zip / .cbz, .pdf e mais do seu aparelho.",
    "tools.rights": "Para arquivos que você tem o direito de usar.",
    "tools.noticeH": "Aviso.",
    "tools.notice": "Estas ferramentas são feitas por outras pessoas. Não temos ligação com elas, não recomendamos nenhuma e não recebemos nada por elas. Use-as só para páginas que você tem permissão de usar e siga as regras de cada site e a lei: isso é responsabilidade sua. O Willtoon trabalha só com os arquivos que você adiciona e não busca nada para você. Conferido em {date}; as ferramentas podem mudar, então leia as páginas delas antes de instalar.",
    "tools.noticeOwn": "São ferramentas de código aberto independentes, feitas por outras pessoas. Não somos afiliados a elas, não as recomendamos e não recebemos nada delas. Use-as apenas para páginas e imagens que você tem o direito de usar; você é responsável pela forma como as usa e por cumprir os termos de cada site e a lei. O Willtoon trabalha com os arquivos que você importa, venham de onde vierem, e essas ferramentas não fazem parte dele. Cada ferramenta foi conferida em {date} (licença de código aberto, mantida, página oficial); depois disso as ferramentas podem mudar, então leia as páginas delas antes de instalar.",
    "tools.checked": "Conferido em {date}. Nenhuma ferramenta aqui nos paga nem é paga por nós.",
    "g.browser": "Seu navegador (nada para instalar)",
    "g.ext": "Extensões do navegador",
    "g.desktop": "App de computador",
    "g.cli": "Linha de comando",
    "g.phone": "Celulares",
    "k.browser": "recurso do navegador",
    "k.ffExt": "extensão do Firefox (também no Android)",
    "k.ext3": "extensão do Firefox, Chrome e Edge",
    "k.desktop": "app de computador",
    "k.cli": "linha de comando",
    "k.phone": "celular",
    "t.browser.name": "“Salvar como…” do seu navegador",
    "t.browser.line": "Todo navegador pode salvar uma página com as imagens (Salvar como…) ou uma imagem só (botão direito → Salvar imagem como…). No Safari, salve as imagens uma por uma.",
    "t.browser.meta": "Todo navegador de computador",
    "t.browser.link": "Ajuda do Chrome",
    "t.picka.line": "Uma extensão do navegador que salva as imagens da aba aberta, uma a uma ou juntas em um arquivo ZIP.",
    "t.picka.fact": "Quando salvar muitas de uma vez, escolha ZIP nas opções da extensão: a caixa de importação aceita .zip, não .tar.",
    "t.picka.meta": "Firefox (computador e Android)",
    "t.dai.line": "Uma extensão do navegador que lista as imagens da página aberta, filtra por tamanho ou tipo e salva em um arquivo ZIP.",
    "t.dai.fact": "Abre a página do autor depois da instalação e de algumas atualizações (você pode desativar isso nas opções dela).",
    "t.httrack.line": "Um programa de computador que copia páginas da web, com as imagens, para uma pasta para ler offline.",
    "t.gallerydl.line": "Um programa de linha de comando que baixa para uma pasta as imagens de uma galeria ou coleção da web.",
    "t.wget.line": "Um programa de linha de comando que baixa arquivos da web, inclusive uma página e as imagens que ela mostra.",
    "t.android.name": "Android",
    "t.android.line": "Firefox com a extensão Image Picka, ou toque e segure uma imagem para salvá-la. Depois escolha as imagens na caixa de importação.",
    "t.ios.name": "iPhone e iPad",
    "t.ios.line": "Toque e segure uma imagem → Salvar em Fotos ou Salvar em Arquivos. Depois escolha as imagens na caixa de importação.",
    "t.ios.meta": "Integrado; nenhuma outra ferramenta listada",
    "m.os3": "Windows, macOS, Linux",
    "m.open": "Código aberto: {lic}",
    "m.ffstore": "Complementos do Firefox",
    "m.chrome": "Chrome Web Store",
    // 🤖 how to connect your own AI agent (Why Willtoon? answers)
    "a.agent.ask": "Para conectar, peça ao seu agente de IA para se conectar ao Willtoon: abra 🤖 Meu agente de IA, crie um endereço e passe para ele. Se perguntar como, copie a frase pronta lá.",
    "a.agent.chat": "Apps de chat como Claude e ChatGPT adicionam o endereço em suas configurações; “Configurar manualmente” mostra onde e traz as linhas de cada app.",
    "a.agentOwn.ask": "Sim, via MCP (Model Context Protocol). Basta pedir ao seu agente de IA para se conectar ao Willtoon. Se perguntar como, copie a frase pronta em ⚙ Configurações → Conexão do agente.",
    "a.agentOwn.desk": "O Claude Desktop e o app desktop do ChatGPT adicionam isso nas configurações; “Configurar manualmente” mostra onde e as linhas de cada app, já com a pasta deste computador.",
    "a.agentOwn.can": "Seu agente pode ler e editar um projeto como você, além de iniciar, parar e exportar projetos. O que ele lê também vai para o serviço de IA que ele usa, sob os termos dele.",
  },
  de: {
    "bar.label": "Über Willtoon",
    "bar.why": "Warum Willtoon?",
    "bar.howto": "Anleitung",
    "bar.tools": "Nützliche Tools",
    "bar.git": "GitHub",
    "bar.gitFull": "Quellcode (GitHub)",
    "bar.mailUs": "E-Mail an uns",
    "bar.orWrite": "Oder schreib an:",
    "bar.write": "Schreib an:",
    "bar.licence": "Lizenz (AGPL-3.0)",
    "bar.secpol": "Sicherheitsrichtlinie",
    "hint.have": "Du hast einen Link?",
    "hint.see": "Nützliche Tools ansehen",
    /* hosted */
    "bar.guides": "Ratgeber",
    /* /hosted */
    "tools.h": "Nützliche externe Tools",
    /* hosted */
    "free.h": "Kostenlose Tools von Willtoon", "free.other": "Andere nützliche Programme", "free.empty": "Sprechblasen leeren", "free.emptyL": "Du bekommst die Seite mit leeren Sprechblasen zurück.",
    "free.page": "Eine Seite übersetzen", "free.pageL": "Aus einer japanischen oder koreanischen Seite wird eine englische.",
    "free.convert": "Dateien umwandeln (CBZ, ZIP, PDF)", "free.convertL": "Wandle CBZ, ZIP, PDF oder Bilder in dein Format um.",
    "free.letter": "Text in Sprechblasen einfügen", "free.letterL": "Gib deinen Text ein und er passt in die Sprechblase.",
    "free.cut": "Lange Streifen teilen und verbinden", "free.cutL": "Teile Streifen in Seiten oder füge Seiten zusammen.",
    /* /hosted */
    "q.see": "Wer kann meine Seiten sehen?",
    "a.see.1": "Deine Seiten werden in deinem Browser verschlüsselt, bevor sie dein Gerät verlassen, und bleiben verschlüsselt, wo auch immer sie gespeichert sind. Bei uns öffnet sie nur unser eigener Job bei Modal im Arbeitsspeicher für die eine Aufgabe, die du gestartet hast: der GPU-Job – oder, für leichte Aktionen, die keine Seite beschriften, etwa Ausblenden, Einblenden, Löschen, Rückgängig und Wiederholen, eine kleine CPU-Aufgabe auf demselben Host mit demselben Schlüssel. Wenn die Aufgabe endet, vergisst er sie.",
    "a.see.2": "Datenschutz steht bei uns an erster Stelle. Das Übersetzungsmodell (standardmäßig Gemma 4) läuft in unserem eigenen GPU-Job. Die eine Ausnahme ist Hy4 Flash, ein Übersetzer, den du wählen kannst: Dann gehen deine Seitenbilder und ihr Text an die API von Fireworks, die sie nur für uns verarbeitet (ihre Zusagen, damit nicht zu trainieren und nichts zu speichern: {policy}).",
    "a.see.policy": "Datenschutzerklärung von Fireworks",
    "q.keep": "Wie lange bewahrt ihr meine Dateien auf?",
    "a.keep.1": "Nicht lange. Dein Projekt bleibt ab dem Starttag 14 Tage gespeichert; danach wird es mit allem, was du hochgeladen hast, endgültig gelöscht. Jedes Projekt zeigt das Datum, an dem es gelöscht wird, und du kannst es auch früher selbst löschen.",
    "q.open": "Ist Willtoon wirklich Open Source?",
    "a.open.1": "Ja. Der gesamte Code, der deine Seiten berührt, ist unter der Lizenz {agpl} öffentlich: diese Webseite, der API-Server und der GPU-Job, mit dem Verschlüsselungsformat und seinen Testvektoren. Die Seite, die dein Browser bekommt, besteht aus den eigenen Dateien des Repositorys, mit ihren Prüfsummen in jedem Release aufgelistet, sodass du prüfen kannst, was läuft.",
    "q.agent": "Kann mein eigener KI-Agent meine Projekte bearbeiten?",
    "a.agent.1": "Ja, über MCP (Model Context Protocol). Eine KI-App, die MCP spricht, kann ein Projekt lesen und so bearbeiten wie du: eine Übersetzung ändern, einen Namen auf jeder Seite korrigieren, das Lettering in der Größe ändern oder verschieben, einen übersehenen Textkasten hinzufügen, die Seite mit Füllen und Pinsel ausbessern, rückgängig machen und wiederholen.",
    "a.agent.2": "Hier verbindest du ihn über den Button 🤖 Mein KI-Agent. Unser Relay reicht jede Anfrage nur an deinen geöffneten Willtoon-Tab weiter, der deinen Schlüssel hat und die Arbeit macht; was dein Agent liest oder schreibt, läuft auf dem Weg durch das Relay, und das Relay speichert und protokolliert nichts davon (seine Protokollzeile nennt nur die Art der Anfrage und ihre Größe). Was dein Agent liest, geht auch an den KI-Dienst, den dein Agent nutzt, nach dessen Bedingungen.",
    "q.run": "Kann ich Willtoon auf meinem eigenen Computer ausführen?",
    "a.run.1": "Ja. Dieselbe App liegt auf GitHub. Auf deinem eigenen Computer liest und übersetzt sie deine Seiten und setzt den Text mit ihren eigenen Modellen, ohne Konto.",
    "sec.h": "Sicherheit",
    "q.parts": "Was sieht jeder Teil des Dienstes?",
    "a.parts.1": "Dein Browser erzeugt die Schlüssel, verschlüsselt deine Dateien und öffnet sie. Der Host der Webseite sieht nichts von dir. Unsere API sieht deine Konto-ID, Projekt-IDs, Zeiten, den Fortschritt, Seitenanzahlen, die Einstellungen eines Projekts, die Art und die verschlüsselte Größe jeder Datei und deine Credits, aber nie deine Seiten, deren Text, Projektnamen, Dateinamen, Änderungen oder irgendeinen Schlüssel. Der Speicher enthält verschlüsselte Dateien unter Namen, die nichts über den Inhalt sagen (der Name eines Bildes behält seinen Bildtyp), und kleine unverschlüsselte Dateien mit nur Zahlen, Codes und IDs.",
    "a.parts.2": "Der Anmeldedienst speichert deine E-Mail-Adresse, die Anmeldezeiten, die Seitensprache, die du nutzt, den Zeitpunkt, zu dem du bestätigt hast, dass jedes Projekt 14 Tage nach dem Start gelöscht wird, die IP-Adresse und den Browser jeder angemeldeten Sitzung und das Credit-Konto. Größen, Anzahlen, Dateiarten und Zeiten sind für unsere Server sichtbar. Wir führen keine Protokolle über deine Inhalte und trainieren nie damit.",
    "q.limits": "Könntet ihr oder eure Hosts meine Seiten trotzdem lesen?",
    "a.limits.1": "Im Prinzip ja, während einer Aufgabe. Der GPU-Job muss deine Seiten sehen, um den Text zu lesen, auszuradieren und neu zu setzen, und unser GPU-Host (Modal) könnte den Arbeitsspeicher eines laufenden Jobs lesen; von außen kann niemand prüfen, welchen Code er ausführt. Modal bewahrt jede versiegelte Aufgabe bis zu 7 Tage auf, und wer den privaten Schlüssel des GPU-Jobs besitzt – wie wir und der Secret Store von Modal – sowie eine Kopie einer Aufgabe hat, könnte dieses Projekt öffnen.",
    "a.limits.2": "Was es begrenzt: nur Arbeitsspeicher, pro Aufgabe der Schlüssel nur eines Projekts, nach der Aufgabe wird nichts aufbewahrt, und der Code ist öffentlich. Unser Code öffnet nie ein Projekt außerhalb deiner Aufgabe, und wir schauen nicht in gespeicherte Seiten; Missbrauch wird daher auf Meldungen hin bearbeitet.",
    "q.lost": "Was, wenn ich mein Passwort vergesse?",
    "a.lost.1": "Wähle in den Einstellungen ein neues, und zwar in dem Browser, in dem du deine Projekte erstellt hast. Gibt es auch diesen Browser nicht mehr, lassen sich deine gespeicherten Projekte nicht mehr öffnen (außer du hast bei der Anmeldung eine Datei dafür gespeichert), und wir können sie nicht wiederherstellen.",
    "a.lost.2": "Wähle eines, das schwer zu erraten ist: Wer in dein Konto oder unseren Speicher gelangt, könnte versuchen, es zu erraten. Darum verlangt die App mindestens 12 Zeichen und lehnt schwache ab.",
    "q.check": "Wie kann ich das selbst prüfen?",
    "a.check.1": "Die Website liefert die eigenen Dateien des Repositorys aus, die in jedem Release mit ihren SHA-256-Hashes aufgeführt sind (die Seite mit den Nutzungsbedingungen, die die Registrierungsnummer des Verkäufers enthält, nur anhand ihres Hashes): Ein Skript im Repository (verify_site.py) lädt jede Datei herunter, vergleicht sie Byte für Byte und prüft die Sicherheits-Header. In den Entwicklertools deines Browsers beginnt ein Upload in den Speicher mit den Buchstaben WTN1 und enthält kein Bild; ein weiteres Skript (verify_stored.py) prüft jede Datei, die für eines deiner Projekte gespeichert ist.",
    "a.check.2": "Die Grenze: Eine Prüfung deckt ab, was sie erhalten hat, in diesem Moment. Wer die Seite ausliefert oder die API oder den Job betreibt, könnte den Code ändern; die Prüfungen lassen jeden eine veränderte Seite entdecken, können aber nicht verhindern, dass einer Person einmal eine andere Seite ausgeliefert wird.",
    "q.report": "Wie melde ich ein Sicherheitsproblem?",
    "a.report.1": "In SECURITY.md im Repository steht, wie es geht. Forschung in gutem Glauben ist willkommen und wird nicht rechtlich verfolgt.",
    "sec.more": "Alle Einzelheiten, auf Englisch: {page}.",
    "sec.page": "die Sicherheitsseite",
    "q.where": "Wohin gehen meine Seiten?",
    "a.where.1": "Sie bleiben auf diesem Computer. Diese App liest und übersetzt deine Seiten und setzt den Text hier, mit ihren eigenen Modellen, und antwortet standardmäßig nur diesem Computer (127.0.0.1). Der Übersetzer Hy4 Flash des gehosteten Dienstes wird hier nicht angeboten.",
    "a.where.2": "Sie gehen nur woandershin, wenn du das selbst einrichtest: ein Übersetzer unter einer anderen Adresse in config.toml ([llm] mode = \"external\") oder dein eigener KI-Agent, der mit einem Projekt verbunden ist und sieht, was er liest.",
    "q.kept": "Wie lange werden meine Projekte aufbewahrt?",
    "a.kept.1": "Bis du sie löschst. Sie liegen im Datenordner dieser App auf deinem Computer. Die Grenzen von 1 Tag und 14 Tagen gibt es nur beim gehosteten Dienst.",
    "q.openOwn": "Ist es wirklich Open Source?",
    "a.openOwn.1": "Ja. Diese App ist der öffentliche Code von GitHub unter der Lizenz {agpl}: Du kannst jede Zeile lesen, die deine Seiten berührt.",
    "q.agentOwn": "Kann mein eigener KI-Agent meine Projekte bearbeiten?",
    "tools.lede": "Allgemeine Open-Source-Tools, die Bilder oder Seiten aus dem Web auf deinem Gerät speichern. Willtoon verarbeitet Bilder, .zip / .cbz, .pdf und mehr von deinem Gerät.",
    "tools.rights": "Für Dateien, die du verwenden darfst.",
    "tools.noticeH": "Hinweis.",
    "tools.notice": "Diese Tools machen andere. Wir sind nicht mit ihnen verbunden, empfehlen keines davon und bekommen nichts dafür. Nutze sie nur für Seiten, die du verwenden darfst, und halte dich an die Regeln der jeweiligen Website und an das Gesetz: Dafür bist du verantwortlich. Willtoon arbeitet nur mit den Dateien, die du hinzufügst, und holt nichts für dich. Geprüft am {date}; Tools können sich ändern, lies also vor der Installation ihre eigenen Seiten.",
    "tools.noticeOwn": "Das sind unabhängige Open-Source-Tools von Dritten. Wir sind nicht mit ihnen verbunden, wir empfehlen sie nicht, und wir bekommen nichts von ihnen. Nutze sie nur für Seiten und Bilder, die du verwenden darfst; du bist dafür verantwortlich, wie du sie nutzt und dass du die Bedingungen jeder Webseite und geltendes Recht einhältst. Willtoon arbeitet mit den Dateien, die du importierst, woher sie auch kommen, und diese Tools gehören nicht dazu. Jedes Tool wurde am {date} geprüft (Open-Source-Lizenz, gepflegt, offizielle Seite); danach können sich Tools ändern, lies also vor der Installation ihre eigenen Seiten.",
    "tools.checked": "Geprüft am {date}. Kein Tool hier zahlt uns oder wird von uns bezahlt.",
    "g.browser": "Dein Browser (nichts zu installieren)",
    "g.ext": "Browser-Erweiterungen",
    "g.desktop": "Desktop-App",
    "g.cli": "Kommandozeile",
    "g.phone": "Smartphones",
    "k.browser": "Browser-Funktion",
    "k.ffExt": "Firefox-Erweiterung (auch auf Android)",
    "k.ext3": "Erweiterung für Firefox, Chrome und Edge",
    "k.desktop": "Desktop-App",
    "k.cli": "Kommandozeile",
    "k.phone": "Smartphone",
    "t.browser.name": "„Seite speichern unter…“ deines Browsers",
    "t.browser.line": "Jeder Browser kann eine Seite mit ihren Bildern speichern (Seite speichern unter…) oder ein einzelnes Bild (Rechtsklick → Bild speichern unter…). Speichere die Bilder in Safari einzeln.",
    "t.browser.meta": "Jeder Desktop-Browser",
    "t.browser.link": "Chrome-Hilfe",
    "t.picka.line": "Eine Browser-Erweiterung, die die Bilder des geöffneten Tabs einzeln oder zusammen als ZIP-Datei speichert.",
    "t.picka.fact": "Wenn du viele auf einmal speicherst, wähle in den Optionen der Erweiterung ZIP: Das Importfeld nimmt .zip, nicht .tar.",
    "t.picka.meta": "Firefox (Desktop und Android)",
    "t.dai.line": "Eine Browser-Erweiterung, die die Bilder der geöffneten Seite auflistet, nach Größe oder Typ filtert und als ZIP-Datei speichert.",
    "t.dai.fact": "Öffnet nach der Installation und nach manchen Updates die Webseite ihres Autors (in ihren Optionen abschaltbar).",
    "t.httrack.line": "Ein Desktop-Programm, das Webseiten mit ihren Bildern zum Offline-Lesen in einen Ordner kopiert.",
    "t.gallerydl.line": "Ein Kommandozeilenprogramm, das die Bilder einer Web-Galerie oder Sammlung in einen Ordner herunterlädt.",
    "t.wget.line": "Ein Kommandozeilenprogramm, das Dateien aus dem Web herunterlädt, auch eine Seite und die Bilder, die sie zeigt.",
    "t.android.name": "Android",
    "t.android.line": "Firefox mit der Erweiterung Image Picka, oder ein Bild lange drücken, um es zu speichern. Wähle die Bilder dann im Importfeld aus.",
    "t.ios.name": "iPhone und iPad",
    "t.ios.line": "Bild lange drücken → Zu „Fotos“ hinzufügen oder In „Dateien“ sichern. Wähle die Bilder dann im Importfeld aus.",
    "t.ios.meta": "Integriert; kein weiteres Tool aufgeführt",
    "m.os3": "Windows, macOS, Linux",
    "m.open": "Open Source: {lic}",
    "m.ffstore": "Firefox-Add-ons",
    "m.chrome": "Chrome Web Store",
    // 🤖 how to connect your own AI agent (Why Willtoon? answers)
    "a.agent.ask": "Bitte zum Verbinden einfach deinen KI-Agenten, sich mit Willtoon zu verbinden: Öffne 🤖 Mein KI-Agent, erstelle eine Adresse und gib sie ihm. Fragt er wie, kopiere dort den fertigen Satz.",
    "a.agent.chat": "Chat-Apps wie Claude und ChatGPT fügen die Adresse in ihren Einstellungen hinzu; „Von Hand einrichten“ zeigt wo, plus die Zeilen für jede App.",
    "a.agentOwn.ask": "Ja, über MCP (Model Context Protocol). Bitte deinen KI-Agenten einfach, sich mit Willtoon zu verbinden. Fragt er wie, kopiere den fertigen Satz unter ⚙ Einstellungen → Agent-Verbindung.",
    "a.agentOwn.desk": "Claude Desktop und die ChatGPT-Desktop-App fügen es in ihren Einstellungen hinzu; „Von Hand einrichten“ zeigt wo und die Zeilen je App, schon mit dem Ordner dieses Computers.",
    "a.agentOwn.can": "Dein Agent kann Projekte wie du lesen und bearbeiten sowie starten, stoppen und exportieren. Was er liest, geht zu dessen Bedingungen auch an den KI-Dienst deines Agenten.",
  },
  ru: {
    "bar.label": "О Willtoon",
    "bar.why": "Почему Willtoon?",
    "bar.howto": "Инструкция",
    "bar.tools": "Полезные инструменты",
    "bar.git": "GitHub",
    "bar.gitFull": "Исходный код (GitHub)",
    "bar.mailUs": "Написать нам",
    "bar.orWrite": "Или напишите на:",
    "bar.write": "Напишите на:",
    "bar.licence": "Лицензия (AGPL-3.0)",
    "bar.secpol": "Политика безопасности",
    "hint.have": "Есть ссылка?",
    "hint.see": "Смотреть полезные инструменты",
    /* hosted */
    "bar.guides": "Руководства",
    /* /hosted */
    "tools.h": "Полезные внешние инструменты",
    /* hosted */
    "free.h": "Бесплатные инструменты Willtoon", "free.other": "Другие полезные программы", "free.empty": "Очистить облачка", "free.emptyL": "Получите страницу с пустыми речевыми облачками.",
    "free.page": "Перевести одну страницу", "free.pageL": "Добавьте одну страницу на японском или корейском: вернём на английском.",
    "free.convert": "Конвертация файлов (CBZ, ZIP, PDF)", "free.convertL": "Превратите CBZ, ZIP, PDF или картинки в нужный файл.",
    "free.letter": "Вписать текст в облачка", "free.letterL": "Введите свой текст, и он поместится в облачке.",
    "free.cut": "Разрезать и склеить ленты", "free.cutL": "Разрежьте длинную ленту на страницы или склейте их в одну.",
    /* /hosted */
    "q.see": "Кто может видеть мои страницы?",
    "a.see.1": "Ваши страницы шифруются в браузере до того, как покинут устройство, и остаются зашифрованными, где бы ни хранились. С нашей стороны их открывает только наш собственный обработчик на Modal, в своей памяти, для той одной задачи, которую вы запустили: GPU-обработчик или (для лёгких действий, при которых текст на страницы не вписывается, например скрытия, показа, удаления, отмены и повтора) небольшая CPU-задача на том же хосте с тем же ключом. Когда задача заканчивается, он их забывает.",
    "a.see.2": "Для нас конфиденциальность прежде всего. Модель перевода (по умолчанию Gemma 4) работает внутри нашего собственного GPU-обработчика. Единственное исключение — Hy4 Flash, переводчик на ваш выбор: тогда изображения ваших страниц и их текст уходят в API Fireworks, который обрабатывает их только для нас (его обязательства не использовать данные для обучения и не хранить их: {policy}).",
    "a.see.policy": "политика конфиденциальности Fireworks",
    "q.keep": "Как долго вы храните мои файлы?",
    "a.keep.1": "Недолго. Ваш проект хранится 14 дней со дня, когда вы его начали; после этого он удаляется навсегда вместе со всем, что вы загрузили. У каждого проекта показана дата удаления, и вы можете удалить его сами раньше.",
    "q.open": "Willtoon правда с открытым кодом?",
    "a.open.1": "Да. Весь код, который работает с вашими страницами, открыт под лицензией {agpl}: эта веб-страница, сервер API и GPU-обработчик вместе с форматом шифрования и его тестовыми векторами. Страница, которую получает браузер, — это файлы прямо из репозитория, перечисленные с контрольными суммами в каждом релизе, так что вы можете проверить, что именно выполняется.",
    "q.agent": "Может ли мой собственный ИИ-агент редактировать мои проекты?",
    "a.agent.1": "Да, через MCP (Model Context Protocol). ИИ-приложение с поддержкой MCP может прочитать проект и редактировать его так же, как вы: изменить перевод, исправить имя на каждой странице, изменить размер или передвинуть надписи, добавить пропущенную рамку текста, подправлять страницу инструментами «Заливка» и «Кисть», отменять и повторять действия.",
    "a.agent.2": "Здесь вы подключаете его кнопкой 🤖 Мой ИИ-агент. Наш ретранслятор лишь передаёт каждый запрос в вашу открытую вкладку Willtoon, где хранится ваш ключ и выполняется работа; то, что ваш агент читает или записывает, проходит по пути через ретранслятор, но он ничего из этого не хранит и не записывает в журнал (в строке журнала указываются только тип запроса и его размер). То, что читает ваш агент, также попадает в ИИ-сервис, которым он пользуется, на условиях этого сервиса.",
    "q.run": "Можно ли запустить Willtoon на моём собственном компьютере?",
    "a.run.1": "Да. То же самое приложение доступно на GitHub. На вашем собственном компьютере оно читает, переводит и вписывает текст на ваши страницы своими моделями, без аккаунта.",
    "sec.h": "Безопасность",
    "q.parts": "Что видит каждая часть сервиса?",
    "a.parts.1": "Ваш браузер создаёт ключи, шифрует ваши файлы и открывает их. Хост веб-страницы не видит ничего вашего. Наш API видит идентификатор вашего аккаунта, идентификаторы проектов, время, ход выполнения, число страниц, настройки проекта, тип и размер каждого зашифрованного файла и ваши кредиты, но никогда не видит ваши страницы, их текст, названия проектов, имена файлов, правки или какие-либо ключи. В хранилище находятся зашифрованные файлы с именами, ничего не говорящими о содержимом (в имени картинки сохраняется её тип), и небольшие незашифрованные файлы только с числами, кодами и идентификаторами.",
    "a.parts.2": "Служба входа хранит ваш адрес электронной почты, время входа, язык страницы, которым вы пользуетесь, время, когда вы подтвердили, что каждый проект удаляется через 14 дней после его начала, IP-адрес и браузер каждого сеанса, а также журнал кредитов. Размеры, количество, типы файлов и время видны нашим серверам. Мы не ведём журналов с вашим содержимым и никогда не обучаем на нём модели.",
    "q.limits": "Могли бы вы или ваши хосты всё-таки прочитать мои страницы?",
    "a.limits.1": "В принципе да, во время выполнения задачи. GPU-обработчику нужно видеть ваши страницы, чтобы прочитать их, стереть и вписать текст, а наш GPU-хост (Modal) мог бы прочитать память работающего обработчика; снаружи никто не может проверить, какой код он запускает. Modal хранит каждую запечатанную задачу до 7 дней, и любой, у кого есть закрытый ключ GPU-обработчика (он есть у нас и в хранилище секретов Modal) и копия задачи, мог бы открыть этот проект.",
    "a.limits.2": "Что это ограничивает: только память, ключ только одного проекта на задачу, после задачи ничего не сохраняется, а код открыт. Наш код никогда не открывает проект вне вашей задачи, и мы не заглядываем в сохранённые страницы, поэтому злоупотребления разбираются по жалобам.",
    "q.lost": "Что будет, если я забуду пароль?",
    "a.lost.1": "Выберите новый в Настройках, в том браузере, где вы создали свои проекты. Если и этого браузера больше нет, сохранённые проекты открыть уже нельзя (если только при регистрации вы не сохранили файл на такой случай), и мы не можем их восстановить.",
    "a.lost.2": "Выберите такой, который трудно угадать: тот, кто попадёт в ваш аккаунт или в наше хранилище, мог бы попытаться его подобрать. Поэтому приложение требует не меньше 12 символов и отклоняет слабый пароль.",
    "q.check": "Как проверить это самостоятельно?",
    "a.check.1": "Сайт отдаёт файлы напрямую из репозитория, перечисленные с их хешами SHA-256 в каждом релизе (страница условий, где указан регистрационный номер продавца, — только по её хешу): скрипт в репозитории (verify_site.py) скачивает каждый файл, сравнивает его побайтно и проверяет заголовки безопасности. В инструментах разработчика вашего браузера загрузка в хранилище начинается с букв WTN1 и не содержит изображений; другой скрипт (verify_stored.py) проверяет каждый файл, сохранённый для одного из ваших проектов.",
    "a.check.2": "Ограничение: проверка охватывает только то, что было получено в тот момент. Тот, кто отдаёт страницу, запускает API или обработчик, мог бы изменить код; проверки позволяют любому заметить изменённую страницу, но не могут помешать один раз отдать другую страницу одному человеку.",
    "q.report": "Как сообщить о проблеме безопасности?",
    "a.report.1": "Как это сделать, сказано в SECURITY.md в репозитории. Исследования, проведённые добросовестно, приветствуются и не преследуются.",
    "sec.more": "Подробности на английском: {page}.",
    "sec.page": "страница о безопасности",
    "q.where": "Куда попадают мои страницы?",
    "a.where.1": "Они остаются на этом компьютере. Это приложение читает, переводит и вписывает текст на ваши страницы здесь, своими моделями, и по умолчанию отвечает только этому компьютеру (127.0.0.1). Переводчик Hy4 Flash из онлайн-версии здесь не предлагается.",
    "a.where.2": "Они уходят куда-либо ещё, только если вы сами это настроите: переводчик по другому адресу в config.toml ([llm] mode = \"external\") или подключённый к проекту ваш собственный ИИ-агент, который видит то, что читает.",
    "q.kept": "Как долго хранятся мои проекты?",
    "a.kept.1": "Пока вы их не удалите. Они хранятся в папке данных этого приложения на вашем компьютере. Ограничения в 1 день и 14 дней действуют только в онлайн-версии.",
    "q.openOwn": "Он правда с открытым кодом?",
    "a.openOwn.1": "Да. Это приложение — открытый код с GitHub под лицензией {agpl}: вы можете прочитать каждую строку, которая работает с вашими страницами.",
    "q.agentOwn": "Может ли мой собственный ИИ-агент редактировать мои проекты?",
    "tools.lede": "Универсальные инструменты с открытым кодом, которые сохраняют на ваше устройство картинки или страницы из интернета. Willtoon принимает с вашего устройства картинки, .zip / .cbz, .pdf и другое.",
    "tools.rights": "Для файлов, которые вы вправе использовать.",
    "tools.noticeH": "Обратите внимание.",
    "tools.notice": "Эти инструменты делают другие люди. Мы с ними не связаны, ни один не рекомендуем и ничего за них не получаем. Используйте их только для страниц, которыми вам можно пользоваться, и соблюдайте правила каждого сайта и закон: за это отвечаете вы. Willtoon работает только с файлами, которые вы добавляете, и ничего не скачивает за вас. Проверено {date}; инструменты могут измениться, поэтому перед установкой прочитайте их страницы.",
    "tools.noticeOwn": "Это независимые инструменты с открытым кодом, созданные другими людьми. Мы не связаны с ними, не рекомендуем их и ничего от них не получаем. Используйте их только для страниц и картинок, которые вы вправе использовать; вы сами отвечаете за то, как их применяете, и за соблюдение условий каждого сайта и закона. Willtoon работает с файлами, которые вы импортируете, откуда бы они ни были, и эти инструменты не являются его частью. Каждый инструмент проверен {date} (открытая лицензия, поддерживается, официальная страница); после этого инструменты могут измениться, поэтому перед установкой изучите их собственные страницы.",
    "tools.checked": "Проверено {date}. Ни один из этих инструментов нам не платит, и мы не платим ни одному из них.",
    "g.browser": "Ваш браузер (ничего устанавливать не нужно)",
    "g.ext": "Расширения браузера",
    "g.desktop": "Приложение для компьютера",
    "g.cli": "Командная строка",
    "g.phone": "Телефоны",
    "k.browser": "функция браузера",
    "k.ffExt": "расширение Firefox (есть и для Android)",
    "k.ext3": "расширение для Firefox, Chrome и Edge",
    "k.desktop": "приложение для компьютера",
    "k.cli": "командная строка",
    "k.phone": "телефон",
    "t.browser.name": "«Сохранить как…» в вашем браузере",
    "t.browser.line": "Любой браузер может сохранить страницу вместе с картинками (Сохранить как…) или одну картинку (правая кнопка → Сохранить картинку как…). В Safari сохраняйте картинки по одной.",
    "t.browser.meta": "Любой браузер для компьютера",
    "t.browser.link": "Справка Chrome",
    "t.picka.line": "Расширение браузера, которое сохраняет картинки с открытой вкладки по одной или все вместе в ZIP-файл.",
    "t.picka.fact": "Если сохраняете сразу много, выберите ZIP в настройках расширения: поле импорта принимает .zip, а не .tar.",
    "t.picka.meta": "Firefox (компьютер и Android)",
    "t.dai.line": "Расширение браузера, которое показывает список картинок с открытой страницы, фильтрует их по размеру или типу и сохраняет в ZIP-файл.",
    "t.dai.fact": "После установки и после некоторых обновлений открывает веб-страницу своего автора (в настройках расширения это можно отключить).",
    "t.httrack.line": "Программа для компьютера, которая копирует веб-страницы вместе с картинками в папку, чтобы читать их офлайн.",
    "t.gallerydl.line": "Программа для командной строки, которая скачивает в папку картинки из веб-галереи или коллекции.",
    "t.wget.line": "Программа для командной строки, которая скачивает файлы из интернета, в том числе страницу и отображаемые на ней картинки.",
    "t.android.name": "Android",
    "t.android.line": "Firefox с расширением Image Picka или долгое нажатие на картинку, чтобы сохранить её. Затем выберите картинки в поле импорта.",
    "t.ios.name": "iPhone и iPad",
    "t.ios.line": "Долгое нажатие на картинку → Сохранить в Фото или Сохранить в Файлы. Затем выберите картинки в поле импорта.",
    "t.ios.meta": "Встроено; других инструментов в списке нет",
    "m.os3": "Windows, macOS, Linux",
    "m.open": "Открытый код: {lic}",
    "m.ffstore": "Дополнения Firefox",
    "m.chrome": "Интернет-магазин Chrome",
    // 🤖 how to connect your own AI agent (Why Willtoon? answers)
    "a.agent.ask": "Чтобы подключить его, попросите ИИ-агента подключиться к Willtoon: откройте 🤖 Мой ИИ-агент, создайте адрес и передайте агенту. Если спросит как, скопируйте там готовую фразу.",
    "a.agent.chat": "Чат-приложения вроде Claude и ChatGPT добавляют адрес в своих настройках; «Настроить вручную» подскажет где, и даст строки для каждого приложения.",
    "a.agentOwn.ask": "Да, через MCP (Model Context Protocol). Просто попросите ИИ-агента подключиться к Willtoon. Если спросит как, скопируйте готовую фразу в ⚙ Настройки → Подключение агента.",
    "a.agentOwn.desk": "Claude Desktop и Настольное приложение ChatGPT добавляют его в настройках; «Настроить вручную» подскажет где и даст строки для каждого приложения с уже подставленной папкой.",
    "a.agentOwn.can": "Агент может читать и править проект как вы, а также запускать, останавливать и экспортировать проекты. Прочитанное им также передаётся ИИ-сервису агента на его условиях.",
  },
  "zh-hans": {
    "bar.label": "关于 Willtoon",
    "bar.why": "为什么选 Willtoon？",
    "bar.howto": "使用指南",
    "bar.tools": "实用工具",
    "bar.git": "GitHub",
    "bar.gitFull": "源代码（GitHub）",
    "bar.mailUs": "给我们发邮件",
    "bar.orWrite": "或发邮件至：",
    "bar.write": "发邮件至：",
    "bar.licence": "许可证（AGPL-3.0）",
    "bar.secpol": "安全政策",
    "hint.have": "有链接吗？",
    "hint.see": "查看实用工具",
    /* hosted */
    "bar.guides": "指南",
    /* /hosted */
    "tools.h": "实用的外部工具",
    /* hosted */
    "free.h": "Willtoon 免费工具", "free.other": "其他实用程序", "free.empty": "清空气泡", "free.emptyL": "拿到气泡已清空的页面。",
    "free.page": "翻译一页漫画", "free.pageL": "放进一页日文或韩文漫画，就能拿回英文版。",
    "free.convert": "转换文件（CBZ、ZIP、PDF）", "free.convertL": "把 CBZ、ZIP、PDF 或图片转成你需要的文件格式。",
    "free.letter": "在气泡里填字", "free.letterL": "输入你的文字，它会自动放进气泡里。",
    "free.cut": "裁剪和拼接长图", "free.cutL": "把长图切成多页，或把多页拼成一张长图。",
    /* /hosted */
    "q.see": "谁能看到我的页面？",
    "a.see.1": "你的页面在离开设备之前就在浏览器里加密，无论存在哪里都保持加密。在我们这边，只有我们自己在 Modal 上的任务会打开它们，而且只在内存里、只为你启动的那一项任务打开：GPU 任务；如果是不给任何页面嵌字的轻量操作，例如隐藏、显示、删除、撤销和重做，则由同一主机上使用同一把密钥的小型 CPU 任务打开。任务结束后，它就会忘掉这些页面。",
    "a.see.2": "我们把隐私放在第一位。翻译模型（默认是 Gemma 4）在我们自己的 GPU 任务里运行。唯一的例外是你可以自行选择的翻译模型 Hy4 Flash：这时你的页面图片和其中的文字会发送到 Fireworks 的 API，由它仅为我们处理（其不用于训练、不留存的承诺：{policy}）。",
    "a.see.policy": "Fireworks 的隐私政策",
    "q.keep": "你们把我的文件保存多久？",
    "a.keep.1": "不会太久。你的项目会从开始当天起保留 14 天；之后会连同你上传的所有内容一起永久删除。每个项目都会显示删除日期，你也可以自己提前删除。",
    "q.open": "Willtoon 真的是开源的吗？",
    "a.open.1": "是的。所有接触你页面的代码都在 {agpl} 许可证下公开：这个网页、API 服务器和 GPU 任务，以及加密格式和它的测试向量。你的浏览器收到的页面就是仓库里的原文件，每个版本都列出了它们的校验和，所以你可以核实正在运行的是什么。",
    "q.agent": "我自己的 AI 智能体能编辑我的项目吗？",
    "a.agent.1": "可以，通过 MCP（Model Context Protocol）。支持 MCP 的 AI 应用可以读取项目，并像你一样编辑：修改译文、在每一页修改名称、调整嵌字大小或位置、补上漏掉的文本框、用填充和画笔工具修整页面，以及撤销和重做。",
    "a.agent.2": "在这里用 🤖 我的 AI 智能体 按钮连接它。我们的中继只把每个请求转给你打开着的 Willtoon 标签页，密钥在那个标签页里，工作也由它来做；你的智能体读取或写入的内容会在途中经过中继，但中继不保存也不记录其中任何内容（它的日志行只写请求的种类和大小）。你的智能体读到的内容也会进入它所使用的 AI 服务，适用那个服务的条款。",
    "q.run": "我能在自己的电脑上运行 Willtoon 吗？",
    "a.run.1": "可以。同一个应用就在 GitHub 上。在你自己的电脑上，它用自带的模型读取、翻译并为你的页面嵌字，不需要账户。",
    "sec.h": "安全",
    "q.parts": "服务的各个部分分别能看到什么？",
    "a.parts.1": "浏览器生成密钥、加密你的文件并打开它们。托管网页的主机看不到你的任何东西。我们的 API 能看到你的账户 ID、项目 ID、时间、进度、页数、项目的设置、每个文件的类型和加密后的大小，以及你的点数，但看不到你的页面、其中的文字、项目名称、文件名、编辑内容或任何密钥。存储里有名称不透露内容的加密文件（图片的名称保留图片类型），以及只含数字、代码和 ID 的小型明文文件。",
    "a.parts.2": "登录服务保存你的电子邮件地址、登录时间、你使用的页面语言、你确认每个项目在开始 14 天后删除的时间、每个已登录会话的 IP 地址和浏览器，以及点数账本。大小、数量、文件类型和时间，我们的服务器都能看到。我们不保留你内容的日志，也绝不用它来训练。",
    "q.limits": "那你们或你们的主机还是能读到我的页面吗？",
    "a.limits.1": "原则上，任务进行期间可以。GPU 任务必须看到你的页面，才能读取、擦除并嵌字，而我们的 GPU 主机（Modal）可以读取正在运行的任务的内存；外部的人无法验证它运行的是哪些代码。Modal 最多保存每个封好的任务 7 天；谁持有 GPU 任务的私钥（我们和 Modal 的密钥库都持有），再拿到任务的一份副本，就能打开那个项目。",
    "a.limits.2": "起限制作用的是：只在内存里处理、每项任务只用一个项目的密钥、任务结束后什么都不留，以及代码公开。我们的代码绝不会打开你任务之外的项目，我们也不查看存储的页面，所以滥用是根据举报来处理的。",
    "q.lost": "如果我忘了密码怎么办？",
    "a.lost.1": "在当初制作项目的浏览器中打开设置，设一个新密码。如果那个浏览器也没有了，已存的项目就再也打不开（除非你注册时为此保存过一个文件），我们也无法恢复它们。",
    "a.lost.2": "请选一个难猜的密码：如果有人进入了你的账户或我们的存储空间，可能会试着猜这个密码。因此应用要求至少 12 个字符，不接受弱密码。",
    "q.check": "我怎么自己验证这些？",
    "a.check.1": "网站提供的是仓库里的原文件，每次发布都会附带它们的 SHA-256 哈希列表（包含卖家注册号的条款页面仅提供哈希）：仓库里的一个脚本（verify_site.py）会下载每个文件，逐字节比对，并检查安全标头。在浏览器的开发者工具中，上传到存储的数据以字母 WTN1 开头，不包含图片；另一个脚本（verify_stored.py）会检查你某个项目下保存的每一个文件。",
    "a.check.2": "局限：检查只覆盖它当时收到的内容。提供页面、运行 API 或任务的一方可以更改代码；检查能让任何人发现被改动的页面，但无法阻止某一次只向某个人提供另一个页面。",
    "q.report": "我怎么报告安全问题？",
    "a.report.1": "仓库里的 SECURITY.md 写明了方法。我们欢迎善意的研究，也不会追究。",
    "sec.more": "完整细节（英文）：{page}。",
    "sec.page": "安全页面",
    "q.where": "我的页面会去哪里？",
    "a.where.1": "留在这台电脑上。这个应用在本地用自带模型读取、翻译你的页面并嵌字，默认只响应这台电脑（127.0.0.1）。这里不提供在线版的 Hy4 Flash 翻译模型。",
    "a.where.2": "只有你自己设置时才会发往别处：在 config.toml 里指定另一个地址的翻译器（[llm] mode = \"external\"），或者将你自己的 AI 智能体连接到某个项目，它能看到自己读取的内容。",
    "q.kept": "我的项目会保留多久？",
    "a.kept.1": "直到你删除为止。它们保存在你电脑上这个应用的数据文件夹里。1 天和 14 天的限制只有在线版才有。",
    "q.openOwn": "真的是开源的吗？",
    "a.openOwn.1": "是的。这个应用就是 GitHub 上的公开代码，采用 {agpl} 许可证：接触你页面的每一行代码你都能读到。",
    "q.agentOwn": "我自己的 AI 智能体能编辑我的项目吗？",
    "tools.lede": "把网上的图片或页面保存到你设备的通用开源工具。Willtoon 从你的设备导入图片、.zip / .cbz、.pdf 等。",
    "tools.rights": "用于你有权使用的文件。",
    "tools.noticeH": "说明。",
    "tools.notice": "这些工具是别人做的。我们与它们没有关联，不推荐其中任何一个，也没有从中获得任何好处。请只用于你有权使用的页面，并遵守各网站的规定和法律，这由你自己负责。Willtoon 只处理你添加的文件，不会替你获取任何东西。检查日期：{date}；工具可能会有变化，安装前请先查看它们各自的页面。",
    "tools.noticeOwn": "这些是别人做的独立开源工具。我们与它们没有关联，不为它们背书，也没有从它们那里得到任何东西。只用于你有权使用的页面和图片；怎么使用它们，以及遵守每个网站的条款和法律，由你自己负责。Willtoon 处理你导入的文件，不论它们来自哪里，这些工具并不属于它。每个工具都在 {date} 检查过（开源许可证、仍在维护、官方页面）；之后工具可能会变，所以安装前请先读它们自己的页面。",
    "tools.checked": "{date} 检查过。这里的工具没有一个向我们付钱，我们也不向任何一个付钱。",
    "g.browser": "你的浏览器（无需安装）",
    "g.ext": "浏览器扩展",
    "g.desktop": "桌面应用",
    "g.cli": "命令行",
    "g.phone": "手机",
    "k.browser": "浏览器功能",
    "k.ffExt": "Firefox 扩展（Android 上也能用）",
    "k.ext3": "Firefox、Chrome 和 Edge 扩展",
    "k.desktop": "桌面应用",
    "k.cli": "命令行",
    "k.phone": "手机",
    "t.browser.name": "浏览器自带的“另存为…”",
    "t.browser.line": "每个浏览器都能把一个页面连同图片保存下来（另存为…），或只保存一张图片（右键 → 图片另存为…）。在 Safari 里，请一张一张保存图片。",
    "t.browser.meta": "所有桌面浏览器",
    "t.browser.link": "Chrome 帮助",
    "t.picka.line": "一个浏览器扩展，把当前标签页的图片一张张保存，或打包成一个 ZIP 文件一起保存。",
    "t.picka.fact": "一次保存很多张时，请在扩展的选项里选 ZIP：导入框接受 .zip，不接受 .tar。",
    "t.picka.meta": "Firefox（桌面和 Android）",
    "t.dai.line": "一个浏览器扩展，列出当前页面的图片，按大小或类型筛选，再保存成一个 ZIP 文件。",
    "t.dai.fact": "安装后以及某些更新后会打开作者的网页（可在它的选项里关掉）。",
    "t.httrack.line": "一个桌面程序，把网页连同图片复制到一个文件夹里，方便离线阅读。",
    "t.gallerydl.line": "一个命令行程序，把网页图库或合集里的图片下载到一个文件夹里。",
    "t.wget.line": "一个命令行程序，从网上下载文件，包括一个页面和它显示的图片。",
    "t.android.name": "Android",
    "t.android.line": "在 Firefox 里装 Image Picka 扩展，或长按图片保存。然后在导入框里选择图片。",
    "t.ios.name": "iPhone 和 iPad",
    "t.ios.line": "长按图片 → 存储到“照片”或存储到“文件”。然后在导入框里选择图片。",
    "t.ios.meta": "系统自带；没有列出其他工具",
    "m.os3": "Windows、macOS、Linux",
    "m.open": "开源：{lic}",
    "m.ffstore": "Firefox 附加组件",
    "m.chrome": "Chrome 应用商店",
    // 🤖 how to connect your own AI agent (Why Willtoon? answers)
    "a.agent.ask": "要连接的话，直接让你的 AI 智能体连接 Willtoon 就行：打开 🤖 我的 AI 智能体，生成一个地址给它。如果它问怎么连，复制那里准备好的句子。",
    "a.agent.chat": "Claude、ChatGPT 等聊天应用需在各自设置里添加地址；“手动设置”里写明了位置和各应用的命令。",
    "a.agentOwn.ask": "可以，通过 MCP（Model Context Protocol）。直接让你的 AI 智能体连接 Willtoon 就行。如果它问怎么连，请复制 ⚙ 设置 → 智能体连接 中准备好的句子。",
    "a.agentOwn.desk": "Claude Desktop 和 ChatGPT 桌面应用需在各自设置里添加；那里的“手动设置”写明了位置和各应用的命令，并已填好这台电脑的文件夹。",
    "a.agentOwn.can": "你的智能体可以像你一样读取和编辑项目，还能启动、停止和导出项目。智能体读取的内容也会按其所用 AI 服务的条款发送给该服务。",
  },
  "zh-hant": {
    "bar.label": "關於 Willtoon",
    "bar.why": "為什麼選 Willtoon？",
    "bar.howto": "使用指南",
    "bar.tools": "實用工具",
    "bar.git": "GitHub",
    "bar.gitFull": "原始碼（GitHub）",
    "bar.mailUs": "寄信給我們",
    "bar.orWrite": "或寫信到：",
    "bar.write": "寫信到：",
    "bar.licence": "授權（AGPL-3.0）",
    "bar.secpol": "安全政策",
    "hint.have": "有連結嗎？",
    "hint.see": "查看實用工具",
    /* hosted */
    "bar.guides": "指南",
    /* /hosted */
    "tools.h": "實用的外部工具",
    /* hosted */
    "free.h": "Willtoon 免費工具", "free.other": "其他實用程式", "free.empty": "清空氣泡", "free.emptyL": "取得氣泡已清空的頁面。",
    "free.page": "翻譯一頁漫畫", "free.pageL": "放進一頁日文或韓文漫畫，就能拿回英文版。",
    "free.convert": "轉換檔案（CBZ、ZIP、PDF）", "free.convertL": "將 CBZ、ZIP、PDF 或圖片轉成你需要的檔案格式。",
    "free.letter": "在氣泡裡填字", "free.letterL": "輸入你的文字，它會自動放進氣泡裡。",
    "free.cut": "裁切與合併長圖", "free.cutL": "把長圖切成多頁，或把多頁合併成一張長圖。",
    /* /hosted */
    "q.see": "誰能看到我的頁面？",
    "a.see.1": "你的頁面在離開裝置之前就在瀏覽器裡加密，無論存在哪裡都保持加密。在我們這邊，只有我們自己在 Modal 上的任務會開啟它們，而且只在記憶體裡、只為你啟動的那一項任務開啟：GPU 任務；如果是不替任何頁面嵌字的輕量操作，例如隱藏、顯示、刪除、復原和重做，則由同一主機上使用同一把金鑰的小型 CPU 任務開啟。任務結束後，它就會忘掉這些頁面。",
    "a.see.2": "我們把隱私放在第一位。翻譯模型（預設是 Gemma 4）在我們自己的 GPU 處理程式裡執行。唯一的例外是你可以自行選擇的 Hy4 Flash：這時你的頁面圖片和其中的文字會傳送到 Fireworks 的 API，由它僅為我們處理（其不用於訓練、不留存的承諾：{policy}）。",
    "a.see.policy": "Fireworks 的隱私權政策",
    "q.keep": "你們把我的檔案保存多久？",
    "a.keep.1": "不會久。你的專案會從開始當天起保留 14 天；之後會連同你上傳的所有內容一起永久刪除。每個專案都會顯示它將被刪除的日期，你也可以自己提前刪除。",
    "q.open": "Willtoon 真的是開源的嗎？",
    "a.open.1": "是的。所有接觸你頁面的程式碼都在 {agpl} 授權下公開：這個網頁、API 伺服器和 GPU 任務，以及加密格式和它的測試向量。你的瀏覽器收到的頁面就是儲存庫裡的原檔案，每個版本都列出了它們的校驗碼，所以你可以核對正在執行的是什麼。",
    "q.agent": "我自己的 AI 代理程式能編輯我的專案嗎？",
    "a.agent.1": "可以，透過 MCP（Model Context Protocol）。支援 MCP 的 AI 應用程式可以讀取專案，並像你一樣編輯：修改譯文、在每一頁改一個名字、調整或移動嵌字、補上漏掉的文字框、用填色和畫筆工具修整頁面、復原和重做。",
    "a.agent.2": "在這裡用 🤖 我的 AI 代理程式 按鈕連接它。我們的中繼只把每個請求轉給你開著的 Willtoon 分頁，金鑰在那個分頁裡，工作也由它來做；你的代理程式讀取或寫入的內容會在途中經過中繼，但中繼不保存也不記錄其中任何內容（它的記錄行只寫請求的種類和大小）。你的代理程式讀到的內容也會進入它所使用的 AI 服務，適用那個服務的條款。",
    "q.run": "我能在自己的電腦上執行 Willtoon 嗎？",
    "a.run.1": "可以。同一個應用程式就在 GitHub 上。在你自己的電腦上，它用內建的模型讀取、翻譯並為你的頁面嵌字，不需要帳戶。",
    "sec.h": "安全",
    "q.parts": "服務的各個部分分別能看到什麼？",
    "a.parts.1": "瀏覽器產生金鑰、加密你的檔案並開啟它們。託管網頁的主機看不到你的任何東西。我們的 API 能看到你的帳戶 ID、專案 ID、時間、進度、頁數、專案的設定、每個檔案的類型和加密後的大小，以及你的點數，但看不到你的頁面、其中的文字、專案名稱、檔名、編輯內容或任何金鑰。儲存空間裡有名稱不透露內容的加密檔案（圖片的名稱保留圖片類型），以及只含數字、代碼和 ID 的小型明文檔案。",
    "a.parts.2": "登入服務保存你的電子郵件地址、登入時間、你使用的頁面語言、你確認每個專案會在開始 14 天後刪除的時間、每個已登入工作階段的 IP 位址和瀏覽器，以及點數帳本。大小、數量、檔案類型和時間，我們的伺服器都能看到。我們不保留你的內容紀錄，也絕不用它來訓練。",
    "q.limits": "那你們或你們的主機還是能讀到我的頁面嗎？",
    "a.limits.1": "原則上，任務進行期間可以。GPU 任務必須看到你的頁面，才能進行辨識、擦除和嵌字，而我們的 GPU 主機（Modal）可以讀取執行中任務的記憶體；外部人員無法驗證它執行的是哪份程式碼。Modal 最多保留每個封存任務 7 天；只要持有 GPU 任務的私鑰（我們和 Modal 的金鑰庫都持有）並取得任務副本，就能開啟該專案。",
    "a.limits.2": "限制條件如下：僅在記憶體中處理、每項任務只使用一個專案的金鑰、任務結束後不保留任何內容，以及程式碼公開。我們的程式碼絕不會開啟你任務以外的專案，我們也不會查看已儲存的頁面，因此濫用行為均依檢舉處理。",
    "q.lost": "如果我忘了密碼怎麼辦？",
    "a.lost.1": "在當初製作專案的瀏覽器中開啟設定，設一個新密碼。如果那個瀏覽器也沒有了，已儲存的專案就再也無法開啟（除非你註冊時為此儲存過一個檔案），我們也無法復原它們。",
    "a.lost.2": "請選一個難猜的密碼：如果有人進入了你的帳戶或我們的儲存空間，可能會試著猜這個密碼。因此應用程式要求至少 12 個字元，不接受弱密碼。",
    "q.check": "我怎麼自己驗證這些？",
    "a.check.1": "網站提供的是儲存庫裡的原始檔案，每次發布都會列出它們的 SHA-256 雜湊值（包含賣家登記編號的條款頁面僅列出雜湊值）：儲存庫中的一個腳本（verify_site.py）會下載每個檔案，逐位元組比對並檢查安全標頭。在瀏覽器的開發者工具中，上傳到儲存空間的資料會以字母 WTN1 開頭且不含圖片；另一個腳本（verify_stored.py）會檢查你某個專案所儲存的每一個檔案。",
    "a.check.2": "限制：檢查只涵蓋它當時收到的內容。提供頁面、執行 API 或任務的一方可以更改程式碼；檢查能讓任何人發現被改動的頁面，但無法阻止某一次只向某個人提供另一個頁面。",
    "q.report": "我怎麼回報安全問題？",
    "a.report.1": "儲存庫裡的 SECURITY.md 說明了方法。我們歡迎善意的研究，也不會追究。",
    "sec.more": "完整細節（英文）：{page}。",
    "sec.page": "安全頁面",
    "q.where": "我的頁面會去哪裡？",
    "a.where.1": "留在這台電腦上。這個應用程式在這裡使用內建模型為你的頁面進行辨識、翻譯和嵌字，預設只回應這台電腦（127.0.0.1）。這裡不提供線上版的 Hy4 Flash 翻譯器。",
    "a.where.2": "只有你自己設定時才會傳到別處：在 config.toml 中指定另一個位址的翻譯器（[llm] mode = \"external\"），或是將你自己的 AI 代理程式連線到某個專案，它會看到自己讀取的內容。",
    "q.kept": "我的專案保存多久？",
    "a.kept.1": "直到你刪除為止。它們儲存在你電腦中這個應用程式的資料目錄裡。1 天和 14 天的限制僅適用於線上版。",
    "q.openOwn": "真的是開源的嗎？",
    "a.openOwn.1": "是的。這個應用程式就是 GitHub 上的公開程式碼，採用 {agpl} 授權：接觸你頁面的每一行程式碼你都能讀到。",
    "q.agentOwn": "我自己的 AI 代理程式能編輯我的專案嗎？",
    "tools.lede": "把網路上的圖片或頁面儲存到你裝置的通用開源工具。Willtoon 從你的裝置匯入圖片、.zip / .cbz、.pdf 等。",
    "tools.rights": "用於你有權使用的檔案。",
    "tools.noticeH": "注意事項。",
    "tools.notice": "這些工具是別人做的。我們與它們沒有關聯，不推薦其中任何一個，也沒有從中獲得任何好處。請只用於你有權使用的頁面，並遵守各網站的規定和法律，這由你自己負責。Willtoon 只處理你加入的檔案，不會替你取得任何東西。檢查日期：{date}；工具可能會有變化，安裝前請先查看它們各自的頁面。",
    "tools.noticeOwn": "這些是別人做的獨立開源工具。我們與它們沒有關聯，不為它們背書，也沒有從它們那裡得到任何東西。只用於你有權使用的頁面和圖片；怎麼使用它們，以及遵守每個網站的條款和法律，由你自己負責。Willtoon 處理你匯入的檔案，不論它們來自哪裡，這些工具並不屬於它。每個工具都在 {date} 檢查過（開源授權、仍在維護、官方頁面）；之後工具可能會變，所以安裝前請先讀它們自己的頁面。",
    "tools.checked": "{date} 已檢查。這裡沒有任何工具付費給我們，我們也沒有付費給任何工具。",
    "g.browser": "你的瀏覽器（無需安裝）",
    "g.ext": "瀏覽器擴充功能",
    "g.desktop": "桌面應用程式",
    "g.cli": "命令列",
    "g.phone": "手機",
    "k.browser": "瀏覽器功能",
    "k.ffExt": "Firefox 擴充功能（Android 上也能用）",
    "k.ext3": "Firefox、Chrome 和 Edge 擴充功能",
    "k.desktop": "桌面應用程式",
    "k.cli": "命令列",
    "k.phone": "手機",
    "t.browser.name": "瀏覽器內建的「另存新檔…」",
    "t.browser.line": "每個瀏覽器都能把一個頁面連同圖片儲存下來（另存新檔…），或只儲存一張圖片（按右鍵 → 另存圖片…）。在 Safari 裡，請一張一張儲存圖片。",
    "t.browser.meta": "所有桌面瀏覽器",
    "t.browser.link": "Chrome 說明",
    "t.picka.line": "一個瀏覽器擴充功能，把目前分頁的圖片一張張儲存，或打包成一個 ZIP 檔一起儲存。",
    "t.picka.fact": "一次儲存很多張時，請在擴充功能的選項裡選 ZIP：匯入框接受 .zip，不接受 .tar。",
    "t.picka.meta": "Firefox（桌面和 Android）",
    "t.dai.line": "一個瀏覽器擴充功能，列出目前頁面的圖片，依大小或類型篩選，再儲存成一個 ZIP 檔。",
    "t.dai.fact": "安裝後以及某些更新後會開啟作者的網頁（可在它的選項裡關掉）。",
    "t.httrack.line": "一個桌面程式，把網頁連同圖片複製到一個資料夾裡，方便離線閱讀。",
    "t.gallerydl.line": "一個命令列程式，把網頁圖庫或合集裡的圖片下載到一個資料夾裡。",
    "t.wget.line": "一個命令列程式，從網路下載檔案，包括一個頁面和它顯示的圖片。",
    "t.android.name": "Android",
    "t.android.line": "在 Firefox 裡裝 Image Picka 擴充功能，或長按圖片儲存。然後在匯入框裡選擇圖片。",
    "t.ios.name": "iPhone 和 iPad",
    "t.ios.line": "長按圖片 → 加入「照片」或儲存到「檔案」。然後在匯入框裡選擇圖片。",
    "t.ios.meta": "系統內建；沒有列出其他工具",
    "m.os3": "Windows、macOS、Linux",
    "m.open": "開源：{lic}",
    "m.ffstore": "Firefox 附加元件",
    "m.chrome": "Chrome 線上應用程式商店",
    // 🤖 how to connect your own AI agent (Why Willtoon? answers)
    "a.agent.ask": "要連線的話，直接請你的 AI 代理程式連線到 Willtoon 就行：開啟 🤖 我的 AI 代理程式，建立一個位址交給它。如果它問怎麼連，複製那裡準備好的句子。",
    "a.agent.chat": "Claude、ChatGPT 等聊天應用程式需在各自設定裡新增位址；「手動設定」寫明了位置與各應用程式的指令。",
    "a.agentOwn.ask": "可以，透過 MCP（Model Context Protocol）。直接請你的 AI 代理程式連線到 Willtoon 就行。如果它問怎麼連，請複製 ⚙ 設定 → 代理程式連線 中準備好的句子。",
    "a.agentOwn.desk": "Claude Desktop 與 ChatGPT 桌面應用程式需在各自設定裡新增；那裡的「手動設定」寫明了位置與各應用程式的指令，並已填好這台電腦的資料夾。",
    "a.agentOwn.can": "你的代理程式可以像你一樣讀取與編輯專案，也能啟動、停止與匯出專案。代理程式讀取的內容也會依其所用 AI 服務的條款傳送給該服務。",
  },
  uk: {
    "bar.label": "Про Willtoon",
    "bar.why": "Чому Willtoon?",
    "bar.howto": "Інструкція",
    "bar.tools": "Корисні інструменти",
    "bar.git": "GitHub",
    "bar.gitFull": "Вихідний код (GitHub)",
    "bar.mailUs": "Написати нам",
    "bar.orWrite": "Або напишіть на:",
    "bar.write": "Напишіть на:",
    "bar.licence": "Ліцензія (AGPL-3.0)",
    "bar.secpol": "Політика безпеки",
    "hint.have": "Є посилання?",
    "hint.see": "Дивитися корисні інструменти",
    /* hosted */
    "bar.guides": "Посібники",
    /* /hosted */
    "tools.h": "Корисні зовнішні інструменти",
    /* hosted */
    "free.h": "Безкоштовні інструменти Willtoon", "free.other": "Інші корисні програми", "free.empty": "Очистити бульбашки", "free.emptyL": "Отримайте сторінку з порожніми бульбашками.",
    "free.page": "Перекласти одну сторінку", "free.pageL": "Додайте одну сторінку японською чи корейською — повернемо англійською.",
    "free.convert": "Конвертувати файли (CBZ, ZIP, PDF)", "free.convertL": "Перетворіть CBZ, ZIP, PDF чи зображення в потрібний файл.",
    "free.letter": "Вписати текст у бульбашки", "free.letterL": "Введіть свої слова, і вони вмістяться в бульбашці.",
    "free.cut": "Різати та склеювати стрічки", "free.cutL": "Розріжте стрічку на сторінки або склейте їх в одну.",
    /* /hosted */
    "q.see": "Хто може бачити мої сторінки?",
    "a.see.1": "Ваші сторінки шифруються у вашому браузері, перш ніж залишити пристрій, і лишаються зашифрованими, де б їх не зберігали. З нашого боку їх відкриває лише наше власне завдання на Modal, у своїй пам’яті, для тієї єдиної задачі, яку ви запустили: GPU-завдання або, для легких дій, під час яких текст на сторінки не вписується, наприклад приховування, показу, видалення, скасування та повторення, невелика CPU-задача на тому самому хості з тим самим ключем. Коли задача закінчується, вона їх «забуває».",
    "a.see.2": "Для нас конфіденційність насамперед. Модель перекладу (за замовчуванням Gemma 4) працює всередині нашого власного завдання GPU. Єдиний виняток — Hy4 Flash, перекладач на ваш вибір: тоді зображення ваших сторінок і їхній текст надсилаються до API Fireworks, який обробляє їх лише для нас (його зобов’язання не використовувати їх для навчання й не зберігати їх: {policy}).",
    "a.see.policy": "політика конфіденційності Fireworks",
    "q.keep": "Як довго ви зберігаєте мої файли?",
    "a.keep.1": "Недовго. Ваш проєкт зберігається 14 днів від дня, коли ви його почали; після цього він видаляється назавжди разом з усім, що ви завантажили. У кожного проєкту показано дату видалення, і ви можете видалити його самі раніше.",
    "q.open": "Willtoon справді з відкритим кодом?",
    "a.open.1": "Так. Увесь код, що торкається ваших сторінок, відкритий за ліцензією {agpl}: ця вебсторінка, сервер API та GPU-завдання разом із форматом шифрування та його тестовими векторами. Сторінка, яку отримує ваш браузер, складається з власних файлів репозиторію, перелічених із їхніми контрольними сумами в кожному випуску, тож ви можете перевірити, що саме працює.",
    "q.agent": "Чи може мій власний ШІ-агент редагувати мої проєкти?",
    "a.agent.1": "Так, через MCP (Model Context Protocol). ШІ-застосунок, що підтримує MCP, може прочитати проєкт і редагувати його так само, як ви: змінити переклад, виправити ім’я на кожній сторінці, змінити розмір чи пересунути верстку, додати пропущене поле тексту, підправляти сторінку інструментами «Заливка» і «Пензель», скасовувати й повторювати.",
    "a.agent.2": "Тут ви підключаєте його кнопкою 🤖 Мій ШІ-агент. Наш ретранслятор лише передає кожен запит до вашої відкритої вкладки Willtoon, яка має ваш ключ і виконує роботу; те, що ваш агент читає чи пише, дорогою проходить через ретранслятор, а ретранслятор нічого з цього не зберігає й не записує в журнал (у його рядку журналу вказано лише вид запиту та його розмір). Те, що читає ваш агент, потрапляє також до ШІ-сервісу, яким користується ваш агент, на умовах цього сервісу.",
    "q.run": "Чи можу я запустити Willtoon на власному комп’ютері?",
    "a.run.1": "Так. Той самий застосунок є на GitHub. На вашому власному комп’ютері він читає, перекладає й складає ваші сторінки своїми моделями, без облікового запису.",
    "sec.h": "Безпека",
    "q.parts": "Що бачить кожна частина сервісу?",
    "a.parts.1": "Ваш браузер створює ключі, шифрує ваші файли й відкриває їх. Хост вебсторінки не бачить нічого вашого. Наш API бачить ідентифікатор вашого облікового запису, ідентифікатори проєктів, час, перебіг, кількість сторінок, налаштування проєкту, тип і зашифрований розмір кожного файлу та ваші кредити, але ніколи не бачить ваших сторінок, їхнього тексту, назв проєктів, імен файлів, правок чи будь-яких ключів. У сховищі лежать зашифровані файли з іменами, що нічого не кажуть про вміст (ім’я картинки зберігає її тип), і невеликі відкриті файли лише з числами, кодами й ідентифікаторами.",
    "a.parts.2": "Служба входу зберігає вашу адресу електронної пошти, час входу, мову сторінок, якою ви користуєтеся, час, коли ви підтвердили, що кожен проєкт видаляється через 14 днів після його початку, IP-адресу й браузер кожного сеансу та журнал кредитів. Розміри, кількості, типи файлів і час видно нашим серверам. Ми не ведемо журналів вашого вмісту і ніколи не навчаємо на ньому моделі.",
    "q.limits": "Чи могли б ви або ваші хости все одно прочитати мої сторінки?",
    "a.limits.1": "У принципі так, під час задачі. GPU-завданню потрібно бачити ваші сторінки, щоб прочитати їх, стерти текст і нанести написи, а наш GPU-хост (Modal) міг би прочитати пам’ять завдання, що працює; ззовні ніхто не може перевірити, який код він запускає. Modal зберігає кожну запечатану задачу до 7 днів, і той, хто має закритий ключ GPU-завдання, як ми та сховище секретів Modal, разом із копією задачі міг би відкрити цей проєкт.",
    "a.limits.2": "Що це обмежує: лише пам’ять, ключ лише одного проєкту на задачу, після задачі нічого не зберігається, а код відкритий. Наш код ніколи не відкриває проєкт поза вашою задачею, і ми не зазираємо у збережені сторінки, тож зловживання розглядаються за скаргами.",
    "q.lost": "Що буде, якщо я забуду пароль?",
    "a.lost.1": "Виберіть новий у Налаштуваннях, у тому браузері, де ви створили свої проєкти. Якщо й цього браузера вже немає, збережені проєкти відкрити більше не можна (хіба що під час реєстрації ви зберегли файл на такий випадок), і ми не можемо їх відновити.",
    "a.lost.2": "Виберіть такий, який важко вгадати: той, хто потрапить у ваш обліковий запис чи наше сховище, міг би спробувати його підібрати. Тому застосунок вимагає щонайменше 12 символів і відхиляє слабкий пароль.",
    "q.check": "Як я можу перевірити це сам?",
    "a.check.1": "Сайт віддає файли безпосередньо з репозиторію, перелічені з їхніми хешами SHA-256 у кожному релізі (сторінка умов, де зазначено реєстраційний номер продавця, — лише за її хешем): скрипт у репозиторії (verify_site.py) завантажує кожен файл, порівнює його побайтно та перевіряє заголовки безпеки. В інструментах розробника вашого браузера вивантаження до сховища починається з літер WTN1 і не містить жодного зображення; інший скрипт (verify_stored.py) перевіряє кожен файл, збережений для одного з ваших проєктів.",
    "a.check.2": "Межа: перевірка охоплює те, що отримала, у той момент. Той, хто віддає сторінку або запускає API чи завдання, міг би змінити код; перевірки дають змогу будь-кому помітити змінену сторінку, але не можуть завадити один раз віддати іншу сторінку одній людині.",
    "q.report": "Як повідомити про проблему безпеки?",
    "a.report.1": "Як це зробити, сказано в SECURITY.md у репозиторії. Дослідження, проведені сумлінно, вітаються і не переслідуються.",
    "sec.more": "Усі подробиці, англійською: {page}.",
    "sec.page": "сторінка про безпеку",
    "q.where": "Куди йдуть мої сторінки?",
    "a.where.1": "Вони залишаються на цьому комп’ютері. Цей застосунок читає, перекладає й складає ваші сторінки тут, своїми моделями, і за замовчуванням відповідає лише цьому комп’ютеру (127.0.0.1). Перекладач Hy4 Flash розміщеного сервісу тут не пропонується.",
    "a.where.2": "Вони йдуть кудись ще, лише якщо ви самі це налаштуєте: перекладач за іншою адресою в config.toml ([llm] mode = \"external\") або ваш власний ШІ-агент, підключений до проєкту, який бачить те, що читає.",
    "q.kept": "Як довго зберігаються мої проєкти?",
    "a.kept.1": "Доки ви їх не видалите. Вони лежать у папці даних цього застосунку на вашому комп’ютері. Обмеження в 1 день і 14 днів є лише в розміщеному сервісі.",
    "q.openOwn": "Він справді з відкритим кодом?",
    "a.openOwn.1": "Так. Цей застосунок — відкритий код із GitHub за ліцензією {agpl}: ви можете прочитати кожен рядок, що торкається ваших сторінок.",
    "q.agentOwn": "Чи може мій власний ШІ-агент редагувати мої проєкти?",
    "tools.lede": "Універсальні інструменти з відкритим кодом, які зберігають на ваш пристрій зображення чи сторінки з інтернету. Willtoon бере з вашого пристрою зображення, .zip / .cbz, .pdf та інше.",
    "tools.rights": "Для файлів, якими вам дозволено користуватися.",
    "tools.noticeH": "Зверніть увагу.",
    "tools.notice": "Ці інструменти роблять інші люди. Ми з ними не пов’язані, жодного не рекомендуємо й нічого за них не отримуємо. Користуйтеся ними лише для сторінок, якими вам дозволено користуватися, і дотримуйтеся правил кожного сайту та закону: за це відповідаєте ви. Willtoon працює лише з файлами, які ви додаєте, і нічого не завантажує за вас. Перевірено {date}; інструменти можуть змінитися, тож перед встановленням прочитайте їхні сторінки.",
    "tools.noticeOwn": "Це незалежні інструменти з відкритим кодом, створені іншими людьми. Ми не пов’язані з ними, не рекомендуємо їх і нічого від них не отримуємо. Користуйтеся ними лише для сторінок і зображень, якими вам дозволено користуватися; ви самі відповідаєте за те, як їх використовуєте, і за дотримання умов кожного сайту та закону. Willtoon працює з файлами, які ви імпортуєте, звідки б вони не були, і ці інструменти не входять до нього. Кожен інструмент перевірено {date} (ліцензія з відкритим кодом, підтримується, офіційна сторінка); потім інструменти можуть змінитися, тож перед встановленням прочитайте їхні власні сторінки.",
    "tools.checked": "Перевірено {date}. Жоден інструмент тут не платить нам, і ми не платимо жодному.",
    "g.browser": "Ваш браузер (нічого встановлювати не треба)",
    "g.ext": "Розширення браузера",
    "g.desktop": "Застосунок для комп’ютера",
    "g.cli": "Командний рядок",
    "g.phone": "Телефони",
    "k.browser": "функція браузера",
    "k.ffExt": "розширення Firefox (є й для Android)",
    "k.ext3": "розширення для Firefox, Chrome і Edge",
    "k.desktop": "застосунок для комп’ютера",
    "k.cli": "командний рядок",
    "k.phone": "телефон",
    "t.browser.name": "«Зберегти як…» у вашому браузері",
    "t.browser.line": "Будь-який браузер може зберегти сторінку разом із зображеннями (Зберегти як…) або одне зображення (права кнопка → Зберегти зображення як…). У Safari зберігайте зображення по одному.",
    "t.browser.meta": "Будь-який браузер для комп’ютера",
    "t.browser.link": "Довідка Chrome",
    "t.picka.line": "Розширення браузера, яке зберігає зображення відкритої вкладки по одному або всі разом у ZIP-файл.",
    "t.picka.fact": "Коли зберігаєте багато одразу, виберіть ZIP у налаштуваннях розширення: поле імпорту приймає .zip, а не .tar.",
    "t.picka.meta": "Firefox (комп’ютер і Android)",
    "t.dai.line": "Розширення браузера, яке перелічує зображення відкритої сторінки, відбирає їх за розміром чи типом і зберігає в ZIP-файл.",
    "t.dai.fact": "Після встановлення та після деяких оновлень відкриває вебсторінку свого автора (у налаштуваннях розширення це можна вимкнути).",
    "t.httrack.line": "Програма для комп’ютера, яка копіює вебсторінки разом із зображеннями в папку, щоб читати їх офлайн.",
    "t.gallerydl.line": "Програма для командного рядка, яка завантажує в папку зображення вебгалереї чи колекції.",
    "t.wget.line": "Програма для командного рядка, яка завантажує файли з інтернету, зокрема сторінку та зображення, які вона показує.",
    "t.android.name": "Android",
    "t.android.line": "Firefox із розширенням Image Picka або довге натискання на зображення, щоб зберегти його. Потім виберіть зображення в полі імпорту.",
    "t.ios.name": "iPhone та iPad",
    "t.ios.line": "Довге натискання на зображення → Зберегти до Фото або Зберегти у Файли. Потім виберіть зображення в полі імпорту.",
    "t.ios.meta": "Вбудовано; інших інструментів у списку немає",
    "m.os3": "Windows, macOS, Linux",
    "m.open": "Відкритий код: {lic}",
    "m.ffstore": "Додатки Firefox",
    "m.chrome": "Інтернет-магазин Chrome",
    // 🤖 how to connect your own AI agent (Why Willtoon? answers)
    "a.agent.ask": "Щоб підключити його, попросіть ШІ-агента підключитися до Willtoon: відкрийте 🤖 Мій ШІ-агент, створіть адресу й передайте агенту. Якщо запитає як, скопіюйте готову фразу там.",
    "a.agent.chat": "Чат-застосунки на кшталт Claude та ChatGPT додають адресу у своїх налаштуваннях; «Налаштувати вручну» покаже де, і дасть рядки для кожного застосунку.",
    "a.agentOwn.ask": "Так, через MCP (Model Context Protocol). Просто попросіть ШІ-агента підключитися до Willtoon. Якщо запитає як, скопіюйте готову фразу в ⚙ Налаштування → З’єднання з агентом.",
    "a.agentOwn.desk": "Claude Desktop і Настільний застосунок ChatGPT додають це в налаштуваннях; «Налаштувати вручну» покаже де і дасть рядки для кожного застосунку вже з папкою цього комп’ютера.",
    "a.agentOwn.can": "Агент може читати й редагувати проєкт як ви, а також запускати, зупиняти й експортувати проєкти. Прочитане ним також передається ШІ-сервісу агента на його умовах.",
  },
  vi: {
    "bar.label": "Giới thiệu Willtoon",
    "bar.why": "Vì sao chọn Willtoon?",
    "bar.howto": "Cách dùng",
    "bar.tools": "Công cụ hữu ích",
    "bar.git": "GitHub",
    "bar.gitFull": "Mã nguồn (GitHub)",
    "bar.mailUs": "Gửi email cho chúng tôi",
    "bar.orWrite": "Hoặc gửi đến:",
    "bar.write": "Gửi đến:",
    "bar.licence": "Giấy phép (AGPL-3.0)",
    "bar.secpol": "Chính sách bảo mật",
    "hint.have": "Bạn có liên kết?",
    "hint.see": "Xem công cụ hữu ích",
    /* hosted */
    "bar.guides": "Hướng dẫn",
    /* /hosted */
    "tools.h": "Công cụ bên ngoài hữu ích",
    /* hosted */
    "free.h": "Công cụ miễn phí của Willtoon", "free.other": "Các chương trình hữu ích khác", "free.empty": "Làm trống bong bóng thoại", "free.emptyL": "Nhận lại trang với các bong bóng thoại trống.",
    "free.page": "Dịch một trang truyện", "free.pageL": "Thả một trang truyện tiếng Nhật hoặc Hàn vào, nhận lại bản tiếng Anh.",
    "free.convert": "Chuyển đổi file (CBZ, ZIP, PDF)", "free.convertL": "Đổi CBZ, ZIP, PDF hoặc ảnh thành loại file bạn cần.",
    "free.letter": "Điền chữ vào bong bóng", "free.letterL": "Gõ chữ của bạn, chữ sẽ tự vừa trong bong bóng thoại.",
    "free.cut": "Cắt và ghép ảnh dài", "free.cutL": "Cắt ảnh dài thành nhiều trang hoặc ghép thành một ảnh.",
    /* /hosted */
    "q.see": "Ai có thể xem các trang của tôi?",
    "a.see.1": "Các trang của bạn được mã hóa trong trình duyệt trước khi rời khỏi thiết bị, và vẫn giữ nguyên trạng thái mã hóa dù được lưu ở đâu. Về phía chúng tôi, chỉ tác vụ riêng của chúng tôi trên Modal mới mở chúng trong bộ nhớ cho đúng một tác vụ bạn đã bắt đầu: tác vụ GPU, hoặc — với các thao tác nhẹ không chèn chữ lên trang nào, như ẩn, hiện, xóa, hoàn tác và làm lại — một tác vụ CPU nhỏ trên cùng máy chủ với cùng một khóa. Khi tác vụ kết thúc, tác vụ đó không còn lưu giữ chúng nữa.",
    "a.see.2": "Chúng tôi đặt quyền riêng tư lên hàng đầu. Mô hình dịch (mặc định là Gemma 4) chạy trong tác vụ GPU của chính chúng tôi. Ngoại lệ duy nhất là Hy4 Flash, trình dịch bạn có thể chọn: khi đó ảnh các trang của bạn và chữ trên đó được gửi đến API của Fireworks, nơi chỉ xử lý chúng cho chúng tôi (cam kết không huấn luyện và không lưu giữ của họ: {policy}).",
    "a.see.policy": "chính sách quyền riêng tư của Fireworks",
    "q.keep": "Tệp của tôi được lưu giữ bao lâu?",
    "a.keep.1": "Không lâu. Dự án của bạn được lưu trong 14 ngày kể từ ngày bạn bắt đầu; sau đó, dự án cùng mọi thứ bạn đã tải lên sẽ bị xóa vĩnh viễn. Mỗi dự án đều hiển thị ngày xóa, và bạn có thể tự xóa sớm hơn.",
    "q.open": "Willtoon có thật sự là mã nguồn mở không?",
    "a.open.1": "Có. Toàn bộ mã xử lý các trang của bạn đều công khai theo giấy phép {agpl}: trang web này, máy chủ API và tác vụ GPU, cùng định dạng mã hóa và các vectơ kiểm thử. Trang mà trình duyệt của bạn nhận được chính là các tệp từ kho mã, được liệt kê cùng mã kiểm tra (checksum) trong mỗi bản phát hành, nên bạn có thể kiểm tra những gì đang chạy.",
    "q.agent": "Tác nhân AI của riêng tôi có thể chỉnh sửa dự án của tôi không?",
    "a.agent.1": "Có, thông qua MCP (Model Context Protocol). Ứng dụng AI hỗ trợ MCP có thể đọc và chỉnh sửa dự án giống như bạn: đổi bản dịch, sửa tên trên mọi trang, đổi cỡ hoặc di chuyển chữ đã xếp, thêm khung chữ bị sót, chỉnh lại trang bằng công cụ Tô kín và Cọ, hoàn tác và làm lại.",
    "a.agent.2": "Tại đây, bạn kết nối bằng nút 🤖 Tác nhân AI của tôi. Bộ chuyển tiếp của chúng tôi chỉ chuyển từng yêu cầu đến tab Willtoon đang mở của bạn — nơi giữ khóa của bạn và xử lý công việc; những gì tác nhân của bạn đọc hoặc ghi chỉ đi qua bộ chuyển tiếp trong quá trình truyền, và bộ chuyển tiếp không lưu trữ cũng không ghi nhật ký bất kỳ nội dung nào trong đó (dòng nhật ký chỉ ghi loại yêu cầu và kích thước). Những gì tác nhân của bạn đọc cũng sẽ được gửi đến dịch vụ AI mà tác nhân đó sử dụng, theo điều khoản của dịch vụ đó.",
    "q.run": "Tôi có thể chạy Willtoon trên máy tính của riêng mình không?",
    "a.run.1": "Có. Chính ứng dụng này có trên GitHub. Trên máy tính của riêng bạn, ứng dụng đọc, dịch và xếp chữ các trang của bạn bằng các mô hình của chính nó mà không cần tài khoản.",
    "sec.h": "Bảo mật",
    "q.parts": "Mỗi phần của dịch vụ nhìn thấy gì?",
    "a.parts.1": "Trình duyệt của bạn tạo khóa, mã hóa tệp của bạn và mở chúng. Máy chủ trang web không thấy gì của bạn. API của chúng tôi thấy ID tài khoản, ID dự án, thời gian, tiến độ, số trang, cài đặt dự án, loại và kích thước đã mã hóa của từng tệp, cùng tín dụng của bạn, nhưng không bao giờ thấy các trang, chữ trong đó, tên dự án, tên tệp, các chỉnh sửa hay bất kỳ khóa nào. Kho lưu trữ chứa các tệp đã mã hóa dưới những tên không tiết lộ gì về nội dung (tên ảnh vẫn giữ loại ảnh) và các tệp nhỏ không mã hóa chỉ gồm số, mã và ID.",
    "a.parts.2": "Dịch vụ đăng nhập lưu giữ địa chỉ email của bạn, thời gian đăng nhập, ngôn ngữ trang bạn dùng, thời điểm bạn xác nhận rằng mỗi dự án sẽ bị xóa sau 14 ngày kể từ khi bắt đầu, địa chỉ IP và trình duyệt của mỗi phiên đăng nhập, cùng sổ tín dụng. Máy chủ của chúng tôi có thể thấy kích thước, số lượng, loại tệp và thời gian. Chúng tôi không lưu nhật ký nội dung của bạn và không bao giờ dùng nó để huấn luyện.",
    "q.limits": "Các bạn hoặc nhà cung cấp máy chủ vẫn có thể đọc các trang của tôi không?",
    "a.limits.1": "Về nguyên tắc là có, trong lúc một tác vụ chạy. Tác vụ GPU phải thấy các trang của bạn để đọc, xóa chữ và xếp chữ lên đó, và nhà cung cấp GPU của chúng tôi (Modal) có thể đọc bộ nhớ của một tác vụ đang chạy; người bên ngoài không thể xác minh nó chạy mã nào. Modal lưu giữ mỗi tác vụ đã niêm phong tối đa 7 ngày, và bất kỳ ai có cả khóa riêng của tác vụ GPU (như chúng tôi và kho bí mật của Modal) lẫn một bản sao của tác vụ đều có thể mở dự án đó.",
    "a.limits.2": "Điều giới hạn việc này: chỉ xử lý trong bộ nhớ, mỗi tác vụ chỉ dùng khóa của một dự án, không lưu giữ gì sau tác vụ, và mã được công khai. Mã của chúng tôi không bao giờ mở một dự án ngoài tác vụ của bạn, và chúng tôi không xem nội dung các trang đã lưu, nên việc lạm dụng được xử lý khi có báo cáo.",
    "q.lost": "Nếu tôi quên mật khẩu thì sao?",
    "a.lost.1": "Hãy chọn mật khẩu mới trong Cài đặt, trên trình duyệt bạn đã tạo dự án. Nếu trình duyệt đó cũng không còn, các dự án đã lưu của bạn sẽ không thể mở được nữa (trừ khi bạn đã lưu một tệp cho việc này lúc đăng ký), và chúng tôi không thể khôi phục được.",
    "a.lost.2": "Hãy chọn mật khẩu khó đoán: ai đó vào được tài khoản của bạn hoặc kho lưu trữ của chúng tôi có thể thử đoán. Vì vậy ứng dụng yêu cầu ít nhất 12 ký tự và từ chối mật khẩu yếu.",
    "q.check": "Làm sao tôi tự kiểm tra điều này?",
    "a.check.1": "Trang web phục vụ chính các tệp trong kho lưu trữ, được liệt kê kèm mã băm SHA-256 trong mỗi bản phát hành (trang điều khoản, nơi chứa mã số đăng ký của người bán, chỉ được kiểm tra bằng mã băm): một tập lệnh trong kho lưu trữ (verify_site.py) sẽ tải xuống từng tệp, so sánh từng byte một và kiểm tra các tiêu đề bảo mật. Trong công cụ dành cho nhà phát triển của trình duyệt, dữ liệu tải lên bộ nhớ lưu trữ bắt đầu bằng các chữ cái WTN1 và không chứa hình ảnh nào; một tập lệnh khác (verify_stored.py) sẽ kiểm tra mọi tệp được lưu trữ cho một trong các dự án của bạn.",
    "a.check.2": "Giới hạn: một lần kiểm tra chỉ bao gồm những gì nó nhận được, vào lúc đó. Ai phục vụ trang hoặc chạy API hay tác vụ có thể đổi mã; các lần kiểm tra giúp bất kỳ ai phát hiện một trang bị đổi, nhưng không thể ngăn việc một trang khác được phục vụ cho riêng một người, một lần.",
    "q.report": "Tôi báo cáo một vấn đề bảo mật như thế nào?",
    "a.report.1": "SECURITY.md trong kho mã nói rõ cách làm. Nghiên cứu thiện chí được hoan nghênh và không bị truy cứu.",
    "sec.more": "Chi tiết đầy đủ, bằng tiếng Anh: {page}.",
    "sec.page": "trang bảo mật",
    "q.where": "Các trang của tôi đi đâu?",
    "a.where.1": "Chúng ở lại trên máy tính này. Ứng dụng này đọc, dịch và xếp chữ các trang của bạn ngay tại đây bằng các mô hình của chính nó, và mặc định chỉ phản hồi máy tính này (127.0.0.1). Trình dịch Hy4 Flash trên trang web trực tuyến không có ở đây.",
    "a.where.2": "Chúng chỉ đi nơi khác khi chính bạn thiết lập: một trình dịch ở địa chỉ khác trong config.toml ([llm] mode = \"external\"), hoặc tác nhân AI của riêng bạn kết nối với dự án sẽ thấy những gì nó đọc.",
    "q.kept": "Các dự án của tôi được lưu giữ bao lâu?",
    "a.kept.1": "Cho đến khi bạn xóa chúng. Chúng nằm trong thư mục dữ liệu của ứng dụng này trên máy tính của bạn. Giới hạn 1 ngày và 14 ngày chỉ có ở trang web trực tuyến.",
    "q.openOwn": "Có thật sự là mã nguồn mở không?",
    "a.openOwn.1": "Có. Ứng dụng này là mã công khai trên GitHub theo giấy phép {agpl}: bạn có thể đọc từng dòng chạm đến các trang của bạn.",
    "q.agentOwn": "Tác nhân AI của riêng tôi có thể chỉnh sửa dự án của tôi không?",
    "tools.lede": "Các công cụ mã nguồn mở đa dụng giúp lưu ảnh hoặc các trang từ web về thiết bị của bạn. Willtoon nhận ảnh, .zip / .cbz, .pdf và nhiều thứ khác từ thiết bị của bạn.",
    "tools.rights": "Dành cho các tệp bạn có quyền sử dụng.",
    "tools.noticeH": "Lưu ý.",
    "tools.notice": "Những công cụ này do bên khác tạo ra. Chúng tôi không liên kết với họ, không khuyên dùng công cụ nào và không nhận được gì từ đó. Chỉ dùng cho những trang bạn được phép dùng, và tuân theo quy định của từng trang web cũng như pháp luật: đó là trách nhiệm của bạn. Willtoon chỉ xử lý các tệp bạn thêm vào và không tự tải gì về cho bạn. Đã kiểm tra vào {date}; các công cụ có thể thay đổi, vì vậy hãy đọc trang của từng công cụ trước khi cài.",
    "tools.noticeOwn": "Đây là những công cụ mã nguồn mở độc lập, do người khác làm. Chúng tôi không liên kết với họ, không bảo chứng cho họ và không nhận gì từ họ. Chỉ dùng cho những trang và ảnh bạn có quyền sử dụng; bạn tự chịu trách nhiệm về cách dùng chúng và về việc tuân thủ điều khoản của từng trang web cũng như pháp luật. Willtoon làm việc với các tệp bạn nhập vào, dù từ đâu đến, và những công cụ này không thuộc về nó. Mỗi công cụ được kiểm tra vào {date} (giấy phép mã nguồn mở, còn được duy trì, trang chính thức); sau đó các công cụ có thể thay đổi, vì vậy hãy đọc trang riêng của chúng trước khi cài.",
    "tools.checked": "Đã kiểm tra vào {date}. Không công cụ nào ở đây trả tiền cho chúng tôi, và chúng tôi cũng không trả tiền cho công cụ nào.",
    "g.browser": "Trình duyệt của bạn (không cần cài gì)",
    "g.ext": "Tiện ích mở rộng trình duyệt",
    "g.desktop": "Ứng dụng máy tính",
    "g.cli": "Dòng lệnh",
    "g.phone": "Điện thoại",
    "k.browser": "tính năng của trình duyệt",
    "k.ffExt": "tiện ích mở rộng Firefox (cũng có trên Android)",
    "k.ext3": "tiện ích mở rộng Firefox, Chrome và Edge",
    "k.desktop": "ứng dụng máy tính",
    "k.cli": "dòng lệnh",
    "k.phone": "điện thoại",
    "t.browser.name": "“Lưu trang thành…” của trình duyệt",
    "t.browser.line": "Trình duyệt nào cũng lưu được một trang cùng ảnh của nó (Lưu trang thành…) hoặc một ảnh riêng (nhấp chuột phải → Lưu hình ảnh thành…). Trong Safari, hãy lưu từng ảnh một.",
    "t.browser.meta": "Mọi trình duyệt máy tính",
    "t.browser.link": "Trợ giúp Chrome",
    "t.picka.line": "Một tiện ích mở rộng trình duyệt lưu các ảnh của tab đang mở, từng ảnh một hoặc gộp trong một tệp ZIP.",
    "t.picka.fact": "Khi lưu nhiều ảnh cùng lúc, hãy chọn ZIP trong tùy chọn của tiện ích mở rộng: ô nhập nhận .zip, không nhận .tar.",
    "t.picka.meta": "Firefox (máy tính và Android)",
    "t.dai.line": "Một tiện ích mở rộng trình duyệt liệt kê các ảnh của trang đang mở, lọc theo kích thước hoặc loại, rồi lưu thành một tệp ZIP.",
    "t.dai.fact": "Mở trang web của tác giả sau khi cài và sau một số lần cập nhật (có thể tắt trong tùy chọn của nó).",
    "t.httrack.line": "Một chương trình máy tính sao chép các trang web cùng ảnh vào một thư mục để đọc ngoại tuyến.",
    "t.gallerydl.line": "Một chương trình dòng lệnh tải ảnh của một thư viện hoặc bộ sưu tập web về một thư mục.",
    "t.wget.line": "Một chương trình dòng lệnh tải tệp từ web, kể cả một trang và các ảnh nó hiển thị.",
    "t.android.name": "Android",
    "t.android.line": "Firefox với tiện ích mở rộng Image Picka, hoặc nhấn giữ một ảnh để lưu. Sau đó hãy chọn các ảnh trong ô nhập.",
    "t.ios.name": "iPhone và iPad",
    "t.ios.line": "Nhấn giữ một ảnh → Lưu vào Ảnh hoặc Lưu vào Tệp. Sau đó hãy chọn các ảnh trong ô nhập.",
    "t.ios.meta": "Có sẵn; không liệt kê công cụ nào khác",
    "m.os3": "Windows, macOS, Linux",
    "m.open": "Mã nguồn mở: {lic}",
    "m.ffstore": "Tiện ích Firefox",
    "m.chrome": "Cửa hàng Chrome trực tuyến",
    // 🤖 how to connect your own AI agent (Why Willtoon? answers)
    "a.agent.ask": "Để kết nối, chỉ cần bảo tác nhân AI của bạn kết nối với Willtoon: mở 🤖 Tác nhân AI của tôi, tạo địa chỉ và đưa cho tác nhân. Nếu nó hỏi cách làm, sao chép câu sẵn có ở đó.",
    "a.agent.chat": "Các ứng dụng chat như Claude và ChatGPT thêm địa chỉ trong cài đặt của chúng; “Tự thiết lập” chỉ nơi thêm và dòng lệnh cho từng ứng dụng.",
    "a.agentOwn.ask": "Có, qua MCP (Model Context Protocol). Chỉ cần bảo tác nhân AI của bạn kết nối với Willtoon. Nếu nó hỏi cách làm, sao chép câu sẵn có ở ⚙ Cài đặt → Kết nối tác nhân.",
    "a.agentOwn.desk": "Claude Desktop và Ứng dụng ChatGPT máy tính thêm trong cài đặt của chúng; “Tự thiết lập” ở đó chỉ nơi thêm và dòng lệnh từng ứng dụng, đã điền sẵn thư mục của máy này.",
    "a.agentOwn.can": "Tác nhân có thể đọc và sửa dự án như bạn, cũng như bắt đầu, dừng và xuất dự án. Những gì tác nhân đọc cũng gửi tới dịch vụ AI nó dùng, theo điều khoản của dịch vụ đó.",
  },
  fr: {
    "bar.label": "À propos de Willtoon",
    "bar.why": "Pourquoi Willtoon ?",
    "bar.howto": "Mode d'emploi",
    "bar.tools": "Outils utiles",
    "bar.git": "GitHub",
    "bar.gitFull": "Code source (GitHub)",
    "bar.mailUs": "Écrivez-nous",
    "bar.orWrite": "Ou écrivez à :",
    "bar.write": "Écrivez à :",
    "bar.licence": "Licence (AGPL-3.0)",
    "bar.secpol": "Politique de sécurité",
    "hint.have": "Vous avez un lien ?",
    "hint.see": "Voir les outils utiles",
    /* hosted */
    "bar.guides": "Guides",
    /* /hosted */
    "tools.h": "Outils externes utiles",
    /* hosted */
    "free.h": "Outils gratuits de Willtoon", "free.other": "Autres programmes utiles", "free.empty": "Vider les bulles", "free.emptyL": "Récupérez la page avec des bulles vides.",
    "free.page": "Traduire une page", "free.pageL": "Déposez une page en japonais ou en coréen et récupérez-la en anglais.",
    "free.convert": "Convertir des fichiers (CBZ, ZIP, PDF)", "free.convertL": "Transformez CBZ, ZIP, PDF ou images au format voulu.",
    "free.letter": "Écrire dans les bulles", "free.letterL": "Saisissez votre texte, il s'ajuste dans la bulle.",
    "free.cut": "Couper et joindre des bandes", "free.cutL": "Coupez une bande en pages ou assemblez-les en une bande.",
    /* /hosted */
    "q.see": "Qui peut voir mes pages ?",
    "a.see.1": "Vos pages sont chiffrées dans votre navigateur avant de quitter votre appareil, et restent chiffrées où qu'elles soient stockées. De notre côté, seul notre propre traitement sur Modal les ouvre, dans sa mémoire, pour l'unique tâche que vous avez lancée : le traitement GPU ou, pour les actions légères qui ne lettrent aucune page, comme masquer, afficher, supprimer, annuler et rétablir, une petite tâche CPU sur le même hôte avec la même clé. Quand la tâche se termine, il les oublie.",
    "a.see.2": "La confidentialité d'abord. Le modèle de traduction (par défaut Gemma 4) tourne dans notre propre tâche GPU. Seule exception, Hy4 Flash : les images de vos pages et leur texte sont envoyés à l'API de Fireworks, qui ne les traite que pour nous (engagements de non-entraînement et non-conservation : {policy}).",
    "a.see.policy": "Politique de confidentialité de Fireworks",
    "q.keep": "Combien de temps gardez-vous mes fichiers ?",
    "a.keep.1": "Pas longtemps. Votre projet est conservé 14 jours à partir du jour où vous le lancez ; après cela, il est définitivement supprimé avec tout ce que vous avez envoyé. Chaque projet indique sa date de suppression, et vous pouvez le supprimer vous-même plus tôt.",
    "q.open": "Willtoon est-il vraiment libre ?",
    "a.open.1": "Oui. Tout le code manipulant vos pages est public sous licence {agpl} : cette page web, le serveur d'API, la tâche GPU, le format de chiffrement et ses vecteurs de test. La page reçue par votre navigateur correspond aux fichiers du dépôt listés avec leurs sommes de contrôle dans chaque version, vous permettant de vérifier ce qui tourne.",
    "q.agent": "Mon propre agent d'IA peut-il modifier mes projets ?",
    "a.agent.1": "Oui, via MCP (Model Context Protocol). Une application d'IA qui parle MCP peut lire un projet et le modifier comme vous : changer une traduction, corriger un nom sur toutes les pages, redimensionner ou déplacer le lettrage, ajouter une zone de texte oubliée, retoucher la page avec les outils Remplissage et Pinceau, annuler et rétablir.",
    "a.agent.2": "Ici, vous le connectez avec le bouton 🤖 Mon agent d'IA. Notre relais ne fait que passer chaque requête à votre onglet Willtoon ouvert, qui détient votre clé et fait le travail ; ce que votre agent lit ou écrit traverse le relais en chemin, et le relais n'en garde rien et n'en journalise rien (sa ligne de journal ne nomme que le type de requête et sa taille). Ce que lit votre agent va aussi au service d'IA qu'utilise votre agent, selon les conditions de ce service.",
    "q.run": "Puis-je faire tourner Willtoon sur mon propre ordinateur ?",
    "a.run.1": "Oui. La même application est sur GitHub. Sur votre propre ordinateur, elle lit, traduit et lettre vos pages avec ses propres modèles, sans compte.",
    "sec.h": "Sécurité",
    "q.parts": "Que voit chaque partie du service ?",
    "a.parts.1": "Votre navigateur crée les clés, chiffre vos fichiers et les ouvre. L'hébergeur de la page web ne voit rien. Notre API voit l'identifiant de votre compte, les identifiants de projet, les durées, l'avancement, le nombre de pages, les réglages, le type et la taille chiffrée de chaque fichier, ainsi que vos crédits, mais jamais vos pages, leur texte, noms de projet, noms de fichier, modifications ou clés. Le stockage contient des fichiers chiffrés dont les noms ne révèlent rien (le nom d'une image garde son type) et de petits fichiers en clair contenant seulement des nombres, codes et identifiants.",
    "a.parts.2": "Le service de connexion détient votre adresse e-mail, les heures de connexion, la langue utilisée, l'heure à laquelle vous avez confirmé que chaque projet est supprimé 14 jours après l'avoir commencé, l'adresse IP, le navigateur de chaque session et le registre des crédits. Les tailles, nombres, types de fichier et heures sont visibles par nos serveurs. Nous ne conservons aucun journal de votre contenu et ne l'utilisons jamais pour l'entraînement.",
    "q.limits": "Vous ou vos hébergeurs pourriez-vous quand même lire mes pages ?",
    "a.limits.1": "En principe, oui, pendant une tâche. Le job GPU doit voir vos pages pour les lire, effacer et lettrer ; notre hôte GPU (Modal) pourrait lire la mémoire d'un job en cours, et personne à l'extérieur ne peut vérifier le code exécuté. Modal garde chaque tâche scellée jusqu'à 7 jours. Quiconque détenant la clé privée du job GPU — comme nous et le coffre de secrets de Modal — pourrait ouvrir le projet avec une copie de la tâche.",
    "a.limits.2": "Ce qui le limite : la mémoire uniquement, une seule clé de projet par tâche, aucune conservation après la tâche et un code public. Notre code n'ouvre jamais un projet en dehors de votre tâche et nous ne regardons pas les pages stockées : les abus sont traités sur signalement.",
    "q.lost": "Et si j'oublie mon mot de passe ?",
    "a.lost.1": "Choisissez-en un nouveau dans les Réglages, dans le navigateur où vous avez créé vos projets. Si ce navigateur a disparu lui aussi, vos projets stockés ne peuvent plus être ouverts (sauf si vous avez enregistré un fichier pour cela à l'inscription), et nous ne pouvons pas les restaurer.",
    "a.lost.2": "Choisissez-en un difficile à deviner : quelqu'un qui accéderait à votre compte ou à notre stockage pourrait essayer de le deviner. C'est pourquoi l'application exige au moins 12 caractères et refuse les mots de passe faibles.",
    "q.check": "Comment puis-je le vérifier moi-même ?",
    "a.check.1": "Le site sert les fichiers du dépôt lui-même, listés avec leurs empreintes SHA-256 dans chaque version (la page des conditions, qui contient le numéro d'enregistrement du vendeur, uniquement par son empreinte) : un script du dépôt (verify_site.py) télécharge chaque fichier, le compare octet par octet et vérifie les en-têtes de sécurité. Dans les outils de développement de votre navigateur, un envoi vers le stockage commence par les lettres WTN1 et ne contient aucune image ; un autre script (verify_stored.py) vérifie chaque fichier stocké pour l'un de vos projets.",
    "a.check.2": "La limite : une vérification couvre ce qu'elle a reçu à un instant T. Quiconque sert la page, l'API ou le job pourrait changer le code. Les vérifications permettent à chacun de repérer une page modifiée, mais ne peuvent empêcher qu'une version différente soit servie ponctuellement à une personne.",
    "q.report": "Comment signaler un problème de sécurité ?",
    "a.report.1": "SECURITY.md, dans le dépôt, explique comment. Les recherches de bonne foi sont les bienvenues et ne donnent lieu à aucune poursuite.",
    "sec.more": "Tous les détails, en anglais : {page}.",
    "sec.page": "la page de sécurité",
    "q.where": "Où vont mes pages ?",
    "a.where.1": "Elles restent sur cet ordinateur. Cette application lit, traduit et lettre vos pages ici, avec ses propres modèles, et par défaut ne répond qu'à cet ordinateur (127.0.0.1). Le traducteur Hy4 Flash du service hébergé n'est pas proposé ici.",
    "a.where.2": "Ils ne vont ailleurs que si vous le configurez : traducteur à une autre adresse dans config.toml ([llm] mode = \"external\"), ou votre propre agent d'IA connecté à un projet qui accède à ce qu'il lit.",
    "q.kept": "Combien de temps mes projets sont-ils gardés ?",
    "a.kept.1": "Jusqu'à ce que vous les supprimiez. Ils sont dans le dossier de données de cette application sur votre ordinateur. Les limites de 1 jour et de 14 jours n'existent que sur le service hébergé.",
    "q.openOwn": "Est-ce vraiment libre ?",
    "a.openOwn.1": "Oui. Cette application est le code public de GitHub sous la licence {agpl} : vous pouvez lire chaque ligne qui touche vos pages.",
    "q.agentOwn": "Mon propre agent d'IA peut-il modifier mes projets ?",
    "tools.lede": "Des outils libres généraux qui enregistrent des images ou des pages du web sur votre appareil. Willtoon prend des images, des .zip / .cbz, des .pdf et plus depuis votre appareil.",
    "tools.rights": "Pour des fichiers que vous avez le droit d'utiliser.",
    "tools.noticeH": "Avertissement.",
    "tools.notice": "Ces outils sont faits par d'autres personnes. Nous n'avons aucun lien avec elles, n'en recommandons aucun et ne recevons rien pour eux. Ne les utilisez que pour des pages que vous avez le droit d'utiliser, et respectez les règles de chaque site et la loi : c'est votre responsabilité. Willtoon ne travaille qu'avec les fichiers que vous ajoutez et ne va rien chercher pour vous. Vérifié le {date} ; les outils peuvent changer, lisez donc leurs propres pages avant de les installer.",
    "tools.noticeOwn": "Ce sont des outils libres indépendants, faits par d'autres personnes. Nous ne sommes pas affiliés à eux, nous ne les recommandons pas et nous ne recevons rien d'eux. Ne les utilisez que pour des pages et des images que vous avez le droit d'utiliser ; vous êtes responsable de la façon dont vous les utilisez et du respect des conditions de chaque site web et de la loi. Willtoon travaille avec les fichiers que vous importez, d'où qu'ils viennent, et ces outils n'en font pas partie. Chaque outil a été vérifié le {date} (licence libre, maintenu, page officielle) ; les outils peuvent changer ensuite, lisez donc leurs propres pages avant d'installer.",
    "tools.checked": "Vérifié le {date}. Aucun outil d'ici ne nous paie et nous ne payons aucun d'eux.",
    "g.browser": "Votre navigateur (rien à installer)",
    "g.ext": "Extensions de navigateur",
    "g.desktop": "Application de bureau",
    "g.cli": "Ligne de commande",
    "g.phone": "Téléphones",
    "k.browser": "fonction du navigateur",
    "k.ffExt": "extension Firefox (aussi sur Android)",
    "k.ext3": "extension Firefox, Chrome et Edge",
    "k.desktop": "application de bureau",
    "k.cli": "ligne de commande",
    "k.phone": "téléphone",
    "t.browser.name": "« Enregistrer sous… » de votre navigateur",
    "t.browser.line": "Tous les navigateurs peuvent enregistrer une page avec ses images (Enregistrer sous…) ou une seule image (clic droit → Enregistrer l'image sous…). Dans Safari, enregistrez les images une par une.",
    "t.browser.meta": "Tous les navigateurs de bureau",
    "t.browser.link": "Aide de Chrome",
    "t.picka.line": "Une extension de navigateur qui enregistre les images de l'onglet ouvert, une par une ou ensemble dans un fichier ZIP.",
    "t.picka.fact": "Quand vous en enregistrez beaucoup à la fois, choisissez ZIP dans les options de l'extension : la zone d'import accepte .zip, pas .tar.",
    "t.picka.meta": "Firefox (bureau et Android)",
    "t.dai.line": "Une extension de navigateur qui liste les images de la page ouverte, les filtre par taille ou par type et les enregistre dans un fichier ZIP.",
    "t.dai.fact": "Ouvre la page web de son auteur après l'installation et après certaines mises à jour (désactivable dans ses options).",
    "t.httrack.line": "Un programme de bureau qui copie des pages web, avec leurs images, dans un dossier pour les lire hors ligne.",
    "t.gallerydl.line": "Un programme en ligne de commande qui télécharge dans un dossier les images d'une galerie ou d'une collection web.",
    "t.wget.line": "Un programme en ligne de commande qui télécharge des fichiers du web, y compris une page et les images qu'elle montre.",
    "t.android.name": "Android",
    "t.android.line": "Firefox avec l'extension Image Picka, ou un appui long sur une image pour l'enregistrer. Choisissez ensuite les images dans la zone d'import.",
    "t.ios.name": "iPhone et iPad",
    "t.ios.line": "Appui long sur une image → Enregistrer dans Photos ou Enregistrer dans Fichiers. Choisissez ensuite les images dans la zone d'import.",
    "t.ios.meta": "Intégré ; aucun autre outil n'est listé",
    "m.os3": "Windows, macOS, Linux",
    "m.open": "Libre : {lic}",
    "m.ffstore": "Modules complémentaires Firefox",
    "m.chrome": "Chrome Web Store",
    // 🤖 how to connect your own AI agent (Why Willtoon? answers)
    "a.agent.ask": "Pour le connecter, demandez à votre agent d'IA de se connecter à Willtoon : ouvrez 🤖 Mon agent d'IA, créez une adresse et donnez-la-lui. S'il demande comment, copiez la phrase prête.",
    "a.agent.chat": "Les apps de chat comme Claude et ChatGPT ajoutent l'adresse dans leurs réglages ; « Configurer manuellement » indique où et donne les lignes de chaque app.",
    "a.agentOwn.ask": "Oui, via MCP (Model Context Protocol). Demandez simplement à votre agent d'IA de se connecter à Willtoon. S'il demande comment, copiez la phrase dans ⚙ Réglages → Connexion de l'agent.",
    "a.agentOwn.desk": "Claude Desktop et l'app de bureau ChatGPT l'ajoutent dans leurs réglages ; « Configurer manuellement » indique où et donne les lignes avec le dossier de cet ordinateur déjà rempli.",
    "a.agentOwn.can": "Votre agent peut lire et modifier un projet comme vous, ainsi que lancer, arrêter et exporter des projets. Ce qu'il lit passe aussi par son service d'IA, selon ses conditions.",
  },
  id: {
    "bar.label": "Tentang Willtoon",
    "bar.why": "Mengapa Willtoon?",
    "bar.howto": "Cara pakai",
    "bar.tools": "Alat berguna",
    "bar.git": "GitHub",
    "bar.gitFull": "Kode sumber (GitHub)",
    "bar.mailUs": "Kirim e-mail ke kami",
    "bar.orWrite": "Atau tulis ke:",
    "bar.write": "Tulis ke:",
    "bar.licence": "Lisensi (AGPL-3.0)",
    "bar.secpol": "Kebijakan keamanan",
    "hint.have": "Punya tautan?",
    "hint.see": "Lihat alat berguna",
    /* hosted */
    "bar.guides": "Panduan",
    /* /hosted */
    "tools.h": "Alat eksternal yang berguna",
    /* hosted */
    "free.h": "Alat gratis dari Willtoon", "free.other": "Program berguna lainnya", "free.empty": "Kosongkan balon", "free.emptyL": "Dapatkan halaman dengan balon kata yang kosong.",
    "free.page": "Terjemahkan satu halaman", "free.pageL": "Pilih satu halaman Jepang atau Korea, Anda dapat versi bahasa Inggris.",
    "free.convert": "Ubah file (CBZ, ZIP, PDF)", "free.convertL": "Ubah CBZ, ZIP, PDF, atau gambar ke file yang dibutuhkan.",
    "free.letter": "Tulis teks di balon", "free.letterL": "Ketik teks Anda, nanti langsung pas di balon kata.",
    "free.cut": "Potong dan gabung strip panjang", "free.cutL": "Potong strip jadi halaman, atau gabung jadi satu strip.",
    /* /hosted */
    "q.see": "Siapa yang bisa melihat halaman saya?",
    "a.see.1": "Halaman Anda dienkripsi di peramban sebelum meninggalkan perangkat Anda, dan tetap terenkripsi di mana pun disimpan. Di sisi kami, hanya proses kami sendiri di Modal yang membukanya, di memorinya, untuk satu tugas yang Anda mulai: proses GPU, atau untuk tindakan ringan yang tidak menulis teks di halaman mana pun, seperti menyembunyikan, menampilkan, menghapus, membatalkan, dan mengulangi, tugas CPU kecil di host yang sama dengan kunci yang sama. Setelah tugas selesai, proses itu melupakannya.",
    "a.see.2": "Privasi adalah yang utama bagi kami. Model penerjemah (bawaannya Gemma 4) berjalan di dalam tugas GPU kami sendiri. Satu-satunya pengecualian adalah Hy4 Flash, penerjemah yang dapat Anda pilih: gambar halaman Anda dan teksnya lalu dikirim ke API Fireworks, yang memprosesnya hanya untuk kami (komitmennya untuk tidak melatih model dan tidak menyimpan data: {policy}).",
    "a.see.policy": "kebijakan privasi Fireworks",
    "q.keep": "Berapa lama berkas saya disimpan?",
    "a.keep.1": "Tidak lama. Proyek Anda disimpan selama 14 hari sejak hari Anda memulainya; setelah itu, proyek dan semua yang Anda unggah dihapus permanen. Setiap proyek menampilkan tanggal penghapusannya, dan Anda bisa menghapusnya sendiri lebih awal.",
    "q.open": "Apakah Willtoon benar-benar sumber terbuka?",
    "a.open.1": "Ya. Seluruh kode yang menyentuh halaman Anda terbuka untuk umum di bawah lisensi {agpl}: halaman web ini, server API, dan tugas GPU, beserta format enkripsi dan vektor ujinya. Halaman yang diterima peramban Anda adalah berkas-berkas repositori itu sendiri, terdaftar dengan checksum-nya di setiap rilis, sehingga Anda bisa memeriksa apa yang berjalan.",
    "q.agent": "Bisakah agen AI saya sendiri menyunting proyek saya?",
    "a.agent.1": "Ya, lewat MCP (Model Context Protocol). Aplikasi AI yang mendukung MCP dapat membaca proyek dan menyuntingnya seperti Anda: mengubah terjemahan, memperbaiki nama di setiap halaman, mengubah ukuran atau memindahkan penataan huruf, menambah kotak teks yang terlewat, merapikan halaman dengan alat Isi dan Kuas, serta mengurungkan dan mengulangi.",
    "a.agent.2": "Di sini Anda menyambungkannya dengan tombol 🤖 Agen AI saya. Relai kami hanya meneruskan tiap permintaan ke tab Willtoon Anda yang terbuka, yang memegang kunci Anda dan mengerjakannya; apa yang dibaca atau ditulis agen Anda melewati relai dalam perjalanannya, dan relai tidak menyimpan maupun mencatat apa pun darinya (baris log-nya hanya menyebut jenis permintaan dan ukurannya). Apa yang dibaca agen Anda juga dikirim ke layanan AI yang dipakai agen Anda, sesuai ketentuan layanan tersebut.",
    "q.run": "Bisakah saya menjalankan Willtoon di komputer saya sendiri?",
    "a.run.1": "Ya. Aplikasi yang sama ada di GitHub. Di komputer Anda sendiri aplikasi ini membaca, menerjemahkan, dan menata huruf halaman Anda dengan model-modelnya sendiri, tanpa akun.",
    "sec.h": "Keamanan",
    "q.parts": "Apa yang dilihat setiap bagian layanan?",
    "a.parts.1": "Peramban Anda membuat kunci, mengenkripsi berkas Anda, dan membukanya. Host halaman web tidak melihat apa pun milik Anda. API kami melihat id akun Anda, id proyek, waktu, kemajuan, jumlah halaman, pengaturan sebuah proyek, jenis dan ukuran terenkripsi setiap berkas, serta kredit Anda, tetapi tidak pernah halaman Anda, teksnya, nama proyek, nama berkas, suntingan, atau kunci apa pun. Penyimpanan berisi berkas terenkripsi dengan nama yang tidak menyiratkan isinya (nama gambar tetap memuat jenis gambarnya) dan berkas kecil tanpa enkripsi yang hanya berisi angka, kode, dan id.",
    "a.parts.2": "Layanan masuk menyimpan alamat e-mail Anda, waktu masuk, bahasa halaman yang Anda pakai, waktu saat Anda mengonfirmasi bahwa setiap proyek dihapus 14 hari setelah Anda memulainya, alamat IP dan peramban setiap sesi yang masuk, serta buku besar kredit. Ukuran, jumlah, jenis berkas, dan waktu terlihat oleh server kami. Kami tidak menyimpan log isi Anda dan tidak pernah melatih model dengannya.",
    "q.limits": "Apakah Anda atau penyedia hosting Anda tetap bisa membaca halaman saya?",
    "a.limits.1": "Pada prinsipnya bisa, selama sebuah tugas berjalan. Proses GPU harus melihat halaman Anda untuk membaca, menghapus teks, dan menata hurufnya, dan host GPU kami (Modal) bisa membaca memori proses yang sedang berjalan; orang di luar tidak dapat memverifikasi kode apa yang dijalankannya. Modal menyimpan setiap tugas tersegel hingga 7 hari, dan siapa pun yang memegang kunci privat proses GPU, seperti kami dan penyimpanan rahasia Modal, bersama salinan sebuah tugas, dapat membuka proyek itu.",
    "a.limits.2": "Yang membatasinya: hanya di memori, kunci satu proyek per tugas, tidak ada yang disimpan setelah tugas, dan kode yang terbuka. Kode kami tidak pernah membuka proyek di luar tugas Anda, dan kami tidak melihat isi halaman yang tersimpan, sehingga penyalahgunaan ditangani berdasarkan laporan.",
    "q.lost": "Bagaimana jika saya lupa kata sandi?",
    "a.lost.1": "Pilih yang baru di Pengaturan, di peramban tempat Anda membuat proyek. Jika peramban itu juga sudah tidak ada, proyek tersimpan Anda tidak bisa dibuka lagi (kecuali Anda menyimpan berkas untuk hal ini saat mendaftar), dan kami tidak bisa memulihkannya.",
    "a.lost.2": "Pilih yang sulit ditebak: orang yang berhasil masuk ke akun Anda atau penyimpanan kami bisa mencoba menebaknya. Karena itu aplikasi meminta minimal 12 karakter dan menolak kata sandi yang lemah.",
    "q.check": "Bagaimana saya bisa memeriksanya sendiri?",
    "a.check.1": "Situs ini menyajikan berkas asli dari repositori yang tercantum bersama hash SHA-256 di setiap rilis (halaman ketentuan, yang memuat nomor registrasi penjual, hanya melalui hash-nya): sebuah skrip di repositori (verify_site.py) mengunduh setiap berkas, membandingkannya byte demi byte, dan memeriksa header keamanan. Di alat pengembang peramban Anda, unggahan ke penyimpanan diawali dengan huruf WTN1 dan tidak memuat gambar apa pun; skrip lainnya (verify_stored.py) memeriksa setiap berkas yang disimpan untuk salah satu proyek Anda.",
    "a.check.2": "Batasnya: pemeriksaan hanya mencakup apa yang diterimanya pada saat itu. Siapa pun yang menyajikan halaman atau menjalankan API atau prosesnya bisa mengubah kode; pemeriksaan memungkinkan siapa saja mendeteksi halaman yang diubah, tetapi tidak dapat mencegah halaman lain disajikan kepada satu orang sekali saja.",
    "q.report": "Bagaimana saya melaporkan masalah keamanan?",
    "a.report.1": "SECURITY.md di repositori menjelaskan caranya. Penelitian dengan itikad baik disambut dan tidak dituntut.",
    "sec.more": "Rincian lengkap, dalam bahasa Inggris: {page}.",
    "sec.page": "halaman keamanan",
    "q.where": "Ke mana halaman saya dikirim?",
    "a.where.1": "Tetap di komputer ini. Aplikasi ini membaca, menerjemahkan, dan menata huruf halaman Anda di sini dengan model-modelnya sendiri, dan secara bawaan hanya merespons komputer ini (127.0.0.1). Penerjemah Hy4 Flash dari layanan yang dihosting tidak ditawarkan di sini.",
    "a.where.2": "Halaman hanya dikirim ke tempat lain jika Anda sendiri mengaturnya: penerjemah di alamat lain di config.toml ([llm] mode = \"external\"), atau agen AI Anda sendiri yang tersambung ke sebuah proyek, yang melihat apa yang dibacanya.",
    "q.kept": "Berapa lama proyek saya disimpan?",
    "a.kept.1": "Sampai Anda menghapusnya. Proyek ada di folder data aplikasi ini di komputer Anda. Batas 1 hari dan 14 hari hanya ada di layanan yang dihosting.",
    "q.openOwn": "Apakah benar-benar sumber terbuka?",
    "a.openOwn.1": "Ya. Aplikasi ini adalah kode publik dari GitHub di bawah lisensi {agpl}: Anda bisa membaca setiap baris yang menyentuh halaman Anda.",
    "q.agentOwn": "Bisakah agen AI saya sendiri menyunting proyek saya?",
    "tools.lede": "Alat sumber terbuka umum yang menyimpan gambar atau halaman dari web ke perangkat Anda. Willtoon menerima gambar, .zip / .cbz, .pdf, dan lainnya dari perangkat Anda.",
    "tools.rights": "Untuk berkas yang berhak Anda gunakan.",
    "tools.noticeH": "Catatan.",
    "tools.notice": "Alat-alat ini dibuat oleh orang lain. Kami tidak terhubung dengan mereka, tidak merekomendasikan satu pun, dan tidak mendapat apa pun darinya. Gunakan hanya untuk halaman yang boleh Anda pakai, dan ikuti aturan setiap situs web serta hukum: itu tanggung jawab Anda. Willtoon hanya bekerja dengan berkas yang Anda tambahkan dan tidak mengambil apa pun untuk Anda. Diperiksa pada {date}; alat bisa berubah, jadi baca halaman resminya sebelum memasang.",
    "tools.noticeOwn": "Ini adalah alat sumber terbuka independen buatan orang lain. Kami tidak berafiliasi dengan mereka, tidak merekomendasikan mereka, dan tidak menerima apa pun dari mereka. Gunakan hanya untuk halaman dan gambar yang berhak Anda gunakan; Anda bertanggung jawab atas cara memakainya dan atas kepatuhan pada ketentuan tiap situs web dan hukum. Willtoon bekerja dengan berkas yang Anda impor, dari mana pun asalnya, dan alat-alat ini bukan bagian darinya. Setiap alat diperiksa pada {date} (lisensi sumber terbuka, masih dipelihara, halaman resmi); alat bisa berubah setelahnya, jadi baca halaman resminya sebelum memasang.",
    "tools.checked": "Diperiksa pada {date}. Tidak ada alat di sini yang membayar kami atau kami bayar.",
    "g.browser": "Peramban Anda (tanpa memasang apa pun)",
    "g.ext": "Ekstensi peramban",
    "g.desktop": "Aplikasi desktop",
    "g.cli": "Baris perintah",
    "g.phone": "Ponsel",
    "k.browser": "fitur peramban",
    "k.ffExt": "ekstensi Firefox (juga di Android)",
    "k.ext3": "ekstensi Firefox, Chrome, dan Edge",
    "k.desktop": "aplikasi desktop",
    "k.cli": "baris perintah",
    "k.phone": "ponsel",
    "t.browser.name": "“Simpan sebagai…” di peramban Anda",
    "t.browser.line": "Setiap peramban bisa menyimpan halaman beserta gambarnya (Simpan sebagai…) atau satu gambar (klik kanan → Simpan gambar sebagai…). Di Safari, simpan gambarnya satu per satu.",
    "t.browser.meta": "Semua peramban desktop",
    "t.browser.link": "Bantuan Chrome",
    "t.picka.line": "Ekstensi peramban yang menyimpan gambar di tab yang terbuka, satu per satu atau sekaligus dalam berkas ZIP.",
    "t.picka.fact": "Saat menyimpan banyak sekaligus, pilih ZIP di opsi ekstensi: kotak impor menerima .zip, bukan .tar.",
    "t.picka.meta": "Firefox (desktop dan Android)",
    "t.dai.line": "Ekstensi peramban yang menampilkan daftar gambar di halaman yang terbuka, menyaringnya menurut ukuran atau jenis, dan menyimpannya dalam berkas ZIP.",
    "t.dai.fact": "Membuka halaman web pembuatnya setelah pemasangan dan setelah beberapa pembaruan (bisa dimatikan di opsinya).",
    "t.httrack.line": "Program desktop yang menyalin halaman web beserta gambarnya ke sebuah folder agar bisa dibaca luring.",
    "t.gallerydl.line": "Program baris perintah yang mengunduh gambar dari galeri atau koleksi web ke sebuah folder.",
    "t.wget.line": "Program baris perintah yang mengunduh berkas dari web, termasuk sebuah halaman dan gambar yang ditampilkannya.",
    "t.android.name": "Android",
    "t.android.line": "Firefox dengan ekstensi Image Picka, atau tekan lama sebuah gambar untuk menyimpannya. Setelah itu pilih gambar di kotak impor.",
    "t.ios.name": "iPhone dan iPad",
    "t.ios.line": "Tekan lama sebuah gambar → Simpan ke Foto atau Simpan ke File. Setelah itu pilih gambar di kotak impor.",
    "t.ios.meta": "Bawaan; tidak ada alat lain yang tercantum",
    "m.os3": "Windows, macOS, Linux",
    "m.open": "Sumber terbuka: {lic}",
    "m.ffstore": "Pengaya Firefox",
    "m.chrome": "Chrome Web Store",
    // 🤖 how to connect your own AI agent (Why Willtoon? answers)
    "a.agent.ask": "Untuk menghubungkannya, cukup minta agen AI Anda terhubung ke Willtoon: buka 🤖 Agen AI saya, buat alamat, lalu berikan ke agen. Jika ia bertanya caranya, salin kalimat siap pakai di sana.",
    "a.agent.chat": "Aplikasi obrolan seperti Claude dan ChatGPT menambahkan alamat di pengaturannya; “Atur secara manual” menunjukkan tempatnya dan baris tiap aplikasi.",
    "a.agentOwn.ask": "Ya, lewat MCP (Model Context Protocol). Cukup minta agen AI Anda terhubung ke Willtoon. Jika ia bertanya caranya, salin kalimat siap pakai di ⚙ Pengaturan → Koneksi agen.",
    "a.agentOwn.desk": "Claude Desktop dan aplikasi desktop ChatGPT menambahkannya di pengaturannya; “Atur secara manual” di sana menunjukkan tempatnya dan baris tiap aplikasi dengan folder komputer ini sudah terisi.",
    "a.agentOwn.can": "Agen Anda bisa membaca dan mengedit proyek seperti Anda, serta memulai, menghentikan, dan mengekspor proyek. Apa yang dibaca agen juga dikirim ke layanan AI yang digunakannya sesuai ketentuannya.",
  },
  it: {
    "bar.label": "Informazioni su Willtoon",
    "bar.why": "Perché Willtoon?",
    "bar.howto": "Guida",
    "bar.tools": "Strumenti utili",
    "bar.git": "GitHub",
    "bar.gitFull": "Codice sorgente (GitHub)",
    "bar.mailUs": "Scrivici",
    "bar.orWrite": "Oppure scrivi a:",
    "bar.write": "Scrivi a:",
    "bar.licence": "Licenza (AGPL-3.0)",
    "bar.secpol": "Politica di sicurezza",
    "hint.have": "Hai un link?",
    "hint.see": "Vedi gli strumenti utili",
    /* hosted */
    "bar.guides": "Guide e consigli",
    /* /hosted */
    "tools.h": "Strumenti esterni utili",
    /* hosted */
    "free.h": "Strumenti gratuiti di Willtoon", "free.other": "Altri programmi utili", "free.empty": "Svuota le nuvolette", "free.emptyL": "Ottieni la pagina con le nuvolette vuote.",
    "free.page": "Traduci una pagina", "free.pageL": "Scegli una pagina in giapponese o coreano e la ricevi in inglese.",
    "free.convert": "Converti file (CBZ, ZIP, PDF)", "free.convertL": "Trasforma CBZ, ZIP, PDF o immagini nel file che ti serve.",
    "free.letter": "Scrivi nelle nuvolette", "free.letterL": "Scrivi il tuo testo e si adatta alla nuvoletta.",
    "free.cut": "Taglia e unisci strisce lunghe", "free.cutL": "Taglia una striscia in pagine o uniscile in una striscia.",
    /* /hosted */
    "q.see": "Chi può vedere le mie pagine?",
    "a.see.1": "Le tue pagine vengono cifrate nel browser prima di lasciare il tuo dispositivo e restano cifrate ovunque siano conservate. Da parte nostra, solo il nostro processo su Modal le apre, nella sua memoria, per l'unica operazione che hai avviato: il processo GPU oppure, per azioni leggere che non letterano nessuna pagina, come nascondere, mostrare, eliminare, annullare e ripetere, una piccola operazione CPU sullo stesso host con la stessa chiave. Quando l'operazione termina, le dimentica.",
    "a.see.2": "Per noi la privacy viene prima di tutto. Il modello di traduzione (Gemma 4, predefinito) viene eseguito nel nostro processo GPU. L'unica eccezione è Hy4 Flash, un traduttore che puoi scegliere: in quel caso le immagini delle tue pagine e il loro testo vanno all'API di Fireworks, che li elabora solo per noi (i suoi impegni di non addestramento e non conservazione: {policy}).",
    "a.see.policy": "informativa sulla privacy di Fireworks",
    "q.keep": "Per quanto tempo conservate i miei file?",
    "a.keep.1": "Non a lungo. Il tuo progetto viene conservato per 14 giorni dal giorno in cui lo avvii; poi viene eliminato per sempre con tutto quello che hai caricato. Ogni progetto mostra la data in cui verrà eliminato, e puoi eliminarlo tu prima.",
    "q.open": "Willtoon è davvero open source?",
    "a.open.1": "Sì. Tutto il codice che tocca le tue pagine è pubblico con la licenza {agpl}: questa pagina web, il server API e il processo GPU, con il formato di cifratura e i suoi vettori di test. La pagina che riceve il tuo browser è composta dagli stessi file del repository, elencati con i loro checksum in ogni versione, così puoi controllare che cosa viene eseguito.",
    "q.agent": "Il mio agente IA può modificare i miei progetti?",
    "a.agent.1": "Sì, tramite MCP (Model Context Protocol). Un'app di IA che supporta MCP può leggere un progetto e modificarlo come fai tu: cambiare una traduzione, correggere un nome su ogni pagina, ridimensionare o spostare il lettering, aggiungere un riquadro di testo sfuggito, ritoccare la pagina con gli strumenti Riempimento e Pennello, annullare e ripristinare.",
    "a.agent.2": "Qui lo colleghi con il pulsante 🤖 Il mio agente IA. Il nostro relay si limita a inoltrare ogni richiesta alla tua scheda Willtoon aperta, che ha la tua chiave e svolge il lavoro; ciò che il tuo agente legge o scrive passa dal relay lungo il percorso, senza che il relay ne conservi o ne registri nulla (la sua riga di log indica solo il tipo di richiesta e la sua dimensione). Ciò che il tuo agente legge va anche al servizio di IA che utilizza, secondo i termini di quel servizio.",
    "q.run": "Posso far girare Willtoon sul mio computer?",
    "a.run.1": "Sì. La stessa app è su GitHub. Sul tuo computer legge, traduce e inserisce il testo nelle tue pagine con i suoi modelli, senza account.",
    "sec.h": "Sicurezza",
    "q.parts": "Che cosa vede ogni parte del servizio?",
    "a.parts.1": "Il tuo browser crea le chiavi, cifra i tuoi file e li apre. L'host della pagina web non vede nulla di tuo. La nostra API vede l'id del tuo account, gli id dei progetti, gli orari, l'avanzamento, il numero di pagine, le impostazioni di un progetto, il tipo e la dimensione cifrata di ogni file e i tuoi crediti, ma mai le tue pagine, il loro testo, i nomi dei progetti, i nomi dei file, le modifiche o una qualsiasi chiave. L'archiviazione contiene file cifrati con nomi che non dicono nulla del contenuto (il nome di un'immagine mantiene il suo tipo di immagine) e piccoli file in chiaro con soli numeri, codici e id.",
    "a.parts.2": "Il servizio di accesso conserva il tuo indirizzo e-mail, gli orari di accesso, la lingua della pagina che usi, l'orario in cui hai confermato che ogni progetto viene eliminato 14 giorni dopo averlo iniziato, l'indirizzo IP e il browser di ogni sessione di accesso e il registro dei crediti. Dimensioni, conteggi, tipi di file e orari sono visibili ai nostri server. Non conserviamo log dei tuoi contenuti e non li usiamo mai per l'addestramento.",
    "q.limits": "Voi o i vostri host potreste comunque leggere le mie pagine?",
    "a.limits.1": "In linea di principio sì, durante un'operazione. Il processo GPU deve vedere le tue pagine per leggerle, cancellarle e inserirvi il testo, e il nostro host GPU (Modal) potrebbe leggere la memoria di un processo in esecuzione; nessuno dall'esterno può verificare quale codice esegua. Modal conserva ogni operazione sigillata fino a 7 giorni, e chi detiene la chiave privata del processo GPU, come noi e l'archivio dei segreti di Modal, insieme a una copia di un'operazione potrebbe aprire quel progetto.",
    "a.limits.2": "Ciò che lo limita: solo memoria, la chiave di un solo progetto per operazione, nulla conservato dopo l'operazione e codice pubblico. Il nostro codice non apre mai un progetto al di fuori della tua operazione e non guardiamo nelle pagine archiviate, quindi gli abusi vengono gestiti su segnalazione.",
    "q.lost": "E se dimentico la mia password?",
    "a.lost.1": "Scegline una nuova in Impostazioni, nel browser in cui hai creato i tuoi progetti. Se non hai più nemmeno quel browser, i tuoi progetti salvati non si possono più aprire (a meno che tu non abbia salvato un file apposito alla registrazione) e non possiamo ripristinarli.",
    "a.lost.2": "Scegline una difficile da indovinare: chi riuscisse a entrare nel tuo account o nel nostro archivio potrebbe provare a indovinarla. Per questo l'app richiede almeno 12 caratteri e rifiuta quelle deboli.",
    "q.check": "Come posso controllarlo da solo?",
    "a.check.1": "Il sito serve i file stessi del repository, elencati con i relativi hash SHA-256 in ogni rilascio (la pagina dei termini, che contiene il numero di registrazione del venditore, solo tramite il suo hash): uno script nel repository (verify_site.py) scarica ogni file, lo confronta byte per byte e controlla gli header di sicurezza. Negli strumenti per sviluppatori del tuo browser, un caricamento verso lo spazio di archiviazione inizia con le lettere WTN1 e non contiene alcuna immagine; un altro script (verify_stored.py) controlla ogni file archiviato per uno dei tuoi progetti.",
    "a.check.2": "Il limite: un controllo copre ciò che ha ricevuto, in quel momento. Chi serve la pagina o gestisce l'API o il job potrebbe cambiare il codice; i controlli permettono a chiunque di accorgersi di una pagina modificata, ma non possono impedire che una pagina diversa venga servita a una sola persona una sola volta.",
    "q.report": "Come segnalo un problema di sicurezza?",
    "a.report.1": "SECURITY.md nel repository spiega come. La ricerca in buona fede è benvenuta e non viene perseguita.",
    "sec.more": "Tutti i dettagli, in inglese: {page}.",
    "sec.page": "la pagina sulla sicurezza",
    "q.where": "Dove vanno le mie pagine?",
    "a.where.1": "Restano su questo computer. Qui questa app legge, traduce e inserisce il testo nelle tue pagine, con i suoi modelli, e per impostazione predefinita risponde solo a questo computer (127.0.0.1). Il traduttore Hy4 Flash del servizio ospitato qui non è offerto.",
    "a.where.2": "Vanno altrove solo se lo imposti tu: un traduttore a un altro indirizzo in config.toml ([llm] mode = \"external\"), oppure il tuo agente IA collegato a un progetto, che vede ciò che legge.",
    "q.kept": "Per quanto tempo vengono conservati i miei progetti?",
    "a.kept.1": "Finché non li elimini. Si trovano nella cartella dei dati di questa app sul tuo computer. I limiti di 1 giorno e di 14 giorni valgono solo per il servizio ospitato.",
    "q.openOwn": "È davvero open source?",
    "a.openOwn.1": "Sì. Questa app è il codice pubblico di GitHub con la licenza {agpl}: puoi leggere ogni riga che tocca le tue pagine.",
    "q.agentOwn": "Il mio agente IA può modificare i miei progetti?",
    "tools.lede": "Strumenti open source generici che salvano sul tuo dispositivo immagini o pagine dal web. Willtoon accetta immagini, .zip / .cbz, .pdf e altro dal tuo dispositivo.",
    "tools.rights": "Per file che hai il diritto di usare.",
    "tools.noticeH": "Avviso.",
    "tools.notice": "Questi strumenti sono realizzati da altre persone. Non siamo collegati a loro, non ne raccomandiamo nessuno e non riceviamo nulla in cambio. Usali solo per pagine che hai il permesso di usare e segui le regole di ogni sito e la legge: è una tua responsabilità. Willtoon lavora solo con i file che aggiungi e non scarica nulla per te. Controllato il {date}; gli strumenti possono cambiare, quindi leggi le loro pagine prima di installarli.",
    "tools.noticeOwn": "Sono strumenti open source indipendenti, realizzati da altre persone. Non siamo affiliati a loro, non li raccomandiamo e non riceviamo nulla da loro. Usali solo per pagine e immagini che hai il diritto di usare; sei responsabile di come li usi e del rispetto dei termini di ogni sito web e della legge. Willtoon lavora con i file che importi, da qualunque parte vengano, e questi strumenti non ne fanno parte. Ogni strumento è stato controllato il {date} (licenza open source, mantenuto, pagina ufficiale); in seguito gli strumenti possono cambiare, quindi leggi le loro pagine prima di installarli.",
    "tools.checked": "Controllato il {date}. Nessuno strumento qui ci paga o è pagato da noi.",
    "g.browser": "Il tuo browser (niente da installare)",
    "g.ext": "Estensioni del browser",
    "g.desktop": "App desktop",
    "g.cli": "Riga di comando",
    "g.phone": "Telefoni",
    "k.browser": "funzione del browser",
    "k.ffExt": "estensione di Firefox (anche su Android)",
    "k.ext3": "estensione di Firefox, Chrome ed Edge",
    "k.desktop": "app desktop",
    "k.cli": "riga di comando",
    "k.phone": "telefono",
    "t.browser.name": "«Salva con nome…» del tuo browser",
    "t.browser.line": "Ogni browser può salvare una pagina con le sue immagini (Salva con nome…) o una sola immagine (clic destro → Salva immagine con nome…). In Safari, salva le immagini una alla volta.",
    "t.browser.meta": "Ogni browser desktop",
    "t.browser.link": "Guida di Chrome",
    "t.picka.line": "Un'estensione del browser che salva le immagini della scheda aperta, una alla volta o insieme in un file ZIP.",
    "t.picka.fact": "Quando ne salvi molte insieme, scegli ZIP nelle opzioni dell'estensione: il riquadro di importazione accetta .zip, non .tar.",
    "t.picka.meta": "Firefox (desktop e Android)",
    "t.dai.line": "Un'estensione del browser che elenca le immagini della pagina aperta, le filtra per dimensione o tipo e le salva in un file ZIP.",
    "t.dai.fact": "Apre la pagina web dell'autore dopo l'installazione e dopo alcuni aggiornamenti (puoi disattivarlo nelle opzioni).",
    "t.httrack.line": "Un programma desktop che copia pagine web, con le loro immagini, in una cartella per leggerle offline.",
    "t.gallerydl.line": "Un programma a riga di comando che scarica in una cartella le immagini di una galleria o raccolta web.",
    "t.wget.line": "Un programma a riga di comando che scarica file dal web, anche una pagina e le immagini che mostra.",
    "t.android.name": "Android",
    "t.android.line": "Firefox con l'estensione Image Picka, oppure tieni premuta un'immagine per salvarla. Poi scegli le immagini nel riquadro di importazione.",
    "t.ios.name": "iPhone e iPad",
    "t.ios.line": "Tieni premuta un'immagine → Salva in Foto oppure Salva su File. Poi scegli le immagini nel riquadro di importazione.",
    "t.ios.meta": "Integrato; nessun altro strumento elencato",
    "m.os3": "Windows, macOS, Linux",
    "m.open": "Open source: {lic}",
    "m.ffstore": "Componenti aggiuntivi di Firefox",
    "m.chrome": "Chrome Web Store",
    // 🤖 how to connect your own AI agent (Why Willtoon? answers)
    "a.agent.ask": "Per collegarlo, chiedi al tuo agente IA di collegarsi a Willtoon: apri 🤖 Il mio agente IA, crea un indirizzo e daglielo. Se chiede come fare, copia lì la frase pronta.",
    "a.agent.chat": "Le app di chat come Claude e ChatGPT aggiungono l'indirizzo nelle loro impostazioni; «Configura manualmente» mostra dove e le righe per ogni app.",
    "a.agentOwn.ask": "Sì, tramite MCP (Model Context Protocol). Chiedi al tuo agente IA di collegarsi a Willtoon. Se chiede come fare, copia la frase pronta in ⚙ Impostazioni → Connessione dell'agente.",
    "a.agentOwn.desk": "Claude Desktop e l'app desktop ChatGPT lo aggiungono nelle loro impostazioni; «Configura manualmente» mostra dove e le righe per ogni app, già con la cartella di questo computer.",
    "a.agentOwn.can": "Il tuo agente può leggere e modificare un progetto come te, oltre ad avviare, fermare ed esportare progetti. Ciò che legge passa anche al servizio IA usato dall'agente, secondo i suoi termini.",
  },
  pl: {
    "bar.label": "O Willtoon",
    "bar.why": "Dlaczego Willtoon?",
    "bar.howto": "Jak używać",
    "bar.tools": "Przydatne narzędzia",
    "bar.git": "GitHub",
    "bar.gitFull": "Kod źródłowy (GitHub)",
    "bar.mailUs": "Napisz do nas",
    "bar.orWrite": "Albo napisz na:",
    "bar.write": "Napisz na:",
    "bar.licence": "Licencja (AGPL-3.0)",
    "bar.secpol": "Polityka bezpieczeństwa",
    "hint.have": "Masz link?",
    "hint.see": "Zobacz przydatne narzędzia",
    /* hosted */
    "bar.guides": "Poradniki",
    /* /hosted */
    "tools.h": "Przydatne narzędzia zewnętrzne",
    /* hosted */
    "free.h": "Darmowe narzędzia Willtoon", "free.other": "Inne przydatne programy", "free.empty": "Wyczyść dymki", "free.emptyL": "Otrzymasz stronę z pustymi dymkami.",
    "free.page": "Przetłumacz jedną stronę", "free.pageL": "Wybierz stronę po japońsku lub koreańsku, a dostaniesz ją po angielsku.",
    "free.convert": "Konwertuj pliki (CBZ, ZIP, PDF)", "free.convertL": "Zamień CBZ, ZIP, PDF lub obrazy w potrzebny plik.",
    "free.letter": "Wpisz tekst w dymki", "free.letterL": "Wpisz własne słowa, a same zmieszczą się w dymku.",
    "free.cut": "Podziel i połącz długie paski", "free.cutL": "Podziel długi pasek na strony albo połącz je w jeden.",
    /* /hosted */
    "q.see": "Kto może widzieć moje strony?",
    "a.see.1": "Twoje strony są szyfrowane w przeglądarce, zanim opuszczą twoje urządzenie, i pozostają zaszyfrowane, gdziekolwiek są przechowywane. Po naszej stronie otwiera je tylko nasz własny proces w Modal, w swojej pamięci, na potrzeby jednego uruchomionego przez ciebie zadania: zadanie GPU albo — przy lekkich czynnościach, które nie nanoszą napisów na żadną stronę, takich jak ukrywanie, pokazywanie, usuwanie, cofanie i ponawianie — małe zadanie CPU na tym samym hoście z tym samym kluczem. Gdy zadanie się kończy, zapomina je.",
    "a.see.2": "Prywatność jest dla nas najważniejsza. Model tłumaczący (domyślnie Gemma 4) działa w naszym własnym zadaniu GPU. Jedynym wyjątkiem jest Hy4 Flash — tłumacz, którego możesz wybrać: obrazy twoich stron i ich tekst trafiają wtedy do API Fireworks, które przetwarza je tylko dla nas (zobowiązania dotyczące nietrenowania na danych i ich nieprzechowywania: {policy}).",
    "a.see.policy": "polityka prywatności Fireworks",
    "q.keep": "Jak długo przechowujecie moje pliki?",
    "a.keep.1": "Niedługo. Twój projekt przechowujemy przez 14 dni od dnia rozpoczęcia; potem usuwamy go na stałe razem ze wszystkimi przesłanymi przez ciebie plikami. Każdy projekt pokazuje datę usunięcia i możesz go wcześniej usunąć samodzielnie.",
    "q.open": "Czy Willtoon naprawdę jest open source?",
    "a.open.1": "Tak. Cały kod, który ma styczność z twoimi stronami, jest publiczny na licencji {agpl}: ta strona internetowa, serwer API i zadanie GPU, wraz z formatem szyfrowania i jego wektorami testowymi. Strona, którą dostaje twoja przeglądarka, to pliki prosto z repozytorium, wymienione wraz z sumami kontrolnymi w każdym wydaniu, dzięki czemu możesz sprawdzić, co działa.",
    "q.agent": "Czy mój własny agent AI może edytować moje projekty?",
    "a.agent.1": "Tak, przez MCP (Model Context Protocol). Aplikacja AI obsługująca MCP może odczytać projekt i edytować go tak jak ty: zmienić tłumaczenie, poprawić imię na każdej stronie, zmienić rozmiar lub przesunąć złożony tekst, dodać pominięte pole tekstu, poprawiać stronę narzędziami Wypełnienie i Pędzel, cofać i ponawiać.",
    "a.agent.2": "Tutaj podłączysz go przyciskiem 🤖 Mój agent AI. Nasz przekaźnik jedynie przesyła każde żądanie do twojej otwartej karty Willtoon, która ma twój klucz i wykonuje pracę; to, co twój agent odczytuje lub zapisuje, przechodzi po drodze przez przekaźnik, a ten niczego z tego nie przechowuje ani nie zapisuje w dzienniku (wiersz dziennika podaje tylko rodzaj żądania i jego rozmiar). To, co odczytuje twój agent, trafia też do usługi AI, z której korzysta, na warunkach tej usługi.",
    "q.run": "Czy mogę uruchomić Willtoon na własnym komputerze?",
    "a.run.1": "Tak. Ta sama aplikacja jest na GitHubie. Na twoim własnym komputerze odczytuje, tłumaczy i składa twoje strony za pomocą własnych modeli, bez konta.",
    "sec.h": "Bezpieczeństwo",
    "q.parts": "Co widzi każda część usługi?",
    "a.parts.1": "Twoja przeglądarka tworzy klucze, szyfruje twoje pliki i je otwiera. Host strony internetowej nie widzi żadnych twoich danych. Nasze API widzi identyfikator twojego konta, identyfikatory projektów, czasy, postęp, liczbę stron, ustawienia projektu, rodzaj każdego pliku i jego rozmiar po zaszyfrowaniu oraz twoje kredyty, ale nigdy twoich stron, ich tekstu, nazw projektów, nazw plików, zmian ani żadnego klucza. Magazyn przechowuje zaszyfrowane pliki o nazwach, które nic nie mówią o zawartości (nazwa obrazu zachowuje jego typ), oraz małe niezaszyfrowane pliki zawierające tylko liczby, kody i identyfikatory.",
    "a.parts.2": "Usługa logowania przechowuje twój adres e-mail, czasy logowania, język strony, którego używasz, czas potwierdzenia, że każdy projekt jest usuwany 14 dni po jego rozpoczęciu, adres IP i przeglądarkę każdej zalogowanej sesji oraz rejestr kredytów. Rozmiary, liczby, rodzaje plików i czasy są widoczne dla naszych serwerów. Nie prowadzimy logów twoich treści i nigdy nie trenujemy na nich modeli.",
    "q.limits": "Czy wy lub wasi dostawcy hostingu moglibyście mimo to odczytać moje strony?",
    "a.limits.1": "W zasadzie tak, w trakcie zadania. Zadanie GPU musi widzieć twoje strony, żeby je odczytać, wymazać i złożyć tekst, a nasz host GPU (Modal) mógłby odczytać pamięć działającego zadania; nikt z zewnątrz nie może sprawdzić, jaki kod ono uruchamia. Modal przechowuje każde zapieczętowane zadanie do 7 dni, a każdy, kto ma klucz prywatny zadania GPU (jak my i magazyn sekretów Modal) oraz kopię zadania, mógłby otworzyć ten projekt.",
    "a.limits.2": "Co to ogranicza: tylko pamięć, klucz tylko jednego projektu na zadanie, nic nie zostaje po zadaniu, a kod jest publiczny. Nasz kod nigdy nie otwiera projektu poza twoim zadaniem, a my nie zaglądamy do przechowywanych stron, więc nadużycia rozpatrujemy na podstawie zgłoszeń.",
    "q.lost": "Co, jeśli zapomnę hasła?",
    "a.lost.1": "Wybierz nowe w Ustawieniach, w przeglądarce, w której powstały twoje projekty. Jeśli tej przeglądarki też już nie ma, przechowywanych projektów nie da się już otworzyć (chyba że masz plik zapisany na taki wypadek przy rejestracji), a my nie możemy ich przywrócić.",
    "a.lost.2": "Wybierz takie, które trudno odgadnąć: ktoś, kto dostałby się na twoje konto lub do naszego magazynu danych, mógłby próbować je zgadnąć. Dlatego aplikacja wymaga co najmniej 12 znaków i odrzuca słabe hasła.",
    "q.check": "Jak to sprawdzić samodzielnie?",
    "a.check.1": "Witryna udostępnia pliki prosto z repozytorium, wymienione wraz z ich hashami SHA-256 w każdym wydaniu (strona z regulaminem, zawierająca numer rejestracyjny sprzedawcy, tylko poprzez jej hash): skrypt w repozytorium (verify_site.py) pobiera każdy plik, porównuje go bajt po bajcie i sprawdza nagłówki bezpieczeństwa. W narzędziach deweloperskich twojej przeglądarki plik przesyłany do pamięci zaczyna się od liter WTN1 i nie zawiera żadnego obrazu; inny skrypt (verify_stored.py) sprawdza każdy plik zapisany dla jednego z twoich projektów.",
    "a.check.2": "Ograniczenie: sprawdzenie obejmuje to, co zostało otrzymane w tamtej chwili. Kto udostępnia stronę albo obsługuje API lub zadanie, mógłby zmienić kod; sprawdzenia pozwalają każdemu wychwycić zmienioną stronę, ale nie mogą zapobiec jednorazowemu wysłaniu innej strony jednej osobie.",
    "q.report": "Jak zgłosić problem z bezpieczeństwem?",
    "a.report.1": "Jak to zrobić, mówi plik SECURITY.md w repozytorium. Badania w dobrej wierze są mile widziane i nie są ścigane.",
    "sec.more": "Wszystkie szczegóły (po angielsku): {page}.",
    "sec.page": "strona o bezpieczeństwie",
    "q.where": "Dokąd trafiają moje strony?",
    "a.where.1": "Zostają na tym komputerze. Ta aplikacja czyta, tłumaczy i składa twoje strony tutaj, za pomocą własnych modeli, a domyślnie odpowiada tylko temu komputerowi (127.0.0.1). Tłumacz Hy4 Flash z usługi hostowanej nie jest tu dostępny.",
    "a.where.2": "Trafiają gdzie indziej tylko wtedy, gdy samodzielnie to skonfigurujesz: ustawisz tłumacza pod innym adresem w config.toml ([llm] mode = \"external\") albo połączysz z projektem własnego agenta AI, który widzi to, co czyta.",
    "q.kept": "Jak długo przechowywane są moje projekty?",
    "a.kept.1": "Dopóki ich nie usuniesz. Znajdują się w folderze danych tej aplikacji na twoim komputerze. Limity 1 dnia i 14 dni dotyczą tylko usługi hostowanej.",
    "q.openOwn": "Czy to naprawdę open source?",
    "a.openOwn.1": "Tak. Ta aplikacja to publiczny kod z GitHuba na licencji {agpl}: możesz przeczytać każdy wiersz, który przetwarza twoje strony.",
    "q.agentOwn": "Czy mój własny agent AI może edytować moje projekty?",
    "tools.lede": "Uniwersalne narzędzia open source, które zapisują na twoim urządzeniu obrazy lub strony z sieci. Willtoon przyjmuje z twojego urządzenia obrazy, pliki .zip / .cbz, .pdf i inne.",
    "tools.rights": "Do plików, z których wolno ci korzystać.",
    "tools.noticeH": "Uwaga.",
    "tools.notice": "Te narzędzia tworzą inne osoby. Nie jesteśmy z nimi powiązani, żadnego nie polecamy i nic za nie nie dostajemy. Używaj ich tylko do stron, z których wolno ci korzystać, i przestrzegaj zasad każdej witryny oraz prawa: to twoja odpowiedzialność. Willtoon działa tylko na plikach, które dodasz, i niczego za ciebie nie pobiera. Sprawdzono {date}; narzędzia mogą się zmienić, więc przed instalacją przeczytaj ich własne strony.",
    "tools.noticeOwn": "To niezależne narzędzia open source stworzone przez inne osoby. Nie jesteśmy z nimi powiązani, nie rekomendujemy ich i nic od nich nie dostajemy. Używaj ich tylko do stron i obrazów, z których wolno ci korzystać; odpowiadasz za to, jak ich używasz, oraz za przestrzeganie warunków każdej strony i prawa. Willtoon działa na plikach, które importujesz, niezależnie od ich źródła, a te narzędzia nie są jego częścią. Każde narzędzie sprawdzono {date} (licencja open source, utrzymywane, oficjalna strona); później narzędzia mogą się zmienić, więc przed instalacją przeczytaj informacje na ich stronach.",
    "tools.checked": "Sprawdzono {date}. Żadne z tych narzędzi nam nie płaci i my żadnemu nie płacimy.",
    "g.browser": "Twoja przeglądarka (bez instalacji)",
    "g.ext": "Rozszerzenia przeglądarki",
    "g.desktop": "Aplikacja na komputer",
    "g.cli": "Wiersz poleceń",
    "g.phone": "Telefony",
    "k.browser": "funkcja przeglądarki",
    "k.ffExt": "rozszerzenie do Firefoksa (także na Androidzie)",
    "k.ext3": "rozszerzenie do Firefoksa, Chrome i Edge",
    "k.desktop": "aplikacja na komputer",
    "k.cli": "wiersz poleceń",
    "k.phone": "telefon",
    "t.browser.name": "„Zapisz jako…” w twojej przeglądarce",
    "t.browser.line": "Każda przeglądarka może zapisać stronę z jej obrazami (Zapisz jako…) albo jeden obraz (prawy przycisk → Zapisz obraz jako…). W Safari zapisuj obrazy pojedynczo.",
    "t.browser.meta": "Każda przeglądarka na komputer",
    "t.browser.link": "Pomoc Chrome",
    "t.picka.line": "Rozszerzenie przeglądarki, które zapisuje obrazy z otwartej karty, pojedynczo albo razem w pliku ZIP.",
    "t.picka.fact": "Gdy zapisujesz wiele naraz, wybierz ZIP w opcjach rozszerzenia: pole importu przyjmuje .zip, nie .tar.",
    "t.picka.meta": "Firefox (komputer i Android)",
    "t.dai.line": "Rozszerzenie przeglądarki, które wyświetla listę obrazów z otwartej strony, filtruje je według rozmiaru lub typu i zapisuje w pliku ZIP.",
    "t.dai.fact": "Po instalacji i po niektórych aktualizacjach otwiera stronę internetową autora (możesz to wyłączyć w opcjach rozszerzenia).",
    "t.httrack.line": "Program na komputer, który kopiuje strony internetowe wraz z obrazami do folderu, aby czytać je offline.",
    "t.gallerydl.line": "Program wiersza poleceń, który pobiera do folderu obrazy z galerii lub kolekcji w sieci.",
    "t.wget.line": "Program wiersza poleceń, który pobiera pliki z sieci, w tym stronę i wyświetlane na niej obrazy.",
    "t.android.name": "Android",
    "t.android.line": "Firefox z rozszerzeniem Image Picka albo długie przytrzymanie obrazu, żeby go zapisać. Potem wybierz obrazy w polu importu.",
    "t.ios.name": "iPhone i iPad",
    "t.ios.line": "Przytrzymaj obraz → Zapisz w Zdjęciach albo Zachowaj w Plikach. Potem wybierz obrazy w polu importu.",
    "t.ios.meta": "Wbudowane; bez innych narzędzi na liście",
    "m.os3": "Windows, macOS, Linux",
    "m.open": "Open source: {lic}",
    "m.ffstore": "Dodatki do Firefoksa",
    "m.chrome": "Chrome Web Store",
    // 🤖 how to connect your own AI agent (Why Willtoon? answers)
    "a.agent.ask": "Aby go połączyć, poproś agenta AI o połączenie z Willtoon: otwórz 🤖 Mój agent AI, utwórz adres i podaj mu go. Jeśli zapyta jak, skopiuj gotowe zdanie.",
    "a.agent.chat": "Aplikacje czatu jak Claude i ChatGPT dodają adres w swoich ustawieniach; „Konfiguracja ręczna” pokazuje gdzie oraz linijki dla każdej aplikacji.",
    "a.agentOwn.ask": "Tak, przez MCP (Model Context Protocol). Po prostu poproś agenta AI o połączenie z Willtoon. Jeśli zapyta jak, skopiuj gotowe zdanie z ⚙ Ustawienia → Połączenie z agentem.",
    "a.agentOwn.desk": "Claude Desktop i aplikacja desktopowa ChatGPT dodają to w swoich ustawieniach; „Konfiguracja ręczna” pokazuje gdzie i podaje linijki z wpisanym folderem tego komputera.",
    "a.agentOwn.can": "Twój agent może czytać i edytować projekt tak jak ty, a także uruchamiać, zatrzymywać i eksportować projekty. To, co przeczyta, trafia też do usługi AI agenta na jej warunkach.",
  },
};
/* hosted */
// The hosted site's "Missing your language?" line under the bar's address ("Or write to:", web/about.js render). Only
// on the hosted site (the app on your own computer names its own [about] contact, which may be someone else's).
// ABOUT_LANG_ASK_IN: the UI languages that show it (one place; all 15). Each needs its own sentence in ABOUT_LANG_ASK:
// a language without one shows no line (never another language's words). The sentences other than English are
// written per language.
const ABOUT_LANG_ASK_IN = ["en", "ja", "ko", "es", "pt", "de", "ru", "zh-hans", "zh-hant", "uk", "vi", "fr", "id", "it", "pl"];
const ABOUT_LANG_ASK = {
  en: "Missing your language? Write to us and we'll consider adding it.",
  ja: "ご希望の言語がありませんか？ぜひご連絡ください。追加を検討します。",
  ko: "원하시는 언어가 없나요? 알려주시면 추가를 검토해 볼게요.",
  es: "¿Falta tu idioma? Escríbenos y consideraremos añadirlo.",
  pt: "Falta o seu idioma? Escreva para nós e vamos considerar adicioná-lo.",
  de: "Fehlt deine Sprache? Schreib uns – wir prüfen gerne, ob wir sie aufnehmen können.",
  ru: "Нет вашего языка? Напишите нам, и мы рассмотрим возможность его добавить.",
  "zh-hans": "找不到你需要的语言？欢迎写信告诉我们，我们会考虑添加。",
  "zh-hant": "找不到你需要的語言？歡迎寫信告訴我們，我們會考慮新增。",
  uk: "Немає вашої мови? Напишіть нам, і ми розглянемо можливість додати її.",
  vi: "Chưa có ngôn ngữ của bạn? Hãy gửi thư cho chúng tôi, chúng tôi sẽ cân nhắc bổ sung.",
  fr: "Votre langue n'y est pas ? Écrivez-nous et nous envisagerons de l'ajouter.",
  id: "Bahasa Anda belum ada? Hubungi kami, kami akan mempertimbangkan untuk menambahkannya.",
  it: "Manca la tua lingua? Scrivici e valuteremo se aggiungerla.",
  pl: "Brakuje twojego języka? Napisz do nas, a rozważymy jego dodanie.",
};
/* /hosted */
/** The bar's language: the page's (web/i18n.js i18nTableLang), else <html lang>, else English. */
function aboutLang() {
  if (typeof i18nTableLang === "function") return i18nTableLang("ABOUT_I18N", ABOUT_I18N);
  const h = String(document.documentElement.lang || "").toLowerCase();
  return ABOUT_I18N[h] ? h : "en";
}
/** abT("tools.checked", {date}) in the language now; English, then the key itself, when a word is missing. */
function abT(key, vars) {
  const l = aboutLang();
  let s = (typeof i18nTableWord === "function" ? i18nTableWord("ABOUT_I18N", ABOUT_I18N, l, key) : (ABOUT_I18N[l] || {})[key])
    ?? ABOUT_I18N.en[key] ?? key;
  if (vars) s = s.replace(/\{(\w+)\}/g, (m, k) => (k in vars ? String(vars[k]) : m));
  return s;
}
;
// /static/about.js
// SPDX-License-Identifier: AGPL-3.0-only
// The bottom bar (#legal-foot), its "Useful tools" box (on willtoon.com our own free tools first, then the external ones) and the way into the "Why Willtoon?" window. The tools
// box's conditions:
// general-purpose open-source tools only, no comic-site names or addresses, no fetch-then-upload button,
// "for files you have the right to use" with the notice, no money from any tool, no link to a site that hosts comics.
// Its words: web/about_i18n.js. One code base, two versions:
//   the hosted site (GET /api/info features.cloud): Why Willtoon? · How to use · Useful tools · GitHub · Contact us (web/contact.js:
//     shown only while /api/info names a contact address); "Or write to" that address; the legal pages in a small line
//     (only with features.legal: Terms · Privacy · Refunds · Refund claim · Security);
//   the app on your own computer: Why Willtoon? · How to use · Useful tools · GitHub · E-mail us (config.toml [about] contact, a
//     default address a copy of the app changes or empties); Licence (AGPL-3.0) · Security policy (SECURITY.md).
// How to use opens the page of that name in a new tab, in the bar's language (web/howto/<code>.html; the site's:
// /<code>/how-to-use).
// GitHub, the licence and the security policy use the GitHub link's own address (index.html's repository blank, written in at
// a release): until it is written, the app on your own computer shows no GitHub button and no licence line.
// Why Willtoon? opens the window of web/why.js (its files load when it first opens); its privacy and security answers are on
// the How to use page (tools/make_howto.mjs takes their words from about_i18n.js).
// The tools box opens as the contact box does (app.js ovOpen / ovClose): the focus goes in, Tab stays inside, Esc closes and
// the focus goes back to what opened it. The import box's "Have a link? See useful tools" opens the tools box only: no
// tool is started or linked from the import step itself.
(function () {
  "use strict";
  const CHECKED = "2026-12-28";   // the day the tools list was checked (research list §5: checked again before each release)
  // a plain address for a mailto: link (the letters only, as web/contact.js TO_RE: it can hold no ?, & or #)
  const TO_RE = /^[A-Za-z0-9._+-]{1,64}@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+$/;
  const $id = (id) => document.getElementById(id);

  // ---------------------------------------------------------------- the tools (the official pages only)
  // name: a key of about_i18n.js, or lit: a tool's own name (never translated); meta: keys, or [key, places];
  // own: listed in the app on your own computer only
  const PICKA = "https://addons.mozilla.org/firefox/addon/image-picka/";
  const TOOLS = [
    { h: "g.browser", rows: [
      { name: "t.browser.name", kind: "k.browser", line: "t.browser.line", meta: ["t.browser.meta"],
        links: [["t.browser.link", "https://support.google.com/chrome/answer/7343019"]] } ] },
    { h: "g.ext", rows: [
      { lit: "Image Picka", kind: "k.ffExt", line: "t.picka.line", fact: "t.picka.fact",
        meta: ["t.picka.meta", ["m.open", { lic: "MIT" }]], links: [["m.ffstore", PICKA]] },
      { lit: "Download All Images", kind: "k.ext3", line: "t.dai.line", fact: "t.dai.fact",
        meta: [["m.open", { lic: "MPL-2.0" }]],
        links: [["m.ffstore", "https://addons.mozilla.org/firefox/addon/save-all-images-webextension/"],
          ["m.chrome", "https://chromewebstore.google.com/detail/nnffbdeachhbpfapjklmpnmjcgamcdmm"]] } ] },
    { h: "g.desktop", rows: [
      { lit: "HTTrack Website Copier", kind: "k.desktop", line: "t.httrack.line", meta: ["m.os3", ["m.open", { lic: "GPL-3.0" }]],
        links: [["httrack.com", "https://www.httrack.com/"]] } ] },
    { h: "g.cli", rows: [
      { lit: "gallery-dl", own: true, kind: "k.cli", line: "t.gallerydl.line", meta: ["m.os3", ["m.open", { lic: "GPL-2.0" }]],
        links: [["codeberg.org/mikf/gallery-dl", "https://codeberg.org/mikf/gallery-dl"]] },
      { lit: "GNU Wget", kind: "k.cli", line: "t.wget.line", meta: ["m.os3", ["m.open", { lic: "GPL-3.0-or-later" }]],
        links: [["gnu.org/software/wget", "https://www.gnu.org/software/wget/"]] } ] },
    { h: "g.phone", rows: [
      { name: "t.android.name", kind: "k.phone", line: "t.android.line", meta: [],
        links: [["Image Picka", PICKA]] },
      { name: "t.ios.name", kind: "k.phone", line: "t.ios.line", meta: ["t.ios.meta"], links: [] } ] },
  ];
  /* hosted */
  // the languages that have a list of guides of their own (folders of tools/guides; tests/test_seo.py compares)
  const GUIDES_IN = ["en", "de", "es", "fr", "id", "it", "ja", "ko", "pt", "ru", "vi", "zh-hans"];
  // our own free tools (pages of willtoon.com, tools/make_guides.py): the picture, the keys of its name and of its
  // half a sentence, the page. A tool stands here only once its page is live.
  const TOOLS_IN = ["en", "ja", "ko"];   // the languages the tools have pages in (folders of tools/freetools; tests/test_seo.py compares)
  const FREE = [{ pic: "/tools/translate.svg", name: "free.page", line: "free.pageL", at: "translate-comic-page" },
    { pic: "/tools/empty.svg", name: "free.empty", line: "free.emptyL", at: "empty-bubbles" },
    { pic: "/tools/cut.svg", name: "free.cut", line: "free.cutL", at: "cut-join-webtoons" },
    { pic: "/tools/letter.svg", name: "free.letter", line: "free.letterL", at: "text-into-bubbles" },
    { pic: "/tools/convert.svg", name: "free.convert", line: "free.convertL", at: "convert-comic-files" }];
  const freeTools = () => `<h3 class="ab-sec">${esc(abT("free.h"))}</h3><ul class="ab-tools ab-free">`
    + FREE.map((f) => `<li><a class="ab-tool" href="/${TOOLS_IN.includes(aboutLang()) ? aboutLang() : "en"}/tools/${f.at}" target="_blank" rel="noopener"><img src="${f.pic}" width="44" height="44" alt=""><span><b>${esc(abT(f.name))}</b><span>${esc(abT(f.line))}</span></span></a></li>`).join("")
    + `</ul><h3 class="ab-sec" id="ab-others" tabindex="-1">${esc(abT("free.other"))}</h3>`;
  /* /hosted */
  // a link's words: a key of about_i18n.js, else the address's own text (a host name, a tool's name)
  const linkWord = (w) => (w in ABOUT_I18N.en ? abT(w) : w);

  // ---------------------------------------------------------------- the version and its addresses
  const hosted = () => typeof inCloud === "function" && inCloud();
  const info = () => (typeof APP !== "undefined" && APP.info) || null;
  /** The repository's address from the GitHub link (index.html's repository blank, written in at a release), or "". */
  function repo() {
    const h = ($id("ab-git") && $id("ab-git").getAttribute("href")) || "";
    return /^https:\/\/[^\s"'<>{}]+$/.test(h) ? h.replace(/\/+$/, "") : "";
  }
  /** The address the bar names: the hosted contact address (web/contact.js), else config.toml [about] contact. */
  function mailTo() {
    /* hosted */
    if (hosted()) return (typeof window.contactTo === "function" && window.contactTo()) || "";
    /* /hosted */
    const c = info()?.features?.about?.contact;
    return typeof c === "string" && c.length <= 254 && TO_RE.test(c) ? c : "";
  }
  const codeHref = (p) => (repo() ? `${repo()}/blob/HEAD/${p}` : "");

  // ---------------------------------------------------------------- the bar
  function words() {
    document.querySelectorAll("[data-ab]").forEach((el) => { el.textContent = abT(el.getAttribute("data-ab")); });
    // our own words; data-ab-own: the app on your own PC's text where it reads links itself (features.links)
    const ownLinks = !hosted() && info()?.features?.links === true;
    document.querySelectorAll("[data-ab-html]").forEach((el) => {
      el.innerHTML = abT((ownLinks && el.getAttribute("data-ab-own")) || el.getAttribute("data-ab-html")); });
    document.querySelectorAll("[data-ab-aria]").forEach((el) => { el.setAttribute("aria-label", abT(el.getAttribute("data-ab-aria"))); });
  }
  /** The bar as GET /api/info says (app.js after /api/info; cloud.js cloudStart; a new page language). */
  function render() {
    const foot = $id("legal-foot");
    if (!foot || !info()) return;
    const h = hosted(), r = repo(), to = mailTo();
    words();
    foot.classList.toggle("ab-own", !h);
    $id("ab-howto").setAttribute("href", `/static/howto/${aboutLang()}.html`);
    /* hosted */
    if (h) $id("ab-howto").setAttribute("href", `/${aboutLang()}/how-to-use`);
    // the guides: the list in the bar's language where there is one, else the English one
    const gl = GUIDES_IN.includes(aboutLang()) ? aboutLang() : "en";
    $id("ab-guides").setAttribute("href", `/${gl}/guides/`);
    $id("ab-guides").setAttribute("hreflang", gl);
    /* /hosted */
    // GitHub: once the address is written (a release), and always on the live hosted site (features.legal: AGPL-3.0 §13,
    // the source of the page served from the network, as the old footer's "Source code")
    /* hosted */
    const f = (h && typeof CLOUD !== "undefined" && CLOUD.f) || {};
    /* /hosted */
    /* oss: const f = {}; */
    $id("ab-git").hidden = !(r || f.legal);
    // E-mail us (own computer): a mailto: link; the hosted Contact us is web/contact.js's entry
    const pill = $id("ab-mail-pill");
    pill.hidden = h || !to;
    pill.setAttribute("href", pill.hidden ? "#" : "mailto:" + to);
    $id("ab-mail-line").hidden = !to;
    $id("ab-mail-l").textContent = abT(h ? "bar.orWrite" : "bar.write");
    $id("ab-mail").textContent = to;
    $id("ab-mail").setAttribute("href", to ? "mailto:" + to : "#");
    /* hosted */
    // "Missing your language?" under the address (plain text: the address above is the link): hosted only, only while
    // the address shows, only in a language of ABOUT_LANG_ASK_IN that has its own sentence (about_i18n.js)
    const al = aboutLang(), ask = $id("ab-lang-ask");
    const askWord = (h && to && ABOUT_LANG_ASK_IN.includes(al) && Object.hasOwn(ABOUT_LANG_ASK, al)) ? ABOUT_LANG_ASK[al] : "";
    ask.hidden = !askWord;
    ask.textContent = askWord;
    if (askWord) ask.setAttribute("lang", al); else ask.removeAttribute("lang");
    /* /hosted */
    // the small line: the legal pages (hosted, with features.legal) or the licence and the security policy (own computer,
    // once the repository's address is written)
    /* hosted */
    $id("ab-low-hosted").hidden = !(h && f.legal);
    // under it, on a Korean page of the live site once real payments are on: the seller's line (web/seller_line.js)
    window.sellerLine?.($id("ab-seller-line"), h && f.legal && f.seller_front === true && al === "ko" ? apiUrl("/api/seller?at=front") : "");
    /* /hosted */
    $id("ab-low-own").hidden = h || !r;
    if (!h && r) { $id("ab-licence").setAttribute("href", codeHref("LICENSE")); $id("ab-secpol").setAttribute("href", codeHref("SECURITY.md")); }
    foot.hidden = false;
  }

  // ---------------------------------------------------------------- the tools box, the window
  const nowrap = (s) => `<span class="ab-nowrap">${s}</span>`;
  function docTools(h) {
    const meta = (m) => (Array.isArray(m) ? abT(m[0], m[1]) : abT(m));
    const row = (t) => `<li class="ab-tool"><div class="ab-t-head"><span class="ab-t-name">${esc(t.lit || abT(t.name))}</span>`
      + `<span class="ab-t-kind">${esc(abT(t.kind))}</span></div><p class="ab-t-line">${esc(abT(t.line))}</p>`
      + (t.fact ? `<p class="ab-t-fact">${esc(abT(t.fact))}</p>` : "")
      + `<div class="ab-t-meta">${t.meta.map((m) => `<span>${esc(meta(m))}</span>`).join("")}`
      + t.links.map(([w, href]) => `<a href="${esc(href)}" target="_blank" rel="noopener noreferrer">${esc(linkWord(w))}</a>`).join("")
      + "</div></li>";
    let groups = TOOLS;
    /* hosted */
    if (h) groups = TOOLS.map((g) => ({ ...g, rows: g.rows.filter((t) => !t.own) })).filter((g) => g.rows.length);
    /* /hosted */
    let own = "";
    /* hosted */
    if (h) own = freeTools();
    /* /hosted */
    return `<div class="ab-doc">${own}<p class="ab-lede">${esc(abT("tools.lede"))}</p>`
      + `<p class="ab-rights">${esc(abT("tools.rights"))}</p>`
      + `<div class="ab-notice"><b>${esc(abT("tools.noticeH"))}</b> ${abT(h ? "tools.notice" : "tools.noticeOwn", { date: nowrap(CHECKED) })}</div>`
      + groups.map((g) => `<h3 class="ab-sec">${esc(abT(g.h))}</h3><ul class="ab-tools">${g.rows.map(row).join("")}</ul>`).join("")
      + `<p class="ab-checked">${abT("tools.checked", { date: nowrap(CHECKED) })}</p></div>`;
  }
  /** The box's title and body in the page's language. */
  function fill() {
    let title = "tools.h";
    /* hosted */
    if (hosted()) title = "bar.tools";   // (our own tools stand in it too)
    /* /hosted */
    $id("ab-h2").textContent = abT(title);
    $id("ab-body").innerHTML = docTools(hosted());
  }
  // the "Why Willtoon?" window (web/why.js, why_i18n.js, why.css): its inert tags started once, when it first opens
  let whyGot = null;
  function whyLoad() {
    whyGot = whyGot || Promise.all([...document.querySelectorAll('script[type="text/plain"][data-why]')].map((tag) => new Promise((ok, no) => {
      const src = tag.getAttribute("src"), css = src.endsWith(".css"), el = document.createElement(css ? "link" : "script");
      if (css) { el.rel = "stylesheet"; el.href = src; } else { el.async = false; el.src = src; }
      const sum = tag.getAttribute("integrity"); if (sum) el.integrity = sum;
      el.crossOrigin = tag.getAttribute("crossorigin") || "anonymous";
      el.onload = () => { tag.removeAttribute("data-why"); ok(); }; el.onerror = () => { el.remove(); no(new Error(src)); };
      tag.after(el);
    }))).catch((e) => { whyGot = null; throw e; });
    return whyGot;
  }
  function openWhy() {
    /* hosted */
    if (hosted()) keep("sessionStorage", WHY_SEEN);   // (seen in this visit: it does not come by itself any more)
    // (a file that does not come is no error toast: app.js toast keeps those from a visitor without an account)
    /* /hosted */
    whyLoad().then(() => window.whyOpen(), (e) => toast(() => t("view.noServer", { msg: e.message })));
  }
  /* hosted */
  // The window by itself: once per visit (this tab) for a visitor without an account, until "Do not show this again". Never
  // over something else: a sign-in on its way, a link to a sample or any other address with something to say, an open box
  // or project; and only once the page has loaded and has nothing to do.
  const WHY_OFF = "transapp_why_off", WHY_SEEN = "transapp_why_seen";
  const kept = (store, key) => { try { return window[store].getItem(key) === "1"; } catch (e) { return false; } };
  const keep = (store, key) => { try { window[store].setItem(key, "1"); } catch (e) { /* storage blocked: this visit only */ } };
  // (the address now, and the one this page was opened with: a sign-in answer and a payment's return are taken out of it)
  const plainAddress = () => [location.href, performance.getEntriesByType("navigation")[0]?.name].filter(Boolean).map((a) => new URL(a))
    .every((u) => (!u.hash || u.hash === "#manga")
      && [...u.searchParams.keys()].every((k) => /^(lang|preview|soon|ref|utm_[a-z]+|gclid|fbclid)$/.test(k)));
  const whyFree = () => !CLOUD.sess && !CLOUD.msg && plainAddress() && !OV.open && !(typeof MG !== "undefined" && (MG.job || MG.files.length))
    && !document.querySelector(".overlay:not([hidden]), #soon-pop:not([hidden])") && document.visibilityState === "visible";
  window.whyOff = () => keep("localStorage", WHY_OFF);
  window.whyFirst = () => {
    if (!hosted() || CLOUD.f.why_first !== true) return;   // (the Worker's WHY_FIRST)
    if (CLOUD.sess) { window.whyOff(); return; }   // (someone with an account is no new visitor, also once signed out)
    if (kept("localStorage", WHY_OFF) || kept("sessionStorage", WHY_SEEN)) return;
    // (a tab opened in the background: once the visitor turns to it)
    if (document.visibilityState !== "visible") { document.addEventListener("visibilitychange", () => window.whyFirst(), { once: true }); return; }
    if (!whyFree()) return;
    const idle = window.requestIdleCallback ? (f) => requestIdleCallback(f, { timeout: 2500 }) : (f) => setTimeout(f, 400);
    const go = () => idle(() => { if (whyFree()) whyLoad().then(() => window.whyReady()).then(() => {
      if (!whyFree()) return;
      keep("sessionStorage", WHY_SEEN);
      window.whyOpen(true);
    }).catch(() => {}); });
    if (document.readyState === "complete") go(); else addEventListener("load", go, { once: true });
  };
  /* /hosted */
  function open(which, at) {
    if (which === "why") { openWhy(); return; }
    if (which !== "tools") return;
    fill();
    $id("ab-box").scrollTop = 0;   // (the overlay scrolls, not the box inside it)
    ovOpen("ab-box", !!OV.open && OV.open !== "ab-box");
    // from the import box: straight to the programs that save pages. The heading takes the focus: Safari brings a newly
    // focused button (here Close) into sight a moment later, and the box would jump back to its top
    if (at) { $id(at)?.focus({ preventScroll: true }); $id(at)?.scrollIntoView({ block: "start" }); }
  }

  // ---------------------------------------------------------------- wiring
  document.addEventListener("click", (e) => {
    const b = e.target && e.target.closest ? e.target.closest("[data-about]") : null;
    if (!b) return;
    e.preventDefault();
    open(b.getAttribute("data-about"), b.getAttribute("data-about-at"));
  });
  $id("ab-close").onclick = () => ovClose("ab-box");
  $id("ab-box").onclick = (e) => { if (e.target.id === "ab-box") ovClose("ab-box"); };
  // (not "aboutRender": web/cloud.js has a function of that name, for the release window)
  window.barRender = render;
  window.barOpen = open;
  window.barRelang = () => { render(); if (!$id("ab-box").hidden) fill(); window.whyRelang?.(); };
  words();
})();
