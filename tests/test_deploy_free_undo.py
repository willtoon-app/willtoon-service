# SPDX-License-Identifier: AGPL-3.0-only
"""➕ ↶ of an added box from its undo record, pricing v2 (deploy/pipeline.py _box_swap / _Bill.fix_gate; transapp
history.py box_*, jobs.py box_* / history_box, headless.py keep_box_undo; CONTRACT §5.2 "↶ of an added box"), with a
real pipeline.work, the headless session, the stand-in worker and model: a box added to a lettered page keeps the
page's files as they were (hist/<page>/<id>.box.json + its blobs, sealed and stored like every snapshot); ↶ of that step
while it is the page's newest and the page is exactly as the box left it puts them back - nothing erased or lettered
(the stand-in worker would fail), no fix, nothing counted - and ↷ right after it the same way. The box keeps its place
(add, ↶, add another: the next place; never one place twice), and a box added again at the same frame is a new box (a
new id: the next free place, then the paid edit, a bought place too; with Hy4 no call for a refused add; only ↷ of its
own step brings the old box back; the security test's 6-round loop round for round); a bought (4th) box is not
refunded. A later Apply / Find and Replace / re-translate / re-read gets a saved page of its own: its ↶ / ↷ and the
box's are free the same way. A missing or unreadable record: the page is lettered on the service's own cost, never a
price. (The free place ↶ gives back three times a page is switched off here, BOX_FREE_BACK 0, so every rule for a used
place is met at once; it has its own part in test_deploy_never_charged.py.) Races, a forged task, a hidden page,
Hy4, the project's deletion; the free mark in a detail another page's task writes (a stand-in only for a stored picture
with content); 5000 marks on one frame (no fixed cap on a new box's id) and a caller that names every id (a refusal the
page shows, never a failed task).
Made-up pages; no model, no GPU, no network.
Usage: <python> tests/test_deploy_free_undo.py"""
import contextlib
import hashlib
import hmac
import json
import os
import sys
import time

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..")))
from tests.fake_llm import Check, FakeLLM, make_cfg, page_png, tmp_root  # noqa: E402
from transapp import headless  # noqa: E402
from transapp.history import BLOB_RE  # noqa: E402
from deploy import crypt, fireworks, pipeline, r2sync  # noqa: E402
from tests import status_seen  # noqa: E402

status_seen.install()   # (every status.json written is checked by verify_stored at the end)

check = Check()
pipeline.BOX_FREE_BACK = 0
root = tmp_root("deploy_free_undo_")
fake = FakeLLM().start()
for k in ("FAKE_WORKER_DELAY", "FAKE_WORKER_FAIL", "FAKE_WORKER_FAIL_PAGE", "FAKE_WORKER_FAIL_ONCE"):
    os.environ.pop(k, None)
B = "bucket"
quiet = lambda *a: None   # noqa: E731
PEM, PUB = crypt.make_pipeline_keys()
CKS = {}
MEM = os.path.join(root, "mem")
client = r2sync.FolderClient(os.path.join(root, "store"))
store = (client, B)
cfg = make_cfg(os.path.join(root, "container"), fake.url)
cfg["features"]["translators"] = ["gemma", "hy4"]   # (the hosted container's choice: a project may ask for Hy4)
OPTS = {"src": "ja", "dst": "en"}
U = "u-1"


class FakeFW:
    """A stand-in for the Hy4 API behind fireworks.Client's transport (lines "HY<id> ..."); counts its calls."""

    def __init__(self):
        self.n = 0

    def __call__(self, url, data, headers, timeout):
        self.n += 1
        d = json.loads(fake.reply_for({"messages": json.loads(data)["messages"]}))
        lines = [{"id": x["id"], "text": f"HY{x['id']} made-up line {x['id']}"} for x in d.get("lines", [])]
        out = json.dumps({"lines": lines, "names": d.get("names", [])}, ensure_ascii=False)
        return 200, json.dumps({"choices": [{"message": {"content": out}, "finish_reason": "stop"}],
                                "usage": {"prompt_tokens": 50, "completion_tokens": 10}}).encode(), {}


fw = FakeFW()
HY4 = lambda: fireworks.Client(lambda: "made-up-key-" + "z" * 16, transport=fw, sleep=lambda s: None)   # noqa: E731


def raw(key):
    return client.get_object(Bucket=B, Key=key)["Body"].read()


def opened(key):
    parts = key.split("/", 3)
    return crypt.decrypt_bytes(CKS[parts[2]], raw(key), parts[2], parts[3])


def ojson(key):
    return json.loads(opened(key))


def keys(prefix):
    out, tok = [], None
    while True:
        r = client.list_objects_v2(Bucket=B, Prefix=prefix, **({"ContinuationToken": tok} if tok else {}))
        out += [o["Key"] for o in r.get("Contents", [])]
        tok = r.get("NextContinuationToken")
        if not tok:
            return sorted(out)


def factory(cfg_t, user, on_event, log):
    return headless.Session(cfg_t, user=user, on_event=on_event, log=quiet)


def task(job, action, fields=None, bx=2, **extra):
    if action == "edit" and bx == 2:   # (as the Worker sends it: the pages the account may still have lettered for free)
        extra.setdefault("own", 20)
    ck = CKS.setdefault(job, os.urandom(32))
    env = crypt.seal_task(PUB, ck, U, job, action, fields or {}, None)
    return {"user": U, "job": job, "action": action, "envelope": env, "arrived": int(time.time()), "bx": bx, **extra}


def run(tk, light=False):
    log = []
    orig = client.put_object

    def put(**kw):
        log.append(kw["Key"])
        return orig(**kw)
    client.put_object = put
    try:
        res = pipeline.work(tk, store, cfg, [PEM], session_factory=factory, throttle=0.2, log=quiet, mem_dir=MEM,
                            require_memory=False, build="abc123", hy4=HY4, light=light)
    finally:
        client.put_object = orig
    return res, log


