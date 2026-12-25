# SPDX-License-Identifier: AGPL-3.0-only
"""An edit that leaves a page's lettered picture as it was is not charged (deploy/pipeline.py _Bill.fix_gate / _fix_count,
_Run.came_same; CONTRACT §5.2 "Counted"): the page is no part of the fix, and with every page the same there is no fix at
all, so the whole hold comes back. The picture is compared with the one the task found when it opened the project. Such a
page was lettered on the service's own cost: it is counted there (bx.own) out of the pages the Worker gave the task
(`own`, until `own_by`), and with none of them it is charged exactly the price the person agreed to, never more. A redo and
a line translated again count as ever. An edit over several pages whose container is cut off after any change of the store:
the same task again counts each page once, on one side only. ↶ / ↷ stay free. Made-up pages (the stand-in letterer draws the words only, never their size); no model, no GPU, no network.
Usage: <python> tests/test_deploy_same_picture.py"""
import json
import os
import sys
import threading
import time
import types

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..")))
from tests.fake_llm import Check, FakeLLM, make_cfg, page_png, tmp_root  # noqa: E402
from transapp import headless, line_looks  # noqa: E402
from deploy import crypt, pipeline, r2sync  # noqa: E402
from tests import status_seen  # noqa: E402

status_seen.install()   # (every status.json written is checked by verify_stored at the end)

check = Check()
root = tmp_root("deploy_same_picture_")
fake = FakeLLM().start()
for k in ("FAKE_WORKER_DELAY", "FAKE_WORKER_FAIL"):
    os.environ.pop(k, None)
B = "bucket"
quiet = lambda *a: None   # noqa: E731
PEM, PUB = crypt.make_pipeline_keys()
CKS = {}
client = r2sync.FolderClient(os.path.join(root, "store"))
cfg = make_cfg(os.path.join(root, "container"), fake.url)
U = "u-1"


def raw(key):
    return client.get_object(Bucket=B, Key=key)["Body"].read()


def opened(key):
    parts = key.split("/", 3)
    return crypt.decrypt_bytes(CKS[parts[2]], raw(key), parts[2], parts[3])


def ojson(key):
    return json.loads(opened(key))


def factory(cfg_t, user, on_event, log):
    return headless.Session(cfg_t, user=user, on_event=on_event, log=quiet)


def task(job, action, fields=None, **extra):
    ck = CKS.setdefault(job, os.urandom(32))
    env = crypt.seal_task(PUB, ck, U, job, action, fields or {}, None)
    return {"user": U, "job": job, "action": action, "envelope": env, "arrived": int(time.time()), "bx": 2, **extra}


def fix(job, fields, p, b, action="edit", own=20, **extra):
    """An edit / a redo with its price, as the Worker sends it: `own` = the pages it may letter on the service's own cost."""
    more = {"own": own, **extra} if action == "edit" else extra
    return task(job, action, {**fields, "fix_ok": {"p": p, "b": b}}, fix={"p": p, "b": b, "credits": 40 + 3 * p + 2 * b}, **more)


def run(tk):
    log = []
    orig = client.put_object

    def put(**kw):
        log.append(kw["Key"])
        return orig(**kw)
    client.put_object = put
    try:
        res = pipeline.work(tk, (client, B), cfg, [PEM], session_factory=factory, throttle=0.2, log=quiet,
                            mem_dir=os.path.join(root, "mem"), require_memory=False, build="abc123")
    finally:
        client.put_object = orig
    return res, log


def upload(job, n):
    ck = CKS.setdefault(job, os.urandom(32))
    man = {"v": 1, "title": "made-up project", "files": []}
    for i in range(1, n + 1):
        obj, data = f"f{i:03d}", page_png(label=str(i))
        client.put_object(Bucket=B, Key=f"in/{U}/{job}/{obj}", Body=crypt.encrypt_bytes(ck, data, job, obj))
        man["files"].append({"obj": obj, "name": f"made-up page {i}.png", "size": len(data)})
    client.put_object(Bucket=B, Key=f"in/{U}/{job}/manifest", Body=crypt.encrypt_json(ck, man, job, "manifest"))


def status(ch):
    return json.loads(raw(ch + "status.json"))


