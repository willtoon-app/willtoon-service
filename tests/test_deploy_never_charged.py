# SPDX-License-Identifier: AGPL-3.0-only
"""What is free never asks a price and never counts one (pricing v2; deploy/pipeline.py _Bill.free / own_gate / back_gate /
place_back / _free_wall, transapp history.py rec_moved / _line_fold, jobs.py hist_plan / history_box / line_back), with a
real pipeline.work, the headless session, the stand-in worker and model:
- one Apply that corrects a line's source (or types a line) and has lines translated again is one step, moved free;
- a step whose saved page is not there is lettered on the service's own cost: the light class refuses it (move_letters,
  nothing changed), the GPU class letters it, no fix; after it the step and the ones beside it move from their saved
  pages again. Each page lettered so is counted (status bx.own) before it is lettered, at most as many as the task was
  given (`own`; left out = none, a fix beside it or not): with too few it is undo_paused, nothing changed. The count
  stays when the lettering fails or is cut off, and goes back when nothing was lettered for sure;
- a fix sent with a free step (an older page) bills nothing;
- "Undo this change" (`back`) is free back to what the page's own history holds, else no_undo; never quote_needed. What is
  sent only names the change: the history's own values are written, and only while the line still shows that change;
- taking added boxes away alone is free, together with another change it is part of that Apply;
- undoing a box just added gives its free place back, three times a page; a box taken away later keeps its place used;
- a task the Worker counted as one that only takes something back (`free` 1) is "Undo this change" or taking added boxes away
  alone, else bad_task before anything is opened, nothing changed;
- a lock at the end puts back any number the credits are counted from that a free task would have changed;
- the same task delivered twice runs once, with a price or without one, also when it failed, whatever stands beside its sealed
  bytes, and when its container was cut off after its files (every cut: test_deploy_cut_off.py); a step taken up after its time
  (`own_by`) letters nothing on the service's own cost;
- a finished free step stays finished when only its mark can't be written, and delivered again it still runs once.
Made-up pages; no model, no GPU, no network.
Usage: <python> tests/test_deploy_never_charged.py"""
import contextlib
import hashlib
import hmac
import json
import os
import sys
import time

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..")))
from tests.fake_llm import Check, FakeLLM, make_cfg, page_png, tmp_root  # noqa: E402
from transapp import headless, history  # noqa: E402
from transapp.history import BLOB_RE  # noqa: E402
from deploy import crypt, fireworks, pipeline, r2sync  # noqa: E402
from tests import status_seen  # noqa: E402

status_seen.install()   # (every status.json written is checked by verify_stored at the end)

check = Check()
root = tmp_root("deploy_never_charged_")
fake = FakeLLM().start()
for k in ("FAKE_WORKER_DELAY", "FAKE_WORKER_FAIL", "FAKE_WORKER_FAIL_PAGE", "FAKE_WORKER_FAIL_ONCE"):
    os.environ.pop(k, None)
B = "bucket"
quiet = lambda *a: None   # noqa: E731
PEM, PUB = crypt.make_pipeline_keys()
CKS = {}
MEM = os.path.join(root, "mem")
client = r2sync.FolderClient(os.path.join(root, "store"))
store = (client, B)
cfg = make_cfg(os.path.join(root, "container"), fake.url)
cfg["features"]["translators"] = ["gemma", "hy4"]   # (the hosted container's choice: a project may ask for Hy4)
OPTS = {"src": "ja", "dst": "en"}
U = "u-1"


class FakeFW:
    """A stand-in for the Hy4 API behind fireworks.Client's transport (lines "HY<id> ..."); counts its calls."""

    def __init__(self):
        self.n = 0

    def __call__(self, url, data, headers, timeout):
        self.n += 1
        d = json.loads(fake.reply_for({"messages": json.loads(data)["messages"]}))
        lines = [{"id": x["id"], "text": f"HY{x['id']} made-up line {x['id']}"} for x in d.get("lines", [])]
        out = json.dumps({"lines": lines, "names": d.get("names", [])}, ensure_ascii=False)
        return 200, json.dumps({"choices": [{"message": {"content": out}, "finish_reason": "stop"}],
                                "usage": {"prompt_tokens": 50, "completion_tokens": 10}}).encode(), {}


fw = FakeFW()
HY4 = lambda: fireworks.Client(lambda: "made-up-key-" + "z" * 16, transport=fw, sleep=lambda s: None)   # noqa: E731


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


def factory(cfg_t, user, on_event, log):
    return headless.Session(cfg_t, user=user, on_event=on_event, log=quiet)


def task(job, action, fields=None, bx=2, **extra):
    ck = CKS.setdefault(job, os.urandom(32))
    env = crypt.seal_task(PUB, ck, U, job, action, fields or {}, None)
    return {"user": U, "job": job, "action": action, "envelope": env, "arrived": int(time.time()), "bx": bx, **extra}


def run(tk, light=False):
    log = []
    orig = client.put_object

    def put(**kw):
        log.append(kw["Key"])
        return orig(**kw)
    client.put_object = put
    try:
        res = pipeline.work(tk, store, cfg, [PEM], session_factory=factory, throttle=0.2, log=quiet, mem_dir=MEM,
                            require_memory=False, build="abc123", hy4=HY4, light=light)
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


def lettered(job, n=2, bx=2, options=None):
    """A project of n made-up pages (2 text boxes each), read, confirmed and lettered under price list `bx`."""
    upload(job, n)
    ch = f"ch/{U}/{job}/"
    run(task(job, "start", {"title": ""}, bx=bx, options={**OPTS, **(options or {})}))
    q = status(ch)["bx"]
    res, _ = run(task(job, "continue", {"quote_ok": {"n": q["q"]["app"], "a": q["qa"]["app"]}}, bx=bx,
                      quote={"n": q["q"]["app"], "a": q["qa"]["app"], "credits": q.get("credits", 0)}))
    if not (res["ok"] and status(ch)["state"] == "done"):   # (the quote's credits: as the status names them)
        st = status(ch)
        raise SystemExit(f"setup: the project was not lettered ({res}, {st.get('state')}, {st.get('bx')})")
    return ch


def status(ch):
    return json.loads(raw(ch + "status.json"))


def lightly(job, p, op="undo", **fields):
    """↶ / ↷ as the Worker sends it first: on the light class."""
    return run(task(job, "edit", {"page": p, "history": op, **fields}, move=1, light=1), light=True)[0]


