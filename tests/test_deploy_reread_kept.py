# SPDX-License-Identifier: AGPL-3.0-only
"""↶ ↷ A finished page read or translated again whose new state waits for a quote (deploy/pipeline.py, pricing v2): the new
reading finds text boxes no confirmed quote holds, so the page rests without its picture. The finished page is not lost: the
change is a step of the page's history (transapp/history.py `wait`), ↶ gives the finished page back exactly (every file of
it byte for byte, nothing lettered, nothing charged, on the class without a card), ↷ the waiting page. Once its quote is
confirmed the same step holds the lettered page: ↶ the finished page of before, ↷ the paid one, free.
Checked: a page never changed before and one edited before; 🔎 and 🈂; read again twice; several pages as one step, one of them
waiting; steps below it still there; an edit after ↶; a page hidden on top; a second reading or a lettering that fails; a
history the store did not get after the lettering; a saved page that is gone; a page read for the first time gets no such
step; the sealed detail lists the steps; a hidden page that waits is not read or translated again; hidden and shown more
often than a history holds steps, and saved pages over their bounds: the finished page is still there.
Made-up pages; no model, no GPU, no network.
Usage: <python> tests/test_deploy_reread_kept.py"""
import json
import os
import sys
import time

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..")))
from tests.fake_llm import Check, FakeLLM, make_cfg, page_png, tmp_root  # noqa: E402
from transapp import headless, history  # noqa: E402
from deploy import crypt, pipeline, r2sync  # noqa: E402
from tests import status_seen  # noqa: E402

status_seen.install()   # (every status.json written is checked by verify_stored at the end)


class NewWords(FakeLLM):
    """New words on every call: a page done again really changes."""
    n = 0

    def reply_for(self, body):
        d = json.loads(super().reply_for(body))
        with self.lock:
            self.n += 1
        for x in d.get("lines", ()):
            x["text"] += f" {self.n}"
        return json.dumps(d, ensure_ascii=False)


check = Check()
root = tmp_root("deploy_reread_kept_")
fake = NewWords().start()
for k in ("FAKE_WORKER_DELAY", "FAKE_WORKER_FAIL", "FAKE_WORKER_FAIL_PAGE", "FAKE_WORKER_MORE"):
    os.environ.pop(k, None)
B = "bucket"
quiet = lambda *a: None   # noqa: E731
PEM, PUB = crypt.make_pipeline_keys()
CKS = {}
MEM = os.path.join(root, "mem")
client = r2sync.FolderClient(os.path.join(root, "store"))
store = (client, B)
cfg = make_cfg(os.path.join(root, "container"), fake.url)
OPTS = {"src": "ja", "dst": "en"}
U = "u-1"
FILES = ("layout/{}.json", "trans/{}.json", "masks/{}_text.png", "masks/{}_bubbles.png", "clean/{}.png", "clean/{}.json",
         "out/{}.png", "out/{}_fit.json", "out/{}_left.json", "out/{}_facts.json")


def raw(key):
    return client.get_object(Bucket=B, Key=key)["Body"].read()


def has(key):
    try:
        raw(key)
        return True
    except Exception:   # noqa: BLE001 (the folder store's "no such key")
        return False


def opened(key):
    parts = key.split("/", 3)
    return crypt.decrypt_bytes(CKS[parts[2]], raw(key), parts[2], parts[3])


def ojson(key):
    return json.loads(opened(key))


def write(key, data):
    parts = key.split("/", 3)
    client.put_object(Bucket=B, Key=key, Body=crypt.encrypt_bytes(CKS[parts[2]], data, parts[2], parts[3]))


def factory(cfg_t, user, on_event, log):
    return headless.Session(cfg_t, user=user, on_event=on_event, log=quiet)


def task(job, action, fields=None, bx=2, **extra):
    ck = CKS.setdefault(job, os.urandom(32))
    env = crypt.seal_task(PUB, ck, U, job, action, fields or {}, None)
    return {"user": U, "job": job, "action": action, "envelope": env, "arrived": int(time.time()), "bx": bx, **extra}


def run(tk, light=False, **env):
    log = []
    orig = client.put_object

    def put(**kw):
        log.append(kw["Key"])
        return orig(**kw)
    client.put_object = put
    os.environ.update(env)
    try:
        res = pipeline.work(tk, store, cfg, [PEM], session_factory=factory, throttle=0.2, log=quiet, mem_dir=MEM,
                            require_memory=False, build="abc123", light=light)
    finally:
        client.put_object = orig
        for k in env:
            os.environ.pop(k, None)
    return res, log


