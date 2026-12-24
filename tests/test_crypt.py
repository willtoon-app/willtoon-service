# SPDX-License-Identifier: AGPL-3.0-only
"""deploy/crypt.py and the formats of docs/CRYPTO_FORMAT.md: round trips, the vectors of tests/vectors/crypto_v1.json both
ways (section "py" made here, section "js" made by web/crypto.js: each side re-makes the other's bytes from the same fixed
keys and opens them), and every tamper case failing closed. The account-key formats (recovery code, key box, wrapped
project key, titles) are only in the page; this file holds a second, independent implementation of them to check the
page's vectors (the GPU module must never hold the account key). Made-up texts only. No GPU, no network.
Usage: <python> tests/test_crypt.py              run the checks
       <python> tests/test_crypt.py --write-vectors   (re)write the fixed inputs and section "py" (then: node tests/ui_crypto.js --write-vectors)"""
import hashlib
import json
import os
import sys
import time
import unicodedata

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..")))
from cryptography.exceptions import InvalidTag  # noqa: E402
from cryptography.hazmat.primitives import hashes, serialization  # noqa: E402
from cryptography.hazmat.primitives.asymmetric import ec  # noqa: E402
from cryptography.hazmat.primitives.ciphers.aead import AESGCM  # noqa: E402
from cryptography.hazmat.primitives.kdf.hkdf import HKDF  # noqa: E402
from cryptography.hazmat.primitives.kdf.pbkdf2 import PBKDF2HMAC  # noqa: E402

from deploy import crypt  # noqa: E402
from deploy.crypt import CHUNK, CryptError, b64d, b64e  # noqa: E402
from tests.fake_llm import Check, tmp_root  # noqa: E402

VECTORS = os.path.join(os.path.dirname(os.path.abspath(__file__)), "vectors", "crypto_v1.json")
check = Check()


