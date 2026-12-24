# SPDX-License-Identifier: AGPL-3.0-only
"""The box rule's limit in deploy/pipeline.py ("don't ask up to N credits"; CONTRACT §5.2): a start's sealed `quote_auto`
and the Worker's clear `auto` ({credits, read, box, art, pct}); at the quote point (the core's gate) the job prices its
own count with them and, within the lower of the two, confirms the quote itself and letters in the same task; else the
project rests at its quote as without a limit. Also the pure parts: the fields' checks, the price function against the
vectors the Worker shares (deploy/worker/test/box_price_vectors.json), the limit of a task. Made-up pages; no model, no
GPU, no network. Usage: <python> tests/test_deploy_box_limit.py"""
import json
import os
import sys
import time

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..")))
from tests.fake_llm import Check, FakeLLM, make_cfg, page_png, tmp_root  # noqa: E402
from transapp import headless, jobs as core_jobs  # noqa: E402
from deploy import crypt, pipeline, r2sync  # noqa: E402

check = Check()
root = tmp_root("deploy_box_limit_")
fake = FakeLLM().start()
os.environ.pop("FAKE_WORKER_DELAY", None)
os.environ.pop("FAKE_WORKER_FAIL", None)
B = "bucket"
quiet = lambda *a: None   # noqa: E731
PEM, PUB = crypt.make_pipeline_keys()
CKS = {}
MEM = os.path.join(root, "mem")
client = r2sync.FolderClient(os.path.join(root, "store"))
store = (client, B)
cfg = make_cfg(os.path.join(root, "container"), fake.url)
VECTORS = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "deploy", "worker", "test", "box_price_vectors.json")


def raw(key):
    return client.get_object(Bucket=B, Key=key)["Body"].read()


def keys(prefix):
    return [o["Key"] for o in client.list_objects_v2(Bucket=B, Prefix=prefix, MaxKeys=100000)["Contents"]]


def ojson(key):
    parts = key.split("/", 3)
    return json.loads(crypt.decrypt_bytes(CKS[parts[2]], raw(key), parts[2], parts[3]))


def factory(cfg_t, user, on_event, log):
    return headless.Session(cfg_t, user=user, on_event=on_event, log=quiet)


def task(user, job, action, fields=None, **extra):
    ck = CKS.setdefault(job, os.urandom(32))
    env = crypt.seal_task(PUB, ck, user, job, action, fields or {}, None)
    return {"user": user, "job": job, "action": action, "envelope": env, "arrived": int(time.time()), **extra}


def run(tk):
    return pipeline.work(tk, store, cfg, [PEM], session_factory=factory, throttle=0.2, log=quiet, mem_dir=MEM,
                         require_memory=False, build="abc123")


def upload(user, job, n):
    ck = CKS.setdefault(job, os.urandom(32))
    man = {"v": 1, "title": "made-up project", "files": []}
    for i in range(1, n + 1):
        obj, data = f"f{i:03d}", page_png(label=str(i))
        client.put_object(Bucket=B, Key=f"in/{user}/{job}/{obj}", Body=crypt.encrypt_bytes(ck, data, job, obj))
        man["files"].append({"obj": obj, "name": f"made-up page {i}.png", "size": len(data)})
    client.put_object(Bucket=B, Key=f"in/{user}/{job}/manifest", Body=crypt.encrypt_json(ck, man, job, "manifest"))


def status(ch):
    return json.loads(raw(ch + "status.json"))


def app(st, *names):
    return tuple(st["bx"][k]["app"] for k in names)


def has(ch, *rels):
    k = set(keys(ch))
    return all(ch + r in k for r in rels)


def none(ch, prefix):
    return not [k for k in keys(ch) if k.startswith(ch + prefix)]


def refused(fn, code="bad_task"):
    try:
        fn()
    except pipeline.TaskError as e:
        return e.code == code
    return False


OPTS = {"src": "ja", "dst": "en"}
U = "u-1"
LIST = {"read": 3, "box": 1, "art": 2, "pct": 100}


def auto(credits, **over):
    return {"credits": credits, **LIST, **over}


