# SPDX-License-Identifier: AGPL-3.0-only
"""Projects of more than 200 pages (deploy/longrun.py, handed to pipeline.work as `long`), with a real pipeline.work, the
headless session, the stand-in worker and model, a folder-backed store and small numbers (more than 3 pages are "large"):
- the numbers themselves: a run's own end by its pages, who may go on late, how often a start may find nothing new;
- the switch: without `long`, and for a project of up to `small` pages with it, the store gets what it always got;
- the container is taken away (the signal; also when the page workers get it first) or dies, at every stage of a run:
  while the uploads are fetched, read, looked at again, erased, translated, lettered, while the last files go and between
  the record and the end. The same task again ends as if nothing had been: every page, every credit once, nothing asked of
  the model again that the store has;
- it comes back late: 31 minutes and more after it arrived, by the age of its last sign of life; over a newer task's status
  never;
- three starts in a row that bring nothing new end the run, one that brings something starts the count anew;
- a run that hangs, takes too long, can't reach the store, fails once, fails for good; one that a person ended;
- a strip whose pieces are on their way into the store, cut off after every write;
- a strip left half in the store, of every size, with and without `long`: by a container that dies, by a store that refuses
  its pictures or its readings, by an earlier version; what only looks like one stays as it is;
- the page data goes a few times only, every picture and every sign of life goes;
- deploy/modal_app.py with and without the deploy's word for big projects;
- with the real numbers a .zip of 201 pages, once undisturbed and once dead at every stage (LONGRUN_ALL=1: 200, 201, 499, 500 and
  501 pages as pictures, .zip, PDF, strip and mixed, a price agreed on first, and dead at the first, a middle and the last page of
  every stage: more than an hour; LONGRUN_FORM="a .zip" takes one of the forms).
Made-up pages; no model, no GPU, no network. Usage: <python> tests/test_deploy_longrun.py [only the parts whose name holds this]
(LONGRUN_ALL=1: also the cuts of the strip after every single write.)"""
import hashlib
import json
import os
import signal
import subprocess
import sys
import threading
import time

from PIL import Image, ImageDraw

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..")))
from tests.fake_llm import Check, FakeLLM, make_cfg, page_png, tmp_root, zip_of  # noqa: E402
from transapp import headless  # noqa: E402
from transapp import jobs as core_jobs  # noqa: E402
from deploy import crypt, longrun, pipeline, r2sync  # noqa: E402
from tests import status_seen  # noqa: E402

status_seen.install()   # (every status.json written is checked by verify_stored at the end)

check = Check()
ONLY = sys.argv[1] if len(sys.argv) > 1 else ""
root = tmp_root("deploy_longrun_")
fake = FakeLLM().start()
for k in ("FAKE_WORKER_DELAY", "FAKE_WORKER_FAIL", "FAKE_WORKER_HOLD", "FAKE_WORKER_FAIL_ONCE", "FAKE_WORKER_FAIL_PAGE"):
    os.environ.pop(k, None)
B, U = "bucket", "u-1"
OPTS = {"src": "ja", "dst": "en", "finder": True}
AUTO = {"credits": 999, "read": 3, "box": 2, "art": 2, "pct": 100}
quiet = lambda *a: None   # noqa: E731
PEM, PUB = crypt.make_pipeline_keys()
CKS, WRITES, SAID, STAGES = {}, [], [], []
N = 5
seq = [0]


class Gone(BaseException):
    """The container is gone: nothing after it runs, nothing more reaches the store."""


def workers():
    """The processes this one has started."""
    out = subprocess.run(["ps", "-o", "pid=", "--ppid", str(os.getpid())], capture_output=True, text=True).stdout
    return [int(x) for x in out.split()]


class Client(r2sync.FolderClient):
    dead = False
    cut = None     # (word in the key, how many of them, "get" | "put" | "del" | "any" change, what happens then): once
    slow = 0.0     # every write takes so long
    deaf = False   # it takes no status.json
    n = 0

    def _at(self, what, key):
        c = self.cut
        if c and (c[2] == what or c[2] == "any" and what != "get") and c[0] in key:
            self.n += 1
            if self.n == c[1]:
                self.cut = None
                c[3]()

    def get_object(self, **kw):
        if self.dead:
            raise Gone()
        self._at("get", kw["Key"])
        return super().get_object(**kw)

    def put_object(self, **kw):
        if self.dead:
            raise Gone()
        if self.deaf and kw["Key"].endswith("/status.json"):
            raise RuntimeError("made up: the store takes no status")
        if self.slow:
            time.sleep(self.slow)
        r = super().put_object(**kw)
        WRITES.append((kw["Key"], kw["Body"], time.time()))
        self._at("put", kw["Key"])
        if self.dead:
            raise Gone()
        return r

    def delete_object(self, **kw):
        if self.dead:
            raise Gone()
        r = super().delete_object(**kw)
        WRITES.append((kw["Key"], None, time.time()))
        self._at("del", kw["Key"])
        if self.dead:
            raise Gone()
        return r

    def delete_objects(self, **kw):
        if self.dead:
            raise Gone()
        r = super().delete_objects(**kw)
        WRITES.append((" ".join(o["Key"] for o in kw["Delete"]["Objects"]), None, time.time()))
        return r


threading.excepthook = lambda a: None if issubclass(a.exc_type, Gone) else sys.__excepthook__(a.exc_type, a.exc_value, a.exc_traceback)
client = Client(os.path.join(root, "store"))
models = {}
os.makedirs(os.path.join(root, "finder_models"))
for k in ("server_bin", "model", "mmproj"):   # (stand-in files of the text finder: the stand-in worker never opens them)
    models["fast_" + k] = os.path.join(root, "finder_models", k)
    open(models["fast_" + k], "w").close()
os.environ["FAKE_FINDER_ADD"] = "1"
# (as the hosted job runs: the finder beside the reading, four pages at a time, two letterers)
cfg = make_cfg(os.path.join(root, "container"), fake.url, finder={"on": True, "ahead_readers": 2, **models}, gpu={"page_slots": 4, "letter_workers": 2},
               llm={"parallel": 4})


def taken():
    """The container is taken away: the signal, and seconds to go."""
    os.kill(os.getpid(), signal.SIGINT)


AT = [None]   # the run at work


def taken_all():
    """The same, the page workers get it first and the run hears of them before it hears of itself."""
    for p in workers():
        try:
            os.kill(p, signal.SIGINT)
        except OSError:
            pass
    this = AT[0]   # (a run that is through by then gets no signal, nor does what comes after it)
    threading.Timer(0.25, lambda: AT[0] is this and taken()).start()


def dies():
    client.dead = True
    os.kill(os.getpid(), signal.SIGINT)   # (only so that this test's process goes on)


# ---------------------------------------------------------------- the tasks
worker0 = core_jobs.Jobs._worker


def noted(self, jid, cmd, pages, state, **kw):
    STAGES.append((cmd, len(pages)))
    return worker0(self, jid, cmd, pages, state, **kw)


core_jobs.Jobs._worker = noted


def factory(cfg_t, user, on_event, log):
    return headless.Session(cfg_t, user=user, on_event=on_event, log=quiet)


def task(job, action, fields=None, ago=0, **extra):
    """ago: it was sent and arrived so many seconds ago"""
    ck = CKS.setdefault(job, os.urandom(32))
    at = int(time.time()) - ago
    env = crypt.seal_task(PUB, ck, U, job, action, fields or {}, at)
    return {"user": U, "job": job, "action": action, "envelope": env, "arrived": at, "bx": 1, **extra}


def small(**kw):
    """The numbers of these tests: more than 3 pages are a large project."""
    return longrun.Long(**{**dict(small=3, tick=0.05, save=0.2, grace=0.5, leave=6.0), **kw})


