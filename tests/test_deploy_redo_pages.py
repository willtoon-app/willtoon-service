# SPDX-License-Identifier: AGPL-3.0-only
"""🈂 Re-translate / 🔎 Re-read of several pages as one task in the GPU job (deploy/pipeline.py, a redo {pages, what}; pricing
v2): a second reading that finds more text boxes than a page has confirmed keeps back that page alone (it waits for its
quote, not counted), the others are lettered and counted; one fix = one fixed setup + the pages + their text boxes for 1,
2, 5 and 20 pages; without its price, or priced too low: refused, nothing changed; the same task twice: once; a page that
fails in the middle: every page as it was, nothing counted; a hidden page is left out; one ↶ takes all pages back, free;
{page, what} as before; what comes in is checked and no refusal repeats a value; "keep original" as a person set it stays
through every fix, and the fix is counted as its price said. A re-translate of a page with nothing to translate (no text
box, or only boxes whose words were typed): refused before anything runs, with a price or without one, nothing counted; among
several pages such a page is no part of the price and of the work; a typed box on a page with other lines is no part of the
price and keeps its words.
Made-up pages; no model, no GPU, no network.
Usage: <python> tests/test_deploy_redo_pages.py"""
import json
import os
import sys
import time

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..")))
from tests.fake_llm import Check, FakeLLM, make_cfg, page_png, tmp_root  # noqa: E402
from transapp import headless, translate  # noqa: E402
from deploy import crypt, pipeline, r2sync  # noqa: E402
from tests import status_seen  # noqa: E402

status_seen.install()   # (every status.json written is checked by verify_stored at the end)

class NewWords(FakeLLM):
    """New words on every call: a page done again really changes (the same words leave no step and no new picture).
    blank: of so many pages the model reads no letters (a project it reads itself, options.ocr "vlm")."""
    n = 0
    blank = 0

    def reply_for(self, body):
        d = json.loads(super().reply_for(body))
        with self.lock:
            self.n += 1
            if self.blank > 0 and "blocks" in d:
                self.blank -= 1
                d["blocks"] = [{**b, "text": ""} for b in d["blocks"]]
        for x in d.get("lines", ()):
            x["text"] += f" {self.n}"
        return json.dumps(d, ensure_ascii=False)


check = Check()
root = tmp_root("deploy_redo_pages_")
fake = NewWords().start()
ENV = ("FAKE_WORKER_DELAY", "FAKE_WORKER_FAIL", "FAKE_WORKER_FAIL_PAGE", "FAKE_WORKER_MORE")
for k in ENV:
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


def has(key):
    try:
        raw(key)
        return True
    except Exception:   # noqa: BLE001 (the folder store's "no such key")
        return False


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


def run(tk, **env):
    log = []
    orig = client.put_object

    def put(**kw):
        log.append(kw["Key"])
        return orig(**kw)
    client.put_object = put
    os.environ.update(env)
    try:
        res = pipeline.work(tk, store, cfg, [PEM], session_factory=factory, throttle=0.2, log=quiet, mem_dir=MEM,
                            require_memory=False, build="abc123")
    finally:
        client.put_object = orig
        for k in env:
            os.environ.pop(k, None)
    return res, log


def upload(job, n):
    ck = CKS.setdefault(job, os.urandom(32))
    man = {"v": 1, "title": "made-up project", "files": []}
    for i in range(1, n + 1):
        obj, data = f"f{i:03d}", page_png(label=str(i))
        client.put_object(Bucket=B, Key=f"in/{U}/{job}/{obj}", Body=crypt.encrypt_bytes(ck, data, job, obj))
        man["files"].append({"obj": obj, "name": f"made-up page {i}.png", "size": len(data)})
    client.put_object(Bucket=B, Key=f"in/{U}/{job}/manifest", Body=crypt.encrypt_json(ck, man, job, "manifest"))


def confirm(job, ch):
    q = status(ch)["bx"]
    return run(task(job, "continue", {"quote_ok": {"n": q["q"]["app"], "a": q["qa"]["app"]}},
                    quote={"n": q["q"]["app"], "a": q["qa"]["app"], "credits": q.get("credits", 0)}))


