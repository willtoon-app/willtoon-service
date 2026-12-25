# SPDX-License-Identifier: AGPL-3.0-only
"""No content outside sealed objects (deploy/PRIVACY_DESIGN.md §1.3, §5): whole fake tasks (start from sealed uploads,
an edit, a failing redo, a failing edit, added text boxes, a refused envelope) run through deploy/pipeline.py with the
stand-in worker and model, with marker strings as the project title, the upload file names (a loose picture and a zip and
its entries), the page text (the stand-in worker's reading, the stand-in model's translation and names), an edited line,
an added box's typed texts and a leftover piece, plus the project key and the pipeline key. Captured: every line given to the pipeline's log, everything printed on Python's
stdout / stderr while the tasks run (the core's own prints and lines injected into the core's log and prints included,
plain ASCII behind the pipeline's own "[deploy] " prefix too), everything written to the process's file descriptors 1
and 2 (direct writes and a child process injected, worker processes), every object written to the store (key and
bytes) and the return values; the pipeline's own lines are shown to reach a StringIO stdout and descriptor 1. The test fails if a marker appears in any of them; it also proves the markers were
really used (they are inside the sealed objects and reached the stand-in model). Made-up pages; no model, no GPU, no
network. Usage: <python> tests/test_deploy_nolog.py"""
import io
import json
import os
import subprocess
import sys

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..")))
from tests.fake_llm import Check, FakeLLM, make_cfg, page_png, tmp_root, zip_of  # noqa: E402
from transapp import headless  # noqa: E402
from deploy import crypt, pipeline, r2sync  # noqa: E402

check = Check()
root = tmp_root("deploy_nolog_")
fake = FakeLLM().start()
os.environ.pop("FAKE_WORKER_DELAY", None)
os.environ.pop("FAKE_WORKER_FAIL", None)
B = "bucket"
PEM, PUB = crypt.make_pipeline_keys()
U, J = "u-9", "20261124-130000_nolog1"
CH = f"ch/{U}/{J}/"
CK = os.urandom(32)
MEM = os.path.join(root, "mem")
cfg = make_cfg(os.path.join(root, "container"), fake.url)
client = r2sync.FolderClient(os.path.join(root, "store"))
store = (client, B)

TITLE = "ZQTITLE 秘密の題名"
FILE = "ZQFILE-秘密-01.png"
ZIP = "ZQZIP-秘密.zip"
ENTRY = "ZQENTRY-秘密-{n}.png"
EDIT = "ZQLINE 編集した行"
MANY = "ZQMANY 置換した行"                 # a multi-page edit's new line (🔍 replace)
NAME, READING = "ZQNAME 名前", "ZQREAD 読み"   # a name and its reading (📛 the names list)
ADDSRC, ADDTR = "ZQADDSRC 追加の文", "ZQADDTR 追加の訳"   # ➕ an added box's typed source and translation
LEFT = "ZQLEFT 残った文字"                           # a piece of the leftover check (the sealed detail's left_list)
SECRET_ERR = "ZQERROR 秘密の文"
ASCII_LEAK = "[deploy] ZQASCII MADE-UP ENGLISH TITLE The Secret Project"   # plain ASCII behind the job's own prefix
PEM_LINE = PEM.splitlines()[1]
# (text markers: searched in every log line, print and return value; bytes markers (>= 6 bytes, so random ciphertext
# cannot hold one by chance): searched in every stored object and the descriptors' output)
TEXT_MARKERS = ["ZQTITLE", "秘密", "ZQFILE", "ZQZIP", "ZQENTRY", "ZQLINE", "編集", "ZQERROR", "テスト", "TR1 ", "タロウ",
                "ZQMANY", "置換", "ZQNAME", "ZQREAD", "ZQBADNAME", "ZQADDSRC", "ZQADDTR", "追加", "ZQLEFT", "残った",
                "Taro", "ZQASCII", "ZQFDOUT", "ZQFDERR", "ZQCHILD", crypt.b64e(CK), CK.hex(), PEM_LINE]
BYTE_MARKERS = [m.encode("utf-8") for m in TEXT_MARKERS if len(m.encode("utf-8")) >= 6] + [CK]

# ---- the page's side: sealed uploads and manifest
files = [(FILE, page_png(label="1")),
         (ZIP, zip_of({ENTRY.format(n=2): page_png(label="2"), ENTRY.format(n=3): page_png(label="3")}))]
