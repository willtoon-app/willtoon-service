# SPDX-License-Identifier: AGPL-3.0-only
"""A task that is out of date runs nothing and writes nothing.
A container that is taken away is started again with the same task, and a task can wait for a card longer than the person
does. Such a task wrote its end over the project's status.json; the Worker took that for the end of the task it held
credits for and gave them back, and the newer task (or the same one, run again) lettered everything unpaid. Since the
fix every status.json says whose it is (`task`: the task's mark and when it arrived), and a task that waited too long,
finds its own end, is in the record's list of ended tasks or finds the status of a task that arrived later leaves the
store alone.
Checked with made-up projects: late while a newer task waits / works / the project is deleted; delivered again at once
into a project deleted meanwhile (every action), and what such a project looks like and what not; interrupted (while its
uploads or its project are fetched, while reading, while lettering) and delivered again, also while a newer task works;
a hard cut, delivered again at once (it goes on, as before) and after 31 minutes; two tasks within the same moments;
a cut between the record and the status; a status without `task` (an older pipeline's). No model, no GPU, no network."""
import json
import os
import signal
import sys
import threading
import time

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..")))
from tests.fake_llm import Check, FakeLLM, make_cfg, page_png, tmp_root  # noqa: E402
from transapp import headless  # noqa: E402
from transapp import jobs as core_jobs  # noqa: E402
from deploy import crypt, pipeline, r2sync, verify_stored  # noqa: E402
from tests import status_seen  # noqa: E402

status_seen.install()   # (every status.json written is checked by verify_stored at the end)

check = Check()
root = tmp_root("deploy_mark_")
fake = FakeLLM().start()
for k in ("FAKE_WORKER_DELAY", "FAKE_WORKER_FAIL", "FAKE_WORKER_HOLD"):
    os.environ.pop(k, None)
B, U = "bucket", "u-1"
OPTS = {"src": "ja", "dst": "en"}
quiet = lambda *a: None   # noqa: E731
PEM, PUB = crypt.make_pipeline_keys()
CKS, WRITES = {}, []
N = 4
seq = [0]


class Gone(BaseException):
    """The container is gone: nothing after it runs, nothing more reaches the store."""


class Client(r2sync.FolderClient):
    dead = False
    cut_get = None    # (text in the key, what is raised): once
    cut_out = None    # what happens to the container once two lettered pictures of the run are in the store
    outs = 0

    def get_object(self, **kw):
        if self.dead:
            raise Gone()
        cut = self.cut_get
        if cut and cut[0] in kw["Key"]:
            self.cut_get = None
            raise cut[1]()
        return super().get_object(**kw)

    def put_object(self, **kw):
        if self.dead:
            raise Gone()
        WRITES.append((kw["Key"], kw["Body"]))
        r = super().put_object(**kw)
        if self.cut_out and "/out/" in kw["Key"] and kw["Key"].endswith(".png"):
            self.outs += 1
            if self.outs == 2:
                self.dead = self.cut_out is Gone
                os.kill(os.getpid(), signal.SIGINT)   # (what a container that is taken away gets)
        return r

    def delete_object(self, **kw):
        if self.dead:
            raise Gone()
        WRITES.append((kw["Key"], None))
        return super().delete_object(**kw)

    def delete_objects(self, **kw):
        if self.dead:
            raise Gone()
        WRITES.append((str(kw.get("Delete")), None))
        return super().delete_objects(**kw)


# (a store call of a helper thread after the container is gone)
threading.excepthook = lambda a: None if issubclass(a.exc_type, Gone) else sys.__excepthook__(a.exc_type, a.exc_value, a.exc_traceback)
client = Client(os.path.join(root, "store"))
cfg = make_cfg(os.path.join(root, "container"), fake.url)


def factory(cfg_t, user, on_event, log):
    return headless.Session(cfg_t, user=user, on_event=on_event, log=quiet)


def task(job, action, fields=None, **extra):
    ck = CKS.setdefault(job, os.urandom(32))
    env = crypt.seal_task(PUB, ck, U, job, action, fields or {}, None)
    return {"user": U, "job": job, "action": action, "envelope": env, "arrived": int(time.time()), "bx": 1, **extra}


def run(tk):
    """-> (the result, or the name of what ended the run; the keys written)"""
    del WRITES[:]
    try:
        res = pipeline.work(tk, (client, B), cfg, [PEM], session_factory=factory, throttle=0.05, log=quiet,
                            mem_dir=os.path.join(root, "mem"), require_memory=False, build="abc123")
    except BaseException as e:   # noqa: BLE001
        res = {"raised": type(e).__name__}
    client.dead, client.cut_get, client.cut_out, client.outs = False, None, None, 0
    return res, [k for k, _ in WRITES]