def upload(job, n):
    ck = CKS.setdefault(job, os.urandom(32))
    man = {"v": 1, "title": "made-up project", "files": []}
    for i in range(1, n + 1):
        obj, data = f"f{i:03d}", page_png(label=str(i))
        client.put_object(Bucket=B, Key=f"in/{U}/{job}/{obj}", Body=crypt.encrypt_bytes(ck, data, job, obj))
        man["files"].append({"obj": obj, "name": f"made-up page {i}.png", "size": len(data)})
    client.put_object(Bucket=B, Key=f"in/{U}/{job}/manifest", Body=crypt.encrypt_json(ck, man, job, "manifest"))


def hist_of(ch, p="001"):
    """Every stored object of a page's history, as it is."""
    ks = [o["Key"] for o in client.list_objects_v2(Bucket=B, Prefix=ch + "hist/" + p)["Contents"]]
    return {k: raw(k) for k in ks}


def confirm(job, ch, **env):
    q = status(ch)["bx"]
    return run(task(job, "continue", {"quote_ok": {"n": q["q"]["app"], "a": q["qa"]["app"]}},
                    quote={"n": q["q"]["app"], "a": q["qa"]["app"], "credits": q.get("credits", 0)}), **env)


NO = [0]


def project(n=1):
    """A project of n made-up pages (2 text boxes each), read, confirmed and lettered. -> (job, its prefix)"""
    NO[0] += 1
    job = "20261223-01%04d_abcdef" % NO[0]
    upload(job, n)
    ch = f"ch/{U}/{job}/"
    run(task(job, "start", {"title": ""}, options=OPTS))
    res, _ = confirm(job, ch)
    if not (res["ok"] and status(ch)["state"] == "done"):
        raise SystemExit(f"setup: the project was not lettered ({res}, {status(ch)})")
    return job, ch


def status(ch):
    return json.loads(raw(ch + "status.json"))


def redo(job, pages, what, p, b):
    where = {"pages": pages} if isinstance(pages, list) else {"page": pages}
    return task(job, "redo", {**where, "what": what, "fix_ok": {"p": p, "b": b}}, fix={"p": p, "b": b, "credits": 40 + 3 * p + 2 * b})


def typed(job, tr, p="001"):
    return run(task(job, "edit", {"page": p, "units": [{"id": 1, "tr": tr}], "fix_ok": {"p": 1, "b": 2}},
                    fix={"p": 1, "b": 2, "credits": 47}))[0]


def move(job, op, p="001"):
    """↶ / ↷ as the Worker sends it first: on the class that has no card and letters nothing."""
    return run(task(job, "edit", {"page": p, "history": op}, move=1, light=1), light=True)[0]


def files(ch, p="001"):
    """Every file a page's change may touch, as the store has it (None = none)."""
    return {f: opened(ch + f.format(p)) if has(ch + f.format(p)) else None for f in FILES}


def picture(ch, p="001"):
    return has(ch + f"out/{p}.png")


def steps(ch, p="001"):
    d = ojson(ch + f"hist/{p}.json")
    return [s["what"] for s in d["steps"]], d["cursor"]


def listed(ch, p="001"):
    """The page's steps as the sealed detail tells the page: [(what, undone, free)]."""
    pg = next(x for x in ojson(ch + "detail.enc")["pages"] if x["name"] == p)
    return [(s["what"], bool(s.get("undone")), s.get("free") is True) for s in pg["hist"].get("steps") or []]


def paid(ch):
    """Every number the credits are counted from: what was billed and confirmed, the fixes, what the service letters itself."""
    b, st = ojson(ch + "bill.json"), status(ch)["bx"]
    return {p: {k: r[k] for k in pipeline.BX_PAGE} for p, r in b["pages"].items()}, b.get("fix"), st["n"], st["ok"], st.get("fix"), st.get("own")


def asked(ch):
    """The new text boxes the project's quote asks for."""
    b = status(ch)["bx"]
    return max(0, b["q"]["app"] - b["n"]["app"])


def rests(ch):
    st = status(ch)
    return st["state"], st.get("note_code") if st["state"] == "awaiting" else "", asked(ch)


DONE, WAITS = ("done", "", 0), ("awaiting", "quote", 1)


def sfx_on(ch):
    """The project's sound effects switched on since it was lettered: the next 🈂 makes its sound effect a text box."""
    j = ojson(ch + "job.json")
    j["options"]["sfx"] = True
    write(ch + "job.json", json.dumps(j, ensure_ascii=False).encode())


