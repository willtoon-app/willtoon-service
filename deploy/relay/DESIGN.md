# The MCP relay (`willtoon-mcp`): the user's own AI agent works through the user's open Willtoon tab

_Specification: `deploy/PRIVACY_DESIGN.md` §7b (way C). Code: `src/` (three modules),
tests: `test/`, a fake tab: `testlib/faketab.mjs`._

## 1. What it is, in one paragraph
Willtoon is a comic translation app. A user can let their own AI agent app (any MCP client) read and edit the lines of
a project. In the signed-in Willtoon tab the user makes a **connection link**; the agent app adds its address,
`https://<relay host>/mcp/<token>` (or `https://<relay host>/mcp` with the token in an `Authorization` header). The
relay is a small Cloudflare Worker plus one Durable Object per user (`TabRoom`). It checks that the link is one the
user's open tab registered, then hands each `tools/list` / `tools/call` to that **open Willtoon tab** over a WebSocket.
The tab holds the key, does the work through the normal API (sealed envelopes, credits as for the page's buttons), shows
it, and answers; the relay passes the answer back. No tab → the call is refused at once (`no_open_tab` for a link a tab
registered in the last 10 minutes, `unknown_link` for any other); nothing waits in a queue. The relay has no key, no storage binding, writes nothing to Durable Object storage, logs no content, and
learns a link's secret only in transit (it hashes it on arrival and keeps nothing of it). Agent apps do not sign in
anywhere: only the tab signs in, with the page's own session.

## 2. Sources read (2026-11-24) and the protocol version
- MCP specification **2026-07-28** (modelcontextprotocol.io/specification/2026-07-28: `basic/transports/streamable-http`,
  `basic/versioning`, `server/discover`, `basic/authorization`, `schema`). This revision has **no `initialize`
  handshake and no sessions**: every request carries `_meta["io.modelcontextprotocol/protocolVersion"]` (+
  `clientCapabilities`, `clientInfo`), mirrored in the headers `MCP-Protocol-Version`, `Mcp-Method`, `Mcp-Name`; no GET
  stream; `server/discover` is mandatory; every result carries `resultType`. MCP's authorization part is optional; the
  relay does not use it: its bearer token is a connection link of its own (§3).
- Agent apps in use today may still speak the **legacy** revisions (2025-11-25, 2025-06-18, 2025-03-26: `initialize`,
  optional `Mcp-Session-Id`). The relay is **dual-era** as `basic/versioning` allows: a request with `_meta` version is
  served statelessly by the 2026-07-28 rules; an `initialize` request gets a legacy answer and the client is then served
  without a session (sessions were optional in those revisions; the relay never mints `Mcp-Session-Id`).
- Cloudflare: "Durable Objects – WebSockets" (updated 2026-11-18), "Durable Objects – Pricing" and "– Limits" (both
  updated 2026-11-13), "Workers – Limits" (updated 2026-11-19), "Build a remote MCP server" (updated 2026-10-27).

## 3. Links: who does what
| Piece | Where | What it does |
|---|---|---|
| **Secret** | the tab | 32 random bytes (`crypto.getRandomValues`), base64url without padding = 43 characters. Shown to the user **once**, when the link is made, with a copy button; never stored, never sent to the relay except inside the agent's requests. |
| **Room** | the relay | lower-case hex of the first 16 bytes of SHA-256(`"willtoon-room.1:" + user id`) = 32 hex. Computed from the user id (the `sub` of the page's sign-in, which only the API Worker checks): by the API Worker's pairing, which names it in the tab's ticket, and by the relay's `pairTab` from the user id the API Worker passes it (§5); sent to the tab in `welcome`. The Durable Object is `idFromName(room)`. The user id is in no address. |
| **Token** | the tab builds it, the agent app presents it | `wtl1.<room>.<secret>` (81 characters). Form 1: the address `https://<relay host>/mcp/<token>` (works in every app that takes "an MCP address"). Form 2: `https://<relay host>/mcp` + `Authorization: Bearer <token>` (keeps the secret out of addresses; recommended where the app has a header field). Both present → they must be the same token. |
| **Link id, hash** | the tab | hash = SHA-256 of the secret's 43 ASCII characters, in hex (64); link id (`lid`) = its first 16 hex. The tab keeps `{lid, hash, label, scope, pictures, created, expires, paused}` in IndexedDB beside the key (never the secret) and sends the relay the hashes only. `scope` = `"*"` or a list of project ids (at most 200; an older link holds one id); `pictures` = `false`, `"agent_pages"` (only the pages the user's agent translates) or `"all"` (an older link's `true` = all; `web/who_core.js` `scopeIds`, `picLevel`). The relay never sees either. |
| **Registration** | tab → relay | the `links` frame (§5): the whole set of this tab's live hashes, after `welcome`, after every change and after a reconnect. The room keeps it in that socket's attachment while the socket is open; when the socket closes, its hashes stay in the room's memory (`left`) for 10 minutes, only to answer `no_open_tab`; any new `links` frame clears that memory. Nothing is written to storage. |
| **Check per request** | the relay | the Worker parses the token (malformed → refused before the body is read), hashes the secret at once and passes only the hash to `TabRoom(room)`; the room compares it in constant time with the hashes of its live tabs (§4). |
| **Permission** | the tab | making the link **is** the consent: the user names it, picks its project (one by default; "all projects" on purpose), the pictures switch (off by default) and its life (1 day / 30 days, default / 1 year). The tab checks all of it on every call. There is no prompt in the middle of a call and no page at the sign-in service. A second consent, also in the tab before anything is sent: when the user starts a project for their own agent (🤖 *My AI agent*) or gives it pages, the tab asks which live link may work on it; **Allow** adds that one project to the link (a link for all projects stays as it is; nothing is ever widened to all) and raises its pictures to `"agent_pages"` (`web/who_cloud.js` `cloudWhoConsent`, `docs/MCP.md` §3a). |
| **Life and removal** | the tab | an expired link is no longer registered. ✕ deletes it and sends `links` without it: the relay refuses that address from the next request on. Sign-out sends an empty `links` before the socket closes, so the relay forgets every address of that browser at once. Links are kept per browser: a link works only while a tab of the browser that made it is open and attached. |
| **Tab pairing** | the API Worker, then the relay | the relay never receives the page's sign-in and checks none (the API takes that sign-in for everything, so a relay that held it could act as the user). The signed-in page asks the API Worker for a one-time ticket (`POST /api/agent/pair`: the page's own sign-in, not a guest, not an agent app's; `deploy/worker/src/agent_pair.js`): `wtp1.<room>.<secret>`, 32 random bytes as 43 base64url characters. The API Worker tells the user's room `{user id, the sign-in's end (exp), SHA-256 of the secret}` through its service binding `RELAY_PAIR` to the relay's `Pairing` entrypoint (`src/worker.js`: a named entrypoint, which no address of the relay leads to; only a Worker of the same Cloudflare account can be bound to it, §11); the tab shows the relay the ticket in the WebSocket sub-protocol list (§5). A ticket attaches one tab, once, within 60 s and before its sign-in ends, in its own room only; no API route takes one. |

**What the operator must set up** (README "Set-up"): deploy the relay, then the API Worker with its `RELAY_PAIR` binding
to the relay's `Pairing` entrypoint (`deploy/worker/wrangler.toml` `[[services]]`); put the relay's address in the page's
`<meta name="willtoon-relay">` and the page's CSP `connect-src` (`wss://<relay host>`). Nothing at the sign-in service.

## 4. Checking a request, and the message flow
0. **Every request is counted first** against its client address (`RATE_ADDR`, 60 a minute: §7, §10; the address is
   `CF-Connecting-IP`, an IPv6 address by its /64), before the secret is hashed, the body read or the room asked; a
   tab's attach (`/tab`) too. From a hosted agent service's network (`HOSTED_AGENT_NETS`, §10) a request whose token is
   well-formed is counted against that network and the token's room instead: only the token's shape is read for it.
   Over it → **429** with the `rate_limited` body of the table below and `id`
   null (nothing was read). Then an `Origin` not on the list → 403.
   **The address**, whatever the method: `/mcp` or `/mcp/<a well-formed token>` (the shape of step 1; the address is
   taken after the URL's dot segments are resolved, so `/mcp/../tab` is `/tab`). Any other address under `/mcp/` →
   **404**, `OPTIONS` included, and it counts as a failed attempt (step 6). A preflight (`OPTIONS`) to `/mcp` or to a
   well-formed token → 204: a browser sends it without the agent's headers, and the room is not asked for one, so a
   preflight says nothing about the link; the POST that follows is checked. GET / DELETE → 405.
1. **Token.** From the address (`/mcp/<token>`) or the header (`Authorization: Bearer <token>`, scheme name in any
   case); both present → they must be equal. No token → **401** `WWW-Authenticate: Bearer`. Malformed → **404** for the
   address form; **401** `WWW-Authenticate: Bearer error="invalid_token"` for the header form and for an address and a
   header that disagree. A sign-in token of any kind (a JWT) is malformed here. Beside a token in the address, an
   `Authorization` header of another scheme is ignored.
2. The Worker computes the secret's hash and sends `{hash, …}` to `TabRoom(idFromName(room))`. The secret goes no
   further than the hashing line.
3. In the room: **no live tab**, and the hash is one a tab registered within the last 10 minutes (kept in memory after
   the tab went; cleared by any new `links` frame) → `no_open_tab`. **Otherwise no live tab holds the hash** →
   `unknown_link`, whether a tab is open or not (so an old or deleted link cannot tell whether a tab is open): HTTP **404** (address form) / **401** with `WWW-Authenticate: Bearer
   error="invalid_token"` (header form), with the JSON-RPC error body of the table below. The **11th and later
   unknown-hash request in a room's minute** → **429** `rate_limited` instead (the user's own links keep working).
4. **Routing:** to the `exec` tab if it registered the hash; else to the oldest tab that did.
5. **Answers the relay gives itself** (`initialize`, `ping`, `server/discover`, notifications → 202, an unknown method →
   `-32601`) only after steps 1–3 passed — except that while **no tab is open**, `initialize`, `server/discover`,
   `ping` and notifications are answered for a link a tab registered within the last 10 minutes (agent apps send these
   when the address is added; they must succeed so the app accepts the address just after the tab closed); every other
   method gets `no_open_tab`, and any other link `unknown_link`. These answers (prompts too) and the `no_open_tab`
   refusals come from the room's **bucket of answers without a tab's work** (§7: 20 at once, then 10 a minute per
   room); over it → HTTP **429** `rate_limited` (with the request's `id`; `null` for a notification). An agent app's
   start-up (4–7 of them) and its pings fit; the tab's calls are not counted in it, nor it in theirs.
6. The optional per-address limit `RATE_IP` counts failed attempts: a malformed token or address (before the body is
   read), an unknown link (after the room said so: that request has already cost a room request, which is why step 0
   comes first) and tab attaches with a malformed or unknown ticket; over it → 429 (`rate_limited_ticket` for a tab).

```
agent app                    relay Worker                    TabRoom (DO, one per room)             tab(s) of the user
  POST /mcp/<token>  ──────▶  address within its budget?
  (or /mcp + Bearer)          token well-formed? → hash
                              body ≤ 256 KiB? headers = body?
                              version ok?
                              stub.fetch /call {hash,…} ────▶ any live tab? a tab holds the hash?
                                                              (constant time) rate ok? not busy?
                                                              (an answer without the tab: bucket ok?)
                                                              pending[id] = {tab, lid, timer} ── {"t":"call",grant:lid,…} ─▶ link live? paused?
                                                                                                                             in its project? does it, shows it
                              ◀──── {ok, result|reason} ───── ◀──────────────────────────────── {"t":"result",…} ── answers
  ◀── JSON-RPC result ───────  (+ resultType for 2026-07-28)
```
Every answer is `Content-Type: application/json` (the relay never opens an SSE stream; the spec lets the server
choose). GET and DELETE on `/mcp` and `/mcp/<well-formed token>` → 405 (any other address under `/mcp/` → 404, step 0).
Batches (JSON arrays) → 400 `-32600`.

**Refusals** come back so that the agent's model reads them and passes them on:
- for `tools/call`: a tool result `{"isError": true, "content": [{"type": "text", "text": <sentence>}]}` (MCP puts
  errors the user can act on in the result, where the model sees them);
- for `tools/list` and every other method: a JSON-RPC error `{"code": -31000, "message": <sentence>, "data":
  {"reason": <word>}}` (−31000 lies outside JSON-RPC's and MCP's reserved range);
- `unknown_link` and every 429 the relay gives before a tab is asked (per address, step 0; unknown hashes, step 3;
  answers without a tab's work, step 5) are HTTP errors for every method (404 / 401 / 429 with the JSON-RPC error body
  above). The room's 50 calls a minute and `busy` are answered as above (status 200). The 51st call gets that answer
  only while fewer than 10 other requests count against the same key in that minute; with 10 or more, `RATE_ADDR`'s
  429 comes first (§7).

| reason | sentence the agent must show the user |
|---|---|
| `no_open_tab` | Open Willtoon in a browser tab so your agent can work; nothing was changed. |
| `unknown_link` | This connection address is not known to your open Willtoon tab. Open Willtoon in the browser where you made it, or make a new address there. Nothing was changed. |
| `tab_left` | Your Willtoon tab closed while this was running; look at the tab's activity list to see what was done before you try again. |
| `timeout` | Your Willtoon tab did not answer in time; look at the tab's activity list to see what was done before you try again. |
| `rate_limited` | Your agent sent too many requests in a short time; wait a minute and try again. Nothing was changed. |
| `busy` | Your Willtoon tab is still working on earlier requests; wait for them to finish and try again. Nothing was changed. |
| `bad_answer` | Your Willtoon tab sent an answer the relay could not pass on; look at the tab to see what was done. |
| `tab_refused` and the tab's own codes | the tab's own sentence (e.g. `paused`, `out_of_scope`, `pictures_off`, `unknown_link`), at most 300 characters |

Other HTTP-level refusals (JSON-RPC error, `id` null where none was readable): 403 an `Origin` that is not on the list,
413 body over 256 KiB, 400 header mismatch (`-32020`), unsupported version (`-32022`, `data.supported`), 404 unknown
method under 2026-07-28 (`-32601`; legacy requests get the same error with status 200), 404 every address other than
`/mcp`, `/mcp/<well-formed token>` and `/tab`, whatever the method (there are no discovery documents).

## 5. The tab side (everything the page must do)
**Pair, then attach.** The page never shows the relay its sign-in. Before each attach it asks the API for a one-time
ticket: `POST /api/agent/pair` with its own sign-in (as every API call) → `{ticket: "wtp1.<room>.<secret>",
expires_in: 60}`; the API Worker has told the user's room the ticket's hash, the user id and the sign-in's end through
its service binding (§3 "Tab pairing"). Then `new WebSocket("wss://<relay host>/tab", ["willtoon-tab.1", "ticket." +
ticket])`. The page's origin must be in `ALLOWED_ORIGINS`. The ticket rides in the sub-protocol list (a browser
WebSocket cannot send an `Authorization` header; the list keeps it out of the address, the history and Referer). The
relay hashes the ticket's secret at once and hands the room only its name and that hash; the room takes the ticket out
(one use) and attaches the tab as the user the API Worker named, until that sign-in's end. The relay answers with
sub-protocol `willtoon-tab.1`. A malformed, unknown, used or late ticket → HTTP 401 `ticket_invalid` before the upgrade
(the browser sees a failed connection: the tab asks for a new ticket at its next try); an offer that holds a sign-in
(`bearer.…`, the attach up to release 109), with or without a ticket beside it → 400 `tab_protocol`, never read. A
guest or an agent app's sign-in gets no ticket (the API's 401 `signin_guest` / `signin_agent`); a sign-in that ends
within 30 s gets 401 (the page refreshes it and asks again); a service without the relay's binding answers 503
`agent_unpaired`, a relay that does not answer 503 `relay_down` (the tab tries again with its back-off, rule 7).

**Frames** are JSON text, one object each, field `t` names the kind. Relay → tab:

| `t` | fields | meaning |
|---|---|---|
| `welcome` | `v: 1`, `role: "exec"｜"watch"`, `room` (32 hex: the user's room, for building tokens), `max_links: 16`, `limits: {call_timeout_ms, max_frame_chars, calls_per_min}` | first frame after attach; answer with `links` |
| `links_ok` | `n` | after each accepted `links` frame: how many hashes this socket now holds |
| `call` | `id` (string), `grant` (the `lid`, 16 hex, of the link the request came with), `client: {name, version}` (self-reported by the agent app, for display only; empty strings for legacy apps, which send their name only in `initialize`), `method: "tools/list"｜"tools/call"`, `params` (as the agent sent them, without `_meta`: `{name, arguments}` or `{cursor}`) | do it, then answer with the same `id`. Goes to the `exec` tab if it holds the link, else to the oldest tab that does. |
| `cancel` | `id` | the relay gave up waiting (timeout): stop if you can; a late answer is dropped |
| `role` | `role` | this tab was promoted (`exec`) or handed the work to another tab (`watch`) |
| `seen` | `method`, `tool` (tool name or null), `grant` (the `lid`), `ok`, `reason` | to every other tab after each call: an activity line without arguments or results |
| `pong` | — | answer to `ping` (sent by Cloudflare without waking the object) |

Tab → relay:

| `t` | fields | meaning |
|---|---|---|
| `links` | `hashes: [<64 lower-case hex>, …]` | the whole set of this tab's live links; replaces the set this socket sent before; at most `max_links`, duplicates count once. Malformed, or more than `max_links` → the socket is closed with 1007. Send it after `welcome` (before `take`), after every change, after every reconnect. |
| `result` | `id`, `result` (an object: the MCP result of the method, e.g. `{tools:[…]}` or `{content:[…], structuredContent?, isError?}`) | passed to the agent unchanged (`resultType: "complete"` added for 2026-07-28 if missing) |
| `error` | `id`, `code` (a short word, `[a-z_]{1,40}`), `message` (the sentence the agent must show the user, ≤ 300 characters) | the tab refuses (`unknown_link`, `paused`, `out_of_scope`, `pictures_off`, `disconnected`, no credits …) |
| `take` | — | a `watch` tab asks to become the executor (the user pressed "work in this tab") |
| `ping` | — | keep-alive, every 30 s |

**Rules the tab keeps** (the relay does not and cannot check them):
1. **Making a link is the consent.** 🤖 box → "Connect an agent" → a name (free text, kept in the tab only), which
   project (one by default; "all projects" must be chosen on purpose), ☐ my agent may see the page pictures (off), life
   (1 day / 30 days / 1 year) → the tab shows the address and the header form **once**, with a copy button and the
   sentence that anyone who has the address can do what this link allows while this tab is open. Scope, pictures
   switch and name can be changed later; the secret cannot be shown again (make a new link).
2. A `call` whose `grant` is not a live link of this tab → `error` `unknown_link`. Paused link or paused tab →
   `paused`. Outside the link's projects → `out_of_scope`. A picture asked while the switch is off → `pictures_off`;
   at the level `"agent_pages"`, a picture of a page that is not one the user's agent translates → `pictures_off`
   (checked per call from what it names, and again where the tab fetches the picture; `docs/MCP.md` §10).
3. ✕ on a link: delete it, send `links` without it, answer `disconnected` to anything of it still in flight.
4. **Storage:** the links table goes into IndexedDB beside the key (not `localStorage`), holding only the fields of §3;
   wiped on sign-out, account switch and "forget the key on this device". The activity list stays in memory.
5. A tool that starts a model run goes through the normal API (envelope sealed in the tab, credits as for the button).
   The agent's translations and letterings go the same way, as sealed edit tasks (one of the day's tasks). An edit that
   is a paid fix is shown to the person with its price in their tab before it runs.
   No call starts, continues or finishes a project or changes who translates a page: the tab's back end has no method
   that would (`docs/MCP.md` §6a).
6. Every call is shown live and listed afterwards ("activity list"), so the `tab_left` / `timeout` sentences point to
   something real.
7. **Reconnect** after a close with backoff 1 s, 2 s, 5 s, 10 s, then every 30 s while the page is open; send `links`
   after the new `welcome`; every try asks the API for a new ticket first (a failed ask takes the same back-off). Close
   codes: `4401` sign-in expired (refresh the session, reconnect with a new ticket), `4429` too many tabs
   or too many frames (do not retry for 60 s), `1009` frame too large, `1003` / `1007` not a JSON text frame or a bad
   `links` frame.
8. **Sign-in refresh** (session refreshed): ask for a new ticket with the new sign-in and open a new socket with it;
   when its `welcome` arrives, send `links`, then, if the old socket was `exec`, `take`; close the old socket with 1000
   once it has no call in flight. The relay closes a tab whose sign-in has ended (its ticket's `exp`; 4401) the next
   time it would use it.

## 6. Rooms, roles, routing, timeouts
- One `TabRoom` per room (= per user): the agent's calls and the user's tabs meet only there, and a hash is looked up
  only among that room's tabs, so another user's tab can never receive the call, even with a valid secret of theirs.
- The first live tab is `exec`; later ones `watch`. When `exec` closes (or its sign-in ended), the oldest `watch` is
  promoted (`role`). `take` swaps. A call goes to `exec` if it holds the link, else to the oldest holder, which may be
  a `watch` tab. Only answers from the tab the call was sent to are accepted.
- A call waits at most `CALL_TIMEOUT_MS` (default 120 000 ms) → `timeout` + `cancel` to the tab. Tab gone mid-call →
  `tab_left` at once. The call may have been done in part: the sentence says to look.
- The agent closing its HTTP request is not passed on as a cancel (§11).

## 7. Limits
| Limit | Value | Where |
|---|---|---|
| requests per client address | 60 per minute (`RATE_ADDR` binding; an IPv6 address by its /64: `deploy/worker/src/netkey.js`): every request to `/mcp`, `/mcp/<token>` and `/tab`, counted before the hash, the body and the room (§4 step 0); the cost budget of §10. From a network of `HOSTED_AGENT_NETS` with a well-formed token: per that network and the token's room (§10) | Worker → HTTP 429 `rate_limited` |
| agent request body | 256 KiB | Worker, before parsing (from `Content-Length`, else counted while it streams: the rest is not read) |
| tab frame | 8 Mi characters (Cloudflare receives up to 32 MiB per message) | `TabRoom` (closes 1009) |
| calls per user | 50 per minute (sliding): below `RATE_ADDR`'s 60, which also counts pings, notifications and the tab's attach, so an agent at this pace gets the room's readable answer first and its user's tab can still attach. That holds while fewer than 10 other requests (the relay's own answers, a tab's attach from the same address) count against the same key in that minute; an agent app's start-up takes 4–7. With 10 or more, call 51 gets `RATE_ADDR`'s HTTP 429 `rate_limited` instead, and a tab's attach from the same address waits out that minute too | `TabRoom` memory → `rate_limited` |
| answers without a tab's work | per room: 20 at once, then 10 per minute (a bucket refilled as time passes; full again after an eviction): the relay's own answers (`initialize`, `ping`, `server/discover`, prompts, notifications, unknown methods) and `no_open_tab` | `TabRoom` memory → HTTP 429 `rate_limited` |
| calls in flight per user | 4 | `TabRoom` → `busy` |
| tab frames | 600 per minute per tab | `TabRoom` (closes 4429) |
| tabs per user | 4 live sockets | `TabRoom` (5th closed 4429) |
| links per tab socket | 16 hashes | `TabRoom` (more → closes 1007) |
| unknown-hash requests | 10 per room per minute (window from the first one): a bound inside one room; what one address may cost is `RATE_ADDR`'s | `TabRoom` memory → HTTP 429 `rate_limited` |
| tab socket life | until its sign-in's `exp` (as the API Worker passed it with the ticket) | `TabRoom` (closed 4401) |
| pairing tickets | one attach each, within 60 s (`LIMITS.ticketMs`) and before the sign-in's end; at most 8 waiting per room (`LIMITS.ticketsMax`; more: the oldest goes) | `TabRoom` memory → HTTP 401 `ticket_invalid` |
| links of a closed tab | remembered 10 minutes (`LIMITS.leftKeepMs`), only for `no_open_tab` | `TabRoom` memory |
| agent session | none (stateless); every request carries the link token | Worker |
| failed attempts | optional `RATE_IP` binding, 120 / 60 s per address (the same key as `RATE_ADDR`, the hosted networks' too): malformed tokens or addresses (before the body is read), unknown links (after the room answered), malformed or unknown tab tickets | Worker → HTTP 429 |

A lettering call of the user's agent may carry up to 500 lines and 200 KB of pages (the GPU job's limit, checked by the
tab before a task is spent: `too_big`); an agent that writes non-ASCII text as `\u` escapes can meet the 256 KiB body
limit first (413, `-32600`): fewer pages per call.

## 8. What the relay sees, holds, logs, and what Cloudflare keeps
- **In transit, in memory:** the token of each request (the Worker hashes its secret at once; the secret is not put in
  any field, not logged, not passed to the object), a tab's pairing ticket (the same: hashed at once, only its hash and
  room passed to the object), the agent's tool calls and the tab's answers. **Never the page's sign-in:** the relay
  receives none and checks none (a page of release 109 or older still offers one until it is reloaded: refused unread,
  §5); of a tab's pairing it receives only the user id, the sign-in's end and the ticket's
  hash (from the API Worker, through the binding) and the ticket itself (from the tab), and none of them is a sign-in
  any API route takes (`deploy/worker/test/agent_pair.test.mjs` replays every one of them against the API: 401). The arguments go
  straight into `ws.send` and the result straight into the agent's response; neither is stored in a field. For a
  project the user's agent translates, these can be the project's whole text (source lines, translations, proper nouns,
  style note), the agent's translations and letterings on their way to the tab, and crops of the agent's own pages: the
  same path, the same handling, nothing new kept. The relay's code did not change for it: it forwards no new method
  and reads no tool's name or arguments.
- **Held while a call is in flight** (`TabRoom` memory, ≤ `CALL_TIMEOUT_MS`): the call id, the tab's id, the method,
  the tool's name, the link id and a timer.
- **Held for a pairing** (`TabRoom` memory, `tickets`): the ticket's hash → `{u, exp, until}` (user id, the sign-in's
  end, 60 s from the pairing), at most 8 per room; taken out by the attach that uses it, dropped when late; gone with
  the object when it is evicted (the tab then asks for a new ticket).
