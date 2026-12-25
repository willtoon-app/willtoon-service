# SPDX-License-Identifier: AGPL-3.0-only
"""The object-store side of the cloud deploy (deploy/DESIGN.md "R2 layout", docs/CONTRACT.md §5.2): copy a project between
a bucket and a local (memory-backed) folder, **sealed**. Every object under `in/<user>/<job>/` and `ch/<user>/<job>/` is a
sealed file (docs/CRYPTO_FORMAT.md §8, deploy/crypt.py) under the project key CK, bound to the job id and its object name
(the key after `<user>/<job>/`), except the clear `status.json` (numbers and codes only), `key.json` and `meta.json`.
Nothing here writes a plaintext byte to the store, and nothing here logs: callers get counts and codes.

Vendor-neutral S3 API (R2 = an S3 endpoint); the client only needs the six boto3 S3 client methods below, so a real
boto3 client, or the folder-backed `FolderClient` here (tests, a local dry run), fit the same code:

    list_objects_v2(Bucket, Prefix, ContinuationToken=…) -> {"Contents": [{"Key", "Size", "ETag", "LastModified"}],
                                                              "IsTruncated", "NextContinuationToken"}
    get_object(Bucket, Key) -> {"Body": <has .read()>, "ContentLength", "ETag", "LastModified"}
    put_object(Bucket, Key, Body, ContentType)
    delete_object(Bucket, Key)
    delete_objects(Bucket, Delete={"Objects": [{"Key"}], "Quiet"}) -> {"Errors": [{"Key"}]}   (up to 1,000 keys a call)
    head_object(Bucket, Key)   (raises when the key is missing)

Every key this module touches is made by `in_key` / `ch_key` and checked to stay inside `in/<user>/<job>/` or
`ch/<user>/<job>/`: a user or job id with a path part, or a file name with `..`, is refused before anything is read or written.
boto3 is imported only inside `make_client` (the tests and the pure parts run without it).

Change detection (the old size / MD5 comparison cannot work on ciphertext: every sealing draws a new salt): the local
folder is empty at the start of every task, so the pull itself is the base. `pull_project` returns, per file, the size,
mtime and SHA-256 of the plaintext it wrote; a file is sent back only when its size / mtime changed **and** its SHA-256
differs from that base (`changed`).
"""
import datetime
import hashlib
import io
import json
import os
import re
import shutil
import sys
import threading
import time
from concurrent import futures

from deploy import crypt

USER_RE = re.compile(r"[A-Za-z0-9_-]{1,128}")                  # the JWT's `sub` (DESIGN: letters, digits, -, _)
JOB_RE = re.compile(r"[A-Za-z0-9_-]+(?:\.[A-Za-z0-9_-]+)*")     # a project id (CONTRACT §2) without leading dots or ".."
NAME_RE = re.compile(r"[^/\\\x00-\x1f]{1,200}")                 # one file name part
UPLOAD_RE = re.compile(r"f[0-9]{3,6}")                          # the browser's upload objects f001, f002 … (CONTRACT §5.2)
MANIFEST = "manifest"
DETAIL = "detail.enc"
STATUS = "status.json"
CLEAR = (STATUS, "key.json", "meta.json")       # the only clear objects of a project (CONTRACT §5.2)
STORE_ONLY = CLEAR + (DETAIL, "detail.json")    # beside the project folder in the store, never part of it
SKIP_DIRS = ("dl_tmp",)                         # as transapp.headless.SKIP_DIRS: never part of a project's state
# Folders of the project that the browser writes and reads itself, straight to the store through the Worker's links
# (draw/: the page's drawing layers; marks/: the marked lines with their comments; both sealed in the browser): the GPU
# job never pulls, pushes or removes them.
BROWSER_DIRS = ("draw", "marks")
SEALED_TYPE = "application/octet-stream"

# status.json: the only object the pipeline writes in the clear. Its shape is checked before every write, so a sentence,
# a title or a file name can never slip into it by mistake (CONTRACT §5.2: numbers and codes only).
# task: whose write it is, {"m": the task's mark (24 hex digits of its envelope's digest), "at": when it arrived (the start
# endpoint's clock, Unix seconds)}: a task that comes late or a second time finds its own end or a later task by it
# (pipeline._outdated); left out by the Worker's first status and by older pipelines
STATUS_KEYS = ("v", "state", "progress", "n_pages", "n_done", "note_code", "error_code", "rev", "updated", "build", "task")
TASK_KEYS = ("m", "at")
TASK_MARK_RE = re.compile(r"[0-9a-f]{24}")
# 🤖 / ✍ who translates: a project that knows kinds of pages adds these numbers of pages; every other
# status.json has none of them. who_n = decided pages per kind, bill = pages at their billing point per kind (and
# "choose": prepared, not in a kind's bucket yet), agent_done / me_done = that kind's pages with every line in
STATUS_WHO_KEYS = ("who_n", "bill", "agent_done", "me_done")
# Which model translated: a project that translates (or translated, before a switch) with Hy4 adds tr_hy4 =
# its pages lettered with Hy4's lines, a count (the Worker's price bucket "hy4"); every other status.json has none
STATUS_TR_KEYS = ("tr_hy4",)
WHO_N_KEYS = ("app", "agent", "me")
BILL_KEYS = ("app", "agent", "me", "choose")
WHO_COUNT_MAX = 100000
# The box rule (CONTRACT §5.2 "The box rule"): a project priced by its text boxes adds `bx`, project totals only (whole
# numbers, never a count per page, never text): rd = pages read, q / qa = what a confirm now leads to (boxes, and the
# signs / sound effects among them), ok / oka = boxes a person confirmed, n / a = boxes lettered and the art lettering
# kept among them, rf = pages marked as failed, hy4 = the part of this app's that Hy4 translated
STATUS_BX_KEYS = ("bx",)
# A write while a task still runs (pipeline _Run.write_status running: its opening write, the live progress) carries
# "open": 1 and names an active state only; the task's end writes none (the Worker never settles on it)
STATUS_OPEN_KEYS = ("open",)
# A long run (deploy/longrun.py: more than 200 pages, where the deploy has them) adds `again`, two counts: n = its starts in a
# row that brought nothing new, this one among them; got = how far the project was at the last one that did
STATUS_AGAIN_KEYS = ("again",)
START_KEYS = ("n", "got")
START_MAX = 1000000
BX_KEYS = ("v", "rd", "q", "qa", "ok", "oka", "n", "a", "rf", "hy4")
BX_HY4_KEYS = ("rd", "n", "a", "rf")
BX_FIX_KEYS = ("r", "p", "b")   # pricing v2: further runs + fixes charged, the pages and boxes the fixes lettered again
BX_MAX = 10000000            # no count above this (the Worker's BOX_MAX)
CODE_RE =re.compile(r"[a-z][a-z0-9_]{0,39}|")
BUILD_RE = re.compile(r"[0-9A-Za-z._-]{0,64}")