# ---------------------------------------------------------------- 1. ↶ ↷ of a page that waits, before and after its quote is paid
for what, step in (("read", "reread"), ("translate", "retranslate")):
    for edited in (False, True):
        J, CH = project()
        if edited:
            typed(J, "set by hand")
        if what == "translate":
            sfx_on(CH)
        name = f"{'🔎' if what == 'read' else '🈂'}, the page {'edited once before' if edited else 'never changed before'}"
        first, before, n0 = files(CH), paid(CH), len(steps(CH)[0]) if edited else 0
        res, _ = run(redo(J, "001", what, 1, 2), **({"FAKE_WORKER_MORE": "001"} if what == "read" else {}))
        waiting = files(CH)
        check(res["ok"] and rests(CH) == WAITS and not picture(CH) and paid(CH) == before and steps(CH)[0][n0:] == [step],
              f"{name}: one text box more, the page waits for its quote, nothing counted, one step ({res.get('error_code')}, "
              f"{rests(CH)}, {steps(CH)})")
        check(listed(CH)[n0:] == [(step, False, True)], f"... the detail lists the step of the page without its picture, free ({listed(CH)})")
        got = []
        for op in ("undo", "redo", "undo", "redo"):
            r = move(J, op)
            got.append((r["ok"], files(CH) == (first if op == "undo" else waiting), rests(CH) == (DONE if op == "undo" else WAITS),
                        paid(CH) == before))
        check(got == [(True, True, True, True)] * 4,
              f"... ↶ gives the finished page back exactly, ↷ the waiting one, twice; no card, nothing charged ({got})")
        res, _ = confirm(J, CH)
        full, after = files(CH), paid(CH)
        check(res["ok"] and rests(CH) == DONE and picture(CH) and after != before and steps(CH)[0][n0:] == [step],
              f"... its quote confirmed: lettered and counted, still one step ({res.get('error_code')}, {rests(CH)}, {steps(CH)})")
        got = []
        for op in ("undo", "redo", "undo", "redo"):
            r = move(J, op)
            got.append((r["ok"], files(CH) == (first if op == "undo" else full), rests(CH) == DONE, paid(CH) == after))
        check(got == [(True, True, True, True)] * 4,
              f"... ↶ gives the first page back exactly, ↷ the paid one, twice; no card, nothing charged ({got})")
        if edited:
            move(J, "undo")
            r = move(J, "undo")
            back = files(CH)
            check(r["ok"] and steps(CH)[1] == 0 and back != first and paid(CH) == after,
                  f"... one ↶ more: the step before it, the hand edit, free ({r.get('error_code')}, {steps(CH)})")

# ---------------------------------------------------------------- 2. read again twice in a row, one text box more each time
for between in (False, True):
    J, CH = project()
    first, before = files(CH), paid(CH)
    run(redo(J, "001", "read", 1, 2), FAKE_WORKER_MORE="001")
    one = files(CH)
    if between:
        move(J, "undo")
    else:
        res, _ = run(task(J, "redo", {"page": "001", "what": "read"}), FAKE_WORKER_MORE="001,001")
        check(res["error_code"] == "quote_needed" and files(CH) == one and rests(CH) == WAITS and paid(CH) == before,
              f"🔎 of a waiting page without its price: refused, nothing changed ({res['error_code']}, {rests(CH)})")
    res, _ = run(redo(J, "001", "read", 1, 2 if between else 3), FAKE_WORKER_MORE="001,001")
    two, name = files(CH), "🔎 twice, " + ("↶ between them" if between else "one after the other")
    check(res["ok"] and rests(CH) == ("awaiting", "quote", 2) and steps(CH) == (["reread"], 1) and two["layout/{}.json"] != one["layout/{}.json"]
          and paid(CH) == before, f"{name}: two text boxes more, one step, nothing counted ({res.get('error_code')}, {rests(CH)}, {steps(CH)})")
    u = move(J, "undo"), files(CH) == first, rests(CH)
    r = move(J, "redo"), files(CH) == two, rests(CH)
    check(u[0]["ok"] and u[1:] == (True, DONE) and r[0]["ok"] and r[1:] == (True, ("awaiting", "quote", 2)) and paid(CH) == before,
          f"... ↶ the finished page of the start, ↷ the last reading ({u[0].get('error_code')}, {u[1:]}, {r[0].get('error_code')}, {r[1:]})")
    res, _ = confirm(J, CH)
    full, after = files(CH), paid(CH)
    u = move(J, "undo"), files(CH) == first
    r = move(J, "redo"), files(CH) == full
    check(res["ok"] and u[0]["ok"] and u[1] and r[0]["ok"] and r[1] and paid(CH) == after and rests(CH) == DONE,
          f"... paid: ↶ the first page, ↷ the paid one, free ({res.get('error_code')}, {u[0].get('error_code')}, {r[0].get('error_code')})")

