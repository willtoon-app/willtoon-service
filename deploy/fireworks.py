# SPDX-License-Identifier: AGPL-3.0-only
"""Hy4 through the Fireworks API: the hosted app's second translator and, later, the backend of the
artwork lettering planner. Hosted app only: the local app never imports this file. Plain Python, no package
outside the standard library, no import of transapp (the core reaches it only through `Router`, which looks like the
core's own translator object, transapp/llm.py `Llm`).

    src = key_from_env()            the GPU container: the key taken out of the environment (Modal Secret
                                    willtoon-fireworks-key, WILLTOON_FIREWORKS_KEY), so no child process inherits it
    src = key_from_file()           the dev stand: ~/.config/fireworks-key/key, read inside each request, never kept
    client = Client(src)            model "hy4" (hy4-flash, thinking off); timeouts and capped retries below
    reply = client.chat(messages, max_tokens=2000, temperature=0.3)
                                    -> Reply(text, finish, tokens_in, tokens_out, reasoning, cached, seconds, tries)
    client.usage()                  -> {"calls", "failed", "refused", "tokens_in", "tokens_out", "reasoning", "cached",
                                    "seconds"}: calls = answered requests, failed = requests with no answer, refused =
                                    those of the failed ones Hy4 declined (Router answered the core with no lines)
    norm_lines(reply.text, n)       the app's {"lines": [...], "names": [...]} from the shapes Hy4 answers in (it gets no
                                    JSON grammar): a ```json fence, columnar lists, an object keyed by line id, NDJSON
    unfence(reply.text)             a fence / a leading <think> block taken off: any other JSON request (the planner)
    Router(base_llm, client)        the core's translator object for one Hy4 project: the requests named in `names`
                                    ("comic_page" = a page's / a line's / an added box's translation) go to Hy4, every
                                    other request (reading, the finder) to `base_llm`; all other attributes are base_llm's

Errors. None of them carries the key, page text or the server's answer in str() (the server's words, cut and with the
key taken out, stay in `.detail` for a test; nothing here logs or prints):
    Down(kind)       Fireworks cannot answer now; the caller pauses the project and asks. kind: "connect",
                     "timeout", "server" (5xx), "busy" (429), after the capped retries; "key" (401 / 403, or no key),
                     "account" (402), "model" (404), at once (a retry cannot help).
                     str(): "Hy4 Flash is not reachable right now (Fireworks: <kind words>)"
    Refused(status)  the request itself was refused (another 4xx): not an outage. `too_long` when the answer names the
                     context; str() then holds "answered <status>" and "context", which translate.too_long_for_context
                     reads (the core asks the pieces in halves).
"""
import json
import math
import os
import re
import socket
import threading
import time
import urllib.error
import urllib.request

URL = "https://api.fireworks.ai/inference/v1/chat/completions"
KEY_ENV = "WILLTOON_FIREWORKS_KEY"           # the Modal Secret willtoon-fireworks-key
KEY_FILE = "~/.config/fireworks-key/key"     # the dev stand only
# The models this app sends to. `body`: request fields of that model (hy4-flash: thinking off, read 2026-12-07; it takes
# no JSON grammar, so none is sent and the reply goes through norm_lines).
MODELS = {"hy4": {"id": "accounts/fireworks/models/hy4-flash",
                  "body": {"chat_template_kwargs": {"enable_thinking": False}}}}
