/**
 * The arcade account, shared by the arcade page and every game (server/ runs the other side).
 *
 * There are no passwords. This browser holds one long random key, and a recovery code brings the
 * account back on another device. Everything here works without an account too: currentUser() is
 * then null, and only saving things online is refused.
 */
const API = 'https://arcade.nele.pet/api';
const KEY = 'arcade_key';
const USER = 'arcade_user'; // { user_id, name }

function read(name) { try { return localStorage.getItem(name); } catch { return null; } }

function remember({ user, key }) {
  if (key) localStorage.setItem(KEY, key);
  localStorage.setItem(USER, JSON.stringify({ user_id: user.id, name: user.username }));
}

function forget() {
  localStorage.removeItem(KEY);
  localStorage.removeItem(USER);
}

/** Who is signed in on this browser: { user_id, name } or null. Asks no server. */
export function currentUser() {
  if (!read(KEY)) return null; // a name without a key is left over from the old login
  try {
    const user = JSON.parse(read(USER));
    return user?.name ? { user_id: String(user.user_id), name: String(user.name) } : null;
  } catch { return null; }
}

/** One call to the arcade server. Throws an Error with a message fit to show. */
export async function api(path, { method = 'GET', body } = {}) {
  const key = read(KEY);
  let response;
  try {
    response = await fetch(API + path, {
      method,
      headers: { ...(key && { authorization: `Bearer ${key}` }), ...(body && { 'content-type': 'application/json' }) },
      body: body && JSON.stringify(body),
    });
  } catch { throw new Error('The arcade server can’t be reached right now.'); }
  const data = await response.json().catch(() => ({}));
  if (response.ok) return data;
  if (response.status === 401 && key && !path.startsWith('/recover')) forget(); // signed out from elsewhere
  const error = new Error(response.status === 401 && !path.startsWith('/recover') ? 'Log in on the arcade page first.' : data.error || 'Something went wrong.');
  error.status = response.status;
  throw error;
}

/** Makes an account. Returns its recovery code, which is shown only this once. */
export async function register(username) {
  const made = await api('/register', { method: 'POST', body: { username } });
  remember(made);
  return made.recoveryCode;
}

export async function recover(code) { remember(await api('/recover', { method: 'POST', body: { code } })); }
export async function rename(username) { remember(await api('/me', { method: 'PATCH', body: { username } })); }
export async function newRecoveryCode() { return (await api('/recovery-code', { method: 'POST' })).recoveryCode; }

/** Picks up a new name, or a sign-out, from another device. */
export async function refresh() {
  if (!read(KEY)) return;
  try { remember(await api('/me')); } catch { /* offline: keep what we know */ }
}

export async function logout() {
  try { await api('/logout', { method: 'POST' }); } catch { /* gone from this browser either way */ }
  forget();
}

/** Everything players shared: kind is 'maps' or 'tracks'. Newest first, as the game saved it. */
export async function loadShared(kind) {
  const { [kind]: list } = await api(`/${kind}`);
  const loaded = await Promise.allSettled(list.map(({ id }) => api(`/${kind}/${encodeURIComponent(id)}`)));
  return loaded.filter((r) => r.status === 'fulfilled').map((r) => r.value);
}

export const share = (kind, thing) => api(`/${kind}/${encodeURIComponent(thing.id)}`, { method: 'PUT', body: thing });

const board = (game, track) => `/scores/${game}/${encodeURIComponent(track)}`;

/** Best times, fastest first: [{ id, username, timeMs, lapMs, car, colour, hasGhost }] */
export async function loadScores(game, track, limit = 10) { return (await api(`${board(game, track)}?limit=${limit}`)).scores; }

/** Sends { timeMs, lapMs, car, colour, ghost }. Returns { improved, bestMs, rank }; a slower time changes nothing. */
export const submitScore = (game, track, run) => api(board(game, track), { method: 'POST', body: run });

export async function loadGhost(scoreId) { return (await api(`/ghosts/${scoreId}`)).ghost; }
