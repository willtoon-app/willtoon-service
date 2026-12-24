# SPDX-License-Identifier: AGPL-3.0-only
"""The box rule's free added boxes in deploy/pipeline.py (CONTRACT §5.2 "Edits"): a page has
BOX_FREE_ADD free places for added boxes (➕) for the project's life. A place is used once a box added to it was
lettered, and it stays used when that box goes (➖, a history step back): add 3, letter, take them away, add 3 new is no
longer free. A box taken away before it was lettered gives its place back; the same box brought back (↷, a step back of
its removal: the same id and frame) holds the place it had. The core gives a new box the next free id, so an id comes
back on another box: the record keys a box by its id and the frame it was added with. Also: the record's `fx` (read,
written, never lowered), the page numbers the browser prices a paid edit from (bx fu / fh) and the made-up rules
(_free, _claim, a box not lettered). Made-up pages; no model, no GPU, no network.
Usage: <python> tests/test_deploy_box_freeadd.py"""
import json
import os
import sys
import threading
import time

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..")))
from tests.fake_llm import Check, FakeLLM, make_cfg, page_png, tmp_root  # noqa: E402
from transapp import headless  # noqa: E402
from deploy import crypt, pipeline, r2sync  # noqa: E402

check = Check()
root = tmp_root("deploy_box_freeadd_")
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


def add(k):
    return {"box": [10 + 5 * k, 10, 80, 80], "tr": f"added {k}"}


def paid(job, fields, n, credits=1):
    return task(job, "edit", {**fields, "extra_ok": {"n": n}}, extra={"n": n, "credits": credits})


def hand_ids(ch, p):
    """The ids of page p's added boxes as the store's layout has them."""
    return [u["id"] for u in ojson(ch + f"layout/{p}.json")["units"] if u.get("hand")]


def bxs(ch):
    return {p["name"]: p.get("bx") for p in ojson(ch + "detail.enc")["pages"]}


def fx(ch, p):
    return (ojson(ch + "bill.json")["pages"].get(p) or {}).get("fx", [])


def add_n(b):
    """The n the page asks for one more added box, from its bx as the browser reckons it (web/box_cloud.js boxEditN:
    the free part = min(hand + 1, BOX_FREE_ADD - fu + the added boxes holding a place); the confirmed part = the lines
    holding a used place (lh: none of them kept here) + the places not used yet, ok - lu)."""
    free = min(b["hand"] + 1, max(0, pipeline.BOX_FREE_ADD - b.get("fu", 0)) + len(b.get("fh", [])))
    return max(0, b["of"] + 1 - (len(b.get("lh", [])) + max(0, b["ok"] - b.get("lu", 0)) + free))


# ---- a lettered project: 2 pages of 2 boxes, all confirmed and billed
J = "20261211-120000_abcdef"
CH = f"ch/{U}/{J}/"
upload(J, 2)
run(task(J, "start", {"title": ""}, options=OPTS))
res = run(task(J, "continue", {"quote_ok": {"n": 4, "a": 0}}, quote={"n": 4, "a": 0, "credits": 4}))
st0 = status(CH)
check(res["ok"] and st0["state"] == "done" and st0["bx"]["n"]["app"] == 4, f"(lettered: 4 boxes billed, {st0['bx']['n']})")

# ---- add 3 (free, lettered) -> take them away -> add a new one: no longer free
for k in range(1, 4):
    res = run(task(J, "edit", {"page": "001", "addbox": add(k)}))
    check(res["ok"] and status(CH)["bx"]["n"] == st0["bx"]["n"], f"page 001, added box {k}: free, lettered, nothing billed")
ids = hand_ids(CH, "001")
check(len(ids) == 3 and len(fx(CH, "001")) == 3, f"the 3 lettered added boxes used the page's 3 free places (record fx {fx(CH, '001')})")
check(bxs(CH)["001"] == {"ok": 2, "hand": 3, "of": 5, "fu": 3, "fh": ids, "lu": 2, "lh": [1, 2]} and add_n(bxs(CH)["001"]) == 1,
      f"the page's numbers: 3 places used, held by its 3 added boxes; one more is paid ({bxs(CH)['001']})")
res = run(task(J, "edit", {"page": "001", "units": [{"id": i, "remove": True} for i in ids]}))
st1 = status(CH)
check(res["ok"] and hand_ids(CH, "001") == [] and st1["bx"]["n"] == st0["bx"]["n"] and len(fx(CH, "001")) == 3,
      f"➖ the 3 added boxes: free, nothing billed, the places stay used ({res.get('error_code')}, fx {fx(CH, '001')})")
check(bxs(CH)["001"] == {"ok": 2, "hand": 0, "of": 2, "fu": 3, "fh": [], "lu": 2, "lh": [1, 2]} and add_n(bxs(CH)["001"]) == 1,
      f"... and the page's numbers say the next added box is paid ({bxs(CH)['001']})")
