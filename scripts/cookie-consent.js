/**
 * cookie-consent.js
 *
 * The cookie popup, on the flat page and the story page.
 *
 * Nothing from Spotify, placebear.com or Google Docs loads before a yes:
 *  - yes: elements with data-src get their src, and onYes runs
 *  - no:  they stay off, and onNo runs. The rest of the site works the same.
 * The answer is kept for a year. Elements with data-ask-cookies forget it and ask again.
 * What the popup promises is also written down in pages/privacy.html: change both.
 */

const COOKIE_NAME = 'cookieConsent';

// Not the old 'accepted': that yes was given before the popup said what it loads, so those visitors are asked once more.
const YES = 'yes';
const NO = 'no';

function readAnswer() {
  const entry = document.cookie.split('; ').find((c) => c.startsWith(`${COOKIE_NAME}=`));
  return entry?.split('=')[1];
}

function saveAnswer(answer) {
  document.cookie = `${COOKIE_NAME}=${answer}; max-age=${365 * 24 * 60 * 60}; path=/; SameSite=Lax`;
}

function buildPopup() {
  const privacyUrl = new URL('../pages/privacy.html', import.meta.url).href;
  const popup = document.createElement('div');
  popup.id = 'cookie-popup';
  popup.setAttribute('role', 'dialog');
  popup.setAttribute('aria-modal', 'true');
  popup.setAttribute('aria-labelledby', 'cookie-popup-title');
  popup.tabIndex = -1;
  popup.innerHTML = `
    <p id="cookie-popup-title"><strong>I like cookies :3 Do you?</strong></p>
    <p><b>Yes:</b> we load our Spotify playlist, the bear picture (placebear.com) and our story (Google Docs). Those sites then see your IP address, and can set their own cookies.</p>
    <p><b>No:</b> those three stay off. Everything else works the same.</p>
    <p>One cookie of ours remembers your answer for a year. <a href="${privacyUrl}">More about your data</a></p>
    <div class="cookie-popup__actions">
      <button type="button" id="cookie-yes">yes I do</button>
      <button type="button" id="cookie-no">no thanks</button>
    </div>`;
  return popup;
}

/**
 * Ask, or use the answer from last time.
 *
 * @param {object} [options]
 * @param {() => void} [options.onYes]
 * @param {() => void} [options.onNo]
 */
export function initCookieConsent({ onYes, onNo } = {}) {
  function apply(answer) {
    document.documentElement.dataset.cookies = answer;
    if (answer === YES) {
      document.querySelectorAll('[data-src]').forEach((element) => { element.src = element.dataset.src; });
      onYes?.();
    } else {
      onNo?.();
    }
  }

  document.querySelectorAll('[data-ask-cookies]').forEach((button) => button.addEventListener('click', () => {
    document.cookie = `${COOKIE_NAME}=; max-age=0; path=/; SameSite=Lax`;
    // A fresh page is the only way to get rid of what Spotify has already loaded.
    window.location.reload();
  }));

  const earlier = readAnswer();
  if (earlier === YES || earlier === NO) {
    apply(earlier);
    return;
  }

  const popup = buildPopup();
  document.body.append(popup);
  document.body.classList.add('blur');
  popup.focus({ preventScroll: true });

  const answerWith = (answer) => () => {
    saveAnswer(answer);
    popup.remove();
    document.body.classList.remove('blur');
    apply(answer);
  };
  popup.querySelector('#cookie-yes').addEventListener('click', answerWith(YES));
  popup.querySelector('#cookie-no').addEventListener('click', answerWith(NO));
}
