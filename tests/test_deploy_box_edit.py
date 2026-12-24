# SPDX-License-Identifier: AGPL-3.0-only
"""The box rule's paid edit in deploy/pipeline.py (CONTRACT §5.2 "The box rule", phase 3): after the lettering, an edit
that gives one page more text boxes than its room (ok + fr). The first BOX_FREE_ADD boxes a person adds to a page are
free (the room counts them from the page's files); the rest, and a kept line set to be lettered beyond the room, need the sealed `extra_ok {n}` and the clear
`extra {n, credits}`, equal to each other and to this job's own count of what the edit adds (quote_needed without them,
quote_changed otherwise, nothing changed). A paid edit raises the page's ok by n, bills at most those n boxes of its
own page (no art), keeps only the room of the boxes it billed, and runs once. Also: the fields' checks, the gate and
the count on made-up numbers (two boxes at once, the cap, the settle, the redelivery), the record v 1 -> v 2 (hn / ha =
how many billed boxes / art were Hy4's). Made-up pages; no model, no GPU, no network.
Usage: <python> tests/test_deploy_box_edit.py"""
import copy
import json
import os
import sys
import threading
import time

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..")))
from tests.fake_llm import Check, FakeLLM, make_cfg, page_png, tmp_root  # noqa: E402
from transapp import headless, jobs as core_jobs, translate  # noqa: E402
from deploy import crypt, pipeline, r2sync  # noqa: E402

check = Check()
root = tmp_root("deploy_box_edit_")
fake = FakeLLM().start()
for k in ("FAKE_WORKER_DELAY", "FAKE_WORKER_FAIL"):
    os.environ.pop(k, None)
B = "bucket"
quiet = lambda *a: None   # noqa: E731
PEM, PUB = crypt.make_pipeline_keys()
CKS = {}
MEM = os.path.join(root, "mem")
client = r2sync.FolderClient(os.path.join(root, "store"))
store = (client, B)
cfg = make_cfg(os.path.join(root, "container"), fake.url)
OPTS = {"src": "ja", "dst": "en"}
U = "u-1"


def raw(key):
    return client.get_object(Bucket=B, Key=key)["Body"].read()


def keys(prefix):
    return [o["Key"] for o in client.list_objects_v2(Bucket=B, Prefix=prefix, MaxKeys=100000)["Contents"]]


def ojson(key):
    parts = key.split("/", 3)
    return json.loads(crypt.decrypt_bytes(CKS[parts[2]], raw(key), parts[2], parts[3]))


def factory(cfg_t, user, on_event, log):
    return headless.Session(cfg_t, user=user, on_event=on_event, log=quiet)


def task(job, action, fields=None, **extra):
    ck = CKS.setdefault(job, os.urandom(32))
    env = crypt.seal_task(PUB, ck, U, job, action, fields or {}, None)
    return {"user": U, "job": job, "action": action, "envelope": env, "arrived": int(time.time()), "bx": 1, **extra}


def run(tk):
    log = []
    orig = client.put_object

    def put(**kw):
        log.append(kw["Key"])
        return orig(**kw)
    client.put_object = put
    try:
        res = pipeline.work(tk, store, cfg, [PEM], session_factory=factory, throttle=0.2, log=quiet, mem_dir=MEM,
                            require_memory=False, build="abc123")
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


def app(st, *names):
    return tuple(st["bx"][k]["app"] for k in names)


def refused(fn, code="bad_task"):
    try:
        fn()
    except pipeline.TaskError as e:
        return e.code == code
    return False


def add(k):
    return {"box": [10 + 5 * k, 10, 80, 80], "tr": f"added {k}"}


def paid(job, fields, n, sealed=None, credits=1):
    return task(job, "edit", {**fields, "extra_ok": {"n": n if sealed is None else sealed}}, extra={"n": n, "credits": credits})


def bxs(ch):
    """Each page's numbers in the sealed detail ({page: bx}): what the page prices a paid edit from."""
    return {p["name"]: p.get("bx") for p in ojson(ch + "detail.enc")["pages"]}


def bxn(ch):
    """bxs with fh / lh as how many of the page's added boxes hold a free place / of its lines hold a used place."""
    return {p: {**b, "fh": len(b.get("fh") or []), "lh": len(b.get("lh") or [])} for p, b in bxs(ch).items()}


def ended(ch, b, k=1):
    """Is the project's record b as it was, with the marks of k more ended tasks?"""
    now = ojson(ch + "bill.json")
    return {**now, "ended": 0} == {**b, "ended": 0} and len(now["ended"]) == len(b["ended"]) + k and now["ended"][:-k] == b["ended"]


def no_fx(b):
    """The record without the pages' fx (the free places used)."""
    return {**b, "pages": {p: {k: v for k, v in r.items() if k != "fx"} for p, r in b["pages"].items()}}


def add_n(b):
    """The n the page asks for one more added box, from its bx (CONTRACT "The paid edit": of' + added - (inl' +
    max(0, ok - lu) + free'), free' = min(hand' + added, BOX_FREE_ADD - fu + held'), inl' = the lines of lh that are
    text boxes: none of them kept here)."""
    held = b["fh"] if isinstance(b["fh"], int) else len(b["fh"])
    inl = b["lh"] if isinstance(b["lh"], int) else len(b["lh"])
    return b["of"] + 1 - (inl + max(0, b["ok"] - b["lu"]) + min(b["hand"] + 1, pipeline.BOX_FREE_ADD - b["fu"] + held))


# ---- the pure parts: the clear `extra`, the sealed `extra_ok`
J0 = "20261210-230000_abcdef"
t_e = task(J0, "edit", {"page": "001", "units": []}, extra={"n": 1, "credits": 3})
check(pipeline.check_task(t_e)["extra"] == {"n": 1, "credits": 3}, "check_task takes an edit's extra with bx: 1")
check(refused(lambda: pipeline.check_task({k: v for k, v in t_e.items() if k != "bx"})), "extra without bx: refused")
check(refused(lambda: pipeline.check_task({**task(J0, "continue", {}), "extra": {"n": 1, "credits": 1}})),
      "extra with a continue: refused")
