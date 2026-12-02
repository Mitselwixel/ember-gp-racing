// Race state and simulation — pure logic, no DOM, so the same code drives the
// live game and the deterministic screenshot scenes.
import {
  MAX_SPEED, ACCEL, BRAKE, DECEL, OFFROAD_DECEL, OFFROAD_MAX, CENTRIFUGAL,
  STEER_RATE, NITRO_BOOST, PAD_BOOST, NITRO_TIME, NITRO_MAX, TOTAL_LAPS, RIVALS,
  PLAYER_COLOR, PLAYER_NAME, SEG_LEN, BOOST_SEGMENTS,
} from './config.js';
import { buildTrack, segmentAt } from './track.js';
import { makeRng } from './random.js';

export const TRACK = buildTrack();

function carState(name, color, base, curveFactor, style, z, x) {
  return { name, color, base, curveFactor, style, z, x, speed: 0, lap: 0, finished: false, finishTime: 0, wobble: 0, nitro: 0, nitroTime: 0, boostTime: 0, boostCooldown: 0 };
}

export function newRace(seed) {
  const rng = makeRng(seed);
  const grid = [];
  // Player starts last (8th) — chasing the pack is the game.
  const order = [...RIVALS];
  for (let i = order.length - 1; i > 0; i--) {
    const j = Math.floor(rng.next() * (i + 1));
    [order[i], order[j]] = [order[j], order[i]];
  }
  const rivals = order.map((r, i) => {
    const c = carState(r.name, r.color, r.base, r.curve, r.style, -(7 - i) * 900, (rng.range(-0.6, 0.6)));
    c.wobble = rng.range(0, Math.PI * 2);
    return c;
  });
  const player = carState(PLAYER_NAME, PLAYER_COLOR, 1, 1, 'player', -8 * 900, 0);
  player.nitro = NITRO_MAX;
  player.nitroTime = 0;
  player.boostCooldown = 0;
  return {
    seed,
    rng,
    player,
    rivals,
    time: 0,
    countdown: 3.999, // 3-2-1-GO, cars held until it hits 0
    state: 'countdown', // countdown | racing | paused | finished
    raceTime: 0,
    lapTimes: [],
    bestLap: 0,
    lapStart: 0,
    banner: null, // {text, sub, until}
    zone: 'START / FINISH STRAIGHT',
    zoneFlash: 0,
    shake: 0,
    particles: [],
    popups: [],
    falseStart: false,
    finished: false,
    results: null,
    boostFlash: 0,
  };
}

export function totalDistance(car) {
  return car.lap * TRACK.length + car.z;
}

export function racePosition(world) {
  const all = [world.player, ...world.rivals];
  const sorted = [...all].sort((a, b) => totalDistance(b) - totalDistance(a));
  return sorted.indexOf(world.player) + 1;
}

export function gapToLeader(world) {
  const all = [world.player, ...world.rivals];
  const leader = [...all].sort((a, b) => totalDistance(b) - totalDistance(a))[0];
  if (leader === world.player) return 0;
  return (totalDistance(leader) - totalDistance(world.player)) / MAX_SPEED;
}

function addParticles(world, kind, x, z, n) {
  for (let i = 0; i < n; i++) {
    world.particles.push({
      kind, x: x + (world.rng.next() - 0.5) * 0.5, z: z + world.rng.next() * 300,
      vx: (world.rng.next() - 0.5) * 1.2, vy: world.rng.next() * 1.4 + 0.4,
      life: 0.5 + world.rng.next() * 0.5, max: 1,
    });
  }
  if (world.particles.length > 220) world.particles.splice(0, world.particles.length - 220);
}

