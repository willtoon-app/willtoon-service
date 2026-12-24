# SPDX-License-Identifier: AGPL-3.0-only
"""The first test task of the hosted pipeline by hand (deploy/RUNBOOK.md M8): what the page would seal, made on this machine.

    python deploy/tools/seal_test.py make <picture> [<picture> …] <out dir> --user U --job J --pub <file>
            [--title T] [--src ko] [--dst en] [--max-pages N] [--bucket willtoon] [--t UNIX]
    python deploy/tools/seal_test.py open <sealed file> <object name> <out file> --key-file <out dir>/project_key.json

`make` draws a new project key, seals the pictures as `f001`, `f002` … and the `manifest` (CONTRACT §5.2), seals a
`start` envelope to the pipeline's public key with the title in its private fields (crypt.seal_task, CRYPTO_FORMAT §9.2),
and writes into <out dir>:
  <bucket>/in/<user>/<job>/f001 … manifest   the sealed uploads, laid out as the bucket's keys: ready for
                                             `wrangler r2 object put <bucket>/in/<user>/<job>/<obj> --file … --remote`
                                             (the lines are printed); the folder also serves as `--bucket-dir` of
                                             `python -m deploy.pipeline` for a local dry run
  task.json                                  the task as the Worker sends it to the start endpoint (no title in the clear)
  project_key.json                           mode 600: the project key, user and job. A THROW-AWAY TEST KEY made for this
                                             one test project, never a user's key; delete the out dir after the test
--pub: the pipeline's public half {"kid", "pub"} as a JSON file ($S/pipeline_public.json), or an info.json holding it in
features.crypto.pipeline. The envelope's time `t` is now (or --t): the start endpoint refuses it 600 s later, so put the
files and send task.json within ten minutes.

`open` opens one object the pipeline wrote (fetched with `wrangler r2 object get … --file`): `status.json` is clear and is
only checked and copied; every other object (`out/001.png`, `job.json`, `detail.enc`, `src/001.png` …) is sealed under
the project key, bound to the job and its object name (the key after `<user>/<job>/`; the whole bucket key is accepted too).

Prints counts, sizes, object names and the public kid only: never the project key. Made-up pages only.
"""
import argparse
import json
import os
import sys
import time

REPO = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", ".."))
if REPO not in sys.path:
    sys.path.insert(0, REPO)

from deploy import crypt, pipeline, r2sync  # noqa: E402

KEY_FILE = "project_key.json"
TASK_FILE = "task.json"
KEY_NOTE = "throw-away test key of deploy/tools/seal_test.py (one made-up test project); delete after the test"


class Refused(Exception):
    pass


def load_public(arg):
    """--pub: a {"kid", "pub"} file, an info.json (features.crypto.pipeline), or that JSON as text."""
    text = arg
    if not arg.lstrip().startswith("{"):
        with open(arg, encoding="utf-8") as f:
            text = f.read()
    try:
        obj = json.loads(text)
    except ValueError:
        raise Refused("--pub is not JSON") from None
    if isinstance(obj, dict) and isinstance(obj.get("features"), dict):
        obj = ((obj["features"].get("crypto") or {}).get("pipeline"))
    if not isinstance(obj, dict) or not isinstance(obj.get("kid"), str) or not isinstance(obj.get("pub"), str):
        raise Refused("--pub holds no pipeline public key {kid, pub} (info.json: features.crypto.pipeline is null?)")
    if any("PRIVATE" in str(v) for v in obj.values()) or "d" in obj:
        raise Refused("--pub must be the public half only")
    return {"kid": obj["kid"], "pub": obj["pub"]}


