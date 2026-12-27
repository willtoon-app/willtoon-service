# SPDX-License-Identifier: AGPL-3.0-only
"""Make a release of the page: the list of what the site serves, Subresource Integrity in the HTML, the response headers.

The hosted page has no build step on the host: the site serves the repo's `web/` folder file for file
(deploy/PRIVACY_DESIGN.md §7a); its page at `/` is `web/site.html`, which this script writes from `web/index.html`.
This script writes what lets anyone check that:
- `web/release.json` = {"v": 1, "commit", "made", "files": {"<path under web/>": "<sha256 hex>"}, "origins"?,
  "gpu_image"?, "source"?}: every file the site serves (not itself, not the host's settings files `_headers` / `_redirects`, which
  Cloudflare reads and never serves: Workers static assets, deploy/site/wrangler.toml), `web/pipeline_keys.json` among them;
- `integrity="sha384-…" crossorigin="anonymous"` on every `<script src>` and `<link rel="stylesheet">` of the HTML files,
  so a browser refuses a script or style sheet that differs from the one the HTML names;
- `web/site.html` and `web/bundle-*.js`: the page the site serves at / (web/_redirects), index.html with its
  scripts joined into a few files and its style sheets inside it (SOURCE_PAGE / HOSTED_PAGE below); written into the repo like the
  integrity attributes, so the site still serves the repo's files one for one (index.html stays off the site:
  web/.assetsignore); a joined file an earlier release wrote and this one does not is removed;
- `web/_headers` (read by Cloudflare at deploy): the Content-Security-Policy and the other headers, from TEMPLATE below. The hosts
  the page talks to are deployment values: given as arguments they are written into `_headers` and, as "origins", into
  `release.json` (deploy/verify_site.py compares the served headers with exactly these); left out, the file keeps the
  placeholders {{API_ORIGIN}} {{SIGNIN_ORIGIN}} {{STORAGE_ORIGIN}} {{RELAY_ORIGIN}} (the form kept in the repo).
  Given, all are needed: --api, --signin, --storage, and --relay wss://… or --no-relay (a service without the agent relay).
  One more, optional: --media https://<project>.pages.dev, the second host of the samples' pictures (deploy/make_media.py
  builds what it serves; web/sample_boot.js). Given, it goes into img-src as {{MEDIA_ORIGIN}} and into "origins" as
  "media", and index.html's <meta name="willtoon-media"> must name it; left out, img-src stays 'self' and "origins" has
  no "media" (the release is the same as before the option).

The GPU job's public key is pinned in `web/pipeline_keys.json` ({"v": 1, "keys": [{"kid", "pub"}]}; the page seals tasks
only to a key listed there). The repo keeps an empty list; deploy/tools/pin_pipeline_key.py writes the real key in before
a release. This script refuses a release whose list is empty or malformed (`--allow-empty-keys`: for tests only).
A deployment release is refused, too, while a sample (`web/showcase/<id>/meta.json`, tools/showcase_pack.py) still holds
the marked placeholder pictures (`"made": {"placeholder": true}`); a release without hosts names them.
Any release is refused while a served file holds the seller's name / address / phone blanks ({{OPERATOR_NAME}},
{{ADDRESS}}, {{PHONE}}) or text in the Korean terms page's seller box (those values are Worker secrets the box asks for
when opened: SELLER_PAGE below) or in the Korean front page's seller line (FRONT_PAGE); a deployment release also while
the data-seller-api of either is not --api.
Any release is refused while a served page still holds a "Draft:" or "check" HTML comment note: those are editorial
working notes and never go out in a published page.
--opening-soon shows the landing pages' "opening soon" line (SOON_OFF below; the Worker's switch is build_info.py's
flag of the same name, RUNBOOK §6a); a release without it turns them back into comments.
--packs-later is for a service that is open while no credit pack is on sale yet: the pricing page and the price answer
of the landing pages (and of llms.txt) say so (LATER_PAIR below; RUNBOOK §6a). A release without it takes that out again.

Usage (standard library only; run from anywhere):
  python deploy/make_release.py [--api https://… --signin https://… --storage https://… --relay wss://…|--no-relay]
                                [--image-digest im-…|sha256:…]
  python deploy/make_release.py --check [same values]     exit 1 when anything written above is stale, 0 when not
Options: --web DIR (default: this repo's web/), --commit SHA and --made TIME (default: git HEAD of the repo, now in UTC;
without --made a second run that would change nothing but a release.json's "made" time keeps that release.json as it is, so
a release stays one file per commit and a tag made from it keeps matching the site).
--mcp-registry "v=MCPv1; k=ed25519; p=…" is for the release whose agent connector is listed in the MCP Registry: the site
answers <site>/.well-known/mcp-registry-auth with that line (MCP_FILE below; RUNBOOK P2). A release without it takes the
file out again, and the address answers 404.
--source-repo https://github.com/OWNER/NAME [--source-app https://github.com/OWNER/NAME] [--source-tag TAG]: the public
repository of the hosted service and the tag that holds this release's files, written into release.json as
"source" {repo, tag, app?}: deploy/verify_site.py checks the tag it is given against it, and the page's code links
point there (web/about.js); "app" is the repository of the app for your own computer. The tag is SOURCE_TAG_FORM,
release-<this release's commit's first 7 letters>: one tag per release, never moved (a second release of the same files,
a fill-only one, gets its own); --source-tag may only repeat it. A release that names its source needs a committed
copy (no "-dirty", no "uncommitted").
A second run with the same values changes nothing. The script never uploads anything; deploy/RUNBOOK.md says when to run it.
"""
import argparse
import base64
import datetime
import hashlib
import json
import os
import posixpath
import re
import subprocess
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.dirname(HERE)
WEB = os.path.join(REPO, "web")
RELEASE = "release.json"
NOT_SERVED = {"_headers", "_redirects", RELEASE}   # Cloudflare reads the first two itself; release.json lists the rest
# (Workers static assets: wrangler never uploads _headers, _redirects or web/.assetsignore; the .assetsignore line `.*`
# keeps dot files and dot folders out of the upload, as served_files keeps them out of release.json.)
GPU_NOTE = ("The id of the GPU job's container image as the operator read it from Modal at this release (the model files "
            "are on a separate volume and not part of it). Nobody outside can verify which image the GPU host actually "
            "runs: there is no attestation on it.")
PLACEHOLDERS = {"api": "{{API_ORIGIN}}", "signin": "{{SIGNIN_ORIGIN}}", "storage": "{{STORAGE_ORIGIN}}",
                "relay": "{{RELAY_ORIGIN}}", "media": "{{MEDIA_ORIGIN}}"}
OPTIONAL_ORIGINS = {"relay", "media"}   # may be "" in a release: no agent relay / the samples' pictures from the site
MEDIA_ORIGIN = r"https://[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.pages\.dev"   # = web/sample_boot.js's own check
MEDIA_META = re.compile(r'<meta name="willtoon-media" content="([^"]*)">')
PIPELINE_KEYS = "pipeline_keys.json"
# P-256 (SEC 2 / FIPS 186-4): y^2 = x^3 - 3x + b over GF(p); a pinned point must lie on it
P256_P = 2 ** 256 - 2 ** 224 + 2 ** 192 + 2 ** 96 - 1
P256_B = 0x5ac635d8aa3a93e7b3ebbd55769886bc651d06b0cc53b0f63bce3c3e27d2604b

# The MCP Registry takes a name under this site's domain only while the site answers MCP_PATH with one line of text: the
# public half of the key the entry is signed in with (github.com/modelcontextprotocol/registry, docs: HTTP
# authentication; status 200, no redirect, at most 4096 bytes). A release given that line (--mcp-registry) writes it into
# MCP_FILE; web/_redirects serves the file at MCP_PATH as a rewrite, since dot folders are never uploaded
# (web/.assetsignore). Without the file MCP_PATH answers 404 like any unknown address.
MCP_FILE = "mcp-registry-auth.txt"
MCP_PATH = "/.well-known/mcp-registry-auth"
MCP_ROUTE = [MCP_PATH, "/" + MCP_FILE, "200"]   # its web/_redirects rule
MCP_LINE = re.compile(r"v=MCPv1; k=ed25519; p=([A-Za-z0-9+/]{43}=)")

