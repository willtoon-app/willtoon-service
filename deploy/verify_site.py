# SPDX-License-Identifier: AGPL-3.0-only
"""Check that a Willtoon site serves exactly the files of the public repo (deploy/PRIVACY_DESIGN.md §7a).

Usage (Python 3.8+, standard library only, no account):
  python deploy/verify_site.py <site address> [<git tag or commit>] [--web DIR] [--api ADDRESS]

1. Downloads <site>/release.json (the list made by deploy/make_release.py: commit, file -> SHA-256, deployed origins).
2. Downloads every file it lists and compares it byte for byte with this checkout's web/<file>, or, with a tag or commit,
   with `git show <tag>:web/<file>` (run inside a clone of the repo). Also: every file of web/ that the list leaves out
   (but those web/.assetsignore keeps off the site). The page served at / is site.html: deploy/make_release.py makes
   it and its joined files (bundle-*.js / .css) from index.html and the files it names; they must be exactly that.
   A served page that the repo lists in deploy/withheld.json "served" (the hosted service's public repository leaves
   out the terms page, which holds the seller's registration number) is not compared with the repo: its bytes must
   have release.json's hash, and it is named as withheld with its reason. Only the legal pages (legal/*.html) may be
   withheld, and only in a repository that pins the release (step 10).
3. Checks the integrity="sha384-…" attribute of every <script src> and <link rel="stylesheet"> of each served HTML
   file against the bytes the site serves for it (this guards against a changed script file only: the HTML that carries
   the attribute comes from the same site).
4. Checks the response headers of the front page and of every HTML page of the release against web/_headers, with the
   deployed origins of release.json "origins" written in exactly (no placeholder accepts another host).
5. Asks the API the page uses (the front page's <meta name="transapp-api">, else release.json's api origin) for
   GET /api/info and checks that the GPU job's key it names (features.crypto.pipeline) is one of the keys the release
   pins in pipeline_keys.json, with the same public point: the page seals tasks only to a pinned key; and that its
   features.opening_soon and release.json's "opening_soon" agree (both on or both off: RUNBOOK §6a).
6. Fetches every font /api/info's "faces" names from the API Worker's /fonts/<file> as the page does (with the site's
   Origin; no redirect followed: the Worker streams the font itself), and fails with the list of every name that does
   not answer 200 with bytes and the site's CORS (Access-Control-Allow-Origin). A redirect to the store fails: the
   browser would reach the store as `Origin: null`, which the store's rule does not allow. The page's @font-face loads
   the shipped lettering faces from there; nothing else in the deploy checks them.
7. Compares release.json's "packs_later" (deploy/make_release.py --packs-later: the pages say that no credit pack is on
   sale yet) with the packs /api/info offers (features.pay): pages that say so and packs on sale do not go together.
8. The Korean terms page's seller box (legal/terms.html #seller): the operator's name, address and phone are Worker
   secrets the box asks GET /api/seller for when opened, never in a served file. Its data-seller-api must be the page's
   API; GET /api/seller with the site's Origin must answer 200 with the three values (never printed), no-store,
   X-Robots-Tag noindex and the site's CORS, and 403 without an Origin; the API host's /robots.txt must disallow
   everything; no served file may hold any of the values it answered (raw, HTML- or JSON-escaped: file names only).
   A 503 seller_unset = the secrets are not put yet (deploy/RUNBOOK.md W3a; no new release needed).
   The Korean front page's seller line (ko/index.html, web/seller_line.js): empty in the file, its data-seller-api the
   page's API; GET /api/seller?at=front must answer {front: false} and no value while real payments are off, else the
   five details (never printed), as /api/info features.seller_front says; the registration number in no served file but
   the terms page.
9. With a tag or commit: the release must be of it. A release.json with "source" {repo, tag} (deploy/make_release.py
   --source-repo: the hosted service's public repository, whose tags hold each release's files, one tag per release,
   release-<the release commit's first 7 letters>) must
   name a tag that is the same commit as the one given, in this clone; an older release.json without it must name
   the given commit itself ("commit").
10. A repository that keeps each release's own release.json under git (the hosted service's; the app's ignores it):
   the site's release.json must be that one (the same commit, origins, source and every file's hash, so the repo pins
   the withheld pages' hashes too); else FAIL, naming the files whose hash differs. A repository that withholds pages
   of a folder but keeps no release.json for it: FAIL (the withheld pages' hashes would come from the site alone).
11. A release whose "origins" name the samples' pictures' second host ("media", deploy/make_media.py; the page asks it
   for the samples' pictures): that host must serve every sample picture of this release with release.json's hash (an
   older deployment there would show an older picture under this release's address): its media.json lists each with
   that hash, and each picture fetched from it has that hash, Access-Control-Allow-Origin: * (the page asks with
   crossorigin="anonymous") and Strict-Transport-Security: max-age=31536000 (make_media.py's _headers). Pictures it
   keeps that this release does not list are named, not failed.
12. The address where the MCP Registry reads the line that proves the domain (/.well-known/mcp-registry-auth): when
   release.json lists its file (make_release.py --mcp-registry), it must answer what the registry needs (200 without a
   redirect, plain text, the repo's one line); else 404.
Requests look like an ordinary browser's (its User-Agent, Accept and compression headers; no cookies).
Prints one line per check and exits 0 only if everything matches.

What a pass covers: the responses this run received, at this moment, on this computer. What it cannot cover: the
Worker's code (only its /api/info answer is seen), what other clients or other moments are served, the storage's rules
(lifetimes, access), the Worker's and the host's log settings, and the GPU image (release.json "gpu_image" says what can
be said).
"""
import argparse
import base64
import gzip
import hashlib
import html as htmlmod
import json
import os
import re
import subprocess
import sys
import unicodedata
import urllib.error
import urllib.parse
import urllib.request
import zlib

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.dirname(HERE)
sys.path.insert(0, HERE)
import make_release  # noqa: E402  (next to this file: how a release makes the page served at /, and .assetsignore)

NOT_SERVED = {"_headers", "_redirects", "release.json"}
PIPELINE_KEYS = "pipeline_keys.json"
WITHHELD = "deploy/withheld.json"   # served pages the public repository leaves out (tools/make_service.py)
WITHHELD_ONLY = "legal/"   # the only pages it may leave out: the legal ones (the seller's details)
TIMEOUT = 30
# an ordinary desktop browser's request headers: the site cannot tell this check from a visitor by them
UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"
BROWSER = {"User-Agent": UA, "Accept-Language": "en-US,en;q=0.9", "Accept-Encoding": "gzip, deflate"}
ACCEPT_PAGE = "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8"
HTTPS_ORIGIN = r"https://[A-Za-z0-9.-]+(?::[0-9]{1,5})?"
WSS_ORIGIN = r"wss://[A-Za-z0-9.-]+(?::[0-9]{1,5})?"
ORIGIN_KEYS = {"api": "{{API_ORIGIN}}", "signin": "{{SIGNIN_ORIGIN}}", "storage": "{{STORAGE_ORIGIN}}",
               "relay": "{{RELAY_ORIGIN}}", "media": "{{MEDIA_ORIGIN}}"}