def upload(job, n):
    ck = CKS.setdefault(job, os.urandom(32))
    man = {"v": 1, "title": "made-up project", "files": []}
    for i in range(1, n + 1):
        obj, data = f"f{i:03d}", page_png(label=str(i))
        client.put_object(Bucket=B, Key=f"in/{U}/{job}/{obj}", Body=crypt.encrypt_bytes(ck, data, job, obj))
        man["files"].append({"obj": obj, "name": f"made-up page {i}.png", "size": len(data)})
    client.put_object(Bucket=B, Key=f"in/{U}/{job}/manifest", Body=crypt.encrypt_json(ck, man, job, "manifest"))


def lettered(job, n=2, bx=2, options=None):
    """A project of n made-up pages (2 text boxes each), read, confirmed and lettered under price list `bx`."""
    upload(job, n)
    ch = f"ch/{U}/{job}/"
    run(task(job, "start", {"title": ""}, bx=bx, options={**OPTS, **(options or {})}))
    q = status(ch)["bx"]
    res, _ = run(task(job, "continue", {"quote_ok": {"n": q["q"]["app"], "a": q["qa"]["app"]}}, bx=bx,
                      quote={"n": q["q"]["app"], "a": q["qa"]["app"], "credits": q.get("credits", 0)}))
    if not (res["ok"] and status(ch)["state"] == "done"):   # (the quote's credits: as the status names them)
        st = status(ch)
        raise SystemExit(f"setup: the project was not lettered ({res}, {st.get('state')}, {st.get('bx')})")
    return ch


def status(ch):
    return json.loads(raw(ch + "status.json"))


def fixc(ch):
    return status(ch)["bx"].get("fix")


def fix(job, fields, p, b, action="edit", **extra):
    return task(job, action, {**fields, "fix_ok": {"p": p, "b": b}}, fix={"p": p, "b": b, "credits": 40 + 3 * p + 2 * b},
                **extra)


def add(k, **kw):
    return {"box": [10 + 5 * k, 10, 80, 80], "tr": f"added {k}", **kw}


def page(ch, p):
    return next(x for x in ojson(ch + "detail.enc")["pages"] if x["name"] == p)


def arrow(ch, p, back=True):
    """The step ↶ (back) / ↷ would move, as the sealed detail tells the page (None = none)."""
    h = page(ch, p)["hist"]
    i = h["cursor"] - 1 if back else h["cursor"]
    return h["steps"][i] if 0 <= i < len(h["steps"]) else None


def free(ch, p, back=True):
    s = arrow(ch, p, back)
    return bool(s and s.get("free") is True)


def hand(ch, p):
    return [u["id"] for u in ojson(ch + f"layout/{p}.json")["units"] if u.get("hand")]


def fx(ch, p):
    return (ojson(ch + "bill.json")["pages"].get(p) or {}).get("fx", [])


def pic(ch, p):
    return opened(ch + f"out/{p}.png")


def files(ch, p):
    """The page's files a box changes, as the store has them (opened; None = none)."""
    out = {}
    for rel in (f"layout/{p}.json", f"trans/{p}.json", f"masks/{p}_text.png", f"masks/{p}_bubbles.png", f"clean/{p}.png",
                f"clean/{p}.json", f"out/{p}.png", f"out/{p}_fit.json", f"out/{p}_left.json", f"out/{p}_facts.json"):
        out[rel] = opened(ch + rel) if ch + rel in keys(ch + rel) else None
    return out


def records(ch, p):
    """The page's records and blobs in the store (and a v 1 record's copies, none written here)."""
    return [n for n in (k.rsplit("/", 1)[1] for k in keys(ch + f"hist/{p}/"))
            if ".box.json" in n or BLOB_RE.match(n) or ".pre." in n or ".post." in n]


def blob(b, rel, job, page="001"):
    """The blob name that keeps content b of file rel of the page in project job: the HMAC-SHA-256 of the page's name,
    a zero byte and the content's sha256 under the project's names key (crypt.names_key), never the content's own
    hash."""
    sha = hashlib.sha256(b).hexdigest()
    return hmac.new(crypt.names_key(CKS[job]), (page + "\0" + sha).encode("utf-8"), hashlib.sha256).hexdigest() \
        + (".png" if rel.endswith(".png") else ".json")


@contextlib.contextmanager
def no_lettering():
    """The stand-in worker fails every erase and every lettering: a task that letters anything fails."""
    os.environ["FAKE_WORKER_FAIL"] = "typeset"
    try:
        yield
    finally:
        os.environ.pop("FAKE_WORKER_FAIL", None)


def same_bx(a, b):
    return {k: v for k, v in a.items() if k != "rev"} == {k: v for k, v in b.items() if k != "rev"}


# ---------------------------------------------------------------- 1. the record, ↶ / ↷ free, loops
J = "20261221-010000_abcdef"
CH = lettered(J)
f0, pre1 = fixc(CH), files(CH, "001")
res, log = run(task(J, "edit", {"page": "001", "addbox": add(1)}))
A = arrow(CH, "001")
post1, uid = files(CH, "001"), hand(CH, "001")
check(res["ok"] and fixc(CH) == f0 and len(uid) == 1 and A["what"] == "addbox" and A.get("free") is True,
      f"a box added to a lettered page: free, lettered, its step marked free for ↶ ({res.get('error_code')}, {A})")
rec = records(CH, "001")
check(f"{A['id']}.box.json" in rec and all(blob(x[r], r, J) in rec for x in (pre1, post1)
                                           for r in ("out/001.png", "layout/001.json"))
      and not [r for r in rec if ".pre." in r or ".post." in r],
      f"its saved page is in the store (the record, the blobs of both sides), sealed like every snapshot ({rec})")
check(ojson(CH + f"hist/001/{A['id']}.box.json")["v"] == 2 and pre1["out/001.png"] != post1["out/001.png"],
      "(the record v 2; the page's picture changed)")
