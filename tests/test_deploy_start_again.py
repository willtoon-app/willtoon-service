# SPDX-License-Identifier: AGPL-3.0-only
"""A start cut off before all of its pages were stored (deploy/pipeline.py `_start_files`, `_start_unfinished`): the
start stores the project's job.json, then every page, before any page runs; a plain Continue of a project whose start
was cut off on the way (no page stored, or a stored job.json whose run has not begun) does that start again from the
uploads and the stored job.json (options, style note, title), with or without the box rule; so does the same start sent
again. A project whose pages are all stored is continued as ever; a confirm is never turned into a start; without the
uploads there is no start again; a start that failed by itself fails again the same way. Made-up pages, the stand-ins
(tests/fake_worker, tests/fake_llm), a folder-backed store that can be cut off at a write; no model, no GPU, no network.
Usage: <python> tests/test_deploy_start_again.py"""
import io
import json
import os
import sys
import threading
import time
import zipfile

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..")))
from tests.fake_llm import Check, FakeLLM, make_cfg, page_png, tmp_root  # noqa: E402
from transapp import headless  # noqa: E402
from deploy import crypt, pipeline, r2sync  # noqa: E402

check = Check()
root = tmp_root("deploy_start_again_")
fake = FakeLLM().start()
os.environ.pop("FAKE_WORKER_DELAY", None)
os.environ.pop("FAKE_WORKER_FAIL", None)
B = "bucket"
quiet = lambda *a: None   # noqa: E731
PEM, PUB = crypt.make_pipeline_keys()
CKS = {}
MEM = os.path.join(root, "mem")


class Killed(BaseException):
    """The container goes: nothing more reaches the store."""


class CutClient(r2sync.FolderClient):
    """The folder store, noting every write; `src_left` = how many src/ pages it still takes before the container goes
    (None: no cut); once cut, every write fails."""

    def __init__(self, path):
        super().__init__(path)
        self.log, self.lock, self.src_left, self.dead = [], threading.Lock(), None, False

    def put_object(self, Bucket, Key, Body, ContentType=None, **kw):
        with self.lock:
            if self.dead:
                raise Killed()
            if self.src_left is not None and "/src/" in Key:
                if self.src_left <= 0:
                    self.dead = True
                    raise Killed()
                self.src_left -= 1
        r = super().put_object(Bucket, Key, Body, ContentType, **kw)
        with self.lock:
            self.log.append(Key)
        return r

    def delete_object(self, Bucket, Key):
        with self.lock:
            if self.dead:
                raise Killed()
        return super().delete_object(Bucket, Key)

    def keys(self, prefix=""):
        return [o["Key"] for o in self.list_objects_v2(Bucket=B, Prefix=prefix, MaxKeys=100000)["Contents"]]

    def raw(self, key):
        return self.get_object(Bucket=B, Key=key)["Body"].read()


threading.excepthook = lambda a: None if issubclass(a.exc_type, Killed) else sys.__excepthook__(a.exc_type, a.exc_value, a.exc_traceback)
client = CutClient(os.path.join(root, "store"))
cfg = make_cfg(os.path.join(root, "container"), fake.url)
U = "u-1"
OPTS = {"src": "ja", "dst": "en"}
LINES = []


def factory(cfg_t, user, on_event, log):
    return headless.Session(cfg_t, user=user, on_event=on_event, log=quiet)


def task(job, action, fields=None, box=False, **extra):
    ck = CKS.setdefault(job, os.urandom(32))
    env = crypt.seal_task(PUB, ck, U, job, action, fields or {}, None)
    return {"user": U, "job": job, "action": action, "envelope": env, "arrived": int(time.time()),
            **({"bx": 1} if box else {}), **extra}


def start(job, box=False):
    return task(job, "start", {"title": "made-up title", "style_note": "made-up note"}, box, options=OPTS)


def run(tk, src_left=None):
    """-> (result or None when cut off, the keys written)."""
    n0 = len(client.log)
    client.src_left, client.dead = src_left, False
    res = None
    try:
        res = pipeline.work(tk, (client, B), cfg, [PEM], session_factory=factory, throttle=0.05, mem_dir=MEM,
                            log=lambda *a: LINES.append(" ".join(str(x) for x in a)), require_memory=False,
                            build="abc123")
    except Killed:
        pass
    finally:
        client.src_left, client.dead = None, False
    return res, client.log[n0:]


def upload(job, n, files=None):
    ck = CKS.setdefault(job, os.urandom(32))
    man = {"v": 1, "title": "made-up project", "files": []}
    files = files or [(f"made-up page {i}.png", page_png(label=str(i))) for i in range(1, n + 1)]
    for i, (name, data) in enumerate(files, 1):
        obj = f"f{i:03d}"
        client.put_object(Bucket=B, Key=f"in/{U}/{job}/{obj}", Body=crypt.encrypt_bytes(ck, data, job, obj))
        man["files"].append({"obj": obj, "name": name, "size": len(data)})
    client.put_object(Bucket=B, Key=f"in/{U}/{job}/manifest", Body=crypt.encrypt_json(ck, man, job, "manifest"))


