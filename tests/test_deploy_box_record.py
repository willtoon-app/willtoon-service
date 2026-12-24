# SPDX-License-Identifier: AGPL-3.0-only
"""➕ An added box's undo record in the core (transapp/history.py box_*, jobs.py box_keep / box_seal / box_ready /
history_box and the history view's `free` mark, headless.py keep_box_undo; CONTRACT §2.7 "The added box's record"),
with the headless session, the stand-in worker and model:
- off unless switched on (the local app: no record, no mark, the history as it was);
- switched on: a box added to a lettered page keeps the page's files as they were (pre copies of the files it changed,
  the record written last); ↶ of its step puts them back byte for byte and keeps the box's own (post copies), ↷ puts
  those back; no erase, no lettering (the stand-in worker would fail);
- refused, nothing changed: a page changed since, the wrong step, nothing to move, the model owing the page work;
- a stop between writes: no record, a lost copy, a ↶ that wrote the record but not a copy (written again next time);
- the hosted job's stand-ins: an empty picture is taken for the one named only by the view, and only where the caller
  names it a stand-in (keep_box_undo standin);
- a new box's id (keep_box_undo used): the marks read once, no fixed cap on the search (n marks: at most n + 1 tries,
  200000 on one frame), never a 10-digit id, and a caller that names more ids than marks gets a refusal, not a crash;
- which steps drop the page's records (an Apply, a drawing) and which keep them (another box, hide / show, the model's
  line of a box added without its translation: one step with the box), the redo side's record dropped with it, the
  record of a step folded into the base gone with it;
- the seal checks the history agrees with the files it was given;
- a stopped store write (text no step holds, a lettered picture removed): put back first from the saved pages when they
  prove the state in force (box_repair: the step's `post`, its lines the text in force, each blob hashing right), then
  the step moves free, no step made; a lost or wrong blob, or lines that are not the text in force: paid, refused free.
Made-up pages and lines. Usage: <python> tests/test_deploy_box_record.py"""
import hashlib
import hmac
import json
import os
import sys
import time

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..")))
from tests.fake_llm import Check, FakeLLM, make_cfg, page_png, tmp_root  # noqa: E402
from transapp import headless, history  # noqa: E402
from transapp.history import History, HistoryError  # noqa: E402
from transapp.jobs import Jobs  # noqa: E402

check = Check()
root = tmp_root("deploy_box_record_")
fake = FakeLLM().start()
for k in ("FAKE_WORKER_DELAY", "FAKE_WORKER_FAIL"):
    os.environ.pop(k, None)
cfg = make_cfg(root, fake.url)
quiet = lambda *a: None   # noqa: E731


class NoLettering:
    def __enter__(self):
        os.environ["FAKE_WORKER_FAIL"] = "typeset"

    def __exit__(self, *a):
        os.environ.pop("FAKE_WORKER_FAIL", None)


def files(s, jid, p):
    """The page's files a step changes ({name: bytes | None})."""
    out = {}
    for n, d, rest in history.BOX_FILES:
        try:
            with open(os.path.join(s.dir(jid), d, p + rest), "rb") as f:
                out[n] = f.read()
        except FileNotFoundError:
            out[n] = None
    return out


def records(s, jid, p):
    """The page's records and blobs (v 2), and a v 1 record's copies."""
    d = os.path.join(s.dir(jid), "hist", p)
    return sorted(n for n in os.listdir(d) if ".box.json" in n or history.BLOB_RE.match(n) or ".pre." in n
                  or ".post." in n) if os.path.isdir(d) else []


NAMES = bytes(range(32))   # the sessions' names key (the GPU job's: crypt.names_key of the project key)


def blob(b, name, page="001"):
    """The blob name of content b of the page's file `name`: the HMAC-SHA-256 of the page's name, a zero byte and
    its sha256 under NAMES."""
    sha = hashlib.sha256(b).hexdigest()
    return hmac.new(NAMES, (page + "\0" + sha).encode("utf-8"), hashlib.sha256).hexdigest() \
        + (".png" if name.endswith(".png") else ".json")


def view(s, jid, p):
    return s.history(jid, p)


def arrow(v, back=True):
    i = v["cursor"] - 1 if back else v["cursor"]
    return v["steps"][i] if 0 <= i < len(v["steps"]) else None


def refused(fn, code):
    try:
        fn()
    except HistoryError as e:
        return e.code == code
    return False


def add(k, **kw):
    return {"box": [10 + 5 * k, 10, 80, 80], "tr": f"added {k}", **kw}


def addbox(s, jid, p, k, **kw):
    a = add(k, **kw)
    return s.addbox(jid, p, a["box"], a.get("src"), a.get("tr"), a.get("kind"))


def project(s, n=2, title="made-up project"):
    jid = s.new([(f"{i}.png", page_png(label=str(i))) for i in range(1, n + 1)], {"src": "ja", "dst": "en"}, title=title)
    job = s.run(jid)
    assert job["state"] == "done", job["state"]
    return jid