MEDIA_KEY = "media"   # optional in release.json "origins" (make_release.py --media): absent = the pictures from the site
MEDIA_ORIGIN = r"https://[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.pages\.dev"
MEDIA_MANIFEST = "media.json"   # deploy/make_media.py MANIFEST: {"v": 1, "files": {"<path>": "<sha256 hex>"}}
MEDIA_HSTS = "max-age=31536000"   # deploy/make_media.py HEADERS /*: HTTPS only for a year, this host only, no preload
# a sample picture as deploy/make_media.py takes it (its FOLDER + PICTURE), as a path under web/
MEDIA_PICTURE = re.compile(r"showcase/[a-z0-9][a-z0-9_-]{0,63}/(?:src/[0-9]{3}|out/[a-z]{2,3}(?:-[a-z0-9]{2,8})?/[0-9]{3}"
                           r"|thumb)\.webp")
P256_P = 2 ** 256 - 2 ** 224 + 2 ** 192 + 2 ** 96 - 1
P256_B = 0x5ac635d8aa3a93e7b3ebbd55769886bc651d06b0cc53b0f63bce3c3e27d2604b
COVERS = ("what this pass covers: the responses this run received, now, on this computer (files, headers, /api/info, "
          "the fonts /api/info names, /api/seller and the API's robots.txt).")
CANNOT = ("what it cannot cover: the Worker's code, what other clients or other moments are served, the storage's "
          "rules and its objects other than the fonts, log settings, and the GPU image.")


class SameOrigin(urllib.request.HTTPRedirectHandler):
    """Follow redirects only on the same site (the site sends /x.html -> /x and /x/index.html -> /x/ with 307:
    Workers static assets, html_handling "auto-trailing-slash"); never to another host."""
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        a, b = urllib.parse.urlsplit(req.full_url), urllib.parse.urlsplit(newurl)
        if (a.scheme, a.netloc) != (b.scheme, b.netloc):
            raise urllib.error.HTTPError(newurl, code, "redirect to another host", headers, fp)
        return super().redirect_request(req, fp, code, msg, headers, newurl)


OPENER = urllib.request.build_opener(SameOrigin)


class NoRedirect(urllib.request.HTTPRedirectHandler):
    """Follow no redirect: the answer itself is checked (a 3xx comes back as HTTPError with its code and Location)."""
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


OPENER_NO_REDIRECT = urllib.request.build_opener(NoRedirect)
# /fonts/<file> is read off the API's host, as the page's @font-face does: the Worker answers it itself (index.js
# fontResponse). No redirect is followed: an older Worker's 302 to the store is the failure the browser meets (a
# redirected CORS request reaches the store as `Origin: null`). Only a GET of a public font file is sent, with an
# ordinary browser's headers and the site's Origin.
FONT_OPENER = OPENER_NO_REDIRECT


def fetch(url, accept="*/*", extra=None):
    """-> (bytes as stored, headers). A browser's headers, no cookies, no credentials; gzip / deflate undone here."""
    req = urllib.request.Request(url, headers={**BROWSER, "Accept": accept, **(extra or {})})
    with OPENER.open(req, timeout=TIMEOUT) as r:
        body, enc = r.read(), (r.headers.get("Content-Encoding") or "").strip().lower()
        if enc == "gzip":
            body = gzip.decompress(body)
        elif enc == "deflate":
            try:
                body = zlib.decompress(body)
            except zlib.error:
                body = zlib.decompress(body, -zlib.MAX_WBITS)
        elif enc not in ("", "identity"):
            raise OSError(f"unasked content encoding {enc}")
        return body, r.headers


class Source:
    """The repo's side: this checkout's web/ folder, or a git tag / commit of the repo around it."""
    def __init__(self, web, rev=""):
        self.web, self.rev = os.path.abspath(web), rev
        self.repo = os.path.dirname(self.web)
        self.folder = os.path.basename(self.web)   # "web": the folder's name in the repo

    def _git(self, *args):
        return subprocess.run(["git", "-C", self.repo, *args], capture_output=True, check=True).stdout

    def commit(self):
        try:
            return self._git("rev-parse", (self.rev or "HEAD") + "^{commit}").decode().strip()
        except (OSError, subprocess.CalledProcessError):
            return ""

    def tracked_release(self):
        """-> bytes of <folder>/release.json as the repo keeps it under git (at the rev, else at the working copy when git
        tracks it), or None: a repository that publishes its releases keeps each one's release.json (the hosted
        service's); one that makes them locally ignores it (the app's), and then there is nothing to compare."""
        rel = f"{self.folder}/release.json"
        try:
            if self.rev:
                return self._git("show", f"{self.rev}:{rel}")
            self._git("ls-files", "--error-unmatch", "--", rel)
        except (OSError, subprocess.CalledProcessError):
            return None
        p = os.path.join(self.web, "release.json")
        if not os.path.isfile(p):
            return None
        with open(p, "rb") as f:
            return f.read()

    def read(self, rel):
        """-> bytes of <folder>/<rel>, or None if the repo has no such file."""
        if self.rev:
            try:
                return self._git("show", f"{self.rev}:{self.folder}/{rel}")
            except (OSError, subprocess.CalledProcessError):
                return None
        p = os.path.join(self.web, *rel.split("/"))
        if not os.path.isfile(p):
            return None
        with open(p, "rb") as f:
            return f.read()

    def withheld(self):
        """{path under the folder: why} of the served pages deploy/withheld.json lists as left out of the repo; {}
        when the repo has no such list. ValueError for a list that is not one."""
        if self.rev:
            try:
                data = self._git("show", f"{self.rev}:{WITHHELD}")
            except (OSError, subprocess.CalledProcessError):
                return {}
        else:
            p = os.path.join(self.repo, *WITHHELD.split("/"))
            if not os.path.isfile(p):
                return {}
            with open(p, "rb") as f:
                data = f.read()
        obj = json.loads(data)   # (a file that is not JSON: ValueError)
        served = obj.get("served") if isinstance(obj, dict) else None
        if not isinstance(served, dict) or obj.get("v") != 1 or not all(isinstance(v, str) for v in served.values()):
            raise ValueError(f"{WITHHELD}: not a list of withheld files")
        pre = self.folder + "/"
        return {k[len(pre):]: v for k, v in served.items() if isinstance(k, str) and k.startswith(pre)}

    def ignored(self):
        """The files the folder's .assetsignore keeps off the site besides the dot files (make_release.ReleaseError for
        a rule deploy/make_release.py does not read)."""
        data = self.read(".assetsignore")
        return make_release.assets_ignored_text(data.decode("utf-8"), self.folder) if data is not None else set()

    def files(self):
        """Every file of the folder the site would serve."""
        ignored = self.ignored()
        if self.rev:
            pre = self.folder + "/"
            out = self._git("ls-tree", "-r", "--name-only", self.rev, "--", pre).decode("utf-8").splitlines()
            rels = [p[len(pre):] for p in out if p.startswith(pre)]
        else:
            rels = []
            for d, dirs, fs in os.walk(self.web):
                dirs[:] = [x for x in dirs if not x.startswith(".")]
                rels += [os.path.relpath(os.path.join(d, f), self.web).replace(os.sep, "/") for f in fs]
        return sorted(r for r in rels if r not in NOT_SERVED and r not in ignored
                      and not any(p.startswith(".") for p in r.split("/")))


