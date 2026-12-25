# Willtoon encryption formats, version 1

_The exact bytes behind `deploy/PRIVACY_DESIGN.md` §2–3. Implementations: `web/crypto.js` (the page,
WebCrypto) and `deploy/crypt.py` (the GPU job, the `cryptography` package). Proof that both write the same bytes:
`tests/vectors/crypto_v1.json`, checked by `tests/test_crypt.py` and the page's browser test `tests/ui_crypto.js` (not
published). Enough to write a third implementation; where this text and the code differ, that is a bug._

## 1. Notation
- `||` concatenation. `u8(n)`, `u32be(n)`, `u64be(n)`: unsigned big-endian integers of 1, 4, 8 bytes. `u88be(n)`: 11 bytes.
- `lp(s)` = `u32be(len(utf8(s))) || utf8(s)`: a **length-prefixed field**. `s` must be a non-empty string of valid
  Unicode, at most 1024 UTF-8 bytes; otherwise the call fails with `bad_args` before anything is encrypted.
- `"ABCD"` in a byte layout = those ASCII bytes.
- **b64url** = base64url (RFC 4648 §5) **without padding**. A reader accepts only the canonical spelling: characters
  `A–Z a–z 0–9 - _`, no `=`, and re-encoding the decoded bytes must give the same text (else `bad_format`).
- **hex** = lowercase hexadecimal.
- `HKDF(ikm, salt, info, L)` = HKDF-SHA-256 (RFC 5869). An empty salt is the empty byte string (RFC 5869: equal to 32
  zero bytes).
- `GCM(key, nonce, ad, pt)` = AES-256-GCM (NIST SP 800-38D), 96-bit nonce, 128-bit tag appended to the ciphertext.

## 2. Primitives and constants
| Name | Value |
|---|---|
| Ciphers and KDFs | AES-256-GCM, HKDF-SHA-256, PBKDF2-HMAC-SHA-256, ECDH on P-256 (secp256r1). Nothing else. |
| Random bytes | `crypto.getRandomValues` (page), `os.urandom` (Python). Never anything else. |
| `CHUNK` | 1 048 576 bytes of plaintext per file chunk |
| `TAG` | 16 bytes; nonce 12 bytes; file salt 16 bytes; key-box salt 16 bytes |
| HKDF info strings | `"willtoon file v1"`, `"willtoon wrap v1"`, `"willtoon text v1"`, `"willtoon account id v1"`, `"willtoon task v1"` |
| AD tags | `"WTN1"` file, `"WTB1"` key box, `"WTH1"` the AK's sealed copy in the browser, `"WTK1"` wrapped project key, `"WTS1"` short text, `"WTT1"` task envelope |
| PBKDF2 rounds | made with 600 000; a reader refuses fewer than 600 000 or more than 10 000 000 (`bad_params`) |
| Envelope age | at most 600 s old, at most 60 s ahead of the clock it is checked against (§9.3 step 4: the start endpoint's clock; the GPU job measures against the task's arrival time) |
| Limits | file: at most 2^32 chunks; short text: 65 536 UTF-8 bytes; envelope plaintext: 1 048 576 bytes |

## 3. Keys
| Key | Form | Derivation / use |
|---|---|---|
| Account key **AK** | 32 random bytes | never used as a cipher key itself; only as HKDF input key material |
| wrap key | 32 bytes | `HKDF(AK, "", "willtoon wrap v1", 32)`: wraps project keys (§6) |
| text key | 32 bytes | `HKDF(AK, "", "willtoon text v1", 32)`: short texts such as titles (§7) |
| account id | 8 bytes → 16 hex | `HKDF(AK, "", "willtoon account id v1", 8)`: names the AK (key box, wrapped keys); reveals nothing about AK |
| Project key **CK** | 32 random bytes, one per project | HKDF input of every file key of the project |
| file key | 32 bytes | `HKDF(CK, salt = the file's 16 random bytes, "willtoon file v1", 32)` |
| names key | 32 bytes | `HKDF(CK, "", "willtoon hist names v1", 32)` (GPU job only, `crypt.names_key`): names the page history's kept file contents, `hist/<page>/` + hex `HMAC-SHA-256(names key, utf8(page) ‖ 0x00 ‖ hex SHA-256 of the plain content)` + `.png` / `.json` (§8) |
| Pipeline key pair | ECDH P-256 | private: PKCS#8 PEM in the GPU job's secret store; public: `{"kid", "pub"}` (§9.1) |