# ---------------------------------------------------------------- off unless switched on (the local app)
check(Jobs.box_undo is False, "Jobs.box_undo is off by default (the local app keeps no record)")
with headless.Session(cfg, user="u-1", log=quiet) as s:
    jid = project(s)
    addbox(s, jid, "001", 1)
    v = view(s, jid, "001")
    check(records(s, jid, "001") == [] and not any("free" in x for x in v["steps"]) and arrow(v)["what"] == "addbox",
          f"switched off: an added box keeps no record and no step is marked ({records(s, jid, '001')})")
    check(s.box_ready(jid, "001", "undo") is False and s.jobs.box_keep(jid, "001") is None,
          "switched off: box_ready is False, box_keep keeps nothing")
    res = s.undo(jid, "001")
    check(res is not None and [u for u in json.load(open(os.path.join(s.dir(jid), "layout", "001.json")))["units"]
                               if u.get("hand")] == [], "switched off: ↶ is the history's own (lettered again)")

# ---------------------------------------------------------------- switched on
with headless.Session(cfg, user="u-1", log=quiet) as s:
    s.keep_box_undo(names=NAMES)
    check(s.jobs.box_undo is True and Jobs.box_undo is False, "keep_box_undo switches it on for this session's core only")
    jid = project(s)
    p = "001"
    pre = files(s, jid, p)
    out = addbox(s, jid, p, 1)
    post = files(s, jid, p)
    v = view(s, jid, p)
    A = arrow(v)
    rec = json.load(open(os.path.join(s.dir(jid), "hist", p, A["id"] + ".box.json")))
    changed = sorted(n for n in history.BOX_NAMES if pre[n] != post[n])
    sha = lambda b: hashlib.sha256(b).hexdigest() if b is not None else None   # noqa: E731
    kept = sorted([A["id"] + ".box.json"] + list({blob(x[n], n, p) for x in (pre, post) for n in changed if x[n] is not None}))
    check(A["what"] == "addbox" and A.get("free") is True and rec["v"] == 2 and "kept" not in rec
          and rec["pre"] == {n: sha(pre[n]) for n in history.BOX_NAMES}
          and rec["post"] == {n: sha(post[n]) for n in history.BOX_NAMES} and "out.png" in changed
          and rec["size"] == {sha(x[n]): len(x[n]) for x in (pre, post) for n in changed if x[n] is not None}
          and records(s, jid, p) == kept,
          f"a box on a lettered page: its record (v 2) names every file before and after it; the changed ones are kept "
          f"once each as blobs, both sides at once ({changed}); its step is marked free")
    uid = [u["id"] for u in json.loads(post["layout.json"])["units"] if u.get("hand")]
    check(uid and out["state"] == "done", "(the box is there, the page lettered)")

    with NoLettering():
        r = s.history_box(jid, p, "undo", A["id"])
    check(files(s, jid, p) == pre and r["cursor"] == v["cursor"] - 1 and arrow(r, back=False).get("free") is True
          and arrow(r, back=False)["id"] == A["id"], "↶ from the record: every file byte for byte as before the box, "
          "nothing lettered; its ↷ marked free")
    check(json.load(open(os.path.join(s.dir(jid), "hist", p, A["id"] + ".box.json"))) == rec and records(s, jid, p) == kept,
          "... nothing written for it: the box's own files were kept at the seal, for ↷")
    check(History(s.dir(jid)).text_state(p) == json.load(open(os.path.join(
        s.dir(jid), "hist", p, History(s.dir(jid))._in_force(p, History(s.dir(jid)).index(p), "text", r["cursor"]) + ".text.json"))),
        "(the history's text in force agrees with the files)")
    with NoLettering():
        r = s.history_box(jid, p, "redo", A["id"])
    check(files(s, jid, p) == post and arrow(r).get("free") is True, "↷ from the record: the box's files back, nothing lettered")

    # refused, nothing changed
    check(refused(lambda: s.history_box(jid, p, "redo"), "no_redo"), "↷ with nothing to redo: no_redo")
    check(refused(lambda: s.history_box(jid, p, "undo", "s9999"), "no_undo") and files(s, jid, p) == post,
          "↶ naming another step: no_undo, nothing changed")
    op = os.path.join(s.dir(jid), "out", p + ".png")
    good = open(op, "rb").read()
    with open(op, "wb") as f:
        f.write(good + b"x")
    v = view(s, jid, p)
    check(refused(lambda: s.history_box(jid, p, "undo"), "no_undo") and not arrow(v).get("free")
          and not s.box_ready(jid, p, "undo"), "the page changed since (its picture): no_undo, no free mark")
    with open(op, "wb") as f:
        f.write(good)

    # the hosted job's stand-ins: an empty picture counts as the one named only where the caller names it a stand-in
    with open(op, "wb") as f:
        f.write(b"")
    h = History(s.dir(jid), names=NAMES)
    named = []
    yes = lambda path: named.append(path) or True   # noqa: E731
    check(h.box_ready(p, True, standin=yes) is not None and named == [op] and h.box_ready(p, True) is None
          and h.box_ready(p, True, standin=lambda path: False) is None,
          "an empty picture: taken for the named one only where the caller names it a stand-in (the view), never "
          "by the move, nor where the caller says the store holds it empty")
    s.keep_box_undo(standin=lambda path: False, names=NAMES)
    no_mark = arrow(view(s, jid, p)).get("free")
    s.keep_box_undo(standin=yes, names=NAMES)
    check(not no_mark and arrow(view(s, jid, p)).get("free") is True and s.jobs.box_standin is yes,
          "the view's free mark: none for an empty picture the caller does not name a stand-in; there for one it does")
    s.keep_box_undo(names=NAMES)
    check(s.jobs.box_standin is None and not arrow(view(s, jid, p)).get("free"),
          "keep_box_undo without a standin: every file hashed, an empty picture gives no free mark")
    with open(op, "wb") as f:
        f.write(good)

    plain = {hashlib.sha256(x[n]).hexdigest() for x in (pre, post) for n in x if x[n] is not None}
    check(not {r.split(".")[0] for r in records(s, jid, p)} & plain
          and History(s.dir(jid))._blob(p, "0" * 64, "out.png") != h._blob(p, "0" * 64, "out.png")
          and os.path.basename(h._blob("001", "0" * 64, "out.png")) != os.path.basename(h._blob("002", "0" * 64, "out.png")),
          "a blob is named by the HMAC of its page and its content's hash under the names key, never by the hash itself; "
          "the same content on two pages: two names")

    # a stop between writes
    lost = os.path.join(s.dir(jid), "hist", p, blob(post["out.png"], "out.png", p))
    os.remove(lost)   # (a seal that stopped before this blob was stored, a store that holds the record but not the blob)
    check(s.box_ready(jid, p, "undo"), "a lost copy of the box's own picture: ↶ is still free (it needs the files before)")
    with NoLettering():
        s.history_box(jid, p, "undo")
    check(os.path.isfile(lost) and files(s, jid, p) == pre and s.box_ready(jid, p, "redo"),
          "... and writes that copy again: ↷ free again")
    os.remove(lost)
    check(not s.box_ready(jid, p, "redo") and not arrow(view(s, jid, p), back=False).get("free"),
          "a lost copy with the box taken away: its ↷ is not free (the usual one, lettered)")
    with open(lost, "wb") as f:
        f.write(post["out.png"])
    with NoLettering():
        s.history_box(jid, p, "redo")
    check(files(s, jid, p) == post, "(↷ with the copy back)")
    os.remove(os.path.join(s.dir(jid), "hist", p, blob(pre["out.png"], "out.png", p)))
    check(not s.box_ready(jid, p, "undo") and not arrow(view(s, jid, p)).get("free"), "a lost copy of the page before: ↶ is not free")
    os.remove(os.path.join(s.dir(jid), "hist", p, f"{A['id']}.box.json"))
    check(not s.box_ready(jid, p, "undo") and records(s, jid, p) and not [n for n in records(s, jid, p) if n.endswith("box.json")],
          "no record (a stop before it was written): ↶ is not free; the blobs alone are never read")

    # pages the record is not for
    jid2 = project(s, 1, "made-up second")
    s.set_hidden(jid2, "001", True)
    check(s.jobs.box_keep(jid2, "009") is None and s.jobs.box_keep(jid2, "../x") is None,
          "box_keep: a page the project does not have keeps nothing (never raises)")
    jid3 = s.new([("1.png", page_png(label="1"))], {"src": "ja", "dst": "en"}, title="made-up unread")
    check(s.jobs.box_keep(jid3, "001") is None, "box_keep: a page not lettered keeps nothing")

    # which steps drop the page's records
    jid4 = project(s, 1, "made-up drops")
    addbox(s, jid4, "001", 1)
    A1 = arrow(view(s, jid4, "001"))
    addbox(s, jid4, "001", 2)
    A2 = arrow(view(s, jid4, "001"))
    check(len([r for r in records(s, jid4, "001") if r.endswith("box.json")]) == 2, "another box keeps the first one's record")
    s.set_hidden(jid4, "001", True)
    s.set_hidden(jid4, "001", False)
    check(len([r for r in records(s, jid4, "001") if r.endswith("box.json")]) == 2, "hide / show keep them")
    with NoLettering():
        s.undo(jid4, "001")   # (the show step: nothing lettered)
        s.undo(jid4, "001")   # (the hide step)
        s.history_box(jid4, "001", "undo", A2["id"])
        s.history_box(jid4, "001", "undo", A1["id"])
    check([u for u in json.load(open(os.path.join(s.dir(jid4), "layout", "001.json")))["units"] if u.get("hand")] == [],
          "two boxes: ↶ ↶ from their records, newest first")
    with NoLettering():
        s.history_box(jid4, "001", "redo", A1["id"])
    addbox(s, jid4, "001", 3)
    names = records(s, jid4, "001")
    check(not [n for n in names if n.startswith(A2["id"] + ".")] and [n for n in names if n.startswith(A1["id"] + ".")],
          f"a new box over an undone one: the undone step's record goes with it, the one below stays ({names})")
    boxes = lambda: len([r for r in records(s, jid4, "001") if r.endswith("box.json")])   # noqa: E731
    s.edit(jid4, "001", [{"id": 1, "tr": "changed by hand"}])
    check(boxes() == 2 and not arrow(view(s, jid4, "001")).get("free"),
          "💾 Apply with no saved page of its own (a core-only call): the records below it stay (each move checks the "
          "page's files), its own ↶ is not free")
    h4 = History(s.dir(jid4), names=NAMES)
    addbox(s, jid4, "001", 4)
    check(boxes() == 3, "(a new box: a record)")
    with h4.lock("001"):
        idx = h4.index("001")
        h4._append("001", idx, "user", "draw", ["text"])   # (a drawing step, as the local app writes one)
    check(boxes() == 3, "a drawing step: the records stay")

    # the oldest step folded into the base: its record goes with it
    jid5 = project(s, 1, "made-up fold")
    addbox(s, jid5, "001", 1)
    A5 = arrow(view(s, jid5, "001"))
    for i in range(history.DEPTH):
        s.set_hidden(jid5, "001", i % 2 == 0)
    v5 = view(s, jid5, "001")
    check(A5["id"] not in [x["id"] for x in v5["steps"]] and not [n for n in records(s, jid5, "001") if n.startswith(A5["id"])],
          f"the box's step folded into the base: its record is gone with it ({len(v5['steps'])} steps)")

    # a box added without its translation: the model's line of the same task is part of the box's own step
    jid6 = project(s, 1, "made-up blank")
    n0 = len(view(s, jid6, "001")["steps"])
    pre6 = files(s, jid6, "001")
    a = {"box": [15, 10, 80, 80], "src": "made-up source"}
    s.addbox(jid6, "001", a["box"], a["src"], None, None)
    v6 = view(s, jid6, "001")
    A6 = arrow(v6)
    tr6 = json.loads(files(s, jid6, "001")["trans.json"])
    hid = [u["id"] for u in json.loads(files(s, jid6, "001")["layout.json"])["units"] if u.get("hand")]
    check(len(v6["steps"]) == n0 + 1 and A6["what"] == "addbox" and A6.get("free") is True
          and (tr6["units"][str(hid[0])].get("tr") or ""),
          f"a box added without its translation: translated in the same call, one step with it, free to undo ({v6['steps'][-2:]})")
    with NoLettering():
        s.history_box(jid6, "001", "undo")
    check(files(s, jid6, "001") == pre6, "... its ↶ puts the page back as it was before the box and its line")

    # the seal checks the history agrees with the page it kept
    jid7 = project(s, 1, "made-up seal")
    h7 = History(s.dir(jid7), names=NAMES)
    keep7 = h7.rec_keep("001")
    s.jobs.box_undo = False
    addbox(s, jid7, "001", 1)
    s.jobs.box_undo = True
    u7 = [u["id"] for u in json.loads(files(s, jid7, "001")["layout.json"])["units"] if u.get("hand")][0]
    stay = dict(keep7)
    wrong = dict(stay, text={**keep7["text"], "trans": {**keep7["text"]["trans"], "x": 1}})
    recs7 = lambda: [r for r in records(s, jid7, "001") if r.endswith("box.json")]   # noqa: E731
    d7 = os.path.join(s.dir(jid7), "hist", "001")
    kept7 = {n: open(os.path.join(d7, n), "rb").read() for n in os.listdir(d7) if history.BLOB_RE.match(n)}

    def kept_back():   # (a refused seal drops at once every blob no record names - its keep's: put back for the next)
        for n, b in kept7.items():
            with open(os.path.join(d7, n), "wb") as f:
                f.write(b)
    check(h7.rec_seal("001", wrong, u7) is None and recs7() == [] and kept7
          and not [n for n in os.listdir(d7) if history.BLOB_RE.match(n)],
          "rec_seal: a kept page that is not the history's state below the step: no record, and the blobs its keep "
          "wrote go at once (no record names them)")
    kept_back()
    check(h7.rec_seal("001", stay, u7 + 1) is None and recs7() == [],
          "rec_seal: a line that is not the step's added box: no record")
    kept_back()
    check(h7.rec_seal("001", dict(stay, seq=stay["seq"] + 1), u7) is None and recs7() == [],
          "rec_seal: no step made since the keep: no record")
    kept_back()
    sid = h7.rec_seal("001", keep7, u7)
    check(sid == arrow(view(s, jid7, "001"))["id"] and arrow(view(s, jid7, "001")).get("free") is True,
          "rec_seal with the right keep: the record, the step marked")
    keep7b = h7.rec_keep("001")
    wrote7 = list(keep7b["wrote"])
    h7.rec_forget("001", dict(keep7b, wrote=wrote7 + ["0" * 64 + ".png"]))
    check(recs7() == [sid + ".box.json"] and arrow(view(s, jid7, "001")).get("free") is True,
          "rec_forget: only blobs no record names go (the record's own stay)")

    # a v 1 record (an added box's, from before the saved pages): still read and moved as it was, never written
    jid10 = project(s, 1, "made-up v1")
    pre10 = files(s, jid10, "001")
    addbox(s, jid10, "001", 1)
    post10 = files(s, jid10, "001")
    A10 = arrow(view(s, jid10, "001"))
    d10 = os.path.join(s.dir(jid10), "hist", "001")
    r10 = json.load(open(os.path.join(d10, A10["id"] + ".box.json")))
    ch10 = [n for n in history.BOX_NAMES if pre10[n] != post10[n]]
    for n in ch10:
        if pre10[n] is not None:
            with open(os.path.join(d10, f"{A10['id']}.pre.{n}"), "wb") as f:
                f.write(pre10[n])
    with open(os.path.join(d10, A10["id"] + ".box.json"), "w") as f:
        json.dump({"v": 1, "unit": 1, "pre": r10["pre"], "post": r10["post"], "kept": False}, f)
    for n in os.listdir(d10):
        if history.BLOB_RE.match(n):
            os.remove(os.path.join(d10, n))
    check(arrow(view(s, jid10, "001")).get("free") is True and s.box_ready(jid10, "001", "undo")
          and not s.box_ready(jid10, "001", "redo"), "a v 1 record: its ↶ is free")
    with NoLettering():
        s.history_box(jid10, "001", "undo")
    r1 = json.load(open(os.path.join(d10, A10["id"] + ".box.json")))
    check(files(s, jid10, "001") == pre10 and r1["v"] == 1 and r1["kept"] is True
          and all(os.path.isfile(os.path.join(d10, f"{A10['id']}.post.{n}")) for n in ch10 if post10[n] is not None)
          and not [n for n in os.listdir(d10) if history.BLOB_RE.match(n)],
          "... moved as before: the page back, the box's files kept as the step's copies, no blob written")
    with NoLettering():
        s.history_box(jid10, "001", "redo")
    check(files(s, jid10, "001") == post10, "... and its ↷ free")

    # a record is its own step's only: a step id taken again after a stop never inherits what that stop left
    jid11 = project(s, 1, "made-up bound")
    addbox(s, jid11, "001", 1)
    A11 = arrow(view(s, jid11, "001"))
    d11 = os.path.join(s.dir(jid11), "hist", "001")
    rp = os.path.join(d11, A11["id"] + ".box.json")
    r11 = json.load(open(rp))
    check(r11["t"] == A11["t"] and isinstance(r11["t"], float), "a record names its step's own time (t)")
    with open(rp, "w") as f:
        json.dump({**r11, "t": r11["t"] + 1}, f)
    check(not s.box_ready(jid11, "001", "undo") and not arrow(view(s, jid11, "001")).get("free"),
          "a record whose t is not its step's: not read (no free mark, ↶ is the history's own)")
    with open(rp, "w") as f:
        json.dump({k: v for k, v in r11.items() if k != "t"}, f)
    check(not s.box_ready(jid11, "001", "undo"), "... nor one without t")
    with open(rp, "w") as f:
        json.dump(r11, f)
    check(s.box_ready(jid11, "001", "undo"), "(its own t again: read)")
    h11 = History(s.dir(jid11), names=NAMES)
    nxt = f"s{h11.index('001')['seq'] + 1:04d}"
    # a stop after the next step's files, before its index: here a record (the box's, as it was) and a mask snapshot
    with open(os.path.join(d11, nxt + ".box.json"), "w") as f:
        json.dump(r11, f)
    with open(os.path.join(d11, nxt + "." + history.MASKS[0][1] + ".png"), "wb") as f:
        f.write(b"not this step's")
    s.jobs.box_undo = False   # (a step that gets no record of its own: what a step the history catches up gets)
    addbox(s, jid11, "001", 2)
    s.jobs.box_undo = True
    own = {nxt + ".text.json"} | {f"{nxt}.{name}.png" for _, name in history.MASKS}   # (an added box's step keeps the masks)
    with open(os.path.join(d11, nxt + "." + history.MASKS[0][1] + ".png"), "rb") as f, \
            open(os.path.join(s.dir(jid11), "masks", "001_text.png"), "rb") as g:
        same = f.read() == g.read()
    check(arrow(view(s, jid11, "001"))["id"] == nxt and {n for n in os.listdir(d11) if n.startswith(nxt + ".")} <= own
          and same and not s.box_ready(jid11, "001", "undo"),
          "a step whose id a stopped one had: the files that stop left (a record, a mask) go before its own are "
          "written; it has no saved page (↶ is the history's own)")
    addbox(s, jid11, "001", 3)
    A11c = arrow(view(s, jid11, "001"))
    with NoLettering():
        s.history_box(jid11, "001", "undo", A11c["id"])
    had = [n for n in os.listdir(d11) if history.BLOB_RE.match(n)]
    h11.record_hide("001", "user", True)
    named11 = {os.path.basename(h11._blob("001", x, m)) for x, m in h11._rec_blobs(r11).items()}
    left11 = [n for n in os.listdir(d11) if history.BLOB_RE.match(n)]
    check(not os.path.exists(os.path.join(d11, A11c["id"] + ".box.json")) and len(had) > len(left11) > 0
          and set(left11) <= named11,
          f"a hide step after ↶: the redo step's record goes, and at once every blob no record names any more "
          f"({len(had)} -> {len(left11)} blobs)")

    # the project's bound: the oldest steps' records go first, the ones just made last, their blobs with them
    jid12 = project(s, 2, "made-up bound all")
    addbox(s, jid12, "001", 1)
    addbox(s, jid12, "002", 1)
    addbox(s, jid12, "001", 2)
    h12 = History(s.dir(jid12), names=NAMES)
    recs12 = lambda: {p: [n for n in records(s, jid12, p) if n.endswith(".box.json")] for p in ("001", "002")}   # noqa: E731
    have = recs12()
    uniq = {}   # (each content once per page, as the bound counts it)
    for p in ("001", "002"):
        for n in have[p]:
            r = json.load(open(os.path.join(s.dir(jid12), "hist", p, n)))
            uniq.update({(p, x): r["size"][x] for x in h12._rec_blobs(r)})
    i0 = h12.index("001")["steps"]
    first, last = (("001", x["id"]) for x in (i0[-2], i0[-1]))
    cap0 = history.REC_PROJECT_BYTES
    history.REC_PROJECT_BYTES = sum(uniq.values()) - 1
    try:
        gone = h12.rec_cap_all(["001", "002"], fresh={last})
        left = recs12()
        history.REC_PROJECT_BYTES = 0
        gone0 = h12.rec_cap_all(["001", "002"], fresh={last})
    finally:
        history.REC_PROJECT_BYTES = cap0
    blobs12 = {p: [n for n in records(s, jid12, p) if history.BLOB_RE.match(n)] for p in ("001", "002")}
    check(len(have["001"]) == 2 and len(have["002"]) == 1 and gone == [first]
          and left == {"001": [last[1] + ".box.json"], "002": have["002"]},
          f"over the project's bound by a byte: the oldest step's record goes (page 001's first box), the others stay "
          f"({gone}, {left})")
    check(gone0[-1] == last and recs12() == {"001": [], "002": []} and blobs12 == {"001": [], "002": []},
          f"a bound of 0: every record goes, the step just made last, and every blob with them ({gone0})")