check(refused(lambda: pipeline.check_task({**task(J0, "redo", {"page": "001", "what": "translate"}), "extra": {"n": 1, "credits": 1}})),
      "extra with a redo: refused")
check(all(refused(lambda e=e: pipeline.check_task({**t_e, "extra": e})) for e in (
    {"n": 0, "credits": 0}, {"n": 1}, {"credits": 1}, {"n": 1, "credits": 1, "x": 1}, {"n": -1, "credits": 1},
    {"n": 1.5, "credits": 1}, {"n": True, "credits": 1}, {"n": 1, "credits": -1}, [1, 1], "1")),
    "extra is exactly n (from 1) and credits, whole numbers")
check("extra_ok" in pipeline.PLAIN_FIELDS and refused(lambda: pipeline.check_task({**t_e, "extra_ok": {"n": 1}}), "plain_fields"),
      "extra_ok never travels in the clear task")
ok_u = pipeline.check_fields("edit", {"page": "001", "units": [{"id": 3, "keep": False}], "extra_ok": {"n": 1}})
ok_a = pipeline.check_fields("edit", {"page": "001", "addbox": add(0), "extra_ok": {"n": 1}})
check(ok_u.get("extra_ok") == {"n": 1} and ok_a.get("extra_ok") == {"n": 1} and "addbox" in ok_a,
      "check_fields takes extra_ok with an edit's line edits or its added box")
check(all(refused(lambda a=a, f=f: pipeline.check_fields(a, f)) for a, f in (
    ("edit", {"page": "001", "extra_ok": {"n": 1}}),
    ("edit", {"page": "001", "units": [], "extra_ok": {"n": 0}}),
    ("edit", {"page": "001", "units": [], "extra_ok": {"n": 1, "x": 1}}),
    ("edit", {"page": "001", "units": [], "extra_ok": 1}),
    ("edit", {"edits": [{"page": "001", "units": []}], "extra_ok": {"n": 1}}),
    ("edit", {"page": "001", "history": "undo", "extra_ok": {"n": 1}}),
    ("edit", {"page": "001", "page_action": "hide", "extra_ok": {"n": 1}}),
    ("edit", {"style_note": "x", "extra_ok": {"n": 1}}),
    ("continue", {"extra_ok": {"n": 1}}),
    ("redo", {"page": "001", "what": "translate", "extra_ok": {"n": 1}}))),
    "extra_ok anywhere else, or not {n} from 1: refused")
check(pipeline.BOX_FREE_ADD == 3 and "fr" not in pipeline.BX_PAGE and pipeline.BX_PAGE["ha"] == 0,
      "3 free places for added boxes a page (the ones used in the record's fx); ha in the record")

# ---- a lettered project
J = "20261210-230100_abcdef"
CH = f"ch/{U}/{J}/"
upload(J, 2)
run(task(J, "start", {"title": ""}, options=OPTS))
check(bxs(CH) == {"001": {"ok": 0, "hand": 0, "of": 2, "fu": 0, "fh": [], "lu": 0, "lh": []},
                  "002": {"ok": 0, "hand": 0, "of": 2, "fu": 0, "fh": [], "lu": 0, "lh": []}},
      f"at the quote: each page's bx in the sealed detail, nothing confirmed ({bxs(CH)})")
res, log = run(task(J, "continue", {"quote_ok": {"n": 4, "a": 0}}, quote={"n": 4, "a": 0, "credits": 4}))
st0 = status(CH)
b0 = ojson(CH + "bill.json")
check(res["ok"] and st0["state"] == "done" and app(st0, "q", "ok", "n") == (4, 4, 4) and b0["v"] == 2
      and b0["pages"]["001"]["ok"] == 2, f"(lettered: 4 boxes confirmed and billed, {st0['bx']})")
check(bxn(CH) == {"001": {"ok": 2, "hand": 0, "of": 2, "fu": 0, "fh": 0, "lu": 2, "lh": 2},
                  "002": {"ok": 2, "hand": 0, "of": 2, "fu": 0, "fh": 0, "lu": 2, "lh": 2}},
      f"confirmed: ok = of, each lettered line holds a place ({bxs(CH)})")

# ---- the first 3 added boxes of a page: free, no count moves; the record keeps only the places they used (fx)
for k in range(1, 4):
    res, log = run(task(J, "edit", {"page": "001", "addbox": add(k)}))
    bk = ojson(CH + "bill.json")
    check(res["ok"] and status(CH)["bx"] == st0["bx"] and no_fx(bk) == {**b0, "ended": bk["ended"]} and len(bk["ended"]) == len(b0["ended"]) + k and len(bk["pages"]["001"].get("fx") or []) == k
          and "fx" not in bk["pages"]["002"] and CH + "bill.json" in log and CH + "out/001.png" in log,
          f"added box {k}: free, lettered, no count moves, {k} place(s) used ({res.get('error_code')}, {bk['pages']['001']})")
    check(bxn(CH)["001"] == {"ok": 2, "hand": k, "of": 2 + k, "fu": k, "fh": k, "lu": 2, "lh": 2}
          and add_n(bxs(CH)["001"]) == (1 if k == 3 else 0),
          f"added box {k}: bx {bxs(CH)['001']}, the next added box {'paid (n 1)' if k == 3 else 'free'}")
b1 = ojson(CH + "bill.json")

# ---- the 4th: a paid edit; without its numbers, or with numbers that are not this job's own count: nothing changes
res, log = run(task(J, "edit", {"page": "001", "addbox": add(4)}))
check(res["error_code"] == "quote_needed" and ojson(CH + "bill.json") == b1 and status(CH)["bx"] == st0["bx"]
      and CH + "out/001.png" not in log, f"the 4th added box without extra: quote_needed, nothing changed ({res})")