# ---- the pure parts: the clear `auto` and the sealed `quote_auto`
J0 = "20261210-200000_abcdef"
t_s = task(U, J0, "start", {"title": ""}, options=OPTS, bx=1, auto=auto(6))
check(pipeline.check_task(t_s)["auto"] == auto(6), "check_task takes a start's auto with bx: 1")
check(refused(lambda: pipeline.check_task({k: v for k, v in t_s.items() if k != "bx"})), "auto without bx: refused")
t_c = {**task(U, J0, "continue", {}), "bx": 2, "auto": auto(6)}
check(pipeline.check_task(t_c)["auto"] == auto(6) and pipeline.check_task({**t_c, "may_ask": 1})["auto"] == auto(6),
      "auto with a plain continue (a start that failed before any page was read, made again): taken")
check(all(refused(lambda e=e: pipeline.check_task({**t_c, **e})) for e in ({"quote": {"n": 1, "a": 0, "credits": 1}}, {"translator": "gemma"}, {"again": 1},
                                                                           {"bx": None}))
      and refused(lambda: pipeline.check_task({**task(U, J0, "edit", {}), "bx": 2, "auto": auto(6)}))
      and refused(lambda: pipeline.check_task({**task(U, J0, "redo", {}), "bx": 2, "auto": auto(6)})), "... with no other kind of continue, no edit, no redo")
check(all(refused(lambda a=a: pipeline.check_task({**t_s, "auto": a})) for a in (
    {k: v for k, v in auto(6).items() if k != "pct"}, {**auto(6), "x": 1}, auto(-1), auto(1.5), auto(True), auto(6, art=0),
    auto(6, art=101), auto(6, pct=101), auto(6, read=1001), auto(6, box=-1), auto(pipeline.QUOTE_LIMIT_MAX + 1), [6], "6")),
    "auto is exactly credits, read, box, art, pct: whole numbers in their ranges (art from 1)")
check(pipeline.check_task({**t_s, "auto": auto(0, read=0, box=0, art=1, pct=0)})["auto"]["pct"] == 0, "the lowest numbers are taken")
check(pipeline.check_task({**t_s, "auto": auto(pipeline.QUOTE_LIMIT_MAX)})["auto"]["credits"] == pipeline.QUOTE_LIMIT_MAX,
      "the budget's highest = the highest N")
check("quote_auto" in pipeline.PLAIN_FIELDS and refused(lambda: pipeline.check_task({**t_s, "quote_auto": 6}), "plain_fields"),
      "quote_auto never travels in the clear task")
check(pipeline.check_fields("start", {"title": "", "quote_auto": 30}).get("quote_auto") == 30
      and "quote_auto" not in pipeline.check_fields("start", {"title": ""}), "check_fields takes a start's sealed quote_auto")
check(pipeline.check_fields("continue", {"quote_auto": 3}) == {"quote_auto": 3}
      and all(refused(lambda f=f: pipeline.check_fields("continue", {**f, "quote_auto": 3})) for f in ({"quote_ok": {"n": 1, "a": 0}}, {"translator": "gemma"}, {"finish": "app"}))
      and refused(lambda: pipeline.check_fields("edit", {"page": "001", "units": [], "quote_auto": 3})),
      "quote_auto: a start's field, and a plain continue's")
check(all(refused(lambda v=v: pipeline.check_fields("start", {"title": "", "quote_auto": v}))
          for v in (-1, 1.5, True, "30", None, pipeline.QUOTE_LIMIT_MAX + 1)), "quote_auto: a whole number from 0 to the highest")

# ---- the pure parts: the price function, against the vectors the Worker's test reads too
with open(VECTORS, encoding="utf-8") as f:
    V = json.load(f)
bad_p = [v for v in V["price"] if pipeline._auto_price(v["p"], v["rd"], v["n"], v["a"]) != v["credits"]]
bad_c = [v for v in V["cost"] if pipeline._auto_cost(v["p"], v["rd"], v["q"], v["qa"], v["n"], v["a"]) != v["cost"]]
check(V["v"] == 1 and len(V["price"]) >= 100 and len(V["cost"]) >= 60 and not bad_p and not bad_c,
      f"_auto_price / _auto_cost give every vector's number ({len(V['price'])} + {len(V['cost'])}; wrong: {bad_p[:2]} {bad_c[:2]})")