def page_url(site, rel):
    if rel == make_release.HOSTED_PAGE:   # served at / (web/_redirects); its own address leads there
        return site + "/"
    return site + "/" + urllib.parse.quote(rel)


# ---------------------------------------------------------------- the integrity attributes of an HTML file
TAG = re.compile(r"<(script|link|meta)\b([^>]*)>", re.I)
ATTR = re.compile(r"""([A-Za-z_:][-A-Za-z0-9_:.]*)(?:\s*=\s*("[^"]*"|'[^']*'|[^\s"'>]+))?""")
COMMENT = re.compile(r"<!--.*?-->", re.S)


def tags(html):
    """-> [(tag name, {attribute: value})] of the script / link / meta tags outside comments."""
    out = []
    for m in TAG.finditer(COMMENT.sub("", html)):
        attrs = {}
        for a in ATTR.finditer(m.group(2)):
            v = a.group(2) or ""
            attrs[a.group(1).lower()] = v[1:-1] if v[:1] in "\"'" else v
        out.append((m.group(1).lower(), attrs))
    return out


def refs(html):
    """-> [(tag, reference, integrity or "")] of the script / style-sheet tags outside comments."""
    out = []
    for tag, attrs in tags(html):
        if tag == "script" and attrs.get("src"):
            out.append(("script", attrs["src"], attrs.get("integrity", "")))
        elif tag == "link" and "stylesheet" in attrs.get("rel", "").lower().split() and attrs.get("href"):
            out.append(("link", attrs["href"], attrs.get("integrity", "")))
    return out


def meta(html, name):
    """The content of <meta name="…"> (outside comments), or ""."""
    for tag, attrs in tags(html):
        if tag == "meta" and attrs.get("name", "").lower() == name:
            return attrs.get("content", "").strip()
    return ""


def integrity_ok(integrity, data):
    """True if one of the attribute's sha256/384/512 hashes matches the bytes (what a browser does)."""
    for tok in integrity.split():
        algo, _, b64 = tok.partition("-")
        algo = algo.lower()
        if algo in ("sha256", "sha384", "sha512"):
            if base64.b64encode(hashlib.new(algo, data).digest()).decode() == b64.split("?")[0]:
                return True
    return False


# ---------------------------------------------------------------- the headers
def header_rules(text):
    """web/_headers -> [(pattern, [(name, value)])]; a detach line "! Name" -> ("! Name", None)."""
    rules, cur = [], None
    for line in text.splitlines():
        if not line.strip() or line.lstrip().startswith("#"):
            continue
        if not line[0].isspace():
            cur = (line.strip(), [])
            rules.append(cur)
        elif cur is not None and line.strip().startswith("! "):
            cur[1].append(("! " + line.strip()[2:].strip(), None))
        elif cur is not None and ":" in line:
            k, v = line.strip().split(":", 1)
            cur[1].append((k.strip(), v.strip()))
    return rules


def served_path(page):
    """The path a page of the release is finally served at (html_handling auto-trailing-slash: /x.html -> /x,
    /d/index.html -> /d/, /index.html -> /; /site.html is served at /): the path the _headers rules are matched
    against."""
    if page == "/" + make_release.HOSTED_PAGE:
        return "/"
    if page.endswith("/index.html"):
        return page[:-len("index.html")]
    return page[:-len(".html")] if page.endswith(".html") else page


def rule_matches(pattern, path):
    """The path patterns of _headers: exact characters, one splat "*" (any characters, "/" too) and placeholders
    ":name" (one or more characters up to the next "/") (developers.cloudflare.com/workers/static-assets/headers/
    "Match a path", read 2026-12-18)."""
    rx = "".join(".*" if part == "*" else "[^/]+" if part.startswith(":") else re.escape(part)
                 for part in re.split(r"(\*|:[A-Za-z]\w*)", pattern) if part)
    return re.fullmatch(rx, path) is not None


def headers_for(rules, path):
    """-> [(name, value)] a path gets from web/_headers: every matching rule in file order; a header set twice is joined
    with ", "; "! Name" drops what earlier rules set (developers.cloudflare.com/workers/static-assets/headers/, read
    2026-12-10)."""
    out = {}
    for pattern, pairs in rules:
        if not rule_matches(pattern, path):
            continue
        for k, v in pairs:
            if v is None:
                out.pop(k[2:].lower(), None)
                continue
            key = k.lower()
            out[key] = (out[key][0], out[key][1] + ", " + v) if key in out else (k, v)
    return list(out.values())


def release_origins(rel_obj):
    """release.json "origins" -> {api, signin, storage, relay[, media]} checked (relay may be ""; media, the samples'
    pictures' second host, only when the release names one), or None if missing / malformed."""
    o = rel_obj.get("origins")
    if not isinstance(o, dict) or set(o) - {MEDIA_KEY} != set(ORIGIN_KEYS) - {MEDIA_KEY} \
            or not all(isinstance(v, str) for v in o.values()):
        return None
    if not all(re.fullmatch(HTTPS_ORIGIN, o[k]) for k in ("api", "signin", "storage")):
        return None
    if o["relay"] and not re.fullmatch(WSS_ORIGIN, o["relay"]):
        return None
    if MEDIA_KEY in o and not re.fullmatch(MEDIA_ORIGIN, o[MEDIA_KEY]):
        return None
    return dict(o)


def fill(value, origins):
    """A header value of web/_headers with each placeholder replaced by exactly its deployed origin (as make_release.py
    writes it: an empty relay leaves nothing behind, not even its space)."""
    for k, ph in ORIGIN_KEYS.items():
        v = origins.get(k, "")
        value = value.replace(" " + ph, " " + v if v else "")
    return value


def norm(s):
    return re.sub(r"\s+", " ", (s or "").strip())


def header_matches(want, got):
    """Exact comparison (white space folded). `want` must hold no placeholder any more: fill() it first."""
    if got is None or "{{" in want:
        return False
    return norm(want) == norm(got)


# ---------------------------------------------------------------- the pinned pipeline keys (CRYPTO_FORMAT §9.1)
def b64url_bytes(s):
    if not isinstance(s, str) or not re.fullmatch(r"[A-Za-z0-9_-]*", s) or len(s) % 4 == 1:
        return None
    b = base64.urlsafe_b64decode(s + "=" * (-len(s) % 4))
    return b if base64.urlsafe_b64encode(b).decode().rstrip("=") == s else None


def key_ok(k):
    """{"kid", "pub"}: pub an uncompressed P-256 point, kid = the first 8 bytes of SHA-256(pub) in hex."""
    if not isinstance(k, dict) or not isinstance(k.get("kid"), str):
        return False
    raw = b64url_bytes(k.get("pub"))
    if raw is None or len(raw) != 65 or raw[0] != 4:
        return False
    x, y = int.from_bytes(raw[1:33], "big"), int.from_bytes(raw[33:], "big")
    if not (x < P256_P and y < P256_P and (y * y - (x * x * x - 3 * x + P256_B)) % P256_P == 0):
        return False
    return hashlib.sha256(raw).hexdigest()[:16] == k["kid"]


