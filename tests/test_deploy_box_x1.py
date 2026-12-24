# SPDX-License-Identifier: AGPL-3.0-only
"""The box rule bills what the letterer letters (deploy/pipeline.py, CONTRACT §5.2 "Edits"):
- X1: a line with a translation that is not kept is a text box with or without a source text. An added box (➕) over a
  part the reader reads as blank, with typed text, takes a free place like any added box, and one beyond them is paid;
  text typed on a line whose reading came back blank makes it a box (a price beyond the room), once: typed again, it is
  a free edit.
- O1: a page's place, paid or free, is used once its box was lettered: a lettered box that goes (➖, kept as drawn)
  keeps its place used, so a keep / un-keep swap or ➖ then ➕ lettering a new box asks a price; the same box back holds
  its place (un-kept again, ↶). The record keeps the boxes lettered in the page's confirmed places (`lx` billed, `lf`
  lettered by a free task: a confirmed line left without a translation and typed later; bounded by what was confirmed).
  A record from before (no lx / lf) keeps the old rule until its first count.
Made-up pages; no model, no GPU, no network. Usage: <python> tests/test_deploy_box_x1.py"""
import json
import os
import sys
import time

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..")))
from tests.fake_llm import Check, FakeLLM, make_cfg, page_png, tmp_root  # noqa: E402
from transapp import headless  # noqa: E402
from deploy import crypt, pipeline, r2sync  # noqa: E402

check = Check()
root = tmp_root("deploy_box_x1_")
fake = FakeLLM().start()
for k in ("FAKE_WORKER_DELAY", "FAKE_WORKER_FAIL"):
    os.environ.pop(k, None)
# the vision reader's answer for chosen blocks comes back blank (a part the reader cannot read)
BLANK = {"on": False, "ids": None, "seen": 0}
_reply = fake.reply_for


def reply_for(body):
    rf = (body.get("response_format") or {}).get("json_schema") or {}
    if BLANK["on"] and rf.get("name") == "page_read":
        out = json.loads(_reply(body))
        for b in out.get("blocks", []):
            if BLANK["ids"] is None or b.get("id") in BLANK["ids"]:
                b["text"] = ""
                BLANK["seen"] += 1
        return json.dumps(out, ensure_ascii=False)
    return _reply(body)


fake.reply_for = reply_for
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


def put_json(key, obj):
    parts = key.split("/", 3)
    client.put_object(Bucket=B, Key=key, Body=crypt.encrypt_json(CKS[parts[2]], obj, parts[2], parts[3]))


def factory(cfg_t, user, on_event, log):
    return headless.Session(cfg_t, user=user, on_event=on_event, log=quiet)


def task(job, action, fields=None, **extra):
    ck = CKS.setdefault(job, os.urandom(32))
    env = crypt.seal_task(PUB, ck, U, job, action, fields or {}, None)
    return {"user": U, "job": job, "action": action, "envelope": env, "arrived": int(time.time()), "bx": 1, **extra}


def run(tk):
    return pipeline.work(tk, store, cfg, [PEM], session_factory=factory, throttle=0.2, log=quiet, mem_dir=MEM,
                         require_memory=False, build="abc123")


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


def billed(ch):
    return status(ch)["bx"]["n"]["app"]


def rec(ch, p):
    return ojson(ch + "bill.json")["pages"].get(p) or {}


def units(ch, p):
    return ojson(ch + f"layout/{p}.json")["units"]


def trans(ch, p):
    return ojson(ch + f"trans/{p}.json")["units"]


def bx(ch, p):
    return {q["name"]: q.get("bx") for q in ojson(ch + "detail.enc")["pages"]}.get(p) or {}


def code(res):
    return "ok" if res.get("ok") else res.get("error_code")


def edit(job, p, fields, n=0):
    if n:
        return run(task(job, "edit", {"page": p, **fields, "extra_ok": {"n": n}}, extra={"n": n, "credits": n}))
    return run(task(job, "edit", {"page": p, **fields}))


def frame(k):
    return [10.0 + 12 * k, 10.0, 80.0 + 12 * k, 80.0]