# The response headers of every file of the page. Why each part (PRIVACY_DESIGN §7a):
# - scripts only from the site itself, no inline script, no eval: a page that tried to load or run other code is stopped;
# - styles from the site, plus the inline <style> blocks of the HTML files by their hash ({{STYLE_HASHES}}, computed here);
# - pictures only from the site and from memory (blob:, data:): opened pages are shown from bytes the page decrypted;
# - connect-src = the API (Worker), the sign-in service (Supabase), the storage host (R2 presigned links) and the agent
#   relay's WebSocket (deploy/relay; left out when the service has no relay) only;
#   font-src = the site and the API only (the Worker streams /fonts/… itself: deploy/worker/src/index.js fontResponse;
#   the storage host is not allowed: no font comes from it, and a font answered with a redirect there is refused);
# - four frames only, all the API's own pages: the contact box's spam check /api/contact/check
#   (deploy/worker/src/contact.js), the sign-in's check /api/signin/check (deploy/worker/src/signin_check.js), the
#   opening alert's check /api/waitlist/check (deploy/worker/src/waitlist.js; answered while "opening soon" only) and the
#   free page translator's /api/onepage/check (deploy/worker/src/onepage.js):
#   Cloudflare Turnstile runs in those frames on the API's origin, never in the page; the paths are part of the rule;
#   no plugins, no forms posting anywhere, no <base>; nobody may frame the page;
# - the pinned key list is never taken from a cache (a key change is a new release: the page must see the new list);
# - HTTPS only (Strict-Transport-Security, a year): a browser that saw the site once never
#   asks it over plain HTTP again. Without includeSubDomains (each willtoon.com host sends its own: this site, the
#   API Worker; a host of the zone that cannot serve HTTPS would be cut off) and without preload (deploy/
#   RUNBOOK.md §9b). Cloudflare's own HSTS setting of the zone stays off, so the header is this file's alone.
# No outside script on this site at all.
TEMPLATE ="""# Cloudflare Workers static-assets response headers (developers.cloudflare.com/workers/static-assets/headers/,
# dateModified 2026-11-12, read 2026-12-10; the site config: deploy/site/wrangler.toml).
# Written by deploy/make_release.py from its TEMPLATE: change the template there, then run the script; never edit by hand.
# {{API_ORIGIN}} {{SIGNIN_ORIGIN}} {{STORAGE_ORIGIN}} {{RELAY_ORIGIN}} {{MEDIA_ORIGIN}} are deployment values the script
# fills in at release time (deploy/make_release.py --api … --signin … --storage … --relay …|--no-relay [--media …]) and
# writes into release.json.
# This file is not served; deploy/verify_site.py compares the headers the site sends with it and those origins.
/*
  Strict-Transport-Security: max-age=31536000
  Content-Security-Policy: default-src 'self'; script-src 'self'; style-src 'self'{{STYLE_HASHES}}; img-src 'self' blob: data: {{MEDIA_ORIGIN}}; font-src 'self' {{API_ORIGIN}}; connect-src 'self' {{API_ORIGIN}} {{SIGNIN_ORIGIN}} {{STORAGE_ORIGIN}} {{RELAY_ORIGIN}}; media-src 'none'; object-src 'none'; frame-src {{API_ORIGIN}}/api/contact/check {{API_ORIGIN}}/api/signin/check {{API_ORIGIN}}/api/waitlist/check {{API_ORIGIN}}/api/onepage/check; worker-src 'self'; manifest-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'; upgrade-insecure-requests
  Referrer-Policy: no-referrer
  X-Content-Type-Options: nosniff
  X-Frame-Options: DENY
  Cross-Origin-Opener-Policy: same-origin
  Permissions-Policy: accelerometer=(), autoplay=(), camera=(), display-capture=(), encrypted-media=(), geolocation=(), gyroscope=(), hid=(), idle-detection=(), magnetometer=(), microphone=(), midi=(), payment=(), publickey-credentials-get=(), screen-wake-lock=(), serial=(), usb=(), xr-spatial-tracking=(), browsing-topics=(), fullscreen=(self), clipboard-write=(self)

# The free tool "Empty the bubbles" finds the words on the visitor's own device: its helper (a worker, which takes its
# policy from its own answer, not from the page) may start the compiled finder ('wasm-unsafe-eval') and read the site's own
# files, nothing else. No page gets this policy; every page's stays as above.
/tools/empty_worker.mjs
  ! Content-Security-Policy
  Content-Security-Policy: default-src 'none'; script-src 'self' 'wasm-unsafe-eval'; connect-src 'self'

# "Convert comic files": its two helpers open a CBR and a PDF on the visitor's own device, with the same rule as above.
/tools/convert_rar.mjs
  ! Content-Security-Policy
  Content-Security-Policy: default-src 'none'; script-src 'self' 'wasm-unsafe-eval'; connect-src 'self'

/tools/pdfjs/pdf.worker.min.mjs
  ! Content-Security-Policy
  Content-Security-Policy: default-src 'none'; script-src 'self' 'wasm-unsafe-eval'; connect-src 'self'

/release.json
  Cache-Control: no-cache

/pipeline_keys.json
  Cache-Control: no-cache

/static/pipeline_keys.json
  Cache-Control: no-cache

# A sample's pictures (showcase/<folder>/src/<page>.webp, out/<language>/<page>.webp; read 2026-12-18): the page asks for
# each with "?v=" and the start of its sha256 from the folder's meta.json (web/showcase.js scPicUrl, web/sample_boot.js),
# so a changed picture has a new address, and a browser may keep one an hour without asking again. An hour, not longer
# and not "immutable": the site answers by path and ignores "?v=", so a load that meets a publish half rolled out can get
# the old picture, or a 404 for a new one, under the new address; that copy is asked for again after an hour at most.
# No other rule may set Cache-Control on these paths (two values would be joined into one header).
/showcase/:d/out/:l/:f
  Cache-Control: public, max-age=3600

/showcase/:d/src/:f
  Cache-Control: public, max-age=3600

/static/showcase/:d/out/:l/:f
  Cache-Control: public, max-age=3600

/static/showcase/:d/src/:f
  Cache-Control: public, max-age=3600

# The hosted page's joined scripts (web/bundle-*.js, written with web/site.html by
# deploy/make_release.py) have no rule here, on purpose: the site's default applies (asked again on every load, answered
# 304 while unchanged), as for every other file of the page. site.html asks for each with "?v=" and the start of its
# sha256, but the site answers by path and ignores "?v=": a long or "immutable" rule would let a load that meets a
# publish half rolled out keep an old joined file (or a 404) under the new address, refused by its integrity, until the
# browser's cache is cleared.
"""


class ReleaseError(Exception):
    pass


# ---------------------------------------------------------------- small helpers
def sha256_hex(b):
    return hashlib.sha256(b).hexdigest()


def sri(b):
    return "sha384-" + base64.b64encode(hashlib.sha384(b).digest()).decode("ascii")


BLANK = re.compile(r"\{\{[A-Za-z_][A-Za-z_ ]*\}\}")   # a value the operator fills in by hand before a deployment; spaces inside too ({{repo address}})
CHECK_MARK = "\u2753"                          # the legal pages' "to check" mark
BLANK_TEXT = (".html", ".txt", ".xml", ".json", ".webmanifest")
NOT_PAGES = ("seo_placeholders.txt",)          # the list of the placeholders itself
# Editorial working notes left in served HTML comments: the Draft: note at the top of a legal page or a check review
# comment. They are never part of a published page (see page_notes below).
NOTE = re.compile(r"<!--\s*(Draft:|check\b).*?-->", re.S | re.I)


def notes_in(rel, data):
    """-> ["Draft:", "check"] for the editorial notes a served page still holds as HTML comments; [] when none."""
    if not rel.endswith(BLANK_TEXT) or rel in NOT_PAGES:
        return []
    text = data.decode("utf-8", "replace")
    found = []
    for m in NOTE.finditer(text):
        label = "Draft:" if m.group(1).lower().startswith("draft") else "check"
        if label not in found:
            found.append(label)
    return found


def page_notes(web, files, new=None):
    """-> ["legal/privacy.html: Draft:", "legal/x.html: check", …] for served pages still holding an editorial note."""
    out = []
    for rel in files:
        labels = notes_in(rel, (new or {}).get(rel) or read(os.path.join(web, rel)))
        if labels:
            out.append(rel + ": " + ", ".join(labels))
    return out


def blanks_in(rel, data):
    """-> (placeholder names, number of check marks) a served file still holds. Marks count in the legal pages only
    (elsewhere the same sign is a help button)."""
    if not rel.endswith(BLANK_TEXT) or rel in NOT_PAGES:
        return [], 0
    text = data.decode("utf-8", "replace")
    return sorted(set(BLANK.findall(text))), (text.count(CHECK_MARK) if rel.startswith("legal/") else 0)


def blanks(web, files, new=None):
    """-> ["legal/privacy.html: {{A}} {{B}}, 3 check marks", …] for every served file with a blank left."""
    out = []
    for rel in files:
        names, marks = blanks_in(rel, (new or {}).get(rel) or read(os.path.join(web, rel)))
        if names or marks:
            out.append(rel + ": " + ", ".join(x for x in (" ".join(names), f"{marks} check mark(s)" if marks else "") if x))
    return out


def placeholder_samples(web, files):
    """-> ["showcase/s9/meta.json", …]: the samples (web/showcase.js) whose pictures are still the marked stand-ins
    (tools/showcase_pack.py --placeholder: meta.json "made": {"placeholder": true}); a meta.json that cannot be read
    counts as one (nothing unchecked goes out)."""
    out = []
    for rel in files:
        if re.fullmatch(r"showcase/[^/]+/meta\.json", rel):
            try:
                made = json.loads(read(os.path.join(web, rel))).get("made") or {}
                if made.get("placeholder") is not False:
                    out.append(rel)
            except (ValueError, AttributeError):
                out.append(rel)
    return out