res, log = run(task(J, "edit", {"page": "001", "addbox": add(4), "extra_ok": {"n": 1}}))
check(res["error_code"] == "bad_task" and ojson(CH + "bill.json") == b1, "the sealed extra_ok without the clear extra: bad_task")
res, log = run(task(J, "edit", {"page": "001", "addbox": add(4)}, extra={"n": 1, "credits": 1}))
check(res["error_code"] == "bad_task" and ojson(CH + "bill.json") == b1, "the clear extra without the sealed extra_ok: bad_task")
res, log = run(paid(J, {"page": "001", "addbox": add(4)}, 1, sealed=2))
check(res["error_code"] == "quote_changed" and ojson(CH + "bill.json") == b1 and status(CH)["bx"] == st0["bx"],
      f"sealed and clear numbers differ: quote_changed ({res})")
res, log = run(paid(J, {"page": "001", "addbox": add(4)}, 2))
check(res["error_code"] == "quote_changed" and ojson(CH + "bill.json") == b1 and CH + "out/001.png" not in log,
      f"2 boxes priced, 1 added: quote_changed ({res})")

# ---- ... and with them: lettered, its ok raised by 1, the box billed; the record keeps the task's mark
t_p = paid(J, {"page": "001", "addbox": add(4)}, 1)
res, log = run(t_p)
st1 = status(CH)
b = ojson(CH + "bill.json")
check(res["ok"] and st1["state"] == "done" and app(st1, "q", "ok", "n") == (5, 5, 5)
      and (b["pages"]["001"]["ok"], b["pages"]["001"]["n"]) == (3, 3)
      and b["pages"]["002"] == b1["pages"]["002"] and pipeline._task_mark(t_p["envelope"]) in b["ended"]
      and b["conf"] == pipeline._task_mark(t_p["envelope"]),
      f"the paid edit: its page lettered, ok 3, n 3, the box billed (q / ok / n 5), its mark kept ({res}, {st1['bx']}, {b['pages']['001']})")
check(bxn(CH)["001"] == {"ok": 3, "hand": 4, "of": 6, "fu": 3, "fh": 3, "lu": 3, "lh": 3} and add_n(bxs(CH)["001"]) == 1
      and b["pages"]["001"]["fx"] == b1["pages"]["001"]["fx"],
      f"the paid edit taken: bx {bxs(CH)['001']} (its ok raised), the next added box paid again")
outs = [i for i, k in enumerate(log) if k == CH + "out/001.png"]
bills = [i for i, k in enumerate(log) if k == CH + "bill.json"]
check(outs and bills and bills[-1] > outs[0], "the record goes after the lettered picture it counts")
res, log = run(t_p)
check(ojson(CH + "bill.json") == b and status(CH)["bx"] == st1["bx"] and not [k for k in log if "/out/" in k or "/trans/" in k],
      f"the paid edit delivered twice: it runs once ({log})")
b2 = b

# ---- an edit that adds nothing but carries numbers: quote_changed; one that adds nothing: free as before
res, log = run(paid(J, {"page": "001", "units": [{"id": 1, "tr": "changed by hand"}]}, 1))
check(res["error_code"] == "quote_changed" and ojson(CH + "bill.json") == b2, f"extra on an edit that adds no box: quote_changed ({res})")
res, log = run(task(J, "edit", {"page": "001", "units": [{"id": 1, "tr": "changed by hand"}]}))
check(res["ok"] and ended(CH, b2) and status(CH)["bx"] == st1["bx"], f"a line changed by hand: free ({res})")
b2 = ojson(CH + "bill.json")

# ---- a kept line set to be lettered beyond the room: paid at once (the free boxes are added boxes only)
res, log = run(task(J, "edit", {"page": "002", "units": [{"id": 3, "keep": False, "tr": "a sound"}]}))
check(res["error_code"] == "quote_needed" and ojson(CH + "bill.json") == b2, f"a kept line set to be lettered, no extra: quote_needed ({res})")
res, log = run(paid(J, {"page": "002", "units": [{"id": 3, "keep": False, "tr": "a sound"}]}, 1))
st2 = status(CH)
b = ojson(CH + "bill.json")
check(res["ok"] and app(st2, "q", "ok", "n") == (6, 6, 6) and (b["pages"]["002"]["ok"], b["pages"]["002"]["n"]) == (3, 3)
      and b["pages"]["001"] == b2["pages"]["001"], f"... with extra 1: billed on its own page only ({res}, {st2['bx']})")
b3 = b

# ---- a paid edit that fails in the core: a finished project stays as it was (nothing billed, its room as it was)
os.environ["FAKE_WORKER_FAIL"] = "typeset"
try:
    res, log = run(paid(J, {"page": "002", "addbox": add(1)}, 1))
    r_free = res
    res, log = run(task(J, "edit", {"page": "002", "addbox": add(1)}))
finally:
    os.environ.pop("FAKE_WORKER_FAIL", None)
check(r_free["error_code"] == "quote_changed", f"(page 002 has its free boxes: extra on its 1st added box is quote_changed, {r_free})")
st3 = status(CH)
check(not res["ok"] and st3["state"] == "done" and st3["bx"] == st2["bx"] and ended(CH, b3),
      f"a free added box whose lettering fails: the project as it was, its free box not used ({res}, {st3['bx']})")
for k in range(1, 4):
    run(task(J, "edit", {"page": "002", "addbox": add(k)}))
b4 = ojson(CH + "bill.json")
bx4 = bxs(CH)
os.environ["FAKE_WORKER_FAIL"] = "typeset"
try:
    res, log = run(paid(J, {"page": "002", "addbox": add(4)}, 1))
finally:
    os.environ.pop("FAKE_WORKER_FAIL", None)
check(not res["ok"] and status(CH)["state"] == "done" and status(CH)["bx"] == st2["bx"] and ended(CH, b4),
      f"a paid edit whose lettering fails: nothing billed, ok as it was ({res}, {b4['pages']['002']})")
