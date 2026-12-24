# SPDX-License-Identifier: AGPL-3.0-only
"""🙈 🗑 The page actions in the hosted service (deploy/pipeline.py around transapp.jobs set_hidden / delete_page, CONTRACT
§5.2): an edit task's sealed fields {page, page_action: "hide" | "show" | "delete", confirm?, who?}, with a folder-backed
store and the stand-ins (tests/fake_worker, tests/fake_llm). Checked: the strict field check (a name that is not a page's,
a list of pages, an over-long name, a path, an unknown action, a delete without confirm true, a hide with confirm, any key
more, mixed with lines / a history step / a multi-page edit, page_action or confirm on another action or in the clear:
refused, nothing pulled or written); hide / show as the mark in the sealed job.json and detail.enc (the clear task and
status.json say nothing of it: an "edit" with the same numbers), one history step each (↶ ↷ through the history's own edit
task), nothing lettered, only the small files sent; a hidden page counts as done in the clear n_done (a page hidden without
its picture never makes the project unfinished; shown again, ▶ Continue letters it); a page outside the project refused from
the listing; delete for good removes every stored object of the page (source, cleaned, lettered, masks, layout, lines,
history) and nothing of the others, leaves the browser's drawing objects to the page, keeps the project; the last page
refused (last_page) with the project as it was. Made-up pages; no model, no GPU, no network.
Usage: <python> tests/test_deploy_pageactions.py"""
import json
import os
import sys
import time

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..")))
from tests.fake_llm import Check, FakeLLM, make_cfg, page_png, tmp_root  # noqa: E402
from transapp import headless  # noqa: E402
from deploy import crypt, pipeline, r2sync  # noqa: E402

check = Check()
root = tmp_root("deploy_pa_")
fake = FakeLLM().start()
os.environ.pop("FAKE_WORKER_DELAY", None)
os.environ.pop("FAKE_WORKER_FAIL", None)
B = "bucket"
quiet = lambda *a: None   # noqa: E731
PEM, PUB = crypt.make_pipeline_keys()
CKS = {}
MEM = os.path.join(root, "mem")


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
    return headless.Session(cfg_t, user=user, on_event=on_event, log=quiet)


def run(tk):
    n0 = len(client.log)
    res = pipeline.work(tk, store, cfg, [PEM], session_factory=session, throttle=0.2, log=quiet, mem_dir=MEM,
                        require_memory=False, build="abc123")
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


def objects_of(ch, page):
    """Every stored project object of one page (not the browser's draw/): its files and its history folder."""
    out = []
    for k in client.keys(ch):
        rel = k[len(ch):]
        if rel.startswith("draw/") or "/" not in rel:
            continue
        top, rest = rel.split("/", 1)
        if rest.startswith(page + "/") or os.path.splitext(rest)[0].split("_")[0] == page or rest.startswith(page + "."):
            out.append(rel)
    return sorted(out)


def refused_check(fields, code, action="edit"):
    """check_fields alone: TaskError with that code, and the sentence does not repeat the page name sent."""
    try:
        pipeline.check_fields(action, fields)
    except pipeline.TaskError as e:
        page = fields.get("page")   # (the one value that names content: the sentence never repeats it)
        return e.code == code and not (isinstance(page, str) and len(page) > 2 and page in str(e))
    return False


U, J = "u-1", "20261130-120000_pageact"
CH = f"ch/{U}/{J}/"

# ---- the field check alone (before anything is pulled)
check(pipeline.check_fields("edit", {"page": "002", "page_action": "hide"}) == {"page": "002", "page_action": "hide"}
      and pipeline.check_fields("edit", {"page": "002", "page_action": "show", "who": "agent"}) == {"page": "002", "page_action": "show", "who": "agent"}
      and pipeline.check_fields("edit", {"page": "002", "page_action": "delete", "confirm": True})
      == {"page": "002", "page_action": "delete"}, "check_fields: hide, show (who agent), delete with confirm true pass, nothing else handed on")