# ---- the pure parts: a task's limit = the lower of the sealed N and the clear budget
tk = {"action": "start", "options": OPTS, "auto": auto(30)}
check(pipeline._auto_of(tk, {"quote_auto": 10}) == {**LIST, "budget": 10} and pipeline._auto_of(tk, {"quote_auto": 99}) == {**LIST, "budget": 30},
      "the budget is the lower of the sealed N and the clear credits")
check(pipeline._auto_of(tk, {}) is None and pipeline._auto_of(tk, {"quote_auto": 0}) is None
      and pipeline._auto_of({**tk, "auto": auto(0)}, {"quote_auto": 9}) is None and pipeline._auto_of({"action": "start", "options": OPTS}, {"quote_auto": 9}) is None,
      "one without the other (or either at 0): no limit")
check(pipeline._auto_of({**tk, "action": "continue"}, {"quote_auto": 9}) == {**LIST, "budget": 9}
      and pipeline._auto_of({**tk, "action": "continue"}, {}) is None
      and pipeline._auto_of({**tk, "options": {**OPTS, "who": "agent"}}, {"quote_auto": 9}) is None
      and pipeline._auto_of({**tk, "options": {**OPTS, "who": "app"}}, {"quote_auto": 9}) is not None,
      "a start, or a plain continue, of a project this app translates alone only")


class _Run:   # the store side _Bill needs for the pure check below: nothing in the store, a lock
    root = ""
    lock = __import__("threading").RLock()

    def push(self, rels):
        raise AssertionError("nothing to push")


b = pipeline._Bill(_Run(), cfg, {"action": "start", "envelope": {"ct": "AAAA"}, "bx": 1})
b.auto = {**LIST, "budget": 0}
b.rec["conf"] = b.mark
b._by_limit({})
check(b.letters and b.by_limit and not b.auto_tried, "a start this very task confirmed by its limit before (delivered again): it letters on, nothing weighed again")

# ---- within the limit: confirmed by the job itself, translated and lettered in the same task
J = "20261210-210000_abcdef"
CH = f"ch/{U}/{J}/"
upload(U, J, 3)
t1 = task(U, J, "start", {"title": "made-up project", "quote_auto": 6}, options=OPTS, bx=1, auto=auto(6))
res = run(t1)
st = status(CH)
check(res["ok"] and res["state"] == "done" and st["state"] == "done" and st["note_code"] == "" and st["n_done"] == 3,
      f"a quote of 6 within a budget of 6: the start ends done ({res.get('state')}, {res.get('error_code')}, {st.get('note_code')})")
check(app(st, "rd", "q", "ok", "n") == (3, 6, 6, 6) and st["bx"]["rf"] == 0, f"bx: 3 read, 6 confirmed, 6 lettered ({st['bx']})")
check(has(CH, "out/001.png", "out/002.png", "out/003.png", "trans/001.json"), "every page is translated and lettered")
bill = ojson(CH + "bill.json")
check(bill["conf"] and bill["conf"] in bill["ended"] and all(p["ok"] == p["n"] == 2 and p["rd"] == 1 for p in bill["pages"].values()),
      f"bill.json: the quote confirmed by this task (its mark), each page's boxes confirmed and billed ({bill['pages']})")

# ---- one credit above the budget: it rests at its quote, nothing translated
J2 = "20261210-211000_abcdef"
CH2 = f"ch/{U}/{J2}/"
upload(U, J2, 3)
res = run(task(U, J2, "start", {"title": "", "quote_auto": 5}, options=OPTS, bx=1, auto=auto(5)))
st2 = status(CH2)
check(res["state"] == "awaiting" and st2["note_code"] == "quote" and app(st2, "rd", "q", "ok", "n") == (3, 6, 0, 0)
      and none(CH2, "trans/") and none(CH2, "out/") and not ojson(CH2 + "bill.json")["conf"],
      f"a quote of 6 above a budget of 5: it rests at the quote ({res.get('state')}, {st2['bx']})")
res = run(task(U, J2, "continue", {"quote_ok": {"n": 6, "a": 0}}, bx=1, quote={"n": 6, "a": 0, "credits": 6}))
check(res["ok"] and status(CH2)["state"] == "done" and app(status(CH2), "ok", "n") == (6, 6), "... and the person's confirm goes on as always")

