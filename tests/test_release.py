# SPDX-License-Identifier: AGPL-3.0-only
"""deploy/make_release.py, deploy/tools/pin_pipeline_key.py, deploy/verify_site.py and deploy/verify_stored.py against a
made-up site folder and tiny local servers (127.0.0.1 only): release list, the pinned GPU job key (refused when empty,
written by the pin tool), integrity attributes, idempotence, --check, the headers file with the deployed origins written
into release.json and compared exactly on every HTML page, /api/info's key against the pinned ones, a site that serves the
repo's bytes (exit 0) and one that does not (exit 1), a git tag, and every listed stored object sealed or clear by shape.
The page at / (site.html, index.html with its scripts and style sheets joined): runs of tags, strict and non-strict
scripts apart, files kept apart and why, the joined bytes, the same scripts in the same order (node), --check and stale
joined files, the parts that go together (web/_redirects, web/.assetsignore), and verify_site making them again (a
changed or made-up joined file: exit 1; against a tag).
The Korean terms page's seller box: the repo's served files hold no seller blank or filled seller span; make_release
refuses either in any release and a box naming another API than --api in a deployment release; verify_site's step 8
against a made-up Worker route (200 / 503 / headers / CORS / no Origin / robots.txt) and its grep of the served files for
the answered values (raw, HTML- and JSON-escaped, decomposed, the phone's digits), never printing a value.
Made-up files and made-up keys only. No GPU, no outside network.
Usage: <python> tests/test_release.py"""
import base64
import contextlib
import hashlib
import io
import json
import os
import re
import shutil
import subprocess
import sys
import threading
import unicodedata
import urllib.parse
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..")))
from deploy import crypt, make_release, verify_site, verify_stored  # noqa: E402
from deploy.tools import pin_pipeline_key  # noqa: E402
from tests.fake_llm import Check, tmp_root  # noqa: E402

check = Check()
HERE = os.path.dirname(os.path.abspath(__file__))
VECTORS = os.path.join(HERE, "vectors", "crypto_v1.json")
API, SIGNIN, STORAGE = "https://api.example.test", "https://signin.example.test", "https://acct.storage.example.test"
RELAY = "wss://relay.example.test"
STYLE = "body{margin:0}"
PEM, PUB = crypt.make_pipeline_keys()          # made-up pairs for this run only
PEM2, PUB2 = crypt.make_pipeline_keys()
KEYS = json.dumps({"v": 1, "keys": [PUB]}, indent=1) + "\n"


def put(path, data):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "wb") as f:
        f.write(data.encode("utf-8") if isinstance(data, str) else data)


def get(path):
    with open(path, "rb") as f:
        return f.read()


def run(fn, argv):
    """-> (exit code, printed text) of a script's main(argv)."""
    out = io.StringIO()
    with contextlib.redirect_stdout(out), contextlib.redirect_stderr(out):
        code = fn(argv)
    return code, out.getvalue()


def make_site(web):
    put(os.path.join(web, "index.html"), f'<!doctype html>\n<html><head>\n<meta name="transapp-api" content="{API}">\n'
        '<!-- <script src="/static/none.js"></script> -->\n'
        '<link rel="stylesheet" href="/static/s.css">\n</head><body>\n<p>Made-up test page</p>\n'
        '<script src="/static/a.js"></script>\n<script src="b.js" defer></script>\n</body></html>\n')
    put(os.path.join(web, "a.js"), "console.log('a');\n")
    put(os.path.join(web, "b.js"), "console.log('b');\n")
    put(os.path.join(web, "s.css"), "p{color:red}\n")
    put(os.path.join(web, "legal", "p.html"), f'<!doctype html>\n<!-- the <style> block below is allowed by its hash -->\n'
        f'<html><head><style>{STYLE}</style>\n'
        '<link href="../s.css" rel="stylesheet"/></head><body>Made-up legal page</body></html>\n')
    put(os.path.join(web, "pic.png"), b"\x89PNG\r\n\x1a\n made-up picture bytes")
    put(os.path.join(web, "_redirects"), "# test\n/static/* /:splat 200\n")
    put(os.path.join(web, "pipeline_keys.json"), KEYS)


def sha384_b64(b):
    return "sha384-" + base64.b64encode(hashlib.sha384(b).digest()).decode()


# ---------------------------------------------------------------- make_release
def test_make_release(root):
    web = os.path.join(root, "web")
    make_site(web)
    args = ["--web", web, "--commit", "c0ffee", "--made", "2026-11-24T00:00:00Z"]
    keys_file = os.path.join(web, "pipeline_keys.json")
    # the pinned GPU job key: no release from an empty, missing or wrong list
    for data, why, want in (('{"v": 1, "keys": []}\n', "an empty key list", "pins no key"),
                            (None, "no key file", "is missing"),
                            (json.dumps({"v": 1, "keys": [{"kid": PUB2["kid"], "pub": PUB["pub"]}]}), "a kid that is not its pub's hash",
                             "kid does not match pub"),
                            (json.dumps({"v": 1, "keys": [{"kid": PUB["kid"], "pub": PUB["pub"][:-4] + "AAAA"}]}),
                             "a pub that is not a P-256 point", "not the base64url of an uncompressed P-256 point"),
                            (json.dumps({"v": 1, "keys": [PUB, PUB]}), "a key twice", "listed twice"),
                            (json.dumps({"v": 1, "keys": [{**PUB, "d": "x"}]}), "a private part", "public half only")):
        if data is None:
            os.remove(keys_file)
        else:
            put(keys_file, data)
        code, out = run(make_release.main, args)
        check(code == 2 and want in out and not os.path.exists(os.path.join(web, "release.json")),
              f"refused, nothing written: {why} ({code}: {out.strip()[:120]})")
    put(keys_file, KEYS)
    # a tag whose attributes run together (no space): refused, never kept half-checked with an old hash in it
    idx_ok = get(os.path.join(web, "index.html"))
    put(os.path.join(web, "index.html"), idx_ok.decode().replace('<script src="/static/a.js">',
        '<script src="/static/a.js" integrity="sha384-old" crossorigin="anonymous"integrity="sha384-older">'))
    code, out = run(make_release.main, args)
    check(code == 2 and "cannot be read" in out and not os.path.exists(os.path.join(web, "release.json")),
          f"refused, nothing written: a tag with two attributes run together ({code}: {out.strip()[:120]})")
    put(os.path.join(web, "index.html"), idx_ok)
    code, out = run(make_release.main, args + ["--check"])
    check(code == 1 and "stale: release.json" in out, "--check before the first run: stale (exit 1)")
    code, out = run(make_release.main, args)
    check(code == 0, f"first run exits 0 ({code})")
    idx = get(os.path.join(web, "index.html")).decode()
    check(f'href="/static/s.css" integrity="{sha384_b64(get(os.path.join(web, "s.css")))}" crossorigin="anonymous">' in idx,
          "style sheet tag gets sha384 integrity + crossorigin (/static/ resolved through _redirects)")
    check(f'src="/static/a.js" integrity="{sha384_b64(get(os.path.join(web, "a.js")))}" crossorigin="anonymous">' in idx,
          "script tag gets integrity")
    check(f'src="b.js" defer integrity="{sha384_b64(get(os.path.join(web, "b.js")))}"' in idx, "relative script keeps its other attributes")
    check('<!-- <script src="/static/none.js"></script> -->' in idx, "a tag inside a comment is left alone")
    p = get(os.path.join(web, "legal", "p.html")).decode()
    check(f'<link href="../s.css" rel="stylesheet" integrity="{sha384_b64(get(os.path.join(web, "s.css")))}" crossorigin="anonymous"/>'
          in p, "self-closing link with a ../ path")
    rel = json.loads(get(os.path.join(web, "release.json")))
    check(rel["v"] == 1 and rel["commit"] == "c0ffee" and rel["made"] == "2026-11-24T00:00:00Z", "release.json head")
    check(sorted(rel["files"]) == ["a.js", "b.js", "index.html", "legal/p.html", "pic.png", "pipeline_keys.json", "s.css"],
          f"release.json lists every served file and the pinned keys, not _headers / _redirects / itself ({sorted(rel['files'])})")
    check(rel["files"]["pipeline_keys.json"] == hashlib.sha256(KEYS.encode()).hexdigest(), "the pinned key list is hashed like any file")
    check("origins" not in rel, "no origins in the repo form")
    check(rel["files"]["index.html"] == hashlib.sha256(get(os.path.join(web, "index.html"))).hexdigest(),
          "release.json hashes the HTML after the integrity rewrite")
    check("gpu_image" not in rel, "no gpu_image without --image-digest")
    hdr = get(os.path.join(web, "_headers")).decode()
    want_hash = "'sha256-" + base64.b64encode(hashlib.sha256(STYLE.encode()).digest()).decode() + "'"
    check(f"style-src 'self' {want_hash};" in hdr, "CSP allows the inline <style> block by its hash only (a comment naming <style> is no block)")
    check("connect-src 'self' {{API_ORIGIN}} {{SIGNIN_ORIGIN}} {{STORAGE_ORIGIN}} {{RELAY_ORIGIN}};" in hdr,
          "placeholders kept without hosts (the relay's too)")
    check("/static/pipeline_keys.json\n  Cache-Control: no-cache" in hdr, "the pinned key list is never served from a cache")
    # a sample's pictures: kept an hour (the page asks for each with "?v=" + its hash: web/showcase.js scPicUrl), at both
    # addresses (as asked: /static/…, and as the files lie); nothing else of the samples, and no other file
    rules = verify_site.header_rules(hdr)
    cc = lambda p: dict((k.lower(), v) for k, v in verify_site.headers_for(rules, p)).get("cache-control")   # noqa: E731
    pics = ["/static/showcase/s3/src/001.webp", "/static/showcase/s3/out/ko/012.webp", "/showcase/s7/src/001.webp",
            "/showcase/s7/out/zh-hans/001.webp"]
    other = ["/static/showcase/index.json", "/static/showcase/s3/meta.json", "/static/showcase/s3/lines/ko.json",
             "/static/showcase/s3/thumb.webp", "/showcase/s3/thumb.webp", "/", "/static/app.js", "/static/showcase/s3/src/x/001.webp",
             "/static/showcase/s3/out/001.webp", "/showcase/s3/src/", "/static/showcase/src/001.webp"]
    check(all(cc(p) == "public, max-age=3600" for p in pics) and all(cc(p) is None for p in other),
          f"a sample's pictures kept an hour (one Cache-Control, not joined), nothing else ({[cc(p) for p in pics + other]})")
    # the site answers by path and ignores "?v=": a load that meets a publish half rolled out can get an old file (or a 404)
    # under a new address, so no rule may let a browser keep a copy without ever asking again
    forever = [(p, v) for p, pairs in rules for k, v in pairs
               if v is not None and k.lower() == "cache-control" and ("immutable" in v.lower() or
                                                                     int((re.search(r"max-age=(\d+)", v) or [0, "0"])[1]) > 3600)]
    check(not forever, f"no rule says immutable or keeps a file longer than an hour ({forever})")
    check(verify_site.rule_matches("/a/*", "/a/b/c") and not verify_site.rule_matches("/a/*", "/b")
          and verify_site.rule_matches("/x/:d/y", "/x/1/y") and not verify_site.rule_matches("/x/:d/y", "/x/1/2/y")
          and not verify_site.rule_matches("/x/:d/y", "/x//y") and verify_site.rule_matches("/release.json", "/release.json")
          and not verify_site.rule_matches("/release.json", "/release.jsonx") and not verify_site.rule_matches("/a.b", "/axb")
          and verify_site.rule_matches("/*", "/"), "_headers patterns: exact, one splat, :placeholders (one path part)")
    check("note: _headers keeps the placeholders" in out, "the run says the placeholders must be filled")
    snap = {f: get(os.path.join(dp, f)) for dp, _, fs in os.walk(web) for f in fs}
    code, out = run(make_release.main, args)
    snap2 = {f: get(os.path.join(dp, f)) for dp, _, fs in os.walk(web) for f in fs}
    check(code == 0 and snap == snap2 and "wrote" not in out, "a second run changes nothing (idempotent)")
    code, out = run(make_release.main, args + ["--check"])
    check(code == 0 and "is up to date" in out, "--check right after: exit 0")
    # a second run without --made (a re-run of the publish step): only the time would differ, so release.json stays
    # byte for byte the one a tag may already hold (else the site's release.json would stop matching the tag's)
    no_made = [x for i, x in enumerate(args) if x != "--made" and (i == 0 or args[i - 1] != "--made")]
    code, out = run(make_release.main, no_made)
    snap3 = {f: get(os.path.join(dp, f)) for dp, _, fs in os.walk(web) for f in fs}
    check(code == 0 and snap3 == snap and "wrote" not in out
          and json.loads(get(os.path.join(web, "release.json")))["made"] == "2026-11-24T00:00:00Z",
          f"a second run without --made keeps release.json and its \"made\" time: nothing written ({code})\n{out}")
    kept_a = get(os.path.join(web, "a.js"))
    put(os.path.join(web, "a.js"), kept_a + b"\n// made-up change\n")
    code, out = run(make_release.main, no_made)
    rel2 = json.loads(get(os.path.join(web, "release.json")))
    check(code == 0 and "wrote release.json" in out and rel2["made"] != "2026-11-24T00:00:00Z"
          and rel2["files"]["a.js"] == hashlib.sha256(get(os.path.join(web, "a.js"))).hexdigest(),
          f"a run without --made after a real change: a new release.json, a new \"made\" time ({rel2['made']})")
    put(os.path.join(web, "a.js"), kept_a)
    code, out = run(make_release.main, args)
    snap4 = {f: get(os.path.join(dp, f)) for dp, _, fs in os.walk(web) for f in fs}
    check(code == 0 and snap4 == snap, "the change taken back, --made given again: the first release's files again")
    hosts = ["--api", API, "--signin", SIGNIN, "--storage", STORAGE, "--relay", RELAY]
    code, out = run(make_release.main, args + hosts + ["--check"])
    check(code == 1 and "stale: _headers" in out, "--check with hosts the file does not carry: stale")
    for part, why in ((["--api", API, "--signin", SIGNIN, "--no-relay"], "--storage missing"),
                      (["--api", API, "--signin", SIGNIN, "--storage", STORAGE], "neither --relay nor --no-relay"),
                      (hosts + ["--no-relay"], "--relay and --no-relay"),
                      (["--api", API, "--signin", SIGNIN, "--storage", STORAGE, "--relay", "https://relay.example.test"],
                       "a relay that is not wss"),
                      (["--api", API, "--signin", SIGNIN, "--storage", STORAGE, "--relay", RELAY + "/tab"], "a relay with a path")):
        code, out = run(make_release.main, args + part)
        check(code == 2, f"a release with hosts refused: {why} ({code})")
    code, out = run(make_release.main, args + hosts[:6] + ["--no-relay"])
    hdr = get(os.path.join(web, "_headers")).decode()
    rel = json.loads(get(os.path.join(web, "release.json")))
    check(f"connect-src 'self' {API} {SIGNIN} {STORAGE}; media-src" in hdr and "{{" not in hdr.split("/*", 1)[1],
          "--no-relay: connect-src without the relay, no placeholder left")
    check(rel.get("origins") == {"api": API, "signin": SIGNIN, "storage": STORAGE, "relay": ""},
          "--no-relay: release.json names the origins, relay empty")
    digest = "sha256:" + "ab" * 32
    code, out = run(make_release.main, args + hosts + ["--image-digest", digest])
    hdr = get(os.path.join(web, "_headers")).decode()
    check(f"connect-src 'self' {API} {SIGNIN} {STORAGE} {RELAY};" in hdr and f"font-src 'self' {API};" in hdr,
          "hosts written into connect-src (the relay too) and font-src")
    fonts_from = re.search(r"font-src ([^;]*);", hdr)
    check(fonts_from is not None and fonts_from.group(1).split() == ["'self'", API],
          f"font-src = the site and the API only, never the storage host (the Worker streams the fonts): {fonts_from and fonts_from.group(1)}")
    check(json.loads(get(os.path.join(web, "release.json"))).get("origins") ==
          {"api": API, "signin": SIGNIN, "storage": STORAGE, "relay": RELAY}, "release.json names the four deployed origins")
    check("script-src 'self';" in hdr and "frame-ancestors 'none'" in hdr and "Referrer-Policy: no-referrer" in hdr
          and "X-Content-Type-Options: nosniff" in hdr and "Permissions-Policy: " in hdr and "img-src 'self' blob: data:;" in hdr
          and "\n  Strict-Transport-Security: max-age=31536000\n" in hdr and "includeSubDomains" not in hdr and "preload" not in hdr,
          "the strict parts of the policy are there (HTTPS only for a year, this host only, no preload)")
    check("{{API_ORIGIN}}" in hdr.split("/*")[0] and "{{API_ORIGIN}}" not in hdr.split("/*", 1)[1],
          "placeholders filled on header lines, not in the comment")
    rel = json.loads(get(os.path.join(web, "release.json")))
    check(rel.get("gpu_image", {}).get("digest") == digest and "Nobody outside can verify" in rel["gpu_image"]["note"],
          "gpu_image digest + the plain sentence")
    code, out = run(make_release.main, args + ["--image-digest", "im-AbC123xyz", "--check"])
    check(code == 1 and "stale: release.json" in out, "Modal's image id form im-… is accepted (and makes the list stale)")
    for bad, why in ((["--api", "http://api.example.test"], "http origin"), (["--api", "https://a.test/path"], "origin with a path"),
                     (["--image-digest", "sha256:XYZ"], "bad digest"), (["--image-digest", "im-a;b"], "bad image id")):
        code, out = run(make_release.main, args + bad)
        check(code == 2, f"refused: {why}")
    put(os.path.join(web, "a.js"), "console.log('changed');\n")
    code, out = run(make_release.main, args + hosts + ["--image-digest", digest, "--check"])
    check(code == 1 and "stale: index.html" in out and "stale: release.json" in out, "--check after a script changed: stale")
    run(make_release.main, args + hosts + ["--image-digest", digest])
    put(os.path.join(web, "x.html"), '<script src="https://cdn.example.test/x.js"></script>')
    code, out = run(make_release.main, args)
    check(code == 2 and "not a file of this site" in out, "an outside script is refused")
    # blanks the operator fills in by hand: a deployment release refuses them, a plain one names them
    os.remove(os.path.join(web, "x.html"))
    os.makedirs(os.path.join(web, "legal"), exist_ok=True)
    put(os.path.join(web, "legal", "privacy.html"), "<!doctype html><p>kept for {{MAIL_RETENTION}} ❓. Write to {{PRIVACY_EMAIL}}.</p>")
    put(os.path.join(web, "robots.txt"), "Sitemap: {{SITE}}/sitemap.xml\n# code: {{repo address}}\n")
    put(os.path.join(web, "seo_placeholders.txt"), "{{SITE}} = the site's address\n")
    before = {f: get(os.path.join(dp, f)) for dp, _, fs in os.walk(web) for f in fs}
    code, out = run(make_release.main, args + hosts)
    check(code == 2 and "legal/privacy.html: {{MAIL_RETENTION}} {{PRIVACY_EMAIL}}, 1 check mark(s)" in out
          and "robots.txt: {{SITE}} {{repo address}}" in out and "seo_placeholders.txt:" not in out
          and before == {f: get(os.path.join(dp, f)) for dp, _, fs in os.walk(web) for f in fs},
          f"a deployment release with blank placeholders or a legal check mark is refused, nothing written ({code})")
    code, out = run(make_release.main, args)
    check(code == 0 and "2 page(s) still hold blanks" in out and "legal/privacy.html: {{MAIL_RETENTION}}" in out,
          "a release without hosts is made and names the blanks")
    code, out = run(make_release.main, args + hosts + ["--allow-blanks"])
    check(code == 0 and "still hold blanks" in out, "--allow-blanks (tests, rehearsals): made, with the note")
    put(os.path.join(web, "legal", "privacy.html"), "<!doctype html><p>kept for 30 days. Write to privacy@example.test.</p>")
    put(os.path.join(web, "robots.txt"), "Sitemap: https://example.test/sitemap.xml\n")
    code, out = run(make_release.main, args + hosts + ["--image-digest", digest])
    check(code == 0 and "still hold blanks" not in out, "with every blank filled the deployment release is made")
    for rel_path in (("legal", "privacy.html"), ("robots.txt",), ("seo_placeholders.txt",)):   # back to the site as it was
        os.remove(os.path.join(web, *rel_path))
    # editorial notes in a served page: Draft: or check HTML comments are refused in any release (also --allow-blanks)
    for note, label in (("<!-- Draft: to be checked by the operator before launch. The notes are in docs/LEGAL_NOTES.md. -->", "Draft:"),
                        ("<!-- check -->", "check"), ("<!-- check: reviewer needed -->", "check")):
        put(os.path.join(web, "legal", "privacy.html"),
            f"<!doctype html>\n<!-- the icon: a kept build note -->\n<p>Made-up legal page.</p>\n{note}\n")
        before = {f: get(os.path.join(dp, f)) for dp, _, fs in os.walk(web) for f in fs}
        for extra, mode in (([], "plain"), (hosts, "deployed"), (hosts + ["--allow-blanks"], "--allow-blanks")):
            code, out = run(make_release.main, args + extra)
            check(code == 2 and f"legal/privacy.html: {label}" in out
                  and "still hold a Draft: or check note" in out
                  and before == {f: get(os.path.join(dp, f)) for dp, _, fs in os.walk(web) for f in fs},
                  f"a served page with a {label} note is refused ({mode}), nothing written ({code}: {out.strip()[:140]})")
        os.remove(os.path.join(web, "legal", "privacy.html"))
    # a sample still holding its placeholder pictures never goes out (tools/showcase_pack.py --placeholder)
    os.makedirs(os.path.join(web, "showcase", "s9"), exist_ok=True)
    meta = os.path.join(web, "showcase", "s9", "meta.json")
    for made, why in (({"placeholder": True}, "placeholder true"), ({}, "no placeholder field"), (None, "no made")):
        put(meta, json.dumps({"v": 1, "id": "s9", **({"made": made} if made is not None else {})}))
        code, out = run(make_release.main, args + hosts + ["--image-digest", digest])
        check(code == 2 and "placeholder pictures" in out and "showcase/s9/meta.json" in out,
              f"a deployment release with a placeholder sample is refused ({why})")
    put(meta, "{not json")
    code, out = run(make_release.main, args + hosts + ["--image-digest", digest])
    check(code == 2 and "showcase/s9/meta.json" in out, "an unreadable sample meta.json counts as a placeholder: refused")
    put(meta, json.dumps({"v": 1, "id": "s9", "made": {"placeholder": True}}))
    code, out = run(make_release.main, args)
    check(code == 0 and "1 sample(s) still hold placeholder pictures" in out, "a release without hosts is made and names the sample")
    code, out = run(make_release.main, args + hosts + ["--image-digest", digest, "--allow-blanks"])
    check(code == 0 and "placeholder pictures" in out, "--allow-blanks (tests, rehearsals): made, with the note")
    put(meta, json.dumps({"v": 1, "id": "s9", "made": {"placeholder": False}}))
    code, out = run(make_release.main, args + hosts + ["--image-digest", digest])
    check(code == 0 and "placeholder" not in out, "with the real pictures the deployment release is made")
    os.remove(meta)
    os.rmdir(os.path.join(web, "showcase", "s9"))
    os.rmdir(os.path.join(web, "showcase"))
    run(make_release.main, args + hosts + ["--image-digest", digest])
    put(os.path.join(web, "x.html"), '<script src="https://cdn.example.test/x.js"></script>')
    os.remove(os.path.join(web, "x.html"))
    put(os.path.join(web, "y.html"), '<script src="/static/missing.js"></script>')
    code, out = run(make_release.main, args)
    check(code == 2 and "names no file" in out, "a script that is not there is refused")
    os.remove(os.path.join(web, "y.html"))
    put(keys_file, '{"v": 1, "keys": []}\n')
    code, out = run(make_release.main, args + hosts + ["--allow-empty-keys"])
    check(code == 0 and "pins no key (--allow-empty-keys): not a release to deploy" in out,
          "--allow-empty-keys (for tests only): made, with a note")
    put(keys_file, KEYS)
    run(make_release.main, args + hosts + ["--image-digest", digest])
    return web


