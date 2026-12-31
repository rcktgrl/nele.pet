import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../app.js';
import { openStore } from '../db.js';
import { openData } from '../data.js';
import { importOld } from '../import.js';

async function start() {
  const store = openStore(':memory:');
  const data = openData(store.db);
  const server = createApp(store, data, { origins: ['https://nele.pet'] });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const call = async (method, path, body, key) => {
    const res = await fetch(`http://127.0.0.1:${server.address().port}${path}`, {
      method, body: body && JSON.stringify(body), headers: key ? { authorization: `Bearer ${key}` } : {},
    });
    return { status: res.status, ...(await res.json()) };
  };
  return { store, data, call, stop: () => { server.close(); store.close(); } };
}

test('register, recover on a second device, rename, log out', async () => {
  const { call, stop } = await start();
  const a = await call('POST', '/api/register', { username: 'Nele' });
  assert.equal(a.status, 200);
  assert.equal((await call('POST', '/api/register', { username: 'nele' })).status, 409);
  assert.equal((await call('POST', '/api/register', { username: 'a b' })).status, 400);
  const b = await call('POST', '/api/recover', { code: a.recoveryCode.toLowerCase().replaceAll('-', ' ') });
  assert.equal(b.user.id, a.user.id);
  assert.notEqual(b.key, a.key);
  assert.equal((await call('PATCH', '/api/me', { username: 'NELE' }, b.key)).user.username, 'NELE');
  await call('POST', '/api/logout', undefined, a.key);
  assert.equal((await call('GET', '/api/me', undefined, a.key)).status, 401);
  assert.equal((await call('GET', '/api/me', undefined, b.key)).status, 200);
  stop();
});

test('an old name is held until its player gets a code from the owner', async () => {
  const { store, call, stop } = await start();
  assert.equal(store.reserve('old-1', 'Pumpkin'), true);
  assert.equal(store.reserve('old-1', 'Pumpkin'), false);
  assert.equal((await call('POST', '/api/register', { username: 'pumpkin' })).status, 409);
  const first = await call('POST', '/api/recover', { code: store.resetCode('Pumpkin') });
  assert.equal(first.user.username, 'Pumpkin');
  const code = store.resetCode('Pumpkin');
  assert.equal((await call('GET', '/api/me', undefined, first.key)).status, 401);
  assert.equal((await call('POST', '/api/recover', { code })).status, 200);
  stop();
});

test('registering is rate limited', async () => {
  const { call, stop } = await start();
  for (let i = 0; i < 10; i++) await call('POST', '/api/register', { username: `user${i}` });
  assert.equal((await call('POST', '/api/register', { username: 'onemore' })).status, 429);
  stop();
});

test('best times: only faster ones count, names follow renames, ghosts load apart', async () => {
  const { call, stop } = await start();
  const a = await call('POST', '/api/register', { username: 'Nele' });
  const b = await call('POST', '/api/register', { username: 'Skully' });
  const at = '/api/scores/turborace/3:downtown-sprint';
  assert.equal((await call('POST', at, { timeMs: 90000 })).status, 401);
  assert.equal((await call('POST', at, { timeMs: 10 }, a.key)).status, 400);
  assert.equal((await call('POST', '/api/scores/nope/x', { timeMs: 90000 }, a.key)).status, 404);
  assert.deepEqual(await call('POST', at, { timeMs: 90000, car: '<b>Viper</b>', colour: '#22CC44', ghost: 'g\u00e4'.repeat(50000) }, a.key),
    { status: 200, improved: true, bestMs: 90000, rank: 1 });
  assert.equal((await call('POST', at, { timeMs: 95000 }, a.key)).improved, false);
  assert.equal((await call('POST', at, { timeMs: 80000 }, b.key)).rank, 1);
  await call('PATCH', '/api/me', { username: 'Pumpkin' }, a.key);
  const { scores } = await call('GET', `${at}?limit=5`);
  assert.deepEqual(scores.map((s) => [s.username, s.timeMs, s.hasGhost]), [['Skully', 80000, false], ['Pumpkin', 90000, true]]);
  assert.equal(scores[1].car, 'bViper/b');
  assert.equal((await call('GET', `/api/ghosts/${scores[1].id}`)).ghost, 'g\u00e4'.repeat(50000));
  assert.equal((await call('GET', `/api/ghosts/${scores[0].id}`)).status, 404);
  stop();
});