def keys(ch):
    listed = client.list_objects_v2(Bucket=B, Prefix=ch).get("Contents") or []
    return sorted(o["Key"] for o in listed)


def raw(key):
    return client.get_object(Bucket=B, Key=key)["Body"].read()


def everything(ch):
    return {k: raw(k) for k in keys(ch)}


def status(ch):
    return json.loads(raw(ch + "status.json"))


def set_status(ch, body):
    client.put_object(Bucket=B, Key=ch + "status.json", Body=body if isinstance(body, bytes) else json.dumps(body).encode())


def pictures(ch):
    return [k[len(ch) + 4:-4] for k in keys(ch) if k.startswith(ch + "out/") and k.endswith(".png")]


def new_id():
    seq[0] += 1
    return f"20261224-01{seq[0]:02d}00_abcdef"


def upload(job, n=N):
    ck = CKS.setdefault(job, os.urandom(32))
    man = {"v": 1, "title": "made-up project", "files": []}
    for i in range(1, n + 1):
        obj, data = f"f{i:03d}", page_png(label=str(i))
        client.put_object(Bucket=B, Key=f"in/{U}/{job}/{obj}", Body=crypt.encrypt_bytes(ck, data, job, obj))
        man["files"].append({"obj": obj, "name": f"made-up page {i}.png", "size": len(data)})
    client.put_object(Bucket=B, Key=f"in/{U}/{job}/manifest", Body=crypt.encrypt_json(ck, man, job, "manifest"))


def waiting():
    """A project read and waiting for its quote -> (its folder, the task of its confirm, the boxes)"""
    job = new_id()
    upload(job)
    run(task(job, "start", {"title": "made-up"}, options=OPTS))
    ch = f"ch/{U}/{job}/"
    q = status(ch)["bx"]["q"]["app"]
    return ch, task(job, "continue", {"quote_ok": {"n": q, "a": 0}}, quote={"n": q, "a": 0, "credits": q}), q


def job_of(ch):
    return ch.split("/")[2]


worker0 = core_jobs.Jobs._worker


def cut_reading(tk):
    """Run a task that is interrupted at its reading."""
    def at(self, jid, c, pages, state, **kw):
        if c == "detect":
            raise KeyboardInterrupt()
        return worker0(self, jid, c, pages, state, **kw)
    core_jobs.Jobs._worker = at
    try:
        return run(tk)
    finally:
        core_jobs.Jobs._worker = worker0


def cut_lettering(tk, what):
    """Run a task whose container is taken away while it letters: KeyboardInterrupt = it still writes its end; Gone =
    it writes nothing more."""
    os.environ["FAKE_WORKER_DELAY"] = "0.3"
    client.cut_out = what
    try:
        return run(tk)
    finally:
        os.environ.pop("FAKE_WORKER_DELAY", None)


def still(ch, tk, what, code="outdated"):
    """The task runs nothing and leaves every object of the project as it is, its status.json too."""
    before, asked = everything(ch), len(fake.requests)
    res, log = run(tk)
    check(log == [] and everything(ch) == before and len(fake.requests) == asked and res.get("refused") == code,
          f"{what}: nothing run, nothing written ({res.get('raised') or res.get('refused')}, {sorted({k[len(ch):] for k in log})})")
    return res


mark = lambda tk: pipeline._task_mark(tk["envelope"])   # noqa: E731
whose = lambda ch: (status(ch).get("task") or {}).get("m")   # noqa: E731
LATER = getattr(pipeline, "LATER", 2)
LATE = pipeline.MAX_WAIT + 60

# ---- every status says whose it is
ch, tk, q = waiting()
_, _ = run(tk)
own = [json.loads(b) for k, b in WRITES if k == ch + "status.json"]
check(len(own) >= 3 and all(s.get("task") == {"m": mark(tk), "at": tk["arrived"]} for s in own),
      f"every status.json of a task, from its opening write to its end, has its mark and its arrival ({own[-1].get('task')})")
check([s.get("open") for s in own[-2:]] == [1, None] and own[-1]["state"] == "done" and own[-1]["bx"]["n"]["app"] == q,
      "... the last one is its end, every box lettered")