def pinned_keys(data):
    """pipeline_keys.json bytes -> {kid: pub}; ValueError if malformed."""
    obj = json.loads(data)
    if not isinstance(obj, dict) or obj.get("v") != 1 or not isinstance(obj.get("keys"), list):
        raise ValueError("not {\"v\": 1, \"keys\": [...]}")
    out = {}
    for k in obj["keys"]:
        if not key_ok(k) or set(k) != {"kid", "pub"}:
            raise ValueError("a key whose kid is not the hash of its P-256 point")
        out[k["kid"]] = k["pub"]
    return out


# ---------------------------------------------------------------- the checks of one site
def check_cache(site, src, served_hdrs, line, label=""):
    """Step 2b: every served file that a rule of the folder's _headers gives a Cache-Control (the pinned keys: no-cache;
    a sample's pictures: kept an hour) is served with exactly that one, at its own address and, for the first file of
    each such rule, at the /static/ address the page asks for it (web/_redirects)."""
    text = src.read("_headers")
    if text is None:
        return
    rules = header_rules(text.decode("utf-8"))
    cc_rules = [p for p, pairs in rules if any(v is not None and k.lower() == "cache-control" for k, v in pairs)]
    want_for = lambda path: dict((k.lower(), v) for k, v in headers_for(rules, path)).get("cache-control")
    first = set()
    for rel, hdrs in sorted(served_hdrs.items()):
        want = want_for("/" + rel)
        if want is not None:
            got = hdrs.get("Cache-Control") or ""
            line(got == want, label + rel + " Cache-Control", got if got == want else f"{got or '(none)'}, not {want}")
        for p in cc_rules:
            if p.startswith("/static/") and p not in first and rule_matches(p, "/static/" + rel):
                first.add(p)
                want_s = want_for("/static/" + rel)
                try:
                    _, h = fetch(site + "/static/" + urllib.parse.quote(rel))
                    got = h.get("Cache-Control") or ""
                except (OSError, urllib.error.URLError) as e:
                    got = f"(not served: {getattr(e, 'code', type(e).__name__)})"
                line(got == want_s, label + "/static/" + rel + " Cache-Control", got if got == want_s else f"{got or '(none)'}, not {want_s}")


def check_files(site, src, files, line, label=""):
    """Step 2: every file release.json lists, fetched and compared with the repo's; every repo file listed; the
    Cache-Control _headers gives a file (check_cache). -> ({rel: served bytes}, {"/<rel>": response headers} of the
    HTML files)."""
    served, page_headers, all_headers = {}, {}, {}
    try:
        withheld = src.withheld()
    except ValueError as e:
        line(False, label + WITHHELD, str(e))
        withheld = {}
    for rel in sorted(withheld):
        if not rel.endswith(".html"):
            line(False, label + rel, f"{WITHHELD} withholds it, but only pages may be withheld (never a script, style "
                 "sheet or data file)")
        elif not rel.startswith(WITHHELD_ONLY):
            line(False, label + rel, f"{WITHHELD} withholds it, but only the legal pages ({WITHHELD_ONLY}…) may be "
                 "withheld (they hold the seller's details), never the app's own pages")
    withheld = {k: v for k, v in withheld.items() if k.endswith(".html") and k.startswith(WITHHELD_ONLY)}
    for rel in sorted(files):
        if rel in NOT_SERVED or rel.startswith("/") or ".." in rel.split("/"):
            line(False, label + rel, "not a file the release may list")
            continue
        mine = src.read(rel)
        try:
            got, hdrs = fetch(page_url(site, rel), ACCEPT_PAGE if rel.endswith(".html") else "*/*")
        except (OSError, urllib.error.URLError) as e:
            line(False, label + rel, f"the site did not serve it ({getattr(e, 'code', type(e).__name__)})")
            continue
        served[rel] = got
        if rel.endswith(".html"):
            page_headers["/" + rel] = hdrs
        else:
            all_headers[rel] = hdrs
        h = hashlib.sha256(got).hexdigest()
        if mine is None and rel in withheld:
            line(h == files[rel], label + rel, ("WITHHELD from the repo, " + withheld[rel] + "; the served bytes have "
                 f"release.json's hash {h[:16]}…") if h == files[rel] else "WITHHELD from the repo, and the served "
                 "bytes do NOT have release.json's hash")
        elif mine is None:
            line(False, label + rel, "served, but not in the repo")
        elif got != mine:
            line(False, label + rel, f"DIFFERS from the repo (site {h[:16]}…, repo {hashlib.sha256(mine).hexdigest()[:16]}…)")
        elif h != files[rel]:
            line(False, label + rel, "equals the repo, but release.json lists another hash")
        else:
            line(True, label + rel, h[:16] + "…")
    try:
        for rel in src.files():
            if rel not in files:
                line(False, label + rel, f"in the repo's {src.folder}/, but not in release.json")
    except make_release.ReleaseError as e:
        line(False, label + ".assetsignore", str(e))
    check_cache(site, src, all_headers, line, label)
    return served, page_headers


def check_hosted(src, files, line, label=""):
    """Step 2b: the page served at / (site.html) and its joined files (bundle-*.js / .css) are exactly what
    deploy/make_release.py makes from the release's index.html and the files it names: each joined file is those
    files one after the other, with comments naming them, nothing else."""
    listed = [rel for rel in files if make_release.made_here(rel)]
    if not listed:
        return
    page, redirects = src.read(make_release.SOURCE_PAGE), src.read("_redirects")
    if page is None or redirects is None:
        line(False, label + make_release.HOSTED_PAGE, f"the repo has no {src.folder}/{make_release.SOURCE_PAGE} or "
             "_redirects to make it from")
        return
    try:
        made, joined, _ = make_release.bundle_page(page.decode("utf-8"),
                                                   make_release.redirect_rules_text(redirects.decode("utf-8")), src.read)
    except (make_release.ReleaseError, UnicodeDecodeError) as e:
        line(False, label + make_release.HOSTED_PAGE, f"cannot be made again from {make_release.SOURCE_PAGE} ({e})")
        return
    want = {make_release.HOSTED_PAGE: made.encode("utf-8"), **joined}
    for rel in sorted(set(want) | set(listed)):
        if rel not in want:
            line(False, label + rel, f"listed, but {make_release.SOURCE_PAGE} makes no such file")
        elif rel not in files:
            line(False, label + rel, f"made from {make_release.SOURCE_PAGE}, but not in release.json")
        elif src.read(rel) != want[rel]:
            line(False, label + rel, f"is NOT what deploy/make_release.py makes from {make_release.SOURCE_PAGE} and "
                 "its files")
        else:
            line(True, label + rel, f"= what deploy/make_release.py makes from {make_release.SOURCE_PAGE} and its files")


def check_blanks(served, line, label=""):
    """A served page must hold no blank the operator was to fill in ({{NAME}}), and the legal pages no "to check" mark."""
    left = 0
    for rel, data in served.items():
        if not rel.endswith((".html", ".txt", ".xml", ".json", ".webmanifest")) or rel == "seo_placeholders.txt":
            continue
        text = data.decode("utf-8", "replace")
        names = sorted(set(re.findall(r"\{\{[A-Za-z_][A-Za-z_ ]*\}\}", text)))
        marks = text.count("❓") if rel.startswith("legal/") else 0
        if names or marks:
            left += 1
            line(False, label + rel, "still holds blanks: " + ", ".join(x for x in (" ".join(names), f"{marks} check mark(s)" if marks else "") if x))
    line(left == 0, label + "blanks", "no served page holds a {{…}} blank or a legal check mark" if not left else f"{left} page(s) hold blanks")


