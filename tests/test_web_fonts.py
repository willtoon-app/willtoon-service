# SPDX-License-Identifier: AGPL-3.0-only
"""The hosted page's fonts are the WOFF2 copies of fonts/ (deploy/tools/web_fonts.py): the repo's copies are current
(each made from the fonts/ file there now, the plain WOFF2 form: the font's tables, no metadata block), /api/info's faces
(deploy/worker/build_info.py) name them and nothing else, build_info refuses a missing copy, the check fails a stale,
changed, left-over or unrecorded copy, put_fonts.sh puts the copies (as font/woff2), and the GPU job's image leaves them
out (deploy/modal_app.py). The Python standard library
only (no brotli: nothing is decompressed here). Usage: <python> tests/test_web_fonts.py"""
import hashlib
import os
import re
import shutil
import struct
import subprocess
import sys

REPO = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
sys.path.insert(0, REPO)
sys.path.insert(0, os.path.join(REPO, "deploy", "tools"))
sys.path.insert(0, os.path.join(REPO, "deploy", "worker"))
import web_fonts  # noqa: E402
from tests.fake_llm import Check, scratch_dir  # noqa: E402

check = Check()
FONTS, WEB = web_fonts.FONTS, web_fonts.WEB

# ---- the repo's copies
bad = web_fonts.check()
check(not bad, "every fonts/*.ttf has its current WOFF2 copy in fonts/web/, nothing else is there: " + "; ".join(bad[:3]))
names = web_fonts.shipped()
check(len(names) >= 20 and all(n.endswith(".ttf") for n in names), f"the shipped fonts are found ({len(names)})")
ttf = sum(os.path.getsize(os.path.join(FONTS, n)) for n in names)
woff = sum(os.path.getsize(os.path.join(WEB, web_fonts.web_name(n))) for n in names)
check(woff < ttf * 0.5, f"the copies are under half the bytes ({woff} of {ttf})")
nanum = os.path.getsize(os.path.join(WEB, "NanumGothic-Regular.woff2"))
check(nanum < 450_000, f"the Korean samples' font: {nanum} bytes (the .ttf 2 MB, 557 KB as the network compressed it)")
for n in names:
    with open(os.path.join(WEB, web_fonts.web_name(n)), "rb") as f:
        flavor, tables, mlen, plen = web_fonts.woff2_tables(f.read())
    if mlen or plen or "name" not in tables or "cmap" not in tables:
        check(False, f"{n}: its copy holds the font only, its name table kept")
        break
else:
    check(True, "every copy: no WOFF metadata or private block, its name (copyright, licence) and cmap tables kept")
check(len(web_fonts.KNOWN_TAGS) == 63 and web_fonts.KNOWN_TAGS[8] == "cvt " and web_fonts.KNOWN_TAGS[62] == "Sill",
      "WOFF2's 63 known table tags in their order")

# ---- /api/info's faces: the copies
import build_info  # noqa: E402

info = build_info.build("https://example.supabase.co", "sb_publishable_x", {"manga-ocr"}, "m")
files = [f["file"] for f in info["faces"]]
check(files and all(f.endswith(".woff2") and os.path.isfile(os.path.join(WEB, f)) for f in files),
      f"build_info names the WOFF2 copies ({len(files)} faces), each in fonts/web/")
with open(os.path.join(REPO, "deploy", "worker", "src", "info_data.js"), encoding="utf-8") as f:
    data = f.read()
check(not re.search(r'"file": "[^"]+\.ttf"', data) and len(re.findall(r'"file": "[^"]+\.woff2"', data)) == len(files),
      "the repo's info_data.js names the copies, no .ttf (build_info.py written again)")
from transapp.worker import fonts as _fonts  # noqa: E402
check(all(f["file"].endswith(".ttf") for f in _fonts.faces()), "the local server keeps naming the .ttf files")

