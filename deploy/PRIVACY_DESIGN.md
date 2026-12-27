# Willtoon: privacy design (client-side encryption)

_The formats: `docs/CRYPTO_FORMAT.md`; the interface between page, Worker and GPU job: `docs/CONTRACT.md` §5.2; every
promise traced to its code and test: `docs/SECURITY_MODEL.md` §5. The aim: a paid service whose public repository shows
how it keeps its privacy promise._

## 1. The promise, in words that stay true
1. **Everything a user uploads and everything the app makes from it is encrypted in the browser before it leaves the
   device, and stays encrypted wherever it is stored** (Cloudflare R2). The account key is made in the browser and no
   server stores it in a form the server can open. A project's key leaves the browser only sealed: wrapped under the
   account key for storage, and sealed to the GPU job's key inside each task.
2. **The pages are in the clear in exactly one place: the memory of the GPU job, while that job runs.** A comic page cannot be
   read, erased and lettered without seeing it, so this is the floor for any service that does the work for the user.
   (🪶 A page action - hide, show, delete - or a changed list of proper nouns (or an older project's style note) runs the same job
   code on a processor-only Modal class,
   `Light` in `deploy/modal_app.py`, with the same key handling, guard and memory-only folder; in this document "the GPU
   job" includes it.)
   The job gets the project's key for that one task, sealed to a GPU-job key pinned in the page's own release, so that
   nothing between the browser and the job can open it; it keeps pages only in memory, and forgets all of it when the
   task ends (the memory folder is wiped and the translator's server stopped).
3. **We keep no content logs**: no page, no line of text, no title, no file name in any log, table or error message.
4. **Deleting is real**: a deleted project's objects are removed; without the user's key every copy is noise anyway.
5. **All code that touches the data is public** (the page, the API Worker, the GPU pipeline), with the format written down
   and test vectors, so the claims can be checked instead of believed.

What we do **not** claim: that the operator *could never* read a page. Whoever runs the GPU job (we, and the GPU host under
us) holds the page in memory during the job; whoever holds the GPU job's private key (we do, and Modal's secret store) and
a copy of a task can open that project (Modal keeps each task as the function's input up to 7 days; the Worker passes
every one, and its deployment cannot be checked from outside); and whoever serves the web page could serve a changed one.
Section 6 says how each of these is narrowed and made checkable.

## 2. Keys
| Key | Made | Lives | Opens |
|---|---|---|---|
| **Account key** `AK` (256-bit, random) | in the browser at first sign-in (WebCrypto), without a question; again in a browser that has none (at most 8 an account) | the browser's storage (IndexedDB), in the browser that made it and in each one the password opened: as a key object WebCrypto does not export, and as a copy sealed for that browser alone, so that a password can be chosen later (the page can read that copy: `docs/CRYPTO_FORMAT.md` §3); never on a server in the clear | input of two derived keys only: one wraps project keys, one seals the project list's titles |
| **Recovery code** | = `AK` written as 60 letters: "W1", 52 letters of key, 6 check letters that catch typing slips (`docs/CRYPTO_FORMAT.md` §4) | with the user, for accounts made before release 118; none is made any more | the projects under that key, on any device |
| **Key box** (optional, the user's choice) | each `AK` of this browser encrypted under a key stretched from a password the user picks (PBKDF2-HMAC-SHA-256, 600 000 rounds, 16-byte salt; AES-256-GCM; bound to the user, the key's id, the round count and the salt; a reader refuses fewer than 600 000 rounds; made from the copy in the browser; the page asks for at least 12 characters and refuses a weak password) | `u/<user>/keybox.json` in R2 | lets a new device open the projects with the password; useless without it, but whoever gets the box can try passwords on it offline |
| **Project key** `CK` (256-bit, random, one per project) | in the browser when a project is created | `ch/<user>/<job>/key.json` = `CK` wrapped under `AK` (AES-256-GCM) | every file of that project |
| **File key** | HKDF-SHA-256(`CK`, salt = the file's 16 random bytes, info = `"willtoon file v1"`) | derived, never stored | one file |
| **Pipeline key pair** (ECDH P-256) | once, by the operator | private half: a Modal Secret (only the job containers: the GPU class and the light processor-only class; an old key only while `WILLTOON_PIPELINE_OLD_KID` names it during a key change) and the operator's secrets folder; public half: **pinned in the page's release** (`web/pipeline_keys.json`), the Worker's `info.json` only names which pinned key is current | the sealed envelope of a task (below), at any later time |

Sign-in (Supabase: e-mail link / code, OAuth) proves who the user is; it gives no key. A user who loses every
browser that holds the key, and the password (or never chose one), has lost the stored projects: said in Settings and in
the password window. Nothing we hold can
restore them.

## 3. Formats (version 1; all WebCrypto-native, no library in the page)
- **A file** = `"WTN1"` · 16 random bytes · chunks of 1 MiB plaintext, each AES-256-GCM under the file key, nonce = chunk
  counter (11 bytes) + last-chunk flag (1 byte), additional data = `"WTN1"` · the 16 bytes · length-prefixed job id ·
  length-prefixed object name · chunk number · last-chunk flag; an empty file is one empty final chunk. A chunk moved,
  dropped, cut short or copied from another file fails to open. (Chunks because WebCrypto cannot stream and archives go up to 300 MB.)
- **Object names** carry nothing: uploads are named `f001`, `f002` … ; the real file names, their order and the project's
  title live in the project's encrypted manifest. The project list holds `title_enc` (AES-256-GCM under `AK`).
- **A task's envelope** (start, continue, edit, redo): the browser makes a one-time P-256 key, ECDH with the pipeline's
  public key (the one pinned in the page's release that the API names as current) → HKDF-SHA-256 → AES-256-GCM over
  `{ck, job, action, private fields}` (for an edit: the edited lines, or one undo / redo step of a page's history). The
  Worker passes the envelope on unopened;
  additional data = pipeline key id · user · job · action · time (length-prefixed); the page takes the time from the
  server; the start endpoint refuses an envelope older than 10 minutes or more than 60 s ahead and stamps its arrival;
  the job refuses one made for another user, job or action, or that waited more than 30 minutes for a GPU; the Worker
  passes each envelope on once (no replay). The task's options travel beside the envelope, not sealed
  (`docs/CRYPTO_FORMAT.md` §9.4).
- **The project detail** (`detail.enc`, every page and line) carries a sealed revision; the page refuses one older than
  it already opened. Other objects are not versioned (`docs/CRYPTO_FORMAT.md` §8).
- The exact bytes of every format, the constants and the failure codes: `docs/CRYPTO_FORMAT.md` (its §12 lists the
  decisions taken beyond this section and the weaknesses they answer).
- Test vectors for all three in `tests/vectors/` (made by the Python side, opened by the page's code in Node, and the
  other way round).

## 4. What each part holds
| Part | Sees in the clear | Never sees |
|---|---|---|
| **Browser** (the user's) | everything of the user's own | — |
| **Cloudflare Workers, static assets** (the site) | nothing of the user (it serves the public page files) | — |
| **Worker** (API) | user id, project ids, creation time, state and progress numbers, page counts, the project's options (languages, font, size, direction and the other settings), each upload's kind (picture, archive, PDF) and sealed size, the sizes of the sealed manifest and title (they follow the length of the file names and the title), credits; the sealed envelope as opaque bytes with its clear labels, and its length (it follows the title and the edited lines; an undo / redo of the page history is a short `edit`); for drawing layers: the page numbers, the part names and their sealed sizes. Its log lines: at most the user id and a project id | pages, text, titles, file names, glossaries, edits, what is drawn, any key |
| **R2** (storage) | ciphertext objects under names that carry no content (a picture's name keeps its picture type), their sizes and times; the clear `status.json`, `meta.json`, `jobs.json` (numbers, codes, ids, sealed titles); while a refund made at the reseller waits for a running project, its note (account id, order number, amount, currency: gone when the refund is taken or with the account) | everything else |
| **Modal** (GPU job; the light processor-only job for a page action, the style note, the list of proper nouns or a free undo / redo) | **during one task, in memory: `CK`, the pages, the text.** Its logs: fixed words, the project id, stage names, counts, timings, error codes (every other printed line is withheld). Modal keeps each task (sealed envelope included) as the function's input up to 7 days | `AK`; other projects; anything after the task ends; the drawing layers |
| **Translator model** | engine **a** (the default, Gemma 4): runs inside the same GPU container (nothing leaves it). **Hy4 Flash** (the user's choice, `deploy/fireworks.py`): the page pictures and their text go to Fireworks' API, which processes them only for us, as our service provider (its no-training and no-retention commitments: [Fireworks' privacy policy](https://fireworks.ai/privacy-policy)). The hosted service has no engine **b** (an outside model endpoint: a setting of the app for people who host it themselves, `llm.mode = "external"`; there the page pictures and lines go to that endpoint in the clear) | — |
| **Supabase** | e-mail address, sign-in times, the page language you use (for the service's e-mails), when the account ticked the first project's box (`profiles.ack_at`, the time only), the credits ledger (amounts, job ids, page counts); the mailbox's keyed hash (HMAC-SHA256 of the normalised address under the Worker's `FREE_GUARD_KEY`, never the address: `profiles.free_mail_hash`, `free_mailboxes`); after a refund at the reseller that paid back used credits, a `used_refunds` row (the account id, that keyed hash, the order, the used credits refunded, their amount and currency, the end of the block it started; kept 12 months after the refund, or until its block ends if later; the account id cleared at deletion), for refund item 7's block after two such refunds, which a new account of the same mailbox takes over; after a deletion, `retired_lots` (each purchase's order reference with that keyed hash, nothing else; 12 months), so that a refund of used credits the reseller makes after the deletion still counts for the mailbox; with Google sign-in also the name, profile picture link and Google account ID that Google gives | pages, text, titles |
| **Resend** (the sign-in e-mails: Supabase's custom SMTP; the deletion notice, sent by the Worker 72 hours before a project's deletion) | the e-mail address and the sign-in mail (link and code); for the deletion notice the address, its fixed words in the page's language (and in English below it, for any other language) and the site's address; its send log | pages, text, titles, project ids, the account's credits, any key |
| **Google** (only with Sign in with Google) | that this Google account signs in to Willtoon; it gives Supabase the name, e-mail address, profile picture link and account ID (scopes `openid`, `email`, `profile` only) | pages, text, titles, credits, any key |
| **Polar** (the reseller, only for a purchase) | what its own checkout collects (the buyer's e-mail, payment and billing details), the pack bought and a random order reference (no user id) | pages, text, titles, any key |
| **Amazon SES** (only a contact-box message, while the box is on) | that one message as an e-mail: the person's address, name, topic, text, page language and release | pages, text of projects, titles, keys, the account |
| **Cloudflare Turnstile** (the e-mail sign-in form's check; the contact box's while it is open) | the IP address and browser of the person checking | the message, pages, the account |

**Drawing edits** (🎨 the bucket fill, brush and frame layers over a lettered page): in the hosted service the page seals
each layer and the frame list in the browser under the project key, like every other project object (`web/draw_cloud.js`),
and stores them under `ch/<user>/<job>/draw/` (`docs/CONTRACT.md` §5.2). No layer byte passes through the Worker: it
hands out short-lived upload and download links; it learns which pages carry a drawing, which layers exist, their sealed
sizes and when they change, nothing of what is drawn; to hold each project's `draw/` to its cap it keeps the upload
links it gave out and that have not expired (5 minutes) in the clear `u/<user>/drawopen.json` (project id, page
number, part name, sealed size, expiry time; expired entries dropped when the list is next written; deleted with the
account). The GPU job never opens, sends or removes `draw/`. They go with the
project: a project's or the account's deletion removes them, the 14-day rule on `ch/` expires them (each object
counts from its own save), and what is left goes when the project leaves the list (§5 "Deletion"). In the local app
they stay on the user's disk.

**The page history** (↶ Undo / ↷ Redo, one list per page of every change, whoever made it): its **text steps** (earlier
lines, frames and the reader's masks, with who made each change) are project files under `ch/<user>/<job>/hist/`, kept
by the GPU job and **sealed under the project key like the lettered pages** (not in the browser); the job opens them
only during a task. Undoing or redoing a text step is one edit task sealed to the GPU job (one of the day's tasks;
under pricing v2 free, one of the day's free moves instead). Each step that letters a page
also keeps the page's files as they were before and after it (`<id>.box.json`, each file content once a page as
`<name>.png` / `.json`, named by a hash keyed by the project key, at most 256 MiB a page and 4 GiB a project; a
content no step names any more goes at once), sealed the same way, so that its ↶ / ↷ puts them back without
lettering (pricing v2). Its **drawing steps** are sealed in the browser: their list inside the sealed drawing JSON, the layers each
step left as own sealed objects beside the drawing (`draw/<page>.h<NNNN>.<layer>.png`); an undo / redo of one sends no
task. The Worker sees an `edit` task (shorter than most line edits) and the snapshot part names and sizes in the drawing
links; the storage sees object names (which pages have a history, the step numbers, which steps keep a saved page, how
many file contents a page keeps, under names that cannot be matched with a picture or another project, how many drawing snapshots a page keeps),
sealed sizes and times. They go with the project (§5 "Deletion").

**☑ Marked lines** (the lines a person ticks to have them done again, with a comment each, by their own AI agent or by
this app's translator): in the hosted service the whole set of a project — which lines are marked, the comments, the
agent's answers, each line before and after its change — is **one object sealed in the browser** under the project key
(`web/marks_cloud.js`; `ch/<user>/<job>/marks/marks.<rev>.json.enc`, CRYPTO_FORMAT §8: its `rev` in its path and so bound into
the seal), its plain text padded to whole 4 KiB steps before sealing. No byte of it passes through the Worker: it hands out short-lived upload and download links and
learns that a project has marks, their sealed size (so roughly how many, in 4 KiB steps), their `rev` and when they change; never a
page, a line, a comment or an answer. The GPU job never opens, sends or removes `marks/`. "⚙ Redo with this app" sends
one sealed edit task per page, the comment inside it as a hint for the translator (the Worker sees an `edit` task only);
the agent reads the marks and answers them through the tab (route C), as with every other tool. Other tabs of the same
browser are told only the project id and a number (BroadcastChannel). Whether an agent is connected is worked out in the
browser from the agent's own requests through the tab and kept in this browser's local storage (times and project ids,
nothing else; wiped at sign-out). The marks go with the project (§5 "Deletion"). In the local app they stay in the
project's folder on the user's disk (`marks.json`), and the server notes when the agent bridge last asked
(`agent_seen.json`, a time only).

**➕ An added text box and 🔎 the leftover spots** (only where `/api/info` has `features.addbox`, the
Worker's `ADD_TEXT_BOX`): the box a person draws and what they type in it travel **only inside the sealed envelope** of
one edit task (`{page, addbox: {box, src?, tr?, kind?}}`, `docs/CONTRACT.md` §5.2, `docs/CRYPTO_FORMAT.md` §9.2); the
Worker sees an `edit` task and nothing of its page, box or text (an `addbox` in the clear is refused, `plain_fields`).
The GPU job reads a blank box from its crop and translates it in memory during the task like any other line, and the
new line, its history step and the lettered page are stored sealed under the project key like every other line. There
is no hosted preview (a preview would need an answer in the clear or a store write; the page reads and translates on
Add instead). The **leftover check's pieces** (what text the lettering worker still sees on a finished page) ride in
the sealed `detail.enc` only (`left_list`, at most 30 pieces a page, a text over 100 characters carried as `""`), so
the page draws its spots and the head's line without a request and the Worker learns nothing new; a spot the person
calls "Not a miss" (or takes back with its Undo) is kept as its box in the project's marked-lines set, the one object sealed in the browser
(web/marks_cloud.js), so the service sees no more than that this object was written; `out/<page>_left.json`
is a sealed project file like the rest. `status.json` gains nothing (codes and counts only, `addbox_text` among the
codes). Credits: one of the day's tasks; under pricing v2 an added box is free while its page has one of its 3 free
places for added boxes (for the project's life) or is not lettered yet, else a fix with its price shown first
(`docs/CONTRACT.md` §5.2), and its ↶ / ↷ is free. It goes with the project (§5 "Deletion").

**The contact box** (Contact, in the page's footer, Settings → About and the sign-in box; `web/contact.js`,
`deploy/worker/src/contact.js`; only where `/api/info` names a contact address): what a person writes there is **not
sealed and not stored** — it is a message to us. The page sends the address, the optional name, the topic, the message,
the page language and release, and a spam-check token to `POST /api/contact`, with no sign-in token and no cookie. The
Worker checks the fields and the token, then hands one plain-text e-mail to **Amazon SES**, which delivers it to our
**Proton** mailbox (`CONTACT_TO`): from a fixed sending address of ours, the person's address as Reply-To, the subject
fixed words + the topic code. The Worker writes nothing of it anywhere (no database row, no storage object, no KV, no
log line with a field: its two contact log lines hold a status number and SES's error type word only; checked by
`deploy/worker/test/contact.test.mjs`). The spam check (**Cloudflare Turnstile**) runs in a frame of the API's own
address that loads only while the box is open, so its script never runs in the page; Turnstile sees the person's IP
address and browser, as its own terms say. SES keeps what passes through it as its terms say; the message itself is
then in our mailbox, kept 3 years (the privacy page's period),
deleted earlier when the person asks (a reply or a new message saying so). Over the rate limit (1 message a minute per IP
address and Cloudflare location: `RATE_CONTACT` in `wrangler.toml`) the Worker refuses before SES.

**Decided:** the hosted service is privacy first — engine **a** by default, no cheaper tier, no plaintext mode; the one exception is Hy4 Flash through the Fireworks API, which the user chooses. Engine b stays
in the code only for people who host the app themselves.

## 5. What the encryption asks of each part of the cloud design (`deploy/DESIGN.md`)
- **Page:** `web/crypto.js` (keys, key box, file format, envelope); no key step: the key is made silently, a password is
  optional (Settings) and opens the projects on a new device; uploads encrypted before the presigned PUT; pictures fetched as bytes, opened,
  shown from memory (the page already fetches picture links itself); project detail and titles opened in the page;
  the page-made ZIP download works on opened pictures (already client-side).
- **Worker:** stores and passes opaque blobs; `detail.json` (holds every line) becomes `detail.enc` served as bytes, and a
  small clear `status.json` (`state`, `progress`, `n_pages`, `n_done`, `error_code`) is what the Worker reads for polling,
  limits and credits; `jobs.json` rows lose `title` (→ `title_enc`); new `u/<user>/keybox.json` route; errors are codes,
  not sentences with content; request logging off or reduced to route + status.
- **GPU pipeline:** opens the envelope with the pipeline key; pulls, opens and works on the project **in a memory-backed
  folder** (never the container's disk); writes back every project file encrypted under `CK`; writes `status.json` in the
  clear; wipes the folder, drops the key and stops the translator's server (whose cache holds the last prompts) in a
  `finally`, so a warm container keeps no process that saw a project; llama-server and the worker run with prompt
  logging off; only the job's own fixed lines reach the log; a test greps all captured logs of a run for page text.
- **Deletion:** delete = every object under `in/<user>/<job>/` and `ch/<user>/<job>/` removed at once, at any time. By
  age: R2 lifecycle rules delete each upload 1 day and each project file 14 days after it was stored (a file written
  again later counts from that write); a project 15 days old (holding no pages) leaves the list, and what is left of it
  under `in/` and `ch/` is deleted at the next read of the project list (`deploy/worker/src/projects.js` `list`); the
  lifecycle rules stay the back-stop. "delete my account" removes `u/<user>/`, all projects, and the
  Supabase rows, then the sign-in provider's audit rows and sessions of the user (`purge_auth_traces`, a daily sweep
  after it; run on plain Postgres with stand-in tables, not on a real Supabase project); the key box goes with it.
  What stays, without the account: the kept purchase record (schema `retention`, privacy page §6); the mailbox's
  keyed hash for 12 months (`free_mailboxes`, and beside each purchase's order reference in `retired_lots`); the
  account's `used_refunds` rows, their account id cleared, until their own end (`purge_retained` drops each).
  So for those 12 months the kept purchase record is not only under its random id: with the key, a known address
  leads to its order numbers (`retired_lots`). The privacy page §6 says so; after them, only the random id is left.
  The sign-in provider's own request logs and the database provider's backups keep deleted rows for their own periods
  (named in the privacy page, filled in by the operator).
- **Local app** (the desktop / self-hosted mode): unchanged — the files never leave the user's disk.

## 6. Threat model
| Who | Can they read a user's pages? | Why / what limits it |
|---|---|---|
| Someone who steals the storage (R2 leak, a stolen backup, a mis-set bucket) | **No**, unless the password can be guessed | ciphertext only; keys are not there in the clear. The key box is: a guessable password opens it offline (hence at least 12 characters, weak ones refused) |
| Someone who breaks into the Worker or reads its logs | **No**, without the GPU job's private key | it never holds a key or content; envelopes are sealed to a GPU-job key pinned in the page's release, so naming another key gets it no task; it could change a task's options (not sealed), not read it |
| Someone who gets the GPU job's private key | **Yes, for every project of which they also get a task** | an envelope holds the project key; Modal keeps tasks up to 7 days and the Worker passes every one; an old key is deleted 40 minutes after a key change |
| Someone who breaks into Supabase | **No** (they get e-mail addresses and the ledger), unless the password can be guessed | no content, no keys there; they could sign in as a user and download the key box (first row) |
| A network observer | **No** | TLS, and ciphertext inside it |
| The GPU host (Modal) or someone inside a running job container (GPU or light processor-only) | **Yes, for the tasks running at that time** | unavoidable for server-side work; narrowed by: memory only, one project key per task, nothing kept after the task (the translator's server stopped too), engine a (with Hy4 Flash the page pictures and their text also reach Fireworks) |
| The operator (us) | **Yes, by using the GPU job's private key on a copy of a task** (we hold that key); the public code never does this and no check can see it. Otherwise only by changing code: a GPU job that keeps what it sees, a page that leaks the key or pins another key | made checkable for the page: it has **no build step**, so the files served are byte-for-byte the repo's `web/` folder — a release lists their SHA-256 (the pinned GPU-job key included), and anyone can compare with what their browser got; a strict Content-Security-Policy (no outside scripts, no analytics). Not checkable from outside: the Worker's deployment and the GPU image (built from the operator's checkout; `release.json` names the image id) |
| Someone with the user's browser profile or password | **Yes** | same as any encrypted service |
| Someone with the user's e-mail account only | **No**, unless the password can be guessed | sign-in without the key opens nothing stored; it can download the key box (first row) |

Left open on purpose, to be said in the repo: sizes, counts and times are visible (no padding); the operator does not look
into stored content (no code does it outside a task), so **abuse handling works on reports and on what a running job may check** — a policy the operator sets;
a new device needs the password (or an older account's recovery code).

## 7. Open source: what is public, what is not
- **Public:** the whole repo — `web/`, `transapp/`, `deploy/` (Worker, GPU pipeline, this design, the runbook), tests,
  the format's test vectors, a script that fetches every stored object of one of the user's projects (as the API lists
  them) and shows each is ciphertext or a clear object of the contract's shape (`deploy/verify_stored.py`), and a
  `SECURITY.md` (how to report, what is in scope). The code's licence is AGPL-3.0-only (`LICENSE`). Model weights are
  not in the repo (the installer fetches them); the fonts in `fonts/` are; `THIRD_PARTY.md` lists each with its licence
  terms as facts.
- **Never in the repo:** secrets (R2 keys, the Supabase secret key, Modal tokens, the pipeline's private key), the
  secrets folder, abuse-limit numbers if the operator wants them private.
- **One code base:** the payment checkout and the contact box are in the repo like the rest; only their keys (the
  Polar webhook secret, the SES credentials, the Turnstile secret, the Supabase service key) are Worker / Pages
  secrets. A copy without them shows no pay button and no contact box (with only the public contact address set, a
  plain `mailto:` link; without it, no Contact entry at all).
- **In the repo at every release tag, on purpose:** the live site's public values — the API address in the page's
  `<meta name="transapp-api">`, the sign-in service's address and publishable key, and **the pipeline's public key**
  (`web/pipeline_keys.json`, written by `deploy/tools/pin_pipeline_key.py`). Every browser gets them anyway, and they
  must be in the tag: the served page has to equal the tag byte for byte (§7a), and a reader must be able to see which
  key the page seals tasks to. **Built:** the page seals only to a key of `web/pipeline_keys.json` (`web/crypto.js`
  `pinnedKey`); the release window (`/#release`) shows the pinned `kid` in use; `deploy/verify_site.py` checks that `/api/info` names a pinned
  key with the same point. Account and bucket ids in `wrangler.toml` are not secrets either; they are filled in at deploy.
- **Pricing in a public repo** works as for other open-core services: the code is free to self-host (the local app); the
  paid part is the hosted GPU time.

## 7a. "You can verify it in our source": the page your browser got = the repo
- **No build step on the host:** the hosted page is the repo's `web/` folder, file for file. A release is a git tag.
  The page at `/` is `web/site.html`: `index.html` with each row of its script and style-sheet tags loaded as one
  joined file (`web/bundle-*.js`), its style sheets inside the page; a first visit asks for about twenty files instead of about ninety. Both are
  files of the repo like the integrity attributes: `deploy/make_release.py` writes them (each joined file is its files
  one after the other, each after a comment naming it), its `--check` fails while they are not current, and
  `deploy/verify_site.py` makes them again from the tag's `index.html` and files and compares. `index.html` itself is
  not uploaded (`web/.assetsignore`); the app on your own PC and the open-source copy keep it and the separate files.
- **Release list:** `web/release.json`, made by `deploy/make_release.py` = the tag's commit and the SHA-256 of every file
  served. The same script writes the `integrity="sha384-…"` attribute (Subresource Integrity) into every `<script>` and
  `<link rel="stylesheet">` tag of the HTML files, so a browser refuses a script that differs from the one the HTML names
  (this guards against a changed script file only: the HTML comes from the same site).
- **Content-Security-Policy** (`web/_headers`, served by the site's Worker): `default-src 'self'`; scripts and styles from the site
  only, no inline script, no `eval`; `connect-src` = the API, the sign-in service, the storage host and (when set up) the
  agent relay only; one frame (`frame-src`), only while the Contact box is open: our API's spam check
  (`/api/contact/check`), in which Cloudflare Turnstile runs; it cannot read the page; no analytics, no outside fonts,
  no payment script (a payment opens the provider's own page in a new window). A page that tried to send a key anywhere
  else is stopped by the browser. `img-src`: the site, and (when a release names one, `deploy/make_release.py --media`)
  the samples' pictures' second host, a Cloudflare Pages address that serves the samples' pictures only
  (`deploy/make_media.py`): asked without cookies or a referrer, only by a browser in Korea's or Taiwan's time zone,
  and left for the site's own copy when it fails or gives nothing within 3 s (`web/sample_boot.js`).
- **Check it yourself:** `deploy/verify_site.py <site address> [<git tag>]` downloads what the site serves and compares it,
  byte for byte, with a checkout of the tag, checks the headers of every HTML page with the release's deployed origins
  written in exactly, and checks that `/api/info` names a pinned GPU-job key; exit 0 only if all match. Runs anywhere with
  Python, no account; it asks like an ordinary browser. A pass covers the responses that run received, not the Worker's
  code, other clients or other moments.
- **Host settings that would break the match are off** (in the runbook's checks): Cloudflare's script-changing features
  (Rocket Loader, e-mail obfuscation, automatic analytics injection, minification).
- **The GPU job:** the images (the GPU class's and the light class's) are built from the operator's checkout (`deploy/modal_app.py` adds the local folders; deploy
  from a clean checkout of the tag); the job reports the commit it was built from (`status.json` `"build"`, `-dirty` for
  uncommitted changes), shown in the page's release window (`/#release`) next to the page's own release. Nobody outside can verify it.
- Honest limit, said in the repo: this lets anyone check and catch a change; it cannot stop an operator from serving a
  different page to one person once. Browser extensions that pin a site's hashes exist for that; we name the limit.

**Engine:** the hosted service runs **engine a** by default
(translator inside our GPU container); Hy4 Flash through the Fireworks API is the one exception, chosen by the user. Engine b (an outside model endpoint) stays in the code for people who host the app
themselves; the hosted page does not offer it.

## 7b. The user's own AI agent (MCP) and the promise
The user's own AI agent can read and edit projects through MCP: on the local app, and for registered users on the
hosted service. An agent that edits lines must read lines, and the stored lines are sealed under a key only the
user's browser holds. Three ways, with what each exposes:

| Way | Where the MCP server runs | Who sees pages and lines in the clear | The promise |
|---|---|---|---|
| **A. Local bridge** | on the user's computer: `willtoon-mcp`, a small program from this repo that the user's agent starts (stdio). **As built it serves the local app only** (`python -m transapp` on the same computer: no account, nothing leaves that computer). A back end for the hosted service (sign in as the user, unlock once with the passphrase or recovery code, speak the same sealed API as the page) is designed (`docs/MCP.md` §8) and not built | the user's device and the user's own agent (and that agent's provider, by the user's choice) | **holds**: our servers are not involved at all (with the hosted back end they would see exactly what they see from the page — sealed objects and envelopes) |
| B. Hosted MCP endpoint with a key the user lends | on our Worker; the user hands a project key for a session | **our Worker, in memory, for that session**: every line the agent reads or writes passes through it in the clear | **broken** for those projects; could only be offered as a clearly worded opt-in, and the design's "the Worker never holds a key" stops being true |
| **C. Relay to the user's open tab** | a remote MCP address on our side (the user adds a connection address made in their signed-in tab to the agent app: no install, no second sign-in); it only **relays** each tool call to the user's open Willtoon tab, which holds the key, does every read and edit itself, shows it, and answers | **in transit only:** what the agent asks for and what the tab answers passes through the relay's memory (an agent app speaks plain MCP over TLS to our address; it cannot seal a call to the tab). Nothing stored, nothing logged. The relay holds no key and cannot open anything by itself: with no tab open it answers `no_open_tab` only to an address a tab registered in the last 10 minutes (it keeps those SHA-256 hashes in memory, never in storage); any other address gets the same refusal whether a tab is open or not | **holds for everything stored and for the service acting alone; one honest addition:** "what your own AI agent reads or writes passes through our relay on its way to your tab" |

**Decided: C is the default** (the user connects right away, without giving up the privacy promise), **A the optional
fully-local route**, B not built.
How C is kept as small as the promise needs:
- **The tab is the only executor.** The relay pairs an agent session with the user's open tab (one tab executes; a
  second tab only watches) and passes messages. No tab → every call is refused and nothing waits in a queue: an address
  a tab registered in the last 10 minutes gets `no_open_tab` and the sentence the agent must show ("open Willtoon in a
  browser tab; nothing was changed"), any other gets `unknown_link`, as with a tab open.
- **The relay keeps nothing:** no storage binding, no content in logs (the same marker test as the Worker's: a whole
  agent session with marker lines, then every log line and stored object is searched), size and rate limits only. It is
  its own small Worker, so its whole code can be read in one sitting. `release.json` names only the relay's address
  (`origins.relay`, which the page's Content-Security-Policy allows); that the deployed relay is this code cannot be
  checked from outside, as for the API Worker. The relay never receives the page's sign-in (the API takes it for
  everything): to attach, the signed-in, non-guest tab asks our API for a one-time ticket (`POST /api/agent/pair`); the
  API tells the user's room at the relay the ticket's hash, the user id and when the sign-in ends (a service binding, no
  address), and the tab shows the relay the ticket once. The room keeps that hash at most a minute and drops it when
  the tab attaches; a ticket opens no API route.
- **Least data in transit:** tools work by ids and return what was asked: one page's lines, or — when the user lets the
  agent translate a project (🤖 *My AI agent*) — that project's whole text at once (source lines, translations, the
  proper nouns, the style note); **page pictures cross only for an address the user allowed to see them**: all pages
  ("my agent may see the pictures", default off: the agent works on text), or only the pages the agent translates
  (the level a project for the agent asks for, since the agent letters those pages and checks its lettering against
  the original); scope = one project by default, a list of projects the user added one by one, or all on purpose; the
  tab shows every call live and lists it afterwards; ⏸ pause and ✕ disconnect (the address stops working at once).
- **Connecting = an address made in the tab, not a sign-in** (signing in is not an MCP matter; only the editing inside
  a project is). The signed-in tab makes a secret in the browser
  (32 random bytes) and shows the connection address once; making it is the consent, with a name, the project it may
  touch (one by default), the pictures switch (off) and a life (1 day, 30 days, 1 year). The relay learns only the
  secret's SHA-256, from the tab, and holds it in memory while that tab is attached and for 10 minutes after it closes
  (only to answer `no_open_tab`; on sign-out the tab first sends an empty list, so the relay forgets them at once); it
  stores nothing, so an address works only while a tab of the browser that made it is open. ✕ in the tab ends it from the next request on. There is
  no agent account, no OAuth server and no consent page; `deploy/relay/DESIGN.md` has the protocol.
- **What that costs, said plainly:** the address is a bearer secret. Whoever holds it can do what that link allows
  while the tab is open; the agent app keeps it in its settings; our host (Cloudflare) ends TLS and so handles the
  secret in either form — the header form only keeps it out of the places that record addresses, which is why the box
  recommends it where the agent app has a header field; the relay hashes it at once and never logs a path or header. The relay is trusted to pass on only what an agent sent: a relay that turned
  hostile could send the tab calls inside what the user's links allow (bounded by the link's project, the pictures
  switch, pause and the visible activity list). Route A avoids the relay altogether.
- **Gates:** registered users only (only a signed-in, non-guest tab can attach to the relay and
  make an address); a tool that edits or starts a model run (as 🔎 Re-read page, 🈂 Re-translate page,
  🈂 Re-translate this line do) is a task exactly as the page's button sends it (one of the day's tasks; a fix, its price shown first),
  sealed in an envelope by the tab like any other task. The agent's translations and letterings are such edit tasks
  too (sealed, one of the day's tasks, a fix's price shown first, undoable). No agent call starts, continues or finishes
  a project or changes who translates a page, and a paid fix runs only once the person has seen its price; this app's translator is never asked for a line of a page the
  agent or the user translates (the tab and the GPU job both refuse it), so the agent / me price cannot buy this app's
  translation. Which page is whose, the style note and every lettering travel only sealed; the Worker sees and bills
  numbers the GPU job checks against them (`docs/CONTRACT.md` §5.2 *Who translates*).
- **Said plainly to the user at the connect step:** an agent you connect sees what it asks for, and so does whoever
  runs that agent's model; our relay passes it on in memory and keeps none of it; the local bridge (A) avoids even that.
  When the user starts a project for the agent, the consent step says which address may work on it and that the agent
  will see the pictures of the pages it translates (the tab adds that one project to the address; it never widens an
  address to all projects); the waiting project reminds the user that the agent works through the open tab only.
- **Tools on the hosted service = reading and editing inside a project only** (as above): lines, keep /
  translate again, font, size, lettering direction, text frames and panel frames, the page's drawing, the page's
  undo / redo history, reading direction, strip view, rename (`mcp/tools.json`: the tools whose `routes` hold `hosted`). No tool for the account, sign-in, credits or
  payment, none that makes, deletes or exports a project. Where the service lets the agent translate (`features.who`),
  also: the project's whole text, handing in translations, lettering lines itself (specs; an SVG only where the
  operator switched it on), looking at its lettering beside the original (crops the tab makes), and a text box the
  reader missed (`docs/MCP.md` §6a). The user starts such a project and names the agent in the tab. Route A's bridge
  serves the local app (no account, no gates) with the whole list.

## 8. State of the build
All five parts of this design are built: the browser's crypto and its Python twin (`web/crypto.js`,
`deploy/crypt.py`, shared test vectors), the page's key set-up / unlock / recovery in three languages, the GPU job's
envelope and memory folder, the Worker's opaque storage, and the repo's proof (`SECURITY.md`, `docs/SECURITY_MODEL.md`
with its promise → code → test table, `deploy/verify_site.py`, `deploy/verify_stored.py`). It runs on the real services
(the sandbox runs, `deploy/worker/README.md` "What ran on the real services", then the hosted service).
