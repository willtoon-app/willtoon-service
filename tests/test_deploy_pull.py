# SPDX-License-Identifier: AGPL-3.0-only
"""A task's project files come from the store side by side (deploy/r2sync.py ProjectStore.pull_project, CALLS, AT_ONCE):
the store takes about half a second an answer and one page's ↶ needs the small files of every page, so one after another
a project of 60 pages took a quarter of an hour to fetch. Checked, with a folder-backed store:
- many are asked for at once, never more than CALLS, and never more than AT_ONCE bytes of them;
- the folder, the counts and the base (size, time, sha256 of each file, in the names' order) are those of the files fetched
  one by one; a stand-in is an empty file and is never asked for;
- a file that is gone, or that does not open, stops the pull with that file's own error: what was not asked for yet is not
  asked for, and nothing is written into the folder afterwards;
- a start's uploads (pull_inputs) come the same way, in the manifest's order whatever answers first; a manifest that names
  something wrong is refused before one of them is asked for.
Made-up files; no model, no GPU, no network.
Usage: <python> tests/test_deploy_pull.py"""
import hashlib
import os
import sys
import threading
import time

REPO = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
sys.path.insert(0, REPO)
from tests.fake_llm import Check, tmp_root  # noqa: E402
from deploy import crypt, r2sync  # noqa: E402

check = Check()
root = tmp_root("deploy_pull_")
B, U, J, CK = "bucket", "u-1", "20261223-120000_pull", os.urandom(32)


class Late(r2sync.FolderClient):
    """The folder store, its files' answers held back: `meet` = that many are waited for (5 s at most, once), `late` = seconds."""

    def __init__(self, path):
        super().__init__(path)
        self.lock, self.met = threading.Condition(), threading.Event()
        self.now = self.most = self.asked = self.meet = 0
        self.late = 0.0
        self.slow = {}   # the end of a key -> its own seconds

    def again(self, meet=0, late=0.0, slow=None):
        self.now = self.most = self.asked = 0
        self.meet, self.late, self.slow = meet, late, slow or {}
        self.met.clear()

    def get_object(self, Bucket, Key):
        with self.lock:
            self.asked += 1
            self.now += 1
            self.most = max(self.most, self.now)
            if self.meet and self.now >= self.meet:
                self.met.set()
        try:
            if self.meet and not self.met.wait(5):
                self.met.set()   # (they never met: the rest goes on, `most` tells)
            time.sleep(next((s for k, s in self.slow.items() if Key.endswith(k)), self.late))
            return super().get_object(Bucket, Key)
        finally:
            with self.lock:
                self.now -= 1


client = Late(os.path.join(root, "store"))
cs = r2sync.ProjectStore(client, B, U, J, CK)
DATA = {"job.json": b'{"made": "up"}'}
for i in range(1, 101):
    DATA[f"trans/{i:03d}.json"] = b"{%d}" % i
    DATA[f"hist/{i:03d}/base.text.json"] = os.urandom(i)
    DATA[f"out/{i:03d}.png"] = os.urandom(40)
for rel, data in DATA.items():
    cs.put_sealed(rel, data)
n = len(DATA)


def folder(d):
    return {rel: open(os.path.join(d, *rel.split("/")), "rb").read() for rel in r2sync.walk(d)}


# ---- side by side
objs = cs.project_objects()
one = os.path.join(root, "one")
os.makedirs(one)
client.again(meet=r2sync.CALLS)
stat, base = cs.pull_project(one)
check(client.most == r2sync.CALLS == 48, f"{n} files: {client.most} asked for at once, never more than CALLS ({r2sync.CALLS})")
check(folder(one) == DATA and stat == {"downloaded": n, "placeholders": 0, "objects": n, "bytes": sum(map(len, DATA.values()))}
      and client.asked == n, f"each file asked for once and in the folder as it was stored ({client.asked}, {stat})")
check(list(base) == sorted(DATA) and all(base[r] == (*r2sync.walk(one)[r], hashlib.sha256(d).hexdigest()) for r, d in DATA.items()),
      "the base: each file's size, time and sha256 as it lies in the folder, in the names' order")
check(all(abs(base[r][1] / 1e9 - objs[r]["LastModified"].timestamp()) < 0.001 for r in DATA), "... its time the store's")

# ---- stand-ins, times of the caller's
two = os.path.join(root, "two")
os.makedirs(two)
client.again()
stat, base = cs.pull_project(two, objs, placeholder=lambda r: r.startswith("out/") and r != "out/007.png", mtimes={"out/007.png": 1700000000.25})
have = folder(two)
check(stat["placeholders"] == 99 and stat["downloaded"] == n - 99 == client.asked and stat["objects"] == n
      and all(have[r] == (b"" if r.startswith("out/") and r != "out/007.png" else d) for r, d in DATA.items())
      and base["out/008.png"][0] == 0 and base["out/008.png"][2] == hashlib.sha256(b"").hexdigest(),
      f"a stand-in is an empty file and is never asked for ({stat})")