def fixc(ch):
    return status(ch)["bx"].get("fix")


def fix(job, fields, p, b, action="edit", **extra):
    return task(job, action, {**fields, "fix_ok": {"p": p, "b": b}}, fix={"p": p, "b": b, "credits": 40 + 3 * p + 2 * b},
                **extra)


def add(k, **kw):
    return {"box": [10 + 5 * k, 10, 80, 80], "tr": f"added {k}", **kw}


def page(ch, p):
    return next(x for x in ojson(ch + "detail.enc")["pages"] if x["name"] == p)


def arrow(ch, p, back=True):
    """The step ↶ (back) / ↷ would move, as the sealed detail tells the page (None = none)."""
    h = page(ch, p)["hist"]   # (a page whose picture is not there is not done: the detail lists no steps for it)
    st, cur = h.get("steps") or [], h.get("cursor", 0)
    i = cur - 1 if back else cur
    return st[i] if 0 <= i < len(st) else None


def free(ch, p, back=True):
    s = arrow(ch, p, back)
    return bool(s and s.get("free") is True)


def hand(ch, p):
    return [u["id"] for u in ojson(ch + f"layout/{p}.json")["units"] if u.get("hand")]


def fx(ch, p):
    return (ojson(ch + "bill.json")["pages"].get(p) or {}).get("fx", [])


def pic(ch, p):
    return opened(ch + f"out/{p}.png")


def files(ch, p):
    """The page's files a box changes, as the store has them (opened; None = none)."""
    out = {}
    for rel in (f"layout/{p}.json", f"trans/{p}.json", f"masks/{p}_text.png", f"masks/{p}_bubbles.png", f"clean/{p}.png",
                f"clean/{p}.json", f"out/{p}.png", f"out/{p}_fit.json", f"out/{p}_left.json", f"out/{p}_facts.json"):
        out[rel] = opened(ch + rel) if ch + rel in keys(ch + rel) else None
    return out


@contextlib.contextmanager
def no_lettering():
    """The stand-in worker fails every erase and every lettering: a task that letters anything fails."""
    os.environ["FAKE_WORKER_FAIL"] = "typeset"
    try:
        yield
    finally:
        os.environ.pop("FAKE_WORKER_FAIL", None)




# ---------------------------------------------------------------- helpers of this file
def paid(ch):
    """Every number the credits are counted from: the record's pages (their whole numbers) and its fixes."""
    b = ojson(ch + "bill.json")
    return {p: {k: r[k] for k in pipeline.BX_PAGE} for p, r in b["pages"].items()}, b.get("fix")


def bx_own(ch):
    return status(ch)["bx"]["own"]   # (always there under pricing v2)


def move(job, op="undo", p="001", light=False, own=20, **kw):
    """↶ / ↷ as the Worker sends it: on the light class, or (the page sent it again) on the GPU class with `letters`."""
    kind = {"light": 1} if light else {"letters": 1}
    return run(task(job, "edit", {"page": p, "history": op}, move=1, own=own, **kind, **kw), light=light)[0]


def lose(ch, p="001", back=True):
    """The saved page of the page's next step is gone from the store (a lost object). -> the step's id"""
    s = arrow(ch, p, back)["id"]
    client.delete_object(Bucket=B, Key=ch + f"hist/{p}/{s}.box.json")
    return s


def steps(ch, p="001"):
    h = page(ch, p)["hist"]
    return [(s["who"], s["what"]) for s in h["steps"]], h["cursor"]


def line(ch, k, p="001"):
    return ojson(ch + f"trans/{p}.json")["units"][str(k)]["tr"]


def typed(job, tr, k=1, p="001"):
    return run(fix(job, {"page": p, "units": [{"id": k, "tr": tr}]}, 1, 2))[0]


N = [0]


def project(n=1, **kw):
    N[0] += 1
    job = "20261222-1%05d_abcdef" % N[0]
    return job, lettered(job, n=n, **kw)


# ---------------------------------------------------------------- 1. one Apply = one step, whatever it holds
for name, units in (("a line's source corrected and translated again", [{"id": 1, "src": "made-up new words", "retranslate": True}]),
                    ("a line typed, another translated again", [{"id": 1, "tr": "by hand"}, {"id": 2, "retranslate": True}])):
    J, CH = project()
    a = files(CH, "001")
    r = run(fix(J, {"page": "001", "units": units}, 1, 2))[0]
    b, st = files(CH, "001"), steps(CH)
    f = paid(CH)
    with no_lettering():
        u, v = move(J, light=True), files(CH, "001")
        w, x = move(J, "redo", light=True), files(CH, "001")
    check(r["ok"] and st == ([("user", "edit")], 1) and a != b and u["ok"] and v == a and w["ok"] and x == b and paid(CH) == f,
          f"{name}: one step; ↶ and ↷ on the light class put the page back exactly, nothing lettered or counted "
          f"({st}, {r.get('error_code')}, {u.get('error_code')}, {w.get('error_code')})")

# ---------------------------------------------------------------- 2. a step whose saved page is gone: on our cost
J, CH = project()
shots = [files(CH, "001")]
for w in ("one", "two", "three"):
    typed(J, w)
    shots.append(files(CH, "001"))
f = paid(CH)
check(status(CH)["bx"].get("own") == 0, "the status always says how many pages were lettered on the service's own cost, 0 too")
s3 = lose(CH)
before = files(CH, "001")
r = move(J, light=True, own=0)
check(not r["ok"] and r["error_code"] == "move_letters" and files(CH, "001") == before and paid(CH) == f and status(CH)["state"] == "done"
      and not free(CH, "001") and bx_own(CH) == 0,
      f"the light class can't letter it: move_letters, nothing changed, the fresh detail without the mark ({r.get('error_code')})")
got = []
for name, tk in (("none left", dict(own=0)), ("the task says nothing of it", {})):
    r = run(task(J, "edit", {"page": "001", "history": "undo"}, move=1, letters=1, **tk))[0]
    got.append((r.get("error_code"), files(CH, "001") == before, paid(CH) == f, bx_own(CH)))
r = run(fix(J, {"page": "001", "history": "undo"}, 1, 2))[0]   # (a fix beside it, and no word of the pages it may letter)
got.append((r.get("error_code"), files(CH, "001") == before, paid(CH) == f, bx_own(CH)))
check(got == [("undo_paused", True, True, 0)] * 3,
      f"none of the day's pages given, not named, or a price beside it and not named: undo_paused, nothing changed, charged or counted ({got})")