# ---------------------------------------------------------------- make_release --opening-soon (the landing pages' line)
SOON_BLOCK = '<!--soon <p class="soon-line">Made-up soon</p> /soon-->'


def test_opening_soon(root):
    web = os.path.join(root, "soon", "web")
    make_site(web)
    landing = lambda lang, block=SOON_BLOCK: (   # noqa: E731
        f'<!doctype html>\n<html lang="{lang}"><head><link rel="stylesheet" href="/s.css"></head><body>\n'
        f'<header>{block}\n<a href="/?lang={lang}">Open</a></header>\n<p>Made-up landing page</p>\n</body></html>\n')
    put(os.path.join(web, "en", "index.html"), landing("en"))
    put(os.path.join(web, "ko", "index.html"), landing("ko", ""))
    put(os.path.join(web, "legal", "soon.html"), "<!doctype html>\n<p>made-up</p>\n" + SOON_BLOCK + "\n")
    args = ["--web", web, "--commit", "c0ffee", "--made", "2026-11-24T00:00:00Z"]
    hosts = ["--api", API, "--signin", SIGNIN, "--storage", STORAGE, "--relay", RELAY]
    en = os.path.join(web, "en", "index.html")
    rel = lambda: json.loads(get(os.path.join(web, "release.json")))   # noqa: E731
    code, out = run(make_release.main, args)
    off = get(en).decode()
    check(code == 0 and SOON_BLOCK in off and "opening soon" not in out.lower() and "opening_soon" not in rel(),
          f"without the flag: the block stays a comment, release.json says nothing of it ({code})\n{out}")
    code, out = run(make_release.main, args + ["--opening-soon"])
    on = get(en).decode()
    check(code == 0 and '<!--soon--><p class="soon-line">Made-up soon</p><!--/soon-->' in on and "<!--soon " not in on
          and 'integrity="sha384-' in on, f"--opening-soon: the line shown, the integrity pins as always ({code})\n{out}")
    check(rel().get("opening_soon") is True and rel()["files"]["en/index.html"] == hashlib.sha256(on.encode()).hexdigest(),
          "release.json: \"opening_soon\": true, and the hash of the page as written")
    check('<!--soon--><p class="soon-line">Made-up soon</p><!--/soon-->' in get(os.path.join(web, "legal", "soon.html")).decode(),
          "a block on any page is shown, not only on a landing page")
    check("opening soon: ON" in out and "1 landing page(s) have no \"opening soon\" block" in out
          and "ko/index.html: no \"opening soon\" block" in out, "a landing page without a block: named in a note")
    code, out = run(make_release.main, args + ["--opening-soon"])
    check(code == 0 and get(en).decode() == on and "wrote en/index.html" not in out, "a second run with the flag changes nothing")
    code, out = run(make_release.main, args + ["--check"])
    check(code == 1 and "stale: en/index.html" in out and "stale: release.json" in out,
          f"--check without the flag on a release made with it: stale ({code})")
    code, out = run(make_release.main, args + ["--opening-soon", "--check"])
    check(code == 0 and "is up to date" in out, f"--check with the same flag: up to date ({code})\n{out}")
    # a deployment release with the flag needs a block on every landing page (--allow-blanks: a note only)
    code, out = run(make_release.main, args + hosts + ["--opening-soon"])
    check(code == 2 and "ko/index.html: no \"opening soon\" block" in out, f"a deployment release, a landing page without a block: refused ({code})")
    code, out = run(make_release.main, args + hosts + ["--opening-soon", "--allow-blanks"])
    check(code == 0 and "ko/index.html: no \"opening soon\" block" in out, f"... with --allow-blanks (a rehearsal): made, with the note ({code})")
    put(os.path.join(web, "ko", "index.html"), landing("ko"))
    code, out = run(make_release.main, args + hosts + ["--opening-soon"])
    check(code == 0 and "no \"opening soon\" block" not in out and "<!--soon-->" in get(os.path.join(web, "ko", "index.html")).decode(),
          f"every landing page with its block: the deployment release is made ({code})\n{out}")
    on = get(en).decode()
    check('<style>/* /s.css */\np{color:red}\n</style>' in on and 'rel="stylesheet"' not in on,
          "a deployment release: a landing page holds its style sheet's text, no tag that could be lost on the way")
    put(os.path.join(web, "s.css"), "p{color:green}\n")
    code, out = run(make_release.main, args + hosts + ["--opening-soon"])
    check(code == 0 and '<style>/* /s.css */\np{color:green}\n</style>' in get(en).decode(), f"released again after its style sheet changed: the new one is in the page ({code})")
    put(os.path.join(web, "s.css"), "p{color:red}\n")
    # launch day: the same release without the flag takes every line out again, to the repo's form
    code, out = run(make_release.main, args + hosts)
    back = get(en).decode()
    check(code == 0 and SOON_BLOCK in back and "<!--soon-->" not in back and "opening_soon" not in rel()
          and back.replace(SOON_BLOCK, "") == on.replace('<!--soon--><p class="soon-line">Made-up soon</p><!--/soon-->', ""),
          f"without the flag again: every line a comment, release.json without it, the rest of the page unchanged ({code})")
    check(SOON_BLOCK in get(os.path.join(web, "legal", "soon.html")).decode(), "... on every page")
    # a block a comment cannot hold: refused, with or without the flag
    put(os.path.join(web, "en", "index.html"), landing("en", '<!--soon <span>a -- b</span> /soon-->'))
    for extra in ([], ["--opening-soon"]):
        code, out = run(make_release.main, args + extra)
        check(code == 2 and "en/index.html: an \"opening soon\" block holds \"--\"" in out, f"a block with \"--\" inside: refused {extra} ({code})")


# ---------------------------------------------------------------- make_release --packs-later (open, no pack on sale yet)
SALE, LATER = 'Made-up packs from "$1" (100)', "Made-up packs are not on sale"
PAIR_OFF = f"<!--sale-->{SALE}<!--/sale--><!--later {LATER} /later-->"
PAIR_ON = f"<!--sale {SALE} /sale--><!--later-->{LATER}<!--/later-->"
NOTE_OFF = "<!--later <p>Made-up note</p> /later-->"


def test_packs_later(root):
    web = os.path.join(root, "later", "web")
    make_site(web)
    in_json = lambda s: json.dumps(s, ensure_ascii=False)[1:-1]   # noqa: E731
    landing = lambda lang, pair=PAIR_OFF: (   # noqa: E731
        f'<!doctype html>\n<html lang="{lang}"><head><link rel="stylesheet" href="/s.css">\n'
        f'<script type="application/ld+json">\n{{"text": "The price. {in_json(SALE)} The end."}}\n</script></head><body>\n'
        f'{SOON_BLOCK}\n<p>The price. {pair} The end.</p>\n</body></html>\n')
    en, ko, price = (os.path.join(web, *p) for p in (("en", "index.html"), ("ko", "index.html"), ("legal", "price.html")))
    llms = os.path.join(web, "llms.txt")
    put(en, landing("en"))
    put(ko, landing("ko", SALE))
    put(price, f"<!doctype html>\n{SOON_BLOCK}\n{NOTE_OFF}\n<p>The packs</p>\n")
    put(llms, f"# Made-up\n\n- The price. {SALE} The end.\n")
    args = ["--web", web, "--commit", "c0ffee", "--made", "2026-11-24T00:00:00Z"]
    hosts = ["--api", API, "--signin", SIGNIN, "--storage", STORAGE, "--relay", RELAY]
    rel = lambda: json.loads(get(os.path.join(web, "release.json")))   # noqa: E731
    said = lambda p: json.loads(get(p).decode().split('ld+json">')[1].split("</script>")[0])["text"]   # noqa: E731
    code, out = run(make_release.main, args)
    off = {p: get(p) for p in (en, price, llms)}
    check(code == 0 and PAIR_OFF.encode() in off[en] and said(en) == f"The price. {SALE} The end." and NOTE_OFF.encode() in off[price]
          and SALE.encode() in off[llms] and "packs later" not in out.lower() and "packs_later" not in rel(),
          f"without the flag: the packs' sentence shown, the other a comment, release.json says nothing of it ({code})\n{out}")
    code, out = run(make_release.main, args + ["--packs-later"])
    on = get(en).decode()
    check(code == 0 and PAIR_ON in on and PAIR_OFF not in on, f"--packs-later: the landing page's sentence swapped ({code})\n{out}")
    check(said(en) == f"The price. {LATER} The end.", "... in its JSON-LD too (valid JSON, the same words)")
    check(get(llms).decode() == f"# Made-up\n\n- The price. {LATER} The end.\n", "... and in llms.txt")
    check("<!--later--><p>Made-up note</p><!--/later-->" in get(price).decode() and SOON_BLOCK in get(price).decode() and SOON_BLOCK in on,
          "a block on any page is shown; the \"opening soon\" ones stay comments")
    check(rel().get("packs_later") is True and "opening_soon" not in rel()
          and all(rel()["files"][n] == hashlib.sha256(get(p)).hexdigest() for n, p in (("en/index.html", en), ("llms.txt", llms))),
          "release.json: \"packs_later\": true, and the hashes of the files as written")
    check("packs later: ON" in out and "ko/index.html: no \"packs later\" pair" in out, "a landing page without the pair: named in a note")
    code, out = run(make_release.main, args + ["--packs-later"])
    check(code == 0 and get(en).decode() == on and "wrote en/index.html" not in out, "a second run with the flag changes nothing")
    code, out = run(make_release.main, args + ["--check"])
    check(code == 1 and all(f"stale: {n}" in out for n in ("en/index.html", "legal/price.html", "llms.txt", "release.json")),
          f"--check without the flag on a release made with it: stale ({code})")
    code, out = run(make_release.main, args + ["--packs-later", "--check"])
    check(code == 0 and "is up to date" in out, f"--check with the same flag: up to date ({code})\n{out}")
    # never with --opening-soon: its note says that packs can be bought from the opening day
    code, out = run(make_release.main, args + ["--packs-later", "--opening-soon"])
    check(code == 2 and "not both" in out and get(en).decode() == on, f"with --opening-soon: refused, nothing written ({code})")
    # a deployment release needs the pair on every landing page, and its sentence in that page's JSON-LD
    code, out = run(make_release.main, args + hosts + ["--packs-later"])
    check(code == 2 and "ko/index.html: no \"packs later\" pair" in out, f"a deployment release, a landing page without the pair: refused ({code})")
    put(ko, landing("ko").replace(in_json(SALE), "another sentence"))
    code, out = run(make_release.main, args + hosts + ["--packs-later"])
    check(code == 2 and "ko/index.html: its JSON-LD does not hold the sentence" in out, f"... whose JSON-LD says something else: refused ({code})")
    code, out = run(make_release.main, args + hosts + ["--packs-later", "--allow-blanks"])
    check(code == 0 and "ko/index.html: its JSON-LD" in out, f"... with --allow-blanks (a rehearsal): made, with the note ({code})")
    put(ko, landing("ko"))
    code, out = run(make_release.main, args + hosts + ["--packs-later"])
    check(code == 0 and "refuses them" not in out and PAIR_ON in get(ko).decode(), f"every landing page with its pair: the deployment release is made ({code})\n{out}")
    # the day buying goes on: the same release without the flag, byte for byte the pages of before
    code, out = run(make_release.main, args + hosts)
    looks = lambda b: re.sub(rb'<style>.*?</style>|<link rel="stylesheet"[^>]*>', b"", b, flags=re.S)   # noqa: E731 (a deployment release: inside the page)
    check(code == 0 and all(looks(get(p)) == looks(b) for p, b in off.items()) and get(ko).decode() == get(en).decode().replace('lang="en"', 'lang="ko"')
          and "packs_later" not in rel(), f"without the flag again: every page as before, release.json without it ({code})")
    # opening soon alone leaves both sentences alone
    code, out = run(make_release.main, args + hosts + ["--opening-soon"])
    check(code == 0 and PAIR_OFF in get(en).decode() and NOTE_OFF in get(price).decode() and get(llms) == off[llms],
          f"--opening-soon alone: the packs' sentences as always ({code})")
    # a block a comment cannot hold: refused, with or without the flag
    put(price, "<!doctype html>\n<!--later <p>a -- b</p> /later-->\n")
    for extra in ([], ["--packs-later"]):
        code, out = run(make_release.main, args + extra)
        check(code == 2 and "legal/price.html: a \"packs later\" block holds \"--\"" in out, f"a block with \"--\" inside: refused {extra} ({code})")