check(bxs(CH) == bx4 and {**bx4["002"], "fh": len(bx4["002"]["fh"]), "lh": len(bx4["002"]["lh"])}
      == {"ok": 3, "hand": 3, "of": 6, "fu": 3, "fh": 3, "lu": 3, "lh": 3}
      and add_n(bx4["002"]) == 1,
      f"... and the sealed detail's bx as it was: the page asks the same n again ({bxs(CH)['002']}, before {bx4['002']})")
# the same, after a progress write of the detail (its numbers counted from the task's files: the added box the store
# never got): the detail as it was pulled goes back with its own numbers (_kept_done), not the task's
orig_close, seen = pipeline._Progress.close, {}


def close_after_detail(self):
    d = pipeline.detail_of(self.sess, self.run.job)
    self.run.push_detail(d)   # (a progress write of the detail just before the end)
    seen.update(bx={p["name"]: p.get("bx") for p in d["pages"]}, store=bxs(CH))
    return orig_close(self)


pipeline._Progress.close = close_after_detail
os.environ["FAKE_WORKER_FAIL"] = "typeset"
try:
    res, log = run(paid(J, {"page": "002", "addbox": add(4)}, 1))
finally:
    os.environ.pop("FAKE_WORKER_FAIL", None)
    pipeline._Progress.close = orig_close
want_seen = {"ok": 3, "hand": 4, "of": 7, "fu": 3, "fh": bx4["002"]["fh"],   # (the 4th added box holds no place)
             "lu": 3, "lh": bx4["002"]["lh"]}
check(seen.get("store", {}).get("002") == want_seen and seen["bx"]["002"] == want_seen,
      f"(set-up: the progress detail counts the added box the store never got: {seen})")
check(not res["ok"] and ended(CH, b4, 2) and bxs(CH) == bx4,
      f"... the detail put back after it has the pulled numbers, not the task's ({res.get('error_code')}, {bxs(CH)['002']})")
res, log = run(paid(J, {"page": "002", "addbox": add(4)}, 1))
b = ojson(CH + "bill.json")
check(res["ok"] and app(status(CH), "n") == (7,) and (b["pages"]["002"]["ok"], b["pages"]["002"]["n"]) == (4, 4),
      f"... and asked again: taken ({res}, {b['pages']['002']})")

# ---- a page that waits for its quote takes no paid edit; a multi-page edit / a redo never pays
J2 = "20261210-230200_abcdef"
CH2 = f"ch/{U}/{J2}/"
upload(J2, 2)
run(task(J2, "start", {"title": ""}, options=OPTS))
run(task(J2, "edit", {"page": "002", "page_action": "hide"}))
run(task(J2, "continue", {"quote_ok": {"n": 2, "a": 0}}, quote={"n": 2, "a": 0, "credits": 2}))
run(task(J2, "edit", {"page": "002", "page_action": "show"}))
sw = status(CH2)
check(sw["state"] == "awaiting" and sw["note_code"] == "quote" and app(sw, "q", "ok", "n") == (4, 2, 2), f"(page 002 shown again waits for its quote, {sw['bx']})")
res, log = run(paid(J2, {"page": "002", "addbox": add(1)}, 1))
check(res["error_code"] == "quote_needed" and status(CH2)["bx"] == sw["bx"], f"a page that waits for its quote: quote_needed, extra or not ({res})")
res, log = run(paid(J2, {"page": "001", "units": [{"id": 3, "keep": False, "tr": "a sound"}]}, 1))
b = ojson(CH2 + "bill.json")
check(res["ok"] and b["pages"]["001"]["ok"] == 3 and b["pages"]["001"]["n"] == 3 and status(CH2)["state"] == "awaiting"
      and app(status(CH2), "q", "ok", "n") == (5, 3, 3), f"another, lettered page of it takes one; the project still waits ({res}, {status(CH2)['bx']})")
b = ojson(CH2 + "bill.json")
res, log = run(task(J2, "edit", {"edits": [{"page": "001", "units": [{"id": 1, "tr": "by hand"}]}]}))
check(res["error_code"] == "" and ended(CH2, b), f"a multi-page edit (line texts only): free, nothing moves ({res})")
b = ojson(CH2 + "bill.json")
res, log = run(paid(J2, {"page": "001", "units": [{"id": 1, "tr": "by hand again"}]}, 1))
check(res["error_code"] == "quote_changed" and ojson(CH2 + "bill.json") == b, f"extra on a line text edit: quote_changed ({res})")

# ---- the record's own rules on made-up numbers: a stand-in for the run and the page counts
SR = os.path.join(root, "stand")
os.makedirs(SR, exist_ok=True)


class Stand:
    def __init__(self, stored=True, sent=None):
        self.root, self.lock, self.pushed, self.st, self.se = SR, threading.Lock(), [], stored, sent

    def stored(self, rel):
        return self.st if not callable(self.st) else self.st(rel)

    def made_here(self, rel):   # (None: every stored picture was written by this task)
        return self.stored(rel) if self.se is None else self.se

    def present(self, rel):
        return True

    def push(self, rels):
        self.pushed += rels


def pc(of, lettered=None, art=0, read=True, hand=0):
    return {"read": read, "tr": True, "drawn": True, "of": of, "hand": hand, "signs": 0,
            "lettered": of if lettered is None else lettered, "slet": 0, "art": art, "hidden": False}


def bill(extra=0, pages=None, conf="", ended=(), action="edit", stored=True, sent=None):
    t = {"action": action, "envelope": {"ct": os.urandom(6).hex()}, **({"extra": {"n": extra, "credits": 1}} if extra else {})}
    b = pipeline._Bill(Stand(stored, sent), cfg, t)
    b.loaded = True
    b.rec = {"v": 2, "pages": {p: {**pipeline.BX_PAGE, **r} for p, r in (pages or {}).items()}, "conf": conf, "ended": list(ended)}
    b.first_rec = copy.deepcopy(b.rec)   # (load() keeps it: what this task found)
    b.dirty = False
    return b


