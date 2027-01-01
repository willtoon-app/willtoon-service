# SPDX-License-Identifier: AGPL-3.0-only
"""The box rule in deploy/pipeline.py + deploy/r2sync.py (CONTRACT §5.2 "The box rule"), with a folder-backed store and
the stand-ins (tests/fake_worker, tests/fake_llm): a project priced by its text boxes (the task's `bx: 1`) is read and
cleared, then rests "awaiting" with note code "quote" and nothing of it is translated; the clear status.json carries
`bx` (project totals only); a confirm whose sealed numbers, clear numbers and this job's own count are not the same is
refused (quote_changed) with nothing changed; a confirmed run translates and letters, and counts what it lettered, never
above what was confirmed; an edit / a redo before the confirm, or one that would add a text box, is refused
(quote_needed); a hidden page is in no quote, a page shown later waits for its own; a task delivered twice runs once; a
run that fails on our side marks the pages it left unfinished (`rf`) and a later run clears the mark; a project that is
not a box project has no `bx`. Also the pure parts: the task's fields, the status check, one page's counts.
Made-up pages; no model, no GPU, no network.
Usage: <python> tests/test_deploy_box.py"""
from io import BytesIO
import json
import os
import sys
import threading
import time

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..")))
from PIL import Image, ImageDraw  # noqa: E402
from tests.fake_llm import Check, FakeLLM, make_cfg, page_png, tmp_root  # noqa: E402
from transapp import headless, translate  # noqa: E402
from deploy import crypt, pipeline, r2sync  # noqa: E402
from tests import status_seen  # noqa: E402

status_seen.install()   # (every status.json written is checked by verify_stored at the end)

check = Check()
root = tmp_root("deploy_box_")
fake = FakeLLM().start()
os.environ.pop("FAKE_WORKER_DELAY", None)
os.environ.pop("FAKE_WORKER_FAIL", None)
B = "bucket"
quiet = lambda *a: None   # noqa: E731
PEM, PUB = crypt.make_pipeline_keys()
CKS = {}
MEM = os.path.join(root, "mem")


class RecClient(r2sync.FolderClient):
    """The folder store, noting every write: ("put" | "del", key)."""

    def __init__(self, path):
        super().__init__(path)
        self.log, self.lock = [], threading.Lock()

    def put_object(self, Bucket, Key, Body, ContentType=None, **kw):
        r = super().put_object(Bucket, Key, Body, ContentType, **kw)
        with self.lock:
            self.log.append(("put", Key))
        return r

    def delete_object(self, Bucket, Key):
        with self.lock:
            self.log.append(("del", Key))
        return super().delete_object(Bucket, Key)

    def keys(self, prefix=""):
        return [o["Key"] for o in self.list_objects_v2(Bucket=B, Prefix=prefix, MaxKeys=100000)["Contents"]]

    def raw(self, key):
        return self.get_object(Bucket=B, Key=key)["Body"].read()

    def json(self, key):
        return json.loads(self.raw(key))


client = RecClient(os.path.join(root, "store"))
store = (client, B)
cfg = make_cfg(os.path.join(root, "container"), fake.url)


def ojson(key):
    parts = key.split("/", 3)
    return json.loads(crypt.decrypt_bytes(CKS[parts[2]], client.raw(key), parts[2], parts[3]))


def factory(cfg_t, user, on_event, log):
    return headless.Session(cfg_t, user=user, on_event=on_event, log=quiet)


def task(user, job, action, fields=None, **extra):
    """A task as the Worker sends it, with the envelope the page sealed."""
    ck = CKS.setdefault(job, os.urandom(32))
    env = crypt.seal_task(PUB, ck, user, job, action, fields or {}, None)
    return {"user": user, "job": job, "action": action, "envelope": env, "arrived": int(time.time()), **extra}


def run(tk):
    n0 = len(client.log)
    res = pipeline.work(tk, store, cfg, [PEM], session_factory=factory, throttle=0.2, log=quiet, mem_dir=MEM,
                        require_memory=False, build="abc123")
    return res, [k for op, k in client.log[n0:] if op == "put"]


def upload(user, job, n, picture=None):
    ck = CKS.setdefault(job, os.urandom(32))
    man = {"v": 1, "title": "made-up project", "files": []}
    for i in range(1, n + 1):
        obj, data = f"f{i:03d}", picture or page_png(label=str(i))
        client.put_object(Bucket=B, Key=f"in/{user}/{job}/{obj}", Body=crypt.encrypt_bytes(ck, data, job, obj))
        man["files"].append({"obj": obj, "name": f"made-up page {i}.png", "size": len(data)})
    client.put_object(Bucket=B, Key=f"in/{user}/{job}/manifest", Body=crypt.encrypt_json(ck, man, job, "manifest"))


def status(ch):
    return client.json(ch + "status.json")


def app(st, *names):
    """The app bucket of the status's box counts, in the order asked."""
    return tuple(st["bx"][k]["app"] for k in names)