# ---- lowered, never raised: the sealed N below the clear budget, and the other way round; one without the other
for i, (sealed, clear, why) in enumerate(((5, 30, "the sealed N (5) below the clear budget"), (30, 5, "the clear budget (5) below the sealed N"),
                                          (None, 30, "no N sealed"), (30, None, "no clear budget"))):
    j = f"20261210-22{i}000_abcdef"
    ch = f"ch/{U}/{j}/"
    upload(U, j, 3)
    fields = {"title": "", **({"quote_auto": sealed} if sealed is not None else {})}
    extra = {"auto": auto(clear)} if clear is not None else {}
    res = run(task(U, j, "start", fields, options=OPTS, bx=1, **extra))
    s = status(ch)
    check(res["state"] == "awaiting" and s["note_code"] == "quote" and app(s, "ok", "n") == (0, 0) and none(ch, "trans/"),
          f"{why}: it rests at its quote ({res.get('state')}, {s.get('bx')})")

# ---- the project's rate (pct): reading 3 pages at 50 % = ceil(4.5) = 5; with the 6 boxes ceil(7.5) = 8: the boxes cost 3
for j, budget, want in (("20261210-230000_abcdef", 3, "done"), ("20261210-231000_abcdef", 2, "awaiting")):
    upload(U, j, 3)
    res = run(task(U, j, "start", {"title": "", "quote_auto": 99}, options=OPTS, bx=1, auto=auto(budget, pct=50)))
    check(res["state"] == want, f"at 50 %: the boxes cost 3, a budget of {budget} -> {want} ({res.get('state')})")

# ---- the same start delivered again after it ended: nothing runs, nothing is confirmed or counted twice
before, bill_before = status(CH), raw(CH + "bill.json")
res = run(t1)
check(res["state"] == "done" and status(CH)["bx"] == before["bx"] and raw(CH + "bill.json") == bill_before,
      f"a start with a limit delivered twice runs once ({res.get('state')})")

# ---- a start confirmed by its limit whose lettering fails on our side: the pages it left unfinished are marked, its
# confirm stays, and a plain continue letters them
J3 = "20261210-232000_abcdef"
CH3 = f"ch/{U}/{J3}/"
upload(U, J3, 3)
os.environ["FAKE_WORKER_FAIL"] = "typeset"
res = run(task(U, J3, "start", {"title": "", "quote_auto": 6}, options=OPTS, bx=1, auto=auto(6)))
os.environ.pop("FAKE_WORKER_FAIL", None)
s3 = status(CH3)
check(res["state"] == "failed" and app(s3, "rd", "ok", "n") == (3, 6, 0) and s3["bx"]["rf"] == 3,
      f"the lettering fails: confirmed by the limit, nothing billed, the 3 pages marked ({res.get('state')}, {s3.get('bx')})")
res = run(task(U, J3, "continue", {}, bx=1))
s4 = status(CH3)
check(res["ok"] and s4["state"] == "done" and app(s4, "rd", "ok", "n") == (3, 6, 6) and s4["bx"]["rf"] == 0,
      f"a plain continue letters what the limit confirmed; the marks are gone ({res.get('state')}, {s4.get('bx')})")

# ---- a start that fails before any page is read, then a plain continue with its limit: as that start (within the budget it goes
# on in the same task, above it it rests at its quote); without the limit it rests, as before
for i, (budget, want) in enumerate(((6, "done"), (5, "awaiting"), (None, "awaiting"))):
    j = f"20261210-24{i}000_abcdef"
    ch = f"ch/{U}/{j}/"
    upload(U, j, 3)
    os.environ["FAKE_WORKER_FAIL"] = "detect"
    res = run(task(U, j, "start", {"title": "", "quote_auto": 6}, options=OPTS, bx=1, auto=auto(6)))
    os.environ.pop("FAKE_WORKER_FAIL", None)
    s = status(ch)
    check(res["state"] == "failed" and app(s, "rd", "ok", "n") == (0, 0, 0), f"the start fails, nothing read ({res.get('state')}, {s.get('bx')})")
    res = run(task(U, j, "continue", {"quote_auto": budget} if budget else {}, bx=1, **({"auto": auto(budget)} if budget else {})))
    s = status(ch)
    check(res["state"] == want and app(s, "rd", "q", "ok", "n") == ((3, 6, 6, 6) if want == "done" else (3, 6, 0, 0)) and (want == "done" or none(ch, "trans/")),
          f"... ▶ Continue with a limit of {budget}: {want} ({res.get('state')}, {res.get('error_code')}, {s.get('bx')})")

