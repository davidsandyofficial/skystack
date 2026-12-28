import './style.css';
import { SkyStackEngine, type CalloutEvent, type HudSnapshot } from './game/gameEngine';
import {
  SETTINGS,
  SLAB_THEMES,
  type GameMode,
  type ThemeId,
  getRankLabel,
  getUtcDateKey,
} from './game/settings';
import { getTodayBest, loadSave, persistSave, recordRunResult } from './game/storage';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

const params = new URLSearchParams(window.location.search);
const isEmbed = params.get('embed') === '1';
const challengeScoreParam = Number(params.get('challenge') || 0);
const challengeModeParam = params.get('mode') === 'daily' ? 'daily' : 'classic';

const save = loadSave();

// DOM elements
const root = document.getElementById('sml-stack-root')!;
const canvas = document.getElementById('sml-stack-canvas') as HTMLCanvasElement;
const flashEl = document.getElementById('sml-stack-flash')!;
const calloutsEl = document.getElementById('sml-stack-callouts')!;
const biomePill = document.getElementById('sml-stack-biome-pill')!;
const shieldPill = document.getElementById('sml-stack-shield-pill')!;
const scoreWrap = document.getElementById('sml-stack-score-wrap')!;
const scoreEl = document.getElementById('sml-stack-score')!;
const floorEl = document.getElementById('sml-stack-floor')!;
const bestInlineEl = document.getElementById('sml-stack-best-inline')!;
const streakMeter = document.getElementById('sml-stack-streak-meter')!;
const streakLabel = document.getElementById('sml-stack-streak-label')!;
const streakFill = document.getElementById('sml-stack-streak-fill')!;

const titleOverlay = document.getElementById('sml-stack-title')!;
const dailyBadge = document.getElementById('sml-stack-daily-badge')!;
const titlePbEl = document.getElementById('sml-stack-title-pb')!;
const modeClassicBtn = document.getElementById('sml-stack-mode-classic')!;
const modeDailyBtn = document.getElementById('sml-stack-mode-daily')!;
const themesEl = document.getElementById('sml-stack-themes')!;
const startBtn = document.getElementById('sml-stack-btn-start')!;
const installBtn = document.getElementById('sml-stack-btn-install')!;

const pauseOverlay = document.getElementById('sml-stack-pause')!;
const resumeBtn = document.getElementById('sml-stack-btn-resume')!;
const restartPauseBtn = document.getElementById('sml-stack-btn-restart-pause')!;
const homePauseBtn = document.getElementById('sml-stack-btn-home-pause')!;

const gameOverOverlay = document.getElementById('sml-stack-gameover')!;
const goKicker = document.getElementById('sml-stack-go-kicker')!;
const goScoreEl = document.getElementById('sml-stack-go-score')!;
const goNewBestEl = document.getElementById('sml-stack-go-newbest')!;
const goRankEl = document.getElementById('sml-stack-go-rank')!;
const goFloorsEl = document.getElementById('sml-stack-go-floors')!;
const goStreakEl = document.getElementById('sml-stack-go-streak')!;
const goBestEl = document.getElementById('sml-stack-go-best')!;
const goUnlockEl = document.getElementById('sml-stack-go-unlock')!;
const replayBtn = document.getElementById('sml-stack-btn-replay')!;
const shareBtn = document.getElementById('sml-stack-btn-share')!;
const homeBtn = document.getElementById('sml-stack-btn-home')!;

const motionBtn = document.getElementById('sml-stack-btn-motion')!;
const muteBtn = document.getElementById('sml-stack-btn-mute')!;
const soundOnIcon = document.getElementById('sml-stack-icon-sound-on')!;
const soundOffIcon = document.getElementById('sml-stack-icon-sound-off')!;
const pauseBtn = document.getElementById('sml-stack-btn-pause')!;

const toastEl = document.getElementById('sml-stack-toast')!;
const embedBadge = document.getElementById('sml-stack-embed-badge')!;
const contextLostOverlay = document.getElementById('sml-stack-context-lost')!;
const reloadBtn = document.getElementById('sml-stack-btn-reload')!;

let selectedMode: GameMode = challengeModeParam;
let lastHudState: HudSnapshot | null = null;
let lastGameOverAt = 0;
let toastTimer: number | null = null;
let flashTimer: number | null = null;
let deferredInstallPrompt: BeforeInstallPromptEvent | null = null;

