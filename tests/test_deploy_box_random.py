# SPDX-License-Identifier: AGPL-3.0-only
"""The box rule under random use (CONTRACT §5.2 "The box rule"; the fixed cases are tests/test_deploy_box.py): made-up
projects get random tasks as the Worker would send them - a start, plain continues, confirms with the quote of the
status and with other numbers, page actions, line edits, keep / un-keep, redo translate / read, an added box, a paid
edit (an added box or a kept line set to be lettered, with its numbers right or wrong: phase 3) - with
worker steps that fail on purpose, containers cut off at a random store write (nothing more reaches the store), a soft
cancel (every second project with the hosted settings), store errors that raise (every lettered picture, the record after its first writes, the cleared pictures, the
lines, status.json, one random write, every write after a random one: the task runs on to its end), the same task
delivered again after a cut and tasks that ended delivered a second time. After every task:
- status.json passes the closed check; its money counts (rd, ok, oka, n, a) never fall and never run ahead of the
  sealed per-page record; after a task that ended well, and after any task whose last write was status.json (a store
  error too), they and rf are the record's sums; n_done never counts a lettered picture the store does not have;
- a page is billed more only with its lettered picture in the store;
- a task that ended well with "done" left no shown page without its lettered picture;
- the record: per page n <= ok, a <= oka, a <= n, no count falls, no page leaves it;
- a task that holds credits never bills above what the Worker held for (a start: no box; a plain continue: the boxes
  confirmed; a confirm: its quote; a paid edit: its extra n), also when it is cut off or delivered again; a start with the limit (half of them:
  a clear budget, a sealed N that may differ or be missing, a rate of 100 / 50 / 37 %) bills boxes that cost at most
  the lower of the two;
- an edit, a redo, a refused task and a second delivery move no money count, and write the record only for a page's
  places `fx` / `lf` and the task's own mark in `ended` (a second delivery, of a free task too, and a refused one never);
  a page's `fx` (the added boxes that used its free places) only
  grows, holds at most BOX_FREE_ADD marks and only marks of added boxes the store showed lettered; its `lx` / `lf` (the
  boxes that used its confirmed places) only grow (a box of lf moves to lx), never hold more than ok together,
  and lx changes only in a task that holds credits;
- the store itself: a page is translated only once a confirm holds boxes for it, and never shows more lettered text
  boxes than its room (the boxes that hold a used place of lx / lf + the confirmed places not used yet + the added
  boxes that have a free place: the ones of `fx` it has + the places left,
  from the record the store has; not checked after a paid edit was cut off until a
  confirm or a continue ended well: its lettered picture may be in the store without its count, the page then waits
  for a quote; nor right after a paid edit whose lettered picture's put failed in the store (code store): its lines
  are in the store beside the old picture until the next task that runs takes that picture away - deploy/pipeline.py
  _Bill.drop_over - so from the next task that ends well the page shows no picture beyond its room; the
  finish then starts with a Continue). A page whose layout is gone from the store (a redo read whose deletes stopped at
  a store error) keeps the free part of the layout last seen: its old lines and picture were lettered with it.
At the end every project is finished the way a person would (confirm the quote shown, else Continue): it must end
done with every page lettered (no state a person cannot leave).
The Worker sends one start per project: after it, a Continue (a start cut off before all of its pages were stored is
done again by that Continue: deploy/pipeline.py _start_unfinished). Only a start cut off before it stored the
project's job.json is sent again as the same start (the queue's own second try): a Continue has nothing to go by then.
Made-up pages; no model, no GPU, no network. A failing step prints its seed.
Usage: <python> tests/test_deploy_box_random.py [seeds=5] [steps=20] [first seed=1]"""
import hashlib
import json
import os
import random
import sys
import threading
import time

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..")))
from tests.fake_llm import Check, FakeLLM, make_cfg, page_png, tmp_root  # noqa: E402
from transapp import headless, translate  # noqa: E402
from deploy import crypt, pipeline, r2sync  # noqa: E402
from tests import status_seen  # noqa: E402

status_seen.install()   # (every status.json written is checked by verify_stored at the end)

SEEDS = int(sys.argv[1]) if len(sys.argv) > 1 else 5
STEPS = int(sys.argv[2]) if len(sys.argv) > 2 else 20
FIRST = int(sys.argv[3]) if len(sys.argv) > 3 else 1

check = Check()
root = tmp_root("deploy_boxr_")
fake = FakeLLM().start()
for name in ("FAKE_WORKER_DELAY", "FAKE_WORKER_FAIL"):
    os.environ.pop(name, None)
B = "bucket"
quiet = lambda *a: None   # noqa: E731
PEM, PUB = crypt.make_pipeline_keys()
CKS = {}
MEM = os.path.join(root, "mem")
MONEY = ("rd", "ok", "oka", "n", "a")
REC_UP = ("rd", "h", "ok", "oka", "n", "a", "ds", "hn", "ha")   # a page's counts that never fall
WORK = ("/layout/", "/clean/", "/trans/", "/out/", "/src/")
PAID = {"sent": 0, "taken": 0, "refused": 0, "codes": {}, "odd": []}   # the paid edits of the run (printed at the end)


class Killed(BaseException):
    """The container was cut off: nothing more reaches the store."""


