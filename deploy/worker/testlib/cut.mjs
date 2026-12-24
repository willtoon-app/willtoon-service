// SPDX-License-Identifier: AGPL-3.0-only
// A Worker call cut short: the Worker stopped in the middle of a call, or an outside service's answer never arrived.
// From one outside write of the call on, nothing more of the call happens (every later outside call of it fails too),
// so no clean-up code of the call can run, as when the Worker is gone.

/**
 * cutAt(w, pick, when) -> {end(), fired, writes}
 *   pick(what, n)   chooses the write that is the cut: what = "rpc/<function>" (the ledger), "<METHOD> <table>" (another
 *                   database write), "send" (the task to the GPU job), "put <key>" / "delete" (the file store);
 *                   n = the number of the write within this cut (1, 2, …)
 *   when            "before": the chosen write does not happen; "after": it happens and its answer never arrives
 * Reads pass until the cut and fail after it. end() puts the world back (always call it: try / finally).
 */
export function cutAt(w, pick, when = "after") {
  const saved = { supa: w.supa.handle, modal: w.modal.handle, put: w.r2.put, del: w.r2.delete, get: w.r2.get, head: w.r2.head,
    list: w.r2.list };
  const state = { fired: false, writes: 0, what: null };
  const gone = () => new Error("made-up cut: the call is gone");
  const write = async (what, go) => {
    if (state.fired) throw gone();
    state.writes++;
    if (!pick(what, state.writes)) return go();
    state.fired = true;
    state.what = what;
    if (when === "after") await go();
    throw gone();
  };
  const read = (go) => {
    if (state.fired) throw gone();
    return go();
  };
  w.supa.handle = function (u, init = {}) {
    const method = (init.method || "GET").toUpperCase();
    const table = new URL(String(u)).pathname.replace(/^\/rest\/v1\//, "");
    const go = () => saved.supa.call(this, u, init);
    if (method === "GET") return (async () => read(go))();
    return write(table.startsWith("rpc/") ? table : `${method} ${table}`, go);
  };
  w.modal.handle = function (...a) { return write("send", () => saved.modal.apply(this, a)); };
  w.r2.put = function (key, ...a) { return write(`put ${key}`, () => saved.put.call(this, key, ...a)); };
  w.r2.delete = function (...a) { return write("delete", () => saved.del.apply(this, a)); };
  for (const k of ["get", "head", "list"])
    w.r2[k] = function (...a) { return (async () => read(() => saved[k].apply(this, a)))(); };
  return {
    get fired() { return state.fired; },
    get writes() { return state.writes; },
    get what() { return state.what; },
    end() {
      w.supa.handle = saved.supa;
      w.modal.handle = saved.modal;
      w.r2.put = saved.put;
      w.r2.delete = saved.del;
      w.r2.get = saved.get;
      w.r2.head = saved.head;
      w.r2.list = saved.list;
    },
  };
}
