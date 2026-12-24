# SPDX-License-Identifier: AGPL-3.0-only
"""The box rule in deploy/pipeline.py (CONTRACT §5.2 "The box rule"): a page whose stored lines are newer than its stored
lettered picture, with text boxes beyond its room (a review of 2026-12-11). Every lettering is gated, so such a
picture shows lines from before: a paid edit whose picture's put failed in the store (the lines it sent stay:
_kept_done), a container killed between the lines' put and the picture's put, a history step back to such lines. The
gate refuses every edit / redo of the page (quote_needed); the page loses its picture at a confirm taken, in held()
and at the task's end (_Bill.drop_over), so a box is billed only once a task letters it and the store has that picture.
Variants:
  confirm    a plain continue drops the picture, bills nothing, rests at the quote; the confirm letters and bills it
  free_edit  a free line edit of the page: quote_needed, nothing drawn, nothing billed
  redo       a redo (translate) of the page: the same
  history    undo then redo on the page: a picture holding the unconfirmed box never stays in the store
  kill       only the lines put (a killed container): as confirm
  kill_conf  the same, the status left at the quote: the confirm alone letters it again
Made-up pages; no model, no GPU, no network.
Usage: <python> tests/test_deploy_box_stale.py [variant ...]"""
import json
import os
import sys
import time

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..")))
from tests.fake_llm import Check, FakeLLM, make_cfg, page_png, tmp_root  # noqa: E402
from transapp import headless  # noqa: E402
from deploy import crypt, pipeline, r2sync  # noqa: E402

check = Check()
root = tmp_root("deploy_box_stale_")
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


def task(job, action, fields=None, **extra):
    ck = CKS.setdefault(job, os.urandom(32))
    env = crypt.seal_task(PUB, ck, U, job, action, fields or {}, None)
    return {"user": U, "job": job, "action": action, "envelope": env, "arrived": int(time.time()), "bx": 1, **extra}


FAIL = {"key": None, "hits": 0}
orig_put = client.put_object


def put(**kw):
    if FAIL["key"] and kw["Key"].endswith(FAIL["key"]):
        FAIL["hits"] += 1
        raise OSError("made-up store error")
    return orig_put(**kw)


client.put_object = put


def run(tk):
    return pipeline.work(tk, store, cfg, [PEM], session_factory=factory, throttle=0.2, log=quiet, mem_dir=MEM,
                         require_memory=False, build="abc123")


def upload(job, n):
    ck = CKS.setdefault(job, os.urandom(32))
    man = {"v": 1, "title": "made-up project", "files": []}
    for i in range(1, n + 1):
        obj, data = f"f{i:03d}", page_png(label=str(i))
        orig_put(Bucket=B, Key=f"in/{U}/{job}/{obj}", Body=crypt.encrypt_bytes(ck, data, job, obj))
        man["files"].append({"obj": obj, "name": f"made-up page {i}.png", "size": len(data)})
    orig_put(Bucket=B, Key=f"in/{U}/{job}/manifest", Body=crypt.encrypt_json(ck, man, job, "manifest"))


def status(ch):
    return json.loads(raw(ch + "status.json"))


def rec(job, p):
    x = ojson(f"ch/{U}/{job}/bill.json")
    return {k: x["pages"][p][k] for k in ("ok", "n")}


def typesets(job):
    """How many typeset calls named page 002 so far (the stand-in worker's log, sealed in the store)."""
    b = raw(f"ch/{U}/{job}/fake_worker.log")
    if b is None:
        return None
    try:
        txt = crypt.decrypt_bytes(CKS[job], b, job, "fake_worker.log").decode("utf-8", "replace")
    except Exception as e:   # noqa: BLE001
        return f"unreadable ({e.__class__.__name__})"
    return sum(1 for line in txt.splitlines() if '"typeset"' in line and '"002"' in line)


def lines3(job):
    u = ojson(f"ch/{U}/{job}/trans/002.json")["units"].get("3", {})
    return {"keep": u.get("keep"), "tr": u.get("tr")}   # (made-up text only)


def bx(st):
    return f"q {st['bx']['q']['app']} n {st['bx']['n']['app']}"


