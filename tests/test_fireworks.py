# SPDX-License-Identifier: AGPL-3.0-only
"""deploy/fireworks.py: the Hy4 client's request body (thinking off, no grammar, no key), its replies and
counts, the reply shapes norm_lines turns into the app's lines, retries with a cap (connect / timeout / 429 / 5xx), the
errors at once (401 / 402 / 403 / 404, a missing key), Refused with the context rule the core reads, no key in any str /
repr / detail, the key sources (environment taken out, file read per request), and the Router the core sees. Made-up
text; a stand-in transport and a stand-in HTTP server on 127.0.0.1; no network. Usage: <python> tests/test_fireworks.py"""
import http.server
import json
import os
import socket
import sys
import threading
import time

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..")))
from tests.fake_llm import Check, tmp_root  # noqa: E402
from deploy import fireworks as fw  # noqa: E402
from transapp import translate  # noqa: E402

check = Check()
root = tmp_root("fireworks_")
KEY = "fwKEY-made-up-0123456789abcdef"


def ok_body(text, tin=100, tout=20, finish="stop", reasoning=0):
    return json.dumps({"choices": [{"message": {"content": text}, "finish_reason": finish}],
                       "usage": {"prompt_tokens": tin, "completion_tokens": tout,
                                 "completion_tokens_details": {"reasoning_tokens": reasoning},
                                 "prompt_tokens_details": {"cached_tokens": 7}}}).encode()


class Script:
    """A stand-in transport: answers from a list; records each request (headers, body) and every sleep."""

    def __init__(self, answers):
        self.answers = list(answers)
        self.seen = []
        self.sleeps = []
        self.now = 0.0

    def post(self, url, data, headers, timeout):
        self.seen.append({"url": url, "body": json.loads(data), "headers": dict(headers), "timeout": timeout})
        a = self.answers.pop(0)
        if isinstance(a, BaseException):
            raise a
        return a

    def sleep(self, s):
        self.sleeps.append(s)
        self.now += s

    def clock(self):
        return self.now


def client(answers, key=KEY, **kw):
    s = Script(answers)
    c = fw.Client((lambda: key) if key is not None else None, transport=s.post, sleep=s.sleep, clock=s.clock, **kw)
    return c, s


def no_key_in(*things):
    return all(KEY not in str(t) and KEY not in repr(t) for t in things)


MSGS = [{"role": "system", "content": "rules"}, {"role": "user", "content": [{"type": "text", "text": "pieces"}]}]

# ---- the request body
c, s = client([(200, ok_body('{"lines": [{"id": 1, "start": "Hi", "text": "Hallo"}], "names": []}'), {})])
r = c.chat(MSGS, max_tokens=321, temperature=0.6)
b = s.seen[0]["body"]
check(b["model"] == "accounts/fireworks/models/hy4-flash" and b["max_tokens"] == 321 and b["temperature"] == 0.6
      and b["top_p"] == 0.95 and b["stream"] is False, "body: model hy4-flash, max_tokens, temperature, top_p, no stream")
check(b["chat_template_kwargs"] == {"enable_thinking": False}, "body: thinking off")
check("response_format" not in b and KEY not in json.dumps(b), "body: no JSON grammar, no key")
check(s.seen[0]["headers"]["Authorization"] == "Bearer " + KEY and s.seen[0]["url"] == fw.URL,
      "the key goes only in the Authorization header, to the Fireworks URL")
check(s.seen[0]["timeout"] == fw.TIMEOUT, "the per-try timeout is passed to the transport")
check(r.text.startswith('{"lines"') and r.finish == "stop" and r.tokens_in == 100 and r.tokens_out == 20 and r.cached == 7
      and r.tries == 1, "a good reply: text, finish, token counts, one try")
check("Hallo" not in repr(r), "a Reply's repr holds counts only, never its text")
check(c.usage() == {"calls": 1, "failed": 0, "refused": 0, "tokens_in": 100, "tokens_out": 20, "reasoning": 0,
                    "cached": 7, "seconds": 0.0}, "usage: one call, its tokens")
