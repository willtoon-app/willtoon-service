# SPDX-License-Identifier: AGPL-3.0-only
"""🤖 / ✍ Who translates in the hosted service's GPU job (deploy/pipeline.py: the sealed style note of a start, the sealed
lettering task `letter`, a changed style note, a who change `who_pages` and "Finish the rest" `finish` on a continue; the
clear who numbers of status.json; deploy/r2sync.py check_who), with a folder-backed store and the stand-ins
(tests/fake_worker, tests/fake_llm). The core's four calls of this part (Session.set_who / finish / style_note / letter)
are stand-ins here that note what they were called with and write the project's waiting counts: this test is about what
the job checks, passes on and lets out in the clear, not about the core's own work (its tests: test_jobs_who,
test_agent_lettering).
Checked: the field checks alone (shapes, limits, each field on the wrong action, the four fields in the clear:
plain_fields; the sentences name no value); a start with a sealed style note and options.who: the note joins the options
inside the job only; the waiting state and its numbers in status.json (who_n, bill, agent_done, me_done; codes and counts
only); the lettering task reaching the core's writer verbatim, lazily pulled, its refusals leaving the project waiting as
it was; an SVG lettering refused while the job has it switched off; a changed style note; this app's translator never
asked on a page that is not this app's (redo translate, a line's retranslate, a box left to the translator: bad_task
before the core or a model is called); a who change only with the Worker's clear numbers, and only when the sealed map
gives exactly those counts (checked before the project is fetched); "Finish the rest" only with its clear flag; a Mix
start; nothing typed in any clear task, status, answer or log line. Made-up pages and lines; no model, no GPU, no network.
Usage: <python> tests/test_deploy_letter.py"""
import copy
import json
import os
import sys
import time

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..")))
from tests.fake_llm import Check, FakeLLM, make_cfg, page_png, tmp_root  # noqa: E402
from transapp import headless  # noqa: E402
from deploy import crypt, pipeline, r2sync  # noqa: E402

check = Check()
root = tmp_root("deploy_lt_")
fake = FakeLLM().start()
os.environ.pop("FAKE_WORKER_DELAY", None)
os.environ.pop("FAKE_WORKER_FAIL", None)
B = "bucket"
LOG = []
quiet = lambda *a: None   # noqa: E731
PEM, PUB = crypt.make_pipeline_keys()
CKS = {}
MEM = os.path.join(root, "mem")
NOTE, NOTE2 = "made-up style note 37: keep it formal", "made-up second note 37"
TR_A, TR_B, SPEC_LINE = "made-up agent line 37", "made-up agent line 38", "made-up spec row 37"
CANARIES = (NOTE, NOTE2, TR_A, TR_B, SPEC_LINE, "who_pages", '"letter"', "style_note", '"finish"')
TRANSLATED = "page {page} is translated by this app already: tick its lines to let your AI agent redo them, or re-translate it"
CALLS = []      # (what, arguments) of the stand-in core calls, in order
NEW = []        # the options Session.new got beyond the core's own (who, style_note)
DONE = set()    # (job, page): a 🤖 / ✍ page whose lines are all in and lettered (the stand-in's memory)
FAIL = {}       # what -> a sentence the stand-in core refuses with (once)


class RecClient(r2sync.FolderClient):
    """The folder store, noting every write: (op, key)."""

    def __init__(self, path):
        super().__init__(path)
        self.log = []

    def put_object(self, Bucket, Key, Body, ContentType=None, **kw):
        self.log.append(("put", Key))
        return super().put_object(Bucket, Key, Body, ContentType, **kw)

    def delete_object(self, Bucket, Key):
        self.log.append(("del", Key))
        return super().delete_object(Bucket, Key)

    def get_object(self, Bucket, Key, **kw):
        self.log.append(("get", Key))
        return super().get_object(Bucket, Key, **kw)

    def keys(self, prefix=""):
        return [o["Key"] for o in self.list_objects_v2(Bucket=B, Prefix=prefix, MaxKeys=100000)["Contents"]]

    def raw(self, key):
        return super().get_object(Bucket=B, Key=key)["Body"].read()


client = RecClient(os.path.join(root, "store"))
store = (client, B)
cfg = make_cfg(os.path.join(root, "container"), fake.url)


class Refused(ValueError):
    """The core's LetterRefused, as the job sees it: a ValueError with .code."""

    def __init__(self, sentence, code):
        super().__init__(sentence)
        self.code = code


