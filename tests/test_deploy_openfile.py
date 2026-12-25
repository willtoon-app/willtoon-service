# SPDX-License-Identifier: AGPL-3.0-only
"""A project file (.willtoon) opened on the hosted service (deploy/openfile.py and its hooks in deploy/pipeline.py;
CONTRACT §2.9, §5.2), with a real pipeline.work on the light class, the stand-in worker and model.

A project made, edited and stepped back on an own PC is saved, packed as the page packs it (one sealed bundle a page and
the list) and opened: its pages are the same bytes, nothing is read, translated or lettered, nothing is counted, and every
↶ / ↷ to the first and the newest step is free and gives the page the own PC gives. After it an Apply is the usual fix, the
free places for added boxes go on where the file says, and ▶ Continue reads and letters only what the file did not bring.
A step without its saved page ends the history there. The same task twice changes nothing; a file that is cut off,
changed, newer, too long or forged is refused with its code and leaves nothing of its pages; a forged "finished" page
gets no free lettering. An agent's own lettering (a spec, a drawing) comes with it. The light image is enough: a folder with
only the files that image gets, a fresh process without the GPU image's other packages and without any font opens the
project, one source page as an early version stored it among them. Made-up pages; no model, no GPU, no network. Usage: <python> tests/test_deploy_openfile.py"""
import hashlib
import io
import json
import os
import re
import shutil
import subprocess
import sys
import threading
import time
import zipfile

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..")))
from tests.fake_llm import Check, FakeLLM, make_cfg, page_png, tmp_root, wait_for  # noqa: E402
from transapp import erased, headless, history, projfile, saved_pages  # noqa: E402
from transapp.gpu import Gate  # noqa: E402
from transapp.jobs import Jobs  # noqa: E402
from transapp.llm import Llm  # noqa: E402
from deploy import crypt, modal_app, openfile, pipeline, r2sync  # noqa: E402
from tests import status_seen  # noqa: E402

status_seen.install()   # (every status.json written is checked by verify_stored at the end)

check = Check()
root = tmp_root("deploy_openfile_")
fake = FakeLLM().start()
for k in ("FAKE_WORKER_DELAY", "FAKE_WORKER_FAIL", "FAKE_WORKER_FAIL_PAGE", "FAKE_WORKER_FAIL_ONCE"):
    os.environ.pop(k, None)
B, U = "bucket", "u-1"
quiet = lambda *a: None   # noqa: E731
PEM, PUB = crypt.make_pipeline_keys()
CKS = {}
client = r2sync.FolderClient(os.path.join(root, "store"))
store = (client, B)
cfg = make_cfg(os.path.join(root, "container"), fake.url)
KEEP_OPTS = ("src", "dst", "rtl", "font", "direction", "size", "caps", "honorifics", "sfx", "picture", "skip_plain", "finder", "art_text")

# ---------------------------------------------------------------- the own PC
pc_cfg = make_cfg(os.path.join(root, "pc"), fake.url, features={"project_file": True})
gate = Gate(pc_cfg)
pc = Jobs(pc_cfg, Llm(pc_cfg, gate), gate)
pc.poll = 0.1
saved_pages.Keeper(pc)


def until(jid, states=("done",), t=90):
    return wait_for(lambda: pc.read(jid)["state"] in states and pc.current != jid, t)


def save(jid):
    f = io.BytesIO()
    projfile.write(pc, jid, f)
    return f.getvalue()


def entries(data):
    with zipfile.ZipFile(io.BytesIO(data)) as z:
        return {i.filename: z.read(i) for i in z.infolist()}


def packed(es, man=None):
    """{entry: bytes} (its manifest.json among them) with the manifest's list made anew."""
    es = dict(es)
    m = {**json.loads(es.pop("manifest.json")), "files": [[n, len(b), hashlib.sha256(b).hexdigest()] for n, b in es.items()], **(man or {})}
    return {"manifest.json": json.dumps(m).encode(), **es}


# ---------------------------------------------------------------- the page and the store
def raw(key):
    return client.get_object(Bucket=B, Key=key)["Body"].read()


def opened(key):
    parts = key.split("/", 3)
    return crypt.decrypt_bytes(CKS[parts[2]], raw(key), parts[2], parts[3])


def ojson(key):
    return json.loads(opened(key))


def keys(prefix):
    out, tok = [], None
    while True:
        r = client.list_objects_v2(Bucket=B, Prefix=prefix, **({"ContinuationToken": tok} if tok else {}))
        out += [o["Key"] for o in r.get("Contents", [])]
        tok = r.get("NextContinuationToken")
        if not tok:
            return sorted(out)


def status(ch):
    return json.loads(raw(ch + "status.json"))


def upload(job, es, title="opened", change=None):
    """What the page puts in the store for an opening: a bundle a page, the list."""
    ck = CKS.setdefault(job, os.urandom(32))
    man = json.loads(es["manifest.json"])
    of = {p: [] for p in man["pages"]}
    for n, _, _ in man["files"]:
        if n not in ("project.json", "marks.json"):
            of.setdefault(n.split("/")[1], []).append(n)
    up = {"v": 1, "open": 1, "title": title, "files": [], "list": es["manifest.json"].decode(), "project": es["project.json"].decode(),
          "marks": es.get("marks.json", b"").decode()}
    for i, p in enumerate(man["pages"], 1):
        obj, data = f"f{i:03d}", b"".join(es[n] for n in of[p])
        up["files"].append({"obj": obj, "name": p, "size": len(data)})
        client.put_object(Bucket=B, Key=f"in/{U}/{job}/{obj}", Body=crypt.encrypt_bytes(ck, data, job, obj))
    up = change(up) or up if change else up
    client.put_object(Bucket=B, Key=f"in/{U}/{job}/manifest", Body=crypt.encrypt_json(ck, up, job, "manifest"))
    return man


def factory(cfg_t, user, on_event, log):
    return headless.Session(cfg_t, user=user, on_event=on_event, log=quiet)


def task(job, action, fields=None, **extra):
    ck = CKS.setdefault(job, os.urandom(32))
    env = crypt.seal_task(PUB, ck, U, job, action, fields or {}, None)
    return {"user": U, "job": job, "action": action, "envelope": env, "arrived": int(time.time()), "bx": 2, **extra}


def run(tk, light=False):
    return pipeline.work(tk, store, cfg, [PEM], session_factory=factory, throttle=0.2, log=quiet, mem_dir=os.path.join(root, "mem"),
                         require_memory=False, build="abc123", light=light)


def start(job, es, title="opened", opts=None, change=None, **extra):
    """The whole opening as the page and the Worker do it. -> (pipeline.work's answer, the project's folder in the store)."""
    man = upload(job, es, title, change)
    given = json.loads(es["project.json"])["options"]
    o = opts or {k: given[k] for k in KEEP_OPTS if k in given}
    tk = task(job, "start", {"open": 1, "title": title}, options=o, open=1, light=1, max_pages=extra.pop("max_pages", len(man["pages"])), **extra)
    return run(tk, light=True), f"ch/{U}/{job}/", tk


def page(ch, p):
    return next(x for x in ojson(ch + "detail.enc")["pages"] if x["name"] == p)


def arrow(ch, p, back=True):
    h = page(ch, p)["hist"]
    st, cur = h.get("steps") or [], h.get("cursor", 0)
    i = cur - 1 if back else cur
    return st[i] if 0 <= i < len(st) else None


BOX = [("layout/", ".json"), ("trans/", ".json"), ("masks/", "_text.png"), ("masks/", "_bubbles.png"), ("clean/", ".png"), ("clean/", ".json"),
       ("out/", ".png"), ("out/", "_fit.json"), ("out/", "_left.json"), ("out/", "_facts.json")]


def stored(ch, p):
    return {d + p + e: opened(ch + d + p + e) if ch + d + p + e in keys(ch + d + p + e) else None for d, e in BOX}


def local(jid, p):
    out = {}
    for d, e in BOX:
        path = pc.path(jid, d[:-1], p + e)
        out[d + p + e] = open(path, "rb").read() if os.path.isfile(path) else None
    return out


def differ(a, b):
    """The files that are not the same (JSON: not the same value)."""
    def same(x, y):
        if x == y:
            return True
        try:
            return x is not None and y is not None and json.loads(x) == json.loads(y)
        except ValueError:
            return False
    return [k for k in a if not same(a[k], b[k])]


def zero(bx):
    return all(v == 0 for k in ("rd", "q", "qa", "ok", "oka", "n", "a") for v in bx[k].values()) and "fix" not in bx


# ---------------------------------------------------------------- the clear task and its marks
ok = {"user": U, "job": "20261222-010000_abcdef", "action": "start", "bx": 2, "options": {}, "open": 1, "light": 1}
ok["envelope"] = crypt.seal_task(PUB, os.urandom(32), U, ok["job"], "start", {"open": 1}, None)
t0 = pipeline.check_task(ok)
check(t0.get("open") == 1 and t0.get("light") == 1 and modal_app.spawn_target(t0, True) == "light" and modal_app.spawn_target(t0, False) == "gpu",
      "a start of a project file goes to the light class (the GPU class while the light run is off)")
check(modal_app.spawn_target({**t0, "open": None}, True) == "gpu", "... any other start to the GPU class")
for what, change in (("another number", {"open": 2}), ("true", {"open": True}), ("the list before (bx 1)", {"bx": 1}),
                     ("a limit beside it", {"auto": {"max": 5}}), ("the light mark on a plain start", {"open": None})):
    try:
        pipeline.check_task({**ok, **change})
        check(False, f"refused: {what}")
    except pipeline.TaskError as e:
        check(e.code == "bad_task", f"refused: {what} ({e.code})")
for f in ({"open": True}, {"open": 1, "style_note": "x"}, {"open": 1, "quote_auto": 3}):
    try:
        pipeline.check_fields("start", f)
        check(False, f"refused: the sealed fields {sorted(f)}")
    except pipeline.TaskError as e:
        check(e.code == "bad_task", f"refused: the sealed fields {sorted(f)}")

# ---------------------------------------------------------------- a project with everything in it, saved on the own PC
A = pc.create("made-up 이야기 🐈", [], [("1.png", page_png(label="1")), ("2.jpg", page_png(label="2", fmt="JPEG")),
                                        ("3.webp", page_png(label="3", fmt="WEBP")), ("4.png", page_png(label="4"))],
              {"src": "ja", "dst": "ko", "style_note": "made-up note"})
if not until(A):
    raise SystemExit("setup: the project was not made")
P = pc.pages(A)


def first(jid, p):
    with open(pc.path(jid, "trans", p + ".json"), encoding="utf-8") as f:
        return int(next(iter(json.load(f)["units"])))


one = first(A, P[0])
pc.edit(A, P[0], [{"id": one, "tr": "첫째 손질"}])
pc.addbox(A, P[0], [60, 890, 420, 1000], src="ドン", tr="쿵")
pc.edit_many(A, [{"page": p, "units": [{"id": first(A, p), "tr": "모두 바꿈"}]} for p in P[:2]])
pc.set_hidden(A, P[2], True)
pc.edit(A, P[0], [{"id": one, "tr": "셋째 손질"}])
pc.history_move(A, P[0], "undo")
two = [u for u in json.load(open(pc.path(A, "trans", P[1] + ".json"), encoding="utf-8"))["units"]][:2]   # (an agent's lettering)
pc.letter(A, [{"page": P[1], "lines": [
    {"id": int(two[0]), "tr": "쾅 쾅", "lettering": {"spec": {"letter_height_px": 30, "lines": ["쾅", "쾅"], "center": [140, 220], "fill": "#cc0000"}}},
    {"id": int(two[1]), "tr": "번쩍", "lettering": {"svg": '<svg xmlns="http://www.w3.org/2000/svg" viewBox="400 40 200 100"><text x="500" y="100" '
                                                         'font-size="30" font-family="comic">번쩍</text></svg>'}}]}], svg_ok=True)
