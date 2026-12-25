# SPDX-License-Identifier: AGPL-3.0-only
"""Look at your own stored project the way the storage holds it: every object must be sealed, or one of the clear objects
the contract names with nothing but numbers, codes and ids in it.

Usage:
  WILLTOON_TOKEN=<your sign-in token> python deploy/verify_stored.py <api address> <project id> [--ask-password | --ask-code | --code-file F]
  python deploy/verify_stored.py --boxes      (who runs the service: one count over the whole storage, see below)

1. Signs in to the API with your own token (from the environment or --token-file; never on the command line, where
   the shell's history would keep it), asks for the project, and asks for the list of every object the storage holds
   for it (GET /api/projects/{id}/objects?links=1: names, sizes and a presigned link each): the uploads (in/…), the
   project folder (ch/…) and your account's key.json, keybox.json and jobs.json.
2. Downloads each listed object straight from the storage (checking that its link names exactly that object and that
   its size is the listed one) and shows what it is:
   - a sealed file: it starts with the magic "WTN1" (docs/CRYPTO_FORMAT.md §8), its size fits the format, and no
     picture, PDF, ZIP or JSON header is readable in it;
   - or one of the clear objects of docs/CONTRACT.md §5.2, each held to its shape: the project's status.json (numbers
     and codes only) and meta.json (the sealed title, reader flags), the wrapped project key key.json (§6, no key in
     the clear), the account's key.json (the key's id only), keybox.json (§5) and jobs.json (ids, numbers, codes, sealed
     titles). Anything else in the clear, or a clear object with more in it, is a problem.
3. Only if you ask it to, it opens the project key and then every sealed object, and says what each one is inside (a PNG
   of n bytes, JSON); it prints no content, no line of text and no title. --ask-password asks for the password you chose
   in Settings (typed without echo; it opens your key box, CRYPTO_FORMAT §5, on this computer); --ask-code asks for a
   recovery code, which only accounts from an earlier version have (--code-file reads it from a file). Without one of
   them it checks the seals and opens nothing.
It ends with how many objects it checked out of how many the list names. The list comes from the API: an object the API
leaves out of it is not seen here. The password, the code and the token stay in this process; nothing is written to disk.

Needs the `cryptography` package only for step 3 (the same one the GPU job uses: requirements.txt).

--boxes counts the key boxes (CRYPTO_FORMAT §5) in the whole storage whose key is neither the first key of their account
(key.json `id`) nor one that a start over put out of use (`was`). Where every account has one key there should be none: the
page would ask for a password that opens another key. (An account that uses several keys has such boxes rightly.) It reads
the accounts' key.json and keybox.json only, writes nothing and prints the numbers, no account and no key id. It needs the
storage's settings in the environment as the GPU job does (R2_ENDPOINT, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, R2_BUCKET)
and the `boto3` and `cryptography` packages. Exit code: 0 none, 1 some (or an account could not be read), 2 not run.
"""
import argparse
import base64
import getpass
import json
import os
import re
import sys
import unicodedata
import urllib.error
import urllib.parse
import urllib.request

HERE = os.path.dirname(os.path.abspath(__file__))
if os.path.dirname(HERE) not in sys.path:
    sys.path.insert(0, os.path.dirname(HERE))

MAGIC = b"WTN1"
CHUNK_SEALED = (1 << 20) + 16
BOX_KEY = re.compile(r"u/([^/]+)/keybox\.json")
TIMEOUT = 60
UA = "willtoon-verify-stored/1"
# readable headers a clear object would start with (pictures the app takes and makes, archives, PDF, JSON text)
CLEAR = [(b"\x89PNG\r\n\x1a\n", "PNG"), (b"\xff\xd8\xff", "JPEG"), (b"RIFF", "RIFF/WebP"), (b"GIF8", "GIF"),
         (b"BM", "BMP"), (b"PK\x03\x04", "ZIP"), (b"%PDF", "PDF"), (b"{", "JSON"), (b"[", "JSON"),
         (b"\x00\x00\x00\x0cjXL", "JPEG XL"), (b"\xff\x0a", "JPEG XL"), (b"II*\x00", "TIFF"), (b"MM\x00*", "TIFF")]
