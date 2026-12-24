# SPDX-License-Identifier: AGPL-3.0-only
"""An edit whose container is cut off never ends with a price nobody was asked for (pricing v2; deploy/pipeline.py
_after_cut / _cut_rest / _stamp / _taken / _Bill.taken, transapp jobs.py cut_need / cut_mend, history.py stamp / way_back),
with a real pipeline.work, the headless session, the stand-in worker and model. Every edit kind is cut off after every
single change it makes to the store (a write or a delete), and then:
- nobody does anything: the project shows no price for ▶ Continue;
- the same task comes again (Modal gives a cut-off task to a new container): everything is as if it had never been cut off -
  pages, steps, state, free places, credits. One exception, in the person's favour: a paid fix cut off between its last file
  and its record is not billed;
- it comes again and the letterer fails: no price for ▶ Continue, which then letters what is missing, free;
- another edit comes instead: the project is at rest after it, every page with its picture; where the cut-off edit was to
  read or translate a page again, to call that off or to delete a page, ▶ Continue may be left to finish that page, free;
- ▶ Continue comes next: no price, every page with its picture, and every text box stands where its page's mask has it (a cut
  between the page's reading and its masks takes the edit back whole: _cut_torn, history.py torn).
Also: one store write that fails (the task runs on to its end), an edit after a run that was cut off with every page
lettered, a first paid run cut off and left "stopped", and a project that an older version left "stopped". The credits and the hold of ▶ Continue are the Worker's own
numbers (deploy/worker/src/box.js, projects.js, through node).
The pages of a push go side by side (pipeline._Run.push), so which page's files are there first is the store's doing: the edits
of two pages are cut off as the threads come and once more with the second page's files before the first's.
Made-up pages; no model, no GPU, no network.
Usage: <python> tests/test_deploy_cut_off.py [only the cases whose name holds this]
(The same task again: after every cut. The failing letterer and the other edit: after every third one; after every one with
CUT_OFF_ALL=1, about 15 minutes.)"""
import io
import json
import os
import subprocess
import sys
import threading
import time
from concurrent import futures

from PIL import Image

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..")))
from tests.fake_llm import Check, FakeLLM, make_cfg, page_png, tmp_root  # noqa: E402
from transapp import headless  # noqa: E402
from deploy import crypt, pipeline, r2sync  # noqa: E402
from tests import status_seen  # noqa: E402

status_seen.install()   # (every status.json written is checked by verify_stored at the end)

check = Check()
ONLY = sys.argv[1] if len(sys.argv) > 1 else ""
EVERY = 1 if os.environ.get("CUT_OFF_ALL") == "1" else 3
TREE = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
root = tmp_root("deploy_cut_off_")
fake = FakeLLM().start()
for name in ("FAKE_WORKER_DELAY", "FAKE_WORKER_FAIL", "FAKE_WORKER_FAIL_PAGE", "FAKE_WORKER_FAIL_ONCE"):
    os.environ.pop(name, None)
B, U = "bucket", "u-1"
quiet = lambda *a: None   # noqa: E731
PEM, PUB = crypt.make_pipeline_keys()
CKS = {}
client = r2sync.FolderClient(os.path.join(root, "store"))
cfg = make_cfg(os.path.join(root, "container"), fake.url)
P2 = ("001", "002")


# ---------------------------------------------------------------- the store, the tasks
def raw(key):
    return client.get_object(Bucket=B, Key=key)["Body"].read()


def opened(key):
    parts = key.split("/", 3)
    return crypt.decrypt_bytes(CKS[parts[2]], raw(key), parts[2], parts[3])


def ojson(key):
    return json.loads(opened(key))


def seal(ch, rel, d):
    job = ch.split("/")[2]
    client.put_object(Bucket=B, Key=ch + rel, Body=crypt.encrypt_json(CKS[job], d, job, rel))


def keys(prefix):
    out, tok = [], None
    while True:
        r = client.list_objects_v2(Bucket=B, Prefix=prefix, **({"ContinuationToken": tok} if tok else {}))
        out += [o["Key"] for o in r.get("Contents", [])]
        tok = r.get("NextContinuationToken")
        if not tok:
            return sorted(out)


def factory(cfg_t, user, on_event, log):
    return headless.Session(cfg_t, user=user, on_event=on_event, log=quiet)


def task(job, action, fields=None, **extra):
    ck = CKS.setdefault(job, os.urandom(32))
    env = crypt.seal_task(PUB, ck, U, job, action, fields or {}, None)
    return {"user": U, "job": job, "action": action, "envelope": env, "arrived": int(time.time()), "bx": 2, **extra}


def run(tk, light=False):
    return pipeline.work(tk, (client, B), cfg, [PEM], session_factory=factory, throttle=0.2, log=quiet,
                         mem_dir=os.path.join(root, "mem"), require_memory=False, build="abc123", light=light)


def fix(job, fields, p, b, action="edit", **extra):
    return task(job, action, {**fields, "fix_ok": {"p": p, "b": b}}, fix={"p": p, "b": b, "credits": 40 + 3 * p + 2 * b}, **extra)