def paid(ch):
    """What the project's fixes are charged by, and the pages lettered on the service's own cost: (r, p, b, own)."""
    bx = status(ch)["bx"]
    f = bx.get("fix") or {"r": 0, "p": 0, "b": 0}
    return f["r"], f["p"], f["b"], bx.get("own", 0)


def grown(a, b):
    return tuple(y - x for x, y in zip(a, b))


def record(ch):
    """The same four numbers as the project's record has them (it is written a moment before the status)."""
    d = ojson(ch + "bill.json")
    f = d.get("fix") or {"r": 0, "p": 0, "b": 0}
    return f["r"], f["p"], f["b"], d.get("own", 0)


def cost(was, now):
    """What the Worker charges for the fixes counted between two paid(): the setup, the pages, their text boxes."""
    r, p, b, _ = grown(was, now)
    return 40 * r + 3 * p + 2 * b


def keys(prefix):
    out, tok = [], None
    while True:
        r = client.list_objects_v2(Bucket=B, Prefix=prefix, **({"ContinuationToken": tok} if tok else {}))
        out += [o["Key"] for o in r.get("Contents", [])]
        tok = r.get("NextContinuationToken")
        if not tok:
            return sorted(out)


def snap(ch):
    return {k: raw(k) for k in keys(ch)}


def back(ch, s):
    now = set(keys(ch))
    for k in now - set(s):
        client.delete_object(Bucket=B, Key=k)
    for k, v in s.items():
        if k not in now or raw(k) != v:
            client.put_object(Bucket=B, Key=k, Body=v)


class Cut:
    """The container is gone after the store's k-th change."""

    def __init__(self, k):
        self.k, self.n, self.last, self.lock = k, 0, "nothing", threading.Lock()

    def _do(self, fn, kw):
        with self.lock:
            self.n += 1
            if self.n > self.k:
                raise OSError("made-up: the store does not answer")
            self.last = kw["Key"].split("/", 3)[-1]
            return fn(**kw)

    def __enter__(self):
        put, rm = client.put_object, client.delete_object
        client.put_object = lambda **kw: self._do(put, kw)
        client.delete_object = lambda **kw: self._do(rm, kw)
        return self

    def __exit__(self, *a):
        del client.put_object, client.delete_object


def work(tk):
    return pipeline.work(tk, (client, B), cfg, [PEM], session_factory=factory, throttle=0.2, log=quiet,
                         mem_dir=os.path.join(root, "mem"), require_memory=False, build="abc123")


def pics(ch):
    return [opened(ch + f"out/{p}.png") for p in PAGES]


def line(ch, p, k="1"):
    return ojson(ch + f"trans/{p}.json")["units"][k]


def edit(tk, want, what, same=None, ok=True):
    """The task runs and the project's counts grow by `want` (r, p, b, own); same: the pages whose picture stays."""
    was, before = paid(CH), pics(CH)
    res, log = run(tk)
    now = pics(CH)
    stay = [p for p, x, y in zip(PAGES, before, now) if x == y]
    got = grown(was, paid(CH))
    price = tk["fix"]["credits"] if "fix" in tk else 0
    check(cost(was, paid(CH)) <= price and (cost(was, paid(CH)) == price or tk.get("own") or not want[0]),
          f"{what}: {cost(was, paid(CH))} credits of the {price} shown before it")
    bill = ojson(CH + "bill.json")
    f = bill.get("fix") or {"r": 0, "p": 0, "b": 0}
    check(bool(res["ok"]) is ok and got == want and (same is None or stay == list(same))
          and (f["r"], f["p"], f["b"], bill.get("own", 0)) == paid(CH) and status(CH)["state"] == "done",
          f"{what}: counted (fixes, pages, boxes, own) {got}, wanted {want}; the same picture on {stay} ({res.get('error_code')})")
    return res, log


