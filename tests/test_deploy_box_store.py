# SPDX-License-Identifier: AGPL-3.0-only
"""The box rule when the store fails (deploy/pipeline.py: _Bill._count / close / push_record, _Run.stored / present,
push_end, _fail): a page is billed only once its lettered picture is in the store, and the clear status.json tells the
record the store has (its totals never run ahead of the sealed bill.json), also when the end push raises:
- every lettered picture refused by the store (case F1): the run fails ("store", ours), nothing is billed,
  n_done 0, both confirmed pages are marked (their reading comes back, rf 2), and the sealed record says the same; a
  plain continue once the store takes writes letters them, bills them within the confirm and clears the mark;
- the record alone refused: the pictures are in the store, the status keeps the record the store has (nothing billed
  yet, no page marked: they are finished); the next plain continue bills them from the stored pictures;
- a start whose cleared pictures are refused: the pages it read are counted read and marked (reading comes back);
- a store error on one progress write only: the run ends done, billed as confirmed, status = the record's sums;
- the page rule (no box rule): n_done counts only the lettered pictures the store has;
- a free edit whose picture the store refuses, then a plain continue: lettered again from the store's lines, the model
  not asked for that page (a probe of 2026-12-11).
Made-up pages; no model, no GPU, no network. Usage: <python> tests/test_deploy_box_store.py"""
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
root = tmp_root("deploy_box_store_")
fake = FakeLLM().start()
for k in ("FAKE_WORKER_DELAY", "FAKE_WORKER_FAIL"):
    os.environ.pop(k, None)
B = "bucket"
quiet = lambda *a: None   # noqa: E731
PEM, PUB = crypt.make_pipeline_keys()
CKS = {}
MEM = os.path.join(root, "mem")


class FailStore(r2sync.FolderClient):
    """The folder store; a put whose key holds `fail` raises as a store error (`times` of them, None = every one),
    after the first `skip` such puts went through."""

    def __init__(self, path):
        super().__init__(path)
        self.fail, self.times, self.skip, self.failed = None, None, 0, 0
        self.lock = threading.Lock()

    def put_object(self, Bucket, Key, Body, ContentType=None, **kw):
        with self.lock:
            if self.fail and self.fail in Key and self.skip > 0:
                self.skip -= 1
            elif self.fail and self.fail in Key and (self.times is None or self.times > 0):
                self.failed += 1
                if self.times is not None:
                    self.times -= 1
                raise OSError("made-up store failure")
        return super().put_object(Bucket, Key, Body, ContentType, **kw)

    def keys(self, prefix=""):
        return {o["Key"] for o in self.list_objects_v2(Bucket=B, Prefix=prefix, MaxKeys=100000)["Contents"]}

    def raw(self, key):
        return self.get_object(Bucket=B, Key=key)["Body"].read()


client = FailStore(os.path.join(root, "store"))
cfg = make_cfg(os.path.join(root, "container"), fake.url)
U = "u-1"
OPTS = {"src": "ja", "dst": "en"}


def factory(cfg_t, user, on_event, log):
    return headless.Session(cfg_t, user=user, on_event=on_event, log=quiet)


def task(job, action, fields=None, box=True, **extra):
    ck = CKS.setdefault(job, os.urandom(32))
    env = crypt.seal_task(PUB, ck, U, job, action, fields or {}, None)
    return {"user": U, "job": job, "action": action, "envelope": env, "arrived": int(time.time()),
            **({"bx": 1} if box else {}), **extra}


def run(tk, fail=None, times=None, skip=0):
    client.fail, client.times, client.skip, client.failed = fail, times, skip, 0
    try:
        return pipeline.work(tk, (client, B), cfg, [PEM], session_factory=factory, throttle=0.05, log=quiet, mem_dir=MEM,
                             require_memory=False, build="abc123")
    finally:
        client.fail, client.times, client.skip = None, None, 0


def start(job, n=2, box=True, fail=None):
    ck = CKS.setdefault(job, os.urandom(32))
    man = {"v": 1, "title": "made-up project", "files": []}
    for i in range(1, n + 1):
        obj, data = f"f{i:03d}", page_png(label=str(i))
        client.put_object(Bucket=B, Key=f"in/{U}/{job}/{obj}", Body=crypt.encrypt_bytes(ck, data, job, obj))
        man["files"].append({"obj": obj, "name": f"made-up page {i}.png", "size": len(data)})
    client.put_object(Bucket=B, Key=f"in/{U}/{job}/manifest", Body=crypt.encrypt_json(ck, man, job, "manifest"))
    return run(task(job, "start", {"title": "made-up project"}, box, options=OPTS), fail)