def own(n=1):
    """The day's pages the service may letter on its own cost, as the Worker names them beside a free task."""
    return {"own": n, "own_by": int(time.time()) + 1500}


def status(ch):
    return json.loads(raw(ch + "status.json"))


N = [0]


def upload(n):
    N[0] += 1
    job = "20261223-1%05d_abcdef" % N[0]
    ck = CKS.setdefault(job, os.urandom(32))
    man = {"v": 1, "title": "made-up project", "files": []}
    for i in range(1, n + 1):
        obj, data = f"f{i:03d}", page_png(label=str(i))
        client.put_object(Bucket=B, Key=f"in/{U}/{job}/{obj}", Body=crypt.encrypt_bytes(ck, data, job, obj))
        man["files"].append({"obj": obj, "name": f"made-up page {i}.png", "size": len(data)})
    client.put_object(Bucket=B, Key=f"in/{U}/{job}/manifest", Body=crypt.encrypt_json(ck, man, job, "manifest"))
    return job, f"ch/{U}/{job}/"


def confirm(job, ch):
    q = status(ch)["bx"]
    return task(job, "continue", {"quote_ok": {"n": q["q"]["app"], "a": q["qa"]["app"]}},
                quote={"n": q["q"]["app"], "a": q["qa"]["app"], "credits": q.get("credits", 0)})


def project(n=2):
    """A project of n made-up pages (2 text boxes each), read, confirmed and lettered."""
    job, ch = upload(n)
    run(task(job, "start", {"title": ""}, options={"src": "ja", "dst": "en"}))
    must(run(confirm(job, ch)))
    return job, ch


def must(res):
    if not res["ok"]:
        raise SystemExit(f"setup: a task failed ({res})")


def typed(job, tr, p="001", k=1):
    must(run(fix(job, {"page": p, "units": [{"id": k, "tr": tr}]}, 1, 2)))


def box(k):
    return {"box": [10 + 5 * k, 10, 80, 80], "tr": f"added {k}"}


def hand(ch, p):
    return [u["id"] for u in ojson(ch + f"layout/{p}.json")["units"] if u.get("hand")]


def step(ch, p, back=True):
    """The id of the step ↶ (back) / ↷ would move, as the sealed detail tells the page."""
    h = next(x for x in ojson(ch + "detail.enc")["pages"] if x["name"] == p)["hist"]
    return h["steps"][h["cursor"] - 1 if back else h["cursor"]]["id"]


def lose(ch, p, back=True):
    """The saved page of the page's next step is gone from the store: ↶ / ↷ must letter the page."""
    client.delete_object(Bucket=B, Key=ch + f"hist/{p}/{step(ch, p, back)}.box.json")


class LastSeen:
    """The run's progress is written once more between its last page and its end, whatever the clock says: a status that has
    every page lettered while the run still goes (by itself it falls there only when the letterer is slow enough)."""

    def __enter__(self):
        self.real = real = pipeline._Progress.close

        def close(prog):
            first = not prog.closed
            real(prog)
            if first:
                try:
                    prog.flush()
                except Exception:   # noqa: BLE001 (the store is gone: as in the progress thread)
                    pass
        pipeline._Progress.close = close

    def __exit__(self, *a):
        pipeline._Progress.close = self.real


class Cut:
    """The container is gone after the store's k-th change. once: that one change alone fails, the task runs on."""

    def __init__(self, k, once=False):
        self.k, self.once, self.n, self.last, self.gone, self.all = k, once, 0, "nothing", False, []
        self.lock = threading.Lock()

    def _do(self, fn, kw, sign):
        with self.lock:   # (a push's pages come from several threads: one change after another)
            self.n += 1
            if self.n == self.k + 1 if self.once else self.n > self.k:
                self.gone = True
                raise OSError("made-up: the store does not answer")
            out = fn(**kw)
            if not self.gone:
                self.last = sign + kw["Key"].split("/", 3)[-1]
                self.all.append((self.last, kw.get("Body"), kw["Key"].split("/")[2]))
            return out

    def __enter__(self):
        put, rm = client.put_object, client.delete_object
        client.put_object = lambda **kw: self._do(put, kw, "")
        client.delete_object = lambda **kw: self._do(rm, kw, "-")
        return self

    def __exit__(self, *a):
        del client.put_object, client.delete_object


class LastFirst:
    """A pool for r2sync: what was handed in last is done first, one after another, once the first answer is asked for."""

    def __init__(self, _n):
        self.jobs = []

    def submit(self, fn, *a):
        f = futures.Future()
        self.jobs.append((f, fn, a))
        wait = f.result
        f.result = lambda: (self.work(), wait())[1]
        return f

    def work(self):
        while self.jobs:
            f, fn, a = self.jobs.pop()
            try:
                f.set_result(fn(*a))
            except BaseException as e:   # noqa: BLE001 (its asker gets it)
                f.set_exception(e)

    def shutdown(self, wait=True, cancel_futures=False):
        self.jobs.clear()