class Store(r2sync.FolderClient):
    """The folder store, noting every write; `left` = writes until the cut (None: none), `stay`: nothing is written
    after it either (a container that is gone; False = one write fails, as a cancel). `err` = [part of the key, times
    (None: every one), writes let through first]: such a write raises a store error (the task goes on to its end)."""

    def __init__(self, path):
        super().__init__(path)
        self.log, self.lock = [], threading.Lock()
        self.left, self.stay, self.dead = None, True, False
        self.err = None

    def _write(self, key):
        with self.lock:
            if self.dead:
                raise Killed()
            if self.left is not None:
                if self.left <= 0:
                    self.left, self.dead = None, self.stay
                    raise Killed()
                self.left -= 1
            e = self.err
            if e is not None and e[0] in key and (e[1] is None or e[1] > 0):
                if e[2] > 0:
                    e[2] -= 1
                else:
                    if e[1] is not None:
                        e[1] -= 1
                    raise OSError("made-up store failure")

    def put_object(self, Bucket, Key, Body, ContentType=None, **kw):
        self._write(Key)
        r = super().put_object(Bucket, Key, Body, ContentType, **kw)
        with self.lock:
            self.log.append(Key)
        return r

    def delete_object(self, Bucket, Key):
        self._write(Key)
        return super().delete_object(Bucket, Key)

    def keys(self, prefix=""):
        return {o["Key"] for o in self.list_objects_v2(Bucket=B, Prefix=prefix, MaxKeys=100000)["Contents"]}

    def raw(self, key):
        return self.get_object(Bucket=B, Key=key)["Body"].read()


_hook = threading.excepthook


def _quiet_hook(args):   # the progress writer's thread dies with the container: no traceback for it
    if args.exc_type is not Killed:
        _hook(args)


threading.excepthook = _quiet_hook
client = Store(os.path.join(root, "store"))
store = (client, B)
cfg = make_cfg(os.path.join(root, "container"), fake.url)


def factory(cfg_t, user, on_event, log):
    return headless.Session(cfg_t, user=user, on_event=on_event, log=quiet)


def run(tk, cut=None, soft=False, fail="", slow=False, err=None):
    """One delivery -> (work()'s answer or None when it was cut off, the keys written)."""
    n0 = len(client.log)
    client.left, client.stay, client.dead, client.err = cut, not soft, False, list(err) if err else None
    if fail:
        os.environ["FAKE_WORKER_FAIL"] = fail
    if slow:
        os.environ["FAKE_WORKER_DELAY"] = "0.1"
    res = None
    try:
        res = pipeline.work(tk, store, cfg, [PEM], session_factory=factory, throttle=0.05, log=quiet, mem_dir=MEM,
                            require_memory=False, build="abc123")
    except Killed:
        pass
    finally:
        client.left, client.dead, client.err = None, False, None
        os.environ.pop("FAKE_WORKER_FAIL", None)
        os.environ.pop("FAKE_WORKER_DELAY", None)
    return res, client.log[n0:]


class Proj:
    def __init__(self, seed, rng):
        self.user, self.job = "u-1", f"20261210-12{seed % 10000:04d}_abcdef"
        self.ch = f"ch/{self.user}/{self.job}/"
        self.n = rng.randint(1, 4)
        self.opts = {"src": "ja", "dst": "en", **({"sfx": True} if rng.random() < 0.4 else {})}
        self.pages = [f"{i:03d}" for i in range(1, self.n + 1)]
        self.sent = []       # the tasks that hold credits and ended, newest last (for a second delivery)
        self.start = None    # the start task (the Worker sends one start per project: 409 started_already after it)
        self.lim = None      # the start's limit, when it has one: the price list, the budget, the counts before it
        self.stale = False   # a task was cut off: status.json may be behind the record until a task tells it anew
        self.t_cut = self.ta_cut = 0   # what the Worker held for the tasks that were cut off since
        self.paid_cut = False   # a paid edit was cut off: its lettered picture may be in the store without its count
        self.ahead = False      # a paid edit ended with code store: its lines may be beside the old picture (one task)
        self.paid_try = False   # this step's task is a paid edit
        self.hand_seen = {}     # page -> the marks of its added boxes in the layout last seen in the store
        self.seen_hl = {}       # page -> the marks of every added box the store ever showed lettered on it
        ck = CKS.setdefault(self.job, os.urandom(32))
        man = {"v": 1, "title": "made-up project", "files": []}
        for i in range(1, self.n + 1):
            obj, data = f"f{i:03d}", page_png(label=str(i))
            client.put_object(Bucket=B, Key=f"in/{self.user}/{self.job}/{obj}", Body=crypt.encrypt_bytes(ck, data, self.job, obj))
            man["files"].append({"obj": obj, "name": f"made-up page {i}.png", "size": len(data)})
        client.put_object(Bucket=B, Key=f"in/{self.user}/{self.job}/manifest", Body=crypt.encrypt_json(ck, man, self.job, "manifest"))

    def task(self, action, fields=None, **extra):
        env = crypt.seal_task(PUB, CKS[self.job], self.user, self.job, action, fields or {}, None)
        return {"user": self.user, "job": self.job, "action": action, "envelope": env, "arrived": int(time.time()),
                "bx": 1, **extra}

    def sealed(self, rel, keys):
        if self.ch + rel not in keys:
            return None
        return json.loads(crypt.decrypt_bytes(CKS[self.job], client.raw(self.ch + rel), self.job, rel))

    def status(self, keys=None):
        keys = client.keys(self.ch) if keys is None else keys
        return json.loads(client.raw(self.ch + "status.json")) if self.ch + "status.json" in keys else None