st1 = status(CH)["bx"]
with no_lettering():
    res, log = run(task(J, "edit", {"page": "001", "history": "undo", "step": A["id"]}))
check(res["ok"] and files(CH, "001") == pre1 and hand(CH, "001") == [] and fixc(CH) == f0 and same_bx(status(CH)["bx"], st1),
      f"↶ of the box: the page's files exactly as before it, nothing lettered (the worker would fail), nothing counted ({res})")
check(free(CH, "001", back=False) and arrow(CH, "001", back=False)["id"] == A["id"] and len(fx(CH, "001")) == 1
      and page(CH, "001")["bx"]["fu"] == 1 and page(CH, "001")["bx"]["fh"] == [],
      f"... its ↷ is marked free; the box's place stays used, held by no box on the page ({page(CH, '001')['bx']})")
with no_lettering():
    res, log = run(task(J, "edit", {"page": "001", "history": "redo", "step": A["id"]}))
check(res["ok"] and files(CH, "001") == post1 and hand(CH, "001") == uid and fixc(CH) == f0 and same_bx(status(CH)["bx"], st1)
      and len(fx(CH, "001")) == 1 and page(CH, "001")["bx"]["fh"] == uid and free(CH, "001"),
      f"↷ right after it: the box's files back, nothing lettered, nothing counted, the same place ({res})")
n_steps = len(page(CH, "001")["hist"]["steps"])
loops = []
with no_lettering():
    for i in range(3):
        loops.append(run(task(J, "edit", {"page": "001", "history": "undo"}))[0]["ok"])
        loops.append(run(task(J, "edit", {"page": "001", "history": "redo", "who": "agent"}))[0]["ok"])
check(all(loops) and files(CH, "001") == post1 and fixc(CH) == f0 and same_bx(status(CH)["bx"], st1)
      and len(fx(CH, "001")) == 1 and len(page(CH, "001")["hist"]["steps"]) == n_steps,
      f"add → ↶ → ↷ → ↶ ... (3 rounds, the agent's ↷ too): nothing lettered, nothing counted, one place ({loops})")

# a fix sent with a free ↶ (a view older than the record): bills nothing (its hold comes back whole)
res, log = run(fix(J, {"page": "001", "history": "undo"}, 1, 3))
check(res["ok"] and files(CH, "001") == pre1 and fixc(CH) == f0 and same_bx(status(CH)["bx"], st1),
      f"a fix sent with a free ↶: the page put back, the fix counts nothing ({res}, {fixc(CH)})")
with no_lettering():
    run(task(J, "edit", {"page": "001", "history": "redo"}))
check(files(CH, "001") == post1, "(↷: the box back)")

# ---------------------------------------------------------------- 2. a later change: its own saved page, ↶ ↶ free
res, log = run(fix(J, {"page": "001", "units": [{"id": 1, "tr": "changed by hand"}]}, 1, 3))
f1, E, post2 = fixc(CH), arrow(CH, "001"), files(CH, "001")
check(res["ok"] and E["what"] == "edit" and E.get("free") is True and f"{E['id']}.box.json" in records(CH, "001")
      and f"{A['id']}.box.json" in records(CH, "001"),
      f"💾 Apply after the box (a fix, lettered): its step gets a saved page of its own, marked free; the box's stays "
      f"({res.get('error_code')}, {E})")
with no_lettering():
    r_e = run(task(J, "edit", {"page": "001", "history": "undo"}))[0]
    r_a = run(task(J, "edit", {"page": "001", "history": "undo", "step": A["id"]}))[0]
check(r_e["ok"] and r_a["ok"] and files(CH, "001") == pre1 and fixc(CH) == f1 and hand(CH, "001") == [],
      f"↶ of the Apply, then ↶ of the box: both free, nothing lettered or counted, the page as before the box "
      f"({r_e.get('error_code')}, {r_a.get('error_code')})")
with no_lettering():
    r_a = run(task(J, "edit", {"page": "001", "history": "redo"}))[0]
    r_e = run(task(J, "edit", {"page": "001", "history": "redo", "who": "agent"}))[0]
check(r_a["ok"] and r_e["ok"] and files(CH, "001") == post2 and fixc(CH) == f1,
      f"↷ ↷ (the agent's too): free, the page as after the Apply ({r_a.get('error_code')}, {r_e.get('error_code')})")
client.delete_object(Bucket=B, Key=CH + f"hist/001/{E['id']}.box.json")   # (a stop before the record was written)
with no_lettering():
    res, _ = run(task(J, "edit", {"page": "001", "history": "undo"}))
check(not res["ok"] and res["error_code"] != "quote_needed" and fixc(CH) == f1,
      f"the Apply's record not there, the lettering fails on our side: no price, nothing counted ({res})")
res, _ = run(task(J, "edit", {"page": "001", "history": "undo"}))
check(res["ok"] and fixc(CH) == f1 and arrow(CH, "001")["id"] == A["id"],
      f"... its ↶ again: undone, lettered, no price, nothing counted; the box's step next ({res}, {fixc(CH)})")
f2 = fixc(CH)
client.delete_object(Bucket=B, Key=CH + f"hist/001/{A['id']}.box.json")
res, _ = run(task(J, "edit", {"page": "001", "history": "undo", "step": A["id"]}))
check(res["ok"] and hand(CH, "001") == [] and fixc(CH) == f2 and len(fx(CH, "001")) == 1,
      f"↶ of the box once the record went: lettered, no price, nothing counted; the place stays used ({res}, {fixc(CH)})")

# ---------------------------------------------------------------- 3. add → ↶ → another box: never one place twice
st2 = status(CH)["bx"]
f3 = fixc(CH)
for k in (1, 2, 3):
    res, _ = run(task(J, "edit", {"page": "002", "addbox": add(k)}))
    ok_add = res["ok"] and len(fx(CH, "002")) == k and free(CH, "002")
    with no_lettering():
        res, _ = run(task(J, "edit", {"page": "002", "history": "undo"}))
    check(ok_add and res["ok"] and hand(CH, "002") == [] and len(fx(CH, "002")) == k and fixc(CH) == f3,
          f"page 002, round {k}: the added box is free (place {k}), its ↶ free; the place stays used ({res.get('error_code')})")
