# SPDX-License-Identifier: AGPL-3.0-only
"""R1 (a rerun on the sandbox, 2026-12-12, gpu.letter_workers 2): mid-run, a strip's confirm showed 6 store GETs
answered 404 and the page's error toast; the run ended done 18 s later. The live progress (_Progress.flush) lists the
lettered pictures, sends them, then reads the folder for detail.enc: a picture a second letterer finished in between was
named done (its time as `v`) before the store had it, and the page asked for it.
Since the fix every detail a task seals names a page lettered only as the store holds its picture (_Run.as_stored,
through detail_of(…, run)): `done` once the store has a picture of the page that it keeps, `v` = that version.
The race is made certain here: the progress write that sent a picture waits, before it reads the folder for the detail,
until the core has finished another page's picture. Checked at every detail.enc the store is given: each page named
done has its picture in the store, and a (page, v) pair always names the same stored bytes (the page keeps a picture by
its v). A failed end push (a made-up store error on one picture) leaves a detail naming only what the store has. And
_Run.as_stored on a made-up folder, case by case: sent, finished after the push, pulled and lettered again, sent and
lettered again, doomed, a stand-in, removed, rewritten with the pulled bytes, never lettered.
Made-up pages; no model, no GPU, no network."""
import hashlib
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

status_seen.install()

check = Check()
root = tmp_root("deploy_r1_")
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
J = "20261212-110000_abcdef"
CH = f"ch/{U}/{J}/"
J2 = "20261212-110001_abcdef"
CH2 = f"ch/{U}/{J2}/"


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


def confirm_task(ch=CH, job=J):
    st = status(ch)
    q, qa = st["bx"]["q"]["app"], st["bx"]["qa"]["app"]
    return task("continue", {"quote_ok": {"n": q, "a": qa}}, job=job, quote={"n": q, "a": qa, "credits": q + qa})


# ---- every detail.enc the store is given, as the page would read it at once: each page it names lettered -> is the
# picture in the store, and which bytes (a page keeps an opened picture by its name and v)
DETAILS = {"on": False, "list": []}   # [{job, rev, state, done: {name: v}, missing: [names], wrong_v: [...]}]
SEEN_V = {}                            # (job, name, v) -> sha256 of the picture the store held then
FAIL = {"key": None, "hits": 0}        # a made-up store error on every put of this key
orig_put = client.put_object


def look(job, body):
    ck = CKS[job]
    d = json.loads(crypt.decrypt_bytes(ck, body, job, r2sync.DETAIL))
    rec = {"job": job, "rev": d.get("rev"), "state": d.get("state"), "done": {}, "missing": [], "wrong_v": []}
    for p in d.get("pages") or []:
        if not p.get("done"):
            continue
        name, v = p["name"], p.get("v")
        rec["done"][name] = v
        sealed = raw(f"ch/{U}/{job}/out/{name}.png")
        if sealed is None:
            rec["missing"].append(name)
            continue
        sha = hashlib.sha256(crypt.decrypt_bytes(ck, sealed, job, f"out/{name}.png")).hexdigest()
        if SEEN_V.setdefault((job, name, v), sha) != sha:
            rec["wrong_v"].append((name, v))
    return rec


def put(**kw):
    if FAIL["key"] is not None and kw["Key"] == FAIL["key"]:
        FAIL["hits"] += 1
        raise OSError("made-up store error")
    out = orig_put(**kw)
    if DETAILS["on"] and kw["Key"].endswith("/" + r2sync.DETAIL):
        DETAILS["list"].append(look(kw["Key"].split("/")[2], kw["Body"]))
    return out


client.put_object = put

# ---- the race made certain: the progress write that sent a picture waits, before it reads the folder for the detail,
# until the core has finished a page's picture that write did not send (the second letterer of the sandbox)
TL = threading.local()
STAGE = {"on": False, "late": []}
orig_flush = pipeline._Progress.flush
orig_detail_of = pipeline.detail_of


def flush_marked(self):
    TL.run = self.run
    try:
        return orig_flush(self)
    finally:
        TL.run = None