def no_job(p, keys):
    """The start was cut off before it stored the project's job.json: only Modal's own second try of that same start
    gets it going (the Worker sends no second start, and a continue has nothing to go by: no_project)."""
    return p.ch + "job.json" not in keys


def bx(st, k):
    v = ((st or {}).get("bx") or {}).get(k)
    return v.get("app", 0) if isinstance(v, dict) else 0


def waits(st):
    return bool(st) and st.get("state") == "awaiting" and st.get("note_code") == "quote"


def hkey(u):
    """An added box's mark (CONTRACT bill.json `fx`): a digest of its unit id and the frame it was added with."""
    return hashlib.sha256(json.dumps([u.get("id"), u.get("bbox")], separators=(",", ":"), default=str)
                          .encode("utf-8")).hexdigest()[:12]


def free_part(marks, fx):
    """The free part of a page's room: its added text boxes (their marks) that hold a place of `fx`, + as many more as
    the page has places left (BOX_FREE_ADD for the project's life)."""
    held = sum(1 for k in marks if k in fx)
    return held + min(len(marks) - held, max(0, pipeline.BOX_FREE_ADD - len(fx)))


def fx_of(b, pg):
    return list(((b or {}).get("pages", {}).get(pg) or {}).get("fx") or [])


def placed_of(b, pg):
    """The text boxes that used page pg's confirmed places (CONTRACT bill.json lx + lf)."""
    r = (b or {}).get("pages", {}).get(pg) or {}
    return set(r.get("lx") or []) | set(r.get("lf") or [])


def lkey(u):
    """A line's key in the record's lx / lf: an added box's mark, a line the reader found by its unit id."""
    return hkey(u) if u.get("hand") else u.get("id")


def has_text(e, u):
    """A line the letterer letters if it is not kept: a source text or a translation."""
    return bool(e.get("src") or u.get("src") or translate.strip_tag(translate.tr_of(e)).strip())


def lettered(p, pg, keys, free=False, fx=(), placed=()):
    """The text boxes page pg shows lettered in the store (None: not translated), counted from the sealed files.
    free: -> (that, the free part of its room: free_part with the record's `fx`, the boxes that hold a place of the
    record's lx / lf `placed`)."""
    tr = p.sealed(f"trans/{pg}.json", keys)
    if tr is None:
        return (None, 0, 0) if free else None
    if p.ch + f"out/{pg}.png" not in keys and not free:
        return 0
    lay = p.sealed(f"layout/{pg}.json", keys)
    units = {str(u.get("id")): u for u in (lay or {}).get("units") or []}
    n = inl = 0
    marks = []
    drawn = p.ch + f"out/{pg}.png" in keys
    for uid, e in (tr.get("units") or {}).items():
        if lay is not None and uid not in units:
            continue   # a line with no layout unit (a ➕ cut before its layout's put): the letterer never draws it
        u = units.get(uid) or {}
        if not has_text(e, u):
            continue
        keep = e["keep"] if isinstance(e.get("keep"), bool) else translate.keep_default(u, p.opts)
        if not keep and u.get("hand"):
            marks.append(hkey(u))
        if not keep and lay is not None and lkey(u) in placed:
            inl += 1
        if drawn and not keep and str(e.get("tr") or "").strip():
            n += 1
        if drawn and u.get("hand") and lay is not None and translate.strip_tag(translate.tr_of(e)).strip():
            p.seen_hl.setdefault(pg, set()).add(hkey(u))   # (keep or not: a superset of what may take a place)
    if lay is None:   # a redo read whose deletes stopped at a store error: its old lines and picture, no layout
        marks = p.hand_seen.get(pg, [])   # (the pipeline counts it unread: never billed nor lettered from it)
    else:
        p.hand_seen[pg] = marks
    # (inl None: the page's layout is gone - a delete cut off after its first writes - so which lines hold a place is
    # not known; the GPU job counts no box of it)
    return (n, free_part(marks, fx), None if lay is None else inl) if free else n


def page_now(p, pg, keys, fx=(), placed=()):
    """Page pg's text boxes in the store: (of, added ones, the kept lines with a text, the added ones that hold a place
    of the record's `fx`, the boxes that hold a place of its lx / lf `placed`, the kept lines that hold one) - what a
    paid edit prices (the browser has the same numbers from detail.enc)."""
    tr = p.sealed(f"trans/{pg}.json", keys) or {}
    lay = p.sealed(f"layout/{pg}.json", keys) or {}
    units = {str(u.get("id")): u for u in lay.get("units") or []}
    of = hand = held = inl = 0
    kept, kept_in = set(), set()
    for uid, e in (tr.get("units") or {}).items():
        if lay and uid not in units:
            continue   # (as lettered(): a line with no layout unit is no text box)
        u = units.get(uid) or {}
        if not has_text(e, u):
            continue
        if e["keep"] if isinstance(e.get("keep"), bool) else translate.keep_default(u, p.opts):
            kept.add(int(uid))
            if lkey(u) in placed:
                kept_in.add(int(uid))
            continue
        of += 1
        hand += bool(u.get("hand"))
        held += bool(u.get("hand") and hkey(u) in fx)
        inl += bool(lkey(u) in placed)
    return of, hand, kept, held, inl, kept_in


