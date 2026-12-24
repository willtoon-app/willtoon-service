# SPDX-License-Identifier: AGPL-3.0-only
"""Found in a run through the sandbox's real hosted flow: the early flush. A continue (a quote's
confirm, a further run) or an edit of a finished project starts with job.json still at the state the project rested in
("awaiting", with no note once the quote is confirmed; "done"). The core's first `project` event (its run_started) comes
before any stage sets its own state, and the live progress (_Progress) writes at once for every task but a start: its
throttle counts from 0. Its status.json then said the rest, the Worker settled the task's hold on it with nothing lettered
yet, and every box the task lettered after it went unbilled (the sandbox: hold 10, released 10 sixteen seconds later,
the project done with its boxes, charged 0; the same on the manga set's confirm and its further run).
Since the fix every write of a task that has not ended (its opening write, the live progress) carries "open": 1 and names
an active state only; only the task's end writes a resting state, and no live write follows it.
The race is made certain here: the first event of the task flushes in the core's own thread, at once (as the hosted
run's progress thread did, before the core moved on). Checked: what job.json said then (the rest: the reproduction),
every status.json the task wrote (each one before the end active and open, the end resting and not open), the same flush
with the old status_of (no mark: it writes the rest, the finding as it was), an edit of a finished project the same way,
and a live write arriving after the task's end (dropped). Made-up pages; no model, no GPU, no network."""
import json
import os
import sys
import threading
import time

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..")))
from tests.fake_llm import Check, FakeLLM, make_cfg, page_png, tmp_root  # noqa: E402
from transapp import headless  # noqa: E402
from deploy import crypt, pipeline, r2sync  # noqa: E402
from tests import status_seen  # noqa: E402

status_seen.install()   # (every status.json written is checked by verify_stored at the end)

check = Check()
root = tmp_root("deploy_flush_")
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
J = "20261212-070000_abcdef"
CH = f"ch/{U}/{J}/"
J2 = "20261212-070001_abcdef"
CH2 = f"ch/{U}/{J2}/"
J3, J4, J5 = "20261212-070003_abcdef", "20261212-070004_abcdef", "20261212-070005_abcdef"
CH3, CH4, CH5 = f"ch/{U}/{J3}/", f"ch/{U}/{J4}/", f"ch/{U}/{J5}/"
HOLD = os.path.join(root, "hold")
ACTIVE = set(pipeline.STATES_ACTIVE)


def raw(key):
    try:
        return client.get_object(Bucket=B, Key=key)["Body"].read()
    except Exception:   # noqa: BLE001
        return None


def factory(cfg_t, user, on_event, log):
    return headless.Session(cfg_t, user=user, on_event=on_event, log=quiet)


def task(action, fields=None, job=J, **extra):
    ck = CKS.setdefault(job, os.urandom(32))
    env = crypt.seal_task(PUB, ck, U, job, action, fields or {}, None)
    return {"user": U, "job": job, "action": action, "envelope": env, "arrived": int(time.time()), "bx": 1, **extra}


def run(tk, throttle=0.2):
    return pipeline.work(tk, store, cfg, [PEM], session_factory=factory, throttle=throttle, log=quiet, mem_dir=MEM,
                         require_memory=False, build="abc123")


def upload(n, job=J):
    ck = CKS.setdefault(job, os.urandom(32))
    man = {"v": 1, "title": "made-up project", "files": []}
    for i in range(1, n + 1):
        obj, data = f"f{i:03d}", page_png(label=str(i))
        client.put_object(Bucket=B, Key=f"in/{U}/{job}/{obj}", Body=crypt.encrypt_bytes(ck, data, job, obj))
        man["files"].append({"obj": obj, "name": f"made-up page {i}.png", "size": len(data)})
    client.put_object(Bucket=B, Key=f"in/{U}/{job}/manifest", Body=crypt.encrypt_json(ck, man, job, "manifest"))


def status(ch=CH):
    return json.loads(raw(ch + "status.json"))


# every status.json the store is given, in order (what a Worker polling it could have read at each moment)
SEEN = {"on": False, "list": [], "at": []}
orig_put = client.put_object