# ---------------------------------------------------------------- a stopped store write: the page put back first
# (History.box_repair, Jobs.hist_plan "mend" / hist_mend_need / history_box)
with headless.Session(cfg, user="u-1", log=quiet) as s:
    s.keep_box_undo(names=NAMES)
    jid = project(s, 1, "made-up mend")
    p = "001"
    pre = files(s, jid, p)
    addbox(s, jid, p, 1)
    post = files(s, jid, p)
    ids = [x["id"] for x in view(s, jid, p)["steps"]]
    h = History(s.dir(jid), names=NAMES)
    shas = {n: hashlib.sha256(post[n]).hexdigest() if post[n] is not None else None for n in history.BOX_NAMES}
    check(h.box_repair(p) == {"want": shas, "put": {}, "need": []} and s.jobs.hist_mend_need(jid, p, "undo") == [],
          "the page as its history has it: the state in force is the step's `post`, nothing to put back or fetch")
    tp = os.path.join(s.dir(jid), "trans", p + ".json")
    tr = json.loads(post["trans.json"])
    tr["units"]["1"]["tr"] = "made-up text no step holds"
    stray = json.dumps(tr, ensure_ascii=False).encode("utf-8")
    with open(tp, "wb") as f:
        f.write(stray)
    tb = blob(post["trans.json"], "trans.json", p)
    r = h.box_repair(p)
    check(r == {"want": shas, "put": {"trans.json": shas["trans.json"]}, "need": [tb]} and files(s, jid, p)["trans.json"] == stray
          and s.jobs.hist_mend_need(jid, p, "undo") == [f"hist/{p}/{tb}"],
          "text a stopped write left (no step holds it): the step's saved lines put it back; nothing written by the ask")
    plan = s.jobs.hist_plan(jid, p, "undo")
    check(plan == {"pages": [p], "letter": [], "mend": [p], "boxes": [p]} and arrow(view(s, jid, p)).get("free") is True,
          f"... the plan and the view: free, the page mended first ({plan})")
    with NoLettering():
        s.history_box(jid, p, "undo")
    check(files(s, jid, p) == pre and [x["id"] for x in view(s, jid, p)["steps"]] == ids,
          "↶: the page put back as its history has it, then the step undone - nothing lettered, no step made")
    with NoLettering():
        s.history_box(jid, p, "redo")
    op = os.path.join(s.dir(jid), "out", p + ".png")
    os.remove(op)   # (an old picture removed first, the push stopped there)
    r = h.box_repair(p, apply=True)
    check(r is not None and r["put"] == {"out.png": shas["out.png"]} and files(s, jid, p) == post,
          "a lettered picture a stopped write removed: put back from its blob (apply), nothing lettered")
    with open(tp, "wb") as f:
        f.write(stray)
    os.rename(os.path.join(s.dir(jid), "hist", p, tb), os.path.join(s.dir(jid), "hist", p, tb + ".away"))
    plan = s.jobs.hist_plan(jid, p, "undo")
    check(h.box_repair(p) is None and plan == {"pages": [p], "letter": [p], "mend": [], "boxes": [p]} and not arrow(view(s, jid, p)).get("free")
          and refused(lambda: s.history_box(jid, p, "undo"), "no_undo") and files(s, jid, p)["trans.json"] == stray,
          f"... its blob lost: nothing proves the state in force - the page is lettered again, no free mark; a "
          f"move that may letter nothing refused, nothing changed ({plan})")
    with open(os.path.join(s.dir(jid), "hist", p, tb), "wb") as f:
        f.write(b"")   # (the hosted job's stand-in for a blob it did not fetch)
    s.keep_box_undo(standin=lambda path: os.path.basename(path) == tb, names=NAMES)
    check(arrow(view(s, jid, p)).get("free") is True and s.jobs.hist_mend_need(jid, p, "undo") == [f"hist/{p}/{tb}"]
          and h.box_repair(p) is None,
          "a stand-in blob: the view counts it (the job fetches it: hist_mend_need names it); the strict plan does not")
    s.keep_box_undo(names=NAMES)
    with open(os.path.join(s.dir(jid), "hist", p, tb), "wb") as f:
        f.write(post["trans.json"][:-1] + b" ")   # (not the blob's content: its hash differs)
    check(h.box_repair(p) is None, "a blob whose content is not the one named: nothing proves the state")
    os.replace(os.path.join(s.dir(jid), "hist", p, tb + ".away"), os.path.join(s.dir(jid), "hist", p, tb))
    snap = h.text_in_force(p)
    tr2 = json.loads(post["trans.json"])
    tr2["units"]["1"]["tr"] = "made-up other text"
    h2 = json.dumps(tr2, ensure_ascii=False).encode("utf-8")
    with open(os.path.join(s.dir(jid), "hist", p, blob(h2, "trans.json", p)), "wb") as f:
        f.write(h2)
    rec_p = os.path.join(s.dir(jid), "hist", p, ids[-1] + ".box.json")
    rec = json.load(open(rec_p))
    rec2 = {**rec, "post": {**rec["post"], "trans.json": hashlib.sha256(h2).hexdigest()}}
    rec2["size"] = {**rec["size"], hashlib.sha256(h2).hexdigest(): len(h2)}
    with open(rec_p, "w") as f:
        json.dump(rec2, f)
    check(h.box_repair(p) is None and h.text_in_force(p) == snap,
          "a saved state whose lines are not the history's text in force: never put back")
    with open(rec_p, "w") as f:
        json.dump(rec, f)
    check(h.box_repair(p) is not None, "(the record as it was: the state proven again)")

