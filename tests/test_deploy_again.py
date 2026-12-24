# SPDX-License-Identifier: AGPL-3.0-only
"""A store that takes nothing for a moment is asked again (deploy/r2sync.py ProjectStore._ask, _spend, _passes, AGAIN, AGAIN_MOST,
Side, ask_once). The client's own tries come out of one small allowance for all its calls, so a store that refused everything for two
seconds failed a send of 100 pages side by side, though one file after another went through. Checked, with a folder-backed store:
- refused for two seconds: a send, a pull, a removal (one by one and a thousand a call), a start's uploads, a listing of several parts
  and a look for one file all go through; each file is there once, told once and counted once, each page's files in their order;
- refused for good: the store's own error, within the waits, nothing on its way afterwards; a task's failed calls and waits come to
  AGAIN_MOST at most, then each call is made once; a call that ended after minutes is not made again;
- what does not pass by itself (no such key, an access refused, a manifest or a file that does not open) is asked for once;
- a wait ends at once when a call beside it has failed for good, and when the task is cancelled;
- a run's progress writes are made once, and take nothing of the task's time to wait.
Whole tasks at such a store: test_deploy_light.py; the opening of a project file: test_deploy_openfile.py.
Made-up files; no model, no GPU, no network. With botocore there, its own errors are looked at too.
Usage: <python> tests/test_deploy_again.py"""
import os
import signal
import sys
import threading
import time

REPO = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
sys.path.insert(0, REPO)
from tests.fake_llm import Check, tmp_root  # noqa: E402
from deploy import crypt, pipeline, r2sync  # noqa: E402

check = Check()
root = tmp_root("deploy_again_")
B, U, J, CK = "bucket", "u-1", "20261224-020000_again", os.urandom(32)


class Answer(Exception):
    """A refusal as the real client raises it (botocore's ClientError: the store's answer in `response`)."""

    def __init__(self, status, code):
        super().__init__(f"An error occurred ({code}) when calling the made-up operation")
        self.response = {"Error": {"Code": code}, "ResponseMetadata": {"HTTPStatusCode": status}}


class Away:
    """The folder store: `why(op, rel)` -> an error to raise instead of the answer, or None. asked = [(op, rel)], made = those that were
    answered; now = on their way. A listing has 150 files a part."""

    def __init__(self, path):
        self.plain, self.lock = r2sync.FolderClient(path), threading.Lock()
        self.again()

    def again(self, why=None, late=0.0):
        self.why, self.late, self.t0 = why, late, time.monotonic()
        self.asked, self.made, self.now = [], [], 0

    def _do(self, op, rel, do):
        with self.lock:
            self.asked.append((op, rel))
            self.now += 1
        try:
            time.sleep(self.late)
            e = self.why(op, rel) if self.why else None
            if e is not None:
                raise e
            got = do()
            with self.lock:
                self.made.append((op, rel))
            return got
        finally:
            with self.lock:
                self.now -= 1

    def put_object(self, **kw):
        return self._do("put", kw["Key"].split("/", 3)[-1], lambda: self.plain.put_object(**kw))

    def get_object(self, **kw):
        return self._do("get", kw["Key"].split("/", 3)[-1], lambda: self.plain.get_object(**kw))

    def head_object(self, **kw):
        return self._do("head", kw["Key"].split("/", 3)[-1], lambda: self.plain.head_object(**kw))

    def delete_object(self, **kw):
        return self._do("del", kw["Key"].split("/", 3)[-1], lambda: self.plain.delete_object(**kw))

    def delete_objects(self, **kw):
        return self._do("many", str(len(kw["Delete"]["Objects"])), lambda: self.plain.delete_objects(**kw))

    def list_objects_v2(self, **kw):
        return self._do("list", str(kw.get("ContinuationToken")), lambda: self.plain.list_objects_v2(**kw, MaxKeys=150))

    def two_seconds(self, status=503, code="SlowDown"):
        """Refuses everything from the 60th call on, two seconds long."""
        first = []

        def why(op, rel):
            if len(self.asked) >= 60 and not first:
                first.append(time.monotonic())
            return Answer(status, code) if first and time.monotonic() - first[0] < 2 else None
        self.again(why, late=0.01)


