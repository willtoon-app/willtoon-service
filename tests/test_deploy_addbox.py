# SPDX-License-Identifier: AGPL-3.0-only
"""➕ The added text box and the leftover list in the hosted service (deploy/pipeline.py _check_addbox / _addbox
around transapp.headless.Session.addbox, detail_of's `left_list`; CONTRACT §5.2), with a folder-backed store and the
stand-ins (tests/fake_worker, tests/fake_llm). Checked: the strict field check (any key more, a box that is not four
numbers of at least 8 x 8 px, texts over 2000 characters or not text, an unknown kind, a "dry" preview, addbox on another
action or in the clear: refused, nothing pulled or written; the sentences name no value; the limits are the core's); a box
with both texts typed lettered in the same task (a `hand` line, one "addbox" step of the page's history, only that page's
files sent, lazily pulled); a box with nothing typed read and translated in the same task; ↶ Undo of it through the
history's own edit task; letters that the page's erase took and nobody read: read and translated by a blank box with the
same two requests, and an empty place asks for one reading, as ever; the clear task an "edit" naming nothing, status.json codes and counts only, no typed text in the
task's log lines; refusals that leave the finished project done as it was (a page outside the project from the listing, a
box off the page, a blank source line with a translator that takes no pictures: addbox_text before anything is written);
a lettering failure after the box was written: the project stays done (edit_failed); and each lettered page's leftover
list in the sealed detail, capped at 30 pieces and 100 characters a text (a longer one carried as ""), nothing of it in
the clear. Made-up pages and lines; no model, no GPU, no network.
Usage: <python> tests/test_deploy_addbox.py"""
import json
import os
import sys
import time

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..")))
from tests.fake_llm import Check, FakeLLM, make_cfg, page_png, tmp_root  # noqa: E402
from transapp import headless, jobs as core  # noqa: E402
from deploy import crypt, pipeline, r2sync  # noqa: E402

check = Check()
root = tmp_root("deploy_ab_")
fake = FakeLLM().start()
os.environ.pop("FAKE_WORKER_DELAY", None)
os.environ.pop("FAKE_WORKER_FAIL", None)
B = "bucket"
LOG = []
quiet = lambda *a: None   # noqa: E731
PEM, PUB = crypt.make_pipeline_keys()
CKS = {}
MEM = os.path.join(root, "mem")
SRC_TYPED, TR_TYPED = "made-up typed source 7", "made-up typed line 7"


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
VISION = {"on": True}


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
    s = headless.Session(cfg_t, user=user, on_event=on_event, log=quiet)
    s.llm.vision = VISION["on"]   # (the same runner the core's Jobs holds: a translator with / without pictures)
    return s


def run(tk):
    n0 = len(client.log)
    del LOG[:]
    res = pipeline.work(tk, store, cfg, [PEM], session_factory=session, throttle=0.2, log=lambda *a: LOG.append(" ".join(map(str, a))),
                        mem_dir=MEM, require_memory=False, build="abc123")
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


def page_of(ch, name):
    return next((p for p in ojson(ch + "detail.enc")["pages"] if p["name"] == name), None)


def written(log, ch):
    return sorted({k[len(ch):] for op, k in log if op == "put" and k.startswith(ch)})


def refused_check(fields, code, action="edit"):
    """check_fields alone: TaskError with that code, and the sentence repeats neither the page nor a text sent."""
    try:
        pipeline.check_fields(action, fields)
    except pipeline.TaskError as e:
        a = fields.get("addbox") if isinstance(fields.get("addbox"), dict) else {}
        named = [v for v in (fields.get("page"), a.get("src"), a.get("tr"), a.get("kind")) if isinstance(v, str) and len(v) > 2]
        return e.code == code and not any(v in str(e) for v in named)
    return False


U, J = "u-1", "20261208-120000_addbox"
CH = f"ch/{U}/{J}/"
BOX = [20, 30, 140, 90]