def has(ch, *rels):
    keys = set(client.keys(ch))
    return all(ch + r in keys for r in rels)


def none(ch, prefix):
    return not [k for k in client.keys(ch) if k.startswith(ch + prefix)]


OPTS = {"src": "ja", "dst": "en"}
U, J = "u-1", "20261210-120000_abcdef"
CH = f"ch/{U}/{J}/"

# ---- the pure parts: the task's fields
tk = task(U, J, "continue", {}, bx=1, quote={"n": 4, "a": 1, "credits": 9})
t = pipeline.check_task(tk)
check(t.get("bx") == 1 and t.get("quote") == {"n": 4, "a": 1, "credits": 9}, "check_task takes bx: 1 and a confirm's quote")


def refused(fn, code="bad_task"):
    try:
        fn()
    except pipeline.TaskError as e:
        return e.code == code
    return False


check(refused(lambda: pipeline.check_task({**tk, "bx": 3})) and refused(lambda: pipeline.check_task({**tk, "bx": True})),
      "bx is 1, 2 (pricing v2) or left out")
check(refused(lambda: pipeline.check_task({k: v for k, v in tk.items() if k != "bx"})), "a quote without bx is refused")
check(refused(lambda: pipeline.check_task({**task(U, J, "start", {"title": ""}, options=OPTS), "bx": 1, "quote": tk["quote"]})),
      "a quote with a start is refused")
check(all(refused(lambda q=q: pipeline.check_task({**tk, "quote": q}))
          for q in ({"n": 4, "a": 1}, {"n": -1, "a": 0, "credits": 0}, {"n": 1.5, "a": 0, "credits": 0}, [4, 1, 9],
                    {"n": True, "a": 0, "credits": 0}, {"n": 4, "a": 1, "credits": 9, "x": 1})),
      "a quote is exactly n, a and credits, whole numbers from 0")
check(pipeline.check_fields("continue", {"quote_ok": {"n": 4, "a": 1}}) == {"quote_ok": {"n": 4, "a": 1}},
      "check_fields takes a continue's sealed quote_ok")
check(refused(lambda: pipeline.check_fields("edit", {"page": "001", "units": [], "quote_ok": {"n": 1, "a": 0}}))
      and refused(lambda: pipeline.check_fields("continue", {"quote_ok": {"n": 1}}))
      and refused(lambda: pipeline.check_fields("continue", {"quote_ok": {"n": 1, "a": 0}, "finish": "app"})),
      "quote_ok: a continue's field, exactly n and a, alone")
check("quote_ok" in pipeline.PLAIN_FIELDS and refused(lambda: pipeline.check_task({**tk, "quote_ok": {"n": 4, "a": 1}}), "plain_fields"),
      "quote_ok never travels in the clear")

# ---- the pure parts: the status check
ZERO3, ZERO4 = {"app": 0, "agent": 0, "me": 0}, {"app": 0, "agent": 0, "me": 0, "choose": 0}
BX = {"v": 1, "rd": {**ZERO4, "app": 3}, "q": {**ZERO4, "app": 6}, "qa": dict(ZERO4), "ok": dict(ZERO3), "oka": dict(ZERO3),
      "n": dict(ZERO3), "a": dict(ZERO3), "rf": 0, "hy4": {"rd": 0, "n": 0, "a": 0, "rf": 0}}
ST = {"v": 1, "state": "awaiting", "progress": None, "n_pages": 3, "n_done": 0, "note_code": "quote", "error_code": "",
      "rev": 3, "updated": 1, "build": ""}


def bad_status(bx):
    try:
        r2sync.check_status({**ST, "bx": bx})
    except ValueError:
        return True
    return False


check(r2sync.check_status({**ST, "bx": BX})["bx"] == BX and r2sync.check_status(dict(ST)) == ST, "check_status takes a whole bx, or none")
check(all(bad_status(b) for b in (
    {**BX, "x": 1}, {k: v for k, v in BX.items() if k != "rf"}, {**BX, "v": 2}, {**BX, "rf": -1}, {**BX, "rf": True},
    {**BX, "n": {**ZERO3, "app": 1.5}}, {**BX, "n": dict(ZERO4)}, {**BX, "rd": dict(ZERO3)}, {**BX, "q": {**ZERO4, "app": "6"}},
    {**BX, "hy4": {"rd": 0, "n": 0, "a": 0}}, {**BX, "ok": {**ZERO3, "page": 1}}, {**BX, "q": {**ZERO4, "app": r2sync.BX_MAX + 1}},
    [], "6")), "check_status refuses every other bx (a key more or less, a number that is not a count, a text)")

# ---- the pure parts: one page's counts (files made up here)
pd = os.path.join(root, "onepage")
for d in ("layout", "trans", "clean", "out", "src"):
    os.makedirs(os.path.join(pd, d))
