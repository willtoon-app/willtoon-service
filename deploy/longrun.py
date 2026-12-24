# SPDX-License-Identifier: AGPL-3.0-only
"""Projects of more than 200 pages, in one run of the hosted job (docs/CONTRACT.md §5.2 "Long runs"). pipeline.work() does
nothing of this unless it is handed a `Long` (modal_app: the deploy's switch). A run of hours meets what one of minutes
hardly ever does: its container is taken away, dies or hangs. So a long run

- saves what it has made page by page while it works (Saver): the store always holds a page as the project folder had it
  at one moment, and a job.json that tells of no more than the pages beside it do;
- has a sign of life of its own from its first status to its end (Watch), and ends itself when it takes longer than its
  pages explain, brings nothing new for 40 minutes, or can't reach the store for 25;
- is left open when its container is taken away (Watch.leave): the finished pictures, their count and what else fits
  into the seconds that are left go to the store, no end is written, and the same task, started again, goes on;
- is repeated once in its container after a fault of ours (pipeline._run_long), and ends as failed at the third start in
  a row that finds nothing new in the store (Starts).

Plain Python, no Modal import; the numbers are `Long`'s, so that the tests can make them small."""
import json
import math
import os
import shutil
import signal
import threading
import time

from deploy import r2sync


class Long:
    """The numbers of long runs, in seconds and pages. One of these handed to pipeline.work() is the switch."""
    small = 200             # up to so many pages a run is as it always was, but for its own end (end_after)
    sign = 600.0            # a sign of life after so long without a status
    save = 600.0            # what is new of the pages goes to the store after so long (and after each stage)
    save_most = 30.0        # ... for so long at a time: the progress is told in between
    still = 2400.0          # no new page and no new stage for so long: the run hangs
    mute = 1500.0           # no status accepted for so long: the run ends (the Worker settles it at 30 minutes)
    lease = 1680.0          # ... and from then on it writes nothing at all: a newer task may be at work
    base, page, least = 1800.0, 24.0, 3600.0   # its own end: 30 minutes and 24 seconds a page, never under an hour
    most = 4 * 3600.0 - 600.0                  # ... and before the container's own limit (modal_app TIMEOUT)
    grace = 300.0           # a run told to stop has so long until it is interrupted
    leave = 15.0            # the container is taken away: so long for saving (30 seconds are left in all)
    again_age = 1500.0      # a task started again late goes on only from a sign of life younger than this ...
    again_last = 6 * 3600.0   # ... and never so long after it arrived
    starts = 3              # the start that finds nothing new for the third time in a row ends the run
    details = 40            # how often a run sends the page data at most
    tick = 5.0

    def __init__(self, **numbers):
        for k, v in numbers.items():
            if not hasattr(Long, k):
                raise ValueError("no such number: " + k)
            setattr(self, k, v)

    def end_after(self, pages, whole):
        """The seconds a task may take: `pages` = the project's (0 or None: not known yet, as many as a small project may
        have); whole = a start or a ▶ Continue, any other task gets the least."""
        if not whole:
            return min(self.least, self.most)
        return min(self.most, max(self.least, self.base + self.page * (pages or self.small)))

    def goes_on(self, mine, its, status0, now=None):
        """May this task (`mine`), started again long after it arrived, go on? Only from its own open status (`its`: that
        status's task), of a project of more than `small` pages, with a sign of life not older than `again_age`: the
        Worker has not settled it then. The arrival is held against the clock of this container, the sign as well."""
        now = time.time() if now is None else now
        if not mine or not its or its["m"] != mine["m"] or not isinstance(status0, dict) or status0.get("open") != 1:
            return False
        n, at = status0.get("n_pages"), status0.get("updated")
        return type(n) is int and n > self.small and type(at) in (int, float) \
            and now - at < self.again_age and now - mine["at"] < self.again_last


def read_json(path):
    try:
        with open(path, encoding="utf-8") as f:
            return json.load(f)
    except (OSError, ValueError):
        return None


# ---------------------------------------------------------------- the starts
MADE = ("masks", "finder", "layout", "clean", "trans", "out")   # the folders of what a run makes of its pages