def boxes_now(p, pg, keys, fx=(), placed=()):
    """Page pg's (text boxes, added ones, the unit ids of the added ones that hold a place of `fx`, the unit ids of its
    lines that hold a place of lx / lf `placed`) as the store has it, before its translation too: every layout unit
    with a source text or a translation that is a text box (CONTRACT "The box rule": its stored keep choice, else its
    default; with no line for it yet, an unsure sound effect counts while sound effects are on). The sealed detail's
    `bx` carries them."""
    lay = p.sealed(f"layout/{pg}.json", keys)
    if not isinstance(lay, dict):
        return 0, 0, [], []
    tr = (p.sealed(f"trans/{pg}.json", keys) or {}).get("units") or {}
    of = hand = 0
    fh, lh = [], []
    for u in lay.get("units") or []:
        e = tr.get(str(u.get("id"))) or {}
        if lkey(u) in placed:
            lh.append(u.get("id"))
        if not (u.get("src") or translate.strip_tag(translate.tr_of(e)).strip()):
            continue
        if "keep" in e:
            box = not e["keep"]
        elif not translate.keep_default(u, p.opts):
            box = True
        else:
            box = bool(not e and u.get("kind") == "sfx" and p.opts.get("sfx") and u.get("low")
                       and not translate.art_text.left(u, p.opts))
        of += box
        hand += bool(box and u.get("hand"))
        if box and u.get("hand") and hkey(u) in fx:
            fh.append(u.get("id"))
    return of, hand, sorted(fh), lh