# ---- the field check alone (before anything is pulled)
check(pipeline.check_fields("edit", {"page": "002", "addbox": {"box": BOX}}) == {"page": "002", "addbox": {"box": BOX}}
      and pipeline.check_fields("edit", {"page": "002", "addbox": {"box": [1.5, 2, 30, 40.25], "src": " a ", "tr": "b", "kind": "sfx"}, "who": "agent"})
      == {"page": "002", "who": "agent", "addbox": {"box": [1.5, 2, 30, 40.25], "src": "a", "tr": "b", "kind": "sfx"}}
      and pipeline.check_fields("edit", {"page": "002", "addbox": {"box": BOX, "src": "  ", "tr": "", "kind": None}}) == {"page": "002", "addbox": {"box": BOX}},
      "check_fields: a box alone, with texts (trimmed), kind and who passes; blank texts and a null kind are left out")
BAD_TASK = [
    ({"page": "002", "addbox": {"box": BOX}, "units": [{"id": 1, "tr": "x"}]}, "with line edits"),
    ({"page": "002", "addbox": {"box": BOX}, "panels": None}, "with panel frames"),
    ({"page": "002", "addbox": {"box": BOX}, "history": "undo"}, "with a history step"),
    ({"page": "002", "addbox": {"box": BOX}, "step": "s0001"}, "with a step id"),
    ({"page": "002", "addbox": {"box": BOX}, "what": "replace"}, "with what"),
    ({"page": "002", "addbox": {"box": BOX}, "names": {}}, "with names"),
    ({"page": "002", "addbox": {"box": BOX}, "title": "made-up"}, "with a title"),
    ({"page": "002", "addbox": {"box": BOX}, "page_action": "hide"}, "with a page action"),
    ({"page": "002", "addbox": {"box": BOX}, "confirm": True}, "with confirm"),
    ({"page": "002", "addbox": {"box": BOX}, "boxes": [BOX]}, "with a key of its own"),
    ({"edits": [], "addbox": {"box": BOX}}, "with a multi-page edit"),
    ({"page": ["001", "002"], "addbox": {"box": BOX}}, "naming several pages"),
    ({"page": "a" * 41, "addbox": {"box": BOX}}, "an over-long page name"),
    ({"page": "../002", "addbox": {"box": BOX}}, "a path as the page"),
    ({"addbox": {"box": BOX}}, "no page"),
    ({"page": "002", "addbox": {"box": BOX}, "who": "model"}, "who model"),
]
for fields, why in BAD_TASK:
    check(refused_check(fields, "bad_task"), f"check_fields refuses an addbox {why} (bad_task, the sentence names no value)")
LONG = "x" * (pipeline.TR_MAX + 1)
BAD_EDIT = [
    ({"page": "002", "addbox": [20, 30, 140, 90]}, "addbox not an object"),
    ({"page": "002", "addbox": {}}, "addbox without its box"),
    ({"page": "002", "addbox": {"box": BOX, "dry": True}}, "a preview (dry)"),
    ({"page": "002", "addbox": {"box": BOX, "units": []}}, "a key of its own inside addbox"),
    ({"page": "002", "addbox": {"box": [20, 30, 140]}}, "three numbers"),
    ({"page": "002", "addbox": {"box": ["20", 30, 140, 90]}}, "a number as text"),
    ({"page": "002", "addbox": {"box": [True, 30, 140, 90]}}, "a boolean in the box"),
    ({"page": "002", "addbox": {"box": [20, 30, 25, 90]}}, "a box 5 px wide"),
    ({"page": "002", "addbox": {"box": [20, 30, 140, 37]}}, "a box 7 px high"),
    ({"page": "002", "addbox": {"box": [140, 30, 20, 90]}}, "x0 > x1"),
    ({"page": "002", "addbox": {"box": [20, 30, 1e7, 90]}}, "a number out of a page's reach"),
    ({"page": "002", "addbox": {"box": BOX, "src": LONG}}, "a source over 2000 characters"),
    ({"page": "002", "addbox": {"box": BOX, "tr": LONG}}, "a translation over 2000 characters"),
    ({"page": "002", "addbox": {"box": BOX, "src": ["made-up"]}}, "a source that is no text"),
    ({"page": "002", "addbox": {"box": BOX, "tr": 7}}, "a translation that is a number"),
    ({"page": "002", "addbox": {"box": BOX, "src": "made-up \ud800 source"}}, "a source with a lone surrogate"),
    ({"page": "002", "addbox": {"box": BOX, "kind": "picture"}}, "an unknown kind"),
]
for fields, why in BAD_EDIT:
    check(refused_check(fields, "bad_edit"), f"check_fields refuses {why} (bad_edit, the sentence names no value)")