# ---------------------------------------------------------------- keys
def check_user(user):
    if not isinstance(user, str) or not USER_RE.fullmatch(user):
        raise ValueError("bad user id")
    return user


def check_job(job):
    if not isinstance(job, str) or len(job) > 120 or not JOB_RE.fullmatch(job):
        raise ValueError("bad job id")
    return job


def check_rel(rel):
    """A path inside a project folder ("out/001.png"): "/" separators, no empty, "." or ".." part, no leading "/".
    The message never repeats the path (it may come from a store listing)."""
    if not isinstance(rel, str) or not rel or len(rel) > 400:
        raise ValueError("bad file path")
    for p in rel.split("/"):
        if p in ("", ".", "..") or not NAME_RE.fullmatch(p):
            raise ValueError("bad file path")
    return rel


def in_prefix(user, job):
    return f"in/{check_user(user)}/{check_job(job)}/"


def ch_prefix(user, job):
    return f"ch/{check_user(user)}/{check_job(job)}/"


def in_key(user, job, name):
    if "/" in str(name):
        raise ValueError("bad file name")
    return in_prefix(user, job) + check_rel(name)


def ch_key(user, job, rel):
    return ch_prefix(user, job) + check_rel(rel)


def browser_owned(rel):
    """Is this project path one only the browser writes (BROWSER_DIRS)? The GPU job leaves such objects as they are."""
    return isinstance(rel, str) and rel.split("/")[0] in BROWSER_DIRS


def local_path(root, rel):
    """root/rel, refused when it would leave root (a key of the store never decides where a file lands outside it)."""
    check_rel(rel)
    root = os.path.abspath(root)
    p = os.path.abspath(os.path.join(root, *rel.split("/")))
    if not p.startswith(root + os.sep):
        raise ValueError("bad file path")
    return p


def _page_count(v):
    return isinstance(v, int) and not isinstance(v, bool) and 0 <= v <= WHO_COUNT_MAX


def check_who(obj):
    """The who numbers of a status.json (STATUS_WHO_KEYS; each one left out or whole): who_n = {app, agent, me}, bill =
    {app, agent, me, choose}, agent_done, me_done: counts of pages and nothing else. -> obj; ValueError otherwise."""
    for k, keys in (("who_n", WHO_N_KEYS), ("bill", BILL_KEYS)):
        if k in obj and (not isinstance(obj[k], dict) or set(obj[k]) != set(keys)
                         or not all(_page_count(v) for v in obj[k].values())):
            raise ValueError("status: " + k)
    for k in ("agent_done", "me_done"):
        if k in obj and not _page_count(obj[k]):
            raise ValueError("status: " + k)
    return obj


def check_tr(obj):
    """The Hy4 count of a status.json (STATUS_TR_KEYS; left out or a whole count of pages). -> obj; ValueError otherwise."""
    for k in STATUS_TR_KEYS:
        if k in obj and not _page_count(obj[k]):
            raise ValueError("status: " + k)
    return obj


def check_task_of(obj):
    """Whose write a status.json is (`task`; left out, or whole: TASK_KEYS). -> obj; ValueError otherwise."""
    if "task" in obj:
        t = obj["task"]
        if not isinstance(t, dict) or set(t) != set(TASK_KEYS) or not isinstance(t["m"], str) \
                or not TASK_MARK_RE.fullmatch(t["m"]) or type(t["at"]) is not int or not 0 < t["at"] < 2 ** 53:
            raise ValueError("status: task")
    return obj


def check_starts(obj):
    """The starts of a long run (`again`; left out, or whole: START_KEYS). -> obj; ValueError otherwise."""
    if "again" in obj:
        a = obj["again"]
        if not isinstance(a, dict) or set(a) != set(START_KEYS) or not all(type(v) is int and 0 <= v <= START_MAX for v in a.values()):
            raise ValueError("status: again")
    return obj