def lettered(job, n):
    upload(job, n)
    ch = f"ch/{U}/{job}/"
    run(task(job, "start", {"title": ""}, options=OPTS))
    res, _ = confirm(job, ch)
    if not (res["ok"] and status(ch)["state"] == "done"):
        raise SystemExit(f"setup: the project was not lettered ({res}, {status(ch)})")
    return ch


def status(ch):
    return json.loads(raw(ch + "status.json"))


def fixc(ch):
    return status(ch)["bx"].get("fix") or {"r": 0, "p": 0, "b": 0}


def redo(job, pages, what, p, b, **extra):
    """A redo of these pages with its price: p pages, b text boxes."""
    where = {"pages": pages} if isinstance(pages, list) else {"page": pages}
    return task(job, "redo", {**where, "what": what, "fix_ok": {"p": p, "b": b}},
                fix={"p": p, "b": b, "credits": 40 + 3 * p + 2 * b}, **extra)


def line(ch, p, k="1"):
    return ojson(ch + f"trans/{p}.json")["units"][k]


def files(ch, pages):
    return {(d, p): opened(ch + f"{d}/{p}.{x}") for p in pages for d, x in (("trans", "json"), ("layout", "json"), ("out", "png"))}


def outs(log):
    return sorted({k.rsplit("/", 1)[1][:-4] for k in log if "/out/" in k and k.endswith(".png")})


def last(ch, p):
    return ojson(ch + f"hist/{p}.json")["steps"][-1]


def asked(st):
    """The new text boxes a quote asks for (the Worker's box.js quoteOf, `new`)."""
    return max(0, st["bx"]["q"]["app"] - st["bx"]["n"]["app"])


def grown(a, b):
    return {k: b[k] - a[k] for k in ("r", "p", "b")}


N = [f"{i:03d}" for i in range(1, 21)]
J, K = "20261222-040000_abcdef", "20261222-040000_abcde0"

# ---- a second reading finds one text box more on the middle page: that page alone waits for its quote
CK = lettered(K, 4)
f0, was = fixc(CK), files(CK, ["004"])
res, log = run(redo(K, N[:3], "read", 3, 6), FAKE_WORKER_MORE="002")
st = status(CK)
check(res["ok"] and st["state"] == "awaiting" and st["note_code"] == "quote" and asked(st) == 1,
      f"re-read of three pages, one has a box more: the project waits for a quote of that one box ({res.get('error_code')}, "
      f"{st['state']}, {asked(st)})")
check(outs(log) == ["001", "003"] and not has(CK + "out/002.png") and grown(f0, fixc(CK)) == {"r": 1, "p": 2, "b": 4},
      f"... the two others are lettered and counted, it is neither ({outs(log)}, {grown(f0, fixc(CK))})")
check(files(CK, ["004"]) == was and len(ojson(CK + "layout/002.json")["units"]) == 4, "... a page not named stays as it was")
f1 = fixc(CK)
res, log = confirm(K, CK)
check(res["ok"] and status(CK)["state"] == "done" and outs(log) == ["002"] and asked(status(CK)) == 0
      and fixc(CK) == f1,
      f"... its quote confirmed: it is lettered too, the project done ({res.get('error_code')}, {outs(log)}, {grown(f1, fixc(CK))})")
f0 = fixc(CK)
res, log = run(redo(K, N[:3], "read", 3, 7), FAKE_WORKER_MORE="002")
check(res["ok"] and status(CK)["state"] == "done" and outs(log) == N[:3] and grown(f0, fixc(CK)) == {"r": 1, "p": 3, "b": 7},
      f"... read again with the same result: all three fit now, one fix ({res.get('error_code')}, {grown(f0, fixc(CK))})")
f0 = fixc(CK)
res, log = run(redo(K, N[:2], "read", 2, 4), FAKE_WORKER_MORE="001,002")
check(res["error_code"] == "quote_changed" and fixc(CK) == f0 and outs(log) == [],
      f"... priced for a box less than the pages have: quote_changed, nothing changed ({res['error_code']})")