# ---------------------------------------------------------------- 3. paid, then read again with one more still: two steps, each its own page
J, CH = project()
first = files(CH)
run(redo(J, "001", "read", 1, 2), FAKE_WORKER_MORE="001")
confirm(J, CH)
second = files(CH)
res, _ = run(redo(J, "001", "read", 1, 3), FAKE_WORKER_MORE="001,001")
check(res["ok"] and rests(CH) == WAITS and steps(CH) == (["reread", "reread"], 2), f"paid, then 🔎 with one more: a second step ({rests(CH)}, {steps(CH)})")
confirm(J, CH)
third, after = files(CH), paid(CH)
got = [(move(J, op)["ok"], files(CH) == want) for op, want in (("undo", second), ("undo", first), ("redo", second), ("redo", third))]
check(got == [(True, True)] * 4 and paid(CH) == after and rests(CH) == DONE, f"... both paid: ↶ ↶ ↷ ↷ give each page exactly, free ({got})")

# ---------------------------------------------------------------- 4. several pages in one task, one of them waits: one ↶ takes all back
J, CH = project(3)
P = ("001", "002", "003")
first = {p: files(CH, p) for p in P}
res, _ = run(redo(J, list(P), "read", 3, 6), FAKE_WORKER_MORE="002")
mid, before = {p: files(CH, p) for p in P}, paid(CH)
check(res["ok"] and rests(CH) == WAITS and [picture(CH, p) for p in P] == [True, False, True], f"🔎 of three pages, the middle one waits ({rests(CH)})")
u = move(J, "undo", "002"), {p: files(CH, p) for p in P} == first, rests(CH)
r = move(J, "redo", "001"), {p: files(CH, p) for p in P} == mid, rests(CH)
check(u[0]["ok"] and u[1:] == (True, DONE) and r[0]["ok"] and r[1:] == (True, WAITS) and paid(CH) == before,
      f"... one ↶ on it takes all three back, one ↷ brings them again, free ({u[0].get('error_code')}, {u[1:]}, {r[0].get('error_code')}, {r[1:]})")
confirm(J, CH)
full, after = {p: files(CH, p) for p in P}, paid(CH)
u = move(J, "undo", "003"), {p: files(CH, p) for p in P} == first
r = move(J, "redo", "002"), {p: files(CH, p) for p in P} == full
check(u[0]["ok"] and u[1] and r[0]["ok"] and r[1] and paid(CH) == after, f"... the same once the quote is paid ({u[1]}, {r[1]})")

# ---------------------------------------------------------------- 5. what else can be done with such a page
J, CH = project()
first, before = files(CH), paid(CH)
run(redo(J, "001", "read", 1, 2), FAKE_WORKER_MORE="001")
move(J, "undo")
res = typed(J, "set by hand after it")
check(res["ok"] and rests(CH) == DONE and steps(CH) == (["edit"], 1), f"an edit after ↶: the waiting state goes, the project done ({steps(CH)})")
check(move(J, "undo")["ok"] and files(CH) == first, "... and its ↶ gives the finished page back")

J, CH = project(2)
first = files(CH)
run(redo(J, "001", "read", 1, 2), FAKE_WORKER_MORE="001")
waiting, before = files(CH), paid(CH)
run(task(J, "edit", {"page": "001", "page_action": "hide"}))
h = rests(CH)
a = move(J, "undo"), files(CH) == waiting, rests(CH)
b = move(J, "undo"), files(CH) == first, rests(CH)
check(h == DONE and a[0]["ok"] and a[1:] == (True, WAITS) and b[0]["ok"] and b[1:] == (True, DONE) and paid(CH) == before,
      f"hidden while it waits: ↶ shows it again, the next ↶ gives the finished page back ({h}, {a[1:]}, {b[0].get('error_code')}, {b[1:]})")

J, CH = project()
first, before = files(CH), paid(CH)
run(redo(J, "001", "read", 1, 2), FAKE_WORKER_MORE="001")
waiting = files(CH)
res, _ = run(redo(J, "001", "read", 1, 3), FAKE_WORKER_MORE="001,001", FAKE_WORKER_FAIL_PAGE="detect:001")
st = status(CH)
u = run(task(J, "edit", {"page": "001", "history": "undo"}, move=1, letters=1))[0]
if files(CH) != first:   # (the first ↶ calls the failed reading off, the next one gives the page back)
    u = run(task(J, "edit", {"page": "001", "history": "undo"}, move=1, letters=1))[0]
check(not res["ok"] and u["ok"] and files(CH) == first and rests(CH) == DONE and paid(CH)[:2] == before[:2],
      f"the second 🔎 fails: ↶ still gives the finished page back, nothing charged ({res.get('error_code')}, {st['state']}, {u.get('error_code')})")

