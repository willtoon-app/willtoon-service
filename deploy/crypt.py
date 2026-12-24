# SPDX-License-Identifier: AGPL-3.0-only
"""Willtoon's encryption formats, the GPU side (deploy/PRIVACY_DESIGN.md §2-3; exact bytes in docs/CRYPTO_FORMAT.md; the
page's twin is web/crypto.js; tests/vectors/crypto_v1.json proves both write the same bytes).

Holds: the chunked file format (bytes <-> bytes, file -> file, streaming), encrypted JSON objects, the pipeline key pair,
sealing and opening a task envelope. It never holds the account key: the AK formats (key box, wrapped project key, titles,
recovery code) exist only in the page (and, to check the vectors, in tests/test_crypt.py).
Only AES-256-GCM, HKDF-SHA-256 and ECDH P-256 from the `cryptography` package; random bytes from os.urandom.
Every failure raises CryptError(code) with a message without content (no names, no text): nothing returns or leaves
behind part of a plaintext. No plaintext file is written except at the path the caller names (deleted again on failure).
"""
import base64
import hashlib
import hmac
import io
import json
import os
import re
import struct
import time

from cryptography.exceptions import InvalidTag
from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric import ec
from cryptography.hazmat.primitives.ciphers.aead import AESGCM
from cryptography.hazmat.primitives.kdf.hkdf import HKDF

VERSION = 1
MAGIC = b"WTN1"
SALT, NONCE, TAG = 16, 12, 16
HEADER = len(MAGIC) + SALT            # 20
CHUNK = 1 << 20                       # plaintext bytes per chunk
MAX_CHUNKS = 1 << 32
FIELD_MAX = 1024                      # bytes of one additional-data field (job, name, user, action, kid)
TASK_MAX = 1 << 20                    # plaintext bytes of a task envelope
TASK_MAX_AGE = 600                    # seconds: an envelope older than this is refused
TASK_SKEW = 60                        # seconds an envelope may be ahead of this clock
INFO_FILE = b"willtoon file v1"
INFO_TASK = b"willtoon task v1"
INFO_NAMES = b"willtoon hist names v1"

_rand = os.urandom                    # tests swap these two to make the fixed vectors


def _new_ec_key():
    return ec.generate_private_key(ec.SECP256R1())


class CryptError(Exception):
    """code: bad_args | bad_format | truncated | auth | too_large | unknown_key | wrong_context | expired | future."""

    def __init__(self, code, msg=""):
        super().__init__(f"{code}: {msg}" if msg else code)
        self.code = code


# ---------------------------------------------------------------- bytes
def _field(s, what):
    """A length-prefixed UTF-8 field of the additional data ("a|b" + "c" can never equal "a" + "b|c")."""
    if not isinstance(s, str) or not s:
        raise CryptError("bad_args", what + " missing")
    try:
        b = s.encode("utf-8")
    except UnicodeEncodeError:
        raise CryptError("bad_args", what + " not valid Unicode") from None
    if len(b) > FIELD_MAX:
        raise CryptError("bad_args", what + " too long")
    return struct.pack(">I", len(b)) + b


def b64e(b):
    return base64.urlsafe_b64encode(b).rstrip(b"=").decode("ascii")


def b64d(s, what="base64"):
    """base64url without padding; only the one canonical spelling is accepted."""
    if not isinstance(s, str) or not re.fullmatch(r"[A-Za-z0-9_-]*", s) or len(s) % 4 == 1:
        raise CryptError("bad_format", what)
    b = base64.urlsafe_b64decode(s + "=" * (-len(s) % 4))
    if b64e(b) != s:
        raise CryptError("bad_format", what)
    return b


def _need_ck(ck):
    if not isinstance(ck, (bytes, bytearray)) or len(ck) != 32:
        raise CryptError("bad_args", "project key must be 32 bytes")
    return bytes(ck)


def _hkdf(ikm, salt, info):
    return HKDF(algorithm=hashes.SHA256(), length=32, salt=salt, info=info).derive(ikm)


# ---------------------------------------------------------------- files: "WTN1" · salt · chunks
def file_key(ck, salt):
    """The per-file AES-256-GCM key: HKDF-SHA-256(CK, salt = the file's 16 bytes, info = "willtoon file v1")."""
    return _hkdf(_need_ck(ck), salt, INFO_FILE)


