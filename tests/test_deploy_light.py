# SPDX-License-Identifier: AGPL-3.0-only
"""🪶 The light run (deploy/pipeline.py LIGHT_KEYS / light_kind / work(light=True),
deploy/modal_app.py LIGHT / spawn_target / Light, the Worker's lightOf): a page action (🙈 hide / show, 🗑 delete), the
style note alone or a change of the names list alone (`edits: []`) runs no model, so the Worker passes the page's clear mark `light: 1` and the Modal start sends the task to
a processor-only class; a free ↶ / ↷ (`move` 1, price list v2) gets the mark from the Worker itself and runs there too
(tests/test_deploy_free_undo_all.py checks its plan there). Checked, with a folder-backed store and the stand-ins
(tests/fake_worker, tests/fake_llm):
- check_task takes `light` only as the number 1 on an edit that holds nothing (no fix / extra / quote); anything else is
  bad_task. spawn_target: "light" for such a task, "gpu" for every other one and for all while LIGHT_RUN is off;
  check_start keeps the mark.
- work(light=True) runs a marked hide / show / style note / delete as the GPU class does (the same sealed results), with
  no model request and no process started; it refuses (bad_task, the project done as it was, status.json the only write,
  no project object fetched) a marked task of every other kind (line edits, a history step without the move mark or
  of a project not on price list v2, an added box, the lettering task, a multi-page edit, a redo), an unmarked task,
  and a marked one with a fix. The GPU class (light=False) runs a marked task too (the mark is a label).
- The light image is enough: a fresh process with every package of the GPU image that LIGHT_PIP leaves out made
  unimportable (and Pillow's optional defusedxml) runs the four light kinds and a free ↶ / ↷ (of a finished project,
  its named page fetched, and of one whose last run failed, fetched whole), starts no process, and imports no other
  outside package than LIGHT_PIP's (and their own dependencies).
- A store that refuses every call every other time (deploy/r2sync.py ProjectStore._ask): a start, a light edit, a 💾 Apply with
  its fix and a free ↶ / ↷ end as at a store that answers, each number counted once.
Made-up pages; no model, no GPU, no network.
Usage: <python> tests/test_deploy_light.py"""
import gc
import json
import os
import resource
import subprocess
import sys
import time
import weakref

REPO = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
sys.path.insert(0, REPO)

# the light container's package names (import names) and what the packages of LIGHT_PIP bring with them
PIP_IMPORT = {"torch": "torch", "torchvision": "torchvision", "aiohttp": "aiohttp", "pillow": "PIL", "libarchive-c": "libarchive",
              "numpy": "numpy", "transformers": "transformers", "safetensors": "safetensors", "rfdetr": "rfdetr",
              "supervision": "supervision", "onnxruntime": "onnxruntime", "opencv-python-headless": "cv2", "pyyaml": "yaml",
              "jaconv": "jaconv", "fugashi": "fugashi", "unidic-lite": "unidic_lite", "sentencepiece": "sentencepiece",
              "fonttools": "fontTools", "psd-tools": "psd_tools", "cryptography": "cryptography", "boto3": "boto3"}
LIGHT_DEPS = {"_cffi_backend", "cffi", "pycparser", "botocore", "s3transfer", "jmespath", "dateutil", "urllib3", "six"}
OWN = {"deploy", "transapp", "tests", "_virtualenv"}   # (_virtualenv: the development venv's own start-up helper)


def pip_name(spec):
    return spec.split("==")[0].split("[")[0].lower()


def waits_now(st):
    """What the clear status says of a project's price and pages."""
    return [st["state"], st["note_code"], st["error_code"], st["n_pages"], st["n_done"], {k: v for k, v in sorted(st["bx"].items())}]


