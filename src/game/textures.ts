import * as THREE from 'three';
import type { ThemeId } from './settings';

export interface ThemeTextureSet {
  map: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
  emissiveMap: THREE.CanvasTexture | null;
}

const cache = new Map<ThemeId, ThemeTextureSet>();

function createCanvas(size = 512): [HTMLCanvasElement, CanvasRenderingContext2D] {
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

/**
 * Architectural recessed panel & subtle edge patina border.
 * Avoids ugly blotches while giving each slab tactile craft & masonry framing.
 */
function drawArchitecturalBorder(
  ctx: CanvasRenderingContext2D,
  size: number,
  lightAlpha: number,
  darkAlpha: number,
  isBump = false
): void {
  ctx.save();
  // Outer subtle weathered edge darkening
  ctx.strokeStyle = `rgba(0,0,0,${darkAlpha})`;
  ctx.lineWidth = Math.max(2, size * 0.012);
  ctx.strokeRect(2, 2, size - 4, size - 4);

  // Subtle sunlit inner chamfer catch
  const pad = Math.round(size * 0.042);
  ctx.strokeStyle = `rgba(255,255,255,${lightAlpha})`;
  ctx.lineWidth = Math.max(2, size * 0.016);
  ctx.strokeRect(pad, pad, size - pad * 2, size - pad * 2);

  // Fine inset architectural trim groove
  const inner = Math.round(size * 0.088);
  ctx.strokeStyle = isBump ? `rgba(40,40,40,${darkAlpha * 1.4})` : `rgba(0,0,0,${darkAlpha * 0.55})`;
  ctx.lineWidth = Math.max(1.5, size * 0.007);
  ctx.strokeRect(inner, inner, size - inner * 2, size - inner * 2);

  ctx.restore();
}

export function getThemeTextures(theme: ThemeId): ThemeTextureSet {
  const existing = cache.get(theme);
  if (existing) return existing;

  const size = 512;
  const [albedoC, aCtx] = createCanvas(size);
  const [roughC, rCtx] = createCanvas(size);
  const [bumpC, bCtx] = createCanvas(size);
  let emissiveC: HTMLCanvasElement | null = null;

  let seed = 4219;
  const rnd = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  if (theme === 'ceramic') {
    // Honed travertine / architectural stoneware ceramic
    aCtx.fillStyle = '#f4f1ec';
    aCtx.fillRect(0, 0, size, size);
    rCtx.fillStyle = '#8e8e8e';
    rCtx.fillRect(0, 0, size, size);
    bCtx.fillStyle = '#808080';
    bCtx.fillRect(0, 0, size, size);

    // Soft sedimentary strata bands (very subtle, realistic honed limestone/terracotta)
    for (let y = 0; y < size; y += 3) {
      const wave = Math.sin(y * 0.045) * 0.5 + 0.5;
      const alpha = 0.015 + wave * 0.025 + rnd() * 0.012;
      const shade = rnd() > 0.45 ? 255 : 214;
      aCtx.fillStyle = `rgba(${shade},${shade - 4},${shade - 10},${alpha})`;
      aCtx.fillRect(0, y, size, 2 + rnd() * 2);
    }

    // Fine mineral flecks & ceramic glaze micro-grain (crisp, zero muddy blotches)
    for (let i = 0; i < 4200; i++) {
      const x = rnd() * size;
      const y = rnd() * size;
      const rad = 0.6 + rnd() * 1.4;
      const v = rnd() > 0.52 ? 255 : 196;
      aCtx.fillStyle = `rgba(${v},${v - 3},${v - 8},${0.04 + rnd() * 0.065})`;
      aCtx.fillRect(x, y, rad, rad);

      const rv = 115 + Math.floor(rnd() * 58);
      rCtx.fillStyle = `rgba(${rv},${rv},${rv},0.18)`;
      rCtx.fillRect(x, y, rad + 0.5, rad + 0.5);

      const bv = 116 + Math.floor(rnd() * 24);
      bCtx.fillStyle = `rgba(${bv},${bv},${bv},0.26)`;
      bCtx.fillRect(x, y, rad, rad);
    }

    // Subtle ashlar masonry seam hints
    aCtx.strokeStyle = 'rgba(70,50,40,0.06)';
    aCtx.lineWidth = 1.5;
    aCtx.beginPath();
    aCtx.moveTo(0, size * 0.5);
    aCtx.lineTo(size, size * 0.5);
    aCtx.stroke();

    drawArchitecturalBorder(aCtx, size, 0.24, 0.14, false);
    drawArchitecturalBorder(bCtx, size, 0.5, 0.45, true);
  } else if (theme === 'gold') {
    aCtx.fillStyle = '#f5e4b0';
    aCtx.fillRect(0, 0, size, size);
    rCtx.fillStyle = '#565656';
    rCtx.fillRect(0, 0, size, size);
    bCtx.fillStyle = '#808080';
    bCtx.fillRect(0, 0, size, size);

    // Fine brushed architectural bronze / gold grain
    for (let y = 0; y < size; y++) {
      const alpha = 0.04 + rnd() * 0.09;
      const shade = rnd() > 0.45 ? 255 : 198;
      aCtx.fillStyle = `rgba(${shade},${Math.round(shade * 0.92)},${Math.round(shade * 0.72)},${alpha})`;
      aCtx.fillRect(0, y, size, 1);

      const rv = 64 + Math.floor(rnd() * 68);
      rCtx.fillStyle = `rgba(${rv},${rv},${rv},0.28)`;
      rCtx.fillRect(0, y, size, 1);

      const bv = 114 + Math.floor(rnd() * 28);
      bCtx.fillStyle = `rgba(${bv},${bv},${bv},0.3)`;
      bCtx.fillRect(0, y, size, 1);
    }
    drawArchitecturalBorder(aCtx, size, 0.4, 0.22, false);
    drawArchitecturalBorder(bCtx, size, 0.65, 0.5, true);
  } else if (theme === 'glass') {
    aCtx.fillStyle = '#eafaff';
    aCtx.fillRect(0, 0, size, size);
    rCtx.fillStyle = '#3c3c3c';
    rCtx.fillRect(0, 0, size, size);
    bCtx.fillStyle = '#808080';
    bCtx.fillRect(0, 0, size, size);

    for (let i = 0; i < 900; i++) {
      const x = rnd() * size;
      const y = rnd() * size;
      const r = 3 + rnd() * 11;
      const grad = aCtx.createRadialGradient(x, y, 0, x, y, r);
      grad.addColorStop(0, 'rgba(255,255,255,0.12)');
      grad.addColorStop(1, 'rgba(200,240,255,0)');
      aCtx.fillStyle = grad;
      aCtx.fillRect(x - r, y - r, r * 2, r * 2);

      const rv = 28 + Math.floor(rnd() * 58);
      rCtx.fillStyle = `rgba(${rv},${rv},${rv},0.2)`;
      rCtx.fillRect(x, y, r * 0.4, r * 0.4);
    }
    drawArchitecturalBorder(aCtx, size, 0.6, 0.1, false);
    drawArchitecturalBorder(bCtx, size, 0.45, 0.3, true);
  } else {
    // obsidian / carved basalt
    aCtx.fillStyle = '#2d2842';
    aCtx.fillRect(0, 0, size, size);
    rCtx.fillStyle = '#525252';
    rCtx.fillRect(0, 0, size, size);
    bCtx.fillStyle = '#7e7e7e';
    bCtx.fillRect(0, 0, size, size);

    emissiveC = document.createElement('canvas');
    emissiveC.width = size;
    emissiveC.height = size;
    const eCtx = emissiveC.getContext('2d')!;
    eCtx.fillStyle = '#000000';
    eCtx.fillRect(0, 0, size, size);

    for (let i = 0; i < 2400; i++) {
      const x = rnd() * size;
      const y = rnd() * size;
      const s = 1 + rnd() * 2;
      aCtx.fillStyle = rnd() > 0.5 ? 'rgba(95,84,138,0.11)' : 'rgba(10,8,20,0.18)';
      aCtx.fillRect(x, y, s, s);
      const bv = 104 + Math.floor(rnd() * 44);
      bCtx.fillStyle = `rgba(${bv},${bv},${bv},0.26)`;
      bCtx.fillRect(x, y, s, s);
    }

    eCtx.strokeStyle = '#c880ff';
    eCtx.lineWidth = 8;
    eCtx.strokeRect(18, 18, size - 36, size - 36);
    eCtx.strokeStyle = '#58f2ff';
    eCtx.lineWidth = 3;
    eCtx.strokeRect(32, 32, size - 64, size - 64);

    drawArchitecturalBorder(aCtx, size, 0.25, 0.35, false);
    drawArchitecturalBorder(bCtx, size, 0.72, 0.62, true);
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
