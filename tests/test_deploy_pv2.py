# SPDX-License-Identifier: AGPL-3.0-only
"""Pricing v2 in deploy/pipeline.py (CONTRACT §5.2 "The box rule", price list v 2): a task of a v 2 project has `bx` 2;
a further run (a continue with `again` 1) counts its fixed setup once it letters a page; a fix (an edit or a redo that
letters pages already lettered) needs the clear `fix` {p, b, credits} and the sealed `fix_ok` {p, b}, equal to each
other and at least this job's own count (quote_needed without them, quote_changed otherwise, nothing changed), and is
counted once at its end (the status's bx.fix {r, p, b}, the record's fix; the task's mark in ended): never twice, never
when it failed or lettered nothing. Free: a page action, the style note, an added box with a free place, ↶ / ↷ of any
step (from its saved page, or lettered on the service's own cost where it has none). An edit that changes nothing
of a lettered page letters and counts nothing, its fix's hold comes back. Made-up pages;
no model, no GPU, no network.
Usage: <python> tests/test_deploy_pv2.py"""
import json
import os
import sys
import time

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..")))
from tests.fake_llm import Check, FakeLLM, make_cfg, page_png, tmp_root  # noqa: E402
from transapp import headless  # noqa: E402
from deploy import crypt, pipeline, r2sync  # noqa: E402
from tests import status_seen  # noqa: E402

status_seen.install()   # (every status.json written is checked by verify_stored at the end)

check = Check()
root = tmp_root("deploy_pv2_")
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


def ojson(key):
    parts = key.split("/", 3)
    return json.loads(crypt.decrypt_bytes(CKS[parts[2]], raw(key), parts[2], parts[3]))


def factory(cfg_t, user, on_event, log):
    return headless.Session(cfg_t, user=user, on_event=on_event, log=quiet)


def task(job, action, fields=None, bx=2, **extra):
    ck = CKS.setdefault(job, os.urandom(32))
    env = crypt.seal_task(PUB, ck, U, job, action, fields or {}, None)
    return {"user": U, "job": job, "action": action, "envelope": env, "arrived": int(time.time()), "bx": bx, **extra}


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


def fixc(ch):
    return status(ch)["bx"].get("fix")


def refused(fn, code="bad_task"):
    try:
        fn()
    except pipeline.TaskError as e:
        return e.code == code
    return False


def fix(job, fields, p, b, action="edit", sealed=None, credits=None, **extra):
    return task(job, action, {**fields, "fix_ok": sealed or {"p": p, "b": b}},
                fix={"p": p, "b": b, "credits": 40 + 3 * p + 2 * b if credits is None else credits}, **extra)


def add(k):
    return {"box": [10 + 5 * k, 10, 80, 80], "tr": f"added {k}"}


# ---- the pure parts: bx 2, again, the clear `fix`, the sealed `fix_ok`
J0 = "20261212-030000_abcdef"
t_f = task(J0, "edit", {"page": "001", "units": []}, fix={"p": 1, "b": 2, "credits": 47})
ok = pipeline.check_task(t_f)
check(ok["bx"] == 2 and ok["fix"] == {"p": 1, "b": 2, "credits": 47}, "check_task takes bx 2 and an edit's fix")
check(pipeline.check_task(task(J0, "redo", {"page": "001", "what": "translate"}, fix={"p": 1, "b": 2, "credits": 47}))["fix"]
      == {"p": 1, "b": 2, "credits": 47}, "... and a redo's fix")
check(pipeline.check_task(task(J0, "continue", {}, again=1)).get("again") == 1, "a continue of a v 2 project takes again 1")
check(all(refused(lambda t=t: pipeline.check_task(t)) for t in (
    task(J0, "continue", {}, fix={"p": 1, "b": 2, "credits": 47}),
    task(J0, "start", {"title": ""}, fix={"p": 1, "b": 2, "credits": 47}),
    task(J0, "edit", {"page": "001", "units": []}, bx=1, fix={"p": 1, "b": 2, "credits": 47}),
    task(J0, "continue", {}, bx=1, again=1),
    task(J0, "edit", {"page": "001", "units": []}, again=1),
    task(J0, "continue", {}, again=2),
    task(J0, "continue", {}, again=True))),
    "fix only with an edit / redo of bx 2, again only 1 with a continue of bx 2")