def made(rels, job):
    """How far a project is, as one number: its pages, the files made of them, and the stages its job.json tells of."""
    t = job.get("timings") if isinstance(job, dict) else None
    return sum(1 for r in rels if r.split("/")[0] in ("src",) + MADE) + (len(t) if isinstance(t, dict) else 0)


class Starts:
    """The starts of one long run in a row that brought nothing new: status.json `again` {"n": this start among them,
    "got": how far the project was (made)}. The count is written with a start's first status, before it fetches
    anything: a container that dies writes nothing more."""

    def __init__(self, long, status0, own):
        """own: the status is this very task's, cut off."""
        was = status0.get("again") if own else None
        try:
            r2sync.check_starts({"again": was})
        except ValueError:
            was = {"n": 1, "got": 0} if own else {"n": 0, "got": 0}
        self.long, self.now = long, {"n": min(was["n"] + 1, r2sync.START_MAX), "got": was["got"]}

    def found(self, got):
        """What the store had at this start -> may the run go on?"""
        if got > self.now["got"]:
            self.now = {"n": 1, "got": got}
        return self.now["n"] < self.long.starts


# ---------------------------------------------------------------- a strip that was being cut
def old_cut(root, job):
    """What is src/ of a strip whose container died before `strip_half` was written for every strip? Its job.json could say
    `strip_cut` while src/ had the pictures as they came, or some of them under the pieces. Such a project has no src_orig/:
    those went after all of src/. Nor has one opened from a project file (`opened`), which is whole. Told by the pictures'
    sizes (headers only): the strip's height is known. A finished project, and one whose pages have steps, stays as it is:
    a page may have been deleted, and lines typed. -> "" (whole), "came" (as they came), "lost" (a mixture)"""
    from transapp import strips   # noqa: PLC0415
    cut, names = job.get("strip_cut"), lambda d: os.listdir(os.path.join(root, d)) if os.path.isdir(os.path.join(root, d)) else []
    if not isinstance(cut, dict) or isinstance(job.get("opened"), dict) or job.get("state") == "done" or names("src_orig") \
            or any(n.endswith(".json") for n in names("hist")):   # (a step's snapshots, hist/<page>/, go with the pages)
        return ""
    try:
        names = strips.picture_names(os.path.join(root, "src"))
        sizes = strips._sizes(os.path.join(root, "src"), names, 1e6)
        width, height, n = int(cut["width"]), int(cut["height"]), int(cut["from"])
        # (a piece the size line made smaller gives its height back to a pixel or two)
        off = abs(sum(strips._scaled_height(w, h, width) for w, h in sizes) - height) - sum(width / w + 1 for w, _ in sizes if w != width and len(names) != n)
        if off > 0:
            return "lost"
        return "came" if len(names) == n != int(cut["pieces"]) else ""
    except (strips.Refused, OSError, KeyError, TypeError, ValueError):
        return "lost"


def mend_strip(run):
    """After the pull: a strip whose pieces were on their way into the store when its container went (Saver.strip: job.json
    `strip_half`). The pictures as they came become its pages again, in the folder and in the store, and the run cuts them
    anew. 1 = src/ is still as it came; 2 = src_orig/ is whole and src/ may be a mixture. Whatever stops this, the
    next task does it again. One from before (old_cut) is the same as 1, or lost: then only its uploads have it whole.
    -> "" (none), "mended" or "lost" """
    at = os.path.join(run.root, "job.json")
    job = read_json(at)
    if not isinstance(job, dict):
        return ""
    src, keep = os.path.join(run.root, "src"), os.path.join(run.root, "src_orig")
    if "strip_half" not in job:
        was = old_cut(run.root, job)
        if was != "came":
            return was
        if any(r.startswith("layout/") for r in run.base):   # (a task since then took them for its pages: what it made of them goes)
            drop(run, [r for r in run.base if r.split("/")[0] in MADE])
        job.pop("finder_todo", None)
    half = job.pop("strip_half", 1)
    job.pop("strip_cut", None)
    if half == 2:
        shutil.rmtree(src)
        os.rename(keep, src)
        put_pages(run)
        run.cs.put_sealed_json("job.json", {**job, "strip_half": 1})
    else:
        shutil.rmtree(keep, ignore_errors=True)
    run.take_away(sorted(r for r in {*list(run.base), *list(run.sent)} if r.startswith("src_orig/") and run.present(r)))
    with open(at + ".tmp", "w", encoding="utf-8") as f:
        json.dump(job, f, ensure_ascii=False)
    os.replace(at + ".tmp", at)
    run.push(["job.json"])
    return "mended"


