// A private video: its folder on the download server is named after the code, so without the code there is nothing to find here.
// The code comes from the field or from the link (nele.pet/trailer/#code; browsers never send the part after # to a server).
const HOME = ['localhost', '127.0.0.1'].includes(location.hostname) ? new URL('test-files/', location.href).href : 'https://dl.nele.pet/v/';
const $ = (id) => document.getElementById(id), video = $('video');
let list = null, base = '', film = 0, size = 0;

const clean = (text) => { const t = text.trim(), part = t.includes('#') ? t.slice(t.lastIndexOf('#') + 1) : t; return part.toLowerCase().replace(/[^a-z0-9]/g, '').replace(/(.{4})(?=.)/g, '$1-'); };

function ask(message = '') {
  video.pause();
  video.removeAttribute('src');
  $('show').hidden = true;
  $('ask').hidden = false;
  $('wrong').textContent = message;
  $('code').focus();
}

/** Puts the chosen film in the player; goes on at the same second when only the quality changes. */
function play(at = 0, running = false) {
  const { files } = list.films[film], file = files[size];
  $('trouble').textContent = '';
  video.src = base + file.src;
  video.poster = list.films[film].poster ? base + list.films[film].poster : '';
  if (at) video.addEventListener('loadedmetadata', () => { video.currentTime = at; }, { once: true });
  if (running) video.play().catch(() => {});
  $('save').href = base + (list.films[film].original ?? file.src);
  for (const [box, chosen] of [['films', film], ['sizes', size]]) [...$(box).children].forEach((b, i) => b.setAttribute('aria-pressed', i === chosen));
}

function buttons(box, names, pick) {
  $(box).replaceChildren(...names.map((name, i) => { const b = document.createElement('button'); b.type = 'button'; b.textContent = name; b.onclick = () => pick(i); return b; }));
  $(box).hidden = names.length < 2;
}

async function enter(text) {
  const code = clean(text);
  if (code.length !== 19) return ask('That code is not complete. It has 16 letters and numbers.');
  $('go').disabled = true;
  try {
    const answer = await fetch(`${HOME}${code}/list.json`, { cache: 'no-store' });
    if (answer.status === 404) return ask('That code does not work. It may have a typo, or it was changed.');
    if (!answer.ok) throw new Error(answer.status);
    list = await answer.json();
  } catch { return ask('The video server does not answer right now. Please try again later.'); } finally { $('go').disabled = false; }
  base = `${HOME}${code}/`; film = size = 0;
  history.replaceState(null, '', '#' + code);
  $('title').textContent = document.title = list.title;
  buttons('films', list.films.map((f) => f.name), (i) => { if (i !== film) { film = i; play(0, !video.paused); } });
  buttons('sizes', list.films[0].files.map((f) => f.name), (i) => { if (i !== size) { size = i; play(video.currentTime, !video.paused); } });
  $('ask').hidden = true;
  $('show').hidden = false;
  play();
}

video.addEventListener('error', () => { if (video.getAttribute('src')) $('trouble').textContent = 'The video does not load. Try the other quality, or come back later.'; });
$('ask').addEventListener('submit', (e) => { e.preventDefault(); enter($('code').value); });
const fromLink = () => (location.hash.length > 1 ? enter(location.hash) : ask());
addEventListener('hashchange', fromLink);
fromLink();