class Pools:
    """concurrent.futures as r2sync uses it; with `last_first` its pages in the other order."""
    last_first = False

    @staticmethod
    def ThreadPoolExecutor(n):   # noqa: N802 (the library's name)
        return LastFirst(n) if Pools.last_first else futures.ThreadPoolExecutor(n)


r2sync.futures = Pools


def snap(ch):
    return {k: raw(k) for k in keys(ch)}


def back(ch, s):
    now = set(keys(ch))
    for k in now - set(s):
        client.delete_object(Bucket=B, Key=k)
    for k, v in s.items():
        if k not in now or raw(k) != v:
            client.put_object(Bucket=B, Key=k, Body=v)


# ---------------------------------------------------------------- what a project is, and what the Worker makes of it
def timeless(v):
    """A file's content without the times in it (a line's look: `t`)."""
    if isinstance(v, dict):
        return {k: timeless(x) for k, x in v.items() if k != "t"}
    return [timeless(x) for x in v] if isinstance(v, list) else v


def look(ch):
    """Everything a person sees of the project or pays for it, but its times and the names of its steps."""
    have, job = set(keys(ch)), ojson(ch + "job.json")
    out = {"state": job["state"], "redo": job.get("redo") or [], "error": job.get("error") or "",
           "note": (job.get("options") or {}).get("style_note"), "pages": {}}
    bill = ojson(ch + "bill.json")
    st = status(ch)
    out["status"] = {k: st.get(k) for k in ("state", "error_code", "n_pages", "n_done", "open")}
    out["own"], out["fix"] = st["bx"]["own"], bill.get("fix")
    for src in sorted(k for k in have if k.startswith(ch + "src/")):
        p = os.path.splitext(os.path.basename(src))[0]
        pg = {rel: opened(ch + rel) if ch + rel in have else None
              for rel in (f"layout/{p}.json", f"trans/{p}.json", f"masks/{p}_text.png", f"clean/{p}.png", f"out/{p}.png")}
        for rel in (f"layout/{p}.json", f"trans/{p}.json"):   # (what the file says, not the order of its keys)
            if pg[rel] is not None:
                pg[rel] = timeless(json.loads(pg[rel]))
        h = ojson(ch + f"hist/{p}.json") if ch + f"hist/{p}.json" in have else {"steps": [], "cursor": 0}
        pg["hist"] = [(s["who"], s["what"]) for s in h["steps"]], h["cursor"]
        pg["bill"] = bill["pages"].get(p)
        pg["hidden"] = p in (job.get("hidden") or [])
        out["pages"][p] = pg
    return out


def differ(a, b):
    """The names of the parts in which two looks are not the same."""
    out = [k for k in a if k != "pages" and a[k] != b[k]]
    if set(a["pages"]) != set(b["pages"]):
        return [*out, "pages"]
    return out + [f"{p} {k}" for p in a["pages"] for k in a["pages"][p] if a["pages"][p][k] != b["pages"][p][k]]


def bare(ch):
    """The shown pages without a picture."""
    v = look(ch)["pages"]
    return [p for p in v if not v[p]["hidden"] and v[p][f"out/{p}.png"] is None]


NODE = """import { readFileSync } from "node:fs";
const [tree, file] = process.argv.slice(2);
const B = await import(tree + "/deploy/worker/src/box.js"), P = await import(tree + "/deploy/worker/src/projects.js");
const price = B.priceList({ PRICE_LIST: "2" });
const { before, statuses } = JSON.parse(readFileSync(file, "utf8"));
const seen = before ? B.chargeOf(P.cleanStatus(before), price, null).seen : null;
console.log(JSON.stringify(statuses.map((x) => {
  let st = P.cleanStatus(x);
  if (P.ACTIVE.includes(st.state) || st.open === 1) st = { ...st, state: "failed", error_code: st.error_code || "no_news" };
  const c = B.chargeOf(st, price, seen), n = st.n_pages;
  const next = P.FINAL.includes(st.state) && !(st.state === "done" && n > 0 && st.n_done >= n);
  const again = B.againOf(st.bx, st.state, price);
  const hold = next ? Math.max(0, B.credits(B.restCounts(st.bx, n, price, false, again), price) - c.gross) : 0;
  return { state: st.state, code: st.error_code, next, hold, again, credits: c.credits };
})));
"""
with open(os.path.join(root, "worker.mjs"), "w", encoding="utf-8") as f:
    f.write(NODE)


def worker(statuses, before=None):
    """For each status.json, once nobody writes it any more: the state shown, is ▶ Continue offered, what it holds, the
    credits charged so far (`before`: the status.json the last charge was made on; what was charged stays charged)."""
    path = os.path.join(root, "statuses.json")
    with open(path, "w", encoding="utf-8") as f:
        json.dump({"before": before, "statuses": statuses}, f)
    r = subprocess.run(["node", os.path.join(root, "worker.mjs"), TREE, path], capture_output=True, text=True, timeout=60)
    if r.returncode:
        raise SystemExit("the Worker's numbers: " + r.stderr[-800:])
    return json.loads(r.stdout)