TRANSLATE_NAMES = ("comic_page",)   # the core's request name of every translation (jobs.chat callers)
# what a Hy4 project sends to Hy4 : every translation, and the artwork lettering planner (
# jobs.chat(..., name="art_plan"), no grammar, its own JSON reader); reading and the finder stay on our own server
HY4_NAMES = TRANSLATE_NAMES + ("art_plan",)
TIMEOUT = 90           # seconds of silence on the connection before a try counts as timed out (a page: about 5 s)
RETRIES = 2            # tries after the first one, for connect / timeout / 429 / 5xx only
BACKOFF = (2.0, 6.0)   # seconds before the 2nd and the 3rd try
RETRY_AFTER_MAX = 30   # a server's Retry-After is followed up to this many seconds
DEADLINE = 240         # seconds: no new try starts later than this after the first one
DETAIL_MAX = 300       # characters of the server's answer kept in .detail
# ⚡ at most this many Hy4 requests at once from one process (Router.complete; a GPU container works one project at a
# time). The card's translator answers 4 requests at a time (gpu.page_slots 4, llm.parallel 4)
# and a Hy4 project's translations and artwork-line plans would go to Hy4 just as many at a time: about 120 requests /
# 230k prompt tokens a minute. Fireworks states 6 000 requests a minute per account but no number for its tokens a
# minute per model (adaptive), and a 429 after RETRIES pauses the project (Down). 2 until the account's limit is known
# to allow more; the other requests (reading, the finder: our own server) are not counted here.
SLOTS = 2
KINDS = {"connect": "cannot connect", "timeout": "no answer in time", "server": "server error", "busy": "too many requests",
         "key": "the key was refused", "account": "the account cannot be billed", "model": "the model is not offered"}


class FireworksError(RuntimeError):
    """Base of this module's errors. `detail`: the server's own words (cut, key taken out) for a test, never in str()."""

    def __init__(self, msg, detail=""):
        super().__init__(msg)
        self.detail = detail


class Down(FireworksError):
    """Fireworks cannot answer now (connect / timeout / 5xx / 429 after the retries; 401 / 402 / 403 / 404 at once)."""
    ends_run = True   # (no other page would come either: Jobs._run ends the run at once)

    def __init__(self, kind, status=None, detail=""):
        super().__init__(f"Hy4 Flash is not reachable right now (Fireworks: {KINDS.get(kind, kind)})", detail)
        self.kind = kind
        self.status = status


class Refused(FireworksError):
    """The request itself was refused (a 4xx that is no outage). too_long: the answer names the context."""

    def __init__(self, status, too_long=False, detail=""):
        super().__init__(f"Hy4 Flash (Fireworks) answered {status}"
                         + (": the request does not fit the model's context" if too_long else ": the request was refused"),
                         detail)
        self.status = status
        self.too_long = too_long


class _Held:
    """A key held in this process's memory only. No repr / str of it shows the key."""
    __slots__ = ("_k",)

    def __init__(self, k):
        self._k = k

    def __call__(self):
        return self._k

    def __repr__(self):
        return "<fireworks key: held>"

    __str__ = __repr__


def key_from_env(env=None, name=KEY_ENV):
    """The key taken OUT of the environment (no child process inherits it) -> a key source, or None when it is not set.
    Call it once at container start, before any child process is started (deploy/modal_app.py _setup)."""
    env = os.environ if env is None else env
    k = "".join((env.pop(name, "") or "").split())
    return _Held(k) if k else None


def key_from_file(path=KEY_FILE):
    """The dev stand's key source: the file is read inside each request and the key is not kept. A missing / empty file
    makes the request a Down("key")."""
    full = os.path.expanduser(path)

    def source():
        with open(full, encoding="utf-8") as f:
            return "".join(f.read().split())
    return source


class Reply:
    __slots__ = ("text", "finish", "tokens_in", "tokens_out", "reasoning", "cached", "seconds", "tries")

    def __init__(self, text="", finish=None, tokens_in=0, tokens_out=0, reasoning=0, cached=0, seconds=0.0, tries=1):
        self.text, self.finish = text, finish
        self.tokens_in, self.tokens_out, self.reasoning, self.cached = tokens_in, tokens_out, reasoning, cached
        self.seconds, self.tries = seconds, tries

    def __repr__(self):   # counts only: a reply's text is page text
        return (f"Reply(finish={self.finish!r}, tokens_in={self.tokens_in}, tokens_out={self.tokens_out}, "
                f"reasoning={self.reasoning}, tries={self.tries})")


