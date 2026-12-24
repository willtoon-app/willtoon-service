# SPDX-License-Identifier: AGPL-3.0-only
"""Which model translates a project (hosted service only): "gemma" (this app's own model, the default) or "hy4"
(Hy4 through the Fireworks API; deploy/fireworks.py). The choice is a project option (job.json options.translator,
written only when it is not the default, so every other project's options stay as they were), and every translation
of the project reads it: the first run, a page's and a line's re-translation, an added box, "Finish the rest" (the hosted
job routes them: deploy/pipeline.py). Lines a person's own AI agent or the person writes are not this app's (who.py).

The choice is offered only where config.toml [features] translators names more than "gemma" (the hosted GPU container
sets TRANSAPP_FEATURES_TRANSLATORS="gemma hy4"); everywhere else (the app on a person's own computer) a project always
translates with the app's own model and a request for another one is refused."""

CHOICES = ("gemma", "hy4")
DEFAULT = "gemma"


def offered(cfg):
    """The choices this app offers, in CHOICES order; ("gemma",) = no choice (the default)."""
    v = ((cfg or {}).get("features") or {}).get("translators")
    if isinstance(v, str):
        v = v.replace(",", " ").split()
    names = set(v) if isinstance(v, (list, tuple, set)) else set()
    return tuple(c for c in CHOICES if c == DEFAULT or c in names)


def on(cfg):
    return len(offered(cfg)) > 1


def resolve(o, form, cfg):
    """Jobs.resolve_options' part: options.translator (given > settings form.translator > "gemma"). -> {} for the
    default, {"translator": name} otherwise. A choice this app does not offer is refused (ValueError); a saved default
    that is no longer offered falls back to "gemma"."""
    o = o if isinstance(o, dict) else {}
    form = form if isinstance(form, dict) else {}
    have = offered(cfg)
    v = o.get("translator")
    if v is None or v == "":
        v = form.get("translator") if form.get("translator") in have else DEFAULT
    elif v not in have:
        raise ValueError("translator: " + (" or ".join(have) if len(have) > 1 else
                                           "this app translates with its own model only (gemma)"))
    return {} if v == DEFAULT else {"translator": v}


def of(job):
    """A project's translator: its options.translator when known, else "gemma" (every project from before the choice)."""
    v = (((job or {}).get("options") or {}) if isinstance(job, dict) else {}).get("translator")
    return v if v in CHOICES else DEFAULT
