/**
 * "Save your time online?" for players without an account, right on a game's result screen.
 *
 * askForName(box, { why, done }) fills `box` with a small form: pick a username, or log in with a
 * recovery code. `done()` runs once the player has an account; the game then saves what it held back.
 * A new player's recovery code stays on screen afterwards. Colours follow the game.
 */
import { recover, register } from './account.js';

const STYLE = `
.ask-name { margin: 12px 0; padding: 12px 14px; border: 1px solid currentColor; border-radius: 8px; font-size: 15px; line-height: 1.45; text-align: left; user-select: text; }
.ask-name p { margin: 0 0 8px; }
.ask-name p:empty { display: none; }
.ask-name form { display: flex; flex-wrap: wrap; gap: 8px; margin: 0; }
.ask-name input { flex: 1 1 170px; min-width: 0; padding: 8px 10px; border: 0; border-radius: 6px; background: #fff; color: #111; font: inherit; }
.ask-name button { padding: 8px 14px; border: 0; border-radius: 6px; background: #ffd24a; color: #111; font: inherit; font-weight: 700; cursor: pointer; }
.ask-name button:disabled { opacity: .5; }
.ask-name .other { margin-top: 8px; padding: 0; background: none; color: inherit; font-weight: 400; text-decoration: underline; }
.ask-name output { font: 700 17px/1.4 ui-monospace, monospace; user-select: all; }`;

function make(tag, props, ...children) {
  const element = Object.assign(document.createElement(tag), props);
  element.append(...children);
  return element;
}

export function askForName(box, { why, done }) {
  if (!document.getElementById('ask-name-style')) document.head.append(make('style', { id: 'ask-name-style', textContent: STYLE }));
  let withCode = false;

  const text = make('p', { textContent: why });
  const input = make('input', { required: true, spellcheck: false });
  const save = make('button', { type: 'submit' });
  const say = make('p');
  say.setAttribute('aria-live', 'polite');
  const form = make('form', {}, input, save);
  const other = make('button', { type: 'button', className: 'other' });
  const root = make('div', { className: 'ask-name' }, text, say, form, other);

  function mode(code) {
    withCode = code;
    input.value = say.textContent = '';
    input.placeholder = code ? 'Recovery code' : 'Pick a username';
    input.ariaLabel = input.placeholder;
    input.maxLength = code ? 40 : 24;
    input.autocomplete = code ? 'off' : 'username';
    save.textContent = code ? 'Log in' : 'Save';
    other.textContent = code ? 'I’m new here' : 'I already have an account';
  }

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    save.disabled = true;
    say.textContent = 'One moment…';
    try {
      if (withCode) { await recover(input.value.trim()); root.remove(); } else {
        const code = await register(input.value.trim());
        const copy = make('button', { type: 'button', textContent: 'Copy' });
        copy.addEventListener('click', async () => {
          try { await navigator.clipboard.writeText(code); copy.textContent = 'Copied'; } catch { copy.textContent = 'Copy it by hand'; }
        });
        root.replaceChildren(make('p', { textContent: 'You’re in! This recovery code gets you back in on another device. Save it now:' }), make('output', { textContent: code }), ' ', copy);
      }
    } catch (error) {
      say.textContent = error.message;
      save.disabled = false;
      return;
    }
    done();
  });
  other.addEventListener('click', () => { mode(!withCode); input.focus(); });
  // Typing a name must not steer the car or restart the race.
  for (const type of ['keydown', 'keyup', 'keypress']) root.addEventListener(type, (event) => event.stopPropagation());

  mode(false);
  box.replaceChildren(root);
}
