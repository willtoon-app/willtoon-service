# SPDX-License-Identifier: AGPL-3.0-only
"""The Modal app "willtoon" (deploy/DESIGN.md, deploy/PRIVACY_DESIGN.md §5): a CPU web endpoint `start` that checks a sealed
task and spawns it, and the GPU class that runs it (deploy/pipeline.py around transapp.headless). The whole upload, step
by step: deploy/RUNBOOK.md; this half: deploy/README_modal.md.

    modal run deploy/modal_app.py::upload --models models --gguf F --mmproj F [--force]   # the model files -> the Volume
    modal run deploy/modal_app.py::r2_check                                               # R2 from Modal (CPU, cents)
    modal run deploy/modal_app.py::gpu_check                                              # one GPU container's self-check
    modal deploy deploy/modal_app.py

Always by file path, never `modal deploy -m deploy.modal_app`: in file mode Modal adds only this file (as /root/modal_app.py)
and `_add_code()` adds deploy/ and transapp/; in module mode Modal would add the package `deploy` itself to /root/deploy as
well (modal client 1.6.4, modal/_utils/function_utils.py), on top of `_add_code()`'s files.

Engine a only (the hosted promise that nothing leaves the container holds only when the translator runs in the same container; the one exception is Hy4, which the user chooses and which goes to the Fireworks API):
one GPU class `Pipeline` (L40S, llama-server built from llama.cpp b9553, GGUF + mmproj from the Volume). The class of
engine b (an outside model endpoint) was removed from this file; engine b stays a plain transapp setting
(`llm.mode = "external"`) for people who host the app themselves.

🪶 A second job class `Light` (one CPU core, no card, a slim image): the Worker marks a page action, the style note or a
free ↶ / ↷ `light` and `start` spawns it there (spawn_target); everything else, and every task while LIGHT_RUN is off, on
`Pipeline`.

Privacy (PRIVACY_DESIGN §5): the task carries the envelope sealed to the pipeline key; only the job containers (the GPU
class, and the light CPU class, which runs the same pipeline.work behind the same guard) hold the
private half (Modal Secret `willtoon-pipeline-key`, variable WILLTOON_PIPELINE_KEY: one or more PKCS#8 PEMs). `_setup`
moves it, and the R2 keys, out of the environment into the Python object, so no worker process or llama-server inherits
them; it is never logged or written to a file. Projects live in /dev/shm (memory) only, TMPDIR too (pipeline.MemFolder).
llama-server runs with `--no-slots` (no endpoint that shows prompts) and `--log-verbosity 2` (errors and warnings only;
request bodies are logged at the debug level, which this keeps out): flags read from the b9553 build's own help strings.
It is stopped at the end of every task (pipeline._stop_translator; its cache holds the last prompts), so each task that
translates loads the model again. Old pipeline keys: held only while WILLTOON_PIPELINE_OLD_KID names one (take_keys).

A GPU container can be preempted; Modal then "restart[s] it on the same input" (modal.com/docs/guide/preemption, read
2026-11-24): pipeline.work handles that like a retry (a start whose project is in the store continues it; a project left
active is settled first). The arrival time travels in the input, so the restarted input opens its envelope against the
same time.

Written from Modal's documentation (pages in README_modal.md) and checked by importing it without the modal package (the
tests); deployed, it runs the hosted service's GPU job. The import of `modal` is guarded so the pure parts below import and compile without it.
"""
import gc
import os
import re
import shutil
import subprocess
import sys
import time

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.dirname(HERE)
if os.path.isdir(os.path.join(REPO, "transapp")) and REPO not in sys.path:   # on the development machine (modal deploy / tests)
    sys.path.insert(0, REPO)

APP_NAME = "willtoon"
VOLUME_NAME = "willtoon-models"      # the models folder (paths.models) and the GGUF files
# Where every container of this app runs: the privacy page says US. Without a region Modal takes any place in the world; with
# it a container starts there or waits ("Region pinning is strict", modal.com/docs/guide/data-residency). A whole country
# costs 1.15 times the base price.
REGION = "us"
SECRET_R2 = "willtoon-r2"            # R2_ENDPOINT, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, R2_BUCKET
SECRET_KEY = "willtoon-pipeline-key"  # WILLTOON_PIPELINE_KEY: the pipeline's private key(s), PEM (crypt.make_pipeline_keys)
KEY_ENV = "WILLTOON_PIPELINE_KEY"
OLD_KID_ENV = "WILLTOON_PIPELINE_OLD_KID"   # set only during a key change: the `kid` of the old key still held (take_keys)
# Hy4 through the Fireworks API (deploy/fireworks.py): its API key, a Secret of its own (fireworks.KEY_ENV),
# taken out of the environment in _setup like the pipeline key. `modal deploy` needs the Secret to exist (Secret.from_name);
# a blank value = no key: a project that chose Hy4 then pauses at its first translation and the page asks,
# every other project runs as before.
SECRET_FIREWORKS = "willtoon-fireworks-key"   # WILLTOON_FIREWORKS_KEY
BUILD_ENV = "WILLTOON_BUILD"
# Projects of more than 200 pages (deploy/longrun.py), off unless the deploy says so: `WILLTOON_BIG_PROJECTS=1 modal deploy
# deploy/modal_app.py` (the images carry it on, engine_env). On: 500 pages a task, 4 hours for one, 8 containers at once,
# an archive of 1000 MB; the unpacked size stays. Off: nothing of longrun.py runs. The Worker has its own number
# (wrangler.toml LIMIT_PAID_PAGES_PER_JOB): this side goes on first, and off last
BIG_ENV = "WILLTOON_BIG_PROJECTS"
BIG = os.environ.get(BIG_ENV, "") == "1"
ROOT = "/root"                       # in the container: /root/transapp, /root/deploy, /root/fonts (= config.REPO)
MODELS = "/models"                   # the Volume's mount point
MEM_DIR = "/dev/shm/willtoon"        # memory: every task's project folder and temp files (pipeline.MemFolder)
DATA = MEM_DIR + "/data"             # paths.data outside a task (each task gets its own folder under MEM_DIR)
TMP = MEM_DIR + "/tmp"
LLM_MODEL_FILE = MODELS + "/llm/model.gguf"      # `upload --gguf … --mmproj …` puts them under these names
LLM_MMPROJ_FILE = MODELS + "/llm/mmproj.gguf"
# the llama.cpp release the development PC runs ("b9553", CUDA 12.8.1), so the cloud
# behaves like the development machine and the build is repeatable; the flags follow llama.cpp's own .devops/cuda.Dockerfile (read
# 2026-11-24): GGML_NATIVE=OFF (no GPU at build time), the linker flag for libcuda, which only the GPU host provides.
LLAMA_CPP_REF = "b9553"
LLAMA_CPP_COMMIT = "9e3b928fd8c9d14dbf15a8768b9fdd7e5c721d66"   # what the tag named on 2026-11-24 (git ls-remote)
LLAMA_CPP_CLONE = (f"git clone --depth 1 --branch {LLAMA_CPP_REF} https://github.com/ggml-org/llama.cpp /opt/llama.cpp "
                   # a tag can be moved: the build stops unless the tag still names that commit
                   f'&& test "$(git -C /opt/llama.cpp rev-parse HEAD)" = "{LLAMA_CPP_COMMIT}"')
CUDA_BASE = "nvidia/cuda:12.8.1-devel-ubuntu24.04"   # the development machine's llama.cpp CUDA version; Modal hosts: driver API 13.3
LLAMA_DIR = "/opt/llama.cpp/build/bin"
LLAMA_ARGS = "-ngl 99 --no-slots --log-verbosity 2"   # see the module docstring: no prompt in any log or endpoint

