# SPDX-License-Identifier: AGPL-3.0-only
"""The many-page edit with every field of the one-page edit in the GPU job (deploy/pipeline.py, `what` "edit"; pricing v2):
one task, one fix = one fixed setup + its pages + their text boxes, for 1, 2, 5 and 20 pages, with lines to translate
again ("Redo with this app") and with frames, fonts, keep choices …; a page whose lines the translator does not bring is
not lettered, not counted and keeps its text and picture, the others go on; no page's lines, or a lettering that fails:
the project as it was, nothing counted; the same task twice: once; a line changed by now (`was`) is skipped and gives no
box; a page that would need a quote refuses the task before anything is written; ↶ of the whole edit is one step, free.
What comes in is checked as the one-page edit's fields are, and no refusal repeats a value.
Made-up pages; no model, no GPU, no network.
Usage: <python> tests/test_deploy_edits_full.py"""
import json
import os
import sys
import time

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..")))
from tests.fake_llm import Check, FakeLLM, make_cfg, page_png, tmp_root  # noqa: E402
from transapp import headless, jobs as core_jobs  # noqa: E402
from deploy import crypt, pipeline, r2sync  # noqa: E402
from tests import status_seen  # noqa: E402

status_seen.install()   # (every status.json written is checked by verify_stored at the end)

check = Check()
root = tmp_root("deploy_edits_full_")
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


def opened(key):
    parts = key.split("/", 3)
    return crypt.decrypt_bytes(CKS[parts[2]], raw(key), parts[2], parts[3])


def ojson(key):
    return json.loads(opened(key))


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


def lettered(job, n):
    upload(job, n)
    ch = f"ch/{U}/{job}/"
    run(task(job, "start", {"title": ""}, options=OPTS))
    q = status(ch)["bx"]
    res, _ = run(task(job, "continue", {"quote_ok": {"n": q["q"]["app"], "a": q["qa"]["app"]}},
                      quote={"n": q["q"]["app"], "a": q["qa"]["app"], "credits": q.get("credits", 0)}))
    if not (res["ok"] and status(ch)["state"] == "done"):
        raise SystemExit(f"setup: the project was not lettered ({res}, {status(ch)})")
    return ch


def status(ch):
    return json.loads(raw(ch + "status.json"))


def fixc(ch):
    return status(ch)["bx"].get("fix") or {"r": 0, "p": 0, "b": 0}


def fix(job, fields, p, b, **extra):
    return task(job, "edit", {**fields, "fix_ok": {"p": p, "b": b}}, fix={"p": p, "b": b, "credits": 40 + 3 * p + 2 * b}, **extra)


def edits(pages, what="edit"):
    return {"edits": [{"page": p, **e} for p, e in pages.items()], "what": what}


def redo(pages, wish=""):
    """☑ "Redo with this app" on these pages: line 1 of each translated again, with its wish."""
    return edits({p: {"units": [{"id": 1, "retranslate": True, "hint": f"{wish}{p}"}]} for p in pages})


def line(ch, p, k="1"):
    return ojson(ch + f"trans/{p}.json")["units"][k]


def pics(ch, pages):
    return {p: raw(ch + f"out/{p}.png") for p in pages}


def outs(log):
    return sorted({k.rsplit("/", 1)[1][:-4] for k in log if "/out/" in k and k.endswith(".png")})


def grown(a, b):
    return {k: b[k] - a[k] for k in ("r", "p", "b")}


N = [f"{i:03d}" for i in range(1, 21)]
J = "20261222-030000_abcdef"
CH = lettered(J, 20)
bill = lambda: ojson(CH + "bill.json")   # noqa: E731

# ---- the price: one fix for the whole edit, whatever the number of pages; what is agreed to = what is counted
for n in (1, 2, 5, 20):
    pages, f0, q0 = N[:n], fixc(CH), len(fake.requests)
    run(fix(J, edits({p: {"units": [{"id": 1, "tr": f"before {n}"}]} for p in pages}), n, 2 * n))
    f1 = fixc(CH)
    res, log = run(fix(J, redo(pages, "wish "), n, 2 * n))
    check(res["ok"] and status(CH)["state"] == "done" and grown(f0, f1) == {"r": 1, "p": n, "b": 2 * n} == grown(f1, fixc(CH))
          and len(fake.requests) - q0 == n and outs(log) == pages and all(line(CH, p)["tr"].startswith("TR1") for p in pages),
          f"{n} page(s) redone in one task: one setup, {n} page(s), {2 * n} text boxes, one request a page ({res.get('error_code')}, "
          f"{grown(f1, fixc(CH))}, {len(fake.requests) - q0})")