class WhoSession(headless.Session):
    """The real Session, with stand-ins for the core's who-translates part: options.who / style_note kept in job.json,
    a run that ends "awaiting" with counts while pages wait, and the four calls noted in CALLS."""

    def _rest(self, jid):
        job = self.jobs.read(jid)
        zero = {"pages": 0, "pages_done": 0, "lines": 0, "filled": 0, "lettered": 0}
        aw = {"agent": dict(zero), "me": dict(zero), "choose": 0}
        for p in self.jobs.pages(jid):
            k = pipeline._who_kind(job, p)
            if k == "choose":
                aw["choose"] += 1
            elif k != "app":
                aw[k]["pages"] += 1
                aw[k]["pages_done"] += (jid, p) in DONE
        waits = aw["choose"] or any(aw[k]["pages_done"] < aw[k]["pages"] for k in ("agent", "me"))
        self.jobs._set(jid, state="awaiting" if waits else "done", awaiting=aw if waits else None)
        return self.jobs.read(jid)

    def _refuse(self, what):
        if what in FAIL:
            said = FAIL.pop(what)
            if isinstance(said, tuple):   # the lettering writer's own refusal: a ValueError with a code
                raise Refused(*said)
            raise ValueError(said)

    def new(self, pages, options=None, title="", jid=None):
        o = dict(options or {})
        more = {k: o.pop(k) for k in ("who", "style_note") if k in o}
        NEW.append(dict(more))
        jid = super().new(pages, o, title, jid=jid)
        if more:
            job = self.jobs.read(jid)
            job["options"] = {**(job.get("options") or {}), **more}
            self.jobs._write(jid, job)
        return jid

    def run(self, jid):
        out = super().run(jid)
        return self._rest(jid) if out.get("state") == "done" and pipeline._who_project(self.jobs.read(jid)) else out

    def set_who(self, jid, pages=None, every=None):
        CALLS.append(("set_who", copy.deepcopy(pages), every))
        self._refuse("set_who")
        job = self.jobs.read(jid)
        self.jobs._set(jid, who_pages={**(job.get("who_pages") or {}), **pages})
        return {**self._rest(jid), "who": {"who_pages": "never handed on"}}

    def finish(self, jid):
        CALLS.append(("finish",))
        self._refuse("finish")
        job = self.jobs.read(jid)
        moved = {p: "app" for p in self.jobs.pages(jid) if pipeline._who_kind(job, p) == "agent" and (jid, p) not in DONE}
        self.jobs._set(jid, who_pages={**(job.get("who_pages") or {}), **moved})
        return {**self._rest(jid), "who": {"accepted": {}}}

    def style_note(self, jid, text):
        CALLS.append(("style_note", text))
        self._refuse("style_note")
        job = self.jobs.read(jid)
        job["options"] = {**(job.get("options") or {}), "style_note": text}
        self.jobs._write(jid, job)
        return text

    def letter(self, jid, pages, who="agent"):
        CALLS.append(("letter", copy.deepcopy(pages), who))
        self._refuse("letter")
        for p in pages:
            DONE.add((jid, p["page"]))
        return {**self._rest(jid), "letter": {"pages": len(pages), "lines": 0, "skipped": [], "clamped": [], "lettering": "never handed on"}}


def ojson(key):
    parts = key.split("/", 3)
    return json.loads(crypt.decrypt_bytes(CKS[parts[2]], client.raw(key), parts[2], parts[3]))


def task(user, job, action, fields=None, **extra):
    ck = CKS.setdefault(job, os.urandom(32))
    env = crypt.seal_task(PUB, ck, user, job, action, fields or {})
    out = {"user": user, "job": job, "action": action, "envelope": env, "arrived": int(time.time())}
    out.update(extra)
    return out


def session(cfg_t, user, on_event, log):
    return WhoSession(cfg_t, user=user, on_event=on_event, log=quiet)


class PlainSession(headless.Session):   # a core from before "who translates": none of the four calls (today's core has three)
    letter = set_who = finish = style_note = None


def plain_session(cfg_t, user, on_event, log):
    return PlainSession(cfg_t, user=user, on_event=on_event, log=quiet)


def run(tk, factory=session, cfg_run=None):
    n0 = len(client.log)
    del LOG[:]
    res = pipeline.work(tk, store, cfg_run or cfg, [PEM], session_factory=factory, throttle=0.2,
                        log=lambda *a: LOG.append(" ".join(map(str, a))), mem_dir=MEM, require_memory=False, build="abc123")
    return res, client.log[n0:]


def upload(user, job, n):
    ck = CKS.setdefault(job, os.urandom(32))
    man = {"v": 1, "title": "made-up project", "files": []}
    for i in range(1, n + 1):
        data, obj = page_png(label=str(i)), f"f{i:03d}"
        client.put_object(Bucket=B, Key=f"in/{user}/{job}/{obj}", Body=crypt.encrypt_bytes(ck, data, job, obj))
        man["files"].append({"obj": obj, "name": f"made-up page {i}.png", "size": len(data)})
    client.put_object(Bucket=B, Key=f"in/{user}/{job}/manifest", Body=crypt.encrypt_json(ck, man, job, "manifest"))


def status(ch):
    return json.loads(client.raw(ch + "status.json"))


def who_of(st):
    return {k: st.get(k) for k in r2sync.STATUS_WHO_KEYS}


def clear_text(tk, res, ch):
    """Everything of one task that is in the clear: the task without its envelope's sealed part, status.json, the
    answer, the job's log lines."""
    return json.dumps({k: v for k, v in tk.items() if k != "envelope"}) + json.dumps(status(ch)) + json.dumps(res) + "\n".join(LOG)


def refused_check(fields, code, action="edit", **kw):
    """check_fields alone: TaskError with that code, and the sentence repeats nothing that was sent."""
    try:
        pipeline.check_fields(action, fields, **kw)
    except pipeline.TaskError as e:
        return e.code == code and not any(c in str(e) for c in (NOTE, TR_A, TR_B, SPEC_LINE))
    return False


def task_refused(extra, code, action="continue"):
    try:
        pipeline.check_task(dict(task("u-1", "20261208-120000_x", action), **extra))
    except pipeline.TaskError as e:
        return e.code == code
    return False


SPEC = {"face": "comic", "fill": "#000000", "letter_height_px": 28, "lines": [SPEC_LINE, "made-up row two"]}
# (line 3: lettering null = the line's own lettering removed, this app letters it: kept as None, as the core takes it)
BODY = {"pages": [{"page": "002", "lines": [{"id": 1, "tr": TR_A, "was": "", "lettering": {"spec": SPEC}},
                                           {"id": "2", "tr": TR_B, "lettering": "app"}, {"id": 3, "lettering": None}]}]}
PLAN = [{"page": "002", "lines": [{"id": 1, "tr": TR_A, "was": "", "lettering": {"spec": SPEC}},
                                  {"id": 2, "tr": TR_B, "lettering": "app"}, {"id": 3, "lettering": None}]}]

# ================================================================ the field checks alone
# ---- the style note
check(pipeline.check_fields("start", {"title": "made-up", "style_note": "  " + NOTE + "\x00\x07 \n"}) == {"title": "made-up", "style_note": NOTE}
      and pipeline.check_fields("start", {"title": "made-up", "style_note": " \n "}) == {"title": "made-up"}
      and pipeline.check_fields("start", {"title": "made-up"}) == {"title": "made-up"},
      "start: the sealed style note is trimmed, loses control characters, and is left out when blank")