b2 = c.body(MSGS, extra={"model": "other", "stream": True, "seed": 4})
check(b2["model"] == fw.MODELS["hy4"]["id"] and b2["stream"] is False and b2["seed"] == 4,
      "extra fields are added, but never replace model / messages / stream")

# ---- retries with a cap
c, s = client([(503, b"busy", {}), (200, ok_body("{}"), {})])
r = c.chat(MSGS)
check(r.tries == 2 and s.sleeps == [2.0], "503 then 200: answered on the 2nd try after 2 s")
c, s = client([(503, b"x", {}), (502, b"x", {}), (500, b"x", {})])
try:
    c.chat(MSGS)
    check(False, "three 5xx: Down")
except fw.Down as e:
    check(e.kind == "server" and e.status == 500 and len(s.seen) == 3 and s.sleeps == [2.0, 6.0],
          "three 5xx: Down('server') after 3 tries (2 s, 6 s between)")
    check(str(e).startswith("Hy4 Flash is not reachable right now"), "Down's sentence: 'Hy4 Flash is not reachable right now (…)'")
check(c.usage()["failed"] == 1 and c.usage()["calls"] == 0, "usage: a request given up counts as failed, no tokens")
c, s = client([(429, b"slow down", {"Retry-After": "5"}), (200, ok_body("{}"), {})])
c.chat(MSGS)
check(s.sleeps == [5.0], "429 with Retry-After 5: waits 5 s")
c, s = client([(429, b"", {"retry-after": "999"}), (200, ok_body("{}"), {})])
c.chat(MSGS)
check(s.sleeps == [float(fw.RETRY_AFTER_MAX)], "a long Retry-After is cut to RETRY_AFTER_MAX")
for bad in ("-1", "NaN", "inf", "-inf", "soon"):   # never a raw ValueError from time.sleep
    c, s = client([(429, b"", {"Retry-After": bad}), (200, ok_body("{}"), {})])
    c.chat(MSGS)
    check(s.sleeps == [2.0], f"a Retry-After of {bad!r} is no number of seconds: the usual 2 s backoff")
DEEP = "[" * 200000 + "]" * 200000   # JSON nested too deep for the parser
c, s = client([(200, DEEP.encode(), {}), (200, ok_body("{}"), {})])
check(c.chat(MSGS).tries == 2, "a 2xx body nested too deep is retried like one that is no JSON (no RecursionError)")
try:
    out = fw.norm_lines(DEEP, 1)
    check(isinstance(out, str), "norm_lines on a reply nested too deep: given back, no RecursionError")
except RecursionError:
    check(False, "norm_lines on a reply nested too deep: given back, no RecursionError")
c, s = client([(429, b"", {}), (429, b"", {}), (429, b"", {})])
try:
    c.chat(MSGS)
except fw.Down as e:
    check(e.kind == "busy", "three 429: Down('busy')")
c, s = client([TimeoutError("t"), socket.timeout("t"), TimeoutError("t")])
try:
    c.chat(MSGS)
except fw.Down as e:
    check(e.kind == "timeout" and len(s.seen) == 3, "three timeouts: Down('timeout') after 3 tries")
c, s = client([ConnectionRefusedError("no"), OSError("net down"), ConnectionResetError("reset")])
try:
    c.chat(MSGS)
except fw.Down as e:
    check(e.kind == "connect" and len(s.seen) == 3, "three connection errors: Down('connect')")
c, s = client([(408, b"", {}), (200, ok_body("{}"), {})])
check(c.chat(MSGS).tries == 2, "408 is retried")
c, s = client([(200, b"<html>gateway</html>", {}), (200, ok_body("{}"), {})])
check(c.chat(MSGS).tries == 2, "a 2xx whose body is no JSON is retried like a server fault")
c, s = client([(503, b"", {})] * 3, retries=0)
try:
    c.chat(MSGS)
except fw.Down:
    check(len(s.seen) == 1 and s.sleeps == [], "retries=0: one try, no wait")
c, s = client([(503, b"", {}), (503, b"", {}), (503, b"", {})], deadline=5)
try:
    c.chat(MSGS)