def check_integrity(site, served, line, label=""):
    """Step 3: the integrity attribute of every script / style-sheet tag against the bytes the site serves for it."""
    for rel, data in served.items():
        if not rel.endswith(".html"):
            continue
        for tag, ref, integ in refs(data.decode("utf-8", "replace")):
            what = f"{label}{rel} <{tag}> {ref}"
            if re.match(r"^[a-z][a-z0-9+.-]*:|^//", ref, re.I):
                line(False, what, "loads from another host")
                continue
            target = urllib.parse.urljoin(site + "/" + rel, ref)
            try:
                body, _ = fetch(target)
            except (OSError, urllib.error.URLError) as e:
                line(False, what, f"not served ({getattr(e, 'code', type(e).__name__)})")
                continue
            if not integ:
                line(False, what, "has no integrity attribute")
            else:
                line(integrity_ok(integ, body), what, "integrity matches" if integrity_ok(integ, body)
                     else "integrity does NOT match the served file")


def check_headers(site, src, page_headers, origins, line, front=False, label=""):
    """Step 4: the headers of every HTML page of the release (and of the front page), each against the rules of the
    folder's _headers that match its served path, with the origins filled in."""
    name = f"{src.folder}/_headers"
    hdr_text = src.read("_headers")
    if hdr_text is None:
        line(False, label + "_headers", f"the repo has no {name}")
        return
    rules = header_rules(hdr_text.decode("utf-8"))
    if front:
        try:
            _, got = fetch(site + "/", ACCEPT_PAGE)
            page_headers = {"/": got, **page_headers}
        except (OSError, urllib.error.URLError) as e:
            line(False, label + "headers of /", f"not served ({type(e).__name__})")
    for path, got_h in page_headers.items():
        want = [(k, fill(v, origins or {})) for k, v in headers_for(rules, served_path(path))]
        wrong = [(k, got_h.get(k)) for k, v in want if not header_matches(v, got_h.get(k))]
        if not wrong:
            line(True, f"{label}headers of {path}", f"{len(want)} headers as {name}")
        else:
            k, v = wrong[0]
            line(False, f"{label}headers of {path}", f"{k} differs from {name}" + (" with the release's origins"
                 if origins else "") + ": " + str(v)[:300] + (f" (and {len(wrong) - 1} more)" if len(wrong) > 1 else ""))


def font_names(info):
    """Every distinct font file /api/info's "faces" names, in the order it names them. -> [name] ([] when it names none)."""
    faces = info.get("faces") if isinstance(info, dict) else None
    out = []
    for f in faces if isinstance(faces, list) else []:
        n = f.get("file") if isinstance(f, dict) else None
        if isinstance(n, str) and n and n not in out:
            out.append(n)
    return out


def fetch_font(api, name, origin=None):
    """GET <api>/fonts/<name> as the page asks it (with `origin` as its Origin, when given), following no redirect.
    -> (status, bytes, Access-Control-Allow-Origin or None); status 0 when there was no answer at all."""
    url = api + "/fonts/" + urllib.parse.quote(name, safe="")
    req = urllib.request.Request(url, headers={**BROWSER, "Accept": "*/*", **({"Origin": origin} if origin else {})})
    try:
        with FONT_OPENER.open(req, timeout=TIMEOUT) as r:
            return r.status, r.read(), r.headers.get("Access-Control-Allow-Origin")
    except urllib.error.HTTPError as e:
        return e.code, b"", None
    except (OSError, urllib.error.URLError):
        return 0, b"", None


def check_fonts(api, info, line, origin=None):
    """Step 6: every font /api/info names answers 200 with bytes from the API Worker itself, and, asked with the site's
    `origin`, allows that origin (CORS) as the browser requires. A name that does not is listed, with what it gave; the
    page's @font-face would fall back to a machine font and the lettered page would not look as designed.
    -> (served, named)."""
    names = font_names(info)
    if not names:
        line(False, "fonts", "the service names no font files (/api/info faces): the page's @font-face has nothing to load")
        return 0, 0
    missing, total = [], 0
    for n in names:
        status, body, acao = fetch_font(api, n, origin)
        if 300 <= status < 400:
            missing.append(f"{n} ({status}: a redirect; the browser would reach the store as Origin null)")
        elif status != 200:
            missing.append(f"{n} ({status or 'no answer'})")
        elif not body:
            missing.append(f"{n} (200, 0 bytes)")
        elif origin and acao not in (origin, "*"):
            missing.append(f"{n} (200, no CORS for {origin})")
        else:
            total += len(body)
    line(not missing, "fonts", f"{len(names)} named by /api/info, {len(names) - len(missing)} served"
         + (f", {total} bytes" if not missing else "; missing: " + ", ".join(missing)))
    return len(names) - len(missing), len(names)


# ---------------------------------------------------------------- the Korean terms page's seller box (step 8)
SELLER_PAGE = "legal/terms.html"
SELLER_BOX = re.compile(r"<details\b[^>]*\bid=\"seller\"[^>]*>", re.I)
SELLER_API = re.compile(r"\bdata-seller-api=\"([^\"]*)\"")
SELLER_FIELDS = ("name", "address", "phone")


def fetch_seller(api, origin=None, query=""):
    """GET <api>/api/seller as the page's box asks it (`origin` as its Origin when given; no cookies, no redirect);
    `query` "?at=front" as the front page's line does.
    -> (status, headers, the JSON object or None); status 0 when there was no answer."""
    req = urllib.request.Request(api + "/api/seller" + query, headers={**BROWSER, "Accept": "application/json", "Accept-Encoding": "identity",
                                                               **({"Origin": origin} if origin else {})})
    try:
        with OPENER_NO_REDIRECT.open(req, timeout=TIMEOUT) as r:
            status, hdrs, body = r.status, r.headers, r.read(65536)
    except urllib.error.HTTPError as e:
        status, hdrs, body = e.code, e.headers, e.read(65536)
    except (OSError, urllib.error.URLError):
        return 0, {}, None
    try:
        obj = json.loads(body)
    except ValueError:
        obj = None
    return status, hdrs, obj if isinstance(obj, dict) else None


def value_forms(v):
    """The ways a value could stand in a served file: as it is, HTML-escaped, JSON-escaped (\\uXXXX), composed and
    decomposed Hangul; a phone number also as its digits alone."""
    out = set()
    for u in {unicodedata.normalize("NFC", v), unicodedata.normalize("NFD", v)}:
        out |= {u, htmlmod.escape(u, quote=False), htmlmod.escape(u), json.dumps(u)[1:-1], json.dumps(u, ensure_ascii=False)[1:-1]}
    digits = re.sub(r"\D", "", v)
    if len(digits) >= 9 and re.fullmatch(r"[0-9+()\-. ]+", v):
        out.add(digits)
    return [x.encode("utf-8") for x in out if len(x) >= 2]