def add(k, tr=True):
    return {"box": frame(k), **({"tr": f"made-up typed {k}"} if tr else {})}


def hand_ids(ch, p):
    return [u["id"] for u in units(ch, p) if u.get("hand")]


def edit_n(b, page_units, edits=(), more=0):
    """The n the page asks for an edit, from its bx and lines as the browser reckons it (web/box_cloud.js boxEditN): a
    line is a box with a source or a translation, not kept; the room = the lines holding a used place (lh) that are
    boxes after the edit + the confirmed places not used yet (ok - lu) + the free part."""
    eds = {str(e["id"]): e for e in edits}
    lh = {str(i) for i in b.get("lh", [])}
    fh = {str(i) for i in b.get("fh", [])}
    of, hand, held, inl = b["of"], b["hand"], len(fh), 0

    def is_box(src, tr, keep):
        return bool((src or "").strip() or (tr or "").strip()) and not keep

    for u in page_units:
        k = str(u["id"])
        e = eds.get(k, {})
        was = is_box(u.get("src"), u.get("tr"), u.get("keep"))
        now = False if e.get("remove") is True else is_box(e.get("src", u.get("src")), e.get("tr", u.get("tr")),
                                                         e.get("keep", u.get("keep")))
        inl += 1 if now and k in lh else 0
        if was != now:
            d = 1 if now else -1
            of += d
            hand += d if u.get("hand") else 0
            held += d if k in fh else 0
    free = min(hand + more, max(0, pipeline.BOX_FREE_ADD - b.get("fu", 0)) + held)
    return max(0, of + more - (inl + max(0, b["ok"] - b.get("lu", 0)) + free))


def lines(ch, p):
    return {q["name"]: q["units"] for q in ojson(ch + "detail.enc")["pages"]}.get(p) or []


def project(job, pages=2, opts=OPTS):
    upload(job, pages)
    run(task(job, "start", {"title": ""}, options=opts))
    ch = f"ch/{U}/{job}/"
    q = status(ch)["bx"]["q"]["app"]
    res = run(task(job, "continue", {"quote_ok": {"n": q, "a": 0}}, quote={"n": q, "a": 0, "credits": q}))
    check(res["ok"] and status(ch)["state"] == "done" and billed(ch) == q, f"(lettered: {q} boxes billed, {code(res)})")
    return ch


# ---- a lettered project: 2 pages, lines 1 and 2 of each lettered and billed, line 3 kept as drawn
J = "20261211-200000_abcdef"
CH = project(J)
r1 = rec(CH, "001")
check(sorted(r1.get("lx", [])) == [1, 2] and not r1.get("lf") and (r1["ok"], r1["n"]) == (2, 2),
      f"O1: the record keeps the boxes billed on each page (lx = the lines' ids) ({r1})")
check(bx(CH, "001") == {"ok": 2, "hand": 0, "of": 2, "fu": 0, "fh": [], "lu": 2, "lh": [1, 2]},
      f"the page's numbers: 2 places used, held by lines 1 and 2 ({bx(CH, '001')})")
L1 = lines(CH, "001")
SWAP = [{"id": 1, "keep": True}, {"id": 3, "keep": False, "tr": "a sound"}]
check(edit_n(bx(CH, "001"), L1, SWAP) == 1, "the page prices a keep / un-keep swap: 1 box (a lettered line's place stays used)")

# ---- O1: a keep / un-keep swap in one edit is a new lettered box
b0 = ojson(CH + "bill.json")
res = edit(J, "001", {"units": SWAP})
check(code(res) == "quote_needed" and ojson(CH + "bill.json") == b0 and trans(CH, "001")["1"].get("keep") is not True,
      f"O1: keep line 1 and un-keep line 3 in one edit: quote_needed, nothing changed ({code(res)})")
res = edit(J, "001", {"units": SWAP}, n=1)
r = rec(CH, "001")
check(code(res) == "ok" and billed(CH) == 5 and (r["ok"], r["n"]) == (3, 3) and sorted(r["lx"]) == [1, 2, 3],
      f"... with its price (n 1): lettered and billed, line 3 in lx ({code(res)}, {r})")
