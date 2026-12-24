# SPDX-License-Identifier: AGPL-3.0-only
"""The hosted translator choice and the Hy4 outage question in deploy/pipeline.py, with a
folder-backed store, the stand-in worker / model (tests/fake_worker, tests/fake_llm) and a stand-in Fireworks API (a
transport of deploy/fireworks.Client, no network):
- the choice in the core: transapp.translator_choice (offered only where [features] translators names hy4; a request
  for Hy4 elsewhere refused; a saved default; job.json options.translator only for hy4);
- a Hy4 project: every translation goes to Hy4 (the first run, a page's re-translate, a line's re-translate, an added
  box), the reading stays with this app's model; fenced and columnar replies; status.json tr_hy4; work()'s `hy4`
  counts (numbers only); the core's own runner back after the task; a Gemma project never touches Hy4;
- an outage (5xx after the retries, a timeout, no key): the project pauses (failed, hy4_down), what was lettered stays,
  a plain continue while Hy4 is still down asks again; the switch {translator: "gemma"} (sealed + clear, the same or
  refused) goes on with this app's model, recorded in job.json translator_log; Hy4's pages keep their count (tr_hy4)
  after the switch; a switch of a project that does not use Hy4 is refused and changes nothing;
- a refusal (400 that is no outage): the core gets no lines, the project is not failed, the lines stay empty and marked;
- the key: never in a log line, the store, status.json or work()'s answer.
Made-up pages and texts. Usage: <python> tests/test_deploy_hy4.py"""
import json
import os
import sys
import threading
import time

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..")))
from tests.fake_llm import Check, FakeLLM, make_cfg, page_png, tmp_root  # noqa: E402
from transapp import headless, translator_choice  # noqa: E402
from deploy import crypt, fireworks, pipeline, r2sync  # noqa: E402
from tests import status_seen  # noqa: E402

status_seen.install()   # (every status.json written is checked by verify_stored at the end)

check = Check()
root = tmp_root("deploy_hy4_")
fake = FakeLLM().start()
os.environ.pop("FAKE_WORKER_DELAY", None)
os.environ.pop("FAKE_WORKER_FAIL", None)
B = "bucket"
LOG = []
log = LOG.append
PEM, PUB = crypt.make_pipeline_keys()
CKS = {}
MEM = os.path.join(root, "mem")
KEY = "fw_TESTKEY_" + "q7" * 12   # made up; must appear nowhere but the stand-in's Authorization header


class FakeFW:
    """A stand-in for api.fireworks.ai behind fireworks.Client's transport. mode: "ok" (lines "HY<id> <source>"),
    "fenced" (the same in a ```json fence), "columnar" ({"start": [...], "text": [...]}), "down" (503), "timeout"
    (no answer), "refuse" (400, a content refusal). `plan`: modes for the next requests, then `mode`."""

    def __init__(self):
        self.mode, self.plan, self.seen, self.auth = "ok", [], [], []
        self.lock = threading.Lock()

    def __call__(self, url, data, headers, timeout):
        body = json.loads(data)
        with self.lock:
            self.seen.append(body)
            self.auth.append(headers.get("Authorization"))
            mode = self.plan.pop(0) if self.plan else self.mode
        if mode == "down":
            return 503, b'{"error": "service unavailable"}', {}
        if mode == "timeout":
            raise TimeoutError("timed out")
        if mode == "refuse":
            return 400, b'{"error": "the request was rejected"}', {}
        text = fake.reply_for({"messages": body["messages"]})
        d = json.loads(text)
        # (Latin letters only: a line that kept the source's script would be asked again, one more request per page)
        lines = [{"id": x["id"], "text": f"HY{x['id']} made-up line {x['id']}"} for x in d.get("lines", [])]
        if mode == "columnar":
            out = json.dumps({"start": [x["text"][:2] for x in lines], "text": [x["text"] for x in lines]},
                             ensure_ascii=False)
        else:
            out = json.dumps({"lines": lines, "names": d.get("names", [])}, ensure_ascii=False)
            if mode == "fenced":
                out = "```json\n" + out + "\n```"
        reply = {"choices": [{"message": {"content": out}, "finish_reason": "stop"}],
                 "usage": {"prompt_tokens": 50, "completion_tokens": 10}}
        return 200, json.dumps(reply).encode(), {}

    def calls(self):
        return len(self.seen)