except fw.Down:
    check(len(s.seen) == 2 and s.sleeps == [2.0], "deadline 5 s: no try starts past it (2 tries, the 6 s wait skipped)")

# ---- errors at once
for status, kind in ((401, "key"), (403, "key"), (402, "account"), (404, "model")):
    c, s = client([(status, ('{"error": "bad token ' + KEY + '", "auth": "Bearer ' + KEY + '"}').encode(), {})])
    try:
        c.chat(MSGS)
        check(False, f"{status}: Down")
    except fw.Down as e:
        check(e.kind == kind and len(s.seen) == 1 and s.sleeps == [], f"{status}: Down('{kind}') at once, no retry")
        check(no_key_in(e, e.detail) and "[key]" in e.detail and "bad token" not in str(e),
              f"{status}: the key echoed by the server is taken out of .detail; str() holds no server words")
c, s = client([], key=None)
try:
    c.chat(MSGS)
except fw.Down as e:
    check(e.kind == "key" and s.seen == [], "no key source: Down('key'), nothing sent")
c, s = client([], key="")
try:
    c.chat(MSGS)
except fw.Down as e:
    check(e.kind == "key" and s.seen == [], "an empty key: Down('key'), nothing sent")
c = fw.Client(fw.key_from_file(os.path.join(root, "no-such-key")), transport=lambda *a: (200, ok_body("{}"), {}))
try:
    c.chat(MSGS)
except fw.Down as e:
    check(e.kind == "key", "a missing key file: Down('key')")

# ---- Refused (not an outage)
c, s = client([(400, b'{"error": "prompt is too long: exceeds the maximum context length"}', {})])
try:
    c.chat(MSGS)
except fw.Refused as e:
    check(e.too_long and e.status == 400 and len(s.seen) == 1, "400 naming the context: Refused(too_long), no retry")
    check(translate.too_long_for_context(e), "the core's too_long_for_context reads it (asks in halves)")
    check(not isinstance(e, fw.Down), "Refused is not Down (no pause, no question)")
c, s = client([(422, b'{"error": "invalid image"}', {})])
try:
    c.chat(MSGS)
except fw.Refused as e:
    check(not e.too_long and not translate.too_long_for_context(e) and "invalid image" not in str(e),
          "422 other: Refused, not too long, no server words in str()")

# ---- no key anywhere
held = fw.key_from_env({"WILLTOON_FIREWORKS_KEY": " " + KEY + "\n"})
check(held() == KEY and no_key_in(held), "key_from_env: the key held, trimmed; no repr / str shows it")
env = {"WILLTOON_FIREWORKS_KEY": KEY, "OTHER": "1"}
fw.key_from_env(env)
check("WILLTOON_FIREWORKS_KEY" not in env and env == {"OTHER": "1"}, "key_from_env takes the key OUT of the environment")
check(fw.key_from_env({}) is None and fw.key_from_env({"WILLTOON_FIREWORKS_KEY": "  "}) is None,
      "key_from_env: unset / blank -> None")
c, _s = client([])
check(no_key_in(c, fw.Router(object(), c)), "Client / Router repr: no key")
kf = os.path.join(root, "key")
with open(kf, "w") as f:
    f.write(KEY + "\n")
seen = []
c = fw.Client(fw.key_from_file(kf), transport=lambda u, d, h, t: (seen.append(h["Authorization"]), (200, ok_body("{}"), {}))[1])
c.chat(MSGS)
with open(kf, "w") as f:
    f.write("fwKEY-second\n")
c.chat(MSGS)
check(seen == ["Bearer " + KEY, "Bearer fwKEY-second"], "key_from_file: read inside each request, never kept")

# ---- reply shapes -> the app's lines
APP = '{"lines": [{"id": 3, "start": "He", "text": "Hallo"}], "names": []}'
check(fw.norm_lines(APP, 1, [3]) == APP, "the app's own shape: unchanged")
check(json.loads(fw.norm_lines("```json\n" + APP + "\n```", 1, [3])) == json.loads(APP), "a ```json fence: taken off")
check(json.loads(fw.norm_lines("<think>\n…\n</think>\n" + APP, 1, [3])) == json.loads(APP), "a leading <think> block: taken off")
got = json.loads(fw.norm_lines('{"start": ["He", "Ok"], "text": ["Hallo", "Gut"]}', 2, [3, 5]))
check(got["lines"] == [{"id": 3, "start": "He", "text": "Hallo"}, {"id": 5, "start": "Ok", "text": "Gut"}],
      "columnar lists: mapped onto the pieces in order")