test('Reborn keeps one time per car', async () => {
  const { call, stop } = await start();
  const { key } = await call('POST', '/api/register', { username: 'Nele' });
  assert.equal((await call('POST', '/api/scores/reborn/jeff', { timeMs: 70000 }, key)).status, 400);
  await call('POST', '/api/scores/reborn/jeff', { timeMs: 70000, car: 'viper' }, key);
  await call('POST', '/api/scores/reborn/jeff', { timeMs: 80000, car: 'hatch' }, key);
  assert.equal((await call('GET', '/api/scores/reborn/jeff')).scores.length, 2);
  assert.equal((await call('GET', '/api/scores/reborn/jeff?cars=hatch,other')).scores[0].timeMs, 80000);
  assert.equal((await call('GET', '/api/scores/reborn/jeff?cars=hatch,viper')).scores.length, 2);
  assert.equal((await call('GET', '/api/scores/reborn/jeff?user=Nobody')).scores.length, 0);
  const { id, username } = (await call('GET', '/api/scores/reborn/jeff?cars=viper')).scores[0];
  assert.equal((await call('GET', `/api/scores/reborn/jeff?user=${username}`)).scores.length, 2);
  const { score } = await call('GET', `/api/score/${id}`);
  assert.deepEqual([score.track, score.car, score.timeMs, score.username], ['jeff', 'viper', 70000, username]);
  assert.equal((await call('GET', '/api/score/999')).status, 404);
  await call('POST', '/api/scores/reborn/week-2026-51', { timeMs: 60000, car: 'viper' }, key);
  await call('POST', '/api/scores/reborn/week-2026-52', { timeMs: 65000, car: 'viper' }, key);
  assert.deepEqual((await call('GET', '/api/scores/reborn?prefix=week-')).scores.map((s) => s.track), ['week-2026-52', 'week-2026-51']);
  stop();
});

test('maps can only be changed by their owner', async () => {
  const { store, data, call, stop } = await start();
  const a = await call('POST', '/api/register', { username: 'Nele' });
  const b = await call('POST', '/api/register', { username: 'Skully' });
  const map = { id: 'map-1', name: 'Hills', nodes: [], roads: [] };
  assert.equal((await call('PUT', '/api/maps/map-1', map)).status, 401);
  assert.equal((await call('PUT', '/api/maps/map-2', map, a.key)).status, 400);
  assert.equal((await call('PUT', '/api/maps/map-1', map, a.key)).status, 200);
  assert.equal((await call('PUT', '/api/maps/map-1', map, b.key)).status, 403);
  assert.equal((await call('GET', '/api/maps')).maps[0].author, 'Nele');
  assert.equal((await call('GET', '/api/maps/map-1')).name, 'Hills');
  data.importShared('maps', 'old', { ...map, id: 'old' }, '2026-06-12T16:42:22+00:00');
  assert.equal((await call('PUT', '/api/maps/old', { ...map, id: 'old' }, a.key)).status, 403);
  assert.equal(data.giveOldMaps(store.byName('Nele').id), 1);
  assert.equal((await call('PUT', '/api/maps/old', { ...map, id: 'old' }, a.key)).status, 200);
  stop();
});

test('the guestbook takes pawprints and can lose one', async () => {
  const { data, call, stop } = await start();
  assert.equal((await call('POST', '/api/pawprints', { name: 'Tiger' })).status, 400);
  const paw = await call('POST', '/api/pawprints', { name: 'Tiger', message: 'hi: hello' });
  assert.equal((await call('GET', '/api/pawprints')).pawprints[0].message, 'Tiger: hi: hello');
  assert.equal(paw.colour, null);
  const pink = await call('POST', '/api/pawprints', { name: 'Tiger', message: 'pink', colour: 'pink' });
  assert.equal((await call('GET', '/api/pawprints')).pawprints.find((p) => p.id === pink.id).colour, 'pink');
  const odd = await call('POST', '/api/pawprints', { name: 'Tiger', message: 'odd', colour: 'url(x)' });
  assert.equal(odd.colour, null);
  for (const p of [pink, odd]) data.removePawprint(p.id);
  assert.equal(data.removePawprint(paw.id), true);
  assert.equal((await call('GET', '/api/pawprints')).pawprints.length, 0);
  stop();
});