LOOK = {"face": "serif", "weight": 3, "italic": False, "upper": True, "dst": "ko"}   # (its captions' one look: art_plan.Captions)
pc._set(A, caption_look=LOOK, lang_answer="ja")
data = save(A)
E = entries(data)

J = "20261222-010100_abcdef"
os.environ["FAKE_WORKER_FAIL"] = "typeset"   # (anything erased or lettered fails)
n0 = len(fake.requests)
res, CH, tk = start(J, E, "내 이름")
st = status(CH)
check(res["ok"] and st["state"] == "done" and st["n_pages"] in (3, 4),
      f"the file opens: {st['state']}, {st['n_pages']} pages ({res.get('error_code')}, {res.get('error')})")
check(zero(st["bx"]) and st["bx"].get("op") == 4 and len(fake.requests) == n0,
      f"nothing read, translated, lettered or counted; its pages came read ({st['bx']})")
bad = {p: d for p in P for d in [differ(local(A, p), stored(CH, p))] if d}
check(not bad, f"every page is the own PC's, byte for byte ({bad})")
looks = [u["look"] for u in ojson(CH + f"trans/{P[1]}.json")["units"].values() if u.get("look")]
check(sorted(k for x in looks for k in ("spec", "svg") if x.get(k)) == ["spec", "svg"] and [s["who"] for s in page(CH, P[1])["hist"]["steps"]][-1:] == ["agent"],
      f"an agent's lettering came with it, a spec and a drawing, and its step ({[sorted(x) for x in looks]})")
job = ojson(CH + "job.json")
check(job["title"] == "내 이름" and job["hidden"] == [P[2]] and job["options"]["style_note"] == "made-up note" and "who" not in job["options"]
      and job["run_started"] and job["opened"] == {"notes": []},
      f"title, hidden page and note came with it ({job['title']}, {job.get('hidden')}, {job.get('opened')})")
check(job.get("caption_look") == LOOK, f"... and the one look of its captions ({job.get('caption_look')})")
check(job.get("lang_answer") == "ja", f"... and the answer to the question on its page language ({job.get('lang_answer')})")
check(not any(k.startswith((CH + "draw/", CH + "marks/")) for k in keys(CH)), "no drawing and no marked line is written by the job")
check(json.dumps(data and st).count("이야기") == 0 and set(st) <= set(r2sync.STATUS_KEYS) | {"bx", "bill", "who_n", "open"},
      "the clear status holds numbers and codes only")

# ---------------------------------------------------------------- the light image is enough
CHILD = '''import json, os, subprocess, sys
DENY = set(json.loads(os.environ["LIGHT_DENY"]))
class Deny:
    def find_spec(self, name, path=None, target=None):
        if name.split(".")[0] in DENY:
            raise ImportError(name + ": not in the light image")
sys.meta_path.insert(0, Deny())
from transapp.worker import fonts
fonts.SYSTEM_DIRS = ()
from deploy import pipeline, r2sync
S = json.load(open(sys.argv[1]))
res = pipeline.work(S["task"], (r2sync.FolderClient(S["store"]), S["bucket"]), S["cfg"], [S["pem"]], keep={}, mem_dir=S["mem"],
                    require_memory=False, build="abc123", log=lambda *a: None, light=True)
own = os.path.dirname(os.path.abspath(sys.argv[0])) + os.sep
print("CHILD " + json.dumps({"ok": res.get("ok"), "code": res.get("error_code") or res.get("refused"), "error": res.get("error"),
                             "fonts": any(fonts.installed(k) for k in fonts.FONTS),
                             "deploy": sorted(m for m in sys.modules if m.startswith("deploy.")),
                             "outside": sorted(m for m, x in sys.modules.items() if m.split(".")[0] in ("deploy", "transapp", "tests")
                                               and not (getattr(x, "__file__", None) or own).startswith(own))}))
'''
box = os.path.join(root, "light_image")
os.makedirs(os.path.join(box, "deploy"))
here = os.path.dirname(os.path.abspath(modal_app.__file__))
for f in modal_app.DEPLOY_FILES:
    shutil.copyfile(os.path.join(here, f), os.path.join(box, "deploy", f))
shutil.copytree(os.path.join(here, "..", "transapp"), os.path.join(box, "transapp"), ignore=shutil.ignore_patterns("__pycache__", "*.pyc"))
with open(os.path.join(box, "child.py"), "w", encoding="utf-8") as f:
    f.write(CHILD)
needs = {(f, x.split()[0] + ".py") for f in modal_app.DEPLOY_FILES
         for names in re.findall(r"^\s*from deploy import ([\w, ]+)", open(os.path.join(here, f), encoding="utf-8").read(), re.M) for x in names.split(",")}
missing = {x for x in needs if x[1] not in modal_app.DEPLOY_FILES}
check(("pipeline.py", "openfile.py") in needs and not missing, f"every module of deploy/ that the job imports is in its images ({sorted(missing)})")
from PIL import Image  # noqa: E402
cm = io.BytesIO()
Image.open(io.BytesIO(E[f"pages/{P[1]}/src.jpg"])).convert("CMYK").save(cm, "JPEG")   # (a source page as an early version stored it)
J9 = "20261222-010900_abcdef"
CKS[J9] = os.urandom(32)
upload(J9, packed({**E, f"pages/{P[1]}/src.jpg": cm.getvalue()}))
o9 = json.loads(E["project.json"])["options"]
with open(os.path.join(box, "child.json"), "w", encoding="utf-8") as f:
    json.dump({"task": task(J9, "start", {"open": 1, "title": "light"}, options={k: o9[k] for k in KEEP_OPTS if k in o9}, open=1, light=1, max_pages=4),
               "store": os.path.join(root, "store"), "bucket": B, "pem": PEM, "mem": os.path.join(root, "mem_child"),
               "cfg": {**cfg, "paths": {**cfg["paths"], "fonts": os.path.join(root, "no_fonts")},
                       "llm": {**cfg["llm"], "mode": "managed", "server_bin": "/nonexistent/llama-server", "url": "http://127.0.0.1:9"}}}, f)
deny = ["torch", "torchvision", "aiohttp", "libarchive", "transformers", "safetensors", "rfdetr", "supervision", "onnxruntime", "cv2", "yaml",
        "jaconv", "fugashi", "unidic_lite", "sentencepiece", "fontTools", "psd_tools", "defusedxml", "tests"]
r = subprocess.run([sys.executable, "-B", os.path.join(box, "child.py"), os.path.join(box, "child.json")], capture_output=True, text=True, timeout=300,
                   cwd=box, env={**{k: v for k, v in os.environ.items() if k != "PYTHONPATH"}, "LIGHT_DENY": json.dumps(deny),
                                 "TRANSAPP_FONTS": os.path.join(root, "no_fonts"), "CUDA_VISIBLE_DEVICES": ""})
got = next((json.loads(x[6:]) for x in r.stdout.splitlines() if x.startswith("CHILD ")), {})
CH9 = f"ch/{U}/{J9}/"
check(got.get("ok") is True and got.get("outside") == [] and "deploy.openfile" in got.get("deploy", []) and got.get("fonts") is False and status(CH9)["state"] == "done",
      f"the files, packages and (no) fonts of the light image open the project ({got or r.stderr[-900:]})")
bad = {p: d for p in P for d in [differ(local(A, p), stored(CH9, p))] if d}
with Image.open(io.BytesIO(opened(CH9 + f"src/{P[1]}.jpg"))) as im:
    check(not bad and im.mode == "RGB", f"... every page as it was, the old source page made as an upload makes it ({bad}, {im.mode})")

# ---------------------------------------------------------------- the same task delivered again
before = {k: raw(k) for k in keys(CH) if not k.endswith(("status.json", "detail.enc", "job.json"))}
res2 = run(tk, light=True)
check(res2["ok"] and status(CH)["state"] == "done" and before == {k: raw(k) for k in before}, f"the same task again changes no file ({res2.get('error_code')})")

# ---------------------------------------------------------------- ↶ ↷ on every step, free, the own PC's pages
O = projfile.open_project(pc, io.BytesIO(data))[0]
trail, codes = [], []
while arrow(CH, P[0]):
    check(arrow(CH, P[0]).get("free") is True, f"↶ {arrow(CH, P[0])['what']}: marked free")
    r = run(task(J, "edit", {"page": P[0], "history": "undo"}, light=1, move=1), light=True)
    codes.append(r.get("error_code") or "ok")
    pc.history_move(O, P[0], "undo")
    trail.append(differ(local(O, P[0]), stored(CH, P[0])))
    if codes[-1] != "ok" or len(codes) > 12:
        break
check(len(codes) == 3 and set(codes) == {"ok"} and not any(trail), f"↶ to the very first step: the own PC's page each time ({codes}, {trail})")
codes, trail = [], []
while arrow(CH, P[0], back=False):
    r = run(task(J, "edit", {"page": P[0], "history": "redo"}, light=1, move=1), light=True)
    codes.append(r.get("error_code") or "ok")
    pc.history_move(O, P[0], "redo")
    trail.append(differ(local(O, P[0]), stored(CH, P[0])))
    if codes[-1] != "ok" or len(codes) > 12:
        break
check(len(codes) == 4 and set(codes) == {"ok"} and not any(trail), f"↷ to the newest step ({codes}, {trail})")
check(zero(status(CH)["bx"]), f"no ↶ / ↷ was counted ({status(CH)['bx']})")
os.environ.pop("FAKE_WORKER_FAIL")

# ---------------------------------------------------------------- the project goes on as one made here
bill0 = ojson(CH + "bill.json")["pages"]
b1 = page(CH, P[0])["bx"]
check(len(bill0[P[0]]["fx"]) == 1 and b1["fu"] == 1 and b1["lu"] == 0 and b1["ok"] == 0,
      f"one of the page's three free places is used, as in the file ({b1})")
n = b1["of"]
r = run(task(J, "edit", {"page": P[0], "units": [{"id": one, "tr": "연 뒤의 손질"}], "fix_ok": {"p": 1, "b": n}},
             fix={"p": 1, "b": n, "credits": 40 + 3 + 2 * n}))
bx = status(CH)["bx"]
check(r["ok"] and bx.get("fix") == {"r": 1, "p": 1, "b": n} and bx["n"]["app"] == 0 and bx["rd"]["app"] == 0,
      f"💾 Apply after opening: the usual fix, no text box and no page billed a second time ({r.get('error_code')}, {bx})")
check(arrow(CH, P[0])["free"] is True and run(task(J, "edit", {"page": P[0], "history": "undo"}, light=1, move=1), light=True)["ok"],
      "... and its ↶ is free")


ASKED = []   # each one: what the page's own code gets, sent with a price?, the job's answer