client = Away(os.path.join(root, "store"))
page = pipeline._page_line
KINDS = (("trans", "json"), ("layout", "json"), ("clean", "png"), ("out", "png"))
RELS = [f"{k}/{i:03d}.{e}" for k, e in KINDS for i in range(1, 101)]
DATA = {rel: rel.encode() for rel in RELS}
src = os.path.join(root, "src")
for rel, data in DATA.items():
    os.makedirs(os.path.dirname(os.path.join(src, rel)), exist_ok=True)
    with open(os.path.join(src, rel), "wb") as f:
        f.write(data)


def store():
    """The task's side of the store, its time to wait not used yet."""
    return r2sync.ProjectStore(client, B, U, J, CK)


def there():
    client.why = None
    cs = store()
    return {r: cs.get_sealed(r) for r in cs.project_objects()}


def ends(f, *a, **kw):
    """-> (the answer, the error, the seconds)"""
    t0 = time.monotonic()
    try:
        return f(*a, **kw), None, time.monotonic() - t0
    except Exception as e:   # noqa: BLE001
        return None, e, time.monotonic() - t0


def quiet():
    """Nothing is on its way, and nothing more is asked."""
    n, now = len(client.asked), client.now
    time.sleep(0.3)
    return now == 0 and len(client.asked) == n


check(r2sync.AGAIN == (1, 3, 9) and sum(r2sync.AGAIN) < r2sync.AGAIN_MOST == 90, f"asked again after {r2sync.AGAIN} seconds, {r2sync.AGAIN_MOST} s a task at most")

# ---------------------------------------------------------------- 1. refused for two seconds
cs, done = store(), {}
client.two_seconds()
_, err, took = ends(lambda: [cs.push_files(src, some, done, apart=page) for some in pipeline._rounds(RELS)])
order, more = [r for op, r in client.made], len(client.asked) - len(RELS)
check(err is None and there() == DATA and 2 < took < 8, f"a send of 100 pages, 4 files each: it goes through ({took:.1f} s, {more} asked again, {err})")
check(sorted(order) == sorted(RELS) == sorted(done) and cs.puts == len(RELS), f"... each file taken once, told once, counted once ({cs.puts})")
rounds = pipeline._rounds(RELS)
check(more > 0 and len(rounds) > 2 and [sorted(order[sum(map(len, rounds[:k])):][:len(some)]) for k, some in enumerate(rounds)] == [sorted(some) for some in rounds]
      and all([r for r in order if page(r) == p] == [r for r in RELS if page(r) == p] for p in {page(r) for r in RELS}),
      f"... {len(rounds)} kinds, each whole before the next, each page's files in their order")

cs, to = store(), os.path.join(root, "to")
client.two_seconds(500, "InternalError")
got, err, took = ends(cs.pull_project, to)
check(err is None and {r: open(os.path.join(to, r), "rb").read() for r in r2sync.walk(to)} == DATA and got[0]["downloaded"] == 400 == cs.gets and list(got[1]) == sorted(RELS)
      and sorted(r for op, r in client.made if op == "get") == sorted(RELS), f"a pull: every file, taken once and counted once ({took:.1f} s, {err})")
lists = [r for op, r in client.made if op == "list"]
check(len(lists) == len(set(lists)) == 3 and took > 2, f"... its listing of {len(lists)} parts, each taken once")

client.again(late=0.01, why=lambda op, rel: Answer(429, "TooManyRequests") if op == "list" and rel != "None" and len(client.asked) == 2 else None)
got, err, _ = ends(store().project_objects)
check(err is None and sorted(got) == sorted(RELS) and [op for op, _ in client.asked] == ["list"] * 4, f"a listing refused at its second part goes on from there ({len(client.asked)} calls)")
for n, (status, code) in {"5xx": (502, "BadGateway"), "a time-out told as a 400": (400, "RequestTimeout")}.items():
    client.again(why=lambda op, rel, a=(status, code): Answer(*a) if len(client.asked) == 1 else None)
    got, err, _ = ends(store().exists, "trans/001.json")
    check(got is True and len(client.asked) == 2, f"a look for one file, {n}: asked again ({err})")

