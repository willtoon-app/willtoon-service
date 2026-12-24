# SPDX-License-Identifier: AGPL-3.0-only
"""A task's changed files go to the store page beside page (deploy/pipeline.py _Run.push, _rounds, take_away; deploy/r2sync.py
abreast, CALLS, AT_ONCE): the store takes about half a second an answer, and an ↶ of a change on 200 pages sends or removes 5 to
7 files of each, so one after another it ran into the light container's limit. What keeps a push that is cut off anywhere safe
stays: a page's files go one after another in push_end's order, and no file of a later kind goes before every file of the kinds
before it is there, on any page. Checked, with a folder-backed store:
- several pages at once, never more than CALLS, never more than AT_ONCE bytes; one file alone, or one page's files, go from the
  calling thread;
- a push cut off after any number of its changes, the store answering in any order, leaves every kind before the last one whole,
  and of that one the first files of each page; what the task says it sent and removed is what the store has;
- an upload or a removal that fails stops the push with its own error: nothing is on its way afterwards.
What a project cut off so becomes: test_deploy_cut_off.py. Made-up files; no model, no GPU, no network.
Usage: <python> tests/test_deploy_push.py"""
import json
import os
import random
import shutil
import sys
import threading
import time

REPO = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
sys.path.insert(0, REPO)
from tests.fake_llm import Check, tmp_root  # noqa: E402
from deploy import crypt, pipeline, r2sync  # noqa: E402

check = Check()
root = tmp_root("deploy_push_")
B, U, J, CK = "bucket", "u-1", "20261223-120000_push", os.urandom(32)
CH = f"ch/{U}/{J}/"


class Late(r2sync.FolderClient):
    """The folder store: each change takes `late(rel)` seconds; `meet` = that many are waited for (5 s at most, once); `cut` = no
    change is made after that many, `refuse` = the end of a key whose change fails."""

    def __init__(self, path):
        super().__init__(path)
        self.lock, self.met = threading.Condition(), threading.Event()
        self.again()

    def again(self, meet=0, late=None, cut=None, refuse=None):
        self.now = self.most = self.asked = 0
        self.meet, self.late, self.cut, self.refuse = meet, late or (lambda _r: 0), cut, refuse
        self.made, self.threads = [], set()
        self.met.clear()

    def _change(self, op, Key, do):
        rel = Key.split("/", 3)[-1]
        with self.lock:
            self.asked += 1
            self.now += 1
            self.most = max(self.most, self.now)
            self.threads.add(threading.get_ident())
            if self.meet and self.now >= self.meet:
                self.met.set()
        try:
            if self.meet and not self.met.wait(5):
                self.met.set()   # (they never met: the rest goes on, `most` tells)
            time.sleep(self.late(rel))
            with self.lock:   # (one change after another: "cut" is a moment)
                if self.refuse and rel.endswith(self.refuse) or self.cut is not None and len(self.made) >= self.cut:
                    raise OSError("made-up: the store does not answer")
                out = do()
                self.made.append((op, rel))
                return out
        finally:
            with self.lock:
                self.now -= 1

    def put_object(self, Bucket, Key, Body, ContentType=None, **_):
        return self._change("put", Key, lambda: super(Late, self).put_object(Bucket, Key, Body, ContentType))

    def delete_object(self, Bucket, Key):
        return self._change("del", Key, lambda: super(Late, self).delete_object(Bucket, Key))


client = Late(os.path.join(root, "store"))
cs = r2sync.ProjectStore(client, B, U, J, CK)


def write(d, rel, data):
    p = os.path.join(d, *rel.split("/"))
    os.makedirs(os.path.dirname(p), exist_ok=True)
    with open(p, "wb") as f:
        f.write(data)


def stored():
    return {r: cs.get_sealed(r) for r in cs.project_objects()}


page = lambda rel: rel.split("/")[1].split(".")[0]   # noqa: E731

# ---------------------------------------------------------------- 1. ProjectStore.push_files, delete
many = os.path.join(root, "many")
DATA = {f"trans/{i:03d}.json": os.urandom(64) for i in range(1, 101)}
for rel, data in DATA.items():
    write(many, rel, data)
client.again(meet=r2sync.CALLS)
done = cs.push_files(many, sorted(DATA), apart=page)
check(client.most == r2sync.CALLS and stored() == DATA and done == r2sync.walk(many),
      f"100 pages, a file each: {client.most} on their way at once, never more than CALLS ({r2sync.CALLS}); each stored as it is and told")
client.again()
cs.push_files(many, sorted(DATA))
check(client.most == 1 and client.threads == {threading.get_ident()} and [r for _, r in client.made] == sorted(DATA),
      "without `apart`: one after another in the order given, from the calling thread")