check(all(refused(lambda f=f: pipeline.check_task({**t_f, "fix": f})) for f in (
    {"p": 1, "b": 2}, {"p": 1, "credits": 3}, {"p": -1, "b": 0, "credits": 37}, {"p": 1.5, "b": 0, "credits": 1},
    {"p": True, "b": 0, "credits": 1}, {"p": 1, "b": 2, "credits": 47, "x": 1}, [1, 2, 47], "x")),
    "fix is exactly p, b and credits, whole numbers")
check("fix_ok" in pipeline.PLAIN_FIELDS and refused(lambda: pipeline.check_task({**t_f, "fix_ok": {"p": 1, "b": 2}}), "plain_fields"),
      "fix_ok never travels in the clear task")
cf = pipeline.check_fields
check(cf("edit", {"page": "001", "units": [{"id": 1, "tr": "x"}], "fix_ok": {"p": 1, "b": 2}}).get("fix_ok") == {"p": 1, "b": 2}
      and cf("edit", {"page": "001", "history": "undo", "fix_ok": {"p": 1, "b": 0}}).get("history") == "undo"
      and "addbox" in cf("edit", {"page": "001", "addbox": add(0), "extra_ok": {"n": 1}, "fix_ok": {"p": 1, "b": 3}})
      and "edits" in cf("edit", {"edits": [{"page": "001", "units": [{"id": 1, "tr": "x"}]}], "fix_ok": {"p": 1, "b": 0}})
      and "letter" in cf("edit", {"letter": {"pages": [{"page": "001", "lines": [{"id": 1, "tr": "x"}]}]},
                                  "fix_ok": {"p": 0, "b": 0}})
      and cf("redo", {"page": "001", "what": "translate", "fix_ok": {"p": 1, "b": 2}}).get("fix_ok") == {"p": 1, "b": 2},
      "check_fields takes fix_ok beside every kind of fix (each kind's own check sees its fields alone)")
check(all(refused(lambda a=a, f=f: cf(a, f)) for a, f in (
    ("continue", {"fix_ok": {"p": 1, "b": 2}}),
    ("start", {"title": "", "fix_ok": {"p": 1, "b": 2}}),
    ("edit", {"page": "001", "units": [{"id": 1, "tr": "x"}], "fix_ok": {"p": 1}}),
    ("edit", {"page": "001", "units": [{"id": 1, "tr": "x"}], "fix_ok": {"p": 1, "b": -2}}),
    ("edit", {"page": "001", "units": [{"id": 1, "tr": "x"}], "fix_ok": 3}))),
    "fix_ok anywhere else, or not {p, b} whole numbers: refused")

# ---- a lettered project of list 2 (2 pages, 2 text boxes each)
J = "20261212-030100_abcdef"
CH = f"ch/{U}/{J}/"
upload(J, 2)
run(task(J, "start", {"title": ""}, options=OPTS))
res, log = run(task(J, "continue", {"quote_ok": {"n": 4, "a": 0}}, quote={"n": 4, "a": 0, "credits": 8}))
st0 = status(CH)
b0 = ojson(CH + "bill.json")
check(res["ok"] and st0["state"] == "done" and st0["bx"]["n"]["app"] == 4 and "fix" not in st0["bx"] and "fix" not in b0,
      f"(lettered under list 2: the first job counts no fix, {st0['bx']})")
U1 = {"page": "001", "units": [{"id": 1, "tr": "changed by hand"}]}

# ---- a fix without its numbers, or with numbers that are not this job's own count: nothing changes
res, log = run(task(J, "edit", U1))
check(res["error_code"] == "quote_needed" and ojson(CH + "bill.json") == b0 and status(CH)["bx"] == st0["bx"]
      and CH + "out/001.png" not in log, f"new wording on a lettered page without fix: quote_needed, nothing changed ({res})")