LAY = {"units": [
    {"id": 1, "bubble": 0, "kind": "text", "bbox": [0, 0, 9, 9], "src": "a", "low": False},
    {"id": 2, "bubble": None, "kind": "text", "bbox": [0, 0, 9, 9], "src": "b", "low": False},      # a sign
    {"id": 3, "bubble": None, "kind": "sfx", "bbox": [0, 0, 9, 9], "src": "c", "low": False},       # a sound effect
    {"id": 4, "bubble": None, "kind": "sfx", "bbox": [0, 0, 9, 9], "src": "d", "low": True},        # an unsure one
    {"id": 5, "bubble": None, "kind": "text", "bbox": [0, 0, 9, 9], "src": "", "low": False},       # no text
    {"id": 6, "bubble": None, "kind": "text", "bbox": [0, 0, 9, 9], "src": "f", "low": False, "hand": True}]}   # a person's box


def put(rel, v):
    with open(os.path.join(pd, rel), "w", encoding="utf-8") as f:
        json.dump(v, f)


def page_counts(opts, art=True, edits=None):
    c = pipeline._box_page(pd, {"options": opts}, "001", art, edits)
    return c["of"], c["signs"], c["lettered"], c["slet"], c["art"]


put("layout/001.json", LAY)
c0 = pipeline._box_page(pd, {"options": OPTS}, "001", True)
check(not c0["read"] and not c0["tr"] and not c0["drawn"], "a page without its cleared picture is not read")
with open(os.path.join(pd, "clean", "001.png"), "wb") as f:
    f.write(b"x")
check(pipeline._box_page(pd, {"options": OPTS}, "001", True)["read"], "layout + cleared picture = read")
check(page_counts(OPTS) == (3, 1, 0, 0, 0), f"before the translation, sound effects off: 3 boxes, 1 of them a sign ({page_counts(OPTS)})")
check(page_counts({**OPTS, "sfx": True}) == (5, 3, 0, 0, 0),
      f"sound effects on: the unsure one counts too before its translation (a quote is an upper bound) ({page_counts({**OPTS, 'sfx': True})})")
check(page_counts(OPTS, art=False) == (3, 0, 0, 0, 0), "art step off: no sign counts twice")
TR = {"units": {"1": {"src": "a", "tr": "A", "keep": False}, "2": {"src": "b", "tr": "B", "keep": False,
                                                                   "art": {"for": "B", "got": "look"}},
                "3": {"src": "c", "tr": "C", "keep": False, "art": {"for": "C", "got": "app"}},
                "4": {"src": "d", "tr": "", "keep": True}, "6": {"src": "f", "tr": "", "keep": False}}}
put("trans/001.json", TR)
check(page_counts({**OPTS, "sfx": True}) == (4, 2, 0, 0, 0), "after the translation each line's stored keep decides; nothing is lettered without the picture")
with open(os.path.join(pd, "out", "001.png"), "wb") as f:
    f.write(b"x")
check(page_counts({**OPTS, "sfx": True}) == (4, 2, 3, 2, 1),
      f"lettered = boxes with a translation; art = signs whose art lettering was kept ({page_counts({**OPTS, 'sfx': True})})")
check(page_counts({**OPTS, "sfx": True}, edits=[{"id": 4, "keep": False}, {"id": 1, "keep": True}, {"id": 5, "src": "e"}])[0] == 5,
      "an edit's keep choices and source texts are laid over the stored ones")
check(translate.keep_default(LAY["units"][3], {**OPTS, "sfx": True}) is True, "(the core keeps an unsure sound effect before its translation)")
NUM = {"id": 9, "bubble": None, "kind": "text", "src": "14", "bbox": [0, 0, 9, 9]}
check(not pipeline._text_box(NUM, {}, {}, {**OPTS, "sfx": True}, translate)
      and not pipeline._text_box(dict(NUM, kind="sfx", low=True), {}, {}, {**OPTS, "sfx": True}, translate)
      and pipeline._text_box(NUM, {"keep": False}, {}, OPTS, translate) and pipeline._text_box(dict(NUM, src="14!"), {}, {}, OPTS, translate),
      "a page or panel number is no text box of the quote, until the person switches it on")
check(not pipeline._text_box(dict(NUM, src="@some_one", kind="sfx", low=True), {}, {}, {**OPTS, "sfx": True}, translate),
      "nor is an address or an @name read as an unsure sound effect: it stays as drawn")
check(not any(pipeline._text_box(dict(NUM, src="GOOD LUCK", kind=k, low=k == "sfx"), {}, {}, {**OPTS, "src": "ja", "dst": "en", "sfx": True}, translate) for k in ("text", "sfx"))
      and pipeline._text_box(dict(NUM, src="GOOD LUCK"), {}, {}, {**OPTS, "src": "ja", "dst": "de"}, translate),
      "nor are words that are in the target language already; into another language they are one")

