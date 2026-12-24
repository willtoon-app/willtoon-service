# willtoon-mcp: the MCP relay

Lets a user's own AI agent app work in Willtoon with nothing to install. In the open, signed-in Willtoon tab the user
makes a **connection address** (🤖 box → "Connect an agent"); the agent app adds that address. Every tool call is passed
to the user's **open Willtoon tab**, which holds the key, does the work and answers. No tab, no work: the call is refused
with a sentence the agent shows the user. The relay keeps nothing, logs no content, and never sees a link's secret
beyond hashing it on arrival. In memory only, it holds the SHA-256 hashes of the links an open tab registered, and for
10 minutes after a tab goes the hashes that tab held (so a link the user made gets "open your Willtoon tab", while any
other link gets the same refusal whether a tab is open or not); nothing is written to storage. Design, the tab's
protocol, limits and open points: [DESIGN.md](DESIGN.md).

| File | What |
|---|---|
| `src/worker.js` | the entry (`wrangler.toml` `main`): the handler of `src/index.js`, `TabRoom`, and `Pairing`, the entrypoint reached only through a service binding (the API Worker's `RELAY_PAIR`; a binding needs the same Cloudflare account, DESIGN.md §11) (a tab's one-time ticket, DESIGN.md §5) |
| `src/index.js` | the Worker: `POST /mcp/<token>` and `POST /mcp` with `Authorization: Bearer <token>` (MCP, Streamable HTTP), `GET /tab` (WebSocket, with a pairing ticket), `pairTab` |
| `src/mcp.js` | MCP messages: checks (2026-07-28 headers, legacy `initialize`), local answers, refusal sentences |
| `src/room.js` | `TabRoom`, one Durable Object per user: tabs, the hashes of their one-time tickets (a minute at most), their registered link hashes (and, for 10 minutes, those of tabs that went), roles, calls in flight, limits |
| `testlib/faketab.mjs` | a fake tab that makes links like the page (tests, and by hand against `wrangler dev`) |
| `testlib/world.mjs` | the whole relay in memory for tests: `makeWorld()`, `w.ticket(user)` (made by the API Worker's own `agent_pair.js`), `w.tab(user)`, `w.linkedTab()`, `w.agent(token, method, …)` |
| `testlib/pairhttp.mjs` | the page suites' stand-in for the `RELAY_PAIR` binding between the local stand and a relay in another process |
| `test/*.test.mjs` | Node's test runner: `node --test "test/*.test.mjs"` (no dependencies) |

The relay never sees the page's sign-in and checks none: the API Worker checks it (`POST /api/agent/pair`) and gives
the tab a one-time ticket, whose hash it tells the user's room through the service binding. Agent apps do not sign in
anywhere: the link is the permission. Every answer but an upgrade carries `X-Content-Type-Options: nosniff`,
`Referrer-Policy: no-referrer`, `Strict-Transport-Security: max-age=31536000` and `Cache-Control: no-store`.

## Set-up (operator; nothing here holds a secret)
1. **Relay:** fill `wrangler.toml` `[vars]` (`ALLOWED_ORIGINS` = the page's address), then `npx wrangler deploy` from
   this folder. The first deploy creates the Durable Object class (migration `v1`). Keep `invocation_logs = false`: those
   logs would keep the agent's address, which holds its secret.
2. **API Worker** (after the relay): its `wrangler.toml` binds `RELAY_PAIR` to this Worker's `Pairing` entrypoint
   (`[[services]]`, `service` = this Worker's name); without it the page's tab gets no ticket (503 `agent_unpaired`).
3. **Page:** `<meta name="willtoon-relay" content="https://YOUR-RELAY-HOST">`, and the CSP `connect-src` gets
   `wss://YOUR-RELAY-HOST`.

That is all: no setting at the sign-in service, no client registration, no consent page.

## Check after deploy
- `curl -i -X POST https://YOUR-RELAY-HOST/mcp` → 401 with `WWW-Authenticate: Bearer`.
- `curl -i -X POST https://YOUR-RELAY-HOST/mcp/nonsense` → 404 (also with `-X OPTIONS`: only `/mcp` and a well-formed
  token answer a preflight).
- `GET /tab` as a WebSocket with `Sec-WebSocket-Protocol: willtoon-tab.1, bearer.a.b.c` → 400 (no sign-in is taken);
  with `ticket.wtp1.<32 zeros>.<43 × A>` → 401 (deploy/RUNBOOK.md RL3 has the curl lines).
- Fake tab: `WILLTOON_TAB_TOKEN=<a page access token> node testlib/faketab.mjs wss://YOUR-RELAY-HOST/tab
  https://YOUR-API-HOST` (the token goes to the API only, which answers a ticket) → "attached as exec" and one
  connection address (printed once); add it in an agent app and list the tools. Stop the program: the address stops
  working.
- Workers Logs: only lines `mcp <method> <status> <room> in=… out=…` / `tab GET <status> <room> …` / `tab close …`;
  never a path under `/mcp/`.

## Costs
Workers Free and Durable Objects (SQLite-backed) on Free cover a small start: DESIGN.md §10 has the figures and
their sources.