def confirm(job, st):
    q, qa = st["bx"]["q"]["app"], st["bx"]["qa"]["app"]
    return task(job, "continue", {"quote_ok": {"n": q, "a": qa}}, quote={"n": q, "a": qa, "credits": q + qa})


def status(job):
    return json.loads(client.raw(f"ch/{U}/{job}/status.json"))


def record(job):
    rel = "bill.json"
    return json.loads(crypt.decrypt_bytes(CKS[job], client.raw(f"ch/{U}/{job}/{rel}"), job, rel))


def outs(job):
    c = f"ch/{U}/{job}/out/"
    return sorted(k[len(c):] for k in client.keys(c) if k.endswith(".png") and "_" not in k[len(c):])


def sums(job):
    """The sealed record's sums as the status's bx tells them: (rd, ok, n, a, rf)."""
    pages = record(job)["pages"].values()
    return (sum(r["rd"] for r in pages), sum(r["ok"] for r in pages), sum(r["n"] for r in pages),
            sum(r["a"] for r in pages), sum(1 for r in pages if r["f"] and r["rd"]))


def told(st):
    b = st["bx"]
    return b["rd"]["app"], b["ok"]["app"], b["n"]["app"], b["a"]["app"], b["rf"]


# ---- 1. every lettered picture refused (case F1)
J1 = "20261210-150001_storeout"
start(J1)
st = status(J1)
check(st["state"] == "awaiting" and st["bx"]["q"]["app"] == 4, f"F1: the start rests at its quote of 4 boxes ({st.get('bx')})")
res = run(confirm(J1, st), fail="/out/")
st = status(J1)
check(res["state"] == "failed" and res["error_code"] == "store" and client.failed >= 1,
      f"F1: the confirm whose lettered pictures the store refuses fails as ours ({res.get('state')}, {res.get('error_code')})")
check(outs(J1) == [] and st["n_done"] == 0 and told(st) == (2, 4, 0, 0, 2),
      f"F1: no lettered picture in the store: n_done 0, nothing billed, both pages marked (rd 2, ok 4, n 0, a 0, rf 2): "
      f"{told(st)}, n_done {st['n_done']}")
check(told(st) == sums(J1), f"F1: the status tells the sealed record the store has ({told(st)} / {sums(J1)})")
res = run(task(J1, "continue"))
st = status(J1)
check(res["ok"] and res["state"] == "done" and outs(J1) == ["001.png", "002.png"] and st["n_done"] == 2
      and told(st) == (2, 4, 4, 0, 0) and told(st) == sums(J1),
      f"F1: the plain continue once the store takes writes letters both pages, billed within the confirm, the mark "
      f"cleared ({res['state']}, {told(st)}, {sums(J1)})")

# ---- 2. the record alone refused once the confirm stored its own (every later write of it)
J2 = "20261210-150002_storebill"
start(J2)
res = run(confirm(J2, status(J2)), fail="bill.json", skip=1)
st = status(J2)
check(res["state"] == "failed" and res["error_code"] == "store" and outs(J2) == ["001.png", "002.png"],
      f"record refused: failed as ours, the lettered pictures are in the store ({res.get('error_code')}, {outs(J2)})")
check(told(st) == sums(J2) and told(st)[2] == 0 and told(st)[4] == 0,
      f"record refused: the status keeps the record the store has: nothing billed, no page marked (finished) "
      f"({told(st)} / {sums(J2)})")
res = run(task(J2, "continue"))
st = status(J2)
check(res["ok"] and res["state"] == "done" and told(st) == (2, 4, 4, 0, 0) and told(st) == sums(J2),
      f"record refused: the next plain continue bills the stored pictures, no page lettered again ({told(st)})")

# ---- 3. a start whose cleared pictures are refused: read, marked
J3 = "20261210-150003_storeclean"
res = start(J3, fail="/clean/")
st = status(J3)
check(res["state"] == "failed" and res["error_code"] == "store" and told(st) == (2, 0, 0, 0, 2) and told(st) == sums(J3),
      f"a start whose cleared pictures are refused: 2 pages counted read, both marked (reading back) ({told(st)} / {sums(J3)})")