def files_holding(served, values):
    """-> the served files (names only) that hold any form of any of the values."""
    needles = [n for v in values if v for n in value_forms(v)]
    return sorted(rel for rel, data in served.items() if any(n in data for n in needles))


def check_seller(api, api_meta, origins, served, line, origin):
    """Step 8: the seller box of the Korean terms page (legal/terms.html #seller). The operator's name, address and
    phone are Worker secrets the box asks for when a person opens it (deploy/worker/src/seller.js), never in a served
    file. Checks: the box names the page's API; GET /api/seller with the site's Origin answers 200 with the three values,
    `Cache-Control: no-store`, `X-Robots-Tag: noindex` and the site's CORS (a 503 seller_unset = the secrets are not
    put: deploy/RUNBOOK.md W3a, no new release needed); without an Origin it answers 403 (a crawler or a script gets
    nothing); the API host's /robots.txt disallows everything; no served file holds any of the three values (raw,
    HTML- or JSON-escaped). No value is printed, only file names."""
    page = served.get(SELLER_PAGE)
    box = SELLER_BOX.search(page.decode("utf-8", "replace")) if page else None
    if not box:
        print(f"info seller: {SELLER_PAGE} " + ("has no seller box" if page else "is not in this release") + ": nothing to check")
        return
    m = SELLER_API.search(box.group(0))
    box_api = (m.group(1).strip() if m else "").rstrip("/")
    want = api_meta or (origins or {}).get("api", "")
    line(bool(box_api) and box_api == want, "seller box api address",
         f"{SELLER_PAGE} asks {box_api or '(none)'}" + ("" if box_api == want else f", the page's API is {want or '(unknown)'} (RUNBOOK P1)"))
    status, hdrs, obj = fetch_seller(api, origin)
    cc, xr = (hdrs.get("Cache-Control") or ""), (hdrs.get("X-Robots-Tag") or "")
    acao = hdrs.get("Access-Control-Allow-Origin")
    values = []
    if status == 200:
        values = [obj.get(k) if obj else None for k in SELLER_FIELDS]
        ok = all(isinstance(v, str) and v.strip() for v in values)
        line(ok, "seller api/seller", "200 with the name, address and phone (not printed)" if ok else
             "200 without the three values")
        values = [v for v in values if isinstance(v, str) and v.strip()]
    else:
        code = (obj or {}).get("code", "")
        line(False, "seller api/seller", f"{status or 'no answer'}" + (f" {code}" if code else "")
             + (": the Worker's secrets SELLER_NAME / SELLER_ADDRESS / SELLER_PHONE are not set (RUNBOOK W3a; no new "
                "release needed)" if code == "seller_unset" else ""))
    if status:
        line("no-store" in cc.lower(), "seller api/seller Cache-Control", cc or "(none)")
        line("noindex" in xr.lower(), "seller api/seller X-Robots-Tag", xr or "(none)")
        line(acao == origin, "seller api/seller CORS", f"Access-Control-Allow-Origin {acao or '(none)'}"
             + ("" if acao == origin else f", the site is {origin}"))
    bare, _, _ = fetch_seller(api)
    line(bare == 403, "seller api/seller without an Origin", f"{bare or 'no answer'} (a crawler or a script gets nothing: 403)")
    try:
        robots, _ = fetch(api + "/robots.txt", "text/plain")
        text = robots.decode("utf-8", "replace")
        ok = re.search(r"(?im)^\s*user-agent:\s*\*\s*$", text) and re.search(r"(?im)^\s*disallow:\s*/\s*$", text)
        line(bool(ok), "api robots.txt", "User-agent: * / Disallow: /" if ok else "does not disallow everything")
    except (OSError, urllib.error.URLError) as e:
        line(False, "api robots.txt", f"no answer ({getattr(e, 'code', type(e).__name__)})")
    if values:
        held = files_holding(served, values)
        line(not held, "seller values in served files", f"none of {len(served)} files holds one" if not held else
             "held by: " + ", ".join(held))


# the Korean front page's seller line (web/seller_line.js; deploy/make_release.py seller_line)
FRONT_PAGE = "ko/index.html"
FRONT_LINE = re.compile(r"<div\b[^>]*\bdata-seller-line\b[^>]*>(.*?)</div>", re.S | re.I)
FRONT_FIELDS = ("business", "name", "reg_no", "address", "phone")


def check_seller_front(api, api_meta, origins, info, served, line, origin):
    """Step 8, the front page's line: the same details + the business name and the registration number, shown without a
    press once real payments are on (deploy/worker/src/seller.js payLive). No value is printed."""
    page = served.get(FRONT_PAGE)
    m = FRONT_LINE.search(page.decode("utf-8", "replace")) if page else None
    if not m:
        print("info seller line: " + (f"{FRONT_PAGE} has none" if page else "no Korean front page in this release") + ": nothing to check")
        return
    named = SELLER_API.search(m.group(0)[:m.start(1) - m.start(0)])
    line_api = (named.group(1).strip() if named else "").rstrip("/")
    want = api_meta or (origins or {}).get("api", "")
    line(bool(line_api) and line_api == want, "seller line api address",
         f"{FRONT_PAGE} asks {line_api or '(none)'}" + ("" if line_api == want else f", the page's API is {want or '(unknown)'} (RUNBOOK P1)"))
    if m.group(1).strip():
        line(False, "seller line in the file", f"{FRONT_PAGE} holds text in it (the page fills it; take it out, new release)")
    status, hdrs, obj = fetch_seller(api, origin, "?at=front")
    front = (obj or {}).get("front") if status == 200 else None
    values = [(obj or {}).get(k) for k in FRONT_FIELDS]
    whole = all(isinstance(v, str) and v.strip() for v in values)
    if front is True:
        line(whole, "seller api/seller?at=front", "200, on, with the five details (not printed)" if whole else
             "200, on, without the five details")
    elif front is False:
        line(not any(values), "seller api/seller?at=front", "200, off (real payments are not on), " + (
            "no value in it" if not any(values) else "but it holds a value"))
    else:
        code = (obj or {}).get("code", "")
        line(False, "seller api/seller?at=front", f"{status or 'no answer'}" + (f" {code}" if code else "") + (
            ": one of the Worker's five SELLER_ secrets is not set (RUNBOOK W3a; no new release needed)" if code == "seller_unset"
            else ": the Worker does not know the line (deployed before it?)" if status == 200 else ""))
    if status:
        cc, xr, acao = (hdrs.get(h) or "" for h in ("Cache-Control", "X-Robots-Tag", "Access-Control-Allow-Origin"))
        line("no-store" in cc.lower() and "noindex" in xr.lower() and acao == origin, "seller api/seller?at=front headers",
             f"Cache-Control {cc or '(none)'}; X-Robots-Tag {xr or '(none)'}; Access-Control-Allow-Origin {acao or '(none)'}")
    if isinstance(front, bool) and isinstance(info, dict):
        said = (info.get("features") or {}).get("seller_front") is True
        line(said == front, "seller line and api/info", f"features.seller_front {'on' if said else 'absent'}, the route {'on' if front else 'off'}")
    if front is True and isinstance(values[2], str) and values[2].strip():
        held = files_holding({k: v for k, v in served.items() if k != SELLER_PAGE}, [values[2]])
        line(not held, "seller registration number in served files", "in none but the terms page" if not held else
             "held by: " + ", ".join(held))