def check_bx(obj):
    """The box counts of a status.json (`bx`; left out or whole): project totals, each a whole number from 0 to BX_MAX,
    in exactly the shape of BX_KEYS (rd, q, qa per bucket; ok, oka, n, a per kind; rf; hy4's four; and, pricing v2,
    fix's three and `own` when there is one; op and ex, one count each, when there are any). -> obj; ValueError otherwise.
    Nothing but counts fits in it."""
    if "bx" not in obj:
        return obj
    bx = obj["bx"]

    def count(v):
        return isinstance(v, int) and not isinstance(v, bool) and 0 <= v <= BX_MAX

    def counts(v, keys):
        return isinstance(v, dict) and set(v) == set(keys) and all(count(x) for x in v.values())
    # (pricing v2: `fix` {r, p, b} - the further runs and fixes charged, and the pages and text boxes those fixes
    # lettered again - only once one was charged: a project of the list before has none)
    # (`own`: the pages lettered on the service's own cost; nothing is charged from it)
    # (`op`: the pages that came read with a project file, deploy/openfile.py; `ex`: the text boxes that paid edits billed
    # on such pages - each only when there are any)
    if not isinstance(bx, dict) or set(bx) - {"fix", "own", "op", "ex"} != set(BX_KEYS) or bx["v"] != 1 or isinstance(bx["v"], bool) \
            or ("own" in bx and not count(bx["own"])) or not all(count(bx.get(k, 0)) for k in ("op", "ex")) \
            or ("fix" in bx and not counts(bx["fix"], BX_FIX_KEYS)) \
            or not count(bx["rf"]) or not counts(bx["hy4"], BX_HY4_KEYS) \
            or not all(counts(bx[k], BILL_KEYS) for k in ("rd", "q", "qa")) \
            or not all(counts(bx[k], WHO_N_KEYS) for k in ("ok", "oka", "n", "a")):
        raise ValueError("status: bx")
    return obj


def check_status(obj):
    """-> obj when it is a status.json of CONTRACT §5.2 holding only numbers and codes; ValueError otherwise."""
    if not isinstance(obj, dict) or set(obj) - set(STATUS_KEYS) - set(STATUS_WHO_KEYS) - set(STATUS_TR_KEYS) \
            - set(STATUS_BX_KEYS) - set(STATUS_OPEN_KEYS) - set(STATUS_AGAIN_KEYS):
        raise ValueError("status: unknown keys")
    if "open" in obj and (type(obj["open"]) is not int or obj["open"] != 1):   # (1 only: not True, not 1.0)
        raise ValueError("status: open")
    check_task_of(obj)
    check_starts(obj)
    check_who(obj)
    check_tr(obj)
    check_bx(obj)
    for k in ("state", "note_code", "error_code"):
        if not isinstance(obj.get(k, ""), str) or not CODE_RE.fullmatch(obj.get(k, "")):
            raise ValueError("status: " + k + " is not a code")
    if not isinstance(obj.get("build", ""), str) or not BUILD_RE.fullmatch(obj.get("build", "")):
        raise ValueError("status: build")
    for k in ("v", "n_pages", "n_done", "rev"):
        v = obj.get(k, 0)
        if not isinstance(v, int) or isinstance(v, bool) or v < 0:
            raise ValueError("status: " + k)
    if not isinstance(obj.get("updated", 0), (int, float)) or isinstance(obj.get("updated"), bool):
        raise ValueError("status: updated")
    pr = obj.get("progress")
    if pr is not None and (not isinstance(pr, dict) or set(pr) - {"step", "of"}
                           or not all(isinstance(v, int) and not isinstance(v, bool) for v in pr.values())):
        raise ValueError("status: progress")
    return obj


# ---------------------------------------------------------------- clients
# calls side by side in the pull and the push of a task (ProjectStore.pull_project, abreast); botocore's own number is 10
CALLS = 48
OPENING = 192   # and in deploy/openfile.py: a project of 200 pages with 30 steps each is 27,000 files, half a second each
DELETES = 1000   # keys in one delete_objects call (ProjectStore.delete_many): S3's own most
AT_ONCE = 128 * 1024 * 1024   # sealed bytes a pull or a push has on their way at most (each file is in memory open and sealed)
AGAIN = (1, 3, 9)   # seconds until a call the store did not take is made again (ProjectStore._ask)
AGAIN_MOST = 90   # ... and what a task spends on such calls and the waits after them, in all: then each call is made once
BUSY = ("SlowDown", "TooManyRequests", "RequestTimeout")   # answers that pass by themselves whatever their status (S3's time-out is a 400)


def make_client(endpoint, key_id, secret, region="auto"):
    """A boto3 S3 client for R2 (or any S3 endpoint). Imported here so nothing else needs boto3."""
    import boto3                                    # noqa: PLC0415 (only in the cloud image)
    from botocore.config import Config              # noqa: PLC0415
    return boto3.client("s3", endpoint_url=endpoint, aws_access_key_id=key_id, aws_secret_access_key=secret,
                        region_name=region, config=Config(retries={"max_attempts": 5, "mode": "standard"}, max_pool_connections=max(CALLS, OPENING)))


R2_ENV = ("R2_ENDPOINT", "R2_ACCESS_KEY_ID", "R2_SECRET_ACCESS_KEY", "R2_BUCKET")