check(refused_check({"page": "002", "what": "translate", "addbox": {"box": BOX}}, "bad_task", "redo")
      and refused_check({"title": "made-up", "addbox": {"box": BOX}}, "bad_task", "start")
      and refused_check({"addbox": {"box": BOX}}, "bad_task", "continue"),
      "addbox on a redo, a start or a continue: bad_task")
try:
    pipeline.check_task(dict(task(U, J, "edit"), addbox={"box": BOX}))
    clear = False
except pipeline.TaskError as e:
    clear = e.code == "plain_fields"
check(clear and "addbox" in pipeline.PLAIN_FIELDS, "addbox in the clear task: plain_fields (it travels only inside the envelope)")
check((pipeline.ADD_MIN, tuple(pipeline.ADD_KINDS), pipeline.TR_MAX) == (core.ADD_MIN, tuple(core.ADD_KINDS), core.TR_MAX),
      "the job's limits are the core's: the smallest side, the kinds, the text length")
check(pipeline.error_code_of(core.Busy(core.NOT_NOW).args[0]) == "busy" and pipeline.error_code_of(core.PAGE_WAITS) == "page_waiting"
      and pipeline.error_code_of("this box has no text and this project's translator model takes no pictures: type what the box says") == "addbox_text"
      and pipeline.error_code_of("this page has not been read yet: a box cannot be added to it") == "bad_edit"
      and pipeline.error_code_of('kind: "text" or "sfx"') == "bad_edit", "the core's addbox sentences become codes (no sentence travels)")

# ---- a finished project of three pages
upload(U, J, 3)
res, _ = run(task(U, J, "start", {"title": "made-up project"}, options={"src": "ja", "dst": "en"}))
check(res["ok"] and status(CH)["n_pages"] == 3 and status(CH)["n_done"] == 3, f"start: three pages lettered ({res.get('state')})")
st0 = status(CH)
out1, out2, out3 = (client.raw(CH + f"out/00{i}.png") for i in (1, 2, 3))
units2 = {u["id"] for u in page_of(CH, "002")["units"]}

# ---- a box with both texts typed: lettered in the same task, no model asked
asked0 = len(fake.requests)
tk = task(U, J, "edit", {"page": "002", "addbox": {"box": BOX, "src": SRC_TYPED, "tr": TR_TYPED}})
clear = {k: v for k, v in tk.items() if k != "envelope"}
res, log = run(tk)
st = status(CH)
p2 = page_of(CH, "002")
new = [u for u in p2["units"] if u["id"] not in units2]
check(res["ok"] and res["state"] == "done" and len(new) == 1 and new[0]["hand"] is True and new[0]["src"] == SRC_TYPED
      and new[0]["tr"] == TR_TYPED, f"typed box: one new hand line on page 002 with the typed texts ({res['error_code']}, {len(new)})")
check(p2["hist"]["steps"][-1]["what"] == "addbox" and p2["hist"]["steps"][-1]["who"] == "user" and p2["hist"]["undo"],
      f"… one 'addbox' step of page 002's history, the user's ({[s['what'] for s in p2['hist']['steps']]})")
