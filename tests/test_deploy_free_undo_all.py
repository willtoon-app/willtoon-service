# SPDX-License-Identifier: AGPL-3.0-only
"""↶ ↷ Every step's saved page, pricing v2 (transapp history.py rec_* / box_* / group_*, jobs.py rec_keep / rec_seal /
hist_plan / history_box, deploy/pipeline.py _saved / _hist_need / _box_swap / _Bill.fix_gate; CONTRACT §5.2), with a
real pipeline.work, the headless session, the stand-in worker and model: a change that letters a page (💾 Apply, ▭
frames, 🤖 lines lettered, 🈂 a page translated again with Hy4) keeps the page before and after it, so its ↶ / ↷
letters nothing and counts nothing, in chains both ways; 🙈 hide / show steps are free. A Replace all over many pages is
ONE step: one ↶ / ↷ from any of its pages moves them all (a hidden page is left out of it), free; the group is whole only
while each page has it as its next step (a page that moved on, or was moved alone: each page alone); a page deleted
leaves the others. A saved page that is not there (a lost blob of one page of the group, a record dropped over the
cap): that page only is lettered again, on the service's own cost: the light class says move_letters and changes nothing,
the GPU class letters it, no price, nothing counted, also when it fails or an older page sends a fix with it. A step id that is not the page's
next, two tabs / an agent racing on one group: refused, nothing moved. A new change after ↶ drops the redo side with its
saved pages; the store keeps no blob that no record names, and a move writes no blob again. Price list v 1: as before.
Before a ↶ / ↷ the page is put back as its history
has it from its saved pages when they prove that state (text no step holds, under a hide / show step or on another
page of a group; a lettered picture removed; only the blobs that needs are fetched), free, no step made; when none
does (no record, a blob lost): the text set aside (never made a
step), the clicked step moved, the page lettered once; on a group, that page is left out. An Apply over such text
makes it a step whose saved page is never a record left under its id. The Worker's free-move mark (move 1): a ↶ / ↷
moves as without it; on anything else, bad_task, the project as it was. 🪶 With the light mark the Worker gives it, a
free move runs on the light class (work(light=True)); one whose page would be lettered: move_letters there, the fresh
detail without its free mark. In every state the Worker sends a move in (failed, stopped, waiting with pages still to letter),
the light class fetches the project whole and ends the move as the GPU class does from the same store, the state kept
(a project left "stopped" with every page lettered is done: ▶ Continue has nothing to ask a price for).
Made-up pages; no model, no GPU, no network.
Usage: <python> tests/test_deploy_free_undo_all.py"""
import contextlib
import hashlib
import hmac
import json
import os
import sys
import time

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..")))
from tests.fake_llm import Check, FakeLLM, make_cfg, page_png, tmp_root  # noqa: E402
from transapp import headless, history  # noqa: E402
from transapp.history import BLOB_RE  # noqa: E402
from deploy import crypt, fireworks, pipeline, r2sync  # noqa: E402
from tests import status_seen  # noqa: E402

status_seen.install()   # (every status.json written is checked by verify_stored at the end)

check = Check()
root = tmp_root("deploy_free_undo_all_")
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


def lightly(job, p, op="undo", **fields):
    """↶ / ↷ as the Worker sends it first: on the light class."""
    return run(task(job, "edit", {"page": p, "history": op, **fields}, move=1, light=1), light=True)[0]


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
    h = page(ch, p)["hist"]   # (a page whose picture is not there is not done: the detail lists no steps for it)
    st, cur = h.get("steps") or [], h.get("cursor", 0)
    i = cur - 1 if back else cur
    return st[i] if 0 <= i < len(st) else None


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


def keyed(sha, rel, job, page):
    """The blob name of a content whose sha256 is sha, of file rel of the page in project job: the HMAC-SHA-256 of
    the page's name, a zero byte and sha under the project's names key (crypt.names_key), never the content's own
    hash."""
    return hmac.new(crypt.names_key(CKS[job]), (page + "\0" + sha).encode("utf-8"), hashlib.sha256).hexdigest() \
        + (".png" if rel.endswith(".png") else ".json")


def blob(b, rel, job, page):
    """The blob name that keeps content b of the page's file rel in project job (keyed)."""
    return keyed(hashlib.sha256(b).hexdigest(), rel, job, page)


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



P2, P3 = ["001", "002"], ["001", "002", "003"]


def state(ch, pages):
    return {p: files(ch, p) for p in pages}


def blob_keys(ch, p):
    return [k for k in keys(ch + f"hist/{p}/") if BLOB_RE.match(k.rsplit("/", 1)[1])]


def orphans(ch, p):
    """The page's blobs in the store that no record of it names (a seal leaves none)."""
    job, named = ch.rstrip("/").rsplit("/", 1)[1], set()
    for k in keys(ch + f"hist/{p}/"):
        if not k.endswith(".box.json"):
            continue
        try:
            r = ojson(k)
        except Exception:   # noqa: BLE001 (an unreadable record names nothing)
            continue
        if isinstance(r, dict) and r.get("v") == 2:
            named.update(keyed(r[side][n], n, job, p) for n in r["pre"]
                         if r["pre"][n] != r["post"][n] for side in ("pre", "post") if r[side][n])
    return [k.rsplit("/", 1)[1] for k in blob_keys(ch, p) if k.rsplit("/", 1)[1] not in named]


def replace_all(job, pages, word):
    """🔍 Replace all over these pages (line 1 of each), with its fix."""
    return run(fix(job, {"edits": [{"page": p, "units": [{"id": 1, "tr": f"{word} {p}"}]} for p in pages],
                         "what": "replace"}, len(pages), 3 * len(pages)))


def hidden_of(ch):
    return ojson(ch + "job.json").get("hidden") or []


def blobs_in(log):
    return [k for k in log if BLOB_RE.match(k.rsplit("/", 1)[1])]


# ---------------------------------------------------------------- 1. Replace all over 3 pages: one step, one ↶ / ↷
J = "20261221-020000_abcdef"
CH = lettered(J, n=3)
pre = state(CH, P3)
res, _ = replace_all(J, P3, "replaced")
post = state(CH, P3)
steps = {p: arrow(CH, p) for p in P3}
gs = {s.get("g") for s in steps.values()}
check(res["ok"] and all(s["what"] == "replace" and s.get("free") is True for s in steps.values()) and len(gs) == 1
      and None not in gs and all(post[p] != pre[p] for p in P3),
      f"Replace all over 3 pages (a fix, lettered): each page's step marked free, the three one group "
      f"({res.get('error_code')}, {[(s['what'], s.get('g'), s.get('free')) for s in steps.values()]})")
check(orphans(CH, "001") == [] and all(f"{steps[p]['id']}.box.json" in records(CH, p) for p in P3),
      "(each page's saved page in the store; no blob that no record names)")
f1 = fixc(CH)
with no_lettering():
    r_u, log_u = run(task(J, "edit", {"page": "002", "history": "undo"}))