# ---- the price: one fix for the whole redo, whatever the number of pages; what is agreed to = what is counted
CH = lettered(J, 20)
for what in ("translate", "read"):
    for n in (1, 2, 5, 20):
        pages, f0 = N[:n], fixc(CH)
        res, log = run(redo(J, pages, what, n, 2 * n))
        step = "retranslate" if what == "translate" else "reread"
        check(res["ok"] and status(CH)["state"] == "done" and grown(f0, fixc(CH)) == {"r": 1, "p": n, "b": 2 * n} and outs(log) == pages
              and all(last(CH, p)["what"] == step for p in pages) and not ojson(CH + "job.json").get("redo"),
              f"{what}, {n} page(s) in one task: one setup, {n} page(s), {2 * n} text boxes ({res.get('error_code')}, {grown(f0, fixc(CH))})")
bill = lambda: ojson(CH + "bill.json")   # noqa: E731
b0, was = bill(), files(CH, N[:5])
for case, tk, code in (("no price with it", task(J, "redo", {"pages": N[:5], "what": "translate"}), "quote_needed"),
                       ("priced for 4 pages of 5", redo(J, N[:5], "translate", 4, 10), "quote_changed"),
                       ("priced for 9 text boxes of 10", redo(J, N[:5], "read", 5, 9), "quote_changed"),
                       ("a page the project does not have", redo(J, ["001", "077"], "read", 2, 4), "no_such_page")):
    q0 = len(fake.requests)
    res, log = run(tk)
    check(res["error_code"] == code and bill() == b0 and outs(log) == [] and len(fake.requests) == q0 and files(CH, N[:5]) == was
          and status(CH)["state"] == "done", f"{case}: {code}, nothing asked, lettered or counted ({res['error_code']})")

# ---- the same task delivered twice (a lost answer sent again, a second click): once
tk = redo(J, N[:2], "translate", 2, 4)
run(tk)
f1, b1 = fixc(CH), bill()
res, log = run(tk)
check(bill() == b1 and fixc(CH) == f1 and outs(log) == [], "the same task twice: it runs once, counted once")

# ---- a page fails in the middle, at any stage: every page as it was, the project done, nothing counted
for what, stage in (("read", "detect"), ("read", "inpaint"), ("translate", "typeset")):
    f0, was = fixc(CH), files(CH, N[4:8])
    res, log = run(redo(J, N[4:8], what, 4, 8), FAKE_WORKER_FAIL_PAGE=f"{stage}:006")
    st = status(CH)
    check(not res["ok"] and st["state"] == "done" and fixc(CH) == f0 and files(CH, N[4:8]) == was
          and not ojson(CH + "job.json").get("redo"),
          f"{what}: page 3 of 4 fails at {stage}: all four as they were, nothing counted ({res.get('error_code')}, {st['state']})")
f0, was = fixc(CH), files(CH, N[4:8])
fake.refuse = ["TEST", "テスト"]
res, log = run(redo(J, N[4:8], "translate", 4, 8))
fake.refuse = []
check(not res["ok"] and status(CH)["state"] == "done" and fixc(CH) == f0 and files(CH, N[4:8]) == was,
      f"the translator gives nothing: all four as they were, nothing counted ({res.get('error_code')})")

# ---- ↶ of the whole redo: one step for all its pages, free
for what in ("translate", "read"):
    run(task(J, "edit", {"page": "010", "units": [{"id": 1, "tr": f"set by hand {what}"}], "fix_ok": {"p": 1, "b": 2}},
             fix={"p": 1, "b": 2, "credits": 47}))
    was = files(CH, N[9:12])
    res, _ = run(redo(J, N[9:12], what, 3, 6))
    f1 = fixc(CH)
    check(res["ok"] and line(CH, "010")["tr"] != f"set by hand {what}", f"{what}: a line set by hand is replaced")
    res, log = run(task(J, "edit", {"page": "012", "history": "undo"}))
    check(res["ok"] and fixc(CH) == f1 and files(CH, N[9:12]) == was,
          f"{what}: one ↶ takes it back on every page, free ({res.get('error_code')}, {grown(f1, fixc(CH))})")
    res, log = run(task(J, "edit", {"page": "010", "history": "redo"}))
    check(res["ok"] and fixc(CH) == f1 and line(CH, "010")["tr"] != f"set by hand {what}", f"{what}: ... one ↷ brings it back, free")

