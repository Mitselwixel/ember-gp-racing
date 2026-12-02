// Ember GP renderer — pseudo-3D road, sprites, cars, HUD and overlays.
// All drawing is canvas 2D, no external assets. Deterministic: no Math.random
// anywhere; every flicker or shake derives from world.time.
import { W, H, SEG_LEN, ROAD_WIDTH, RUMBLE_LEN, DRAW_DISTANCE, CAMERA_HEIGHT, CAMERA_DEPTH, PLAYER_Z, MAX_SPEED, TOTAL_LAPS, NITRO_MAX, NITRO_BOOST, COLORS } from './config.js';
import { TRACK, racePosition, gapToLeader, formatTime, ordinal } from './world.js';
import { segmentAt } from './track.js';

function clamp(v, a, b) {
  return Math.max(a, Math.min(b, v));
}
function lerp(a, b, t) {
  return a + (b - a) * t;
}
function poly(ctx, points, fill) {
  ctx.fillStyle = fill;
  ctx.beginPath();
  ctx.moveTo(points[0][0], points[0][1]);
  for (let i = 1; i < points.length; i++) ctx.lineTo(points[i][0], points[i][1]);
  ctx.closePath();
  ctx.fill();
}
function text(ctx, str, x, y, font, color, align = 'left', outline = true) {
  ctx.font = font;
  ctx.textAlign = align;
  ctx.textBaseline = 'alphabetic';
  if (outline) {
    ctx.lineWidth = 4;
    ctx.strokeStyle = 'rgba(5,8,20,0.85)';
    ctx.strokeText(str, x, y);
  }
  ctx.fillStyle = color;
  ctx.fillText(str, x, y);
}

function project(p, cameraX, cameraY, cameraZ) {
  const cx = p.x - cameraX;
  const cy = p.y - cameraY;
  const cz = p.z - cameraZ;
  const scale = CAMERA_DEPTH / Math.max(1, cz);
  return {
    x: W / 2 + scale * cx * (W / 2),
    y: H / 2 - scale * cy * (H / 2),
    w: scale * ROAD_WIDTH * (W / 2),
    scale,
    z: cz,
  };
}

