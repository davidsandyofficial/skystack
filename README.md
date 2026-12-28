# SkyStack

A mobile-first 3D isometric stacking browser game & installable PWA built with **Three.js (WebGL2)**, **TypeScript**, **Vite**, and procedural **Web Audio API** synthesis.

## Live Demo
- **GitHub Pages:** https://davidsandyofficial.github.io/skystack/

## Features
- **Classic Isometric 3D Slicing** on alternating X/Z axes with spinning tumbling physics debris.
- **Perfect Streak Recovery & Fever Overdrive:** `3+` consecutive `PERFECT` drops expand the slab back toward full size; `5+` ignites **FEVER MODE** (2× score multiplier, iridescent glow, FOV pull-back, rising synth shimmer, and a **1-miss shield**).
- **5 Living Atmospheric Biomes:** Dawn Horizon → Golden Clouds → Twilight Canyon → Midnight Aurora → Starlight Orbit.
- **Milestones & Personal Best Ghost Marker:** Every 10 floors triggers a ring burst & floating height marker; a glowing translucent `PB` frame floats at your all-time high floor.
- **Procedural Pentatonic Web Audio:** Ascending Marimba/Rhodes-like harmonic synth, stereo panning, procedural convolution reverb bus, ceramic/wood click transient, and mute toggle (zero external MP3s).
- **Daily Tower Challenge:** Deterministic UTC date-seeded speed and wind-shift curve.
- **4 Unlockable PBR Themes:** Ceramic, Brushed Gold, Frosted Glass, and Obsidian Glow saved in `localStorage`.
- **Dual Packaging:** Installable PWA (`manifest.webmanifest`, `sw.js`, 4 PNG icons) + WordPress-safe `?embed=1` iframe mode (`.sml-stack-*` scoped CSS) + flat production `.htaccess`.

## Local Development

```bash
npm install
npm run dev
```

## Build

```bash
npm run build
```

Type-checks with `tsc --noEmit` and outputs a self-contained static bundle in `dist/` with `base: './'`, compatible with both GitHub Pages subpaths and flat WPX hosting.

## GitHub Pages Deployment

Push to `main`. The included `.github/workflows/deploy.yml` builds and publishes `dist/` automatically via `actions/deploy-pages@v4` (enable **Settings → Pages → Source: GitHub Actions** once in the repo).
