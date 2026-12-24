# Willtoon: the sign-in e-mails in all of the page's languages

Supabase Auth sends the sign-in e-mails of the hosted service. Each template below is one template for all of the page's languages: it
branches on the account's `user_metadata.lang` (`{{ .Data.lang }}`), which the page sets to its own language (`en`, `ja`, `ko`,
`de`, `es`, `fr`, `id`, `it`, `pl`, `pt`, `ru`, `uk`, `vi`, `zh-hans`, `zh-hant`):

- with the sign-in request (`POST /auth/v1/otp` with `data: { lang }`): kept when the account is made;
- after every sign-in and every change of the page's language while signed in (`PUT /auth/v1/user` with
  `{ "data": { "lang": … } }`, which merges into `user_metadata`): covers older accounts and accounts made through Google or
  another sign-in service (`web/cloud.js`, `cloudLangSync`).

English is the fallback and stands last, after `{{ else }}`: a missing or unknown `lang` is none of the fourteen others. (`print`
makes a text of any value, so a missing one, or one that is no text, gives English and never an error.)

Size: Supabase states no limit for a template or its subject (Management API, `UpdateAuthConfigBody`: no `maxLength`); its mail
server reads at most 1,000,000 bytes of a template (supabase/auth, `TemplateMaxSize`; both read on 2026-12-23). The longest
here is about 17,000 bytes (the subject 1,400); a reader gets one language of it, about 1,300.

Where to paste them, and the settings that go with them: `deploy/RUNBOOK.md` section 4b.

Rules the texts keep: no images, no tracking, no promotion, no user data (not even the e-mail address); the code is never in
the subject; each text says why the reader got it, that the code and the link work once and expire in **1 hour**, that the
e-mail can be ignored, and that Willtoon never asks for the code. "1 hour" is written by hand (no template variable holds
the expiry): it must match **Email OTP Expiration** (3600 s), or be changed in every language of every template.

