# SPDX-License-Identifier: AGPL-3.0-only
"""A project file (.willtoon, transapp/projfile.py, CONTRACT §2.9) opened on the hosted service: the job's half.

The page took the file apart in the browser and sealed it as a new project's uploads: `f001`… = one bundle a page (the
page's entries' bytes one after another, in the manifest's order), and the uploads' `manifest` = {"v": 1, "open": 1, "title",
"files": [{obj, name, size}] (one a page, in page order), "list": manifest.json's text, "project": project.json's text,
"marks": marks.json's text or ""}. A start with `open` 1 (sealed and clear, pipeline._box_pair) brings it here instead of to
the core's import. Nothing in it is trusted: the same checks as on the own PC (projfile.read_manifest, check_list,
Checker), page by page, in the memory folder; then the page's files go to the store sealed and only empty stand-ins of its
pictures stay, so the job holds one page's pictures at a time. No model runs and nothing is lettered: the light class does it.

All or nothing: job.json is the last of the project's files, with `opened` in it. A task delivered again finds it (only the
end is written again) or starts over; a refused file leaves nothing of the project's files in the store.

A small file can be made to need long work (a page of 64 megapixels with 30 saved pages in it), and the light containers
are few: an opening has its time (open_seconds), asked before every file of the project (_Clock), then it is refused (`open_timeout`). An
honest project's time goes to the store's answers, thousands of files one after the other: _Store asks for them side by side.

What the hosted side adds to the file's own rules:
- the options are the Worker's (the page sent the file's, resolveOptions checked them); only the style note and the strip
  mark are the file's own; who translates is always this app;
- the drawings and the marked lines are the browser's own objects (r2sync.BROWSER_DIRS): the page stored them before this
  task; the same bytes are checked here and not kept;
- a page counts as finished only when nothing of it is left to do (_whole); any other page's picture goes and its text
  boxes wait for the quote as after a reading, so ▶ Continue never letters a page of a file for free;
- ↶ / ↷ is never priced: a step stays only while its saved page puts the page back exactly and as a finished one (_steps); the
  first one that cannot, and every older one, becomes what the history starts from (CONTRACT §2.9);
- a finished page read or translated again that waits for its quote keeps ↶ to the finished page; its own text boxes are asked for,
  every one (`rr` empty: that the finished page had them is only the file's word);
- the billing record: `op` = the text boxes that came with the page (pipeline._box_* : they are in the page's room, never
  billed), `fx` = its used free places for added boxes, as many as the file says and at least those its picture shows. A place
  left is given only as one of the account's pages of the day lettered on our cost (pipeline._Bill.give, `fg`).
"""
import collections
import copy
import hashlib
import json
import os
import re
import secrets
import shutil
import tempfile
import time
from concurrent import futures

from deploy import crypt, r2sync
from transapp import download, draw, history, marks as marks_mod, pageimport, projfile, translate

SEALED_MANIFEST_MAX = 64 * 1024 * 1024   # the uploads' manifest: the file's three lists as texts (= the Worker's LIST_MAX)
UP_KEYS = {"v", "open", "title", "files", "list", "project", "marks"}
CODES = {"newer": "newer_file", "too_big": "too_big", "too_many_pages": "too_many_pages"}   # projfile.Refused -> error code
LOAD_BYTES = 64 * 1024 * 1024   # the source pages one decode child looks at: this much, or pageimport.MEASURE_PAGES of them
GB = 1024 ** 3
OPEN_SECONDS, OPEN_GB, OPEN_MORE, OPEN_MOST = 300, 2, 60, 540   # an opening's time from its start (open_seconds; CONTRACT, *A project file*)
OPEN_PAGES = 200   # a file of more pages: OPEN_MORE for each started hundred above, the same most (_Clock.allow)
AHEAD = 128 * 1024 * 1024   # bytes of pages on their way to the store, and as many from it, while another page is looked at
OPENED = "opened"   # job.json's mark of a whole opening: {"notes": [codes]} ("history": older undo steps ended)


class NotOpened(ValueError):
    """The file is refused: `code` goes into the clear status, the sentence into the sealed job.json."""

    def __init__(self, code, msg):
        super().__init__(msg)
        self.code = code