def ch(job):
    return f"ch/{U}/{job}/"


def rels(job, prefix):
    c = ch(job)
    return sorted(k[len(c):] for k in client.keys(c + prefix))


def status(job):
    return json.loads(client.raw(ch(job) + "status.json"))


def jobjson(job):
    return json.loads(crypt.decrypt_bytes(CKS[job], client.raw(ch(job) + "job.json"), job, "job.json"))


def again(res):
    """Did this task do the start again (it pulled the uploads)?"""
    return isinstance((res or {}).get("pulled"), dict) and "inputs" in res["pulled"]


def pngs(job, folder):
    return [r for r in rels(job, folder + "/") if r.endswith(".png") and "_" not in r.rsplit("/", 1)[-1]]


# ---- the pure part
fold = os.path.join(root, "fold")
os.makedirs(os.path.join(fold, "src"))
for n in ("002.png", "001.png", "003.jpg"):
    open(os.path.join(fold, "src", n), "wb").close()
open(os.path.join(fold, "job.json"), "w").close()
open(os.path.join(fold, "status.x"), "w").close()
check(pipeline._start_files(fold) == ["job.json", "src/001.png", "src/002.png", "src/003.jpg"],
      f"_start_files: job.json, then the pages in name order ({pipeline._start_files(fold)})")

# ---- 1. the order of a start's writes: job.json, then every page, then the rest
J1 = "20261210-130001_abcdef"
upload(J1, 3)
res, log = run(start(J1))
c1 = ch(J1)
first_job = next(i for i, k in enumerate(log) if k == c1 + "job.json")
srcs = [i for i, k in enumerate(log) if k.startswith(c1 + "src/")]
others = [i for i, k in enumerate(log) if k.startswith(c1) and k[len(c1):] not in ("job.json", "status.json")
          and not k.startswith(c1 + "src/")]
check(res and res["state"] == "done" and len(srcs) == 3 and first_job < srcs[0] and srcs[-1] < min(others),
      f"a start stores job.json, then its 3 pages, before anything else of the project ({res and res['state']}, {log[:8]})")
check(jobjson(J1)["run_started"] and status(J1)["n_pages"] == 3, "the run began after its pages were stored")

# ---- 2. a start cut off after k of its 3 pages (sent side by side: any k of them): a Continue does the start again (no box rule)
for k in (0, 1, 2):
    J = f"20261210-13010{k}_abcdef"
    upload(J, 3)
    res, log = run(start(J), src_left=k)
    cut_ok = res is None and len(rels(J, "src/")) == k and "job.json" in rels(J, "")
    check(cut_ok and not jobjson(J)["run_started"],
          f"cut after {k} page(s): job.json + {k} page(s) stored, its run not begun ({res}, {rels(J, '')})")
    res, log = run(task(J, "continue"))
    jj = jobjson(J)
    check(res and res["state"] == "done" and again(res) and rels(J, "src/") == ["src/001.png", "src/002.png", "src/003.png"]
          and pngs(J, "out") == ["out/001.png", "out/002.png", "out/003.png"],
          f"cut after {k}: the Continue does the start again and ends done with every page ({res}, {rels(J, 'src/')})")
    st = status(J)
    check(st["n_pages"] == 3 and st["n_done"] == 3 and jj["title"] == "made-up title"
          and jj["options"].get("style_note") == "made-up note" and jj["options"]["src"] == "ja" and jj["options"]["dst"] == "en",
          f"cut after {k}: the project as the start made it (title, style note, languages; 3 / 3) ({st['n_done']}/{st['n_pages']})")
    res, log = run(task(J, "continue"))
    check(res and res["state"] == "done" and not again(res) and not [x for x in log if "/src/" in x],
          f"cut after {k}: the next Continue is a plain one ({res and res.get('pulled')})")
check(any("(its start again)" in ln for ln in LINES), "the job's line says it did the start again")

# ---- 3. with the box rule: the start again reads, then the project waits for its quote; the confirm finishes it
J3 = "20261210-130003_abcdef"
upload(J3, 3)
res, log = run(start(J3, box=True), src_left=1)
check(res is None, "box project: cut after 1 page")
res, log = run(task(J3, "continue", box=True))
st = status(J3)
check(res and res["state"] == "awaiting" and again(res) and st["note_code"] == "quote" and st["bx"]["rd"]["app"] == 3
      and st["bx"]["n"]["app"] == 0 and not pngs(J3, "out") and not rels(J3, "trans/"),
      f"box project: the start again reads 3 pages and waits for its quote, nothing translated ({res}, {st.get('bx')})")
q, qa = st["bx"]["q"]["app"], st["bx"]["qa"]["app"]
res, log = run(task(J3, "continue", {"quote_ok": {"n": q, "a": qa}}, True, quote={"n": q, "a": qa, "credits": q + qa}))
st = status(J3)
check(res and res["state"] == "done" and st["bx"]["n"]["app"] <= q and len(pngs(J3, "out")) == 3,
      f"box project: the confirm letters the 3 pages, billed within the quote ({res and res['state']}, {st['bx']['n']}, q {q})")