# 🔍 the text finder's two builds (transapp/worker/finder.py [finder]), compiled in this image the same way as the
# translator's, instead of copied from someone's machine: a llama-server from a dynamic build cannot start without the
# libraries beside it (libllama, libggml*, libmtmd, the CUDA backend), and a binary built elsewhere is not repeatable.
# The development PC's own runs are b13017 (fast) and b12994 (stock), recorded with their commits and checksums in
# our own measurements. The fast one there is upstream b13017 plus an
# inert statistics patch only, and draft-mtp — its `--spec-type draft-mtp` args (config.py [finder].fast_args) — is
# upstream at that tag, so the tag itself is what to build.
FINDER_BUILDS = {
    # role: (ref, commit the tag named on 2026-12-07 (git ls-remote), where the build lands)
    "fast": ("b13017", "f5e106b4e28cd3d25dbb394bf8fd4bd1db02e49a", "/opt/llama-finder-fast"),
    "stock": ("b12994", "c3e91d61a262592ee475a3f8fd4c48253a0e4432", "/opt/llama-finder-stock"),
}
FINDER_DIRS = {role: where + "/build/bin" for role, (_, _, where) in FINDER_BUILDS.items()}


def finder_clone(role):
    """The git clone for one finder build, its tag pinned to the commit it named (a tag can be moved: the build stops
    unless the tag still names that commit — the same guard as the translator's LLAMA_CPP_CLONE)."""
    ref, commit, where = FINDER_BUILDS[role]
    return (f"git clone --depth 1 --branch {ref} https://github.com/ggml-org/llama.cpp {where} "
            f'&& test "$(git -C {where} rev-parse HEAD)" = "{commit}"')


def finder_build(role):
    """The cmake line for one finder build: the translator's flags exactly (GGML_CUDA on, no GPU at build time, the
    linker flag for the libcuda only the GPU host provides, arch 89 = the L40S, no tests), one target."""
    ref, _, where = FINDER_BUILDS[role]
    return (f"cd {where} && cmake -B build -DGGML_CUDA=ON -DGGML_NATIVE=OFF -DCMAKE_CUDA_ARCHITECTURES=89 "
            "-DLLAMA_BUILD_TESTS=OFF -DCMAKE_EXE_LINKER_FLAGS=-Wl,--allow-shlib-undefined "
            "&& cmake --build build --config Release -j 8 --target llama-server")

# The container (Modal: `cpu` / `memory` are the request, billed "whichever is higher: your request or actual usage";
# over a set limit = OOM kill; modal.com/docs/guide/resources). memory: the worker and llama-server as before (32 GiB,
# to measure on the first project) + the project in /dev/shm, which counts as the container's memory: a 200-page project
# of scanned pages is about 1.7 GB (8.6 MB a page measured on test projects: src 0.85 + clean 3.9 + out 3.9),
# plus during a start the opened uploads held once in memory by the core (200 x 1.3 MB typical, 2 GB at the 10 MB a page
# limit) and one sealed file in flight: + 4 GiB.
# Measured 2026-12-10 (run2): the peak (MemAvailable drop) 25.8 GiB; + a 200-page project in /dev/shm and the opened
# uploads (3.7 GB) + 25 % = 36.9 GiB: the request stays. Measured 2026-12-11 (pcheck, P1: the finder's pass beside the reading
# adds a third model load at once): peak 29.2 GiB + 3.7 GB + 25 % = about 40 GiB: the request is 40 GiB.
# ⏳ scaledown_window = 2, Modal's shortest: an idle container is billed until it goes, and a warm one saves the next
# task little. Measured on Modal 2026-12-11 (three start checks):
#   - a cold container runs the method 2.4 - 6.2 s after the call (eight of nine L40S starts; one took 56 s, two
#     L40S were asked for at that moment), and its first translator load takes about 4 s longer than a warm one's;
#   - with the window at 60 a container stayed 108 - 121 s after its last task: about 105 - 117 won, more than a
#     short project's whole run, and up to the same again while a price waits for its confirm;
#   - with a window of 2 - 15 it goes about 12 s after a task that ended 45 s or later in its life (a container
#     younger than half a minute stays to an age of 32 - 36 s). Windows of 20 - 30 gave 12, 36 or 48 s there: not
#     ours to choose.
# A task sent in that time still runs on the container (seen up to 10.5 s after a task's end); a later one starts a
# new container.
# 🧮 max_containers = 5 (before launch, 2026-12-17; it was 1): up to five tasks run at once, each on an L40S container
# of its own (projects of different users, or a paid account's projects at once: limits.js jobsAtOnce); a sixth waits in
# Modal's queue until one of the five is free, and the job refuses one that waited more than MAX_WAIT (queue_timeout).
# While a task waits, the Worker shows "Waiting for a free GPU" (projects.js gpuWaits). Modal's Starter plan allows 10
# GPUs at once per workspace ("250 containers + 10 GPU concurrency", modal.com/pricing, read 2026-12-17): gpu_check and
# any other app of the workspace count into those 10. Each container is billed only while it lives, as before; five
# at once cost up to five times as much per hour (the workspace's budget, RUNBOOK O8, stays the cap).
# With big projects on 8: a run of theirs may hold a container for hours.
GPU = {"gpu": "L40S", "max_containers": 8 if BIG else 5, "scaledown_window": 2, "cpu": 2.0, "memory": 40960}
# 🪶 The light run (pipeline.LIGHT_KEYS, light_kind): a page action (🙈 hide / show, 🗑 delete),
# the style note alone or a change of the names list alone (📛 "Not a name", a name no line uses) runs no model, no
# worker process and no translator - it rewrites the sealed job.json and the
# page's history step, or removes the page's files. Measured on the development PC with the card hidden (pipeline.work,
# the production session factory, a made-up 4-page project): 0.01 - 0.23 s a task, no child process, peak 71 MB; the core
# imports numpy and Pillow, nothing of the worker's (no torch, cv2, onnxruntime, transformers). So such a task runs on a
# CPU container of its own (`Light`) instead of a cold L40S start that letters nothing (about 18 won). So does a free
# ↶ / ↷ (pricing v2, the Worker's `move` mark; projects.js boxTask gives it `light` in every state): its files put back from
# the step's saved pages, nothing erased or lettered; a move whose plan would letter a page is refused there
# (move_letters, pipeline._light_move), nothing changed, and comes back to the GPU class, free all the same.
# memory: the process (about 0.1 GB) + the project in /dev/shm. The Worker marks one of the light kinds, and a free move,
# in every state it sends one in (projects.js lightOf, boxTask: every page lettered, done / failed / stopped, or the project
# waiting, for the yes to its price, say); a free move of more than 200 pages only at rest. At rest with every page
# lettered the job fetches the small files and the named pages' pictures only (pipeline._Run._lazy_ok). A project that fails
# _lazy_ok (not at rest, a page not lettered yet, a pending redo, an uncut strip, a page without its history index or its
# picture) is fetched whole: 200 pages x 8.6 MB = 1.7 GB. A free move also fetches the saved pages it puts back: at
# most a whole group's (Replace all over 200 pages: the lines and the lettered picture of each, about 4 MB a page =
# 0.8 GB), and those that put a page a stopped store write left otherwise back first (pipeline._mend_fetch: the same
# files, of those pages only). So 0.1 + 1.7 + 0.8 = 2.6 GB, + 0.3 on their way (r2sync.AT_ONCE), + 25 %: 4 GiB.
# 500 pages (BIG): one free ↶ of a Replace all fetches 500 x (8.6 + 3.9 MB) = 6.3 GB, + 0.4: 8 GiB. A page hidden while such
# a project waits fetches it whole: 4.3 GB, 5.9 GB with uploads at their limit (2 GB, limits.js projectBytes), + 0.4.
# An int `memory` on Modal is a request, not a hard limit (the container may use more when its host has room, billed by use). One core (billed by request or use,
# whichever is higher). max_containers 8, for all users: the opening of a project file runs here too, and a large one takes
# minutes, so four of them would hold up every page action. timeout 15 minutes: an opening has 9 at most (openfile.OPEN_MOST),
# the rest is for clearing what it stored when it did not get through. Two tasks of one project never run at once on either class, also side by side: the Worker
# sends a task only while the project is not busy (projects.js busy(), grace 35 min > MAX_WAIT 30 min), and of two sent
# at the same moment only the one whose claim of the project is written (projects.js takeEnvelope) goes on.
# scaledown_window 60: people press ↶ / ↷ several times in a row, and a new container takes about 6 s to start. With 60 a
# container stays 108 - 121 s after its last task (measured on the GPU class, above), with 2 about 12 s: about 100 s more of
# one core and 4 GiB, $0.0025 at $0.0000131 a core-second and $0.00000222 a GiB-second (modal.com/pricing), 1.15 times
# that for REGION. A waiting container takes the next task of any user, so the waiting ones do not count against the 8. It
# holds nothing of the task before: its folder is wiped, its key dropped (pipeline.work), its objects collected (_work).
# LIGHT_RUN = False sends every task to the GPU class again (the Worker's mark is then only a clear label); the Worker's
# own switch (wrangler.toml LIGHT_RUN) drops the mark without a Modal deploy.
LIGHT = {"max_containers": 8, "scaledown_window": 60, "cpu": 1.0, "memory": 8192 if BIG else 4096, "timeout": 900}
LIGHT_RUN = True
# The free one-page translator (deploy/onepage.py): a class of its own, so that no paying user's task ever waits for a free
# page. Two containers at most: whatever the Worker's counts did, more than two free pages never run at once. Its work is
# waiting for Fireworks (a page: about 3 s), so one core and 1 GB. The window says 2 s; in a trial
# (2026-12-28) Modal kept the container 24 to 36 s after a lone page.
ONE_PAGE = {"max_containers": 2, "scaledown_window": 2, "cpu": 1.0, "memory": 1024, "timeout": 120}
FINDER_MORE_ARGS = "--n-cpu-moe 0"   # 🔍 the finder's models wholly on the card (engine_env)
PAGE_SLOTS = 4             # ⚡ pages at a time in a stage, and the translator's request slots (engine_env)
MAX_PAGES = 500 if BIG else 200   # pages per task (the paid plan's limit; the memory above is sized for it)
UNPACKED_PAGES = 200       # ... and how many of PAGE_MB an archive may have in all
ARCHIVE_MB = 1000          # one archive's own size, where big projects are on (else the core's own number)
PAGE_MB = 10               # one page unpacked from an archive (= the Worker's LIMIT_PAGE_MB for a loose page)
READ_PAGE_MP = 4           # 📏 the size line: a page above 4 megapixels is made smaller to it before it is read (engine_env)
# one task (a 200-page project included; 500 pages take about 2 hours); Modal allows 1 s … 24 h, default 300 s. With big
# projects on, a run ends itself long before by its own pages (longrun.Long.end_after)
TIMEOUT = (4 if BIG else 1) * 60 * 60
ENABLE_SNAPSHOT = False    # memory snapshots: left off (the models load in worker subprocesses, which a snapshot of this
                           # process does not hold; and a snapshot must never hold a project; a cold container's
                           # enter hook takes 0.2 - 0.3 s, measured 2026-12-11: nothing for a snapshot to save)