check(refused_check({"title": "t", "style_note": "x" * (pipeline.STYLE_MAX + 1)}, "bad_task", "start")
      and refused_check({"title": "t", "style_note": ["made-up"]}, "bad_task", "start")
      and refused_check({"title": "t", "style_note": "made-up \ud800"}, "bad_task", "start")
      and pipeline.check_fields("start", {"style_note": "x" * pipeline.STYLE_MAX})["style_note"] == "x" * pipeline.STYLE_MAX,
      "start: a note over 2000 characters, not a text, or with half a character: bad_task; 2000 pass")
check(pipeline.check_fields("edit", {"style_note": NOTE2}) == {"style_note": NOTE2}
      and pipeline.check_fields("edit", {"style_note": ""}) == {"style_note": ""},
      "edit: a changed style note travels alone; an empty one removes it")
for fields, why in (({"style_note": NOTE, "page": "001"}, "with a page"), ({"style_note": NOTE, "who": "agent"}, "with who"),
                    ({"style_note": NOTE, "units": []}, "with line edits"), ({"style_note": NOTE, "edits": []}, "with a multi-page edit"),
                    ({"style_note": NOTE, "letter": BODY}, "with a lettering task"), ({"style_note": 7}, "that is a number")):
    check(refused_check(fields, "bad_task"), f"edit: a style note {why}: bad_task (the sentence names no value)")
check(refused_check({"page": "001", "what": "translate", "style_note": NOTE}, "bad_task", "redo")
      and refused_check({"style_note": NOTE}, "bad_task", "continue"), "a style note on a redo or a continue: bad_task")

# ---- a continue's fields
check(pipeline.check_fields("continue", {}) == {} and pipeline.check_fields("continue", None) == {}
      and pipeline.check_fields("continue", {"who_pages": {"003": "agent", "012": "me", "005": "app"}}) == {"who_pages": {"003": "agent", "012": "me", "005": "app"}}
      and pipeline.check_fields("continue", {"finish": "app"}) == {"finish": "app"},
      "continue: nothing, a who change (page name -> app | agent | me) or finish: app")
BAD_CONT = [({"who_pages": {}}, "an empty who change"), ({"who_pages": [["003", "agent"]]}, "a list"),
            ({"who_pages": {"003": "choose"}}, "an unknown kind"), ({"who_pages": {"003": None}}, "a null kind"),
            ({"who_pages": {"003": ["agent"]}}, "a kind that is a list"), ({"who_pages": {"../3": "agent"}}, "a path as the page"),
            ({"who_pages": {"a" * 41: "me"}}, "an over-long page name"), ({"who_pages": {"003": "agent"}, "finish": "app"}, "both at once"),
            ({"finish": "agent"}, "finish with another word"), ({"finish": True}, "finish: true"), ({"finish": ["app"]}, "finish as a list"),
            ({"who_pages": {f"{i:04d}": "me" for i in range(pipeline.WHO_CHANGE + 1)}}, "5001 pages")]
for fields, why in BAD_CONT:
    check(refused_check(fields, "bad_task", "continue"), f"continue refuses {why} (bad_task)")
check(refused_check({"page_action": "hide", "page": "001"}, "bad_task", "continue") and refused_check({"addbox": {}}, "bad_task", "continue"),
      "continue still refuses a page action and an added box")
for action, base in (("edit", {"page": "001", "units": [{"id": 1, "tr": "x"}]}), ("redo", {"page": "001", "what": "translate"}),
                     ("start", {"title": "made-up"})):
    check(refused_check({**base, "who_pages": {"001": "app"}}, "bad_task", action)
          and refused_check({**base, "finish": "app"}, "bad_task", action),
          f"who_pages and finish on a {action}: bad_task (a who change holds credits: it travels on a continue only)")

# ---- the lettering task
check(pipeline.check_fields("edit", {"letter": BODY, "who": "agent"}) == {"who": "agent", "letter": PLAN}
      and pipeline.check_fields("edit", {"letter": BODY}) == {"letter": PLAN},
      "letter: the body passes as checked values (a line id sent as text becomes its number), with or without who")
got = pipeline.check_fields("edit", {"letter": BODY})["letter"][0]["lines"][0]["lettering"]
check(got == {"spec": SPEC} and got["spec"] is not SPEC, "… a line's lettering is handed on as a copy")
for fields, why in (({"letter": BODY, "page": "002"}, "with a page"), ({"letter": BODY, "units": []}, "with line edits"),
                    ({"letter": BODY, "edits": []}, "with a multi-page edit"), ({"letter": BODY, "history": "undo"}, "with a history step"),
                    ({"letter": BODY, "addbox": {"box": [1, 2, 30, 40]}}, "with an added box"), ({"letter": BODY, "what": "replace"}, "with what"),
                    ({"letter": BODY, "who": "model"}, "who model"), ({"letter": BODY, "pages": []}, "with a key of its own")):
    check(refused_check(fields, "bad_task"), f"letter {why}: bad_task (the sentence names no value)")
check(refused_check({"page": "001", "what": "translate", "letter": BODY}, "bad_task", "redo")
      and refused_check({"title": "t", "letter": BODY}, "bad_task", "start") and refused_check({"letter": BODY}, "bad_task", "continue"),
      "letter on a redo, a start or a continue: bad_task")


def lines_body(lines, page="002"):
    return {"letter": {"pages": [{"page": page, "lines": lines}]}}