test('importing twice adds nothing twice and keeps players without a profile', async () => {
  const { store, data, stop } = await start();
  const tables = {
    arcade_names: [{ id: 'o1', username: 'Nele' }],
    turborace_leaderboard: [
      { user_id: 'o1', username: 'Nele', track_id: '3:x', time_ms: 90000, car_name: 'Viper GT', car_hex: '#ffffff', ghost_data: { frames: [] }, created_at: '2026-03-18T00:38:15+00:00' },
      { user_id: 'o2', username: 'Kikami', track_id: '3:x', time_ms: 95000, created_at: '2026-03-18T00:38:15+00:00' }],
    reborn_laps: [], drive_custom_maps: [{ map_id: 'm', map_data: { id: 'm', name: 'M' }, updated_at: '2026-06-12T16:42:22+00:00' }],
    turborace_custom_tracks: [{ track_id: 't', track_data: { id: 't', name: 'T', wp: [] }, updated_at: '2026-06-12T16:42:22+00:00' }],
    pawprints: [{ id: 'p', message: 'a: b', created_at: '2025-05-12T12:00:00' }],
  };
  const read = async (t) => tables[t];
  assert.deepEqual(await importOld(store, data, read), { names: 2, times: 2, maps: 1, tracks: 1, pawprints: 1, skipped: [] });
  assert.deepEqual(await importOld(store, data, read), { names: 0, times: 0, maps: 0, tracks: 0, pawprints: 0, skipped: [] });
  assert.deepEqual(data.scores('turborace', '3:x').map((s) => s.username), ['Nele', 'Kikami']);
  assert.equal(data.pawprints()[0].created_at, '2025-05-12T12:00:00.000Z');
  stop();
});

test('tracks are shared like maps, but apart from them', async () => {
  const { call, stop } = await start();
  const { key } = await call('POST', '/api/register', { username: 'Nele' });
  const track = { id: 'custom-1', name: 'Spa', wp: [[0, 0], [1, 0], [1, 1]] };
  assert.equal((await call('PUT', '/api/maps/custom-1', track, key)).status, 400);
  assert.equal((await call('PUT', '/api/tracks/custom-1', track, key)).status, 200);
  assert.equal((await call('PUT', '/api/maps/custom-1', { ...track, nodes: [], roads: [] }, key)).status, 403);
  assert.equal((await call('GET', '/api/maps')).maps.length, 0);
  assert.equal((await call('GET', '/api/tracks')).tracks[0].author, 'Nele');
  assert.deepEqual((await call('GET', '/api/tracks/custom-1')).wp, track.wp);
  stop();
});

test('Bomber points add up', async () => {
  const { call, stop } = await start();
  const { key } = await call('POST', '/api/register', { username: 'Nele' });
  assert.equal((await call('POST', '/api/points/bomber', { points: 50 })).status, 401);
  assert.equal((await call('POST', '/api/points/bomber', { points: -5 }, key)).status, 400);
  await call('POST', '/api/points/bomber', { points: 50 }, key);
  assert.equal((await call('POST', '/api/points/bomber', { points: 25 }, key)).total, 75);
  assert.deepEqual((await call('GET', '/api/points/bomber')).points, [{ username: 'Nele', total: 75 }]);
  stop();
});

test('plays are counted per game, only for games that exist', async () => {
  const { call, stop } = await start();
  assert.deepEqual((await call('GET', '/api/plays')).plays, {});
  await call('POST', '/api/plays/turborace');
  await call('POST', '/api/plays/turborace');
  await call('POST', '/api/plays/bomberman');
  assert.equal((await call('POST', '/api/plays/nonsense')).status, 404);
  assert.deepEqual((await call('GET', '/api/plays')).plays, { turborace: 2, bomberman: 1 });
  stop();
});