check(len(fake.requests) == asked0, "… nothing asked of the translator (both texts were typed)")
check(client.raw(CH + "out/002.png") != out2 and client.raw(CH + "out/001.png") == out1 and client.raw(CH + "out/003.png") == out3,
      "… page 002 lettered again, pages 001 and 003 untouched")
page2 = [r for r in written(log, CH) if r not in ("job.json", "detail.enc", "status.json") and not r.startswith("fake_worker")]
check(res["pulled"]["lazy"] and page2 and all("002" in r for r in page2),
      f"… lazily pulled; besides job / detail / status only page 002's files sent ({written(log, CH)})")
txt = json.dumps(clear) + json.dumps(tk["envelope"]) + json.dumps(st) + json.dumps(res) + "\n".join(LOG)
check(clear["action"] == "edit" and set(clear) == {"user", "job", "action", "arrived"} and "002" not in json.dumps({**clear, "arrived": 0})
      and all(m not in txt for m in (SRC_TYPED, TR_TYPED, '"addbox"', '"box"', "[20, 30, 140, 90]"))
      and set(st) == set(r2sync.STATUS_KEYS) and st["state"] == "done" and (st["n_pages"], st["n_done"]) == (st0["n_pages"], st0["n_done"]),
      "the clear task is an edit naming nothing; no typed text, box or field name in the envelope, status.json, the answer or the log")

# ---- a box with nothing typed: read and translated in the same task (a translator that takes pictures); who agent
asked0 = len(fake.requests)
units1 = {u["id"] for u in page_of(CH, "001")["units"]}
res, log = run(task(U, J, "edit", {"page": "001", "addbox": {"box": [40, 900, 300, 1000]}, "who": "agent"}))
p1 = page_of(CH, "001")
new = [u for u in p1["units"] if u["id"] not in units1]
check(res["ok"] and len(new) == 1 and new[0]["hand"] and (new[0]["src"] or "").strip() and (new[0]["tr"] or "").strip()
      and not new[0]["pending"] and len(fake.requests) > asked0,
      f"blank box: read from its crop and translated in the same task, lettered ({res['error_code']}, {new[0]['src'] if new else None!r})")
steps1 = [(s["who"], s["what"], s.get("undone")) for s in p1["hist"]["steps"]]
check(any(s[:2] == ("agent", "addbox") for s in steps1) and status(CH)["state"] == "done",
      f"… one 'addbox' step labelled the agent's; the project done ({steps1}, {status(CH)['state']})")
added1 = new[0]["id"] if new else None

# ---- ↶ Undo of it through the history's own edit task (as on your own PC, a box whose translation the run wrote is two
# steps: "addbox", then the run's "line"; one ↶ per step)
res, _ = run(task(U, J, "edit", {"page": "001", "history": "undo"}))
res2, _ = run(task(U, J, "edit", {"page": "001", "history": "undo"})) if res["ok"] and steps1[-1][1] == "line" else (res, None)
h1 = page_of(CH, "001")["hist"]
check(res["ok"] and res2["ok"] and added1 not in {u["id"] for u in page_of(CH, "001")["units"]} and all(s["undone"] for s in h1["steps"][-len(steps1):]),
      f"↶ Undo: the added line is gone, its steps undone ({res2['error_code']}, {[(s['what'], s.get('undone')) for s in h1['steps']]})")

# ---- letters the page's erase has taken already and nobody read: the stand-in look finds none on the erased page, the reader
#      sees the page as it came; and an empty place. What is asked for = what is paid: the same requests as for any blank box
def asked_kinds(n):
    return ["read" if ((b.get("response_format") or {}).get("json_schema") or {}).get("name") == "page_read" else "translate" for b in fake.requests[n:]]


