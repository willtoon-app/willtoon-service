# SPDX-License-Identifier: AGPL-3.0-only
"""The box rule: a page beyond its room loses its old picture in held() itself (CONTRACT §5.2 "A page beyond its room
keeps no lettered picture"; deploy/pipeline.py _Bill.drop_over). The task-end drop
(_box_rest) does not run when the container is cut after the core's call, and _count (in close) caps at ok only: so
when n < ok, a page whose lines are newer than its picture would be billed from that old picture - billed, never drawn.
Made-up project: the model leaves line 2 of every page empty (a bare tag) at the confirm, so page 002 has ok 2, n 1. A
paid edit of page 002 fills line 2 by hand and sets kept line 3 to be lettered (extra n 1); its picture's put fails
(code store): the store has the new lines beside the old picture, on which line 2 is empty. A plain continue cut after
the core's call (a BaseException where _box_rest starts) bills nothing and takes the old picture away; a plain continue
then rests at the quote, and its confirm letters page 002 again and bills it. Since B (_Run.old_pictures_first) the
failed paid edit's old picture went before its new lines: the test checks that, then puts it back by hand (a store a
push before B left, or a lost delete) for held()'s drop.
B: a free edit fills a confirmed box that was not billed (line 2,
n < ok) and its container is killed between the lines' put and the picture's put. The old picture went first, so the
next ▶ Continue letters page 002 from the new lines and bills the box only with its new picture (before B: billed from
the old picture, on which line 2 is empty).
B, the counts: a free line edit of page 002 whose lines' put fails after its old picture went: the status written with
the project's old counts (_kept_done) does not count page 002 as finished (_Run.pictures_lost), and ▶ Continue letters
it again with nothing more billed. A refused delete of that old picture stops the push before the new lines: the
store stays wholly old. A page delete whose delete of the page's lines is refused after its picture went: the status
with the old counts does not count that page as finished (push_end records each delete as it goes).
A ➕ cut between its lines' put and its layout's put leaves a line with its own frame and no layout unit: the
letterer letters layout units only (the fake worker does the
same), _box_page counts layout units only, so it is neither drawn nor billed. A free ➕: ▶ Continue letters the page from
its layout, the ➕ sent again lands whole and free. A paid ➕ on a page with n < ok (where a box counted but not drawn
would bill): nothing billed, its confirmed count not raised, until the ➕ sent again lands whole: billed once, within
what it confirmed.
The live progress: the real _Progress.flush runs just before the end push, then the
container is killed. A free edit that takes away a line lettered but not billed yet (set kept again) sends no picture
before its lines, so the store keeps the old lines with the old picture, and ▶ Continue bills the line only from a
picture that shows it. The same for a page with no picture in the store that an edit letters for the first time (an
edit / redo never sends a picture before its lines). A confirm's progress still sends the pages it letters for the
first time, and its status counts them. The same edit killed later (between its lines' put and its picture's put,
nothing after the cut written): the status the store keeps never counts the page whose picture went (n_done).
Made-up pages; no model, no GPU, no network."""
import json
import os
import sys
import time

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..")))
from tests.fake_llm import Check, FakeLLM, make_cfg, page_png, tmp_root  # noqa: E402
from transapp import headless  # noqa: E402
from deploy import crypt, pipeline, r2sync  # noqa: E402

check = Check()
root = tmp_root("deploy_boxsc_")
fake = FakeLLM().start()
for k in ("FAKE_WORKER_DELAY", "FAKE_WORKER_FAIL", "FAKE_WORKER_HOLD"):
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
J = "20261211-110000_abcdef"
CH = f"ch/{U}/{J}/"
J2 = "20261211-110001_abcdef"
CH2 = f"ch/{U}/{J2}/"
J3 = "20261211-110002_abcdef"
CH3 = f"ch/{U}/{J3}/"
J4 = "20261211-110003_abcdef"
CH4 = f"ch/{U}/{J4}/"
J5 = "20261211-110004_abcdef"
CH5 = f"ch/{U}/{J5}/"
J6 = "20261211-110005_abcdef"
CH6 = f"ch/{U}/{J6}/"
J7 = "20261211-110006_abcdef"
CH7 = f"ch/{U}/{J7}/"
J8 = "20261211-110007_abcdef"
CH8 = f"ch/{U}/{J8}/"


