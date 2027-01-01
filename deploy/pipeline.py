# SPDX-License-Identifier: AGPL-3.0-only
"""One task of the hosted service (docs/CONTRACT.md §5.2, deploy/PRIVACY_DESIGN.md §5), in plain Python around
transapp.headless.Session: sealed task -> opened envelope -> sealed store -> memory-backed project folder -> start /
continue / edit / redo -> changed files sealed -> store. No Modal import here: modal_app.py calls `work()` inside the GPU
container (🪶 or, for a marked page action / style note / free ↶ ↷, inside the light CPU one: work(light=True)), the tests call it with a folder-backed store and the stand-in worker / model.

    work(task, store, cfg, keys)      store = (client, bucket) as r2sync.from_env() gives; keys = the pipeline's private
                                      key(s) (PEM text; several during a key change)
      task = {"user", "job", "action": "start" | "continue" | "edit" | "redo", "options"?, "max_pages"?, "envelope",
              "arrived"?}   (arrived = when the start endpoint took the task, Unix seconds: the envelope is opened against
              it, so a wait for a free GPU does not age it; a task that waited longer than MAX_WAIT is refused anyway)
      an edit's sealed fields: {page, units, panels?, who?} (who = "user" | "agent": the label of the page history's
      step) or {page, history: "undo" | "redo", step?, who?} (↶ ↷ one step of the page's history, lettered here; step =
      the id of the text step the page means: another one is refused; its refusal history_locked / no_undo / no_redo
      leaves the project as it was) or {edits, what, names?, who?} (the multi-page edit: 🔍 find and replace, 📛 the
      names list; see check_fields) or {page, page_action: "hide" | "show" | "delete", confirm?, who?} (🙈 🗑 the page
      hidden from the reader and every export / shown again, one step of its history; or deleted for good with every
      file of it, confirm true; see check_fields) or {page, addbox: {box, src?, tr?, kind?}, who?} (➕ a text box the
      reader missed: the core's addbox, the box read / translated where src / tr is blank and the page lettered again in
      the same task; no "dry" preview; see _check_addbox). The page history (hist/**) is a project file like any other: sealed
      in the store, pulled with the project, its full step lists in the sealed detail; a page's index hist/<page>.json
      is sent after every other file of the task (the point at which a step counts).

The privacy rules this file keeps (each one tested in tests/test_deploy_nolog.py):
- No plaintext mode: a task without an envelope, or carrying `title` / `page` / `units` / `what` / `history` / `step` /
  `edits` / `names` / `page_action` / `confirm` / `addbox` in the clear, is refused.
  Those come only from the opened envelope's `fields`. Engine a only (the translator runs in the same container).
- The project is pulled, opened and worked on in a memory-backed folder (`MemFolder`: /dev/shm in the cloud; a folder that
  is not tmpfs / ramfs is refused), TMPDIR of the run and its worker processes included; the folder is wiped and the
  project key dropped in a `finally`; a task also wipes what a killed task left there. The translator's server
  (llama-server, which holds the last prompts in its cache) is stopped in the same `finally`, also when the task fails or
  is cut off: a warm container keeps no process that saw a project. What it keeps (`keep`): the runner object (settings,
  no process) and the GPU gate (who holds the card); the page models run in worker processes that end with each stage.
- Every project object written is sealed under the project key (r2sync); the only clear object is status.json, numbers and
  codes only (r2sync.check_status). The sealed detail.enc carries `rev` = the rev of the status.json written after it,
  growing with every detail.enc, never lower than the last one (the page refuses a lower one: rollback). Upload names
  never reach the core, a path, a log line or an object name.
- Nothing logged or printed may hold a page's text, a title, a file name or key material: our own lines (`say()`) are
  fixed words, codes and counts; the core's log lines pass a whitelist (`core_line`) and then `say()`; while a task runs,
  only `say()` reaches the real stdout / stderr: every other printed line is withheld whole (`_Guard`: Python's
  sys.stdout / sys.stderr, and file descriptors 1 and 2 of this process and of every process it starts point at
  /dev/null). The full sentence of an error goes only into the sealed job.json / detail.enc; the clear side gets a code
  (`error_code_of`, `note_code_of`; the page has the sentences). work()'s return value (kept by Modal for days) holds
  codes, counts and object names only.

Local dry run with the real worker on one machine (no cloud): python -m deploy.pipeline --bucket-dir DIR --key PEM_FILE
  --mem-dir DIR [--allow-disk] [--config F] task.json
"""
import argparse
import contextlib
import copy
import errno
import hashlib
import inspect
import io
import json
import os
import re
import secrets
import shutil
import sys
import tempfile
import threading
import time
import unicodedata

if __package__ in (None, ""):   # run as a file: the repo root on the path
    sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..")))

from deploy import crypt, longrun, fireworks, r2sync  # noqa: E402

ACTIONS = ("start", "continue", "edit", "redo")                   # CRYPTO_FORMAT §9.2
PLAIN_FIELDS = ("title", "page", "units", "what", "history", "step", "edits", "names",   # only inside the envelope
                "page_action", "confirm", "addbox",                                     # (CONTRACT §5.2)
                "letter", "who_pages", "style_note", "finish",   # 🤖 / ✍ who translates
                "quote_ok",                                      # the box rule: a confirm's sealed numbers
                "quote_auto",                                    # ... a start's limit (the Worker sends `auto`)
                "extra_ok",                                      # ... a paid edit's boxes (the Worker sends `extra`)
                "fix_ok",                                        # ... and a fix's (pricing v2; the Worker sends `fix`)
                "page_lang")                                     # 🈯 the answer to the page-language question (the Worker sends `lang`)
WHO = ("user", "agent")   # an edit's label in the page's history ("model" is the run's own, never a task's)
HISTORY = ("undo", "redo")   # ↶ ↷ one step of a page's history: an edit task {page, history, step?} (no units)
STEP_RE = re.compile(r"s\d{4,12}")   # a history step's id (transapp.history.STEP_ID; the test compares them)
# 🙈 🗑 an edit {page, page_action, confirm?, who?}: the page hidden / shown again (job.json `hidden`, sealed with the project,
# so the service learns neither the page nor the mark), or deleted for good (confirm true); nothing else travels with it
PAGE_ACTIONS = ("hide", "show", "delete")
PAGE_ACTION_KEYS = ("page", "page_action", "confirm", "who")
# 🪶 the light run: the edits that run no model and letter no page - a page action (hide /
# show / delete), the style note alone and a change of the names list alone (_names_only) - may run on the CPU function
# (modal_app.py `Light`: no card, no model, no worker process, no translator) instead of the GPU class, which costs a cold L40S start (about 18 won) for a task that
# only rewrites the sealed job.json or removes a page's files. The Worker marks such a task in the clear (`light`: 1,
# from the page; it picks the machine only, never what is held or billed); the light container opens the envelope and
# refuses every other sealed kind before anything is pulled or written (work(light=True), light_kind). A free ↶ / ↷
# (`move` 1) gets the mark from the Worker itself (projects.js boxTask) and runs there too: its plan must letter nothing
# (_light_move), else move_letters: sent again, it goes to the GPU class, which runs every kind, a marked one too.
LIGHT_KEYS = ("page_action", "style_note")
# the core's refusals of a page action (transapp.jobs.PageRefused.code) -> the clear code (the page has a sentence for each)
PAGE_REFUSALS = {"no_page": "no_such_page", "last_page": "last_page", "busy": "busy", "outside": "bad_edit"}
# the lettering writer's refusals (the core's LetterRefused .code) -> the clear codes
LETTER_REFUSALS = {"bad_arguments": "bad_edit", "not_available": "not_available"}
# ➕ an edit {page, addbox: {box, src?, tr?, kind?}, who?}: a text box the reader missed (transapp.jobs.addbox, without its
# "dry" preview: a preview writes nothing, so a task has no way to bring its answer back). Its limits are the core's (the
# test compares them): sides of at least ADD_MIN page pixels, texts of at most TR_MAX characters, kind ADD_KINDS
ADD_KEYS = ("page", "addbox", "who")
ADDBOX_KEYS = ("box", "src", "tr", "kind")
ADD_KINDS = ("text", "sfx")
ADD_MIN = 8
# the leftover check's answer of each lettered page, carried in the sealed detail.enc (`left_list`) for the page's
# leftover spots: bounded, so a page full of leftover scraps cannot grow the detail without end. Past
# LEFT_MAX pieces the rest is left out (the page's `left` still counts them all); a piece whose text is longer than
# LEFT_TEXT_MAX characters carries no text at all (never a cut one: the page's card would send it as the box's source
# line; with none, the GPU job reads the box itself)
LEFT_MAX = 30
LEFT_TEXT_MAX = 100
HISTORY_CODES = ("history_locked", "no_undo", "no_redo")   # the history's refusals: codes the page has sentences for
STATES_ACTIVE = ("queued", "downloading", "waiting", "reading", "erasing", "translating", "lettering")   # CONTRACT §2.1
THROTTLE = 2.0      # seconds between two progress writes (DESIGN)
HEARTBEAT = 600.0   # seconds without an event before a running task writes its open status again (_Progress; the Worker's
                    # activeMinutes is 30: three heartbeats fit in it)
MAX_WAIT = 1800     # seconds a task may wait for a free GPU after the start endpoint took it (envelope opened at arrival)
PAGE_RE = re.compile(r"[A-Za-z0-9_-]{1,40}")
PAGE_EXT = (".png", ".jpg", ".jpeg", ".webp", ".bmp", ".gif", ".avif")   # = transapp.download.PAGE_EXT (test compares)
# the other kinds the core reads (archives, PDF, master files) = transapp.download.UPLOAD_EXT (test compares): an upload
# keeps its extension in its neutral name only if it is in one of the two lists (r2sync pull_inputs)
UPLOAD_EXT = (".zip", ".cbz", ".rar", ".cbr", ".7z", ".cb7", ".epub", ".pdf", ".tif", ".tiff", ".psd", ".psb")
MEM_KINDS = ("tmpfs", "ramfs")
MEM_DIR = "/dev/shm/willtoon"       # the cloud's memory folder (modal_app); tasks live in MEM_DIR/task-<random>
KEY_ENV = "WILLTOON_PIPELINE_KEY"   # the Modal Secret willtoon-pipeline-key: one or more PKCS#8 PEMs
BUILD_ENV = "WILLTOON_BUILD"        # the commit the image was built from (status.json "build")
HEAVY_DIRS = ("src", "src_orig", "clean", "out", "masks")   # the pictures; everything else is small JSON
MAX_PANELS = 60     # panel frames of one page in an edit (the frame edit's limit)
# The multi-page edit (an edit task {edits, what, names?, who?}): the limits and words of transapp.jobs.edit_many and
# transapp.names.check (the test compares them; the core is not imported where the task is only checked)
MANY_PAGES = 500    # pages of one multi-page edit
MANY_UNITS = 500    # lines of one of its pages
MANY_WHAT = ("replace", "names", "edit")   # what it is (the label of its history steps; "edit": each page's own kind)
MANY_TEXT = ("id", "tr", "was")    # a line of a text change, and the only fields of one of "replace" / "names" ...
# ... and of an "edit": what the one-page edit takes, with `was` beside it (the core's; the test compares them)
MANY_FIELDS = MANY_TEXT + ("keep", "scale", "font", "dir", "src", "retranslate", "hint", "box", "px", "look", "remove")
TR_MAX = 2000       # characters of one line's new text
NAME_MAX = 40       # characters of a name's source spelling and of its reading
NAME_CHANGES = 400  # entries of one task's names.set, and of its names.done
LINE_ID_RE = re.compile(r"[0-9]{1,9}")   # a line's id sent as text
# the sealed sentence of a multi-page edit whose lettering failed after its lines were written (_edit_many)
MANY_PARTIAL = "the new lines are saved, but lettering their pages again failed: ▶ Continue letters them"
# ... and its note code in the clear status.json (with state "failed" and the fault's error_code): the page words it
PARTIAL_NOTE = "edit_partial"

# 🤖 / ✍ Who translates (the words and limits of transapp.who: the test compares them where the core has it).
# A page's kind: "app" (this app's models), "agent" (the person's own AI agent), "me" (the person); a Mix project's page
# is undecided ("choose") until its who change. The per-page map and the style note are sealed (job.json); the clear side
# sees counts of pages only (status.json who_n / bill / agent_done / me_done, r2sync.STATUS_WHO_KEYS).
WHO_KINDS = ("app", "agent", "me")
WHO_MODES = ("app", "agent", "me", "mix")
WHO_CHOOSE = "choose"
WHO_CHANGE = 5000       # pages of one who change (transapp.who.MAX_CHANGE)
STYLE_MAX = 2000        # characters of a project's style note (transapp.who.STYLE_MAX)
AWAITING = "awaiting"   # the rest state of a project whose pages wait for their lines, or for the grid's choices
REST_OK = ("done", AWAITING)   # the states a task ends well in
LANG_NOTE = "other_lang"   # 🈯 note_code: the project rests until a person says which language its pages speak
LANG_RE = re.compile(r"[a-z]{2,3}(-[a-z]{2,8})?")   # ... the answer: a language code (the core knows which two it takes)
# The sealed lettering task: an edit {letter: {pages: [{page, lines: [{id, tr, was?, lettering?}]}]}, who?} = the body of
# the core's letter writer (Session.letter). Checked here for its shape and sizes only; the core's own check (the
# lettering spec's closed key set, its numbers) decides the rest. lettering: "app" | {"spec": {...}} | {"svg": "..."}
LETTER_KEYS = ("letter", "who")
LETTER_LINE_KEYS = ("id", "tr", "was", "lettering")
LETTER_LINES = 500          # lines of one lettering task, over all its pages
LETTER_BYTES = 200 * 1024   # ... and its bytes as JSON
LOOK_BYTES = 24 * 1024      # one line's lettering as JSON
# Which model translates (= transapp.translator_choice, the test compares): "gemma" (this app's own model,
# the default: no options.translator) or "hy4" (Hy4 through the Fireworks API, deploy/fireworks.py: every translation of
# the project and its artwork plan go there, the reading stays with this app's model). A project paused because Hy4
# cannot be reached ends "failed" with HY4_DOWN; it goes on only after the person's answer: ▶ Continue (try Hy4 again),
# a continue with {translator: "gemma"} (sealed, and the same word in the clear for the Worker's price), or a who change.
TRANSLATORS = ("gemma", "hy4")
TRANSLATOR_DEFAULT = "gemma"
SWITCH_TO = ("gemma",)   # where a project may switch to (never back to Hy4: it is the one that could not be reached)
HY4_DOWN = "hy4_down"

# The codes the clear side gets (status.json error_code / note_code); the page has a sentence for each (CONTRACT §5.2).
OWN_CODES = ("bad_task", "plain_fields", "envelope_refused", "queue_timeout", "no_uploads", "bad_manifest", "no_project",
             "sealed_object", "memory_full", "no_memory_folder", "store", "internal", "addbox_text", "not_available",
             "quote_changed", "quote_needed",   # the box rule: a confirm that is not the quote now, an edit before it
             "move_letters", "undo_paused",     # ↶ ↷ (pricing v2): sent again to the GPU class; not possible right now
             "no_text",                         # 🈂 of pages or lines with nothing to translate (_with_text)
             "bad_project_file", "newer_file", "open_timeout",   # a project file (deploy/openfile.py): not whole or not ours, a newer one, not opened in time
             "no_news")                         # a page a cut-off task left for ▶ Continue (_cut_rest)
CORE_ERRORS = (   # (pattern on the core's English sentence, code), first match wins
    (r"Hy4(?: Flash)? is not reachable right now", HY4_DOWN),   # fireworks.Down: the project pauses, the page asks
    (r"pages is more than \d+|^the strip gives more than \d+ pages", "too_many_pages"),
    (r"is not a zip file", "bad_zip"),
    (r"is not a readable PDF", "bad_pdf"),
    (r"is not a picture file", "bad_picture"),
    (r"is too big: (a page may have|its pages unpack)|files are too big together", "too_big"),
    (r"PDF files cannot be read on this server|page worker's interpreter is missing", "setup"),
    (r"^could not read the files", "bad_files"),
    (r"^no page pictures in those files|^no comic pages found|^give a link or some page pictures", "no_pages"),
    (r"^these pages need the vlm reader", "no_reader"),
    (r"^unknown language pair|is not a \w+ font|is lettered .* only|^size:|^honorifics:|^OCR engine|^the vlm reader needs"
     r"|^rtl:|^strip:|^translator:|^art_text:", "bad_options"),
    (r"^the translator model", "translator"),
    (r"^not enough free RAM", "memory"),
    (r"being worked on", "busy"),
    (r"^no such page in this project|^pages: every one of them is hidden", "no_such_page"),   # (hidden: a redo only)
    (r"^nothing to translate: no original text on ", "no_text"),   # (🈂, Jobs.redo; _with_text says it first)
    (r"^this page waits for its re-translate or re-read", "page_waiting"),
    (r"^units:|^no line \d+|^line \d+:", "bad_edit"),
    (r"^this box has no text", "addbox_text"),   # ➕ addbox: an empty source line and a translator without pictures
    (r"^box: four numbers|^box: no line number left|^kind: \"text\" or \"sfx\"|^(src|tr): the text is longer"
     r"|^this page has not been read yet", "bad_edit"),   # ➕ addbox: the core's box / text / kind rules, a page not read
    (r"^pages:|^what: replace or names|^give pages \(|^name: 1 to|^names: ", "bad_edit"),   # the multi-page edit
    (r"is translated by this app already", "who_translated"),   # 🤖 / ✍ a who change the core refuses
    (r"is switched off in this app's settings", "not_available"),   # "Finish the rest" / the style note, switched off
    (r"^style_note:", "bad_task"),
    (r"links", "bad_task"),
)
CORE_NOTES = (
    (r"^$", ""), (r"^(reading|erasing|lettering|translating)$", ""), (r"^waiting", "waiting"), (r"^loading", "loading"),
    (r"^cutting the strip", "cutting_strip"), (r"^making large pages smaller$", "shrinking"),   # (📏 the size line)
    (r"^with the translator model$", "reading_model"),
    (r"^unsure text again", "reading_again"), (r"^lines marked again", "lines_again"),
    (r"^interrupted|^continued after a restart", "interrupted"), (r"^stopped$", "stopped"),
)


# A status of a task that arrived more than this many seconds after this one is a later task's (_outdated): `arrived` is
# a whole second of the clock of whichever start container took the task, and an undo ends and the next one is sent
# within a second. Up to it the record's list of ended tasks decides (_Bill.ended_before).
LATER = 2


class TaskError(ValueError):
    """A task this pipeline will not run (code = one of OWN_CODES; the message has no content)."""

    def __init__(self, code, msg=""):
        super().__init__(msg or code)
        self.code = code


class Refused(TaskError):
    """The task names no project this pipeline may write to: nothing is written anywhere."""


def error_code_of(sentence):
    s = str(sentence or "")
    if s in OWN_CODES:
        return s
    for pat, code in CORE_ERRORS:
        if re.search(pat, s):
            return code
    return "failed" if s else ""


def note_code_of(note):
    s = str(note or "")
    for pat, code in CORE_NOTES:
        if re.search(pat, s):
            return code
    return "other"


# ---------------------------------------------------------------- the task
def _envelope(env):
    if isinstance(env, (str, bytes, bytearray)):
        try:
            env = json.loads(env)
        except ValueError:
            env = None
    if not isinstance(env, dict):
        raise TaskError("envelope_refused", "no envelope (the hosted service has no plaintext mode)")
    return env


def check_task(task, now=None):
    """-> the task with its fields checked; TaskError(code) otherwise (Refused for bad ids: nothing may be written).
    `now` given (the start endpoint): also the envelope's clear time against this clock (CRYPTO_FORMAT §9.3 step 4).
    The envelope's clear labels must name this user, job and action (it is opened later, in the GPU job)."""
    if not isinstance(task, dict):
        raise Refused("bad_task", "the task is not a JSON object")
    try:
        user, job = r2sync.check_user(task.get("user")), r2sync.check_job(task.get("job"))
    except ValueError as e:
        raise Refused("bad_task", str(e)) from None
    action = task.get("action")
    if action not in ACTIONS:
        raise TaskError("bad_task", "unknown action (one of " + ", ".join(ACTIONS) + ")")
    if any(k in task for k in PLAIN_FIELDS):
        raise TaskError("plain_fields", "title, page, units, what, history, step, edits, names, page_action, confirm, "
                                        "addbox, letter, who_pages, style_note, finish, quote_ok, quote_auto, "
                                        "extra_ok, fix_ok and page_lang travel only inside the envelope")
    env = _envelope(task.get("envelope"))
    for k, want in (("user", user), ("job", job), ("action", action)):
        if env.get(k) != want:
            raise TaskError("envelope_refused", "the envelope is for another " + k)
    t = env.get("t")
    if not isinstance(t, int) or isinstance(t, bool):
        raise TaskError("envelope_refused", "the envelope has no time")
    if now is not None:
        if t < now - crypt.TASK_MAX_AGE:
            raise TaskError("envelope_refused", "the envelope is too old (expired)")
        if t > now + crypt.TASK_SKEW:
            raise TaskError("envelope_refused", "the envelope is from the future")
    out = {"user": user, "job": job, "action": action, "envelope": env}
    if action == "start":
        opts = task.get("options") or {}
        if not isinstance(opts, dict):
            raise TaskError("bad_task", "options: an object")
        if "style_note" in opts:   # (the note is the person's text: sealed, never an option in the clear)
            raise TaskError("plain_fields", "style_note travels only inside the envelope")
        out["options"] = opts
    # 🤖 / ✍ a who change / "Finish the rest" (a continue): the clear number the Worker held credits by. This job
    # checks it against the sealed field of the same task (work(): who_pages with who_n and the counts equal, T5;
    # finish with finish_rest), so neither travels without the other
    if task.get("who_n") is not None or task.get("finish_rest") is not None:
        if action != "continue" or (task.get("who_n") is not None and task.get("finish_rest") is not None):
            raise TaskError("bad_task", "who_n or finish_rest: one of them, with a continue")
        if task.get("who_n") is not None:
            out["who_n"] = _check_who_n(task["who_n"])
        elif task["finish_rest"] is not True:
            raise TaskError("bad_task", "finish_rest: true")
        else:
            out["finish_rest"] = True
    # Hy4 could not be reached and the person chose this app's model: the clear word the Worker priced the
    # rest by; work() checks it against the sealed field of the same task (neither travels without the other)
    if task.get("translator") is not None:
        if action != "continue" or "who_n" in out or "finish_rest" in out:
            raise TaskError("bad_task", "translator: with a plain continue only")
        if task["translator"] not in SWITCH_TO or not isinstance(task["translator"], str):
            raise TaskError("bad_task", "translator: " + " or ".join(SWITCH_TO))
        out["translator"] = task["translator"]
    _check_box_task(task, action, out)   # the box rule: `bx`, and a confirm's clear `quote`
    # a project file (.willtoon) opened as a new project: the uploads are its pages' bundles (deploy/openfile.py). It holds
    # no credits (nothing is read, translated or lettered); work() checks the sealed field of the same name
    if task.get("open") is not None:
        if action != "start" or type(task["open"]) is not int or task["open"] != 1 or out.get("bx") != 2 or "auto" in out:
            raise TaskError("bad_task", "open: 1, with a start of a project priced by its pages and text boxes, without a limit")
        out["open"] = 1
    # 🈯 may_ask 1 (a start, a plain continue): the page this came from can put the question on the page language, so this
    # job may ask it (the project then rests with LANG_NOTE, nothing billed). lang 1 (a continue): the answer; which
    # language travels sealed only (page_lang), and the clear word is the same whichever it is
    for k, acts in (("may_ask", ("start", "continue")), ("lang", ("continue",))):
        if task.get(k) is not None:
            if action not in acts or type(task[k]) is not int or task[k] != 1 or "bx" not in out \
                    or any(x in out for x in ("quote", "translator", "again", "lang", "may_ask", "open")):
                raise TaskError("bad_task", k + ": 1, with a start or a plain continue of a project priced by its text boxes")
            out[k] = 1
    # 🪶 the light run (LIGHT_KEYS, _names_only): the Worker's clear mark that this edit is a page action, the style note
    # or a change of the names list alone. It picks
    # the machine only (modal_app.spawn_target); the light container checks the sealed kind itself (light_kind)
    if task.get("light") is not None:
        lt = task["light"]
        if (action != "edit" and "open" not in out) or not isinstance(lt, int) or isinstance(lt, bool) or lt != 1 \
                or any(task.get(k) is not None for k in ("fix", "extra", "quote")):
            raise TaskError("bad_task", "light: 1, with an edit that holds nothing (no fix, extra or quote) or the "
                                        "start of a project file only")
        out["light"] = 1
    # ↶ ↷ the free move (pricing v2): the Worker's clear mark that this edit is a ↶ / ↷ sent without a fix - run on the
    # light class with the light mark the Worker gives it, and there counted apart from the day's tasks (projects.js
    # moveOf / boxTask; with the Worker's switch off, unmarked on the GPU class, one of them). work() checks the sealed
    # kind and the price list (move_kind; on the light class, light_kind)
    if task.get("move") is not None:
        mv = task["move"]
        if action != "edit" or not isinstance(mv, int) or isinstance(mv, bool) or mv != 1 \
                or any(task.get(k) is not None for k in ("fix", "extra", "quote")):
            raise TaskError("bad_task", "move: 1, with an edit that holds nothing (no fix, extra or quote) only")
        out["move"] = 1
    # ... and `free` 1: the Worker counted this edit as one that only takes something back ("Undo this change", ➖ on added
    # boxes), so not as one of the day's tasks (projects.js freeOf); work() checks the sealed kind (free_kind)
    if task.get("free") is not None:
        if type(task["free"]) is not int or task["free"] != 1 or action != "edit" \
                or any(task.get(k) is not None for k in ("fix", "extra", "quote", "light", "move")):
            raise TaskError("bad_task", "free: 1, with an edit that holds nothing and has no other mark only")
        out["free"] = 1
    # ... and `letters` 1: sent again because the light class found a page to letter (move_letters), so not marked light.
    # `own` (any edit): how many pages the free group may letter on our own cost in this task, what the Worker took for it
    # from the account's day (projects.js ownTake); left out = none (_Bill.own_gate: undo_paused). With the opening of a
    # project file: the pages whose added boxes, not lettered yet, may have a free place (_Bill.give)
    if task.get("letters") is not None:
        if type(task["letters"]) is not int or task["letters"] != 1 or "move" not in out or "light" in out:
            raise TaskError("bad_task", "letters: 1, with a move that is not light only")
        out["letters"] = 1
    if task.get("own") is not None:
        own = task["own"]
        if not (action == "edit" or "open" in out) or type(own) is not int or not 0 <= own <= OWN_MAX:
            raise TaskError("bad_task", f"own: 0 to {OWN_MAX}, with an edit or the opening of a project file only")
        out["own"] = own
    # ... and `own_by` (Unix seconds): from then on the Worker may have given those pages to another task (_Bill.own_gate)
    if task.get("own_by") is not None:
        by = task["own_by"]
        if "own" not in out or type(by) is not int or by < 1:
            raise TaskError("bad_task", "own_by: Unix seconds, beside own only")
        out["own_by"] = by
    # every action: the pages the Worker held for this task (start / continue: lettered before + held; edit / redo: the
    # pages lettered, so an edit or redo never letters a page that was not paid for)
    if task.get("max_pages") is not None:
        n = task["max_pages"]
        if not isinstance(n, int) or isinstance(n, bool) or not 1 <= n <= 5000:
            raise TaskError("bad_task", "max_pages: a whole number from 1 to 5000")
        out["max_pages"] = n
    if task.get("arrived") is not None:
        a = task["arrived"]
        if not isinstance(a, int) or isinstance(a, bool) or a < 0:
            raise TaskError("bad_task", "arrived: Unix seconds")
        out["arrived"] = a
    return out


def _check_note(v):
    """A style note as sent -> the text kept ("" = none), as transapp.who.check_note: control characters other than
    line breaks and tabs go, at most STYLE_MAX characters. TaskError "bad_task" otherwise (the sentence names no value)."""
    if not isinstance(v, str) or not _is_text(v):
        raise TaskError("bad_task", f"style_note: a text of at most {STYLE_MAX} characters")
    v = "".join(c for c in v if c in "\n\t" or (ord(c) >= 32 and ord(c) != 127)).strip()
    if len(v) > STYLE_MAX:
        raise TaskError("bad_task", f"style_note: a text of at most {STYLE_MAX} characters")
    return v


def _check_continue(f, out):
    """A continue's private fields: none (▶ Continue), or exactly one of
    - {"who_pages": {page name: "app" | "agent" | "me"}} = a who change (the Mix grid's start and every later change;
      only the pages that change; transapp.who.set_who's `pages`), or
    - {"finish": "app"} = "Finish the rest with this app's model", or
    - {"translator": "gemma"} = Hy4 could not be reached and the person chose this app's model for the project, or
    - {"page_lang": "ja"} = 🈯 the answer to the question on the page language (with `quote_auto`, the start's limit).
    -> out + {"who_pages"} | {"finish"} | {"translator"} | {"page_lang"}. TaskError "bad_task" otherwise. work() then asks for the
    Worker's clear number / word of the same task (who_n / finish_rest / translator / lang) before anything is fetched."""
    if sum(k in f for k in ("who_pages", "finish", "translator", "quote_ok", "page_lang")) > 1:
        raise TaskError("bad_task", "who_pages, finish, translator, quote_ok or page_lang: one of them")
    if "page_lang" in f:
        if not isinstance(f["page_lang"], str) or not LANG_RE.fullmatch(f["page_lang"]):
            raise TaskError("bad_task", "page_lang: a language code")
        out["page_lang"] = f["page_lang"]
    if "quote_ok" in f:   # the box rule: the numbers of the quote the person confirmed (work() checks them, _box_pair)
        out["quote_ok"] = _check_quote(f["quote_ok"], ("n", "a"), "quote_ok")
    if "translator" in f:
        if not isinstance(f["translator"], str) or f["translator"] not in SWITCH_TO:
            raise TaskError("bad_task", "translator: " + " or ".join(SWITCH_TO))
        out["translator"] = f["translator"]
    if "who_pages" in f:
        m = f["who_pages"]
        if not isinstance(m, dict) or not 1 <= len(m) <= WHO_CHANGE or not all(
                isinstance(p, str) and PAGE_RE.fullmatch(p) and isinstance(k, str) and k in WHO_KINDS for p, k in m.items()):
            raise TaskError("bad_task", "who_pages: page names with app, agent or me")
        out["who_pages"] = dict(m)
    if "finish" in f:
        if f["finish"] != "app" or not isinstance(f["finish"], str):
            raise TaskError("bad_task", "finish: app")
        out["finish"] = "app"
    return out


def _json_size(v):
    """The bytes of a value as JSON text, or None when it is not plain JSON (a number that is not finite, half a
    character, nested too deep)."""
    try:
        return len(json.dumps(v, ensure_ascii=False, allow_nan=False).encode("utf-8"))
    except (ValueError, TypeError, RecursionError):   # (UnicodeEncodeError is a ValueError)
        return None


def _check_look(v, svg):
    """One line's lettering: "app" (this app's letterer, chosen for the line), {"spec": {...}} or {"svg": "..."} (the
    agent's own; an SVG only where the service has it switched on: not_available otherwise). At most LOOK_BYTES as
    JSON. -> a copy made from its JSON text."""
    if isinstance(v, str) and v == "app":
        return "app"
    bad = "letter: a line's lettering is app, {spec} or {svg}"
    if not isinstance(v, dict) or len(v) != 1 or next(iter(v)) not in ("spec", "svg"):
        raise TaskError("bad_edit", bad)
    if "svg" in v:
        if not svg:
            raise TaskError("not_available", "not_available")
        if not isinstance(v["svg"], str):
            raise TaskError("bad_edit", bad)
    elif not isinstance(v["spec"], dict):
        raise TaskError("bad_edit", bad)
    n = _json_size(v)
    if n is None or n > LOOK_BYTES:
        raise TaskError("bad_edit", f"letter: one line's lettering is at most {LOOK_BYTES // 1024} KB")
    return json.loads(json.dumps(v, ensure_ascii=False, allow_nan=False))


def _check_letter(f, out, svg=False):
    """🤖 The sealed lettering task's fields {letter: {pages: [{page, lines: [{id, tr?, was?, lettering?}]}]}, who?} (who
    is checked by check_fields already) -> out + {"letter": [{"page", "lines": [...]}]} (the core writer's `pages`),
    made of checked values only. Strict: no other key travels with it (bad_task); `letter` has only `pages`, 1 to
    MANY_PAGES of them, each page once with 1 or more lines, at most LETTER_LINES lines and LETTER_BYTES in the task;
    a line has only id / tr / was / lettering, and tr, lettering or both: `tr` a text of 1 to TR_MAX characters, not
    blank (null / left out = the line's translation stays, only its lettering is set), `was` a text or left out,
    `lettering` as _check_look or null (= the line's own lettering removed: this app letters it; kept in the row as
    None, as letter_write takes it), bad_edit otherwise. The lettering spec itself is the core's to check (one
    validator).
    Whether a page is the project's is checked from the store's listing before anything is fetched (work(): pull
    known_only) and by the core. The sentences name no value."""
    if any(k not in LETTER_KEYS for k in f):
        raise TaskError("bad_task", "letter: only with who")
    body = f["letter"]
    bad = f"letter: an object with pages, a list of 1 to {MANY_PAGES} objects with page and lines"
    if not isinstance(body, dict) or set(body) != {"pages"}:
        raise TaskError("bad_edit", bad)
    pages = body["pages"]
    if not isinstance(pages, list) or not 1 <= len(pages) <= MANY_PAGES:
        raise TaskError("bad_edit", bad)
    plan, seen, total = [], set(), 0
    for item in pages:
        if not isinstance(item, dict) or set(item) != {"page", "lines"}:
            raise TaskError("bad_edit", bad)
        page, lines = item["page"], item["lines"]
        if not isinstance(page, str) or not PAGE_RE.fullmatch(page):
            raise TaskError("bad_edit", "letter: page is a page name such as 003")
        if page in seen:
            raise TaskError("bad_edit", "letter: each page once")
        seen.add(page)
        if not isinstance(lines, list) or not lines:
            raise TaskError("bad_edit", "letter: lines is a list of 1 or more lines")
        total += len(lines)
        if total > LETTER_LINES:
            raise TaskError("bad_edit", f"letter: at most {LETTER_LINES} lines in one task")
        rows, ids = [], set()
        for u in lines:
            if not isinstance(u, dict) or any(k not in LETTER_LINE_KEYS for k in u):
                raise TaskError("bad_edit", "letter: lines are objects with only id, tr, was and lettering")
            k = u.get("id")
            if isinstance(k, str) and LINE_ID_RE.fullmatch(k):
                k = int(k)
            if not isinstance(k, int) or isinstance(k, bool) or not 0 <= k < 10 ** 9:
                raise TaskError("bad_edit", "letter: id is a line's number")
            if k in ids:
                raise TaskError("bad_edit", "letter: each line once")
            ids.add(k)
            tr, was = u.get("tr"), u.get("was")
            if tr is None and "lettering" not in u:
                raise TaskError("bad_edit", "letter: a line has tr, lettering or both")
            if not (tr is None or (isinstance(tr, str) and len(tr) <= TR_MAX and tr.strip() and _is_text(tr))):
                raise TaskError("bad_edit", f"letter: tr is a text of 1 to {TR_MAX} characters, not blank")
            if not (was is None or (isinstance(was, str) and _is_text(was))):
                raise TaskError("bad_edit", "letter: was is a text or left out")
            row = {"id": k}
            if tr is not None:
                row["tr"] = tr
            if was is not None:
                row["was"] = was
            if "lettering" in u:   # null = the line's own lettering removed (this app letters it), as the core takes it
                row["lettering"] = None if u["lettering"] is None else _check_look(u["lettering"], svg)
            rows.append(row)
        plan.append({"page": page, "lines": rows})
    n = _json_size(plan)
    if n is None or n > LETTER_BYTES:
        raise TaskError("bad_edit", f"letter: at most {LETTER_BYTES // 1024} KB in one task")
    out["letter"] = plan
    return out


