// Shared by the 3D page, the link card and the server, so they never drift apart.
export const SKIES = {
  dusk:  { top: '#26337f', mid: '#8b7ad4', low: '#ffb199', snow: '#eeeaff', ink: '#ffffff', stars: 1, sun: '#ffcf9b' },
  day:   { top: '#4aa9e8', mid: '#a8ddfb', low: '#eafaff', snow: '#ffffff', ink: '#0b3558', stars: 0, sun: '#fff3c4' },
  night: { top: '#050a26', mid: '#122053', low: '#3b559f', snow: '#b9c8f2', ink: '#ffffff', stars: 1, sun: '#8fa7e8' },
  pink:  { top: '#ff84b7', mid: '#ffc0d8', low: '#ffedf3', snow: '#fff8fb', ink: '#671035', stars: 0, sun: '#fff1d6' },
  red:   { top: '#7c0a1c', mid: '#c11f2f', low: '#f16553', snow: '#ffece6', ink: '#ffffff', stars: 1, sun: '#ffd0a3' },
  mint:  { top: '#2fa88d', mid: '#95e2cb', low: '#edfff8', snow: '#ffffff', ink: '#06382e', stars: 0, sun: '#fff5c9' },
};

export const TREES = {
  green:  ['#0c4f32', '#1d7f4a', '#4bb36b', '#7bd58e'],
  white:  ['#9fb4cc', '#c9d8e9', '#eef4fb', '#ffffff'],
  pink:   ['#c9417c', '#ef7dab', '#ffb3d1', '#ffd6e6'],
  blue:   ['#173f88', '#326fc9', '#69a6f2', '#a9d0ff'],
  purple: ['#45257f', '#7449bd', '#a67ee6', '#cbb5f7'],
  black:  ['#121218', '#22222e', '#3b3b4c', '#5c5c70'],
};

export const LIGHTS = {
  warm:  ['#ffd27a', '#ffe6ad'],
  candy: ['#ff5d6c', '#ffffff', '#ffb3c0'],
  party: ['#ff5d6c', '#ffd24d', '#5fe08b', '#5cb8ff', '#d48bff'],
  ice:   ['#a9e4ff', '#ffffff', '#c9f2ff'],
};

export const TOPPERS = ['star', 'bow', 'heart'];
export const DEFAULT_LOOK = { sky: 'dusk', tree: 'green', lights: 'warm', topper: 'star' };

const has = (o, k) => Object.prototype.hasOwnProperty.call(o, k);

export function cleanLook(l) {
  l = l && typeof l === 'object' ? l : {};
  return {
    sky: has(SKIES, l.sky) ? l.sky : DEFAULT_LOOK.sky,
    tree: has(TREES, l.tree) ? l.tree : DEFAULT_LOOK.tree,
    lights: has(LIGHTS, l.lights) ? l.lights : DEFAULT_LOOK.lights,
    topper: TOPPERS.includes(l.topper) ? l.topper : DEFAULT_LOOK.topper,
  };
}

export function rng(seed) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// A tier count that makes 5, 30, 150 and 300 look properly different.
export function tiersFor(count, max = 8) {
  if (count < 5) return 4;
  if (count < 12) return 5;
  if (count < 30) return 6;
  if (count < 60) return 7;
  return Math.min(max, 8);
}

export const MAX_ON_TREE = 300;
export const MAX_TOP = 5;