if (isEmbed) {
  embedBadge.hidden = false;
}

if (challengeScoreParam > 0) {
  dailyBadge.textContent = `CHALLENGE: BEAT ${challengeScoreParam.toLocaleString()}`;
}

function showToast(message: string): void {
  toastEl.textContent = message;
  toastEl.hidden = false;
  if (toastTimer !== null) window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => {
    toastEl.hidden = true;
  }, 2200);
}

function triggerFlash(color: string, intensity: number): void {
  if (save.reducedMotion) return;
  flashEl.style.background = color;
  flashEl.style.opacity = String(intensity);
  if (flashTimer !== null) window.clearTimeout(flashTimer);
  flashTimer = window.setTimeout(() => {
    flashEl.style.opacity = '0';
  }, 75);
}

function showCallout(event: CalloutEvent): void {
  const el = document.createElement('div');
  el.className = `sml-stack-callout is-${event.kind}`;
  el.textContent = event.text;
  calloutsEl.appendChild(el);
  window.setTimeout(() => el.remove(), 960);
  while (calloutsEl.children.length > 3) {
    calloutsEl.firstElementChild?.remove();
  }
}

function syncAudioIcons(): void {
  soundOnIcon.hidden = save.muted;
  soundOffIcon.hidden = !save.muted;
  muteBtn.setAttribute('aria-pressed', String(save.muted));
}

function syncMotionUi(): void {
  motionBtn.setAttribute('aria-pressed', String(save.reducedMotion));
  root.classList.toggle('is-reduced-motion', save.reducedMotion);
}

function syncModeUi(): void {
  const isDaily = selectedMode === 'daily';
  modeClassicBtn.classList.toggle('is-active', !isDaily);
  modeClassicBtn.setAttribute('aria-selected', String(!isDaily));
  modeDailyBtn.classList.toggle('is-active', isDaily);
  modeDailyBtn.setAttribute('aria-selected', String(isDaily));

  if (isDaily) {
    const today = getTodayBest(save);
    dailyBadge.textContent = `DAILY TOWER · ${getUtcDateKey()}`;
    titlePbEl.textContent = `TODAY ${today.score.toLocaleString()} · ${today.floors}F`;
  } else if (challengeScoreParam > 0) {
    dailyBadge.textContent = `CHALLENGE: BEAT ${challengeScoreParam.toLocaleString()}`;
    titlePbEl.textContent = `BEST ${save.bestScore.toLocaleString()} · ${save.bestFloors}F`;
  } else {
    dailyBadge.textContent = '3D ISOMETRIC STACKER';
    titlePbEl.textContent = `BEST ${save.bestScore.toLocaleString()} · ${save.bestFloors}F`;
  }
}

function renderThemePills(): void {
  themesEl.innerHTML = '';
  for (const theme of SLAB_THEMES) {
    const unlocked = save.unlockedThemes.includes(theme.id);
    const active = save.activeTheme === theme.id;

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.role = 'radio';
    btn.setAttribute('aria-checked', String(active));
    btn.className = `sml-stack-theme-pill${active ? ' is-active' : ''}${!unlocked ? ' is-locked' : ''}`;
    btn.title = unlocked ? theme.name : `Unlock at ${theme.unlockLabel}`;

    const swatch = document.createElement('span');
    swatch.className = 'sml-stack-swatch';
    swatch.style.background = `linear-gradient(135deg, ${theme.swatchTop}, ${theme.swatchSide})`;

    const label = document.createElement('span');
    label.textContent = unlocked ? theme.name : `${theme.name} (${theme.unlockFloor}F)`;

    btn.appendChild(swatch);
    btn.appendChild(label);

    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      if (!unlocked) {
        showToast(`Unlock ${theme.name}: ${theme.unlockLabel}`);
        return;
      }
      save.activeTheme = theme.id as ThemeId;
      persistSave(save);
      engine.setTheme(theme.id);
      renderThemePills();
    });

    themesEl.appendChild(btn);
  }
}