BIG_SPEC = {"lines": ["x" * (pipeline.LOOK_BYTES + 1)]}
BAD_LETTER = [
    ({"letter": [BODY]}, "a list as the body"), ({"letter": {"pages": BODY["pages"], "who": "agent"}}, "a key more in the body"),
    ({"letter": {"pages": []}}, "no page"), ({"letter": {"pages": {"002": []}}}, "pages as an object"),
    ({"letter": {"pages": [{"page": "002", "lines": [{"id": 1, "tr": "x"}], "units": []}]}}, "a key more in a page"),
    ({"letter": {"pages": [{"page": "002"}]}}, "a page without lines"), (lines_body([]), "an empty lines list"),
    (lines_body([{"id": 1, "tr": "x"}], page="../2"), "a path as the page"),
    ({"letter": {"pages": [{"page": "002", "lines": [{"id": 1, "tr": "x"}]}, {"page": "002", "lines": [{"id": 2, "tr": "y"}]}]}}, "a page twice"),
    (lines_body([{"id": 1, "tr": "x"}, {"id": 1, "tr": "y"}]), "a line twice"), (lines_body([{"id": -1, "tr": "x"}]), "a negative id"),
    (lines_body([{"id": True, "tr": "x"}]), "a boolean id"), (lines_body([{"tr": "x"}]), "no id"),
    (lines_body([{"id": 1}]), "neither tr nor lettering"), (lines_body([{"id": 1, "was": "x"}]), "only was"),
    (lines_body([{"id": 1, "tr": 7}]), "tr a number"), (lines_body([{"id": 1, "tr": None}]), "tr null and no lettering"),
    (lines_body([{"id": 1, "tr": ""}]), "an empty tr"), (lines_body([{"id": 1, "tr": " \n\t "}]), "a blank tr"),
    (lines_body([{"id": 1, "tr": "", "lettering": {"spec": SPEC}}]), "an empty tr with a lettering"),
    (lines_body([{"id": 1, "tr": "x" * (pipeline.TR_MAX + 1)}]), "tr over 2000 characters"),
    (lines_body([{"id": 1, "tr": "made-up \ud800"}]), "tr with half a character"), (lines_body([{"id": 1, "tr": "x", "was": 7}]), "was a number"),
    (lines_body([{"id": 1, "tr": "x", "look": {}}]), "a key more in a line"), (lines_body([{"id": 1, "tr": "x", "lettering": "agent"}]), "an unknown lettering word"),
    (lines_body([{"id": 1, "tr": "x", "lettering": {"spec": SPEC, "svg": "<svg/>"}}]), "spec and svg together"),
    (lines_body([{"id": 1, "tr": "x", "lettering": {"spec": [SPEC]}}]), "a spec that is a list"),
    (lines_body([{"id": 1, "tr": "x", "lettering": {"font": "comic"}}]), "a lettering with another key"),
    (lines_body([{"id": 1, "tr": "x", "lettering": {"spec": BIG_SPEC}}]), "one lettering over 24 KB"),
    (lines_body([{"id": 1, "tr": "x", "lettering": {"spec": {"size": float("nan")}}}]), "a number that is not a number in a spec"),
    (lines_body([{"id": 1, "tr": "x", "lettering": {"spec": {"lines": ["made-up \ud800"]}}}]), "half a character in a spec"),
    (lines_body([{"id": i, "tr": "x"} for i in range(pipeline.LETTER_LINES + 1)]), "501 lines"),
    ({"letter": {"pages": [{"page": f"{p:03d}", "lines": [{"id": i, "tr": "x" * 1800} for i in range(60)]} for p in range(2)]}}, "over 200 KB"),
]
for fields, why in BAD_LETTER:
    check(refused_check(fields, "bad_edit"), f"letter refuses {why} (bad_edit, the sentence names no value)")
check(len(pipeline.check_fields("edit", lines_body([{"id": i, "tr": "x"} for i in range(pipeline.LETTER_LINES)]))["letter"][0]["lines"]) == 500,
      "… 500 lines pass")
check(pipeline.check_fields("edit", lines_body([{"id": 4, "lettering": {"spec": SPEC}}, {"id": 5, "lettering": "app", "was": TR_A}]))["letter"][0]["lines"]
      == [{"id": 4, "lettering": {"spec": SPEC}}, {"id": 5, "was": TR_A, "lettering": "app"}],
      "… a line with only its lettering passes, and no tr is made up for it (the line's translation stays)")
check(pipeline.check_fields("edit", lines_body([{"id": 4, "lettering": None}, {"id": 5, "tr": None, "lettering": None, "was": TR_A},
                                                {"id": 6, "tr": TR_B, "lettering": None}]))["letter"][0]["lines"]
      == [{"id": 4, "lettering": None}, {"id": 5, "was": TR_A, "lettering": None}, {"id": 6, "tr": TR_B, "lettering": None}],
      "… lettering null (the line's own lettering removed) is kept as None, alone, with tr null or with a new tr (the core: not dropped)")
SVG = lines_body([{"id": 1, "tr": TR_A, "lettering": {"svg": "<svg xmlns='http://www.w3.org/2000/svg'><text>" + SPEC_LINE + "</text></svg>"}}])
check(refused_check(SVG, "not_available") and refused_check(SVG, "not_available", svg=False)
      and pipeline.check_fields("edit", SVG, svg=True)["letter"][0]["lines"][0]["lettering"]["svg"].startswith("<svg")
      and refused_check(lines_body([{"id": 1, "tr": "x", "lettering": {"svg": ["<svg/>"]}}]), "bad_edit", svg=True),
      "an SVG lettering: not_available while the job has it switched off; taken (as text) where it is on")
check(not pipeline._svg_on(cfg) and not pipeline._svg_on({"agent": {"letter_svg": "yes"}}) and pipeline._svg_on({"agent": {"letter_svg": True}}),
      "the SVG switch is off unless the job's settings say a real true")

# ---- the clear task
for k, v in (("letter", BODY), ("who_pages", {"001": "app"}), ("style_note", NOTE), ("finish", "app")):
    check(task_refused({k: v}, "plain_fields") and k in pipeline.PLAIN_FIELDS, f"{k} in the clear task: plain_fields (it travels only inside the envelope)")
check(task_refused({"options": {"src": "ja", "dst": "en", "style_note": NOTE}}, "plain_fields", "start"),
      "a style note among a start's clear options: plain_fields")