r = move(J, own=1)
check(r["ok"] and line(CH, 1) == "two" and steps(CH)[1] == 2 and paid(CH) == f and bx_own(CH) == 1,
      f"sent again for the GPU class with one page: lettered, no price, that page counted ({r.get('error_code')}, {bx_own(CH)})")
check(free(CH, "001") and free(CH, "001", back=False), "... and the arrows on both sides move from saved pages again")
got = []
with no_lettering():
    for op in ("redo", "undo", "undo", "undo", "redo", "redo", "redo"):
        x = move(J, op, light=True, own=0)
        got.append((x.get("error_code") or "ok", line(CH, 1) if x["ok"] else "?"))
check([g[1] for g in got] == ["three", "two", "one", got[3][1], "one", "two", "three"] and all(g[0] == "ok" for g in got)
      and paid(CH) == f and bx_own(CH) == 1, f"back and forth over all three steps: nothing lettered, nothing counted ({got})")
lose(CH)
r = move(J, own=3)
check(r["ok"] and line(CH, 1) == "two" and bx_own(CH) == 2 and paid(CH) == f,
      f"the same step again: one more page, however many were given ({r.get('error_code')}, {bx_own(CH)})")
lose(CH)
r = run(fix(J, {"page": "001", "history": "undo"}, 1, 2, own=1))[0]
check(r["ok"] and line(CH, 1) == "one" and bx_own(CH) == 3 and paid(CH) == f,
      f"an older page's ↶ with a price beside it: free, the price bills nothing, the page is counted ({r.get('error_code')}, {bx_own(CH)}, {fixc(CH)})")
with no_lettering():
    r = move(J, own=1)
check(r["ok"] and bx_own(CH) == 3 and paid(CH) == f,
      f"a card asked for a step that letters nothing: moved, no page lettered, none counted here ({r.get('error_code')}, {bx_own(CH)})")
typed(J, "one")
f = paid(CH)
with no_lettering():
    r = run(fix(J, {"page": "001", "history": "undo"}, 1, 2))[0]
check(r["ok"] and paid(CH) == f and bx_own(CH) == 3, f"an older page's ↶ with its saved page there: the same ({r.get('error_code')})")

# a step of many pages: as many pages as it letters
J, CH = project(n=2)
run(fix(J, {"edits": [{"page": p, "units": [{"id": 1, "tr": f"new {p}"}]} for p in ("001", "002")], "what": "replace"}, 2, 4))
f = paid(CH)
for p in ("001", "002"):
    lose(CH, p)
r = move(J, own=1)
check(r["error_code"] == "undo_paused" and bx_own(CH) == 0 and [line(CH, 1, p) for p in ("001", "002")] == ["new 001", "new 002"] and paid(CH) == f,
      f"a change over two pages, one page left: undo_paused, neither page changed ({r.get('error_code')})")
r = move(J, own=2)
check(r["ok"] and bx_own(CH) == 2 and "new 002" not in line(CH, 1, "002") and paid(CH) == f,
      f"... two left: both lettered and counted, free ({r.get('error_code')}, {bx_own(CH)})")

# ---------------------------------------------------------------- 3. counted before it is lettered, whatever comes after
J, CH = project()
typed(J, "two")
f, s = paid(CH), lose(CH)
with no_lettering():
    r = move(J, own=5)
check(not r["ok"] and r["error_code"] not in ("quote_needed", "quote_changed") and paid(CH) == f and line(CH, 1) == "two" and bx_own(CH) == 1
      and status(CH)["state"] == "done", f"the lettering fails: never a price, nothing moved; the card ran, so its page stays counted ({r.get('error_code')}, {bx_own(CH)})")
seen, orig = [], pipeline._history_step


def looked(*a, **k):
    seen.append((bx_own(CH), ojson(CH + "bill.json").get("own"), status(CH).get("open"), line(CH, 1)))
    return orig(*a, **k)


pipeline._history_step = looked
try:
    r = move(J, own=5)
finally:
    pipeline._history_step = orig
check(r["ok"] and seen == [(2, 2, 1, "two")] and bx_own(CH) == 2,
      f"the record and the status say so before the core is asked to letter anything ({seen}, {bx_own(CH)})")


class Refuses:
    """The store takes no `n`-th write from now on whose key ends so (None: any)."""

    def __init__(self, end, after=None):
        self.end, self.after, self.hit = end, after, 0

    def __enter__(self):
        self.orig = client.put_object

        def put(**kw):
            if self.after and kw["Key"].endswith(self.after):
                self.after = None
            elif not self.after and not self.hit and kw["Key"].endswith(self.end):
                self.hit += 1
                raise OSError("made-up: the store refuses this write")
            return self.orig(**kw)
        client.put_object = put
        return self

    def __exit__(self, *a):
        client.put_object = self.orig


for name, end, after in (("the record", "bill.json", None), ("the status that tells it", "status.json", "bill.json")):
    typed(J, "three")
    f = paid(CH)
    lose(CH)
    n0 = bx_own(CH)
    with Refuses(end, after) as no:
        r = move(J, own=5)
    check(no.hit == 1 and not r["ok"] and line(CH, 1) == "three" and paid(CH) == f and bx_own(CH) == (ojson(CH + "bill.json").get("own") or 0) == n0,
          f"{name} can't be written: nothing is lettered, and the page is given back ({r.get('error_code')}, {n0} -> {bx_own(CH)})")
    move(J, own=5)

typed(J, "four")
lose(CH)
n0 = bx_own(CH)


def cut(*a, **k):
    orig(*a, **k)
    raise KeyboardInterrupt   # (the container is taken away after the page was lettered)


pipeline._history_step = cut
try:
    move(J, own=5)
    r = "it went on"
except KeyboardInterrupt:
    r = "cut off"
finally:
    pipeline._history_step = orig
check(r == "cut off" and bx_own(CH) == n0 + 1, f"cut off in the middle: the page stays counted ({n0} -> {bx_own(CH)})")