res = edit(J, "001", {"units": [{"id": 1, "keep": False}]})
r = rec(CH, "001")
check(code(res) == "ok" and billed(CH) == 5 and (r["ok"], r["n"]) == (3, 3),
      f"line 1 un-kept again: free (it holds its own place), nothing billed ({code(res)}, {r})")

# ---- O1: the same in two steps (page 002): keep a lettered line (free), then un-keep another: a price
res = edit(J, "002", {"units": [{"id": 1, "keep": True}]})
check(code(res) == "ok" and billed(CH) == 5, f"page 002: keep lettered line 1: free ({code(res)})")
check(bx(CH, "002") == {"ok": 2, "hand": 0, "of": 1, "fu": 0, "fh": [], "lu": 2, "lh": [1, 2]}
      and edit_n(bx(CH, "002"), lines(CH, "002"), [{"id": 3, "keep": False, "tr": "a sound"}]) == 1
      and edit_n(bx(CH, "002"), lines(CH, "002"), [{"id": 1, "keep": False}]) == 0,
      f"... the page's numbers: line 1 keeps its place used; un-keeping line 3 costs 1, line 1 nothing ({bx(CH, '002')})")
b0 = ojson(CH + "bill.json")
res = edit(J, "002", {"units": [{"id": 3, "keep": False, "tr": "a sound"}]})
check(code(res) == "quote_needed" and ojson(CH + "bill.json") == b0,
      f"O1: then un-keep line 3: quote_needed (on 3713ead free: the room came back), nothing changed ({code(res)})")
res = edit(J, "002", {"units": [{"id": 1, "keep": False}]})
check(code(res) == "ok" and billed(CH) == 5, f"line 1 un-kept again instead: free ({code(res)})")

# ---- O1: a paid added box ➖ then ➕ a new one: a price; the same box back (↶): free
for k in range(1, 4):
    run(task(J, "edit", {"page": "002", "addbox": add(k)}))
res = edit(J, "002", {"addbox": add(4)}, n=1)
r = rec(CH, "002")
paid_id = hand_ids(CH, "002")[-1]
pk = pipeline._box_key(next(u for u in units(CH, "002") if u["id"] == paid_id))
check(code(res) == "ok" and billed(CH) == 6 and len(r.get("fx", [])) == 3 and pk in r["lx"],
      f"(page 002: 3 free added boxes, a 4th paid and billed: its mark in lx; {code(res)}, {r})")
res = edit(J, "002", {"units": [{"id": paid_id, "remove": True}]})
check(code(res) == "ok" and billed(CH) == 6 and paid_id not in hand_ids(CH, "002"), f"➖ the paid box: free ({code(res)})")
check(edit_n(bx(CH, "002"), lines(CH, "002"), more=1) == 1, f"the page prices the next added box: 1 ({bx(CH, '002')})")
b0 = ojson(CH + "bill.json")
res = edit(J, "002", {"addbox": add(6)})
check(code(res) == "quote_needed" and ojson(CH + "bill.json") == b0,
      f"O1: ➕ a new box after the paid one went: quote_needed (on 3713ead free: the paid room refilled) ({code(res)})")
res = run(task(J, "edit", {"page": "002", "history": "undo"}))
st = status(CH)
check(code(res) == "ok" and paid_id in hand_ids(CH, "002") and st["state"] == "done" and billed(CH) == 6
      and client.get_object(Bucket=B, Key=CH + "out/002.png") is not None,
      f"↶ the paid box back (the same id and frame): it holds its place, the page keeps its picture ({code(res)}, {st['state']})")

# ---- X1: added boxes over parts the reader reads as blank, each with typed text
J2 = "20261211-200100_abcdef"
C2 = project(J2, 1)
BLANK.update(on=True, ids=None, seen=0)
got = []
for k in range(1, 4):
    res = edit(J2, "001", {"addbox": add(k)})
    got.append((code(res), len(rec(C2, "001").get("fx", [])), bx(C2, "001").get("hand"), bx(C2, "001").get("of")))