def put(**kw):
    if SEEN["on"] and kw["Key"].endswith("/status.json"):
        s = json.loads(kw["Body"])
        SEEN["list"].append({"state": s["state"], "note_code": s["note_code"], "open": s.get("open")})
        SEEN["at"].append(time.time())
    return orig_put(**kw)


client.put_object = put
# the race made certain: the task's first `project` event flushes at once, in the core's thread, before the core moves on
FIRST = {"on": False, "job_state": None, "hits": 0}
orig_event = pipeline._Progress.event


def event_now(self, ev, data):
    if FIRST["on"] and FIRST["hits"] == 0 and ev == "project" and (data or {}).get("id") in (None, self.run.job):
        FIRST["hits"] += 1
        FIRST["job_state"] = (pipeline._read_json(os.path.join(self.run.root, "job.json")) or {}).get("state")
        self.flush()
        return
    return orig_event(self, ev, data)


pipeline._Progress.event = event_now
# the old live progress (before the fix): status.json from job.json as it is, no mark
OLD = {"on": False}
orig_status_of = pipeline._Run.status_of


def status_of_old(self, job, running=False):
    return orig_status_of(self, job, running=running and not OLD["on"])


pipeline._Run.status_of = status_of_old
# a live write still in flight when the task's end was written (the progress thread's join gave up)
LATE = {"on": False, "hits": 0}
orig_push_end = pipeline._Run.push_end


def push_end_late(self, sess, *a, **kw):
    out = orig_push_end(self, sess, *a, **kw)
    if LATE["on"]:
        LATE["hits"] += 1
        self.status_of(pipeline._read_json(os.path.join(self.root, "job.json")), running=True)
    return out


pipeline._Run.push_end = push_end_late


def watched(tk, first=True):
    """Run a task with every status.json write recorded and (first) its first event flushed at once."""
    SEEN["on"], SEEN["list"], SEEN["at"] = True, [], []
    FIRST["on"], FIRST["hits"], FIRST["job_state"] = first, 0, None
    try:
        return run(tk)
    finally:
        SEEN["on"], FIRST["on"] = False, False


def confirm_task(ch=CH, job=J):
    st = status(ch)
    q, qa = st["bx"]["q"]["app"], st["bx"]["qa"]["app"]
    return task("continue", {"quote_ok": {"n": q, "a": qa}}, job=job, quote={"n": q, "a": qa, "credits": q + qa})


def mid_and_end(seen):
    return seen[:-1], (seen[-1] if seen else {})


def held(tk, secs, beat):
    """Run a task whose page worker waits `secs` without a word (FAKE_WORKER_HOLD), with heartbeat `beat`: -> (result,
    the longest time between two status.json writes, the writes)."""
    old = pipeline.HEARTBEAT
    pipeline.HEARTBEAT = beat
    open(HOLD, "w").close()
    os.environ["FAKE_WORKER_HOLD"] = HOLD
    out = {}
    th = threading.Thread(target=lambda: out.update(r=watched(tk, first=False)))
    try:
        th.start()
        time.sleep(secs)
    finally:
        os.remove(HOLD)
        th.join(120)
        os.environ.pop("FAKE_WORKER_HOLD", None)
        pipeline.HEARTBEAT = old
    at = SEEN["at"]
    return out.get("r") or {}, max([b - a for a, b in zip(at, at[1:])] or [0.0]), list(SEEN["list"])


def put_status(ch, st):
    orig_put(Bucket=B, Key=ch + "status.json", Body=json.dumps(st).encode(), ContentType="application/json")