def unsent(run_):
    """Whole lettered pictures in the task's folder that the store does not hold as they are."""
    od = os.path.join(run_.root, "out")
    late = []
    for n in sorted(os.listdir(od)) if os.path.isdir(od) else []:
        if not n.endswith(".png") or "_" in n:
            continue
        rel = "out/" + n
        try:
            st = os.stat(os.path.join(od, n))
        except OSError:
            continue
        sig = (st.st_size, st.st_mtime_ns)
        if run_.sent.get(rel) != sig and pipeline._png_whole(os.path.join(od, n)) \
                and r2sync.changed(run_.root, rel, sig, run_.base):
            late.append(n[:-4])
    return late


def detail_of_late(sess, job, *a, **kw):
    run_ = getattr(TL, "run", None)
    if STAGE["on"] and run_ is not None and not STAGE["late"]:
        n_pages = len(os.listdir(os.path.join(run_.root, "src")))
        t0 = time.time()
        while time.time() - t0 < 60:
            late = unsent(run_)
            if late:
                STAGE["late"] = late
                break
            if sum(1 for r in run_.sent if r.startswith("out/") and "_" not in r[4:]) >= n_pages:
                break   # (every picture went already: nothing can come late)
            time.sleep(0.02)
    return orig_detail_of(sess, job, *a, **kw)


pipeline._Progress.flush = flush_marked
pipeline.detail_of = detail_of_late


def watched(tk, late=False):
    DETAILS["on"], DETAILS["list"] = True, []
    STAGE["on"], STAGE["late"] = late, []
    try:
        return run(tk)
    finally:
        DETAILS["on"], STAGE["on"] = False, False


# ---- _Run.as_stored on a made-up folder, case by case
class FakeSess:
    """detail() as Jobs.detail reads the folder (done = the picture is there, v = its time), with a history."""

    def __init__(self, folder, pages):
        self.folder, self.pages = folder, pages
        self.asked = []

    def dir(self, job):
        return self.folder

    def detail(self, job):
        out = []
        for p in self.pages:
            f = os.path.join(self.folder, "out", p + ".png")
            out.append({"name": p, "done": os.path.isfile(f), "v": int(os.path.getmtime(f)) if os.path.isfile(f) else 0,
                        "hist": {"undo": False, "redo": False, "locked": "", "n": 1}})
        return {"id": job, "state": "translating", "pages": out}

    def history(self, job, page):
        self.asked.append(page)
        return {"cursor": 1, "steps": [{"id": "s1", "who": "app", "what": "letter", "t": 1, "undone": False}]}


def versions():
    """What the pull gives the pictures their time back from: the versions of the detail before, plain numbers only."""
    class Store:
        def project_objects(self):
            return {}

        def pull_project(self, folder, objs, placeholder=None, mtimes=None):
            return {"objects": 0, "downloaded": 0, "placeholders": 0, "bytes": 0}, {}
    r = pipeline._Run(Store(), J, "abc123", {}, quiet)
    r.root = os.path.join(root, "versions")
    given = {"a": 1766000000, "b": 1766000000.123, "c": True, "d": float("nan"), "e": float("inf"), "f": "1766000000", "g": None, "h": 0, "i": -5.5, "j": 10 ** 400}
    r.old_detail = {"pages": [{"name": k, "done": True, "v": v} for k, v in given.items()]}
    r.pull("edit", None)
    check(r.mtimes == {"out/a.png": 1766000000, "out/b.png": 1766000000.123}, f"the pull takes whole seconds and thousandths, nothing else ({r.mtimes})")