# The Korean terms page's seller box (legal/terms.html #seller, 제15조): the operator's name, address and phone are in no
# served file (search engines must not index them from the site); the page asks GET /api/seller for them when a person
# opens the box (web/security.js; the values are Worker secrets: deploy/worker/src/seller.js, RUNBOOK W3a). So: no served
# file may hold their old blanks (filling one would put the value in a page), the box's three spans stay empty, and in a
# deployment release the box names this release's API (data-seller-api = --api; RUNBOOK P1). Whether the secrets are set
# is checked on the live Worker after the publish (deploy/verify_site.py "seller": GET /api/seller, and no served file
# holds what it answers): a missing secret leaks nothing (the box shows the contact address), and putting it needs no
# new release.
SELLER_PAGE = "legal/terms.html"
SELLER_BLANKS = ("{{OPERATOR_NAME}}", "{{ADDRESS}}", "{{PHONE}}")
SELLER_FIELDS = ("name", "address", "phone")
SELLER_BOX = re.compile(r"<details\b[^>]*\bid=\"seller\"[^>]*>", re.I)
SELLER_API = re.compile(r"\bdata-seller-api=\"([^\"]*)\"")
SELLER_SPAN = re.compile(r"<span\b[^>]*\bdata-seller=\"([a-z]+)\"[^>]*>(.*?)</span>", re.S | re.I)


def seller_box(web, files, new=None):
    """-> (problems, the box's data-seller-api or None without a box): served files with a seller blank, a seller
    span that is filled or missing."""
    bad = []
    for rel in files:
        if rel.endswith(BLANK_TEXT):
            data = (new or {}).get(rel) or read(os.path.join(web, rel))
            held = [b for b in SELLER_BLANKS if b.encode() in data]
            if held:
                bad.append(f"{rel}: {' '.join(held)} (the seller's name / address / phone are Worker secrets, never in a "
                           "served file: deploy/RUNBOOK.md W3a)")
    if SELLER_PAGE not in files:
        return bad, None
    text = ((new or {}).get(SELLER_PAGE) or read(os.path.join(web, SELLER_PAGE))).decode("utf-8", "replace")
    box = SELLER_BOX.search(text)
    if not box:
        return bad, None
    m = SELLER_API.search(box.group(0))
    spans = {k: v for k, v in SELLER_SPAN.findall(text)}
    for k in SELLER_FIELDS:
        if k not in spans:
            bad.append(f"{SELLER_PAGE}: the seller box has no <span data-seller=\"{k}\"> (web/security.js fills it)")
        elif spans[k].strip():
            bad.append(f"{SELLER_PAGE}: the seller box's \"{k}\" holds text; it must stay empty (the value comes from "
                       "GET /api/seller when the box is opened)")
    return bad, (m.group(1).strip() if m else "")


# The Korean front page's last line, the same details and more (business name, registration number: web/seller_line.js
# asks GET /api/seller?at=front, which answers them only once real payments are on). In the page it is an empty element
# that names the API; the registration number may stand in the terms page alone (deploy/verify_site.py checks that).
FRONT_PAGE = "ko/index.html"
FRONT_LINE = re.compile(r"<div\b[^>]*\bdata-seller-line\b[^>]*>(.*?)</div>", re.S | re.I)


def seller_line(web, files, new=None):
    """-> (problems, the line's data-seller-api or None without a line): the line must be empty in the file."""
    if FRONT_PAGE not in files:
        return [], None
    m = FRONT_LINE.search(((new or {}).get(FRONT_PAGE) or read(os.path.join(web, FRONT_PAGE))).decode("utf-8", "replace"))
    if not m:
        return [], None
    bad = [f"{FRONT_PAGE}: the seller line holds text; it must stay empty (web/seller_line.js fills it from GET "
           "/api/seller?at=front)"] if m.group(1).strip() else []
    api = SELLER_API.search(m.group(0)[:m.start(1) - m.start(0)])
    return bad, (api.group(1).strip() if api else "")


# "Opening soon" (deploy/worker/build_info.py --opening-soon; RUNBOOK §6a): the app page shows it from GET /api/info,
# but the landing pages show it without a script, so their line is part of the served HTML. A page marks it as one block: in the
# repo a comment `<!--soon … /soon-->` (nothing shows), and in a release made with --opening-soon the same words between
# `<!--soon-->` and `<!--/soon-->` (shown). This script writes either form, so a release made without the flag (the
# launch day's) takes every line out again. Every landing page (LANDING, one per language) must hold a block: a
# deployment release with the flag refuses one without (--allow-blanks: a note only). release.json records the flag as
# "opening_soon": true (deploy/verify_site.py compares it with /api/info).
SOON_OFF = re.compile(r"<!--soon (.*?) /soon-->", re.S)
SOON_ON = re.compile(r"<!--soon-->(.*?)<!--/soon-->", re.S)
LANDING = re.compile(r"[a-z]{2}(?:-[a-z]+)?/index\.html")


def soon_html(text, on):
    """-> the HTML with every "opening soon" block shown (on) or a comment (off); the same text when it has none."""
    if on:
        return SOON_OFF.sub(lambda m: "<!--soon-->" + m.group(1) + "<!--/soon-->", text)
    return SOON_ON.sub(lambda m: "<!--soon " + m.group(1) + " /soon-->", text)


def soon_problems(web, files, new):
    """-> (landing pages without a block, blocks a comment cannot hold: a "--" inside), as lines to print."""
    missing, broken = [], []
    for rel in files:
        if not rel.endswith(".html"):
            continue
        text = ((new or {}).get(rel) or read(os.path.join(web, rel))).decode("utf-8", "replace")
        blocks = SOON_OFF.findall(text) + SOON_ON.findall(text)
        if LANDING.fullmatch(rel) and not blocks:
            missing.append(f"{rel}: no \"opening soon\" block (<!--soon … /soon-->)")
        broken += [f"{rel}: an \"opening soon\" block holds \"--\" (a comment cannot)" for b in blocks if "--" in b]
    return missing, broken


# "Packs later" (--packs-later; RUNBOOK §6a): the service is open, but no credit pack is on sale yet (build_info.py run
# without packs, so the app has no buy button). Two more kinds of block, each written in the two forms of the "opening
# soon" one: `later` is shown with the flag and a comment without it, `sale` the other way round. A `sale` block directly
# followed by a `later` block is one sentence in its two versions: `<!--sale-->Packs start at …<!--/sale--><!--later Packs
# are not on sale yet. /later-->`. Where a comment cannot stand, the same sentence is swapped word for word: in the page's
# own JSON-LD (the FAQ there is the one on the page) and in llms.txt. Every landing page holds one such pair: a
# deployment release with the flag refuses one without (--allow-blanks: a note only). Never together with
# --opening-soon, whose note says that packs can be bought from the opening day. release.json records the flag as
# "packs_later": true (deploy/verify_site.py compares it with the packs of /api/info).
BLOCK = r"<!--{0}(?:-->| )(.*?)(?:<!--| )/{0}-->"      # a block of that name in either form
LATER_PAIR = re.compile(BLOCK.format("sale") + BLOCK.format("later"), re.S)
LD_JSON = re.compile(r'(<script type="application/ld\+json">)(.*?)(</script>)', re.S)
LLMS = "llms.txt"


def block_html(text, name, on):
    """-> the HTML with every block of that name shown (on) or a comment (off)."""
    if on:
        return re.sub(rf"<!--{name} (.*?) /{name}-->", lambda m: f"<!--{name}-->{m.group(1)}<!--/{name}-->", text, flags=re.S)
    return re.sub(rf"<!--{name}-->(.*?)<!--/{name}-->", lambda m: f"<!--{name} {m.group(1)} /{name}-->", text, flags=re.S)


def swap_words(text, pairs, on, written=lambda s: s):
    """-> the text with each pair's sentence in the version of this release (written: how the file spells a string)."""
    for sale, later in pairs:
        a, b = (sale, later) if on else (later, sale)
        text = text.replace(written(a), written(b))
    return text


def in_json(s):
    return json.dumps(s, ensure_ascii=False)[1:-1]


def later_html(text, on):
    """-> the HTML as a release with (on) or without (off) --packs-later shows it; the same text when it has no block."""
    pairs = LATER_PAIR.findall(text)
    if pairs:
        text = LD_JSON.sub(lambda m: m.group(1) + swap_words(m.group(2), pairs, on, in_json) + m.group(3), text)
    return block_html(block_html(text, "later", on), "sale", not on)


def later_problems(web, files, new, on):
    """-> (landing pages without the pair, or whose JSON-LD lacks its sentence; blocks a comment cannot hold), as lines."""
    missing, broken = [], []
    for rel in files:
        if not rel.endswith(".html"):
            continue
        text = ((new or {}).get(rel) or read(os.path.join(web, rel))).decode("utf-8", "replace")
        blocks = [b for name in ("later", "sale") for b in re.findall(BLOCK.format(name), text, re.S)]
        broken += [f"{rel}: a \"packs later\" block holds \"--\" (a comment cannot)" for b in blocks if "--" in b]
        if not LANDING.fullmatch(rel):
            continue
        pairs, ld = LATER_PAIR.findall(text), "".join(m[1] for m in LD_JSON.findall(text))
        if len(pairs) != 1:
            missing.append(f"{rel}: {len(pairs) or 'no'} \"packs later\" pair(s), not one (<!--sale-->…<!--/sale--><!--later … /later-->)")
        elif ld and ld.count(in_json(pairs[0][1 if on else 0])) != 1:
            missing.append(f"{rel}: its JSON-LD does not hold the sentence of its \"packs later\" pair once")
    return missing, broken


def read(path):
    with open(path, "rb") as f:
        return f.read()


