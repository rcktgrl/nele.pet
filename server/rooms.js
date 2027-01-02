// Online rooms over WebSocket: passes messages between the players in a room and keeps the list of who is there.
// Nothing is stored, and players never see each other's address.
//
// wss://<host>/api/rooms/<room>?key=<player's random id>&secret=<only this player knows it>
//   player -> server   {e, p}  message for everyone else, with o: [keys] only for those      {t}  my entry in the player list (null: none)
//   server -> player   {e, p}  message from someone           {s}  the whole list, on joining   {k, m}  one entry changed (m null: left)
import { WebSocketServer } from 'ws';

const ROOM = /^[A-Za-z0-9_.:-]{1,100}$/;
const KEY = /^[A-Za-z0-9_-]{1,64}$/;

export function attachRooms(server, { origins, maxPlayers = 32, maxLooking = 200, maxSockets = 500, maxPerAddress = 40, perSecond = 200, beat = 30000 }) {
  const wss = new WebSocketServer({ noServer: true, maxPayload: 512 * 1024, perMessageDeflate: false });
  const rooms = new Map(); // room name -> Map(key -> socket)
  const perAddress = new Map();

  function tell(room, message, except, only) {
    const text = JSON.stringify(message);
    for (const [key, s] of room) {
      if (s === except || only && !only.includes(key) || s.readyState !== s.OPEN) continue;
      if (s.bufferedAmount > 2000000) s.terminate(); // hopelessly behind
      else s.send(text);
    }
  }

  function join(ws, name, key, secret, ip) {
    let room = rooms.get(name);
    if (!room) rooms.set(name, room = new Map());
    const before = room.get(key);
    // Everyone in the room can see a key, so only the secret lets a player come back as themselves.
    if (before && before.secret !== secret) return ws.close(4004, 'someone else has that id');
    // Everyone who looks at a game's list of open rooms sits in its '<game>:open' room.
    if (!before && room.size >= (name.endsWith(':open') ? maxLooking : maxPlayers)) return ws.close(4003, 'room full');
    ws.secret = secret;
    ws.entry = before?.entry ?? null; // a player who reconnects keeps their place in the list
    room.set(key, ws);
    before?.terminate();
    perAddress.set(ip, (perAddress.get(ip) ?? 0) + 1);

    ws.alive = true;
    let budget = perSecond * 2, last = Date.now();
    ws.on('pong', () => { ws.alive = true; });
    ws.on('error', () => {});
    ws.on('message', (raw) => {
      const now = Date.now();
      budget = Math.min(perSecond * 2, budget + (now - last) * perSecond / 1000) - 1;
      last = now;
      if (budget < 0) return ws.close(4008, 'too many messages');
      let m;
      try { m = JSON.parse(raw); } catch { return ws.close(4000, 'not JSON'); }
      if (typeof m?.e === 'string') tell(room, { e: m.e, p: m.p }, ws, Array.isArray(m.o) ? m.o.slice(0, maxPlayers) : null);
      else if (m && 't' in m) {
        if (JSON.stringify(m.t).length > 16384) return ws.close(4000, 'entry too big');
        ws.entry = m.t;
        tell(room, { k: key, m: m.t });
      }
    });
    ws.on('close', () => {
      const n = perAddress.get(ip) - 1;
      if (n) perAddress.set(ip, n); else perAddress.delete(ip);
      if (room.get(key) !== ws) return; // replaced by a reconnect
      room.delete(key);
      if (!room.size) rooms.delete(name);
      else if (ws.entry) tell(room, { k: key, m: null });
    });
    ws.send(JSON.stringify({ s: Object.fromEntries([...room].filter(([, s]) => s.entry).map(([k, s]) => [k, s.entry])) }));
  }

  server.on('upgrade', (req, socket, head) => {
    const refuse = (why) => socket.end(`HTTP/1.1 ${why}\r\nConnection: close\r\n\r\n`);
    socket.on('error', () => {});
    let name, key, secret;
    try {
      const url = new URL(req.url, 'http://x');
      if (url.pathname.startsWith('/api/rooms/')) name = decodeURIComponent(url.pathname.slice(11));
      key = url.searchParams.get('key');
      secret = url.searchParams.get('secret');
    } catch { /* refused below */ }
    if (!ROOM.test(name ?? '') || !KEY.test(key ?? '') || !KEY.test(secret ?? '')) return refuse('400 Bad Request');
    if (!origins.includes(req.headers.origin)) return refuse('403 Forbidden');
    const ip = req.headers['cf-connecting-ip'] ?? req.socket.remoteAddress;
    if (wss.clients.size >= maxSockets || (perAddress.get(ip) ?? 0) >= maxPerAddress) return refuse('503 Service Unavailable');
    wss.handleUpgrade(req, socket, head, (ws) => join(ws, name, key, secret, ip));
  });

  // Finds players whose connection died silently, and keeps idle ones open through Cloudflare.
  const timer = setInterval(() => {
    for (const ws of wss.clients) {
      if (!ws.alive) { ws.terminate(); continue; }
      ws.alive = false;
      ws.ping();
    }
  }, beat);
  timer.unref();
  return { close() { clearInterval(timer); for (const ws of wss.clients) ws.close(1001, 'server restarting'); } };
}