# The worker's packages = the versions it runs on the development PC (2026-11-24).
# torch / torchvision are the CUDA 13.0 builds there ("2.14.1+cu130"), so they come from PyTorch's cu130 index.
TORCH_PIP = ["torch==2.14.1", "torchvision==0.29.1"]
TORCH_INDEX = "https://download.pytorch.org/whl/cu130"
CRYPTO_PIP = "cryptography==50.0.2"   # deploy/crypt.py (sealed files, the envelope)
# hosted-only packages (not on the development PC): the versions current on 2026-11-24, not run on a GPU host yet
BOTO3_PIP = "boto3==1.44.10"            # deploy/r2sync.py (the object store)
WEB_PIP = "fastapi[standard]==0.162.5"  # the start endpoint
WORKER_PIP = ["aiohttp==3.14.5", "pillow==12.3.0", "libarchive-c==5.3", "numpy==2.5.2", "transformers==5.20.1",
              "safetensors==0.8.0",
              "rfdetr==1.7.0", "supervision==0.28.0", "onnxruntime==1.32.0", "opencv-python-headless==5.1.0.95",
              "pyyaml==6.0.3", "jaconv==0.5.0", "fugashi==1.5.2", "unidic-lite==1.0.8", "sentencepiece==0.2.2",
              "fonttools==4.68.0", "psd-tools==1.27.0", CRYPTO_PIP, BOTO3_PIP]
# poppler-utils: pdftoppm (.pdf uploads). libgl1 + libglib2.0-0: supervision (an rfdetr dependency) requires the GUI build
# `opencv-python` next to the headless one; its cv2 needs these two libraries, which a slim image lacks.
# libarchive13t64: the C library behind .rar / .cbr / .7z / .cb7 uploads (libarchive-c is only the Python binding). It used
# to arrive as cmake's own dependency, so it would have gone the day cmake left the image, and the refusal then blamed
# "libarchive-c is missing"; named here it is part of what the image promises. (The binding is loaded by the decode child
# only, transapp/pageimport.py `_archive_main`; that the C library loads is checked by `selfcheck`'s "libarchive" probe
# below, `pageimport.libarchive_c_ok` in a child of its own.)
# libfribidi0: Pillow's wheels carry raqm and HarfBuzz but load FriBiDi from the system at run time; without it every
# `direction=` / `features=` / `language=` draw raises "… not supported without libraqm", which is how Japanese lettering
# (letter_v.py, vertical "ttb") failed on the first hosted ->ja project (showcase run, 2026-12-12). `selfcheck`'s "raqm"
# probe below says whether a container has it.
APT = ["poppler-utils", "libgl1", "libglib2.0-0", "libarchive13t64", "libfribidi0"]
# 🪶 the light container's packages (LIGHT): what pipeline.work + the core's page actions / style note / free moves
# import - numpy and Pillow (transapp's top-level imports), the envelope and the sealed files, the store - the worker's
# versions, nothing else
LIGHT_PIP = ["numpy==2.5.2", "pillow==12.3.0", CRYPTO_PIP, BOTO3_PIP]
ONE_PIP = ["pillow==12.3.0", CRYPTO_PIP, BOTO3_PIP]   # the one-page task's (ONE_PAGE)
LIGHT_IMPORTS = ("PIL", "numpy", "boto3", "cryptography")

# What the worker opens under paths.models (transapp/worker: detect.py, ocr.py + paddle_ocr.py, inpaint.py); the Volume
# holds exactly these (tests/test_deploy_pipeline.py checks the names against the worker's code).
MODEL_FILES = {
    "koharu-layout-highres": ["config.json", "model.safetensors"],
    "manga-ocr-base": ["config.json", "preprocessor_config.json", "pytorch_model.bin", "special_tokens_map.json",
                       "tokenizer_config.json", "vocab.txt"],
    "lama": ["anime-manga-big-lama.pt"],
    "ocr/paddle-det": ["inference.onnx", "inference.yml"],
    "ocr/paddle-ko": ["inference.onnx", "inference.yml"],
    "ocr/paddle-en": ["inference.onnx", "inference.yml"],
    "ocr/paddle-ru": ["inference.onnx", "inference.yml"],
    "ocr/paddle-latin": ["inference.onnx", "inference.yml"],   # Polish first (langs.SOURCES["pl"].ocr)
    "ocr/paddle-cyr": ["inference.onnx", "inference.yml"],     # Ukrainian first (langs.SOURCES["uk"].ocr)
    # 🔍 the text finder (transapp/worker/finder.py, [finder] in transapp/config.py): two llama.cpp builds (fast + stock)
    # and the two Qwen4 GGUFs. The stock shard 2 is shared by both models (P152s is built to load it), so the Volume
    # holds: fast shard 1, stock shard 1, the shared shard 2, one projector. Relative names = config.py's defaults.
    "qwen4": ["Qwen4-35B-A3B-p152s-00001-of-00002.gguf", "Qwen4-35B-A3B-p152s-00002-of-00002.gguf",
              "Qwen4-35B-A3B-UD-Q4_K_XL-00001-of-00002.gguf", "Qwen4-35B-A3B-UD-Q4_K_XL-00002-of-00002.gguf",
              "mmproj-F16.gguf"],
}
# (the finder's two llama.cpp builds are compiled into the image — FINDER_BUILDS — not copied from the Volume: a dynamic
# build needs its libraries beside it, and a binary built on another machine is not repeatable)
LLM_FILES = ["llm/model.gguf", "llm/mmproj.gguf"]