res, log = run(task(J, "edit", {**U1, "fix_ok": {"p": 1, "b": 2}}))
check(res["error_code"] == "bad_task" and ojson(CH + "bill.json") == b0, "the sealed fix_ok without the clear fix: bad_task")
res, log = run(task(J, "edit", U1, fix={"p": 1, "b": 2, "credits": 47}))
check(res["error_code"] == "bad_task" and ojson(CH + "bill.json") == b0, "the clear fix without the sealed fix_ok: bad_task")
res, log = run(fix(J, U1, 1, 2, sealed={"p": 1, "b": 3}))
check(res["error_code"] == "quote_changed" and ojson(CH + "bill.json") == b0, f"sealed and clear numbers differ: quote_changed ({res})")
res, log = run(fix(J, U1, 1, 1))
check(res["error_code"] == "quote_changed" and ojson(CH + "bill.json") == b0 and CH + "out/001.png" not in log,
      f"1 box priced, the page has 2: quote_changed ({res})")

# ---- ... and with them: lettered again, counted once (r 1, p 1, b 2), the task's mark kept
t1 = fix(J, U1, 1, 2)
res, log = run(t1)
b1 = ojson(CH + "bill.json")
check(res["ok"] and fixc(CH) == {"r": 1, "p": 1, "b": 2} and b1.get("fix") == {"r": 1, "p": 1, "b": 2}
      and pipeline._task_mark(t1["envelope"]) in b1["ended"] and CH + "out/001.png" in log
      and status(CH)["bx"]["n"] == st0["bx"]["n"], f"the fix: counted once ({res}, {status(CH)['bx']})")
res, log = run(t1)
check(ojson(CH + "bill.json") == b1 and fixc(CH) == {"r": 1, "p": 1, "b": 2} and not [k for k in log if "/out/" in k],
      f"the fix delivered twice: it runs once, counted once ({log})")
# numbers above the job's own count: it counts its own
res, log = run(fix(J, {"page": "001", "units": [{"id": 1, "tr": "changed again"}]}, 2, 6))
check(res["ok"] and fixc(CH) == {"r": 2, "p": 2, "b": 4}, f"a fix priced above its count counts what it lettered ({fixc(CH)})")

# ---- the same again (💾 pressed with nothing changed, a second tab that sends the same text): nothing is lettered, no
# history step, the fix counts nothing (its hold comes back); one line really changed beside it: a fix as ever
steps = lambda p: ojson(CH + f"hist/{p}.json")["steps"]   # noqa: E731
f1, pic1, n1 = fixc(CH), ojson(CH + "trans/001.json"), len(steps("001"))
sent = ojson(CH + "detail.enc")["pages"][0]["units"]
for what, units in (("the same line", [{"id": 1, "tr": "changed again"}]),
                    ("every line as the detail shows it", [{"id": u["id"], "tr": u["tr"], "keep": u["keep"]} for u in sent])):
    out1 = raw(CH + "out/001.png")
    t_same = fix(J, {"page": "001", "units": units}, 1, 2)
    res, log = run(t_same)
    st = status(CH)
    check(res["ok"] and st["state"] == "done" and not st["error_code"] and fixc(CH) == f1 and raw(CH + "out/001.png") == out1
          and not [k for k in log if "/out/" in k] and len(steps("001")) == n1 and ojson(CH + "trans/001.json") == pic1
          and pipeline._task_mark(t_same["envelope"]) in ojson(CH + "bill.json")["ended"],
          f"{what} sent again as a fix: nothing lettered, no step, nothing counted ({res.get('error_code')}, {fixc(CH)})")
res, log = run(task(J, "edit", {"page": "001", "units": [{"id": 1, "tr": "changed again"}]}))
check(res["error_code"] == "quote_needed" and fixc(CH) == f1, f"... without its price it is refused as ever ({res['error_code']})")
res, log = run(fix(J, {"page": "001", "units": [{"id": 1, "tr": "changed again"}, {"id": 2, "tr": "this one is new"}]}, 1, 2))
check(res["ok"] and fixc(CH) == {"r": f1["r"] + 1, "p": f1["p"] + 1, "b": f1["b"] + 2} and len(steps("001")) == n1 + 1
      and CH + "out/001.png" in log, f"the same line beside a new one: lettered, counted once ({res}, {fixc(CH)})")