try:
    # ---- the confirm of a quote
    upload(2)
    r0 = run(task("start", {"title": ""}, options=OPTS))
    st0 = status()
    check(r0.get("state") == "awaiting" and st0["state"] == "awaiting" and st0["note_code"] == "quote" and "open" not in st0,
          f"set-up: the start rests at its quote, the end's status.json without the mark ({r0.get('state')}, {st0['note_code']})")
    r1 = watched(confirm_task())
    mid, end = mid_and_end(SEEN["list"])
    check(FIRST["hits"] == 1 and FIRST["job_state"] == "awaiting",
          f"the reproduction: at the confirm's first event job.json still says the rest ({FIRST['job_state']}, "
          f"{FIRST['hits']} flush)")
    check(len(mid) >= 2 and all(s["state"] in ACTIVE and s["open"] == 1 for s in mid),
          f"confirm: every status.json before the end is active and open ({mid})")
    check(len(mid) >= 2 and mid[1] == {"state": "downloading", "note_code": "opening", "open": 1},
          f"confirm: the early flush (the write after the opening one) names the last active state the task wrote, "
          f"never the rest ({mid[:2]})")
    check(r1.get("state") == "done" and end.get("state") == "done" and end.get("open") is None and "open" not in status(),
          f"confirm: the end alone rests, without the mark ({r1.get('state')}, {end})")

    # ---- an edit of a finished project: the core sets its own active state before its first event (the sandbox's fix
    # was charged as its rule says), so the race is the continue's; its writes are checked all the same
    r2 = watched(task("edit", {"page": "001", "units": [{"id": 1, "tr": "made-up new wording"}]}))
    mid, end = mid_and_end(SEEN["list"])
    check(r2.get("state") == "done" and FIRST["job_state"] in ACTIVE and FIRST["hits"] == 1,
          f"edit: at its first event job.json says an active state already ({FIRST['job_state']}, {FIRST['hits']} "
          f"flush, {r2.get('state')})")
    check(len(mid) >= 2 and all(s["state"] in ACTIVE and s["open"] == 1 for s in mid)
          and end.get("state") == "done" and end.get("open") is None,
          f"edit: active and open until its end, the end done without the mark ({SEEN['list']})")

    # ---- a live write in flight after the end: dropped (the end stays the last word)
    LATE["on"], LATE["hits"] = True, 0
    r3 = watched(task("edit", {"page": "002", "units": [{"id": 1, "tr": "made-up wording again"}]}), first=False)
    LATE["on"] = False
    check(LATE["hits"] == 1 and r3.get("state") == "done" and SEEN["list"] and SEEN["list"][-1]["state"] == "done"
          and SEEN["list"][-1]["open"] is None and status()["state"] == "done" and "open" not in status(),
          f"a live write after the task's end is dropped: status.json stays the end's ({SEEN['list'][-2:]})")

    # ---- the finding as it was: the same flush without the mark writes the rest mid-task
    upload(2, job=J2)
    run(task("start", {"title": ""}, job=J2, options=OPTS))
    OLD["on"] = True
    r4 = watched(confirm_task(ch=CH2, job=J2))
    OLD["on"] = False
    early = SEEN["list"][1] if len(SEEN["list"]) > 1 else {}
    check(r4.get("state") == "done" and FIRST["job_state"] == "awaiting" and early.get("state") == "awaiting"
          and early.get("note_code") == "" and early.get("open") is None,
          f"the old flush (no mark): the confirm's first progress write says awaiting with no note mid-task, what the "
          f"Worker settled on in the sandbox ({early})")

    # ---- N1: a task silent for a heartbeat writes its open status again (the Worker reads an open
    # status older than its activeMinutes as a dead container and settles the task then)
    beats = []

    class Beat(pipeline._Progress):
        def flush(self):
            beats.append(time.time())

    class Stub:
        job, saver = J, None

    p = Beat(Stub(), None, 0.05, quiet, heartbeat=0.2)
    time.sleep(0.9)
    n_on = len(beats)
    p.close()
    time.sleep(0.3)
    gaps = [round(b - a, 2) for a, b in zip(beats, beats[1:])]
    check(n_on >= 3 and len(beats) == n_on and all(g >= 0.15 for g in gaps),
          f"heartbeat: no event, the status again every heartbeat, none after the end ({n_on} in 0.9 s, gaps {gaps})")
    beats.clear()
    p = Beat(Stub(), None, 0.05, quiet, heartbeat=0)
    time.sleep(0.5)
    p.close()
    check(beats == [], f"heartbeat 0: no write without an event ({len(beats)})")
    check(pipeline.HEARTBEAT == 600.0, "the heartbeat of a real task: 10 min (three fit in the Worker's 30)")
    # a real task whose page worker says nothing for 3 s: with the heartbeat no silence is longer than about one
    # heartbeat, and every write before the end is still active and open; without it the store hears nothing meanwhile
    for job in (J3, J4):
        upload(2, job=job)
        run(task("start", {"title": ""}, job=job, options=OPTS))
    r5, gap_on, seen_on = held(confirm_task(ch=CH3, job=J3), 3.0, 0.3)
    mid, end = mid_and_end(seen_on)
    check(r5.get("state") == "done" and gap_on < 1.2 and len(mid) >= 5
          and all(s["state"] in ACTIVE and s["open"] == 1 for s in mid) and end.get("open") is None,
          f"a silent step with the heartbeat: the longest silence {gap_on:.2f} s, {len(mid)} open writes ({r5.get('state')})")
    r6, gap_off, _ = held(confirm_task(ch=CH4, job=J4), 3.0, 0)
    check(r6.get("state") == "done" and gap_off >= 1.5,
          f"the same without the heartbeat: {gap_off:.2f} s without a write (the silence N1 is about)")

    # ---- N2: a task cut off at work leaves its open status in the store; a later task refused before
    # any write (here an edit whose fields this job's check refuses) used to write that state again, unmarked and fresh
    # ("at work" for another 30 min, then no_news). Now: failed, no_news, the counts as they were
    upload(2, job=J5)
    run(task("start", {"title": ""}, job=J5, options=OPTS))
    st5 = status(CH5)
    refused = lambda: run(task("edit", {"page": "001", "units": "made-up, not a list"}, job=J5))   # noqa: E731
    for why, cut in (("an open write of a cut task", {"state": "lettering", "note_code": "", "open": 1}),
                     ("an older pipeline's active write", {"state": "translating", "note_code": ""})):
        put_status(CH5, {**st5, **cut, "error_code": "", "updated": round(time.time() - 1, 3)})
        r = refused()
        s = status(CH5)
        check(r.get("ok") is False and r.get("state") == "failed" and s["state"] == "failed" and s["error_code"] == "no_news"
              and "open" not in s and (s["n_pages"], s["n_done"]) == (st5["n_pages"], st5["n_done"]),
              f"{why}, then a refused task: failed, no_news, the counts as they were ({r.get('state')}, {r.get('error_code')}, "
              f"{s['state']}, {s['error_code']})")
    put_status(CH5, {**st5, "state": "stopped", "note_code": "", "error_code": "", "updated": round(time.time() - 1, 3)})
    r = refused()
    s = status(CH5)
    check(r.get("state") == "stopped" and s["state"] == "stopped" and s["error_code"] == "" and "open" not in s,
          f"a project at rest (stopped), then a refused task: as it was ({r.get('state')}, {s['state']}, {s['error_code']})")

    # ---- the contract: the mark is 1 or nothing
    base = {"v": 1, "state": "translating", "progress": None, "n_pages": 1, "n_done": 0, "note_code": "", "error_code": "",
            "rev": 1, "updated": 1, "build": ""}
    bad = []
    for v in (0, 2, True, 1.0, "1", None):
        try:
            r2sync.check_status({**base, "open": v})
            bad.append(v)
        except ValueError:
            pass
    check(r2sync.check_status({**base, "open": 1})["open"] == 1 and bad == [],
          f"check_status takes open 1 only (taken too: {bad})")
finally:
    pipeline._Run.push_end = orig_push_end
    pipeline._Run.status_of = orig_status_of
    pipeline._Progress.event = orig_event
    client.put_object = orig_put
    fake.stop()
seen_keys, bad = status_seen.problems()
check(not bad and {"bx", "open"} <= seen_keys,
      f"verify_stored: every status.json written here, running writes (open: 1) included, is clear by the contract "
      f"({len(status_seen.SEEN)} writes, keys {sorted(seen_keys)}; {bad[:2]})")
check.done()
