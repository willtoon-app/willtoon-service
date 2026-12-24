# SPDX-License-Identifier: AGPL-3.0-only
"""The box rule end to end on the GPU side with the art step on ([features] art_plan) and with Hy4 (CONTRACT §5.2 "The
box rule"), with a folder-backed store, the stand-in worker (each page: a balloon line, a sign outside every balloon,
a kept sound effect) and a stand-in model that answers the art planner (tests/test_art_plan.py's scripted answers):
- art on, this app's model: the quote counts the sign as a text box and as art (q 2 / qa 1 a page); the confirmed run
  plans the sign's lettering and keeps it, and bills it as art (a), never above the confirm; delivered again it counts
  nothing; the planner's answers never kept: the boxes are billed, the art is not;
- Hy4: the pages read while the project translates with Hy4 count in bx.hy4.rd; the confirmed run's boxes and art are
  Hy4's (bx.hy4.n / a), the planner's requests go to Hy4; Hy4 down on the confirmed run: failed (hy4_down, ours), the
  unfinished pages marked (rf, bx.hy4.rf); a plain continue once Hy4 answers again letters them and clears the mark;
  a switch to this app's model letters them as its own (bx.hy4.n stays 0), the Hy4 reading count stays.
Made-up pages and texts; no model, no GPU, no network. Usage: <python with numpy / Pillow / OpenCV> tests/test_deploy_box_art.py"""
import copy
import json
import os
import re
import sys
import threading
import time

REPO = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
sys.path.insert(0, REPO)
from tests.fake_llm import Check, FakeLLM, make_cfg, page_png, tmp_root  # noqa: E402
from transapp import headless  # noqa: E402
from deploy import crypt, fireworks, pipeline, r2sync  # noqa: E402

ART_MARK = "You are the letterer of a translated comic page"
check = Check()
root = tmp_root("deploy_box_art_")
for k in ("FAKE_WORKER_DELAY", "FAKE_WORKER_FAIL", "FAKE_WORKER_HOLD"):
    os.environ.pop(k, None)
B = "bucket"
quiet = lambda *a: None   # noqa: E731
PEM, PUB = crypt.make_pipeline_keys()
CKS = {}
MEM = os.path.join(root, "mem")
KEY = "fw_TESTKEY_" + "k3" * 12   # made up


def texts_of(msg):
    c = msg.get("content")
    if isinstance(c, str):
        return [c]
    return [p.get("text", "") for p in c or [] if p.get("type") == "text"]


def is_art(messages):
    return any(ART_MARK in t for m in messages for t in texts_of(m))


def scripted(messages, mode):
    """A planner answer made from its PIECE data (as tests/test_art_plan.py): "good" (one line across the box at the
    size the width guide gives: kept) or "junk" (no plan: never kept)."""
    if mode == "junk":
        return "It should be bold, I think."
    text = "\n".join(t for m in messages if m.get("role") == "user" for t in texts_of(m))
    piece = json.loads(re.findall(r"^PIECE (\{.*\})$", text, re.M)[-1])
    x1, y1, x2, y2 = piece["box"]
    guide = re.search(r"on 1 line \(.*?\): about ([\d.]+) x letter height wide", text)
    per = float(guide.group(1)) if guide else 0.6 * len(piece["translation"])
    h = round(min(0.8 * (x2 - x1) / per, 0.6 * (y2 - y1)), 1)
    return json.dumps({"plan": "one line across the box", "face": "sans_bold", "weight": 3, "italic": False,
                       "case": "as_is", "fill": "#000000", "outline": None, "shadow": None, "writing": "horizontal",
                       "lines": [piece["translation"]], "letter_height_px": h, "center": [(x1 + x2) / 2, (y1 + y2) / 2],
                       "angle_deg": 0, "align": "center", "tracking": 0, "bend": 0, "quad": None})


class ArtLLM(FakeLLM):
    """The stand-in model; planner requests get the scripted answer `mode`."""

    def __init__(self):
        super().__init__()
        self.mode, self.art = "good", []

    def reply_for(self, body):
        msgs = body.get("messages", [])
        if is_art(msgs):
            with self.lock:
                self.art.append(1)
            return scripted(msgs, self.mode)
        return super().reply_for(body)