def keep_made(path, data):
    """A release.json about to be written: the one already at path when the two differ only in "made" (a second run at
    the same commit and values, --made not given), else data. Otherwise each run would write a new "made" time and
    the site's release.json would stop matching the one a tag of the public repository already holds."""
    if not os.path.exists(path):
        return data
    try:
        old, new = json.loads(read(path)), json.loads(data)
    except ValueError:
        return data
    if not isinstance(old, dict) or not isinstance(new, dict) or "made" not in old:
        return data
    return read(path) if {**old, "made": None} == {**new, "made": None} else data


def write_if_changed(path, data):
    """Write bytes only when they differ (a second run leaves every file's time alone). -> True if written."""
    if os.path.exists(path) and read(path) == data:
        return False
    with open(path, "wb") as f:
        f.write(data)
    return True


def served_files(web):
    """Every file the site serves, as paths relative to web/ with "/" (sorted): web_files but those web/.assetsignore
    keeps off the site."""
    ignored = assets_ignored(web)
    return [rel for rel in web_files(web) if rel not in ignored]


def assets_ignored(web):
    """The files web/.assetsignore keeps off the site besides the dot files (its rule ".*"): its rules "/<path>", each
    one file from web/ itself (gitignore syntax: a leading "/" anchors the path there). Any other rule: ReleaseError
    (release.json could no longer list exactly what is uploaded)."""
    p = os.path.join(web, ".assetsignore")
    return assets_ignored_text(read(p).decode("utf-8"), os.path.basename(web)) if os.path.exists(p) else set()


def assets_ignored_text(text, folder="web"):
    """assets_ignored from the file's text (deploy/verify_site.py reads it from a release's commit)."""
    out = set()
    for line in text.splitlines():
        s = line.strip()
        if not s or s.startswith("#") or s == ".*":
            continue
        if not re.fullmatch(r"(?:/[A-Za-z0-9_][A-Za-z0-9_.-]*)+", s):
            raise ReleaseError(f"{folder}/.assetsignore: the rule {s!r} is not one deploy/make_release.py reads "
                               "(\".*\" or \"/<file>\")")
        out.add(s[1:])
    return out


def web_files(web):
    """Every file under web/, as paths relative to web/ with "/" (sorted). Dot files and NOT_SERVED left out."""
    out = []
    for dirpath, dirs, files in os.walk(web):
        dirs[:] = sorted(d for d in dirs if not d.startswith("."))
        for fn in files:
            if fn.startswith("."):
                continue
            rel = os.path.relpath(os.path.join(dirpath, fn), web).replace(os.sep, "/")
            if rel in NOT_SERVED:
                continue
            out.append(rel)
    return sorted(out)


def check_origin(v, what):
    """An https origin and nothing else (no path, no wildcard): a CSP source that names exactly one host."""
    if not re.fullmatch(r"https://[A-Za-z0-9.-]+(:[0-9]{1,5})?", v or ""):
        raise ReleaseError(f"--{what} must be an https origin such as https://api.example.com (no path, no slash at the end)")
    return v


def check_ws_origin(v, what):
    """A wss origin (the agent relay's WebSocket): one host, no path."""
    if not re.fullmatch(r"wss://[A-Za-z0-9.-]+(:[0-9]{1,5})?", v or ""):
        raise ReleaseError(f"--{what} must be a wss origin such as wss://relay.example.com (no path), or give --no-{what}")
    return v


def deployed_origins(a):
    """The arguments -> ({api, signin, storage, relay, media}, deployed). None given = the repo form (placeholders kept);
    any given = a deployment: all three https hosts and the relay (or --no-relay) are needed; --media is optional."""
    media = getattr(a, "media", "")
    if not (a.api or a.signin or a.storage or a.relay or a.no_relay or media):
        return {k: "" for k in PLACEHOLDERS}, False
    if a.relay and a.no_relay:
        raise ReleaseError("give --relay or --no-relay, not both")
    out = {}
    for k in ("api", "signin", "storage"):
        if not getattr(a, k):
            raise ReleaseError(f"a release with hosts needs --api, --signin and --storage (missing: --{k})")
        out[k] = check_origin(getattr(a, k), k)
    if not a.relay and not a.no_relay:
        raise ReleaseError("a release with hosts needs --relay wss://… or --no-relay (no agent relay)")
    out["relay"] = check_ws_origin(a.relay, "relay") if a.relay else ""
    if media and not re.fullmatch(MEDIA_ORIGIN, media):
        raise ReleaseError("--media must be a Cloudflare Pages project's own address, https://<project>.pages.dev (no path, "
                           "no slash at the end): the page takes no other second host (web/sample_boot.js)")
    out["media"] = media or ""
    return out, True


# ---------------------------------------------------------------- the pinned pipeline keys (CRYPTO_FORMAT §9.1)
def b64url_bytes(s):
    """base64url without padding, the one canonical spelling -> bytes, or None."""
    if not isinstance(s, str) or not re.fullmatch(r"[A-Za-z0-9_-]*", s) or len(s) % 4 == 1:
        return None
    b = base64.urlsafe_b64decode(s + "=" * (-len(s) % 4))
    return b if base64.urlsafe_b64encode(b).decode().rstrip("=") == s else None


def on_p256(raw):
    """True if raw is a 65-byte uncompressed point 0x04 || X || Y on P-256."""
    if len(raw) != 65 or raw[0] != 4:
        return False
    x, y = int.from_bytes(raw[1:33], "big"), int.from_bytes(raw[33:], "big")
    p = P256_P
    return x < p and y < p and (y * y - (x * x * x - 3 * x + P256_B)) % p == 0


def check_key(k, where):
    """One pinned key {"kid", "pub"} -> the same dict; ReleaseError if kid is not the first 8 bytes of SHA-256(pub) in hex
    or pub is not a P-256 point. A private part is refused by name ("d", "PRIVATE")."""
    if not isinstance(k, dict) or set(k) != {"kid", "pub"} or any("PRIVATE" in str(v) for v in k.values()):
        raise ReleaseError(f"{where}: a key must be exactly {{\"kid\", \"pub\"}} (the public half only)")
    raw = b64url_bytes(k["pub"])
    if raw is None or not on_p256(raw):
        raise ReleaseError(f"{where}: pub is not the base64url of an uncompressed P-256 point")
    kid = hashlib.sha256(raw).hexdigest()[:16]
    if k["kid"] != kid:
        raise ReleaseError(f"{where}: kid does not match pub (expected {kid})")
    return {"kid": kid, "pub": k["pub"]}


def check_pipeline_keys(obj, where=PIPELINE_KEYS):
    """The pinned list {"v": 1, "keys": [{kid, pub}…]} -> [kid…]; ReleaseError if malformed (an empty list is well formed)."""
    if not isinstance(obj, dict) or set(obj) != {"v", "keys"} or obj.get("v") != 1 or not isinstance(obj.get("keys"), list):
        raise ReleaseError(f'{where}: not {{"v": 1, "keys": [...]}}')
    kids = [check_key(k, where)["kid"] for k in obj["keys"]]
    if len(set(kids)) != len(kids):
        raise ReleaseError(f"{where}: a key is listed twice")
    return kids


def pinned_kids(web, allow_empty=False):
    """web/pipeline_keys.json -> its kids; ReleaseError if missing, malformed or (unless allow_empty) empty."""
    p = os.path.join(web, PIPELINE_KEYS)
    if not os.path.isfile(p):
        raise ReleaseError(f"web/{PIPELINE_KEYS} is missing (the page seals tasks only to a key pinned there)")
    try:
        obj = json.loads(read(p).decode("utf-8"))
    except ValueError:
        raise ReleaseError(f"web/{PIPELINE_KEYS} is not JSON") from None
    kids = check_pipeline_keys(obj, "web/" + PIPELINE_KEYS)
    if not kids and not allow_empty:
        raise ReleaseError(f"web/{PIPELINE_KEYS} pins no key: write the GPU job's public key in with "
                           "deploy/tools/pin_pipeline_key.py, commit it, then make the release")
    return kids


GITHUB_REPO = r"https://github\.com/[A-Za-z0-9](?:[A-Za-z0-9-]{0,37}[A-Za-z0-9])?/(?!\.\.?$)[A-Za-z0-9._-]{1,100}"
SOURCE_TAG = r"[A-Za-z0-9][A-Za-z0-9._-]{0,99}"
SOURCE_TAG_FORM = "release-{short}"   # short: the release commit's first 7 letters (tools/make_service.py tags the same)


def source_tag(commit):
    """The tag of the release of this commit (SOURCE_TAG_FORM), or "" for a commit that is no plain git sha."""
    return SOURCE_TAG_FORM.format(short=commit[:7]) if re.fullmatch(r"[0-9a-f]{7,64}", commit or "") else ""


def check_source(repo, tag, app="", commit=""):
    """release.json "source": the hosted service's public repository and the tag of this release's files
    (source_tag(commit); "app", the app repository, and --source-tag, which may only repeat the tag, only with the
    repository) -> the dict, or None."""
    if not (repo or tag or app):
        return None
    if not repo:
        raise ReleaseError("--source-tag / --source-app need --source-repo (the hosted service's public repository)")
    for v, what in ((repo, "source-repo"), (app, "source-app")):
        if v and (not re.fullmatch(GITHUB_REPO, v) or v.lower().endswith(".git")):
            raise ReleaseError(f"--{what} must be a repository's address, https://github.com/<owner>/<name>")
    if tag and (not re.fullmatch(SOURCE_TAG, tag) or ".." in tag or tag.endswith((".", ".lock"))):
        raise ReleaseError("--source-tag must be a plain tag name such as release-1a2b3c4")
    want = source_tag(commit)
    if not want:
        raise ReleaseError(f"a release that names its source needs a committed copy (this one is {commit or 'unknown'}: "
                           "commit the folders, then run this again)")
    if tag and tag != want:
        raise ReleaseError(f"--source-tag must be {want} (release-<this release's commit's first 7 letters>: one tag "
                           "per release, never moved); leave it out to have it written")
    return {"repo": repo, "tag": want, **({"app": app} if app else {})}