def names_key(ck):
    """The key that names a page history's kept file contents (transapp/history.py _blob: HMAC-SHA-256 of the page's
    name, a zero byte and the content's SHA-256 under it): HKDF-SHA-256(CK, no salt, info = "willtoon hist names v1").
    The store sees the names only; without the CK it can neither tell what a content is nor match it with the same
    content on another page or in another project."""
    return _hkdf(_need_ck(ck), b"", INFO_NAMES)


def _nonce(i, last):
    return i.to_bytes(11, "big") + (b"\x01" if last else b"\x00")


def _ad(ad0, i, last):
    return ad0 + struct.pack(">QB", i, 1 if last else 0)


def _read_chunks(f):
    """(plaintext, is_last) pieces of CHUNK bytes; an empty input gives one empty last piece."""
    cur = f.read(CHUNK)
    while True:
        nxt = f.read(CHUNK) if len(cur) == CHUNK else b""
        yield cur, not nxt
        if not nxt:
            return
        cur = nxt


def _encrypt_stream(ck, f, write, job, name, progress=None, total=None):
    ck = _need_ck(ck)
    tail = _field(job, "job") + _field(name, "name")
    salt = _rand(SALT)
    aes, ad0 = AESGCM(file_key(ck, salt)), MAGIC + salt + tail
    write(MAGIC + salt)
    done = 0
    for i, (pt, last) in enumerate(_read_chunks(f)):
        if i >= MAX_CHUNKS:
            raise CryptError("too_large", "file too large")
        write(aes.encrypt(_nonce(i, last), pt, _ad(ad0, i, last)))
        done += len(pt)
        if progress:
            progress(done, total)


