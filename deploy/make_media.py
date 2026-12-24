# SPDX-License-Identifier: AGPL-3.0-only
"""Build the folder a second host serves the samples' pictures from: a Cloudflare Pages project (<project>.pages.dev).

Why a second host: Cloudflare picks the data centre that answers a visitor by the visitor's network, and for this site's
own host (a Free plan zone) the largest Korean network, KT, reaches Los Angeles or Seattle: about 130 - 170 ms each way,
0.5 - 1.1 s for a small file; SK Broadband / LG U+ reach Tokyo, Osaka or Hong Kong. On the same KT, SK and LG lines a
pages.dev address answered from Seoul; Taiwanese networks reach the site's own host in San Jose (about 170 - 200 ms to
the first byte), a pages.dev address in Taipei or Kaohsiung (about 40 ms once it holds the picture) (measured 2026-12-19
with Globalping probes; Cloudflare's own words: "The visitor's Internet service provider (ISP) decides which Cloudflare
data center receives the request", "The set of data centers that can serve a given domain varies between Cloudflare
customers", developers.cloudflare.com/support/troubleshooting/general-troubleshooting/geographic-traffic-routing/, read
2026-12-19). Nothing in Cloudflare's documents promises that pages.dev keeps this routing: the page falls back to its
own host by itself (web/sample_boot.js). The page uses this host only in a browser set to Korea's or Taiwan's time
zone: elsewhere the site's own host answers from nearby already (measured from the US, Europe and Japan: this host is
no faster there, needs a connection of its own, and its first answer for a picture after a deploy is about 0.2 s
slower: it fetches the file first; later, a city that has not asked for it yet answers about 40 ms slower than one that
has).

What it writes into --out (a folder this script made before, or a new / empty one):
- showcase/<folder>/src/NNN.webp, out/<lang>/NNN.webp, thumb.webp: every picture the sample folders' meta.json "files"
  list (web/showcase/index.json names the folders), byte for byte, each checked against its sha256 there;
- _headers (Cloudflare Pages reads it and never serves it): every file with Access-Control-Allow-Origin: * (the page
  asks with crossorigin="anonymous", so a canvas that draws a picture can still read it), nosniff, noindex (the
  pictures' own address for search stays the site's), HTTPS only for a year (Strict-Transport-Security max-age=31536000,
  as the app's site: this host only, no preload; pages.dev is HTTPS-only in browsers anyway); the pictures under src/
  and out/ kept an hour, as the site keeps them (the page asks for each with "?v=" and the start of its sha256:
  web/showcase.js scPicUrl). An hour, not a year "immutable": Pages answers by path and ignores "?v=", and this host is
  deployed apart from the site, so a page of a new release can meet this host's old deployment and get an old picture
  under the new address (a missing one is a 404 with no-store, which the page answers by taking the picture from the
  site); that copy is asked for again within the hour. thumb.webp has no "?v=" and keeps Pages' default (revalidated).
  Deploy this folder BEFORE the site's release.
- media.json: {"v": 1, "files": {"<path>": "<sha256 hex>"}}, what this folder serves (served too: anyone can compare).
Nothing of the samples' text (index.json, meta.json, lines/) goes here: the page reads those from its own host only.

Deploy (a Pages project of its own; no DNS; wrangler 4.167 run by a coding agent makes a NEW project a Workers one
instead, unless "create" is given --force, once: then every later command runs on Pages):
  wrangler pages project create <project> --production-branch main
  wrangler pages deploy <out> --project-name <project> --branch main
then web/index.html <meta name="willtoon-media" content="https://<project>.pages.dev"> and make_release.py
--media https://<project>.pages.dev (the page's Content-Security-Policy img-src names it).
Usage: python3 deploy/make_media.py --out <folder> [--web web] [--check]
"""
import argparse
import hashlib
import json
import os
import re
import shutil
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
WEB = os.path.join(os.path.dirname(HERE), "web")
MANIFEST = "media.json"
PICTURE = re.compile(r"(?:src/[0-9]{3}|out/[a-z]{2,3}(?:-[a-z0-9]{2,8})?/[0-9]{3}|thumb)\.webp")
FOLDER = re.compile(r"[a-z0-9][a-z0-9_-]{0,63}")
HEADERS = """\
# Written by deploy/make_media.py; never edit by hand. Cloudflare Pages custom headers
# (developers.cloudflare.com/pages/configuration/headers/, read 2026-12-19): a request matching several rules gets all
# their headers; a header given twice is joined with a comma, so no two rules here set the same one.
/*
  Access-Control-Allow-Origin: *
  X-Content-Type-Options: nosniff
  X-Robots-Tag: noindex
  Referrer-Policy: no-referrer
  Strict-Transport-Security: max-age=31536000

/showcase/:d/out/:l/:f
  Cache-Control: public, max-age=3600

/showcase/:d/src/:f
  Cache-Control: public, max-age=3600
"""