# ---------------------------------------------------------------- helpers
def pattern(n):
    """The vectors' plaintext of n bytes: byte k = (k * 131 + 17) mod 251."""
    period = bytes((k * 131 + 17) % 251 for k in range(251))
    return (period * (n // 251 + 1))[:n]


def fx(label, n):
    """Fixed bytes for the vectors: SHA-256 of a label, as long as needed."""
    out, c = b"", 0
    while len(out) < n:
        out += hashlib.sha256(f"willtoon vector {label} {c}".encode()).digest()
        c += 1
    return out[:n]


P256_N = 0xFFFFFFFF00000000FFFFFFFFFFFFFFFFBCE6FAADA7179E84F3B9CAC2FC632551


def fixed_ec(label):
    return ec.derive_private_key(int.from_bytes(fx(label, 32), "big") % (P256_N - 1) + 1, ec.SECP256R1())


def jwk_of(k):
    n = k.private_numbers()
    return {"kty": "EC", "crv": "P-256", "d": b64e(n.private_value.to_bytes(32, "big")),
            "x": b64e(n.public_numbers.x.to_bytes(32, "big")), "y": b64e(n.public_numbers.y.to_bytes(32, "big"))}


def with_fixed(fn, *rand, eph=None):
    """Run fn with crypt's random bytes taken in order from `rand` (and the one-time EC key = eph)."""
    q = list(rand)

    def feed(n):
        b = q.pop(0)
        assert len(b) == n, (len(b), n)
        return b
    old = crypt._rand, crypt._new_ec_key
    crypt._rand = feed
    if eph is not None:
        crypt._new_ec_key = lambda: eph
    try:
        out = fn()
    finally:
        crypt._rand, crypt._new_ec_key = old
    assert not q, "unused fixed bytes"
    return out


def raises(fn, code):
    """True if fn() raises CryptError with this code (and returns nothing)."""
    try:
        fn()
    except CryptError as e:
        return e.code == code
    return False


def code_of_err(fn):
    try:
        fn()
    except CryptError as e:
        return e.code
    return None


# ---------------------------------------------------------------- the account-key formats, second implementation
B32 = "0123456789ABCDEFGHJKMNPQRSTVWXYZ"
GEN = [0x3b6a57b2, 0x26508e6d, 0x1ea119fa, 0x3d4233dd, 0x2a1462b3]
BCH_CONST = 0x2bc830a3


def polymod(vals):
    c = 1
    for v in vals:
        top = c >> 25
        c = ((c & 0x1ffffff) << 5) ^ v
        for i in range(5):
            if (top >> i) & 1:
                c ^= GEN[i]
    return c


def code_of(ak):
    bits = int.from_bytes(ak, "big") << 4                       # 256 bits + 4 zero bits = 52 letters
    vals = [28, 1] + [(bits >> (5 * (51 - i))) & 31 for i in range(52)]
    pm = polymod(vals + [0] * 6) ^ BCH_CONST
    vals += [(pm >> (5 * (5 - i))) & 31 for i in range(6)]
    s = "".join(B32[v] for v in vals)
    return "-".join(s[i:i + 4] for i in range(0, 60, 4))


def code_bytes(text):
    s = unicodedata.normalize("NFKC", text).upper()
    s = "".join(c for c in s if not (c.isspace() or c in "-‐‑‒–—―ー"))
    s = s.replace("O", "0").replace("I", "1").replace("L", "1")
    if len(s) != 60 or any(c not in B32 for c in s):
        raise CryptError("bad_code", "shape")
    v = [B32.index(c) for c in s]
    if v[:2] != [28, 1] or polymod(v) != BCH_CONST:
        raise CryptError("bad_code", "check")
    n = 0
    for x in v[2:54]:
        n = (n << 5) | x
    if n & 15:
        raise CryptError("bad_code", "padding")
    return (n >> 4).to_bytes(32, "big")


def hk(ikm, info, n=32, salt=b""):
    return HKDF(algorithm=hashes.SHA256(), length=n, salt=salt, info=info).derive(ikm)


def ak_id(ak):
    return hk(ak, b"willtoon account id v1", 8).hex()


def lp(s):
    b = s.encode("utf-8")
    return len(b).to_bytes(4, "big") + b


def wrap_ck(ak, ck, user, job, nonce):
    ct = AESGCM(hk(ak, b"willtoon wrap v1")).encrypt(nonce, ck, b"WTK1" + lp(user) + lp(job))
    return {"v": 1, "id": ak_id(ak), "nonce": b64e(nonce), "ct": b64e(ct)}


def unwrap_ck(ak, w, user, job):
    try:
        return AESGCM(hk(ak, b"willtoon wrap v1")).decrypt(b64d(w["nonce"]), b64d(w["ct"]), b"WTK1" + lp(user) + lp(job))
    except InvalidTag:
        raise CryptError("auth") from None


def enc_text(ak, text, user, ctx, nonce):
    ct = AESGCM(hk(ak, b"willtoon text v1")).encrypt(nonce, text.encode("utf-8"), b"WTS1" + lp(user) + lp(ctx))
    return b64e(b"\x01" + nonce + ct)


def dec_text(ak, s, user, ctx):
    b = b64d(s)
    if b[0] != 1:
        raise CryptError("bad_format")
    try:
        return AESGCM(hk(ak, b"willtoon text v1")).decrypt(b[1:13], b[13:], b"WTS1" + lp(user) + lp(ctx)).decode("utf-8")
    except InvalidTag:
        raise CryptError("auth") from None


def pass_key(passphrase, salt, it):
    return PBKDF2HMAC(algorithm=hashes.SHA256(), length=32, salt=salt, iterations=it).derive(
        unicodedata.normalize("NFC", passphrase).encode("utf-8"))


def box_ad(it, salt, kid, user):
    return b"WTB1" + it.to_bytes(4, "big") + salt + lp(kid) + lp(user)


def seal_box(ak, passphrase, user, it, salt, nonce):
    kid = ak_id(ak)
    ct = AESGCM(pass_key(passphrase, salt, it)).encrypt(nonce, ak, box_ad(it, salt, kid, user))
    return {"v": 1, "kdf": "pbkdf2-sha256", "iter": it, "salt": b64e(salt), "nonce": b64e(nonce), "id": kid, "ct": b64e(ct)}


def open_box(box, passphrase, user, min_iter=600000):
    if box.get("v") != 1 or box.get("kdf") != "pbkdf2-sha256":
        raise CryptError("bad_format")
    if not isinstance(box.get("iter"), int) or not min_iter <= box["iter"] <= 10_000_000:
        raise CryptError("bad_params")
    salt = b64d(box["salt"])
    try:
        ak = AESGCM(pass_key(passphrase, salt, box["iter"])).decrypt(b64d(box["nonce"]), b64d(box["ct"]),
                                                                    box_ad(box["iter"], salt, box["id"], user))
    except InvalidTag:
        raise CryptError("auth") from None
    if ak_id(ak) != box["id"]:
        raise CryptError("auth")
    return ak


# ---------------------------------------------------------------- the vectors
FILE_LENS = [0, 1, CHUNK, CHUNK + 1, 2 * CHUNK + 4321]
SMALL = 4096          # ciphertexts up to this size are stored whole; bigger ones by length + SHA-256
TEXTS = [("title:ko", "몰래 읽는 고양이 탐정 제3화"), ("title:ja", "月夜の郵便配達人 第七話")]
JSON_PLAIN = '{"pages":["f001","f002"],"names":["표지.png","001.jpg"],"title":"見本の章","n":2}'
FIELDS = {"src": "ko", "dst": "ja", "edits": [{"page": 3, "line": 2, "text": "새 대사입니다"}]}


def inputs(sec):
    pipe = fixed_ec(sec + " pipeline")
    pem = pipe.private_bytes(serialization.Encoding.PEM, serialization.PrivateFormat.PKCS8,
                             serialization.NoEncryption()).decode("ascii")
    return {
        "keys": {"ak": fx(sec + " ak", 32).hex(), "ck": fx(sec + " ck", 32).hex(), "user": f"user-{sec}-0001",
                 "job": f"j-{sec}-20261124-a1", "pipeline_pem": pem, "pipeline": crypt.public_info(pem),
                 "eph_jwk": jwk_of(fixed_ec(sec + " eph"))},
        "recovery": {},
        "keybox": {"passphrase": "correct horse 배터리 ステープル", "iter": 600000,
                   "salt": fx(sec + " box salt", 16).hex(), "nonce": fx(sec + " box nonce", 12).hex()},
        "chapter_key": {"nonce": fx(sec + " wrap nonce", 12).hex()},
        "texts": [{"ctx": c, "text": t, "nonce": fx(sec + " text nonce " + c, 12).hex()} for c, t in TEXTS],
        "files": [{"name": f"f{i + 1:03d}", "salt": fx(f"{sec} file salt {n}", 16).hex(), "len": n} for i, n in enumerate(FILE_LENS)],
        "json": {"name": "manifest", "salt": fx(sec + " json salt", 16).hex(), "plain": JSON_PLAIN},
        "task": {"action": "edit", "t": 1795000000, "fields": FIELDS, "nonce": fx(sec + " task nonce", 12).hex()},
    }


def eph_of(keys):
    return ec.derive_private_key(int.from_bytes(b64d(keys["eph_jwk"]["d"]), "big"), ec.SECP256R1())


def make_outputs(s):
    """Fill one section's outputs with this side's code (Python)."""
    k = s["keys"]
    ak, ck, user, job = bytes.fromhex(k["ak"]), bytes.fromhex(k["ck"]), k["user"], k["job"]
    s["recovery"] = {"code": code_of(ak), "id": ak_id(ak)}
    b = s["keybox"]
    b["box"] = seal_box(ak, b["passphrase"], user, b["iter"], bytes.fromhex(b["salt"]), bytes.fromhex(b["nonce"]))
    s["chapter_key"]["wrapped"] = wrap_ck(ak, ck, user, job, bytes.fromhex(s["chapter_key"]["nonce"]))
    for t in s["texts"]:
        t["enc"] = enc_text(ak, t["text"], user, t["ctx"], bytes.fromhex(t["nonce"]))
    for f in s["files"]:
        c = with_fixed(lambda: crypt.encrypt_bytes(ck, pattern(f["len"]), job, f["name"]), bytes.fromhex(f["salt"]))
        f.update({"cipher_len": len(c), "cipher_sha256": hashlib.sha256(c).hexdigest()})
        if len(c) <= SMALL:
            f["cipher"] = b64e(c)
    j = s["json"]
    j["cipher"] = b64e(with_fixed(lambda: crypt.encrypt_bytes(ck, j["plain"].encode(), job, j["name"]), bytes.fromhex(j["salt"])))
    t = s["task"]
    t["envelope"] = with_fixed(lambda: crypt.seal_task(k["pipeline"], ck, user, job, t["action"], t["fields"], t["t"]),
                               bytes.fromhex(t["nonce"]), eph=eph_of(k))


def write_vectors():
    old = {}
    if os.path.isfile(VECTORS):
        with open(VECTORS, encoding="utf-8") as fh:
            old = json.load(fh)
    py, js = inputs("py"), inputs("js")
    make_outputs(py)
    keep = old.get("sections", {}).get("js")
    if keep and keep.get("keys") == js["keys"]:
        js = keep                       # the page's outputs for the same fixed inputs stay
    doc = {"about": "Willtoon crypto format v1 test vectors (docs/CRYPTO_FORMAT.md). Fixed test keys: never used anywhere else.",
           "pattern": "plaintext of a file vector of length n: byte k = (k * 131 + 17) mod 251",
           "small": f"ciphertexts up to {SMALL} bytes are stored whole (cipher, base64url); longer ones as cipher_len + cipher_sha256",
           "sections": {"py": dict(py, made_by="deploy/crypt.py + tests/test_crypt.py"), "js": dict(js, made_by="web/crypto.js")}}
    os.makedirs(os.path.dirname(VECTORS), exist_ok=True)
    with open(VECTORS, "w", encoding="utf-8") as fh:
        json.dump(doc, fh, ensure_ascii=False, indent=1)
        fh.write("\n")
    print("wrote", VECTORS)


def check_section(name, s):
    """Re-make every output of a section from its fixed inputs (same bytes?) and open the stored outputs."""
    k = s["keys"]
    if "box" not in s.get("keybox", {}) or "envelope" not in s.get("task", {}):
        check(False, f"vectors {name}: outputs missing (run the writers)")
        return
    ak, ck, user, job = bytes.fromhex(k["ak"]), bytes.fromhex(k["ck"]), k["user"], k["job"]
    check(crypt.public_info(k["pipeline_pem"]) == k["pipeline"], f"vectors {name}: pipeline key id and public point")
    r = s["recovery"]
    check(code_of(ak) == r["code"] and code_bytes(r["code"]) == ak and ak_id(ak) == r["id"], f"vectors {name}: recovery code both ways")
    b = s["keybox"]
    check(seal_box(ak, b["passphrase"], user, b["iter"], bytes.fromhex(b["salt"]), bytes.fromhex(b["nonce"])) == b["box"]
          and open_box(b["box"], b["passphrase"], user) == ak, f"vectors {name}: key box (600 000 rounds) same bytes, opens")
    w = s["chapter_key"]
    check(wrap_ck(ak, ck, user, job, bytes.fromhex(w["nonce"])) == w["wrapped"] and unwrap_ck(ak, w["wrapped"], user, job) == ck,
          f"vectors {name}: wrapped project key same bytes, opens")
    for t in s["texts"]:
        check(enc_text(ak, t["text"], user, t["ctx"], bytes.fromhex(t["nonce"])) == t["enc"]
              and dec_text(ak, t["enc"], user, t["ctx"]) == t["text"], f"vectors {name}: title {t['ctx']} same bytes, opens")
    for f in s["files"]:
        c = with_fixed(lambda: crypt.encrypt_bytes(ck, pattern(f["len"]), job, f["name"]), bytes.fromhex(f["salt"]))
        same = len(c) == f["cipher_len"] and hashlib.sha256(c).hexdigest() == f["cipher_sha256"]
        if "cipher" in f:
            same = same and b64d(f["cipher"]) == c
        stored = b64d(f["cipher"]) if "cipher" in f else c        # c is proven byte-equal to the other side's file
        check(same and crypt.decrypt_bytes(ck, stored, job, f["name"]) == pattern(f["len"]),
              f"vectors {name}: file of {f['len']} bytes ({f['cipher_len']} encrypted) same bytes, opens")
    j = s["json"]
    c = with_fixed(lambda: crypt.encrypt_bytes(ck, j["plain"].encode(), job, j["name"]), bytes.fromhex(j["salt"]))
    check(c == b64d(j["cipher"]) and crypt.decrypt_json(ck, b64d(j["cipher"]), job, j["name"]) == json.loads(j["plain"]),
          f"vectors {name}: JSON object (Korean and Japanese names) same bytes, opens")
    t = s["task"]
    env = with_fixed(lambda: crypt.seal_task(k["pipeline"], ck, user, job, t["action"], t["fields"], t["t"]),
                     bytes.fromhex(t["nonce"]), eph=eph_of(k))
    task = crypt.open_task(t["envelope"], k["pipeline_pem"], user=user, job=job, action=t["action"], now=t["t"] + 5)
    check(env == t["envelope"] and task.ck == ck and task.fields == t["fields"] and task.t == t["t"],
          f"vectors {name}: task envelope same bytes, opens with the pipeline key")


def file_tampers(ck, job, name, data, blob, other):
    """(label, bytes, expected code) for a 3-chunk file `blob`; `other` = the same plaintext encrypted again."""
    H, full = crypt.HEADER, CHUNK + crypt.TAG
    c = [blob[H:H + full], blob[H + full:H + 2 * full], blob[H + 2 * full:]]
    oc = [other[H:H + full], other[H + full:H + 2 * full], other[H + 2 * full:]]
    head = blob[:H]

    def flip(i):
        b = bytearray(blob)
        b[i] ^= 0x01
        return bytes(b)
    return [
        ("a bit flipped in the magic", flip(0), "bad_format"),
        ("a bit flipped in the salt", flip(7), "auth"),
        ("a bit flipped in chunk 0", flip(H + 100), "auth"),
        ("a bit flipped in chunk 1's tag", flip(H + 2 * full - 1), "auth"),
        ("a bit flipped in the last chunk", flip(H + 2 * full + 5), "auth"),
        ("a bit flipped in the last byte", flip(len(blob) - 1), "auth"),
        ("chunk 0 dropped", head + c[1] + c[2], "auth"),
        ("the middle chunk dropped", head + c[0] + c[2], "auth"),
        ("the last chunk dropped (cut at a chunk boundary)", head + c[0] + c[1], "auth"),
        ("a chunk doubled", head + c[0] + c[1] + c[1] + c[2], "auth"),
        ("two chunks swapped", head + c[1] + c[0] + c[2], "auth"),
        ("a chunk from another file of the same project", head + oc[0] + c[1] + c[2], "auth"),
        ("the header of another file", other[:H] + c[0] + c[1] + c[2], "auth"),
        ("one byte cut from the end", blob[:-1], "auth"),
        ("cut inside the last chunk's tag room", head + c[0] + c[1] + c[2][:5], "truncated"),
        ("cut to 30 bytes", blob[:30], "truncated"),
        ("cut to the header", blob[:H], "truncated"),
        ("cut to 3 bytes", blob[:3], "truncated"),
        ("empty", b"", "truncated"),
        ("one byte appended", blob + b"\x00", "auth"),
        ("an empty last chunk appended", blob + b"\x00" * 16, "auth"),
    ]


def main():
    if "--write-vectors" in sys.argv:
        write_vectors()
        return
    root = tmp_root("crypt_")
    ck, ck2 = os.urandom(32), os.urandom(32)
    job, user = "j-test-0001", "user-test"

    # ---- round trips: every size class, bytes and files, JSON
    for n in FILE_LENS:
        data = os.urandom(n) if n < 4 * CHUNK else pattern(n)
        blob = crypt.encrypt_bytes(ck, data, job, "f001")
        nchunks = max(1, -(-n // CHUNK))
        check(len(blob) == crypt.HEADER + n + crypt.TAG * nchunks and blob[:4] == b"WTN1"
              and crypt.decrypt_bytes(ck, blob, job, "f001") == data, f"round trip {n} bytes = {nchunks} chunk(s), size header + n + 16 per chunk")
    data = os.urandom(2 * CHUNK + 999)
    src, enc, dec = os.path.join(root, "plain.bin"), os.path.join(root, "f002.enc"), os.path.join(root, "f002.out")
    with open(src, "wb") as fh:
        fh.write(data)
    seen = []
    crypt.encrypt_file(ck, src, enc, job, "f002", progress=lambda d, t: seen.append((d, t)))
    crypt.decrypt_file(ck, enc, dec, job, "f002")
    with open(dec, "rb") as fh:
        check(fh.read() == data, "file -> file: encrypt and decrypt, streaming")
    check(seen == [(CHUNK, len(data)), (2 * CHUNK, len(data)), (len(data), len(data))], f"progress after each chunk {seen}")
    with open(enc, "rb") as fh:
        check(crypt.decrypt_bytes(ck, fh.read(), job, "f002") == data, "a file made by encrypt_file opens with decrypt_bytes")
    check(len({crypt.encrypt_bytes(ck, b"same", job, "f001") for _ in range(3)}) == 3, "the same bytes encrypt differently each time (new salt)")
    obj = {"lines": [{"id": 1, "text": "안녕하세요"}, {"id": 2, "text": "こんにちは"}], "n": 2}
    check(crypt.decrypt_json(ck, crypt.encrypt_json(ck, obj, job, "detail"), job, "detail") == obj, "JSON object round trip (Korean, Japanese)")

    # ---- tamper: everything fails closed with its code; decrypt_file leaves no file
    data = pattern(2 * CHUNK + 4321)
    blob, other = crypt.encrypt_bytes(ck, data, job, "f003"), crypt.encrypt_bytes(ck, data, job, "f003")
    bad = []
    for label, b, code in file_tampers(ck, job, "f003", data, blob, other):
        got = code_of_err(lambda: crypt.decrypt_bytes(ck, b, job, "f003"))
        if got != code:
            bad.append(f"{label}: {got} (expected {code})")
    check(not bad, "21 tamper cases of a 3-chunk file each raise their code: " + ("; ".join(bad) or "all"))
    check(raises(lambda: crypt.decrypt_bytes(ck2, blob, job, "f003"), "auth"), "wrong project key: auth")
    check(raises(lambda: crypt.decrypt_bytes(ck, blob, "j-test-0002", "f003"), "auth"), "wrong job id in the additional data: auth")
    check(raises(lambda: crypt.decrypt_bytes(ck, blob, job, "f004"), "auth"), "wrong object name in the additional data: auth")
    e0 = crypt.encrypt_bytes(ck, b"", job, "f005")
    check(len(e0) == 36 and raises(lambda: crypt.decrypt_bytes(ck, e0[:20], job, "f005"), "truncated"),
          "a 0-byte file is header + one empty final chunk (36 bytes); its header alone does not open")
    e1 = crypt.encrypt_bytes(ck, pattern(CHUNK), job, "f006")
    check(raises(lambda: crypt.decrypt_bytes(ck, e1 + e0[20:], job, "f006"), "auth"), "one full chunk + an empty chunk from another file: auth")
    check(raises(lambda: crypt.decrypt_bytes(ck, blob, "", "f003"), "bad_args") and raises(lambda: crypt.decrypt_bytes(b"x" * 31, blob, job, "f003"), "bad_args")
          and raises(lambda: crypt.encrypt_bytes(ck, b"x", job, None), "bad_args"), "missing job / name or a short key: bad_args, nothing encrypted")
    tam = os.path.join(root, "tampered.enc")
    with open(tam, "wb") as fh:
        fh.write(blob[:crypt.HEADER + CHUNK + crypt.TAG] + blob[crypt.HEADER + 2 * (CHUNK + crypt.TAG):])
    out = os.path.join(root, "tampered.out")
    check(raises(lambda: crypt.decrypt_file(ck, tam, out, job, "f003"), "auth") and not os.path.exists(out),
          "decrypt_file of a file with its middle chunk dropped: raises after writing chunk 0, and the half file is removed")
    flipped = bytearray(blob)
    flipped[-3] ^= 0x80
    with open(tam, "wb") as fh:
        fh.write(flipped)
    check(raises(lambda: crypt.decrypt_file(ck, tam, out, job, "f003"), "auth") and not os.path.exists(out),
          "decrypt_file with the last chunk changed: no file left")
    check(raises(lambda: crypt.decrypt_json(ck, crypt.encrypt_bytes(ck, b"\xff\xfe", job, "detail"), job, "detail"), "bad_format"),
          "decrypt_json of bytes that are not UTF-8 JSON: bad_format")

    # ---- the pipeline key pair and the task envelope
    pem, pub = crypt.make_pipeline_keys()
    pem_b, pub_b = crypt.make_pipeline_keys()
    check(pem.startswith("-----BEGIN PRIVATE KEY-----") and len(b64d(pub["pub"])) == 65 and len(pub["kid"]) == 16
          and crypt.public_info(pem) == pub, "pipeline key pair: PKCS#8 PEM, 65-byte public point, 16-letter id")
    now = int(time.time())
    env = crypt.seal_task(pub, ck, user, job, "start", {"src": "ko"}, now)
    t = crypt.open_task(json.dumps(env), pem, user=user, job=job, action="start")
    check(t.ck == ck and t.fields == {"src": "ko"} and "hidden" in repr(t) and ck.hex() not in repr(t) and "ko" not in repr(t),
          "envelope round trip (JSON text in); repr() hides the key and the fields")
    check(crypt.open_task(env, [pem_b, pem], user=user, job=job, action="start").ck == ck, "opens with a list of keys (key change)")
    O = lambda e=env, **kw: crypt.open_task(e, kw.pop("keys", pem), **{**dict(user=user, job=job, action="start"), **kw})  # noqa: E731
    check(raises(lambda: O(job="j-test-0002"), "wrong_context"), "replayed for another job: wrong_context")
    check(raises(lambda: O(user="user-other"), "wrong_context"), "for another user: wrong_context")
    check(raises(lambda: O(action="redo"), "wrong_context"), "for another action: wrong_context")
    check(raises(lambda: O(now=now + 601), "expired") and O(now=now + 600).ck == ck, "replayed after 10 minutes: expired (at 10:00 still opens)")
    check(raises(lambda: O(now=now - 61), "future"), "more than 60 s ahead of the job's clock: future")
    check(raises(lambda: O(keys=pem_b), "unknown_key"), "another pipeline key: unknown_key")
    for k, v, code in (("job", "j-test-0002", "auth"), ("t", now - 1, "auth"), ("user", "user-other", "auth"),
                       ("action", "redo", "auth")):
        e2 = dict(env, **{k: v})
        kw = {"job": "j-test-0002"} if k == "job" else {"user": "user-other"} if k == "user" else {"action": "redo"} if k == "action" else {}
        check(raises(lambda: O(e2, **kw), code), f"label {k} changed to match the job's expectation: the additional data refuses it ({code})")
    forged = dict(env, kid=pub_b["kid"])
    check(raises(lambda: O(forged, keys=pem_b), "auth"), "kid relabelled to another key the job holds: auth")
    ctb = bytearray(b64d(env["ct"]))
    ctb[0] ^= 1
    check(raises(lambda: O(dict(env, ct=b64e(bytes(ctb)))), "auth"), "a bit flipped in the sealed bytes: auth")
    epk = bytearray(b64d(env["epk"]))
    epk[40] ^= 1
    check(raises(lambda: O(dict(env, epk=b64e(bytes(epk)))), "bad_format"), "one-time key moved off the curve: bad_format")
    check(raises(lambda: O(dict(env, v=2)), "bad_format") and raises(lambda: O(dict(env, t="1")), "bad_format")
          and raises(lambda: O(dict(env, nonce=env["nonce"] + "=")), "bad_format"), "wrong version, time as text, padded base64: bad_format")
    env_other = crypt.seal_task(pub, ck, user, "j-test-0002", "start", {}, now)
    swapped = dict(env, epk=env_other["epk"], nonce=env_other["nonce"], ct=env_other["ct"])
    check(raises(lambda: O(swapped), "auth"), "another job's sealed bytes under this job's label: auth")
    check(raises(lambda: crypt.seal_task(dict(pub, kid="0" * 16), ck, user, job, "start"), "bad_format"), "seal_task refuses a pipeline key whose id does not match")

    # ---- the account-key formats (second implementation, checks the page's vectors)
    ak = os.urandom(32)
    code = code_of(ak)
    check(code.startswith("W1") and len(code) == 74 and code_bytes(code) == ak and code_bytes(code.lower().replace("-", " ")) == ak,
          "recovery code: W1 + 15 groups of 4, read back with spaces and small letters")
    flat, misses = code.replace("-", ""), 0
    for i in range(60):
        for c in B32:
            if c != flat[i]:
                try:
                    code_bytes(flat[:i] + c + flat[i + 1:])
                    misses += 1
                except CryptError:
                    pass
    for i in range(59):
        if flat[i] != flat[i + 1]:
            try:
                code_bytes(flat[:i] + flat[i + 1] + flat[i] + flat[i + 2:])
                misses += 1
            except CryptError:
                pass
    check(misses == 0, f"every one of the 1860 single wrong letters and every swapped neighbour pair is refused ({misses} missed)")
    box = seal_box(ak, "pass phrase", user, 1000, os.urandom(16), os.urandom(12))
    check(open_box(box, "pass phrase", user, 1000) == ak and raises(lambda: open_box(box, "pass phrasE", user, 1000), "auth")
          and raises(lambda: open_box(box, "pass phrase", "user-other", 1000), "auth")
          and raises(lambda: open_box(box, "pass phrase", user), "bad_params"),
          "key box (twin): opens; wrong passphrase / user refused; under 600 000 rounds refused by default")

    # ---- the vectors, both sections
    if not os.path.isfile(VECTORS):
        check(False, "tests/vectors/crypto_v1.json missing")
    else:
        with open(VECTORS, encoding="utf-8") as fh:
            doc = json.load(fh)
        for name in ("py", "js"):
            s = doc["sections"][name]
            check(s["keys"] == inputs(name)["keys"], f"vectors {name}: fixed inputs unchanged")
            check_section(name, s)
    check.done()


if __name__ == "__main__":
    main()