check(r_u["ok"] and state(CH, P3) == pre and fixc(CH) == f1
      and all(arrow(CH, p, back=False)["id"] == steps[p]["id"] for p in P3),
      f"one ↶ from page 002, no fix: all three pages back as before the Replace all, nothing lettered or counted "
      f"({r_u.get('error_code')})")
check(blobs_in(log_u) == [], f"... no saved page written again (the blobs it left stay the store's): {blobs_in(log_u)[:4]}")
with no_lettering():
    r_r, log_r = run(task(J, "edit", {"page": "003", "history": "redo", "who": "agent"}))
check(r_r["ok"] and state(CH, P3) == post and fixc(CH) == f1 and blobs_in(log_r) == [],
      f"one ↷ (the agent's, from page 003): all three as after it, free ({r_r.get('error_code')})")
loops = []
with no_lettering():
    for i in range(2):
        loops.append(run(task(J, "edit", {"page": P3[i], "history": "undo"}))[0].get("error_code") or "ok")
        loops.append(run(task(J, "edit", {"page": P3[i + 1], "history": "redo"}))[0].get("error_code") or "ok")
check(loops == ["ok"] * 4 and state(CH, P3) == post and fixc(CH) == f1,
      f"↶ ↷ ↶ ↷ from one page and another: free every time ({loops})")
res, _ = replace_all(J, ["002"], "one page")
s1 = arrow(CH, "002")
with no_lettering():
    r_1 = run(task(J, "edit", {"page": "002", "history": "undo"}))[0]
check(res["ok"] and s1.get("free") is True and not s1.get("g") and r_1["ok"] and state(CH, P3) == post,
      f"Replace all on one page: one step of its own (no group), its ↶ free ({res.get('error_code')}, {s1})")

# ---------------------------------------------------------------- 2. a hidden page among them
J2 = "20261221-020100_abcdef"
CH2 = lettered(J2, n=3)
run(task(J2, "edit", {"page": "002", "page_action": "hide"}))
pre2 = state(CH2, P3)
res, _ = replace_all(J2, P3, "hidden too")
post2 = state(CH2, P3)
s2 = {p: arrow(CH2, p) for p in P3}
f2 = fixc(CH2)
with no_lettering():
    r_u = run(task(J2, "edit", {"page": "001", "history": "undo"}))[0]
mid2 = state(CH2, P3)
with no_lettering():
    r_r = run(task(J2, "edit", {"page": "003", "history": "redo"}))[0]
check(res["ok"] and post2["002"] == pre2["002"] and s2["002"]["what"] == "hide" and s2["001"].get("g")
      and s2["001"].get("g") == s2["003"].get("g") and r_u["ok"] and mid2 == pre2 and r_r["ok"] and state(CH2, P3) == post2
      and "002" in hidden_of(CH2) and fixc(CH2) == f2,
      f"Replace all with a hidden page among them: the hidden page left out (unchanged, hidden), the others one step: "
      f"one ↶ and one ↷, free "
      f"({res.get('error_code')}, {r_u.get('error_code')}, {r_r.get('error_code')}, "
      f"{[(p, s['what'], s.get('g'), s.get('free')) for p, s in s2.items()]})")
plain = set()
for x in (pre["001"], post["001"], pre["003"], post["003"], pre2["001"], post2["001"]):
    plain.update(hashlib.sha256(b).hexdigest() for b in x.values() if b is not None)
names1 = {k.rsplit("/", 1)[1].split(".")[0] for p in P3 for k in blob_keys(CH, p)}
names2 = {k.rsplit("/", 1)[1].split(".")[0] for p in P3 for k in blob_keys(CH2, p)}
same = {hashlib.sha256(b).hexdigest() for b in pre["001"].values() if b is not None} \
    & {hashlib.sha256(b).hexdigest() for b in pre2["001"].values() if b is not None}
check(names1 and names2 and not (names1 | names2) & plain and same and not names1 & names2,
      f"the store never names a saved page's file by its content's hash, and the same page content in two projects "
      f"({len(same)} files alike) has unrelated names there ({len(names1)}, {len(names2)} blobs)")
on = lambda p: {k.rsplit("/", 1)[1].split(".")[0] for k in blob_keys(CH, p)}   # noqa: E731
alike = {hashlib.sha256(b).hexdigest() for x in (pre["001"], post["001"]) for b in x.values() if b is not None} \
    & {hashlib.sha256(b).hexdigest() for x in (pre["003"], post["003"]) for b in x.values() if b is not None}
check(on("001") and on("003") and not on("001") & on("003"),
      f"... and two pages of one project never share a name ({len(alike)} contents alike on 001 and 003)")

# ---------------------------------------------------------------- 3. a group one page of which moved on
J3 = "20261221-020200_abcdef"
CH3 = lettered(J3, n=2)
pre3 = state(CH3, P2)
replace_all(J3, P2, "group")
mid3 = state(CH3, P2)
res, _ = run(fix(J3, {"page": "002", "units": [{"id": 2, "tr": "its own change"}]}, 1, 2))
post3 = state(CH3, P2)
f3 = fixc(CH3)
with no_lettering():
    r1 = run(task(J3, "edit", {"page": "001", "history": "undo"}))[0]
check(res["ok"] and r1["ok"] and files(CH3, "001") == pre3["001"] and files(CH3, "002") == post3["002"] and fixc(CH3) == f3,
      f"a group one page of which moved on (page 002's own Apply after it): ↶ on page 001 moves page 001 alone, free "
      f"({r1.get('error_code')})")
with no_lettering():
    r2 = run(task(J3, "edit", {"page": "002", "history": "undo"}))[0]
    r3 = run(task(J3, "edit", {"page": "002", "history": "undo"}))[0]
check(r2["ok"] and r3["ok"] and state(CH3, P2) == pre3 and fixc(CH3) == f3,
      f"... page 002: ↶ of its Apply, then ↶ of its part of the group, alone: free ({r2.get('error_code')}, {r3.get('error_code')})")
with no_lettering():
    r4 = run(task(J3, "edit", {"page": "001", "history": "redo"}))[0]
check(r4["ok"] and state(CH3, P2) == mid3 and fixc(CH3) == f3,
      f"the group whole again on the redo side: one ↷ moves both pages, free ({r4.get('error_code')})")

# ---------------------------------------------------------------- 4. a lost blob on one page of the group: that page lettered
J4 = "20261221-020300_abcdef"
CH4 = lettered(J4, n=2)
pre4 = state(CH4, P2)
replace_all(J4, P2, "lost")
post4 = state(CH4, P2)
f4 = fixc(CH4)
client.delete_object(Bucket=B, Key=CH4 + f"hist/002/{blob(pre4['002']['out/002.png'], 'out.png', J4, '002')}")
d4 = ojson(CH4 + "detail.enc")
check(free(CH4, "001") and free(CH4, "002"), "(the detail before: both pages' steps marked free - it is older than the loss)")
r = lightly(J4, "001")
check(r["error_code"] == "move_letters" and state(CH4, P2) == post4 and fixc(CH4) == f4,
      f"a group whose page 002 lost a blob: ↶ on the light class is move_letters, nothing moves ({r})")
