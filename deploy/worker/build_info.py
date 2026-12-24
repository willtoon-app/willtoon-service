# SPDX-License-Identifier: AGPL-3.0-only
"""Build what GET /api/info answers in the cloud (DESIGN.md "Worker routes"): transapp.langs.describe() + the cloud's
features, written at deploy time to deploy/worker/info.json and, as an ES module the Worker imports, to
deploy/worker/src/info_data.js. Run with the repo's Python before `wrangler deploy`:

    python deploy/worker/build_info.py --supabase-url https://<project>.supabase.co --supabase-key <publishable key>

The publishable (anon) key is public by design (the page needs it to sign in); never pass the service key here.
The font lists are the keys whose own file is in this repo's `fonts/` folder (`langs.describe(shipped_only=True)`), not
the fonts of the machine this runs on: the GPU container image has no system fonts, so a key offered from here that the
image lacks would be replaced silently at lettering time. The "faces" (the files the page's @font-face loads from
/fonts/<file>) name those fonts' WOFF2 copies in fonts/web/ (web_faces; deploy/tools/put_fonts.sh puts them into the bucket).
"""
import argparse
import base64
import hashlib
import json
import os
import re
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.abspath(os.path.join(HERE, "..", ".."))
sys.path.insert(0, REPO)

from transapp import __version__, langs  # noqa: E402


def packs_of(values, field):
    """'CREDITS|VALUE|LABEL' (LABEL optional, e.g. a price text) -> [{credits, <field>: VALUE, label}]."""
    out = []
    for v in values or []:
        parts = [p.strip() for p in v.split("|")]
        if len(parts) < 2 or not parts[0].isdigit() or not parts[1]:
            sys.exit(f"refused: {v!r} is not CREDITS|{field.upper()}[|LABEL]")
        out.append({"credits": int(parts[0]), field: parts[1], "label": parts[2] if len(parts) > 2 else ""})
    return out


WEB_FONTS = os.path.join(REPO, "fonts", "web")


def web_faces(faces):
    """The cloud page's fonts: each shipped font's WOFF2 copy (fonts/web/<name>.woff2, deploy/tools/web_fonts.py: the
    same font in a fifth of the bytes) in place of its .ttf; the local server keeps naming the .ttf files. Refused when
    a copy is missing (a face the page would ask for in vain). -> [face]"""
    out, missing = [], []
    for f in faces:
        web = os.path.splitext(f["file"])[0] + ".woff2"
        if not os.path.isfile(os.path.join(WEB_FONTS, web)):
            missing.append(web)
        out.append({**f, "file": web})
    if missing:
        sys.exit("refused: no fonts/web/" + ", fonts/web/".join(missing) + " (python deploy/tools/web_fonts.py makes them)")
    return out


# Polar's hosts: the Checkout Link is the `url` the API answers (polar.sh/docs/features/checkout/links, read 2026-12-10;
# no host is named there, the API itself is api.polar.sh / sandbox-api.polar.sh): so polar.sh or any subdomain of it
POLAR_HOST_RE = re.compile(r"(?:[a-z0-9-]+\.)*polar\.sh")


def pay_of(polar_links):
    """The buy buttons' values (the page shows a button only for a pack whose value is given; none = no buy button).
    Polar: one Checkout Link per pack, https on a polar.sh host."""
    pay = {}
    if polar_links:
        packs = packs_of(polar_links, "link")
        for k in packs:
            m = re.fullmatch(r"https://([^\s/?#:@]+)/[^\s]*", k["link"])
            if not m:
                sys.exit(f"refused: {k['link']!r} is not an https Checkout Link")
            if not POLAR_HOST_RE.fullmatch(m.group(1).lower()):
                sys.exit(f"refused: {k['link']!r} is not on a polar.sh host (a Checkout Link from Polar's dashboard)")
        pay["polar"] = {"packs": packs}
    return pay


def b64url_bytes(s):
    if not isinstance(s, str) or not s or set(s) - set(B64URL_CHARS) or len(s) % 4 == 1:
        return None
    b = base64.urlsafe_b64decode(s + "=" * (-len(s) % 4))
    return b if base64.urlsafe_b64encode(b).decode().rstrip("=") == s else None


B64URL_CHARS = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_"


def crypto_of(pipeline_key_file, build_commit):
    """features.crypto (CONTRACT §5.2, CRYPTO_FORMAT §9.1): the pipeline's public key {kid, pub} from a JSON file (the
    public half only; the operator makes the pair once, the private half goes to the GPU job's secret store), and the
    commit of the page being served. Without a key file: "pipeline": null (the Worker then refuses every task with
    crypto_not_set_up)."""
    pipeline = None
    if pipeline_key_file:
        with open(pipeline_key_file, encoding="utf-8") as f:
            k = json.load(f)
        if not isinstance(k, dict) or "d" in k or any("PRIVATE" in str(v) for v in k.values()):
            sys.exit("refused: the pipeline key file must hold the public half only: {\"kid\": …, \"pub\": …}")
        pub = b64url_bytes(k.get("pub"))
        if not pub or len(pub) != 65 or pub[0] != 4:
            sys.exit("refused: pub is not the base64url of a 65-byte uncompressed P-256 point")
        kid = hashlib.sha256(pub).hexdigest()[:16]
        if k.get("kid") != kid:
            sys.exit(f"refused: kid does not match pub (expected {kid})")
        pipeline = {"kid": kid, "pub": k["pub"]}
    if build_commit and not re.fullmatch(r"[0-9A-Za-z._-]{1,64}", build_commit):
        sys.exit("refused: --build must be a commit id or tag (letters, digits, . _ -)")
    return {"v": 1, "pipeline": pipeline, "build": build_commit or ""}