N3 = {"app": 1, "agent": 1, "me": 1}
check(pipeline.check_task(dict(task("u-1", "20261208-120000_x", "continue"), who_n=N3))["who_n"] == N3
      and pipeline.check_task(dict(task("u-1", "20261208-120000_x", "continue"), finish_rest=True))["finish_rest"] is True
      and "who_n" not in pipeline.check_task(task("u-1", "20261208-120000_x", "continue")),
      "the clear task of a continue may carry who_n {app, agent, me} or finish_rest: true")
for extra, why in (({"who_n": {"app": 1, "agent": 1}}, "a kind missing"), ({"who_n": {**N3, "choose": 0}}, "a key more"),
                   ({"who_n": {**N3, "me": -1}}, "a negative count"), ({"who_n": {**N3, "me": True}}, "a boolean count"),
                   ({"who_n": {**N3, "me": "1"}}, "a count as text"), ({"who_n": [1, 1, 1]}, "a list"),
                   ({"finish_rest": 1}, "finish_rest: 1"), ({"finish_rest": "true"}, "finish_rest as text"),
                   ({"who_n": N3, "finish_rest": True}, "both")):
    check(task_refused(extra, "bad_task"), f"the clear task refuses {why} (bad_task)")
check(all(task_refused({"who_n": N3}, "bad_task", a) and task_refused({"finish_rest": True}, "bad_task", a) for a in ("start", "edit", "redo")),
      "who_n / finish_rest on a start, an edit or a redo: bad_task")

# ---- the clear status's who numbers
GOOD = {"v": 1, "state": "awaiting", "progress": None, "n_pages": 3, "n_done": 3, "note_code": "await_agent", "error_code": "", "rev": 4,
        "updated": 1, "build": "abc", "who_n": {"app": 0, "agent": 3, "me": 0}, "bill": {"app": 0, "agent": 3, "me": 0, "choose": 0},
        "agent_done": 1, "me_done": 0}


def status_refused(obj):
    try:
        r2sync.check_status(obj)
    except ValueError:
        return True
    return False


check(r2sync.check_status(GOOD) is GOOD and r2sync.check_status({k: v for k, v in GOOD.items() if k not in r2sync.STATUS_WHO_KEYS}),
      "status.json: the four who numbers pass, and so does a status without them")
for more, why in (({"who_n": {"app": 0, "agent": 3}}, "who_n without a kind"), ({"who_n": {**GOOD["who_n"], "choose": 0}}, "who_n with a key more"),
                  ({"bill": {"app": 0, "agent": 3, "me": 0}}, "bill without choose"), ({"bill": {**GOOD["bill"], "app": "003"}}, "a page name as a count"),
                  ({"bill": {**GOOD["bill"], "app": -1}}, "a negative count"), ({"agent_done": True}, "a boolean"), ({"me_done": 1.5}, "half a page"),
                  ({"who_n": [0, 3, 0]}, "a list"), ({"who_pages": {"003": "agent"}}, "the per-page map itself"), ({"style_note": NOTE}, "a style note")):
    check(status_refused({**GOOD, **more}), f"status.json refuses {why}")

# ---- the kinds and codes are the core's words
J0 = {"options": {"who": "mix"}, "who_pages": {"001": "app", "002": "me", "009": "agent", "003": "nobody"}}
check(pipeline._who_counts(J0, ["001", "002", "003", "004"]) == {"app": 1, "agent": 0, "me": 1, "choose": 2}
      and pipeline._who_counts(J0, ["001", "002", "003", "004"], {"003": "agent", "001": "me"}) == {"app": 0, "agent": 1, "me": 2, "choose": 1}
      and pipeline._who_counts({"options": {"who": "agent"}}, ["001", "002"]) == {"app": 0, "agent": 2, "me": 0, "choose": 0}
      and pipeline._who_counts({}, ["001"]) == {"app": 1, "agent": 0, "me": 0, "choose": 0},
      "the counts: the stored map over the start choice, a change laid over both; a project from before = this app's")
Z = {"pages": 0, "pages_done": 0}
check([pipeline._await_code(a) for a in (None, {}, {"agent": {"pages": 2, "pages_done": 1}, "me": Z, "choose": 0},
                                         {"agent": Z, "me": {"pages": 1, "pages_done": 0}, "choose": 0},
                                         {"agent": {"pages": 2, "pages_done": 0}, "me": {"pages": 1, "pages_done": 0}, "choose": 0},
                                         {"agent": {"pages": 2, "pages_done": 0}, "me": Z, "choose": 3},
                                         {"agent": {"pages": 2, "pages_done": 2}, "me": Z, "choose": 0})]
      == ["", "", "await_agent", "await_me", "await_both", "await_choose", ""], "the waiting note codes: choose wins, then who owes lines")
check(pipeline.error_code_of(TRANSLATED.format(page="003")) == "who_translated"
      and pipeline.error_code_of('"Finish the rest" is switched off in this app\'s settings (config.toml [agent] finish_rest)') == "not_available"
      and pipeline.error_code_of("the style note is switched off in this app's settings (config.toml [agent] style_note)") == "not_available"
      and pipeline.error_code_of("style_note: at most 2000 characters") == "bad_task"
      and pipeline.error_code_of("this project is being worked on right now; ask again when it is done (or ⏹ Stop it first)") == "busy",
      "the core's who sentences become codes (no sentence travels)")
try:
    from transapp import who as core_who   # (the core's part of "who translates"; absent in a tree without it)
except ImportError:
    core_who = None