b0 = ojson(C2 + "bill.json")
r4 = edit(J2, "001", {"addbox": add(4)})
b4 = ojson(C2 + "bill.json")
r5 = edit(J2, "001", {"addbox": add(4)}, n=1)
BLANK["on"] = False
hb = [u for u in units(C2, "001") if u.get("hand")]
check(BLANK["seen"] == 0 and len(hb) == 4 and all(not (u.get("src") or "").strip() for u in hb),
      f"(set-up: four added boxes without an original: typed text asks for no reading: {BLANK['seen']}, "
      f"sources {[u.get('src') for u in hb]})")
check(got == [("ok", 1, 1, 3), ("ok", 2, 2, 4), ("ok", 3, 3, 5)],
      f"X1: each blank-read added box with typed text is a text box: free, it takes a free place ({got})")
check(code(r4) == "quote_needed" and b4 == b0, f"X1: a 4th with all places used: quote_needed ({code(r4)})")
r = rec(C2, "001")
check(code(r5) == "ok" and billed(C2) == 3 and (r["ok"], r["n"]) == (3, 3),
      f"X1: ... with its price: lettered and billed (on 3713ead billed nothing: the room came back) ({code(r5)}, {r})")

# ---- X1: a reader-found line whose reading came back blank, then text typed on it
J3 = "20261211-200200_abcdef"
BLANK.update(on=True, ids={3}, seen=0)   # (block 3 = line 2's only block, off a balloon; the vision reader)
upload(J3, 1)
run(task(J3, "start", {"title": ""}, options={**OPTS, "ocr": "vlm"}))
BLANK["on"] = False
C3 = f"ch/{U}/{J3}/"
blank = [u["id"] for u in units(C3, "001") if not (u.get("src") or "").strip()]
q = status(C3)["bx"]["q"]["app"]
check(len(blank) == 1 and q == 1, f"(set-up: one line read blank, not in the quote: {blank}, q {q})")
res = run(task(J3, "continue", {"quote_ok": {"n": q, "a": 0}}, quote={"n": q, "a": 0, "credits": q}))
check(code(res) == "ok" and billed(C3) == 1, f"(lettered: 1 box billed, {code(res)})")
TYPE = [{"id": blank[0], "tr": "made-up typed on a blank line", "keep": False}]
check(edit_n(bx(C3, "001"), lines(C3, "001"), TYPE) == 1, f"the page prices text typed on the blank line: 1 ({bx(C3, '001')})")
b0 = ojson(C3 + "bill.json")
res = edit(J3, "001", {"units": TYPE})
check(code(res) == "quote_needed" and ojson(C3 + "bill.json") == b0 and not trans(C3, "001").get(str(blank[0]), {}).get("tr"),
      f"X1: text typed on a line read blank: a new text box, quote_needed (on 3713ead free and never billed) ({code(res)})")
res = edit(J3, "001", {"units": TYPE}, n=1)
r = rec(C3, "001")
check(code(res) == "ok" and billed(C3) == 2 and (r["ok"], r["n"]) == (2, 2) and blank[0] in r["lx"],
      f"... with its price: lettered and billed ({code(res)}, {r})")
res = edit(J3, "001", {"units": [{"id": blank[0], "tr": "made-up typed again"}]})
check(code(res) == "ok" and billed(C3) == 2, f"X1: typed again: a free edit, nothing billed ({code(res)})")
res = edit(J3, "001", {"units": [{"id": blank[0], "tr": ""}]})
check(code(res) == "ok" and billed(C3) == 2 and bx(C3, "001")["of"] == 1, f"its text cleared: no longer a box, free ({code(res)})")
b0 = ojson(C3 + "bill.json")
res = edit(J3, "001", {"units": [{"id": blank[0], "tr": "made-up typed a third time"}]})
check(code(res) == "ok" and billed(C3) == 2, f"... typed once more: the same line holds its place, free ({code(res)})")