b1 = ojson(CH + "bill.json")
res = run(task(J, "edit", {"page": "001", "addbox": add(5)}))
check(res.get("error_code") == "quote_needed" and hand_ids(CH, "001") == [] and ojson(CH + "bill.json") == b1,
      f"a box added after the 3 lettered ones went is not free again: quote_needed, nothing changed ({res})")
res = run(paid(J, {"page": "001", "addbox": add(5)}, 1))
b = ojson(CH + "bill.json")
check(res["ok"] and (b["pages"]["001"]["ok"], b["pages"]["001"]["n"]) == (3, 3) and status(CH)["bx"]["n"]["app"] == 5
      and len(b["pages"]["001"]["fx"]) == 3, f"... with its price (n 1): lettered and billed, ok 3 ({res}, {b['pages']['001']})")
check(bxs(CH)["001"]["fh"] == [] and add_n(bxs(CH)["001"]) == 1, f"the paid box holds no free place; the next is paid ({bxs(CH)['001']})")

# ---- by history steps: add (free) -> ↶ -> add: the place of the first stays used; the new box takes the next.
# The core gives each new box the same id (the next free one): the frame tells them apart
used = []
for k in range(1, 4):
    res = run(task(J, "edit", {"page": "002", "addbox": add(k)}))
    used.append(hand_ids(CH, "002"))
    check(res["ok"] and len(fx(CH, "002")) == k, f"page 002, round {k}: the added box is free and uses place {k} ({res.get('error_code')})")
    res = run(task(J, "edit", {"page": "002", "history": "undo"}))
    check(res["ok"] and hand_ids(CH, "002") == [] and len(fx(CH, "002")) == k, f"page 002, round {k}: ↶ takes it away, its place stays used")
check(used[0] == used[1] == used[2] and len(used[0]) == 1, f"(the core gave the 3 boxes the same id: {used})")
b2 = ojson(CH + "bill.json")
res = run(task(J, "edit", {"page": "002", "addbox": add(4)}))
check(res.get("error_code") == "quote_needed" and ojson(CH + "bill.json") == b2,
      f"by ↶: the 4th box added after 3 undone ones is paid: quote_needed, nothing changed ({res})")

# ---- the same box brought back holds its own place (it counts once)
J2 = "20261211-120100_abcdef"
CH2 = f"ch/{U}/{J2}/"
upload(J2, 1)
run(task(J2, "start", {"title": ""}, options=OPTS))
run(task(J2, "continue", {"quote_ok": {"n": 2, "a": 0}}, quote={"n": 2, "a": 0, "credits": 2}))
run(task(J2, "edit", {"page": "001", "addbox": add(1)}))
a_id = hand_ids(CH2, "001")
res1 = run(task(J2, "edit", {"page": "001", "units": [{"id": a_id[0], "remove": True}]}))
res2 = run(task(J2, "edit", {"page": "001", "history": "undo"}))
check(res1["ok"] and res2["ok"] and hand_ids(CH2, "001") == a_id and len(fx(CH2, "001")) == 1,
      f"➖ then ↶: the same box is back and holds the place it had (fx {fx(CH2, '001')})")
for k in (2, 3):
    res = run(task(J2, "edit", {"page": "001", "addbox": add(k)}))
    check(res["ok"] and len(fx(CH2, "001")) == k, f"... added box {k}: free, place {k} ({res.get('error_code')})")
res = run(task(J2, "edit", {"page": "001", "addbox": add(4)}))
check(res.get("error_code") == "quote_needed" and len(hand_ids(CH2, "001")) == 3, f"... the 4th: paid ({res.get('error_code')})")

# ---- a task whose record never went (cut off after its lettered picture was sent): the next task claims at its start
J3 = "20261211-120200_abcdef"
CH3 = f"ch/{U}/{J3}/"
upload(J3, 1)
run(task(J3, "start", {"title": ""}, options=OPTS))
run(task(J3, "continue", {"quote_ok": {"n": 2, "a": 0}}, quote={"n": 2, "a": 0, "credits": 2}))
rec0 = raw(CH3 + "bill.json")
res = run(task(J3, "edit", {"page": "001", "addbox": add(1)}))
client.put_object(Bucket=B, Key=CH3 + "bill.json", Body=rec0)   # (the record as it was before that task)
check(res["ok"] and len(hand_ids(CH3, "001")) == 1 and fx(CH3, "001") == [], "(an added box lettered and sent, its record not)")
res = run(task(J3, "edit", {"page": "001", "history": "undo"}))
check(res["ok"] and hand_ids(CH3, "001") == [] and len(fx(CH3, "001")) == 1,
      f"... the next task (↶ of it) claims the place first: it stays used (fx {fx(CH3, '001')})")

# ---- made-up: a box taken away before it was lettered gives its place back; the record's fx is read whole
SR = os.path.join(root, "stand")
for d in ("layout", "trans", "clean", "out", "src"):
    os.makedirs(os.path.join(SR, d), exist_ok=True)
for d in ("clean", "out", "src"):
    open(os.path.join(SR, d, "001.png"), "wb").close()