def _check_who_n(v):
    """The Worker's clear numbers of a who change: {"app", "agent", "me"} = the decided pages per kind after it."""
    if not isinstance(v, dict) or set(v) != set(WHO_KINDS) \
            or not all(isinstance(n, int) and not isinstance(n, bool) and 0 <= n <= WHO_CHANGE for n in v.values()):
        raise TaskError("bad_task", "who_n: app, agent and me, each a whole number of pages")
    return {k: v[k] for k in WHO_KINDS}


def check_fields(action, fields, svg=False):
    """The private part of an opened envelope -> {"title"?, "page"?, "units"?, "panels"?, "what"?, "who"?, "history"?,
    "page_action"?, "addbox"?} (TaskError "bad_task"). An edit is line / frame edits of one page ({page, units, panels?, who?}),
    one step of the page's history ({page, history: "undo" | "redo", step?, who?}; step = the id of the text step the
    page means), the multi-page edit ({edits, what?, names?, who?} -> {"edits", "what", "names"?, "who"?}; _check_many),
    a page action ({page, page_action, confirm?, who?}; _check_page_action) or an added text box ({page, addbox: {box,
    src?, tr?, kind?}, who?}; _check_addbox).
    🤖 / ✍ Who translates: a start may carry `style_note` (-> "style_note" when not empty); an edit may be the
    sealed lettering task ({letter, who?} -> {"letter", "who"?}; _check_letter; `svg` = an SVG lettering is taken) or
    a changed style note ({style_note} alone -> {"style_note"}); a continue may be a who change ({who_pages}) or
    "Finish the rest" ({finish: "app"}; _check_continue). Each of them on another action: bad_task.
    Pricing v2: an edit / a redo may carry `fix_ok` {p, b} beside its own fields (-> "fix_ok"): the pages the fix letters
    again and the text boxes on them that the person agreed to pay for (work() checks them, _box_pair; _Bill.fix_gate);
    taken out first, so each kind's own check sees its fields alone."""
    f = fields if isinstance(fields, dict) else {}
    out = {}
    if "fix_ok" in f:
        if action not in ("edit", "redo"):
            raise TaskError("bad_task", "fix_ok: an edit's or a redo's field")
        out["fix_ok"] = _check_quote(f["fix_ok"], ("p", "b"), "fix_ok")
        f = {k: v for k, v in f.items() if k != "fix_ok"}
    if action != "edit" and "letter" in f:
        raise TaskError("bad_task", "letter: an edit's field")
    if action not in ("start", "edit") and "style_note" in f:
        raise TaskError("bad_task", "style_note: a start's or an edit's field")
    if action != "continue" and ("who_pages" in f or "finish" in f or "translator" in f):
        raise TaskError("bad_task", "who_pages, finish and translator: a continue's fields")
    if action != "continue" and "quote_ok" in f:
        raise TaskError("bad_task", "quote_ok: a continue's field")
    if "open" in f:   # a project file opened (deploy/openfile.py): its note and its limits are in the file
        if action != "start" or type(f["open"]) is not int or f["open"] != 1 or any(k in f for k in ("style_note", "quote_auto")):
            raise TaskError("bad_task", "open: 1, a start's field, with its title only")
        out["open"] = 1
    if action != "continue" and "page_lang" in f:
        raise TaskError("bad_task", "page_lang: a continue's field")
    if "quote_auto" in f:   # the box rule's limit: the credits for boxes the person lets go without asking (0 = ask)
        n = f["quote_auto"]   # (a start's; with the answer to its question, which goes on where the start stopped; and a
        #                       plain continue's: a start that failed before a page was read, again)
        if action not in ("start", "continue") or any(k in f for k in ("quote_ok", "translator", "who_pages", "finish")):
            raise TaskError("bad_task", "quote_auto: a start's or a plain continue's field")
        if not isinstance(n, int) or isinstance(n, bool) or not 0 <= n <= QUOTE_LIMIT_MAX:
            raise TaskError("bad_task", f"quote_auto: a whole number from 0 to {QUOTE_LIMIT_MAX}")
        out["quote_auto"] = n
    if "extra_ok" in f:   # the box rule's paid edit: the boxes the person agreed to pay for (work() checks them, _box_pair)
        if action != "edit" or not ("units" in f or "addbox" in f) \
                or any(k in f for k in ("edits", "letter", "style_note", "history", "step", "page_action", "confirm", "back")):
            raise TaskError("bad_task", "extra_ok: an edit's field, with its line edits or its added box")
        out["extra_ok"] = _check_quote(f["extra_ok"], ("n",), "extra_ok")
        if out["extra_ok"]["n"] < 1:
            raise TaskError("bad_task", "extra_ok: n from 1")
    if action == "edit" and "letter" in f and any(k not in LETTER_KEYS for k in f):
        raise TaskError("bad_task", "letter: only with who")
    if action == "edit" and "style_note" in f:   # nothing else travels with it
        if any(k != "style_note" for k in f):
            raise TaskError("bad_task", "style_note: alone")
        out["style_note"] = _check_note(f["style_note"])
        return out
    solo = action == "edit" and "letter" in f   # (the lettering task names its pages in `letter`, never in `page`)
    many = action == "edit" and "edits" in f   # the multi-page edit names its pages in `edits`, never in `page`
    if action != "edit" and ("page_action" in f or "confirm" in f):
        raise TaskError("bad_task", "page_action: an edit's field")
    if action != "edit" and "addbox" in f:
        raise TaskError("bad_task", "addbox: an edit's field")
    if action == "continue":
        return _check_continue(f, out)
    if action == "start":
        title = f.get("title") or ""
        if not isinstance(title, str):
            raise TaskError("bad_task", "title: a text")
        out["title"] = " ".join(title.split())[:200]
        if "style_note" in f:
            note = _check_note(f["style_note"])
            if note:
                out["style_note"] = note
    some = action == "redo" and "pages" in f   # a redo of several pages names them in `pages`, never in `page`
    if some:
        if "page" in f:
            raise TaskError("bad_task", "pages: without page")
        out["pages"] = _check_pages(f["pages"])
    if action in ("edit", "redo") and not many and not solo and not some:
        page = f.get("page")
        if not isinstance(page, str) or not PAGE_RE.fullmatch(page):
            raise TaskError("bad_task", "page: a page name such as 003")
        out["page"] = page
    if action == "edit" and "who" in f:   # absent = "user"; the label of the step this edit makes
        if f["who"] not in WHO:
            raise TaskError("bad_task", "who: user or agent")
        out["who"] = f["who"]
    if solo:
        return _check_letter(f, out, svg)
    if many:
        return _check_many(f, out)
    if action == "edit" and "page_action" in f:
        return _check_page_action(f, out)
    if action == "edit" and "confirm" in f:
        raise TaskError("bad_task", "confirm: only with page_action")
    if action == "edit" and "addbox" in f:
        return _check_addbox(f, out)
    if action == "edit" and "history" in f:
        # ↶ ↷ one step back or forward through the page's history: nothing else travels with it
        if f["history"] not in HISTORY or "units" in f or "panels" in f:
            raise TaskError("bad_task", "history: undo or redo, without line edits")
        out["history"] = f["history"]
        # the step the page means (its list's next one to undo / redo): the job refuses (no_undo / no_redo) when its
        # own next step is another one. Absent: the page's own next step (a call-off of the model's unfinished work
        # sends none)
        if "step" in f:
            if not isinstance(f["step"], str) or not STEP_RE.fullmatch(f["step"]):
                raise TaskError("bad_task", "step: the id of a step of the page's history")
            out["step"] = f["step"]
        return out
    if action == "edit" and "step" in f:
        raise TaskError("bad_task", "step: only with history")
    if "back" in f:   # ☑ "Undo this change" of a marked line: its values before, one line, nothing else (_back_gate)
        if action != "edit" or type(f["back"]) is not int or f["back"] != 1 or "panels" in f \
                or not isinstance(f.get("units"), list) or len(f["units"]) != 1 or not isinstance(f["units"][0], dict) \
                or set(f["units"][0]) - set(BACK_KEYS) or "tr" not in f["units"][0]:
            raise TaskError("bad_task", "back: 1, with one line's own values before")
        out["back"] = 1
    if action == "edit":
        units = f.get("units")
        # an edit that only moves panel frames carries no line edits: an empty list is fine when `panels` is given
        if not isinstance(units, list) or len(units) > 500 or (not units and "panels" not in f):
            raise TaskError("bad_task", "units: a list of line edits")
        _check_frames(units, f)
        out["units"] = units
        if "panels" in f:   # absent = the panels stay as they are; null = the detector's again
            out["panels"] = f["panels"]
    if action == "redo":
        if f.get("what") not in ("translate", "read"):
            raise TaskError("bad_task", "what: translate or read")
        out["what"] = f["what"]
    return out


# what "Undo this change" sends of its line (web/marks_cloud.js undoLine): the line's own values, never a source text, a
# translation asked of the model, or a box taken away
BACK_KEYS = ("id", "tr", "keep", "scale", "font", "dir", "box", "px", "look")


def _unbox_only(fields):
    """➖ Does an edit do nothing but take added boxes away (every line of it {id, remove: true}; no panels, no names)?
    The core refuses it for a line no person added. -> {page: [line ids]}, or None."""
    items = fields.get("edits") if "edits" in fields else [fields] if "units" in fields else None
    if not items or fields.get("names") or fields.get("what", "edit") != "edit":
        return None
    out = {}
    for e in items:
        us = e.get("units")
        if "panels" in e or not isinstance(us, list) or not us \
                or not all(isinstance(u, dict) and set(u) == {"id", "remove"} and u["remove"] is True for u in us):
            return None
        out[e["page"]] = [u["id"] for u in us]
    return out


def _check_pages(pages):
    """The pages of a redo of several: 1 to MANY_PAGES page names, each once -> them (a new list). TaskError "bad_task",
    naming no value. Whether they are the project's is checked from the store's listing (work(): pull known_only)."""
    if not isinstance(pages, list) or not 1 <= len(pages) <= MANY_PAGES \
            or not all(isinstance(p, str) and PAGE_RE.fullmatch(p) for p in pages) or len(set(pages)) != len(pages):
        raise TaskError("bad_task", f"pages: 1 to {MANY_PAGES} page names such as 003, each once")
    return list(pages)


def _check_frames(units, item):
    """The hand frames of one page's edit (the one-page edit, a page of the many-page one): a line's `box` and the page's
    `panels` (`item` holds them) pass on to the core, which rounds and clamps them to the page; only their shape is checked
    here. TaskError "bad_edit"; the sentences name no value (no free text)."""
    for u in units:
        if isinstance(u, dict) and "box" in u and u["box"] is not None and not _is_box(u["box"]):
            raise TaskError("bad_edit", "a line's box: four numbers, or null for the automatic frame")
    panels = item.get("panels")
    if panels is not None and (not isinstance(panels, list) or len(panels) > MAX_PANELS
                               or not all(_is_box(b) for b in panels)):
        raise TaskError("bad_edit", f"panels: at most {MAX_PANELS} boxes of four numbers, or null")


def _check_page_action(f, out):
    """🙈 🗑 A page action's fields {page, page_action: "hide" | "show" | "delete", confirm?, who?} (page and who are checked
    by check_fields already) -> out + {"page_action"}. Strict: no other key travels with it (no lines, no history step,
    no multi-page edit), `confirm` is true exactly for a delete (a delete without it, or a hide / show with one, is
    refused), so a tampered or mixed envelope never reaches the core. Whether the page is the project's is checked from
    the store's listing before anything is fetched (work(): pull known_only) and by the core. The sentences name no value."""
    if any(k not in PAGE_ACTION_KEYS for k in f):
        raise TaskError("bad_task", "page_action: only with page, confirm and who")
    act = f["page_action"]
    if not isinstance(act, str) or act not in PAGE_ACTIONS:
        raise TaskError("bad_task", "page_action: hide, show or delete")
    if act == "delete" and f.get("confirm") is not True:
        raise TaskError("bad_task", "confirm: a delete needs confirm true")
    if act != "delete" and "confirm" in f:
        raise TaskError("bad_task", "confirm: only with a delete")
    out["page_action"] = act
    return out


def _check_addbox(f, out):
    """➕ An added text box's fields {page, addbox: {box, src?, tr?, kind?}, who?} (page and who are checked by
    check_fields already) -> out + {"addbox": {"box", "src"?, "tr"?, "kind"?}}, made of checked values only. Strict: no
    other key travels with it (no lines, frames, history step, page action or multi-page edit: bad_task); inside
    `addbox` only box / src / tr / kind (bad_edit otherwise): `box` = four finite numbers with x1 - x0 and y1 - y0 each
    at least ADD_MIN (the core clamps it to the page and checks it again), `src` / `tr` = texts of at most TR_MAX
    characters (a blank one is left out: the GPU job reads / translates it), `kind` = "text" | "sfx". No "dry": the
    hosted service has no preview. Whether the page is the project's is checked from the store's listing before anything
    is fetched (work(): pull known_only) and by the core. The sentences name no value."""
    if any(k not in ADD_KEYS and k != "extra_ok" for k in f):
        raise TaskError("bad_task", "addbox: only with page, who and extra_ok")
    a = f["addbox"]
    if not isinstance(a, dict) or "box" not in a or any(k not in ADDBOX_KEYS for k in a):
        raise TaskError("bad_edit", "addbox: an object with box and, if wanted, src, tr and kind")
    b = a["box"]
    if not _is_box(b) or not (b[2] - b[0] >= ADD_MIN and b[3] - b[1] >= ADD_MIN):
        raise TaskError("bad_edit", f"addbox: box is four numbers (x0 < x1, y0 < y1) at least {ADD_MIN} x {ADD_MIN} px")
    box = {"box": list(b)}
    for k in ("src", "tr"):
        v = a.get(k)
        if v is None:
            continue
        if not isinstance(v, str) or len(v) > TR_MAX or not _is_text(v):
            raise TaskError("bad_edit", f"addbox: {k} is a text of at most {TR_MAX} characters")
        if v.strip():
            box[k] = v.strip()
    if a.get("kind") is not None:
        if not isinstance(a["kind"], str) or a["kind"] not in ADD_KINDS:
            raise TaskError("bad_edit", "addbox: kind is text or sfx")
        box["kind"] = a["kind"]
    out["addbox"] = box
    return out


def _check_many(f, out):
    """The multi-page edit's fields (🔍 find and replace, 📛 a name change, the names list), checked in full before the
    project is pulled: {"edits": [{"page", "units": [{"id", "tr", "was"?}]}], "what"?: "replace" | "names" | "edit",
    "names"?: {"set"?: {source: reading | null | ""}, "done"?: [source]}, "who"?} -> out + {"edits", "what", "names"?},
    made of checked values only (nothing else of the envelope is handed on). The shape and every limit are those of
    transapp.jobs.edit_many and transapp.names.check; a page's name must also be a page name (PAGE_RE: no path).
    `what` "edit" (several pages' edits, "Redo with this app"): a line may carry every field of the one-page edit
    (MANY_FIELDS) and a page `panels`, checked as the one-page edit's are (_check_frames; the values themselves by the
    core, every page before its first write); a line with `id`, `tr` and `was` alone keeps the text change's rules,
    but may be emptied (""), as on one page.
    `edits` is always there (an empty list when only the names list changes); with nothing to change at all: refused.
    TaskError "bad_task" when it travels with a one-page edit's fields, "bad_edit" for everything else. The sentences
    name no value (no free text)."""
    if any(k in f for k in ("page", "units", "panels", "history", "step", "page_action", "confirm", "addbox")):
        raise TaskError("bad_task", "edits: without page, units, panels, history, step, page_action and addbox")
    what = f.get("what", MANY_WHAT[0])
    if not isinstance(what, str) or what not in MANY_WHAT:
        raise TaskError("bad_edit", "what: replace or names")   # (or "edit")
    full = what == "edit"
    edits = f["edits"]
    bad = f"edits: a list of at most {MANY_PAGES} objects with page and units"
    if not isinstance(edits, list) or len(edits) > MANY_PAGES:
        raise TaskError("bad_edit", bad)
    plan, seen = [], set()
    for item in edits:
        if not isinstance(item, dict) or set(item) - ({"panels"} if full else set()) != {"page", "units"}:
            raise TaskError("bad_edit", bad)
        page, units = item["page"], item["units"]
        if not isinstance(page, str) or not PAGE_RE.fullmatch(page):
            raise TaskError("bad_edit", "edits: page is a page name such as 003")
        if page in seen:
            raise TaskError("bad_edit", "edits: each page once")
        seen.add(page)
        # (as on one page: an edit that only moves panel frames carries no line)
        if not isinstance(units, list) or not (0 if "panels" in item else 1) <= len(units) <= MANY_UNITS:
            raise TaskError("bad_edit", f"units: a list of 1 to {MANY_UNITS} lines")
        _check_frames(units, item)
        lines, ids = [], set()
        for u in units:
            if not isinstance(u, dict) or any(k not in (MANY_FIELDS if full else MANY_TEXT) for k in u):
                raise TaskError("bad_edit", "units: a field a line does not have" if full
                                else "units: objects with only id, tr and was")
            k = u.get("id")
            if isinstance(k, str) and LINE_ID_RE.fullmatch(k):
                k = int(k)
            if not isinstance(k, int) or isinstance(k, bool) or not 0 <= k < 10 ** 9:
                raise TaskError("bad_edit", "units: id is a line's number")
            if k in ids:
                raise TaskError("bad_edit", "units: each line once")
            ids.add(k)
            tr, was = u.get("tr"), u.get("was")
            if set(u) <= set(MANY_TEXT):
                if not isinstance(tr, str) or not (full or tr.strip()) or len(tr) > TR_MAX or not _is_text(tr):
                    raise TaskError("bad_edit", f"units: tr is a text of 1 to {TR_MAX} characters, not blank")
            elif not (tr is None or isinstance(tr, str) and len(tr) <= TR_MAX) \
                    or not _is_text(json.dumps(u, ensure_ascii=False)):
                raise TaskError("bad_edit", f"units: tr is a text of at most {TR_MAX} characters, every text a whole one")
            if not (was is None or (isinstance(was, str) and _is_text(was))):
                raise TaskError("bad_edit", "units: was is a text or left out")
            lines.append({**{x: v for x, v in u.items() if x != "was"}, "id": k, **({} if was is None else {"was": was})})
        plan.append({"page": page, "units": lines, **({"panels": item["panels"]} if "panels" in item else {})})
    names = _check_names(f["names"]) if f.get("names") is not None else None
    if not plan and names is None:
        raise TaskError("bad_edit", "edits: lines to change or changes to the proper nouns")
    out.update(edits=plan, what=what)
    if names is not None:
        out["names"] = names
    return out


def _is_text(s):
    """Text that can be written to a file (no half character: a lone surrogate, as JSON's \\ud800 gives one)."""
    try:
        s.encode("utf-8")
    except UnicodeEncodeError:
        return False
    return True


def _is_name(s):
    """A name's source spelling or reading as transapp.names takes it: 1 to NAME_MAX characters once trimmed, one line,
    no control or invisible format character."""
    if not isinstance(s, str):
        return False
    s = s.strip()
    return 1 <= len(s) <= NAME_MAX and not any(unicodedata.category(c) in ("Cc", "Cf", "Zl", "Zp", "Cs") for c in s)


def _check_names(names):
    """The names part of a multi-page edit -> {"set": {source: reading | None | ""}, "done": [source]} (trimmed), or
    None when both parts are empty. Only the keys `set` and `done`; a reading: a name = add or change, null = not a
    name, "" = given back to the model. TaskError "bad_edit" otherwise (the sentences name no value)."""
    bad = "names: an object with set and done only"
    if not isinstance(names, dict) or any(k not in ("set", "done") for k in names):
        raise TaskError("bad_edit", bad)
    st = names.get("set") if names.get("set") is not None else {}
    done = names.get("done") if names.get("done") is not None else []
    if not isinstance(st, dict) or not isinstance(done, list):
        raise TaskError("bad_edit", bad)
    if len(st) > NAME_CHANGES or len(done) > NAME_CHANGES:
        raise TaskError("bad_edit", f"names: at most {NAME_CHANGES} entries in set and in done")
    sets = {}
    for k, v in st.items():
        if not _is_name(k) or k.strip() in sets or not (v is None or v == "" or _is_name(v)):
            raise TaskError("bad_edit", f"names: a source spelling and a reading have 1 to {NAME_MAX} characters on one line")
        sets[k.strip()] = v if v is None or v == "" else v.strip()
    if not all(_is_name(s) for s in done):
        raise TaskError("bad_edit", f"names: a source spelling and a reading have 1 to {NAME_MAX} characters on one line")
    out = {"set": sets, "done": [s.strip() for s in done]}
    return out if sets or done else None


def _is_box(b):
    """[x0, y0, x1, y1]: four finite numbers (not booleans) within a page's reach."""
    return (isinstance(b, list) and len(b) == 4
            and all(isinstance(v, (int, float)) and not isinstance(v, bool) and abs(v) <= 1e6 for v in b))


def keys_from_text(text):
    """The PEM blocks of a secret's value (one or more, for a key change) -> [PEM text]."""
    return re.findall(r"-----BEGIN PRIVATE KEY-----[A-Za-z0-9+/=\s]+?-----END PRIVATE KEY-----", text or "")


# ---------------------------------------------------------------- the memory folder
def memory_backed(path):
    """Is `path` on a tmpfs / ramfs mount (the longest mount point that holds it)? Unknown = False (fail closed)."""
    try:
        with open("/proc/self/mounts", encoding="utf-8", errors="replace") as f:
            lines = f.read().splitlines()
    except OSError:
        return False
    real = os.path.realpath(path)
    best, kind = "", ""
    for line in lines:
        parts = line.split()
        if len(parts) < 3:
            continue
        mnt = parts[1].replace("\\040", " ")
        if (real == mnt or real.startswith(mnt.rstrip("/") + "/")) and len(mnt) >= len(best):
            best, kind = mnt, parts[2]
    return kind in MEM_KINDS