def after(p, tag, credit, hold, st0, b0, res, puts, twice=False):
    """Every invariant after one delivery -> (the problems found, the status, the record)."""
    bad = []
    keys = client.keys(p.ch)
    st1, b1 = p.status(keys), p.sealed("bill.json", keys)
    t, ta = hold[0], hold[1]
    lim = hold[2] if len(hold) > 2 else None   # a start with the limit: {read, box, art, pct, budget}
    cut = res is None
    refused = not cut and not res["ok"] and res["error_code"] in ("quote_changed", "quote_needed", "bad_task")
    if st1 is not None:
        try:
            r2sync.check_status(st1)
        except ValueError as e:
            bad.append(f"status.json refused by its own check ({e})")
    pages1 = (b1 or {}).get("pages") or {}
    for pg, r in pages1.items():
        if not all(isinstance(r.get(k), int) and r[k] >= 0 for k in pipeline.BX_PAGE):
            bad.append(f"record {pg}: not whole numbers ({r})")
        elif r["n"] > r["ok"] or r["a"] > r["oka"] or r["a"] > r["n"] or r["rd"] > 1:
            bad.append(f"record {pg}: n <= ok, a <= oka, a <= n ({r})")
    for pg, r0 in ((b0 or {}).get("pages") or {}).items():
        r1 = pages1.get(pg)
        if r1 is None or any(r1[k] < r0[k] for k in REC_UP):
            bad.append(f"record {pg}: a count fell or the page left ({r0} -> {r1})")
    e0, e1 = [(b or {}).get("ended") or [] for b in (b0, b1)]
    if len(e1) > pipeline.BX_ENDED or e1[:len(e0)] != e0 or len(e1) > len(e0) + (not twice and not refused):
        bad.append(f"record: not the ended tasks it had and this one ({len(e0)} -> {len(e1)})")
    sums = {k: sum(r[k] for r in pages1.values()) for k in MONEY}
    for k in MONEY:
        if bx(st1, k) > sums[k]:
            bad.append(f"status {k} {bx(st1, k)} runs ahead of the record {sums[k]}")
        if bx(st1, k) < bx(st0, k):
            bad.append(f"status {k} fell {bx(st0, k)} -> {bx(st1, k)}")
    if bx(st1, "rd") > p.n:
        bad.append("more pages read than the project has")
    rf1 = sum(1 for r in pages1.values() if r["f"] and r["rd"])
    if not cut and res["ok"] and "bx" in (st1 or {}):
        if any(bx(st1, k) != sums[k] for k in MONEY) or st1["bx"]["rf"] != rf1:
            bad.append(f"a task that ended well: status {st1['bx']} is not the record's sums {sums}")
    if not cut and res["ok"] and not twice and (st1 or {}).get("state") == "done" and st1["n_done"] < st1["n_pages"]:
        bad.append(f"\"done\" with {st1['n_done']} of {st1['n_pages']} pages")
    told_last = not cut and puts and puts[-1] == p.ch + "status.json"
    if told_last and "bx" in (st1 or {}) and b1 is not None:   # (whatever the end, store errors too: F1)
        if any(bx(st1, k) != sums[k] for k in MONEY) or st1["bx"]["rf"] != rf1:
            bad.append(f"the status written last {st1['bx']} is not the sums of the record the store has {sums} rf {rf1}")
    if told_last and st1 is not None:   # n_done: only the lettered pictures the store has (and the hidden pages)
        job1 = p.sealed("job.json", keys) or {}
        srcs = {pg for pg in p.pages if p.ch + f"src/{pg}.png" in keys}
        shown_done = {pg for pg in srcs if p.ch + f"out/{pg}.png" in keys} | (pipeline._hidden_in(job1) & srcs)
        if st1["n_done"] > len(shown_done):
            bad.append(f"status n_done {st1['n_done']} > the lettered pictures in the store ({sorted(shown_done)})")
    if not cut and res["ok"] and p.ch + "detail.enc" in puts:   # each page's bx: what the page prices a paid edit from
        d1 = p.sealed("detail.enc", keys) or {}
        for e in d1.get("pages") or []:
            pg = e.get("name") if isinstance(e, dict) else None
            if pg not in p.pages or p.ch + f"src/{pg}.png" not in keys:
                continue
            fx1, pl1 = fx_of(b1, pg), placed_of(b1, pg)
            of, hand, fh, lh = boxes_now(p, pg, keys, fx1, pl1)
            want = {"ok": (pages1.get(pg) or {}).get("ok", 0), "hand": hand, "of": of, "fu": len(fx1), "fh": fh,
                    "lu": len(pl1), "lh": lh}
            if e.get("bx") != want:
                bad.append(f"detail page {pg}: bx {e.get('bx')}, the store has {want}")
    dets = [i for i, k in enumerate(puts or []) if k == p.ch + "detail.enc"]
    if dets and p.ch + "bill.json" not in puts[dets[-1] + 1:]:   # whatever the end (a cut, store errors): a detail sent
        for e in (p.sealed("detail.enc", keys) or {}).get("pages") or []:   # after the record shows the record's ok
            bxe = e.get("bx") if isinstance(e, dict) else None
            if isinstance(bxe, dict) and bxe.get("ok") != (pages1.get(e.get("name")) or {}).get("ok", 0):
                bad.append(f"detail page {e.get('name')}: bx ok {bxe.get('ok')}, the store's record has {(pages1.get(e.get('name')) or {}).get('ok', 0)}")
            if isinstance(bxe, dict) and bxe.get("fu") != len(fx_of(b1, e.get("name"))):
                bad.append(f"detail page {e.get('name')}: bx fu {bxe.get('fu')}, the store's record has fx {fx_of(b1, e.get('name'))}")
    for pg, r1 in pages1.items():   # a page is billed more only with its lettered picture in the store
        r0 = ((b0 or {}).get("pages") or {}).get(pg) or {}
        if r1["n"] > r0.get("n", 0) and p.ch + f"out/{pg}.png" not in keys:
            bad.append(f"page {pg} billed {r0.get('n', 0)} -> {r1['n']} with no lettered picture in the store")
    if credit and not refused and not twice and lim:   # the limit: the boxes it bills cost at most the budget
        # (from the counts before the start's first delivery: every delivery of that one start shares the budget)
        rd1 = bx(st1, "rd")
        spent = pipeline._auto_price(lim, rd1, bx(st1, "n"), bx(st1, "a")) - pipeline._auto_price(lim, rd1, lim["n0"], lim["a0"])
        if spent > lim["budget"]:
            bad.append(f"the limit: boxes for {spent} credits billed, the budget was {lim['budget']} ({st1.get('bx')})")
    elif credit and not refused and not twice:   # the money: never above what the Worker held for
        if bx(st1, "n") > max(bx(st0, "n"), t, p.t_cut) or bx(st1, "a") > max(bx(st0, "a"), ta, p.ta_cut):
            bad.append(f"billed above the hold: n {bx(st1, 'n')} a {bx(st1, 'a')}, held for {t} / {ta} (cut before: {p.t_cut} / {p.ta_cut})")
    else:   # (only the free places its added boxes took - a page's fx - and its mark, never in a second delivery)
        fx_only = not twice and b0 is not None and b1 is not None and b1 != b0 and no_fx(b1) == no_fx(b0)
        if b1 != b0 and not fx_only:
            bad.append(f"the record changed (beyond fx) in a task that holds no credits / was refused / came twice ({b0} -> {b1})")
        if p.ch + "bill.json" in puts and not fx_only:
            bad.append("the record was written (not for fx) by a task that holds no credits / was refused / came twice")
        if p.stale:
            if bx(st1, "n") > max(bx(st0, "n"), p.t_cut) or bx(st1, "a") > max(bx(st0, "a"), p.ta_cut):
                bad.append(f"counts above the hold of the task that was cut off ({st1.get('bx')})")
        elif any(bx(st1, k) != bx(st0, k) for k in MONEY) or ((st1 or {}).get("bx") or {}).get("hy4") != ((st0 or {}).get("bx") or {}).get("hy4"):
            bad.append(f"a money count moved without a hold ({(st0 or {}).get('bx')} -> {(st1 or {}).get('bx')})")
        if refused and not p.stale and (st1 or {}).get("bx") != (st0 or {}).get("bx"):
            bad.append("a refused task changed the counts")
    if twice and any(w in k for k in puts for w in WORK):
        bad.append(f"a second delivery of a task that ended ran something ({[k for k in puts if any(w in k for w in WORK)][:4]})")
    for pg in p.pages:   # the store itself
        pl1 = placed_of(b1, pg)
        n, fr, inl = lettered(p, pg, keys, free=True, fx=fx_of(b1, pg), placed=pl1)
        ok = (pages1.get(pg) or {}).get("ok", 0)
        if n is not None and ok < 1:
            bad.append(f"page {pg} is translated, no confirm holds a box of it")
        ahead = p.ahead or (p.paid_try and res is not None and res.get("error_code") == "store")
        # (a place used by a box that went stays used; a page whose layout is gone: what was confirmed)
        room = (ok if inl is None else inl + max(0, ok - len(pl1))) + fr
        if n is not None and n > room and not p.paid_cut and not ahead:
            bad.append(f"page {pg} shows {n} lettered text boxes, its room {room}: {inl} holding a used place + "
                       f"{max(0, ok - len(pl1))} confirmed not used + {fr} added (free)")
    for pg in set(pages1) | set(((b0 or {}).get("pages") or {})):   # the confirmed places used
        r0, r1 = ((b0 or {}).get("pages") or {}).get(pg) or {}, pages1.get(pg) or {}
        x0, x1, l0, l1 = set(r0.get("lx") or []), set(r1.get("lx") or []), set(r0.get("lf") or []), set(r1.get("lf") or [])
        if not x0 <= x1 or not l0 <= l1 | x1 or x1 & l1:
            bad.append(f"record {pg}: lx lost a box, or lf one not billed since, or a box in both ({r0} -> {r1})")
        if len(x1) + len(l1) > r1.get("ok", 0):
            bad.append(f"record {pg}: lx + lf hold more boxes than ok ({r1})")
        if x1 != x0 and (not credit or refused or twice):
            bad.append(f"record {pg}: lx changed in a task that holds no credits / was refused / came twice ({r0} -> {r1})")
    for pg in set(pages1) | set(((b0 or {}).get("pages") or {})):   # the free places used
        f0, f1 = fx_of(b0, pg), fx_of(b1, pg)
        if not set(f0) <= set(f1):
            bad.append(f"record {pg}: fx lost a mark ({f0} -> {f1})")
        if len(f1) > pipeline.BOX_FREE_ADD or len(set(f1)) != len(f1):
            bad.append(f"record {pg}: fx holds more than BOX_FREE_ADD marks or one twice ({f1})")
        if not set(f1) <= p.seen_hl.get(pg, set()):
            bad.append(f"record {pg}: fx {f1} names a box the store never showed lettered ({sorted(p.seen_hl.get(pg, ()))})")
    return bad, st1, b1