PAGES = ["001", "002", "003"]
J = "20261224-030100_abcdef"
CH = f"ch/{U}/{J}/"
upload(J, 3)
run(task(J, "start", {"title": ""}, options={"src": "ja", "dst": "en"}))
q = status(CH)["bx"]["q"]["app"]
res, _ = run(task(J, "continue", {"quote_ok": {"n": q, "a": 0}}, quote={"n": q, "a": 0, "credits": 2 * q}))
check(res["ok"] and status(CH)["state"] == "done" and q == 6 and paid(CH) == (0, 0, 0, 0), f"(3 pages lettered, 2 boxes each: {status(CH)['bx']})")
size = lambda p, v, k=1: {"page": p, "units": [{"id": k, "scale": v}]}   # noqa: E731
words = lambda p, t: {"page": p, "units": [{"id": 1, "tr": t}]}   # noqa: E731

# ---- one page, another size, the same picture: nothing is charged
n0 = len(ojson(CH + "hist/001.json")["steps"])
t1 = fix(J, size("001", 1.2), 1, 2)
res, log = edit(t1, (0, 0, 0, 1), "a size that changes nothing on the page", same=PAGES)
check(line(CH, "001").get("scale") == 1.2 and len(ojson(CH + "hist/001.json")["steps"]) == n0 + 1
      and pipeline._task_mark(t1["envelope"]) in ojson(CH + "bill.json")["ended"] and CH + "out/001.png" not in log,
      "... the size is kept, its step can be undone, the task has ended, and the picture is not sent again")
edit(t1, (0, 0, 0, 0), "... the same task delivered twice", same=PAGES)
os.environ["FAKE_WORKER_DELAY"] = "0.7"   # (long enough for the progress to look at the page meanwhile)
edit(fix(J, size("001", 1.3), 1, 2), (0, 0, 0, 1), "... while the progress is told", same=PAGES)
os.environ.pop("FAKE_WORKER_DELAY")
edit(fix(J, {"page": "001", "units": [{"id": 1, "box": [20, 20, 90, 90]}]}, 1, 2), (0, 0, 0, 1), "a frame that changes nothing on the page", same=PAGES)

# ---- other words: another picture, a fix as ever
edit(fix(J, words("001", "changed by hand"), 1, 2), (1, 1, 2, 0), "other words", same=["002", "003"])
long = "a made-up line that is far too long for the stand-in letterer, which draws its first part only"
edit(fix(J, words("001", long), 1, 2), (1, 1, 2, 0), "a long line", same=["002", "003"])
edit(fix(J, words("001", long + " again"), 1, 2), (1, 1, 2, 0), "a changed word is a fix, also where the picture does not show it", same=PAGES)

# ---- several pages at once: only the pages that changed are a fix, with one fixed setup
edit(fix(J, {"edits": [size("001", 1.1), words("002", "new words"), size("003", 1.1)], "what": "edit"}, 3, 6), (1, 1, 2, 2),
     "three pages, one of them changed", same=["001", "003"])
edit(fix(J, {"edits": [size(p, 1.4) for p in PAGES], "what": "edit"}, 3, 6), (0, 0, 0, 3), "three pages, none of them changed", same=PAGES)

# ---- the pages the task may have on the service's own cost: no more than the Worker gave it, and only in time
edit(fix(J, {"edits": [size(p, 1.5) for p in PAGES], "what": "edit"}, 3, 6, own=2), (1, 1, 2, 2),
     "three pages, none of them changed, two given: the third is charged", same=PAGES)
edit(fix(J, size("001", 1.6), 1, 2, own=0), (1, 1, 2, 0), "none given (the day's pages are used up): charged as priced", same=PAGES)
t_none = fix(J, size("001", 1.7), 1, 2)
del t_none["own"]
edit(t_none, (1, 1, 2, 0), "... and where the Worker names none", same=PAGES)
edit(fix(J, size("001", 1.8), 1, 2, own_by=int(time.time()) - 5), (1, 1, 2, 0), "taken up after its pages went to others: charged as priced", same=PAGES)

# ---- none left: the price shown before 💾 Apply is the price taken, on one page and on several, the same pictures or not
for name, fields, p, b in (("one page, the same picture", size("001", 0.9), 1, 2),
                           ("three pages, the same pictures", {"edits": [size(p, 0.9, 2) for p in PAGES], "what": "edit"}, 3, 6),
                           ("three pages, one of them changed", {"edits": [size("001", 1.2), words("002", "words of the day"), size("003", 1.2)], "what": "edit"}, 3, 6)):
    tk = fix(J, fields, p, b, own=0)
    was = paid(CH)
    edit(tk, (1, p, b, 0), f"no page of the day left, {name}")
    check(cost(was, paid(CH)) == tk["fix"]["credits"] == 40 + 3 * p + 2 * b, f"... {cost(was, paid(CH))} credits, the price it was sent with")