# ---- X1: the same text typed by a multi-page edit (🔍 📛) or a lettering task (🤖): they take no price, so it is refused
J6 = "20261211-200600_abcdef"
BLANK.update(on=True, ids={3}, seen=0)
upload(J6, 1)
run(task(J6, "start", {"title": ""}, options={**OPTS, "ocr": "vlm"}))
BLANK["on"] = False
C6 = f"ch/{U}/{J6}/"
blank6 = [u["id"] for u in units(C6, "001") if not (u.get("src") or "").strip()]
other6 = [u["id"] for u in units(C6, "001") if (u.get("src") or "").strip()]
q = status(C6)["bx"]["q"]["app"]
res = run(task(J6, "continue", {"quote_ok": {"n": q, "a": 0}}, quote={"n": q, "a": 0, "credits": q}))
check(len(blank6) == 1 and other6 and code(res) == "ok" and billed(C6) == 1,
      f"(set-up: one line read blank, one box lettered and billed: {blank6}, {code(res)}, {billed(C6)})")
typed6 = lambda: (trans(C6, "001").get(str(blank6[0])) or {}).get("tr")   # noqa: E731
b0 = ojson(C6 + "bill.json")
res = run(task(J6, "edit", {"edits": [{"page": "001", "units": [{"id": blank6[0], "tr": "made-up typed on a blank line"}]}]}))
check(code(res) == "quote_needed" and ojson(C6 + "bill.json") == b0 and not typed6(),
      f"X1: text typed on a line read blank by a multi-page edit: quote_needed, nothing written (on 3713ead free) ({code(res)})")
res = run(task(J6, "edit", {"letter": {"pages": [{"page": "001", "lines": [{"id": blank6[0], "tr": "made-up typed on a blank line"}]}]}}))
check(code(res) == "quote_needed" and ojson(C6 + "bill.json") == b0 and not typed6(),
      f"X1: ... by a lettering task: quote_needed, nothing written ({code(res)})")
res = run(task(J6, "edit", {"edits": [{"page": "001", "units": [{"id": blank6[0], "tr": "made-up", "was": "not its text"}]}]}))
check(code(res) == "ok" and billed(C6) == 1 and not typed6(),
      f"... a line the core skips (its `was` is not its text): not counted, the edit goes through, nothing written ({code(res)})")
res = run(task(J6, "edit", {"edits": [{"page": "001", "units": [{"id": other6[0], "tr": "made-up by hand"}]}]}))
check(code(res) == "ok" and billed(C6) == 1 and rec(C6, "001").get("lx") == b0["pages"]["001"].get("lx"),
      f"a multi-page edit of a line with a source text: free, as before ({code(res)})")
res = edit(J6, "001", {"page_action": "hide"})
res = run(task(J6, "edit", {"edits": [{"page": "001", "units": [{"id": blank6[0], "tr": "made-up typed on a blank line"}]}]}))
check(code(res) == "ok" and billed(C6) == 1 and not typed6(),
      f"... a hidden page: the core leaves it as it is (page_hidden), so the edit is not refused for it ({code(res)})")

# ---- a record from before this rule (no lx / lf): the old rule until its first count, once
J4 = "20261211-200300_abcdef"
C4 = project(J4, 1)
res = edit(J4, "001", {"units": [{"id": 1, "keep": True}]})
old = ojson(C4 + "bill.json")
for r in old["pages"].values():
    r.pop("lx", None)
    r.pop("lf", None)
put_json(C4 + "bill.json", old)
res = edit(J4, "001", {"units": [{"id": 3, "keep": False, "tr": "a sound"}]})
r = rec(C4, "001")
check(code(res) == "ok" and billed(C4) == 2 and sorted(r.get("lf", [])) == [2, 3] and "lx" not in r,
      f"an old record: line 1 kept before, line 3 un-kept now: free once (the old rule); the lines lettered now use the places ({code(res)}, {r})")
res = edit(J4, "001", {"units": [{"id": 2, "keep": True}, {"id": 1, "keep": False}]})
check(code(res) == "quote_needed", f"... then a swap asks a price: the old room came back once only ({code(res)})")

# ---- a confirmed page whose lettering failed (nothing billed on it): a free edit letters it within what was confirmed
J5 = "20261211-200400_abcdef"
upload(J5, 1)
run(task(J5, "start", {"title": ""}, options=OPTS))
C5 = f"ch/{U}/{J5}/"
os.environ["FAKE_WORKER_FAIL"] = "typeset"
try:
    res = run(task(J5, "continue", {"quote_ok": {"n": 2, "a": 0}}, quote={"n": 2, "a": 0, "credits": 2}))