def add(jid, p, k, own=None, paid=False, own_by=None):
    """➕ on page p -> (its code, its text boxes more, its free places used now, the project's boxes billed, its pages lettered on our
    cost); paid: with the price of one box beyond the page's places; own_by: until when `own` holds (the page can't know it)."""
    ch = f"ch/{U}/{jid}/"
    pg, was = page(ch, p), status(ch)["bx"]
    b = pg["bx"]["of"]
    more = dict(extra={"n": 1, "credits": 2}, fix={"p": 1, "b": b, "credits": 40 + 3 + 2 * b}) if paid else {}
    f = {"page": p, "addbox": {"box": [10 + 5 * k, 10, 80, 80], "tr": f"added {k}"}, **({"extra_ok": {"n": 1}, "fix_ok": {"p": 1, "b": b}} if paid else {})}
    r = run(task(jid, "edit", f, **more, **({} if own is None else {"own": own}), **({} if own_by is None else {"own_by": own_by})))
    b2, bx = page(ch, p)["bx"], status(ch)["bx"]
    view = {"id": jid, "box": {} if own else {"own0": 1}, "pages": [pg], "counts": [was, bx]}
    if own_by is None:
        ASKED.append(([view, {"page": p, "addbox": {}}], paid, r.get("error_code") or "ok"))
    return r.get("error_code") or "ok", b2["of"] - b, b2["fu"], bx["n"]["app"], bx["own"]


def fg(jid, p):
    return ojson(f"ch/{U}/{jid}/bill.json")["pages"][p].get("fg", 0)


# (how many places are left is the file's word: each free one is one of the account's pages of the day, `own`)
got = [add(J, P[0], 1), add(J, P[0], 1, own=0)]
check(got == [("quote_needed", 0, 1, 0, 0)] * 2, f"➕ with none of the day's pages left: its price first, nothing changed or counted ({got})")
got = [add(J, P[0], 1, own=1), add(J, P[0], 2, own=5, paid=True), add(J, P[0], 2, own=5), add(J, P[0], 3, own=5)]
check(got == [("ok", 1, 2, 0, 1), ("quote_changed", 0, 2, 0, 1), ("ok", 1, 3, 0, 2), ("quote_needed", 0, 3, 0, 2)],
      f"... with some left: free, each counted once, up to the page's three; a price that is not due is refused ({got})")
check(page(CH, P[0])["bx"]["op"] == 0 and fg(J, P[0]) == 0, "... and none is given beyond those used")
# (the day's pages are the task's only until `own_by`: later the Worker has given them to another one)
now, give = int(time.time()), pipeline._Bill.give
late = add(J, P[2], 1, own=5, own_by=now - 1)
pipeline._Bill.give = lambda self, p, n=1: False   # (... and their time runs out between the question and the giving)
try:
    just = add(J, P[2], 1, own=5, own_by=now + 600)
finally:
    pipeline._Bill.give = give
check(late == just == ("quote_needed", 0, 0, 0, 2) and fg(J, P[2]) == 0, f"➕ taken up too late: the box has its price, nothing given or counted ({late}, {just})")
tw = task(J, "edit", {"page": P[2], "addbox": {"box": [15, 10, 80, 80], "tr": "added once"}}, own=5, own_by=now + 600)
of, got = page(CH, P[2])["bx"]["of"], []
for _ in range(2):
    r = run(tw)
    got.append((r.get("error_code") or "ok", page(CH, P[2])["bx"]["of"] - of, page(CH, P[2])["bx"]["fu"], status(CH)["bx"]["n"]["app"], status(CH)["bx"]["own"]))
check(got == [("ok", 1, 1, 0, 3)] * 2, f"a free one in time, delivered twice: one box, one of the day's pages ({got})")
got = add(J, P[1], 1, own=0, paid=True)
b1 = ojson(CH + "bill.json")["pages"][P[1]]
check(got == ("ok", 1, 0, 1, 3) and "fx" not in b1 and len(b1["lx"]) == 1,
      f"a paid one is billed and takes none of the page's free places ({got}, {b1})")
check(b1["x"] == 1 and status(CH)["bx"]["ex"] == 1, f"... counted as one a paid edit billed: the project's setup is not due for it ({b1.get('x')}, {status(CH)['bx']})")
for bad in (-1, 1.0, "1", None, True):
    try:
        r2sync.check_bx({"bx": {**status(CH)["bx"], "ex": bad}})
        check(False, f"check_bx refuses ex {bad!r}")
    except ValueError:
        pass
got = add(J, P[1], 2, own=3)
check(got == ("ok", 1, 1, 1, 4), f"... which are there again when the day has pages ({got})")
os.environ["FAKE_WORKER_FAIL"] = "typeset"
got = [add(J, P[3], 1, own=0, paid=True)[0], status(CH)["bx"]["n"]["app"]]
os.environ.pop("FAKE_WORKER_FAIL")
left = page(CH, P[3])["bx"]
run(task(J, "continue", {}, max_pages=4))
st = status(CH)
check(got[0] != "ok" and got[1] == 1 and st["bx"]["n"]["app"] == 1 and st["bx"]["own"] == 4 and page(CH, P[3])["bx"]["fu"] == 0,
      f"a paid one whose lettering failed is not billed, and ▶ Continue without a price does not letter it free ({got}, {left}, {st['state']}, {st['bx']})")
check(st["bx"]["ex"] == 1 and "x" not in ojson(CH + "bill.json")["pages"][P[3]], f"... nor counted as one a paid edit billed ({st['bx']})")

# ---------------------------------------------------------------- a store write that fails after a page's new pictures went up: the project, saved then, opens again
def page_file(jid):
    """The project in the store as a file, as the page saves it: each file as it is stored (the erase reports unread)."""
    ch, mine, reports = f"ch/{U}/{jid}/", pc.path(jid), {}
    for k in keys(ch):
        rel = k[len(ch):]
        if re.fullmatch(r"clean/.*\.json", rel):
            reports[rel[6:-5]] = opened(k)
        elif rel not in ("status.json", "detail.enc", "bill.json"):
            os.makedirs(os.path.dirname(os.path.join(mine, rel)), exist_ok=True)
            with open(os.path.join(mine, rel), "wb") as f:
                f.write(opened(k))
    out = {}
    for n, b in entries(save(jid)).items():
        out[n] = b
        if n.endswith("/clean.png") and n.split("/")[1] in reports:
            out[n[:-4] + ".json"] = reports[n.split("/")[1]]
    return packed(out)


def reported(run, *a):   # (the stand-in eraser writes no report: written here, as the real one leaves it beside its picture)
    lay, pic = os.path.join(run.root, "layout", P[3] + ".json"), os.path.join(run.root, "clean", P[3] + ".png")
    if os.path.isfile(lay) and os.path.isfile(pic):
        with open(lay, encoding="utf-8") as f, open(pic[:-4] + ".json", "w", encoding="utf-8") as r:
            json.dump({"units": {str(u["id"]): {"ink": 0, "blobs": 0} for u in json.load(f)["units"]}}, r)
    return push(run, *a)


def no_report(**kw):   # (the page's own report, the second one of the push, does not go up)
    rel = kw["Key"].split("/", 3)[-1]
    went.append(rel)
    if rel == f"clean/{P[3]}.json" and went.count(rel) == 2:
        went.append("failed")
        raise OSError("made-up: the store does not answer")
    return put(**kw)


J7, went = "20261222-010350_abcdef", []
push, put = pipeline._Run.push_files, client.put_object
pipeline._Run.push_files = reported
try:
    ok7 = start(J7, E)[0]["ok"]
    client.put_object = no_report
    add(J7, P[3], 1, own=5, own_by=int(time.time()) + 600)
finally:
    client.put_object, pipeline._Run.push_files = put, push
CH7 = f"ch/{U}/{J7}/"
st, rep = status(CH7), ojson(CH7 + f"clean/{P[3]}.json")
check(ok7 and "failed" in went and f"clean/{P[3]}.png" in went[:went.index("failed")] and st["state"] == "done" and rep == pipeline.ERASE_OPEN,
      f"the write of a page's erase report fails after its pictures went up: the project is done, the report left open ({st['state']}, {st.get('error_code')}, {rep})")
own7 = ojson(CH7 + f"layout/{P[3]}.json"), ojson(CH7 + f"trans/{P[3]}.json"), ojson(CH7 + "job.json")["options"]
check(not erased.whole(*own7, rep), "... that report fits no state of the page: it is erased again before it is lettered")
E7 = page_file(J7)
res, ch, _ = start("20261222-010351_abcdef", E7)
check(res["ok"] and status(ch)["state"] == "done" and ojson(ch + f"clean/{P[3]}.json") == rep, f"saved then and opened here ({res.get('error_code') or 'ok'})")
f7 = io.BytesIO()
with zipfile.ZipFile(f7, "w", zipfile.ZIP_STORED) as z:
    for n, b in E7.items():
        z.writestr(n, b)
try:
    o7 = projfile.open_project(pc, io.BytesIO(f7.getvalue()))[0]
    got = pc.read(o7)["state"], json.loads(local(o7, P[3])[f"clean/{P[3]}.json"]) == rep
    seen = [next(x for x in pc.detail(o7)["pages"] if x["name"] == P[3])] + ([page(ch, P[3])] if res["ok"] else [])
except projfile.Refused as e:
    got, seen = e.code, []
check(got == ("done", True), f"... and on the own PC ({got})")
lines = [u["id"] for u in own7[0]["units"]]
seen = [[u["id"] for u in x["units"]] for x in seen]
check(seen == [lines] * 2, f"... and the page lists its own lines only, on both ({seen}, {lines})")

# ---------------------------------------------------------------- boxes added and taken back before the project was saved: new ones here
Z = pc.create("taken back", [], [("1.png", page_png(label="1"))], {"src": "ja", "dst": "ko", "sfx": True})
if not until(Z):
    raise SystemExit("setup: the page whose added boxes are taken back was not made")
ZP, FR = pc.pages(Z)[0], [[60 + 110 * k, 890, 150 + 110 * k, 1000] for k in range(5)]
for b in FR:
    pc.addbox(Z, ZP, b, src="ドン", tr="쿵")
for _ in FR:
    pc.history_move(Z, ZP, "undo")
E_gone = entries(save(Z))
for at, own in enumerate((9, 0)):
    jid, got = f"20261222-0104{at + 1:02d}_abcdef", []
    res, ch, _ = start(jid, E_gone)
    came = [k for k in ojson(ch + "bill.json")["pages"][ZP]["op"] if isinstance(k, str)]
    for k, b in enumerate(FR[:4]):   # (the same frames, new words)
        of = page(ch, ZP)["bx"]["of"]
        paid = {} if own else dict(extra={"n": 1, "credits": 2}, fix={"p": 1, "b": of, "credits": 40 + 3 + 2 * of})
        r = run(task(jid, "edit", {"page": ZP, "addbox": {"box": b, "tr": f"added {k}"}, **({} if own else {"extra_ok": {"n": 1}, "fix_ok": {"p": 1, "b": of}})}, own=own, **paid))
        rec, bx = ojson(ch + "bill.json")["pages"][ZP], status(ch)["bx"]
        got.append((r.get("error_code") or "ok", page(ch, ZP)["bx"]["of"] - of, len(rec.get("fx") or ()), bx["own"], bx["n"]["app"]))
    want = [("ok", 1, 1, 1, 0), ("ok", 1, 2, 2, 0), ("ok", 1, 3, 3, 0), ("quote_needed", 0, 3, 3, 0)] if own else [("ok", 1, 0, 0, n) for n in (1, 2, 3, 4)]
    check(res["ok"] and len(came) == len(FR) and got == want,
          f"{len(came)} boxes of the file's undo steps, added again with {own} of the day's pages: {'three free, each one of them, the fourth its price' if own else 'each one billed'} ({got})")
    of = page(ch, ZP)["bx"]["of"]
    r = run(task(jid, "edit", {"page": ZP, "history": "undo"}, own=0, light=1, move=1), light=True)
    check(r["ok"] and page(ch, ZP)["bx"]["of"] == of - 1 and status(ch)["bx"]["n"]["app"] == bx["n"]["app"], f"... ↶ of the last one is free ({r.get('error_code')}, {status(ch)['bx']['n']})")