class Killed(BaseException):
    pass


def raw(key):
    try:
        return client.get_object(Bucket=B, Key=key)["Body"].read()
    except Exception:   # noqa: BLE001
        return None


def ojson(key):
    parts = key.split("/", 3)
    return json.loads(crypt.decrypt_bytes(CKS[parts[2]], raw(key), parts[2], parts[3]))


def factory(cfg_t, user, on_event, log):
    return headless.Session(cfg_t, user=user, on_event=on_event, log=quiet)


def task(action, fields=None, job=None, **extra):
    job = job or J
    ck = CKS.setdefault(job, os.urandom(32))
    env = crypt.seal_task(PUB, ck, U, job, action, fields or {}, None)
    return {"user": U, "job": job, "action": action, "envelope": env, "arrived": int(time.time()), "bx": 1, **extra}


FAIL = {"key": None, "hits": 0}
orig_put = client.put_object


KILL = {"lines": None, "pic": None, "armed": False, "hits": 0, "die": False, "dead": False}


def put(**kw):
    if KILL["dead"]:   # (die: the container is gone, nothing after the cut reaches the store, its failure path neither)
        raise Killed("made-up container already killed")
    if FAIL["key"] and kw["Key"].endswith(FAIL["key"]):
        FAIL["hits"] += 1
        raise OSError("made-up store error")
    if KILL["lines"] and kw["Key"].endswith(KILL["lines"]):
        KILL["armed"] = True   # (the page's lines went: a put of its picture after them is cut off)
    elif KILL["armed"] and kw["Key"].endswith(KILL["pic"]):
        KILL["hits"] += 1
        KILL["dead"] = KILL["die"]
        raise Killed("made-up container killed between the lines' put and the picture's put")
    return orig_put(**kw)


client.put_object = put
DFAIL = {"key": None, "hits": 0}
orig_del = client.delete_object


def dele(**kw):
    if KILL["dead"]:
        raise Killed("made-up container already killed")
    if DFAIL["key"] and kw["Key"].endswith(DFAIL["key"]):
        DFAIL["hits"] += 1
        raise OSError("made-up store error on a delete")
    return orig_del(**kw)


client.delete_object = dele
CUT = {"on": False, "hits": 0}
orig_rest = pipeline._box_rest


def cut_rest(*a, **kw):
    if CUT["on"]:
        CUT["hits"] += 1
        raise Killed("made-up container cut after the core's call")
    return orig_rest(*a, **kw)


pipeline._box_rest = cut_rest
# the live progress's last write just before the end push (the real _Progress.flush, with the task's action), then
# (kill) a container killed before the end push sends anything
PROG = {"on": None, "kill": False, "hits": 0, "sent": None, "new": None, "n_done": None}
orig_push_end = pipeline._Run.push_end


def push_end_prog(self, sess, *a, **kw):
    if PROG["on"]:
        if PROG["kill"] and PROG["hits"]:   # (work()'s own end after the kill: the container is gone, nothing runs)
            raise Killed("made-up container already killed")
        PROG["hits"] += 1
        try:   # (page 002's picture was lettered again in this run: the case the progress rule is for)
            st = os.stat(os.path.join(self.root, "out/002.png"))
            PROG["new"] = r2sync.changed(self.root, "out/002.png", (st.st_size, st.st_mtime_ns), self.base)
        except OSError:
            PROG["new"] = False
        live = object.__new__(pipeline._Progress)   # (its fields alone: no thread, no clock)
        live.__dict__.update(run=self, sess=sess, say=quiet, action=PROG["on"], writes=0)
        live.flush()
        PROG["sent"] = sorted(r for r in self.sent if r.startswith("out/") and r.endswith(".png"))
        PROG["n_done"] = self.counts()[1]   # (what the progress's status.json just told)
        if PROG["kill"]:
            raise Killed("made-up container killed after a progress write, before the end push")
    return orig_push_end(self, sess, *a, **kw)