check(fw.norm_lines('{"text": ["Hallo"]}', 2, [3, 5]) == '{"text": ["Hallo"]}',
      "columnar lists of the wrong length: left (never guessed)")
check(fw.norm_lines('{"text": ["Hallo", "Gut"]}', 2, None) == '{"text": ["Hallo", "Gut"]}',
      "columnar lists without the piece ids: left (never guessed)")
got = json.loads(fw.norm_lines('{"text": {"3": "Hallo", "5": "Gut"}, "start": {"3": "He"}}', 2))
check(got["lines"] == [{"id": 3, "start": "He", "text": "Hallo"}, {"id": 5, "text": "Gut"}], "columnar keyed by id")
got = json.loads(fw.norm_lines('{"pieces": [{"id": 3, "text": "Hallo"}], "names": [{"src": "A", "tr": "B"}]}', 1))
check(got == {"lines": [{"id": 3, "text": "Hallo"}], "names": [{"src": "A", "tr": "B"}]}, "another wrapper key; names kept")
got = json.loads(fw.norm_lines('{"3": {"start": "He", "text": "Hallo"}, "5": "Gut"}', 2))
check(got["lines"] == [{"id": 3, "start": "He", "text": "Hallo"}, {"id": 5, "text": "Gut"}], "one object keyed by line id")
got = json.loads(fw.norm_lines('{"id": 3, "text": "Hallo"}\n{"id": 5, "text": "Gut"}', 2))
check([x["id"] for x in got["lines"]] == [3, 5], "NDJSON: one object per line")
got = json.loads(fw.norm_lines('{"id": 1, "start": "He", "text": "Hallo"}', 1, [1]))
check(got == {"lines": [{"id": 1, "start": "He", "text": "Hallo"}], "names": []},
      "a one-piece page answered as the bare line {id, start, text} (seen on a real test page): wrapped")
d = translate.parse_reply(fw.norm_lines('{"id": 1, "text": "Hallo"}', 1, [1]))
check(d and d["lines"] == [{"id": 1, "text": "Hallo"}], "…the core's parse_reply reads that one line")
got = json.loads(fw.norm_lines('[{"id": 3, "text": "Hallo"}, {"id": 5, "start": "Ok", "text": "Gut"}]', 2))
check(got["lines"] == [{"id": 3, "text": "Hallo"}, {"id": 5, "start": "Ok", "text": "Gut"}], "a bare JSON list of lines: wrapped")
check(fw.norm_lines('{"id": 1, "text": ["Hallo"]}', 1) == '{"id": 1, "text": ["Hallo"]}' and fw.norm_lines("[1, 2]", 2) == "[1, 2]",
      "…not an object whose text is no string, nor a list of no lines")
REFUSAL ="I'm sorry, but I can't help with this request."
check(fw.norm_lines(REFUSAL, 2, [3, 5]) == REFUSAL and translate.parse_reply(fw.norm_lines(REFUSAL, 2)) is None,
      "a refusal in plain words: left as it is (the core reads no lines from it)")
check(fw.norm_lines("", 2) == "" and fw.unfence("```\n{}\n```") == "{}", "an empty reply stays empty; unfence")
for shape in ('{"start": ["He", "Ok"], "text": ["Hallo", "Gut"]}', '{"3": "Hallo", "5": "Gut"}',
              '```json\n{"lines": [{"id": 3, "text": "Hallo"}, {"id": 5, "text": "Gut"}]}\n```'):
    d = translate.parse_reply(fw.norm_lines(shape, 2, [3, 5]))
    check(d and [x["id"] for x in d["lines"]] == [3, 5] and not d.get("partial"),
          "the core's parse_reply reads it whole: " + shape[:30])