cs = store()
client.two_seconds()
gone, err, took = ends(cs.delete, RELS[:200], apart=page)
check(err is None and took > 2 and sorted(gone) == sorted(RELS[:200]) and cs.deletes == 200 and set(there()) == set(RELS[200:]), f"200 files removed, each told and counted once ({took:.1f} s, {err})")
cs = store()
client.again(why=lambda op, rel: Answer(503, "SlowDown") if time.monotonic() - client.t0 < 2 else None)
_, err, took = ends(cs.delete_many, RELS[200:])
check(err is None and not there() and cs.deletes == 200 and {op for op, _ in client.asked if op != "list"} >= {"many"} and "del" not in {op for op, _ in client.asked},
      f"200 files removed in one call: the call is made again, none goes alone ({took:.1f} s, {err})")

UP = [(f"f{i:03d}", os.urandom(50 + i)) for i in range(1, 101)]


def uploads(ck=CK, **odd):
    client.why = None
    for o, data in UP:
        client.put_object(Bucket=B, Key=r2sync.in_key(U, J, o), Body=crypt.encrypt_bytes(CK, data, J, o))
    man = {"v": 1, "title": "made-up", "files": [{"obj": o, "name": o + ".png", "size": odd.get(o, len(d))} for o, d in UP]}
    client.put_object(Bucket=B, Key=r2sync.in_key(U, J, "manifest"), Body=crypt.encrypt_json(ck, man, J, "manifest"))


uploads()
cs = store()
client.two_seconds()
got, err, took = ends(cs.pull_inputs, (".png",), (".zip",))
check(err is None and took > 2 and [d for _, d in got] == [d for _, d in UP] and cs.gets == 101, f"a start's 100 uploads, in the manifest's order ({took:.1f} s, {err})")


class Half:
    """An answer that breaks off (the client: ResponseStreamingError, IncompleteReadError)."""

    def read(self):
        raise ConnectionResetError("made up: broken off")


client.again()
real, halves = client.get_object, []
client.get_object = lambda **kw: {"Body": Half()} if not halves.append(1) and len(halves) < 3 else real(**kw)
r2sync.AGAIN, real_again = (0.05, 0.05, 0.05), r2sync.AGAIN
cs = store()
got, err, _ = ends(cs._get, r2sync.in_key(U, J, "f001"))
del client.get_object
check(err is None and crypt.decrypt_bytes(CK, got, J, "f001") == UP[0][1] and len(halves) == 3 and cs.gets == 1, f"an answer that breaks off twice: asked for whole again, counted once ({err})")

# ---------------------------------------------------------------- 2. refused for good
r2sync.AGAIN = (0.1, 0.3, 0.9)
for name, call in {"a send": lambda c: c.push_files(src, RELS[:100], apart=page), "a removal": lambda c: c.delete(RELS[:100], apart=page),
                   "a pull": lambda c: c.pull_project(os.path.join(root, "never"), objs), "a removal of many": lambda c: c.delete_many(RELS)}.items():
    objs = {r: {"Size": 9} for r in RELS}
    cs = store()
    client.again(why=lambda op, rel: Answer(503, "SlowDown"), late=0.01)
    _, err, took = ends(call, cs)
    most = max(client.asked.count(x) for x in client.asked)
    check(isinstance(err, Answer) and err.response["Error"]["Code"] == "SlowDown" and 1.2 < took < 3.5 and quiet() and most == 4 and not client.made and cs.puts + cs.gets + cs.deletes == 0,
          f"{name}: the store's own error after {took:.1f} s, a call made {most} times at most, nothing on its way afterwards ({len(client.asked)} calls)")