client.again()
cs.push_files(many, ["trans/007.json"], apart=page)
check(client.threads == {threading.get_ident()}, "one file: from the calling thread, no thread of its own")
was, r2sync.AT_ONCE = r2sync.AT_ONCE, 3 * 64 + 10
client.again(late=lambda _r: 0.002)
cs.push_files(many, sorted(DATA), apart=page)
check(1 < client.most <= 3, f"files of a third of AT_ONCE: {client.most} at once, 3 at most")
r2sync.AT_ONCE = 1
client.again(late=lambda _r: 0.001)
cs.push_files(many, sorted(DATA)[:9], apart=page)
check(client.most == 1, f"files above AT_ONCE: one at a time ({client.most})")
r2sync.AT_ONCE = was
write(many, "draw/001.json", b"the browser's")
client.again()
done = cs.push_files(many, ["draw/001.json", "status.json", "trans/404.json", "trans/001.json", "trans/002.json"], apart=page)
check(sorted(done) == ["trans/001.json", "trans/002.json"] == sorted(r for _, r in client.made),
      "a file that is gone is passed over, the browser's own and the store's own are never sent")
client.again(meet=r2sync.CALLS)
gone = cs.delete(sorted(DATA), apart=page)
check(client.most == r2sync.CALLS and sorted(gone) == sorted(DATA) and not cs.project_objects(), "100 files removed: side by side, each told")
client.again(late=lambda _r: 0.05, refuse="trans/003.json")
done = {}
try:
    cs.push_files(many, sorted(DATA), done, apart=page)
    err = None
except OSError as e:
    err = e
asked, now, have = client.asked, client.now, set(cs.project_objects())
time.sleep(0.2)
check(err is not None and now == 0 and client.asked == asked < 100 and set(done) == have == set(cs.project_objects()),
      f"an upload that fails: its error, nothing on its way any more ({asked} of 100 begun), the {len(done)} told are the ones stored")
three = [f"{d}/{i:03d}.json" for d in ("layout", "out", "trans") for i in range(1, 11)]
for rel in three:
    write(many, rel, b"three a page")
client.again(meet=10, refuse="layout/003.json", late=lambda rel: 0.0 if rel == "layout/003.json" else 0.4)
try:
    cs.push_files(many, three, apart=page)
    err = None
except OSError as e:
    err = e
check(err is not None and client.asked == 10 and {r.split("/")[0] for _, r in client.made} == {"layout"},
      f"... no page goes on with its next files: {client.asked} of 30 begun, 10 of them with the one that failed")

# ---------------------------------------------------------------- 2. the rounds
blob = lambda c: c * 64   # noqa: E731
ORDER = ["hist/001/base.text.json", "hist/002/s0001.text.json", "src/001.png", "trans/001.json", "trans/002.json", "layout/002.json",
         "clean/001.json", "names.json", "out/001_fit.json", "out/002_fit.json", "clean/001.png", "out/001.png", "clean/001.json",
         "hist/001.json", "hist/002.json", "job.json", "bill.json"]
got = pipeline._rounds(ORDER)
check([r for some in got for r in some] == ORDER and [len(x) for x in got] == [3, 2, 1, 1, 1, 2, 2, 1, 2, 1, 1],
      f"a push's rounds: its order, cut where the kind of file changes; a file of no page alone ({[len(x) for x in got]})")
check(pipeline._rounds([]) == [] and pipeline._rounds(["job.json", "src/001.png", "src/002.png"]) == [["job.json"], ["src/001.png", "src/002.png"]]
      and pipeline._rounds(["out/001.png", "out/002.png", "job.json"]) == [["out/001.png", "out/002.png"], ["job.json"]],
      "a start's job.json before its pages, a finished page's picture before job.json")
check({pipeline._page_line(r) for r in ("src/001.png", "src/001.mul.png", "out/001_fit.json", "masks/001_text.png", "hist/001.json",
                                        "hist/001/s0001.box.json", "hist/001/" + blob("a") + ".png", "finder/001.json")} == {"001"},
      "every file of a page is in that page's line")

# ---------------------------------------------------------------- 3. a push cut off anywhere
PAGES = [f"{i:03d}" for i in range(1, 8)]
GONE = ("006", "007")   # the pages the task removes; every file of the others is new
KINDS = ("src/{}.png", "hist/{}/base.text.json", "trans/{}.json", "layout/{}.json", "clean/{}.json", "out/{}_fit.json", "out/{}_left.json",
         "clean/{}.png", "masks/{}_text.png", "out/{}.png", "hist/{}.json")


def project(d, mark, pages=PAGES):
    for p in pages:
        for k in KINDS:
            write(d, k.format(p), json.dumps({"made": mark, "file": k.format(p)}).encode())
        write(d, f"hist/{p}/s0001.{'box' if mark == 'new' else 'text'}.json", mark.encode())
    write(d, "job.json", mark.encode())
    write(d, "names.json", mark.encode())