# ---------------------------------------------------------------- 6. the quote confirmed, the lettering fails: ▶ Continue, then ↶ ↷
J, CH = project()
first = files(CH)
run(redo(J, "001", "read", 1, 2), FAKE_WORKER_MORE="001")
n0 = paid(CH)[2]
res, _ = confirm(J, CH, FAKE_WORKER_FAIL_PAGE="typeset:001")
check(not res["ok"] and status(CH)["state"] == "failed" and not picture(CH) and paid(CH)[2] == n0, f"the lettering of the confirmed page fails: no box counted ({res.get('error_code')})")
res, _ = run(task(J, "continue", {}))
full, after = files(CH), paid(CH)
got = [(move(J, op)["ok"], files(CH) == want) for op, want in (("undo", first), ("redo", full))]
check(res["ok"] and rests(CH) == DONE and steps(CH) == (["reread"], 1) and got == [(True, True)] * 2 and paid(CH) == after,
      f"... ▶ Continue letters it: ↶ the finished page of before, ↷ the paid one, free ({res.get('error_code')}, {steps(CH)}, {got})")

# ---------------------------------------------------------------- 6a. the page is erased another way by the time it is lettered
J, CH = project()
sfx_on(CH)
first = files(CH)
run(redo(J, "001", "translate", 1, 2))
check(rests(CH) == WAITS and files(CH)["clean/{}.png"] == first["clean/{}.png"], "🈂: the waiting page keeps the erased picture it had")
write(CH + "clean/001.png", page_png(label="other"))
confirm(J, CH)
full, after = files(CH), paid(CH)
got = [(move(J, op)["ok"], files(CH) == want) for op, want in (("undo", first), ("redo", full), ("undo", first))]
check(full["clean/{}.png"] != first["clean/{}.png"] and got == [(True, True)] * 3 and paid(CH) == after,
      f"... another one once it is paid: ↶ ↷ still give each page exactly, free ({got})")

# ---- hidden and shown again while it waits, then paid: the same step takes the lettered page in
J, CH = project(2)
first = files(CH)
run(redo(J, "001", "read", 1, 2), FAKE_WORKER_MORE="001")
run(task(J, "edit", {"page": "001", "page_action": "hide"}))
run(task(J, "edit", {"page": "001", "page_action": "show"}))
confirm(J, CH)
full, after = files(CH), paid(CH)
got = [move(J, "undo")["ok"], files(CH) == full, move(J, "undo")["ok"], move(J, "undo")["ok"], files(CH) == first,
       move(J, "redo")["ok"], files(CH) == full]
check(got == [True] * 7 and steps(CH) == (["reread", "hide", "show"], 1) and paid(CH) == after,
      f"hidden and shown while it waits, then paid: ↶ past both gives the finished page of before ({got}, {steps(CH)})")

# ---------------------------------------------------------------- 6b. the store took the lettered page but not the end of its history
for what in ("↶", "🔎", "an edit"):
    J, CH = project()
    first = files(CH)
    run(redo(J, "001", "read", 1, 2), FAKE_WORKER_MORE="001")
    kept = hist_of(CH)
    confirm(J, CH)
    full = files(CH)
    for k in set(hist_of(CH)) - set(kept):
        client.delete_object(Bucket=B, Key=k)
    for k, v in kept.items():
        client.put_object(Bucket=B, Key=k, Body=v)
    after = paid(CH)
    if what == "🔎":
        run(redo(J, "001", "read", 1, 3), FAKE_WORKER_MORE="001")
    elif what == "an edit":
        run(task(J, "edit", {"page": "001", "units": [{"id": 1, "tr": "set by hand"}], "fix_ok": {"p": 1, "b": 3}}, fix={"p": 1, "b": 3, "credits": 49}))
    got = [move(J, "undo")["ok"]] if what != "↶" else []
    got += [files(CH) == full, move(J, "undo")["ok"], files(CH) == first, move(J, "redo")["ok"], files(CH) == full]
    check(got == [True] * len(got) and (what != "↶" or paid(CH) == after) and rests(CH) == DONE,
          f"the page is lettered, its history as it waited; then {what}: every ↶ ↷ gives its page exactly ({got}, {steps(CH)})")

# ---------------------------------------------------------------- 7. the saved page is gone: lettered again, on the service's own cost
J, CH = project()
first = files(CH)
run(redo(J, "001", "read", 1, 2), FAKE_WORKER_MORE="001")
before = paid(CH)
sid = ojson(CH + "hist/001.json")["steps"][-1]["id"]
client.delete_object(Bucket=B, Key=CH + f"hist/001/{sid}.box.json")
lt = move(J, "undo")
u = run(task(J, "edit", {"page": "001", "history": "undo"}, move=1, letters=1, own=20))[0]
now = files(CH)
check(lt["error_code"] == "move_letters" and u["ok"] and rests(CH) == DONE and picture(CH) and paid(CH)[:5] == before[:5]
      and all(json.loads(now[f]) == json.loads(first[f]) for f in FILES[:2]),
      f"no saved page: ↶ goes to the card, the finished page's lines lettered again, nothing charged ({lt['error_code']}, {u.get('error_code')})")