BAD = [
    ({"page": "002", "page_action": "erase"}, "an unknown action"),
    ({"page": "002", "page_action": ["hide"]}, "an action that is not a text"),
    ({"page": "002", "page_action": "delete"}, "a delete without confirm"),
    ({"page": "002", "page_action": "delete", "confirm": "true"}, "a delete whose confirm is a text"),
    ({"page": "002", "page_action": "delete", "confirm": 1}, "a delete whose confirm is a number"),
    ({"page": "002", "page_action": "hide", "confirm": True}, "a hide with confirm"),
    ({"page": "002", "page_action": "hide", "units": [{"id": 1, "tr": "x"}]}, "with line edits"),
    ({"page": "002", "page_action": "hide", "panels": None}, "with panel frames"),
    ({"page": "002", "page_action": "hide", "history": "undo"}, "with a history step"),
    ({"page": "002", "page_action": "show", "step": "s0001"}, "with a step id"),
    ({"page": "002", "page_action": "hide", "hidden": ["001", "002"]}, "with a key of its own (a list of marks)"),
    ({"page": "002", "page_action": "hide", "what": "replace"}, "with what"),
    ({"edits": [], "page_action": "hide"}, "with a multi-page edit"),
    ({"page": ["001", "002"], "page_action": "hide"}, "naming several pages"),
    ({"page": "a" * 41, "page_action": "hide"}, "an over-long page name"),
    ({"page": "../002", "page_action": "delete", "confirm": True}, "a path as the page"),
    ({"page": "002/x", "page_action": "hide"}, "a separator in the page"),
    ({"page": "", "page_action": "hide"}, "an empty page"),
    ({"page_action": "hide"}, "no page"),
    ({"page": "002", "page_action": "hide", "who": "model"}, "who model"),
    ({"page": "002", "units": [{"id": 1, "tr": "x"}], "confirm": True}, "confirm on a line edit"),
]
for fields, why in BAD:
    check(refused_check(fields, "bad_task"), f"check_fields refuses {why} (bad_task, the sentence names no value)")
check(refused_check({"page": "002", "what": "translate", "page_action": "hide"}, "bad_task", "redo")
      and refused_check({"title": "made-up", "page_action": "hide"}, "bad_task", "start"),
      "page_action on a redo or a start: bad_task")
for k, v in (("page_action", "hide"), ("confirm", True)):
    try:
        pipeline.check_task(dict(task(U, J, "edit"), **{k: v}))
        clear = False
    except pipeline.TaskError as e:
        clear = e.code == "plain_fields"
    check(clear, f"{k} in the clear task: plain_fields (it travels only inside the envelope)")
check({"page_action", "confirm"} <= set(pipeline.PLAIN_FIELDS), "PLAIN_FIELDS holds page_action and confirm")

# ---- a finished project of three pages
upload(U, J, 3)
res, _ = run(task(U, J, "start", {"title": "made-up project"}, options={"src": "ja", "dst": "en"}))
check(res["ok"] and status(CH)["n_pages"] == 3 and status(CH)["n_done"] == 3, f"start: three pages lettered ({res.get('state')})")
st0 = status(CH)
out2 = client.raw(CH + "out/002.png")

# ---- hide page 002: the mark sealed, one history step, nothing lettered, the clear side as before
tk = task(U, J, "edit", {"page": "002", "page_action": "hide"})
clear = {k: v for k, v in tk.items() if k != "envelope"}
res, log = run(tk)
st = status(CH)
job = ojson(CH + "job.json")
p2 = page_of(CH, "002")
check(res["ok"] and res["state"] == "done" and job["hidden"] == ["002"] and p2["hidden"] is True
      and ojson(CH + "detail.enc")["hidden_pages"] == 1 and not page_of(CH, "001")["hidden"],
      f"hide: job.json hidden [002], the detail marks page 002 (hidden_pages 1) ({res['error_code']})")
check(p2["hist"]["steps"][-1]["what"] == "hide" and p2["hist"]["steps"][-1]["who"] == "user" and p2["hist"]["undo"],
      f"hide: one step of page 002's history, the user's ({[s['what'] for s in p2['hist']['steps']]})")
check(clear["action"] == "edit" and set(clear) == {"user", "job", "action", "arrived"} and "002" not in json.dumps({**clear, "arrived": 0})
      and "hide" not in json.dumps(tk["envelope"]) and (st["n_pages"], st["n_done"]) == (st0["n_pages"], st0["n_done"])
      and st["state"] == "done" and set(st) == set(r2sync.STATUS_KEYS),
      "the clear task is an edit naming no page and no action; status.json has the same numbers (3 / 3)")
check(res["pulled"]["lazy"] and client.raw(CH + "out/002.png") == out2 and set(written(log, CH)) <= {"job.json", "hist/002.json", "detail.enc", "status.json"}
      and not res["deleted"], f"hide: lazily pulled, nothing lettered; only job.json, the history index, detail and status sent ({written(log, CH)})")
n_steps = len(p2["hist"]["steps"])
res, log = run(task(U, J, "edit", {"page": "002", "page_action": "hide", "who": "agent"}))
check(res["ok"] and len(page_of(CH, "002")["hist"]["steps"]) == n_steps and ojson(CH + "job.json")["hidden"] == ["002"],
      "hide of a hidden page: done, no new step")

# ---- ↶ ↷ the hide through the history's own edit task
res, _ = run(task(U, J, "edit", {"page": "002", "history": "undo"}))
check(res["ok"] and ojson(CH + "job.json").get("hidden") == [] and page_of(CH, "002")["hidden"] is False
      and page_of(CH, "002")["hist"]["steps"][-1]["undone"], "↶ of the hide: page 002 shown again, the step undone")
res, _ = run(task(U, J, "edit", {"page": "002", "history": "redo"}))
check(res["ok"] and ojson(CH + "job.json")["hidden"] == ["002"] and page_of(CH, "002")["hidden"] is True, "↷: hidden again")

