# SPDX-License-Identifier: AGPL-3.0-only
"""deploy/pipeline.py + deploy/r2sync.py (sealed, CONTRACT §5.2) with a folder-backed store and the stand-ins
(tests/fake_worker, tests/fake_llm): sealed uploads + manifest + an envelope -> a finished project whose every object but
status.json is sealed; progress written while it runs, throttled; status.json clear with numbers and codes only; edit /
redo of one page in a finished project pull only that page's pictures and push only what changed; a second container
continues a project; failures and malformed tasks leave state "failed" (the code clear, the sentence sealed), except a
failed edit / redo of a finished project, which leaves it "done" as it was (the code clear, note `<action>_failed`); envelopes
for another job, under another key, too old, tampered, or a task that waited too long are refused; objects swapped
between names do not open; the memory folder and TMPDIR; keys never leave in/<user>/<job>/ and ch/<user>/<job>/;
detail.enc's sealed `rev` (always above the last, = the status.json after it, also when status.json is lost); the frame
edit's `box` / `panels` (checked, handed on only when given); the multi-page edit {edits, what, names?, who?} (every
malformed shape refused with its code and a sentence that repeats no value, a page outside the project refused from the
listing, only the named pages' pictures pulled, only what changed sent, the core's skipped list sent nowhere, a replay
that changes nothing, a names-only change, a failed lettering that keeps the lines for ▶ Continue); the translator's server (a stand-in llama-server) gone
after every task, done, failed or cut off; the old pipeline key held only while a setting names it. Also
deploy/modal_app.py's pure parts without the `modal` package. Made-up pages; no model, no GPU, no network.
Usage: <python> tests/test_deploy_pipeline.py"""
import inspect
import io
import json
import os
import socket
import subprocess
import sys
import tempfile
import threading
import time
import zipfile

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..")))
from tests.fake_llm import Check, FakeLLM, make_cfg, page_png, tmp_root, zip_of  # noqa: E402
from transapp import config, headless  # noqa: E402
from transapp import history as core_history  # noqa: E402
from transapp.jobs import PAGE_WAITS  # noqa: E402
from deploy import crypt, pipeline, r2sync  # noqa: E402

check = Check()
root = tmp_root("deploy_")
fake = FakeLLM().start()
os.environ.pop("FAKE_WORKER_DELAY", None)
os.environ.pop("FAKE_WORKER_FAIL", None)
B = "bucket"
quiet = lambda *a: None   # noqa: E731
PEM, PUB = crypt.make_pipeline_keys()
PEM2, PUB2 = crypt.make_pipeline_keys()      # a second pair: the key-change case and "another key"
CKS = {}                                      # job -> its project key (the page's side)
MEM1, MEM2 = os.path.join(root, "mem1"), os.path.join(root, "mem2")   # two containers' memory folders (disk in a test)


class RecClient(r2sync.FolderClient):
    """The folder store, noting every write: (time, "put" | "del", key)."""

    def __init__(self, path):
        super().__init__(path)
        self.log, self.lock = [], threading.Lock()
        self.revs = []   # (key, bytes) of every detail.enc and status.json written, in order (the rev checks)
        self.fail_on = None   # a key ending: that write is refused (a store that fails half-way through a push)

    def put_object(self, Bucket, Key, Body, ContentType=None, **kw):
        if self.fail_on and Key.endswith(self.fail_on):
            raise OSError("the store refused this write (test)")
        r = super().put_object(Bucket, Key, Body, ContentType, **kw)
        with self.lock:
            self.log.append((time.time(), "put", Key))
            if Key.endswith(("/detail.enc", "/status.json")):
                self.revs.append((Key, bytes(Body) if isinstance(Body, (bytes, bytearray)) else b""))
        return r

    def delete_object(self, Bucket, Key):
        with self.lock:
            self.log.append((time.time(), "del", Key))
        return super().delete_object(Bucket, Key)

    def keys(self, prefix=""):
        return [o["Key"] for o in self.list_objects_v2(Bucket=B, Prefix=prefix, MaxKeys=100000)["Contents"]]

    def raw(self, key):
        return self.get_object(Bucket=B, Key=key)["Body"].read()

    def json(self, key):
        return json.loads(self.raw(key))


client = RecClient(os.path.join(root, "store"))
store = (client, B)
cfg = make_cfg(os.path.join(root, "container"), fake.url)


def opened(key):
    """A sealed object of the store, opened as the page would (its job's CK, its object name)."""
    parts = key.split("/", 3)
    return crypt.decrypt_bytes(CKS[parts[2]], client.raw(key), parts[2], parts[3])


def ojson(key):
    return json.loads(opened(key))


def factory(marks):
    """A real headless.Session; the time each run / edit / redo returned goes into marks (= the end of the run)."""
    def make(cfg_t, user, on_event, log):
        s = headless.Session(cfg_t, user=user, on_event=on_event, log=quiet)
        for name in ("run", "edit", "redo"):
            f = getattr(s, name)

            def wrapped(*a, _f=f, **k):
                r = _f(*a, **k)
                marks.append(time.time())
                return r
            setattr(s, name, wrapped)
        return s
    return make


def task(user, job, action, fields=None, ck=None, pub=None, t=None, arrived=None, env_job=None, **extra):
    """A task as the Worker sends it, with the envelope the page sealed (arrived = what the start endpoint stamps)."""
    ck = ck or CKS.setdefault(job, os.urandom(32))
    env = crypt.seal_task(pub or PUB, ck, user, env_job or job, action, fields or {}, t)
    out = {"user": user, "job": job, "action": action, "envelope": env, "arrived": int(time.time()) if arrived is None else arrived}
    out.update(extra)
    return out


def task_run(tk, mem=MEM1, throttle=0.5, **kw):
    marks = []
    n0 = len(client.log)
    res = pipeline.work(tk, store, cfg, [PEM], session_factory=factory(marks), throttle=throttle, log=quiet, mem_dir=mem,
                        require_memory=False, build="abc123", **kw)
    return res, marks, client.log[n0:]


def upload(user, job, files, title_in_manifest="made-up project"):
    """The page's upload: every file sealed under the project's CK as f001, f002 …, and the sealed manifest."""
    ck = CKS.setdefault(job, os.urandom(32))
    man = {"v": 1, "title": title_in_manifest, "files": []}
    for i, (name, data) in enumerate(files, 1):
        obj = f"f{i:03d}"
        client.put_object(Bucket=B, Key=f"in/{user}/{job}/{obj}", Body=crypt.encrypt_bytes(ck, data, job, obj))
        man["files"].append({"obj": obj, "name": name, "size": len(data)})
    client.put_object(Bucket=B, Key=f"in/{user}/{job}/manifest", Body=crypt.encrypt_json(ck, man, job, "manifest"))


def pages(n, ext="png"):
    return [(f"made-up page {i}.{ext}", page_png(label=str(i))) for i in range(1, n + 1)]


def puts(log, prefix=""):
    return [k for _, op, k in log if op == "put" and k.startswith(prefix)]


def status(ch):
    return client.json(ch + "status.json")


def no_task_dirs(mem):
    return not [n for n in (os.listdir(mem) if os.path.isdir(mem) else []) if n.startswith("task-")]


U, J = "u-1", "20261124-120000_abcdef"
CH = f"ch/{U}/{J}/"

# ---- start: sealed uploads -> a finished project in the store, with progress on the way
upload(U, J, pages(3))
os.environ["FAKE_WORKER_DELAY"] = "0.25"
res, marks, log = task_run(task(U, J, "start", {"title": "made-up project"}, options={"src": "ja", "dst": "en"}))
os.environ.pop("FAKE_WORKER_DELAY", None)
check(res["ok"] and res["state"] == "done" and res["pulled"]["inputs"] == 3, f"start: done ({res.get('state')}, {res.get('error_code')})")
job = ojson(CH + "job.json")
det = ojson(CH + "detail.enc")
check(job["state"] == "done" and job["id"] == J and job["title"] == "made-up project", "the sealed job.json says done, with the envelope's title")
check(job["uploads"] == ["0001.png", "0002.png", "0003.png"], f"the core saw neutral upload names, not the user's ({job['uploads']})")
check(len(det["pages"]) == 3 and all(p["done"] for p in det["pages"]) and det["state"] == "done", "detail.enc: 3 finished pages")
st = status(CH)
check(st["state"] == "done" and st["n_pages"] == 3 and st["n_done"] == 3 and st["error_code"] == "" and st["build"] == "abc123"
      and st["rev"] >= 2 and set(st) == set(r2sync.STATUS_KEYS), f"status.json: clear numbers and codes ({st})")
keys = set(client.keys(CH))
check({CH + f"out/00{n}.png" for n in (1, 2, 3)} <= keys and {CH + f"src/00{n}.png" for n in (1, 2, 3)} <= keys
      and CH + "layout/002.json" in keys and CH + "trans/003.json" in keys and CH + "detail.json" not in keys,
      f"the project folder is in the store ({len(keys)} objects)")
sealed_ok = all(client.raw(k)[:4] == b"WTN1" for k in keys if k != CH + "status.json")
check(sealed_ok and not any(k.endswith(".tmp") or "/dl_tmp/" in k for k in keys), "every object but status.json is sealed (WTN1); no temp files")
check(len(client.keys(f"in/{U}/{J}/")) == 4, "the uploads are left alone (the bucket's lifecycle rule removes them)")
check(no_task_dirs(MEM1) and os.listdir(MEM1) == [], f"the memory folder is wiped after the task ({os.listdir(MEM1)})")
end = marks[0]
during = [(t, k) for t, op, k in log if op == "put" and t < end]
jp = [t for t, k in during if k == CH + "job.json"]
check(len(jp) >= 2 and res["progress_writes"] >= 2, f"job.json written while it ran ({len(jp)} times)")
gaps = [b - a for a, b in zip(jp, jp[1:])]
check(all(g >= 0.4 for g in gaps), f"progress writes throttled (gaps {[round(g, 2) for g in gaps]} s, throttle 0.5 s)")
check(any(k.startswith(CH + "out/") for _, k in during) and any(k == CH + "detail.enc" for _, k in during)
      and any(k == CH + "status.json" for _, k in during), "finished pages, detail.enc and status.json written while it ran")
outs = [k for k in puts(log, CH + "out/") if k.endswith(".png")]
check(sorted(outs) == sorted(set(outs)) and len(outs) == 3, f"each finished page uploaded once ({len(outs)} uploads)")
check(puts(log)[-2:] == [CH + "detail.enc", CH + "status.json"], "detail.enc, then status.json are written last")
check(det["rev"] == st["rev"] and isinstance(det["rev"], int), f"the sealed detail.enc carries the rev of the status.json written with it ({det['rev']})")
v_before = {p["name"]: p["v"] for p in det["pages"]}

# ---- edit in the same (warm) container: only that page's pictures pulled, only what changed pushed
time.sleep(1.1)
n_obj = len(client.keys(CH)) - 2   # status.json and detail.enc are not project files
res, marks, log = task_run(task(U, J, "edit", {"page": "002", "units": [{"id": 1, "tr": "A line changed by hand"}]}))
p = {k[len(CH):] for k in puts(log, CH)}
pl = res["pulled"]
check(res["ok"] and pl["lazy"] and pl["objects"] == n_obj and pl["placeholders"] > 0 and pl["downloaded"] + pl["placeholders"] == n_obj,
      f"edit of a finished project: only page 002's pictures opened ({pl})")
print(f"   measured: edit of one page in a 3-page project opened {pl['downloaded']} of {pl['objects']} objects, "
      f"{pl['bytes']} plaintext bytes; {pl['placeholders']} pictures stood in")
check({"trans/002.json", "out/002.png", "job.json", "detail.enc", "status.json"} <= p and not any(x.startswith(("src/", "layout/", "clean/", "masks/")) for x in p)
      and "out/001.png" not in p and "out/003.png" not in p, f"edit: only what changed was pushed ({sorted(p)})")
check(ojson(CH + "trans/002.json")["units"]["1"]["tr"] == "A line changed by hand"
      and ojson(CH + "detail.enc")["pages"][1]["units"][0]["tr"] == "A line changed by hand", "the edit is in the store")
check(all(len(opened(CH + f"src/00{n}.png")) > 1000 for n in (1, 2, 3)) and len(opened(CH + "out/003.png")) > 1000,
      "the stand-ins were never pushed: the store's pictures are whole")
det2 = ojson(CH + "detail.enc")
v_after = {q["name"]: q["v"] for q in det2["pages"]}
check(v_after["001"] == v_before["001"] and v_after["003"] == v_before["003"] and v_after["002"] != v_before["002"],
      f"picture versions: unchanged pages keep theirs, the edited page gets a new one ({v_before} -> {v_after})")
check(status(CH)["rev"] > st["rev"] and det2["rev"] == status(CH)["rev"], "status rev grew with the new detail.enc, which carries it")

# ---- redo in a second container (another memory folder): only page 003's files pushed
res, marks, log = task_run(task(U, J, "redo", {"page": "003", "what": "translate"}), mem=MEM2)
p = {k[len(CH):] for k in puts(log, CH)}
check(res["ok"] and res["pulled"]["lazy"], f"redo in a fresh container: done, lazily pulled ({res['pulled']})")
check({"job.json", "detail.enc", "status.json"} <= p <= {"job.json", "detail.enc", "status.json", "fake_worker.log", "trans/003.json",
                                                        "out/003.png", "out/003_fit.json"},
      f"redo: nothing of the other pages pushed; page 003 came out byte-identical (stand-in model), so not even it ({sorted(p)})")
check(ojson(CH + "trans/002.json")["units"]["1"]["tr"] == "A line changed by hand", "the edit made elsewhere survived the redo")

# ---- a redo of a finished project that fails in a stage: the project stays done, as it was; the code clear, note redo_failed
st0, det0, job0 = status(CH), ojson(CH + "detail.enc"), ojson(CH + "job.json")
out3 = client.raw(CH + "out/003.png")
os.environ["FAKE_WORKER_FAIL"] = "typeset"
os.environ["FAKE_WORKER_DELAY"] = "0.4"   # long enough for the progress writes to reach the store before the failure
res, marks, log = task_run(task(U, J, "redo", {"page": "003", "what": "translate"}), mem=MEM2, throttle=0.1)
os.environ.pop("FAKE_WORKER_FAIL", None)
os.environ.pop("FAKE_WORKER_DELAY", None)
job = ojson(CH + "job.json")
st = status(CH)
det = ojson(CH + "detail.enc")
check(not res["ok"] and res["state"] == "done" and res["error_code"] == "failed" and job["state"] == "done" and not job.get("error")
      and st["state"] == "done" and st["error_code"] == "failed" and st["note_code"] == "redo_failed"
      and (st["n_pages"], st["n_done"]) == (st0["n_pages"], st0["n_done"]) and "typeset" not in json.dumps(st),
      f"a failed redo of a finished project: still done, the code clear, note redo_failed ({st})")
check(client.raw(CH + "out/003.png") == out3 and "out/003.png" not in res["deleted"] and not res["pushed"]
      and det["pages"] == det0["pages"] and det["state"] == "done" and job["updated"] == job0["updated"]
      and res["progress_writes"] >= 1 and CH + "job.json" in puts(log),
      "nothing the failed redo made stays in the store: page 003's picture, the detail and job.json (written while it ran) as they were")
check(det["rev"] >= det0["rev"] and det["rev"] == st["rev"], f"rev: the detail put back is not below the last one ({det0['rev']} -> {det['rev']})")
res, marks, log = task_run(task(U, J, "redo", {"page": "003", "what": "translate"}))
check(res["ok"] and status(CH)["error_code"] == "" and status(CH)["note_code"] == "", "the same redo again: done, the codes cleared")
res, marks, log = task_run(task(U, J, "continue"))
check(res["ok"] and not res["pulled"]["lazy"] and CH + "out/003.png" in client.keys(CH) and ojson(CH + "job.json")["state"] == "done",
      f"continue: the whole project pulled, done again ({res['pulled']})")
# … also when every page is lettered but the stored state is not "done" (a container that died left it "lettering"): the
# failed redo leaves the page's picture and lines in the store; the project says failed, with the code
st_dead = {**status(CH), "state": "lettering"}
client.put_object(Bucket=B, Key=CH + "status.json", Body=json.dumps(st_dead).encode())
out3, tr3 = client.raw(CH + "out/003.png"), client.raw(CH + "trans/003.json")
os.environ["FAKE_WORKER_FAIL"] = "typeset"
res, marks, log = task_run(task(U, J, "redo", {"page": "003", "what": "translate"}))
os.environ.pop("FAKE_WORKER_FAIL", None)
st = status(CH)
check(not res["ok"] and res["state"] == "failed" and st["state"] == "failed" and st["note_code"] == "redo_failed"
      and st["error_code"] == "failed" and client.raw(CH + "out/003.png") == out3 and client.raw(CH + "trans/003.json") == tr3
      and not res["deleted"] and (st["n_pages"], st["n_done"]) == (st_dead["n_pages"], st_dead["n_done"]),
      f"a failed redo of a lettered project whose state was left active: its page keeps its files ({st['state']}, {st['note_code']})")