def drop(run, rels):
    """These files go, from the store and from the folder; a page's picture last."""
    for src in (False, True):
        for r in run.take_away(sorted(r for r in rels if r.startswith("src/") == src and run.present(r))):
            try:
                os.remove(os.path.join(run.root, r))
            except FileNotFoundError:
                pass


def put_pages(run):
    """The store's src/ as the folder's: the pictures it lacks, then those it has too many go."""
    mine = {"src/" + n for n in os.listdir(os.path.join(run.root, "src"))}
    run.push(sorted(r for r in mine if not run.stored(r)))
    run.take_away(sorted(r for r in {*list(run.base), *list(run.sent)} if r.startswith("src/") and run.present(r) and r not in mine))


# ---------------------------------------------------------------- the pages, saved while the run works
def chain(rel):
    """A page's file -> its place in the order the core writes them (None: not one of these): the picture, the masks, the
    finder's record, the reading, the erase report and picture, the lines, the lettered page, its reports."""
    d, _, name = rel.partition("/")
    if "/" in name or name.endswith((".tmp", ".ahead.json")):
        return None
    if d == "clean":
        return 5 if name.endswith(".png") else 4
    if d == "out":
        return 7 if name.endswith(".png") and "_" not in name else 8
    return {"src": 0, "masks": 1, "finder": 2, "layout": 3, "trans": 6}.get(d)


CHAIN_DIRS = ("src", "masks", "finder", "layout", "clean", "trans", "out")


