import { createServer } from 'node:http';
import { Fail } from './db.js';

const MAX_BODY = 8192;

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

async function readJson(req) {
  let text = '';
  for await (const chunk of req) {
    text += chunk;
    if (text.length > MAX_BODY) throw new Fail(413, 'Too much data.');
  }
  if (!text) return {};
  try { return Object(JSON.parse(text)); } catch { throw new Fail(400, 'Not valid JSON.'); }
}

export function createApp(store, { oldUser, origins }) {
  const limits = { register: limiter(10), recover: limiter(20), claim: limiter(20) };

  const routes = {
    'GET /api/health': () => ({ ok: true }),
    'POST /api/register': async ({ body, ip }) => { limits.register(ip); return store.register((await body()).username); },
    'POST /api/recover': async ({ body, ip }) => { limits.recover(ip); return store.recover((await body()).code); },
    'POST /api/claim': async ({ body, ip }) => {
      limits.claim(ip);
      const { token } = await body();
      if (typeof token !== 'string' || !token) throw new Fail(400, 'Missing token.');
      const old = await oldUser(token);
      return store.claim(old.id, old.username);
    },
    'GET /api/me': ({ key }) => ({ user: store.who(key) }),
    'PATCH /api/me': async ({ body, key }) => ({ user: store.rename(store.who(key).id, (await body()).username) }),
    'POST /api/recovery-code': ({ key }) => ({ recoveryCode: store.newCode(store.who(key).id) }),
    'POST /api/logout': ({ key }) => { store.who(key); store.logout(key); return { ok: true }; },
  };

  return createServer(async (req, res) => {
    const headers = { 'content-type': 'application/json', 'cache-control': 'no-store', vary: 'Origin' };
    if (origins.includes(req.headers.origin)) {
      headers['access-control-allow-origin'] = req.headers.origin;
      headers['access-control-allow-headers'] = 'authorization, content-type';
      headers['access-control-allow-methods'] = 'GET, POST, PATCH';
    }
    const send = (status, data) => { res.writeHead(status, headers); res.end(data && JSON.stringify(data)); };
    if (req.method === 'OPTIONS') return send(204);
    try {
      const route = routes[`${req.method} ${req.url.split('?')[0]}`];
      if (!route) throw new Fail(404, 'Not found.');
      send(200, await route({
        body: () => readJson(req),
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