**Several AKs per account.** A browser that signs in without holding a key makes one, silently, and goes on at once; it does
not wait for a key made elsewhere. So an account may have several AKs. Every project is wrapped under exactly one (`id`, §6;
the list row names it as `kid`), and none is ever wrapped again under another. The password (§5) brings the AKs of several
browsers together. The projects of an account are under at most 8 AKs (an AK without a project does not count); the Worker
refuses a ninth before anything is uploaded.

**What the browser keeps.** IndexedDB, database `willtoon-keys`, version 1, object store `account`:
- `"ring|" + user id`: `{v: 1, keys: [{ak: CryptoKey, id, hold?}], use: id, gone?: [id], at?}`: every AK this browser holds
  for the user; `use` = the one new projects take; `gone` = ids of AKs forgotten here (next point), since `at` (ms), dropped
  7 days later: a page still open with such an AK does not store it again. A password or a code that opens it does.
- the user id alone: `{v: 1, ak, id, saved}`: one of them, the record of releases before several AKs (the account's first
  key if this browser holds it). Still written, so that such a page finds its key; an AK found only here is added to the
  ring when it is read. When this record is missing and the ring is there,
  such a page was told to forget the key: the AKs in the ring count no more and leave it. When both are missing, the browser
  cleared its storage: a page still open stores its AKs again before its next project.

`ak` is a **non-extractable** `CryptoKey` (algorithm HKDF). `hold = {k, nonce, ct}` is the AK sealed for this browser alone:
`k` = a fresh non-extractable AES-256-GCM `CryptoKey`, `ct = GCM(k, nonce, "WTH1" || lp(id), AK)`. It exists so that a
password can be chosen later without asking for a code. An AK kept by an older release has no `hold` until it is opened
once from a code or a box.

**What this protects, and what not.** "Non-extractable" means that WebCrypto refuses `exportKey`. It does not keep the key
from a script that runs inside the page: such a script can derive the wrap key's bits from `ak` (`deriveBits`) and open
every project key with them, and it can open `hold` and read the AK. It does not keep it from someone who can read the
browser's profile on the disk either: the browsers tested (Chromium, Firefox, WebKit on Linux) store the key's bytes there in
the clear, `k` beside `ct`. What guards the key in the browser is the page's own code (its release and Content Security
Policy) and the device's own lock. The service and its storage never get it.

**Where raw key bytes exist (page).** Raw AK bytes exist only inside `makeAccountKey`, `readRecoveryCode`, `openKeyBoxes`
(decrypted → imported) and `sealKeyBoxes` (from `hold`), and are zero-filled before the call returns. Raw CK bytes exist only inside `makeProjectKey`,
`openProjectKey` and `sealTask`; everywhere else the CK is a non-extractable HKDF `CryptoKey`. Every derived key (file,
wrap, text, passphrase, envelope) is a non-extractable `CryptoKey` and never bytes. The ECDH secret inside `sealTask` is
zero-filled after HKDF. Zero-filling is best effort: an engine may have made copies.

**A key box is made from `hold`**, so for a key without one the page asks once for the recovery code or the present password.

**GPU side.** `deploy/crypt.py` never sees AK, the wrap key or the text key. The CK reaches it only inside a task envelope
and lives as Python `bytes` in a `Task` object for that task (`repr` hides it); Python cannot wipe bytes, so the job drops
every reference when the task ends.

## 4. The recovery code
The AK in another spelling. Releases before several AKs showed it once when the account's first key was made; no code is made or
shown any more, but every code still opens its key. Since `hold` (§3) a script that runs inside the page can read the AK, and
so spell its code; the service and its storage cannot.
- Alphabet (Crockford base32, value = position): `0123456789ABCDEFGHJKMNPQRSTVWXYZ` (no I, L, O, U).
- Values (60 five-bit numbers): `28, 1` (the letters `W1`: Willtoon, version 1) · 52 values = the 256 bits of AK, most
  significant bit first, followed by 4 zero bits · 6 check values.
- Check values = the bech32m checksum: `polymod` with generator `[0x3b6a57b2, 0x26508e6d, 0x1ea119fa, 0x3d4233dd,
  0x2a1462b3]` (BIP-173) and constant `0x2bc830a3` (BIP-350), computed over the 54 values before it, **without** a
  human-readable-part expansion: `c = polymod(values54 || [0,0,0,0,0,0]) XOR 0x2bc830a3`, check value `k` (k = 0..5) =
  `(c >> 5·(5−k)) & 31`.
  ```
  polymod(v): c = 1; for x in v: top = c >> 25; c = ((c & 0x1ffffff) << 5) ^ x;
                                  for i in 0..4: if (top >> i) & 1: c ^= GEN[i]
              return c
  ```