for title, box, how, blank, want in (("letters erased already", [40, 900, 300, 1000], "gone", False, ["read", "translate"]),
                                     ("letters that the look does not find", [40, 900, 310, 1000], "1", False, ["read", "translate"]),
                                     ("an empty place", [40, 760, 300, 860], "1", True, ["read"])):
    os.environ["FAKE_BOX_NONE"], fake.reads_nothing, asked0 = how, blank, len(fake.requests)
    try:
        had = {u["id"] for u in page_of(CH, "001")["units"]}
        res, _ = run(task(U, J, "edit", {"page": "001", "addbox": {"box": box}}))
    finally:
        os.environ.pop("FAKE_BOX_NONE", None)
        fake.reads_nothing = False
    new = [u for u in page_of(CH, "001")["units"] if u["id"] not in had]
    check(res["ok"] and len(new) == 1 and asked_kinds(asked0) == want, f"{title}, a blank box: asked for {asked_kinds(asked0)} ({res['error_code']})")
    check(bool(new) and bool(new[0].get("no_letters")) is (how == "1") and bool((new[0]["src"] or "").strip()) is not blank,
          f"… the line {'has no reading' if blank else 'has its reading'}, and {'says that no letters were found' if how == '1' else 'nothing says that there were no letters'}")

# ---- the translation typed, the original left blank: nothing is asked for, never more than for a blank box
had, asked0 = {u["id"] for u in page_of(CH, "001")["units"]}, len(fake.requests)
res, _ = run(task(U, J, "edit", {"page": "001", "addbox": {"box": [40, 640, 300, 740], "tr": TR_TYPED}}))
new = [u for u in page_of(CH, "001")["units"] if u["id"] not in had]
check(res["ok"] and len(new) == 1 and new[0]["tr"] == TR_TYPED and not (new[0]["src"] or "").strip() and not new[0]["pending"] and asked_kinds(asked0) == [],
      f"a typed translation alone: added as it is, asked for {asked_kinds(asked0)} ({res['error_code']})")


# ---- refusals: the project stays done as it was, status.json only
def kept(fields, code, fetched=True):
    before = {k: client.raw(k) for k in client.keys(CH) if k != CH + "status.json"}
    res, log = run(task(U, J, "edit", fields))
    st = status(CH)
    same = {k: client.raw(k) for k in client.keys(CH) if k != CH + "status.json"} == before \
        and {k for op, k in log if op in ("put", "del")} == {CH + "status.json"}
    gets = [k for op, k in log if op == "get" and k.startswith(CH) and not k.endswith(("status.json", "detail.enc"))]
    ok = res["state"] == "done" and res["error_code"] == code and st["state"] == "done" and st["error_code"] == code \
        and st["note_code"] == "edit_failed" and same and (fetched or not gets)
    check(ok, f"{json.dumps(fields)[:90]}: refused ({code}), the project done as it was, status.json only"
          + ("" if fetched else ", no project object fetched") + f" [{res['error_code']}]")


kept({"page": "009", "addbox": {"box": BOX}}, "no_such_page", fetched=False)
kept({"page": "002", "addbox": {"box": BOX, "dry": True}}, "bad_edit", fetched=False)
kept({"page": "002", "addbox": {"box": BOX}, "units": []}, "bad_task", fetched=False)
kept({"page": "002", "addbox": {"box": [5000, 5000, 5100, 5100]}}, "bad_edit")   # off the page (the core's frame rule)
VISION["on"] = False
kept({"page": "002", "addbox": {"box": [40, 600, 300, 700]}}, "addbox_text")   # nothing typed, no pictures: type it
res, _ = run(task(U, J, "edit", {"page": "003", "addbox": {"box": [40, 600, 300, 700], "src": SRC_TYPED}}))
check(res["ok"] and any(u["hand"] and u["src"] == SRC_TYPED and (u["tr"] or "").strip() for u in page_of(CH, "003")["units"]),
      f"a typed source with a translator that takes no pictures: only translated, lettered ({res['error_code']})")
VISION["on"] = True

