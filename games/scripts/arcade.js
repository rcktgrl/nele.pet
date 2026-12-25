/**
 * The account part of the arcade page: make an account, get one back with its recovery code,
 * rename, get a new code, log out. Playing needs no account.
 */
import { currentUser, register, recover, rename, newRecoveryCode, refresh, logout } from './account.js';

const $ = (id) => document.getElementById(id);
const dialog = $('account-dialog');
const views = [...dialog.querySelectorAll('[data-view]')];

function showUser() {
  const user = currentUser();
  $('user-pill').textContent = user ? `Logged in as ${user.name}` : 'Playing as a guest: your times and scores aren’t saved online.';
  $('account-open').textContent = user ? 'Account options' : 'Log in or register';
}

function show(name) {
  for (const view of views) view.hidden = view.dataset.view !== name;
  for (const say of dialog.querySelectorAll('.auth-say')) say.textContent = '';
  if (!dialog.open) dialog.showModal();
  dialog.querySelector(`[data-view="${name}"] :is(input, button)`)?.focus();
}

function showCode(code) {
  $('code-name').textContent = currentUser().name;
  $('code-text').textContent = code;
  $('code-copy').textContent = 'Copy';
  $('code-saved').checked = false;
  $('code-done').disabled = true;
  show('code');
}

/** Runs a form's action once, with its message underneath. */
function onSubmit(id, busy, action) {
  const form = $(id), button = form.querySelector('[type="submit"]'), say = form.querySelector('.auth-say');
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    button.disabled = true;
    say.textContent = busy;
    try { say.textContent = await action(form.querySelector('input').value.trim()) ?? ''; form.reset(); } catch (error) { say.textContent = error.message; }
    button.disabled = false;
    showUser();
  });
}

$('account-open').addEventListener('click', () => show(currentUser() ? 'options' : 'start'));
for (const button of dialog.querySelectorAll('[data-go]')) button.addEventListener('click', () => show(button.dataset.go));
for (const button of dialog.querySelectorAll('[data-close]')) button.addEventListener('click', () => dialog.close());

onSubmit('register-form', 'Creating your account…', async (name) => { showCode(await register(name)); });
onSubmit('recover-form', 'Checking…', async (code) => { await recover(code); dialog.close(); });
onSubmit('rename-form', 'Changing…', async (name) => { await rename(name); return 'Done. Your records carry the new name too.'; });

$('new-code').addEventListener('click', async () => {
  try { showCode(await newRecoveryCode()); } catch (error) { $('options-say').textContent = error.message; showUser(); }
});
$('logout-now').addEventListener('click', async () => { await logout(); dialog.close(); showUser(); });

$('code-copy').addEventListener('click', async () => {
  try { await navigator.clipboard.writeText($('code-text').textContent); $('code-copy').textContent = 'Copied'; } catch { $('code-copy').textContent = 'Select it and copy by hand'; }
});
$('code-saved').addEventListener('change', (event) => { $('code-done').disabled = !event.target.checked; });
// The code is shown only once, so Escape must not lose it.
dialog.addEventListener('cancel', (event) => { if (!$('code-done').closest('[data-view]').hidden && $('code-done').disabled) event.preventDefault(); });

showUser();
await refresh();
showUser();