r = move(J, "redo")
check(r["ok"] and rests(CH) == WAITS and paid(CH)[:5] == before[:5], f"... ↷ the waiting page ({r.get('error_code')}, {rests(CH)})")

# ---------------------------------------------------------------- 8. no such step where there is no finished page to give back
NO[0] += 1
J = "20261223-01%04d_abcdef" % NO[0]
CH = f"ch/{U}/{J}/"
upload(J, 2)
run(task(J, "start", {"title": ""}, options=OPTS))
check(status(CH)["state"] == "awaiting" and not has(CH + "hist/001.json"), "a page read for the first time waits for its quote: no step")
run(task(J, "edit", {"page": "001", "page_action": "hide"}))
u = move(J, "undo")
check(u["ok"] and not ojson(CH + "job.json").get("hidden_pages") and rests(CH)[:2] == ("awaiting", "quote"),
      f"... hidden, ↶ shows it again, the quote as before ({u.get('error_code')}, {rests(CH)})")
res, _ = confirm(J, CH)
check(res["ok"] and rests(CH) == DONE and not any(s.get("wait") for p in ("001", "002") if has(CH + f"hist/{p}.json")
                                                 for s in ojson(CH + f"hist/{p}.json")["steps"]), "... lettered: no waiting step left")

# ... read again while it still waits for its first quote, its history begun by a hide / show: what it starts from is the
# page as it is first lettered, never the page as it waited
NO[0] += 1
J = "20261223-01%04d_abcdef" % NO[0]
CH = f"ch/{U}/{J}/"
upload(J, 2)
run(task(J, "start", {"title": ""}, options=OPTS))
for a in ("hide", "show"):
    run(task(J, "edit", {"page": "001", "page_action": a}))
res, _ = run(task(J, "redo", {"page": "001", "what": "read"}))
check(res["ok"] and rests(CH)[:2] == ("awaiting", "quote") and steps(CH) == (["hide", "show"], 2),
      f"a page never lettered, hidden, shown and read again: no step for it ({res.get('error_code')}, {rests(CH)}, {steps(CH)})")
confirm(J, CH)
full = files(CH)
typed(J, "set by hand")
u = move(J, "undo")
check(u["ok"] and files(CH) == full and picture(CH) and rests(CH) == DONE,
      f"... lettered, then an edit and its ↶: the lettered page ({u.get('error_code')}, {rests(CH)}, {steps(CH)})")

# ---------------------------------------------------------------- 9. a hidden page that waits is not read or translated again
J, CH = project(2)
first = files(CH)
run(redo(J, "001", "read", 1, 2), FAKE_WORKER_MORE="001")
waiting, before = files(CH), paid(CH)
run(task(J, "edit", {"page": "001", "page_action": "hide"}))
kept = hist_of(CH)
got = []
for what in ("read", "translate"):
    for tk in (redo(J, "001", what, 1, 3), redo(J, ["001"], what, 1, 3), task(J, "redo", {"page": "001", "what": what})):
        res, _ = run(tk)
        got.append((res["ok"], res["error_code"], files(CH) == waiting, hist_of(CH) == kept, paid(CH) == before, status(CH)["state"]))
check(set(got) == {(False, "no_such_page", True, True, True, "done")},
      f"hidden while it waits, then 🔎 / 🈂, one page or a list, with a price or without: refused, nothing touched ({set(got)})")
run(task(J, "edit", {"page": "001", "page_action": "show"}))
check(rests(CH) == WAITS and files(CH) == waiting, f"... shown again it waits as before ({rests(CH)})")
got = [move(J, "undo")["ok"] for _ in range(3)]
check(got == [True] * 3 and files(CH) == first and rests(CH) == DONE and paid(CH) == before, f"... and ↶ gives the finished page back ({got})")

# ---------------------------------------------------------------- 10. hidden and shown more often than a history holds steps
def in_store(ch, job, act):
    """act(Jobs, project id) on the project's own files, as a task has them: its history brought back sealed (what the
    page's hides and shows change, without a task for each)."""
    d = os.path.join(root, "local", job)
    for o in client.list_objects_v2(Bucket=B, Prefix=ch)["Contents"]:
        rel = o["Key"][len(ch):]
        if rel.startswith("hist/001"):
            os.makedirs(os.path.dirname(os.path.join(d, rel)), exist_ok=True)
            with open(os.path.join(d, rel), "wb") as f:
                f.write(opened(o["Key"]))
    act(history.History(d, drawings=False, names=crypt.names_key(CKS[job])))
    for k in list(hist_of(ch)):
        if not os.path.isfile(os.path.join(d, k[len(ch):])):
            client.delete_object(Bucket=B, Key=k)
    for at, _, names in os.walk(os.path.join(d, "hist")):
        for n in names:
            rel = os.path.relpath(os.path.join(at, n), d)
            with open(os.path.join(at, n), "rb") as f:
                write(ch + rel, f.read())