function stepCar(world, car, dt, isPlayer, input) {
  const seg = segmentAt(TRACK, car.z);
  const speedPercent = car.speed / MAX_SPEED;
  const curveSlow = 1 - Math.min(0.3, Math.abs(seg.curve) * 0.06) * (1 - (car.curveFactor - 0.9));
  let target = MAX_SPEED * car.base * curveSlow;

  if (isPlayer) {
    const nitroOn = car.nitroTime > 0;
    const boostOn = car.boostTime > 0;
    // Corners have a safe speed, the same for the player as for the AI:
    // `target` already carries the curve slowdown. Nitro and boost pads
    // raise the top above it, briefly.
    let top = target;
    if (nitroOn) top += NITRO_BOOST;
    if (boostOn) top += PAD_BOOST;
    if (Math.abs(car.x) > 1) top = Math.min(top, OFFROAD_MAX);
    if (input.up) car.speed += ACCEL * (nitroOn ? 1.5 : 1) * dt;
    else if (input.down) car.speed -= BRAKE * dt;
    else car.speed -= DECEL * dt;
    // Never exceed the current top speed (nitro/boost raise it briefly).
    if (car.speed > top) car.speed = Math.max(top, car.speed - DECEL * 6 * dt);
    if (car.speed < 0) car.speed = input.down ? Math.max(car.speed, -MAX_SPEED * 0.12) : 0;
    // Steering: tighter at low speed, wider at high speed.
    const steer = (input.left ? -1 : 0) + (input.right ? 1 : 0);
    const drift = input.space ? 1.6 : 1;
    car.x += steer * STEER_RATE * speedPercent * drift * dt * 1.4;
    // Centrifugal push in curves.
    car.x -= dt * CENTRIFUGAL * speedPercent * seg.curve * 0.9;
    // Off-road: rumble, slow, shake.
    if (Math.abs(car.x) > 1) {
      if (car.speed > OFFROAD_MAX) car.speed -= OFFROAD_DECEL * dt;
      world.shake = Math.max(world.shake, 0.35);
      if (world.rng.next() < 0.35) addParticles(world, 'dust', car.x, car.z - 200, 1);
    }
    if (input.space && Math.abs(steer) > 0 && speedPercent > 0.5 && world.rng.next() < 0.5) {
      addParticles(world, 'smoke', car.x, car.z - 200, 1);
    }
    if (car.nitroTime > 0) {
      car.nitroTime -= dt;
      if (world.rng.next() < 0.6) addParticles(world, 'flame', car.x, car.z - 260, 1);
    }
    if (car.boostTime > 0) car.boostTime -= dt;
    // Boost pads: cyan strips on the asphalt, +0.6 s of extra top speed.
    if (BOOST_SEGMENTS.includes(seg.index) && Math.abs(car.x) < 1 && car.boostCooldown <= 0) {
      car.boostTime = 0.6;
      car.boostCooldown = 1.2;
      world.boostFlash = 0.6;
      addParticles(world, 'flame', car.x, car.z - 260, 6);
    }
    if (car.boostCooldown > 0) car.boostCooldown -= dt;
  } else {
    // AI: chase its target speed, follow a racing line with a personal offset.
    car.wobble += dt * 0.7;
    const line = Math.sin(car.z / 9000 + car.wobble) * 0.45 + (car.style === 'line' ? 0 : Math.sin(car.wobble * 0.6) * 0.25);
    const wantX = Math.max(-0.85, Math.min(0.85, line));
    car.x += (wantX - car.x) * Math.min(1, dt * 1.8);
    car.x -= dt * CENTRIFUGAL * speedPercent * seg.curve * 0.55;
    // Don't ram the car ahead: ease off a little and sidestep.
    const ahead = [world.player, ...world.rivals].find(
      (o) => o !== car && o.z > car.z && o.z - car.z < 900 && Math.abs(o.x - car.x) < 0.5,
    );
    if (ahead) {
      target *= 0.92;
      car.x += (ahead.x > car.x ? -1 : 1) * dt * 0.9;
    }
    if (car.speed < target) car.speed += ACCEL * 0.9 * dt;
    else car.speed -= DECEL * 2.4 * dt;
    if (car.speed > target) car.speed = Math.max(target, car.speed - BRAKE * dt);
  }

  car.z += car.speed * dt;
  if (car.z >= TRACK.length) {
    car.z -= TRACK.length;
    car.lap += 1;
    if (car.lap >= TOTAL_LAPS && !car.finished) {
      // Each car records its own finish the moment it crosses the line.
      car.finished = true;
      car.finishTime = world.raceTime;
    }
    if (isPlayer) onPlayerLap(world);
  }
  // A finished car coasts past the line and stops counting distance.
  if (car.finished && !isPlayer) car.speed = Math.max(0, car.speed - DECEL * dt);
}

