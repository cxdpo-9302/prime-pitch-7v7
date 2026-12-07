# Prime Pitch 7v7

[![make.fun · best-soccer-game-20261207-1600](https://make.fun/badge/best-soccer-game-20261207-1600.svg)](https://make.fun/bounty/best-soccer-game-20261207-1600?utm_source=github&utm_medium=readme&utm_campaign=best-soccer-game-20261207-1600)
[![rank](https://make.fun/badge/best-soccer-game-20261207-1600/cxdpo-9302/prime-pitch-7v7/rank.svg)](https://make.fun/bounty/best-soccer-game-20261207-1600/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-soccer-game-20261207-1600)
[![reward](https://make.fun/badge/best-soccer-game-20261207-1600/cxdpo-9302/prime-pitch-7v7/reward.svg)](https://make.fun/bounty/best-soccer-game-20261207-1600?utm_source=github&utm_medium=readme&utm_campaign=best-soccer-game-20261207-1600)

An original broadcast-style 7v7 soccer game built with plain HTML5 Canvas 2D and vanilla JavaScript — no engine, no build step, no network requests. **Crimson Rovers (CRV)** face **Azure Athletic (AZA)** in a 1-2-3-1 formation under a smooth TV-style camera: striped pitch with true-proportion markings, a broadcast scoreboard, two halves, goal celebrations with kickoff resets, and a full-time results panel.

## Gameplay & Controls
- **Gameplay:** Positional team play with formation runs off the ball. Build up with short passes, split the defence with through balls, charge up shots for power, win the ball back with sliding tackles, and rely on a keeper who comes off his line and dives for saves. Goals trigger a celebration and a kickoff reset; the match clock runs through both halves to a full-time panel with the final score and match stats.
- **Controls:** Move the active player with **WASD** or the **arrow keys**; separate keys handle the short pass, the through ball, the charged shot and the sliding tackle (see `game/src/input.js` for the exact bindings). Switch control to the teammate nearest the ball automatically as play develops.
- **Local Play & Shot Modes:** Open `game/index.html` directly (`file://`) or run `node serve.ts` and open `http://localhost:8080`. The deterministic shot states used for the screenshots in `screenshots/` are defined in `shots.json`.

## Source Modules
- `game/src/config.js` — Match constants, pitch geometry, team definitions and formation data.
- `game/src/world.js` — Simulation state: players, ball physics, goals, clock and match flow.
- `game/src/ai.js` — Teammate and opponent positioning, pressing and keeper behaviour.
- `game/src/camera.js` — Broadcast camera that follows the ball with smooth panning and zoom.
- `game/src/render.js` — Canvas rendering: striped pitch, markings, kits, scoreboard, goal and full-time panels; uses the pre-rendered stand backdrop in `game/assets/` when present.
- `game/src/input.js` — Keyboard bindings for movement, passing, through balls, shots and tackles.
- `game/src/audio.js` — Procedural WebAudio whistle and crowd sounds.
- `game/src/random.js` — Seeded PRNG used by the deterministic shot modes.
- `game/src/shots.js` — Deterministic screenshot states.
- `game/src/main.js` — Bootstrap and the `requestAnimationFrame` game loop.
- `main.ts` — Node 22 entry point: copies `game/` and `screenshots/` to the output directory and writes `dossier.json` via `vendor/makefun-game.ts`.

## License
MIT — see `LICENSE`.