client.why = None
store().push_files(src, RELS)
cs = store()
client.again(late=0.01, why=lambda op, rel: NotImplementedError("made up") if op == "many" else Answer(403, "AccessDenied") if rel == RELS[0] else None)
_, err, _ = ends(cs.delete_many, RELS)
check(isinstance(err, Answer) and quiet() and client.asked.count(("many", "400")) == 1 and set(there()) == {RELS[0]}, f"a store that removes one by one and refuses one file: the 399 others go, its error is told ({err})")
store().delete(RELS[:1])
r2sync.AGAIN_MOST, real_most = 2, r2sync.AGAIN_MOST
cs = store()
client.again(why=lambda op, rel: Answer(503, "SlowDown"))
times = [ends(cs.exists, "job.json")[2] for _ in range(5)]
check(1.2 < times[0] < 2 and sum(times) < 2.6 and times[-1] < 0.1 and cs.spent <= 2, f"a task's waits have one end: five calls wait {[round(t, 1) for t in times]} s, {cs.spent:.1f} in all")
client.why = None
check(cs.exists("job.json") is False and store().spent == 0, "... the next call is made all the same; another task has its own")
cs = store()
client.again(why=lambda op, rel: TimeoutError("made up"), late=2.1)
_, err, took = ends(cs.exists, "job.json")
check(isinstance(err, TimeoutError) and len(client.asked) == 1, f"a call that took longer than that by itself is not made again ({took:.1f} s)")
cs = store()
now = time.monotonic()
said = [cs._spend(now, 1.0) for _ in range(48)]
check(all(said) and cs.spent < 1.2, f"48 waits side by side count once ({cs.spent:.2f} s)")
r2sync.AGAIN_MOST = real_most

# ---------------------------------------------------------------- 3. what does not pass by itself
for status, code in ((403, "AccessDenied"), (403, "SignatureDoesNotMatch"), (404, "NoSuchKey"), (404, "NoSuchBucket"), (400, "InvalidRequest"), (501, "NotImplemented"), (412, "PreconditionFailed")):
    client.again(why=lambda op, rel, a=(status, code): Answer(*a))
    cs = store()
    got = [ends(cs.push_files, src, RELS[:1])[1], ends(cs._get, r2sync.ch_key(U, J, RELS[0]))[1], ends(cs.delete, RELS[:1])[1]]
    check(all(isinstance(e, Answer) for e in got) and len(client.asked) == 3 and cs.spent == 0, f"{status} {code}: told at once, asked once")
client.again()
cs = store()
check(cs.read_status() is None and cs.read_sealed_json("job.json") is None and cs.exists("job.json") is False and len(client.asked) == 3 and cs.spent == 0, "a file that is not there: asked for once")
uploads(f050=7)
client.again()
_, err, _ = ends(store().pull_inputs, (".png",), ())
check(str(err) == "bad_manifest" and max(client.asked.count(x) for x in client.asked) == 1, f"a manifest that does not fit: nothing twice ({err})")
uploads(ck=os.urandom(32))
client.again()
_, err, _ = ends(store().pull_inputs, (".png",), ())
check(isinstance(err, crypt.CryptError) and client.asked.count(("get", "manifest")) == 1, f"one that does not open: asked for once ({err.__class__.__name__})")
check(not r2sync._passes(OSError(28, "made up: no space")) and not r2sync._passes(ValueError("x")) and not r2sync._passes(crypt.CryptError("x")) and r2sync._passes(ConnectionResetError()),
      "an error that is not the store's is no reason to ask again")
try:
    from botocore import exceptions as bx
except ImportError:
    print("(botocore is not here: its own errors are not looked at)")
else:
    good = [bx.EndpointConnectionError(endpoint_url="x"), bx.ConnectTimeoutError(endpoint_url="x"), bx.ReadTimeoutError(endpoint_url="x"), bx.ConnectionClosedError(endpoint_url="x"),
            bx.ResponseStreamingError(error="x"), bx.IncompleteReadError(actual_bytes=1, expected_bytes=2),
            bx.ClientError({"Error": {"Code": "ServiceUnavailable"}, "ResponseMetadata": {"HTTPStatusCode": 503}}, "PutObject")]
    bad = [bx.NoCredentialsError(), bx.ParamValidationError(report="x"), bx.ClientError({"Error": {"Code": "AccessDenied"}, "ResponseMetadata": {"HTTPStatusCode": 403}}, "PutObject"),
           bx.ClientError({"Error": {"Code": "404"}, "ResponseMetadata": {"HTTPStatusCode": 404}}, "HeadObject")]
    check(all(map(r2sync._passes, good)) and not any(map(r2sync._passes, bad)), "the client's own errors: no answer, half an answer, 503 are asked again; no key, a wrong call, 403, 404 are not")