# ---------------------------------------------------------------- the edits: each -> (job, ch, task, light class?)
def three():
    """Two pages; page 001 with two typed lines, one after the other."""
    job, ch = project()
    typed(job, "two")
    typed(job, "three")
    return job, ch


def move(op="undo", named=False, letters=False):
    def make():
        job, ch = three()
        if op == "redo":
            must(run(task(job, "edit", {"page": "001", "history": "undo"}, move=1, light=1), light=True))
        f = {"page": "001", "history": op, **({"step": step(ch, "001", op == "undo")} if named else {})}
        if letters:
            lose(ch, "001", op == "undo")
        return job, ch, task(job, "edit", f, move=1, **({"letters": 1, **own()} if letters else {"light": 1})), not letters
    return make


def move_group(letters):
    def make():
        job, ch = three()
        e = [{"page": p, "units": [{"id": 1, "tr": f"both {p}"}]} for p in P2]
        must(run(fix(job, {"edits": e, "what": "edit"}, 2, 4)))
        if letters:
            lose(ch, "002")
        return job, ch, task(job, "edit", {"page": "001", "history": "undo"}, move=1,
                             **({"letters": 1, **own(2)} if letters else {"light": 1})), not letters
    return make


def move_box(op):
    def make():
        job, ch = three()
        must(run(task(job, "edit", {"page": "001", "addbox": box(0)}, **own())))
        if op == "redo":
            must(run(task(job, "edit", {"page": "001", "history": "undo"}, move=1, light=1), light=True))
        return job, ch, task(job, "edit", {"page": "001", "history": op}, move=1, light=1), True
    return make


def move_read(op):
    """↶ / ↷ of a page read again; the new reading found one text box more, and its price was confirmed."""
    def make():
        job, ch = three()
        os.environ["FAKE_WORKER_MORE"] = "001"
        try:
            must(run(fix(job, {"page": "001", "what": "read"}, 1, 2, action="redo")))
        finally:
            os.environ.pop("FAKE_WORKER_MORE")
        must(run(confirm(job, ch)))
        if op == "redo":
            must(run(task(job, "edit", {"page": "001", "history": "undo"}, move=1, light=1), light=True))
        return job, ch, task(job, "edit", {"page": "001", "history": op}, move=1, light=1), True
    return make


def move_hide():
    job, ch = three()
    must(run(task(job, "edit", {"page": "002", "page_action": "hide"}, light=1), light=True))
    return job, ch, task(job, "edit", {"page": "002", "history": "undo"}, move=1, light=1), True


def call_off(state):
    """A 🈂 that never ended (its page has no lines) is called off by ↶."""
    def make():
        job, ch = three()
        j = ojson(ch + "job.json")
        j["redo"] = [{"page": "001", "what": "translate"}]
        if state != "done":
            j.update(state=state, error="made-up")
            client.put_object(Bucket=B, Key=ch + "status.json",
                              Body=json.dumps({**status(ch), "state": state, "error_code": "failed"}).encode())
        seal(ch, "job.json", j)
        client.delete_object(Bucket=B, Key=ch + "trans/001.json")
        return job, ch, task(job, "edit", {"page": "001", "history": "undo"}, move=1, letters=1, **own()), False
    return make


def line_back():
    job, ch = project()
    was = ojson(ch + "trans/001.json")["units"]["1"]["tr"]
    typed(job, "changed by the agent")
    typed(job, "another line", k=2)
    u = {"id": 1, "tr": was, "keep": False, "scale": 0, "font": "", "dir": "", "box": None}
    return job, ch, task(job, "edit", {"page": "001", "units": [u], "back": 1}, **own()), False


def add_box():
    job, ch = three()
    return job, ch, task(job, "edit", {"page": "001", "addbox": box(0)}, **own()), False


def add_paid():
    job, ch = three()
    for k in range(pipeline.BOX_FREE_ADD):
        must(run(task(job, "edit", {"page": "001", "addbox": box(k)}, **own())))
    of = len(ojson(ch + "layout/001.json")["units"]) + 1
    return job, ch, fix(job, {"page": "001", "addbox": box(5), "extra_ok": {"n": 1}}, 1, of, extra={"n": 1, "credits": 1}), False


def unbox(pages):
    def make():
        job, ch = three()
        for p in pages:
            must(run(task(job, "edit", {"page": p, "addbox": box(0)}, **own())))
        e = [{"page": p, "units": [{"id": hand(ch, p)[0], "remove": True}]} for p in pages]
        return job, ch, task(job, "edit", e[0] if len(e) == 1 else {"edits": e, "what": "edit"}, **own(len(e))), False
    return make


def page_action(what):
    def make():
        job, ch = three()
        if what == "show":
            must(run(task(job, "edit", {"page": "002", "page_action": "hide"}, light=1), light=True))
        f = {"page": "002", "page_action": what, **({"confirm": True} if what == "delete" else {})}
        return job, ch, task(job, "edit", f, **({"light": 1} if what == "hide" else own())), what == "hide"
    return make


def note():
    job, ch = three()
    return job, ch, task(job, "edit", {"style_note": "made-up note"}, light=1), True


