# SPDX-License-Identifier: AGPL-3.0-only
"""deploy/tools/seal_test.py (the runbook's M8 helper): `make` seals made-up pages, a manifest and a start envelope; the
start endpoint's check and the pipeline's own open functions accept them (deploy/pipeline.work with the folder store and
a stand-in session, so no model runs); `open` gives back the bytes the pipeline wrote (sealed objects) and checks the
clear status.json; the project key file is mode 600 and never printed; the title never appears in the clear; refusals
(a used out dir, a wrong public key, a file that is no picture, the wrong object name, an envelope too old).
Usage: <python> tests/test_seal_test.py"""
import json
import os
import subprocess
import sys
import time

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..")))
from tests.fake_llm import Check, page_png, tmp_root  # noqa: E402
from deploy import crypt, modal_app, pipeline, r2sync  # noqa: E402

check = Check()
REPO = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
TOOL = os.path.join(REPO, "deploy", "tools", "seal_test.py")
root = tmp_root("sealtest_")
PEM, PUB = crypt.make_pipeline_keys()
PEM2, PUB2 = crypt.make_pipeline_keys()
U, J = "test-user", "20261125-000000_test01"
MARK = "Marker title zq7x of a made-up project"


def tool(*args):
    r = subprocess.run([sys.executable, TOOL, *args], capture_output=True, text=True, timeout=120)
    return r.returncode, r.stdout, r.stderr


def all_bytes(folder):
    out = {}
    for d, _, names in os.walk(folder):
        for n in names:
            p = os.path.join(d, n)
            with open(p, "rb") as f:
                out[os.path.relpath(p, folder)] = f.read()
    return out


# ---- the made-up pages and the public key (as $S/pipeline_public.json and inside an info.json)
pics = []
for i, fmt, ext in ((1, "PNG", ".png"), (2, "JPEG", ".jpg")):
    p = os.path.join(root, f"made-up page {i}{ext}")
    with open(p, "wb") as f:
        f.write(page_png(label=str(i), fmt=fmt))
    pics.append(p)
pub_file = os.path.join(root, "pipeline_public.json")
with open(pub_file, "w", encoding="utf-8") as f:
    json.dump(PUB, f)
info_file = os.path.join(root, "info.json")
with open(info_file, "w", encoding="utf-8") as f:
    json.dump({"features": {"cloud": True, "crypto": {"v": 1, "pipeline": PUB, "build": ""}}}, f)

# ---- make
out = os.path.join(root, "out")
code, so, se = tool("make", *pics, out, "--user", U, "--job", J, "--pub", info_file, "--title", MARK, "--src", "ja",
                    "--dst", "en")
check(code == 0, f"make: exit 0 ({se.strip()[:200]})")
key_file = os.path.join(out, "project_key.json")
kd = json.load(open(key_file, encoding="ascii"))
ck = crypt.b64d(kd["ck"])
check(os.stat(key_file).st_mode & 0o777 == 0o600 and kd["user"] == U and kd["job"] == J and len(ck) == 32
      and "throw-away" in kd["note"], "the project key file: mode 600, user and job, marked as a throw-away test key")
check(kd["ck"] not in so and kd["ck"] not in se and "PRIVATE" not in so, "make prints no key")
inp = os.path.join(out, "willtoon", "in", U, J)
check(sorted(os.listdir(inp)) == ["f001", "f002", "manifest"], f"sealed objects laid out as bucket keys ({sorted(os.listdir(inp))})")
check(all(open(os.path.join(inp, n), "rb").read()[:4] == b"WTN1" for n in os.listdir(inp)), "every upload object is a WTN1 file")
check(f"wrangler r2 object put willtoon/in/{U}/{J}/f001 --file {os.path.join(inp, 'f001')} --content-type "
      f"application/octet-stream --remote" in so and so.count("wrangler r2 object put") == 3, "the put lines are printed")