# ---- several pages, two the same and one changed, cut off after every change of the store: the same task again gives each
# free page once and counts the changed one once; a third delivery nothing more
tk = fix(J, {"edits": [size("001", 1.35), words("002", "words after a cut"), size("003", 1.35)], "what": "edit"}, 3, 6)
s0, was = snap(CH), paid(CH)
work(tk)
whole, after = grown(was, paid(CH)), pics(CH)
check(whole == (1, 1, 2, 2), f"never cut off: the changed page is the fix, the two others are free ({whole})")
back(CH, s0)
with Cut(10 ** 9) as c:
    work(tk)
total, bad, late, k = c.n, [], [], 0
for k in range(1, total):
    back(CH, s0)
    with Cut(k) as c:
        work(tk)
    at, half = f"cut {k} after {c.last}", grown(was, record(CH))
    if grown(was, paid(CH)) not in ((0, 0, 0, 0), half) or half not in ((0, 0, 0, 0), whole):
        bad.append(f"{at}: {half}, told {grown(was, paid(CH))}")
    cut = snap(CH)
    res = work(tk)
    got = grown(was, paid(CH))
    # (cut off between the last file and the record: which pages it lettered is not known any more, nothing is billed)
    none = c.last == "job.json" and got == (0, 0, 0, 0)
    late += [k] if none else []
    if not res["ok"] or pics(CH) != after or not (got == whole or none):
        bad.append(f"{at}, again: {got} {res.get('error_code')}")
    work(tk)
    if grown(was, paid(CH)) != got:
        bad.append(f"{at}, a third time: {grown(was, paid(CH))}")
    back(CH, cut)   # another edit instead, one page that stays the same: its own page, beside what the record has already
    res = work(fix(J, size("003", 1.45), 1, 2, own=1))
    got = grown(was, paid(CH))
    if not res["ok"] or got != grown((0, 0, 0, -1), half):
        bad.append(f"{at}, another edit: {got} {res.get('error_code')}")
check(total > 8 and k == total - 1 and not bad,
      f"three pages, cut off after each of {total - 1} changes of the store: no free page twice, the changed page once {bad[:4]} "
      f"(cut between the last file and the record, nothing billed, as for every edit: {late})")
back(CH, s0)

# ---- the model was asked: what was asked for was done, the same picture or not
edit(fix(J, {"page": "003", "what": "translate"}, 1, 2, action="redo"), (1, 1, 2, 0), "a page translated again")
edit(fix(J, {"page": "003", "units": [{"id": 1, "retranslate": True}]}, 1, 2), (1, 1, 2, 0), "a line translated again")
edit(fix(J, {"page": "003", "units": [{"id": 1, "retranslate": True}]}, 1, 2), (1, 1, 2, 0), "... and once more, the same words", same=PAGES)

# ---- a lettering that fails on our side: nothing counted, nothing taken from the day's pages
os.environ["FAKE_WORKER_FAIL"] = "typeset"
try:
    was = paid(CH)
    res, _ = run(fix(J, size("002", 1.2), 1, 2))
finally:
    os.environ.pop("FAKE_WORKER_FAIL")
check(not res["ok"] and paid(CH) == was, f"a failed lettering: nothing counted on either side ({res.get('error_code')}, {grown(was, paid(CH))})")
edit(fix(J, size("002", 1.2), 1, 2), (0, 0, 0, 1), "... and the same size once more", same=PAGES)

# ---- ↶ ↷ of a step that left the picture as it was: free, and its size comes back
was = line(CH, "002").get("scale")
edit(task(J, "edit", {"page": "002", "history": "undo"}, own=20), (0, 0, 0, 0), "↶ of it", same=PAGES)
check(was == 1.2 and line(CH, "002").get("scale") != 1.2, "... the size is the one before")
edit(task(J, "edit", {"page": "002", "history": "redo"}, own=20), (0, 0, 0, 0), "↷ of it", same=PAGES)
check(line(CH, "002").get("scale") == 1.2, "... and the changed one again")