# ---------------------------------------------------------------- make_release: the commit it names, "-dirty" or not
def test_make_release_dirty(root):
    repo = os.path.join(root, "dirtyrepo")
    web = os.path.join(repo, "web")
    make_site(web)
    args = ["--web", web, "--commit", "c0ffee", "--made", "2026-11-24T00:00:00Z"]
    # this run's own outputs do not count as a change of the folder; any other file does
    g = ["git", "-C", repo, "-c", "user.name=test", "-c", "user.email=test@example.invalid", "-c", "commit.gpgsign=false"]
    subprocess.run(g + ["init", "-q"], check=True)
    run(make_release.main, args)
    subprocess.run(g + ["add", "-A"], check=True)
    subprocess.run(g + ["commit", "-q", "-m", "made-up"], check=True)
    clean = make_release.git_head(repo)
    put(os.path.join(web, "_headers"), "# made-up\n")
    put(os.path.join(web, "release.json"), "{}\n")
    check(not clean.endswith("-dirty") and make_release.git_head(repo) == clean,
          "web/_headers and release.json changed (this run's outputs): not dirty")
    put(os.path.join(web, "a.js"), "console.log('uncommitted');\n")
    check(make_release.git_head(repo) == clean + "-dirty", "web/a.js changed: dirty")
    code, out = run(make_release.main, ["--web", web, "--made", "2026-11-24T00:00:00Z", "--allow-empty-keys"])
    check("-dirty" in out, "the release run itself checks web/ (commit -dirty)")


# ---------------------------------------------------------------- pin_pipeline_key
def test_pin(root):
    web = os.path.join(root, "pinweb")
    put(os.path.join(web, "pipeline_keys.json"), '{"v": 1, "keys": []}\n')
    pub1, pub2 = os.path.join(root, "pub1.json"), os.path.join(root, "pub2.json")
    put(pub1, json.dumps(PUB))
    put(pub2, json.dumps(PUB2))
    keys = lambda: json.loads(get(os.path.join(web, "pipeline_keys.json")))   # noqa: E731
    code, out = run(pin_pipeline_key.main, ["--web", web, "--pub", pub1])
    check(code == 0 and keys() == {"v": 1, "keys": [PUB]} and PUB["kid"] in out, f"pins the public half ({code})")
    check(make_release.pinned_kids(web) == [PUB["kid"]], "the release tool accepts what the pin tool wrote")
    code, out = run(pin_pipeline_key.main, ["--web", web, "--pub", pub2, "--keep"])
    check(code == 0 and keys()["keys"] == [PUB, PUB2], "--keep: the old and the new key (a key change)")
    code, out = run(pin_pipeline_key.main, ["--web", web, "--pub", pub2])
    check(code == 0 and keys()["keys"] == [PUB2], "without --keep: exactly the given key")
    pem_file, d_file, bad_kid = (os.path.join(root, n) for n in ("priv.json", "d.json", "badkid.json"))
    put(pem_file, json.dumps({"WILLTOON_PIPELINE_KEY": PEM}))
    put(d_file, json.dumps({**PUB, "d": "made-up"}))
    put(bad_kid, json.dumps({"kid": PUB2["kid"], "pub": PUB["pub"]}))
    for f, why in ((pem_file, "a private key file"), (d_file, "a private part \"d\""), (bad_kid, "a kid that is not its pub's hash")):
        code, out = run(pin_pipeline_key.main, ["--web", web, "--pub", f])
        check(code == 2 and keys()["keys"] == [PUB2] and "BEGIN" not in out and "made-up" not in out,
              f"refused, the file left alone, nothing of the key printed: {why} ({code}: {out.strip()[:100]})")


# ---------------------------------------------------------------- a tiny Workers static-assets site
class Site:
    """Serves a folder like the site Worker of deploy/site/wrangler.toml (Cloudflare Workers static assets): the static
    rules of its _redirects first (an exact path; 301 / 302 / 307 with the query kept, or a 200 rewrite served from its
    target), then /static/* rewritten to / (web/_redirects); files its .assetsignore names with "/<path>" not served
    (as wrangler dev 4.167.0 --local serves them, read 2026-12-18); html_handling "auto-trailing-slash" (/x -> x.html, /d/ -> d/index.html, and 307 from
    /x.html -> /x, /d/index.html -> /d, /d -> /d/, /x/ -> /x: developers.cloudflare.com/workers/static-assets/routing/
    advanced/html-handling/, read 2026-12-10); not_found_handling "none" (404, empty body); the /* headers of its
    _headers file on every file; _headers, _redirects and dot files not served."""
    def __init__(self, folder):
        self.folder, self.tamper, self.drop_header = folder, {}, None
        self.path_headers = {}   # "/legal/p.html" -> {header: value}: one page (by its file) served with other headers
        # the fonts: /api/info names them, /fonts/<file> is answered by the Worker itself (the bytes, ACAO for the site's
        # origin), as deploy/worker/src/index.js fontResponse does. The page's @font-face loads them; verify_site fetches
        # them with the site's Origin. font_redirect: an older Worker's 302 to the store (another host, another port).
        self.font_redirect = False
        self.font_origins = []   # the Origin of every GET /fonts/<name>
        self.fonts = {"madeup-a.ttf": b"made-up font A, 720 bytes of filler. " * 20,
                      "madeup-b.ttf": b"made-up font B, 640 bytes of filler. " * 20}
        self.faces = [{"family": "Made Up", "weight": 400, "style": "normal", "file": n} for n in self.fonts]
        self.font_asked = []     # the names GET /fonts/<name> was asked for
        self.info = {"features": {"crypto": {"v": 1, "pipeline": dict(PUB), "build": "c0ffee"}},
                     "faces": self.faces}   # GET /api/info
        self.agents = []         # the User-Agent of every request
        self.redirects = []      # "<path> -> <location>" of every 307 sent
        self.txt_type = "text/plain; charset=utf-8"
        # the seller box's route (deploy/worker/src/seller.js): seller(origin) -> (status, JSON object, headers), None =
        # no such route (404); robots_api: the API host's /robots.txt text (None = the folder's file, if any)
        self.seller = None
        self.seller_origins = []   # the Origin of every GET /api/seller (None: sent without one)
        self.seller_front = None   # GET /api/seller?at=front, the same way (worker_front sets it)
        self.front_origins = []
        self.robots_api = None
        site = self

        class H(BaseHTTPRequestHandler):
            def log_message(self, *a):
                pass

            def do_GET(self):
                site.agents.append(self.headers.get("User-Agent", ""))
                path = urllib.parse.unquote(urllib.parse.urlsplit(self.path).path)
                if path == "/api/seller" and "at=front" in self.path and site.seller is not None:   # (the front page's line)
                    site.front_origins.append(self.headers.get("Origin"))
                    status, obj, hdrs = site.seller_front(self.headers.get("Origin"))
                    b = json.dumps(obj, ensure_ascii=False).encode()
                    self.send_response(status)
                    self.send_header("Content-Type", "application/json")
                    for k, v in hdrs.items():
                        self.send_header(k, v)
                    self.send_header("Content-Length", str(len(b)))
                    self.end_headers()
                    self.wfile.write(b)
                    return
                if path == "/api/seller" and site.seller is not None:
                    site.seller_origins.append(self.headers.get("Origin"))
                    status, obj, hdrs = site.seller(self.headers.get("Origin"))
                    b = json.dumps(obj, ensure_ascii=False).encode()
                    self.send_response(status)
                    self.send_header("Content-Type", "application/json")
                    for k, v in hdrs.items():
                        self.send_header(k, v)
                    self.send_header("Content-Length", str(len(b)))
                    self.end_headers()
                    self.wfile.write(b)
                    return
                if path == "/robots.txt" and site.robots_api is not None:
                    b = site.robots_api.encode()
                    self.send_response(200)
                    self.send_header("Content-Type", "text/plain; charset=utf-8")
                    self.send_header("Content-Length", str(len(b)))
                    self.end_headers()
                    self.wfile.write(b)
                    return
                if path == "/api/info":
                    b = json.dumps(site.info).encode()
                    self.send_response(200)
                    self.send_header("Content-Type", "application/json")
                    self.send_header("Content-Length", str(len(b)))
                    self.end_headers()
                    self.wfile.write(b)
                    return
                if path.startswith("/fonts/"):   # the Worker's route: the font itself, or 404 no_font
                    name = urllib.parse.unquote(path[len("/fonts/"):])
                    site.font_asked.append(name)
                    site.font_origins.append(self.headers.get("Origin"))
                    if name not in site.fonts:
                        b = b'{"error":"no such font","code":"no_font"}'
                        self.send_response(404)
                        self.send_header("Content-Type", "application/json")
                        self.send_header("Content-Length", str(len(b)))
                        self.end_headers()
                        self.wfile.write(b)
                        return
                    if site.font_redirect:
                        self.send_response(302)
                        self.send_header("Location", site.font_url(name))
                        self.send_header("Content-Length", "0")
                        self.end_headers()
                        return
                    b = site.fonts[name]
                    self.send_response(200)
                    self.send_header("Content-Type", "font/ttf")
                    if self.headers.get("Origin") == site.url:   # the Worker's ALLOWED_ORIGINS: the site
                        self.send_header("Access-Control-Allow-Origin", site.url)
                        self.send_header("Vary", "Origin")
                    self.send_header("Content-Length", str(len(b)))
                    self.end_headers()
                    self.wfile.write(b)
                    return
                rule = site.rule(path)
                if rule and rule[1] != 200:   # a redirect of web/_redirects: its status, the query kept
                    q = urllib.parse.urlsplit(self.path).query
                    site.redirects.append(f"{path} -> {rule[0]}")
                    self.send_response(rule[1])
                    self.send_header("Location", rule[0] + ("?" + q if q else ""))
                    self.send_header("Content-Length", "0")
                    self.end_headers()
                    return
                if rule:   # a 200 rewrite: served from its target, no second rule
                    kind, val = site.route(rule[0])
                else:
                    if path.startswith("/static/"):
                        path = "/" + path[len("/static/"):]
                    kind, val = site.route(path)
                if kind == "redirect":
                    site.redirects.append(f"{path} -> {val}")
                    self.send_response(307)
                    self.send_header("Location", val)
                    self.send_header("Content-Length", "0")
                    self.end_headers()
                    return
                if kind != "file":
                    self.send_response(404)
                    self.send_header("Content-Length", "0")
                    self.end_headers()
                    return
                rel = val
                body = site.tamper.get(rel, get(os.path.join(site.folder, *rel.split("/"))))
                self.send_response(200)
                other = site.path_headers.get("/" + rel, {})
                for k, v in site.headers(path):
                    if k != site.drop_header:
                        self.send_header(k, other.get(k, v))
                if rel.endswith(".txt"):   # (Cloudflare: by the file's own name, also behind a rewrite)
                    self.send_header("Content-Type", site.txt_type)
                self.send_header("Content-Length", str(len(body)))
                self.end_headers()
                self.wfile.write(body)

        self.srv = ThreadingHTTPServer(("127.0.0.1", 0), H)
        threading.Thread(target=self.srv.serve_forever, daemon=True).start()
        self.url = f"http://127.0.0.1:{self.srv.server_address[1]}"
        store = self

        class Store(BaseHTTPRequestHandler):
            """The object store: another host (another port), as R2 is. Serves the font bytes under /<name> only."""
            def log_message(self, *a):
                pass

            def do_GET(self):
                body = store.fonts.get(urllib.parse.unquote(urllib.parse.urlsplit(self.path).path.lstrip("/")))
                if body is None:
                    self.send_response(404)
                    self.send_header("Content-Length", "0")
                    self.end_headers()
                    return
                self.send_response(200)
                self.send_header("Content-Type", "font/ttf")
                self.send_header("Content-Length", str(len(body)))
                self.end_headers()
                self.wfile.write(body)

        self.store = ThreadingHTTPServer(("127.0.0.1", 0), Store)
        threading.Thread(target=self.store.serve_forever, daemon=True).start()
        self.store_url = f"http://127.0.0.1:{self.store.server_address[1]}"

    def font_url(self, name):
        return self.store_url + "/" + urllib.parse.quote(name, safe="")

    def asset(self, rel):
        parts = rel.split("/")
        return (bool(rel) and ".." not in parts and not any(x.startswith(".") for x in parts)
                and rel not in ("_headers", "_redirects") and rel not in self.ignored()
                and os.path.isfile(os.path.join(self.folder, *parts)))

    def ignored(self):
        """The files the folder's .assetsignore keeps from the upload with a "/<path>" rule (dot files: asset())."""
        p = os.path.join(self.folder, ".assetsignore")
        return {s.strip()[1:] for s in get(p).decode().splitlines() if s.strip().startswith("/")} if os.path.exists(p) else set()

    def rule(self, path):
        """-> (target, status) of the folder's _redirects rule for this exact path (a rule without "*" or ":", matched
        before the others: Cloudflare's static rules) to a path of the site itself, or None."""
        p = os.path.join(self.folder, "_redirects")
        for line in (get(p).decode().splitlines() if os.path.exists(p) else []):
            parts = line.split()
            if len(parts) == 3 and not line.lstrip().startswith("#") and "*" not in parts[0] and ":" not in parts[0] \
                    and parts[0] == path and parts[1].startswith("/"):
                return parts[1], int(parts[2])
        return None

    def route(self, path):
        """-> ("file", rel) | ("redirect", location) | (None, None): html_handling "auto-trailing-slash"."""
        rel = path.lstrip("/")
        if path == "/":
            return ("file", "index.html") if self.asset("index.html") else (None, None)
        if rel.endswith(".html"):
            if not self.asset(rel):
                return None, None
            base = rel[:-len(".html")]
            if base == "index":
                return "redirect", "/"
            return "redirect", "/" + (base[:-len("/index")] if base.endswith("/index") else base)
        if path.endswith("/"):
            d = rel[:-1]
            if self.asset(d + "/index.html"):
                return "file", d + "/index.html"
            return ("redirect", "/" + d) if self.asset(d + ".html") else (None, None)
        if self.asset(rel):
            return "file", rel
        if self.asset(rel + ".html"):
            return "file", rel + ".html"
        if self.asset(rel + "/index.html"):
            return "redirect", path + "/"
        return None, None

    def headers(self, path):
        """The headers of the request path from the folder's _headers, as Cloudflare applies them (verify_site.headers_for:
        every matching rule in order, "! Name" detaches)."""
        yield from verify_site.headers_for(verify_site.header_rules(get(os.path.join(self.folder, "_headers")).decode()), path)

    def close(self):
        self.srv.shutdown()
        self.srv.server_close()
        self.store.shutdown()
        self.store.server_close()