- Shown as 15 groups of 4 letters joined by `-`: `W1XX-XXXX-…-XXXX` (74 characters).
- **Reading** a typed code: Unicode NFKC (full-width letters from an IME become ASCII) → upper case → remove white space and
  dashes (`-`, U+2010–U+2015, U+30FC) → `O`→`0`, `I` and `L`→`1`. Then: exactly 60 letters of the alphabet; the first two
  `W1`; `polymod(all 60 values) == 0x2bc830a3`; the 4 padding bits zero. Any failure: `bad_code`.
- What the check catches: any error touching at most 4 letters (BIP-173's guarantee for this code length); the tests try
  every single wrong letter (1 860) and every swapped neighbour pair: all refused.

## 5. The key boxes (AKs under the password), `u/<user>/keybox.json`
One box per AK, all under one password. The file is the first box (the account's first key's, if there is one for it) with the
others beside it as `"more": [box, …]`; 8 at most. `null` = no box (a removed password). One box:
```json
{"v": 1, "kdf": "pbkdf2-sha256", "iter": 600000, "salt": "<b64url 16 B>", "nonce": "<b64url 12 B>",
 "id": "<account id, 16 hex>", "ct": "<b64url 48 B>"}
```
- `pk = PBKDF2-HMAC-SHA-256(utf8(NFC(passphrase)), salt, iter, 32 bytes)`; empty passphrase: `bad_args`.
- `ct = GCM(pk, nonce, ad, AK)`, `ad = "WTB1" || u32be(iter) || salt || lp(id) || lp(user)` (user = the account's user id).
- Opening: `v`, `kdf` exact; `iter` an integer in [600 000, 10 000 000] (`bad_params`; tests may lower the minimum
  explicitly); lengths exact (`bad_format`); a wrong passphrase, another user, a changed `iter`, `salt` or `id`, or any flipped
  bit: `auth`; the opened AK's account id must equal `id` (`auth`).
- The salt is fresh whenever a password is set; every box of that password shares it (one stretch of the password opens
  them all; to try a password costs an attacker the same with one box or with several). The nonce is fresh for every box.
- `openKeyBoxes` opens each box by itself: a box of another password, or a broken one, stays shut and is named.
- The Worker writes a new set of boxes only over the set the page had read (it names their nonces), so two devices never
  undo each other's change; and it refuses a set that leaves out the box of an AK that has a project. A page that sets a new
  password sends the boxes it cannot open along unchanged: they go on opening with the password they were made under.
- The format accepts any non-empty passphrase. The page asks for at least 12 characters and refuses one its own check
  calls weak (`web/keys.js` `KEY_PASS_MIN`, `kLevel`), because whoever gets the box can try passphrases on it offline.

## 6. The wrapped project key, `ch/<user>/<job>/key.json`
```json
{"v": 1, "id": "<account id of the AK, 16 hex>", "nonce": "<b64url 12 B>", "ct": "<b64url 48 B>"}
```
- `ct = GCM(wrap key, nonce, "WTK1" || lp(user) || lp(job), CK)`; nonce random.
- Opening: `id` differs from the AK's id → `wrong_key` (a readable reason: "made with another account key"; `id` is not
  authenticated, so forging it only turns `wrong_key` into `auth`); another user or job, or changed bytes → `auth`.

## 7. Short texts under the AK (a project's `title_enc` and `src_enc`)
- String = `b64url( u8(1) || nonce(12) || GCM(text key, nonce, "WTS1" || lp(user) || lp(ctx), utf8(text)) )`.
- `ctx` names the place the text belongs to; for a project title it is `"title:" + job`, so a title copied onto another
  project's row does not open. Text: any string up to 65 536 UTF-8 bytes (`too_large`); stored as given (no normalisation).
- `src_enc` (the page language a project goes on with after the question on it; docs/CONTRACT.md §5.2) has the ctx
  `"src:" + job`; its text is the language's code filled up with spaces to 12 bytes, so that its length names nothing.

## 8. Files (`"WTN1"`), and JSON objects
```
offset 0    4 bytes   "WTN1"
offset 4    16 bytes  salt (random, new for every encryption)
offset 20   chunk 0 || chunk 1 || … || chunk n−1
```
- Plaintext of P bytes is cut into `n = max(1, ceil(P / CHUNK))` pieces: all of `CHUNK` bytes except the last, which has
  `P − (n−1)·CHUNK` bytes (0 only when P = 0). **An empty file is one empty final chunk** (36 bytes in all); a file of
  exactly k·CHUNK bytes has k chunks (no empty chunk after them).
- `chunk_i = GCM(fk, nonce_i, ad_i, piece_i)` (ciphertext followed by its 16-byte tag), with
  - `fk = HKDF(CK, salt, "willtoon file v1", 32)`
  - `last_i = 1` for `i = n−1`, else `0`
  - `nonce_i = u88be(i) || u8(last_i)` (12 bytes)
  - `ad_i = "WTN1" || salt || lp(job) || lp(name) || u64be(i) || u8(last_i)`
- `job` = the project's id; `name` = the object's name inside the project, the same for writer and reader: uploads `f001`,
  `f002` …, and for the project's own objects their path inside the project folder, exactly as stored (e.g. `manifest`,
  `detail.enc`, `job.json`, `src/001.jpg`, `out/001.png`; `web/cloud.js` and `deploy/r2sync.py` `DETAIL`). Names carry no
  content (PRIVACY_DESIGN §3); a picture's name keeps its picture type.