function onPlayerLap(world) {
  const lapTime = world.raceTime - world.lapStart;
  world.lapTimes.push(lapTime);
  if (!world.bestLap || lapTime < world.bestLap) world.bestLap = lapTime;
  world.lapStart = world.raceTime;
  if (world.player.lap < TOTAL_LAPS) {
    world.player.nitro = Math.min(NITRO_MAX, (world.player.nitro || 0) + 1);
    const final = world.player.lap === TOTAL_LAPS - 1;
    world.banner = { text: final ? 'FINAL LAP!' : `LAP ${world.player.lap + 1}/${TOTAL_LAPS}`, sub: final ? 'Make it count' : '', until: world.time + 2 };
  }
}

function finishRace(world) {
  world.finished = true;
  world.state = 'finished';
  const all = [world.player, ...world.rivals];
  const leaderDist = Math.max(...all.map((c) => totalDistance(c)));
  for (const c of all) {
    if (!c.finished) {
      // Still on track when the player finished: estimate from the gap.
      c.finished = true;
      c.finishTime = world.raceTime + (leaderDist - totalDistance(c)) / Math.max(1, c.speed);
    }
  }
  const sorted = [...all].sort((a, b) => a.finishTime - b.finishTime);
  world.results = sorted.map((c, i) => ({
    pos: i + 1, name: c.name, color: c.color, time: c.finishTime, isPlayer: c === world.player,
  }));
  world.banner = { text: 'FINISH!', sub: '', until: world.time + 3 };
  for (let i = 0; i < 40; i++) addParticles(world, 'confetti', (world.rng.next() - 0.5) * 3, world.player.z - world.rng.next() * 800, 1);
}

function checkCollisions(world) {
  const p = world.player;
  for (const r of world.rivals) {
    const dz = Math.abs(p.z - r.z);
    if (dz < 420 && Math.abs(p.x - r.x) < 0.34) {
      // One bump per rival per half-second: a rub costs speed once, it does
      // not grind the player to a halt frame after frame.
      if (world.time - (r.lastBump || 0) < 0.5) continue;
      r.lastBump = world.time;
      p.speed *= 0.94;
      r.speed *= 0.995;
      p.x += (p.x > r.x ? 1 : -1) * 0.06;
      world.shake = Math.max(world.shake, 0.3);
      addParticles(world, 'spark', p.x, p.z - 100, 3);
    }
  }
}

export function useNitro(world) {
  const p = world.player;
  if (world.state !== 'racing') return false;
  if ((p.nitro || 0) <= 0 || p.nitroTime > 0) return false;
  p.nitro -= 1;
  p.nitroTime = NITRO_TIME;
  addParticles(world, 'flame', p.x, p.z - 260, 8);
  return true;
}

export function update(world, dt, input) {
  world.time += dt;
  if (world.banner && world.time > world.banner.until) world.banner = null;
  if (world.boostFlash > 0) world.boostFlash -= dt;
  if (world.shake > 0) world.shake = Math.max(0, world.shake - dt * 1.4);
  for (const pt of world.particles) {
    pt.life -= dt;
    pt.z -= 200 * dt;
    pt.x += pt.vx * dt;
  }
  world.particles = world.particles.filter((pt) => pt.life > 0);
  world.popups = world.popups.filter((pp) => world.time < pp.until);

  if (world.state === 'countdown') {
    world.countdown -= dt;
    if (world.countdown <= 0) {
      world.state = 'racing';
      world.banner = { text: 'GO!', sub: '', until: world.time + 1 };
    }
    return;
  }
  if (world.state !== 'racing') return;

  world.raceTime += dt;
  const seg = segmentAt(TRACK, world.player.z);
  if (seg.zone !== world.zone) {
    world.zone = seg.zone;
    world.zoneFlash = 1.4;
  }
  if (world.zoneFlash > 0) world.zoneFlash -= dt;

  stepCar(world, world.player, dt, true, input);
  for (const r of world.rivals) stepCar(world, r, dt, false, input);
  checkCollisions(world);

  if (world.player.lap >= TOTAL_LAPS && !world.finished) finishRace(world);
}

export function formatTime(t) {
  if (!t || !isFinite(t)) return '--:--.-';
  const m = Math.floor(t / 60);
  const s = t - m * 60;
  return `${m}:${s.toFixed(1).padStart(4, '0')}`;
}

export function ordinal(n) {
  return n === 1 ? '1st' : n === 2 ? '2nd' : n === 3 ? '3rd' : `${n}th`;
}