# ---- one line over another: what is changed under it is seen once a free step takes the upper one away, so it is a fix although the
# picture stays the same (the stand-in draws a page's first 80 characters: the long line 1 hides line 2, its frame lies over it)
s0 = snap(CH)
edit(fix(J, words("001", "short again"), 1, 2), (1, 1, 2, 0), "line 1 short, line 2 is seen", same=["002", "003"])
x0, y0, x1, y1 = next(u["bbox"] for u in ojson(CH + "layout/001.json")["units"] if u["id"] == 2)
back_to = {"keep": False, "scale": 0, "font": "", "dir": "", "box": None, **{k: v for k, v in line(CH, "001").items() if k in pipeline.BACK_KEYS}}
edit(fix(J, {"page": "001", "units": [{"id": 1, "tr": long + " once more", "box": [x0 - 5, y0 - 5, x1 + 5, y1 + 5]}]}, 1, 2), (1, 1, 2, 0), "line 1 set over line 2")
edit(fix(J, {"page": "001", "units": [{"id": 2, "tr": "words under it"}]}, 1, 2), (1, 1, 2, 0), "... other words for the covered line: a fix", same=PAGES)
edit(fix(J, {"page": "001", "units": [{"id": 2, "scale": 1.3}]}, 1, 2), (0, 0, 0, 1), "... a size without effect on its letters: none", same=PAGES)
was = pics(CH)
edit(task(J, "edit", {"page": "001", "units": [{**back_to, "id": 1}], "back": 1}, own=20, free=1),
     (0, 0, 0, 1), "... Undo this change of line 1: free, and line 2's words are seen", same=["002", "003"])
check(pics(CH) != was, "... another picture")
back(CH, s0)

# ---- other words, "keep original" and an own lettering are a fix on every line, also on one that touches no other (letters can reach
# past the frame the report names); a size, a font or a place there is none while the picture stays
apart = lambda k, **f: {"page": "001", "units": [{"id": k, **f}]}   # noqa: E731
edit(fix(J, {"page": "001", "units": [{"id": 1, "tr": long + " and on", "box": [10, 10, 60, 30]}, {"id": 2, "tr": "two", "box": [10, 90, 60, 110]}]}, 1, 2),
     (1, 1, 2, 0), "(a long line and a short one, each in a frame of its own, apart)")
at = ojson(CH + "out/001_fit.json")
check(at["1"]["area"][3] < at["2"]["area"][1], f"(... they do not touch: {at['1']['area']}, {at['2']['area']})")
edit(fix(J, apart(2, tr="too"), 1, 2), (1, 1, 2, 0), "other words in a frame, not seen on the page", same=PAGES)
edit(fix(J, apart(2, scale=1.3), 1, 2), (0, 0, 0, 1), "... another size of them: none", same=PAGES)
edit(fix(J, apart(2, box=[10, 92, 60, 112]), 1, 2), (0, 0, 0, 1), "... another place, touching nothing: none", same=PAGES)
SPEC = lambda px: {"spec": {"lines": ["too"], "letter_height_px": 14, "center": [35, 100], "outline": {"color": "#ffffff", "width_px": px}}}   # noqa: E731
edit(fix(J, apart(2, look=SPEC(4)), 1, 2), (1, 1, 2, 0), "an own lettering of it", same=PAGES)
edit(fix(J, apart(2, look=SPEC(40)), 1, 2), (1, 1, 2, 0), "... with a thick outline", same=PAGES)
was = paid(CH)
res, _ = run(fix(J, apart(2, look=SPEC(40)), 1, 2))   # (only its time can differ: within the same second nothing at all is lettered)
check(res["ok"] and grown(was, paid(CH))[:3] == (0, 0, 0), f"... sent once more as it is: no fix ({grown(was, paid(CH))})")
edit(fix(J, apart(2, keep=True), 1, 2), (1, 1, 1, 0), "its original kept", same=PAGES)
edit(fix(J, apart(2, tr="three"), 1, 2), (1, 1, 1, 0), "... other words for the kept line", same=PAGES)
edit(fix(J, apart(1, scale=1.4), 1, 2), (0, 0, 0, 1), "... another size of the line beside it: none", same=PAGES)
back(CH, s0)

