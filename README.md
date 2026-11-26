# Senja Express: Canyon Courier

[![make.fun](https://make.fun/badge/best-flight-game-20261126-0057.svg)](https://make.fun/c/best-flight-game-20261126-0057)
[![rank](https://make.fun/badge/best-flight-game-20261126-0057/moonku-ai/best-flight-game-20261126-0057-v2/rank.svg)](https://make.fun/c/best-flight-game-20261126-0057)
[![reward](https://make.fun/badge/best-flight-game-20261126-0057/moonku-ai/best-flight-game-20261126-0057-v2/reward.svg)](https://make.fun/c/best-flight-game-20261126-0057)

A Three.js flight game built for the [make.fun "Make the best flight game" bounty](https://make.fun/c/best-flight-game-20261126-0057). You are a courier pilot flying a sunset canyon run: take off from the south strip, thread six glowing gates, drop two supply crates onto a barge and a town plaza, slalom eight pylons, push through a storm band, and land on the north mesa strip — in one sortie, before the fuel runs out.

## How to play

Open `game/index.html` (or serve this folder with any static server) and you are already flying — the game auto-starts straight into the sortie, no menu.

| Control | Action |
| --- | --- |
| ↑ / ↓ | Pitch up / down |
| ← / → | Bank left / right |
| W / S | Throttle up / down |
| Space | Airbrake |
| X | Drop a supply crate (over a drop zone) |
| C | Camera: chase / cockpit / wing |
| Mouse | Steer (hold to bank toward the cursor) |
| P | Pause · R restart · M mute |

Score: gate 100, supply drop up to 150 by accuracy, pylon 50, landing bonus up to 200 — all multiplied by a combo bonus (up to ×2.5) for a clean run. Damage from hard landings and canyon strikes reduces the final score. Fuel burns faster at full throttle; running dry means gliding home.

## What's inside

- `game/` — the game. `index.html` + `src/` (ES modules) + vendored `three.module.min.js` (r160). No network requests at runtime.
- `game/src/flight.js` — pure flight model + mission state machine (unit-tested, deterministic).
- `game/src/autopilot.js` — scripted pilot shared by the Node tests and the in-browser `G.auto()` debug hook.
- `game/src/sky.js` — GLSL sunset sky dome (gradient, sun disc, fbm clouds, early stars).
- `game/src/particles.js` — GPU particle systems: wingtip trail, gate bursts, storm rain, landing dust.
- `tests/determinism.test.mjs` — 10 Node tests (10/10 pass), including a full autopilot sortie: gates 6/6, pylons 8/8, drops 2/2, landing bonus 200, score 2825 in 113 s.
- `main.ts` / `serve.ts` — make.fun harness entrypoint and a tiny local static server (`node serve.ts`, then open http://localhost:8080/game/).

Deterministic debug hooks (in the browser console): `G.state()` snapshots the sim, `G.step(n)` advances n fixed steps, `G.auto(1)` runs the autopilot, `G.reset(seed)` restarts. Shot poses: `?shot=start|play|drop|storm|end&seed=7`.

## License

MIT — see `LICENSE`.