e4 = ojson(CH4 + "detail.enc")
check(e4["rev"] > d4["rev"] and status(CH4)["rev"] >= e4["rev"] and free(CH4, "001") and not free(CH4, "002")
      and arrow(CH4, "002")["g"] == arrow(CH4, "001")["g"] and status(CH4)["state"] == "done",
      f"... and the fresh detail goes first: page 002's step no longer marked free (page 001's still is, one group), a "
      f"higher rev, the status after it, the project done "
      f"(rev {d4['rev']} -> {e4['rev']}, status {status(CH4)['rev']})")
r = lightly(J4, "001")
check(r["error_code"] == "move_letters" and state(CH4, P2) == post4 and fixc(CH4) == f4 and not free(CH4, "002"),
      "... on the light class once more: refused the same way, nothing moves or counts")
with no_lettering():
    r = run(fix(J4, {"page": "001", "history": "undo"}, 1, 2))[0]
check(not r["ok"] and fixc(CH4) == f4,
      f"... an older page's fix with the lettering failing on our side: nothing counted ({r.get('error_code')}, {fixc(CH4)})")
r = run(fix(J4, {"page": "001", "history": "undo"}, 1, 2))[0]
g4 = fixc(CH4)
check(r["ok"] and files(CH4, "001") == pre4["001"] and hand(CH4, "002") == [] and g4 == f4,
      f"... sent again: page 001 put back from its saved page, page 002 lettered again, the fix bills nothing "
      f"({r.get('error_code')}, {f4} -> {g4})")
with no_lettering():
    r, r2 = lightly(J4, "002", "redo"), lightly(J4, "001")
check(r["ok"] and r2["ok"] and fixc(CH4) == f4, f"... and from now on both ways from saved pages ({r.get('error_code')}, {r2.get('error_code')})")

# ---------------------------------------------------------------- 5. a step that is not the next; two tabs on one group
J5 = "20261221-020400_abcdef"
CH5 = lettered(J5, n=2)
pre5 = state(CH5, P2)
replace_all(J5, P2, "race")
post5, f5 = state(CH5, P2), fixc(CH5)
ids5 = {p: arrow(CH5, p)["id"] for p in P2}
d5 = ojson(CH5 + "detail.enc")["rev"]
r = run(task(J5, "edit", {"page": "001", "history": "undo", "step": "s9999"}))[0]
check(r["error_code"] == "no_undo" and state(CH5, P2) == post5 and fixc(CH5) == f5 and status(CH5)["state"] == "done"
      and ojson(CH5 + "detail.enc")["rev"] == d5,
      f"a step id that is not the page's next (a forged one): the history's own no_undo (never a price for a step that "
      f"cannot move), nothing moves, the detail as it was ({r.get('error_code')})")
r = run(fix(J5, {"page": "001", "history": "undo", "step": "s9999"}, 1, 2))[0]
check(r["error_code"] == "no_undo" and state(CH5, P2) == post5 and fixc(CH5) == f5,
      f"... sent with a fix: no_undo, nothing counted ({r.get('error_code')})")
r = run(task(J5, "edit", {"page": "001", "history": "redo", "step": ids5["001"]}))[0]
check(r["error_code"] == "no_redo" and state(CH5, P2) == post5 and fixc(CH5) == f5,
      f"↷ of a step that is not undone: the history's own no_redo ({r.get('error_code')})")
ta = task(J5, "edit", {"page": "001", "history": "undo", "step": ids5["001"]})
tb = task(J5, "edit", {"page": "002", "history": "undo", "step": ids5["002"], "who": "agent"})
with no_lettering():
    ra = run(ta)[0]
rb = run(tb)[0]
check(ra["ok"] and rb["error_code"] == "no_undo" and state(CH5, P2) == pre5 and fixc(CH5) == f5,
      f"two tabs (or a tab and its agent) send ↶ of the same group from its two pages: the first moves both, free; the "
      f"second finds its step undone: the history's own no_undo, nothing done ({ra.get('error_code')}, {rb.get('error_code')})")
rb = run(fix(J5, {"page": "002", "history": "undo", "step": ids5["002"]}, 1, 2))[0]
check(rb["error_code"] == "no_undo" and state(CH5, P2) == pre5 and fixc(CH5) == f5,
      f"... the second sent with a fix (an older view that priced it): no_undo, nothing counted ({rb.get('error_code')})")

# ---------------------------------------------------------------- 6. a chain on one page; a new branch drops the redo side
J6 = "20261221-020500_abcdef"
CH6 = lettered(J6, n=1)
levels, made = [files(CH6, "001")], []
for label, tk in (
        ("💾 Apply", lambda: fix(J6, {"page": "001", "units": [{"id": 1, "tr": "chain one"}]}, 1, 2)),
        ("▭ a line's frame", lambda: fix(J6, {"page": "001", "units": [{"id": 1, "box": [12, 12, 70, 60]}]}, 1, 2)),
        ("🤖 lines lettered", lambda: fix(J6, {"letter": {"pages": [{"page": "001", "lines": [
            {"id": 2, "tr": "made-up agent line", "lettering": "app"}]}]}, "who": "agent"}, 1, 2))):
    res, _ = run(tk())
    s = arrow(CH6, "001")
    check(res["ok"] and s.get("free") is True and s["id"] not in made,
          f"{label}: lettered, its step free to undo ({res.get('error_code')}, {s})")
    levels.append(files(CH6, "001"))
    made.append(s["id"])
f6, trail = fixc(CH6), []
with no_lettering():
    for i in range(3):
        r = run(task(J6, "edit", {"page": "001", "history": "undo"}))[0]
        trail.append((r.get("error_code") or "ok", files(CH6, "001") == levels[2 - i]))
    for i in range(3):
        r = run(task(J6, "edit", {"page": "001", "history": "redo", "who": "agent"}))[0]
        trail.append((r.get("error_code") or "ok", files(CH6, "001") == levels[i + 1]))
check(trail == [("ok", True)] * 6 and fixc(CH6) == f6,
      f"↶ ↶ ↶ then ↷ ↷ ↷ (the agent's) through Apply, frame, lettering: free, each page state as it was ({trail})")
with no_lettering():
    run(task(J6, "edit", {"page": "001", "history": "undo"}))
    run(task(J6, "edit", {"page": "001", "history": "undo"}))
res, _ = run(fix(J6, {"page": "001", "units": [{"id": 1, "tr": "a new branch"}]}, 1, 2))
names6 = records(CH6, "001")
check(res["ok"] and f"{made[0]}.box.json" in names6 and not [n for n in names6 if n.split(".")[0] in made[1:]]
      and orphans(CH6, "001") == [] and free(CH6, "001"),
      f"a new change after ↶ ↶: the redo side's steps go with their saved pages, the step below keeps its own; every "
      f"blob left is named by a record ({res.get('error_code')}, {len(names6)} objects)")