def model_files(with_llm=True):
    """The Volume's files (paths relative to the models folder)."""
    out = [f"{d}/{n}" for d, names in MODEL_FILES.items() for n in names]
    return out + (LLM_FILES if with_llm else [])


def volume_report(models_dir, with_llm=True):
    """-> {"present": {rel: bytes}, "missing": [rel]} of model_files() under models_dir (symlinks followed)."""
    present, missing = {}, []
    for rel in model_files(with_llm):
        p = os.path.join(models_dir, *rel.split("/"))
        if os.path.isfile(p):
            present[rel] = os.path.getsize(p)
        else:
            missing.append(rel)
    return {"present": present, "missing": missing}


def upload_plan(models_dir, gguf="", mmproj=""):
    """-> [(local real path, Volume path)] for `upload`, or ValueError naming what is missing. The GGUF pair may go up in
    a second run (it is 16.7 GB) but always as a pair."""
    rep = volume_report(models_dir, with_llm=False)
    if rep["missing"]:
        raise ValueError("missing in " + models_dir + ": " + ", ".join(rep["missing"]))
    plan = [(os.path.realpath(os.path.join(models_dir, *rel.split("/"))), "/" + rel) for rel in rep["present"]]
    if bool(gguf) != bool(mmproj):
        raise ValueError("the translator model needs both --gguf and --mmproj")
    for src, rel in ((gguf, LLM_FILES[0]), (mmproj, LLM_FILES[1])):
        if src:
            if not os.path.isfile(src):
                raise ValueError("not a file: " + src)
            plan.append((os.path.realpath(src), "/" + rel))
    return plan


def engine_env():
    """The transapp config of the GPU container as TRANSAPP_<SECTION>_<KEY> variables (transapp/config.py), plus TMPDIR.
    A Secret with the same names wins (setdefault in `_setup`)."""
    return {"TRANSAPP_PATHS_DATA": DATA, "TRANSAPP_PATHS_MODELS": MODELS, "TRANSAPP_PATHS_FONTS": ROOT + "/fonts",
            "TMPDIR": TMP,
            "TRANSAPP_GPU_EXCLUSIVE": "false",       # the card holds every model at once (DESIGN)
            "TRANSAPP_GPU_MIN_FREE_RAM_GB": "0",      # the container's RAM is its own; no other program to leave room for
            "TRANSAPP_FEATURES_LINKS": "false", "TRANSAPP_FEATURES_KOHARU": "false",
            # which models may translate a project: this app's own (Gemma 4) and Hy4 (deploy/fireworks.py)
            "TRANSAPP_FEATURES_TRANSLATORS": "gemma hy4",
            "TRANSAPP_LIMITS_MAX_PAGES": str(MAX_PAGES),
            # an archive is unpacked into the memory folder: one page at most the upload limit of a loose page (the
            # Worker's LIMIT_PAGE_MB), all of them at most UNPACKED_PAGES x that
            "TRANSAPP_LIMITS_MAX_PAGE_MB": str(PAGE_MB), "TRANSAPP_LIMITS_MAX_UNPACKED_MB": str(UNPACKED_PAGES * PAGE_MB),
            **({BIG_ENV: "1", "TRANSAPP_LIMITS_MAX_ARCHIVE_MB": str(ARCHIVE_MB)} if BIG else {}),
            # 📏 the size line (limits.read_page_mp, core Jobs._size_line; the rule "pages above 4 MP are made
            # smaller", 12-12): a page above it becomes that size before it is read, the strip cut first (a piece is a
            # page); its downloads are that size too (the upload hint says so: cloud.sizeLine). Never refuses a page; the
            # upload limits stay (64 MP, LIMIT_PAGE_MB). Off in the app on your own PC (the core's default 0)
            "TRANSAPP_LIMITS_READ_PAGE_MP": str(READ_PAGE_MP),
            "HF_HUB_OFFLINE": "1", "TQDM_DISABLE": "1",
            "TRANSAPP_LLM_MODE": "managed", "TRANSAPP_LLM_URL": "http://127.0.0.1:8197",
            "TRANSAPP_LLM_SERVER_BIN": LLAMA_DIR + "/llama-server", "TRANSAPP_LLM_LIB_DIR": LLAMA_DIR,
            "TRANSAPP_LLM_MODEL_FILE": LLM_MODEL_FILE, "TRANSAPP_LLM_MMPROJ_FILE": LLM_MMPROJ_FILE,
            "TRANSAPP_LLM_ARGS": LLAMA_ARGS, "TRANSAPP_LLM_IDLE_SECONDS": "0",
            # 🔍 the text finder (transapp/worker/finder.py): on by default, as in the local app. Its two llama.cpp builds
            # are compiled into this image (FINDER_BUILDS -> absolute paths, which finder_section keeps as they are); its
            # Qwen4 models come from the Volume under [finder]'s relative names. Both passes listen on one port in turn
            # (finder.Server). Missing files: the core reads the page the usual way and says so in a plain sentence.
            "TRANSAPP_FINDER_ON": "true", "TRANSAPP_FINDER_PORT": "8198",
            # both of its models wholly on the card: the app's own lists keep 4 / 30 layers' expert weights on the
            # processor, for a 12 GB card; on the L40S that made the finder stage 4x slower (7 made-up pages: 125 s ->
            # 32 s, 151 s -> 49 s). 11.3 GiB (fast) / 25.2 GiB (full) of the card's 45
            "TRANSAPP_FINDER_MORE_ARGS": FINDER_MORE_ARGS,
            "TRANSAPP_FINDER_FAST_SERVER_BIN": FINDER_DIRS["fast"] + "/llama-server",
            "TRANSAPP_FINDER_FAST_LIB_DIR": FINDER_DIRS["fast"],
            "TRANSAPP_FINDER_FAST_MODEL": "qwen4/Qwen4-35B-A3B-p152s-00001-of-00002.gguf",
            "TRANSAPP_FINDER_FAST_MMPROJ": "qwen4/mmproj-F16.gguf",
            "TRANSAPP_FINDER_STOCK_SERVER_BIN": FINDER_DIRS["stock"] + "/llama-server",
            "TRANSAPP_FINDER_STOCK_LIB_DIR": FINDER_DIRS["stock"],
            "TRANSAPP_FINDER_STOCK_MODEL": "qwen4/Qwen4-35B-A3B-UD-Q4_K_XL-00001-of-00002.gguf",
            "TRANSAPP_FINDER_STOCK_MMPROJ": "qwen4/mmproj-F16.gguf",
            # the finder's answers one page after the other (finder.parallel 1): with requests side by side llama.cpp
            # decodes them in one batch and the boxes come out otherwise - 2026-12-10's run2 got whole balloons for
            # the text on the full model's two pages of a 14-page project, its letter size 37 -> 80 px; one at a time
            # gives the same boxes in every run. (finder.second_look stays off:
            # on only if it costs nothing; at 1 slot it cost +1.8 won a page for the made-up text-less page's 6
            # pieces, which are kept as drawn - the picture unchanged - and not billed)
            "TRANSAPP_FINDER_PARALLEL": "1",
            # ⏩ the finder's fast pass beside the reading (finder.ahead_readers): the
            # pass needs the page pictures only, so it runs while the pages are read, and the finder stage takes its
            # kept answers. The reading in 2 processes meanwhile: the translator (19.1 GB), 4 readers (19.4 GB) and
            # the fast model (11.6 GB) do not fit the card's 46 GB together, 2 readers do (40.4 GB), and 2 read 7
            # pages as fast as 4 (27.5 against 27.4 s, 2026-12-10's run 2; to measure with the pass beside)
            "TRANSAPP_FINDER_AHEAD_READERS": "2",
            # ⚡ what a run uses of the processor beside the card (the container's
            # processor is billed by use, and it shows all the host's cores - 18 - for the 2 asked):
            # - OpenCV's own thread pool takes a thread per core shown and keeps them waiting actively between two
            #   pieces of work. Capped at 4, by OpenCV's own environment name (the workers inherit it,
            #   config.child_env): 7 made-up pages 710 -> 500 processor seconds in the same seconds; the same output at
            #   1 / 2 / 4 / 8 threads, value by value, in every worker (reading, erasing, lettering, planning; checked
            #   on a development machine's processor);
            # - the readers' threads asleep while idle (gpu.quiet_threads) and the leftover check's bands by 4 readers
            #   side by side (gpu.left_readers): 500 -> 393 processor seconds and the lettering's end 2.6 s sooner on 7
            #   Korean pages (14 pages: 1182 -> 806, 3.6 s); a Japanese project and a single page: about nothing. The
            #   Korean reading itself ends about 4 s later - behind the finder's fast pass from about 4 pages on
            "OPENCV_FOR_THREADS_NUM": "4",
            "TRANSAPP_GPU_QUIET_THREADS": "true", "TRANSAPP_GPU_LEFT_READERS": "4",
            # ⚡ 2 kept lettering workers side by side next to the translation (gpu.letter_workers; measured
            # 2026-12-12, run 2 on the L40S, made-up pages): a Japanese project of 20 pages 305 -> 178 s (its leftover
            # check runs on the card: each worker about 5 GB more, peak 29 GB), 7 pages about 3 % sooner; Korean (the
            # check on the processor) neither gains nor pays. 3: no better than 2 on 7 pages, 34 GB. Pictures and
            # answers the same as with one worker (a check that could not run reads never checked, not clean)
            "TRANSAPP_GPU_LETTER_WORKERS": "2",
            # ⚡ 4 pages at a time in the reading / erasing / lettering stages, 4 request slots on the translator model
            # (art lines planned beside the translation), and the translator loaded while the pages are read
            # (llm.early_load): 7 made-up pages 275 -> 203 s on the L40S with finder requests side by side (measured
            # 2026-12-10, run2; with the finder one request at a time about 196 s, to measure); 2 / 6 / 8 slots
            # measured: past 4 the gain is within one run's spread and the card's memory runs short
            "TRANSAPP_GPU_PAGE_SLOTS": str(PAGE_SLOTS), "TRANSAPP_LLM_PARALLEL": str(PAGE_SLOTS),
            "TRANSAPP_LLM_EARLY_LOAD": "true"}