man = {"v": 1, "title": TITLE, "files": []}
for i, (name, data) in enumerate(files, 1):
    obj = f"f{i:03d}"
    client.put_object(Bucket=B, Key=f"in/{U}/{J}/{obj}", Body=crypt.encrypt_bytes(CK, data, J, obj))
    man["files"].append({"obj": obj, "name": name, "size": len(data)})
client.put_object(Bucket=B, Key=f"in/{U}/{J}/manifest", Body=crypt.encrypt_json(CK, man, J, "manifest"))
inputs = set(o["Key"] for o in client.list_objects_v2(Bucket=B, Prefix="in/")["Contents"])

logs, prints, results = [], [], []
fd_file = os.path.join(root, "fd12.out")


def injecting_factory(mode):
    """A real Session whose log is the one the pipeline hands over; while it runs, content is pushed into the core's log
    and onto stdout / stderr the way a careless core line would (all of it must be withheld)."""
    def make(cfg_t, user, on_event, log):
        s = headless.Session(cfg_t, user=user, on_event=on_event, log=log)
        run, edit = s.run, s.edit

        def leak():
            log(f"[transapp] page 001: {EDIT}")
            log(f"[transapp] project {J} failed: {TITLE}")
            log(f"[transapp] {FILE} could not be read")
            print(TITLE)
            print("[transapp] translator model loaded in 1.0 s", FILE)
            print(ASCII_LEAK)                               # looks like the job's own line: withheld all the same
            sys.stderr.write(ASCII_LEAK + "\n")
            sys.stderr.write(f"Traceback: {SECRET_ERR}\n")
            os.write(1, b"[deploy] ZQFDOUT written to descriptor 1 by a C library\n")   # below Python's streams
            os.write(2, b"[deploy] ZQFDERR written to descriptor 2\n")
            subprocess.run([sys.executable, "-c", "import sys; print('[deploy] ZQCHILD'); sys.stderr.write('ZQCHILD\\n')"],
                           check=True)                      # a process the core starts inherits 1 and 2
            sys.stderr.write("[deploy] " + ENTRY)          # no newline: flushed at the end of the task

        def run_leaky(jid):
            leak()
            return run(jid)

        def edit_leaky(jid, page, units):
            leak()
            if mode == "raise":
                raise RuntimeError(SECRET_ERR + " " + TITLE)
            return edit(jid, page, units)

        edit_many = s.edit_many

        def edit_many_leaky(jid, pages, **kw):
            leak()
            if mode == "raise":
                raise ValueError("line 1: " + SECRET_ERR + " " + MANY)   # a core sentence that carries content
            return edit_many(jid, pages, **kw)
        addbox = s.addbox

        def addbox_leaky(jid, page, box, src=None, tr=None, kind=None, who="user"):
            leak()
            if mode == "raise":
                raise ValueError("this page has not been read yet: " + SECRET_ERR + " " + ADDSRC)   # a core sentence with content
            return addbox(jid, page, box, src, tr, kind, who=who)
        s.run, s.edit, s.edit_many, s.addbox = run_leaky, edit_leaky, edit_many_leaky, addbox_leaky
        return s
    return make


def go(action, fields=None, mode="", tamper=False, out="list", **extra):
    """One task. out = where the pipeline's own lines go: "list" (a log function that keeps them), "print" (the default
    log, print, onto a sys.stdout that is a StringIO), "fd" (print onto the process's real sys.stdout, descriptor 1)."""
    env = crypt.seal_task(PUB, CK, U, J, action, fields or {})
    if tamper:
        env["ct"] = env["ct"][:-2] + ("AA" if env["ct"][-2:] != "AA" else "BA")
    t = {"user": U, "job": J, "action": action, "envelope": env, "arrived": env["t"], **extra}
    out_buf, err_buf = io.StringIO(), io.StringIO()
    saved = sys.stdout, sys.stderr
    sys.stdout.flush()
    sys.stderr.flush()
    fd_saved = os.dup(1), os.dup(2)
    with open(fd_file, "ab") as f:
        os.dup2(f.fileno(), 1)
        os.dup2(f.fileno(), 2)
    if out != "fd":
        sys.stdout, sys.stderr = out_buf, err_buf
    try:
        res = pipeline.work(t, store, cfg, [PEM], session_factory=injecting_factory(mode), throttle=0.2,
                            log=(lambda *a: logs.append(" ".join(str(x) for x in a))) if out == "list" else print,
                            mem_dir=MEM, require_memory=False, build="test")
    finally:
        sys.stdout.flush()
        sys.stderr.flush()
        sys.stdout, sys.stderr = saved
        os.dup2(fd_saved[0], 1)
        os.dup2(fd_saved[1], 2)
        os.close(fd_saved[0])
        os.close(fd_saved[1])
    lines = out_buf.getvalue().splitlines() + err_buf.getvalue().splitlines()
    prints.extend(lines)
    results.append(res)
    return res, lines


