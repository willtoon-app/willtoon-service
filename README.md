# willtoon-service

The code of the hosted Willtoon service (https://willtoon.com), published as proof: the page as the site serves it, the API, the agent relay, the GPU job and the engine it runs, the release and check tools, the security documents, the test vectors and the tests of the privacy rules. This repository is read-only: it takes no issues or pull requests. To report a weakness, see [SECURITY.md](SECURITY.md).

The app for your own computer is its own repository: https://github.com/willtoon-app/willtoon

## What is here
| Path | What |
|---|---|
| `web/` | the page exactly as the site serves it in this release (deploy/make_release.py's output: `release.json`, `site.html`, the joined `bundle-*` files, `_headers`), but the pages listed in `deploy/withheld.json` |
| `deploy/worker/` | the API Worker (Cloudflare Workers) and its database schema (`schema.sql`), with tests |
| `deploy/relay/`, `mcp/prompts.*`, `mcp/tools.json` | the agent relay and the prompts and tools it shares with the agent bridge, with tests |
| `deploy/modal_app.py`, `deploy/pipeline.py`, `deploy/longrun.py`, `deploy/crypt.py`, `deploy/r2sync.py`, `deploy/fireworks.py`, `deploy/openfile.py` | the GPU job (Modal): opening a task, the work in memory, sealing the results |
| `transapp/` | the engine the GPU job runs (the same as the app for your own computer) |
| `fonts/` | the lettering fonts the GPU job's image holds, each under its own licence (`fonts/licences/`); `fonts/web/`: their WOFF2 copies the page loads (`deploy/tools/web_fonts.py` makes and checks them, `deploy/tools/put_fonts.sh` puts them in the site's bucket) |
| `deploy/make_release.py`, `deploy/verify_site.py`, `deploy/verify_stored.py`, `deploy/tools/` | the release and the checks anyone can run; the opening alert's sender (`deploy/tools/waitlist_opening.mjs`) |
| `deploy/make_media.py` | the samples' pictures' second host (a Cloudflare Pages project): the files it serves and its headers |
| `docs/`, `deploy/*.md` | the security model, the formats, the privacy design, the design of the service and its GPU job, the sign-in e-mails, the contract between the page, the API and the GPU job |
| `deploy/devstand/` | the stand the Worker's tests run against (a stand-in GPU job, on your computer) |
| `tests/` | the test vectors of the formats and the tests of the parts above |
| `deploy/withheld.json` | what is left out of this repository, file by file, and why |

## Check the live site against a release
Each live release has its own tag here, `release-<7 letters>` (the first letters of the release's commit, which its `release.json` names as `"commit"`); the site's `release.json` names the tag (`"source"`). This one is `release-f15eaf4`. With Python 3.8 or newer and git, no account:

```
git clone https://github.com/willtoon-app/willtoon-service
python willtoon-service/deploy/verify_site.py https://willtoon.com <the tag release.json names>
```

Run it inside the clone (`git -C willtoon-service …` or from its folder): it reads the tag's files with git. It downloads every file the site serves and compares it byte for byte with `web/` of that tag, checks the security headers, the integrity attributes, and the GPU job key the API names against the key the release pins; it says ALL MATCH only if everything matches. The served pages listed in `deploy/withheld.json` (`"served"`) are not in this repository; it checks them against `release.json`'s hashes only and says so. Each tag keeps its release's own `web/release.json`, and the check fails unless the site serves exactly that one: the hashes of the pages left out are pinned here too.

## What you must still trust
From the security page's "What we do not claim" (https://willtoon.com/security):

- **The GPU job must see the pages** to read, erase and letter them. Light actions that letter no page, such as hide, show, delete, undo and redo, run in a separate small CPU task on the same host, which sees the pages the same way. Our GPU host (Modal) could in principle read the memory of a running job, and nobody outside can verify which code the GPU host runs: there is no attestation. What limits it: memory only, one project's key per task, nothing kept after the task, the code public.
- **The GPU job's key opens what it is given.** Your browser seals each task's project key only to a GPU job key written into this page's own public release ([the app shows which one](https://willtoon.com/#release)). The small CPU task holds the same key. Whoever holds that job's private key, as we and our GPU host's secret store do, and a copy of a task can open that project. Modal keeps each task, sealed, up to 7 days, and our API passes every one; nobody outside can check which code our API runs. Our code never opens a project outside your task.
- **A changed release could leak.** Whoever serves the page or runs the API or the job could change the code, including the GPU job key the page seals to. The checks above let anyone catch a changed page; they cannot stop a different page being served to one person once.
- **A password that can be guessed can be guessed offline.** Whoever gets your locked key box (from our storage, from a break-in at the sign-in service, or by signing in with your e-mail) can try passwords on it without asking us. That is why the app asks for at least 12 characters and refuses a weak one.
- **Sizes, counts, file kinds and times are visible** to our servers (no padding).
- **Your browser can read its own key.** So that you can choose a password later, it keeps a locked copy of your key that our page can open. A changed page, or someone who can read the browser's data on your device, could open it too. The key stays in the browser when you sign out; it is removed when you delete your account in that browser or clear its site data.
- **A lost key cannot be restored.** Without a password, your projects open only in the browser where you made them. If no browser that can open them is left (Safari, for example, may delete its stored data after 7 days without a visit), and you never chose a password or have forgotten it, you can no longer open your stored projects, and nothing we hold restores your key. The recovery code in a key file from an earlier version still opens the projects made with its key.
- We do not look into stored pages (no code of ours does it outside your task), so abuse is handled on reports.

Also: nobody outside can check which code our API and GPU job run. This repository shows the code we say they run; the checks above cover the page. And whoever controls this repository could move a tag: keep your clone, and compare the tag's commit with the one you checked before (`git fetch --tags` in your clone refuses to overwrite a tag it already has, "would clobber existing tag", so a moved tag shows at your next fetch).

## What is left out, and why
- Every key, token and password of the deployment (the Worker's secrets, the GPU job's private key, the accounts of the services we use): never in a repository.
- The deployment's own values in the files other than the served ones (accounts, hosts, settings): those files keep their `{{…}}` blanks here. What the browser gets is in `web/` as served.
- The free allowance's abuse-guard settings (thresholds, which mail providers' address spellings count as one mailbox, the throwaway and relay domain lists): telling them would show how to get around them. They are replaced in place by "withheld: abuse-guard settings" (`deploy/withheld.json` `"replaced"`); a test of them is left out (`"left out"`). The free allowance's guard is public on purpose as rules and states (deploy/worker/src/freeguard.js, schema.sql free_decide / free_first_hold / free_recheck_at and their tests), so what it keeps and how it keys the mailbox and the network (HMAC) can be checked; its live settings and lists are withheld. The network numbers in its SQL tests (deploy/worker/test/schema_pg.sql) are test inputs: they say nothing about the deployment's settings.
- `web/legal/terms.html`: the terms page holds the seller's registration number (Korean e-commerce law); it has no code of its own: its one script is web/security.js from this repository, and deploy/verify_site.py checks its headers and integrity attributes like every page's. The site serves it as usual; the other legal pages are here as served.
- The operator's own tools and notes (the deploy steps, the payment provider's setup, the search-engine notes): they hold no code that touches your pages. Where the code or a document names `deploy/RUNBOOK.md`, it means those notes (the operator's runbook); `deploy/tools/pay_setup.py` is that payment setup, `deploy/tools/seller_secrets.py` puts the seller's details into the Worker's secrets and `deploy/tools/package-lock.json` pins the deploy tools' own packages. None of them is published.
- The browser tests of the hosted page's own parts (`tests/ui_*.js`; those of the app for your own computer are in the app repository) and `tests/test_who_core.mjs`: not published. The documents name them beside the published tests.
- The app for your own computer, its installers and the local agent bridge: in the app repository (https://github.com/willtoon-app/willtoon). Where a document here names one of their files (the agent tool files in `mcp/`, `tools/install.py`, `tools/models.json`, a test such as `tests/test_mcp_bridge.py`), it is there; the agent tool files the page runs are here too, as the site serves them (`web/mcp/`).

## Licence
AGPL-3.0-only ([LICENSE](LICENSE)); the parts by others and their licences: [NOTICE](NOTICE), [THIRD_PARTY.md](THIRD_PARTY.md), `LICENSES/`.