res, marks, log = task_run(task(U, J, "redo", {"page": "003", "what": "translate"}))
check(res["ok"] and status(CH)["state"] == "done" and status(CH)["error_code"] == "", "the redo again: done")

# ---- the page's drawing layers (draw/, sealed in the browser and written through the Worker's links): a task never
# pulls, sends or removes them; they stay byte for byte
DRAW = {f"draw/002{s}": os.urandom(200 + i) for i, s in enumerate((".json", ".mul.png", ".top.png", ".frames.png"))}
for rel, data in DRAW.items():
    client.put_object(Bucket=B, Key=CH + rel, Body=crypt.encrypt_bytes(CKS[J], data, J, rel))
draw_raw = {rel: client.raw(CH + rel) for rel in DRAW}
n_task = len([k for k in client.keys(CH) if not k.startswith(CH + "draw/")]) - 2   # without status.json and detail.enc
touched = []
for tk, mem in ((task(U, J, "edit", {"page": "002", "units": [{"id": 1, "tr": "Another line changed by hand"}]}), MEM1),
                (task(U, J, "redo", {"page": "002", "what": "translate"}), MEM2), (task(U, J, "continue"), MEM1)):
    # counted again before each task: an edit / redo adds the page history's objects (hist/002/…, sealed with the project)
    n_task = len([k for k in client.keys(CH) if not k.startswith(CH + "draw/")]) - 2
    res, marks, log = task_run(tk, mem=mem)
    touched += [(op, k) for _, op, k in log if k.startswith(CH + "draw/")]
    check(res["ok"] and res["pulled"]["objects"] == n_task and not any(r.startswith("draw/") for r in res["pushed"] + res["deleted"]),
          f"{tk['action']}: draw/ neither pulled ({res['pulled']['objects']} of {n_task} task objects) nor sent nor removed")
check(not touched and all(client.raw(CH + rel) == draw_raw[rel] for rel in DRAW)
      and all(opened(CH + rel) == data for rel, data in DRAW.items()),
      f"after edit, redo and continue the drawing layers are byte for byte as the browser stored them ({touched})")
cs_d = r2sync.ProjectStore(client, B, U, J, ck=CKS[J])
local_d = os.path.join(root, "draw_local")
os.makedirs(os.path.join(local_d, "draw"))
with open(os.path.join(local_d, "draw", "002.mul.png"), "wb") as f:
    f.write(b"made-up local layer")
n0 = len(client.log)
sent_d = cs_d.push_files(local_d, ["draw/002.mul.png"])
cs_d.delete(list(DRAW))
check(not sent_d and len(client.log) == n0 and not any(r.startswith("draw/") for r in cs_d.project_objects())
      and r2sync.browser_owned("draw/002.json") and not r2sync.browser_owned("out/002.png") and not r2sync.browser_owned("drawing.json"),
      "r2sync: a draw/ path is never listed for a task, sent or removed, also when asked directly")

# ---- the marked lines (marks/marks.<rev>.json.enc, sealed in the browser): a task never pulls, sends or removes the
# object; "Redo with this app" is an edit task whose line carries retranslate + hint (the line's comment): the hint
# reaches the translator inside its fenced notes block and is stored nowhere; the GPU job writes no marks file of its own
MARKS_REL = "marks/marks.1796700000.json.enc"
client.put_object(Bucket=B, Key=CH + MARKS_REL, Body=crypt.encrypt_bytes(CKS[J], os.urandom(4096), J, MARKS_REL))
marks_raw = client.raw(CH + MARKS_REL)
n_task = len([k for k in client.keys(CH) if not k.startswith((CH + "draw/", CH + "marks/"))]) - 2
n_req = len(fake.requests)
res, _, log = task_run(task(U, J, "edit", {"page": "002", "units": [{"id": 1, "retranslate": True, "hint": "ZZHINT make it warmer"}]}))
asked_m = [json.dumps(q, ensure_ascii=False) for q in fake.requests[n_req:]]
check(res["ok"] and res["pulled"]["objects"] == n_task and not any(k.startswith(CH + "marks/") for _, _op, k in log)
      and not any(r.startswith("marks") for r in res["pushed"] + res["deleted"]) and client.raw(CH + MARKS_REL) == marks_raw,
      f"an edit with retranslate + hint: marks/ neither pulled ({res['pulled']['objects']} of {n_task}) nor sent nor removed, byte for byte as stored")
check(any("reader_notes" in a and "ZZHINT make it warmer" in a for a in asked_m),
      f"the hint reached the translator in its notes block ({len(asked_m)} requests)")
check(not any(k.endswith("/marks.json") for k in client.keys(CH))
      and "ZZHINT" not in json.dumps(ojson(CH + "trans/002.json"), ensure_ascii=False)
      and not any("ZZHINT" in json.dumps(ojson(k), ensure_ascii=False) for k in client.keys(CH)
                  if k.endswith((".json", "detail.enc")) and not k.endswith("status.json") and "/marks/" not in k and "/draw/" not in k),
      "the GPU job writes no marks file, and the hint is kept in no object of the project")
check(r2sync.browser_owned(MARKS_REL) and not r2sync.browser_owned("marks.json") and not r2sync.browser_owned("trans/marks/x.json"),
      "r2sync: marks/ is the browser's folder (a file named marks.json at the top is not)")
client.delete_object(Bucket=B, Key=CH + MARKS_REL)   # (the counts below are of the task's own objects and draw/)


def rev_sequence(ch, jb):
    """Every detail.enc of a project written so far, opened: (their revs in write order, ok) where ok = each rev is above
    every earlier one (a page that refuses a lower rev never refuses a real one) and the status.json written next
    carries the same rev."""
    revs, ok, pending = [], True, None
    for key, body in client.revs:
        if not key.startswith(ch):
            continue
        if key.endswith("/detail.enc"):
            r = json.loads(crypt.decrypt_bytes(CKS[jb], body, jb, "detail.enc"))["rev"]
            ok = ok and (not revs or r > revs[-1])
            revs.append(r)
            pending = r
        elif pending is not None:
            ok = ok and json.loads(body)["rev"] == pending
            pending = None
    return revs, ok


revs, ok = rev_sequence(CH, J)
check(ok and len(revs) >= 6, f"rev: every detail.enc of the project so far (progress, end, a failed task) above the last one; "
      f"status.json follows with the same ({revs})")
client.delete_object(Bucket=B, Key=CH + "status.json")   # lost (or an older one served): the stored detail is the floor
res, _, _ = task_run(task(U, J, "edit", {"page": "001", "units": [{"id": 1, "tr": "Another hand edit"}]}))
check(res["ok"] and ojson(CH + "detail.enc")["rev"] == revs[-1] + 1 and status(CH)["rev"] == revs[-1] + 1,
      f"rev: with status.json gone, the next detail.enc still follows the last one ({revs[-1]} -> {ojson(CH + 'detail.enc')['rev']})")

# ---- a second container continues a project the first could not finish
J2 = "20261124-120500_ghijkl"
CH2 = f"ch/{U}/{J2}/"
upload(U, J2, pages(2))
os.environ["FAKE_WORKER_FAIL"] = "typeset"
res, _, _ = task_run(task(U, J2, "start", {}, options={"src": "ko", "dst": "ja"}))
os.environ.pop("FAKE_WORKER_FAIL", None)
check(res["state"] == "failed" and ojson(CH2 + "job.json")["state"] == "failed" and CH2 + "layout/001.json" in client.keys(CH2),
      "project 2 failed at lettering in container 1; what it made is in the store")
res, _, log = task_run(task(U, J2, "continue"), mem=MEM2)
wl = [json.loads(line) for line in opened(CH2 + "fake_worker.log").decode().splitlines()]
check(res["ok"] and all(CH2 + f"out/00{n}.png" in client.keys(CH2) for n in (1, 2)), "container 2 finished project 2")
check(sum(1 for e in wl if e["cmd"] == "detect") == 1 and not any(k.startswith((CH2 + "layout/", CH2 + "src/")) for k in puts(log)),
      "container 2 did not read the pages again (layout came from the store)")
res, _, log = task_run(task(U, J2, "start", {}, options={"src": "ko", "dst": "ja"}), mem=MEM2)
check(res["ok"] and not puts(log, CH2 + "src/"), "the same start again (a retry, a preempted container) continues the project")

# ---- malformed and refused tasks: failed, code in status.json; nothing sealed without an opened envelope
def refused(tk, code, word=None, sealed=False):
    jb = tk["job"]
    ch = f"ch/{U}/{jb}/"
    before = set(k for k in client.keys(ch) if k != ch + "status.json")
    res, _, log = task_run(tk)
    st = client.json(ch + "status.json") if ch + "status.json" in client.keys(ch) else {}
    ok = res["state"] == "failed" and res["error_code"] == code and st.get("error_code") == code and st.get("state") == "failed" \
        and st.get("note_code") == ""   # (only a multi-page edit whose lines were written has a note code here)
    if word:
        ok = ok and word in ojson(ch + "job.json")["error"]
    if not sealed:
        ok = ok and set(puts(log)) == {ch + "status.json"} and set(k for k in client.keys(ch) if k != ch + "status.json") == before
    check(ok, f"{code}{' (' + word + ')' if word else ''}: failed in the store{'' if sealed else ', status.json only'}")
    return res


def kept(tk, code):
    """A refused edit / redo of a finished project: it stays done, as it was (only status.json written: done, the code,
    note <action>_failed; the sealed objects untouched)."""
    jb, act = tk["job"], tk["action"]
    ch = f"ch/{U}/{jb}/"
    before = {k: client.raw(k) for k in client.keys(ch) if k != ch + "status.json"}
    res, _, log = task_run(tk)
    st = client.json(ch + "status.json")
    ok = (res["state"] == "done" and not res["ok"] and res["error_code"] == code and st["state"] == "done"
          and st["error_code"] == code and st["note_code"] == act + "_failed")
    same = set(puts(log)) == {ch + "status.json"} and {k: client.raw(k) for k in client.keys(ch) if k != ch + "status.json"} == before
    check(ok and same, f"{act} refused with {code} on a finished project: still done, status.json only ({st['state']}, {st['note_code']})")
    return res


def silent(tk, code):
    """A task that waited too long or whose project is gone: nothing of the project is written, its status.json included
    (test_deploy_task_mark.py)."""
    ch = f"ch/{U}/{tk['job']}/"
    before = {k: client.raw(k) for k in client.keys(ch)}
    res, _, log = task_run(tk)
    check(not res["ok"] and res.get("refused") == res["error_code"] == code and not puts(log)
          and {k: client.raw(k) for k in client.keys(ch)} == before, f"{tk['action']} refused with {code}: nothing written ({res})")


J3 = "20261124-121000_mnopqr"
for jb in (J3, J3 + "c"):   # (the Worker's first one, before any task)
    client.put_object(Bucket=B, Key=f"ch/{U}/{jb}/status.json", Body=json.dumps(
        {"v": 1, "state": "queued", "progress": None, "n_pages": 1, "n_done": 0, "note_code": "starting", "error_code": "",
         "rev": 0, "updated": int(time.time())}).encode())
refused(dict(task(U, J3, "start"), action="fly"), "bad_task")
refused(task(U, J3, "start", {}, title="in the clear"), "plain_fields")
refused({"user": U, "job": J3, "action": "continue", "arrived": int(time.time())}, "envelope_refused")
refused(task(U, J3, "continue", env_job=J), "envelope_refused")                                  # sealed for another job
refused(task(U, J3, "continue", pub=PUB2), "envelope_refused")                                   # sealed to another key
tk = task(U, J3, "continue")
tk["envelope"] = dict(tk["envelope"], ct=crypt.b64e(bytes([crypt.b64d(tk["envelope"]["ct"])[0] ^ 1]) + crypt.b64d(tk["envelope"]["ct"])[1:]))
refused(tk, "envelope_refused")                                                                  # tampered
refused(task(U, J3, "continue", t=int(time.time()) - 1000), "envelope_refused")                  # too old at arrival
silent(task(U, J3, "continue", arrived=int(time.time()) - pipeline.MAX_WAIT - 5), "queue_timeout")
refused(task(U, J3, "continue", arrived=int(time.time()) + 600), "bad_task")
refused(task(U, J3, "start", {}, options={"src": "ja", "dst": "en"}), "no_uploads", "no_uploads", sealed=True)
refused(task(U, J3 + "c", "continue"), "no_project", "no such project", sealed=True)
silent(task(U, J3 + "x", "continue"), "no_project")   # (deleted: nothing of it in the store)
kept(task(U, J2, "redo", {"page": "001", "what": "paint"}), "bad_task")
kept(task(U, J2, "edit", {"page": "001", "units": "not a list"}), "bad_task")
kept(task(U, J2, "edit", {"page": "001", "units": []}), "bad_task")   # no line edits and no panels
kept(task(U, J2, "edit", {"page": "../001", "units": [{"id": 1}]}), "bad_task")
kept(task(U, J2, "edit", {"page": "009", "units": [{"id": 1}]}), "no_such_page")
kept(task(U, J2, "edit", {"page": "001", "units": [{"id": 99, "tr": "A made-up line"}]}), "bad_edit")   # no such line
kept(task(U, J2, "edit", {"page": "001", "units": [{"id": 1}]}, pub=PUB2), "envelope_refused")   # opened by no key held

# ---- ↶ ↷ the page history (hist/**, one project file like any other): an edit's who-label, a history undo / redo as an
# edit task {page, history}, its objects sealed and pulled lazily, its refusals leave the project as it was
def hist_of(pg):
    """Page pg's history as the sealed detail carries it (summary + cursor + steps)."""
    return next(p for p in ojson(CH + "detail.enc")["pages"] if p["name"] == pg)["hist"]


def line1(pg):
    return ojson(CH + f"trans/{pg}.json")["units"]["1"]["tr"]


h0 = hist_of("001")
res, _, log = task_run(task(U, J, "edit", {"page": "001", "units": [{"id": 1, "tr": "A made-up line of an agent"}], "who": "agent"}))
h1 = hist_of("001")
check(res["ok"] and h1["steps"][-1]["who"] == "agent" and h1["steps"][-1]["what"] == "edit" and h1["cursor"] == len(h1["steps"])
      and len(h1["steps"]) == len(h0["steps"]) + 1 and h1["undo"] and not h1["redo"] and h1["locked"] == "",
      f"an edit with who agent: its step is labelled agent, the detail carries the full step list ({h1['steps'][-1:]})")
check(all({"id", "who", "what", "t", "undone"} <= set(s) and isinstance(s["t"], (int, float)) for s in h1["steps"])
      and h1["steps"][0]["who"] == "user", "the detail's steps: id, who, what, t (the job's clock), undone; the earlier edit without who is the user's")
out1 = client.raw(CH + "out/001.png")
res, _, log = task_run(task(U, J, "edit", {"page": "001", "history": "undo"}))
h2, p2 = hist_of("001"), {k[len(CH):] for k in puts(log, CH)}
check(res["ok"] and res["pulled"]["lazy"] and line1("001") == "Another hand edit" and h2["cursor"] == h1["cursor"] - 1
      and h2["steps"][-1]["undone"] and h2["redo"] and status(CH)["state"] == "done" and status(CH)["error_code"] == "",
      f"history undo (an edit task): the agent's line goes, the user's is back; one step undone; done ({res['error_code']})")
check({"out/001.png", "trans/001.json", "hist/001.json"} <= p2 and client.raw(CH + "out/001.png") != out1
      and not any(x.startswith(("out/002", "out/003", "hist/002", "hist/003")) for x in p2),
      f"… the page lettered again and sent, nothing of the other pages ({sorted(p2)})")
res, _, log = task_run(task(U, J, "edit", {"page": "001", "history": "redo"}), mem=MEM2)
h3 = hist_of("001")
check(res["ok"] and line1("001") == "A made-up line of an agent" and h3["cursor"] == h1["cursor"] and not h3["steps"][-1]["undone"]
      and "out/001.png" in {k[len(CH):] for k in puts(log, CH)}, "history redo in another container: the agent's line back, lettered again")
hk = [k for k in client.keys(CH + "hist/")]
check(CH + "hist/001.json" in hk and any(k.endswith(".text.json") for k in hk) and any(k.endswith(".mask_text.png") for k in hk)
      and all(client.raw(k)[:4] == b"WTN1" for k in hk) and not any(b"made-up line" in client.raw(k) for k in hk)
      and ojson(CH + "hist/001.json")["cursor"] == h3["cursor"],
      f"hist/**: the index, the text snapshots and the masks' copies are sealed objects under the project key ({len(hk)} objects)")
# lazy pull: page 001's history (JSON and mask copies) opened, the other pages' mask copies stood in by empty files
stand_in = sorted(r for r in r2sync.ProjectStore(client, B, U, J).project_objects() if pipeline._heavy(r) and pipeline._page_of(r) != "001")
res, _, log = task_run(task(U, J, "edit", {"page": "001", "history": "undo"}))
check(res["ok"] and res["pulled"]["lazy"] and res["pulled"]["placeholders"] == len(stand_in)
      and any(r.startswith("hist/002/") for r in stand_in) and not any(r.startswith("hist/001/") for r in stand_in)
      and line1("001") == "Another hand edit",
      f"lazy pull: page 001's hist/ files are opened, the other pages' mask copies stand in ({res['pulled']['placeholders']} stand-ins)")
