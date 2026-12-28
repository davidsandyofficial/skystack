import { SLAB_THEMES, type ThemeId, getUtcDateKey } from './settings';

export interface SaveData {
  bestScore: number;
  bestFloors: number;
  bestMaxStreak: number;
  totalBlocks: number;
  unlockedThemes: ThemeId[];
  activeTheme: ThemeId;
  muted: boolean;
  reducedMotion: boolean;
  dailyBests: Record<string, { score: number; floors: number }>;
}

const STORAGE_KEY = 'skystack_save_v1';

const DEFAULT_SAVE: SaveData = {
  bestScore: 0,
  bestFloors: 0,
  bestMaxStreak: 0,
  totalBlocks: 0,
  unlockedThemes: ['ceramic'],
  activeTheme: 'ceramic',
  muted: false,
  reducedMotion: false,
  dailyBests: {},
};

export function loadSave(): SaveData {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      const prefersReduced =
        typeof window.matchMedia === 'function' &&
        window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      return { ...DEFAULT_SAVE, unlockedThemes: ['ceramic'], dailyBests: {}, reducedMotion: prefersReduced };
    }
    const parsed = JSON.parse(raw) as Partial<SaveData>;
    const unlocked: ThemeId[] = Array.isArray(parsed.unlockedThemes)
      ? parsed.unlockedThemes.filter((id): id is ThemeId => SLAB_THEMES.some((t) => t.id === id))
      : ['ceramic'];
    if (!unlocked.includes('ceramic')) unlocked.unshift('ceramic');

    const activeTheme: ThemeId =
      parsed.activeTheme && unlocked.includes(parsed.activeTheme) ? parsed.activeTheme : 'ceramic';

    return {
      bestScore: typeof parsed.bestScore === 'number' && Number.isFinite(parsed.bestScore) ? parsed.bestScore : 0,
      bestFloors: typeof parsed.bestFloors === 'number' && Number.isFinite(parsed.bestFloors) ? parsed.bestFloors : 0,
      bestMaxStreak:
        typeof parsed.bestMaxStreak === 'number' && Number.isFinite(parsed.bestMaxStreak) ? parsed.bestMaxStreak : 0,
      totalBlocks:
        typeof parsed.totalBlocks === 'number' && Number.isFinite(parsed.totalBlocks) ? parsed.totalBlocks : 0,
      unlockedThemes: unlocked,
      activeTheme,
      muted: Boolean(parsed.muted),
      reducedMotion: Boolean(parsed.reducedMotion),
      dailyBests: parsed.dailyBests && typeof parsed.dailyBests === 'object' ? { ...parsed.dailyBests } : {},
    };
  } catch {
    return { ...DEFAULT_SAVE, unlockedThemes: ['ceramic'], dailyBests: {} };
  }
}

export function persistSave(save: SaveData): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(save));
  } catch {
    // Graceful no-op in restricted storage environments
  }
}

export function checkAndUnlockThemes(save: SaveData, floorsReached: number): ThemeId[] {
  const newlyUnlocked: ThemeId[] = [];
  for (const theme of SLAB_THEMES) {
    if (save.unlockedThemes.includes(theme.id)) continue;
    const reached =
      (theme.unlockFloor > 0 && floorsReached >= theme.unlockFloor) ||
      (theme.unlockTotalBlocks > 0 && save.totalBlocks >= theme.unlockTotalBlocks);
    if (reached) {
      save.unlockedThemes.push(theme.id);
      newlyUnlocked.push(theme.id);
    }
  }
  return newlyUnlocked;
}

export function getTodayBest(save: SaveData): { score: number; floors: number } {
  const key = getUtcDateKey();
  return save.dailyBests[key] ?? { score: 0, floors: 0 };
}

export function recordRunResult(
  save: SaveData,
  mode: 'classic' | 'daily',
  score: number,
  floors: number,
  maxStreak: number
): { isNewBest: boolean; newlyUnlocked: ThemeId[] } {
  let isNewBest = false;
  if (score > save.bestScore) {
    save.bestScore = score;
    isNewBest = true;
  }
  if (floors > save.bestFloors) {
    save.bestFloors = floors;
    isNewBest = true;
  }
  if (maxStreak > save.bestMaxStreak) {
    save.bestMaxStreak = maxStreak;
  }
  save.totalBlocks += Math.max(0, floors);

  if (mode === 'daily') {
    const key = getUtcDateKey();
    const prev = save.dailyBests[key];
    if (!prev || score > prev.score) {
      save.dailyBests[key] = { score, floors };
    }
    // Trim old daily keys beyond 14 entries
    const keys = Object.keys(save.dailyBests).sort();
    while (keys.length > 14) {
      const oldest = keys.shift();
      if (oldest) delete save.dailyBests[oldest];
    }
  }

  const newlyUnlocked = checkAndUnlockThemes(save, floors);
  persistSave(save);
  return { isNewBest, newlyUnlocked };
}