# ---- start: read and cleared, then the quote; nothing is translated
upload(U, J, 3)
t_start = task(U, J, "start", {"title": "made-up project"}, options=OPTS, bx=1)
res, log = run(t_start)
st = status(CH)
check(res["ok"] and res["state"] == "awaiting", f"start of a box project: rests awaiting ({res.get('state')}, {res.get('error_code')})")
check(st["state"] == "awaiting" and st["note_code"] == "quote" and st["n_pages"] == 3 and st["n_done"] == 0
      and set(st) == set(r2sync.STATUS_KEYS) | {"bx"}, f"status.json: awaiting, note code quote, bx ({st})")
check(app(st, "rd", "q", "qa", "ok", "oka", "n", "a") == (3, 6, 0, 0, 0, 0, 0) and st["bx"]["rf"] == 0,
      f"bx: 3 pages read, a quote of 6 boxes, nothing confirmed or lettered ({st['bx']})")
check(has(CH, "layout/001.json", "clean/003.png", "bill.json", "job.json") and none(CH, "trans/") and none(CH, "out/"),
      "the pages are read and cleared in the store; no page is translated or lettered")
check(client.raw(CH + "bill.json")[:4] == b"WTN1", "the per-page record is sealed")
job = ojson(CH + "job.json")
bill = ojson(CH + "bill.json")
check(job["state"] == "awaiting" and job.get("held") == 3, f"the sealed job.json: awaiting, 3 pages held ({job.get('state')}, {job.get('held')})")
check(sorted(bill["pages"]) == ["001", "002", "003"] and all(p["rd"] == 1 and p["ok"] == 0 and p["n"] == 0 for p in bill["pages"].values())
      and len(bill["ended"]) == 1, f"bill.json: each page read, none confirmed; the task's mark ({bill})")
i_bill, i_st = max(i for i, k in enumerate(log) if k == CH + "bill.json"), max(i for i, k in enumerate(log) if k == CH + "status.json")
check(i_bill < i_st and log[-2:] == [CH + "detail.enc", CH + "status.json"], "the record is in the store before the status that tells its totals")

# ---- the same start delivered again: nothing runs
res, log = run(t_start)
st2 = status(CH)
check(res["state"] == "awaiting" and st2["bx"] == st["bx"] and st2["note_code"] == "quote"
      and not [k for k in log if "/layout/" in k or "/clean/" in k or "/src/" in k], f"a start delivered twice runs once ({res}, {log})")

# ---- a plain continue while the quote waits (the Worker refuses it; here: the gate holds every page)
res, log = run(task(U, J, "continue", {}, bx=1))
st2 = status(CH)
check(res["state"] == "awaiting" and st2["note_code"] == "quote" and st2["bx"] == st["bx"] and none(CH, "trans/"),
      f"a continue without a confirm translates nothing ({res.get('state')}, {st2['bx']})")

# ---- confirms that are not the quote: refused, nothing changed
bill = ojson(CH + "bill.json")
res, log = run(task(U, J, "continue", {"quote_ok": {"n": 6, "a": 0}}, bx=1, quote={"n": 5, "a": 0, "credits": 5}))
st2 = status(CH)
check(not res["ok"] and res["error_code"] == "quote_changed" and st2["state"] == "awaiting" and st2["note_code"] == "quote"
      and st2["error_code"] == "quote_changed" and st2["bx"] == st["bx"] and none(CH, "trans/"),
      f"sealed and clear numbers differ: quote_changed, the state as it was ({res}, {st2})")
check(not [k for k in log if not k.endswith("/status.json")], f"... and only status.json was written ({log})")
res, log = run(task(U, J, "continue", {"quote_ok": {"n": 5, "a": 0}}, bx=1, quote={"n": 5, "a": 0, "credits": 5}))
st2 = status(CH)
check(res["error_code"] == "quote_changed" and st2["error_code"] == "quote_changed" and st2["bx"] == st["bx"]
      and ojson(CH + "bill.json") == bill and not [k for k in log if not k.endswith("/status.json")],
      f"numbers that are not this job's own count: quote_changed, the record as it was ({res})")
res, log = run(task(U, J, "continue", {}, bx=1, quote={"n": 6, "a": 0, "credits": 6}))
check(res["error_code"] == "bad_task" and status(CH)["bx"] == st["bx"] and status(CH)["state"] == "awaiting", "a clear quote without the sealed one: bad_task")
res, log = run(task(U, J, "continue", {"quote_ok": {"n": 6, "a": 0}}, bx=1))
check(res["error_code"] == "bad_task" and status(CH)["bx"] == st["bx"] and none(CH, "trans/"), "a sealed quote without the clear one: bad_task")

# ---- before the confirm: an edit or a re-translate of a page is refused; hiding a page is not
res, log = run(task(U, J, "edit", {"page": "001", "units": [{"id": 1, "tr": "by hand"}]}, bx=1))
st2 = status(CH)
check(res["error_code"] == "quote_needed" and st2["state"] == "awaiting" and st2["note_code"] == "quote"
      and st2["error_code"] == "quote_needed" and st2["bx"] == st["bx"] and none(CH, "trans/"),
      f"an edit of a page that waits for its quote: quote_needed ({res}, {st2})")