def gate(b, fields, now, after=None):
    b.now = lambda edits=None: (after if edits and after is not None else now)
    try:
        b.edit_gate("edit", fields)
        return "ok"
    except pipeline.TaskError as e:
        return e.code


P1 = {"001": {"rd": 1, "ok": 2, "n": 2}}
U3 = {"page": "001", "units": [{"id": 3, "keep": False}, {"id": 4, "keep": False}]}
for n, want in ((0, "quote_needed"), (1, "quote_changed"), (3, "quote_changed")):
    b = bill(n, P1)
    check(gate(b, U3, {"001": pc(2)}, {"001": pc(4)}) == want and b.rec["pages"]["001"]["ok"] == 2 and b.took is None,
          f"two boxes beyond the room, extra {n}: {want}, nothing raised")
b = bill(2, P1)
check(gate(b, U3, {"001": pc(2)}, {"001": pc(4)}) == "ok" and b.rec["pages"]["001"]["ok"] == 4 and b.paid == {"page": "001", "base": 2, "more": 2}
      and b.letters and b.rec["conf"] == b.mark and b.took == ("001", 2, ""), "two boxes beyond the room with extra 2: ok 4, paid")
b = bill(2, P1)
check(gate(b, U3, {"001": {**pc(2), "hidden": True}}, {"001": {**pc(4), "hidden": True}}) == "quote_needed"
      and b.rec["pages"]["001"]["ok"] == 2 and b.took is None and b.paid is None,
      "a hidden page takes no paid edit, extra or not (billed nothing hidden: shown again, it waits for its quote)")
b = bill(2, P1)
check(gate(b, U3, {"001": pc(1)}, {"001": pc(3)}) == "quote_changed", "boxes taken away before refill the room first (o = 1, not 2)")
b = bill(1, P1)
check(gate(b, U3, {"001": pc(3)}, {"001": pc(4)}) == "quote_needed", "a page with boxes beyond its room already: quote_needed")
b = bill(1, P1)
check(gate(b, U3, {"001": pc(5, hand=3)}, {"001": pc(6, hand=3)}) == "ok" and b.rec["pages"]["001"]["ok"] == 3,
      "3 added boxes in the room (free), a kept line beyond it: paid")
for hand, n, want in ((0, 0, "ok"), (2, 0, "ok"), (3, 0, "quote_needed"), (3, 1, "ok"), (2, 1, "quote_changed"), (4, 1, "ok")):
    paid4 = max(0, hand - 3)   # (an added box beyond the free ones was paid: ok raised)
    b = bill(n, {"001": {"rd": 1, "ok": 2 + paid4, "n": 2 + paid4}})
    got = gate(b, {"page": "001", "addbox": add(1)}, {"001": pc(2 + hand, hand=hand)})
    check(got == want and b.rec["pages"]["001"]["ok"] == 2 + paid4 + (want == "ok" and n == 1),
          f"an added box with {hand} added before, extra {n}: {want} ({got})")
b = bill(0, P1)
check(gate(b, {"page": "001", "addbox": add(1)}, {"001": pc(1)}) == "ok" and b.took is None and not b.credit,
      "an added box that refills a box taken away: inside the room, nothing taken")
b = bill(0, P1)
check(gate(b, {"page": "001", "units": [{"id": 9, "remove": True}, {"id": 3, "keep": False}]}, {"001": pc(5, hand=3)},
           {"001": pc(5, hand=2)}) == "quote_needed",
      "an added box taken away and a kept line lettered in one edit: a price, as in two edits (the free places are for "
      "added boxes; the room is the one the edit leaves, never the boxes the page had)")
b = bill(0, {"001": {"rd": 1, "ok": 2, "n": 2}, "002": {"rd": 1, "ok": 2, "n": 2}})
check(gate(b, {"edits": [{"page": "001", "units": []}, {"page": "002", "units": []}]}, {"001": pc(2), "002": pc(3, hand=1)}) == "ok"
      and b.paid is None and b.took is None and b.held("j", ["001", "002"]) == set(),
      "a multi-page edit takes no room and pays nothing; the room counts the added boxes (held: none)")
b.now = lambda edits=None: {"001": pc(3), "002": pc(4, hand=1)}
check(b.held("j", ["001", "002"]) == {"001", "002"}, "the core holds back every page beyond its room (an edit / redo that would add one)")
b = bill(0, P1, action="redo")
b.now = lambda edits=None: {"001": pc(2)}
b.edit_gate("redo", {"page": "001", "what": "translate"})
check(b.took is None and b.paid is None and not b.credit, "a redo: no room taken, never paid")
b = bill(1, P1)
b.twice = True
check(gate(b, U3, {"001": pc(2)}, {"001": pc(9)}) == "ok" and b.paid is None, "a task that ended before: no gate (it runs nothing)")
b = bill(1, {"001": {"rd": 1, "ok": 3, "n": 3}})
b.rec["conf"] = b.mark
check(gate(b, U3, {"001": pc(3)}, {"001": pc(9)}) == "ok" and b.paid == {"page": "001", "base": 3, "more": 0} and b.letters
      and b.took is None, "a paid edit whose count reached the store before its container was cut off: it goes on")
b = bill(1, {"001": {"rd": 1, "ok": 3, "n": 3}})
b.rec["conf"] = b.mark_was
check(b.mark_was and b.mark_was != b.mark and gate(b, U3, {"001": pc(3)}, {"001": pc(9)}) == "ok" and b.paid == {"page": "001", "base": 3, "more": 0},
      "… also when the release before this one had taken it (its mark had another form)")