res, log = run(task(J3, "continue", box=True))
check(res and not again(res), "box project: a Continue after it is a plain one")

# ---- 4. the same start sent again after the cut (the queue's own second try)
J4 = "20261210-130004_abcdef"
upload(J4, 3)
tk4 = start(J4)
run(tk4, src_left=1)
res, log = run(tk4)
check(res and res["state"] == "done" and again(res) and len(rels(J4, "src/")) == 3 and len(pngs(J4, "out")) == 3,
      f"the same start sent again after the cut: done with every page ({res}, {rels(J4, 'src/')})")

# ---- 5. a project from before (its job.json went up with the run, its pages were never stored)
J5 = "20261210-130005_abcdef"
upload(J5, 2)
run(start(J5))
for r in rels(J5, "src/"):
    client.delete_object(Bucket=B, Key=ch(J5) + r)
check(jobjson(J5)["run_started"] and not rels(J5, "src/"), "a project from before: job.json of a run that began, no page")
res, log = run(task(J5, "continue"))
check(res and res["state"] == "done" and again(res) and rels(J5, "src/") == ["src/001.png", "src/002.png"],
      f"a project from before: the Continue does the start again ({res}, {rels(J5, 'src/')})")

# ---- 6. a project whose pages are all stored: a Continue never pulls the uploads
res, log = run(task(J1, "continue"))
check(res and not again(res) and not [x for x in log if "/src/" in x],
      f"a project with every page stored: a plain Continue, nothing pulled from the uploads ({res and res.get('pulled')})")

# ---- 7. a confirm is never the start again (box project cut before its pages)
J7 = "20261210-130007_abcdef"
upload(J7, 2)
run(start(J7, box=True), src_left=0)
res, log = run(task(J7, "continue", {"quote_ok": {"n": 2, "a": 0}}, True, quote={"n": 2, "a": 0, "credits": 2}))
check(res and not res["ok"] and res["error_code"] == "quote_changed" and not again(res) and not rels(J7, "src/"),
      f"a confirm of a project cut before its pages: refused, no start again ({res})")
res, log = run(task(J7, "continue", box=True))
check(res and res["state"] == "awaiting" and again(res) and len(rels(J7, "src/")) == 2,
      f"... and the plain Continue after it does the start again ({res})")

# ---- 8. without the uploads there is no start again
J8 = "20261210-130008_abcdef"
upload(J8, 2)
run(start(J8), src_left=1)
kept = rels(J8, "src/")   # (the first or the second)
client.delete_object(Bucket=B, Key=f"in/{U}/{J8}/manifest")
res, log = run(task(J8, "continue"))
check(res is not None and not again(res) and len(kept) == 1 and rels(J8, "src/") == kept,
      f"uploads gone: no start again, the stored page stays as it is ({res}, {rels(J8, 'src/')})")

# ---- 9. a start that failed by itself fails again the same way
J9 = "20261210-130009_abcdef"
buf = io.BytesIO()
with zipfile.ZipFile(buf, "w") as z:
    z.writestr("made-up notes.txt", "no picture in here")
upload(J9, 1, [("made-up archive.zip", buf.getvalue())])
r1, log = run(start(J9))
code1 = (r1 or {}).get("error_code")
r2, log = run(task(J9, "continue"))
code2 = (r2 or {}).get("error_code")
check(r1 and r1["state"] == "failed" and r2 and r2["state"] == "failed" and code1 and code2 == code1 and again(r2)
      and not rels(J9, "src/"),
      f"a start that failed by itself (an archive without a picture): the Continue does it again and fails with its "
      f"code ({code1} / {code2}, {r2 and r2.get('pulled')})")

# ---- 10. the start again cut off too: the next Continue does it again
J10 = "20261210-130010_abcdef"
upload(J10, 2)
run(start(J10), src_left=0)
res, log = run(task(J10, "continue"), src_left=1)
check(res is None and len(rels(J10, "src/")) == 1, "the start again, cut after 1 page")
res, log = run(task(J10, "continue"))
check(res and res["state"] == "done" and again(res) and len(rels(J10, "src/")) == 2 and len(pngs(J10, "out")) == 2,
      f"... the next Continue does it again and ends done ({res})")

# ---- 11. box rule: the Continue that did the start again, delivered a second time after it ended
J11 = "20261210-130011_abcdef"
upload(J11, 2)
run(start(J11, box=True), src_left=0)
tk11 = task(J11, "continue", box=True)
res, log = run(tk11)
st_a = status(J11)
bill_a = client.raw(ch(J11) + "bill.json")
res, log = run(tk11)
st_b = status(J11)
check(res and st_b["bx"] == st_a["bx"] and client.raw(ch(J11) + "bill.json") == bill_a
      and not [x for x in log if any(f"/{d}/" in x for d in ("src", "clean", "layout", "trans", "out"))],
      f"box rule: the Continue that did the start again, delivered once more: nothing runs, nothing counted ({res}, {log})")

fake.stop()
check.done()