- **Held while a tab is attached** (its socket attachment, kept by Cloudflare across hibernation until the socket
  closes): `{tid, role, exp, at, u, links}` (`u` = user id, for the close log line; `links` = the hashes that tab
  registered, at most 16, well under 2 KB in all). **Kept after the tab closes:** only its `links` hashes, moved from
  the closing socket into the room's memory (`left`, hash → expiry) for 10 minutes, to answer `no_open_tab`; any new
  `links` frame clears them; expired ones are deleted at the next request (until then they are unusable). Rate
  counters: times and counts only. All of it goes with the object when it is evicted (then a link of a closed tab gets
  `unknown_link`).
- **Storage:** none. No KV / R2 / D1 binding; the Durable Object class is SQLite-backed (the only kind on the Free plan)
  but the code never calls `ctx.storage`, so nothing is written.
- **Logs** (`console.log`, one line per request): `mcp <method> <status> <room> in=<chars> out=<chars>` (method from a
  fixed list, else `other`: a method name is the agent's free text; the room is `-` for a malformed token) /
  `tab GET <status> <room> …` (the relay's front learns no user id: the ticket names the room) / `tab close <code|peer>
  <user id>` (the room's, from the API Worker's pairing). Never a request path under `/mcp/` (a line names
  the route word `mcp` only), an `Authorization` header, a token, a secret, a hash, a tool's name or arguments, a
  result or a sentence from the tab. A fault writes `fault <route> <error type>` only.
- **Cloudflare:** `wrangler.toml` as the API Worker: observability on, **invocation logs off** (they would keep the
  request URL and headers, so the address of an agent using the address form), traces off; console lines are kept
  7 days by Workers Logs (on every plan).
- **Honest limits.**
  1. The address form puts the secret where the agent app keeps its settings, and in a URL that Cloudflare's edge
     handles: Cloudflare ends TLS, so it sees the address **and** the headers of every request in transit; the address
     is also what edge request records and analytics commonly keep, which the header form avoids. The secret is the
     whole permission: whoever has the address can do what the link allows while the user's tab is open.
  2. The relay is trusted to pass on only what an agent sent. A relay that turned hostile could send the tab calls
     inside what the user's links allow (the link's projects, its picture level, pause and the visible activity list
     bound it): read those projects' text and queue letterings the user can undo, using up the day's tasks (a paid fix is still shown to the person with its price in their tab before it
     runs); it could not start a project, open the key or reach another user's tab. It could not call the API as the
     user either: it never receives the page's sign-in, and what it receives of a pairing opens no route (§8). The local
     bridge (`mcp/`) avoids the relay.
  3. A link no live tab holds gets the same `unknown_link` whether a tab is open or not, so an address the user deleted
     tells nothing. Only a link a tab registered within the last 10 minutes gets `no_open_tab` while no tab is open;
     its holder may use it anyway once a tab is back, so that answer tells them nothing new (a link deleted meanwhile in a
     browser whose tab did not attach here again keeps that answer for at most those 10 minutes). Whether the two refusals
     take measurably different times is not measured.

## 9. The page's part (`web/`)
1. **Tab executor** (`web/agent.js`): the socket of §5, the links table (IndexedDB), the tool set of `docs/MCP.md`
   mapped to the page's own functions (on the hosted service: reading and editing inside a project only, the tools
   whose `routes` contain `"hosted"`), the checks of §5 rule 2, the activity list.
2. **Connect / pause / remove box** (🤖): "Connect an agent" (§5 rule 1), the address and header form shown once, the
   list of links with name, project, pictures switch, life, ⏸ / ▶ / ✕, the live activity, "work in this tab"
   (`take`) for a `watch` tab.
3. CSP `connect-src` + `<meta name="willtoon-relay" content="https://<relay host>">`.

## 10. Costs (Cloudflare pages above, read 2026-11-24)
- Workers Free: 100 000 requests / day, 10 ms CPU per invocation (a SHA-256 of 43 characters is well under that; the
  relay checks no sign-in). Paid: $5 / month minimum. A tab's pairing costs the relay one more Durable Object request
  (the room's `/pair`, through the API Worker's binding call).
- Durable Objects on Free: SQLite-backed only, 100 000 requests / day, 13 000 GB-s / day; Paid: 1 M requests and
  400 000 GB-s per month included, then $0.15 per M requests and $12.50 per M GB-s. A WebSocket connect = 1 request;
  incoming WebSocket messages count 20 : 1; outgoing messages and protocol pings are free; with the Hibernation API an
  idle object holding open sockets is not billed for duration. An agent call is billed as one DO request plus the
  duration while it waits for the tab (128 MB × seconds); a request the relay answers itself costs one DO request (the
  link check); a malformed token costs the Worker request only.
- Example: 1 000 agent calls a day, each waiting 2 s: 1 000 Worker requests, ~1 050 DO requests, ~256 GB-s — far
  inside the Free daily allowance.
- **What a request costs, in order** (§4): every request is one Worker request, counted by Cloudflare before any code
  runs. The relay first counts it against its address (`RATE_ADDR`); over it, the answer is a 429 with no hash, no body
  read and no room asked. Within it, a malformed token or address costs the Worker request only; a well-formed one
  costs one DO request whatever the room answers: also an unknown link (it may start an empty room object; nothing is
  stored) and every refusal the room decides (unknown hashes over 10 a minute, answers without a tab's work over the
  bucket, calls over 50 a minute, `busy`); a tab's attach is one DO request.
- **The budget:** one address at `RATE_ADDR`'s 60 a minute all day makes at most 86 400 requests: under the Free
  plan's 100 000 Worker and 100 000 DO requests a day. (Before, the per-address count came after the room was asked and
  only for failures: one address at its 120 a minute did all the work and passed 100 000 in about 14 hours; a valid
  link's own answers were not counted anywhere.) The room's limits bound what one user's room answers and what
  reaches the tab; they cannot lower the DO requests, since the room is asked to decide them.
- **What the code cannot hold** (said plainly): (1) the Worker request itself is counted before the relay runs, so a
  flood answered 429 at once still counts against the day's 100 000; (2) many addresses together, each with its own
  60 a minute, can still use up a day's requests; (3) Cloudflare's rate limits count per location and approximately
  (its Rate Limiting page says so). Against those: Workers Paid (no daily stop: what passes the allowance is billed) or
  a rule at Cloudflare's edge in front of the relay (a zone's rule: the relay on a domain of its own, not `workers.dev`).
- **Hosted agent services** (§11, shared addresses) call for all of their users from a few shared addresses. From the networks
  in `HOSTED_AGENT_NETS` (default: Anthropic's connector ranges, 160.79.104.0/21 and 153.61.216.0/21) a request with a
  well-formed token is counted, in `RATE_ADDR` and `RATE_IP` alike, against that network and the token's room: each
  user there has the 60 a minute an address has, and one user's stale connector, retrying a deleted link, uses up only
  that room's failures. Everything else keeps the address key: a malformed token or address, a request without a
  token, a tab's attach. The key needs only the token's shape: no hash, no body, no room. What this costs:
  - The budget of one address no longer bounds those networks: made-up links in ever new rooms each get a room's
    budget there, and each POST with one is a DO request (an unknown link). They come only as requests the service
    makes for the sender's own account (with Anthropic: tool calls that account pays for), so they cost the sender
    and are limited by the service; how fast one account can go is not published.
  - Someone who knows a user's room (anyone who once held one of that user's links) can spend that user's budget
    there, with made-up secrets, through the service. Before, any of the service's users could spend everyone's. The
    room is fixed for the account's life (`roomOf(user id)`), so deleting links does not take this away. Accepted:
    it needs a leaked link and a stream the sender keeps paying for, and it touches only that user's calls from that
    range (their agent apps elsewhere keep their address key). If it is ever needed: a per-user salt in the room that
    the user can renew (a database change).
  - The relay's re-test reproduced the two costs above;
    both are accepted as written here.
  - The range list is a `[vars]` value. It is kept up to date from the service's own page; a range it misses keeps the
    address key (all of that service's users share one budget again: safe, only tighter).
  - `CF-Connecting-IP` is set by Cloudflare's edge, so a caller cannot claim to be in a range. Two things keep it so:
    - **No Worker on the relay's zone may forward requests to it.** In same-zone Worker subrequests the value is taken
      from `x-real-ip`, which that Worker can set (developers.cloudflare.com/fundamentals/reference/http-headers/,
      "CF-Connecting-IP in Worker subrequests"). None does: the API Worker only names the relay's address
      (`RELAY_URL`). A Worker on another zone arrives as `2a06:98c0:3600::103` (IPv6, so the address key).
    - **The zone's Pseudo IPv4 stays Off** (Cloudflare's default; deploy/RUNBOOK.md §7a). "Overwrite Headers" puts a
      class-E IPv4 address, hashed from the client's IPv6 address, into `CF-Connecting-IP`
      (developers.cloudflare.com/network/pseudo-ipv4/). Each IPv6 address would then be a key of its own, and the /64
      grouping of every per-address count (the relay's, the API Worker's, the free guard's) would be gone.

## 11. Points the documentation left open (said plainly)
The relay is built from the platform's documentation and tested on a stand-in runtime. Some behaviours are not
documented on the pages read: how real agent apps take a 401 or a long address path, whether a closed request reaches
the Durable Object as a cancel (the relay relies on its own timeout), and runtime details of WebSockets and
hibernation that only a real deploy shows. The operator checks those on the deployment.

**Who can pair a tab: the Cloudflare account.** Any Worker deployed in the account that runs the relay could be bound to
`Pairing` (or to the `TabRoom` namespace by `script_name`) and announce a ticket for any user id, which attaches it as
that user's tab. It would still get no call: the room passes a call only to a tab that registered the link's hash (§6),
and those hashes are known only to the user's browser and the relay's memory. That is no more than deploying the relay
itself allows, so whoever may deploy Workers in this account is trusted as the relay's operator is.

**Shared addresses:** a hosted agent service calls for many users from a few addresses. Claude's custom
connectors do: they connect "from Anthropic's cloud infrastructure, rather than from your local device", on every
Claude client, Claude Desktop included (support.claude.com, "Get started with custom connectors using remote
MCP"), from 160.79.104.0/21 or 153.61.216.0/21 over IPv4, and "All Anthropic customers share these outbound
addresses" (platform.claude.com/docs/en/api/ip-addresses). The agent box's line for Claude Desktop and other apps
sends users there. So those ranges are the default of `HOSTED_AGENT_NETS`, keyed per room (§10). Not checked:
how many addresses of the ranges are in use at once, and other hosted chat apps with connectors (most likely the
same; add their published ranges). Many users behind one carrier or office address still share that address's
60 a minute.