# ---- a hidden page is left as it is and not counted; {page, what} as before
run(task(J, "edit", {"page": "014", "page_action": "hide"}))
f0, was = fixc(CH), files(CH, ["014"])
res, log = run(redo(J, ["014", "015"], "translate", 1, 2))
check(res["ok"] and grown(f0, fixc(CH)) == {"r": 1, "p": 1, "b": 2} and files(CH, ["014"]) == was and outs(log) == ["015"],
      f"a hidden page among them: left out, not counted ({res.get('error_code')}, {grown(f0, fixc(CH))})")
f0 = fixc(CH)
res, log = run(redo(J, ["014"], "read", 1, 2))
check(not res["ok"] and res["error_code"] == "no_such_page" and fixc(CH) == f0 and files(CH, ["014"]) == was and status(CH)["state"] == "done",
      f"hidden pages alone: refused, nothing changed or counted ({res.get('error_code')})")
for what in ("read", "translate"):
    for fix in (True, False):   # (with the price the page agreed to; without one: an agent's first try asks for none either)
        tk = redo(J, "014", what, 1, 2) if fix else task(J, "redo", {"page": "014", "what": what})
        f0, h0 = fixc(CH), ojson(CH + "hist/014.json")
        res, log = run(tk)
        check(not res["ok"] and res["error_code"] == "no_such_page" and fixc(CH) == f0 and files(CH, ["014"]) == was and outs(log) == []
              and ojson(CH + "hist/014.json") == h0 and status(CH)["state"] == "done",
              f"one hidden page, {what}, {'with' if fix else 'without'} its price: refused as the list is, every file in its "
              f"place, nothing counted ({res.get('error_code')}, {status(CH)['state']})")
run(task(J, "edit", {"page": "014", "page_action": "show"}))
check(files(CH, ["014"]) == was and status(CH)["state"] == "done" and status(CH)["n_done"] == status(CH)["n_pages"],
      "... shown again it is the finished page it was")
f0 = fixc(CH)
res, log = run(redo(J, "016", "translate", 1, 2))
check(res["ok"] and outs(log) == ["016"] and grown(f0, fixc(CH)) == {"r": 1, "p": 1, "b": 2}, "one page as {page, what}: as before")


# ---- whose page it is: this app's translator writes on no other's
def code_of(fn):
    try:
        fn()
    except pipeline.TaskError as e:
        return e.code, str(e)
    return "", ""


own = {"options": {"who": "mix"}, "who_pages": {"001": "app", "002": "agent"}}
gate = lambda pages, what: code_of(lambda: pipeline._own_translator_gate("redo", {"pages": pages, "what": what}, own))[0]   # noqa: E731
check(gate(["001"], "translate") == "" and gate(["001", "002"], "translate") == "bad_task" and gate(["001", "002"], "read") == "",
      "a re-translate with another's page anywhere in the list: bad_task; a second reading is fine")

# ---- what comes in
MK = "ZQPAGES"
got = pipeline.check_fields("redo", {"pages": ["001", "002"], "what": "read"})
check(got == {"pages": ["001", "002"], "what": "read"} and pipeline._named_pages(got) == ["001", "002"], f"a list is handed on ({got})")
for case, bad in (("no page", []), ("no list", MK), ("a page twice", ["001", "001"]), ("a path", ["001", "../" + MK]), ("a number", [1]),
                  ("a list in it", [["001"]]), ("too many", [f"p{i}" for i in range(pipeline.MANY_PAGES + 1)])):
    code, words = code_of(lambda b=bad: pipeline.check_fields("redo", {"pages": b, "what": "read"}))
    check(code == "bad_task" and MK not in words, f"refused before the project is pulled: {case} ({words[:70]})")
for case, fields in (("page and pages", {"page": "001", "pages": ["002"], "what": "read"}), ("no what", {"pages": ["001"]}),
                     ("neither", {"what": "read"})):
    check(code_of(lambda f=fields: pipeline.check_fields("redo", f))[0] == "bad_task", f"refused: {case}")