- Size: `20 + P + 16·n` bytes.
- **Reading** a file of S bytes: `S < 4` → `truncated`; first 4 bytes not `"WTN1"` → `bad_format`; `S < 36` →
  `truncated`; `B = S − 20`, `n = ceil(B / 1 048 592)`, last chunk length `L = B − (n−1)·1 048 592`; `L < 16` →
  `truncated`; `n > 2^32` → `too_large`; then each chunk in order, opened with its own `nonce_i`/`ad_i` where `last_i` is
  1 only for the chunk that ends the file; any tag failure → `auth`.
- What this refuses: a changed bit anywhere (magic: `bad_format`; else `auth`); a chunk dropped, doubled, swapped or moved
  (its index is in the nonce and AD); a chunk from another file (other salt → other key); the file cut at a chunk boundary
  (the new last chunk was sealed with `last = 0`) or appended to (the old last chunk was sealed with `last = 1`); the file
  opened under another key, job or name.
- What this does **not** refuse on its own: an **older sealed version of the same object** (same key, job and name)
  served again opens, because no version is bound into the chunks (an integrity limit; nothing new becomes readable).
  For `detail.enc` (every page and line of a project) the version is inside: its sealed JSON carries a top-level `rev`,
  raised by the GPU job before every write and equal to the `rev` of the clear `status.json` written after it, never
  lower than the `rev` of the `detail.enc` already stored (`deploy/pipeline.py` `push_detail`, `seen_detail`). The page
  keeps, per project, the highest `rev` it has opened (numbers only, in IndexedDB beside the account key, deleted with
  it) and refuses a lower one with `stale` (`web/keys.js` `keyRevCheck`; a detail without `rev` counts as 0). A browser
  that never opened the project cannot tell. Pictures, `job.json`, the manifest and the other objects are not versioned.
- **Drawing layers** (🎨, `draw/<page>.json`, `draw/<page>.mul.png`, `.top.png`, `.frames.png`): sealed by the page as
  files under `CK`, `name` = that path (`web/draw_cloud.js`). The JSON's plaintext is `{"v": 1, "rev", "w", "h",
  "frames", "parts", "sha": {<part>: <SHA-256 hex of that layer's PNG bytes>}}`; it is uploaded after the layers. A
  reader opens the JSON, then only the parts it names, and uses a part only when its SHA-256 equals the JSON's (else that
  part is left out and the page says so): a layer of another save (one cut off, two tabs saving at once, an older copy
  served again) is never combined with this JSON. The page keeps, per project and page and in memory only (until the
  page is reloaded), the highest drawing `rev` it read or wrote, and refuses a lower one (`replayed`). An older JSON
  together with its own older layers, served to a tab that has not seen a newer `rev`, opens (the limit above).
- **Drawing step snapshots** (↶ ↷, `draw/<page>.h<NNNN>.mul.png`, `.top.png`, `.frames.png`): sealed by the page as
  files under `CK`, `name` = that path, like the layers; the drawing JSON's optional `hist` (`docs/CONTRACT.md` §5.2)
  names each by its number and the SHA-256 of its PNG bytes, and a snapshot whose hash differs is not used (that step is
  passed over). The `hist` index itself (who, what, times, step ids, the frame lists) is inside the sealed JSON.