def write_private(path, data):
    """A new file of mode 600 (never over an existing one)."""
    fd = os.open(path, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
    with os.fdopen(fd, "wb") as f:
        f.write(data)


def make(pictures, out, user, job, public, title="made-up test project", src="ko", dst="en", max_pages=None,
         bucket="willtoon", t=None):
    """-> a summary dict (no key in it). Raises Refused / crypt.CryptError / ValueError."""
    user, job = r2sync.check_user(user), r2sync.check_job(job)
    if not pictures:
        raise Refused("give at least one page picture")
    for p in pictures:
        if os.path.splitext(p)[1].lower() not in pipeline.PAGE_EXT:
            raise Refused("not a page picture (" + ", ".join(pipeline.PAGE_EXT) + "): " + os.path.basename(p))
        if not os.path.isfile(p):
            raise Refused("no such file: " + p)
    os.makedirs(out, mode=0o700, exist_ok=True)
    if os.path.exists(os.path.join(out, KEY_FILE)):
        raise Refused(f"{out} already holds a {KEY_FILE}: use a new out dir for a new test project")
    t = int(time.time()) if t is None else int(t)
    ck = os.urandom(32)
    # the envelope first: a wrong public key stops here, before anything is written
    env = crypt.seal_task(public, ck, user, job, "start", {"title": title}, t)
    folder = os.path.join(out, bucket, "in", user, job)
    os.makedirs(folder, mode=0o700, exist_ok=True)
    write_private(os.path.join(out, KEY_FILE), json.dumps(
        {"v": 1, "note": KEY_NOTE, "user": user, "job": job, "ck": crypt.b64e(ck)}).encode("ascii"))
    man = {"v": 1, "title": title, "files": []}
    objects = []
    for i, p in enumerate(pictures, 1):
        obj = f"f{i:03d}"
        with open(p, "rb") as f:
            data = f.read()
        sealed = crypt.encrypt_bytes(ck, data, job, obj)
        with open(os.path.join(folder, obj), "wb") as f:
            f.write(sealed)
        # the real file name stays inside the sealed manifest; a neutral one is enough for a test
        man["files"].append({"obj": obj, "name": f"{i:03d}{os.path.splitext(p)[1].lower()}", "size": len(data)})
        objects.append((obj, len(sealed)))
    sealed = crypt.encrypt_json(ck, man, job, r2sync.MANIFEST)
    with open(os.path.join(folder, r2sync.MANIFEST), "wb") as f:
        f.write(sealed)
    objects.append((r2sync.MANIFEST, len(sealed)))
    task = {"user": user, "job": job, "action": "start", "options": {"src": src, "dst": dst},
            "max_pages": int(max_pages or len(pictures)), "envelope": env}
    pipeline.check_task(task, now=t)      # what the start endpoint checks first
    with open(os.path.join(out, TASK_FILE), "w", encoding="utf-8") as f:
        json.dump(task, f)
    puts = [f"wrangler r2 object put {bucket}/in/{user}/{job}/{obj} --file {os.path.join(folder, obj)} "
            f"--content-type application/octet-stream --remote" for obj, _ in objects]
    return {"user": user, "job": job, "kid": public["kid"], "t": t, "send_before": t + crypt.TASK_MAX_AGE,
            "objects": {o: n for o, n in objects}, "task": os.path.join(out, TASK_FILE),
            "key_file": os.path.join(out, KEY_FILE), "puts": puts}


def read_key(path):
    with open(path, encoding="ascii") as f:
        k = json.load(f)
    if not isinstance(k, dict) or k.get("v") != 1:
        raise Refused("not a key file of this tool")
    ck = crypt.b64d(k.get("ck"), "ck")
    if len(ck) != 32:
        raise Refused("the key file's project key is not 32 bytes")
    return ck, r2sync.check_user(k.get("user")), r2sync.check_job(k.get("job"))


def object_name(name, user, job):
    """`out/001.png`, or the whole key `ch/<user>/<job>/out/001.png` / `in/<user>/<job>/f001` -> the object name."""
    for top in ("ch", "in"):
        pre = f"{top}/{user}/{job}/"
        if name.startswith(pre):
            name = name[len(pre):]
    return r2sync.check_rel(name) if name != r2sync.MANIFEST else name


def open_object(sealed, name, out, key_file):
    """-> a summary dict. A sealed object -> its plaintext at `out` (nothing left there on failure)."""
    ck, user, job = read_key(key_file)
    name = object_name(name, user, job)
    if name in r2sync.CLEAR:
        with open(sealed, "rb") as f:
            data = f.read()
        if data[:4] == crypt.MAGIC:
            raise Refused(name + " should be clear but is sealed")
        try:
            obj = json.loads(data.decode("utf-8"))
        except (UnicodeDecodeError, ValueError):
            raise Refused(name + " is not JSON") from None
        if name == r2sync.STATUS:
            r2sync.check_status(obj)
        with open(out, "wb") as f:
            f.write(data)
        return {"object": name, "clear": True, "bytes": len(data), "content": obj}
    crypt.decrypt_file(ck, sealed, out, job, name)
    res = {"object": name, "clear": False, "sealed_bytes": os.path.getsize(sealed), "bytes": os.path.getsize(out)}
    if name.endswith(".json") or name in (r2sync.DETAIL, r2sync.MANIFEST):
        try:   # the opened JSON's top keys and state only (the lines stay in the file)
            with open(out, encoding="utf-8") as f:
                obj = json.load(f)
            res["state"] = obj.get("state") if isinstance(obj, dict) else None
        except ValueError:
            res["state"] = None
    return res


def main(argv=None):
    ap = argparse.ArgumentParser(prog="seal_test.py", description=__doc__.splitlines()[0])
    sub = ap.add_subparsers(dest="cmd", required=True)
    m = sub.add_parser("make", help="seal page pictures, a manifest and a start envelope for one test project")
    m.add_argument("pictures", nargs="+", help="made-up page pictures (data/testpages/…)")
    m.add_argument("out", help="new folder for the sealed files, task.json and the throw-away project key")
    m.add_argument("--user", required=True, help="a user id (letters, digits, - _), e.g. test-user")
    m.add_argument("--job", required=True, help="a project id, e.g. 20261125-000000_test01")
    m.add_argument("--pub", required=True, help="the pipeline's public key {kid, pub} file, or an info.json")
    m.add_argument("--title", default="made-up test project", help="goes only into the envelope and the sealed manifest")
    m.add_argument("--src", default="ko")
    m.add_argument("--dst", default="en")
    m.add_argument("--max-pages", type=int, default=None)
    m.add_argument("--bucket", default="willtoon")
    m.add_argument("--t", type=int, default=None, help="the envelope's time, Unix seconds (default: now)")
    o = sub.add_parser("open", help="open one object the pipeline wrote")
    o.add_argument("sealed", help="the file fetched from the bucket")
    o.add_argument("object", help="its object name, e.g. out/001.png, job.json, detail.enc, status.json")
    o.add_argument("out", help="where the opened bytes go")
    o.add_argument("--key-file", required=True, help=f"the {KEY_FILE} that `make` wrote")
    a = ap.parse_args(argv)
    try:
        if a.cmd == "make":
            res = make(a.pictures, a.out, a.user, a.job, load_public(a.pub), a.title, a.src, a.dst, a.max_pages,
                       a.bucket, a.t)
            print(json.dumps({k: v for k, v in res.items() if k != "puts"}, indent=1))
            print("put these (within 10 minutes of t), then POST task.json to the start URL:")
            for line in res["puts"]:
                print("  " + line)
        else:
            print(json.dumps(open_object(a.sealed, a.object, a.out, a.key_file)))
    except crypt.CryptError as e:
        print(f"seal_test: refused ({e.code})", file=sys.stderr)
        return 1
    except (Refused, ValueError, OSError) as e:
        print(f"seal_test: refused ({e})", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