# ---------------------------------------------------------------- 3b. one task runs once, and only in its time
def again(tk, ch, light=False):
    """The same task delivered a second time. -> what it changed (nothing: [])"""
    a = {k: raw(k) for k in keys(ch) if not k.endswith(("detail.enc", "status.json", "job.json"))}
    s, st, h = status(ch), steps(ch), [x["name"] for x in ojson(ch + "detail.enc")["pages"] if x.get("hidden")]
    res, log = run(tk, light=light)
    b = {k: raw(k) for k in keys(ch) if not k.endswith(("detail.enc", "status.json", "job.json"))}
    z = status(ch)
    out = sorted(k[len(ch):] for k in {*a, *b} if a.get(k) != b.get(k)) + [k[len(ch):] for k in log if "/out/" in k]
    out += [k for k in ("state", "note_code", "error_code", "n_pages", "n_done", "bx") if s.get(k) != z.get(k)]
    return out + ([] if steps(ch) == st else ["steps"]) + ([] if h == [x["name"] for x in ojson(ch + "detail.enc")["pages"] if x.get("hidden")] else ["hidden"])


J, CH = project()
for w in ("one", "two", "three"):
    typed(J, w)
f = paid(CH)
lose(CH)
tk = task(J, "edit", {"page": "001", "history": "undo"}, move=1, letters=1, own=1)
r = run(tk)[0]
check(r["ok"] and line(CH, 1) == "two" and bx_own(CH) == 1, f"↶ lettered on our cost ({r.get('error_code')})")
got = again(tk, CH)
check(got == [] and line(CH, 1) == "two" and bx_own(CH) == 1 and paid(CH) == f,
      f"... the same task a second time: no second step back, nothing lettered or counted ({got}, {line(CH, 1)}, {bx_own(CH)})")
got = again({**tk, "own": 5, "envelope": {"x": 1, **tk["envelope"]}}, CH)
check(got == [] and line(CH, 1) == "two" and bx_own(CH) == 1, f"... with a word more beside its sealed bytes: the same task still ({got}, {line(CH, 1)}, {bx_own(CH)})")
for op, want in (("undo", "one"), ("redo", "two")):
    tk = task(J, "edit", {"page": "001", "history": op}, move=1, light=1)
    r = run(tk, light=True)[0]
    got = again(tk, CH, light=True)
    check(r["ok"] and got == [] and line(CH, 1) == want, f"{op} from a saved page, delivered twice: one step ({r.get('error_code')}, {got}, {line(CH, 1)})")
J, CH = project(n=2)
was = line(CH, 1)
typed(J, "changed by the agent")
run(task(J, "edit", {"page": "001", "addbox": add(0)}))
f = paid(CH)
for name, fields, light, ok in (
        ("an added box", {"page": "001", "addbox": add(1)}, False, lambda: len(hand(CH, "001")) == 2),
        ("➖", {"page": "001", "units": [{"id": hand(CH, "001")[0], "remove": True}]}, False, lambda: len(hand(CH, "001")) == 1),
        ("Undo this change", {"page": "001", "units": [{"id": 1, "tr": was, "keep": False, "scale": 0, "font": "", "dir": "", "box": None}], "back": 1},
         False, lambda: line(CH, 1) == was),
        ("a page hidden", {"page": "002", "page_action": "hide"}, True, lambda: status(CH)["n_done"] == 2)):
    tk = task(J, "edit", fields, **({"light": 1} if light else {"own": 2}))
    r = run(tk, light=light)[0]
    n0, one = bx_own(CH), ok()
    got = again(tk, CH, light=light)
    check(r["ok"] and one and got == [] and ok() and bx_own(CH) == n0 and paid(CH) == f, f"{name}, delivered twice: done once ({r.get('error_code')}, {one}, {got})")

# a free step whose lettering failed has ended too: again, with the letterer well, it letters and counts nothing more
J, CH = project()
typed(J, "two")
f = paid(CH)
lose(CH)
tk = task(J, "edit", {"page": "001", "history": "undo"}, move=1, letters=1, own=1)
with no_lettering():
    r = run(tk)[0]
s = status(CH)
got = again(tk, CH)
check(not r["ok"] and s["error_code"] == r["error_code"] and s["note_code"] == "edit_failed" and got == [] and line(CH, 1) == "two" and bx_own(CH) == 1 and paid(CH) == f,
      f"a step that failed, delivered again: nothing runs, its end is said as it was ({s['error_code']}, {got}, {bx_own(CH)})")
tk = fix(J, {"page": "001", "units": [{"id": 1, "tr": "paid words"}]}, 1, 2)
with no_lettering():
    r = run(tk)[0]
got = again(tk, CH)
check(not r["ok"] and got == [] and line(CH, 1) == "two" and paid(CH) == f, f"a change with a price that failed (nothing charged), delivered again: the same ({r.get('error_code')}, {got})")
tk = fix(J, {"page": "001", "units": [{"id": 1, "tr": "paid words"}]}, 1, 2)
r = run(tk)[0]
f = paid(CH)
for i in range(12):
    move(J, "redo" if i % 2 else "undo", light=True)
got = again(tk, CH)
check(r["ok"] and got == [] and paid(CH) == f and line(CH, 1) == "paid words", f"... one that ended well, and twelve free steps after it: still known ({got})")


class CutOff:
    """The container is gone once the store has the keys that end so, one after the other: nothing reaches the store after them."""

    def __init__(self, *after):
        self.after, self.gone = list(after), False

    def __enter__(self):
        self.orig = client.put_object, client.delete_object

        def put(**kw):
            if self.gone:
                raise OSError("made-up: the container is gone")
            out = self.orig[0](**kw)
            if kw["Key"].endswith(self.after[0]):
                self.after.pop(0)
                self.gone = not self.after
            return out

        def delete(**kw):
            if self.gone:
                raise OSError("made-up: the container is gone")
            return self.orig[1](**kw)
        client.put_object, client.delete_object = put, delete
        return self

    def __exit__(self, *a):
        client.put_object, client.delete_object = self.orig


# a container that is gone after the step's files went, before the task's end: the same task again, with the step's name and
# without it (as the page sends a call-off)
got = []
for named in (True, False):
    J, CH = project()
    for w in ("one", "two", "three"):
        typed(J, w)
    f = paid(CH)
    lose(CH)
    tk = task(J, "edit", {"page": "001", "history": "undo", **({"step": arrow(CH, "001")["id"]} if named else {})}, move=1, letters=1, own=1)
    with CutOff("hist/001.json", "job.json") as c:
        run(tk)
    was, shot = (c.gone, line(CH, 1), bx_own(CH)), files(CH, "001")
    r = run(tk)[0]
    got.append((was, r.get("error_code") or "ok", files(CH, "001") == shot, line(CH, 1), bx_own(CH), paid(CH) == f))
check(got == [((True, "two", 1), "ok", True, "two", 1, True)] * 2 and status(CH)["state"] == "done",
      f"a step cut off after its files, delivered again: one step back, one page counted ({got})")