def build(supabase_url, supabase_key, ocr_engines, model_label, providers=("google",), legal=True, pay=None,
          crypto=None, opening_soon=False):
    ocr = {}
    for s in langs.SOURCES.values():
        for e in s.ocr:
            ocr[e] = True if e == "vlm" else e in ocr_engines
    info = {
        "version": __version__,
        "installed": {"layout": True, "lama": True, "ocr": ocr, "llm": True},
        # shipped_only: the GPU container image has no system fonts, so a key whose file is not in fonts/ would be
        # offered and then silently replaced (Section 2 of REVIEW_DSW1_Part2). The local server keeps its system fonts.
        **langs.describe(shipped_only=True),
        "features": {
            "cloud": True,
            "links": False,             # pages as files only
            "uploads": "direct",        # POST /api/projects (JSON) -> presigned PUT per file, then POST …/start
            "events": "poll",           # no /api/events: poll GET /api/projects/{id} while a project is active
            "stop": False,
            "download": False,
            # the page signs in with Supabase Auth's REST API (e-mail link / code, and these OAuth providers)
            "signin": {"provider": "supabase", "url": supabase_url, "key": supabase_key, "providers": list(providers)},
            "legal": legal,             # footer links to web/legal/terms.html, privacy.html, refund.html
            "pay": pay or {},           # buy buttons (pay_of); {} = no buy button anywhere (free pages only)
            # the encrypted dialect: the pipeline's public key and the served page's commit (crypto_of)
            "crypto": crypto or {"v": 1, "pipeline": None, "build": ""},
        },
        "limits": {},                   # laid over by the Worker at run time (limits.js)
        "models": {"default": {"label": model_label, "default": True}},
    }
    info["faces"] = web_faces(info["faces"])
    if opening_soon:   # the site is public, new accounts are not taken yet (src/soon.js; absent = open)
        info["features"]["opening_soon"] = True
    return info


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--supabase-url", default=os.environ.get("TRANSAPP_SUPABASE_URL", "https://YOUR-PROJECT.supabase.co"))
    ap.add_argument("--supabase-key", default=os.environ.get("TRANSAPP_SUPABASE_PUBLISHABLE_KEY", "YOUR-PUBLISHABLE-KEY"))
    ap.add_argument("--ocr", default="manga-ocr,paddle-ko,paddle-en,paddle-ru,paddle-latin,paddle-cyr",
                    help="OCR engines the pipeline's image has (comma-separated; vlm is always on)")
    ap.add_argument("--model-label", default="cloud translator")
    ap.add_argument("--signin-providers", default="google",
                    help="OAuth providers switched on in Supabase Auth, comma-separated (empty = e-mail only)")
    ap.add_argument("--no-legal", action="store_true", help="no footer links to the legal pages")
    ap.add_argument("--opening-soon", action="store_true",
                    help="\"opening soon\": the site is public, but only the accounts in the Worker secret "
                    "OPENING_SOON_ALLOW may use the service (src/soon.js); the page shows \"Opening soon\" instead of "
                    "its sign-in (deploy/RUNBOOK.md section 6a). Build without it on launch day")
    ap.add_argument("--polar-link", action="append", default=[], metavar="CREDITS|CHECKOUT_LINK[|LABEL]",
                    help="one Polar Checkout Link per pack (https, a polar.sh host), e.g. "
                    "'1500|https://buy.polar.sh/polar_cl_…|$7.49' (repeat)")
    ap.add_argument("--pipeline-key", default="", metavar="FILE",
                    help="JSON file with the pipeline's PUBLIC key {\"kid\": …, \"pub\": …} (CRYPTO_FORMAT §9.1)")
    ap.add_argument("--build", default="", help="the commit (or tag) of the web/ files being served")
    ap.add_argument("--out", default=HERE, help="folder for info.json (src/info_data.js goes next to the Worker's code)")
    a = ap.parse_args(argv)
    if "service_role" in a.supabase_key or a.supabase_key.startswith("sb_secret_"):
        sys.exit("refused: that is the secret service key; the page gets the publishable key only")
    info = build(a.supabase_url.rstrip("/"), a.supabase_key, {e.strip() for e in a.ocr.split(",") if e.strip()},
                 a.model_label, [p.strip() for p in a.signin_providers.split(",") if p.strip()], not a.no_legal,
                 pay_of(a.polar_link),
                 crypto_of(a.pipeline_key, a.build), a.opening_soon)
    text = json.dumps(info, ensure_ascii=False, indent=1)
    with open(os.path.join(a.out, "info.json"), "w", encoding="utf-8") as f:
        f.write(text + "\n")
    with open(os.path.join(HERE, "src", "info_data.js"), "w", encoding="utf-8") as f:
        f.write("// Written by deploy/worker/build_info.py (do not edit by hand): what GET /api/info answers.\n")
        f.write("export default " + text + ";\n")
    print(f"info.json: {len(info['langs'])} languages, {sum(len(v['target']['fonts']) for v in info['langs'].values())} "
          f"fonts, {len(info['faces'])} font files")
    if a.opening_soon:
        print("opening soon: ON (only the accounts in the Worker secret OPENING_SOON_ALLOW; launch day: build without "
              "--opening-soon)")


if __name__ == "__main__":
    main()