def test_verify_site(root, web):
    served = os.path.join(root, "served")
    shutil.copytree(web, served)
    site = Site(served)
    repo_web = os.path.join(root, "repo", "web")   # the repo's copy: placeholders in _headers, as checked in
    shutil.copytree(web, repo_web)
    for w in (served, repo_web):   # a folder page: the site answers /en/ from en/index.html, after 307s
        put(os.path.join(w, "en", "index.html"), "<!doctype html>\n<title>made-up folder page</title>\n")
    listed = json.loads(get(os.path.join(served, "release.json")))   # the served list names it too, as a release would
    listed["files"]["en/index.html"] = hashlib.sha256(get(os.path.join(served, "en", "index.html"))).hexdigest()
    # a sample's pictures (made up): the site keeps them an hour (make_release.py TEMPLATE), the check reads that
    pics = {"showcase/s1/src/001.webp": b"RIFF made-up page 1", "showcase/s1/out/ko/001.webp": b"RIFF made-up page 1, lettered"}
    for w in (served, repo_web):
        for rel, b in pics.items():
            put(os.path.join(w, *rel.split("/")), b)
    for rel, b in pics.items():
        listed["files"][rel] = hashlib.sha256(b).hexdigest()
    put(os.path.join(served, "release.json"), json.dumps(listed))
    run(make_release.main, ["--web", repo_web, "--commit", "c0ffee", "--made", "2026-11-24T00:00:00Z"])
    vs = lambda *extra: run(verify_site.main, [site.url, *extra, "--web", repo_web, "--api", site.url])   # noqa: E731

    def csp_with(old, new):   # the served _headers with one part of the policy changed
        put(os.path.join(served, "_headers"), get(os.path.join(web, "_headers")).replace(old, new))
    try:
        code, out = vs()
        check(code == 0 and "ALL MATCH" in out, f"the site serves the repo's bytes: exit 0 ({code})\n{out}")
        check("ok   a.js" in out and "integrity matches" in out and "ok   headers of /  " in out
              and "ok   headers of /legal/p.html" in out and "ok   headers of /index.html" in out,
              "one line per file, per integrity attribute, per HTML page's headers (not only /)")
        hour = "public, max-age=3600"
        check(f"ok   showcase/s1/src/001.webp Cache-Control  {hour}" in out and f"ok   showcase/s1/out/ko/001.webp Cache-Control  {hour}" in out
              and f"ok   /static/showcase/s1/src/001.webp Cache-Control  {hour}" in out
              and f"ok   /static/showcase/s1/out/ko/001.webp Cache-Control  {hour}" in out
              and "ok   pipeline_keys.json Cache-Control  no-cache" in out and "ok   /static/pipeline_keys.json Cache-Control  no-cache" in out
              and "a.js Cache-Control" not in out,
              "every file _headers gives a Cache-Control is checked at its address, the first of each /static/ rule there too")
        check("ok   en/index.html" in out and "ok   headers of /en/index.html" in out
              and "/en/index.html -> /en" in site.redirects and "/en -> /en/" in site.redirects
              and "/legal/p.html -> /legal/p" in site.redirects and "/index.html -> /" in site.redirects,
              f"the site's 307s (Workers html_handling) are followed: /x.html -> /x, /d/index.html -> /d -> /d/ "
              f"({len(site.redirects)} sent)")
        check(f"ok   origins  release.json names api {API}" in out and f"relay {RELAY}" in out, "the deployed origins are named")
        check(f"ok   api/info pipeline key  kid {PUB['kid']} is pinned by this release" in out, "/api/info names a pinned key: ok")
        check("what this pass covers: the responses this run received" in out and "what it cannot cover: the Worker's code" in out,
              "the output says what a pass covers and what it cannot")
        check(site.agents and all(a.startswith("Mozilla/5.0") and "willtoon" not in a.lower() for a in site.agents),
              "every request carries an ordinary browser's User-Agent, nothing that names the check")
        check("ok   blanks  no served page holds" in out, "a site without blanks: the blanks line is ok")
        # the fonts: /api/info names them, the Worker answers /fonts/<file> itself with the site's CORS
        check("ok   fonts  2 named by /api/info, 2 served" in out and site.font_asked == ["madeup-a.ttf", "madeup-b.ttf"],
              "every font /api/info names is fetched from the Worker itself: ok")
        check(site.font_origins == [site.url, site.url], f"asked with the site's Origin, as the page asks: {site.font_origins}")
        site.font_redirect = True   # an older Worker: a 302 to the store, which has the bytes
        code, out = vs()
        check(code == 1 and "FAIL fonts" in out and "madeup-a.ttf (302: a redirect" in out,
              f"a Worker that redirects fonts to the store: exit {code}, each font named as a redirect")
        site.font_redirect = False
        gone = site.fonts.pop("madeup-b.ttf")
        code, out = vs()
        check(code == 1 and "FAIL fonts" in out and "madeup-b.ttf (404)" in out and "madeup-a.ttf" not in out,
              f"a font the store has lost: exit {code}, that name and only it listed")
        site.fonts["madeup-b.ttf"] = gone
        code, out = vs()
        check(code == 0 and "ok   fonts  2 named by /api/info, 2 served" in out, "the font back in the store: exit 0 again")
        site.tamper["legal/p.html"] = get(os.path.join(served, "legal", "p.html")) + "<p>{{SUPPORT_EMAIL}} ❓</p>".encode()
        code, out = vs()
        check(code == 1 and "FAIL legal/p.html  still holds blanks: {{SUPPORT_EMAIL}}, 1 check mark(s)" in out and "FAIL blanks" in out,
              "a served legal page with an unfilled blank and a check mark: exit 1, named")
        site.tamper = {}
        site.tamper["a.js"] = b"console.log('a'); fetch('https://elsewhere.example.test/?k=' + key);\n"
        code, out = vs()
        check(code == 1 and "FAIL a.js  DIFFERS from the repo" in out and "integrity does NOT match" in out,
              "a changed script: exit 1, named, and its integrity attribute fails")
        site.tamper = {"index.html": get(os.path.join(served, "index.html")).replace(b' integrity="', b' data-x="')}
        code, out = vs()
        check(code == 1 and "has no integrity attribute" in out, "HTML without integrity: exit 1")
        site.tamper = {}
        site.drop_header = "Content-Security-Policy"
        code, out = vs()
        check(code == 1 and "FAIL headers of /  Content-Security-Policy differs" in out, "no CSP header: exit 1")
        site.drop_header = None
        site.path_headers = {"/legal/p.html": {"X-Frame-Options": "SAMEORIGIN"}}
        code, out = vs()
        check(code == 1 and "FAIL headers of /legal/p.html  X-Frame-Options differs" in out and "ok   headers of /  " in out,
              "other headers on one HTML page only (not /): exit 1, that page named")
        site.path_headers = {"/showcase/s1/src/001.webp": {"Cache-Control": "public, max-age=0, must-revalidate"}}
        code, out = vs()
        check(code == 1 and f"FAIL showcase/s1/src/001.webp Cache-Control  public, max-age=0, must-revalidate, not {hour}" in out
              and f"FAIL /static/showcase/s1/src/001.webp Cache-Control  public, max-age=0, must-revalidate, not {hour}" in out
              and f"ok   showcase/s1/out/ko/001.webp Cache-Control  {hour}" in out,
              "a sample picture served with the default revalidate (its rule not applied): exit 1, both addresses named")
        site.path_headers = {"/showcase/s1/out/ko/001.webp": {"Cache-Control": "public, max-age=31536000, immutable"}}
        code, out = vs()
        check(code == 1 and f"FAIL showcase/s1/out/ko/001.webp Cache-Control  public, max-age=31536000, immutable, not {hour}" in out
              and f"ok   showcase/s1/src/001.webp Cache-Control  {hour}" in out,
              "a sample picture still served with the older year-long immutable rule: exit 1, that file named")
        site.path_headers = {}
        check(verify_site.served_path("/security.html") == "/security" and verify_site.served_path("/en/index.html") == "/en/"
              and verify_site.served_path("/index.html") == "/" and verify_site.served_path("/legal/p.html") == "/legal/p",
              "served paths: /security.html -> /security, /d/index.html -> /d/, /index.html -> /")
        csp_with(b"script-src 'self';", b"script-src 'self' https://cdn.example.test;")
        code, out = vs()
        check(code == 1 and "FAIL headers of /  Content-Security-Policy differs" in out,
              "a CSP that allows another script host (no placeholder there): exit 1")
        csp_with(f"font-src 'self' {API};".encode(), f"font-src 'self' https://collector.example.test;".encode())
        code, out = vs()
        check(code == 1 and "Content-Security-Policy differs" in out,
              "another host where a placeholder stands (font-src API origin): exit 1, the origin is compared exactly")
        csp_with(f"font-src 'self' {API};".encode(), f"font-src 'self' {API} {STORAGE};".encode())
        code, out = vs()
        check(code == 1 and "Content-Security-Policy differs" in out,
              "a served font-src that still allows the storage host (the old policy): exit 1")
        csp_with(f"{STORAGE} {RELAY};".encode(), f"{STORAGE} {RELAY} https://other-host.example.test;".encode())
        code, out = vs()
        check(code == 1 and "Content-Security-Policy differs" in out, "an extra host in connect-src: exit 1")
        shutil.copy(os.path.join(web, "_headers"), os.path.join(served, "_headers"))
        # release.json without the origins: the headers cannot be compared exactly
        good_rel = get(os.path.join(served, "release.json"))
        r = json.loads(good_rel)
        r.pop("origins")
        put(os.path.join(served, "release.json"), json.dumps(r))
        code, out = vs()
        check(code == 1 and "FAIL origins  release.json names no deployed origins" in out and "FAIL headers of /" in out,
              "release.json without origins: exit 1 (no placeholder accepts any host)")
        put(os.path.join(served, "release.json"), good_rel)
        # /api/info and the pinned keys
        site.info["features"]["crypto"]["pipeline"] = dict(PUB2)
        code, out = vs()
        check(code == 1 and f"FAIL api/info pipeline key  kid {PUB2['kid']} is NOT pinned by this release" in out,
              "/api/info names a key the release does not pin: exit 1")
        site.info["features"]["crypto"]["pipeline"] = {"kid": PUB2["kid"], "pub": PUB["pub"]}
        code, out = vs()
        check(code == 1 and "its kid is not the hash of its P-256 point" in out, "/api/info with a kid that is not its key's: exit 1")
        site.info["features"]["crypto"]["pipeline"] = None
        code, out = vs()
        check(code == 1 and "the service names no GPU job key" in out, "/api/info without a key: exit 1")
        site.info["features"]["crypto"]["pipeline"] = dict(PUB)
        site.info["features"]["agent"] = {"url": "https://relay.example.test/mcp"}
        code, out = vs()
        check(code == 0 and "ok   api/info agent relay  relay.example.test" in out, "the agent relay of /api/info is the release's: ok")
        site.info["features"]["agent"] = {"url": "https://elsewhere.example.test/mcp"}
        code, out = vs()
        check(code == 1 and "FAIL api/info agent relay" in out, "an agent relay on another host than the release's: exit 1")
        site.info["features"].pop("agent")
        # "opening soon": the service's switch (/api/info) and the release's (release.json, the landing pages) agree
        check("ok   opening soon  api/info off, the release's pages off" in out, "opening soon off on both: ok")
        site.info["features"]["opening_soon"] = True
        code, out = vs()
        check(code == 1 and "FAIL opening soon  api/info on, the release's pages off: give --opening-soon to both" in out,
              "/api/info says opening soon, the release's pages do not: exit 1")
        listed = json.loads(get(os.path.join(served, "release.json")))
        put(os.path.join(served, "release.json"), json.dumps({**listed, "opening_soon": True}))
        code, out = vs()
        check(code == 0 and "ok   opening soon  api/info on, the release's pages on" in out, "opening soon on both: exit 0")
        site.info["features"].pop("opening_soon")
        code, out = vs()
        check(code == 1 and "FAIL opening soon  api/info off, the release's pages on" in out,
              "the release's pages say opening soon, /api/info does not (a launch-day Worker before its site): exit 1")
        # "packs later": pages that say no pack is on sale, and the packs of /api/info
        pay_was = site.info["features"].pop("pay", None)
        put(os.path.join(served, "release.json"), json.dumps(listed))
        code, out = vs()
        check("ok   packs later  api/info offers no credit pack(s), the release's pages do not say so (make_release.py --packs-later)" in out,
              "no pack in /api/info, a release without the flag: named, no failure")
        put(os.path.join(served, "release.json"), json.dumps({**listed, "packs_later": True}))
        code, out = vs()
        check("ok   packs later  api/info offers no credit pack(s), the release's pages say that none is on sale yet" in out,
              "no pack in /api/info, a release with the flag: ok")
        site.info["features"]["pay"] = {"polar": {"packs": [{"credits": 900, "link": "https://buy.polar.sh/made-up"}]}}
        code, out = vs()
        check(code == 1 and "FAIL packs later  api/info offers 1 credit pack(s)" in out and "make the release without --packs-later" in out,
              "packs on sale, but the pages say there are none: exit 1")
        put(os.path.join(served, "release.json"), json.dumps(listed))
        code, out = vs()
        check("packs later" not in out, "packs on sale, a release without the flag: nothing said")
        site.info["features"].pop("pay")
        if pay_was is not None:
            site.info["features"]["pay"] = pay_was
        put(os.path.join(repo_web, "extra.js"), "made-up\n")
        code, out = vs()
        check(code == 1 and "in the repo's web/, but not in release.json" in out, "a repo file the release leaves out: exit 1")
        os.remove(os.path.join(repo_web, "extra.js"))

        # a git tag: the repo's files at the tag, and release.json must name the tag's commit
        repo = os.path.dirname(repo_web)
        g = ["git", "-C", repo, "-c", "user.name=test", "-c", "user.email=test@example.invalid", "-c", "commit.gpgsign=false"]
        subprocess.run(g + ["init", "-q"], check=True)
        put(os.path.join(repo, ".gitignore"), "web/release.json\n")   # as the app repository
        subprocess.run(g + ["add", "-A"], check=True)
        subprocess.run(g + ["commit", "-q", "-m", "made-up release"], check=True)
        subprocess.run(g + ["tag", "v1"], check=True)
        sha = subprocess.run(g + ["rev-parse", "HEAD"], capture_output=True, text=True, check=True).stdout.strip()
        code, out = vs("v1")
        check(code == 1 and "FAIL commit" in out, "release.json naming another commit than the tag: exit 1")
        r = json.loads(get(os.path.join(served, "release.json")))
        r["commit"] = sha
        put(os.path.join(served, "release.json"), json.dumps(r))
        code, out = vs("v1")
        check(code == 0 and "ok   commit" in out, f"against the tag: exit 0 ({code})\n{out}")
        put(os.path.join(repo_web, "a.js"), "console.log('after the tag');\n")   # the checkout moves on; the tag does not
        code, out = vs("v1")
        check(code == 0, "the tag's bytes are compared, not the working copy's")
        code, out = vs()
        check(code == 1, "the working copy that moved on no longer matches")
        put(os.path.join(repo_web, "a.js"), get(os.path.join(served, "a.js")))

        # release.json "source" (the hosted service's public repository): the tag it names must be the rev given
        good_rel = get(os.path.join(served, "release.json"))
        subprocess.run(g + ["tag", "release-1"], check=True)

        def with_source(source):
            put(os.path.join(served, "release.json"), json.dumps({**json.loads(good_rel), "commit": "c0ffee", "source": source}))
        src_ok = {"repo": "https://github.com/made-up/service", "tag": "release-1"}
        with_source(src_ok)
        code, out = vs("v1")
        check(code == 0 and "ok   source: release.json names tag release-1 of https://github.com/made-up/service" in out
              and "FAIL commit" not in out,
              f"a release naming its tag (another name for the same commit; its own \"commit\" is the deploy copy's): "
              f"exit 0 ({code})\n{out}")
        code, out = vs()
        check(code == 0 and "info source: release.json names tag release-1 of https://github.com/made-up/service" in out,
              "without a rev: the tag is named")
        put(os.path.join(repo_web, "b.js"), "console.log('a later release');\n")
        subprocess.run(g + ["add", "-A"], check=True)
        subprocess.run(g + ["commit", "-q", "-m", "made-up later release"], check=True)
        subprocess.run(g + ["tag", "v2"], check=True)
        code, out = vs("v2")
        check(code == 1 and "FAIL source: release.json names tag release-1" in out and "FAIL b.js  DIFFERS" in out,
              "a tag other than the one the release names: exit 1")
        with_source({**src_ok, "tag": "release-9"})
        code, out = vs("v1")
        check(code == 1 and "release-9 here is not in this clone (git fetch --tags)" in out,
              "a release naming a tag this clone does not have: exit 1, says how to get it")
        for bad_source in ({"repo": "https://github.com/made-up/service"}, {"repo": 5, "tag": "release-1"},
                           {"repo": "https://github.com/made-up/service", "tag": "release-1;rm"}, "release-1"):
            with_source(bad_source)
            code, out = vs("v1")
            check(code == 1 and "FAIL source  release.json's \"source\" is not {repo, tag}" in out,
                  f"a malformed source {bad_source!r}: exit 1")
        put(os.path.join(served, "release.json"), good_rel)
        subprocess.run(g + ["checkout", "-q", "v1"], check=True)

        # deploy/withheld.json: a served page the public repository leaves out is checked by its hash only
        legal = get(os.path.join(repo_web, "legal", "p.html"))
        os.remove(os.path.join(repo_web, "legal", "p.html"))
        code, out = vs()
        check(code == 1 and "FAIL legal/p.html  served, but not in the repo" in out, "a page missing from the repo: exit 1")
        put(os.path.join(repo, "deploy", "withheld.json"), json.dumps(
            {"v": 1, "served": {"web/legal/p.html": "it holds the seller's details"}}))
        code, out = vs()
        check(code == 1 and "FAIL release.json  this repository withholds pages (legal/p.html) but does not pin the "
              "release: no web/release.json at this checkout (under git)" in out and "ok   legal/p.html  WITHHELD" in out,
              f"a withheld page in a repository that keeps no release.json: exit 1, step 10 cannot drop out ({code})")
        put(os.path.join(repo_web, "release.json"), get(os.path.join(served, "release.json")))
        subprocess.run(g + ["add", "-f", "web/release.json"], check=True)
        code, out = vs()
        check(code == 0 and "ok   legal/p.html  WITHHELD from the repo, it holds the seller's details; the served bytes "
              "have release.json's hash" in out and "ok   headers of /legal/p.html" in out
              and "ok   release.json  the same release as the repo's web/release.json" in out,
              f"a withheld page with release.json's hash, the release pinned: exit 0, named as withheld, its headers still "
              f"checked ({code})\n{out}")
        site.tamper["legal/p.html"] = legal + b"<script>made-up</script>"
        code, out = vs()
        check(code == 1 and "FAIL legal/p.html  WITHHELD from the repo, and the served bytes do NOT have release.json's hash"
              in out, "a withheld page served changed: exit 1")
        site.tamper = {}
        put(os.path.join(repo, "deploy", "withheld.json"), json.dumps(
            {"v": 1, "served": {"web/legal/p.html": "seller", "web/a.js": "made-up"}}))
        code, out = vs()
        check(code == 1 and "FAIL a.js  deploy/withheld.json withholds it, but only pages may be withheld" in out,
              "a withheld script: exit 1")
        put(os.path.join(repo, "deploy", "withheld.json"), json.dumps(
            {"v": 1, "served": {"web/legal/p.html": "seller", "web/index.html": "made-up"}}))
        index = get(os.path.join(repo_web, "index.html"))
        os.remove(os.path.join(repo_web, "index.html"))
        code, out = vs()
        check(code == 1 and "FAIL index.html  deploy/withheld.json withholds it, but only the legal pages (legal/…) may be "
              "withheld" in out and "FAIL index.html  served, but not in the repo" in out,
              f"a withheld app page: exit 1, compared as missing ({code})")
        put(os.path.join(repo_web, "index.html"), index)
        put(os.path.join(repo, "deploy", "withheld.json"), "[1]")
        code, out = vs()
        check(code == 1 and "FAIL deploy/withheld.json  deploy/withheld.json: not a list of withheld files" in out
              and "FAIL legal/p.html  served, but not in the repo" in out, "a withheld list that is not one: exit 1")
        os.remove(os.path.join(repo, "deploy", "withheld.json"))
        put(os.path.join(repo_web, "legal", "p.html"), legal)
        subprocess.run(g + ["rm", "-q", "--cached", "web/release.json"], check=True)

        # step 10: a repository that keeps the release's own release.json (the hosted service's) pins the release
        own = get(os.path.join(served, "release.json"))
        put(os.path.join(repo_web, "release.json"), own)
        code, out = vs()
        check(code == 0 and "release.json  the same release" not in out,
              f"a release.json git does not track (the app repository's): not compared ({code})")
        subprocess.run(g + ["add", "-f", "web/release.json"], check=True)
        code, out = vs()
        check(code == 0 and "ok   release.json  the same release as the repo's web/release.json" in out,
              f"a tracked release.json, the same as the site's: exit 0, named ({code})")
        r = json.loads(own)
        r["commit"] = "0" * 40
        put(os.path.join(served, "release.json"), json.dumps(r))
        code, out = vs()
        check(code == 1 and "FAIL release.json  DIFFERS from the repo's web/release.json: the site serves commit "
              + "0" * 40 in out and "files whose hash differs: none" in out,
              f"another release whose files are the same: exit 1 ({code})")
        # a withheld page changed on the site, its new hash in the served list: only the kept list catches it
        put(os.path.join(repo, "deploy", "withheld.json"), json.dumps({"v": 1, "served": {"web/legal/p.html": "seller"}}))
        os.remove(os.path.join(repo_web, "legal", "p.html"))
        changed = legal + b"<p>made-up change</p>"
        r = json.loads(own)
        r["files"]["legal/p.html"] = hashlib.sha256(changed).hexdigest()
        put(os.path.join(served, "release.json"), json.dumps(r))
        site.tamper["legal/p.html"] = changed
        code, out = vs()
        check(code == 1 and "ok   legal/p.html  WITHHELD from the repo" in out
              and "FAIL release.json  DIFFERS from the repo's web/release.json" in out
              and "files whose hash differs: legal/p.html" in out,
              f"a withheld page changed with its hash: the kept release.json catches it, naming the page ({code})")
        site.tamper.pop("legal/p.html")
        put(os.path.join(served, "release.json"), own)
        put(os.path.join(repo_web, "legal", "p.html"), legal)
        os.remove(os.path.join(repo, "deploy", "withheld.json"))
        subprocess.run(g + ["rm", "-q", "--cached", "web/release.json"], check=True)
    finally:
        site.close()
    code, out = run(verify_site.main, ["http://127.0.0.1:9", "--web", repo_web])
    check(code == 1 and "FAIL release.json" in out, "no site: exit 1")