pipeline._Run.push_end = push_end_prog


def run(tk, throttle=0.2):
    return pipeline.work(tk, store, cfg, [PEM], session_factory=factory, throttle=throttle, log=quiet, mem_dir=MEM,
                         require_memory=False, build="abc123")


def upload(n, J=J):
    ck = CKS.setdefault(J, os.urandom(32))
    man = {"v": 1, "title": "made-up project", "files": []}
    for i in range(1, n + 1):
        obj, data = f"f{i:03d}", page_png(label=str(i))
        orig_put(Bucket=B, Key=f"in/{U}/{J}/{obj}", Body=crypt.encrypt_bytes(ck, data, J, obj))
        man["files"].append({"obj": obj, "name": f"made-up page {i}.png", "size": len(data)})
    orig_put(Bucket=B, Key=f"in/{U}/{J}/manifest", Body=crypt.encrypt_json(ck, man, J, "manifest"))


def status(ch=CH):
    return json.loads(raw(ch + "status.json"))


def rec(p="002", ch=CH):
    x = ojson(ch + "bill.json")
    return {k: x["pages"][p][k] for k in ("ok", "n")}


def confirm(job=J, ch=CH):
    st = status(ch)
    q, qa = st["bx"]["q"]["app"], st["bx"]["qa"]["app"]
    return run(task("continue", {"quote_ok": {"n": q, "a": qa}}, job=job, quote={"n": q, "a": qa, "credits": q + qa})), q