def paid(fields, p, b, action="edit"):
    def make():
        job, ch = three()
        return job, ch, fix(job, fields, p, b, action=action), False
    return make


FREE = [
    ("↶", move()), ("↶ of a named step", move(named=True)), ("↷", move("redo")),
    ("↶ that letters the page", move(letters=True)), ("↶ of a named step that letters the page", move(named=True, letters=True)),
    ("↷ that letters the page", move("redo", letters=True)),
    ("↶ of a change on two pages", move_group(False)), ("↶ of a change on two pages that letters one", move_group(True)),
    ("↶ of an added box", move_box("undo")), ("↷ of an added box", move_box("redo")), ("↶ of a hidden page", move_hide),
    ("↶ of a page read again", move_read("undo")), ("↷ of a page read again", move_read("redo")),
    ("↶ that calls off a 🈂", call_off("done")), ("↶ that calls off a 🈂 that failed", call_off("failed")),
    ("Undo this change", line_back), ("a free text box added", add_box),
    ("an added box taken away", unbox(("001",))), ("added boxes taken away on two pages", unbox(P2)),
    ("a page hidden", page_action("hide")), ("a hidden page shown", page_action("show")), ("a page deleted", page_action("delete")),
    ("the style note", note),
]
PAID = [
    ("a line typed, paid", paid({"page": "001", "units": [{"id": 1, "tr": "paid words"}]}, 1, 2)),
    ("a line translated again, paid", paid({"page": "001", "units": [{"id": 1, "retranslate": True}]}, 1, 2)),
    ("lines typed on two pages, paid", paid({"edits": [{"page": p, "units": [{"id": 1, "tr": f"paid {p}"}]} for p in P2],
                                            "what": "edit"}, 2, 4)),
    ("the agent's lines lettered, paid", paid({"letter": {"pages": [{"page": "001", "lines": [
        {"id": 2, "tr": "made-up agent line", "lettering": "app"}]}]}, "who": "agent"}, 1, 2)),
    ("a text box beyond the free ones, paid", add_paid),
    ("🈂 one page, paid", paid({"page": "001", "what": "translate"}, 1, 2, action="redo")),
    ("🔎 one page, paid", paid({"page": "001", "what": "read"}, 1, 2, action="redo")),
]


SECOND = ", the second page first"
for some in (FREE, PAID):
    some += [(name + SECOND, make) for name, make in some if "two pages" in name]


# (what these leave when another edit comes instead of them is a page ▶ Continue finishes)
LATER = ("↶ that calls off a 🈂", "↶ that calls off a 🈂 that failed", "a page deleted", "🈂 one page, paid", "🔎 one page, paid")


# (these change a page's text boxes and its masks: ▶ Continue after every one of their cuts)
BOXES = ("a free text box added", "↶ of an added box", "↷ of an added box", "↶ of a page read again", "↷ of a page read again",
         "a text box beyond the free ones, paid", "an added box taken away")


def masks(ch):
    """{page: (its text boxes' places, its text mask)}: the two are one state's, never one of each."""
    out = {}
    for p in P2:
        if {ch + f"layout/{p}.json", ch + f"masks/{p}_text.png"} <= set(keys(ch)):
            m = Image.open(io.BytesIO(opened(ch + f"masks/{p}_text.png")))
            out[p] = (json.dumps([[b["id"], b["bbox"]] for b in ojson(ch + f"layout/{p}.json")["blocks"]]), m.size, m.tobytes())
    return out


def unfit(changes, had):
    """The erased pictures an edit changed in the store without their report made unfit before the page's lines and its true
    one sent after the picture (Run.reports_open)."""
    names, out = [x[0] for x in changes], []
    for i, (rel, _b, job) in enumerate(changes):
        if not (rel.startswith("clean/") and rel.endswith(".png") and any(k.endswith(f"/{job}/{rel}") for k in had)):
            continue
        rep = rel[:-4] + ".json"
        at = [j for j, n in enumerate(names) if n == rep]
        own = [j for j, n in enumerate(names) if n in (f"trans/{rel[6:-4]}.json", f"layout/{rel[6:-4]}.json")]
        what = [json.loads(crypt.decrypt_bytes(CKS[job], changes[j][1], job, rep)) for j in at]
        if len(at) != 2 or not at[0] < min([i, *own]) or at[1] < i or what[0] != pipeline.ERASE_OPEN or what[1] == what[0]:
            out.append(rel)
    return out


def said(rows, n=4):
    return "; ".join(rows[:n]) + (f" … ({len(rows)} in all)" if len(rows) > n else "")


def next_edit(job, ch):
    """Another Apply, as the page would send it now (its price: the text boxes the page has)."""
    of = len([u for u in ojson(ch + "layout/001.json")["units"]]) if ch + "layout/001.json" in keys(ch + "layout/") else 2
    return run(fix(job, {"page": "001", "units": [{"id": 2, "tr": "the next Apply"}]}, 1, of))


