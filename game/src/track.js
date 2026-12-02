// Ember Coast circuit — built once from road sections, then frozen.
// Each segment knows its curve, height, zone, roadside sprites and whether it
// carries a boost pad. The track is a closed loop: segment N wraps to 0.
import { SEG_LEN, ZONES, BOOST_SEGMENTS } from './config.js';
import { makeRng } from './random.js';

const TRACK_SEED = 20261203;

function easeIn(a, b, t) {
  return a + (b - a) * t * t;
}
function easeOut(a, b, t) {
  return a + (b - a) * (1 - (1 - t) * (1 - t));
}
function easeInOut(a, b, t) {
  return a + (b - a) * (-Math.cos(t * Math.PI) / 2 + 0.5);
}

export function zoneAt(segmentIndex) {
  for (const z of ZONES) {
    if (segmentIndex >= z.from && segmentIndex <= z.to) return z.name;
  }
  return ZONES[0].name;
}

export function buildTrack() {
  const segments = [];
  const rng = makeRng(TRACK_SEED);
  let lastY = 0;

  function addSegment(curve, y) {
    const index = segments.length;
    segments.push({
      index,
      curve,
      p1: { x: 0, y: lastY, z: index * SEG_LEN },
      p2: { x: 0, y, z: (index + 1) * SEG_LEN },
      zone: zoneAt(index),
      sprites: [],
      boost: BOOST_SEGMENTS.includes(index),
    });
    lastY = y;
  }

  // enter/hold/leave counts add up to the section length; curve eases in and out.
  function addRoad(enter, hold, leave, curve, hill) {
    const startY = lastY;
    const endY = startY + hill * SEG_LEN;
    const total = enter + hold + leave;
    for (let n = 0; n < enter; n++) addSegment(easeIn(0, curve, n / enter), easeInOut(startY, endY, n / total));
    for (let n = 0; n < hold; n++) addSegment(curve, easeInOut(startY, endY, (enter + n) / total));
    for (let n = 0; n < leave; n++) addSegment(easeOut(curve, 0, n / leave), easeInOut(startY, endY, (enter + hold + n) / total));
  }

  // Ember Coast: 600 segments, ~4.2 km of sunset coastline.
  addRoad(25, 25, 25, 0, 0); // Start/Finish Straight
  addRoad(25, 25, 25, 2, 12); // Sunset Bend — wide right
  addRoad(20, 15, 20, -3, -6); // Ember Esses — left
  addRoad(15, 10, 15, 3, 6); // Ember Esses — right
  addRoad(20, 20, 20, 5, 18); // Coast Hairpin — the hard U-turn
  addRoad(30, 40, 30, 0, -10); // Palm Straight — long, boost pads
  addRoad(15, 10, 15, -4, 4); // Cliff Chicane — left
  addRoad(15, 10, 15, 4, -4); // Cliff Chicane — right
  addRoad(25, 25, 25, -2, 8); // Harbor Curve — long left
  addRoad(15, 20, 15, 1, -8); // run back to the start line

  const N = segments.length;
  // NOTE: lateral world x stays 0 for every segment. The visual curve is
  // produced at render time by accumulating the curves (see render.js); if
  // the track also accumulated world x, the two would disagree and the road
  // would drift off-screen in sharp corners.
  // Close the loop: the last segment's far end is the first segment's start.
  segments[N - 1].p2.y = segments[0].p1.y;

  // Roadside scenery, picked per zone from the fixed seed.
  const zoneSprites = {
    'START / FINISH STRAIGHT': ['stand', 'fence', 'balloon', 'sign'],
    'SUNSET BEND': ['palm', 'tree', 'fence'],
    'EMBER ESSES': ['tree', 'rock', 'palm'],
    'COAST HAIRPIN': ['rock', 'fence', 'tree'],
    'PALM STRAIGHT': ['palm', 'palm', 'tree', 'balloon'],
    'CLIFF CHICANE': ['rock', 'tree', 'fence'],
    'HARBOR CURVE': ['light', 'palm', 'stand', 'sign'],
  };
  for (const s of segments) {
    const pool = zoneSprites[s.zone] || ['tree'];
    if (rng.chance(0.55)) {
      const side = rng.chance(0.5) ? -1 : 1;
      s.sprites.push({ type: rng.pick(pool), offset: side * rng.range(1.8, 3.4), jitter: rng.range(0.85, 1.2) });
    }
    if (rng.chance(0.22)) {
      const side = rng.chance(0.5) ? -1 : 1;
      s.sprites.push({ type: rng.pick(pool), offset: side * rng.range(1.8, 3.6), jitter: rng.range(0.8, 1.15) });
    }
  }
  // The start gantry sits on the finish line, segment 0.
  segments[0].sprites.push({ type: 'gantry', offset: 0, jitter: 1 });

  return { segments, length: N * SEG_LEN, count: N };
}

export function segmentAt(track, z) {
  const n = track.count;
  const idx = Math.floor(z / SEG_LEN) % n;
  return track.segments[(idx + n) % n];
}