fw = FakeFW()


def hy4_factory(transport=None, key=KEY):
    return lambda: fireworks.Client((lambda: key) if key else None, transport=transport or fw, sleep=lambda s: None)


client = r2sync.FolderClient(os.path.join(root, "store"))
store = (client, B)
cfg = make_cfg(os.path.join(root, "container"), fake.url)
cfg["features"]["translators"] = ["gemma", "hy4"]   # the hosted container's TRANSAPP_FEATURES_TRANSLATORS
cfg_local = make_cfg(os.path.join(root, "local"), fake.url)   # the default: this app's own model only
SESS = []


def factory(cfg_t, user, on_event, log_):
    s = headless.Session(cfg_t, user=user, on_event=on_event, log=lambda *a: None)
    SESS.append(s)
    return s


def opened(key):
    parts = key.split("/", 3)
    return crypt.decrypt_bytes(CKS[parts[2]], client.get_object(Bucket=B, Key=key)["Body"].read(), parts[2], parts[3])


def ojson(key):
    return json.loads(opened(key))


def status(ch):
    return json.loads(client.get_object(Bucket=B, Key=ch + "status.json")["Body"].read())


def task(user, job, action, fields=None, **extra):
    ck = CKS.setdefault(job, os.urandom(32))
    env = crypt.seal_task(PUB, ck, user, job, action, fields or {}, None)
    out = {"user": user, "job": job, "action": action, "envelope": env, "arrived": int(time.time())}
    out.update(extra)
    return out


def run(tk, c=None, hy4=None, **kw):
    return pipeline.work(tk, store, c or cfg, [PEM], session_factory=factory, throttle=0.2, log=log, mem_dir=MEM,
                         require_memory=False, build="abc123", hy4=hy4 if hy4 is not None else hy4_factory(), **kw)


def upload(user, job, n):
    ck = CKS.setdefault(job, os.urandom(32))
    man = {"v": 1, "title": "made-up project", "files": []}
    for i in range(1, n + 1):
        obj = f"f{i:03d}"
        data = page_png(label=str(i))
        client.put_object(Bucket=B, Key=f"in/{user}/{job}/{obj}", Body=crypt.encrypt_bytes(ck, data, job, obj))
        man["files"].append({"obj": obj, "name": f"made-up page {i}.png", "size": len(data)})
    client.put_object(Bucket=B, Key=f"in/{user}/{job}/manifest", Body=crypt.encrypt_json(ck, man, job, "manifest"))


def lines_of(ch, page):
    return {k: (v.get("tr") or "") for k, v in (ojson(ch + f"trans/{page}.json").get("units") or {}).items()}


def start(job, n=3, options=None, **kw):
    upload(U, job, n)
    return run(task(U, job, "start", {"title": "made-up project"}, options={"src": "ja", "dst": "en", **(options or {})}),
               **kw)


U = "u-1"

# ---- the choice in the core (transapp.translator_choice)
tc = translator_choice
check(tc.offered(cfg_local) == ("gemma",) and not tc.on(cfg_local) and tc.offered(cfg) == ("gemma", "hy4") and tc.on(cfg),
      "offered: gemma only by default (the local app); gemma + hy4 where [features] translators names it")
check(tc.offered({"features": {"translators": "gemma hy4"}}) == ("gemma", "hy4")
      and tc.offered({"features": {"translators": "hy4"}}) == ("gemma", "hy4")
      and tc.offered({"features": {"translators": ["other"]}}) == ("gemma",), "offered: a text or a list; unknown names ignored")
check(tc.resolve({}, {}, cfg) == {} and tc.resolve({"translator": "gemma"}, {}, cfg) == {}
      and tc.resolve({"translator": "hy4"}, {}, cfg) == {"translator": "hy4"}
      and tc.resolve({}, {"translator": "hy4"}, cfg) == {"translator": "hy4"}
      and tc.resolve({"translator": "gemma"}, {"translator": "hy4"}, cfg) == {},
      "resolve: given > the saved default > gemma; only hy4 is written")