check(pipeline._page_of("hist/002/base.mask_text.png") == "002" and pipeline._heavy("hist/002/s0003.mask_bubbles.png")
      and not pipeline._heavy("hist/002.json") and not pipeline._heavy("hist/002/s0003.text.json"), "hist/ paths: page and kind")
# a new step drops the undone one: its snapshot leaves the store too
tail = [k for k in client.keys(CH + "hist/001/") if hist_of("001")["steps"][-1]["id"] in k]
res, _, log = task_run(task(U, J, "edit", {"page": "001", "units": [{"id": 1, "tr": "A third made-up line"}]}))
h4 = hist_of("001")
check(res["ok"] and tail and all(k not in client.keys(CH) for k in tail) and all(k[len(CH):] in res["deleted"] for k in tail)
      and not any(s["undone"] for s in h4["steps"]) and h4["steps"][-1]["who"] == "user",
      f"a new edit cuts the undone step: its snapshot removed from the store ({[k[len(CH):] for k in tail]})")
kept(task(U, J, "edit", {"page": "001", "history": "redo"}), "no_redo")
empty = [p["name"] for p in ojson(CH + "detail.enc")["pages"] if not p["hist"]["steps"]]
if empty:
    kept(task(U, J, "edit", {"page": empty[0], "history": "undo"}), "no_undo")
else:
    check(False, "a page without steps for the no_undo check")
kept(task(U, J, "edit", {"page": "001", "units": [{"id": 1, "tr": "x"}], "who": "model"}), "bad_task")   # never "model"
kept(task(U, J, "edit", {"page": "001", "history": "sideways"}), "bad_task")
kept(task(U, J, "edit", {"page": "001", "history": "undo", "units": [{"id": 1, "tr": "x"}]}), "bad_task")
kept(task(U, J, "edit", {"page": "009", "history": "undo"}), "no_such_page")
# a page re-translate that did not end (the job.json still names it; nothing is queued at the start of a hosted task, so
# the page is not locked): ↶ calls it off - the text in force stays, the page is lettered again, no step moves
jj, hc0, l0 = ojson(CH + "job.json"), hist_of("001"), line1("001")
client.put_object(Bucket=B, Key=CH + "job.json", Body=crypt.encrypt_json(CKS[J], {**jj, "redo": [{"page": "001", "what": "translate"}]}, J, "job.json"))
res, _, log = task_run(task(U, J, "edit", {"page": "001", "history": "undo"}))
hc1 = hist_of("001")
check(res["ok"] and not ojson(CH + "job.json").get("redo") and line1("001") == l0 and hc1["cursor"] == hc0["cursor"]
      and [s["undone"] for s in hc1["steps"]] == [s["undone"] for s in hc0["steps"]] and "pending" not in hc1
      and CH + "job.json" in puts(log), "↶ on a page whose re-translate did not end: called off (no step moved, the redo entry gone; the page"
      f" lettered again from the same text) ({res['state']}; cursor {hc0['cursor']} -> {hc1['cursor']})")
res, _, _ = task_run(task(U, J, "edit", {"page": "001", "history": "undo"}))
check(res["ok"] and line1("001") == "Another hand edit", "then ↶ undoes the newest step as before")
check(pipeline.check_fields("edit", {"page": "001", "history": "redo", "who": "agent"}) == {"page": "001", "who": "agent", "history": "redo"}
      and pipeline.check_fields("edit", {"page": "001", "units": [], "panels": None, "who": "user"})["who"] == "user",
      "check_fields: the history shape {page, history, who?}; who on a line edit")
refused(task(U, J3, "continue", history="undo"), "plain_fields")   # never in the clear
refused(task(U, J3, "continue", step="s0001"), "plain_fields")
# the step the page means travels with a history step: another one is refused and the project stays as it was
check(pipeline.check_fields("edit", {"page": "001", "history": "undo", "step": "s0003", "who": "agent"})
      == {"page": "001", "history": "undo", "step": "s0003", "who": "agent"}, "check_fields: {page, history, step?, who?}")
bad_steps = ({"page": "001", "history": "undo", "step": "../x"}, {"page": "001", "history": "undo", "step": 3},
             {"page": "001", "history": "redo", "step": "s12"}, {"page": "001", "history": "undo", "step": "s" + "1" * 13},
             {"page": "001", "units": [{"id": 1}], "step": "s0003"})
codes = []
for f in bad_steps:
    try:
        pipeline.check_fields("edit", f)
        codes.append(None)
    except pipeline.TaskError as e:
        codes.append(e.code)
check(codes == ["bad_task"] * len(bad_steps), f"check_fields: a step that is not a step id, or a step without history: bad_task ({codes})")
samples = ["s0001", "s12345", "s123", "x0001", "s0001x", "s0001\n", "", "S0001", "s000١"]
check([bool(pipeline.STEP_RE.fullmatch(x)) for x in samples] == [bool(core_history.STEP_ID.match(x)) for x in samples],
      "the job's step id pattern = the core's (up to 12 digits)")
hs = hist_of("001")
newest = hs["steps"][hs["cursor"] - 1]["id"]
other = next(s["id"] for s in hs["steps"] if s["id"] != newest)
kept(task(U, J, "edit", {"page": "001", "history": "undo", "step": other}), "no_undo")
res, _, _ = task_run(task(U, J, "edit", {"page": "001", "history": "undo", "step": newest}))
hs2 = hist_of("001")
check(res["ok"] and hs2["cursor"] == hs["cursor"] - 1 and hs2["steps"][hs["cursor"] - 1]["undone"],
      "a history undo naming the newest step: that step undone")
kept(task(U, J, "edit", {"page": "001", "history": "redo", "step": other}), "no_redo")
res, _, _ = task_run(task(U, J, "edit", {"page": "001", "history": "redo", "step": newest}))
check(res["ok"] and hist_of("001")["cursor"] == hs["cursor"], "a history redo naming it: back")
# a push that stops half-way: the page's history index goes after every other file of the task, so it never names a
# state the store does not hold; files sent before it are kept by the next task as a user step (never the model's)
res, _, _ = task_run(task(U, J, "edit", {"page": "001", "units": [{"id": 1, "tr": "A line before a torn push"}]}))
c_t = hist_of("001")["cursor"]
client.fail_on = "/trans/001.json"
res, _, log = task_run(task(U, J, "edit", {"page": "001", "history": "undo"}))
client.fail_on = None
p = puts(log, CH)
check(res["error_code"] == "store" and CH + "hist/001.json" not in p and CH + "trans/001.json" not in p
      and ojson(CH + "hist/001.json")["cursor"] == c_t and line1("001") == "A line before a torn push",
      f"the store refuses the page's lines: the history index is not sent either ({res['error_code']})")
client.fail_on = "/hist/001.json"
res, _, log = task_run(task(U, J, "edit", {"page": "001", "history": "undo"}))
client.fail_on = None
p = [k[len(CH):] for k in puts(log, CH)]
check(res["error_code"] == "store" and "trans/001.json" in p and ojson(CH + "hist/001.json")["cursor"] == c_t
      and line1("001") != "A line before a torn push", "the store refuses the index: the lines went, the index still names the step")
res, _, _ = task_run(task(U, J, "edit", {"page": "001", "history": "undo"}))
hs3 = hist_of("001")
check(res["ok"] and [(s["who"], s["what"], s["undone"]) for s in hs3["steps"][-1:]] == [("user", "edit", True)]
      and not any(s["who"] == "model" for s in hs3["steps"]) and line1("001") == "A line before a torn push",
      f"the next undo: the lines it found with no step became a user step first (none labelled the model) ({hs3['steps'][-2:]})")
check([pipeline._push_rank(r) for r in ("hist/001/s0004.text.json", "trans/001.json", "layout/001.json", "out/001_fit.json",
                                         "out/001.png", "hist/001.json", "job.json")] == [0, 1, 2, 3, 4, 5, 6],
      "push order: snapshots, lines, reading, small files, pictures, the history index, job.json")
check(sorted(["out/001.png", "layout/001.json", "trans/001.json", "src/001.jpg", "src_orig/001.png", "job.json"],
             key=pipeline._push_rank)[:3] == ["src/001.jpg", "trans/001.json", "layout/001.json"],
      "push order: a page's source picture before its lines and its reading (the size line makes it smaller first)")
# 💾 Apply on a page whose re-translate was asked and never ran (its lines are not there): refused, the project as it was
check(pipeline.error_code_of(PAGE_WAITS) == "page_waiting", "the core's page_waiting sentence -> its code")
jj = ojson(CH + "job.json")
client.put_object(Bucket=B, Key=CH + "job.json", Body=crypt.encrypt_json(CKS[J], {**jj, "redo": [{"page": "002", "what": "translate"}]}, J, "job.json"))
tr2_store = client.raw(CH + "trans/002.json")
client.delete_object(Bucket=B, Key=CH + "trans/002.json")
kept(task(U, J, "edit", {"page": "002", "units": [{"id": 1, "tr": "Too early"}]}), "page_waiting")
res, _, _ = task_run(task(U, J, "edit", {"page": "002", "history": "undo"}))
check(res["ok"] and CH + "trans/002.json" in client.keys(CH) and not ojson(CH + "job.json").get("redo")
      and json.loads(opened(CH + "trans/002.json")) == json.loads(crypt.decrypt_bytes(CKS[J], tr2_store, J, "trans/002.json")),
      "then ↶ calls the re-translate off: the page's lines back in the store")
# a project that is not finished (its start failed in the lettering)
J2b = "20261124-120700_failed"
CH2b = f"ch/{U}/{J2b}/"
upload(U, J2b, pages(1))
os.environ["FAKE_WORKER_FAIL"] = "typeset"
task_run(task(U, J2b, "start", {}, options={"src": "ko", "dst": "ja"}))
os.environ.pop("FAKE_WORKER_FAIL", None)
check(status(CH2b)["state"] == "failed", "a project whose start failed in the lettering: failed")
# a one-page edit (💾 Apply) refused before anything was written changes nothing: the project keeps its status.json state,
# codes and rev, nothing else is written (the core: a page or a line it does not have; this job's check: no line edits)
for f, code in (({"page": "009", "units": [{"id": 1}]}, "no_such_page"),
                ({"page": "001", "units": [{"id": 99, "tr": "A made-up line"}]}, "bad_edit"),
                ({"page": "001", "units": []}, None)):
    st_b = status(CH2b)
    sealed_b = {k: client.raw(k) for k in client.keys(CH2b) if k != CH2b + "status.json"}
    res, _, log = task_run(task(U, J2b, "edit", f))
    st_a = status(CH2b)
    check((res["error_code"] == code if code else res["error_code"] in ("bad_edit", "bad_task")) and res["state"] == "failed"
          and {k: v for k, v in st_a.items() if k not in ("updated", "task")} == {k: v for k, v in st_b.items() if k not in ("updated", "task")}
          and set(puts(log)) == {CH2b + "status.json"}
          and {k: client.raw(k) for k in client.keys(CH2b) if k != CH2b + "status.json"} == sealed_b,
          f"a one-page edit refused before any write ({res['error_code']}) on a failed project: status.json as it was "
          f"(state, codes, rev), nothing else written")


def half_edit_factory(cfg_t, user, on_event, log):
    """A core whose one-page edit changes a file of the project, then refuses (made up)."""
    s = factory([])(cfg_t, user, on_event, log)

    def half(jid, page, units, **k):
        with open(os.path.join(s.dir(jid), "job.json"), "ab") as fh:
            fh.write(b"\n")
        raise ValueError("line 1: a made-up refusal after a write")
    s.edit = half
    return s


# … a refusal after a write is not one that changed nothing: the project ends failed, the sentence sealed, rev up
st_b = status(CH2b)
res = pipeline.work(task(U, J2b, "edit", {"page": "001", "units": [{"id": 1, "tr": "A made-up line"}]}), store, cfg, [PEM],
                    session_factory=half_edit_factory, log=quiet, mem_dir=MEM1, require_memory=False)
check(res["state"] == "failed" and res["error_code"] == "bad_edit" and status(CH2b)["error_code"] == "bad_edit"
      and status(CH2b)["rev"] > st_b["rev"] and "a made-up refusal after a write" in ojson(CH2b + "job.json")["error"],
      f"a one-page edit the core refused after a write: failed, its sentence sealed, rev up ({st_b['rev']} -> {status(CH2b)['rev']})")
# … and a refused history step changes nothing either, so even a project that is not finished keeps its state and codes
st_b, sealed_b = status(CH2b), {k: client.raw(k) for k in client.keys(CH2b) if k != CH2b + "status.json"}
res, _, log = task_run(task(U, J2b, "edit", {"page": "001", "history": "undo"}))
st_a = status(CH2b)
check(res["error_code"] == "history_locked" and res["state"] == st_b["state"] == st_a["state"] == "failed"
      and st_a["error_code"] == st_b["error_code"] and set(puts(log)) == {CH2b + "status.json"}
      and {k: client.raw(k) for k in client.keys(CH2b) if k != CH2b + "status.json"} == sealed_b,
      f"a history step on a page never lettered (no_base) of a failed project: refused, the project as it was ({st_a['error_code']})")
# an envelope 1000 s old that arrived 900 s ago (it waited for a GPU): opened against its arrival, so it runs (what the
# project's status tells is older still)
st = status(CH2)
client.put_object(Bucket=B, Key=CH2 + "status.json", Body=json.dumps({**st, "task": {**st["task"], "at": st["task"]["at"] - 1000}}).encode())
res, _, _ = task_run(task(U, J2, "continue", t=int(time.time()) - 1000, arrived=int(time.time()) - 900))
check(res["ok"], f"an envelope that waited 900 s for a GPU opens against its arrival time ({res['error_code']})")
# during a key change the job holds both keys
res = pipeline.work(task(U, J2, "continue", pub=PUB2), store, cfg, [PEM, PEM2], session_factory=factory([]), log=quiet,
                    mem_dir=MEM1, require_memory=False)
check(res["ok"], "a key change: an envelope sealed to the new key opens while the job holds both")
J4 = "20261124-121500_stuvwx"
upload(U, J4, pages(1))
refused(task(U, J4, "start", {}, options={"src": "en", "dst": "en"}), "bad_options", "pair", sealed=True)
# 🖼 text on the artwork (transapp/art_text.py): the sealed option reaches the core's job.json and its detail; a malformed
# value is refused as bad_options (the Worker refuses it first: deploy/worker/test/launch.test.mjs)
J4n = "20261124-121505_atxnar"
upload(U, J4n, pages(1))
os.environ["FAKE_WORKER_GROUND"] = "2=art"
res, _, _ = task_run(task(U, J4n, "start", {}, options={"src": "ja", "dst": "ko", "art_text": "narration"}))
os.environ.pop("FAKE_WORKER_GROUND", None)
_un = {u["id"]: u for u in ojson(f"ch/{U}/{J4n}/detail.enc")["pages"][0]["units"]}
check(res["ok"] and ojson(f"ch/{U}/{J4n}/job.json")["options"]["art_text"] == "narration"
      and _un[2]["art"] and _un[2]["keep"] and _un[3]["art"] and _un[3]["keep"] and not _un[1]["art"] and not _un[1]["keep"],
      "🖼 narration carried into the sealed project: the piece on drawn art and the sound word kept, the balloon translated")
J4b = "20261124-121506_atxbad"
upload(U, J4b, pages(1))
refused(task(U, J4b, "start", {}, options={"src": "ja", "dst": "ko", "art_text": "everything"}), "bad_options", "art_text", sealed=True)
J4c = "20261124-121507_atxnum"
upload(U, J4c, pages(1))
refused(task(U, J4c, "start", {}, options={"src": "ja", "dst": "ko", "art_text": 1}), "bad_options", "art_text", sealed=True)
J5 = "20261124-121600_bad_zip"
upload(U, J5, [("my real file name.zip", b"not a zip at all")])
r = refused(task(U, J5, "start", {}, options={"src": "ja", "dst": "ko"}), "bad_zip", "0001.zip", sealed=True)
check("my real file name" not in ojson(f"ch/{U}/{J5}/job.json")["error"], "an upload's error names the neutral name, not the user's")
# a small archive whose one "page" unpacks to 64 MiB (about 1000 : 1): refused from the zip's directory, nothing unpacked
J5b = "20261124-121610_big_zip"
_zb = io.BytesIO()
with zipfile.ZipFile(_zb, "w", zipfile.ZIP_DEFLATED) as _z:
    _z.writestr("001.png", pages(1)[0][1] + b"\0" * (64 * 1024 * 1024))
check(len(_zb.getvalue()) < 200_000, "the made-up archive is small")
upload(U, J5b, [("big.cbz", _zb.getvalue())])
refused(task(U, J5b, "start", {}, options={"src": "ja", "dst": "ko"}), "too_big", "is too big: a page may have at most", sealed=True)
# every kind the core reads keeps its extension on the way in (the neutral name = the position + the real extension), so a
# .cb7 and a two-page .tiff become pages; a name of no kind the core knows becomes .bin, which the core leaves out
try:
    import libarchive as _la
    from libarchive.entry import ArchiveEntry as _AE
