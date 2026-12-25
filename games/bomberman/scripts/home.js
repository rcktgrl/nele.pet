import { currentUser } from '../../scripts/account.js';
import { askForName } from '../../scripts/save-prompt.js';
import { rooms } from '../../scripts/rooms.js';

// ─── DOM ──────────────────────────────────────────────────────────────────────
const $ = id => document.getElementById(id);
let currentPlayerName = null;

function setStatus(msg, err = false) {
  const el = $('status-msg');
  el.textContent = msg;
  el.style.color = err ? '#ff4444' : '#aaa8cc';
}

function goToLobby(roomCode, playerName, host = false, isPrivate = false) {
  const p = new URLSearchParams({ room: roomCode, name: playerName });
  if (host)      p.set('host', '1');
  if (isPrivate) p.set('private', '1');
  location.href = `lobby.html?${p}`;
}

// ─── Public rooms list ────────────────────────────────────────────────────────
// Hosts of public rooms put them in the player list of 'bomberman:open' (lobby.js); a room
// disappears by itself when its host leaves. Other browsers wrote these, so check everything.
function watchRooms() {
  const list = rooms.channel('bomberman:open');
  list.on('presence', { event: 'sync' }, () => {
    renderRoomList(Object.values(list.presenceState()).flat()
      .filter(r => /^[A-Z0-9]{4}$/.test(r?.code) && r.status === 'waiting')
      .map(r => ({ code: r.code, host_name: String(r.host_name).slice(0, 24), player_count: Math.min(4, Math.max(1, Math.trunc(r.player_count) || 1)) }))
      .slice(0, 6));
  }).subscribe(status => {
    if (status === 'CHANNEL_ERROR') renderRoomList([]);
  });
}

function renderRoomList(rooms) {
  const list = $('room-list');
  list.innerHTML = '';

  if (rooms.length === 0) {
    list.innerHTML = '<p class="rooms-empty">No open rooms right now — create one!</p>';
    return;
  }

  for (const room of rooms) {
    const row = document.createElement('div');
    row.className = 'room-row';
    row.innerHTML = `
      <span class="room-row-host">${escHtml(room.host_name)}</span>
      <span class="room-row-count">${room.player_count}/4 players</span>
      <span class="room-row-code">${room.code}</span>
    `;
    const btn = document.createElement('button');
    btn.className = 'btn small';
    btn.textContent = 'Join';
    btn.addEventListener('click', () => {
      if (!currentPlayerName) { setStatus('Pick a username first!', true); return; }
      goToLobby(room.code, currentPlayerName, false, false);
    });
    row.appendChild(btn);
    list.appendChild(row);
  }
}

function escHtml(str) {
  return str.replace(/[&<>"']/g, c => ({ '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;' }[c]));
}

function showAccount(justMade = false) {
  const user = currentUser();
  currentPlayerName = user?.name ?? null;
  $('account-name').textContent = user?.name ?? '';
  $('account-display').classList.toggle('hidden', !user);
  $('login-prompt').classList.toggle('hidden', !!user && !justMade); // stays to show the new recovery code
  $('create-btn').disabled = $('join-btn').disabled = !user;
}

// ─── Init ─────────────────────────────────────────────────────────────────────
{
  showAccount();
  // Playing needs a name the others can see: pick one right here
  if (!currentUser()) askForName($('login-prompt'), { why: 'Pick a username to play. Your points are saved under it.', done: () => showAccount(true) });

  // Pre-fill room code from invite link (?room=CODE)
  const inviteRoom = new URLSearchParams(location.search).get('room');
  if (inviteRoom) $('room-code-input').value = inviteRoom.slice(0, 4).toUpperCase();

  watchRooms();
}

// ─── Buttons ──────────────────────────────────────────────────────────────────
$('create-btn').addEventListener('click', () => {
  if (!currentPlayerName) { setStatus('Pick a username first!', true); return; }
  const isPrivate = $('private-toggle').checked;
  const code = Math.random().toString(36).slice(2, 6).toUpperCase();
  goToLobby(code, currentPlayerName, true, isPrivate);
});

$('join-btn').addEventListener('click', () => {
  if (!currentPlayerName) { setStatus('Pick a username first!', true); return; }
  const code = $('room-code-input').value.trim().toUpperCase();
  if (code.length !== 4) { setStatus('Enter a valid 4-letter room code!', true); return; }
  goToLobby(code, currentPlayerName, false, false);
});

$('room-code-input').addEventListener('keydown', e => {
  if (e.key === 'Enter') $('join-btn').click();
});
