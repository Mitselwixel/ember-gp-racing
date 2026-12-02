// Deterministic screenshot scenes: ?shot=<name>&seed=<n>.
// Every scene plays the real game code (newRace + update with a fixed-step
// autopilot) from a fixed seed, then freezes one frame and raises
// window.__shotReady. Nothing here is a mock: the screenshots show the game.
import { TOTAL_LAPS } from './config.js';
import { TRACK, newRace, update, useNitro, racePosition } from './world.js';
import { segmentAt } from './track.js';

const DT = 1 / 60;

export function autopilot(world, input) {
  const p = world.player;
  const seg = segmentAt(TRACK, p.z);
  input.up = true;
  input.down = false;
  input.space = false;
  // Brake for the sharpest corners like a real driver: lift off in the
  // esses and chicane, brake into the hairpin.
  if (Math.abs(seg.curve) >= 4.5 && p.speed > 9000) {
    input.up = false;
    input.down = true;
  } else if (Math.abs(seg.curve) >= 3 && p.speed > 10500) {
    input.up = false;
  }
  // Steer back to the racing line, against the curve: a proportional target
  // (centre of the road, biased slightly into the corner to cancel the
  // centrifugal push). Binary steering pulses around the equilibrium, so the
  // equilibrium itself must sit on the asphalt, not off it.
  const steer = -(p.x * 1.5) - seg.curve * 0.08;
  input.left = steer < -0.1;
  input.right = steer > 0.1;
  // Dodge the car directly ahead.
  const ahead = world.rivals.find((o) => o.z > p.z && o.z - p.z < 1400 && Math.abs(o.x - p.x) < 0.5);
  if (ahead) {
    input.left = ahead.x > p.x;
    input.right = ahead.x <= p.x;
  }
  // Nitro on long straights only, never in the corners.
  if (Math.abs(seg.curve) < 0.3 && p.speed > 7000 && (p.nitro || 0) > 0) {
    useNitro(world);
  }
}

function runTicks(world, ticks, drive = true) {
  const input = { up: false, down: false, left: false, right: false, space: false };
  for (let i = 0; i < ticks; i++) {
    if (world.state === 'finished') break;
    if (drive && world.state === 'racing') autopilot(world, input);
    update(world, DT, input);
  }
  return world;
}


export function setupShot(name, seed) {
  if (name === 'title') {
    // Menu over a slow attract drive: AI cars race, camera follows the player
    // car on autopilot, title overlay on top.
    const world = newRace(seed);
    world.state = 'menu';
    // Let the attract camera roll: simulate racing, then show the menu over it.
    world.state = 'racing';
    world.countdown = 0;
    runTicks(world, 60 * 9);
    world.state = 'menu';
    return world;
  }
  if (name === 'race') {
    // Mid-race, lap 1, Sunset Bend: player slipstreaming two rivals.
    const world = newRace(seed);
    world.state = 'racing';
    world.countdown = 0;
    world.player.z = 16000;
    world.player.x = 0.3;
    world.player.speed = 8000;
    world.rivals[0].z = 19200;
    world.rivals[0].x = -0.6;
    world.rivals[0].speed = 9000;
    world.rivals[1].z = 18400;
    world.rivals[1].x = 0.6;
    world.rivals[1].speed = 9000;
    world.rivals[2].z = 17800;
    world.rivals[2].x = 0.0;
    world.rivals[2].speed = 9000;
    runTicks(world, 45);
    return world;
  }
  if (name === 'hairpin') {
    // Lap 2, Coast Hairpin: nitro burning, boost pad just ahead.
    const world = newRace(seed);
    world.state = 'racing';
    world.countdown = 0;
    world.player.lap = 1;
    world.player.z = 47800;
    world.player.x = 0.5;
    world.player.speed = 9500;
    world.player.nitro = 2;
    world.raceTime = 19.5;
    world.lapStart = 14.0;
    world.lapTimes = [14.0];
    world.bestLap = 14.0;
    for (const r of world.rivals) r.lap = 1;
    world.rivals[0].z = 48700;
    world.rivals[0].x = -0.3;
    world.rivals[0].speed = 9200;
    world.rivals[1].z = 49000;
    world.rivals[1].x = 0.4;
    world.rivals[1].speed = 9200;
    world.rivals[2].z = 49300;
    world.rivals[2].x = -0.6;
    world.rivals[2].speed = 9200;
    world.rivals[3].z = 47400;
    world.rivals[3].x = 0.7;
    world.rivals[3].speed = 9200;
    runTicks(world, 30);
    useNitro(world);
    runTicks(world, 15, false);
    return world;
  }
  if (name === 'finish') {
    // A full race on autopilot, frozen on the results screen.
    const world = newRace(seed);
    world.state = 'racing';
    world.countdown = 0;
    runTicks(world, 60 * 240);
    if (world.state !== 'finished') {
      // Autopilot should have finished; if not, fast-forward the clock in
      // bigger steps is wrong (physics breaks), so just keep ticking.
      runTicks(world, 60 * 120);
    }
    return world;
  }
  return null;
}

export function shotInfo(world) {
  return {
    state: world.state,
    pos: racePosition(world),
    lap: Math.min(world.player.lap + 1, TOTAL_LAPS),
    speedKmh: Math.min(340, Math.round(Math.abs(world.player.speed) / 12000 * 312)),
    results: world.results,
  };
}