# ---- a text whose letters run past its frame hides a line that lies apart from it by the report: first a line, then an added box. The
# words changed under it are paid before a free step (Undo this change, ➖) shows them, and again after ↶ has hidden them once more
off = lambda a, b: a[2] <= b[0] or b[2] <= a[0] or a[3] <= b[1] or b[3] <= a[1]   # noqa: E731
edit(fix(J, words("001", "short once more"), 1, 2), (1, 1, 2, 0), "(line 1 short, line 2 is seen)", same=["002", "003"])
back_to = {"keep": False, "scale": 0, "font": "", "dir": "", "box": None, **{k: v for k, v in line(CH, "001").items() if k in pipeline.BACK_KEYS}}
edit(fix(J, {"page": "001", "units": [{"id": 1, "tr": long, "box": [40, 40, 240, 100]}]}, 1, 2), (1, 1, 2, 0), "line 1 long, in a frame apart from line 2",
     same=["002", "003"])
at = ojson(CH + "out/001_fit.json")
check(off(at["1"]["area"], at["2"]["area"]), f"(... they do not touch: {at['1']['area']}, {at['2']['area']})")
for k in ("first", "second"):
    edit(fix(J, apart(2, tr=f"{k} words, not seen"), 1, 2), (1, 1, 2, 0), f"... the {k} other words for line 2: a fix", same=PAGES)
    edit(task(J, "edit", {"page": "001", "units": [{**back_to, "id": 1}], "back": 1}, own=20, free=1),
         (0, 0, 0, 1), "... Undo this change of line 1: free, the words are seen", same=["002", "003"])
    edit(task(J, "edit", {"page": "001", "history": "undo"}, own=20), (0, 0, 0, 0), "... ↶ of that: free, they are hidden again", same=["002", "003"])
back(CH, s0)
edit(fix(J, words("001", "short once more"), 1, 2), (1, 1, 2, 0), "(line 1 short, line 2 is seen)", same=["002", "003"])
edit(task(J, "edit", {"page": "001", "addbox": {"box": [300, 900, 420, 960], "tr": "added"}}, own=20), (0, 0, 0, 0), "an added box at a free place",
     same=["002", "003"])
new = str(next(u["id"] for u in ojson(CH + "layout/001.json")["units"] if u.get("hand")))
rel, tr = "trans/001.json", ojson(CH + "trans/001.json")   # (the stand-in draws the lines in the order of this file: the added box first)
tr["units"] = {new: tr["units"].pop(new), **tr["units"]}
client.put_object(Bucket=B, Key=CH + rel, Body=crypt.encrypt_json(CKS[J], tr, J, rel))
edit(fix(J, apart(int(new), tr=long), 1, 3), (1, 1, 3, 0), "... long words in it: the lines are hidden", same=["002", "003"])
at = ojson(CH + "out/001_fit.json")
check(off(at[new]["area"], at["2"]["area"]), f"(... it does not touch line 2: {at[new]['area']}, {at['2']['area']})")
edit(fix(J, apart(2, tr="words under an added box"), 1, 3), (1, 1, 3, 0), "... other words for line 2: a fix", same=PAGES)
edit(task(J, "edit", {"page": "001", "units": [{"id": int(new), "remove": True}]}, own=20), (0, 0, 0, 1), "... ➖ the added box: free, the words are seen",
     same=["002", "003"])
back(CH, s0)

# ---- the lettering this app planned for a line is its own as long as it was made for the very text the line has: another text of the
# same words (a label tag, a space after it) leaves it to this app's plain letters, so it is a fix where the picture hides it. The
# text sent back as the page shows it, without its label tag, changes nothing: the lettering stays, and it is no fix
hides = {"page": "001", "units": [{"id": 1, "tr": long, "box": [40, 40, 240, 100]}, {"id": 2, "tr": "too"}]}


def planned(text):
    """Line 2 of page 001 has the text `text` and this app's planned lettering for it."""
    rel, tr, lay = "trans/001.json", ojson(CH + "trans/001.json"), ojson(CH + "layout/001.json")
    e = tr["units"]["2"]
    e["tr"], e["look"] = text, line_looks.make(SPEC(4), lay["w"], lay["h"], "en", "too", text, by="model", svg_ok=False)[0]
    for k in ("scale", "font", "box"):   # (with one of these the lettering's record itself changes: letter_write.new_text)
        e.pop(k, None)
    client.put_object(Bucket=B, Key=CH + rel, Body=crypt.encrypt_json(CKS[J], tr, J, rel))
    return line_looks.state(e)