class FakeFW:
    """api.fireworks.ai behind fireworks.Client's transport: "ok" (page lines "HY<id> …", planner answers as the
    stand-in's) or "down" (503)."""

    def __init__(self):
        self.mode, self.pages, self.art = "ok", 0, 0
        self.lock = threading.Lock()

    def __call__(self, url, data, headers, timeout):
        body = json.loads(data)
        with self.lock:
            mode = self.mode
        if mode == "down":
            return 503, b'{"error": "service unavailable"}', {}
        msgs = body["messages"]
        if is_art(msgs):
            with self.lock:
                self.art += 1
            out = scripted(msgs, fake.mode)
        else:
            with self.lock:
                self.pages += 1
            d = json.loads(fake.reply_for({"messages": msgs}))
            out = json.dumps({"lines": [{"id": x["id"], "text": f"HY{x['id']} made-up line {x['id']}"}
                                        for x in d.get("lines", [])], "names": d.get("names", [])})
        reply = {"choices": [{"message": {"content": out}, "finish_reason": "stop"}],
                 "usage": {"prompt_tokens": 50, "completion_tokens": 10}}
        return 200, json.dumps(reply).encode(), {}


fake = ArtLLM().start()
fw = FakeFW()
client = r2sync.FolderClient(os.path.join(root, "store"))
cfg = make_cfg(os.path.join(root, "container"), fake.url, features={"art_plan": True})
cfg["paths"]["fonts"] = os.path.join(REPO, "fonts")   # the app's shipped fonts (the planner's renderer draws with them)
cfg["features"]["translators"] = ["gemma", "hy4"]     # the hosted container's TRANSAPP_FEATURES_TRANSLATORS
U = "u-1"


def factory(cfg_t, user, on_event, log):
    return headless.Session(cfg_t, user=user, on_event=on_event, log=quiet)


def task(job, action, fields=None, **extra):
    ck = CKS.setdefault(job, os.urandom(32))
    env = crypt.seal_task(PUB, ck, U, job, action, fields or {}, None)
    return {"user": U, "job": job, "action": action, "envelope": env, "arrived": int(time.time()), "bx": 1, **extra}


def run(tk):
    hy4 = lambda: fireworks.Client(lambda: KEY, transport=fw, sleep=lambda s: None)   # noqa: E731
    return pipeline.work(tk, (client, B), cfg, [PEM], session_factory=factory, throttle=0.05, log=quiet, mem_dir=MEM,
                         require_memory=False, build="abc123", hy4=hy4)


def start(job, n=2, options=None):
    ck = CKS.setdefault(job, os.urandom(32))
    man = {"v": 1, "title": "made-up project", "files": []}
    for i in range(1, n + 1):
        obj, data = f"f{i:03d}", page_png(label=str(i))
        client.put_object(Bucket=B, Key=f"in/{U}/{job}/{obj}", Body=crypt.encrypt_bytes(ck, data, job, obj))
        man["files"].append({"obj": obj, "name": f"made-up page {i}.png", "size": len(data)})
    client.put_object(Bucket=B, Key=f"in/{U}/{job}/manifest", Body=crypt.encrypt_json(ck, man, job, "manifest"))
    return run(task(job, "start", {"title": "made-up project"}, options={"src": "ja", "dst": "en", **(options or {})}))


def confirm(job, n, a, **extra):
    return task(job, "continue", {"quote_ok": {"n": n, "a": a}}, quote={"n": n, "a": a, "credits": n + a}, **extra)


def raw(job, rel):
    return client.get_object(Bucket=B, Key=f"ch/{U}/{job}/{rel}")["Body"].read()


def status(job):
    return json.loads(raw(job, "status.json"))


def sealed(job, rel):
    return json.loads(crypt.decrypt_bytes(CKS[job], raw(job, rel), job, rel))


def app(st, *names):
    return tuple(st["bx"][k]["app"] for k in names)


