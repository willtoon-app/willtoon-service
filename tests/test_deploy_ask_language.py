# SPDX-License-Identifier: AGPL-3.0-only
"""🈯 The question on a wrong page language in deploy/pipeline.py (CONTRACT §5.2): a start whose task says `may_ask` rests
"awaiting" with note code "other_lang" when its first pages clearly speak another language, nothing read is billed and the
clear side never learns which language; the answer (a continue with the clear `lang` and the sealed `page_lang`) goes on
as the start would have (its limit included), once. Made-up pages, the stand-ins; no model, no GPU, no network.
Usage: <python> tests/test_deploy_ask_language.py"""
import json
import os
import sys
import time

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..")))
from tests import status_seen  # noqa: E402
from tests.fake_llm import Check, FakeLLM, make_cfg, page_png, tmp_root  # noqa: E402
from transapp import headless  # noqa: E402
from deploy import crypt, pipeline, r2sync  # noqa: E402

status_seen.install()
check = Check()
root = tmp_root("deploy_ask_language_")
fake = FakeLLM().start()
for k in ("FAKE_WORKER_DELAY", "FAKE_WORKER_FAIL"):
    os.environ.pop(k, None)
B, U = "bucket", "u-1"
PEM, PUB = crypt.make_pipeline_keys()
CKS, LOG = {}, []
client = r2sync.FolderClient(os.path.join(root, "store"))
cfg = make_cfg(os.path.join(root, "container"), fake.url)
said_file = os.path.join(root, "said.json")
os.environ["FAKE_WORKER_LANG"] = said_file
OPTS = {"src": "ko", "dst": "en"}
LIST = {"read": 3, "box": 2, "art": 1, "pct": 100}


def say(d):
    with open(said_file, "w", encoding="utf-8") as f:
        json.dump(d, f)


def raw(key):
    return client.get_object(Bucket=B, Key=key)["Body"].read()


def keys(prefix):
    return [o["Key"] for o in client.list_objects_v2(Bucket=B, Prefix=prefix, MaxKeys=100000)["Contents"]]


def ojson(key):
    parts = key.split("/", 3)
    return json.loads(crypt.decrypt_bytes(CKS[parts[2]], raw(key), parts[2], parts[3]))


def task(job, action, fields=None, **extra):
    ck = CKS.setdefault(job, os.urandom(32))
    env = crypt.seal_task(PUB, ck, U, job, action, fields or {}, None)
    return {"user": U, "job": job, "action": action, "envelope": env, "arrived": int(time.time()), "bx": 2, **extra}


def run(tk):
    return pipeline.work(tk, (client, B), cfg, [PEM], throttle=0.2, log=LOG.append, mem_dir=os.path.join(root, "mem"),
                         session_factory=lambda c, u, e, log: headless.Session(c, user=u, on_event=e, log=log),
                         require_memory=False, build="abc123")


def upload(job, n):
    ck = CKS.setdefault(job, os.urandom(32))
    man = {"v": 1, "title": "made-up project", "files": []}
    for i in range(1, n + 1):
        obj, data = f"f{i:03d}", page_png(label=str(i))
        client.put_object(Bucket=B, Key=f"in/{U}/{job}/{obj}", Body=crypt.encrypt_bytes(ck, data, job, obj))
        man["files"].append({"obj": obj, "name": f"made-up page {i}.png", "size": len(data)})
    client.put_object(Bucket=B, Key=f"in/{U}/{job}/manifest", Body=crypt.encrypt_json(ck, man, job, "manifest"))


def status(ch):
    return json.loads(raw(ch + "status.json"))


def app(st, *names):
    return tuple(st["bx"][k]["app"] for k in names)


def refused(fn, code="bad_task"):
    try:
        fn()
    except pipeline.TaskError as e:
        return e.code == code
    return False


def start(job, n, fields=None, **extra):
    upload(job, n)
    return run(task(job, "start", {"title": "", **(fields or {})}, options=OPTS, **{"may_ask": 1, **extra}))


OTHER = {f"{i:03d}": [["kana", "ちょっと待って"], ["kana", "どこへ行くの"]] for i in range(1, 10)}

# ---- the pure parts
ok_t = task("20261210-200000_abcdef", "continue", {"page_lang": "ja"}, lang=1)
check(pipeline.check_task(ok_t).get("lang") == 1 and pipeline.check_task({**ok_t, "auto": {"credits": 6, **LIST}})["auto"]["credits"] == 6,
      "check_task takes the answer's mark, and a limit beside it")