def check_digest(v):
    # Modal names a built image by an object id ("im-…", Image.object_id: modal.com/docs/reference/modal.Image, read
    # 2026-11-24; that page names no content digest); a registry image has a sha256 digest. Either is accepted.
    if not re.fullmatch(r"sha256:[0-9a-f]{64}|im-[A-Za-z0-9]{6,64}", v or ""):
        raise ReleaseError("--image-digest must look like sha256:<64 lower-case hex> or Modal's im-<id>")
    return v


# ---------------------------------------------------------------- the HTML: <script src> and <link rel="stylesheet">
TAG = re.compile(r"<(script|link)\b([^>]*)>", re.I)
ATTR = re.compile(r"""(\s+)([A-Za-z_:][-A-Za-z0-9_:.]*)(?:(\s*=\s*)("[^"]*"|'[^']*'|[^\s"'>]+))?""")
COMMENT = re.compile(r"<!--.*?-->", re.S)
STYLE_BLOCK = re.compile(r"<style\b[^>]*>(.*?)</style>", re.S | re.I)


def parse_attrs(s):
    """'<tag' attribute text -> [(space, name, eq, quoted value or None)] and the rest (e.g. ' /')."""
    attrs, pos = [], 0
    for m in ATTR.finditer(s):
        if m.start() != pos:
            break
        attrs.append((m.group(1), m.group(2), m.group(3), m.group(4)))
        pos = m.end()
    return attrs, s[pos:]


def unquote(v):
    return v[1:-1] if v and v[0] in "\"'" else (v or "")


def redirect_rules(web):
    """The rewrites of web/_redirects that Cloudflare applies with status 200 ("/static/* /:splat 200")."""
    p = os.path.join(web, "_redirects")
    return redirect_rules_text(read(p).decode("utf-8")) if os.path.exists(p) else []


def redirect_rules_text(text):
    """redirect_rules from the file's text (deploy/verify_site.py reads it from a release's commit)."""
    rules = []
    for line in text.splitlines():
        parts = line.split()
        if len(parts) == 3 and not line.lstrip().startswith("#") and parts[2] == "200" and parts[0].endswith("/*") \
                and parts[1].endswith(":splat"):
            rules.append((parts[0][:-1], parts[1][:-len(":splat")]))
    return rules


def resolve(web, html_rel, ref, rules):
    """The file under web/ a reference of an HTML file names -> its path relative to web/; ReleaseError if outside."""
    if re.match(r"^[a-z][a-z0-9+.-]*:|^//", ref, re.I):
        raise ReleaseError(f"{html_rel}: {ref} is not a file of this site (no outside scripts or styles)")
    path = ref.split("#", 1)[0].split("?", 1)[0]
    if path.startswith("/"):
        for prefix, target in rules:
            if path.startswith(prefix):
                path = target + path[len(prefix):]
                break
        rel = path.lstrip("/")
    else:
        rel = os.path.normpath(os.path.join(os.path.dirname(html_rel), path)).replace(os.sep, "/")
    if rel.startswith("../") or rel == ".." or not os.path.isfile(os.path.join(web, rel)):
        raise ReleaseError(f"{html_rel}: {ref} names no file under web/")
    return rel


def html_with_sri(web, html_rel, text, rules):
    """-> the HTML text with integrity + crossorigin on every script / style-sheet tag (outside comments)."""
    comments = [m.span() for m in COMMENT.finditer(text)]

    def in_comment(i):
        return any(a <= i < b for a, b in comments)

    def fix(m):
        if in_comment(m.start()):
            return m.group(0)
        tag, body = m.group(1), m.group(2)
        end_slash = body.endswith("/")
        attrs, rest = parse_attrs(body[:-1] if end_slash else body)
        if rest.strip():   # (e.g. two attributes without a space between them: the rest would be kept as it is, unchecked)
            raise ReleaseError(f"{html_rel}: a <{tag}> tag's attributes cannot be read from {rest.strip()[:60]!r}")
        names = {a[1].lower(): unquote(a[3]) for a in attrs}
        if tag.lower() == "script":
            ref = names.get("src")
        else:
            rels = names.get("rel", "").lower().split()
            ref = names.get("href") if "stylesheet" in rels else None
        if not ref:
            return m.group(0)
        rel = resolve(web, html_rel, ref, rules)
        kept = [a for a in attrs if a[1].lower() not in ("integrity", "crossorigin")]
        out = "<" + tag + "".join(sp + n + ((eq or "") + v if v is not None else "") for sp, n, eq, v in kept)
        out += f' integrity="{sri(read(os.path.join(web, rel)))}" crossorigin="anonymous"' + rest
        return out + ("/" if end_slash else "") + ">"
    return TAG.sub(fix, text)


# ---------------------------------------------------------------- the hosted page: index.html with its files joined
# The site serves web/site.html at / (web/_redirects "/ /site 200"; web/.assetsignore keeps index.html off the site):
# index.html with each run of its script tags loaded as joined files, web/bundle-<first file>.js, and each run of its
# style sheets inside the page, in a <style> (the policy names its hash: style_hashes). So a first visit asks for a few files
# instead of eighty, and the page never stands without its looks: before 2026-12-27 they were files too, and a visit
# that lost one of them on the way (a phone, a VPN) showed the bare page. A script file that does not come:
# web/load_guard.js. The app on your own PC and the open-source copy keep
# index.html and the separate files. Joining keeps what the page does:
# - a run is a row of such tags with only white space and comments between them; anything else in the HTML (an element,
#   text, another kind of tag, e.g. the language packs' inert <script type="text/plain">) ends it, so every script still
#   runs after the same elements;
# - in a run, its style sheets come first, in their order (the cascade keeps its order; a script there waits for them
#   all), then its scripts in theirs; scripts with and without "use strict" are never joined (the first file's
#   directive would decide for all);
# - a file keeps its own tag, as in index.html, where joining could change it: not a file of /static/ itself (relative
#   addresses inside it would change), a byte order mark, a script that reads document.currentScript, a style sheet with
#   @import / @charset / @namespace or an open comment, string or brace at its end, a tag with other attributes (async,
#   defer, media, id …);
# - each joined file and each <style> names its files in comments; a style sheet stands there without its own comments, its
#   relative addresses from the site's root (css_for_page); between two scripts a line ";" (a file that ends without one cannot
#   run into the next).
# What does change: an error thrown while a file's top level runs stops the rest of its joined file (alone, it stopped
# that file only); a syntax error, or a top-level let / const / class name declared in two of its files, stops all of
# it; a later file's top-level functions exist (hoisted) while an earlier file of the same joined file runs. The
# page's tests run the hosted page for that (tests/ui_site_page.js: no page error, the same globals, page and styles).
# A joined file is asked for with "?v=" and the start of its sha256 (asked again on every load: TEMPLATE) and carries an
# integrity attribute. site.html and the joined files are files of the repo like the integrity attributes: written here,
# checked by --check, and deploy/verify_site.py makes them again from the release's index.html and files.
SOURCE_PAGE = "index.html"   # the page as kept in the repo (the app on your own PC, the open-source copy, the tests)
HOSTED_PAGE = "site.html"    # the page the site serves at /
HOSTED_ROUTE = ["/", "/site", "200"]   # its web/_redirects rule (html_handling serves /site from site.html)
BUNDLE_FILE = re.compile(r"bundle-[a-z0-9_]+\.(?:js|css)")   # a joined file (in web/ itself only; .css: an earlier release's)
BUNDLE_HEAD = (b"// /static/", b"/* /static/")              # how a joined file starts (js, css)
RUN_TAG = re.compile(r"<script\b([^>]*)>\s*</script>|<link\b([^>]*)>", re.I)
RUN_GAP = re.compile(r"(?:\s|<!--(?:(?!-->).)*-->)*", re.S)   # (a comment ends at its first "-->", white space one
#   character per step: one way to read a gap, so no backtracking blow-up)
USE_STRICT = re.compile(rb"(?:\s|//[^\n]*(?:\n|\Z)|/\*.*?\*/)*([\"'])use strict\1", re.S)
HOSTED_NOTE = ("<!-- The page the site serves at /: web/index.html with its scripts joined into "
               "web/bundle-*.js and its style sheets inside. Written by deploy/make_release.py; never edit by hand. -->")


def made_here(rel):
    """True for the files a release writes from index.html (site.html, the joined files), not kept by hand."""
    return rel == HOSTED_PAGE or bool(BUNDLE_FILE.fullmatch(rel))


def has_route(redirects_text, route):
    """True if web/_redirects (its text) holds that rule."""
    return any(line.split() == route for line in redirects_text.splitlines() if not line.lstrip().startswith("#"))