def _int(v):
    try:
        n = int(v)
    except (TypeError, ValueError):
        return 0
    return n if n > 0 else 0


def _scrub(text, key):
    text = (text or "")[:DETAIL_MAX * 2]
    if key:
        text = text.replace(key, "[key]")
    text = re.sub(r"(?i)bearer\s+\S+", "Bearer [key]", text)
    return text[:DETAIL_MAX]


def _urllib_post(url, data, headers, timeout):
    """-> (status, body bytes, headers dict). Raises OSError (socket.timeout included) when the server cannot be reached."""
    req = urllib.request.Request(url, data, headers, method="POST")
    try:
        with urllib.request.urlopen(req, timeout=timeout) as r:
            return r.status, r.read(), dict(r.headers.items())
    except urllib.error.HTTPError as e:
        try:
            body = e.read()
        except Exception:   # noqa: BLE001  a body that cannot be read is an empty one
            body = b""
        return e.code, body, dict((e.headers or {}).items())
    except urllib.error.URLError as e:
        if isinstance(e.reason, (socket.timeout, TimeoutError)):
            raise TimeoutError("timed out") from None
        raise ConnectionError("cannot connect") from None


class Client:
    """One translator on Fireworks. Thread-safe counts; one Client per task is the plan (cheap)."""

    def __init__(self, key_source, model="hy4", *, url=URL, timeout=TIMEOUT, retries=RETRIES, backoff=BACKOFF,
                 deadline=DEADLINE, transport=None, sleep=time.sleep, clock=time.monotonic):
        if model not in MODELS:
            raise ValueError(f"unknown Fireworks model {model!r}")
        self.model = model
        self._key = key_source
        self.url, self.timeout, self.retries, self.backoff, self.deadline = url, timeout, int(retries), backoff, deadline
        self._post = transport or _urllib_post
        self._sleep, self._clock = sleep, clock
        self._lock = threading.Lock()
        self._usage = {"calls": 0, "failed": 0, "refused": 0, "tokens_in": 0, "tokens_out": 0, "reasoning": 0,
                       "cached": 0, "seconds": 0.0}

    def __repr__(self):
        return f"<fireworks.Client {self.model}>"

    def usage(self):
        """Totals of this client: requests answered (calls) / given up (failed), tokens, seconds. Numbers only."""
        with self._lock:
            u = dict(self._usage)
        u["seconds"] = round(u["seconds"], 2)
        return u

    def note_refused(self):
        """A request Hy4 would not answer (Router: it answered the core with no lines)."""
        with self._lock:
            self._usage["refused"] += 1

    def _count(self, reply=None, failed=False, seconds=0.0):
        with self._lock:
            u = self._usage
            u["seconds"] += seconds
            if failed:
                u["failed"] += 1
                return
            u["calls"] += 1
            u["tokens_in"] += reply.tokens_in
            u["tokens_out"] += reply.tokens_out
            u["reasoning"] += reply.reasoning
            u["cached"] += reply.cached

    def body(self, messages, max_tokens=2000, temperature=0.3, top_p=0.95, extra=None):
        """The JSON body of one request (no key in it)."""
        m = MODELS[self.model]
        b = {"model": m["id"], "messages": messages, "stream": False, "max_tokens": int(max_tokens),
             "temperature": float(temperature), "top_p": float(top_p)}
        b.update(json.loads(json.dumps(m["body"])))
        for k, v in (extra or {}).items():
            if k not in ("model", "messages", "stream"):
                b[k] = v
        return b

    def chat(self, messages, max_tokens=2000, temperature=0.3, top_p=0.95, extra=None):
        """One non-streamed reply -> Reply. Raises Down / Refused (see the module text)."""
        data = json.dumps(self.body(messages, max_tokens, temperature, top_p, extra), ensure_ascii=False).encode("utf-8")
        t0 = self._clock()
        last = None
        tries = 0
        while True:
            tries += 1
            try:
                key = self._key() if self._key is not None else ""
            except OSError:
                key = ""
            if not key:
                self._count(failed=True, seconds=self._clock() - t0)
                raise Down("key")
            headers = {"Content-Type": "application/json", "Accept": "application/json",
                       "Authorization": "Bearer " + key, "User-Agent": "willtoon-hosted/1"}
            retry_after = None
            try:
                status, raw, hdrs = self._post(self.url, data, headers, self.timeout)
            except (TimeoutError, socket.timeout):
                last = Down("timeout")
            except OSError:
                last = Down("connect")
            else:
                del headers
                if 200 <= status < 300:
                    try:
                        out = json.loads(raw)
                        choice = (out.get("choices") or [{}])[0]
                        msg = choice.get("message") or {}
                        usage = out.get("usage") or {}
                    except (ValueError, AttributeError, TypeError, IndexError, RecursionError):
                        last = Down("server", status, "the answer is not JSON")
                    else:
                        reply = Reply(text=msg.get("content") or "", finish=choice.get("finish_reason"),
                                      tokens_in=_int(usage.get("prompt_tokens")),
                                      tokens_out=_int(usage.get("completion_tokens")),
                                      reasoning=_int((usage.get("completion_tokens_details") or {}).get("reasoning_tokens")),
                                      cached=_int((usage.get("prompt_tokens_details") or {}).get("cached_tokens")),
                                      seconds=round(self._clock() - t0, 3), tries=tries)
                        self._count(reply, seconds=self._clock() - t0)
                        return reply
                else:
                    detail = _scrub(raw.decode("utf-8", "replace") if isinstance(raw, (bytes, bytearray)) else str(raw),
                                    key)
                    if status in (401, 403):
                        self._count(failed=True, seconds=self._clock() - t0)
                        raise Down("key", status, detail)
                    if status == 402:
                        self._count(failed=True, seconds=self._clock() - t0)
                        raise Down("account", status, detail)
                    if status == 404:
                        self._count(failed=True, seconds=self._clock() - t0)
                        raise Down("model", status, detail)
                    if status in (408, 429) or status >= 500:
                        last = Down("busy" if status == 429 else ("timeout" if status == 408 else "server"), status, detail)
                        ra = {k.lower(): v for k, v in (hdrs or {}).items()}.get("retry-after")
                        try:   # only a finite number of seconds >= 0 (-1 / NaN / inf = none: the usual backoff)
                            v = float(ra) if ra is not None else None
                            retry_after = min(v, RETRY_AFTER_MAX) if v is not None and math.isfinite(v) and v >= 0 else None
                        except (TypeError, ValueError):
                            retry_after = None
                    else:
                        low = detail.lower()
                        self._count(failed=True, seconds=self._clock() - t0)
                        raise Refused(status, any(w in low for w in ("context", "too long", "exceed", "maximum")), detail)
            key = ""
            if tries > self.retries:
                break
            wait = retry_after if retry_after is not None else self.backoff[min(tries - 1, len(self.backoff) - 1)]
            if self._clock() - t0 + wait > self.deadline:
                break
            self._sleep(wait)
        self._count(failed=True, seconds=self._clock() - t0)
        raise last