# ---------------------------------------------------------------- a saved page put back, ended at each of its files
class End(BaseException):
    """The app ends here."""


def two_states(d):
    """A page without and with an added box (block 9): its files' contents by name, and as files under d."""
    import numpy as np
    from PIL import Image
    out = []
    for i, ids in enumerate(([1], [1, 9])):
        at = os.path.join(d, f"state{i}")
        os.makedirs(at)
        lab = np.zeros((40, 60), np.int32)
        for b in ids:
            lab[b:b + 5, 10:30] = b
        Image.fromarray(lab, mode="I").save(os.path.join(at, "mask_text.png"))
        for n, o in (("layout.json", {"blocks": [{"id": b} for b in ids]}), ("trans.json", {"units": {str(b): {} for b in ids}}),
                     ("clean.json", {"units": {str(b): {} for b in ids}}), ("fit.json", {"state": i})):
            with open(os.path.join(at, n), "w", encoding="utf-8") as f:
                json.dump(o, f)
        for n in ("clean.png", "out.png"):
            Image.fromarray(np.full((40, 60), 100 * i + 50, np.uint8)).save(os.path.join(at, n))
        out.append({n: os.path.join(at, n) for n in os.listdir(at)})
    return out


def same(a, b):
    with open(a, "rb") as f, open(b, "rb") as g:
        return f.read() == g.read()


