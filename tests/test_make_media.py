# SPDX-License-Identifier: AGPL-3.0-only
"""The samples' pictures from a second host (a Cloudflare Pages project, <project>.pages.dev): deploy/make_media.py
(the folder it builds from web/showcase/: every picture meta.json lists, byte for byte; its _headers, HSTS included;
media.json;
--check; refusals), deploy/make_release.py --media (img-src, release.json "origins".media, the page's
<meta name="willtoon-media"> must name it, only a pages.dev address; without it the release is as before) and
deploy/verify_site.py's reading of those origins (with and without "media") and its step 11 (check_media: the host
serves this release's pictures, against a stand-in for its fetch). The page's side (web/sample_boot.js: the pictures
from that host, crossorigin, the fallbacks to the site) is checked in a browser by tests/ui_media_host.js.
Made-up files only. No network.
Usage: <python> tests/test_make_media.py"""
import contextlib
import hashlib
import io
import json
import os
import sys

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..")))
from deploy import make_media, make_release, verify_site  # noqa: E402
from tests.fake_llm import Check, tmp_root  # noqa: E402

check = Check()
REPO = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
API, SIGNIN, STORAGE = "https://api.example.test", "https://signin.example.test", "https://acct.storage.example.test"
MEDIA = "https://media-check.pages.dev"


def put(path, data):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "wb") as f:
        f.write(data.encode("utf-8") if isinstance(data, str) else data)


def get(path):
    with open(path, "rb") as f:
        return f.read()


def run(fn, argv):
    out = io.StringIO()
    with contextlib.redirect_stdout(out), contextlib.redirect_stderr(out):
        code = fn(argv)
    return code, out.getvalue()


def sha(b):
    return hashlib.sha256(b).hexdigest()


def make_showcase(web):
    """Two made-up sample folders, one with a translation into zh-hans (a language with a script tag)."""
    index = {"v": 2, "samples": [{"id": "s1-ko", "dir": "s1", "src": "en", "dst": "ko"},
                                 {"id": "s1-ja", "dir": "s1", "src": "en", "dst": "ja"},
                                 {"id": "s2-zh-hans", "dir": "s2", "src": "ja", "dst": "zh-hans"}]}
    put(os.path.join(web, "showcase", "index.json"), json.dumps(index))
    for d, rels in (("s1", ["src/001.webp", "out/ko/001.webp", "out/ja/001.webp", "thumb.webp"]),
                    ("s2", ["src/001.webp", "src/002.webp", "out/zh-hans/001.webp", "out/zh-hans/002.webp", "thumb.webp"])):
        files = {}
        for rel in rels:
            data = f"RIFF made-up {d} {rel}".encode()
            put(os.path.join(web, "showcase", d, rel), data)
            files[rel] = sha(data)
        put(os.path.join(web, "showcase", d, "lines", "ko.json"), '{"lines": []}')
        files["lines/ko.json"] = sha(b'{"lines": []}')
        put(os.path.join(web, "showcase", d, "meta.json"), json.dumps({"v": 1, "id": d, "files": files}))