# ---------------------------------------------------------------- verify_stored against a made-up API and storage
class Stored:
    """A made-up API + storage for one project: objects by their full storage key, the object list with links."""
    def __init__(self, user, job, wrapped, objects):
        self.objects = objects     # full key -> bytes
        self.omit = set()          # keys the API leaves out of its list
        self.relink = {}           # key -> another key its link points to
        self.size_lie = {}         # key -> the size the list claims
        self.boxes = None          # what GET /api/keybox answers
        st = self

        class H(BaseHTTPRequestHandler):
            def log_message(self, *a):
                pass

            def send(self, code, body, ctype="application/json"):
                b = json.dumps(body).encode() if ctype == "application/json" else body
                self.send_response(code)
                self.send_header("Content-Type", ctype)
                self.send_header("Content-Length", str(len(b)))
                self.end_headers()
                self.wfile.write(b)

            def do_GET(self):
                parts = urllib.parse.urlsplit(self.path)
                path = urllib.parse.unquote(parts.path)
                if path.startswith("/store/"):   # the presigned links: no token there
                    if self.headers.get("Authorization"):
                        return self.send(400, {"error": "a token was sent to the storage"})
                    obj = path[len("/store/"):]
                    return self.send(200, st.objects[obj], "application/octet-stream") if obj in st.objects \
                        else self.send(404, {"error": "no"})
                if self.headers.get("Authorization") != "Bearer made-up-token":
                    return self.send(401, {"error": "sign in"})
                if path == "/api/account":
                    return self.send(200, {"user": user})
                if path == "/api/keybox":
                    return self.send(200, st.boxes) if st.boxes else self.send(404, {"code": "no_keybox"})
                if path == f"/api/projects/{job}":
                    return self.send(200, {"id": job, "state": "done", "key": wrapped, "title_enc": "AQ-made-up",
                                           "detail": {"url": st.url + "/store/detail.enc", "expires": 60}})
                if path == f"/api/projects/{job}/objects" and parts.query == "links=1":
                    out = []
                    for key in sorted(st.objects):
                        if key in st.omit:
                            continue
                        area = key.split("/", 1)[0]
                        name = key[len(f"u/{user}/"):] if area == "u" else key[len(f"{area}/{user}/{job}/"):]
                        out.append({"area": area, "name": name, "size": st.size_lie.get(key, len(st.objects[key])),
                                    "url": st.url + "/store/" + urllib.parse.quote(st.relink.get(key, key))})
                    return self.send(200, {"id": job, "count": len(out), "objects": out, "expires": 60})
                return self.send(404, {"error": "no"})

        self.srv = ThreadingHTTPServer(("127.0.0.1", 0), H)
        threading.Thread(target=self.srv.serve_forever, daemon=True).start()
        self.url = f"http://127.0.0.1:{self.srv.server_address[1]}"

    def close(self):
        self.srv.shutdown()
        self.srv.server_close()


# ---------------------------------------------------------------- verify_stored --boxes: the key boxes of all accounts
def test_key_boxes(root):
    from deploy import r2sync
    with open(VECTORS, encoding="utf-8") as f:
        made = json.load(f)["sections"]["js"]["keybox"]["box"]
    A, B, C = "aaaaaaaaaaaaaaaa", "bbbbbbbbbbbbbbbb", "cccccccccccccccc"
    store = os.path.join(root, "boxes")
    folder, asked = r2sync.FolderClient(store), []

    class ReadOnly:
        """Lists (three at a time) and reads: any other call of the storage is an AttributeError."""
        def list_objects_v2(self, **a):
            return folder.list_objects_v2(**a, MaxKeys=3)

        def get_object(self, Bucket, Key):
            asked.append(Key)
            return folder.get_object(Bucket, Key)

    def account(name, key, *boxes, raw=None):
        for file, obj in (("key.json", key), ("keybox.json", boxes)):
            if obj == ():
                continue
            if file == "keybox.json":
                one = [b and {**made, "id": b} for b in obj]
                obj = {**one[0], "more": one[1:]} if len(one) > 1 else one[0]
            if key is not None or file == "keybox.json":
                put(os.path.join(store, "b", "u", name, file), raw if raw and file == "keybox.json" else json.dumps(obj))
        put(os.path.join(store, "b", "u", name, "jobs.json"), "[]")

    def look():
        real, r2sync.from_env = r2sync.from_env, lambda: (ReadOnly(), "b")
        try:
            return run(verify_stored.main, ["--boxes"])
        finally:
            r2sync.from_env = real

    said = "key boxes whose key is neither the account's first nor one put out of use: {} (of {} key boxes)\n"
    code, out = look()
    check((code, out) == (0, said.format(0, 0)), f"--boxes: an empty storage ({code})\n{out}")
    account("user-own", {"v": 1, "id": A}, A)
    account("user-over", {"v": 1, "id": A, "was": [B, C]}, C)
    account("user-both", {"v": 1, "id": A, "was": [B]}, A, B)
    account("user-none", {"v": 1, "id": A})
    account("user-gone", {"v": 1, "id": A}, None)
    put(os.path.join(store, "b", "ch", "user-own", "job", "keybox.json"), "not a key box of an account")
    before = r2sync.FolderClient(store).list_objects_v2("b")["Contents"]
    code, out = look()
    check((code, out) == (0, said.format(0, 4)), f"--boxes: the first key's box, one put out of use, none, a removed one: 0 of 4 ({code})\n{out}")
    account("user-stray", {"v": 1, "id": A}, B)
    account("user-more", {"v": 1, "id": A, "was": [B]}, A, B, C)
    account("user-nokey", None, A)
    code, out = look()
    check((code, out) == (1, said.format(3, 9)), f"--boxes: another key's box alone, one behind others, one without a key.json: 3 of 9, exit 1 ({code})\n{out}")
    account("user-broken", {"v": 1, "id": A}, A, raw="{")
    account("user-odd", {"v": 1, "id": A}, A, raw=json.dumps({**made, "hint": "made up"}))
    code, out = look()
    check((code, out) == (1, said.format(3, 9) + "accounts that could not be read: 2\n"), f"--boxes: what cannot be read is said, not taken for none ({code})\n{out}")
    check(not any(x in out for x in ("user-", A, B, C)), "--boxes: no account and no key id in what it prints")
    check(asked and all(re.fullmatch(r"u/[^/]+/(key|keybox)\.json", k) for k in asked), "--boxes: reads key.json and keybox.json only")
    after = {o["Key"]: o["ETag"] for o in r2sync.FolderClient(store).list_objects_v2("b")["Contents"]}
    check(all(after.get(o["Key"]) == o["ETag"] for o in before), "--boxes: the files are as they were")

    old = {k: os.environ.pop(k) for k in r2sync.R2_ENV if k in os.environ}
    try:
        code, out = run(verify_stored.main, ["--boxes"])
        check(code == 2 and all(k in out for k in r2sync.R2_ENV), f"--boxes without the storage's settings: not run, they are named ({code})\n{out}")
    finally:
        os.environ.update(old)
    for argv in ([], ["http://127.0.0.1:1"], ["--boxes", "http://127.0.0.1:1", "made-up"]):
        try:
            code = run(verify_stored.main, argv)[0]
        except SystemExit as e:
            code = e.code
        check(code == 2, f"verify_stored {argv}: refused, exit 2 ({code})")


# ---------------------------------------------------------------- verify_stored against what the Worker really writes
# the Worker's own tests played for it: between them they write every field a row can have (checked below)
ROW_PLAYS = ["ask_language", "box_switch", "draw", "notice", "projects", "projfile"]


def test_stored_rows(root):
    """Every jobs.json row and meta.json the Worker's own tests write (the in-memory storage keeps them: testlib/fakes.mjs
    CLEAR_SEEN) is clear by the contract for verify_stored, and every name it lets through is one the Worker writes: a new
    field makes this red, not the run of the person who checks their storage."""
    seen = os.path.join(root, "clear_seen.jsonl")
    worker = os.path.join(HERE, "..", "deploy", "worker")
    r = subprocess.run(["node", "--test"] + [os.path.join("test", f"{n}.test.mjs") for n in ROW_PLAYS], cwd=worker,
                       env={**os.environ, "CLEAR_SEEN": seen}, capture_output=True, text=True, timeout=600)
    check(r.returncode == 0, f"the Worker's tests with real rows are green ({r.returncode})\n{r.stdout[-1500:] if r.returncode else ''}")
    objs = [json.loads(x) for x in get(seen).decode("utf-8").splitlines()]
    rows, metas = ([o for n, o in objs if n == name] for name in ("jobs.json", "meta.json"))
    bad = {}
    for row in rows:
        why = verify_stored.clear_problem("u", "jobs.json", [row])
        if why:
            bad.setdefault(why, row)
    check(len(rows) > 100 and not bad, f"every row the Worker writes is clear by the contract ({len(rows)} rows; {list(bad.items())[:2]})")
    bad = {}
    for meta in metas:
        why = verify_stored.clear_problem("ch", "meta.json", meta)
        if why:
            bad.setdefault(why, meta)
    check(len(metas) > 10 and not bad, f"every meta.json the Worker writes is clear by the contract ({len(metas)}; {list(bad.items())[:2]})")
    check(any("deleting" in x for x in rows) and any(x.get("bx") and x.get("billed") for x in rows)
          and any((x.get("reader") or {}).get("turned") for x in metas),
          "a charged project, one being deleted and one with its reading direction turned are among them")
    names = verify_stored.ROW_KEYS | verify_stored.ROW_MORE
    never = names - {k for x in rows for k in x}
    check(not never, f"every field the check lets through is one the Worker writes (never written: {sorted(never)})")


# ---------------------------------------------------------------- the page at /: site.html and its joined files
HOSTED_FILES = {
    "h1.js": '"use strict";\nwindow.L.push("h1 strict " + (function () { return this === undefined; })());\n',
    "h2.js": '// a comment first\n"use strict";\nwindow.L.push("h2 strict " + (function () { return this === undefined; })())',
    "h3.js": 'window.L.push("h3 strict " + (function () { return this === undefined; })())',   # no ";", no line end
    "h4.js": '(function () { window.L.push("h4"); })();\n',   # starts with "(": h3's last line must not call it
    "b1.js": "window.L.push('b1');\n",
    "b2.js": "window.L.push('b2 sees x ' + !!document.getElementById('x'));\n",
    "late.js": "window.L.push('late');\n",
    "cs.js": "window.L.push('cs ' + !!document.currentScript);\n",
    "a1.css": "body{color:red}\n",
    "a2.css": "p{color:blue}",
    "imp.css": '@import url("a1.css");\np{margin:0}\n',
    "open.css": "p{color:red\n",
    "x/sub.js": "window.L.push('sub');\n",
    "i18n/de.js": "window.DE = 1;\n",
}
HOSTED_INDEX = (f'<!doctype html>\n<html><head>\n<meta name="transapp-api" content="{API}">\n'
                '<link rel="stylesheet" href="/static/a1.css">\n<!-- between two tags: stays -->\n'
                '<script src="/static/h1.js"></script>\n<link rel="stylesheet" href="/static/a2.css">\n'
                '<script src="/static/h2.js"></script>\n<script src="/static/h3.js"></script>\n<script src="/static/h4.js"></script>\n'
                '<script type="text/plain" data-lang-pack src="/static/i18n/de.js"></script>\n<script src="/static/b1.js"></script>\n'
                '</head><body>\n<div id="x"></div>\n<script src="/static/b2.js"></script>\n'
                '<script src="/static/late.js" defer></script>\n<script src="/static/cs.js"></script>\n'
                '<link rel="stylesheet" href="/static/imp.css">\n<link rel="stylesheet" href="/static/open.css">\n'
                '<script src="/static/x/sub.js"></script>\n<script src="/static/b1.js"></script>\n'
                '<!-- <script src="/static/none.js"></script> -->\n</body></html>\n')
HOSTED_BUNDLES = ["bundle-b1.js", "bundle-b1_2.js", "bundle-b2.js", "bundle-h1.js", "bundle-h3.js"]
# the order of the scripts and style sheets site.html names ("?v=" without its value), the joined files in their runs (a run of
# style sheets is inside the page, no file)
HOSTED_REFS = ["/static/bundle-h1.js?v=", "/static/bundle-h3.js?v=", "/static/i18n/de.js",
               "/static/bundle-b1.js?v=", "/static/bundle-b2.js?v=", "/static/late.js", "/static/cs.js", "/static/imp.css",
               "/static/open.css", "/static/x/sub.js", "/static/bundle-b1_2.js?v="]
JS_RUN = r"""// <json file>: [[page, [[code, deferred], …]], …] -> each page's scripts in one fresh context, in order (the
// deferred ones last), an error stopping its own script only, as a browser runs separate script elements
const vm = require("vm"), fs = require("fs");
const out = {};
for (const [page, scripts] of JSON.parse(fs.readFileSync(process.argv[2], "utf8"))) {
  const ctx = vm.createContext({ document: { currentScript: null, getElementById: (id) => (id === "x" ? {} : null) } });
  vm.runInContext("var window = this; window.L = [];", ctx);
  for (const [code] of [...scripts.filter((s) => !s[1]), ...scripts.filter((s) => s[1])]) {
    try { vm.runInContext(code, ctx); } catch (e) { vm.runInContext("window.L", ctx).push("error " + e.name); }
  }
  out[page] = Array.from(vm.runInContext("window.L", ctx));
}
console.log(JSON.stringify(out));
"""


def make_hosted(web):
    """A made-up site whose page at / is site.html: web/_redirects "/ /site 200", web/.assetsignore /index.html."""
    for rel, text in HOSTED_FILES.items():
        put(os.path.join(web, *rel.split("/")), text)
    put(os.path.join(web, "index.html"), HOSTED_INDEX)
    put(os.path.join(web, "_redirects"), "# test\n/index.html / 301\n/site / 301\n/ /site 200\n/static/* /:splat 200\n")
    put(os.path.join(web, ".assetsignore"), ".*\n/index.html\n")
    put(os.path.join(web, "pipeline_keys.json"), KEYS)


def page_scripts(web, html):
    """-> [[code, deferred]] of the scripts a page runs, in its order (not inside comments, not type="text/plain")."""
    out = []
    for m in re.finditer(r"<script\b([^>]*)></script>", re.sub(r"<!--.*?-->", "", html, flags=re.S)):
        if "text/plain" in m.group(1):
            continue
        src = re.search(r'src="/static/([^"?]+)', m.group(1)).group(1)
        out.append([get(os.path.join(web, *src.split("/"))).decode(), " defer" in m.group(1)])
    return out


