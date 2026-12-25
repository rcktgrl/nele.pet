import { createServer } from 'node:http';
import { Fail } from './db.js';

const SMALL = 8192, GHOST = 1000000, MAP = 5000000; // largest request bodies, in bytes

// At most `max` tries per address per hour, so names cannot be hoarded and codes cannot be guessed at speed.
function limiter(max) {
  const hits = new Map();
  return (who) => {
    const now = Date.now();
    if (hits.size > 10000) hits.clear();
    const list = (hits.get(who) ?? []).filter((t) => now - t < 3600000);
    if (list.length >= max) throw new Fail(429, 'Too many tries. Wait a while.');
    hits.set(who, [...list, now]);
  };
}

// JSON that is stored as text already.
class Raw { constructor(json) { this.json = json; } }

async function readJson(req, max) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    chunks.push(chunk);
    if ((size += chunk.length) > max) throw new Fail(413, 'Too much data.');
  }
  if (!size) return {};
  try { return Object(JSON.parse(Buffer.concat(chunks))); } catch { throw new Fail(400, 'Not valid JSON.'); }
}

export function createApp(store, data, { origins }) {
  const limits = { register: limiter(10), recover: limiter(20), paw: limiter(10), score: limiter(200), map: limiter(60), play: limiter(60) };

  const sharedRoutes = (kind) => ({
    [`GET /api/${kind}`]: () => ({ [kind]: data.shared(kind) }),
    [`GET /api/${kind}/:id`]: ({ args: [id] }) => new Raw(data.sharedOne(kind, id)),
    [`PUT /api/${kind}/:id`]: async ({ args: [mapId], body, key }) => {
      const { id } = store.who(key);
      limits.map(id);
      return data.share(id, kind, mapId, await body(MAP));
    },
  });

  const routes = {
    'GET /api/health': () => ({ ok: true }),
    'POST /api/register': async ({ body, ip }) => { limits.register(ip); return store.register((await body()).username); },
    'POST /api/recover': async ({ body, ip }) => { limits.recover(ip); return store.recover((await body()).code); },
    'GET /api/me': ({ key }) => ({ user: store.who(key) }),
    'PATCH /api/me': async ({ body, key }) => ({ user: store.rename(store.who(key).id, (await body()).username) }),
    'POST /api/recovery-code': ({ key }) => ({ recoveryCode: store.newCode(store.who(key).id) }),
    'POST /api/logout': ({ key }) => { store.who(key); store.logout(key); return { ok: true }; },

    'GET /api/scores/:game/:track': ({ args: [game, track], query }) => ({ scores: data.scores(game, track, { cars: query.get('cars'), user: query.get('user'), limit: query.get('limit') }) }),
    'GET /api/scores/:game': ({ args: [game], query }) => ({ scores: data.scoresOf(game, query.get('prefix')) }),
    'GET /api/score/:id': ({ args: [id] }) => ({ score: data.score(id) }),
    'POST /api/scores/:game/:track': async ({ args: [game, track], body, key }) => {
      const { id } = store.who(key);
      limits.score(id);
      return data.submit(id, game, track, await body(GHOST));
    },
    'GET /api/ghosts/:id': ({ args: [id] }) => ({ ghost: data.ghost(id) }),

    ...sharedRoutes('maps'),
    ...sharedRoutes('tracks'),

    'GET /api/points/:game': ({ args: [game] }) => ({ points: data.points(game) }),
    'POST /api/points/:game': async ({ args: [game], body, key }) => {
      const { id } = store.who(key);
      limits.score(id);
      return data.addPoints(id, game, (await body()).points);
    },

    'GET /api/plays': () => ({ plays: data.plays() }),
    'POST /api/plays/:game': ({ args: [game], ip }) => { limits.play(ip); return data.addPlay(game); },

    'GET /api/pawprints': ({ query }) => ({ pawprints: data.pawprints(query.get('limit')) }),
    'POST /api/pawprints': async ({ body, ip }) => { limits.paw(ip); return data.addPawprint(await body()); },
  };
  const table = Object.entries(routes).map(([name, run]) => {
    const [method, path] = name.split(' ');
    return { method, run, path: new RegExp(`^${path.replace(/:\w+/g, '([^/]+)')}$`) };
  });
  function find(method, path) {
    for (const r of table) {
      const m = r.method === method && r.path.exec(path);
      if (!m) continue;
      try { return { run: r.run, args: m.slice(1).map(decodeURIComponent) }; } catch { break; }
    }
    throw new Fail(404, 'Not found.');
  }

  return createServer(async (req, res) => {
    const headers = { 'content-type': 'application/json', 'cache-control': 'no-store', vary: 'Origin' };
    if (origins.includes(req.headers.origin)) {
      headers['access-control-allow-origin'] = req.headers.origin;
      headers['access-control-allow-headers'] = 'authorization, content-type';
      headers['access-control-allow-methods'] = 'GET, POST, PUT, PATCH';
    }
    const send = (status, answer) => { res.writeHead(status, headers); res.end(answer instanceof Raw ? answer.json : answer && JSON.stringify(answer)); };
    if (req.method === 'OPTIONS') return send(204);
    try {
      const [path, search] = req.url.split('?');
      const { run, args } = find(req.method, path);
      send(200, await run({
        args,
        query: new URLSearchParams(search),
        body: (max = SMALL) => readJson(req, max),
        key: req.headers.authorization?.replace(/^Bearer /, ''),
        // The server only listens locally, so this header comes from the Cloudflare tunnel.
        ip: req.headers['cf-connecting-ip'] ?? req.socket.remoteAddress,
      }));
    } catch (e) {
      if (!(e instanceof Fail)) console.error(e);
      send(e.status ?? 500, { error: e instanceof Fail ? e.message : 'Something went wrong.' });
    }
  });
}
