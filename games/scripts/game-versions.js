/**
 * game-versions.js
 *
 * Shows the current version of a game on its arcade card. Each version lives in
 * one place, the game's own index.html, so it is read from there instead of
 * being copied here and going stale on every release.
 * If a lookup fails the card simply shows no version.
 */
const GAMES = [
  ['rmr-version', './red-mesa-rally/index.html', /RMR_VERSION\s*=\s*'([^']+)'/],
  ['tru-version', './turborace-unleashed/index.html', /TRR_VERSION\s*=\s*'([^']+)'/],
  ['trr-version', './turborace-reborn/index.html', /TRR_VERSION\s*=\s*'([^']+)'/],
];
for (const [id, page, pattern] of GAMES) {
  const label = document.getElementById(id);
  if (!label) continue;
  fetch(page, { cache: 'no-cache' })
    .then((res) => res.text())
    .then((text) => { const m = text.match(pattern); if (m) label.textContent = 'v' + m[1]; })
    .catch(() => { /* offline or blocked: leave the label empty */ });
}
