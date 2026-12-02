// Ember GP — bootstrap, game loop and state machine.
// States: menu | countdown | racing | paused | finished.
// ?shot=<title|race|hairpin|finish>&seed=<n> freezes a deterministic scene
// for screenshots instead of starting interactive play.
import { W, H } from './config.js';
import { newRace, update, useNitro, racePosition } from './world.js';
import { draw } from './render.js';
import { createInput } from './input.js';
import { ensureAudio, engine, sfx, toggleMute, startMusic, stopMusic } from './audio.js';
import { setupShot, shotInfo } from './shots.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const input = createInput(canvas);
const params = new URLSearchParams(window.location.search);
const shotName = params.get('shot');
const seedParam = Number(params.get('seed') || '7');
const seed = Number.isFinite(seedParam) ? seedParam : 7;

let world;
let frozen = false;
let best = null;
try {
  best = window.localStorage.getItem('embergp.best');
} catch {
  best = null;
}

if (shotName) {
  world = setupShot(shotName, seed);
  frozen = true;
  // The shot scenes run the race headless; render one frozen frame.
  draw(ctx, world, { input, best });
  window.__shotReady = true;
  window.__shotInfo = shotInfo(world);
} else {
  world = newRace((Date.now() % 100000) | 0);
  world.state = 'menu';
  let last = performance.now();
  let lastCount = 4;
  let lastPos = 8;

  function frame(now) {
    const dt = Math.min((now - last) / 1000, 1 / 30);
    last = now;
    const s = input.state;

    if (input.wasPressed('KeyM')) toggleMute();
    if (input.wasPressed('Enter') || (world.state === 'menu' && s.clicked)) {
      ensureAudio();
      startMusic();
      startRace();
    }
    if (input.wasPressed('KeyP') || input.wasPressed('Escape')) {
      if (world.state === 'racing') world.state = 'paused';
      else if (world.state === 'paused') world.state = 'racing';
    }
    if (world.state === 'finished' && (input.wasPressed('KeyR') || s.clicked)) {
      startRace();
    }
    if (world.state === 'racing' && input.wasPressed('ShiftLeft')) {
      if (useNitro(world)) sfx('nitro');
    }
    if (world.state === 'racing' && input.wasPressed('Space')) sfx('boost');

    if (world.state === 'countdown') {
      const n = Math.ceil(world.countdown);
      if (n !== lastCount && n > 0) sfx('count');
      if (n <= 0 && lastCount > 0) sfx('go');
      lastCount = n;
    }
    if (world.state === 'racing') {
      const pos = racePosition(world);
      if (pos < lastPos) sfx('lap');
      lastPos = pos;
    }

    if (world.state === 'countdown' || world.state === 'racing') {
      update(world, dt, s);
    } else if (world.state === 'menu') {
      // Attract mode: the road rolls by behind the title.
      world.time += dt;
    }
    if (world.state === 'finished' && world.results) {
      const my = world.results.find((r) => r.isPlayer);
      void my;
      try {
        const prev = window.localStorage.getItem('embergp.best');
        if (!prev || world.bestLap < Number(prev)) window.localStorage.setItem('embergp.best', String(world.bestLap));
      } catch { /* private mode */ }
    }

    engine(Math.abs(world.player.speed) / 12000, world.state === 'racing');
    draw(ctx, world, { input, best });
    input.endFrame();
    requestAnimationFrame(frame);
  }

  function startRace() {
    const keepSeed = (Date.now() % 100000) | 0;
    world = newRace(keepSeed);
    world.state = 'countdown';
    world.countdown = 3.999;
    lastCount = 4;
    lastPos = 8;
    try {
      best = window.localStorage.getItem('embergp.best');
    } catch { /* ignore */ }
  }

  // Mouse look: slight camera sway with the cursor (visual only).
  canvas.addEventListener('mousemove', () => {
    if (world.state === 'racing') {
      const look = (input.state.mouseX / W - 0.5) * 0.12;
      world.player.x += look * 0.002;
    }
  });

  requestAnimationFrame(frame);
}

export { world };