def from_env(env=None):
    """(client, bucket) from R2_ENDPOINT, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, R2_BUCKET (a Modal Secret)."""
    env = os.environ if env is None else env
    missing = [k for k in R2_ENV if not env.get(k)]
    if missing:
        raise RuntimeError("missing settings: " + ", ".join(missing))
    return make_client(env["R2_ENDPOINT"], env["R2_ACCESS_KEY_ID"], env["R2_SECRET_ACCESS_KEY"]), env["R2_BUCKET"]


class NoSuchKey(KeyError):
    pass


def _missing(e):
    """Is this a "no such key" answer (boto3: ClientError NoSuchKey / 404; FolderClient: NoSuchKey)?"""
    return isinstance(e, NoSuchKey) or "NoSuchKey" in repr(e) or "404" in repr(e) or "Not Found" in repr(e)


def _passes(e):
    """Does this failure pass by itself: the store is busy or broken for a moment (5xx, 429), or gave no answer, or half of one? Never one
    that stays: no such key, an access refused, a call it does not have (501)."""
    r = getattr(e, "response", None)
    if isinstance(r, dict):   # (botocore's ClientError)
        status = (r.get("ResponseMetadata") or {}).get("HTTPStatusCode") or 0
        return status >= 500 and status != 501 or status == 429 or (r.get("Error") or {}).get("Code") in BUSY
    b, u = sys.modules.get("botocore.exceptions"), sys.modules.get("urllib3.exceptions")
    return isinstance(e, (ConnectionError, TimeoutError) + ((b.ConnectionError, b.HTTPClientError, b.IncompleteReadError) if b else ())
                      + ((u.HTTPError,) if u else ()))


class FolderClient:
    """The six client methods on a local folder (one subfolder per bucket): the tests' store and a local dry run of the
    pipeline (`python -m deploy.pipeline --bucket-dir …`). ETag = the MD5 in quotes, as S3 gives it for a single PUT."""

    def __init__(self, root):
        self.root = os.path.abspath(root)

    def _path(self, bucket, key):
        return local_path(os.path.join(self.root, bucket), key)

    @staticmethod
    def _meta(p, key):
        st = os.stat(p)
        with open(p, "rb") as f:
            etag = '"' + hashlib.md5(f.read()).hexdigest() + '"'
        return {"Key": key, "Size": st.st_size, "ETag": etag,
                "LastModified": datetime.datetime.fromtimestamp(st.st_mtime, datetime.timezone.utc)}

    def list_objects_v2(self, Bucket, Prefix="", ContinuationToken=None, MaxKeys=1000):
        base = os.path.join(self.root, Bucket)
        keys = []
        for d, dirs, names in os.walk(base):
            dirs.sort()
            for n in names:
                if n.endswith(".part"):
                    continue
                k = os.path.relpath(os.path.join(d, n), base).replace(os.sep, "/")
                if k.startswith(Prefix):
                    keys.append(k)
        keys.sort()
        start = int(ContinuationToken or 0)
        page = keys[start:start + MaxKeys]
        out = {"Contents": [self._meta(self._path(Bucket, k), k) for k in page], "KeyCount": len(page),
               "IsTruncated": start + MaxKeys < len(keys)}
        if out["IsTruncated"]:
            out["NextContinuationToken"] = str(start + MaxKeys)
        return out

    def head_object(self, Bucket, Key):
        p = self._path(Bucket, Key)
        if not os.path.isfile(p):
            raise NoSuchKey(Key)
        m = self._meta(p, Key)
        return {"ContentLength": m["Size"], "ETag": m["ETag"], "LastModified": m["LastModified"]}

    def get_object(self, Bucket, Key):
        h = self.head_object(Bucket, Key)
        with open(self._path(Bucket, Key), "rb") as f:
            h["Body"] = io.BytesIO(f.read())
        return h

    def put_object(self, Bucket, Key, Body, ContentType=None, **_):
        p = self._path(Bucket, Key)
        os.makedirs(os.path.dirname(p), exist_ok=True)
        data = Body.read() if hasattr(Body, "read") else Body
        with open(p + ".part", "wb") as f:
            f.write(data if isinstance(data, bytes) else str(data).encode("utf-8"))
        os.replace(p + ".part", p)
        return {"ETag": self._meta(p, Key)["ETag"]}

    def delete_object(self, Bucket, Key):
        try:
            os.remove(self._path(Bucket, Key))
        except FileNotFoundError:
            pass
        return {}

    def delete_objects(self, Bucket, Delete):
        if len(Delete["Objects"]) > DELETES:
            raise ValueError("too many keys in one call")
        for o in Delete["Objects"]:
            self.delete_object(Bucket=Bucket, Key=o["Key"])
        return {}


# ---------------------------------------------------------------- local files
def _ts(v):
    if isinstance(v, datetime.datetime):
        return v.timestamp()
    return float(v or 0)


def _etag_md5(etag):
    """The MD5 an ETag stands for, or None for a multipart upload's ETag ("<md5>-<parts>")."""
    e = str(etag or "").strip('"').lower()
    return e if re.fullmatch(r"[0-9a-f]{32}", e) else None


def digest(path):
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for b in iter(lambda: f.read(1 << 20), b""):
            h.update(b)
    return h.hexdigest()


def _size(root, rel):
    try:
        return os.path.getsize(local_path(root, rel))
    except OSError:
        return 0