class MediaError(Exception):
    pass


def sha256_file(path):
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for chunk in iter(lambda: f.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest()


def pictures(web):
    """-> {"showcase/<folder>/<rel>": (source path, sha256)} for every picture the samples' meta.json files list."""
    sc = os.path.join(web, "showcase")
    try:
        index = json.load(open(os.path.join(sc, "index.json"), encoding="utf-8"))
    except (OSError, ValueError) as e:
        raise MediaError(f"web/showcase/index.json: {e}")
    out = {}
    for d in sorted({s.get("dir") for s in index.get("samples", [])}):
        if not isinstance(d, str) or not FOLDER.fullmatch(d):
            raise MediaError(f"web/showcase/index.json: a sample folder {d!r} is not a plain folder name")
        try:
            files = json.load(open(os.path.join(sc, d, "meta.json"), encoding="utf-8")).get("files", {})
        except (OSError, ValueError) as e:
            raise MediaError(f"web/showcase/{d}/meta.json: {e}")
        for rel, h in sorted(files.items()):
            if not rel.endswith(".webp"):
                continue
            if not PICTURE.fullmatch(rel) or not isinstance(h, str) or not re.fullmatch(r"[0-9a-f]{64}", h):
                raise MediaError(f"web/showcase/{d}/meta.json: an unexpected picture entry {rel!r}")
            src = os.path.join(sc, d, rel)
            if not os.path.isfile(src) or sha256_file(src) != h:
                raise MediaError(f"web/showcase/{d}/{rel}: missing, or not the file meta.json names (pack it again: "
                                 f"tools/showcase_pack.py)")
            out[f"showcase/{d}/{rel}"] = (src, h)
    if not out:
        raise MediaError("no sample pictures in web/showcase/")
    return out


def manifest(pics):
    return (json.dumps({"v": 1, "files": {k: h for k, (_, h) in pics.items()}}, indent=1) + "\n").encode("utf-8")


def stale(out, pics):
    """What --out lacks or holds differently ([] = up to date)."""
    bad = []
    for rel, data in (("_headers", HEADERS.encode("utf-8")), (MANIFEST, manifest(pics))):
        p = os.path.join(out, rel)
        if not os.path.isfile(p) or open(p, "rb").read() != data:
            bad.append(rel)
    for rel, (_, h) in pics.items():
        p = os.path.join(out, rel)
        if not os.path.isfile(p) or sha256_file(p) != h:
            bad.append(rel)
    have = set()
    for root, _, names in os.walk(out):
        for n in names:
            have.add(os.path.relpath(os.path.join(root, n), out).replace(os.sep, "/"))
    bad += sorted(have - set(pics) - {"_headers", MANIFEST})   # (left over from an older build: not served any more)
    return bad


def build(out, pics):
    if os.path.exists(out):
        if not os.path.isdir(out):
            raise MediaError(f"--out {out} is not a folder")
        if os.listdir(out) and not os.path.isfile(os.path.join(out, MANIFEST)):
            raise MediaError(f"--out {out} holds files this script did not write (no {MANIFEST}): give a new folder")
        shutil.rmtree(os.path.join(out, "showcase"), ignore_errors=True)   # (only our own folder: no leftovers)
    os.makedirs(out, exist_ok=True)
    for rel, (src, _) in pics.items():
        dst = os.path.join(out, rel)
        os.makedirs(os.path.dirname(dst), exist_ok=True)
        shutil.copyfile(src, dst)
    with open(os.path.join(out, "_headers"), "wb") as f:
        f.write(HEADERS.encode("utf-8"))
    with open(os.path.join(out, MANIFEST), "wb") as f:
        f.write(manifest(pics))


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    ap.add_argument("--out", required=True, help="the folder to deploy as the Pages project")
    ap.add_argument("--web", default=WEB)
    ap.add_argument("--check", action="store_true", help="only say whether --out is up to date (exit 1 if not)")
    a = ap.parse_args(argv)
    out = os.path.abspath(a.out)
    try:
        pics = pictures(os.path.abspath(a.web))
        if a.check:
            bad = stale(out, pics) if os.path.isdir(out) else ["(no folder)"]
            for rel in bad:
                print("stale: " + rel)
            print("media folder " + ("is up to date" if not bad else "is NOT up to date"))
            return 1 if bad else 0
        build(out, pics)
    except MediaError as e:
        print("make_media: " + str(e), file=sys.stderr)
        return 2
    size = sum(os.path.getsize(src) for src, _ in pics.values())
    print(f"wrote {len(pics)} pictures ({size / 1e6:.1f} MB), _headers and {MANIFEST} into {out}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