def mem_info(path):
    """{"memory": bool, "total_mb", "free_mb"} of the folder's file system (numbers for the self-check and the log)."""
    try:
        st = os.statvfs(path)
        return {"memory": memory_backed(path), "total_mb": st.f_blocks * st.f_frsize // 2 ** 20,
                "free_mb": st.f_bavail * st.f_frsize // 2 ** 20}
    except OSError:
        return {"memory": False, "total_mb": 0, "free_mb": 0}


def sweep(base):
    """Remove what a killed task left in the memory folder (task-* folders); the model runner's folder stays."""
    try:
        names = os.listdir(base)
    except OSError:
        return 0
    n = 0
    for name in names:
        if name.startswith("task-"):
            shutil.rmtree(os.path.join(base, name), ignore_errors=True)
            n += 1
    return n


class MemFolder:
    """One task's folder in memory: data/ (the core's paths.data) and tmp/ (TMPDIR of this process and every worker
    process it starts). close() wipes it and puts TMPDIR back; safe to call twice."""

    def __init__(self, base, require=True):
        self.base, self.require = os.path.abspath(base), require
        self.path = self.data = self.tmp = None
        self._saved = None

    def open(self):
        os.makedirs(self.base, mode=0o700, exist_ok=True)
        if self.require and not memory_backed(self.base):
            raise TaskError("no_memory_folder", "the project folder would not be in memory")
        sweep(self.base)
        self.path = os.path.join(self.base, "task-" + secrets.token_hex(8))
        self.data, self.tmp = os.path.join(self.path, "data"), os.path.join(self.path, "tmp")
        os.makedirs(self.data, mode=0o700)
        os.makedirs(self.tmp, mode=0o700)
        self._saved = (os.environ.get("TMPDIR"), tempfile.tempdir)
        os.environ["TMPDIR"] = self.tmp
        tempfile.tempdir = self.tmp          # tempfile caches the folder it found first
        return self

    def close(self):
        if self._saved is not None:
            env, td = self._saved
            if env is None:
                os.environ.pop("TMPDIR", None)
            else:
                os.environ["TMPDIR"] = env
            tempfile.tempdir = td
            self._saved = None
        if self.path:
            shutil.rmtree(self.path, ignore_errors=True)
            self.path = None


# ---------------------------------------------------------------- logs
CORE_LINES = (   # the core's log lines (transapp/jobs.py, download.py, translate.py) that hold no content
    r"\[transapp\] page [A-Za-z0-9_-]+: \d+ line\(s\) asked again, \d+ better",
    r"\[transapp\] [A-Za-z0-9_.-]+ page [A-Za-z0-9_-]+: \d+ unsure text blocks read again, \d+ changed",
)
CORE_HEADS = (   # ... and the ones whose part after the first ":" may hold content (an error's own words): head only
    r"\[transapp\] project [A-Za-z0-9_.-]+ failed", r"\[transapp\] worker (detect|inpaint|typeset) failed",
    r"\[transapp\] page picture not sent", r"\[transapp\] lettering next to the translation failed",
)
WITHHELD = "[deploy] withheld: a printed line"


def core_line(msg):
    """A log line of the core -> what may be logged of it."""
    s = str(msg)
    first = s.split("\n", 1)[0]
    if "\n" not in s and any(re.fullmatch(p, first) for p in CORE_LINES):
        return "core: " + first
    head = first.split(":", 1)[0]
    if any(re.fullmatch(p, head) for p in CORE_HEADS):
        return "core: " + head + (" (details withheld)" if head != s else "")
    return "core: a line withheld"


_TRUST = threading.local()   # .on = True only inside the job's own say(), in the thread that calls it


class _Filter(io.TextIOBase):
    """sys.stdout / sys.stderr while a task runs. A write made inside say() (marked in its own thread) goes to the real
    stream unchanged; every other write is withheld whole, whatever it looks like (no prefix or pattern lets a line
    through): one fixed WITHHELD line per line withheld. The withheld text is not kept."""

    def __init__(self, raw):
        super().__init__()
        self.raw, self.lock = raw, threading.Lock()
        self.partial = False   # an untrusted line without its end yet (only this flag is kept, never its text)
        self.withheld = 0

    def writable(self):
        return True

    def write(self, s):
        s = str(s)
        with self.lock:
            if getattr(_TRUST, "on", False):
                self.raw.write(s)
                return len(s)
            n = s.count("\n")
            for _ in range(n):
                self._withhold()
            self.partial = bool(s.rsplit("\n", 1)[-1]) or (self.partial and n == 0)
        return len(s)

    def _withhold(self):
        self.withheld += 1
        self.raw.write(WITHHELD + "\n")

    def flush(self):
        with self.lock:
            if self.partial:
                self.partial = False
                self._withhold()
        try:
            self.raw.flush()
        except (OSError, ValueError):
            pass


def _fd_of(stream):
    try:
        return stream.fileno()
    except (AttributeError, OSError, ValueError):   # a StringIO, a wrapper without a descriptor
        return None


class _Guard:
    """While a task runs: sys.stdout / sys.stderr become _Filters, and file descriptors 1 and 2 point at /dev/null, so
    a C library, a worker process or any other process the core starts (they inherit 1 and 2) writes nowhere. The real
    streams stay reachable only through private copies of 1 and 2, which only say() writes to. Put back on exit."""

    def __init__(self, on):
        self.on, self.saved, self.fds, self.private = on, None, None, []

    def __enter__(self):
        if not self.on:
            return self
        out, err = sys.stdout, sys.stderr
        for s in (out, err):
            try:
                s.flush()
            except (AttributeError, OSError, ValueError):
                pass
        raws = [out, err]
        try:
            fd1 = os.dup(1)
            try:
                self.fds = (fd1, os.dup(2))
            except OSError:
                os.close(fd1)
                raise
            null = os.open(os.devnull, os.O_WRONLY)
            os.dup2(null, 1)
            os.dup2(null, 2)
            os.close(null)
            for i, s in enumerate((out, err)):
                if _fd_of(s) in (1, 2):   # the stream writes to a descriptor that now points at /dev/null: a private copy
                    f = os.fdopen(os.dup(self.fds[_fd_of(s) - 1]), "w", encoding="utf-8", errors="replace", buffering=1)
                    self.private.append(f)
                    raws[i] = f
        except OSError:   # no descriptor 1 / 2 in this process: the Python streams are guarded all the same
            self._put_back_fds()
        self.saved = (out, err)
        sys.stdout, sys.stderr = _Filter(raws[0]), _Filter(raws[1])
        return self

    def _put_back_fds(self):
        if self.fds:
            for i, fd in enumerate(self.fds):
                try:
                    os.dup2(fd, i + 1)
                finally:
                    os.close(fd)
            self.fds = None

    def __exit__(self, *exc):
        if self.saved:
            for s in (sys.stdout, sys.stderr):
                s.flush()
            sys.stdout, sys.stderr = self.saved
            self.saved = None
            for f in self.private:
                try:
                    f.close()
                except OSError:
                    pass
            self.private = []
            self._put_back_fds()


# ---------------------------------------------------------------- one task's store side
def _heavy(rel):
    """A picture: the page folders' PNGs, and the page history's copies of the reader's masks (hist/<page>/<id>.mask_*.png;
    its JSON files are small), and its saved pages' blobs (hist/<page>/<name>.png | .json, the core's _blob)."""
    head = rel.split("/")[0]
    if head == "hist":
        return rel.count("/") == 2 and (rel.endswith(".png") or _blob(rel))
    return head in HEAVY_DIRS and not rel.endswith(".json")


BLOB_RE = re.compile(r"hist/[^/]+/[0-9a-f]{64}\.(png|json)\Z")   # (transapp/history.py BLOB_RE, under its page)


def _blob(rel):
    """A saved page's blob (transapp/history.py rec_*: one kept content of a page's file, named by its sha256). A task
    fetches only the blobs its ↶ / ↷ puts back (_hist_need); every other one is an empty stand-in: never sent back,
    never put into a page (the move hashes what it puts back), taken for the stored one by the view's `free` mark."""
    return bool(BLOB_RE.match(rel))


def _push_rank(rel):
    """push_end's order: the pages' source pictures and the history's snapshots, the pages' lines, their reading, the
    other small files, the other pictures, then the pages' history indexes (hist/<page>.json: a step counts once its index
    is there), job.json last (after the files the task removed went too). (A stable sort keeps each rank's files in name
    order.)"""
    if rel == BILL:
        return 7   # (the box rule's record, after everything it counts: its totals never run ahead of the store)
    if rel == "job.json":
        return 6
    if rel.startswith("src/"):
        # 📏 first: a page the size line made smaller (core Jobs._size_line, limits.read_page_mp) is read at its new
        # size, so a push cut off half-way must never leave that reading (layout/, rank 2) beside the larger picture
        return 0
    if rel.startswith("hist/"):
        return 5 if rel.count("/") == 1 else 0
    if rel.startswith("trans/"):
        return 1
    if rel.startswith("layout/"):
        return 2
    return 4 if _heavy(rel) else 3


# the folders whose every file is one page's (_page_of); anything else is the whole project's
PAGE_DIRS = HEAVY_DIRS + ("trans", "layout", "hist", "finder")


def _rounds(rels):
    """A push's files, in its order, as rounds: one round is in the store before the next begins (_Run.push), and in one
    round the pages go side by side, each page's files one after another in their order. A round is files that follow each
    other with one _push_rank; a file that is no page's (job.json, bill.json, the project's small files) is one by itself.
    So whatever stops a push, the store holds every file of the rounds before, none of those after, and of one round the
    first files of each page: what it could hold when all went one after another, but for which pages are the ones done,
    and no page's state depends on another's."""
    out, last = [], None
    for rel in rels:
        key = _push_rank(rel) if "/" in rel and rel.split("/")[0] in PAGE_DIRS else None
        if key is not None and key == last:
            out[-1].append(rel)
        else:
            out.append([rel])
        last = key
    return out


def _page_line(rel):
    """Which files of a round go one after another: a page's (a part's name may follow the page's with "_" or ".")."""
    return _page_of(rel).split(".")[0]


# an erase report that fits no state of a page: no line has this number. A number all the same, for a project saved with it
# must open again (transapp/projfile.py CLEAN)
ERASE_OPEN = {"units": {"999999": {}}}


def _page_of(rel):
    if rel.startswith("hist/") and rel.count("/") == 2:   # hist/<page>/<id>.<what>: the folder names the page
        return rel.split("/")[1]
    return os.path.splitext(rel.rsplit("/", 1)[-1])[0].split("_")[0]


def _read_json(path):
    try:
        with open(path, encoding="utf-8") as f:
            return json.load(f)
    except (OSError, ValueError):
        return None


def _hidden_in(job):
    """The pages a project's job.json names as hidden (`hidden`, transapp.jobs._hidden_of): a set of names."""
    h = job.get("hidden") if isinstance(job, dict) else None
    return {p for p in h if isinstance(p, str)} if isinstance(h, list) else set()


# ---------------------------------------------------------------- 🤖 / ✍ who translates: the kinds, numbers only
def _who_mode(job):
    """The project's start choice (job.json options.who; transapp.who.mode_of): a project from before the choice existed = "app"."""
    opts = job.get("options") if isinstance(job, dict) else None
    w = opts.get("who") if isinstance(opts, dict) else None
    return w if isinstance(w, str) and w in WHO_MODES else "app"


def _who_map(job):
    m = job.get("who_pages") if isinstance(job, dict) else None
    return {p: k for p, k in m.items() if isinstance(p, str) and isinstance(k, str) and k in WHO_KINDS} \
        if isinstance(m, dict) else {}


def _who_kind(job, page, change=None):
    """One page's kind (transapp.who.kind_of), with a who change laid over the stored map: "app" | "agent" | "me", or
    "choose" for a Mix project's page nobody decided yet."""
    k = (change or {}).get(page) or _who_map(job).get(page)
    if k in WHO_KINDS:
        return k
    m = _who_mode(job)
    return WHO_CHOOSE if m == "mix" else m


def _who_counts(job, pages, change=None):
    """Pages per kind (transapp.who.counts): {"app", "agent", "me", "choose"}."""
    out = {"app": 0, "agent": 0, "me": 0, WHO_CHOOSE: 0}
    for p in pages:
        out[_who_kind(job, p, change)] += 1
    return out


def _who_project(job):
    """Does this project know kinds of pages (a start choice other than this app, a stored who-map, or waiting counts)?
    Only such a project gets the who numbers in its status.json; every other one keeps today's status."""
    return isinstance(job, dict) and (_who_mode(job) != "app" or bool(_who_map(job)) or isinstance(job.get("awaiting"), dict))


def _wait_note(job):
    """The note code of a project that rests "awaiting": 🈯 LANG_NOTE while its question on the page language is open (it
    comes first: nothing else was done yet), else whom it waits for (_await_code)."""
    return LANG_NOTE if isinstance(job.get("other_lang"), dict) else _await_code(job.get("awaiting"))


def _lang_answer(sess, job, src):
    """🈯 The answer, given to the core after the pull: the project goes on in the language `src` (sess.answer_language). A
    project that asks nothing now, or another language than the two it asked about: no_question, nothing changed."""
    fn = getattr(sess, "answer_language", None)
    if not callable(fn):
        raise _refusal("no_question")
    try:
        fn(job, src)
    except ValueError:   # (LangAsked is one)
        raise _refusal("no_question") from None


def _await_code(aw):
    """The waiting state's note code (transapp.who.note_code): await_choose while a Mix project has undecided pages (it
    wins), else await_agent / await_me for whoever still owes lines, await_both when both do; "" = nothing waits."""
    if not isinstance(aw, dict):
        return ""
    n = aw.get(WHO_CHOOSE)
    if isinstance(n, int) and not isinstance(n, bool) and n > 0:
        return "await_choose"

    def owes(k):
        b = aw.get(k) if isinstance(aw.get(k), dict) else {}
        d, p = b.get("pages_done", 0), b.get("pages", 0)
        return isinstance(d, int) and isinstance(p, int) and d < p
    owe = tuple(k for k in ("agent", "me") if owes(k))
    return {("agent",): "await_agent", ("me",): "await_me", ("agent", "me"): "await_both"}.get(owe, "")


def _status_who(status):
    """The who numbers of a status.json as it was read ({} when it has none, or one that is not whole)."""
    if not isinstance(status, dict):
        return {}
    out = {k: status[k] for k in r2sync.STATUS_WHO_KEYS if k in status}
    try:
        r2sync.check_who(out)
    except ValueError:
        return {}
    return out


def _status_tr(status):
    """The Hy4 count of a status.json as it was read ({} when it has none, or one that is not whole)."""
    if not isinstance(status, dict) or "tr_hy4" not in status:
        return {}
    out = {"tr_hy4": status["tr_hy4"]}
    try:
        r2sync.check_tr(out)
    except ValueError:
        return {}
    return out


def _refusal(code):
    """A task refused before anything of the project was changed (work(): the project stays as it was)."""
    err = TaskError(code, code)   # (the code is the sentence: nothing of the core's wording travels)
    err.unchanged = True
    return err


def _names_only(fields):
    """📛 Does an edit's sealed part (check_fields' answer) change the project's names list and nothing else: the
    multi-page edit with no page in it (_check_many: `names` is then always there)? The core's edit_many writes job.json
    only then (names.apply): no line, no lettering, no page file."""
    return fields.get("edits") == [] and bool(fields.get("names"))


def light_kind(t, fields):
    """🪶 The light container's own check (work(light=True)), once the envelope is open and before anything is pulled or
    written: the task must be a marked start of a project file (`open`, clear and sealed), or a marked edit (`light` 1,
    holding nothing: no fix / extra / quote in the clear, no fix_ok / extra_ok sealed) whose sealed kind is one of
    LIGHT_KEYS (a page action or the style note alone; check_fields made each of them strict), a change of the names list
    alone (_names_only: a multi-page edit that names a page is refused) or, with the free move's mark too (`move` 1), a
    ↶ / ↷ (sealed `history`; move_kind checks the rest, and work() refuses it move_letters unless its plan letters
    nothing: _light_move). Every other task:
    _refusal("bad_task") (the project stays as it was). The mark only picks the machine: what is held and billed, and
    who may run what, is decided by the Worker and by the gates (fix_gate, edit_gate) exactly as on the GPU class."""
    mark, mv = t.get("light"), t.get("move")
    if t.get("action") == "start" and t.get("open") == 1 and type(mark) is int and mark == 1 and "open" in fields:
        return   # (a project file: checked and stored, no model, nothing lettered)
    moving = type(mv) is int and mv == 1 and "history" in fields
    if t.get("action") != "edit" or type(mark) is not int or mark != 1 \
            or any(t.get(k) is not None for k in ("fix", "extra", "quote")) \
            or not (any(k in fields for k in LIGHT_KEYS) or _names_only(fields) or moving) \
            or any(k in fields for k in ("fix_ok", "extra_ok")):
        raise _refusal("bad_task")


def _light_move(swap):
    """🪶 A free move on the light class (light_kind): its plan (_box_swap) must letter nothing - every page put back
    from its saved pages, or a hide / show step - since this class has no worker to letter with. Anything else
    (no plan, a page to letter again): move_letters, before the core is called: the page sends the same step again by
    itself, for the GPU class (`letters`), free as well."""
    if not (isinstance(swap, dict) and isinstance(swap.get("pages"), list) and swap["pages"] and not swap.get("letter")
            and "refused" not in swap):
        raise _refusal("move_letters")


def move_kind(t, fields, box):
    """↶ ↷ A task the Worker counted as a free move (`move` 1: on the light class not one of the day's tasks, projects.js boxTask), once the
    envelope is open and before anything is pulled or written: it must be a ↶ / ↷ (sealed `history`) that holds nothing
    (no fix / extra / quote in the clear, no fix_ok / extra_ok sealed) of a project on price list v2 (`box`: the task's
    _Bill), where such a move is free: every page is put back from its saved page, or lettered on the service's own cost
    (fix_gate, own_gate). Every other task: _refusal("bad_task") (the project stays as it was), so the mark never spares a
    task that a person pays for."""
    mark = t.get("move")
    if mark is None:
        return
    if t.get("action") != "edit" or type(mark) is not int or mark != 1 \
            or any(t.get(k) is not None for k in ("fix", "extra", "quote")) or "history" not in fields \
            or any(k in fields for k in ("fix_ok", "extra_ok")) or box is None or not box.v2:
        raise _refusal("bad_task")


def free_kind(t, fields, box):
    """➖ ☑ A task the Worker counted as one that only takes something back (`free` 1: one of the day's moves, not of its tasks,
    projects.js freeOf), at the same point as move_kind: "Undo this change" (sealed `back`) or an edit that does nothing
    but take added boxes away, of a project on price list v2, holding nothing. Every other task: _refusal("bad_task") (the project stays
    as it was; the Worker counts one of the day's own pages for the card), so the mark never spares another edit."""
    if t.get("free") is None:
        return
    if t.get("action") != "edit" or any(k in fields for k in ("fix_ok", "extra_ok")) or box is None or not box.v2 \
            or not ("back" in fields or _unbox_only(fields)):
        raise _refusal("bad_task")


def _check_who_change(cs, change, who_n):
    """T5, before anything is fetched but the sealed job.json and the listing: the counts the stored who-map gives with
    this change laid over it must be the Worker's clear numbers (`who_n`, what the credits were held for). A change
    that names a page the project does not have: no_such_page; counts that differ: bad_task. Nothing was written."""
    pages = {_page_of(r) for r in cs.project_objects() if r.startswith("src/")}
    if not set(change) <= pages:
        raise _refusal("no_such_page")
    job0 = cs.read_sealed_json("job.json")
    c = _who_counts(job0 if isinstance(job0, dict) else {}, pages, change)
    if {k: c[k] for k in WHO_KINDS} != who_n:
        raise _refusal("bad_task")


def _own_translator_gate(action, fields, job0):
    """T17: on a page that is not this app's (🤖 the agent's, ✍ the person's, or undecided) no task makes this app's
    translator write lines: a 🈂 re-translate of the page (redo), a line marked for the translator (an edit's
    `retranslate`), an added box whose line is left to the translator (addbox without `tr`). Such a page becomes this
    app's only through a who change, the one task of these that holds credits (the tab sends it instead). Refused
    bad_task before the core is called or a model is loaded; the project stays as it was."""
    if not _who_project(job0):
        return
    # (a many-page edit, a redo of several pages: each of its pages)
    for item in fields.get("edits") or [{"page": p} for p in fields.get("pages") or []] or [fields]:
        page = item.get("page")
        if not isinstance(page, str) or _who_kind(job0, page) == "app":
            continue
        asks = (action == "redo" and fields.get("what") == "translate") \
            or (action == "edit" and any(isinstance(u, dict) and u.get("retranslate") for u in item.get("units") or [])) \
            or (action == "edit" and "addbox" in fields and not fields["addbox"].get("tr"))
        if asks:
            raise _refusal("bad_task")


def _with_text(action, root, fields, job0):
    """🈂 Where there is nothing to translate: of a redo "translate" the lettered pages without any line that has an original
    text (translate.nothing_to_ask), of an edit the marks `retranslate` on such lines (translate.without_unasked) and the
    pages with nothing else in it. The core leaves them as they are; here they go out of the task before a price is asked or
    a file goes, so they are in no price and on no list. -> the fields without them; none left: refused (no_text)."""
    from transapp import translate   # noqa: PLC0415 (the core's own rule)
    src = job0["options"].get("src") if isinstance(job0, dict) and isinstance(job0.get("options"), dict) else None
    layout = lambda p: _read_json(os.path.join(root, "layout", p + ".json"))   # noqa: E731
    if action == "redo":
        if fields.get("what") != "translate":
            return fields
        left = [p for p in _named_pages(fields) or []
                if not (os.path.isfile(os.path.join(root, "out", p + ".png")) and translate.nothing_to_ask(layout(p), src))]
        if not left:
            raise _refusal("no_text")
        return {**fields, "pages": left} if "pages" in fields else fields
    left, gone = [], False
    for x in fields["edits"] if "edits" in fields else [fields] if "units" in fields else []:
        units, none = translate.without_unasked(x["units"], layout(x["page"]), src)
        if none and "panels" not in x:
            gone = True
        else:
            left.append({**x, "units": units})
    if gone and not left and not fields.get("names"):
        raise _refusal("no_text")
    return {**fields, "edits": left} if "edits" in fields else left[0] if left else fields


# ---------------------------------------------------------------- which model translates
def _translator_of(job):
    """A project's translator: its sealed options.translator, "gemma" when it has none (every project from before the choice)."""
    v = (job.get("options") or {}).get("translator") if isinstance(job, dict) and isinstance(job.get("options"), dict) \
        else None
    return v if v in TRANSLATORS else TRANSLATOR_DEFAULT


def _switch_translator(sess, job, run, to):
    """The person's answer to the outage question: the project translates with `to` (this app's model) from
    now on. In the sealed job.json: options.translator dropped (the default), `hy4_done` = the pages lettered with Hy4's
    lines so far (they keep Hy4's price: status.json tr_hy4), and one entry more in `translator_log` {from, to, t}.
    Refused before any write (bad_task, the project as it was) for a project that does not translate with Hy4."""
    job0 = run.job0 if isinstance(run.job0, dict) else {}
    was = _translator_of(job0)
    if was != "hy4" or to == was or not hasattr(sess, "jobs"):
        raise _refusal("bad_task")
    opts = {k: v for k, v in (job0.get("options") or {}).items() if k != "translator"}
    log = [e for e in job0.get("translator_log") or [] if isinstance(e, dict)][-20:]
    sess.jobs._set(job, options=opts, hy4_done=run.app_lettered(),
                   translator_log=log + [{"from": was, "to": to, "t": int(time.time())}])


def _hy4_router(sess, job_now, hy4):
    """A project that translates with Hy4: for this task the core's model runner is wrapped in a fireworks.Router, so
    every request named in fireworks.HY4_NAMES (each translation of a page or a line, an added box's, "Finish the
    rest"'s, and the artwork plan) goes to Hy4 and every other one (the reading) stays with this app's model.
    hy4() -> a fireworks.Client (the service's key source inside it); a service without one: a client without a key,
    whose first request is Down("key") (the project pauses and the page asks). -> (the runner to put back, the
    client), or (None, None) for every other project."""
    if _translator_of(job_now) != "hy4" or not hasattr(sess, "jobs"):
        return None, None
    client = hy4() if callable(hy4) else None
    if not isinstance(client, fireworks.Client):
        client = fireworks.Client(None)
    base = sess.jobs.llm
    sess.jobs.llm = fireworks.Router(base, client, names=fireworks.HY4_NAMES)
    return base, client


_PNG_END = b"\x00\x00\x00\x00IEND\xaeB`\x82"


def _png_whole(path):
    """Is this PNG written to its end (its last chunk is there)? A page picture is uploaded only then."""
    try:
        with open(path, "rb") as f:
            f.seek(-12, os.SEEK_END)
            return f.read(12) == _PNG_END
    except OSError:
        return False


# ---------------------------------------------------------------- the box rule (CONTRACT §5.2 "The box rule")
# A project priced by its text boxes (the Worker's `bx: 1` on every task of it). What this job keeps for it:
# - the per-page record bill.json (sealed, a project file like any other; only this job writes it) and the clear totals
#   `bx` of status.json, which are sums of that record and counts of the pages as they are, and nothing else;
# - a text box: a line that is not kept as drawn and has a source text or a translation (one a person typed too:
#   a line read blank, or an added box with no source, with typed text was lettered and never counted);
# - the gate: no page is translated or lettered before a confirmed quote holds its text boxes. Every run holds back the
#   pages with more text boxes than a person confirmed (transapp.jobs._held_back asks `_Bill.held`); the project then
#   rests "awaiting" with note code "quote";
# - the confirm: the numbers the browser sealed (quote_ok {n, a}), the clear ones the Worker held credits for (quote {n,
#   a, credits}) and this job's own count must be the same, else the task is refused (quote_changed), nothing changed;
# - only a task that holds credits (start, continue, a paid edit) moves rd, ok, oka, n, a and rf; any other edit or a
#   redo leaves them exactly as they were, and is refused (quote_needed) when it would give a page more text boxes than
#   its room, as the edit leaves it (the multi-page edit and the lettering task with their typed translations too): the
#   places confirmed for it (ok) and the boxes a person added to it (➕, the layout's `hand` units that are text boxes
#   now: free, never billed) that have a free place. A confirmed place is used once a box was lettered in it (the
#   record's `lx` / `lf`), and it stays used when that box goes or is kept as drawn: the room = the text boxes that hold
#   a used place + the places not used yet + the free part (_room_of; e.g. keep a lettered line and un-keep
#   another, or take a paid added box away and add a new one, lettered more boxes than were confirmed, for free); the
#   same line back holds its own place. A page has BOX_FREE_ADD free places for the
#   project's life: a place is used once a box added to it was lettered (the record's `fx` keeps those boxes, written by
#   any task), and it stays used when that box goes (➖), but for ↶ of the step that added it, which gives the place back
#   BOX_FREE_BACK times a page (`fb`; ↷ takes both again: _Bill.place_back); an added box not lettered
#   yet takes a place still free and gives it back when it goes; the same box back (the same id and frame) holds the
#   place it had (add 3, letter, take them away, add 3 new was free again, over and over); under pricing v2 a box
#   added again never gets that mark: the core gives it an id whose mark (with its frame) used no place of the page and
#   came with no project file (_Bill.box_used), so only a history step (↷, ↶ of a ➖) brings the same box back;
# - pricing v2, ↶ / ↷ from a step's saved page: every step that letters a page (💾 Apply, frames, the many-page edit,
#   the agent's lettering, a re-translate / re-read, an added box) keeps the page's files as they were before it and
#   as it left them (_saved around the change, the core's rec_keep / rec_seal; transapp/history.py box_* / rec_*, under
#   hist/<page>/ like every snapshot: sealed, stored, counted and deleted with the project; the blobs named under the
#   project's names key, crypt.names_key). While the step is the page's next one on that side and the page's files
#   are exactly the ones its record names, ↶ / ↷ puts the other side back: nothing is erased or lettered, no fix,
#   nothing held (_box_swap -> the core's hist_plan, fix_gate; the browser sees the `free` mark and asks nothing). A
#   change over many pages is one step (its steps share a group `g`): its ↶ / ↷ moves every page of the group while
#   each has it next (_hist_need pulls them). The pages of a plan without a usable saved page (none kept, a page changed
#   since, a blob not there, a record over the cap) are its `letter` pages: lettered again on the service's own cost,
#   never a price (own_gate: counted before the first is lettered; a fix sent with it counts nothing), the others moved. The light
#   class letters nothing: move_letters after a fresh detail, and the same step sent again goes to the GPU class. A move
#   the history refuses (locked, nothing to move, a step that is not the next one) gets the history's own code
#   (_box_swap "refused"), never a price. A paid
#   (4th) added box taken away this way is not refunded: its lettering was made and its confirmed place (lx) stays its own;
# - the paid edit (phase 3): a one-page edit that gives its page more text boxes than its room (a 4th added box, a
#   kept line set to be lettered): the numbers the browser sealed (extra_ok {n}), the clear ones the Worker held credits
#   for (extra {n, credits}) and this job's own count of what the edit adds must be the same (quote_changed otherwise;
#   quote_needed without them). It bills at most those n boxes of its page (art lettering not counted: flat), only
#   once it lettered the page again (the store holding that picture), and raises the page's ok by the boxes it billed
#   (a box it did not letter waits for a quote). The free added boxes are the first BOX_FREE_ADD lettered ones: a free
#   box never stands in for a box that is not lettered. A task that fails or is cut off after it wrote a page's lines
#   but before its new picture leaves the page without a picture (_Run.drop_stale): ▶ Continue letters it again;
# - the failed mark ("failed pages are free"): a run that fails on our side marks the shown pages it left unfinished
#   (the confirmed pages it still had to letter, and the pages it read itself). The mark goes when the page is
#   lettered, when a later run ends by itself, or at a person's stop.
BILL = "bill.json"
QUOTE_NOTE = "quote"       # note_code: the project rests until a person confirmed its quote
# the ended tasks whose marks the record keeps (a task delivered twice runs once). A free ↶ takes seconds, and an envelope
# opens for 40 minutes (work(): MAX_WAIT + 600 seconds): enough for one every 12 seconds of them. 24 characters each
BX_ENDED = 200
# one page's record: rd read (found, read, cleared), h read while the project translated with Hy4, ok / oka boxes (signs
# / sound effects among them) a person confirmed, n / a boxes billed (lettered with a translation by a run that held
# credits) and the art lettering kept among them, ds signs lettered so far, hn / ha how many of n / a were billed while
# the project translated with Hy4 (each box keeps the rate it was first billed at: after the switch to this app's model
# the Worker prices the Hy4 ones at pct.hy4 and every new one at 100), f the failed mark. Every number only rises, but
# f (a mark). Record v 2 (v 1: hn a flag = all of n / a; converted on load). Beside the numbers, a page may have `fx`:
# the added boxes (_box_key) that used its free places, at most BOX_FREE_ADD, in the order they took them; it only
# grows, and is left out while empty (a record without it, older or not: no place used). And `lx` / `lf`: the
# text boxes (_line_key) that used its confirmed places: lx the ones billed (a task that held credits counted them),
# lf the ones a task that held none lettered (a confirmed line left without a translation, typed later). Both only grow
# (a box moves from lf to lx when a later task bills it), and together never hold more than ok. lx is written at the
# page's first count under this rule, empty or not; a record without it (older) counts as the rule before until then.
# `op` (deploy/openfile.py): a page that came read with a project file, and the text boxes it came with (_line_key; empty
# when it was not finished: its boxes wait for the quote). They are in the page's room for the project's life, use none
# of its places and are never billed; the page's reading is not counted either (rd). Written at the opening; a redo of the
# page adds the lines it found, as long as they are no more text boxes than its price counted (_Bill._again).
# `rr`, on such a page only: a redo found more than that. The keys are line numbers and a new reading counts from 1 again,
# so `op` says nothing about its lines: `rr` stands in for it, as many of the lines found as the price counted (and the
# added boxes). The page is neither translated nor lettered and waits for the quote of the others. It joins `op` when a run
# lettered the page under that quote (_claim_billed), and goes when ↶ put the page back.
# `fg`, on such a page only: how many of its free places are given and not used yet (left out while 0). The file says how
# many places a page has left, and a file can be made up: so each one is given only as one of the account's pages of the
# day lettered on the service's own cost (_Bill.give; with none left the added box has its price, as the 4th of a page).
# `x`, on such a page only: how many of its n a paid edit billed (left out while 0). They are paid with their fix; the
# project's fixed setup is not due for them (the status's bx.ex; the Worker's box.js flatOf).
BX_PAGE = {"rd": 0, "h": 0, "ok": 0, "oka": 0, "n": 0, "a": 0, "ds": 0, "hn": 0, "ha": 0, "f": 0}
BOX_FREE_ADD = 3           # the free places for added boxes (➕) a page has for the project's life
BOX_FREE_BACK = 3          # how many times ↶ of a box just added gives its free place back, per page (the pricing page says it)
OWN_MAX = 5000             # the most pages a task may be given to letter on the service's own cost (`own`; as max_pages)
FX_RE = re.compile(r"[0-9a-f]{12}")   # one added box's mark in the record's fx (_box_key)
# a failure that is not this service's (the person's files or options), or that changed nothing: no page is marked
BX_NOT_OURS = ("too_many_pages", "bad_zip", "bad_pdf", "bad_picture", "too_big", "bad_files", "no_pages", "bad_options",
               "no_uploads", "bad_manifest", "bad_task", "plain_fields", "envelope_refused", "no_project",
               "quote_changed", "quote_needed", "move_letters", "undo_paused")


def _check_quote(v, keys, name="quote"):
    """A confirm's numbers: exactly `keys`, each a whole number from 0 up (TaskError "bad_task" otherwise)."""
    top = r2sync.BX_MAX * 1000
    if not isinstance(v, dict) or set(v) != set(keys) \
            or not all(isinstance(x, int) and not isinstance(x, bool) and 0 <= x <= top for x in v.values()):
        raise TaskError("bad_task", name + ": " + ", ".join(keys) + ", whole numbers")
    return {k: v[k] for k in keys}


def _check_box_task(task, action, out):
    """check_task's part for the box rule: `bx` (1 = the project is priced by its text boxes), `quote` (a confirm:
    {n, a, credits}, with a plain continue of such a project only), `auto` (the limit: {credits, read, box, art, pct},
    with a start of such a project, or a plain continue: a start that failed before a page was read, again) and `extra` (a paid edit: {n, credits}, n from 1, with an edit of such a
    project only) -> out. Pricing v2: `bx` 2 (a project priced by its pages and text boxes with a fixed setup per job:
    its further runs and fixes are counted), `again` (1: a further run, with a continue of such a project only) and
    `fix` (a fix: {p, b, credits}, with an edit or a redo of such a project only)."""
    if task.get("bx") is not None:
        if task["bx"] not in (1, 2) or isinstance(task["bx"], bool):
            raise TaskError("bad_task", "bx: 1 or 2")
        out["bx"] = task["bx"]
    if task.get("again") is not None:
        if task["again"] != 1 or isinstance(task["again"], bool) or action != "continue" or out.get("bx") != 2:
            raise TaskError("bad_task", "again: 1, with a continue of a project priced by its pages and text boxes")
        out["again"] = 1
    if task.get("fix") is not None:   # a fix: the pages and boxes it may bill and the credits the Worker held for them
        if action not in ("edit", "redo") or out.get("bx") != 2:
            raise TaskError("bad_task", "fix: with an edit or a redo of a project priced by its pages and text boxes")
        out["fix"] = _check_quote(task["fix"], ("p", "b", "credits"), "fix")
    if task.get("quote") is not None:
        if action != "continue" or "bx" not in out or any(k in out for k in ("who_n", "finish_rest", "translator")):
            raise TaskError("bad_task", "quote: with a plain continue of a project priced by its text boxes")
        out["quote"] = _check_quote(task["quote"], ("n", "a", "credits"))
    if task.get("auto") is not None:
        if action not in ("start", "continue") or "bx" not in out or any(k in out for k in ("quote", "translator", "again", "who_n", "finish_rest")):
            raise TaskError("bad_task", "auto: with a start or a plain continue of a project priced by its text boxes")
        out["auto"] = _check_auto(task["auto"])
    if task.get("extra") is not None:   # a paid edit: the boxes it adds and the credits the Worker held for them
        if action != "edit" or "bx" not in out:
            raise TaskError("bad_task", "extra: with an edit of a project priced by its text boxes")
        out["extra"] = _check_quote(task["extra"], ("n", "credits"), "extra")
        if out["extra"]["n"] < 1:
            raise TaskError("bad_task", "extra: n from 1")
    return out


# ---- the limit ("don't ask up to N credits"; CONTRACT §5.2, the Worker's src/box.js "the limit")
# The browser seals N in a start's envelope (`quote_auto`; also in that of a ▶ Continue whose start failed before a page
# was read, on a plan of more than 200 pages); the Worker holds the reading and a budget for the boxes in one
# hold and sends the budget with the project's price numbers in the clear (`auto`). At the quote point (the core's gate,
# _Bill.held) this job prices its own count with those numbers: within min(N, budget) it confirms the quote itself and
# letters in the same container, else the project rests at its quote. The sum only decides "go on or ask": the charge
# is the Worker's, from the counts, and the ledger never takes more than the hold (reading + budget <= reading + N).
QUOTE_LIMIT_MAX = 1000000   # the highest N (src/box.js QUOTE_LIMIT_MAX)
# key -> its highest value (credits: the budget is min(N, the credits left), so never above the highest N)
AUTO_KEYS = {"credits": QUOTE_LIMIT_MAX, "read": 1000, "box": 1000, "art": 100, "pct": 100}


def _check_auto(v):
    """A start's clear `auto`: exactly AUTO_KEYS, whole numbers from 0 up to each one's highest (art from 1)."""
    if not isinstance(v, dict) or set(v) != set(AUTO_KEYS) \
            or not all(isinstance(v[k], int) and not isinstance(v[k], bool) and (k == "art") <= v[k] <= top
                       for k, top in AUTO_KEYS.items()):
        raise TaskError("bad_task", "auto: " + ", ".join(AUTO_KEYS) + ", whole numbers")
    return {k: v[k] for k in AUTO_KEYS}


def _auto_price(p, rd, n, a):
    """The price of counts of a project this app translates alone under a start's clear numbers p (src/box.js
    autoPrice; deploy/worker/test/box_price_vectors.json holds the vectors both are tested against): one rounding,
    upward, over the whole sum."""
    units = p["read"] * max(0, rd) + p["box"] * (max(0, n) + (p["art"] - 1) * max(0, a))
    return -(-max(0, p["pct"] * units) // 100)


def _auto_cost(p, rd, q, qa, n=0, a=0):
    """What a confirm of q / qa boxes costs beyond the n / a billed before, with rd pages read (src/box.js autoCost)."""
    return max(0, _auto_price(p, rd, q, qa) - _auto_price(p, rd, n, a))


def _auto_of(t, fields):
    """The limit of this task: {budget, read, box, art, pct} or None. A start (or the answer to the page-language question,
    which goes on with the start's own yes, or a plain continue; its project has no `who`: work()) of a box project this app translates alone
    whose sealed N and the Worker's clear budget are both above 0: the budget is the lower of the two (the Worker may
    lower the person's N, never raise it). One without the other: no limit (the project rests at its quote)."""
    auto = t.get("auto")
    who = (t.get("options") or {}).get("who") if isinstance(t.get("options"), dict) else None
    if t.get("action") not in ("start", "continue") or not auto or who not in (None, "app"):
        return None
    budget = min(fields.get("quote_auto") or 0, auto["credits"])
    return {**{k: auto[k] for k in ("read", "box", "art", "pct")}, "budget": budget} if budget > 0 else None


def _box_pair(t, fields):
    """Before anything is fetched: a confirm's sealed numbers and the Worker's clear ones travel together (bad_task
    otherwise) and say the same n and a (quote_changed otherwise). Nothing was written."""
    if ("quote_ok" in fields) != ("quote" in t) or ("extra_ok" in fields) != ("extra" in t) \
            or ("fix_ok" in fields) != ("fix" in t) or ("open" in fields) != ("open" in t):
        raise _refusal("bad_task")
    if "quote" in t and any(fields["quote_ok"][k] != t["quote"][k] for k in ("n", "a")):
        raise _refusal("quote_changed")
    if "extra" in t and fields["extra_ok"]["n"] != t["extra"]["n"]:   # (a paid edit's boxes: the same, as a confirm's)
        raise _refusal("quote_changed")
    if "fix" in t and any(fields["fix_ok"][k] != t["fix"][k] for k in ("p", "b")):   # (a fix's numbers: the same)
        raise _refusal("quote_changed")


def _task_mark(env):
    """A short mark of one task: a digest of its envelope's sealed bytes alone, as the Worker's (blobs.js envelopeHash), so
    nothing written beside them makes it another task (no secret, no content)."""
    try:
        return hashlib.sha256(crypt.b64d(env["ct"], "ct")).hexdigest()[:24]
    except (TypeError, KeyError, crypt.CryptError):
        return ""


def _task_mark_was(env):
    """The mark of the same task as release 112 wrote it (a digest of the whole envelope): a task it was cut off in may come
    again to this one. To be taken out in the release after this one."""
    try:
        return hashlib.sha256(json.dumps(env, sort_keys=True, separators=(",", ":")).encode("utf-8")).hexdigest()[:24]
    except (TypeError, ValueError):
        return ""


def _task_of(task):
    """Whose write a status.json is, for its `task` (r2sync.check_task_of): this task's mark and when it arrived, from the
    task as it came, so that every status this task writes has it, the one of a task refused at its first check too.
    None: a task without an envelope, or one that arrives in the future (work() refuses it; its time in the status
    would make every task until then an older one)."""
    if not isinstance(task, dict):
        return None
    now = int(time.time())
    try:
        mine = r2sync.check_task_of({"task": {"m": _task_mark(task.get("envelope")), "at": task.get("arrived", now)}})["task"]
    except ValueError:
        return None
    return mine if mine["at"] <= now + crypt.TASK_SKEW else None


def _status_task(status):
    """The `task` of a status.json as it was read (None: none, or one that is not whole: an older pipeline's, the Worker's
    first one)."""
    try:
        return r2sync.check_task_of(status).get("task") if isinstance(status, dict) else None
    except ValueError:
        return None


def _outdated(mine, status0):
    """Is this task out of date, by the status.json it finds? "ended": the status is this very task's own end (it was cut
    off, failed or finished, and is delivered again: a container taken away is started again with the same task);
    "later": a task that arrived after it has written since. Such a task runs nothing and writes nothing: its credits
    were settled with its end, so whatever it lettered now nobody would have paid, and its status would stand over the
    newer task's, whose credits the Worker would give back on it. "" = it runs. (This task's own status with the open
    mark: cut off before its end, it goes on. `arrived` is compared with `arrived` only, never with `updated`, which is
    another clock's.)"""
    its = _status_task(status0)
    if mine is None or its is None:
        return ""
    if its["m"] == mine["m"]:
        return "" if status0.get("open") == 1 else "ended"
    return "later" if its["at"] > mine["at"] + LATER else ""


def _status_bx(status):
    """The box counts of a status.json as it was read ({} when it has none, or one that is not whole)."""
    if not isinstance(status, dict) or "bx" not in status:
        return {}
    out = {"bx": status["bx"]}
    try:
        r2sync.check_bx(out)
    except ValueError:
        return {}
    return out


def _art_on(cfg):
    """Does the art step try the signs / sound effects (config [features] art_plan; left out = on)?"""
    from transapp import config   # noqa: PLC0415 (the core's own reading of a switch)
    return bool(config.truthy(((cfg or {}).get("features") or {}).get("art_plan", True)))


def _file_sig(path):
    try:
        st = os.stat(path)
    except OSError:
        return None
    return st.st_size, st.st_mtime_ns


def _text_box(u, e, ed, opts, translate):
    """Is this line a text box (lettered, not kept as drawn)? The core's own rule (transapp.who.line_counts): the
    line's stored keep choice, else the one a person made for the piece (translate.chosen), else its default. Before the
    page's translation (no entry for the line yet) an unsure sound effect nobody chose for counts when sound effects are
    on: its translation decides (translate.keep_default with the answer), and a quote is never below what the run may
    letter. ed = an edit's entry for the line (its keep choice wins)."""
    if isinstance(ed.get("keep"), bool):
        return not ed["keep"]
    if "keep" in e:
        return not e["keep"]
    if translate.chosen(u) is not None:
        return not translate.chosen(u)
    if not translate.keep_default(u, opts):
        return True
    return bool(not e and u.get("kind") == "sfx" and opts.get("sfx") and u.get("low")
                and not translate.art_text.left(u, opts) and not translate.art_text.same(u, opts))


def _box_key(u):
    """An added box's mark in the record's fx: a digest of its unit id and the frame it was added with. The core gives a
    new box the next free id (the highest + 1), so after a removal an id comes back on another box; the frame is the
    box's own and never changes once it was added (transapp.jobs.addbox). The same box back (↷) has the same mark; under
    pricing v2 a new box never gets an id whose mark used a place of its page or came with a project file
    (_Bill.box_used), so a box added again at the same frame has a mark of its own. No text: an id and four numbers."""
    return hashlib.sha256(json.dumps([u.get("id"), u.get("bbox")], separators=(",", ":"), default=str)
                          .encode("utf-8")).hexdigest()[:12]


def _line_key(u):
    """A text box's key in the record's lx / lf: an added box's mark (_box_key: its id comes back on another
    box), a line the reader found by its unit id (the reader numbers a page's lines 1..k at each reading: read again,
    the same lines have the same ids, so a line billed before is lettered again within its place)."""
    return _box_key(u) if u.get("hand") else u.get("id")


LINE_ID_MAX = 1000000   # the highest unit id the record keeps (the core numbers a page's lines from 1)


def _line_keys(v, top=r2sync.BX_MAX):
    """A record's lx / lf as read: whole unit ids and added boxes' marks, each once, in their order; anything else left
    out."""
    out, seen = [], set()
    for k in v if isinstance(v, list) else ():
        if len(out) >= top:
            break
        if ((isinstance(k, int) and not isinstance(k, bool) and 0 <= k <= LINE_ID_MAX)
                or (isinstance(k, str) and FX_RE.fullmatch(k))) and k not in seen:
            out.append(k)
            seen.add(k)
    return out


def _box_page(root, job, page, art_on, edits=None):
    """One page's text boxes as its files are now -> {"read", "tr", "drawn", "of", "typed", "hand", "signs", "lettered", "slet",
    "art", "hlet", "hk", "hu", "hl", "bk", "bu", "bl", "ak", "au"}. of = its text boxes (_text_box: a line with a source text or a
    translation - the letterer letters a line with a translation, with or without a source, that is not kept),
    typed = those of them 🈂 translates nothing for (no original text, translate.asked; as stored, whatever `edits` says);
    hand = the boxes a person added (➕) among them; signs = those outside every balloon that the art step tries;
    lettered = boxes with a translation on a page whose lettered picture is there; hlet = the added boxes among them;
    slet = the signs among them; art = lettered signs whose art lettering was kept for the text they have now. hk / hu =
    the added boxes' marks (_box_key) and unit ids, in the order they were added (their ids), hl = the marks of the
    lettered ones. bk / bu = every text box's key (_line_key) and unit id, bl = the keys of the lettered ones; ak / au =
    the same of every line, text box or not (a kept line). read = found, read and cleared; laid = found, cleared or not;
    tr = the page has its lines file.
    `edits` = an edit's `units`: the count as that edit would leave it (its keep choices, corrected source texts and
    typed translations laid over the stored ones). Counts only: no text leaves this function."""
    from transapp import translate   # noqa: PLC0415 (the core's own rules for a line)
    lay = _read_json(os.path.join(root, "layout", page + ".json"))
    trf = _read_json(os.path.join(root, "trans", page + ".json"))
    out = {"read": isinstance(lay, dict) and os.path.isfile(os.path.join(root, "clean", page + ".png")),
           "laid": isinstance(lay, dict), "tr": isinstance(trf, dict), "drawn": os.path.isfile(os.path.join(root, "out", page + ".png")),
           "of": 0, "un": 0, "typed": 0, "hand": 0, "signs": 0, "lettered": 0, "slet": 0, "art": 0, "hlet": 0, "hk": [], "hu": [], "hl": [],
           "bk": [], "bu": [], "bl": [], "ak": [], "au": []}
    if not isinstance(lay, dict):
        return out
    hands = []   # (id, mark, lettered) of the added text boxes
    units = trf.get("units") if isinstance(trf, dict) and isinstance(trf.get("units"), dict) else {}
    opts = job.get("options") if isinstance(job, dict) and isinstance(job.get("options"), dict) else {}
    over = {str(u.get("id")): u for u in edits or [] if isinstance(u, dict)}
    for u in lay.get("units") or []:
        if not isinstance(u, dict):
            continue
        e = units.get(str(u.get("id")))
        e = e if isinstance(e, dict) else {}
        ed = over.get(str(u.get("id"))) or {}
        # (a line of a multi-page edit / a lettering task - `many` - is skipped by the core while its `was` is not the
        # stored text, a text change ("text") also while the line waits for the translator: edit_many /
        # letter_write._skip_why. A skipped line stays as it is, with every field)
        typed = translate.tr_of(e)
        if ed.get("many") and (e.get("redo") and ed["many"] != "line"
                               or ed.get("was") is not None and ed["was"] != translate.strip_tag(typed)):
            ed = {}
        if ed.get("remove") is True:   # (➖ an added box the edit takes away)
            continue
        uid = u.get("id")
        uid = uid if isinstance(uid, int) and not isinstance(uid, bool) else None
        key = _line_key(u) if uid is not None else None
        if key is not None:   # (every line, kept or not: a kept line may hold a place it used)
            out["ak"].append(key)
            out["au"].append(uid)
        # (the core's units edit stores str(tr or ""); the letterer letters a line whose text is not blank: X1)
        if "tr" in ed:
            typed = str(ed["tr"] or "")
        if not (ed["src"] if isinstance(ed.get("src"), str) else u.get("src")) and not translate.strip_tag(typed).strip():
            continue
        if not _text_box(u, e, ed, opts, translate):
            continue
        sign = bool(art_on and u.get("bubble") is None and u.get("bbox") and not u.get("hand"))
        out["of"] += 1
        # (un: those of them whose translation is still to decide, _text_box)
        out["un"] += bool(not e and not isinstance(ed.get("keep"), bool) and translate.keep_default(u, opts))
        out["typed"] += not translate.asked(u, opts.get("src"))
        out["hand"] += bool(u.get("hand"))
        out["signs"] += sign
        tr = translate.tr_of(e)
        done = out["drawn"] and bool(translate.strip_tag(tr).strip())
        if u.get("hand"):
            hands.append((uid or 0, _box_key(u), done))
        if key is not None:
            out["bk"].append(key)
            out["bu"].append(uid)
        if not done:
            continue
        if key is not None:
            out["bl"].append(key)
        out["lettered"] += 1
        out["hlet"] += bool(u.get("hand"))
        if sign:
            out["slet"] += 1
            a = e.get("art")
            if isinstance(a, dict) and a.get("got") == "look" and a.get("for") == tr:
                out["art"] += 1
    hands.sort(key=lambda h: h[0])
    out["hk"], out["hu"], out["hl"] = [h[1] for h in hands], [h[0] for h in hands], [h[1] for h in hands if h[2]]
    return out


def _places(r, fx=()):
    """The free places for added boxes page record r has left (fx: those used): BOX_FREE_ADD less the used ones; on a page
    that came read with a project file only those given (`fg`, _Bill.give)."""
    n = max(0, BOX_FREE_ADD - len(fx))
    return min(n, r.get("fg", 0)) if "op" in r else n


def _free(c, fx=(), more=0, r=BX_PAGE):
    """The free part of a page's room (c: _box_page's counts; fx: the page's record fx, the added boxes that used its
    free places; more: boxes an edit adds; r: the page's record): its added text boxes that hold a place (a mark in fx)
    and the others, as many as places are left (_places). A place used stays used: a box that went keeps it. Counts
    without marks (made-up ones) hold no place."""
    held = sum(1 for k in c.get("hk", ()) if k in fx)
    return held + min(c.get("hand", 0) - held + more, _places(r, fx))


def _placed(r):
    """The text boxes that used page record r's confirmed places: lx (billed) and lf (lettered by a task that
    held no credits: a confirmed line lettered later by a free edit). A set of _line_key keys."""
    return set(r.get("lx") or ()) | set(r.get("lf") or ())


def _came(r):
    """The text boxes page record r holds because they came with the project file (`op`; while the page waits for a quote
    after a redo that found more, `rr`: _Bill._again)."""
    return r["rr"] if "rr" in r else r.get("op") or ()


def _in_room(r):
    """The text boxes page record r holds whatever its places: those that used one (_placed) and those that came with the
    project file (_came). A set of _line_key keys."""
    return _placed(r) | set(_came(r))


def _room_of(r, c, fx=(), more=0):
    """Page record r's room for its counts c (_box_page; more: boxes an edit adds): its boxes that hold a used place
    (a lettered box's place stays used when it goes: ➖, kept as drawn), the confirmed places not used yet (ok less the
    used ones) and the free part (_free). A record without lx / lf (none used yet, or one from before this rule): ok and
    the free part."""
    mine = _in_room(r)
    held = sum(1 for k in c.get("bk", ()) if k in mine)
    return held + max(0, r["ok"] - len(_placed(r))) + _free(c, fx, more, r)


def _need(r, c, fx=()):
    """The ok that holds every text box of counts c on page record r (a confirm): the places used and one for each box
    beyond its room's held and free parts."""
    mine = _in_room(r)
    held = sum(1 for k in c.get("bk", ()) if k in mine)
    return len(_placed(r)) + max(0, c["of"] - _free(c, fx, r=r) - held)


class _Bill:
    """The box rule's side of one task: the sealed per-page record (bill.json) and everything made from it."""

    def __init__(self, run, cfg, t):
        self.run, self.cfg = run, cfg
        self.action = t.get("action")
        # a paid edit: the boxes it holds credits for (check_task: an edit with `extra`; 0 = none)
        self.extra = (t.get("extra") or {}).get("n", 0) if self.action == "edit" else 0
        # pricing v2 (bx 2): a fix's clear numbers {p, b, credits} (an edit / a redo; None = none), a further run (a
        # continue with `again`); fixing = the fix gate's own count, {"pages": {page: boxes}, "letter": bool}
        self.v2 = t.get("bx") == 2
        self.fix = t.get("fix") if self.action in ("edit", "redo") else None
        self.again = bool(t.get("again")) and self.action == "continue"
        self.fixing = None
        # ↶ ↷ the plan of a history task (work(): _box_swap, this job's own history and files): {"pages", "letter",
        # "boxes"} (letter: the pages lettered on the service's own cost), or None
        self.swap = None
        # the free group (fix_gate: ↶ ↷, "Undo this change", ➖ on added boxes alone; a project file opened): never a
        # price, whatever was sent.
        # own: the pages it may letter on the service's own cost (own_gate; the Worker names none = 0); own_took: those
        # counted for this task; began: the core was asked to change something (work())
        self.free, self.own, self.own_took, self.began = t.get("open") == 1, t.get("own") or 0, 0, False
        # own_by: the pages are this task's until then (left out: as long as it may wait for a card)
        self.own_by = t.get("own_by") or t.get("arrived", int(time.time())) + MAX_WAIT
        self.did = False        # it ended with an error after it had changed or lettered something, maybe (own_back)
        # a project file's page an added box of this edit needs a free place on (_room_gate); gave: {page: places} given
        self.place, self.gave = None, {}
        # only such a task moves the counts behind the price
        self.credit = self.action in ("start", "continue") or self.extra > 0 or self.fix is not None
        # first: the reading only, no text box yet (a start; 🈯 the answer it waited for, which holds what a start holds)
        self.first = self.action == "start" or bool(t.get("lang"))
        self.letters = not self.first and self.action == "continue"   # a continue holds credits for boxes (a paid edit, once taken)
        self.paid = None        # the paid edit taken (edit_gate): {page, base: its n before, more: the boxes it may bill}
        self.took = None        # what a paid edit raised, as it was: (page, ok, conf); settled at close (_settle_took)
        self.mark = _task_mark(t.get("envelope"))
        self.mark_was = _task_mark_was(t.get("envelope")) if self.mark else ""
        self.rec = {"v": 2, "pages": {}, "conf": "", "ended": []}
        self.stored_rec = copy.deepcopy(self.rec)   # the record as the store has it (the status's totals come from it)
        self.loaded = False     # the record is the project's (read after the pull, or a new project's)
        self.mine = set()       # the pages this task read itself
        self.twice = False      # this very task ended before (seen_before): it runs nothing and counts nothing
        self.hy4 = False        # the project translates with Hy4 now (read with the pages, now())
        self.art = None         # the art step's switch, read once
        self.dirty = False
        self.cache = {}         # page -> (its files' sizes and times, its counts)
        self.auto = None        # the limit of a start or a plain continue (_auto_of): {budget, read, box, art, pct}, set by work()
        self.auto_tried = False   # the quote point was asked for the limit (once per task)
        self.by_limit = False   # ... and this task confirmed the quote by it

    # -------------------------------------------------- the record
    def load(self, new=False):
        """The record as the pulled project has it (new: a project that starts now; one without a record, or with one
        that is not whole: empty, so nothing of it is confirmed)."""
        self.loaded = True
        v = None if new else _read_json(os.path.join(self.run.root, BILL))
        if isinstance(v, dict) and v.get("v") in (1, 2) and isinstance(v.get("pages"), dict):
            ok = lambda x: isinstance(x, int) and not isinstance(x, bool) and 0 <= x <= r2sync.BX_MAX   # noqa: E731
            pages = {p: {k: r[k] if ok(r.get(k)) else 0 for k in BX_PAGE}
                     for p, r in v["pages"].items() if isinstance(p, str) and PAGE_RE.fullmatch(p) and isinstance(r, dict)}
            for p, r in pages.items():
                if v["v"] == 1:   # (hn was a flag: every billed box and art of the page was Hy4's)
                    r["hn"], r["ha"] = (r["n"], r["a"]) if r["hn"] else (0, 0)
                r["hn"] = min(r["hn"], r["n"])
                r["ha"] = min(r["ha"], r["a"], r["hn"])
                fx = v["pages"][p].get("fx")
                keep = []
                for k in fx if isinstance(fx, list) else ():
                    if isinstance(k, str) and FX_RE.fullmatch(k) and k not in keep and len(keep) < BOX_FREE_ADD:
                        keep.append(k)
                if keep:
                    r["fx"] = keep
                fb = v["pages"][p].get("fb")   # (D3: how many free places ↶ gave back; left out while 0)
                if ok(fb) and fb:
                    r["fb"] = min(fb, BOX_FREE_BACK)
                # (lx kept even when empty: the page was counted under the place rule; lf left out while empty)
                if isinstance(v["pages"][p].get("lx"), list):
                    r["lx"] = _line_keys(v["pages"][p]["lx"])
                lf = [k for k in _line_keys(v["pages"][p].get("lf")) if k not in (r.get("lx") or ())]
                if lf:
                    r["lf"] = lf
                if isinstance(v["pages"][p].get("op"), list):   # (kept even when empty: the page came read)
                    r["op"] = _line_keys(v["pages"][p]["op"])
                    if ok(v["pages"][p].get("fg")) and v["pages"][p]["fg"]:
                        r["fg"] = min(v["pages"][p]["fg"], BOX_FREE_ADD)
                    if ok(v["pages"][p].get("x")) and v["pages"][p]["x"]:
                        r["x"] = min(v["pages"][p]["x"], r["n"])
                    for k in ("rr", "rp"):
                        if isinstance(v["pages"][p].get(k), list):
                            r[k] = _line_keys(v["pages"][p][k])
            ended = v.get("ended") if isinstance(v.get("ended"), list) else []
            self.rec = {"v": 2, "pages": pages, "conf": v["conf"] if isinstance(v.get("conf"), str) else "",
                        "ended": [m for m in ended if isinstance(m, str)][-BX_ENDED:]}
            fx = v.get("fix")   # (pricing v2: the further runs and fixes counted; kept only when whole)
            if isinstance(fx, dict) and set(fx) == set(r2sync.BX_FIX_KEYS) and all(ok(fx[k]) for k in r2sync.BX_FIX_KEYS):
                self.rec["fix"] = {k: fx[k] for k in r2sync.BX_FIX_KEYS}
            if ok(v.get("own")) and v["own"]:   # (the pages lettered on the service's own cost: own_gate)
                self.rec["own"] = v["own"]
                if isinstance(v.get("owm"), str):   # (... and the task that counted last)
                    self.rec["owm"] = v["owm"]
        self.stored_rec = copy.deepcopy(self.rec)
        self.first_rec = copy.deepcopy(self.rec)   # (as this task found it: _free_wall)
        for p, r in self.rec["pages"].items():
            # (a redo that failed on our side after its mark went: the project is as it was before, picture and all)
            if "rr" in r and os.path.isfile(os.path.join(self.run.root, "out", p + ".png")):
                del r["rr"]
                self.dirty = True

    def save(self, push=False):
        """The record into the project folder when it changed (written whole, then put in place); push: sent now."""
        path = os.path.join(self.run.root, BILL)
        if self.dirty:
            with open(path + ".tmp", "w", encoding="utf-8") as f:
                json.dump(self.rec, f, sort_keys=True, separators=(",", ":"))
            os.replace(path + ".tmp", path)
            self.dirty = False
        if push and os.path.isfile(path):
            self.run.push([BILL])
            self.stored_rec = copy.deepcopy(self.rec)

    def push_record(self):
        """The record to the store when its file is not what the store has (the end of a task). -> sent now?"""
        with self.run.lock:
            self.save()
            path = os.path.join(self.run.root, BILL)
            if not os.path.isfile(path) or self.run.stored(BILL):
                return False
            self.save(push=True)
            return True

    def page(self, p):
        return self.rec["pages"].setdefault(p, dict(BX_PAGE))

    def of_page(self, p):
        return self.rec["pages"].get(p) or BX_PAGE

    def fx(self, p, rec=None):
        """The added boxes that used page p's free places (the record's fx; rec: another record of the project)."""
        return ((rec or self.rec)["pages"].get(p) or {}).get("fx") or ()

    def box_used(self, p):
        """Pricing v2, ➕: the marks of the boxes that used one of page p's places (fx, and lx / lf: a confirmed place, a
        paid box's), read once for the core's addbox (headless.Session.keep_box_undo -> Jobs._box_fresh), which gives
        the new box an id whose mark is none of them: a box ↶ took away and added again with the same frame takes a
        place of its own (a free one while one is left, else the paid edit); only ↷ of its own step brings that box, and
        its place, back. The boxes that came with a project file are named too (op, and rr / rp of a page done again), those
        of its undo steps among them: such a box added again here is a new one, never one that came. -> (n, taken): n = how many
        marks (the core's bound: n marks name at most n ids for one frame), taken(unit id, frame) -> bool, one set lookup
        each."""
        r = self.of_page(p)
        marks = set(self.fx(p)) | _placed(r) | {k for x in ("op", "rr", "rp") for k in r.get(x) or ()}
        return len(marks), (lambda uid, bbox: _box_key({"id": uid, "bbox": bbox}) in marks)

    def claim(self, now=None, lettered=True):
        """The added boxes lettered now take their pages' free places, on every page whose lettered picture, as it is
        now, is in the store (a picture never sent was never seen: its boxes take none). Asked by every task, a free
        one too: after the pull (a task cut off before its record went) and at its end (close, sent). In the record
        (fx) for the project's life: the first ones lettered, in the order they were added, while places are left. The
        same box back (its mark) holds its own place. A claim never changes a room as the files are now (a box moves
        from the places left to the places held); it keeps a place used when its box goes. lettered: the other
        lettered boxes take the confirmed places too (_claim_placed; a task that holds credits asks it after its own
        count)."""
        now = self.now() if now is None else now
        for p, c in now.items():
            fx = list(self.fx(p))
            r = self.of_page(p)
            placed = _in_room(r)   # (a box in a confirmed place, or that came with the file, takes no free one)
            new = [k for k in c.get("hl", ()) if k not in fx and k not in placed][:_places(r, fx)]
            if new and self.run.stored("out/" + p + ".png"):
                self.page(p)["fx"] = fx + new
                if "op" in r:
                    self._given(p, -len(new))
                self.dirty = True
            if lettered:
                self._claim_placed(p, c)

    def _claim_placed(self, p, c):
        """The other lettered boxes of page p (c: its counts now) take its confirmed places not used yet (lf), on a page
        whose lettered picture, as it is now, is in the store: a place is used once its box was lettered, by
        any task. A task that holds credits bills its own (_count, first): what it leaves here was lettered without a
        hold (a confirmed line left without a translation, typed by a free edit; a task cut off before its record went)
        and is billed by a later task that holds credits and letters it (q counts it). The places they use stay used
        when they go, so a keep / un-keep swap never letters more boxes than were confirmed. A claim never changes a room
        as the files are now (a box moves from the places not used to the places held)."""
        r = self.of_page(p)
        placed = _placed(r)
        fx = [*(r.get("fx") or ()), *_came(r)]
        new = [k for k in c.get("bl", ()) if k not in placed and k not in fx][:max(0, r["ok"] - len(placed))]
        if new and self.run.stored("out/" + p + ".png"):
            self.page(p)["lf"] = list(r.get("lf") or ()) + new
            self.dirty = True

    # -------------------------------------------------- a project file's pages: free places are given, one by one
    def _given(self, p, n):
        r = self.page(p)
        left = r.pop("fg", 0) + n
        if left > 0:
            r["fg"] = left

    def give(self, p, n=1):
        """`n` of the free places of page p, which came read with a project file, for added boxes (an edit's ➕; at the
        opening the added boxes of an unfinished page, which its run letters): one of the pages this task may have
        lettered on the service's own cost (`own`), counted here. -> given? (none left, or their time is over, `own_by`:
        False, nothing given)"""
        if n < 1 or self.own_took >= self.own or time.time() >= self.own_by:
            return False
        self._given(p, n)
        self.gave[p] = n
        self.own_took += 1
        self.rec["own"] = min(self.rec.get("own", 0) + 1, r2sync.BX_MAX)
        self.dirty = True
        return True

    # -------------------------------------------------- the project as its files are now
    def now(self, edits=None):
        """Every page of the project now: {page: _box_page's counts + "hidden"} (edits = {page: an edit's units})."""
        root = self.run.root
        sd = os.path.join(root, "src") if root else ""
        if not sd or not os.path.isdir(sd):
            return {}
        job = _read_json(os.path.join(root, "job.json"))
        job = job if isinstance(job, dict) else {}
        hidden = _hidden_in(job)
        self.hy4 = _translator_of(job) == "hy4"
        if self.art is None:
            self.art = _art_on(self.cfg)
        okey = json.dumps(job.get("options"), sort_keys=True, default=str)
        out = {}
        for n in sorted(os.listdir(sd)):
            if not n.lower().endswith(PAGE_EXT):
                continue
            p = os.path.splitext(n)[0]
            ed = (edits or {}).get(p)
            sig = (okey, _file_sig(os.path.join(root, "layout", p + ".json")), _file_sig(os.path.join(root, "trans", p + ".json")),
                   os.path.isfile(os.path.join(root, "clean", p + ".png")), os.path.isfile(os.path.join(root, "out", p + ".png")))
            hit = self.cache.get(p)
            if ed is None and hit is not None and hit[0] == sig:
                c = hit[1]
            else:
                c = _box_page(root, job, p, self.art, ed)
                if ed is None:
                    self.cache[p] = (sig, c)
            out[p] = {**c, "hidden": p in hidden}
        return out

    def room(self, p, c):
        """The text boxes page p (c: its counts now) may have and be translated and lettered: what a person confirmed
        for it (a paid edit raised it; a place used by a lettered box stays used when that box goes: _room_of) and the
        boxes added to it that have a free place (_free)."""
        return _room_of(self.of_page(p), c, self.fx(p))

    def limit(self, p, c):
        """The text boxes page p may have and still be translated and lettered by this task: its room (a start never
        letters a page with text boxes, but by its limit: its credits are for the reading)."""
        return 0 if self.first and not self.letters else self.room(p, c)

    def drop_over(self, pages=None, now=None):
        """A read page whose text boxes are beyond its room has no lettered picture that may stay: every
        lettering is gated (held, edit_gate), so such a picture was lettered before lines written after it - a paid
        edit whose picture's put failed (_kept_done keeps the lines it sent), a container killed between the lines' put
        and the picture's put, a history step back to such lines. Its picture and fit report go, as drop_stale and
        Jobs._page_failed do (push_end deletes them in the store): it is never billed from that picture (_count), and
        the confirm that holds its boxes letters it again. Asked by a confirm once taken (before its boxes are held),
        by held() for the pages it holds, and at the task's end (_box_rest). pages: only those (None = every page).
        -> the pages."""
        root = self.run.root
        if not root:
            return []
        now = self.now() if now is None else now
        out = []
        for p, c in sorted(now.items()):
            if (pages is not None and p not in pages) or not c["read"] or c["of"] <= self.room(p, c) \
                    or not os.path.isfile(os.path.join(root, "out", p + ".png")):
                continue
            for f in ("out/" + p + ".png", "out/" + p + "_fit.json"):
                try:
                    os.remove(os.path.join(root, f))
                except OSError:
                    pass
            self.cache.pop(p, None)
            out.append(p)
        return out

    def held(self, jid, pages):
        """The gate, asked by the core in every run (transapp.jobs._held_back, once the reading is final): the pages
        with more text boxes than limit() allows. They are neither translated nor lettered in this run; one beyond its
        room loses its picture (drop_over). A start with a limit weighs its quote here first (_by_limit)."""
        with self.run.lock:
            now = self.now()
            if self.auto is not None and not self.by_limit:   # (a plain continue letters what was confirmed before in any case)
                self._by_limit(now, pages)
            self._again(now)
            held = {p for p in pages if p in now and now[p]["of"] > self.limit(p, now[p])}
            if self.drop_over(held, now):
                now = self.now()
            return held

    def _again(self, now):
        """🈂 / 🔎 of a page that came finished with a project file (`op`), once its lines are there: its price counted the
        text boxes it had (fix_gate), so as many are its own afterwards, whatever their numbers. With more the page is
        held (`rr`) and its quote asks for the others, as on any page: what the file says of the text boxes of older
        steps is only the file's word, and their line numbers are not these lines. The sound effects whose translation
        decides (`un`) count once it did: the run asks again at its end, before a picture is sent."""
        for p, n in self.fixing["pages"].items() if self.fixing and self.action == "redo" else ():
            c, r = now.get(p), self.of_page(p)
            if c is None or not r.get("op") or "rr" in r:
                continue
            if r.pop("rp", None) is not None:   # (of a state that ↷ led to: the redo ended that way)
                self.dirty = True
            # (an added box is known by its mark, whatever the reading; the page's room without any line that came)
            mine = [k for k in r["op"] if isinstance(k, str)]
            room = _room_of({**r, "op": mine}, c, self.fx(p))
            if c["of"] - c["un"] > max(n, room):
                placed = _placed(r)
                r["rr"] = mine + [k for k in c["bk"] if isinstance(k, int) and k not in placed][:max(0, n - room)]
                self.dirty = True
                self.save(push=True)   # (before the page's new lines go)
                continue
            new = [k for k in c["bk"] if isinstance(k, int) and k not in r["op"]]
            if new:
                r["op"] = r["op"] + new
                self.dirty = True

    def _by_limit(self, now, pages=()):
        """The limit at the quote point (a start's, once the reading is final): the quote the project would rest at,
        priced with the start's clear numbers, beyond what the project was billed before. Within the budget it is
        confirmed here as a person's confirm is (every box of the read, shown pages; the record to the store at once)
        and this task letters on in the same run; else nothing changes and the project rests at its quote. This very
        task confirmed it before (its container was cut off, the task delivered again): it letters on. Asked once: the
        run's `pages` are read by then, and count as read also when they are not cleared yet (hosted, the first erase
        runs beside the translation, after this question: transapp.jobs._erase_beside). Never at the run's end, which
        letters nothing any more: a quote confirmed there would leave a project "done" with bare pages."""
        if self._confirmed():
            self.letters = self.by_limit = True
            return
        if self.auto_tried:
            return
        self.auto_tried = True
        now = {p: {**c, "read": c["read"] or (p in pages and c["laid"])} for p, c in now.items()}
        if not self.unconfirmed(now):
            return
        t = self.totals(now)
        rd = len({p for p, c in now.items() if c["read"]} | {p for p, r in self.rec["pages"].items() if r["rd"]})
        cost = _auto_cost(self.auto, rd, t["q"]["app"], t["qa"]["app"], t["n"]["app"], t["a"]["app"])
        if cost > self.auto["budget"]:
            return
        self.drop_over(now=now)   # (a page lettered before lines written after it: lettered again)
        for p, c in now.items():
            if c["read"] and not c["hidden"]:
                r = self.page(p)
                r["ok"], r["oka"] = max(r["ok"], _need(r, c, self.fx(p))), max(r["oka"], c["signs"])
        self.rec["conf"] = self.mark
        self.dirty = True
        self.save(push=True)
        self.letters = self.by_limit = True

    def unconfirmed(self, now=None):
        """How many read, shown pages have text boxes no confirmed quote holds: the project then rests at a quote."""
        now = self.now() if now is None else now
        return sum(1 for p, c in now.items() if c["read"] and not c["hidden"] and c["of"] > self.room(p, c))

    def totals(self, now=None, rec=None):
        """The clear `bx`: sums of the record (pages deleted since stay in them), and q / qa = what a confirm now leads
        to: the boxes billed so far and every box of a read, shown page that is not billed yet (a page counted under the
        place rule: its text boxes beyond the free part that are not in its lx; one counted before: beyond its n) (qa:
        the art kept so far and the signs not lettered yet among those). rec: another record of the project (the one
        the store has)."""
        now = self.now() if now is None else now
        rec = self.rec if rec is None else rec
        t = {"v": 1, "rd": dict.fromkeys(r2sync.BILL_KEYS, 0), "q": dict.fromkeys(r2sync.BILL_KEYS, 0),
             "qa": dict.fromkeys(r2sync.BILL_KEYS, 0), "ok": dict.fromkeys(WHO_KINDS, 0), "oka": dict.fromkeys(WHO_KINDS, 0),
             "n": dict.fromkeys(WHO_KINDS, 0), "a": dict.fromkeys(WHO_KINDS, 0), "rf": 0,
             "hy4": dict.fromkeys(r2sync.BX_HY4_KEYS, 0)}
        for r in rec["pages"].values():
            t["rd"]["app"] += r["rd"]
            for k in ("ok", "oka", "n", "a"):
                t[k]["app"] += r[k]
            failed = 1 if r["f"] and r["rd"] else 0
            t["rf"] += failed
            if r["h"]:
                t["hy4"]["rd"] += r["rd"]
                t["hy4"]["rf"] += failed
            t["hy4"]["n"] += r["hn"]
            t["hy4"]["a"] += r["ha"]
        q, qa = t["n"]["app"], t["a"]["app"]
        for p, c in now.items():
            r = rec["pages"].get(p) or BX_PAGE
            fr = _free(c, self.fx(p, rec), r=r)
            lx = set(r.get("lx") or ()) | set(_came(r)) if "lx" in r else None   # (none of `op` is ever billed)
            have = r["n"] if lx is None else sum(1 for k in c.get("bk", ()) if k in lx)
            if c["read"] and not c["hidden"] and c["of"] - fr > have:   # (its free boxes are never billed)
                q += c["of"] - fr - have
                qa += max(0, c["signs"] - r["ds"])
        t["q"]["app"], t["qa"]["app"] = q, min(qa, q)
        if "fix" in rec:   # (pricing v2: once a further run or a fix was counted)
            t["fix"] = dict(rec["fix"])
        if self.v2:   # (always told, 0 too: the Worker takes a status without it for all it had given)
            t["own"] = rec.get("own", 0)
        came = sum(1 for p in now if "op" in (rec["pages"].get(p) or ()))
        if came:   # (the pages here that came read with a project file: the Worker holds no reading for them)
            t["op"] = came
        ex = sum(min(r.get("x", 0), r["n"]) for r in rec["pages"].values())
        if ex:   # (the boxes of n that paid edits billed on such pages: the project's setup is not due for them)
            t["ex"] = ex
        return t

    def numbers(self, detail):
        """Each page of the sealed detail gets `bx` = {ok, hand, of, fu, fh, lu, lh}: its boxes confirmed as the store's
        record has them (a paid edit's raise shows once its count reached the store), its added boxes and its text boxes
        as the task's files are now (_box_page), its free places used as the store's record has them (fu,
        0..BOX_FREE_ADD), the unit ids of its added boxes that hold one (fh), its confirmed places used (lu: lx and lf)
        and the unit ids of its lines that hold one (lh: a text box or a line kept since). The page prices a paid edit
        from them (edit_gate's n: the room is the lines of lh that are text boxes after the edit + max(0, ok - lu) +
        the free part, min(hand + added, BOX_FREE_ADD - fu + the boxes of fh it keeps)), the Worker's view `extra`. On a
        page that came read with a project file also `op`, its free places given and not used yet (fg): only those are left
        there, and one more for a new box unless the view says `own0` (none of the day's pages left).
        Counts only. A page this task cannot count (the record not read yet, a page not in the task's folder) keeps the
        numbers the detail had. It runs now() from the progress thread without run.lock: now() writes only `cache` /
        `hy4` entries, which every caller computes alike from the same files (take the lock here if that ever changes)."""
        if not self.loaded or not isinstance(detail, dict):
            return detail
        try:
            now = self.now()
        except (OSError, ValueError):   # (a page file half-written by the worker: the next detail has them)
            return detail
        for p in detail.get("pages") or []:
            c = now.get(p.get("name")) if isinstance(p, dict) and isinstance(p.get("name"), str) else None
            if c is not None:
                fx = self.fx(p["name"], self.stored_rec)
                r = self.stored_rec["pages"].get(p["name"]) or BX_PAGE
                placed, mine = _placed(r), _in_room(r)
                p["bx"] = {"ok": r["ok"], "hand": c["hand"], "of": c["of"],
                           "fu": len(fx), "fh": [u for u, k in zip(c.get("hu", ()), c.get("hk", ())) if k in fx],
                           "lu": len(placed), "lh": [u for u, k in zip(c.get("au", ()), c.get("ak", ())) if k in mine],
                           **({"op": r.get("fg", 0)} if "op" in r else {})}
        return detail

    def rest(self, state, note_code, old):
        """The clear state and note code of a status.json: a project at rest ("done" / "awaiting") with text boxes no
        confirmed quote holds rests "awaiting" with note code "quote", whatever else its files say. old: the status as
        it was before this task (a task that changed nothing): the answer its own state and note give."""
        if old is not None:
            waits = old.get("state") == AWAITING and old.get("note_code") == QUOTE_NOTE
            return (AWAITING, QUOTE_NOTE) if waits and state in REST_OK else (state, note_code)
        if state in REST_OK and self.loaded and self.run.root and self.unconfirmed():
            return AWAITING, QUOTE_NOTE
        return state, note_code

    # -------------------------------------------------- a confirm
    def seen_before(self):
        """Did this very task end before (a second delivery), one with a price or a free one? Such a task runs nothing and
        leaves the record as it is (its credits were settled with its first end; a ↶ run again would take back the step
        before the one it was sent for)."""
        self.twice = any(m and m in self.rec["ended"] for m in (self.mark, self.mark_was))
        return self.twice

    def ended_before(self):
        """seen_before, asked of the stored record before the project is fetched and before the task's first write (only
        where the status is another task's of the same moments, _outdated: LATER)."""
        try:
            rec = self.run.cs.read_sealed_json(BILL)
        except Exception:   # noqa: BLE001 (none yet, or not to be read: seen_before asks again after the fetch)
            return False
        ended = rec.get("ended") if isinstance(rec, dict) else None
        return isinstance(ended, list) and any(m and m in ended for m in (self.mark, self.mark_was))

    def _confirmed(self):
        """Did this very task take its confirm, its limit or its paid edit before (its container was cut off, the task
        delivered again)?"""
        return bool(self.rec["conf"]) and self.rec["conf"] in (self.mark, self.mark_was)

    def _ended(self):
        """The task's mark into the record: it has ended (seen_before)."""
        if self.mark and self.mark not in self.rec["ended"]:
            self.rec["ended"] = (self.rec["ended"] + [self.mark])[-BX_ENDED:]
            self.dirty = True

    def failed_end(self):
        """An edit / a redo that failed after it had begun, its project as it was before it (_kept_done): it has ended too.
        Its mark goes into the record as the store has it, with nothing else this task counted in memory."""
        if not self.did or not self.loaded or self.twice:
            return
        with self.run.lock:
            self.rec = copy.deepcopy(self.stored_rec)
            self._ended()
            self.save(push=True)

    def confirm(self, quote, status0):
        """A confirm, after the pull and before the core is called. The project must wait for a quote and the confirm's
        numbers must be this job's own count now; else quote_changed, nothing changed. Taken: every box of the read,
        shown pages is confirmed (what was confirmed before stays), and the record goes to the store at once. This very
        confirm taken before (its container was cut off, the task delivered again): the run goes on, nothing is
        confirmed a second time."""
        with self.run.lock:
            if self._confirmed():
                return
            now = self.now()
            waits = isinstance(status0, dict) and status0.get("state") == AWAITING and status0.get("note_code") == QUOTE_NOTE
            mine = self.totals(now)
            if not waits or (mine["q"]["app"], mine["qa"]["app"]) != (quote["n"], quote["a"]):
                raise _refusal("quote_changed")
            # (a page lettered before lines written after it - its boxes beyond its room - is lettered again, never
            # billed from its old picture)
            self.drop_over(now=now)
            for p, c in now.items():
                if c["read"] and not c["hidden"]:
                    r = self.page(p)
                    r["ok"], r["oka"] = max(r["ok"], _need(r, c, self.fx(p))), max(r["oka"], c["signs"])
            self.rec["conf"] = self.mark
            self.dirty = True
            self.save(push=True)

    # -------------------------------------------------- an edit, a redo
    def edit_gate(self, action, fields, light=False):
        """An edit / a redo, after the pull and before the core is called (quote_needed, nothing changed): a page that
        was read but not translated yet waits for its quote (only a page action, a history step, the style note and a
        second reading touch it); and an edit must not give a page more text boxes than its room (room(): a kept line
        set to be lettered, a line given a source text or a translation, an added box; an added box is free while the
        page has a free place for it: _free), but as the paid edit: one page of a one-page edit (its line edits or its added box) whose
        text boxes are all within its room now; the task's `extra` n (sealed and clear, _box_pair) must be what the edit
        adds beyond the room as the edit leaves it (quote_changed otherwise; quote_needed without it). Its ok grows by n
        and this task letters and bills them.
        What it raises stays in memory: the record goes to the store with the page's count (sent) or at the task's end
        (close, which settles the room taken: _settle_took); a task that ends without close leaves the store's record as
        it was. A paid edit whose page's count reached the store before its container was cut off (the record has its
        mark) goes on as it is, and bills nothing more: its first try's count is in that record (the mark goes to the
        store only with the count, _count / sent, or at close).
        Pricing v2 (bx 2): then the fix gate (fix_gate), with the room gate's view of the pages (the edit's counts, the
        paid boxes per page), and the free group's own (own_gate). light: the class that letters nothing (_light_move)."""
        if self.twice or action in ("start", "continue"):
            return
        unbox = _unbox_only(fields) if self.v2 and action == "edit" else None
        self.free = self.v2 and ("history" in fields or "back" in fields or unbox is not None)
        try:
            seen = self._room_gate(action, fields)
            if self.v2:
                self.fix_gate(action, fields, *(seen or (None, None)))
        except TaskError as e:
            # (never a price for the free group: what would need one is not possible right now, nothing changed)
            if self.free and e.code in ("quote_needed", "quote_changed"):
                raise _refusal("undo_paused") from None
            raise
        if self.free and not light and "back" not in fields:   # (`back`: back_gate asks, once the step is found)
            swap = self.swap if "history" in fields else None
            self.own_gate(len(unbox) if unbox else len(swap["letter"]) if isinstance(swap, dict) else 1)
        elif self.place is not None:   # (counted and told before the core is called, as own_gate does)
            with self.run.lock:
                if not self.give(self.place):   # (their time ran out just now: the box has its price, nothing changed)
                    raise _refusal("quote_needed")
                self.save(push=True)
            self.run.write_status("lettering", running=True)

    back_step = None   # "Undo this change": the step it takes back (back_gate)

    def back_gate(self, sess, job, fields):
        """☑ "Undo this change" of a marked line (`back`) is free only back to what the page's own history holds: the values
        sent are those the line had before one of the page's steps (the core's line_back). -> the line to write, with the
        history's own values (what was sent only says which change is meant). None there: no_undo, nothing changed, never
        a price."""
        fn = getattr(sess, "line_back", None)
        r = fn(job, fields["page"], fields["units"][0]) if self.v2 and callable(fn) else None
        if not r:
            raise _refusal("no_undo")
        self.back_step = r["step"]
        self.own_gate(1)
        return r["unit"]

    def own_gate(self, n):
        """The free group letters on the service's own cost where no saved page puts the page back: `n` pages in this task,
        the first time for a step like any other. The Worker took `own` pages from the account's day for it: more than
        that is not lettered (undo_paused, nothing changed), and none once their time is over (`own_by`: a task no
        container took up in time; the Worker gives its pages to the next one). Counted before the first page is lettered: into the
        record's `own` (a total for the project's life), the record to the store, then the status that tells it; so no
        end of this task, a container cut off included, letters a page the Worker does not see. The same task delivered
        again after such a cut (`owm`, its mark) is not counted a second time. A failure here refuses the task before the
        core is called (own_back)."""
        if not n:
            return
        if n > self.own or time.time() >= self.own_by:
            raise _refusal("undo_paused")
        if not self.mark or self.rec.get("owm") != self.mark:
            with self.run.lock:
                self.own_took = n
                self.rec["own"] = min(self.rec.get("own", 0) + n, r2sync.BX_MAX)
                self.rec["owm"] = self.mark
                self.dirty = True
                self.save(push=True)
        self.run.write_status("lettering", running=True)

    def own_back(self, unchanged=False):
        """A task that ends with an error gives its count back only when it lettered nothing for sure: the core was not
        called yet, or it refused (`unchanged`) with the project's files as they were pulled. Any other failure keeps it,
        and the task's mark with it (`did`: failed_end)."""
        self.did = self.began and not (unchanged and self.run.untouched())
        if not self.own_took or self.did:
            return
        with self.run.lock:
            left = self.rec.get("own", 0) - self.own_took
            self.own_took = 0
            for p, n in self.gave.items():
                self._given(p, -n)
            self.gave = {}
            self.rec.pop("own", None)
            self.rec.pop("owm", None)
            if left > 0:
                self.rec["own"] = left
            self.dirty = True
            self.save(push=True)

    def place_back(self, before, back):
        """D3, after a ↶ / ↷ of a step that added a box (`before`: now() as it was before the move; the plan's `boxes`: its
        pages). ↶: a box that is gone now and held one of the page's free places gives it back, at most BOX_FREE_BACK
        times a page. ↷ of the same step takes the place again and the giving back with it, so going back and forth uses
        none up. No other way to lose a box gives its place back.
        A page that came read with a project file and waits for a quote again (↷ of a 🈂 / 🔎 that found more, or one the file
        brought): only the text boxes its price counted stay its own, `rr`, kept as `rp` while ↶ has the finished page back;
        none that is known of: none."""
        now = self.now()
        for p in (self.swap or {}).get("pages") or []:
            if "op" not in self.of_page(p) or p not in now:
                continue
            r, drawn = self.page(p), now[p]["drawn"]
            if drawn and "rr" in r:
                r["rp"] = r.pop("rr")
            elif not drawn and "rr" not in r:
                if "rp" not in r and r.get("fx"):   # (the file's: its finished page's places stay used, no box of this one holds one)
                    r["op"] = [*r["op"], *(k for k in r["fx"] if k not in r["op"])]   # (they came with it: ↶ finds them again)
                    r["fx"] = [secrets.token_hex(6) for _ in r["fx"]]
                r["rr"] = r.pop("rp", [])
            else:
                continue
            self.dirty = True
        for p in (self.swap or {}).get("boxes") or []:
            was, are = set((before.get(p) or {}).get("hk", ())), set((now.get(p) or {}).get("hk", ()))
            r = self.page(p)
            fx, fb = list(r.get("fx") or ()), r.get("fb", 0)
            for k in sorted(was - are if back else are - was):
                if back and k in fx and fb < BOX_FREE_BACK:
                    fx.remove(k)
                    fb += 1
                elif not back and k not in fx and k not in _in_room(r) and fb > 0 and len(fx) < BOX_FREE_ADD:
                    fx.append(k)
                    fb -= 1
                else:
                    continue
                self.dirty = True
            for name, v in (("fx", fx), ("fb", fb)):
                if v:
                    r[name] = v
                else:
                    r.pop(name, None)

    def taken(self, fields, h):
        """This very edit, delivered again after its container was cut off between its last file and its record (_taken):
        nothing runs, and its record is made from the files (h: the project's histories). A paid box keeps the place and
        the price the person agreed to (_room_gate, then close: its page counts as made by this task). A fix beside it or
        alone is not billed: which pages it lettered is not known any more. ↶ / ↷ of an added box: its free place goes back,
        or is taken again (place_back)."""
        now, p = self.now(), fields.get("page")
        o = min(self.extra, now[p]["of"] - self.room(p, now[p])) if self.extra and p in now else 0
        if o > 0:
            r = self.page(p)
            self.took = (p, r["ok"], self.rec["conf"])
            r["ok"] += o
            self.rec["conf"] = self.mark
            self.paid, self.letters = {"page": p, "base": r["n"], "more": o}, True
            self.run.whole = self.dirty = True
        if "history" in fields:
            back = fields["history"] == "undo"
            before = _boxes_before(h, [q for q in now if h.stamped(q, self.mark)], back)
            self.swap = {"boxes": list(before)}
            self.place_back(before, back)

    def _free_wall(self):
        """The last lock, before the record is sent: a task of the free group, and any task that holds no credits, leaves every
        number the credits are counted from as it found them (the pages' counts, the fixes). A difference is put back and
        told in the log."""
        if self.credit and not self.free:
            return
        moved = False
        for p in list(self.rec["pages"]):
            r, was = self.rec["pages"][p], self.first_rec["pages"].get(p) or BX_PAGE
            for k in BX_PAGE:
                if r[k] != was[k]:
                    r[k], moved = was[k], True
        if self.rec.get("fix") != self.first_rec.get("fix"):
            moved = True
            self.rec.pop("fix", None)
            if "fix" in self.first_rec:
                self.rec["fix"] = dict(self.first_rec["fix"])
        if moved:
            self.dirty = True
            self.run.say("alarm: a free task would have changed what is charged; put back")

    def _room_gate(self, action, fields):
        """edit_gate's room part (its docstring). -> (the pages as the edit leaves them, {page: boxes it bills beyond the
        room}) when it counted them, else None."""
        if any(k in fields for k in ("page_action", "history", "style_note")):
            return None
        if self.extra and self._confirmed():
            p = fields.get("page")
            self.paid = {"page": p, "base": (self.rec["pages"].get(p) or {}).get("n", 0), "more": 0}
            self.letters = True
            return None, {p: self.extra}
        if action == "redo" and fields.get("what") == "read":
            return None
        units, many = None, False
        if action == "edit" and isinstance(fields.get("units"), list) and fields.get("page"):
            units = {fields["page"]: fields["units"]}
        elif action == "edit" and isinstance(fields.get("edits") or fields.get("letter"), list):
            # (🔍 📛 a multi-page edit's / 🤖 a lettering task's lines with a translation: one typed on a line with no
            # source text gives its page a text box, as on a one-page edit; an "edit"'s lines with every field they
            # carry, `many` "line" where the line has more than its text: _box_page)
            many = True
            if fields.get("what") == "edit" and fields.get("edits"):
                units = {e["page"]: [{**u, "many": "text" if set(u) <= set(MANY_TEXT) else "line"} for u in e["units"]]
                         for e in fields["edits"]}
            else:
                units = {e["page"]: [{"id": u["id"], "tr": u["tr"], "was": u.get("was"), "many": "text"}
                                     for u in e.get("units", e.get("lines")) or [] if "tr" in u]
                         for e in fields.get("edits") or fields.get("letter")}
        now = self.now()
        after = self.now(units) if units else now
        more = 1 if "addbox" in fields else 0
        over = {}
        for p in _named_pages(fields) or []:
            c = now.get(p)
            if action == "redo" and c is not None and c["hidden"]:   # (a redo leaves a hidden page as it is)
                continue
            # (not the project's page, or never read: the core's own refusal. A page with its reading but without its
            # cleared picture - a delete cut off after its first write - is capped all the same: the core clears it
            # again and would otherwise take the edit.)
            if c is None or not (c["read"] or os.path.isfile(os.path.join(self.run.root, "layout", p + ".json"))):
                continue
            if not c["tr"]:
                raise _refusal("quote_needed")
            # (a page with boxes beyond its room already waits for a quote, whatever the edit adds: those are confirmed
            # first. Its picture, if any, was lettered before lines written after it, and a free edit or a redo would
            # letter them unbilled)
            if c["of"] > self.room(p, c):
                raise _refusal("quote_needed")
            a = c if many and c["hidden"] else after[p]   # (a multi-page edit leaves a hidden page as it is)
            # (the room as the edit leaves it: a lettered box it takes away or keeps as drawn keeps its place used, so
            # a keep / un-keep swap in one edit is a new box)
            r, fx = self.of_page(p), self.fx(p)
            o = a["of"] + more - _room_of(r, a, fx, more)
            if o > 0 and more and "op" in r and self.own > 0 and time.time() < self.own_by and BOX_FREE_ADD - len(fx) > _places(r, fx):
                # (a project file's page with a place left: given as one of the day's pages, edit_gate; with none of
                # those left the box has its price, before anything is done, as one beyond the page's places)
                self.place = p
                o -= 1
            if o > 0:
                # (a hidden page is billed nothing: shown again, it waits for its quote)
                if c["hidden"] or len(over) or action != "edit" or not fields.get("page") \
                        or not ("units" in fields or "addbox" in fields):
                    raise _refusal("quote_needed")
                over[p] = o
        if not over:
            if self.extra:   # the page priced boxes this edit does not add
                raise _refusal("quote_changed")
            return after, {}
        (p, o), = over.items()
        if self.extra != o:
            raise _refusal("quote_changed" if self.extra else "quote_needed")
        r = self.page(p)
        self.took = (p, r["ok"], self.rec["conf"])
        r["ok"] += o
        self.rec["conf"] = self.mark
        self.paid, self.letters = {"page": p, "base": r["n"], "more": o}, True
        self.dirty = True   # (not saved here: see above)
        return after, over

    def fix_gate(self, action, fields, after=None, over=None):
        """Pricing v2: a fix (an edit / a redo that letters pages already lettered: new wording, a new translation, a
        redo, an added box beyond the page's free places, the many-page edit; the lettering task, which is a
        further run whatever pages it letters), after the room gate and before the core is called. Its own count: the
        named pages lettered before (the lettered picture in the store, or the record counted the page once:
        lettered_once, so a picture missing from the store is still priced; a many-page edit and a redo leave a hidden
        page as it is, the core refuses a redo of hidden pages only), each with its text boxes as the edit leaves them
        (an added box counted; a redo: as they are now, a new translation only those it translates) less the boxes the
        paid edit bills beside it (over). The task
        must carry `fix` (and the sealed fix_ok, _box_pair) with at least those numbers: none, quote_needed; lower, quote_changed (nothing changed: the Worker gives the hold back). A page
        action and the style note are free (a fix with them: bad_task); so is an added box with a free place (a fix
        with it: quote_changed, the page priced a box that is free), and the free group, whatever it letters: ↶ / ↷,
        "Undo this change" and ➖ on added boxes alone (a fix sent with one, by an older page, bills nothing: its hold
        comes back whole). A task that letters no page lettered
        before (and is no lettering task) needs no fix; one sent all the same bills nothing. Counted at close
        (_fix_count), where a page whose picture came out as it was counts nothing: `spare` = how many such pages this
        task may have, the ones the Worker took from the account's day for it (`own`, while they are its own: own_gate).
        None where the model was asked for something (a redo, a line translated again, an added box): that was done."""
        if any(k in fields for k in ("page_action", "style_note")):
            if self.fix is not None:
                raise _refusal("bad_task")
            return
        if self.free:   # (a move the history refuses: its own code)
            self.fixing = None
            if "history" in fields and isinstance(self.swap, dict) and "refused" in self.swap:
                raise _refusal(self.swap["refused"])
            return
        if "addbox" in fields and not over:
            if self.fix is not None:
                raise _refusal("quote_changed")
            return
        now = self.now()
        after = after or now
        as_now = action == "redo"
        anew = as_now and fields.get("what") == "translate"   # (🈂: a box with no original text is not translated)
        many = "edits" in fields or as_now
        more = 1 if "addbox" in fields else 0
        named = _named_pages(fields) or []
        pages = {}
        for p in named:
            c = now.get(p)
            if c is None or (many and c["hidden"]):
                continue
            if not (c["drawn"] and self.run.stored("out/" + p + ".png")) and not self.lettered_once(p):
                continue
            a = c if as_now else after.get(p, c)
            pages[p] = max(0, a["of"] - (a["typed"] if anew else 0) + more - (over or {}).get(p, 0))
        letter = "letter" in fields
        if not pages and not letter:
            return
        if self.fix is None:
            raise _refusal("quote_needed")
        if self.fix["p"] < len(pages) or self.fix["b"] < sum(pages.values()):
            raise _refusal("quote_changed")
        asked = as_now or "addbox" in fields or any(isinstance(u, dict) and u.get("retranslate")
                                                    for x in fields.get("edits") or [fields] for u in x.get("units") or [])
        spare = 0 if asked or time.time() >= self.own_by else max(0, self.own - self.own_took)
        self.fixing = {"pages": pages, "letter": letter, "named": list(named), "spare": spare,
                       "lines": {p: self._lines_set(p) for p in pages} if spare else {}}

    def _lines_set(self, p):
        """What a picture that comes out the same can hide on page p, by the page's own files: a line another one covers
        changes no picture when it is changed, and a free step ("Undo this change" of the line above it, ➖) would show it
        later. -> ({line: its words, whether its original is kept, its own lettering without its time and offset, whether that
        is still made for the very text the line has (line_looks.state: another text of the same words is not enough), and by
        the report whether it is lettered, and in the look planned for an earlier text (`made`)} of every line, wherever it
        stands; {line: its letters' size, lines, font, direction and place, as the report has them} of the lines that lie over
        one another)."""
        from transapp import line_looks, translate   # noqa: PLC0415 (a line's words as the page shows them, without a label tag)
        tr, fit = (_read_json(os.path.join(self.run.root, *f)) for f in (("trans", p + ".json"), ("out", p + "_fit.json")))
        units, fit = tr.get("units") if isinstance(tr, dict) else None, fit if isinstance(fit, dict) else {}
        words, says = lambda t: translate.strip_tag(str(t or "")), {}   # noqa: E731
        for k, e in units.items() if isinstance(units, dict) else ():
            if isinstance(e, dict):
                look = e["look"] if isinstance(e.get("look"), dict) else None
                own = look and {**{x: v for x, v in look.items() if x not in ("t", "off")}, "for": words(look.get("for"))}
                text, f = words(translate.tr_of(e)), fit.get(k)
                says[k] = (text, e.get("keep"), own, line_looks.state(e), text and isinstance(f, dict) and ("made" in f, ))
                if not any(says[k]):   # (an edit that names a line without an entry leaves an empty one)
                    del says[k]
        at = {k: f["area"] for k, f in fit.items() if isinstance(f, dict) and _is_box(f.get("area"))}
        return says, {k: [fit[k].get(x) for x in ("size", "lines", "font", "dir", "area")] for k, m in at.items()
                      if any(n != k and m[0] < o[2] and o[0] < m[2] and m[1] < o[3] and o[1] < m[3] for n, o in at.items())}

    def lettered_once(self, p):
        """Pricing v2: was page p lettered and counted before, by the record (a run that held credits counted it: lx,
        written at its first count, empty or not; a record from before the place rule: boxes or signs billed)? A
        page's picture can be missing from the store while the page was lettered (a push stopped after the old picture
        went and before the new one, a lost object): such a page is still lettered before, so its fix is priced first
        and never lettered free (fix_gate)."""
        r = self.of_page(p)
        return "lx" in r or r["n"] > 0 or r["ds"] > 0

    def _add_fix(self, r, p, b):
        """Pricing v2: a further run or a fix into the record's totals (`fix`; the status's bx.fix)."""
        f = self.rec.setdefault("fix", dict.fromkeys(r2sync.BX_FIX_KEYS, 0))
        for k, v in (("r", r), ("p", p), ("b", b)):
            f[k] = min(f[k] + max(0, v), r2sync.BX_MAX)
        self.dirty = True

    def _fix_count(self, state):
        """Pricing v2, at close: a fix that did not fail counts once (the task's mark goes into `ended` with it): one
        fixed setup, the pages of its own count whose lettered picture this task made and the store holds (made_here)
        and their boxes, each at most the numbers the person agreed to (fix). A lettering task counts its setup once
        it lettered any page. Nothing lettered (refused, failed, stopped before a page): nothing, the hold comes back.
        A page whose picture came out byte for byte as this task found it (came_same), with nothing changed that it could
        hide (_lines_set), is no fix: it was lettered on the service's own cost and is counted there (`own`), as many as
        the task may have (`spare`: fix_gate); every page the same: nothing, no setup either."""
        fx = self.fixing
        if fx is None or self.fix is None or state == "failed":
            return
        made = [p for p in fx["pages"] if self.run.made_here("out/" + p + ".png")]
        same = [p for p in made if self.run.came_same("out/" + p + ".png") and self._lines_set(p) == fx["lines"].get(p)][:fx["spare"]]
        if same:
            made = [p for p in made if p not in same]
            self.own_took += len(same)
            self.rec["own"] = min(self.rec.get("own", 0) + len(same), r2sync.BX_MAX)
            self.dirty = True
        if not made and not (fx["letter"] and any(self.run.made_here("out/" + p + ".png") for p in fx["named"] if p not in same)):
            return
        self._add_fix(1, min(len(made), self.fix["p"]), min(sum(fx["pages"][p] for p in made), self.fix["b"]))

    def _settle_took(self):
        """The end of a paid edit (close, after its page was counted, however it ended): it keeps only the room of the
        boxes it billed (a box it did not letter - a failure, a stop, an empty translation - waits for a quote: room
        is never given without its boxes billed)."""
        p, ok, conf = self.took
        self.took = None
        r = self.page(p)
        billed = r["n"] - self.paid["base"]
        if billed < self.extra:
            r["ok"] = max(ok, r["ok"] - (self.extra - billed))
            if billed <= 0:
                self.rec["conf"] = conf
            self.dirty = True

    # -------------------------------------------------- the counts a task that holds credits moves
    def _count(self, p, c):
        """One lettered, shown page into the record (a continue, a paid edit): high-water marks, never above what was
        confirmed; a sign lettered before keeps its billing (art grows only by signs lettered for the first time).
        Only a page whose lettered picture, as it is now, is in the store: a picture a push did not send is not billed.
        The free added boxes are the lettered ones that hold a free place (claim, asked first: the first ones lettered):
        a free box never stands in for a box that is not lettered, nor a box that went for one that is here (counts
        without marks, made-up ones: up to BOX_FREE_ADD of `hlet`, without it every added box taken as lettered).
        A paid edit counts its own page only, and only once this task lettered that page again and the store holds
        that picture (made_here: the pulled picture holds none of its boxes, so a task cut before is billed nothing), at most the boxes
        it held credits for (a second delivery: none more), and no art lettering (flat)."""
        if not self.letters or not c["drawn"] or c["hidden"] or not self.run.stored("out/" + p + ".png"):
            return
        if self.paid is not None and (p != self.paid["page"] or not self.run.made_here("out/" + p + ".png")):
            return
        r = self.page(p)
        if "bl" in c:
            n = self._claim_billed(r, c)
        else:   # (made-up counts without keys: the rule before the places)
            if "hl" in c:
                fx = r.get("fx") or ()
                fl = sum(1 for k in c["hl"] if k in fx)
            else:
                fl = min(BOX_FREE_ADD, c.get("hlet", c.get("hand", 0)))
            n = min(c["lettered"] - fl, r["ok"])
            if self.paid is not None:
                n = min(n, self.paid["base"] + self.paid["more"])
        if n > r["n"]:
            if self.hy4:   # (billed now under Hy4: counted at its rate; the boxes billed before keep theirs)
                r["hn"] += n - r["n"]
            if self.paid is not None and "op" in r:   # (a paid edit of a page that came read)
                r["x"] = r.get("x", 0) + n - r["n"]
            r["n"] = n
        if self.paid is None:
            fresh = max(0, c["slet"] - r["ds"])
            a = min(max(r["a"], min(c["art"], r["a"] + fresh)), max(r["a"], min(r["oka"], r["n"])))
            if self.hy4:
                r["ha"] += a - r["a"]
            r["a"] = a
        r["ds"] = max(r["ds"], c["slet"])
        r["f"] = 0
        self.dirty = True

    def _claim_billed(self, r, c):
        """_count's part for a page with keys (c: _box_page's counts; r: its record): its lettered boxes that hold no
        free place and are not billed yet take its confirmed places (lx), one billed box each (a place is used
        once its box was lettered, so a box that goes keeps its place and a new one needs a new place). A box a free
        task lettered in a place before (lf) is billed now by a continue (the confirm counted it: totals), never by a
        paid edit, which bills the boxes it adds and at most the ones it held credits for. A page counted for the first
        time under this rule (no lx: a record from before, or a page not counted yet) takes every lettered box into lx
        and keeps the n it had: n = the most of the two. -> the page's n."""
        fx = {*(r.get("fx") or ()), *_came(r)}   # (a box that came with the project file: never billed)
        first = "lx" not in r
        lx, lf = list(r.get("lx") or ()), list(r.get("lf") or ())
        paid = self.paid
        cap = None if paid is None or first else paid["base"] + paid["more"] - r["n"]
        new = 0
        for k in c["bl"]:
            if k in fx or k in lx:
                continue
            if cap is not None and new >= cap:
                break
            if k in lf:
                if paid is not None and not first:
                    continue
                lf.remove(k)
            elif len(lx) + len(lf) >= r["ok"]:
                continue
            lx.append(k)
            new += 1
        r["lx"] = lx
        if "rr" in r:   # (lettered under its quote: of the lines here those are the page's own, the others were billed)
            mine = r.pop("rr")
            r["op"] = mine + [k for k in r["op"] if k not in mine and k not in c["bk"]]
        if lf:
            r["lf"] = lf
        else:
            r.pop("lf", None)
        if not first:
            return min(r["n"] + new, r["ok"])
        n = max(r["n"], min(len(lx), r["ok"]))
        return min(n, paid["base"] + paid["more"]) if paid is not None else n

    def sent(self, rels):
        """A progress write sent these lettered pages (out/<page>.png): a task that holds credits counts them now, and
        the record goes to the store before the status that tells its totals (the totals never run ahead of the
        store: a page is counted once its lettered picture was sent)."""
        if not self.letters or not self.loaded or not rels or self.twice:
            return
        with self.run.lock:
            now = self.now()
            self.claim(now, lettered=False)   # (its own lettered boxes are billed by _count, not taken as lf)
            for rel in rels:
                p = os.path.splitext(rel.rsplit("/", 1)[-1])[0]
                if p in now:
                    self._count(p, now[p])
            self.save(push=True)

    def close(self, state, code=""):
        """The end of a task, once its last files went to the store (push_end) or failed to
        (_fail), before the record is sent: the pages read are counted (rd; the ones this task read itself are
        `mine`), the lettered ones the store has counted (_count), the failed mark set or cleared, and the task's mark
        kept (a second delivery runs nothing). A run that failed on our side marks the shown pages it left unfinished
        (no lettered picture in the store): read by this very run, or confirmed and not lettered.
        A paid edit: its page only (no reading, no mark), and the room it took is settled (_settle_took). A fix (pricing
        v2): what it lettered again, once (_fix_count). A further run: its fixed setup once it lettered a page.
        Any other task (free: an edit, a redo) only lets the boxes it lettered take their places (claim; every task
        does that first; one that holds credits after its own count) and leaves its mark. state / code: how the task
        ended."""
        if not self.loaded or not self.run.root or self.twice:
            return
        with self.run.lock:
            now = self.now()
            self.claim(now, lettered=not self.credit)
            if not self.credit:
                self._free_wall()
                self._ended()
                self.save()
                return
            if self.action in ("edit", "redo"):   # (a paid edit, a fix: pricing v2)
                if self.paid is not None and self.paid["page"] in now:
                    self._count(self.paid["page"], now[self.paid["page"]])
                if self.took is not None:
                    self._settle_took()
                self._fix_count(state)
                self.claim(now)   # (what it lettered and did not bill: the places it used)
                self._free_wall()
                self._ended()
                self.save()
                return
            for p, c in now.items():
                if c["read"] and not self.of_page(p)["rd"] and "op" not in self.of_page(p):   # (op: it came read)
                    r = self.page(p)
                    r["rd"], r["h"] = 1, int(self.hy4)
                    self.mine.add(p)
                    self.dirty = True
                self._count(p, c)
            shown = [p for p, c in now.items() if not c["hidden"]]
            if state in REST_OK or state == "stopped":
                for p in shown:   # ended by itself, or a person's stop: no shown page stays marked
                    if self.of_page(p)["f"]:
                        self.page(p)["f"] = 0
                        self.dirty = True
            elif state == "failed" and code not in BX_NOT_OURS:
                for p in shown:   # failed on our side: the pages it left unfinished
                    c, r = now[p], self.of_page(p)
                    finished = c["drawn"] and self.run.present("out/" + p + ".png")
                    if r["rd"] and not r["f"] and not finished and (p in self.mine or 1 <= c["of"] <= _room_of(r, c, r.get("fx") or ())):
                        self.page(p)["f"] = 1
                        self.dirty = True
            # pricing v2: a further run pays the fix's fixed setup once it lettered a page (however it ended); one that
            # lettered none gives it back
            if self.again and any(c["drawn"] and self.run.made_here("out/" + p + ".png") for p, c in now.items()):
                self._add_fix(1, 0, 0)
            self.claim(now)   # (what it lettered and did not bill: the places it used)
            if self.free:   # (a project file opened)
                self._free_wall()
            self._ended()
            self.save()


def _box_rest(sess, job, run, out):
    """After the core's call: the sealed job.json rests as the box rule says. A page beyond its room loses its picture
    (_Bill.drop_over). A project at rest with text boxes no confirmed quote holds is "awaiting" (`held` = how many pages
    wait); one whose last such page went (hidden, deleted) is "done" again, or waits on as the core's own counts say.
    -> the core's answer, with the state it now has."""
    box = run.box
    if box is not None and box.loaded and not box.twice and run.root:
        with run.lock:   # (a page beyond its room keeps no picture: a history step, a page shown again)
            box.drop_over()
    if box is None or not hasattr(sess, "jobs") or not isinstance(out, dict) or out.get("state") not in REST_OK:
        return out
    local = _read_json(os.path.join(run.root, "job.json"))
    if not isinstance(local, dict) or local.get("state") not in REST_OK:
        return out
    n = box.unconfirmed()
    if n and (local.get("state") != AWAITING or local.get("held") != n):
        return {**out, **sess.jobs._set(job, state=AWAITING, held=n)}
    if not n and local.get("held"):
        return {**out, **sess.jobs._set(job, state=AWAITING if local.get("awaiting") else "done", held=None)}
    return out


class _Run:
    """The store side of one opened task: what was pulled (base), what was sent, the status.json revision."""

    def __init__(self, cs, job, build, status0, say, task=None):
        self.cs, self.job, self.build, self.say = cs, job, build, say
        self.task = task         # {"m", "at"}: in every status.json this task writes (_task_of)
        s0 = status0 if isinstance(status0, dict) else {}
        self.rev = s0.get("rev") if isinstance(s0.get("rev"), int) and s0.get("rev") >= 0 else 0
        self.old = {k: s0.get(k) for k in ("n_pages", "n_done") if isinstance(s0.get(k), int) and s0.get(k) >= 0}
        self.old_who = _status_who(s0)   # 🤖 / ✍ the who numbers the status had ({} = none)
        self.old_tr = _status_tr(s0)     # the Hy4 count the status had ({} = none)
        self.old_bx = _status_bx(s0)     # the box counts the status had ({} = none; the box rule)
        self.s0 = s0
        self.box = None          # the box rule's side of this task (_Bill; None = not a task of a box project)
        self.root = None
        self.job0 = None         # job.json as pulled (an edit / redo of a finished project puts it back when it fails)
        self.details = 0         # detail.enc objects this task wrote
        self.old_detail = None   # the store's detail.enc, opened once the project key is there (seen_detail)
        # the last detail.enc this task wrote tells the store's files as they are (a refused ↶ / ↷'s fresh detail:
        # _kept_done does not put the old one back over it)
        self.detail_as_is = False
        self.base = {}     # rel -> (size, mtime_ns, sha256) as pulled
        self.standins = {}   # rel -> the store's sealed size, of each picture the pull left as an empty stand-in
        self.heavy = {}    # rel -> the listing's entry, of each picture the pull saw (fetch)
        self.sent = {}     # rel -> (size, mtime_ns) as sealed and sent by this task
        self.gone = set()  # rels of the pull this task removed from the store
        self.lock = threading.RLock()
        self.last_active = None   # (state, note code) of the last status.json this task wrote with an active state
        self.ended = False        # the task's end is written (write_status: no live write follows it)
        self.status_lock = threading.Lock()
        self.status_ok = None     # when the store took the last status.json (this container's own clock) ...
        self.last_status = None   # ... and the last one written (sign)
        self.over = False         # the store has the task's end
        # long runs (deploy/longrun.py), all None / False / 0 where the deploy has none (begin_long)
        self.long = self.saver = self.starts = None
        self.strips = None        # a start's or a ▶ Continue's: how a cut strip gets into the store (longrun.Saver.strip)
        self.full = self.was_large = False   # a start or a ▶ Continue; more than long.small pages, once seen
        self.held_for = 0                    # the pages a start holds credits for
        self.mtimes = {}          # rel -> the version the page shows, of each lettered picture (pull, fetch)
        self.whole = False        # the pulled pictures are this very task's own, from its first try (_Bill.taken)

    # -------------------------------------------------- long runs (deploy/longrun.py)
    def begin_long(self, long, task, own):
        """This task may be one of a long run. own: its own status is still open (cut off, and started again)."""
        self.long, action = long, task.get("action")
        self.full = action in ("start", "continue")
        self.held_for = task["max_pages"] if action == "start" and type(task.get("max_pages")) is int else 0
        if self.full:
            self.saver, self.starts = longrun.Saver(self, long), longrun.Starts(long, self.s0, own)
        self.cs.lease = self.leased

    def pages_here(self):
        return _src_pages(self.root) if self.root else 0

    def large(self):
        """Has the project more than long.small pages (or had, before a strip was put back to be cut again)?"""
        if self.long is not None and not self.was_large:
            self.was_large = max(self.pages_here(), self.old.get("n_pages", 0)) > self.long.small
        return self.was_large

    def long_run(self):
        """Is this a long run: a start or a ▶ Continue of a large project? Of a start whose files are not opened or whose
        strip is not cut yet: may it become one, by the pages it holds credits for?"""
        return self.full and (self.large() or self.long is not None and self.held_for > self.long.small and self._uncounted())

    def _uncounted(self):
        """Are the project's pages not known yet: nothing opened, or a strip that is still to be cut?"""
        if not self.pages_here():
            return True
        job = _read_json(os.path.join(self.root, "job.json"))
        return isinstance(job, dict) and (job.get("options") or {}).get("strip") is True and not job.get("strip_cut")

    def leased(self):
        """May this task still write? A large project's not once the store has taken no status of it for long.lease seconds:
        the Worker is about to settle it, and a newer task may follow."""
        return self.status_ok is None or time.monotonic() - self.status_ok < self.long.lease or not self.large()

    def goes_on(self, got=0):
        """Refuse the start of a long run that comes once too often and finds nothing new (longrun.Starts; got = how far
        the project in the store is)."""
        if self.starts is not None and not self.starts.found(got) and self.long_run():
            raise TaskError("no_news", "started again and again, and nothing new in the store")

    def sign(self):
        """The last status.json again, with the time it is now: a sign of life beside whatever the task is doing (it waits
        for no push: the status lock only)."""
        with self.status_lock:
            if self.ended or self.last_status is None:
                return
            obj = dict(self.last_status, updated=round(time.time(), 3))
            if "again" in obj:
                obj["again"] = dict(self.starts.now)
            self.cs.write_status(obj)
            self.last_status, self.status_ok = obj, time.monotonic()

    def stored(self, rel):
        """Is the file's present content in the store (sent by this task as it is now, or unchanged since the pull)?"""
        try:
            st = os.stat(os.path.join(self.root, rel))
        except (OSError, TypeError):
            return False
        sig = (st.st_size, st.st_mtime_ns)
        if self.sent.get(rel) == sig:
            return True
        if self.was_large and rel in self.sent:
            return False   # (a long run saves a page more than once: the store has the last one, not the pulled one)
        return rel in self.base and rel not in self.gone and not r2sync.changed(self.root, rel, sig, self.base)

    def present(self, rel):
        """Does the store hold the file in some version (sent by this task, or pulled and not removed)?"""
        return rel in self.sent or (rel in self.base and rel not in self.gone)

    def lines_unsent(self, p):
        """Has page p lines (trans / layout) that differ from what the store holds: written here and not sent, or
        removed here while the store still has them? (_Progress.flush)"""
        return any(not self.stored(rel) and (os.path.isfile(os.path.join(self.root, rel)) or self.present(rel))
                   for rel in (f"trans/{p}.json", f"layout/{p}.json"))

    def doomed(self, p):
        """Is page p's lettered picture in the store one it loses before the page is lettered again: p's lines are
        unsent (lines_unsent) and the store does not hold this task's picture as it is now? The end push takes such a
        picture away before the lines (old_pictures_first), a failed run too (drop_stale), so a status that counted it
        (a progress write, then a stop) would tell of a finished page the store no longer has (counts)."""
        rel = f"out/{p}.png"
        try:
            st = os.stat(os.path.join(self.root, rel))
        except OSError:
            return False
        return self.sent.get(rel) != (st.st_size, st.st_mtime_ns) and self.lines_unsent(p)

    def as_stored(self, detail):
        """A detail this task seals names a page's lettered picture only as the store holds it (detail_of): `done` once
        the store has a picture of the page that it keeps (present and not doomed, as counts() counts it), and `v` =
        the version the store holds (the one this task sent last, else the pulled one, whose time the pull set to the
        version the page had). The folder alone is not the store: the live progress lists the pictures, sends them,
        then reads the folder for the detail, and a picture a second letterer finished in between was named done
        before it was sent (the page asked for it mid-run, the store answered 404, an error toast). A picture
        lettered again and not sent yet (its lines go first, or it is still being written) was named at its new time
        beside the store's old one, which the page then kept as the new version. -> detail (changed in place)."""
        if not isinstance(detail, dict):
            return detail
        from transapp.jobs import pic_v   # noqa: PLC0415 (the core, imported where the job runs)
        with self.lock:
            for p in detail.get("pages") or []:
                if not isinstance(p, dict) or not p.get("done") or not isinstance(p.get("name"), str):
                    continue
                rel = "out/" + p["name"] + ".png"
                held = self.sent.get(rel)
                if held is None and rel in self.base and rel not in self.gone:
                    held = self.base[rel][:2]
                if held is None or self.doomed(p["name"]):
                    p["done"], p["v"] = False, 0
                else:
                    p["v"] = pic_v(held[1])
        return detail

    def made_here(self, rel):
        """Did this task write the file after the pull, and does the store hold it as it is now (sent by this task, or
        the same bytes as the pulled version: a page lettered again to the same picture is not sent again)? (`whole`: its
        first try did, before its container was cut off.)"""
        if self.whole and self.stored(rel):
            return True
        try:
            st = os.stat(os.path.join(self.root, rel))
        except (OSError, TypeError):
            return False
        sig = (st.st_size, st.st_mtime_ns)
        if self.sent.get(rel) == sig:
            return True
        b = self.base.get(rel)
        return b is not None and (b[0], b[1]) != sig and rel not in self.gone \
            and not r2sync.changed(self.root, rel, sig, self.base)

    def came_same(self, rel):
        """Did this task write the file again with the very bytes it had when the task began (`base`: hashed as this task
        opened it, before the core was called)? Not known (`whole`, a file this task sent): no."""
        return not self.whole and rel in self.base and rel not in self.sent and self.made_here(rel)

    def drop_stale(self):
        """A task that failed or was cut off after it wrote a page's lines but before that page's new lettered picture
        (a container cut at the re-lettering): the store must not get the new lines beside the old picture,
        which shows none of what changed (▶ Continue would take the page as lettered and never draw it, and the box
        rule would count its boxes from it). As the core does for a page whose lettering failed (Jobs._page_failed),
        its picture and fit report go, and ▶ Continue letters the page again. A page the core marked to be lettered
        again itself (job.json redo "letter": a multi-page edit's partial failure) keeps its picture. -> the pages."""
        root = self.root
        if not root:
            return []
        job = _read_json(os.path.join(root, "job.json"))
        marked = {r.get("page") for r in (job or {}).get("redo") or [] if isinstance(r, dict) and r.get("what") == "letter"}
        out = []
        for rel in sorted(self.base):
            if not (rel.startswith("out/") and rel.endswith(".png")) or "_" in rel[4:]:
                continue
            p = rel[4:-4]
            tr = "trans/" + p + ".json"
            try:
                pst, tst = os.stat(os.path.join(root, rel)), os.stat(os.path.join(root, tr))
            except OSError:
                continue
            if p in marked or rel in self.sent or (pst.st_size, pst.st_mtime_ns) != tuple(self.base[rel][:2]):
                continue   # (the picture was written again by this task, or its page is marked already)
            if not r2sync.changed(root, tr, (tst.st_size, tst.st_mtime_ns), self.base):
                continue   # (the lines are the pulled ones: the picture shows them)
            for f in (rel, "out/" + p + "_fit.json"):
                try:
                    os.remove(os.path.join(root, f))
                except OSError:
                    pass
            out.append(p)
        return out

    # -------------------------------------------------- clear status
    def counts(self):
        """(n_pages, n_done) for the clear status.json: every page picture in src/, and the finished ones (out/<page>.png)
        plus the pages the person hid (job.json `hidden`, sealed): a hidden page needs no lettering, so it never keeps
        the project from being finished (the Worker takes an edit / redo only for a project with n_done >= n_pages),
        and the clear numbers stay those of the stored pictures, telling the service nothing of which page is hidden or
        how many are (a hidden page is lettered already whenever it was hidden through the service). A finished page
        counts once its lettered picture is in the store (a status never tells of a page a failed push did not send),
        and not while that picture is one the store loses before the page is lettered again (doomed)."""
        if not self.root or not os.path.isdir(os.path.join(self.root, "src")):
            return self.old.get("n_pages", 0), self.old.get("n_done", 0)
        src = [n for n in os.listdir(os.path.join(self.root, "src")) if n.lower().endswith(PAGE_EXT)]
        od = os.path.join(self.root, "out")
        done = {n[:-4] for n in os.listdir(od) if n.endswith(".png") and "_" not in n and self.present("out/" + n)
                and not self.doomed(n[:-4])} if os.path.isdir(od) else set()
        hidden = _hidden_in(_read_json(os.path.join(self.root, "job.json"))) & {os.path.splitext(n)[0] for n in src}
        return len(src), len(done | hidden)

    def who_numbers(self):
        """The clear who numbers of a project that knows kinds of pages ({} for every other one): counts of pages only.
        who_n = decided pages per kind (every page of src/, a hidden one too). bill = pages at their billing point, each
        page in one bucket: "app" = a page of this app's that is lettered (or hidden, as n_done counts it); "agent" /
        "me" = a page of that kind that is prepared (found, read, cleared: its cleared picture, its lines file or its
        lettered picture is there); "choose" = a prepared page in neither yet (undecided, or this app's and not
        lettered yet). agent_done / me_done = the kind's pages whose every line is in and lettered (job.json
        `awaiting`, the core's own counts, plus the kind's hidden pages; all of the kind once the project is done).
        A lettered picture counts once it is in the store (as n_done)."""
        if not self.root or not os.path.isdir(os.path.join(self.root, "src")):
            return dict(self.old_who)
        root = self.root
        job = _read_json(os.path.join(root, "job.json"))
        if not isinstance(job, dict):
            return dict(self.old_who)
        if not _who_project(job):
            return {}
        pages = sorted({os.path.splitext(n)[0] for n in os.listdir(os.path.join(root, "src")) if n.lower().endswith(PAGE_EXT)})
        hidden = _hidden_in(job) & set(pages)
        has = lambda d, name: os.path.isfile(os.path.join(root, d, name)) and (d != "out" or self.present(f"{d}/{name}"))   # noqa: E731
        who_n = dict.fromkeys(WHO_KINDS, 0)
        bill = {"app": 0, "agent": 0, "me": 0, WHO_CHOOSE: 0}
        hid = {"agent": 0, "me": 0}
        for p in pages:
            k = _who_kind(job, p)
            if k in WHO_KINDS:
                who_n[k] += 1
            lettered = p in hidden or has("out", p + ".png")
            prepared = lettered or has("clean", p + ".png") or has("trans", p + ".json")
            if k == "app":
                b = "app" if lettered else WHO_CHOOSE if prepared else None
            else:
                b = k if prepared else None
            if b:
                bill[b] += 1
            if k in hid and p in hidden:
                hid[k] += 1
        aw = job.get("awaiting") if isinstance(job.get("awaiting"), dict) else None
        done = {}
        for k in ("agent", "me"):
            if aw is not None:
                d = (aw.get(k) or {}).get("pages_done", 0) if isinstance(aw.get(k) or {}, dict) else 0
                d = (d if isinstance(d, int) and not isinstance(d, bool) and d > 0 else 0) + hid[k]
            else:
                d = bill[k] if job.get("state") == "done" else hid[k]
            done[k] = min(d, bill[k])
        return {"who_n": who_n, "bill": bill, "agent_done": done["agent"], "me_done": done["me"]}

    def app_lettered(self, who=None, n_done=None):
        """This app's lettered pages (a hidden page counted as n_done counts it): bill.app of a project that knows kinds
        of pages, n_done for every other one."""
        who = self.who_numbers() if who is None else who
        if isinstance(who.get("bill"), dict):
            return who["bill"].get("app", 0)
        return self.counts()[1] if n_done is None else n_done

    def tr_numbers(self, who, n_done):
        """The clear Hy4 count of a project that translates or translated with Hy4 ({} for every other one):
        tr_hy4 = this app's lettered pages whose lines Hy4 wrote, the Worker's price bucket "hy4". A Hy4 project: all of
        them; a project switched to this app's model: the count at the switch (job.json hy4_done), so its
        later pages are billed at this app's price and its earlier ones are never billed again at another."""
        if not self.root:
            return dict(self.old_tr)
        job = _read_json(os.path.join(self.root, "job.json"))
        if not isinstance(job, dict):
            return dict(self.old_tr)
        mine = self.app_lettered(who, n_done)
        if _translator_of(job) == "hy4":
            return {"tr_hy4": mine}
        frozen = job.get("hy4_done")
        if isinstance(frozen, int) and not isinstance(frozen, bool) and frozen > 0:
            return {"tr_hy4": min(frozen, mine)}
        return {}

    def bx_numbers(self):
        """The clear box counts of a project priced by its text boxes ({} for every other one): the totals of its
        record as the store has it (_Bill.totals of the record last sent: a push that failed never shows a count the
        sealed record lacks); as the status had them while the project is not open here."""
        box = self.box
        if box is None or not box.loaded or not self.root or not os.path.isdir(os.path.join(self.root, "src")):
            return self.bx_before()
        with self.lock:
            return {"bx": box.totals(rec=box.stored_rec)}

    def bx_before(self):
        """The box counts the status had before this task, with the pages lettered on the service's own cost as the store's
        record has them (pricing v2: that count never goes back with the others)."""
        old, box = dict(self.old_bx), self.box
        if box is not None and box.v2 and "bx" in old:
            old["bx"] = {**old["bx"], "own": box.stored_rec.get("own", 0) if box.loaded else old["bx"].get("own", 0)}
        return old

    def write_status(self, state, progress=None, note_code="", error_code="", old_counts=False, running=False):
        """status.json. running: a write while this task still runs (its "opening" write, the live progress): it never
        names a state at rest or an end ("done", "awaiting", "stopped", "failed"), and it carries "open": 1 (job.json keeps the state the project rested in until a stage of the core sets its own, and the core's first
        event of a continue / edit, its run_started, comes before that; the Worker settles a task's hold at a resting
        state, so a resting status written then let the Worker settle before anything was lettered, and every box the
        task lettered after it went unbilled). Such a state is written as the last active state this task wrote, else
        "queued" / "starting". Only the end of the task (push_end, a refusal, a failure) writes a resting state, and
        once an end is written no live write follows it (a progress write still in flight when the progress thread's
        join gave up would otherwise leave the project "queued" and open after its end)."""
        if running and state not in STATES_ACTIVE:
            state, note_code = self.last_active or ("queued", "starting")
            error_code = ""
        n_pages, n_done = self.counts()
        who = self.who_numbers()
        tr = self.tr_numbers(who, n_done)
        bx = self.bx_numbers()
        old = bool(old_counts and {"n_pages", "n_done"} <= set(self.old))
        if old:   # the project as it was before this task
            n_pages, n_done = self.old["n_pages"], max(0, self.old["n_done"] - self.pictures_lost())
            who = dict(self.old_who)
            tr = dict(self.old_tr)
            bx = self.bx_before()
        if self.box is not None:   # the box rule: at rest with boxes no quote holds = waiting for the quote's confirm
            with self.lock:
                state, note_code = self.box.rest(state, note_code, self.s0 if old else None)
        pr = progress if isinstance(progress, dict) and all(isinstance(progress.get(k), int) for k in ("step", "of")) else None
        state = state if r2sync.CODE_RE.fullmatch(state or "") else "failed"
        with self.status_lock:
            if running and self.ended:
                return
            self.ended = self.ended or not running
            if state in STATES_ACTIVE:
                self.last_active = (state, note_code)
            # "updated" in milliseconds, as fine as the Worker's task time (B2): the Worker reads a status whose time is
            # not after its last task's as "not written since the task" (projects.js busy). A whole second made a run that
            # ended in the second its task was sent in (a warm container: a page action in under a second) read as not
            # started, the project "starting" and refusing every task until the grace time ended (35 min)
            obj = {"v": 1, "state": state,
                   "progress": {"step": pr["step"], "of": pr["of"]} if pr else None,
                   "n_pages": n_pages, "n_done": n_done, "note_code": note_code, "error_code": error_code,
                   "rev": self.rev, "updated": round(time.time(), 3), "build": self.build, **who, **tr,
                   **bx, **({"open": 1} if running else {}), **({"task": self.task} if self.task else {}),
                   **({"again": dict(self.starts.now)} if self.starts is not None and self.long_run() else {})}
            self.last_status = obj
            self.cs.write_status(obj)
            self.status_ok, self.over = time.monotonic(), self.over or not running

    def pictures_lost(self):
        """The finished pages counted at the pull whose lettered picture this task removed from the store and did not
        send again (a page's old picture before its new lines, old_pictures_first; a page delete stopped half-way): a
        status with the old counts (_kept_done) never counts them. Only pictures pulled count (a page lettered first by
        this task's progress was not in the old counts). A hidden page counts as finished without one."""
        hidden = _hidden_in(self.job0 if isinstance(self.job0, dict) else {})
        return len({p for p in (_page_of(r) for r in self.gone if r.startswith("out/") and r.endswith(".png")
                                and "_" not in r[4:] and r in self.base)
                    if p not in hidden and not self.present("out/" + p + ".png")})

    def status_of(self, job, running=False):
        """status.json from job.json. running: the live progress of a task that has not ended (write_status)."""
        if not isinstance(job, dict):
            return
        state = job.get("state") or "failed"
        # (🤖 / ✍ a project that waits for its lines: who it waits for, from the core's own counts)
        note = _wait_note(job) if state == AWAITING else note_code_of(job.get("note"))
        self.write_status(state, job.get("progress"), note,
                          error_code_of(job.get("error")) if state == "failed" else "", running=running)

    def seen_detail(self, old):
        """The project's detail.enc as the store has it (opened, or None): its sealed `rev` raises the floor, so a lost
        or older status.json never makes this task seal a detail with a lower rev than the page may have opened."""
        self.old_detail = old if isinstance(old, dict) else None
        r = old.get("rev") if isinstance(old, dict) else None
        if isinstance(r, int) and not isinstance(r, bool) and r > self.rev:
            self.rev = r

    def push_detail(self, detail, count=True):
        """detail.enc sealed with `rev` = the next revision (CRYPTO_FORMAT §8; the page refuses a lower one than it opened): strictly above every detail.enc
        this project had, and the rev of the status.json written after it. The revision is taken before the write, so a
        write that failed half-way is never followed by a detail with the same or a lower rev. A box project's pages get
        their numbers (_Bill.numbers), except with count=False: the detail as it was pulled goes back (_kept_done), its
        numbers those of the files the store kept, not of this task's files."""
        if self.box is not None and count:
            detail = self.box.numbers(detail)
        with self.lock:
            self.rev += 1
            self.details += 1
            self.cs.put_sealed_json(r2sync.DETAIL, {**detail, "rev": self.rev})

    def renew_detail(self, detail):
        """detail.enc again, where the store's is not the files' own (a task cut off after its files, before its detail:
        the page would show no ↶ to the finished page the store keeps). -> was it written?"""
        new = self.box.numbers(detail) if self.box is not None else detail
        same = lambda d: json.dumps({k: v for k, v in d.items() if k != "rev"}, sort_keys=True)   # noqa: E731
        if not isinstance(new, dict) or (self.old_detail is not None and same(new) == same(self.old_detail)):
            return False
        self.push_detail(detail)
        self.detail_as_is = True
        return True

    # -------------------------------------------------- pull
    def pull(self, action, pages, known_only=False, more=None):
        """The project into the memory folder. An edit / redo in a finished project pulls every small JSON file and only
        the pictures of the pages the task names (`pages`: one page's name, or a list of names - an empty one for a
        multi-page edit that only changes the names list; None = no page named); the other pages' pictures are empty
        stand-ins (the core checks that they exist, never opens them in that case). Anything less certain: the whole
        project. `known_only` (the multi-page edit): a named page that is not one of the project's is refused here
        (no_such_page), from the listing, before one object is fetched. The saved pages' blobs (_blob) are stand-ins
        in every case but those `more` names: more(root, pages) -> (more pages to name, the blobs to fetch), asked once
        the small files are in (a ↶ / ↷: the pages of the step's whole group, the blobs the move puts back: _hist_need)."""
        cs, root = self.cs, self.root
        objs = cs.project_objects()
        if self.starts is not None and self.starts.now["n"] > 1 and self.large():   # (a container that dies while it fetches counts too)
            self.goes_on(longrun.made(objs, cs.read_sealed_json("job.json")))
            self.sign()
        pages = [pages] if isinstance(pages, str) else pages
        named = None if pages is None else set(pages)
        if known_only and named and not named <= {_page_of(r) for r in objs if r.startswith("src/")}:
            err = TaskError("no_such_page", "no_such_page")
            err.unchanged = True
            raise err
        old = self.old_detail
        mtimes = {}
        for p in (old or {}).get("pages") or []:
            if isinstance(p, dict) and isinstance(p.get("name"), str) and type(p.get("v")) in (int, float) and 0 < p["v"] < 1e11:
                mtimes["out/" + p["name"] + ".png"] = p["v"]   # the page keeps the picture versions it has
        self.mtimes = mtimes
        small = {r: o for r, o in objs.items() if not _heavy(r)}
        st1, base = cs.pull_project(root, small, mtimes=mtimes)
        heavy = {r: o for r, o in objs.items() if _heavy(r)}
        need = set()
        if more is not None and named is not None:
            extra, need = more(root, sorted({_page_of(r) for r in objs if r.startswith("src/")}))
            named = named | set(extra)
            need = set(need)
        # a multi-page edit that only changes the names list letters nothing and opens no page: no picture is needed
        # whatever the project's state, as long as every page has its history index (see _lazy_ok)
        names_only = action == "edit" and known_only and named is not None and not named
        lazy = action in ("edit", "redo") and named is not None and (bool(named) or known_only) \
            and (self._lazy_names(objs) if names_only else self._lazy_ok(objs, named))
        stand = lambda r: (_blob(r) and r not in need) or (lazy and _page_of(r) not in named)   # noqa: E731
        st2, base2 = cs.pull_project(root, heavy, placeholder=stand, mtimes=mtimes)
        base.update(base2)
        self.base = base
        self.standins = {r: int(o.get("Size") or 0) for r, o in heavy.items() if stand(r)}
        self.heavy = heavy
        return {"objects": st1["objects"] + st2["objects"], "downloaded": st1["downloaded"] + st2["downloaded"],
                "placeholders": st2["placeholders"], "bytes": st1["bytes"] + st2["bytes"], "lazy": bool(lazy)}

    def fetch(self, rels, pages=()):
        """After the pull: these stand-ins (saved pages' blobs only) fetched after all, as the store has them (a page a
        stopped store write left otherwise, put back from its saved pages: the core's hist_mend_need), and every other
        picture of `pages`. A name that is no stand-in of this pull is left as it is. -> the number fetched."""
        rels = {r for r in rels if _blob(r)} | {r for r in self.standins if not _blob(r) and _page_of(r) in pages}
        rels = sorted(r for r in rels if r in self.standins and r in self.heavy)
        if not rels:
            return 0
        _, base = self.cs.pull_project(self.root, {r: self.heavy[r] for r in rels}, mtimes=self.mtimes)
        self.base.update(base)
        for r in rels:
            self.standins.pop(r, None)
        return len(rels)

    def standin(self, path):
        """↶ ↷ Is the empty file at `path` (in the pulled folder: a picture, a saved page's blob) one this task's pull
        left as a stand-in for a stored file with content (a sealed size above an empty file's)? (Jobs.box_standin:
        history()'s `free` mark takes such a file for the one a step's saved page names; a file the store holds empty,
        or one this task fetched, is hashed as it is, as the move itself hashes every file.)"""
        if not self.root:
            return False
        rel = os.path.relpath(os.path.abspath(path), os.path.abspath(self.root)).replace(os.sep, "/")
        return self.standins.get(rel, 0) > crypt.HEADER + crypt.TAG

    def untouched(self):
        """Is the project folder still as it was pulled, and has this task sent nothing but its status and the box rule's
        record (own_gate counts before the core is called)? (A refusal that comes before any write leaves the project as
        it was.)"""
        if not self.root or set(self.sent) - {BILL} or self.details:
            return False
        try:
            now = {rel: st for rel, st in r2sync.walk(self.root).items() if rel != BILL}
            return set(now) == set(self.base) - {BILL} and not any(r2sync.changed(self.root, rel, st, self.base)
                                                                   for rel, st in now.items())
        except OSError:
            return False

    @staticmethod
    def _lazy_names(objs):
        """A names-only change (the core's edit_many with no pages: names.apply on job.json, nothing lettered, no page
        file read): every picture may be an empty stand-in, in any state of the project, once every page has its history
        index (without one, the run's end would give the page its base from the stand-ins)."""
        pages = {_page_of(r) for r in objs if r.startswith("src/")}
        return all(f"hist/{p}.json" in objs for p in pages)

    def _lazy_ok(self, objs, named):
        """`named` = the set of pages the task names (they must all be the project's; empty = none of the pictures).
        Only when every page is finished, nothing else is waiting and no stage would open another page's picture. Every
        page must have its history index too: the run's end gives a page without one its base, which copies the page's
        masks (an empty stand-in would become that base); a project from before the history is pulled whole until it
        has one for every page."""
        root = self.root
        pages = {_page_of(r) for r in objs if r.startswith("src/")}
        if not named <= pages:
            return False
        for p in pages:
            if not {f"layout/{p}.json", f"trans/{p}.json", f"clean/{p}.png", f"out/{p}.png", f"hist/{p}.json"} <= set(objs):
                return False
        job = _read_json(os.path.join(root, "job.json")) or {}
        opts = job.get("options") or {}
        # (🤖 / ✍ a project that waits for its lines is at rest as a finished one is: a lettering task pulls its pages only)
        if job.get("state") not in REST_OK or job.get("redo") or (opts.get("strip") and not job.get("strip_cut")):
            return False
        for p in pages:
            lay = _read_json(os.path.join(root, "layout", p + ".json")) or {}
            if lay.get("ocr_pending") or any(b.get("doubt") for b in lay.get("blocks") or [] if isinstance(b, dict)):
                return False
            tr = (_read_json(os.path.join(root, "trans", p + ".json")) or {}).get("units") or {}
            if any(isinstance(v, dict) and v.get("redo") for v in tr.values()):
                return False
        return True

    # -------------------------------------------------- push
    def push(self, rels):
        """Files to the store in the order given, as far as it matters (_rounds): the pages side by side, for the store takes
        about half a second an answer and an ↶ of "Replace all" changes 5 to 7 files of each of its pages."""
        with self.lock:
            done = {}
            try:
                for some in _rounds(rels):
                    self.cs.push_files(self.root, some, done, apart=_page_line)
            finally:   # (what went up before an upload raised is in the store too)
                self.sent.update(done)

    def take_away(self, rels):
        """Files out of the store, the pages side by side, each page's in the order given; whatever fails, self.gone names
        exactly the files removed. -> the rels."""
        done = []
        try:
            self.cs.delete(rels, done, apart=_page_line)
        finally:
            for rel in done:
                self.gone.add(rel)
                self.sent.pop(rel, None)
        return done

    def old_pictures_first(self, order, now):
        """The stored lettered picture (and fit report) of a page whose lines and picture both change in this push goes
        before the page's new lines (push_end): whatever stops the push half-way
        (a store error, a container killed between two puts) never leaves the new lines beside the old picture, which
        shows none of what changed. The store then has the old lines or the new ones with no picture, the page is not
        finished (n_done), and the next ▶ Continue letters it from the lines the store has: a box is billed only from a
        picture lettered for it. A refused delete stops the push before the lines. A picture this task's progress
        already sent goes too when it changed again. order = the files push_end sends, now = the folder (walk).
        -> the rels removed."""
        lines, todo = {_page_of(r) for r in order if r.startswith(("trans/", "layout/"))}, set(order)
        old = []
        for p in sorted(lines):
            pic = "out/" + p + ".png"
            if not ((pic in todo or pic not in now) and self.present(pic)):
                continue
            old += [rel for rel in (pic, "out/" + p + "_fit.json") if self.present(rel) and (rel in todo or rel not in now)]
        return self.take_away(old)

    def reports_open(self, order):
        """The stored erase report of a page whose stored erased picture changes in this push fits no state of the page
        (ERASE_OPEN) before anything of it goes; the page's own report goes after the picture. The two are two files: a
        push cut off between them, or the next one that puts the page back and is cut off as well, would leave a report
        that fits the page's lines beside another state's picture, and the page would be lettered over it. With this one
        it is erased again first (the core's Jobs._erase_owed). An erased picture the store does not have yet needs none:
        a page without one is erased in any case. -> the reports, to go after the pictures."""
        reps = []
        for rel in order:
            if not (rel.startswith("clean/") and rel.endswith(".png") and self.present(rel)):
                continue
            rep = rel[:-4] + ".json"
            mine = os.path.isfile(r2sync.local_path(self.root, rep))
            if mine or self.present(rep):
                reps.append((rep, mine))
        done = []

        def unfit(rep):
            self.cs.put_sealed_json(rep, ERASE_OPEN)
            done.append(rep)

        try:
            r2sync.abreast([rep for rep, _ in reps], unfit, _page_line)
        finally:
            for rep in done:
                self.base[rep] = (-1, 0, "")   # (no version of the folder's; without one there it goes with the removals)
                self.sent.pop(rep, None)
                self.gone.discard(rep)
        return [rep for rep, mine in reps if mine]

    def push_files(self, box_end=None):
        """push_end's files (see there): the changed ones, the pages' history indexes, the removals, job.json.
        -> (pushed rels, deleted rels)."""
        root = self.root
        if self.saver is not None and self.large():
            self.saver.all()   # (page by page first: longrun.Saver; then the rest as ever)
        elif self.strips is not None:
            self.strips.strip_end()   # (the pieces of a strip before anything made of them)
        now = r2sync.walk(root)
        todo = sorted(rel for rel, st in now.items()
                      if (not self.stored(rel) if self.saver is not None and self.large() else
                          self.sent.get(rel) != st and r2sync.changed(root, rel, st, self.base)))
        order = sorted(todo, key=_push_rank)
        if box_end is not None:
            order = [r for r in order if r != BILL]
        first = set(self.old_pictures_first(order, now))
        late = self.reports_open(order)
        order = sorted({*order, *late}, key=lambda r: (4.5 if r in late else _push_rank(r), r))
        self.push([r for r in order if r != "job.json"])
        # (a page's source last: a page delete that stops half-way is a page still there, which its next try deletes)
        gone = sorted((rel for rel in self.base if rel not in now and rel not in first), key=lambda r: (r.startswith("src/"), r))
        if self.saver is not None and self.large():   # (what this run saved on the way and took away again; the rest is gone already)
            gone = sorted((rel for rel in {*self.base, *self.sent} if rel not in now and self.present(rel)), key=lambda r: (r.startswith("src/"), r))
        for src in (False, True):
            self.take_away([r for r in gone if r.startswith("src/") == src])
        if "job.json" in order:
            self.push(["job.json"])
        return order, gone

    def renew(self, sess):
        """The store as the folder is now (the pages a cut-off task left otherwise are put back: _after_cut), and this task
        as if it had begun with it: its files are the pulled ones, its numbers and its detail the ones before the task."""
        with self.lock:
            self.push_files()
            self.begins_here()
            self.job0 = _read_json(os.path.join(self.root, "job.json"))
            n_pages, n_done = self.counts()
            self.old = {"n_pages": n_pages, "n_done": n_done}
            self.old_who = self.who_numbers()
            self.old_tr = self.tr_numbers(self.old_who, n_done)
            self.old_bx = self.bx_numbers()
            detail = detail_of(sess, self.job, self)
            if self.renew_detail(detail):
                self.old_detail = {**detail, "rev": self.rev}
            self.details, self.detail_as_is = 0, False

    def begins_here(self):
        """What this task has sent and taken away so far counts as pulled."""
        with self.lock:
            for rel, sig in self.sent.items():
                self.base[rel] = (*sig, r2sync.digest(r2sync.local_path(self.root, rel)))
                self.standins.pop(rel, None)
            for rel in self.gone - set(self.sent):
                self.base.pop(rel, None)
            self.sent, self.gone = {}, set()

    def push_end(self, sess, with_detail=True, box_end=None):
        """Every file changed since the pull, then the pages' history indexes, the files the run removed, job.json,
        detail.enc, status.json (a reader that sees "done" finds every page there). A page's history index
        (hist/<page>.json) is the point at which a step counts: it goes after the step's snapshots and the page's lines,
        reading and pictures, so a push that stops half-way never leaves an index naming a state the store does not
        hold (the files sent before it are then a change with no step: the next change keeps it as one; the next ↶ / ↷
        puts the page back first as its history has it, from its saved pages - else that change is set aside and
        the page lettered again: the core's hist_plan "mend", history_box; free either way).
        A page whose lines and picture both change loses its old picture first (old_pictures_first). job.json goes when
        every other file is as the task leaves it: an edit's names the task (_stamp), so the same edit delivered again
        knows that nothing of it is missing but its record (_taken). All this holds for each page by itself, so the pages
        go side by side where the kind of file is the same (_rounds).
        box_end = (state, code) of a task of a box project: once the rest is in the store, its record is closed (it
        counts the lettered pictures the store has now: _Bill.close) and sent, before detail.enc and status.json. A task
        without a price is over with its files: a record that can't be sent then is logged, no failure (its own-cost
        pages are in the store's record already, and the next task counts the places its boxes took: claim).
        -> (pushed rels, deleted rels)."""
        root = self.root
        order, gone = self.push_files(box_end)
        if box_end is not None and self.box is not None:
            self.box.close(*box_end)
            try:
                if self.box.push_record():
                    order = order + [BILL]
            except Exception as e:   # noqa: BLE001
                if self.box.credit:
                    raise
                self.say(f"the box record was not sent ({e.__class__.__name__})")
        job = _read_json(os.path.join(root, "job.json"))
        if with_detail:
            self.push_detail(detail_of(sess, self.job, self))
            self.status_of(job)
        return order, gone


class _Progress:
    """Turns the Session's `project` events into store writes, throttled, from one helper thread (the events come from
    the run's thread and from the letterer's thread; store writes never slow the run down)."""

    def __init__(self, run, sess, throttle, say, clock=time.time, action=None, heartbeat=None):
        self.run, self.sess = run, sess
        self.throttle, self.say, self.clock = throttle, say, clock
        self.action = action   # the task's action: only a start / continue sends a page lettered for the first time live
        # a task silent for HEARTBEAT seconds writes its open status again, fresh: the Worker reads an
        # active / open status older than its activeMinutes (30) as a container that died and settles the task then,
        # and a step may run longer than that without an event (the GPU job's timeout is 60 min)
        self.heartbeat = HEARTBEAT if heartbeat is None else heartbeat
        self.beat = clock()
        self.more = None            # a long run: finished pages its page data does not show yet (None: it had none)
        self.dirty = False
        self.last = 0.0
        self.writes = 0
        self.cv = threading.Condition()
        self.closed = False
        self.th = threading.Thread(target=self._loop, daemon=True)
        self.th.start()

    def event(self, ev, data):
        if ev != "project" or (data or {}).get("id") not in (None, self.run.job):
            return
        with self.cv:
            self.dirty = True
            self.cv.notify_all()

    def poke(self):
        """A long run has something to save (longrun.Watch)."""
        with self.cv:
            self.dirty = True
            self.cv.notify_all()

    def halt(self, seconds):
        """No write is begun any more; those on their way are waited for so long."""
        if self.run.saver is not None:
            self.run.saver.halt = True
        with self.cv:
            self.closed = True
            self.cv.notify_all()
        self.th.join(timeout=seconds)

    def close(self):
        self.halt(120)

    def _loop(self):
        r2sync.ask_once()   # (a write that fails is said again by the next one, and the end writes everything)
        while True:
            with self.cv:
                while not self.closed and not (self.dirty and self.clock() - self.last >= self.throttle):
                    if not self.dirty and self.heartbeat and self.clock() - self.beat >= self.heartbeat:
                        self.dirty = True   # (no event for a heartbeat: the open status again, N1)
                        continue
                    if self.dirty:
                        wait = self.throttle - (self.clock() - self.last)
                    else:
                        wait = self.beat + self.heartbeat - self.clock() if self.heartbeat else None
                    self.cv.wait(timeout=max(0.02, wait) if wait is not None else None)
                if self.closed:
                    return    # the end of work() writes the last state itself
                self.dirty = False
                self.last = self.beat = self.clock()
            try:
                self.flush()
            except Exception as e:   # noqa: BLE001 (a store hiccup never stops the project; the end writes everything again)
                self.say(f"progress write failed ({e.__class__.__name__})")

    def flush(self):
        """job.json + status.json; and when a finished page appeared or changed: its out/<page>.png, a fresh detail.enc.
        Not the picture of a page whose lines (trans / layout) this task changed and has not sent yet, where the store
        has a picture of that page or the task is not a start / continue: that picture goes only with the
        end push, after its lines and after its old picture went (old_pictures_first). Otherwise a stop between the two
        would leave the new picture beside the old lines, and a line the person took away (kept again, emptied) that
        the old lines still have would be billed from a picture that does not show it. A page a start / continue
        letters for the first time (no picture in the store) still shows as it finishes: its old lines only lack
        translations the new picture has.
        Nor a job.json the core has already put at rest ("awaiting", "done": its redo marks are gone): that one goes with the
        end push only, after the pages' history indexes. Otherwise a stop between the two would leave a project that
        waits at its quote with no step back to the finished page; with the older one the next task does it again.
        Nor any job.json of an edit: an edit works on a project at rest, and a container cut off in the middle must not
        leave it "lettering" there (the next task found it "stopped", and ▶ Continue asked the price of a further run
        after a free step). The clear status alone tells that the edit runs.
        Nor one that says that a strip is cut before its pieces are the store's pages (longrun.Saver.strip): the next task
        would take the pictures they were cut from for the pages. Until then the job.json that was looked at goes, not the
        file: the core may write `strip_cut` at any moment."""
        run, strips = self.run, self.run.strips
        if run.saver is not None and run.long_run():
            return self.flush_long()
        whole = strips is None or strips.strip()
        new_pages = self.new_pictures() if whole else []
        job = _read_json(os.path.join(run.root, "job.json"))
        at_rest = isinstance(job, dict) and job.get("state") in REST_OK
        uncut = strips is not None and not strips.cut and isinstance(job, dict) and (job.get("options") or {}).get("strip") is not False
        run.push(new_pages + ([] if at_rest or uncut or self.action == "edit" else ["job.json"]))
        if uncut and not at_rest and not job.get("strip_cut"):
            strips._put_job(job)
        if run.box is not None:   # the box rule: the pages just sent are counted, the record sent before the status
            run.box.sent(new_pages)
        if new_pages:
            self.detail()
        # (the task runs: never a resting state here, even where job.json still has one; write_status)
        run.status_of(job, running=True)
        self.writes += 1

    def detail(self):
        try:
            self.run.push_detail(detail_of(self.sess, self.run.job, self.run))   # (only the pictures sent: as_stored, R1)
        except (OSError, ValueError) as e:   # a page file half-written by the worker: the next write has it
            self.say(f"detail skipped ({e.__class__.__name__})")

    def flush_long(self, until=None, last=False):
        """flush() of a long run (longrun.Saver): a finished picture goes after its page's other files; the page data only
        with the first one and then once `share` of them wait (the end sends it in any case); then, now and then, what
        there is of the other pages. last: the container is taken away (longrun.Watch.leave), all of it until `until`."""
        run, saver = self.run, self.run.saver
        with saver.lock:
            if last:
                saver.halt = False
            whole = saver.strip()
            if whole:
                saver.job(until)
                pics = self.new_pictures()
                ours = [r for r in pics if not run.present(r) and not run.present("hist/" + _page_of(r) + ".json")]
                run.push([r for r in pics if r not in ours])
                got = saver.pages([_page_of(r) for r in ours], until) if ours else ()
                pics = [r for r in pics if r not in ours or (_page_of(r) in got and run.present(r))]
            else:
                pics = []
        if run.box is not None:
            run.box.sent(pics)
        due = self.more is None and pics or (self.more or 0) + len(pics) >= longrun.share(run.pages_here(), run.long)
        if pics:
            self.more = (self.more or 0) + len(pics)
        if due and pics and not last:
            self.detail()
            self.more = 0
        run.status_of(_read_json(os.path.join(run.root, "job.json")), running=True)
        self.writes += 1
        if whole and (last or not self.closed and saver.due()):
            saver.save(until if last else time.monotonic() + run.long.save_most)
        if last and self.more and time.monotonic() < until:
            self.detail()

    def new_pictures(self):
        """The finished pages' pictures the store does not have yet, those a progress write may send (flush)."""
        run, new_pages = self.run, []
        od = os.path.join(run.root, "out")
        if os.path.isdir(od):
            for n in sorted(os.listdir(od)):
                if not n.endswith(".png") or "_" in n:
                    continue
                rel = "out/" + n
                try:
                    st = os.stat(os.path.join(od, n))
                except OSError:
                    continue
                sig = (st.st_size, st.st_mtime_ns)
                if run.sent.get(rel) == sig or not _png_whole(os.path.join(od, n)):
                    continue   # sent already, or still being written (next time)
                if r2sync.changed(run.root, rel, sig, run.base):
                    if (run.present(rel) or self.action not in ("start", "continue")) and run.lines_unsent(_page_of(rel)):
                        continue   # (its lines first: the end push)
                    new_pages.append(rel)
        return new_pages


# ---------------------------------------------------------------- the session
def _default_session(keep, mem_base):
    """`keep` = a dict the caller holds from task to task (a warm container): the translator model runner (`llm`, an
    object with settings and at most one llama-server process) and the GPU gate (`gate`, who holds the card) are made
    once and handed to every Session (Session.close() leaves the runner alone). work() stops the runner's server at the
    end of every task (_stop_translator), so between tasks neither holds anything of a project. Its own folder
    (llama-server's log, errors and warnings only) is mem_base/llm, never a task's; the log is removed at each stop.
    Without `keep` each task makes its own runner and Session.close() stops it."""
    def make(cfg_t, user, on_event, log):
        from transapp import headless   # noqa: PLC0415 (the core; heavy imports stay out of the endpoint's container)
        if keep is None:
            return headless.Session(cfg_t, user=user, on_event=on_event, log=log)
        if "llm" not in keep:
            from transapp.gpu import Gate   # noqa: PLC0415
            from transapp.llm import Llm    # noqa: PLC0415
            cfg_l = {**cfg_t, "paths": {**cfg_t["paths"], "data": os.path.join(mem_base, "llm")}}
            keep["gate"] = Gate(cfg_l)
            keep["llm"] = Llm(cfg_l, keep["gate"], None)
        return headless.Session(cfg_t, user=user, on_event=on_event, log=log, llm=keep["llm"], gate=keep["gate"])
    return make


def _stop_translator(keep, say):
    """End of every task: the kept runner's llama-server is stopped (its KV cache holds the last prompts: page text, and
    page pictures through the vision projector, and inside one task the unchanged start of a prompt is reused from it:
    `cache_prompt`, transapp/llm.py) and its log is removed, so nothing of one task is there for the next.
    The next task that translates loads the model again. Never raises an Exception."""
    llm = (keep or {}).get("llm")
    if llm is None:
        return
    try:
        if llm.stop(wait_reply=False):
            say("translator model stopped (end of task)")
    except Exception as e:   # noqa: BLE001
        say(f"stopping the translator model failed ({e.__class__.__name__})")
    try:
        os.remove(llm.log_path)
    except (OSError, AttributeError, TypeError):
        pass


def _edit(sess, job, fields, run=None):
    """Session.edit with the page's panel frames when the edit carries them (absent = not passed, so a core without
    `panels` keeps working for every other edit; a core without it refuses an edit that carries them: bad_edit). `who`
    ("user" / "agent", the label of the page history's step) is passed on when the task names it. An edit that changes
    nothing of a lettered page (the same text sent again, by a second tab too) letters nothing (`skip_same`): the
    picture stays the pulled one, so a fix sent with it counts nothing (_Bill._fix_count, made_here).
    A refusal that comes before any write (the core's: a page or a line it does not have, a field it does not take, a
    page that waits for its 🈂 / 🔎; `run.untouched()` tells) is a TaskError with its code and `unchanged`, as for the
    multi-page edit: a project that is not finished stays as it was (work(): _kept_as_was; a finished one: _kept_done).
    A refusal after a write is raised as it is (work(): the project ends failed, its sentence sealed)."""
    def refusal(code):
        err = TaskError(code, code)   # (the code is the sentence: nothing of the core's wording travels)
        err.unchanged = True
        return err

    try:
        params = inspect.signature(sess.edit).parameters.values()
    except (TypeError, ValueError):
        params = ()
    takes = lambda name: any(p.name == name or p.kind is inspect.Parameter.VAR_KEYWORD for p in params)   # noqa: E731
    kw = {"who": fields["who"]} if "who" in fields and takes("who") else {}
    if takes("skip_same"):
        kw["skip_same"] = True
    if "panels" in fields and not takes("panels"):
        raise refusal("bad_edit")   # (panel frames cannot be changed on this service yet; nothing was called)
    if "panels" in fields:
        kw["panels"] = fields["panels"]
    try:
        with _saved(sess, job, run, [fields["page"]]) as done:   # (its blobs gone before untouched() is asked)
            done["out"] = sess.edit(job, fields["page"], fields["units"], **kw)
        return done["out"]
    except ValueError as e:
        code = error_code_of(str(e))
        # the page waits for its 🈂 / 🔎 (its lines are not there): the core refuses it before anything was changed
        if code != "page_waiting" and (run is None or not run.untouched()):
            raise
        raise refusal(code or "bad_edit") from None


def _edit_many(sess, job, fields, run=None):
    """The multi-page edit: Session.edit_many with the checked `edits` (as its `pages`), `what`, `names` and `who`.
    Every changed page is lettered again inside the call; a model works only for the lines of an "edit" marked
    `retranslate` (a page whose lines do not come keeps its lines and its picture: it is not lettered, so a fix counts
    nothing for it - _Bill._fix_count, made_here - and the others go on). -> job.json after it. The core's answer
    (which lines changed, which were skipped and why) is not handed on: it stays in this process, and the page reads
    the lines from the new detail.enc.
    A refusal that comes before any write (a page or a line that is not there, the names list's limits, a core
    without the multi-page edit) is a TaskError with its code and `unchanged`: the project stays as it was (another
    exception before any write is raised as it is: a finished project stays done, code internal). A failure
    after the lines were written (the lettering failed) is a TaskError with `partial`: work() keeps what was written,
    and the project ends "failed" with its changed pages marked to be lettered again (▶ Continue letters them), so the
    store never holds a page's new picture beside its old lines. An "edit" that fails so is raised as it is instead, like
    a one-page edit (_edit): the project goes back to what it was, whole (work(): _kept_done), and nothing is billed."""
    def refusal(code):
        err = TaskError(code, code)   # (the code is the sentence: nothing of the core's wording travels)
        err.unchanged = True
        return err

    if not callable(getattr(sess, "edit_many", None)):
        raise refusal("bad_edit")
    kw = {"who": fields["who"]} if "who" in fields else {}
    try:
        # (↶ ↷ one step for every page it changes: _saved, group)
        with _saved(sess, job, run, _named_pages(fields), group=True) as done:
            out = done["out"] = sess.edit_many(job, fields["edits"], what=fields["what"], names=fields.get("names"), **kw)
    except Exception as e:   # noqa: BLE001
        if run is None or run.untouched():
            if isinstance(e, ValueError):   # the core refused it: its sentence stays here, the code travels
                raise refusal(error_code_of(str(e)) or "bad_edit") from None
            raise   # nothing was written: as every failed edit of a finished project, it stays as it was (internal)
        if fields["what"] == "edit":
            raise
        local = _read_json(os.path.join(run.root, "job.json")) if run is not None and run.root else None
        core = str((local or {}).get("error") or "") if (local or {}).get("state") == "failed" else ""
        # the sealed sentence (job.json / detail.enc; the clear side gets the code only) tells the user what to do
        err = TaskError(error_code_of(core) or "failed", (MANY_PARTIAL + (f" ({core[:400]})" if core else ""))[:600])
        err.partial = True
        raise err from None
    return {k: v for k, v in out.items() if k != "edits"} if isinstance(out, dict) else {}


def _job_after(sess, job, run, out=None):
    """job.json after a call whose own answer is not the project (the letter writer, the style note)."""
    if isinstance(out, dict) and isinstance(out.get("state"), str):
        return out
    local = _read_json(os.path.join(run.root, "job.json")) if run is not None and run.root else None
    if isinstance(local, dict):
        return local
    return sess.jobs.read(job) if hasattr(sess, "jobs") else {"state": "done"}


def _core_code(e, default="bad_edit"):
    own = getattr(e, "code", None)
    code = PAGE_REFUSALS.get(own) or LETTER_REFUSALS.get(own) or error_code_of(str(e))
    return code if code not in ("", "failed") else default


def _letter(sess, job, fields, run=None):
    """🤖 The sealed lettering task: Session.letter (the core's one writer of the agent's two writing tools) with the
    checked pages and `who` (absent = "agent"). The core stores every line, letters each page of the call whose lines
    are all in, and counts the waiting pages again; no model of this app translates. -> job.json after it. The core's
    answer (which lines changed, which were skipped) is not handed on: the tab reads the lines from the new detail.enc.
    A refusal that comes before any write (a page or a line that is not there, a lettering the core's check does not
    take, a core without the writer) is a TaskError with its code and `unchanged`: the project stays as it was.
    A failure after lines were written is a TaskError with `partial`, as the multi-page edit's (_edit_many)."""
    fn = getattr(sess, "letter", None)
    if not callable(fn):
        raise _refusal("bad_edit")
    try:
        with _saved(sess, job, run, _named_pages(fields)) as done:
            done["out"] = fn(job, fields["letter"], who=fields.get("who", "agent"))
    except Exception as e:   # noqa: BLE001
        if run is None or run.untouched():
            if isinstance(e, ValueError):   # the core refused it: its sentence stays here, the code travels
                raise _refusal(_core_code(e)) from None
            raise
        local = _read_json(os.path.join(run.root, "job.json")) if run is not None and run.root else None
        core = str((local or {}).get("error") or "") if (local or {}).get("state") == "failed" else ""
        err = TaskError(error_code_of(core) or "failed", (MANY_PARTIAL + (f" ({core[:400]})" if core else ""))[:600])
        err.partial = True
        raise err from None
    return _job_after(sess, job, run)


def _who_change(sess, job, fields, run=None):
    """🤖 / ✍ A who change (a continue with the sealed who_pages; its counts were checked against the Worker's clear
    numbers before the pull, _check_who_change): Session.set_who decides the pages and runs at once what that asks
    for (pages that became this app's are translated and lettered; pages that became the agent's / the person's get
    their blank lines). -> job.json after it. A refusal of the core that comes before any write (a page this app
    translated already set to the agent / the person, a page it does not have, busy; a core without it) is a TaskError
    with its code and `unchanged`: the project stays as it was."""
    fn = getattr(sess, "set_who", None)
    if not callable(fn):
        raise _refusal("bad_task")
    try:
        return _job_after(sess, job, run, fn(job, pages=fields["who_pages"]))
    except ValueError as e:
        if run is not None and not run.untouched():
            raise
        raise _refusal(_core_code(e, "bad_task")) from None


def _finish(sess, job, run=None):
    """"Finish the rest with this app's model" (a continue with the sealed finish: "app"): Session.finish. The waiting
    🤖 pages' empty lines are translated by this app (those pages become this app's), filled lines that wait only for
    the agent's lettering take this app's. -> job.json after it. A refusal before any write (switched off in the
    job's settings, busy, a core without it): a TaskError with its code and `unchanged`."""
    fn = getattr(sess, "finish", None)
    if not callable(fn):
        raise _refusal("bad_task")
    try:
        return _job_after(sess, job, run, fn(job))
    except ValueError as e:
        if run is not None and not run.untouched():
            raise
        raise _refusal(_core_code(e, "bad_task")) from None


def _style(sess, job, fields, run=None):
    """The project's style note changed (an edit with the sealed style_note; "" = removed): Session.style_note writes
    it into the sealed job.json. No page is lettered, no model runs, the project keeps its state. -> job.json after
    it. Refused before any write (switched off in the job's settings, a core without it): `unchanged`."""
    fn = getattr(sess, "style_note", None)
    if not callable(fn):
        raise _refusal("bad_edit")
    try:
        fn(job, fields["style_note"])
    except ValueError as e:
        if run is not None and not run.untouched():
            raise
        raise _refusal(_core_code(e)) from None
    return _job_after(sess, job, run)


def _named_pages(fields):
    """The pages a task's opened fields name: a multi-page edit's `edits` (an empty list when it only changes the names
    list), a redo's `pages`, else the one `page`; None when the task names none (start, continue)."""
    if "pages" in fields:
        return list(fields["pages"])
    if "edits" in fields:
        return [e["page"] for e in fields["edits"]]
    if "letter" in fields:   # 🤖 the lettering task's pages
        return [p["page"] for p in fields["letter"]]
    return [fields["page"]] if fields.get("page") else None


def _page_action(sess, job, fields, run=None):
    """🙈 🗑 A page action of an edit task: Session.set_hidden (hide / show: the mark in the sealed job.json, one "hide" /
    "show" step of the page's history; nothing is lettered) or Session.delete_page (every file of the page goes from
    the project folder; push_end then removes from the store each object of it that was pulled: src/<page>.<ext>,
    out/<page>.png and _fit.json, clean/, masks/, layout/, trans/, hist/<page>.json and hist/<page>/**). The page's
    drawing (draw/, the browser's own objects) is never touched here: the page removes it through the Worker's drawing
    route once this task is done. A refusal that comes before any write (the core's PageRefused: a page the project does
    not have, its last page, busy; a core without page actions) is a TaskError with its code and `unchanged`: the
    project stays as it was. -> job.json after it (its state as before the task: nothing runs)."""
    def refusal(code):
        err = TaskError(code, code)   # (the code is the sentence: nothing of the core's wording travels)
        err.unchanged = True
        return err

    act = fields["page_action"]
    fn = getattr(sess, "delete_page" if act == "delete" else "set_hidden", None)
    if not callable(fn):
        raise refusal("bad_edit")
    try:
        if act == "delete":
            fn(job, fields["page"])
        else:
            fn(job, fields["page"], act == "hide", who=fields.get("who", "user"))
    except ValueError as e:
        code = PAGE_REFUSALS.get(getattr(e, "code", None)) or error_code_of(str(e)) or "bad_edit"
        if run is not None and not run.untouched():
            raise
        raise refusal(code) from None
    return sess.jobs.read(job) if hasattr(sess, "jobs") else {"state": "done"}


def _addbox(sess, job, fields, run=None):
    """➕ An added text box (Session.addbox: the core's addbox, then in the same task the reading / translating of what
    the person left blank, the page erased again and lettered; one `addbox` step of the page's history). An empty
    source line needs a translator that takes pictures (the project's `picture` option on and a model with vision):
    without one it is refused here, before the core writes anything (addbox_text: the page asks the person to type it).
    A refusal that comes before any write (the core's: a page the project does not have, a page not read yet, a box or
    a text it does not take, a page waiting for its 🈂 / 🔎, busy; a core without addbox) is a TaskError with its code
    and `unchanged`: the project stays as it was. A failure after a write is raised as it is (work(): a finished project
    is put back as it was, _kept_done). -> job.json after it."""
    def refusal(code):
        err = TaskError(code, code)   # (the code is the sentence: nothing of the core's wording travels)
        err.unchanged = True
        return err

    fn = getattr(sess, "addbox", None)
    if not callable(fn):
        raise refusal("bad_edit")
    a = fields["addbox"]
    if not a.get("src"):   # (the core's own condition, jobs.addbox: llm.vision and options.get("picture", True))
        job0 = run.job0 if run is not None and isinstance(run.job0, dict) else {}
        opts = job0.get("options") if isinstance(job0.get("options"), dict) else {}
        llm = getattr(sess, "llm", None)
        if not opts.get("picture", True) or (llm is not None and not getattr(llm, "vision", True)):
            raise refusal("addbox_text")
    try:
        return fn(job, fields["page"], a["box"], a.get("src"), a.get("tr"), a.get("kind"), who=fields.get("who", "user"))
    except ValueError as e:
        code = PAGE_REFUSALS.get(getattr(e, "code", None)) or error_code_of(str(e))
        # (as _edit: a page that waits for its 🈂 / 🔎 is refused before anything was changed)
        if code != "page_waiting" and (run is None or not run.untouched()):
            raise
        raise refusal(code if code not in ("", "failed") else "bad_edit") from None


def _box_swap(sess, job, fields):
    """Pricing v2: what this ↶ / ↷ does, from this job's own history and files (the core's hist_plan, every file hashed;
    the step the task names, when it names one): {"pages": the pages it moves (the page, or every page of its change
    over many pages while that group is whole), "letter": those lettered again (no saved page puts them back), "boxes":
    those whose step added a box}. Free whatever it letters. A
    history that refuses the move (the page locked, nothing to move, the step the task names
    is not the page's next one: another tab, the agent or an older view moved it) -> {"refused": its code} (fix_gate
    refuses the task with it, nothing changed, as the core would: the page then says it in the history's own words).
    -> the plan, or None (the usual undo: the core decides)."""
    from transapp.history import HistoryError   # noqa: PLC0415 (the core, imported where the job runs)
    fn = getattr(sess, "hist_plan", None)
    if not callable(fn):
        return None
    try:
        plan = fn(job, fields["page"], fields["history"], fields.get("step"), refuse=True)
    except HistoryError as e:
        return {"refused": e.code if e.code in HISTORY_CODES else "no_such_page"}
    except Exception:   # noqa: BLE001 (no plan to go by: the usual undo)
        return None
    if not isinstance(plan, dict) or not isinstance(plan.get("pages"), list) or not isinstance(plan.get("letter"), list):
        return None
    return plan


def _mend_fetch(sess, job, fields, run):
    """Pricing v2, a ↶ / ↷ before its plan: the saved pages' blobs that put a page of the move back as its history has
    it (a store write that stopped half-way left its text, its reading or its picture otherwise: the core's
    hist_mend_need, History.box_repair) are fetched, so _box_swap's plan (strict: every file hashed) can put that
    page back. Nothing found or fetched: the plan as the files are (that page lettered again)."""
    fn = getattr(sess, "hist_mend_need", None)
    if not callable(fn):
        return
    try:
        run.fetch(fn(job, fields["page"], fields["history"]))
    except Exception:   # noqa: BLE001 (nothing fetched: the plan letters the page)
        pass


def _hist_need(fields, names):
    """A ↶ / ↷ task's pull (_Run.pull `more`): the pages of the step's whole group (a change over many pages moves as one)
    and the blobs its move puts back, read from the history the small files hold (`names`: the project's key for the
    blobs' names, crypt.names_key). -> more(root, pages)."""
    def more(root, pages):
        from transapp.history import History   # noqa: PLC0415 (the core, imported where the job runs)
        try:
            h, back = History(root, drawings=False, names=names), fields["history"] == "undo"
            group = h.group_of(fields["page"], back, pages)
            return group, {f"hist/{p}/{n}" for p in group for n in h.box_need(p, back)}
        except (OSError, ValueError, KeyError):
            return [], set()
    return more


@contextlib.contextmanager
def _saved(sess, job, run, pages, group=False):
    """↶ ↷ Around a change that letters pages (pricing v2, the box rule on): each named page is kept as it is before it
    (the core's rec_keep) and the step the change makes gets its saved page after it (rec_seal; `group`: a change over
    many pages whose steps move as one). A refusal or a failure leaves no blob it wrote behind."""
    keeps, done, ended = {}, {}, False
    if run is not None and run.box is not None and run.box.v2 and callable(getattr(sess, "rec_keep", None)):
        try:
            keeps = sess.rec_keep(job, [p for p in pages or [] if isinstance(p, str)])
        except Exception:   # noqa: BLE001 (nothing kept: the step's undo letters the page, free all the same)
            keeps = {}
    try:
        yield done   # (the caller puts the core's answer in done["out"])
        out = done.get("out")
        ended = not (isinstance(out, dict) and out.get("state") == "failed")
    finally:
        if keeps:   # (a change that failed or was refused: the blobs it kept go, no record)
            try:
                sess.rec_seal(job, keeps, group=group, forget=not ended)
            except Exception:   # noqa: BLE001
                pass


# A container can be cut off after any single write to the store (Modal then gives the same task to a new one, or no
# one does and the next task finds what is left). An edit must come out of that as if nothing had happened: never "stopped"
# with a price for ▶ Continue, never a page without its picture, never a step made or taken back twice.
def _cut_off(status0):
    """Does the status tell of a task that was cut off: one at work (its `open` mark, an active state; no task runs
    beside this one), or what such a status became (no_news)?"""
    return isinstance(status0, dict) and (
        status0.get("open") == 1 or status0.get("state") in STATES_ACTIVE
        or (status0.get("state") == "failed" and status0.get("error_code") == "no_news"))


def _mends(run, sess):
    """Is this a task whose cuts are mended: price list v2, with a core that can put a page back (Session.cut_mend)?"""
    return run.box is not None and run.box.v2 and callable(getattr(sess, "cut_mend", None))


def _src_names(root):
    src = os.path.join(root, "src")
    return sorted(os.path.splitext(n)[0] for n in os.listdir(src) if n.lower().endswith(PAGE_EXT)) if os.path.isdir(src) else []


def _boxes_before(h, pages, back):
    """After a ↶ (back) / ↷ of these pages: {page: {"hk": the added boxes it had before the move}}, from the step itself, of
    each page whose step added a box (place_back's `before`, where the files say it no more)."""
    out = {}
    for p in pages:
        was = h.box_moved(p, back)
        if was is not None:
            units = (was.get("layout") or {}).get("units") or []
            out[p] = {"hk": [_box_key(u) for u in units if isinstance(u, dict) and u.get("hand")]}
    return out


def _steps_now(sess, job, run, fields):
    """Before an edit's core call: {page: the id of its newest applied step} of the pages it may change (_stamp)."""
    pages = set(_named_pages(fields) or ()) | set((run.box.swap or {}).get("pages") or ())
    h, src = sess.jobs.hist(job), set(_src_names(run.root))
    return {p: h.step_now(p) for p in sorted(pages & src)}


def _stamp(sess, job, run, at):
    """An edit has ended: its mark goes into every history index it changed (with the step before: _steps_now) and into
    job.json, the last file it sends. The same edit delivered again finds by them what of it is in the store."""
    h = sess.jobs.hist(job)
    for p, sid in at.items():
        rel = f"hist/{p}.json"
        if os.path.isfile(os.path.join(run.root, rel)) and not run.stored(rel):
            h.stamp(p, run.box.mark, sid)
    if not run.stored("job.json"):
        sess.jobs._set(job, by=run.box.mark)


def _taken(run, fields, cut):
    """This very edit, cut off before (`cut`) or done without its record (push_end): are all its files in the store (job.json,
    the last one, names it; a page to delete is gone)? Then nothing of it is left to do but its record, its detail and
    its status (_Bill.taken)."""
    if cut and fields.get("page_action") == "delete" and fields.get("page") not in _src_names(run.root):
        return True
    return bool(run.box.mark) and isinstance(run.job0, dict) and run.job0.get("by") == run.box.mark


def _after_cut(sess, job, fields, run, status0, light):
    """Before an edit, when the task before it was cut off (_cut_off): every page that task may have left half changed is
    put back as its history has it (the core's cut_mend) - the pages whose newest change is this very edit's, from its
    first try; the pages it names (a ↶ / ↷'s from its saved pages only: else its own plan letters it); every shown page
    that lost its picture. Then the project rests as its files say, the store gets it so, and the edit goes on as if it
    came for the first time. Free: nothing here is counted. light: the class without a worker puts back what needs no
    lettering.
    -> the status the project has at rest."""
    box, src, mark = run.box, _src_names(run.root), run.box.mark
    sess.settle(job, note="", state="failed")
    h, hidden = sess.jobs.hist(job), _hidden_in(_read_json(os.path.join(run.root, "job.json")))
    todo = {p for p in src if h.stamped(p, mark)} | set(_named_pages(fields) or ()) | {
        p for p in src if p not in hidden and not os.path.isfile(os.path.join(run.root, "out", p + ".png"))}
    if fields.get("page_action") == "delete":
        todo.discard(fields["page"])
    todo = [p for p in src if p in todo]
    run.fetch([r for p in todo for r in sess.cut_need(job, p, mark)], pages=todo)
    beat = time.time()
    for p in todo:
        sess.cut_mend(job, p, mark, letter=not light and not ("history" in fields and p == fields["page"] and not h.stamped(p, mark)))
        if time.time() - beat >= HEARTBEAT:   # (many pages to letter: the project is still at work)
            run.write_status("lettering", running=True)
            beat = time.time()
    _box_rest(sess, job, run, _cut_rest(sess, job, run))
    run.renew(sess)
    if "history" in fields:   # (the blobs of the step as it is now the next one)
        group, need = _hist_need(fields, crypt.names_key(run.cs.ck))(run.root, src)
        run.fetch(need, pages=group)
    local = run.job0 if isinstance(run.job0, dict) else {}
    state, note = local.get("state") or "failed", note_code_of(local.get("note"))
    code = (error_code_of(local.get("error")) or "no_news") if state == "failed" else ""
    state, note = box.rest(state, _await_code(local.get("awaiting")) if state == AWAITING else note, None)
    out = {**{k: v for k, v in status0.items() if k != "open"}, **run.old, "state": state, "note_code": note, "error_code": code}
    run.s0 = out
    return out


def _cut_torn(sess, job, run, light):
    """Before a ▶ Continue, when a task before it was cut off between a page's lines, its reading and its masks
    (History.torn): what was sent of it fits together no more, so the page is put back as its history has it (the core's
    cut_mend), free. A page whose lines alone changed is left: ▶ Continue letters it from the lines the store has."""
    h, redo = sess.jobs.hist(job), sess.jobs.read(job).get("redo") or []
    read = {r.get("page") for r in redo if isinstance(r, dict) and r.get("what") == "read"}
    todo = [p for p in _src_names(run.root) if h.torn(p, p in read)]
    run.fetch([r for p in todo for r in sess.cut_need(job, p, "")], pages=todo)
    for p in todo:
        sess.cut_mend(job, p, "", letter=not light)


def _cut_rest(sess, job, run, out=None):
    """The state a project rests in after a task that was cut off, as its files say: "stopped", or "failed" without a
    reason, is what a cut leaves, never the end of an edit. Every shown page has its picture (or waits for its quote, or
    for the agent's / the person's lines) and nothing is asked of the model: "done" / "awaiting"; else "failed" (no_news),
    so ▶ Continue finishes it without a price. A project that failed for a reason keeps it. -> the core's answer, with it."""
    local = _read_json(os.path.join(run.root, "job.json"))
    state = local.get("state") if isinstance(local, dict) else None
    out = out if isinstance(out, dict) else local
    if state not in (*REST_OK, "stopped", "failed") or (state == "failed" and local.get("error") not in (None, "", "no_news")):
        return out
    from transapp import who   # noqa: PLC0415 (the core, imported where the job runs)
    now = run.box.now()
    short = any(not c["hidden"] and not c["drawn"] and _who_kind(local, p) == "app"
                and not (c["read"] and c["of"] > run.box.room(p, c)) for p, c in now.items())
    short = short or any(isinstance(r, dict) and r.get("page") in now for r in local.get("redo") or [])
    if not short and state in REST_OK:
        return out
    rest = {"state": "failed", "error": "no_news"} if short else {**who.rest_fields(sess.jobs, job, "done"), "error": ""}
    return {**out, **sess.jobs._set(job, **rest, progress=None, note="")}


def _history_step(sess, job, fields, swap=None):
    """↶ ↷ One step back or forward through the page's history (the core puts the page's lines back and letters it again
    here). A refusal becomes a TaskError with its code (history_locked, no_undo, no_redo; an unknown page no_such_page):
    the project stays as it was. `swap` (pricing v2, _box_swap's plan): the move as the plan says (the core's
    history_box: a page a stopped store write left otherwise put back first from its saved pages, the pages with a saved
    page put back from it, nothing erased or lettered; the plan's `letter` pages lettered again, which gives them their
    saved page, a stray text set aside first). -> job.json after the step."""
    from transapp.history import HistoryError   # noqa: PLC0415 (the core, imported where the job runs)
    try:
        if isinstance(swap, dict) and "pages" in swap:
            sess.history_box(job, fields["page"], fields["history"], step_id=fields.get("step"), letter=swap["letter"])
        elif "step" in fields:   # the step the page means: the core refuses when its own next one is another
            sess.history(job, fields["page"], fields["history"], step_id=fields["step"])
        else:
            sess.history(job, fields["page"], fields["history"])
    except HistoryError as e:
        code = e.code if e.code in HISTORY_CODES else "no_such_page"
        err = TaskError(code, code)
        err.unchanged = True   # nothing was changed: the project keeps its state (work(): _kept_done / _kept_as_was)
        raise err from None
    return sess.jobs.read(job) if hasattr(sess, "jobs") else {"state": "done"}


def _left_list(root, page):
    """The page's leftover answer (out/<page>_left.json, transapp.leftover.read: shape-checked) for the sealed detail:
    [{box, text, score, kind?}] in the check's order (top to bottom), at most LEFT_MAX pieces (`kind`: the check's guess,
    "text" | "sfx" | "bubble", when the answer has one; the page's card says it); a text longer than LEFT_TEXT_MAX
    characters is carried as "" (never cut: the page's card would send a cut text as the box's source line, and with
    none the GPU job reads the box itself). A page never checked gives [] (its left_rev 0 tells it apart from clean), as
    does every page of a project whose target writes in the source's own letters (leftover.read: leftover.blind)."""
    from transapp import leftover   # noqa: PLC0415 (the core, imported where the job runs)
    out = []
    for e in leftover.read(root, page)["left"][:LEFT_MAX]:
        text = e["text"] if len(e["text"]) <= LEFT_TEXT_MAX else ""
        out.append({"box": list(e["box"]), "text": text, "score": e["score"], **({"kind": e["kind"]} if "kind" in e else {})})
    return out


def detail_of(sess, job, run=None):
    """The project's detail with each page's history in full: Session.detail's per-page summary `hist` {undo,
    redo, locked, n} gets `cursor` and `steps` [{id, who, what, n?, t, undone}] (the page's ↶ ↷ list and the agent tools
    read them; the page's drawing steps are kept by the page itself): every lettered page's, and that of a page without
    its picture that can step now (a finished page read again that waits for its quote: ↶ gives it back). A page whose
    history cannot be read keeps the summary only.
    Each lettered page also gets `left_list` (_left_list): the leftover check's pieces for the page's leftover spots
    (the hosted page has no …/left route; it reads them from this sealed detail), and `left_v`, the rule they were read by
    (leftover.RULE): a Japanese page's list without it is of the days when our own letters were named, the page shows none
    of it. A page whose answer cannot be read gets neither (the page then shows no spots, as for a GPU job without the list).
    `run` (the task's _Run, for every detail a task seals): a page is lettered in it only as the store holds its picture
    (_Run.as_stored), before the history and the list are added."""
    d = sess.detail(job)
    if not isinstance(d, dict):
        return d
    d.pop("by", None)   # (job.json's own: _stamp)
    if run is not None:
        run.as_stored(d)
    try:
        root = sess.dir(job)
    except Exception:   # noqa: BLE001 (a session-like object without a folder: no lists)
        root = None
    for p in d.get("pages") or []:
        if root and isinstance(p, dict) and p.get("done") and isinstance(p.get("name"), str):
            try:
                from transapp import leftover   # noqa: PLC0415 (as _left_list)
                p["left_list"], p["left_v"] = _left_list(root, p["name"]), leftover.RULE
            except (OSError, ValueError, ImportError):
                pass
    hist = getattr(sess, "history", None)
    if not callable(hist):
        return d
    for p in d.get("pages") or []:
        h = p.get("hist") if isinstance(p, dict) else None
        if not isinstance(h, dict) or not (p.get("done") or (not h.get("locked") and (h.get("undo") or h.get("redo")))):
            continue
        try:
            v = hist(job, p["name"])
        except (OSError, ValueError):   # (HistoryError is a ValueError)
            continue
        p["hist"] = {**p["hist"], "cursor": v.get("cursor", 0), "steps": v.get("steps") or []}
    return d


def _svg_on(cfg):
    """Does this service take an SVG lettering (config.toml [agent] letter_svg = true)? Off unless switched on: the
    hosted job draws from lettering specs only until its SVG drawing runs separated."""
    s = (cfg or {}).get("agent") if isinstance(cfg, dict) else None
    return isinstance(s, dict) and s.get("letter_svg") is True


def inputs_cap(cfg):
    """The most sealed bytes a project's uploads may have together: what the project's pages may unpack to
    (limits.max_unpacked_mb, as transapp.download reads it) + the sealing's own bytes (16 per MiB, 36 per file) and
    the manifest. The job's memory is sized for this much; a larger project is refused before a file is fetched."""
    mib = 1024 * 1024
    try:
        mb = int((cfg.get("limits") or {}).get("max_unpacked_mb") or 0)
    except (TypeError, ValueError):
        mb = 0
    plain = (mb if mb > 0 else 2000) * mib
    return plain + 16 * (plain // mib) + 4 * mib


def _classify(e):
    """An exception of a task -> (code, the sentence for the sealed job.json)."""
    if isinstance(e, TaskError):
        return e.code, str(e)
    if isinstance(e, crypt.CryptError):
        return "sealed_object", "a stored file of this project does not open (" + e.code + ")"
    if isinstance(e, OSError) and e.errno == errno.ENOSPC:
        return "memory_full", "the project does not fit in the job's memory"
    if isinstance(e, ValueError):
        s = str(e)
        return (s, s) if s in OWN_CODES else (error_code_of(s), s[:600])
    if isinstance(e, OSError):
        return "store", "reading or writing the store failed"
    return "internal", ("the job failed (" + e.__class__.__name__ + "): " + str(e))[:600]   # sealed only


def _deleted(cs, task):
    """Is the task's project gone from the store? (An answer that cannot be had is no: the task then runs as ever.)"""
    try:
        return cs.gone(uploads=task.get("action") == "start")
    except Exception:   # noqa: BLE001
        return False


def work(task, store, cfg, keys=None, *, session_factory=None, throttle=THROTTLE, log=print, keep=None,
         mem_dir=MEM_DIR, require_memory=True, build=None, max_wait=MAX_WAIT, guard=True, hy4=None, light=False, long=None):
    """Run one task. store = (client, bucket); cfg = the transapp config (dict, transapp.config.load()); keys = the
    pipeline's private key(s), PEM text or a list. session_factory(cfg, user, on_event, log) -> a
    transapp.headless.Session-like object (default: a real Session; `keep` = see _default_session). hy4() -> a
    fireworks.Client for a project that translates with Hy4 (modal_app: the service's key source; None = a
    service without a key: such a project pauses at its first translation, HY4_DOWN). light = True: 🪶 the CPU container
    (modal_app `Light`), which runs only a marked page action, style note or change of the names list alone, and a free
    ↶ / ↷ (light_kind; any other task is refused with bad_task before anything is pulled or written). long = a
    longrun.Long where projects of more than its `small` pages may run (modal_app; None: everything as it is without).
    -> {"ok", "state", "error_code", "pulled", "pushed", "deleted", "progress_writes", "seconds", "hy4"?} (ok = ended
    "done"; hy4 = the Fireworks client's counts, numbers only; with "refused" nothing was run and nothing written: a task
    with bad ids (bad_task), one that waited too long (queue_timeout), one whose project was deleted meanwhile (no_project)
    and one out of date (outdated; its own end again: with that end's state)). Never raises an Exception (a BaseException
    such as Modal's InputCancellation is raised again after the memory folder was wiped)."""
    t0, cpu0 = time.time(), sum(os.times()[:4])

    def say(msg):
        """The job's own line (fixed words, codes, counts): the only writer that reaches the real stdout / stderr while
        the guard is on (the mark is set in this thread for the length of this call only)."""
        was = getattr(_TRUST, "on", False)
        _TRUST.on = True
        try:
            log("[deploy] " + msg)
        finally:
            _TRUST.on = was

    try:
        user, job = r2sync.check_user((task or {}).get("user")), r2sync.check_job((task or {}).get("job"))
    except (ValueError, AttributeError, TypeError):
        say("task refused (bad ids)")
        return {"ok": False, "refused": "bad_task"}
    client, bucket = store
    cs = r2sync.ProjectStore(client, bucket, user, job)
    build = build if build is not None else os.environ.get(BUILD_ENV, "")
    build = build if isinstance(build, str) and r2sync.BUILD_RE.fullmatch(build) else ""
    res = {"ok": False, "state": "", "error_code": "", "pulled": None, "pushed": [], "deleted": [], "progress_writes": 0}
    sess = prog = mem = run = opened = watch = None
    hy4_base = hy4_client = None   # the core's own model runner while a Router stands in for it, and Hy4's client
    ran = cut = False
    mine = _task_of(task)   # whose writes this task's are
    before = None   # an edit's pages, each with its newest step before the edit (_steps_now)
    twice = False   # the box rule: this very task ended before (a second delivery runs nothing)
    taken = False   # ... or all its files are in the store, only its end is not (_taken)
    fields, t = {}, {}
    err = status0 = None

    def silent(why, code="", ended=False):
        """A task that is out of date (_outdated), came too late or finds its project deleted: nothing runs, nothing is
        written. ended: the status is its own end, and the result says it again."""
        say(f"task {job}: {why}; nothing run, nothing written")
        res.update(refused=code or "outdated", error_code=code, seconds=round(time.time() - t0, 1))
        if ended:
            res.update(state=status0.get("state") or "", error_code=status0.get("error_code") or "")
            res["ok"] = res["state"] in REST_OK and not res["error_code"]
        return res

    with _Guard(guard):
        try:
            try:
                status0 = cs.read_status()
            except Exception:   # noqa: BLE001 (a missing or odd status only loses the revision count)
                status0 = None
            # Out of date or too late: before `run` is there, so that an interrupt up to here writes nothing either. A task
            # that waited too long writes nothing at all: the project may have a newer one that waits for its card and has
            # written nothing yet, so nothing in the store tells of it, or may be deleted; the Worker says "not picked up" by
            # itself (limits.js taskGraceMinutes, 35) and settles the credits
            # (a long run whose container was taken away or died goes on also later: its own status is open and fresh)
            its = _status_task(status0)
            if mine and time.time() - mine["at"] > max_wait and not (long is not None and long.goes_on(mine, its, status0)):
                return silent("it waited too long for a free GPU", "queue_timeout")
            # A project that was deleted since (a task is delivered again when its container was taken away, also after its
            # end): its failure would put a status.json, a job.json and a detail.enc into the empty folder. (A start whose
            # uploads are there runs: a dry run, main() below, has no status.json before it.)
            if status0 is None and _deleted(cs, task):
                return silent("its project is not in the store any more", "no_project")
            old = _outdated(mine, status0)
            if old:
                return silent("it has ended before" if old == "ended" else "a later task has written since", ended=old == "ended")
            run = _Run(cs, job, build, status0, say, mine)
            if long is not None:
                run.begin_long(long, task, bool(its and mine and its["m"] == mine["m"]))
                watch = longrun.Watch(run, long, t0, say)
            if task.get("action") in ("start", "continue"):
                run.strips = run.saver or longrun.Saver(run, longrun.Long())
            t = check_task(task)
            if t.get("bx"):   # the box rule: a project priced by its text boxes
                run.box = _Bill(run, cfg, t)
            # The acceptance window (CRYPTO_FORMAT §9.3 step 4): the start endpoint checks the envelope's `t` against its
            # own clock (t >= now - crypt.TASK_MAX_AGE, 600 s; t <= now + crypt.TASK_SKEW, 60 s) and stamps `arrived` =
            # its now; this job opens the envelope against `arrived`, not its own clock, and refuses a task that waited
            # more than max_wait (MAX_WAIT, 1800 s) after it (above). So an envelope opens here up to 600 + 1800 = 2400 s
            # after its `t` (a preempted input restarted by Modal included: `arrived` travels with it). Replays within that
            # time are stopped earlier: the Worker passes each envelope once, and the endpoint refuses one older than 600 s.
            arrived = t.get("arrived", int(time.time()))
            if time.time() - arrived < -crypt.TASK_SKEW:
                raise TaskError("bad_task", "arrived: in the future")
            mem = MemFolder(mem_dir, require_memory).open()
            try:
                opened = crypt.open_task(t["envelope"], keys if keys is not None else [], user=user, job=job,
                                         action=t["action"], now=arrived)
            except crypt.CryptError as e:
                raise TaskError("envelope_refused", "the task's envelope was refused (" + e.code + ")") from None
            cs.ck = opened.ck
            if run.box is not None and its and mine and its["m"] != mine["m"] and its["at"] >= mine["at"] and run.box.ended_before():
                return silent("it has ended before")   # (another task's status of the same moments: LATER)
            try:   # the stored detail's rev is the floor of this task's (also when status.json was lost or is older)
                run.seen_detail(cs.read_sealed_json(r2sync.DETAIL))
            except crypt.CryptError:
                pass
            try:
                fields = check_fields(t["action"], opened.fields, svg=_svg_on(cfg))
            except TaskError as e:
                # nothing is pulled or written before this check: an edit / redo it refuses leaves the project as it was,
                # whatever its state (a finished one: _kept_done; a failed or stopped one: _kept_as_was); so does a
                # continue whose who change / finish is refused
                if t["action"] in ("edit", "redo", "continue"):
                    e.unchanged = True
                raise
            # 🤖 / ✍ a who change / "Finish the rest": the sealed field and the Worker's clear number of the same task
            # (what the credits were held by) travel together; one without the other is refused before any fetch
            if ("who_pages" in fields) != ("who_n" in t) or ("finish" in fields) != ("finish_rest" in t):
                raise _refusal("bad_task")
            # the switch to this app's model: the sealed answer and the Worker's clear word, the same or neither
            if fields.get("translator") != t.get("translator"):
                raise _refusal("bad_task")
            if ("page_lang" in fields) != ("lang" in t):   # 🈯 the answer: sealed and marked, or neither
                raise _refusal("bad_task")
            _box_pair(t, fields)   # the box rule: a confirm's sealed numbers and the Worker's clear ones, the same
            if light:   # 🪶 the CPU container: only the marked light kinds, checked on the sealed kind
                light_kind(t, fields)
            move_kind(t, fields, run.box)   # ↶ ↷ a free move's mark: a ↶ / ↷ that holds nothing, price list v2
            free_kind(t, fields, run.box)   # ☑ ➖ ... and that of an edit that only takes something back
            if run.box is not None:   # ... and a start's limit: the sealed N and the Worker's budget, the lower of the two
                run.box.auto = _auto_of(t, fields)
            run.write_status("downloading", note_code="opening", running=True)
            cfg_t = {**cfg, "paths": {**cfg["paths"], "data": mem.data}}
            if t.get("max_pages"):
                cfg_t["limits"] = {**(cfg.get("limits") or {}), "max_pages": t["max_pages"]}
            factory = session_factory or _default_session(keep, mem.base)
            pbox = {}
            sess = factory(cfg_t, user, lambda ev, data: pbox["p"].event(ev, data) if "p" in pbox else None,
                           lambda *a: say(core_line(" ".join(str(x) for x in a))))
            run.root = root = sess.dir(job)
            if run.box is not None:   # the gate: every run asks which pages no confirmed quote holds
                if not callable(getattr(sess, "hold_back", None)):
                    raise TaskError("internal", "this core cannot hold pages back")
                sess.hold_back(run.box.held)
            if t.get("may_ask") and callable(getattr(sess, "ask_language", None)):   # 🈯 (else nobody is asked)
                sess.ask_language()
            action = t["action"]
            if action == "start" and "open" not in t and cs.exists("job.json") \
                    and any(r.startswith("src/") for r in cs.project_objects()):
                action = "continue"   # the same start sent twice (a retry, a preempted container): continue it
            again = _start_unfinished(cs, t, fields) if action == "continue" else None
            if "open" in t:   # a project file: its pages checked and stored, nothing runs (all or nothing)
                res["pulled"] = _open_file(run, cs, sess, t, fields, cfg_t)
                if run.strips is not None:
                    run.strips.begin()
            elif action == "start" or again:
                if again and run.long_run():   # (the pages an earlier try has stored are progress; the store hears of the count at once)
                    run.goes_on(longrun.made(cs.project_objects(), None))
                    run.sign()
                else:
                    run.goes_on()
                files = cs.pull_inputs(PAGE_EXT, UPLOAD_EXT, max_bytes=inputs_cap(cfg_t))
                res["pulled"] = {"inputs": len(files), "bytes": sum(len(b) for _, b in files)}
                if again:   # a start cut off before its pages were stored: made again as the stored job.json has it
                    opts, title = again
                else:
                    # (the style note comes sealed, beside the title: it joins the options here, and so the sealed job.json)
                    opts = {**t["options"], "style_note": fields["style_note"]} if fields.get("style_note") else t["options"]
                    title = fields["title"]
                sess.new(files, opts, title, jid=job)
                del files
                # the project's job.json, then its pages, before any of them runs: so a stored job.json whose run has
                # not begun may lack pages, and one whose run began has them all (_start_unfinished)
                run.push(_start_files(root))
                if run.strips is not None:
                    run.strips.begin()
                if run.box is not None:
                    run.box.load(new=not (again and _bill_there(run)))
            else:
                if not cs.exists("job.json"):
                    raise TaskError("no_project", "no such project in the store")
                who_task = action == "continue" and "who_pages" in fields and "who_n" in t
                if who_task:   # T5: the sealed map against the clear counts, before the project is fetched
                    _check_who_change(cs, fields["who_pages"], t["who_n"])
                # (a multi-page edit's, a page action's, an added box's or a lettering task's page that is not the
                # project's: refused from the listing; a changed style note names no page and needs no picture)
                note_only = action == "edit" and "style_note" in fields
                named = None if action == "continue" else [] if note_only else _named_pages(fields)
                # (a page delete that was cut off may have deleted it: _taken)
                deleted = fields.get("page_action") == "delete" and run.box is not None and run.box.v2 and _cut_off(status0)
                res["pulled"] = run.pull(action, named, known_only="pages" in fields or action == "edit" and not deleted and (
                    note_only or any(k in fields for k in ("edits", "page_action", "addbox", "letter"))),
                    more=_hist_need(fields, crypt.names_key(cs.ck)) if action == "edit" and "history" in fields
                    and run.box is not None and run.box.v2 else None)
                if action == "continue":
                    strip = longrun.mend_strip(run)
                    if strip == "lost":
                        _strip_anew(run, cs, sess, cfg_t)
                    if strip:
                        say(f"a strip half in the store ({strip}): cut again")
                        run.begins_here()
                        if "quote" in t:   # (of the pages it had: the whole strip gets its own)
                            t.pop("quote")
                            fields.pop("quote_ok", None)
                if run.strips is not None:
                    run.strips.begin()
                run.job0 = _read_json(os.path.join(root, "job.json"))
                if action != "continue" and "strip_half" in (run.job0 or {}):   # (a half strip: ▶ Continue puts it right first)
                    raise _refusal("bad_task")
                _own_translator_gate(action, fields, run.job0)   # T17, before the core is called
                if run.box is not None:   # the box rule, before the core is called and anything is written
                    run.box.load()
                    # a task that ended before: asked before anything is planned, fetched or taken for it (the plan of a ↶
                    # that comes again is the step before the one it took back)
                    twice = run.box.seen_before()
                    if twice and action in ("edit", "redo") and _was_done(status0, run) and isinstance(status0, dict) \
                            and status0.get("error_code") and status0.get("note_code") == action + "_failed":
                        raise _refusal(status0["error_code"])   # (a failed end is said again as it is)
                    if run.box.v2:   # (pricing v2) ↶ ↷ a step's saved page: _saved, _box_swap
                        box_undo = getattr(sess, "keep_box_undo", None)
                        if callable(box_undo):
                            box_undo(used=run.box.box_used, standin=run.standin, names=crypt.names_key(cs.ck))
                        cut = _cut_off(status0) and _mends(run, sess)
                        if action == "edit" and not twice and _mends(run, sess):
                            taken = _taken(run, fields, cut)
                            if cut and not taken:
                                status0 = _after_cut(sess, job, fields, run, status0, light)
                        if action == "continue" and not twice and cut:
                            _cut_torn(sess, job, run, light)
                        if action == "edit" and "history" in fields and not twice and not taken:
                            _mend_fetch(sess, job, fields, run)   # (a page a stopped store write left otherwise)
                            run.box.swap = _box_swap(sess, job, fields)
                    if taken:   # (its places first, then close's claim: a box it moved is no box nobody counted)
                        run.box.taken(fields, sess.jobs.hist(job))
                    elif not twice:   # (boxes lettered by a task whose record never went)
                        run.box.claim()
                        if run.box.dirty:   # (... the record goes at once: a cut before this task's end keeps them, N1)
                            run.box.push_record()
                    if "quote" in t and not twice:
                        run.box.confirm(t["quote"], status0)
                    try:
                        if action in ("edit", "redo") and not twice and not taken:
                            fields = _with_text(action, root, fields, run.job0)
                        if not taken:
                            run.box.edit_gate(action, fields, light)
                        if light and "history" in fields and not twice and not taken:   # 🪶 no worker here: a move that letters nothing only
                            _light_move(run.box.swap)
                        if "back" in fields and not twice and not taken:
                            fields = {**fields, "units": [run.box.back_gate(sess, job, fields)]}
                    except TaskError as e:
                        if e.code == "move_letters" and isinstance(run.box.swap, dict) and run.box.swap.get("letter"):
                            # (pricing v2) a step whose saved page is no longer whole (the detail's `free` mark is
                            # older than the store): the fresh detail first, the files as they are
                            try:
                                run.push_detail(detail_of(sess, job, run))
                                run.detail_as_is = True
                            except Exception as e2:   # noqa: BLE001 (the refusal stands; the old detail goes back)
                                say(f"the fresh detail failed ({e2.__class__.__name__})")
                        raise
                elif action in ("edit", "redo"):
                    fields = _with_text(action, root, fields, run.job0)
                if action == "continue" and "auto" in t and _who_project(run.job0):   # (a limit is for a project this app translates alone)
                    run.box.auto = None
                if "page_lang" in fields and not twice:   # 🈯 before anything runs
                    _lang_answer(sess, job, fields["page_lang"])
                if action == "continue" and "translator" in fields:   # Hy4 down: the person chose this app's model
                    _switch_translator(sess, job, run, fields["translator"])
                # an edit / redo runs every stage the project still misses (the core's run): a project with more pages
                # than max_pages is refused here, before the core is called and anything is lettered (the core's own
                # check, from cfg limits, runs too but only once its run starts)
                if action in ("edit", "redo") and t.get("max_pages"):
                    n = _src_pages(root)
                    if n > t["max_pages"]:
                        raise TaskError("too_many_pages", f"{n} pages is more than {t['max_pages']}; split the project")
                # (an edit / a redo works on a project at rest: one a cut left at work is never "stopped" by it, _cut_rest)
                if sess.settle(job, note="interrupted; continued in a new container",
                               **({"state": "failed"} if action in ("edit", "redo") else {})):
                    cut = action in ("edit", "redo") and _mends(run, sess)
                if action == "edit" and _mends(run, sess) and run.box.mark and not twice and not taken:
                    before = _steps_now(sess, job, run, fields)
            ran = True
            if action == "continue" and not again and not twice:
                run.goes_on(longrun.made(run.base, run.job0))
            # Hy4: every translation of this task goes through the Router, whatever the action
            hy4_base, hy4_client = _hy4_router(sess, _read_json(os.path.join(root, "job.json")), hy4)
            say(f"task {job}: {t['action']} opened, {json.dumps(res['pulled'], sort_keys=True)}"
                + (" (its start again)" if again else "") + (" (hy4)" if hy4_client is not None else ""))
            prog = _Progress(run, sess, throttle, say, action=action)
            if action == "start" or again or light:
                # (a start's job.json was just written with its pages: the throttle counts that write. 🪶 A light edit is over
                # in a moment, and its first progress write would only say again what the opening write said)
                prog.last = prog.clock()
            pbox["p"] = prog
            if watch is not None:
                watch.sess, watch.prog = sess, prog
            if run.box is not None:
                run.box.began = True
            if twice or taken or "open" in t:   # the box rule: this task ended before, with a price or free; its end is written again,
                out = _job_after(sess, job, run)   # nothing runs (nor for a project file: its pages are as they came)
            elif action == "continue" and "who_pages" in fields and "who_n" in t:
                out = _who_change(sess, job, fields, run)
            elif action == "continue" and "finish" in fields and t.get("finish_rest"):
                out = _finish(sess, job, run)
            elif action == "continue" and "translator" in fields and (run.job0 or {}).get("state") in ("done", "awaiting"):
                # a finished (or waiting) project whose edit / redo paused: nothing left to run, the choice is recorded
                out = _job_after(sess, job, run)
            elif action in ("start", "continue"):
                out = _run_all(sess, job, run, watch, keep, say)
            elif action == "edit" and "letter" in fields:
                out = _letter(sess, job, fields, run)
            elif action == "edit" and "style_note" in fields:
                out = _style(sess, job, fields, run)
            elif action == "edit" and "history" in fields:
                boxes = run.box.now() if run.box is not None and run.box.v2 else None
                out = _history_step(sess, job, fields, swap=run.box.swap if run.box is not None else None)
                if boxes is not None:
                    if cut and before is not None:
                        boxes.update(_boxes_before(sess.jobs.hist(job), (run.box.swap or {}).get("boxes") or [], fields["history"] == "undo"))
                    run.box.place_back(boxes, fields["history"] == "undo")
            elif action == "edit" and "page_action" in fields:
                out = _page_action(sess, job, fields, run)
            elif action == "edit" and "edits" in fields:
                out = _edit_many(sess, job, fields, run)
            elif action == "edit" and "addbox" in fields:
                out = _addbox(sess, job, fields, run)
            elif action == "edit":
                out = _edit(sess, job, fields, run)
                if "back" in fields and run.box is not None and run.box.back_step:
                    sess.line_back_done(job, fields["page"], run.box.back_step)
            else:
                # 🈂 / 🔎 one page, or several in one run (one step for ↶: _saved's group)
                with _saved(sess, job, run, _named_pages(fields), group="pages" in fields) as done:
                    out = done["out"] = sess.redo(job, fields.get("pages") or fields["page"], fields["what"])
            if watch is not None:
                watch.phase = "send"
                if watch.why and out.get("state") not in REST_OK:   # (it ended itself: ▶ Continue goes on from what there is)
                    raise TaskError("no_news")
            prog.close()
            if action in ("edit", "redo") and (cut or (status0 or {}).get("state") == "stopped") and _mends(run, sess):
                out = _cut_rest(sess, job, run, out)
            out = _box_rest(sess, job, run, out)
            if before is not None:
                _stamp(sess, job, run, before)
            if action in ("edit", "redo") and out.get("state") == "failed" and _was_done(status0, run, action):
                # a finished project whose edit / redo failed in the core: handled as a refused task (it stays as it was)
                raise TaskError(error_code_of(out.get("error")) or "failed", str(out.get("error") or "failed")[:600])
            res["state"] = out.get("state", "")
            res["error_code"] = error_code_of(out.get("error")) if res["state"] == "failed" else ""
            res["ok"] = res["state"] in REST_OK or (res["state"] == "stopped" and "open" in fields)   # (🤖 / ✍ a project that now waits for its lines ended well too)
            # (the box rule: the counts of a task that holds credits, once its files are in the store: push_end)
            res["pushed"], res["deleted"] = run.push_end(
                sess, box_end=(res["state"], res["error_code"]) if run.box is not None else None)
        except BaseException as e:   # noqa: BLE001 (every failure ends as a failed project in the store)
            err = e
        finally:
            try:
                left = watch is not None and watch.left_open()
                if left:   # (its next start goes on: no end is written, and Modal is told that it did not get through)
                    say(f"task {job}: left open for its next start")
                    res.update(ok=False, state="", error_code="")
                    err = err if err is not None and not isinstance(err, Exception) else KeyboardInterrupt()
                if prog:
                    if not left:
                        prog.close()
                    res["progress_writes"] = prog.writes
                if err is not None and not left and not (watch is not None and run.over):
                    code, sentence = _classify(err)
                    if watch is not None:
                        watch.phase = "end"
                        if watch.why:
                            code = sentence = "no_news"
                    say(f"task {job}: failed ({code})")
                    # an edit / redo of a finished project that fails leaves it finished, as it was (the code tells why)
                    act = (task or {}).get("action") if isinstance(task, dict) else None
                    # (a multi-page edit whose lettering failed is not put back: its lines are written, its pages
                    # marked to be lettered again - `partial`, _edit_many)
                    kept = act in ("edit", "redo") and isinstance(err, Exception) and _was_done(status0, run, act) \
                        and not getattr(err, "partial", False)
                    # a refused history step (or an edit the core or this job's check refused before any write: _edit,
                    # _edit_many, check_fields) changed nothing: a project that is not finished keeps its state too
                    as_was = not kept and getattr(err, "unchanged", False) and isinstance(status0, dict) and status0.get("state")
                    if run is not None and run.box is not None:
                        try:   # (what was counted for the free group and surely not lettered)
                            run.box.own_back(getattr(err, "unchanged", False))
                        except Exception as e2:   # noqa: BLE001 (it stays counted)
                            say(f"the box record was not sent ({e2.__class__.__name__})")
                    try:
                        if kept:
                            _kept_done(run, cs, code, act, say, _state_kept(status0))
                        elif as_was:
                            _kept_as_was(run, status0, code, None if sess is None else lambda: detail_of(sess, job, run))
                        else:
                            _fail(run, cs, sess, job, ran, code, sentence, t, fields, say,
                                  note_code=PARTIAL_NOTE if getattr(err, "partial", False) else "")
                    except Exception as e2:   # noqa: BLE001
                        say(f"could not write the failed state ({e2.__class__.__name__})")
                    res.update(ok=False, state=_state_kept(status0) if kept else _as_was_state(status0) if as_was else "failed",
                               error_code=code)
                if hy4_base is not None:   # the core's own runner back (a warm container's next task may be Gemma's)
                    try:
                        sess.jobs.llm = hy4_base
                    except Exception as e:   # noqa: BLE001
                        say(f"putting the translator back failed ({e.__class__.__name__})")
                if hy4_client is not None:   # Hy4's counts: numbers only (no text, no key)
                    u = hy4_client.usage()
                    res["hy4"] = u
                    say(f"task {job}: hy4 {u['calls']} call(s), {u['failed']} failed, {u['refused']} refused, "
                        f"{u['tokens_in']} tokens in, {u['tokens_out']} out, {u['seconds']} s")
                if sess is not None:
                    try:
                        sess.close()        # a Session with its own runner stops the translator's server here
                    except Exception as e:   # noqa: BLE001
                        say(f"closing the session failed ({e.__class__.__name__})")
            finally:   # whatever happened above (a second interrupt included): no process and no file keeps the project
                if watch is not None:
                    watch.stop()
                _stop_translator(keep, say)  # the kept runner's server: its cache holds this task's prompts
                if mem is not None:
                    mem.close()             # the project's plaintext leaves memory here
                cs.ck = None                # ... and the project key (Python cannot wipe bytes: no reference stays)
                opened = None               # noqa: F841
    if err is not None and not isinstance(err, Exception) and not (watch is not None and watch.own and not watch.noted):
        raise err                       # InputCancellation, KeyboardInterrupt, SystemExit: after the wipe
    res["seconds"] = round(time.time() - t0, 1)
    say(f"task {job}: {res['state']} {res['error_code']} in {res['seconds']} s, {len(res['pushed'])} sent, "
        f"{len(res['deleted'])} removed; store: {cs.gets} read, {cs.puts} written, {cs.deletes} removed; "
        f"processor {sum(os.times()[:4]) - cpu0:.1f} s")
    return res


def _run_all(sess, job, run, watch, keep, say):
    """The core's run of a start or a ▶ Continue. A long run that ended with a fault of this service (no file or option of
    the person's, no Hy4 that is away, no end it gave itself) runs once more, in this container and from what is there, the
    translator's server started anew; the second fault is its end."""
    out = sess.run(job)
    if watch is None:
        return out
    for more in (True, False):
        if out.get("state") != "failed" or not run.long_run():
            break
        watch.wait(watch.long.tick / 2)   # (was it the interrupt that took a process from it?)
        code = error_code_of(out.get("error"))
        if not more or watch.why or code in BX_NOT_OURS or code == HY4_DOWN:
            break
        say(f"task {job}: failed ({code}); it runs once more")
        _stop_translator(keep, say)
        out = sess.run(job)
    return out


def _src_pages(root):
    """The project's pages in the pulled folder: its src/ pictures, counted as transapp.jobs.pages counts them (a lazy
    pull's empty stand-ins included: they carry the other pages' names)."""
    src = os.path.join(root, "src")
    if not os.path.isdir(src):
        return 0
    return len([f for f in os.listdir(src) if f.lower().endswith(PAGE_EXT)])


def _open_file(run, cs, sess, t, fields, cfg_t):
    """A project file (.willtoon) as this new project (deploy/openfile.py, imported only here: it needs the core), then
    its pages' ↶ / ↷ counted as every task counts them (their saved pages: `free`). -> the task's `pulled`."""
    from deploy import openfile   # noqa: PLC0415
    try:
        got = openfile.open_file(run, cs, sess, t, fields, cfg_t)
    except openfile.NotOpened as e:
        raise TaskError(e.code, str(e)) from None
    sess.keep_box_undo(used=run.box.box_used, standin=run.standin, names=crypt.names_key(cs.ck))
    return got


def _start_files(root):
    """What a start stores before its run: job.json, then every page picture (src/, in name order)."""
    return ["job.json"] + sorted(rel for rel in r2sync.walk(root) if rel.startswith("src/"))


def _start_unfinished(cs, t, fields):
    """A plain ▶ Continue (or the same start sent again) of a project whose start was cut off before all of its pages
    were stored, while its uploads are still there. Two signs: no page in the store (a project keeps at least one page,
    jobs.LAST_PAGE: also a project started before the start stored its pages first, whose job.json went up with the
    run's first progress), or a stored job.json whose run has not begun (`run_started` 0: the start stores job.json, then
    the pages, then runs; a cut between leaves some pages out, and a project whose run began has them all). Such a
    project could only fail (no_pages) or go on with pages missing, and the Worker sends no second start (409
    started_already), so this task does the start it never finished, as the stored job.json has it (its options, the
    style note among them, and its title). A start that failed by itself (a bad archive) fails again the same way, with
    its own code. -> (options, title), or None: any other task or project (a confirm, a who change, "Finish the rest",
    the switch of translator: as ever). Not covered: a start cut off before its job.json was stored (no_project)."""
    if "quote" in t or any(k in t for k in ("who_n", "finish_rest", "translator", "lang")) \
            or any(k in fields for k in ("who_pages", "finish", "translator", "quote_ok")):
        return None
    objs = cs.project_objects()
    if "job.json" not in objs:
        return None
    try:
        job = cs.read_sealed_json("job.json")
    except (crypt.CryptError, ValueError):
        return None
    if not isinstance(job, dict):
        return None
    if job.get("opening"):   # a project file that did not open: nothing of it is here to go on with
        raise _refusal("bad_task")
    if any(r.startswith("src/") for r in objs) and job.get("run_started"):
        return None   # (its pages are all stored: a plain continue)
    opts = job.get("options")
    if not isinstance(opts, dict) or not isinstance(job.get("title"), str) or r2sync.MANIFEST not in cs.upload_names():
        return None
    return opts, job["title"]


def _bill_there(run):
    """A start made again of a project that has a box record already (_strip_anew, cut off): the record is fetched."""
    objs = run.cs.project_objects()
    if BILL not in objs:
        return False
    run.base.update(run.cs.pull_project(run.root, {BILL: objs[BILL]})[1])
    return True


def _strip_anew(run, cs, sess, cfg):
    """A strip whose store has neither its pictures nor its pieces whole (longrun.old_cut): the start it had is made again
    from the uploads, with the stored job.json's options and title. The box rule's record stays: what is paid is paid.
    Without the uploads the task fails (no_uploads) before anything is read or lettered."""
    job = _read_json(os.path.join(run.root, "job.json"))
    opts, title = job.get("options"), job.get("title")
    if not isinstance(opts, dict) or not isinstance(title, str) or r2sync.MANIFEST not in cs.upload_names():
        raise TaskError("no_uploads", "a strip that is not whole, and its uploads are gone")
    files = cs.pull_inputs(PAGE_EXT, UPLOAD_EXT, max_bytes=inputs_cap(cfg))
    longrun.drop(run, [r for r in run.base if "/" in r])   # (cut off from here on, the next task makes the start again: _start_unfinished)
    was = run.root + ".was"
    os.rename(run.root, was)   # (a new project makes its folder itself)
    sess.new(files, opts, title, jid=run.job)
    if os.path.isfile(os.path.join(was, BILL)):
        os.replace(os.path.join(was, BILL), os.path.join(run.root, BILL))
    shutil.rmtree(was)
    run.push(_start_files(run.root))


def _was_done(status0, run, action=None):
    """Was the project finished when this task began? status.json says so; without one (lost), the job.json pulled.
    For a 🈂 / 🔎 redo (action "redo") also a project whose every page was lettered although its stored state is not
    "done" (its last task failed after the pages, or its container died: the Worker sends a redo only for a project not
    running): a redo that fails there leaves the project as it was, never a page whose files were taken away."""
    if isinstance(status0, dict) and status0.get("state"):
        if status0.get("state") in REST_OK:   # (🤖 / ✍ a project waiting for its lines is at rest as a finished one)
            return True
        n, d = status0.get("n_pages"), status0.get("n_done")
        return action == "redo" and isinstance(n, int) and isinstance(d, int) and 0 < n <= d
    return run is not None and isinstance(run.job0, dict) and run.job0.get("state") in REST_OK


def _state_kept(status0):
    """The state a failed edit / redo leaves (see _was_done): "done", or "failed" for a lettered project that was not."""
    if isinstance(status0, dict) and status0.get("state") == AWAITING:
        return AWAITING   # (🤖 / ✍ it goes on waiting for its lines)
    return "done" if not isinstance(status0, dict) or status0.get("state") in (None, "", "done") else "failed"


def _kept_done(run, cs, code, action, say, state="done"):
    """A failed edit / redo of a finished project: the project stays as it was before the task (nothing the run made is
    kept; the page puts the user's unsent lines back into its line list). When the run's progress writes reached the store
    already, the job.json and detail.enc it pulled go back (the detail with a new rev: never lower than one the page
    opened). status.json: `state` ("done"; "failed" for a lettered project that was not done, _was_done; "failed" also
    where the task's push stopped after a page's old picture had gone: ▶ Continue letters that page without a price), the
    failure's code in error_code, note_code "<action>_failed"."""
    if run is None:
        return
    if state == "done" and run.box is not None and run.box.v2 and run.pictures_lost():
        state = "failed"
    if cs.ck is not None:
        try:
            if "job.json" in run.sent and isinstance(run.job0, dict):
                cs.put_sealed_json("job.json", run.job0)
            if run.details and isinstance(run.old_detail, dict) and not run.detail_as_is:
                run.push_detail(run.old_detail, count=False)
            if run.box is not None:   # (it has ended: delivered again it runs nothing)
                run.box.failed_end()
        except Exception as e:   # noqa: BLE001
            say(f"putting the project back failed ({e.__class__.__name__})")
    run.write_status(state, note_code=action + "_failed", error_code=code, old_counts=True)


def _box_as_now(run, fresh=None):
    """The box rule, a confirm refused after the pull (its numbers are not this job's own count now, or the project
    does not wait for a quote): nothing of the project was changed, and status.json tells the project as its files
    are now - its own state and counts - with error_code quote_changed, so the next read gives the quote as it is. (A
    status.json left behind by a task that was cut off could else name a quote that no confirm can meet.) A project that
    waits gets its detail as its files are too (`fresh`() -> it). Only for a project at rest; -> was it written?"""
    box = run.box
    if box is None or not box.loaded or not run.root:
        return False
    job = _read_json(os.path.join(run.root, "job.json"))
    state = job.get("state") if isinstance(job, dict) else None
    if state not in REST_OK and state not in ("failed", "stopped"):
        return False
    if state == "failed":
        run.status_of(job)   # (its own error code: the project failed before this confirm came)
        return True
    with run.lock:
        waits = bool(box.unconfirmed())
    if state == AWAITING and not waits and job.get("held") and not job.get("awaiting"):
        state = "done"   # (the pages it waited for are confirmed since: a plain Continue letters them)
    if state == AWAITING and fresh is not None:
        try:
            run.renew_detail(fresh())
        except Exception as e:   # noqa: BLE001 (the status goes all the same: the quote can be confirmed)
            run.say(f"the fresh detail failed ({e.__class__.__name__})")
    note = _wait_note(job) if state == AWAITING else note_code_of(job.get("note"))
    run.write_status(state, note_code=note, error_code="quote_changed")
    return True


def _as_was_state(status0):
    """The state a refused task that changed nothing leaves (_kept_as_was): status0's own, but "failed" where status0
    names a task at work (its `open` mark, or an active state): that task was cut off before its end (N2)."""
    state0 = status0.get("state") or "failed"
    return "failed" if status0.get("open") == 1 or state0 in STATES_ACTIVE else state0


def _kept_as_was(run, status0, code="", fresh=None):
    """A refused task that changed nothing, of a project that is not finished (stopped, failed): a history step, an edit
    the core refused before writing, or an edit / redo whose sealed fields this job's own check refused (check_fields).
    status.json stays as it was (its state and codes; a new `updated` tells the page the task came back: the page then
    names no code, as the project's codes are its own earlier ones). The tab locks the history of such a page itself (a
    page waiting for the model), so a refused history step is rare."""
    if run is None:
        return
    if code == "quote_changed" and _box_as_now(run, fresh):
        return
    if _as_was_state(status0) != status0.get("state"):
        # status0 names a task at work - its `open` mark, or an active state an older pipeline left -
        # but no task runs beside this one (the Worker sends none while the project is busy): a task cut off before
        # its end. Written again, unmarked and with a fresh time, it showed the project "at work" for another
        # activeMinutes, then no_news. It becomes what the Worker already shows for it: failed, no_news.
        run.write_status("failed", error_code="quote_changed" if code == "quote_changed" else
                         status0.get("error_code") or "no_news", old_counts=True)
        return
    # (the box rule: a refused confirm says so in error_code, beside the state as it was; the Worker reads it)
    run.write_status(status0.get("state") or "failed", note_code=status0.get("note_code") or "",
                     error_code="quote_changed" if code == "quote_changed" else status0.get("error_code") or "",
                     old_counts=True)


def _fail(run, cs, sess, job, ran, code, sentence, t, fields, say, note_code=""):
    """The failed state in the store: with the project key, the sentence goes into the sealed job.json and detail.enc;
    the clear status.json gets the code only (and `note_code`: PARTIAL_NOTE for a multi-page edit whose lines were
    written before its lettering failed, so the page can tell it from a refusal). Without the key (the envelope did not
    open): status.json only."""
    if run is None:
        return   # the task did not even check: nothing names a project to write to
    if cs.ck is None:
        run.write_status("failed", error_code=code)
        return
    local = _read_json(os.path.join(run.root, "job.json")) if ran and run.root else None
    if local:
        box_end = ("failed", code) if run.box is not None else None
        try:   # (a page whose new lines have no picture yet: the old picture goes, ▶ Continue letters it)
            stale = run.drop_stale()
            if stale:
                say(f"{len(stale)} page(s) to be lettered again")
        except Exception as e:   # noqa: BLE001
            say(f"checking the pictures failed ({e.__class__.__name__})")
        try:   # keep what the run made so far (a later continue goes on from it), then the failed state over it
            run.push_end(sess, with_detail=False, box_end=box_end)
            box_end = None
        except Exception as e:   # noqa: BLE001
            say(f"pushing the partial work failed ({e.__class__.__name__})")
        if box_end is not None:
            try:   # the box rule, the push failed: only the lettered pictures the store has are counted, the pages
                # left without one are marked, and the record goes alone (the status tells the record the store has)
                run.box.close(*box_end)
                run.box.push_record()
            except Exception as e:   # noqa: BLE001
                say(f"the box record was not sent ({e.__class__.__name__})")
    job_obj = local
    if not isinstance(job_obj, dict):
        try:
            job_obj = cs.read_sealed_json("job.json")
        except Exception:   # noqa: BLE001
            job_obj = None
    if not isinstance(job_obj, dict):
        job_obj = {"id": job, "title": fields.get("title", ""), "options": t.get("options") or {}, "state": "failed",
                   "created": time.time(), **({"opening": 1} if "open" in t else {})}
    if local and run.strips is not None:
        job_obj = run.strips.told(job_obj, pages=run.saver is not None and run.large())
    job_obj.update(state="failed", progress=None, error=sentence[:600], updated=time.time())
    cs.put_sealed_json("job.json", job_obj)
    detail = None
    if local:
        try:
            detail = detail_of(sess, job, run)   # (a push that stopped half-way: only what the store has, R1)
        except Exception:   # noqa: BLE001
            detail = None
    if detail is None:
        try:
            detail = cs.read_sealed_json(r2sync.DETAIL)
        except Exception:   # noqa: BLE001
            detail = None
    if not isinstance(detail, dict):
        detail = {**job_obj, "pages": []}
    detail.update(state="failed", progress=None, error=sentence[:600])
    run.push_detail(detail)
    run.write_status("failed", note_code=note_code, error_code=code)


def main(argv=None):
    ap = argparse.ArgumentParser(prog="python -m deploy.pipeline", description="Run one cloud task against a local folder "
                                 "standing in for the bucket (a dry run of the cloud flow on one machine).")
    ap.add_argument("--bucket-dir", required=True, help="folder that holds the bucket folder")
    ap.add_argument("--bucket", default="willtoon")
    ap.add_argument("--key", required=True, help="the pipeline's private key (PEM file)")
    ap.add_argument("--mem-dir", required=True, help="the memory folder (tmpfs); tasks live in it and are wiped")
    ap.add_argument("--allow-disk", action="store_true", help="accept a --mem-dir that is not in memory (tests only)")
    ap.add_argument("--config", default=None)
    ap.add_argument("task", help="task JSON file")
    a = ap.parse_args(argv)
    from transapp import config   # noqa: PLC0415
    with open(a.task, encoding="utf-8") as f:
        task = json.load(f)
    with open(a.key, encoding="ascii") as f:
        keys = keys_from_text(f.read())
    # (a Hy4 project on this dry run: the dev machine's key file, read inside each request, fireworks.key_from_file)
    res = work(task, (r2sync.FolderClient(a.bucket_dir), a.bucket), config.load(a.config), keys,
               mem_dir=a.mem_dir, require_memory=not a.allow_disk,
               log=lambda *x: print(*x, file=sys.stderr, flush=True),
               hy4=lambda: fireworks.Client(fireworks.key_from_file()))
    print(json.dumps(res))
    return 0 if res.get("ok") else 1


if __name__ == "__main__":
    sys.exit(main())