if core_who is not None:
    check((pipeline.WHO_KINDS, pipeline.WHO_MODES, pipeline.WHO_CHOOSE, pipeline.AWAITING, pipeline.STYLE_MAX, pipeline.WHO_CHANGE)
          == (tuple(core_who.KINDS), tuple(core_who.MODES), core_who.CHOOSE, core_who.AWAITING, core_who.STYLE_MAX, core_who.MAX_CHANGE),
          "the job's kinds, modes, state word and limits are the core's")
    check(all(pipeline._who_counts(J0, ["001", "002", "003", "004"], ch) == core_who.counts(J0, ["001", "002", "003", "004"], ch)
              for ch in (None, {"003": "agent"}, {"001": "me", "004": "app"}))
          and pipeline.error_code_of(core_who.TRANSLATED.format(page="003")) == "who_translated"
          and pipeline._check_note("  " + NOTE + "\x07 ") == core_who.check_note("  " + NOTE + "\x07 "),
          "the job's counts, note check and refusal code agree with the core's")

# ---- T17's gate alone: what it lets through
JA = {"options": {"who": "agent"}, "who_pages": {"003": "app"}}
ok = True
for action, fields, job0 in (("redo", {"page": "001", "what": "read"}, JA), ("redo", {"page": "003", "what": "translate"}, JA),
                             ("edit", {"page": "001", "units": [{"id": 1, "tr": "x"}]}, JA),
                             ("edit", {"page": "003", "units": [{"id": 1, "retranslate": True}]}, JA),
                             ("edit", {"page": "001", "addbox": {"box": [1, 2, 30, 40], "tr": "x"}}, JA),
                             ("edit", {"page": "001", "history": "undo"}, JA), ("edit", {"edits": []}, JA),
                             ("redo", {"page": "001", "what": "translate"}, {"options": {"src": "ja"}}),
                             ("edit", {"page": "001", "units": [{"id": 1, "retranslate": True}]}, None)):
    try:
        pipeline._own_translator_gate(action, fields, job0)
    except pipeline.TaskError:
        ok = False
check(ok, "T17's gate lets through: a re-read, typed lines, a box with its line typed, a history step, anything on a page of this "
          "app's, and every task of a project from before")

# ================================================================ through the job
U, J = "u-1", "20261208-120000_who"
CH = f"ch/{U}/{J}/"

# ---- a start: every page the agent's, with a sealed style note
upload(U, J, 3)
tk = task(U, J, "start", {"title": "made-up project", "style_note": NOTE}, options={"src": "ja", "dst": "en", "who": "agent"})
res, _ = run(tk)
st = status(CH)
check(res["ok"] and res["state"] == "awaiting" and st["state"] == "awaiting" and st["note_code"] == "await_agent" and st["error_code"] == "",
      f"start (every page the agent's): the project rests awaiting, note await_agent, the task ended well ({res.get('state')}, {res.get('error_code')})")
check(NEW[-1] == {"who": "agent", "style_note": NOTE} and ojson(CH + "job.json")["options"].get("style_note") == NOTE,
      "… the sealed note joined the options inside the job (the sealed job.json holds it)")
check(set(st) == set(r2sync.STATUS_KEYS) | set(r2sync.STATUS_WHO_KEYS)
      and who_of(st) == {"who_n": {"app": 0, "agent": 3, "me": 0}, "bill": {"app": 0, "agent": 3, "me": 0, "choose": 0}, "agent_done": 0, "me_done": 0}
      and (st["n_pages"], st["n_done"]) == (3, 3), f"… status.json: three prepared pages of the agent's, none done ({who_of(st)})")
txt = clear_text(tk, res, CH)
check(not any(c in txt for c in CANARIES) and NOTE.encode() not in client.raw(CH + "job.json") and NOTE.encode() not in client.raw(CH + "detail.enc"),
      "… the note is in no clear task, status, answer or log line, and not readable in the stored bytes")
st0 = st

# ---- the lettering task
asked0 = len(fake.requests)
n0 = len(CALLS)
tk = task(U, J, "edit", {"letter": BODY, "who": "agent"})
res, log = run(tk)
st = status(CH)
check(res["ok"] and res["state"] == "awaiting" and CALLS[n0:] == [("letter", PLAN, "agent")],
      f"letter: the core's writer got the checked pages and who, once ({res.get('error_code')}, {len(CALLS) - n0} calls)")
check(st["state"] == "awaiting" and st["note_code"] == "await_agent" and st["agent_done"] == 1 and st["who_n"] == st0["who_n"]
      and st["bill"] == st0["bill"] and st["rev"] > st0["rev"], f"… status.json: one of the agent's pages done, still waiting ({who_of(st)})")
check(res["pulled"]["lazy"] and res["pulled"]["placeholders"] > 0 and len(fake.requests) == asked0,
      f"… lazily pulled (a waiting project is at rest), no model asked ({res['pulled']})")
clear = {k: v for k, v in tk.items() if k != "envelope"}
txt = clear_text(tk, res, CH)
check(set(clear) == {"user", "job", "action", "arrived"} and clear["action"] == "edit" and "002" not in json.dumps({**clear, "arrived": 0})
      and not any(c in txt for c in CANARIES) and "comic" not in txt and "never handed on" not in txt,
      "… the clear task is an edit naming nothing; no line, lettering, page or field name in the task, status, answer or log")


# ---- refusals leave the project waiting as it was
def kept(tk, code, why, factory=session, fetched=True, cfg_run=None, called=0):
    before = {k: client.raw(k) for k in client.keys(CH) if k != CH + "status.json"}
    s0, n0, asked0 = status(CH), len(CALLS), len(fake.requests)
    res, log = run(tk, factory, cfg_run)
    s1 = status(CH)
    same = {k: client.raw(k) for k in client.keys(CH) if k != CH + "status.json"} == before \
        and {k for op, k in log if op in ("put", "del")} == {CH + "status.json"}
    gets = [k for op, k in log if op == "get" and k.startswith(CH) and not k.endswith(("status.json", "detail.enc", "job.json"))]
    edit = tk["action"] in ("edit", "redo")
    want = (s0["state"], "edit_failed" if tk["action"] == "edit" else "redo_failed", code) if edit else (s0["state"], s0["note_code"], s0["error_code"])
    ok = res["state"] == s0["state"] and res["error_code"] == code and not res["ok"] and (s1["state"], s1["note_code"], s1["error_code"]) == want \
        and who_of(s1) == who_of(s0) and (s1["n_pages"], s1["n_done"]) == (s0["n_pages"], s0["n_done"]) and same \
        and (fetched or not gets) and len(CALLS) - n0 == called and len(fake.requests) == asked0 \
        and not any(c in clear_text(tk, res, CH) for c in CANARIES)
    check(ok, f"{why}: refused ({code}), the project {s0['state']} as it was with its who numbers, status.json only"
          + ("" if fetched else ", no page object fetched") + f" [{res['state']} {res['error_code']} {s1['note_code']} calls {len(CALLS) - n0}]")