def test_make_media(root):
    web = os.path.join(root, "web")
    make_showcase(web)
    out = os.path.join(root, "media")
    code, text = run(make_media.main, ["--web", web, "--out", out, "--check"])
    check(code == 1 and "(no folder)" in text, f"--check before the first build: not up to date ({code})")
    code, text = run(make_media.main, ["--web", web, "--out", out])
    check(code == 0 and "wrote 9 pictures" in text, f"the first build writes the 9 pictures ({code}: {text.strip()[:120]})")
    have = sorted(os.path.relpath(os.path.join(r, n), out).replace(os.sep, "/") for r, _, ns in os.walk(out) for n in ns)
    want = sorted(["_headers", "media.json"] + [f"showcase/s1/{r}" for r in ("src/001.webp", "out/ko/001.webp", "out/ja/001.webp", "thumb.webp")]
                  + [f"showcase/s2/{r}" for r in ("src/001.webp", "src/002.webp", "out/zh-hans/001.webp", "out/zh-hans/002.webp", "thumb.webp")])
    check(have == want, f"the folder holds the pictures only (no index.json, meta.json, lines/), _headers and media.json: {have}")
    check(all(get(os.path.join(out, r)) == get(os.path.join(web, r)) for r in want if r.startswith("showcase/")),
          "every picture byte for byte as in web/showcase/")
    man = json.loads(get(os.path.join(out, "media.json")))
    check(man["v"] == 1 and set(man["files"]) == {r for r in want if r.startswith("showcase/")}
          and all(man["files"][r] == sha(get(os.path.join(out, r))) for r in man["files"]), "media.json lists each picture's sha256")
    hdr = get(os.path.join(out, "_headers")).decode()
    rules = verify_site.header_rules(hdr)
    hv = lambda p, name: dict((k.lower(), v) for k, v in verify_site.headers_for(rules, p)).get(name)   # noqa: E731
    check(all(hv(p, "access-control-allow-origin") == "*" and hv(p, "x-content-type-options") == "nosniff"
              and hv(p, "x-robots-tag") == "noindex" for p in ("/showcase/s1/src/001.webp", "/showcase/s2/thumb.webp", "/media.json")),
          "_headers: every file with Access-Control-Allow-Origin *, nosniff, noindex")
    check(all(hv(p, "strict-transport-security") == "max-age=31536000" == verify_site.MEDIA_HSTS
              for p in ("/showcase/s1/src/001.webp", "/showcase/s1/out/ko/001.webp", "/showcase/s2/thumb.webp", "/media.json"))
          and "\n  Strict-Transport-Security: max-age=31536000\n" in hdr.split("\n/*\n", 1)[1].split("\n\n", 1)[0] + "\n"
          and "includeSubDomains" not in hdr and "preload" not in hdr
          and sum(1 for k, _ in verify_site.headers_for(rules, "/showcase/s1/src/001.webp") if k.lower() == "strict-transport-security") == 1,
          "_headers: every file HTTPS only for a year (Strict-Transport-Security max-age=31536000 under /*, once; this host only, "
          "no preload), the value verify_site's media check asks for")
    check(all(hv(p, "cache-control") == "public, max-age=3600"
              for p in ("/showcase/s1/src/001.webp", "/showcase/s1/out/ko/001.webp", "/showcase/s2/out/zh-hans/002.webp")),
          "_headers: the pictures under src/ and out/ kept an hour, as the site keeps them (never immutable: the host "
          "ignores ?v= and is deployed apart from the site)")
    check("immutable" not in hdr, "_headers: nothing immutable")
    check(hv("/showcase/s1/thumb.webp", "cache-control") is None and hv("/media.json", "cache-control") is None,
          "_headers: thumb.webp and media.json keep Pages' default (no ?v= on them)")
    check(all(sum(1 for k, _ in verify_site.headers_for(rules, p) if k.lower() == "cache-control") <= 1
              for p in ("/showcase/s1/src/001.webp", "/showcase/s1/out/ko/001.webp")), "no path gets two Cache-Control values")
    code, text = run(make_media.main, ["--web", web, "--out", out, "--check"])
    check(code == 0 and "is up to date" in text, f"--check after the build: up to date ({code})")
    # a picture changed in web/ (packed again, meta.json updated): stale until built again; an old picture is removed
    data = b"RIFF made-up s1 src/001.webp v2"
    put(os.path.join(web, "showcase", "s1", "src", "001.webp"), data)
    meta = json.loads(get(os.path.join(web, "showcase", "s1", "meta.json")))
    meta["files"]["src/001.webp"] = sha(data)
    put(os.path.join(web, "showcase", "s1", "meta.json"), json.dumps(meta))
    put(os.path.join(out, "showcase", "s9", "src", "001.webp"), b"left over")
    code, text = run(make_media.main, ["--web", web, "--out", out, "--check"])
    check(code == 1 and "stale: showcase/s1/src/001.webp" in text and "stale: media.json" in text and "stale: showcase/s9/src/001.webp" in text,
          f"--check: a changed picture, the list and a left-over file are named ({text.strip()[:160]})")
    code, text = run(make_media.main, ["--web", web, "--out", out])
    check(code == 0 and get(os.path.join(out, "showcase", "s1", "src", "001.webp")) == data
          and not os.path.exists(os.path.join(out, "showcase", "s9")), "built again: the new picture, the left-over gone")
    # refusals: a picture that is not the one meta.json names; a folder this script did not make; an odd folder name
    put(os.path.join(web, "showcase", "s2", "out", "zh-hans", "002.webp"), b"changed without packing")
    code, text = run(make_media.main, ["--web", web, "--out", out])
    check(code == 2 and "s2/out/zh-hans/002.webp" in text and "not the file meta.json names" in text,
          f"refused: a picture whose sha256 differs from meta.json ({text.strip()[:120]})")
    put(os.path.join(web, "showcase", "s2", "out", "zh-hans", "002.webp"), b"RIFF made-up s2 out/zh-hans/002.webp")
    other = os.path.join(root, "other")
    put(os.path.join(other, "keep.txt"), "someone's file")
    code, text = run(make_media.main, ["--web", web, "--out", other])
    check(code == 2 and "did not write" in text and os.path.exists(os.path.join(other, "keep.txt")),
          "refused: an --out folder with files this script did not write (nothing deleted)")
    idx = json.loads(get(os.path.join(web, "showcase", "index.json")))
    idx["samples"].append({"id": "x", "dir": "../web", "src": "en", "dst": "ko"})
    put(os.path.join(web, "showcase", "index.json"), json.dumps(idx))
    code, text = run(make_media.main, ["--web", web, "--out", out])
    check(code == 2 and "not a plain folder name" in text, "refused: a sample folder that is no plain name (../)")