check(len([r for r in records(CH, "002") if r.endswith(".box.json")]) == 1,
      f"(each new box dropped the undone one's step and its record: {records(CH, '002')})")
with no_lettering():
    res, _ = run(task(J, "edit", {"page": "002", "history": "redo"}))
B3 = arrow(CH, "002")
post3 = files(CH, "002")
check(res["ok"] and len(hand(CH, "002")) == 1 and len(fx(CH, "002")) == 3 and fixc(CH) == f3,
      f"↷ of the 3rd box: free, back in its own place ({res})")
b4 = ojson(CH + "bill.json")
res, _ = run(task(J, "edit", {"page": "002", "addbox": add(4)}))
check(res["error_code"] == "quote_needed" and ojson(CH + "bill.json") == b4 and len(hand(CH, "002")) == 1,
      f"a 4th box after add → ↶ → add 3 times: not free (no place is given twice): quote_needed, nothing done ({res})")

# ---------------------------------------------------------------- 4. the bought (4th) box: ↶ free, no refund, ↷ free
of = page(CH, "002")["bx"]["of"]
res, _ = run(fix(J, {"page": "002", "addbox": add(4), "extra_ok": {"n": 1}}, 1, of, extra={"n": 1, "credits": 1}))
f4, b5 = fixc(CH), ojson(CH + "bill.json")
B4 = arrow(CH, "002")
post4 = files(CH, "002")
check(res["ok"] and len(hand(CH, "002")) == 2 and f4["r"] == f3["r"] + 1 and B4["what"] == "addbox" and B4.get("free") is True,
      f"the 4th box with its price: lettered and counted; its step free to undo ({res.get('error_code')}, {f4})")
with no_lettering():
    res, _ = run(task(J, "edit", {"page": "002", "history": "undo"}))
check(res["ok"] and files(CH, "002") == post3 and fixc(CH) == f4 and ojson(CH + "bill.json")["pages"]["002"]["ok"]
      == b5["pages"]["002"]["ok"], f"↶ of the bought box: free; not refunded (its fix stays counted, its bought place its own) ({res})")
with no_lettering():
    res, _ = run(task(J, "edit", {"page": "002", "history": "redo"}))
check(res["ok"] and files(CH, "002") == post4 and fixc(CH) == f4 and len(hand(CH, "002")) == 2,
      f"↷ of the bought box: free, its picture stays (its bought place) ({res})")
with no_lettering():
    r1 = run(task(J, "edit", {"page": "002", "history": "undo"}))[0]
    r2 = run(task(J, "edit", {"page": "002", "history": "undo", "step": B3["id"]}))[0]
check(r1["ok"] and r2["ok"] and hand(CH, "002") == [] and fixc(CH) == f4,
      f"two added boxes, one after the other: ↶ ↶ takes both away free, newest first ({r1.get('error_code')}, {r2.get('error_code')})")

# ---------------------------------------------------------------- 5. races: two tabs, an agent
J2 = "20261221-010100_abcdef"
CH2 = lettered(J2)
run(task(J2, "edit", {"page": "001", "addbox": add(1)}))
A2 = arrow(CH2, "001")
t_a = task(J2, "edit", {"page": "001", "history": "undo", "step": A2["id"]})
t_b = task(J2, "edit", {"page": "001", "history": "undo", "step": A2["id"], "who": "agent"})
g0 = fixc(CH2)
with no_lettering():
    ra = run(t_a)[0]
rb = run(t_b)[0]
check(ra["ok"] and rb["error_code"] == "no_undo" and fixc(CH2) == g0 and hand(CH2, "001") == [],
      f"two tabs (or a tab and its agent) send the same free ↶: the first is free, the second finds the step undone: "
      f"the history's own no_undo (no price asked for a step that cannot move), nothing done ({ra.get('error_code')}, {rb})")
rb = run(fix(J2, {"page": "001", "history": "undo", "step": A2["id"]}, 1, 2))[0]
check(rb["error_code"] == "no_undo" and fixc(CH2) == g0, f"... sent with a fix: the history refuses it (no_undo), nothing counted ({rb})")
with no_lettering():
    run(task(J2, "edit", {"page": "001", "history": "redo"}))
t_c = task(J2, "edit", {"page": "001", "history": "undo", "step": A2["id"]})   # (the view shows the box's step free)
run(fix(J2, {"page": "001", "units": [{"id": 1, "tr": "the other tab"}]}, 1, 3))
g1, pre_c = fixc(CH2), files(CH2, "001")
rc = run(t_c)[0]
check(rc["error_code"] == "no_undo" and fixc(CH2) == g1 and files(CH2, "001") == pre_c,
      f"a free ↶ of the box sent from a view older than another tab's Apply: no_undo (its step is not the next one), "
      f"nothing undone or counted ({rc})")
client.delete_object(Bucket=B, Key=CH2 + f"hist/001/{arrow(CH2, '001')['id']}.box.json")   # (the Apply's ↶: lettered now)
rc = run(task(J2, "edit", {"page": "001", "history": "undo", "free": True}))[0]
check(rc["ok"] and fixc(CH2) == g1,
      f"a task that says it is free: the GPU job reads no such word, the ↶ is lettered and free as any other ({rc})")