# ---- a redo and the many-page edit are fixes too
res, log = run(fix(J, {"page": "002", "what": "translate"}, 1, 2, action="redo"))
check(res["ok"] and fixc(CH) == {"r": 4, "p": 4, "b": 8}, f"a redo: a fix of its page ({res}, {fixc(CH)})")
many = {"edits": [{"page": "001", "units": [{"id": 1, "tr": "both 1"}]}, {"page": "002", "units": [{"id": 1, "tr": "both 2"}]}]}
res, log = run(task(J, "edit", many))
check(res["error_code"] == "quote_needed", f"the many-page edit without fix: quote_needed ({res})")
res, log = run(fix(J, many, 1, 4))
check(res["error_code"] == "quote_changed", f"the many-page edit priced for 1 page of 2: quote_changed ({res})")
res, log = run(fix(J, many, 2, 4))
check(res["ok"] and fixc(CH) == {"r": 5, "p": 6, "b": 12}, f"the many-page edit: both pages ({res}, {fixc(CH)})")

# ---- free: a page action, the style note, an added box with a free place (a fix with them: refused)
f0 = fixc(CH)
res, log = run(fix(J, {"page": "002", "page_action": "hide"}, 1, 2))
check(res["error_code"] == "bad_task" and fixc(CH) == f0, f"a page action with a fix: bad_task ({res})")
res, log = run(task(J, "edit", {"page": "002", "page_action": "hide"}))
check(res["ok"] and fixc(CH) == f0, f"hide: free ({res})")
res, log = run(task(J, "edit", {"page": "002", "page_action": "show"}))
check(res["ok"] and fixc(CH) == f0, f"show: free ({res})")
res, log = run(task(J, "edit", {"style_note": "made-up note"}))
check(res["ok"] and fixc(CH) == f0, f"the style note: free ({res})")
res, log = run(fix(J, {"page": "001", "addbox": add(1)}, 1, 3))
check(res["error_code"] == "quote_changed" and fixc(CH) == f0, f"an added box with a free place priced as a fix: quote_changed ({res})")
res, log = run(task(J, "edit", {"page": "001", "addbox": add(1)}))
check(res["ok"] and fixc(CH) == f0, f"an added box with a free place: free ({res})")

# ---- a fix that fails on our side counts nothing
os.environ["FAKE_WORKER_FAIL"] = "typeset"
try:
    res, log = run(fix(J, {"page": "002", "units": [{"id": 1, "tr": "will fail"}]}, 1, 2))
finally:
    os.environ.pop("FAKE_WORKER_FAIL", None)
check(not res["ok"] and fixc(CH) == f0, f"a failed fix: nothing counted ({res.get('error_code')}, {fixc(CH)})")
crash = res.get("error_code")
# a fix whose lettered picture does not open whole (the letterer's own check refuses it, tests/fake_worker
# FAKE_WORKER_BROKEN): the same failure on our side as a worker that crashed (its code, never one of the person's);
# nothing counted, the broken picture never stored
for kind in ("cut", "size"):
    os.environ["FAKE_WORKER_BROKEN"] = f"typeset:002:{kind}"
    try:
        res, log = run(fix(J, {"page": "002", "units": [{"id": 1, "tr": f"will come out {kind}"}]}, 1, 2))
    finally:
        os.environ.pop("FAKE_WORKER_BROKEN", None)
    check(not res["ok"] and res.get("error_code") == crash and crash not in pipeline.BX_NOT_OURS and fixc(CH) == f0
          and CH + "out/002.png" not in log,
          f"a fix whose picture comes out {kind}: failed on our side as a crash does ({crash}), nothing counted "
          f"({res.get('error_code')}, {fixc(CH)})")

# ---- the undo arrow: ↶ of a step from its saved page (the added box, an edit that lettered the page: nothing lettered)
# is free, a fix sent with it bills nothing; ↶ of a step with no saved page letters its page again, free all the same
# (tests/test_deploy_free_undo.py, test_deploy_free_undo_all.py: every case)
h, log = run(fix(J, {"page": "001", "history": "undo"}, 1, 3))
check(h["ok"] and fixc(CH) == f0 and CH + "out/001.png" in log,
      f"↶ of the newest added box: its page put back, free (the fix sent with it bills nothing) ({h}, {fixc(CH)})")