class Saver:
    """What a long run has made, into the store page by page while it works.

    A page goes in the order its files were made (chain). Where the store has an earlier version of one of them, everything
    made from it goes from the store first, the last one first, never the page's own picture; then the new ones follow.
    So whatever stops it, the store has the first files of a page as the folder had them at one moment, which is what the
    core goes on from. A page whose lettered picture is in the store, or that has a history (a page of an earlier task),
    is left to the end of the task, as in every run.

    job.json goes after what it tells of: it no longer names a page for the text finder (`finder_todo`) only once
    that page's reading is there as the finder left it, and it names one before a reading of it is there; it says
    that a strip is cut once the pieces are its pages (strip). That part alone every start and ▶ Continue has, with long
    runs or without (pipeline: run.strips)."""

    def __init__(self, run, long):
        self.run, self.long = run, long
        self.lock = threading.RLock()
        self.halt = False       # the pages on their way are the last ones (the end of the run takes over)
        self.todo = set()       # the store's job.json: pages for the text finder ...
        self.cut = False        # ... and the strip is cut
        self.half = 0           # ... or half in the store (strip: job.json `strip_half`)
        self.at = time.monotonic()
        self.stage = None       # what the last round saw of the stages (_stage)
        self.more = False       # the last round did not get through
        self.owed = False       # job.json waits for pages
        self.wait_to = 0.0      # a round that failed is made again after a while

    def _job(self):
        job = read_json(os.path.join(self.run.root, "job.json")) if self.run.root else None
        return job if isinstance(job, dict) else {}

    @staticmethod
    def _todo(job):
        return {p for p in job.get("finder_todo") or [] if isinstance(p, str)}

    def begin(self):
        """The store has the folder's job.json: what the run starts from."""
        job = self._job()
        self.todo, self.cut, self.stage, self.at = self._todo(job), bool(job.get("strip_cut")), self._stage(job), time.monotonic()

    def _stage(self, job):
        return json.dumps(job.get("timings"), sort_keys=True), bool(self._todo(job))

    def due(self):
        """Is there something to save now: a round not finished, a stage over, or `save` seconds since the last one?"""
        now = time.monotonic()
        return now >= self.wait_to and (self.more or self.owed or now - self.at >= self.long.save or self._stage(self._job()) != self.stage)

    # -------------------------------------------------- job.json
    def _put_job(self, job, sig=None, **more):
        self.run.cs.put_sealed_json("job.json", {**job, **more})
        # (another content than the file's: the end sends the file)
        self.run.sent["job.json"] = sig if sig and not more else (-1, 0)
        self.todo, self.cut, self.half = self._todo(job), bool(job.get("strip_cut")), more.get("strip_half", 0)

    def job(self, until=None):
        """job.json into the store, unless it is at rest or ended (the end of the task writes that one), or tells of more
        than the store has (then the older one stays until the pages are there). -> does the store have it?"""
        with self.lock:
            at = os.path.join(self.run.root, "job.json")
            try:
                st = os.stat(at)
                with open(at, encoding="utf-8") as f:
                    job = json.load(f)
            except (OSError, ValueError):
                return False
            sig = (st.st_size, st.st_mtime_ns)
            if self.run.sent.get("job.json") == sig:
                return True
            if not self._works(job) or self.cutting():
                return False
            gone = self.todo - self._todo(job)
            self.owed = bool(gone) and not self.pages(sorted(gone), time.monotonic() + self.long.save_most if until is None else until) >= gone
            if self.owed:
                return False
            self._put_job(job, sig)
            return True

    @staticmethod
    def _works(job):
        from deploy import pipeline   # noqa: PLC0415 (it imports this module)
        return job.get("state") in pipeline.STATES_ACTIVE

    def told(self, job, pages=True):
        """job.json as an end writes it although not every page got into the store (pipeline._fail): what the store's one
        said of the pages that are missing stays said. pages: this saver saves them (a long run)."""
        if self.half:
            job["strip_half"] = self.half
        if self.half or not self.cut:
            job.pop("strip_cut", None)
        if not pages:
            return job
        left = {p for p in self.todo - self._todo(job) if not self._whole(p)}
        if left:
            job["finder_todo"] = sorted(left | self._todo(job))
        return job

    # -------------------------------------------------- one page
    def _here(self, p, names):
        """{rel: (size, mtime_ns)} of page p's files in the folder, of those `names` lists."""
        out = {}
        for rel in names.get(p, ()):
            try:
                st = os.stat(os.path.join(self.run.root, rel))
            except OSError:
                continue
            out[rel] = (st.st_size, st.st_mtime_ns)
        return out

    def _names(self):
        """({page: its files in the folder}, {page: its files in the store}) of the files `chain` names."""
        from deploy import pipeline   # noqa: PLC0415
        here, there = {}, {}
        for d in CHAIN_DIRS:
            try:
                found = os.listdir(os.path.join(self.run.root, d))
            except OSError:
                continue
            for n in found:
                if chain(d + "/" + n) is not None:
                    here.setdefault(pipeline._page_line(d + "/" + n), []).append(d + "/" + n)
        for rel in {*list(self.run.base), *list(self.run.sent)}:
            if chain(rel) is not None and self.run.present(rel):
                there.setdefault(pipeline._page_line(rel), []).append(rel)
        return here, there

    def _left(self, p):
        """Is page p left to the end of the task: its picture in the store, or a history of its own there? (The folder has one
        of every page as soon as this run is over: the core's Jobs._hist_after_run.)"""
        return self.run.present("out/" + p + ".png") or self.run.present("hist/" + p + ".json")

    def _open(self, p, here, there):
        """Page p's files from the first one on that the store lacks or has otherwise, in order; [] = the store has it."""
        now = self._here(p, here)
        rels = sorted({*now, *(r for r in there.get(p, ()) if not r.startswith("src/"))}, key=lambda r: (chain(r), r))
        for i, rel in enumerate(rels):
            if rel not in now or not (self.run.present(rel) and self.run.stored(rel)):
                return rels[i:], now
        return [], now

    def _whole(self, p):
        return self._left(p) or not self._open(p, *self._names())[0]

    def _page(self, p, here, there, until):
        """Page p into the store. -> is it there as the folder has it?"""
        run = self.run
        if self._left(p):
            pic = "out/" + p + ".png"
            now = self._here(p, here)
            if pic in run.sent and run.sent[pic] == now.get(pic):   # (this run's: its reports come after it)
                for rel in sorted(now):
                    if chain(rel) == 8 and not run.stored(rel):
                        self._put(rel, self._read(rel), now[rel])
            return True
        rels, now = self._open(p, here, there)
        if not rels:
            return True
        send = [r for r in rels if r in now]
        try:
            data = {r: self._read(r) for r in send}
        except OSError:
            return False
        if self._here(p, here) != now:
            return False        # (being written: the next round has it. A file that came meanwhile is the next round's too)
        if p not in self.todo and p in self._todo(self._job()):
            return False        # (read for the text finder, and the store's job.json does not say so yet)
        if self.cutting():
            return False        # (cut since this round began: its pieces may be in place already, and strip() sends those)
        first = rels[0]
        run.take_away([r for r in reversed(rels) if run.present(r) and not (r == first and r in now) and chain(r) != 0])
        for r in send:
            if self._stop(until):
                return False
            self._put(r, data.pop(r), now[r])
        return True

    def _read(self, rel):
        with open(os.path.join(self.run.root, rel), "rb") as f:
            return f.read()

    def _put(self, rel, data, sig):
        self.run.cs.put_sealed(rel, data)
        self.run.sent[rel] = sig

    def _stop(self, until):
        return self.halt or (until is not None and time.monotonic() >= until)

    # -------------------------------------------------- pages, side by side
    def pages(self, names=None, until=None):
        """These pages (None: all) into the store, side by side, each one's files in their order; none is begun after
        `until` or once told to halt. -> the ones that are there as the folder has them."""
        done = set()
        with self.lock:
            here, there = self._names()
            todo = [p for p in (sorted(here) if names is None else names) if p in here]
            largest = 0
            for p in todo:
                if not self._left(p):
                    rels, now = self._open(p, here, there)
                    largest = max(largest, sum(now[r][0] for r in rels if r in now))

            def one(p):
                if not self._stop(until) and self._page(p, here, there, until):
                    done.add(p)

            r2sync.abreast(todo, one, lambda p: p, largest)
        return done | {p for p in names or () if p not in here}

    def save(self, until=None):
        """One round over all pages. -> did it get through (pages being written just now are the next round's)?"""
        with self.lock:
            stage, self.wait_to = self._stage(self._job()), time.monotonic() + self.long.save / 20
            self.job(until)
            self.pages(until=until)
            self.wait_to, self.more = 0.0, self._stop(until)
            if not self.more:
                self.stage, self.at = stage, time.monotonic()
            return not self.more

    # -------------------------------------------------- a strip, cut
    def cutting(self):
        """Is the strip cut in the folder and not yet in the store (or on its way there)?"""
        return not self.cut and bool(self._job().get("strip_cut"))

    def strip(self):
        """The pieces of a strip become the store's pages. They have other names than the pictures they were cut from, or the
        same ones for something else, and the store can't swap two folders at once: job.json says in between what is there
        (`strip_half`, mend_strip), and never that the project is at rest. -> may anything else go?"""
        with self.lock:
            if not self.cutting():
                return True
            run, root = self.run, self.run.root
            if os.path.isdir(os.path.join(root, "src_cut")):
                return False    # (not in place yet)
            job = self._job()
            if not self._works(job):
                job["state"] = "reading"
            was = {k: v for k, v in job.items() if k not in ("strip_cut", "finder_todo")}
            if self.half < 2:    # (a write that failed: from where it was)
                self._put_job(was, strip_half=1)
                run.push(sorted(r for r in ("src_orig/" + n for n in os.listdir(os.path.join(root, "src_orig"))) if not run.stored(r)))
                self._put_job(was, strip_half=2)
            put_pages(run)
            self._put_job(job)   # (read a while ago: the file itself goes with the next write)
            return True

    def strip_end(self):
        """strip() once the run is over: a cut whose renames were broken off is put in place first."""
        from transapp import strips   # noqa: PLC0415
        at = lambda d: os.path.join(self.run.root, d)   # noqa: E731
        with self.lock:
            if self.cutting():
                strips.put_in_place(at("src"), at("src_orig"), at("src_cut"))
                self.strip()

    def all(self):
        """Every page, before the end of the task sends the rest (pipeline._Run.push_files)."""
        with self.lock:
            self.halt = False
            self.strip_end()
            job = self._job()
            if self._todo(job) - self.todo and not self.half:
                self._put_job(job)
            self.pages()