# ---------------------------------------------------------------- 7. hide / show: free
J7 = "20261221-020600_abcdef"
CH7 = lettered(J7, n=2)
run(task(J7, "edit", {"page": "002", "page_action": "hide"}))
f7, s7 = fixc(CH7), arrow(CH7, "002")
with no_lettering():
    r1 = run(task(J7, "edit", {"page": "002", "history": "undo"}))[0]
    shown = "002" not in hidden_of(CH7)
    r2 = run(task(J7, "edit", {"page": "002", "history": "redo"}))[0]
check(s7["what"] == "hide" and s7.get("free") is True and r1["ok"] and shown and r2["ok"] and "002" in hidden_of(CH7)
      and fixc(CH7) == f7, f"↶ / ↷ of a hide step: free, no fix, nothing lettered ({s7}, {r1.get('error_code')}, {r2.get('error_code')})")

# ---------------------------------------------------------------- 8. the cap: the record farthest from the cursor goes first
J8 = "20261221-020700_abcdef"
CH8 = lettered(J8, n=1)
run(fix(J8, {"page": "001", "units": [{"id": 1, "tr": "cap one"}]}, 1, 2))
E1 = arrow(CH8, "001")
size1 = sum(ojson(CH8 + f"hist/001/{E1['id']}.box.json")["size"].values())
cap0 = history.REC_BYTES
history.REC_BYTES = int(size1 * 1.3)
try:
    res, _ = run(fix(J8, {"page": "001", "units": [{"id": 1, "tr": "cap two"}]}, 1, 2))
finally:
    history.REC_BYTES = cap0
E2 = arrow(CH8, "001")
names8 = records(CH8, "001")
check(res["ok"] and f"{E2['id']}.box.json" in names8 and f"{E1['id']}.box.json" not in names8 and orphans(CH8, "001") == [],
      f"over the cap ({int(size1 * 1.3)} bytes here): the older record goes first with its blobs, the newest stays "
      f"({res.get('error_code')}, {names8})")
with no_lettering():
    r1 = run(task(J8, "edit", {"page": "001", "history": "undo"}))[0]
f8 = fixc(CH8)
r2, r3 = lightly(J8, "001"), run(task(J8, "edit", {"page": "001", "history": "undo"}))[0]
check(r1["ok"] and r2["error_code"] == "move_letters" and r3["ok"] and fixc(CH8) == f8,
      f"... its ↶ free; the next ↶ (no saved page any more) lettered on the GPU class, nothing counted "
      f"({r1.get('error_code')}, {r2.get('error_code')}, {r3.get('error_code')})")

# ---------------------------------------------------------------- 9. price list v 1: as before
J9 = "20261221-020800_abcdef"
CH9 = lettered(J9, n=2, bx=1)
res, _ = run(task(J9, "edit", {"edits": [{"page": p, "units": [{"id": 1, "tr": f"v1 {p}"}]} for p in P2],
                               "what": "replace"}, bx=1))
check(res["ok"] and records(CH9, "001") == [] and records(CH9, "002") == []
      and not any(arrow(CH9, p).get("g") for p in P2) and not free(CH9, "001"),
      f"price list v 1: Replace all keeps no saved page, no group, no free mark ({res.get('error_code')})")
with no_lettering():
    r = run(task(J9, "edit", {"page": "001", "history": "undo"}, bx=1))[0]
check(not r["ok"], f"... its ↶ letters the page again as before (it fails where the worker fails) ({r.get('error_code')})")

# ---------------------------------------------------------------- 10. Hy4: a page translated again, ↶ ↷ with no Hy4 call
class FakeFWNew(FakeFW):
    """The Hy4 stand-in with new words on every call (a page translated again gets lines of its own)."""

    def __call__(self, url, data, headers, timeout):
        code, body, h = super().__call__(url, data, headers, timeout)
        return code, body.replace(b"made-up line", f"made-up line {self.n}".encode()), h


fw = FakeFWNew()   # (HY4 reads `fw` when it is called)
J10 = "20261221-020900_abcdef"
CH10 = lettered(J10, n=1, options={"translator": "hy4"})
n0 = fw.n
res, _ = run(fix(J10, {"page": "001", "what": "translate"}, 1, 2, action="redo"))
n1, s10, post10, st10 = fw.n, arrow(CH10, "001") or {}, files(CH10, "001"), status(CH10)["bx"]
with no_lettering():
    r1 = run(task(J10, "edit", {"page": "001", "history": "undo"}))[0]
    r2 = run(task(J10, "edit", {"page": "001", "history": "redo"}))[0]
check(res["ok"] and n1 > n0 and s10.get("what") == "retranslate" and s10.get("free") is True and r1["ok"] and r2["ok"]
      and fw.n == n1 and files(CH10, "001") == post10 and same_bx(status(CH10)["bx"], st10),
      f"Hy4: 🈂 a page translated again (Hy4 called), its ↶ ↷ free with no Hy4 call, the counts as they were "
      f"({res}, {n1 - n0} Hy4 calls, {s10}, {r1.get('error_code')}, {r2.get('error_code')})")

# ---------------------------------------------------------------- 11. a page of the group deleted
J11 = "20261221-021000_abcdef"
CH11 = lettered(J11, n=3)
pre11 = state(CH11, P3)
replace_all(J11, P3, "gone")
r = run(task(J11, "edit", {"page": "003", "page_action": "delete", "confirm": True}))[0]
gone = keys(CH11 + "hist/003/")
with no_lettering():
    r1 = run(task(J11, "edit", {"page": "001", "history": "undo"}))[0]
check(r["ok"] and gone == [] and r1["ok"] and state(CH11, P2) == {p: pre11[p] for p in P2},
      f"a page of the group deleted (its saved pages with it): one ↶ moves the pages left, free "
      f"({r.get('error_code')}, {gone[:3]}, {r1.get('error_code')})")

def plant(job, rel, data):
    """The store's object of the project's file rel, as a push that stopped half-way leaves it (sealed as any)."""
    client.put_object(Bucket=B, Key=f"ch/{U}/{job}/{rel}", Body=crypt.encrypt_bytes(CKS[job], data, job, rel))


def unrecorded(job, ch, p, words):
    """The page's line 1 as a stopped push left it: on the store, with no step that holds it."""
    tr = ojson(ch + f"trans/{p}.json")
    tr["units"]["1"]["tr"] = words
    plant(job, f"trans/{p}.json", json.dumps(tr, ensure_ascii=False).encode("utf-8"))