# ---- "keep original" a person set or took away stays, in both directions, and what the page's price said is what is counted
S_ = "20261222-040000_abcde1"
REPORTS = os.path.join(root, "reports.json")
with open(REPORTS, "w", encoding="utf-8") as f:   # (the eraser leaves the letters of the drawn sound, line 3, at every erase)
    json.dump({"001": [{"units": {"3": {"fault": "not_erased"}}}] * 40}, f)
upload(S_, 1)
CS = f"ch/{U}/{S_}/"
R = {"FAKE_WORKER_REPORTS": REPORTS}
run(task(S_, "start", {"title": ""}, options={**OPTS, "sfx": True}), **R)
q = status(CS)["bx"]
res, _ = run(task(S_, "continue", {"quote_ok": {"n": q["q"]["app"], "a": q["qa"]["app"]}},
                  quote={"n": q["q"]["app"], "a": q["qa"]["app"], "credits": q.get("credits", 0)}), **R)
kept = lambda: [line(CS, "001", k).get("keep") for k in "123"]   # noqa: E731
check(res["ok"] and status(CS)["state"] == "done" and kept() == [False, False, True] and line(CS, "001", "3")["keep_why"] == "art",
      f"the app keeps a drawn sound the eraser left on the page ({res.get('error_code')}, {kept()})")


def fix(fields, b, action="edit"):
    """A fix of page 001 priced for b text boxes -> (done?, what was counted, its result)."""
    f0 = fixc(CS)
    res, _ = run(task(S_, action, {**fields, "fix_ok": {"p": 1, "b": b}}, fix={"p": 1, "b": b, "credits": 43 + 2 * b}), **R)
    return res["ok"] and status(CS)["state"] == "done", grown(f0, fixc(CS)), res.get("error_code")


edit = lambda *units: {"page": "001", "units": list(units)}   # noqa: E731
got = fix(edit({"id": 3, "keep": False}), 3)
check(got[0] and kept() == [False, False, False], f"a person unticks it: lettered ({got}, {kept()})")
for case, fields, action in (("another line translated again", edit({"id": 1, "retranslate": True}), "edit"),
                             ("a source text corrected", edit({"id": 2, "src": "なおした", "retranslate": True}), "edit"),
                             ("the page translated again", {"page": "001", "what": "translate"}, "redo"),
                             ("the page translated again as a list", {"pages": ["001"], "what": "translate"}, "redo")):
    got = fix(fields, 3, action)
    check(got[0] and got[1] == {"r": 1, "p": 1, "b": 3} and kept() == [False, False, False],
          f"{case}: still lettered, one fix of three text boxes as priced ({got}, {kept()})")
got = fix(edit({"id": 1, "keep": True}, {"id": 2, "keep": True}), 1)
check(got[0] and kept() == [True, True, False], f"a person keeps the two other lines ({got}, {kept()})")
for case, fields, action in (("the page translated again", {"page": "001", "what": "translate"}, "redo"),
                             ("the lettered line translated again", edit({"id": 3, "retranslate": True}), "edit")):
    got = fix(fields, 1, action)
    check(got[0] and got[1] == {"r": 1, "p": 1, "b": 1} and kept() == [True, True, False],
          f"{case}: the kept lines stay kept, one fix of one text box as priced ({got}, {kept()})")
f0 = fixc(CS)
for op, n, want in (("undo", 3, [False, False, False]), ("redo", 3, [True, True, False])):
    for _ in range(n):
        res, _ = run(task(S_, "edit", {"page": "001", "history": op}), **R)
    check(res["ok"] and kept() == want and fixc(CS) == f0, f"{op}, three steps: the choices go with it, free ({res.get('error_code')}, {kept()})")

# ---- nothing to translate: a page without a text box, a page whose only text box was typed, a typed box beside read lines
T_ = "20261222-040000_abcde2"
upload(T_, 4)
CT = f"ch/{U}/{T_}/"
ADD = lambda k, words: {"addbox": {"box": [10 + 40 * k, 12, 44 + 40 * k, 60], "tr": words}}   # noqa: E731
fake.blank = 2
run(task(T_, "start", {"title": ""}, options={**OPTS, "ocr": "vlm"}))
fake.blank = 0
res, _ = confirm(T_, CT)
of = lambda p: ojson(CT + "detail.enc")["pages"][int(p) - 1]["bx"]["of"]   # noqa: E731
check(res["ok"] and status(CT)["state"] == "done" and [of(p) for p in N[:4]] == [0, 0, 2, 2],
      f"four pages, no letters on the first two ({res.get('error_code')}, {[of(p) for p in N[:4]]})")