check(all(refused(lambda e=e: pipeline.check_task({**ok_t, **e})) for e in (
    {"lang": 2}, {"lang": True}, {"lang": "ja"}, {"bx": None}, {"quote": {"n": 1, "a": 0, "credits": 1}}, {"translator": "gemma"},
    {"again": 1}, {"may_ask": 1}, {"may_ask": 0})), "… 1 only, with a plain continue of a box project, never beside another kind")
check(refused(lambda: pipeline.check_task({**task("20261210-200000_abcdef", "edit", {}), "lang": 1}))
      and refused(lambda: pipeline.check_task({**task("20261210-200000_abcdef", "redo", {}), "may_ask": 1})), "… never with an edit or a redo")
check(refused(lambda: pipeline.check_task({**ok_t, "page_lang": "ja"}), "plain_fields"), "the language never travels in the clear")
check(pipeline.check_fields("continue", {"page_lang": "zh-hans", "quote_auto": 5}) == {"page_lang": "zh-hans", "quote_auto": 5},
      "check_fields takes the sealed answer with the start's limit")
check(all(refused(lambda f=f: pipeline.check_fields("continue", f)) for f in (
    {"page_lang": 1}, {"page_lang": "JA!"}, {"page_lang": ""}, {"page_lang": "ja", "finish": "app"},
    {"page_lang": "ja", "quote_ok": {"n": 1, "a": 0}})) and refused(lambda: pipeline.check_fields("start", {"title": "", "page_lang": "ja"})),
      "… a language code, alone, with a continue")

# ---- a start that asks
say(OTHER)
J = "20261210-210000_abcdef"
CH = f"ch/{U}/{J}/"
was = len(status_seen.SEEN)
res = start(J, 3)
st, way = status(CH), status_seen.SEEN[was:]
check(res["ok"] and res["state"] == "awaiting" and (st["state"], st["note_code"], st["error_code"]) == ("awaiting", "other_lang", ""),
      f"the start rests with the question ({res.get('state')} {res.get('error_code')}, {st['note_code']})")
check(app(st, "rd", "q", "ok", "n") == (0, 0, 0, 0) and "open" not in st and st["n_pages"] == 3 and st["n_done"] == 0, f"nothing is billed: no page counts as read ({st['bx']})")
check(len(way) > 1 and all(s["bx"]["rd"]["app"] == 0 for s in way if s.get("bx")), f"... nor in any status on the way to the question ({len(way)})")
check(not [k for k in keys(CH) if k.startswith((CH + "clean/", CH + "trans/", CH + "out/"))], "nothing is erased, translated or lettered")
check(ojson(CH + "job.json")["other_lang"] == {"found": "ja", "src": "ko"} and ojson(CH + "detail.enc")["other_lang"] == {"found": "ja", "src": "ko"},
      "which languages: in the sealed files, for the page")
clear = json.dumps(st) + " ".join(str(x) for x in LOG)
check('"ja"' not in clear and "Japanese" not in clear and "kana" not in clear and "other_lang" in json.dumps(st), "the clear status and the job's log never name a language")

# ---- what does not answer it
res = run(task(J, "continue", {}))
check(res["state"] == "awaiting" and status(CH)["note_code"] == "other_lang", "a continue without an answer: it rests with its question again")
before = {k: raw(k) for k in keys(CH) if not k.endswith("status.json")}
for why, tk, code in (("the mark without the sealed answer", task(J, "continue", {}, lang=1), "bad_task"),
                      ("the sealed answer without the mark", task(J, "continue", {"page_lang": "ja"}), "bad_task"),
                      ("a third language", task(J, "continue", {"page_lang": "de"}, lang=1), "no_question")):
    res = run(tk)
    st = status(CH)
    check(res["error_code"] == code and (st["state"], st["note_code"]) == ("awaiting", "other_lang")
          and before == {k: raw(k) for k in keys(CH) if not k.endswith("status.json")}, f"{why}: refused ({res['error_code']}), nothing changed, it still asks ({st['state']} {st['note_code']})")
res = run(task(J, "edit", {"page": "003", "page_action": "hide"}))
st = status(CH)
check(res["ok"] and (st["state"], st["note_code"]) == ("awaiting", "other_lang") and ojson(CH + "job.json")["hidden"] == ["003"], f"a page hidden meanwhile: it still asks ({res}, {st['note_code']})")