# deploy/'s files in every image (not deploy/worker/: Cloudflare): the job's own modules, all of them
DEPLOY_FILES = ("__init__.py", "crypt.py", "r2sync.py", "fireworks.py", "longrun.py", "pipeline.py", "openfile.py", "onepage.py", "modal_app.py")


def build_id():
    """The commit this deploy is built from (status.json "build"): WILLTOON_BUILD when set (the image sets it, so the
    container agrees with the development machine), else `git rev-parse` of the repo (+ "-dirty" with uncommitted changes)."""
    b = os.environ.get(BUILD_ENV)
    if b:
        return b
    try:
        r = subprocess.run(["git", "-C", REPO, "rev-parse", "--short=12", "HEAD"], capture_output=True, text=True, timeout=10)
        if r.returncode != 0:
            return "uncommitted"
        d = subprocess.run(["git", "-C", REPO, "status", "--porcelain"], capture_output=True, text=True, timeout=30)
        return r.stdout.strip() + ("-dirty" if d.stdout.strip() else "")
    except (OSError, subprocess.SubprocessError):
        return "unknown"


def check_start(task, now=None):
    """What `start` does before spawning -> the checked task with its arrival time; pipeline.TaskError (a ValueError,
    `.code`) = answer 400. The endpoint holds no key: it checks the envelope's clear labels (user, job, action = the
    task's) and its time against its own clock (CRYPTO_FORMAT §9.3 step 4: at most crypt.TASK_MAX_AGE = 600 s old, at
    most 60 s ahead); the GPU job opens it against `arrived` and refuses a task that waited more than pipeline.MAX_WAIT
    = 1800 s after it, so the real window from the envelope's `t` to its opening is 600 + 1800 = 2400 s."""
    from deploy import onepage, pipeline   # noqa: PLC0415
    now = int(time.time()) if now is None else now
    if isinstance(task, dict) and task.get("action") == onepage.ACTION:   # (a free page: no user, no project)
        return onepage.check(task, now)
    t = pipeline.check_task(task, now=now)
    t["arrived"] = now
    return t


def spawn_target(t, on=None):
    """🪶 Which class runs a checked task (check_start's answer): "light" (the CPU class `Light`) for an edit, or the start
    of a project file (`open`), the Worker marked `light` 1 - pipeline.check_task lets the mark through only on an edit
    that holds nothing (no fix, extra or quote) and on such a start - and "gpu" (`Pipeline`) for every other task, and
    for every task while LIGHT_RUN is off. The mark only picks the machine: the light container opens the envelope and
    checks the sealed kind itself (pipeline.light_kind), so a wrong mark is refused there (bad_task, the project as it
    was), never run; the GPU class runs every kind."""
    if t.get("action") == "onepage":
        return "onepage"
    on = LIGHT_RUN if on is None else on
    mark = t.get("light")
    kind = t.get("action") == "edit" or (t.get("action") == "start" and t.get("open") == 1)
    return "light" if on and kind and type(mark) is int and mark == 1 else "gpu"


def close_process():
    """Close this process to the other processes of the same user: prctl(PR_SET_DUMPABLE, 0) makes its
    /proc/<pid>/environ and /proc/<pid>/mem unreadable to them and refuses their ptrace. Needed because taking a variable
    out of os.environ does not change the environment block the process was started with, which Linux keeps showing in
    /proc/<pid>/environ: without this, any child (a page worker, pdftoppm on an uploaded PDF, llama-server) could read
    the pipeline key and the storage keys there. A child started later is an ordinary process again (exec resets the
    flag), and it is started without the secrets. The job itself can no longer open its own /proc/self/environ either
    (the file belongs to root then); it never needs to. -> True when the kernel took it."""
    import ctypes   # noqa: PLC0415
    try:
        return ctypes.CDLL(None, use_errno=True).prctl(4, 0, 0, 0, 0) == 0   # 4 = PR_SET_DUMPABLE
    except (OSError, AttributeError):
        return False


def environ_closed(timeout=30):
    """Asks a child process to read this process's /proc/<pid>/environ. -> True when the child is refused."""
    code = ("import sys\n"
            "try:\n"
            "    open('/proc/%d/environ', 'rb').read(1)\n"
            "except OSError:\n"
            "    sys.exit(0)\n"
            "sys.exit(1)\n") % os.getpid()
    return subprocess.run([sys.executable, "-c", code], timeout=timeout).returncode == 0


