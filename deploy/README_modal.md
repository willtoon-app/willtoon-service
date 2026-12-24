# Modal: the GPU side of the cloud deploy (Willtoon)

The whole upload, in order, with the operator's part first: `deploy/RUNBOOK.md`. This page is the reference for the Modal half.
The privacy design it implements: `deploy/PRIVACY_DESIGN.md` §5; the interface: `docs/CONTRACT.md` §5.2; the formats:
`docs/CRYPTO_FORMAT.md`.

What runs on Modal (`deploy/modal_app.py`, app name `willtoon`):
- `start`: a CPU web endpoint (POST, Modal proxy auth). The Cloudflare Worker sends it the task
  `{user, job, action, options, max_pages, envelope}` (actions `start`, `continue`, `edit`, `redo`). It holds no key: it
  checks the ids, that the envelope's clear labels name the same user / job / action, that the envelope's time `t` is at
  most 600 s old and at most 60 s ahead of its clock, refuses a task carrying `title` / `page` / `units` / `what` in the
  clear, stamps the arrival time (`arrived`) and answers at once `{"ok": true, "call": "<call id>"}`, or 400
  `{"error": "<fixed sentence>", "code": "<short word>"}`.
- `Pipeline` (L40S): the GPU class; `work(task)` = `deploy/pipeline.py`. It opens the envelope with the pipeline's
  private key against the arrival time (a wait for a free GPU does not age it; a task that waited more than
  `pipeline.MAX_WAIT` = 1800 s, has ended before or finds a later task's status runs nothing and writes nothing; a long run goes on
  later than that, §6), pulls and opens the project into memory (`/dev/shm`),
  runs `transapp.headless.Session`, seals every changed file back, writes the clear `status.json`, and wipes the memory
  folder in a `finally`. `check()` = the container's self-check (`selfcheck`). `@modal.exit` wipes the memory folder too.
- `r2_check` (CPU function): put / head / list / get / delete of one test key with the pipeline's own S3 calls, and whether
  the store removes several keys in one call (`many`).
- Local entry points: `upload` (model files → Volume), `gpu_check` (one GPU container checks itself).

**Engine a only:** there is no class for engine b (an outside model endpoint) and no `willtoon-llm` Secret; the hosted
promise ("nothing leaves the container") holds only when the translator runs inside the container; Hy4 Flash, which the user may choose, is the one exception: it goes to the Fireworks API. Engine b stays a
plain transapp setting for people who host the app themselves.

Written from Modal's documentation (pages at the end); imported without the modal package by the tests; deployed on
Modal, where it runs the hosted service's GPU job (§7). Values in `<…>` are placeholders: no key, account id or URL is stored here.

## The sealed pipeline in short
- Actions `start`, `continue`, `edit`, `redo`; `title`, `page`, `units`, `what` only inside the envelope's `fields`; no
  engine field.
