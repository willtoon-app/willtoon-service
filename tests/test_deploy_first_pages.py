# SPDX-License-Identifier: AGPL-3.0-only
"""The hosted GPU job and a project that takes only the first pages of its files (options.first: transapp/download.py
First): a .zip and a strip of more pages than the task holds are lettered as their first pages, the project's sealed
record and detail say how many were left out, the clear status says nothing but the pages there are; the start that was
cut off is made again the same way; the next Continue changes nothing; pages of files that were not sent are counted.
Without the option the same file is refused whole, as ever. Made-up pages, the stand-ins (tests/fake_worker,
tests/fake_llm), a folder-backed store; no model, no GPU, no network. Usage: <python> tests/test_deploy_first_pages.py"""
import io
import json
import os
import sys
import threading
import time
import zipfile

from PIL import Image, ImageDraw

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..")))
from tests.fake_llm import Check, FakeLLM, make_cfg, page_png, tmp_root  # noqa: E402
from transapp import headless  # noqa: E402
from deploy import crypt, pipeline, r2sync  # noqa: E402

check = Check()
root = tmp_root("deploy_first_")
fake = FakeLLM().start()
os.environ.pop("FAKE_WORKER_DELAY", None)
os.environ.pop("FAKE_WORKER_FAIL", None)
PEM, PUB = crypt.make_pipeline_keys()
B, U, CKS = "bucket", "u-1", {}
quiet = lambda *a: None   # noqa: E731


class Killed(BaseException):
    """The container goes: nothing more reaches the store."""


class CutClient(r2sync.FolderClient):
    """The folder store; `src_left` = how many src/ pages it still takes before the container goes (None: no cut)."""
    lock, src_left, dead = threading.Lock(), None, False

    def put_object(self, Bucket, Key, Body, ContentType=None, **kw):
        with self.lock:
            if self.src_left is not None and "/src/" in Key:
                self.dead = self.dead or self.src_left <= 0
                self.src_left -= 1
            if self.dead:
                raise Killed()
        return super().put_object(Bucket, Key, Body, ContentType, **kw)


threading.excepthook = lambda a: None if issubclass(a.exc_type, Killed) else sys.__excepthook__(a.exc_type, a.exc_value, a.exc_traceback)
client = CutClient(os.path.join(root, "store"))
cfg = make_cfg(os.path.join(root, "container"), fake.url)


def upload(job, files):
    ck = CKS.setdefault(job, os.urandom(32))
    man = {"v": 1, "title": "made-up project", "files": []}
    for i, (name, data) in enumerate(files, 1):
        obj = f"f{i:03d}"
        client.put_object(Bucket=B, Key=f"in/{U}/{job}/{obj}", Body=crypt.encrypt_bytes(ck, data, job, obj))
        man["files"].append({"obj": obj, "name": name, "size": len(data)})
    client.put_object(Bucket=B, Key=f"in/{U}/{job}/manifest", Body=crypt.encrypt_json(ck, man, job, "manifest"))


def run(job, action, src_left=None, **extra):
    env = crypt.seal_task(PUB, CKS[job], U, job, action, {"title": "made-up title"} if action == "start" else {}, None)
    client.src_left, client.dead = src_left, False
    try:
        return pipeline.work({"user": U, "job": job, "action": action, "envelope": env, "arrived": int(time.time()), **extra}, (client, B),
                             cfg, [PEM], session_factory=lambda c, u, e, log: headless.Session(c, user=u, on_event=e, log=quiet),
                             throttle=0.05, mem_dir=os.path.join(root, "mem"), log=quiet, require_memory=False, build="abc123")
    except Killed:
        return None
    finally:
        client.src_left, client.dead = None, False


def raw(job, name):
    return client.get_object(Bucket=B, Key=f"ch/{U}/{job}/{name}")["Body"].read()


def sealed(job, name):
    return json.loads(crypt.decrypt_bytes(CKS[job], raw(job, name), job, name))