old_web = build_info.WEB_FONTS
try:
    build_info.WEB_FONTS = scratch_dir("web_fonts", "empty")
    try:
        build_info.web_faces([{"family": "A", "weight": 400, "style": "normal", "file": "A-Regular.ttf"}])
        check(False, "build_info refuses a face without its copy")
    except SystemExit as e:
        check("fonts/web/A-Regular.woff2" in str(e) and "web_fonts.py" in str(e), f"build_info refuses a face without its copy ({e})")
finally:
    build_info.WEB_FONTS = old_web

# ---- the check, on a made-up fonts folder: one real (small) font and its real copy
d = scratch_dir("web_fonts", "fonts")
web = os.path.join(d, "web")
os.makedirs(web)
SMALL = "ComicNeue-Regular"
shutil.copy(os.path.join(FONTS, SMALL + ".ttf"), d)
shutil.copy(os.path.join(WEB, SMALL + ".woff2"), web)
rec = web_fonts.read_record()
with open(os.path.join(web, web_fonts.RECORD), "w", encoding="utf-8") as f:
    f.write(web_fonts.RECORD_HEAD + f"{SMALL}.woff2 {rec[SMALL + '.woff2'][0]} {rec[SMALL + '.woff2'][1]}\n")
check(web_fonts.check(d, web) == [], "a font with its recorded copy: ok")


def fails(why, needle):
    got = web_fonts.check(d, web)
    check(any(needle in g for g in got), f"{why}: {needle!r} in {got}")


def put(path, data):
    with open(path, "wb") as f:
        f.write(data)


ttf_bytes = open(os.path.join(d, SMALL + ".ttf"), "rb").read()
cp_bytes = open(os.path.join(web, SMALL + ".woff2"), "rb").read()
put(os.path.join(d, SMALL + ".ttf"), ttf_bytes[:-4] + b"\0\0\0\1")
fails("the .ttf replaced, the copy not made again", "made from another fonts/")
put(os.path.join(d, SMALL + ".ttf"), ttf_bytes)
put(os.path.join(web, SMALL + ".woff2"), cp_bytes[:-1] + bytes([cp_bytes[-1] ^ 1]))
fails("the copy changed after it was made", "not the file MADE_FROM.txt records")
# a copy with a metadata block (its header's metaLength), recorded as it is: the check reads the header
meta = cp_bytes[:32] + struct.pack(">I", 1) + cp_bytes[36:]   # metaLength (header bytes 32-35)
put(os.path.join(web, SMALL + ".woff2"), meta)
with open(os.path.join(web, web_fonts.RECORD), "w", encoding="utf-8") as f:
    f.write(f"{SMALL}.woff2 {hashlib.sha256(ttf_bytes).hexdigest()} {hashlib.sha256(meta).hexdigest()}\n")
fails("a copy with a WOFF metadata block", "metadata or private block")
put(os.path.join(web, SMALL + ".woff2"), ttf_bytes)
with open(os.path.join(web, web_fonts.RECORD), "w", encoding="utf-8") as f:
    f.write(f"{SMALL}.woff2 {hashlib.sha256(ttf_bytes).hexdigest()} {hashlib.sha256(ttf_bytes).hexdigest()}\n")
fails("the .ttf itself under the copy's name", "not a WOFF2 file")
# another font's copy under this name, recorded: its tables are not this font's
other = open(os.path.join(WEB, "RussoOne-Regular.woff2"), "rb").read()
put(os.path.join(web, SMALL + ".woff2"), other)
with open(os.path.join(web, web_fonts.RECORD), "w", encoding="utf-8") as f:
    f.write(f"{SMALL}.woff2 {hashlib.sha256(ttf_bytes).hexdigest()} {hashlib.sha256(other).hexdigest()}\n")
fails("another font's copy under this name", "other tables than the font's")
put(os.path.join(web, SMALL + ".woff2"), cp_bytes)
with open(os.path.join(web, web_fonts.RECORD), "w", encoding="utf-8") as f:
    f.write("")