- Uploads are `f001`, `f002` … + `manifest`, all sealed; the core gets neutral names (`0001.png` …, the manifest's order).
- The project folder is `/dev/shm/willtoon/task-<random>/` per task, wiped at its end; TMPDIR there too; llama-server is
  stopped at the end of every task (also a failed or cut-off one), so a warm container keeps no process that saw a
  project (each translating task loads the model again).
- The folder is empty at every task's start: the pull records each file's size, mtime and SHA-256; a file goes back when
  its bytes changed. The pull asks for the files side by side (`r2sync.CALLS` = 48, at most `r2sync.AT_ONCE` = 128 MB on
  their way), a start's uploads too: the store takes about half a second an answer. Files are sent in the order that keeps a push cut off
  anywhere safe (`pipeline._Run.push_end`): kind by kind, one kind in the store before the next begins (`_rounds`); within a
  kind the pages go side by side, each page's own files one after another. The opening of a project file
  (`deploy/openfile.py`) sends `r2sync.OPENING` = 192 files at once, in no order: nothing is a project there before its
  job.json, the last file. What it stored it removes `r2sync.DELETES` = 1,000 keys a call when it does not get through.
- A call the store does not take (5xx, 429, no answer, half an answer) is made again after 1, 3 and 9 seconds (`r2sync.AGAIN`,
  `ProjectStore._ask`: every call of a task goes through it), beside the client's own tries, whose allowance is one for all calls and is
  used up in two seconds when 48 fail at once. A file that is missing or an access refused is asked for once. Failed calls and
  waits take a task 90 seconds in all at most (`AGAIN_MOST`); a wait ends at once when a call beside it has failed for good or the
  task is cancelled. The progress writes of a run are made once: the next one says it again.
- Every project object is sealed under the project key (object name bound in), `detail.enc` too; the clear `status.json`
  holds numbers and codes only (`rev`, `build`).
- Errors are `status.json` `error_code` / `note_code`; the sentence exists only inside the sealed `job.json` /
  `detail.enc`. A failed `edit` / `redo` of a finished project leaves it `done`, with `note_code` `edit_failed` /
  `redo_failed` and the failure's `error_code`.
- The pipeline logs fixed words, codes and counts; the core's log lines pass a whitelist; while a task runs only the
  pipeline's own `[deploy]` lines reach stdout / stderr, every other printed line is withheld (file descriptors 1 and 2
  of the process and its children point at /dev/null); tested (`tests/test_deploy_nolog.py`).
- `detail.enc` carries `rev` (= the `status.json` written after it, always higher than the last), so the page can refuse
  an older one.
- An edit / redo of one page in a finished project opens only that page's pictures and every small JSON file (the other
  pictures are empty stand-ins the core never opens); a project with more pages than the task's `max_pages` is refused
  (`too_many_pages`) before the core runs.
- Drawing layers (`ch/<user>/<job>/draw/`, sealed by the browser) are never pulled, pushed or removed
  (`deploy/r2sync.py` `BROWSER_DIRS`).

