// "Edit controls" screen: changes KEYS and PAD_BUTTONS from bindings.js while the game runs and remembers it in this browser.
import { KEYS, KEY_LABELS, PAD_BUTTONS } from './bindings.js';

const SAVE = 'trr.keys';
const DEFAULT_KEYS = structuredClone(KEYS);
const DEFAULT_LABELS = structuredClone(KEY_LABELS);
const PAD_SAVE = 'trr.pad';
const DEFAULT_PAD = { ...PAD_BUTTONS };
const PAD_NAMES = ['A', 'B', 'X', 'Y', 'LB', 'RB', 'LT', 'RT', 'View', 'Menu', 'Left stick click', 'Right stick click', 'D-pad up', 'D-pad down', 'D-pad left', 'D-pad right'];
const SCHEMES = { pad: 'Gamepad', any: 'One player', wasd: 'Two players: left side', arrows: 'Two players: right side' };
const ACTIONS = { gas: 'Throttle', brake: 'Brake', slide: 'Slide / drift', left: 'Steer left', right: 'Steer right', down: 'Gear down',
  up: 'Gear up', boost: 'Boost', other: 'Other ability', next: 'Next item', view: 'Camera view', back: 'Look back', reset: 'Reset car' };
const NAMES = { ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→', ShiftLeft: 'Left Shift', ShiftRight: 'Right Shift' };
const name = (code) => NAMES[code] ?? code.replace(/^(Key|Digit)/, '').replace(/^Numpad/, 'Num ');

let scheme = 'any';
let waiting = null; // the action waiting for a key or button press

function relabel() {
  for (const s of Object.keys(KEY_LABELS)) {
    const show = (a) => name(KEYS[s][a][0] ?? '?').replaceAll(' ', '_');
    const same = (...acts) => acts.every((a) => String(KEYS[s][a]) === String(DEFAULT_KEYS[s][a]));
    const set = (label, ...acts) => { KEY_LABELS[s][label] = same(...acts) ? DEFAULT_LABELS[s][label] : acts.map(show).join(' '); };
    set('steer', 'left', 'right');
    set('gears', 'down', 'up');
    for (const a of ['gas', 'brake', 'slide', 'boost', 'other', 'next', 'view', 'back', 'reset']) set(a, a);
  }
}

function save() {
  relabel();
  try { localStorage.setItem(SAVE, JSON.stringify(KEYS)); } catch { /* private mode: lasts until reload */ }
}

try {
  const saved = JSON.parse(localStorage.getItem(SAVE));
  for (const s in KEYS) for (const a in KEYS[s]) if (Array.isArray(saved?.[s]?.[a])) KEYS[s][a] = saved[s][a];
  relabel();
} catch { /* nothing saved, or unreadable: keep the defaults */ }

try {
  const saved = JSON.parse(localStorage.getItem(PAD_SAVE));
  for (const a of [...Object.keys(DEFAULT_PAD), 'other']) if (Number.isInteger(saved?.[a])) PAD_BUTTONS[a] = saved[a];
} catch { /* nothing saved */ }

function savePad() {
  try { localStorage.setItem(PAD_SAVE, JSON.stringify(PAD_BUTTONS)); } catch { /* lasts until reload */ }
}

const pressed = () => [...navigator.getGamepads()].flatMap((p) => p?.buttons.flatMap((b, i) => (b.pressed ? [i] : [])) ?? []);

// Wait for a button that was not already held down when the player clicked.
function listen(action) {
  let held = pressed();
  const poll = () => {
    if (!dialog.open || waiting !== action || scheme !== 'pad') return;
    const now = pressed();
    const hit = now.find((i) => !held.includes(i));
    held = now;
    if (hit === undefined) return void requestAnimationFrame(poll);
    // Menu (9) is left alone so the game can still be paused.
    if (hit !== 9) {
      for (const a in PAD_BUTTONS) if (PAD_BUTTONS[a] === hit) PAD_BUTTONS[a] = -1;
      PAD_BUTTONS[action] = hit;
      savePad();
    }
    waiting = null;
    draw();
  };
  requestAnimationFrame(poll);
}

const style = document.createElement('style');
style.textContent = `
#keyedit { margin: auto; max-height: 90vh; width: min(460px, 92vw); border: 0; padding: 22px; background: #0d0f12; color: #f4f1ea; font: 16px/1.3 Mont, sans-serif; }
#keyedit::backdrop { background: #000a; }
#keyedit h2 { margin: 0 0 12px; color: #ffb21a; }
#keyedit button, #keyedit select { font: inherit; color: inherit; background: #1b1f25; border: 0; padding: 8px 12px; cursor: pointer; }
#keyedit .row { display: flex; justify-content: space-between; align-items: center; gap: 12px; margin: 5px 0; }
#keyedit .row button { min-width: 170px; }`;
document.head.append(style);

const dialog = document.createElement('dialog');
dialog.id = 'keyedit';
document.body.append(dialog);
dialog.addEventListener('close', () => { waiting = null; });

function button(text, onclick) {
  const b = document.createElement('button');
  b.type = 'button';
  b.textContent = text;
  b.onclick = onclick;
  return b;
}

function draw() {
  const title = document.createElement('h2');
  title.textContent = 'Edit controls';
  const pick = document.createElement('select');
  for (const [value, text] of Object.entries(SCHEMES)) pick.add(new Option(text, value, false, value === scheme));
  pick.onchange = () => { scheme = pick.value; waiting = null; draw(); };
  const rows = Object.entries(ACTIONS).filter(([a]) => scheme !== 'pad' || a in DEFAULT_PAD || a === 'other').map(([action, text]) => {
    const row = document.createElement('div');
    row.className = 'row';
    const pad = scheme === 'pad';
    const keys = pad ? PAD_NAMES[PAD_BUTTONS[action]] ?? 'Not set' : KEYS[scheme][action].map(name).join(' or ') || 'Not set';
    row.append(text, button(waiting === action ? `Press a ${pad ? 'button' : 'key'}…` : keys, () => { waiting = action; draw(); if (pad) listen(action); }));
    return row;
  });
  const ends = document.createElement('div');
  ends.className = 'row';
  ends.append(
    button('Restore defaults', () => { waiting = null;
      if (scheme === 'pad') { delete PAD_BUTTONS.other; Object.assign(PAD_BUTTONS, DEFAULT_PAD); savePad(); }
      else { Object.assign(KEYS[scheme], structuredClone(DEFAULT_KEYS[scheme])); save(); }
      draw(); }),
    button('Done', () => dialog.close()),
  );
  dialog.replaceChildren(title, pick, ...rows, ends);
}

// While the screen is open, key presses must not reach the game.
addEventListener('keydown', (e) => {
  if (!dialog.open) return;
  e.stopImmediatePropagation();
  if (!waiting) return;
  if (scheme === 'pad') { if (e.code === 'Escape') { waiting = null; draw(); } return; }
  e.preventDefault();
  if (e.code !== 'Escape' && e.code !== 'Tab' && e.code) {
    for (const a in KEYS[scheme]) KEYS[scheme][a] = KEYS[scheme][a].filter((c) => c !== e.code);
    KEYS[scheme][waiting] = [e.code];
    save();
  }
  waiting = null;
  draw();
}, true);

// The game fills its settings panel (#set) itself, so add our button whenever it does.
const panel = document.getElementById('set');
const open = button('Edit controls', () => { draw(); dialog.showModal(); });
const addButton = () => { if (panel.childElementCount && !panel.contains(open)) panel.prepend(open); };
new MutationObserver(addButton).observe(panel, { childList: true });
addButton();