- **The page history's text steps** (↶ ↷, `hist/<page>.json`, `hist/<page>/<id>.text.json`, `<id>.mask_text.png`,
  `<id>.mask_bubbles.png`; `docs/CONTRACT.md` §2.7): project files like `layout/` and `trans/`, sealed by the GPU job
  under `CK` with their path as `name` (`deploy/r2sync.py`), opened by it only during a task. The page never opens them:
  it reads each page's step list from `detail.enc` (`pages[].hist.steps`). They are not versioned (the limit above).
  The job sends a page's index `hist/<page>.json` after the step's snapshots and the page's `trans/`, `layout/` and
  pictures: a step counts once its index is in the store, so a push cut off half-way leaves no index naming a state
  the store does not hold (the files sent before it are a change with no step, which the next task keeps as one).
  One exception: when a step folds the oldest one into the base, the base's snapshot (`hist/<page>/base.*`) is sent
  before the index, so a push cut off between the two leaves the old index over a base that already holds the folded
  step, and undoing to the very bottom of that page's list then gives the folded step's state, not the older base.
- **A step's saved page** (pricing v2; `hist/<page>/<id>.box.json` and the kept contents; `docs/CONTRACT.md` §2.7):
  sealed like the other history files. A kept content's object name is the HMAC of the page's name and its SHA-256
  under the names key (§3), not the SHA-256 itself: the store sees which steps share a content within one page, never
  a hash it could match with a picture it has, with the same content on another page or in another project. The record
  (the plain SHA-256s) is sealed.
- **Marked lines** (☑, `marks/marks.<rev>.json.enc`; `docs/CONTRACT.md` §5.2): ONE set per project, sealed and opened
  by the page only (`web/marks_cloud.js`), as a file under `CK` with `name` = its path `marks/marks.<rev>.json.enc`
  (`<rev>` in decimal, no leading zero, 1 … 2^53 − 1). Its plaintext is `utf8(JSON text)` of the set (the lines'
  states, the person's comments, the agent's answers, the lines before and after a change) with a top-level `rev`, `w`
  (this write's random id) and `ws` (the last 12 write ids), **padded with spaces (0x20) to the next whole multiple of
  4096 bytes** (at least 4096), so the size says only roughly how many marks there are; a reader parses after opening
  (JSON allows the trailing spaces). The Worker binds the sealed size of such a padded plaintext into the upload link
  and refuses any other size. **The version is bound into the seal:** `rev` =
  `max(stored rev + 1, the newest rev this browser opened + 1, now in seconds)` is in the object's path, so in the
  `name` of every chunk's AD, and inside the plaintext. The Worker names the newest set with its download link (`get.rev`;
  an older one is passed over and removed) and makes an upload link only for a `rev` above it (`409 marks_moved`). The
  page opens the set with the `name` of that rev and refuses (`unsafe`; the marks it shows stay) a set that does not open
  so (a body sealed for another rev or name: `auth`) or whose sealed `rev` is not that rev; it keeps the highest `rev`
  opened per project with the detail's (`keyRevCheck` with the key `marks|<project id>`, IndexedDB, deleted with the
  account key) and refuses any lower one, as the detail's (no slack). Two devices writing at the same moment leave two
  sets: the newest is read and the other tab writes its own changes not yet in `ws` onto it again. An older set
  served again opens only on a browser that never opened the project's marks, and only once every newer set is gone
  from the store (the limit above: who can delete and put objects in the store directly can do that).
- **Changes not applied yet** (`web/kept_cloud.js`): kept in the browser only, never sent. IndexedDB, database
  `willtoon-changes`, version 1, object store `kept`, one record per project and open tab: the key `<user id>|<project id>|`
  + 24 random hex digits, the value `{v: 1, at: ms of the last change, data}`; `data` = a file under `CK` with `name` =
  `browser/changes.json` (no object of the store has that name), its plaintext the JSON text `{kept, sent}` (the changed
  lines, what they were when they were changed, and edits sent but not lettered yet). In the clear: the two ids, the random
  number, the time and the size. The wrapped CK is not kept with it: without the account key and the service's `key.json`
  nobody opens a record, and once the project is deleted nobody does. A record goes when its changes are applied or thrown
  away, with its project, when another account signs in, with the account, and 14 days after the last change (a browser can
  delete only while the page is open: an older record is never opened). `at` is not sealed: a record whose `at` is no finite
  number goes as an older one does, and an `at` in the future becomes the present time, once.
- **No partial plaintext:** the page's `decryptBytes` / `decryptFile` return only after every chunk opened (pieces opened
  so far are zero-filled on failure). Python's `decrypt_bytes` likewise; `decrypt_file` writes each opened chunk to the
  caller's path as it goes and **deletes that file** if a later chunk fails, then raises.