# ---------------------------------------------------------------- 12. a lettered picture not there: a fix, priced first
J12 = "20261221-021100_abcdef"
CH12 = lettered(J12, n=1)
client.delete_object(Bucket=B, Key=CH12 + "out/001.png")   # (a push that stopped after the old picture went)
pre12, f12 = files(CH12, "001"), fixc(CH12)
APPLY12 = {"page": "001", "units": [{"id": 1, "tr": "after a stop"}]}
r = run(task(J12, "edit", APPLY12))[0]
check(r["error_code"] == "quote_needed" and files(CH12, "001") == pre12 and fixc(CH12) == f12,
      f"a lettered page whose picture is not there (a push that stopped after removing it): 💾 Apply without a fix is "
      f"quote_needed (never a free lettering), nothing changed ({r.get('error_code')})")
r = run(fix(J12, APPLY12, 1, 2))[0]
g12 = fixc(CH12) or {}
check(r["ok"] and files(CH12, "001")["out/001.png"] is not None and g12.get("r") == (f12 or {}).get("r", 0) + 1,
      f"... with its fix: lettered, one fix counted ({r.get('error_code')}, {f12} -> {g12})")

# ---------------------------------------------------------------- 13. ↶ with its saved page and its picture not there
J13 = "20261221-021200_abcdef"
CH13 = lettered(J13, n=1)
run(fix(J13, {"page": "001", "units": [{"id": 1, "tr": "kept then lost"}]}, 1, 2))
s13, f13 = arrow(CH13, "001"), fixc(CH13)
client.delete_object(Bucket=B, Key=CH13 + "out/001.png")
client.delete_object(Bucket=B, Key=CH13 + f"hist/001/{s13['id']}.box.json")
pre13 = files(CH13, "001")
r = lightly(J13, "001")
h13 = page(CH13, "001")["hist"]
check(r["error_code"] == "move_letters" and files(CH13, "001") == pre13 and fixc(CH13) == f13
      and not any(s.get("free") for s in h13.get("steps") or []),
      f"↶ of a step whose saved page and picture are not there (an agent's, or an older view's): move_letters, nothing "
      f"moves, no step marked free ({r.get('error_code')})")
r = run(task(J13, "edit", {"page": "001", "history": "undo"}))[0]
g13 = fixc(CH13)
check(r["ok"] and g13 == f13 and files(CH13, "001")["out/001.png"] is not None
      and (arrow(CH13, "001", back=False) or {}).get("id") == s13["id"],
      f"... on the GPU class: the page lettered again, nothing counted ({r.get('error_code')}, {f13} -> {g13})")

# ---------------------------------------------------------------- 14. text no step holds, under a hide / show step
J14 = "20261221-021300_abcdef"
CH14 = lettered(J14, n=2)
run(task(J14, "edit", {"page": "001", "page_action": "hide"}))
run(task(J14, "edit", {"page": "001", "page_action": "show"}))
s14, f14 = arrow(CH14, "001"), fixc(CH14)
tr14 = ojson(CH14 + "trans/001.json")["units"]["1"]["tr"]
ids14 = [s["id"] for s in page(CH14, "001")["hist"]["steps"]]
unrecorded(J14, CH14, "001", "made-up text no step holds")
pre14 = files(CH14, "001")
r = lightly(J14, "001", step=s14["id"])
check(s14["what"] == "show" and s14.get("free") is True and r["error_code"] == "move_letters"
      and files(CH14, "001") == pre14 and "001" not in hidden_of(CH14) and fixc(CH14) == f14 and not free(CH14, "001"),
      f"↶ of a show step over text no step holds and no saved page of the state in force (a push that stopped "
      f"half-way): the page is to be lettered again - move_letters, nothing moves, the fresh detail without the mark "
      f"({r.get('error_code')})")
r = run(task(J14, "edit", {"page": "001", "history": "undo", "step": s14["id"]}))[0]
h14 = page(CH14, "001")["hist"]
check(r["ok"] and fixc(CH14) == f14 and ojson(CH14 + "trans/001.json")["units"]["1"]["tr"] == tr14
      and "001" in hidden_of(CH14) and [s["id"] for s in h14["steps"]] == ids14
      and (arrow(CH14, "001", back=False) or {}).get("id") == s14["id"],
      f"... on the GPU class: that text set aside (never made a step), the show step undone (the page hidden), the page "
      f"lettered with the text in force, nothing counted ({r.get('error_code')}, {[s['id'] for s in h14['steps']]})")

# ---------------------------------------------------------------- 14b. the same with a saved page of the state in force
J14B = "20261221-021310_abcdef"
CH14B = lettered(J14B, n=2)
run(fix(J14B, {"page": "001", "units": [{"id": 1, "tr": "kept before the hide"}]}, 1, 2))
in14b = files(CH14B, "001")
run(task(J14B, "edit", {"page": "001", "page_action": "hide"}))
run(task(J14B, "edit", {"page": "001", "page_action": "show"}))
s14b, f14b = arrow(CH14B, "001"), fixc(CH14B)
ids14b = [s["id"] for s in page(CH14B, "001")["hist"]["steps"]]
unrecorded(J14B, CH14B, "001", "made-up text no step holds")
run(task(J14B, "edit", {"page": "002", "page_action": "hide"}))   # (another page's step: a fresh detail)
seen14b = free(CH14B, "001")
with no_lettering():
    r = run(task(J14B, "edit", {"page": "001", "history": "undo", "step": s14b["id"]}))[0]
check(seen14b and r["ok"] and files(CH14B, "001") == in14b and "001" in hidden_of(CH14B) and fixc(CH14B) == f14b
      and [s["id"] for s in page(CH14B, "001")["hist"]["steps"]] == ids14b
      and (arrow(CH14B, "001", back=False) or {}).get("id") == s14b["id"],
      f"↶ of a show step over text no step holds, the state in force saved (the Apply's saved page): the page put "
      f"back from it first, then the show step undone - free (the view said so), nothing lettered or counted, no "
      f"step made ({seen14b}, {r.get('error_code')})")

# ---------------------------------------------------------------- 15. a page of the group with text no step holds
J15 = "20261221-021400_abcdef"
CH15 = lettered(J15, n=2)
pre15 = state(CH15, P2)
replace_all(J15, P2, "group")
f15 = fixc(CH15)
unrecorded(J15, CH15, "002", "made-up text no step holds")
mid15 = files(CH15, "002")
with no_lettering():
    r = run(task(J15, "edit", {"page": "001", "history": "undo"}))[0]
check(r["ok"] and state(CH15, P2) == pre15 and fixc(CH15) == f15,
      f"a group whose other page holds text no step holds (its saved page proves the state in force): that page put "
      f"back first, then ↶ moves the whole group, free ({r.get('error_code')})")
J15B = "20261221-021410_abcdef"
CH15B = lettered(J15B, n=2)
replace_all(J15B, P2, "group")
f15b, s15b = fixc(CH15B), arrow(CH15B, "002")
unrecorded(J15B, CH15B, "002", "made-up text no step holds")
client.delete_object(Bucket=B, Key=CH15B + f"hist/002/{s15b['id']}.box.json")   # (nothing proves that page's state)
mid15b = files(CH15B, "002")
with no_lettering():
    r = run(task(J15B, "edit", {"page": "001", "history": "undo"}))[0]