finally:
    os.environ.pop("FAKE_WORKER_FAIL", None)
r = rec(C5, "001")
check(not res["ok"] and billed(C5) == 0 and r["ok"] == 2, f"(the confirmed page's lettering failed: nothing billed, ok 2; {code(res)}, {r})")
res = edit(J5, "001", {"units": [{"id": 1, "tr": "changed by hand"}]})
r = rec(C5, "001")
# (the edit letters the page; the project itself stays "failed" until a continue, so the edit's own answer may say so)
check(client.get_object(Bucket=B, Key=C5 + "out/001.png") is not None and billed(C5) == 0
      and sorted(r.get("lf", [])) == [1, 2] and not r.get("lx"),
      f"a free edit letters the page (within its confirmed boxes, billed nothing); its lines use the places ({code(res)}, {r})")
res = edit(J5, "001", {"units": [{"id": 1, "keep": True}, {"id": 3, "keep": False, "tr": "a sound"}]})
check(code(res) == "quote_needed", f"... so a swap asks a price: free lettering stays within what was confirmed ({code(res)})")

# ---- N1: a task cut right after its start claim: the place it claimed is in the store already
J7 = "20261211-200700_abcdef"
C7 = project(J7, 1)
rec0 = raw(C7 + "bill.json")
res = edit(J7, "001", {"addbox": add(1)})
client.put_object(Bucket=B, Key=C7 + "bill.json", Body=rec0)   # (the record as it was before that task: its push lost)
check(code(res) == "ok" and len(hand_ids(C7, "001")) == 1 and not rec(C7, "001").get("fx"),
      f"(an added box lettered and sent, its record not; {code(res)}, {rec(C7, '001')})")


class Killed(BaseException):
    pass


orig_gate = pipeline._Bill.edit_gate


def cut_gate(self, *a, **kw):
    raise Killed("made-up container cut right after the start claim")


pipeline._Bill.edit_gate = cut_gate
try:
    run(task(J7, "edit", {"page": "001", "history": "undo"}))
except Killed:   # (as a real cut ends the process)
    pass
finally:
    pipeline._Bill.edit_gate = orig_gate
check(len(rec(C7, "001").get("fx") or []) == 1,
      f"N1: a task cut right after its start claim: the place it claimed is in the store (on the base only at its end; {rec(C7, '001')})")

# ---- O1: a paid edit bills the boxes it held credits for, no more; a box lettered in a place without a hold (lf) is
# billed by a later continue, never by a paid edit
J8 = "20261211-200800_abcdef"
C8 = project(J8, 1)
old = ojson(C8 + "bill.json")
old["pages"]["001"]["ok"] = 3   # (a confirmed place not used yet, as a confirmed line the model left untranslated leaves it)
put_json(C8 + "bill.json", old)
for k in range(1, 4):
    run(task(J8, "edit", {"page": "001", "addbox": add(k)}))
BLANK.update(on=True, ids=None, seen=0)
res = edit(J8, "001", {"addbox": add(4, tr=False)})   # (read blank, nothing typed: not a text box)
BLANK["on"] = False
h4 = hand_ids(C8, "001")[-1]
r = rec(C8, "001")
check(code(res) == "ok" and billed(C8) == 2 and len(r.get("fx", [])) == 3 and bx(C8, "001")["of"] == 5,
      f"(set-up: 3 free added boxes lettered, a 4th without text; 2 billed; {code(res)}, {r})")
BOTH = [{"id": 3, "keep": False, "tr": "a sound"}, {"id": h4, "tr": "made-up typed 4"}]
check(edit_n(bx(C8, "001"), lines(C8, "001"), BOTH) == 1,
      f"the page prices line 3 un-kept (the place not used) and text on the 4th box: 1 ({bx(C8, '001')})")