- **JSON objects** (manifest, detail): the file format above over `utf8(JSON text)`. Readers parse after opening; bytes
  that are not UTF-8 JSON → `bad_format`. (The page writes `JSON.stringify(obj)`, Python `json.dumps(obj,
  ensure_ascii=False, separators=(",", ":"))`; the bytes may differ between the two, the object does not.)

## 9. The task envelope
### 9.1 The pipeline's public key (pinned in the page's release)
`{"kid": "<16 hex>", "pub": "<b64url of the 65-byte uncompressed point 0x04 || X || Y>"}`, `kid` = first 8 bytes of
`SHA-256(pub bytes)` in hex. The page refuses a key whose `kid` does not match its point or whose point is not on P-256
(`bad_format`).
- **Pinned:** the page seals only to a key listed in its own `web/pipeline_keys.json` (served as
  `/static/pipeline_keys.json`, listed in `release.json` like every page file): `{"v": 1, "keys": [{"kid", "pub"}, …]}`.
  `GET /api/info` `features.crypto.pipeline` only names which pinned key is current: the page takes that entry's `kid`,
  looks it up in the pinned list and uses the **pinned** `pub` (`web/crypto.js` `pinnedKey`). A `kid` that is not
  pinned (or none) → `unpinned_key`, and nothing is sealed or sent; `sealTask` checks `kid` = hash of the pinned point
  again. A key change is a new page release. In the repository the list is empty until the deploy writes the real key
  (`deploy/tools/pin_pipeline_key.py`); `deploy/make_release.py` refuses to make a release from an empty or malformed
  list, and `deploy/verify_site.py` checks that `/api/info` names a pinned key with the same point.
- **Private key:** PKCS#8 PEM, unencrypted, in the GPU job's secret store (and the operator's secrets folder, where it
  is made). `kid` lets the job hold the old and the new key during a key change: the job holds the first key of the
  Secret, and an old one only while the setting `WILLTOON_PIPELINE_OLD_KID` names its `kid` (`deploy/modal_app.py`
  `take_keys`); the Worker accepts an old `kid` only while `PIPELINE_KIDS` names it.
- **What the private key opens:** every envelope sealed to it, at any later time. An envelope holds its project's `CK`,
  and the `CK` lives as long as the project, so the private key plus any copy of a task opens every stored object of that
  project. Copies exist: Modal keeps each task (the function's input) up to 7 days, and the Worker passes every one.
  Hence the old key is deleted 40 minutes after a key change (`deploy/README_modal.md` §2).

### 9.2 Sealing (page)
```json
{"v": 1, "kid": "<pipeline kid>", "user": "<user id>", "job": "<job id>", "action": "start|continue|edit|redo",
 "t": 1795000000, "epk": "<b64url 65 B>", "nonce": "<b64url 12 B>", "ct": "<b64url>"}
```
0. The pipeline key = the pinned entry that `GET /api/info` names (§9.1), never a key taken from the API.
1. `e` = a new P-256 key pair (one per envelope); `epk` = its uncompressed public point.
2. `Z` = ECDH(e, pipeline public key): the 32-byte x-coordinate.
3. `K = HKDF(Z, "", "willtoon task v1" || epk || pub, 32)` (both public points bind the key to this exchange).
4. `pt = utf8(JSON {"ck": b64url(CK), "job": job, "action": action, "fields": {…private fields, e.g. edited lines…}})`,
   at most 1 MiB (`too_large`). An undo or redo of the page history is an `edit` whose fields are `{page, history:
   "undo" | "redo", step?, who?}` (`step` = the id of the text step the page means; `docs/CONTRACT.md` §5.2): its
   envelope is shorter than most line edits. An added text box (➕, only while `/api/info` has `features.addbox`) is
   an `edit` too, with the fields `{page, addbox: {box: [x0, y0, x1, y1], src?, tr?, kind?}, who?}` (the typed texts
   at most 2000 characters each; CONTRACT §5.2): the box and what the person typed travel only here, and the Worker
   sees an `edit` like any other. Who translates (🤖 ✍, CONTRACT §5.2 *Who translates*) adds four fields that travel
   only here: a start's `style_note` (the project's note for whoever translates, at most 2000 characters), an edit's
   `letter: {pages: [{page, lines: [{id, tr?, was?, lettering?}]}]}` (the agent's translations and lettering, at most
   500 lines and 200 KB) or `style_note` alone, a continue's `who_pages` (which page is whose) or `finish: "app"`. The
   Worker sees only the clear numbers beside the envelope (`who_n`, `finish_rest`), which the GPU job checks against
   these fields.