except Exception:
    _la = None
if _la is None:
    check(True, "skipped: libarchive-c is not installed (the .cb7 of the kinds check is written with it)")
else:
    class _File(_AE):
        def __init__(self, name, data):
            super().__init__(pathname=name, filetype=0o100000, size=len(data), perm=0o644)
            self._data = data

        def get_blocks(self):
            yield self._data
    _kinds = os.path.join(tmp_root("kinds_"), "made-up.cb7")
    with _la.file_writer(_kinds, "7zip") as _arc:
        _arc.add_entries([_File(n, page_png(label=n)) for n in ("001.png", "002.png")])
    from PIL import Image as _Image  # noqa: E402
    _tb, _ims = io.BytesIO(), [_Image.open(io.BytesIO(page_png(label=s))).convert("RGB") for s in ("t1", "t2")]
    _ims[0].save(_tb, "TIFF", save_all=True, append_images=_ims[1:])
    J5k = "20261124-121615_kinds"
    upload(U, J5k, [("made-up a.cb7", open(_kinds, "rb").read()), ("made-up b.tiff", _tb.getvalue()),
                    ("made-up notes.txt", b"made-up words, not a page")])
    res, _, _ = task_run(task(U, J5k, "start", {"title": "made-up kinds"}, options={"src": "ja", "dst": "en"}))
    _job = ojson(f"ch/{U}/{J5k}/job.json")
    check(res["ok"] and res["state"] == "done" and res["pulled"]["inputs"] == 3
          and _job.get("uploads") == ["0001.cb7", "0002.tiff", "0003.bin"]
          and len(ojson(f"ch/{U}/{J5k}/detail.enc")["pages"]) == 4,
          f"a hosted start with a .cb7, a .tiff and a .txt: the core gets 0001.cb7 and 0002.tiff, 4 pages, the .txt as .bin "
          f"({res.get('state')}, {res.get('error_code')}, {_job.get('uploads')}, {_job.get('error', '')[:80]})")
# a project whose uploads are larger together than the job may open: refused from the listing's sizes, before one upload is
# fetched (every upload is opened in memory and kept there until the core has taken it)
check(pipeline.inputs_cap({"limits": {"max_unpacked_mb": 2000}}) == 2000 * 2 ** 20 + 16 * 2000 + 4 * 2 ** 20
      and pipeline.inputs_cap({}) == pipeline.inputs_cap({"limits": {"max_unpacked_mb": 2000}}),
      "the uploads' cap: what the pages may unpack to + the sealing's bytes (2,000 MB when the setting is missing)")
J5c = "20261124-121620_big_sum"
upload(U, J5c, [("a.png", pages(1)[0][1] + b"\0" * (3 * 2 ** 20)), ("b.png", pages(1)[0][1] + b"\0" * (3 * 2 ** 20))])
_limits0, _got, _get0 = cfg.get("limits"), [], client.get_object
cfg["limits"] = {**(_limits0 or {}), "max_unpacked_mb": 1}    # the cap: 1 MiB + 4 MiB of slack; the uploads: 6 MiB


def _noting_get(Bucket, Key, **kw):
    _got.append(Key)
    return _get0(Bucket=Bucket, Key=Key, **kw)


client.get_object = _noting_get
try:
    refused(task(U, J5c, "start", {}, options={"src": "ja", "dst": "ko"}), "too_big", "files are too big together: at most 5 MB",
            sealed=True)
finally:
    del client.get_object
    if _limits0 is None:
        cfg.pop("limits", None)
    else:
        cfg["limits"] = _limits0
_fetched = [k for k in _got if k.startswith(f"in/{U}/{J5c}/")]
check(not _fetched, f"too big together: no upload was fetched before the refusal ({len(_fetched)} fetched)")
check(not any(k.startswith(f"ch/{U}/{J5c}/src/") for k in client.keys(f"ch/{U}/{J5c}/")), "… and nothing of it is stored as a page")
# objects swapped between names (or projects) do not open: name and job are bound into every sealed file
good = client.raw(CH2 + "trans/001.json")
client.put_object(Bucket=B, Key=CH2 + "trans/001.json", Body=client.raw(CH2 + "trans/002.json"))
refused(task(U, J2, "continue"), "sealed_object", "does not open", sealed=True)
client.put_object(Bucket=B, Key=CH2 + "trans/001.json", Body=good)
res, _, _ = task_run(task(U, J2, "continue"))
check(res["ok"], "a continue after the failures puts the project right again")
revs2, ok = rev_sequence(CH2, J2)
check(ok and len(revs2) >= 4, f"rev of project 2 (failures, a second container, refusals): always above the last ({revs2})")

# ---- the frame edit's fields: a line's box and the page's panels pass the task's checks; a malformed one is bad_edit
for units, panels, what in (([{"id": 1, "box": [1, 2, "x", 4]}], None, "box"), ([{"id": 1, "box": [1, 2, 3]}], None, "box"),
                            ([{"id": 1, "box": [True, 2, 3, 4]}], None, "box"), ([{"id": 1, "box": [0, 0, 1e9, 9]}], None, "box"),
                            ([{"id": 1}], "all", "panels"), ([{"id": 1}], [[0, 0, 9, 9]] * 61, "panels"),
                            ([{"id": 1}], [[0, 0, 9]], "panels")):
    f = {"page": "001", "units": units}
    if panels is not None:
        f["panels"] = panels
    kept(task(U, J2, "edit", f), "bad_edit")
    try:
        pipeline.check_fields("edit", f)
        sentence = ""
    except pipeline.TaskError as e:
        sentence = str(e)
    check(sentence in ("a line's box: four numbers, or null for the automatic frame",
                       "panels: at most 60 boxes of four numbers, or null"), f"bad_edit ({what}): a fixed sentence (it repeats no value)")
res, _, _ = task_run(task(U, J2, "continue"))
check(res["ok"], "project 2 done after the refused edits")
got = []


def panels_factory(accepts):
    """A real Session whose edit takes `panels` (the core with the frame edit) or not (the core before it)."""
    def make(cfg_t, user, on_event, log):
        s = factory([])(cfg_t, user, on_event, log)
        orig = s.edit
        if accepts:
            def edit(jid, page, units, panels="(not passed)"):
                got.append(panels)
                return orig(jid, page, units)
        else:
            def edit(jid, page, units):
                got.append("(old core)")
                return orig(jid, page, units)
        s.edit = edit
        return s
    return make


def edit_run(fields, accepts):
    return pipeline.work(task(U, J2, "edit", fields), store, cfg, [PEM], session_factory=panels_factory(accepts), log=quiet,
                         mem_dir=MEM1, require_memory=False)


BOXES = [[0, 0, 800, 550], [0, 550.5, 800, 1100]]
res = edit_run({"page": "001", "units": [{"id": 1, "box": [10, 20, 300, 400]}], "panels": BOXES}, True)
check(res["ok"] and got[-1] == BOXES, f"an edit with a line's box and the page's panels: done, panels handed to Session.edit ({got[-1:]})")
res = edit_run({"page": "001", "units": [], "panels": BOXES}, True)
check(res["ok"] and got[-1] == BOXES, "an edit that only moves panel frames (no line edits) runs")
res = edit_run({"page": "001", "units": [{"id": 1, "box": None}], "panels": None}, True)
check(res["ok"] and got[-1] is None, "panels null (the detector's again) and box null pass; null is handed on as None")
res = edit_run({"page": "001", "units": [{"id": 1, "tr": "A line"}]}, True)
check(res["ok"] and got[-1] == "(not passed)", "an edit without panels does not pass the argument (works with a core before the frame edit)")
res = edit_run({"page": "001", "units": [{"id": 1, "tr": "A line"}]}, False)
check(res["ok"] and got[-1] == "(old core)", "a core without panels: an edit without them runs")
n_got = len(got)
res = edit_run({"page": "001", "units": [{"id": 1}], "panels": BOXES}, False)
check(res["error_code"] == "bad_edit" and len(got) == n_got and status(CH2)["error_code"] == "bad_edit",
      "a core without panels: an edit that carries them is bad_edit, the core is not called")
res, _, _ = task_run(task(U, J2, "continue"))
check(res["ok"], "project 2 done again after the frame edits")
# a manifest that does not match its files
J6 = "20261124-121700_badman"
upload(U, J6, pages(1))
client.delete_object(Bucket=B, Key=f"in/{U}/{J6}/f001")
refused(task(U, J6, "start", {}, options={"src": "ja", "dst": "ko"}), "bad_manifest", "bad_manifest", sealed=True)

# ---- the multi-page edit (slice E: 🔍 find and replace, 📛 the names list): one sealed edit task {edits, what, names?, who?}
from transapp import jobs as core_jobs, names as core_names  # noqa: E402
check((pipeline.MANY_PAGES, pipeline.MANY_UNITS, pipeline.TR_MAX, pipeline.MANY_WHAT)
      == (core_jobs.MANY_PAGES, core_jobs.MANY_UNITS, core_jobs.TR_MAX, core_jobs.MANY_WHAT)
      and (pipeline.NAME_MAX, pipeline.NAME_CHANGES) == (core_names.NAME_MAX, core_names.MAX_CHANGES),
      "the multi-page edit's limits = the core's (pages, lines, a line's text, what; a name's length, a request's names)")
check(all(pipeline.error_code_of(s) == "bad_edit" for s in (core_names.BAD_NAME, core_names.TOO_MANY, core_names.BAD_SHAPE,
                                                           "pages: each page once", "what: replace or names",
                                                           "give pages (the lines to change) or names (changes to the proper nouns)",
                                                           "units: only id, tr and was", "line 4: the text is empty")),
      "the core's refusals of a multi-page edit -> bad_edit")
refused(task(U, J3, "continue", edits=[]), "plain_fields")    # never in the clear
refused(task(U, J3, "continue", names={"set": {}}), "plain_fields")
MK = "ZQMANY"   # a marker in the values: no refusal's sentence may repeat it
good = pipeline.check_fields("edit", {"edits": [{"page": "001", "units": [{"id": "4", "tr": "A new line", "was": "The old"},
                                                                           {"id": 5, "tr": "Another", "was": None}]}],
                                      "what": "replace", "who": "agent"})
check(good == {"who": "agent", "edits": [{"page": "001", "units": [{"id": 4, "tr": "A new line", "was": "The old"},
                                                                   {"id": 5, "tr": "Another"}]}], "what": "replace"},
      f"check_fields: the multi-page edit's shape, checked values only, the line ids as numbers ({good})")
nm = pipeline.check_fields("edit", {"edits": [], "what": "names", "names": {"set": {" A name ": " A reading ", "B": None,
                                                                                    "C": ""}, "done": ["D"]}})
check(nm == {"edits": [], "what": "names", "names": {"set": {"A name": "A reading", "B": None, "C": ""}, "done": ["D"]}},
      f"check_fields: a names-only change (edits an empty list); names trimmed, null and \"\" kept ({nm})")
one = lambda **u: {"edits": [{"page": "001", "units": [{"id": 1, "tr": "x", **u}]}]}   # noqa: E731
bad_many = [
    ({**one(), "page": "001"}, "bad_task"), ({**one(), "units": []}, "bad_task"), ({**one(), "history": "undo"}, "bad_task"),
    ({**one(), "panels": None}, "bad_task"), ({**one(), "step": "s0001"}, "bad_task"), ({**one(), "who": "model"}, "bad_task"),
    ({"edits": "001"}, "bad_edit"), ({"edits": {"page": "001"}}, "bad_edit"),
    ({"edits": [{"page": f"{i:03d}", "units": [{"id": 1, "tr": "x"}]} for i in range(501)]}, "bad_edit"),
    ({"edits": [{"page": "../001", "units": [{"id": 1, "tr": MK}]}]}, "bad_edit"),
    ({"edits": [{"page": "a/b", "units": [{"id": 1, "tr": "x"}]}]}, "bad_edit"),
    ({"edits": [{"page": "..", "units": [{"id": 1, "tr": "x"}]}]}, "bad_edit"),
    ({"edits": [{"page": 1, "units": [{"id": 1, "tr": "x"}]}]}, "bad_edit"),
    ({"edits": [{"page": "001", "units": [{"id": 1, "tr": "x"}]}] * 2}, "bad_edit"),
    ({"edits": [{"page": "001", "units": [{"id": 1, "tr": "x"}], "box": None}]}, "bad_edit"),
    ({"edits": [{"page": "001", "units": []}]}, "bad_edit"),
    ({"edits": [{"page": "001", "units": [{"id": i, "tr": "x"} for i in range(501)]}]}, "bad_edit"),
    (one(box=[0, 0, 1, 1]), "bad_edit"), (one(keep=True), "bad_edit"),
    ({"edits": [{"page": "001", "units": [{"id": True, "tr": "x"}]}]}, "bad_edit"),
    ({"edits": [{"page": "001", "units": [{"id": 1.5, "tr": "x"}]}]}, "bad_edit"),
    ({"edits": [{"page": "001", "units": [{"id": MK, "tr": "x"}]}]}, "bad_edit"),
    ({"edits": [{"page": "001", "units": [{"tr": "x"}]}]}, "bad_edit"),
    ({"edits": [{"page": "001", "units": [{"id": 1, "tr": "x"}, {"id": "1", "tr": "y"}]}]}, "bad_edit"),
    ({"edits": [{"page": "001", "units": [{"id": 1, "tr": 5}]}]}, "bad_edit"),
    ({"edits": [{"page": "001", "units": [{"id": 1, "tr": [MK]}]}]}, "bad_edit"),
    ({"edits": [{"page": "001", "units": [{"id": 1, "tr": {"t": MK}}]}]}, "bad_edit"),
    ({"edits": [{"page": "001", "units": [{"id": 1}]}]}, "bad_edit"),
    ({"edits": [{"page": "001", "units": [{"id": 1, "tr": "   "}]}]}, "bad_edit"),
    ({"edits": [{"page": "001", "units": [{"id": 1, "tr": MK * 400}]}]}, "bad_edit"),   # 2400 characters
    ({"edits": [{"page": "001", "units": [{"id": 1, "tr": MK + "\ud800"}]}]}, "bad_edit"),   # half a character
    (one(was=5), "bad_edit"), (one(was=[MK]), "bad_edit"),
    ({**one(), "what": "delete"}, "bad_edit"), ({**one(), "what": None}, "bad_edit"),
    ({"edits": []}, "bad_edit"), ({"edits": [], "names": {}}, "bad_edit"), ({"edits": [], "names": {"set": {}, "done": []}}, "bad_edit"),
    ({"edits": [], "names": {"set": {"A": "B"}, "off": ["C"]}}, "bad_edit"), ({"edits": [], "names": [MK]}, "bad_edit"),
    ({"edits": [], "names": {"set": [MK]}}, "bad_edit"), ({"edits": [], "names": {"done": MK}}, "bad_edit"),
    ({"edits": [], "names": {"set": {MK: 5}}}, "bad_edit"), ({"edits": [], "names": {"set": {MK * 7: "A"}}}, "bad_edit"),
    ({"edits": [], "names": {"set": {"A": MK * 7}}}, "bad_edit"), ({"edits": [], "names": {"set": {MK + "\nB": "A"}}}, "bad_edit"),
    ({"edits": [], "names": {"set": {"   ": "A"}}}, "bad_edit"), ({"edits": [], "names": {"set": {"A": "  "}}}, "bad_edit"),
    ({"edits": [], "names": {"set": {"A": "B", " A": "C"}}}, "bad_edit"), ({"edits": [], "names": {"done": [MK * 7]}}, "bad_edit"),
    ({"edits": [], "names": {"done": [5]}}, "bad_edit"),
    ({"edits": [], "names": {"set": {"Kai‮": "A"}}}, "bad_edit"), ({"edits": [], "names": {"set": {"A": "Ka​i"}}}, "bad_edit"),
    ({"edits": [], "names": {"done": ["⁦Kai"]}}, "bad_edit"),
    ({"edits": [], "names": {"set": {f"Name {i}": "A" for i in range(401)}}}, "bad_edit"),
    ({"edits": [], "names": {"done": [f"Name {i}" for i in range(401)]}}, "bad_edit"),
]
codes, leaks = [], []
for f, want in bad_many:
    try:
        pipeline.check_fields("edit", f)
        codes.append(None)
    except pipeline.TaskError as e:
        codes.append(e.code)
        if MK in str(e) or "../" in str(e):
            leaks.append(str(e))
wrong = [(i, c, w) for i, ((_, w), c) in enumerate(zip(bad_many, codes)) if c != w]
check(not wrong, f"check_fields: {len(bad_many)} malformed multi-page edits refused with their codes ({wrong})")
check(not leaks, f"… and no refusal's sentence repeats a value ({leaks[:2]})")


def tr_now(pg, k=1):
    """Line k of page pg as the sealed detail shows it."""
    pd = next(p for p in ojson(CH + "detail.enc")["pages"] if p["name"] == pg)
    return next(u["tr"] for u in pd["units"] if u["id"] == k)


def pics_of(pages):
    """The project's pictures that are not of `pages` (the lazy pull's stand-ins)."""
    objs = r2sync.ProjectStore(client, B, U, J).project_objects()
    return sorted(r for r in objs if pipeline._heavy(r) and pipeline._page_of(r) not in pages)