# ---------------------------------------------------------------- the reply's shapes
_FENCE = re.compile(r"^```[A-Za-z0-9_-]*\s*\n?(.*?)\n?```\s*$", re.S)
_THINK = re.compile(r"^\s*<think>.*?</think>\s*", re.S)


def unfence(text):
    """A reply without its ```json fence and a leading <think>…</think> block (thinking is off, but a model may still
    print one). Anything else is left as it is."""
    if not isinstance(text, str):
        return text
    t = _THINK.sub("", text).strip()
    m = _FENCE.match(t)
    return m.group(1).strip() if m else t


def _line(i, x, start=None):
    line = {"id": int(i) if str(i).isdigit() else i, "text": x if isinstance(x, str) else ("" if x is None else str(x))}
    if isinstance(start, str) and start:
        line["start"] = start
    return line


def _names(o):
    v = o.get("names") if isinstance(o, dict) else None
    return v if isinstance(v, list) else []


def norm_lines(text, n=0, ids=None):
    """A page's reply -> the app's own {"lines": [{"id", "start"?, "text"}], "names": [...]} as JSON text, from the shapes
    a model without the JSON grammar answers in (measured 2026-12-07 on hy4-flash and others): a ```json fence; the
    columnar shape {"start": [...], "text": [...]} (lists in piece order: mapped onto the pieces only when the list has
    exactly n entries) or keyed by line id; any one list of {id, text} objects under another wrapper key ("pieces",
    "items"); one object keyed by line id; NDJSON (one object per line). The model's own words are not changed, only the
    wrapper. A reply already in the app's shape, or none of these, is given back unfenced (translate.parse_reply then
    reads what it can; a refusal in plain words gives no lines, which the core marks like any failed line).
    n: the pieces asked (the reply schema's line count); ids: their ids in order (else 1 … n, never guessed when absent)."""
    t = unfence(text)
    if not isinstance(t, str) or not t:
        return t
    try:
        o = json.loads(t, strict=False)    # (a line break written into a text as it is, not escaped: read too)
    except (ValueError, RecursionError):   # RecursionError: JSON nested too deep (a broken reply, not a crash)
        o = None
    if isinstance(o, dict):
        lines = o.get("lines")
        if isinstance(lines, list) and lines and isinstance(lines[0], dict) and "id" in lines[0]:
            return t
        col = o.get("text")
        # a one-piece page answered as the bare line {"id", "start"?, "text"} (hy4-flash, real test page 2026-12-08)
        if not lines and "id" in o and isinstance(col, str):
            return json.dumps({"lines": [_line(o["id"], col, o.get("start"))], "names": _names(o)}, ensure_ascii=False)
        if isinstance(col, list) and not lines and n and len(col) == n and ids and len(ids) == n:
            st = o.get("start") if isinstance(o.get("start"), list) and len(o["start"]) == n else [None] * n
            return json.dumps({"lines": [_line(i, x, s) for i, x, s in zip(ids, col, st)], "names": _names(o)},
                              ensure_ascii=False)
        if isinstance(col, dict) and col and not lines:
            st = o.get("start") if isinstance(o.get("start"), dict) else {}
            return json.dumps({"lines": [_line(k, x, st.get(k)) for k, x in col.items()], "names": _names(o)},
                              ensure_ascii=False)
        lists = [v for k, v in o.items() if k != "names" and isinstance(v, list) and v and isinstance(v[0], dict)
                 and "id" in v[0] and "text" in v[0]]
        if lists:
            return json.dumps({"lines": [x for x in lists[0] if isinstance(x, dict) and "id" in x and "text" in x],
                               "names": _names(o)}, ensure_ascii=False)
        keyed = {k: v for k, v in o.items() if k != "names"}
        if keyed and all(str(k).isdigit() for k in keyed):
            out = []
            for k, v in keyed.items():
                if isinstance(v, dict):
                    out.append(_line(k, v.get("text"), v.get("start")))
                elif isinstance(v, str):
                    out.append(_line(k, v))
            if out:
                return json.dumps({"lines": out, "names": _names(o)}, ensure_ascii=False)
        return t
    if isinstance(o, list):   # the lines as a bare JSON list of {id, text} objects
        got = [x for x in o if isinstance(x, dict) and "id" in x and isinstance(x.get("text"), str)]
        if got:
            return json.dumps({"lines": [_line(x["id"], x["text"], x.get("start")) for x in got], "names": []},
                              ensure_ascii=False)
        return t
    if o is None:
        got = []
        for raw in t.splitlines():
            raw = raw.strip().rstrip(",")
            if not raw.startswith("{"):
                continue
            try:
                x = json.loads(raw)
            except (ValueError, RecursionError):
                continue
            if isinstance(x, dict) and "id" in x and "text" in x:
                got.append(x)
        if got:
            return json.dumps({"lines": got, "names": []}, ensure_ascii=False)
    return t


