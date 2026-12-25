// Accounts without passwords: a player has a username, one long random key per device and one recovery code.
// Only SHA-256 hashes of keys and codes are stored. Both are random (not chosen by a person), so a fast hash is enough.
import { DatabaseSync } from 'node:sqlite';
import { createHash, randomBytes, randomInt, randomUUID } from 'node:crypto';

export const USERNAME = /^[A-Za-z0-9_.-]{3,24}$/; // the same rule the old arcade_profiles table used
const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // no 0/O or 1/I

export class Fail extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

const hash = (s) => createHash('sha256').update(s).digest('hex');
const tidyCode = (s) => String(s ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');

export function openStore(path) {
  const db = new DatabaseSync(path);
  db.exec(`
    pragma journal_mode = wal;
    pragma foreign_keys = on;
    create table if not exists users (
      id text primary key,
      username text not null unique collate nocase,
      recovery_hash text unique,
      old_id text unique,   -- Supabase user id, so old scores can follow the player
      created_at text not null default current_timestamp
    );
    create table if not exists device_keys (
      hash text primary key,
      user_id text not null references users(id) on delete cascade,
      created_at text not null default current_timestamp
    );`);
  const q = (sql) => db.prepare(sql);
  const publicUser = (u) => ({ id: u.id, username: u.username, oldId: u.old_id });
  const byName = (name) => q('select * from users where username = ?').get(name);
  const byId = (id) => q('select * from users where id = ?').get(id);
  const byOldId = (id) => q('select * from users where old_id = ?').get(id);

  function checkName(name) {
    if (typeof name !== 'string' || !USERNAME.test(name)) throw new Fail(400, 'Usernames are 3 to 24 letters, numbers, dots, dashes or underscores.');
  }
  function insert(username, oldId = null) {
    const id = randomUUID();
    q('insert into users (id, username, old_id) values (?, ?, ?)').run(id, username, oldId);
    return byId(id);
  }
  function newKey(userId) {
    const key = randomBytes(32).toString('base64url');
    q('insert into device_keys (hash, user_id) values (?, ?)').run(hash(key), userId);
    return key;
  }
  function newCode(userId) {
    const code = Array.from({ length: 16 }, () => CODE_CHARS[randomInt(CODE_CHARS.length)]).join('');
    q('update users set recovery_hash = ? where id = ?').run(hash(code), userId);
    return code.match(/.{4}/g).join('-');
  }
  const signIn = (u) => ({ user: publicUser(u), key: newKey(u.id), recoveryCode: newCode(u.id) });

  return {
    register(username) {
      checkName(username);
      if (byName(username)) throw new Fail(409, 'That username is taken.');
      return signIn(insert(username));
    },
    recover(code) {
      const u = q('select * from users where recovery_hash = ?').get(hash(tidyCode(code)));
      if (!u) throw new Fail(401, 'That recovery code is not valid.');
      return { user: publicUser(u), key: newKey(u.id) };
    },
    who(key) {
      const u = key && q('select u.* from users u join device_keys k on k.user_id = u.id where k.hash = ?').get(hash(key));
      if (!u) throw new Fail(401, 'Not signed in.');
      return publicUser(u);
    },
    logout(key) { q('delete from device_keys where hash = ?').run(hash(key)); },
    newCode,
    rename(userId, username) {
      checkName(username);
      const other = byName(username);
      if (other && other.id !== userId) throw new Fail(409, 'That username is taken.');
      q('update users set username = ? where id = ?').run(username, userId);
      return publicUser(byId(userId));
    },
    // Hold an old player's name before they come back. Returns true if it was added.
    reserve(oldId, username) {
      if (!USERNAME.test(username ?? '') || byOldId(oldId) || byName(username)) return false;
      insert(username, oldId);
      return true;
    },
    // The player proved who they are to the old system; give them their account here.
    claim(oldId, username) {
      let u = byOldId(oldId);
      // Once claimed, the old session cannot be used again: the old system must not stay a way in.
      if (u?.recovery_hash) throw new Fail(409, 'This account has already moved. Use your recovery code.');
      if (!u) {
        checkName(username);
        if (byName(username)) throw new Fail(409, 'That username is taken. Ask Nele to sort it out.');
        u = insert(username, oldId);
      }
      return signIn(u);
    },
    // For the owner, when someone has lost both their browser data and their code.
    resetCode(username) {
      const u = byName(username);
      if (!u) throw new Fail(404, 'No such user.');
      q('delete from device_keys where user_id = ?').run(u.id);
      return newCode(u.id);
    },
    close() { db.close(); },
  };
}