# ---------------------------------------------------------------- the child: the light container's process, by its imports
if len(sys.argv) > 2 and sys.argv[1] == "--light-child":
    deny = set(json.loads(os.environ["LIGHT_DENY"]))

    class _Deny:
        """Every package the light image does not have: an ImportError, as in that image."""
        def find_spec(self, name, path=None, target=None):
            if name.split(".")[0] in deny:
                raise ImportError(f"{name}: not in the light image")
            return None

    sys.meta_path.insert(0, _Deny())
    started = []
    _orig = subprocess.Popen.__init__

    def _rec(self, args, *a, **kw):
        started.append(os.path.basename(str(args[0] if isinstance(args, (list, tuple)) else args)))
        return _orig(self, args, *a, **kw)

    subprocess.Popen.__init__ = _rec
    from deploy import crypt, pipeline, r2sync  # noqa: E402
    with open(sys.argv[2]) as f:
        S = json.load(f)
    cfg = S["cfg"]
    # as the hosted container: a managed translator whose server this image does not have (never started by a light kind)
    cfg["llm"].update({"mode": "managed", "server_bin": "/nonexistent/llama-server", "url": "http://127.0.0.1:9"})
    store = (r2sync.FolderClient(S["store"]), S["bucket"])
    ck = bytes.fromhex(S["ck"])
    keep, out = {}, []
    for label, fields in (("hide", {"page": "002", "page_action": "hide"}), ("show", {"page": "002", "page_action": "show"}),
                          ("style note", {"style_note": "made-up note"}),
                          ("names list", {"edits": [], "what": "names", "names": {"set": {"マドアップ": "Madeup"}}}),
                          ("delete", {"page": "003", "page_action": "delete", "confirm": True})):
        env = crypt.seal_task(S["pub"], ck, S["user"], S["job"], "edit", fields)
        tk = {"user": S["user"], "job": S["job"], "action": "edit", "envelope": env, "arrived": int(time.time()), "light": 1}
        a = time.time()
        res = pipeline.work(tk, store, cfg, [S["pem"]], keep=keep, mem_dir=S["mem"], require_memory=False, build="abc123",
                            log=lambda *x: None, light=True)
        out.append({"label": label, "ok": res.get("ok"), "code": res.get("error_code") or res.get("refused") or "",
                    "seconds": round(time.time() - a, 3)})
    # ↶ ↷ a free move (the Worker's light mark beside its move mark) of a project on price list v2: from its saved pages;
    # then of one whose last run failed (every page lettered: the Worker marks a move in any state), fetched whole
    for jk, ckk, ends in (("job2", "ck2", "done"), ("job3", "ck3", "failed")):
        ck2 = bytes.fromhex(S[ckk])
        for label, fields in (("undo", {"page": "001", "history": "undo"}), ("redo", {"page": "001", "history": "redo"})):
            env = crypt.seal_task(S["pub"], ck2, S["user"], S[jk], "edit", fields)
            tk = {"user": S["user"], "job": S[jk], "action": "edit", "envelope": env, "arrived": int(time.time()),
                  "light": 1, "move": 1, "bx": 2}
            a = time.time()
            res = pipeline.work(tk, store, cfg, [S["pem"]], keep=keep, mem_dir=S["mem"], require_memory=False,
                                build="abc123", log=lambda *x: None, light=True)
            out.append({"label": f"{label} ({ends})", "ok": res.get("state") == ends and not res.get("error_code")
                        and "trans/001.json" in (res.get("pushed") or []) and (res.get("pulled") or {}).get("lazy") is (ends == "done"),
                        "code": res.get("error_code") or res.get("refused") or "", "seconds": round(time.time() - a, 3)})
    # ... and the light kinds of a project that waits for the yes to its price (no page lettered): fetched whole, its price
    # counted anew
    ck4 = bytes.fromhex(S["ck4"])
    for label, fields in S["waits"]:
        env = crypt.seal_task(S["pub"], ck4, S["user"], S["job4"], "edit", fields)
        tk = {"user": S["user"], "job": S["job4"], "action": "edit", "envelope": env, "arrived": int(time.time()), "light": 1, "bx": 2, "own": 0}
        a = time.time()
        res = pipeline.work(tk, store, cfg, [S["pem"]], keep=keep, mem_dir=S["mem"], require_memory=False, build="abc123",
                            log=lambda *x: None, light=True)
        st = json.loads(store[0].get_object(Bucket=S["bucket"], Key=f"ch/{S['user']}/{S['job4']}/status.json")["Body"].read())
        out.append({"label": f"{label} (waiting)", "ok": res.get("ok") and st["state"] == "awaiting", "now": waits_now(st),
                    "code": res.get("error_code") or res.get("refused") or "", "seconds": round(time.time() - a, 3)})
    third = sorted({m.split(".")[0] for m, mod in list(sys.modules.items())
                    if mod is not None and any(s in (getattr(mod, "__file__", None) or "") for s in ("site-packages", "dist-packages"))}
                   - OWN)
    print("LIGHT-CHILD " + json.dumps({"runs": out, "third": third, "started": started,
                                       "rss_mb": round(resource.getrusage(resource.RUSAGE_SELF).ru_maxrss / 1024, 1)}))
    sys.exit(0)

from tests.fake_llm import Check, FakeLLM, make_cfg, page_png, tmp_root  # noqa: E402
from transapp import headless  # noqa: E402
from deploy import crypt, modal_app, pipeline, r2sync  # noqa: E402

check = Check()
root = tmp_root("deploy_light_")
fake = FakeLLM().start()
os.environ.pop("FAKE_WORKER_DELAY", None)
os.environ.pop("FAKE_WORKER_FAIL", None)
B = "bucket"
quiet = lambda *a: None   # noqa: E731
PEM, PUB = crypt.make_pipeline_keys()
CKS = {}
MEM = os.path.join(root, "mem")


class Refused(Exception):
    """The store's "not now" as the real client raises it."""
    response = {"Error": {"Code": "SlowDown"}, "ResponseMetadata": {"HTTPStatusCode": 503}}