# ---------------------------------------------------------------- the watch
class Watch(threading.Thread):
    """Beside one task from its first status to its end: the signs of life, the ends a run gives itself, and what happens
    when its container is taken away."""

    def __init__(self, run, long, t0, say):
        super().__init__(daemon=True)
        self.run_, self.long, self.say, self.t0 = run, long, say, t0
        self.sess = self.prog = None
        self.phase = "run"      # "send": the core is through, the last files go; "end": an end is being written
        self.why = ""           # the run ends itself: "time", "still" or "mute"
        self.why_at = self.hit_at = 0.0
        self.own = False        # ... and had to interrupt itself
        self.noted = 0.0        # when the container was told that it goes (_signal)
        self.left = None        # an Event once the leaving has begun: set when it is through
        self.off = False
        self.tried = time.monotonic()
        self.seen, self.seen_at = None, time.monotonic()
        self.main = threading.current_thread()
        self.before = None
        self.hooked = False
        if self.main is threading.main_thread():
            self.before = signal.getsignal(signal.SIGINT)
            signal.signal(signal.SIGINT, self._signal)
            self.hooked = True
        self.start()

    # -------------------------------------------------- the signal (the main thread, between two steps of it)
    def _signal(self, num, frame):
        """Modal sends SIGINT to a container it takes away and ends it 30 seconds later (a task that a person cancels gets
        another signal). Only noted here, no lock taken; then whatever stood here before."""
        if self.hit_at and not self.noted and not self.own:
            self.own = True         # (this run's own, _end)
        elif not self.noted:
            self.noted = time.monotonic()
        if callable(self.before):
            return self.before(num, frame)
        raise KeyboardInterrupt

    def leaves(self):
        """Is the run to be left open now? Only a start or a ▶ Continue of a long run that has not ended by itself."""
        return bool(self.noted) and not self.why and self.phase != "end" and not self.run_.over and self.run_.long_run()

    # -------------------------------------------------- the thread
    def run(self):
        r2sync.ask_once()
        last = 0.0
        while not self.off:
            time.sleep(min(0.2, self.long.tick))
            if self.noted and self.leaves():
                if self.left is None:
                    self.left = threading.Event()
                    try:
                        self.leave()
                    except Exception as e:   # noqa: BLE001
                        self.say(f"leaving the run open: a write failed ({e.__class__.__name__})")
                    finally:
                        self.left.set()
                return
            if time.monotonic() - last < self.long.tick:
                continue
            last = time.monotonic()
            try:
                self.look(last)
            except Exception as e:   # noqa: BLE001 (the next look is a new one)
                self.say(f"the watch: {e.__class__.__name__}")

    def look(self, now):
        run, long = self.run_, self.long
        ok = run.status_ok
        # a sign of life, also while it fetches (how large the project is may not be known then), opens an archive or
        # sends its last files; a small project's as ever once its pages are there. Not for ever where the run can't be ended
        if ok is not None and now - ok >= long.sign and now - self.tried >= long.sign / 10 \
                and (run.large() or run.full and not run.pages_here()) and not (self.why and now - self.why_at > 3 * long.grace):
            self.tried = now
            try:
                run.sign()
            except Exception as e:   # noqa: BLE001 (tried again)
                self.say(f"a sign of life was not taken ({e.__class__.__name__})")
        if self.prog is not None and self.phase == "run" and run.saver is not None and run.long_run() and run.saver.due():
            self.prog.poke()
        if not self.why:
            self.why = self._why(now)
            if self.why:
                self.why_at = now
                self.say("the run ends itself: " + {"time": "it took longer than its pages explain", "still": "nothing new for too long",
                                                    "mute": "the store has taken no status for too long"}[self.why])
        if self.why and self.phase != "end":
            self._end(now)

    def _why(self, now):
        run, long = self.run_, self.long
        if self.phase == "end":
            return ""
        if self.phase == "run" and time.time() - self.t0 > long.end_after(run.pages_here(), run.full):
            return "time"
        if not run.long_run():
            return ""
        if run.status_ok is not None and now - run.status_ok > long.mute:
            return "mute"
        seen = self._mark()
        if seen != self.seen:
            self.seen, self.seen_at = seen, now
        return "still" if now - self.seen_at > long.still else ""

    def _mark(self):
        """What changes with every new page and every new stage, and with nothing else."""
        run, out = self.run_, []
        for d in ("src", "src_cut", "hist") + MADE:
            n = new = 0
            try:
                with os.scandir(os.path.join(run.root or "", d)) as it:
                    for e in it:
                        if not e.name.endswith(".tmp"):
                            n, new = n + 1, max(new, e.stat().st_mtime_ns)
            except OSError:
                pass
            out.append((n, new))
        job = read_json(os.path.join(run.root, "job.json")) if run.root else None
        job = job if isinstance(job, dict) else {}
        return out, job.get("state"), job.get("progress"), job.get("timings"), run.cs.gets, len(run.sent) + len(run.gone)

    def _end(self, now):
        """The run is told to stop, as a person's Stop tells it, until it does; one that does not is interrupted."""
        if self.sess is not None and self.phase == "run":
            try:
                self.sess.jobs.stop(self.run_.job)
            except Exception:   # noqa: BLE001 (no run to stop: the interrupt)
                pass
        if self.hooked and not self.off and now - max(self.why_at, self.hit_at) > self.long.grace:
            self.hit_at = now
            signal.pthread_kill(self.main.ident, signal.SIGINT)

    # -------------------------------------------------- the container goes
    def leave(self):
        """First the open status, which the next start and the Worker go by; then the finished pictures with their count
        in the record; then what else there is, for as long as there is time. No end anywhere."""
        run, until = self.run_, self.noted + self.long.leave
        if run.last_status is None or run.ended:
            return
        self.say("the container is taken away: the run is left open")
        try:
            run.sign()
        except Exception as e:   # noqa: BLE001 (the older one stands)
            self.say(f"a sign of life was not taken ({e.__class__.__name__})")
        if self.prog is not None and run.saver is not None:   # (else nothing is made yet)
            self.prog.halt(3.0)
            self.prog.flush_long(until, last=True)

    def wait(self, seconds):
        """The run came back with a fault: an interrupt that ended a process it needs may still be on its way here."""
        end = time.monotonic() + seconds
        while not self.noted and time.monotonic() < end:
            time.sleep(0.05)
        if self.noted and self.leaves():
            raise KeyboardInterrupt

    def left_open(self):
        """The end of work(): is this run left open? Waits for what is still being saved, and nothing is written after."""
        if not self.leaves():
            return False
        end = self.noted + self.long.leave
        while self.left is None and time.monotonic() < end:
            time.sleep(0.02)
        if self.left is not None:
            self.left.wait(max(0.0, end - time.monotonic()))
        self.run_.cs.shut = True
        return True

    def stop(self):
        self.off = True
        if self.hooked:
            self.hooked = False
            signal.signal(signal.SIGINT, self.before if self.before is not None else signal.SIG_DFL)
        if self is not threading.current_thread():
            self.join(timeout=5)


def share(pages, long):
    """How many finished pages make a new page data worth sending: a run sends it `details` times at most, the one with its
    first page and the one at its end among them."""
    return max(1, math.ceil(pages / max(1, long.details - 2)))