b = bill(0, P1)
b.rec["ended"] = ["another", b.mark_was]
check(b.seen_before() and b.twice, "a task that ended in the release before runs nothing when it comes again")
b = bill(0, P1)
b.rec["ended"], b.rec["conf"] = ["another"], ""
check(not b.seen_before() and not b._confirmed(), "… every other task runs")
quote = {"n": 1, "a": 0, "credits": 1}
b = bill(0, {"001": {"rd": 1, "ok": 2, "n": 2}}, action="continue")
b.rec["conf"] = b.mark_was
b.now = lambda edits=None: {"001": pc(3)}
b.confirm(quote, {"state": "failed", "note_code": ""})
check(b.rec["pages"]["001"]["ok"] == 2, "a confirm the release before had taken: the run goes on, nothing is confirmed a second time")
b = bill(0, {"001": {"rd": 1, "ok": 2, "n": 2}}, action="continue")
b.now = lambda edits=None: {"001": pc(3)}
try:
    b.confirm(quote, {"state": "failed", "note_code": ""})
    check(False, "… any other confirm of a project that waits for none is refused")
except pipeline.TaskError as e:
    check(e.code == "quote_changed", f"… any other confirm of a project that waits for none is refused ({e.code})")
t = bill(0, {"001": {"rd": 1, "ok": 2, "n": 2}}).totals({"001": pc(6, hand=4)})
check(t["q"]["app"] == 3, f"the quote: added boxes beyond the free ones are billed (q 3 = 2 + 1, {t['q']})")

# _box_page: the count as the edit leaves it (➖ an added box taken away is no box and no added box; a kept line set
# to be lettered is one)
BR = os.path.join(root, "boxpage")
for d in ("layout", "trans", "clean"):
    os.makedirs(os.path.join(BR, d), exist_ok=True)
with open(os.path.join(BR, "layout", "001.json"), "w", encoding="utf-8") as f:
    json.dump({"units": [{"id": 1, "src": "a", "bubble": 0}, {"id": 2, "src": "b", "bubble": 1},
                         {"id": 9, "src": "c", "hand": True, "box": [1, 1, 9, 9]}]}, f)
with open(os.path.join(BR, "trans", "001.json"), "w", encoding="utf-8") as f:
    json.dump({"units": {"1": {"keep": False}, "2": {"keep": True}, "9": {"keep": False}}}, f)
open(os.path.join(BR, "clean", "001.png"), "wb").close()
c0 = pipeline._box_page(BR, {"options": {}}, "001", False)
c1 = pipeline._box_page(BR, {"options": {}}, "001", False, [{"id": 9, "remove": True}, {"id": 2, "keep": False}])
check((c0["of"], c0["hand"]) == (2, 1) and (c1["of"], c1["hand"]) == (2, 0),
      f"_box_page: an added box the edit takes away counts neither as a box nor as an added one ({c0}, {c1})")

# _count: its page only, at most base + extra, no art; hn / ha count what Hy4 billed
b = bill(1, {"001": {"rd": 1, "ok": 5, "n": 2, "a": 1, "oka": 2}, "002": {"rd": 1, "ok": 2, "n": 1}})
b.paid, b.letters = {"page": "001", "base": 2, "more": 1}, True
b._count("001", {**pc(5, art=2), "slet": 1})
b._count("002", pc(2))
r = b.rec["pages"]
check((r["001"]["n"], r["001"]["a"], r["002"]["n"]) == (3, 1, 1) and r["001"]["ds"] == 1,
      f"a paid edit bills at most base + extra on its own page, art flat (a sign it letters for the first time: no art, {r})")
b = bill(0, {"001": {"rd": 1, "ok": 4, "n": 2, "hn": 2, "a": 0, "oka": 2}}, action="continue")
b.letters, b.hy4 = True, False
b._count("001", {**pc(4, art=1), "slet": 1})
r = b.rec["pages"]["001"]
check((r["n"], r["hn"], r["a"], r["ha"]) == (4, 2, 1, 0), f"after the switch: the new boxes are this app's, Hy4's 2 stay ({r})")
b.hy4 = True
b.rec["pages"]["001"]["ok"] = 6
b._count("001", {**pc(6, art=2), "slet": 2})
r = b.rec["pages"]["001"]
check((r["n"], r["hn"], r["a"], r["ha"]) == (6, 4, 2, 1), f"under Hy4: the boxes and art billed now count as Hy4's ({r})")
t = b.totals({})
check(t["hy4"]["n"] == 4 and t["hy4"]["a"] == 1 and t["n"]["app"] == 6, f"bx.hy4 sums hn / ha ({t['hy4']})")

# _settle_took: room only for the boxes billed
b = bill(2, P1)
gate(b, U3, {"001": pc(2)}, {"001": pc(4)})
b.now = lambda edits=None: {"001": pc(4, lettered=3)}
b.close("done")
r = b.rec["pages"]["001"]
check((r["ok"], r["n"]) == (3, 3) and b.rec["conf"] == b.mark and b.mark in b.rec["ended"],
      f"a paid edit that lettered 1 of its 2 boxes: ok 3 (the other waits for a quote), n 3 ({r})")
b = bill(2, P1)
gate(b, U3, {"001": pc(2)}, {"001": pc(4)})
b.now = lambda edits=None: {"001": pc(4, lettered=2)}
b.close("stopped")
r = b.rec["pages"]["001"]
check((r["ok"], r["n"]) == (2, 2) and b.rec["conf"] == "" and b.mark in b.rec["ended"], f"a paid edit stopped before its page was counted: ok back ({r})")
b = bill(0, P1)
gate(b, {"page": "001", "addbox": add(1)}, {"001": pc(2)})
b.now = lambda edits=None: {"001": pc(3, hand=1)}
rec0 = copy.deepcopy(b.rec)
b.close("done")
check(b.rec == {**rec0, "ended": [b.mark]} and not b.dirty and b.run.pushed == [], "a free added box: close leaves its mark in the record, nothing else")

# the record: v 1 (hn a flag) is read as v 2 (hn / ha counts)
with open(os.path.join(SR, "bill.json"), "w", encoding="utf-8") as f:
    json.dump({"v": 1, "pages": {"001": {"rd": 1, "h": 1, "ok": 4, "oka": 2, "n": 4, "a": 2, "ds": 2, "hn": 1, "f": 0},
                                 "002": {"rd": 1, "ok": 2, "n": 2, "a": 1, "hn": 0}}, "conf": "c", "ended": ["m"]}, f)