def often(n):
    def act(h):
        for i in range(n):
            h.record_hide("001", "user", True)
            h.record_hide("001", "user", False)
    return act


for below in (0, 3):   # (steps of the finished page below it: they fold into the base first, as ever)
    J, CH = project(2)
    for i in range(below):
        typed(J, f"set by hand {i}")
    first = files(CH)
    run(redo(J, "001", "read", 1, 2), FAKE_WORKER_MORE="001")
    waiting, before = files(CH), paid(CH)
    in_store(CH, J, often(20))
    s = steps(CH)
    check(len(s[0]) <= history.DEPTH and s[1] == len(s[0]) and s[0][0] == "reread" and s[0][1::2] == ["hide"] * (len(s[0]) // 2)
          and ojson(CH + "hist/001.json")["steps"][0].get("wait") is True,
          f"20 times hidden and shown while it waits, {below} steps below: the waiting step is still there, no more than "
          f"{history.DEPTH} steps ({len(s[0])}, {s[0][:3]})")
    run(task(J, "edit", {"page": "001", "page_action": "hide"}))
    a = rests(CH), steps(CH)
    run(task(J, "edit", {"page": "001", "page_action": "show"}))
    check(a[0] == DONE and rests(CH) == WAITS and files(CH) == waiting and paid(CH) == before and steps(CH)[0][0] == "reread",
          f"... once more by the page itself: it waits as before ({a[0]}, {rests(CH)})")
    n = steps(CH)[1]
    got = [move(J, "undo") for _ in range(n)]
    hid = ojson(CH + "job.json").get("hidden") or []
    check(all(g["ok"] for g in got) and files(CH) == first and rests(CH) == DONE and paid(CH) == before and hid == [],
          f"... {n} times ↶: the finished page, shown, nothing charged ({[g.get('error_code') for g in got if not g['ok']]}, {rests(CH)}, {hid})")
    for _ in range(n):
        move(J, "redo")
    check(files(CH) == waiting and rests(CH) == WAITS, f"... and ↷ as often: it waits again ({rests(CH)})")
    confirm(J, CH)
    full, after = files(CH), paid(CH)
    for _ in range(n):
        move(J, "undo")
    ok = files(CH) == first
    for _ in range(n):
        move(J, "redo")
    check(ok and files(CH) == full and paid(CH) == after and rests(CH) == DONE and not ojson(CH + "hist/001.json")["steps"][0].get("wait"),
          f"... paid: ↶ to the finished page of before, ↷ to the paid one, free ({ok}, {rests(CH)})")
    in_store(CH, J, often(20))
    check("reread" not in steps(CH)[0], "... once it is paid its step folds into the base as any other")

# ---- the bounds of the saved pages: the step a page waits at keeps its own, the others go
J, CH = project(2)
typed(J, "set by hand")
first = files(CH)
run(redo(J, "001", "read", 1, 2), FAKE_WORKER_MORE="001")
before, cap = paid(CH), (history.REC_BYTES, history.REC_PROJECT_BYTES)


def bounded(h):
    history.REC_BYTES = history.REC_PROJECT_BYTES = 1
    h._rec_cap("001", h.index("001"))
    h.rec_cap_all(["001"])


try:
    in_store(CH, J, bounded)
finally:
    history.REC_BYTES, history.REC_PROJECT_BYTES = cap
ids = [s["id"] for s in ojson(CH + "hist/001.json")["steps"]]
recs = [has(CH + f"hist/001/{i}.box.json") for i in ids]
u = move(J, "undo")
check(recs == [False, True] and u["ok"] and files(CH) == first and rests(CH) == DONE and paid(CH) == before,
      f"over both bounds: the waiting step keeps its saved page, the one below it does not; ↶ exact ({recs}, {u.get('error_code')})")

# ---------------------------------------------------------------- 11. cut off after the page's files, before the detail; delivered again


class Cut(BaseException):
    pass


for last in ("detail.enc", "bill.json", "status.json"):   # (the first of the task's last writes that does not arrive)
    J, CH = project()
    first = files(CH)
    tk, n, puts = redo(J, "001", "read", 1, 2), [0], client.put_object

    def cut(**kw):   # (from the write after the last job.json on: the end push)
        n[0] += kw["Key"].endswith("hist/001.json")
        if n[0] and (n[0] > 90 or kw["Key"].endswith(last)):
            n[0] = 99
            raise Cut()
        return puts(**kw)
    client.put_object, dels = cut, client.delete_object
    client.delete_object = lambda **kw: dels(**kw) if n[0] < 99 else cut(Key=last)
    os.environ["FAKE_WORKER_MORE"] = "001"
    try:
        pipeline.work(tk, store, cfg, [PEM], session_factory=factory, throttle=0.2, log=quiet, mem_dir=MEM, require_memory=False, build="abc123")
    except BaseException:   # noqa: BLE001 (the cut itself)
        pass
    client.put_object, client.delete_object = puts, dels
    r, _ = run(tk, FAKE_WORKER_MORE="001")
    l9 = listed(CH)
    u = move(J, "undo")
    check(n[0] == 99 and status(CH)["state"] == "done" and l9 == [("reread", False, True)] and u["ok"] and files(CH) == first and paid(CH)[2] == {"app": 2, "agent": 0, "me": 0},
          f"cut off before {last} and delivered again: the page lists its ↶, which gives the finished page back ({r.get('error_code')}, {l9}, {u.get('error_code')}, {rests(CH)})")

# ---------------------------------------------------------------- 12. cut off between the page's reading and its history, late in the task
for way in ("delivered again", "▶ Continue"):
    J, CH = project()
    first, was = files(CH), paid(CH)
    tk, n, puts, dels = redo(J, "001", "read", 1, 2), [0], client.put_object, client.delete_object

    def cut(**kw):   # (the page's history index is the first write that does not arrive)
        n[0] += kw["Key"].endswith("hist/001.json")
        if n[0]:
            raise Cut()
        return puts(**kw)

    def slow(**kw):   # (the end push starts by taking the old picture away: the progress thread has its last word first)
        if kw["Key"].endswith("out/001.png"):
            time.sleep(0.8)
        return cut(Key="x") if n[0] else dels(**kw)
    client.put_object, client.delete_object = cut, slow
    os.environ["FAKE_WORKER_MORE"] = "001"
    try:
        pipeline.work(tk, store, cfg, [PEM], session_factory=factory, throttle=0, log=quiet, mem_dir=MEM, require_memory=False, build="abc123")
    except BaseException:   # noqa: BLE001 (the cut itself)
        pass
    client.put_object, client.delete_object = puts, dels
    left = (n[0] > 0, json.loads(files(CH)[FILES[0]]) != json.loads(first[FILES[0]]) or json.loads(files(CH)[FILES[1]]) != json.loads(first[FILES[1]]))
    if way == "delivered again":
        run(tk, FAKE_WORKER_MORE="001")
    if rests(CH) != WAITS:
        run(task(J, "continue", {}), FAKE_WORKER_MORE="001")
    waits, l12, asks = rests(CH), [x[:2] for x in listed(CH)], paid(CH)
    if way == "▶ Continue":   # (what was sent of the page fits together no more: it is put back as its history has it, free)
        now = files(CH)
        check(left == (True, True) and waits == DONE and l12 == [] and picture(CH) and all(json.loads(now[f]) == json.loads(first[f]) for f in FILES[:2])
              and asks == was, f"cut off after the page's new reading, before its history; {way}: the finished page is back, nothing charged ({left}, {waits}, {l12}, {asks}, {was})")
        r = run(redo(J, "001", "read", 1, 2), FAKE_WORKER_MORE="001")[0]
        check(rests(CH) == WAITS and [x[:2] for x in listed(CH)] == [("reread", False)], f"... and 🔎 asked again reads it: it waits with its ↶ ({r.get('error_code')}, {rests(CH)}, {listed(CH)})")
        continue
    u = move(J, "undo")
    if u["error_code"] == "move_letters":
        u = run(task(J, "edit", {"page": "001", "history": "undo"}, move=1, letters=1, own=20))[0]
    now = files(CH)
    check(left == (True, True) and waits == WAITS and l12 == [("reread", False)] and u["ok"] and rests(CH) == DONE and picture(CH)
          and all(json.loads(now[f]) == json.loads(first[f]) for f in FILES[:2]) and paid(CH)[0] == was[0] and paid(CH)[1] == asks[1],
          f"cut off after the page's new reading, before its history; {way}: it waits with its ↶, which gives the finished page back, nothing charged "
          f"({left}, {waits}, {l12}, {u.get('error_code')}, {rests(CH)})")

seen_keys, bad = status_seen.problems()
check(not bad and {"bx"} <= seen_keys, f"every status.json written here is clear by the contract ({len(status_seen.SEEN)} writes; {bad[:2]})")
fake.stop()
check.done()