def guard_process():
    """close_process(), then the proof: a child process is asked to read this process's start environment
    (environ_closed). If it still can (a runtime that ignores the prctl call), the job must not take its keys:
    RuntimeError, and the container does not start. Fail closed: no task runs with the secrets exposed."""
    took = close_process()
    if not environ_closed():
        raise RuntimeError("the job's start environment is readable by its child processes "
                           f"(prctl taken: {took}): refusing to take the keys")


def take_keys(env=None):
    """Move the pipeline key(s) out of the environment (no subprocess inherits them) -> [PEM text] the job holds.
    The first PEM of WILLTOON_PIPELINE_KEY is the current key. A later PEM (the old key, during a key change) is held only
    while the setting WILLTOON_PIPELINE_OLD_KID names its `kid`; any other PEM is dropped, so an old key left in the
    Secret by mistake opens nothing (README_modal §2 "Key change": the setting and the old PEM go at the end)."""
    from deploy import pipeline   # noqa: PLC0415
    env = os.environ if env is None else env
    pems = pipeline.keys_from_text(env.pop(KEY_ENV, "") or "")
    old_kid = (env.pop(OLD_KID_ENV, "") or "").strip()
    held = pems[:1]
    if old_kid:
        held += [p for p, kid in zip(pems[1:], key_ids(pems[1:])) if kid == old_kid]
    return held


def key_ids(keys):
    """The public ids (`kid`, CRYPTO_FORMAT §9.1) of the held keys: public values, safe to show."""
    from deploy import crypt   # noqa: PLC0415
    out = []
    for k in keys:
        try:
            out.append(crypt.public_info(k)["kid"])
        except crypt.CryptError:
            out.append("unreadable")
    return out


WORKER_IMPORTS = ("cv2", "onnxruntime", "rfdetr", "transformers", "safetensors", "jaconv", "fugashi", "unidic_lite",
                  "fontTools", "yaml", "PIL", "numpy", "boto3", "torch", "cryptography")


def place():
    """The region Modal started this container in (it sets MODAL_REGION: "us-east", "us", …), for the log and the
    self-check; "?" where there is none (outside Modal) or the value is no region's name."""
    r = os.environ.get("MODAL_REGION") or ""
    return r if re.fullmatch(r"[a-z]{2,12}(-[a-z0-9]{1,12}){0,3}", r) else "?"


def _here():
    here = place()
    if here != "?" and here.split("-")[0] != REGION:
        raise RuntimeError(f"this container runs in {here}, not in {REGION}")
    return here


def selfcheck(models_dir=MODELS, fonts_dir=ROOT + "/fonts", imports=WORKER_IMPORTS, llama_bin=None, mem_dir=MEM_DIR,
              keys=None, child_probe=False, light=False):
    """One GPU container's own check (`gpu_check`): the region it runs in (REGION), the worker's imports, CUDA as torch and
    onnxruntime see it, the Volume's files, pdftoppm, the fonts, `llama-server --version`, the memory folder
    (must be tmpfs / ramfs; its size), the pipeline key ids and, with child_probe, that a child process cannot read this process's start environment
    (close_process). light = True (🪶 the CPU container `Light`, `light_check`): the region, its own imports (pass
    LIGHT_IMPORTS), the memory folder, the keys and the child probe only (no card, Volume, fonts, pdftoppm
    or model servers there).
    -> a dict, "ok" = nothing failed. No key material in it (kids are public)."""
    import importlib   # noqa: PLC0415
    from deploy import pipeline   # noqa: PLC0415
    out = {"python": sys.version.split()[0]}
    bad = []

    def probe(name, f):
        try:
            out[name] = f()
        except Exception as e:   # noqa: BLE001 (every failure is reported, none stops the check)
            out[name] = f"FAILED {e.__class__.__name__}: {e}"[:300]
            bad.append(name)

    probe("region", _here)
    for mod in imports:
        # str(): torch.__version__ is a TorchVersion (a str subclass from torch), and the report is unpickled by the local
        # modal client, which has no torch: "DeserializationError … 'torch' module is not available" (gpu_check, 2026-12-10)
        probe("import " + mod, lambda m=mod: str(getattr(importlib.import_module(m), "__version__", "ok")))
    if "torch" in imports and "import torch" not in bad:
        def cuda():
            import torch   # noqa: PLC0415
            if not torch.cuda.is_available():
                raise RuntimeError("torch sees no CUDA device")
            return {"device": torch.cuda.get_device_name(0), "cuda": torch.version.cuda,
                    "gpu_gb": round(torch.cuda.get_device_properties(0).total_memory / 2 ** 30, 1)}
        probe("torch cuda", cuda)
    if "onnxruntime" in imports and "import onnxruntime" not in bad:
        probe("onnxruntime providers", lambda: importlib.import_module("onnxruntime").get_available_providers())
    if "fugashi" in imports and "import fugashi" not in bad:   # the Japanese tokenizer of manga-ocr (unidic-lite)
        probe("fugashi tagger", lambda: len(importlib.import_module("fugashi").Tagger()("テスト")))

    def need(path):
        if not path:
            raise RuntimeError("not found")
        return path
    if not light:
        probe("pdftoppm", lambda: need(shutil.which("pdftoppm")))

    def libarchive_c():
        """RAR / 7z uploads need the C library, not just its Python binding: the image names `libarchive13t64` in APT for
        it now, and this is where a container says whether the load really works. Run in a CHILD, as the app runs it (the
        decode child is the only place that imports libarchive): the probe must not load it into this process.

        The child is given the repository the way the app's own children are — `sys.argv[1]` is the root, as strip_cut
        and pageimport start them — not a hard-coded container path, so the probe says the same thing here as in a
        container (`ROOT` is /root there)."""
        root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))   # this file is <root>/deploy/modal_app.py
        if not os.path.isdir(os.path.join(root, "transapp")):
            # in a container Modal runs this file as /root/modal_app.py (file mode), so the line above gives "/";
            # transapp is at ROOT there (first real gpu_check, 2026-12-10: "No module named 'transapp'")
            root = ROOT
        code = ("import sys; sys.path.insert(0, sys.argv[1]); from transapp import pageimport; "
                "ok, why = pageimport.libarchive_c_ok(); print(('ok ' if ok else 'FAILED ') + why); "
                "sys.exit(0 if ok else 1)")
        r = subprocess.run([sys.executable, "-I", "-c", code, root], capture_output=True, text=True, timeout=120)
        text = (r.stdout or r.stderr or "").strip()
        if r.returncode != 0:
            raise RuntimeError(text[-200:] or "libarchive could not be loaded")
        return text[:120]
    rep = {"missing": []}
    if not light:
        probe("libarchive", libarchive_c)

        def raqm():
            """Vertical (Japanese) and right-to-left lettering need Pillow's raqm layout (FriBiDi from APT)."""
            from PIL import features   # noqa: PLC0415
            if not features.check("raqm"):
                raise RuntimeError("Pillow has no raqm layout (libfribidi0 missing?)")
            return {"raqm": features.version("raqm"), "fribidi": features.version("fribidi")}
        probe("raqm", raqm)
        probe("fonts", lambda: len([n for n in os.listdir(fonts_dir) if n.lower().endswith((".ttf", ".otf", ".ttc"))]))
        rep = volume_report(models_dir)
        out["models_present"] = len(rep["present"])
        out["models_missing"] = rep["missing"]
    exe = llama_bin or LLAMA_DIR + "/llama-server"

    def llama():
        env = {**os.environ, "LD_LIBRARY_PATH": os.path.dirname(exe)}
        r = subprocess.run([exe, "--version"], capture_output=True, text=True, timeout=60, env=env)
        text = (r.stdout + r.stderr).strip()
        if r.returncode != 0:
            raise RuntimeError(text[-200:])
        return text.splitlines()[0][:200] if text else "ok"
    if not light:
        probe("llama-server", llama)

    def finder():
        """The text finder's two builds and its model files ([finder] in transapp/config.py). The builds are this image's
        own (FINDER_BUILDS: compiled here, so they must be present and must run); the models come from the Volume. Both
        passes must be usable for the hosted service to read every page the way the local app does; without them the core
        reads the page the usual way (a working, balloon-only deploy), so a missing model is reported, not raised."""
        from transapp import config as _config   # noqa: PLC0415
        f = _config.finder_section(_config.load(secrets=False))
        out_f = {"on": bool((f or {}).get("on", True)), "missing": {}, "builds": {}, "images": {}}
        for role in ("fast", "stock"):
            out_f["missing"][role] = _config.finder_missing(f, role)
            out_f["images"][role] = FINDER_BUILDS[role][0]
            exe = f.get(role + "_server_bin")
            if exe and os.path.isfile(exe):
                env = {**os.environ, "LD_LIBRARY_PATH": f.get(role + "_lib_dir") or os.path.dirname(exe)}
                r = subprocess.run([exe, "--version"], capture_output=True, text=True, timeout=60, env=env)
                text = (r.stdout + r.stderr).strip().splitlines()
                out_f["builds"][role] = text[0][:120] if r.returncode == 0 and text else "FAILED"
            else:
                out_f["builds"][role] = "MISSING from the image"
        return out_f
    if not light:
        probe("finder", finder)

    def memory():
        os.makedirs(mem_dir, exist_ok=True)
        info = pipeline.mem_info(mem_dir)
        if not info["memory"]:
            raise RuntimeError(f"{mem_dir} is not tmpfs / ramfs: projects would be written to disk")
        return info
    probe("memory folder", memory)

    def held():
        ids = key_ids(keys or [])
        if not ids or "unreadable" in ids:
            raise RuntimeError(f"pipeline keys: {ids or 'none'} (Secret {SECRET_KEY}, {KEY_ENV})")
        return ids
    probe("pipeline keys", held)
    if child_probe:
        def closed():
            if not environ_closed():
                raise RuntimeError("a child process can read /proc/<pid>/environ of the job: the secrets are exposed to it")
            return "closed"
        probe("secrets closed to child processes", closed)
    out["failed"] = bad
    out["ok"] = not bad and not rep["missing"]
    return out