files = all_bytes(out)
check(not any(MARK.encode() in b for b in files.values()) and not any(b"made-up page" in b for b in files.values()),
      "neither the title nor a picture's file name is anywhere in the clear")
task = json.load(open(os.path.join(out, "task.json"), encoding="utf-8"))
check(set(task) == {"user", "job", "action", "options", "max_pages", "envelope"} and task["action"] == "start"
      and task["options"] == {"src": "ja", "dst": "en"} and task["max_pages"] == 2 and task["envelope"]["kid"] == PUB["kid"],
      f"task.json is the Worker's task ({sorted(task)})")

# ---- the start endpoint's check (no key) and the GPU job's open (the pipeline's own functions)
t = modal_app.check_start(task)
check(t["arrived"] >= task["envelope"]["t"], "the start endpoint accepts the task and stamps its arrival")
opened = crypt.open_task(task["envelope"], [PEM], user=U, job=J, action="start", now=t["arrived"])
check(opened.ck == ck and pipeline.check_fields("start", opened.fields)["title"] == MARK,
      "the envelope opens with the pipeline key: the same project key, the title in its fields")
cs = r2sync.ProjectStore(r2sync.FolderClient(out), "willtoon", U, J, ck)
ins = cs.pull_inputs(pipeline.PAGE_EXT, pipeline.UPLOAD_EXT)
check([n for n, _ in ins] == ["0001.png", "0002.jpg"] and [b for _, b in ins] == [open(p, "rb").read() for p in pics],
      "the pipeline's pull_inputs opens the uploads in the manifest's order, the bytes unchanged")


# ---- a whole start through pipeline.work with a stand-in session (no model): then `open` gives the results back
class StubSession:
    """The four Session calls a start makes; writes a project folder as the core would (made-up bytes)."""
    seen = {}

    def __init__(self, cfg_t):
        self.data = cfg_t["paths"]["data"]

    def dir(self, job):
        return os.path.join(self.data, job)

    def new(self, files, options, title, jid):
        StubSession.seen = {"files": files, "options": options, "title": title}
        d = self.dir(jid)
        for sub in ("src", "out"):
            os.makedirs(os.path.join(d, sub), exist_ok=True)
        for i, (_, b) in enumerate(files, 1):
            with open(os.path.join(d, "src", f"{i:03d}.png"), "wb") as f:
                f.write(b)
        self._job(jid, "queued")

    def _job(self, jid, state):
        with open(os.path.join(self.dir(jid), "job.json"), "w", encoding="utf-8") as f:
            json.dump({"id": jid, "title": StubSession.seen["title"], "state": state}, f)

    def run(self, jid):
        for i in (1, 2):
            with open(os.path.join(self.dir(jid), "out", f"{i:03d}.png"), "wb") as f:
                f.write(page_png(label=f"lettered {i}"))
        self._job(jid, "done")
        return {"state": "done"}

    def detail(self, jid):
        return {"id": jid, "state": "done", "pages": [{"name": "001", "done": True}, {"name": "002", "done": True}]}

    def close(self):
        pass


res = pipeline.work(task, (r2sync.FolderClient(out), "willtoon"), {"paths": {"data": os.path.join(root, "unused")}},
                    [PEM], session_factory=lambda cfg_t, user, on_event, log: StubSession(cfg_t), log=lambda *a: None,
                    mem_dir=os.path.join(root, "mem"), require_memory=False, build="abc123", guard=False, throttle=0.1)
check(res["ok"] and res["state"] == "done" and StubSession.seen["title"] == MARK
      and [n for n, _ in StubSession.seen["files"]] == ["0001.png", "0002.jpg"],
      f"pipeline.work runs the made task to done ({res.get('state')} {res.get('error_code')})")
CH = os.path.join(out, "willtoon", "ch", U, J)
got = os.path.join(root, "got")
os.makedirs(got)
code, so, se = tool("open", os.path.join(CH, "out", "001.png"), "out/001.png", os.path.join(got, "001.png"), "--key-file", key_file)
check(code == 0 and open(os.path.join(got, "001.png"), "rb").read() == page_png(label="lettered 1"),
      f"open out/001.png: the lettered page's bytes ({se.strip()[:200]})")