check(r["ok"] and files(CH15B, "002") == mid15b and fixc(CH15B) == f15b and arrow(CH15B, "002")["id"] == s15b["id"],
      f"... no saved page of that page's state: ↶ moves the clicked page alone, free; that page is left as it is "
      f"({r.get('error_code')})")

# ---------------------------------------------------------------- 16. a record a stopped push left under the next step id
J16 = "20261221-021500_abcdef"
CH16 = lettered(J16, n=1)
pre16 = files(CH16, "001")
run(fix(J16, {"page": "001", "units": [{"id": 1, "tr": "orphan below"}]}, 1, 2))
s16, f16, post16 = arrow(CH16, "001"), fixc(CH16), files(CH16, "001")
nxt16 = f"s{int(s16['id'][1:]) + 1:04d}"
plant(J16, f"hist/001/{nxt16}.box.json", opened(CH16 + f"hist/001/{s16['id']}.box.json"))
unrecorded(J16, CH16, "001", "made-up text of a stopped push")
with no_lettering():
    r = run(task(J16, "edit", {"page": "001", "history": "undo"}))[0]
check(r["ok"] and files(CH16, "001") == pre16 and fixc(CH16) == f16
      and [s["id"] for s in page(CH16, "001")["hist"]["steps"]][-1] == s16["id"],
      f"a stopped push left a record under the next step id and text no step holds: ↶ puts the page back from the "
      f"step's own saved page first, then undoes it - free, no step made ({r.get('error_code')})")
with no_lettering():
    r = run(task(J16, "edit", {"page": "001", "history": "redo"}))[0]
check(r["ok"] and files(CH16, "001") == post16 and fixc(CH16) == f16, f"... and ↷ back, free ({r.get('error_code')})")
unrecorded(J16, CH16, "001", "made-up text of a stopped push")
r = run(fix(J16, {"page": "001", "units": [{"id": 2, "tr": "an Apply over it"}]}, 1, 2))[0]
st16 = page(CH16, "001")["hist"]["steps"]
r1 = run(task(J16, "edit", {"page": "001", "history": "undo"}))[0]   # (the Apply kept no saved page over that text)
nx16 = arrow(CH16, "001") or {}
r2 = lightly(J16, "001")
check(r["ok"] and [s["id"] for s in st16][-2:] == [nxt16, f"s{int(nxt16[1:]) + 1:04d}"] and st16[-2]["who"] == "user"
      and r1["ok"] and nx16.get("id") == nxt16 and nx16.get("free") is not True and r2["error_code"] == "move_letters",
      f"... an Apply over such text: that text became step {nxt16} with no saved page (the record left under its id "
      f"is never its own): its ↶ is to be lettered, never put back from that record ({r.get('error_code')}, {r1.get('error_code')}, "
      f"{r2.get('error_code')}, {nx16})")

# ---------------------------------------------------------------- 17. the Worker's free-move mark (move 1)
J17 = "20261221-021600_abcdef"
CH17 = lettered(J17, n=1)
run(fix(J17, {"page": "001", "units": [{"id": 1, "tr": "moved"}]}, 1, 2))
post17, f17 = files(CH17, "001"), fixc(CH17)
with no_lettering():
    r1 = run(task(J17, "edit", {"page": "001", "history": "undo"}, move=1))[0]
    r2 = run(task(J17, "edit", {"page": "001", "history": "redo", "who": "agent"}, move=1))[0]
check(r1["ok"] and r2["ok"] and files(CH17, "001") == post17 and fixc(CH17) == f17,
      f"a free ↶ / ↷ the Worker marked move 1: moved as without the mark, nothing lettered or counted "
      f"({r1.get('error_code')}, {r2.get('error_code')})")
for label, tk in (
        ("a 💾 Apply", task(J17, "edit", {"page": "001", "units": [{"id": 1, "tr": "not a move"}]}, move=1)),
        ("a hide", task(J17, "edit", {"page": "001", "page_action": "hide"}, move=1)),
        ("a ↶ with a sealed fix", task(J17, "edit", {"page": "001", "history": "undo", "fix_ok": {"p": 1, "b": 2}}, move=1)),
        ("a ↶ of a project of price list v 1", task(J9, "edit", {"page": "002", "history": "undo"}, bx=1, move=1))):
    ch = CH9 if "v 1" in label else CH17
    before, st0 = state(ch, P2 if ch == CH9 else ["001"]), status(ch)
    r = run(tk)[0]
    check(r["error_code"] == "bad_task" and state(ch, P2 if ch == CH9 else ["001"]) == before
          and status(ch)["state"] == st0["state"] and fixc(ch) == st0["bx"].get("fix"),
          f"the mark on {label}: bad_task, the project as it was ({r.get('error_code')})")
for bad in ({"move": 2}, {"move": True}, {"move": "1"}, {"move": 1, "light": 2}, {"move": 1, "light": True},
            {"move": 1, "fix": {"p": 1, "b": 2, "credits": 47}}):
    try:
        pipeline.check_task({**task(J17, "edit", {"page": "001", "history": "undo"}), **bad})
        code = ""
    except pipeline.TaskError as e:
        code = e.code
    check(code == "bad_task", f"check_task: {bad}: bad_task ({code})")
try:
    pipeline.check_task(task(J17, "redo", {"page": "001", "what": "translate"}, move=1))
    code = ""
except pipeline.TaskError as e:
    code = e.code
check(code == "bad_task", f"check_task: the mark on a redo (🈂): bad_task ({code})")
client.delete_object(Bucket=B, Key=CH17 + f"hist/001/{arrow(CH17, '001')['id']}.box.json")
for bad in ({"letters": 2}, {"letters": True}, {"letters": 1, "light": 1}):
    r = run({**task(J17, "edit", {"page": "001", "history": "undo"}, move=1), **bad})[0]
    check(r["error_code"] == "bad_task" and files(CH17, "001") == post17, f"{bad} beside the mark: bad_task ({r.get('error_code')})")
r = run(task(J17, "edit", {"page": "001", "history": "undo"}, letters=1))[0]
check(r["error_code"] == "bad_task" and files(CH17, "001") == post17, f"letters without the mark: bad_task ({r.get('error_code')})")
r = run(task(J17, "edit", {"page": "001", "history": "undo"}, move=1, letters=1))[0]
check(r["ok"] and files(CH17, "001") != post17 and fixc(CH17) == f17,
      f"a marked ↶ whose page is lettered again (no saved page), sent for it: lettered, nothing counted ({r.get('error_code')})")

# ---------------------------------------------------------------- 18. a picture a stopped push removed, its saved page whole
J18 = "20261221-021700_abcdef"
CH18 = lettered(J18, n=1)
pre18 = files(CH18, "001")
run(fix(J18, {"page": "001", "units": [{"id": 1, "tr": "then stopped"}]}, 1, 2))
s18, f18, post18 = arrow(CH18, "001"), fixc(CH18), files(CH18, "001")
rec18 = ojson(CH18 + f"hist/001/{s18['id']}.box.json")
mine18 = {keyed(rec18[side][n], n, J18, "001") for n in rec18["pre"] if rec18["pre"][n] != rec18["post"][n]
          for side in ("pre", "post") if rec18[side][n]}