# ---- "Change"
say({k: "own" for k in OTHER})
t1 = task(J, "continue", {"page_lang": "ja"}, lang=1)
res = run(t1)
st = status(CH)
job = ojson(CH + "job.json")
check(res["ok"] and (st["state"], st["note_code"]) == ("awaiting", "quote") and app(st, "rd", "ok", "n") == (2, 0, 0), f"the answer reads the shown pages and rests at the price, as a start does ({res.get('error_code')} {st['note_code']} {st['bx']['rd']})")
check(job["options"]["src"] == "ja" and job["options"]["rtl"] is True and job["lang_answer"] == "ja" and not job.get("other_lang")
      and ojson(CH + "layout/001.json")["src"] == "ja" and job["hidden"] == ["003"], "in the found language, from the first page; the hidden page stays")
bill = raw(CH + "bill.json")
res = run(t1)
check(raw(CH + "bill.json") == bill and status(CH)["note_code"] == "quote", "the same answer delivered twice runs once")
res = run(task(J, "continue", {"page_lang": "ko"}, lang=1))
check(res["error_code"] == "no_question" and status(CH)["note_code"] == "quote", "another answer later: refused, nothing changed")
q = status(CH)["bx"]
res = run(task(J, "continue", {"quote_ok": {"n": q["q"]["app"], "a": q["qa"]["app"]}}, quote={"n": q["q"]["app"], "a": q["qa"]["app"], "credits": 1}))
check(res["state"] == "done" and status(CH)["n_done"] == 3, f"… and the price's yes letters it ({res.get('error_code')})")

# ---- "Keep", with the start's limit
say(OTHER)
J2 = "20261210-220000_abcdef"
CH2 = f"ch/{U}/{J2}/"
res = start(J2, 3, {"quote_auto": 12}, auto={"credits": 12, **LIST})
check(status(CH2)["note_code"] == "other_lang" and app(status(CH2), "rd", "ok") == (0, 0), "a start with a limit asks too, and the limit confirms nothing")
res = run(task(J2, "continue", {"page_lang": "ko", "quote_auto": 12}, lang=1, auto={"credits": 12, **LIST}))
st = status(CH2)
check(res["state"] == "done" and st["n_done"] == 3 and app(st, "rd", "ok", "n") == (3, 6, 6), f"Keep within the limit: done in one go, as the start had it ({res.get('state')} {res.get('error_code')} {st['bx']['n']})")
check(ojson(CH2 + "job.json")["options"]["src"] == "ko" and "fix" not in st["bx"], "the chosen language stays; no further run is counted")
J3 = "20261210-230000_abcdef"
CH3 = f"ch/{U}/{J3}/"
start(J3, 3, {"quote_auto": 5}, auto={"credits": 5, **LIST})
res = run(task(J3, "continue", {"page_lang": "ko", "quote_auto": 5}, lang=1, auto={"credits": 5, **LIST}))
check((status(CH3)["state"], status(CH3)["note_code"]) == ("awaiting", "quote") and app(status(CH3), "ok", "n") == (0, 0), "above the limit: it asks for its price")

# ---- the answer's run fails: nothing is asked again
say(OTHER)
J4 = "20261210-233000_abcdef"
CH4 = f"ch/{U}/{J4}/"
start(J4, 3)
os.environ["FAKE_WORKER_FAIL"] = "inpaint"
res = run(task(J4, "continue", {"page_lang": "ja"}, lang=1))
os.environ.pop("FAKE_WORKER_FAIL")
check(res["state"] == "failed" and ojson(CH4 + "job.json").get("lang_answer") == "ja", "the run after the answer fails: the answer is kept")
res = run(task(J4, "continue", {}, may_ask=1))
check((status(CH4)["state"], status(CH4)["note_code"]) == ("awaiting", "quote"), f"… and a plain continue goes on, without asking again ({status(CH4)['note_code']})")

# ---- nobody can answer: nobody is asked
J5 = "20261210-234000_abcdef"
CH5 = f"ch/{U}/{J5}/"
res = start(J5, 3, may_ask=None)
check(status(CH5)["note_code"] == "quote", "a start whose page cannot put the question: read as chosen, as before")

seen, bad = status_seen.problems()
check(seen and not bad, f"every status.json written passes verify_stored ({bad[:2]})")
fake.stop()
check.done()
