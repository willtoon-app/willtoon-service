# SPDX-License-Identifier: AGPL-3.0-only
"""The sign-in e-mails (deploy/EMAIL_TEMPLATES.md) in the page's 15 languages: every template has a part for each, English
for anything else; every part keeps the file's rules (code and link, "1 hour", no picture, no other address, the code never
in the subject). The templates are Go's; the few actions they use are read here. No network.
Usage: <python> tests/test_deploy_mail_langs.py"""
import os
import re
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.abspath(os.path.join(HERE, ".."))
sys.path.insert(0, REPO)
from tests.fake_llm import Check  # noqa: E402

check = Check()


def read(rel):
    with open(os.path.join(REPO, rel), encoding="utf-8") as f:
        return f.read()


def render(tpl, data):
    """The template's text for `data`: if / else if / else / end with eq, the two kinds of variables, print. Anything else fails."""
    out, stack, names = [], [], {}

    def value(x):
        if x.startswith('"'):
            return x[1:-1]
        if x.startswith("$"):
            return names[x]
        v = data
        for k in x.strip(".").split("."):
            v = v.get(k) if isinstance(v, dict) else None
        return v

    def shown(v):
        return "<nil>" if v is None else str(v)

    for part in re.split(r"(\{\{.*?\}\})", tpl, flags=re.S):
        if not part.startswith("{{"):
            if all(s[0] for s in stack):
                out.append(part)
            continue
        a = part[2:-2].strip()
        live = all(s[0] for s in stack)
        m = re.fullmatch(r'(else )?if eq (\S+) (".*?")', a)
        if m:
            if m.group(1):
                above = all(s[0] for s in stack[:-1])
                now = above and not stack[-1][1] and value(m.group(2)) == value(m.group(3))
                stack[-1] = [now, stack[-1][1] or now]
            else:
                now = live and value(m.group(2)) == value(m.group(3))
                stack.append([now, now])
        elif a == "else":
            stack[-1] = [not stack[-1][1], True]
        elif a == "end":
            stack.pop()
        elif a.startswith("/*"):
            pass
        elif re.fullmatch(r"\$\w+ :?= print \S+", a):
            if live:
                names[a.split()[0]] = shown(value(a.split()[-1]))
        elif re.fullmatch(r'\$\w+ :?= (\.\w+|".*")', a):
            if live:
                names[a.split()[0]] = value(a.split("= ", 1)[1])
        elif re.fullmatch(r"\.\w+|\$\w+", a):
            if live:
                out.append(shown(value(a)))
        else:
            raise ValueError("an action this test does not know: " + part)
    if stack:
        raise ValueError("an if without its end")
    return "".join(out)


page = sorted(set(re.findall(r'data-lang-pack="([a-z-]+)"', read("web/index.html"))) | {"en", "ja", "ko"})
check(len(page) == 15, f"the page has 15 languages ({len(page)})")

md = read("deploy/EMAIL_TEMPLATES.md")
blocks = {}
for n in (1, 2, 3):
    sec = re.search(r"^## %d\. .*?(?=^## \d\. )" % n, md, re.S | re.M).group(0)
    blocks[n] = [b.strip() for b in re.findall(r"```[a-z]*\n(.*?)```", sec, re.S)]
blocks[2].insert(0, blocks[1][0])   # "the same line as in section 1"
LINK = 'https://page.example/#token_hash=HASH&type=email'
base = {"Token": "123456", "TokenHash": "HASH", "RedirectTo": "https://page.example/", "SiteURL": "https://site.example",
        "Provider": "google", "Email": "reader@example.test"}

for n, (subject, body) in blocks.items():
    kind = {1: "sign-in", 2: "first sign-in", 3: "method added"}[n]
    check("\n" not in subject, f"{kind}: the subject is one line")
    check(len(subject.encode()) < 5000 and len(body.encode()) < 100000, f"{kind}: far below a million bytes")
    seen = {}
    for lang in page:
        d = {**base, "Data": {"lang": lang}}
        s, b = render(subject, d), render(body, d).strip()
        seen[lang] = (s, b)
        ok = b.startswith(f'<div lang="{lang}">') and b.count("<div") == 1 and b.endswith("</div>")
        ok = ok and "{{" not in s + b and "<nil>" not in s + b and "Willtoon" in s and "123456" not in s and "\n" not in s
        ok = ok and "<img" not in b and "reader@example.test" not in b and b.count("<p") == b.count("</p>")
        if n < 3:
            ok = ok and b.count("123456") == 1 and re.findall(r'href="([^"]*)"', b) == [LINK]
            left = b.replace("123456", "").replace("28px", "").replace("4px", "").replace("16px", "").replace("13px", "")
            ok = ok and len(re.findall(r"(?<![\w#])1(?!\d)", left.replace("#555", ""))) == (2 if lang == "ja" else 1)   # ja: "1 回", "1 時間"
        else:
            ok = ok and "Google" in b and "YOUR-SUPPORT-ADDRESS" in b and "href" not in b
        check(ok, f"{kind}, {lang}: its own part, whole, by the rules")
    check(len({s for s, _ in seen.values()}) == 15 and len({b for _, b in seen.values()}) == 15, f"{kind}: 15 different texts")
    for odd in (None, "", "xx", "EN", "zh", 5, True, ["ja"]):
        d = {**base, "Data": {} if odd is None else {"lang": odd}}
        check((render(subject, d), render(body, d).strip()) == seen["en"], f"{kind}, lang {odd!r}: English")
    if n == 3:
        check("Kakao" in render(body, {**base, "Provider": "kakao", "Data": {"lang": "de"}}), "method added: Kakao by its name")

one, first = blocks[1][1], blocks[2][1]
check(all(render(first, {**base, "Data": {"lang": c}}) != render(one, {**base, "Data": {"lang": c}}) for c in page),
      "the first sign-in says in every language that it starts the account")
check.done() if hasattr(check, "done") else None