def hosts_site_page(redirects_text):
    """True if web/_redirects (its text) serves HOSTED_PAGE at /."""
    return has_route(redirects_text, HOSTED_ROUTE)


def css_apart(t):
    """-> why a style sheet keeps its own tag (joined, it could change or change the next), or ""."""
    depth, i, n = 0, 0, len(t)
    while i < n:
        c = t[i]
        if t.startswith("/*", i):
            j = t.find("*/", i + 2)
            if j < 0:
                return "a comment open at its end"
            i = j + 2
            continue
        if c in "\"'":
            j = i + 1
            while j < n and t[j] not in (c, "\n"):
                j += 2 if t[j] == "\\" else 1
            if j >= n or t[j] != c:
                return "a string open at a line's end"
            i = j + 1
            continue
        if c == "{":
            depth += 1
        elif c == "}":
            depth -= 1
            if depth < 0:
                return "a } without its {"
        elif c == "@" and re.match(r"@(?:import|charset|namespace)\b", t[i:i + 11], re.I):
            return "@import / @charset / @namespace (only allowed at the start of a style sheet)"
        i += 1
    return "a { open at its end" if depth else ""


CSS_PART = re.compile(r"""/\*.*?\*/|url\(\s*("[^"\n]*"|'[^'\n]*'|[^)"'\s]*)\s*\)|"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'""", re.S | re.I)


def css_for_page(ref, text):
    """A style sheet's text as it stands inside a page's <style>: without its comments, and with every relative address
    in it made from the site's root (it was relative to the style sheet's own address)."""
    folder = posixpath.dirname(ref.split("?", 1)[0])

    def part(m):
        if m.group(0).startswith("/*"):
            a, b = text[m.start() - 1:m.start()], text[m.end():m.end() + 1]
            if re.match(r"[\w#.%)\]-]", a) and re.match(r"[\w#.%(\[:-]", b):
                raise ReleaseError(f"{ref}: a comment in the middle of a word ({text[m.start() - 20:m.end() + 20]!r})")
            return ""
        if m.group(1) is None:
            return m.group(0)
        v = unquote(m.group(1))
        if not v or re.match(r"[a-z][a-z0-9+.-]*:|[/#]", v, re.I):
            return m.group(0)
        return f'url("{posixpath.normpath(posixpath.join(folder, v))}")'
    out = re.sub(r"[ \t]+(?=\n)", "", CSS_PART.sub(part, text))
    out = re.sub(r"\n{2,}", "\n", out).strip("\n") + "\n"
    if re.search(r"</?style|<!--|-->", out, re.I):   # (it would end the page's <style>, or hide it from style_hashes)
        raise ReleaseError(f"{ref}: </style or an HTML comment's mark in a style sheet")
    return out


def looks_in_page(web, html_rel, text, rules):
    """A served page's own style sheets (landing.css, howto.css) as <style> in the place of their tags: a page whose style
    sheet is lost on the way stands bare, one file is there or not. A sheet of fonts (@font-face) keeps its tag: without it
    the page has its looks in the device's own letters."""
    comments = [m.span() for m in COMMENT.finditer(text)]

    def fix(m):
        if m.group(2) is None or any(a <= m.start() < b for a, b in comments):
            return m.group(0)
        attrs, rest = parse_attrs(m.group(2).rstrip("/"))
        names = {a[1].lower(): unquote(a[3]) for a in attrs}
        if rest.strip() or names.get("rel", "").lower() != "stylesheet" or not set(names) <= {"rel", "href", "integrity", "crossorigin"}:
            return m.group(0)
        rel = resolve(web, html_rel, names["href"], rules)
        css = read(os.path.join(web, rel)).decode("utf-8")
        if "@font-face" in css or css_apart(css):
            return m.group(0)
        return f"<style>/* /{rel} */\n{css_for_page('/' + rel, css)}</style>"
    # (a page this script wrote before, on a site copy released again: its style sheet as the file is now)
    def anew(m):
        css = os.path.join(web, m.group(1))
        return f"<style>/* /{m.group(1)} */\n{css_for_page('/' + m.group(1), read(css).decode('utf-8'))}</style>" if os.path.isfile(css) else m.group(0)
    return re.sub(r"<style>/\* /([\w./-]+\.css) \*/\n[^<]*</style>", anew, RUN_TAG.sub(fix, text))


def bundle_page(text, rules, data_of):
    """index.html's text (integrity attributes written) -> (site.html's text, {joined file: bytes}, [files kept apart,
    why]). data_of(rel) -> the bytes of web/<rel>, None for no such file; rules = redirect_rules."""
    comments = [m.span() for m in COMMENT.finditer(text)]
    prefix = next((p for p, t in rules if t == "/"), None)   # "/static/" (web/_redirects "/static/* /:splat 200")
    items, apart = [], []
    for m in RUN_TAG.finditer(text):
        if any(a <= m.start() < b for a, b in comments):
            continue
        it = {"start": m.start(), "end": m.end(), "kind": None}
        items.append(it)
        is_js = m.group(1) is not None
        body = m.group(1) if is_js else m.group(2)
        attrs, rest = parse_attrs(body[:-1] if body.endswith("/") else body)
        names = {a[1].lower(): unquote(a[3]) for a in attrs}
        if is_js:
            ref = names.get("src")
            ok = set(names) <= {"src", "integrity", "crossorigin", "type"} and \
                names.get("type", "text/javascript").lower() == "text/javascript"
        else:
            ref = names.get("href")
            ok = names.get("rel", "").lower() == "stylesheet" and set(names) <= {"rel", "href", "integrity", "crossorigin"}
        if rest.strip() or not ref or not ok:   # another kind of tag (an icon, an inert language pack …): ends the run
            continue
        kind = "js" if is_js else "css"
        name = ref[len(prefix):] if prefix and ref.startswith(prefix) else ""
        why = ""
        if not re.fullmatch(r"[A-Za-z0-9_][A-Za-z0-9_.-]*", name) or BUNDLE_FILE.fullmatch(name):
            why = "not a file of /static/ itself"
        else:
            data = data_of(name)
            if data is None:
                raise ReleaseError(f"{SOURCE_PAGE}: {ref} names no file under web/")
            if not name.endswith("." + kind):
                why = f"not a .{kind} file"
            elif data.startswith(b"\xef\xbb\xbf"):
                why = "a byte order mark"
            elif kind == "js" and b"document.currentScript" in data:
                why = "it reads document.currentScript"
            elif kind == "css":
                try:
                    why = css_apart(data.decode("utf-8"))
                except UnicodeDecodeError:
                    why = "not UTF-8"
            else:
                try:
                    data.decode("utf-8")
                except UnicodeDecodeError:
                    why = "not UTF-8"
        if why:
            apart.append(f"{ref}: {why}")
            continue
        it.update(kind=kind, ref=ref, name=name, data=data, strict=bool(kind == "js" and USE_STRICT.match(data)))
    runs, cur, last_end = [], [], 0
    for it in items:
        if it["kind"] is None or (cur and not RUN_GAP.fullmatch(text, last_end, it["start"])):
            if cur:
                runs.append(cur)
            cur = []
        if it["kind"] is not None:
            cur.append(it)
        last_end = it["end"]
    if cur:
        runs.append(cur)
    bundles = {}

    def looks(group):
        return "<style>" + "".join(f"/* {it['ref']} */\n" + css_for_page(it["ref"], it["data"].decode("utf-8")) for it in group) + "</style>"

    def joined(group, ext):
        stem = re.sub(r"[^a-z0-9_]", "_", group[0]["name"].rsplit(".", 1)[0].lower())
        fname, k = f"bundle-{stem}.{ext}", 2
        while fname in bundles:
            fname, k = f"bundle-{stem}_{k}.{ext}", k + 1
        parts = []
        for j, it in enumerate(group):
            parts.append((b";\n" if j else b"") + b"// " + it["ref"].encode() + b"\n")
            parts.append(it["data"] if it["data"].endswith(b"\n") else it["data"] + b"\n")
        data = bundles[fname] = b"".join(parts)
        src = f"{prefix}{fname}?v={sha256_hex(data)[:16]}"
        return f'<script src="{src}" integrity="{sri(data)}" crossorigin="anonymous"></script>'

    out, pos = [], 0
    for run in runs:
        tags = []
        css = [it for it in run if it["kind"] == "css"]
        if css:
            tags.append(looks(css))
        group = []
        for it in (it for it in run if it["kind"] == "js"):
            if group and it["strict"] != group[0]["strict"]:
                tags.append(joined(group, "js"))
                group = []
            group.append(it)
        if group:
            tags.append(joined(group, "js"))
        indent = text[text.rfind("\n", 0, run[0]["start"]) + 1:run[0]["start"]]
        out.append(text[pos:run[0]["start"]])
        out.append(("\n" + indent if indent.strip() == "" else "\n").join(tags))
        for prev, it in zip(run, run[1:]):   # the comments between the run's tags stay, after its joined files' tags
            gap = text[prev["end"]:it["start"]]
            if gap.strip():
                out.append(gap)
        pos = run[-1]["end"]
    out.append(text[pos:])
    page = "".join(out)
    first = page.find("\n") + 1 if page[:9].lower() == "<!doctype" else 0
    return page[:first] + HOSTED_NOTE + "\n" + page[first:], bundles, apart


