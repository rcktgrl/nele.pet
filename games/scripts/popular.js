/**
 * Sorts the arcade cards by how often each game was opened from this page, most played first.
 * The first two cards are the newest games and stay on top. If the arcade server can't be
 * reached, the order in index.html stays. Only a number per game is kept, nothing about who played.
 */
const PLAYS = 'https://arcade.nele.pet/api/plays';
const NEWEST = 2;

const list = document.querySelector('.games');
const gameOf = (card) => card.querySelector('a').getAttribute('href').split('/')[1]; // its folder in games/

list.addEventListener('click', (event) => {
  const card = event.target.closest('a') && event.target.closest('.game');
  // keepalive: the page is already leaving for the game
  if (card) fetch(`${PLAYS}/${gameOf(card)}`, { method: 'POST', keepalive: true }).catch(() => { /* not counted */ });
});

fetch(PLAYS)
  .then((res) => (res.ok ? res.json() : Promise.reject(res.status)))
  .then(({ plays }) => {
    const rest = [...list.querySelectorAll('.game')].slice(NEWEST);
    const count = (card) => plays[gameOf(card)] ?? 0;
    list.append(...rest.sort((a, b) => count(b) - count(a)));
  })
  .catch(() => { /* keep the order in index.html */ });