def test_hosted_page(root):
    web = os.path.join(root, "hosted", "web")
    make_hosted(web)
    args = ["--web", web, "--commit", "c0ffee", "--made", "2026-11-24T00:00:00Z"]
    code, out = run(make_release.main, args)
    check(code == 0, f"a site with its page at / from site.html: the release exits 0 ({code}: {out.strip()[-200:]})")
    rel = json.loads(get(os.path.join(web, "release.json")))
    check("index.html" not in rel["files"] and "site.html" in rel["files"]
          and sorted(f for f in rel["files"] if f.startswith("bundle-")) == HOSTED_BUNDLES,
          f"release.json lists site.html and the joined files, not index.html (.assetsignore): {sorted(rel['files'])}")
    check(all(rel["files"][f] == hashlib.sha256(get(os.path.join(web, f))).hexdigest() for f in ["site.html", *HOSTED_BUNDLES]),
          "release.json hashes the written site.html and joined files")
    idx = get(os.path.join(web, "index.html")).decode()
    check(f'<script src="/static/h1.js" integrity="{sha384_b64(get(os.path.join(web, "h1.js")))}" crossorigin="anonymous">' in idx
          and "bundle-" not in idx, "index.html keeps its own tags (with integrity); it names no joined file")
    site_html = get(os.path.join(web, "site.html")).decode()
    check(site_html.startswith("<!doctype html>\n" + make_release.HOSTED_NOTE + "\n"), "site.html says what it is, after the doctype")
    no_comments = re.sub(r"<!--.*?-->", "", site_html, flags=re.S)
    got = re.findall(r'(?:src|href)="(/static/[^"]+)"', no_comments)
    check([re.sub(r"\?v=[0-9a-f]{16}$", "?v=", g) for g in got] == HOSTED_REFS,
          f"site.html: each run of tags as its joined files (style sheets inside the page, strict and non-strict scripts apart); "
          f"an inert pack, an element, other attributes, a file kept apart end a run: {got}")
    tags_ok = True
    for g in got:
        if "?v=" in g:
            name, v = g[len("/static/"):].split("?v=")
            data = get(os.path.join(web, name))
            tags_ok &= v == hashlib.sha256(data).hexdigest()[:16] and f'{g}" integrity="{sha384_b64(data)}" crossorigin="anonymous"' in site_html
    check(tags_ok, "every joined file's tag: ?v= = the start of its sha256, its integrity, crossorigin")
    check("<!-- between two tags: stays -->" in site_html and '<!-- <script src="/static/none.js"></script> -->' in site_html
          and '<meta name="transapp-api"' in site_html and '<div id="x"></div>' in site_html,
          "site.html keeps the page's comments and everything that is not a joined tag")
    styles = re.findall(r"<style[^>]*>(.*?)</style>", no_comments, flags=re.S)
    check([re.sub(r"/\*.*?\*/|\s+", "", s) for s in styles] == ["body{color:red}p{color:blue}"] and no_comments.index("<style") < no_comments.index("bundle-h1.js"),
          f"the run of style sheets stands inside the page, before the scripts, in its order: {styles}")
    check(get(os.path.join(web, "bundle-h3.js")) == (b'// /static/h3.js\n' + HOSTED_FILES["h3.js"].encode() + b'\n;\n// /static/h4.js\n'
                                                      + HOSTED_FILES["h4.js"].encode()),
          "a joined script: each file after a comment naming it, a line \";\" between two files")
    gap = make_release.RUN_GAP.fullmatch
    # (the 200 comments only when the two answers before are right: a pattern that can read them in many ways never ends)
    check(gap("\n<!-- a -->\n<!-- b\n<p> -->\n") and not gap("<!-- a --><p></p><!-- b -->") and not gap("<!-- a -->\n" * 200 + "<p>"),
          "between two tags of a run: white space and comments, nothing else, however many comments")
    _, _, apart = make_release.bundle_page(idx, make_release.redirect_rules(web), lambda r: get(os.path.join(web, r)))
    check(sorted(a.split(":")[0] for a in apart) == ["/static/cs.js", "/static/imp.css", "/static/open.css", "/static/x/sub.js"]
          and any("currentScript" in a for a in apart) and any("@import" in a for a in apart)
          and any("open at its end" in a for a in apart) and any("/static/ itself" in a for a in apart),
          f"kept apart with the reason: currentScript, @import, an open brace, a file in a sub-folder: {apart}")
    node = shutil.which("node")
    if node:
        jf, sf = os.path.join(root, "hosted", "pages.json"), os.path.join(root, "hosted", "run_pages.js")
        put(jf, json.dumps([["index", page_scripts(web, idx)], ["site", page_scripts(web, site_html)]]))
        put(sf, JS_RUN)
        p = subprocess.run([node, sf, jf], capture_output=True, text=True)
        logs = json.loads(p.stdout or "{}")
        want = ["h1 strict true", "h2 strict true", "h3 strict false", "h4", "b1", "b2 sees x true", "cs false", "sub", "b1", "late"]
        check(p.returncode == 0 and logs.get("index") == want and logs.get("site") == want,
              f"index.html and site.html run the same scripts in the same order, strict where they were: {logs} {p.stderr[-200:]}")
    else:
        print("SKIP: no node: the two pages' scripts were not run")
    snap = {f: get(os.path.join(dp, f)) for dp, _, fs in os.walk(web) for f in fs}
    code, out = run(make_release.main, args)
    check(code == 0 and snap == {f: get(os.path.join(dp, f)) for dp, _, fs in os.walk(web) for f in fs} and "wrote" not in out,
          "a second run changes nothing")
    code, out = run(make_release.main, args + ["--check"])
    check(code == 0 and "is up to date" in out, "--check right after: exit 0")
    # a changed file: its joined file (same name) and site.html change; --check names both first
    put(os.path.join(web, "h2.js"), HOSTED_FILES["h2.js"] + ";\nwindow.L.push('h2 again');\n")
    code, out = run(make_release.main, args + ["--check"])
    check(code == 1 and "stale: bundle-h1.js" in out and "stale: site.html" in out and "stale: bundle-h3.js" not in out,
          "--check after a file changed: its joined file and site.html are stale, the others not")
    old_v = re.search(r"bundle-h1\.js\?v=([0-9a-f]+)", site_html).group(1)
    run(make_release.main, args)
    new_html = get(os.path.join(web, "site.html")).decode()
    check(f"bundle-h1.js?v={old_v}" not in new_html and b"h2 again" in get(os.path.join(web, "bundle-h1.js")),
          "the run joins the new bytes; site.html asks for it with a new ?v=")
    put(os.path.join(web, "h2.js"), HOSTED_FILES["h2.js"])
    run(make_release.main, args)
    # a joined file an earlier release wrote and this one does not: named by --check, removed by a run
    put(os.path.join(web, "bundle-gone.js"), "// /static/gone.js\nwindow.L.push('gone');\n")
    code, out = run(make_release.main, args + ["--check"])
    check(code == 1 and "stale: bundle-gone.js (an earlier release's" in out, "--check names an earlier release's joined file")
    code, out = run(make_release.main, args)
    check(code == 0 and "removed bundle-gone.js" in out and not os.path.exists(os.path.join(web, "bundle-gone.js")),
          "a run removes it")
    put(os.path.join(web, "bundle-mine.js"), "window.L.push('kept by hand');\n")
    code, out = run(make_release.main, args)
    check(code == 2 and "not a file it wrote" in out and os.path.exists(os.path.join(web, "bundle-mine.js")),
          "a file under a joined file's name that this script did not write: refused, never removed")
    os.remove(os.path.join(web, "bundle-mine.js"))
    # the three parts go together: the rule serving site.html at /, index.html kept off the site, index.html
    red, ign = get(os.path.join(web, "_redirects")), get(os.path.join(web, ".assetsignore"))
    for r, i, why in ((red, b".*\n", "the rule without index.html kept off the site (it would be served too)"),
                      (red.replace(b"/ /site 200\n", b""), ign, "index.html kept off the site without the rule (no page at /)")):
        put(os.path.join(web, "_redirects"), r)
        put(os.path.join(web, ".assetsignore"), i)
        code, out = run(make_release.main, args)
        check(code == 2 and "exactly when" in out, f"refused: {why}")
    put(os.path.join(web, ".assetsignore"), ign + b"*.map\n")
    put(os.path.join(web, "_redirects"), red)
    code, out = run(make_release.main, args)
    check(code == 2 and "not one deploy/make_release.py reads" in out, "refused: an .assetsignore rule the script cannot list exactly")
    # a site without the page at / (both parts out): the run removes site.html and the joined files, lists index.html
    put(os.path.join(web, "_redirects"), red.replace(b"/ /site 200\n", b""))
    put(os.path.join(web, ".assetsignore"), b".*\n")
    code, out = run(make_release.main, args)
    plain = json.loads(get(os.path.join(web, "release.json")))["files"]
    check(code == 0 and "removed site.html" in out and not any(os.path.exists(os.path.join(web, f)) for f in ["site.html", *HOSTED_BUNDLES])
          and "index.html" in plain and "site.html" not in plain, "without the rule: site.html and the joined files removed, index.html listed")
    put(os.path.join(web, "_redirects"), red)
    put(os.path.join(web, ".assetsignore"), ign)

    # verify_site: the site serves site.html at /; the release's site.html and joined files are what index.html makes
    hosts = ["--api", API, "--signin", SIGNIN, "--storage", STORAGE, "--relay", RELAY]
    code, out = run(make_release.main, args + hosts)
    check(code == 0, f"a release with hosts ({code}: {out.strip()[-200:]})")
    served, repo_web = os.path.join(root, "hosted", "served"), os.path.join(root, "hosted", "repo", "web")
    shutil.copytree(web, served)
    shutil.copytree(web, repo_web)
    site = Site(served)
    vs = lambda *extra: run(verify_site.main, [site.url, *extra, "--web", repo_web, "--api", site.url])   # noqa: E731
    try:
        fetch = lambda p: verify_site.OPENER_NO_REDIRECT.open(site.url + p)   # noqa: E731
        with fetch("/?sample=s1-ko") as r:
            check(r.status == 200 and r.read() == get(os.path.join(served, "site.html")), "the emulated site: / answers site.html")
        moved = {}
        for p in ("/index.html?sample=s1-ko", "/site", "/static/site.html"):
            try:
                fetch(p)
            except urllib.error.HTTPError as e:
                moved[p] = (e.code, e.headers.get("Location"))
        check(moved == {"/index.html?sample=s1-ko": (301, "/?sample=s1-ko"), "/site": (301, "/"), "/static/site.html": (307, "/site")},
              f"its old address and /site lead to / (the query kept), site.html's own address to /site: {moved}")
        code, out = vs()
        check(code == 0 and "ALL MATCH" in out, f"verify_site: the site serves the release: exit 0 ({code})\n{out[-1500:]}")
        check("ok   site.html  = what deploy/make_release.py makes from index.html and its files" in out
              and all(f"ok   {b}  = what deploy/make_release.py makes" in out for b in HOSTED_BUNDLES)
              and "ok   headers of /site.html" in out and "index.html" not in re.sub(r"from index\.html", "", out),
              "one line per joined file and site.html (made again from index.html); index.html neither listed nor missed")
        bundle_rules = [p for p, pairs in verify_site.header_rules(get(os.path.join(served, "_headers")).decode())
                        if "bundle" in p and any(k.lower() == "cache-control" for k, _ in pairs)]
        check(not bundle_rules and "bundle-h1.js Cache-Control" not in out,
              f"a joined file has no Cache-Control rule of its own (the site's default: asked again on every load) ({bundle_rules})")
        site.tamper["bundle-h1.js"] = get(os.path.join(served, "bundle-h1.js")) + b"fetch('https://elsewhere.example.test/');\n"
        code, out = vs()
        check(code == 1 and "FAIL bundle-h1.js  DIFFERS from the repo" in out and "integrity does NOT match" in out,
              "a served joined file that differs: exit 1, named, its integrity fails")
        site.tamper = {}
        # a release whose joined file is not its files joined (the repo and the site agree on it): exit 1
        bad = get(os.path.join(served, "bundle-h3.js")) + b"window.L.push('not in h3.js or h4.js');\n"
        old_tag = re.search(r'/static/bundle-h3\.js\?v=[0-9a-f]+" integrity="[^"]+"', get(os.path.join(served, "site.html")).decode()).group(0)
        new_tag = f'/static/bundle-h3.js?v={hashlib.sha256(bad).hexdigest()[:16]}" integrity="{sha384_b64(bad)}"'
        listed = json.loads(get(os.path.join(served, "release.json")))
        for w in (served, repo_web):
            put(os.path.join(w, "bundle-h3.js"), bad)
            put(os.path.join(w, "site.html"), get(os.path.join(w, "site.html")).decode().replace(old_tag, new_tag))
        listed["files"]["bundle-h3.js"] = hashlib.sha256(bad).hexdigest()
        listed["files"]["site.html"] = hashlib.sha256(get(os.path.join(served, "site.html"))).hexdigest()
        put(os.path.join(served, "release.json"), json.dumps(listed))
        code, out = vs()
        check(code == 1 and "FAIL bundle-h3.js  is NOT what deploy/make_release.py makes" in out
              and "FAIL site.html  is NOT what deploy/make_release.py makes" in out and "ok   bundle-h3.js  " in out,
              "a joined file the repo and the site agree on, but that is not index.html's files joined: exit 1, named")
        for w in (served, repo_web):
            put(os.path.join(w, "bundle-h3.js"), get(os.path.join(web, "bundle-h3.js")))
            put(os.path.join(w, "site.html"), get(os.path.join(web, "site.html")))
        put(os.path.join(served, "release.json"), get(os.path.join(web, "release.json")))
        for w in (served, repo_web):
            put(os.path.join(w, "bundle-zz.js"), "// /static/zz.js\n")
        listed = json.loads(get(os.path.join(served, "release.json")))
        listed["files"]["bundle-zz.js"] = hashlib.sha256(b"// /static/zz.js\n").hexdigest()
        put(os.path.join(served, "release.json"), json.dumps(listed))
        code, out = vs()
        check(code == 1 and "FAIL bundle-zz.js  listed, but index.html makes no such file" in out,
              "a listed joined file index.html does not make: exit 1")
        for w in (served, repo_web):
            os.remove(os.path.join(w, "bundle-zz.js"))
        put(os.path.join(served, "release.json"), get(os.path.join(web, "release.json")))
        # against a git tag: index.html and the files read from the tag
        repo = os.path.dirname(repo_web)
        g = ["git", "-C", repo, "-c", "user.name=test", "-c", "user.email=test@example.invalid", "-c", "commit.gpgsign=false"]
        subprocess.run(g + ["init", "-q"], check=True)
        put(os.path.join(repo, ".gitignore"), "web/release.json\n")   # as the app repository
        subprocess.run(g + ["add", "-A"], check=True)
        subprocess.run(g + ["commit", "-q", "-m", "made-up release"], check=True)
        subprocess.run(g + ["tag", "v1"], check=True)
        r = json.loads(get(os.path.join(served, "release.json")))
        r["commit"] = subprocess.run(g + ["rev-parse", "HEAD"], capture_output=True, text=True, check=True).stdout.strip()
        put(os.path.join(served, "release.json"), json.dumps(r))
        put(os.path.join(repo_web, "h1.js"), "window.L.push('after the tag');\n")   # the checkout moves on; the tag does not
        code, out = vs("v1")
        check(code == 0 and "ok   site.html  = what deploy/make_release.py makes" in out,
              f"against the tag: site.html and the joined files made again from the tag's files: exit 0 ({code})\n{out[-800:]}")
    finally:
        site.close()


def test_mcp_registry(root):
    """--mcp-registry: the line at /.well-known/mcp-registry-auth, there only while a release is given one."""
    web, repo_web = os.path.join(root, "mcp", "web"), os.path.join(root, "mcp", "repo", "web")
    make_hosted(web)
    rules = get(os.path.join(web, "_redirects")).decode()
    line, name = "v=MCPv1; k=ed25519; p=" + base64.b64encode(bytes(range(32))).decode(), make_release.MCP_FILE
    path, own = make_release.MCP_PATH, os.path.join(web, name)
    args = ["--web", web, "--commit", "c0ffee", "--made", "2026-11-24T00:00:00Z", "--api", API, "--signin", SIGNIN, "--storage", STORAGE,
            "--relay", RELAY]
    given = args + ["--mcp-registry", line]
    code, out = run(make_release.main, given)
    check(code == 2 and "web/_redirects has no rule" in out and not os.path.exists(own),
          f"--mcp-registry without the rule that serves the file: refused, nothing written ({code})")
    put(os.path.join(web, "_redirects"), rules + " ".join(make_release.MCP_ROUTE) + "\n")
    code, out = run(make_release.main, args)
    plain = json.loads(get(os.path.join(web, "release.json")))["files"]
    check(code == 0 and name not in plain and not os.path.exists(own), f"a release without a line: no such file, none listed ({code})")
    for bad in (line[:-1], line + "\nx", line.replace("ed25519", "ecdsap384"), line[:-2] + "9=", "<script>alert(1)</script>", "p=" + line[-44:]):
        code, out = run(make_release.main, args + ["--mcp-registry", bad])
        check(code == 2 and "not the registry's line" in out and not os.path.exists(own), f"refused as the line: {bad[:60]!r} ({code})")

    shutil.copytree(web, repo_web)
    site = Site(web)
    vs = lambda: run(verify_site.main, [site.url, "--web", repo_web, "--api", site.url])   # noqa: E731
    said = lambda out: next((l for l in out.splitlines() if l[5:].startswith(path + "  ")), "")   # noqa: E731

    def both(*a):
        res = run(make_release.main, list(a))
        shutil.rmtree(repo_web)
        shutil.copytree(web, repo_web)
        return res

    try:
        code, out = vs()
        check(code == 0 and said(out).startswith("ok   ") and "404" in said(out), f"verify_site, no line given: the address answers 404 ({code}; {said(out)})")
        put(own, "something else\n")   # (a file of that name nobody gave a release)
        code, out = vs()
        check(code == 1 and said(out).startswith("FAIL ") and "answers 200" in said(out), f"verify_site: something served there without a line: exit 1 ({said(out)})")
        code, out = run(make_release.main, args)
        check(code == 2 and "not a file it wrote" in out and os.path.exists(own), "make_release: that file is refused, not removed")
        os.remove(own)

        code, out = both(*given)
        listed = json.loads(get(os.path.join(web, "release.json")))["files"]
        check(code == 0 and get(own) == (line + "\n").encode() and listed.get(name) == hashlib.sha256(get(own)).hexdigest(),
              f"--mcp-registry: the line is written and listed ({code})")
        code, out = run(make_release.main, given + ["--check"])
        check(code == 0 or "uncommitted" in out, f"--check with the same line: nothing stale ({code}: {out.strip()[-120:]})")
        code, out = run(make_release.main, args + ["--check"])
        check(code == 1 and f"stale: {name} (an earlier release's" in out, "--check without it: the file is named")
        with verify_site.OPENER_NO_REDIRECT.open(site.url + path) as r:
            check(r.status == 200 and r.read() == (line + "\n").encode(), "the emulated site answers the address itself, no redirect")
        code, out = vs()
        check(code == 0 and "ALL MATCH" in out and said(out) == f"ok   {path}  {line}", f"verify_site: the line is served as the registry needs it ({code}; {said(out)})")
        check(all(a.startswith("Mozilla/5.0") for a in site.agents if not a.startswith("Python-urllib")),
              "asked with an ordinary browser's User-Agent like every other file")
        for what, why, do, undo in (
                ("another type", "not text/plain", lambda: setattr(site, "txt_type", "application/octet-stream"), lambda: setattr(site, "txt_type", "text/plain")),
                ("another line", "not the repo's", lambda: site.tamper.update({name: (line[:-4] + "AAA=\n").encode()}), lambda: site.tamper.clear()),
                ("a page in its place", "not the registry's one line", lambda: site.tamper.update({name: b"<!doctype html>" * 400}), lambda: site.tamper.clear()),
                ("no rule", "answers 404, not 200", lambda: put(os.path.join(web, "_redirects"), rules),
                 lambda: put(os.path.join(web, "_redirects"), rules + " ".join(make_release.MCP_ROUTE) + "\n")),
                ("a redirect", "answers 301, not 200", lambda: put(os.path.join(web, "_redirects"), rules + f"{path} /{name} 301\n"),
                 lambda: put(os.path.join(web, "_redirects"), rules + " ".join(make_release.MCP_ROUTE) + "\n"))):
            do()
            code, out = vs()
            check(code == 1 and said(out).startswith("FAIL ") and why in said(out), f"verify_site: {what}: exit 1 ({said(out)[:160]})")
            undo()
        code, out = both(*args)
        check(code == 0 and f"removed {name}" in out and not os.path.exists(own)
              and name not in json.loads(get(os.path.join(web, "release.json")))["files"], "the next release without it: the file is gone")
        code, out = vs()
        check(code == 0 and "404" in said(out), f"and the address answers 404 again ({code}; {said(out)})")
    finally:
        site.close()