def pages(job, folder):
    pre = f"ch/{U}/{job}/{folder}/"
    names = [o["Key"][len(pre):] for o in client.list_objects_v2(Bucket=B, Prefix=pre, MaxKeys=100000)["Contents"]]
    return sorted(n for n in names if n.endswith(".png") and "_" not in n)


def book(n):
    b = io.BytesIO()
    with zipfile.ZipFile(b, "w") as z:
        for i in range(1, n + 1):
            z.writestr(f"{i:03d}.png", page_png(label=str(i)))
    return b.getvalue()


def strip(n, w=720):
    im = Image.new("RGB", (w, 1080 * n), "white")
    d = ImageDraw.Draw(im)
    for i in range(n):
        d.rectangle((60, 1080 * i + 60, w - 60, 1080 * i + 1000), outline="black", width=6)
        d.line((60, 1080 * i + 60, w - 60, 1080 * i + 1000), fill="black", width=5)
    b = io.BytesIO()
    im.save(b, "PNG")
    return b.getvalue()


ZIP, STRIP = [("made-up.zip", book(9))], [("made-up strip.png", strip(9))]
JA, KO = {"src": "ja", "dst": "en"}, {"src": "ko", "dst": "en", "strip": True}
seq = 0


def new(files):
    global seq
    seq += 1
    job = f"20261225-13{seq:04d}_abcdef"
    upload(job, files)
    return job


def as_first(job, res, n, of, what):
    st, d = json.loads(raw(job, "status.json")), sealed(job, r2sync.DETAIL)
    f = d.get("first") or {}
    check(res and res["state"] == "done" and (st["n_pages"], st["n_done"]) == (n, n) and len(pages(job, "out")) == n
          and len(d["pages"]) == n and (f.get("n"), f.get("of")) == (n, of) and sealed(job, "job.json")["first"] == f,
          f"{what}: {n} of {of} pages lettered, the project says so ({res and res['state']}, {st['n_done']}/{st['n_pages']}, {f})")
    check("first" not in st, f"{what}: the clear status does not name it ({sorted(st)})")


for what, files, opts in (("a .zip of 9 pages", ZIP, JA), ("a strip of 9 pages", STRIP, KO)):
    J = new(files)
    res = run(J, "start", options=opts, max_pages=4)
    st = json.loads(raw(J, "status.json"))
    check(res and res["state"] == "failed" and st["error_code"] == "too_many_pages" and not pages(J, "out"),
          f"{what}, 4 held, without the option: refused whole ({st['state']}, {st.get('error_code')})")

    J = new(files)
    as_first(J, run(J, "start", options={**opts, "first": 4}, max_pages=4), 4, 9, what)
    was = pages(J, "src")
    as_first(J, run(J, "continue"), 4, 9, f"{what}, then a Continue")
    check(pages(J, "src") == was, "… its pages are the same")

    for left in (0, 1):
        J = new(files)
        res = run(J, "start", src_left=left, options={**opts, "first": 4}, max_pages=4)
        check(res is None, f"{what}: the start is cut off with {left} page(s) in the store")
        as_first(J, run(J, "continue", max_pages=4), 4, 9, f"{what}, its start made again")

    J = new(files)
    res = run(J, "start", options={**opts, "first": 4}, max_pages=3)
    st = json.loads(raw(J, "status.json"))
    check(res and res["state"] == "failed" and st["error_code"] == "too_many_pages",
          f"{what}, fewer pages held than its first ones: refused, never cut shorter ({st.get('error_code')})")

J = new([(f"{i}.png", page_png(label=str(i))) for i in (1, 2, 3)])
as_first(J, run(J, "start", options={**JA, "first": 3, "first_out": 7}, max_pages=3), 3, 10, "3 pictures sent, 7 left out before")
J = new([(f"{i}.png", page_png(label=str(i))) for i in (1, 2, 3)])
res = run(J, "start", options={**JA, "first": 5}, max_pages=5)
check(res["state"] == "done" and "first" not in sealed(J, "job.json"), "nothing left out: nothing said")
fake.stop()
check.done()