class RecClient(r2sync.FolderClient):
    """The folder store, noting every write and read: (op, key)."""

    def __init__(self, path):
        super().__init__(path)
        self.log = []
        self.odd = None   # {(op, key): times asked}: every call is refused every other time, the first one too
        self.lost = None   # a key ending: that file does not come (a store that fails in the middle of a pull)

    def turn(self, op, key):
        if self.odd is not None:
            self.odd[op, key] = self.odd.get((op, key), 0) + 1
            if self.odd[op, key] % 2:
                raise Refused()

    def list_objects_v2(self, **kw):
        self.turn("list", kw.get("Prefix"))
        return super().list_objects_v2(**kw)

    def put_object(self, Bucket, Key, Body, ContentType=None, **kw):
        self.turn("put", Key)
        self.log.append(("put", Key))
        return super().put_object(Bucket, Key, Body, ContentType, **kw)

    def delete_object(self, Bucket, Key):
        self.turn("del", Key)
        self.log.append(("del", Key))
        return super().delete_object(Bucket, Key)

    def get_object(self, Bucket, Key, **kw):
        self.turn("get", Key)
        self.log.append(("get", Key))
        if self.lost and Key.endswith(self.lost):
            raise OSError("the store did not answer (test)")
        return super().get_object(Bucket, Key, **kw)

    def keys(self, prefix=""):
        return [o["Key"] for o in self.list_objects_v2(Bucket=B, Prefix=prefix, MaxKeys=100000)["Contents"]]

    def raw(self, key):
        return super().get_object(Bucket=B, Key=key)["Body"].read()


client = RecClient(os.path.join(root, "store"))
store = (client, B)
cfg = make_cfg(os.path.join(root, "container"), fake.url)
STARTED = []
_orig_popen = subprocess.Popen.__init__


def _rec_popen(self, args, *a, **kw):
    STARTED.append(os.path.basename(str(args[0] if isinstance(args, (list, tuple)) else args)))
    return _orig_popen(self, args, *a, **kw)


subprocess.Popen.__init__ = _rec_popen


def ojson(key):
    parts = key.split("/", 3)
    return json.loads(crypt.decrypt_bytes(CKS[parts[2]], client.raw(key), parts[2], parts[3]))


def task(user, job, action, fields=None, **extra):
    ck = CKS.setdefault(job, os.urandom(32))
    env = crypt.seal_task(PUB, ck, user, job, action, fields or {})
    out = {"user": user, "job": job, "action": action, "envelope": env, "arrived": int(time.time())}
    out.update(extra)
    return out


def session(cfg_t, user, on_event, log):
    return headless.Session(cfg_t, user=user, on_event=on_event, log=quiet)


def run(tk, light=False, factory=session, throttle=0.2):
    n0, r0, p0 = len(client.log), len(fake.requests), len(STARTED)
    res = pipeline.work(tk, store, cfg, [PEM], session_factory=factory, throttle=throttle, log=quiet, mem_dir=MEM,
                        require_memory=False, build="abc123", light=light)
    return res, client.log[n0:], len(fake.requests) - r0, STARTED[p0:]


def upload(user, job, n):
    ck = CKS.setdefault(job, os.urandom(32))
    man = {"v": 1, "title": "made-up project", "files": []}
    for i in range(1, n + 1):
        data, obj = page_png(label=str(i)), f"f{i:03d}"
        client.put_object(Bucket=B, Key=f"in/{user}/{job}/{obj}", Body=crypt.encrypt_bytes(ck, data, job, obj))
        man["files"].append({"obj": obj, "name": f"made-up page {i}.png", "size": len(data)})
    client.put_object(Bucket=B, Key=f"in/{user}/{job}/manifest", Body=crypt.encrypt_json(ck, man, job, "manifest"))


def status(ch):
    return json.loads(client.raw(ch + "status.json"))


def finished(user, job, n=3):
    upload(user, job, n)
    res, _, _, _ = run(task(user, job, "start", {"title": "made-up project"}, options={"src": "ja", "dst": "en"}))
    ch = f"ch/{user}/{job}/"
    check(res["ok"] and status(ch)["n_done"] == n, f"start {job[-6:]}: {n} pages lettered ({res.get('state')})")
    return ch


def boxed(user, job, n=2):
    """A project of price list v2 (its pages' saved states kept), read, confirmed and lettered, then a 💾 Apply on page
    001 with its fix (a step with its saved page)."""
    upload(user, job, n)
    ch = f"ch/{user}/{job}/"
    run(task(user, job, "start", {"title": ""}, bx=2, options={"src": "ja", "dst": "en"}))
    q = status(ch)["bx"]
    run(task(user, job, "continue", {"quote_ok": {"n": q["q"]["app"], "a": q["qa"]["app"]}}, bx=2,
             quote={"n": q["q"]["app"], "a": q["qa"]["app"], "credits": q.get("credits", 0)}))
    res, _, _, _ = run(task(user, job, "edit", {"page": "001", "units": [{"id": 1, "tr": "made-up apply"}],
                                                "fix_ok": {"p": 1, "b": 2}}, bx=2, fix={"p": 1, "b": 2, "credits": 47}))
    check(res["ok"] and status(ch)["state"] == "done", f"{job[-6:]}: price list v2, lettered, one Apply ({res.get('error_code')})")
    return ch