def run(tk, long=None, throttle=0.05, cut=None, max_wait=pipeline.MAX_WAIT):
    """-> the result, or {"raised": what ended the run}"""
    del WRITES[:], SAID[:], STAGES[:]
    client.cut, client.n, AT[0] = cut, 0, object()
    try:
        return pipeline.work(tk, (client, B), cfg, [PEM], session_factory=factory, throttle=throttle, log=SAID.append,
                             mem_dir=os.path.join(root, "mem"), require_memory=False, build="abc123", long=long, max_wait=max_wait)
    except BaseException as e:   # noqa: BLE001
        return {"raised": type(e).__name__}
    finally:
        AT[0], client.dead, client.cut, client.slow, client.deaf = None, False, None, 0.0, False


def keys(ch):
    listed = client.list_objects_v2(Bucket=B, Prefix=ch, MaxKeys=100000).get("Contents") or []
    return sorted(o["Key"][len(ch):] for o in listed)


def raw(key):
    return client.get_object(Bucket=B, Key=key)["Body"].read()


def plain(ch, rel):
    job = ch.split("/")[2]
    return crypt.decrypt_bytes(CKS[job], raw(ch + rel), job, rel)


def status(ch):
    return json.loads(raw(ch + "status.json"))


def set_status(ch, **kw):
    client.put_object(Bucket=B, Key=ch + "status.json", Body=json.dumps({**status(ch), **kw}).encode())


def statuses(ch):
    return [json.loads(b) for k, b, _ in WRITES if k == ch + "status.json"]


def pictures(ch):
    return [k[4:-4] for k in keys(ch) if k.startswith("out/") and k.endswith(".png")]


def made_of(ch):
    """What a person sees of the project and what its next step starts from: every page's picture, lines, reading."""
    out = {}
    for k in keys(ch):
        d = k.split("/")[0]
        if d in ("src", "src_orig", "masks", "clean", "out") and k.endswith(".png"):
            out[k] = hashlib.sha256(plain(ch, k)).hexdigest()[:12]
        elif d in ("layout", "trans"):
            units = json.loads(plain(ch, k)).get("units")
            out[k] = units if d == "layout" else {i: u.get("tr") for i, u in units.items()}
        elif d == "hist" and k.count("/") == 1:
            out[k] = len(json.loads(plain(ch, k)).get("steps") or [])
    return out


def money(st):
    return {k: st["bx"][k] for k in ("rd", "n", "a", "ok", "rf", "hy4")}


def new_id():
    seq[0] += 1
    return f"20261224-02{seq[0]:04d}_abcdef"


def upload(job, n=N, files=None):
    ck = CKS.setdefault(job, os.urandom(32))
    man = {"v": 1, "title": "made-up project", "files": []}
    for i, data in enumerate(files or [page_png(label=str(i)) for i in range(1, n + 1)], 1):
        obj, name = f"f{i:03d}", f"made-up page {i}.png"
        if isinstance(data, tuple):
            name, data = data
        client.put_object(Bucket=B, Key=f"in/{U}/{job}/{obj}", Body=crypt.encrypt_bytes(ck, data, job, obj))
        man["files"].append({"obj": obj, "name": name, "size": len(data)})
    client.put_object(Bucket=B, Key=f"in/{U}/{job}/manifest", Body=crypt.encrypt_json(ck, man, job, "manifest"))


def begin(n=N, files=None, held=None, ago=0, auto=999, **opts):
    """An uploaded project whose start may letter at once -> (its folder, the task)"""
    job = new_id()
    upload(job, n, files)
    return f"ch/{U}/{job}/", task(job, "start", {"title": "made-up", "quote_auto": auto}, options={**OPTS, **opts}, auto={**AUTO, "credits": auto}, max_pages=held or n, ago=ago)


def goes_on(ch, **extra):
    return task(ch.split("/")[2], "continue", {}, **extra)


mark = lambda tk: pipeline._task_mark(tk["envelope"])   # noqa: E731


def part(name):
    return ONLY in name


# ---------------------------------------------------------------- the numbers
if part("numbers"):
    L = longrun.Long()
    check([L.end_after(n, True) for n in (0, 1, 75, 200, 500)] == [6600, 3600, 3600, 6600, 13800],
          "a run's own end: 30 minutes and 24 seconds a page, an hour at least, before the container's 4 hours; not opened yet = 200 pages")
    check(L.end_after(500, False) == 3600 and longrun.Long(most=3000.0).end_after(500, True) == 3000.0,
          "... any other task: an hour; never later than the container's own limit")
    now, m = 1798000000.0, {"m": "a" * 24, "at": 1798000000 - 7200}
    s0 = {"open": 1, "n_pages": 201, "updated": now - 1499}
    check(L.goes_on(m, dict(m), s0, now), "two hours after it arrived, its own open status 24:59 old: it goes on")
    no = [(m, None, s0), (m, {**m, "m": "b" * 24}, s0), (m, dict(m), {**s0, "open": None}), (m, dict(m), {**s0, "n_pages": 200}),
          (m, dict(m), {**s0, "updated": now - 1500}), ({**m, "at": now - 6 * 3600}, dict(m), s0), (None, dict(m), s0), (m, dict(m), None),
          (m, dict(m), {**s0, "updated": True}), (m, dict(m), {**s0, "n_pages": "300"})]
    check(not any(L.goes_on(*x, now) for x in no), "no status, another task's, an ended one, 200 pages, a sign 25 minutes old, 6 hours after it arrived: no")
    st = longrun.Starts(L, {}, False)
    check(st.now == {"n": 1, "got": 0} and st.found(0), "the first start")
    st = longrun.Starts(L, {"again": {"n": 1, "got": 7}}, True)
    check(st.now == {"n": 2, "got": 7} and st.found(7), "the second one, nothing new")
    st = longrun.Starts(L, {"again": {"n": 2, "got": 7}}, True)
    check(st.now["n"] == 3 and not st.found(7), "the third one, nothing new: it ends")
    st = longrun.Starts(L, {"again": {"n": 2, "got": 7}}, True)
    check(st.found(8) and st.now == {"n": 1, "got": 8}, "... something new: it goes on, and the count starts anew")
    check(longrun.Starts(L, {"again": {"n": 2, "got": 7}}, False).now == {"n": 1, "got": 0}, "another task's count is not this one's")
    rels = ["job.json", "src/001.png", "src/002.png", "layout/001.json", "hist/s1.json", "src_orig/1.png"]
    check([longrun.made(rels[:k], {"timings": {"import": 1}} if k > 3 else None) for k in range(1, 7)] == [0, 1, 2, 4, 4, 4],
          "how far a project is: every page that came, every file made of one, every stage")
    check([longrun.share(n, L) for n in (201, 500)] == [6, 14], "the page data: every 6th page of 201, every 14th of 500 (at most 40 times)")
    try:
        longrun.Long(smal=3)
        bad = False
    except ValueError:
        bad = True
    check(bad, "a number that does not exist is refused")

# ---------------------------------------------------------------- the switch
if part("switch"):
    seen = {}
    for name, n, long in (("off", 3, None), ("on, 3 pages", 3, small()), ("off", N, None), ("on", N, small())):
        ch, tk = begin(n)
        res = run(tk, long)
        seen[name, n] = (made_of(ch), money(status(ch)), {k: v for k, v in status(ch).items() if k not in ("updated", "task", "rev", "again")},
                         [k for k in keys(ch)], res.get("state"))
        again = [s for s in statuses(ch) if "again" in s]
        check(res.get("state") == "done" and len(pictures(ch)) == n and bool(again) == (name == "on"),
              f"{name}: {n} pages lettered, `again` in a large project's status only ({len(again)})")
    check(seen["off", 3] == seen["on, 3 pages", 3], "a small project ends the same with the switch on")
    check(seen["off", N] == seen["on", N], "... and so does a large one: the same files, pictures, lines, counts")

# ---------------------------------------------------------------- taken away, or dead, at every stage
REF = {}


