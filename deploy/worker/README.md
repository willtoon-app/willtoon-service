# Cloud API: the Cloudflare Worker (Willtoon: Worker `willtoon-api`, bucket `willtoon`, site Worker `willtoon`, Modal app `willtoon` + Volume `willtoon-models`)

The `/api` routes of `transapp/server.py` for the cloud in the **encrypted dialect only** (docs/CONTRACT.md §5.2,
`deploy/PRIVACY_DESIGN.md`, formats in `docs/CRYPTO_FORMAT.md`), per signed-in user, as designed in `deploy/DESIGN.md`.
There is no plaintext mode and nothing to switch: the Worker never holds a key, stores the sealed blobs the page sends,
presigns sealed uploads and pictures, and passes each task's sealed envelope on unopened after checking its clear labels.
No npm dependency; plain ES modules. It serves the hosted service; payments go through the Polar sandbox
account until launch.

| File | What |
|---|---|
| `src/index.js` | entry: CORS, sign-in, rate limit, router, `/api/info`, `/api/time`, ★ / ✋ / settings, `/fonts/*`, webhooks |
| `src/projects.js` | the project routes (R2 state, `status.json`, envelopes passed on once, tasks to Modal, holds / settles credits) |
| `src/box.js` | the box rule (`BOX_BILLING`): the price list, the counts of a `status.json` (`bx`), the formula, the quote, what a settle is told |
| `src/draw.js` | 🎨 the page's drawing layers and the layer snapshots of its undo steps: upload links that bind the sealed size, removal of parts, download links, the list of pages with a drawing, the open upload links (`u/<user>/drawopen.json`) |
| `src/account.js` | `/api/account`, `/api/key`, `/api/key/reset`, `/api/key/fresh`, `/api/keybox`, `/api/account/delete` (+ `?dry=1`), `/api/account/history` |
| `src/blobs.js` | shape checks of the opaque blobs (wrapped key, sealed title, key box, account id) and of an envelope's clear labels |
| `src/userdata.js` | ★ favorites, ✋ orders, settings, `resolve_options` (port of `transapp/store.py` + `jobs.py`) |
| `src/limits.js` | every limit (each one a `[vars]` entry), sealed sizes; the rate limits are the `[[ratelimits]]` bindings |
| `src/auth.js` | Supabase JWT check against its JWKS (ES256 / RS256, WebCrypto) |
| `src/agent_pair.js` | `POST /api/agent/pair`: the tab's one-time ticket for the agent relay, announced to the relay through the `RELAY_PAIR` service binding (the relay never sees the sign-in; `deploy/relay/DESIGN.md` §5) |
| `src/r2.js`, `src/sigv4.js` | R2 binding + presigned URLs (SigV4 by hand), paged deletion |
| `src/ledger.js` | Supabase REST: plan, credits, holds / settles (the SQL functions of `schema.sql`), webhook events, the credit history, `retire_account` / `purge_retained`; the Auth admin delete |
| `src/modal.js` | the task POST to Modal (proxy auth) |
| `src/http.js` | answers, the one error type (`{error, code, …numbers}`), body limits, the log line |
| `src/seller.js` | `GET /api/seller` (the Korean terms page's seller box: the operator's name, address and phone from three secrets, no-store, noindex; with `?at=front` the Korean pages' bottom line, five secrets, only while real payments are on: `payLive`) and the API host's `/robots.txt` |
| `src/pay_polar.js`, `src/pay_common.js` | payment webhooks |
| `src/notice.js`, `src/notice_mail.js` | the deletion notice (hosted only): the hourly run that mails each project once, 72 hours before its deletion, and the mail in all of the page's languages (another language than English: with English below; "The deletion notice" below) |
| `src/pay_refund.js` | a refund made at the reseller takes its credits back (Polar's `order.refunded`) |
| `src/refund_notes.js` | a refund that had to wait for a running project: its note in R2 (`refund_wait/`), taken by the hourly job, the account's deletion or the reseller's own repeat, whichever comes first |
| `src/info_data.js`, `info.json` | written by `build_info.py`: what `GET /api/info` answers |
| `wrangler.toml` | bindings, vars, names of the secrets, logs, the two Cron Triggers (the daily job; the hourly one: waiting refunds, the deletion notice) |
| `schema.sql` | the four Supabase tables (+ the `credit_balances` view) with Row Level Security; the separate `retention` schema (what account deletion keeps) with `retire_account` / `purge_retained` |
| `test/*.test.mjs`, `testlib/` | tests with in-memory fakes (R2, rate limiter, Supabase incl. the admin delete, Modal) and a fake pipeline that opens what the page sealed (`testlib/pipeline.mjs`, also the local stand's) |

Tests: `node --test deploy/worker/test/` (Node 18 / 20); on Node 22+ `node --test "deploy/worker/test/*.test.mjs"`. They
take `LIMIT_PAID_PAGES_PER_JOB` from `wrangler.toml`: run them again after changing it.
`test/privacy.test.mjs` drives a whole project with marker strings as title, file names, page text and an edited line
(sealed with `web/crypto.js`) and fails if a marker shows in any R2 object, Supabase row, task, answer or log line;
`test/envelope.test.mjs` opens both envelopes of `tests/vectors/crypto_v1.json` with the fake pipeline's opener.
`test/deletion.test.mjs`: what account deletion keeps (exact fields), repeats and half-way failures, the purge at 3 / 5
years, the history route and CSV, refund and delete; the privacy test also runs the deletion path, the refund routes
and the claim with an e-mail marker. `test/refund.test.mjs`: the refund line (spending order and each purchase's
unused count, 100 % / 90 % / none after 120 days, a Korean purchase's 5 years, chargebacks, the claim and its limit,
the refund without deleting, expiry and its notices, the Japan switch, the webhooks' prices and billing country,
schema.sql and its twin naming the same functions). `test/caps.test.mjs`: the
daily cap of GPU tasks (every kind counted: start, ▶ Continue, edit, redo; the next UTC day, no reset by any route, a
task not sent not counted, the paid cap, two at once, ▶ Continue with nothing left refused).
`test/payref.test.mjs`: the daily cap of new order references (closed on failure) and an order reference
kept once its order is credited (replays, a second checkout with it, refunds after it).
`test/refund_takeback.test.mjs`: refunds made at the reseller (full, partial, parts adding up, repeated, out of order;
after partial use and after all was spent; free credits untouched; the account's own refund paid at the reseller; a
charged-back purchase; unknown orders and a deleted account; a running project; a part, then the
account's own refund, the deletion's or the operator's, paying only the rest).
`test/late_back.test.mjs`: credits a project gives back to a purchase closed before it ended (disputed, charged back,
refunded, lapsed, the account deleted; one or two purchases), the same lines as in `test/schema_pg.sql`; a refund, a
dispute and a project's end at any moment of the event's calls and in any order.
`test/body_limits.test.mjs`: bodies read only up to their limit (5 MiB streamed without `Content-Length` to a JSON
route and to the webhook, a `Content-Length` over the limit, exactly the limit, characters split across pieces).
`test/closed.test.mjs`: a closed account's still-valid token writes nothing; the deletion is never locked out.
The box rule: `test/box.test.mjs` (the formula, the counts' bounds, the quote, what a settle is told),
`test/box_edit.test.mjs` (the paid edit: its price against the view's terms, free and paid added boxes, refusals, Hy4 Flash
and a translator switch, the limit's budget counted as held),
`test/box_flow.test.mjs` (whole projects against a small model of the GPU job, `testlib/box_gpu.mjs`: quote and
confirm, a changed quote, failures on our side and their give-back, stops, edits, archives, Hy4 Flash, the history and CSV,
the daily self-check, a status that cannot be read, and calls cut short at a chosen write, `testlib/cut.mjs`: the
Worker gone after its hold, before it, after its send) and `test/box_random.test.mjs`: made-up accounts doing random
steps (starts, confirms, continues, edits, redos, reads, deletions, the daily job; runs that fail, stop or are
delivered twice; calls cut short at a random write), with the rules checked after every step: never charged above what
was held, never above the quote shown, the exact charge at every rest, every movement a ledger row, the self-check at
0, no alarm line. Its size: `BOX_RANDOM_SEEDS` (24), `BOX_RANDOM_STEPS` (50), `BOX_RANDOM_FROM`, `BOX_RANDOM_CUT`
(0.06); last long run: 1000 accounts × 80 steps.

**schema.sql on a real Postgres** (not part of `node --test`; it needs a Postgres): `test/schema_pg.sh` runs
`test/schema_pg_prelude.sql` (a stand-in for what Supabase provides: the roles `anon`, `authenticated`, `service_role`
(with `bypassrls`), the `auth` schema with `auth.users (id, email)` and `auth.uid()`, usage on `public`, and Supabase's
default privileges on new tables, sequences and functions in `public`), then `schema.sql` twice (safe to repeat), then
`test/schema_pg.sql`: the decisive cases of `test/refund.test.mjs` with the same expected numbers as the JS twin (the
spending order, 90 % rounding, 14 / 15 days, 120 days, a Korean purchase (country, else KRW), deletion with and
without a refund (forfeited past 120 days, "claimable until"), the claim, expiry, chargebacks, the operator's functions,
the Japan switch, disputes, the block after two refunds of used credits, the refund watch), one `hold_pages` / `settle_pages`, `purge_retained`, the grants, the profile
row (made at sign-up, gone with `retire_account`: without it the Worker refuses writes), and the
Worker's calls made as `service_role`. It prints `<n>/<n> passed` and fails on any difference. Then
`test/schema_pg_race.sh`: sessions at the same moment (a test-only slow trigger, dropped after): a deleted account's
dispute events, `mark_refund_paid` beside the account's deletion, the refund's event or itself, the refunds of one
order (`refund_part`, `retained_refund`), which must add up to the latest total, a refund's event while a dispute is
decided, a project that ends while its purchase is closed or opened again, and refunds of used credits of one mailbox (each must see the other: the block of 12 months). Without `PGTEST_URL` it
prints "skipped". With an empty throwaway database: `PGTEST_URL=postgresql://postgres:<pw>@<host>:<port>/<db> bash
deploy/worker/test/schema_pg.sh`. Without a local Postgres, a throwaway container from an image already on the
machine (no network, data in memory, removed when stopped):
`docker run --pull never --rm -d --name pgtest --network none --tmpfs /var/lib/postgresql/data -e POSTGRES_PASSWORD=x
-v "$PWD/deploy/worker:/w:ro" postgres:16`, wait until `docker exec pgtest psql -U postgres -c "select 1"` answers
(after the image's first-start setup), then `docker exec -e PGTEST_URL=postgresql://postgres@/postgres pgtest bash
/w/test/schema_pg.sh` and `docker stop pgtest`. Last run: Postgres 16, 858/858 with the box rule's cases
(`hold_credits`, `settle_credits` and its give-back, `free_month`, `billing_check`, with the same expected numbers as the
JS twin), on a fresh database and over one made with the schema from before `p_cumulative` and
`migrations/20261224_refund_totals.sql` + `20261224_refund_totals_then_disputes.sql` (the upgrade path; both schemas dumped are the
same).

## Routes (CONTRACT §5.2; the rest as §5 / §5.1)
| Route | Body → answer |
|---|---|
| `GET /api/info` | as built + `features.crypto` `{v: 1, pipeline: {kid, pub} \| null, build}` (no sign-in); `features.opening_soon` `true` only in a build with `--opening-soon` (`src/soon.js`), absent otherwise; `features.agent` `{url: "https://<relay host>/mcp"}` only when the `RELAY_URL` setting holds the relay's https origin (or it + `/mcp`; plain http only for 127.0.0.1 / localhost, the local stand), absent otherwise; `features.edits` `true` only when `MULTI_PAGE_EDITS` is `"1"`, absent otherwise; `features.addbox` `true` only when `ADD_TEXT_BOX` is `"1"`, `features.why_first` `true` only when `WHY_FIRST` is `"1"`, absent otherwise (a value built into `info.json` is dropped for all three); `features.keep_days` = `keepDays` (14; never a number built into `info.json`): the page shows each project's deletion date as its `created` + these days. CORS: the `ALLOWED_ORIGINS` entries. The page seals tasks only to a key pinned in `web/pipeline_keys.json`; this `kid` says which pinned key is current (`deploy/verify_site.py` checks it is pinned) |
| `GET /api/time` | `{now}` Unix seconds (no sign-in; per-address limit) |
| `POST /api/agent/pair` | no body; the page's own sign-in only (not a guest's, not an agent app's) → `{ticket: "wtp1.<room>.<secret>", expires_in: 60}` (`no-store`): a one-time ticket for the tab's attach to the agent relay (`src/agent_pair.js`); the user id, the sign-in's end and the SHA-256 of the secret go to the user's room through the `RELAY_PAIR` binding, never the sign-in or the secret. A sign-in that ends within 30 s: 401 `signin_invalid` (the page refreshes it); no binding: 503 `agent_unpaired`; the relay did not answer: 503 `relay_down`. The write gates as every write (opening soon, the free allowance's guards, `RATE_API`): an account the operator refused 403 `account_refused`, one not let in while opening soon 403 `opening_soon`, a closed account 401 `account_closed` get no ticket. No route takes a ticket |
| `GET /api/account` | `{user, plan, credits, free_left, available, free_back, limits, tasks_used, key: {id \| null, box, boxes?, code?}, paid_credits, free_credits, expiring: [{credits, on, days}]}`; `credits` = `paid_credits` + `free_credits`; `expiring` = purchases whose unused credits lapse within 30 days (`days` 0 … 30), for the page's notice; `tasks_used` = tasks sent to the GPU job today (UTC: start, ▶ Continue, edit, redo), against `limits.tasks_per_day`; `free_block` (an account refused the free allowance: "The free allowance's guards" below); `pay_block` (only while the account cannot buy: `{why: "refunds", until}` after two refunds of used credits, `{why: "dispute", days}` while a chargeback of its purchases is open, `days` the most it lasts when the reseller tells no end (`DISPUTE_BLOCK_DAYS`, 180, as `schema.sql` `pay_block`): "Refund rules: blocks" below); `ack_at` (ISO time \| null: when the account ticked the first project's box; absent while the database has no `profiles.ack_at` column: the page then asks nothing); a closed account: 401 `account_closed`; an account the operator refused: 403 `account_refused` |
| `POST /api/account/ack` | no body; the web page does not call it (it asks for no tick): `rpc/account_ack` keeps the first tick's time on the account's profile (`profiles.ack_at`; a later call keeps the first) → `{ok: true, ack_at}`; a closed account (no profile): 401 `account_closed`; a database without the function: 404 `ack_off` (run `schema.sql`); the write gates as every write (opening soon, the free allowance's guards, `RATE_API`) |
| `PUT /api/key` | `{id, nocode?: true}` (16 hex) → `{ok}`: the account's first key; the same id again: `{ok}`; another id: 409 `account_key_exists` |
| `POST /api/key/reset` | `{id}` → every project (in/, ch/, the list; held pages settled) removed, then the new id, then the key boxes → `{ok}`; the first key's id already: `{ok}`, no project removed (its answer was lost); nothing removed: 409 `account_busy` while a task runs, 409 `account_key_exists` while there are projects and one of them is not under the first key, or that key has no recovery code (`key.json` `nocode`): another browser still opens them. All are marked first, as in `…/fresh`. The first key changes once, with the last write: until then the old one holds for every route, and a call cut short is asked again, with the same id or another. `key.json` `next: {id, by}` names the id begun and the call under way: another call puts its own there (of two at once, one is refused: 409 `account_key_exists`), and `POST /api/projects` takes `by` away once its project is in the list, so the call ends (409 `account_busy`) and that project stays with what it holds; where the key was changed first, the project is refused (409 `wrong_account_key`) and its row goes. An id never comes back: `was` = the ids that were the first key or were begun and overtaken by another (the newest 100; one of them: 409 `account_key_exists`) |
| `POST /api/key/fresh` | `{keep: [key ids], jobs: [project ids]}` → the projects under any other key (list row `kid`; a row without one: the first key) removed → `{ok, deleted}`; `keybox.json` and `key.json` are not touched. 409 `list_changed` when one of them is not in `jobs`, 409 `account_busy` while one is worked on: nothing removed. All are marked `deleting` in one guarded write of `jobs.json` first, and starts and tasks refuse a marked project in their own guarded writes (409 `deleting`), so none begins under a project that goes; a deletion waits up to 300 s for a start on its way; one that takes longer looks for its row right before its first file and right before the send, finds the project marked or gone, gives back what it held, leaves no file and is refused. What the ledger holds for a project that goes is given back, also when its row does not know of it. A call cut short is repeated, at once: a marked project whose `status.json` is gone already is at rest, its last task's grace time does not count |
| `GET` · `PUT` · `DELETE /api/keybox` | the boxes as stored (CRYPTO_FORMAT §5: the first, the others in `more`) / `{ok}` / `{ok}`; `GET` 404 `no_keybox`; a stored box of a key in `key.json` `was` without a project is none, on every route (a start over cut short right before its boxes went); `PUT` `{boxes: 1 to 8, was}` (more: 409 `too_many_keys`): exact keys, `iter` 600 000 … 10 000 000, lengths; `was` = the nonces of the stored ones (at most 16: more than 8 can stand for a while, see the end), else 409 `keybox_changed`; a stored box whose key has a project may not be left out: 409 `box_needed` (one that came during the write: the boxes are put back as they were, and 409); `PUT` of one bare box (pages before several keys): the first key's box anew, the others stay (at 8, one whose key has no project goes, else 409 `too_many_keys`), another key's: 409 `keybox_wrong_key`; `DELETE` (the same pages): only a single box, the first key's, and only where that key may have a recovery code, else 409 `keybox_changed`; the file then holds `null`. No write takes away a box whose key has a project, also not a start over's or that of a box that counted as none: after every write that left one out the list of projects is looked at again, a box it needs is put back and the step made anew, a few times at most: then all stay, more than 8 if need be, until the next password; while the list cannot be read, every stored box stays and the call fails (500 or 503). A first box, where none is stored, is written without a look at the list |
| `POST /api/projects` | `{options, pages, files: [{obj, size, kind}]}` → `{id, uploads: [{obj, url, headers}], expires}`; `obj` = `f` + 1–6 digits or `manifest` (exactly one); `kind` `page` \| `archive` \| `pdf` (the manifest's is ignored); `size` = sealed size ≥ 36; every PUT carries `Content-Type: application/octet-stream`, and each link signs its file's announced `size` as `Content-Length` (the browser sets that header from the body; the store refuses a body of another size: 403, nothing stored, tested on the real store 2026-12-20; at the start each stored object must also be exactly its announced size). 429 `too_many_pending` when 10 projects were added and not started in the last 24 h (`u/<user>/added.json` `{v, at: [seconds]}`, create times only, changed under the etag guard: a start frees its place, a deletion does not, since the deleted project's links stay valid for their 15 minutes) |
| `PUT /api/projects/{id}/key` | `{key, title_enc?}` → `{ok}`; once (409 `key_exists`); `key.id` ≠ the account's first key and no `own: true`: 409 `wrong_account_key`; the row keeps the key's id (`kid`) |
| `POST …/start` · `/resume` · `/edit` · `/redo` | `{envelope}` (actions `start`, `continue`, `edit`, `redo`) → `{id, state}` (start) / `{queued: 1}`; body up to 1.4 MB. Every task sent (start, ▶ Continue, edit, redo; whether it holds pages or not, whether it letters a page or fails at once) takes one of the plan's tasks of the UTC day (`u/<user>/tasks.json` `{v, day, n}`, changed under the etag guard; taken before the hold and the send, given back if the hold fails or Modal refuses the task; a key reset, a new project or a project's deletion leaves it; it goes with the account). Edit and redo hold no pages and need every page lettered (409 `not_finished`); an undo / redo of a page's history is an `edit` whose fields are sealed (CONTRACT §5.2): the Worker has nothing of its own for it, but one sent without a fix carries the clear `move: 1` (price list v2; dropped unread on other projects; the GPU job refuses the mark on any other task): with `LIGHT_RUN` on, every move goes with the Worker's own 🪶 `light: 1`, whatever the project's state, to the processor-only class, and is one of the day's free moves (`u/<user>/moves.json`, `LIMIT_FREE_MOVES_PER_DAY` / `LIMIT_PAID_MOVES_PER_DAY`) instead of one of the day's tasks; with it off, a move goes unmarked to the GPU class and is one of the day's tasks, still free; "Undo this change" and taking added boxes away carry the clear `free` = the pages they letter (the same rule: price list v2, refused by the GPU job on any other task) and are among those free moves (409 `undo_paused`, nothing sent or counted, with fewer of the day's own pages left); every edit on price list v2 carries `own`, the pages the GPU job may letter for it on the service's own cost (0 on the light class; `u/<user>/own.json`, below); ▶ Continue of a project that ended done with every page lettered: 409 `nothing_to_continue`, nothing taken or sent; of one with every page lettered that did not end well: sent, nothing held |
| `GET /api/projects` | `{jobs: [{id, title_enc, created, options, state, n_pages, n_done, reader[, deleting: 1]}], current: null, queue: []}`; `deleting` (also in the project's own answer): marked for its deletion, which was cut short; a project more than 15 days old (`keepDays` 14 + 1) that holds no pages leaves the list here, and every object of it under `ch/<user>/<id>/` and `in/<user>/<id>/` is deleted then (the daily clean-up, `src/sweep.js`, does the same for users who do not come back) |
| `GET /api/projects/{id}` | `status.json` fields + `{id, created, options, title_enc, reader, key, detail: {url, expires} \| null}` |
| `GET …/file/{src\|out\|clean}/{name}` | `{url, expires}` with `Accept: application/json`, else 302; `src` names need a picture extension (`001.jpg`); `out` / `clean` → `<stem>.png` |
| `GET …/objects[?links=1]` | the signed-in user's own project only (another user's: 404 `no_project`) → `{id, count, objects: [{area, name, size, url?}], expires?}`: every object under `in/<user>/<job>/` (`area` `in`) and `ch/<user>/<job>/` (`ch`), and the account's `key.json`, `keybox.json`, `jobs.json` (`u`, when they exist); `name` = the key after `<user>/<job>/` (`f001`, `manifest`, `out/001.png`) or `<user>/`. Names and sizes only (no dates, no metadata, no content); `?links=1` adds a presigned GET per object, valid as `…/file/…`'s. For `deploy/verify_stored.py`, which checks every listed object |
| `POST …/draw/links` | 🎨 `{page, put: [{part, size}], del: [part]}` (part `json` \| `mul` \| `top` \| `frames`, or an undo step's snapshot `h<NNNN>.mul` \| `.top` \| `.frames` = object `draw/<page>.h<NNNN>.<layer>.png` with a layer's cap; each once; `put` at most 10 (`PUT_MAX`), `del` at most 100 (`DEL_MAX`); at most 32 snapshots of each layer a page (`HIST_MAX`, 413 `draw_steps_full`); `size` = the sealed bytes) → `{put: {<part>: {url, headers, size, max_bytes}}, deleted: [part], expires: 300}`: PUT links that bind `Content-Type` and the size; `del` parts removed at once. A put needs `out/<page>.png`. Objects over their part's cap are removed at each save. The links given out are remembered until they expire in `u/<user>/drawopen.json` (clear `{v, open: [[project id, page, part, sealed size, expiry s] …]}`, changed under the etag guard, expired entries dropped at each put, deleted with the account): toward the project's cap each object counts once, as the largest of what is stored, what an open link may put there and what is put now (`draw_full`). Per user under `RATE_DRAW` (60 a minute) |
| `GET …/draw/links?page=<page>[&parts=…]` | 🎨 `{get: {<part>: {url, size}}, hist: {<snapshot part>: size}, expires: 300}`: download links (signed at the request time) for the four parts that exist, or with `parts` (at most 12, `GET_MAX`) for those of the named snapshots that exist; `hist` = the page's snapshots in storage |
| `GET …/draw` | 🎨 `{pages: {<page>: [part …]}, bytes, max_bytes}`: which pages carry a drawing, from the storage listing (nothing opened; the four parts first, then the snapshots). The three drawing routes cost no credits, send no task and also answer while a task runs; the GPU job never opens, sends or removes `draw/` |
| `GET /api/projects/{id}/marks/links` | ☑ `{get: {url, size, rev} \| null, max_bytes, step: 4096, expires: 300}`: a fresh download link of the project's marked lines (one set, `ch/<user>/<job>/marks/marks.<rev>.json.enc`, sealed in the browser with that path as its name, so its `rev` is bound in) and its `rev`, null when there is none; every other object under `marks/` (an older set, one that is not a padded set of an allowed size, one without a rev in its name) is removed (`src/marks.js`) |
| `POST /api/projects/{id}/marks/links` | ☑ `{size, rev}` (nothing else) → `{put: {url, headers, size, max_bytes}, expires: 300}`: the upload link of `marks/marks.<rev>.json.enc` with the sealed size bound in, only for a `rev` above the newest stored set's (else 409 `marks_moved` `{rev}`); the size must be that of 1 … n whole 4 KiB steps of plain text (`LIMIT_MARKS_KB`). No removal route (an empty set is written instead; the object goes with the project). Both marks routes cost no credits, send no task and also answer while a task runs; the GPU job never opens `marks/` (`r2sync.py` `BROWSER_DIRS`) |
| `POST …/rename` | `{title_enc}` → `{title_enc}` |
| `POST …/reader` | `{rtl?, strip?}` → `{reader}` |
| `POST …/delete` | the row marked `deleting` in a guarded write of `jobs.json`, and only at rest: 409 `busy` while a task runs or, for up to 300 s, while a start is on its way. Starts and tasks refuse a marked project in their own guarded writes (409 `deleting`); a start that takes longer looks for its row right before its first file and right before the send, gives back what it held, leaves no file and is refused. What the ledger holds for the project is given back, also when its row does not know of it. No more drawing links; then every object under `in/<user>/<job>/` and `ch/<user>/<job>/` (`draw/` included; listed and removed 1 000 at a time), then the row → `{ok}` |
| `POST /api/account/delete` | `{refund: true \| false}` (`{}` = false; anything else 400 `bad_refund`): held pages settled; `rpc/retire_account` (one transaction: the kept record moves to `retention.records`, the user's `credits_ledger`, `jobs`, `profiles` rows are deleted); `u/<user>/`, `in/<user>/`, `ch/<user>/`; then the Supabase sign-in user; then `rpc/purge_auth_traces` (the sign-in provider's audit rows of the user, any session left; a failure is an alarm line, the deletion stands) → `{ok, refund, paid_credits, free_credits, lots: [lot], totals: [{currency, amount_minor}], fee_percent: 10, full_refund_days: 14, refund_days: 120, kr_refund_years: 5, claim_years: 5, payout_business_days: 3, kept: {purchase, refund, usage, closing, deletion}, keep_years: 5, dispute_years: 3, balance, warnings}`; 409 `account_busy` while a task runs. `refund: true` records each refundable purchase's refund as owed (the operator pays it at the reseller within 3 business days), `false` keeps the same amounts claimable with the order number: a Korean purchase until its credits lapse, 5 years after the purchase, any other until 120 days after the purchase (both note `claimable until <day>`). A purchase that is not Korean and more than 120 days old (`past_12_months`, the code keeps its name) is forfeited either way (note `forfeited`, amount 0). Each step is safe to repeat: after a failure (503 / 500) the page asks again |
| `POST /api/account/delete?dry=1` | nothing is deleted or refunded; finished projects are settled first (every hold, as the real call settles them; while a project runs only the finished ones), so the amounts are the ones the real call pays → the same fields + `dry: true`, `busy` (a delete now would be refused), without `refund`. `paid_credits` counts credits still held for a running project. `lot` = `{order, provider, day, credits, unused, amount_minor, currency, percent: 100 \| 90 \| 0, code: full_within_14_days \| fee \| past_12_months \| jp_restricted \| price_unknown, expires}` (purchases with unused credits, oldest first; amounts in the currency's minor unit, rounded down; `past_12_months` = not Korean and more than 12 months old: amount 0). `warnings`: `paid_credits_refundable {credits, years}`, `paid_credits_forfeited {credits, months}` (the page's red line in the delete box), `jp_restricted {credits}`, `free_credits_deleted {credits}`, `records_kept {purchases, projects, years}` |
| `POST /api/account/refund?dry=1` | nothing is refunded; finished projects are settled first (as the real call does), so the amounts are the ones the real call pays → `{ok, dry, busy, paid_credits, free_credits, lots, totals, fee_percent, full_refund_days, refund_months, kr_refund_years, payout_business_days}` |
| `POST /api/account/refund` | `{orders: [<order number> …]}` (1 … 50, else 400 `bad_orders`): finished projects settled first; those purchases' unused paid credits come off the balance now (`rpc/request_refund`: a `refund_owed` row each, with the amount owed) → `{ok, refunded: [lot], skipped: [{order, code: not_found \| nothing_unused \| past_12_months \| jp_restricted}], totals, credits_taken, paid_credits, free_credits, payout_business_days}`; 409 `account_busy` while a project holds paid credits |
| `POST /api/pay/polar` | the buy step (`src/pay_polar.js` `checkout`): `{}` → `{reference_id}` = a new random order reference kept with the signed-in user (`pay_refs`); the page opens the pack's Checkout Link with `?reference_id=` (no account id goes to Polar). Off (503 `payments_off`) without `POLAR_WEBHOOK_SECRET`; per user under `RATE_PAY` (10 a minute) and `RATE_API`; a closed account is refused (401 `account_closed`) |
| `POST /api/refund/claim` | no sign-in; `{order}` (400 `bad_order`); per address 3 a minute (`RATE_CLAIM`, 429 `rate_limited_claim`) → always `{ok: true, code: "claim_received", note}`: a deleted account's purchase record with claimable unused credits becomes `claimed <day>` (`rpc/claim_refund`); the same answer whether or not the order exists |
| `POST /api/contact` | no sign-in, an allowed `Origin` only; the contact box (`src/contact.js`): checks the fields and the Turnstile token (siteverify with the client's address), counts `RATE_CONTACT`, sends one plain-text mail through SES v2 SendEmail (signed by `src/sigv4.js`) → `{ok: true, code: "contact_sent"}`. Stores and logs no field. Off (503 `contact_off`) until `CONTACT_TO`, `CONTACT_FROM`, `SES_REGION`, `TURNSTILE_SITEKEY` and the secrets `SES_ACCESS_KEY_ID`, `SES_SECRET_ACCESS_KEY`, `TURNSTILE_SECRET` are all set (`docs/CONTRACT.md` §5.2; `deploy/RUNBOOK.md` §4c) |
| `GET /api/contact/check` | the Turnstile frame for the box: `?origin=` one of `ALLOWED_ORIGINS` (it alone may frame it), never the API's own origin (403: the API needs a host of its own), `lang`, `theme`; its one script pinned by hash in its own CSP |
| `GET /api/signin/check` | the Turnstile frame for the sign-in (`src/signin_check.js`): made as `/api/contact/check` (`?origin=` one of `ALLOWED_ORIGINS`, never the API's own origin, `lang`, `theme`; its one script pinned by hash in its CSP, framed only by that origin), with a widget of its own (`TURNSTILE_SIGNIN_SITEKEY`, action `signin`, postMessage tag `signin-check`). The page sends the token to the sign-in service (`POST /auth/v1/otp` `gotrue_meta_security.captcha_token`), which verifies it (its CAPTCHA setting, on: an e-mail sign-in request without a valid token is refused); the Worker holds no secret for it. 503 `signin_check_off` while the site key is not set; `GET /api/info` `features.signin_check` = `true` while it is |
| `POST /api/waitlist` | no sign-in, an allowed `Origin` only; while "opening soon" only (`features.opening_soon`; 404 after); the opening alert (`src/waitlist.js`): `{email, lang, age14, turnstile}` (≤ 4 KB): the address lower-cased (400 `waitlist_bad_email`), `age14: true` (400 `waitlist_age`), a token (400 `waitlist_no_check`); `RATE_WAITLIST` per network (429 `rate_limited_waitlist`); Turnstile siteverify (action `waitlist`, the API's host name; 403 `waitlist_check_failed`, 503 `waitlist_check_unavailable`); `RATE_WAITLIST` per mailbox (`canonicalEmail` of `src/freeguard.js`: "+tag" and Gmail dot spellings are one key; the row and the mail keep the typed address); `rpc/waitlist_join` (one confirmation mail through Resend for a new or waiting address, at most 3, 10 minutes apart; after the answer: `ctx.waitUntil`) → always `{ok: true, code: "waitlist_ok"}`. Off (503 `waitlist_off`) until `TURNSTILE_SITEKEY`, `WAITLIST_FROM`, `CONTACT_TO`, the secrets `TURNSTILE_SECRET`, `RESEND_API_KEY` and the `RATE_WAITLIST` binding are all set (`features.waitlist`; RUNBOOK §6a) |
| `GET /api/waitlist/check` | the Turnstile frame for the opening alert: made as `/api/contact/check`, action `waitlist`, appearance `interaction-only` (out of sight unless Cloudflare asks for a tick: it then posts `{state: "interactive", h}`); while "opening soon" only |
| `GET`, `POST /api/waitlist/confirm`, `/api/waitlist/unsubscribe` | the mails' links `?t=<43 characters>&l=en|ko|ja` (no sign-in, no CORS; also after the opening): `GET` shows a page that asks (nothing changes); its form's `POST` (Origin this host, `null` or none) confirms (`rpc/waitlist_confirm`: confirmed / already / unknown; after the opening it confirms nothing: its page says Willtoon is open and its `POST` deletes the row, `p_open`) or removes the row at once (`rpc/waitlist_unsubscribe`; the same page either way); every link of every mail a row was given works until the row goes (`waitlist_links`), so unknown means the row is gone; a mail program's one-click `POST` with the token in the address (RFC 8058) works too. Pages: no script, CSP `default-src 'none'` with their one style's hash, `no-store`, `noindex` |
| `GET /api/seller` | no sign-in, an allowed `Origin` only (a request without one: 403 `origin_refused`); the Korean terms page's seller box (`src/seller.js`, web/security.js asks it when a person opens the box) → `{name, address, phone}` from the secrets `SELLER_NAME`, `SELLER_ADDRESS`, `SELLER_PHONE` (503 `seller_unset` while any is empty). Every answer, refusals too: `Cache-Control: no-store`, `X-Robots-Tag: noindex, nofollow, noarchive, nosnippet`. Per address `RATE_IP` and `RATE_SELLER` (429 `rate_limited_seller`). Logs nothing. **`?at=front`**: the line at the bottom of the Korean front page and of the app in Korean (`web/seller_line.js`, asked once per page load) → `{front: false}` and no value until the built packs are live ones (a Polar link that is not on a sandbox host), then `{front: true, business, name, reg_no, address, phone}` (+ the secrets `SELLER_BUSINESS`, `SELLER_REG_NO`; 503 `seller_unset` while one of the five is empty); the same Origin rule and headers, counted by `RATE_IP` alone; `GET /api/info` says it with `features.seller_front: true` |
| `GET /api/onepage` | no sign-in; the free one-page translator (`src/onepage.js`) → `{on, left, now, kid}`: is it switched on, is one of the day's pages left, the server's clock, the pipeline key in use. Asked when a visitor chooses a picture. `Cache-Control: no-store`, as every answer of these routes |
| `GET /api/onepage/check` | its Turnstile frame: made as `/api/waitlist/check`, action `onepage`, postMessage tag `onepage-check` |
| `POST /api/onepage` | no sign-in, an allowed `Origin` only. Body: the cut-out bubbles, sealed in the browser (a WTN1 file, ≤ 3 MB); `X-Page` (32 hex characters, new for each page), `X-Check` (the Turnstile token), `X-Envelope` (the sealed task, base64url). In this order: on, form and size, siteverify, then in one database step the visitor's pages of the last 24 hours and the day's pages (`rpc/onepage_take`), then R2 `in/one/<id>/cuts` and the processor task `onepage` (`deploy/onepage.py`) → 202 `{id}`. Our side could not begin it: for the visitor it does not count. After a broken line the page may send the same number again: it is begun and counted once |
| `GET`, `DELETE /api/onepage/<id>` | asked every 2 s → `{state: working \| failed}` or `{state: "done", words}` (sealed with the page's own key; a failed page does not count for the visitor, up to twice `ONEPAGE_PER_VISITOR`, nor for the day, up to half of `ONEPAGE_PER_DAY`). `DELETE`: the browser has the words, the page is closed as made and the files go at once; what nobody fetches goes with the hourly job after 15 minutes. A page that was closed as failed stays failed, also when its answer comes later |
| `GET /robots.txt` | `User-agent: *` / `Disallow: /`: nothing on the API host is for crawlers (a renderer that honours it fetches no `/api/seller` either) |
| `GET /api/account/history` | the user's own credit history: `{date, balance, free_left, ledger: [{date, kind, credits, provider, order, project}], projects: [{project, date, status, pages, free_pages, credits, engine}]}`; `kind` = the ledger reason's first word (`purchase`, `hold`, `release`, `extra`, `grant`, later `refund` / `chargeback`); `order` only on purchases / refunds (the reseller's id); `project` = the project id; a `refund_owed` line also has `amount_minor` and `currency`, what that refund gives back, as its ledger row has them (left out when no price is known; not in the CSV). Days only (UTC), no content |
| `GET /api/account/history?format=csv` | the same as CSV (`text/csv`, `Content-Disposition: attachment; filename="willtoon-credits-<yyyymmdd>.csv"`), RFC 4180, CRLF; columns `date,kind,project,pages,free_pages,credits,provider,order`: the ledger rows, one `project` row per project, a last `balance` row. A text cell starting with `=` `+` `-` `@` tab or CR gets a `'` first (no formula in a spreadsheet); numbers stay numbers. 400 `bad_format` for another `format` |

**Task to Modal:** `{user, job, action, options, max_pages, envelope}`; the envelope exactly as the page sent it (its
`v, kid, user, job, action, t, epk, nonce, ct`). Checked before: `user` = the signed-in user, `job` / `action` = the
route's, `kid` = `features.crypto.pipeline.kid` or one of `PIPELINE_KIDS`, `t` within −600 … +60 s of the Worker's clock,
`epk` 65 bytes `0x04…`, `nonce` 12 bytes, `ct` 16 bytes … 1 MiB + 16, and the SHA-256 of `ct` not seen for this project
in the last 11 minutes (kept in the project's row of `jobs.json`, under the list's etag guard: two requests with one
envelope pass it once; the last 20 sent tasks of a project are known for a day, so a page whose answer was lost learns
hours later that its task was taken). `max_pages` = the plan's pages per project or the pages the user has (+ pages done), the smaller.

**status.json:** the Worker writes the first one at the start (`queued`, `note_code: "starting"`, `rev: 0`), deletes it
again if Modal refuses the task, and passes on only the contract's fields, each checked (`state` / codes: lower-case
words ≤ 40, numbers, `build` ≤ 64 of `[0-9A-Za-z._-]`); anything else in the object is dropped. States it makes itself:
`queued` + `waiting_uploads` (created, not started), `failed` + `upload_incomplete` (no start 20 minutes after create: the
PUT links live 15; anything held for it is settled back once), `queued` + `starting` (a task sent, no pipeline write
yet, up to 35 minutes: the GPU job may wait 1800 s for a free card), `queued` + `gpu_wait` (the same, 30 s or more after
the task's claim, `gpuWaitSeconds`; not for a 🪶 light task, which the claim marks on the row as `light_task`: the
page says "Waiting for a free GPU", with no place in line: Modal tells none), `failed` + `not_picked_up` (no write within
those 35 minutes; a finished project stays `done` with `edit_failed` / `redo_failed` + `not_picked_up`, one at a question
keeps it), `failed` + `no_news` (an active
state not updated for 30 minutes). A status.json another task wrote (its `task.m` against the row's `mark`,
`otherTask`) counts as no write of the present task and never touches its hold (`deploy/DESIGN.md`, *Whose word a
status.json is*); `task` never goes to the page.

**Projects of more than 200 pages** (paid plan only; on as shipped): one variable, `LIMIT_PAID_PAGES_PER_JOB`, `"200"` (or
not set) = off, `"500"` = on (`wrangler.toml`), together with the GPU job's own bounds (`deploy/modal_app.py`, deployed with
`WILLTOON_BIG_PROJECTS=1`: first that, then the Worker). Off, everything is as it was. On, with it:
one archive of up to `LIMIT_BIG_ARCHIVE_MB` (all files of a project stay within `LIMIT_PAID_PROJECT_MB`); four times the
usual time to upload for a project of more than 200 pages or an archive over the usual size (`waitTimes`); the service's
own pages a day at least twice the largest project; and the start of an archive or a PDF, whose page count the Worker
cannot know, holds the reading of more than 200 pages only from what the saved limit leaves, never of fewer than the page
counted in the file (`upToPages`: the view, the create answer and the start reckon with the same saved limit). ▶ Continue of
a start that failed before any page was read is that start again (`startAgain`): the same pages, the same limit. A free ↶ / ↷
of such a project goes to the light class only while every page is finished (a page hidden, shown or deleted always does). Turned off again, a project whose pages were read
goes on with its own page count (edits, ▶ Continue); a new one, an archive nothing was read of yet and a project file of more
than 200 pages are refused with `too_many_pages`.

**Only the first pages** (`options.first`, a whole number 1–5000, and with it `options.first_out`, 0–99999; `web/firstpages.js`):
the person saw how many pages the plan takes and took the first ones. `first` above the plan's pages per project is refused
(413 `too_many_pages`), any other value, or either of them with a project file, with 400 `bad_options`. What is held stays the
same; the GPU job takes only those pages of the files and seals how many were left out into the project's detail.

**What the Worker no longer does** (it cannot look inside): count a zip's or a PDF's pages (`zipcount.js` removed), check a
file's type. It holds the page's own `pages`, keeps the size limits per kind on the sealed size
(`20 + P + 16·ceil(P / 1 MiB)`: a 10 MB page = 10 485 940 bytes sealed, a 300 MB archive 314 577 620, the manifest
1 MiB plaintext), and relies on the pipeline's `max_pages`; pages lettered beyond the hold are logged and never charged.

## The box rule (`BOX_BILLING` = `"1"`; `src/box.js`, CONTRACT §5.2 "The box rule")
A project made while the switch is on is priced in credits by what is done for it: `PRICE_READ_CREDITS` (3) for a page
read, `PRICE_BOX_CREDITS` (1) for a text box translated and lettered; a text with no balloon found around it (a sign, a sound effect), lettered on the art, counts
as `PRICE_ART_BOXES` (2) boxes. Edits, redos, re-lettering and failed pages cost nothing (list v 1; under v 2 a page
already lettered is a fix, see Pricing v2 below). The project's row in
`jobs.json` carries the marker `bx: 1` and the price list of the moment it was made (`price`), and keeps both to its
end: the switch and the prices may change while projects run, and a project of the page rule stays one (the ledger
refuses to mix them: 409 `billing_rule`). With the switch off nothing of this section applies and every answer is the
page rule's, to the byte.

**Pricing v2** (`PRICE_LIST` = `"2"`, the default; CONTRACT §5.2 "The box rule", price list `v: 2`): a new project's
list is `{v: 2, read 3, box 2, art 1, setup 80, fix 40, pct, at}` — "3 credits a page · 2 a text box · + 80 fixed setup
per project" — and credits = ⌈Σ / 100⌉ + flat, flat = `setup` × [anything billed] + `fix` × `bx.fix.r` + `read` ×
`bx.fix.p` + `box` × `bx.fix.b` (`box.js` `flatOf`; at no rate; the ledger's record keeps the fixes' pages and boxes among `pages_read` / `boxes` and only the setups in `jobs.flat`: `setupsOf`). The start holds its reading + 80; a further run (a
confirm or ▶ Continue after a confirm, unless the run before failed or was cut off on our side: `againOf`, the task's
`again: 1`) holds + 40 more; a fix (edit / redo with the
clear `fix` = `{p, b, credits}`, `fixCredits`) holds its price, beside a paid edit's `extra` when both apply. The GPU
job counts both into `bx.fix` once (`_Bill.fix_gate` / `_fix_count`, the task's mark), so a retry or a second delivery
never charges twice; a fix refused before any write, failed, or lettering nothing gives its hold back. A `v: 1` project
keeps its list (`PRICE_LIST` = `"1"`: new projects get list 1 again; the old box tests run on it, `testlib/world.mjs`).
Deploy order: the schema change first (`schema.sql`: `jobs.flat`, `settle_credits` with `p_flat`, `billing_check` c4
with the flat part), then the GPU job (it knows `bx: 2`; a v 2 Worker with the old GPU job refuses every v 2 start as `bad_task`), then the Worker, then the page; or keep `PRICE_LIST` "1" until all are out. Never roll the Worker code back past v 2 once v 2 rows exist (an older Worker does not accept `v: 2`, prices new holds at list 1 and the old GPU job refuses `bx: 2`); use `PRICE_LIST` instead. The size line (pages above 4 MP made smaller to 4 MP before they are read) is in
the GPU job (`limits.read_page_mp` = 4, `deploy/modal_app.py`; docs/CONTRACT.md): the Worker's upload limits stay
(`limits.max_page_mp` 64 in the job, a plain 4 would refuse a long strip at upload, before it is cut into pages).

**The flow of a project**
1. `POST …/start` holds the reading of every page — for a project whose page count the Worker cannot know (an archive,
   a PDF, a strip) of as many pages as the account can have read, up to the plan's pages per project; never less than
   1 credit — and sends the task with `bx: 1`. The page shows that hold before the click: the create's answer `start`
   and the project's `box.next` are `{credits, up_to}`, `up_to` = the pages it is for when the count is unknown (the
   page says "up to N pages"), else null; `up_to` 0 = the click would be refused for lack of credits, and `credits` =
   what it needs (the same for ▶ Continue). A known count shows the reading of its pictures, what the start holds.
   The start's body carries those numbers back as the clear `next` `{credits, up_to}` beside the envelope (so does a
   plain ▶ Continue and the translator switch, with the view's `next` / `next_switch`): the Worker holds only what the
   person saw. When what it would hold now differs (another project held or ended since, the project's charge moved)
   or `next` is left out, it answers 409 `hold_changed` with its own `{credits, up_to}`, nothing held or sent; the page
   asks again with them (`web/box_cloud.js`).
   **The limit** ("don't ask up to N credits"): the account's saved `form.quote_limit` (`PUT /api/settings`, a whole
   number 0 … 1 000 000; 0 or left out = always ask). The start's body may carry `quote_auto` (the person's N, a whole
   number; above 0 only for a project of the box rule, else 400 `bad_quote_auto` before the envelope is taken) beside the
   envelope, which seals the same N. For a project this app translates alone the Worker then holds, in the same hold,
   a budget = the lowest of `quote_auto`, the saved limit and what the account has left after the reading, sends it as
   the task's clear `auto` = `{credits, read, box, art, pct}` and answers `auto` = the budget. The GPU job confirms the
   quote itself when the boxes it adds cost no more than the lower of the budget and the sealed N (the same price
   function, `autoPrice`, in both; shared vectors `test/box_price_vectors.json`) and letters in the same task; else the
   project rests at its quote as in step 2 and the settle gives the budget back. The limit only lowers, never raises,
   and never makes a start fail: when another call of the account held credits meanwhile (`not_enough_credits` on
   the hold with a budget), the start holds the reading alone. While a start's budget is held, a step of another
   project that would fit once it comes back is answered 409 `credits_held` (the row's internal mark `auto`, cleared
   at the settle), not 402. On a plan of more than 200 pages a plain ▶ Continue whose start failed before any page was
   read (`startAgain`; not pictures up to 200) may carry `quote_auto` too, sealed and in the clear: the view's
   `box.limit` = the budget it would get, which the page says before the click. Elsewhere a plain ▶ Continue has no
   budget (the project rests at its quote).
2. The GPU job reads and clears the pages, counts their text boxes and rests: `state: "awaiting"`, `note_code:
   "quote"`. The first read after it settles the first hold: the reading of the pages read is charged, the rest of the
   hold comes back.
3. `GET /api/projects/{id}` shows the quote (`box.quote`: `{n, a, new, new_a, read, credits}`: `n` / `a` = the check
   numbers, the boxes the project counts with this quote done (those billed before and those it translates now) and
   the signs / sound effects of them the art step tries; `new` / `new_a` = what the page shows, the boxes and signs this
   confirm translates; pages still to read; and what all of it costs beyond what was charged so far). The person
   confirms: `POST …/resume` with `{envelope, quote: {n, a, credits}}`, the three numbers as
   shown. The Worker makes the quote again from the status it reads then; other numbers: 409 `quote_changed` with the
   new quote, nothing held or sent. Else it holds `credits` and sends the task with the clear `quote`. The page seals
   `n` and `a` into the envelope too, and the GPU job refuses a confirm whose sealed, clear and own numbers differ: it
   writes `error_code: "quote_changed"` beside the project's state and counts as they are now (nothing of the project
   changed; a status left behind by a task that was cut off is brought up to date by it); the next read gives
   the whole hold back and logs `alarm: confirm refused by the GPU job`.
4. When the task ends (`done`, `failed`, or at the next quote: boxes shown or added since, pages read later) the next
   read settles the hold by the counts: what was lettered is charged, the rest comes back. No box is translated
   before a confirmed quote holds it, so a project that is never confirmed costs its reading and nothing else.

A plain ▶ Continue (`POST …/resume` without `quote`) goes on with what is confirmed already (pages not read yet, boxes
confirmed and not lettered); while the project waits for a quote it is refused (409 `quote_needed` with the quote).
An edit or a redo holds nothing and is free inside a page's room (list v 1; under v 2 a page already lettered is a
fix, see Pricing v2): the boxes confirmed for it and up to 3 boxes a
person added to it (➕; the GPU job counts them from the page's files). It may hide, show, add or remove boxes, which
changes the next quote, never what was charged. **The paid edit:** an edit of one page of a lettered project at rest
that goes beyond the page's room (a 4th added box, a kept line set to be lettered) carries the clear `extra` = `{n,
credits}` beside its envelope (`POST …/edit`; the envelope seals `extra_ok` = `{n}`), `n` = the boxes beyond the room.
The page prices it from the view's `box.extra` = `{base, per}`: `credits` = max(0, ceil((base + per × n) / 100) −
`box.credits`). The Worker prices it again from the status counts (`box.js` `extraHold`: the billed counts + `n` boxes
at the project's translator now, less what was charged); other numbers: 409 `quote_changed` `{n, credits}` with its
own, nothing held or sent. Else it holds `credits` (0 = no ledger hold) and sends the task with the clear `extra`. The
GPU job checks `n` against its own count of the page (CONTRACT §5.2 "The paid edit"): refused, the project stays as it
was and the hold comes back (no alarm: a page may change in another tab); taken, it letters and bills that page only,
at most `n` boxes more, and the settle charges what it billed. Under the box rule every project is translated by this app: a create with `who` is refused
(400 `who_off`) until that flow has its own quote; the numbers and the SQL for it are built and tested, the route is
not open.

**An Hy4 Flash project switched to Gemma 4** (`PRICE_HY4_PCT` below 100): a text box the person confirmed while the
project translated with Hy4 Flash keeps Hy4 Flash's rate, whoever letters it, so a confirmed quote's "at most" holds across the
switch. The switch (`POST …/resume` with the clear `translator: "gemma"` and `next` = the view's `next_switch`) writes
the boxes confirmed so far (`bx.ok` / `bx.oka` of the status) into the project's row as the internal `hy4_ok` `{n, a}`
(never shown in a list); every read then counts that many of the billed boxes at Hy4 Flash's rate (`box.js`
`hy4Confirmed`: all of `ok` / `oka` while the project is Hy4 Flash's, the row's count after the switch, bounded by the
status). Boxes in a later quote, and paid edits after the switch, are at Gemma 4's rate and are shown first. The
Worker sees totals only, so a page's boxes are not told apart: the count errs only in the person's favour. The hosted
page asks before the switch with `next_switch`'s numbers (`box.switchHold` / `box.switchHoldUpTo`; Cancel sends
nothing). Tests: `test/box_switch.test.mjs` (the bounds; 40 random projects confirmed, paused by an Hy4 Flash outage,
switched and lettered: charged the start + the confirmed quote, never more), `box_flow` / `box_edit` / `box_next`.

**What the routes add under the box rule**
| Route | What |
|---|---|
| `GET /api/info` | `features.box_billing` `{read, box, art, free, est, hy4}`: the price list, the month's free credits, `PRICE_EST_BOXES` (typical boxes on a page, only for the page's estimate before a project is read) and `PRICE_HY4_PCT` (the percent of a box's price for a box the Hy4 Flash translator wrote); `limits.free_credits_per_month` |
| `GET /api/account` | `free_left` and `available` count credits (the month's free allowance is `FREE_CREDITS_PER_MONTH`); `held`: the credits held now for running projects charged in credits (bought credits and the free ones of a project started this month), which come back to `available` as far as those projects do not use them; not part of `available`; there only while the switch is on |
| `POST /api/projects` | 402 `not_enough_credits` / 409 `credits_held` when the account cannot pay the reading of the pages named; the answer adds `start` `{credits, up_to}`: what the start would hold now (above) |
| `POST …/start` | holds the reading (above); the task to Modal carries `bx: 1` |
| `POST …/resume` | body `{envelope, quote?: {n, a, credits}}` → `{queued: 1, held: <credits held now>}`; the task carries `bx: 1` and, for a confirm, `quote: {n, a, credits}` |
| `POST …/edit` | body `{envelope, extra?: {n, credits}}`: the paid edit (above) → `{queued: 1, held: <credits held now>}`, the task carries `extra`; 400 `bad_extra`, 409 `quote_changed` / `quote_needed` / `not_finished`, 402 |
| `GET /api/projects/{id}` | `box` `{price: {read, box, art}, credits, pages, boxes, quote, failed_pages, next[, limit], next_switch, extra[, old]}`: charged so far (credits written off left out) with the pages and the box units behind it (a fix's too); the quote while the project waits for one (else null; null while a task runs; `{n, a, new, new_a, read, credits, parts[, pct][, round]}`, `parts` = the dialog's lines `[{k: back \| read \| text \| art, n, credits}]` in whole credits that add up to `credits`, `pct` = the Hy4 Flash rate every line is at, `round` = a line was rounded); `old: true` = a project started in an earlier month whose quote / next / extra holds bought credits only; pages whose reading is not charged while they stay unfinished; `extra` `{base, per}`: the paid edit's terms (null while a task runs, at a quote, or before the project is lettered); `next` `{credits, up_to}`: what a ▶ Start (not started yet) or a ▶ Continue would hold now, `up_to` the pages it is for when the count is unknown and no page was read, else null (null where there is nothing to start or continue); `limit` (left out: none): the boxes' budget a ▶ Continue that is a failed start again holds beside `next` (above, *The limit*); `next_switch`: the same for a ▶ Continue that switches a Hy4 Flash project to Gemma 4 (`translator: "gemma"`), else null. The hosted page (`web/box_cloud.js`) shows `next` and sends it back as the clear `next` of the start / continue, so the person is asked again only when the Worker's numbers changed meanwhile (409 `hold_changed`) |
| `GET /api/account/history` | also `free_unit` (`credit` \| `page`: what `free_left` counts), on every ledger line `free_credits`, on every project `unit` (`credit` \| `page`), `free_credits`, `boxes` (box units paid for), `quote` (the most it may have cost so far: at each hold, what it had used + that hold) and `final` (free + paid credits charged; null while a hold is open). `pages` and `boxes` are what was paid for: the pages read and the boxes lettered, and the pages and boxes a fix lettered again (`unitsOf`). These fields are there once the switch is on or the account has a project charged in credits |
| `…/history?format=csv` | four more columns after the page rule's: `free_credits,boxes,quote,final` |

**The counts.** The GPU job alone writes them: `bx` in `status.json`, project totals in whole numbers, never per page
and never a word of text (`{v: 1, rd, q, qa, ok, oka, n, a, rf, hy4}`; each is defined in CONTRACT §5.2). The Worker
passes on only that shape, each number bound (no more pages read than the project has, nothing lettered beyond what
was confirmed), and prices it with the project's own price list: one rounding, upward, over the whole sum.

**The money rules the Worker keeps whatever the counts say**
- **No charge without a yes to a shown price.** Every hold names the price question it answers and the most the person
  said yes to there, read from the request's own fields alone (`projects.js` `yesOf`): `start` (the reading + the setup
  shown, + the limit sent with this start), `quote`, `continue`, `switch` (to Gemma 4), `extra` (a paid edit), `fix`
  (pages lettered again), `extra_fix` (both in one question); `pages` for the page rule. A step of the free group has no
  such word: ↶ ↷, hide / show / delete a page, the style note, an edit or a redo sent without a price. Five locks, each
  enough alone: (1) `ledger.js` `_holdRpc`, the one door of every hold, refuses a hold without that word or above that
  number before any call goes out (500 `hold_failed`, nothing held, the project rests as it was; `alarm: hold without an
  agreed price refused <user> <job> <credits> <question or none> <agreed>`); (2) `hold_credits` refuses the same
  (`unnamed`; `alarm: … refused by the database`); (3) the table refuses a row that takes credits and is neither a named
  hold within its number nor a purchase's own row (`credits_ledger_agreed`: a refund, a chargeback, the expiry), whoever
  writes it, the SQL editor too; (4) a settle takes at most the hold, `settle_pages` too: pages beyond a hold are logged,
  never charged; (5) the daily self-check (`c10`) names such a row, were the check of (3) gone.
- **A free step never runs beside credits left held.** When an earlier task's hold is still open (its answer was lost, or
  the row knows of an older one), a step that holds nothing is refused as `busy` (409; nothing sent or counted; `alarm: a
  free task beside an open hold refused <user> <job> <action>`): the next look at the project settles that hold from the
  counts as they are, and the step can be made then. Its own counts are so never settled from credits agreed for
  something else.
- **Never above a hold.** A hold is made only for an amount the person saw (the quote) or allowed (the reading at the
  start, a plain ▶ Continue). A settle takes at most what is held (`settle_credits`); counts that would cost more are
  not charged and logged (`alarm: settle … credits beyond the hold not charged`).
- **Only a task that holds credits moves the price.** While nothing is held, counts that cost more than the row's
  record of the last settle (`billed`) are not counted as charged (`alarm: box counts rose without a hold`, once per
  project). The rise is weighed before any reading that comes back (`box.js` `roseOf`): the counts' cost over
  the record's + the failed pages' reading charged again; a page marked failed in the same status gives its reading
  back beside it (in a settled status), never hides it.
- **Our loss stays our loss**. Credits the counts cost that were never charged (the two cases above) are
  written off in the row's record (`billed.w`): the ledger is told the counts' cost less the reading given back less
  `w` (the detail's `credits`), and every later hold, quote, ▶ Continue and paid edit is sized from the counts' whole
  cost, so it holds for the new work alone and what was written off is never asked for again.
- **No hold comes back while its task may run**. A start / confirm / ▶ Continue whose send to Modal ends
  unsure (the call threw, 502 / 504, a 2xx without `ok`) keeps its hold and its row ("sent") and answers 200 with
  `unsure: 1`; the read after the grace time settles it from the counts. A clear refusal (another 4xx / 5xx) gives the
  hold back as before. The row keeps the number of the hold it saw (`hold_n`); a settle from a read names it
  (`settle_credits` `p_holds`), and when the project has been held again since, the ledger answers "open" and nothing
  is settled or written (the newer call's read settles it).
- **Each rule has its own free allowance**: the free pages of the page rule count only `jobs` rows of unit
  `page`, the free credits of the box rule only rows of unit `credit` (`hold_pages` / `settle_pages` / `hold_credits`,
  `account()` per unit). A switch from "1" to "0" or back never takes a bought credit or refuses a step while the
  account shows free ones of the step's rule.
- **A project counts to the month it was started in** (design §6): the free credits of a new month are for the
  projects started in it; a project started in an earlier month pays its next step from bought credits. The detail
  says so (`box.old`), and the page shows it with that step's price and the balance of bought credits, and tells when
  the month starts again in the person's own time. **Only while nothing is on sale** (the built info offers no pack:
  `src/seller.js` `onSale`) such a project could never go on; it then takes the new month's free credits like any
  other (`free_month`, called before its hold: what it had used stays the earlier month's, what it takes from there on
  is the new month's allowance). With a pack in the build the rule above holds again, for every project.
- **The charge does not fall** below the most the counts have cost, whatever a later `status.json` says (`alarm: box
  counts fell`), with one exception, "failed pages are free": the reading of pages the GPU job marks as failed (`rf`:
  shown pages that a run failing on our side left unfinished — confirmed pages it still had to letter, and the pages it
  had read itself before it could rest) is left out while they stay marked, and comes back at once, hold or not (the
  detail's `failed_pages`), once the status is settled: while it is not (a task running, or in its grace time with a
  status older than the task) nothing is given back yet, and the detail shows the ledger's charge (the page's charge =
  the ledger). A done project whose status gives a reading back is an alarm (`alarm: box failed pages given back on a done
  project`). A ▶ Continue that finishes them charges their reading again, once. A person's stop, a hidden page or a
  refused file is not a failure on our side and marks nothing.
- **A status that cannot be read** (only the GPU job writes it): the project is charged as the Worker last saw it, the
  open hold comes back, nothing is given back from the record (`alarm: box status unreadable, settled as last seen`,
  only when a hold was open).
- **The row first.** A task that holds credits writes its row (`held`, the task's time) before the ledger holds, and a
  start writes `held` before its hold. A call that is cut short after its hold or its send (the Worker stopped, an
  answer that never arrived) so leaves a row that says so, and it heals by itself: the first read after the task's
  grace time (35 minutes) settles the hold from the project's own counts (nothing ran: all of it comes back). A start
  cut short before its row said "started" is charged nothing: its hold comes back once the uploads' 20 minutes are
  over, at a read of the list, or at the daily clean-up when the person never comes back. A hold the row does not know
  of makes the next confirm answer 409 `started_already` once; the read after the grace time settles it.
- **Every movement is a row**: each hold, each settle and each give-back is one `credits_ledger` row (`hold:` /
  `release:` / `back:` refs per project; a hold's row keeps its price question and the number agreed to: `asked`,
  `agreed`), and the project's `jobs` row keeps its pages read, box units, quote and final;
  the person reads both in `GET /api/account/history`.

**The daily self-check** (`billing_check`, the daily job's fifth outside call): the `jobs` rows against the ledger rows,
two records written by different statements. One log line, counts only: `billing check ok projects <n>`, or `alarm:
billing check projects <n> c<k> <n> …` naming each count above 0:
| | A count above 0 means | Look at |
|---|---|---|
| `c1` | a project whose hold / release / extra rows do not sum to its paid credits used + held | the project's `credits_ledger` rows against its `jobs` row |
| `c2` | a box project whose rows' free parts do not sum to its free credits used + held | the same |
| `c3` | a box project that used more than its quote (what it had used + the new hold, at each hold) | must never happen: `settle_credits` takes at most the hold. Stop new box projects (`BOX_BILLING` = "0"), keep the rows |
| `c4` | a box project that used more than its counts cost at today's full price | expected after a price cut for projects started before it (they keep their own price list); else as `c3` |
| `c5` | an account whose balance is below 0 | must never happen (a hold is refused beyond the balance; refunds and chargebacks take unused credits only): the account's ledger rows |
| `c6` | an account that used or holds more free units of one unit this month than that unit's allowance (pages against `FREE_PAGES_PER_MONTH`, credits against `FREE_CREDITS_PER_MONTH`: `billing_check` `p_free_per_month`, `p_free_credits`) | expected after an allowance was lowered mid-month; else a fault (a switch from "1" to "0" no longer counts here) |
| `c7` | a project held for more than `keepDays` + 2 days | the clean-up could not settle it (`sweep … failed` lines), or two calls at one moment left a hold no row knows of: give the open hold back by hand in the SQL editor, `select public.settle_credits('<user id>', '<project id>', 0, null, null, false);` (the whole open hold comes back, what was charged before stays; the service's loss if that task did run) |
| `c8` | a settled row that still holds something, or a held row that holds nothing | a fault in `hold_credits` / `settle_credits`: keep the rows, report it |
| `c9` | a box project whose hold rows or release rows are not one per hold | the same |
| `c10` | a ledger row that takes credits without a price the person agreed to: a hold that names no price question or holds more than was agreed, or a row that takes and is neither a hold nor a purchase's own (`lot`); counted from the first hold that names its question on | must never happen (the table refuses such a row): `select conname, convalidated from pg_constraint where conname = 'credits_ledger_agreed';` → one row, else run `schema.sql`; then give the row's credits back with a `grant` row |

`billing check failed <code>` = the call itself failed (the next day's run checks again); `alarm: billing_check
missing: run schema.sql` = the switch is on and the database is older than the rule.

Deploy order for the price question on each hold (2026-12-22): **the Worker first, then the database**
(`migrations/20261222_agreed_price.sql`, or the whole `schema.sql`). The new Worker works with the older database (it
calls the holds as before and logs `alarm: holds do not keep their price question: run schema.sql`); an older Worker with
the new database is refused every hold (`unnamed`: 500 `hold_failed`, nothing held, nothing charged) until it is replaced.
So after the migration a Worker from before it goes back only behind `rollback/20261222_agreed_price_back.sql` (run it
first; RUNBOOK §4a "Putting a Worker from before 2026-12-22 back"). Never run an older `schema.sql` for that: it puts the
older functions beside the new ones, and the older Worker's call then fits two of them. The same after
`migrations/20261221_refund_rules.sql` was run again: run `20261222_agreed_price.sql` once more behind it, and
`20261224_free_month.sql`, then `20261224_refund_totals.sql` and `20261224_refund_totals_then_disputes.sql` behind that one, in this order.

Deploy order for the projects of an earlier month while nothing is on sale (2026-12-24): **the database first, then the
Worker** (`migrations/20261224_free_month.sql`, or the whole `schema.sql`). An older Worker works with the new database
and never calls `free_month`, so there is nothing to undo when the Worker goes back alone. The new Worker with the
older database refuses such a project's step as before (402 `not_enough_credits`; `alarm: free_month missing: run
schema.sql`).

Deploy order for the refunds of one order at the same moment (2026-12-24): **the database first, then the Worker**
(`migrations/20261224_refund_totals.sql`, or the whole `schema.sql`). An older Worker works with the new database (it
calls `refund_part` without `p_cumulative`, as before), so there is nothing to undo when the Worker goes back alone. The
new Worker with the older database answers a refund made at the reseller 5xx, nothing recorded, until the migration has
run; the reseller delivers it again. The same holds for the refunds beside a dispute, a deletion or each other:
`migrations/20261224_refund_totals_then_disputes.sql` **after** `refund_totals` (on a database without it, it stops with an
error and changes nothing) and **before** the Worker; it also keeps the credits a project gives back to a closed purchase from
turning free ("Credits a project holds while their purchase closes" below). Never run `refund_totals` again behind it: it would put a second form
of `refund_part` beside the new one, and the calls would fit both. After **any** older migration file was run again, run this one once more
behind it: `20261224_free_month.sql`, `20261222_agreed_price.sql` and `20261221_refund_rules.sql` hold older forms of
`settle_credits`, `settle_pages` or the refund functions, and nothing would say that they are back.

**The operator's order for switching it on**
1. Run the current `schema.sql` in the Supabase SQL editor (safe to repeat): `hold_credits`, `settle_credits`,
   `billing_check`, the `jobs` columns `unit`, `pages_read`, `boxes`, `quote` and the ledger's `free` column. The
   Worker of the page rule runs on unchanged.
2. Deploy the GPU job that writes `bx` and knows the quote (`deploy/pipeline.py`; it must be live **before** the
   switch: a box project run by an older GPU job has no counts, is charged the reading of its lettered pages only and
   logs `alarm: box project without counts`).
3. Set `CREDIT_PACKS` to the credit packs (its numbers are credits added to the balance; a credit bought before the
   switch stays one credit), the prices and `FREE_CREDITS_PER_MONTH`, then `BOX_BILLING = "1"` and deploy the Worker
   and the page together (the page reads `features.box_billing`).
4. Switching back to `"0"` is safe at any time: running box projects end under their own rule; new ones are priced in
   pages, each rule with its own month's allowance.

## Error codes
Every refusal is `{"error": "<fixed English sentence>", "code": "<code>", …numbers}`; the sentence never holds anything
the user sent (no title, file name, option value or line). The page shows its own sentence per code. Every answer,
refusals included, carries `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer`,
`Strict-Transport-Security: max-age=31536000` and, unless the route sets its own, `Cache-Control: no-store`.
| Status | Code | Numbers | When |
|---|---|---|---|
| 400 | `bad_json` | | the body is not a JSON object |
| 413 | `body_too_large` | `max_kb` | a body over 64 KiB (a task's: over 1.4 MB); refused from `Content-Length`, or as the stream passes the limit (the rest is not read; each piece is copied as it comes, so tiny pieces cost no more memory than the bytes) |
| 400 | `bad_setting` | (`min`, `max` for sizes) | a settings value (the sentence names the setting and its allowed values) |
| 400 | `bad_list_kind` · `bad_item_id` · `bad_ids` | `max` (ids) | ★ / ✋ bodies |
| 400 | `bad_options` · `bad_language_pair` · `bad_font` · `bad_direction` · `bad_size` · `bad_honorifics` · `bad_ocr` · `bad_rtl` · `bad_strip` · `bad_art_text` | `min`, `max` (`bad_size`) | a project's options |
| 400 | `links_off` | | `urls` sent, or `…/links` |
| 400 | `no_files` · `bad_file` · `bad_object_name` · `duplicate_object` · `bad_kind` · `no_manifest` | | the file list of a create |
| 400 | `bad_file_size` | `min` (36) | a size that cannot be a sealed file |
| 413 | `file_too_large` | `max_mb` (plaintext MB of that kind) | a file over its kind's sealed limit |
| 413 | `too_many_files` | `max` | more files than pages per project + 20 |
| 413 | `project_too_large` | `max_mb`, `mb` | a create whose files together (plaintext, counted from the sealed sizes) exceed the plan's project cap; refused before a place or a link is given |
| 400 | `bad_pages` | | `pages` not a whole number ≥ 1 and ≥ the pictures listed |
| 413 | `too_many_pages` | `pages`, `max` | more pages than the plan allows |
| 402 | `no_pages_left` | `available` (0) | no free page and no credit left |
| 402 | `not_enough_pages` | `pages`, `available` | create, start, ▶ Continue (`pages` = what is left to letter) |
| 429 | `too_many_pending` | `pending`, `max` | 10 projects added and not started in the last 24 h (counted by create in `u/<user>/added.json`, times only: a start frees its place, a deletion does not) |
| 409 | `nothing_to_continue` | `pages`, `done` | ▶ Continue of a project that ended done with every page lettered |
| 400 | `bad_key` · `bad_title` | `max_bytes` (1024, `bad_title`) | `PUT …/key`, rename |
| 409 | `key_exists` · `wrong_account_key` | | `PUT …/key` |
| 409 | `no_key` | | a start before `PUT …/key` |
| 409 | `upload_incomplete` | | a start more than 20 minutes after create |
| 400 | `uploads_missing` | `missing` | a start before every listed object is uploaded (one shorter than its announced size counts as not uploaded and is removed) |
| 413 | `upload_too_large` | `max_mb` | an uploaded object larger than its announced size or its kind's limit (it is removed) |
| 409 | `started_already` · `not_started` | | start twice; resume / edit / redo before a start |
| 409 | `busy` | | a task or a delete while the project is worked on |
| 409 | `project_moved` | `rev` | an edit or a redo that carries `base` (the project's `rev` as the page showed it; the page sends it with every one that has a price: `fix`, `extra`) while the project's `rev` is higher: another tab, device or agent changed it since, maybe with this very change. Answered after `busy` and before the envelope is taken or a price is looked at; the page reads the project again. Without `base`: not looked at |
| 429 | `jobs_at_once` | `running`, `max` | other projects of the user are running |
| 429 | `too_many_openings` | `max`, `used`, `retry_after` (seconds to the next midnight UTC) | create or start with `open: 1`: the plan's openings of project files of the UTC day are used up |
| 429 | `too_many_tasks` | `max`, `used`, `retry_after` (seconds to the next midnight UTC) | the plan's GPU tasks of the UTC day (start, ▶ Continue, edit, redo) are used up |
| 409 | `pages_held` | `pages`, `available`, `held` | create, start, ▶ Continue: not enough pages now, but enough once the whole allowance held for running projects of an unknown page count (an archive, a PDF, a strip) comes back |
| 402 | `continue_needs_credits` | `pages`, `available` | ▶ Continue of a project started in an earlier month: it takes no free pages of this month, and the credits alone do not cover the pages left (the free pages would) |
| 402 | `not_enough_credits` | `credits`, `available` | the box rule: create, start (the reading), a confirm (the quote), ▶ Continue: the account has fewer credits than the step holds |
| 409 | `credits_held` | `credits`, `available`, `held` | the box rule's `pages_held`: not enough credits now, but enough once the credits held for running projects of an unknown page count, or a start's limit budget, come back |
| 402 | `continue_needs_credits` | `credits`, `available` | the box rule: a confirm or ▶ Continue of a project started in an earlier month (it takes no free credits of this month; the free credits would cover it, the paid ones alone do not). Never while nothing is on sale |
| 409 | `quote_needed` | `n`, `a`, `read`, `credits` (the quote) | the box rule: a plain ▶ Continue while the project waits for its quote's confirm |
| 409 | `quote_changed` | `n`, `a`, `read`, `credits` (the quote now) | a confirm whose numbers are not the project's quote now (it changed since the page showed it: show the new one); for a paid edit `n`, `credits` = the Worker's price of those `n` boxes |
| 400 | `bad_extra` | | the box rule: `extra` not `{n, credits}` (whole numbers, `n` from 1), or on another route than an edit |
| 409 | `hold_changed` | `credits`, `up_to` (what the step would hold now) | the box rule: a start, a plain ▶ Continue or the translator switch whose clear `next` is not what the Worker would hold now, or left out (the page shows the new numbers and asks again) |
| 400 | `bad_base` | | `base` not a whole number from 0 |
| 400 | `bad_next` | | `next` not `{credits, up_to}` (whole numbers; `up_to` null or whole), or on a project of the page rule, or with another task than a start, a plain continue or the switch |
| 409 | `no_quote` | | a confirm of a project that does not wait for a quote |
| 400 | `bad_quote` | | `quote` not `{n, a, credits}` in whole numbers, or sent with another task than a continue |
| 400 | `bad_task_kind` | | the box rule: `who_n` / `finish_rest` (not for a project priced by its text boxes); `quote` / `extra` on a project of the page rule; `translator` other than `"gemma"` alone with a continue |
| 409 | `started_already` | | the box rule also: a confirm or ▶ Continue while credits are still held for the project (a second click at the same moment; a call cut short: it clears after the task's grace time) |
| 409 · 500 | `billing_rule` · `hold_failed` | | the project's record in the ledger is of the other rule (never mixed; an alarm line) · the ledger's hold answered something unknown |
| 409 | `not_finished` | `pages`, `done` | edit or redo of a project whose pages are not all lettered (▶ Continue first) |
| 400 | `bad_envelope` | | not an envelope of format 1 (keys, types, lengths) |
| 413 | `envelope_too_large` | `max_kb` | `ct` over 1 MiB of plaintext |
| 400 | `envelope_key` | | sealed to a pipeline key the Worker does not know (reload `/api/info`) |
| 400 | `envelope_mismatch` | | made for another user, project or action |
| 400 | `envelope_expired` · `envelope_future` | `max_age_s` (600) · `max_ahead_s` (60) | `t` outside −600 … +60 s (seal again with `/api/time`) |
| 409 | `envelope_reused` | `sent` (1 = its task was sent; left out = it is on its way) | this very envelope came before and was not refused: nothing is held, charged or sent again. Answered before anything else about the project (`busy`, prices, `started_already`), so a page whose first answer was lost sends the same envelope once more and learns that it was taken; it never seals a new one for it. An envelope that was refused or not sent is forgotten and may come again. With `t` 0 the page only asks: known = this answer, unknown = refused, never taken |
| 400 | `bad_reader` | | `rtl` / `strip` not true / false |
| 404 | `no_project` · `no_file` · `no_font` · `no_keybox` · `not_found` · `no_events` (`no_project` also on the ☑ marks routes: no such project of this user) | | |
| 409 | `no_stop` · `no_download` · `llm_auto` | | not in the cloud |
| 400 | `bad_account_id` · `bad_keybox` · `bad_fresh` | | `/api/key`, `/api/key/reset`, `/api/keybox`, `/api/key/fresh` |
| 400 | `bad_format` | | `/api/account/history?format=` other than `json` / `csv` |
| 400 | `bad_refund` · `bad_orders` · `bad_order` | `max` (50, `bad_orders`) | account delete's `refund` not true / false; refund's `orders`; the claim's `order` |
| 409 | `account_key_exists` · `keybox_wrong_key` · `keybox_changed` · `box_needed` · `list_changed` · `account_busy` | | key routes, account delete |
| 409 | `too_many_keys` | `max` (8) | `PUT …/key` of a ninth key (the account's projects are under 8 already; a key without a project does not count), `PUT /api/keybox` |
| 409 | `changed_meanwhile` | | the same file written at the same moment elsewhere (try again) |
| 401 | `signin_missing` · `signin_invalid` · `signin_guest` · `signin_agent` (a token made for an agent app: no route takes one; agent apps use a connection address at the relay) | | sign-in |
| 403 | `worker_refused` | | a signed-in request that comes from a Cloudflare Worker (`CF-Worker` header): the API answers a person's page only |
| 503 | `agent_unpaired` · `relay_down` | | `POST /api/agent/pair`: no `RELAY_PAIR` binding; the relay did not answer or answered nonsense |
| 401 | `account_closed` | | a closed account's token (still valid up to an hour after the deletion): every write but `POST /api/account/delete`, and `GET /api/account` / `…/history` |
| 403 | `account_refused` | | an account whose mailbox the operator banned (`schema.sql` `ban_mailbox`; "The free allowance's guards"): every write but `POST /api/account/delete`, and `GET /api/account` / `…/history`; the message names contact@willtoon.com |
| 403 | `purchase_blocked` | `why`, `until` | both buy steps, before any order reference: `why` `refunds` (two refunds of used credits within 12 months, the account's or its mailbox's: no buying until `until`, ISO) or `dispute` (a chargeback of one of the account's purchases is open: until it ends, at most 180 days); the page shows the account's notice |
| 403 | `refund_block` | `until` | every hold (a new project, ▶ Continue, edit, redo) and every free ↶ / ↷ move of an account under the `refunds` block, until `until`; its free allowance is 0 meanwhile. Reading, downloads, the account's refund and its deletion stay open |
| 403 | `opening_soon` | | a build with "opening soon" on (`build_info.py --opening-soon`, `src/soon.js`; RUNBOOK §6a) and an account not in the secret `OPENING_SOON_ALLOW`: every write but `POST /api/account/delete`, and `GET /api/account` / `…/history` (checked before the free allowance's guards: no profile read) |
| 403 | `origin_refused` | | an origin not in `ALLOWED_ORIGINS` |
| 404 | `ack_off` | | `POST /api/account/ack` on a database without `account_ack` (run `schema.sql`) |
| 405 | `method` | | a method the address does not take |
| 429 | `rate_limited` · `rate_limited_starts` · `rate_limited_signin` · `rate_limited_claim` · `rate_limited_draw` · `rate_limited_marks` | | per user / per address limits (`rate_limited_draw` / `rate_limited_marks`: `POST …/draw/links` / `POST …/marks/links` over `RATE_DRAW`, per user, one budget for both) |
| 400 | `bad_marks` · `bad_marks_size` | `step` (4096) | ☑ `POST …/marks/links`: a body other than `{size, rev}`, a `rev` that is not a whole number from 1; a size that is not the sealed size of whole 4 KiB plain steps |
| 409 | `marks_moved` | `rev` (the newest stored set's) | ☑ `POST …/marks/links`: the `rev` is not above the newest stored set's (another tab or device wrote meanwhile: read again, write on it) |
| 413 | `marks_too_large` | `max_kb` | ☑ the marked lines' set would pass `LIMIT_MARKS_KB` of plain text |
| 400 | `bad_page` | | 🎨 drawing routes: not a page name; for a put, no `out/<page>.png`; for a `del` alone or the GET links, neither that nor a drawing object |
| 400 | `bad_part` | | 🎨 a part not `json` / `mul` / `top` / `frames` / `h<NNNN>.<mul\|top\|frames>`, a part twice, a part in both `put` and `del`, a `put` item not `{part, size}`, more parts than `PUT_MAX` / `DEL_MAX` / `GET_MAX`, nothing asked |
| 400 | `bad_draw_size` | `min` (36) | 🎨 a part's size is not a whole number ≥ the size of a sealed empty file |
| 413 | `draw_too_large` | `max_mb` | 🎨 a part over its sealed cap (a layer 24 MB, the JSON 1 MB plaintext) |
| 413 | `draw_full` | `max_mb` | 🎨 the project's `draw/` could pass its cap (1 GB): each object counted once, as the largest of what is stored, what a link still open may put (`u/<user>/drawopen.json`) and what is put now |
| 413 | `draw_steps_full` | `max_steps` (32) | 🎨 the page would hold more than 32 undo snapshots of one layer (stored, minus this request's `del`, plus `put`) |
| 409 | `deleting` | | the project's delete has started and not finished: no start, no task, no key, no name, no reading direction, no more 🎨 ☑ drawing or marks links |
| 503 | `signin_unreachable` · `accounts_not_set_up` · `accounts_unreachable` · `accounts_error` · `translator_not_set_up` · `crypto_not_set_up` | | a service missing or failing; `accounts_error` also: a file of the account is there and cannot be read (`alarm: stored file unreadable`, "Logs"): nothing is written over it |
| 502 | `translator_unreachable` · `translator_refused` | | the Modal start endpoint, where the step holds nothing or its send is a clear refusal (a 4xx, a 5xx but 502 / 504). A start, ▶ Continue or confirm whose send ends unsure (no answer, 502 / 504, a 2xx without `ok`: the work may have started) answers 200 with `unsure: 1` instead, its hold kept for the read after the grace time |
| 500 | `store_not_set_up` · `server_error` | | the bucket binding / signing key missing; an unexpected fault |
| 503 | `contact_off` | | the contact box: a setting or secret missing (the sentence names `CONTACT_TO` when it is set) |
| 400 | `contact_bad_email` · `contact_bad_topic` · `contact_bad_name` · `contact_no_message` · `contact_too_long` · `contact_bad_text` · `contact_no_check` | `max` (`contact_bad_name` 100, `contact_too_long` 5000) | the contact box's fields: one plain address; a topic of the list; a name of one line; a message of text (tab and line breaks only) up to the limit; a token of the check's shape |
| 413 | `body_too_large` | `max_kb` (32) | the contact box: from `Content-Length` before a byte is read, or as the stream passes 32 KiB |
| 403 · 503 | `contact_check_failed` · `contact_check_unavailable` | | Turnstile said no (or the token is another widget's / host's) · siteverify unreachable |
| 429 | `rate_limited_contact` | | `RATE_CONTACT`, per address, counted after a passed check |
| 503 | `contact_unavailable` | | SES refused or unreachable: the sentence names `CONTACT_TO`, never SES's words |
| 503 | `seller_unset` | | `GET /api/seller`: one of `SELLER_NAME`, `SELLER_ADDRESS`, `SELLER_PHONE` empty (the page shows the contact address instead); with `?at=front` and real payments on, one of the five (the line stays hidden) |
| 429 | `rate_limited_seller` | | `GET /api/seller` over `RATE_SELLER` (unbound: `RATE_IP`), per address (an IPv6 address by its /64) |
| 503 | `onepage_off` · `onepage_busy` | | the free one-page translator: `ONEPAGE_PER_DAY` is 0 or a setting is missing · the processor task could not be started (the page is given back), or as many pages are at work as the day's money allows (about 15; before this answer the Worker closes those that are over: the answer is there, or none came in 5 minutes) |
| 400 · 413 | `onepage_bad` · `onepage_no_check` · `onepage_too_big` | | not a page as the site sends it · no Turnstile token · over 3 MB |
| 403 · 503 | `onepage_check_failed` · `onepage_check_unavailable` | | Turnstile said no · siteverify unreachable |
| 429 · 409 | `onepage_visitor` · `onepage_failing` · `onepage_day` · `onepage_again` | | the visitor's pages of the last 24 hours are used · too many of the visitor's pages failed (twice their number) · the day's pages or its $0.19 are used · this page number was sent before (after a broken line the page then asks for its answer) |
| 503 / 400 / 401 / 413 | `payments_off` · `webhook_bad_headers` · `webhook_too_old` · `webhook_bad_signature` · `webhook_not_json` · `webhook_no_id` · `body_too_large` | (`max_kb`) | the payment webhook (answered to Polar, not to the page; a body over 2 MiB is refused before its signature is checked) |
| 429 | `rate_limited` | | the payment webhook over `RATE_WEBHOOK` (unbound: `RATE_IP`), per address, before the body is read (the reseller retries the delivery) |
| 503 | `payments_off` | | `POST /api/pay/polar` (the page's buy button): not set up. The page has no `code.*` sentence for it yet (it shows `code.unknown` with the code) |
| 429 · 503 | `too_many_orders` · `accounts_error` | `max` (429) | the buy step: the user's order references of the last 24 h reached `PAY_REFS_PER_DAY` · they could not be counted (no reference is made then) |

`status.json` codes the page also needs (`note_code` / `error_code`; the pipeline adds its own): `waiting_uploads`,
`starting`, `gpu_wait`, `upload_incomplete`, `not_picked_up`, `no_news`; the stand's fake pipeline writes `envelope_<§9.3 code>`
(e.g. `envelope_expired`), `too_many_pages`, `no_pages`, `bad_manifest`.

## Limits (`src/limits.js`; each a `[vars]` entry in `wrangler.toml`, the rate limits its `[[ratelimits]]` bindings)
| Var | Default | Refusal |
|---|---|---|
| `FREE_PAGES_PER_MONTH` | 30 | 402 `no_pages_left` · `not_enough_pages` |
| `BOX_BILLING` | `"0"` (`"1"` = new projects are priced by their text boxes: "The box rule" above) | |
| `FREE_CREDITS_PER_MONTH` | 300 (pricing v2: the code and `wrangler.toml`; 100 before; the box rule's free allowance, in credits; its own count, apart from the free pages: only projects charged in credits use it) | 402 `not_enough_credits` |
| `FREE_GUARD_KEY` (secret, required) | none: 32+ random characters, never changed (`openssl rand -hex 32 \| npx wrangler secret put FREE_GUARD_KEY`). The free allowance's guards (`src/freeguard.js`) hash the mailbox and the network with it (HMAC-SHA256); without it (or under 32 characters) the guards are off, one `alarm: FREE_GUARD_KEY not set` line per Worker instance | |
| `FREE_NEW_ACCOUNTS_PER_IP` · `FREE_IP_WINDOW_DAYS` | withheld: abuse-guard settings (accounts per network, an IPv4 address or an IPv6 /64, that used their free allowance within that many days, each counted at its first hold that takes free units; 0 accounts = no cap; days 1 … 30: the network hashes are deleted after 30 days) | no refusal: the free allowance of that account is 0 (`GET /api/account` `free_block`) |
| `OPENING_SOON_ALLOW` (secret, not required) | none: read only by a build with "opening soon" on (`build_info.py --opening-soon`; `GET /api/info` `features.opening_soon`); the sign-in service's user ids that may use the service meanwhile, separated by commas, spaces or new lines (other entries are ignored); missing or empty = nobody (`src/soon.js`, RUNBOOK §6a) | 403 `opening_soon` |
| `TURNSTILE_SIGNIN_SITEKEY` | `""` (no check): the sign-in's Turnstile widget (public site key; its secret key goes into Supabase, not the Worker) | the sign-in service refuses a sign-in mail without a valid token (`captcha_failed`) once Supabase's captcha is on |
| `ONEPAGE_PER_DAY` · `ONEPAGE_PER_VISITOR` | 0 · 3 (the free one-page translator: pages a day for all together, 0 = off; pages per network in 24 hours). It needs the contact box's Turnstile pair and `FREE_GUARD_KEY` too | 503 `onepage_off` · 429 `onepage_day` · `onepage_visitor` |
| `PRICE_LIST` | `"2"` (pricing v2: new projects get list `v: 2`; `"1"` = the list before it) | |
| `ASK_LANGUAGE` | `"0"` (`"1"` = a project whose first pages clearly speak another language than the one chosen waits for an answer, nothing charged or held: docs/CONTRACT.md §5.2 "The question on the page language"; box rule only) | 409 `other_lang` (another `/resume` meanwhile) · `no_question` |
| `PRICE_READ_CREDITS` · `PRICE_BOX_CREDITS` · `PRICE_ART_BOXES` | list 2: 3 · 2 · 1; list 1: 3 · 1 · 2 (whole numbers: read and box 0 … 1000, art 1 … 100; anything else = the default). A project keeps the list of the moment it was made | |
| `PRICE_SETUP_CREDITS` · `PRICE_FIX_CREDITS` | 80 · 40 (list 2 only: the fixed setup of a project (its first job), and of a further run or a fix; 0 … 100000) | |
| `PRICE_EST_BOXES` | 8 (typical boxes on a page: only for the page's estimate before a project is read; 0 … 1000) | |
| `PRICE_HY4_PCT` · `PRICE_AGENT_PCT` · `PRICE_ME_PCT` | 100 each (per cent of this app's price, 0 … 100; agent / me are priced and tested, their route is not open under the box rule yet) | |
| `LIMIT_FREE_PAGES_PER_JOB` · `LIMIT_PAID_PAGES_PER_JOB` | 20 · 500 (`wrangler.toml`; not set: 20 · 200; the second one is also the switch of large projects: "Projects of more than 200 pages" above; the site's pages say both numbers: after a change of either, the step named beside them in `wrangler.toml`) | 413 `too_many_pages` |
| `LIMIT_FREE_JOBS_AT_ONCE` · `LIMIT_PAID_JOBS_AT_ONCE` | 1 · 2 | 429 `jobs_at_once` |
| `LIMIT_FREE_TASKS_PER_DAY` · `LIMIT_PAID_TASKS_PER_DAY` | 20 · 1000 (pricing v2: the code and `wrangler.toml`; the free plan had 100 before) | 429 `too_many_tasks` (tasks sent to the GPU job per account and UTC day: start, ▶ Continue, edit, redo, whether they hold pages or not) |
| `LIMIT_FREE_MOVES_PER_DAY` · `LIMIT_PAID_MOVES_PER_DAY` | 300 · 3000 (the code and `wrangler.toml`) | 429 `too_many_tasks` with `moves: 1` (the free changes: undo / redo, `move: 1` on price list v2, "Undo this change" and taking added boxes away, `free` there, and every task that goes with `light: 1`; per account and UTC day, not among the tasks above; with `LIGHT_RUN` off each is one of those tasks) |
| `LIMIT_FREE_OWN_PAGES_PER_DAY` · `LIMIT_PAID_OWN_PAGES_PER_DAY` | 40 · 400 (the code and `wrangler.toml`; at least twice the pages per project: raised by itself on a plan of more than 200 pages) | the pages the free steps of price list v2 may have lettered on the service's own cost, per account and UTC day (`u/<user>/own.json`): an edit's task carries what is left as `own` and until when it holds as `own_by`, the GPU job refuses more, or later, with `undo_paused`; a step sent again for its lettering with none left: 409 `undo_paused`, nothing sent |
| `LIMIT_FREE_OPENS_PER_DAY` · `LIMIT_PAID_OPENS_PER_DAY` | 5 · 20 (the code and `wrangler.toml`) | 429 `too_many_openings` (project files opened per account and UTC day, `u/<user>/opens.json`; the ones that failed count from the third on; only with `PROJECT_FILE`) |
| `LIMIT_PENDING_PROJECTS` | 10 | 429 `too_many_pending` (projects added and not started in the last 24 h; `u/<user>/added.json`) |
| `LIMIT_PAGE_MB` · `LIMIT_ARCHIVE_MB` | 10 · 300 | 413 `file_too_large` · `upload_too_large` |
| `LIMIT_BIG_ARCHIVE_MB` | 1000 (one archive on a paid plan of more than 200 pages; no effect otherwise; never below `LIMIT_ARCHIVE_MB`) | the same |
| `LIMIT_FREE_PROJECT_MB` · `LIMIT_PAID_PROJECT_MB` | 200 · 2000 (unset: the plan's pages per project × `LIMIT_PAGE_MB`) | 413 `project_too_large` (a project's files together, plaintext: the GPU job opens all of them in its memory before it can count a page; it refuses more than 2000 MB itself, `too_big`) |
| `LIMIT_DRAW_LAYER_MB` · `LIMIT_DRAW_JSON_KB` · `LIMIT_DRAW_PROJECT_MB` | 24 · 1024 · 1024 (not in `wrangler.toml`: the defaults of `src/draw.js` `drawLimits` apply until a `[vars]` entry is added) | 413 `draw_too_large` · `draw_full` |
| `LIMIT_MARKS_KB` | 256 (not in `wrangler.toml`: the default of `src/marks.js` `marksLimits`; rounded down to whole 4 KiB, at least 4) | 413 `marks_too_large` |
| `RATE_API` · `RATE_TASKS` · `RATE_IP` · `RATE_CLAIM` · `RATE_DRAW` | 300 · 5 · 120 · 3 · 60 per 60 s (`RATE_DRAW`: drawing saves and marked-lines writes together) | 429 `rate_limited` · `rate_limited_starts` · `rate_limited_signin` · `rate_limited_claim` · `rate_limited_draw` · `rate_limited_marks` |
| `RATE_CONTACT` | 1 per 60 s (a binding's period is 10 or 60 s: at most 10 messages in 10 minutes per address, per Cloudflare location) | 429 `rate_limited_contact` |
| `RATE_PAY` | 10 per 60 s per user (`POST /api/pay/polar`: each call keeps a new order reference); unbound = `RATE_API` only | 429 `rate_limited` |
| `RATE_SELLER` | 10 per 60 s per address (`GET /api/seller`, on top of `RATE_IP`); unbound = `RATE_IP` | 429 `rate_limited_seller` |
| `RATE_WEBHOOK` | 60 per 60 s per address (`POST /webhooks/polar`, before the body is read; a refused delivery is retried by the reseller under the same event id: `wrangler.toml`); unbound = `RATE_IP` | 429 `rate_limited` |
| `PAY_REFS_PER_DAY` | 5 new order references per user in the last 24 h (counted in `pay_refs`; at most 1000; not in `wrangler.toml`: the default applies until a `[vars]` entry is added) | 429 `too_many_orders` (`max`) |

Every per-address limit (`RATE_IP`, `RATE_CLAIM`, `RATE_CONTACT`, `RATE_SELLER`, `RATE_WEBHOOK`, and the relay Worker's `RATE_IP`)
counts the address's network (`src/netkey.js` `rateKeyOf`): an IPv4 address as it is, an IPv6 address by its /64
(changing the last 64 bits gives nothing), an IPv4-mapped IPv6 address as its IPv4 address. Turnstile's check still
gets the whole address.

`/api/info` and `GET /api/account` show them under `limits` (`tasks_per_day` and `project_mb` for the plan, and in
`free` / `paid`).

### The free allowance's guards (`src/freeguard.js`; `schema.sql` `free_decide`, `free_first_hold`, `ban_mailbox`)
An account is looked at at its first request that needs the free allowance (every write, `GET /api/account` and its history) and keeps the answer (`profiles.free_state`); `ok` and `banned` are final, the other states are looked at again when their cause may be gone (`profiles.free_recheck_at`, and at once when the sign-in's mailbox is another than the one the state was decided with, `profiles.free_mail_hash`):
- `ok`: the free allowance, as before.
- `mailbox`: another account (live, or deleted less than 12 months ago) has the same mailbox; looked at again a day later (the 12-month purge frees it) and at once with another address. One mailbox, one text (`canonicalEmail`): lower case, the domain in its ASCII (IDNA) form; at Gmail the dots and everything from `+` dropped and `googlemail.com` = `gmail.com` (Google's own rule); which other providers' spellings count as one mailbox: withheld: abuse-guard settings.
- `disposable`: the domain, or a domain above it, is on the throwaway list (`src/disposable_domains.js`) or is a relay (forwarding alias) service (`RELAY_DOMAINS` in `src/freeguard.js`): both lists withheld: abuse-guard settings; a sub-domain counts too. Looked at again a day later and at once with another address.
- `ip`: `FREE_NEW_ACCOUNTS_PER_IP` accounts of the same network used their free allowance within `FREE_IP_WINDOW_DAYS`. A network's place is taken at an account's first hold that takes free units (`free_first_hold`: a start or ▶ Continue), never by signing in, reading the account or setting the key, so idle accounts block nobody; an account `ok` when its network was still open, whose first free hold finds the network full, turns `ip` there and that hold takes no free unit. Looked at again when the rows that block leave the window (at most a day ahead), so a refusal never outlasts the window. Accounts made before the guards (`profiles.free_legacy`) are neither counted nor capped; accounts `ok` under the first guards (their network counted at the decision) are marked counted (`profiles.free_net_counted`).
- `no_mail`: the sign-in names no e-mail address; looked at again a day later and at once when it has one.
- `banned`: the operator banned the mailbox (`schema.sql` `ban_mailbox`, only for an account closed for fraud or abuse, never on a deletion the user asked for; RUNBOOK §4d G7): every account with that mailbox, and every new one with it, is refused: 403 `account_refused` on every write but `POST /api/account/delete` and on `GET /api/account` / `…/history` (the page's account box says so, with contact@willtoon.com); the project reads stay. The ban is kept until the operator lifts it (`lift_mailbox_ban`: those accounts are decided again). An account whose mailbox the database does not know yet (refused before the schema kept `profiles.free_mail_hash`, or never looked at): the ban names the account (`free_bans.user_id`, refused at once; `"pending": true`; RUNBOOK G7). That row is kept until the mailbox's keyed hash replaces it, or the account is deleted (`on delete cascade`), or the ban is lifted, whichever comes first. The hash replaces it at the account's next request the guards look at (every write but the account's deletion, `GET /api/account` and its history; not a project read) that carries an e-mail address (`free_decide`, called only while the profile keeps no mailbox hash; it keeps it from then on), when that mailbox has no ban of its own yet; when it has one, the mailbox is refused by that ban and the row naming the account stays; a request with no e-mail address replaces nothing.

Any state but `ok`: free allowance 0, in the Worker's limits and in the SQL holds themselves (`free_allowance` in `hold_pages`, `hold_credits`); signing in and buying work as usual (not for `banned`). Stored: `free_mailboxes` (the mailbox's keyed hash, its account while it lives; 12 months after a deletion it goes, `purge_retained`), `free_ips` (the network's keyed hash and the time, no account; deleted after 30 days), `free_bans` (a banned mailbox's keyed hash, kept until lifted; or the banned account's id, kept until the mailbox's hash replaces it (normally at the account's next request), the account's deletion or the lift, whichever comes first) and, on the profile, the hash the state was decided with. No e-mail or IP address is stored or logged; the log says `free allowance refused <state>` (once per change) only. Alarms (once per Worker instance): `alarm: FREE_GUARD_KEY not set: the free-credit guards are off`, `alarm: free guard columns missing` / `alarm: free_decide missing: run schema.sql` / `alarm: free_first_hold missing: run schema.sql` (an older schema: run `schema.sql`), `alarm: CF-Connecting-IP missing or unreadable: the free-credit network cap is off for such requests` (a request that did not come through Cloudflare's proxy, or a header changed on the way: the address is never logged).

## Logs (no content)
The Worker's console lines: `fault <method> <route with :id / :name> 500 <error type> <file:line>` (never the error's
message: a parse error quotes its input), `modal start refused <status> <code word or -> <user> <job> <action>`,
`alarm: stored file unreadable <key>` (`src/r2.js`: a JSON file of an account or project, named by its ids, is there but
does not parse or breaks off, twice in a row; the request was answered 503 `accounts_error` and nothing was written over
the file. Once = a bad read, nothing to do. Again and again for one key = the file is damaged: keep a copy, repair its
JSON by hand and put it back; until then the requests of this account that need it are refused),
`task refused too_many_tasks <user> <start|continue|edit|redo> used <n> max <n>` (an account past its daily tasks: abuse shows here),
`supabase <method> <table> <status> <PostgREST code>`, `supabase admin delete <status> <user>`, `settle <user> <job> pages
beyond the hold not covered: <n>`, the box rule's lines (each with the user and project id and nothing else; what they
mean: "The box rule" above): `alarm: settle <user> <job> credits beyond the hold not charged: <n>`, `alarm: box counts
rose without a hold <user> <job>` (once per project), `alarm: box counts fell <user> <job>`, `alarm: box status
unreadable, settled as last seen <user> <job>`, `alarm: box project without counts <user> <job>` (a GPU job older than
the rule ran it), `alarm: confirm refused by the GPU job <user> <job>` (the sealed numbers of a confirm were not the
clear ones: a changed page, or a client that sends other numbers than it seals; never for a paid edit, whose page may
change in another tab), `alarm: hold <user> <job> the
project's record is of the other billing rule` / `alarm: settle <user> <job> the project's record is of the other
billing rule`; `alarm: hold without an agreed price refused <user> <job> <credits> <question or none> <agreed>`, `alarm: hold
without an agreed price refused by the database <user> <job> <credits>`, `alarm: a free task beside an open hold refused
<user> <job> <action>`, `alarm: holds do not keep their price question: run schema.sql` (once per Worker instance); the
daily self-check (counts over all accounts, no user): `billing check ok projects <n>` / `alarm:
billing check projects <n> c<k> <n> …` / `billing check failed <code>` / `alarm: billing_check missing: run
schema.sql`; `purge records <n> webhook_events <n>` / `purge failed <code>`, `expiry lapsed <lots>
credits <n> remind_30 <lots> remind_14 <lots> remind_7 <lots>` / `expiry failed <code>`, `paid value [<CURRENCY> <minor
units> …] unpriced <credits> jpy_limit 10000000 over <0|1>` / `paid value failed <code>` (the daily Cron Trigger: sums
over all accounts, never one user's), `alarm: auth traces not purged at deletion: audit <n> sessions <n> refresh_tokens
<n>` / `… (call failed)` and `alarm: auth audit sweep not done` (counts only: no user id, no e-mail), `contact check
unreachable <status>` and `contact send failed <status> <SES error type word or ->` (no field of the message, no
address); the payment files log a provider event id, and `alarm: paid order not credited <provider> <event id>
<unknown_ref|unknown_pack|no_order_id>` when a paid order adds no credits (no known order reference, a product
not in `CREDIT_PACKS`, or no order id; the event is not recorded, so a redelivery after a fix credits it; refund it by
hand otherwise: "Refunds of paid credits" below); `alarm: credits_ledger has no country column: run schema.sql`
(a purchase credited without its country);
the agent pairing (`src/agent_pair.js`, no user id): `alarm: agent
pairing asked without the RELAY_PAIR binding (…)` and `agent pairing failed <error type | answer>`; for a refund made at the reseller (`src/pay_refund.js`, the
event id only): `alarm: refund for unknown order <provider> <event id>` (answered 503 for the first hour after the
event), `alarm: refund waits for a running project <provider> <event id>` (answered 503; both one line per delivery),
`alarm: refund waits for a changing purchase <provider> <event id>` (answered 503),
`alarm: refund note not written <provider> <event id> …` (R2 refused it: only the reseller's repeats are left),
`alarm: refund still not taken back <provider> <event id> <why> hours <n>` (hourly, a note older than 6 hours) and once a day
`alarm: refunds at the reseller not taken back for more than 6 hours <n>`; the hourly count `refund notes <n> taken <n>
waiting <n> old <n>` (only when there is a note), `refund notes failed <code>`, `refund notes failed at a deletion <code>`,
`alarm: refund exceeds unused credits <provider> <event id>`, `alarm: refund below the amount owed <provider> <event
id>`, `alarm: refund not taken back <provider> <event id> <partial|no_share|no_id|no_purchase>`, `alarm: refund of a charged-back or
lapsed order <provider> <event id>`, `alarm: refund took more credits than read <provider> <event id>` (what each means
and what to do: "Refunds of paid credits" below); the hourly deletion notice (`src/notice.js`, counts over all
accounts, "The deletion notice" below): `notice users <n> due <n> sent <n> failed <n> refused <n> back <n> waiting <n>
no_address <n> raced <n> over <n> too_late <n> closed <n> skipped <n> db_skip <n> day <n> pass <0|1> stop
<-|run|day|ops|calls|key|quota|rate|refused|schema|db|paused> ops <n> calls <n>` (`due` = projects whose mail is due and
that rest done, `waiting` = due or too late but not resting done yet, `failed` = no answer or 5xx: tried again by the
rules, `refused` = refused for good (none today), `back` = given back, `over` = projects this run marked over (tries
used up), `too_late` = projects this run marked too late (owed a mail, less than 60 hours left: none goes), `closed` =
accounts not on the opening-soon list, `skipped` = `u/` folders that are no sign-in user (not a UUID), `db_skip` =
accounts whose address lookup the database refused as a bad request, `day` = this UTC day's mails, `pass 1` = the run
reached the end of the list) / `notice off` (a setting missing) / `notice failed <code>`, `notice mail failed <status>
<Resend error name or ->`, `alarm: notice mail refused <status> <Resend error name or ->` (Resend refused the key, 401 /
403, or the mail as sent, another 4xx such as a From the domain does not cover or a field: no notice goes until it is
fixed, nothing lost meanwhile), `alarm: notice too_late <n>`, `alarm: notice over <n>` (each project once: "The
deletion notice" below), `alarm: notice db <code or ->` (the address lookup: the run stopped on the database, or an
account's lookup was refused), `alarm: notice off: keep_days is not 14`, `alarm: notice_to missing: run schema.sql`. No order number, no amount
of one user, no body, query, title, file
name or envelope. Cloudflare's side (`wrangler.toml` `[observability]`, docs read 2026-11-24): Workers Logs is on by
default for new Workers and keeps console lines plus an *invocation log* per request ("details such as the Request,
Response, and related metadata", method and URL named; whether headers are in it is not stated) for 7 days
on every plan (developers.cloudflare.com/observability/pricing/). Set here: console lines kept, `invocation_logs = false` (no request URL / metadata kept), traces off. Whether
an invocation log would hold request headers or a body is not stated on those pages; with invocation logs off none is
kept by that feature, and the Worker logs none itself. `wrangler tail` streams live events (not stored). In the
dashboard: leave Logpush off.

## Steps for the operator (with the accounts)

Commands run on your own machine in `deploy/worker/` (`npx wrangler …` downloads Wrangler; 4.36.0 or later is needed
for the rate limiter). Replace every `YOUR-…` placeholder in `wrangler.toml`.

1. **R2 bucket** (private; no public access, no r2.dev URL):
   `npx wrangler r2 bucket create willtoon`
2. **Lifecycle rules** (deletion usually within 24 h after expiry):
   `npx wrangler r2 bucket lifecycle add willtoon uploads in/ --expire-days 1`
   `npx wrangler r2 bucket lifecycle add willtoon projects ch/ --expire-days 14`
   Check: `npx wrangler r2 bucket lifecycle list willtoon`. The `ch/` rule also expires the drawing layers
   (`ch/<user>/<job>/draw/`) and the page history (`hist/`); each object counts its own age, so a file saved late
   lives up to 14 days after its save, unless the Worker deletes it first: when a project leaves the list at 15 days old
   (not while it holds pages), `list()` deletes every object of it under `ch/` and `in/` at that read of the list
   (`src/projects.js`), and the daily clean-up does the same for every user, read or not (`src/sweep.js`). The rules
   stay the back-stop. The page shows each project's deletion date as its `created` +
   `GET /api/info` `features.keep_days` (= `keepDays`, 14): the `ch/` rule must never be shorter. A bucket that still has
   the old 7-day rule: `npx wrangler r2 bucket lifecycle remove willtoon --name projects`, then add the 14-day rule
   above, **before** this Worker is deployed.
3. **Bucket CORS** (the browser PUTs uploads and GETs pictures straight from R2; the fonts come from the Worker itself,
   step 5, so this rule does not need them). Save as `cors.json` (Wrangler's
   format) and run `npx wrangler r2 bucket cors set willtoon --file cors.json`:
   ```json
   {"rules": [{"allowed": {"origins": ["https://willtoon.willtoon.workers.dev"], "methods": ["GET", "PUT", "HEAD"],
               "headers": ["Content-Type"]}, "exposeHeaders": ["ETag"], "maxAgeSeconds": 3600}]}
   ```
   The `origins` / `methods` keys are from the R2 CORS page; `headers`, `exposeHeaders`, `maxAgeSeconds` in Wrangler's format
   were **not** confirmed there. If `cors set` refuses them, set the same rule in the dashboard (bucket → Settings → CORS
   policy) in the S3-style format the page shows: `[{"AllowedOrigins": [...], "AllowedMethods": ["GET","PUT","HEAD"],
   "AllowedHeaders": ["Content-Type"], "ExposeHeaders": ["ETag"], "MaxAgeSeconds": 3600}]`.
4. **R2 API tokens** (dashboard → R2 → Manage API tokens): one *Object Read & Write* token **limited to this bucket**
   for the Worker's presigning (`R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`), and a second one for Modal (its own
   secret, set on the Modal side). Note the account id (`R2_ACCOUNT_ID`).
5. **Fonts**: put every file `info.json` → `faces` names into the bucket, and read each one back:
   `bash ../tools/put_fonts.sh willtoon` (from the repo root: `bash deploy/tools/put_fonts.sh willtoon`; add `--dry-run` to
   see the commands without uploading). It uploads each `fonts/<file>` with `--content-type font/ttf --remote`, then reads
   it back and compares the size and the bytes with the repo's file, and fails naming the one that differs.
   **Re-run it whenever `fonts/` changes**, and give a changed font a new file name (its answer is kept a year).
   The Worker answers `GET /fonts/<file>` itself, streaming the bucket's `fonts/<file>` with the API's CORS (no
   redirect: a CORS request redirected to the store reaches it as `Origin: null`, which no rule for the site matches); a bucket
   without them breaks only the page's `@font-face` (lettering uses the GPU image's own copy), so nothing else notices.
6. **Supabase**: create the project; in its SQL editor run `schema.sql` (tables, Row Level Security, the functions
   `hold_pages` / `settle_pages` the Worker calls to hold and settle pages under a lock, the `retention` schema with
   `retire_account` / `purge_retained` for account deletion; running it again is safe, and a database made with an
   earlier `schema.sql` (before the refund line) must run it again: its `credits_ledger` / `jobs` foreign keys change from `cascade` to `restrict`; the
   refund line adds `lot`, `amount_minor`, `currency` to `credits_ledger` and `unused`, `price_minor`, `amount_minor`,
   `currency` to `retention.records`, and replaces `retire_account(uuid, text, boolean)` by
   `retire_account(uuid, boolean, boolean, boolean)`: deploy the Worker right after, the old one calls the old form; the
   Worker that writes a refund made at the reseller with `refund_part` needs it in first: a refund refused 5xx
   meanwhile is delivered again by the reseller). Do **not**
   add `retention` to Data API → Exposed schemas. Switch
   the project to **asymmetric JWT signing keys** (ES256 or RS256): the Worker accepts only tokens it can check against
   `<project URL>/auth/v1/.well-known/jwks.json` and refuses HS256 (a shared secret) on purpose. Sign-in providers: e-mail
   link + Google (Kakao optional); Turnstile on sign-up. Leave **Anonymous sign-ins off** (the Worker refuses their tokens
   anyway: each would get free pages without an e-mail). Note the project URL (`SUPABASE_URL`), the **publishable** key (for the page, via `build_info.py`) and the
   **secret / service_role** key (`SUPABASE_SERVICE_KEY`, Worker only).
7. **Modal**: deploy the pipeline (`deploy/modal_app.py`, the other half: Modal app `willtoon`, models Volume
   `willtoon-models`, start URL `https://<workspace>--willtoon-start.modal.run`), with `requires_proxy_auth=True` on the start
   endpoint; make a proxy auth token (dashboard settings → proxy auth tokens, or `modal workspace proxy-tokens`); its id
   and secret are `MODAL_KEY` / `MODAL_SECRET`; the endpoint's URL is `MODAL_START_URL`.
8. **info.json** (from the repo root, with the same `fonts/` as the pipeline's image):
   `python deploy/worker/build_info.py --supabase-url https://YOUR-PROJECT.supabase.co --supabase-key YOUR-PUBLISHABLE-KEY`
   Optional: `--signin-providers google` (default; empty = e-mail only; each one must be switched on in Supabase Auth:
   Google's steps and its check are deploy/RUNBOOK.md §4e),
   `--no-legal` (no footer links). **Encryption** (`features.crypto`): `--pipeline-key <file>` = a JSON file with the
   pipeline's **public** key `{"kid", "pub"}` (CRYPTO_FORMAT §9.1; the script refuses a file with a private part or a
   `kid` that is not the first 8 bytes of SHA-256 of `pub`), `--build <commit or tag>` = the commit of the `web/` files
   served. Without `--pipeline-key` the shipped `"pipeline": null` stays and every task is refused with
   `crypto_not_set_up`. The key pair is made once by the operator (the private half goes to the GPU job's Modal Secret
   only; `deploy/RUNBOOK.md` W2 runs this step with it). During a key change put the old `kid` in `PIPELINE_KIDS`.
   The same public file is pinned for the page: `python deploy/tools/pin_pipeline_key.py --pub <file>` writes it into
   `web/pipeline_keys.json` (`--keep` during a key change: old and new), committed with the release; the page seals only
   to a pinned key, so a `kid` here that the served page does not pin stops every task until a page release pins it.
   **Agent relay** (optional): `RELAY_URL = "https://<relay host>"` in `[vars]` → `GET /api/info` answers
   `features.agent.url = "https://<relay host>/mcp"`; unset = no `features.agent`. The `[[services]]` binding
   `RELAY_PAIR` (the relay Worker's `Pairing` entrypoint; deploy the relay first) lets the page's tab get its one-time
   ticket (`POST /api/agent/pair`); without it that route answers 503 `agent_unpaired` and the agent box cannot attach.
   **Multi-page edit** (find and replace, the proper nouns): `MULTI_PAGE_EDITS = "1"` in `[vars]` once the deployed GPU
   job knows the sealed task with `edits` / `names` (`deploy/pipeline.py`) → `GET /api/info` answers `features.edits =
   true`; `"0"` (the default) = no `features.edits`, and the page sends each page's own edit task. The Worker reads
   nothing of the task either way: the fields travel only inside the envelope.
   **Added text box + leftover spots**: `ADD_TEXT_BOX = "1"` in `[vars]` once the deployed GPU job knows the
   sealed edit with `addbox` and puts `left_list` in the detail (`deploy/pipeline.py`, CONTRACT §5.2) → `GET /api/info`
   answers `features.addbox = true` and the page shows "+ Text box" and the spots; `"0"` (the default) = no
   `features.addbox`, and the page draws nothing of either. Only a switch: no route of its own; an added box is an edit
   task (one of the day's tasks; an added box with a free place is free, else its price is shown first) whose fields the Worker never sees.
   **The first visit's window**: `WHY_FIRST = "1"` in `[vars]` → `GET /api/info` answers `features.why_first = true` and a
   visitor without an account sees "Why Willtoon?" by itself, once per visit, until "Do not show this again"; `"0"` (the
   default) = it opens from the bottom bar only.
   **Project file** (`.willtoon`): `PROJECT_FILE = "1"` in `[vars]` once the deployed GPU job knows the opening
   (`deploy/openfile.py`, CONTRACT §5.2) and `LIGHT_RUN = "1"`, with `BOX_BILLING = "1"` and `PRICE_LIST = "2"` →
   `GET /api/info` answers `features.project_file = true` and the page saves and opens project files; `"0"` (the
   default) = neither, and a create with `open` is refused (`open_off`).
   **Buy buttons** only once the Polar account exists (without it the page shows no buy
   button and says "more pages can be bought soon" when the pages run out): `--polar-link '3500|https://<Checkout Link>|$19.99'` (repeat; an
   https link on a polar.sh host). `deploy/tools/pay_setup.py` makes the products,
   Checkout Links and the webhook endpoint in the sandbox and prints these flags and `CREDIT_PACKS`. Then run
   this step again and redeploy.
   In Supabase Auth → URL Configuration, add the site's address (`https://willtoon.willtoon.workers.dev/`) as Site URL / redirect URL
   (the sign-in link and Google come back there), and put `{{ .Token }}` into the Magic Link e-mail template if the
   e-mail should also carry the 6-digit code (the page takes both).
9. **Secrets** (`R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `SUPABASE_SERVICE_KEY`, `MODAL_KEY`, `MODAL_SECRET`; later,
   with the payment account, `POLAR_WEBHOOK_SECRET`, not required for a
   deploy: without it the webhook and the buy step answer 503 "payments are not set up yet" and
   `CREDIT_PACKS` stays `'{}'`).
   For the **first** deploy put
   them in a JSON file **outside the repo** (`{"R2_ACCESS_KEY_ID": "…", …}`) and go to step 10 with `--secrets-file`;
   delete the file afterwards. Later changes: `npx wrangler secret put <NAME>` (asks for the value).
   The Korean terms page's seller box: `SELLER_NAME` · `SELLER_ADDRESS` · `SELLER_PHONE` (the operator's name, address
   and phone, in no served file; `GET /api/seller` answers them to the site's page only), put after the first deploy with
   `deploy/tools/seller_secrets.py --put` (deploy/RUNBOOK.md W3a; prints names only). Not required: without them the
   route answers 503 `seller_unset` and the box shows the contact address. The same tool puts `SELLER_BUSINESS` (the
   business name) and `SELLER_REG_NO` (the business registration number): with the three they are the line at the bottom
   of the Korean front page and app, which shows once real payments are on (`GET /api/seller?at=front`); needed before
   the switch to live (RUNBOOK §8 step 3).
10. **Deploy**: `npx wrangler deploy --secrets-file <path to that file>` the first time (Wrangler 4.167.0 `deploy --help`:
    "secrets to upload with the version (JSON or .env format) … omitted secrets will not be deleted"), later plain
    `npx wrangler deploy`. It refuses while a secret of `[secrets] required` is missing. The Worker's URL is
    `https://willtoon-api.<your subdomain>.workers.dev` (or a custom domain route).
11. **The site**: the assets-only Worker `willtoon` of `deploy/site/wrangler.toml` with `web/` as static assets (no build
    step; `wrangler deploy --config <checkout>/deploy/site/wrangler.toml` from a scratch folder, deploy/RUNBOOK.md §6;
    `web/_redirects` serves `/static/*` from the root; `web/legal/` holds the drafts of the terms, privacy and refund pages: fill their
    `{{…}}` first); in `web/index.html` set
    `<meta name="transapp-api" content="https://willtoon-api.<your subdomain>.workers.dev">`; put the site's origin (`https://willtoon.<your subdomain>.workers.dev`) into `ALLOWED_ORIGINS`
    and the bucket CORS rule.
12. **Webhooks and packs** (`deploy/tools/pay_setup.py --provider polar --env sandbox` does the API part of this
    from key files and writes the webhook secrets into the secrets folder; README of that script): Polar →
    webhook endpoint `https://<worker URL>/webhooks/polar`, format raw, API version `2026-10`, events `order.paid`,
    `order.refunded`, `dispute.created`, `dispute.updated` (how a dispute goes on and ends; without it a dispute that is
    won gives no credits back, and one that is lost blocks buying for 180 days); an endpoint that is there without one of
    them gets it with `pay_setup.py … --add-events`, which touches nothing else. Its `whsec_…` secret is
    `POLAR_WEBHOOK_SECRET`. The checkout carries only a random **order reference** (`wo_` + 32 hex), never the account id (the privacy page's promise): the
    Worker makes it at each click and keeps ref → account in the table `pay_refs` (schema.sql; run the updated
    schema.sql once in the Supabase SQL editor before the first purchase — it is safe to repeat), and the webhook reads
    the account back from it; `purge_retained` drops a reference after 30 days, an account deletion at once (it stays
    once its order is credited: a Checkout Link may be paid again). A purchase made without a click on the page's button
    carries no order reference: no credits, the alarm line `alarm: paid order not credited polar … unknown_ref`, refund it
    by hand. Polar: a click asks `POST /api/pay/polar` for an order reference
    and opens the Checkout Link with `?reference_id=<it>`; the Worker reads the order's `metadata.reference_id` (an
    account id in `customer.external_id` or `metadata.user_id` is not read). Map each
    Polar product id to pages in
    `CREDIT_PACKS`. Polar's
    API version `2026-10` is kept about nine months (polar.sh/docs/api-reference/2026-10/versioning, read
    2026-12-10): move the webhook endpoint and `pay_setup.py` to the next version before about April 2027.

### What to test first (in this order)
1. `GET /api/info` from the site's origin (CORS, `features.cloud`), and from another origin (403).
2. Sign in; `GET /api/settings` with the token (JWKS, `iss`, `aud`).
3. From the page: the key set-up, then a project of two small made-up pictures (sealed PUTs with
   `Content-Type: application/octet-stream`), then start. Look at `u/<user>/jobs.json` (`title_enc`, no title),
   `in/<user>/<job>/f001 … manifest` (download one: it must start with `WTN1` and read as noise) and the `jobs` row.
4. Modal receives the task (its log: codes and counts only), writes `ch/<user>/<job>/status.json` (clear) and sealed
   `detail.enc`, `src/`, `out/`; the page's poll shows the pages.
5. `GET …/file/out/001.png` with `Accept: application/json` → `{url, expires}`; the bytes are sealed (the page opens them).
6. Workers Logs in the dashboard: console lines only, no request URLs (invocation logs off).
Before any of this, the whole page can be tried locally against this Worker's code with fakes:
`deploy/tools/node/bin/node deploy/devstand/stand.mjs` (prints the addresses and the stand's pipeline key) and
`node tests/ui_cloud.js` (the page's browser test, not published).
7. Polar sandbox: one test purchase through a Checkout Link (card 4242 4242 4242 4242, any future date, CVC 100) → one
   `credits_ledger` row, **for the buyer's user id**, ref `polar:<order id>`, `country` = the country entered at the
   checkout; "Redeliver" the event → still one row. The whole plan: the payments
   sandbox report's E2E section.
8. Rate limit: six starts within a minute → the sixth gets 429.
9. Holds: after a start, the `jobs` row is `held` and (with credits) one `hold` row is in `credits_ledger`; in the SQL
   editor `select public.hold_pages(…)` as `anon` must be refused (execute is granted to `service_role` only).
10. The box rule, once `BOX_BILLING` is `"1"` ("The box rule" above): a project of two small made-up pictures → after
    the start its `jobs` row says `unit` `credit`, `held`, and one `hold:` row is in `credits_ledger` (the reading: 6);
    at the quote the row is `settled` with a `release:` row; the page shows the quote; after the confirm a second
    `hold:` row of the quote's credits, and at `done` the row's `free_used + paid_used` = 6 + the boxes lettered, at
    most its `quote`. `GET /api/account/history` lists the same. The next day's log has `billing check ok projects <n>`.

### Account deletion: what is kept, and the operator's part
Korean e-commerce act §6 and its decree §6 ① are the reason to keep anything. On `POST /api/account/delete` the record
below moves to `retention.records` under a new random `retention_id` (no user id, no e-mail, no project id, days only);
everything else goes at once (R2 objects, `credits_ledger`, `jobs`, `profiles`, the sign-in user with its e-mail). A
closed account's access token (valid up to an hour after the deletion) cannot write: without a `profiles` row every
write but the deletion itself answers 401 `account_closed`, so nothing is stored again under `u/`, `in/` or `ch/`. Kept 5
years from each record's day: `purchase` (provider, order number, credits bought, price paid + currency, unused paid
credits, their refund amount, what happens to them: `owed <day>` · `claimable until <day>` (120
days after the purchase, to the second: `claim_until`, the purchase's time in `bought_at`; a Korean one: 5 years after
it, when its credits lapse; the day written is the Korean day) · `claimed <day>` (the amount of the claim's moment: 90 %
past 14 days, also when the deletion came within them) · `paid <day>` (also: a refund at the reseller after the
deletion paid it, `retained_refund`) · `owed <day> full <why>` / `owed <day> breach` (operator_refund) · `forfeited`
(not Korean, more than 120 days old) · `jp_restricted` · `void chargeback` / `void fraud` / `void sandbox` · `void
dispute; was <note>; amount <x>` (open disputes only: decided for us, the note before it comes back) · `lapsed`; each
kept 5 years from its own day, so a Korean claim ends with the record), `refund` (a refund paid, or a chargeback; one
the reseller made after the deletion: `<provider>:<order>:<id>`, no note), `usage` (per paid project: day settled,
pages, credits, engine; `failed on our side twice <day>` for a project with the double failure, service_failure (a)),
`dispute` (each dispute of a purchase and where it stands), `closing` (deletion day, paid credits left, `refund_owed` · `claimable` · `forfeited` · `none`), `deletion`
(request day, done day, categories deleted); `dispute` 3 years. A user who never bought, never paid for a project
and holds no paid credits leaves the `deletion` row only. Beside it, for 12 months, `retired_lots`: each purchase's
order reference with the mailbox's keyed hash (no account, no amount), so that a refund of used credits the reseller
makes after the deletion still counts for the mailbox (`used_refunds`, without account); `purge_retained` drops both. The Cron Trigger
(`17 3 * * *` UTC) runs `dailyJob`: `purge_retained` (a record goes the day after its `delete_after`; `webhook_events`
after 30 days), `expire_lots`, `unused_paid_value`, and the clean-up of expired projects (`src/sweep.js`):
every user's projects older than `keepDays` + 1 day lose their `ch/` and `in/` files, then their row (a held
one is settled first, as the list read does; one still at work waits); a budget per run (`SWEEP_R2_OPS`, default 400 R2
calls, which keeps a run near Free's 10 ms CPU; `SWEEP_SETTLES`, default 10 settles) and `sweep/state.json` (the list cursor and the last finished user) carry an
unfinished pass to the next day; a failed delete keeps the row and is tried again; the log line has counts only. The same
run takes away what a request or a deletion that was cut off left of a deleted account (by the marks under `gone/`, nothing
else), and counts the `u/` folders whose user has no profile without deleting them; at most 10 calls to the accounts service a run. On the
Workers Free plan: 5 Cron Triggers per account, 10 ms CPU per invocation, 50 subrequests to the outside and 1,000 to R2,
no separate fee listed (docs in `wrangler.toml`): the other steps and the sweep's settles use up to about 34, closed accounts up to 10 more;
the three Supabase calls wait, their CPU is small, but
`expire_lots` / `unused_paid_value` walk every buyer's ledger in the database (fine for thousands of buyers; measure).

**The deletion notice** (`src/notice.js`, `src/notice_mail.js`; hosted only): one e-mail per project,
72 hours before its deletion. Its own Cron Trigger (`7 * * * *` UTC, every hour; `index.js` `jobOf` picks the job by the
trigger, the daily job above stays as it is) runs `noticeRun` over every account's `u/<user>/jobs.json`. The rules:
- **When (T):** the deletion moment D = the project's `created` + `keepDays` days, to the second (the date the page
  shows on the project, `web/cloud.js` `keepUntil`). A project's mail is due from N = D − 72 hours (11 days after its
  start) while at least 60 hours are left (`FLOOR_S`: until D − 60 hours, to the second, first try and every retry
  alike), so the mail's "in 3 days" is never more than half a day off; a run mails every due project it reaches, so the
  mail goes within the hour after N while each run gets through all accounts. With less left no mail goes (a project
  already that close when this shipped, one whose runs were missed, or one a cap kept waiting): the run marks its row
  once (`nt.late`, the tries kept) and counts it, `too_late` in the counts line and `alarm: notice too_late <n>`, only
  when a mail was owed (the project rests done, the account may get mail); the page's red mark and banner still show
  the true day. After the first deployment the projects already that close are marked so in the first runs (expected);
  later, a `too_late` means runs were missed or `NOTICE_PER_DAY` was too low for that day (it holds a project until
  the next UTC day, which may be past its floor). The texts say "11 days ago" and "in 3 days": with any `keepDays`
  other than 14 no mail goes (`alarm: notice off: keep_days is not 14`).
- **Which (R):** a project that rests with a finished result (`projects.js` `restsDone`: done, nothing at work; a
  project still at work is looked at again next run), not being deleted, of an account that may get mail:
  `rpc/notice_to` (`schema.sql`) answers its address and language only when the account exists, is not deleted or
  being deleted (no `retention.pending` row), has a confirmed, non-empty address, is not banned (`banned_until`, the
  free allowance's `banned` state); while "opening soon" only accounts on `OPENING_SOON_ALLOW` (no database call for the
  others). No mail for a deleted or expired project, one without a result, a closed account, or an address the mail
  service refuses.
- **Exactly once (O):** before the mail goes, the project's row gets the Worker's own field `nt` = `{f: first try, at:
  this try, n: tries}` (Unix seconds), written under the list's etag guard on its newest copy (a run that meets another
  finds the mark and sends nothing; a row changed meanwhile, a task started on it, or a row the user deleted is left:
  `raced`); after Resend's answer `ok: 1` (sent). A try whose answer
  never came or failed (5xx, no answer) is tried again after 30 minutes, at most 3 tries, only within 23 hours of the
  first and only while the window of T lasts (at least 60 hours left, checked again on the clock of each claim; then
  the row is marked too late, never while a try may still be on its way). A project whose tries are used up without an
  answer that it went is marked once (`nt.over`), counted `over` and `alarm: notice over <n>`. Every try of a project
  sends the same `Idempotency-Key` (`notice-` + sha256 of `<user>/<project>`); Resend keeps a key 24 hours and answers
  a repeat from it (its 409 `invalid_idempotent_request` counts as sent), so a mail that went although its answer was
  lost is not sent again. A refusal (nothing sent) is given back (the mark as it was before this try) and stops the
  run: 401 / 403 = the key, any other 4xx = the mail as sent (Resend's 4xx answers are about the request or the
  account, such as a From its domain does not cover or a field, never about one recipient; the address is a confirmed
  one): both with `alarm: notice mail refused <status> <name>`, no mail goes until it is fixed and none is lost
  meanwhile (each run tries the first due mail again; a project still refused at its floor is marked too late); 429 =
  the rate limit or the day's / month's quota. `end: <status>` (refused for good, no more tries) is kept for an answer
  known to be about one recipient (`END_NAMES`, none today). The mark goes with the row (a deleted project or account
  takes it along).
- **Accounts and the database (A):** only `u/` folders named as a sign-in user (a UUID, the only id `notice_to` takes)
  are looked at; another folder (a test's, a tool's) is counted `skipped`, no call. An address lookup the database
  refuses as a bad request (a data or rules error: codes 22xxx, 42xxx) is counted `db_skip` and the run goes on with
  the next account; no answer or the database's own error (5xx and the rest) stops the run at that account (`stop db`;
  the next run starts there again). Both with one `alarm: notice db <code>` line a run (the stop's code, else the
  first; `-` = no code).
- **Caps (C):** `NOTICE_PER_RUN` mails a run (default 10), `NOTICE_PER_DAY` mails a UTC day (default 30; counted in
  `notice/state.json` before each mail, so a cut run never passes it by more than one; two runs at the same moment can
  pass it by a few), `NOTICE_R2_OPS` R2 calls a run (default 400: about 390 accounts with nothing due, as the sweep),
  `NOTICE_CALLS` outside calls a run (default 40, under Free's 50: one `notice_to` per account with a mail due, one Resend
  call per mail); `NOTICE_PER_RUN` or `NOTICE_PER_DAY` `0` = paused. At a cap the run keeps its place in
  `notice/state.json` (`{v: 1, page, after, day, n, at}`: the list cursor, the last account finished, the day's count)
  and the next run goes on from there; a pass that reaches the end starts again at the next run. The notice mails
  share one mail provider's daily quota with the sign-in mails (the same account sends both): `NOTICE_PER_DAY`
  stays well under it, and the operator watches it (a run that meets it stops with `stop quota`).
- **The mail:** the account's language (`user_metadata.lang`, which the page sets in any of its languages:
  `web/cloud.js` `cloudLangSync`), else English; HTML + plain text; the site's address in that language (`/` or
  `/?lang=xx`). Any language but English: that language on top, English below (the account may have picked a page
  language it does not read): its part, a rule, the English part (`lang="en"`, its button to `/`), "———", both
  footers; the subject "<its subject> / <English subject>" (`noticeSubject`). An English account: the English mail
  alone. No project id, name or title (the service cannot read a title); From `WAITLIST_FROM`, Reply-To
  `CONTACT_TO` (as the opening alert's mails), through `RESEND_API_KEY`. Off ("notice off") while any of these, the
  site's address or the Supabase settings is missing.
- **Stored:** nothing new about the user but the row's `nt` and the account's `ack_at` (the first project's box,
  `POST /api/account/ack`). Logs: counts only (below).
On the Workers Free plan this is the Worker's second Cron Trigger of the account's five (the site and relay
Workers in this repo have none).
- **A former user quotes an order number** (decree §6 ② 2): the second query at the end of `schema.sql`.

### Refunds of paid credits: the operator's part (SQL editor; there is no route or page for it)
The rule (`schema.sql` "paid credits"): free credits first, then purchases oldest first; a purchase's
refund = unused credits × price per credit × 100 % within 14 days of the purchase, to the second (also when partly
used), × 90 % until 120 days after the purchase, then 0 (`past_12_months`, the code keeps its name: still usable, not refundable; forfeited
on deletion), rounded down to the minor unit. A Korean purchase (billing country `KR`; without a country, paid in KRW:
`lot_is_kr`) stays at 90 % for the 5 years. Japan's switch (`JP_REFUND_RESTRICTED`) applies to a purchase with billing
country `JP`, and without a country to one paid in JPY (`lot_is_jp`). Paid credits lapse 5 years after purchase, to
the second (`expire_lots`; while a project of the account holds paid credits, on the first daily run after it ended);
the days the page shows (a purchase's day, its expiry, the notices at 30 / 14 / 7 days)
are Korean days (Asia/Seoul). The country comes with the purchase (Polar's
`billing_address.country`; none in the order = no country = the KRW rule; the packs are set up in USD
(`deploy/tools/pay_setup.py`), so a USD purchase without its country is never Korean). The operator's 100 % / 90 % paths
below also pay purchases past 120 days.
- **One purchase's country by hand** (the order named none and the buyer shows
  where they live, e.g. a Korean billing address on the reseller's receipt): `select
  public.set_purchase_country('<order>', 'KR');` (the order number, Polar's order id; the country's
  two capital letters, ISO 3166-1). It writes only into a purchase that has no country: `{"ok": true, "set": true}`;
  `"set": false` = it had one (shown in `country`, unchanged; a set country is the reseller's answer and stays);
  `not_found` = no purchase with that order number (a deleted account's: its record was settled at the deletion);
  `bad_country` = not two capital letters. Check: `select ref, country from public.credits_ledger where ref =
  'polar:<order>';` and the purchase's refund line in `select public.credit_lots('<user id>');`.
- **Credits a project holds while their purchase closes** (`schema.sql` "credits that come back to a closed purchase"):
  when the project ends, or a failure on our side gives used credits back later, what belongs to the closed purchase
  (counted as if it were open still: free credits first, then the oldest purchase; several purchases: only its own part)
  does not turn into free credits. A `late_back:<provider>:<why>` row takes it along in the same transaction, however long the
  project ran: `dispute` (disputed or charged back: it waits with the purchase, and comes back with the rest when the
  dispute is won), `lapse`, `refund` (the reseller had paid back used credits too: as many as that refund paid for; the count
  of used credits refunded, and a block it was the reason for, goes back by as many). After the account's own refund of its
  unused credits, credits that come back later were never paid back: they stay the account's, until their money goes back
  after all: a refund at the reseller above what was taken, a dispute or the operator's chargeback takes what the account
  still has of them (worked out under the account's lock, also when they come back between the two steps of one refund),
  and only the rest counts as used credits refunded. The end is the same whichever comes first, the money or the credits. A
  running project that holds such credits: the refund waits for it (`refund waits for a running project`); a dispute or a
  chargeback does not wait: what it could not take then goes when it comes back from that project. Such credits, once used,
  are never counted as used ones of a purchase bought (or won back) later, nor as spent free credits given later.
- **What is owed:** `select * from public.refunds_owed();` (since, `account` / `deleted`, reseller, order number,
  amount in minor units, currency, credits, why). Refund each at Polar against that order number, to the
  original payment method, within 3 business days of `since`. The amount listed is from the price paid, tax included:
  Polar refunds the amount before tax and adds the tax itself, so enter the listed
  amount × the order's net amount / its total (the order's "excl. tax" share), never the listed amount itself (it would
  pay the tax twice; the Worker then logs `alarm: refund exceeds unused credits … tax` and does not count it as a
  refund of used credits). The reseller's refund event then marks it paid by itself
  (a `refund:<provider>` row: the line leaves `refunds_owed`): check that it did, and that no `refund below the amount
  owed` line came with it (a part pays it off the list too: below). A deleted account's (`deleted`) is marked paid by
  the event the same way (its kept record: `retained_refund`, below). `select public.mark_refund_paid('<order>');`
  only for a refund paid outside the reseller (a bank or PayPal transfer when the reseller can no longer refund the
  payment). After the event it answers `not_owed`; run before the event lands, it leaves a second refund record (the
  credits are not touched twice).
- **The operator's refunds (our closure of an account, the end of the service, a service that did not work, a closure
  for a breach):** `select public.operator_refund('<order>', 'closure' | 'service_end' | 'service_failure' |
  'closure_breach');` per purchase (the end of the service for everyone: the last query in `schema.sql`; announce it 60
  days ahead), then pay as above. `closure`, `service_end`, `service_failure`: 100 % of the unused credits, any age;
  `closure_breach`: 90 % (100 % within 14 days of the purchase, to the second). `{ok: false, reason: "busy"}`: a project of the
  account holds paid credits; nothing was written: run it again when the project has ended. `service_failure` only when the job
  records show it, else `{ok: false, reason: "not_met"}`: (a) a project of the account failed on our side twice, the
  second time in a later run **started** at least 72 hours after the first (`jobs.held_at`), with no job of the user
  completing any page in between (a run of that project, or any other project's page: `jobs.ok_at`; `jobs.ours_fail2_at`,
  the box rule's projects; a run stopped before any page or failed on the user's file changes nothing), or (b) the
  whole service completed no project for 7 days in a row (`service_outages`: written by the daily refund watch, or by
  hand, RUNBOOK). Both only after the purchase, as the refund text (item 5) says: (a) the second failure at or after
  the purchase's time, (b) an outage day on or after the purchase's UTC day. A deleted account's: (a) from its `usage`
  record `failed on our side twice <day>` (that day on or after the purchase's day), (b) as above. The page rule's
  projects keep no failure count (so (a) never holds for them: (b) does).
- **A chargeback** the reseller reports acts by itself ("Refund rules: blocks" below). **A purchase by fraud, or a
  chargeback no event brought:** `select public.record_chargeback('<order>', 'chargeback' | 'fraud');` (the
  purchase is void: nothing refundable; its unused credits come off a live account). A sandbox test purchase before
  the switch to live payments: `'sandbox'`, the same in every way but the word kept (RUNBOOK §8 step 2).
- **A paid order that added no credits** (log line `alarm: paid order not credited <provider> <event id> <why>`): look
  the event up at the reseller. `unknown_pack`: add the product to `CREDIT_PACKS` and redeliver the event from
  the reseller's dashboard (it was not recorded, so the redelivery credits it). `unknown_ref` / `no_order_id` (bought
  without the app's order reference): refund the order at the
  reseller in full.
- **Refunds made at the reseller** (one the buyer asked Polar for, or one made in their dashboard) take the
  credits back by themselves (`src/pay_refund.js`, no SQL): Polar's `order.refunded` finds the purchase by its order number. Credits refunded = the
  credits bought × the share of the price refunded so far, rounded down. A full refund, or a part that pays at least
  what the refund line pays for the purchase's unused credits (100 % within 14 days, 90 % until 120 days; a purchase
  past 120 days is measured against 90 % of its unused value; one minor unit of rounding allowed), takes all its
  unused credits (a `refund_owed` row, as the account's own refund, amount 0 for a purchase past 120 days: `rpc/
  request_refund` with `p_reseller`; the user's history shows `refund_owed −N`) and writes the `refund` row; free
  credits and other purchases are never touched, no balance goes below 0. A finished project nobody opened yet is settled first (as the account's
  own refund does). The Worker answers 503, leaving the event unrecorded, while a project of the account is still at
  work (`refund waits for a running project`) and, **for the first hour after the event happened** (the event's own
  time: Polar's `timestamp`), while no purchase with the order is in yet (`refund for unknown
  order`: a refund delivered before its purchase). After that hour, or when the event carries no usable time, a refund
  that still finds no purchase is answered 2xx **without being recorded** (`refund not taken back … no_purchase`), so
  the reseller stops delivering it and a redelivery from its dashboard once the purchase is in still takes it (a
  recorded event would come back as a duplicate: the reseller redelivers under the same event id). The reseller
  delivers a 503 again **only within its retries**: Polar 10 attempts with growing gaps of up to 20 minutes (polar.sh/docs/integrate/webhooks/delivery, read 2026-12-10), less than a long run
  takes. So a refund that finds a project at work (or its purchase changing) also leaves a **note** in R2 (`src/refund_notes.js`:
  `refund_wait/<user>/<reseller>/<order>/<key>.json` = `{v, since, id, type, refund}`, only after the signature was proven), and the
  hourly job sends each note the webhook's own way (`takeRefund`: the same functions, the same event id, so whichever comes
  second finds it recorded and nothing counts twice). It is one note per order: a later message with a higher total replaces it, a
  lower one never; the account's deletion takes its notes first. A note goes when its refund is taken or its purchase is gone for
  good; else it stays, with an alarm line from 6 hours on. A replay by hand (Settings → Webhooks → the endpoint → Deliveries →
  Redeliver; events are kept 90 days) is the last way only, for an event that failed without a note. Each refund is written once
  (whatever event or delivery brings it). Polar's event says what was refunded **so far**; a row's own amount (that total
  less the rows recorded before) is worked out in `refund_part`, under the account's lock, so the rows of an order add up
  to its latest total also when two events arrive at the same moment, and an event older than one recorded writes nothing.
  **Polar turns the endpoint off after 10 failed events in a row** (an event fails when all its 10 attempts fail; one
  that succeeds on a retry does not count). Then no event reaches the Worker, `order.paid` included (buyers pay and get
  no credits), the events waiting for delivery are skipped, and every member of the Polar organization gets an e-mail.
  The hour above keeps a refund with no purchase from failing for good once its hour is over, and any delivered event
  between failed ones breaks the row; a Worker that answers 5xx for everything (a bad deploy, a missing secret, Supabase
  down) can still get there. Recovery: fix the cause, then Polar → **Settings → Webhooks** → the endpoint → switch
  **Disabled** to **Enabled** (or `polar webhooks update_webhook_endpoint <id> --enabled=true`), then **redeliver the
  skipped and failed events** from its **Deliveries** list (filter: failed; each event at most once is enough: the
  Worker skips any it has recorded already). Polar also holds an event back briefly while an earlier one is still being
  retried, so a refund in its hour of 503s can delay the endpoint's next events a little.
  The alarm lines are the operator's cases:
  - `refund waits for a running project` (one line per delivery): usually the next delivery takes it, with no further
    line. Also when the project holds credits that came back after the purchase was closed and the refund paid back, and for a part of the price while a dispute is open, when it would close the purchase: what the project gives back
    may make the part too small for that. Nothing to do: the refund's note is taken within an hour of the project's end.
  - `refund still not taken back … hours <n>`: its note is older than 6 hours, longer than any run. `<why>` = what still stands in
    the way (`refund_busy` = a project the ledger holds credits for: open the account's jobs, `select * from public.jobs where
    user_id = …`; a database error = Supabase). The note is tried again every hour until it is taken.
  - `refund note not written`: R2 did not take it. The reseller's repeats may still do; else replay the event once the project has ended.
  - `refund waits for a changing purchase` (503, unrecorded): while this refund was recorded, its purchase was
    refunded, its account deleted, a dispute of it won or a project of the account ended, and then once more. The next delivery or the
    hourly job takes it (no further line).
  - `refund below the amount owed`: the refunds of a purchase in `refunds_owed` pay less than it listed (a part, also one
    refunded while the account's own refund ran, or a mistyped amount), or cannot be compared with it (another currency, no
    amount: look at the order); the line has left `refunds_owed` all the same. Refund the rest at the reseller (no line once the
    refunds add up).
  - `refund exceeds unused credits`: more credits were refunded than were left (used credits refunded too). What was
    left is taken, also what a project gave back since; the rest is the operator's decision with the buyer (nothing to do in the ledger). The refund of
    used credits is counted (`used_refunds`, once per purchase, with the credits and money of its refunds so far);
    the second purchase within 12 months adds `refund of used credits: account
    blocked` ("Refund rules: blocks" below).
  - `refund not taken back … partial`: a part smaller than the refund line's amount for the purchase's unused credits.
    Recorded (a `refund` row without `lot`: no count changes; written under the account's lock while the purchase is
    still open there, `refund_part`: one that meets the account's own refund or its deletion is looked at again and is
    then a refund below the amount owed, or a refund for an unknown order), the credits stay with the account: the ledger cannot
    take a part and leave the purchase open without a schema change. Decide with the buyer: refund the rest at the
    reseller (once the refunds add up to the refund line's amount, the next event takes the unused credits), or leave
    it (the account's own refund, the deletion's and the operator's 100 % later pay the refund line's amount less what
    was refunded already; a part without an amount or in another currency: no amount, `price_unknown`, work it out).
    Parts that reach it together take the credits, also two that arrive at the same moment (the earlier one may still
    have written this line: a `refund_owed` row for the order means the credits were taken; nothing to do).
    `no_share`: how much of the price went back is not known (recorded the same way, the credits stay): the event said no
    usable amount before tax, and the price recorded with the purchase could not stand in for it (none recorded, or
    another currency; else the share is measured against that price, never more than the money justifies; also when the
    event's amount before tax is above that price in the same currency). The line's
    event id leads to the order: Polar → Settings → Webhooks → the endpoint → Deliveries; there look at what was
    refunded, then decide as above. The daily report counts these and `partial` under NEEDS YOU.
    `no_id`: a refund without a usable amount (nothing recorded: look it up at the reseller).
  - `refund for unknown order` (503, one line per delivery, for the first hour after the event): no purchase with that
    order number yet. A refund delivered before its purchase is taken by a later delivery (no further line). An event
    with no order number at all is recorded at once with the same line (200): look it up at the reseller.
  - `refund not taken back … no_purchase` (2xx, not recorded): still no purchase an hour after the refund happened (or
    the event carried no usable time), and no deleted account's record of the order either. Look the order up at the
    reseller: its purchase event failed too → redeliver the purchase, then the refund (it is taken then). Expected,
    with nothing to take, after refunding a `paid order not credited` order.
  - **A deleted account's order** (the purchase is in `retention.records` only): answered from that record at once
    (`retained_refund`, under its row lock, once per refund id; 200, the event recorded). The money: an `owed …` /
    `claimed …` amount is paid by it (`paid <day>`, off `refunds_owed`; less than listed: the rest stays listed and the
    line ends in `refund below the amount owed … deleted`); a `claimable …` one is `paid <day>` when the refund reaches
    what a claim would pay now, else the part comes off a later claim. Credits refunded above those unused at the
    deletion: `refund exceeds unused credits … deleted`, counted as a refund of used credits for the mailbox kept in
    `retired_lots` (Polar: not when the excess is only the tax of a listed amount typed as is); the second within 12
    months adds `refund of used credits: account blocked … deleted` and blocks a living account of that mailbox and any
    new one. `refund of a charged-back or lapsed order … deleted`: recorded only; while its dispute is open, the money
    also goes off what the record would say again if the dispute is won (`void dispute; was …; amount <x>`), so nothing
    is listed as owed that was paid. `refund not taken back … no_share deleted`: the share was unknown (no credits
    counted): look it up.
  - `refund of a charged-back or lapsed order`: recorded, nothing to take back; check at the reseller whether the
    money went back twice. While a dispute is open, a part that would leave the credits on an open purchase is
    `partial` (or `no_share`) here too: the credits the bank holds come back if the dispute is won, and the part comes
    off a later refund, as without the dispute. Any other refund closes the purchase, whatever the bank decides.
  - `refund took more credits than read`: a full refund, and a project ended in the same moment and its credits came back first, so more
    unused credits were taken than the refund was checked against: compare the refunded amount with the `refund_owed`
    row's amount (`select * from public.credits_ledger where lot = '<provider>:<order>';`) and refund the difference.
  Chargebacks: `payment event polar
  dispute.created: operator check` and a line of their own ("Refund rules: blocks" below). A refund undone at the reseller that was a part (its `refund` row without `lot`) still counts as paid back: the
  account's own refund, its deletion's and the operator's 100 % later pay that much less, so add it back when paying.
- **Japan:** the daily log line `paid value … JPY <n> … over 1` means the unused JPY value passed ¥10M (the Payment
  Services Act's filing limit is measured on 31 March and 30 September): file, then set `JP_REFUND_RESTRICTED = "1"`.
- **Refund rules: blocks** (`schema.sql` "disputes", `used_refunds`, `pay_block`; `src/pay_refund.js`):
  - A chargeback (`dispute.created` / `dispute.updated`) takes the purchase's unused credits at once (those a running project
    holds: when it ends, "Credits a project holds …" above) and the account cannot buy while
    it is open (403 `purchase_blocked` `dispute`). Decided for us (`won`): the same credits come back, buying opens. Lost or refunded to end it
    (`lost` / `prevented`): buying opens, the purchase stays void. A dispute whose end never comes: the block ends
    180 days after the chargeback. Line per event: `alarm: chargeback <provider> <event id> <take|back|end> <state>`
    (`taken` · `open` = already taken · `back` · `ended` · `none` = nothing open · `unknown` = no purchase with the
    order, look it up at the reseller; `deleted` after it: a deleted account's, its purchase record is `void dispute;
    was <note>; amount <x>` while a dispute is open and gets its note back when the last one is decided for us).
    Each event is named by its dispute (the dispute's id), so events in any
    order do the right thing once: a reversal delivered before its take leaves a mark (`dispute_early`) and the late
    take then takes nothing and blocks nothing (`late`); a lost / prevented dispute delivered before its take does
    the take with it (the unused credits go, the purchase closes, no block; a deleted account's purchase record is
    voided: no claim, nothing owed), so the late take is `late` and nothing differs from the usual order; a second
    event of one dispute does nothing. A deleted account's events of one order run one at a time (each locks the kept
    purchase record first, as the claim and the refunds do), with one kept record per dispute, so two deliveries at
    the same moment end as they would one after the other (`test/schema_pg_race.sh`). An event that arrives while
    the account's deletion runs waits for it and then acts on the kept record (it checks the purchase again under the
    account's lock, as refund_part does): nothing is written for a deleted account. A refund of a
    charged-back purchase at the reseller writes `refund of a charged-back or lapsed order` (no used count).
  - A refund at the reseller that took more credits than were unused (used credits refunded) is counted per purchase
    (`used_refunds`: account, the mailbox's keyed hash when the free allowance's guard key is set, credits, amount;
    a later refund of the purchase raises the credits and the amount to all its refunds so far, on the first one's day).
    The second within 12 months, by account or by mailbox (a re-sign-up with the same mailbox counts; a refund after
    the account's deletion counts for its mailbox, `retired_lots`), blocks the account for 12 months: no buying (403
    `purchase_blocked` `refunds` `until`), no free credits, and no new job of any kind (403 `refund_block` before
    anything is sent: start, ▶ Continue, edit, redo, a who change, a free ↶ / ↷ move; checked on every write by the
    free guard's gate, `projects.js` `blockedGate`); reading, downloads, the account's refund of its remaining paid credits and its
    deletion stay open. A new account with that mailbox gets the same block (`free_decide`). Rows go 12 months after
    the refund once their block has ended (`purge_retained`). Without the guard key the count is by account only. Only
    credits the refund took beyond those unused count: two deliveries of one refund at the same moment, or a purchase
    that changed while it was read, are looked at again (never a used refund because the other delivery took the
    credits first).
  - The daily job's line `refund watch used <n> <currency> <minor> … used_12m <n> blocked <n> parts <n> disputes <n>
    sent <n> done <n>` (counts only): refunds of used credits in the last 24 h and their money per currency, within 12
    months, accounts blocked now, refund parts not taken back, open disputes, the day's tasks sent and projects done.
    `alarm: refund watch outage: tasks sent and no project done for 7 days` = an outage written into `service_outages`
    (`operator_refund … service_failure` (b) for purchases on or before it): check the GPU job (RUNBOOK).
  - To lift a block by hand (a mistake): `update public.profiles set refund_block_until = null where id = '<user id>';`
    and `update public.used_refunds set block_until = null where user_id = '<user id>';`.
- **Never close an account that holds paid credits for inactivity** (deploy/DESIGN.md "Paid credits").
- **Deleting a user by hand** (dashboard): first `select public.retire_account('<user id>', false, false, false);`
  (`true` as the second value records the refund as owed). Without it the delete is refused while `credits_ledger` /
  `jobs` hold a row (`on delete restrict`), on purpose.

### Settings outside the code
Some caps and switches live in the providers' dashboards, not in this code: spending and budget limits, the mail
sender and its limits, the sign-in service's CAPTCHA (on: the page sends the check's token with every e-mail sign-in
request, `GET /api/signin/check`) and its own logs. The operator's runbook lists them. What the code does about the
sign-in service's audit rows: the account deletion removes any such row of the user (`purge_auth_traces`, after the
Auth delete) and the daily job sweeps rows of users that are gone (`purge_auth_orphans`); a log line `alarm: auth
traces not purged …` or `alarm: auth audit sweep not done` means the functions could not reach the `auth` tables:
delete those rows by hand in the SQL editor.

### What ran on the real services, and what only the first live day shows
**Proved on the sandbox** (the real Cloudflare, R2, Supabase and Modal accounts with the Polar sandbox,
2026-12-10 … 12-12; the final review of 2026-12-12): `wrangler.toml` against a real `wrangler deploy`, presigned PUT /
GET against R2 itself and the bucket CORS rule (the page's uploads ran through it), the Rate Limiting binding, the JWKS
of a real project, Modal proxy auth, the box rule's SQL functions (`hold_credits`, `settle_credits`, `billing_check`)
through `/rest/v1/rpc/`, Polar's signatures on real **sandbox** deliveries, and the account deletion's
Supabase Auth admin delete (`DELETE /auth/v1/admin/users/<id>`) with a new `sb_secret_…` key in `apikey` alone (the
user was gone afterwards). **On the first live day** the live payment, refund and deletion paths are checked once more
(the operator's runbook lists the checks).
**Tested here only:** a few paths neither run could reach (parts of the refund line and of an account's deletion on
the database itself, and events that come long after a purchase) are tested against stand-ins (the JS twin in
`testlib/fakes.mjs` and, for the decisive cases, a plain Postgres 16 with a stand-in for Supabase's roles and `auth`
schema, `test/schema_pg.sh`); the operator watches them on the live service.

## Vendor facts used (source page, date read or the page's own "updated" date)
- R2 presigned URLs: host `<ACCOUNT_ID>.r2.cloudflarestorage.com`, region `auto`, GET / HEAD / PUT / DELETE (no POST
  forms), expiry 1 s … 7 days, a signed Content-Type is enforced (403 SignatureDoesNotMatch otherwise), not on custom
  domains, bucket CORS needed for browsers — developers.cloudflare.com/r2/api/s3/presigned-urls/ (updated 2026-11-12).
- R2 binding: `get` → null when missing, ranged get, `put` with `onlyIf` / `httpMetadata`, `delete` up to 1000 keys,
  `list` limit 1000 with `cursor` / `truncated` — developers.cloudflare.com/r2/api/workers/workers-api-reference/
  (updated 2026-11-04).
- R2 lifecycle: `wrangler r2 bucket lifecycle add <BUCKET> [NAME] [PREFIX] --expire-days <n>` —
  developers.cloudflare.com/workers/wrangler/commands/r2/ (updated 2026-10-01); objects deleted usually within 24 h —
  developers.cloudflare.com/r2/buckets/object-lifecycles/ (updated 2026-10-26).
- R2 CORS formats and `wrangler r2 bucket cors set <BUCKET> --file` — developers.cloudflare.com/r2/buckets/cors/
  (updated 2026-09-23).
- Rate Limiting binding: `[[ratelimits]]` with `name`, `namespace_id` (positive integer as a string), `simple.limit`,
  `simple.period` 10 or 60; `env.X.limit({key})` → `{success}`; per location, approximate; Wrangler ≥ 4.36.0 —
  developers.cloudflare.com/workers/runtime-apis/bindings/rate-limit/ (updated 2026-11-12).
- `[[r2_buckets]]`, `[vars]`, `[secrets] required` (deploy fails while one is missing) —
  developers.cloudflare.com/workers/wrangler/configuration/ (read 2026-11-24).
- Supabase JWT: JWKS at `/auth/v1/.well-known/jwks.json`, `iss` = `https://<project>.supabase.co/auth/v1`, ES256 / RS256,
  JWKS cached at their edge 10 min (do not cache longer) — supabase.com/docs/guides/auth/jwts (read 2026-11-24);
  `aud` = `authenticated`, `sub` = user id, `exp` Unix seconds — supabase.com/docs/guides/auth/jwt-fields (read 2026-11-24).
- Supabase functions: "By default, any role can run a database function" (also `anon`), callable through the REST API
  (`rpc`); prefer `security invoker`; revoke execute from `public` and the role — supabase.com/docs/guides/database/functions
  (read 2026-11-24, no date on the page). Anonymous users take the `authenticated` role and differ only by the
  `is_anonymous` claim — supabase.com/docs/guides/auth/auth-anonymous and …/auth/jwt-fields (read 2026-11-24).
- Supabase Auth audit logs: kept in the `auth.audit_log_entries` table (Postgres, optional) and in Supabase's own log
  storage (dashboard); the database copy is switched by "Write audit logs to the database" under Authentication → Audit
  Logs (Configuration section); the example entry shows `user_id`, `action`, `ip_address`, `user_agent`, `metadata`;
  "`ip_address` is recorded only for some events"; a session's IP is the `ip` column of `auth.sessions`; no keeping
  period and nothing about deleting entries is given — supabase.com/docs/guides/auth/audit-logs (read 2026-11-24, no
  date on the page).
- `wrangler deploy --secrets-file` (JSON or .env; added to the version; omitted secrets are kept) — `wrangler deploy
  --help` of Wrangler 4.167.0 under `deploy/tools/` (run 2026-11-24).
- Modal proxy auth: headers `Modal-Key` / `Modal-Secret`, `requires_proxy_auth=True`, 401 without —
  modal.com/docs/guide/webhook-proxy-auth (read 2026-11-24).
- Polar order amounts (polar.sh/docs/api-reference/orders/get.md, read 2026-11-24): `total_amount` "Amount in cents,
  after discounts and taxes", `currency` (string, example `"usd"`), also `refunded_amount`, `refundable_amount`.
- Polar: headers `webhook-id` / `-timestamp` / `-signature`; secrets from 2026-09-08 00:00 UTC are Standard Webhooks,
  older ones "Polar HMAC" (UTF-8 bytes of the whole secret); 10 s timeout, 10 attempts; 2xx for unknown types —
  polar.sh/docs/integrate/webhooks/delivery; `order.paid` — polar.sh/docs/integrate/webhooks/events; order fields
  (`customer.external_id`, `metadata`, `product_id`, `items[].product_price_id`) — polar.sh/docs/api-reference/orders/get.md
  (all read 2026-11-24, no date on the pages). The signed-content format `id.timestamp.body`, base64, `v1,` comes from
  the Standard Webhooks specification, which Polar's page refers to (that page itself was not read).
- Read 2026-12-10, Polar API version 2026-10 (no date on the pages): base URLs `https://api.polar.sh/v1` /
  `https://sandbox-api.polar.sh/v1`, Organization Access Token as bearer, `page` / `limit` (≤ 100) pagination —
  polar.sh/docs/api-reference/2026-10/introduction; `Polar-Version: YYYY-MM`, three versions kept, a version lives
  about nine months, webhook endpoints pinned by `api_version` — …/2026-10/versioning; `POST /v1/products/` (`name`,
  `prices: [{amount_type: "fixed", price_amount, price_currency: "usd"}]`, no recurring interval = one-time) —
  …/2026-10/products/create-product; `POST /v1/checkout-links/` (`payment_processor: "stripe"`, `products`, `label`,
  `success_url`) → `url` — polar.sh/docs/features/checkout/links; `POST /v1/webhooks/endpoints` (`url`, `format:
  "raw"`, `events`, `api_version`, `name`) → `secret` (`whsec_…`) — …/2026-10/webhooks/create-webhook-endpoint;
  `dispute.created` "Sent when a dispute is opened on a payment" — …/2026-10/dispute_created; `dispute.updated` and
  `PATCH /v1/webhooks/endpoints/{id}` (what is given is changed, `events` whole; scope `webhooks:write`) —
  api.polar.sh/openapi.json, version 2026-10, read 2026-12-24; webhook-id the same on
  every retry — polar.sh/docs/integrate/webhooks/delivery. Read again 2026-12-10,
  the same page: "retried with exponential backoff, up to 20 minutes between attempts, for 10 attempts in total. An event
  fails when all 10 attempts fail"; "Polar disables an endpoint after 10 consecutive failed events. A delivery that
  fails and then succeeds on retry doesn't count" (it stops new events, skips the waiting ones and e-mails every member
  of the organization; turned back on under Settings → Webhooks, or `polar webhooks update_webhook_endpoint <id>
  --enabled=true`); "Redelivery sends the same event again with the same `webhook-id`"; "Polar holds an event briefly
  while earlier events for the same endpoint are still pending"; payloads kept 90 days. The Standard Webhooks
  example (secret `whsec_plJ3…`, id `msg_loFOjxBNrRLzqYUf`, timestamp 1731705121, signature `v1,rAvfW3dJ…`) —
  docs.svix.com/receiving/verifying-payloads/how-manual (updated 2026-11-18), in `test/webhooks.test.mjs`.
- SigV4 presigned GET example (`examplebucket/test.txt`, 2013-05-24, 86400 s, signature `aeeed9bb…f604d404`) — S3 API
  reference "Authenticating Requests: Using Query Parameters"; the page did not render for the fetch tool on 2026-11-24,
  so the example values are as remembered and confirmed only by this code producing exactly that signature.

### Vendor facts the page (`web/cloud.js`) uses (all read 2026-11-24; none of these pages shows a date unless said)
- Supabase keys: the publishable key is safe in a web page and goes in the `apikey` header —
  supabase.com/docs/guides/api/api-keys. Magic link and e-mail code are one mechanism (`{{ .Token }}` in the template
  gives the 6-digit code), one request per 60 s, 1 h expiry, redirects only to the Site URL / allowed URLs —
  …/guides/auth/auth-email-passwordless. REST: `POST /otp {email, create_user}`, `POST /verify`, `POST
  /token?grant_type=refresh_token {refresh_token}`, `POST /logout`, session `{access_token, token_type, expires_in,
  refresh_token, user}`, GET `/verify` and `/callback` redirect with the session in the URL fragment —
  …/reference/self-hosting-auth/introduction and github.com/supabase/auth (README). **Not found in those pages, written
  from supabase-js's known behaviour:** `redirect_to` as a query parameter of `POST /otp`, the body `{type: "email",
  email, token}` of `POST /verify`, `redirect_to` on `GET /authorize`, `expires_at` in the fragment.
- Polar Checkout Links take `?reference_id=` (attached to the checkout's metadata), `customer_email`, `locale`, … but
  no `customer_external_id` — polar.sh/docs/features/checkout/links; checkout metadata is copied to the order —
  polar.sh/docs/api-reference/checkouts/create-session. The metadata key name on a real order is not confirmed.
- The site's `_redirects` (Workers static assets): at the root of the assets folder, `[source] [destination] [code]`,
  200 = proxying (rewrite) for relative paths, `*` / `:splat`; 2,000 static + 100 dynamic rules, 1,000 characters a
  rule — developers.cloudflare.com/workers/static-assets/redirects/ (dateModified 2026-08-25, read 2026-12-10).