def refused_task(tk):
    try:
        pipeline.check_task(tk)
    except pipeline.TaskError as e:
        return e.code
    return None


U, J = "u-1", "20261212-060000_light"
CH = f"ch/{U}/{J}/"

# ---- check_task: the mark
finished(U, J)
t_ok = pipeline.check_task(task(U, J, "edit", {"page": "002", "page_action": "hide"}, light=1))
check(t_ok.get("light") == 1 and "light" not in pipeline.check_task(task(U, J, "edit", {"page": "002", "page_action": "hide"})),
      "check_task: light 1 on an edit passes on; without it, no mark")
for extra, why in (({"light": 2}, "light 2"), ({"light": "1"}, "light as a text"), ({"light": True}, "light true"),
                   ({"light": 0}, "light 0"), ({"light": [1]}, "light as a list"),
                   ({"light": 1, "fix": {"p": 1, "b": 0, "credits": 43}}, "with a fix"),
                   ({"light": 1, "extra": {"n": 1, "credits": 2}}, "with an extra")):
    check(refused_task(task(U, J, "edit", {"page": "002", "page_action": "hide"}, **extra)) in ("bad_task", "bad_fix", "bad_extra"),
          f"check_task refuses a mark {why}")
for action, fields in (("start", {"title": "made-up"}), ("continue", {}), ("redo", {"page": "002", "what": "translate"})):
    check(refused_task(task(U, J, action, fields, light=1)) == "bad_task", f"check_task: a mark on a {action} is bad_task")
check(set(pipeline.LIGHT_KEYS) == {"page_action", "style_note"} and not set(pipeline.LIGHT_KEYS) & {"light"}
      and "light" not in pipeline.PLAIN_FIELDS, "LIGHT_KEYS = page action, style note; the mark itself is a clear label")

# ---- modal_app: the route, and the light class's settings
check(modal_app.spawn_target({"action": "edit", "light": 1}) == "light"
      and modal_app.spawn_target({"action": "edit"}) == "gpu"
      and modal_app.spawn_target({"action": "continue", "light": 1}) == "gpu"
      and modal_app.spawn_target({"action": "edit", "light": True}) == "gpu"
      and modal_app.spawn_target({"action": "edit", "light": 1}, on=False) == "gpu",
      "spawn_target: light only for a marked edit, gpu for everything else and for all while it is off")
now = int(time.time())
cs = modal_app.check_start(task(U, J, "edit", {"page": "002", "page_action": "hide"}, light=1, arrived=None), now=now)
check(cs["light"] == 1 and cs["arrived"] == now and modal_app.spawn_target(cs) == "light", "check_start keeps the mark: light")
try:
    modal_app.check_start(task(U, J, "redo", {"page": "002", "what": "translate"}, light=1, arrived=None), now=now)
    bad_start = False
except ValueError as e:
    bad_start = getattr(e, "code", "") == "bad_task"
check(bad_start, "check_start: a marked redo is a 400 (bad_task) at the endpoint, nothing spawned")
L = modal_app.LIGHT
check(L["max_containers"] >= 1 and "gpu" not in L and L["memory"] >= 2048 and L["cpu"] <= 2.0
      and modal_app.GPU["max_containers"] == 5,
      f"LIGHT: no card, {L['cpu']} core(s), {L['memory']} MiB; the GPU class's max_containers is 5 (2026-12-17; it was 1)")
# Modal's Starter plan: 10 GPUs at once per workspace (modal.com/pricing, read 2026-12-17); gpu_check's container and any
# other app of the workspace count into them, so the GPU class keeps room below that
check(L["max_containers"] == 8, f"LIGHT max_containers {L['max_containers']}: openings of project files beside the page actions")
check(1 <= modal_app.GPU["max_containers"] < 10, f"GPU max_containers {modal_app.GPU['max_containers']}: below the Starter plan's 10 GPUs")
light_pkgs = {pip_name(p) for p in modal_app.LIGHT_PIP}
gpu_pkgs = {pip_name(p) for p in modal_app.WORKER_PIP + modal_app.TORCH_PIP}
check(light_pkgs <= gpu_pkgs and {PIP_IMPORT[p] for p in light_pkgs} == set(modal_app.LIGHT_IMPORTS)
      and not {"torch", "torchvision", "onnxruntime", "transformers", "opencv-python-headless"} & light_pkgs,
      f"LIGHT_PIP: the GPU image's own versions of {sorted(light_pkgs)}, no torch / onnxruntime / transformers / cv2")