def _decrypt_stream(ck, f, size, write, job, name, progress=None):
    ck = _need_ck(ck)
    tail = _field(job, "job") + _field(name, "name")
    if size < len(MAGIC):
        raise CryptError("truncated", "shorter than the header")
    head = f.read(HEADER)
    if head[:4] != MAGIC:
        raise CryptError("bad_format", "not a WTN1 file")
    if size < HEADER + TAG:
        raise CryptError("truncated", "no final chunk")
    salt, body, full = head[4:HEADER], size - HEADER, CHUNK + TAG
    n = -(-body // full)
    last_len = body - (n - 1) * full
    if last_len < TAG:
        raise CryptError("truncated", "last chunk shorter than its tag")
    if n > MAX_CHUNKS:
        raise CryptError("too_large", "file too large")
    aes, ad0 = AESGCM(file_key(ck, salt)), MAGIC + salt + tail
    for i in range(n):
        last = i == n - 1
        want = last_len if last else full
        ct = f.read(want)
        if len(ct) != want:
            raise CryptError("truncated", "file shorter than its size")
        try:
            pt = aes.decrypt(_nonce(i, last), ct, _ad(ad0, i, last))
        except InvalidTag:
            raise CryptError("auth", "does not open (wrong key, wrong context or changed bytes)") from None
        write(pt)
        if progress:
            progress(HEADER + i * full + want, size)
    if f.read(1):
        raise CryptError("bad_format", "file longer than its size")


def encrypt_bytes(ck, data, job, name):
    """Plaintext bytes -> a WTN1 file as bytes. job = the project id, name = the object's name inside the project."""
    out = []
    _encrypt_stream(ck, io.BytesIO(bytes(data)), out.append, job, name)
    return b"".join(out)


def decrypt_bytes(ck, blob, job, name):
    """A WTN1 file as bytes -> the plaintext; raises CryptError on any change, cut or wrong key / job / name."""
    out = []
    _decrypt_stream(ck, io.BytesIO(blob), len(blob), out.append, job, name)
    return b"".join(out)


def _to_path(src, dst, run):
    """Write dst; on any failure remove what was written and raise (no half file keeps the caller's name)."""
    try:
        with open(src, "rb") as f, open(dst, "wb") as g:
            run(f, g)
    except BaseException:
        try:
            os.remove(dst)
        except OSError:
            pass
        raise


def encrypt_file(ck, src, dst, job, name, progress=None):
    """Plaintext file -> WTN1 file, 1 MiB at a time. progress(done_bytes, total_bytes) after each chunk."""
    total = os.path.getsize(src)
    _to_path(src, dst, lambda f, g: _encrypt_stream(ck, f, g.write, job, name, progress, total))


def decrypt_file(ck, src, dst, job, name, progress=None):
    """WTN1 file -> plaintext file at dst (the only plaintext path written), 1 MiB at a time; dst removed on failure."""
    size = os.path.getsize(src)
    _to_path(src, dst, lambda f, g: _decrypt_stream(ck, f, size, g.write, job, name, progress))


def encrypt_json(ck, obj, job, name):
    """A JSON object (manifest, detail) -> WTN1 bytes of its UTF-8 JSON text."""
    return encrypt_bytes(ck, json.dumps(obj, ensure_ascii=False, separators=(",", ":"), allow_nan=False).encode("utf-8"), job, name)


def decrypt_json(ck, blob, job, name):
    pt = decrypt_bytes(ck, blob, job, name)
    try:
        return json.loads(pt.decode("utf-8"))
    except (UnicodeDecodeError, ValueError):
        raise CryptError("bad_format", "not JSON") from None


# ---------------------------------------------------------------- the pipeline key pair
def _raw_pub(pub):
    return pub.public_bytes(serialization.Encoding.X962, serialization.PublicFormat.UncompressedPoint)


def key_id(raw_pub):
    """The first 8 bytes of SHA-256(the uncompressed public point), as 16 hex letters."""
    return hashlib.sha256(raw_pub).hexdigest()[:16]


def _load_private(pem):
    if isinstance(pem, ec.EllipticCurvePrivateKey):
        k = pem
    else:
        try:
            k = serialization.load_pem_private_key(pem.encode("ascii") if isinstance(pem, str) else pem, password=None)
        except (ValueError, TypeError):
            raise CryptError("bad_args", "pipeline private key is not a PEM key") from None
    if not isinstance(k, ec.EllipticCurvePrivateKey) or k.curve.name != "secp256r1":
        raise CryptError("bad_args", "pipeline private key must be P-256")
    return k


def public_info(private_pem):
    """{"kid", "pub"} for info.json / the page: pub = base64url of the 65-byte uncompressed point."""
    raw = _raw_pub(_load_private(private_pem).public_key())
    return {"kid": key_id(raw), "pub": b64e(raw)}


def make_pipeline_keys():
    """A new pipeline key pair: (private key as PKCS#8 PEM text for the secret store, public_info dict)."""
    k = ec.generate_private_key(ec.SECP256R1())
    pem = k.private_bytes(serialization.Encoding.PEM, serialization.PrivateFormat.PKCS8,
                          serialization.NoEncryption()).decode("ascii")
    return pem, public_info(pem)


# ---------------------------------------------------------------- the task envelope
def _task_ad(kid, user, job, action, t):
    return b"WTT1" + _field(kid, "kid") + _field(user, "user") + _field(job, "job") + _field(action, "action") + struct.pack(">Q", t)


def _task_key(z, epk, pub):
    return _hkdf(z, b"", INFO_TASK + epk + pub)


class Task:
    """An opened envelope. repr() never shows the key or the private fields (safe in a log line by mistake)."""
    __slots__ = ("ck", "user", "job", "action", "t", "fields")

    def __init__(self, ck, user, job, action, t, fields):
        self.ck, self.user, self.job, self.action, self.t, self.fields = ck, user, job, action, t, fields

    def __repr__(self):
        return f"Task(job={self.job!r}, action={self.action!r}, t={self.t}, ck=<hidden>, fields=<{len(self.fields)} hidden>)"


def seal_task(public, ck, user, job, action, fields=None, t=None):
    """What the page's WTCrypto.sealTask makes (for tests and a stand; the hosted page seals in the browser)."""
    if not isinstance(public, dict):
        raise CryptError("bad_format", "pipeline key")
    pub = b64d(public.get("pub"), "pipeline key")
    if len(pub) != 65 or pub[0] != 4 or key_id(pub) != public.get("kid"):
        raise CryptError("bad_format", "pipeline key")
    try:
        peer = ec.EllipticCurvePublicKey.from_encoded_point(ec.SECP256R1(), pub)
    except ValueError:
        raise CryptError("bad_format", "pipeline key is not on P-256") from None
    fields = {} if fields is None else fields
    if not isinstance(fields, dict):
        raise CryptError("bad_args", "fields must be a dict")
    t = int(time.time()) if t is None else t
    if not isinstance(t, int) or isinstance(t, bool) or not 0 <= t < 1 << 53:
        raise CryptError("bad_args", "t")
    ad = _task_ad(public["kid"], user, job, action, t)
    pt = json.dumps({"ck": b64e(_need_ck(ck)), "job": job, "action": action, "fields": fields},
                    ensure_ascii=False, separators=(",", ":"), allow_nan=False).encode("utf-8")
    if len(pt) > TASK_MAX:
        raise CryptError("too_large", "task over 1 MiB")
    eph = _new_ec_key()
    epk = _raw_pub(eph.public_key())
    key = _task_key(eph.exchange(ec.ECDH(), peer), epk, pub)
    nonce = _rand(NONCE)
    ct = AESGCM(key).encrypt(nonce, pt, ad)
    return {"v": 1, "kid": public["kid"], "user": user, "job": job, "action": action, "t": t,
            "epk": b64e(epk), "nonce": b64e(nonce), "ct": b64e(ct)}


def open_task(envelope, private_keys, *, user, job, action, now=None, max_age=TASK_MAX_AGE):
    """Open a task envelope with the pipeline's private key(s) (PEM text, or a list during a key change).
    user / job / action: what the Worker's task message says this task is; the envelope must match all three, be at most
    max_age seconds old and at most TASK_SKEW ahead of `now` (default: this clock). Returns a Task; raises CryptError."""
    env = envelope
    if isinstance(env, (str, bytes, bytearray)):
        try:
            env = json.loads(env)
        except ValueError:
            raise CryptError("bad_format", "envelope is not JSON") from None
    if not isinstance(env, dict) or env.get("v") != 1:
        raise CryptError("bad_format", "not a v1 envelope")
    for k in ("kid", "user", "job", "action", "epk", "nonce", "ct"):
        if not isinstance(env.get(k), str):
            raise CryptError("bad_format", "envelope field " + k)
    t = env.get("t")
    if not isinstance(t, int) or isinstance(t, bool) or not 0 <= t < 1 << 53:
        raise CryptError("bad_format", "envelope time")
    keys = private_keys if isinstance(private_keys, (list, tuple)) else [private_keys]
    found = None
    for pem in keys:
        k = _load_private(pem)
        raw = _raw_pub(k.public_key())
        if hmac.compare_digest(key_id(raw).encode(), env["kid"].encode("utf-8", "replace")):
            found = (k, raw)
    if not found:
        raise CryptError("unknown_key", "sealed to a key this job does not hold")
    for got, want, what in ((env["user"], user, "user"), (env["job"], job, "job"), (env["action"], action, "action")):
        _field(want, what)
        if not hmac.compare_digest(got.encode("utf-8", "replace"), want.encode("utf-8")):
            raise CryptError("wrong_context", "envelope is for another " + what)
    now = int(time.time()) if now is None else now
    if t < now - max_age:
        raise CryptError("expired", "envelope too old")
    if t > now + TASK_SKEW:
        raise CryptError("future", "envelope from the future")
    epk, nonce, ct = b64d(env["epk"], "epk"), b64d(env["nonce"], "nonce"), b64d(env["ct"], "ct")
    if len(nonce) != NONCE or not TAG <= len(ct) <= TASK_MAX + TAG or len(epk) != 65 or epk[0] != 4:
        raise CryptError("bad_format", "envelope lengths")
    try:
        peer = ec.EllipticCurvePublicKey.from_encoded_point(ec.SECP256R1(), epk)
    except ValueError:
        raise CryptError("bad_format", "one-time key is not on P-256") from None
    priv, pub = found
    key = _task_key(priv.exchange(ec.ECDH(), peer), epk, pub)
    try:
        pt = AESGCM(key).decrypt(nonce, ct, _task_ad(env["kid"], user, job, action, t))
    except InvalidTag:
        raise CryptError("auth", "envelope does not open") from None
    try:
        body = json.loads(pt.decode("utf-8"))
    except (UnicodeDecodeError, ValueError):
        raise CryptError("bad_format", "envelope content") from None
    if not isinstance(body, dict) or body.get("job") != job or body.get("action") != action \
            or not isinstance(body.get("fields"), dict):
        raise CryptError("wrong_context", "envelope content does not match its label")
    ck = b64d(body.get("ck"), "ck")
    if len(ck) != 32:
        raise CryptError("bad_format", "project key length")
    return Task(ck, user, job, action, t, body["fields"])
