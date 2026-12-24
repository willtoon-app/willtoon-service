# SPDX-License-Identifier: AGPL-3.0-only
"""Every status.json a suite's pipeline writes, held to verify_stored's own check.

verify_stored.py is what a person runs over their own storage (web/security.html points to it). If its idea of a clear
status.json lags behind what the pipeline writes (`bx`, `tr_hy4`, `open`), it says FAIL on every such project: a false
alarm. A suite calls install() before its first task and problems() at its end:

    from tests import status_seen
    status_seen.install()
    ...
    seen, bad = status_seen.problems()
    check(seen and not bad, ...)
"""
import json

from deploy import r2sync, verify_stored

SEEN = []
_orig = None


def install():
    """Wrap ProjectStore.write_status (the pipeline's only status.json writer): note each object as the store gets it."""
    global _orig
    if _orig is not None:
        return
    _orig = r2sync.ProjectStore.write_status

    def write_status(self, obj):
        r = _orig(self, obj)   # (the store's own check first: a refused object is not a status.json that was written)
        SEEN.append(json.loads(json.dumps(obj)))
        return r
    r2sync.ProjectStore.write_status = write_status


def problems():
    """-> (the keys seen over all written status.json, [(why, the status), …] that verify_stored would FAIL)."""
    keys = set()
    bad = []
    for s in SEEN:
        keys |= set(s)
        why = verify_stored.clear_problem("ch", "status.json", s)
        if why:
            bad.append((why, s))
    return keys, bad
