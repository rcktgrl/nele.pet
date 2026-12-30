// "Edit keys" screen: changes KEYS from bindings.js while the game runs and remembers it in this browser.
import { KEYS, KEY_LABELS } from './bindings.js';

const SAVE = 'trr.keys';
const DEFAULT_KEYS = structuredClone(KEYS);
const DEFAULT_LABELS = structuredClone(KEY_LABELS);
const SCHEMES = { any: 'One player', wasd: 'Two players: left side', arrows: 'Two players: right side' };
const ACTIONS = { gas: 'Throttle', brake: 'Brake', left: 'Steer left', right: 'Steer right', down: 'Gear down',
  up: 'Gear up', boost: 'Boost', other: 'Other ability', next: 'Next item', view: 'Camera view', back: 'Look back', reset: 'Reset car' };
const NAMES = { ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→', ShiftLeft: 'Left Shift', ShiftRight: 'Right Shift' };
const name = (code) => NAMES[code] ?? code.replace(/^(Key|Digit)/, '').replace(/^Numpad/, 'Num ');

let scheme = 'any';
let waiting = null; // the action waiting for a key press

function relabel() {
  for (const s of Object.keys(KEY_LABELS)) {
    const show = (a) => name(KEYS[s][a][0] ?? '?').replaceAll(' ', '_');
    const same = (...acts) => acts.every((a) => String(KEYS[s][a]) === String(DEFAULT_KEYS[s][a]));
    const set = (label, ...acts) => { KEY_LABELS[s][label] = same(...acts) ? DEFAULT_LABELS[s][label] : acts.map(show).join(' '); };
    set('steer', 'left', 'right');
    set('gears', 'down', 'up');
    for (const a of ['gas', 'brake', 'boost', 'other', 'next', 'view', 'back', 'reset']) set(a, a);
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
  title.textContent = 'Edit keys';
  const pick = document.createElement('select');
  for (const [value, text] of Object.entries(SCHEMES)) pick.add(new Option(text, value, false, value === scheme));
  pick.onchange = () => { scheme = pick.value; waiting = null; draw(); };
  const rows = Object.entries(ACTIONS).map(([action, text]) => {
    const row = document.createElement('div');
    row.className = 'row';
    const keys = KEYS[scheme][action].map(name).join(' or ') || 'Not set';
    row.append(text, button(waiting === action ? 'Press a key…' : keys, () => { waiting = action; draw(); }));
    return row;
  });
  const ends = document.createElement('div');
  ends.className = 'row';
  ends.append(
    button('Restore defaults', () => { Object.assign(KEYS[scheme], structuredClone(DEFAULT_KEYS[scheme])); waiting = null; save(); draw(); }),
    button('Done', () => dialog.close()),
  );
  dialog.replaceChildren(title, pick, ...rows, ends);
}

// While the screen is open, key presses must not reach the game.
addEventListener('keydown', (e) => {
  if (!dialog.open) return;
  e.stopImmediatePropagation();
  if (!waiting) return;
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
const open = button('Edit keys', () => { draw(); dialog.showModal(); });
const addButton = () => { if (panel.childElementCount && !panel.contains(open)) panel.prepend(open); };
new MutationObserver(addButton).observe(panel, { childList: true });
addButton();
