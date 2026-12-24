# SPDX-License-Identifier: AGPL-3.0-only
"""deploy/tools/ask_secret.sh: a value typed into the hidden box goes to one file (mode 600) of the secrets folder (mode
700), written in place, and only its length is printed; a folder that refuses every chmod (append-only, chattr +a) is no
reason to stop. zenity and chmod are stand-ins, the values made up. Usage: <python> tests/test_deploy_ask_secret.py"""
import os
import shutil
import stat
import subprocess
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.dirname(HERE))
from tests.fake_llm import Check, tmp_root  # noqa: E402

check = Check()
if os.name == "nt":
    print("bash and zenity: not on Windows")
    check.done()
root = tmp_root("ask_secret_")
tools, bins = os.path.join(root, "tools"), os.path.join(root, "bin")
os.makedirs(tools)
os.makedirs(bins)
# (a copy beside no local_env.sh: the operator's own folder is never touched)
SCRIPT = shutil.copy(os.path.join(HERE, "..", "deploy", "tools", "ask_secret.sh"), tools)
CHMOD = shutil.which("chmod")
for name, text in (("zenity", '#!/bin/sh\n[ -f "$TYPED" ] || exit 1\ncat "$TYPED"\n'),
                   # with FIXED set a folder's rights cannot be changed, as in an append-only folder; a file's can
                   ("chmod", f'#!/bin/sh\nif [ -n "$FIXED" ] && [ -d "$2" ]; then echo "chmod: Operation not permitted" >&2; exit 1; fi\nexec {CHMOD} "$@"\n')):
    p = os.path.join(bins, name)
    with open(p, "w", encoding="utf-8") as f:
        f.write(text)
    os.chmod(p, 0o755)
count = [0]


def folder(mode=None):
    count[0] += 1
    d = os.path.join(root, f"secrets{count[0]}")
    if mode is not None:
        os.mkdir(d)
        os.chmod(d, mode)
    return d


def ask(d, typed, name="made_up_key", fixed=False):
    """-> (exit code, all it printed); typed None = the box is closed"""
    p = os.path.join(root, "typed")
    if os.path.exists(p):
        os.remove(p)
    if typed is not None:
        with open(p, "w", encoding="utf-8") as f:
            f.write(typed)
    env = {**os.environ, "PATH": bins + os.pathsep + os.environ["PATH"], "TYPED": p, "WILLTOON_SECRETS": d, "FIXED": "1" if fixed else ""}
    r = subprocess.run(["bash", SCRIPT, name], capture_output=True, text=True, env=env, timeout=30)
    return r.returncode, r.stdout + r.stderr


def mode(p):
    return stat.S_IMODE(os.stat(p).st_mode)


def read(d, name="made_up_key"):
    with open(os.path.join(d, name), encoding="utf-8") as f:
        return f.read()


d = folder()
code, out = ask(d, " made up\nvalue 1\n")
check(code == 0 and read(d) == "madeupvalue1" and (mode(d), mode(os.path.join(d, "made_up_key"))) == (0o700, 0o600), f"a new folder: 700, the file 600, no spaces or line breaks {out}")
check("saved made_up_key (12 characters)" in out and "madeup" not in out, "only the length is printed")

d = folder(0o700)
code, out = ask(d, "made-up-value-2", fixed=True)
check(code == 0 and read(d) == "made-up-value-2" and "note" not in out and "permitted" not in out, f"a folder that is 700 and refuses chmod: saved, nothing to say {out}")
ino = os.stat(os.path.join(d, "made_up_key")).st_ino
code, out = ask(d, "short", fixed=True)
check(code == 0 and read(d) == "short" and os.stat(os.path.join(d, "made_up_key")).st_ino == ino and os.listdir(d) == ["made_up_key"],
      "a new value goes into the same file, in place: no second file, no rename")

d = folder(0o755)
code, out = ask(d, "made-up-value-3")
check(code == 0 and mode(d) == 0o700 and "note" not in out, "an open folder: made 700")
d = folder(0o755)
code, out = ask(d, "made-up-value-4", fixed=True)
check(code == 0 and read(d) == "made-up-value-4" and mode(os.path.join(d, "made_up_key")) == 0o600 and "note" in out and "755" in out and "made-up" not in out,
      f"an open folder that refuses chmod: said, saved, the file itself 600 {out}")

for typed, word in ((None, "cancelled"), (" \n", "empty")):
    code, out = ask(d, typed)
    check(code == 1 and word in out and read(d) == "made-up-value-4", f"{word}: not saved, the older value stays")
code, out = ask(d, "x", name="../elsewhere")
check(code == 2 and not os.path.exists(os.path.join(root, "elsewhere")), "a name that is no plain name: refused")
check.done()
