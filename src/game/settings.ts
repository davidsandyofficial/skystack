export type GameState = 'TITLE' | 'PLAYING' | 'PAUSED' | 'GAME_OVER';
export type GameMode = 'classic' | 'daily';
export type ThemeId = 'ceramic' | 'gold' | 'glass' | 'obsidian';

export interface BiomeConfig {
  id: string;
  name: string;
  startFloor: number;
  skyTop: string;
  skyMid: string;
  skyHorizon: string;
  fogColor: string;
  sunColor: string;
  ambientColor: string;
  keyColor: string;
  rimColor: string;
  slabHueStart: number; // 0..360
  slabHueEnd: number;
  slabSat: number;
  slabLight: number;
  accentColor: string;
  auroraStrength: number;
  starStrength: number;
}

export interface SlabThemeConfig {
  id: ThemeId;
  name: string;
  unlockFloor: number;
  unlockTotalBlocks: number;
  unlockLabel: string;
  swatchTop: string;
  swatchSide: string;
  metalness: number;
  roughness: number;
  clearcoat: number;
  clearcoatRoughness: number;
  transmission: number;
  opacity: number;
  emissiveStrength: number;
  edgeGlow: string;
}

export const SETTINGS = {
  // Tower geometry
  BASE_SIZE: 3.4,
  SLAB_HEIGHT: 0.56,
  MIN_SLAB_SIZE: 0.14,
  INITIAL_FOUNDATION_HEIGHT: 7.5,

  // Motion & pacing
  SWING_DISTANCE: 4.9,
  BASE_SPEED: 3.45,
  MAX_SPEED: 8.6,
  SPEED_RAMP_PER_FLOOR: 0.088,
  SPEED_WAVE_AMPLITUDE: 0.35,
  WIND_START_FLOOR: 18,
  WIND_MAX_FORCE: 0.85,

  // Perfect & Fever mechanics
  PERFECT_TOLERANCE: 0.165, // forgiving yet skillful
  PERFECT_GROW_STREAK: 3, // 3+ perfect expands slab slightly
  PERFECT_GROW_AMOUNT: 0.19,
  FEVER_STREAK_THRESHOLD: 5, // 5+ ignites FEVER MODE + 1-miss shield
  FEVER_SCORE_MULTIPLIER: 2,
  BASE_FLOOR_SCORE: 10,
  PERFECT_BONUS_SCORE: 15,

  // Milestones
  MILESTONE_EVERY: 10,

  // Camera
  CAMERA_FOV: 28,
  CAMERA_FEVER_FOV_ADD: 3.5,
  CAMERA_BASE_DIST: 13.8,
  CAMERA_PORTRAIT_DIST: 16.2,
  CAMERA_HEIGHT_OFFSET: 10.6,
  CAMERA_FOLLOW_LERP: 4.8,
  SHAKE_MAX_OFFSET: 0.36,

  // Juice
  HITSTOP_PERFECT_MS: 32,
  HITSTOP_MILESTONE_MS: 48,
  SETTLE_BOUNCE_DURATION: 0.24,
  GRAVITY: -26.0,

  // Performance
  MAX_PIXEL_RATIO: 2.0,
  MIN_DRS_SCALE: 0.65,
  DRS_TARGET_FPS: 52,
  DRS_LOW_FPS: 42,
  MAX_ACTIVE_DEBRIS: 26,
  MAX_ACTIVE_PARTICLES: 120,
  MAX_VISIBLE_SLABS: 44,

  // Timing
  MAX_DT: 0.05,
  FIXED_STEP: 1 / 60,
} as const;

export const BIOMES: BiomeConfig[] = [
  {
    id: 'dawn',
    name: 'DAWN HORIZON',
    startFloor: 0,
    skyTop: '#2a3c7a',
    skyMid: '#7c6da8',
    skyHorizon: '#f4b592',
    fogColor: '#d9a49c',
    sunColor: '#ffe0b5',
    ambientColor: '#a6b8e0',
    keyColor: '#fff1d9',
    rimColor: '#98c7ff',
    slabHueStart: 12,
    slabHueEnd: 42,
    slabSat: 0.68,
    slabLight: 0.62,
    accentColor: '#ffd47e',
    auroraStrength: 0.0,
    starStrength: 0.08,
  },
  {
    id: 'golden',
    name: 'GOLDEN CLOUDS',
    startFloor: 15,
    skyTop: '#1f5e8c',
    skyMid: '#4c9cb8',
    skyHorizon: '#ffe0a3',
    fogColor: '#e7c99f',
    sunColor: '#fff4c9',
    ambientColor: '#bfe0f0',
    keyColor: '#fff6e0',
    rimColor: '#ffd394',
    slabHueStart: 36,
    slabHueEnd: 170,
    slabSat: 0.64,
    slabLight: 0.60,
    accentColor: '#ffe484',
    auroraStrength: 0.0,
    starStrength: 0.02,
  },
  {
    id: 'twilight',
    name: 'TWILIGHT CANYON',
    startFloor: 30,
    skyTop: '#1b1c42',
    skyMid: '#5a2f63',
    skyHorizon: '#e57b66',
    fogColor: '#8d4c63',
    sunColor: '#ffa77f',
    ambientColor: '#8a6fa8',
    keyColor: '#ffd1bd',
    rimColor: '#80d8ff',
    slabHueStart: 318,
    slabHueEnd: 24,
    slabSat: 0.68,
    slabLight: 0.57,
    accentColor: '#ff96a8',
    auroraStrength: 0.14,
    starStrength: 0.42,
  },
  {
    id: 'aurora',
    name: 'MIDNIGHT AURORA',
    startFloor: 50,
    skyTop: '#060c24',
    skyMid: '#0e2847',
    skyHorizon: '#1f6478',
    fogColor: '#123a52',
    sunColor: '#7bf7d6',
    ambientColor: '#5690b8',
    keyColor: '#d9fbff',
    rimColor: '#5cf2c2',
    slabHueStart: 162,
    slabHueEnd: 235,
    slabSat: 0.72,
    slabLight: 0.56,
    accentColor: '#66f7d2',
    auroraStrength: 0.92,
    starStrength: 0.85,
  },
  {
    id: 'orbit',
    name: 'STARLIGHT ORBIT',
    startFloor: 75,
    skyTop: '#030410',
    skyMid: '#0b1030',
    skyHorizon: '#2a3775',
    fogColor: '#161f4d',
    sunColor: '#e8efff',
    ambientColor: '#6f7fd4',
    keyColor: '#f5f8ff',
    rimColor: '#c48bff',
    slabHueStart: 225,
    slabHueEnd: 310,
    slabSat: 0.74,
    slabLight: 0.60,
    accentColor: '#e3b3ff',
    auroraStrength: 0.45,
    starStrength: 1.0,
  },
];