check(tc.resolve({}, {"translator": "hy4"}, cfg_local) == {}, "resolve: a saved hy4 default where hy4 is not offered: gemma")
for bad, c_ in (("hy4", cfg_local), ("gpt", cfg), (3, cfg)):
    try:
        tc.resolve({"translator": bad}, {}, c_)
        check(False, f"resolve refuses {bad!r}")
    except ValueError as e:
        check(str(e).startswith("translator:") and pipeline.error_code_of(str(e)) == "bad_options",
              f"resolve refuses {bad!r} ({'not offered' if c_ is cfg_local else 'unknown'}): bad_options")
check(tc.of({"options": {"translator": "hy4"}}) == "hy4" and tc.of({"options": {}}) == "gemma" and tc.of(None) == "gemma"
      and tc.of({"options": {"translator": "x"}}) == "gemma", "of(job): hy4 or gemma")
check(pipeline.TRANSLATORS == tc.CHOICES and pipeline.TRANSLATOR_DEFAULT == tc.DEFAULT, "pipeline's words = the core's")

# ---- the checks of a task (the clear word and the sealed answer)
def refused(fn, code):
    try:
        fn()
        return False
    except pipeline.TaskError as e:
        return e.code == code


tk = task(U, "20261208-090000_aaaaaa", "continue", translator="gemma")
check(pipeline.check_task(tk)["translator"] == "gemma", "check_task: a continue with translator gemma")
check(refused(lambda: pipeline.check_task(task(U, "20261208-090000_aaaaaa", "continue", translator="hy4")), "bad_task")
      and refused(lambda: pipeline.check_task(task(U, "20261208-090000_aaaaaa", "start", translator="gemma")), "bad_task")
      and refused(lambda: pipeline.check_task(task(U, "20261208-090000_aaaaaa", "edit", translator="gemma")), "bad_task")
      and refused(lambda: pipeline.check_task(task(U, "20261208-090000_aaaaaa", "continue", translator="gemma",
                                                   finish_rest=True)), "bad_task"),
      "check_task refuses translator hy4, on a start / an edit, or with finish_rest")
check(pipeline.check_fields("continue", {"translator": "gemma"}) == {"translator": "gemma"}
      and refused(lambda: pipeline.check_fields("continue", {"translator": "hy4"}), "bad_task")
      and refused(lambda: pipeline.check_fields("continue", {"translator": "gemma", "finish": "app"}), "bad_task")
      and refused(lambda: pipeline.check_fields("edit", {"translator": "gemma", "page": "001", "units": []}), "bad_task")
      and refused(lambda: pipeline.check_fields("redo", {"translator": "gemma", "page": "001", "what": "translate"}),
                  "bad_task"), "check_fields: the sealed switch on a continue only, gemma only, alone")

# ---- a Gemma project (the default): Hy4 never asked
J0 = "20261208-100000_gemma0"
CH0 = f"ch/{U}/{J0}/"
n_fw, n_llm = fw.calls(), len(fake.page_requests())
res = start(J0)
check(res["ok"] and res["state"] == "done" and "hy4" not in res and fw.calls() == n_fw
      and len(fake.page_requests()) > n_llm, f"a Gemma project: done, every translation by this app's model ({res})")
job = ojson(CH0 + "job.json")
check("translator" not in job["options"] and "tr_hy4" not in status(CH0)
      and all(t.startswith("TR") for t in lines_of(CH0, "001").values()), "its options and status.json as before (no translator, no tr_hy4)")

# ---- a Hy4 project: every translation goes to Hy4, the reading stays here
J1 = "20261208-100000_hy4one"
CH1 = f"ch/{U}/{J1}/"
n_fw, n_llm = fw.calls(), len(fake.page_requests())
LOG.clear()
res = start(J1, options={"translator": "hy4"})
st = status(CH1)
check(res["ok"] and res["state"] == "done" and fw.calls() > n_fw and len(fake.page_requests()) == n_llm,
      f"a Hy4 project: done, its translations by Hy4, none by this app's model ({res.get('state')}, {res.get('error_code')})")
check(ojson(CH1 + "job.json")["options"].get("translator") == "hy4", "job.json (sealed): options.translator hy4")
check(all(t.startswith("HY") for p in ("001", "002", "003") for t in lines_of(CH1, p).values()), "every line is Hy4's")
check(st.get("tr_hy4") == 3 and st["n_done"] == 3 and set(st) == set(r2sync.STATUS_KEYS) | {"tr_hy4"},
      f"status.json: tr_hy4 = the 3 lettered pages, nothing else new ({st})")