b = pipeline._Bill(Stand(), cfg, {"action": "edit"})
b.load()
r = b.rec["pages"]
check(b.rec["v"] == 2 and (r["001"]["hn"], r["001"]["ha"]) == (4, 2) and "fr" not in r["001"] and (r["002"]["hn"], r["002"]["ha"]) == (0, 0)
      and b.rec["conf"] == "c", f"a v 1 record: its flag hn becomes the counts ({r})")
with open(os.path.join(SR, "bill.json"), "w", encoding="utf-8") as f:
    json.dump({"v": 2, "pages": {"001": {"rd": 1, "ok": 2, "n": 2, "a": 1, "hn": 9, "ha": 9}}, "conf": "", "ended": []}, f)
b.load()
r = b.rec["pages"]["001"]
check((r["hn"], r["ha"]) == (2, 1), f"hn / ha never above n / a ({r})")
with open(os.path.join(SR, "bill.json"), "w", encoding="utf-8") as f:
    json.dump({"v": 3, "pages": {"001": {"ok": 2}}}, f)
b = pipeline._Bill(Stand(), cfg, {"action": "edit"})
b.load()
check(b.rec["pages"] == {}, "another record version: not the project's (empty)")

# ---- H1: the free added boxes are the first lettered ones; a free box never stands in for a box not lettered
U1 = {"page": "001", "units": [{"id": 3, "keep": False}]}
for hand in (0, 3):
    b = bill(1, P1)
    g = gate(b, U1, {"001": pc(2 + hand, hand=hand)}, {"001": pc(3 + hand, hand=hand)})
    b.now = lambda edits=None, h=hand: {"001": {**pc(3 + h, lettered=2 + h, hand=h), "hlet": h}}   # (the paid line: not lettered)
    b.close("done")
    r = b.rec["pages"]["001"]
    check(g == "ok" and (r["ok"], r["n"]) == (2, 2) and b.rec["conf"] == "",
          f"H1: a paid line left unlettered, {hand} lettered free boxes on its page: not billed, ok and conf back ({r})")
b = bill(0, {"001": {"rd": 1, "ok": 5, "n": 4}}, action="continue")
b.letters = True
b._count("001", {**pc(8, lettered=7, hand=3), "hlet": 3})
check(b.rec["pages"]["001"]["n"] == 4, f"H1: a confirmed box with an empty line stays unbilled beside 3 lettered free boxes ({b.rec['pages']['001']})")
b._count("001", {**pc(8, lettered=7, hand=3), "hlet": 2})
check(b.rec["pages"]["001"]["n"] == 5, f"H1: a free box not lettered never lowers the billed ones (n 5, {b.rec['pages']['001']})")
b = bill(0, {"001": {"rd": 1, "ok": 5, "n": 4}}, action="continue")
b.letters = True
b._count("001", pc(8, lettered=7, hand=3))
check(b.rec["pages"]["001"]["n"] == 4, "H1: counts without hlet take every added box as lettered (the person's way)")
for d in ("layout", "trans", "clean", "out"):
    os.makedirs(os.path.join(BR, "h1", d), exist_ok=True)
with open(os.path.join(BR, "h1", "layout", "001.json"), "w", encoding="utf-8") as f:
    json.dump({"units": [{"id": 1, "src": "a", "bubble": 0}, {"id": 2, "src": "b", "bubble": 1},
                         {"id": 8, "src": "c", "hand": True, "box": [1, 1, 9, 9]},
                         {"id": 9, "src": "d", "hand": True, "box": [1, 1, 9, 9]}]}, f)
with open(os.path.join(BR, "h1", "trans", "001.json"), "w", encoding="utf-8") as f:
    json.dump({"units": {"1": {"keep": False, "tr": "x"}, "2": {"keep": False, "tr": ""},
                         "8": {"keep": False, "tr": "y"}, "9": {"keep": False, "tr": ""}}}, f)
for d in ("clean", "out"):
    open(os.path.join(BR, "h1", d, "001.png"), "wb").close()
c = pipeline._box_page(os.path.join(BR, "h1"), {"options": {}}, "001", False)
check((c["of"], c["hand"], c["lettered"], c["hlet"]) == (4, 2, 2, 1), f"_box_page: hlet = the lettered added boxes ({c})")

# ---- H2 (made-up): a paid edit counts its page only once this task lettered it again (made_here)
for sent, want in ((False, (2, 2, False)), (True, (3, 3, True))):
    b = bill(1, P1, sent=sent)
    gate(b, U1, {"001": pc(2)}, {"001": pc(3)})
    b.now = lambda edits=None: {"001": pc(3)}
    b.close("failed", "internal")
    r = b.rec["pages"]["001"]
    check((r["ok"], r["n"], b.rec["conf"] == b.mark) == want,
          f"H2: the paid page's picture {'written by this task' if sent else 'as pulled (stored, not written again)'}: ok / n / conf {want} ({r})")

# ---- H3: a paid edit delivered again after its count reached the store bills nothing more
b = bill(1, {"001": {"rd": 1, "ok": 4, "n": 3}})
b.rec["conf"] = b.mark
gate(b, {"page": "001", "addbox": add(4)}, {"001": pc(4)})
b.now = lambda edits=None: {"001": pc(4, lettered=4)}   # (the box the first try left unlettered has its line now)
b.close("done")
check(b.rec["pages"]["001"]["n"] == 3 and b.paid == {"page": "001", "base": 3, "more": 0},
      f"H3: the second delivery is capped at the stored n ({b.rec['pages']['001']}, {b.paid})")

# ---- H1, the real pipeline: 3 lettered free boxes, a paid kept line whose line letters nothing (a bare tag)
EMPTY = next((s for lab in sorted(translate.langs.all_labels(), key=len) for s in ("[" + lab + "]", "<" + lab + ">")
              if translate.strip_tag(s) == ""), None)