def walk(root):
    """{rel: (size, mtime_ns)} of a project folder, with the rules of headless.Session.files (no .tmp, no dl_tmp/)."""
    out = {}
    if not os.path.isdir(root):
        return out
    for base, dirs, names in os.walk(root):
        dirs[:] = sorted(d for d in dirs if d not in SKIP_DIRS)
        for n in names:
            if n.endswith(".tmp"):
                continue
            p = os.path.join(base, n)
            st = os.stat(p)
            out[os.path.relpath(p, root).replace(os.sep, "/")] = (st.st_size, st.st_mtime_ns)
    return out


def changed(root, rel, stat, base):
    """Has the file at root/rel (now `stat` = (size, mtime_ns)) changed since the pull recorded `base[rel]` =
    (size, mtime_ns, sha256)? A file the core rewrote with the same bytes is not changed."""
    b = base.get(rel)
    if b is None:
        return True
    if (b[0], b[1]) == tuple(stat):
        return False
    return b[0] != stat[0] or digest(local_path(root, rel)) != b[2]


# ---------------------------------------------------------------- side by side
_here = threading.local()   # .off: the Event that ends this thread's waits (ProjectStore._ask)


def ask_once():
    """From now on this thread's calls to the store, and those it has made side by side, are made once: for writes that the next one says
    again (pipeline._Progress), so they neither wait with a lock in hand nor spend the task's AGAIN_MOST."""
    _here.off = threading.Event()
    _here.off.set()


class Side(futures.ThreadPoolExecutor):
    """Threads for calls to the store side by side. `off` is set when one of them fails and when they are left: the waits of the others
    end at once then. Left (`with`), what was not begun never is, and what is on its way is waited for."""

    def __init__(self, n):
        self.off, mine = threading.Event(), getattr(_here, "off", None)
        super().__init__(n, initializer=setattr, initargs=(_here, "off", mine if mine is not None and mine.is_set() else self.off))

    def submit(self, f, *a):
        def run():
            try:
                return f(*a)
            except BaseException:
                self.off.set()
                raise
        return super().submit(run)

    def __exit__(self, *_):
        self.off.set()
        self.shutdown(wait=True, cancel_futures=True)