# ---------------------------------------------------------------- 1. every edit, cut off after every change of the store
for free, cases in ((True, FREE), (False, PAID)):
    for name, make in cases:
        if ONLY and ONLY not in name:
            continue
        Pools.last_first = name.endswith(SECOND)
        J, CH, tk, light = make()
        s0, m0 = snap(CH), masks(CH)
        run(tk, light)
        with Cut(10 ** 9) as c:
            back(CH, s0)
            c.n, c.all = 0, []
            r0 = run(tk, light)
        want, total, was, m1 = look(CH), c.n, json.loads(s0[CH + "status.json"]), masks(CH)
        w0, w1 = worker([was, status(CH)], was)
        # (a project that had failed for a reason stays so, its work still to be finished free)
        good = r0["ok"] and want["state"] == "done" and not w1["next"] or was["state"] == want["state"] == "failed"
        check(good and not w1["hold"] and not bare(CH) and (w1["credits"] == w0["credits"] or not free),
              f"{name}: made whole ({total} changes of the store): {want['state']}, {w0['credits']} -> {w1['credits']} credits ({r0.get('error_code')})")
        rows = []
        for k in range(1, total):
            back(CH, s0)
            with Cut(k) as c:
                run(tk, light)
            if not c.gone:
                break
            at, cut = f"cut {k} after {c.last}", snap(CH)
            rows.append(("nothing", at, status(CH), None))
            # the same task again
            r = run(tk, light)
            d = differ(want, look(CH))
            if d and not free and c.last == "job.json":   # (the exception above: not billed, the rest as ever)
                d = [x for x in d if x != "fix"]
            same = r.get("error_code") == r0.get("error_code") and not d
            rows.append(("again", at, status(CH), None if same else f"{r.get('error_code') or 'ok'}: {', '.join(d)}"))
            # ▶ Continue instead
            if name in BOXES or not (total - 1 - k) % EVERY:
                back(CH, cut)
                if worker([status(CH)], was)[0]["next"]:
                    r = run(task(J, "continue", {}))
                    torn = [p for p, m in masks(CH).items() if m not in (m0.get(p), m1.get(p))]
                    # (a further box not billed yet: the page waits for its quote, as after any ▶ Continue; nothing is charged)
                    waits = "beyond the free" in name and status(CH)["state"] == "awaiting"
                    ok = r["ok"] and (waits or not bare(CH)) and not torn
                    rows.append(("▶", at, status(CH), None if ok else f"{r.get('error_code')}, no picture: {bare(CH)}, masks of another state: {torn}"))
            if (total - 1 - k) % EVERY:   # (the last cut in any case)
                continue
            # ... and the letterer fails
            back(CH, cut)
            os.environ["FAKE_WORKER_FAIL"] = "typeset"
            run(tk, light)
            os.environ.pop("FAKE_WORKER_FAIL")
            rows.append(("fails", at, status(CH), None))
            if worker([status(CH)])[0]["next"]:
                r = run(task(J, "continue", {}))
                rows.append(("fails, then ▶", at, status(CH), None if r["ok"] and not bare(CH) else f"{r.get('error_code')}, no picture: {bare(CH)}"))
            # another edit instead
            back(CH, cut)
            r = next_edit(J, CH)
            ok = r["ok"] and status(CH)["state"] == "done" and not bare(CH) or r.get("error_code") in ("quote_changed", "quote_needed")
            if name in LATER and status(CH)["state"] == "failed":
                rows.append(("another", at, status(CH), None))
                top = worker([status(CH)], was)[0]["credits"]
                r = run(task(J, "continue", {}))
                w = worker([status(CH)], was)[0]
                ok = r["ok"] and w["state"] == "done" and not bare(CH) and w["credits"] <= top
            rows.append(("another", at, status(CH), None if ok else f"{r.get('error_code')}, {status(CH)['state']}, no picture: {bare(CH)}"))
        seen = worker([x[2] for x in rows], was)
        for then, text in (("nothing", "nobody does anything"), ("again", "the same task again"), ("fails", "again, the letterer fails"),
                           ("fails, then ▶", "... and ▶ Continue after it"), ("another", "another Apply instead"),
                           ("▶", "▶ Continue instead")):
            mine = [(x, w) for x, w in zip(rows, seen) if x[0] == then]
            bad = [f"{x[1]}: holds {w['hold']} ({w['state']} {w['code']})" for x, w in mine
                   if w["hold"] or w["state"] == "stopped" or w["state"] == "failed" and not w["code"]]
            if then != "another":   # (never more than the whole task cost)
                bad += [f"{x[1]}: {w['credits']} credits" for x, w in mine if w["credits"] > w1["credits"]]
            bad += [f"{x[1]}: {x[3]}" for x, w in mine if x[3]]
            if mine:
                also = {"again": ", as if never cut off", "fails, then ▶": ", every page there", "another": ", every page there",
                        "▶": ", every page there or waiting for its quote, its boxes where its masks are"}
                check(not bad, f"{name}, {len(mine)} cuts, {text}: no price{also.get(then, '')}" + (f" | {said(bad)}" if bad else ""))