for p, words in (("002", "typed alone"), ("003", "typed beside")):
    res, _ = run(task(T_, "edit", {"page": p, **ADD(1, words)}))
    if not res["ok"]:
        raise SystemExit(f"setup: the box was not added ({res})")
typed = {p: [k for k, u in ojson(CT + f"trans/{p}.json")["units"].items() if str(u.get("tr", "")).startswith("typed")][0] for p in ("002", "003")}
check([of(p) for p in N[:4]] == [0, 1, 3, 2], f"... a typed box on the second and on the third ({[of(p) for p in N[:4]]})")


def rest():
    """Everything a refusal must leave: the lines, the pictures, the pages' steps, the record, the models."""
    return files(CT, N[:4]), [ojson(CT + f"hist/{p}.json") if has(CT + f"hist/{p}.json") else None for p in N[:4]], ojson(CT + "bill.json"), len(fake.requests)


for name, pages, b in (("no text box", "001", 0), ("a typed box alone", "002", 1), ("both in a list", ["001", "002"], 1)):
    n = len(pages) if isinstance(pages, list) else 1
    for kind, tk in (("without a price", task(T_, "redo", {**({"pages": pages} if n > 1 else {"page": pages}), "what": "translate"})),
                     ("with the price an older page shows", redo(T_, pages, "translate", n, b)),
                     ("in a project of price list 1", task(T_, "redo", {**({"pages": pages} if n > 1 else {"page": pages}), "what": "translate"}, bx=1)),
                     ("without text box prices", task(T_, "redo", {**({"pages": pages} if n > 1 else {"page": pages}), "what": "translate"}, bx=0))):
        if kind == "without text box prices":
            tk.pop("bx")
        was = rest()
        res, log = run(tk)
        check(res["error_code"] == "no_text" and rest() == was and outs(log) == [] and status(CT)["state"] == "done"
              and status(CT)["note_code"] == "redo_failed", f"{name}, translated again {kind}: no_text, nothing asked, lettered or counted ({res['error_code']})")
st0 = raw(CT + "status.json")
for kind in ("with text box prices", "without them"):   # (a project the person stopped before its last page)
    client.put_object(Bucket=B, Key=CT + "status.json", Body=json.dumps({**json.loads(st0), "state": "stopped", "note_code": "stopped", "n_done": 3}).encode())
    tk, was = redo(T_, "002", "translate", 1, 1), rest()
    if kind == "without them":
        tk.pop("bx"), tk.pop("fix")
        tk = {**tk, "envelope": task(T_, "redo", {"page": "002", "what": "translate"})["envelope"]}
    res, log = run(tk)
    st = status(CT)
    check(res["error_code"] == "no_text" and rest() == was and st["state"] == "stopped" and outs(log) == [],
          f"a stopped project {kind}: refused the same way, it stays stopped ({res['error_code']}, {st['state']})")
client.put_object(Bucket=B, Key=CT + "status.json", Body=st0)
f0, was, h0 = fixc(CT), files(CT, N[:2]), [has(CT + f"hist/{p}.json") and ojson(CT + f"hist/{p}.json") for p in N[:2]]
old = line(CT, "004")["tr"]
res, log = run(redo(T_, ["001", "002", "004"], "translate", 1, 2))
check(res["ok"] and outs(log) == ["004"] and grown(f0, fixc(CT)) == {"r": 1, "p": 1, "b": 2} and files(CT, N[:2]) == was
      and [has(CT + f"hist/{p}.json") and ojson(CT + f"hist/{p}.json") for p in N[:2]] == h0 and line(CT, "004")["tr"] != old,
      f"in a list with another page: that one alone is priced, translated and counted ({res.get('error_code')}, {outs(log)}, {grown(f0, fixc(CT))})")
f0 = fixc(CT)
res, log = run(redo(T_, ["001", "002", "004"], "translate", 3, 3))
check(res["ok"] and outs(log) == ["004"] and grown(f0, fixc(CT)) == {"r": 1, "p": 1, "b": 2},
      f"... priced for all three by an older page: the one page is counted, the rest of the hold is free again ({res.get('error_code')}, {grown(f0, fixc(CT))})")
