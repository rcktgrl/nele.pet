/* Arcade account smoke test: the login page and the games that use it, in headless Chromium against a local arcade server.
   Usage: node test/arcade-smoke.mjs [login] [bomber] [f3] [f3guest] [editor] [mesa] [mesaguest] [reborn] [rebornrooms] [unleashed]   (all without names; needs "npm ci" here and in server/)
   ARCADE_SEED=<arcade.db>: start from a copy of that database. Nothing reaches the live server. Screenshots: test-results/arcade */
/* global GAME, game */
import { spawn } from 'node:child_process';
import { copyFile, mkdir, mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import assert from 'node:assert/strict';
import { ROOT, launch, openGame, serve } from './rmr/lib.mjs';

const wanted = process.argv.slice(2), OUT = join(ROOT, 'test-results/arcade');
const site = await serve(), dir = await mkdtemp(join(tmpdir(), 'arcade-')), port = 20000 + process.pid % 20000;
if (process.env.ARCADE_SEED) await copyFile(process.env.ARCADE_SEED, join(dir, 'arcade.db'));
const server = spawn(process.execPath, ['--no-warnings', 'server.js'], { cwd: join(ROOT, 'server'), env: { ...process.env, ARCADE_DATA: dir, PORT: port, ORIGINS: site.base }, stdio: ['ignore', 'ignore', 'inherit'] });
const { browser } = await launch();
await mkdir(OUT, { recursive: true });
const problems = [];

/* a fresh browser profile whose pages talk to the local server */
async function visitor(name) {
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  await context.route(/\/games\/scripts\/(account|rooms)\.js/, async (r) => r.fulfill({ contentType: 'text/javascript',
    body: (await readFile(join(ROOT, new URL(r.request().url()).pathname), 'utf8')).replace('https://arcade.nele.pet', `http://127.0.0.1:${port}`).replace('wss://arcade.nele.pet', `ws://127.0.0.1:${port}`) }));
  await context.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.abort());
  await context.route(/supabase/, (r) => { if (!r.request().url().startsWith(site.base)) problems.push(`${name} asked Supabase: ${r.request().url()}`); return r.continue(); });
  await context.route(/\/three@0\.158\.0\/build\/three\.min\.js/, (r) => r.fulfill({ path: join(ROOT, 'node_modules/three/build/three.min.js'), contentType: 'text/javascript' }));
  const page = await context.newPage();
  page.on('pageerror', (e) => problems.push(`${name}: ${e.message}`));
  return page;
}
async function signUp(page, username) {
  await page.goto(site.base + '/games/index.html');
  await page.click('#account-open'); await page.click('[data-go="register"]');
  await page.fill('#register-form input', username); await page.click('#register-form [type="submit"]');
  await page.waitForSelector('#code-text:visible');
  const code = await page.textContent('#code-text');
  await page.check('#code-saved'); await page.click('#code-done');
  return code;
}
const says = (page, selector, text) => page.waitForFunction(([s, t]) => document.querySelector(s)?.textContent.includes(t), [selector, text], { timeout: 15000 });

