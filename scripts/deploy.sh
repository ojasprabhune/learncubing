#!/usr/bin/env bash
# Test, build, and publish to ojasprabhune.github.io/learncubing.
# Nothing is published unless every check passes.
set -euo pipefail

HERE="$(cd "$(dirname "$0")/.." && pwd)"
SITE="${SITE_REPO:-$HOME/Documents/personal/dotfolders}"
cd "$HERE"

echo "==> checking algorithms, problems and the app"
npx tsc --noEmit
npx vitest run --reporter=dot &
units=$!
npx playwright test --grep-invert @timing &
browser=$!
wait "$units"
wait "$browser"
# These time how fast the cube plays, so nothing else runs beside them.
npx playwright test --grep @timing --workers=1

echo "==> building"
npx vite build --logLevel warn
npx playwright test -c playwright.live.config.ts

echo "==> copying the build into the site"
cd "$SITE"
[ "$(git branch --show-current)" = main ] || { echo "The site repo isn't on main. Nothing published."; exit 1; }
git pull -q --rebase --autostash origin main
rm -rf "$SITE/learncubing"
mkdir "$SITE/learncubing"
cp -R "$HERE/dist/." "$SITE/learncubing/"

git add learncubing
if git diff --cached --quiet -- learncubing; then
  echo "==> no changes, nothing to publish"
  exit 0
fi
# Only this folder, even if something else is staged.
git commit -q -m "learncubing: update" -- learncubing
git push -q origin main
echo "==> done: https://ojasprabhune.github.io/learncubing/"