def whole(n=N, **kw):
    """What an undisturbed run leaves: (made_of, money)"""
    if n not in REF:
        ch, tk = begin(n, **kw)
        res = run(tk, small())
        assert res.get("state") == "done", (res, SAID)
        REF[n] = (made_of(ch), money(status(ch)))
    return REF[n]


STAGE = (("the uploads are fetched", ("/f003", 1, "get")), ("its pages are stored", ("/src/", 3, "put")), ("it reads", ("/layout/", 2, "put")),
         ("it looks again", ("/finder/", 2, "put")), ("it erases", ("/clean/", 2, "put")), ("it translates", ("/trans/", 2, "put")),
         ("it letters", ("/out/", 3, "put")), ("the last files go", ("/hist/", 2, "put")))


def back(ch, tk, what, long=None, **kw):
    """The same task again: it ends as if nothing had been."""
    ref, bill = whole()
    have = made_of(ch)
    asked = len(fake.requests)
    res = run(tk, long or small(), **kw)
    st, now = status(ch), made_of(ch)
    read = sum(n for c, n in STAGES if c == "detect")
    check(res.get("state") == "done" and "open" not in st and now == ref and money(st) == bill and len(pictures(ch)) == N,
          f"{what}, again: every page once, every box paid once ({res.get('state') or res}, {res.get('error_code')}, {money(st)['n']['app']} of "
          f"{bill['n']['app']} boxes, otherwise: {[k for k in {**ref, **now} if ref.get(k) != now.get(k)][:6]})")
    lay = sum(1 for k in have if k.startswith("layout/"))
    tr = sum(1 for k in have if k.startswith("trans/"))
    check(read == N - lay and (tr < N or len(fake.requests) == asked),
          f"... read again: {read} pages (the store had {lay}), asked of the model: {len(fake.requests) - asked} times ({tr} pages had their lines)")


if part("stages"):
    os.environ["FAKE_WORKER_DELAY"] = "0.1"
    whole()
    for what, at in STAGE:
        for how, act in (("taken away", taken), ("taken away, the workers first", taken_all), ("dead", dies)):
            ch, tk = begin()
            res = run(tk, small(), cut=(*at, act))
            st = status(ch)
            have = made_of(ch)
            if act is taken_all and what == "the last files go" and res.get("state") == "done":
                check(have == whole()[0] and money(st) == whole()[1] and "open" not in st, f"{how} while {what}: it was through before the signal came")
                continue
            ok = res.get("raised") in ("KeyboardInterrupt", "Gone") and st.get("open") == 1 and st["state"] in pipeline.STATES_ACTIVE \
                and st["task"]["m"] == mark(tk) and st["again"]["n"] == 1
            if "bill.json" in keys(ch):
                rec = json.loads(plain(ch, "bill.json"))
                ok = ok and mark(tk) not in (rec.get("ended") or [])
                ok = ok and not any(isinstance(p, dict) and p.get("f") for p in (rec.get("pages") or {}).values())
            if "job.json" in keys(ch):
                ok = ok and json.loads(plain(ch, "job.json")).get("state") != "failed"
            check(ok, f"{how} while {what}: open, nothing ended ({res.get('raised') or res.get('state')}, {st['state']}, {st['n_done']} done; {len(have)} files)")
            if act is not dies:
                check(st["n_done"] == len(pictures(ch)), f"... its count is the pictures in the store ({st['n_done']}, {len(pictures(ch))})")
            back(ch, tk, f"{how} while {what}")
    os.environ.pop("FAKE_WORKER_DELAY")

# ---------------------------------------------------------------- late
if part("late"):
    os.environ["FAKE_WORKER_DELAY"] = "0.1"

    def cut_late(arrived, sign, n=N):
        """A run that died while it lettered, `arrived` minutes ago, its last sign of life `sign` minutes ago."""
        ch, tk = begin(n, ago=int(60 * arrived))
        run(tk, small(), cut=("/out/", 3, "put", dies), max_wait=1e9)
        set_status(ch, updated=time.time() - 60 * sign)
        return ch, tk

    def nothing(ch, tk, what, long=None):
        before = {k: raw(ch + k) for k in keys(ch)}
        res = run(tk, long or small())
        check(res.get("refused") and not WRITES and before == {k: raw(ch + k) for k in keys(ch)}, f"{what}: nothing run, nothing written ({res.get('refused')})")

    for arrived, sign in ((5, 5), (24, 24), (31, 5), (130, 24), (355, 1)):
        ch, tk = cut_late(arrived, sign)
        back(ch, tk, f"{arrived} minutes after it arrived, {sign} after its last sign")
    for arrived, sign in ((31, 26), (31, 31), (130, 25.1), (361, 1)):
        nothing(*cut_late(arrived, sign), f"{arrived} minutes after it arrived, {sign} after its last sign")
    ch, tk = cut_late(31, 5)
    nothing(ch, tk, "31 minutes, the switch off", longrun.Long())   # (5 pages are a small project there)
    set_status(ch, task={"m": "c" * 24, "at": int(time.time()) - 60})
    nothing(ch, tk, "31 minutes, a newer task works")
    set_status(ch, task={"m": mark(tk), "at": tk["arrived"]}, open=1, updated=time.time())
    client.delete_object(Bucket=B, Key=ch + "status.json")
    nothing(ch, tk, "31 minutes, no status in the store")
    # settled by the Worker at 30 minutes, ▶ Continue pressed: the old task comes back while the new one waits, and after its end
    ch, tk = cut_late(65, 31)
    nothing(ch, tk, "65 minutes, a newer ▶ Continue waits for its card")
    res = run(goes_on(ch), small())
    check(res.get("state") == "done" and made_of(ch) == whole()[0] and money(status(ch)) == whole()[1], f"... the newer one ends the project ({res.get('state')}), every box paid once")
    nothing(ch, tk, "65 minutes, the newer ▶ Continue has ended")
    os.environ.pop("FAKE_WORKER_DELAY")

# ---------------------------------------------------------------- the starts are counted
if part("starts"):
    os.environ["FAKE_WORKER_DELAY"] = "0.1"
    ch, tk = begin()
    got = []
    for _ in range(3):   # (dead before the first page is read)
        res = run(tk, small(), cut=("/f005", 1, "get", dies))
        got.append((status(ch)["again"]["n"], status(ch)["state"], status(ch).get("open"), res.get("raised") or res.get("error_code")))
    check([g[0] for g in got] == [1, 2, 3] and got[2][1:] == ("failed", None, "no_news") and got[1][2] == 1,
          f"three starts that die while they fetch: the third ends the run before it fetches ({got})")
    check(money(status(ch))["n"]["app"] == 0 if "bx" in status(ch) else True, "... and nothing is paid")
    asked = len(fake.requests)
    res = run(tk, small())
    check(res.get("refused") == "outdated" and len(fake.requests) == asked, f"... a fourth one runs nothing ({res.get('refused')})")
    ch, tk = begin()
    run(tk, small(), cut=("/trans/", 1, "put", dies))
    seen = [status(ch)["again"]]
    had = len(pictures(ch))
    for _ in range(2):
        res = run(tk, small(), cut=("/layout/", 1, "get", dies))
        seen.append(status(ch)["again"])
    res = run(tk, small())
    st = status(ch)
    seen.append(st["again"])
    check([s["n"] for s in seen] == [1, 1, 2, 3] and st["state"] == "failed" and st["error_code"] == "no_news" and "open" not in st,
          f"three starts that die while they fetch the project: the one after them ends it ({seen}, {st['error_code']})")
    res = run(goes_on(ch), small())
    check(res.get("state") == "done" and made_of(ch) == whole()[0] and money(status(ch)) == whole()[1],
          f"... and ▶ Continue goes on from what there is ({res.get('state')})")
    ch, tk = begin()
    seen = []
    for at in (("/src/", 2, "put"), ("/layout/", 1, "put"), ("/finder/", 1, "put"), ("/clean/", 1, "put"), ("/trans/", 1, "put"), ("/out/", 1, "put"), None):
        res = run(tk, small(), cut=at and (*at, dies))
        seen.append(status(ch)["again"]["n"])
    check(res.get("state") == "done" and max(seen) <= 2, f"starts that each bring something may be many: {res.get('state')} at the 7th ({seen})")
    check(made_of(ch) == whole()[0] and money(status(ch)) == whole()[1], "... and the project is whole, every box paid once")
    ch, tk = begin(32)
    seen, res = [], {}
    while res.get("state") != "done" and len(seen) < 34:   # (dead while its pages go into the store, each time a page or some further)
        had = sum(k.startswith("src/") for k in keys(ch))
        res = run(tk, small(), cut=("/src/", 1 + had, "put", dies))
        seen.append((status(ch)["state"], status(ch)["again"]["n"], sum(k.startswith("src/") for k in keys(ch))))
        if status(ch).get("open") != 1:
            break
    check(len(seen) > 3 and max(s[1] for s in seen) == 1 and res.get("state") == "done" and len(pictures(ch)) == 32,
          f"a start that dies while it opens its files goes on as long as each try stores a new page: {res.get('state') or res} at the {len(seen)}th ({seen})")
    ch, tk = begin()
    seen = []
    for at in (("/src/", 2, "put"), ("/f005", 1, "get"), ("/f005", 1, "get"), None):
        res = run(tk, small(), cut=at and (*at, dies))
        seen.append(status(ch)["again"])
    check([s["n"] for s in seen] == [1, 1, 2, 3] and res.get("error_code") == "no_news" and "open" not in status(ch),
          f"... and the third in a row that brings none ends it ({seen}, {res.get('error_code')})")
    res = run(goes_on(ch), small())
    st = status(ch)
    check(res.get("state") == "awaiting" and st["note_code"] == "quote" and st["n_pages"] == N and st["bx"]["rd"]["app"] == N,
          f"... and \u25b6 Continue opens it, reads all its pages and shows the price ({res.get('state')}, {st['n_pages']} pages)")
    os.environ.pop("FAKE_WORKER_DELAY")