function updateHud(hud: HudSnapshot): void {
  lastHudState = hud;
  root.dataset.state = hud.state;
  root.classList.toggle('is-fever', hud.fever);

  biomePill.textContent = hud.mode === 'daily' ? `DAILY · ${hud.biomeName}` : hud.biomeName;
  shieldPill.hidden = !hud.shielded;

  const isPlaying = hud.state === 'PLAYING';
  const isPaused = hud.state === 'PAUSED';
  const isTitle = hud.state === 'TITLE';
  const isGameOver = hud.state === 'GAME_OVER';

  titleOverlay.hidden = !isTitle;
  pauseOverlay.hidden = !isPaused;
  gameOverOverlay.hidden = !isGameOver;
  scoreWrap.hidden = !isPlaying && !isPaused;
  pauseBtn.hidden = !isPlaying && !isPaused;

  scoreEl.textContent = hud.score.toLocaleString();
  floorEl.textContent = `${hud.floors}F`;
  const inlineBest = hud.mode === 'daily' ? Math.max(getTodayBest(save).score, hud.score) : Math.max(save.bestScore, hud.score);
  bestInlineEl.textContent = `BEST ${inlineBest.toLocaleString()}`;

  if (hud.streak >= 1 && isPlaying) {
    streakMeter.hidden = false;
    streakLabel.textContent = hud.fever ? `FEVER ×2 · ${hud.streak}` : `PERFECT ×${hud.streak}`;
    const pct = Math.min(100, (hud.streak / SETTINGS.FEVER_STREAK_THRESHOLD) * 100);
    streakFill.style.width = `${pct}%`;
  } else {
    streakMeter.hidden = true;
  }
}

const engine = new SkyStackEngine(
  canvas,
  {
    onHudUpdate: updateHud,
    onCallout: showCallout,
    onFlash: triggerFlash,
    onContextLost: (lost) => {
      contextLostOverlay.hidden = !lost;
    },
    onGameOver: ({ score, floors, maxStreak, mode }) => {
      lastGameOverAt = performance.now();
      const { isNewBest, newlyUnlocked } = recordRunResult(save, mode, score, floors, maxStreak);
      engine.setBestFloors(save.bestFloors);
      renderThemePills();
      syncModeUi();

      const rank = getRankLabel(floors);
      goKicker.textContent = mode === 'daily' ? `DAILY TOWER · ${getUtcDateKey()}` : 'RUN COMPLETE';
      goScoreEl.textContent = score.toLocaleString();
      goNewBestEl.hidden = !isNewBest;
      goRankEl.textContent = rank;
      goFloorsEl.textContent = `${floors}F`;
      goStreakEl.textContent = String(maxStreak);
      goBestEl.textContent = (mode === 'daily' ? getTodayBest(save).score : save.bestScore).toLocaleString();

      if (newlyUnlocked.length > 0) {
        const names = newlyUnlocked
          .map((id) => SLAB_THEMES.find((t) => t.id === id)?.name ?? id)
          .join(', ');
        goUnlockEl.textContent = `Unlocked Theme: ${names}!`;
        goUnlockEl.hidden = false;
      } else {
        goUnlockEl.hidden = true;
      }
    },
  },
  {
    theme: save.activeTheme,
    muted: save.muted,
    reducedMotion: save.reducedMotion,
    bestFloors: save.bestFloors,
  }
);

syncAudioIcons();
syncMotionUi();
syncModeUi();
renderThemePills();
engine.setMode(selectedMode);

// Controls
function handlePrimaryAction(): void {
  const st = lastHudState?.state ?? 'TITLE';
  if (st === 'PLAYING') {
    engine.dropSlab();
  } else if (st === 'GAME_OVER') {
    // Brief guard so the tap that missed doesn't accidentally instantly dismiss scorecard
    if (performance.now() - lastGameOverAt > 260) {
      engine.startGame(selectedMode);
    }
  }
}

canvas.addEventListener('pointerdown', (e) => {
  if (e.button !== 0 && e.pointerType === 'mouse') return;
  e.preventDefault();
  handlePrimaryAction();
});

canvas.addEventListener('pointercancel', (e) => {
  e.preventDefault();
});

// Allow tapping anywhere on Game Over backdrop (outside card buttons) for <0.1s instant replay
gameOverOverlay.addEventListener('pointerdown', (e) => {
  if (e.target === gameOverOverlay && performance.now() - lastGameOverAt > 260) {
    e.preventDefault();
    engine.startGame(selectedMode);
  }
});