sides = two_states(os.path.join(root, "two_states"))
real_copy = history._copy
for was, to, what in ((sides[0], sides[1], "a box comes back"), (sides[1], sides[0], "a box goes")):
    faults, k = [], 0
    while True:
        k += 1
        h2 = History(os.path.join(root, f"half_{len(was)}_{was is sides[0]}_{k}"))
        for n in was:
            os.makedirs(os.path.dirname(h2._box_at("001", n)), exist_ok=True)
            real_copy(was[n], h2._box_at("001", n))
        left = [k]

        def ends(src, dst):
            left[0] -= 1
            if left[0] == 0:
                raise End()
            return real_copy(src, dst)
        history._copy = ends
        try:
            h2._box_put("001", to)
            whole = True
        except End:
            whole = False
        finally:
            history._copy = real_copy
        at = {n: h2._box_at("001", n) for n in was}
        if whole:
            check(all(same(at[n], to[n]) for n in to), f"{what}: every file is the saved page's")
            break
        import numpy as np
        from PIL import Image
        with Image.open(at["mask_text.png"]) as f:
            labels = set(np.unique(np.array(f)).tolist())
        if not {b["id"] for b in json.load(open(at["layout.json"]))["blocks"]} <= labels:
            faults.append((k, "a line without its letters in the mask"))
        if os.path.isfile(at["clean.png"]) and not all(same(at[n], to[n]) for n in ("layout.json", "trans.json", "mask_text.png", "clean.json", "clean.png")):
            faults.append((k, "an erased picture that is not this state's"))
    check(k > 5 and not faults, f"{what}, ended at each of its {k - 1} files: no line without its letters in the mask, no erased picture of another state ({faults[:3]})")