def _schema_count(schema):
    try:
        n = schema["properties"]["lines"]["minItems"]
    except (KeyError, TypeError):
        return 0
    return n if isinstance(n, int) and n > 0 else 0


PIECES_HEAD = "Text pieces of this page:\n"   # = transapp.translate.PIECES_HEAD (the test compares them)


def _ids_of(messages):
    """The piece ids of a page request, in order: the JSON objects after PIECES_HEAD in its user text (translate.pieces,
    one per line). Only used to map a columnar reply onto its pieces; None when they cannot be read for sure."""
    for m in messages or []:
        if not isinstance(m, dict) or m.get("role") != "user":
            continue
        c = m.get("content")
        texts = [c] if isinstance(c, str) else [p.get("text", "") for p in c or [] if isinstance(p, dict)]
        for t in texts:
            if not isinstance(t, str) or PIECES_HEAD not in t:
                continue
            ids = []
            for raw in t.rsplit(PIECES_HEAD, 1)[1].splitlines():
                try:
                    p = json.loads(raw)
                except (ValueError, RecursionError):
                    return None
                if not isinstance(p, dict) or not isinstance(p.get("id"), int):
                    return None
                ids.append(p["id"])
            return ids or None
    return None


_TURN, _TURN_MU = [0, None], threading.Lock()