res, log = run(task(U, J, "redo", {"page": "001", "what": "translate"}, bx=1))
check(res["error_code"] == "quote_needed" and none(CH, "trans/") and status(CH)["state"] == "awaiting", f"a re-translate before the confirm: quote_needed ({res})")
res, log = run(task(U, J, "edit", {"page": "003", "page_action": "hide"}, bx=1))
st2 = status(CH)
check(res["ok"] and st2["state"] == "awaiting" and st2["note_code"] == "quote" and app(st2, "rd", "q", "ok") == (3, 4, 0)
      and none(CH, "trans/"), f"a hidden page is in no quote: 4 boxes now ({res}, {st2})")

# ---- the confirm: the confirmed pages are translated and lettered, and counted
t_ok = task(U, J, "continue", {"quote_ok": {"n": 4, "a": 0}}, bx=1, quote={"n": 4, "a": 0, "credits": 4})
os.environ["FAKE_WORKER_DELAY"] = "0.3"
res, log = run(t_ok)
os.environ.pop("FAKE_WORKER_DELAY", None)
st3 = status(CH)
check(res["ok"] and res["state"] == "done" and st3["state"] == "done" and st3["note_code"] == "" and st3["n_done"] == 3,
      f"the confirmed run ends done ({res}, {st3})")
check(app(st3, "rd", "q", "ok", "n") == (3, 4, 4, 4) and st3["bx"]["rf"] == 0, f"bx: 4 boxes confirmed, 4 lettered ({st3['bx']})")
check(has(CH, "out/001.png", "out/002.png", "trans/001.json", "trans/002.json") and not has(CH, "trans/003.json") and not has(CH, "out/003.png"),
      "pages 001 and 002 are lettered; the hidden page is not translated")
bill3 = ojson(CH + "bill.json")
check(bill3["pages"]["001"]["ok"] == 2 and bill3["pages"]["001"]["n"] == 2 and bill3["pages"]["003"]["ok"] == 0
      and bill3["conf"] and len(bill3["ended"]) >= 2, f"bill.json: per page what was confirmed and lettered ({bill3['pages']})")
outs = [i for i, k in enumerate(log) if k.startswith(CH + "out/") and k.endswith(".png")]
bills = [i for i, k in enumerate(log) if k == CH + "bill.json"]
check(outs and bills and bills[0] < outs[0] and bills[-1] > outs[-1], "the record: sent at the confirm, and after the last lettered page")

# ---- a hidden page shown again waits for its own quote; the earlier pages stay as they are
res, log = run(task(U, J, "edit", {"page": "003", "page_action": "show"}, bx=1))
st4 = status(CH)
check(res["ok"] and st4["state"] == "awaiting" and st4["note_code"] == "quote" and app(st4, "rd", "q", "ok", "n") == (3, 6, 4, 4)
      and not has(CH, "trans/003.json") and st4["n_done"] == 2, f"a page shown after the confirm waits for a quote of its own ({res}, {st4})")
check(ojson(CH + "job.json").get("held") == 1, "the sealed job.json: 1 page held")

# ---- the confirm delivered again: it ended before, nothing runs, nothing is confirmed twice
res, log = run(t_ok)
st5 = status(CH)
check(st5["state"] == "awaiting" and st5["note_code"] == "quote" and st5["bx"] == st4["bx"] and not has(CH, "trans/003.json"),
      f"a confirm delivered twice runs once ({res}, {st5})")
# an old quote's numbers for the new state
res, log = run(task(U, J, "continue", {"quote_ok": {"n": 4, "a": 0}}, bx=1, quote={"n": 4, "a": 0, "credits": 0}))
check(res["error_code"] == "quote_changed" and status(CH)["bx"] == st4["bx"] and not has(CH, "trans/003.json"), "the earlier quote's numbers are refused now")
res, log = run(task(U, J, "continue", {"quote_ok": {"n": 6, "a": 0}}, bx=1, quote={"n": 6, "a": 0, "credits": 2}))
st6 = status(CH)
check(res["ok"] and st6["state"] == "done" and app(st6, "rd", "q", "ok", "n") == (3, 6, 6, 6) and st6["n_done"] == 3
      and has(CH, "out/003.png", "trans/003.json"), f"the second confirm letters the page ({res}, {st6})")

# ---- after the lettering: edits inside what was confirmed are free and move no count; one more box is refused
def marked(tk, b):
    """Is the record b as it was, with the mark of the task tk (it runs once) behind the others?"""
    return ojson(CH + "bill.json") == {**b, "ended": b["ended"] + [pipeline._task_mark(tk["envelope"])]}


