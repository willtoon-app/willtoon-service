# SPDX-License-Identifier: AGPL-3.0-only
"""Pin the GPU job's public key in web/pipeline_keys.json: the page seals task envelopes only to a key listed there.

Usage (the repo's Python, standard library only):
  python deploy/tools/pin_pipeline_key.py --pub <pipeline_public.json> [--pub <another.json>] [--keep] [--web DIR]

--pub   the public half as the key's maker wrote it (deploy/RUNBOOK.md M3: `$S/pipeline_public.json`, {"kid", "pub"}),
        the same file deploy/worker/build_info.py --pipeline-key reads. Refused: a file with a private part ("d", a PEM,
        any "PRIVATE"), a `pub` that is not a P-256 point, a `kid` that is not the first 8 bytes of SHA-256(pub) in hex
        (CRYPTO_FORMAT §9.1). This tool never reads, asks for or writes a private key.
--keep  keep the keys already pinned (a key change: the old and the new key for one release); without it the list
        becomes exactly the given keys.
Writes {"v": 1, "keys": [{"kid", "pub"}…]} and prints the pinned kids. The repo keeps an empty list; deploy/make_release.py
refuses a release from an empty list. After this: commit the file, then make the release (RUNBOOK section 6).
"""
import argparse
import json
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.dirname(os.path.dirname(HERE))
if REPO not in sys.path:
    sys.path.insert(0, REPO)

from deploy.make_release import PIPELINE_KEYS, ReleaseError, check_key, check_pipeline_keys  # noqa: E402


def read_public(path):
    """The public half {"kid", "pub"} from a file; ReleaseError (without the file's content) if it is anything else."""
    with open(path, "rb") as f:
        raw = f.read(65536)
    text = raw.decode("utf-8", "replace")
    if "PRIVATE" in text or "BEGIN " in text:
        raise ReleaseError(f"{os.path.basename(path)}: holds a private key; give the public half only ({{\"kid\", \"pub\"}})")
    try:
        k = json.loads(text)
    except ValueError:
        raise ReleaseError(f"{os.path.basename(path)}: not JSON") from None
    if isinstance(k, dict) and "d" in k:
        raise ReleaseError(f"{os.path.basename(path)}: holds a private part (\"d\"); give the public half only")
    return check_key(k, os.path.basename(path))


def pin(web, pub_files, keep=False):
    """-> the pinned list written to web/pipeline_keys.json."""
    p = os.path.join(web, PIPELINE_KEYS)
    keys = []
    if keep and os.path.isfile(p):
        with open(p, encoding="utf-8") as f:
            try:
                cur = json.load(f)
            except ValueError:
                raise ReleaseError(f"{PIPELINE_KEYS}: not JSON") from None
        check_pipeline_keys(cur)
        keys = list(cur["keys"])
    for path in pub_files:
        k = read_public(path)
        if all(x["kid"] != k["kid"] for x in keys):
            keys.append(k)
    obj = {"v": 1, "keys": keys}
    check_pipeline_keys(obj)
    data = json.dumps(obj, indent=1, ensure_ascii=False) + "\n"
    tmp = p + ".tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        f.write(data)
    os.replace(tmp, p)
    return obj


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--pub", action="append", required=True, metavar="FILE", help="the public half {\"kid\", \"pub\"}")
    ap.add_argument("--keep", action="store_true", help="keep the keys already pinned (a key change)")
    ap.add_argument("--web", default=os.path.join(REPO, "web"))
    a = ap.parse_args(argv)
    try:
        obj = pin(os.path.abspath(a.web), a.pub, a.keep)
    except (ReleaseError, OSError) as e:
        print("pin_pipeline_key: " + (str(e) if isinstance(e, ReleaseError) else type(e).__name__), file=sys.stderr)
        return 2
    print(f"{PIPELINE_KEYS}: pinned " + ", ".join(k["kid"] for k in obj["keys"]))
    return 0


if __name__ == "__main__":
    sys.exit(main())