b0 = bill()
for case, tk, code in (("no fix with it", task(J, "edit", redo(N[:5])), "quote_needed"),
                       ("priced for 4 pages of 5", fix(J, redo(N[:5]), 4, 10), "quote_changed"),
                       ("priced for 9 text boxes of 10", fix(J, redo(N[:5]), 5, 9), "quote_changed")):
    q0 = len(fake.requests)
    res, log = run(tk)
    check(res["error_code"] == code and bill() == b0 and outs(log) == [] and len(fake.requests) == q0,
          f"{case}: {code}, nothing asked, lettered or counted ({res['error_code']})")

# ---- the same task delivered twice (a lost answer sent again, a second click): once
tk = fix(J, redo(N[:2]), 2, 4)
res, _ = run(tk)
f1, b1 = fixc(CH), bill()
res, log = run(tk)
check(bill() == b1 and fixc(CH) == f1 and outs(log) == [], "the same task twice: it runs once, counted once")

# ---- every other field, on pages of their own
f0 = fixc(CH)
res, log = run(fix(J, edits({
    "001": {"units": [{"id": 1, "tr": "Another text", "scale": 1.3, "font": "en_comic"}]},
    "002": {"units": [{"id": 2, "box": [100, 50, 300, 200], "px": 24}]},
    "003": {"units": [], "panels": [[0, 0, 200, 300], [200, 0, 400, 300]]},
    "004": {"units": [{"id": 2, "keep": True}]},
    "005": {"units": [{"id": 1, "tr": "Text alone", "was": line(CH, "005")["tr"]}]}}), 5, 9))
check(res["ok"] and grown(f0, fixc(CH)) == {"r": 1, "p": 5, "b": 9} and line(CH, "001")["scale"] == 1.3
      and line(CH, "002", "2")["box"] and ojson(CH + "layout/003.json").get("panels_user")
      and line(CH, "004", "2")["keep"] is True and line(CH, "005")["tr"] == "Text alone",
      f"fonts, sizes, frames, panels, a line kept as drawn, a text: one fix, the kept line no longer a box "
      f"({res.get('error_code')}, {grown(f0, fixc(CH))})")

# ---- the same sent again (💾 twice, a second tab): nothing lettered, nothing counted, no step
f0, steps = fixc(CH), {p: len(ojson(CH + f"hist/{p}.json")["steps"]) for p in ("001", "004")}
res, log = run(fix(J, edits({"001": {"units": [{"id": 1, "tr": "Another text", "scale": 1.3, "font": "en_comic"}]},
                             "004": {"units": [{"id": 2, "keep": True}]}}), 2, 3))
check(res["ok"] and fixc(CH) == f0 and outs(log) == [] and steps == {p: len(ojson(CH + f"hist/{p}.json")["steps"]) for p in steps},
      f"the same edit sent again: nothing lettered, nothing counted ({res.get('error_code')}, {grown(f0, fixc(CH))})")

# ---- a line that reads otherwise by now is skipped, whole; the page beside it is changed and counted
f0, old = fixc(CH), line(CH, "006")
res, log = run(fix(J, edits({"006": {"units": [{"id": 1, "retranslate": True, "was": "read long ago"}]},
                             "007": {"units": [{"id": 1, "tr": "Changed", "was": line(CH, "007")["tr"]}]}}), 2, 4))
check(res["ok"] and line(CH, "006") == old and outs(log) == ["007"] and grown(f0, fixc(CH)) == {"r": 1, "p": 1, "b": 2},
      f"a line changed by now: its page stays and is not counted, the other is ({res.get('error_code')}, {grown(f0, fixc(CH))})")

# ---- a page whose lines do not come: not lettered, not counted, as it was; the others go on
f0, old, was = fixc(CH), line(CH, "009"), pics(CH, N[7:10])
run(fix(J, edits({p: {"units": [{"id": 1, "tr": "to be redone"}]} for p in N[7:10]}), 3, 6))
f1, old, was = fixc(CH), line(CH, "009"), pics(CH, N[7:10])
steps = len(ojson(CH + "hist/009.json")["steps"])
fake.refuse = ["made-up wish 009"]
res, log = run(fix(J, redo(N[7:10], "made-up wish "), 3, 6))
fake.refuse = []
st, det, job = status(CH), ojson(CH + "detail.enc"), ojson(CH + "job.json")
check(res["ok"] and st["state"] == "done" and not st["error_code"] and grown(f1, fixc(CH)) == {"r": 1, "p": 2, "b": 4},
      f"one page of three does not come: the project is done, one setup and two pages counted ({res.get('error_code')}, {grown(f1, fixc(CH))})")
