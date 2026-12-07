// Prime Pitch 7v7 — Central configuration, geometry (meters), squads, physics, and visual palette.
// World coordinates are in meters centered at the center spot (0, 0):
//   x in [-34, +34] (left goal at -34, right goal at +34)
//   y in [-22, +22] (top touchline at -22, bottom touchline at +22)

export const STEP = 1 / 60;

export const PITCH = {
  length: 68,
  width: 44,
  halfLength: 34,
  halfWidth: 22,
  centerCircleRadius: 6.0,
  penaltyAreaDepth: 11.0,
  penaltyAreaWidth: 26.0,
  goalAreaDepth: 4.0,
  goalAreaWidth: 12.0,
  penaltySpotDist: 7.5,
  penaltyArcRadius: 6.0,
  cornerRadius: 0.7,
  stripes: 12,
  goalWidth: 6.4,
  goalHalfWidth: 3.2,
  goalDepth: 2.3,
  crossbarHeight: 2.45,
  postRadius: 0.14,
  apronMarginX: 4.6,
  apronMarginY: 4.2,
  stadiumHalfX: 54,
  stadiumHalfY: 38,
};

export const MATCH = {
  halfRealSeconds: 150, // 150s real time = 45:00 match time
  halfMatchMinutes: 45,
  countdownSeconds: 2.4,
  goalCelebrationSeconds: 2.8,
  restartBannerSeconds: 2.2,
};

export const PHYSICS = {
  gravity: 21.5,
  ballRadius: 0.34,
  ballGroundDrag: 0.985,
  ballAirDrag: 0.996,
  ballBounce: 0.56,
  ballPostRestitution: 0.72,
  playerRadius: 0.72,
  playerAccel: 26.0,
  playerDecel: 20.0,
  dribbleDist: 0.98,
  dribbleCaptureDist: 1.38,
  dribbleCaptureZ: 1.15,
  tackleDuration: 0.34,
  tackleCooldown: 0.75,
  tackleStun: 0.42,
  tackleSpeedBoost: 1.32,
  tackleReach: 1.78,
  maxChargeSeconds: 0.78,
  shortPassMinSpeed: 12.5,
  shortPassMaxSpeed: 19.5,
  throughPassSpeed: 18.5,
  shotMinSpeed: 17.0,
  shotMaxSpeed: 31.5,
  shotMaxLoft: 10.2,
  gkDiveDuration: 0.56,
  gkDiveCooldown: 0.52,
  gkDiveSpeed: 13.2,
  gkCatchSpeedLimit: 24.5,
  gkReach: 2.35,
  staminaDrainPerSec: 0.24,
  staminaRecoverPerSec: 0.11,
  secondHalfDrainMul: 1.35,
  secondHalfRecoverMul: 0.72,
  lowStaminaThreshold: 0.3,
  lowStaminaSpeedFactor: 0.78,
};

export const CAMERA = {
  minZoom: 1.0,
  maxZoom: 1.35,
  followLerp: 4.8,
  zoomLerp: 2.4,
  lookAheadTime: 0.32,
  maxLookAhead: 6.5,
  basePixelsPerMeter: 12.6, // at 1280x800 logical viewport, shows pitch + apron + stands + floodlights
};

export const ROLE_STATS = {
  GK: { speed: 5.5, sprint: 6.8, reach: 1.75, skill: 0.85 },
  LB: { speed: 6.8, sprint: 8.6, reach: 1.05, skill: 0.78 },
  RB: { speed: 6.8, sprint: 8.6, reach: 1.05, skill: 0.78 },
  LM: { speed: 7.3, sprint: 9.4, reach: 1.0, skill: 0.86 },
  CM: { speed: 7.1, sprint: 9.0, reach: 1.05, skill: 0.9 },
  RM: { speed: 7.3, sprint: 9.4, reach: 1.0, skill: 0.86 },
  ST: { speed: 7.6, sprint: 9.9, reach: 1.0, skill: 0.94 },
};

// Base home formation (attacking left-to-right, x in [-34, +34], y in [-22, +22])
// 1 GK + 2 DEF + 3 MID + 1 FWD
export const FORMATION_HOME = [
  { role: 'GK', x: -31.8, y: 0.0, kickoffX: -31.8, kickoffY: 0.0 },
  { role: 'LB', x: -19.5, y: -9.8, kickoffX: -18.0, kickoffY: -9.5 },
  { role: 'RB', x: -19.5, y: 9.8, kickoffX: -18.0, kickoffY: 9.5 },
  { role: 'LM', x: -5.5, y: -13.2, kickoffX: -7.5, kickoffY: -12.5 },
  { role: 'CM', x: -8.0, y: 0.0, kickoffX: -7.2, kickoffY: 0.0 },
  { role: 'RM', x: -5.5, y: 13.2, kickoffX: -7.5, kickoffY: 12.5 },
  { role: 'ST', x: 7.0, y: 0.0, kickoffX: -1.1, kickoffY: 0.0 },
];

