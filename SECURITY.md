# Security policy

**English** · Found a weakness? Write to **contact@willtoon.com**. Please do not open a public issue for it.
**日本語** · 脆弱性を見つけた場合は **contact@willtoon.com** までご連絡ください。公開の issue には書かないでください。
**한국어** · 취약점을 발견하셨다면 **contact@willtoon.com**(으)로 알려 주세요. 공개 이슈에는 올리지 말아 주세요.

How the service protects pages, what each part of it can see and what it cannot promise: [`docs/SECURITY_MODEL.md`](docs/SECURITY_MODEL.md).

## How to report
- E-mail **contact@willtoon.com** with: what you found, the steps or a small proof that shows it, the release or commit you
  tested (the site's `release.json` names it), and how you want to be named in the thanks list (or that you want no name).
- Use made-up pages and your own accounts only. Do not send us anyone else's pages or data.
- We confirm that we got your report within 7 days, tell you what we think of it, and keep you told until
  it is fixed. We are a very small team; we say so when something takes longer.

## What is in scope
Everything in this repository and the hosted service built from it:
- the page (`web/`, including the pinned GPU-job key `web/pipeline_keys.json` and the agent tab `web/agent.js`), the API
  Worker (`deploy/worker/`), the agent relay (`deploy/relay/`), the GPU pipeline (`deploy/pipeline.py`,
  `deploy/r2sync.py`, `deploy/crypt.py`, `deploy/modal_app.py`), the formats (`docs/CRYPTO_FORMAT.md`), the release and
  check tools (`deploy/make_release.py`, `deploy/verify_site.py`, `deploy/verify_stored.py`,
  `deploy/tools/pin_pipeline_key.py`), and the engine the GPU job runs (`transapp/`; the local app and the local agent bridge are in the app repository);
- the hosted service at https://willtoon.com and its API.

We most want to hear about:
- any way to read a user's stored pages, lines, titles, file names or keys without that user's key: from storage, from
  the Worker, from logs, from another account;
- a flaw in the formats or their code: key handling, nonce reuse, an envelope that opens for another user, project or
  action, a replay, a downgrade, a recovery code or key box that is weaker than `docs/CRYPTO_FORMAT.md` says;
- a way to make the page seal a task to a key its release does not pin, or to make it accept an older `detail.enc`
  than it already opened;
- a way for an agent address, or the relay, to reach beyond what the user's address allows, or another user's tab;
- page content, text or names that reach any log, error message, table or clear object;
- a way around the page's Content-Security-Policy or Subresource Integrity, or a served file that differs from the
  repository while `deploy/verify_site.py` still says it matches;
- taking over an account, acting as another user, spending another user's credits, or deleting their projects;
- anything that makes a claim in `docs/SECURITY_MODEL.md` untrue.

## What is out of scope
- The limits that `docs/SECURITY_MODEL.md` already states (for example: the GPU host can read a running job's memory;
  whoever holds the GPU job's private key and a copy of a task can open that project; a passphrase that can be guessed
  can be guessed offline from the key box; sizes, counts, file kinds and times are visible; a task's options are not
  sealed; older versions of objects other than `detail.enc` open; the relay sees an agent's calls in transit; there is
  no attestation of the GPU host or the Worker). A way to get **more** than the stated limit is in scope.
- Weaknesses of Cloudflare, Supabase, Modal or a payment provider themselves: please report those to them.
- Load or flood tests, spam, social engineering of people, physical attacks, attacks on a user's own device.
- Reports from automated scanners without a shown effect; missing headers or settings without a way to misuse them.

## Safe harbor
If you look for weaknesses in good faith and within this policy, **we will not take legal action against you and will not
ask anyone else to**, and we treat your research as authorised. In good faith means: you use only your own accounts and
made-up data; you stop and tell us as soon as you reach anyone else's data, and you keep none of it; you do not disrupt the service for others;
you give us a fair time to fix the problem before you speak about it publicly. If someone else takes
action against you for research that followed this policy, we will make it known that it was authorised. We cannot speak for the companies whose services we use (Cloudflare, Supabase, Modal); their own rules still apply to their services.

## Disclosure
We fix first, then publish: what was wrong, which releases were affected, what changed, and (with your consent) who found
it. We ask for up to 90 days from your report before you publish; if we need longer we say why, and if the issue is
already public or being misused we move faster. Fixes are ordinary public commits; a serious one also gets a note in the
release and in this repository.

## Thanks
We cannot pay rewards for now. Everyone who reports a real weakness is thanked here, by the name they choose:

_(nobody yet)_

## Supported versions
| Version | Supported |
|---|---|
| The hosted service: the release it serves now (its `release.json`) | ✅ |
| The latest commit of the default branch | ✅ |
| Older tags and releases | ❌ (update to the latest) |