check(line(CH, "009") == old and raw(CH + "out/009.png") == was["009"] and outs(log) == ["008", "010"]
      and len(ojson(CH + "hist/009.json")["steps"]) == steps and all(line(CH, p)["tr"].startswith("TR1") for p in ("008", "010")),
      "... it has its text, its picture and its history as they were; the two others have their new lines")
check(job.get("lines_failed") == ["009"] and det.get("lines_failed") == ["009"] and not job.get("redo") and "009" not in json.dumps(st),
      f"... the sealed detail names it, the clear status does not ({det.get('lines_failed')})")
res, log = run(fix(J, redo(["009"]), 1, 2))
check(res["ok"] and line(CH, "009")["tr"].startswith("TR1") and not ojson(CH + "detail.enc").get("lines_failed"),
      "... redone alone later: its line comes, no page is named any more")

# ---- no page's lines come; the lettering fails after them: the project as it was, whole, nothing counted
run(fix(J, edits({p: {"units": [{"id": 1, "tr": "to be redone"}]} for p in N[10:13]}), 3, 6))
for case, refuse, fail in (("no page's lines come", ["made-up wish"], ""), ("the lettering fails", [], "typeset"),
                           ("one page's lines do not come and the lettering fails", ["made-up wish 012"], "typeset")):
    f0, b0, was = fixc(CH), bill(), pics(CH, N[10:13])
    old = {p: raw(CH + f"trans/{p}.json") for p in N[10:13]}
    fake.refuse = refuse
    if fail:
        os.environ["FAKE_WORKER_FAIL"] = fail
    try:
        res, log = run(fix(J, redo(N[10:13], "made-up wish "), 3, 6))
    finally:
        fake.refuse = []
        os.environ.pop("FAKE_WORKER_FAIL", None)
    st = status(CH)
    check(not res["ok"] and st["state"] == "done" and fixc(CH) == f0 and pics(CH, N[10:13]) == was
          and bill().get("fix") == b0.get("fix") and old == {p: raw(CH + f"trans/{p}.json") for p in old}
          and not ojson(CH + "job.json").get("redo"),
          f"{case}: every page as it was, the project done, nothing counted ({res.get('error_code')}, {st['state']}, {grown(f0, fixc(CH))})")

# ---- ↶ of the whole edit: one step for all its pages, free
before = {p: (opened(CH + f"trans/{p}.json"), opened(CH + f"out/{p}.png")) for p in N[10:13]}
res, _ = run(fix(J, redo(N[10:13]), 3, 6))
f1 = fixc(CH)
res, log = run(task(J, "edit", {"page": "012", "history": "undo"}))
check(res["ok"] and fixc(CH) == f1 and {p: (opened(CH + f"trans/{p}.json"), opened(CH + f"out/{p}.png")) for p in before} == before,
      f"one ↶ takes the whole redo back on every page, free ({res.get('error_code')}, {grown(f1, fixc(CH))})")
res, log = run(task(J, "edit", {"page": "011", "history": "redo"}))
check(res["ok"] and fixc(CH) == f1 and all(line(CH, p)["tr"].startswith("TR1") for p in before), "... one ↷ brings it back, free")

# ---- a hidden page is left as it is and not counted
run(task(J, "edit", {"page": "014", "page_action": "hide"}))
f0, old = fixc(CH), raw(CH + "trans/014.json")
res, log = run(fix(J, redo(["014", "015"]), 1, 2))
check(res["ok"] and grown(f0, fixc(CH)) == {"r": 1, "p": 1, "b": 2} and raw(CH + "trans/014.json") == old,
      f"a hidden page among them: left out, not counted ({res.get('error_code')}, {grown(f0, fixc(CH))})")

# ---- more text boxes than the page has confirmed: refused before anything is written (applied alone, with its quote)
b0, old = bill(), raw(CH + "trans/016.json")
more = {"016": {"units": [{"id": 3, "keep": False}]}, "017": {"units": [{"id": 1, "tr": "Not written"}]}}
res, log = run(fix(J, edits(more), 2, 5))
check(res["error_code"] == "quote_needed" and bill() == b0 and raw(CH + "trans/016.json") == old and outs(log) == []
      and line(CH, "017")["tr"] != "Not written", f"a page that needs a quote: quote_needed, nothing written ({res['error_code']})")
more["016"]["units"][0]["was"] = "read long ago"
f0 = fixc(CH)
res, log = run(fix(J, edits(more), 2, 4))
check(res["ok"] and line(CH, "017")["tr"] == "Not written" and grown(f0, fixc(CH)) == {"r": 1, "p": 1, "b": 2},
      f"... not when that line is skipped: it stays as it is, no box of it is counted ({res.get('error_code')}, {grown(f0, fixc(CH))})")