def stage(op, rel, first):
    """The place of a change in push_end's order, as its text has it; `first` = the first change of that file in this push."""
    top = rel.split("/")[0]
    if op == "del" and page(rel) not in GONE and first:
        return 0                                     # the old lettered picture and its fit report, before the new ones
    if op == "del":
        return 11 if rel.startswith("src/") else 10  # what the task removed, a page's source last
    if rel.startswith("clean/") and rel.endswith(".json"):
        return 1 if first else 8                     # an erase report that fits nothing; the true one after the picture
    if rel in ("job.json", "names.json"):
        return {"job.json": 12, "names.json": 5}[rel]
    if top == "src" or rel.count("/") == 2:
        return 2
    return {"trans": 3, "layout": 4, "hist": 9}.get(top) or (6 if rel.endswith(".json") else 7)


def staged(made):
    out, seen = [], set()
    for op, rel in made:
        out.append((stage(op, rel, rel not in seen), op, rel))
        seen.add(rel)
    return out


old, pulled = os.path.join(root, "old"), os.path.join(root, "pulled")
project(old, "old")
client.again()
first = pipeline._Run(cs, J, "b", {}, lambda *a: None)
first.root = old
first.push(sorted(r2sync.walk(old), key=pipeline._push_rank))
store0 = os.path.join(root, "store0")
shutil.copytree(client.root, store0)


def push(**kw):
    """The push of the changed folder from the same store as before. -> (the task's side, its error)"""
    shutil.rmtree(client.root)
    shutil.copytree(store0, client.root)
    shutil.rmtree(pulled, ignore_errors=True)
    os.makedirs(pulled)
    run = pipeline._Run(cs, J, "b", {}, lambda *a: None)
    run.root = pulled
    client.again()
    _, run.base = cs.pull_project(pulled)
    project(pulled, "new", [p for p in PAGES if p not in GONE])
    for r in run.base:
        if "/" in r and page(r) in GONE:
            os.remove(os.path.join(pulled, *r.split("/")))
    client.again(**kw)
    try:
        run.push_files()
        return run, None
    except OSError as e:
        return run, e


run, err = push()
whole = staged(client.made)
have, here = stored(), {r: open(os.path.join(pulled, *r.split("/")), "rb").read() for r in r2sync.walk(pulled)}
check(err is None and have == here and f"src/{GONE[0]}.png" not in have, "a push that is not cut off: the store is the folder")
want = {}
for s, op, rel in whole:
    want.setdefault((s, page(rel) if "/" in rel else rel), []).append((op, rel))
check([s for s, _, _ in whole] == sorted(s for s, _, _ in whole) and {s for s, _, _ in whole} == set(range(13)),
      f"its {len(whole)} changes in 13 kinds, each over before the next begins")

rnd, bad, seen, worst = random.Random(7), [], set(), 0
names = {rel for _, _, rel in whole} | set(run.base)
for k in range(len(whole)):
    run, err = push(cut=k, late=lambda _r: rnd.random() * 0.004)
    made = staged(client.made)
    top = max((s for s, _, _ in made), default=0)
    mine = {}
    for s, op, rel in made:
        mine.setdefault((s, page(rel) if "/" in rel else rel), []).append((op, rel))
    if err is None or len(made) != k:
        bad.append(f"cut {k}: {len(made)} changes, {err}")
    bad += [f"cut {k}: kind {s} of {p} not whole before kind {top}" for (s, p), x in want.items() if s < top and sorted(mine.get((s, p), [])) != sorted(x)]
    bad += [f"cut {k}: {p}, kind {s}: {x} is not how {want.get((s, p))} begins" for (s, p), x in mine.items() if x != want.get((s, p), [])[:len(x)]]
    # (what the task holds for sent / removed: the last change of each file that the store has)
    last = {rel: op for op, rel in client.made}
    unfit = {rel for s, op, rel in made if s == 1 and not any(z == 8 and r == rel for z, _, r in made)}
    if set(run.sent) != {r for r, op in last.items() if op == "put"} - unfit or run.gone - set(run.sent) != {r for r, op in last.items() if op == "del"}:
        bad.append(f"cut {k}: sent or removed is not what the store has")
    if any(run.base[r] != (-1, 0, "") for r in unfit):
        bad.append(f"cut {k}: an erase report made unfit is not known as such")
    there = set(cs.project_objects())
    if any(run.present(r) != (r in there) for r in names):
        bad.append(f"cut {k}: present() is not the store")
    seen.add(tuple(sorted(len(x) for (s, p), x in mine.items() if s == top)))
    worst = max(worst, client.most)
check(not bad, f"cut off after each of its changes, the store answering in any order: every kind before the last whole, of the last the first files of each page; "
      f"what the task says it sent and removed is what the store has ({len(whole)} cuts, up to {worst} at once, {len(seen)} different ends) {bad[:3]}")

run, err = push(refuse="out/003.png", late=lambda _r: rnd.random() * 0.004)
check(err is not None and client.now == 0 and not any(s > 0 for s, _, _ in staged(client.made)),
      "an old picture that can't be removed: no page's new lines go")
run, err = push(refuse="trans/002.json", late=lambda _r: rnd.random() * 0.004)
check(err is not None and client.now == 0 and max(s for s, _, _ in staged(client.made)) == 3, "a page's lines that can't be stored: no page's reading, pictures or index go")

check.done()