def many(edits, what="replace", names=None, who=None):
    f = {"edits": edits, "what": what}
    if names is not None:
        f["names"] = names
    if who:
        f["who"] = who
    return f


# a replace over pages 001 and 003 of the finished 3-page project: only their pictures opened, only what changed sent
was1, was3, raw2 = tr_now("001"), tr_now("003"), {r: client.raw(CH + r) for r in ("trans/002.json", "out/002.png")}
h1_0, h3_0, v0 = hist_of("001"), hist_of("003"), {p["name"]: p["v"] for p in ojson(CH + "detail.enc")["pages"]}
stand = pics_of(("001", "003"))
tk_many = task(U, J, "edit", many([{"page": "001", "units": [{"id": 1, "tr": "A replaced line one", "was": was1}]},
                                   {"page": "003", "units": [{"id": 1, "tr": "A replaced line three", "was": was3}]}], who="agent"))
res, marks, log = task_run(tk_many)
p = {k[len(CH):] for k in puts(log, CH)}
pl = res["pulled"]
check(res["ok"] and pl["lazy"] and pl["placeholders"] == len(stand) and stand and all(pipeline._page_of(r) == "002" for r in stand),
      f"multi-page edit of pages 001 and 003: done, page 002's pictures stood in ({pl})")
check({"trans/001.json", "trans/003.json", "out/001.png", "out/003.png", "hist/001.json", "hist/003.json", "job.json", "detail.enc",
       "status.json"} <= p and not any(x.startswith(("out/002", "trans/002", "hist/002", "src/", "clean/", "masks/")) for x in p)
      and all(client.raw(CH + r) == b for r, b in raw2.items()), f"… only what changed was sent, nothing of page 002 ({sorted(p)})")
det_m, job_m = ojson(CH + "detail.enc"), ojson(CH + "job.json")
v1 = {q["name"]: q["v"] for q in det_m["pages"]}
check(ojson(CH + "trans/001.json")["units"]["1"]["tr"] == "A replaced line one" and tr_now("003") == "A replaced line three"
      and v1["002"] == v0["002"] and v1["001"] != v0["001"] and v1["003"] != v0["003"]
      and not any(q.get("relettering") for q in det_m["pages"]) and not job_m.get("redo"),
      "… the new lines in the store and the detail; both pages lettered again inside the task (new picture versions), 002 kept its")
h1, h3 = hist_of("001"), hist_of("003")
check(all(h["cursor"] == len(h["steps"]) and not h["steps"][-1]["undone"] for h in (h1, h3))
      and h3["cursor"] == h3_0["cursor"] + 1 and h1["cursor"] == h1_0["cursor"] + 1
      and [(h["steps"][-1]["who"], h["steps"][-1]["what"]) for h in (h1, h3)] == [("agent", "replace")] * 2,
      f"… one history step per page, labelled agent / replace ({h1['steps'][-1:]})")
check(all("edits" not in o and "skipped" not in o for o in (det_m, job_m)) and "skipped" not in res and "edits" not in res
      and "replaced line" not in json.dumps(res) and set(status(CH)) == set(r2sync.STATUS_KEYS) and status(CH)["state"] == "done",
      "… the core's answer (skipped lines) is sent nowhere: not in job.json, the detail, the result or status.json")
# the same task again (a replay inside the acceptance window; the Worker passes an envelope on once, CRYPTO_FORMAT §9.3):
# each line already has its text, so nothing changes twice
snap = {r: client.raw(CH + r) for r in ("trans/001.json", "trans/003.json", "out/001.png", "out/003.png", "hist/001.json")}
res, _, log = task_run(tk_many)
check(res["ok"] and all(client.raw(CH + r) == b for r, b in snap.items()) and len(hist_of("001")["steps"]) == len(h1["steps"]),
      "the same multi-page edit again: no line, picture or history step changes")
# … and the replay guard's own refusals cover it: too late, too old, for another action or job, under another key
silent(dict(tk_many, arrived=int(time.time()) - pipeline.MAX_WAIT - 5), "queue_timeout")
kept(task(U, J, "edit", many([{"page": "001", "units": [{"id": 1, "tr": "Too old"}]}]), t=int(time.time()) - 1000), "envelope_refused")
kept(dict(tk_many, action="redo"), "envelope_refused")
kept(task(U, J, "edit", many([{"page": "001", "units": [{"id": 1, "tr": "Elsewhere"}]}]), env_job=J2), "envelope_refused")
kept(task(U, J, "edit", many([{"page": "001", "units": [{"id": 1, "tr": "Another key"}]}]), pub=PUB2), "envelope_refused")
# a line whose text changed since the page read it (`was`) is skipped, never overwritten; a page whose lines are all skipped
# is not lettered again
snap2 = {r: client.raw(CH + r) for r in ("trans/002.json", "out/002.png")}
res, _, log = task_run(task(U, J, "edit", many([{"page": "002", "units": [{"id": 1, "tr": "Over a changed line", "was": "Not it"}]}])))
check(res["ok"] and all(client.raw(CH + r) == b for r, b in snap2.items()) and not puts(log, CH + "out/"),
      "a line whose text is not `was` any more: skipped, page 002 neither written nor lettered")
# a names-only change: no picture opened, only job.json and the detail written; the new names in the sealed detail
n_pics = len(pics_of(()))
res, _, log = task_run(task(U, J, "edit", many([], what="names", names={"set": {"Made-up Name": "A made-up reading",
                                                                                "Not a name": None}})))
p = {k[len(CH):] for k in puts(log, CH)}
d_n = ojson(CH + "detail.enc")
check(res["ok"] and res["pulled"]["lazy"] and res["pulled"]["placeholders"] == n_pics and p <= {"job.json", "detail.enc", "status.json"}
      and d_n["names"]["set"]["Made-up Name"]["tr"] == "A made-up reading" and "Not a name" in d_n["names"]["off"]
      and ojson(CH + "job.json")["glossary"].get("Made-up Name") == "A made-up reading",
      f"a names-only change: no picture opened ({res['pulled']['placeholders']} of {n_pics} stood in), only job.json and the "
      f"detail sent, the names in both ({sorted(p)})")
# refusals: the finished project stays as it was, status.json only
_gets, _get1 = [], client.get_object


def _noting_get2(Bucket, Key, **kw):
    _gets.append(Key)
    return _get1(Bucket=Bucket, Key=Key, **kw)


before_o = {k: client.raw(k) for k in client.keys(CH) if k != CH + "status.json"}
client.get_object = _noting_get2
try:
    res, _, log = task_run(task(U, J, "edit", many([{"page": "001", "units": [{"id": 1, "tr": "x"}]},
                                                    {"page": "009", "units": [{"id": 1, "tr": "x"}]}])))
finally:
    del client.get_object
check(res["error_code"] == "no_such_page" and res["state"] == "done" and status(CH)["note_code"] == "edit_failed"
      and set(puts(log)) == {CH + "status.json"} and {k: client.raw(k) for k in client.keys(CH) if k != CH + "status.json"} == before_o
      and set(_gets) <= {CH + "status.json", CH + "detail.enc"} and res["pulled"] is None,
      f"a page outside the project: no_such_page from the listing, no project file fetched, the project as it was ({sorted(set(_gets))})")
kept(task(U, J, "edit", many([{"page": "../002", "units": [{"id": 1, "tr": "x"}]}])), "bad_edit")
kept(task(U, J, "edit", many([{"page": "001", "units": [{"id": 99, "tr": "No such line"}]}])), "bad_edit")
kept(task(U, J, "edit", many([{"page": "001", "units": [{"id": 1, "tr": 7}]}])), "bad_edit")
kept(task(U, J, "edit", many([{"page": f"{i:03d}", "units": [{"id": 1, "tr": "x"}]} for i in range(501)])), "bad_edit")
kept(task(U, J, "edit", many([], what="names", names={"set": {"A": "B"}, "off": ["C"]})), "bad_edit")
kept(task(U, J, "edit", {**many([{"page": "001", "units": [{"id": 1, "tr": "x"}]}]), "page": "001"}), "bad_task")
# more names than the project may keep (201 set: within one request's 400, over the list's 200): the core refuses, nothing written
kept(task(U, J, "edit", many([], what="names", names={"set": {f"Made-up {i:03d}": "R" for i in range(201)}})), "bad_edit")


def no_many_factory(cfg_t, user, on_event, log):
    s = factory([])(cfg_t, user, on_event, log)
    s.edit_many = None   # a core before the multi-page edit
    return s


st_k = status(CH)
res = pipeline.work(task(U, J, "edit", many([{"page": "001", "units": [{"id": 1, "tr": "x"}]}])), store, cfg, [PEM],
                    session_factory=no_many_factory, log=quiet, mem_dir=MEM1, require_memory=False)
check(res["error_code"] == "bad_edit" and res["state"] == "done" and status(CH)["note_code"] == "edit_failed"
      and status(CH)["n_done"] == st_k["n_done"], "a core without the multi-page edit: bad_edit, the project stays done")


def crash_many_factory(cfg_t, user, on_event, log):
    s = factory([])(cfg_t, user, on_event, log)

    def boom(*a, **k):
        raise RuntimeError("a made-up crash before anything was written")
    s.edit_many = boom
    return s


before_c = {k: client.raw(k) for k in client.keys(CH) if k != CH + "status.json"}
res = pipeline.work(task(U, J, "edit", many([{"page": "001", "units": [{"id": 1, "tr": "x"}]}])), store, cfg, [PEM],
                    session_factory=crash_many_factory, log=quiet, mem_dir=MEM1, require_memory=False)
check(res["error_code"] == "internal" and res["state"] == "done" and status(CH)["state"] == "done"
      and {k: client.raw(k) for k in client.keys(CH) if k != CH + "status.json"} == before_c,
      "a multi-page edit that crashes before it wrote anything: internal, the finished project stays done as it was")
# a project that is not finished keeps its state when a multi-page edit is refused before anything was written
st_b = status(CH2b)
res, _, log = task_run(task(U, J2b, "edit", many([{"page": "009", "units": [{"id": 1, "tr": "x"}]}])))
check(res["error_code"] == "no_such_page" and status(CH2b)["state"] == st_b["state"] == "failed" and set(puts(log)) == {CH2b + "status.json"},
      f"a refused multi-page edit of a failed project: its state as it was ({status(CH2b)['state']})")
# … and so when this job's own check of the sealed fields refuses it (nothing is pulled or written before that check): a
# blank line, a reading over 40 letters, a name with a tab or a line separator inside, a redo of a kind there is not
for f, act in ((many([{"page": "001", "units": [{"id": 1, "tr": "   "}]}]), "edit"),
               (many([], what="names", names={"set": {"Made-up name": "R" * 41}}), "edit"),
               (many([], what="names", names={"set": {"Made-up\tname": "A reading"}}), "edit"),
               (many([], what="names", names={"set": {"Made-up name": "A reading"}}), "edit"),
               ({"page": "001", "what": "paint"}, "redo")):
    st_b = status(CH2b)
    sealed_b = {k: client.raw(k) for k in client.keys(CH2b) if k != CH2b + "status.json"}
    res, _, log = task_run(task(U, J2b, act, f))
    st_a = status(CH2b)
    check(res["error_code"] in ("bad_edit", "bad_task") and res["state"] == "failed"
          and {k: v for k, v in st_a.items() if k not in ("updated", "task")} == {k: v for k, v in st_b.items() if k not in ("updated", "task")}
          and st_a["updated"] >= st_b["updated"] and set(puts(log)) == {CH2b + "status.json"}
          and {k: client.raw(k) for k in client.keys(CH2b) if k != CH2b + "status.json"} == sealed_b,
          f"{act} refused by the check of its sealed fields ({res['error_code']}) on a failed project: status.json as it was "
          f"(state, codes, rev), nothing else written")
# the lettering fails after the lines were written: what was written is kept with its pages marked to be lettered again
# (the store never holds a page's new picture beside its old lines); ▶ Continue letters them
rev_p0 = status(CH)["rev"]
os.environ["FAKE_WORKER_FAIL"] = "typeset"
res, _, log = task_run(task(U, J, "edit", many([{"page": "001", "units": [{"id": 1, "tr": "Written, not lettered one"}]},
                                                {"page": "003", "units": [{"id": 1, "tr": "Written, not lettered three"}]}])))
os.environ.pop("FAKE_WORKER_FAIL", None)
jf, df, sf = ojson(CH + "job.json"), ojson(CH + "detail.enc"), status(CH)
rel_f = {q["name"]: bool(q.get("relettering")) for q in df["pages"]}
check(not res["ok"] and res["state"] == "failed" and sf["state"] == "failed" and sf["error_code"] and jf["state"] == "failed"
      and {"page": "001", "what": "letter"} in (jf.get("redo") or []) and rel_f == {"001": True, "002": False, "003": True}
      and tr_now("001") == "Written, not lettered one" and ojson(CH + "trans/003.json")["units"]["1"]["tr"] == "Written, not lettered three"
      and jf["error"].startswith(pipeline.MANY_PARTIAL) and df["error"].startswith(pipeline.MANY_PARTIAL)
      and "Continue" not in json.dumps(sf),
      f"a multi-page edit whose lettering failed: the lines kept, the pages marked to be lettered again ({sf['error_code']}, {rel_f})")
check(sf["note_code"] == pipeline.PARTIAL_NOTE and sf["rev"] > rev_p0 and df["rev"] == sf["rev"],
      f"… status.json tells it from a refusal: note_code {sf['note_code']!r}, rev up ({rev_p0} -> {sf['rev']})")
# a names-only change of this failed project: no picture pulled (every page has its history index), nothing lettered, the
# project still failed with its pages waiting for ▶ Continue
n_pics_f, d_f0 = len(pics_of(())), ojson(CH + "detail.enc")
res, _, log = task_run(task(U, J, "edit", many([], what="names", names={"set": {"Made-up Name": "A reading while failed"}})))
p = {k[len(CH):] for k in puts(log, CH)}
d_f1, j_f1, s_f1 = ojson(CH + "detail.enc"), ojson(CH + "job.json"), status(CH)
check(res["state"] == "failed" and res["pulled"]["lazy"] and res["pulled"]["placeholders"] == n_pics_f
      and p <= {"job.json", "detail.enc", "status.json"} and j_f1["glossary"].get("Made-up Name") == "A reading while failed"
      and {"page": "001", "what": "letter"} in (j_f1.get("redo") or []) and d_f1["pages"] == d_f0["pages"]
      and s_f1["state"] == "failed" and s_f1["note_code"] != pipeline.PARTIAL_NOTE and s_f1["rev"] > sf["rev"],
      f"a names-only change of a failed project: no picture opened ({res['pulled']['placeholders']} of {n_pics_f} stood in), "
      f"only job.json and the detail sent, the pages as they were ({sorted(p)})")
out1 = client.raw(CH + "out/001.png")
res, _, _ = task_run(task(U, J, "continue"))
check(res["ok"] and not ojson(CH + "job.json").get("redo") and client.raw(CH + "out/001.png") != out1
      and not any(q.get("relettering") for q in ojson(CH + "detail.enc")["pages"]) and status(CH)["state"] == "done",
      "then ▶ Continue letters them: done, nothing waits")

# ---- keys stay in the task's own prefixes; a task with bad ids writes nothing
before = sorted(client.keys())
n0 = len(client.log)
for t in ({"user": U, "job": "../u-2/x", "action": "continue"}, {"user": "../u-2", "job": J, "action": "continue"},
          {"user": "u-2/../u-1", "job": J, "action": "continue"}, {"user": U, "job": "a/b", "action": "continue"},
          {"user": U, "job": "..", "action": "continue"}, {"user": U, "job": ".hidden", "action": "continue"},
          {"user": "", "job": J, "action": "continue"}, {"job": J, "action": "continue"}, "not an object", None):
    res = pipeline.work(t, store, cfg, [PEM], session_factory=factory([]), log=quiet, mem_dir=MEM1, require_memory=False)
    check(res.get("refused") and not res.get("ok"), f"refused: {json.dumps(t)[:60]}")
check(sorted(client.keys()) == before and len(client.log) == n0, "a refused task wrote nothing")
res, _, log = task_run(task("u-2", J, "continue", ck=CKS[J]))
check(res.get("refused") == res["error_code"] == "no_project" and not puts(log)
      and ojson(CH + "job.json")["state"] == "done", "another user's project id: not found under that user; u-1's project untouched")
check(all(k.startswith(("in/", "ch/")) and ".." not in k.split("/") for _, _, k in client.log), "every key written is under in/ or ch/")
for bad in ("../x", "a/../b", "/abs", "a//b", "", "./a", "a\\b"):
    try:
        r2sync.ch_key(U, J, bad)
        check(False, f"bad path {bad!r} refused")
    except ValueError as e:
        check(bad not in str(e) or not bad, f"bad path {bad!r} refused (the message does not repeat it)")