def open_seconds(size):
    """An opening's time: OPEN_SECONDS for stored bundles of up to OPEN_GB, OPEN_MORE for each started GB above, OPEN_MOST at most
    (the container lives longer: modal_app.LIGHT `timeout`, so what is stored by then can be cleared)."""
    return min(OPEN_MOST, OPEN_SECONDS + OPEN_MORE * max(0, -(-(size - OPEN_GB * GB) // GB)))


class _Clock:
    """The opening's time, from its start."""

    def __init__(self):
        self.start = time.monotonic()
        self.allow(0)

    def allow(self, size, pages=0):
        """`size` = the bytes the store says it has of the project, never a number out of the file; `pages` = its bundles there."""
        self.seconds = open_seconds(size)
        if pages > OPEN_PAGES:   # (many small files take the store's time, whatever their size)
            self.seconds = min(OPEN_MOST, self.seconds + OPEN_MORE * -(-(pages - OPEN_PAGES) // 100))
        self.end = self.start + self.seconds

    def over(self):
        return time.monotonic() > self.end

    def look(self):
        if self.over():
            raise pageimport.Stopped()

    def wait(self, f):
        """A future's result, as long as there is time."""
        if not futures.wait([f], timeout=max(0, self.end - time.monotonic())).done:
            raise pageimport.Stopped()
        return f.result()


def open_file(run, cs, sess, t, fields, cfg):
    """The whole opening (pipeline.work, a start with `open`): every file of the project in the store, job.json last, the
    task's folder as a pull with stand-ins would leave it, run.box's record made. -> the task's `pulled` numbers. Raises
    NotOpened (nothing of the project's files is left in the store then)."""
    clock = _Clock()
    job = cs.read_sealed_json("job.json")
    if isinstance(job, dict) and isinstance(job.get(OPENED), dict):
        return _again(run, cs)
    _clear(cs)
    try:
        return _open(run, cs, sess, t, fields, cfg, clock)
    except Exception as e:
        _clear(cs)
        run.sent.clear()
        if isinstance(e, pageimport.Stopped):
            raise NotOpened("open_timeout", f"the file was not opened within {clock.seconds} seconds") from None
        if isinstance(e, projfile.Refused):
            raise NotOpened(CODES.get(e.code, "bad_project_file"), str(e)) from None
        if isinstance(e, (projfile._Bad, pageimport.Refused)):
            raise NotOpened("bad_project_file", projfile.SAY["damaged"]) from e
        raise


def _clear(cs):
    rels = set(cs.project_objects())
    if "job.json" in rels:
        cs.delete(["job.json"])
    cs.delete_many(sorted(rels - {"job.json"}))


def _again(run, cs):
    """The same task delivered again after a whole opening: the folder as the store has it, every picture a stand-in."""
    from deploy import pipeline as pl
    objs = cs.project_objects()
    st, run.base = cs.pull_project(run.root, objs, placeholder=pl._heavy)
    run.standins = {r: int(o.get("Size") or 0) for r, o in objs.items() if pl._heavy(r)}
    run.box.load()
    return {"objects": st["objects"], "bytes": st["bytes"], "again": True}


def _manifest(cs, t, cfg, clock):
    """The uploads' manifest -> (it, the file's own manifest, {page: its entries}, the entries beside the pages, {page: its
    bundle's object and size}, the limits), all of it checked before a bundle is fetched; the clock gets the bundles' real size."""
    names = cs.upload_names()
    if r2sync.MANIFEST not in names:
        raise ValueError("no_uploads")
    if names[r2sync.MANIFEST] > SEALED_MANIFEST_MAX:
        raise projfile._Bad("the uploads' manifest")
    data = crypt.decrypt_bytes(cs.ck, cs._get(r2sync.in_key(cs.user, cs.job, r2sync.MANIFEST)), cs.job, r2sync.MANIFEST)
    try:
        up = json.loads(projfile.light(data, r2sync.MANIFEST).decode("utf-8"))
    except (ValueError, RecursionError):
        raise ValueError("bad_manifest") from None
    del data
    if not isinstance(up, dict) or set(up) != UP_KEYS or up["v"] != 1 or up["open"] != 1 \
            or not all(isinstance(up.get(k), str) for k in ("list", "project", "marks")) or not isinstance(up.get("files"), list):
        raise ValueError("bad_manifest")
    lim = projfile.limits(cfg)
    man = projfile.read_manifest(up["list"].encode("utf-8", "surrogatepass"))
    try:
        per, top = projfile.check_list(man, lim)
    except projfile._Bad:
        if _newer(man):
            raise projfile.refuse("newer") from None
        raise
    if len(up["files"]) != len(man["pages"]):
        raise ValueError("bad_manifest")
    objs, seen = {}, set()
    for p, f in zip(man["pages"], up["files"]):
        obj, size = (f["obj"], f["size"]) if isinstance(f, dict) and set(f) == {"obj", "name", "size"} and f["name"] == p else (None, None)
        if not isinstance(obj, str) or not r2sync.UPLOAD_RE.fullmatch(obj) or obj in seen or obj not in names \
                or not isinstance(size, int) or isinstance(size, bool) or size != sum(n for _, _, n, _ in per[p]) \
                or names[obj] > size + crypt.HEADER + crypt.TAG * (size // crypt.CHUNK + 1):
            raise ValueError("bad_manifest")
        seen.add(obj)
        objs[p] = (obj, size)
    if t.get("max_pages") and len(man["pages"]) > t["max_pages"]:
        raise projfile.Refused("too_many_pages", download.too_many(len(man["pages"]), t["max_pages"]))
    clock.allow(sum(names[obj] for obj, _ in objs.values()), len(objs))
    return up, man, per, top, objs, lim


def _newer(man):
    from transapp import __version__
    return projfile._version(man["app"]) > projfile._version(__version__)


def _text_entry(up, key, entry, top):
    """project.json / marks.json as the file has it: its bytes hashed against the file's own list."""
    data = up[key].encode("utf-8", "surrogatepass")
    if entry not in top:
        if data:
            raise projfile._Bad(entry)
        return None
    if (len(data), hashlib.sha256(data).hexdigest()) != tuple(top[entry]):
        raise projfile._Bad(entry)
    return data


class _Store:
    """The store's answers, r2sync.OPENING of them side by side. `todo` = the pages' bundles [(object, size)], in the pages' order. Left by
    an exception, nothing more is sent and the ones on their way are waited for (r2sync.Side): what is cleared then stays cleared."""

    def __init__(self, run, cs, clock, todo):
        self.run, self.cs, self.clock, self.todo = run, cs, clock, collections.deque(todo)
        self.pool = r2sync.Side(r2sync.OPENING)
        self.near, self.near_bytes = collections.deque(), 0   # bundles asked for: (future, size)
        self.way, self.way_bytes = collections.deque(), 0     # pages being sent: (rels, futures, size)

    def __enter__(self):
        return self

    def __exit__(self, *_):
        self.pool.__exit__()

    def bundle(self):
        """The next page's bundle, sealed; the ones after it are asked for with it."""
        while self.todo and (not self.near or self.near_bytes + self.todo[0][1] <= AHEAD):
            obj, size = self.todo.popleft()
            self.near.append((self.pool.submit(self.cs._get, r2sync.in_key(self.cs.user, self.cs.job, obj)), size))
            self.near_bytes += size
        f, size = self.near.popleft()
        self.near_bytes -= size
        return self.clock.wait(f)

    def send(self, p):
        """The page's files to the store, in any order: nothing is a project there before its job.json."""
        rels = _rels(self.run.root, p)
        size = sum(os.path.getsize(os.path.join(self.run.root, *r.split("/"))) for r in rels)
        self.way.append((rels, [self.pool.submit(self.cs.push_files, self.run.root, [r]) for r in rels], size))
        self.way_bytes += size
        self.settle(AHEAD)

    def settle(self, most=0):
        """Waits until at most `most` bytes are on their way (0: nothing is); a page that is there keeps empty stand-ins of
        its pictures only."""
        while self.way and (self.way_bytes > most or not most):
            rels, sent, size = self.way.popleft()
            for f in sent:
                got = self.clock.wait(f)
                with self.run.lock:
                    self.run.sent.update(got)
            self.way_bytes -= size
            _stand_in(self.run, rels)


def _open(run, cs, sess, t, fields, cfg, clock):
    from deploy import pipeline as pl
    up, man, per, top, objs, lim = _manifest(cs, t, cfg, clock)
    root = run.root
    os.makedirs(root, exist_ok=True)
    try:
        raw = projfile.read_json(_text_entry(up, "project", projfile.PROJECT, top) or b"", projfile.PROJECT_SPEC, projfile.PROJECT)
        given = t.get("options") or {}
        langs = [(o.get("src"), o.get("dst")) for o in (raw["options"], man, given)]
        if len(set(langs)) != 1:
            raise projfile._Bad("the languages")
        raw["options"] = {**given, **{k: raw["options"][k] for k in ("strip", "style_note") if k in raw["options"]}, "who": "app"}
        if fields.get("title"):
            raw["title"] = fields["title"]
        used = raw.get("added_used") or {}
        job, _notes = projfile.project_fields(sess.jobs, raw, man["pages"])
        job.pop("who_pages", None)
        marks = _text_entry(up, "marks", projfile.MARKS, top)
        if marks is not None:   # (checked here, stored by the page: r2sync.BROWSER_DIRS)
            marks_mod.clean(projfile.read_json(marks, projfile._any, projfile.MARKS))
        run.box.load(new=True)
        art_on = pl._art_on(cfg)
        check = projfile.Checker(root, man["dst"], lim["mp"], tick=clock.look)
        decode = {**sess.jobs.decode, "stop": clock.over}
        opts = {"options": job["options"]}
        got, notes, moved = {}, [], 0
        sources = _Sources(decode, sess.jobs.log, lim["mp"])
        with _Store(run, cs, clock, [objs[p] for p in man["pages"]]) as store:
            for p in man["pages"]:
                clock.look()
                _bundle(cs, root, per[p], *objs[p], store.bundle())
                moved += objs[p][1]
                page = check.page(p, {place: sha for _, place, _, sha in per[p]})
                got[p] = _page(run, sess, opts, p, page, used.get(p, 0), art_on, lim["mp"], crypt.names_key(cs.ck), decode, clock)
                if got[p]["cut"] and "history" not in notes:
                    notes.append("history")
                if page["layout"] is not None:
                    sources.add(root, p)
                store.send(p)
            sources.look()
            store.settle()
    except projfile._Bad:
        if _newer(man):   # (a newer version may write what this one does not know, in the same format)
            raise projfile.refuse("newer") from None
        raise
    now = time.time()
    hidden = set(job.get("hidden") or [])
    to_run = [p for p in man["pages"] if p not in hidden and got[p]["run"]]
    if job.get("finder_todo"):   # (only the pages still to be read: a page read before is never read again for free)
        job["finder_todo"] = [p for p in job["finder_todo"] if "op" not in run.box.of_page(p)]
    state = "stopped" if to_run else "done"   # ("done" with boxes no quote holds rests "awaiting": pipeline._box_rest)
    run.box.save(push=True)
    run.box.first_rec = copy.deepcopy(run.box.rec)   # (what the opening itself writes; pipeline._Bill._free_wall)
    # (run_started: a stored job.json that never ran is taken for a start cut off, pipeline._start_unfinished)
    history._write_json(os.path.join(root, "job.json"), {
        "id": cs.job, "urls": [], "uploads": [], "state": state, "progress": None, "note": "stopped" if to_run else "", "error": "",
        "created": now, "updated": now, "run_started": now, "finished": now, "timings": {}, **job, "redo": [],
        OPENED: {"notes": notes}}, indent=1)
    run.push(["job.json"])
    return {"pages": len(man["pages"]), "bytes": moved}


class _Sources:
    """The source pictures of the pages that were read, each decoded whole once (projfile.load_sources), some pages a child:
    kept here until then, for _stand_in leaves an empty one in their place."""

    def __init__(self, decode, log, mp):
        self.decode, self.log, self.mp, self.paths, self.bytes = decode, log, mp, [], 0
        self.dir = tempfile.mkdtemp(prefix="sources-")   # (in the task's own folder in memory: pipeline.MemFolder)

    def add(self, root, p):
        name = next(n for n in os.listdir(os.path.join(root, "src")) if os.path.splitext(n)[0] == p)
        path = shutil.copyfile(os.path.join(root, "src", name), os.path.join(self.dir, name))
        self.paths.append(path)
        self.bytes += os.path.getsize(path)
        if self.bytes >= LOAD_BYTES or len(self.paths) >= pageimport.MEASURE_PAGES:
            self.look()

    def look(self):
        projfile.load_sources(self.paths, self.dir, self.mp, self.decode, self.log)
        for path in self.paths:
            os.remove(path)
        self.paths, self.bytes = [], 0


def _bundle(cs, root, entries, obj, size, sealed):
    """One page's bundle opened and cut into its entries' files, each one's sha256 as the file's list says."""
    data = memoryview(crypt.decrypt_bytes(cs.ck, sealed, cs.job, obj))
    if len(data) != size:
        raise projfile._Bad("a bundle's length")
    at = 0
    for _, place, n, sha in entries:
        part = data[at:at + n]
        at += n
        if hashlib.sha256(part).hexdigest() != sha:
            raise projfile._Bad("an entry's content")
        path = os.path.join(root, *place.split("/"))
        os.makedirs(os.path.dirname(path), exist_ok=True)
        with open(path, "xb") as f:
            f.write(part)


def _page(run, sess, job, p, got, used, art_on, mp, names, decode, clock):
    """One checked page made this service's: {"run": it still needs a run (nothing of it waits for a quote), "cut": older
    undo steps ended}; its place in the billing record made."""
    from deploy import pipeline as pl
    root = run.root
    at = lambda *a: os.path.join(root, *a)   # noqa: E731
    for d, start in (("draw", p + "."), (os.path.join("hist", p), None)):   # the browser's part
        for n in os.listdir(at(d)) if os.path.isdir(at(d)) else []:
            if n.startswith(start) if start else re.match(r"[a-z0-9]+\.draw\.", n):
                os.remove(at(d, n))
    src = next(n for n in os.listdir(at("src")) if os.path.splitext(n)[0] == p)
    download.settle([at("src", src)], None, mp, decode, sess.jobs.log)
    c = _look(root, job, p, art_on)
    read, whole = c["read"], c["whole"]
    if c["drawn"] and got["layout"] is not None and not whole:   # a picture that does not show the page as its files are
        for n in (".png", "_fit.json", "_left.json", "_facts.json"):
            if os.path.isfile(at("out", p + n)):
                os.remove(at("out", p + n))
    if got["trans"] is not None:
        _asks(at("trans", p + ".json"), got["layout"], got["trans"], job["options"], whole)
    h = history.History(root, drawings=False, names=names)
    cut, keys, was = _steps(h, p, got["index"], read, whole, job, art_on, clock)
    if whole:
        h.ensure_base(p)   # (a page without a history, or whose history was not its own)
    if read:
        r = run.box.page(p)
        c = pl._box_page(root, job, p, art_on)
        fx = []
        if whole:
            shown = c["hl"] + [k for k in c["ak"] if isinstance(k, str) and k not in c["hl"]]
            n = max(used, min(pl.BOX_FREE_ADD, len(c["hl"])))
            fx = shown[:n] + [secrets.token_hex(6) for _ in range(n - len(shown[:n]))]
            r["ds"] = c["slet"]
            r["lx"] = []
        elif was:   # (it waits for its quote, a finished page one ↶ away: the places that one used, no box of this one in them)
            fx = [secrets.token_hex(6) for _ in range(max(used, min(pl.BOX_FREE_ADD, len(was["hl"]))))]
            r["lx"], r["rr"] = [], []
        elif used:
            fx = [secrets.token_hex(6) for _ in range(used)]
        if fx:
            r["fx"] = fx
        r["op"] = [k for k in dict.fromkeys((c["bk"] if whole else []) + keys) if k not in fx]
        if not whole:   # (its added boxes are lettered by the run that finishes it: free while the day has pages, else in the quote)
            run.box.give(p, min(c["hand"], pl.BOX_FREE_ADD - len(fx)))
        run.box.dirty = True
    return {"run": not (os.path.isfile(at("out", p + ".png")) or (read and c["of"] > 0)), "cut": cut}


def _look(root, job, p, art_on):
    """The page as its files under `root` are: pipeline._box_page's counts, with `read` = read to its end (nothing left for the
    translator model to read), and "whole": nothing of it is left to do; "asked": lines marked to be translated again;
    "text": its lines as a snapshot of the history holds them."""
    from deploy import pipeline as pl
    c = pl._box_page(root, job, p, art_on)
    lay = history._read_json(os.path.join(root, "layout", p + ".json"))
    c["read"] = c["read"] and not (lay.get("ocr_pending") or translate.doubt_blocks(lay) or translate.found_blocks(lay))
    c["whole"] = c["read"] and c["tr"] and c["drawn"]
    tr = (history._read_json(os.path.join(root, "trans", p + ".json")) or {}).get("units") or {}
    c["asked"] = any(isinstance(e, dict) and e.get("redo") for e in tr.values())
    c["text"] = history.History(root, drawings=False).text_state(p)
    return c


def _asks(path, lay, trans, opts, whole):
    """The lines' marks for the translator: none on a finished page (a mark would letter it again at ▶ Continue); on any
    other one every text box without a translation is asked for (a page that waited for a person's or an agent's words)."""
    from deploy import pipeline as pl
    was = json.dumps(trans, sort_keys=True)
    if whole:
        trans = history.strip_marks(trans)
    else:
        for u in lay["units"]:
            e = trans["units"].get(str(u["id"]))
            if e is not None and (u.get("src") or "").strip() and not translate.strip_tag(translate.tr_of(e)).strip() \
                    and pl._text_box(u, e, {}, opts, translate):
                e["redo"] = True
    if json.dumps(trans, sort_keys=True) != was:
        history._write_json(path, trans, indent=1)


# ---------------------------------------------------------------- the page's undo history
def _steps(h, p, idx, read, whole, job, art_on, clock):
    """The page's history as this service keeps it: the text and hide / show steps under their own ids (the drawing steps
    are the browser's), the saved pages' contents under this project's names, and only the steps whose saved page puts
    the page back exactly, and as a finished one (_state): ▶ Continue finds nothing to do on it. The one page not finished
    that may stand in it is the page a 🈂 / 🔎 left waiting for its quote (`wait`, CONTRACT §2.7), the newest text: as the page is
    now (`read`, not `whole`), or one ↷ away. -> (were steps left out?, the keys (pipeline._line_key) of the text boxes in
    every finished page its history can put back: they came with the file, so none of them is new to the page, the finished
    page the waiting one was: its _look, or None)."""
    folder = os.path.join(h.dir, "hist", p)
    if idx is None:
        return False, [], None
    steps = [{**s, "parts": [x for x in s["parts"] if x != "draw"]} for s in idx["steps"]]
    cursor = sum(1 for s in steps[:idx["cursor"]] if s["parts"])
    steps = [s for s in steps if s["parts"]]
    base = {**idx["base"], "parts": [x for x in idx["base"]["parts"] if x == "text"]}
    texts = [k for k, s in enumerate(steps) if s["parts"] == ["text"]]
    waits = texts[-1] if texts and base["parts"] and steps[texts[-1]].get("wait") else None
    here = waits if waits is not None and waits < cursor and read and not whole else None   # (it waits now)

    def none():   # lettered at the next run, or not this page's: its history starts from the page as it is then
        shutil.rmtree(folder, ignore_errors=True)
        os.remove(h.index_path(p))
        return bool(texts), [], None

    if not whole and here is None and (texts or base["parts"]):
        return none()
    for n in os.listdir(folder) if os.path.isdir(folder) else []:
        if history.BLOB_RE.match(n):
            sha, ext = os.path.splitext(n)
            os.replace(os.path.join(folder, n), h._blob(p, sha, "x" + ext))
    idx = {"v": idx["v"], "seq": idx["seq"], "base": base, "steps": steps, "cursor": cursor}   # (no other key: History.stamp's)
    h._save(p, idx)
    if not whole and here is None:
        return False, [], None
    if whole:
        h.ensure_base(p)
    idx = h.index(p)
    steps, keys, seen = idx["steps"], [], {}
    files = {n: h._box_at(p, n) for n in history.BOX_NAMES}
    now = {n: h._box_sum(files[n]) for n in history.BOX_NAMES}

    def reach(todo, back):
        """How many of `todo` (their places in the list) in a row their records undo / redo from the page as it is now."""
        frm, to = ("post", "pre") if back else ("pre", "post")
        state, at, k, blobs = now, files, 0, {}
        for i in todo:
            clock.look()
            s = steps[i]
            if s["parts"] != [history.HIDE]:
                rec = h._box_rec(p, s)
                if rec is None or rec["v"] != 2 or rec[frm] != state:
                    break
                blobs.update(rec["size"])
                if sum(blobs.values()) > history.REC_BYTES:
                    break
                state = rec[to]
                at = {n: at[n] if rec["pre"][n] == rec["post"][n] else state[n] and h._blob(p, state[n], n) for n in at}
                c = _state(h, p, at, state, job, art_on)
                sid = h._in_force(p, idx, "text", i if back else i + 1)
                if not sid or history._read_json(h.snap(p, sid, "text.json")) != c["text"]:
                    break   # (its lines are not the list's: another ↶ / ↷ would have to letter the page again)
                if c["whole"] and not c["asked"]:
                    seen.setdefault(i, c)
                    keys.extend(c["bk"])
                elif not (i == waits and not back and c["read"] and not c["drawn"]):
                    break
            k += 1
        return k

    back = reach(range(cursor - 1, -1, -1), True)
    if here is not None and here not in seen:
        return none()
    ahead = reach(range(cursor, len(steps)), False)
    gone = [s for s in steps[:cursor - back] + steps[cursor + ahead:] if s["parts"] == ["text"]]
    if here is None and waits is not None and cursor <= waits < cursor + ahead and waits not in seen:
        here = waits
    for i, s in enumerate(steps):
        if i != here and s.pop("wait", None):   # (its page is a finished one: a step like any other)
            rec = {k: v for k, v in (h._box_rec(p, s) or {}).items() if k != "whole"}
            if rec:
                history._write_json(h.snap(p, s["id"], history.BOX_REC), {**rec, "size": {x: rec["size"][x] for x in h._rec_blobs(rec)}})
    for s in steps[cursor + ahead:]:
        h._drop_files(p, s["id"])
    del idx["steps"][cursor + ahead:]
    for _ in range(cursor - back):
        h._fold(p, idx)
    h._save(p, idx)
    if h.text_in_force(p) != h.text_state(p):   # a history that is not this page's: it starts from the page as it is
        gone += [s for s in idx["steps"] if s["parts"] == ["text"]]
        none()
        return bool(gone), [], None
    h._rec_gc(p)
    return bool(gone), list(dict.fromkeys(keys)), None if whole else seen[here]


def _state(h, p, files, sums, job, art_on):
    """A saved page (`files`: each of history.BOX_NAMES, the file that has its content or None) as _look finds it."""
    work = os.path.join(h.dir, "hist", p, "state.tmp")
    try:
        for n, d, rest in history.BOX_FILES:
            if sums[n]:
                os.makedirs(os.path.join(work, d), exist_ok=True)
                os.link(files[n], os.path.join(work, d, p + rest))
        return _look(work, job, p, art_on)
    finally:
        shutil.rmtree(work, ignore_errors=True)


def _rels(root, p):
    """The page's files."""
    from deploy import pipeline as pl
    rels = [f"{d}/{n}" for d in sorted(os.listdir(root)) if os.path.isdir(os.path.join(root, d)) and d != "hist"
            for n in sorted(os.listdir(os.path.join(root, d))) if pl._page_of(f"{d}/{n}") == p]
    folder = os.path.join(root, "hist", p)
    rels += [f"hist/{p}/{n}" for n in (sorted(os.listdir(folder)) if os.path.isdir(folder) else [])]
    return rels + ([f"hist/{p}.json"] if os.path.isfile(folder + ".json") else [])


def _stand_in(run, rels):
    """An empty stand-in for each picture among a stored page's files (as a pull that did not fetch it leaves one)."""
    from deploy import pipeline as pl
    for rel in rels:
        path = os.path.join(run.root, *rel.split("/"))
        st = os.stat(path)
        if pl._heavy(rel) and st.st_size:
            with open(path, "wb"):
                pass
            os.utime(path, ns=(st.st_mtime_ns, st.st_mtime_ns))
            run.standins[rel] = st.st_size + crypt.HEADER + crypt.TAG
            now = os.stat(path)
            run.sent[rel] = (now.st_size, now.st_mtime_ns)