# ---------------------------------------------------------------- a new box's id (Jobs._box_fresh, keep_box_undo used)
def hands(s, jid, p):
    return [u["id"] for u in json.load(open(os.path.join(s.dir(jid), "layout", p + ".json")))["units"] if u.get("hand")]


with headless.Session(cfg, user="u-1", log=quiet) as s:
    jid8 = project(s, 1, "made-up ids")
    addbox(s, jid8, "001", 1)
    first = hands(s, jid8, "001")
    s.undo(jid8, "001")
    addbox(s, jid8, "001", 1)
    check(hands(s, jid8, "001") == first and s.jobs.box_used is None,
          f"switched off (the local app): the same frame added again after ↶ takes the next free id, as before ({first})")
with headless.Session(cfg, user="u-1", log=quiet) as s:
    asked = []

    FR = [float(v) for v in add(1)["box"]]

    def used(page):
        asked.append(page)
        return len(USED), (lambda uid, bbox: page == "001" and uid in USED and list(bbox) == FR)

    s.keep_box_undo(used=used, names=NAMES)
    jid9 = project(s, 1, "made-up used ids")
    top = max(u["id"] for u in json.load(open(os.path.join(s.dir(jid9), "layout", "001.json")))["units"])
    USED = {top + 1, top + 2}
    addbox(s, jid9, "001", 1)
    got = hands(s, jid9, "001")
    check(got == [top + 3] and asked == ["001"],
          f"switched on: a new box skips the ids `used` names for its frame, the marks read once (asked {asked}, got {got})")
    # no fixed cap on the search: n marks name at most n ids for one frame, so at most n + 1 tries

    def fresh(uid, frame=FR):
        try:
            return s.jobs._box_fresh("001", uid, frame)
        except Exception as e:   # noqa: BLE001 (shown in the check's line)
            return repr(e)

    USED = set(range(top + 1, top + 1 + 200000))
    t0 = time.time()
    far = fresh(top + 1)
    took = time.time() - t0
    check(far == top + 200001 and took < 10, f"200000 marks on one frame (an older search stopped at 4096): the next id, "
          f"{took:.2f} s ({far})")
    USED = set(range(top + 1, top + 4097))
    check(fresh(top + 1) == top + 4097, f"4096 marks on one frame (where that search stopped): the next id ({fresh(top + 1)})")
    check(fresh(top + 1, [1.0, 2.0, 3.0, 4.0]) == top + 1, "... another frame: its own first id")
    TOP = getattr(Jobs, "BOX_ID_TOP", 10 ** 9)
    USED = {TOP - 1}
    got_top = fresh(TOP - 1)
    check(isinstance(got_top, str) and "ValueError('box: no line number left" in got_top,
          f"an id that would reach BOX_ID_TOP (a line's 9 digits): refused, never a 10-digit id ({got_top})")
    USED = set()
    check(fresh(TOP - 1) == TOP - 1, "... the last 9-digit id itself: taken")
    with NoLettering():
        s.history_box(jid9, "001", "undo")
        s.history_box(jid9, "001", "redo")
    check(hands(s, jid9, "001") == got, "↷ of its own step brings that box back with its id")
    s.keep_box_undo(on=False, used=used, standin=lambda path: True)
    check(s.jobs.box_used is None and s.jobs.box_standin is None and s.jobs.box_undo is False,
          "keep_box_undo(on=False): none of them is kept")
    # (a caller that names every id while it says it has no mark: refused before any write, never a crash)
    s.jobs.box_used = lambda page: (0, lambda uid, bbox: True)
    before, lay0 = files(s, jid9, "001"), json.load(open(os.path.join(s.dir(jid9), "layout", "001.json")))
    try:
        addbox(s, jid9, "001", 2)
        how = "added"
    except Exception as e:   # noqa: BLE001 (shown in the check's line)
        how = repr(e)
    check(how.startswith("ValueError('box: no line number left") and files(s, jid9, "001") == before
          and json.load(open(os.path.join(s.dir(jid9), "layout", "001.json"))) == lay0,
          f"a `used` that names every id: refused (a ValueError the hosted job answers bad_edit), nothing written ({how})")

fake.stop()
check.done()