r = move(J, "redo", light=True)
check(r["ok"] and line(CH, 1) == "three", f"... and the history goes on from there ({r.get('error_code')}, {line(CH, 1)})")
# ... a call-off of a re-translate that did not end, the same
J, CH = project()
typed(J, "two")
typed(J, "three")
f, j = paid(CH), ojson(CH + "job.json")
client.put_object(Bucket=B, Key=CH + "job.json", Body=crypt.encrypt_json(CKS[J], {**j, "redo": [{"page": "001", "what": "translate"}]}, J, "job.json"))
client.delete_object(Bucket=B, Key=CH + "trans/001.json")
tk = task(J, "edit", {"page": "001", "history": "undo"}, move=1, letters=1, own=1)
with CutOff("layout/001.json", "job.json") as c:   # (it makes no step, so the page's history is not written)
    run(tk)
a = (c.gone, line(CH, 1), bx_own(CH), not ojson(CH + "job.json").get("redo"))
r = run(tk)[0]
check(a == (True, "three", 1, True) and r["ok"] and line(CH, 1) == "three" and steps(CH)[1] == 2 and bx_own(CH) == 1 and paid(CH) == f,
      f"a call-off of an unfinished re-translate cut off, delivered again: no step of the page goes with it ({a}, {r.get('error_code')}, {line(CH, 1)}, {steps(CH)}, {bx_own(CH)})")

# a free step is over with its files: its mark can't be written, and it is done all the same; a change with a price is not
J, CH = project(n=2)
typed(J, "two")
typed(J, "three")
f = paid(CH)
got = []
for name, p, tk, light, ok in (
        ("↶", "001", task(J, "edit", {"page": "001", "history": "undo", "step": arrow(CH, "001")["id"]}, move=1, light=1), True, lambda: line(CH, 1) == "two"),
        ("a page hidden", "002", task(J, "edit", {"page": "002", "page_action": "hide"}, light=1), True, lambda: page(CH, "002").get("hidden")),
        ("a page shown", "002", task(J, "edit", {"page": "002", "page_action": "show"}, own=1), False, lambda: not page(CH, "002").get("hidden")),
        ("a free added box", "001", task(J, "edit", {"page": "001", "addbox": add(0)}, own=1), False, lambda: len(hand(CH, "001")) == 1)):
    with Refuses("bill.json", f"hist/{p}.json") as no:
        r = run(tk, light=light)[0]
    s = status(CH)
    got.append((name, no.hit, r["ok"], bool(ok()), s["state"], s.get("error_code") or "", s.get("note_code") or "", paid(CH)[1] == f[1]))
check([g[1:] for g in got] == [(1, True, True, "done", "", "", True)] * 4, f"a finished free step whose mark can't be written: done, no failure ({got})")
r = run(task(J, "edit", {"page": "001", "addbox": add(1)}, own=1))[0]
check(r["ok"] and len(fx(CH, "001")) == 2, f"... the free place its box took is counted by the next task ({r.get('error_code')}, {fx(CH, '001')})")
J, CH = project()
for w in ("one", "two", "three"):
    typed(J, w)
tk = task(J, "edit", {"page": "001", "history": "undo"}, move=1, light=1)
with Refuses("bill.json", "hist/001.json") as no:
    r = run(tk, light=True)[0]
a = (no.hit, r["ok"], line(CH, 1))
r = run(tk, light=True)[0]
check(a == (1, True, "two") and r["ok"] and line(CH, 1) == "two", f"... and that step delivered once more: no second step back ({a}, {r.get('error_code')}, {line(CH, 1)})")
J, CH = project()
with Refuses("bill.json", "hist/001.json") as no:
    r = typed(J, "words with a price")
check(no.hit == 1 and not r["ok"] and status(CH)["error_code"], f"a change with a price whose numbers can't be written has failed ({r.get('error_code')})")

# the end of a task's time: the pages it was given are not its own any more
J, CH = project()
typed(J, "two")
f, now = paid(CH), int(time.time())
lose(CH)
before = files(CH, "001")
got = []
for kw in ({"own_by": now - 1}, {"own_by": now + 600, "arrived": now - pipeline.MAX_WAIT - 5}):
    r = move(J, own=5, **kw)
    got.append((r.get("error_code"), files(CH, "001") == before, paid(CH) == f, bx_own(CH), status(CH)["state"]))
check(got == [(c, True, True, 0, "done") for c in ("undo_paused", "queue_timeout")],
      f"a step taken up after its time: nothing lettered, changed, charged or counted ({got})")
r = move(J, own=5, own_by=now + 600)
check(r["ok"] and bx_own(CH) == 1 and line(CH, 1) != "two", f"... in its time: lettered ({r.get('error_code')})")
got = []
for kw in ({"own_by": now + 600}, {"own": 1, "own_by": "soon"}, {"own": 1, "own_by": -1}, {"own": 1, "own_by": True}, {"own": 1, "own_by": 1.5}, {"own": 1, "own_by": 0}):
    try:
        pipeline.check_task(task(J, "edit", {"page": "001", "history": "undo"}, **kw))
        got.append("taken")
    except pipeline.TaskError as e:
        got.append(e.code)
check(got == ["bad_task"] * 6 and pipeline.check_task(task(J, "edit", {}, own=1, own_by=now))["own_by"] == now,
      f"`own_by` is a time beside `own`, nothing else ({got})")

# ---------------------------------------------------------------- 4. "Undo this change" of a marked line
J, CH = project()
was = line(CH, 1)
typed(J, "changed by the agent")
typed(J, "another line", k=2)
f = paid(CH)
UNIT = {"id": 1, "tr": was, "keep": False, "scale": 0, "font": "", "dir": "", "box": None}


def undo_mark(job, own=20, p="001", more=None, **kw):
    return run(task(job, "edit", {"page": p, "units": [{**UNIT, **kw}], "back": 1, **(more or {})}, own=own))[0]


def entry(ch, k=1, p="001"):
    return ojson(ch + f"trans/{p}.json")["units"][str(k)]


r = undo_mark(J, tr="words the page never had")
check(not r["ok"] and r["error_code"] == "no_undo" and paid(CH) == f, f"words the page's history does not hold: no_undo, no price ({r.get('error_code')})")
r = undo_mark(J, own=0)
check(r["error_code"] == "undo_paused" and paid(CH) == f and bx_own(CH) == 0 and line(CH, 1) == "changed by the agent",
      f"none of the day's pages left: undo_paused, the first time too ({r.get('error_code')})")