def unit():
    folder = os.path.join(root, "unit")
    r = pipeline._Run(None, J, "abc123", {}, quiet)
    r.root = folder

    def write(rel, data, t):
        p = os.path.join(folder, rel)
        os.makedirs(os.path.dirname(p), exist_ok=True)
        with open(p, "wb") as f:
            f.write(data)
        os.utime(p, (t, t))

    def pulled(rel, data, t):   # as pull_project leaves it: the time = the version the page had
        write(rel, data, t)
        st = os.stat(os.path.join(folder, rel))
        r.base[rel] = (st.st_size, st.st_mtime_ns, hashlib.sha256(data).hexdigest())

    def sent(rel):              # as push records it: the file as it was sent
        st = os.stat(os.path.join(folder, rel))
        r.sent[rel] = (st.st_size, st.st_mtime_ns)

    pages = ["a", "b", "c", "d", "e", "f", "g", "h", "i"]
    for p in pages:
        pulled(f"src/{p}.png", b"made-up source " + p.encode(), 900)
        pulled(f"trans/{p}.json", b'{"units": {}}', 900)
        pulled(f"layout/{p}.json", b'{"units": []}', 900)
    # a: pulled, lettered again here and sent
    pulled("out/a.png", b"old a", 1000)
    write("out/a.png", b"new a", 2000)
    sent("out/a.png")
    # b: lettered here for the first time after the push (the second letterer): not in the store
    write("out/b.png", b"new b", 2100)
    # c: pulled, lettered again here, not sent yet (still being written / the next write has it); its lines unchanged
    pulled("out/c.png", b"old c", 1000)
    write("out/c.png", b"new c", 2200)
    # d: lettered here, sent, lettered again and not sent yet
    write("out/d.png", b"first d", 2300)
    sent("out/d.png")
    write("out/d.png", b"second d", 2400)
    # e: pulled; its lines changed here and are not sent; lettered again, not sent (the end push takes the old one away)
    pulled("out/e.png", b"old e", 1000)
    write("trans/e.json", b'{"units": {"1": {"tr": "made-up"}}}', 2450)
    write("out/e.png", b"new e", 2500)
    # f: an empty stand-in of a page the task does not open (an edit of another page)
    pulled("out/f.png", b"", 1500)
    # g: pulled, taken away from the store by this task (old_pictures_first), lettered again here, not sent
    pulled("out/g.png", b"old g", 1000)
    r.gone.add("out/g.png")
    write("out/g.png", b"new g", 2600)
    # h: never lettered
    # i: pulled; the core wrote the same picture again (same bytes, a new time): the store holds it as it is
    pulled("out/i.png", b"same i", 1000)
    write("out/i.png", b"same i", 2700)

    sess = FakeSess(folder, pages)
    folder_only = {p["name"]: (p["done"], p["v"]) for p in pipeline.detail_of(sess, J)["pages"]}
    check(folder_only["b"] == (True, 2100) and folder_only["c"] == (True, 2200),
          f"without the run, the detail is the folder's (as before; the hosted job always gives its run): {folder_only}")
    sess.asked = []
    try:
        d = pipeline.detail_of(sess, J, r)
    except TypeError as e:   # (the code before the fix: detail_of takes no run)
        check(False, f"detail_of(sess, job, run) names only what the store holds ({e})")
        return
    got = {p["name"]: (p["done"], p["v"]) for p in d["pages"]}
    want = {"a": (True, 2000), "b": (False, 0), "c": (True, 1000), "d": (True, 2300), "e": (False, 0),
            "f": (True, 1500), "g": (False, 0), "h": (False, 0), "i": (True, 1000)}
    why = {"a": "sent as it is: its own time", "b": "finished after the push: not lettered in the store yet",
           "c": "lettered again, not sent: the pulled version's v", "d": "sent, lettered again: the sent version's v",
           "e": "doomed (its lines changed, the old picture goes before them): not lettered, as counts()",
           "f": "a stand-in: the pulled version's v", "g": "taken from the store, the new one not sent: not lettered",
           "h": "never lettered", "i": "the pulled bytes written again: the pulled version's v"}
    for p in pages:
        check(got[p] == want[p], f"as_stored, page {p} ({why[p]}): (done, v) {got[p]}, want {want[p]}")
    by = {p["name"]: p for p in d["pages"]}
    check(all("left_list" not in by[p] and "steps" not in by[p]["hist"] for p in ("b", "e", "g", "h"))
          and all("left_list" in by[p] and by[p]["hist"].get("steps") for p in ("a", "c", "d", "f", "i")),
          "a page the store has no lettered picture of gets no leftover list and no history steps; the others get both")
    check(sorted(sess.asked) == ["a", "c", "d", "f", "i"], f"the history is read for the lettered pages only: {sess.asked}")
    check(pipeline._Run(None, J, "abc123", {}, quiet).as_stored(None) is None and r.as_stored([]) == [],
          "as_stored leaves anything but a detail alone")


