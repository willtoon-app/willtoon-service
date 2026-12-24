// SPDX-License-Identifier: AGPL-3.0-only
// SigV4 presigning against the published S3 example, and the R2 shapes the Worker builds; the header form (SES) against
// AWS's Signature Version 4 test suite.
import "../testlib/webcrypto.mjs";
import { test } from "node:test";
import assert from "node:assert/strict";
import { presign, signRequest, uriEncode } from "../src/sigv4.js";

// AWS Signature Version 4 test suite (aws-sig-v4-test-suite), requests "get-vanilla" and "post-vanilla": the suite's
// example keys (not real ones), 2015-08-30T12:36:00Z, us-east-1, service "service", no body.
const SUITE = {
  host: "example.amazonaws.com", path: "/", region: "us-east-1", service: "service", accessKeyId: "AKIDEXAMPLE",
  secretAccessKey: "wJalrXUtnFEMI/K7MDENG+bPxRfiCYEXAMPLEKEY", date: new Date("2015-08-30T12:36:00Z"), body: "",
};
for (const [method, sig] of [["GET", "5fa00fa31553b73ebf1942676e86291e8372ff2a2260956d9b8aae1d763fbf31"],
  ["POST", "5da7c1a2acd57cee7505fc6676e4e544621c30862966e37dddb68e92efbe5d6b"]]) {
  test(`header form: the test suite's ${method.toLowerCase()}-vanilla signature`, async () => {
    const h = await signRequest({ ...SUITE, method });
    assert.equal(h["X-Amz-Date"], "20150830T123600Z");
    assert.equal(h.Authorization, "AWS4-HMAC-SHA256 Credential=AKIDEXAMPLE/20150830/us-east-1/service/aws4_request, " +
      `SignedHeaders=host;x-amz-date, Signature=${sig}`);
  });
}

test("header form: the body and a signed header are part of the signature; the given headers are sent", async () => {
  const base = { ...SUITE, method: "POST", headers: { "Content-Type": "application/json" } };
  const a = await signRequest({ ...base, body: '{"a":1}' });
  const b = await signRequest({ ...base, body: '{"a":2}' });
  const c = await signRequest({ ...base, body: '{"a":1}', headers: { "Content-Type": "text/plain" } });
  assert.match(a.Authorization, /SignedHeaders=content-type;host;x-amz-date,/);
  assert.equal(a["Content-Type"], "application/json");
  assert.equal(a.Host, undefined, "Host is left to fetch");
  const sig = (h) => /Signature=([0-9a-f]{64})$/.exec(h.Authorization)[1];
  assert.notEqual(sig(a), sig(b));
  assert.notEqual(sig(a), sig(c));
});

// S3 API reference, "Authenticating Requests: Using Query Parameters (AWS Signature Version 4)", example
// "GET examplebucket/test.txt": the documented example keys (not real ones), 2013-05-24, 86400 s, us-east-1.
test("presigned GET = the S3 API reference example signature", async () => {
  const url = await presign({
    method: "GET", host: "examplebucket.s3.amazonaws.com", path: "/test.txt",
    region: "us-east-1", service: "s3",
    accessKeyId: "AKIAIOSFODNN7EXAMPLE", secretAccessKey: "wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY",
    date: new Date("2013-05-24T00:00:00Z"), expires: 86400,
  });
  assert.equal(url,
    "https://examplebucket.s3.amazonaws.com/test.txt?X-Amz-Algorithm=AWS4-HMAC-SHA256" +
    "&X-Amz-Credential=AKIAIOSFODNN7EXAMPLE%2F20130524%2Fus-east-1%2Fs3%2Faws4_request" +
    "&X-Amz-Date=20130524T000000Z&X-Amz-Expires=86400&X-Amz-SignedHeaders=host" +
    "&X-Amz-Signature=aeeed9bbccd4d02ee5c0109b86d86835f995330da4c265957d157751f604d404");
});

test("a signed Content-Type is part of the signature", async () => {
  const base = {
    method: "PUT", host: "acct.r2.cloudflarestorage.com", path: "/bucket/in/u1/j1/001.png", region: "auto",
    service: "s3", accessKeyId: "AK", secretAccessKey: "SK", date: new Date("2026-11-24T00:00:00Z"), expires: 900,
  };
  const a = await presign({ ...base, headers: { "Content-Type": "image/png" } });
  const b = await presign({ ...base, headers: { "Content-Type": "image/jpeg" } });
  assert.match(a, /X-Amz-SignedHeaders=content-type%3Bhost/);
  assert.notEqual(new URL(a).searchParams.get("X-Amz-Signature"), new URL(b).searchParams.get("X-Amz-Signature"));
  assert.equal(new URL(a).searchParams.get("X-Amz-Expires"), "900");
});

test("keys are encoded once, slashes kept", () => {
  assert.equal(uriEncode("/b/in/u/j/페이지 1.png", true), "/b/in/u/j/%ED%8E%98%EC%9D%B4%EC%A7%80%201.png");
  assert.equal(uriEncode("a/b+c"), "a%2Fb%2Bc");
});