check(all(pip_name(p) in PIP_IMPORT for p in modal_app.WORKER_PIP + modal_app.TORCH_PIP),
      "every package of the GPU image has its import name here (a new one must be named for the light image's check)")
for p in [p for p in modal_app.LIGHT_PIP]:
    vers = {pip_name(q): q for q in modal_app.WORKER_PIP}
    check(vers.get(pip_name(p)) == p, f"{p}: the GPU image's version")

# ---- work(light=True): the four light kinds, as the GPU class runs them
out0 = {k: client.raw(k) for k in client.keys(CH + "out/")}
res, log, asked, procs = run(task(U, J, "edit", {"page": "002", "page_action": "hide"}, light=1), light=True)
job = ojson(CH + "job.json")
check(res["ok"] and job["hidden"] == ["002"] and ojson(CH + "detail.enc")["hidden_pages"] == 1,
      f"light hide: page 002 hidden ({res.get('error_code')})")
check(asked == 0 and procs == [] and {k: client.raw(k) for k in client.keys(CH + "out/")} == out0,
      f"light hide: no model request ({asked}), no process ({procs}), nothing lettered")
res, log, asked, procs = run(task(U, J, "edit", {"page": "002", "page_action": "show"}, light=1), light=True)
check(res["ok"] and ojson(CH + "job.json")["hidden"] == [] and asked == 0 and procs == [], "light show: page 002 shown again")
res, log, asked, procs = run(task(U, J, "edit", {"style_note": "made-up note: short lines"}, light=1), light=True)
check(res["ok"] and (ojson(CH + "job.json").get("options") or {}).get("style_note") == "made-up note: short lines"
      and asked == 0 and procs == [], f"light style note: in the sealed job.json ({res.get('error_code')})")

pics = {k: client.raw(k) for k in client.keys(CH) if "/out/" in k or "/trans/" in k or "/hist/" in k}
res, log, asked, procs = run(task(U, J, "edit", {"edits": [], "what": "names", "names": {"set": {"マドアップ": "Madeup"}}}, light=1), light=True)
job = ojson(CH + "job.json")
check(res["ok"] and "Madeup" in json.dumps([job.get("names"), job.get("glossary")], ensure_ascii=False) and asked == 0 and procs == []
      and {k: client.raw(k) for k in client.keys(CH) if "/out/" in k or "/trans/" in k or "/hist/" in k} == pics,
      f"light names list: a name no line uses is in the sealed job.json, no page touched ({res.get('error_code')})")
res, log, asked, procs = run(task(U, J, "edit", {"edits": [], "what": "names", "names": {"set": {"マドアップ": None}}, "who": "agent"},
                                  light=1), light=True)
job = ojson(CH + "job.json")
check(res["ok"] and "Madeup" not in json.dumps([job.get("names"), job.get("glossary")], ensure_ascii=False) and asked == 0 and procs == [],
      f"light names list: \"Not a name\" ({res.get('error_code')})")

# ---- refusals in the light container: bad_task, the project done as it was, status.json only, nothing fetched


def kept_light(tk, why, code="bad_task", light=True):
    action = tk["action"]
    before = {k: client.raw(k) for k in client.keys(CH) if k != CH + "status.json"}
    res, log, asked, procs = run(tk, light=light)
    st = status(CH)
    same = {k: client.raw(k) for k in client.keys(CH) if k != CH + "status.json"} == before \
        and {k for op, k in log if op in ("put", "del")} == {CH + "status.json"}
    gets = [k for op, k in log if op == "get" and k.startswith(CH) and not k.endswith(("status.json", "detail.enc"))]
    ok = res["state"] == "done" and res["error_code"] == code and st["state"] == "done" and st["error_code"] == code \
        and st["note_code"] == action + "_failed" and same and not gets and asked == 0 and procs == []
    check(ok, f"light container, {why}: refused ({res.get('error_code')}), the project done as it was, status.json only,"
          f" nothing fetched ({len(gets)})")


kept_light(task(U, J, "edit", {"page": "001", "units": [{"id": 1, "tr": "made-up"}]}, light=1), "a marked line edit")
kept_light(task(U, J, "edit", {"page": "001", "history": "undo"}, light=1), "a marked history step")
kept_light(task(U, J, "edit", {"page": "001", "history": "undo"}, light=1, move=1),
           "a marked free move of a project that is not on price list v2")
kept_light(task(U, J, "edit", {"page": "001", "addbox": {"box": [10, 10, 200, 120], "tr": "made-up"}}, light=1),
           "a marked added box")
kept_light(task(U, J, "edit", {"letter": {"pages": [{"page": "001", "lines": [{"id": 1, "tr": "made-up"}]}]}, "who": "agent"},
                light=1), "a marked lettering task")
kept_light(task(U, J, "edit", {"edits": [{"page": "001", "units": [{"id": 1, "tr": "made-up"}]}], "what": "replace"}, light=1),
           "a marked multi-page edit")
