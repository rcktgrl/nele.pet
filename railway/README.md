# Pillow Fort Line

The main page of nele.pet: a model railway in a pillow fort (three.js). Every stop is one part of the site.

- `npm install`, then `npm run dev` (needs nothing else, files next door are served too)
- `npm run build` writes `../index.html` and one hashed script into `../assets/railway/`. Commit both, GitHub Pages serves them as they are. Never edit those two by hand.
- `index.html` cards and texts · `src/land.js` board, hills, track, trees, the fort · `src/stops.js` village and stops · `src/train.js` railbus · `src/main.js` camera, riding, sound, live parts · `src/lens.js` focus blur
- The flat main page is `../flat.html` (styles in `../styles/base.css`, shared with the pages below it, and `../styles/flat.css`, station photo `../assets/railway/station*.webp`) and shares its guestbook script with this one.
- Handy while working: `?night=1`, `?night=0`, `#arcade` (start at a stop), `?test` (`window.__fort`)

Material photos: Poly Haven, CC0. Bark: Lucy (lucy.moe). Font: Atkinson Hyperlegible (OFL).

## People and cars

- `tools/people.py LIBRARY RAW [look…]` makes the cast (bodies, poses, clothes, fur, the space dog); `tools/cars.py RAW` makes the car bodies. `tools/pack.sh RAW` thins both out and writes `../assets/railway/people` (one gzipped `people.bin` plus a picture per look).
- The bodies, clothes and hair come from [MakeHuman](https://github.com/makehumancommunity/makehuman) (its assets are CC0). The library isn't in this repository: `base.obj`, `default.mhskel`, `default_weights.mhw`, the targets in `tg/` and the system assets in `sys/`. Python needs numpy, scipy, scikit-image and Pillow.
- `src/people.js` places somebody (`figure(k, x, y, z, turn, 'kiki-phone', furLayers)`), `src/cars.js` adds paint, wheels, glass and seats.
- `look.html` is a studio for them while `npx vite` runs: `/look.html?who=nyx-stand,catt-wave` or `/look.html?cars`.

## Gallery wall

It hangs the newest five from `../gallery/list.json`. How to add a picture: `../gallery/README.md`.