client.put_object(Bucket=B, Key=f"ch/{U}/{J}0/stranger.json", Body=b"{}")   # a project whose id starts like J's
cs = r2sync.ProjectStore(client, B, U, J, ck=CKS[J])
objs = cs.project_objects()
check("stranger.json" not in objs and len(objs) == len([k for k in client.keys(CH) if not k.startswith(CH + "draw/")]) - 2
      and "status.json" not in objs and "detail.enc" not in objs,
      "a pull lists only its own project (J, not J + '0'); status.json, detail.enc (and the page's draw/) stay in the store")
for bad in ({"v": 1, "state": "failed", "error_code": "a sentence with spaces"}, {"v": 1, "title": "x"},
            {"v": 1, "state": "done", "build": "a b"}, {"v": 1, "progress": {"step": "1"}}):
    try:
        cs.write_status(bad)
        check(False, f"status.json refuses {bad}")
    except ValueError:
        check(True, f"status.json refuses {json.dumps(bad)[:50]}")
for bad in ("status.json", "key.json", "meta.json"):
    try:
        cs.put_sealed(bad, b"x")
        check(False, f"{bad} is never sealed")
    except ValueError:
        check(True, f"{bad} is never sealed (it is a clear object)")

# ---- the page limit; a warm container that keeps the model runner
J7 = "20261124-121800_limit"
upload(U, J7, pages(3))
refused(task(U, J7, "start", {}, options={"src": "ja", "dst": "ko"}, max_pages=2), "too_many_pages", "2", sealed=True)
for bad in (0, -1, 5001, "3", 2.5, True):
    res, _, _ = task_run(task(U, J7, "continue", max_pages=bad))
    check(res["state"] == "failed" and res["error_code"] == "bad_task", f"max_pages {bad!r} refused")
J8 = "20261124-122000_yzabcd"
upload(U, J8, [("pages.zip", zip_of({"b.png": page_png(label="b"), "a.png": page_png(label="a")}))])
keep = {}
res = pipeline.work(task(U, J8, "start", {"title": "zip"}, options={"src": "ja", "dst": "ko"}, max_pages=5), store, cfg, [PEM],
                    log=quiet, keep=keep, mem_dir=MEM1, require_memory=False)
runner = keep.get("llm")
check(res["ok"] and runner is not None and not runner.closed and ojson(f"ch/{U}/{J8}/detail.enc")["state"] == "done",
      "keep: a zip upload ran with the kept model runner, which stays open")
check(keep["llm"].log_path.startswith(os.path.join(MEM1, "llm")) and no_task_dirs(MEM1),
      "keep: the runner's own folder is in the memory folder, outside every task's (which is wiped)")
res = pipeline.work(task(U, J8, "redo", {"page": "001", "what": "translate"}), store, cfg, [PEM], log=quiet, keep=keep,
                    mem_dir=MEM1, require_memory=False)
check(res["ok"] and keep["llm"] is runner and not runner.closed, "keep: the next task uses the same runner")
runner.close()
# edit / redo keep the page limit too (the Worker sends max_pages = the pages lettered): a project with more pages is
# refused before the core is called, so nothing is lettered; the finished project stays as it was
for bad in (0, 5001, "2", True):
    try:
        pipeline.check_task(task(U, J8, "edit", {"page": "001", "units": []}, max_pages=bad))
        check(False, f"edit: max_pages {bad!r} refused")
    except pipeline.TaskError as e:
        check(e.code == "bad_task", f"edit: max_pages {bad!r} refused (bad_task)")
check(pipeline.check_task(task(U, J8, "redo", max_pages=2)).get("max_pages") == 2
      and pipeline.check_task(task(U, J8, "edit", max_pages=7)).get("max_pages") == 7, "check_task keeps max_pages for edit / redo")
CH8 = f"ch/{U}/{J8}/"
for act, fields in (("redo", {"page": "001", "what": "translate"}), ("edit", {"page": "001", "units": [{"id": 1, "tr": "A line"}]})):
    det0 = ojson(CH8 + "detail.enc")
    res, marks, log = task_run(task(U, J8, act, fields, max_pages=1))
    st = status(CH8)
    check(res["state"] == "done" and res["error_code"] == "too_many_pages" and marks == []
          and set(puts(log)) == {CH8 + "status.json"} and st["state"] == "done" and st["error_code"] == "too_many_pages"
          and st["note_code"] == act + "_failed" and ojson(CH8 + "detail.enc")["pages"] == det0["pages"],
          f"{act} of a 2-page project with max_pages 1: too_many_pages, the core not called, nothing written but status.json")
res, marks, _ = task_run(task(U, J8, "redo", {"page": "001", "what": "translate"}, max_pages=2))
check(res["ok"] and len(marks) == 1, "redo with max_pages = the project's pages: runs")

# ---- the translator's server is stopped at the end of every task (a kept runner in managed mode, as in the cloud):
# a stand-in llama-server (a small HTTP relay to the stand-in model that notes its pid) is started by transapp.llm itself
STANDIN = """import json, os, sys, urllib.request
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
a = sys.argv[1:]
host, port = a[a.index("--host") + 1], int(a[a.index("--port") + 1])
with open(os.environ["FAKE_LLAMA_PIDS"], "a") as f:
    f.write(str(os.getpid()) + "\\n")
class H(BaseHTTPRequestHandler):
    def log_message(self, *x):
        pass
    def _send(self, code, data):
        self.send_response(code)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)
    def do_GET(self):
        self._send(200, b'{"status": "ok"}') if self.path == "/health" else self._send(404, b"{}")
    def do_POST(self):
        body = self.rfile.read(int(self.headers.get("Content-Length") or 0))
        req = urllib.request.Request(os.environ["FAKE_LLAMA_UPSTREAM"] + self.path, body, {"Content-Type": "application/json"})
        with urllib.request.urlopen(req, timeout=60) as r:
            self._send(r.status, r.read())
ThreadingHTTPServer((host, port), H).serve_forever()
"""
standin = os.path.join(root, "standin-llama-server")
with open(standin, "w", encoding="utf-8") as f:
    f.write("#!" + sys.executable + "\n" + STANDIN)
os.chmod(standin, 0o755)
dummy = os.path.join(root, "standin-model.gguf")
open(dummy, "wb").close()
with socket.socket() as so:
    so.bind(("127.0.0.1", 0))
    llama_port = so.getsockname()[1]
pids_file = os.path.join(root, "standin-pids.txt")
os.environ.update(FAKE_LLAMA_PIDS=pids_file, FAKE_LLAMA_UPSTREAM=fake.url)
mcfg = make_cfg(os.path.join(root, "container-m"), fake.url, gpu={"exclusive": False},   # the cloud's: the model stays up
                llm={"mode": "managed", "url": f"http://127.0.0.1:{llama_port}", "server_bin": standin, "model_file": dummy,
                     "mmproj_file": dummy, "args": [], "idle_seconds": 0})


def pids():
    with open(pids_file, encoding="ascii") as f:
        return [int(x) for x in f.read().split()]


def alive(pid):
    try:
        os.kill(pid, 0)
    except ProcessLookupError:
        return False
    except PermissionError:
        return True
    return True


J9 = "20261124-122100_llmstop"
upload(U, J9, pages(2))
keep = {}
n_req = len(fake.requests)
res = pipeline.work(task(U, J9, "start", {}, options={"src": "ja", "dst": "ko"}), store, mcfg, [PEM], log=quiet, keep=keep,
                    mem_dir=MEM1, require_memory=False)
p1 = pids() if os.path.isfile(pids_file) else []
check(res["ok"] and len(p1) == 1 and len(fake.requests) > n_req, f"managed: the start loaded the stand-in server once and "
      f"translated through it ({len(fake.requests) - n_req} requests, {res.get('error_code')})")
check(p1 and not alive(p1[0]) and keep["llm"].proc is None and not os.path.exists(keep["llm"].log_path),
      "after work() returned: the server process is gone, the kept runner holds no process, its log is removed")
os.environ["FAKE_WORKER_FAIL"] = "typeset"
res = pipeline.work(task(U, J9, "redo", {"page": "001", "what": "translate"}), store, mcfg, [PEM], log=quiet, keep=keep,
                    mem_dir=MEM1, require_memory=False)
os.environ.pop("FAKE_WORKER_FAIL", None)
p2 = pids()
check(not res["ok"] and res["error_code"] == "failed" and len(p2) == 2 and not any(alive(p) for p in p2) and keep["llm"].proc is None,
      "a task that failed after translating: its server process is gone too (a new one was loaded for it)")


def interrupting_factory(cfg_t, user, on_event, log):
    """The cloud's Session (the kept runner) whose run loads the model, then is cut off (Modal's InputCancellation, a
    timeout: BaseExceptions)."""
    s = pipeline._default_session(keep, MEM1)(cfg_t, user, on_event, log)

    def cut(*a, **k):
        s.llm.ensure()
        raise KeyboardInterrupt()
    s.run = cut
    return s


try:
    pipeline.work(task(U, J9, "continue"), store, mcfg, [PEM], session_factory=interrupting_factory, log=quiet, keep=keep,
                  mem_dir=MEM1, require_memory=False)
    check(False, "an interrupt is raised again")
except KeyboardInterrupt:
    p3 = pids()
    check(len(p3) == 3 and not any(alive(p) for p in p3) and keep["llm"].proc is None and no_task_dirs(MEM1),
          "a task cut off while the model was up: the server process is gone, the memory folder wiped, then raised again")
keep["llm"].close()
# a project a killed container left active is settled by the core's rule before the next task (whole pull: not "done")
jj = ojson(f"ch/{U}/{J8}/job.json")
jj.update(state="lettering", progress={"step": 1, "of": 2})
client.put_object(Bucket=B, Key=f"ch/{U}/{J8}/job.json", Body=crypt.encrypt_json(CKS[J8], jj, J8, "job.json"))
res, _, _ = task_run(task(U, J8, "redo", {"page": "002", "what": "translate"}), mem=MEM2)
check(res["ok"] and not res["pulled"]["lazy"] and ojson(f"ch/{U}/{J8}/job.json")["state"] == "done",
      f"a project left active by a killed container is taken again ({res.get('error_code')})")

# ---- the memory folder
check(pipeline.memory_backed(root) is False, "this test's scratch folder (on disk) is not memory-backed")
if os.path.isdir("/dev/shm"):
    check(pipeline.memory_backed("/dev/shm"), "/dev/shm is memory-backed on this machine (read from /proc/self/mounts, nothing written)")
n0 = len(client.log)
res = pipeline.work(task(U, J2, "continue"), store, cfg, [PEM], session_factory=factory([]), log=quiet, mem_dir=MEM1)
check(res["error_code"] == "no_memory_folder" and [k for _, _, k in client.log[n0:]] == [CH2 + "status.json"],
      "a memory folder on disk is refused (require_memory): status.json only, nothing opened")
seen = {}


def peek_factory(cfg_t, user, on_event, log):
    seen.update(tmpdir=os.environ.get("TMPDIR"), gettemp=tempfile.gettempdir(), data=cfg_t["paths"]["data"])
    return factory([])(cfg_t, user, on_event, log)


os.makedirs(os.path.join(MEM1, "task-left-by-a-killed-task", "data"), exist_ok=True)
saved_tmp = os.environ.get("TMPDIR")
res = pipeline.work(task(U, J2, "continue"), store, cfg, [PEM], session_factory=peek_factory, log=quiet, mem_dir=MEM1,
                    require_memory=False)
check(res["ok"] and all(str(seen.get(k, "")).startswith(MEM1 + os.sep + "task-") for k in ("tmpdir", "gettemp", "data")),
      f"inside a task: TMPDIR, tempfile and paths.data are in the task's memory folder")
check(os.environ.get("TMPDIR") == saved_tmp and tempfile.gettempdir() != seen.get("gettemp") and no_task_dirs(MEM1),
      "after it: TMPDIR put back, the task's folder and a killed task's leftover wiped")


def crash_factory(cfg_t, user, on_event, log):
    s = factory([])(cfg_t, user, on_event, log)

    def boom(*a, **k):
        raise KeyboardInterrupt()   # stands for Modal's InputCancellation / a timeout signal (BaseExceptions)
    s.run = boom
    return s


try:
    pipeline.work(task(U, J2, "continue"), store, cfg, [PEM], session_factory=crash_factory, log=quiet, mem_dir=MEM1,
                  require_memory=False)
    check(False, "a BaseException is raised again")
except KeyboardInterrupt:
    check(no_task_dirs(MEM1) and status(CH2)["error_code"] == "internal",
          "an interrupt (BaseException): memory folder wiped, failed state written, then raised again")
check(pipeline.keys_from_text("x\n" + PEM + "\n" + PEM2) == [PEM.strip(), PEM2.strip()], "two PEMs in one secret value: both keys")
check(pipeline.check_fields("start", {"title": "  a   b  "})["title"] == "a b", "the title from the envelope, spaces folded")

# ---- modal_app's pure parts without the modal package
from deploy import modal_app  # noqa: E402
from transapp import download  # noqa: E402
check(modal_app.modal is None or hasattr(modal_app, "app"), "modal_app imports without the modal package")
check(pipeline.PAGE_EXT == download.PAGE_EXT, "pipeline.PAGE_EXT = transapp.download.PAGE_EXT")
# the one list of the other kinds (archives, PDF, master files), and its copies: the hosted path's, the page's filter and
# its file picker's accept (no HEIC / HEIF / JPEG XL anywhere: there is no reader for them)
import inspect  # noqa: E402
import re  # noqa: E402
_core_kinds = getattr(download, "UPLOAD_EXT", ())   # (getattr: on a tree without the list each check fails, none stops)
check(len(_core_kinds) == 12 and getattr(pipeline, "UPLOAD_EXT", None) == _core_kinds,
      "pipeline.UPLOAD_EXT = transapp.download.UPLOAD_EXT (archives, PDF, master files)")
check(inspect.signature(r2sync.ProjectStore.pull_inputs).parameters["archive_ext"].default is inspect.Parameter.empty,
      "r2sync pull_inputs has no list of kinds of its own: the caller passes the core's")
_web = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "web")
with open(os.path.join(_web, "newproject.js"), encoding="utf-8") as _f:
    _mk = re.search(r"const MG_FILE_KINDS = /\\\.\(([a-z0-9|?]+)\)\$/i;", _f.read())
_page_kinds = set()
for _alt in (_mk.group(1).split("|") if _mk else []):
    _q = _alt.find("?")   # one optional letter: jpe?g, tiff?
    _page_kinds |= {"." + _alt} if _q < 0 else {"." + _alt[:_q - 1] + _alt[_q + 1:], "." + _alt[:_q] + _alt[_q + 1:]}
check(_page_kinds == set(download.PAGE_EXT + _core_kinds) and not _page_kinds & set(download.NOT_READ_EXT),
      f"the page's file filter (newproject.js MG_FILE_KINDS) = the pictures + UPLOAD_EXT ({sorted(_page_kinds)})")
with open(os.path.join(_web, "index.html"), encoding="utf-8") as _f:
    _acc = re.search(r'id="mg-file"[^>]*\saccept="([^"]*)"', _f.read())
_acc = _acc.group(1).split(",") if _acc else []
check("image/*" in _acc and {a for a in _acc if a.startswith(".")} == set(_core_kinds) and _core_kinds
      and not {a for a in _acc if a.startswith(".")} & set(download.NOT_READ_EXT),
      f"the file picker's accept = the pictures (image/*) + UPLOAD_EXT ({_acc})")
now = int(time.time())
t = modal_app.check_start(task(U, J, "continue", arrived=None), now=now)
check(t["arrived"] == now and t["envelope"]["job"] == J, "start: the task checked, its arrival time stamped")
for bad, code in ((task(U, "../x", "continue"), "bad_task"), (dict(task(U, J, "continue"), action="run"), "bad_task"),
                  (task(U, J, "continue", t=now - 700), "envelope_refused"), (task(U, J, "continue", t=now + 120), "envelope_refused"),
                  (task(U, J, "edit", {"page": "001", "units": [{"id": 1}]}, page="001"), "plain_fields"),
                  (dict(task(U, J, "continue"), envelope=None), "envelope_refused"),
                  (task(U, J, "redo", env_job=J2), "envelope_refused")):
    try:
        modal_app.check_start(bad, now=now)
        check(False, f"start refuses ({code})")
    except ValueError as e:
        check(getattr(e, "code", "") == code, f"start refuses: {code} ({e})")
saved = dict(os.environ)
try:
    for k in [k for k in os.environ if k.startswith("TRANSAPP_")]:
        del os.environ[k]
    os.environ.update(modal_app.engine_env())
    c = config.load(os.path.join(root, "no-such-config.toml"))
    check(c["llm"]["mode"] == "managed" and c["gpu"]["exclusive"] is False and c["paths"]["data"].startswith(modal_app.MEM_DIR)
          and c["features"]["links"] is False and c["gpu"]["min_free_ram_gb"] == 0 and c["limits"]["max_pages"] == 200
          and c["llm"]["args"] == ["-ngl", "99", "--no-slots", "--log-verbosity", "2"] and c["llm"]["model_file"] == modal_app.LLM_MODEL_FILE
          and modal_app.engine_env()["TMPDIR"].startswith(modal_app.MEM_DIR + "/"),
          f"the env names are transapp config keys; data and TMPDIR in memory; llama-server args {c['llm']['args']}")