kept(task(U, J, "edit", {"letter": {"pages": [{"page": "009", "lines": [{"id": 1, "tr": TR_A}]}]}}), "no_such_page",
     "letter for a page the project does not have", fetched=False)
kept(task(U, J, "edit", SVG), "not_available", "an SVG lettering while the job has it switched off", fetched=False)
kept(task(U, J, "edit", {"letter": BODY, "page": "002"}), "bad_task", "letter with a page beside it", fetched=False)
kept(task(U, J, "edit", lines_body([{"id": 1, "tr": TR_A}, {"id": 2, "tr": "  "}])), "bad_edit",
     "letter with a blank tr (the core refuses it too)", fetched=False)
FAIL["letter"] = "no line 99 on this page"
kept(task(U, J, "edit", lines_body([{"id": 99, "tr": TR_A}])), "bad_edit", "letter the core refuses before writing", called=1)
FAIL["letter"] = ("made-up refusal that names " + TR_A, "bad_arguments")
kept(task(U, J, "edit", {"letter": BODY}), "bad_edit", "letter the core's writer refuses (bad_arguments)", called=1)
FAIL["letter"] = ("made-up refusal that names " + TR_A, "not_available")
kept(task(U, J, "edit", {"letter": BODY}), "not_available", "letter the core's writer has switched off (not_available)", called=1)
kept(task(U, J, "edit", {"letter": BODY}), "bad_edit", "letter with a core that has no writer", factory=plain_session)
n0 = len(CALLS)
res, _ = run(task(U, J, "edit", SVG), cfg_run={**cfg, "agent": {"letter_svg": True}})
check(res["ok"] and CALLS[n0:] and CALLS[-1][0] == "letter" and "svg" in CALLS[-1][1][0]["lines"][0]["lettering"],
      f"an SVG lettering reaches the core's writer where the job has it switched on ({res.get('error_code')})")
DONE.discard((J, "002"))

# ---- a changed style note
n0 = len(CALLS)
tk = task(U, J, "edit", {"style_note": NOTE2})
res, log = run(tk)
st = status(CH)
check(res["state"] == "awaiting" and CALLS[n0:] == [("style_note", NOTE2)] and ojson(CH + "job.json")["options"]["style_note"] == NOTE2
      and st["state"] == "awaiting" and st["error_code"] == "", f"a changed style note: written into the sealed job.json, the project still waiting ({res.get('error_code')})")
heavy = [k for op, k in log if op == "get" and k.startswith(CH) and k.endswith(".png")]
check(res["pulled"]["lazy"] and not any(c in clear_text(tk, res, CH) for c in CANARIES),
      f"… no picture needed, nothing of it in the clear ({len(heavy)} pictures fetched)")
FAIL["style_note"] = "the style note is switched off in this app's settings (config.toml [agent] style_note)"
kept(task(U, J, "edit", {"style_note": NOTE}), "not_available", "a style note the job has switched off", called=1)
kept(task(U, J, "edit", {"style_note": NOTE}), "bad_edit", "a style note with a core that has none", factory=plain_session)

# ---- T17: this app's translator is never asked on a page that is not this app's
kept(task(U, J, "redo", {"page": "001", "what": "translate"}), "bad_task", "T17 🈂 re-translate of a page of the agent's")
kept(task(U, J, "edit", {"page": "001", "units": [{"id": 1, "retranslate": True}]}), "bad_task", "T17 a line of the agent's page marked for this app's translator")
kept(task(U, J, "edit", {"page": "001", "addbox": {"box": [20, 30, 140, 90], "src": "made-up source 37"}}), "bad_task",
     "T17 a box on the agent's page whose line is left to this app's translator")
kept(task(U, J, "edit", {"page": "001", "addbox": {"box": [20, 30, 140, 90]}}), "bad_task", "T17 a box with nothing typed on the agent's page")

# ---- a who change: only with the Worker's clear numbers, and only when the sealed map gives exactly them (T5)
kept(task(U, J, "continue", {"who_pages": {"001": "app"}}), "bad_task", "a sealed who change without the clear numbers", fetched=False)
kept(task(U, J, "continue", {}, who_n={"app": 1, "agent": 2, "me": 0}), "bad_task", "clear who numbers without a sealed who change", fetched=False)
kept(task(U, J, "continue", {"who_pages": {"001": "app", "002": "app", "003": "app"}}, who_n={"app": 1, "agent": 2, "me": 0}), "bad_task",
     "T5 a sealed map that makes 3 pages this app's under clear numbers that say 1", fetched=False)
kept(task(U, J, "continue", {"who_pages": {"001": "me"}}, who_n={"app": 0, "agent": 3, "me": 0}), "bad_task",
     "T5 clear numbers that hide a changed page", fetched=False)
kept(task(U, J, "continue", {"who_pages": {"007": "app"}}, who_n={"app": 1, "agent": 3, "me": 0}), "no_such_page",
     "a who change naming a page the project does not have", fetched=False)
kept(task(U, J, "continue", {"who_pages": {"001": "app"}, "finish": "app"}, who_n={"app": 1, "agent": 2, "me": 0}), "bad_task",
     "a who change and finish in one task", fetched=False)