def _setup():
    """@modal.enter: the process closed to its children first (guard_process: it raises, and the container does not
    start, when a child can still read the start environment), the container's region into the log,
    then the config from the environment,
    the store from the R2 Secret, the pipeline key(s) taken out of the environment: no worker process or llama-server
    inherits a secret, and none can read one from this process's /proc entry."""
    guard_process()
    print("container in region", place())
    for k, v in engine_env().items():
        os.environ.setdefault(k, v)
    for d in (MEM_DIR, DATA, TMP):
        os.makedirs(d, mode=0o700, exist_ok=True)
    from deploy import fireworks, pipeline, r2sync   # noqa: PLC0415
    from transapp import config   # noqa: PLC0415
    keys = take_keys()
    store = r2sync.from_env()
    for k in r2sync.R2_ENV:
        os.environ.pop(k, None)
    _HY4["key"] = fireworks.key_from_env()   # Hy4's key out of the environment too (None: no Secret on this service)
    pipeline.sweep(MEM_DIR)
    return config.load(), store, keys


_HY4 = {"key": None}   # the Fireworks key source _setup took (fireworks._Held: no str / repr shows the key)


def _setup_one():
    """The one-page container's start: as _setup, without the app's core (it needs none). -> (R2 client, bucket, keys,
    the Fireworks key source)"""
    guard_process()
    from deploy import fireworks, r2sync   # noqa: PLC0415
    keys = take_keys()
    s3, bucket = r2sync.from_env()
    for k in r2sync.R2_ENV:
        os.environ.pop(k, None)
    return s3, bucket, keys, fireworks.key_from_env()


def _work_one(task, s3, bucket, keys, key):
    """One free page (onepage.work). Its client gives up sooner than a project's: a visitor is waiting."""
    from deploy import fireworks, onepage   # noqa: PLC0415
    return onepage.work(task, s3, bucket, keys, fireworks.Client(key, timeout=onepage.WAIT, retries=1, deadline=60))


def hy4_client():
    """pipeline.work's `hy4`: a Fireworks client for one task of a Hy4 project (the key source _setup took; None when
    this service has no key: the client's first request is then Down("key"), the project pauses)."""
    from deploy import fireworks   # noqa: PLC0415
    return fireworks.Client(_HY4["key"])


def _work(cfg, store, keys, task, keep=None, light=False):
    """light = True: 🪶 the CPU container (`Light`): a marked page action / style note / names list / free ↶ ↷ only
    (pipeline.light_kind, _light_move), and no Hy4 client (it holds no Fireworks key and translates nothing). Its
    container waits a while for the next task: what the ended one read is collected at once (its objects point at each
    other, so they would stay until Python's next own round)."""
    from deploy import longrun, pipeline   # noqa: PLC0415
    try:
        return pipeline.work(task, store, cfg, keys, keep=keep, mem_dir=MEM_DIR, hy4=None if light else hy4_client,
                             light=light, long=longrun.Long(most=TIMEOUT - 600) if BIG and not light else None)
    finally:
        if light:
            gc.collect()


try:
    import modal
except ImportError:   # outside Modal (the tests): the pure parts above are all there is
    modal = None


