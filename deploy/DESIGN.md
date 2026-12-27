# Cloud deploy: design (Cloudflare Workers static-assets site + Worker + R2, Modal GPU)

Willtoon (the app's name). Resource names: site Worker `willtoon` (static assets only, `deploy/site/wrangler.toml`), API
Worker `willtoon-api`, MCP relay Worker `willtoon-mcp`, R2 bucket `willtoon`, Modal app `willtoon`, Supabase project "Willtoon". Internal names (`transapp`, `TRANSAPP_*`, the meta tag
`transapp-api`, localStorage keys) stay.

The app's core (`transapp/`) knows nothing of this folder. Everything here is an adapter around `transapp/headless.py`
(CONTRACT §8): the unit of state is the project folder, kept in R2 **sealed** (`deploy/PRIVACY_DESIGN.md`; the binding
interface is CONTRACT §5.2, the bytes `docs/CRYPTO_FORMAT.md`). The hosted service has no plaintext mode.

```
Browser (the site Worker: web/ as static assets, <meta name="transapp-api"> = the API Worker's URL)
  │  sign-in (Supabase Auth) → access token (JWT) → Authorization: Bearer <jwt>
  │  keys in the browser only (web/crypto.js): uploads, titles, the project key sealed before they leave
  ▼
Cloudflare Worker (deploy/worker/)  = the /api routes of CONTRACT §5.2, per signed-in user; holds no key
  · verifies the JWT (Supabase JWKS), rate limit per user, credits / limits
  · small clear JSON in R2 (binding): status.json (read), the list, settings, stars, order; opaque blobs stored as sent
  · pictures, uploads, detail.enc: presigned R2 URLs; no picture passes through the Worker
  · a task = the page's sealed envelope, labels checked, passed on once → POST to the Modal web endpoint (proxy auth)
  ▼
Modal app "willtoon" (deploy/modal_app.py)
  · start (CPU web endpoint) → Pipeline.work.spawn(task)
  · Pipeline (GPU class): opens the envelope (pipeline key) → R2 sealed files → memory folder → Session → sealed → R2
```

## R2 layout (one private bucket; CONTRACT §5.2 "Storage")
| Key | What | Written by | Lifecycle |
|---|---|---|---|
| `in/<user>/<job>/f001`, `f002`, … | the uploads, sealed under the project key, named by number only | browser (presigned PUT) | 1 day |
| `in/<user>/<job>/manifest` | sealed JSON: title, real file names, order | browser (presigned PUT) | 1 day |
| `in/one/<id>/cuts`, `in/one/<id>/out` | the free one-page translator: the cut-out bubbles, sealed under a key made for this one page; the answer, its words sealed under the same key | Worker · the `OnePage` task | cuts: when the answer is there; out: when the browser has it, else the hourly job after 15 minutes (1 day at most) |
| `ch/<user>/<job>/key.json` | the project key wrapped under the account key (opaque here) | Worker, from `PUT …/key` | 14 days |
| `ch/<user>/<job>/status.json` | **clear**: `{v, state, progress, n_pages, n_done, note_code, error_code, rev, updated, build}`, the pipeline's with `task` = `{m, at}`, the mark of the task that wrote it | Worker (the first, at start), then the pipeline | 14 days |
| `ch/<user>/<job>/detail.enc` | sealed `Session.detail(job)`; `rev` in status.json grows with each | pipeline | 14 days |
| `ch/<user>/<job>/meta.json` | clear: `{title_enc?, reader?}` | Worker | 14 days |
| `ch/<user>/<job>/…` (`job.json`, `src/`, `layout/`, `masks/`, `clean/`, `trans/`, `out/`, `hist/` …) | the project folder, every file sealed, names = page numbers; `hist/` = the text steps of each page's undo / redo history (CONTRACT §2.7: `hist/<page>.json`, `hist/<page>/<step>.text.json` and mask copies), kept and sealed by the pipeline like the pages | pipeline | 14 days |
| `ch/<user>/<job>/draw/<page>.json`, `.mul.png`, `.top.png`, `.frames.png`, `.h<NNNN>.<mul\|top\|frames>.png` | 🎨 a page's drawing layers and the layer snapshots of its undo / redo steps (at most 32 of each layer a page; the step list is inside the sealed JSON), sealed under the project key; the GPU job never pulls, pushes or removes `draw/` (`r2sync.py` `BROWSER_DIRS`) | browser (presigned PUT, `POST …/draw/links`) | 14 days (per object, from its save) |
| `ch/<user>/<job>/marks/marks.<rev>.json.enc` | ☑ the project's marked lines: one set (the newest `rev`), its plain JSON padded to whole 4 KiB steps, sealed under the project key with its path bound in, its `rev` in it (CRYPTO_FORMAT §8); the GPU job never pulls, pushes or removes `marks/` (`BROWSER_DIRS`) | browser (presigned PUT, `POST /api/projects/{id}/marks/links`) | 14 days (from its last save) |
| `u/<user>/key.json` | `{v: 1, id}`: the account key's id (names it, reveals nothing) | Worker, from the page | none |
| `u/<user>/keybox.json` | the key boxes (each account key under the user's password), if the user chose one | Worker, from the page | none |
| `u/<user>/settings.json`, `favorites.json`, `orders.json` | CONTRACT §6 and the ★ / ✋ objects (no content) | Worker | none |
| `u/<user>/tasks.json` | `{v: 1, day, n}`: tasks sent to the GPU job that UTC day (start, ▶ Continue, edit, redo: the daily cap; an undo / redo of a page's text step is an edit) | Worker | none |
| `u/<user>/own.json` | `{v: 1, day, n, open}`: the pages lettered on the service's own cost that UTC day (price list v2: a free step whose page has no saved copy, a free text box on a page that came with a project file), and what the edits on their way were given; a project's deletion takes nothing out | Worker | none |
| `u/<user>/opens.json` | `{v: 1, day, ids}`: the project files opened that UTC day (project ids only, 1 or 0: a file that did not open) | Worker | none |
| `u/<user>/moves.json` | `{v: 1, day, n}`: the free undo / redo moves sent that UTC day (an edit marked `move: 1`, price list v2, on the light class: not among the day's tasks; its own cap; with `LIGHT_RUN` off a move goes to the GPU class and is one of the day's tasks), and "Undo this change" / added boxes taken away (`free`) | Worker | none |
| `u/<user>/drawopen.json` | `{v: 1, open: [[job, page, part, sealed size, expiry s] …]}`: the drawing upload links not expired yet (5 min), counted toward each project's `draw/` cap; expired entries dropped when the list is next written | Worker (`draw.js` `putLinks`) | none (goes with the account) |
| `u/<user>/added.json` | `{v: 1, at: [seconds]}`: the create times of the projects added in the last 24 h and not started (a start takes its time out, a deletion does not) | Worker | none |
| `u/<user>/jobs.json` | the list: rows `{id, title_enc, src_enc?, created, options, state, n_pages, n_done, reader}` + the Worker's own fields (`files`: object names, sealed sizes, kinds; `started`, `task_at`, `held`, `released`, `keyed`, `deleting` (the project's delete has started), `seen`: hashes of envelopes passed on in the last 11 minutes, those of the last 20 sent tasks for a day (a page whose answer was lost asks whether its task was taken), `mark`: the present task's mark `{m, at, r?}`, the first 24 hex digits of its envelope's hash and its `task_at`, never sent to the page, `nt`: the deletion notice's mark `{f, at, n, ok?, end?, late?, over?}`, times and counts only, never sent to the page) | Worker | none |
| `gone/<user>.json` | `{v: 1, at, done?}`: the mark of a deleted account (when; whether its sign-in user is gone too), written before its files go, so that a request of another tab still under way leaves nothing behind; no name, no address, no content; the next daily clean-up takes it away (at most 26 hours later) (`deploy/worker/src/account.js`, `sweep.js`) | Worker | none |
| `notice/state.json` | `{v: 1, page, after, day, n, at}`: the hourly deletion notice's place (the `u/` list cursor, the last account finished) and this UTC day's mail count; no user, no address (`deploy/worker/src/notice.js`) | Worker | none |
| `refund_wait/<user>/<reseller>/<order>/<key>.json` | `{v: 1, since, id, type, refund}`: a refund made at the reseller that waits for a project of the account to end (the event's id and type; order number, refund id, amounts, currency; no name, no address), one per order, gone within an hour of the project's end or with the account (`deploy/worker/src/refund_notes.js`) | Worker | none |

Lifecycle = the store's rule, counted from each object's own last write (a page lettered again, a drawing or a history
step saved late counts from then). Besides it, the Worker deletes every object of a project under `ch/` and `in/` when
the project leaves the list at 15 days old (`projects.js` `list`, at the next read of the list; not while it holds
pages), in the daily clean-up whether or not its user comes back (`sweep.js`, the Cron Trigger; a held project is
settled first), and at once on `POST …/delete`.
`<user>` = the JWT's `sub` (letters, digits, `-`, `_`). `<job>` = an id the Worker makes: `<yyyymmdd-hhmmss>_<6 random base32>`.

## Task sent to Modal (`POST <modal start URL>`, JSON; headers `Modal-Key`, `Modal-Secret`)
```json
{"user": "<user>", "job": "<job>", "action": "start" | "continue" | "edit" | "redo",
 "options": {…CONTRACT §2.1, fully resolved by the Worker (no content)…},
 "max_pages": 20,          // the pages held for the task + the pages lettered before it (continue): the count of
                           // separate pictures, else (a zip, a PDF, a strip: the Worker cannot count them) the plan's
                           // pages per project or the pages the user has, the smaller, all of it held; edit / redo:
                           // the pages lettered. The pipeline refuses a project with more pages before reading any
 "envelope": {"v": 1, "kid", "user", "job", "action", "t", "epk", "nonce", "ct"}}   // as the page sealed it
```
No `title`, `page`, `units`, `what`, `history`, `engine`: they are in the envelope (`fields`) or gone (engine a only); an
undo / redo of a page's history is an `edit` whose sealed fields are `{page, history, who?}` (CONTRACT §5.2), so the
Worker needs nothing of its own for it. Before
sending, the Worker checks the envelope's clear labels (user = the signed-in user, job and action = the route's, `kid`
known, `t` within −600 … +60 s, lengths) and that the SHA-256 of its `ct` was not passed on for this project in the last
11 minutes, or sent in the last day (409 `envelope_reused`; one that was refused or not sent does not count). Answer at once: `{"ok": true, "call": "<modal call id>"}`. The pipeline opens the envelope against
the time the task arrived, pulls and opens the sealed files into a memory folder, works, writes every project file back
sealed, `detail.enc` and the clear `status.json`, and drops the key in a `finally`.
One task per project at a time: the Worker refuses a second task while status.json says the project is active (or
carries the GPU job's `"open": 1`) and was written in the last 30 minutes, and for 35 minutes after any task was sent
until the pipeline's first write (the GPU job itself gives up after 1800 s in the queue; a run of more than 200 pages whose
container was taken away may go on later: docs/CONTRACT.md §5.2, *Long runs*). A running task keeps its
status.json fresh: every write while it runs is active and open (its opening write, the live progress), and a task
whose step says nothing for 600 s (`pipeline.HEARTBEAT`) writes it again, so only a container that died goes quiet for
30 minutes. States the
Worker makes itself: `queued` + `waiting_uploads` (created, not started), `failed` + `upload_incomplete` (no start 20
minutes after create; the PUT links live 15), `queued` + `starting`, `queued` + `gpu_wait` (no write 30 s after a GPU
task's claim: it waits for a free GPU container), `failed` + `not_picked_up` (no write within 35
minutes of a task), `failed` + `no_news` (an active or open state 30 minutes old). A status.json older than the one
the project's last hold was settled on (a lower `rev`, or the same `rev` and an earlier `updated`; kept on the row as
`settled_st`; a late
PUT that lands after newer ones) never settles a hold and never counts boxes: the Worker shows `failed` + `no_news` at
once when the task it is older than has settled, else after the task's 35 minutes, and settles a hold as it last saw the
project (an alarm). A status from before a task's claim that is not older than that is the project's latest word, as
above.
**Whose word a status.json is:** its `task.m` names the task that wrote it, and the row's `mark` the project's present
one. A status with another mark, of a task that arrived (`task.at`) before the present one was claimed, counts as not written since the present task: the project stays at work for that task's
35 minutes and its hold is not touched, so an earlier task that comes to its end late never gives back the credits of the
one sent since. The present task's own words are never taken for another's. Once its hold is settled, and wherever one of
the two has no mark or one of another form (an older row, an older GPU job, the Worker's own first status.json), the times
alone decide, as above. A task that came too late for a
card runs nothing and writes nothing; after the 35 minutes the Worker says it by itself, its hold given back in full: a
project that failed or was stopped shows `not_picked_up`, a finished one stays `done` with `edit_failed` / `redo_failed` +
`not_picked_up`, one at a question keeps its question.

## Translate step: engine a only in the hosted service
The translator runs inside the GPU container (Modal class `PipelineA`, L40S, `llm.mode = managed`: llama-server, GGUF +
mmproj from the Volume): with this translator page pictures and lines never leave it (PRIVACY_DESIGN §4); Hy4 Flash, if the user chooses it, goes to the Fireworks API (`deploy/fireworks.py`). Engine b (an outside OpenAI-style
endpoint) stays in the code for people who host the app themselves; the Worker sends no `engine` and has no switch.

## The text finder in the hosted container

The hosted pipeline runs the same worker stages as the local app, so the finder is not a second implementation: it is the
core's `finder` stage (`transapp/worker/finder.py`, `transapp/jobs.py` `_read`), reached through the same
`transapp.headless.Session`. What the hosted side adds is only its **files on the Volume** and its **[finder] config**, and
the option, which the Worker already sends (`deploy/worker/src/userdata.js`: `finder`, default true, as in the local app).

**Models** (`modal_app.MODEL_FILES`, by the same relative names as `transapp/config.py`'s defaults) — the Volume holds
these five and nothing else for the finder:

| Volume path | what | bytes |
|---|---|---|
| `qwen4/Qwen4-35B-A3B-p152s-00001-of-00002.gguf` | fast (slimmed) model, shard 1 | 10,045,957,920 |
| `qwen4/Qwen4-35B-A3B-p152s-00002-of-00002.gguf` | fast model, shard 2 — **the same bytes as the stock shard 2** | 11,520,258,240 |
| `qwen4/Qwen4-35B-A3B-UD-Q4_K_XL-00001-of-00002.gguf` | stock model, shard 1 | 24,719,106,144 |
| `qwen4/Qwen4-35B-A3B-UD-Q4_K_XL-00002-of-00002.gguf` | stock model, shard 2 | 11,520,258,240 |
| `qwen4/mmproj-F16.gguf` | the projector both models use | 899,283,200 |

**The two builds are compiled into the image, not copied to the Volume.** `modal_app.FINDER_BUILDS` pins each to its tag
and the commit that tag named, clones upstream llama.cpp, and builds **one target** with the translator's own cmake flags
(`GGML_CUDA=ON`, `GGML_NATIVE=OFF`, `CMAKE_CUDA_ARCHITECTURES=89`, `LLAMA_BUILD_TESTS=OFF`, the libcuda linker flag):

| pass | tag | commit | lands in |
|---|---|---|---|
| fast | `b13017` | `f5e106b4e28cd3d25dbb394bf8fd4bd1db02e49a` | `/opt/llama-finder-fast/build/bin` |
| stock | `b12994` | `c3e91d61a262592ee475a3f8fd4c48253a0e4432` | `/opt/llama-finder-stock/build/bin` |

`engine_env()` gives those absolute paths as `TRANSAPP_FINDER_{FAST,STOCK}_SERVER_BIN` / `_LIB_DIR`, and
`config.finder_section` keeps an absolute path as it is (only relative paths are resolved under `paths.models`). The
reason not to ship a `llama-server` on the Volume: these builds are **dynamic** — `libllama`, the `libggml*` modules,
`libmtmd` and the CUDA backend .so — so the binary alone cannot start, and a binary compiled on someone's machine is not a
repeatable deploy. The fast build is upstream `b13017` plus an inert statistics patch only, and the finder's
`--spec-type draft-mtp` args are upstream at that tag, so the tag is what is built.

**The shard-2 duplication is a fact of the naming rule, not a choice.** `config.finder_missing` derives a model's other
shards from its own file name (`…-00001-of-00002.gguf` → `…-00002-of-00002.gguf`, next to it), so the fast model needs a
file *called* `Qwen4-35B-A3B-p152s-00002-of-00002.gguf` although its bytes are the stock shard 2 (the P152s build was made
to load it; our build record lists shard 2 as a link to the stock
file). Storing both names costs the Volume **11.52 GB of duplicate bytes** (58.70 GB of files against 47.18 GB of distinct
bytes). Shrinking that needs a naming rule that can point at another model's shard — a change in `transapp/`, not in
`deploy/`.

**VRAM, as measured (facts, not a card choice):**

| server | VRAM |
|---|---|
| fast (P152s + stock F16 mmproj) | loaded ≈ 10,270 MiB, peak ≈ 10,545 MiB |
| stock re-run (UD-Q4_K_XL + F16 mmproj) | peak 10,175 – 10,225 MiB |
| fast, 8-bit-projector arm (not blind-checked) | peak 10,267 – 10,309 MiB |

Source: our own measurements (12,288 MiB card; the F16 fast server fits
while the card's other users hold at most ≈ 1,700 MiB). The translator model's own peak, from our own measurements:
≈ 9.66 GiB after load, peak ≈ 9.92 GiB; its projector costs ≈ 1.35 GiB
and ≈ 230 – 300 image tokens a page.

**One at a time or both resident.** The finder runs its two passes **one after the other, on one port**
(`[finder] port`, 8198): the fast server is stopped before the stock server starts, and both are stopped when the finder
stage ends (`finder.Server`, one `with` block per role). So the finder never needs the fast and stock models resident
together — at most **one finder server (≈ 10.5 GiB peak)** is on the card at any moment.

`[finder] on` / the project option decide whether the stage runs at all. **Both are resident together on this container.**
`TRANSAPP_GPU_EXCLUSIVE` is false, and `jobs._gpu_stage` stops the translator before a GPU stage only when the gate is
exclusive — so with the hosted config the translator stays loaded while the finder runs, and the finder's own two passes run
one after the other on one port. The card therefore holds, at the peak: the translator (≈ 9.9 GiB) + one finder pass
(≈ 10.5 GiB) ≈ **20.4 GiB**, well inside the L40S's 48 GB. The finder's two passes never need to be resident together.

## Worker routes (CONTRACT §5.2; `deploy/worker/README.md` "Routes" has every body and the error codes)
| Route | In the cloud |
|---|---|
| `GET /api/info` | static: `langs.describe()` + features (`links: false`, `uploads: "direct"`, `events: "poll"`, `stop: false`, `download: false`, `signin`, `legal`, `pay`, `crypto: {v: 1, pipeline: {kid, pub}, build}`) built at deploy time into `info.json` |
| `GET /api/time` | `{now}`: the `t` of an envelope comes from the Worker's clock |
| `GET /api/account` | `{user, plan, credits, free_left, available, free_back, limits, tasks_used, key: {id, box, boxes?, code?}, paid_credits, free_credits, expiring}` |
| `PUT /api/key`, `POST /api/key/reset`, `POST /api/key/fresh`, `GET` · `PUT` · `DELETE /api/keybox` | the id of the account's first key, "Start fresh" (the projects under keys this device does not hold go, each named by the question; no box, not the first key), and the key boxes, shape-checked, none left out while its key has a project |
| `POST /api/projects` | `{options, pages, files: [{obj, size, kind}]}` → `{id, uploads: [{obj, url, headers}]}` (presigned PUT, 15 min, 60 for a big project, `application/octet-stream`, each link signing its file's announced size); limits on the page's page count and the sealed sizes; 429 `too_many_pending` (10 projects added and not started in 24 h, `u/<user>/added.json`) |
| `PUT /api/projects/{id}/key` | `{key, title_enc}` once; a start without it is refused |
| `POST …/start`, `…/resume`, `…/edit`, `…/redo` | `{envelope}` → task `start` / `continue` / `edit` / `redo`; start holds the pages of the task (`max_pages` above), ▶ Continue the same for the pages left (409 `pages_held`, 402 `continue_needs_credits` / `not_enough_pages`; 409 `nothing_to_continue` for a project that ended done with every page lettered); edit / redo hold no pages and are only for a project whose pages are all lettered (409 `not_finished`). Every task sent (start, ▶ Continue, edit, redo) takes one of the day's tasks (429 `too_many_tasks`), given back when the hold or the send fails |
| `GET /api/projects` | rows with `title_enc` (no title); active / held ones refreshed from their status.json |
| `GET /api/projects/{id}` | status.json + `{id, created, options, title_enc, reader, key, detail: {url, expires} \| null}` |
| `GET /api/projects/{id}/file/{src\|out\|clean}/{name}` | with `Accept: application/json`: `{url, expires}` (presigned GET, 1 h) of a sealed file; a plain link: 302 |
| `POST …/rename` (`{title_enc}`), `…/reader` | `meta.json` + the row |
| `POST …/delete` | the row marked `deleting` (nothing begins in it from then on; a deletion cut short is finished by the same call, at once), then every object under `in/<user>/<job>/` and `ch/<user>/<job>/` (paged: 1 000 a listing; `draw/` included), the row, its ★ |
| `POST …/draw/links`, `GET …/draw/links?page=`, `GET …/draw` | 🎨 a page's drawing layers (`draw.js`): presigned PUT links that bind the sealed size, removal of parts, fresh GET links (5 min), the list of pages with a drawing; no credits, no task, also while a task runs; caps 24 MB a layer, 1 MB the JSON, 1 GB a project (`LIMIT_DRAW_*` vars); saves per user under `RATE_DRAW` (bound in `wrangler.toml`; unbound: `RATE_API` only). The hosted page seals the layers in the browser (`web/draw_cloud.js`) |
| `GET /api/projects/{id}/marks/links`, `POST /api/projects/{id}/marks/links` `{size, rev}` | ☑ the project's marked lines (`marks.js`): a fresh GET link of the newest sealed set and its `rev` (null = none; older ones removed), or a presigned PUT link of `marks/marks.<rev>.json.enc` for a `rev` above the newest (else 409 `marks_moved`) binding a sealed size of whole 4 KiB plain steps (cap `LIMIT_MARKS_KB`, default 256 KiB of plain text: 413 `marks_too_large`); no removal route, no credits, no task, also while a task runs; link requests share the `RATE_DRAW` budget (429 `rate_limited_marks`). The hosted page keeps the set (`web/marks_cloud.js`) |
| `POST /api/account/delete` | `{refund: true \| false}`; held pages settled; the kept record moved and the account's rows deleted (`rpc/retire_account`, one transaction); `u/<user>/`, `in/<user>/`, `ch/<user>/`; then the Supabase sign-in user (admin API). `?dry=1`: what would be kept and each purchase's refund, nothing changed. Bought credits past 120 days (not Korean) are forfeited, the page warns first |
| `POST /api/account/refund` | `{orders}`: those purchases' unused paid credits off the balance, the refund owed to the operator; `?dry=1` the purchases and amounts |
| `POST /api/refund/claim` | no sign-in, 3 a minute per address: a deleted account's purchase becomes claimed; the same answer for any order |
| `GET /api/account/history` | the user's own credit history (ledger rows, per-project pages / free pages / credits, balance) as JSON, `?format=csv` as a file |
| `POST …/stop`, `GET …/download`, `/api/events` | not in the cloud (409 / 404 with a code) |
| favorites, orders, settings | `u/<user>/*.json` |
| `POST /webhooks/polar` | signature check, credits added once per event id; without the provider's secret: 503 `payments_off` |
| `GET /fonts/{file}` | the bucket's `fonts/<file>` streamed by the Worker itself (the page's @font-face files; only the names `/api/info` `faces` lists; GET / HEAD, the API's CORS, `Cache-Control: public, max-age=31536000, immutable`, ETag / 304, a copy in the Cache API on a custom domain; none on `*.workers.dev`, where the Cache API does nothing); no redirect: a CORS request redirected to the store reaches it as `Origin: null` |

Every refusal: `{"error": "<fixed sentence>", "code": "<word>", …numbers}`; no sentence carries what the user sent.
Logs: fixed words, route, status, user id at most (`[observability]`: invocation logs off, traces off).

**Deletion and the database** (the least measure that breaks none of the EU, US, Korean and Japanese rules; Korea's
e-commerce act §6 + decree §6 ① is the one that makes us keep anything). `credits_ledger` and `jobs` reference the Auth user with `on delete restrict`: the user
cannot be deleted, by the Worker or by hand, before `retire_account` (`schema.sql`) has, in one transaction, moved the
kept record to the separate schema `retention` (not served by the REST API; RLS without policies; service role only)
and deleted the account's rows. Kept, under a random `retention_id` per account (no user id, no e-mail, no project id,
days only): purchases (provider, order number, credits, price paid, unused paid credits and their refund: owed,
claimable, claimable until a day, claimed, paid, forfeited, void or lapsed) and refunds, paid usage per project (day,
pages, credits, engine), the closing count of unused paid credits (`refund_owed` · `claimable` · `forfeited` · `none`),
the deletion log; 5 years (a Korean purchase with unused paid credits: 5 years from the deletion day, the claim period),
disputes (by hand) 3 years. No billing country is copied into `retention.records`. A user who never paid leaves the deletion log only. Purged daily
by the Worker's Cron Trigger (`purge_retained`, which also drops `webhook_events` older than 30 days). Everything else
goes at once: R2 objects, profile, ledger rows, holds, free pages, the sign-in user and its e-mail. Before deleting, the
user can save `GET /api/account/history` (decree §6 ② 1); later, a former user quoting an order number is answered from
`retention.records` (decree §6 ② 2). The order (settle, move, objects, sign-in user) makes each step safe to repeat.

Credits: pages are held at start (free pages first): the count of separate pictures, else the whole allowance (an
archive, a PDF, a strip). A task's `max_pages` never exceeds its hold (+ the pages lettered before), so nothing is
lettered beyond it (pages over the hold at settle are only logged as an alarm, not charged). The pages not lettered come
back when the project is settled: at the first read of a final state, and before every new hold (create, start, every
task), so a finished project nobody opened gives back what it did not use first. Hold and settle are the SQL functions `hold_pages` / `settle_pages` (`schema.sql`), which
lock the user's profile row, so two starts at once cannot spend the same pages; edit / redo cost no credits and are only for a fully lettered project; ▶ Continue holds only the missing pages (a project started in an earlier month takes no free pages: credits, or 402 `continue_needs_credits`); one purchase adds once (the payment's own id is the ledger
row's unique `ref`). A buy button passes a random order reference, never the account id: `POST /api/pay/polar` makes it and
keeps it with the signed-in user (`pay_refs`, 30 days), the page opens the pack's Checkout Link with `?reference_id=<it>`
(Polar copies it into the checkout's metadata and from there to the order), and `pay_polar.js` reads the user back from
`metadata.reference_id` alone. No e-mail is passed to the checkout.

**Paid credits** (`schema.sql` "paid credits: lots, refunds, expiry"; tests `test/refund.test.mjs`). Each purchase is a
lot: its `credits_ledger` row holds the credits, the price paid, the currency and the buyer's billing country (from the
webhook: Polar's `billing_address.country`; null when not known). How much of each lot is unused is derived from the ledger, never stored: free credits (grants) are spent first,
then the lots oldest first. Refund of a lot's unused part = unused × price per credit × 100 % when bought
14 days ago or less (also partly used), × 90 % (fee 10 %) until 120 days after the purchase, then nothing
(`past_12_months`: still usable until it lapses), rounded down to the minor unit; a Korean lot (country `KR`, or no
country and paid in KRW: `lot_is_kr`) keeps 90 % for its 5 years; 100 % whenever the operator refunds for our closure of
the account, the end of the service or a service that did not work as promised; nothing for a lot charged back or bought
by fraud; free credits and the monthly free pages never. Deleting the account: refund now, or claimable with the order
number (a Korean lot for 5 years from the deletion day, any other until 120 days after its purchase); a lot past 120
days that is not Korean is forfeited (the delete box warns first: `paid_credits_forfeited`). Paid credits lapse 5 years after their purchase (`expire_lots`, daily; the page
shows `expiring` 30 / 14 / 7 days before: there is no mail sender). The operator pays every refund at the reseller to the
original payment method within 3 business days (`refunds_owed`; no reseller API is called). The reseller's signed refund
event (Polar's `order.refunded`) marks it paid and takes back the refunded share of
the purchase's credits still unused (`worker/src/pay_refund.js`), also for refunds made at the reseller without
`refunds_owed`; `mark_refund_paid` stays for refunds paid outside the reseller and deleted accounts.
**Rule: never close (delete, suspend or empty) an account for inactivity while it holds paid credits.** That would be
our closure of the account, which owes a 100 % refund. Nothing in this repository closes accounts on its own (the
only deletion is `POST /api/account/delete`, asked by the user; R2's lifecycle rules and the list's age limit expire projects
under `in/` and `ch/`, never `u/` or the database). Anyone adding an inactivity rule must exclude accounts with unused
paid credits (`credit_lots` → `paid` > 0) or refund them in full first (`operator_refund … 'closure'`).
**Japan watch** (an off fallback; Japan is treated like every country): the daily log line sums the unused paid value per currency (`unused_paid_value`); past ¥10M (Payment
Services Act §14, measured on 31 March and 30 September) the operator files and sets `JP_REFUND_RESTRICTED = "1"`:
JPY purchases are then not refundable on deletion or on request (each such lot says `jp_restricted`).

## The page in the cloud (`web/cloud.js`; chosen by `GET /api/info` `features.cloud`)
- **Sign-in:** Supabase Auth REST with the publishable key in `apikey`: `POST /auth/v1/otp?redirect_to=<page>` (link +
  6-digit code), `POST /auth/v1/verify {type: "email", email, token}`, OAuth `GET /auth/v1/authorize?provider=…&redirect_to=`
  (a sign-in counts only in the browser that started it. The e-mail's link is the page with
  `#token_hash=…&type=email` (`deploy/EMAIL_TEMPLATES.md`): `POST /auth/v1/verify {type: "email", token_hash}` is sent
  only when this browser started an e-mail sign-in (`localStorage` `transapp_signin_pending`, a list of up to 5
  [{email, nonce, until}], one per address: until signed in by any way, or 1 hour; the link opens in a new tab), and the
  session is kept only if it is of one of those addresses (else `/logout?scope=local`); without one nothing is sent and
  the box says where the link works, so the link and its code stay good there. The 6-digit code counts only in this
  browser, for a started address as typed in the field; signed out at the load, Sign in then shows the code row (no box
  on arrival), with the address filled in and named only in the tab that asked, also after its reload (`sessionStorage`
  `transapp_signin_tab`): another tab may be another person on a shared browser, who types the address. Stated limit:
  on a shared browser, within the hour of a sign-in someone started there and left, that person could forward their own
  link to the next one, which would sign the next one in to the sender's account (the same risk again, but only in the same
  browser and within that hour). Providers: PKCE, `/authorize`
  carries `code_challenge` + `code_challenge_method=s256`, the way back `?code=`, which `POST /auth/v1/token?grant_type=pkce
  {auth_code, code_verifier}` turns into a session only with the tab's `code_verifier` (`sessionStorage`
  `transapp_signin_pkce`, until the next load). A session in the URL fragment is never taken, a `?code=` without the tab's
  verifier is dropped unsent: a forwarded link or a made-up address would sign the visitor in to someone else's
  account. An error comes back in the fragment and the query, both taken out of the address bar; the tab marks the
  provider it went to in `sessionStorage` `transapp_signin_via` until the next load, so its error never reads as an
  e-mail link's), `POST /auth/v1/token?grant_type=refresh_token` a minute before it runs
  out and on an API 401, `POST /auth/v1/logout`. Kept in `localStorage` `transapp_session_v1`. A 401 the refresh cannot
  mend opens the sign-in box. The box holds the two required ticks (age 14 or older; the terms and the privacy policy)
and a line on where the data is processed.
- **Uploads:** limits and pages left checked first; `POST /api/projects` (JSON) → `PUT` per file with the given headers
  (progress per file and in total, a failed file tried twice more) → `POST …/start`; a refused start deletes the new
  project again. "Not enough pages" (402 or the page's own check) opens the account box: pages left, when the free pages
  come back, and the buy buttons, or "more pages can be bought soon" when `pay` has no value.
- **Progress:** `GET /api/projects/{id}` every 2 s while the open project is active, the list every 2 s while any is;
  nothing while the tab is hidden; at once on return.
- **Pictures:** the file route with `Accept: application/json`; the link is cached until 5 minutes before it runs out; a
  picture the store refuses (expired) is asked for again. No token in any address.
- **Drawing (🎨):** the layers are sealed in the page and stored through `POST …/draw/links` (`web/draw_cloud.js`,
  CONTRACT §5.2); 📥's zip holds each page with its saved drawing flattened.
- **Marked lines (☑):** the set is one object sealed in the page and stored through `…/marks/links`
  (`web/marks_cloud.js`, CONTRACT §5.2, CRYPTO_FORMAT §8); "⚙ Redo with this app" = one sealed edit task per page (one
  of the day's tasks each; a fix, its price shown first), the comment inside it as the translator's hint.
- **Undo / redo (↶ ↷):** one history per page (`web/history_cloud.js`): the text steps come from the sealed detail and
  are undone or redone by an edit task (free, one of the day's free moves (`move: 1`), not of its tasks: CONTRACT §5.2
  "The free group", "↶ / ↷ from a step's saved page"; a change over many pages is one step for all of
  them; the page is locked until it is put back);
  the drawing steps are kept by the page with the drawing and stepped at once, without a task.
- **Not in the cloud:** the link field and ✎ links, ⏹ (hidden), the server's .cbz (📥 zips the pictures in the page),
  🧹 and the translator chip.
- **Legal:** `web/legal/terms.html` (terms + acceptable use), `privacy.html`, `refund.html`, with `{{…}}` placeholders
  and ❓ marks left for the operator (the release tool refuses a deployment release while any is left: `deploy/RUNBOOK.md`);
  footer links when `features.legal`.
- **The site** (`deploy/site/wrangler.toml`: an assets-only Worker, no code of ours; `https://willtoon.<subdomain>.workers.dev`;
  version URLs and logs off): `web/_redirects` serves `/static/*` from the root (index.html loads `/static/…` as the
  local server does), `web/_headers` sets the CSP, `web/.assetsignore` keeps dot files out of the upload.
- **Local stand:** `deploy/tools/node/bin/node deploy/devstand/stand.mjs` (the Worker's own handler with fake R2 /
  Supabase / Modal; the fake pipeline opens envelopes with a key pair made at start, reads the sealed uploads, writes
  sealed pictures, `detail.enc` and the clear `status.json`: `deploy/worker/testlib/pipeline.mjs`) and its test
  `node tests/ui_cloud.js` (the page's browser test, not published; it needs the page to speak §5.2).

Accounts, credits and limits (Supabase tables `profiles`, `credits_ledger`, `jobs`, `webhook_events`);
the Worker is the only writer. Limits at start: pages per job 20 free / 500 paid, 10 MB per page, 300 MB per archive (1,000 MB paid),
a project's files together 200 MB free / 2,000 MB paid (`LIMIT_FREE_PROJECT_MB` / `LIMIT_PAID_PROJECT_MB`),
1 / 2 jobs at once, 5 job starts per 60 s per user, 300 requests per 60 s per user, 10 projects added and not started
(per day), 30 free pages a month, 120 requests per 60 s per address for what needs no sign-in and for failed sign-ins
(`RATE_IP`), 20 free / 1000 paid tasks sent to the GPU job per UTC day (start, ▶ Continue, edit, redo, whether
they hold pages or not; `LIMIT_FREE_TASKS_PER_DAY` / `LIMIT_PAID_TASKS_PER_DAY`; 429 `too_many_tasks`), 60 drawing saves and marked-lines writes together per 60 s per user (`RATE_DRAW`); guest (anonymous)
Supabase sessions are refused. A closed account (no `profiles` row: the deletion removed it) is refused every write
with a token still valid (401 `account_closed`), except the deletion itself; `schema.sql` gives every older sign-in user
a `profiles` row (not one whose deletion is under way). The GPU job's own limits: at most 500 pages a task
(`MAX_PAGES`; 200 when deployed without `WILLTOON_BIG_PROJECTS=1`), a page inside a zip / cbz at most 10 MB, a zip's pages at most 2000 MB unpacked (200 × 10 MB; checked from
the zip's directory before anything is unpacked: `too_big`), `deploy/modal_app.py` `MAX_PAGES`, `PAGE_MB`.

## What the Worker guards, and what is left before launch (`deploy/worker/src`; tests in `test/launch.test.mjs`)
- ✅ **Sealed data only:** the Worker speaks CONTRACT §5.2 only (tests: `test/projects.test.mjs`,
  `account.test.mjs`, `envelope.test.mjs`, and `privacy.test.mjs`: marker strings as title, file names, page text and an
  edited line never appear in R2 outside sealed bytes, in Supabase, in a task, an answer or a log line). Left open: the
  first `PUT /api/key` of an account is not guarded against two devices at the same moment (the etag guard covers only
  an existing object); an archive's, a PDF's or a strip's page count is unknown to the Worker: the whole allowance is
  held and `max_pages` = the hold (tests: `test/money.test.mjs`).
- ✅ **Holding pages atomically:** `hold_pages` / `settle_pages` in `schema.sql` lock the user's profile row; the Worker
  calls them (`/rest/v1/rpc/…`, execute granted to `service_role` only); the fake database has the same rules. Tests: two
  projects started at once (one 402, balance never below zero), the same project twice (one task, 409), concurrent holds.
- ✅ **A scroll strip's pieces** are held in advance (the whole allowance, `max_pages` = the hold); what the pieces do not
  use comes back at settle. Tests: `test/money.test.mjs`, credits and free-page cases.
- ✅ **Refunds of unused paid credits:** the refund line above; the operator pays refunds by hand (SQL functions); the
  reseller's refund events take the credits back (`test/refund_takeback.test.mjs`; a part smaller than the refund line's
  amount stays the operator's: taking a part and leaving the purchase open needs a schema change); its dispute events
  take the unused credits at once and give them back when the dispute is won (`test/refund_rules.test.mjs`).
  ⏸ Left: an e-mail reminder before expiry (needs a mail sender).
- ✅ **The first upload without a payment provider:** the webhook secret is not in `[secrets] required`, `CREDIT_PACKS
  = '{}'`; the webhook answers 503 "payments are not set up yet", free pages work; `info.json` `pay: {}`. Tests: both
  set-ups, and `wrangler.toml` itself; `wrangler deploy --dry-run` (Wrangler 4.167.0) bundles the real config.
- ✅ **Names** (`willtoon-api`, bucket / site Worker / Modal app `willtoon`, Volume `willtoon-models`) agree in `wrangler.toml`,
  `deploy/site/wrangler.toml`, the README and tests; `rtl` and `direction` pass from the create body or the saved settings to the task untouched (test).
- ✅ **`?token=`** is taken nowhere (the page asks for picture links with the header); tested.
- ✅ **Guards in the Worker**: pages per project, file size (announced and at start), a project's files together
  (200 MB free / 2,000 MB paid plaintext, from the announced sealed sizes, at create: 413 `project_too_large`; the GPU job
  opens every upload in its memory before it can count a page, and itself refuses a project whose uploads' sealed sizes
  sum to more than 2,000 MB + the sealing's bytes before fetching one: `too_big`),
  jobs at once, starts per minute, requests per minute, free pages per month, GPU tasks per UTC day (start, ▶ Continue,
  edit, redo), projects added and not started (10 per 24 h, counted by create: deleting one frees no place),
  per-address limit on signed-out requests and failed sign-ins (`RATE_IP`), guest (anonymous) sessions refused: each tested.
  **Not in the Worker:** the sign-up check (the page's Turnstile widget; the sign-in service checks its token, its
  CAPTCHA setting on). **Left:** Turnstile on job starts (page + a Siteverify secret); a picture's pixel size (≤ 6,000 px: the pipeline). Every project upload link signs the size
  the page announced (Content-Length, as the drawing links do; the announced size is checked against the kind's limit at create, and
  at the start each stored object must be exactly its announced size: a shorter one counts as not uploaded, a larger one is refused,
  both removed), so what one account's links can store in a day is 10 creates × the files of a project × their announced sizes,
  kept ≤ 1 day when never started (the `in/` lifecycle rule; a deleted project's links stay valid for their 15 minutes, a big one's for 60, and what still arrives by one goes by the same rule, a drawing by the `ch/` rule). R2 refuses
  a body of another size on such a link (403, nothing stored; tested on the real store 2026-12-20); left: `cpu_ms` (`[limits]`, Workers Paid); dashboard caps (the operator's runbook).
  The jobs-at-once count and the project's place among them are one guarded write of
  the account's list (`jobs.json`, its etag): of two starts or tasks of different projects at the same moment one passes,
  the other gets 429 `jobs_at_once` (tested); pages are held atomically by the ledger. A ▶ Continue of a project started
  in an earlier month takes no free pages (`hold_pages`): credits, or 402 `continue_needs_credits`. Two tasks of one
  project at the same moment: one is sent, the other gets 409 `busy` (its claim, in the envelope's guarded write; tested).
- **Who may reach what:** every route takes the user from the verified JWT only; project ids resolve only
  through the user's own `jobs.json` (another user's id = 404, tested); keys are `<prefix>/<sub>/<id>/<checked name>`;
  presigned links only for the user's `in/` and `ch/` (the listed `fonts/` are streamed by the Worker); webhooks are limited per address before the body is read, then check the
  signature before anything else and answer 503 without a secret; CORS only for `ALLOWED_ORIGINS`; no secret in an answer or a log; no token in an
  address; the translator service's own error text goes to the log only, never into an answer; a page file name is
  checked before a link is signed for it; anonymous sessions are refused; the SQL functions are not executable by
  `anon`; unstarted projects are bounded; signed-out requests are limited per address.
- ✅ **Turnstile on sign-up** (e-mail sign-in): the page shows the check (`GET /api/signin/check`, the Worker's frame;
  `GET /api/info` `features.signin_check`) and sends its token as `captcha_token` with the sign-in request; the sign-in
  service checks it (its CAPTCHA setting is on). Sign in with Google is not behind it (Google's own sign-in; the free
  allowance's guards apply to it too).
- ✅ `deploy/pipeline.py` uses `headless.Session(llm=, gate=)` (a warm container keeps the model loaded) and
  `Session.settle` (a project a killed container left active); its own `_settle` only as a fallback for a core without it.
- The presigned-URL signing is checked against the S3 reference example (test `sigv4.test.mjs`); the JWT check takes ES256 /
  RS256 keys from the project's JWKS only (no shared secret, `none` / HS256 refused). Both ran against the real services in the sandbox runs
  (deploy/worker/README.md "What ran on the real services").

## Not decided here
Whether an outside endpoint (engine b; the hosted service has none) takes the page picture and the JSON schema as `transapp/llm.py` sends
them. (Decided: Modal's region is the US, `modal_app.REGION`, as the privacy page says.) The code here runs on the real services since the sandbox runs
(deploy/worker/README.md "What ran on the real services"); the cold start per engine is measured there.