def test_release_media(root):
    web = os.path.join(root, "site")
    put(os.path.join(web, "index.html"), f'<!doctype html>\n<meta name="transapp-api" content="{API}">\n'
        '<meta name="willtoon-media" content="">\n<p>Made-up test page</p>\n')
    put(os.path.join(web, "pipeline_keys.json"), json.dumps({"v": 1, "keys": []}))
    hosts = ["--web", web, "--api", API, "--signin", SIGNIN, "--storage", STORAGE, "--no-relay", "--allow-empty-keys",
             "--allow-blanks", "--commit", "c0ffee", "--made", "2026-12-19T00:00:00Z"]
    # the repo form: the placeholder kept in img-src
    code, text = run(make_release.main, ["--web", web, "--allow-empty-keys", "--commit", "c0ffee", "--made", "2026-12-19T00:00:00Z"])
    hdr = get(os.path.join(web, "_headers")).decode()
    check(code == 0 and "img-src 'self' blob: data: {{MEDIA_ORIGIN}};" in hdr, f"repo form: img-src keeps {{{{MEDIA_ORIGIN}}}} ({code})")
    # a release without --media: as before (img-src 'self' only, no "media" in origins)
    code, text = run(make_release.main, hosts)
    hdr = get(os.path.join(web, "_headers")).decode()
    rel = json.loads(get(os.path.join(web, "release.json")))
    check(code == 0 and "img-src 'self' blob: data:;" in hdr and "MEDIA" not in hdr.split("/*", 1)[1]
          and rel["origins"] == {"api": API, "signin": SIGNIN, "storage": STORAGE, "relay": ""},
          f"without --media: img-src 'self' blob: data:, release.json origins without media (as before) ({code}: {text.strip()[-100:]})")
    check(verify_site.release_origins(rel) == rel["origins"], "verify_site reads origins without media (a release made before)")
    # --media while the page names none: refused (the policy would allow a host the page never asks)
    code, text = run(make_release.main, hosts + ["--media", MEDIA])
    check(code == 2 and 'willtoon-media' in text, f"refused: --media while index.html's meta is empty ({text.strip()[:120]})")
    put(os.path.join(web, "index.html"), get(os.path.join(web, "index.html")).decode()
        .replace('<meta name="willtoon-media" content="">', f'<meta name="willtoon-media" content="{MEDIA}">'))
    code, text = run(make_release.main, hosts)
    check(code == 2 and "willtoon-media" in text, f"refused: the meta names a host but no --media is given ({text.strip()[:120]})")
    for bad in ("http://media-check.pages.dev", "https://media.example.test", "https://media-check.pages.dev/", "https://a.b.pages.dev",
                "https://-x.pages.dev"):
        code, text = run(make_release.main, hosts + ["--media", bad])
        check(code == 2 and "--media must be" in text, f"refused: --media {bad}")
    code, text = run(make_release.main, hosts + ["--media", MEDIA])
    hdr = get(os.path.join(web, "_headers")).decode()
    rel = json.loads(get(os.path.join(web, "release.json")))
    check(code == 0 and f"img-src 'self' blob: data: {MEDIA};" in hdr and f"connect-src 'self' {API} {SIGNIN} {STORAGE};" in hdr,
          f"with --media: img-src names the second host, connect-src unchanged ({code}: {text.strip()[-100:]})")
    check(rel["origins"] == {"api": API, "signin": SIGNIN, "storage": STORAGE, "relay": "", "media": MEDIA},
          "release.json origins name media")
    got = verify_site.release_origins(rel)
    check(got == rel["origins"], "verify_site reads origins with media")
    csp = [v for k, v in verify_site.headers_for(verify_site.header_rules(hdr), "/") if k.lower() == "content-security-policy"][0]
    tmpl = [v for k, v in verify_site.headers_for(verify_site.header_rules(make_release.TEMPLATE), "/") if k.lower() == "content-security-policy"][0]
    check(verify_site.norm(verify_site.fill(tmpl.replace("{{STYLE_HASHES}}", ""), got)) == verify_site.norm(csp),
          "verify_site fills {{MEDIA_ORIGIN}} as make_release wrote it (served policy compared exactly)")
    check(verify_site.release_origins({"origins": {**rel["origins"], "media": "https://media.example.test"}}) is None
          and verify_site.release_origins({"origins": {**rel["origins"], "other": "x"}}) is None,
          "verify_site refuses a media origin that is no pages.dev address, and any other key")
    # the hosted form, as the site is: web/.assetsignore keeps index.html off the site and web/_redirects serves
    # site.html (made from it) at /. The meta is checked all the same (index.html is in no served list), and in site.html
    hweb = os.path.join(root, "hsite")
    put(os.path.join(hweb, "index.html"), get(os.path.join(web, "index.html")))   # (its meta names MEDIA)
    put(os.path.join(hweb, "pipeline_keys.json"), json.dumps({"v": 1, "keys": []}))
    put(os.path.join(hweb, ".assetsignore"), ".*\n/index.html\n")
    put(os.path.join(hweb, "_redirects"), "/index.html / 301\n/site / 301\n/ /site 200\n")
    hhosts = [hweb if a == web else a for a in hosts]
    other = "https://other-check.pages.dev"
    code, text = run(make_release.main, hhosts + ["--media", other])
    check(code == 2 and "willtoon-media" in text and MEDIA in text and not os.path.exists(os.path.join(hweb, "site.html")),
          f"hosted form: refused: the meta names {MEDIA}, --media {other} (nothing written) ({code}: {text.strip()[:120]})")
    code, text = run(make_release.main, hhosts)
    check(code == 2 and "willtoon-media" in text, f"hosted form: refused: the meta names a host but no --media ({text.strip()[:120]})")
    code, text = run(make_release.main, hhosts + ["--media", MEDIA])
    site = get(os.path.join(hweb, "site.html")).decode() if os.path.exists(os.path.join(hweb, "site.html")) else ""
    rel = json.loads(get(os.path.join(hweb, "release.json"))) if os.path.exists(os.path.join(hweb, "release.json")) else {}
    hdr = get(os.path.join(hweb, "_headers")).decode() if os.path.exists(os.path.join(hweb, "_headers")) else ""
    check(code == 0 and f'<meta name="willtoon-media" content="{MEDIA}">' in site and "site.html" in rel.get("files", {})
          and "index.html" not in rel.get("files", {}) and rel.get("origins", {}).get("media") == MEDIA
          and f"img-src 'self' blob: data: {MEDIA};" in hdr,
          f"hosted form, --media = the meta: site.html (served at /) names it, release.json origins and img-src too ({code}: {text.strip()[-100:]})")
    put(os.path.join(hweb, "site.html"), site.replace(MEDIA, other))   # (a made page edited by hand: made again)
    code, _ = run(make_release.main, hhosts + ["--media", MEDIA])
    check(code == 0 and f'content="{MEDIA}"' in get(os.path.join(hweb, "site.html")).decode(),
          "hosted form: site.html is made again from index.html (a hand edit of the made page does not last)")