# ---- ... and one of a project whose pages were confirmed before (the Worker sends none): what was confirmed is lettered as ever
J5 = "20261210-250000_abcdef"
CH5 = f"ch/{U}/{J5}/"
upload(U, J5, 3)
os.environ["FAKE_WORKER_FAIL"] = "typeset"
run(task(U, J5, "start", {"title": "", "quote_auto": 6}, options=OPTS, bx=1, auto=auto(6)))
os.environ.pop("FAKE_WORKER_FAIL", None)
res = run(task(U, J5, "continue", {"quote_auto": 1}, bx=1, auto=auto(1)))
check(res["ok"] and status(CH5)["state"] == "done" and app(status(CH5), "ok", "n") == (6, 6), f"confirmed boxes need no limit ({res.get('state')}, {status(CH5).get('bx')})")

# ---- a project without bx: auto is refused with it, nothing else changes
J4 = "20261210-233000_abcdef"
upload(U, J4, 2)
res = run(task(U, J4, "start", {"title": "", "quote_auto": 6}, options=OPTS, auto=auto(6)))
check(not res["ok"] and res["error_code"] == "bad_task", f"auto without bx: bad_task ({res})")

# ---- the hosted settings (deploy/modal_app.engine_env): a card that is not exclusive, requests side by side, the artwork planner on. There a
# page's first erase runs beside the translation, so after the quote point: at that point no page has its cleared picture yet. The planner makes
# the line outside every balloon a sign: a page's 2 boxes cost 3, three pages 9
was = cfg["gpu"].get("exclusive"), cfg["llm"].get("parallel"), cfg["features"].get("art_plan")
cfg["gpu"]["exclusive"], cfg["llm"]["parallel"], cfg["features"]["art_plan"] = False, 4, True
held0, asked = pipeline._Bill.held, []


def held(self, jid, pages):   # each question of the gate: how many pages, how many of them cleared by then
    asked.append((len(pages), sum(os.path.isfile(os.path.join(self.run.root, "clean", p + ".png")) for p in pages)))
    return held0(self, jid, pages)


def hosted(n, budget, m=3, action="start", prepare=True, **env):
    """a start (or a plain continue) of m pages with this limit (None: without) -> (its task, answer, status, folder in the store)"""
    j = f"20261210-26{n:02d}00_abcdef"
    if prepare:
        upload(U, j, m)
    del asked[:]
    os.environ.update(env)
    tk = task(U, j, action, {**({"title": ""} if action == "start" else {}), **({"quote_auto": budget} if budget else {})},
              **({"options": OPTS} if action == "start" else {}), bx=1, **({"auto": auto(budget)} if budget else {}))
    res = run(tk)
    for k in env:
        os.environ.pop(k)
    return tk, res, status(f"ch/{U}/{j}/"), f"ch/{U}/{j}/"


def whole(s, ch, m, boxes, read=None):
    """done, every page lettered, read once, every box confirmed and billed once"""
    b = ojson(ch + "bill.json")["pages"]
    return s["state"] == "done" and s["n_done"] == s["n_pages"] == m and app(s, "rd", "q", "ok", "n") == (m if read is None else read, boxes, boxes, boxes) \
        and s["bx"]["rf"] == 0 and all(r["rd"] <= 1 and r["n"] == r["ok"] for r in b.values()) and all(has(ch, f"out/{i:03d}.png") for i in range(1, m + 1))