**The link** is `{{ .RedirectTo }}#token_hash={{ .TokenHash }}&type=email` (`web/cloud.js` sessLoad): the
page sends the token to the sign-in service (`POST /auth/v1/verify {type: "email", token_hash}`) only in the browser
that asked for the e-mail, and keeps the session only for that address; opened anywhere else it sends nothing, so the
link and the code stay good where the sign-in was asked. Never `{{ .ConfirmationURL }}`, the service's own link: it uses
up the link and the code wherever it is opened (a mail app's own browser, a link scanner), and the page never takes its
session. This template change and the page's code go live together.

## 1. Magic link or OTP (sign-in to an existing account)

**Subject** (one line):
```
{{ $lang := print .Data.lang }}{{ if eq $lang "ja" }}【Willtoon】ログイン用のコード{{ else if eq $lang "ko" }}[Willtoon] 로그인 코드{{ else if eq $lang "de" }}Dein Anmeldecode für Willtoon{{ else if eq $lang "es" }}Tu código de acceso a Willtoon{{ else if eq $lang "fr" }}Votre code de connexion à Willtoon{{ else if eq $lang "id" }}Kode masuk Willtoon Anda{{ else if eq $lang "it" }}Il tuo codice di accesso a Willtoon{{ else if eq $lang "pl" }}Twój kod logowania do Willtoon{{ else if eq $lang "pt" }}Seu código de acesso ao Willtoon{{ else if eq $lang "ru" }}Ваш код для входа в Willtoon{{ else if eq $lang "uk" }}Ваш код для входу у Willtoon{{ else if eq $lang "vi" }}Mã đăng nhập Willtoon của bạn{{ else if eq $lang "zh-hans" }}你的 Willtoon 登录验证码{{ else if eq $lang "zh-hant" }}你的 Willtoon 登入驗證碼{{ else }}Your Willtoon sign-in code{{ end }}
```

**Body:**
```html
{{/* Willtoon sign-in e-mail. Branch on user_metadata.lang (the page's languages); anything else gets English, the last one. */}}
{{ $lang := print .Data.lang }}
{{ if eq $lang "ja" }}
<div lang="ja">
<p>Willtoon のログイン用コードです。</p>
<p style="font-size:28px;font-family:monospace;letter-spacing:4px;margin:16px 0">{{ .Token }}</p>
<p>ログインを始めた Willtoon の画面に入力してください。<br>
ログインを始めたブラウザでは、こちらのリンクも使えます：<a href="{{ .RedirectTo }}#token_hash={{ .TokenHash }}&type=email">Willtoon にログイン</a><br>
リンクが別の場所（メールアプリの中や別の端末）で開いた場合は、コードを入力してください。</p>
<p>コードとリンクは 1 回だけ使えます。有効期限は 1 時間です。</p>
<p>このメールは、このメールアドレスで Willtoon へのログインが求められたため、お送りしています。
お心当たりがない場合は、このメールを破棄してください。コードかリンクがなければ、ログインはできません。<br>
Willtoon が、メール・チャット・電話でこのコードをおたずねすることはありません。</p>
<p style="color:#555;font-size:13px">Willtoon · {{ .SiteURL }}</p>
</div>
{{ else if eq $lang "ko" }}
<div lang="ko">
<p>Willtoon 로그인 코드예요.</p>
<p style="font-size:28px;font-family:monospace;letter-spacing:4px;margin:16px 0">{{ .Token }}</p>
<p>로그인을 시작한 Willtoon 화면에 입력해 주세요.<br>
로그인을 시작한 브라우저에서는 이 링크를 열어도 돼요: <a href="{{ .RedirectTo }}#token_hash={{ .TokenHash }}&type=email">Willtoon에 로그인</a><br>
링크가 다른 곳(메일 앱 안이나 다른 기기)에서 열리면 코드를 입력해 주세요.</p>
<p>코드와 링크는 한 번만 쓸 수 있고, 1시간 뒤에 만료돼요.</p>
<p>이 메일 주소로 Willtoon 로그인 요청이 있어서 보낸 메일이에요.
직접 요청하지 않았다면 이 메일을 무시해 주세요. 코드나 링크가 없으면 로그인할 수 없어요.<br>
Willtoon은 메일, 채팅, 전화로 이 코드를 묻지 않아요.</p>
<p style="color:#555;font-size:13px">Willtoon · {{ .SiteURL }}</p>
</div>
{{ else if eq $lang "de" }}
<div lang="de">
<p>Dein Anmeldecode für Willtoon:</p>
<p style="font-size:28px;font-family:monospace;letter-spacing:4px;margin:16px 0">{{ .Token }}</p>
<p>Gib ihn in dem Willtoon-Fenster ein, in dem du die Anmeldung gestartet hast.<br>
Oder öffne diesen Link in dem Browser, in dem du ihn angefordert hast: <a href="{{ .RedirectTo }}#token_hash={{ .TokenHash }}&type=email">bei Willtoon anmelden</a><br>
Falls sich der Link woanders öffnet (in deiner Mail-App oder auf einem anderen Gerät), gib stattdessen den Code ein.</p>
<p>Der Code und der Link funktionieren nur einmal und laufen nach 1 Stunde ab.</p>
<p>Du bekommst diese E-Mail, weil mit dieser Adresse eine Anmeldung bei Willtoon angefordert wurde.
Wenn du das nicht warst, ignoriere sie einfach: Ohne den Code oder den Link kann sich niemand anmelden.<br>
Willtoon fragt dich nie per E-Mail, Chat oder Telefon nach diesem Code.</p>
<p style="color:#555;font-size:13px">Willtoon · {{ .SiteURL }}</p>
</div>
{{ else if eq $lang "es" }}
<div lang="es">
<p>Tu código de acceso a Willtoon:</p>
<p style="font-size:28px;font-family:monospace;letter-spacing:4px;margin:16px 0">{{ .Token }}</p>
<p>Escríbelo en la ventana de Willtoon donde empezaste a iniciar sesión.<br>
O abre este enlace en el navegador donde lo pediste: <a href="{{ .RedirectTo }}#token_hash={{ .TokenHash }}&type=email">iniciar sesión en Willtoon</a><br>
Si el enlace se abre en otro sitio (en tu aplicación de correo o en otro dispositivo), escribe el código.</p>
<p>El código y el enlace funcionan una sola vez y caducan en 1 hora.</p>
<p>Recibes este correo porque alguien pidió iniciar sesión en Willtoon con esta dirección.
Si no fuiste tú, ignóralo: nadie puede iniciar sesión sin el código o el enlace.<br>
Willtoon nunca te pide este código por correo, chat o teléfono.</p>
<p style="color:#555;font-size:13px">Willtoon · {{ .SiteURL }}</p>
</div>
{{ else if eq $lang "fr" }}
<div lang="fr">
<p>Votre code de connexion à Willtoon :</p>
<p style="font-size:28px;font-family:monospace;letter-spacing:4px;margin:16px 0">{{ .Token }}</p>
<p>Saisissez-le dans la fenêtre de Willtoon où vous avez demandé à vous connecter.<br>
Ou ouvrez ce lien dans le navigateur où vous l'avez demandé : <a href="{{ .RedirectTo }}#token_hash={{ .TokenHash }}&type=email">se connecter à Willtoon</a><br>
Si le lien s'ouvre ailleurs (dans votre application de messagerie ou sur un autre appareil), saisissez plutôt le code.</p>
<p>Le code et le lien ne fonctionnent qu'une fois et expirent au bout de 1 heure.</p>
<p>Vous recevez cet e-mail parce que quelqu'un a demandé à se connecter à Willtoon avec cette adresse.
Si ce n'était pas vous, ignorez-le : personne ne peut se connecter sans le code ou le lien.<br>
Willtoon ne vous demande jamais ce code par e-mail, par chat ou par téléphone.</p>
<p style="color:#555;font-size:13px">Willtoon · {{ .SiteURL }}</p>
</div>
{{ else if eq $lang "id" }}
<div lang="id">
<p>Kode masuk Willtoon Anda:</p>
<p style="font-size:28px;font-family:monospace;letter-spacing:4px;margin:16px 0">{{ .Token }}</p>
<p>Ketik kode ini di jendela Willtoon tempat Anda memulai proses masuk.<br>
Atau buka tautan ini di peramban tempat Anda memintanya: <a href="{{ .RedirectTo }}#token_hash={{ .TokenHash }}&type=email">masuk ke Willtoon</a><br>
Jika tautan terbuka di tempat lain (di aplikasi surel atau di perangkat lain), ketik saja kodenya.</p>
<p>Kode dan tautan ini hanya bisa dipakai sekali dan kedaluwarsa dalam 1 jam.</p>
<p>Anda menerima surel ini karena ada yang meminta masuk ke Willtoon dengan alamat ini.
Jika itu bukan Anda, abaikan saja: tidak ada yang bisa masuk tanpa kode atau tautan ini.<br>
Willtoon tidak pernah menanyakan kode ini lewat surel, obrolan, atau telepon.</p>
<p style="color:#555;font-size:13px">Willtoon · {{ .SiteURL }}</p>
</div>
{{ else if eq $lang "it" }}
<div lang="it">
<p>Il tuo codice di accesso a Willtoon:</p>
<p style="font-size:28px;font-family:monospace;letter-spacing:4px;margin:16px 0">{{ .Token }}</p>
<p>Inseriscilo nella finestra di Willtoon in cui hai chiesto di accedere.<br>
Oppure apri questo link nel browser in cui l'hai richiesto: <a href="{{ .RedirectTo }}#token_hash={{ .TokenHash }}&type=email">accedi a Willtoon</a><br>
Se il link si apre altrove (nell'app di posta o su un altro dispositivo), inserisci invece il codice.</p>
<p>Il codice e il link funzionano una sola volta e scadono dopo 1 ora.</p>
<p>Ricevi questa email perché qualcuno ha chiesto di accedere a Willtoon con questo indirizzo.
Se non sei stato tu, ignorala: nessuno può accedere senza il codice o il link.<br>
Willtoon non ti chiede mai questo codice via email, chat o telefono.</p>
<p style="color:#555;font-size:13px">Willtoon · {{ .SiteURL }}</p>
</div>
{{ else if eq $lang "pl" }}
<div lang="pl">
<p>Twój kod logowania do Willtoon:</p>
<p style="font-size:28px;font-family:monospace;letter-spacing:4px;margin:16px 0">{{ .Token }}</p>
<p>Wpisz go w oknie Willtoon, w którym rozpoczęto logowanie.<br>
Możesz też otworzyć ten odnośnik w przeglądarce, w której rozpoczęto logowanie: <a href="{{ .RedirectTo }}#token_hash={{ .TokenHash }}&type=email">zaloguj się do Willtoon</a><br>
Jeśli odnośnik otworzy się gdzie indziej (w aplikacji pocztowej lub na innym urządzeniu), wpisz kod.</p>
<p>Kod i odnośnik działają tylko raz i wygasają po 1 godzinie.</p>
<p>Ten e-mail przyszedł, ponieważ ktoś poprosił o zalogowanie do Willtoon z użyciem tego adresu.
Jeśli to nie ty, zignoruj go: bez kodu lub odnośnika nikt się nie zaloguje.<br>
Willtoon nigdy nie prosi o ten kod w e-mailu, na czacie ani przez telefon.</p>
<p style="color:#555;font-size:13px">Willtoon · {{ .SiteURL }}</p>
</div>
{{ else if eq $lang "pt" }}
<div lang="pt">
<p>Seu código de acesso ao Willtoon:</p>
<p style="font-size:28px;font-family:monospace;letter-spacing:4px;margin:16px 0">{{ .Token }}</p>
<p>Digite-o na janela do Willtoon em que você pediu para entrar.<br>
Ou abra este link no navegador em que você o pediu: <a href="{{ .RedirectTo }}#token_hash={{ .TokenHash }}&type=email">entrar no Willtoon</a><br>
Se o link abrir em outro lugar (no aplicativo de e-mail ou em outro dispositivo), digite o código.</p>
<p>O código e o link funcionam uma única vez e expiram em 1 hora.</p>
<p>Você recebeu este e-mail porque alguém pediu para entrar no Willtoon com este endereço.
Se não foi você, ignore-o: ninguém consegue entrar sem o código ou o link.<br>
O Willtoon nunca pede este código por e-mail, chat ou telefone.</p>
<p style="color:#555;font-size:13px">Willtoon · {{ .SiteURL }}</p>
</div>
{{ else if eq $lang "ru" }}
<div lang="ru">
<p>Ваш код для входа в Willtoon:</p>
<p style="font-size:28px;font-family:monospace;letter-spacing:4px;margin:16px 0">{{ .Token }}</p>
<p>Введите его в окне Willtoon, где вы начали вход.<br>
Или откройте эту ссылку в браузере, где вы начали вход: <a href="{{ .RedirectTo }}#token_hash={{ .TokenHash }}&type=email">войти в Willtoon</a><br>
Если ссылка откроется в другом месте (в почтовом приложении или на другом устройстве), введите код.</p>
<p>Код и ссылка действуют один раз и устаревают через 1 час.</p>
<p>Вы получили это письмо, потому что кто-то запросил вход в Willtoon с этим адресом.
Если это были не вы, не обращайте на него внимания: без кода или ссылки никто не войдёт.<br>
Willtoon никогда не спрашивает этот код в письмах, чатах или по телефону.</p>
<p style="color:#555;font-size:13px">Willtoon · {{ .SiteURL }}</p>
</div>
{{ else if eq $lang "uk" }}
<div lang="uk">
<p>Ваш код для входу у Willtoon:</p>
<p style="font-size:28px;font-family:monospace;letter-spacing:4px;margin:16px 0">{{ .Token }}</p>
<p>Введіть його у вікні Willtoon, де ви почали вхід.<br>
Або відкрийте це посилання в браузері, де ви почали вхід: <a href="{{ .RedirectTo }}#token_hash={{ .TokenHash }}&type=email">увійти у Willtoon</a><br>
Якщо посилання відкриється деінде (у поштовому застосунку чи на іншому пристрої), введіть код.</p>
<p>Код і посилання діють один раз і стають недійсними через 1 годину.</p>
<p>Ви отримали цей лист, бо хтось запросив вхід у Willtoon із цією адресою.
Якщо це були не ви, не зважайте на нього: без коду чи посилання ніхто не ввійде.<br>
Willtoon ніколи не запитує цей код у листах, чатах чи телефоном.</p>
<p style="color:#555;font-size:13px">Willtoon · {{ .SiteURL }}</p>
</div>
{{ else if eq $lang "vi" }}
<div lang="vi">
<p>Mã đăng nhập Willtoon của bạn:</p>
<p style="font-size:28px;font-family:monospace;letter-spacing:4px;margin:16px 0">{{ .Token }}</p>
<p>Hãy nhập mã này vào cửa sổ Willtoon nơi bạn đã yêu cầu đăng nhập.<br>
Hoặc mở liên kết này trong trình duyệt nơi bạn đã yêu cầu nó: <a href="{{ .RedirectTo }}#token_hash={{ .TokenHash }}&type=email">đăng nhập vào Willtoon</a><br>
Nếu liên kết mở ở nơi khác (trong ứng dụng email hoặc trên thiết bị khác), hãy nhập mã.</p>
<p>Mã và liên kết chỉ dùng được một lần và hết hạn sau 1 giờ.</p>
<p>Bạn nhận được email này vì có người đã yêu cầu đăng nhập vào Willtoon bằng địa chỉ này.
Nếu không phải bạn, hãy bỏ qua email này: không ai đăng nhập được nếu không có mã hoặc liên kết.<br>
Willtoon không bao giờ hỏi mã này qua email, trò chuyện hay điện thoại.</p>
<p style="color:#555;font-size:13px">Willtoon · {{ .SiteURL }}</p>
</div>
{{ else if eq $lang "zh-hans" }}
<div lang="zh-hans">
<p>你的 Willtoon 登录验证码：</p>
<p style="font-size:28px;font-family:monospace;letter-spacing:4px;margin:16px 0">{{ .Token }}</p>
<p>请在你发起登录的 Willtoon 窗口中输入。<br>
也可以在你发起登录的浏览器里打开这个链接：<a href="{{ .RedirectTo }}#token_hash={{ .TokenHash }}&type=email">登录 Willtoon</a><br>
如果链接在别处打开（邮件应用内或其他设备上），请改为输入验证码。</p>
<p>验证码和链接只能使用一次，1 小时后失效。</p>
<p>你收到这封邮件，是因为有人请求用此邮箱地址登录 Willtoon。如果不是你本人操作，请忽略这封邮件：没有验证码或链接，任何人都无法登录。<br>
Willtoon 绝不会通过邮件、聊天或电话向你索要验证码。</p>
<p style="color:#555;font-size:13px">Willtoon · {{ .SiteURL }}</p>
</div>
{{ else if eq $lang "zh-hant" }}
<div lang="zh-hant">
<p>你的 Willtoon 登入驗證碼：</p>
<p style="font-size:28px;font-family:monospace;letter-spacing:4px;margin:16px 0">{{ .Token }}</p>
<p>請在你開始登入的 Willtoon 視窗中輸入。<br>
也可以在你開始登入的瀏覽器裡開啟這個連結：<a href="{{ .RedirectTo }}#token_hash={{ .TokenHash }}&type=email">登入 Willtoon</a><br>
如果連結在別處開啟（郵件應用程式內或其他裝置上），請改為輸入驗證碼。</p>
<p>驗證碼和連結只能使用一次，1 小時後失效。</p>
<p>你收到這封郵件，是因為有人要求以此電子郵件地址登入 Willtoon。如果不是你本人操作，請忽略這封郵件：沒有驗證碼或連結，任何人都無法登入。<br>
Willtoon 絕不會透過電子郵件、聊天或電話向你索取驗證碼。</p>
<p style="color:#555;font-size:13px">Willtoon · {{ .SiteURL }}</p>
</div>
{{ else }}
<div lang="en">
<p>Your sign-in code for Willtoon:</p>
<p style="font-size:28px;font-family:monospace;letter-spacing:4px;margin:16px 0">{{ .Token }}</p>
<p>Type it in the Willtoon window where you asked to sign in.<br>
Or open this link in the browser where you asked for it: <a href="{{ .RedirectTo }}#token_hash={{ .TokenHash }}&type=email">sign in to Willtoon</a><br>
If the link opens somewhere else (in your mail app, or on another device), type the code instead.</p>
<p>The code and the link work once and expire in 1 hour.</p>
<p>You got this e-mail because someone asked to sign in to Willtoon with this address.
If it wasn't you, ignore it: no one can sign in without the code or the link.<br>
Willtoon never asks for this code by e-mail, chat or phone.</p>
<p style="color:#555;font-size:13px">Willtoon · {{ .SiteURL }}</p>
</div>
{{ end }}
```

## 2. Confirm sign up (the first sign-in with an address, while "Confirm email" is on)

**Subject:** the same line as in section 1.

**Body:** section 1 with one more sentence after the expiry line, and a different "not you" sentence:
```html
{{/* Willtoon first sign-in e-mail. Branch on user_metadata.lang (the page's languages); anything else gets English, the last one. */}}
{{ $lang := print .Data.lang }}
{{ if eq $lang "ja" }}
<div lang="ja">
<p>Willtoon のログイン用コードです。</p>
<p style="font-size:28px;font-family:monospace;letter-spacing:4px;margin:16px 0">{{ .Token }}</p>
<p>ログインを始めた Willtoon の画面に入力してください。<br>
ログインを始めたブラウザでは、こちらのリンクも使えます：<a href="{{ .RedirectTo }}#token_hash={{ .TokenHash }}&type=email">Willtoon にログイン</a><br>
リンクが別の場所（メールアプリの中や別の端末）で開いた場合は、コードを入力してください。</p>
<p>コードとリンクは 1 回だけ使えます。有効期限は 1 時間です。<br>
このメールアドレスでの初めてのログインのため、Willtoon のアカウントもあわせて作成されます。</p>
<p>このメールは、このメールアドレスで Willtoon へのログインが求められたため、お送りしています。
お心当たりがない場合は、このメールを破棄してください。コードかリンクが使われなければ、アカウントは有効になりません。<br>
Willtoon が、メール・チャット・電話でこのコードをおたずねすることはありません。</p>
<p style="color:#555;font-size:13px">Willtoon · {{ .SiteURL }}</p>
</div>
{{ else if eq $lang "ko" }}
<div lang="ko">
<p>Willtoon 로그인 코드예요.</p>
<p style="font-size:28px;font-family:monospace;letter-spacing:4px;margin:16px 0">{{ .Token }}</p>
<p>로그인을 시작한 Willtoon 화면에 입력해 주세요.<br>
로그인을 시작한 브라우저에서는 이 링크를 열어도 돼요: <a href="{{ .RedirectTo }}#token_hash={{ .TokenHash }}&type=email">Willtoon에 로그인</a><br>
링크가 다른 곳(메일 앱 안이나 다른 기기)에서 열리면 코드를 입력해 주세요.</p>
<p>코드와 링크는 한 번만 쓸 수 있고, 1시간 뒤에 만료돼요.<br>
이 메일 주소로 처음 로그인하는 거라서 Willtoon 계정도 함께 만들어져요.</p>
<p>이 메일 주소로 Willtoon 로그인 요청이 있어서 보낸 메일이에요.
직접 요청하지 않았다면 이 메일을 무시해 주세요. 코드나 링크를 쓰지 않으면 계정은 활성화되지 않아요.<br>
Willtoon은 메일, 채팅, 전화로 이 코드를 묻지 않아요.</p>
<p style="color:#555;font-size:13px">Willtoon · {{ .SiteURL }}</p>
</div>
{{ else if eq $lang "de" }}
<div lang="de">
<p>Dein Anmeldecode für Willtoon:</p>
<p style="font-size:28px;font-family:monospace;letter-spacing:4px;margin:16px 0">{{ .Token }}</p>
<p>Gib ihn in dem Willtoon-Fenster ein, in dem du die Anmeldung gestartet hast.<br>
Oder öffne diesen Link in dem Browser, in dem du ihn angefordert hast: <a href="{{ .RedirectTo }}#token_hash={{ .TokenHash }}&type=email">bei Willtoon anmelden</a><br>
Falls sich der Link woanders öffnet (in deiner Mail-App oder auf einem anderen Gerät), gib stattdessen den Code ein.</p>
<p>Der Code und der Link funktionieren nur einmal und laufen nach 1 Stunde ab.<br>
Das ist die erste Anmeldung mit dieser Adresse. Damit wird auch dein Willtoon-Konto angelegt.</p>
<p>Du bekommst diese E-Mail, weil mit dieser Adresse eine Anmeldung bei Willtoon angefordert wurde.
Wenn du das nicht warst, ignoriere sie einfach: Ohne den Code oder den Link wird das Konto nie aktiviert.<br>
Willtoon fragt dich nie per E-Mail, Chat oder Telefon nach diesem Code.</p>
<p style="color:#555;font-size:13px">Willtoon · {{ .SiteURL }}</p>
</div>
{{ else if eq $lang "es" }}
<div lang="es">
<p>Tu código de acceso a Willtoon:</p>
<p style="font-size:28px;font-family:monospace;letter-spacing:4px;margin:16px 0">{{ .Token }}</p>
<p>Escríbelo en la ventana de Willtoon donde empezaste a iniciar sesión.<br>
O abre este enlace en el navegador donde lo pediste: <a href="{{ .RedirectTo }}#token_hash={{ .TokenHash }}&type=email">iniciar sesión en Willtoon</a><br>
Si el enlace se abre en otro sitio (en tu aplicación de correo o en otro dispositivo), escribe el código.</p>
<p>El código y el enlace funcionan una sola vez y caducan en 1 hora.<br>
Es la primera vez que se inicia sesión con esta dirección, así que también se crea tu cuenta de Willtoon.</p>
<p>Recibes este correo porque alguien pidió iniciar sesión en Willtoon con esta dirección.
Si no fuiste tú, ignóralo: sin el código o el enlace, la cuenta nunca se activa.<br>
Willtoon nunca te pide este código por correo, chat o teléfono.</p>
<p style="color:#555;font-size:13px">Willtoon · {{ .SiteURL }}</p>
</div>
{{ else if eq $lang "fr" }}
<div lang="fr">
<p>Votre code de connexion à Willtoon :</p>
<p style="font-size:28px;font-family:monospace;letter-spacing:4px;margin:16px 0">{{ .Token }}</p>
<p>Saisissez-le dans la fenêtre de Willtoon où vous avez demandé à vous connecter.<br>
Ou ouvrez ce lien dans le navigateur où vous l'avez demandé : <a href="{{ .RedirectTo }}#token_hash={{ .TokenHash }}&type=email">se connecter à Willtoon</a><br>
Si le lien s'ouvre ailleurs (dans votre application de messagerie ou sur un autre appareil), saisissez plutôt le code.</p>
<p>Le code et le lien ne fonctionnent qu'une fois et expirent au bout de 1 heure.<br>
C'est la première connexion avec cette adresse : elle crée aussi votre compte Willtoon.</p>
<p>Vous recevez cet e-mail parce que quelqu'un a demandé à se connecter à Willtoon avec cette adresse.
Si ce n'était pas vous, ignorez-le : sans le code ou le lien, le compte n'est jamais activé.<br>
Willtoon ne vous demande jamais ce code par e-mail, par chat ou par téléphone.</p>
<p style="color:#555;font-size:13px">Willtoon · {{ .SiteURL }}</p>
</div>
{{ else if eq $lang "id" }}
<div lang="id">
<p>Kode masuk Willtoon Anda:</p>
<p style="font-size:28px;font-family:monospace;letter-spacing:4px;margin:16px 0">{{ .Token }}</p>
<p>Ketik kode ini di jendela Willtoon tempat Anda memulai proses masuk.<br>
Atau buka tautan ini di peramban tempat Anda memintanya: <a href="{{ .RedirectTo }}#token_hash={{ .TokenHash }}&type=email">masuk ke Willtoon</a><br>
Jika tautan terbuka di tempat lain (di aplikasi surel atau di perangkat lain), ketik saja kodenya.</p>
<p>Kode dan tautan ini hanya bisa dipakai sekali dan kedaluwarsa dalam 1 jam.<br>
Ini pertama kalinya alamat ini dipakai untuk masuk, jadi akun Willtoon Anda juga dibuat.</p>
<p>Anda menerima surel ini karena ada yang meminta masuk ke Willtoon dengan alamat ini.
Jika itu bukan Anda, abaikan saja: tanpa kode atau tautan ini, akun tidak akan pernah aktif.<br>
Willtoon tidak pernah menanyakan kode ini lewat surel, obrolan, atau telepon.</p>
<p style="color:#555;font-size:13px">Willtoon · {{ .SiteURL }}</p>
</div>
{{ else if eq $lang "it" }}
<div lang="it">
<p>Il tuo codice di accesso a Willtoon:</p>
<p style="font-size:28px;font-family:monospace;letter-spacing:4px;margin:16px 0">{{ .Token }}</p>
<p>Inseriscilo nella finestra di Willtoon in cui hai chiesto di accedere.<br>
Oppure apri questo link nel browser in cui l'hai richiesto: <a href="{{ .RedirectTo }}#token_hash={{ .TokenHash }}&type=email">accedi a Willtoon</a><br>
Se il link si apre altrove (nell'app di posta o su un altro dispositivo), inserisci invece il codice.</p>
<p>Il codice e il link funzionano una sola volta e scadono dopo 1 ora.<br>
È il primo accesso con questo indirizzo, quindi viene creato anche il tuo account Willtoon.</p>
<p>Ricevi questa email perché qualcuno ha chiesto di accedere a Willtoon con questo indirizzo.
Se non sei stato tu, ignorala: senza il codice o il link l'account non viene mai attivato.<br>
Willtoon non ti chiede mai questo codice via email, chat o telefono.</p>
<p style="color:#555;font-size:13px">Willtoon · {{ .SiteURL }}</p>
</div>
{{ else if eq $lang "pl" }}
<div lang="pl">
<p>Twój kod logowania do Willtoon:</p>
<p style="font-size:28px;font-family:monospace;letter-spacing:4px;margin:16px 0">{{ .Token }}</p>
<p>Wpisz go w oknie Willtoon, w którym rozpoczęto logowanie.<br>
Możesz też otworzyć ten odnośnik w przeglądarce, w której rozpoczęto logowanie: <a href="{{ .RedirectTo }}#token_hash={{ .TokenHash }}&type=email">zaloguj się do Willtoon</a><br>
Jeśli odnośnik otworzy się gdzie indziej (w aplikacji pocztowej lub na innym urządzeniu), wpisz kod.</p>
<p>Kod i odnośnik działają tylko raz i wygasają po 1 godzinie.<br>
To pierwsze logowanie z użyciem tego adresu, więc powstaje też twoje konto Willtoon.</p>
<p>Ten e-mail przyszedł, ponieważ ktoś poprosił o zalogowanie do Willtoon z użyciem tego adresu.
Jeśli to nie ty, zignoruj go: bez kodu lub odnośnika konto nigdy nie zostanie aktywowane.<br>
Willtoon nigdy nie prosi o ten kod w e-mailu, na czacie ani przez telefon.</p>
<p style="color:#555;font-size:13px">Willtoon · {{ .SiteURL }}</p>
</div>
{{ else if eq $lang "pt" }}
<div lang="pt">
<p>Seu código de acesso ao Willtoon:</p>
<p style="font-size:28px;font-family:monospace;letter-spacing:4px;margin:16px 0">{{ .Token }}</p>
<p>Digite-o na janela do Willtoon em que você pediu para entrar.<br>
Ou abra este link no navegador em que você o pediu: <a href="{{ .RedirectTo }}#token_hash={{ .TokenHash }}&type=email">entrar no Willtoon</a><br>
Se o link abrir em outro lugar (no aplicativo de e-mail ou em outro dispositivo), digite o código.</p>
<p>O código e o link funcionam uma única vez e expiram em 1 hora.<br>
Este é o primeiro acesso com este endereço, então sua conta do Willtoon também é criada.</p>
<p>Você recebeu este e-mail porque alguém pediu para entrar no Willtoon com este endereço.
Se não foi você, ignore-o: sem o código ou o link, a conta nunca é ativada.<br>
O Willtoon nunca pede este código por e-mail, chat ou telefone.</p>
<p style="color:#555;font-size:13px">Willtoon · {{ .SiteURL }}</p>
</div>
{{ else if eq $lang "ru" }}
<div lang="ru">
<p>Ваш код для входа в Willtoon:</p>
<p style="font-size:28px;font-family:monospace;letter-spacing:4px;margin:16px 0">{{ .Token }}</p>
<p>Введите его в окне Willtoon, где вы начали вход.<br>
Или откройте эту ссылку в браузере, где вы начали вход: <a href="{{ .RedirectTo }}#token_hash={{ .TokenHash }}&type=email">войти в Willtoon</a><br>
Если ссылка откроется в другом месте (в почтовом приложении или на другом устройстве), введите код.</p>
<p>Код и ссылка действуют один раз и устаревают через 1 час.<br>
Это первый вход с этим адресом, поэтому заодно создаётся ваш аккаунт Willtoon.</p>
<p>Вы получили это письмо, потому что кто-то запросил вход в Willtoon с этим адресом.
Если это были не вы, не обращайте на него внимания: без кода или ссылки аккаунт не будет активирован.<br>
Willtoon никогда не спрашивает этот код в письмах, чатах или по телефону.</p>
<p style="color:#555;font-size:13px">Willtoon · {{ .SiteURL }}</p>
</div>
{{ else if eq $lang "uk" }}
<div lang="uk">
<p>Ваш код для входу у Willtoon:</p>
<p style="font-size:28px;font-family:monospace;letter-spacing:4px;margin:16px 0">{{ .Token }}</p>
<p>Введіть його у вікні Willtoon, де ви почали вхід.<br>
Або відкрийте це посилання в браузері, де ви почали вхід: <a href="{{ .RedirectTo }}#token_hash={{ .TokenHash }}&type=email">увійти у Willtoon</a><br>
Якщо посилання відкриється деінде (у поштовому застосунку чи на іншому пристрої), введіть код.</p>
<p>Код і посилання діють один раз і стають недійсними через 1 годину.<br>
Це перший вхід із цією адресою, тому заразом створюється ваш акаунт Willtoon.</p>
<p>Ви отримали цей лист, бо хтось запросив вхід у Willtoon із цією адресою.
Якщо це були не ви, не зважайте на нього: без коду чи посилання акаунт не буде активовано.<br>
Willtoon ніколи не запитує цей код у листах, чатах чи телефоном.</p>
<p style="color:#555;font-size:13px">Willtoon · {{ .SiteURL }}</p>
</div>
{{ else if eq $lang "vi" }}
<div lang="vi">
<p>Mã đăng nhập Willtoon của bạn:</p>
<p style="font-size:28px;font-family:monospace;letter-spacing:4px;margin:16px 0">{{ .Token }}</p>
<p>Hãy nhập mã này vào cửa sổ Willtoon nơi bạn đã yêu cầu đăng nhập.<br>
Hoặc mở liên kết này trong trình duyệt nơi bạn đã yêu cầu nó: <a href="{{ .RedirectTo }}#token_hash={{ .TokenHash }}&type=email">đăng nhập vào Willtoon</a><br>
Nếu liên kết mở ở nơi khác (trong ứng dụng email hoặc trên thiết bị khác), hãy nhập mã.</p>
<p>Mã và liên kết chỉ dùng được một lần và hết hạn sau 1 giờ.<br>
Đây là lần đầu đăng nhập bằng địa chỉ này, nên tài khoản Willtoon của bạn cũng được tạo.</p>
<p>Bạn nhận được email này vì có người đã yêu cầu đăng nhập vào Willtoon bằng địa chỉ này.
Nếu không phải bạn, hãy bỏ qua email này: nếu không có mã hoặc liên kết, tài khoản sẽ không bao giờ được kích hoạt.<br>
Willtoon không bao giờ hỏi mã này qua email, trò chuyện hay điện thoại.</p>
<p style="color:#555;font-size:13px">Willtoon · {{ .SiteURL }}</p>
</div>
{{ else if eq $lang "zh-hans" }}
<div lang="zh-hans">
<p>你的 Willtoon 登录验证码：</p>
<p style="font-size:28px;font-family:monospace;letter-spacing:4px;margin:16px 0">{{ .Token }}</p>
<p>请在你发起登录的 Willtoon 窗口中输入。<br>
也可以在你发起登录的浏览器里打开这个链接：<a href="{{ .RedirectTo }}#token_hash={{ .TokenHash }}&type=email">登录 Willtoon</a><br>
如果链接在别处打开（邮件应用内或其他设备上），请改为输入验证码。</p>
<p>验证码和链接只能使用一次，1 小时后失效。<br>
这是首次使用此邮箱地址登录，因此也会同时创建你的 Willtoon 账户。</p>
<p>你收到这封邮件，是因为有人请求用此邮箱地址登录 Willtoon。如果不是你本人操作，请忽略这封邮件：不使用验证码或链接，账户就不会激活。<br>
Willtoon 绝不会通过邮件、聊天或电话向你索要验证码。</p>
<p style="color:#555;font-size:13px">Willtoon · {{ .SiteURL }}</p>
</div>
{{ else if eq $lang "zh-hant" }}
<div lang="zh-hant">
<p>你的 Willtoon 登入驗證碼：</p>
<p style="font-size:28px;font-family:monospace;letter-spacing:4px;margin:16px 0">{{ .Token }}</p>
<p>請在你開始登入的 Willtoon 視窗中輸入。<br>
也可以在你開始登入的瀏覽器裡開啟這個連結：<a href="{{ .RedirectTo }}#token_hash={{ .TokenHash }}&type=email">登入 Willtoon</a><br>
如果連結在別處開啟（郵件應用程式內或其他裝置上），請改為輸入驗證碼。</p>
<p>驗證碼和連結只能使用一次，1 小時後失效。<br>
這是第一次使用此電子郵件地址登入，因此也會同時建立你的 Willtoon 帳號。</p>
<p>你收到這封郵件，是因為有人要求以此電子郵件地址登入 Willtoon。如果不是你本人操作，請忽略這封郵件：不使用驗證碼或連結，帳號就不會啟用。<br>
Willtoon 絕不會透過電子郵件、聊天或電話向你索取驗證碼。</p>
<p style="color:#555;font-size:13px">Willtoon · {{ .SiteURL }}</p>
</div>
{{ else }}
<div lang="en">
<p>Your sign-in code for Willtoon:</p>
<p style="font-size:28px;font-family:monospace;letter-spacing:4px;margin:16px 0">{{ .Token }}</p>
<p>Type it in the Willtoon window where you asked to sign in.<br>
Or open this link in the browser where you asked for it: <a href="{{ .RedirectTo }}#token_hash={{ .TokenHash }}&type=email">sign in to Willtoon</a><br>
If the link opens somewhere else (in your mail app, or on another device), type the code instead.</p>
<p>The code and the link work once and expire in 1 hour.<br>
This is the first sign-in with this address, so it also starts your Willtoon account.</p>
<p>You got this e-mail because someone asked to sign in to Willtoon with this address.
If it wasn't you, ignore it: without the code or the link the account is never activated.<br>
Willtoon never asks for this code by e-mail, chat or phone.</p>
<p style="color:#555;font-size:13px">Willtoon · {{ .SiteURL }}</p>
</div>
{{ end }}
```

## 3. Sign-in method linked (a security notification; only if it is turned on)

Sent when Google or another sign-in service is added to an e-mail account. Replace `YOUR-SUPPORT-ADDRESS` (15 times)
with the address that reads such replies before turning it on.

**Subject:**
```
{{ $lang := print .Data.lang }}{{ if eq $lang "ja" }}【Willtoon】ログイン方法が追加されました{{ else if eq $lang "ko" }}[Willtoon] 로그인 방법이 추가됐어요{{ else if eq $lang "de" }}Deinem Willtoon-Konto wurde eine Anmeldemethode hinzugefügt{{ else if eq $lang "es" }}Se añadió un método de inicio de sesión a tu cuenta de Willtoon{{ else if eq $lang "fr" }}Une méthode de connexion a été ajoutée à votre compte Willtoon{{ else if eq $lang "id" }}Cara masuk baru ditambahkan ke akun Willtoon Anda{{ else if eq $lang "it" }}Un metodo di accesso è stato aggiunto al tuo account Willtoon{{ else if eq $lang "pl" }}Do twojego konta Willtoon dodano sposób logowania{{ else if eq $lang "pt" }}Uma forma de entrar foi adicionada à sua conta do Willtoon{{ else if eq $lang "ru" }}В ваш аккаунт Willtoon добавлен способ входа{{ else if eq $lang "uk" }}До вашого акаунта Willtoon додано спосіб входу{{ else if eq $lang "vi" }}Một cách đăng nhập đã được thêm vào tài khoản Willtoon của bạn{{ else if eq $lang "zh-hans" }}你的 Willtoon 账户新增了一种登录方式{{ else if eq $lang "zh-hant" }}你的 Willtoon 帳號新增了一種登入方式{{ else }}A sign-in method was added to your Willtoon account{{ end }}
```

**Body** (`{{ .Provider }}` is the sign-in service's id; the line before the branch turns it into its name):
```html
{{/* Willtoon notification: a sign-in method was linked. Branch on user_metadata.lang (the page's languages); anything else gets English, the last one. */}}
{{ $p := .Provider }}{{ if eq .Provider "google" }}{{ $p = "Google" }}{{ else if eq .Provider "kakao" }}{{ $p = "Kakao" }}{{ end }}
{{ $lang := print .Data.lang }}
{{ if eq $lang "ja" }}
<div lang="ja">
<p>Willtoon のアカウントに、{{ $p }} でログインできるようになりました。</p>
<p>お心当たりがない場合は、YOUR-SUPPORT-ADDRESS までご連絡ください。</p>
<p style="color:#555;font-size:13px">Willtoon · {{ .SiteURL }}</p>
</div>
{{ else if eq $lang "ko" }}
<div lang="ko">
<p>이제 {{ $p }} 계정으로 Willtoon에 로그인할 수 있어요.</p>
<p>직접 추가하지 않았다면 YOUR-SUPPORT-ADDRESS로 알려 주세요.</p>
<p style="color:#555;font-size:13px">Willtoon · {{ .SiteURL }}</p>
</div>
{{ else if eq $lang "de" }}
<div lang="de">
<p>Du kannst dich jetzt auch mit {{ $p }} bei deinem Willtoon-Konto anmelden.</p>
<p>Wenn du das nicht warst, schreib an YOUR-SUPPORT-ADDRESS.</p>
<p style="color:#555;font-size:13px">Willtoon · {{ .SiteURL }}</p>
</div>
{{ else if eq $lang "es" }}
<div lang="es">
<p>Ahora también puedes iniciar sesión en tu cuenta de Willtoon con {{ $p }}.</p>
<p>Si no fuiste tú, escribe a YOUR-SUPPORT-ADDRESS.</p>
<p style="color:#555;font-size:13px">Willtoon · {{ .SiteURL }}</p>
</div>
{{ else if eq $lang "fr" }}
<div lang="fr">
<p>Vous pouvez maintenant aussi vous connecter à votre compte Willtoon avec {{ $p }}.</p>
<p>Si ce n'était pas vous, écrivez à YOUR-SUPPORT-ADDRESS.</p>
<p style="color:#555;font-size:13px">Willtoon · {{ .SiteURL }}</p>
</div>
{{ else if eq $lang "id" }}
<div lang="id">
<p>Sekarang Anda juga bisa masuk ke akun Willtoon Anda dengan {{ $p }}.</p>
<p>Jika itu bukan Anda, tulis ke YOUR-SUPPORT-ADDRESS.</p>
<p style="color:#555;font-size:13px">Willtoon · {{ .SiteURL }}</p>
</div>
{{ else if eq $lang "it" }}
<div lang="it">
<p>Ora puoi accedere al tuo account Willtoon anche con {{ $p }}.</p>
<p>Se non sei stato tu, scrivi a YOUR-SUPPORT-ADDRESS.</p>
<p style="color:#555;font-size:13px">Willtoon · {{ .SiteURL }}</p>
</div>
{{ else if eq $lang "pl" }}
<div lang="pl">
<p>Do swojego konta Willtoon możesz się teraz logować także przez {{ $p }}.</p>
<p>Jeśli to nie ty, napisz na adres YOUR-SUPPORT-ADDRESS.</p>
<p style="color:#555;font-size:13px">Willtoon · {{ .SiteURL }}</p>
</div>
{{ else if eq $lang "pt" }}
<div lang="pt">
<p>Agora você também pode entrar na sua conta do Willtoon com {{ $p }}.</p>
<p>Se não foi você, escreva para YOUR-SUPPORT-ADDRESS.</p>
<p style="color:#555;font-size:13px">Willtoon · {{ .SiteURL }}</p>
</div>
{{ else if eq $lang "ru" }}
<div lang="ru">
<p>Теперь в ваш аккаунт Willtoon можно войти и через {{ $p }}.</p>
<p>Если это были не вы, напишите на YOUR-SUPPORT-ADDRESS.</p>
<p style="color:#555;font-size:13px">Willtoon · {{ .SiteURL }}</p>
</div>
{{ else if eq $lang "uk" }}
<div lang="uk">
<p>Тепер у ваш акаунт Willtoon можна ввійти й через {{ $p }}.</p>
<p>Якщо це були не ви, напишіть на YOUR-SUPPORT-ADDRESS.</p>
<p style="color:#555;font-size:13px">Willtoon · {{ .SiteURL }}</p>
</div>
{{ else if eq $lang "vi" }}
<div lang="vi">
<p>Giờ đây bạn cũng có thể đăng nhập vào tài khoản Willtoon bằng {{ $p }}.</p>
<p>Nếu không phải bạn, hãy viết thư đến YOUR-SUPPORT-ADDRESS.</p>
<p style="color:#555;font-size:13px">Willtoon · {{ .SiteURL }}</p>
</div>
{{ else if eq $lang "zh-hans" }}
<div lang="zh-hans">
<p>现在也可以用 {{ $p }} 登录你的 Willtoon 账户。</p>
<p>如果不是你本人操作，请写信至 YOUR-SUPPORT-ADDRESS。</p>
<p style="color:#555;font-size:13px">Willtoon · {{ .SiteURL }}</p>
</div>
{{ else if eq $lang "zh-hant" }}
<div lang="zh-hant">
<p>現在也可以用 {{ $p }} 登入你的 Willtoon 帳號。</p>
<p>如果不是你本人操作，請寫信至 YOUR-SUPPORT-ADDRESS。</p>
<p style="color:#555;font-size:13px">Willtoon · {{ .SiteURL }}</p>
</div>
{{ else }}
<div lang="en">
<p>{{ $p }} can now be used to sign in to your Willtoon account.</p>
<p>If this wasn't you, write to YOUR-SUPPORT-ADDRESS.</p>
<p style="color:#555;font-size:13px">Willtoon · {{ .SiteURL }}</p>
</div>
{{ end }}
```

## 4. Variants

- **Code only** (no link in the e-mails at all): drop the "Or open this link …" lines and the "If the link opens
  somewhere else …" lines (the 15 `<a href="{{ .RedirectTo }}#token_hash={{ .TokenHash }}&type=email">` lines and the line after each) from sections 1 and 2, and change the page's `cloud.sent`
  text in `web/i18n.js` and `web/i18n/*.js` (every language), which says a link and a code were sent.
- **A send-only sender address:** add before the footer line of each language in sections 1 and 2:
  `<p>Replies to this address are not read.</p>` · `<p>このメールは送信専用です。ご返信いただいてもお答えできません。</p>` ·
  `<p>이 메일은 발신 전용이에요. 답장은 확인하지 않아요.</p>` ·
  `de` `<p>Antworten an diese Adresse werden nicht gelesen.</p>` ·
  `es` `<p>No leemos las respuestas a esta dirección.</p>` ·
  `fr` `<p>Les réponses à cette adresse ne sont pas lues.</p>` ·
  `id` `<p>Balasan ke alamat ini tidak dibaca.</p>` ·
  `it` `<p>Le risposte a questo indirizzo non vengono lette.</p>` ·
  `pl` `<p>Odpowiedzi na ten adres nie są czytane.</p>` ·
  `pt` `<p>As respostas para este endereço não são lidas.</p>` ·
  `ru` `<p>Ответы на этот адрес не читаются.</p>` ·
  `uk` `<p>Відповіді на цю адресу не читаються.</p>` ·
  `vi` `<p>Thư trả lời gửi đến địa chỉ này sẽ không được đọc.</p>` ·
  `zh-hans` `<p>发到此地址的回复不会有人查看。</p>` ·
  `zh-hant` `<p>寄到此地址的回覆不會有人查看。</p>`.
- **Other kinds** (Change e-mail, Reset password, Invite, Reauthentication): the page never asks for them; Supabase's
  English defaults stay, or copy the pattern above.
- **A real plain-text part:** Supabase's own sender sends HTML only. A send-email hook can send `text/plain` and HTML with
  the same branch on `user.user_metadata.lang`; with the hook on, the SMTP settings are not used.