# ---------------------------------------------------------------- 6. re-translate, re-read, Find and Replace after the box
J3 = "20261221-010200_abcdef"
CH3 = lettered(J3)
for k, (label, tk) in enumerate((
        ("🈂 re-translate", lambda: fix(J3, {"page": "001", "what": "translate"}, 1, 3, action="redo")),
        ("🔎 re-read", lambda: fix(J3, {"page": "001", "what": "read"}, 1, 3, action="redo")),
        ("🔍 Find and Replace", lambda: fix(J3, {"edits": [{"page": "001", "units": [{"id": 1, "tr": "replaced"}]}],
                                                 "what": "replace"}, 1, 3)))):
    pre6 = files(CH3, "001")
    run(task(J3, "edit", {"page": "001", "addbox": add(k + 1, src=f"テスト{k + 7}")}))   # (its original too: 🈂 translates it)
    ok_free, mid6 = free(CH3, "001"), files(CH3, "001")
    res, _ = run(tk())
    g, S, post6 = fixc(CH3), arrow(CH3, "001"), files(CH3, "001")
    moves = []
    with no_lettering():
        for op in ("undo", "undo", "redo", "redo"):
            r = run(task(J3, "edit", {"page": "001", "history": op}))[0]
            moves.append((op, r.get("error_code") or "ok", files(CH3, "001") == {"undo": mid6, "redo": post6}[op]
                          if len(moves) in (0, 3) else files(CH3, "001") == {"undo": pre6, "redo": mid6}[op]))
    check(ok_free and res["ok"] and S.get("free") is True and moves == [
        ("undo", "ok", True), ("undo", "ok", True), ("redo", "ok", True), ("redo", "ok", True)] and fixc(CH3) == g,
          f"{label} after the box: its step gets a saved page of its own; ↶ ↶ ↷ ↷ through it and the box: free, each "
          f"page state as it was, nothing lettered or counted ({res.get('error_code')}, {S}, {moves})")
    with no_lettering():   # (the box away again, free, for the next round)
        run(task(J3, "edit", {"page": "001", "history": "undo"}))
        run(task(J3, "edit", {"page": "001", "history": "undo"}))
    check(files(CH3, "001") == pre6 and fixc(CH3) == g, f"({label}: ↶ ↶ again, free)")

# a box with a typed translation alone keeps it through 🈂. The answer has the words the page has: no step of its own, the page
# is lettered anew, so the box's saved page fits no more: its ↶ letters, and stays free
J3b = "20261221-010250_abcdef"
CH3b = lettered(J3b)
pre6 = files(CH3b, "001")
run(task(J3b, "edit", {"page": "001", "addbox": add(1)}))
res, _ = run(fix(J3b, {"page": "001", "what": "translate"}, 1, 3, action="redo"))
g, S = fixc(CH3b), arrow(CH3b, "001")
kept = [u.get("tr") for u in json.loads(files(CH3b, "001")["trans/001.json"])["units"].values()]
res2, _ = run(task(J3b, "edit", {"page": "001", "history": "undo"}))
post6 = files(CH3b, "001")
check(res["ok"] and "added 1" in kept and S["what"] == "addbox" and res2["ok"] and fixc(CH3b) == g and hand(CH3b, "001") == []
      and [r for r in post6 if post6[r] != pre6[r]] in ([], ["layout/001.json"]),
      f"a typed box, 🈂 with the same words as answer: its text stays, no new step; ↶ takes the box away, no price asked, "
      f"nothing counted ({res.get('error_code')}, {kept}, {S}, {res2}, {g} -> {fixc(CH3b)})")

# ---------------------------------------------------------------- 7. a hidden page; a missing / unreadable record
J4 = "20261221-010300_abcdef"
CH4 = lettered(J4)
run(task(J4, "edit", {"page": "002", "page_action": "hide"}))
pre4 = files(CH4, "002")
res, _ = run(task(J4, "edit", {"page": "002", "addbox": add(1)}))
h0 = fixc(CH4)
with no_lettering():
    r_un = run(task(J4, "edit", {"page": "002", "history": "undo"}))[0]
hidden = ojson(CH4 + "job.json").get("hidden") or []
check(res["ok"] and r_un["ok"] and files(CH4, "002") == pre4 and "002" in hidden and fixc(CH4) == h0,
      f"a hidden page: its added box's ↶ is free, the page stays hidden ({res.get('error_code')}, {r_un.get('error_code')}, {hidden})")
pre4b = files(CH4, "001")
run(task(J4, "edit", {"page": "001", "addbox": add(1)}))
A4 = arrow(CH4, "001")
k_out = CH4 + f"hist/001/{blob(pre4b['out/001.png'], 'out.png', J4)}"
client.delete_object(Bucket=B, Key=k_out)   # (a store that holds the record but lost a blob it names)
with no_lettering():
    r_fail = run(fix(J4, {"page": "001", "history": "undo"}, 1, 3))[0]
check(not r_fail["ok"] and fixc(CH4) == h0, f"a record that lost a blob, an older page's ↶ with a fix failing on our side: "
      f"nothing counted, the hold comes back ({r_fail})")
r_old = run(fix(J4, {"page": "001", "history": "undo"}, 1, 3))[0]
check(r_old["ok"] and hand(CH4, "001") == [] and fixc(CH4) == h0,
      f"... sent again: lettered, the fix bills nothing, its hold comes back ({r_old}, {fixc(CH4)})")
run(fix(J4, {"page": "001", "history": "redo"}, 1, 3))
run(fix(J4, {"page": "001", "units": [{"id": 1, "tr": "again"}]}, 1, 3))
run(task(J4, "edit", {"page": "001", "addbox": add(2)}))
A5 = arrow(CH4, "001")
kr = CH4 + f"hist/001/{A5['id']}.box.json"
client.put_object(Bucket=B, Key=kr, Body=crypt.encrypt_bytes(CKS[J4], b"{not a record", J4, kr.split("/", 3)[3]))
h1, hb = fixc(CH4), hand(CH4, "001")
r_bad = run(task(J4, "edit", {"page": "001", "history": "undo"}))[0]
check(r_bad["ok"] and fixc(CH4) == h1 and hand(CH4, "001") == hb[:-1],
      f"an unreadable record: ↶ letters the page, no price, nothing counted ({r_bad})")

