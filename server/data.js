// What players make: best times (with ghosts), custom maps and guestbook pawprints.
import { randomUUID } from 'node:crypto';
import { Fail } from './db.js';

// perCar: one best time per car instead of one per track. min/max: believable times in ms.
export const GAMES = {
  turborace: { perCar: false, min: 5000, max: 3600000 },
  reborn: { perCar: true, min: 20000, max: 1200000 },
  redmesa: { perCar: false, min: 5000, max: 3600000 },
};
// The paws a visitor can pick (same names as in scripts/pawprints-page.js).
const PAW_COLOURS = ['purple', 'pink', 'blue', 'yellow', 'green', 'red'];
const MAX_GHOST = 400000;
const MAX_MAP = 4000000;
const MAPS_PER_PLAYER = 40; // of each kind
// What players share: free-drive maps (map editor) and F3 Racing tracks. Both are kept as the game made them.
const SHARED = {
  maps: { what: 'map', valid: (m) => Array.isArray(m.nodes) && Array.isArray(m.roads) },
  tracks: { what: 'track', valid: (t) => Array.isArray(t.wp) && t.wp.length > 2 },
};
const POINT_GAMES = ['bomber'];
// The folders in games/ that have a card on the arcade page
const CARDS = ['turborace-reborn', 'turborace-unleashed', 'turborace', 'turborace2', 'red-mesa-rally', 'ai-trainer', 'fusion-towerdefense', 'bomberman', 'drive-map-editor'];
const MAX_POINTS = 100000; // from one round