def setup(variant, i):
    J = "20261211-1100%02d_abcdef" % i
    CH = f"ch/{U}/{J}/"
    upload(J, 2)
    run(task(J, "start", {"title": ""}, options=OPTS))
    r = run(task(J, "continue", {"quote_ok": {"n": 4, "a": 0}}, quote={"n": 4, "a": 0, "credits": 4}))
    assert r["ok"], r
    return J, CH


def store_error_edit(J, CH):
    """The paid unkeep of u3 on page 002 whose lettered picture's put fails. Its old picture went before
    its new lines (B, _Run.old_pictures_first), so the store has none; the old picture and fit report are put back by
    hand (a store a push before B left, or a delete that was lost) for the S4 drops this test is about."""
    pic0, fit0, rec0 = raw(CH + "out/002.png"), raw(CH + "out/002_fit.json"), rec(J, "002")
    FAIL["key"], FAIL["hits"] = f"{J}/out/002.png", 0
    r1 = run(task(J, "edit", {"page": "002", "units": [{"id": 3, "keep": False, "tr": "a sound"}], "extra_ok": {"n": 1}},
                  extra={"n": 1, "credits": 1}))
    FAIL["key"] = None
    check(raw(CH + "out/002.png") is None and rec(J, "002") == rec0,
          f"{J}: B - the failed paid edit leaves no old picture beside its new lines, nothing billed")
    for rel, data in (("out/002.png", pic0), ("out/002_fit.json", fit0)):
        if data is not None and raw(CH + rel) is None:
            orig_put(Bucket=B, Key=CH + rel, Body=data)
    pic1, rec1 = raw(CH + "out/002.png"), rec(J, "002")
    print(f"  paid edit, picture put failing ({FAIL['hits']} refused): {r1.get('state')} {r1.get('error_code')}; "
          f"lines u3 {lines3(J)}; picture same {pic0 == pic1}; record {rec0} -> {rec1}; typesets {typesets(J)}")
    return pic1, rec1


def lines_only(J, CH):
    """A container killed between the lines' put and the picture's put: the edit's lines in the store, by hand."""
    key = CH + "trans/002.json"
    t = ojson(key)
    t["units"]["3"] = {**t["units"].get("3", {}), "keep": False, "tr": "a sound"}
    orig_put(Bucket=B, Key=key, Body=crypt.encrypt_json(CKS[J], t, J, "trans/002.json"))
    return raw(CH + "out/002.png"), rec(J, "002")


def confirm_now(J, CH):
    st = status(CH)
    q, qa = st["bx"]["q"]["app"], st["bx"]["qa"]["app"]
    return run(task(J, "continue", {"quote_ok": {"n": q, "a": qa}}, quote={"n": q, "a": qa, "credits": max(1, q - st["bx"]["n"]["app"])}))


def plain_then_confirm(variant, J, CH, pic1, rec1):
    ts1 = typesets(J)
    r2 = run(task(J, "continue", {}))
    st2 = status(CH)
    print(f"  plain continue: {r2.get('state')} {r2.get('error_code')}; status {st2.get('state')} {st2.get('note_code')} {bx(st2)}; "
          f"picture of 002 in the store {raw(CH + 'out/002.png') is not None}; record {rec(J, '002')}")
    check(raw(CH + "out/002.png") is None, f"{variant}: the plain continue drops page 002's stale picture")
    check(rec(J, "002") == rec1, f"{variant}: the plain continue bills nothing ({rec1} -> {rec(J, '002')})")
    check(st2.get("state") == "awaiting" and st2.get("note_code") == "quote", f"{variant}: the project rests at its quote")
    r3 = confirm_now(J, CH)
    st3 = status(CH)
    pic3, rec3 = raw(CH + "out/002.png"), rec(J, "002")
    print(f"  confirm: {r3.get('state')} {r3.get('error_code')}; status {st3.get('state')} {bx(st3)}; record {rec3}; "
          f"picture new {pic3 is not None and pic3 != pic1}; typesets {ts1} -> {typesets(J)}")
    check(r3.get("ok") and rec3["n"] == rec1["n"] + 1, f"{variant}: the confirm bills the box ({rec1} -> {rec3})")
    check(pic3 is not None and pic3 != pic1 and typesets(J) > ts1,
          f"{variant}: ... and only with a typeset of 002 and a new picture (typesets {ts1} -> {typesets(J)})")