# ---------------------------------------------------------------- a run that ends itself
if part("ends"):
    hold = os.path.join(root, "hold")

    def held(n, long, after=1.5, **kw):
        """A run whose page worker says nothing more once the first picture is there."""
        ch, tk = begin(n, **kw)
        if os.path.exists(hold):
            os.remove(hold)
        os.environ["FAKE_WORKER_HOLD"] = hold
        t = time.time()
        res = run(tk, long, cut=("/out/", 1, "put", lambda: open(hold, "w").close()))
        os.environ.pop("FAKE_WORKER_HOLD")
        return ch, tk, res, time.time() - t

    whole()
    ch, tk, res, took = held(N, small(still=1.5))
    st = status(ch)
    had = len(pictures(ch))
    check(res.get("state") == "failed" and st["error_code"] == "no_news" and "open" not in st and 1 <= had < N and took < 60,
          f"nothing new for too long: it ends as failed, what is finished is there and paid ({st['error_code']}, {had} pictures, {took:.0f} s)")
    check(st["n_done"] == had and st["bx"]["n"]["app"] == 2 * had, f"... {st['bx']['n']['app']} boxes for {had} pages")
    check(sum(1 for s in SAID if "once more" in s) == 0, "... no repeat of its own after it")
    r2 = run(tk, small())
    check(r2.get("refused") == "outdated", "... the same task again: nothing")
    res = run(goes_on(ch), small())
    check(res.get("state") == "done" and made_of(ch) == whole()[0] and money(status(ch)) == whole()[1], f"... ▶ Continue goes on ({res.get('state')})")
    # its own end by the clock, also a small project's; no `again` there
    for n in (3, N):
        ch, tk, res, took = held(n, small(base=0.1, page=0.6, least=2.0, most=60.0))
        st = status(ch)
        check(res.get("state") == "failed" and st["error_code"] == "no_news" and took < 60 and ("again" in st) == (n == N) and st["n_done"] == len(pictures(ch)),
              f"{n} pages that take longer than their number explains: failed, {st['n_done']} done, {took:.0f} s")
        res = run(goes_on(ch), small())
        check(res.get("state") == "done" and len(pictures(ch)) == n, f"... ▶ Continue goes on ({res.get('state')})")
    # a slow but working one goes on
    os.environ["FAKE_WORKER_DELAY"] = "0.4"
    ch, tk = begin()
    res = run(tk, small(still=2.5))
    check(res.get("state") == "done", f"a slow run with news in between is left alone ({res.get('state')}, {res.get('seconds')} s)")
    os.environ.pop("FAKE_WORKER_DELAY")
    # the store takes no status: the run ends before the Worker settles it, and writes nothing over what follows
    os.environ["FAKE_WORKER_DELAY"] = "0.5"
    ch, tk = begin()
    t0 = time.time()
    res = run(tk, small(mute=1.0, lease=2.0), cut=("/layout/", 1, "put", lambda: setattr(client, "deaf", True)))
    st, late_ = status(ch), [k for k, _, at in WRITES if at > t0 + 30]
    check(st.get("open") == 1 and res.get("ok") is not True and res.get("seconds", 0) < 30 and not late_,
          f"no status accepted: the run ends itself ({res.get('state') or res.get('raised')}, {res.get('error_code')}, {res.get('seconds')} s)")
    last_ok = max(at for k, _, at in WRITES if k.endswith("/status.json"))
    check(not [k for k, _, at in WRITES if at > last_ok + 2.3], "... and after its time it writes nothing at all")
    os.environ.pop("FAKE_WORKER_DELAY")

# ---------------------------------------------------------------- a fault of ours, once and for good; a person's end
if part("faults"):
    ref = whole()
    os.environ["FAKE_WORKER_DELAY"] = "0.05"
    for stage in ("detect", "inpaint", "typeset"):
        os.environ["FAKE_WORKER_FAIL_ONCE"] = stage + ":003"
        ch, tk = begin()
        res = run(tk, small())
        said = sum(1 for s in SAID if "once more" in s)
        check(res.get("state") == "done" and made_of(ch) == ref[0] and money(status(ch)) == ref[1] and said <= 1,
              f"a fault while {stage}: the project is done all the same, each box paid once (repeats: {said})")
    os.environ.pop("FAKE_WORKER_FAIL_ONCE")
    os.environ["FAKE_WORKER_FAIL"] = "detect"
    for n, long, more in ((N, small(), 1), (3, small(), 0), (N, None, 0)):
        ch, tk = begin(n)
        res = run(tk, long)
        check(res.get("state") == "failed" and sum(1 for s in SAID if "once more" in s) == more and "open" not in status(ch),
              f"a fault every time, {n} pages{'' if long else ', the switch off'}: failed after {more} repeat ({res.get('error_code')})")
    os.environ.pop("FAKE_WORKER_FAIL")

    class Cancelled(BaseException):
        """What Modal raises in a task that a person cancels (another signal)."""

    def cancelled(num, frame):
        raise Cancelled()

    was = signal.signal(signal.SIGUSR1, cancelled)
    ch, tk = begin()
    res = run(tk, small(), cut=("/out/", 3, "put", lambda: os.kill(os.getpid(), signal.SIGUSR1)))
    signal.signal(signal.SIGUSR1, was)
    st = status(ch)
    check(res.get("raised") == "Cancelled" and "open" not in st and st["state"] == "failed", f"a task that a person cancels ends for good ({res}, {st['state']})")
    r2 = run(tk, small())
    check(r2.get("refused") == "outdated", "... and does not run again")
    os.environ.pop("FAKE_WORKER_DELAY")
    # an edit of a large project: as ever, also when it is taken away
    ch, tk = begin()
    run(tk, small())
    e = task(ch.split("/")[2], "edit", {"page": "001", "units": [{"id": 1, "tr": "By hand"}]})
    os.environ["FAKE_WORKER_DELAY"] = "1"
    res = run(e, small(), cut=("/trans/", 1, "put", taken))
    st = status(ch)
    os.environ.pop("FAKE_WORKER_DELAY")
    check("open" not in st and "again" not in st and st["state"] in ("done", "failed", "stopped"), f"an edit of a large project is no long run: it ends as ever ({res}, {st['state']})")
    check(signal.getsignal(signal.SIGINT) is signal.default_int_handler, "the signal's handler is as it was before the runs")