def check_release_copy(src, rel_obj, line, label=""):
    """Step 10: a repository that keeps the release's own release.json (Source.tracked_release): the site's must be the
    same release (the same commit, origins, source and every file's hash, the withheld pages' too, which the repo then
    pins as well). Nothing to compare (no line) in a repository that does not keep it."""
    copy = src.tracked_release()
    if copy is None:
        try:
            held = src.withheld()
        except ValueError:
            held = {}   # (check_files names a list that is not one)
        if held:   # the withheld pages' hashes would come from the site alone: nothing would catch a changed one
            line(False, f"{label}release.json", f"this repository withholds pages ({', '.join(sorted(held))}) but does "
                 f"not pin the release: no {src.folder}/release.json at " + (src.rev or "this checkout (under git)"))
        return
    try:
        mine = json.loads(copy)
    except ValueError:
        line(False, f"{label}release.json", f"the repo's {src.folder}/release.json is not JSON")
        return
    if mine == rel_obj:
        line(True, f"{label}release.json", f"the same release as the repo's {src.folder}/release.json (it pins every "
                                           "file's hash, the withheld pages' too)")
        return
    changed = sorted(k for k in set(mine.get("files", {})) | set(rel_obj.get("files", {}))
                     if mine.get("files", {}).get(k) != rel_obj.get("files", {}).get(k))
    line(False, f"{label}release.json", f"DIFFERS from the repo's {src.folder}/release.json: the site serves commit "
         f"{rel_obj.get('commit')}, the repo keeps {mine.get('commit')}; files whose hash differs: "
         + (", ".join(changed[:8]) + (f" … ({len(changed)})" if len(changed) > 8 else "") if changed else "none"))


def check_rev(src, rev, rel_obj, line, label=""):
    """Step 9: the release is of the tag or commit given: its "source" tag is the same commit here, or (a release
    without "source") its "commit" is."""
    want = src.commit()
    source = rel_obj.get("source")
    if source is None:
        line(bool(want) and rel_obj.get("commit") == want, f"{label}commit: release.json names {rel_obj.get('commit')}",
             f"{rev} is {want or 'unknown here'}")
        return
    tag = source.get("tag") if isinstance(source, dict) else None
    repo = source.get("repo") if isinstance(source, dict) else None
    if not isinstance(tag, str) or not re.fullmatch(make_release.SOURCE_TAG, tag) or not isinstance(repo, str):
        line(False, f"{label}source", "release.json's \"source\" is not {repo, tag}")
        return
    got = Source(src.web, "refs/tags/" + tag).commit()
    line(bool(want) and got == want, f"{label}source: release.json names tag {tag} of {repo}",
         f"{rev} is {want or 'unknown here'}, {tag} here is {got or 'not in this clone (git fetch --tags)'}")


# ---------------------------------------------------------------- the run
def check_media(origins, files, line, label=""):
    """Step 11: the samples' pictures' second host (release.json "origins" media), when the release names one."""
    media = (origins or {}).get(MEDIA_KEY, "")
    if not media:
        return
    want = {r: h for r, h in files.items() if MEDIA_PICTURE.fullmatch(r)}
    try:
        raw, _ = fetch(media + "/" + MEDIA_MANIFEST, "application/json")
        man = json.loads(raw)
        got = man.get("files") if isinstance(man, dict) and man.get("v") == 1 else None
        if not isinstance(got, dict):
            raise ValueError("unknown form")
    except (OSError, ValueError, urllib.error.URLError) as e:
        line(False, label + "media host", f"cannot read {media}/{MEDIA_MANIFEST} ({getattr(e, 'code', None) or type(e).__name__})")
        return
    off = sorted(r for r in want if got.get(r) != want[r])
    line(not off and bool(want), label + "media host list",
         f"{media}/{MEDIA_MANIFEST} lists this release's {len(want)} sample pictures with its hashes" if not off and want else
         "the release lists no sample picture" if not want else
         f"{len(off)} of this release's {len(want)} sample pictures missing there or with another hash (first: {off[0]}): "
         "deploy deploy/make_media.py's folder of this release there (before the site)")
    extra = sorted(r for r in got if r not in want)
    if extra:
        print(f"info media host: {len(extra)} pictures there that this release does not list (first: {extra[0]})")
    bad, nocors, nohsts = [], [], []
    for rel in sorted(want):
        try:
            data, hdrs = fetch(media + "/" + rel)
        except (OSError, urllib.error.URLError) as e:
            bad.append(f"{rel} (not served: {getattr(e, 'code', None) or type(e).__name__})")
            continue
        if hashlib.sha256(data).hexdigest() != want[rel]:
            bad.append(rel)
        if (hdrs.get("Access-Control-Allow-Origin") or "").strip() != "*":
            nocors.append(rel)
        if (hdrs.get("Strict-Transport-Security") or "").strip() != MEDIA_HSTS:
            nohsts.append(rel)
    line(not bad, label + "media host pictures", f"{len(want)} fetched, each with release.json's hash" if not bad else
         f"{len(bad)} differ from release.json's hash or are not served (first: {bad[0]})")
    line(not nocors, label + "media host CORS", "Access-Control-Allow-Origin: * on each" if not nocors else
         f"{len(nocors)} without Access-Control-Allow-Origin: * (the page's crossorigin request fails; first: {nocors[0]})")
    line(not nohsts, label + "media host HSTS", f"Strict-Transport-Security: {MEDIA_HSTS} on each" if not nohsts else
         f"{len(nohsts)} without Strict-Transport-Security: {MEDIA_HSTS} (a folder older than make_media.py's _headers; "
         f"first: {nohsts[0]})")


def check_mcp_registry(site, src, files, line):
    """Step 12: make_release.MCP_PATH, no redirect followed (the MCP Registry follows none)."""
    path, rel = make_release.MCP_PATH, make_release.MCP_FILE
    try:
        req = urllib.request.Request(site + path, headers={**BROWSER, "Accept": "text/plain", "Accept-Encoding": "identity"})
        with OPENER_NO_REDIRECT.open(req, timeout=TIMEOUT) as r:
            code, body, kind = r.status, r.read(4097), r.headers.get("Content-Type") or ""
    except urllib.error.HTTPError as e:
        code, body, kind = e.code, b"", ""
    except (OSError, urllib.error.URLError) as e:
        line(False, path, f"no answer ({type(e).__name__})")
        return
    if rel not in files:
        line(code == 404, path, "404 (the release has no line for the MCP Registry)" if code == 404 else
             f"answers {code}, but the release lists no {rel}")
        return
    text = body.decode("utf-8", "replace")
    why = ([f"answers {code}, not 200"] if code != 200 else
           [w for ok, w in ((kind.split(";")[0].strip().lower() == "text/plain", f"Content-Type {kind or '(none)'}, not text/plain"),
                            (make_release.mcp_line_ok(text.strip()), "not the registry's one line"),
                            (body == src.read(rel), f"not the repo's {src.folder}/{rel}")) if not ok])
    line(not why, path, "; ".join(why) or text.strip())