good = {k: own[-1][k] for k in own[-1]}
bad = [t for t in ({"m": "x" * 24, "at": 5}, {"m": "a" * 23, "at": 5}, {"m": "a" * 24}, {"m": "a" * 24, "at": 0},
                   {"m": "a" * 24, "at": 5.0}, {"m": "a" * 24, "at": True}, {"m": "a" * 24, "at": 5, "who": 1}, "a" * 24, None)]
taken = []
for t in bad:
    try:
        r2sync.check_status({**good, "task": t})
        taken.append(t)
    except ValueError:
        pass
check(taken == [] and r2sync.check_status(good) == good, f"check_status takes a mark of 24 hex digits and a time, nothing else ({taken})")
passed = [t for t in bad if t != bad[3] and not verify_stored.clear_problem("ch", "status.json", {**good, "task": t})]
check(passed == [] and verify_stored.clear_problem("ch", "status.json", good) == "", f"... and so does verify_stored ({passed})")

# ---- the story of the wait: A waits for a card; after 35 minutes the person confirms again (B); A gets its card first
ch, a, q = waiting()
rest = status(ch)
still(ch, {**a, "arrived": a["arrived"] - LATE}, "too late, the newer task waits and has written nothing", "queue_timeout")
check(status(ch) == rest, "... the project still waits for its quote, as the Worker saw it when it took the new confirm")
b = task(job_of(ch), "continue", {"quote_ok": {"n": q, "a": 0}}, quote={"n": q, "a": 0, "credits": q})
res, _ = run(b)
b_open = next(body for k, body in WRITES if k == ch + "status.json" and json.loads(body).get("open") == 1)
check(res.get("state") == "done" and status(ch)["bx"]["n"]["app"] == q and len(pictures(ch)) == N, "the newer task letters everything")
still(ch, {**a, "arrived": a["arrived"] - LATE}, "too late, the newer one has ended", "queue_timeout")
set_status(ch, b_open)
still(ch, {**a, "arrived": a["arrived"] - LATE}, "too late, the newer one works", "queue_timeout")
tk = task(job_of(ch), "edit", {"page": "001", "units": [{"id": 1, "tr": "Late"}]}, arrived=int(time.time()) - LATE)
still(ch, tk, "a late edit of a finished project", "queue_timeout")
for k in keys(ch):
    client.delete_object(Bucket=B, Key=k)
still(ch, {**a, "arrived": a["arrived"] - LATE}, "too late, the project deleted meanwhile", "queue_timeout")
check(keys(ch) == [], "... and nothing of it is there again")

# ---- delivered again within the time, the project deleted meanwhile: nothing of it comes back, its sealed title neither


def delete(job, uploads=True):
    """What the Worker's delete does."""
    for pre in (f"ch/{U}/{job}/", f"in/{U}/{job}/") if uploads else (f"ch/{U}/{job}/",):
        for k in keys(pre):
            client.delete_object(Bucket=B, Key=k)


def sent_again(action):
    """-> (the folder, a task that ran to its end)"""
    ch, a, _ = waiting()
    job = job_of(ch)
    if action == "continue":
        return ch, a
    if action == "start":
        job = new_id()
        upload(job)
        ch, tk = f"ch/{U}/{job}/", task(job, "start", {"title": "made-up"}, options=OPTS)
    else:
        run(a)
        tk = task(job, "edit", {"page": "001", "units": [{"id": 1, "tr": "Again"}], "fix_ok": {"p": 1, "b": 2}}, bx=2, fix={"p": 1, "b": 2, "credits": 47}) \
            if action == "edit" else task(job, "redo", {"page": "001", "what": "read"}) if action == "redo" \
            else task(job, "edit", {"page": "001", "history": "undo"})
    return ch, tk


for action in ("start", "continue", "edit", "redo", "undo"):
    ch, tk = sent_again(action)
    run(tk)
    check(ch + "status.json" in keys(ch) and ch + "job.json" in keys(ch), f"{action}: the project is there")
    delete(job_of(ch))
    res = still(ch, tk, f"{action}, the same task again after the project was deleted", "no_project")
    check(res.get("error_code") == "no_project" and not res["ok"] and keys(ch) == [] and keys(f"in/{U}/{job_of(ch)}/") == [],
          f"... its folder stays empty ({keys(ch)})")