def test_verify_stored(root):
    with open(VECTORS, encoding="utf-8") as f:
        vec = json.load(f)["sections"]
    js, py = vec["js"], vec["py"]
    user, job, ck = js["keys"]["user"], js["keys"]["job"], bytes.fromhex(js["keys"]["ck"])
    check(verify_stored.read_recovery_code(js["recovery"]["code"]).hex() == js["keys"]["ak"],
          "recovery code -> account key (the page's vector)")
    check(verify_stored.read_recovery_code(js["recovery"]["code"].lower().replace("-", " ")).hex() == js["keys"]["ak"],
          "forgiving reading: lower case, spaces")
    try:
        verify_stored.read_recovery_code("W1" + js["recovery"]["code"][3:])
        check(False, "a slip in the code is refused")
    except verify_stored.Fail as e:
        check("bad_code" in str(e), "a slip in the code is refused")
    png = b"\x89PNG\r\n\x1a\n" + b"made-up picture " * 40
    title_enc = js["texts"][0]["enc"]
    detail = {"pages": [{"name": "001", "src": "001.png", "done": True, "units": [{"id": 1, "src": "見本", "tr": "sample"}]}]}
    manifest = {"v": 1, "title": "Made-up title", "files": [{"obj": "f001", "name": "made-up-name.png", "size": len(png)}]}
    c, i, u = f"ch/{user}/{job}/", f"in/{user}/{job}/", f"u/{user}/"
    wrapped = js["chapter_key"]["wrapped"]
    status = {"v": 1, "state": "done", "progress": None, "n_pages": 1, "n_done": 1, "note_code": "", "error_code": "",
              "rev": 3, "updated": 1795000000.5, "build": "c0ffee"}
    row = {"id": job, "title_enc": title_enc, "created": 1795000000, "options": {"src": "ja", "dst": "ko", "rtl": True,
           "font": "round", "size": 1.0}, "state": "done", "n_pages": 1, "n_done": 1, "error_code": "", "note_code": "",
           "reader": {"rtl": True, "strip": False}, "files": [{"obj": "f001", "size": len(png) + 36, "kind": "page"}],
           "started": 1795000010, "task_at": 1795000010, "held": False, "keyed": True,
           "seen": [{"h": "ab" * 16, "at": 1795000010}]}
    good = {
        i + "f001": crypt.encrypt_bytes(ck, png, job, "f001"),
        i + "manifest": crypt.encrypt_json(ck, manifest, job, "manifest"),
        c + "key.json": json.dumps(wrapped).encode(),
        c + "status.json": json.dumps(status).encode(),
        c + "meta.json": json.dumps({"title_enc": title_enc, "reader": {"rtl": True, "strip": False}}).encode(),
        c + "detail.enc": crypt.encrypt_json(ck, detail, job, "detail.enc"),
        c + "job.json": crypt.encrypt_json(ck, {"made": "up"}, job, "job.json"),
        c + "src/001.png": crypt.encrypt_bytes(ck, png, job, "src/001.png"),
        c + "out/001.png": crypt.encrypt_bytes(ck, png + b"lettered", job, "out/001.png"),
        c + "clean/001.png": crypt.encrypt_bytes(ck, png + b"clean", job, "clean/001.png"),
        u + "key.json": json.dumps({"v": 1, "id": wrapped["id"]}).encode(),
        u + "keybox.json": json.dumps({**js["keybox"]["box"], "id": wrapped["id"]}).encode(),
        u + "jobs.json": json.dumps([row]).encode(),
    }
    n = len(good)
    st = Stored(user, job, wrapped, dict(good))
    code_file, wrong_file = os.path.join(root, "code.txt"), os.path.join(root, "wrong.txt")
    put(code_file, js["recovery"]["code"] + "\n")
    put(wrong_file, py["recovery"]["code"])
    old_env = os.environ.get("WILLTOON_TOKEN")

    def again(key, data, why, want, with_code=False):
        """One object changed: exit 1 and the reason named; then put back."""
        st.objects[key] = data
        code, out = run(verify_stored.main, [st.url, job] + (["--code-file", code_file] if with_code else []))
        check(code == 1 and want in out and "ALL SEALED" not in out, f"{why}: exit 1 ({code}: {want!r})\n{out if code != 1 else ''}")
        st.objects[key] = good[key]
    try:
        os.environ.pop("WILLTOON_TOKEN", None)
        code, out = run(verify_stored.main, [st.url, job])
        check(code == 2, "no token: exit 2")
        os.environ["WILLTOON_TOKEN"] = "made-up-token"
        code, out = run(verify_stored.main, [st.url, job])
        check(code == 0 and f"the API lists {n} stored objects" in out and f"checked {n} of {n} stored objects" in out
              and "nothing was opened" in out and "ALL SEALED" not in out,
              f"without the code: every listed object checked, the count said, nothing opened ({code})\n{out}")
        check("ok   in/f001  sealed" in out and "ok   in/manifest  sealed" in out and "ok   ch/job.json  sealed" in out
              and "ok   ch/status.json  clear by the contract" in out and "ok   u/jobs.json  clear by the contract" in out
              and "ok   u/keybox.json  clear by the contract" in out, "the uploads, job.json and the account's files are checked")
        code, out = run(verify_stored.main, [st.url, job, "--code-file", code_file])
        check(code == 0 and f"checked {n} of {n} stored objects" in out and "ok   ch/out/001.png  sealed" in out
              and "ok   in/manifest  sealed" in out and "opens to PNG of" in out and "opens to JSON of" in out,
              f"with the code: every sealed object opened ({code})\n{out}")
        check("見本" not in out and "sample" not in out and "made-up picture" not in out and "made-up-token" not in out
              and "Made-up title" not in out and "made-up-name" not in out, "nothing of the content and not the token in the output")
        code, out = run(verify_stored.main, [st.url, job, "--code-file", wrong_file])
        check(code == 1 and "wrong_key" in out, "another account's code: exit 1, wrong_key")
        # the password: typed only, never an argument; it opens the key box, that the project's key
        box, word = js["keybox"]["box"], js["keybox"]["passphrase"]
        other = {**box, "id": "ab" * 8}
        asked, real = [], verify_stored.getpass.getpass

        def typed(p):
            def ask(prompt=""):
                asked.append(prompt)
                return p
            verify_stored.getpass.getpass = ask
            try:
                return run(verify_stored.main, [st.url, job, "--ask-password"])
            finally:
                verify_stored.getpass.getpass = real
        code, out = typed(word)
        check(code == 1 and "no password is set" in out, f"--ask-password without a password box: said so ({code})")
        for boxes, why in ((box, "the only box"), ({**other, "more": [box]}, "a second key's box beside another")):
            st.boxes = boxes
            code, out = typed(word)
            check(code == 0 and "opens your key box" in out and "opened with your password" in out and "opens to PNG of" in out
                  and word not in out, f"--ask-password, {why}: every sealed object opened, the password not printed ({code})\n{out if code else ''}")
        code, out = typed(word + "x")
        check(code == 1 and "this password does not open the key box" in out and "x" + word not in out, f"a wrong password: exit 1, said so ({code})")
        st.boxes = other
        code, out = typed(word)
        check(code == 1 and "not under your password" in out, f"a project of a browser with a key of its own: said so ({code})")
        st.boxes = {**box, "salt": "short"}
        code, out = typed(word)
        check(code == 1 and "not of format 1" in out, f"a damaged box: exit 1 ({code})")
        code, out = typed("")
        check(code == 2 and len(asked) == 7, f"nothing typed: exit 2 ({code}, asked {len(asked)} times)")
        for bad in (["--password", word], ["--ask-password", word], ["--ask-password", "--ask-code"]):
            try:
                code, out = run(verify_stored.main, [st.url, job, *bad])
            except SystemExit as e:
                code = e.code
            check(code == 2, f"{bad[0]} with {len(bad) - 1} more: refused, a password is never an argument ({code})")
        st.boxes = None
        again(c + "out/001.png", png, "a picture stored in the clear", "FAIL ch/out/001.png  readable PNG header", True)
        again(c + "out/001.png", b"WTN1" + os.urandom(60), "sealed-looking bytes that do not open", "does not open (auth)", True)
        again(c + "detail.enc", json.dumps(detail).encode(), "a clear detail", "FAIL ch/detail.enc  readable JSON header")
        again(i + "f001", png, "an upload stored in the clear", "FAIL in/f001  readable PNG header")
        again(c + "status.json", json.dumps({**status, "title": "Made-up"}).encode(), "a status.json with a title",
              "status.json with keys the contract does not name")
        again(c + "status.json", json.dumps({**status, "note_code": "Made up words"}).encode(), "a status.json with a sentence",
              "not a code word")
        # (a box-priced / Hy4 project's status.json, and a running task's, are clear by the contract;
        # a text or a count per page in them is not)
        three = {"app": 1, "agent": 0, "me": 0}
        bx = {"v": 1, "rd": {**three, "choose": 0}, "q": {**three, "choose": 0}, "qa": {"app": 0, "agent": 0, "me": 0, "choose": 0},
              "ok": three, "oka": {**three, "app": 0}, "n": three, "a": {**three, "app": 0}, "rf": 0,
              "hy4": {"rd": 1, "n": 1, "a": 0, "rf": 0}, "fix": {"r": 1, "p": 1, "b": 2}}
        from deploy import r2sync   # (the pipeline's own store check takes it, so the two checks agree)
        r2sync.check_status({**status, "bx": bx, "tr_hy4": 1})
        r2sync.check_status({**status, "state": "lettering", "bx": bx, "open": 1})
        for why, st_new in (("a box project's status", {**status, "bx": bx, "tr_hy4": 1}),
                            ("a running task's status", {**status, "state": "lettering", "bx": bx, "open": 1})):
            st.objects[c + "status.json"] = json.dumps(st_new).encode()
            code, out = run(verify_stored.main, [st.url, job])
            check(code == 0 and "ok   ch/status.json  clear by the contract" in out, f"{why}: clear by the contract ({code})\n{out}")
        st.objects[c + "status.json"] = good[c + "status.json"]
        again(c + "status.json", json.dumps({**status, "bx": {**bx, "rf": "Made up words"}}).encode(), "a bx with a sentence",
              "box numbers that are not project totals")
        again(c + "status.json", json.dumps({**status, "bx": {**bx, "n": {**three, "pages": [1, 2]}}}).encode(),
              "a bx with a count per page", "box numbers that are not project totals")
        again(c + "status.json", json.dumps({**status, "tr_hy4": "Made up"}).encode(), "a tr_hy4 with text",
              "a Hy4 count that is not a count of pages")
        again(c + "status.json", json.dumps({**status, "open": True}).encode(), "an open mark that is not 1",
              "an open mark that is not 1")
        again(c + "meta.json", json.dumps({"title_enc": "plain made-up title"}).encode(), "a meta.json with a clear title",
              "meta.json with a title that is not sealed")
        again(u + "jobs.json", json.dumps([{**row, "title": "Made-up"}]).encode(), "a jobs.json row with a title",
              "jobs.json with a row field the contract does not name")
        again(u + "jobs.json", json.dumps([{**row, "options": {**row["options"], "glossary": "made up words"}}]).encode(),
              "a jobs.json row with text in its options", "jobs.json with text in a row")
        again(u + "key.json", json.dumps({"v": 1, "id": wrapped["id"], "ak": "00" * 32}).encode(), "an account key.json with more",
              "holds more than the key's id")
        again(u + "key.json", json.dumps({"v": 1, "id": wrapped["id"], "nocode": "W1XX"}).encode(), "an account key.json with a word in its mark",
              "holds more than the key's id")
        first = {"v": 1, "id": wrapped["id"]}
        hexes = "0123456789abcdef"
        for more, right in (({"was": [hexes]}, True), ({"was": [hexes], "next": {"id": hexes, "by": hexes}}, True), ({"next": {"id": hexes}}, True),
                            ({"nocode": 1, "was": [hexes], "next": {"id": hexes}}, True), ({"nocode": 2}, False), ({"back": {}}, False),
                            ({"was": ["Made up words"]}, False), ({"was": hexes}, False), ({"was": []}, False), ({"was": [hexes] * 101}, False),
                            ({"next": {"id": hexes, "ak": "00" * 32}}, False), ({"next": {"id": "Made up words"}}, False),
                            ({"next": {"id": hexes, "by": "Made up words"}}, False), ({"next": {"by": hexes}}, False), ({"next": {}}, False),
                            ({"next": None}, False), ({"next": hexes}, False)):
            line = verify_stored.clear_problem("u", "key.json", {**first, **more})
            check((line == "") is right, f"verify_stored: an account key.json with {json.dumps(more)[:60]}: {'taken' if right else 'refused'}")
        again(u + "keybox.json", json.dumps({**js["keybox"]["box"], "passphrase_hint": "x"}).encode(), "a key box with more",
              "not a key box of format 1")
        again(u + "keybox.json", json.dumps({**js["keybox"]["box"], "more": [{**js["keybox"]["box"], "ak": "00" * 32}]}).encode(),
              "a second key box with more", "not a key box of format 1")
        for more, right in ((7, True), (8, True), (15, True), (16, False)):
            one = js["keybox"]["box"]
            line = verify_stored.clear_problem("u", "keybox.json", {**one, "more": [one] * more})
            check((line == "") is right, f"verify_stored: {more + 1} key boxes: {'taken' if right else 'too many'}")
        check(verify_stored.clear_problem("u", "keybox.json", None) == "", "verify_stored: a removed password (null) is taken")
        again(c + "key.json", json.dumps({**wrapped, "ck": "00" * 32}).encode(), "a project key.json with a clear key",
              "not the wrapped form")
        st.objects[c + "trans/001.txt"] = b"made-up translated line"
        code, out = run(verify_stored.main, [st.url, job])
        check(code == 1 and f"checked {n + 1} of {n + 1}" in out and "FAIL ch/trans/001.txt" in out and "made-up translated" not in out,
              "an extra clear object the contract does not name: exit 1, named, its content not printed")
        del st.objects[c + "trans/001.txt"]
        st.relink[c + "out/001.png"] = c + "src/001.png"
        code, out = run(verify_stored.main, [st.url, job])
        check(code == 1 and "FAIL ch/out/001.png  its link points to another object" in out, "a link to another object: exit 1")
        st.relink = {}
        st.size_lie[c + "src/001.png"] = 5
        code, out = run(verify_stored.main, [st.url, job])
        check(code == 1 and "the list says 5" in out, "a size other than the listed one: exit 1")
        st.size_lie = {}
        st.omit = {c + "key.json"}
        code, out = run(verify_stored.main, [st.url, job])
        check(code == 1 and "does not name the project's key.json" in out, "a list without the project's key.json: exit 1")
        st.omit = {c + "detail.enc"}
        code, out = run(verify_stored.main, [st.url, job])
        check(code == 1 and "leaves out detail.enc" in out, "a list that leaves out detail.enc: exit 1")
        st.omit = set()
        code, out = run(verify_stored.main, [st.url, job])
        check(code == 0, "all put back: exit 0")
        check("not covered: objects the API leaves out of its list" in out, "the output says what the list cannot show")
    finally:
        st.close()
        if old_env is None:
            os.environ.pop("WILLTOON_TOKEN", None)
        else:
            os.environ["WILLTOON_TOKEN"] = old_env
    for data, ok in ((b"", False), (b"WTN1" + b"\0" * 32, True), (b"WTN1" + b"\0" * 20, False), (b"%PDF-1.7" + b"\0" * 40, False)):
        check((verify_stored.sealed_shape(data) == "") == ok, f"sealed_shape of {data[:8]!r}… ({len(data)} bytes)")


# ---------------------------------------------------------------- the Korean terms page's seller box
# made-up values (an "&" for the HTML-escaped form, Hangul for the JSON-escaped and decomposed forms)
SELLER = {"name": "ZZ가상 대표", "address": "ZZ가상시 표본구 1 & 2", "phone": "000-1111-2222"}
SELLER_BOX = ('<details id="seller" data-seller-api="{api}"><summary><b>사업자 정보</b></summary>\n<ul><li>상호: 가상 상호\n'
              '</li><li>대표자: <span data-seller="name"></span>\n</li><li>주소: <span data-seller="address"></span>\n'
              '</li><li>전화번호: <span data-seller="phone"></span>\n</li></ul>\n</details>\n')
PRIVATE = {"Cache-Control": "no-store", "X-Robots-Tag": "noindex, nofollow, noarchive, nosnippet"}
# the Korean front page's line: the same details, the business name and the registration number
FRONT = {"front": True, "business": "ZZ가상상회", "name": SELLER["name"], "reg_no": "000-22-33333", "address": SELLER["address"], "phone": SELLER["phone"]}
FRONT_DIV = '<div class="seller-line" id="seller-line" data-seller-line data-seller-api="{api}" hidden>{text}</div>'


def make_front(web, api=API, text="", line=True):
    put(os.path.join(web, "ko", "index.html"), "<!doctype html>\n<html><head><title>made-up front page</title></head><body>\n<footer>\n"
        + (FRONT_DIV.format(api=api, text=text) + "\n" if line else "") + "</footer>\n</body></html>\n")


def worker_front(site, status=200, obj=None, headers=None, said=None):
    """GET /api/seller?at=front as the Worker answers it (off by default), and what /api/info says of it (`said`)."""
    body = obj if obj is not None else {"front": False} if status == 200 else {"error": "not set up", "code": "seller_unset"}

    def answer(origin):
        if origin != site.url:
            return 403, {"error": "refused", "code": "origin_refused"}, dict(PRIVATE)
        return status, body, {**PRIVATE, "Access-Control-Allow-Origin": origin} if headers is None else headers
    site.seller_front = answer
    on = body.get("front") is True if said is None else said
    site.info["features"].pop("seller_front", None)
    if on:
        site.info["features"]["seller_front"] = True


def make_terms(web, api=API, fill=None, drop=None):
    box = SELLER_BOX.format(api=api)
    if fill:
        box = box.replace(f'<span data-seller="{fill[0]}"></span>', f'<span data-seller="{fill[0]}">{fill[1]}</span>')
    if drop:
        box = box.replace(f'<span data-seller="{drop}"></span>', "")
    put(os.path.join(web, "legal", "terms.html"), "<!doctype html>\n<html><head><title>made-up terms</title></head><body>\n"
        + box + "</body></html>\n")


def worker_seller(site, status=200, obj=None, headers=None, bare=403):
    """The seller route as deploy/worker/src/seller.js answers it (the site's Origin only), with one part changed."""
    def answer(origin):
        if origin != site.url:
            return bare, ({"error": "refused", "code": "origin_refused"} if bare != 200 else SELLER), dict(PRIVATE)
        h = {**PRIVATE, "Access-Control-Allow-Origin": origin} if headers is None else headers
        body = obj if obj is not None else (SELLER if status == 200 else {"error": "not set up", "code": "seller_unset"})
        return status, body, h
    site.seller = answer


