# SPDX-License-Identifier: AGPL-3.0-only
"""The GPU job's status.json time in milliseconds (the light run, B2). The Worker stamps a task's time in
milliseconds (the row's `task_at`, Date.now() / 1000) and reads a project as "not written since its last task" while
status.json's `updated` is not after it (deploy/worker/src/projects.js busy): the project then reads queued / starting
and refuses every task until the grace time ends (35 min). The job stamped whole seconds, so a run ending in the second
its task was sent in (a page action on a warm container, under a second) read as not started. Every status.json the job
writes goes through _Run.write_status; checked here: its `updated` keeps milliseconds (no more), on a write while the
task runs and on its end; a run ending 0.5 s after its task in the same whole second reads written after it (the whole
second did not); the time is accepted by the store's check (r2sync.check_status) and by verify_stored. The Worker's side
(the rows after a claim keep the claim's time, a fast run during the send) is deploy/worker/test/task_time.test.mjs.
No model, no GPU, no network.
Usage: <python> tests/test_deploy_status_time.py"""
import json
import os
import sys
import time

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..")))
from tests.fake_llm import Check  # noqa: E402
from deploy import pipeline, r2sync, verify_stored  # noqa: E402

check = Check()


class _Store:
    """The store side of status.json as r2sync's write_status does it: checked, then the JSON that is stored."""

    def __init__(self):
        self.sent = []

    def write_status(self, obj):
        self.sent.append(json.loads(json.dumps(r2sync.check_status(obj))))


def run_at(t, *writes):
    """The status.json objects a task writes at the clock time t (write_status's (args, kwargs) in turn)."""
    cs = _Store()
    run = pipeline._Run(cs, "20261124-030000_made", "test", {"v": 1, "state": "done", "n_pages": 3, "n_done": 3,
                                                           "rev": 2, "updated": 1795489100}, lambda *a: None)
    real = time.time
    time.time = lambda: t
    try:
        for args, kw in writes:
            run.write_status(*args, **kw)
    finally:
        time.time = real
    return cs.sent


OPEN = (("downloading",), {"note_code": "opening", "running": True})
END = (("done",), {"old_counts": True})

TASK_AT = 1795489200.2   # the Worker's task time (case C: the task sent at X.200)
sent = run_at(1795489200.7004, OPEN, END)   # the run's writes at X.700(4): the same whole second as its task
check(len(sent) == 2 and all(isinstance(s["updated"], float) for s in sent),
      f"both writes (the opening one and the end) stamp a float time ({[s['updated'] for s in sent]})")
check(all(s["updated"] == 1795489200.7 for s in sent), "…the clock's time to the millisecond, not the whole second")
check(sent[0].get("open") == 1 and "open" not in sent[1], "…(the opening write is open, the end is not: as before)")
check(all(s["updated"] > TASK_AT for s in sent),
      "a run ending 0.5 s after its task in the same whole second reads written after the task (the Worker: done)")
check(int(1795489200.7004) <= TASK_AT,
      "…where the whole second (the old stamp) read not after it: the project read 'starting' for 35 min")

sent = run_at(1795489200.123456789, END)
check(sent[0]["updated"] == 1795489200.123 and len(repr(sent[0]["updated"]).split(".")[1]) <= 3,
      "no finer than milliseconds (the Worker's own time is milliseconds; the stored number stays short)")
sent = run_at(1795489201.0, END)
check(sent[0]["updated"] == 1795489201.0, "a time on the whole second is stored as it is")

st = sent[0]
check(r2sync.check_status(dict(st, updated=1795489200.7)) is not None, "the store's check accepts a time in milliseconds")
check(verify_stored.num(1795489200.7) and verify_stored.num(1795489201),
      "…and so does verify_stored's (whole seconds as before)")

src = open(os.path.join(os.path.dirname(os.path.abspath(pipeline.__file__)), "pipeline.py"), encoding="utf-8").read()
check(src.count('"updated":') == 1 and '"updated": round(time.time(), 3)' in src,
      "pipeline.py writes `updated` in one place (_Run.write_status), every status.json the job writes passes it")

check.done()