# ... what is no deleted project runs, or fails, as ever
ch, tk = sent_again("start")
res, _ = run(tk)
check(res.get("refused") is None and res.get("state") == "awaiting", f"a start without a status.json whose uploads are there: it runs ({res.get('state')})")
ch, tk = sent_again("continue")
client.delete_object(Bucket=B, Key=ch + "status.json")
res, _ = run(tk)
check(res.get("refused") is None and ch + "status.json" in keys(ch), f"a project that only lost its status.json is told its end ({res.get('state')}, {res.get('refused')})")
ch, tk = sent_again("start")
set_status(ch, {"v": 1, "state": "queued", "progress": None, "n_pages": N, "n_done": 0, "note_code": "starting", "error_code": "", "rev": 0, "updated": int(time.time())})
for k in keys(f"in/{U}/{job_of(ch)}/"):
    client.delete_object(Bucket=B, Key=k)
res, _ = run(tk)
check(res.get("error_code") == "no_uploads" and status(ch)["state"] == "failed", f"a project whose uploads alone are gone: the page is told ({status(ch)['state']}, {res.get('error_code')})")
ch, tk = sent_again("continue")
delete(job_of(ch))
ask0 = client.list_objects_v2
client.list_objects_v2 = lambda **kw: (_ for _ in ()).throw(ValueError("the store does not answer"))
try:
    res, _ = run(tk)
finally:
    client.list_objects_v2 = ask0
check(res.get("refused") is None and res.get("state") == "failed", f"no answer to the question whether it is there: as ever ({res.get('state')}, {res.get('refused')})")

# ---- interrupted while lettering, delivered again: alone, and while the person's new Continue waits / works
ch, a, q = waiting()
res, _ = cut_lettering(a, KeyboardInterrupt)
end = status(ch)
check(res.get("raised") == "KeyboardInterrupt" and end["state"] == "failed" and "open" not in end and whose(ch) == mark(a),
      f"an interrupted task writes its end ({end['state']}, {end['error_code']})")
res = still(ch, a, "interrupted while lettering, the same task again (the new Continue may wait for its card)")
check(res["state"] == "failed" and not res["ok"], "... its result says its end again")
b = task(job_of(ch), "continue", {}, arrived=a["arrived"] + 40)
res, _ = run(b)
b_open = next(body for k, body in WRITES if k == ch + "status.json" and json.loads(body).get("open") == 1)
fin = everything(ch)
check(res.get("state") == "done" and len(pictures(ch)) == N and status(ch)["bx"]["n"]["app"] == q,
      f"the new Continue goes on and letters every box once ({res.get('state')}, {status(ch)['bx']['n']['app']} of {q})")
set_status(ch, b_open)
still(ch, a, "the interrupted task again while the new Continue works")
set_status(ch, fin[ch + "status.json"])
still(ch, a, "... and after it has ended")

# ---- interrupted while its project is fetched (no mark in the record yet)
for part in ("/layout/", "/bill.json", "/clean/"):
    ch, a, q = waiting()
    client.cut_get = (part, KeyboardInterrupt)
    res, _ = run(a)
    check(res.get("raised") == "KeyboardInterrupt" and status(ch)["state"] == "failed" and pictures(ch) == [],
          f"interrupted at {part}: failed, nothing lettered ({res})")
    still(ch, a, f"interrupted at {part}, the same task again")

# ---- a start with a limit, interrupted while its uploads are fetched (no record at all yet) and while it reads
for where in ("its uploads are fetched", "it reads"):
    job = new_id()
    ch = f"ch/{U}/{job}/"
    upload(job)
    tk = task(job, "start", {"title": "made-up", "quote_auto": 99}, options=OPTS,
              auto={"credits": 99, "read": 3, "box": 2, "art": 2, "pct": 100})
    if where == "it reads":
        res, _ = cut_reading(tk)
    else:
        client.cut_get = ("/f002", KeyboardInterrupt)
        res, _ = run(tk)
    st = status(ch)
    check(res.get("raised") == "KeyboardInterrupt" and st["state"] == "failed" and whose(ch) == mark(tk),
          f"a start interrupted while {where}: failed, the credits go back ({st['state']}, {st['error_code']})")
    still(ch, tk, f"a start interrupted while {where}, the same start again")
    check(pictures(ch) == [], "... no page lettered that nobody holds credits for")

# ---- interrupted in its first moment (before it knew the status): no end is written, so it still runs, held as before
ch, a, q = waiting()
rest = raw(ch + "status.json")
client.cut_get = ("/status.json", KeyboardInterrupt)
res, log = run(a)
check(res.get("raised") == "KeyboardInterrupt" and log == [] and raw(ch + "status.json") == rest, f"interrupted at its first read: nothing written ({log})")
res, _ = run(a)
check(res.get("state") == "done" and status(ch)["bx"]["n"]["app"] == q, "... and delivered again it runs")