r1, _ = go("start", {"title": TITLE}, options={"src": "ja", "dst": "en"})
r2, said = go("edit", {"page": "002", "units": [{"id": 1, "tr": EDIT}]}, out="print")
fd0 = os.path.getsize(fd_file) if os.path.isfile(fd_file) else 0
r6, _ = go("edit", {"page": "001", "units": [{"id": 1, "tr": EDIT}]}, out="fd")
with open(fd_file, "rb") as f:
    fd_task = f.read()[fd0:]
os.environ["FAKE_WORKER_FAIL"] = "typeset"
r3, _ = go("redo", {"page": "001", "what": "translate"})
os.environ.pop("FAKE_WORKER_FAIL", None)
r4, _ = go("edit", {"page": "003", "units": [{"id": 1, "tr": EDIT}]}, mode="raise")
# the multi-page edit (slice E): a replace over two pages with a name change; one whose core sentence carries content; a
# names change the job refuses (a reading too long: its value must not reach a sentence either)
r7, _ = go("edit", {"edits": [{"page": "001", "units": [{"id": 1, "tr": MANY}]}, {"page": "003", "units": [{"id": 1, "tr": MANY}]}],
                    "what": "replace", "names": {"set": {NAME: READING}}})
r8, _ = go("edit", {"edits": [{"page": "002", "units": [{"id": 1, "tr": MANY}]}], "what": "replace"}, mode="raise")
r9, _ = go("edit", {"edits": [], "what": "names", "names": {"set": {NAME: "ZQBADNAME" * 5}}})
# ➕ added boxes: both texts typed (with a leftover list on page 001 to carry into the sealed detail); a core sentence with
# content (refused before any write: its words must not travel); nothing typed (read from the crop and translated)
client.put_object(Bucket=B, Key=CH + "out/001_left.json",
                  Body=crypt.encrypt_json(CK, {"rev": 1, "v": 3, "left": [{"box": [10, 20, 90, 60], "text": LEFT, "score": 0.9}]}, J, "out/001_left.json"))
r10, _ = go("edit", {"page": "002", "addbox": {"box": [20, 30, 140, 90], "src": ADDSRC, "tr": ADDTR}})
r11, _ = go("edit", {"page": "003", "addbox": {"box": [20, 30, 140, 90]}}, mode="raise")
r12, _ = go("edit", {"page": "003", "addbox": {"box": [40, 600, 300, 700]}, "who": "agent"})
r5, _ = go("continue", tamper=True)
check(r10["ok"] and r12["ok"] and r11["state"] == "done" and r11["error_code"] == "bad_edit",
      f"the three added-box tasks ran as meant ({[r.get('state') + '/' + r.get('error_code', '') for r in (r10, r11, r12)]})")
# the failed redo leaves the finished project done (its code tells why); nothing of the failure is kept
check(r1["ok"] and r2["ok"] and r6["ok"] and r3["state"] == "done" and not r3["ok"] and r3["error_code"] == "failed"
      and r4["error_code"] == "internal" and r7["ok"] and r8["error_code"] == "bad_edit" and r8["state"] == "done"
      and r9["error_code"] == "bad_edit" and r9["state"] == "done"
      and r5["error_code"] == "envelope_refused",
      f"the nine tasks ran as meant ({[r.get('state') + '/' + r.get('error_code', '') for r in results]})")
# only the job's own say() reaches the real output: plain ASCII behind "[deploy] " is withheld like everything else
check(any(x.startswith("[deploy] task " + J + ": edit opened") for x in said) and all(x.startswith("[deploy] ") for x in said)
      and ASCII_LEAK not in said and said.count(pipeline.WITHHELD) >= 6,
      f"default log (print) under the guard: the job's lines pass, every injected line is withheld ({len(said)} lines)")
check(b"[deploy] task " + J.encode() + b": edit opened" in fd_task and pipeline.WITHHELD.encode() in fd_task
      and b"ZQ" not in fd_task,
      f"print onto descriptor 1 under the guard: the job's lines reach it through the private copy; the injected lines "
      f"(Python prints, writes to descriptors 1 / 2, a child process) do not ({len(fd_task)} bytes)")