def _turn():
    """The Hy4 requests' turn-taker for this process: a semaphore of SLOTS (made again when SLOTS is changed)."""
    with _TURN_MU:
        n = max(1, int(SLOTS))
        if _TURN[0] != n:
            _TURN[:] = [n, threading.BoundedSemaphore(n)]
        return _TURN[1]


class Router:
    """The core's translator object (transapp/llm.py Llm) for one Hy4 project: `complete()` of the requests named in
    `names` goes to Hy4 (reply normalised); everything else is `base`'s, unchanged (reading, the finder, start / stop of
    the local model, its context and token counts: the core's request guard keeps measuring against the local model's
    context, which is the smaller one). Set it for one task and put `base` back in the task's `finally`.
    A Down goes to the caller (the project pauses), and so does a Refused that names the context (the core
    asks again in smaller parts: translate.too_long_for_context). Any other Refused (Hy4 would not answer this
    request) answers "" and is counted (usage "refused"): the core then treats it as a reply with no lines, asks again,
    and a line still without a translation stays empty and marked in the lines list, never a silently empty project
    nor a project failed for one page."""

    def __init__(self, base, client, names=TRANSLATE_NAMES):
        self.__dict__["_base"] = base
        self.__dict__["client"] = client
        self.__dict__["names"] = tuple(names)
        self.__dict__["translator"] = client.model

    def __getattr__(self, name):
        return getattr(self.__dict__["_base"], name)

    def __setattr__(self, name, value):   # the core sets e.g. want_ctx on its translator: it belongs to the base
        setattr(self.__dict__["_base"], name, value)

    def __repr__(self):
        return f"<fireworks.Router {self.client.model} over {self._base!r}>"

    def complete(self, messages, max_tokens=2000, schema=None, name="reply", timeout=900, temperature=0.3):
        if name not in self.names:
            return self._base.complete(messages, max_tokens=max_tokens, schema=schema, name=name, timeout=timeout,
                                       temperature=temperature)
        try:
            with _turn():   # (SLOTS at a time. A request waiting for its turn sees a Stop only once it has had it:
                # at worst one request in flight, retries included (DEADLINE), and then its own)
                reply = self.client.chat(messages, max_tokens=max_tokens, temperature=temperature)
        except Refused as e:
            if e.too_long:
                raise
            self.client.note_refused()
            return ""
        if name == "comic_page":
            return norm_lines(reply.text, _schema_count(schema), _ids_of(messages))
        return unfence(reply.text)