# ---- a hard cut (the container writes nothing more): again at once it goes on, again after 31 minutes nothing
for late in (0, LATE):
    ch, a, q = waiting()
    cut_lettering(a, Gone)
    check(status(ch).get("open") == 1 and whose(ch) == mark(a), f"a hard cut leaves the task's open status ({len(pictures(ch))} of {N} pictures)")
    check(2 <= len(pictures(ch)) < N, "... and the pages it had sent")
    if late:
        still(ch, {**a, "arrived": a["arrived"] - late}, "after a hard cut, the same task again after 31 minutes", "queue_timeout")
    else:
        res, _ = run(a)
        st = status(ch)
        check(res.get("state") == "done" and st["state"] == "done" and st["bx"]["n"]["app"] == q and len(pictures(ch)) == N,
              f"after a hard cut, the same task again at once: it goes on, each box counted once ({res}, {st['bx']['n']['app']} of {q})")

# ---- cut between its record and its status: again it runs nothing and writes the end that is missing
ch, a, q = waiting()
real = pipeline._Run.push_end


def no_status(self, *args, **kw):
    out = self.write_status
    self.write_status = lambda *x, **y: (_ for _ in ()).throw(Gone()) if not y.get("running") else out(*x, **y)
    try:
        return real(self, *args, **kw)
    except Gone:
        client.dead = True
        raise


pipeline._Run.push_end = no_status
run(a)
pipeline._Run.push_end = real
check(status(ch).get("open") == 1 and len(pictures(ch)) == N, "a cut after the record, before the status: the status is still open")
asked = len(fake.requests)
res, log = run(a)
st = status(ch)
check(res.get("state") == "done" and st["state"] == "done" and "open" not in st and st["bx"]["n"]["app"] == q and len(fake.requests) == asked
      and not [k for k in log if "/out/" in k or "/trans/" in k], f"the same task again: nothing lettered, its end is there ({res}, {st['state']})")

# ---- two tasks within the same moments (an undo ends in under a second): the clocks of two start containers may differ
ch, a, q = waiting()
run(a)
fin = status(ch)
e1 = task(job_of(ch), "edit", {"page": "001", "units": [{"id": 1, "tr": "By hand"}]}, arrived=a["arrived"] - LATER)
res, _ = run(e1)
check(res.get("ok") and whose(ch) == mark(e1),
      f"a task whose arrival is {LATER} s before that of the one it follows runs ({res.get('error_code')}, {res.get('refused')})")
e2 = task(job_of(ch), "edit", {"page": "002", "units": [{"id": 1, "tr": "By hand too"}]}, arrived=e1["arrived"])
res, _ = run(e2)
check(res.get("ok") and whose(ch) == mark(e2), "... and so does one of the same second")
still(ch, e1, "the first of the two again (its mark is in the record)")
still(ch, e2, "the second again (the status is its own end)")
e3 = task(job_of(ch), "edit", {"page": "003", "units": [{"id": 1, "tr": "Never"}]}, arrived=e2["arrived"] - LATER - 1)
still(ch, e3, "a task that arrived clearly before the one that wrote the status")

# ---- a task that arrives in the future is refused, and its time never stands in the status: the next task runs
ch, a, q = waiting()
res, _ = run(task(job_of(ch), "continue", {}, arrived=int(time.time()) + 600))
check(res.get("error_code") == "bad_task" and "task" not in status(ch), f"a task from the future: refused, its status names no task ({res.get('error_code')})")
res, _ = run(task(job_of(ch), "continue", {}))
check(res.get("state") == "awaiting" and res.get("refused") is None, f"... and the next task runs ({res.get('state')}, {res.get('refused')})")

# ---- a status without `task` (the Worker's first one, an older pipeline's): as before
ch, a, q = waiting()
old = {k: v for k, v in status(ch).items() if k != "task"}
set_status(ch, old)
res, _ = run(a)
check(res.get("state") == "done" and status(ch)["bx"]["n"]["app"] == q, "a project whose status names no task: the task runs")
seen = status(ch)
set_status(ch, {k: v for k, v in seen.items() if k != "task"})
asked = len(fake.requests)
res, log = run(a)
check(res.get("state") == "done" and status(ch)["bx"] == seen["bx"] and len(fake.requests) == asked, "... and again: its mark in the record, nothing lettered")

seen_keys, bad = status_seen.problems()
check("task" in seen_keys and not bad, f"every status.json written here has the contract's shape ({len(status_seen.SEEN)} writes; {bad[:2]})")
fake.stop()
check.done()