def test_verify_media(root):
    """verify_site step 11 against a made-up second host: the folder deploy/make_media.py built, served by a stand-in
    for verify_site.fetch (no network)."""
    web, out = os.path.join(root, "vweb"), os.path.join(root, "vmedia")
    make_showcase(web)
    build = lambda: run(make_media.main, ["--web", web, "--out", out])[0]   # noqa: E731
    check(build() == 0, "verify_site: the second host's folder built")
    # release.json "files": every file under web/ with its sha256
    files = {os.path.relpath(os.path.join(r, n), web).replace(os.sep, "/"): sha(get(os.path.join(r, n)))
             for r, _, ns in os.walk(web) for n in ns}
    origins = {"api": API, "signin": SIGNIN, "storage": STORAGE, "relay": "", "media": MEDIA}
    cors = {"on": True}
    hsts = {"on": True}

    def fake_fetch(url, accept="*/*", extra=None):
        # as Pages answers: the headers the folder's own _headers gives that path (a header switched off is left out)
        if not url.startswith(MEDIA + "/"):
            raise OSError("not the second host")
        rel = url[len(MEDIA) + 1:]
        p = os.path.join(out, rel)
        if not os.path.isfile(p):
            raise OSError("404")
        h = dict(verify_site.headers_for(verify_site.header_rules(get(os.path.join(out, "_headers")).decode()), "/" + rel))
        if not cors["on"]:
            h.pop("Access-Control-Allow-Origin", None)
        if not hsts["on"]:
            h.pop("Strict-Transport-Security", None)
        return get(p), h

    def lines(o=origins):
        got, text = [], io.StringIO()
        with contextlib.redirect_stdout(text):
            verify_site.check_media(o, files, lambda ok, what, detail="": got.append((ok, what, detail)))
        return got, text.getvalue()

    oks = lambda got: [(ok, w) for ok, w, _ in got]   # noqa: E731
    real = verify_site.fetch
    verify_site.fetch = fake_fetch
    try:
        got, _ = lines()
        check(oks(got) == [(True, "media host list"), (True, "media host pictures"), (True, "media host CORS"),
                           (True, "media host HSTS")]
              and "9 sample pictures" in got[0][2], f"verify_site: the host serves this release's 9 pictures: all ok ({got})")
        check(lines({**origins, "media": ""})[0] == [] and lines(None)[0] == [],
              "verify_site: a release without a second host (or without origins): no media check")
        # an older deployment there: one picture with other bytes, its list with the old hash
        old = b"RIFF an older s1 src/001.webp"
        put(os.path.join(out, "showcase", "s1", "src", "001.webp"), old)
        man = json.loads(get(os.path.join(out, "media.json")))
        man["files"]["showcase/s1/src/001.webp"] = sha(old)
        put(os.path.join(out, "media.json"), json.dumps(man))
        got, _ = lines()
        check(oks(got) == [(False, "media host list"), (False, "media host pictures"), (True, "media host CORS"),
                           (True, "media host HSTS")]
              and "1 of this release's 9" in got[0][2] and "showcase/s1/src/001.webp" in got[1][2],
              f"verify_site: an older picture there FAILS, named ({got[:2]})")
        # a picture missing there; a picture there the release does not list (named, not failed)
        check(build() == 0, "verify_site: built again")
        os.remove(os.path.join(out, "showcase", "s2", "thumb.webp"))
        put(os.path.join(out, "showcase", "s9", "src", "001.webp"), b"RIFF left over")
        man = json.loads(get(os.path.join(out, "media.json")))
        man["files"]["showcase/s9/src/001.webp"] = sha(b"RIFF left over")
        put(os.path.join(out, "media.json"), json.dumps(man))
        got, text = lines()
        check(oks(got) == [(True, "media host list"), (False, "media host pictures"), (True, "media host CORS"),
                           (True, "media host HSTS")]
              and "showcase/s2/thumb.webp (not served" in got[1][2] and "1 pictures there that this release does not list" in text,
              f"verify_site: a picture not served FAILS; one the release does not list is named only ({got[1]}; {text.strip()[:100]})")
        # no Access-Control-Allow-Origin; media.json not readable
        check(build() == 0, "verify_site: built again (2)")
        cors["on"] = False
        got, _ = lines()
        check(oks(got)[2:] == [(False, "media host CORS"), (True, "media host HSTS")] and "9 without" in got[2][2],
              f"verify_site: pictures without Access-Control-Allow-Origin: * FAIL ({got[2]})")
        cors["on"] = True
        # a folder made before the HSTS line (an older make_media.py): the pictures still match, the HSTS line FAILS
        hsts["on"] = False
        got, _ = lines()
        check(oks(got) == [(True, "media host list"), (True, "media host pictures"), (True, "media host CORS"),
                           (False, "media host HSTS")]
              and "9 without Strict-Transport-Security: max-age=31536000" in got[3][2] and "showcase/" in got[3][2],
              f"verify_site: pictures without Strict-Transport-Security max-age=31536000 FAIL, the first named ({got[3]})")
        hsts["on"] = True
        hdr_path = os.path.join(out, "_headers")
        keep = get(hdr_path)
        put(hdr_path, keep.decode().replace("max-age=31536000", "max-age=31536000; includeSubDomains; preload"))
        got, _ = lines()
        check(oks(got)[3] == (False, "media host HSTS"),
              f"verify_site: another HSTS value there (subdomains, preload) FAILS too ({got[3]})")
        put(hdr_path, keep)
        os.remove(os.path.join(out, "media.json"))
        got, _ = lines()
        check(oks(got) == [(False, "media host")] and "cannot read" in got[0][2], f"verify_site: no media.json there: FAIL ({got})")
    finally:
        verify_site.fetch = real


def main():
    root = tmp_root("media_")
    test_make_media(root)
    test_release_media(root)
    test_verify_media(root)
    check.done()


if __name__ == "__main__":
    main()