kept_light(task(U, J, "edit", {"edits": [{"page": "001", "units": [{"id": 1, "tr": "made-up"}]}], "what": "names",
                               "names": {"set": {"マドアップ": "Madeup"}}}, light=1),
           "a marked change of a name that also changes a page's lines")
kept_light(task(U, J, "edit", {"edits": [], "what": "names", "names": {"set": {"マドアップ": "Madeup"}}, "fix_ok": {"p": 0, "b": 0}}, light=1),
           "a marked names list with a sealed fix_ok")
kept_light(task(U, J, "edit", {"edits": [], "what": "names", "names": {"set": {"マドアップ": "Madeup"}}}), "an unmarked names list")
kept_light(task(U, J, "edit", {"page": "002", "page_action": "hide"}), "an unmarked page action")
kept_light(task(U, J, "edit", {"page": "002", "page_action": "hide", "fix_ok": {"p": 1, "b": 0}}, light=1),
           "a marked page action with a sealed fix_ok")
kept_light(task(U, J, "edit", {"page": "002", "page_action": "hide"}, light=1, fix={"p": 1, "b": 0, "credits": 43}),
           "a marked page action with a clear fix")
kept_light(task(U, J, "redo", {"page": "002", "what": "translate"}, light=1), "a marked redo")

# ---- the GPU class runs a marked task too (the mark is a label); then the light delete
res, log, asked, procs = run(task(U, J, "edit", {"page": "002", "page_action": "hide"}, light=1), light=False)
check(res["ok"] and ojson(CH + "job.json")["hidden"] == ["002"], "the GPU class (light=False) runs a marked hide")
res, log, asked, procs = run(task(U, J, "edit", {"page": "003", "page_action": "delete", "confirm": True}, light=1), light=True)
check(res["ok"] and [p["name"] for p in ojson(CH + "detail.enc")["pages"]] == ["001", "002"]
      and not [k for k in client.keys(CH) if "/003" in k[len(CH):] or k[len(CH):].startswith(("src/003", "out/003"))]
      and status(CH)["n_pages"] == 2 and asked == 0 and procs == [],
      "light delete: page 003 and its objects gone, the project keeps 001 and 002")

# ---- the production session factory (keep = {}, as Light.setup) in this process: no process, no model
J2 = "20261212-060500_light2"
CH2 = finished(U, J2)
p0 = len(STARTED)
res = pipeline.work(task(U, J2, "edit", {"page": "001", "page_action": "hide"}, light=1), store,
                    {**cfg, "llm": {**cfg["llm"], "mode": "managed", "server_bin": "/nonexistent/llama-server"}},
                    [PEM], keep={}, throttle=0.2, log=quiet, mem_dir=MEM, require_memory=False, build="abc123", light=True)
check(res["ok"] and ojson(CH2 + "job.json")["hidden"] == ["001"] and STARTED[p0:] == [],
      f"the production factory (keep {{}}, a managed translator whose server is not there): hide runs, no process ({res.get('error_code')})")

# ---- the light image is enough: a fresh process without the GPU image's other packages
J3 = "20261212-061000_light3"
finished(U, J3, 4)
J4 = "20261212-061500_light4"
CH4 = boxed(U, J4)
lines4, f4 = ojson(CH4 + "trans/001.json")["units"]["1"]["tr"], status(CH4)["bx"].get("fix")
# (two that wait for the yes to their price, made alike: the light child changes the first, the GPU class the second)
J6W, J7W = "20261212-061700_light6", "20261212-061800_light7"
WAITS = [["hide", {"page": "002", "page_action": "hide"}], ["show", {"page": "002", "page_action": "show"}],
         ["style note", {"style_note": "made-up note"}], ["names list", {"edits": [], "what": "names", "names": {"set": {"マドアップ": "Madeup"}}}],
         ["hide", {"page": "001", "page_action": "hide"}], ["delete", {"page": "003", "page_action": "delete", "confirm": True}]]
for j in (J6W, J7W):
    upload(U, j, 4)
    run(task(U, j, "start", {"title": ""}, bx=2, options={"src": "ja", "dst": "en"}))
CH6W, CH7W = f"ch/{U}/{J6W}/", f"ch/{U}/{J7W}/"
check(waits_now(status(CH6W)) == waits_now(status(CH7W)) and status(CH6W)["state"] == "awaiting" and status(CH6W)["n_done"] == 0
      and status(CH6W)["bx"]["q"]["app"] > 0, f"two projects wait for the yes to the same price ({waits_now(status(CH6W))})")