b_before = ojson(CH + "bill.json")
res, log = run(tk := task(U, J, "edit", {"page": "001", "units": [{"id": 1, "tr": "A line changed by hand"}]}, bx=1))
st7 = status(CH)
check(res["ok"] and st7["state"] == "done" and st7["bx"] == st6["bx"] and marked(tk, b_before)
      and ojson(CH + "trans/001.json")["units"]["1"]["tr"] == "A line changed by hand", f"an edit of a lettered page: free, no count moves ({res}, {st7})")
res, log = run(task(U, J, "edit", {"page": "001", "units": [{"id": 3, "keep": False}]}, bx=1))
st8 = status(CH)
check(res["error_code"] == "quote_needed" and st8["state"] == "done" and st8["error_code"] == "quote_needed" and st8["bx"] == st6["bx"]
      and ojson(CH + "trans/001.json")["units"]["3"].get("keep") is not False, f"a kept line set to be lettered = one more box: quote_needed ({res}, {st8})")
b_before = ojson(CH + "bill.json")
res, log = run(tk := task(U, J, "edit", {"page": "001", "addbox": {"box": [10, 10, 80, 80], "tr": "added"}}, bx=1))
b_after = ojson(CH + "bill.json")
fx_after = b_after["pages"]["001"].pop("fx", [])
check(res["ok"] and status(CH)["bx"] == st6["bx"] and CH + "bill.json" in log and len(fx_after) == 1
      and b_after == {**b_before, "ended": b_before["ended"] + [pipeline._task_mark(tk["envelope"])]},
      f"an added box beyond what was confirmed: free (one of BOX_FREE_ADD's places, now used: the record's fx), no count moves ({res})")
res, log = run(task(U, J, "edit", {"page": "001", "units": [{"id": 2, "keep": True}]}, bx=1))
st9 = status(CH)
check(res["ok"] and st9["state"] == "done" and app(st9, "q", "ok", "n") == (6, 6, 6), f"a line kept as drawn after the lettering: nothing comes back ({res}, {st9['bx']})")
res, log = run(task(U, J, "edit", {"page": "001", "units": [{"id": 2, "keep": False}]}, bx=1))
st9 = status(CH)
check(res["ok"] and st9["state"] == "done" and st9["bx"] == st6["bx"], f"... and lettering it again is inside what was confirmed ({res})")
b_before = ojson(CH + "bill.json")
res, log = run(tk := task(U, J, "redo", {"page": "002", "what": "translate"}, bx=1))
st9 = status(CH)
check(res["ok"] and st9["state"] == "done" and st9["bx"] == st6["bx"] and marked(tk, b_before), f"a re-translate of a lettered page: free, no count moves ({res})")

# ---- a run that fails on our side: the pages it left unfinished are marked, a later run clears the mark
J2 = "20261210-130000_abcdef"
CH2 = f"ch/{U}/{J2}/"
upload(U, J2, 3)
os.environ["FAKE_WORKER_FAIL"] = "inpaint"
res, log = run(task(U, J2, "start", {"title": ""}, options=OPTS, bx=1))
os.environ.pop("FAKE_WORKER_FAIL", None)
sa = status(CH2)
check(res["state"] == "failed" and sa["state"] == "failed" and "bx" in sa and sa["bx"]["rd"]["app"] == sa["bx"]["rf"]
      and app(sa, "ok", "n") == (0, 0), f"the reading fails on our side: every page it read is marked ({res}, {sa.get('bx')})")
res, log = run(task(U, J2, "continue", {}, bx=1))
sb = status(CH2)
check(res["state"] == "awaiting" and sb["note_code"] == "quote" and app(sb, "rd", "q") == (3, 6) and sb["bx"]["rf"] == 0,
      f"a continue reads on; the run ends by itself: no page stays marked ({res}, {sb.get('bx')})")
os.environ["FAKE_WORKER_FAIL"] = "typeset"
res, log = run(task(U, J2, "continue", {"quote_ok": {"n": 6, "a": 0}}, bx=1, quote={"n": 6, "a": 0, "credits": 6}))
os.environ.pop("FAKE_WORKER_FAIL", None)
sc = status(CH2)
check(res["state"] == "failed" and sc["state"] == "failed" and app(sc, "rd", "ok", "n") == (3, 6, 0) and sc["bx"]["rf"] == 3,
      f"the lettering fails on our side: the 3 confirmed pages are marked, nothing is billed ({res}, {sc.get('bx')})")
res, log = run(task(U, J2, "continue", {}, bx=1))
sd = status(CH2)
check(res["ok"] and sd["state"] == "done" and app(sd, "rd", "q", "ok", "n") == (3, 6, 6, 6) and sd["bx"]["rf"] == 0,
      f"a plain continue letters what was confirmed; the marks are gone ({res}, {sd.get('bx')})")

