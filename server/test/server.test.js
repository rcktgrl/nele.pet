import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../app.js';
import { Fail, openStore } from '../db.js';

async function start() {
  const store = openStore(':memory:');
  const oldUser = async (token) => {
    if (token !== 'good') throw new Fail(401, 'no');
    return { id: 'old-1', username: 'Pumpkin' };
  };
  const server = createApp(store, { oldUser, origins: ['https://nele.pet'] });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const call = async (method, path, body, key) => {
    const res = await fetch(`http://127.0.0.1:${server.address().port}${path}`, {
      method, body: body && JSON.stringify(body), headers: key ? { authorization: `Bearer ${key}` } : {},
    });
    return { status: res.status, ...(await res.json()) };
  };
  return { store, call, stop: () => { server.close(); store.close(); } };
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

test('an old name is held, claimed once, and resettable by the owner', async () => {
  const { store, call, stop } = await start();
  assert.equal(store.reserve('old-1', 'Pumpkin'), true);
  assert.equal(store.reserve('old-1', 'Pumpkin'), false);
  assert.equal((await call('POST', '/api/register', { username: 'pumpkin' })).status, 409);
  assert.equal((await call('POST', '/api/claim', { token: 'bad' })).status, 401);
  const c = await call('POST', '/api/claim', { token: 'good' });
  assert.equal(c.user.oldId, 'old-1');
  assert.equal((await call('POST', '/api/claim', { token: 'good' })).status, 409);
  const code = store.resetCode('Pumpkin');
  assert.equal((await call('GET', '/api/me', undefined, c.key)).status, 401);
  assert.equal((await call('POST', '/api/recover', { code: c.recoveryCode })).status, 401);
  assert.equal((await call('POST', '/api/recover', { code })).status, 200);
  stop();
});

test('registering is rate limited', async () => {
  const { call, stop } = await start();
  for (let i = 0; i < 10; i++) await call('POST', '/api/register', { username: `user${i}` });
  assert.equal((await call('POST', '/api/register', { username: 'onemore' })).status, 429);
  stop();
});