# ---- a page the person's AI agent or the person translates: no task makes this app's translator write on it
own = {"options": {"who": "mix"}, "who_pages": {"001": "app", "002": "agent"}}
gate = lambda f: pipeline._own_translator_gate("edit", f, own)   # noqa: E731


def code_of(fn):
    try:
        fn()
    except pipeline.TaskError as e:
        return e.code, str(e)
    return "", ""


check(code_of(lambda: gate(redo(["001"])))[0] == "" and code_of(lambda: gate(redo(["001", "002"])))[0] == "bad_task"
      and code_of(lambda: gate(edits({"002": {"units": [{"id": 1, "tr": "own words"}]}})))[0] == "",
      "a line to translate again on another's page, anywhere in the edit: bad_task; the person's own words are fine")

# ---- what comes in: the core's fields and limits, the one-page edit's shape checks, no value in a refusal
MK = "ZQFULL"
cf = lambda pages, **kw: pipeline.check_fields("edit", {**edits(pages), **kw})   # noqa: E731
check(pipeline.MANY_FIELDS == core_jobs.MANY_FIELDS and pipeline.MANY_TEXT == core_jobs.MANY_TEXT and pipeline.MANY_WHAT == core_jobs.MANY_WHAT,
      "the fields of a line and the kinds of a change are the core's")
got = cf({"001": {"units": [{"id": "4", "retranslate": True, "hint": "h", "was": "w", "box": None}], "panels": None},
          "002": {"units": [], "panels": [[0, 0, 9, 9]]}, "003": {"units": [{"id": 1, "tr": ""}]}})
check(got["edits"] == [{"page": "001", "units": [{"id": 4, "retranslate": True, "hint": "h", "was": "w", "box": None}], "panels": None},
                       {"page": "002", "units": [], "panels": [[0, 0, 9, 9]]}, {"page": "003", "units": [{"id": 1, "tr": ""}]}]
      and got["what"] == "edit", f"every field is handed on, the line's number as a number ({got['edits']})")
ok = {"001": {"units": [{"id": 1, "tr": "fine"}]}}
for case, bad in (
        ("a field a line does not have", {"units": [{"id": 1, "note": MK}]}),
        ("a frame of three numbers", {"units": [{"id": 1, "box": [1, 2, 3]}]}),
        ("a frame of words", {"units": [{"id": 1, "box": [MK, 1, 2, 3]}]}),
        ("panels that are no list", {"units": [], "panels": MK}),
        ("too many panels", {"units": [], "panels": [[0, 0, 9, 9]] * (pipeline.MAX_PANELS + 1)}),
        ("no line and no panels", {"units": []}),
        ("a line twice", {"units": [{"id": 1, "keep": True}, {"id": "1", "tr": MK}]}),
        ("a text that is no text", {"units": [{"id": 1, "tr": 5, "keep": True}]}),
        ("a text over the limit", {"units": [{"id": 1, "tr": MK * 400, "keep": True}]}),
        ("half a character in a hint", {"units": [{"id": 1, "retranslate": True, "hint": MK + "\ud800"}]}),
        ("a text alone that is none", {"units": [{"id": 1, "was": MK}]}),
        ("`was` that is no text", {"units": [{"id": 1, "keep": True, "was": [MK]}]}),
        ("a key more in a page", {"units": [{"id": 1, "tr": "x"}], "note": MK})):
    code, words = code_of(lambda b=bad: cf({**ok, "002": b}))
    check(code == "bad_edit" and MK not in words, f"refused before the project is pulled: {case} ({words[:70]})")
for what in ("replace", "names"):
    code, words = code_of(lambda w=what: pipeline.check_fields("edit", {**edits({"001": {"units": [{"id": 1, "tr": "x", "keep": True}]}}), "what": w}))
    code2, _ = code_of(lambda w=what: pipeline.check_fields("edit", {**edits({"001": {"units": [], "panels": None}}), "what": w}))
    code3, _ = code_of(lambda w=what: pipeline.check_fields("edit", {**edits({"001": {"units": [{"id": 1, "tr": " "}]}}), "what": w}))
    check((code, code2, code3) == ("bad_edit",) * 3, f"what {what}: texts only, never blank, as before")

seen_keys, bad = status_seen.problems()
check(not bad and {"bx"} <= seen_keys, f"every status.json written here is clear by the contract ({len(status_seen.SEEN)} writes; {bad[:2]})")
fake.stop()
check.done()