res = run(task(J3, "continue"))
st = status(J3)
check(res["ok"] and res["state"] == "awaiting" and told(st)[0] == 2 and told(st)[4] == 0 and st["bx"]["q"]["app"] == 4,
      f"... the plain continue reads them again (no second reading counted) and rests at its quote, mark cleared ({told(st)})")

# ---- 4. one progress write refused: the end puts it right
J4 = "20261210-150004_storeonce"
start(J4)
os.environ["FAKE_WORKER_DELAY"] = "0.1"
try:
    res = run(confirm(J4, status(J4)), fail="/out/", times=1)
finally:
    os.environ.pop("FAKE_WORKER_DELAY", None)
st = status(J4)
check(res["ok"] and res["state"] == "done" and outs(J4) == ["001.png", "002.png"] and told(st) == (2, 4, 4, 0, 0)
      and told(st) == sums(J4), f"one lettered picture refused once: done, billed as confirmed ({told(st)}, {client.failed} refused)")

# ---- 5. the page rule (no box rule): n_done counts only the lettered pictures the store has
J5 = "20261210-150005_pagerule"
res = start(J5, box=False, fail="/out/")
st = status(J5)
check(res["state"] == "failed" and st["n_pages"] == 2 and st["n_done"] == 0 and "bx" not in st and outs(J5) == [],
      f"the page rule: lettered pictures refused: n_done 0 of 2 ({st['n_done']}/{st['n_pages']}, {res.get('error_code')})")
res = run(task(J5, "continue", box=False))
st = status(J5)
check(res["ok"] and st["n_done"] == 2 and outs(J5) == ["001.png", "002.png"], f"... the continue letters them: 2 / 2 ({st['n_done']})")

# ---- 6. a page whose cleared picture is gone (a delete cut off after its first write): an edit is still capped
J6 = "20261210-150006_storecut"
start(J6)
run(confirm(J6, status(J6)))
for k in range(3):   # the free added boxes first (BOX_FREE_ADD): the 4th one would be a paid edit's
    res = run(task(J6, "edit", {"page": "001", "addbox": {"box": [10 + k, 10, 80, 80], "tr": "added"}}))
    check(res["ok"], f"(free added box {k + 1}: {res.get('error_code')})")
st0 = status(J6)
client.delete_object(Bucket=B, Key=f"ch/{U}/{J6}/clean/001.png")
tr0 = client.raw(f"ch/{U}/{J6}/trans/001.json")
res = run(task(J6, "edit", {"page": "001", "addbox": {"box": [10, 10, 80, 80], "tr": "added"}}))
check(not res["ok"] and res["error_code"] == "quote_needed" and client.raw(f"ch/{U}/{J6}/trans/001.json") == tr0
      and status(J6)["bx"] == st0["bx"],
      f"a box added to a lettered page without its cleared picture: quote_needed, its lines unchanged ({res.get('error_code')})")

# ---- 7. a free edit whose picture the store refuses, then a plain continue (a probe, 2026-12-11): the continue
# letters the page again from the store's lines and does not ask the model for it (the ground on which a start /
# continue keeps live progress for a page with no picture in the store: its lines lack only translations the picture has)
J7 = "20261211-130000_storeedit"


def line2(job):
    rel = "trans/002.json"
    u = json.loads(crypt.decrypt_bytes(CKS[job], client.raw(f"ch/{U}/{job}/{rel}"), job, rel))["units"].get("2", {})
    return u.get("tr")   # (made-up text only)


fake.lines, fake.replies = {2: "[캡션]"}, 0   # the model leaves line 2 of each page empty
start(J7)
run(confirm(J7, status(J7)))
res = run(task(J7, "edit", {"page": "002", "units": [{"id": 2, "tr": "filled by hand"}]}), fail=f"{J7}/out/002.png")
check(not res["ok"] and res["error_code"] == "store" and "002.png" not in outs(J7) and line2(J7) == "filled by hand",
      f"a free edit whose picture the store refuses: failed as ours, no picture, the store keeps its lines "
      f"({res.get('error_code')}, {outs(J7)})")
fake.lines, fake.replies = {2: "[캡션]"}, 0   # asked again, the model would leave line 2 empty
res = run(task(J7, "continue"))
check(res["ok"] and res["state"] == "done" and fake.replies == 0 and line2(J7) == "filled by hand" and "002.png" in outs(J7),
      f"... the plain continue letters it again from the store's lines: the model asked {fake.replies} times, the line "
      f"kept ({res.get('state')}, {outs(J7)})")
fake.lines = None

fake.stop()
check.done()