# ---------------------------------------------------------------- 8. the project's deletion (14 days / 1 day)
for k in keys(f"ch/{U}/{J4}/") + keys(f"in/{U}/{J4}/"):
    client.delete_object(Bucket=B, Key=k)
r_gone = run(task(J4, "edit", {"page": "002", "history": "redo"}))[0]
check(not r_gone["ok"] and not [k for k in keys(f"ch/{U}/{J4}/") if "/hist/" in k or "/out/" in k],
      f"↷ / ↶ after the project's deletion: refused, nothing comes back ({r_gone.get('error_code')})")

# ---------------------------------------------------------------- 9. price list v 1: as it was (no record, no free mark)
J5 = "20261221-010400_abcdef"
CH5 = lettered(J5, bx=1)
res, _ = run(task(J5, "edit", {"page": "001", "addbox": add(1)}, bx=1))
check(res["ok"] and records(CH5, "001") == [] and not free(CH5, "001"),
      f"a project of price list v 1: no undo record, no free mark ({res.get('error_code')}, {records(CH5, '001')})")
with no_lettering():
    r_v1 = run(task(J5, "edit", {"page": "001", "history": "undo"}, bx=1))[0]
res, _ = run(task(J5, "edit", {"page": "001", "history": "undo"}, bx=1))
check(not r_v1["ok"] and res["ok"] and hand(CH5, "001") == [],
      f"... its ↶ letters the page again as before (it fails where the worker fails) ({r_v1.get('error_code')}, {res.get('error_code')})")

# ---------------------------------------------------------------- 10. Hy4: the box's line from Hy4, its ↶ free
J6 = "20261221-010500_abcdef"
CH6 = lettered(J6, options={"translator": "hy4"})
pre6 = files(CH6, "001")
n_before = len((page(CH6, "001").get("hist") or {}).get("steps") or [])
calls = fw.n
res, _ = run(task(J6, "edit", {"page": "001", "addbox": {"box": [15, 10, 80, 80], "src": "made-up source"}}))
A6 = arrow(CH6, "001")
st6, n6 = status(CH6)["bx"], fw.n
check(res["ok"] and n6 > calls and A6["what"] == "addbox" and A6.get("free") is True
      and len(page(CH6, "001")["hist"]["steps"]) == n_before + 1,
      f"Hy4: a box added without its translation, translated by Hy4 in the same task: one step, free to undo "
      f"({res.get('error_code')}, {fw.n - calls} call(s), {A6})")
with no_lettering():
    res, _ = run(task(J6, "edit", {"page": "001", "history": "undo"}))
check(res["ok"] and files(CH6, "001") == pre6 and fw.n == n6 and same_bx(status(CH6)["bx"], st6),
      f"... its ↶: the page as before, no Hy4 call, the counts (Hy4's too) as they were ({res}, {status(CH6)['bx']})")

# ---------------------------------------------------------------- 11. the same frame added again after its free ↶
# (a new box: the core never gives it an id whose mark used a place, so it takes the next free place, then the paid
# edit; only ↷ of its own step brings the old box back)
J7 = "20261221-010600_abcdef"
CH7 = lettered(J7)
FRAME = [15, 10, 80, 80]
res, _ = run(task(J7, "edit", {"page": "001", "addbox": {"box": FRAME, "tr": "words one"}}))
ids, k0, f7 = hand(CH7, "001"), list(fx(CH7, "001")), fixc(CH7)
check(res["ok"] and len(ids) == 1 and len(k0) == 1, f"the same frame: a free box (place 1) ({res.get('error_code')}, {ids}, {k0})")
seen_ids = list(ids)
for k, words in ((2, "words two"), (3, "words three")):
    with no_lettering():
        ru, _ = run(task(J7, "edit", {"page": "001", "history": "undo"}))
    before = pic(CH7, "001")
    ra, _ = run(task(J7, "edit", {"page": "001", "addbox": {"box": FRAME, "tr": words}}))
    now_ids = hand(CH7, "001")
    check(ru["ok"] and ra["ok"] and len(now_ids) == 1 and now_ids[0] not in seen_ids and len(fx(CH7, "001")) == k
          and pic(CH7, "001") != before and fixc(CH7) == f7,
          f"round {k}: ↶ free, the same frame added again is a new box (a new id) and takes place {k}, never the old one "
          f"({ru.get('error_code')}, {ra.get('error_code')}, ids {seen_ids} -> {now_ids}, fx {len(fx(CH7, '001'))})")
    seen_ids += now_ids
with no_lettering():
    ru, _ = run(task(J7, "edit", {"page": "001", "history": "undo"}))
b7, before = ojson(CH7 + "bill.json"), files(CH7, "001")
ra, _ = run(task(J7, "edit", {"page": "001", "addbox": {"box": FRAME, "tr": "words four"}}))
check(ru["ok"] and ra["error_code"] == "quote_needed" and ojson(CH7 + "bill.json") == b7 and files(CH7, "001") == before
      and fixc(CH7) == f7, f"round 4: the three free places used: the same frame again is quote_needed, nothing done ({ra})")
of7 = page(CH7, "001")["bx"]["of"]
ok7 = b7["pages"]["001"]["ok"]
res, _ = run(fix(J7, {"page": "001", "addbox": {"box": FRAME, "tr": "words four"}, "extra_ok": {"n": 1}}, 1, of7,
                 extra={"n": 1, "credits": 1}))
g7 = fixc(CH7)
check(res["ok"] and hand(CH7, "001")[0] not in seen_ids and ojson(CH7 + "bill.json")["pages"]["001"]["ok"] == ok7 + 1
      and g7["r"] == (f7 or {}).get("r", 0) + 1, f"... with its price (fix + extra): lettered, billed, one bought place ({res.get('error_code')}, {g7})")