with open(os.path.join(SR, "job.json"), "w", encoding="utf-8") as f:
    json.dump({"options": {}}, f)


def page_files(units, trs):
    with open(os.path.join(SR, "layout", "001.json"), "w", encoding="utf-8") as f:
        json.dump({"units": units}, f)
    with open(os.path.join(SR, "trans", "001.json"), "w", encoding="utf-8") as f:
        json.dump({"units": {str(k): {"keep": False, "tr": v} for k, v in trs.items()}}, f)


class Stand:
    def __init__(self):
        self.root, self.lock, self.pushed = SR, threading.RLock(), []

    def stored(self, rel):
        return True

    def present(self, rel):
        return True

    def push(self, rels):
        self.pushed += rels


def bill(pages=None):
    b = pipeline._Bill(Stand(), cfg, {"action": "edit", "envelope": {"ct": os.urandom(6).hex()}})
    b.loaded, b.art = True, False
    b.rec = {"v": 2, "pages": {p: {**pipeline.BX_PAGE, **r} for p, r in (pages or {}).items()}, "conf": "", "ended": []}
    return b


R0 = [{"id": 1, "src": "a", "bubble": 0}, {"id": 2, "src": "b", "bubble": 1}]
H = lambda i, x: {"id": i, "src": "h", "hand": True, "bbox": [x, 1.0, x + 20.0, 30.0]}   # noqa: E731
page_files(R0 + [H(3, 10.0)], {1: "x", 2: "y", 3: ""})   # (an added box whose line is not there yet: not lettered)
b = bill({"001": {"rd": 1, "ok": 2, "n": 2}})
b.claim(lettered=False)   # (the free places alone here: the confirmed ones are test_deploy_box_x1's)
c = b.now()["001"]
check(c["hand"] == 1 and c["hl"] == [] and "fx" not in b.rec["pages"]["001"] and not b.dirty,
      f"an added box not lettered takes no place ({c['hk']}, {b.rec['pages']['001']})")
page_files(R0, {1: "x", 2: "y"})
b.cache.clear()
c = b.now()["001"]
check(b.fx("001") == () and pipeline._free(c, b.fx("001"), 3) == 3 and b.room("001", c) == 2,
      "... taken away before it was lettered: the page keeps its 3 places (3 boxes added now would all be free)")
page_files(R0 + [H(3, 10.0), H(4, 40.0)], {1: "x", 2: "y", 3: "z", 4: "w"})
b.cache.clear()
b.run.stored = lambda rel: False   # (the lettered picture never reached the store: nobody saw these boxes)
b.claim()
check("fx" not in b.rec["pages"]["001"] and "lf" not in b.rec["pages"]["001"] and not b.dirty, f"lettered boxes whose picture is not in the store take no place ({b.rec['pages']['001']})")
b.run.stored = lambda rel: True
b.claim()
c = b.now()["001"]
check(b.rec["pages"]["001"].get("fx") == c["hl"] and len(c["hl"]) == 2 and b.dirty, f"2 lettered added boxes: 2 places used ({b.rec['pages']['001']})")
page_files(R0 + [H(3, 50.0)], {1: "x", 2: "y", 3: "z"})   # (both gone; a new box with id 3 and another frame)
b.cache.clear()
c = b.now()["001"]
check(c["hk"][0] not in b.rec["pages"]["001"]["fx"] and pipeline._free(c, b.rec["pages"]["001"]["fx"]) == 1
      and pipeline._free(c, b.rec["pages"]["001"]["fx"], 1) == 1 and b.room("001", c) == 3,
      "the id came back on another box: a box of its own, the one place left; nothing more is free")
b.claim()
check(len(b.rec["pages"]["001"]["fx"]) == 3, "... lettered: the 3rd place used")
b.claim()
check(len(b.rec["pages"]["001"]["fx"]) == 3, "never more than BOX_FREE_ADD places")
with open(os.path.join(SR, "bill.json"), "w", encoding="utf-8") as f:
    json.dump({"v": 2, "pages": {"001": {"rd": 1, "ok": 2, "n": 2, "fx": ["0123456789ab", "0123456789ab", "x", 5,
                                                                         "aaaaaaaaaaaa", "bbbbbbbbbbbb", "cccccccccccc"]},
                                 "002": {"rd": 1, "fx": "0123456789ab"}}, "conf": "", "ended": []}, f)
b = pipeline._Bill(Stand(), cfg, {"action": "edit"})
b.load()
check(b.rec["pages"]["001"]["fx"] == ["0123456789ab", "aaaaaaaaaaaa", "bbbbbbbbbbbb"] and "fx" not in b.rec["pages"]["002"],
      f"the record's fx: 12-digit marks, each once, at most BOX_FREE_ADD; anything else left out ({b.rec['pages']})")
check(pipeline._free({"hand": 2, "hk": []}, ()) == 2 and pipeline._free({"hand": 4}, ()) == 3 and pipeline._free({"hand": 1}, ("a", "b", "c")) == 0,
      "_free on made-up counts (no marks: as before while no place is used)")

check.done()