# ---------------------------------------------------------------- little time, a slow store
if part("leaves"):
    os.environ["FAKE_WORKER_DELAY"] = "0.1"
    ch, tk = begin()
    t = [0.0]

    def slow_end():
        t[0] = time.time()
        client.slow = 0.4
        taken()

    res = run(tk, small(leave=2.0, save=600.0), cut=("/trans/", 2, "put", slow_end))
    over, last = time.time() - t[0], max(at for _, _, at in WRITES) - t[0]
    st = status(ch)
    check(res.get("raised") == "KeyboardInterrupt" and st.get("open") == 1 and over < 8 and last < 3.2,
          f"a slow store: the run is left open in time ({over:.1f} s, its last write after {last:.1f} s)")
    first = next(k for k, _, at in WRITES if at > t[0] + 0.05 and k.startswith(ch))
    check(any(s.get("open") == 1 for s in statuses(ch)[-1:]), f"... its status is open ({first[len(ch):]} went first)")
    back(ch, tk, "left with little time")
    os.environ.pop("FAKE_WORKER_DELAY")

# ---------------------------------------------------------------- the page data, the signs of life
if part("data"):
    os.environ["FAKE_WORKER_DELAY"] = "0.15"
    ch, tk = begin(12)
    res = run(tk, small(details=4), throttle=0.0)
    n = sum(1 for k, _, _ in WRITES if k == ch + "detail.enc")
    pics = {k for k, b, _ in WRITES if k.startswith(ch + "out/") and k.endswith(".png") and b is not None}
    check(res.get("state") == "done" and len(pics) == 12 and n <= 4, f"12 pages, at most 4 times the page data: {n}; every picture went")
    seen = [s["n_done"] for s in statuses(ch)]
    check(seen == sorted(seen) and len(set(seen)) >= 5, f"... the count of finished pages goes on in between ({sorted(set(seen))})")
    ch, tk = begin(12)
    run(tk, None, throttle=0.0)
    m = sum(1 for k, _, _ in WRITES if k == ch + "detail.enc")
    check(m > n, f"... without the switch as often as ever ({m})")
    # signs of life while the project is fetched and nothing else is written
    ch, tk = begin()
    real = Client.get_object

    def slow(self, **kw):
        if "/f00" in kw["Key"]:
            time.sleep(0.4)
        return real(self, **kw)

    Client.get_object = slow
    run(tk, small(sign=0.25), throttle=0.05)
    Client.get_object = real
    first_src = next(at for k, _, at in WRITES if "/src/" in k)
    signs = [json.loads(b)["updated"] for k, b, at in WRITES if k == ch + "status.json" and at < first_src]
    check(len(signs) >= 2 and all(len(repr(s).split(".")[1]) <= 3 for s in signs), f"signs of life while the uploads are fetched ({len(signs)}), in milliseconds")
    os.environ.pop("FAKE_WORKER_DELAY")


# ---------------------------------------------------------------- a strip
def strip_png(h=7200, w=720):
    im = Image.new("RGB", (w, h), "white")
    d = ImageDraw.Draw(im)
    for k, y in enumerate(range(60, h - 500, 900)):
        d.rectangle([40, y, w - 40, y + 620], outline="black", width=4, fill=(200 - 9 * k, 210, 180 + 7 * k))
    from io import BytesIO
    b = BytesIO()
    im.save(b, "PNG")
    return b.getvalue()


