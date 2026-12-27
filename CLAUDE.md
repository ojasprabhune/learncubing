# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

Learn Cubing: a CFOP course and trainer (React 19 + Vite + TypeScript, three.js, ts-fsrs), served at `ojasprabhune.github.io/learncubing/`. Node runs the `.ts` files directly, so imports use `.ts`/`.tsx` extensions and `erasableSyntaxOnly` is on (no enums, no constructor parameter properties).

## Commands

- `npm run dev` — dev server (base path is `/learncubing/`)
- `npm run typecheck` — `tsc --noEmit`
- `npm test` — vitest (`tests/*.test.ts`); one file: `npx vitest run tests/course.test.ts`, one test: `-t "name"`
- `npm run test:browser` — Playwright in a bundled Chromium (`npx playwright install chromium` once); one spec: `npx playwright test app -g "timer"`. Starts its own Vite on port 5199.
- `npm run test:built` — build, then check the built site (`playwright.live.config.ts`); set `LIVE_URL=https://ojasprabhune.github.io/learncubing/` to check the deployed site instead
- `npm run setups` — regenerate `src/data/setups.json`; **required after changing any algorithm** (only recomputes changed ones)
- `npm run deploy` — `scripts/deploy.sh`: typecheck, vitest + Playwright in parallel, build, built-site check, then copies `dist/` into `~/Documents/personal/dotfolders/learncubing` and pushes only that folder. Nothing publishes unless all checks pass. Pages is OFF on this repo's own remote; the site is served from the `dotfolders` repo.

## Architecture

- **Engine (`src/cube/`)**: own 54-sticker facelet model. `state[i]` = home slot of the sticker now in slot `i`. Face order U R F D L B; colors U yellow, D white, F green, B blue, R orange, L red. `solver.ts`/`verify.ts` find setups and verify algorithms.
- **Data (`src/data/`)**: case lists (PLL, OLL, F2L, advanced F2L, COLL, Winter Variation) each with a main algorithm and `alts`. Tests build every case from cube rules and check each algorithm, so a wrong or missing algorithm fails `npm test`. `setups.json` precomputes 16 setups per case; the worker (`src/problems/worker.ts`) solves chains, custom algorithms and scrambles live.
- **Problems (`src/problems/`)**: turn a `ProblemSpec` into setup moves + solution steps (single case or chained F2L→OLL→PLL). Run in a worker via `client.ts`.
- **Course (`src/course/`)**: `plan.ts` stages and unlocks, `session.ts` lessons/review/recognition rounds and the Today list, `progress.ts` folds events into `Progress` (FSRS scheduling), `days.ts` timer days (4 AM to 4 AM), `cue.ts` PLL cues and swap arrows.
- **Progress is an append-only event log** (`src/store/`): IndexedDB `learncubing` (stores `events`, `waiting`, `meta`), merged by event id. `store.ts` is the single store; every change goes through `add()`. Without the lifefolders password, results stay in memory only (`visit`) and anything that would save calls `edit()` to ask for the password first. Sync talks to the lifefolders backend at `/api/cubing/events` with the token in localStorage `life_token`, shared with lifefolders on the same origin. Results are sent in batches (after finishing a run, 90 s idle, page hide), never on a timer, because the database has a monthly compute allowance.
- **UI (`src/ui/`)**: hash routing (`router.ts`; GitHub Pages can't rewrite paths). Layout is an 8px unit grid with hairline gaps; dark, Swiss, minimal. Keep new UI inside this style and avoid adding tabs or modes.
- **3D view (`src/view/Cube3D.ts`)**: renders and animates the cube; tests read stickers back with `readStickers()`.
- **`src/vision/` and `tests/vision/`**: the opt-in webcam (Camera next to Auto and Letters in `Practice.tsx`). `tracker.ts` compares rendered poses with each frame and keeps beliefs over the listed turn, strays and undos; `learn.ts` learns colors from four holds; `worker.ts` runs both off the main thread; `src/ui/useCamera.ts` and `CameraPanel.tsx` are the UI side. Tests: `tests/vision.test.ts` (made-up films from `tests/vision/film.ts`) and `tests/browser/camera-*.spec.ts` (Chrome fed a recording built by `tests/vision/video.ts`, needs `ffmpeg`, cached in `.cache/`). Not yet tuned on real video.
- `public/sw.js` caches only `learncubing-*` caches. It must never touch other apps' caches on the shared origin.

## Gotchas

- Never run the lifefolders backend locally with its real settings; it would hit the production database.
- Browser tests use `tests/browser/server.ts` (`FakeServer`) and must never reach the real server.
- Commit messages end with the `Co-Authored-By` line given by the session; the `clips/` folder (real webcam recordings) is gitignored and stays on the Mac.
