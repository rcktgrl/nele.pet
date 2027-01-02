/**
 * Online rooms on arcade.nele.pet (server/rooms.js).
 *
 * Answers to the same calls the games used on Supabase channels, so a game only swaps
 * `supabase.channel(...)` for `rooms.channel(...)`:
 *   channel(name, { config: { presence: { key } } }), .on('broadcast' | 'presence', { event }, cb),
 *   .subscribe(cb), .send({ type: 'broadcast', event, payload }), .track(entry), .untrack(),
 *   .presenceState(), .unsubscribe(), and rooms.removeChannel(channel).
 * New: .send({ event, payload, to: [keys] }) reaches only those players.
 * Your own messages do not come back to you. A lost connection is picked up again by itself.
 */
const FIRST_TRY_MS = 10000;
const RETRY_MS = [300, 1000, 2000, 4000, 8000, 8000, 8000];

class Channel {
  constructor(url, name, config) {
    this.key = config?.presence?.key || crypto.randomUUID();
    this.url = `${url}/${encodeURIComponent(name)}?key=${encodeURIComponent(this.key)}&secret=${crypto.randomUUID()}`;
    this.handlers = [];
    this.list = {};
    this.entry = null;
    this.tries = 0;
    this.joined = false;
    this.done = false;
  }

  on(type, filter, cb) {
    this.handlers.push({ type, event: filter?.event ?? '*', cb });
    return this;
  }

  emit(type, event, data) {
    for (const h of this.handlers) if (h.type === type && (h.event === event || h.event === '*')) h.cb(data);
  }

  subscribe(cb = () => {}) {
    this.status = cb;
    this.connect();
    return this;
  }

  connect() {
    const ws = this.ws = new WebSocket(this.url);
    const timer = setTimeout(() => ws.close(), FIRST_TRY_MS);
    ws.onmessage = ({ data }) => {
      if (ws !== this.ws || this.done) return;
      const m = JSON.parse(data);
      if (m.e !== undefined) this.emit('broadcast', m.e, { type: 'broadcast', event: m.e, payload: m.p });
      else if (m.s) {
        clearTimeout(timer);
        this.joined = true;
        this.tries = 0;
        if (this.entry) ws.send(JSON.stringify({ t: this.entry }));
        this.status('SUBSCRIBED');
        this.update(m.s);
      } else if (m.k) {
        const next = { ...this.list };
        if (m.m) next[m.k] = m.m; else delete next[m.k];
        this.update(next);
      }
    };
    ws.onclose = ({ code }) => {
      clearTimeout(timer);
      if (ws !== this.ws || this.done) return;
      const wait = RETRY_MS[this.tries++];
      // 4000 and up: the server turned us away on purpose
      if (!this.joined || code >= 4000 || wait === undefined) {
        this.done = true;
        this.status('CHANNEL_ERROR', new Error(code === 4003 ? 'That room is full.' : 'Could not reach the room.'));
      } else this.retry = setTimeout(() => this.connect(), wait);
    };
  }

  update(next) {
    const old = this.list;
    this.list = next;
    for (const key of Object.keys(old)) if (!next[key]) this.emit('presence', 'leave', { event: 'leave', key, leftPresences: [old[key]] });
    for (const key of Object.keys(next)) if (!old[key]) this.emit('presence', 'join', { event: 'join', key, newPresences: [next[key]] });
    this.emit('presence', 'sync', { event: 'sync' });
  }

  presenceState() {
    return Object.fromEntries(Object.entries(this.list).map(([key, entry]) => [key, [entry]]));
  }

  push(message) {
    if (this.done || this.ws?.readyState !== WebSocket.OPEN) return false;
    this.ws.send(JSON.stringify(message));
    return true;
  }

  async send({ event, payload, to }) {
    return this.push({ e: event, p: payload, o: to }) ? 'ok' : 'error';
  }

  async track(entry) {
    this.entry = entry;
    return this.push({ t: entry }) ? 'ok' : 'error';
  }

  async untrack() {
    this.entry = null;
    return this.push({ t: null }) ? 'ok' : 'error';
  }

  async unsubscribe() {
    if (this.done) return 'ok';
    this.done = true;
    clearTimeout(this.retry);
    this.ws?.close(1000);
    this.status?.('CLOSED');
    return 'ok';
  }
}

export function createRooms(url = 'wss://arcade.nele.pet/api/rooms') {
  return {
    channel: (name, options) => new Channel(url, name, options?.config),
    removeChannel: (channel) => channel.unsubscribe(),
  };
}

export const rooms = createRooms();