u = res.get("hy4") or {}
check(u.get("calls", 0) >= 3 and u.get("tokens_in") == 50 * u["calls"] and u.get("failed") == 0
      and all(isinstance(v, (int, float)) for v in u.values()), f"work() returns Hy4's counts, numbers only ({u})")
check(any("hy4" in line and "call(s)" in line for line in LOG), "the job's line names the Hy4 counts")
body = fw.seen[-1]
check(body["model"] == fireworks.MODELS["hy4"]["id"] and body["chat_template_kwargs"] == {"enable_thinking": False}
      and "response_format" not in body, "the request: hy4-flash, thinking off, no grammar")
check(any(isinstance(m.get("content"), list) and any(p.get("type") == "image_url" for p in m["content"])
          for m in body["messages"]), "the page picture goes to Hy4 as a vision part")
check(SESS and not isinstance(SESS[-1].jobs.llm, fireworks.Router), "after the task the core's own runner is back")

# every redo of the project: Hy4
n_fw, n_llm = fw.calls(), len(fake.page_requests())
res = run(task(U, J1, "redo", {"page": "002", "what": "translate"}))
check(res["ok"] and fw.calls() > n_fw and len(fake.page_requests()) == n_llm, "🈂 re-translate a page: Hy4")
n_fw, n_llm = fw.calls(), len(fake.page_requests())
res = run(task(U, J1, "edit", {"page": "003", "units": [{"id": 1, "retranslate": True}]}))
check(res["ok"] and fw.calls() > n_fw and len(fake.page_requests()) == n_llm and lines_of(CH1, "003")["1"].startswith("HY"),
      f"a line's re-translate: Hy4 ({res.get('state')}, {res.get('error_code')})")
n_fw, n_llm = fw.calls(), len(fake.page_requests())
res = run(task(U, J1, "edit", {"page": "001", "addbox": {"box": [20, 30, 140, 90], "src": "made-up added"}}))
check(res["ok"] and fw.calls() > n_fw and len(fake.page_requests()) == n_llm, f"an added box's translation: Hy4 ({res.get('error_code')})")

# "Finish the rest" of a Hy4 project whose pages waited for the person's AI agent: Hy4 translates them
J5 = "20261208-100000_hy4fini"
CH5 = f"ch/{U}/{J5}/"
n_fw, n_llm = fw.calls(), len(fake.page_requests())
res = start(J5, n=2, options={"translator": "hy4", "who": "agent"})
st = status(CH5)
check(res["ok"] and st["state"] == "awaiting" and fw.calls() == n_fw and st.get("tr_hy4", 0) == 0,
      f"a Hy4 project for the AI agent: waiting, Hy4 not asked yet ({st['state']}, {st.get('note_code')})")
res = run(task(U, J5, "continue", {"finish": "app"}, finish_rest=True))
st = status(CH5)
check(res["ok"] and st["state"] == "done" and fw.calls() > n_fw and len(fake.page_requests()) == n_llm
      and all(t.startswith("HY") for p in ("001", "002") for t in lines_of(CH5, p).values()) and st.get("tr_hy4") == 2,
      f"Finish the rest: Hy4 translated the waiting pages, tr_hy4 2 ({res.get('state')}, {res.get('error_code')}, {st.get('tr_hy4')})")

# fenced and columnar replies
for mode in ("fenced", "columnar"):
    fw.mode = mode
    jm = f"20261208-100000_hy4{mode[:3]}"
    res = start(jm, n=2, options={"translator": "hy4"})
    fw.mode = "ok"
    ok_lines = all(t.startswith("HY") and len(t) > 3 for p in ("001", "002") for t in lines_of(f"ch/{U}/{jm}/", p).values())
    check(res["ok"] and ok_lines, f"a {mode} reply: read into the right lines ({res.get('state')})")

# ---- the outage: the project pauses, the page asks
fw.mode = "down"
res = start("20261208-100000_gemmdwn", n=1)
fw.mode = "ok"
check(res["ok"], "a Gemma project while Hy4 is down: unaffected")