# ---------------------------------------------------------------- 2. one write or delete that fails, the task runs on
Pools.last_first = False
for name, make in FREE + PAID:
    if ONLY and ONLY not in name or name not in ("↶ that letters the page", "a free text box added", "added boxes taken away on two pages",
                                                 "a line typed, paid", "a hidden page shown"):
        continue
    J, CH, tk, light = make()
    s0, bad, rows = snap(CH), [], []
    with Cut(10 ** 9) as c:
        run(tk, light)
    top = worker([status(CH)])[0]["credits"]
    for k in range(1, c.n):
        back(CH, s0)
        with Cut(k, once=True) as c1:
            r = run(tk, light)
        if c1.gone:
            rows.append((f"write {k + 1} fails, after {c1.last}", status(CH), bare(CH), r.get("error_code") or "ok"))
    for (at, st, none, code), w in zip(rows, worker([x[1] for x in rows])):
        if w["hold"] or w["state"] == "stopped" or w["credits"] > top or (none and not w["next"]):
            bad.append(f"{at}: {code}, {w['state']}, holds {w['hold']}, {w['credits']} credits, no picture: {none}")
    check(not bad, f"{name}, each of its {len(rows)} writes failing once: no price, a page without its picture is ▶ Continue's, free"
          + (f" | {said(bad)}" if bad else ""))

# ---------------------------------------------------------------- 3. an edit after a run that was cut off, and an old "stopped"
if not ONLY or ONLY in "a run":
    J, CH = upload(2)
    run(task(J, "start", {"title": ""}, options={"src": "ja", "dst": "en"}))
    s0, tk = snap(CH), confirm(J, CH)
    with LastSeen(), Cut(10 ** 9) as c:
        must(run(tk))
    w1, rows = worker([status(CH)])[0], []
    for k in range(1, c.n):
        back(CH, s0)
        with LastSeen(), Cut(k) as c1:
            run(tk)
        st = status(CH)
        if c1.gone and st["n_pages"] == st["n_done"] == 2:   # (the Worker takes an edit then)
            r = run(task(J, "edit", {"page": "002", "page_action": "hide"}, light=1), light=True)
            rows.append((f"cut {k} after {c1.last}", status(CH), r.get("error_code") or "ok"))
    bad = [f"{x[0]}: {x[2]}, {w['state']}, holds {w['hold']}, {w['credits']} credits" for x, w in zip(rows, worker([x[1] for x in rows]))
           if x[2] != "ok" or w["state"] != "done" or w["hold"] or w["credits"] > w1["credits"]]
    check(rows and not bad, f"a run cut off with every page lettered ({len(rows)} cuts), then a page hidden: done, no price | {said(bad)}")

if not ONLY or ONLY in "a first run stopped":
    # (an older version, or a second cut, leaves such a run "stopped": the same job goes on, box.js againOf)
    J, CH = upload(2)
    run(task(J, "start", {"title": ""}, options={"src": "ja", "dst": "en"}))
    s0, tk = snap(CH), confirm(J, CH)
    with Cut(10 ** 9) as c:
        must(run(tk))
    w1, rows, ends = worker([status(CH)])[0], [], []
    for k in range(1, c.n, 1 if EVERY == 1 else 5):
        back(CH, s0)
        with Cut(k) as c1:
            run(tk)
        if not c1.gone:
            continue
        seal(CH, "job.json", {**ojson(CH + "job.json"), "state": "stopped"})
        client.put_object(Bucket=B, Key=CH + "status.json", Body=json.dumps(
            {**{x: v for x, v in status(CH).items() if x != "open"}, "state": "stopped"}).encode())
        rows.append((f"cut {k} after {c1.last}", status(CH)))
        r, more = run(task(J, "continue")), False
        if status(CH)["state"] == "awaiting":   # (cut before the confirm was stored: its quote is asked again)
            more, r = worker([status(CH)])[0]["again"], run(confirm(J, CH))
        ends.append((status(CH), r.get("error_code") or "ok", bare(CH), more))
    bad = []
    for x, w, e, z in zip(rows, worker([x[1] for x in rows]), ends, worker([e[0] for e in ends])):
        if (not w["next"] or w["hold"] + w["credits"] > w1["credits"] or e[1] != "ok" or e[2] or e[3]
                or z["state"] != "done" or z["credits"] != w1["credits"]):
            bad.append(f"{x[0]}: {w['credits']} credits, holds {w['hold']}; then {e[1]}, {z['state']}, {z['credits']} credits, "
                       f"no picture: {e[2]}, a further run: {e[3]}")
    check(rows and not bad, f"a first paid run cut off and left \"stopped\" ({len(rows)} cuts): ▶ Continue holds the rest of its price only, "
          f"and ends at {w1['credits']} credits as agreed | {said(bad)}")

if not ONLY or ONLY in "stopped":
    for name, make in (("↶", move()), ("a page hidden", page_action("hide")), ("a line typed, paid", PAID[0][1])):
        J, CH, tk, light = make()
        seal(CH, "job.json", {**ojson(CH + "job.json"), "state": "stopped"})
        client.put_object(Bucket=B, Key=CH + "status.json", Body=json.dumps({**status(CH), "state": "stopped"}).encode())
        r = run(tk, light)
        w = worker([status(CH)])[0]
        check(r["ok"] and w["state"] == "done" and not w["next"] and ojson(CH + "job.json")["state"] == "done",
              f"a finished project an older version left \"stopped\", then {name}: done, no ▶ Continue ({r.get('error_code')}, {w})")