code, so, se = tool("open", os.path.join(CH, "out", "002.png"), f"ch/{U}/{J}/out/002.png", os.path.join(got, "002.png"),
                    "--key-file", key_file)
check(code == 0 and json.loads(so)["object"] == "out/002.png", "open takes the whole bucket key as the object name")
code, so, se = tool("open", os.path.join(CH, "job.json"), "job.json", os.path.join(got, "job.json"), "--key-file", key_file)
check(code == 0 and json.loads(so)["state"] == "done" and json.load(open(os.path.join(got, "job.json")))["title"] == MARK
      and MARK not in so, "open job.json: sealed, state done, the title only in the opened file (not printed)")
code, so, se = tool("open", os.path.join(CH, "detail.enc"), "detail.enc", os.path.join(got, "detail.json"), "--key-file", key_file)
check(code == 0 and len(json.load(open(os.path.join(got, "detail.json")))["pages"]) == 2, "open detail.enc: two pages")
code, so, se = tool("open", os.path.join(CH, "status.json"), "status.json", os.path.join(got, "status.json"), "--key-file", key_file)
st = json.loads(so)
check(code == 0 and st["clear"] and st["content"]["state"] == "done" and st["content"]["build"] == "abc123",
      "open status.json: clear, checked, state done")
code, so, se = tool("open", os.path.join(CH, "src", "001.png"), "src/001.png", os.path.join(got, "src1.png"), "--key-file", key_file)
check(code == 0 and open(os.path.join(got, "src1.png"), "rb").read() == open(pics[0], "rb").read(),
      "open src/001.png: the page as uploaded")

# ---- refusals
code, so, se = tool("open", os.path.join(CH, "out", "001.png"), "out/002.png", os.path.join(got, "wrong.png"), "--key-file", key_file)
check(code == 1 and "(auth)" in se and not os.path.exists(os.path.join(got, "wrong.png")),
      "open under the wrong object name: refused (auth), no file left")
code, so, se = tool("make", pics[0], out, "--user", U, "--job", J, "--pub", pub_file)
check(code == 1 and "already holds" in se, "make into a used out dir: refused (the key is never overwritten)")
bad_pub = os.path.join(root, "bad_pub.json")
with open(bad_pub, "w", encoding="utf-8") as f:
    json.dump({"kid": PUB2["kid"], "pub": PUB["pub"]}, f)
out2 = os.path.join(root, "out2")
code, so, se = tool("make", pics[0], out2, "--user", U, "--job", J, "--pub", bad_pub)
check(code == 1 and "bad_format" in se and not os.path.exists(os.path.join(out2, "project_key.json")),
      "a kid that does not match its key: refused before anything is written")
txt = os.path.join(root, "notes.txt")
open(txt, "w").close()
code, so, se = tool("make", txt, os.path.join(root, "out3"), "--user", U, "--job", J, "--pub", pub_file)
check(code == 1 and "not a page picture" in se, "a file that is no page picture: refused")
code, so, se = tool("make", pics[0], os.path.join(root, "out4"), "--user", "a/b", "--job", J, "--pub", pub_file)
check(code == 1 and "bad user id" in se, "a user id with a path part: refused")
code, so, se = tool("make", pics[0], os.path.join(root, "out5"), "--user", U, "--job", J, "--pub", pub_file,
                    "--t", str(int(time.time()) - 700))
old = json.load(open(os.path.join(root, "out5", "task.json"), encoding="utf-8"))
try:
    modal_app.check_start(old)
    refused = ""
except ValueError as e:
    refused = getattr(e, "code", "")
check(code == 0 and refused == "envelope_refused", "an envelope made more than 600 s before the start: refused at the start endpoint")

check.done()
