# SPDX-License-Identifier: AGPL-3.0-only
"""deploy/onepage.py, the free one-page translator's task, and its way in through deploy/modal_app.py: the start endpoint's
check (the task's form, the envelope's labels and time), a class of its own (never a paying user's containers), the
cut-outs (JPEG only, their number and size, written anew: nothing a camera wrote into them goes on), the one question to Hy4,
its answer (speech only; a sound, a sign, an unclear one, markup, other scripts, too long a text), asked once more and then
given up, a page from its sealed cut-outs to its sealed words, every fault (the answer says so, the cut-outs go, a paid
question counts), and a log without a word of the page. Made-up pictures; a stand-in store and a stand-in Hy4; no network.
Usage: <python> tests/test_onepage.py"""
import base64
import io
import json
import os
import re
import sys
import time

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..")))
from PIL import Image  # noqa: E402

from tests.fake_llm import Check  # noqa: E402
from deploy import crypt, fireworks as fw, modal_app, onepage as op  # noqa: E402

check = Check()
JOB, NOW = "ab" * 16, int(time.time())
PEM, PUB = crypt.make_pipeline_keys()
CK = os.urandom(32)


def jpeg(w=200, h=120, fmt="JPEG", **kw):
    b = io.BytesIO()
    Image.new("RGB", (w, h), (250, 250, 250)).save(b, fmt, **kw)
    return b.getvalue()


def cuts(pics):
    return {"v": 1, "cuts": [base64.b64encode(p).decode() for p in pics]}


def task(job=JOB, action=op.ACTION, t=NOW):
    return {"action": op.ACTION, "user": op.ACTION, "job": job, "envelope": crypt.seal_task(PUB, CK, op.ACTION, job, action, t=t)}


def refused(fn, code):
    try:
        fn()
    except op.Bad as e:
        return e.code == code
    return False


class Store:
    def __init__(self, blob=None):
        self.o = {} if blob is None else {f"in/one/{JOB}/cuts": blob}

    def get_object(self, Bucket, Key):   # noqa: N803
        if Key not in self.o:
            raise RuntimeError("NoSuchKey: ひみつ")
        return {"Body": io.BytesIO(self.o[Key])}

    def put_object(self, Bucket, Key, Body, ContentType):   # noqa: N803
        self.o[Key] = Body

    def delete_object(self, Bucket, Key):   # noqa: N803
        self.o.pop(Key, None)


class Hy4:
    """A stand-in for fireworks.Client: answers from a list, counts as the real one."""

    def __init__(self, *answers):
        self.answers, self.seen, self.n = list(answers), [], 0

    def chat(self, messages, max_tokens=2000, temperature=0.3):
        self.seen.append(json.loads(json.dumps(messages)))
        a = self.answers.pop(0)
        if isinstance(a, BaseException):
            raise a
        self.n += 1
        return fw.Reply(text=a, finish="stop", tokens_in=1000, tokens_out=100, reasoning=0, cached=0, seconds=0.1, tries=1)

    def usage(self):
        return {"tokens_in": 1000 * self.n, "tokens_out": 100 * self.n}


def said(*rows):
    return json.dumps({str(i + 1): {"text": "ひみつ", "kind": k, "en": e} for i, (k, e) in enumerate(rows)}, ensure_ascii=False)


def run(blob, hy4, t=None):
    s, lines = Store(blob), []
    r = op.work(t or task(), s, "b", [PEM], hy4, log=lambda *a: lines.append(" ".join(str(x) for x in a)))
    out = json.loads(s.o[f"in/one/{JOB}/out"])
    return r, out, s, " / ".join(lines)


# ---- the way in
ok = op.check(task(), NOW)
check(set(ok) == {"action", "user", "job", "envelope"} and ok["envelope"]["job"] == JOB, "check: a good task keeps its four fields")
check("more" not in op.check({**task(), "more": 1}, NOW), "check: a field nobody knows is dropped")
for bad, code in [({**task(), "job": "../x"}, "bad_task"), ({**task(), "job": None}, "bad_task"),
                  ({**task(), "user": "u"}, "bad_task"), ({**task(), "envelope": None}, "envelope_refused"), ({**task(), "envelope": task(job="cd" * 16)["envelope"]}, "envelope_refused"),
                  (task(action="start"), "envelope_refused"), (task(t=NOW - crypt.TASK_MAX_AGE - 5), "envelope_refused"), (task(t=NOW + crypt.TASK_SKEW + 60), "envelope_refused")]:
    check(refused(lambda b=bad: op.check(b, NOW), code), f"check: refused as {code}")