# ---- the Router the core sees
check(fw.PIECES_HEAD == translate.PIECES_HEAD, "PIECES_HEAD = transapp.translate.PIECES_HEAD")


class Base:
    vision, mode, model = True, "managed", "local-gemma"

    def __init__(self):
        self.calls = []
        self.want_ctx = None

    def complete(self, messages, max_tokens=2000, schema=None, name="reply", timeout=900, temperature=0.3):
        self.calls.append(name)
        return '{"blocks": []}'

    def context_size(self):
        return 32768


units = [{"id": 3, "src": "made-up one", "kind": "speech"}, {"id": 5, "src": "made-up two", "kind": "speech"}]
msgs = translate.page_messages(units, "en", "ko", {}, same_page='{"id": 9, "text": "context"}')
check(fw._ids_of(msgs) == [3, 5], "the piece ids are read from the core's own page request (context lines ignored)")
base = Base()
c, s = client([(200, ok_body('{"start": ["ma", "ma"], "text": ["하나", "둘"]}'), {})])
rt = fw.Router(base, c)
out = rt.complete(msgs, 999, translate.schema_for(2), "comic_page")
d = translate.parse_reply(out)
check([(x["id"], x["text"]) for x in d["lines"]] == [(3, "하나"), (5, "둘")] and base.calls == [],
      "comic_page -> Hy4; the columnar reply mapped onto pieces 3 and 5")
check(s.seen[0]["body"]["max_tokens"] == 999 and s.seen[0]["body"]["messages"] == msgs,
      "the core's messages (picture parts included as given) and answer room go to Hy4 unchanged")
# a piece shown with a line break goes to Hy4 with it, and a break in Hy4's answer never costs the line: escaped or
# as it is (Hy4 answers without the JSON grammar), in the app's own shape or in another one
zu = [{"id": 3, "src": "真奇怪你的鞋子都濕了", "shown": "真奇怪\n你的鞋子都濕了", "kind": "speech", "bubble": 1},
      {"id": 5, "src": "快進來", "kind": "speech", "bubble": 1}]
zm = translate.page_messages(zu, "zh-hant", "en", {"picture": False})
zt = ("How strange.\nYour shoes are wet.", "Come in.")
zs = {"own": {"lines": [{"id": 3, "text": zt[0], "start": "真奇怪"}, {"id": 5, "text": zt[1], "start": "快進來"}], "names": []},
      "columns": {"start": ["真奇怪", "快進來"], "text": list(zt)}, "other key": {"pieces": [{"id": 3, "text": zt[0]}, {"id": 5, "text": zt[1]}]},
      "by id": {"3": zt[0], "5": zt[1]}, "bare list": [{"id": 3, "text": zt[0]}, {"id": 5, "text": zt[1]}]}
zq = "".join(m["content"] if isinstance(m["content"], str) else "".join(p.get("text", "") for p in m["content"]) for m in zm)
check(fw._ids_of(zm) == [3, 5] and translate.BREAKS_HEAD in zq and json.dumps(zu[0]["shown"], ensure_ascii=False) in zq,
      "a piece shown with a break: Hy4 is shown it, and its request is read the same way")
for shape, o in zs.items():
    for how in ("\\n", "\n"):
        zc, _s = client([(200, ok_body("```json\n" + json.dumps(o, ensure_ascii=False).replace("\\n", how) + "\n```"), {})])
        zd = translate.parse_reply(fw.Router(Base(), zc).complete(zm, 999, translate.schema_for(2), "comic_page"))
        zr = translate.collect(zd, zu, {"src": "zh-hant", "dst": "en"})["units"]
        check([zr["3"]["tr"], zr["5"]["tr"]] == ["How strange. Your shoes are wet.", "Come in."],
              f"Hy4, {shape}, a break written as {how!r}: both lines, each one line ({zr['3']['tr']!r}, {zr['5']['tr']!r})")
check(rt.complete(msgs, 100, translate.READ_SCHEMA, "page_read") == '{"blocks": []}' and base.calls == ["page_read"],
      "page_read -> the local model")
check(rt.complete(msgs, 100, None, "page_pieces") and base.calls == ["page_read", "page_pieces"],
      "page_pieces -> the local model")
