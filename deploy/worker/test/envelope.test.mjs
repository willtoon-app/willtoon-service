// SPDX-License-Identifier: AGPL-3.0-only
// The fake pipeline's envelope opening (testlib/pipeline.mjs, CRYPTO_FORMAT §9.3) against the shared test vectors: both
// the envelope made by deploy/crypt.py (py) and the one made by web/crypto.js (js) open to their fields and to the project
// key that opens the section's sealed JSON; every refusal of §9.3 has its code. Also the Worker's own label check.
import "../testlib/webcrypto.mjs";
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { WT, importPipelineKey, openEnvelope, makePipelineKey, b64d, b64e } from "../testlib/pipeline.mjs";
import { checkEnvelope } from "../src/blobs.js";
import { makeWorld, newProject, sealFor, USER } from "../testlib/world.mjs";

const V = JSON.parse(fs.readFileSync(new URL("../../../tests/vectors/crypto_v1.json", import.meta.url), "utf8")).sections;

for (const name of ["py", "js"]) {
  test(`vector ${name}: the envelope opens to its fields and its project key; refusals by code`, async () => {
    const s = V[name];
    const key = await importPipelineKey(s.keys.pipeline_pem, s.keys.pipeline);
    const env = s.task.envelope;
    const o = { keys: [key], user: s.keys.user, job: s.keys.job, action: s.task.action, nowS: s.task.t };
    const r = await openEnvelope(env, o);
    assert.deepEqual(r.fields, s.task.fields);
    // the project key from the envelope opens the section's sealed JSON (bound to the same job)
    const plain = await WT.decryptBytes(r.ck, b64d(s.json.cipher), { job: s.keys.job, name: s.json.name });
    assert.equal(new TextDecoder().decode(plain), s.json.plain);
    const code = async (env2, o2) => {
      try { await openEnvelope(env2, { ...o, ...o2 }); return "opened"; } catch (e) { return e.code; }
    };
    assert.equal(await code(env, { keys: [await makePipelineKey()] }), "unknown_key");
    assert.equal(await code(env, { user: "someone-else" }), "wrong_context");
    assert.equal(await code(env, { job: "j-other" }), "wrong_context");
    assert.equal(await code(env, { action: "start" }), "wrong_context");
    assert.equal(await code(env, { nowS: s.task.t + 601 }), "expired");
    assert.equal(await code(env, { nowS: s.task.t - 61 }), "future");
    assert.equal(await code(env, { nowS: s.task.t + 600 }), "opened");
    const ct = b64d(env.ct);
    ct[3] ^= 1;
    assert.equal(await code({ ...env, ct: b64e(ct) }, {}), "auth");
    assert.equal(await code({ ...env, t: env.t + 1 }, { nowS: env.t + 1 }), "auth");   // the time is bound in the AD
    assert.equal(await code({ ...env, epk: env.epk.slice(0, -2) }, {}), "bad_format");
    assert.equal(await code({ ...env, v: 2 }, {}), "bad_format");
  });
}

test("the Worker's label check: what the route and the clock say, sizes; it never opens anything", async () => {
  const s = V.js;
  const env = s.task.envelope;
  const o = { user: s.keys.user, job: s.keys.job, action: s.task.action, kids: [s.keys.pipeline.kid], nowS: s.task.t };
  assert.equal(checkEnvelope(env, o).env.ct, env.ct);
  const codeOf = (e, x = {}) => { try { checkEnvelope(e, { ...o, ...x }); return "ok"; } catch (er) { return er.code; } };
  assert.equal(codeOf(env, { kids: ["0000000000000000"] }), "envelope_key");
  assert.equal(codeOf(env, { user: "x" }), "envelope_mismatch");
  assert.equal(codeOf(env, { action: "redo" }), "envelope_mismatch");
  assert.equal(codeOf(env, { nowS: env.t + 601 }), "envelope_expired");
  assert.equal(codeOf(env, { nowS: env.t - 61 }), "envelope_future");
  assert.equal(codeOf({ ...env, extra: 1 }), "bad_envelope");
  assert.equal(codeOf({ ...env, ct: "a".repeat(1500000) }), "envelope_too_large");
  assert.equal(codeOf({ ...env, epk: env.epk + "A" }), "bad_envelope");
  assert.equal(codeOf(null), "bad_envelope");
});

// The multi-page edit's fields (edits, what, names, who) travel only sealed: the envelope the page makes has the same
// clear labels as every other task, none of its text (in any of the ways the ciphertext could be read), and the
// Worker's check passes it on as it is; the same fields as clear labels are refused. The pipeline's side opens them.
test("a multi-page edit's envelope: edits / names only inside the sealed bytes; the Worker's check never opens it", async () => {
  const MK = { line: "MARKER-ENV-LINE-77a1", was: "MARKER-ENV-WAS-2b8e", name: "MARKER-ENV-NAME-4c0d", reading: "MARKER-ENV-READ-9e5f" };
  const w = await makeWorld();
  const ch = await newProject(w);
  const fields = { what: "replace", who: "agent", edits: [{ page: "001", units: [{ id: 1, tr: MK.line, was: MK.was }] }],
    names: { set: { [MK.name]: MK.reading }, done: [MK.name] } };
  const env = await sealFor(w, ch, "edit", fields);
  assert.deepEqual(Object.keys(env).sort(), ["action", "ct", "epk", "job", "kid", "nonce", "t", "user", "v"]);
  const ct = b64d(env.ct);
  for (const text of [JSON.stringify(env), new TextDecoder().decode(ct), Buffer.from(ct).toString("latin1")])
    for (const m of [...Object.values(MK), "edits", "names", "replace", "agent"]) assert.ok(!text.includes(m), m);
  const o = { user: USER, job: ch.id, action: "edit", kids: [w.pipeKey.kid], nowS: env.t };
  assert.deepEqual(checkEnvelope(env, o).env, env);
  const codeOf = (e) => { try { checkEnvelope(e, o); return "ok"; } catch (er) { return er.code; } };
  assert.equal(codeOf({ ...env, edits: fields.edits }), "bad_envelope");
  assert.equal(codeOf({ ...env, names: fields.names }), "bad_envelope");
  assert.equal(codeOf({ ...env, what: "replace" }), "bad_envelope");
  // the pipeline (the stand-in, as deploy/pipeline.py) opens exactly these fields
  const r = await openEnvelope(env, { keys: [w.pipeKey], user: USER, job: ch.id, action: "edit", nowS: env.t });
  assert.deepEqual(r.fields, fields);
});