# ---------------------------------------------------------------- free never costs, and a file's own words buy no lettering
J8 = "20261222-010800_abcdef"
counted, says = pipeline._Bill._count, []


def lie_count(self, p, c, *a, **kw):   # (a wrong count, as a fault elsewhere would make it)
    counted(self, p, c, *a, **kw)
    self.page(p)["n"] = self.page(p)["ok"] = 5
    self.dirty = True


pipeline._Bill._count = lie_count
try:
    man8 = upload(J8, E)
    o8 = json.loads(E["project.json"])["options"]
    res = pipeline.work(task(J8, "start", {"open": 1, "title": "x"}, options={k: o8[k] for k in KEEP_OPTS if k in o8}, open=1, light=1, max_pages=4), store, cfg,
                        [PEM], session_factory=factory, throttle=0.2, log=lambda *a: says.append(" ".join(map(str, a))),
                        mem_dir=os.path.join(root, "mem"), require_memory=False, build="abc123", light=True)
finally:
    pipeline._Bill._count = counted
CH8 = f"ch/{U}/{J8}/"
ends = [x for x in says if re.search(r"task \S+: done  in [\d.]+ s, \d+ sent, \d+ removed; store: [1-9]\d* read, [1-9]\d* written, \d+ removed; processor [\d.]+ s$", x)]
check(len(ends) == 1, f"the job's last line tells the store's calls and the processor's seconds ({says[-1:]})")
check(res["ok"] and zero(status(CH8)["bx"]) and status(CH8)["bx"]["op"] == 4 and sum("alarm: a free task" in x for x in says) == 1,
      f"an opening that would count something: put back and told in the log ({res.get('error_code')}, {status(CH8)['bx']})")
BACK = {"page": P[0], "units": [{"id": one, "tr": "첫째 손질", "keep": False, "scale": 0, "font": "", "dir": "", "box": None}], "back": 1}
r = run(task(J8, "edit", BACK, own=0))
check(r.get("error_code") == "undo_paused" and zero(status(CH8)["bx"]), f"“Undo this change” with none of the day's pages left: waits, no price ({r.get('error_code')})")
r = run(task(J8, "edit", BACK, own=20))
bx = status(CH8)["bx"]
check(r["ok"] and zero(bx) and bx.get("own") == 1 and ojson(CH8 + f"trans/{P[0]}.json")["units"][str(one)]["tr"] == "첫째 손질",
      f"... with some left: free, one of them ({r.get('error_code')}, {bx})")

# ---------------------------------------------------------------- 🈂 / 🔎 of a page that came: no more text boxes than its price counted
X = pc.create("again", [], [("1.png", page_png(label="1"))], {"src": "ja", "dst": "ko", "sfx": True})
if not until(X):
    raise SystemExit("setup: the page to be done again was not made")
XP = pc.pages(X)[0]
ids = [int(k) for k in json.load(open(pc.path(X, "trans", XP + ".json"), encoding="utf-8"))["units"]]
E_all = entries(save(X))   # (every line a text box)
pc.edit(X, XP, [{"id": k, "keep": True} for k in ids[1:]])
E_one = entries(save(X))   # (one text box now; the step before has them all, and so could a made-up file say)
at = 0


def unnoted(es):
    """The same file without the note that a person keeps these lines, as a version before the note wrote it (or a made-up file has it): the
    step changed the page's translations only, its layout is the one before."""
    out = dict(es)
    step = next(n for n in es if n.startswith(f"hist/{XP}/s") and n.endswith(".box.json"))
    rec, text = json.loads(es[step]), json.loads(es[step.replace(".box.", ".text.")])
    before, after = (rec[k]["layout.json"] for k in ("pre", "post"))
    out[f"pages/{XP}/layout.json"] = out.pop(f"hist/{XP}/{before}.json")
    del out[f"hist/{XP}/{after}.json"], rec["size"][before], rec["size"][after]
    rec["post"]["layout.json"] = before
    for u in text["layout"]["units"]:
        u.pop("keep", None)
    out[step], out[step.replace(".box.", ".text.")] = json.dumps(rec).encode(), json.dumps(text).encode()
    return packed(out)


def again(es, what, b, lines=None):
    """The file opened and its page done again at the price of `b` text boxes. -> (job, its folder, the answer)"""
    global at
    at += 1
    jid = f"20261222-0112{at:02d}_abcdef"
    res, ch, _ = start(jid, es)
    fake.lines, fake.replies = lines, 0
    r = run(task(jid, "redo", {"page": XP, "what": what, "fix_ok": {"p": 1, "b": b}}, fix={"p": 1, "b": b, "credits": 40 + 3 + 2 * b}))
    fake.lines = None
    check(res["ok"], f"setup: the file opens ({res.get('error_code')}, {res.get('error')})")
    return jid, ch, r


drawn = lambda ch: ch + f"out/{XP}.png" in keys(ch + "out/")   # noqa: E731
jid, ch, r = again(E_one, "translate", 1)
st = status(ch)
check(r["ok"] and st["state"] == "done" and drawn(ch) and st["bx"].get("fix") == {"r": 1, "p": 1, "b": 1} and st["bx"]["n"]["app"] == 0 and page(ch, XP)["bx"]["of"] == 1,
      f"translate again, every line but one kept by a person: they stay as drawn, the usual fix for the one ({r.get('error_code')}, {st['state']}, {st['bx']})")
# (read again makes new lines, nobody has chosen for them; translate again letters kept lines only where the file has no note of the choice)
for what, few in (("read", E_one), ("translate", unnoted(E_one))):
    jid, ch, r = again(E_all, what, len(ids))
    st = status(ch)
    check(r["ok"] and st["state"] == "done" and drawn(ch) and st["bx"].get("fix") == {"r": 1, "p": 1, "b": len(ids)} and st["bx"]["n"]["app"] == 0,
          f"{what} again, as many text boxes as before: the usual fix and nothing else ({r.get('error_code')}, {st['state']}, {st['bx']})")
    jid, ch, r = again(few, what, 1)
    st = status(ch)
    was, more = len(ojson(ch + "bill.json")["pages"][XP]["op"]), len(ids) - 1
    check(was == len(ids) and st["state"] == "awaiting" and st["note_code"] == "quote" and not drawn(ch) and "fix" not in st["bx"]
          and st["bx"]["q"]["app"] == more and st["bx"]["n"]["app"] == 0,
          f"{what} again, {len(ids)} text boxes where the price counted 1: not lettered, nothing charged, the quote asks for the others ({st['state']}, {st['bx']}, {was})")
    n0 = len(fake.requests)
    run(task(jid, "continue", {}, max_pages=1))
    st = status(ch)
    check(st["state"] == "awaiting" and not drawn(ch) and st["bx"]["q"]["app"] == more and len(fake.requests) == n0,
          f"... ▶ Continue without its price translates and letters nothing ({st['state']}, {st['bx']['q']}, {len(fake.requests) - n0} requests)")
    ways = []
    for op in ("undo", "undo", "redo"):   # (the page as it came, the file's own step before it, the page as it came)
        r = run(task(jid, "edit", {"page": XP, "history": op}, own=0, light=1, move=1), light=True)
        st = status(ch)
        ways.append((r.get("error_code") or None, st["state"], drawn(ch), page(ch, XP)["bx"]["of"], zero(st["bx"]), "rr" in ojson(ch + "bill.json")["pages"][XP]))
    check(ways == [(None, "done", True, n, True, False) for n in (1, len(ids), 1)], f"... ↶ ↶ ↷ put the page back from its saved pages, free ({ways})")
    r = run(task(jid, "edit", {"page": XP, "history": "redo"}, own=0, light=1, move=1), light=True)
    n0, r2 = len(fake.requests), run(task(jid, "continue", {}, max_pages=1))
    st = status(ch)
    check(r["ok"] and st["state"] == "awaiting" and not drawn(ch) and st["bx"]["q"]["app"] == more and st["bx"]["n"]["app"] == 0 and len(fake.requests) == n0,
          f"... ↷ the lines nobody paid for: they wait for their quote again, ▶ Continue letters nothing "
          f"({r.get('error_code')}, {r2.get('error_code')}, {st['state']}, {st['bx']}, {len(fake.requests) - n0} requests)")
    r = run(task(jid, "edit", {"page": XP, "history": "undo"}, own=0, light=1, move=1), light=True)
    r = run(task(jid, "redo", {"page": XP, "what": what, "fix_ok": {"p": 1, "b": 1}}, fix={"p": 1, "b": 1, "credits": 45}))
    q = status(ch)["bx"]["q"]["app"]
    r = run(task(jid, "continue", {"quote_ok": {"n": q, "a": 0}}, max_pages=1, quote={"n": q, "a": 0, "credits": 80 + 2 * q}))
    st = status(ch)
    rec = ojson(ch + "bill.json")["pages"][XP]
    check(r["ok"] and st["state"] == "done" and drawn(ch) and st["bx"]["n"]["app"] == more == q and "fix" not in st["bx"]
          and "rr" not in rec and len(rec["lx"]) == more and not set(rec["lx"]) & set(rec["op"]),
          f"... once more, and its quote confirmed: lettered, each of the others billed once ({r.get('error_code')}, {st['state']}, {st['bx']}, {rec})")
    b = len(ids)
    r = run(task(jid, "edit", {"page": XP, "units": [{"id": ids[0], "tr": "나중 손질"}], "fix_ok": {"p": 1, "b": b}}, fix={"p": 1, "b": b, "credits": 43 + 2 * b}))
    st = status(ch)
    check(r["ok"] and st["state"] == "done" and st["bx"]["fix"] == {"r": 1, "p": 1, "b": b} and st["bx"]["n"]["app"] == more,
          f"... and 💾 Apply after it is the usual fix ({r.get('error_code')}, {st['state']}, {st['bx']})")
# (an honest file, and a second reading that finds one text box more: only that one is asked for)
os.environ["FAKE_WORKER_MORE"] = XP
jid, ch, r = again(E_all, "read", len(ids))
st = status(ch)
check(st["state"] == "awaiting" and not drawn(ch) and "fix" not in st["bx"] and st["bx"]["q"]["app"] == 1 and st["bx"]["n"]["app"] == 0,
      f"read again finds one text box more: the quote asks for that one ({r.get('error_code')}, {st['state']}, {st['bx']})")
r = run(task(jid, "continue", {"quote_ok": {"n": 1, "a": 0}}, max_pages=1, quote={"n": 1, "a": 0, "credits": 82}))
st = status(ch)
check(r["ok"] and st["state"] == "done" and drawn(ch) and st["bx"]["n"]["app"] == 1 and "fix" not in st["bx"],
      f"... confirmed: the page is lettered, one text box billed ({r.get('error_code')}, {st['state']}, {st['bx']})")