export const SLAB_THEMES: SlabThemeConfig[] = [
  {
    id: 'ceramic',
    name: 'Ceramic',
    unlockFloor: 0,
    unlockTotalBlocks: 0,
    unlockLabel: 'Unlocked',
    swatchTop: '#f4b592',
    swatchSide: '#c97e6e',
    metalness: 0.08,
    roughness: 0.42,
    clearcoat: 0.35,
    clearcoatRoughness: 0.28,
    transmission: 0,
    opacity: 1,
    emissiveStrength: 0.08,
    edgeGlow: '#ffe29c',
  },
  {
    id: 'gold',
    name: 'Brushed Gold',
    unlockFloor: 15,
    unlockTotalBlocks: 80,
    unlockLabel: '15F or 80 Blocks',
    swatchTop: '#f5cc74',
    swatchSide: '#b8832c',
    metalness: 0.76,
    roughness: 0.30,
    clearcoat: 0.45,
    clearcoatRoughness: 0.22,
    transmission: 0,
    opacity: 1,
    emissiveStrength: 0.14,
    edgeGlow: '#fff1a8',
  },
  {
    id: 'glass',
    name: 'Frosted Glass',
    unlockFloor: 30,
    unlockTotalBlocks: 200,
    unlockLabel: '30F or 200 Blocks',
    swatchTop: '#a4e8ff',
    swatchSide: '#4998c2',
    metalness: 0.12,
    roughness: 0.18,
    clearcoat: 0.9,
    clearcoatRoughness: 0.12,
    transmission: 0,
    opacity: 0.86,
    emissiveStrength: 0.18,
    edgeGlow: '#aef4ff',
  },
  {
    id: 'obsidian',
    name: 'Obsidian Glow',
    unlockFloor: 50,
    unlockTotalBlocks: 400,
    unlockLabel: '50F or 400 Blocks',
    swatchTop: '#2f294a',
    swatchSide: '#18142b',
    metalness: 0.58,
    roughness: 0.26,
    clearcoat: 0.85,
    clearcoatRoughness: 0.15,
    transmission: 0,
    opacity: 1,
    emissiveStrength: 0.55,
    edgeGlow: '#c98aff',
  },
];

export const RANKS = [
  { minFloor: 0, label: 'SKY NOVICE' },
  { minFloor: 10, label: 'CLOUD CLIMBER' },
  { minFloor: 20, label: 'HORIZON ARCHITECT' },
  { minFloor: 35, label: 'TWILIGHT SAVANT' },
  { minFloor: 50, label: 'AURORA MASTER' },
  { minFloor: 75, label: 'ORBITAL LEGEND' },
  { minFloor: 100, label: 'APEX SOVEREIGN' },
];

export function getRankLabel(floors: number): string {
  let label = RANKS[0].label;
  for (const r of RANKS) {
    if (floors >= r.minFloor) label = r.label;
  }
  return label;
}

export function getUtcDateKey(): string {
  const now = new Date();
  const y = now.getUTCFullYear();
  const m = String(now.getUTCMonth() + 1).padStart(2, '0');
  const d = String(now.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/** Deterministic Mulberry32 PRNG */
export function createSeededRng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function hashStringToSeed(str: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function getDailyCurveParams(dateKey: string): {
  speedMul: number;
  windBias: number;
  waveFreq: number;
  seed: number;
} {
  const seed = hashStringToSeed(`skystack-daily-${dateKey}`);
  const rng = createSeededRng(seed);
  return {
    speedMul: 0.94 + rng() * 0.22,
    windBias: (rng() - 0.5) * 0.9,
    waveFreq: 0.55 + rng() * 0.9,
    seed,
  };
}

export function getThemeConfig(id: ThemeId): SlabThemeConfig {
  return SLAB_THEMES.find((t) => t.id === id) ?? SLAB_THEMES[0];
}
