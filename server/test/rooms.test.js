import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { WebSocket as Socket } from 'ws';
import { attachRooms } from '../rooms.js';
import { createRooms } from '../../games/scripts/rooms.js';

// The browser helper, as if it ran on nele.pet
globalThis.WebSocket = class extends Socket { constructor(url) { super(url, { origin: 'https://nele.pet' }); this.on('error', () => {}); /* browsers only log these */ } };

async function start(options) {
  const server = createServer();
  const service = attachRooms(server, { origins: ['https://nele.pet'], ...options });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const url = `ws://127.0.0.1:${server.address().port}/api/rooms`;
  const rooms = createRooms(url), channels = [], open = rooms.channel;
  rooms.channel = (...args) => { const ch = open(...args); channels.push(ch); return ch; };
  return { url, rooms, stop: () => { for (const ch of channels) ch.unsubscribe(); service.close(); server.closeAllConnections(); server.close(); } };
}
async function until(check, what) {
  for (let i = 0; i < 300; i++) { if (check()) return; await new Promise((r) => setTimeout(r, 10)); }
  assert.fail(`waited too long: ${what}`);
}
// Joins the way the games do
async function join(rooms, room, id) {
  const p = { id, got: [], joined: [], left: [], subscribed: 0 };
  p.ch = rooms.channel(room, { config: { broadcast: { self: false }, presence: { key: id } } })
    .on('broadcast', { event: 'move' }, ({ payload }) => p.got.push(payload))
    .on('presence', { event: 'join' }, ({ newPresences }) => p.joined.push(...newPresences.map((x) => x.id)))
    .on('presence', { event: 'leave' }, ({ leftPresences }) => p.left.push(...leftPresences.map((x) => x.id)));
  await new Promise((resolve, reject) => p.ch.subscribe((status, error) => {
    if (status === 'SUBSCRIBED') { p.subscribed++; p.ch.track({ id }).then(resolve); } else if (status === 'CHANNEL_ERROR') reject(error);
  }));
  p.here = () => Object.values(p.ch.presenceState()).flat().map((x) => x.id).sort().join();
  return p;
}

test('players see each other, messages reach only the others in the same room, leaving is noticed', async () => {
  const { rooms, stop } = await start();
  const [a, b, c] = [await join(rooms, 'bomberman:ABCD', 'a'), await join(rooms, 'bomberman:ABCD', 'b'), await join(rooms, 'bomberman:WXYZ', 'c')];
  await until(() => a.here() === 'a,b' && b.here() === 'a,b' && c.here() === 'c', 'lists');
  for (let i = 0; i < 50; i++) a.ch.send({ type: 'broadcast', event: 'move', payload: i });
  await until(() => b.got.length === 50, 'messages');
  assert.deepEqual(b.got, Array.from({ length: 50 }, (_, i) => i));
  assert.equal(a.got.length + c.got.length, 0);
  await b.ch.untrack();
  await until(() => a.here() === 'a', 'untrack');
  await b.ch.track({ id: 'b' });
  await until(() => a.here() === 'a,b', 'track again');
  await rooms.removeChannel(b.ch);
  await until(() => a.here() === 'a', 'leaving');
  assert.deepEqual(a.left, ['b', 'b']);
  stop();
});

test('a message for some players reaches only them', async () => {
  const { rooms, stop } = await start();
  const [a, b, c, d] = await Promise.all(['a', 'b', 'c', 'd'].map((id) => join(rooms, 'x:1', id)));
  await until(() => a.here() === 'a,b,c,d', 'list');
  a.ch.send({ event: 'move', payload: 1, to: ['c'] });
  a.ch.send({ event: 'move', payload: 2, to: ['b', 'c', 'nobody'] });
  a.ch.send({ event: 'move', payload: 3, to: [] });
  a.ch.send({ event: 'move', payload: 4 });
  await until(() => [b, c, d].every((p) => p.got.includes(4)), 'messages');
  assert.deepEqual([b.got, c.got, d.got, a.got], [[2, 4], [1, 2, 4], [4], []]);
  stop();
});

test('a dropped connection comes back by itself', async () => {
  const { rooms, stop } = await start();
  const [a, b] = [await join(rooms, 'x:1', 'a'), await join(rooms, 'x:1', 'b')];
  await until(() => a.here() === 'a,b', 'lists');
  b.ch.ws.terminate();
  await until(() => b.subscribed === 2 && a.here() === 'a,b' && b.here() === 'a,b', 'rejoin');
  a.ch.send({ event: 'move', payload: 'hi' });
  await until(() => b.got.length === 1, 'message after rejoin');
  stop();
});

test('nobody can take over a player, crowd a room, flood it or come from another site', async () => {
  const { url, rooms, stop } = await start({ maxPlayers: 2, perSecond: 20 });
  const a = await join(rooms, 'x:1', 'a');
  await assert.rejects(join(rooms, 'x:1', 'a'));
  const b = await join(rooms, 'x:1', 'b');
  await assert.rejects(join(rooms, 'x:1', 'c'), /full/);
  await until(() => a.here() === 'a,b', 'a is still there');
  let closed;
  b.ch.status = (s) => { closed = s; };
  for (let i = 0; i < 100; i++) b.ch.send({ event: 'move', payload: i });
  await until(() => closed === 'CHANNEL_ERROR' && a.here() === 'a', 'flooder removed');
  const refused = (u, origin) => new Promise((r) => { new Socket(u, { origin }).on('error', (e) => r(e.message)); });
  assert.match(await refused(`${url}/x:1?key=z&secret=z`, 'https://evil.example'), /403/);
  assert.match(await refused(`${url}/x:1?key=z`, 'https://nele.pet'), /400/);
  assert.match(await refused(`${url}/%2F?key=z&secret=z`, 'https://nele.pet'), /400/);
  stop();
});

test('a silent connection is dropped after two beats', async () => {
  const { url, rooms, stop } = await start({ beat: 60 });
  const a = await join(rooms, 'x:1', 'a');
  const dead = new Socket(`${url}/x:1?key=dead&secret=s`, { origin: 'https://nele.pet', autoPong: false });
  dead.on('open', () => dead.send(JSON.stringify({ t: { id: 'dead' } })));
  await until(() => a.joined.includes('dead') && a.left.includes('dead'), 'dead player removed');
  assert.equal(a.here(), 'a');
  stop();
});