b = len(ids) + 1
r = run(task(jid, "redo", {"page": XP, "what": "read", "fix_ok": {"p": 1, "b": b}}, fix={"p": 1, "b": b, "credits": 43 + 2 * b}))
os.environ.pop("FAKE_WORKER_MORE")
st = status(ch)
check(r["ok"] and st["state"] == "done" and drawn(ch) and st["bx"].get("fix") == {"r": 1, "p": 1, "b": b} and st["bx"]["n"]["app"] == 1,
      f"... read again with the same result: the usual fix, nothing asked twice ({r.get('error_code')}, {st['state']}, {st['bx']})")
# (a sound effect the reading was not sure of, kept as drawn: whether it is lettered is known once it is translated)
ln, tn = f"pages/{XP}/layout.json", f"pages/{XP}/trans.json"
lay, tr = json.loads(E_all[ln]), json.loads(E_all[tn])
lay["units"][-1].update(kind="sfx", low=True)
tr["units"][str(ids[-1])]["keep"] = True
E_sfx = packed({**{k: v for k, v in E_all.items() if not k.startswith("hist/")}, ln: json.dumps(lay).encode(), tn: json.dumps(tr).encode()})
b = len(ids) - 1
jid, ch, r = again(E_sfx, "translate", b)
st = status(ch)
check(r["ok"] and st["state"] == "done" and drawn(ch) and st["bx"].get("fix") == {"r": 1, "p": 1, "b": b} and page(ch, XP)["bx"]["of"] == b,
      f"an unsure sound effect that stays as drawn: the usual fix ({r.get('error_code')}, {st['state']}, {st['bx']})")
jid, ch, r = again(E_sfx, "translate", b, {k: "쾅" for k in range(1, 9)})
st = status(ch)
check(st["state"] == "awaiting" and not drawn(ch) and "fix" not in st["bx"] and st["bx"]["q"]["app"] == 1,
      f"... one that would now be lettered: the page waits for the quote of that one, no picture of it is sent ({r.get('error_code')}, {st['state']}, {st['bx']})")
os.environ["FAKE_WORKER_FAIL"] = "typeset"
jid, ch, r = again(E_all, "translate", len(ids))
os.environ.pop("FAKE_WORKER_FAIL")
st, b = status(ch), len(ids)
check(not r["ok"] and st["state"] == "done" and drawn(ch) and zero(st["bx"]), f"a redo that fails on our side leaves the page as it was, nothing charged ({r.get('error_code')}, {st['state']}, {st['bx']})")
r = run(task(jid, "edit", {"page": XP, "units": [{"id": ids[0], "tr": "나중 손질"}], "fix_ok": {"p": 1, "b": b}}, fix={"p": 1, "b": b, "credits": 43 + 2 * b}))
st = status(ch)
check(r["ok"] and st["state"] == "done" and st["bx"]["fix"] == {"r": 1, "p": 1, "b": b} and st["bx"]["n"]["app"] == 0,
      f"... and 💾 Apply after it is the usual fix ({r.get('error_code')}, {st['state']}, {st['bx']})")

# ---------------------------------------------------------------- a step without its saved page
E2 = {k: v for k, v in E.items() if k != f"hist/{P[0]}/" + next(n.split("/")[-1] for n in sorted(E) if n.startswith(f"hist/{P[0]}/s") and n.endswith(".box.json"))}
kept = [json.loads(v) for n, v in E2.items() if n.startswith(f"hist/{P[0]}/") and n.endswith(".box.json")]
named = {sha for v in kept for part in ("pre", "post") for sha in v[part].values() if sha}
E2 = {n: v for n, v in E2.items() if not (n.startswith(f"hist/{P[0]}/") and len(n.split("/")[-1].split(".")[0]) == 64
                                          and n.split("/")[-1].split(".")[0] not in named)}
X = f"hist/{P[0]}/index.json"
E2[X] = json.dumps({**json.loads(E2[X]), "by": "0" * 24, "at": ""}).encode()   # (the marks of an edit cut off: one project's own)
J2 = "20261222-010200_abcdef"
res, CH2, _ = start(J2, packed(E2))
check(res["ok"] and not {"by", "at"} & set(ojson(CH2 + f"hist/{P[0]}.json")), f"what a page's list says of an edit cut off is not taken over ({res.get('error_code')})")
h2 = page(CH2, P[0])["hist"]
check(res["ok"] and ojson(CH2 + "job.json")["opened"]["notes"] == ["history"] and len(h2["steps"]) == 3 and h2["cursor"] == 2,
      f"a step without its saved page ends the history there, said once ({res.get('error_code')}, {[s['what'] for s in h2['steps']]}, {h2['cursor']})")
# (the page marks the next step each way, no other)
check([bool(s.get("free")) for s in h2["steps"]] == [False, True, True] and not differ(local(A, P[0]), stored(CH2, P[0])),
      f"... the next ↶ and the next ↷ are free, the page is as it was ({[s.get('free') for s in h2['steps']]}, {differ(local(A, P[0]), stored(CH2, P[0]))})")
r = run(task(J2, "edit", {"page": P[0], "history": "undo"}, light=1, move=1), light=True)
r2 = run(task(J2, "edit", {"page": P[0], "history": "undo"}, light=1, move=1), light=True)
check(r["ok"] and r2["ok"] and page(CH2, P[0])["hist"]["cursor"] == 0 and not arrow(CH2, P[0]) and zero(status(CH2)["bx"]),
      f"... ↶ goes back to that step, free, and ends there ({r.get('error_code')}, {r2.get('error_code')}, {page(CH2, P[0])['hist']['cursor']})")

# ---------------------------------------------------------------- pages not translated yet
W = pc.create("half", [], [(f"{k}.png", page_png(label=str(k))) for k in range(1, 4)], {"src": "ja", "dst": "ko"}, queue=False)
pc._set(W, state="stopped", note="stopped")
J3 = "20261222-010300_abcdef"
res, CH3, _ = start(J3, entries(save(W)))
st = status(CH3)
check(res["ok"] and st["state"] == "stopped" and st["n_pages"] == 3 and st["n_done"] == 0 and zero(st["bx"]) and "op" not in st["bx"],
      f"a project not translated yet opens stopped, nothing of it counted ({res['ok']}, {st['state']}, {st['n_pages']}, {st['n_done']}, {st['bx']})")
r = run(task(J3, "continue", {}, max_pages=3))
st = status(CH3)
check(r["ok"] and st["state"] == "awaiting" and st["bx"]["rd"]["app"] == 3, f"▶ Continue reads its pages at the usual price ({r.get('error_code')}, {st['state']}, {st['bx']['rd']})")

node = shutil.which("node")
if node:   # the page asks a price exactly where the job wants one (the view's own0 = none of the day's pages left)
    got = json.loads(subprocess.run([node, os.path.join(os.path.dirname(os.path.abspath(__file__)), "page_price.mjs")],
                                    input=json.dumps([a[0] for a in ASKED]), capture_output=True, text=True, timeout=60, check=True).stdout)
    # (with a price sent: "ok" = it was due, "quote_changed" = it was not; a lettering that failed was priced before)
    due = [code != "quote_changed" if paid else code == "quote_needed" for _a, paid, code in ASKED]
    check([g["n"] for g in got] == [int(d) for d in due] and [bool(g["asks"]) for g in got] == due,
          f"the page's own code asks a price for the same boxes as the job, {sum(due)} of {len(due)} ({[g['n'] for g in got]}, {due})")
    cost = [(g["shown"], g["cost"]) for g in got]
    done = [paid and code == "ok" for _a, paid, code in ASKED]
    check(any(done) and all(c == (s if d else 0) and (s > 0) == w for (s, c), d, w in zip(cost, done, due)),
          f"... and what it shows is what is charged, nothing for a free or a refused one (shown, charged: {cost}, {done})")
    why = ["today" if g["asks"][0].startswith("Today's free text boxes for projects opened from a .willtoon file are used up.")
           else "page" if g["asks"][0].startswith("This adds 1 text box beyond the confirmed ones and the 3 you can add for free") else g["asks"][0]
           for g in got if g["asks"]]
    want = ["today" if "own0" in a[0]["box"] and a[0]["pages"][0]["bx"]["fu"] < 3 else "page" for (a, _p, _c), d in zip(ASKED, due) if d]
    check(why == want and {"today", "page"} <= set(why), f"... and says why: the day's free ones are used up, or the page's three ({why})")
else:
    print("(node is not on the PATH: the page's own price was not compared)")

# ---------------------------------------------------------------- added boxes on pages that are not finished: free places are given, one page of the day each
E1 = dict(E)
proj = json.loads(E1["project.json"])
proj["hidden"], proj["added_used"] = [], {}
E1["project.json"] = json.dumps(proj).encode()
boxes = 0
for p in P:   # (as a made-up file would have it: every page only read, three added boxes, every other line kept as drawn)
    ln, tn = f"pages/{p}/layout.json", f"pages/{p}/trans.json"
    lay, tr = json.loads(E1[ln]), json.loads(E1[tn])
    k = 0
    for u in lay["units"]:
        e = tr["units"].get(str(u["id"]))
        if u.get("kind") != "sfx" and k < 3 and e is not None:
            u["hand"], k = True, k + 1
            e.pop("keep", None)
        elif e is not None:
            e["keep"] = True
            u.pop("hand", None)
    boxes += k
    E1[ln], E1[tn] = json.dumps(lay).encode(), json.dumps(tr).encode()
    for x in [x for x in E1 if x in (f"pages/{p}/out.png", f"pages/{p}/fit.json", f"pages/{p}/left.json", f"pages/{p}/facts.json") or x.startswith(f"hist/{p}/")]:
        del E1[x]
E1 = packed(E1)
for at, (own, pages, by) in enumerate(((0, 0, {}), (2, 2, {}), (9, 4, {}), (9, 0, {"own_by": int(time.time()) - 1}), (9, 4, {"own_by": int(time.time()) + 600}))):
    jid = f"20261222-0110{at:02d}_abcdef"
    res, ch, _ = start(jid, E1, own=own, **by)
    s0 = status(ch)
    r = run(task(jid, "continue", {}, max_pages=4))   # (no price with it)
    st = status(ch)
    n1 = sum(1 for p in P if ch + f"out/{p}.png" in keys(ch + "out/"))
    check(res["ok"] and s0["bx"]["own"] == pages and st["bx"]["own"] == pages and n1 == pages and st["bx"]["n"]["app"] == 0
          and (st["state"], st["bx"]["q"]["app"] > 0) == (("done", False) if pages == 4 else ("awaiting", True)),
          f"{boxes} added boxes on 4 pages only read, {own} of the day's pages left{' (taken up too late)' if own and not pages else ''}: {pages} pages free, counted at the opening, the others wait for "
          f"their price ({res.get('error_code')}, {s0['bx']['own']}, {n1}, {st['state']}, {st['bx']['q']})")
for what, change in (("with a plain start", {"open": None, "light": None}), ("below 0", {"own": -1}), ("true", {"own": True})):
    try:
        pipeline.check_task({**ok, "own": 3, **change})
        check(False, f"refused: `own` {what}")
    except pipeline.TaskError as e:
        check(e.code == "bad_task", f"refused: `own` {what} ({e.code})")