res = edit(J8, "001", {"units": BOTH}, n=1)
r = rec(C8, "001")
k4 = pipeline._box_key(next(u for u in units(C8, "001") if u["id"] == h4))
check(code(res) == "ok" and billed(C8) == 3 and (r["ok"], r["n"]) == (4, 3) and 3 in r["lx"] and r.get("lf") == [k4],
      f"O1: the paid edit of 1 bills 1 (line 3 in the place not used); the 4th box lettered in its paid place waits in lf ({code(res)}, {r})")
res = edit(J8, "001", {"addbox": add(5)}, n=1)
r = rec(C8, "001")
k5 = pipeline._box_key(next(u for u in units(C8, "001") if u["id"] == hand_ids(C8, "001")[-1]))
check(code(res) == "ok" and billed(C8) == 4 and k5 in r["lx"] and r.get("lf") == [k4],
      f"O1: the next paid edit bills the box it adds, never the box in lf ({code(res)}, {r})")
q = status(C8)["bx"]["q"]["app"]
check(q == billed(C8) + 1, f"... the quote counts the box in lf (a later continue bills it): q = billed + 1 ({q}, {billed(C8)})")

# ---- the counts alone: _box_page with an edit's typed text; the record's lx / lf read back clean
BR =os.path.join(root, "bp")
os.makedirs(os.path.join(BR, "layout"), exist_ok=True)
os.makedirs(os.path.join(BR, "trans"), exist_ok=True)
with open(os.path.join(BR, "layout", "001.json"), "w") as f:
    json.dump({"units": [{"id": 1, "src": "a", "bbox": [0, 0, 9, 9], "bubble": 1, "kind": "speech"},
                         {"id": 2, "src": "", "bbox": [0, 0, 9, 9], "bubble": 1, "kind": "speech"},
                         {"id": 3, "src": "", "bbox": [0, 0, 9, 9], "bubble": 1, "kind": "speech"}]}, f)
with open(os.path.join(BR, "trans", "001.json"), "w") as f:
    json.dump({"units": {"1": {"tr": "x"}, "2": {"tr": "typed"}, "3": {"tr": "  "}}}, f)
c0 = pipeline._box_page(BR, {"options": {}}, "001", False)
c1 = pipeline._box_page(BR, {"options": {}}, "001", False, [{"id": 3, "tr": "typed now"}, {"id": 2, "tr": ""}])
check(c0["of"] == 2 and c0["bk"] == [1, 2], f"_box_page: a line with a translation counts without a source; a blank one not ({c0['of']}, {c0.get('bk')})")
check(c1["of"] == 2 and c1["bk"] == [1, 3], f"_box_page with an edit: its typed text counts, its cleared text not ({c1['of']}, {c1.get('bk')})")
# (a page whose used place lost its box - kept as drawn - and that has a new box from an ungated change: a second
# reading, a page shown again; a confirm must hold the new box beside the used places)
pr = {**pipeline.BX_PAGE, "ok": 2, "n": 2, "lx": [1, 2]}
pc = {"of": 2, "bk": [2, 3], "hand": 0, "hk": []}
need = pipeline._need(pr, pc)
check(need == 3 and pipeline._room_of(pr, pc) == 1 and pipeline._room_of({**pr, "ok": need}, pc) == 2,
      f"_need: lines 1 and 2 billed, line 1 kept since, line 3 new: the confirm's ok = 2 used + 1 = 3, which holds both boxes ({need})")
bad = {"v": 2, "conf": "", "ended": [], "pages": {"001": {**pipeline.BX_PAGE, "ok": 3, "n": 2,
                                                          "lx": [1, 1, True, -1, "zz", "0123456789ab", 2.5, 2],
                                                          "lf": [2, 3, "0123456789ab", None]}}}
D = os.path.join(root, "rec")
os.makedirs(D, exist_ok=True)
with open(os.path.join(D, pipeline.BILL), "w") as f:
    json.dump(bad, f)


class _R:
    root = D


bl = pipeline._Bill(_R(), {}, {"action": "edit"})
bl.load()
pg = bl.rec["pages"]["001"]
check(pg.get("lx") == [1, "0123456789ab", 2] and pg.get("lf") == [3],
      f"the record's lx / lf read back: whole ids and marks only, once each, lf without lx's ({pg.get('lx')}, {pg.get('lf')})")

check.done()