seen_ids += hand(CH7, "001")
for k in (5, 6):   # the bought place: never given twice either
    with no_lettering():
        ru, _ = run(task(J7, "edit", {"page": "001", "history": "undo"}))
    b8 = ojson(CH7 + "bill.json")
    ra, _ = run(task(J7, "edit", {"page": "001", "addbox": {"box": FRAME, "tr": f"words {k}"}}))
    check(ru["ok"] and ra["error_code"] == "quote_needed" and ojson(CH7 + "bill.json") == b8,
          f"round {k}: the bought box ↶ free, the same frame again without a price: quote_needed ({ra})")
    ok8 = b8["pages"]["001"]["ok"]
    of8 = page(CH7, "001")["bx"]["of"]
    ra, _ = run(fix(J7, {"page": "001", "addbox": {"box": FRAME, "tr": f"words {k}"}, "extra_ok": {"n": 1}}, 1, of8,
                    extra={"n": 1, "credits": 1}))
    now_ids = hand(CH7, "001")
    check(ra["ok"] and now_ids and now_ids[0] not in seen_ids and ojson(CH7 + "bill.json")["pages"]["001"]["ok"] == ok8 + 1,
          f"... with its price: a new id, one more bought place ({ra.get('error_code')}, {now_ids})")
    seen_ids += now_ids
with no_lettering():
    ru, _ = run(task(J7, "edit", {"page": "001", "history": "undo"}))
    rr, _ = run(task(J7, "edit", {"page": "001", "history": "redo"}))
check(ru["ok"] and rr["ok"] and hand(CH7, "001") == seen_ids[-1:], f"↷ of its own step brings the same box (id {seen_ids[-1]}) back, free ({ru.get('error_code')}, {rr.get('error_code')})")
# a page's marks name its places only: another frame keeps the next free id (nothing skipped)
res, _ = run(task(J7, "edit", {"page": "002", "addbox": {"box": [30, 10, 90, 80], "tr": "other words"}}))
check(res["ok"] and hand(CH7, "002") == [max(u["id"] for u in ojson(CH7 + "layout/002.json")["units"] if not u.get("hand")) + 1],
      f"page 002: a first box takes the next id as before ({res.get('error_code')}, {hand(CH7, '002')})")
# the same loop with the source left to the model (Hy4): one Hy4 call per place taken, none for a refused add
J8 = "20261221-010700_abcdef"
CH8 = lettered(J8, options={"translator": "hy4"})
calls = []
for k in (1, 2, 3, 4):
    if k > 1:
        with no_lettering():
            ru, _ = run(task(J8, "edit", {"page": "001", "history": "undo"}))
        check(ru["ok"], f"Hy4 round {k}: ↶ free ({ru})")
    n0 = fw.n
    ra, _ = run(task(J8, "edit", {"page": "001", "addbox": {"box": FRAME, "src": f"made-up source {k}"}}))
    calls.append((ra.get("error_code") or "ok", fw.n - n0, len(fx(CH8, "001"))))
check([c[0] for c in calls] == ["ok", "ok", "ok", "quote_needed"] and [c[2] for c in calls] == [1, 2, 3, 3]
      and all(c[1] > 0 for c in calls[:3]) and calls[3][1] == 0,
      f"Hy4, the same frame added again with its source: each Hy4 translation takes a place of its own, the 4th is "
      f"refused before any Hy4 call (add, Hy4 calls, places used: {calls})")

# ---------------------------------------------------------------- 12. the security test's loop, round for round
# (6 rounds of: a box on the frame [12, 12, 92, 92] with a new source and new words, then ↶ with no fix while the
# stand-in worker would fail any lettering. Places 1, 2, 3 free, each box with an id of its own; from the 4th round on
# the add is quote_needed with nothing done, and the ↶ after it finds no box of its own to move: refused, nothing done)
J9 = "20261221-010800_abcdef"
CH9 = lettered(J9)
FRAME9 = [12, 12, 92, 92]
f9, rounds, ids9, shots9 = fixc(CH9), [], [], set()
for i in range(6):
    b9, pre9 = ojson(CH9 + "bill.json"), files(CH9, "001")
    ra, _ = run(task(J9, "edit", {"page": "001", "addbox": {"box": FRAME9, "src": f"made-up source {i}",
                                                           "tr": f"made-up words {i}"}}))
    if ra["ok"]:
        ids9 += hand(CH9, "001")
        shots9.add(pic(CH9, "001"))
        mark = free(CH9, "001")
    else:
        mark = ojson(CH9 + "bill.json") == b9 and files(CH9, "001") == pre9
    with no_lettering():
        ru, _ = run(task(J9, "edit", {"page": "001", "history": "undo"}))
    rounds.append((ra.get("error_code") or "ok", mark, bool(ru["ok"]), files(CH9, "001") == pre9, len(fx(CH9, "001"))))
check(rounds == [("ok", True, True, True, 1), ("ok", True, True, True, 2), ("ok", True, True, True, 3)]
      + [("quote_needed", True, False, True, 3)] * 3 and len(set(ids9)) == 3 and len(shots9) == 3 and fixc(CH9) == f9,
      f"the security test's 6 rounds: places 1, 2, 3 free (three ids, three pictures), the 4th to 6th adds "
      f"quote_needed with nothing done and nothing counted (add, marked free / nothing changed, ↶ ok, page as before "
      f"the round, places used: {rounds}; ids {ids9})")
# the same loop sent by an AI agent (who: "agent"): the same rule
J11 = "20261221-011000_abcdef"
CH11 = lettered(J11)
f11, agent, undos = fixc(CH11), [], []
for i in range(4):
    if i:
        with no_lettering():
            ru, _ = run(task(J11, "edit", {"page": "001", "history": "undo", "who": "agent"}))
        undos.append((bool(ru["ok"]), hand(CH11, "001")))
    ra, _ = run(task(J11, "edit", {"page": "001", "addbox": {"box": FRAME9, "tr": f"agent words {i}"}, "who": "agent"}))
    agent.append((ra.get("error_code") or "ok", tuple(hand(CH11, "001")), len(fx(CH11, "001"))))