# ---------------------------------------------------------------- a forged "finished" page: no free translation or lettering
E4 = dict(E)
tn = f"pages/{P[0]}/trans.json"
tv = json.loads(E4[tn])
for u in tv["units"].values():
    u["redo"] = True
E4[tn] = json.dumps(tv).encode()
del E4[f"pages/{P[1]}/out.png"], E4[f"pages/{P[1]}/fit.json"]
J4 = "20261222-010400_abcdef"
res, CH4, _ = start(J4, packed(E4))
st = status(CH4)
t4 = ojson(CH4 + f"trans/{P[0]}.json")["units"]
bill4 = ojson(CH4 + "bill.json")["pages"]
check(res["ok"] and st["state"] == "awaiting" and st["bx"]["n"]["app"] == 0 and st["bx"]["q"]["app"] > 0 and st["bx"]["op"] == 4,
      f"a page whose picture is not in the file waits for its quote ({res.get('error_code')}, {st['state']}, {st['bx']['q']})")
check(not any(u.get("redo") for u in t4.values()) and bill4[P[1]]["op"] == [] and bill4[P[0]]["op"],
      "a finished page's marks to letter it again are taken off; the other page's boxes are asked for")
q = st["bx"]
r = run(task(J4, "continue", {"quote_ok": {"n": q["q"]["app"], "a": q["qa"]["app"]}}, max_pages=4,
             quote={"n": q["q"]["app"], "a": q["qa"]["app"], "credits": 80 + 2 * q["q"]["app"]}))
st = status(CH4)
check(r["ok"] and st["state"] == "done" and st["bx"]["n"]["app"] == q["q"]["app"] and st["bx"]["rd"]["app"] == 0,
      f"... and are lettered and billed once confirmed, its reading not ({r.get('error_code')}, {st['state']}, {st['bx']['n']})")

# ---------------------------------------------------------------- a made-up step whose saved page is not a finished one
def bend(es, p, side, change, wait=False):
    """The newest step of page `p` with other files on one side of its saved page (`change`: name -> bytes, None = not there),
    its text snapshot, the contents and the lists as the file's own checks want them. `wait`: made a step that waits for its quote."""
    es, folder = dict(es), f"hist/{p}/"
    idx = json.loads(es[folder + "index.json"])
    s = idx["steps"][-1]
    at = folder + s["id"] + ".box.json"
    if wait:
        s.update(what="reread", wait=True)
        es.update({folder + "index.json": json.dumps(idx).encode(), at: json.dumps({**json.loads(es[at]), "whole": True}).encode()})
    rec, by = json.loads(es[at]), {hashlib.sha256(b).hexdigest(): b for b in [*es.values(), *(b for b in change.values() if b is not None)]}
    rec[side].update({n: hashlib.sha256(b).hexdigest() if b is not None else None for n, b in change.items()})
    rec["size"] = {}
    for x in [x for x in es if x.startswith(folder) and re.fullmatch(r"[0-9a-f]{64}[.](png|json)", x[len(folder):])]:
        del es[x]
    for n in rec["pre"]:
        for sha in {rec["pre"][n], rec["post"][n]} - {None} if rec["pre"][n] != rec["post"][n] or "whole" in rec else ():
            es[folder + sha + os.path.splitext(n)[1]] = by[sha]
            rec["size"][sha] = len(by[sha])
    es[at] = json.dumps(rec).encode()
    lay, tr = (json.loads(by[rec[side][n]]) if rec[side][n] else None for n in ("layout.json", "trans.json"))
    for u in (tr or {"units": {}})["units"].values():
        u.pop("redo", None)
    es[folder + (s["id"] if side == "post" else "base") + ".text.json"] = json.dumps({"layout": lay, "trans": tr}).encode()
    return packed(es)


G = pc.create("made-up steps", [], [("1.png", page_png(label="1"))], {"src": "ja", "dst": "ko", "sfx": True})
if not until(G):
    raise SystemExit("setup: the page for the made-up steps was not made")
GP = pc.pages(G)[0]
pc.edit(G, GP, [{"id": first(G, GP), "tr": "손질"}])
E_back = entries(save(G))   # (one step made)
pc.history_move(G, GP, "undo")
E_ahead = entries(save(G))   # (the same step taken back)
asked = json.loads(E_back[f"pages/{GP}/trans.json"])
for u in asked["units"].values():
    u["redo"] = True
unread = json.loads(E_back[f"pages/{GP}/layout.json"])
unread["ocr_pending"] = True
FORGED = {"without its picture": {"out.png": None}, "with every line marked for the translator": {"trans.json": json.dumps(asked).encode()},
          "without its translation": {"trans.json": None, "out.png": None}, "with a picture and no translation": {"trans.json": None},
          "without its reading": {"layout.json": None, "trans.json": None, "clean.png": None, "clean.json": None, "out.png": None},
          "still to be read": {"layout.json": json.dumps(unread).encode()}, "without its cleared picture": {"clean.png": None}}

# ---------------------------------------------------------------- a finished page done again that waits for its quote: ↶ is there, all its boxes are asked for
def waiting(what):
    """A project of the own PC whose page was changed twice (an added box among it) and then done again, as the online service
    leaves it: read, held back for its quote. -> (its file, the file after ↶, the finished page, the page that waits)"""
    jid = pc.create("waits", [], [("1.png", page_png(label="1"))], {"src": "ja", "dst": "ko", "sfx": True})
    if not until(jid):
        raise SystemExit("setup: the page that waits was not made")
    p = pc.pages(jid)[0]
    pc.edit(jid, p, [{"id": first(jid, p), "tr": "손질"}])
    pc.addbox(jid, p, [60, 890, 420, 1000], src="ドン", tr="쿵")
    whole = local(jid, p)
    pc.hold_back, os.environ["FAKE_WORKER_MORE"] = (lambda _jid, pages: {p}), p
    pc.redo(jid, p, what)
    if not until(jid, ("awaiting",)):
        raise SystemExit("setup: the page does not wait")
    pc.hold_back = None
    os.environ.pop("FAKE_WORKER_MORE")
    held, es = local(jid, p), entries(save(jid))
    pc.history_move(jid, p, "undo")
    return p, es, entries(save(jid)), whole, held


at = 0
for what in ("read", "translate"):
    WP, now_waits, one_ahead, whole, held = waiting(what)
    for says, es in (("saved while it waits", now_waits), ("saved after ↶", one_ahead)):
        at += 1
        jid = f"20261222-0114{at:02d}_abcdef"
        own = 0 if what == "read" else 9   # (the added box of a page only to be lettered: free while the day has pages, one of them)
        res, ch, _ = start(jid, es, own=own)
        st, rec, log = status(ch), ojson(ch + "bill.json")["pages"][WP], []
        if es is now_waits:
            check(res["ok"] and st["state"] == "awaiting" and st["note_code"] == "quote" and not differ(held, stored(ch, WP)) and rec.get("rr") == [] and rec["op"]
                  and len(rec["fx"]) == 1 and ojson(ch + "job.json")["opened"]["notes"] == [],
                  f"{what} again, {says}: it opens waiting, its history whole ({res.get('error_code')}, {st['state']}, {rec})")
            log.append(run(task(jid, "edit", {"page": WP, "history": "undo"}, own=0, light=1, move=1), light=True).get("error_code") or None)
        st = status(ch)
        check(log in ([], [None]) and st["state"] == "done" and not differ(whole, stored(ch, WP)) and zero(st["bx"]) and "rr" not in ojson(ch + "bill.json")["pages"][WP],
              f"{what} again, {says}: the finished page is there, free ({log}, {st['state']}, {differ(whole, stored(ch, WP))}, {st['bx']})")
        r = run(task(jid, "edit", {"page": WP, "history": "redo"}, own=0, light=1, move=1), light=True)
        n0, st, of = len(fake.requests), status(ch), page(ch, WP)["bx"]["of"]
        free = 1 if own and es is now_waits else 0
        asked = {k: st["bx"][k]["app"] for k in ("q", "qa")}
        check(r["ok"] and st["state"] == "awaiting" and not differ(held, stored(ch, WP)) and asked["q"] == of - free and zero({**st["bx"], "q": {}, "qa": {}}),
              f"... ↷ the page that waits: its quote asks for each of its {of} text boxes{' but the added one' if free else ''} ({r.get('error_code')}, {st['state']}, {st['bx']})")
        got = []
        for op, want in (("undo", whole), ("redo", held)) * 2:
            r = run(task(jid, "edit", {"page": WP, "history": op}, own=0, light=1, move=1), light=True)
            got.append((r.get("error_code") or None, differ(want, stored(ch, WP)), status(ch)["state"], status(ch)["bx"]["q"]["app"]))
        check(got == [(None, [], "done", 0), (None, [], "awaiting", asked["q"])] * 2, f"... ↶ and ↷ in turn: the finished page and the one that waits, the quote the same ({got})")
        run(task(jid, "continue", {}, max_pages=1))
        st = status(ch)
        check(st["state"] == "awaiting" and not differ(held, stored(ch, WP)) and len(fake.requests) == n0 and zero({**st["bx"], "q": {}, "qa": {}}),
              f"... ▶ Continue without its price translates and letters nothing ({st['state']}, {len(fake.requests) - n0} requests, {st['bx']})")
        r = run(task(jid, "continue", {"quote_ok": {"n": asked["q"], "a": asked["qa"]}}, max_pages=1, quote={"n": asked["q"], "a": asked["qa"], "credits": 80 + 2 * asked["q"]}))
        st, new, paid = status(ch), stored(ch, WP), status(ch)["bx"]["n"]["app"]
        check(r["ok"] and st["state"] == "done" and paid == asked["q"] and new[f"out/{WP}.png"] and "fix" not in st["bx"],
              f"... confirmed: lettered, each text box billed once ({r.get('error_code')}, {st['state']}, {st['bx']})")
        got = []
        for op, want in (("undo", whole), ("redo", new)):
            r = run(task(jid, "edit", {"page": WP, "history": op}, own=0, light=1, move=1), light=True)
            got.append((r.get("error_code") or None, differ(want, stored(ch, WP)), status(ch)["state"], status(ch)["bx"]["n"]["app"] == paid))
        check(got == [(None, [], "done", True)] * 2, f"... then ↶ the finished page, ↷ the paid one, free ({got})")

# ... hidden and shown more often than a history holds steps: the step it waits at stays, though it came with a file
WP, es, _, whole, held = waiting("read")
jid = "20261222-011480_abcdef"
res, ch, _ = start(jid, es)
bad = [a for _ in range(16) for a in ("hide", "show") if not run(task(jid, "edit", {"page": WP, "page_action": a}, light=1), light=True)["ok"]]
st, idx = status(ch), ojson(ch + f"hist/{WP}.json")
check(res["ok"] and not bad and len(idx["steps"]) <= history.DEPTH and idx["steps"][0].get("wait") is True and st["state"] == "awaiting"
      and not differ(held, stored(ch, WP)) and zero({**st["bx"], "q": {}, "qa": {}}), f"16 times hidden and shown after the opening: it waits as before ({len(idx['steps'])} steps, {bad}, {st['state']}, {st['bx']})")
got = [run(task(jid, "edit", {"page": WP, "history": "undo"}, own=0, light=1, move=1), light=True).get("error_code") or None for _ in idx["steps"]]
st = status(ch)
check(not any(got) and st["state"] == "done" and not differ(whole, stored(ch, WP)) and zero(st["bx"]), f"... {len(got)} times ↶: the finished page, free ({set(got)}, {st['state']}, {st['bx']})")