if not ONLY or ONLY in "read again, cut off":
    # (as a 🔎 leaves the store when its container goes between two of the page's files: the new reading numbers the page's
    # text the other way round)
    for what in ("the lines", "the lines and the reading"):
        J, CH = three()
        m0, t0, w0 = masks(CH), ojson(CH + "trans/001.json"), worker([status(CH)])[0]
        lay, tr = ojson(CH + "layout/001.json"), ojson(CH + "trans/001.json")
        one, two = (str(u["id"]) for u in lay["units"][:2])
        tr["units"][one], tr["units"][two] = tr["units"][two], tr["units"][one]
        seal(CH, "trans/001.json", tr)
        if what != "the lines":
            ids = [b["id"] for b in lay["blocks"]]
            other = dict(zip(ids, reversed(ids)))
            for b in lay["blocks"]:
                b["id"] = other[b["id"]]
            for u in lay["units"]:
                u["blocks"] = [other[k] for k in u["blocks"]]
            seal(CH, "layout/001.json", lay)
        client.delete_object(Bucket=B, Key=CH + "out/001.png")
        seal(CH, "job.json", {**ojson(CH + "job.json"), "state": "translating", "redo": [{"page": "001", "what": "read"}]})
        client.put_object(Bucket=B, Key=CH + "status.json", Body=json.dumps({**status(CH), "state": "translating", "open": 1}).encode())
        r = run(task(J, "continue", {}))
        t1 = ojson(CH + "trans/001.json")
        same = masks(CH) == m0 and [t1["units"][k].get("tr") for k in (one, two)] == [t0["units"][k].get("tr") for k in (one, two)]
        w = worker([status(CH)])[0]
        check(r["ok"] and same and not bare(CH) and w["credits"] <= w0["credits"] and w["state"] == "done",
              f"a page read again, cut off after {what} alone, ▶ Continue: as it was before, no price ({r.get('error_code')}, {same}, {w})")

if not ONLY or ONLY in "keep original, cut off":
    # (a line a person ticked, unticked again, and the container goes between the page's lines and its layout, which has the note)
    J, CH = three()
    k = ojson(CH + "layout/001.json")["units"][1]["id"]
    must(run(fix(J, {"page": "001", "units": [{"id": k, "keep": True}]}, 1, 1)))
    w0, tr = worker([status(CH)])[0], ojson(CH + "trans/001.json")
    note = [u.get("keep") for u in ojson(CH + "layout/001.json")["units"] if u["id"] == k]
    tr["units"][str(k)]["keep"] = False
    seal(CH, "trans/001.json", tr)
    client.delete_object(Bucket=B, Key=CH + "out/001.png")
    client.put_object(Bucket=B, Key=CH + "status.json", Body=json.dumps({**status(CH), "state": "downloading", "note_code": "opening", "open": 1}).encode())
    r = run(task(J, "continue", {}))
    keep, w = ojson(CH + "trans/001.json")["units"][str(k)].get("keep"), worker([status(CH)])[0]
    check(note == [True] and r["ok"] and keep is True and not bare(CH) and w["credits"] <= w0["credits"] and w["state"] == "done",
          f"keep original, cut off between the line and its note, ▶ Continue: the two agree, no price ({r.get('error_code')}, {note}, {keep}, {w})")

if not ONLY or ONLY in "an erase report":
    # (the stand-in eraser writes no report: written here, as the real one leaves it beside its picture)
    push = pipeline._Run.push_files

    def reported(run, *a):
        """Every erased page of the task's folder has a report that names the lines the page erases."""
        for p in P2:
            lay, pic = os.path.join(run.root, "layout", p + ".json"), os.path.join(run.root, "clean", p + ".png")
            if os.path.isfile(lay) and os.path.isfile(pic):
                with open(lay, encoding="utf-8") as f, open(pic[:-4] + ".json", "w", encoding="utf-8") as r:
                    json.dump({"units": {str(u["id"]): {"ink": 0, "blobs": 0} for u in json.load(f)["units"]}}, r)
        return push(run, *a)

    pipeline._Run.push_files = reported
    try:
        for name in ("a free text box added", "an added box taken away"):
            J, CH, tk, light = dict(FREE + PAID)[name]()
            had = set(keys(CH))
            with Cut(10 ** 9) as c:
                must(run(tk, light))
            names, bad = [x[0] for x in c.all], unfit(c.all, had)
            check("clean/001.png" in names and not bad,
                  f"an erase report, {name}: made unfit before anything of the page goes, the page's own one sent after the picture | {bad} {names if bad else ''}")
    finally:
        pipeline._Run.push_files = push

_, bad = status_seen.problems()
check(not bad, f"every status written is a whole one ({bad[:2]})")
fake.stop()
check.done()