try:
    upload(2)
    fake.lines, fake.replies = {2: "[캡션]"}, 0   # the model leaves piece 2 empty (a bare tag) on every page
    run(task("start", {"title": ""}, options=OPTS))
    r0, q0 = confirm()
    fake.lines = None
    rec0, pic0 = rec(), raw(CH + "out/002.png")
    check(r0.get("state") == "done" and rec0 == {"ok": 2, "n": 1} and pic0 is not None,
          f"set-up: confirmed ({q0}), page 002 lettered with line 2 empty: ok 2, n 1 ({r0.get('state')}, {rec0})")

    # a paid edit (line 2 filled by hand, kept line 3 to be lettered: 1 box beyond the room) whose picture's put fails
    FAIL["key"], FAIL["hits"] = f"{J}/out/002.png", 0
    r1 = run(task("edit", {"page": "002", "units": [{"id": 2, "tr": "filled by hand"}, {"id": 3, "keep": False, "tr": "a sound"}],
                           "extra_ok": {"n": 1}}, extra={"n": 1, "credits": 1}))
    FAIL["key"] = None
    rec1 = rec()
    tr1 = ojson(CH + "trans/002.json")["units"]
    check(FAIL["hits"] >= 1 and r1.get("error_code") == "store" and rec1 == rec0 and raw(CH + "out/002.png") is None
          and tr1["2"].get("tr") == "filled by hand",
          f"the paid edit's picture put fails: code store, nothing billed, its new lines in the store and (B) the old "
          f"picture gone before them ({FAIL['hits']} refused, {r1.get('error_code')}, {rec1})")
    orig_put(Bucket=B, Key=CH + "out/002.png", Body=pic0)   # (a store a push before B left: the old picture beside them)
    pic1 = raw(CH + "out/002.png")

    # a plain continue cut after the core's call: held() alone takes the old picture away, nothing billed from it
    CUT["on"], CUT["hits"] = True, 0
    try:
        run(task("continue", {}))
    except Killed:   # (work() raises a BaseException again after its wipe, as a real cut ends the process)
        pass
    CUT["on"] = False
    rec2, pic2 = rec(), raw(CH + "out/002.png")
    check(CUT["hits"] == 1 and rec2 == rec1 and pic2 is None,
          f"a continue cut after the core bills nothing from the old picture and leaves none (record {rec1} -> {rec2}, "
          f"picture in the store {pic2 is not None}, {CUT['hits']} cut)")

    # the next plain continue rests at the quote; its confirm letters page 002 again and bills what it draws
    r3 = run(task("continue", {}))
    st3 = status()
    check(r3.get("state") == "awaiting" and st3.get("note_code") == "quote" and raw(CH + "out/002.png") is None
          and rec() == rec1,
          f"a plain continue then rests at the quote, page 002 not lettered, nothing billed ({r3.get('state')} "
          f"{st3.get('note_code')}, {rec()})")
    r4, q4 = confirm()
    rec4, pic4 = rec(), raw(CH + "out/002.png")
    check(r4.get("state") == "done" and pic4 is not None and pic4 != pic0 and rec4["n"] == rec4["ok"] == 3,
          f"its confirm ({q4}) letters page 002 again and bills it: ok 3, n 3 ({r4.get('state')}, {rec4}, "
          f"new picture {pic4 is not None and pic4 != pic0})")

    # B, the section 3 residual: a free edit fills line 2 (confirmed, not billed), killed between its lines and picture
    upload(2, J2)
    fake.lines, fake.replies = {2: "[캡션]"}, 0
    run(task("start", {"title": ""}, job=J2, options=OPTS))
    r5, q5 = confirm(J2, CH2)
    fake.lines = None
    rec5, pic5 = rec(ch=CH2), raw(CH2 + "out/002.png")
    check(r5.get("state") == "done" and rec5 == {"ok": 2, "n": 1} and pic5 is not None,
          f"B set-up: page 002 lettered with line 2 empty: ok 2, n 1 ({r5.get('state')}, {rec5})")
    KILL.update(lines=f"{J2}/trans/002.json", pic=f"{J2}/out/002.png", armed=False, hits=0)
    try:   # (no progress write in this run: the picture goes in push_end, after the lines)
        run(task("edit", {"page": "002", "units": [{"id": 2, "tr": "filled by hand"}]}, job=J2), throttle=3600)
    except Killed:
        pass
    KILL.update(lines=None, pic=None, armed=False)
    rec6, pic6 = rec(ch=CH2), raw(CH2 + "out/002.png")
    tr6 = ojson(CH2 + "trans/002.json")["units"]
    check(KILL["hits"] >= 1 and tr6["2"].get("tr") == "filled by hand" and pic6 is None and rec6 == rec5,
          f"B: the free edit killed after its lines' put leaves its new lines and no old picture, nothing billed "
          f"({KILL['hits']} cut, picture in the store {pic6 is not None}, {rec6})")
    r7 = run(task("continue", {}, job=J2))
    rec7, pic7 = rec(ch=CH2), raw(CH2 + "out/002.png")
    check(rec7["n"] <= rec5["n"] or (pic7 is not None and pic7 != pic5),
          f"B: ▶ Continue bills line 2 only with a picture lettered for it (record {rec5} -> {rec7}, new picture "
          f"{pic7 is not None and pic7 != pic5})")
    check(r7.get("state") == "done" and rec7 == {"ok": 2, "n": 2} and pic7 is not None and pic7 != pic5,
          f"B: ▶ Continue letters page 002 from the new lines and bills the box ({r7.get('state')}, {rec7})")

    # B, the counts: a free line edit whose lines' put fails after its old picture went
    upload(2, J3)
    run(task("start", {"title": ""}, job=J3, options=OPTS))
    r8, q8 = confirm(J3, CH3)
    rec8, pic8, st8 = rec(ch=CH3), raw(CH3 + "out/002.png"), status(CH3)
    check(r8.get("state") == "done" and st8.get("n_done") == 2 and pic8 is not None,
          f"B counts set-up: both pages lettered ({r8.get('state')}, n_done {st8.get('n_done')}, {rec8})")
    FAIL["key"], FAIL["hits"] = f"{J3}/trans/002.json", 0
    r9 = run(task("edit", {"page": "002", "units": [{"id": 1, "tr": "a line by hand"}]}, job=J3))
    FAIL["key"] = None
    st9 = status(CH3)
    check(FAIL["hits"] >= 1 and r9.get("error_code") == "store" and raw(CH3 + "out/002.png") is None
          and raw(CH3 + "out/001.png") is not None and st9.get("n_done") == 1 and st9.get("n_pages") == 2
          and rec(ch=CH3) == rec8,
          f"B: the lines' put fails after the old picture went: the status counts only the pictures the store has "
          f"({r9.get('error_code')}, n_done {st9.get('n_done')}/{st9.get('n_pages')}, {rec(ch=CH3)})")
    r10 = run(task("continue", {}, job=J3))
    st10 = status(CH3)
    check(r10.get("state") == "done" and st10.get("n_done") == 2 and raw(CH3 + "out/002.png") is not None
          and rec(ch=CH3) == rec8,
          f"B: ▶ Continue letters page 002 again, nothing more billed ({r10.get('state')}, n_done {st10.get('n_done')}, "
          f"{rec8} -> {rec(ch=CH3)})")
    pic10, tr10 = raw(CH3 + "out/002.png"), raw(CH3 + "trans/002.json")
    DFAIL["key"], DFAIL["hits"] = f"{J3}/out/002.png", 0
    r11 = run(task("edit", {"page": "002", "units": [{"id": 1, "tr": "a refused line"}]}, job=J3))
    DFAIL["key"] = None
    st11 = status(CH3)
    check(DFAIL["hits"] >= 1 and r11.get("error_code") == "store" and raw(CH3 + "out/002.png") == pic10
          and raw(CH3 + "trans/002.json") == tr10 and st11.get("n_done") == 2 and rec(ch=CH3) == rec8,
          f"B: a refused delete of the old picture stops the push before the new lines: the store stays wholly old "
          f"({DFAIL['hits']} refused, {r11.get('error_code')}, n_done {st11.get('n_done')}, {rec(ch=CH3)})")

    # a page delete stopped at the delete of its lines, after its picture went
    upload(3, J4)
    run(task("start", {"title": ""}, job=J4, options=OPTS))
    r12, q12 = confirm(J4, CH4)
    st12 = status(CH4)
    check(r12.get("state") == "done" and st12.get("n_done") == 3,
          f"page delete set-up: three pages lettered ({r12.get('state')}, n_done {st12.get('n_done')})")
    DFAIL["key"], DFAIL["hits"] = f"{J4}/trans/003.json", 0
    r13 = run(task("edit", {"page": "003", "page_action": "delete", "confirm": True}, job=J4))
    DFAIL["key"] = None
    st13 = status(CH4)
    have = [p for p in ("001", "002", "003") if raw(CH4 + f"out/{p}.png") is not None]
    check(DFAIL["hits"] >= 1 and r13.get("error_code") == "store" and raw(CH4 + "out/003.png") is None
          and st13.get("n_done") == len(have) == 2,
          f"a page delete stopped at its lines after its picture went: the status counts only the pictures the store "
          f"has ({r13.get('error_code')}, n_done {st13.get('n_done')}, pictures {have})")

    # ➕ cut between its lines' put and its layout's put: the store holds a line with its own frame and
    # no layout unit. The letterer letters layout units only (real_letter_probe.py: the real one draws no such line),
    # _box_page counts layout units only: nothing drawn, nothing billed; a paid ➕ is billed once, within what it
    # confirmed, only when it is sent again and lands whole.
    def lines_only(ch):
        units = {str(u.get("id")) for u in ojson(ch + "layout/002.json").get("units") or []}
        return sorted(k for k in ojson(ch + "trans/002.json")["units"] if k not in units)

    def fit_ids(ch):
        return sorted(ojson(ch + "out/002_fit.json")) if raw(ch + "out/002_fit.json") is not None else None

    def addcut(job, ch, fields, **extra):
        KILL.update(lines=f"{job}/trans/002.json", pic=f"{job}/layout/002.json", armed=False, hits=0)
        try:
            run(task("edit", fields, job=job, **extra), throttle=3600)
        except Killed:
            pass
        KILL.update(lines=None, pic=None, armed=False)
        return KILL["hits"]

    upload(2, J5)
    run(task("start", {"title": ""}, job=J5, options=OPTS))
    r14, q14 = confirm(J5, CH5)
    rec14, fit14 = rec(ch=CH5), fit_ids(CH5)
    check(r14.get("state") == "done" and rec14["n"] == rec14["ok"] >= 1 and lines_only(CH5) == [],
          f"➕ cut set-up: page 002 lettered and billed ({r14.get('state')}, {rec14}, fit {fit14})")
    hits = addcut(J5, CH5, {"page": "002", "addbox": {"box": [10, 10, 80, 80], "tr": "added"}})
    lo15 = lines_only(CH5)
    check(hits >= 1 and len(lo15) == 1 and ojson(CH5 + "trans/002.json")["units"][lo15[0]].get("box")
          and raw(CH5 + "out/002.png") is None and rec(ch=CH5) == rec14,
          f"a free ➕ cut after its lines' put, before its layout's put: a framed line with no layout unit, no picture "
          f"(B), nothing billed ({hits} cut, lines only {lo15}, {rec(ch=CH5)})")
    r16 = run(task("continue", {}, job=J5))
    fit16 = fit_ids(CH5)
    check(r16.get("state") == "done" and raw(CH5 + "out/002.png") is not None and fit16 == fit14
          and lo15[0] not in (fit16 or []) and rec(ch=CH5) == rec14,
          f"▶ Continue letters page 002 from its layout: the cut line not drawn, nothing billed ({r16.get('state')}, "
          f"fit {fit14} -> {fit16}, {rec14} -> {rec(ch=CH5)})")
    r17 = run(task("edit", {"page": "002", "addbox": {"box": [10, 10, 80, 80], "tr": "added"}}, job=J5))
    fit17, lo17 = fit_ids(CH5), lines_only(CH5)
    check(r17.get("state") == "done" and lo17 == [] and lo15[0] in (fit17 or []) and rec(ch=CH5) == rec14,
          f"the ➕ sent again lands whole (its unit takes the cut line's id) and is lettered, free: nothing billed "
          f"({r17.get('state')}, fit {fit17}, lines only {lo17}, {rec(ch=CH5)})")

    upload(2, J6)
    fake.lines, fake.replies = {2: "[캡션]"}, 0   # n < ok (line 2 empty): a line counted but not drawn would bill here
    run(task("start", {"title": ""}, job=J6, options=OPTS))
    r18, q18 = confirm(J6, CH6)
    fake.lines = None
    for i in range(pipeline.BOX_FREE_ADD):   # the free added boxes first: the next one is paid
        run(task("edit", {"page": "002", "addbox": {"box": [10 + 90 * i, 10, 80 + 90 * i, 80], "tr": f"free {i}"}}, job=J6))
    rec18, fit18 = rec(ch=CH6), fit_ids(CH6)
    check(r18.get("state") == "done" and rec18 == {"ok": 2, "n": 1} and lines_only(CH6) == [] and len(fit18 or []) >= 4,
          f"paid ➕ set-up: page 002 with line 2 empty (ok 2, n 1), {pipeline.BOX_FREE_ADD} free added boxes lettered "
          f"({rec18}, fit {fit18})")
    paid = {"page": "002", "addbox": {"box": [12, 300, 200, 360], "tr": "added and paid"}, "extra_ok": {"n": 1}}
    hits = addcut(J6, CH6, paid, extra={"n": 1, "credits": 1})
    lo19 = lines_only(CH6)
    check(hits >= 1 and len(lo19) == 1 and raw(CH6 + "out/002.png") is None and rec(ch=CH6) == rec18,
          f"a paid ➕ (price shown, 1 box) cut after its lines' put, before its layout's put: nothing billed, the "
          f"confirmed count not raised ({hits} cut, lines only {lo19}, {rec18} -> {rec(ch=CH6)})")
    r20 = run(task("continue", {}, job=J6))
    fit20, rec20 = fit_ids(CH6), rec(ch=CH6)
    check(r20.get("state") == "done" and fit20 == fit18 and lo19[0] not in (fit20 or []) and rec20 == rec18,
          f"▶ Continue: the cut paid line not drawn and not billed, no box without a price ({r20.get('state')}, "
          f"fit {fit18} -> {fit20}, {rec18} -> {rec20})")
    r21 = run(task("edit", paid, job=J6, extra={"n": 1, "credits": 1}))
    fit21, rec21 = fit_ids(CH6), rec(ch=CH6)
    check(r21.get("state") == "done" and lo19[0] in (fit21 or []) and rec21 == {"ok": rec18["ok"] + 1, "n": rec18["n"] + 1},
          f"the paid ➕ sent again lands whole: drawn and billed once, within what it confirmed (cap {rec18['ok']} -> "
          f"{rec21['ok']}, n {rec18['n']} -> {rec21['n']}; {r21.get('state')} {r21.get('error_code')}, fit {fit21})")

    # the live progress sends no re-lettered picture before its lines. Edit A fills the
    # empty line 2 (free: lettered, billed at the next task that holds credits), edit B sets it kept again and is killed
    # after a progress write, before the end push. Before the fix that write sent B's picture (line 2 not drawn) beside
    # A's lines (line 2 filled), and ▶ Continue billed line 2 from a picture that does not show it.
    upload(2, J7)
    fake.lines, fake.replies = {2: "[캡션]"}, 0
    run(task("start", {"title": ""}, job=J7, options=OPTS))
    PROG.update(on="continue", kill=False, hits=0, sent=None)   # (a confirm letters its pages for the first time)
    r22, q22 = confirm(J7, CH7)
    PROG["on"] = None
    fake.lines = None
    check(r22.get("state") == "done" and rec(ch=CH7) == {"ok": 2, "n": 1} and PROG["hits"] >= 1
          and PROG["sent"] == ["out/001.png", "out/002.png"] and PROG["n_done"] == 2,
          f"progress set-up: confirmed, line 2 empty (ok 2, n 1); the confirm's live progress still sends the pages it "
          f"letters for the first time and its status counts them ({rec(ch=CH7)}, progress sent {PROG['sent']}, "
          f"n_done {PROG['n_done']})")
    r23 = run(task("edit", {"page": "002", "units": [{"id": 2, "tr": "filled by hand"}]}, job=J7))
    pic23, fit23 = raw(CH7 + "out/002.png"), fit_ids(CH7)
    check(r23.get("state") == "done" and "2" in (fit23 or []) and rec(ch=CH7) == {"ok": 2, "n": 1},
          f"edit A fills line 2: lettered, not billed yet ({r23.get('state')}, fit {fit23}, {rec(ch=CH7)})")
    PROG.update(on="edit", kill=True, hits=0, sent=None)
    try:
        run(task("edit", {"page": "002", "units": [{"id": 2, "keep": True}]}, job=J7))
    except Killed:
        pass
    PROG.update(on=None, kill=False)
    check(PROG["hits"] >= 1 and PROG["new"] is True and PROG["sent"] == [] and raw(CH7 + "out/002.png") == pic23
          and ojson(CH7 + "trans/002.json")["units"]["2"].get("tr") == "filled by hand",
          f"edit B killed after a progress write: the progress sent no picture of the page whose lines it changed; the "
          f"store holds A's lines and A's picture (lettered again {PROG['new']}, progress sent {PROG['sent']})")
    # the same edit, its progress write done, killed later: between its lines' put and its picture's put (A's picture
    # went first, old_pictures_first), nothing after the cut written. The status the store keeps (the progress's) never
    # counts a finished page whose picture the store has lost
    PROG.update(on="edit", kill=False, hits=0, sent=None)
    KILL.update(lines=f"{J7}/trans/002.json", pic=f"{J7}/out/002.png", armed=False, hits=0, die=True)
    try:
        run(task("edit", {"page": "002", "units": [{"id": 2, "keep": True}]}, job=J7))
    except Killed:
        pass
    KILL.update(lines=None, pic=None, armed=False, die=False, dead=False)
    PROG.update(on=None)
    st7 = status(CH7)
    pics7 = [pg for pg in ("001", "002") if raw(CH7 + f"out/{pg}.png") is not None]
    check(KILL["hits"] >= 1 and PROG["hits"] >= 1 and pics7 == ["001"] and st7.get("n_done") == 1,
          f"edit B killed after its lines' put: A's picture gone, the status kept counts only the pictures the store "
          f"has (n_done {st7.get('n_done')}, pictures {pics7}, {KILL['hits']} cut)")
    r24 = run(task("continue", {}, job=J7))
    rec24, pic24, fit24 = rec(ch=CH7), raw(CH7 + "out/002.png"), fit_ids(CH7)
    check(r24.get("state") == "done" and (rec24["n"] == 1 or pic24 == pic23),
          f"▶ Continue bills line 2 only from a picture that shows it: A's ({r24.get('state')}, {rec24}, picture is "
          f"A's {pic24 == pic23}, fit {fit24})")

    # ... and a page with no picture in the store (B left it so: a free edit killed after its lines' put) that an edit
    # letters for the first time: no progress picture before its lines either (an edit / redo never sends one)
    upload(2, J8)
    fake.lines, fake.replies = {2: "[캡션]"}, 0
    run(task("start", {"title": ""}, job=J8, options=OPTS))
    r25, q25 = confirm(J8, CH8)
    fake.lines = None
    KILL.update(lines=f"{J8}/trans/002.json", pic=f"{J8}/out/002.png", armed=False, hits=0)
    try:
        run(task("edit", {"page": "002", "units": [{"id": 2, "tr": "filled by hand"}]}, job=J8), throttle=3600)
    except Killed:
        pass
    KILL.update(lines=None, pic=None, armed=False)
    check(r25.get("state") == "done" and KILL["hits"] >= 1 and raw(CH8 + "out/002.png") is None
          and rec(ch=CH8) == {"ok": 2, "n": 1},
          f"no-picture set-up: edit A (line 2 filled) killed after its lines' put: no picture, nothing billed "
          f"({KILL['hits']} cut, {rec(ch=CH8)})")
    PROG.update(on="edit", kill=True, hits=0, sent=None)
    try:
        run(task("edit", {"page": "002", "units": [{"id": 2, "keep": True}]}, job=J8))
    except Killed:
        pass
    PROG.update(on=None, kill=False)
    check(PROG["hits"] >= 1 and PROG["new"] is True and PROG["sent"] == [] and raw(CH8 + "out/002.png") is None,
          f"edit B (line 2 kept again) killed after a progress write: no picture sent before its lines (lettered "
          f"{PROG['new']}, progress sent {PROG['sent']})")
    r26 = run(task("continue", {}, job=J8))
    rec26, fit26 = rec(ch=CH8), fit_ids(CH8)
    check(r26.get("state") == "done" and raw(CH8 + "out/002.png") is not None and (rec26["n"] == 1 or "2" in (fit26 or [])),
          f"▶ Continue letters page 002 from the store's lines; line 2 billed only from a picture that shows it "
          f"({r26.get('state')}, {rec26}, fit {fit26})")
finally:
    pipeline._Run.push_end = orig_push_end
    pipeline._box_rest = orig_rest
    client.put_object = orig_put
    client.delete_object = orig_del
    fake.stop()
check.done()