# ---------------------------------------------------------------- 4. a wait that ends
r2sync.AGAIN = (30, 30, 30)


def one_refused(op, rel):
    """Page 100 is refused for good once the others wait."""
    if page(rel) != "100":
        return Answer(503, "SlowDown")
    time.sleep(0.3)
    return Answer(403, "AccessDenied")


client.why = None
store().push_files(src, RELS[:1])
few = [r for r in RELS[:100] if page(r) in ("001", "002", "003", "100")]
for name, call in {"a send": lambda c: c.push_files(src, few, apart=page), "a removal": lambda c: c.delete(few, apart=page),
                   "a pull": lambda c: c.pull_project(os.path.join(root, "beside"), {r: {"Size": 9} for r in few})}.items():
    client.again(why=one_refused)
    _, err, took = ends(call, store())
    check(isinstance(err, Answer) and 0.2 < took < 2 and quiet() and len(client.asked) == 4, f"{name}, one page refused for good: the others' waits of 30 s end at once ({took:.1f} s)")


class Cancelled(BaseException):
    """Stands for Modal's InputCancellation, raised in the task's thread."""


def cancel(*_):
    raise Cancelled()


signal.signal(signal.SIGALRM, cancel)
for name, call in {"side by side": lambda c: c.push_files(src, few, apart=page), "one file": lambda c: c.push_files(src, few[:1]), "a pull": lambda c: c.pull_project(os.path.join(root, "off"), {r: {"Size": 9} for r in few})}.items():
    client.again(why=lambda op, rel: Answer(503, "SlowDown"))
    signal.setitimer(signal.ITIMER_REAL, 0.4)
    t0 = time.monotonic()
    try:
        call(store())
        heard = False
    except Cancelled:
        heard = True
    took = time.monotonic() - t0
    check(heard and took < 2 and quiet(), f"a cancelled task, {name}: heard in the wait ({took:.1f} s), nothing on its way afterwards")
signal.signal(signal.SIGALRM, signal.SIG_DFL)

# ---------------------------------------------------------------- 5. a run's progress writes
r2sync.AGAIN = (0.2, 0.2, 0.2)
got = {}


def writes(once):
    if once:
        r2sync.ask_once()
    cs = got["cs"] = store()
    client.again(why=lambda op, rel: Answer(503, "SlowDown"))
    got["err"] = ends(cs.push_files, src, few, apart=page)[1], ends(cs.exists, "job.json")[1]


for once in (True, False):
    t = threading.Thread(target=writes, args=(once,))
    t.start()
    t.join()
    most = max(client.asked.count(x) for x in client.asked)
    check(all(isinstance(e, Answer) for e in got["err"]) and (most == 1 and got["cs"].spent == 0) is once, f"a thread that {'asks once' if once else 'does not'}: a call made {most} times, {got['cs'].spent:.1f} s of the task's time")


class Run:
    """The least of a run that _Progress needs; its flush is one call."""
    job, action, saver = J, "start", None


said, flushed = [], []
cs = store()
client.again(why=lambda op, rel: Answer(503, "SlowDown") if len(client.asked) < 3 else None)
prog = pipeline._Progress(Run, None, 0.0, said.append)
prog.flush = lambda: flushed.append(cs.write_status({"v": 1, "state": "lettering"}))
for _ in range(3):
    prog.event("project", {})
    time.sleep(0.15)
prog.close()
check(client.asked == [("put", "status.json")] * 3 and len(said) == 2 and len(flushed) == 1 and cs.spent == 0, f"a progress write that fails is said and left, the next one goes ({said})")
r2sync.AGAIN = real_again

check.done()