client.delete_object(Bucket=B, Key=CH18 + "out/001.png")   # (the old picture went first, the push stopped there)
got18, orig_get = [], client.get_object


def logged_get(**kw):
    got18.append(kw["Key"])
    return orig_get(**kw)


client.get_object = logged_get
try:
    with no_lettering():
        r = run(task(J18, "edit", {"page": "001", "history": "undo"}))[0]
finally:
    client.get_object = orig_get
blobs18 = {k.rsplit("/", 1)[1] for k in got18 if "/hist/" in k and BLOB_RE.match(k.rsplit("/", 1)[1])}
want18 = keyed(rec18["post"]["out.png"], "out.png", J18, "001")
check(r["ok"] and files(CH18, "001") == pre18 and fixc(CH18) == f18 and want18 in blobs18 and blobs18 <= mine18,
      f"↶ of a step whose lettered picture a stopped push removed (its saved page whole): the picture put back from "
      f"it, then the step undone - free, nothing lettered or counted; only that step's blobs fetched "
      f"({r.get('error_code')}, {len(blobs18)} blobs)")
client.delete_object(Bucket=B, Key=CH18 + "out/001.png")
with no_lettering():
    r = run(task(J18, "edit", {"page": "001", "history": "redo"}))[0]
check(r["ok"] and files(CH18, "001") == post18 and fixc(CH18) == f18,
      f"... the same before ↷ (the state in force: the step's own `pre`): free ({r.get('error_code')})")
client.delete_object(Bucket=B, Key=CH18 + "out/001.png")
client.delete_object(Bucket=B, Key=CH18 + f"hist/001/{want18}")
mid18 = files(CH18, "001")
r = lightly(J18, "001")
check(r["error_code"] == "move_letters" and files(CH18, "001") == mid18 and fixc(CH18) == f18 and not free(CH18, "001"),
      f"... its blob lost too: move_letters on the light class, nothing moves ({r.get('error_code')})")
r = run(task(J18, "edit", {"page": "001", "history": "undo"}))[0]
check(r["ok"] and fixc(CH18) == f18 and (arrow(CH18, "001", back=False) or {}).get("id") == s18["id"],
      f"... on the GPU class: undone, nothing counted ({r.get('error_code')})")

# ---------------------------------------------------------------- 19. 🪶 a free move on the light class
J19 = "20261221-021800_abcdef"
CH19 = lettered(J19, n=1)
pre19 = files(CH19, "001")
run(fix(J19, {"page": "001", "units": [{"id": 1, "tr": "light move"}]}, 1, 2))
post19, f19 = files(CH19, "001"), fixc(CH19)
UNDO19 = {"page": "001", "history": "undo"}
try:
    out19 = pipeline.check_task({**task(J19, "edit", UNDO19), "move": 1, "light": 1})
except pipeline.TaskError as e:
    out19 = e.code
check(isinstance(out19, dict) and out19.get("move") == 1 and out19.get("light") == 1,
      f"check_task: a free move with the light mark the Worker gives it: taken ({out19 if not isinstance(out19, dict) else ''})")
with no_lettering():
    r1 = run(task(J19, "edit", UNDO19, move=1, light=1), light=True)[0]
    mid19 = files(CH19, "001")
    r2 = run(task(J19, "edit", {"page": "001", "history": "redo"}, move=1, light=1), light=True)[0]
check(r1["ok"] and r2["ok"] and mid19 == pre19 and files(CH19, "001") == post19 and fixc(CH19) == f19,
      f"a marked free ↶ / ↷ on the light class: moved from the saved pages, nothing lettered or counted "
      f"({r1.get('error_code')}, {r2.get('error_code')})")
unrecorded(J19, CH19, "001", "made-up text of a stopped push")
with no_lettering():
    r = run(task(J19, "edit", UNDO19, move=1, light=1), light=True)[0]
check(r["ok"] and files(CH19, "001") == pre19 and fixc(CH19) == f19,
      f"... over text a stopped push left (the state in force saved): put back first, then moved - on the light class, "
      f"free ({r.get('error_code')})")
with no_lettering():
    run(task(J19, "edit", {"page": "001", "history": "redo"}, move=1, light=1), light=True)
client.delete_object(Bucket=B, Key=CH19 + f"hist/001/{arrow(CH19, '001')['id']}.box.json")
mid19 = files(CH19, "001")
r = run(task(J19, "edit", UNDO19, move=1, light=1), light=True)[0]
check(r["error_code"] == "move_letters" and files(CH19, "001") == mid19 and fixc(CH19) == f19 and not free(CH19, "001"),
      f"... a marked move whose page would be lettered again (no saved page): move_letters on the light class, nothing "
      f"moved (sent again, it goes to the GPU class) ({r.get('error_code')})")
gate19 = pipeline._Bill.fix_gate
pipeline._Bill.fix_gate = lambda self, *a, **k: None   # (a fix gate that would let that lettering go free)
try:
    r = run(task(J19, "edit", UNDO19, move=1, light=1), light=True)[0]
finally:
    pipeline._Bill.fix_gate = gate19
check(r["error_code"] == "move_letters" and files(CH19, "001") == mid19 and fixc(CH19) == f19,
      f"... the light class letters nothing whatever the fix gate says: its own plan check refuses it "
      f"({r.get('error_code')})")
for label, tk in (("a hide with the move mark", task(J19, "edit", {"page": "001", "page_action": "hide"}, move=1, light=1)),
                  ("a ↶ with the light mark alone", task(J19, "edit", UNDO19, light=1))):
    before = files(CH19, "001")
    r = run(tk, light=True)[0]
    check(r["error_code"] == "bad_task" and files(CH19, "001") == before and "001" not in hidden_of(CH19),
          f"the light class: {label}: bad_task, the project as it was ({r.get('error_code')})")


# ---------------------------------------------------------------- 19b. 🪶 ... in every state a move is sent in
# The Worker marks every free move (projects.js boxTask), whatever the project's state: every page lettered and its
# last run done, failed or stopped, or the project waiting with pages still to letter. Where it is not at rest the light
# class fetches it whole (_Run._lazy_ok), and runs the move as the GPU class does: the same end from the same store.
def snap(ch):
    return {k: raw(k) for k in keys(ch)}


def put_back(ch, s):
    for k in keys(ch):
        if k not in s:
            client.delete_object(Bucket=B, Key=k)
    for k, b in s.items():
        client.put_object(Bucket=B, Key=k, Body=b)