// ---- sky ----
function drawSky(ctx, world, playerSegment) {
  const g = ctx.createLinearGradient(0, 0, 0, H * 0.62);
  g.addColorStop(0, COLORS.skyTop);
  g.addColorStop(0.55, COLORS.skyMid);
  g.addColorStop(1, COLORS.skyLow);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H * 0.62);
  // Sun, low on the horizon, slightly left of centre.
  const sunX = W * 0.36;
  const sunY = H * 0.34;
  const glow = ctx.createRadialGradient(sunX, sunY, 4, sunX, sunY, 130);
  glow.addColorStop(0, 'rgba(255,209,102,0.9)');
  glow.addColorStop(0.4, 'rgba(255,122,61,0.45)');
  glow.addColorStop(1, 'rgba(255,122,61,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(sunX - 130, sunY - 130, 260, 260);
  ctx.fillStyle = COLORS.sun;
  ctx.beginPath();
  ctx.arc(sunX, sunY, 34, 0, Math.PI * 2);
  ctx.fill();
  // Clouds: slow drift from world time (deterministic).
  ctx.fillStyle = 'rgba(255,183,140,0.35)';
  for (let i = 0; i < 5; i++) {
    const cx = ((i * 263 + world.time * 6) % (W + 240)) - 120;
    const cy = 34 + i * 22;
    ctx.beginPath();
    ctx.ellipse(cx, cy, 64, 10, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  // Distant hills / sea silhouette on the horizon.
  ctx.fillStyle = '#3B1D4E';
  ctx.beginPath();
  ctx.moveTo(0, H * 0.42);
  for (let x = 0; x <= W; x += 40) ctx.lineTo(x, H * 0.42 - Math.sin(x * 0.004 + 2) * 14 - 8);
  ctx.lineTo(W, H * 0.62);
  ctx.lineTo(0, H * 0.62);
  ctx.closePath();
  ctx.fill();
}

// ---- road ----
function renderRoad(ctx, world) {
  const playerZ = world.player.z;
  const playerX = world.player.x;
  const baseSegment = segmentAt(TRACK, playerZ);
  const basePercent = (playerZ % SEG_LEN) / SEG_LEN;
  const playerY = lerp(baseSegment.p1.y, baseSegment.p2.y, basePercent);
  const cameraZ = playerZ - PLAYER_Z;
  const screens = new Map();
  let maxy = H;
  let x = 0;
  let dx = -(baseSegment.curve * basePercent);
  const N = TRACK.count;

  for (let n = 0; n < DRAW_DISTANCE; n++) {
    const seg = TRACK.segments[(baseSegment.index + n) % N];
    const looped = seg.index < baseSegment.index;
    const zOff = looped ? TRACK.length : 0;
    const p1 = project(seg.p1, playerX * ROAD_WIDTH - x, playerY + CAMERA_HEIGHT, cameraZ - zOff);
    const p2 = project(seg.p2, playerX * ROAD_WIDTH - x - dx, playerY + CAMERA_HEIGHT, cameraZ - zOff);
    x += dx;
    dx += seg.curve;
    if (p1.z <= CAMERA_DEPTH || p2.y >= p1.y || p2.y >= maxy) continue;
    screens.set(seg.index, { x1: p1.x, y1: p1.y, w1: p1.w, x2: p2.x, y2: p2.y, w2: p2.w, scale: p1.scale });
    const fog = clamp((n / DRAW_DISTANCE - 0.45) * 1.6, 0, 0.85);
    const alt = Math.floor(seg.index / RUMBLE_LEN) % 2 === 0;
    // Grass / sand verge.
    ctx.fillStyle = seg.zone === 'COAST HAIRPIN' || seg.zone === 'HARBOR CURVE'
      ? (alt ? COLORS.sandDark : '#92400E')
      : (alt ? COLORS.grassDark : COLORS.grassLight);
    ctx.fillRect(0, p2.y, W, p1.y - p2.y + 1);
    // Rumble strips.
    const r1 = p1.w * 0.14;
    const r2 = p2.w * 0.14;
    poly(ctx, [[p1.x - p1.w - r1, p1.y], [p1.x - p1.w, p1.y], [p2.x - p2.w, p2.y], [p2.x - p2.w - r2, p2.y]], alt ? COLORS.rumbleRed : COLORS.rumbleWhite);
    poly(ctx, [[p1.x + p1.w + r1, p1.y], [p1.x + p1.w, p1.y], [p2.x + p2.w, p2.y], [p2.x + p2.w + r2, p2.y]], alt ? COLORS.rumbleRed : COLORS.rumbleWhite);
    // Asphalt.
    poly(ctx, [[p1.x - p1.w, p1.y], [p1.x + p1.w, p1.y], [p2.x + p2.w, p2.y], [p2.x - p2.w, p2.y]], alt ? COLORS.roadDark : COLORS.roadLight);
    // Centre dashes.
    if (Math.floor(seg.index / RUMBLE_LEN) % 2 === 0) {
      const lw1 = p1.w * 0.025;
      const lw2 = p2.w * 0.025;
      poly(ctx, [[p1.x - lw1, p1.y], [p1.x + lw1, p1.y], [p2.x + lw2, p2.y], [p2.x - lw2, p2.y]], COLORS.lane);
    }
    // Boost pad: cyan strip across the road.
    if (seg.boost) {
      poly(ctx, [[p1.x - p1.w * 0.7, p1.y], [p1.x + p1.w * 0.7, p1.y], [p2.x + p2.w * 0.7, p2.y], [p2.x - p2.w * 0.7, p2.y]], 'rgba(34,211,238,0.85)');
    }
    // Start/finish chequered line on segment 0.
    if (seg.index === 0) {
      const squares = 8;
      for (let s = 0; s < squares; s++) {
        const fx1 = lerp(p1.x - p1.w, p1.x + p1.w, s / squares);
        const fx2 = lerp(p1.x - p1.w, p1.x + p1.w, (s + 1) / squares);
        const tx1 = lerp(p2.x - p2.w, p2.x + p2.w, s / squares);
        const tx2 = lerp(p2.x - p2.w, p2.x + p2.w, (s + 1) / squares);
        poly(ctx, [[fx1, p1.y], [fx2, p1.y], [tx2, p2.y], [tx1, p2.y]], s % 2 === 0 ? '#0F172A' : '#F8FAFC');
      }
    }
    // Fog towards the horizon.
    if (fog > 0.02) {
      ctx.fillStyle = `rgba(43,16,64,${fog * 0.6})`;
      ctx.fillRect(0, p2.y, W, p1.y - p2.y + 1);
    }
    maxy = p1.y;
  }
  return screens;
}

// ---- sprites ----
function drawGantry(ctx, cx, groundY, halfW) {
  // Start/finish gantry: posts at the road edges, beam across, name on top.
  const postW = Math.max(3, halfW * 0.03);
  const beamH = Math.max(4, halfW * 0.09);
  const top = groundY - halfW * 0.42;
  ctx.fillStyle = '#1E293B';
  ctx.fillRect(cx - halfW - postW, top, postW, groundY - top);
  ctx.fillRect(cx + halfW, top, postW, groundY - top);
  ctx.fillStyle = '#0F172A';
  ctx.fillRect(cx - halfW - postW, top - beamH, halfW * 2 + postW * 2, beamH);
  ctx.fillStyle = '#FF9F1C';
  ctx.font = `bold ${Math.max(8, beamH * 0.55)}px Arial, sans-serif`;
  ctx.textAlign = 'center';
  ctx.fillText('EMBER GP', cx, top - beamH * 0.18);
  ctx.fillStyle = '#F8FAFC';
  const sq = halfW / 5;
  for (let s = 0; s < 10; s++) {
    if (s % 2 === 0) ctx.fillRect(cx - halfW + s * sq, groundY - sq * 0.22, sq, sq * 0.22);
  }
}

function drawSprite(ctx, type, sx, sy, scale, jitter, time) {
  // One sprite unit ~ 12 world units; capped so roadside objects near the
  // camera never cover the screen.
  const u = Math.min(scale * (W / 2) * 12, 26) * jitter;
  ctx.save();
  ctx.translate(sx, sy);
  if (type === 'palm') {
    ctx.strokeStyle = '#78350F';
    ctx.lineWidth = Math.max(1, u * 0.35);
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.quadraticCurveTo(u * 0.4, -u * 4, u * 0.9, -u * 7);
    ctx.stroke();
    ctx.strokeStyle = '#15803D';
    ctx.lineWidth = Math.max(1, u * 0.28);
    for (let i = 0; i < 5; i++) {
      const a = -Math.PI * (0.15 + i * 0.18) + Math.sin(time * 0.8 + i) * 0.03;
      ctx.beginPath();
      ctx.moveTo(u * 0.9, -u * 7);
      ctx.quadraticCurveTo(u * 0.9 + Math.cos(a) * u * 3, -u * 7 + Math.sin(a) * u * 2.4, u * 0.9 + Math.cos(a) * u * 5.2, -u * 7 + Math.sin(a) * u * 3.4 + u * 1.2);
      ctx.stroke();
    }
    ctx.fillStyle = '#92400E';
    ctx.beginPath();
    ctx.arc(u * 1.1, -u * 6.2, u * 0.5, 0, Math.PI * 2);
    ctx.fill();
  } else if (type === 'tree') {
    ctx.fillStyle = '#78350F';
    ctx.fillRect(-u * 0.2, -u * 2.2, u * 0.4, u * 2.2);
    ctx.fillStyle = '#166534';
    ctx.beginPath();
    ctx.moveTo(0, -u * 8);
    ctx.lineTo(-u * 2.6, -u * 2.2);
    ctx.lineTo(u * 2.6, -u * 2.2);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#15803D';
    ctx.beginPath();
    ctx.moveTo(0, -u * 6.4);
    ctx.lineTo(-u * 1.9, -u * 3);
    ctx.lineTo(u * 1.9, -u * 3);
    ctx.closePath();
    ctx.fill();
  } else if (type === 'rock') {
    ctx.fillStyle = '#64748B';
    ctx.beginPath();
    ctx.moveTo(-u * 2, 0);
    ctx.lineTo(-u * 1.4, -u * 2.6);
    ctx.lineTo(u * 0.4, -u * 3.4);
    ctx.lineTo(u * 2.2, -u * 1.2);
    ctx.lineTo(u * 1.8, 0);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#94A3B8';
    ctx.beginPath();
    ctx.moveTo(-u * 1.4, -u * 2.6);
    ctx.lineTo(u * 0.4, -u * 3.4);
    ctx.lineTo(u * 1.2, -u * 1.6);
    ctx.lineTo(-u * 0.4, -u * 1.4);
    ctx.closePath();
    ctx.fill();
  } else if (type === 'fence') {
    ctx.strokeStyle = '#D6A05A';
    ctx.lineWidth = Math.max(1, u * 0.22);
    ctx.beginPath();
    ctx.moveTo(-u * 2.4, 0);
    ctx.lineTo(-u * 2.4, -u * 2.4);
    ctx.moveTo(u * 2.4, 0);
    ctx.lineTo(u * 2.4, -u * 2.4);
    ctx.moveTo(-u * 2.6, -u * 1.2);
    ctx.lineTo(u * 2.6, -u * 1.2);
    ctx.moveTo(-u * 2.6, -u * 2.2);
    ctx.lineTo(u * 2.6, -u * 2.2);
    ctx.stroke();
  } else if (type === 'stand') {
    ctx.fillStyle = '#334155';
    ctx.fillRect(-u * 5, -u * 7, u * 10, u * 7);
    ctx.fillStyle = '#FF9F1C';
    ctx.fillRect(-u * 5.4, -u * 8, u * 10.8, u * 1.2);
    ctx.fillStyle = '#F8FAFC';
    for (let r = 0; r < 3; r++) {
      for (let c = 0; c < 8; c++) {
        if ((r * 8 + c) % 3 === 0) continue;
        ctx.fillRect(-u * 4.4 + c * u * 1.15, -u * 6.2 + r * u * 1.9, u * 0.7, u * 0.7);
      }
    }
  } else if (type === 'light') {
    ctx.fillStyle = '#F8FAFC';
    ctx.beginPath();
    ctx.moveTo(-u * 1.6, 0);
    ctx.lineTo(-u * 0.9, -u * 10);
    ctx.lineTo(u * 0.9, -u * 10);
    ctx.lineTo(u * 1.6, 0);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#DC2626';
    ctx.fillRect(-u * 1.3, -u * 4, u * 2.6, u * 1.6);
    ctx.fillRect(-u * 1.05, -u * 8, u * 2.1, u * 1.6);
    ctx.fillStyle = '#FDE047';
    ctx.beginPath();
    ctx.arc(0, -u * 10.6, u * 0.9, 0, Math.PI * 2);
    ctx.fill();
  } else if (type === 'balloon') {
    const bob = Math.sin(time * 1.3) * u * 0.5;
    ctx.fillStyle = '#F472B6';
    ctx.beginPath();
    ctx.ellipse(0, -u * 9 + bob, u * 3.4, u * 4.2, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#FDE047';
    ctx.beginPath();
    ctx.ellipse(0, -u * 9 + bob, u * 1.2, u * 4.2, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#475569';
    ctx.lineWidth = Math.max(1, u * 0.14);
    ctx.beginPath();
    ctx.moveTo(-u * 1.4, -u * 5.4 + bob);
    ctx.lineTo(-u * 0.8, -u * 3.4 + bob);
    ctx.moveTo(u * 1.4, -u * 5.4 + bob);
    ctx.lineTo(u * 0.8, -u * 3.4 + bob);
    ctx.stroke();
    ctx.fillStyle = '#78350F';
    ctx.fillRect(-u * 0.9, -u * 3.4 + bob, u * 1.8, u * 1.2);
  } else if (type === 'sign') {
    ctx.fillStyle = '#475569';
    ctx.fillRect(-u * 0.2, -u * 5, u * 0.4, u * 5);
    ctx.fillStyle = '#0F172A';
    ctx.fillRect(-u * 3.4, -u * 8.4, u * 6.8, u * 3.6);
    ctx.fillStyle = '#FF9F1C';
    ctx.font = `bold ${Math.max(6, u * 1.5)}px Arial, sans-serif`;
    ctx.textAlign = 'center';
    ctx.fillText('EMBER GP', 0, -u * 6);
  }
  ctx.restore();
}

// ---- cars ----
function drawCar(ctx, cx, groundY, carW, color, opts = {}) {
  const h = carW * 0.62;
  // Nitro flame: always drawn while nitro burns; only its length flickers
  // (a visibility flicker could hide it entirely in a frozen screenshot).
  const flame = opts.flame;
  const flameLen = flame ? 0.1 + 0.08 * Math.sin(opts.time * 31) : 0;
  ctx.save();
  ctx.translate(cx, groundY);
  // Shadow.
  ctx.fillStyle = 'rgba(0,0,0,0.35)';
  ctx.beginPath();
  ctx.ellipse(0, 0, carW * 0.55, carW * 0.09, 0, 0, Math.PI * 2);
  ctx.fill();
  // Wheels.
  ctx.fillStyle = '#0F172A';
  ctx.fillRect(-carW * 0.52, -h * 0.28, carW * 0.14, h * 0.3);
  ctx.fillRect(carW * 0.38, -h * 0.28, carW * 0.14, h * 0.3);
  // Body.
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.roundRect(-carW * 0.5, -h * 0.92, carW, h * 0.72, carW * 0.1);
  ctx.fill();
  // Cabin + rear window.
  ctx.fillStyle = '#0F172A';
  ctx.beginPath();
  ctx.roundRect(-carW * 0.3, -h * 1.28, carW * 0.6, h * 0.42, carW * 0.08);
  ctx.fill();
  ctx.fillStyle = 'rgba(148,163,184,0.85)';
  ctx.fillRect(-carW * 0.24, -h * 1.22, carW * 0.48, h * 0.16);
  // Spoiler.
  ctx.fillStyle = '#0F172A';
  ctx.fillRect(-carW * 0.54, -h * 1.18, carW * 1.08, h * 0.09);
  ctx.fillRect(-carW * 0.48, -h * 1.02, carW * 0.05, h * 0.16);
  ctx.fillRect(carW * 0.43, -h * 1.02, carW * 0.05, h * 0.16);
  // Tail lights.
  ctx.fillStyle = opts.braking ? '#FF0000' : '#DC2626';
  ctx.fillRect(-carW * 0.42, -h * 0.32, carW * 0.2, h * 0.1);
  ctx.fillRect(carW * 0.22, -h * 0.32, carW * 0.2, h * 0.1);
  // Exhaust flame when nitro is burning.
  if (flame) {
    ctx.fillStyle = '#F97316';
    ctx.beginPath();
    ctx.moveTo(-carW * 0.18, -h * 0.18);
    ctx.lineTo(0, h * flameLen);
    ctx.lineTo(carW * 0.18, -h * 0.18);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#FDE047';
    ctx.beginPath();
    ctx.moveTo(-carW * 0.09, -h * 0.18);
    ctx.lineTo(0, h * flameLen * 0.55);
    ctx.lineTo(carW * 0.09, -h * 0.18);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
}

function carScreenPos(screens, z, x, playerX) {
  const seg = segmentAt(TRACK, z);
  const next = TRACK.segments[(seg.index + 1) % TRACK.count];
  const s1 = screens.get(seg.index);
  const s2 = screens.get(next.index);
  if (!s1 || !s2) return null;
  const t = (z % SEG_LEN) / SEG_LEN;
  const sx = lerp(s1.x1, s2.x1, t);
  const sy = lerp(s1.y1, s2.y1, t);
  const sw = lerp(s1.w1, s2.w1, t);
  const scale = lerp(s1.scale, s2.scale, t);
  // Lateral offset from the road centre, in screen space.
  const roadX = sx + scale * (x - playerX) * ROAD_WIDTH * (W / 2);
  return { x: roadX, y: sy, w: sw, scale };
}

// ---- minimap ----
// The plan-view shape comes from integrating the heading: each segment turns
// the heading by curve * K. K is chosen so the total turn over one lap is
// about 2π, which closes the loop into a circuit shape.
let minimapCache = null;
function minimapPoints() {
  if (minimapCache) return minimapCache;
  const K = (Math.PI * 2) / 305;
  let angle = 0;
  let px = 0;
  let pz = 0;
  const pts = [];
  for (const s of TRACK.segments) {
    pts.push([px, pz]);
    angle += s.curve * K;
    px += Math.cos(angle) * SEG_LEN;
    pz += Math.sin(angle) * SEG_LEN;
  }
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
  for (const [x, z] of pts) {
    minX = Math.min(minX, x); maxX = Math.max(maxX, x);
    minZ = Math.min(minZ, z); maxZ = Math.max(maxZ, z);
  }
  minimapCache = { pts, minX, maxX, minZ, maxZ };
  return minimapCache;
}

function drawMinimap(ctx, world) {
  const bx = 1052, by = 14, bw = 208, bh = 92;
  ctx.fillStyle = COLORS.hudPanel;
  ctx.beginPath();
  ctx.roundRect(bx, by, bw, bh, 8);
  ctx.fill();
  const { pts, minX, maxX, minZ, maxZ } = minimapPoints();
  const sx = (x) => bx + 10 + ((x - minX) / (maxX - minX)) * (bw - 20);
  const sy = (z) => by + 8 + ((z - minZ) / (maxZ - minZ)) * (bh - 16);
  ctx.strokeStyle = 'rgba(255,255,255,0.85)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  pts.forEach(([x, z], i) => {
    if (i === 0) ctx.moveTo(sx(x), sy(z));
    else ctx.lineTo(sx(x), sy(z));
  });
  ctx.closePath();
  ctx.stroke();
  const all = [world.player, ...world.rivals];
  for (const c of all) {
    const seg = segmentAt(TRACK, c.z);
    const [mx, mz] = pts[seg.index];
    const px = sx(mx);
    const py = sy(mz);
    ctx.fillStyle = c.color;
    ctx.beginPath();
    ctx.arc(px, py, c === world.player ? 5 : 3, 0, Math.PI * 2);
    ctx.fill();
    if (c === world.player) {
      ctx.strokeStyle = 'rgba(255,255,255,0.9)';
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }
  }
}

// ---- HUD ----
function drawHUD(ctx, world) {
  const p = world.player;
  const speedKmh = Math.min(340, Math.round(Math.abs(p.speed) / MAX_SPEED * 312));
  const pos = racePosition(world);
  const lap = Math.min(p.lap + 1, TOTAL_LAPS);
  const gap = gapToLeader(world);

  // LAP panel.
  ctx.fillStyle = COLORS.hudPanel;
  ctx.beginPath();
  ctx.roundRect(16, 14, 190, 118, 8);
  ctx.fill();
  text(ctx, 'LAP', 28, 34, 'bold 13px Arial, sans-serif', COLORS.hudMuted);
  text(ctx, `${lap}/${TOTAL_LAPS}`, 28, 66, 'bold 34px Arial, sans-serif', COLORS.hudText);
  ctx.fillStyle = 'rgba(255,255,255,0.18)';
  ctx.fillRect(28, 76, 166, 6);
  ctx.fillStyle = COLORS.accent;
  const lapProgress = p.lap >= TOTAL_LAPS ? 1 : (p.z / TRACK.length);
  ctx.fillRect(28, 76, 166 * lapProgress, 6);
  text(ctx, 'POS', 28, 106, 'bold 13px Arial, sans-serif', COLORS.hudMuted);
  text(ctx, `${pos}/8`, 76, 106, 'bold 30px Arial, sans-serif', pos <= 3 ? COLORS.orange : COLORS.hudText);
  const lastLap = world.lapTimes.length ? formatTime(world.lapTimes[world.lapTimes.length - 1]) : '--:--.-';
  const best = world.bestLap ? formatTime(world.bestLap) : '--:--.-';
  text(ctx, `LAP ${formatTime(world.raceTime - world.lapStart)}  ·  LAST ${lastLap}  ·  BEST ${best}`, 28, 152, '13px monospace', COLORS.hudText);

  // Zone + gap, top centre.
  const zoneAlpha = world.zoneFlash > 0 ? Math.min(1, world.zoneFlash) : 0.85;
  ctx.globalAlpha = zoneAlpha;
  text(ctx, world.zone, W / 2, 34, 'bold 15px Arial, sans-serif', COLORS.accent, 'center');
  ctx.globalAlpha = 1;
  if (world.state === 'racing' || world.state === 'finished') {
    text(ctx, pos === 1 ? 'P1 · LEADING THE RACE' : `P${pos} · GAP +${gap.toFixed(1)}s`, W / 2, 58, '13px Arial, sans-serif', COLORS.hudMuted, 'center');
  }

  drawMinimap(ctx, world);

  // Nitro, above speed.
  const nitro = p.nitro || 0;
  ctx.fillStyle = COLORS.hudPanel;
  ctx.beginPath();
  ctx.roundRect(1010, 348, 254, 34, 8);
  ctx.fill();
  for (let i = 0; i < NITRO_MAX; i++) {
    ctx.fillStyle = i < nitro ? COLORS.yellow : 'rgba(255,255,255,0.25)';
    const bx = 1024 + i * 26;
    ctx.beginPath();
    ctx.moveTo(bx + 8, 354);
    ctx.lineTo(bx + 2, 368);
    ctx.lineTo(bx + 7, 368);
    ctx.lineTo(bx + 4, 378);
    ctx.lineTo(bx + 13, 364);
    ctx.lineTo(bx + 8, 364);
    ctx.closePath();
    ctx.fill();
  }
  text(ctx, nitro > 0 ? `NITRO ×${nitro}  [SHIFT]` : 'NITRO (empty)', 1098, 372, 'bold 13px Arial, sans-serif', nitro > 0 ? COLORS.yellow : COLORS.hudMuted);

  // Speed, bottom right.
  ctx.fillStyle = COLORS.hudPanel;
  ctx.beginPath();
  ctx.roundRect(1010, 390, 254, 76, 8);
  ctx.fill();
  text(ctx, `${speedKmh}`, 1212, 452, 'bold 64px Arial, sans-serif', COLORS.hudText, 'right');
  text(ctx, 'km/h', 1220, 452, 'bold 16px Arial, sans-serif', COLORS.hudMuted, 'left');
  ctx.fillStyle = 'rgba(255,255,255,0.18)';
  ctx.fillRect(1024, 458, 180, 5);
  ctx.fillStyle = p.nitroTime > 0 ? COLORS.accent : COLORS.orange;
  ctx.fillRect(1024, 458, 180 * clamp(Math.abs(p.speed) / (MAX_SPEED + NITRO_BOOST), 0, 1), 5);

  // Hints, bottom left.
  text(ctx, 'P pause · M mute · R restart', 20, 466, '11px Arial, sans-serif', '#64748B');

  // Boost flash.
  if (world.boostFlash > 0) {
    ctx.fillStyle = `rgba(34,211,238,${world.boostFlash * 0.25})`;
    ctx.fillRect(0, 0, W, H);
    text(ctx, 'BOOST!', W / 2, 120, 'bold 34px Arial, sans-serif', COLORS.accent, 'center');
  }

  // Lap banner (not over the results screen).
  if (world.banner && world.state !== 'finished') {
    const age = world.banner.until - world.time;
    const alpha = clamp(age, 0, 1);
    ctx.globalAlpha = alpha;
    text(ctx, world.banner.text, W / 2, 210, 'bold 52px Arial, sans-serif', COLORS.hudText, 'center');
    if (world.banner.sub) text(ctx, world.banner.sub, W / 2, 244, 'bold 18px Arial, sans-serif', COLORS.orange, 'center');
    ctx.globalAlpha = 1;
  }
}

// ---- overlays ----
function drawMenu(ctx, world, best) {
  ctx.fillStyle = 'rgba(5,8,20,0.45)';
  ctx.fillRect(0, 0, W, H);
  text(ctx, 'EMBER GP', W / 2, 150, 'bold 84px Arial, sans-serif', COLORS.orange, 'center');
  text(ctx, 'EMBER COAST  ·  3 LAPS  ·  8 RACERS  ·  SUNSET GRAND PRIX', W / 2, 188, 'bold 16px Arial, sans-serif', COLORS.hudText, 'center');
  const lines = [
    '↑ / W  accelerate      ↓ / S  brake      ← → / A D  steer',
    'SHIFT  nitro boost      SPACE  handbrake drift',
    'P  pause      M  mute      R  restart      Mouse  look around',
  ];
  lines.forEach((l, i) => text(ctx, l, W / 2, 238 + i * 26, '15px Arial, sans-serif', COLORS.hudMuted, 'center'));
  const blink = true; // always visible: a frozen screenshot must not catch the blink off
  if (blink) text(ctx, 'PRESS ENTER OR CLICK TO START', W / 2, 348, 'bold 22px Arial, sans-serif', COLORS.hudText, 'center');
  text(ctx, best ? `BEST TIME  ${best}` : 'NO RECORDED BEST TIME YET — SET ONE', W / 2, 392, '14px monospace', COLORS.accent, 'center');
  text(ctx, 'Start last. Chase them all down. Mind the hairpin.', W / 2, 424, '13px Arial, sans-serif', COLORS.hudMuted, 'center');
}

function drawCountdown(ctx, world) {
  const n = Math.ceil(world.countdown);
  const label = n > 0 ? String(n) : 'GO!';
  const col = n > 0 ? '#EF4444' : '#4ADE80';
  text(ctx, label, W / 2, 250, 'bold 96px Arial, sans-serif', col, 'center');
  text(ctx, 'Get ready…', W / 2, 300, '16px Arial, sans-serif', COLORS.hudMuted, 'center');
}

function drawPaused(ctx) {
  ctx.fillStyle = 'rgba(5,8,20,0.7)';
  ctx.fillRect(0, 0, W, H);
  text(ctx, 'PAUSED', W / 2, 220, 'bold 56px Arial, sans-serif', COLORS.hudText, 'center');
  text(ctx, 'Press P to resume', W / 2, 262, '16px Arial, sans-serif', COLORS.hudMuted, 'center');
}

function drawResults(ctx, world) {
  ctx.fillStyle = 'rgba(5,8,20,0.93)';
  ctx.fillRect(0, 0, W, H);
  const my = world.results.find((r) => r.isPlayer);
  text(ctx, `FINISH — ${ordinal(my.pos).toUpperCase()} PLACE`, W / 2, 84, 'bold 54px Arial, sans-serif', COLORS.orange, 'center');
  text(ctx, `TOTAL TIME ${formatTime(world.raceTime)}   ·   BEST LAP ${formatTime(world.bestLap)}`, W / 2, 122, '18px monospace', COLORS.hudText, 'center');
  const x0 = W / 2 - 330;
  ctx.font = '15px monospace';
  world.results.forEach((r, i) => {
    const y = 158 + i * 30;
    if (r.isPlayer) {
      ctx.fillStyle = 'rgba(255,159,28,0.18)';
      ctx.fillRect(x0 - 12, y - 20, 660, 28);
    }
    ctx.fillStyle = r.isPlayer ? COLORS.orange : COLORS.hudText;
    ctx.textAlign = 'left';
    ctx.fillText(`${r.pos}`, x0, y);
    ctx.fillStyle = r.color;
    ctx.fillRect(x0 + 34, y - 12, 14, 14);
    ctx.fillStyle = r.isPlayer ? COLORS.orange : COLORS.hudText;
    ctx.fillText(r.isPlayer ? `${r.name}  (YOU)` : r.name, x0 + 58, y);
    ctx.textAlign = 'right';
    ctx.fillText(i === 0 ? formatTime(r.time) : `+${(r.time - world.results[0].time).toFixed(1)}s`, x0 + 648, y);
  });
  text(ctx, 'Press R to race again', W / 2, 424, 'bold 15px Arial, sans-serif', COLORS.hudText, 'center');
}

function drawParticles(ctx, world, screens) {
  for (const pt of world.particles) {
    const pos = carScreenPos(screens, pt.z, pt.x, world.player.x);
    if (!pos) continue;
    const a = clamp(pt.life / pt.max, 0, 1);
    const size = (pt.kind === 'flame' ? 10 : pt.kind === 'confetti' ? 5 : 14) * pos.scale * 60;
    if (pt.kind === 'spark') {
      ctx.fillStyle = `rgba(253,224,71,${a})`;
      ctx.fillRect(pos.x - 2, pos.y - size, 4, size * 2);
    } else if (pt.kind === 'flame') {
      ctx.fillStyle = `rgba(249,115,22,${a})`;
      ctx.beginPath();
      ctx.arc(pos.x, pos.y - size, size * 0.5, 0, Math.PI * 2);
      ctx.fill();
    } else if (pt.kind === 'confetti') {
      ctx.fillStyle = ['#FF9F1C', '#22D3EE', '#F472B6', '#4ADE80'][Math.floor(pt.x * 7 + pt.z) % 4];
      ctx.globalAlpha = a;
      ctx.fillRect(pos.x - 3, pos.y - size, 6, 4);
      ctx.globalAlpha = 1;
    } else {
      ctx.fillStyle = `rgba(148,163,184,${a * 0.5})`;
      ctx.beginPath();
      ctx.arc(pos.x, pos.y - size, size * 0.7, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

// ---- main draw ----
export function draw(ctx, world, ui) {
  ctx.save();
  if (world.shake > 0.05) {
    const s = world.shake * 9;
    ctx.translate(Math.sin(world.time * 47.3) * s, Math.cos(world.time * 39.7) * s * 0.6);
  }
  const playerZ = world.player.z;
  const baseSegment = segmentAt(TRACK, playerZ);
  drawSky(ctx, world, baseSegment);
  const screens = renderRoad(ctx, world);

  // Sprites + rival cars, far to near.
  const entries = [];
  for (const [idx, s] of screens) {
    const seg = TRACK.segments[idx];
    for (const sp of seg.sprites) entries.push({ z: seg.p1.z, seg, sp });
  }
  entries.sort((a, b) => b.z - a.z);
  for (const { seg, sp } of entries) {
    const s = screens.get(seg.index);
    if (!s) continue;
    const sx = s.x1 + s.scale * sp.offset * ROAD_WIDTH * (W / 2);
    if (sp.type === 'gantry') drawGantry(ctx, s.x1, s.y1, s.w1);
    else if (s.y1 < H - 24) drawSprite(ctx, sp.type, sx, s.y1, s.scale, sp.jitter, world.time);
  }
  const cars = [...world.rivals].map((c) => ({ c, pos: carScreenPos(screens, c.z, c.x, world.player.x) }))
    .filter((e) => e.pos && e.pos.scale > 0.00003);
  cars.sort((a, b) => b.c.z - a.c.z);
  for (const { c, pos } of cars) {
    drawCar(ctx, pos.x, pos.y, pos.w * 0.55, c.color, { time: world.time });
  }

  // Player car, fixed at the bottom centre (not drawn on the menu: the
  // attract shot should show the road, not the car blocking it).
  const speedPercent = Math.abs(world.player.speed) / MAX_SPEED;
  if (world.state !== 'menu') {
    const playerScale = CAMERA_DEPTH / PLAYER_Z;
    const carW = playerScale * ROAD_WIDTH * (W / 2) * 0.24;
    const bounce = Math.sin(world.time * 23) * speedPercent * 1.5;
    drawCar(ctx, W / 2, H - 26 + bounce, carW, world.player.color, {
      time: world.time,
      flame: world.player.nitroTime > 0,
      braking: ui.input.state.down,
    });
  }

  drawParticles(ctx, world, screens);

  // Speed lines at the edges when flat out.
  if (speedPercent > 0.75 && world.state === 'racing') {
    ctx.strokeStyle = `rgba(255,255,255,${(speedPercent - 0.75) * 0.9})`;
    ctx.lineWidth = 2;
    for (let i = 0; i < 4; i++) {
      const yy = ((world.time * 900 + i * 130) % (H + 80)) - 40;
      ctx.beginPath();
      ctx.moveTo(6, yy);
      ctx.lineTo(26, yy + 14);
      ctx.moveTo(W - 6, yy);
      ctx.lineTo(W - 26, yy + 14);
      ctx.stroke();
    }
  }

  ctx.restore();

  if (world.state !== 'menu') drawHUD(ctx, world);
  if (world.state === 'menu') drawMenu(ctx, world, ui.best);
  else if (world.state === 'countdown') drawCountdown(ctx, world);
  else if (world.state === 'paused') drawPaused(ctx);
  else if (world.state === 'finished') drawResults(ctx, world);
}