VARIANTS = sys.argv[1:] or ["confirm", "free_edit", "redo", "history", "kill", "kill_conf"]
for i, variant in enumerate(VARIANTS):
    print(f"[{variant}]")
    J, CH = setup(variant, i)
    if variant in ("kill", "kill_conf"):
        pic1, rec1 = lines_only(J, CH)
    else:
        pic1, rec1 = store_error_edit(J, CH)
    if variant in ("confirm", "kill"):
        plain_then_confirm(variant, J, CH, pic1, rec1)
    elif variant == "kill_conf":
        st = status(CH)
        q = st["bx"]["n"]["app"] + 1
        st = {**st, "state": "awaiting", "note_code": "quote", "bx": {**st["bx"], "q": {**st["bx"]["q"], "app": q}}}
        orig_put(Bucket=B, Key=CH + "status.json", Body=json.dumps(st).encode())
        ts1 = typesets(J)
        r3 = confirm_now(J, CH)
        st3 = status(CH)
        pic3, rec3 = raw(CH + "out/002.png"), rec(J, "002")
        print(f"  confirm at the quote: {r3.get('state')} {r3.get('error_code')}; status {st3.get('state')} {bx(st3)}; "
              f"record {rec3}; picture new {pic3 is not None and pic3 != pic1}; typesets {ts1} -> {typesets(J)}")
        check(r3.get("ok") and rec3["n"] == rec1["n"] + 1, f"kill_conf: the confirm bills the box ({rec1} -> {rec3})")
        check(pic3 is not None and pic3 != pic1 and typesets(J) > ts1,
              f"kill_conf: ... and only with a typeset of 002 and a new picture (typesets {ts1} -> {typesets(J)})")
    elif variant in ("free_edit", "redo"):
        ts1 = typesets(J)
        if variant == "free_edit":
            r2 = run(task(J, "edit", {"page": "002", "units": [{"id": 1, "tr": "changed by hand"}]}))
        else:
            r2 = run(task(J, "redo", {"page": "002", "what": "translate"}))
        st2 = status(CH)
        pic2, rec2 = raw(CH + "out/002.png"), rec(J, "002")
        print(f"  {variant} of page 002: {r2.get('state')} {r2.get('error_code')}; status {st2.get('state')} {st2.get('note_code')} "
              f"{st2.get('error_code')}; record {rec2}; picture same {pic2 == pic1}; typesets {ts1} -> {typesets(J)}")
        check(r2.get("error_code") == "quote_needed", f"{variant}: refused, quote_needed ({r2.get('error_code')})")
        check(rec2 == rec1 and pic2 == pic1 and typesets(J) == ts1, f"{variant}: nothing drawn, nothing billed")
    elif variant == "history":
        out = []
        for op in ("undo", "redo"):
            ts1 = typesets(J)
            r2 = run(task(J, "edit", {"page": "002", "history": op}))
            st2 = status(CH)
            pic2, rec2 = raw(CH + "out/002.png"), rec(J, "002")
            u3 = lines3(J)
            print(f"  {op}: {r2.get('state')} {r2.get('error_code')}; status {st2.get('state')} {st2.get('note_code')} {bx(st2)}; "
                  f"lines u3 {u3}; picture in the store {pic2 is not None}; record {rec2}; typesets {ts1} -> {typesets(J)}")
            out.append((op, u3, pic2, rec2))
        for op, u3, pic2, rec2 in out:
            over = u3.get("keep") is False and rec2["ok"] < 3
            check(not (over and pic2 is not None),
                  f"history {op}: page 002 beyond its room (u3 lettered-to-be, ok {rec2['ok']}) keeps no picture in the store")
            check(rec2["n"] <= rec1["n"] or not over, f"history {op}: nothing billed beyond the confirmed boxes")

fake.stop()
check.done()