check([a[0] for a in agent] == ["ok", "ok", "ok", "quote_needed"] and [a[2] for a in agent] == [1, 2, 3, 3]
      and len({a[1] for a in agent[:3]}) == 3 and all(len(a[1]) == 1 for a in agent[:3])
      and undos == [(True, [])] * 3 and fixc(CH11) == f11,
      f"... sent by an agent: the same (each ↶ free and the box gone {undos}; add, ids, places used: {agent})")

# ---------------------------------------------------------------- 13. the free mark in a detail another page's task writes
# (a task naming page 002 only pulls page 001's pictures as empty stand-ins: the mark takes a stand-in for the picture
# the record names only when the store holds that picture with content; one the store holds empty gives no mark)
J10 = "20261221-010900_abcdef"
CH10 = lettered(J10)
pre10a = files(CH10, "001")
run(task(J10, "edit", {"page": "001", "addbox": add(1)}))
A10 = arrow(CH10, "001")
rl, _ = run(task(J10, "edit", {"page": "002", "page_action": "hide"}))
check(rl["ok"] and rl["pulled"]["lazy"] and rl["pulled"]["placeholders"] > 0 and free(CH10, "001"),
      f"a task naming page 002 only (page 001's pictures stand-ins): page 001's added box still marked free "
      f"({rl.get('error_code')}, {rl.get('pulled')})")
pk = CH10 + f"hist/001/{blob(pre10a['out/001.png'], 'out.png', J10)}"
good_pk = raw(pk)
client.put_object(Bucket=B, Key=pk, Body=crypt.encrypt_bytes(CKS[J10], b"", J10, pk.split("/", 3)[3]))
rl, _ = run(task(J10, "edit", {"page": "002", "page_action": "show"}))
check(rl["ok"] and rl["pulled"]["lazy"] and arrow(CH10, "001")["id"] == A10["id"] and not free(CH10, "001"),
      f"... the record's blob held empty in the store: the next such detail gives no free mark (an empty picture in the "
      f"store is no stand-in) ({rl.get('error_code')}, {arrow(CH10, '001')})")
pre10, f10 = files(CH10, "001"), fixc(CH10)
ru, _ = run(task(J10, "edit", {"page": "001", "history": "undo"}, move=1, light=1), light=True)
check(ru["error_code"] == "move_letters" and files(CH10, "001") == pre10 and fixc(CH10) == f10,
      f"... and its ↶ on the light class: move_letters, nothing done, nothing counted ({ru.get('error_code')})")
client.put_object(Bucket=B, Key=pk, Body=good_pk)
rl, _ = run(task(J10, "edit", {"page": "002", "page_action": "hide"}))
back_mark = free(CH10, "001")
with no_lettering():
    ru, _ = run(task(J10, "edit", {"page": "001", "history": "undo"}))
check(rl["ok"] and rl["pulled"]["lazy"] and back_mark and ru["ok"] and hand(CH10, "001") == [] and fixc(CH10) == f10,
      f"the blob whole again: the mark comes back with the next such detail, and the ↶ is free "
      f"({rl.get('error_code')}, {ru.get('error_code')})")

# ---------------------------------------------------------------- 14. many marks on one frame; a caller that names every id
# (an older search stopped at 4096 ids and failed the task. The job's own marks are 3 free + the bought
# ones; 5000 more are laid over its box_used here, as a page with that many paid boxes on one frame would have)
J12 = "20261221-011100_abcdef"
CH12 = lettered(J12)
top12 = max(u["id"] for u in ojson(CH12 + "layout/001.json")["units"])
FRAME12 = [float(v) for v in [14, 14, 90, 90]]
real_used = pipeline._Bill.box_used


def many_used(self, p):
    n, taken = real_used(self, p)
    return n + 5000, (lambda uid, bbox: taken(uid, bbox) or (p == "001" and list(bbox) == FRAME12
                                                               and top12 < uid <= top12 + 5000))


pipeline._Bill.box_used = many_used
try:
    r12, _ = run(task(J12, "edit", {"page": "001", "addbox": {"box": FRAME12, "tr": "made-up words 12"}}))
finally:
    pipeline._Bill.box_used = real_used
check(r12["ok"] and hand(CH12, "001") == [top12 + 5001] and len(fx(CH12, "001")) == 1,
      f"5000 marks on one frame (more than the old 4096): the add is lettered with the next id and takes a free place "
      f"({r12.get('error_code')}, {hand(CH12, '001')}, fx {len(fx(CH12, '001'))})")
b12, pre12, f12, st12 = ojson(CH12 + "bill.json"), files(CH12, "001"), fixc(CH12), status(CH12)["state"]
pipeline._Bill.box_used = lambda self, p: (0, lambda uid, bbox: True)
try:
    r12b, _ = run(task(J12, "edit", {"page": "001", "addbox": {"box": [20, 20, 70, 70], "tr": "made-up words 12b"}}))
finally:
    pipeline._Bill.box_used = real_used
check(r12b.get("error_code") == "bad_edit" and ojson(CH12 + "bill.json") == b12 and files(CH12, "001") == pre12
      and fixc(CH12) == f12 and status(CH12)["state"] == st12 == "done",
      f"a box_used that names every id while it counts no mark: a refusal the page shows (bad_edit: the box was not "
      f"added, nothing changed), never a failed task; the project done as it was ({r12b.get('error_code')}, "
      f"{status(CH12)['state']})")
r12c, _ = run(task(J12, "edit", {"page": "001", "addbox": {"box": [20, 20, 70, 70], "tr": "made-up words 12b"}}))
check(r12c["ok"] and len(hand(CH12, "001")) == 2, f"... the same add again afterwards: lettered ({r12c.get('error_code')})")

seen_keys, bad = status_seen.problems()
check(not bad, f"verify_stored: every status.json written here is clear by the contract ({len(status_seen.SEEN)} writes; {bad[:2]})")
fake.stop()
check.done()
