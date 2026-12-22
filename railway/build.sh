#!/bin/sh
# Builds the railway into the repository's root: index.html and one hashed script in assets/railway. GitHub Pages serves both as they are, so commit them.
set -eu; cd "$(dirname "$0")"; [ -d node_modules ] || npm ci
npx vite build --logLevel warn; rm -f ../assets/railway/*.js; cp dist/assets/railway/*.js ../assets/railway/; cp dist/index.html ../index.html; rm -rf dist; ls -l ../index.html ../assets/railway/*.js