export const TEAMS = [
  {
    id: 0,
    name: 'Crimson Rovers',
    short: 'CRV',
    jersey: '#c81e2b',
    jerseyDark: '#88111b',
    jerseyTrim: '#fde68a',
    shorts: '#f4f6f9',
    gkJersey: '#facc15',
    gkDark: '#ca8a04',
    gkShorts: '#1e293b',
    accent: '#ef4444',
    crowdColors: ['#dc2626', '#f8fafc', '#991b1b', '#fca5a5'],
    roster: [
      { num: 1, name: 'M. Halvorsen', role: 'GK', skin: '#f1c29b' },
      { num: 3, name: 'D. Lindholm', role: 'LB', skin: '#e6b18a' },
      { num: 4, name: 'T. Okafor', role: 'RB', skin: '#8d5524' },
      { num: 7, name: 'L. Ferreira', role: 'LM', skin: '#d89c72' },
      { num: 8, name: 'J. Novak', role: 'CM', skin: '#f3c6a5' },
      { num: 11, name: 'E. Takahashi', role: 'RM', skin: '#e8bc96' },
      { num: 9, name: 'R. Delgado', role: 'ST', skin: '#c68652' },
    ],
  },
  {
    id: 1,
    name: 'Azure Athletic',
    short: 'AZA',
    jersey: '#1e88e5',
    jerseyDark: '#0f4c8a',
    jerseyTrim: '#e0f2fe',
    shorts: '#13264a',
    gkJersey: '#facc15',
    gkDark: '#a16207',
    gkShorts: '#0f172a',
    accent: '#38bdf8',
    crowdColors: ['#2563eb', '#38bdf8', '#1e3a8a', '#bae6fd'],
    roster: [
      { num: 1, name: 'K. Berset', role: 'GK', skin: '#ecc09c' },
      { num: 2, name: 'A. Moretti', role: 'LB', skin: '#d9a077' },
      { num: 5, name: 'S. Kowalski', role: 'RB', skin: '#f1c7a4' },
      { num: 6, name: 'N. Alverez', role: 'LM', skin: '#c68a5c' },
      { num: 10, name: 'P. Vestergaard', role: 'CM', skin: '#f3c9a8' },
      { num: 14, name: 'H. Mensah', role: 'RM', skin: '#7c4820' },
      { num: 19, name: 'V. Solberg', role: 'ST', skin: '#e9bd98' },
    ],
  },
];

export const SPONSORS = [
  { name: 'VOLT COLA', bg: '#7f1d1d', fg: '#fef08a', accent: '#ef4444' },
  { name: 'AERO SPORT', bg: '#0c4a6e', fg: '#f0f9ff', accent: '#38bdf8' },
  { name: 'PULSE ENERGY', bg: '#14532d', fg: '#bef264', accent: '#4ade80' },
  { name: 'ORBIT BANK', bg: '#1e1b4b', fg: '#e0e7ff', accent: '#818cf8' },
  { name: 'NOODLE CUP', bg: '#78350f', fg: '#fef3c7', accent: '#fb923c' },
];

export const PALETTE = {
  skyTop: '#070b18',
  skyMid: '#121c36',
  skyHorizon: '#233152',
  grassLight: '#2e8b42',
  grassDark: '#267838',
  grassLine: 'rgba(248, 252, 250, 0.92)',
  apronOuter: '#7c3f34',
  apronInner: '#914b3e',
  apronLane: 'rgba(255, 240, 228, 0.24)',
  standBase: '#1b2234',
  standTierA: '#252f47',
  standTierB: '#1f273c',
  standConcrete: '#33415c',
  standRoof: '#0f1628',
  hudBg: 'rgba(10, 15, 28, 0.88)',
  hudBorder: 'rgba(255, 255, 255, 0.16)',
  hudText: '#f8fafc',
  hudMuted: '#94a3b8',
  gold: '#fbbf24',
};

export const FONT = 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';
export const FONT_MONO = 'ui-monospace, "SFMono-Regular", Menlo, Consolas, monospace';

// Optional Blender-rendered stadium stands asset path (gracefully falls back to procedural)
export const STADIUM_STANDS_ASSET = './assets/stadium-stands.png';