B32 = "0123456789ABCDEFGHJKMNPQRSTVWXYZ"
GEN = [0x3b6a57b2, 0x26508e6d, 0x1ea119fa, 0x3d4233dd, 0x2a1462b3]
BCH_CONST = 0x2bc830a3


class Fail(Exception):
    pass


# ---------------------------------------------------------------- the seal, seen from outside
def sealed_shape(data):
    """-> "" if the bytes have the shape of a sealed file (CRYPTO_FORMAT §8), else the reason they do not."""
    for head, kind in CLEAR:
        if data.startswith(head):
            return f"readable {kind} header"
    if len(data) < 36:
        return "too short for a sealed file"
    if data[:4] != MAGIC:
        return "no WTN1 magic"
    b = len(data) - 20
    n = -(-b // CHUNK_SEALED)
    last = b - (n - 1) * CHUNK_SEALED
    if last < 16:
        return "a last chunk shorter than its tag"
    return ""


def kind_of(plain):
    for head, kind in CLEAR:
        if plain.startswith(head):
            return kind
    return "data"


# ---------------------------------------------------------------- the clear objects (CONTRACT §5.2), held to their shape
CODE = re.compile(r"[a-z0-9_]{0,40}")
WORD = re.compile(r"[A-Za-z0-9_.:-]{0,64}")   # ids, codes, option values, hashes: never a sentence or a name
HEX16 = re.compile(r"[0-9a-f]{16}")
STATUS_KEYS = {"v", "state", "progress", "n_pages", "n_done", "note_code", "error_code", "rev", "updated", "build",
               "who_n", "bill", "agent_done", "me_done", "tr_hy4", "bx", "open", "task", "again"}
# (who_n … me_done: 🤖 / ✍ who translates, counts of pages; tr_hy4: the pages Hy4 translated, a count; bx: the box rule's
# project totals, below; open: a task runs, 1 only; task: whose write it is, a digest's 24 hex digits and a time; again: a long run's starts, two counts)
TASK_MARK = re.compile(r"[0-9a-f]{24}")
WHO_SHAPES = {"who_n": {"app", "agent", "me"}, "bill": {"app", "agent", "me", "choose"}}
# `bx` (CONTRACT §5.2 "The box rule"), the same shape the pipeline's store check (r2sync.check_bx) lets through: v = 1,
# rd / q / qa per bucket, ok / oka / n / a per kind, rf a count, hy4 its four, fix {r, p, b} once one was charged, own, the
# pages lettered on the service's own cost (pricing v2: always there, 0 too), and op, the pages that came read with a
# project file, when there are any.
# Whole numbers only: never a count per page, never text.
BX_SHAPES = {"rd": WHO_SHAPES["bill"], "q": WHO_SHAPES["bill"], "qa": WHO_SHAPES["bill"], "ok": WHO_SHAPES["who_n"],
             "oka": WHO_SHAPES["who_n"], "n": WHO_SHAPES["who_n"], "a": WHO_SHAPES["who_n"],
             "hy4": {"rd", "n", "a", "rf"}}
BX_MAX = 10000000
# The rest of a jobs.json row beside ROW_KEYS: numbers, flags, codes and marks the Worker keeps with a project
# (deploy/worker/src/projects.js tells each one's meaning above INTERNAL). The rule it is priced by and its price list: bx,
# price; what was counted, held and agreed: billed, auto, hold_n, agreed, hy4_ok; its present task and the status last
# settled: since, claim, mark, light_task, ao, settled_st; the question on the page language: answered; a project file:
# open; the deletion notice and a deletion under way: nt, deleting. tests/test_release.py holds the rows the Worker
# really writes to these names, and so does every test of the Worker (testlib/fakes.mjs).
ROW_MORE = {"bx", "price", "billed", "auto", "hold_n", "agreed", "hy4_ok", "since", "claim", "mark", "light_task", "ao",
            "settled_st", "answered", "open", "nt", "deleting"}
ROW_KEYS = {"id", "title_enc", "src_enc", "created", "options", "state", "n_pages", "n_done", "error_code", "note_code", "reader",
            "files", "started", "task_at", "held", "keyed", "seen", "released", "kid"}


def keybox_shape(b):
    return isinstance(b, dict) and set(b) == {"v", "kdf", "iter", "salt", "nonce", "id", "ct"} and b["v"] == 1 \
        and b["kdf"] == "pbkdf2-sha256" and isinstance(b["iter"], int) and b["iter"] >= 600000 \
        and b64u(b["salt"], 16) is not None and b64u(b["nonce"], 12) is not None \
        and isinstance(b["id"], str) and HEX16.fullmatch(b["id"]) is not None and b64u(b["ct"], 48) is not None


def b64u(s, n=None):
    """Canonical base64url without padding -> bytes (of length n if given), or None."""
    if not isinstance(s, str) or not re.fullmatch(r"[A-Za-z0-9_-]*", s) or len(s) % 4 == 1:
        return None
    b = base64.urlsafe_b64decode(s + "=" * (-len(s) % 4))
    if base64.urlsafe_b64encode(b).decode().rstrip("=") != s:
        return None
    return b if n is None or len(b) == n else None


def num(v):
    return isinstance(v, (int, float)) and not isinstance(v, bool) and v >= 0


def sealed_title(v):
    """A title sealed under the account key (CRYPTO_FORMAT §7): b64url(1 || nonce 12 || ct + tag 16), or null."""
    if v is None:
        return True
    b = b64u(v)
    return b is not None and len(b) >= 29 and b[0] == 1


def words_only(v):
    """True if every string inside v is a short word (an id, a code, an option value), every other leaf a number,
    a true/false or null."""
    if isinstance(v, dict):
        return all(WORD.fullmatch(k) and words_only(x) for k, x in v.items())
    if isinstance(v, list):
        return all(words_only(x) for x in v)
    if isinstance(v, str):
        return WORD.fullmatch(v) is not None
    return v is None or isinstance(v, (bool, int, float))


def whole(v, top=BX_MAX):
    return isinstance(v, int) and not isinstance(v, bool) and 0 <= v <= top


def bx_shape(bx):
    """True if `bx` is the box rule's project totals (BX_SHAPES): whole numbers in that shape and nothing else."""
    def counts(v, keys):
        return isinstance(v, dict) and set(v) == keys and all(whole(x) for x in v.values())
    return isinstance(bx, dict) and set(bx) - {"fix", "own", "op", "ex"} == set(BX_SHAPES) | {"v", "rf"} and bx["v"] == 1 \
        and whole(bx["v"]) and whole(bx["rf"]) and all(counts(bx[k], keys) for k, keys in BX_SHAPES.items()) \
        and ("fix" not in bx or counts(bx["fix"], {"r", "p", "b"})) and all(k not in bx or whole(bx[k]) for k in ("own", "op", "ex"))


def wrapped_shape(k):
    return isinstance(k, dict) and set(k) == {"v", "id", "nonce", "ct"} and k["v"] == 1 and isinstance(k["id"], str) \
        and HEX16.fullmatch(k["id"]) is not None and b64u(k["nonce"], 12) is not None and b64u(k["ct"], 48) is not None


def clear_problem(area, name, obj):
    """-> "" if a clear object holds what the contract allows and nothing else, else why not."""
    if area == "ch" and name == "status.json":
        if not isinstance(obj, dict) or set(obj) - STATUS_KEYS:
            return "status.json with keys the contract does not name"
        if not all(isinstance(obj.get(k, ""), str) and CODE.fullmatch(obj.get(k, "")) for k in ("state", "note_code", "error_code")):
            return "status.json with a state or code that is not a code word"
        if not isinstance(obj.get("build", ""), str) or not re.fullmatch(r"[0-9A-Za-z._-]{0,64}", obj.get("build", "")):
            return "status.json with a build that is not a commit id"
        if not all(num(obj.get(k, 0)) for k in ("v", "n_pages", "n_done", "rev", "updated", "agent_done", "me_done")):
            return "status.json with a count that is not a number"
        for k, keys in WHO_SHAPES.items():
            if k in obj and (not isinstance(obj[k], dict) or set(obj[k]) != keys or not all(num(x) for x in obj[k].values())):
                return "status.json with who numbers that are not counts of pages"
        if "tr_hy4" in obj and not whole(obj["tr_hy4"], 100000):   # (r2sync's WHO_COUNT_MAX)
            return "status.json with a Hy4 count that is not a count of pages"
        if "bx" in obj and not bx_shape(obj["bx"]):
            return "status.json with box numbers that are not project totals"
        if "open" in obj and (type(obj["open"]) is not int or obj["open"] != 1):
            return "status.json with an open mark that is not 1"
        if "task" in obj and not (isinstance(obj["task"], dict) and set(obj["task"]) == {"m", "at"}
                                  and isinstance(obj["task"]["m"], str) and TASK_MARK.fullmatch(obj["task"]["m"])
                                  and whole(obj["task"]["at"], 2 ** 53)):
            return "status.json with a task that is not a mark and a time"
        if "again" in obj and not (isinstance(obj["again"], dict) and set(obj["again"]) == {"n", "got"}
                                   and all(whole(x, 1000000) for x in obj["again"].values())):
            return "status.json with starts that are not two counts"
        pr = obj.get("progress")
        if pr is not None and (not isinstance(pr, dict) or set(pr) - {"step", "of"} or not all(num(x) for x in pr.values())):
            return "status.json with a progress that is not {step, of}"
        return ""
    if area == "ch" and name == "meta.json":
        if not isinstance(obj, dict) or set(obj) - {"title_enc", "reader", "deleted"}:
            return "meta.json with keys the contract does not name"
        if not sealed_title(obj.get("title_enc")):
            return "meta.json with a title that is not sealed"
        r = obj.get("reader")
        if r is not None and (not isinstance(r, dict) or set(r) - {"rtl", "strip", "turned"} or not all(isinstance(x, bool) for x in r.values())):
            return "meta.json with reader flags that are not true / false"
        if not words_only(obj.get("deleted")):
            return "meta.json with a deleted mark that is not a number or flag"
        return ""
    if area == "ch" and name == "key.json":
        return "" if wrapped_shape(obj) else "key.json is not the wrapped form (CRYPTO_FORMAT §6)"
    if area == "u" and name == "key.json":
        # (was: the ids "start over" put out of use; next: the id of one that is not finished, by: the word of its call)
        def ident(x):
            return isinstance(x, str) and HEX16.fullmatch(x) is not None

        def begun(o):
            return isinstance(o, dict) and set(o) - {"by"} == {"id"} and all(map(ident, o.values()))
        ok = isinstance(obj, dict) and set(obj) - {"nocode", "was", "next"} == {"v", "id"} and obj["v"] == 1 and ident(obj["id"]) \
            and obj.get("nocode", 1) == 1 \
            and ("was" not in obj or isinstance(obj["was"], list) and 0 < len(obj["was"]) <= 100 and all(map(ident, obj["was"]))) \
            and ("next" not in obj or begun(obj["next"]))
        return "" if ok else "the account's key.json holds more than the key's id"
    if area == "u" and name == "keybox.json":
        # (one box per key of the account: the first as it is, the others in "more"; null: the password was removed.
        # More than 8 stand for a while when boxes were put back.)
        if obj is None:
            return ""
        one = {k: v for k, v in obj.items() if k != "more"} if isinstance(obj, dict) else None
        more = obj.get("more", []) if isinstance(obj, dict) else None
        ok = isinstance(more, list) and ("more" not in obj or 0 < len(more) < 16) and all(map(keybox_shape, [one, *more]))
        return "" if ok else "keybox.json is not a key box of format 1 (CRYPTO_FORMAT §5)"
    if area == "u" and name == "jobs.json":
        if not isinstance(obj, list):
            return "jobs.json is not a list of rows"
        for row in obj:
            if not isinstance(row, dict) or set(row) - ROW_KEYS - ROW_MORE:
                return "jobs.json with a row field the contract does not name"
            if not sealed_title(row.get("title_enc")):
                return "jobs.json with a title that is not sealed"
            if not sealed_title(row.get("src_enc")):
                return "jobs.json with a page language that is not sealed"
            if not words_only({k: v for k, v in row.items() if k not in ("title_enc", "src_enc")}):
                return "jobs.json with text in a row (only ids, numbers, codes and option values may be clear)"
        return ""
    return "a clear object the contract does not name"


def clear_kind(area, name):
    """True for the objects the contract keeps clear (checked by shape), False for those that must be sealed."""
    return area == "u" or (area == "ch" and name in ("status.json", "meta.json", "key.json"))


# ---------------------------------------------------------------- the account-key formats (a third implementation of §4, §6)
def polymod(vals):
    c = 1
    for v in vals:
        top = c >> 25
        c = ((c & 0x1ffffff) << 5) ^ v
        for i in range(5):
            if (top >> i) & 1:
                c ^= GEN[i]
    return c


def read_recovery_code(text):
    """CRYPTO_FORMAT §4 reading rules -> the 32-byte account key; Fail("bad_code") otherwise."""
    s = unicodedata.normalize("NFKC", text).upper()
    s = "".join(c for c in s if not (c.isspace() or c in "-‐‑‒–—―ー"))
    s = s.replace("O", "0").replace("I", "1").replace("L", "1")
    if len(s) != 60 or any(c not in B32 for c in s):
        raise Fail("bad_code: not 60 letters of the code's alphabet")
    v = [B32.index(c) for c in s]
    if v[:2] != [28, 1] or polymod(v) != BCH_CONST:
        raise Fail("bad_code: the check letters do not match (a typing slip?)")
    n = 0
    for x in v[2:54]:
        n = (n << 5) | x
    if n & 15:
        raise Fail("bad_code: padding")
    return (n >> 4).to_bytes(32, "big")


def _hkdf(ikm, info, n=32):
    from cryptography.hazmat.primitives import hashes
    from cryptography.hazmat.primitives.kdf.hkdf import HKDF
    return HKDF(algorithm=hashes.SHA256(), length=n, salt=b"", info=info).derive(ikm)


def _lp(s):
    b = s.encode("utf-8")
    return len(b).to_bytes(4, "big") + b


def account_id(ak):
    return _hkdf(ak, b"willtoon account id v1", 8).hex()


def open_key_box(boxes, password, user, kid):
    """CRYPTO_FORMAT §5: the box of the account key `kid` among the stored ones -> that key (32 bytes)."""
    from cryptography.exceptions import InvalidTag
    from cryptography.hazmat.primitives import hashes
    from cryptography.hazmat.primitives.ciphers.aead import AESGCM
    from cryptography.hazmat.primitives.kdf.pbkdf2 import PBKDF2HMAC
    if clear_problem("u", "keybox.json", boxes):
        raise Fail("the key box is not of format 1 (CRYPTO_FORMAT §5)")
    first = {k: v for k, v in (boxes or {}).items() if k != "more"}
    box = next((b for b in [first, *(boxes or {}).get("more", [])] if b.get("id") == kid), None)
    if box is None:
        raise Fail("no_box: this project's key is not under your password (made in a browser where it was never typed)")
    if box["iter"] > 10_000_000:
        raise Fail("bad_params: the key box asks for too many rounds")
    salt = b64u(box["salt"], 16)
    pk = PBKDF2HMAC(algorithm=hashes.SHA256(), length=32, salt=salt, iterations=box["iter"]).derive(
        unicodedata.normalize("NFC", password).encode("utf-8"))
    try:
        ak = AESGCM(pk).decrypt(b64u(box["nonce"], 12), b64u(box["ct"], 48),
                                b"WTB1" + box["iter"].to_bytes(4, "big") + salt + _lp(kid) + _lp(user))
    except InvalidTag:
        raise Fail("auth: this password does not open the key box") from None
    if account_id(ak) != kid:
        raise Fail("auth: the key box holds another key than it names")
    return ak


def open_project_key(ak, wrapped, user, job):
    """CRYPTO_FORMAT §6: the wrapped project key -> CK (32 bytes)."""
    from cryptography.exceptions import InvalidTag
    from cryptography.hazmat.primitives.ciphers.aead import AESGCM
    from deploy.crypt import b64d
    if not isinstance(wrapped, dict) or wrapped.get("v") != 1:
        raise Fail("the project key is not in the wrapped form v1")
    if wrapped.get("id") != account_id(ak):
        raise Fail("wrong_key: this project was made with another account key")
    try:
        ck = AESGCM(_hkdf(ak, b"willtoon wrap v1")).decrypt(b64d(wrapped["nonce"]), b64d(wrapped["ct"]),
                                                             b"WTK1" + _lp(user) + _lp(job))
    except (InvalidTag, KeyError, ValueError):
        raise Fail("auth: the project key does not open with this account key") from None
    if len(ck) != 32:
        raise Fail("bad_format: the project key is not 32 bytes")
    return ck


# ---------------------------------------------------------------- the API
class Api:
    def __init__(self, base, token):
        self.base, self.token = base.rstrip("/"), token

    def get_json(self, path):
        req = urllib.request.Request(self.base + path, headers={
            "Authorization": "Bearer " + self.token, "Accept": "application/json", "User-Agent": UA})
        try:
            with urllib.request.urlopen(req, timeout=TIMEOUT) as r:
                return json.loads(r.read())
        except urllib.error.HTTPError as e:
            raise Fail(f"the API answered {e.code} for {path.split('?')[0]}") from None

    def objects(self, job):
        """-> [{area, name, size, url}] of every object the storage holds for the project (and the account's three)."""
        r = self.get_json(f"/api/projects/{urllib.parse.quote(job)}/objects?links=1")
        objs = r.get("objects") if isinstance(r, dict) else None
        if not isinstance(objs, list) or not all(isinstance(o, dict) for o in objs):
            raise Fail("the API's object list is not a list")
        return objs


def download(url):
    """The object from the storage itself (a presigned link: no token is sent there)."""
    req = urllib.request.Request(url, headers={"User-Agent": UA, "Accept-Encoding": "identity"})
    try:
        with urllib.request.urlopen(req, timeout=TIMEOUT) as r:
            return r.read()
    except urllib.error.HTTPError as e:
        raise Fail(f"the storage answered {e.code}") from None


# ---------------------------------------------------------------- the key boxes of all accounts
def stray_boxes(client, bucket):
    """-> (key boxes, those of a key that is neither the account's first nor one put out of use, accounts that could not be read)"""
    from concurrent.futures import ThreadPoolExecutor
    from deploy import r2sync
    users, more = [], {}
    while True:
        r = client.list_objects_v2(Bucket=bucket, Prefix="u/", **more)
        users += [m.group(1) for m in (BOX_KEY.fullmatch(o["Key"]) for o in r.get("Contents", [])) if m]
        if not r.get("IsTruncated"):
            break
        more = {"ContinuationToken": r["NextContinuationToken"]}

    def read(user, name):
        try:
            obj = json.loads(client.get_object(Bucket=bucket, Key=f"u/{user}/{name}")["Body"].read())
        except Exception as e:   # noqa: BLE001 (boto3's ClientError, a file that is not JSON)
            if r2sync._missing(e):
                return None
            raise
        if clear_problem("u", name, obj):
            raise Fail("not in its form")
        return obj

    def one(user):
        try:
            box = read(user, "keybox.json")   # (the box first: a start over changes the key before the boxes)
            key = read(user, "key.json") or {}
        except Exception:   # noqa: BLE001 (counted, never named)
            return 0, 0, 1
        ids = [b["id"] for b in [box, *box.get("more", [])]] if box else []
        return len(ids), sum(i != key.get("id") and i not in key.get("was", []) for i in ids), 0

    with ThreadPoolExecutor(8) as pool:
        seen = list(pool.map(one, users))
    return tuple(sum(x[i] for x in seen) for i in range(3))


def look_boxes():
    from deploy import r2sync
    try:
        client, bucket = r2sync.from_env()
    except (RuntimeError, ImportError) as e:   # (the names of the missing settings, or of the package)
        print(f"not run: {e}", file=sys.stderr)
        return 2
    try:
        n, stray, unread = stray_boxes(client, bucket)
    except Exception as e:   # noqa: BLE001 (the list: a network error, an access refused; its class only)
        print(f"not run: the storage could not be listed ({type(e).__name__})", file=sys.stderr)
        return 2
    print(f"key boxes whose key is neither the account's first nor one put out of use: {stray} (of {n} key boxes)")
    if unread:
        print(f"accounts that could not be read: {unread}")
    return 1 if stray or unread else 0


# ---------------------------------------------------------------- the run
def main(argv=None):
    ap = argparse.ArgumentParser(description="Show that your stored project is sealed (and open it with your own password or code).")
    ap.add_argument("api", nargs="?", help="the API address, e.g. https://willtoon-api.example.workers.dev")
    ap.add_argument("project", nargs="?", help="the project id (developer tools, Network: the page's requests to /api/projects/<id>)")
    ap.add_argument("--token-file", default="", help="a file holding your sign-in token (else $WILLTOON_TOKEN)")
    g = ap.add_mutually_exclusive_group()
    g.add_argument("--ask-password", action="store_true", help="type the password you chose in Settings (not shown)")
    g.add_argument("--code-file", default="", help="a file holding your recovery code")
    g.add_argument("--ask-code", action="store_true", help="type the recovery code (not shown)")
    g.add_argument("--boxes", action="store_true", help="who runs the service: count the key boxes of no known key in the whole storage")
    a = ap.parse_args(argv)
    if a.boxes and not a.api:
        return look_boxes()
    if a.boxes or not a.project:
        ap.error("give the API address and the project id, or --boxes alone")
    token = ""
    if a.token_file:
        with open(a.token_file, encoding="utf-8") as f:
            token = f.read().strip()
    token = token or os.environ.get("WILLTOON_TOKEN", "").strip()
    if not token:
        print("give your sign-in token in $WILLTOON_TOKEN or --token-file", file=sys.stderr)
        return 2
    code = password = ""
    if a.ask_password:
        password = getpass.getpass("password (not shown): ")
        if not password:
            print("no password was typed", file=sys.stderr)
            return 2
    elif a.code_file:
        with open(a.code_file, encoding="utf-8") as f:
            code = f.read()
    elif a.ask_code:
        code = getpass.getpass("recovery code (not shown): ")
    api, job, bad, checked, total, ck = Api(a.api, token), a.project, 0, 0, 0, None

    def line(ok, what, detail=""):
        nonlocal bad
        bad += 0 if ok else 1
        print(f"{'ok  ' if ok else 'FAIL'} {what}" + (f"  {detail}" if detail else ""))

    try:
        user = api.get_json("/api/account").get("user")
        ch = api.get_json(f"/api/projects/{urllib.parse.quote(job)}")
        if not user:
            raise Fail("the API named no user")
        wrapped = ch.get("key")
        if isinstance(wrapped, str):
            wrapped = json.loads(wrapped)
        shape = wrapped_shape(wrapped)
        line(shape, "project key", "stored wrapped (CRYPTO_FORMAT §6), no key in the clear" if shape
             else "not in the wrapped form")
        line(not ch.get("title"), "title", "only title_enc is stored" if not ch.get("title") else "a clear title is stored")
        if code:
            ck = open_project_key(read_recovery_code(code), wrapped, user, job)
            line(True, "recovery code", "opens this project's key")
        elif password:
            if not shape:
                raise Fail("the project key is not in the wrapped form v1")
            try:
                boxes = api.get_json("/api/keybox")
            except Fail as e:
                raise Fail("no_box: no password is set for this account") if "answered 404" in str(e) else e from None
            ck = open_project_key(open_key_box(boxes, password, user, wrapped["id"]), wrapped, user, job)
            line(True, "password", "opens your key box, and that this project's key")
        objs = api.objects(job)
        total = len(objs)
        print(f"the API lists {total} stored objects for this project and account")
        names = {(o.get("area"), o.get("name")) for o in objs}
        line(("ch", "key.json") in names, "object list", "names the project's key.json" if ("ch", "key.json") in names
             else "does not name the project's key.json: the list is not this project's")
        if (ch.get("detail") or {}).get("url"):
            line(("ch", "detail.enc") in names, "object list", "names detail.enc" if ("ch", "detail.enc") in names
                 else "leaves out detail.enc, which the project has")
        crypt = None
        if ck is not None:
            from deploy import crypt
        for o in objs:
            if checked_one(o, user, job, ck, crypt, wrapped, line):
                checked += 1
        if ck is None:
            print("no password given: the seals were checked, nothing was opened (give --ask-password to open them here)")
    except Fail as e:
        line(False, "check stopped", str(e))
    except Exception as e:   # noqa: BLE001 (a network error, a CryptError: its code or class only, never its content)
        line(False, "check stopped", getattr(e, "code", None) or type(e).__name__)
    what = f"sealed (and opened with your {'password' if password else 'recovery code'})" if ck is not None else "sealed"
    print(f"checked {checked} of {total} stored objects the API lists: "
          + (f"each is {what}, or a clear object of the contract's shape" if not bad and checked == total and total
             else f"{bad} PROBLEM(S)" if bad else "NOT ALL CHECKED"))
    print("not covered: objects the API leaves out of its list, older versions of an object, the storage's own rules")
    return 0 if not bad and checked == total and total else 1


def checked_one(o, user, job, ck, crypt, wrapped, line):
    """Download one listed object from the storage and check it. -> True when it was checked (ok or not)."""
    area, name, size, url = o.get("area"), o.get("name"), o.get("size"), o.get("url")
    label = f"{area}/{name}"[:120]
    if area not in ("in", "ch", "u") or not isinstance(name, str) or not name or name.startswith("/") \
            or ".." in name.split("/") or not isinstance(url, str):
        line(False, label, "not an object name of this project, or no link")
        return False
    key = f"u/{user}/{name}" if area == "u" else f"{area}/{user}/{job}/{name}"
    if not urllib.parse.unquote(urllib.parse.urlsplit(url).path).endswith("/" + key):
        line(False, label, "its link points to another object than the one listed")
        return True
    try:
        blob = download(url)
    except (Fail, OSError) as e:
        line(False, label, str(e) if isinstance(e, Fail) else type(e).__name__)
        return True
    if isinstance(size, int) and len(blob) != size:
        line(False, label, f"{len(blob)} bytes downloaded, the list says {size}")
        return True
    if clear_kind(area, name):
        try:
            obj = json.loads(blob.decode("utf-8"))
        except (UnicodeDecodeError, ValueError):
            line(False, label, "a clear object that is not JSON")
            return True
        why = clear_problem(area, name, obj)
        if not why and area == "ch" and name == "key.json" and obj != wrapped:
            why = "differs from the project key the API answers with"
        line(not why, label, why or f"clear by the contract, {len(blob)} bytes, holds only what the contract names")
        return True
    why = sealed_shape(blob)
    if why:
        line(False, label, why)
        return True
    if ck is None:
        line(True, label, f"sealed, {len(blob)} bytes")
        return True
    try:
        plain = crypt.decrypt_bytes(ck, blob, job, name)
    except crypt.CryptError as e:
        line(False, label, f"sealed, but does not open ({e.code})")
        return True
    line(True, label, f"sealed ({len(blob)} bytes); opens to {kind_of(plain)} of {len(plain)} bytes")
    return True


if __name__ == "__main__":
    sys.exit(main())