## 0. Tools (under the repo, `deploy/tools/`, git-ignored)
- `deploy/tools/venv-modal/bin/modal` (modal client 1.6.4, Python 3.12 venv). Every `modal` command runs with
  `MODAL_CONFIG_PATH=deploy/tools/modal.toml` ("`MODAL_CONFIG_PATH` lets you override
  the location of the .toml file", modal.com/docs/sdk/py/latest/config.md, read 2026-11-24), never `~/.modal.toml`.
- Run from the repo folder (the commands use relative paths `deploy/…`, `models`).
- Always `modal deploy deploy/modal_app.py` (file mode), never `-m deploy.modal_app` (see the module docstring).

## 1. Volume `willtoon-models` (mounted at `/models` = `paths.models`)
Exactly the files the worker opens (`MODEL_FILES` in `modal_app.py`; the test checks the names against the worker's code)
and the translator's GGUF pair (required now: engine a only). Sizes as fetched by the one-click install (`tools/models.json`), 2026-11-24:

| Volume path | Local file | Bytes |
|---|---|---|
| `/koharu-layout-highres/config.json`, `model.safetensors` | `models/koharu-layout-highres/` | 551 + 186,458,372 |
| `/manga-ocr-base/config.json`, `preprocessor_config.json`, `pytorch_model.bin`, `special_tokens_map.json`, `tokenizer_config.json`, `vocab.txt` | `models/manga-ocr-base/` | 444,237,919 together |
| `/lama/anime-manga-big-lama.pt` | `models/lama/` (a `lama-manga.safetensors` beside it, if present, is not opened by the worker: not uploaded) | 205,717,870 |
| `/ocr/paddle-det/inference.onnx`, `.yml` | `models/ocr/paddle-det/` | 4,826,518 + 903 |
| `/ocr/paddle-ko/inference.onnx`, `.yml` | `models/ocr/paddle-ko/` | 13,418,787 + 96,039 |
| `/ocr/paddle-en/inference.onnx`, `.yml` | `models/ocr/paddle-en/` | 21,159,378 + 150,579 |
| `/ocr/paddle-ru/inference.onnx`, `.yml` | `models/ocr/paddle-ru/` | 7,887,627 + 4,538 |
| `/ocr/paddle-latin/inference.onnx`, `.yml` (Polish) | `models/ocr/paddle-latin/` | 8,042,023 + 6,817 |
| `/ocr/paddle-cyr/inference.onnx`, `.yml` (Ukrainian) | `models/ocr/paddle-cyr/` | 8,048,799 + 6,991 |
| `/llm/model.gguf` | `models/llm/gemma-4-26B-A4B-it-ultra-uncensored-heretic-Q4_K_S.gguf` (`llm.model_file`) | 15,464,824,352 |
| `/llm/mmproj.gguf` | `models/llm/gemma-4-26B-A4B-it-mmproj-BF16.gguf` | 1,194,828,000 |
| `/qwen4/Qwen4-35B-A3B-p152s-00001-of-00002.gguf` (fast model, shard 1) | `models/qwen4/` | 10,045,957,920 |
| `/qwen4/Qwen4-35B-A3B-p152s-00002-of-00002.gguf` (fast model, shard 2 — the same bytes as the stock shard 2) | `models/qwen4/` (a link to the stock file: uploaded as itself, under this name) | 11,520,258,240 |
| `/qwen4/Qwen4-35B-A3B-UD-Q4_K_XL-00001-of-00002.gguf` (stock model, shard 1) | `models/qwen4/` | 24,719,106,144 |
| `/qwen4/Qwen4-35B-A3B-UD-Q4_K_XL-00002-of-00002.gguf` (stock model, shard 2) | `models/qwen4/` | 11,520,258,240 |
| `/qwen4/mmproj-F16.gguf` (the projector both models use) | `models/qwen4/` | 899,283,200 |
| **28 files** | | **≈ 76.3 GB** (71.0 GiB; 58.7 GB of it is the finder, 11.52 GB of that the same shard 2 under two names) |

The finder's two llama.cpp builds are **not** Volume files: the GPU image compiles them (`modal_app.FINDER_BUILDS`, tags
`b13017` fast and `b12994` stock, each pinned to its commit, one `llama-server` target with the translator's cmake flags)
into `/opt/llama-finder-fast/build/bin` and `/opt/llama-finder-stock/build/bin`. They are dynamic builds — `llama-server`
alone cannot start without `libllama`, the `libggml*` modules, `libmtmd` and the CUDA backend — which is why they are built
in the image rather than copied beside the models.

```
modal volume create willtoon-models                       # (also made on first use: Volume.from_name(create_if_missing=True))
modal run deploy/modal_app.py::upload --models models \
  --gguf models/llm/gemma-4-26B-A4B-it-ultra-uncensored-heretic-Q4_K_S.gguf \
  --mmproj models/llm/gemma-4-26B-A4B-it-mmproj-BF16.gguf   # 28 files
modal volume ls willtoon-models /                         # check (also /ocr, /llm)
```
`--force` = overwrite files already there: `batch_upload(force=False)` refuses to overwrite (Volume.md). A container sees the
Volume as it was when it started ("you need to explicitly reload the Volume to see changes", guide/volumes.md): after a
re-upload, redeploy so no warm container keeps the old files. The GGUF's terms: `THIRD_PARTY.md` and the model's own card.

## 2. Secrets (created from files, never typed on a command line)
| Secret | Keys | Used by |
|---|---|---|
| `willtoon-r2` | `R2_ENDPOINT` (`https://<account id>.r2.cloudflarestorage.com`), `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET` (`willtoon`) | `Pipeline`, `r2_check` |
| `willtoon-pipeline-key` | `WILLTOON_PIPELINE_KEY` = the pipeline's private key, PKCS#8 PEM (two PEMs one after the other during a key change) | `Pipeline` only (never the `start` endpoint) |
| `willtoon-fireworks-key` | `WILLTOON_FIREWORKS_KEY` = the Fireworks API key for Hy4 Flash (blank = no Hy4 Flash: a project that chose it pauses and the page asks) | `Pipeline` only |

**The Fireworks key** goes into the Secret from a mode-600 JSON file in `$S`, the same way (`{"WILLTOON_FIREWORKS_KEY":
"<key>"}`, `modal secret create willtoon-fireworks-key --from-json "$S/willtoon-fireworks-key.json"`). `_setup` takes it
out of the environment (`fireworks.key_from_env`); it is read only inside the request to api.fireworks.ai, never logged,
printed or written; `deploy/fireworks.py` replaces any echo of it in an answer with `[key]`.

`modal secret create <name> --from-dotenv <file> | --from-json <file> [--force]` (modal.com/docs/cli/latest/secret.md,
read 2026-11-24). The R2 values: an R2 API token "Object Read & Write" scoped to the bucket; endpoint
`https://<ACCOUNT_ID>.r2.cloudflarestorage.com`, region `auto` (developers.cloudflare.com/r2/api/tokens/, dateModified
2026-10-01; …/r2/examples/aws/boto3/, dateModified 2026-06-08).

**The pipeline key** (CRYPTO_FORMAT §9.1), made once on the deploy machine with `deploy/crypt.py`'s `make_pipeline_keys()`, from the
repo folder, the private half straight into a mode-600 file in the secrets folder `$S` (never printed, never in the repo):
```
python -c "import json, os, sys; from deploy import crypt; pem, pub = crypt.make_pipeline_keys(); fd = os.open(sys.argv[1], os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600); os.write(fd, json.dumps({'WILLTOON_PIPELINE_KEY': pem}).encode()); os.close(fd); print(json.dumps(pub))" "$S/willtoon-pipeline-key.json" > "$S/pipeline_public.json"
modal secret create willtoon-pipeline-key --from-json "$S/willtoon-pipeline-key.json"
```
`$S/pipeline_public.json` = `{"kid", "pub"}`: the public half. It goes into the Worker's `info.json`
(`features.crypto.pipeline`, CONTRACT §5.2) **and is pinned in the page's release**: `deploy/tools/pin_pipeline_key.py
--pub "$S/pipeline_public.json"` writes it into `web/pipeline_keys.json` (it refuses a file holding a private key), which
is committed and released with the page; the page seals tasks only to a pinned key, and `deploy/make_release.py` refuses
an empty list (`docs/CRYPTO_FORMAT.md` §9.1). In the container, `_setup` takes the PEM(s) out of the
environment into the class object (no worker process or llama-server inherits it; R2's keys likewise), never logs or
writes it; `gpu_check` shows the `kid`s it holds (public). The job holds the Secret's **first** PEM, and a later one
only while `WILLTOON_PIPELINE_OLD_KID` names its `kid` (`take_keys`); any other PEM is dropped.
**Key change:** put the new PEM first and the old one after it, with the old key's `kid`, into the Secret
(`{"WILLTOON_PIPELINE_KEY": "<new PEM>\n<old PEM>", "WILLTOON_PIPELINE_OLD_KID": "<old kid>"}`, `--force`), redeploy,
release the page with the new public half pinned beside the old one (`pin_pipeline_key.py --keep --pub <new>`), and let
the Worker accept both (`PIPELINE_KIDS`). **After 40 minutes** (the endpoint's 600 s + `MAX_WAIT` 1800 s: the
longest an envelope sealed to the old key can still be opened) remove the old key: write a new file
`$S/willtoon-pipeline-key.json` holding only `{"WILLTOON_PIPELINE_KEY": "<new PEM>"}` (no `WILLTOON_PIPELINE_OLD_KID`),
`modal secret create willtoon-pipeline-key --from-json "$S/willtoon-pipeline-key.json" --force`,
`modal deploy deploy/modal_app.py`, check with `gpu_check` that `pipeline keys` lists only the new `kid`, then delete
every file that held the old PEM (by its literal path). Whoever holds the old private key and a copy of an old task can
still open that project: destroying it is the point of this step.

## 3. Deploy
```
modal deploy deploy/modal_app.py
```
The first deploy builds the images: the GPU image compiles llama.cpp `b9553` (the release the one-click install
fetches for the local app; `LLAMA_CPP_REF`) on `nvidia/cuda:12.8.1-devel-ubuntu24.04` with
`-DCMAKE_CUDA_ARCHITECTURES=89` (L40S is Ada, sm_89): many minutes once, cached later. The build stops unless the tag
still names the pinned commit `LLAMA_CPP_COMMIT` (a moved tag fails the build; RUNBOOK M4 says what to do). The GPU image's environment carries `WILLTOON_BUILD` = the commit
(`git rev-parse --short=12 HEAD`, `-dirty` with uncommitted changes, `uncommitted` before the first commit): it goes into
every `status.json` (`build`). Deploy from a clean checkout of a release tag so the value names public code. The output
lists the `start` URL: `https://<workspace>--willtoon-start.modal.run` (guide/webhooks.md). It goes into the Worker's
`MODAL_START_URL`.

Image facts used: `pip_install(*packages, index_url=…)`; `add_local_*` files are added "to containers on startup" unless
`copy=True`; `from_registry(tag, add_python=…)` needs a `linux/amd64` image (modal.com/docs/sdk/py/latest/Image.md).
Torch: `2.14.1+cu130` (the version the local install pins) from `https://download.pytorch.org/whl/cu130`; Modal hosts:
driver 610.57.04, CUDA driver API 13.3 (guide/cuda.md). `cryptography==50.0.2` in all three images (`deploy/crypt.py`).
Every package the images name is pinned to an exact version (`TORCH_PIP`, `WORKER_PIP`, `CRYPTO_PIP`, `BOTO3_PIP`
`boto3==1.44.10` in the GPU and `r2_check` images, `WEB_PIP` `fastapi[standard]==0.162.5` in the `start` image), not
to hashes; their own dependencies are resolved by pip at build time. `boto3` and `fastapi` are hosted-only (not part
of the local app): these pinned versions have run in the hosted images on Modal since the sandbox deployment (§7:
`r2_check`, `start`, the pipeline's store calls).

## 4. The Worker's access to `start` (proxy auth)
`requires_proxy_auth=True`: a request without a valid Proxy Auth Token gets 401 before the code runs. Token:
`modal workspace proxy-tokens create --name willtoon-worker --json` prints `{"Modal-Key": "wk-…", "Modal-Secret": "ws-…"}`
(the client's source, `modal/cli/workspace.py`; the secret "is only shown at creation time"). Headers `Modal-Key` /
`Modal-Secret`, or `Authorization: Bearer <id>.<secret>` (guide/webhook-proxy-auth.md).

## 5. Checks before the first project (each costs little)
```
modal run deploy/modal_app.py::r2_check    # CPU: the R2 Secret + put/head/list/get/delete (a fixed test text, no content)
modal run deploy/modal_app.py::gpu_check   # an L40S container: imports, CUDA, Volume files, pdftoppm, fonts,
                                           # llama-server --version, "memory folder" (must say memory: True and its size),
                                           # "pipeline keys" (the kids held)
```
`memory folder` FAILED (= `/dev/shm` is not tmpfs / ramfs in the container) means the pipeline refuses every task
(`no_memory_folder`) rather than write a project to disk; Modal's pages do not describe `/dev/shm` (below).

## 6. Memory, limits and cost knobs (`modal_app.py`)
| Where | What | Set to |
|---|---|---|
| `GPU["memory"]` (MiB) | the request; default "0.125 CPU cores and 128 MiB"; billed "whichever is higher: your request or actual usage"; over a set limit = OOM kill (guide/resources.md). `/dev/shm` counts as the container's memory | 40960: the measured peak with the finder pass beside the reading (29.2 GiB, 2026-12-11) + a 200-page project and its uploads + 25 % |
| `WILLTOON_BIG_PROJECTS` (environment of the deploy; `BIG`) | the switch of projects of more than 200 pages (`deploy/longrun.py`, docs/CONTRACT.md §5.2 *Long runs*). `1` changes the four rows marked "big" and hands `pipeline.work()` a `longrun.Long`; the images carry it on, so the container knows it too | unset = off |
| `MAX_PAGES` | pages per task (`TRANSAPP_LIMITS_MAX_PAGES`; the Worker's `max_pages` can only lower it) | 200; big: 500 |
| `UNPACKED_PAGES` | the pages of `PAGE_MB` that one archive may hold unpacked (`TRANSAPP_LIMITS_MAX_UNPACKED_MB`: 2000 MB), whatever `MAX_PAGES` is | 200 |
| `ARCHIVE_MB` | one .rar / .cbr / .7z / .cb7's own size (`TRANSAPP_LIMITS_MAX_ARCHIVE_MB`) | the core's own 400; big: 1000 |
| `GPU["max_containers"]` | GPU containers at once = tasks at once (one task a container; a task beyond them waits in Modal's queue, the page says "Waiting for a free GPU", up to `pipeline.MAX_WAIT`). Modal's Starter plan: 10 GPUs at once per workspace ("250 containers + 10 GPU concurrency", modal.com/pricing, read 2026-12-17); `gpu_check` and any other app of the workspace count into them. Each container is billed while it lives: five at once cost up to five times as much per hour; with big projects one run may hold a container for hours | 5 (1 until 2026-12-17); big: 8 |
| `GPU["scaledown_window"]` | the idle window after a task (an idle container is billed until it goes); 2 – 3600 s (the installed package's own check, modal 1.6.4). Measured 2026-12-11: with 2 – 15 a container goes about 12 s after a task (one younger than half a minute at an age of 32 – 36 s), 20 – 30 gave 12 / 36 / 48 s, 60 kept it 108 – 121 s; a cold L40S start took 2.4 – 6.2 s (one of nine: 56 s) | 2 |
| `LIGHT["scaledown_window"]` | the same for the CPU class `Light` (one core, 4 GiB): long enough for a person's next ↶ / ↷, which then needs no new container (about 6 s). About 100 s more a use than with 2, $0.0025 in the US region (modal.com/pricing). A waiting container holds nothing of the task before (folder wiped, key dropped, its objects collected) and takes the next task of any user | 60 |
| `REGION` | where every container of the app runs (`region=` of both classes, `start` and `r2_check`): the privacy page says US. Without it Modal "runs containers globally"; with it they run there only, "even if the region runs out of capacity" (guide/region-selection.md, guide/data-residency.md): a task then waits like one without a free GPU. A whole country ("broad") costs 1.15 times the base price of everything the container is billed for, a part of one ("narrow") 1.75 times. Another place = the privacy page's words first. Each container writes its region into the log at its start ("container in region us-…"), `gpu_check` and `light_check` fail in another one | "us" |
| `TIMEOUT` | one task; "between 1 second and 24 hours"; per attempt (guide/timeouts.md). With big projects on every task ends itself before (`longrun.Long.end_after`: 30 minutes and 24 seconds a page, 60 minutes at least, 10 minutes under this limit at most) | 3600; big: 14400 |
| `pipeline.MAX_WAIT` | seconds a task may wait for a free GPU after `start` took it (then it runs nothing and writes nothing: `queue_timeout` in the log) | 1800 |

**Memory for a 200-page project** (file sizes of the real-worker test projects made from `data/testpages/` on the
development machine): scanned pages 8.6 MB a page in the project folder (src 0.85, clean 3.9, out 3.9 MB), clean digital pages
4.2 MB, small pages 1.2 MB → **about 1.7 GB** for 200 scanned pages. During a `start` the core holds the opened uploads
in memory once more (test pages average 1.3 MB, the largest 6.4 MB: 0.3 GB typical, 2 GB at the Worker's 10 MB a page) and
one sealed file is in flight (≤ 2 × 300 MB for an archive). Every other task has at most 2 × 128 MB in flight while it pulls,
before any model loads. Hence + 4 GiB. A cap below 200 pages is not needed for memory. **500 scanned pages** come to about 4.3
GB by the same numbers, uploads of at most 2 GB beside them: reckoned about 35 GiB at the most, inside the 40 GiB asked for.

Preemption: Modal restarts the input in a new container (guide/preemption.md); the exit handler runs on preemption with a
30-second grace period (guide/lifecycle-functions.md). What happens on a timeout (a signal? `finally` blocks?) is not stated
on the pages read: a hard stop skips the `finally`, the memory folder then dies with the container, and the next task in
a warm container sweeps any leftover first. A run of more than 200 pages with big projects on is left open on a preemption: its
finished pages are saved in the time that is left, no failed state is written, and the interrupt is raised again so that Modal
starts the same task anew (docs/CONTRACT.md §5.2, *Long runs*); every other task ends as failed as before. Input cancellation raises `InputCancellation`, a `BaseException` (Modal's
exception reference): `work()` wipes and writes the failed state, then raises it again.

**What Modal keeps:** "Function inputs and outputs: up to 7 days" (guide/security.md): the input is the task (clear ids,
options, page limit, the sealed envelope), the output is `work()`'s result (codes, counts, object names). Container logs
are kept per plan (1 day Starter, 30 days Team): they hold only `[deploy]` lines (codes, counts, job ids, timings) and,
for every other line printed during a task, the fixed line `[deploy] withheld: a printed line`.

## 7. What ran on Modal
Since the sandbox deployment: the image builds, the class, `start` → `spawn`, `upload`, `r2_check` (R2 with boto3),
`gpu_check` (its self-checks: the memory folder on `/dev/shm`, the secrets closed to child processes) and the pipeline
with the real worker and llama-server on a cloud GPU (made-up test pages first, then the hosted service's projects).
What Modal's pages do not say (whether a timeout sends a signal before the hard stop, how large `/dev/shm` may grow)
is the operator's to check on the deployment. Local dry run without the cloud (a folder for the bucket, a memory folder):
`python -m deploy.pipeline --bucket-dir <folder> --key <PEM file> --mem-dir /dev/shm/<folder> <task.json>`.

## Licences
Models' and fonts' terms: `THIRD_PARTY.md` (unchanged here). llama.cpp's licence file is `LICENSE` in its repository (not
re-read today).

## Modal pages used (read 2026-11-24; the `.md` forms listed in modal.com/llms.txt; modal.com/robots.txt allows /docs)
| API | Page |
|---|---|
| `App.function` / `App.cls` keywords (`image, gpu, volumes, secrets, cpu, memory, max_containers, scaledown_window, timeout, enable_memory_snapshot`), `local_entrypoint` | modal.com/docs/sdk/py/latest/App.md |
| `@modal.enter()`, `@modal.method()`, `@modal.exit()` (called on preemption, 30 s grace) | modal.com/docs/guide/lifecycle-functions.md |
| `fastapi_endpoint(*, method, requires_proxy_auth)`; `item: dict` body | …/sdk/py/latest/fastapi_endpoint.md, …/guide/webhooks.md |
| proxy auth headers, 401, tokens | …/guide/webhook-proxy-auth.md; …/cli/latest/workspace.md |
| `Volume.from_name`, `batch_upload(force)`; CLI `volume` | …/sdk/py/latest/Volume.md, …/guide/volumes.md |
| `Secret.from_name`; `modal secret create … --from-dotenv / --from-json / --force` | …/cli/latest/secret.md |
| memory request / limit, OOM, billing, ephemeral disk (no word on /dev/shm or tmpfs) | …/guide/resources.md |
| "gVisor or microVMs", retention of inputs / outputs / logs | …/guide/security.md |
| timeouts per attempt (no word on signals) | …/guide/timeouts.md |
| preemption: an interrupt, the exit handler, restart on the same input | …/guide/preemption.md |
| `InputCancellation` is a BaseException | …/reference/modal.exception |
| GPU names (`L40S` 48 GB), payment method | …/guide/gpu.md |
| `Function.spawn`, `call.object_id`, results kept 7 days | …/guide/job-queue.md |
| CUDA on the hosts | …/guide/cuda.md |