const parts = {
  async login() {
    const a = await visitor('login');
    await a.goto(site.base + '/games/index.html');
    await says(a, '#user-pill', 'guest');
    await a.click('#account-open'); await a.screenshot({ path: join(OUT, 'login-1-start.png') });
    await a.click('[data-go="register"]'); await a.fill('#register-form input', 'Tiger'); await a.screenshot({ path: join(OUT, 'login-2-register.png') });
    await a.click('#register-form [type="submit"]'); await a.waitForSelector('#code-text:visible');
    await a.screenshot({ path: join(OUT, 'login-3-code.png') });
    await a.keyboard.press('Escape'); assert.ok(await a.isVisible('#code-text'), 'Escape must not lose the code');
    const code = await a.textContent('#code-text'); await a.check('#code-saved'); await a.click('#code-done');
    await says(a, '#user-pill', 'Logged in as Tiger'); await a.reload(); await says(a, '#user-pill', 'Logged in as Tiger');
    const b = await visitor('login b');
    await b.goto(site.base + '/games/index.html'); await b.click('#account-open'); await b.click('[data-go="register"]');
    await b.fill('#register-form input', 'tiger'); await b.click('#register-form [type="submit"]'); await says(b, '#register-form .auth-say', 'taken');
    await b.click('#register-form [data-go="start"]'); await b.click('[data-go="recover"]');
    await b.fill('#recover-form input', 'AAAA-BBBB'); await b.click('#recover-form [type="submit"]'); await says(b, '#recover-form .auth-say', 'not valid');
    await b.fill('#recover-form input', code); await b.click('#recover-form [type="submit"]'); await says(b, '#user-pill', 'Logged in as Tiger');
    await b.click('#account-open'); await b.screenshot({ path: join(OUT, 'login-4-options.png') }); await b.click('[data-go="rename"]');
    await b.fill('#rename-form input', 'Tigger'); await b.click('#rename-form [type="submit"]'); await says(b, '#user-pill', 'Tigger');
    await a.reload(); await says(a, '#user-pill', 'Tigger');
    await a.click('#account-open'); await a.click('[data-go="leave"]'); await a.click('#logout-now'); await says(a, '#user-pill', 'guest');
  },

  async bomber() {
    const [a, b] = await Promise.all([visitor('host'), visitor('guest')]);
    await b.goto(site.base + '/games/bomberman/index.html'); assert.ok(await b.isDisabled('#create-btn'));
    await b.fill('.ask-name input', 'GuestPaw'); await b.click('.ask-name [type="submit"]'); await b.waitForSelector('.ask-name output'); await says(b, '#account-name', 'GuestPaw');
    await b.screenshot({ path: join(OUT, 'bomber-0-name.png') });
    await signUp(a, 'HostPaw'); await a.goto(site.base + '/games/bomberman/index.html');
    await a.click('#create-btn');
    await says(b, '#room-list', 'HostPaw'); await b.screenshot({ path: join(OUT, 'bomber-1-list.png') });
    await b.click('#room-list button');
    await Promise.all([says(a, 'body', 'GuestPaw'), says(b, 'body', 'HostPaw')]);
    await a.click('#start-btn');
    await Promise.all([a, b].map((p) => p.waitForFunction(() => { const c = document.getElementById('game-canvas'); return c && c.offsetWidth > 0; }, null, { timeout: 15000 })));
    await b.waitForTimeout(700); await b.screenshot({ path: join(OUT, 'bomber-2-game.png') });
    const c = await visitor('looker'); await c.goto(site.base + '/games/bomberman/index.html'); await says(c, '#room-list', 'No open rooms');
  },

  async f3() {
    const page = await visitor('f3'); await signUp(page, 'Racer');
    await page.goto(site.base + '/games/turborace/index.html');
    const result = await page.evaluate(async () => {
      const lb = await import('./scripts/leaderboard.js'), ed = await import('./scripts/editor.js'), { state } = await import('./scripts/state.js'), fd = await import('./scripts/freedrive-custommap.js');
      const { VsNetwork } = await import('./scripts/vs-network.js'), { FreeDriveNetwork } = await import('./scripts/freedrive-net.js');
      const frames = [0, 1, 2].map((t) => ({ t, x: t, y: 0, z: 0, h: 0 })), ghost = { username: 'x', carData: { name: 'Viper GT' }, frames, timeMs: 61000 };
      const saved = await lb.submitTrackTime('custom-9', 61, { name: 'Viper GT', hex: '#FF2222' }, ghost, 'Test Track');
      const board = await lb.loadTrackLeaderboard('custom-9', { force: true, trackName: 'Test Track' });
      const replay = await lb.loadEntryGhost(board.best);
      const track = { id: 'custom-9', name: 'Test Track', wp: [[0, 0, 0], [9, 0, 0], [9, 0, 9]] };
      const uploaded = await ed.uploadCustomTrack(track); await ed.syncEditorTracksFromCloud(); await fd.syncDriveMapsFromCloud();
      const A = new VsNetwork(), B = new VsNetwork(), got = new Promise((r) => { B.onPosUpdate = r; });
      await A.joinRoom('TEST', 'A', true); await B.joinRoom('TEST', 'B', false); A.sendPosUpdate('A', 1, 2, 3, 4, 5, 6); const pos = await got;
      const F = new FreeDriveNetwork(), G = new FreeDriveNetwork(); await F.join('island', 'F', 0, '#fff'); const both = new Promise((r) => { G.onRoster = (l) => { if (l.length === 2) r(l.length); }; }); await G.join('island', 'G', 0, '#fff');
      const roster = await both; await Promise.all([A, B, F, G].map((n) => n.leave()));
      return { saved, best: board.best, replay: replay?.frames.length, uploaded, tracks: state.editorTracks.map((t) => t.name), maps: state.driveMaps.length, pos, roster };
    });
    console.log('   f3:', JSON.stringify({ tracks: result.tracks, maps: result.maps }));
    assert.equal(result.saved, true); assert.equal(result.best.username, 'Racer'); assert.equal(result.best.time_ms, 61000); assert.equal(result.replay, 3);
    assert.equal(result.uploaded, true); assert.ok(result.tracks.includes('Test Track')); assert.equal(result.pos.z, 2); assert.equal(result.roster, 2);
    await page.screenshot({ path: join(OUT, 'f3.png') });
  },

  async f3guest() {
    const page = await visitor('f3 guest'); await page.goto(site.base + '/games/turborace/index.html');
    await page.evaluate(async () => {
      const lb = await import('./scripts/leaderboard.js'), { state } = await import('./scripts/state.js');
      window.keys = 0; addEventListener('keydown', () => { window.keys++; });
      Object.assign(state, { trkData: { id: 'custom-7', name: 'Guest Track' }, pCar: { finTime: 72.5, data: { name: 'Viper GT', hex: '#ff2222' } } });
      for (let e = document.getElementById('resultsAskName'); e && e !== document.body; e = e.parentElement) if (getComputedStyle(e).display === 'none') e.style.display = 'flex';
      document.getElementById('sIntro').style.display = 'none';
      window.said = []; await lb.handlePostRaceLeaderboard((m) => window.said.push(m), null);
    });
    await page.waitForSelector('.ask-name input'); await page.click('.ask-name input'); await page.keyboard.type('Latecomer');
    assert.equal(await page.evaluate(() => window.keys), 0, 'typing must not reach the game');
    await page.screenshot({ path: join(OUT, 'f3-ask.png') }); await page.keyboard.press('Enter');
    await says(page, '#resultsLeaderboard', 'Latecomer'); assert.ok(await page.isVisible('.ask-name output')); await page.screenshot({ path: join(OUT, 'f3-saved.png') });
    assert.deepEqual(await page.evaluate(() => window.said), ['Leaderboard time saved!']);
  },

  async mesaguest() {
    const page = await visitor('mesa guest'); await openGame(page, site.base);
    await page.evaluate(() => { GAME.showTitle(); document.querySelectorAll('.screen').forEach((s) => s.classList.remove('on')); });
    await page.evaluate(() => { for (let e = document.getElementById('resAskName'); e && e !== document.body; e = e.parentElement) if (getComputedStyle(e).display === 'none') e.style.display = 'grid'; return GAME.resultsOnline({ id: 'guest-event' }, 81.25, 0, 'rally'); });
    await page.waitForSelector('.ask-name input'); await page.screenshot({ path: join(OUT, 'mesa-ask.png') });
    await page.fill('.ask-name input', 'Drifter'); await page.click('.ask-name [type="submit"]');
    await says(page, '#resOnline', 'Drifter'); assert.ok(await page.isVisible('.ask-name output')); await page.screenshot({ path: join(OUT, 'mesa-saved.png') });
  },

  async editor() {
    const page = await visitor('editor');
    await page.goto(site.base + '/games/drive-map-editor/index.html');
    await page.evaluate(() => document.getElementById('btnPublish').click()); await says(page, 'body', 'Log in on the arcade page');
    await signUp(page, 'Mapper'); await page.goto(site.base + '/games/drive-map-editor/index.html');
    await page.evaluate(() => document.getElementById('btnPublish').click()); await says(page, 'body', 'MAP PUBLISHED ONLINE');
    await page.evaluate(() => document.getElementById('btnLoadOnline').click()); await says(page, 'body', 'ONLINE MAP');
  },

  async mesa() {
    const [a, b] = await Promise.all([visitor('mesa host'), visitor('mesa guest')]);
    await signUp(a, 'Dusty'); await signUp(b, 'Rusty');
    await Promise.all([openGame(a, site.base), openGame(b, site.base)]);
    for (const p of [a, b]) { await p.evaluate(() => { GAME.showTitle(); GAME.showMp(true); }); await p.waitForFunction(() => GAME.profile, null, { timeout: 15000 }); }
    await a.evaluate(() => GAME.openMp('TESTS')); await b.evaluate(() => GAME.openMp('TESTS'));
    await Promise.all([a, b].map((p) => p.waitForFunction(() => GAME.mp?.peers.size === 1, null, { timeout: 20000 })));
    await a.waitForFunction(() => [...GAME.mp.peers.values()][0].direct(), null, { timeout: 20000 });
    await a.screenshot({ path: join(OUT, 'mesa.png') });
    await b.evaluate(() => GAME.leaveMp()); await a.waitForFunction(() => GAME.mp.peers.size === 0, null, { timeout: 10000 });
    const rows = await a.evaluate(async () => { const L = Function('return Leaderboard')(); await L.submit('test-event', 63.5, 'rally', 20.1); return { rows: await L.top('test-event', true), me: await L.user() }; });
    assert.equal(rows.rows[0].name, 'Dusty'); assert.equal(rows.rows[0].time, 63.5); assert.equal(rows.rows[0].vehicle, 'rally'); assert.equal(rows.me.name, 'Dusty');
  },

  /* a guest's lap: the car is moved round the track in small steps, the game counts the lap itself */
  async reborn() {
    const page = await visitor('reborn guest'); await turbo(page, 'reborn', { 'reborn.plan': JSON.stringify({ mode: 'time' }) });
    await says(page, '#side', 'No laps yet'); await page.click('#go'); await page.waitForTimeout(2500); // the sounds load
    const best = await page.evaluate(async () => { game.paused = true; const n = game.ground.t.n; for (let s = game.ground.t.start - 60, k = 0; !game.lap.best && s < 2.2 * n; s += 1, k++) { game.car.place(s, 0, 60); game.advance(1 / 60); if (k % 200 === 0) await new Promise((r) => { setTimeout(r); }); } game.paused = false; return game.lap.best; });
    assert.ok(best > 20, `no lap was counted: ${best}`);
    await says(page, '#toast', 'Pick a name in the menu'); await page.keyboard.press('Escape');
    await page.waitForSelector('#side .ask-name input'); await page.screenshot({ path: join(OUT, 'reborn-ask.png') });
    await page.click('#side .ask-name input'); await page.keyboard.type('Wanda Wasd'.replace(' ', '')); await page.keyboard.press('Enter');
    await says(page, '#side .laps .me', 'WandaWasd'); assert.ok(await page.isVisible('#side .ask-name output')); await says(page, '#side', 'who can beat it?'); await page.screenshot({ path: join(OUT, 'reborn-saved.png') });
    await page.click('#side .laps button'); await page.waitForFunction(() => game.rival && game.ghost, null, { timeout: 15000 });
    const lap = await page.evaluate(() => game.rival.id), other = await visitor('reborn dared'); await turbo(other, 'reborn', {}, `&car=${await page.evaluate(() => game.def.id)}&lap=${lap}`); await says(other, '#side', 'WandaWasd drove');
  },

  async rebornrooms() {
    const [a, b] = await Promise.all([visitor('reborn host'), visitor('reborn joiner')]); await signUp(a, 'HostPaw');
    await Promise.all([turbo(a, 'reborn', {}), turbo(b, 'reborn', { 'reborn.name': 'Visitor' })]);
    for (const p of [a, b]) await p.evaluate(() => game.lobby.enter());
    assert.equal(await a.evaluate(() => game.lobby.name), 'HostPaw'); await a.evaluate(() => game.lobby.create()); await a.waitForFunction(() => game.lobby.room?.code);
    await b.waitForFunction(() => game.lobby.open.length === 1, null, { timeout: 15000 }); await b.evaluate(() => game.lobby.join(game.lobby.open[0].code));
    await Promise.all([a, b].map((p) => p.waitForFunction(() => { const q = [...game.lobby.room?.peers.values() ?? []][0]; return q?.direct && q.rtt < 3; }, null, { timeout: 25000 })));
    assert.deepEqual(await a.evaluate(() => game.lobby.room.list.map((p) => p.name)), ['HostPaw', 'Visitor']);
    await b.evaluate(() => game.lobby.leave()); await a.waitForFunction(() => !game.lobby.room.peers.size, null, { timeout: 15000 });
  },

  async unleashed() {
    const [a, b] = await Promise.all([visitor('unleashed host'), visitor('unleashed joiner')]); await signUp(a, 'HidePaw');
    await Promise.all([turbo(a, 'unleashed', {}), turbo(b, 'unleashed', { 'reborn.name': 'Seeker' })]);
    await a.evaluate(() => game.hunt.open()); await says(a, '#hunt', 'You play as HidePaw'); await a.click('#net-new'); await a.waitForSelector('#net-copy');
    const code = await a.textContent('#hunt .code b'); await b.evaluate(() => game.hunt.open()); await b.fill('#net-code', code); await b.click('#net-join');
    await says(a, '#hunt .folk', 'Seeker'); await says(b, '#hunt .folk', 'HidePaw'); await a.screenshot({ path: join(OUT, 'unleashed.png') });
  },
};

/* Reborn or Unleashed, with the lowest graphics */
async function turbo(page, which, keep, more = '') {
  await page.addInitScript((k) => { for (const [n, v] of Object.entries({ 'reborn.quality': '-1', ...k })) localStorage.setItem(n, v); }, keep);
  await page.goto(`${site.base}/games/turborace-${which}/index.html?gl&q=-1${which === 'reborn' ? '&track=copper' : ''}${more}`);
  await page.waitForFunction(() => window.game?.ready, null, { timeout: 45000 });
}

let failed = 0;
for (const [name, run] of Object.entries(parts)) {
  if (wanted.length && !wanted.includes(name)) continue;
  const t = Date.now();
  try { await run(); console.log(`ok  ${name} (${((Date.now() - t) / 1000).toFixed(1)} s)`); } catch (e) { failed++; console.log(`FAILED  ${name}: ${e.message}`); }
}
await browser.close(); server.kill(); site.close(); await rm(dir, { recursive: true });
for (const p of problems) console.log('PROBLEM', p);
process.exit(failed || problems.length ? 1 : 0);