pipeline._Bill.held = held
tk, res, s, ch = hosted(0, 9)
check(asked[:1] == [(3, 0)] and asked[-1:] == [(3, 3)], f"hosted: the quote point comes before the pages' first erase, the end after it ({asked})")
check(whole(s, ch, 3, 6), f"hosted, a quote of 9 within a budget of 9: confirmed, translated and lettered in the same task ({s['state']}, {s['n_done']}, {s['bx']})")
b0 = raw(ch + "bill.json")
res = run(tk)
check(res["state"] == "done" and status(ch)["bx"] == s["bx"] and raw(ch + "bill.json") == b0, "... delivered a second time: nothing runs, nothing is counted twice")

for n, budget in ((1, 8), (2, None)):   # one credit short, no limit at all: the project rests at its quote and says so
    tk, res, s, ch = hosted(n, budget)
    check(res["state"] == s["state"] == "awaiting" and s["note_code"] == "quote" and app(s, "rd", "q", "qa", "ok", "n") == (3, 6, 3, 0, 0) and s["n_done"] == 0
          and none(ch, "trans/") and none(ch, "out/") and has(ch, "clean/001.png", "clean/002.png", "clean/003.png") and not ojson(ch + "bill.json")["conf"],
          f"hosted, a budget of {budget}: it rests at its quote, never \"done\" ({s['state']}, {s['bx']})")
    j = ch.split("/")[2]
    res = run(task(U, j, "continue", {"quote_ok": {"n": 6, "a": 3}}, bx=1, quote={"n": 6, "a": 3, "credits": 9}))
    check(res["ok"] and whole(status(ch), ch, 3, 6), f"... and the person's confirm letters them ({status(ch)['bx']})")

tk, res, s, ch = hosted(3, 6, FAKE_WORKER_NONE="002")   # a page without text: read, erased, a picture, no box
check(whole(s, ch, 3, 4), f"hosted, one page without a text box: two pages' boxes are confirmed ({s['state']}, {s['n_done']}, {s['bx']})")
tk, res, s, ch = hosted(4, 5, FAKE_WORKER_NONE="002")
check(s["state"] == "awaiting" and app(s, "rd", "q", "ok", "n") == (3, 4, 0, 0), f"... a credit short: it rests at its quote ({s['state']}, {s['bx']})")
tk, res, s, ch = hosted(5, 1, m=2, FAKE_WORKER_NONE="001,002")
check(whole(s, ch, 2, 0), f"... no text on any page: done, nothing to confirm ({s['state']}, {s['n_done']}, {s['bx']})")

tk, res, s, ch = hosted(6, 9, FAKE_WORKER_DOUBT="2,3")   # pieces the translator model reads again: before the quote point
check(asked[:1] == [(3, 0)] and whole(s, ch, 3, 6), f"hosted, with a second reading: weighed after it ({asked[:1]}, {s['state']}, {s['bx']})")

for n, what in ((7, "inpaint"), (8, "typeset")):   # our side fails after the quote point: what the limit confirmed stays, a plain continue goes on from there
    tk, res, s, ch = hosted(n, 9, FAKE_WORKER_FAIL=what)
    check(s["state"] == "failed" and app(s, "ok", "n") == (6, 0) and none(ch, "out/"), f"hosted, the {what} step fails: confirmed, nothing billed for boxes ({s['state']}, {s['bx']})")
    tk, res, s, ch = hosted(n, None, action="continue", prepare=False)
    check(whole(s, ch, 3, 6), f"... ▶ Continue brings it to its end, the reading billed once ({s['state']}, {s['n_done']}, {s['bx']})")

for n, (budget, want) in enumerate(((6, "done"), (5, "awaiting")), 9):   # a page hidden before anything was read: in no quote and never read
    tk, res, s, ch = hosted(n, 9, FAKE_WORKER_FAIL="detect")
    res = run(task(U, ch.split("/")[2], "edit", {"page": "003", "page_action": "hide"}, bx=1))
    check(ojson(ch + "job.json").get("hidden") == ["003"], f"a page is hidden, the project failed as before ({ojson(ch + 'job.json').get('hidden')}, {res['state']})")
    tk, res, s, ch = hosted(n, budget, action="continue", prepare=False)
    check(asked[:1] == [(2, 0)] and s["state"] == want and app(s, "rd", "q", "ok", "n") == ((2, 4, 4, 4) if want == "done" else (2, 4, 0, 0)) and not has(ch, "trans/003.json")
          and not has(ch, "out/003.png"), f"hosted, a hidden page: 2 pages weighed, a budget of {budget}: {want} ({asked[:1]}, {s['state']}, {s['bx']})")