kept(task(U, J, "continue", {"who_pages": {"001": "app"}}, who_n={"app": 1, "agent": 2, "me": 0}), "bad_task",
     "a who change with a core that has none", factory=plain_session)
FAIL["set_who"] = TRANSLATED.format(page="001")
kept(task(U, J, "continue", {"who_pages": {"001": "me"}}, who_n={"app": 0, "agent": 2, "me": 1}), "who_translated",
     "a who change the core refuses before writing", called=1)
n0 = len(CALLS)
tk = task(U, J, "continue", {"who_pages": {"001": "app", "002": "me"}}, who_n={"app": 1, "agent": 1, "me": 1})
res, _ = run(tk)
st = status(CH)
check(res["ok"] and CALLS[n0:] == [("set_who", {"001": "app", "002": "me"}, None)] and st["state"] == "awaiting" and st["note_code"] == "await_both",
      f"a who change whose counts match: the core decides exactly those pages ({res.get('state')}, {res.get('error_code')})")
check(who_of(st) == {"who_n": {"app": 1, "agent": 1, "me": 1}, "bill": {"app": 1, "agent": 1, "me": 1, "choose": 0}, "agent_done": 0, "me_done": 0},
      f"… status.json: the new counts per kind ({who_of(st)})")
txt = clear_text(tk, res, CH)
check(set(tk) - {"envelope"} == {"user", "job", "action", "arrived", "who_n"} and not any(c in txt for c in CANARIES)
      and "never handed on" not in txt and '"001"' not in txt and ojson(CH + "job.json")["who_pages"] == {"001": "app", "002": "me"},
      "… the clear side sees counts only: no page name, no map (the map is in the sealed job.json)")

# ---- "Finish the rest": only with its clear flag
kept(task(U, J, "continue", {"finish": "app"}), "bad_task", "a sealed finish without the clear flag", fetched=False)
kept(task(U, J, "continue", {}, finish_rest=True), "bad_task", "the clear flag without a sealed finish", fetched=False)
kept(task(U, J, "continue", {"finish": "app"}, finish_rest=True), "bad_task", "finish with a core that has none", factory=plain_session)
FAIL["finish"] = '"Finish the rest" is switched off in this app\'s settings (config.toml [agent] finish_rest)'
kept(task(U, J, "continue", {"finish": "app"}, finish_rest=True), "not_available", "finish switched off in the job's settings", called=1)
n0 = len(CALLS)
res, _ = run(task(U, J, "continue", {"finish": "app"}, finish_rest=True))
st = status(CH)
check(res["ok"] and CALLS[n0:] == [("finish",)] and st["state"] == "awaiting" and st["note_code"] == "await_me"
      and who_of(st) == {"who_n": {"app": 2, "agent": 0, "me": 1}, "bill": {"app": 2, "agent": 0, "me": 1, "choose": 0}, "agent_done": 0, "me_done": 0},
      f"finish: the agent's waiting page became this app's; the person's page still waits ({res.get('state')}, {who_of(st)})")

# ---- the last page's lines come in: the project is done
DONE.add((J, "002"))
res, _ = run(task(U, J, "edit", {"letter": {"pages": [{"page": "002", "lines": [{"id": 1, "tr": TR_A}]}]}, "who": "user"}))
st = status(CH)
check(res["ok"] and res["state"] == "done" and st["state"] == "done" and st["note_code"] == "" and CALLS[-1][2] == "user"
      and who_of(st) == {"who_n": {"app": 2, "agent": 0, "me": 1}, "bill": {"app": 2, "agent": 0, "me": 1, "choose": 0}, "agent_done": 0, "me_done": 1},
      f"the last waiting lines in: done, the person's page counted done, the numbers stay in the status ({st['state']}, {who_of(st)})")

# ---- a Mix start: every page undecided
J2 = "20261208-121000_mix"
CH2 = f"ch/{U}/{J2}/"
upload(U, J2, 2)
res, _ = run(task(U, J2, "start", {"title": "made-up mix"}, options={"src": "ja", "dst": "en", "who": "mix"}))
st = status(CH2)
check(res["ok"] and st["state"] == "awaiting" and st["note_code"] == "await_choose"
      and who_of(st) == {"who_n": {"app": 0, "agent": 0, "me": 0}, "bill": {"app": 0, "agent": 0, "me": 0, "choose": 2}, "agent_done": 0, "me_done": 0},
      f"a Mix start: awaiting / await_choose, two prepared pages nobody decided ({st['state']}, {st['note_code']}, {who_of(st)})")
n0 = len(CALLS)
res, _ = run(task(U, J2, "continue", {"who_pages": {"001": "agent"}}, who_n={"app": 0, "agent": 1, "me": 0}))
st = status(CH2)
check(res["ok"] and CALLS[n0:] == [("set_who", {"001": "agent"}, None)] and st["note_code"] == "await_choose"
      and st["who_n"] == {"app": 0, "agent": 1, "me": 0} and st["bill"] == {"app": 0, "agent": 1, "me": 0, "choose": 1},
      f"a who change deciding one of them: the other stays undecided ({who_of(st)})")

# ---- a project of this app's own keeps today's status
J3 = "20261208-122000_plain"
CH3 = f"ch/{U}/{J3}/"
upload(U, J3, 1)
res, _ = run(task(U, J3, "start", {"title": "made-up plain"}, options={"src": "ja", "dst": "en"}))
st = status(CH3)
check(res["ok"] and res["state"] == "done" and set(st) == set(r2sync.STATUS_KEYS) and NEW[-1] == {},
      "a project of this app's own: done, status.json with today's keys only (no who numbers)")
asked0 = len(fake.requests)
res, _ = run(task(U, J3, "redo", {"page": "001", "what": "translate"}))
check(res["ok"] and len(fake.requests) > asked0 and set(status(CH3)) == set(r2sync.STATUS_KEYS),
      f"… and its 🈂 re-translate works as before ({res.get('error_code')})")

fake.stop()
check.done()