// Some games put these texts straight into HTML, so markup characters never get in.
const text = (v, max) => (typeof v === 'string' ? v.replace(/[<>&"'`]|\p{Cc}/gu, '').trim().slice(0, max) : '') || null;
const whole = (v, min, max) => (Number.isInteger(v) && v >= min && v <= max ? v : null);

export function openData(db) {
  db.exec(`
    create table if not exists scores (
      id integer primary key,
      game text not null,
      track text not null,
      slot text not null default '',   -- the car, in games that keep one time per car
      user_id text not null references users(id) on delete cascade,
      time_ms integer not null,
      lap_ms integer,
      car text,
      colour text,
      ghost text,
      set_at text not null,
      unique (game, track, slot, user_id)
    );
    create index if not exists scores_board on scores (game, track, time_ms);
    create table if not exists maps (
      id text primary key,
      user_id text references users(id) on delete set null,   -- null: from before maps had owners
      name text,
      data text not null,
      updated_at text not null,
      kind text not null default 'maps'
    );
    create table if not exists points (
      game text not null,
      user_id text not null references users(id) on delete cascade,
      total integer not null,
      primary key (game, user_id)
    );
    create table if not exists plays (   -- only a number per game, nothing about who played
      game text primary key,
      total integer not null
    );
    create table if not exists pawprints (
      id text primary key,
      message text not null,
      created_at text not null,
      colour text   -- null: nobody picked one
    );`);
  const q = (sql) => db.prepare(sql);
  // Databases from before tracks were shared too
  if (!q("select 1 from pragma_table_info('maps') where name = 'kind'").get()) db.exec("alter table maps add column kind text not null default 'maps'");
  // ... and from before a pawprint had a colour
  if (!q("select 1 from pragma_table_info('pawprints') where name = 'colour'").get()) db.exec('alter table pawprints add column colour text');

  function board(game, track) {
    if (!Object.hasOwn(GAMES, game)) throw new Fail(404, 'No such game.');
    if (!/^[A-Za-z0-9:_-]{1,100}$/.test(track)) throw new Fail(400, 'Not a valid track.');
    return GAMES[game];
  }

  const api = {
    // cars: only these (comma-separated). user: only this player's times.
    scores(game, track, { cars, user, limit } = {}) {
      board(game, track);
      const wanted = cars ? JSON.stringify(cars.split(',')) : null;
      const n = Math.min(Math.max(Math.trunc(Number(limit)) || 10, 1), 100);
      return q(`select s.id, u.username, s.time_ms timeMs, s.lap_ms lapMs, s.car, s.colour, s.set_at setAt, s.ghost is not null hasGhost
        from scores s join users u on u.id = s.user_id
        where s.game = ? and s.track = ? and (? is null or s.car in (select value from json_each(?))) and (? is null or u.username = ?)
        order by s.time_ms, s.set_at limit ?`).all(game, track, wanted, wanted, user ?? null, user ?? null, n)
        .map((r) => ({ ...r, hasGhost: !!r.hasGhost }));
    },
    // One time by its number, for a link to it
    score(id) {
      const row = q(`select s.id, s.game, s.track, u.username, s.time_ms timeMs, s.car, s.set_at setAt
        from scores s join users u on u.id = s.user_id where s.id = ?`).get(Number(id) || 0);
      if (!row) throw new Fail(404, 'No such time.');
      return row;
    },
    // The times on every track whose name starts like this, such as Reborn's weekly tracks. Last track first.
    scoresOf(game, prefix) {
      if (!Object.hasOwn(GAMES, game)) throw new Fail(404, 'No such game.');
      if (!prefix) throw new Fail(400, 'Which tracks?');
      return q(`select s.track, u.username, s.time_ms timeMs, s.car, s.set_at setAt from scores s join users u on u.id = s.user_id
        where s.game = ? and substr(s.track, 1, length(?)) = ? order by s.track desc, s.time_ms limit 1000`).all(game, prefix, prefix);
    },
    ghost(id) {
      const row = q('select ghost from scores where id = ?').get(Number(id) || 0);
      if (!row?.ghost) throw new Fail(404, 'No ghost for that time.');
      return row.ghost;
    },
    // Keeps the faster of the old and the new time.
    submit(userId, game, track, { timeMs, lapMs, car, colour, ghost } = {}, setAt = new Date().toISOString()) {
      const rules = board(game, track);
      if (whole(timeMs, rules.min, rules.max) === null) throw new Fail(400, 'Not a believable time.');
      if (ghost != null && (typeof ghost !== 'string' || ghost.length > MAX_GHOST)) throw new Fail(400, 'That ghost is too big.');
      const carName = text(car, 32);
      if (rules.perCar && !carName) throw new Fail(400, 'Missing car.');
      const slot = rules.perCar ? carName : '';
      const { changes } = q(`insert into scores (game, track, slot, user_id, time_ms, lap_ms, car, colour, ghost, set_at)
        values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        on conflict (game, track, slot, user_id) do update set time_ms = excluded.time_ms, lap_ms = excluded.lap_ms,
          car = excluded.car, colour = excluded.colour, ghost = excluded.ghost, set_at = excluded.set_at
        where excluded.time_ms < scores.time_ms`)
        .run(game, track, slot, userId, timeMs, whole(lapMs, 1000, rules.max), carName,
          /^#[0-9a-f]{6}$/i.test(colour ?? '') ? colour.toLowerCase() : null, ghost ?? null, setAt);
      const best = q('select time_ms from scores where game = ? and track = ? and slot = ? and user_id = ?').get(game, track, slot, userId).time_ms;
      const { faster } = q('select count(*) faster from scores where game = ? and track = ? and time_ms < ?').get(game, track, best);
      return { improved: changes > 0, bestMs: best, rank: faster + 1 };
    },

    // kind: 'maps' or 'tracks'
    shared(kind) {
      return q(`select m.id, m.name, u.username author, m.updated_at updatedAt, length(m.data) size
        from maps m left join users u on u.id = m.user_id where m.kind = ? order by m.updated_at desc limit 200`).all(kind);
    },
    sharedOne(kind, id) {
      const row = q('select data from maps where kind = ? and id = ?').get(kind, id);
      if (!row) throw new Fail(404, `No such ${SHARED[kind].what}.`);
      return row.data;
    },
    share(userId, kind, id, map) {
      const { what, valid } = SHARED[kind];
      if (!/^[A-Za-z0-9_-]{1,64}$/.test(id) || map?.id !== id || !valid(map)) throw new Fail(400, `Not a valid ${what}.`);
      const old = q('select user_id, kind from maps where id = ?').get(id);
      if (old && (old.user_id !== userId || old.kind !== kind)) throw new Fail(403, `That ${what} belongs to someone else. Duplicate it to publish your own.`);
      if (!old && q('select count(*) n from maps where kind = ? and user_id = ?').get(kind, userId).n >= MAPS_PER_PLAYER) throw new Fail(403, `You already have ${MAPS_PER_PLAYER} ${kind} online.`);
      const updatedAt = new Date().toISOString();
      const name = text(map.name, 60);
      const data = JSON.stringify({ ...map, name: name ?? `New ${what}`, desc: text(map.desc, 300) ?? '', updatedAt });
      if (data.length > MAX_MAP) throw new Fail(413, `That ${what} is too big.`);
      q(`insert into maps (kind, id, user_id, name, data, updated_at) values (?, ?, ?, ?, ?, ?)
        on conflict (id) do update set name = excluded.name, data = excluded.data, updated_at = excluded.updated_at`)
        .run(kind, id, userId, name, data, updatedAt);
      return { id, updatedAt };
    },

    // Games that add up points over all rounds
    points(game) {
      if (!POINT_GAMES.includes(game)) throw new Fail(404, 'No such game.');
      return q('select u.username, p.total from points p join users u on u.id = p.user_id where p.game = ? order by p.total desc limit 10').all(game);
    },
    addPoints(userId, game, points) {
      if (!POINT_GAMES.includes(game)) throw new Fail(404, 'No such game.');
      if (whole(points, 1, MAX_POINTS) === null) throw new Fail(400, 'Not a believable score.');
      return q(`insert into points (game, user_id, total) values (?, ?, ?)
        on conflict (game, user_id) do update set total = total + excluded.total returning total`).get(game, userId, points);
    },

    // How often each game was opened from the arcade page: { turborace: 12, ... }
    plays() {
      return Object.fromEntries(q('select game, total from plays').all().map((r) => [r.game, r.total]));
    },
    addPlay(game) {
      if (!CARDS.includes(game)) throw new Fail(404, 'No such game.');
      q('insert into plays (game, total) values (?, 1) on conflict (game) do update set total = total + 1').run(game);
      return { ok: true };
    },

    // No visitor addresses here, on purpose.
    pawprints(limit) {
      const n = Math.min(Math.max(Math.trunc(Number(limit)) || 10, 1), 100);
      return q('select id, message, created_at, colour from pawprints order by created_at desc limit ?').all(n);
    },
    addPawprint({ name, message, colour } = {}) {
      const clean = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
      const who = clean(name, 50), what = clean(message, 100);
      if (!who || !what) throw new Fail(400, 'A paw print needs a name and a message.');
      const row = { id: randomUUID(), message: `${who}: ${what}`, created_at: new Date().toISOString(), colour: PAW_COLOURS.includes(colour) ? colour : null };
      q('insert into pawprints (id, message, created_at, colour) values (?, ?, ?, ?)').run(row.id, row.message, row.created_at, row.colour);
      return row;
    },

    // For admin.js
    removePawprint: (id) => q('delete from pawprints where id = ?').run(id).changes > 0,
    giveOldMaps: (userId) => q('update maps set user_id = ? where user_id is null').run(userId).changes,
    importShared(kind, id, map, updatedAt) {
      return q(`insert into maps (kind, id, name, data, updated_at) values (?, ?, ?, ?, ?)
        on conflict (id) do update set name = excluded.name, data = excluded.data, updated_at = excluded.updated_at
        where excluded.updated_at > maps.updated_at and maps.user_id is null`).run(kind, id, text(map.name, 60), JSON.stringify(map), new Date(updatedAt).toISOString()).changes;
    },
    // Old guestbook times carry no zone; they are UTC.
    importPawprint(id, message, createdAt) {
      const at = new Date(/(Z|[+-]\d\d:?\d\d)$/.test(createdAt) ? createdAt : `${createdAt}Z`).toISOString();
      return q('insert or ignore into pawprints (id, message, created_at) values (?, ?, ?)').run(id, message, at).changes;
    },
  };
  return api;
}