J2 = "20261208-100000_hy4dwn2"
CH2 = f"ch/{U}/{J2}/"
fw.mode, fw.plan = "down", ["ok"]   # the first page's request answers, then Hy4 is gone
n_llm = len(fake.page_requests())
n0 = fw.calls()
res = start(J2, options={"translator": "hy4"})
st, job = status(CH2), ojson(CH2 + "job.json")
check(fw.calls() - n0 == 2 + fireworks.RETRIES, f"page 1 answered at once, page 2 tried {1 + fireworks.RETRIES} times")
check(not res["ok"] and res["state"] == "failed" and res["error_code"] == pipeline.HY4_DOWN and st["error_code"] == "hy4_down"
      and st["state"] == "failed", f"Hy4 down: the project pauses (failed, hy4_down) ({res.get('state')}, {res.get('error_code')})")
check("Hy4 Flash is not reachable right now" in (job.get("error") or "") and len(fake.page_requests()) == n_llm,
      "the sealed sentence says so; no silent switch to this app's model")
check(st["n_done"] == 1 and st.get("tr_hy4") == 1, f"what was lettered before stays (1 page, tr_hy4 1) ({st})")
# no answer = stays paused; a later task asks again while Hy4 is still down
res = run(task(U, J2, "continue"))
check(not res["ok"] and res["error_code"] == "hy4_down" and status(CH2)["n_done"] == 1,
      "a plain continue while Hy4 is still down: paused again, the page asks again")
# the clear word and the sealed answer must agree
st0 = status(CH2)
for tk_, why in ((task(U, J2, "continue", {"translator": "gemma"}), "sealed without the clear word"),
                 (task(U, J2, "continue", {}, translator="gemma"), "the clear word without the sealed answer")):
    res = run(tk_)
    check(not res["ok"] and res["error_code"] == "bad_task" and status(CH2)["state"] == st0["state"]
          and status(CH2)["error_code"] == st0["error_code"]
          and ojson(CH2 + "job.json")["options"].get("translator") == "hy4", f"a switch {why}: refused, nothing changed")
# the confirm: this app's model from now on
fw.mode = "down"
n_fw, n_llm = fw.calls(), len(fake.page_requests())
res = run(task(U, J2, "continue", {"translator": "gemma"}, translator="gemma"))
fw.mode = "ok"
st, job = status(CH2), ojson(CH2 + "job.json")
check(res["ok"] and res["state"] == "done" and fw.calls() == n_fw and len(fake.page_requests()) > n_llm,
      f"the switch: done with this app's model, Hy4 not asked ({res.get('state')}, {res.get('error_code')})")
check("translator" not in job["options"] and job.get("hy4_done") == 1 and len(job.get("translator_log") or []) == 1
      and job["translator_log"][0]["from"] == "hy4" and job["translator_log"][0]["to"] == "gemma",
      "job.json: the choice changed, the switch recorded (translator_log), Hy4's page count kept (hy4_done)")
check(st["n_done"] == 3 and st.get("tr_hy4") == 1, f"status.json: 3 pages, the 1 Hy4 page keeps its count ({st})")
check(lines_of(CH2, "001")["1"].startswith("HY") and lines_of(CH2, "003")["1"].startswith("TR"),
      "Hy4's page kept its lines, the rest are this app's")
res = run(task(U, J2, "redo", {"page": "002", "what": "translate"}))
check(res["ok"] and fw.calls() == n_fw, "after the switch every redo is this app's model")
res = run(task(U, J2, "continue", {"translator": "gemma"}, translator="gemma"))
check(not res["ok"] and res["error_code"] == "bad_task" and status(CH2)["state"] == "done",
      "a second switch (the project no longer uses Hy4): refused, it stays done")

# a timeout after the retries and a service without a key: the same pause
tfw = FakeFW()
tfw.mode = "timeout"
for i, (why, h) in enumerate((("a timeout after the retries", hy4_factory(tfw)),
                              ("no key on the service", hy4_factory(key=None)),
                              ("no Hy4 client at all", lambda: None))):
    nt = tfw.calls()
    res = start(f"20261208-100000_hy4to{i}", n=1, options={"translator": "hy4"}, hy4=h)
    check(not res["ok"] and res["error_code"] == "hy4_down", f"{why}: paused with hy4_down ({res.get('error_code')})")
    if i == 0:
        check(tfw.calls() - nt == 1 + fireworks.RETRIES, f"the timeout was tried {1 + fireworks.RETRIES} times, then the pause")