class Gone(BaseException):
    """The container is taken away: nothing more reaches the store."""


put0, hook0 = client.put_object, __import__("threading").excepthook
__import__("threading").excepthook = lambda a: None if a.exc_type is Gone else hook0(a)   # (the progress thread goes with it)
for n, part in ((11, "bill.json"), (12, "clean/"), (13, "trans/"), (14, "out/")):   # taken right after the confirm, at the first erased page, line, picture
    gone = []

    def put(Bucket, Key, Body, *a, **kw):
        if gone:
            raise Gone()
        got = put0(Bucket, Key, Body, *a, **kw)
        if Key.startswith(f"ch/{U}/{Key.split('/')[2]}/{part}") and (part != "bill.json" or json.loads(crypt.decrypt_bytes(CKS[Key.split("/")[2]], raw(Key), Key.split("/")[2], part))["conf"]):
            gone.append(Key)
            raise Gone()
        return got

    client.put_object = put
    try:
        tk = hosted(n, 9)[0]
    except Gone:
        tk = None
    client.put_object = put0
    ch = f"ch/{U}/20261210-26{n:02d}00_abcdef/"
    conf = has(ch, "bill.json") and ojson(ch + "bill.json")["conf"]
    check(gone and conf, f"hosted, a container taken at its first {part}: the confirm is in the store ({gone[:1]}, {bool(conf)})")
    tk, res, s, ch = hosted(n, None, action="continue", prepare=False)
    check(whole(s, ch, 3, 6), f"... and the next one brings it to its end, every page and box counted once ({s['state']}, {s['n_done']}, {s['bx']})")
__import__("threading").excepthook = hook0

tk, res, s, ch = hosted(15, 9, FAKE_WORKER_FAIL_PAGE="detect:002")   # a page whose reading fails ends the run, as ever: nothing weighed
check(s["state"] == "failed" and not asked and app(s, "ok", "n") == (0, 0), f"hosted, a page can't be read: failed, no question asked yet ({s['state']}, {asked}, {s['bx']})")
tk, res, s, ch = hosted(15, 9, action="continue", prepare=False)
check(asked[:1] == [(3, 0)] and whole(s, ch, 3, 6), f"... ▶ Continue with the limit reads the rest and weighs all three ({asked[:1]}, {res}, {s['state']}, {s['bx']})")

pipeline._Bill.held = held0

# ... the pure part: asked once, never at the run's end; a page without a reading or without text keeps no other from being weighed
page = {"read": False, "laid": True, "hidden": False, "of": 2, "signs": 0, "hand": 0, "hk": [], "bk": [1, 2]}
bare = {"laid": False, "of": 0, "bk": []}
for now, budget, want in (({"001": page, "002": page}, 4, {"001": 2, "002": 2}), ({"001": page, "002": page}, 3, {}), ({"001": page, "002": {**page, **bare}}, 2, {"001": 2}),
                          ({"001": page, "002": {**page, **bare, "laid": True}}, 2, {"001": 2, "002": 0}), ({"001": page, "002": {**page, **bare}}, 1, {})):
    b = pipeline._Bill(_Run(), cfg, {"action": "start", "envelope": {"ct": "AAAA"}, "bx": 1})
    b.auto, b.save = {**LIST, "budget": budget}, lambda push=False: None
    b._by_limit(now, ("001", "002"))
    got = {p: r["ok"] for p, r in b.rec["pages"].items()}
    b.auto["budget"] = 99
    b._by_limit({"001": {**page, "read": True}, "002": {**page, "read": True}}, ("001", "002"))
    check(got == want == {p: r["ok"] for p, r in b.rec["pages"].items()} and bool(want) == bool(b.letters) == bool(b.by_limit) == bool(b.rec["conf"]),
          f"boxes {[c['of'] for c in now.values()]}, read {[c['laid'] for c in now.values()]}, a budget of {budget}: confirmed {got}, and nothing later")
cfg["gpu"]["exclusive"], cfg["llm"]["parallel"], cfg["features"]["art_plan"] = was

fake.stop()
check.done()