def test_seller_front(root):
    """The Korean front page's bottom line (ko/index.html [data-seller-line], web/seller_line.js): never filled in a file."""
    repo_web = os.path.join(HERE, "..", "web")
    bad, api = make_release.seller_line(repo_web, make_release.served_files(repo_web))
    check(bad == [] and api == "", f"the repo's ko/index.html: the seller line is there, empty, its API address blank as kept ({bad}, {api!r})")

    web = os.path.join(root, "front", "web")
    make_site(web)
    make_terms(web)
    make_front(web)
    base = ["--web", web, "--commit", "c0ffee", "--made", "2026-12-22T00:00:00Z"]
    hosts = ["--api", API, "--signin", SIGNIN, "--storage", STORAGE, "--no-relay"]
    code, out = run(make_release.main, base + hosts)
    check(code == 0 and "seller line names" not in out, f"a deployment release with the empty line naming --api ({code}: {out.strip()[-160:]})")
    make_front(web, text="대표자 " + SELLER["name"])
    for extra in ([], hosts, hosts + ["--allow-blanks"]):
        code, out = run(make_release.main, base + extra)
        check(code == 2 and "ko/index.html: the seller line holds text" in out and SELLER["name"] not in out,
              f"refused, any release (extra {extra[-1:] or 'none'}): text in the line, the value not printed ({code})")
    make_front(web, api="")
    code, out = run(make_release.main, base)
    check(code == 0, f"a release without hosts: the line's blank API address is fine ({code}: {out.strip()[-160:]})")
    code, out = run(make_release.main, base + hosts)
    check(code == 2 and "ko/index.html" in out and "RUNBOOK.md P1" in out, f"refused, a deployment release: the line names no API ({code}: {out.strip()[:200]})")
    code, out = run(make_release.main, base + hosts + ["--allow-blanks"])
    check(code == 0 and "ko/index.html's seller line names 'no API', not --api" in out, f"--allow-blanks: through, with a note ({code})")
    make_front(web, line=False)
    check(make_release.seller_line(web, make_release.served_files(web)) == ([], None), "a front page without the line: nothing to check")
    make_front(web)

    # verify_site, the function itself on what a site served and a made-up Worker
    site = Site(web)
    origin = site.url
    try:
        def seen(served=None, said=None, **kw):
            worker_seller(site)
            worker_front(site, said=said, **kw)
            lines = []
            page = {"ko/index.html": FRONT_DIV.format(api=origin, text="").encode(), "legal/terms.html": FRONT["reg_no"].encode(), **(served or {})}
            out = io.StringIO()
            with contextlib.redirect_stdout(out):
                verify_site.check_seller_front(origin, origin, None, site.info, page, lambda ok, w, d="": lines.append((bool(ok), w, d)), origin)
            text = out.getvalue() + repr(lines)
            check(not any(v in text for k, v in FRONT.items() if k != "front"), "no value in any line")
            return lines
        fails = lambda ls: [w for ok, w, d in ls if not ok]   # noqa: E731
        ls = seen()
        check(fails(ls) == [] and any("200, off" in d for ok, w, d in ls) and site.front_origins[-1:] == [origin],
              f"real payments off: {{front: false}}, no value, asked with the site's Origin ({ls})")
        ls = seen(obj=dict(FRONT))
        check(fails(ls) == [] and any("on, with the five details (not printed)" in d for ok, w, d in ls)
              and any(w == "seller registration number in served files" for ok, w, d in ls), f"real payments on: all five; the number in the terms page alone ({ls})")
        for kw, want, why in (
            (dict(obj={**FRONT, "reg_no": ""}), ["seller api/seller?at=front"], "on, a value empty"),
            (dict(obj={**FRONT, "front": False}), ["seller api/seller?at=front"], "off, but with the values in the answer"),
            (dict(status=503), ["seller api/seller?at=front"], "503 seller_unset"),
            (dict(obj=dict(SELLER)), ["seller api/seller?at=front"], "a Worker from before the line"),
            (dict(obj=dict(FRONT), said=False), ["seller line and api/info"], "on, but /api/info does not say so"),
            (dict(said=True), ["seller line and api/info"], "off, but /api/info says on"),
            (dict(headers={"Access-Control-Allow-Origin": origin}), ["seller api/seller?at=front headers"], "no no-store, no noindex"),
            (dict(obj=dict(FRONT), served={"ko/faq.html": b"no. 0002233333"}), ["seller registration number in served files"], "the number in another page"),
            (dict(served={"ko/index.html": FRONT_DIV.format(api="https://other.example.test", text="").encode()}), ["seller line api address"], "another API"),
            (dict(served={"ko/index.html": FRONT_DIV.format(api=origin, text="x").encode()}), ["seller line in the file"], "text in the file"),
        ):
            ls = seen(**kw)
            check(fails(ls) == want, f"found: {why} ({fails(ls)})")
        check(any("W3a" in d for ok, w, d in seen(status=503)), "the 503 names the step to take (W3a)")
        n = len(site.front_origins)
        check(seen(served={"ko/index.html": b"<p>no line</p>"}) == [] and len(site.front_origins) == n, "a front page without the line: nothing asked, nothing checked")
    finally:
        site.close()


def test_seller(root):
    # the repo itself: no served file of web/ holds a seller blank or a filled seller span (the values have
    # no place in a served file; the live check below greps what the Worker answers), and the box is in the terms page
    # (a repository that withholds the terms page, deploy/withheld.json "served": its box is checked where it is kept)
    repo = os.path.join(HERE, "..")
    held_file = os.path.join(repo, "deploy", "withheld.json")
    held = "web/legal/terms.html" in json.loads(get(held_file)).get("served", {}) if os.path.isfile(held_file) else False
    f = os.path.join(repo, "web")
    bad, box_api = make_release.seller_box(f, make_release.served_files(f))
    check(bad == [], f"the repo's web/: no seller blank, no filled seller span ({bad})")
    if not held:
        check(box_api == "", f"the repo's terms page has the seller box, its API address blank as kept ({box_api!r})")
    terms_file = os.path.join(repo, "web", "legal", "terms.html")
    if held:
        print("SKIP: the terms page is withheld from this repository (deploy/withheld.json): its seller box is checked "
              "where the page is kept")
    elif not os.path.isfile(terms_file):   # (a tree from make_service.build() alone has no deploy/withheld.json yet)
        check(False, "the repo's web/legal/terms.html: missing, and deploy/withheld.json does not list it as withheld "
              "(a service tree is make_service's whole tree: make_tree(), --check or --out, never build() alone)")
    else:
        terms = get(terms_file).decode()
        check(all(f'<span data-seller="{k}"></span>' in terms for k in make_release.SELLER_FIELDS)
              and not any(b in terms for b in make_release.SELLER_BLANKS) and "../security.js" in terms,
              "the repo's terms page: three empty seller spans, no {{OPERATOR_NAME}} / {{ADDRESS}} / {{PHONE}}, "
              "security.js loaded")

    # make_release
    web = os.path.join(root, "seller", "web")
    make_site(web)
    make_terms(web)
    base = ["--web", web, "--commit", "c0ffee", "--made", "2026-12-17T00:00:00Z"]
    hosts = ["--api", API, "--signin", SIGNIN, "--storage", STORAGE, "--no-relay"]
    code, out = run(make_release.main, base + hosts)
    check(code == 0 and "legal/terms.html" in json.loads(get(os.path.join(web, "release.json")))["files"],
          f"a deployment release with the empty box naming --api: exit 0 ({code}: {out.strip()[-160:]})")
    for k in make_release.SELLER_FIELDS:
        make_terms(web, fill=(k, SELLER[k]))
        for extra in ([], hosts, hosts + ["--allow-blanks"]):
            code, out = run(make_release.main, base + extra)
            check(code == 2 and f'"{k}" holds text' in out and not any(v in out for v in SELLER.values()),
                  f"refused, any release (extra {extra[-1:] or 'none'}): text in the box's {k} span; the refusal names "
                  f"the span, never the value ({code})")
    make_terms(web, drop="phone")
    code, out = run(make_release.main, base)
    check(code == 2 and 'no <span data-seller="phone">' in out, f"refused: the box without its phone span ({code})")
    make_terms(web, api="")
    code, out = run(make_release.main, base)
    check(code == 0, f"a release without hosts: the box's blank API address is fine ({code})")
    code, out = run(make_release.main, base + hosts)
    check(code == 2 and "data-seller-api" in out and "RUNBOOK.md P1" in out,
          f"refused, a deployment release: the box names no API ({code}: {out.strip()[:160]})")
    code, out = run(make_release.main, base + hosts + ["--allow-blanks"])
    check(code == 0 and "seller box names 'no API', not --api" in out, f"--allow-blanks (rehearsals): through, with a note ({code})")
    make_terms(web, api="https://other.example.test")
    code, out = run(make_release.main, base + hosts)
    check(code == 2 and "'https://other.example.test'" in out, f"refused: the box names another API than --api ({code})")
    make_terms(web)
    for rel, blank in (("llms.txt", "{{OPERATOR_NAME}}"), ("legal/p.html", "{{ADDRESS}}"), ("data.json", "{{PHONE}}")):
        p = os.path.join(web, *rel.split("/"))
        old = get(p) if os.path.exists(p) else None
        put(p, (old or b"") + f"\nmade-up {blank} line\n".encode())
        code, out = run(make_release.main, base)
        check(code == 2 and rel in out and blank in out and "W3a" in out,
              f"refused, any release: {blank} in a served file ({rel}) would put the value in a page ({code})")
        if old is None:
            os.remove(p)
        else:
            put(p, old)
    code, out = run(make_release.main, base + hosts)
    check(code == 0, f"the deployment release again ({code}: {out.strip()[-160:]})")

    # verify_site step 8 against a made-up site and its Worker's seller route
    served = os.path.join(root, "seller", "served")
    shutil.copytree(web, served)
    site = Site(served)
    site.robots_api = "User-agent: *\nDisallow: /\n"
    worker_seller(site)
    vs = lambda: run(verify_site.main, [site.url, "--web", web, "--api", site.url])   # noqa: E731
    try:
        code, out = vs()
        check(code == 0 and "ALL MATCH" in out, f"the seller box's site and route: exit 0 ({code})\n{out[-1500:]}")
        for want in ("ok   seller box api address", "ok   seller api/seller  200 with the name, address and phone (not printed)",
                     "ok   seller api/seller Cache-Control", "ok   seller api/seller X-Robots-Tag", "ok   seller api/seller CORS",
                     "ok   seller api/seller without an Origin", "ok   api robots.txt", "ok   seller values in served files"):
            check(want in out, f"printed: {want!r}")
        check(not any(v in out for v in SELLER.values()) and not any(v in out for v in ("000-1111", "ZZ가상")),
              "no value (nor a piece of one) in any printed line")
        check(site.seller_origins[-2:] == [site.url, None], f"asked once as the page does, once without an Origin ({site.seller_origins[-2:]})")
        cases = (
            (dict(status=503), "FAIL seller api/seller  503 seller_unset: the Worker's secrets", "the secrets not put: 503 seller_unset"),
            (dict(headers={"X-Robots-Tag": PRIVATE["X-Robots-Tag"], "Access-Control-Allow-Origin": site.url}),
             "FAIL seller api/seller Cache-Control", "no Cache-Control: no-store"),
            (dict(headers={"Cache-Control": "no-store", "Access-Control-Allow-Origin": site.url}),
             "FAIL seller api/seller X-Robots-Tag", "no X-Robots-Tag"),
            (dict(headers={**PRIVATE, "Access-Control-Allow-Origin": "*"}), "FAIL seller api/seller CORS", "CORS for every origin"),
            (dict(bare=200), "FAIL seller api/seller without an Origin  200", "answers a request without an Origin"),
            (dict(obj={"name": SELLER["name"], "address": "", "phone": SELLER["phone"]}), "FAIL seller api/seller  200 without",
             "an empty value in the answer"),
        )
        for kw, want, why in cases:
            worker_seller(site, **kw)
            code, out = vs()
            check(code == 1 and want in out and not any(v in out for v in SELLER.values()), f"exit 1: {why} ({code})")
        worker_seller(site)
        for robots, why in ((None, "no robots.txt on the API host"), ("User-agent: *\nAllow: /\n", "a robots.txt that allows")):
            site.robots_api = robots
            code, out = vs()
            check(code == 1 and "FAIL api robots.txt" in out, f"exit 1: {why} ({code})")
        site.robots_api = "User-agent: *\nDisallow: /\n"
        # a served file holding a value (as the page would show it): named, the value not printed
        idx = get(os.path.join(served, "index.html"))
        site.tamper["index.html"] = idx + f"<p>{SELLER['address'].replace('&', '&amp;')}</p>".encode()
        code, out = vs()
        check(code == 1 and "FAIL seller values in served files  held by: index.html" in out
              and not any(v in out for v in SELLER.values()), f"exit 1: the HTML-escaped address in index.html, named ({code})")
        site.tamper.clear()
        site.tamper["legal/terms.html"] = get(os.path.join(served, "legal", "terms.html")).replace(API.encode(), b"https://other.example.test")
        code, out = vs()
        check(code == 1 and "FAIL seller box api address  legal/terms.html asks https://other.example.test" in out,
              f"exit 1: the box asks another API than the page's ({code})")
        site.tamper.clear()
    finally:
        site.close()

    # the grep's forms, directly: escaped, \\u-escaped, decomposed, the phone's digits; file names only
    forms = {"raw.txt": SELLER["name"].encode(), "html.html": b"<p>" + SELLER["address"].replace("&", "&amp;").encode() + b"</p>",
             "ld.json": json.dumps({"n": SELLER["name"]}).encode(), "nfd.txt": unicodedata.normalize("NFD", SELLER["name"]).encode(),
             "digits.txt": b"call 00011112222", "clean.txt": b"nothing here"}
    held = verify_site.files_holding(forms, list(SELLER.values()))
    check(held == ["digits.txt", "html.html", "ld.json", "nfd.txt", "raw.txt"], f"the grep finds every form, not the clean file ({held})")
    lines = []
    verify_site.check_seller("http://127.0.0.1:9", "", None, {"index.html": b"<p>x</p>"}, lambda ok, w, d="": lines.append(w), "http://x")
    check(lines == [], "a release without the terms page: an info line, no check")


def test_release_source(root):
    """--source-repo (/ --source-app / --source-tag): release.json "source", checked first; the tag is
    the release commit's (release-<its first 7 letters>), one per release."""
    web = os.path.join(root, "src_case", "web")
    make_site(web)
    args = ["--web", web, "--commit", "c0ffee1", "--made", "2026-11-24T00:00:00Z"]
    repo, app = "https://github.com/made-up/service", "https://github.com/made-up/app"
    for extra, want in ((["--source-tag", "release-c0ffee1"], "need --source-repo"), (["--source-app", app], "need --source-repo"),
                        (["--source-repo", repo + ".git"], "--source-repo must be"),
                        (["--source-repo", "https://gitlab.example.test/a/b"], "--source-repo must be"),
                        (["--source-repo", repo, "--source-tag", "release 1"], "--source-tag must be a plain tag name"),
                        (["--source-repo", repo, "--source-tag", "_x"], "--source-tag must be a plain tag name"),
                        (["--source-repo", repo, "--source-tag", "a..b"], "--source-tag must be a plain tag name"),
                        (["--source-repo", repo, "--source-tag", "release-1"], "--source-tag must be release-c0ffee1 ("),
                        (["--source-repo", repo, "--source-tag", "release-c0ffee"], "--source-tag must be release-c0ffee1 ("),
                        (["--source-repo", repo, "--source-app", "https://github.com/x"], "--source-app must be"),
                        (["--source-repo", repo, "--commit", "c0ffee1-dirty"], "needs a committed copy (this one is c0ffee1-dirty"),
                        (["--source-repo", repo, "--commit", "uncommitted"], "needs a committed copy (this one is uncommitted"),
                        (["--source-repo", repo, "--commit", "c0ffee"], "needs a committed copy")):
        code, out = run(make_release.main, args + extra)
        check(code == 2 and want in out and not os.path.exists(os.path.join(web, "release.json")),
              f"refused, nothing written: {extra} ({code}: {out.strip()[:120]})")
    code, out = run(make_release.main, args)
    rel = json.loads(get(os.path.join(web, "release.json")))
    check(code == 0 and "source" not in rel, "no source without the flags")
    src = ["--source-repo", repo, "--source-app", app]
    code, out = run(make_release.main, args + src + ["--check"])
    check(code == 1 and "stale: release.json" in out, "--check with a source the release does not name: stale")
    code, out = run(make_release.main, args + src)
    rel = json.loads(get(os.path.join(web, "release.json")))
    want = {"repo": repo, "tag": "release-c0ffee1", "app": app}
    check(code == 0 and rel["source"] == want and rel["commit"] == "c0ffee1"
          and f"source {repo} tag release-c0ffee1" in out,
          f"release.json names the source, the tag written from the commit ({code}: {out[-200:]})")
    code, out = run(make_release.main, args + src + ["--source-tag", "release-c0ffee1", "--check"])
    check(code == 0 and "is up to date" in out, "--check with the same source (the tag repeated): up to date")
    code, out = run(make_release.main, args[:2] + ["--commit", "0123456789abcdef0123456789abcdef01234567"] + args[4:] + src)
    check(code == 0 and json.loads(get(os.path.join(web, "release.json")))["source"]["tag"] == "release-0123456",
          "another release commit of the same files (a fill-only release): its own tag")
    code, out = run(make_release.main, args + ["--source-repo", repo])
    check(code == 0 and json.loads(get(os.path.join(web, "release.json")))["source"] == {"repo": repo, "tag": "release-c0ffee1"},
          "without --source-app: no app")
    check(make_release.source_tag("c0ffee1") == "release-c0ffee1" and make_release.source_tag("C0FFEE1") == ""
          and make_release.source_tag("c0ffee1-dirty") == "" and make_release.source_tag("") == "",
          "source_tag: a plain sha only")


def main():
    root = tmp_root("release_")
    web = test_make_release(root)
    test_release_source(root)
    test_opening_soon(root)
    test_packs_later(root)
    test_make_release_dirty(root)
    test_pin(root)
    test_verify_site(root, web)
    test_hosted_page(root)
    test_mcp_registry(root)
    test_verify_stored(root)
    test_key_boxes(root)
    test_stored_rows(root)
    test_seller(root)
    test_seller_front(root)
    check.done()


if __name__ == "__main__":
    main()