if modal is not None:
    app = modal.App(APP_NAME)
    models_volume = modal.Volume.from_name(VOLUME_NAME, create_if_missing=True)
    r2_secret = modal.Secret.from_name(SECRET_R2)
    key_secret = modal.Secret.from_name(SECRET_KEY)
    fireworks_secret = modal.Secret.from_name(SECRET_FIREWORKS)   # Hy4; `modal secret create` it first
    BUILD = build_id()

    def _add_deploy(image):
        for f in DEPLOY_FILES:
            image = image.add_local_file(os.path.join(HERE, f), remote_path=f"{ROOT}/deploy/{f}")
        return image

    def _add_code(image):
        # the app's code last (Modal adds local files at container start, after the build steps; DESIGN keeps web/ out)
        image = image.add_local_dir(os.path.join(REPO, "transapp"), remote_path=ROOT + "/transapp",
                                    ignore=["**/__pycache__", "**/*.pyc"])
        # (not fonts/web/: the page's WOFF2 copies, deploy/tools/web_fonts.py; the job letters with the .ttf files)
        image = image.add_local_dir(os.path.join(REPO, "fonts"), remote_path=ROOT + "/fonts", ignore=["web"])
        return _add_deploy(image)

    # CUDA devel base (to compile llama-server with CUDA), then the worker's Python packages
    image = _add_code(
        modal.Image.from_registry(CUDA_BASE, add_python="3.12")
        .apt_install("git", "cmake", "build-essential", "libcurl4-openssl-dev", "libssl-dev", "libgomp1", *APT)
        .run_commands(
            LLAMA_CPP_CLONE,
            "cd /opt/llama.cpp && cmake -B build -DGGML_CUDA=ON -DGGML_NATIVE=OFF -DCMAKE_CUDA_ARCHITECTURES=89 "
            "-DLLAMA_BUILD_TESTS=OFF -DCMAKE_EXE_LINKER_FLAGS=-Wl,--allow-shlib-undefined "
            "&& cmake --build build --config Release -j 8 --target llama-server",
            # 🔍 the finder's two builds: their own pinned clones, the translator's flags, one target each
            finder_clone("fast"), finder_build("fast"),
            finder_clone("stock"), finder_build("stock"))
        .pip_install(*TORCH_PIP, index_url=TORCH_INDEX)   # the CUDA 13.0 builds the development machine runs
        .pip_install(*WORKER_PIP)
        .env({**engine_env(), BUILD_ENV: BUILD}))
    # the endpoint only checks a task (deploy/pipeline.py, r2sync.py, crypt.py) and spawns it: no transapp, no key
    web_image = _add_deploy(modal.Image.debian_slim(python_version="3.12").pip_install(WEB_PIP, CRYPTO_PIP))
    r2_image = _add_deploy(modal.Image.debian_slim(python_version="3.12").pip_install(BOTO3_PIP, CRYPTO_PIP))
    # 🪶 the light container (LIGHT): a slim image with the core's code and LIGHT_PIP; no CUDA, no llama.cpp builds, no
    # torch, no fonts (nothing is lettered), no Volume. The same engine settings as the GPU image, so the core behaves
    # the same (its managed translator names a llama-server this image does not have: never started by a light kind)
    light_image = _add_deploy(
        modal.Image.debian_slim(python_version="3.12").pip_install(*LIGHT_PIP)
        .env({**engine_env(), BUILD_ENV: BUILD})
        .add_local_dir(os.path.join(REPO, "transapp"), remote_path=ROOT + "/transapp",
                       ignore=["**/__pycache__", "**/*.pyc"]))

    @app.cls(image=image, region=REGION, gpu=GPU["gpu"], volumes={MODELS: models_volume},
             secrets=[r2_secret, key_secret, fireworks_secret],
             timeout=TIMEOUT, scaledown_window=GPU["scaledown_window"], max_containers=GPU["max_containers"],
             cpu=GPU["cpu"], memory=GPU["memory"], enable_memory_snapshot=ENABLE_SNAPSHOT)
    class Pipeline:
        @modal.enter()
        def setup(self):
            self.cfg, self.store, self.keys = _setup()
            # the translator's runner object and the GPU gate, kept while the container is warm; work() stops the
            # runner's llama-server at the end of every task, so nothing kept holds project data
            self.keep = {}

        @modal.method()
        def work(self, task: dict) -> dict:
            return _work(self.cfg, self.store, self.keys, task, self.keep)

        @modal.method()
        def check(self) -> dict:
            return selfcheck(keys=self.keys, child_probe=True)

        @modal.exit()
        def wipe(self):
            from deploy import pipeline   # noqa: PLC0415
            pipeline.sweep(MEM_DIR)       # a task cut off by preemption: its project folder goes before the container

    # 🪶 the light run (LIGHT): a marked page action / style note / free move on one processor core, no card. The same
    # guard, key handling, memory folder and wipe as the GPU class (_setup, pipeline.work, sweep); the R2 and pipeline-key Secrets
    # (it opens the envelope and the sealed project), not the Fireworks one (it translates nothing)
    @app.cls(image=light_image, region=REGION, secrets=[r2_secret, key_secret], timeout=LIGHT["timeout"],
             scaledown_window=LIGHT["scaledown_window"], max_containers=LIGHT["max_containers"],
             cpu=LIGHT["cpu"], memory=LIGHT["memory"], enable_memory_snapshot=ENABLE_SNAPSHOT)
    class Light:
        @modal.enter()
        def setup(self):
            self.cfg, self.store, self.keys = _setup()
            self.keep = {}   # (the core's runner object and gate, as the GPU class: no process, nothing of a project)

        @modal.method()
        def work(self, task: dict) -> dict:
            return _work(self.cfg, self.store, self.keys, task, self.keep, light=True)

        @modal.method()
        def check(self) -> dict:
            return selfcheck(imports=LIGHT_IMPORTS, keys=self.keys, child_probe=True, light=True)

        @modal.exit()
        def wipe(self):
            from deploy import pipeline   # noqa: PLC0415
            pipeline.sweep(MEM_DIR)

    # the free one-page translator (ONE_PAGE, deploy/onepage.py): the light image's packages, none of the core's code
    one_image = _add_deploy(modal.Image.debian_slim(python_version="3.12").pip_install(*ONE_PIP).env({BUILD_ENV: BUILD}))

    @app.cls(image=one_image, region=REGION, secrets=[r2_secret, key_secret, fireworks_secret], timeout=ONE_PAGE["timeout"],
             scaledown_window=ONE_PAGE["scaledown_window"], max_containers=ONE_PAGE["max_containers"],
             cpu=ONE_PAGE["cpu"], memory=ONE_PAGE["memory"], enable_memory_snapshot=ENABLE_SNAPSHOT)
    class OnePage:
        @modal.enter()
        def setup(self):
            self.has = _setup_one()

        @modal.method()
        def work(self, task: dict) -> dict:
            return _work_one(task, *self.has)

    @app.function(image=web_image, region=REGION, max_containers=4, scaledown_window=60)
    @modal.fastapi_endpoint(method="POST", requires_proxy_auth=True)
    def start(task: dict):
        """POST <start URL> with Modal-Key / Modal-Secret (the Worker's proxy token) -> {"ok", "call"} at once, or 400
        {"error": <fixed sentence>, "code": <short word>}."""
        from fastapi.responses import JSONResponse   # noqa: PLC0415
        try:
            t = check_start(task)
        except ValueError as e:
            return JSONResponse(status_code=400, content={"error": str(e), "code": getattr(e, "code", "bad_task")})
        # 🪶 a marked page action / style note / free ↶ ↷ on the CPU class, every other task on the GPU class
        # (spawn_target)
        call = {"light": Light, "onepage": OnePage}.get(spawn_target(t), Pipeline)().work.spawn(t)
        return {"ok": True, "call": call.object_id}

    @app.function(image=r2_image, region=REGION, secrets=[r2_secret], timeout=120)
    def r2_check() -> dict:
        """`modal run deploy/modal_app.py::r2_check`: the R2 Secret and the S3 calls the pipeline uses, on one test key."""
        from deploy import r2sync   # noqa: PLC0415
        client, bucket = r2sync.from_env()
        res = r2sync.probe(client, bucket)
        print(res)
        return res

    @app.local_entrypoint()
    def gpu_check():
        """`modal run deploy/modal_app.py::gpu_check`: one GPU container starts (image, Volume, Secrets) and checks itself
        (selfcheck). Costs one container start (about a minute of L40S time)."""
        res = Pipeline().check.remote()
        for k, v in res.items():
            print(f"{k}: {v}")
        try:   # the GPU image's id as Modal names it ("im-…"), for `make_release.py --image-digest`
            print("image:", getattr(image, "object_id", None))
        except Exception:   # noqa: BLE001  (an id Modal does not show here is not a failed check)
            print("image: not shown")
        if not res.get("ok"):
            raise SystemExit("gpu_check: FAILED (see the lines above)")

    @app.local_entrypoint()
    def light_check():
        """`modal run deploy/modal_app.py::light_check`: one 🪶 light (CPU) container starts and checks itself (selfcheck
        light: its imports, the memory folder, the pipeline key ids, the child probe). Costs one CPU container start."""
        res = Light().check.remote()
        for k, v in res.items():
            print(f"{k}: {v}")
        if not res.get("ok"):
            raise SystemExit("light_check: FAILED (see the lines above)")

    @app.local_entrypoint()
    def upload(models: str = "models", gguf: str = "", mmproj: str = "", force: bool = False):
        """`modal run deploy/modal_app.py::upload --models <models folder> [--gguf F --mmproj F] [--force]`: exactly the
        files the worker opens (MODEL_FILES; the GGUF pair as llm/model.gguf + llm/mmproj.gguf) onto the Volume.
        Symlinks are followed. --force overwrites files already there (Modal refuses to overwrite without it)."""
        plan = upload_plan(models, gguf, mmproj)
        total = sum(os.path.getsize(src) for src, _ in plan)
        print(f"{len(plan)} files, {total / 1e9:.2f} GB -> Volume {VOLUME_NAME}")
        with models_volume.batch_upload(force=force) as batch:
            for src, dst in plan:
                batch.put_file(src, dst)
                print(f"queued {dst} ({os.path.getsize(src) / 1e6:.1f} MB)")
        print("uploaded to Volume", VOLUME_NAME)