# ---- pages without any text whose lettering fails on our side: marked like any other and not counted as finished (n_done),
# so the Worker holds their reading at the ▶ Continue (box_flow.test.mjs): charged once they are finished, never before
J6 = "20261210-125000_abcdef"
CH6 = f"ch/{U}/{J6}/"
out_of = lambda ch: sorted(k.rsplit("/", 1)[-1] for k in client.keys(ch + "out/") if k.endswith(".png"))
upload(U, J6, 2)
os.environ.update(FAKE_WORKER_NONE="001,002", FAKE_WORKER_FAIL="typeset")
res, log = run(task(U, J6, "start", {"title": ""}, options=OPTS, bx=1))
os.environ.pop("FAKE_WORKER_FAIL")
sh = status(CH6)
check(res["state"] == "failed" and app(sh, "rd", "q") == (2, 0) and sh["bx"]["rf"] == 2 and sh["n_done"] == 0 and out_of(CH6) == [],
      f"two pages without text, the lettering fails: both marked, none finished ({res}, {sh})")
res, log = run(task(U, J6, "continue", {}, bx=1))
sh = status(CH6)
check(res["ok"] and sh["state"] == "done" and sh["n_done"] == 2 and sh["bx"]["rf"] == 0 and app(sh, "rd", "n") == (2, 0)
      and out_of(CH6) == ["001.png", "002.png"], f"... a ▶ Continue finishes both, the marks gone ({res}, {sh})")
# ... one beside a page with text is finished before the project rests at its price, so nothing later can fail it
J7 = "20261210-125100_abcdef"
CH7 = f"ch/{U}/{J7}/"
upload(U, J7, 2)
os.environ["FAKE_WORKER_NONE"] = "002"
res, log = run(task(U, J7, "start", {"title": ""}, options=OPTS, bx=1))
sh = status(CH7)
check(res["state"] == "awaiting" and sh["note_code"] == "quote" and sh["n_done"] == 1 and out_of(CH7) == ["002.png"],
      f"a page without text beside one with text: finished at the price ({res}, {sh})")
os.environ["FAKE_WORKER_FAIL"] = "typeset"
res, log = run(task(U, J7, "continue", {"quote_ok": {"n": 2, "a": 0}}, bx=1, quote={"n": 2, "a": 0, "credits": 2}))
os.environ.pop("FAKE_WORKER_FAIL")
os.environ.pop("FAKE_WORKER_NONE")
sh = status(CH7)
check(res["state"] == "failed" and sh["bx"]["rf"] == 1 and sh["n_done"] == 1, f"... the lettering fails: only the page with text is marked ({res}, {sh})")

# ---- a lettered picture that does not open whole, or not at its page's size (refund policy: a failed page): the
# letterer's own check refuses it (the stand-in writes through it: FAKE_WORKER_BROKEN), so the page has no picture and
# the run failed on our side: the page is marked (its reading comes back), none of its boxes is billed; ▶ Continue letters
# it and bills its boxes once
for kind, jb in (("cut", "20261210-131000_abcdef"), ("size", "20261210-132000_abcdef"), ("zero", "20261210-133000_abcdef")):
    chb = f"ch/{U}/{jb}/"
    upload(U, jb, 3)
    res, log = run(task(U, jb, "start", {"title": ""}, options=OPTS, bx=1))
    os.environ["FAKE_WORKER_BROKEN"] = f"typeset:002:{kind}"
    try:
        res, log = run(task(U, jb, "continue", {"quote_ok": {"n": 6, "a": 0}}, bx=1, quote={"n": 6, "a": 0, "credits": 6}))
    finally:
        os.environ.pop("FAKE_WORKER_BROKEN", None)
    sf = status(chb)
    pics = sorted(k.rsplit("/", 1)[-1] for k in client.keys(chb + "out/") if k.endswith(".png"))
    rec = ojson(chb + "bill.json")["pages"]
    check(res["state"] == "failed" and res.get("error_code") == "failed" and sf["state"] == "failed"
          and "002.png" not in pics and rec["002"]["f"] == 1 and rec["002"]["n"] == 0
          and sf["bx"]["rf"] == 3 - len(pics) and app(sf, "n") == (2 * len(pics),)
          and all(rec[p[:3]]["n"] == 2 and rec[p[:3]]["f"] == 0 for p in pics),
          f"a lettered picture that comes out {kind}: no picture, the page marked failed on our side, its boxes not "
          f"billed; the pages lettered are billed ({res.get('error_code')}, {pics}, {sf.get('bx')})")
    res, log = run(task(U, jb, "continue", {}, bx=1))
    sg = status(chb)
    pics = sorted(k.rsplit("/", 1)[-1] for k in client.keys(chb + "out/") if k.endswith(".png"))
    check(res["ok"] and sg["state"] == "done" and pics == ["001.png", "002.png", "003.png"] and sg["bx"]["rf"] == 0
          and app(sg, "rd", "q", "ok", "n") == (3, 6, 6, 6),
          f"…a plain continue letters it; every box billed once (n 6 of 6), the mark gone ({kind}: {sg.get('bx')})")