def mcp_line_ok(text):
    """True for the one line the MCP Registry reads at MCP_PATH: an Ed25519 public key, 32 bytes in base64."""
    m = MCP_LINE.fullmatch(text)
    return bool(m) and base64.b64encode(base64.b64decode(m.group(1))).decode() == m.group(1)


def leftovers(web, new):
    """Files an earlier release wrote (site.html, joined files, MCP_FILE) that this one does not -> [rel] (main removes
    them); ReleaseError for such a name that holds anything else (never removed)."""
    out = []
    for rel in web_files(web):
        if rel == MCP_FILE and rel not in new:
            if not mcp_line_ok(read(os.path.join(web, rel)).decode("utf-8", "replace").strip()):
                raise ReleaseError(f"web/{rel}: a name this script writes, but not a file it wrote: rename it")
            out.append(rel)
        if made_here(rel) and rel not in new:
            data = read(os.path.join(web, rel))
            if not (HOSTED_NOTE.encode() in data if rel == HOSTED_PAGE else data.startswith(BUNDLE_HEAD)):
                raise ReleaseError(f"web/{rel}: a name this script writes, but not a file it wrote: rename it")
            out.append(rel)
    return out


def style_hashes(web, htmls, new=None):
    """'sha256-…' of every inline <style> block's text (the CSP hash of an inline style element), sorted, no doubles;
    new: {file: bytes} of files this run writes."""
    out = set()
    for rel in htmls:
        for m in STYLE_BLOCK.finditer(COMMENT.sub("", (new[rel] if rel in (new or {}) else read(os.path.join(web, rel))).decode("utf-8"))):
            out.add("'sha256-" + base64.b64encode(hashlib.sha256(m.group(1).encode("utf-8")).digest()).decode() + "'")
    return sorted(out)


def fill_origins(line, origins, placeholders=PLACEHOLDERS):
    """A header line with its placeholders replaced by the deployed origins; an empty optional origin (no relay) leaves
    nothing behind, not even its space. Used here and, the same way, by deploy/verify_site.py."""
    for k, ph in placeholders.items():
        v = origins.get(k, "")
        line = line.replace(" " + ph, " " + v if v else "")
    return line


def fill_template(text, origins, deployed, placeholders=PLACEHOLDERS):
    """The comment lines name the placeholders; fill them only on the other lines (and only for a deployment)."""
    if not deployed:
        return text
    return "".join(line if line.startswith("#") else fill_origins(line, origins, placeholders)
                   for line in text.splitlines(keepends=True))


def render_headers(origins, hashes, deployed=False, template=TEMPLATE, placeholders=PLACEHOLDERS):
    out = fill_template(template.replace("{{STYLE_HASHES}}", "".join(" " + h for h in hashes)), origins, deployed,
                        placeholders)
    for line in out.splitlines():
        if len(line) > 2000:   # Cloudflare Workers static assets: 2,000 characters per line
            raise ReleaseError("a header line is longer than 2000 characters")
    if sum(1 for line in out.splitlines() if line.startswith("/")) > 100:   # and at most 100 rules
        raise ReleaseError("more than 100 header rules")
    return out


# ---------------------------------------------------------------- git
GENERATED = (RELEASE, "_headers")                    # what this run writes into web/ (besides the HTML's attributes)


def git_head(repo, folders=None):
    """-> HEAD's sha, + "-dirty" if any of the folders (name -> the files this run writes there) has other changes."""
    folders = folders or {"web": GENERATED}
    try:
        sha = subprocess.run(["git", "-C", repo, "rev-parse", "HEAD"], capture_output=True, text=True, check=True).stdout.strip()
        dirty = subprocess.run(["git", "-C", repo, "status", "--porcelain", "--", *folders], capture_output=True, text=True,
                               check=True).stdout
    except (OSError, subprocess.CalledProcessError):
        return "uncommitted"
    # this run's own outputs do not count; any other change under the folders means the files are not the commit's
    own = {f"{d}/{g}" for d, gs in folders.items() for g in gs}
    other = [l for l in dirty.splitlines() if l[3:].strip() not in own]
    return sha + ("-dirty" if other else "")


# ---------------------------------------------------------------- the run
def plan(web, commit, made, origins, digest, deployed=False, allow_empty_keys=False, allow_blanks=False, soon=False,
         source=None, later=False, mcp=""):
    """-> {path: new bytes} of everything this release writes (HTML first, then site.html and its joined files, then
    release.json over them all)."""
    pinned_kids(web, allow_empty_keys)
    rules = redirect_rules(web)
    every = [f for f in web_files(web) if not made_here(f) and f != MCP_FILE]   # (site.html, the joined files, MCP_FILE: made below)
    ignored = assets_ignored(web)
    files = [f for f in every if f not in ignored]
    htmls = [f for f in every if f.endswith(".html")]
    out = {}
    for rel in htmls:
        old = read(os.path.join(web, rel)).decode("utf-8")
        new = html_with_sri(web, rel, later_html(soon_html(old, soon), later), rules)
        if deployed and rel in files:   # (the repo's own pages keep the tags; site.html below has its looks inside in both)
            new = looks_in_page(web, rel, new, rules)
        if new != old:
            out[rel] = new.encode("utf-8")
    if LLMS in every:   # (plain text: the landing pages' sentences, swapped as in their JSON-LD)
        old = read(os.path.join(web, LLMS)).decode("utf-8")
        new = swap_words(old, [p for rel in htmls if LANDING.fullmatch(rel)
                               for p in LATER_PAIR.findall(read(os.path.join(web, rel)).decode("utf-8"))], later)
        if new != old:
            out[LLMS] = new.encode("utf-8")
    redirects = os.path.join(web, "_redirects")
    hosted = os.path.exists(redirects) and hosts_site_page(read(redirects).decode("utf-8"))
    if hosted != (SOURCE_PAGE in ignored) or (hosted and SOURCE_PAGE not in every):
        raise ReleaseError(f"web/_redirects serves {HOSTED_PAGE} at / (\"{' '.join(HOSTED_ROUTE)}\") exactly when "
                           f"web/.assetsignore keeps /{SOURCE_PAGE} off the site, and {HOSTED_PAGE} is made from "
                           f"web/{SOURCE_PAGE}: one of the three is missing")
    if hosted:
        page, joined, _ = bundle_page((out.get(SOURCE_PAGE) or read(os.path.join(web, SOURCE_PAGE))).decode("utf-8"), rules,
                                      lambda rel: read(os.path.join(web, rel)) if os.path.isfile(os.path.join(web, rel))
                                      else None)
        out[HOSTED_PAGE] = page.encode("utf-8")
        out.update(joined)
        files = sorted(files + [HOSTED_PAGE, *joined])
    if mcp:
        if not mcp_line_ok(mcp):
            raise ReleaseError("--mcp-registry: not the registry's line \"v=MCPv1; k=ed25519; p=<the public key, 44 characters>\"")
        if not os.path.exists(redirects) or not has_route(read(redirects).decode("utf-8"), MCP_ROUTE):
            raise ReleaseError(f"--mcp-registry: web/_redirects has no rule \"{' '.join(MCP_ROUTE)}\"")
        out[MCP_FILE] = (mcp + "\n").encode("utf-8")
        files = sorted(files + [MCP_FILE])
    missing, broken = soon_problems(web, htmls, out)
    bad = broken + (missing if soon and deployed and not allow_blanks else [])   # (without the flag no line shows)
    if bad:
        raise ReleaseError("\"opening soon\" (--opening-soon, RUNBOOK §6a):\n  " + "\n  ".join(bad))
    missing, broken = later_problems(web, htmls, out, later)
    bad = broken + (missing if later and deployed and not allow_blanks else [])
    if bad:
        raise ReleaseError("\"packs later\" (--packs-later, RUNBOOK §6a):\n  " + "\n  ".join(bad))
    seller_bad, seller_api = seller_box(web, files, out)
    line_bad, line_api = seller_line(web, files, out)
    if seller_bad or line_bad:   # never, not even in a test release: the values would be in a served file
        raise ReleaseError("the seller's details must not be in a served file:\n  " + "\n  ".join(seller_bad + line_bad))
    for page_rel, what, named in ((SELLER_PAGE, "box", seller_api), (FRONT_PAGE, "line", line_api)):
        if deployed and named is not None and named != origins.get("api") and not allow_blanks:
            raise ReleaseError(f"{page_rel}: the seller {what}'s data-seller-api is {named or 'empty'!r}, not --api "
                               f"{origins.get('api')} (set it as the meta of index.html: deploy/RUNBOOK.md P1)")
    # the page's second picture host = --media, exactly (else the policy blocks every picture): the source page whether
    # it is served or not (a hosted site keeps it off: web/.assetsignore), and the page made from it
    for rel in [r for r in (SOURCE_PAGE, HOSTED_PAGE) if r in out or r in every]:
        m = MEDIA_META.search((out[rel] if rel in out else read(os.path.join(web, rel))).decode("utf-8"))
        meta = m.group(1) if m else ""
        if meta != (origins.get("media", "") if deployed else ""):
            raise ReleaseError(f"{rel}: <meta name=\"willtoon-media\"> is {meta or 'empty'!r}, not --media "
                               f"{origins.get('media') or '(none)'} (the repo form keeps it empty)")
    left = blanks(web, files, out)
    if left and deployed and not allow_blanks:   # a site must not go out with unfilled legal or contact values
        raise ReleaseError("these pages still hold blanks to fill in by hand (see web/seo_placeholders.txt and the "
                           "legal pages' own notes):\n  " + "\n  ".join(left))
    notes = page_notes(web, files, out)
    if notes:   # never, not even in a test release: editorial working notes do not belong in a published page
        raise ReleaseError("these pages still hold a Draft: or check note (remove it from the served page):\n  "
                           + "\n  ".join(notes))
    ph = placeholder_samples(web, files)
    if ph and deployed and not allow_blanks:   # a sample's stand-in pictures never go out as the app's result
        raise ReleaseError("these samples still hold placeholder pictures (pack the real ones with tools/showcase_pack.py "
                           "--set):\n  " + "\n  ".join(ph))
    hashes = {}
    for rel in files:
        hashes[rel] = sha256_hex(out[rel] if rel in out else read(os.path.join(web, rel)))
    rel_obj = {"v": 1, "commit": commit, "made": made, "files": hashes}
    if soon:
        rel_obj["opening_soon"] = True
    if later:
        rel_obj["packs_later"] = True
    if deployed:   # the hosts the served headers must name, exactly ("" = no relay)
        rel_obj["origins"] = {k: origins.get(k, "") for k in PLACEHOLDERS if k != "media" or origins.get(k)}
    if digest:
        rel_obj["gpu_image"] = {"digest": digest, "note": GPU_NOTE}
    if source:   # the public repository and the tag of this release's files (check_source)
        rel_obj["source"] = source
    out[RELEASE] = (json.dumps(rel_obj, indent=1, ensure_ascii=False, sort_keys=False) + "\n").encode("utf-8")
    out["_headers"] = render_headers(origins, style_hashes(web, htmls + ([HOSTED_PAGE] if hosted else []), out), deployed).encode("utf-8")
    return out