check(EMPTY is not None, "(a line that is only a label tag letters nothing)")
J4 = "20261211-080100_abcdef"
CH4 = f"ch/{U}/{J4}/"
upload(J4, 2)
run(task(J4, "start", {"title": ""}, options=OPTS))
run(task(J4, "continue", {"quote_ok": {"n": 4, "a": 0}}, quote={"n": 4, "a": 0, "credits": 4}))
for k in range(1, 4):
    run(task(J4, "edit", {"page": "002", "addbox": add(k)}))
b6 = ojson(CH4 + "bill.json")
res, log = run(paid(J4, {"page": "002", "units": [{"id": 3, "keep": False, "tr": EMPTY}]}, 1))
b = ojson(CH4 + "bill.json")
check(res["ok"] and b["pages"]["002"] == b6["pages"]["002"] and b["conf"] == b6["conf"],
      f"H1 real: a paid kept line that letters nothing beside 3 lettered free boxes: not billed, ok and conf back ({res}, {b['pages']['002']})")


# ---- H2, the real pipeline: a container cut (a BaseException) at the paid edit's re-lettering. The old picture
# shows none of the box: nothing billed, the stale picture leaves the store (as the core does for a failed lettering),
# and ▶ Continue does not end done without drawing it (it waits for the box's quote; confirmed, it letters and bills it)
class Cut(BaseException):
    pass


J3 = "20261211-080000_abcdef"
CH3 = f"ch/{U}/{J3}/"
upload(J3, 2)
run(task(J3, "start", {"title": ""}, options=OPTS))
run(task(J3, "continue", {"quote_ok": {"n": 4, "a": 0}}, quote={"n": 4, "a": 0, "credits": 4}))
for k in range(1, 4):
    run(task(J3, "edit", {"page": "001", "addbox": add(k)}))
b5 = ojson(CH3 + "bill.json")
orig_worker = core_jobs.Jobs._worker


def cut_worker(self, jid, cmd, pages, state, **kw):
    if cmd == "typeset":
        raise Cut("the container is cut before the page is lettered again")
    return orig_worker(self, jid, cmd, pages, state, **kw)


core_jobs.Jobs._worker = cut_worker
cut = False
try:
    run(paid(J3, {"page": "001", "addbox": add(4)}, 1))
except Cut:
    cut = True
finally:
    core_jobs.Jobs._worker = orig_worker
b = ojson(CH3 + "bill.json")
st = status(CH3)
check(cut and b["pages"]["001"] == b5["pages"]["001"] and b["conf"] == b5["conf"] and st["state"] == "failed"
      and CH3 + "out/001.png" not in keys(CH3) and CH3 + "out/002.png" in keys(CH3),
      f"H2 real: cut at the re-lettering: nothing billed, ok / conf as before, the stale picture out of the store ({b['pages']['001']}, {st['state']})")
res, log = run(task(J3, "continue", {}))
st = status(CH3)
check(st["state"] == "awaiting" and st["note_code"] == "quote" and ojson(CH3 + "bill.json")["pages"]["001"] == b5["pages"]["001"]
      and CH3 + "out/001.png" not in keys(CH3), f"H2 real: a plain ▶ Continue then waits for the box's quote, not done ({res}, {st['bx']})")
qn, qa = st["bx"]["q"]["app"], st["bx"]["qa"]["app"]
res, log = run(task(J3, "continue", {"quote_ok": {"n": qn, "a": qa}}, quote={"n": qn, "a": qa, "credits": 1}))
b = ojson(CH3 + "bill.json")
check(res["ok"] and status(CH3)["state"] == "done" and CH3 + "out/001.png" in keys(CH3)
      and (b["pages"]["001"]["ok"], b["pages"]["001"]["n"]) == (3, 3),
      f"H2 real: ... confirmed, the page is lettered with its box and the box billed ({res}, {b['pages']['001']})")

# drop_stale: only a pulled picture beside lines this task changed, and not a page the core marked to letter again
DS = os.path.join(root, "stale")
for d in ("out", "trans"):
    os.makedirs(os.path.join(DS, d), exist_ok=True)
for p in ("001", "002", "003", "004", "005"):
    for rel, data in ((f"out/{p}.png", b"old"), (f"out/{p}_fit.json", b"{}"), (f"trans/{p}.json", b"{}")):
        with open(os.path.join(DS, rel), "wb") as f:
            f.write(data)
with open(os.path.join(DS, "job.json"), "w", encoding="utf-8") as f:
    json.dump({"redo": [{"page": "004", "what": "letter"}]}, f)
rs = pipeline._Run.__new__(pipeline._Run)
rs.root, rs.sent, rs.gone, rs.whole = DS, {}, set(), False
rs.base = {rel: r2sync.walk(DS)[rel] + (r2sync.digest(os.path.join(DS, rel)),) for rel in r2sync.walk(DS)}
time.sleep(0.01)
for rel, data in (("trans/001.json", b'{"a": 1}'), ("trans/002.json", b'{"a": 1}'), ("out/002.png", b"new"),
                  ("trans/003.json", b"{}"), ("trans/004.json", b'{"a": 1}'), ("trans/005.json", b'{"a": 1}'),
                  ("out/005.png", b"old")):
    with open(os.path.join(DS, rel), "wb") as f:
        f.write(data)
gone = rs.drop_stale()
left = set(r2sync.walk(DS))
check(gone == ["001"] and "out/001.png" not in left and "out/001_fit.json" not in left
      and {"out/002.png", "out/003.png", "out/004.png", "out/004_fit.json", "out/005.png"} <= left,
      f"drop_stale: new lines beside the pulled picture only (written again, even to the same bytes / lines of the same "
      f"bytes / marked to letter again: kept) ({gone})")
rs.sent = {}
check(not rs.made_here("out/003.png") and rs.made_here("out/005.png") and not rs.made_here("out/002.png")
      and not rs.made_here("out/001.png"),
      "made_here: written by this task and the store holds it (the same bytes as pulled); untouched, or new bytes not sent: no")

fake.stop()
check.done()