# ---- the lettering fails after the box was written: the finished project stays done (edit_failed), detail as it was
d_before = ojson(CH + "detail.enc")
os.environ["FAKE_WORKER_FAIL"] = "typeset"
res, _ = run(task(U, J, "edit", {"page": "001", "addbox": {"box": [40, 600, 300, 700], "src": "s", "tr": "t"}}))
os.environ.pop("FAKE_WORKER_FAIL", None)
st, d_after = status(CH), ojson(CH + "detail.enc")
check(not res["ok"] and st["state"] == "done" and st["note_code"] == "edit_failed" and st["error_code"]
      and [len(p["units"]) for p in d_after["pages"]] == [len(p["units"]) for p in d_before["pages"]],
      f"a lettering failure after the write: the project done as it was, note_code edit_failed ({st['error_code']})")

# ---- the leftover list in the sealed detail: bounded, nothing of it in the clear
long_text = "made-up leftover " + "z" * 120
pieces = [{"box": [10 + i, 20, 60 + i, 50], "text": long_text if i == 3 else f"made-up leftover {i}", "score": 0.8} for i in range(40)]
rel = "out/003_left.json"
client.put_object(Bucket=B, Key=CH + rel, Body=crypt.encrypt_json(CKS[J], {"rev": 5, "v": 3, "left": pieces}, J, rel))
client.put_object(Bucket=B, Key=CH + "out/001_left.json", Body=crypt.encrypt_bytes(CKS[J], b"{not json", J, "out/001_left.json"))
res, log = run(task(U, J, "edit", {"page": "002", "addbox": {"box": [40, 600, 300, 700], "src": "s2", "tr": "t2"}}))
p3, p1, p2 = page_of(CH, "003"), page_of(CH, "001"), page_of(CH, "002")
ll = p3.get("left_list") or []
check(res["ok"] and p3["left"] == 40 and p3["left_rev"] == 5 and len(ll) == pipeline.LEFT_MAX == 30
      and all(set(e) == {"box", "text", "score"} for e in ll) and ll[0]["text"] == "made-up leftover 0" and ll[3]["text"] == ""
      and ll[0]["box"] == [10, 20, 60, 50] and all(isinstance(v, int) for e in ll for v in e["box"]),
      f"page 003: left 40 in all, left_list capped at 30, the 120-character text carried as \"\" ({p3.get('left')}, {len(ll)})")
check(p3.get("left_v") == p2.get("left_v") == 3, f"…and beside each list the rule it was read by ({p3.get('left_v')}, {p2.get('left_v')})")
check(p1.get("left_list") == [] and p1["left_rev"] == 0 and p2.get("left_list") == [],
      "a damaged leftover file and a page never checked: an empty list (left_rev 0 = never checked)")
txt = json.dumps(status(CH)) + json.dumps(res) + "\n".join(LOG)
check("made-up leftover" not in txt and "left" not in json.dumps(status(CH)),
      "nothing of the leftover list in status.json, the answer or the log")
# an answer of the days when the finished page was read (no rule in it), in a project from Japanese: the next detail names nothing of it
src = page_of(CH, "003") and ojson(CH + "detail.enc")["options"]["src"]
client.put_object(Bucket=B, Key=CH + rel, Body=crypt.encrypt_json(CKS[J], {"rev": 6, "left": pieces}, J, rel))
res, log = run(task(U, J, "edit", {"page": "002", "addbox": {"box": [320, 600, 580, 700], "src": "s3", "tr": "t3"}}))
p3 = page_of(CH, "003")
check(res["ok"] and src == "ja" and (p3["left"], p3["left_rev"], p3.get("left_list")) == (0, 0, []),
      f"an old answer in a project from {src}: never checked, no piece ({p3['left']}, {p3['left_rev']}, {len(p3.get('left_list') or [])})")
det_raw = client.raw(CH + "detail.enc")
check(b"made-up leftover" not in det_raw and b"left_list" not in det_raw, "the detail holding it is sealed (no text readable in the stored bytes)")

fake.stop()
check.done()