J5 = "20261212-061600_light5"   # (the same, its last run ended failed after every page was lettered)
CH5 = boxed(U, J5)
job5 = ojson(CH5 + "job.json")
job5["state"] = "failed"
client.put_object(Bucket=B, Key=CH5 + "job.json", Body=crypt.encrypt_json(CKS[J5], job5, J5, "job.json"))
st5 = status(CH5)
st5.update(state="failed", error_code="failed")
client.put_object(Bucket=B, Key=CH5 + "status.json", Body=json.dumps(st5).encode("utf-8"))
lines5, f5 = ojson(CH5 + "trans/001.json")["units"]["1"]["tr"], st5["bx"].get("fix")
setup = os.path.join(root, "light_child.json")
with open(setup, "w") as f:
    json.dump({"pem": PEM, "pub": PUB, "ck": CKS[J3].hex(), "user": U, "job": J3, "bucket": B, "ck2": CKS[J4].hex(),
               "job2": J4, "ck3": CKS[J5].hex(), "job3": J5, "ck4": CKS[J6W].hex(), "job4": J6W, "waits": WAITS,
               "store": os.path.join(root, "store"),
               "mem": os.path.join(root, "mem_child"), "cfg": cfg}, f)
deny = sorted({PIP_IMPORT[p] for p in gpu_pkgs - light_pkgs} | {"defusedxml"})
env = {**os.environ, "LIGHT_DENY": json.dumps(deny), "CUDA_VISIBLE_DEVICES": ""}
r = subprocess.run([sys.executable, "-B", os.path.abspath(__file__), "--light-child", setup], capture_output=True, text=True,
                   timeout=600, env=env)
line = next((x for x in r.stdout.splitlines() if x.startswith("LIGHT-CHILD ")), None)
got = json.loads(line[len("LIGHT-CHILD "):]) if line else {}
runs = got.get("runs") or []
print("light child:", json.dumps(got)[:900] if got else (r.stdout[-600:] + r.stderr[-1200:]))
check(len(runs) == 9 + len(WAITS) and all(x["ok"] for x in runs),
      f"a fresh process without {len(deny)} packages of the GPU image runs hide / show / style note / delete and a free "
      f"↶ / ↷, of a finished project (its named page fetched) and of one whose last run failed (fetched whole) "
      f"({[(x['label'], x['code']) for x in runs]})")
check(ojson(CH4 + "trans/001.json")["units"]["1"]["tr"] == lines4 and status(CH4)["bx"].get("fix") == f4
      and status(CH4)["state"] == "done" and ojson(CH5 + "trans/001.json")["units"]["1"]["tr"] == lines5
      and status(CH5)["bx"].get("fix") == f5 and status(CH5)["state"] == "failed",
      "... the free ↶ / ↷ there: the page as it was after both, nothing counted, each project's state kept")
# ... the waiting one: after each change the price and the counts the GPU class says for its twin, nothing lettered; and the yes
# to that price afterwards letters the pages that are left, for that price
twin = []
for label, fields in WAITS:
    run(task(U, J7W, "edit", fields, bx=2, own=0))
    twin.append(waits_now(status(CH7W)))
said = [x["now"] for x in runs if x["label"].endswith("(waiting)")]
check(said == json.loads(json.dumps(twin)) and len({json.dumps(x) for x in said}) > 2,
      f"... of a project that waits for the yes to its price: the same price after each change as on the GPU class ({said} / {twin})")
check(not [k for k in client.keys(CH6W) if "/out/" in k or "/trans/" in k] and ojson(CH6W + "job.json")["hidden"] == ["001"]
      and not [k for k in client.keys(CH6W) if "003" in k.split("/")[-1]], "... no page lettered, page 001 hidden, page 003 and its files gone")
ends = []
for j, ch in ((J6W, CH6W), (J7W, CH7W)):
    q = status(ch)["bx"]
    res, _, _, _ = run(task(U, j, "continue", {"quote_ok": {"n": q["q"]["app"], "a": q["qa"]["app"]}}, bx=2,
                            quote={"n": q["q"]["app"], "a": q["qa"]["app"], "credits": q.get("credits", 0)}))
    ends.append([res["ok"], res["state"], sorted(k.split("/")[-1] for k in client.keys(ch + "out/") if k.endswith(".png")), waits_now(status(ch))])
check(ends[0] == ends[1] and ends[0][:3] == [True, "done", ["002.png", "004.png"]], f"... and the yes afterwards letters the two pages left, both alike ({ends})")
# ---- a free ↶ asks the store for no more than it needs, and a file that does not come changes nothing
before = {k: client.raw(k) for k in client.keys(CH4) if k != CH4 + "status.json"}
client.lost = "/hist/002.json"
res, log, asked, procs = run(task(U, J4, "edit", {"page": "001", "history": "undo"}, light=1, move=1, bx=2), light=True, throttle=60)
client.lost = None
check(not res["ok"] and res["state"] == "done" and status(CH4)["state"] == "done" and status(CH4)["error_code"] == res["error_code"] != ""
      and {k: client.raw(k) for k in client.keys(CH4) if k != CH4 + "status.json"} == before
      and {k for op, k in log if op != "get"} == {CH4 + "status.json"} and not [x for x in os.listdir(MEM) if x.startswith("task-")],
      f"a file of another page does not come: the free ↶ is refused ({res['error_code']}), the project as it was, no folder left")