if part("strip"):
    files = [strip_png(), strip_png(5400)]

    def strip():
        return begin(files=files, held=60, strip=True)

    ch, tk = strip()
    res = run(tk, small())
    ref, bill, order = made_of(ch), money(status(ch)), [k[len(ch):] for k, _, _ in WRITES if k.startswith(ch)]
    pages = len(pictures(ch))
    ch0, tk0 = strip()
    run(tk0, None)
    check(res.get("state") == "done" and pages > 3 and ref == made_of(ch0) and bill == money(status(ch0)), f"a strip of {pages} pages: the same with and without the switch")
    # where the pieces take the pictures' place
    at = [i for i, k in enumerate(order) if k.startswith(("src_orig/", "src/"))]
    first, last = at[2] if len(at) > 2 else 0, max(i for i in at) + 3
    step = 1 if os.environ.get("LONGRUN_ALL") == "1" else max(1, (last - first) // 6)
    bad, n = [], 0
    for how in (dies, taken):
        for i in range(max(1, first - 1), last + 2, step):
            ch, tk = strip()
            res = run(tk, small(), cut=(ch, i, "any", how))
            if "raised" not in res:
                continue
            n += 1
            r2 = run(tk, small())
            now = made_of(ch)
            if r2.get("state") != "done" or now != ref or money(status(ch)) != bill:
                bad.append((how.__name__, i, r2.get("state"), r2.get("refused") or r2.get("error_code"), money(status(ch)) == bill,
                            [k for k in {**ref, **now} if ref.get(k) != now.get(k)][:8]))
    check(n >= 12 and not bad, f"cut off while its pieces take the pictures' place ({n} cuts): again it ends as if nothing had been ({bad[:3]})")
    # the pieces come into the folder between a round's look at the strip and its pages
    pages0, met = longrun.Saver.pages, []

    def late(self, *a, **kw):
        end = time.monotonic() + 20
        while not self.cut and not met and time.monotonic() < end:
            if self.cutting() and not os.path.isdir(os.path.join(self.run.root, "src_cut")):
                met.append(1)
            time.sleep(0.01)
        return pages0(self, *a, **kw)

    bad = []
    for i in (3, 4, 6):
        ch, tk = strip()
        del met[:]
        longrun.Saver.pages = late
        try:
            res = run(tk, small(), cut=("/src/", i, "put", dies))
        finally:
            longrun.Saver.pages = pages0
        half = json.loads(plain(ch, "job.json")).get("strip_half")
        r2 = run(tk, small())
        if not met or "raised" not in res or half != 2 or r2.get("state") != "done" or made_of(ch) != ref or money(status(ch)) != bill:
            bad.append((i, bool(met), res.get("raised"), half, r2.get("state"), len(pictures(ch)), money(status(ch)) == bill))
    check(not bad, f"its pieces put in place while a round of pages is on its way: none goes to the store before job.json says so ({bad})")

# ---------------------------------------------------------------- a strip left half in the store
if part("halves") or part("earlier"):
    files, every = [strip_png(3600), strip_png(2700)], os.environ.get("LONGRUN_ALL") == "1"
    MODES = (("without the switch", lambda: None), ("with it, a strip of few pages", lambda: small(small=60)), ("with it, a large one", small))

    def strip(**kw):
        return begin(files=files, held=60, strip=True, **kw)

    def on(ch, long=None, **kw):
        """▶ Continue; a price it asks for is agreed to -> (the answer, the prices asked: (pages, boxes))"""
        r, asked = run(goes_on(ch, max_pages=60), long, **kw), []
        st = status(ch)
        if r.get("state") == "awaiting" and st.get("note_code") == "quote":
            asked.append((st["n_pages"], st["bx"]["q"]["app"]))
            r = run(agree(ch, st["bx"]["q"]["app"]), long)
        return r, asked

    def agree(ch, q):
        return task(ch.split("/")[2], "continue", {"quote_ok": {"n": q, "a": 0}}, quote={"n": q, "a": 0, "credits": q}, max_pages=60)

    def seen(ch):
        """made_of without the working files: a container that dies among the last files may leave some of those out"""
        return {k: v for k, v in made_of(ch).items() if not k.startswith(("hist/", "masks/"))}

    def put_job(ch, **kw):
        job = ch.split("/")[2]
        new = {**json.loads(plain(ch, "job.json")), **kw}
        client.put_object(Bucket=B, Key=ch + "job.json", Body=crypt.encrypt_json(CKS[job], {k: v for k, v in new.items() if v is not None}, job, "job.json"))

    def put_file(ch, rel, data):
        job = ch.split("/")[2]
        client.put_object(Bucket=B, Key=ch + rel, Body=crypt.encrypt_bytes(CKS[job], data, job, rel))

    def take(ch, *names):
        for k in keys(ch):
            if k.startswith(names):
                client.delete_object(Bucket=B, Key=ch + k)

    def claims(ch, whole):
        """The job.json writes of this run that say "cut" while the store's src/ was not `whole` ({name: sum})"""
        src, bad = {}, 0
        for k, b, _ in WRITES:
            rel = k[len(ch):]
            if rel.startswith("src/"):
                src[rel] = hashlib.sha256(crypt.decrypt_bytes(CKS[ch.split("/")[2]], b, ch.split("/")[2], rel)).hexdigest()[:12]
            elif rel == "job.json":
                j = json.loads(crypt.decrypt_bytes(CKS[ch.split("/")[2]], b, ch.split("/")[2], rel))
                bad += bool(j.get("strip_cut")) and not j.get("strip_half") and src != whole
        return bad

    ch, tk = strip()
    res = run(tk, None)
    ref, bill, order = made_of(ch), money(status(ch)), [k[len(ch):] for k, _, _ in WRITES if k.startswith(ch)]
    whole, look = {k: v for k, v in ref.items() if k.startswith("src/")}, seen(ch)
    P, Q = len(whole), bill["n"]["app"]
    CUT = json.loads(plain(ch, "job.json"))["strip_cut"]
    puts = {k: order.count(k) for k in order if k.startswith(("src/", "src_orig/"))}
    check(res.get("state") == "done" and P > 5 and len(pictures(ch)) == P and CUT["from"] == 2 and claims(ch, whole) == 0
          and all(n == (2 if k in ("src/001.png", "src/002.png") else 1) for k, n in puts.items()) and len(puts) == P + 2,
          f"a strip of {P} pages without the switch: every picture goes once, job.json says that it is cut when its pages are there")
    if part("halves"):
        # its container dies
        at = [i for i, k in enumerate(order, 1) if k.startswith(("src_orig/", "src/"))]
        # (after: the first upload stored; "being swapped"; the pictures as they came kept; the first, a middle, the last page; told; lettering; the last files)
        some = range(1, len(order) + 1) if every else sorted({at[1] + 1, at[2], at[3] + 1, at[4], at[(4 + len(at)) // 2], at[-1], at[-1] + 1, at[-1] + 25, len(order) - 25})
        for name, long in MODES:
            for again in (False, True) if every or name == MODES[0][0] else (False,):
                bad, n, quotes = [], 0, set()
                for i in some:
                    ch, tk = strip()
                    r1 = run(tk, long(), cut=(ch, i, "any", dies))
                    said = claims(ch, whole)
                    if "raised" not in r1 or "job.json" not in keys(ch):
                        continue
                    n += 1
                    r2, asked = (run(tk, long()), []) if again else on(ch, long())
                    quotes |= {*asked}
                    if r2.get("state") != "done" or said or (seen(ch) != look if i > at[-1] + 1 else made_of(ch) != ref) or money(status(ch)) != bill or status(ch)["n_pages"] != P:
                        bad.append((i, r2.get("state"), r2.get("error_code") or r2.get("refused"), status(ch).get("n_pages"), said, [k for k in {**look, **seen(ch)} if look.get(k) != seen(ch).get(k)][:6]))
                check(n >= len(some) - 2 and not bad and quotes <= {(P, Q)},
                      f"{name}: dies after write {', '.join(map(str, some)) if len(some) < 20 else 'by write'}, then {'the same task' if again else '▶ Continue'}: every page, paid once ({n}; {bad[:3]}, {quotes})")
        # the store takes everything but the pictures
        put0 = client.put_object
        bad = []
        for word in ("/src/", "/src_orig/"):
            ch, tk = strip()
            n = [0]

            def put(**kw):
                if kw["Key"].startswith(ch) and word in kw["Key"]:
                    n[0] += 1
                    if n[0] > (2 if word == "/src/" else 0):
                        raise RuntimeError("made up: refused")
                return put0(**kw)

            client.put_object = put
            try:
                r1 = run(tk, None)
            finally:
                client.put_object = put0
            j = json.loads(plain(ch, "job.json"))
            r2, asked = on(ch)
            if r1.get("state") != "failed" or j.get("strip_cut") or not j.get("strip_half") or r2.get("state") != "done" or made_of(ch) != ref or money(status(ch)) != bill:
                bad.append((word, r1.get("state"), bool(j.get("strip_cut")), j.get("strip_half"), r2.get("state"), status(ch)["n_pages"]))
        check(not bad, f"the store refuses its pictures and takes the rest: failed, not said to be cut, and ▶ Continue has every page ({bad})")
        # the store has the readings from before the finder and takes none after it (nor deletes one), everything else passes. (At the end of
        # a run the folder has a history of every page: that does not say that the store has the page.) late: it takes the pictures only
        # from then on, and a progress write falls just there
        del0, hist0, flush0 = client.delete_object, core_jobs.Jobs._hist_after_run, pipeline._Progress.flush_long
        for late in (False, True):
            (ch, tk), prog, over = strip(), [], []

            def put(**kw):
                if kw["Key"].startswith(ch + "layout/"):
                    rel = kw["Key"][len(ch):]
                    if "finder" in json.loads(crypt.decrypt_bytes(CKS[ch.split("/")[2]], kw["Body"], ch.split("/")[2], rel)):
                        raise RuntimeError("made up: refused")
                if late and not over and kw["Key"].startswith(ch + "out/"):
                    raise RuntimeError("made up: refused")
                return put0(**kw)

            def dele(**kw):
                if kw["Key"].startswith(ch + "layout/"):
                    raise RuntimeError("made up: refused")
                return del0(**kw)

            def flush(self, *a, **kw):
                prog.append(self)
                return flush0(self, *a, **kw)

            def hist(*a, **kw):
                got = hist0(*a, **kw)
                over.append(1)
                try:
                    if late and prog:
                        flush0(prog[-1])
                except Exception:   # noqa: BLE001 (as the progress thread: the end writes everything again)
                    pass
                return got

            client.put_object, client.delete_object, core_jobs.Jobs._hist_after_run, pipeline._Progress.flush_long = put, dele, hist, flush
            try:
                r1 = run(tk, small())
            finally:
                client.put_object, client.delete_object, core_jobs.Jobs._hist_after_run, pipeline._Progress.flush_long = put0, del0, hist0, flush0
            old = [k for k in keys(ch) if k.startswith("layout/") and "finder" not in json.loads(plain(ch, k))]
            r2, asked = on(ch, small())
            wrong = [k for k in {**look, **seen(ch)} if look.get(k) != seen(ch).get(k)]
            check(old and prog and over and r1.get("state") == "failed" and r2.get("state") == "done" and not wrong and money(status(ch)) == bill and not asked,
                  f"the store keeps the readings from before the finder and refuses the new ones{', the pictures come late' if late else ''}: ▶ Continue looks at those "
                  f"pages again, no line goes to a wrong piece ({r1.get('state')}, {len(old)}; {r2.get('state')} {r2.get('error_code')}, {wrong[:6]}, {asked})")

    if part("earlier"):
        # ---- a project an earlier version left half
        kept = {}   # kind -> (its folder, every object of it)

        def left(kind, n_out=2):
            """came: job.json says cut, src/ has the two pictures as they came. lost: some of the pieces. (Made once, then put back.)"""
            if kind in kept:
                ch, objs = kept[kind]
                for area in ("ch", "in"):
                    for o in client.list_objects_v2(Bucket=B, Prefix=ch.replace("ch/", area + "/", 1), MaxKeys=100000).get("Contents") or []:
                        if o["Key"] not in objs:
                            client.delete_object(Bucket=B, Key=o["Key"])
                for k, b in objs.items():
                    client.put_object(Bucket=B, Key=k, Body=b)
                return ch
            ch, tk = strip()
            run(tk, None)
            two = {k: plain(ch, k) for k in keys(ch) if k.startswith("src_orig/")}
            last = sorted(whole)[-3:]
            take(ch, "src_orig/", "hist/", "layout/", "trans/", "masks/", "clean/", "finder/", *(["out/"] if not n_out else [f"out/{i:03d}" for i in range(n_out + 1, P + 1)]))
            if kind == "came":
                take(ch, "src/")
                for k, b in two.items():
                    put_file(ch, k.replace("src_orig/", "src/"), b)
            else:
                take(ch, *last)
            put_job(ch, state="failed", finder_todo=None)
            set_status(ch, state="failed", error_code="gpu_error")
            kept[kind] = ch, {o["Key"]: raw(o["Key"]) for area in ("ch", "in")
                              for o in client.list_objects_v2(Bucket=B, Prefix=ch.replace("ch/", area + "/", 1), MaxKeys=100000)["Contents"]}
            return ch

        bad = []
        for kind in ("came", "lost"):
            for name, long in MODES:
                ch = left(kind)
                r, asked = on(ch, long())
                if r.get("state") != "done" or made_of(ch) != ref or money(status(ch)) != bill or status(ch)["n_pages"] != P or asked:
                    bad.append((kind, name, r.get("state"), r.get("error_code") or r.get("refused"), status(ch)["n_pages"], len(pictures(ch)), asked, [k for k in {**ref, **made_of(ch)} if ref.get(k) != made_of(ch).get(k)][:6]))
        check(not bad, f"left half by an earlier version, the pictures as they came or a part of the pieces: ▶ Continue has every page, nothing paid again ({bad})")
        bad = []
        for kind in ("came", "lost"):
            ch0 = left(kind)
            run(goes_on(ch0, max_pages=60), None)
            many = len([1 for k, _, _ in WRITES if k.startswith(ch0)])
            for i in range(1, many + 1) if every else (1, 2, 4, 7, 12, 25):
                ch = left(kind)
                r1 = run(goes_on(ch, max_pages=60), None, cut=(ch, i, "any", dies))
                r, asked = on(ch)
                if "raised" not in r1 or r.get("state") != "done" or seen(ch) != look or money(status(ch)) != bill or asked:
                    bad.append((kind, i, r1.get("raised"), r.get("state"), r.get("error_code") or r.get("refused"), status(ch)["n_pages"], len(pictures(ch)), asked, money(status(ch)) == bill))
        check(not bad, f"... and when that ▶ Continue dies too, the next one ({bad[:4]})")
        ch = left("lost")
        job = ch.split("/")[2]
        for o in client.list_objects_v2(Bucket=B, Prefix=f"in/{U}/{job}/").get("Contents") or []:
            client.delete_object(Bucket=B, Key=o["Key"])
        was, st0 = made_of(ch), money(status(ch))
        r, asked = on(ch)
        check(r.get("state") == "failed" and r.get("error_code") == "no_uploads" and made_of(ch) == was and money(status(ch)) == st0 and not asked,
              f"... a part of the pieces and no uploads any more: it fails, nothing is lettered or paid ({r.get('state')}, {r.get('error_code')})")
        # a price asked for the pictures as they came
        ch, tk = begin(files=files, held=60, strip=False, auto=0)
        run(tk, None)
        st = status(ch)
        o = json.loads(plain(ch, "job.json"))["options"]
        put_job(ch, options={**o, "strip": True}, strip_cut=CUT)
        q2 = st["bx"]["q"]["app"]
        r1 = run(agree(ch, q2), None)
        s1 = status(ch)
        r2 = run(agree(ch, s1["bx"]["q"]["app"]), None)
        now, s2 = made_of(ch), status(ch)
        check(st["state"] == "awaiting" and st["n_pages"] == 2 and r1.get("state") == "awaiting" and s1["n_pages"] == P and s1["bx"]["q"]["app"] == Q and s1["bx"]["n"]["app"] == 0
              and r2.get("state") == "done" and {k: v for k, v in now.items() if k.startswith(("src", "out/"))} == {k: v for k, v in ref.items() if k.startswith(("src", "out/"))}
              and s2["bx"]["n"]["app"] == Q and s2["bx"]["rd"]["app"] == P,
              f"a price agreed to for its 2 pictures: nothing is lettered, the price of its {P} pages is asked "
              f"({r1.get('state')} {r1.get('error_code') or r1.get('refused')}, {s1['n_pages']}, {s1['bx']['q']['app']}; {r2.get('state')} {r2.get('error_code') or r2.get('refused')}, {s2['bx']['n']['app']}, {s2['bx']['rd']['app']})")

        # ---- what only looks like one
        bad = []
        for name in ("opened from a project file", "finished, a page deleted", "a page with a step", "whole, only its first pictures missing"):
            ch, tk = strip()
            run(tk, None)
            take(ch, "src_orig/", "out/004", *(["src/005", "layout/005", "trans/005", "out/005", "clean/005", "masks/005", "hist/005"] if name != "whole, only its first pictures missing" else ["hist/"]))
            if name == "opened from a project file":
                take(ch, "hist/")
            put_job(ch, state="done" if name.startswith("finished") else "failed", **({"opened": {"notes": []}} if name.startswith("opened") else {}))
            was = {k: v for k, v in made_of(ch).items() if k.startswith("src")}
            lines = {k: v for k, v in made_of(ch).items() if k.startswith("trans/")}
            r, asked = on(ch)
            now = made_of(ch)
            if {k: v for k, v in now.items() if k.startswith("src")} != was or {k: v for k, v in now.items() if k.startswith("trans/")} != lines or r.get("state") != "done" or "out/004.png" not in now:
                bad.append((name, r.get("state"), r.get("error_code") or r.get("refused"), len(was), sum(k.startswith("src") for k in now)))
        check(not bad, f"a project that lacks its first pictures for another reason keeps its pages and lines ({bad})")
        # an edit of a half one
        ch, tk = strip()
        run(tk, None)
        put_job(ch, strip_half=2, strip_cut=None)
        was, files0 = made_of(ch), {k: hashlib.sha256(plain(ch, k)).hexdigest() for k in keys(ch) if not k.startswith(("status", "detail", "bill"))}
        r = run(task(ch.split("/")[2], "edit", {"page": "001", "page_action": "hide", "who": "user"}), None)
        check((r.get("refused") or r.get("error_code")) == "bad_task" and files0 == {k: hashlib.sha256(plain(ch, k)).hexdigest() for k in keys(ch) if not k.startswith(("status", "detail", "bill"))},
              f"an edit of a half one is refused, nothing changes ({r.get('state')}, {r.get('error_code') or r.get('refused')})")

# ---------------------------------------------------------------- the deploy's switch
if part("app"):
    ask = (
        "import json, sys\n"
        "sys.path.insert(0, %r)\n"
        "from deploy import longrun, modal_app, pipeline\n"
        "got = []\n"
        "pipeline.work = lambda *a, **kw: got.append(kw['long'])\n"
        "for light in (False, True):\n"
        "    modal_app._work({}, None, None, {}, light=light)\n"
        "env = modal_app.engine_env()\n"
        "print(json.dumps({'max': modal_app.MAX_PAGES, 'time': modal_app.TIMEOUT, 'n': modal_app.GPU['max_containers'],\n"
        "                  'env': {k: env.get(k) for k in ('TRANSAPP_LIMITS_MAX_PAGES', 'TRANSAPP_LIMITS_MAX_UNPACKED_MB',\n"
        "                                                  'TRANSAPP_LIMITS_MAX_ARCHIVE_MB', 'WILLTOON_BIG_PROJECTS')},\n"
        "                  'keys': len(env), 'long': [x and vars(x) for x in got]}))\n"
    ) % os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
    was = {k: v for k, v in os.environ.items() if k != "WILLTOON_BIG_PROJECTS"}
    said = {}
    for word in (None, "", "0", "yes", "1"):
        out = subprocess.run([sys.executable, "-c", ask], capture_output=True, text=True, timeout=120,
                             env={**was, **({"WILLTOON_BIG_PROJECTS": word} if word is not None else {})})
        said[word] = json.loads(out.stdout.splitlines()[-1]) if out.returncode == 0 else out.stderr[-300:]
    off = {"max": 200, "time": 3600, "n": 5, "env": {"TRANSAPP_LIMITS_MAX_PAGES": "200", "TRANSAPP_LIMITS_MAX_UNPACKED_MB": "2000",
                                                    "TRANSAPP_LIMITS_MAX_ARCHIVE_MB": None, "WILLTOON_BIG_PROJECTS": None}, "long": [None, None]}
    check(all({k: v for k, v in said[w].items() if k != "keys"} == off for w in (None, "", "0", "yes")),
          f"a deploy without the word (or with another one): 200 pages, an hour, five containers, nothing of long runs ({said[None]})")
    on = {"max": 500, "time": 14400, "n": 8, "env": {"TRANSAPP_LIMITS_MAX_PAGES": "500", "TRANSAPP_LIMITS_MAX_UNPACKED_MB": "2000",
                                                    "TRANSAPP_LIMITS_MAX_ARCHIVE_MB": "1000", "WILLTOON_BIG_PROJECTS": "1"},
          "long": [{"most": 13800}, None]}
    check({k: v for k, v in said["1"].items() if k != "keys"} == on and said["1"]["keys"] == said[None]["keys"] + 2,
          f"with it: 500 pages, 4 hours, eight containers, archives of 1000 MB, the same unpacked size; the light class has none of it ({said['1']})")

# ---------------------------------------------------------------- whole projects, the real numbers
if part("pages"):
    from io import BytesIO
    ALL = os.environ.get("LONGRUN_ALL") == "1"

    def little(i):
        return page_png(w=300, h=420, label=str(i))

    def pictures_(n):
        return [little(i) for i in range(1, n + 1)]

    def zipped(n, first=1):
        return ("made-up.zip", zip_of({f"{i:04d}.png": little(i) for i in range(first, first + n)}))

    def pdf(n, first=1):
        ims = [Image.open(BytesIO(little(i))).convert("L") for i in range(first, first + n)]
        b = BytesIO()
        ims[0].save(b, "PDF", save_all=True, append_images=ims[1:], resolution=72)
        return ("made-up.pdf", b.getvalue())

    def panels(n):
        """Strips that are cut into n pages in all."""
        out = []
        while n > 0:
            k = min(n, 60)
            im = Image.new("RGB", (720, 900 * k), "white")
            d = ImageDraw.Draw(im)
            for j in range(k):
                d.rectangle([40, 900 * j + 60, 680, 900 * j + 760], outline="black", width=4, fill=(200 - j, 210, 180 + j))
            b = BytesIO()
            im.save(b, "PNG")
            out.append(b.getvalue())
            n -= k
        return out

    FORMS = {"pictures": lambda n: (pictures_(n), n), "a .zip": lambda n: ([zipped(n)], 500), "a PDF": lambda n: ([pdf(n)], 500),
             "a strip": lambda n: (panels(n), 500), "mixed": lambda n: (pictures_(20) + [zipped(n - 60, 21), pdf(40, n - 39)], 500)}
    L = longrun.Long()

    def project(form, n):
        files, h = FORMS[form](n)
        return begin(files=files, held=min(h, 500), auto=5000, **({"strip": True} if form == "a strip" else {}))

    def right(ch, res, n, what):
        st = status(ch)
        check(res.get("state") == "done" and st["n_pages"] == st["n_done"] == n == len(pictures(ch)) and st["bx"]["rd"]["app"] == n
              and st["bx"]["n"]["app"] == 2 * n and "open" not in st and ("again" in st) == (n > 200),
              f"{what}: {st['n_done']} of {st['n_pages']} pages, {st['bx']['rd']} read, {st['bx']['n']} boxes ({res.get('state') or res}, {res.get('error_code')}, {res.get('seconds')} s)")
        return st

    forms = [os.environ["LONGRUN_FORM"]] if os.environ.get("LONGRUN_FORM") else list(FORMS) if ALL else ["a .zip"]
    for form in forms if os.environ.get("LONGRUN_ALL") != "dead" else ():   # (LONGRUN_ALL=dead: the deaths below alone)
        for n in (200, 201, 499, 500) if ALL else (201,):
            ch, tk = project(form, n)
            res = run(tk, L, throttle=1.0)
            right(ch, res, n, f"{form}, {n} pages")
            datas = sum(1 for k, _, _ in WRITES if k == ch + "detail.enc")
            check(datas <= 42 or n <= 200, f"... the page data {datas} times")
        if ALL:
            ch, tk = project(form, 501)
            res = run(tk, L, throttle=1.0)
            st = status(ch)
            check(res.get("state") == "failed" and st["error_code"] == "too_many_pages" and not pictures(ch) and not (st.get("bx") or {}).get("rd", {}).get("app"),
                  f"{form}, 501 pages: refused, nothing read, nothing paid ({st['error_code']}, {st.get('bx', {}).get('rd')})")
    # dead at the first, a middle and the last page of every stage
    for form, n in [(f, k) for f, k in ((("a .zip", 201), ("a strip", 500)) if ALL else (("a .zip", 201),)) if f in forms]:
        places = [(d, i) for d in ("/src/", "/layout/", "/finder/", "/clean/", "/trans/", "/out/") for i in ((1, n // 2, n) if ALL or d == "/src/" else (n // 2,))]
        ch, tk = project(form, n)
        cuts, res = [], {}
        for d, i in places:   # (one after the other in one project: each time the same task comes back)
            at = max(1, i - sum(1 for k in keys(ch) if ("/" + k).startswith(d) and k.endswith((".png", ".json"))))
            res = run(tk, L, throttle=1.0, cut=(d, at, "put", dies))
            st = status(ch)
            cuts.append((d.strip("/"), i, res.get("raised") or res.get("state"), st.get("again", {}).get("n")))
            if "raised" not in res:
                break
        if "raised" in res:
            res = run(tk, L, throttle=1.0)
        check(sum(c[2] in ("Gone", "KeyboardInterrupt") for c in cuts) >= 4, f"{form}, {n} pages, dead at {cuts}")
        right(ch, res, n, "... and in the end")
    # its price asked first, dead while the answer runs
    if ALL and "a .zip" in forms:
        n = 201
        ch, tk = begin(files=[zipped(n)], held=500, auto=0)
        res = run(tk, L, throttle=1.0)
        st = status(ch)
        q = st["bx"]["q"]["app"]
        check(st["state"] == "awaiting" and st["note_code"] == "quote" and q == 2 * n and st["bx"]["rd"]["app"] == n, f"the whole project's boxes in one quote ({q})")
        tk = task(ch.split("/")[2], "continue", {"quote_ok": {"n": q, "a": 0}}, quote={"n": q, "a": 0, "credits": q})
        run(tk, L, throttle=1.0, cut=("/out/", 50, "put", dies))
        had = len(pictures(ch))
        res = run(tk, L, throttle=1.0)
        right(ch, res, n, f"agreed, dead after {had} pictures, and again")

seen_keys, wrong = status_seen.problems()
check(not wrong, f"every status.json written here has the contract's shape ({len(status_seen.SEEN)} writes; {wrong[:2]})")
fake.stop()
check.done()