def stale(web, new):
    """The paths whose bytes on disk differ from the plan (release.json: its "made" time does not count)."""
    bad = []
    for rel, data in new.items():
        p = os.path.join(web, rel)
        if not os.path.exists(p):
            bad.append(rel)
            continue
        if rel == RELEASE:
            try:
                a, b = json.loads(read(p)), json.loads(data)
            except ValueError:
                bad.append(rel)
                continue
            a.pop("made", None)
            b.pop("made", None)
            if a != b:
                bad.append(rel)
        elif read(p) != data:
            bad.append(rel)
    return bad


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    ap.add_argument("--web", default=WEB)
    ap.add_argument("--commit", default="")
    ap.add_argument("--made", default="")
    ap.add_argument("--api", default="")
    ap.add_argument("--signin", default="")
    ap.add_argument("--storage", default="")
    ap.add_argument("--relay", default="", help="the agent relay's WebSocket origin, wss://<relay host>")
    ap.add_argument("--no-relay", action="store_true", help="a service without the agent relay")
    ap.add_argument("--media", default="", help="optional: the samples' pictures' second host, https://<project>.pages.dev "
                    "(deploy/make_media.py; index.html's <meta name=\"willtoon-media\"> must name it)")
    ap.add_argument("--image-digest", default="")
    ap.add_argument("--allow-empty-keys", action="store_true",
                    help="for tests only: make a release although web/pipeline_keys.json pins no key")
    ap.add_argument("--allow-blanks", action="store_true",
                    help="for tests and rehearsals only: a deployment release although pages still hold {{…}} blanks "
                    "or samples still hold placeholder pictures (a Draft: or check comment note is always refused)")
    ap.add_argument("--opening-soon", action="store_true",
                    help="the landing pages show their \"opening soon\" line (the same switch as deploy/worker/"
                    "build_info.py --opening-soon; RUNBOOK §6a); without it every line is a comment again (launch day). "
                    "Give --check the same")
    ap.add_argument("--packs-later", action="store_true",
                    help="the service is open, but no credit pack is on sale yet: the pricing page and the landing pages' "
                    "price answer say so (with a Worker built without packs; RUNBOOK §6a); without it they are as always "
                    "(the day buying goes on). Not together with --opening-soon. Give --check the same")
    ap.add_argument("--mcp-registry", default="", metavar="LINE", help="the public line that proves this domain to the MCP "
                    f"Registry (\"v=MCPv1; k=ed25519; p=…\"), served at {MCP_PATH}; without it that address answers 404. "
                    "Give --check the same")
    ap.add_argument("--source-repo", default="", help="the hosted service's public repository, "
                    "https://github.com/OWNER/NAME (the tag is written: release-<this release's commit's first 7 letters>)")
    ap.add_argument("--source-tag", default="", help="the tag there that holds this release's files: only that same "
                    "release-<7 letters> (written without it)")
    ap.add_argument("--source-app", default="", help="the app repository (the app for your own computer), "
                    "https://github.com/OWNER/NAME")
    ap.add_argument("--check", action="store_true")
    a = ap.parse_args(argv)
    try:
        if a.opening_soon and a.packs_later:
            raise ReleaseError("give --opening-soon or --packs-later, not both (the \"opening soon\" note says that credit "
                               "packs can be bought from the opening day)")
        web = os.path.abspath(a.web)
        if not os.path.isdir(web):
            raise ReleaseError(f"no folder {web}")
        origins, deployed = deployed_origins(a)
        digest = check_digest(a.image_digest) if a.image_digest else ""
        folders = {os.path.basename(web): GENERATED}
        commit = a.commit or git_head(os.path.dirname(web), folders)
        source = check_source(a.source_repo, a.source_tag, a.source_app, commit)
        made = a.made or datetime.datetime.now(datetime.timezone.utc).replace(microsecond=0).isoformat().replace("+00:00", "Z")
        new = plan(web, commit, made, origins, digest, deployed, a.allow_empty_keys, a.allow_blanks, a.opening_soon,
                   source, a.packs_later, a.mcp_registry.strip())
        if not a.made:   # a second run with nothing changed but the time: release.json stays as it is
            new[RELEASE] = keep_made(os.path.join(web, RELEASE), new[RELEASE])
        old = leftovers(web, new)
    except ReleaseError as e:
        print("make_release: " + str(e), file=sys.stderr)
        return 2
    if a.check:
        bad = stale(web, new)
        for rel in bad:
            print("stale: " + rel)
        for rel in old:
            print(f"stale: {rel} (an earlier release's; this one makes no such file: run without --check to remove it)")
            bad.append(rel)
        if commit.endswith("-dirty") or commit == "uncommitted":
            print("stale: web/ has changes that are not committed (" + commit + ")")
            bad.append("commit")
        print("release " + ("is up to date" if not bad else "is NOT up to date"))
        return 1 if bad else 0
    for rel, data in new.items():
        if write_if_changed(os.path.join(web, rel), data):
            print("wrote " + rel)
    for rel in old:
        os.remove(os.path.join(web, rel))
        print("removed " + rel + " (an earlier release's)")
    if not deployed:
        print("note: _headers keeps the placeholders " + " ".join(PLACEHOLDERS.values()) + ": fill them before deploying")
    left = blanks(web, [r for r in json.loads(new[RELEASE])["files"]], new)
    if left:
        print(f"note: {len(left)} page(s) still hold blanks to fill in by hand; a deployment release refuses them:")
        for ln in left:
            print("  " + ln)
    _, seller_api = seller_box(web, json.loads(new[RELEASE])["files"], new)
    _, line_api = seller_line(web, json.loads(new[RELEASE])["files"], new)
    for page_rel, what, named in ((SELLER_PAGE, "box", seller_api), (FRONT_PAGE, "line", line_api)):
        if deployed and named is not None and named != origins.get("api"):   # (only with --allow-blanks here)
            print(f"note: {page_rel}'s seller {what} names {named or 'no API'!r}, not --api: its {what} cannot load (P1)")
    ph = placeholder_samples(web, json.loads(new[RELEASE])["files"])
    if ph:
        print(f"note: {len(ph)} sample(s) still hold placeholder pictures; a deployment release refuses them:")
        for rel in ph:
            print("  " + rel)
    if a.opening_soon:
        missing, _ = soon_problems(web, [r for r in json.loads(new[RELEASE])["files"]], new)
        print("opening soon: ON (the landing pages' lines shown; build the Worker with build_info.py --opening-soon too)")
        if missing:
            print(f"note: {len(missing)} landing page(s) have no \"opening soon\" block; a deployment release refuses them:")
            for ln in missing:
                print("  " + ln)
    if a.packs_later:
        missing, _ = later_problems(web, [r for r in json.loads(new[RELEASE])["files"]], new, True)
        print("packs later: ON (the pages say that no credit pack is on sale yet; build the Worker with build_info.py "
              "without packs)")
        if missing:
            print(f"note: {len(missing)} landing page(s) without it; a deployment release refuses them:")
            for ln in missing:
                print("  " + ln)
    if a.allow_empty_keys and not pinned_kids(web, True):
        print(f"note: web/{PIPELINE_KEYS} pins no key (--allow-empty-keys): not a release to deploy")
    if commit.endswith("-dirty") or commit == "uncommitted":
        print("note: web/ has uncommitted changes (" + commit + "): commit and tag them, then run this again")
    print(f"release: {len(json.loads(new[RELEASE])['files'])} files, commit {commit}"
          + (f", source {source['repo']} tag {source['tag']}" if source else ""))
    return 0


if __name__ == "__main__":
    sys.exit(main())