def art_kept(job, pages=("001", "002")):
    """How many signs (unit 2) have their art lettering kept, as trans/<page>.json records it."""
    n = 0
    for p in pages:
        u = sealed(job, f"trans/{p}.json")["units"].get("2") or {}
        a = u.get("art") or {}
        n += a.get("got") == "look" and a.get("for") == u.get("tr")
    return n


def has_out(job, pages=("001", "002")):
    keys = {o["Key"] for o in client.list_objects_v2(Bucket=B, Prefix=f"ch/{U}/{job}/out/", MaxKeys=1000)["Contents"]}
    return all(f"ch/{U}/{job}/out/{p}.png" in keys for p in pages)


# ---- art on, this app's model: the sign is a text box and art
J1 = "20261210-140001_artone"
res = start(J1)
st = status(J1)
check(res["ok"] and res["state"] == "awaiting" and st["note_code"] == "quote"
      and app(st, "rd", "q", "qa", "n", "a") == (2, 4, 2, 0, 0) and st["bx"]["hy4"]["rd"] == 0,
      f"art on: the start reads 2 pages, quote 4 boxes of which 2 signs as art, nothing billed ({res['state']}, {st.get('bx')})")
n_art = len(fake.art)
tk1 = confirm(J1, 4, 2)
res = run(tk1)
st = status(J1)
check(res["ok"] and res["state"] == "done" and has_out(J1) and len(fake.art) > n_art and art_kept(J1) == 2,
      f"art on: the confirmed run letters both pages and keeps the planner's lettering of both signs "
      f"({res['state']}, {len(fake.art) - n_art} planner request(s), kept {art_kept(J1)})")
check(app(st, "ok", "oka", "n", "a") == (4, 2, 4, 2) and st["bx"]["rf"] == 0 and st["bx"]["hy4"] == dict.fromkeys(r2sync.BX_HY4_KEYS, 0),
      f"art on: billed 4 boxes, 2 of them art, as confirmed; nothing for Hy4 ({st['bx']})")
bill = raw(J1, "bill.json")
n_art = len(fake.art)
res = run(tk1)
check(res["ok"] and status(J1)["bx"] == st["bx"] and raw(J1, "bill.json") == bill and len(fake.art) == n_art,
      f"art on: the same confirm delivered again: no planner request, nothing counted ({res}, {len(fake.art) - n_art})")
res = run(task(J1, "continue"))
check(res["ok"] and res["state"] == "done" and status(J1)["bx"] == st["bx"] and len(fake.art) == n_art,
      f"art on: a plain continue of the finished project: no planner request, nothing more billed ({res['state']}, "
      f"{status(J1)['bx']}, {len(fake.art) - n_art})")

# ---- art on, the planner's answers never kept: the boxes are billed, the art is not
J2 = "20261210-140002_artjunk"
start(J2)
fake.mode = "junk"
try:
    res = run(confirm(J2, 4, 2))
finally:
    fake.mode = "good"
st = status(J2)
check(res["ok"] and res["state"] == "done" and has_out(J2) and art_kept(J2) == 0
      and app(st, "ok", "oka", "n", "a") == (4, 2, 4, 0),
      f"art never kept: both pages lettered, 4 boxes billed, no art ({res['state']}, {st['bx']})")

# ---- Hy4: its reading, boxes and art
J3 = "20261210-140003_hy4art"
res = start(J3, options={"translator": "hy4"})
st = status(J3)
check(res["ok"] and res["state"] == "awaiting" and app(st, "rd", "q", "qa") == (2, 4, 2)
      and st["bx"]["hy4"] == {"rd": 2, "n": 0, "a": 0, "rf": 0},
      f"Hy4: the 2 pages read while it translates with Hy4 count in hy4.rd ({st['bx']})")
n_art, f_art, f_pages = len(fake.art), fw.art, fw.pages
res = run(confirm(J3, 4, 2))
st = status(J3)
check(res["ok"] and res["state"] == "done" and has_out(J3) and fw.pages > f_pages and fw.art > f_art
      and len(fake.art) == n_art and art_kept(J3) == 2,
      f"Hy4: the confirmed run's lines and planner requests go to Hy4, none to this app's model "
      f"({res['state']}, {fw.pages - f_pages} page / {fw.art - f_art} planner request(s), kept {art_kept(J3)})")
