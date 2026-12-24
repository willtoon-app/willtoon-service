// SPDX-License-Identifier: AGPL-3.0-only
// Tests only: the API Worker's service binding RELAY_PAIR (deploy/worker/wrangler.toml [[services]], the relay's Pairing
// entrypoint, src/worker.js) across two processes. The page suites run the API Worker in the local stand
// (deploy/devstand/stand.mjs, a child process) and the relay in the test's own process; Cloudflare's binding is a call
// inside its network, here it is a POST on 127.0.0.1:
//   - the relay's side: pairRoute(getEnv) answers POST /__pair on the test's relay server with index.js pairTab, as the
//     Pairing entrypoint does ({user, exp, hash} -> {room}; anything refused -> 400);
//   - the stand's side: POST /devstand/relay?pair=http://127.0.0.1:<port>/__pair makes the stand's RELAY_PAIR post there.
// Every pairing the relay was told is kept in `seen` (what the relay received, for the replay checks). Never part of a
// deployed Worker.
import { pairTab } from "../src/index.js";

export function pairRoute(getEnv, seen = []) {
  return (req, res) => {
    if (req.method !== "POST" || req.url !== "/__pair") { res.writeHead(404); res.end(); return; }
    let body = "";
    req.on("data", (d) => { body += d; if (body.length > 4096) req.destroy(); });
    req.on("end", async () => {
      try {
        const p = JSON.parse(body);
        seen.push(p);
        const out = await pairTab(getEnv(), p);
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify(out));
      } catch (e) {
        res.writeHead(400);
        res.end();
      }
    });
  };
}