r = undo_mark(J)
check(r["ok"] and line(CH, 1) == was and line(CH, 2) == "another line" and paid(CH) == f and bx_own(CH) == 1,
      f"an older change of one line taken back: free, one page counted, the later change of another line stays ({r.get('error_code')}, {fixc(CH)})")
with no_lettering():
    r = move(J, light=True, own=0)
check(r["ok"] and line(CH, 1) == "changed by the agent" and paid(CH) == f, f"... its own ↶: free ({r.get('error_code')})")
r = undo_mark(J)
check(r["ok"] and bx_own(CH) == 2 and paid(CH) == f, f"the same change taken back a second time: free, one page more ({r.get('error_code')}, {bx_own(CH)})")
r = move(J)
r = run(task(J, "edit", {"page": "001", "units": [UNIT], "back": 1}, own=20, free=1))[0]
n0 = bx_own(CH)
check(r["ok"] and line(CH, 1) == was and paid(CH) == f, f"marked `free` as the Worker counts it: the same ({r.get('error_code')})")
r = undo_mark(J, tr="changed by the agent")
check(r["error_code"] == "no_undo", f"such an undo is never taken back this way itself ({r.get('error_code')})")
r = run(task(J, "edit", {"page": "001", "units": [UNIT, {"id": 2, "tr": "smuggled in"}], "back": 1}))[0]
check(r["error_code"] == "bad_task" and paid(CH) == f, f"two lines: refused ({r.get('error_code')})")
got = []
for more in ({"retranslate": True}, {"src": "made-up source"}, {"remove": True}, {"hint": "made-up"}):
    got.append(undo_mark(J, **more).get("error_code"))
for more in ({"panels": [[0, 0, 100, 100]]}, {"extra_ok": {"n": 1}}, {"step": "s1"}, {"addbox": add(1)}):
    got.append(undo_mark(J, more=more).get("error_code"))
r = run(task(J, "edit", {"page": "001", "units": [UNIT], "back": 1, "extra_ok": {"n": 1}}, extra={"n": 1, "credits": 2}))[0]
got.append(r.get("error_code"))
check(got == ["bad_task"] * 9 and paid(CH) == f and bx_own(CH) == n0,
      f"anything else beside it (the translator, a source text, ➖, frames, a paid box, a step, an added box): refused ({got})")

# one change of several lines at once ("Redo with this app", an agent's new texts), taken back one by one
J, CH = project()
was2 = {k: line(CH, k) for k in (1, 2)}
run(fix(J, {"page": "001", "units": [{"id": k, "tr": f"new words {k}"} for k in was2]}, 1, 2))
f = paid(CH)
got = [undo_mark(J, own=1, id=k, tr=tr).get("error_code") or "ok" for k, tr in was2.items()]
check(got == ["ok", "ok"] and {k: line(CH, k) for k in was2} == was2 and paid(CH) == f and bx_own(CH) == 2,
      f"two lines of one change, each taken back: free, a page each ({got}, {bx_own(CH)})")

# only what the history holds is lettered: what is sent says which change is meant, nothing more
J, CH = project()
run(fix(J, {"page": "001", "units": [{"id": 1, "tr": "two\nlines", "box": [20, 20, 200, 120], "px": 20}]}, 1, 2))
old = entry(CH)
typed(J, "typed after it")
f = paid(CH)
mine = {"tr": "two\nlines", "box": old["box"]}
got = [undo_mark(J, **{**mine, **kw}).get("error_code") or "ok" for kw in
       ({"px": 60}, {"tr": "two\n\n\nlines"}, {"tr": "two lines"}, {"scale": 1.5}, {"keep": True}, {"dir": "h"}, {"box": [20, 20, 220, 120]},
        {"box": None}, {"look": "app"}, {"tr": 7}, {})]
check(got == ["no_undo"] * 10 + ["ok"] and entry(CH) == old and old["px"] == 20 and paid(CH) == f and bx_own(CH) == 1,
      f"another letter size, line breaks, scale, keep, direction, frame or lettering than the line had: no_undo; its own, with no word of "
      f"the letter size (the page does not know it): free, that size too ({got}, {entry(CH)})")
label = next(x for x in __import__("transapp.langs", fromlist=["langs"]).all_labels() if x.isascii())
typed(J, "typed once more")
r = undo_mark(J, tr=f"[{label}] two\nlines", box=old["box"], px=20)
check(r["ok"] and entry(CH) == old, f"what is sent beside the change's own words never reaches the page: the history's text is written ({r.get('error_code')}, {entry(CH)})")

# a line stored the old way (key "ko") or with a label the page never shows
for name, stored in (("under the old key", {"ko": "made-up old words"}), ("with a label", {"tr": f"[{label}] made-up old words"})):
    J, CH = project()
    t = ojson(CH + "trans/001.json")
    e = t["units"]["1"]
    t["units"]["1"] = {**{k: v for k, v in e.items() if k != "tr"}, **stored}
    client.put_object(Bucket=B, Key=CH + "trans/001.json", Body=crypt.encrypt_json(CKS[J], t, J, "trans/001.json"))
    typed(J, "changed by the agent")
    f = paid(CH)
    r = undo_mark(J, tr="made-up old words")
    check(r["ok"] and entry(CH)["tr"] == list(stored.values())[0] and paid(CH) == f and bx_own(CH) == 1,
          f"a line stored {name}: free, back as it was ({r.get('error_code')}, {entry(CH)})")

# the line's own lettering, as the page sends it back (web/marks_cloud.js lookBack)
J, CH = project()
words = line(CH, 1)
run(fix(J, {"page": "001", "units": [{"id": 1, "look": "app"}]}, 1, 2))
lk = next(u for u in page(CH, "001")["units"] if u["id"] == 1)["look"]
old = entry(CH)
typed(J, "typed after it")
f = paid(CH)
REST = {"restore": {"by": lk["by"], "t": lk["t"], "default": True}}
got = [undo_mark(J, tr=words, look=v).get("error_code") or "ok" for v in ({"restore": {**REST["restore"], "t": lk["t"] + 1}}, None, REST)]
check(old.get("look") and got == ["no_undo", "no_undo", "ok"] and entry(CH) == old and paid(CH) == f and bx_own(CH) == 1,
      f"a line with its own lettering: free, back with it; another lettering, or none, than it had: no_undo ({got}, {entry(CH)})")