check(rt.vision and rt.mode == "managed" and rt.model == "local-gemma" and rt.context_size() == 32768
      and rt.translator == "hy4", "other attributes are the base's (vision, mode, model, context)")
rt.want_ctx = 4096
check(base.want_ctx == 4096 and "want_ctx" not in rt.__dict__, "an attribute the core sets goes to the base")
c, s = client([(503, b"", {})] * 3)
try:
    fw.Router(base, c).complete(msgs, 100, translate.schema_for(2), "comic_page")
    check(False, "a Hy4 outage reaches the caller")
except fw.Down:
    check(True, "a Hy4 outage reaches the caller as Down (the core fails the run with its sentence)")
c, s = client([(200, ok_body('```json\n{"plan": 1}\n```'), {})])
check(fw.Router(base, c, names=("comic_page", "art_plan")).complete(msgs, 100, None, "art_plan") == '{"plan": 1}',
      "another request name given in names (the planner): unfenced reply")
check(fw.HY4_NAMES == ("comic_page", "art_plan"), "HY4_NAMES: the translations and the artwork plan")
# a refusal that is no outage: "" to the core (no lines -> asked again -> lines left empty and marked), counted
c, s = client([(400, b'{"error": "the request was rejected by the content policy"}', {})])
out = fw.Router(base, c).complete(msgs, 100, translate.schema_for(2), "comic_page")
check(out == "" and translate.parse_reply(out) is None and c.usage()["refused"] == 1 and c.usage()["failed"] == 1
      and len(s.seen) == 1, "a 400 refusal: the core gets an empty reply (no lines), counted as refused, no retry")
c, s = client([(400, b'{"error": "rejected"}', {})])
check(fw.Router(base, c, names=fw.HY4_NAMES).complete(msgs, 100, None, "art_plan") == "",
      "the planner's refused request: an empty reply (the planner's own fallback takes it)")
c, s = client([(400, b'{"error": "prompt is too long: exceeds the maximum context length"}', {})])
try:
    fw.Router(base, c).complete(msgs, 100, translate.schema_for(2), "comic_page")
    check(False, "a too-long request reaches the caller")
except fw.Refused as e:
    check(e.too_long and translate.too_long_for_context(e) and c.usage()["refused"] == 0,
          "a request too long for the context reaches the core (it asks again in parts), not counted as refused")

# ---- ⚡ at most fw.SLOTS Hy4 requests at once (the card's 4 request slots stay for the local model's requests)


class SlowClient:
    """A stand-in client: each chat takes a while; counts how many run at once (no network)."""
    model = "hy4"

    def __init__(self, wait=0.15, fail=False):
        self.wait, self.fail, self.now, self.most, self.mu = wait, fail, 0, 0, threading.Lock()

    def chat(self, messages, max_tokens=2000, temperature=0.3):
        with self.mu:
            self.now += 1
            self.most = max(self.most, self.now)
        try:
            time.sleep(self.wait)
            if self.fail:
                raise fw.Down("busy", 429)
            return fw.Reply('{"plan": 1}')
        finally:
            with self.mu:
                self.now -= 1


def side_by_side(rt, name, n=8):
    out = []
    ths = [threading.Thread(target=lambda: out.append(_try(rt, name))) for _ in range(n)]
    for t in ths:
        t.start()
    for t in ths:
        t.join(10)
    return out


def _try(rt, name):
    try:
        return rt.complete(msgs, 100, None, name)
    except fw.Down as e:
        return e


check(fw.SLOTS == 2, "SLOTS = 2 (Hy4 requests at once per process)")
sc = SlowClient()
out = side_by_side(fw.Router(Base(), sc, names=fw.HY4_NAMES), "art_plan")
check(sc.most == 2 and out == ['{"plan": 1}'] * 8, f"8 Hy4 requests side by side: never more than 2 at once ({sc.most})")
sc2 = SlowClient()   # (one counter for both Routers: how many Hy4 requests run at once in the process)
ra, rb = fw.Router(Base(), sc2, names=fw.HY4_NAMES), fw.Router(Base(), sc2, names=fw.HY4_NAMES)
ths = [threading.Thread(target=_try, args=(r, "art_plan")) for r in (ra, rb) * 3]
for t in ths:
    t.start()