check(app(st, "n", "a") == (4, 2) and st["bx"]["hy4"] == {"rd": 2, "n": 4, "a": 2, "rf": 0} and st.get("tr_hy4") == 2,
      f"Hy4: its 4 boxes and 2 art are Hy4's (hy4.n / a), tr_hy4 2 ({st['bx']}, {st.get('tr_hy4')})")

# ---- Hy4 down on the confirmed run: ours, the pages marked; a plain continue once it is back clears the mark
J4 = "20261210-140004_hy4down"
start(J4, options={"translator": "hy4"})
fw.mode = "down"
try:
    res = run(confirm(J4, 4, 2))
finally:
    fw.mode = "ok"
st = status(J4)
check(res["state"] == "failed" and res["error_code"] == pipeline.HY4_DOWN and app(st, "ok", "n") == (4, 0)
      and st["bx"]["rf"] == 2 and st["bx"]["hy4"] == {"rd": 2, "n": 0, "a": 0, "rf": 2},
      f"Hy4 down: failed (hy4_down), nothing billed, both pages marked (rf 2, hy4.rf 2) ({res.get('error_code')}, {st['bx']})")
res = run(task(J4, "continue"))
st = status(J4)
check(res["ok"] and res["state"] == "done" and has_out(J4) and app(st, "n", "a") == (4, 2) and st["bx"]["rf"] == 0
      and st["bx"]["hy4"] == {"rd": 2, "n": 4, "a": 2, "rf": 0},
      f"Hy4 back: the plain continue letters both pages within the confirm and clears the mark ({res['state']}, {st['bx']})")

# ---- Hy4 down, then the switch to this app's model: its boxes are this app's
J5 = "20261210-140005_hy4switch"
start(J5, options={"translator": "hy4"})
fw.mode = "down"
try:
    run(confirm(J5, 4, 2))
finally:
    fw.mode = "ok"
f_pages = fw.pages
res = run(task(J5, "continue", {"translator": "gemma"}, translator="gemma"))
st = status(J5)
check(res["ok"] and res["state"] == "done" and has_out(J5) and fw.pages == f_pages and app(st, "n", "a") == (4, 2)
      and st["bx"]["rf"] == 0 and st["bx"]["hy4"] == {"rd": 2, "n": 0, "a": 0, "rf": 0}
      and sealed(J5, "job.json")["options"].get("translator") is None,
      f"the switch: this app's model letters both pages, billed as its own (hy4.n 0), the Hy4 reading count stays "
      f"({res['state']}, {st['bx']})")

# ---- the switch after Hy4 lettered: a box billed later on a Hy4 page is this app's, the Hy4 boxes keep their rate
# (record hn / ha = counts; the Worker prices bx.hy4 at pct.hy4 and every new box at the project's translator now)
res = run(task(J3, "continue", {"translator": "gemma"}, translator="gemma"))
st0 = status(J3)
check(res["ok"] and st0["bx"]["hy4"] == {"rd": 2, "n": 4, "a": 2, "rf": 0} and app(st0, "n", "a") == (4, 2),
      f"(J3 switched to this app's model when done: nothing billed, {st0['bx']})")
for k in range(1, 4):   # the free added boxes
    run(task(J3, "edit", {"page": "001", "addbox": {"box": [10 + 5 * k, 10, 80, 80], "tr": f"added {k}"}}))
res = run(task(J3, "edit", {"page": "001", "addbox": {"box": [40, 10, 80, 80], "tr": "added 4"}, "extra_ok": {"n": 1}},
               extra={"n": 1, "credits": 1}))
st = status(J3)
r = sealed(J3, "bill.json")["pages"]["001"]
check(res["ok"] and app(st, "n", "a") == (5, 2) and st["bx"]["hy4"] == {"rd": 2, "n": 4, "a": 2, "rf": 0}
      and (r["n"], r["hn"], r["a"], r["ha"]) == (3, 2, 1, 1),
      f"a paid box on a page Hy4 lettered, after the switch: this app's (hy4.n stays 4, n 5) ({res.get('error_code')}, {st['bx']}, {r})")

fake.stop()
check.done()