# ---- a failure that is the person's (too many pages): no page is marked
J3 = "20261210-140000_abcdef"
CH3 = f"ch/{U}/{J3}/"
upload(U, J3, 3)
res, log = run(task(U, J3, "start", {"title": ""}, options=OPTS, bx=1, max_pages=2))
se = status(CH3)
check(res["error_code"] == "too_many_pages" and se["state"] == "failed" and se.get("bx", {}).get("rf", 0) == 0,
      f"too many pages: failed, no page marked ({res}, {se.get('bx')})")
# ... and a strip that is cut into more pages than that: the same word, as for a .zip or a PDF (nothing read, nothing billed)
tall = Image.new("RGB", (720, 7200), "white")
for k in range(8):
    ImageDraw.Draw(tall).rectangle([40, 900 * k + 60, 680, 900 * k + 680], outline="black", width=4, fill=(200 - 9 * k, 210, 180 + 7 * k))
buf = BytesIO()
tall.save(buf, "PNG")
for i, (most, want) in enumerate(((2, "too_many_pages"), (20, ""))):
    js = f"2026121{i}-141000_abcdef"
    chs = f"ch/{U}/{js}/"
    upload(U, js, 1, buf.getvalue())
    res, log = run(task(U, js, "start", {"title": ""}, options={**OPTS, "strip": True}, bx=1, max_pages=most))
    se = status(chs)
    check(res["error_code"] == se["error_code"] == want and se["state"] == ("failed" if want else "awaiting")
          and (not want or (app(se, "rd", "n") == (0, 0) and se["bx"]["rf"] == 0 and none(chs, "out/"))),
          f"a strip of more than {most} pages: {want or 'read, it rests at its quote'} ({res}, {se.get('bx')})")
check([pipeline.error_code_of(s) for s in ("the strip gives more than 500 pages; split the project", "501 pages is more than 500; split the project")]
      == ["too_many_pages"] * 2, "both of the core's sentences say too_many_pages")

# ---- a project that is not priced by its boxes: no bx, no record, no hold
J4 = "20261210-150000_abcdef"
CH4 = f"ch/{U}/{J4}/"
upload(U, J4, 2)
res, log = run(task(U, J4, "start", {"title": ""}, options=OPTS))
sf = status(CH4)
check(res["ok"] and sf["state"] == "done" and "bx" not in sf and not has(CH4, "bill.json") and "held" not in ojson(CH4 + "job.json"),
      f"a project without bx is as before: done, no bx, no record ({res}, {sorted(sf)})")

# ---- a status.json left behind (the task after it was cut off before its own status write): a confirm of its quote is
# refused, and the refusal tells the project as it is now, so the next confirm can be met
J5 = "20261210-160000_abcdef"
CH5 = f"ch/{U}/{J5}/"
upload(U, J5, 3)
res, log = run(task(U, J5, "start", {"title": ""}, options=OPTS, bx=1))
behind = client.raw(CH5 + "status.json")
res, log = run(task(U, J5, "edit", {"page": "003", "page_action": "hide"}, bx=1))
check(res["ok"] and app(status(CH5), "q") == (4,), "(the page is hidden: the quote is 4 boxes)")
client.put_object(Bucket=B, Key=CH5 + "status.json", Body=behind, ContentType="application/json")
check(app(status(CH5), "q") == (6,), "(the status is the one before the hide again)")
res, log = run(task(U, J5, "continue", {"quote_ok": {"n": 6, "a": 0}}, bx=1, quote={"n": 6, "a": 0, "credits": 6}))
sg = status(CH5)
check(res["error_code"] == "quote_changed" and sg["state"] == "awaiting" and sg["note_code"] == "quote"
      and sg["error_code"] == "quote_changed" and app(sg, "q", "ok", "n") == (4, 0, 0) and none(CH5, "trans/")
      and not [k for k in log if not k.endswith("/status.json")],
      f"a confirm of a quote the project no longer has: refused, and status.json tells the quote as it is now ({res}, {sg})")
res, log = run(task(U, J5, "continue", {"quote_ok": {"n": 4, "a": 0}}, bx=1, quote={"n": 4, "a": 0, "credits": 4}))
sh = status(CH5)
check(res["ok"] and sh["state"] == "done" and app(sh, "q", "ok", "n") == (4, 4, 4), f"... and a confirm of that quote is taken ({res}, {sh.get('bx')})")

# ---- a second delivery of a task that ended moves no count, whatever was lettered since
res, log = run(t_ok)
si = status(CH)
check(si["bx"] == st9["bx"] and CH + "bill.json" not in log and not [k for k in log if "/trans/" in k or "/out/" in k],
      f"the first confirm delivered once more, after the edits: nothing runs, the record is not written ({res}, {log})")

seen_keys, bad = status_seen.problems()
check(not bad and {"bx"} <= seen_keys,
      f"verify_stored: every status.json written here, box projects included, is clear by the contract "
      f"({len(status_seen.SEEN)} writes, keys {sorted(seen_keys)}; {bad[:2]})")
fake.stop()
check.done()