res, log, asked, procs = run(task(U, J4, "edit", {"page": "001", "history": "undo"}, light=1, move=1, bx=2), light=True, throttle=60)
writes = [k for op, k in log if op == "put" and k == CH4 + "status.json"]
check(res["ok"] and len(writes) == 2 and ojson(CH4 + "trans/001.json")["units"]["1"]["tr"] != lines4,
      f"sent again it goes; its status is written as it opens and as it ends ({len(writes)} times)")
res, _, _, _ = run(task(U, J4, "edit", {"page": "001", "history": "redo"}, light=1, move=1, bx=2), light=True)
check(res["ok"] and ojson(CH4 + "trans/001.json")["units"]["1"]["tr"] == lines4, "... and ↷ brings the page back")
# ---- a waiting light container holds nothing of the task before: its objects are gone when _work returns


class Held:
    pass


def held(*a, **k):
    h = Held()
    h.me, h.words = h, "a line of the project"   # (objects that point at each other, as a run and its session do)
    left.append(weakref.ref(h))
    return {"ok": True}


left, real = [], pipeline.work
pipeline.work = held
gc.disable()
try:
    ended = modal_app._work(cfg, store, [PEM], {}, {}, light=True)
finally:
    gc.enable()
    pipeline.work = real
check(ended == {"ok": True} and [r() for r in left] == [None], "a light task's objects are gone from memory when it has ended")
allowed = set(modal_app.LIGHT_IMPORTS) | LIGHT_DEPS
check(got.get("started") == [] and set(got.get("third") or ["?"]) <= allowed,
      f"... starts no process ({got.get('started')}) and imports no outside package but the light image's ({got.get('third')})")
check(0 < got.get("rss_mb", 0) < modal_app.LIGHT["memory"] / 4,
      f"... peak {got.get('rss_mb')} MB, well inside the light container's {modal_app.LIGHT['memory']} MiB")

# ---- a store that refuses every call every other time: the same tasks, the same ends
J6 = "20261212-062000_light6"
CKS[J6] = CKS[J4]
upload(U, J6, 2)
CH6 = f"ch/{U}/{J6}/"
real_again, r2sync.AGAIN = r2sync.AGAIN, (0.05, 0.05, 0.05)


def odd(tk, light=False):
    """-> (the task's answer, the keys it wrote or removed more than once but for those it writes as it goes, the refusals)"""
    client.odd = {}
    try:
        res, log, _, _ = run(tk, light=light)
        n = sum((k + 1) // 2 for k in client.odd.values())
    finally:
        client.odd = None
    again = [k for op, k in set(log) if op != "get" and log.count((op, k)) > 1 and not k.endswith(("/status.json", "/job.json", "/detail.enc", "/bill.json"))]
    return res, again, n


ends = [odd(task(U, J6, "start", {"title": ""}, bx=2, options={"src": "ja", "dst": "en"}))]
q = status(CH6)["bx"]
ends.append(odd(task(U, J6, "continue", {"quote_ok": {"n": q["q"]["app"], "a": q["qa"]["app"]}}, bx=2, quote={"n": q["q"]["app"], "a": q["qa"]["app"], "credits": q.get("credits", 0)})))
ends.append(odd(task(U, J6, "edit", {"page": "001", "units": [{"id": 1, "tr": "made-up apply"}], "fix_ok": {"p": 1, "b": 2}}, bx=2, fix={"p": 1, "b": 2, "credits": 47})))
bx6, lines6 = status(CH6)["bx"], ojson(CH6 + "trans/001.json")["units"]["1"]["tr"]
for h in ("undo", "redo"):
    ends.append(odd(task(U, J6, "edit", {"page": "001", "history": h}, light=1, move=1, bx=2), light=True))
ends.append(odd(task(U, J6, "edit", {"page": "002", "page_action": "hide"}, light=1), light=True))
r2sync.AGAIN = real_again
check(all(r["ok"] and not r["error_code"] and n > 5 for r, _, n in ends) and status(CH6)["state"] == "done", f"a start, its confirm, a 💾 Apply, a free ↶, ↷ and a hidden page go through ({[(r['state'], r['error_code'], n) for r, _, n in ends]})")
check(not any(a for _, a, _ in ends) and lines6 == "made-up apply" == ojson(CH6 + "trans/001.json")["units"]["1"]["tr"], f"... no page's file taken twice, the page as it was after both ({[a for _, a, _ in ends if a]})")
check({k: bx6.get(k) for k in ("q", "qa", "ok", "oka", "a", "fix")} == {k: status(CH4)["bx"].get(k) for k in ("q", "qa", "ok", "oka", "a", "fix")} and bx6.get("fix"),
      f"... every number as at a store that answers ({bx6})")

fake.stop()
check.done()