try:
    # ---- R1: the confirm of a quote, the pictures finishing one by one; one of them after the push, before the detail
    upload(3)
    r0 = run(task("start", {"title": ""}, options=OPTS))
    check(r0.get("state") == "awaiting" and status()["note_code"] == "quote",
          f"set-up: the start rests at its quote ({r0.get('state')}, {status().get('note_code')})")
    os.environ["FAKE_WORKER_DELAY"] = "0.5"   # (the pictures one by one, well apart from the 0.2 s throttle)
    try:
        r1 = watched(confirm_task(), late=True)
    finally:
        os.environ.pop("FAKE_WORKER_DELAY", None)
    ds = DETAILS["list"]
    check(r1.get("state") == "done" and len(ds) >= 2, f"the confirm ends done, {len(ds)} details written ({r1.get('state')})")
    check(bool(STAGE["late"]), f"the race is staged: a picture finished after the progress write sent the others, before "
                               f"it read the folder for the detail ({STAGE['late']})")
    missing = [(x["rev"], x["missing"]) for x in ds if x["missing"]]
    check(not missing, f"every detail names a page lettered only once the store has its picture (rev, pages named "
                       f"without one: {missing})")
    wrong = [(x["rev"], x["wrong_v"]) for x in ds if x["wrong_v"]]
    check(not wrong, f"a page's v always names the same stored picture ({wrong})")
    first_live = next((x for x in ds if x["state"] != "done"), None)
    check(first_live is not None and STAGE["late"] and not set(STAGE["late"]) & set(first_live["done"]),
          f"the live detail written right after the late picture leaves it out ({first_live and first_live['done']}, "
          f"late {STAGE['late']})")
    check(ds and sorted(ds[-1]["done"]) == ["001", "002", "003"] and not ds[-1]["missing"],
          f"the end's detail names every page, each picture in the store ({ds and ds[-1]['done']})")
    check(status()["n_done"] == 3 and status()["state"] == "done", f"status: done, 3 of 3 ({status().get('n_done')})")

    # ---- a failed end push: a made-up store error on one picture (every put of it); the failed project's detail names
    # only the pictures the store has
    upload(3, job=J2)
    r0 = run(task("start", {"title": ""}, job=J2, options=OPTS))
    check(r0.get("state") == "awaiting", f"set-up 2: the start rests at its quote ({r0.get('state')})")
    FAIL["key"], FAIL["hits"] = CH2 + "out/003.png", 0
    try:
        r2 = watched(confirm_task(CH2, J2))
    finally:
        FAIL["key"] = None
    ds = DETAILS["list"]
    last = ds[-1] if ds else {}
    check(r2.get("state") == "failed" and FAIL["hits"] >= 1 and raw(CH2 + "out/003.png") is None,
          f"the confirm fails on the store error, page 003's picture never reached the store ({r2.get('state')}, "
          f"{FAIL['hits']} refused puts)")
    check(last.get("state") == "failed" and not last.get("missing") and "003" not in last.get("done", {})
          and sorted(last.get("done", {})) == ["001", "002"],
          f"the failed project's detail names 001 and 002 lettered, not 003 (done {last.get('done')}, "
          f"missing {last.get('missing')})")
    missing = [(x["rev"], x["missing"]) for x in ds if x["missing"]]
    check(not missing, f"…and no detail of that task named a picture the store did not have ({missing})")

    # ---- the rule itself
    versions()
    unit()
finally:
    pipeline._Progress.flush = orig_flush
    pipeline.detail_of = orig_detail_of
    client.put_object = orig_put
    fake.stop()
seen_keys, bad = status_seen.problems()
check(not bad, f"verify_stored: every status.json written here is clear by the contract ({len(status_seen.SEEN)} writes; "
               f"{bad[:2]})")
check.done()