J, CH = project()
words = line(CH, 1)
run(fix(J, {"page": "001", "units": [{"id": 1, "look": "app"}]}, 1, 2))
f = paid(CH)
r = undo_mark(J, tr=words, look=None)
check(r["ok"] and "look" not in entry(CH) and line(CH, 1) == words and paid(CH) == f, f"a lettering of its own it did not have: gone again, free ({r.get('error_code')})")

# the change named is not the line's newest state, of another page, of another project
J, CH = project(n=2)
was, was_2 = line(CH, 1), line(CH, 1, "002")
typed(J, "changed by the agent")
typed(J, "changed on page two", p="002")
typed(J, "typed after it")
f, a = paid(CH), files(CH, "001")
got = [undo_mark(J, tr=was).get("error_code"), undo_mark(J, tr="typed after it").get("error_code")]
check(got == ["no_undo"] * 2 and files(CH, "001") == a and paid(CH) == f and bx_own(CH) == 0,
      f"a change the line does not show any more (typed over since): no_undo, nothing lettered, charged or counted ({got})")
r = undo_mark(J, tr="changed by the agent")
check(r["ok"] and line(CH, 1) == "changed by the agent" and paid(CH) == f, f"... the newest one: free ({r.get('error_code')})")
r = undo_mark(J, tr=was)
check(r["ok"] and line(CH, 1) == was and paid(CH) == f, f"... and then the one before it, which the line shows again: free ({r.get('error_code')})")
typed(J, "page one again")

# an agent changed the marked line more than once (its words, then its letter size): the page has one finished mark, whose
# "before" is the line before the first of them
JA, CA = project()
was_a = line(CA, 1)
agent = lambda **kw: run(fix(JA, {"page": "001", "units": [{"id": 1, **kw}], "who": "agent"}, 1, 2))[0]   # noqa: E731
agent(tr="the agent's words")
agent(scale=1.3)
f = paid(CA)
r = undo_mark(JA, tr=was_a)
check(r["ok"] and line(CA, 1) == was_a and not entry(CA).get("scale") and paid(CA) == f and bx_own(CA) == 1,
      f"two changes of the agent, one mark: both taken back, free, one page counted ({r.get('error_code')}, {entry(CA)})")
agent(tr="the agent's words")
typed(JA, "typed after it")
agent(scale=1.3)
f, a = paid(CA), files(CA, "001")
r = undo_mark(JA, tr=was_a)
check(r["error_code"] == "no_undo" and files(CA, "001") == a and paid(CA) == f and bx_own(CA) == 1,
      f"... with the person's own words between them: no_undo, theirs stay ({r.get('error_code')})")
r = undo_mark(JA, tr="typed after it")
check(r["ok"] and line(CA, 1) == "typed after it" and not entry(CA).get("scale") and paid(CA) == f and bx_own(CA) == 2,
      f"... back to the person's words, as the page then names it: free ({r.get('error_code')})")

# the agent put its earlier words back over the person's, then changed the line once more: the person's still end the way
JA, CA = project()
was_a = line(CA, 1)
agent(tr="the agent's words")
typed(JA, "typed after it")
agent(tr="the agent's words")
got = [undo_mark(JA, tr=was_a).get("error_code")]
agent(scale=1.3)
f, a = paid(CA), files(CA, "001")
got.append(undo_mark(JA, tr=was_a).get("error_code"))
check(got == ["no_undo"] * 2 and files(CA, "001") == a and paid(CA) == f and bx_own(CA) == 0,
      f"the agent's own earlier words over the person's: not jumped over ({got})")
# ... but what the person typed and took back again themselves is no change in between; and this app's own redo comes first
JA, CA = project()
was_a = line(CA, 1)
run(fix(JA, {"page": "001", "units": [{"id": 1, "tr": "this app's words"}]}, 1, 2))
agent(scale=1.3)
f = paid(CA)
r = undo_mark(JA, tr=was_a)
check(r["ok"] and line(CA, 1) == was_a and paid(CA) == f, f"this app's change, then the agent's, one mark: both taken back, free ({r.get('error_code')})")
agent(tr="the agent's words")
typed(JA, "typed after it")
typed(JA, "the agent's words")
agent(scale=1.3)
f = paid(CA)
r = undo_mark(JA, tr=was_a)
check(r["ok"] and line(CA, 1) == was_a and paid(CA) == f, f"typed and typed back in between: both of the agent's changes taken back, free ({r.get('error_code')})")
JX, CX = project()
typed(JX, "of the other project")
f, fx_, a, n0 = paid(CH), paid(CX), files(CH, "001"), bx_own(CH)
got = [undo_mark(J, tr="changed on page two").get("error_code"), undo_mark(J, tr="of the other project").get("error_code"),
       undo_mark(J, p="003").get("error_code"), undo_mark(J, id=77).get("error_code"), undo_mark(JX, tr="page one again").get("error_code")]
check(got == ["no_undo"] * 5 and files(CH, "001") == a and paid(CH) == f and paid(CX) == fx_
      and bx_own(CH) == n0 and bx_own(CX) == 0,
      f"a change of another page or project, a page or line that is not there: refused, nothing lettered, charged or counted ({got})")

# ---------------------------------------------------------------- 5. ➖ on added boxes alone
J, CH = project(n=2)
for k in range(2):
    run(task(J, "edit", {"page": "001", "addbox": add(k)}))
run(task(J, "edit", {"page": "002", "addbox": add(0)}))
f, ids = paid(CH), hand(CH, "001")
gone = lambda own=20, k=0, **more: run(task(J, "edit", {"page": "001", "units": [{"id": ids[k], "remove": True, **more}]}, own=own))[0]   # noqa: E731
r = gone(tr="and new words")
check(r["error_code"] == "quote_needed" and paid(CH) == f, f"➖ with another change in the same line: that Apply's price ({r.get('error_code')})")
r = run(task(J, "edit", {"page": "001", "units": [{"id": ids[0], "remove": True}, {"id": 1, "tr": "new"}]}, own=20))[0]
check(r["error_code"] == "quote_needed" and paid(CH) == f and bx_own(CH) == 0, f"➖ with another line changed: that Apply's price ({r.get('error_code')})")
r = gone(own=0)
check(r["error_code"] == "undo_paused" and hand(CH, "001") == ids, f"none of the day's pages left: undo_paused ({r.get('error_code')})")
r = gone()
check(r["ok"] and hand(CH, "001") == ids[1:] and paid(CH) == f and len(fx(CH, "001")) == 2 and bx_own(CH) == 1,
      f"➖ alone: free, one page counted; the box's place stays used ({r.get('error_code')}, {fx(CH, '001')}, {bx_own(CH)})")