h = run(task(J, "edit", {"page": "001", "history": "undo"}))[0]
check(h["ok"] and fixc(CH) == f0, f"↶ of the step below it (the many-page edit, its own saved page) without a fix: free ({h})")
idx1 = ojson(CH + "hist/001.json")
below = idx1["steps"][idx1["cursor"] - 1]["id"]
client.delete_object(Bucket=B, Key=CH + f"hist/001/{below}.box.json")   # (a step whose saved page is not there)
h = run(task(J, "edit", {"page": "001", "history": "undo"}, own=1))[0]
check(h["ok"] and fixc(CH) == f0, f"↶ of a step with no saved page, without a fix: lettered, no fix counted ({h}, {fixc(CH)})")
client.delete_object(Bucket=B, Key=CH + f"hist/001/{below}.box.json")   # (the copy that ↶ left, lost again)
h = run(fix(J, {"page": "001", "history": "redo"}, 1, 2, own=1))[0]
check(h["ok"] and fixc(CH) == f0, f"↷ of it with a fix (an older page): the fix bills nothing ({h}, {fixc(CH)})")

# ---- a further run: a page shown again after the confirm, its quote confirmed again (again 1): + 1 run once it letters
J2 = "20261212-030200_abcdef"
CH2 = f"ch/{U}/{J2}/"
upload(J2, 2)
run(task(J2, "start", {"title": ""}, options=OPTS))
run(task(J2, "edit", {"page": "002", "page_action": "hide"}))
q = status(CH2)["bx"]
res, log = run(task(J2, "continue", {"quote_ok": {"n": q["q"]["app"], "a": q["qa"]["app"]}},
                    quote={"n": q["q"]["app"], "a": q["qa"]["app"], "credits": 4}))
check(res["ok"] and status(CH2)["state"] == "done" and "fix" not in status(CH2)["bx"], f"(the first job: page 001, {res})")
run(task(J2, "edit", {"page": "002", "page_action": "show"}))
s2 = status(CH2)
check(s2["state"] == "awaiting" and s2["note_code"] == "quote", f"(page 002 shown again waits for its quote: {s2['state']})")
q = s2["bx"]
t_again = task(J2, "continue", {"quote_ok": {"n": q["q"]["app"], "a": q["qa"]["app"]}},
               quote={"n": q["q"]["app"], "a": q["qa"]["app"], "credits": 44}, again=1)
res, log = run(t_again)
check(res["ok"] and status(CH2)["state"] == "done" and fixc(CH2) == {"r": 1, "p": 0, "b": 0},
      f"the second confirm: a further run, its fixed setup counted once ({res}, {status(CH2)['bx']})")
res, log = run(t_again)
check(fixc(CH2) == {"r": 1, "p": 0, "b": 0}, "delivered twice: counted once")
res, log = run(task(J2, "continue", {}, again=1))
check(fixc(CH2) == {"r": 1, "p": 0, "b": 0}, f"a further run that letters nothing counts nothing ({res.get('error_code')})")

# ---- the store's check of a status: bx.fix is optional and closed
def bx_ok(b):
    try:
        r2sync.check_bx({"bx": b})
        return True
    except ValueError:
        return False


good = dict(status(CH2)["bx"])
check(bx_ok(good) and bx_ok({k: v for k, v in good.items() if k != "fix"}), "check_bx takes a bx with and without fix")
check(not bx_ok({**good, "fix": {"r": 1, "p": 0}}) and not bx_ok({**good, "fix": {"r": -1, "p": 0, "b": 0}})
      and not bx_ok({**good, "fix": {"r": 1, "p": 0, "b": 0, "x": 1}}), "... and refuses a fix of another shape")

seen_keys, bad = status_seen.problems()
check(not bad and {"bx"} <= seen_keys and any("fix" in (s.get("bx") or {}) for s in status_seen.SEEN),
      f"verify_stored: every status.json written here, pricing v2 fixes (bx.fix) included, is clear by the contract "
      f"({len(status_seen.SEEN)} writes, keys {sorted(seen_keys)}; {bad[:2]})")
fake.stop()
check.done()