at = 0
for op, es, side in (("redo", E_ahead, "post"), ("undo", E_back, "pre")):
    for what, change in FORGED.items():
        at += 1
        jid = f"20261222-0113{at:02d}_abcdef"
        res, ch, _ = start(jid, bend(es, GP, side, change), own=9)
        n0, was = len(fake.requests), raw(ch + f"out/{GP}.png") if res["ok"] else b""
        r = run(task(jid, "edit", {"page": GP, "history": op}, own=9, light=1, move=1), light=True)
        r2 = run(task(jid, "continue", {}, max_pages=1))
        st, h = status(ch), page(ch, GP)["hist"]
        check(res["ok"] and r.get("error_code") == "no_" + op and st["state"] == "done" and not h.get("steps") and len(fake.requests) == n0
              and ojson(ch + "job.json")["opened"]["notes"] == ["history"] and raw(ch + f"out/{GP}.png") == was and zero(st["bx"]),
              f"a made-up {op} step to the page {what} is not taken; ▶ Continue finds nothing to do ({res.get('error_code')}, {r.get('error_code')}, "
              f"{r2.get('error_code')}, {st['state']}, {len(h.get('steps') or [])} steps, {len(fake.requests) - n0} requests)")

# (the same pages said to wait for a quote: only one that is read and has no picture does, and all its boxes are asked for)
at = 0
for what, change in FORGED.items():
    at += 1
    jid = f"20261222-0115{at:02d}_abcdef"
    res, ch, _ = start(jid, bend(E_ahead, GP, "post", change, wait=True), own=9)
    fits = what in ("without its picture", "without its translation")
    n0, was = len(fake.requests), raw(ch + f"out/{GP}.png") if res["ok"] else b""
    r = run(task(jid, "edit", {"page": GP, "history": "redo"}, own=9, light=1, move=1), light=True)
    r2 = run(task(jid, "continue", {}, max_pages=1))
    st, of, there = status(ch), page(ch, GP)["bx"]["of"], ch + f"out/{GP}.png" in keys(ch + "out/")
    check(res["ok"] and (r.get("error_code") or None) == (None if fits else "no_redo") and len(fake.requests) == n0 and zero({**st["bx"], "q": {}, "qa": {}})
          and (st["state"] == "awaiting" and not there and st["bx"]["q"]["app"] == of > 0 if fits else st["state"] == "done" and there and raw(ch + f"out/{GP}.png") == was),
          f"made up as a page that waits, {what}: {'its quote asks for every text box' if fits else 'not taken'}, nothing translated or lettered "
          f"({res.get('error_code')}, {r.get('error_code')}, {r2.get('error_code')}, {st['state']}, {st['bx']['q']} of {of}, {len(fake.requests) - n0} requests)")
res, ch, _ = start("20261222-011599_abcdef", bend(E_ahead, GP, "post", {}, wait=True), own=9)
n0, sid = len(fake.requests), json.loads(E_ahead[f"hist/{GP}/index.json"])["steps"][-1]["id"]
rec = ojson(ch + f"hist/{GP}/{sid}.box.json")
r = run(task("20261222-011599_abcdef", "edit", {"page": GP, "history": "redo"}, own=0, light=1, move=1), light=True)
check(res["ok"] and r["ok"] and status(ch)["state"] == "done" and zero(status(ch)["bx"]) and len(fake.requests) == n0 and "whole" not in rec
      and not any("wait" in s for s in ojson(ch + f"hist/{GP}.json")["steps"]),
      f"a finished page said to wait: the step is one like any other, it says neither ({res.get('error_code')}, {r.get('error_code')}, {sorted(rec)})")
es = bend(E_back, GP, "post", {n: None for n in ("out.png", "fit.json", "left.json", "facts.json")}, wait=True)
es = {n: b for n, b in es.items() if n not in {f"pages/{GP}/{x}" for x in ("out.png", "fit.json", "left.json", "facts.json")}}
for at, (what, change) in enumerate(FORGED.items()):
    jid = f"20261222-0116{at:02d}_abcdef"
    res, ch, _ = start(jid, bend(es, GP, "pre", change), own=9)
    n0, h = len(fake.requests), page(ch, GP).get("hist") or {}
    r = run(task(jid, "edit", {"page": GP, "history": "undo"}, own=9, light=1, move=1), light=True)
    run(task(jid, "continue", {}, max_pages=1))
    st = status(ch)
    check(res["ok"] and not h.get("steps") and not r["ok"] and st["state"] == "awaiting" and st["bx"]["q"]["app"] == page(ch, GP)["bx"]["of"] > 0 and len(fake.requests) == n0
          and ch + f"out/{GP}.png" not in keys(ch + "out/") and zero({**st["bx"], "q": {}, "qa": {}}),
          f"a page that waits, one ↶ from a made-up page {what}: it opens without that step, its quote asks for every text box "
          f"({res.get('error_code')}, {r.get('error_code')}, {st['state']}, {st['bx']['q']})")

# ---------------------------------------------------------------- refused, nothing of the pages left
k = 0


def refuse(what, code, es, **kw):
    global k
    k += 1
    jid = f"20261222-0200{k:02d}_abcdef"
    r, ch, _ = start(jid, es, **kw)
    left = [x[len(ch):] for x in keys(ch) if not x.endswith(("/job.json", "/status.json", "/detail.enc"))]
    s = status(ch)
    j = ojson(ch + "job.json")
    check(not r["ok"] and s["state"] == "failed" and s["error_code"] == code and not left and j.get("opening") == 1 and "opened" not in j,
          f"refused, nothing left: {what} ({s['state']}, {s['error_code']}: {j.get('error', '')[:70]}; {left[:3]})")
    return jid


refuse("a newer format", "newer_file", packed(E, {"format": 2}))
WP, es, _, _, _ = waiting("read")
v0 = json.loads(es[f"hist/{WP}/index.json"])
for on, by in ((True, ""), (False, ", taken back")):
    for what, step, files in (("an edit", {"what": "edit", "parts": ["text"]}, {"text.json": es[f"hist/{WP}/{v0['steps'][-1]['id']}.text.json"]}),
                              ("a drawing", {"what": "draw_clear", "parts": ["draw"]}, {"draw.json": b'{"v": 1, "rev": 1, "w": null, "h": null, "frames": [], "parts": []}'})):
        v = json.loads(json.dumps(v0))
        v["steps"].append({"id": "s0099", "who": "user", "t": v["steps"][-1]["t"] + 1, **step})
        v.update(seq=99, cursor=len(v["steps"]) - (not on))
        refuse(f"{what} after the step a page waits at{by}", "bad_project_file",
               packed({**es, f"hist/{WP}/index.json": json.dumps(v).encode(), **{f"hist/{WP}/s0099.{n}": b for n, b in files.items()}}))
refuse("more pages than the task allows", "too_many_pages", E, max_pages=2)
refuse("a page's file changed", "bad_project_file", {**E, f"pages/{P[1]}/out.png": E[f"pages/{P[1]}/clean.png"][:len(E[f"pages/{P[1]}/out.png"])].ljust(len(E[f"pages/{P[1]}/out.png"]), b"x")})
refuse("project.json changed", "bad_project_file", {**E, "project.json": E["project.json"].replace(b"made-up note", b"made-up nota")})
dbl = json.loads(E[f"pages/{P[1]}/trans.json"])
dbl["units"].update({"0" + k: {**v, "tr": "다른 말", "keep": False} for k, v in dbl["units"].items()})
for v in [v for k, v in dbl["units"].items() if not k.startswith("0")]:
    v["keep"] = True
refuse("a line under two names, kept as drawn under one and translated under the other", "bad_project_file",
       packed({**{n: b for n, b in E.items() if n not in (f"pages/{P[1]}/out.png", f"pages/{P[1]}/fit.json")}, f"pages/{P[1]}/trans.json": json.dumps(dbl).encode()}))
lay = json.loads(E[f"pages/{P[1]}/layout.json"])
for what, change in (("a line without its blocks, which no lettering could take", lambda v: v["units"][0].pop("blocks")),
                     ("a number of 400 digits", lambda v: v["units"][0].update(bbox=[0, 0, 10 ** 400, 9]))):
    bad = json.loads(json.dumps(lay))
    change(bad)
    refuse(what, "bad_project_file", packed({**E, f"pages/{P[1]}/layout.json": json.dumps(bad).encode()}))