with no_lettering():
    r = move(J, light=True, own=0)
check(r["ok"] and hand(CH, "001") == ids and paid(CH) == f and len(fx(CH, "001")) == 2, f"... its ↶: free ({r.get('error_code')})")
r = run(task(J, "edit", {"page": "001", "units": [{"id": 1, "remove": True}]}, own=20))[0]
check(not r["ok"] and paid(CH) == f and bx_own(CH) == 1, f"➖ on a line nobody added: refused before anything is lettered, its page given back ({r.get('error_code')})")
# the Worker's mark `free` 1 (one of the day's free changes, not of its tasks) on anything else: refused, the project as it was
before = {k: raw(k) for k in keys(CH) if not k.endswith(("status.json", "bill.json"))}
got = []
for fields, more in (({"page": "001", "units": [{"id": 1, "tr": "new"}]}, {}), ({"page": "001", "units": [{"id": 1, "retranslate": True}]}, {}),
                     ({"page": "001", "units": [{"id": ids[0], "remove": True}, {"id": 1, "tr": "new"}]}, {}), ({"page": "001", "addbox": add(5)}, {}),
                     ({"page": "001", "history": "undo"}, {}), ({"page": "001", "page_action": "hide"}, {}), ({"style_note": "made-up"}, {}),
                     ({"edits": [], "names": {"set": {"ZZナマエ": "Zname"}}, "what": "names"}, {}),
                     ({"page": "001", "units": [{"id": ids[0], "remove": True}]}, {"bx": 1, "own": None})):
    r = run(task(J, "edit", fields, **{"own": 20, "free": 1, **more}))[0]
    got.append(r.get("error_code"))
check(got == ["bad_task"] * 9 and {k: raw(k) for k in before} == before and paid(CH) == f and bx_own(CH) == 1,
      f"the mark `free` on any other edit: refused, nothing changed ({got})")
got = []
for more in ({"free": 0}, {"free": True}, {"free": 2}, {"free": 1, "move": 1}, {"free": 1, "light": 1}, {"free": 1, "fix": {"p": 1, "b": 1, "credits": 45}}):
    got.append(run(task(J, "edit", {"page": "001", "units": [{"id": ids[0], "remove": True}]}, own=20, **more))[0].get("error_code"))
check(got == ["bad_task"] * 6 and hand(CH, "001") == ids, f"... or with another value, another mark or a price beside it ({got})")
MANY = {"edits": [{"page": "001", "units": [{"id": i, "remove": True} for i in ids]},
                  {"page": "002", "units": [{"id": hand(CH, "002")[0], "remove": True}]}], "what": "edit"}
r = run(task(J, "edit", MANY, own=1))[0]
check(r["error_code"] == "undo_paused" and hand(CH, "001") == ids, f"➖ on two pages, one page left: undo_paused ({r.get('error_code')})")
r = run(task(J, "edit", MANY, own=2, free=1))[0]
check(r["ok"] and hand(CH, "001") == hand(CH, "002") == [] and bx_own(CH) == 3 and paid(CH) == f, f"... two left: free, two pages counted ({r.get('error_code')}, {bx_own(CH)})")

# ---------------------------------------------------------------- 6. the free place comes back
J, CH = project()
f = paid(CH)
seen = []
for k in range(5):
    r = run(task(J, "edit", {"page": "001", "addbox": add(k)}))[0]
    if not r["ok"]:
        seen.append((k, r["error_code"], len(fx(CH, "001"))))
        break
    n1 = len(fx(CH, "001"))
    with no_lettering():
        move(J, light=True)
        n2 = len(fx(CH, "001"))
        move(J, "redo", light=True)
        n3 = len(fx(CH, "001"))
        move(J, light=True)
    seen.append((n1, n2, n3, len(fx(CH, "001"))))
check(seen == [(1, 0, 1, 0)] * 3 + [(1, 1, 1, 1), (2, 2, 2, 2)] and paid(CH) == f,
      f"a box added and undone gives its place back three times a page (back and forth uses none up), not a fourth time ({seen})")
for k in (6, 7):
    r = run(task(J, "edit", {"page": "001", "addbox": add(k)}))[0]
check(r["error_code"] == "quote_needed" and len(fx(CH, "001")) == 3 and paid(CH) == f,
      f"... the places used up: the next box has its price ({r.get('error_code')}, {fx(CH, '001')})")
J, CH = project()
run(task(J, "edit", {"page": "001", "addbox": add(0)}))
run(task(J, "edit", {"page": "001", "units": [{"id": hand(CH, "001")[0], "remove": True}]}, own=20))
check(hand(CH, "001") == [] and len(fx(CH, "001")) == 1 and "fb" not in ojson(CH + "bill.json")["pages"]["001"],
      "a box taken away with ➖ keeps its place used")

# ---------------------------------------------------------------- 7. the last lock
J, CH = project()
typed(J, "one")
f = paid(CH)
said = []
orig, olds = pipeline._Bill.claim, pipeline._Run.__init__


def tamper(self, *a, **k):
    orig(self, *a, **k)
    if "lettered" in k:   # (the one at the task's end: close)
        self.page("001")["n"] += 5
        self._add_fix(1, 1, 2)


def noisy(self, cs, job, build, status0, say, *a, **k):
    olds(self, cs, job, build, status0, lambda m: said.append(m), *a, **k)


pipeline._Bill.claim, pipeline._Run.__init__ = tamper, noisy
try:
    r = move(J, light=True)
finally:
    pipeline._Bill.claim, pipeline._Run.__init__ = orig, olds
check(r["ok"] and paid(CH) == f and (status(CH)["bx"].get("fix") or None) == f[1] and any("alarm" in m for m in said),
      f"a free task whose count went up by a fault: the numbers go back, one alarm line ({r.get('error_code')}, {said[-2:]})")

# ---------------------------------------------------------------- 8. how much is kept
check(history.REC_BYTES == 256 * 1024 * 1024 and history.REC_PROJECT_BYTES == 4 * 1024 ** 3, "256 MiB a page, 4 GiB a project")

_, bad = status_seen.problems()
check(not bad, f"every status written is a whole one ({bad[:2]})")
fake.stop()
check.done()