def opened(rel):
    return crypt.decrypt_bytes(CK, client.get_object(Bucket=B, Key=CH + rel)["Body"].read(), J, rel)


# ---- the markers were really used (else the checks below prove nothing)
job = json.loads(opened("job.json"))
det = json.loads(opened("detail.enc"))
trs = [u["tr"] for p in det["pages"] for u in p["units"]]
check(job["title"] == TITLE and SECRET_ERR not in json.dumps(job, ensure_ascii=False),
      "inside the sealed job.json: the title; the failed redo's words were not kept (the project stayed done)")
check(EDIT in json.dumps(det, ensure_ascii=False) and any("テスト" in t for t in trs),
      f"inside the sealed detail.enc: the edited line and the page text ({len(trs)} lines)")
check(any("テスト" in json.dumps(b, ensure_ascii=False) for b in fake.requests), "the page text reached the stand-in model")
check(MANY in json.dumps(det, ensure_ascii=False) and det["names"]["set"][NAME]["tr"] == READING
      and job["glossary"].get(NAME) == READING, "inside the sealed detail.enc / job.json: the multi-page edit's line and the name")
p1 = next(p for p in det["pages"] if p["name"] == "001")
check(any(u.get("hand") and u["src"] == ADDSRC and u["tr"] == ADDTR for p in det["pages"] for u in p["units"])
      and [e["text"] for e in p1.get("left_list", [])] == [LEFT],
      "inside the sealed detail.enc: the added box's typed texts and page 001's leftover list")
check(len(prints) >= 10 and len(logs) >= 10, f"lines were captured ({len(logs)} logged, {len(prints)} printed)")
check(any("withheld" in line for line in prints) and any("withheld" in line for line in logs),
      "the injected lines were seen and withheld")

# ---- nothing outside sealed objects
for name, lines in (("log lines", logs), ("printed lines", prints), ("return values", [json.dumps(results, ensure_ascii=False)])):
    hits = sorted({m for m in TEXT_MARKERS for line in lines if m in line})
    check(not hits, f"no marker in the {name} ({len(lines)}){': ' + str(hits) if hits else ''}")
with open(fd_file, "rb") as f:
    fd_out = f.read()
hits = [m for m in BYTE_MARKERS if m in fd_out]
check(not hits, f"no marker on file descriptors 1 / 2 ({len(fd_out)} bytes from worker processes)")
objs = client.list_objects_v2(Bucket=B, Prefix="", MaxKeys=100000)["Contents"]
written = [o["Key"] for o in objs if o["Key"] not in inputs]
check(len(written) > 20 and all(k.startswith(CH) for k in written), f"{len(written)} objects written, all under the project")
bad_keys = [k for k in written for m in TEXT_MARKERS if m in k]
check(not bad_keys, "no marker in any object name")
hits = sorted({(k[len(CH):], m.decode("utf-8", "replace")) for k in written
               for m in BYTE_MARKERS if m in client.get_object(Bucket=B, Key=k)["Body"].read()})
check(not hits, f"no marker in the bytes of any object written ({len(written)} objects){': ' + str(hits) if hits else ''}")
clear = [k for k in written if client.get_object(Bucket=B, Key=k)["Body"].read()[:4] != b"WTN1"]
check(clear == [CH + "status.json"], f"the only clear object is status.json ({[k[len(CH):] for k in clear]})")
st_raw = client.get_object(Bucket=B, Key=CH + "status.json")["Body"].read()
st = json.loads(st_raw)
check(st_raw.isascii() and r2sync.check_status(st) is st and st["error_code"] == "envelope_refused",
      f"status.json: ASCII, numbers and codes only ({st})")
check(not [n for n in os.listdir(MEM) if n.startswith("task-")], "the memory folder holds nothing after the tasks")
check(pipeline.core_line(f"[transapp] project {J} failed: {TITLE}") == f"core: [transapp] project {J} failed (details withheld)"
      and pipeline.core_line("[transapp] page 004: 2 line(s) asked again, 1 better") == "core: [transapp] page 004: 2 line(s) asked again, 1 better"
      and pipeline.core_line(f"[transapp] worker typeset failed:\n{EDIT}") == "core: [transapp] worker typeset failed (details withheld)"
      and pipeline.core_line(f"[transapp] read {TITLE}") == "core: a line withheld", "core_line: a whitelist, content cut")

fake.stop()
check.done()