# a finished project whose line re-translate meets the outage: it stays finished, the code tells the page
fw.mode = "down"
res = run(task(U, J1, "edit", {"page": "002", "units": [{"id": 1, "retranslate": True}]}))
fw.mode = "ok"
st = status(CH1)
check(not res["ok"] and res["error_code"] == "hy4_down" and st["state"] == "done" and st["error_code"] == "hy4_down",
      f"a finished project's line re-translate while Hy4 is down: still done, hy4_down for the question ({st})")
res = run(task(U, J1, "continue", {"translator": "gemma"}, translator="gemma"))
job, st = ojson(CH1 + "job.json"), status(CH1)
check(res["ok"] and res["state"] == "done" and "translator" not in job["options"] and job.get("hy4_done") == 3
      and st.get("tr_hy4") == 3, f"its switch: nothing to run, the choice changed, its 3 Hy4 pages keep their count ({st})")

# ---- a refusal that is no outage: no lines, marked; the project is not failed
J3 = "20261208-100000_hy4refu"
CH3 = f"ch/{U}/{J3}/"
fw.mode = "refuse"
res = start(J3, n=1, options={"translator": "hy4"})
fw.mode = "ok"
tr3 = ojson(CH3 + "trans/001.json").get("units") or {}
lettered = [e for e in tr3.values() if not e.get("keep")]
kept = [e for e in tr3.values() if e.get("keep")]
check(res["ok"] and res["state"] == "done" and (res.get("hy4") or {}).get("refused", 0) >= 1
      and res["hy4"]["failed"] == res["hy4"]["refused"],
      f"Hy4's refusal: counted as a refusal, no outage, the project finishes ({res.get('state')}, {res.get('hy4')})")
check(lettered and all(not (e.get("tr") or "").strip() and "untranslated" in (e.get("faults") or []) for e in lettered)
      and all("untranslated" not in (e.get("faults") or []) for e in kept),
      "its lettered lines stay empty and each is marked untranslated (a line kept as drawn is not)")
fits = {str(u["id"]): (u.get("fit") or {}).get("faults") or [] for u in ojson(CH3 + "detail.enc")["pages"][0]["units"]}
check(all("untranslated" in fits[k] for k, e in tr3.items() if not e.get("keep")),
      f"the page shows the mark (the lettering report's faults, which the lines list reads) ({fits})")
# a Gemma project's empty line is as before (no new mark)
fake.lines = {1: "", 2: ""}
res = start("20261208-100000_gemmemp", n=1)
fake.lines = None
trg = ojson("ch/u-1/20261208-100000_gemmemp/trans/001.json").get("units") or {}
check(all("untranslated" not in (e.get("faults") or []) for e in trg.values()), "a Gemma project: no untranslated mark (unchanged)")

# ---- the local app (no hy4 offered): a request for Hy4 is refused
J4 = "20261208-100000_hy4locl"
res = start(J4, n=1, options={"translator": "hy4"}, c=cfg_local)
check(not res["ok"] and res["error_code"] == "bad_options", f"where Hy4 is not offered: refused, bad_options ({res.get('error_code')})")

# ---- the key: only in the stand-in's Authorization header
blob = json.dumps(LOG) + json.dumps(res)
store_hit = []
for o in client.list_objects_v2(Bucket=B, Prefix="", MaxKeys=100000)["Contents"]:
    if KEY.encode() in client.get_object(Bucket=B, Key=o["Key"])["Body"].read():
        store_hit.append(o["Key"])
check(KEY not in blob and not store_hit and all(a == "Bearer " + KEY for a in fw.auth if a),
      "the key is in no log line, no work() answer, no stored object; only in the request's header")

seen_keys, bad = status_seen.problems()
check(not bad and {"tr_hy4"} <= seen_keys,
      f"verify_stored: every status.json written here, Hy4 projects included, is clear by the contract "
      f"({len(status_seen.SEEN)} writes, keys {sorted(seen_keys)}; {bad[:2]})")
fake.stop()
check.done()