# ---- a hidden page without its lettered picture (e.g. its picture lost): counted done in the clear status, so the
# project stays finished (the Worker takes edits); ▶ Continue does not letter it; shown again, it is unfinished until
# ▶ Continue letters it
client.delete_object(Bucket=B, Key=CH + "out/002.png")
res, log = run(task(U, J, "continue"))
st = status(CH)
check(res["ok"] and st["state"] == "done" and (st["n_pages"], st["n_done"]) == (3, 3) and CH + "out/002.png" not in client.keys(CH),
      f"continue with page 002 hidden and its picture gone: done, n_done 3 of 3 (the hidden page counts), page 002 not lettered ({st['n_done']})")
res, _ = run(task(U, J, "edit", {"page": "002", "page_action": "show", "who": "agent"}))
st = status(CH)
p2 = page_of(CH, "002")
check(res["ok"] and ojson(CH + "job.json")["hidden"] == [] and not p2["hidden"] and (st["n_pages"], st["n_done"]) == (3, 2),
      f"show: the mark gone, the page not lettered, so 2 of 3 done (the Worker asks for ▶ Continue) ({st['n_done']})")
res, _ = run(task(U, J, "continue"))
st = status(CH)
check(res["ok"] and (st["n_pages"], st["n_done"]) == (3, 3) and CH + "out/002.png" in client.keys(CH), "▶ Continue letters the page shown again: 3 of 3")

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
          + ("" if fetched else ", no project object fetched"))


kept({"page": "009", "page_action": "hide"}, "no_such_page", fetched=False)
kept({"page": "009", "page_action": "delete", "confirm": True}, "no_such_page", fetched=False)
kept({"page": "002", "page_action": "delete"}, "bad_task", fetched=False)
kept({"page": "002", "page_action": "hide", "units": [{"id": 1, "tr": "x"}]}, "bad_task", fetched=False)
kept({"page": "../002", "page_action": "delete", "confirm": True}, "bad_task", fetched=False)

# ---- delete page 003 for good: every stored object of it goes, nothing of the others; the drawing is the page's
DRAW = {"draw/003.json": b"made-up drawing", "draw/003.mul.png": b"made-up layer"}
for rel, data in DRAW.items():
    client.put_object(Bucket=B, Key=CH + rel, Body=crypt.encrypt_bytes(CKS[J], data, J, rel))
res, _ = run(task(U, J, "edit", {"page": "002", "page_action": "hide"}))
gone3 = objects_of(CH, "003")
keep = {k: client.raw(k) for k in client.keys(CH) if k[len(CH):] not in gone3 and not k.endswith(("status.json", "detail.enc", "job.json"))
        and not k.startswith(CH + "draw/") and not k.startswith(CH + "fake_worker")}
res, log = run(task(U, J, "edit", {"page": "003", "page_action": "delete", "confirm": True, "who": "agent"}))
st, job, det = status(CH), ojson(CH + "job.json"), ojson(CH + "detail.enc")
print("   page 003's stored objects before the delete:", ", ".join(gone3))
check(res["ok"] and sorted(res["deleted"]) == gone3 and not objects_of(CH, "003")
      and {"src/003.png", "out/003.png", "clean/003.png", "trans/003.json", "layout/003.json", "hist/003.json"} <= set(gone3)
      and any(r.startswith("masks/003_") for r in gone3) and any(r.startswith("hist/003/") for r in gone3),
      f"delete: every stored object of page 003 removed: source, cleaned, lettered, masks, layout, lines, history ({len(gone3)} objects)")
check(all(client.raw(k) == v for k, v in keep.items()) and all(CH + rel in client.keys(CH) for rel in DRAW),
      "… nothing of pages 001 and 002 changed; the browser's drawing objects of 003 are left to the page (draw/ is never the job's)")
check([p["name"] for p in det["pages"]] == ["001", "002"] and (st["n_pages"], st["n_done"]) == (2, 2) and job["hidden"] == ["002"]
      and st["state"] == "done", f"the project keeps pages 001, 002 (002 still hidden); status 2 / 2 ({st['n_pages']} / {st['n_done']})")
kept({"page": "003", "page_action": "hide"}, "no_such_page", fetched=False)

# ---- a hidden page deleted: its mark goes with it; then the last page refused
res, log = run(task(U, J, "edit", {"page": "002", "page_action": "delete", "confirm": True}))
check(res["ok"] and ojson(CH + "job.json")["hidden"] == [] and [p["name"] for p in ojson(CH + "detail.enc")["pages"]] == ["001"]
      and not objects_of(CH, "002") and status(CH)["n_pages"] == 1, "a hidden page deleted: its mark goes with it, one page left")
kept({"page": "001", "page_action": "delete", "confirm": True}, "last_page")
check(page_of(CH, "001") is not None and CH + "src/001.png" in client.keys(CH), "the last page stays (a project keeps one: delete the project)")

fake.stop()
check.done()