def ended(job, ch, st, unlettered=()):
    """The project as a run that ended `st` leaves it (job.json, status.json); the pages `unlettered` read and not yet
    translated or lettered (no lines, pictures or history of theirs)."""
    j = ojson(ch + "job.json")
    j["state"] = st
    plant(job, "job.json", json.dumps(j, ensure_ascii=False).encode("utf-8"))
    for p in unlettered:
        for k in keys(ch):
            rel = k[len(ch):]
            if rel.startswith((f"trans/{p}.", f"clean/{p}.", f"out/{p}.", f"out/{p}_", f"hist/{p}.", f"hist/{p}/")):
                client.delete_object(Bucket=B, Key=k)
    s = status(ch)
    s.update(state=st, n_done=s["n_pages"] - len(unlettered), error_code="failed" if st == "failed" else "")
    client.put_object(Bucket=B, Key=ch + "status.json", Body=json.dumps(s).encode("utf-8"))


def end_of(ch, r):
    st = status(ch)
    return {"ok": r["ok"], "state": r["state"], "code": r.get("error_code"), "001": files(ch, "001"),
            "002": files(ch, "002"), "status": (st["state"], st.get("n_done")), "fix": fixc(ch),
            "job": ojson(ch + "job.json").get("state"), "next": (arrow(ch, "001", back=False) or {}).get("id")}


J19B = "20261221-021900_abcdef"
CH19B = lettered(J19B, n=2)
pre19b = files(CH19B, "001")
run(fix(J19B, {"page": "001", "units": [{"id": 1, "tr": "light move in any state"}]}, 1, 2))
step19b, base19b, post19b = arrow(CH19B, "001"), snap(CH19B), files(CH19B, "001")
for st, gone in (("failed", ()), ("stopped", ()), ("awaiting", ("002",))):
    rest = "done" if st == "stopped" else st
    put_back(CH19B, base19b)
    ended(J19B, CH19B, st, gone)
    s0, f0 = snap(CH19B), fixc(CH19B)
    with no_lettering():
        rl = run(task(J19B, "edit", {"page": "001", "history": "undo"}, move=1, light=1), light=True)[0]
    light_end = end_of(CH19B, rl)
    put_back(CH19B, s0)
    with no_lettering():
        rg = run(task(J19B, "edit", {"page": "001", "history": "undo"}, move=1))[0]
    gpu_end = end_of(CH19B, rg)
    check(rl["state"] == rest and not rl.get("error_code") and light_end == gpu_end and light_end["001"] == pre19b
          and light_end["status"][0] == rest and light_end["fix"] == f0
          and light_end["next"] == step19b["id"] and (rl.get("pulled") or {}).get("lazy") is False,
          f"a free ↶ of a project {st}{' with page 002 still to letter' if gone else ', every page lettered'}: on the light "
          f"class (the project fetched whole) it ends as on the GPU class - moved from its saved pages, nothing lettered "
          f"or counted, {'done' if rest != st else 'its state kept'} ({rl.get('error_code')}, {rl['state']}; GPU {rg.get('error_code')}, {rg['state']}; "
          f"{[k for k in light_end if light_end[k] != gpu_end[k]]})")
    with no_lettering():
        r = run(task(J19B, "edit", {"page": "001", "history": "redo"}, move=1, light=1), light=True)[0]
    check(r["state"] == rest and not r.get("error_code") and files(CH19B, "001") == post19b and fixc(CH19B) == f0,
          f"... and its ↷ on the light class: the step again, free ({r.get('error_code')}, {r['state']})")

# 19c. ... reached the page's own way: page 001 hidden at the quote, the quote confirmed and the rest lettered, an Apply on
# page 002, page 001 shown again: the project waits for a new quote with 2 of 3 pages lettered. A free ↶ of page 002 on
# the light class (fetched whole) ends as on the GPU class: the page back, nothing lettered, the quote as it was
J19C = "20261221-022000_abcdef"
CH19C = f"ch/{U}/{J19C}/"
upload(J19C, 3)
run(task(J19C, "start", {"title": ""}, options=OPTS))
r19c = run(task(J19C, "edit", {"page": "001", "page_action": "hide"}))[0]
q = status(CH19C)["bx"]
run(task(J19C, "continue", {"quote_ok": {"n": q["q"]["app"], "a": q["qa"]["app"]}},
         quote={"n": q["q"]["app"], "a": q["qa"]["app"], "credits": q.get("credits", 0)}))
lettered19c = status(CH19C)
pre19c = files(CH19C, "002")
run(fix(J19C, {"page": "002", "units": [{"id": 1, "tr": "light move at the quote"}]}, 1, 2))
post19c = files(CH19C, "002")
run(task(J19C, "edit", {"page": "001", "page_action": "show"}))
s19c = status(CH19C)
check(r19c["ok"] and lettered19c["state"] == "done" and s19c["state"] == "awaiting" and s19c.get("n_done") == 2
      and s19c.get("n_pages") == 3 and post19c != pre19c,
      f"19c: hidden at the quote, the rest lettered ({lettered19c['state']}), an Apply on page 002, page 001 shown again: "
      f"the project waits, 2 of 3 lettered ({s19c['state']}, {s19c.get('n_done')} / {s19c.get('n_pages')})")


def quote_end(ch, r):
    st = status(ch)
    return {"ok": r["ok"], "state": r["state"], "code": r.get("error_code"), **{p: files(ch, p) for p in P3},
            "status": (st["state"], st.get("n_done"), st.get("note_code")),
            "bx": {k: v for k, v in st["bx"].items() if k != "rev"}, "job": ojson(ch + "job.json").get("state"),
            "hidden": hidden_of(ch)}


s0 = snap(CH19C)
with no_lettering():
    rl = run(task(J19C, "edit", {"page": "002", "history": "undo"}, move=1, light=1), light=True)[0]
light_end = quote_end(CH19C, rl)
put_back(CH19C, s0)
with no_lettering():
    rg = run(task(J19C, "edit", {"page": "002", "history": "undo"}, move=1))[0]
gpu_end = quote_end(CH19C, rg)
want_bx = {k: v for k, v in s19c["bx"].items() if k != "rev"}
check(rl["state"] == "awaiting" and not rl.get("error_code") and light_end == gpu_end and light_end["002"] == pre19c
      and light_end["bx"] == want_bx and light_end["status"][:2] == ("awaiting", 2)
      and (rl.get("pulled") or {}).get("lazy") is False,
      f"19c: a free ↶ of page 002 while the project waits for its new quote: on the light class (fetched whole) as on the "
      f"GPU class - the page back from its saved page, nothing lettered or counted, the quote and the state as they were "
      f"({rl.get('error_code')}, {rl['state']}; GPU {rg.get('error_code')}, {rg['state']}; "
      f"{[k for k in light_end if light_end[k] != gpu_end[k]]}; bx {light_end['bx'] == want_bx})")

seen_keys, bad = status_seen.problems()
check(not bad, f"verify_stored: every status.json written here is clear by the contract ({len(status_seen.SEEN)} writes; {bad[:2]})")
fake.stop()
check.done()