fails("a copy the record does not name", "not in MADE_FROM.txt")
with open(os.path.join(web, web_fonts.RECORD), "w", encoding="utf-8") as f:
    f.write(f"{SMALL}.woff2 {rec[SMALL + '.woff2'][0]} {rec[SMALL + '.woff2'][1]}\nGone-Regular.woff2 {'0' * 64} {'0' * 64}\n")
fails("a record line of no font", "names Gone-Regular.woff2")
with open(os.path.join(web, web_fonts.RECORD), "w", encoding="utf-8") as f:
    f.write(f"{SMALL}.woff2 {rec[SMALL + '.woff2'][0]} {rec[SMALL + '.woff2'][1]}\n")
put(os.path.join(web, "Left-Over.woff2"), cp_bytes)
fails("a left-over copy", "Left-Over.woff2: no fonts/ file")
os.remove(os.path.join(web, "Left-Over.woff2"))
shutil.copy(os.path.join(FONTS, "Bangers-Regular.ttf"), d)
fails("a new font without its copy", "Bangers-Regular.woff2: missing")
os.remove(os.path.join(d, "Bangers-Regular.ttf"))
check(web_fonts.check(d, web) == [], "back as it was: ok")

# ---- the command: --check on the repo (exit 0), and put_fonts.sh's dry run names the copies as font/woff2
r = subprocess.run([sys.executable, os.path.join(REPO, "deploy", "tools", "web_fonts.py"), "--check"],
                   capture_output=True, text=True, timeout=120)
check(r.returncode == 0 and "ok   " in r.stdout, f"web_fonts.py --check: exit {r.returncode} ({r.stdout.strip()[-120:]})")
# (a copy without the deploy settings file put_fonts.sh reads, deploy/tools/willtoon_env.sh, as the published service
# repository: the dry run cannot start there and is left out)
if os.path.exists(os.path.join(REPO, "deploy", "tools", "willtoon_env.sh")):
    env = {**os.environ, "WILLTOON_PYTHON": sys.executable, "WILLTOON_SECRETS": scratch_dir("web_fonts", "secrets")}
    r = subprocess.run(["bash", os.path.join(REPO, "deploy", "tools", "put_fonts.sh"), "willtoon", "--dry-run"],
                       capture_output=True, text=True, timeout=300, env=env)
    puts = re.findall(r"r2 object put willtoon/fonts/(\S+) --file fonts/web/(\S+) --content-type font/woff2", r.stdout)
    check(r.returncode == 0 and len(puts) == len(set(files)) and all(a == b and a.endswith(".woff2") for a, b in puts)
          and ".ttf" not in r.stdout, f"put_fonts.sh --dry-run puts the {len(set(files))} copies as font/woff2 "
          f"(exit {r.returncode}, {len(puts)} puts; {r.stdout.strip()[-200:]} {r.stderr.strip()[-200:]})")
else:
    print("put_fonts.sh --dry-run: not run (no deploy/tools/willtoon_env.sh in this copy)")

# ---- the GPU job's image leaves the copies out (deploy/modal_app.py: fonts/ added with ignore=["web"]; the job letters
# with the .ttf files: transapp/worker/fonts.py looks only at fonts/<name>)
import ast  # noqa: E402
tree = ast.parse(open(os.path.join(REPO, "deploy", "modal_app.py"), encoding="utf-8").read())
adds = [n for n in ast.walk(tree) if isinstance(n, ast.Call) and getattr(n.func, "attr", "") == "add_local_dir" and n.args
        and any(isinstance(a, ast.Constant) and a.value == "fonts" for a in ast.walk(n.args[0]))]
ignores = [ast.literal_eval(k.value) for n in adds for k in n.keywords if k.arg == "ignore"]
check(len(adds) == 1 and ignores == [["web"]],
      f"the GPU image adds fonts/ without fonts/web/ ({'; '.join(ast.unparse(n) for n in adds) or 'no fonts/ added'})")

check.done()