for t in ths:
    t.join(10)
check(sc2.most == 2, f"two Routers in one process share the 2 ({sc2.most} at once)")


class SlowBase(Base):
    def __init__(self):
        super().__init__()
        self.now, self.most, self.mu = 0, 0, threading.Lock()

    def complete(self, messages, max_tokens=2000, schema=None, name="reply", timeout=900, temperature=0.3):
        with self.mu:
            self.now += 1
            self.most = max(self.most, self.now)
        time.sleep(0.15)
        with self.mu:
            self.now -= 1
        return '{"blocks": []}'


sb = SlowBase()
side_by_side(fw.Router(sb, SlowClient(), names=fw.HY4_NAMES), "page_read")
check(sb.most >= 4, f"the local model's requests are not held to 2 ({sb.most} at once)")
sf = SlowClient(wait=0.05, fail=True)
out = side_by_side(fw.Router(Base(), sf, names=fw.HY4_NAMES), "art_plan", n=6)
check(all(isinstance(e, fw.Down) for e in out) and len(out) == 6, "an outage: every request gets its Down")
sc4 = SlowClient()
out = side_by_side(fw.Router(Base(), sc4, names=fw.HY4_NAMES), "art_plan", n=4)
check(sc4.most == 2 and len(out) == 4, "…and the turns were given back (2 at once again after the failures)")
old = fw.SLOTS
fw.SLOTS = 3
sc5 = SlowClient()
side_by_side(fw.Router(Base(), sc5, names=fw.HY4_NAMES), "art_plan", n=9)
fw.SLOTS = old
check(sc5.most == 3, f"SLOTS changed: the new number holds ({sc5.most})")


# ---- the real HTTP path (urllib) against a stand-in server on 127.0.0.1
class H(http.server.BaseHTTPRequestHandler):
    mode = "ok"
    auth = []

    def log_message(self, *a):
        pass

    def do_POST(self):
        n = int(self.headers.get("Content-Length") or 0)
        self.rfile.read(n)
        H.auth.append(self.headers.get("Authorization"))
        if H.mode == "slow":
            time.sleep(1.5)
        code, body = (200, ok_body(APP)) if H.mode in ("ok", "slow") else (503, b'{"error": "overloaded"}')
        try:
            self.send_response(code)
            self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)
        except OSError:
            pass


srv = http.server.ThreadingHTTPServer(("127.0.0.1", 0), H)
threading.Thread(target=srv.serve_forever, daemon=True).start()
url = f"http://127.0.0.1:{srv.server_address[1]}/inference/v1/chat/completions"
c = fw.Client(lambda: KEY, url=url, timeout=5, sleep=lambda s: None)
check(c.chat(MSGS).text == APP and H.auth == ["Bearer " + KEY], "urllib: a real HTTP answer read; the key in its header")
H.mode = "down"
try:
    c.chat(MSGS)
except fw.Down as e:
    check(e.kind == "server" and e.status == 503 and "overloaded" in e.detail, "urllib: 503 x3 -> Down('server')")
H.mode = "slow"
c2 = fw.Client(lambda: KEY, url=url, timeout=0.3, retries=1, sleep=lambda s: None)
try:
    c2.chat(MSGS)
    check(False, "urllib: a silent server -> Down('timeout')")
except fw.Down as e:
    check(e.kind == "timeout", "urllib: a silent server -> Down('timeout')")
srv.shutdown()
srv.server_close()
dead = socket.socket()
dead.bind(("127.0.0.1", 0))
port = dead.getsockname()[1]
dead.close()
c3 = fw.Client(lambda: KEY, url=f"http://127.0.0.1:{port}/v1", timeout=2, retries=1, sleep=lambda s: None)
try:
    c3.chat(MSGS)
except fw.Down as e:
    check(e.kind == "connect" and no_key_in(e, e.detail), "urllib: nothing listening -> Down('connect'), no key in it")

check.done()
