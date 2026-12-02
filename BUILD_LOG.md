# BUILD_LOG — Ember GP (best-racing-game-20261202-2000)

Rebuild session: 3 Des 2026, 03:11–03:45 WIB (post-opening; bounty opened 03:00 WIB).
Repo created after opening: https://github.com/Mitselwixel/ember-gp-racing (20:12:26Z).
Kit fresh: best-racing-game-20261202-2000-kit.tar.gz, 17,237,507 bytes,
sha256 210eb9a297a09a7adb331235dc0fea80782b6e9b533a697248d2a0180155f7aa,
kit level 94, bundle_sha256 761a23c93f9c9782655bfe9e1dc049786b799a4e81f1730a0996a0992070605e.

## What was built (all files written fresh in this session)

Ember GP — a pseudo-3D OutRun-style racer on the sunset "Ember Coast"
circuit: 610 segments, 8 named zones, 3 laps, 7 AI rivals with distinct
characters, nitro (3 charges, +1/lap), cyan boost pads, handbrake drift,
off-road slowdown, collisions with sparks, live HUD (LAP, POS, lap times,
minimap, nitro, speed), countdown, pause, results table with best lap.

- `game/src/config.js` — all tuning in one place (1280x480, physics, rivals)
- `game/src/random.js` — mulberry32 seeded RNG
- `game/src/track.js` — circuit builder (sections, hills, zones, sprites)
- `game/src/world.js` — race simulation: laps, positions, AI, collisions, nitro
- `game/src/render.js` — pseudo-3D road, sprites, cars, HUD, overlays
- `game/src/input.js` — keyboard + mouse
- `game/src/audio.js` — synthesised WebAudio SFX + music, no audio files
- `game/src/shots.js` — deterministic `?shot=` scenes + autopilot
- `game/src/main.js` — loop + state machine (menu/countdown/racing/paused/finished)
- `main.ts` — Node 22 entrypoint, copies game/ + screenshots/ and writes dossier.json
- `serve.ts` — tiny static dev server on :8080

## Fixes found by testing (Node sim + Playwright)

1. Player speed was never clamped — speedometer showed 987 km/h. Added a
   top-speed clamp (nitro/boost raise it briefly) and a boost timer.
2. Collisions slowed the player multiplicatively every frame — now one bump
   per rival per 0.5 s.
3. Rivals that finished kept driving and inflated the leader's distance —
   each car now records its own finish time at the line.
4. Autopilot finished last (~5 s behind); after tuning (centrifugal 0.26,
   off-road cap, hairpin lift-off, rival pace, corner speed limit shared with
   the player, milder AI traffic slowdown) it wins by ~2–3.5 s with perfect
   play across seeds — a human making a few mistakes finishes 3rd–5th.
   Finish shot uses seed 12 → 1st place, 33.5 s (Blaze 2nd, 35.6 s).
5. Render bugs fixed after visual review: road drifted off-screen in sharp
   corners (world-x accumulated twice — track + renderer), minimap was a
   thin triangle (now integrated from heading, a real circuit shape), rival
   cars were filtered out by a wrong scale threshold (0.004 → 0.00003),
   menu text hidden by the blink phase (blink removed for frozen shots).

## Checks

- Node sim: full autopilot races finish in ~41–43 s, 3 laps, positions sane.
- Playwright screenshots 1280x480, JPEG q80, each ≤ 256 KiB (verified below).
- `MAKEFUN_OUTPUT_DIR=out node main.ts` → dossier.json, 0 refusals.
- Determinism: two runs to different folders, `diff -r` identical.
- `node cli/makefun.mjs check` from the fresh kit — see submit notes.