5. `ad = "WTT1" || lp(kid) || lp(user) || lp(job) || lp(action) || u64be(t)`; `nonce` random; `ct = GCM(K, nonce, ad, pt)`.
- `t` = Unix seconds, an integer in [0, 2^53). The page should pass the **server's** time (e.g. from a response's `Date`),
  not the device clock, so a wrong device clock does not make every task fail.
- The CK comes from the project's wrapped key, unwrapped with `user` and `job`: the page cannot seal one project's key into
  another job's envelope (`auth`).
- The Worker passes the envelope on unopened; it may read `user`, `job`, `action`, `t` and `kid` (they are in the clear
  and authenticated by `ad`).

### 9.3 Opening (GPU job), in this order
1. JSON object with `v == 1`, the string fields and integer `t` present → else `bad_format`.
2. `kid` is one of the job's keys → else `unknown_key`.
3. `user`, `job`, `action` equal **what the job was told by the Worker's task message** → else `wrong_context`
   (an envelope replayed for another job, user or action).
4. The time. The start endpoint (`deploy/modal_app.py` `check_start`, which holds no key) checks
   `now − 600 ≤ t ≤ now + 60` on its own clock and stamps `arrived = now` into the task; the GPU job opens the envelope
   with `now = arrived` (`deploy/crypt.py` `open_task`, same rule → else `expired` / `future`) and refuses a task that
   waited more than 1800 s after `arrived` (`queue_timeout`, `deploy/pipeline.py` `MAX_WAIT`; it writes nothing, and
   neither does one that has ended before or finds a later task's status, CONTRACT §5.2). So an envelope opens at
   most 600 + 1800 = 2400 s after its `t`. Replays within that time are stopped earlier: the Worker passes each envelope
   once (it keeps the hash of `ct` for 660 s, that of a sent task for a day) and the endpoint refuses one older than 600 s.
5. Lengths (nonce 12, `epk` 65 starting 0x04 and on the curve, `ct` 16 … 1 MiB + 16) → else `bad_format`.
6. ECDH, HKDF, GCM with the `ad` built from the expected values → `auth` on any change.
7. The content's `job` and `action` equal the label, `fields` is an object, `ck` is 32 bytes → else `wrong_context` /
   `bad_format`.

### 9.4 What the envelope does not cover
The Worker's task message carries, beside the envelope, the project's **options** (languages, font, letter size, reading
direction and the other settings the page sent in the clear at create) and **`max_pages`** (set by the Worker from the
user's credits). They are not sealed and not bound into the `ad` (`deploy/worker/src/projects.js` `start`, `task`;
`deploy/pipeline.py` `check_task`): whoever controls the Worker could change a task's language pair, font or page limit.
That is an integrity limit only: the Worker still cannot read the task, and the content (`ck`, the title, edited lines)
is inside the envelope. The who numbers (`options.who`, a continue's `who_n` / `finish_rest`) are clear too, but not
taken on trust: the GPU job runs a who change only when the sealed `who_pages` gives exactly the clear `who_n`, and
refuses a sealed / clear pair that does not match (`deploy/pipeline.py` `_check_who_change`, `_check_continue`).

## 10. Why no (key, nonce) pair repeats
- **File chunks:** the file key is new for every encryption (HKDF over a fresh 128-bit random salt; two encryptions under
  one CK share a key only if their salts collide, chance ≤ m²/2^129 after m files). Inside one file the nonce is the chunk
  index plus the last flag: distinct for every chunk. Re-encrypting a changed file draws a new salt.
- **Wrap and text keys:** one per account, random 96-bit nonces. NIST SP 800-38D §8.3 allows 2^32 encryptions per key
  with random nonces; an account makes one wrap per project and one title encryption per title change, far below.
- **Key box:** the key comes from the passphrase and a fresh random salt: one encryption per key.
- **Envelope:** the key comes from a fresh one-time ECDH key: one encryption per key (the nonce is random as well).
- No comparison of secret values is ours: tags are checked inside WebCrypto / OpenSSL. Python compares `kid`, `user`,
  `job`, `action` with `hmac.compare_digest`.

## 11. Failures (`CryptError.code` on both sides; messages never contain names, texts or keys)
| Code | Meaning |
|---|---|
| `bad_args` | a caller's mistake: missing / empty job, name, user, ctx or passphrase; a key of the wrong kind or length |
| `bad_format` | not this format or version: magic, JSON shape, base64 spelling, lengths, a point off the curve, content not UTF-8 JSON |
| `bad_params` | a key box's round count outside [600 000, 10 000 000] |
| `truncated` | shorter than the format allows (no final chunk, a last chunk shorter than its tag) |
| `auth` | a tag did not verify: wrong key, wrong user / job / name / ctx / passphrase, or any changed, moved, dropped or added bytes |
| `wrong_key` | a wrapped project key names another account key |
| `bad_code` | a recovery code that is malformed or fails its check letters |
| `too_large` | over a limit of §2 |
| `no_storage` | the browser keeps no keys (IndexedDB missing or refused) |
| `no_hold` | the key was kept by an older release without its sealed copy (§3): a box needs the code or the present password first |
| `unknown_key`, `wrong_context`, `expired`, `future` | envelope opening, §9.3 |
| `unpinned_key` | page only: the GPU-job key the API names is not pinned in this page's release (§9.1); nothing is sealed |
| `stale` | page only: a `detail.enc` whose sealed `rev` is lower than one this browser already opened (§8) |

## 12. Decisions taken beyond PRIVACY_DESIGN §3, and weaknesses of §2–3 answered
1. **Additional data was ambiguous** (`job | object name | chunk number` joined by a separator: job `a|b` + name `c` equals
   job `a` + name `b|c`). → length-prefixed fields everywhere; the magic and salt are in every chunk's AD too.
2. **Truncation of a whole file / empty files** were unspecified. → an empty file is one empty final chunk; a header-only
   file is `truncated`.
3. **The AK encrypted titles and wrapped keys directly.** → the AK is only HKDF input; separate wrap and text subkeys
   (domain separation), which also lets the AK stay a non-extractable HKDF `CryptoKey`.
4. **Wrapped keys and titles were not bound to their place.** → the wrapped CK's AD binds user and job; a title's AD binds
   user and `title:<job>`; a key box's AD binds user, account id, round count and salt.
5. **The recovery code ("52 letters") had no check.** → `W1` + 52 + 6 bech32m check letters = 60 letters in 15 groups;
   forgiving reading (case, spaces, O/I/L, full-width).
6. **Key-box round count could be lowered or raised by whoever stores the box.** → bound in AD, and readers refuse
   counts outside [600 000, 10 000 000] (a very high count would freeze the page).
7. **Envelope:** a `kid` (key change without breaking open envelopes), both public points in the HKDF info, `kid` in the
   AD, a 60-second allowance for clocks ahead, `t` from the server's clock. **Not solved by the format alone:** within its
   window the same envelope can be sent to the job again (a re-run of the same task for the same job, nothing new
   readable). → The Worker accepts each envelope once (it keeps the hash of `ct` for 660 s, that of a sent task for a day), and the window is measured
   at the start endpoint, with the job opening against the arrival time (§9.3 step 4).
8. A key box needs the raw AK, and the stored `ak` cannot be exported. → a sealed copy beside it (`hold`, §3). It gives a script
   in the page the AK itself, where `ak` alone gives it every derived key: the same projects open either way.
9. **A page that takes the pipeline key from the API** would let whoever controls the Worker name its own key and open
   every task. → The key is pinned in the page's release (§9.1).
10. **An older `detail.enc` served again** would open silently. → a sealed `rev`, refused when lower (§8); the
    marked lines' set likewise, its `rev` also in its path and so in its seal's AD (§8); other objects are not
    versioned.

`deploy/PRIVACY_DESIGN.md` §2–§3 use the wording these decisions give.

## 13. Test vectors (`tests/vectors/crypto_v1.json`)
Two sections with their own fixed test keys (never used anywhere else): `py`, made by `deploy/crypt.py` (and the account-key
formats in `tests/test_crypt.py`), and `js`, made by `web/crypto.js`. Each holds: the recovery code, a 600 000-round key
box, a wrapped CK, a Korean and a Japanese title, files of 0, 1, 1 048 576, 1 048 577 and 2 101 473 bytes (plaintext byte
k = (k·131 + 17) mod 251), a JSON object, and a task envelope sealed with a fixed one-time key. Each test re-makes both
sections from their fixed inputs (random bytes and the one-time key fed in the documented order) and must get the same
bytes, then opens the stored outputs. Ciphertexts over 4 096 bytes are stored as length + SHA-256: equal hashes prove the
re-made bytes are the other side's bytes. Random draws, in order: file: salt; key box: salt, nonce; new project key: CK,
nonce; text: nonce; envelope: one-time key, nonce.
