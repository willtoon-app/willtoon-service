// SPDX-License-Identifier: AGPL-3.0-only
// Stand-ins for the Workers runtime pieces the relay uses, so its tests run in plain Node: WebSocketPair (two linked
// ends), WebSocketRequestResponsePair, a Response that accepts status 101 + webSocket, and a Durable Object namespace
// whose objects get a state with the WebSocket Hibernation API (acceptWebSocket, getWebSockets, attachments of at most
// 16 384 bytes) and a storage that records every touch (the relay must never touch it).

const NodeResponse = globalThis.Response;
class WorkersResponse extends NodeResponse {
  constructor(body, init) {
    if (init && init.status === 101) {
      super(null, { ...init, status: 200 });
      this.upgraded = true;
      this.webSocket = init.webSocket;
    } else super(body, init);
  }

  get status() {
    return this.upgraded ? 101 : super.status;
  }
}
globalThis.Response = WorkersResponse;

const ATTACHMENT_MAX = 16384;

/** One end of a WebSocketPair. The client end behaves like a browser socket; the server end belongs to a room. */
export class FakeEnd {
  constructor() {
    this.peer = null;
    this.state = null;   // set when a room accepts this end
    this.listeners = { message: [], close: [] };
    this.queue = [];
    this.closed = false;
    this.attachment = null;
    this.sent = [];      // every frame this end sent (tests search them)
  }

  addEventListener(type, fn) {
    (this.listeners[type] = this.listeners[type] || []).push(fn);
    if (type === "message" && this.queue.length) {
      const q = this.queue.splice(0);
      queueMicrotask(() => q.forEach((d) => this._emit("message", { data: d })));
    }
    if (type === "close" && this.closedBeforeListening) {   // closed by the room before the page listened
      const ev = this.closedBeforeListening;
      this.closedBeforeListening = null;
      queueMicrotask(() => this._emit("close", ev));
    }
  }

  _emit(type, ev) {
    for (const fn of this.listeners[type] || []) fn(ev);
  }

  send(data) {
    if (this.closed) throw new Error("the socket is closed");
    this.sent.push(data);
    const p = this.peer;
    queueMicrotask(() => p._deliver(data));
  }

  _deliver(data) {
    if (this.closed) return;
    if (this.state) this.state._message(this, data);
    else if (this.listeners.message.length) this._emit("message", { data });
    else this.queue.push(data);
  }

  close(code = 1000, reason = "") {
    if (this.closed) return;
    this.closed = true;
    this.closeCode = code;
    const p = this.peer;
    queueMicrotask(() => p._closed(code, reason));
  }

  _closed(code, reason) {
    if (this.closed) return;
    this.closed = true;
    this.closeCode = code;
    if (this.state) this.state._close(this, code, reason);
    else if (this.listeners.close.length) this._emit("close", { code, reason });
    else this.closedBeforeListening = { code, reason };
  }

  serializeAttachment(v) {
    if (JSON.stringify(v).length > ATTACHMENT_MAX) throw new Error("attachment over 16 384 bytes");
    this.attachment = structuredClone(v);
  }

  deserializeAttachment() {
    return this.attachment === null ? null : structuredClone(this.attachment);
  }
}

globalThis.WebSocketPair = function WebSocketPair() {
  const client = new FakeEnd();
  const server = new FakeEnd();
  client.peer = server;
  server.peer = client;
  return { 0: client, 1: server };
};

globalThis.WebSocketRequestResponsePair = class {
  constructor(request, response) {
    this.request = request;
    this.response = response;
  }
};

export class FakeState {
  constructor() {
    this.sockets = [];
    this.obj = null;
    this.auto = null;
    this.storageTouches = [];
    const touches = this.storageTouches;
    this.storage = new Proxy({}, { get: (t, k) => { touches.push(String(k)); return () => undefined; } });
  }

  acceptWebSocket(ws) {
    ws.state = this;
    this.sockets.push(ws);
  }

  getWebSockets() {
    return this.sockets.filter((w) => !w.closed);
  }

  setWebSocketAutoResponse(pair) {
    this.auto = pair;
  }

  _message(ws, data) {
    if (this.auto && data === this.auto.request) return ws.send(this.auto.response);
    this.obj.webSocketMessage(ws, data);
  }

  _close(ws, code, reason) {
    this.obj.webSocketClose(ws, code, reason, true);
  }
}

/** env.TABS: idFromName -> get -> stub.fetch, one object per name; evict() starts a new object on the same state, as
 *  Cloudflare does after hibernation (memory gone, sockets and their attachments kept). */
export class FakeNamespace {
  constructor(Cls, env, onCreate) {
    this.Cls = Cls;
    this.env = env;
    this.onCreate = onCreate;
    this.rooms = new Map();
  }

  idFromName(name) {
    return { name };
  }

  get(id) {
    return { fetch: (req) => this.room(id.name).fetch(req) };
  }

  _make(name, state) {
    const r = new this.Cls(state, this.env);
    state.obj = r;
    if (this.onCreate) this.onCreate(r);
    this.rooms.set(name, r);
    return r;
  }

  room(name) {
    return this.rooms.get(name) || this._make(name, new FakeState());
  }

  evict(name) {
    return this._make(name, this.rooms.get(name).state);
  }
}