refuse("a page that was read without its masks", "bad_project_file", packed({n: b for n, b in E.items() if n != f"pages/{P[1]}/mask_text.png"}))
for at, n in ((1, "src.jpg"), (3, "src.png")):
    pic = E[f"pages/{P[at]}/{n}"]
    refuse(f"half the source of page {at + 1}, which was read", "bad_project_file", packed({**E, f"pages/{P[at]}/{n}": pic[:len(pic) // 2]}))
refuse("something in its list that this version does not know", "bad_project_file", packed(E, {"later": 1}))
refuse("the same in a newer version's list", "newer_file", packed(E, {"later": 1, "app": "99.0.0"}))
refuse("a list of more than 16 MB", "bad_project_file", E, change=lambda up: up.update(list=up["list"].ljust(16 * 1024 * 1024 + 1)))
refuse("something beside the uploads' lists", "bad_manifest", E, change=lambda up: up.update(more=1))
refuse("... in the line of a bundle", "bad_manifest", E, change=lambda up: up["files"][0].update(more=1))
refuse("the bundles under other pages' names", "bad_manifest", E, change=lambda up: up["files"][0].update(name=P[1]))
made = []
was, openfile.json = openfile.json, type("J", (), {"dumps": json.dumps, "loads": staticmethod(lambda s, **kw: made.append(len(s)) or json.loads(s, **kw))})
try:
    refuse("millions of empty brackets in the uploads' list", "bad_project_file", E, change=lambda up: up.update(title=[[]] * 1200000))
finally:
    openfile.json = was
check(not made, f"... before a value is made of them ({made})")
for where, name, most in (("deploy/worker/src/projfile.js", "LIST_MAX = 64 * MB;", openfile.SEALED_MANIFEST_MAX), ("web/projfile_cloud.js", "LIST_MAX = 16 * 1048576,", projfile.MANIFEST_MAX)):
    with open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", where), encoding="utf-8") as f:
        check(name in f.read() and most == int(name.split()[2]) * 1024 * 1024, f"the same limit in {where}: {name}")
refuse("another language pair than the task's", "bad_project_file", E, opts={"src": "en", "dst": "ko"})
refuse("a page of another size", "bad_project_file", packed({**E, f"pages/{P[1]}/out.png": page_png(50, 60)}))
refuse("a forged history index", "bad_project_file", packed({**E, f"hist/{P[0]}/index.json": E[f"hist/{P[0]}/index.json"].replace(b'"cursor": 3', b'"cursor": 29')
                                                            .replace(b'"cursor":3', b'"cursor":29')}))
refuse("a path out of the project", "bad_project_file", packed({**E, f"pages/{P[0]}/../../x.png": page_png()}))


def lie(up):
    up["files"][0]["size"] += 1


refuse("a bundle of another length than its list", "bad_manifest", E, change=lie)
bad_job = refuse("a last page that is damaged, the others stored before it", "bad_project_file",
                 packed({**E, f"pages/{P[3]}/clean.png": E[f"pages/{P[3]}/clean.png"][:-30]}))
r = run(task(bad_job, "continue", {}, max_pages=4))
check(r.get("error_code") == "bad_task" or r.get("refused") == "bad_task", f"▶ Continue of a file that did not open is refused ({r.get('error_code')}, {r.get('refused')})")

# the marks have to travel together, and only this kind of start runs on the light class
J5 = "20261222-010500_abcdef"
upload(J5, E)
for what, t5 in (("open only in the clear", task(J5, "start", {}, options={"src": "ja", "dst": "ko"}, open=1, light=1)),
                 ("open only in the envelope", task(J5, "start", {"open": 1}, options={"src": "ja", "dst": "ko"}))):
    r = run(t5, light="light" in t5)
    check(not r["ok"] and (r.get("error_code") or r.get("refused")) == "bad_task" and not any("/src/" in x for x in keys(f"ch/{U}/{J5}/")),
          f"refused: {what} ({r.get('error_code')}, {r.get('refused')})")

# ---------------------------------------------------------------- an opening has its time, by the size the store tells
GB = 1024 ** 3
got = [openfile.open_seconds(n) for n in (0, 2 * GB, 2 * GB + 1, 3 * GB, 3 * GB + 1, 7 * GB + 1, 8 * GB, 8 * GB + 1, 800 * GB)]
check(got == [300, 300, 360, 360, 420, 540, 540, 540, 540], f"5 minutes up to 2 GB, one more for each started GB above it, 9 at most ({got})")
clock, got = openfile._Clock(), []
for size, n in ((0, 200), (0, 201), (0, 300), (0, 301), (0, 500), (2 * GB + 1, 500), (3 * GB + 1, 500), (7 * GB, 200)):
    clock.allow(size, n)
    got.append(round(clock.end - clock.start))
check(got == [300, 360, 360, 420, 480, 540, 540, 540], f"above 200 pages one minute more for each started 100, the same 9 at most ({got})")
check(modal_app.LIGHT["timeout"] >= openfile.OPEN_MOST + 300, f"the container outlives the longest opening by 5 minutes, to clear what is stored ({modal_app.LIGHT['timeout']} s)")
asked, puts, at_once = [], [0], [0, 0]
real_seconds, real_put, real_del, guard = openfile.open_seconds, client.put_object, client.delete_object, threading.Lock()
real_again = r2sync.AGAIN


def slow_put(delay, fail_at=0, fails=10 ** 9):
    """A store that takes `delay` seconds a file; from the file `fail_at` on it does not answer, `fails` calls long."""
    def put(**kw):
        with guard:
            puts[0] += 1
            n = puts[0]
            at_once[0] += 1
            at_once[1] = max(at_once)
        try:
            if "/status.json" not in kw["Key"]:   # (the project's own files; the state is written by the run beside them)
                time.sleep(delay)
                if fail_at and fail_at <= n < fail_at + fails and not kw["Key"].endswith(("/job.json", "/detail.enc")):
                    raise ConnectionError("made up: the store does not answer")
            return real_put(**kw)
        finally:
            with guard:
                at_once[0] -= 1
    puts[0], at_once[:] = 0, [0, 0]
    return put


def limit(seconds):
    return lambda size: asked.append(size) or (seconds if size else 180)


try:
    J20 = "20261222-013100_abcdef"
    openfile.open_seconds = lambda size: asked.append(size) or real_seconds(size)
    client.put_object = slow_put(0.05)
    t20 = time.time()
    r, CH20, _ = start(J20, E)
    t20, n20 = time.time() - t20, puts[0]
    st = status(CH20)
    kept = sum(o["Size"] for o in client.list_objects_v2(Bucket=B, Prefix=f"in/{U}/{J20}/")["Contents"] if not o["Key"].endswith("/manifest"))
    check(r["ok"] and st["state"] == "done" and n20 > 60 and at_once[1] >= 8, f"a store that answers slowly gets many files side by side ({n20} files, {at_once[1]} at once, {t20:.1f} s; {r.get('error_code')})")
    check(asked[-1] == kept and asked[0] == 0, f"the size that counts is the stored bundles' own ({asked}, {kept})")
    # as many at once as the opening may have: every file waits until more are on their way than any other task asks for
    J22, more, most = "20261222-013300_abcdef", threading.Event(), [0, 0]

    def meet(**kw):
        if not kw["Key"].startswith("ch/") or kw["Key"].endswith(("/status.json", "/job.json", "/detail.enc")):
            return real_put(**kw)
        with guard:
            most[0] += 1
            most[1] = max(most)
            if most[0] > r2sync.CALLS:
                more.set()
        more.wait(20)
        try:
            return real_put(**kw)
        finally:
            with guard:
                most[0] -= 1
    client.put_object = meet
    r, _, _ = start(J22, E)
    check(r["ok"] and r2sync.CALLS < most[1] <= r2sync.OPENING, f"an opening sends more files side by side than a task asks for ({most[1]}, {r2sync.CALLS}, at most {r2sync.OPENING})")
    openfile.open_seconds = limit(0.8)
    client.put_object = slow_put(1.0)
    slow = refuse("an opening past its time, its files still on their way", "open_timeout", E)
    n = puts[0]
    time.sleep(1.2)
    ch = f"ch/{U}/{slow}/"
    left = [x[len(ch):] for x in keys(ch) if not x.endswith(("/job.json", "/status.json", "/detail.enc"))]
    check(n > 5 and not left and not os.listdir(os.path.join(root, "mem")), f"... nothing of it comes later, nothing is left in the job's memory ({n} files sent; {left[:3]})")
    openfile.open_seconds = lambda size: -1
    refuse("an opening without any time", "open_timeout", E)
    # a store that does not answer for a moment: asked again, and the file opens; one that stays away ends it at once when it is refused
    r2sync.AGAIN = (0.2, 0.2, 0.2)
    openfile.open_seconds = real_seconds
    client.put_object = slow_put(0.02, fail_at=20, fails=40)
    r, CH23, _ = start("20261222-013400_abcdef", E)
    names = [sorted(re.sub("[0-9a-f]{64}", "#", x[len(c):]) for x in keys(c)) for c in (CH20, CH23)]   # (a saved page's name is the project key's)
    check(r["ok"] and status(CH23)["state"] == "done" and names[0] == names[1], f"a store that does not answer 40 calls of an opening: asked again, the file opens ({r.get('error_code')})")
    r2sync.AGAIN = (30, 30, 30)
    client.put_object, t0 = slow_put(0.02, fail_at=20), time.time()
    openfile.open_seconds = limit(2)
    refuse("a store that stays away until the time is over", "open_timeout", E)
    check(time.time() - t0 < 15, f"... the calls that wait to be made again end with it ({time.time() - t0:.1f} s)")
    r2sync.AGAIN = (0.05, 0.05, 0.05)
    openfile.open_seconds = real_seconds
    client.put_object = slow_put(0.05, fail_at=40)
    broken = refuse("a store that stops answering halfway", "store", E)
    time.sleep(0.3)
    ch = f"ch/{U}/{broken}/"
    check(not [x for x in keys(ch) if "/src/" in x or "/pages/" in x or "/hist/" in x], "... nothing of it comes later")
    # what was stored goes many files a call; a file such a call leaves goes alone, and so does every one where there is no such call
    for what in ("all of them", "some left", "no such call"):
        calls, single = [], []

        def many(Bucket, Delete, what=what):
            ks = [o["Key"] for o in Delete["Objects"]]
            calls.append(len(ks))
            if what == "no such call":
                raise NotImplementedError("made up")
            for x in ks[3:] if what == "some left" else ks:
                real_del(Bucket=Bucket, Key=x)
            return {"Errors": [{"Key": x, "Code": "InternalError"} for x in ks[:3]]} if what == "some left" else {}
        client.delete_objects = many
        client.delete_object = lambda **kw: single.append(kw["Key"]) or real_del(**kw)
        client.put_object = slow_put(0.02, fail_at=40)
        refuse(f"a store that stops answering halfway, removing: {what}", "store", E)
        alone = [x for x in single if not x.endswith("/job.json")]
        want = {"all of them": 0, "some left": 3 * len(calls), "no such call": sum(calls)}[what]
        check(calls and sum(calls) > 10 and max(calls) > 10 and len(alone) == want, f"... {sum(calls)} files in {len(calls)} calls, {len(alone)} alone")
finally:
    client.__dict__.pop("delete_objects", None)
    r2sync.AGAIN = real_again
    openfile.open_seconds, client.put_object, client.delete_object = real_seconds, real_put, real_del

# ---------------------------------------------------------------- pages whose signs are still to come: the own PC's, not kept here
pj = json.loads(E["project.json"])
for k, v in enumerate(({P[1]: [1, 2]}, [P[1], "099"])):   # (the second: an earlier form, a list of pages)
    r, CH21, _ = start(f"20261222-01320{k}_abcdef", packed({**E, "project.json": json.dumps({**pj, "signs": v}).encode()}))
    j = ojson(CH21 + "job.json")
    check(r["ok"] and status(CH21)["state"] == "done" and "signs" not in j, f"a file that names signs still to come opens, without that note ({v}, {r.get('error_code')}, {sorted(j)})")
for what, v in (("a page the project does not have", {"099": [1]}), ("a page without its lines", {P[1]: 1})):
    refuse(f"signs to come: {what}", "bad_project_file", packed({**E, "project.json": json.dumps({**pj, "signs": v}).encode()}))

# ---------------------------------------------------------------- a long webtoon strip
R = pc.create("strip", [], [(f"{k}.png", page_png(720, 3000, str(k))) for k in range(3)], {"src": "ko", "dst": "en", "strip": True})
if not until(R):
    raise SystemExit("setup: the strip was not made")
r, CH7, _ = start("20261222-010700_abcdef", entries(save(R)))
st = status(CH7)
bad = {p: d for p in pc.pages(R) for d in [differ(local(R, p), stored(CH7, p))] if d}
check(r["ok"] and st["state"] == "done" and st["n_pages"] == len(pc.pages(R)) and not bad and ojson(CH7 + "job.json")["reader"]["strip"] is True,
      f"a long strip opens as one: {st['n_pages']} pages, byte for byte ({r.get('error_code')}, {st['state']}, {bad})")

# ---------------------------------------------------------------- the largest project
own = {k.split("/", 2)[2]: v for k, v in E.items() if k.startswith(f"pages/{P[3]}/")}
q200 = [f"{k:03d}" for k in range(1, 201)]
E6 = {"manifest.json": E["manifest.json"], "project.json": json.dumps({**json.loads(E["project.json"]), "hidden": [], "added_used": {}}).encode()}
for p in q200:
    E6.update({f"pages/{p}/{k}": v for k, v in own.items()})
t6 = time.time()
r, CH6, _ = start("20261222-010600_abcdef", packed(E6, {"pages": q200}))
st = status(CH6)
check(r["ok"] and st["state"] == "done" and st["n_pages"] == 200 and zero(st["bx"]) and len(ojson(CH6 + "detail.enc")["pages"]) == 200,
      f"200 pages, the most a project may have, open in one task ({time.time() - t6:.0f} s; {r.get('error_code')}, {st['state']}, {st['n_pages']})")

seen_keys, bad = status_seen.problems()
check(not bad, f"verify_stored: every status.json written here is clear by the contract ({len(status_seen.SEEN)} writes; {bad[:2]})")
pc.shutdown()
fake.stop()
check.done()
