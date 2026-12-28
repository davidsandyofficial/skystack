import * as THREE from 'three';
import type { ThemeId } from './settings';

export interface ThemeTextureSet {
  map: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
  emissiveMap: THREE.CanvasTexture | null;
}

const cache = new Map<ThemeId, ThemeTextureSet>();

function createCanvas(size = 256): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  return [c, ctx];
}

function finalizeTexture(canvas: HTMLCanvasElement, isColor: boolean): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 4;
  tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function drawBevelBorder(ctx: CanvasRenderingContext2D, size: number, lightAlpha: number, darkAlpha: number): void {
  const pad = Math.round(size * 0.045);
  ctx.save();
  ctx.strokeStyle = `rgba(255,255,255,${lightAlpha})`;
  ctx.lineWidth = Math.max(2, size * 0.025);
  ctx.strokeRect(pad, pad, size - pad * 2, size - pad * 2);

  ctx.strokeStyle = `rgba(0,0,0,${darkAlpha})`;
  ctx.lineWidth = Math.max(1, size * 0.014);
  ctx.strokeRect(1, 1, size - 2, size - 2);
  ctx.restore();
}

export function getThemeTextures(theme: ThemeId): ThemeTextureSet {
  const existing = cache.get(theme);
  if (existing) return existing;

  const size = 256;
  const [albedoC, aCtx] = createCanvas(size);
  const [roughC, rCtx] = createCanvas(size);
  const [bumpC, bCtx] = createCanvas(size);
  let emissiveC: HTMLCanvasElement | null = null;

  // Deterministic pseudo-random noise for clean tactile grain
  let seed = 1337;
  const rnd = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  if (theme === 'ceramic') {
    aCtx.fillStyle = '#f2f2f2';
    aCtx.fillRect(0, 0, size, size);
    rCtx.fillStyle = '#7c7c7c';
    rCtx.fillRect(0, 0, size, size);
    bCtx.fillStyle = '#808080';
    bCtx.fillRect(0, 0, size, size);

    // Subtle matte ceramic speckles & micro-grain
    for (let i = 0; i < 1900; i++) {
      const x = rnd() * size;
      const y = rnd() * size;
      const rad = 0.6 + rnd() * 1.4;
      const v = rnd() > 0.5 ? 255 : 210;
      aCtx.fillStyle = `rgba(${v},${v},${v},${0.06 + rnd() * 0.08})`;
      aCtx.fillRect(x, y, rad, rad);

      const rv = 100 + Math.floor(rnd() * 65);
      rCtx.fillStyle = `rgba(${rv},${rv},${rv},0.22)`;
      rCtx.fillRect(x, y, rad + 0.5, rad + 0.5);

      const bv = 115 + Math.floor(rnd() * 28);
      bCtx.fillStyle = `rgba(${bv},${bv},${bv},0.3)`;
      bCtx.fillRect(x, y, rad, rad);
    }
    drawBevelBorder(aCtx, size, 0.28, 0.14);
    drawBevelBorder(bCtx, size, 0.55, 0.45);
  } else if (theme === 'gold') {
    aCtx.fillStyle = '#f5e2a8';
    aCtx.fillRect(0, 0, size, size);
    rCtx.fillStyle = '#525252';
    rCtx.fillRect(0, 0, size, size);
    bCtx.fillStyle = '#808080';
    bCtx.fillRect(0, 0, size, size);

    // Brushed metallic anisotropic streaks
    for (let y = 0; y < size; y++) {
      const alpha = 0.05 + rnd() * 0.12;
      const shade = rnd() > 0.45 ? 255 : 195;
      aCtx.fillStyle = `rgba(${shade},${Math.round(shade * 0.92)},${Math.round(shade * 0.72)},${alpha})`;
      aCtx.fillRect(0, y, size, 1);

      const rv = 60 + Math.floor(rnd() * 75);
      rCtx.fillStyle = `rgba(${rv},${rv},${rv},0.35)`;
      rCtx.fillRect(0, y, size, 1);

      const bv = 110 + Math.floor(rnd() * 36);
      bCtx.fillStyle = `rgba(${bv},${bv},${bv},0.35)`;
      bCtx.fillRect(0, y, size, 1);
    }
    drawBevelBorder(aCtx, size, 0.42, 0.2);
    drawBevelBorder(bCtx, size, 0.7, 0.5);
  } else if (theme === 'glass') {
    aCtx.fillStyle = '#e8f9ff';
    aCtx.fillRect(0, 0, size, size);
    rCtx.fillStyle = '#363636';
    rCtx.fillRect(0, 0, size, size);
    bCtx.fillStyle = '#808080';
    bCtx.fillRect(0, 0, size, size);

    // Soft frosted crystalline swirls
    for (let i = 0; i < 650; i++) {
      const x = rnd() * size;
      const y = rnd() * size;
      const r = 4 + rnd() * 14;
      const grad = aCtx.createRadialGradient(x, y, 0, x, y, r);
      grad.addColorStop(0, 'rgba(255,255,255,0.14)');
      grad.addColorStop(1, 'rgba(200,240,255,0)');
      aCtx.fillStyle = grad;
      aCtx.fillRect(x - r, y - r, r * 2, r * 2);

      const rv = 25 + Math.floor(rnd() * 65);
      rCtx.fillStyle = `rgba(${rv},${rv},${rv},0.25)`;
      rCtx.fillRect(x, y, r * 0.4, r * 0.4);
    }
    drawBevelBorder(aCtx, size, 0.65, 0.08);
    drawBevelBorder(bCtx, size, 0.5, 0.3);
  } else {
    // obsidian
    aCtx.fillStyle = '#2d2842';
    aCtx.fillRect(0, 0, size, size);
    rCtx.fillStyle = '#4a4a4a';
    rCtx.fillRect(0, 0, size, size);
    bCtx.fillStyle = '#7e7e7e';
    bCtx.fillRect(0, 0, size, size);

    emissiveC = document.createElement('canvas');
    emissiveC.width = size;
    emissiveC.height = size;
    const eCtx = emissiveC.getContext('2d')!;
    eCtx.fillStyle = '#000000';
    eCtx.fillRect(0, 0, size, size);

    // Carved micro-stone grain
    for (let i = 0; i < 1200; i++) {
      const x = rnd() * size;
      const y = rnd() * size;
      const s = 1 + rnd() * 2;
      aCtx.fillStyle = rnd() > 0.5 ? 'rgba(90,78,130,0.12)' : 'rgba(10,8,20,0.18)';
      aCtx.fillRect(x, y, s, s);
      const bv = 100 + Math.floor(rnd() * 50);
      bCtx.fillStyle = `rgba(${bv},${bv},${bv},0.3)`;
      bCtx.fillRect(x, y, s, s);
    }

    // Subtle luminous carved border inlay
    eCtx.strokeStyle = '#c880ff';
    eCtx.lineWidth = 6;
    eCtx.strokeRect(10, 10, size - 20, size - 20);
    eCtx.strokeStyle = '#58f2ff';
    eCtx.lineWidth = 2;
    eCtx.strokeRect(18, 18, size - 36, size - 36);

    drawBevelBorder(aCtx, size, 0.25, 0.35);
    drawBevelBorder(bCtx, size, 0.75, 0.65);
  }

  const set: ThemeTextureSet = {
    map: finalizeTexture(albedoC, true),
    roughnessMap: finalizeTexture(roughC, false),
    bumpMap: finalizeTexture(bumpC, false),
    emissiveMap: emissiveC ? finalizeTexture(emissiveC, true) : null,
  };
  cache.set(theme, set);
  return set;
}

export function disposeThemeTextures(): void {
  cache.forEach((set) => {
    set.map.dispose();
    set.roughnessMap.dispose();
    set.bumpMap.dispose();
    set.emissiveMap?.dispose();
  });
  cache.clear();
}