f0, was = fixc(CT), files(CT, ["003"])
read_ = [k for k in ojson(CT + "trans/003.json")["units"] if k != typed["003"]]
res, log = run(redo(T_, "003", "translate", 1, 1))
check(res["error_code"] == "quote_changed" and files(CT, ["003"]) == was, f"two read lines and a typed one, priced for one: quote_changed ({res['error_code']})")
old = [line(CT, "003", k)["tr"] for k in read_]
res, log = run(redo(T_, "003", "translate", 1, 2))
new = [line(CT, "003", k)["tr"] for k in read_]
check(res["ok"] and grown(f0, fixc(CT)) == {"r": 1, "p": 1, "b": 2} and line(CT, "003", typed["003"])["tr"] == "typed beside"
      and all(a != b for a, b in zip(old, new)),
      f"... priced for the two lines it translates: they are new, the typed words stay ({res.get('error_code')}, {grown(f0, fixc(CT))})")
f1 = fixc(CT)
res, log = run(task(T_, "edit", {"page": "003", "history": "undo"}))
check(res["ok"] and fixc(CT) == f1 and files(CT, ["003"]) == was, f"... one ↶ takes it back, free ({res.get('error_code')})")
was = rest()
for name, tk in (("read again", redo(T_, "003", "read", 1, 2)),
                 ("one line changed", task(T_, "edit", {"page": "003", "units": [{"id": int(read_[0]), "scale": 1.2}], "fix_ok": {"p": 1, "b": 2}},
                                           fix={"p": 1, "b": 2, "credits": 47}))):
    res, log = run(tk)
    check(res["error_code"] == "quote_changed" and rest() == was, f"that page {name} letters its typed box too, priced for two of the three: quote_changed ({res['error_code']})")

# ---- one line translated again (an edit's `retranslate`): a line without an original text is not asked for either
AGAIN = lambda p, k, **more: {"id": int(k), "retranslate": True, **more}   # noqa: E731


def line_task(fields, p, b, **more):
    return task(T_, "edit", {**fields, "fix_ok": {"p": p, "b": b}}, fix={"p": p, "b": b, "credits": 40 + 3 * p + 2 * b}, **more)


alone = {"page": "002", "units": [AGAIN("002", typed["002"])]}
for name, fields in (("a typed line alone", alone), ("... with a wish", {"page": "002", "units": [AGAIN("002", typed["002"], hint="shorter")]}),
                     ("... in an edit of several pages", {"edits": [{**alone, "units": [{**alone["units"][0], "was": "typed alone"}]}], "what": "edit"})):
    for kind, tk in (("with the price an older page shows", line_task(fields, 1, 1)), ("without a price", task(T_, "edit", fields)),
                     ("in a project of price list 1", task(T_, "edit", fields, bx=1)), ("without text box prices", task(T_, "edit", fields, bx=0))):
        if kind == "without text box prices":
            tk.pop("bx")
        was = rest()
        res, log = run(tk)
        check(res["error_code"] == "no_text" and rest() == was and outs(log) == [] and status(CT)["state"] == "done"
              and status(CT)["note_code"] == "edit_failed", f"{name}, translated again {kind}: no_text, nothing asked, lettered or counted ({res['error_code']}, {status(CT)['note_code']})")
k3, f0, was, old, n0 = read_[0], fixc(CT), files(CT, ["002"]), line(CT, "003", read_[0])["tr"], len(fake.requests)
res, log = run(line_task({"page": "003", "units": [AGAIN("003", typed["003"]), AGAIN("003", k3)]}, 1, 3))
check(res["ok"] and grown(f0, fixc(CT)) == {"r": 1, "p": 1, "b": 3} and line(CT, "003", typed["003"])["tr"] == "typed beside"
      and not line(CT, "003", typed["003"]).get("redo") and line(CT, "003", k3)["tr"] != old and len(fake.requests) > n0,
      f"beside a line with an original: that one is translated, the typed words stay ({res.get('error_code')}, {grown(f0, fixc(CT))})")