check(base["out/007.png"][1] == 1700000000250000000, "a time the caller gives is the file's")
stat, base = cs.pull_project(os.path.join(root, "none"), {})
check(stat["objects"] == 0 and base == {} and not os.path.exists(os.path.join(root, "none")), "no file: nothing asked for, no folder made")

# ---- large files: few at a time
three = os.path.join(root, "three")
os.makedirs(three)
big = {r: {**o, "Size": r2sync.AT_ONCE // 3 if r == "out/050.png" else o["Size"]} for r, o in objs.items()}
client.again(late=0.002)
cs.pull_project(three, big)
check(1 < client.most <= 3 and folder(three) == DATA, f"a file of a third of AT_ONCE among them: {client.most} at once, 3 at most")
client.again()
cs.pull_project(three, {r: {**o, "Size": 5 * r2sync.AT_ONCE} for r, o in objs.items() if r < "job.json"})
check(client.most == 1, f"files above AT_ONCE: one at a time ({client.most})")


# ---- a file that fails
def fails(name, kind):
    d = os.path.join(root, "fails_" + name)
    os.makedirs(d)
    # (the first files answer at once, one of the others long after the rest of its round)
    client.again(late=0.3, slow={**{f"hist/{i:03d}/base.text.json": 0.0 for i in range(1, 6)}, "hist/006/base.text.json": 0.7})
    try:
        cs.pull_project(d, objs)
        got = None
    except Exception as e:   # noqa: BLE001
        got = e
    asked, now, was = client.asked, client.now, folder(d)
    time.sleep(0.8)
    check(isinstance(got, kind), f"{name}: the pull ends with that file's own error ({got.__class__.__name__})")
    check(now == 0 and client.asked == asked < n and folder(d) == was,
          f"{name}: nothing on its way any more, {asked} of {n} files asked for, nothing written afterwards")
    return got


client.delete_object(Bucket=B, Key=r2sync.ch_key(U, J, "hist/002/base.text.json"))
client.put_object(Bucket=B, Key=r2sync.ch_key(U, J, "hist/004/base.text.json"), Body=crypt.encrypt_bytes(os.urandom(32), b"another key", J, "hist/004/base.text.json"))
fails("a file that is gone", r2sync.NoSuchKey)
cs.put_sealed("hist/002/base.text.json", b"there again")
fails("a file that does not open", crypt.CryptError)

# ---------------------------------------------------------------- a start's uploads
PAGES = [(f"f{i:03d}", f"made-up page {i}.png", os.urandom(100 + i)) for i in range(1, 101)]


def inputs(files, **odd):
    man = {"v": 1, "title": "made-up", "files": [{"obj": o, "name": name, "size": odd.get(o, len(data))} for o, name, data in files]}
    client.put_object(Bucket=B, Key=r2sync.in_key(U, J, "manifest"), Body=crypt.encrypt_json(CK, man, J, "manifest"))


def fetch(**kw):
    client.again(**kw)
    try:
        return cs.pull_inputs((".png",), (".zip",))
    except Exception as e:   # noqa: BLE001
        return e


for o, _, data in PAGES:
    client.put_object(Bucket=B, Key=r2sync.in_key(U, J, o), Body=crypt.encrypt_bytes(CK, data, J, o))
WANT = [(f"{i:04d}.png", data) for i, (_, _, data) in enumerate(PAGES, 1)]
inputs(PAGES)
# (the manifest is asked for first, by itself: no meeting before it)
got = fetch(late=0.03, slow={"/manifest": 0.0, "/f001": 0.3})
check(got == WANT and 1 < client.most <= r2sync.CALLS and client.asked == 101,
      f"100 uploads: {client.most} asked for at once, {r2sync.CALLS} at most; in the manifest's order though the first answers last")
back = PAGES[::-1]
inputs(back)
check([d for _, d in fetch()] == [d for _, _, d in back], "... the manifest's order, not the names'")
was, r2sync.AT_ONCE = r2sync.AT_ONCE, 3 * max(o["Size"] for o in client.list_objects_v2(Bucket=B, Prefix=f"in/{U}/{J}/f00", MaxKeys=9)["Contents"]) + 10
inputs(PAGES[:9])
got = fetch(late=0.02)
check(got == WANT[:9] and 1 < client.most <= 3, f"uploads of a third of AT_ONCE: {client.most} at once, 3 at most")
r2sync.AT_ONCE = was
inputs(PAGES[:3] + [("f999", "made-up page.png", b"never sent")])
got = fetch()
check(isinstance(got, ValueError) and str(got) == "bad_manifest" and client.asked == 1, f"a manifest that names an upload the store does not have: refused, none is asked for ({got})")
inputs(PAGES, f003=7)
got = fetch(late=0.05)
asked = client.asked
time.sleep(0.2)
check(isinstance(got, ValueError) and str(got) == "bad_manifest" and client.now == 0 and client.asked == asked < 101,
      f"an upload of another size than the manifest says: refused, nothing on its way any more ({got}, {asked} of 101 asked for)")

check.done()