def no_fx(b):
    """The record without the pages' places (fx, lf: any task lets the boxes it lettered take them) and the ended tasks."""
    return {**{k: v for k, v in b.items() if k != "ended"}, "pages": {pg: {k: v for k, v in r.items() if k not in ("fx", "lf")} for pg, r in (b.get("pages") or {}).items()}}


def one_project(seed):
    rng = random.Random(seed)
    p = Proj(seed, rng)
    hosted = seed % 2 == 0   # (deploy/modal_app.engine_env: the first erase beside the translation, the artwork planner on)
    cfg["gpu"]["exclusive"], cfg["llm"]["parallel"], cfg["features"]["art_plan"] = not hosted, 4 if hosted else 1, hosted
    must_take = False   # the last confirm was refused for a status left behind: the next one must be taken
    for i in range(STEPS):
        keys = client.keys(p.ch)
        st0, b0 = p.status(keys), p.sealed("bill.json", keys)
        state = (st0 or {}).get("state")
        rest = state in ("done", "awaiting", "failed", "stopped")
        opts = []
        if p.start is None:
            opts = [("start", 1)]
        elif no_job(p, keys):
            opts = [("start_again", 1)]
        elif must_take and waits(st0):
            opts = [("confirm", 1)]
        else:
            opts = [("confirm", 7), ("bad_confirm", 2)] if waits(st0) else [("continue", 4), ("bad_confirm", 1)]
            if rest and (state == "awaiting" or st0["n_done"] >= st0["n_pages"]):   # the Worker's door for edits
                opts += [("hide", 2), ("show", 2), ("delete", 1), ("edit_tr", 2), ("keep", 2), ("unkeep", 2),
                         ("redo_tr", 1), ("redo_read", 1), ("addbox", 3), ("paid_add", 3), ("paid_keep", 2)]
            marks = set((b0 or {}).get("ended") or [])
            if [t for t in p.sent if pipeline._task_mark(t["envelope"]) in marks]:
                opts.append(("dup", 2))
        kind = rng.choices([k for k, w in opts], [w for k, w in opts])[0]
        pg, uid = rng.choice(p.pages), rng.randint(1, 3)
        fx0 = fx_of(b0, pg)
        if kind == "paid_add" and rng.random() < 0.8:
            _, hand0, _, held0, _, _ = page_now(p, pg, keys, fx0)
            cap0 = max(0, pipeline.BOX_FREE_ADD - len(fx0)) + held0
            if min(hand0 + 1, cap0) > min(hand0, cap0):
                kind = "addbox"   # (the free ones first: a paid added box needs the page's free places used)
        credit, twice, hold, wrong = False, False, (0, 0), False
        q, qa = bx(st0, "q"), bx(st0, "qa")
        if kind == "start":
            fields, extra, p.lim = {"title": ""}, {}, None
            if rng.random() < 0.5:   # the limit: a budget in the clear task, a sealed N beside it (or none)
                auto = {"credits": rng.randint(0, 25), "read": 3, "box": 1, "art": 2, "pct": rng.choice((100, 100, 50, 37))}
                sealed = rng.choice((auto["credits"], auto["credits"], rng.randint(0, 25), None))
                extra["auto"] = auto
                if sealed is not None:
                    fields["quote_auto"] = sealed
                budget = min(sealed or 0, auto["credits"])
                if budget:
                    p.lim = {**{k: auto[k] for k in ("read", "box", "art", "pct")}, "budget": budget,
                             "n0": bx(st0, "n"), "a0": bx(st0, "a")}
            tk = p.task("start", fields, options=p.opts, **extra)
            p.start = tk
        if kind in ("start", "start_again"):   # (start_again: Modal's own second try of the start, the same task)
            tk, credit, hold = p.start, True, (bx(st0, "n"), bx(st0, "a"))
            if p.lim:   # what such a start may bill in boxes, at most (for a cut: the counts may run ahead up to it)
                most = p.lim["budget"] * 100 // max(1, p.lim["pct"]) + 1
                hold = (bx(st0, "n") + most, bx(st0, "a") + most, p.lim)
        elif kind == "continue":
            tk, credit, hold = p.task("continue", {}), True, (bx(st0, "ok"), bx(st0, "oka"))
        elif kind == "confirm":
            tk = p.task("continue", {"quote_ok": {"n": q, "a": qa}}, quote={"n": q, "a": qa, "credits": q + qa})
            credit, hold = True, (q, qa)
        elif kind == "bad_confirm":
            how = rng.choice(("more", "less", "split", "same") if not waits(st0) else ("more", "less", "split"))
            n2 = q + 1 if how in ("more", "split") else q if how == "same" else q - 1 if q else q + 2
            tk = p.task("continue", {"quote_ok": {"n": n2, "a": qa}},
                        quote={"n": q if how == "split" else n2, "a": qa, "credits": n2 + qa})
            credit, hold, wrong = True, (n2, qa), True
        elif kind == "dup":
            marks = set(b0["ended"])
            tk = rng.choice([t for t in p.sent if pipeline._task_mark(t["envelope"]) in marks])
            twice = True
        elif kind in ("hide", "show"):
            tk = p.task("edit", {"page": pg, "page_action": kind})
        elif kind == "delete":
            tk = p.task("edit", {"page": pg, "page_action": "delete", "confirm": True})
        elif kind == "edit_tr":
            tk = p.task("edit", {"page": pg, "units": [{"id": uid, "tr": f"a line by hand {i}"}]})
        elif kind in ("keep", "unkeep"):
            tk = p.task("edit", {"page": pg, "units": [{"id": uid, "keep": kind == "keep"}]})
        elif kind in ("redo_tr", "redo_read"):
            tk = p.task("redo", {"page": pg, "what": "translate" if kind == "redo_tr" else "read"})
        elif kind == "addbox":
            tk = p.task("edit", {"page": pg, "addbox": {"box": [10, 10, 80, 80], "tr": "added"}})
        else:   # a paid edit: its numbers (most often right: 1 box), sealed and clear, now and then not the same
            pl0 = placed_of(b0, pg)
            of, hand, kept, held, inl, kept_in = page_now(p, pg, keys, fx0, pl0)
            ok = ((b0 or {}).get("pages", {}).get(pg) or {}).get("ok", 0)
            cap = max(0, pipeline.BOX_FREE_ADD - len(fx0)) + held   # (the browser's free' = min(hand' + more, cap))
            spare = max(0, ok - len(pl0))   # (the confirmed places not used yet)
            if kind == "paid_add":
                n = of + 1 - (inl + spare + min(hand + 1, cap))
            else:
                uid = min(kept) if kept and rng.random() < 0.8 else uid
                n = of + (uid in kept) - (inl + (uid in kept_in) + spare + min(hand, cap))
            n = n if n >= 1 and rng.random() < 0.9 else rng.choice((1, 2))
            f = {"page": pg, "addbox": {"box": [12, 12, 80, 80], "tr": "added and paid"}} if kind == "paid_add" \
                else {"page": pg, "units": [{"id": uid, "keep": False, "tr": f"lettered and paid {i}"}]}
            n2 = n if rng.random() < 0.85 else n + 1
            tk = p.task("edit", {**f, "extra_ok": {"n": n2}}, extra={"n": n, "credits": n})
            credit, hold = True, (bx(st0, "n") + n, bx(st0, "a"))
        cut = soft = err = None
        fail = ""
        if not twice and rng.random() < (0.3 if credit else 0.1):
            cut, soft = rng.randint(0, 25), credit and rng.random() < 0.3
        elif credit and not wrong and rng.random() < 0.2:
            fail = rng.choice(("detect", "inpaint", "typeset"))
        elif not twice and rng.random() < (0.5 if kind == "confirm" else 0.3 if credit else 0.08):   # a store error
            # (the task runs to its end; a confirm most often: the run that letters and bills)
            errs = (("/out/", None, 0), ("bill.json", None, rng.randint(0, 2)), ("/out/", 1, 0), ("/clean/", None, 0),
                    ("/trans/", None, 0), ("status.json", 1, rng.randint(0, 3)), ("", 1, rng.randint(0, 25)),
                    ("", None, rng.randint(3, 25)))
            err = rng.choices(errs, (4, 4, 1, 1, 1, 1, 1, 1))[0]
        tag = f"seed {seed} step {i} {kind} p{pg} u{uid} cut {cut}{' soft' if soft else ''} fail {fail or '-'} err {err} ({p.n} pages, {p.opts}; was {state}/{(st0 or {}).get('note_code')})"
        p.paid_try = kind in ("paid_add", "paid_keep")
        res, puts = run(tk, cut, bool(soft), fail, slow=credit and rng.random() < 0.5, err=err)
        bad, st1, b1 = after(p, tag, credit, hold, st0, b0, res, puts, twice)
        code = (res or {}).get("error_code")
        if kind in ("paid_add", "paid_keep"):
            PAID["sent"] += 1
            PAID["taken"] += bool(res and res["ok"])
            PAID["refused"] += bool(res and code in ("quote_changed", "quote_needed"))
            PAID["codes"][code if res else "cut"] = PAID["codes"].get(code if res else "cut", 0) + 1
            if res and not res["ok"]:
                PAID["odd"].append(f"{code}: {tag} | sent n {tk.get('extra')}, store {page_now(p, pg, keys, fx0, placed_of(b0, pg))}, "
                                   f"ok {((b0 or {}).get('pages', {}).get(pg) or {}).get('ok')}")
        if res is None:
            p.stale, p.t_cut, p.ta_cut = True, max(p.t_cut, hold[0]), max(p.ta_cut, hold[1])
            p.paid_cut = p.paid_cut or kind in ("paid_add", "paid_keep")
            if credit and rng.random() < 0.6:   # the same task again, at once (the Worker holds nothing new for it)
                st0, b0 = st1, b1
                res, puts = run(tk)
                bad2, st1, b1 = after(p, tag, True, hold, st0, b0, res, puts)
                bad += [f"delivered again: {x}" for x in bad2]
                code = (res or {}).get("error_code")
        if res is not None:
            was_stale = p.stale
            told = twice or res["ok"] or (credit and code not in ("quote_needed", "bad_task") and not (code == "quote_changed" and kind == "bad_confirm" and st1 == st0))
            if kind == "confirm" and code == "quote_changed":
                if not was_stale:
                    bad.append("a confirm with the status's own quote was refused")
                must_take = True
            elif kind == "confirm":
                must_take = False
                if res["ok"] and res["state"] == "done" and not was_stale and bx(st1, "n") != hold[0]:
                    bad.append(f"a confirmed run ended done with {bx(st1, 'n')} boxes billed, the quote was {hold[0]}")
            if wrong and not was_stale and code not in ("quote_changed", "bad_task") \
                    and not (err and code == "store" and b1 == b0):   # (a store error before it was looked at)
                bad.append(f"a confirm with other numbers was taken ({res})")
            if err and not (puts and puts[-1] == p.ch + "status.json"):   # its last status write failed: behind
                p.stale, p.t_cut, p.ta_cut = True, max(p.t_cut, hold[0]), max(p.ta_cut, hold[1])
            elif told and code not in ("quote_needed", "bad_task"):
                p.stale, p.t_cut, p.ta_cut = False, 0, 0
            if res["ok"] and kind in ("confirm", "continue") and not waits(st1):
                p.paid_cut = False
            if p.paid_try and code == "store":
                p.ahead = True
            elif res["ok"] and not twice:
                p.ahead = False
            if credit and not twice and code not in ("quote_changed", "quote_needed", "bad_task"):
                p.sent.append(tk)
        check(not bad, f"{tag}: {bad if bad else 'every invariant holds'}")
    p.paid_try = False
    # ---- the end: a person finishes the project (confirm the quote shown, else Continue)
    done = False
    trail = []
    if p.ahead and p.start is not None and not no_job(p, client.keys(p.ch)):   # the person's next press after the
        run(p.task("continue", {}))   # paid edit's store error: it takes the old picture away (the quote holds it)
    for _ in range(7):
        st = p.status()
        trail.append((st or {}).get("state", "-") + "/" + str((st or {}).get("note_code", "")) + f" {(st or {}).get('n_done')}/{(st or {}).get('n_pages')}")
        if st is not None and st["state"] == "done" and st["n_done"] >= st["n_pages"]:
            done = True
            break
        if p.start is None:
            p.start = p.task("start", {"title": ""}, options=p.opts)
            run(p.start)
        elif no_job(p, client.keys(p.ch)):
            run(p.start)
        elif waits(st):
            q, qa = bx(st, "q"), bx(st, "qa")
            run(p.task("continue", {"quote_ok": {"n": q, "a": qa}}, quote={"n": q, "a": qa, "credits": q + qa}))
        else:
            run(p.task("continue", {}))
    keys = client.keys(p.ch)
    st, b = p.status(keys), p.sealed("bill.json", keys) or {"pages": {}}
    check(done, f"seed {seed}: the project can be finished by confirming and continuing ({trail})")
    check(not done or (bx(st, "n") <= bx(st, "ok") and all((lettered(p, pg, keys, True)[0] or 0) <= (b["pages"].get(pg) or {}).get("ok", 0)
                                                          + lettered(p, pg, keys, True, fx_of(b, pg))[1] for pg in p.pages)),
          f"seed {seed}: at the end nothing is billed or lettered above what was confirmed ({(st or {}).get('bx')})")


for s in range(FIRST, FIRST + SEEDS):
    one_project(s)
print(f"paid edits: {PAID['sent']} sent, {PAID['taken']} taken, {PAID['refused']} refused (quote_changed / quote_needed); codes {PAID['codes']}")
for line in PAID["odd"]:
    print("  paid, not taken:", line)

seen_keys, bad = status_seen.problems()
check(not bad and {"bx"} <= seen_keys,
      f"verify_stored: every status.json written here, random box projects included, is clear by the contract "
      f"({len(status_seen.SEEN)} writes, keys {sorted(seen_keys)}; {bad[:2]})")
fake.stop()
check.done()