finally:
    os.environ.clear()
    os.environ.update(saved)
env = {"WILLTOON_PIPELINE_KEY": PEM + "\n" + PEM2, "WILLTOON_PIPELINE_OLD_KID": PUB2["kid"], "OTHER": "x"}
ks = modal_app.take_keys(env)
check(len(ks) == 2 and "WILLTOON_PIPELINE_KEY" not in env and "WILLTOON_PIPELINE_OLD_KID" not in env
      and modal_app.key_ids(ks) == [PUB["kid"], PUB2["kid"]],
      "a key change: the old key is held while WILLTOON_PIPELINE_OLD_KID names it; both settings leave the environment")
for extra, what in (({}, "no setting"), ({"WILLTOON_PIPELINE_OLD_KID": "0123456789abcdef"}, "a setting naming another key")):
    ks = modal_app.take_keys({"WILLTOON_PIPELINE_KEY": PEM + "\n" + PEM2, **extra})
    res = pipeline.work(task(U, J2, "continue", pub=PUB2), store, cfg, ks, session_factory=factory([]), log=quiet,
                        mem_dir=MEM1, require_memory=False)
    check(modal_app.key_ids(ks) == [PUB["kid"]] and res["error_code"] == "envelope_refused",
          f"{what}: only the first (current) key is held; an envelope sealed to the old one is refused")
res = pipeline.work(task(U, J2, "continue"), store, cfg, modal_app.take_keys({"WILLTOON_PIPELINE_KEY": PEM}),
                    session_factory=factory([]), log=quiet, mem_dir=MEM1, require_memory=False)
check(res["ok"], "after the key change: the current key alone opens the envelopes sealed to it")
lib = os.environ.get("TRANSAPP_LLAMA_COMMON_LIB", "")   # a local llama.cpp build's libllama-common, when there is one
if os.path.isfile(lib):
    with open(lib, "rb") as f:
        blob = f.read()
    check(all(f.encode() in blob for f in ("--no-slots", "--log-verbosity", "--verbose-prompt")),
          "llama.cpp b9553 (this machine's build) knows --no-slots and --log-verbosity")
clone = modal_app.LLAMA_CPP_CLONE
with open(modal_app.__file__, encoding="utf-8") as f:
    modal_src = f.read()
# The image clones llama.cpp three times: the translator's once, and each finder build through finder_clone() (one
# `git clone` in that function's own source line, so the count below is the two places that name it, not one per role).
check(len(modal_app.LLAMA_CPP_COMMIT) == 40 and set(modal_app.LLAMA_CPP_COMMIT) <= set("0123456789abcdef")
      and f"--branch {modal_app.LLAMA_CPP_REF} " in clone and f'rev-parse HEAD)" = "{modal_app.LLAMA_CPP_COMMIT}"' in clone
      and " && test " in clone and "            LLAMA_CPP_CLONE,\n" in modal_src
      and modal_src.count('f"git clone --depth 1 --branch') == 2,   # the translator's and finder_clone()'s (one function)
      "the GPU image's llama.cpp: cloned by tag, and the build stops unless the tag names the pinned commit")

# ---- the Modal resource names the other halves use (RUNBOOK, deploy/worker)
check((modal_app.APP_NAME, modal_app.VOLUME_NAME, modal_app.SECRET_R2, modal_app.SECRET_KEY)
      == ("willtoon", "willtoon-models", "willtoon-r2", "willtoon-pipeline-key"), "Modal names: willtoon, willtoon-models, willtoon-*")
check(not hasattr(modal_app, "SECRET_LLM") and not hasattr(modal_app, "pick_engine"), "no hosted engine choice (engine a only)")

# ---- the Volume's file list against what the worker opens, and against this machine's models folder
src = ""
for n in ("detect.py", "ocr.py", "paddle_ocr.py", "inpaint.py"):
    with open(os.path.join(os.path.dirname(headless.__file__), "worker", n), encoding="utf-8") as f:
        src += f.read()
# The finder's names are not literals in a worker: they come from [finder]'s defaults in transapp/config.py (the worker
# takes them from its config), so those rows are checked against DEFAULTS instead of the worker source.
_finder_defaults = json.dumps(config.DEFAULTS.get("finder") or {})
for d, names in modal_app.MODEL_FILES.items():
    if d.split("/")[0] == "qwen4" or "/finder-" in d:
        for n in names:
            # a second shard is DERIVED from the first shard's name (config.finder_missing), never a literal of its own
            base = n.replace("-00002-of-00002.gguf", "-00001-of-00002.gguf")
            check(base in _finder_defaults, f"[finder]'s defaults name {d}/{n} (or the shard 1 it is derived from)")
        continue
    check(d.split("/")[-1] in src, f"the worker names the folder {d}")
    for n in names:
        if d != "manga-ocr-base" or n == "config.json":   # the other manga-ocr files are read by transformers itself
            check(n in src, f"the worker opens {d}/{n}")
check(len(modal_app.model_files(False)) == 26 and modal_app.model_files()[-2:] == modal_app.LLM_FILES,
      "26 model files + the GGUF pair (the seven OCR engines' two files each: manga-ocr's six, layout's two, lama's one; "
      "the finder's five Qwen4 files: two shard 1s, the shared shard 2 under both names, the projector; the finder's two "
      "llama.cpp builds are compiled into the image, not copied to the Volume)")
empty = os.path.join(root, "no-models")
os.makedirs(empty, exist_ok=True)
rep = modal_app.volume_report(empty)
check(rep["present"] == {} and len(rep["missing"]) == 28, "an empty folder: all 28 files missing")
try:
    modal_app.upload_plan(empty)
    check(False, "upload_plan refuses a folder without the models")
except ValueError as e:
    check("koharu-layout-highres/model.safetensors" in str(e), "upload_plan refuses a folder without the models")
pc_models = os.path.join(config.REPO, "models")
if os.path.isdir(pc_models):
    rep = modal_app.volume_report(pc_models, with_llm=False)
    check(rep["missing"] == [] and sum(rep["present"].values()) > 800e6, f"this machine's models/ has every file ({sum(rep['present'].values()) / 1e6:.0f} MB)")
    plan = modal_app.upload_plan(pc_models)
    check(len(plan) == len(modal_app.model_files(False)) == 26
          and all(os.path.isabs(s) and os.path.isfile(s) and d.startswith("/") for s, d in plan), "upload plan: 26 real files")
    for bad in (("x.gguf", ""), ("", "x.gguf"), (os.path.join(empty, "none.gguf"), os.path.join(empty, "none2.gguf"))):
        try:
            modal_app.upload_plan(pc_models, *bad)
            check(False, f"upload_plan refuses gguf / mmproj {bad}")
        except ValueError:
            check(True, f"upload_plan refuses gguf / mmproj {[os.path.basename(b) for b in bad]}")

# ---- 🔍 the text finder: its files, its config, the option, and what a missing file does
# The Volume carries the finder's five MODEL files (two Qwen4 shard 1s, the shared shard 2 under BOTH names, one
# projector); its two llama.cpp builds are compiled into the image and must NOT be on the Volume.
_finder_rel = [r for r in modal_app.model_files(False) if r.startswith("qwen4/") or "/finder-" in r]
check(sorted(_finder_rel) == sorted([
        "qwen4/Qwen4-35B-A3B-p152s-00001-of-00002.gguf", "qwen4/Qwen4-35B-A3B-p152s-00002-of-00002.gguf",
        "qwen4/Qwen4-35B-A3B-UD-Q4_K_XL-00001-of-00002.gguf", "qwen4/Qwen4-35B-A3B-UD-Q4_K_XL-00002-of-00002.gguf",
        "qwen4/mmproj-F16.gguf"]),
      f"the Volume names only the finder's 5 model files, no build ({len(_finder_rel)})")
check(not [r for r in modal_app.model_files(False) if r.endswith("/llama-server")],
      "no llama-server is copied to the Volume: both are compiled into the image (a dynamic build needs its libraries)")
# the two shard-2 names are the same bytes (the P152s build loads the stock shard 2): a Volume fact, said plainly
check("qwen4/Qwen4-35B-A3B-p152s-00002-of-00002.gguf" in modal_app.model_files(False)
      and "qwen4/Qwen4-35B-A3B-UD-Q4_K_XL-00002-of-00002.gguf" in modal_app.model_files(False),
      "shard 2 is uploaded under both names (config.finder_missing derives the name from the model's own, "
      "so a link or a second name is not enough: the file must be there under each name)")

# The two finder builds are compiled into the image, the translator's way: pinned tag + commit check + one target, and the
# image's run_commands must actually build both (a Volume copy cannot start: a dynamic build needs its libraries beside it).
for _role in ("fast", "stock"):
    _ref, _commit, _where = modal_app.FINDER_BUILDS[_role]
    check(re.fullmatch(r"b\d{5}", _ref) and re.fullmatch(r"[0-9a-f]{40}", _commit),
          f"the {_role} finder build is pinned to a tag and the 40-hex commit it named ({_ref})")
    check(modal_app.FINDER_DIRS[_role] == _where + "/build/bin", f"the {_role} build's binaries are {_where}/build/bin")
    _clone, _build = modal_app.finder_clone(_role), modal_app.finder_build(_role)
    check(_ref in _clone and _commit in _clone and "rev-parse HEAD" in _clone and _where in _clone,
          f"the {_role} clone checks that its tag still names {_commit[:8]}")
    check("--target llama-server" in _build and "GGML_CUDA=ON" in _build and "-DGGML_NATIVE=OFF" in _build
          and "CMAKE_CUDA_ARCHITECTURES=89" in _build and "LLAMA_BUILD_TESTS=OFF" in _build,
          f"the {_role} build uses the translator's flags and one target")
    check("ggml-org/llama.cpp" in _clone, f"the {_role} build comes from upstream llama.cpp")
check(len({modal_app.FINDER_BUILDS[r][2] for r in ("fast", "stock")}) == 2,
      "the two builds land in different folders (each has its own libllama/libggml)")
_src_modal = open(os.path.join(os.path.dirname(headless.__file__), "..", "deploy", "modal_app.py"), encoding="utf-8").read()
check("finder_clone(\"fast\"), finder_build(\"fast\")" in _src_modal
      and "finder_clone(\"stock\"), finder_build(\"stock\")" in _src_modal,
      "the GPU image's run_commands build both finder builds")

# engine_env -> config: the finder is on, on its own port, and every path resolves under the Volume's models folder
_env = modal_app.engine_env()
check(_env.get("TRANSAPP_FINDER_ON") == "true" and _env.get("TRANSAPP_FINDER_PORT") == "8198",
      "the hosted finder is on by default (as in the local app), on port 8198")
saved2 = dict(os.environ)
try:
    for k in [k for k in os.environ if k.startswith("TRANSAPP_")]:
        del os.environ[k]
    os.environ.update(_env)
    c2 = config.load(os.path.join(root, "no-such-config.toml"))
    f2 = config.finder_section(c2)
    check(c2["finder"]["on"] is True and f2["port"] == 8198, "env: [finder] on / port")
    # both finder models wholly on the card: --n-cpu-moe 0 REPLACES each model's own (llama-server adds the flag up: a
    # later 0 removes none of an earlier 4 / 30 - the L40S ran 2026-12-10's smoke2 / run2 with today's finder that way)
    from transapp.worker import finder as _finder_mod
    check(f2.get("more_args") == ["--n-cpu-moe", "0"], f"env: [finder] more_args ({f2.get('more_args')})")
    for role in ("fast", "stock"):
        check(any(a in ("--n-cpu-moe", "-ncmoe", "--cpu-moe", "-cmoe") or a.startswith("--n-cpu-moe=")
                  for a in f2.get(role + "_args") or []),
              f"(the {role} model's own arguments do keep experts on the processor: the case this guards)")
        _argv = _finder_mod.Server(f2, role).command()
        _moe = [_argv[i + 1] for i, a in enumerate(_argv[:-1]) if a in ("--n-cpu-moe", "-ncmoe")]
        check(_moe == ["0"] and not any(a in ("--cpu-moe", "-cmoe") or a.startswith("--n-cpu-moe=") for a in _argv)
              and _argv[-4:-2] == ["--host", "127.0.0.1"],
              f"the hosted {role} finder model runs wholly on the card (one --n-cpu-moe, 0: {_moe})")
    # ⚡ page slots: 4 pages at a time + 4 translator request slots + the translator loaded early; the finder's
    # requests one at a time (side by side they are decoded in one batch and the boxes change: run2 2026-12-10); the
    # second look stays off (on only if it costs nothing)
    check(c2["gpu"].get("page_slots") == modal_app.PAGE_SLOTS == 4, f"env: [gpu] page_slots ({c2['gpu'].get('page_slots')})")
    check(c2["llm"].get("parallel") == modal_app.PAGE_SLOTS, f"env: [llm] parallel ({c2['llm'].get('parallel')})")
    check(c2["llm"].get("early_load") is True, f"env: [llm] early_load ({c2['llm'].get('early_load')!r})")
    check(f2.get("parallel") == 1, f"env: [finder] parallel stays 1 ({f2.get('parallel')!r})")
    check(f2.get("second_look") is False, f"env: [finder] second_look stays off ({f2.get('second_look')!r})")
    # ⏩ the finder's fast pass beside the reading, the reading in 2 processes meanwhile (item
    # P1): hosted only - the app's own default stays 0 (the stages one after the other)
    check(c2["finder"].get("ahead_readers") == 2 and config.DEFAULTS["finder"]["ahead_readers"] == 0,
          f"env: [finder] ahead_readers 2, the app's default 0 ({c2['finder'].get('ahead_readers')!r})")
    # ⚡ the processor beside the card: OpenCV's thread pool capped by OpenCV's own
    # environment name - the app's child processes inherit it - and the two settings; hosted only, the app's own
    # defaults stay off
    check(_env.get("OPENCV_FOR_THREADS_NUM") == "4"
          and config.child_env().get("OPENCV_FOR_THREADS_NUM") == "4",
          f"env: OpenCV's thread pool capped at 4, and a child process of the app gets it "
          f"({_env.get('OPENCV_FOR_THREADS_NUM')!r})")
    check(c2["gpu"].get("quiet_threads") is True and config.DEFAULTS["gpu"]["quiet_threads"] is False,
          f"env: [gpu] quiet_threads on, the app's default off ({c2['gpu'].get('quiet_threads')!r})")
    check(c2["gpu"].get("left_readers") == 4 and config.DEFAULTS["gpu"]["left_readers"] == 1,
          f"env: [gpu] left_readers 4, the app's default 1 ({c2['gpu'].get('left_readers')!r})")
    # ⏳ the idle window = Modal's shortest: the container goes about 12 s after a
    # task instead of two minutes; the hosted class takes its window from GPU and from nowhere else (🪶 the light CPU
    # class from LIGHT: 60 s, a person's next ↶ / ↷ finds it waiting; the free one-page translator from ONE_PAGE, the shortest)
    check(modal_app.GPU["scaledown_window"] == 2 and modal_app.LIGHT["scaledown_window"] == 60 and modal_app.ONE_PAGE["scaledown_window"] == 2,
          f"the GPU containers' idle window is Modal's shortest, 2 s, the light ones' 60 s, the one-page translator's 2 s "
          f"({modal_app.GPU['scaledown_window']}, {modal_app.LIGHT['scaledown_window']}, {modal_app.ONE_PAGE['scaledown_window']})")
    check(modal_src.count('scaledown_window=GPU["scaledown_window"]') == 1
          and modal_src.count('scaledown_window=LIGHT["scaledown_window"]') == 1
          and modal_src.count('scaledown_window=ONE_PAGE["scaledown_window"]') == 1
          and modal_src.count("scaledown_window=") == 4 and modal_src.count("update_autoscaler") == 0,
          "the hosted class's idle window is GPU's, the light class's LIGHT's, the one-page translator's ONE_PAGE's (one place "
          "each; the web endpoint keeps its own), and nothing changes it at run time")
    # the MODELS are on the Volume (relative names -> under the mount); the BUILDS are this image's (absolute, /opt)
    check(all(str(f2[k]).startswith(modal_app.MODELS + "/") for k in
              ("fast_model", "fast_mmproj", "stock_model", "stock_mmproj")),
          "the finder's model paths resolve under the Volume's mount")
    for role in ("fast", "stock"):
        check(f2[role + "_server_bin"] == modal_app.FINDER_DIRS[role] + "/llama-server"
              and f2[role + "_lib_dir"] == modal_app.FINDER_DIRS[role],
              f"the {role} build is the image's own, at an absolute path (finder_section keeps it as it is)")
        check(f2[role + "_server_bin"].startswith("/") and not f2[role + "_server_bin"].startswith(modal_app.MODELS),
              f"the {role} build is not looked for on the Volume")
    # the model file names config looks for are exactly the names the Volume gets
    want = set(modal_app.model_files(False))
    for role in ("fast", "stock"):
        for k in ("model", "mmproj"):
            rel = str(f2[role + "_" + k])[len(modal_app.MODELS) + 1:]
            check(rel in want, f"the Volume has the {role} {k} the config names ({rel})")
    # missing files: not ready, and the role's own list names them (the core then reads the page the usual way)
    check(config.finder_ready(f2) is False and config.finder_missing(f2, "fast"),
          "on a Volume without the finder's files: not ready, so the project is read the usual way")
    # with the files in place (a made-up stand-in set of paths): ready, and each role's list is empty
    fake_finder = dict(f2)
    for role in ("fast", "stock"):
        for k in ("server_bin", "model", "mmproj"):
            q = os.path.join(root, "fake-finder", f"{role}-{k}")
            os.makedirs(os.path.dirname(q), exist_ok=True)
            open(q, "wb").write(b"x")
            fake_finder[role + "_" + k] = q
    check(config.finder_ready(fake_finder) and config.finder_missing(fake_finder, "fast") == []
          and config.finder_missing(fake_finder, "stock") == [], "with both roles' files: ready, nothing missing")
    # the stock-only case: the fast role missing still runs (one pass is enough)
    only_stock = dict(fake_finder)
    only_stock["fast_model"] = os.path.join(root, "nope.gguf")
    check(config.finder_ready(only_stock) is True, "stock files alone: still ready (one pass answers)")
    # a shard 2 that is not next to shard 1 is named missing (the naming rule the Volume must satisfy)
    sharded = dict(fake_finder)
    sharded["fast_model"] = os.path.join(root, "fake-finder", "fast-model-00001-of-00003.gguf")
    open(sharded["fast_model"], "wb").write(b"x")
    miss = config.finder_missing(sharded, "fast")
    check(len(miss) == 2 and all("-0000" in m for m in miss), f"a sharded model names its missing shards ({len(miss)})")