f0, old = fixc(CT), line(CT, "003", k3)["tr"]
two = {"edits": [{**alone}, {"page": "003", "units": [AGAIN("003", k3)]}], "what": "edit"}
res, log = run(line_task(two, 1, 3))
check(res["ok"] and grown(f0, fixc(CT)) == {"r": 1, "p": 1, "b": 3} and outs(log) == ["003"] and files(CT, ["002"]) == was and line(CT, "003", k3)["tr"] != old,
      f"in an edit of two pages: the other page alone is priced and lettered ({res.get('error_code')}, {outs(log)}, {grown(f0, fixc(CT))})")
f0, n0 = fixc(CT), len(fake.requests)
res, log = run(line_task({"page": "002", "units": [AGAIN("002", typed["002"], scale=1.3)]}, 1, 1))
check(res["ok"] and grown(f0, fixc(CT)) == {"r": 1, "p": 1, "b": 1} and line(CT, "002", typed["002"])["tr"] == "typed alone"
      and line(CT, "002", typed["002"]).get("scale") == 1.3 and len(fake.requests) == n0,
      f"beside a new size of the same line: the size alone ({res.get('error_code')}, {grown(f0, fixc(CT))})")
f0, n0 = fixc(CT), len(fake.requests)
res, log = run(line_task({"page": "002", "units": [AGAIN("002", typed["002"], src="なおした")]}, 1, 1))
check(res["ok"] and grown(f0, fixc(CT)) == {"r": 1, "p": 1, "b": 1} and line(CT, "002", typed["002"])["tr"] != "typed alone" and len(fake.requests) > n0,
      f"with an original text typed in the same edit: translated ({res.get('error_code')}, {grown(f0, fixc(CT))}, {line(CT, '002', typed['002'])['tr']!r})")
f0, old = fixc(CT), line(CT, "002", typed["002"])["tr"]
res, log = run(line_task(alone, 1, 1))
check(res["ok"] and line(CT, "002", typed["002"])["tr"] != old and grown(f0, fixc(CT)) == {"r": 1, "p": 1, "b": 1}, f"... and from then on as any other line ({res.get('error_code')})")
for _ in range(2):
    run(task(T_, "edit", {"page": "002", "history": "undo"}))
check(line(CT, "002", typed["002"])["tr"] == "typed alone" and fixc(CT)["r"] == f0["r"] + 1, "... two ↶ bring the typed words back, free")
lay2 = ojson(CT + "layout/002.json")
unasked = lambda units, src="ja": translate.without_unasked(units, lay2, src)   # noqa: E731
t2 = int(typed["002"])
check(unasked([{"id": t2, "retranslate": True, "hint": "h", "was": "w"}]) == ([], True) and unasked([{"id": t2, "scale": 1.2}]) == ([{"id": t2, "scale": 1.2}], False)
      and unasked([{"id": t2, "retranslate": True}, {"id": 99, "retranslate": True}]) == ([{"id": 99, "retranslate": True}], False)
      and unasked([{"id": t2, "src": "", "retranslate": True}]) == ([{"id": t2, "src": ""}], False)
      and unasked([]) == ([], False), "a line the page does not have, an emptied original, nothing asked: the edit's own checks answer")
f0 = fixc(CT)
res, log = run(redo(T_, "001", "read", 1, 0))
check(status(CT)["state"] == "awaiting" and asked(status(CT)) == 2 and fixc(CT) == f0 and len(ojson(CT + "layout/001.json")["units"]) == 3,
      f"a page without a text box, read again: as before, the text it finds waits for its quote ({res.get('error_code')}, {status(CT)['state']}, {asked(status(CT))})")

count = lambda x: pipeline._text_box({"id": 1, "kind": "sfx", "low": True, "src": "a", **x}, {}, {}, {"sfx": True}, translate)   # noqa: E731
check((count({}), count({"keep": True}), count({"keep": False})) == (True, False, True),
      "a quote before the translation: an unsure sound counts, one a person keeps does not")

seen_keys, bad = status_seen.problems()
check(not bad and {"bx"} <= seen_keys, f"every status.json written here is clear by the contract ({len(status_seen.SEEN)} writes; {bad[:2]})")
fake.stop()
check.done()