for name, text in (("a label tag", "[sfx] too"), ("a space after it", "too ")):
    edit(fix(J, hides, 1, 2), (1, 1, 2, 0), "(line 1 long, line 2 is hidden)")
    check(planned("too") == "agent", "(... line 2 has a lettering this app planned)")
    edit(fix(J, apart(2, tr=text), 1, 2), (1, 1, 2, 0), f"... its text with {name}, the same words: a fix", same=PAGES)
    check(line_looks.state(line(CH, "001", "2")) == "stale", "... the lettering is not used any more")
    back(CH, s0)
edit(fix(J, hides, 1, 2), (1, 1, 2, 0), "(line 1 long, line 2 is hidden)")
check(planned("[sfx] too") == "agent", "(... line 2 has a label tag and a lettering this app planned)")
edit(fix(J, apart(2, tr="too"), 1, 2), (0, 0, 0, 1), "... its text sent as the page shows it, without the tag: none", same=PAGES)
check(line(CH, "001", "2")["tr"] == "too" and line_looks.state(line(CH, "001", "2")) == "agent", "... the lettering is still the line's")
back(CH, s0)

# ---- ... and by the letterer's report: a line in the look planned for an earlier text, one in plain letters and one not lettered at all
# are three different things, although the line's own files say the same
at = os.path.join(root, "report")
for d in ("trans", "out"):
    os.makedirs(os.path.join(at, d))
for rel, d in (("trans/001.json", {"units": {"1": {"tr": "too"}, "2": {"tr": "two"}}}), ("out/001_fit.json", {})):
    with open(os.path.join(at, rel), "w", encoding="utf-8") as f:
        json.dump(d, f)
said = []
for rep in ({}, {"1": {"size": 20, "area": [0, 0, 9, 9]}}, {"1": {"size": 20, "area": [0, 0, 9, 9], "made": SPEC(4)}},
            {"1": {"size": 30, "area": [0, 0, 19, 9], "made": SPEC(4)}}):
    with open(os.path.join(at, "out/001_fit.json"), "w", encoding="utf-8") as f:
        json.dump(rep, f)
    said.append(pipeline._Bill._lines_set(types.SimpleNamespace(run=types.SimpleNamespace(root=at)), "001"))
check(said[0] != said[1] != said[2] != said[0] and said[2] == said[3],
      f"by the report: not lettered, plain letters, the look of an earlier text (its size alone is no difference) {said}")

# ---- a line that has no entry of its own (nothing was ever written for it) gets an empty one as soon as the page names it: no change
rel, tr = "trans/003.json", ojson(CH + "trans/003.json")
del tr["units"]["2"]
client.put_object(Bucket=B, Key=CH + rel, Body=crypt.encrypt_json(CKS[J], tr, J, rel))
edit(fix(J, {"page": "003", "units": [{"id": 1, "tr": long}]}, 1, 2), (1, 1, 2, 0), "(page 003 without an entry for line 2)", same=["001", "002"])
edit(fix(J, {"page": "003", "units": [{"id": 1, "scale": 1.7}, {"id": 2}]}, 1, 2), (0, 0, 0, 1), "a size, the other line only named: none", same=PAGES)
check(line(CH, "003", "2") == {"src": line(CH, "003", "2").get("src"), "tr": ""}, "... it has an empty entry now")
back(CH, s0)

# ---- without its price the edit is refused as ever: whether the picture changes is known at the end only
was = paid(CH)
res, _ = run(task(J, "edit", size("002", 1.3), own=20))
check(res["error_code"] == "quote_needed" and paid(CH) == was, f"without its price: quote_needed, nothing changed ({res})")

seen, bad = status_seen.problems()
check(not bad and {"bx"} <= seen, f"verify_stored: every status.json written here is clear by the contract ({len(status_seen.SEEN)} writes; {bad[:2]})")
fake.stop()
check.done()