def main(argv=None):
    ap = argparse.ArgumentParser(description="Compare what a Willtoon site serves with the public repo.")
    ap.add_argument("site", help="the site's address, e.g. https://willtoon.willtoon.workers.dev")
    ap.add_argument("rev", nargs="?", default="", help="a git tag or commit of the repo (default: this checkout's files)")
    ap.add_argument("--web", default=os.path.join(REPO, "web"), help="the repo's web/ folder (default: next to this script)")
    ap.add_argument("--api", default="", help="ask this API address for /api/info instead of the one the page names")
    a = ap.parse_args(argv)
    site = a.site.rstrip("/")
    src = Source(a.web, a.rev)
    bad = 0

    def line(ok, what, detail=""):
        nonlocal bad
        bad += 0 if ok else 1
        print(f"{'ok  ' if ok else 'FAIL'} {what}" + (f"  {detail}" if detail else ""))

    try:
        raw, _ = fetch(site + "/release.json", "application/json")
        rel_obj = json.loads(raw)
        files = rel_obj["files"]
        if rel_obj.get("v") != 1 or not isinstance(files, dict):
            raise ValueError("unknown release.json version")
    except (OSError, ValueError, KeyError, urllib.error.URLError) as e:
        print(f"FAIL release.json: cannot read it from {site} ({type(e).__name__})")
        print(CANNOT)
        return 1
    print(f"site {site}: release of commit {rel_obj.get('commit', '?')}, made {rel_obj.get('made', '?')}, {len(files)} files")
    check_release_copy(src, rel_obj, line)
    if a.rev:
        check_rev(src, a.rev, rel_obj, line)
    elif isinstance(rel_obj.get("source"), dict):
        s = rel_obj["source"]
        print(f"info source: release.json names tag {s.get('tag')} of {s.get('repo')}: give that tag to compare with it")
    if rel_obj.get("gpu_image"):
        print(f"info gpu image {rel_obj['gpu_image'].get('digest')}: {rel_obj['gpu_image'].get('note', '')}")
    origins = release_origins(rel_obj)
    line(origins is not None, "origins", ("release.json names " + ", ".join(f"{k} {v or '(none)'}" for k, v in
                                          origins.items())) if origins else
         "release.json names no deployed origins (or malformed ones): the headers cannot be compared exactly")

    served, page_headers = check_files(site, src, files, line)
    check_hosted(src, files, line)
    check_blanks(served, line)
    check_integrity(site, served, line)
    check_headers(site, src, page_headers, origins, line, front=True)
    check_media(origins, files, line)
    check_mcp_registry(site, src, files, line)

    # the GPU job's key: /api/info must name a key the release pins (the page seals tasks only to those)
    pinned = None
    if PIPELINE_KEYS not in files:
        line(False, PIPELINE_KEYS, "release.json does not list it: the release pins no GPU job key")
    elif PIPELINE_KEYS in served:
        try:
            pinned = pinned_keys(served[PIPELINE_KEYS])
            line(bool(pinned), f"{PIPELINE_KEYS} pins", ", ".join(pinned) if pinned else "no key at all")
        except ValueError as e:
            line(False, PIPELINE_KEYS, f"malformed ({e})")
    front_html = (served.get(make_release.HOSTED_PAGE) or served.get("index.html", b"")).decode("utf-8", "replace")
    api_meta = meta(front_html, "transapp-api").rstrip("/")
    api = a.api.rstrip("/") or api_meta or (origins or {}).get("api", "") or site
    if api_meta and origins and api_meta != origins["api"]:
        line(False, "api address", f"the page uses {api_meta}, release.json names {origins['api']}")
    info = None
    try:
        raw, _ = fetch(api + "/api/info", "application/json", {"Origin": site})
        info = json.loads(raw)
        feats = info.get("features") or {}
        crypto = feats.get("crypto") or {}
    except (OSError, ValueError, AttributeError, urllib.error.URLError) as e:
        info = None
        line(False, f"{api}/api/info", f"cannot read it ({getattr(e, 'code', type(e).__name__)})")
    else:
        p = crypto.get("pipeline") if isinstance(crypto, dict) else None
        if not isinstance(p, dict):
            line(False, "api/info pipeline key", "the service names no GPU job key")
        elif not key_ok(p):
            line(False, "api/info pipeline key", "its kid is not the hash of its P-256 point")
        elif pinned is None or p["kid"] not in pinned:
            line(False, "api/info pipeline key", f"kid {p['kid']} is NOT pinned by this release")
        elif pinned[p["kid"]] != p["pub"]:
            line(False, "api/info pipeline key", f"kid {p['kid']} is pinned with another public point")
        else:
            line(True, "api/info pipeline key", f"kid {p['kid']} is pinned by this release")
        agent = feats.get("agent") if isinstance(feats, dict) else None
        if agent is not None and origins is not None:
            host = urllib.parse.urlsplit(str((agent or {}).get("url", "")) if isinstance(agent, dict) else "").netloc
            relay = urllib.parse.urlsplit(origins["relay"]).netloc
            line(bool(host) and host == relay, "api/info agent relay",
                 f"{host or '?'}" + ("" if host == relay else f", the release's relay origin is {origins['relay'] or '(none)'}"))
        # "opening soon" (RUNBOOK §6a): the service's switch (build_info.py) and the landing pages' (make_release.py)
        # are given at the same build; one without the other shows the line for a service that is open, or none for one
        # that is not
        api_soon = isinstance(feats, dict) and feats.get("opening_soon") is True
        rel_soon = rel_obj.get("opening_soon") is True
        line(api_soon == rel_soon, "opening soon", f"api/info {'on' if api_soon else 'off'}, the release's pages "
             f"{'on' if rel_soon else 'off'}" + ("" if api_soon == rel_soon else
                                                  ": give --opening-soon to both build_info.py and make_release.py, or to neither"))
        # "packs later" (RUNBOOK §6a): pages that say no pack is on sale, and a service that sells some, do not go together
        pay = feats.get("pay") if isinstance(feats, dict) else None
        packs = sum(len(k["packs"]) for k in (pay.values() if isinstance(pay, dict) else ())
                    if isinstance(k, dict) and isinstance(k.get("packs"), list))
        rel_later = rel_obj.get("packs_later") is True
        if rel_later or not (packs or rel_soon):
            line(not (rel_later and packs), "packs later", f"api/info offers {packs or 'no'} credit pack(s), the release's "
                 f"pages {'say that none is on sale yet' if rel_later else 'do not say so (make_release.py --packs-later)'}"
                 + (": make the release without --packs-later" if rel_later and packs else ""))
        u = urllib.parse.urlsplit(site)
        check_fonts(api, info, line, f"{u.scheme}://{u.netloc}")   # the site's origin, as the page's Origin header
    u = urllib.parse.urlsplit(site)
    check_seller(api, api_meta, origins, served, line, f"{u.scheme}://{u.netloc}")
    check_seller_front(api, api_meta, origins, info, served, line, f"{u.scheme}://{u.netloc}")
    print(("ALL MATCH" if not bad else f"{bad} PROBLEM(S)") + f": {site} against " + (a.rev or "this checkout"))
    print(COVERS)
    print(CANNOT)
    return 0 if not bad else 1


if __name__ == "__main__":
    sys.exit(main())