check(modal_app.check_start(task(), NOW)["job"] == JOB, "the start endpoint's check knows a free page")
check(modal_app.spawn_target({"action": "onepage"}) == "onepage" and modal_app.spawn_target({"action": "onepage"}, on=False) == "onepage"
      and modal_app.spawn_target({"action": "onepage", "light": 1}) == "onepage", "a free page has a class of its own, never the light or the card one")
check(modal_app.ONE_PAGE["max_containers"] == 2 and modal_app.ONE_PAGE["timeout"] <= 120 and "gpu" not in modal_app.ONE_PAGE, "two at once at most, two minutes at most, no card")
check("onepage.py" in modal_app.DEPLOY_FILES, "the file goes into the images")

# ---- the cut-outs
ex = Image.Exif()
ex[0x010F] = "HimitsuCamera"
a, b = op.pictures(cuts([jpeg(exif=ex), jpeg(1024, 60)]))
check(b"HimitsuCamera" in jpeg(exif=ex) and b"HimitsuCamera" not in a and Image.open(io.BytesIO(a)).size == (200, 120), "a cut-out is written anew: a camera's notes stay behind")
check(Image.open(io.BytesIO(b)).size == (640, 38), f"... and none goes on larger than the browser makes them ({Image.open(io.BytesIO(b)).size})")
for name, plain in [("a PNG", cuts([jpeg(fmt="PNG")])), ("no picture", cuts([b"hello" * 20])), ("too wide", cuts([jpeg(1025, 60)])), ("too small", cuts([jpeg(7, 60)])), ("none", cuts([])),
                    ("41", cuts([jpeg(9, 9)] * 41)), ("not base64", {"v": 1, "cuts": ["*" * 40]}), ("a number", {"v": 1, "cuts": [5]}), ("a list", [1]), ("version 2", {**cuts([jpeg()]), "v": 2}),
                    ("too heavy", {"v": 1, "cuts": ["A" * (op.CUT_BYTES * 2)]}), ("half a file", cuts([jpeg(400, 400)[:300]]))]:
    check(refused(lambda p=plain: op.pictures(p), "bad_cuts"), f"cut-outs refused: {name}")

# ---- the answer
R = op.read
check(R(said(("speech", "Hello  there\n!"), ("sound", "BANG")), 2) == [{"kind": "speech", "en": "Hello there !"}, {"kind": "sound", "en": ""}], "speech gets its words, a sound none")
check(R("```json\n" + said(("speech", "Hi")) + "\n```", 1)[0]["en"] == "Hi" and R("Here: " + said(("speech", "Hi")) + " Bye", 1)[0]["en"] == "Hi", "a fence or words around it")
check([R(said(("speech", e)), 1)[0]["en"] for e in ("A person... *sniff sniff*... I like", "**No!**", "(*sob*) Why", "2 * 3 * 4", "S**t, what the f**k", "*sigh")]
      == ["A person... sniff sniff... I like", "No!", "(sob) Why", "2 * 3 * 4", "S**t, what the f**k", "*sigh"], "a word between stars loses them, every other star stays")
check(all(R(said((k, "Hi")), 1) == [{"kind": "other", "en": ""}] for k in ("shout", "", None, 5)), "a kind nobody knows stays as it is on the page")
check(all(R(said(("speech", e)), 1) == [{"kind": "other", "en": ""}] for e in ("", "  ", "ひみつ", "x" * 301, "나 Hi")), "no English, other scripts, too long: stays as it is")
check(R(said(("speech", "<b>Hi</b>\u202e\u0000")), 1)[0]["en"] == "<b>Hi</b>", "markup is only letters; marks that turn the writing go")
check(all(R(x, 2) is None for x in ("", "no", "[1]", "{", said(("speech", "Hi")), '{"1": "Hi", "2": "Ho"}', '{"1": {"en": 5}, "2": {"en": "x"}}', "[" * 100000)), "not the wanted answer: None")