finally:
    os.environ.clear()
    os.environ.update(saved2)

# the option flows from the hosted page to the pipeline: the Worker's form gains it by default and accepts it as a bool
_userdata = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "deploy", "worker", "src", "userdata.js")
with open(_userdata, encoding="utf-8") as f:
    _js = f.read()
check("finder: true" in _js and 'key === "finder"' in _js, "the Worker's project form carries finder (default true, a bool)")
check('"finder" in o' in _js and "form.finder ?? true" in _js, "a project keeps its own finder choice, defaulting to the form's")

# and the core reads it: options.finder decides the stage; a missing file turns it off with a note, never a failure
_jobs = open(os.path.join(os.path.dirname(headless.__file__), "jobs.py"), encoding="utf-8").read()
check('(self.read(jid).get("options") or {}).get("finder") is True' in _jobs,
      "the core runs the finder only for a project whose option is on")
check("finder_missing" in _jobs and "not installed" in _jobs,
      "a machine without the files falls back to the usual reading with a plain note")


# ---- the privacy page says Modal works in the US: every function of the app is pinned there, by one constant. (Read from the
# source: `modal` is not installed here. A new function without its region, or with another one, turns this red.)
import ast  # noqa: E402
_placed = {}
for _n in ast.walk(ast.parse(modal_src)):
    for _d in getattr(_n, "decorator_list", []):
        if isinstance(_d, ast.Call) and ast.unparse(_d.func) in ("app.cls", "app.function", "app.server"):
            _placed[_n.name] = {k.arg: ast.unparse(k.value) for k in _d.keywords}
check(modal_app.REGION == "us" and set(_placed) == {"Pipeline", "Light", "OnePage", "start", "r2_check"}
      and all(kw.get("region") == "REGION" and "cloud" not in kw and "routing_region" not in kw for kw in _placed.values()),
      f"every function of the Modal app runs in REGION, the US ({ {n: kw.get('region') for n, kw in _placed.items()} })")
_page = os.path.join(config.REPO, "web", "legal", "privacy.html")
if os.path.exists(_page):
    with open(_page, encoding="utf-8") as f:
        check("<b>Modal Labs, Inc.</b> (US)" in f.read(), "... as the privacy page says of Modal")
_was = os.environ.pop("MODAL_REGION", None)
_said = [modal_app.place()]
for _r in ("us", "us-east", "eu-west", "us-east\nx", "a line of a page"):
    os.environ["MODAL_REGION"] = _r
    _said.append(modal_app.place())
    _said.append("region" in modal_app.selfcheck(models_dir=root, fonts_dir=root, imports=("os",), mem_dir=os.path.join(root, "mem-region"),
                                                 keys=[PEM], light=True)["failed"])
os.environ.pop("MODAL_REGION")
if _was is not None:
    os.environ["MODAL_REGION"] = _was
check(_said == ["?", "us", False, "us-east", False, "eu-west", True, "?", False, "?", False],
      f"a container names its region and nothing else; the self-check fails in another one ({_said})")
check({n: kw.get("scaledown_window") for n, kw in _placed.items()} == {
    "Pipeline": "GPU['scaledown_window']", "Light": "LIGHT['scaledown_window']", "OnePage": "ONE_PAGE['scaledown_window']", "start": "60", "r2_check": None},
      f"each function has its own idle window, and no other one ({ {n: kw.get('scaledown_window') for n, kw in _placed.items()} })")
check(modal_src.count('print("container in region", place())') == 1, "... and writes it into the log at its start (both classes: _setup)")


# ---- the image's pins = what this machine's worker interpreter runs (the claim in modal_app.WORKER_PIP)
from importlib import metadata  # noqa: E402
check(all(s.count("==") == 1 and s.split("==")[1][:1].isdigit()
          for s in modal_app.WORKER_PIP + modal_app.TORCH_PIP + [modal_app.WEB_PIP, modal_app.BOTO3_PIP, modal_app.CRYPTO_PIP])
      and modal_src.count('pip_install("') == 0,
      "every package of the three images has an exact version (no bare name in a pip_install)")
for spec in modal_app.WORKER_PIP + modal_app.TORCH_PIP:
    if spec == modal_app.BOTO3_PIP:   # hosted only: not on the development machine
        continue
    name, ver = spec.split("==")
    try:
        have = metadata.version(name).split("+")[0]
    except metadata.PackageNotFoundError:
        have = None
    check(have == ver, f"pin {spec} = this machine's {name} {have}")

# ---- the GPU container's self-check, with harmless stand-ins (no torch, no GPU): it reports, never raises
# ---- the GPU process is closed to its child processes: a secret taken out of os.environ stays in the start environment
# block (/proc/<pid>/environ); close_process() makes that unreadable to a child
_probe = (
    "import os, sys\n"
    "sys.path.insert(0, %r)\n"
    "from deploy import modal_app\n"
    "os.environ.pop('WT_TEST_SECRET', None)\n"
    "still = b'WT_TEST_SECRET' in open('/proc/self/environ', 'rb').read()\n"
    "before = modal_app.environ_closed()\n"
    "took = modal_app.close_process()\n"
    "after = modal_app.environ_closed()\n"
    "print(still, before, took, after, 'WT_TEST_SECRET' in os.environ)\n"
) % config.REPO
if sys.platform.startswith("linux"):
    _r = subprocess.run([sys.executable, "-c", _probe], capture_output=True, text=True, timeout=120,
                        env={**os.environ, "WT_TEST_SECRET": "made-up-value"})
    check(_r.stdout.split() == ["True", "False", "True", "True", "False"],
          f"close_process: a variable taken out of os.environ is still in the start environment block and a child can "
          f"read it there; after close_process the child is refused ({_r.stdout.strip()!r} {_r.stderr.strip()[-200:]!r})")
else:
    check(True, "close_process: Linux only (skipped here)")
_guard = (
    "import os, sys\n"
    "sys.path.insert(0, %r)\n"
    "from deploy import modal_app\n"
    "os.environ.pop('WT_TEST_SECRET', None)\n"
    "if sys.argv[1] == 'ignored':\n"
    "    modal_app.close_process = lambda: True\n"      # a runtime that answers yes and does nothing
    "try:\n"
    "    modal_app.guard_process()\n"
    "    print('started')\n"
    "except RuntimeError as e:\n"
    "    print('refused', 'WT_TEST_SECRET' in str(e) or 'made-up-value' in str(e))\n"
) % config.REPO
if sys.platform.startswith("linux"):
    _out = [subprocess.run([sys.executable, "-c", _guard, how], capture_output=True, text=True, timeout=120,
                           env={**os.environ, "WT_TEST_SECRET": "made-up-value"}).stdout.split() for how in ("real", "ignored")]
    check(_out == [["started"], ["refused", "False"]],
          f"guard_process: the job starts when the child is refused, and refuses to start (before any key is taken, no "
          f"secret in the message) when the runtime ignores the call ({_out})")
    import inspect as _inspect
    _src = _inspect.getsource(modal_app._setup)
    check(_src.index("guard_process()") < _src.index("take_keys()") and _src.index("guard_process()") < _src.index("r2sync.from_env()"),
          "_setup runs guard_process before it takes the pipeline key or the storage keys")
else:
    check(True, "guard_process: Linux only (skipped here)")
    check(True, "_setup order: Linux only (skipped here)")
r = modal_app.selfcheck(models_dir=empty, fonts_dir=os.path.join(config.REPO, "fonts"), imports=("os", "no_such_mod_xyz"),
                        llama_bin=sys.executable, mem_dir=os.path.join(root, "mem-check"), keys=[PEM])
exp = ["import no_such_mod_xyz"] + (["pdftoppm"] if r["pdftoppm"].startswith("FAILED") else []) + ["memory folder"]
check(r["import os"] == "ok" and r["failed"] == exp and r["fonts"] >= 5 and len(r["models_missing"]) == 28
      and r["llama-server"].startswith("Python") and r["pipeline keys"] == [PUB["kid"]] and r["ok"] is False,
      f"selfcheck reports each part, a memory folder on disk as a failure, the key ids ({r['failed']})")
r = modal_app.selfcheck(models_dir=empty, fonts_dir=os.path.join(config.REPO, "fonts"), imports=(), llama_bin=sys.executable,
                        mem_dir=os.path.join(root, "mem-check"), keys=[])
check("pipeline keys" in r["failed"] and PEM.split("\n")[1] not in json.dumps(r), "selfcheck: no key held is a failure; no key material in the report")
# gpu_check 2026-12-10: torch.__version__ is a str subclass of torch's own; the local modal client could not unpickle it
import types as _types   # noqa: E402
class _ForeignVersion(str):
    pass
_fake = _types.ModuleType("fake_ver_mod_xyz")
_fake.__version__ = _ForeignVersion("9.9.9")
sys.modules["fake_ver_mod_xyz"] = _fake
r = modal_app.selfcheck(models_dir=empty, fonts_dir=os.path.join(config.REPO, "fonts"), imports=("fake_ver_mod_xyz",),
                        llama_bin=sys.executable, mem_dir=os.path.join(root, "mem-check"), keys=[PEM])
check(type(r["import fake_ver_mod_xyz"]) is str and r["import fake_ver_mod_xyz"] == "9.9.9",
      "selfcheck: a module's version is reported as a plain str (no foreign str subclass for the local client to unpickle)")
del sys.modules["fake_ver_mod_xyz"]

# ---- the first R2 check (r2_check) on the folder store: one key, put / head / list / get / delete, ETag = MD5
n0, before = len(client.log), sorted(client.keys())
pr = r2sync.probe(client, B)
check(pr["ok"] and pr["etag_is_md5"] is True and set(pr["steps"]) == {"put", "head", "list", "get", "delete", "gone"}, f"probe: every step ok ({pr['steps']})")
check(sorted(client.keys()) == before and all(k.startswith("ch/deploy-check/probe/") for _, _, k in client.log[n0:]), "probe: only its own keys, removed again")
check(pr["many"] == "ok", f"probe: tells whether the store removes several files in one call ({pr['many']})")


class NoPut(r2sync.FolderClient):
    def put_object(self, **kw):
        raise PermissionError("AccessDenied")


pr = r2sync.probe(NoPut(os.path.join(root, "store")), B)
check(not pr["ok"] and pr["steps"]["put"].startswith("FAILED PermissionError") and pr["steps"]["gone"] == "ok", "probe: a refused write is reported, nothing raised")


class NoMany(r2sync.FolderClient):
    def delete_objects(self, **kw):
        raise NotImplementedError("made up")


pr = r2sync.probe(NoMany(os.path.join(root, "store")), B)
check(pr["ok"] and pr["many"].startswith("FAILED NotImplementedError") and sorted(client.keys()) == before,
      f"probe: a store without that call is told, is no fault, and nothing stays ({pr['many']})")

# ---- the GPU image promises the libarchive C library, not an accident of cmake's own dependencies
# RAR / 7z uploads go through libarchive-c, which loads libarchive.so.13. The image used to get the C library only as
# cmake's dependency: the day cmake left the image, those uploads would stop and the sentence blamed "libarchive-c is
# missing". APT names it now, on Ubuntu 24.04 under the package's renamed name.
check("libarchive13t64" in modal_app.APT,
      f"the GPU image names libarchive's C library in APT ({modal_app.APT})")
check(modal_app.APT[:3] == ["poppler-utils", "libgl1", "libglib2.0-0"],
      "…and keeps the three it already needed (pdftoppm, the two opencv libraries)")
check("ubuntu" in modal_app.CUDA_BASE.lower() and "24.04" in modal_app.CUDA_BASE,
      f"…on the base whose package name this is ({modal_app.CUDA_BASE})")
check("libarchive13t64" in (modal_app.APT.__str__()) and "cmake" not in modal_app.APT,
      "…named itself, not left to cmake")
# Japanese (vertical) lettering needs Pillow's raqm layout, which loads FriBiDi from the system: the first hosted ->ja
# project failed without it (2026-12-12). APT names it, and selfcheck probes it in the GPU container.
check("libfribidi0" in modal_app.APT, f"the GPU image names FriBiDi for Pillow's raqm layout ({modal_app.APT})")
_sc_src = inspect.getsource(modal_app.selfcheck)
check('probe("raqm", raqm)' in _sc_src and 'features.check("raqm")' in _sc_src,
      "…and the GPU container's selfcheck probes raqm")
# THIRD_PARTY: the image's own row, said as what was and was not read
with open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "THIRD_PARTY.md"), encoding="utf-8") as _f:
    _tp = _f.read()
check("libarchive13t64" in _tp, "THIRD_PARTY has a row for the image's libarchive package")
_when = _tp[_tp.find("libarchive13t64"):]
_when = _when[:_when.find("\n")]
check("BSD-2-Clause" in _when and "not read" in _when,
      "…naming the licence and saying the image's own version was not read (no image was built here)")

# ---- the load check (the image's selfcheck and the decode child): the binding present and the C library gone is a
# DIFFERENT cause, which the check names for the log; the person's sentence is one fixed sentence without it
from transapp import pageimport as _pi  # noqa: E402
_ok, _why = _pi.libarchive_c_ok()
check(_ok and _why and _why != "ok",
      f"the load check returns the C library's own version here ({_why})")
check(_why.split(".")[0].isdigit(), "…a real version number, so the answer names what is loaded")
_said = _pi.NO_LIBARCHIVE
check("{" not in _said and "libarchive" in _said and "zip" in _said.lower(),
      "the refusal is one fixed sentence (no cause, no path) that tells the person what to do instead (a .zip)")
ROOT = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
_src = open(os.path.join(ROOT, "transapp", "pageimport.py"), encoding="utf-8").read()
_main = _src[_src.find("def _archive_main"):_src.find("def _measure_main")]
check('"why": "libarchive could not be loaded: "' in _main and "libarchive_c_ok()" in _main,
      "…while the decode child sends the load check's cause to the server's log")
_dl = open(os.path.join(ROOT, "transapp", "download.py"), encoding="utf-8").read()
_ra = _dl[_dl.find("def _read_archive"):_dl.find("class Checked")]
check("libarchive_c_ok" not in _ra and "have_libarchive()" in _ra,
      "the server and the job only look the package up (the C library is loaded in the decode child)")
_comment = open(os.path.join(ROOT, "deploy", "modal_app.py"), encoding="utf-8").read()
check("LIBARCHIVE_C" not in _comment and "selfcheck" in _comment,
      "the image's comment names the check that exists (selfcheck's libarchive probe)")
_lc = _comment[_comment.find("def libarchive_c"):_comment.find('probe("libarchive"')]
check('os.path.isdir(os.path.join(root, "transapp"))' in _lc and "root = ROOT" in _lc,
      "the libarchive probe falls back to ROOT when its own file is not under <root>/deploy (Modal runs it as /root/modal_app.py)")

# 🔎 the leftover list in the sealed detail (_left_list): each piece's kind rides along (the spot's card says it; the
# sound-effect rule already applied by the check), an answer written before the kind existed stays without one
from transapp import leftover as _leftover  # noqa: E402

_lroot = tmp_root("leftlist_")
_leftover.write(_lroot, "001", [{"box": [0, 0, 5, 5], "text": "쾅쾅", "score": 1, "kind": "sfx"},
                                {"box": [0, 9, 5, 15], "text": "가자", "score": 1}], 1)
check(pipeline._left_list(_lroot, "001") == [{"box": [0, 0, 5, 5], "text": "쾅쾅", "score": 1.0, "kind": "sfx"},
                                             {"box": [0, 9, 5, 15], "text": "가자", "score": 1.0}],
      f"_left_list carries each piece's kind when it has one ({pipeline._left_list(_lroot, '001')})")

fake.stop()
check.done()
