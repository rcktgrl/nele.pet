// The Pawprints page: the whole guestbook, every entry with a paw in one of the colours of the board at the railway's dog park.
import { initPawprints } from './pawprints.js?v=2';

// The server knows the same names (server/data.js).
const COLOURS = { purple: '#a77bea', pink: '#f08cc0', blue: '#45a8e0', yellow: '#e0a93a', green: '#4fb3a6', red: '#e8635f' };
const NAMES = Object.keys(COLOURS);
const PAW = '<svg viewBox="-.85 -.85 1.7 1.55" aria-hidden="true"><ellipse cy=".18" rx=".5" ry=".4"/><ellipse cx="-.56" cy="-.2" rx=".18" ry=".25"/><ellipse cx="-.2" cy="-.52" rx=".18" ry=".25"/><ellipse cx=".2" cy="-.52" rx=".18" ry=".25"/><ellipse cx=".56" cy="-.2" rx=".18" ry=".25"/></svg>';
const $ = (id) => document.getElementById(id);

// Tilts the paw, and colours it where nobody picked one. The same text always gets the same paw, however many come after it.
function hash(text) {
  let n = 7;
  for (const c of text) n = (n * 31 + c.codePointAt(0)) >>> 0;
  return n;
}

function drawEntry({ name, message, date, colour }) {
  const n = hash(date + message), entry = document.createElement('article');
  entry.className = 'paw';
  entry.style.setProperty('--paw', COLOURS[colour] ?? COLOURS[NAMES[n % NAMES.length]]);
  entry.style.setProperty('--tilt', `${(n >>> 4) % 50 - 25}deg`);
  entry.innerHTML = `${PAW}<div><p class="paw__text"></p><p class="paw__who"><b></b> <time></time></p></div>`;
  entry.querySelector('.paw__text').textContent = message;
  entry.querySelector('b').textContent = name;
  const time = entry.querySelector('time');
  time.dateTime = date;
  time.textContent = new Date(date).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });
  return entry;
}

// One paw per colour to pick from, starting with a random one.
const first = NAMES[Math.floor(Math.random() * NAMES.length)];
$('paw-colours').innerHTML = NAMES.map((c) => `<label style="--paw: ${COLOURS[c]}" title="${c}"><input type="radio" name="colour" value="${c}" aria-label="${c}"${c === first ? ' checked' : ''}>${PAW}</label>`).join('');

$('paw-form').addEventListener('submit', (e) => e.preventDefault());
initPawprints({
  nameInput: $('paw-name'),
  messageInput: $('paw-input'),
  submitButton: $('paw-submit'),
  feedbackElement: $('paw-feedback'),
  listElement: $('paw-prints'),
  panelElement: $('paw-prints'),
  limit: 100,
  drawEntry,
  pickedColour: () => $('paw-form').elements.colour.value,
  openNow: true,
});
