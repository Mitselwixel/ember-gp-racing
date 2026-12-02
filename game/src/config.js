// Ember GP — configuration: every tuning number lives here and nowhere else.
// Canvas is 1280x480 (8:3), matching the bounty screenshot cap exactly.
export const W = 1280;
export const H = 480;

// Road geometry (world units)
export const SEG_LEN = 200; // length of one road segment
export const ROAD_WIDTH = 2000; // half-width is 1.0 in lateral units
export const RUMBLE_LEN = 3; // segments per rumble colour block
export const DRAW_DISTANCE = 150; // segments drawn ahead of the camera
export const CAMERA_HEIGHT = 1050;
export const CAMERA_DEPTH = 0.84; // 1 / tan(fov/2)
export const PLAYER_Z = CAMERA_HEIGHT * CAMERA_DEPTH; // camera sits this far behind the player car

// Car physics (world units / seconds)
export const MAX_SPEED = SEG_LEN * 60; // 12000 u/s top speed
export const ACCEL = MAX_SPEED / 3.2;
export const BRAKE = MAX_SPEED * 1.1;
export const DECEL = MAX_SPEED / 5;
export const OFFROAD_DECEL = MAX_SPEED / 1.1;
export const OFFROAD_MAX = MAX_SPEED / 2.2;
export const CENTRIFUGAL = 0.26;
export const STEER_RATE = 2.4;
export const NITRO_BOOST = MAX_SPEED * 0.2;
export const PAD_BOOST = MAX_SPEED * 0.1;
export const NITRO_TIME = 1.8;
export const NITRO_MAX = 3;

// Race
export const TOTAL_LAPS = 3;
export const RIVALS = [
  { name: 'Vega', color: '#FACC15', base: 1.02, curve: 0.86, style: 'straight' },
  { name: 'Komet', color: '#22D3EE', base: 1.0, curve: 0.97, style: 'balanced' },
  { name: 'Blaze', color: '#EF4444', base: 1.01, curve: 0.92, style: 'sprinter' },
  { name: 'Mistral', color: '#A78BFA', base: 0.98, curve: 1.0, style: 'steady' },
  { name: 'Coral', color: '#F472B6', base: 0.95, curve: 1.0, style: 'line' },
  { name: 'Flint', color: '#94A3B8', base: 0.99, curve: 0.93, style: 'aggressive' },
  { name: 'Aurora', color: '#4ADE80', base: 0.97, curve: 1.04, style: 'corner' },
];
export const PLAYER_COLOR = '#FF7A1A';
export const PLAYER_NAME = 'YOU';

// Boost pads: segment indices where a cyan strip sits on the asphalt.
export const BOOST_SEGMENTS = [130, 310, 330, 560];

// Zone names shown in the HUD as the player drives through them.
export const ZONES = [
  { from: 0, to: 74, name: 'START / FINISH STRAIGHT' },
  { from: 75, to: 149, name: 'SUNSET BEND' },
  { from: 150, to: 224, name: 'EMBER ESSES' },
  { from: 225, to: 299, name: 'COAST HAIRPIN' },
  { from: 300, to: 399, name: 'PALM STRAIGHT' },
  { from: 400, to: 474, name: 'CLIFF CHICANE' },
  { from: 475, to: 549, name: 'HARBOR CURVE' },
  { from: 550, to: 599, name: 'START / FINISH STRAIGHT' },
];

// Palette
export const COLORS = {
  skyTop: '#1B1040',
  skyMid: '#7C2D5E',
  skyLow: '#FF7A3D',
  sun: '#FFD166',
  grassDark: '#14532D',
  grassLight: '#166534',
  sandDark: '#B45309',
  roadDark: '#1F2937',
  roadLight: '#263449',
  rumbleRed: '#DC2626',
  rumbleWhite: '#F8FAFC',
  lane: '#E2E8F0',
  boost: '#22D3EE',
  hudPanel: 'rgba(8,12,28,0.55)',
  hudText: '#FFFFFF',
  hudMuted: '#9FB3C8',
  accent: '#22D3EE',
  orange: '#FF9F1C',
  yellow: '#FDE047',
};