# ---- one page
blob = crypt.encrypt_json(CK, cuts([jpeg(), jpeg(), jpeg()]), JOB, "cuts")
hy = Hy4(said(("speech", "I like cats."), ("sound", ""), ("other", "")))
r, out, s, log = run(blob, hy)
words = crypt.decrypt_json(CK, crypt.b64d(out["words"]), JOB, "words")
check(r["ok"] and out["ok"] and words == {"v": 1, "words": [{"kind": "speech", "en": "I like cats."}, {"kind": "sound", "en": ""}, {"kind": "other", "en": ""}]}, "a page: its words, sealed with its own key")
check(list(s.o) == [f"in/one/{JOB}/out"], "the cut-outs are gone, the answer is there")
check(out["micro"] == r["micro"] and 98 <= out["micro"] - round(op.AROUND * op.SECOND) <= 98 + 3 * op.SECOND, "its cost: tokens and seconds")
check("cats" not in json.dumps(out) and "cats" not in log and "ひみつ" not in log and JOB not in log and log.startswith("onepage ok bubbles 3 tokens 1000 100"), "no word and no page number in the log")
q = hy.seen[0][0]["content"]
check(sum(1 for c in q if c["type"] == "image_url") == 3 and "3 cut-outs from ONE comic page" in q[0]["text"] and '"1, 2, 3"' not in q[0]["text"] and "keys 1, 2, 3" in q[0]["text"], "one question holds every cut-out")
hy = Hy4("Sorry", said(("speech", "a"), ("speech", "b"), ("speech", "c")))
r, out, s, log = run(blob, hy)
check(r["ok"] and len(hy.seen) == 2 and len(hy.seen[1]) == 3, "an answer that can not be used is asked for once more")

# ---- the most a page and a month can cost (the owner's word: at most 6 dollars a month, also on purpose)
sql = open(os.path.join(os.path.dirname(crypt.__file__), "worker/schema.sql"), encoding="utf-8").read()
sql = sql[sql.index("function public.onepage_take("):sql.index("function public.onepage_clean(")]
asked = op.CUTS * 422 + 800 + len(op.ASK) // 3   # tokens of one question: Hy4 counts 422 for 640 x 640 (2026-12-28), the words around them
worst = (4 * asked + 2 * 4000) * op.IN + 3 * 4000 * op.OUT + (modal_app.ONE_PAGE["timeout"] + op.AROUND) * op.SECOND
check(0.8 * op.DEAR < worst <= op.DEAR, f"the dearest page: {worst:.0f} of {op.DEAR} millionths of a dollar")
day = int(re.search(r"\(v_open \+ 1\) \* (\d+) > (\d+)", sql).group(2))
check(sorted(re.findall(r"\b\d{5,6}\b", sql)) == sorted([str(op.DEAR)] * 2 + [str(day)] + [str(day - op.DEAR)] * 2) and 31 * day / 1e6 < 6, f"the database counts with the same numbers; a month: at most {31 * day / 1e6:.2f} dollars")
s = Store(blob)
r = op.work(task(), s, "b", [PEM], Hy4(said(("speech", "a"), ("speech", "b"), ("speech", "c"))), clock=iter([0, op.WAIT + 1]).__next__, log=lambda *a: None)
check(r == {"ok": True, "micro": op.DEAR}, "an answer that did not come in time may be paid for all the same: the page is booked as the dearest")

# ---- every fault
wrong = crypt.encrypt_json(os.urandom(32), cuts([jpeg()]), JOB, "cuts")
other = crypt.encrypt_json(CK, cuts([jpeg()]), "cd" * 16, "cuts")
for name, bl, h, t, why, paid in [("two bad answers", blob, Hy4("x", "y"), None, "bad_answer", True), ("Hy4 away", blob, Hy4(fw.Down("timeout")), None, "timeout", False),
                                  ("sealed with another key", wrong, Hy4(), None, "", False), ("another page's cut-outs", other, Hy4(), None, "", False), ("no cut-outs", None, Hy4(), None, "RuntimeError", False),
                                  ("too heavy", b"WTN1" + bytes(op.SEALED_MAX), Hy4(), None, "bad_cuts", False), ("not a picture", crypt.encrypt_json(CK, cuts([b"x" * 50]), JOB, "cuts"), Hy4(), None, "bad_cuts", False),
                                  ("an old envelope", blob, Hy4(), task(t=NOW - crypt.TASK_MAX_AGE - 400), "expired", False)]:
    r, out, s, log = run(bl, h, t)
    check(not r["ok"] and set(out) == {"ok", "micro"} and list(s.o) == [f"in/one/{JOB}/out"] and why in log and "ひみつ" not in log
          and (out["micro"] - op.AROUND * op.SECOND > 90) == paid, f"{name}: failed, said so, nothing left behind")

check.done()