window.addEventListener('keydown', (e) => {
  if (e.code === 'Space' || e.code === 'Enter') {
    const tag = (document.activeElement?.tagName || '').toLowerCase();
    if (tag === 'button' || tag === 'a') return;
    e.preventDefault();
    const st = lastHudState?.state ?? 'TITLE';
    if (st === 'TITLE') engine.startGame(selectedMode);
    else if (st === 'PLAYING') engine.dropSlab();
    else if (st === 'GAME_OVER' && performance.now() - lastGameOverAt > 180) {
      engine.startGame(selectedMode);
    } else if (st === 'PAUSED') engine.togglePause();
  } else if (e.code === 'Escape' || e.code === 'KeyP') {
    e.preventDefault();
    engine.togglePause();
  } else if (e.code === 'KeyM') {
    save.muted = !save.muted;
    persistSave(save);
    engine.audio.setMuted(save.muted);
    syncAudioIcons();
  }
});

modeClassicBtn.addEventListener('click', (e) => {
  e.stopPropagation();
  selectedMode = 'classic';
  engine.setMode('classic');
  syncModeUi();
});

modeDailyBtn.addEventListener('click', (e) => {
  e.stopPropagation();
  selectedMode = 'daily';
  engine.setMode('daily');
  syncModeUi();
});

startBtn.addEventListener('click', (e) => {
  e.stopPropagation();
  engine.startGame(selectedMode);
});

replayBtn.addEventListener('click', (e) => {
  e.stopPropagation();
  engine.startGame(selectedMode);
});

pauseBtn.addEventListener('click', (e) => {
  e.stopPropagation();
  engine.togglePause();
});

resumeBtn.addEventListener('click', (e) => {
  e.stopPropagation();
  engine.togglePause();
});

restartPauseBtn.addEventListener('click', (e) => {
  e.stopPropagation();
  engine.startGame(selectedMode);
});

homePauseBtn.addEventListener('click', (e) => {
  e.stopPropagation();
  engine.returnToTitle();
});

homeBtn.addEventListener('click', (e) => {
  e.stopPropagation();
  engine.returnToTitle();
});

muteBtn.addEventListener('click', (e) => {
  e.stopPropagation();
  engine.audio.unlock();
  save.muted = !save.muted;
  persistSave(save);
  engine.audio.setMuted(save.muted);
  syncAudioIcons();
});

motionBtn.addEventListener('click', (e) => {
  e.stopPropagation();
  save.reducedMotion = !save.reducedMotion;
  persistSave(save);
  engine.setReducedMotion(save.reducedMotion);
  syncMotionUi();
  showToast(save.reducedMotion ? 'Reduced motion ON' : 'Reduced motion OFF');
});

shareBtn.addEventListener('click', async (e) => {
  e.stopPropagation();
  const score = lastHudState?.score ?? 0;
  const floors = lastHudState?.floors ?? 0;
  const streak = lastHudState?.maxStreak ?? 0;
  const rank = getRankLabel(floors);
  const url = new URL(window.location.href);
  url.searchParams.delete('embed');
  url.searchParams.set('challenge', String(score));
  url.searchParams.set('mode', selectedMode);
  const text = `I stacked ${floors}F (${score.toLocaleString()} pts, ${streak}× max streak — ${rank}) on SkyStack! Can you beat my tower?\n${url.toString()}`;

  try {
    await navigator.clipboard.writeText(text);
    showToast('Challenge link copied!');
  } catch {
    showToast('Could not copy — share URL manually');
  }
});

reloadBtn.addEventListener('click', () => window.location.reload());

// PWA Install prompt (hidden in ?embed=1 iframe mode)
if (!isEmbed) {
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferredInstallPrompt = e as BeforeInstallPromptEvent;
    installBtn.hidden = false;
  });

  installBtn.addEventListener('click', async (e) => {
    e.stopPropagation();
    if (!deferredInstallPrompt) return;
    await deferredInstallPrompt.prompt();
    const choice = await deferredInstallPrompt.userChoice;
    if (choice.outcome === 'accepted') {
      installBtn.hidden = true;
    }
    deferredInstallPrompt = null;
  });

  if ('serviceWorker' in navigator && window.location.protocol !== 'file:') {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('./sw.js').catch(() => {});
    });
  }
}

window.addEventListener('beforeunload', () => {
  engine.dispose();
});