def abreast(rels, one, apart=None, largest=0):
    """one(rel) for each of `rels`: those with the same apart(rel) one after another, in their order, the others side by
    side, CALLS at a time (fewer where the largest of them, `largest` bytes, would put more than AT_ONCE on their way).
    Without `apart`, or where all are one's, they go one after another in the calling thread, with no thread of their own.
    One that fails: none is begun after it, those on their way are waited for, and the error is raised (of several the
    first in the order of `rels`); so nothing goes on once this has returned or raised."""
    lines = {}
    for rel in rels:
        lines.setdefault(apart(rel) if apart else None, []).append(rel)
    if len(lines) < 2:
        for rel in rels:
            one(rel)
        return

    def line(mine):
        for rel in mine:
            if pool.off.is_set():
                return
            one(rel)

    with Side(max(1, min(CALLS, len(lines), AT_ONCE // max(1, largest)))) as pool:
        for f in [pool.submit(line, mine) for mine in lines.values()]:
            f.result()


# ---------------------------------------------------------------- the store
class Closed(RuntimeError):
    """This task writes no more (ProjectStore._may)."""


class ProjectStore:
    """One project's two prefixes in one bucket; nothing outside them can be reached through it. `ck` = the project key
    of the opened task (set by the pipeline; dropped when the task ends): every read and write but status.json is sealed
    under it, bound to the job id and the object name."""

    def __init__(self, client, bucket, user, job, ck=None):
        self.client, self.bucket = client, bucket
        self.user, self.job = check_user(user), check_job(job)
        self.in_prefix, self.ch_prefix = in_prefix(user, job), ch_prefix(user, job)
        self.ck = ck
        self.puts = self.gets = self.deletes = 0
        self.guard, self.spent, self.spent_to = threading.Lock(), 0.0, 0.0   # (_spend)
        self.shut, self.lease = False, None   # (_may)

    def _need_ck(self):
        if self.ck is None:
            raise RuntimeError("no project key")
        return self.ck

    # -------------------------------------------------- raw
    def _may(self):
        """Asked before every write and every removal, each try of it: `shut` = the task is over for this container (a long run
        left open: its next start may be at work); lease() = may it still write (pipeline._Run.leased)?"""
        if self.shut or (self.lease is not None and not self.lease()):
            raise Closed("this task writes no more")

    def _change(self, call):
        """A call that changes the store."""
        def one():
            self._may()
            return call()
        return self._ask(one)

    def _ask(self, call):
        """call() = one call to the store, made again after AGAIN's seconds as long as its failure is one that passes. The client's own tries
        come out of one small allowance for all its calls (botocore's retry quota): a store that takes nothing for two seconds uses
        it up when CALLS calls fail at once. Made twice, each of these calls has done what it does once: the same bytes to the
        same key, the same key removed. A wait ends at once, with the failure it followed, when a call beside it has failed for
        good or its caller has left (Side); in the calling thread whatever is raised there ends it (a cancelled task)."""
        off = getattr(_here, "off", None) or threading.Event()
        for wait in (*AGAIN, None):
            t0 = time.monotonic()
            try:
                return call()
            except Exception as e:   # noqa: BLE001 (raised here unless it is to be asked again)
                if wait is None or off.is_set() or not _passes(e) or not self._spend(t0, wait) or off.wait(wait):
                    raise

    def _spend(self, t0, wait):
        """Is there time left for the failed call begun at `t0` and the wait after it? AGAIN_MOST seconds for the whole task, what lies side
        by side counted once. So a task whose store stays away ends within its own limit (modal_app LIGHT, TIMEOUT), and a call that
        only ended after the client's own time-outs (five of a minute each) is not made again."""
        end = time.monotonic() + wait
        with self.guard:
            more = max(0.0, end - max(t0, self.spent_to))
            if self.spent + more > AGAIN_MOST:
                return False
            self.spent, self.spent_to = self.spent + more, max(end, self.spent_to)
            return True

    def _list(self, prefix):
        out, token = [], None
        while True:
            kw = {"Bucket": self.bucket, "Prefix": prefix}
            if token:
                kw["ContinuationToken"] = token
            r = self._ask(lambda: self.client.list_objects_v2(**kw))   # noqa: B023 (called at once)
            for o in r.get("Contents") or []:
                if o["Key"].startswith(prefix):   # the prefix ends with "/": job "j1" never lists "j10"
                    out.append(o)
            if not r.get("IsTruncated"):
                return out
            token = r.get("NextContinuationToken")

    def _get(self, key):
        data = self._ask(lambda: self.client.get_object(Bucket=self.bucket, Key=key)["Body"].read())   # (one that breaks off: whole again)
        self.gets += 1
        return data

    def _put(self, key, data, ctype):
        if not (key.startswith(self.in_prefix) or key.startswith(self.ch_prefix)):
            raise ValueError("key outside this project")
        self._change(lambda: self.client.put_object(Bucket=self.bucket, Key=key, Body=data, ContentType=ctype))
        self.puts += 1

    def exists(self, rel):
        try:
            self._ask(lambda: self.client.head_object(Bucket=self.bucket, Key=ch_key(self.user, self.job, rel)))
            return True
        except Exception as e:   # noqa: BLE001
            if _missing(e):
                return False
            raise

    def gone(self, uploads=False):
        """Does the store hold nothing at all of the project (`uploads`: and none of its uploads either)? So it is once
        the project was deleted: the Worker writes a project's first status.json before it sends its first task."""
        return not self._list(self.ch_prefix) and not (uploads and self._list(self.in_prefix))

    # -------------------------------------------------- clear: status.json
    def read_status(self):
        """The project's clear status.json (the Worker's or an earlier task's) or None."""
        try:
            data = self._get(ch_key(self.user, self.job, STATUS))
        except Exception as e:   # noqa: BLE001
            if _missing(e):
                return None
            raise
        try:
            obj = json.loads(data.decode("utf-8"))
        except (UnicodeDecodeError, ValueError):
            return None
        return obj if isinstance(obj, dict) else None

    def write_status(self, obj):
        self._put(ch_key(self.user, self.job, STATUS), json.dumps(check_status(obj)).encode("ascii"),
                  "application/json")

    # -------------------------------------------------- sealed
    def get_sealed(self, rel):
        """A sealed project object (`ch/…/<rel>`) opened -> plaintext bytes (CryptError when it does not open)."""
        key = ch_key(self.user, self.job, rel)
        return crypt.decrypt_bytes(self._need_ck(), self._get(key), self.job, rel)

    def read_sealed_json(self, rel):
        """A sealed JSON project object, or None when the store does not have it."""
        key = ch_key(self.user, self.job, rel)
        try:
            blob = self._get(key)
        except Exception as e:   # noqa: BLE001
            if _missing(e):
                return None
            raise
        return crypt.decrypt_json(self._need_ck(), blob, self.job, rel)

    def put_sealed(self, rel, data):
        if rel in CLEAR:
            raise ValueError("a clear object cannot be sealed")
        self._put(ch_key(self.user, self.job, rel), crypt.encrypt_bytes(self._need_ck(), data, self.job, rel), SEALED_TYPE)

    def put_sealed_json(self, rel, obj):
        if rel in CLEAR:
            raise ValueError("a clear object cannot be sealed")
        self._put(ch_key(self.user, self.job, rel), crypt.encrypt_json(self._need_ck(), obj, self.job, rel), SEALED_TYPE)

    # -------------------------------------------------- uploads
    def upload_names(self):
        """{object name: sealed size} of `in/<user>/<job>/` (only f001… and manifest; anything else is ignored)."""
        out = {}
        for o in self._list(self.in_prefix):
            name = o["Key"][len(self.in_prefix):]
            if name == MANIFEST or UPLOAD_RE.fullmatch(name):
                out[name] = int(o.get("Size") or 0)
        return out

    def pull_inputs(self, page_ext, archive_ext, max_files=1000, max_bytes=0):
        """The uploads, opened in memory, in the manifest's order -> [(neutral name, plaintext bytes)].
        The neutral name = the position (0001, 0002 …; the core takes uploads in name order) + the real name's
        extension when it is in page_ext or archive_ext (the core's kinds: pipeline.PAGE_EXT and UPLOAD_EXT, no default
        here, so no caller can pass an old list) and ".bin" otherwise (the core ignores it). The real names never
        leave this function: no file name the user gave reaches the core, a path, a log line or an object name.
        max_bytes (0 = no limit): the most sealed bytes the uploads may have together; checked on the listing's sizes
        before one upload is fetched (each is opened in memory and stays there until the core has taken it).
        They are fetched side by side (abreast), once the whole manifest is known to be good: a start of 60 pages waited half
        a minute for them, one after another.
        Raises ValueError("no_uploads" | "bad_manifest" | "the project's files are too big together: …") and CryptError."""
        names = self.upload_names()
        if MANIFEST not in names:
            raise ValueError("no_uploads")
        if max_bytes and sum(names.values()) > max_bytes:
            raise ValueError(f"the project's files are too big together: at most {max_bytes // (1024 * 1024)} MB")
        man = crypt.decrypt_json(self._need_ck(), self._get(self.in_prefix + MANIFEST), self.job, MANIFEST)
        files = man.get("files") if isinstance(man, dict) and man.get("v") == 1 else None
        if not isinstance(files, list) or not files or len(files) > max_files:
            raise ValueError("bad_manifest")
        want, got = {}, {}
        for i, f in enumerate(files, 1):
            obj = f.get("obj") if isinstance(f, dict) else None
            if not isinstance(obj, str) or not UPLOAD_RE.fullmatch(obj) or obj in want or obj not in names \
                    or not isinstance(f.get("name"), str) or not isinstance(f.get("size"), int) or isinstance(f.get("size"), bool):
                raise ValueError("bad_manifest")
            ext = os.path.splitext(f["name"])[1].lower()
            want[obj] = (f"{i:04d}{ext if ext in tuple(page_ext) + tuple(archive_ext) else '.bin'}", f["size"])

        def one(obj):
            data = crypt.decrypt_bytes(self._need_ck(), self._get(in_key(self.user, self.job, obj)), self.job, obj)
            if len(data) != want[obj][1]:
                raise ValueError("bad_manifest")
            got[obj] = data

        abreast(want, one, lambda obj: obj, max(names[obj] for obj in want))
        return [(name, got[obj]) for obj, (name, _) in want.items()]

    # -------------------------------------------------- the project
    def project_objects(self):
        """{rel: listing entry} of the project's own sealed files (status / key / meta / detail stay in the store; the
        browser's own folders, BROWSER_DIRS, are never part of a task: so they are never pulled, and a file missing
        locally is never taken for one the run removed)."""
        objs = {}
        for o in self._list(self.ch_prefix):
            rel = o["Key"][len(self.ch_prefix):]
            if rel in STORE_ONLY or browser_owned(rel):
                continue
            check_rel(rel)
            if rel.split("/")[0] in SKIP_DIRS or rel.endswith(".tmp"):
                continue
            objs[rel] = o
        return objs

    def pull_project(self, root, objs=None, placeholder=None, mtimes=None):
        """Open `ch/<user>/<job>/` into the (empty, memory-backed) folder `root`. `placeholder(rel)` -> True: an empty
        file stands in for that object (an edit of one page needs the other pages' pictures to exist, not their bytes);
        `mtimes` = {rel: time} to set (the pictures' versions the page shows), else the store's time.
        The objects are asked for side by side (abreast): an answer takes the store about half a second, whatever its size, and one page's ↶ needs the
        small files of every page (36 files of a 2-page project, about 1,860 of a 60-page one with 10 steps a page). The
        first that fails, in the names' order, is raised: nothing more is asked for then, and those on their way are waited
        for, so nothing is written into `root` once this has returned or raised.
        -> (stat {"downloaded", "placeholders", "objects", "bytes"}, base {rel: (size, mtime_ns, sha256)})."""
        objs = self.project_objects() if objs is None else objs
        got = {}

        def one(rel, stand=False):
            p = local_path(root, rel)
            data = b"" if stand else self.get_sealed(rel)
            with open(p, "wb") as f:
                f.write(data)
            t = (mtimes or {}).get(rel) or _ts(objs[rel].get("LastModified"))
            if t:
                os.utime(p, (t, t))
            st = os.stat(p)
            got[rel] = (st.st_size, st.st_mtime_ns, hashlib.sha256(data).hexdigest())

        for d in sorted({os.path.dirname(local_path(root, rel)) for rel in objs}):
            os.makedirs(d, exist_ok=True)
        stands = {rel for rel in objs if placeholder and placeholder(rel)}
        largest = max((int(objs[rel].get("Size") or 0) for rel in objs if rel not in stands), default=0)
        for rel in stands:
            one(rel, stand=True)
        abreast(sorted(set(objs) - stands), one, lambda rel: rel, largest)
        base = {rel: got[rel] for rel in sorted(objs)}
        return {"downloaded": len(objs) - len(stands), "placeholders": len(stands), "objects": len(objs), "bytes": sum(b[0] for b in base.values())}, base

    def push_files(self, root, rels, done=None, apart=None):
        """Seal and upload project files (paths relative to root) to `ch/<user>/<job>/<rel>`; a file gone meanwhile is
        skipped; a file under BROWSER_DIRS is never sent (the browser's sealed object stays as it is).
        They go one after another in the order given; with `apart` (a function of the path) only those with the same
        apart(rel) do, the others side by side (abreast).
        -> {rel: (size, mtime_ns) as sent}; `done` (a dict) is that answer filled as each file goes, so a caller still
        has it when an upload raises half-way."""
        done = {} if done is None else done

        def one(rel):
            p = local_path(root, rel)
            try:
                st = os.stat(p)
                with open(p, "rb") as f:
                    data = f.read()
            except FileNotFoundError:
                return
            self.put_sealed(rel, data)
            done[rel] = (st.st_size, st.st_mtime_ns)

        mine = [rel for rel in rels if not (rel in STORE_ONLY or browser_owned(rel))]
        abreast(mine, one, apart, max((_size(root, rel) for rel in mine), default=0) if apart else 0)
        return done

    def delete(self, rels, done=None, apart=None):
        """Remove project files from the store (a file the run removed locally, e.g. a page being done again); never one
        under BROWSER_DIRS. `apart` as in push_files. -> the paths removed; `done` (a list) is that answer filled as each
        goes."""
        done = [] if done is None else done

        def one(rel):
            self._change(lambda: self.client.delete_object(Bucket=self.bucket, Key=ch_key(self.user, self.job, rel)))
            self.deletes += 1
            done.append(rel)

        abreast([rel for rel in rels if not (rel in STORE_ONLY or browser_owned(rel))], one, apart)
        return done

    def delete_many(self, rels):
        """As delete, for up to a whole project's files and in no order: DELETES of them a call. What a call does not remove (it
        is refused, or its answer names a file) goes one by one, CALLS side by side, and raises as delete does."""
        rels = [r for r in rels if r not in STORE_ONLY and not browser_owned(r)]
        if not rels:
            return

        def call(part):
            key = {ch_key(self.user, self.job, r): r for r in part}
            try:
                got = self._change(lambda: self.client.delete_objects(Bucket=self.bucket, Delete={"Objects": [{"Key": k} for k in key], "Quiet": True}))
                return [key[e["Key"]] for e in got.get("Errors") or ()]
            except Exception:   # noqa: BLE001 (a store without this call, or an answer that is not understood)
                return part

        with Side(CALLS) as pool:
            left = [r for part in pool.map(call, [rels[k:k + DELETES] for k in range(0, len(rels), DELETES)]) for r in part]
            alone = [pool.submit(self.delete, [r]) for r in left]
            futures.wait(alone)   # (one that fails keeps none of the others)
            for f in alone:
                f.result()
        self.deletes += len(rels) - len(left)


PROBE_USER, PROBE_JOB = "deploy-check", "probe"   # the one test key of `probe`: ch/deploy-check/probe/probe.txt


def probe(client, bucket):
    """The first check of a real bucket (RUNBOOK; `modal run deploy/modal_app.py::r2_check`): put, head, list, get and
    delete one small object with the calls the pipeline uses, under ch/deploy-check/probe/ only (a fixed text, no user
    content). `many` = whether the store removes two in one call (informational: ProjectStore.delete_many does without).
    Also tells whether the store's ETag of a single PUT is the MD5 (informational: the sealed pipeline no
    longer relies on it).
    -> {"ok", "steps": {step: "ok" | "FAILED …"}, "etag_is_md5": bool | None, "many", "bucket"} (no key or secret in it)."""
    key = ch_key(PROBE_USER, PROBE_JOB, "probe.txt")
    body = ("willtoon deploy check " + datetime.datetime.now(datetime.timezone.utc).isoformat()).encode()
    md5 = hashlib.md5(body).hexdigest()
    out = {"ok": False, "bucket": bucket, "key": key, "steps": {}, "etag_is_md5": None, "many": ""}

    def step(name, f):
        try:
            r = f()
            out["steps"][name] = "ok"
            return r
        except Exception as e:   # noqa: BLE001 (reported; the next steps still run where they can)
            out["steps"][name] = f"FAILED {e.__class__.__name__}: {e}"[:300]
            return None

    step("put", lambda: client.put_object(Bucket=bucket, Key=key, Body=body, ContentType="text/plain"))
    h = step("head", lambda: client.head_object(Bucket=bucket, Key=key))
    if h is not None:
        out["etag_is_md5"] = _etag_md5(h.get("ETag")) == md5

    def listed():
        r = client.list_objects_v2(Bucket=bucket, Prefix=ch_prefix(PROBE_USER, PROBE_JOB))
        if key not in [o["Key"] for o in r.get("Contents") or []]:
            raise RuntimeError("the key is not in the listing")
    step("list", listed)

    def got():
        if client.get_object(Bucket=bucket, Key=key)["Body"].read() != body:
            raise RuntimeError("the object read back differs")
    step("get", got)
    step("delete", lambda: client.delete_object(Bucket=bucket, Key=key))

    def gone():
        try:
            client.head_object(Bucket=bucket, Key=key)
        except Exception:   # noqa: BLE001 (boto3: ClientError 404; FolderClient: NoSuchKey)
            return
        raise RuntimeError("still there after delete")
    step("gone", gone)
    out["ok"] = all(v == "ok" for v in out["steps"].values())

    def many():
        two = [ch_key(PROBE_USER, PROBE_JOB, f"many{k}.txt") for k in (1, 2)]
        try:
            for k in two:
                client.put_object(Bucket=bucket, Key=k, Body=body, ContentType="text/plain")
            bad = client.delete_objects(Bucket=bucket, Delete={"Objects": [{"Key": k} for k in two], "Quiet": True}).get("Errors")
            if bad:
                raise RuntimeError(f"not removed: {len(bad)}")
            r = client.list_objects_v2(Bucket=bucket, Prefix=ch_prefix(PROBE_USER, PROBE_JOB))
            if {o["Key"] for o in r.get("Contents") or []} & set(two):
                raise RuntimeError("still there after the call")
        except Exception:
            for k in two:
                client.delete_object(Bucket=bucket, Key=k)
            raise
    step("many", many)
    out["many"] = out["steps"].pop("many")
    return out


def clear_dir(path):
    """Remove a folder the pipeline made itself (its memory folder of one task)."""
    shutil.rmtree(path, ignore_errors=True)
