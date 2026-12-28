import * as THREE from 'three';
import { createBeveledSlabGeometry } from './slabGeometry';

export const WATER_Y = -2.35;

/** Deterministic PRNG for organic asymmetry & reproducible natural placement */
function createRng(seedInit: number): () => number {
  let s = seedInit % 2147483647;
  if (s <= 0) s += 2147483646;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

/** Smooth 3D value-like hash for rock & foliage organic displacement */
function hash3(x: number, y: number, z: number): number {
  const n = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453;
  return n - Math.floor(n);
}

/**
 * Builds a tapered organic branch/trunk tube along a 3D CatmullRomCurve3.
 * Radius tapers smoothly from rStart to rEnd with subtle bark irregularity.
 */
function buildTaperedBranchGeometry(
  points: THREE.Vector3[],
  rStart: number,
  rEnd: number,
  tubularSegments = 10,
  radialSegments = 6
): THREE.BufferGeometry {
  const curve = new THREE.CatmullRomCurve3(points);
  const frames = curve.computeFrenetFrames(tubularSegments, false);
  const positions: number[] = [];
  const normals: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i <= tubularSegments; i++) {
    const t = i / tubularSegments;
    const p = curve.getPointAt(t);
    const N = frames.normals[i];
    const B = frames.binormals[i];
    // Natural flared root base + smooth taper
    const flare = t < 0.18 ? 1 + (0.18 - t) * 1.6 : 1;
    const baseR = THREE.MathUtils.lerp(rStart, rEnd, Math.pow(t, 0.85)) * flare;

    for (let j = 0; j <= radialSegments; j++) {
      const theta = (j / radialSegments) * Math.PI * 2;
      const cos = Math.cos(theta);
      const sin = Math.sin(theta);
      // Subtle organic bark fluting
      const flute = 1 + 0.08 * Math.sin(theta * 3 + t * 5.0);
      const r = baseR * flute;

      const nx = cos * N.x + sin * B.x;
      const ny = cos * N.y + sin * B.y;
      const nz = cos * N.z + sin * B.z;

      positions.push(p.x + r * nx, p.y + r * ny, p.z + r * nz);
      normals.push(nx, ny, nz);
    }
  }

  const stride = radialSegments + 1;
  for (let i = 0; i < tubularSegments; i++) {
    for (let j = 0; j < radialSegments; j++) {
      const a = i * stride + j;
      const b = (i + 1) * stride + j;
      const c = (i + 1) * stride + (j + 1);
      const d = i * stride + (j + 1);
      indices.push(a, b, d);
      indices.push(b, c, d);
    }
  }

  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geom.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geom.setIndex(indices);
  geom.computeVertexNormals();
  return geom;
}

/**
 * Builds an irregular, flattened, windswept organic foliage bough pad (NOT a sphere or cone!).
 * Uses a multi-lobe ruffled canopy silhouette with sunlit upper vertex colors & shaded undersides.
 */
function buildFoliageBoughGeometry(
  rx: number,
  ry: number,
  rz: number,
  seed: number,
  topColor: THREE.Color,
  bottomColor: THREE.Color
): THREE.BufferGeometry {
  // Start with a subdivided octahedron-like mesh and sculpt into a windswept ruffled leaf pad
  const base = new THREE.IcosahedronGeometry(1, 2);
  const pos = base.attributes.position;
  const colors = new Float32Array(pos.count * 3);
  const tmpC = new THREE.Color();

  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i);
    let y = pos.getY(i);
    let z = pos.getZ(i);

    const ang = Math.atan2(z, x);
    // Multi-lobe scalloped silhouette + windswept asymmetry
    const lobe =
      1.0 +
      0.24 * Math.sin(ang * 3.0 + seed * 1.7) +
      0.16 * Math.cos(ang * 5.0 - seed * 2.3) +
      0.1 * Math.sin(y * 6.0 + ang * 2.0 + seed);

    // Flatten underside slightly like real wind-pruned Mediterranean/Japanese canopy pads
    const yShape = y < 0 ? y * 0.58 : Math.pow(y, 0.85) * 1.05;
    // Slight wind shear toward +X/+Z
    const windShear = Math.max(0, y) * 0.22;

    const n = (hash3(x * 3.1 + seed, y * 3.1, z * 3.1 - seed) - 0.5) * 0.24;
    x = (x * lobe + windShear + n) * rx;
    y = (yShape + n * 0.45) * ry;
    z = (z * lobe + n) * rz;

    pos.setXYZ(i, x, y, z);

    // Vertex color gradient: warm sunlit crown tips, deep cool shaded underside
    const shadeT = THREE.MathUtils.clamp(y / Math.max(0.01, ry) * 0.6 + 0.5 + n * 0.4, 0, 1);
    tmpC.copy(bottomColor).lerp(topColor, shadeT);
    colors[i * 3] = tmpC.r;
    colors[i * 3 + 1] = tmpC.g;
    colors[i * 3 + 2] = tmpC.b;
  }

  base.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  const nonIndexed = base.toNonIndexed();
  base.dispose();
  nonIndexed.computeVertexNormals();
  return nonIndexed;
}

/**
 * Builds a stratified, weathered coastal rock/islet mesh with flat rock ledges,
 * wet darkened base near waterline, and subtle sunlit mossy/sandstone upper planes.
 */
function buildCoastalRockGeometry(
  rx: number,
  ry: number,
  rz: number,
  seed: number,
  baseCol: THREE.Color,
  topCol: THREE.Color,
  mossCol: THREE.Color
): THREE.BufferGeometry {
  const base = new THREE.IcosahedronGeometry(1, 2);
  const pos = base.attributes.position;
  const colors = new Float32Array(pos.count * 3);
  const tmpC = new THREE.Color();

  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i);
    let y = pos.getY(i);
    let z = pos.getZ(i);

    const ang = Math.atan2(z, x);
    // Natural rocky crags and horizontal strata shelves
    const ridge = 1 + 0.18 * Math.sin(ang * 3 + seed) + 0.12 * Math.cos(ang * 5 - seed * 1.4);
    const strata = Math.sin(y * 7.5 + seed) * 0.06;
    const jitter = (hash3(x * 2.7 + seed, y * 2.7, z * 2.7) - 0.5) * 0.18;

    // Flatten top slightly so trees & shrubs sit naturally on terraced rock
    const yFlat = y > 0.35 ? 0.35 + (y - 0.35) * 0.42 : y;
    x = (x * ridge + strata + jitter) * rx;
    y = (yFlat + jitter * 0.3) * ry;
    z = (z * ridge - strata + jitter) * rz;

    pos.setXYZ(i, x, y, z);

    const hNorm = THREE.MathUtils.clamp((y / Math.max(0.01, ry) + 0.6) / 1.15, 0, 1);
    tmpC.copy(baseCol).lerp(topCol, hNorm);
    if (hNorm > 0.72) {
      tmpC.lerp(mossCol, (hNorm - 0.72) * 1.6);
    }
    colors[i * 3] = tmpC.r;
    colors[i * 3 + 1] = tmpC.g;
    colors[i * 3 + 2] = tmpC.b;
  }

  base.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  const nonIndexed = base.toNonIndexed();
  base.dispose();
  nonIndexed.computeVertexNormals();
  return nonIndexed;
}

/** Builds a curved tapered coastal reed / sedge blade tuft */
function buildReedTuftGeometry(bladeCount: number, seed: number): THREE.BufferGeometry {
  const rng = createRng(Math.floor(seed * 997) + 17);
  const positions: number[] = [];
  const colors: number[] = [];
  const indices: number[] = [];
  let vOffset = 0;

  const baseC = new THREE.Color('#35523b');
  const tipC = new THREE.Color('#8cb06c');
  const tmpC = new THREE.Color();

  for (let b = 0; b < bladeCount; b++) {
    const ang = rng() * Math.PI * 2;
    const rad = rng() * 0.24;
    const ox = Math.cos(ang) * rad;
    const oz = Math.sin(ang) * rad;
    const h = 0.42 + rng() * 0.44;
    const lean = 0.16 + rng() * 0.28;
    const leanAng = ang + (rng() - 0.5) * 0.9;
    const width = 0.036 + rng() * 0.022;
    const segs = 4;

    const perpX = -Math.sin(leanAng) * width;
    const perpZ = Math.cos(leanAng) * width;

    for (let s = 0; s <= segs; s++) {
      const t = s / segs;
      const wScale = 1 - t * 0.92;
      const bend = t * t * lean;
      const cx = ox + Math.cos(leanAng) * bend;
      const cy = t * h;
      const cz = oz + Math.sin(leanAng) * bend;

      tmpC.copy(baseC).lerp(tipC, t);
      positions.push(cx - perpX * wScale, cy, cz - perpZ * wScale);
      colors.push(tmpC.r, tmpC.g, tmpC.b);
      positions.push(cx + perpX * wScale, cy, cz + perpZ * wScale);
      colors.push(tmpC.r, tmpC.g, tmpC.b);

      if (s < segs) {
        const i0 = vOffset + s * 2;
        indices.push(i0, i0 + 1, i0 + 2);
        indices.push(i0 + 1, i0 + 3, i0 + 2);
      }
    }
    vOffset += (segs + 1) * 2;
  }

  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geom.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geom.setIndex(indices);
  geom.computeVertexNormals();
  return geom;
}

const WATER_VERTEX_SHADER = /* glsl */ `
varying vec3 vWorldPos;
varying vec2 vUv;
uniform float uTime;

void main() {
  vUv = uv;
  vec4 wp = modelMatrix * vec4(position, 1.0);
  // Subtle gentle surface swell
  float swell =
    sin(wp.x * 0.42 + uTime * 1.15) * 0.022 +
    cos(wp.z * 0.36 - uTime * 0.92) * 0.020 +
    sin((wp.x + wp.z) * 0.72 + uTime * 1.65) * 0.010;
  wp.y += swell;
  vWorldPos = wp.xyz;
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`;

const WATER_FRAGMENT_SHADER = /* glsl */ `
uniform float uTime;
uniform vec3 uSkyHorizon;
uniform vec3 uSkyMid;
uniform vec3 uSunColor;
uniform vec3 uSunDir;
uniform vec3 uFogColor;
uniform float uFogDensity;

varying vec3 vWorldPos;
varying vec2 vUv;

float hash(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
}

float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x),
    mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x),
    u.y
  );
}

float fbm(vec2 p) {
  float v = 0.0;
  float a = 0.5;
  for (int i = 0; i < 3; i++) {
    v += a * noise(p);
    p = p * 2.05 + vec2(17.3, 9.1);
    a *= 0.5;
  }
  return v;
}

void main() {
  vec2 p = vWorldPos.xz;

  // Multi-directional animated capillary & gravity wave normal perturbation
  vec2 uv1 = p * 0.52 + vec2(uTime * 0.16, uTime * 0.11);
  vec2 uv2 = p * 1.15 - vec2(uTime * 0.22, -uTime * 0.17);
  float n1 = fbm(uv1);
  float n2 = fbm(uv2);
  float n3 = noise(p * 2.8 + vec2(-uTime * 0.42, uTime * 0.34));
  float waveRidge = sin(p.x * 1.7 + p.y * 1.1 + uTime * 1.8 + n1 * 3.0) * 0.5;

  float nx = (n1 - 0.5) * 0.34 + (n2 - 0.5) * 0.24 + (n3 - 0.5) * 0.14 + waveRidge * 0.07;
  float nz = (n2 - 0.5) * 0.34 - (n1 - 0.5) * 0.24 + (n3 - 0.5) * 0.14 - waveRidge * 0.05;
  vec3 N = normalize(vec3(nx, 1.0, nz));

  vec3 V = normalize(cameraPosition - vWorldPos);
  vec3 L = normalize(uSunDir);

  // Distance to central stone pier & coastal islets for shallow turquoise depth + shore foam
  vec2 pierD = max(abs(p) - vec2(2.65, 2.65), 0.0);
  float dPier = length(pierD);
  float dIslet1 = length((p - vec2(-5.8, -3.4)) / vec2(2.5, 2.1)) - 0.85;
  float dIslet2 = length((p - vec2(4.4, -6.0)) / vec2(2.4, 2.0)) - 0.82;
  float dIslet3 = length((p - vec2(-6.0, 2.8)) / vec2(1.9, 1.6)) - 0.75;
  float dShore = min(min(dPier, dIslet1), min(dIslet2, dIslet3));

  // Shallow clear emerald-jade near pier & islets -> rich coastal cerulean-teal in open water
  float shallowMask = 1.0 - smoothstep(0.0, 3.6, dShore);
  vec3 shallowCol = mix(vec3(0.14, 0.45, 0.47), uSkyHorizon * 0.48, 0.20);
  vec3 deepCol = mix(vec3(0.07, 0.21, 0.34), uSkyMid * 0.40, 0.30);
  vec3 waterBody = mix(deepCol, shallowCol, shallowMask);

  // Crisp submerged caustics & gentle wave-facet shading
  float caustic = pow(smoothstep(0.48, 0.90, n2 * 0.55 + n3 * 0.45), 2.2);
  waterBody += uSunColor * caustic * shallowMask * 0.18;
  waterBody *= 0.92 + 0.14 * (n1 * 0.6 + n2 * 0.4);

  // Schlick Fresnel sky reflection
  float ndotv = max(dot(N, V), 0.0);
  float fresnel = 0.06 + 0.94 * pow(1.0 - ndotv, 3.8);
  vec3 reflCol = mix(uSkyMid, uSkyHorizon, clamp(0.32 + (1.0 - ndotv) * 0.68, 0.0, 1.0));
  vec3 col = mix(waterBody, reflCol, clamp(fresnel * 0.72, 0.10, 0.76));

  // Crisp sparkling sun specular glints on wave crests
  vec3 H = normalize(L + V);
  float specBroad = pow(max(dot(N, H), 0.0), 36.0);
  float specSharp = pow(max(dot(N, H), 0.0), 190.0);
  col += uSunColor * (specBroad * 0.26 + specSharp * 0.95);

  // Tight, organically broken shoreline foam & delicate surf line (no milky halos)
  float foamNoise = n2 * 0.6 + n3 * 0.4;
  float shoreEdge = (1.0 - smoothstep(0.0, 0.22 + foamNoise * 0.18, max(0.0, dShore))) * smoothstep(0.30, 0.72, foamNoise);
  float lapWave = sin(dShore * 11.5 - uTime * 2.4 + n1 * 6.5) * 0.5 + 0.5;
  float outerLap = (1.0 - smoothstep(0.18, 0.72, max(0.0, dShore))) * smoothstep(0.76, 0.96, lapWave) * smoothstep(0.35, 0.75, n3);
  float foam = clamp(shoreEdge * 0.55 + outerLap * 0.32, 0.0, 0.62);
  vec3 foamCol = mix(vec3(0.95, 0.97, 0.99), uSunColor, 0.28);
  col = mix(col, foamCol, foam);

  // Exponential distance fog matching Three.js FogExp2 so water blends seamlessly into horizon
  float dist = length(cameraPosition - vWorldPos);
  float fogFactor = 1.0 - exp(-pow(dist * uFogDensity, 2.0));
  col = mix(col, uFogColor, clamp(fogFactor, 0.0, 1.0));

  float waterAlpha = mix(0.95, 0.68, shallowMask * (1.0 - foam));
  gl_FragColor = vec4(col, waterAlpha);
}
`;

/** Soft radial feathered cloud texture so clouds look atmospheric, never faceted */
function createSoftCloudTexture(): THREE.CanvasTexture {
  const size = 256;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  ctx.clearRect(0, 0, size, size);

  const puffs = [
    { x: 0.5, y: 0.52, r: 0.34, a: 0.52 },
    { x: 0.33, y: 0.56, r: 0.27, a: 0.44 },
    { x: 0.68, y: 0.55, r: 0.26, a: 0.42 },
    { x: 0.44, y: 0.44, r: 0.25, a: 0.4 },
    { x: 0.6, y: 0.46, r: 0.23, a: 0.36 },
  ];
  for (const p of puffs) {
    const gx = p.x * size;
    const gy = p.y * size;
    const gr = p.r * size;
    const grad = ctx.createRadialGradient(gx, gy, gr * 0.08, gx, gy, gr);
    grad.addColorStop(0, `rgba(255,252,248,${p.a})`);
    grad.addColorStop(0.55, `rgba(255,248,242,${p.a * 0.45})`);
    grad.addColorStop(1, 'rgba(255,248,242,0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(gx, gy, gr, 0, Math.PI * 2);
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

interface CloudLayer {
  sprite: THREE.Sprite;
  baseY: number;
  angle: number;
  radius: number;
  speed: number;
  bobPhase: number;
}

interface SwayItem {
  mesh: THREE.Object3D;
  baseRotZ: number;
  baseRotX: number;
  phase: number;
  amp: number;
}

export class SkyStackEnvironment {
  public readonly root = new THREE.Group();
  private readonly waterMat: THREE.ShaderMaterial;
  private readonly cloudMat: THREE.SpriteMaterial;
  private readonly cloudTex: THREE.CanvasTexture;
  private readonly clouds: CloudLayer[] = [];
  private readonly swayItems: SwayItem[] = [];
  private readonly lanternMats: THREE.MeshStandardMaterial[] = [];
  private readonly geometries: THREE.BufferGeometry[] = [];
  private readonly materials: THREE.Material[] = [];

  constructor() {
    this.root.name = 'skystack-environment';

    // 1. Reflective Coastal Water Plane
    const waterGeom = new THREE.PlaneGeometry(180, 180, 48, 48);
    waterGeom.rotateX(-Math.PI / 2);
    this.geometries.push(waterGeom);

    this.waterMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: {
        uTime: { value: 0 },
        uSkyHorizon: { value: new THREE.Color('#e09a78') },
        uSkyMid: { value: new THREE.Color('#6b74a8') },
        uSunColor: { value: new THREE.Color('#ffe0b5') },
        uSunDir: { value: new THREE.Vector3(0.68, 0.42, 0.2).normalize() },
        uFogColor: { value: new THREE.Color('#c99286') },
        uFogDensity: { value: 0.0068 },
      },
      vertexShader: WATER_VERTEX_SHADER,
      fragmentShader: WATER_FRAGMENT_SHADER,
    });
    this.materials.push(this.waterMat);

    const waterMesh = new THREE.Mesh(waterGeom, this.waterMat);
    waterMesh.position.y = WATER_Y;
    waterMesh.receiveShadow = false;
    waterMesh.renderOrder = 1;
    this.root.add(waterMesh);

    // Subtle shallow seabed shelf right beneath the pier so koi & shallow depth feel grounded
    const seabedGeom = new THREE.CircleGeometry(9.5, 24);
    seabedGeom.rotateX(-Math.PI / 2);
    const seabedMat = new THREE.MeshStandardMaterial({
      color: '#2c4a48',
      roughness: 0.95,
      metalness: 0,
    });
    this.geometries.push(seabedGeom);
    this.materials.push(seabedMat);
    const seabed = new THREE.Mesh(seabedGeom, seabedMat);
    seabed.position.y = WATER_Y - 0.55;
    this.root.add(seabed);

    // 2. Crafted Architectural Stone Pier & Stepped Foundation Plinth
    this.buildArchitecturalPier();

    // 3. Asymmetric Coastal Islets, Weathered Rocks & Distant Headlands
    this.buildCoastalIsletsAndVegetation();

    // 4. Soft Layered Atmospheric Wispy Clouds
    this.cloudTex = createSoftCloudTexture();
    this.cloudMat = new THREE.SpriteMaterial({
      map: this.cloudTex,
      color: '#fff6ee',
      transparent: true,
      opacity: 0.32,
      depthWrite: false,
      fog: true,
    });
    this.materials.push(this.cloudMat);
    this.buildSoftClouds();
  }

  private buildArchitecturalPier(): void {
    const pier = new THREE.Group();
    const bevGeom = createBeveledSlabGeometry(0.025, 0.08, 0.025);
    this.geometries.push(bevGeom);

    const warmStone = new THREE.MeshStandardMaterial({
      color: '#d2bea8',
      roughness: 0.84,
      metalness: 0.04,
      vertexColors: true,
    });
    const warmStoneSolid = new THREE.MeshStandardMaterial({
      color: '#cbb69e',
      roughness: 0.85,
      metalness: 0.04,
    });
    this.materials.push(warmStoneSolid);
    const darkAshlar = new THREE.MeshStandardMaterial({
      color: '#8f7d6e',
      roughness: 0.9,
      metalness: 0.04,
      vertexColors: true,
    });
    const wetBaseStone = new THREE.MeshStandardMaterial({
      color: '#5a5955',
      roughness: 0.72,
      metalness: 0.06,
      vertexColors: true,
    });
    const timberMat = new THREE.MeshStandardMaterial({
      color: '#594030',
      roughness: 0.92,
      metalness: 0.02,
    });
    const archRecessMat = new THREE.MeshStandardMaterial({
      color: '#463b36',
      roughness: 0.95,
      metalness: 0.02,
    });
    const lanternMat = new THREE.MeshStandardMaterial({
      color: '#fff0c4',
      emissive: new THREE.Color('#ffaa44'),
      emissiveIntensity: 1.4,
      roughness: 0.3,
    });
    this.lanternMats.push(lanternMat);
    this.materials.push(warmStone, darkAshlar, wetBaseStone, timberMat, archRecessMat, lanternMat);

    // Upper cornice collar directly beneath slab 0 (y = -0.36..-0.54)
    const cornice = new THREE.Mesh(bevGeom, warmStone);
    cornice.scale.set(3.66, 0.22, 3.66);
    cornice.position.y = -0.45;
    cornice.castShadow = true;
    cornice.receiveShadow = true;
    pier.add(cornice);

    // Main masonry shaft (y = -0.56..-1.56)
    const shaft = new THREE.Mesh(bevGeom, darkAshlar);
    shaft.scale.set(3.46, 1.04, 3.46);
    shaft.position.y = -1.06;
    shaft.castShadow = true;
    shaft.receiveShadow = true;
    pier.add(shaft);

    // Corner quoins / pilasters + recessed architectural arch bays on all 4 sides
    const pilasterGeom = new THREE.BoxGeometry(0.32, 1.02, 0.32);
    const nicheGeom = new THREE.BoxGeometry(0.68, 0.62, 0.08);
    this.geometries.push(pilasterGeom, nicheGeom);

    const corners = [
      [-1, -1], [1, -1], [1, 1], [-1, 1],
    ];
    for (const [sx, sz] of corners) {
      const pil = new THREE.Mesh(pilasterGeom, warmStoneSolid);
      pil.position.set(sx * 1.66, -1.06, sz * 1.66);
      pil.castShadow = true;
      pil.receiveShadow = true;
      pier.add(pil);
    }

    // Two recessed arch niches per side of the shaft
    for (const side of [0, 1, 2, 3]) {
      const ang = (side * Math.PI) / 2;
      for (const offset of [-0.66, 0.66]) {
        const niche = new THREE.Mesh(nicheGeom, archRecessMat);
        const dist = 1.72;
        niche.position.set(
          Math.sin(ang) * dist + Math.cos(ang) * offset,
          -1.08,
          Math.cos(ang) * dist - Math.sin(ang) * offset
        );
        niche.rotation.y = ang;
        pier.add(niche);
      }
    }

    // Stepped stone terrace / quay deck (y = -1.56..-2.06)
    const quay = new THREE.Mesh(bevGeom, warmStone);
    quay.scale.set(4.56, 0.52, 4.56);
    quay.position.y = -1.82;
    quay.castShadow = true;
    quay.receiveShadow = true;
    pier.add(quay);

    // Wide waterline & submerged stone apron (y = -2.06..-2.96)
    const apron = new THREE.Mesh(bevGeom, wetBaseStone);
    apron.scale.set(5.48, 0.92, 5.48);
    apron.position.y = -2.52;
    apron.receiveShadow = true;
    pier.add(apron);

    // Stone steps descending into the lagoon on the +X and +Z quay faces
    for (let s = 0; s < 3; s++) {
      const stepX = new THREE.Mesh(bevGeom, s === 2 ? wetBaseStone : warmStone);
      stepX.scale.set(0.46, 0.18, 1.55 - s * 0.1);
      stepX.position.set(2.42 + s * 0.34, -1.78 - s * 0.24, 0.2);
      stepX.receiveShadow = true;
      pier.add(stepX);

      const stepZ = new THREE.Mesh(bevGeom, s === 2 ? wetBaseStone : warmStone);
      stepZ.scale.set(1.55 - s * 0.1, 0.18, 0.46);
      stepZ.position.set(-0.15, -1.78 - s * 0.24, 2.42 + s * 0.34);
      stepZ.receiveShadow = true;
      pier.add(stepZ);
    }

    // Weathered mooring pilings & two warm coastal stone lanterns on quay corners
    const postGeom = new THREE.CylinderGeometry(0.09, 0.115, 0.95, 7);
    const lanternCapGeom = new THREE.ConeGeometry(0.2, 0.14, 4);
    const lanternGlassGeom = new THREE.BoxGeometry(0.16, 0.22, 0.16);
    this.geometries.push(postGeom, lanternCapGeom, lanternGlassGeom);

    const pilingCoords: Array<[number, number, number]> = [
      [2.65, -2.18, 2.55],
      [2.85, -2.26, -1.95],
      [-2.62, -2.22, 2.48],
      [-2.58, -2.24, -2.55],
    ];
    for (const [px, py, pz] of pilingCoords) {
      const piling = new THREE.Mesh(postGeom, timberMat);
      piling.position.set(px, py, pz);
      piling.rotation.set((px > 0 ? 0.04 : -0.05), 0.3, (pz > 0 ? -0.04 : 0.05));
      piling.castShadow = true;
      pier.add(piling);
    }

    // Corner stone lanterns on the quay deck
    const lanternCoords: Array<[number, number]> = [
      [2.0, 2.0],
      [-2.0, 2.0],
      [2.0, -2.0],
    ];
    for (const [lx, lz] of lanternCoords) {
      const basePost = new THREE.Mesh(bevGeom, darkAshlar);
      basePost.scale.set(0.24, 0.34, 0.24);
      basePost.position.set(lx, -1.42, lz);
      basePost.castShadow = true;
      pier.add(basePost);

      const glass = new THREE.Mesh(lanternGlassGeom, lanternMat);
      glass.position.set(lx, -1.14, lz);
      pier.add(glass);

      const cap = new THREE.Mesh(lanternCapGeom, darkAshlar);
      cap.position.set(lx, -0.98, lz);
      cap.rotation.y = Math.PI * 0.25;
      cap.castShadow = true;
      pier.add(cap);
    }

    this.root.add(pier);
  }

  private buildCoastalIsletsAndVegetation(): void {
    const rng = createRng(90210);
    const rockMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.92,
      metalness: 0.03,
      flatShading: true,
    });
    const barkMat = new THREE.MeshStandardMaterial({
      color: '#4e3b30',
      roughness: 0.94,
      metalness: 0.02,
      flatShading: true,
    });
    const foliageMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.86,
      metalness: 0.02,
      flatShading: true,
    });
    const reedMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.82,
      metalness: 0.0,
      side: THREE.DoubleSide,
    });
    this.materials.push(rockMat, barkMat, foliageMat, reedMat);

    const rockBase = new THREE.Color('#4d5355');
    const rockTop = new THREE.Color('#9e8e7b');
    const mossCol = new THREE.Color('#647c54');

    const addRock = (x: number, y: number, z: number, rx: number, ry: number, rz: number, seed: number) => {
      const g = buildCoastalRockGeometry(rx, ry, rz, seed, rockBase, rockTop, mossCol);
      this.geometries.push(g);
      const m = new THREE.Mesh(g, rockMat);
      m.position.set(x, y, z);
      m.rotation.y = rng() * Math.PI * 2;
      m.castShadow = true;
      m.receiveShadow = true;
      this.root.add(m);
    };

    // 1. Back-Left Coastal Islet (-5.8, -3.4) — frames left behind tower
    addRock(-5.8, WATER_Y + 0.15, -3.4, 2.35, 1.05, 1.95, 1.2);
    addRock(-4.5, WATER_Y - 0.05, -2.3, 1.1, 0.62, 0.95, 2.7);
    addRock(-6.9, WATER_Y - 0.1, -4.4, 1.35, 0.72, 1.15, 3.8);

    // 2. Back-Right Coastal Islet (4.4, -6.0) — frames right behind tower
    addRock(4.4, WATER_Y + 0.18, -6.0, 2.25, 1.1, 1.85, 5.1);
    addRock(3.1, WATER_Y - 0.06, -4.9, 1.05, 0.56, 0.92, 6.4);
    addRock(5.7, WATER_Y - 0.08, -6.8, 1.3, 0.75, 1.1, 7.2);

    // 3. Foreground-Left Low Rock Outcrop (-6.0, 2.8) — asymmetric shore balance
    addRock(-6.0, WATER_Y + 0.04, 2.8, 1.75, 0.72, 1.45, 9.3);
    addRock(-4.9, WATER_Y - 0.12, 3.5, 0.85, 0.45, 0.78, 10.6);

    // 4. Distant Low Coastal Sea-Stacks far on the flanks (clear sky/water behind title & score)
    const distantRocks: Array<[number, number, number, number, number, number, number]> = [
      [-22.0, WATER_Y + 0.55, -10.5, 3.8, 1.5, 3.1, 14.1],
      [15.5, WATER_Y + 0.5, -18.5, 3.6, 1.45, 2.9, 18.2],
    ];
    for (const [x, y, z, rx, ry, rz, s] of distantRocks) {
      addRock(x, y, z, rx, ry, rz, s);
    }

    // 5. Crafted Multi-Part Organic Trees (ZERO primitive spheres/cones/cylinders!)
    const buildGnarledTree = (
      x: number,
      y: number,
      z: number,
      scale: number,
      leanDir: number,
      topHex: string,
      botHex: string,
      seed: number
    ) => {
      const tree = new THREE.Group();
      tree.position.set(x, y, z);

      const lx = Math.cos(leanDir);
      const lz = Math.sin(leanDir);

      // Primary gnarled curved trunk
      const trunkPts = [
        new THREE.Vector3(0, -0.15, 0),
        new THREE.Vector3(lx * 0.22 * scale, 0.65 * scale, lz * 0.18 * scale),
        new THREE.Vector3(lx * 0.42 * scale, 1.38 * scale, lz * 0.34 * scale),
        new THREE.Vector3(lx * 0.62 * scale, 2.02 * scale, lz * 0.48 * scale),
      ];
      const trunkGeom = buildTaperedBranchGeometry(trunkPts, 0.22 * scale, 0.08 * scale, 10, 7);
      this.geometries.push(trunkGeom);
      const trunkMesh = new THREE.Mesh(trunkGeom, barkMat);
      trunkMesh.castShadow = true;
      trunkMesh.receiveShadow = true;
      tree.add(trunkMesh);

      const crownTop = new THREE.Color(topHex);
      const crownBot = new THREE.Color(botHex);

      // 3 asymmetric forked boughs with layered sculpted foliage pads
      const branches = [
        {
          start: trunkPts[2],
          mid: new THREE.Vector3(lx * 0.95 * scale - lz * 0.35 * scale, 1.85 * scale, lz * 0.85 * scale + lx * 0.35 * scale),
          end: new THREE.Vector3(lx * 1.35 * scale - lz * 0.55 * scale, 2.15 * scale, lz * 1.15 * scale + lx * 0.55 * scale),
          r0: 0.11 * scale,
          r1: 0.035 * scale,
          pad: [0.95 * scale, 0.34 * scale, 0.82 * scale] as [number, number, number],
        },
        {
          start: trunkPts[2].clone().lerp(trunkPts[1], 0.35),
          mid: new THREE.Vector3(-lx * 0.25 * scale + lz * 0.55 * scale, 1.55 * scale, -lz * 0.25 * scale - lx * 0.55 * scale),
          end: new THREE.Vector3(-lx * 0.48 * scale + lz * 0.92 * scale, 1.78 * scale, -lz * 0.48 * scale - lx * 0.92 * scale),
          r0: 0.10 * scale,
          r1: 0.03 * scale,
          pad: [0.85 * scale, 0.30 * scale, 0.72 * scale] as [number, number, number],
        },
        {
          start: trunkPts[3],
          mid: new THREE.Vector3(lx * 0.72 * scale + lz * 0.15 * scale, 2.38 * scale, lz * 0.58 * scale - lx * 0.15 * scale),
          end: new THREE.Vector3(lx * 0.86 * scale + lz * 0.24 * scale, 2.68 * scale, lz * 0.70 * scale - lx * 0.24 * scale),
          r0: 0.085 * scale,
          r1: 0.025 * scale,
          pad: [1.08 * scale, 0.38 * scale, 0.92 * scale] as [number, number, number],
        },
      ];

      branches.forEach((b, idx) => {
        const bGeom = buildTaperedBranchGeometry([b.start, b.mid, b.end], b.r0, b.r1, 7, 5);
        this.geometries.push(bGeom);
        const bMesh = new THREE.Mesh(bGeom, barkMat);
        bMesh.castShadow = true;
        tree.add(bMesh);

        // Three smaller, tightly layered asymmetric botanical foliage clusters per bough
        const clusterSpecs: Array<[number, number, number, number]> = [
          [0.0, 0.10, 0.0, 0.78],
          [0.38 * (idx % 2 === 0 ? 1 : -1), 0.24, -0.24, 0.58],
          [-0.32 * (idx % 2 === 0 ? 1 : -1), 0.18, 0.26, 0.52],
        ];
        clusterSpecs.forEach(([ox, oy, oz, padScale], k) => {
          const pGeom = buildFoliageBoughGeometry(
            b.pad[0] * padScale,
            b.pad[1] * padScale * 0.9,
            b.pad[2] * padScale,
            seed + idx * 3.1 + k * 5.7,
            crownTop,
            crownBot
          );
          this.geometries.push(pGeom);
          const pad = new THREE.Mesh(pGeom, foliageMat);
          pad.position.copy(b.end).add(new THREE.Vector3(ox * scale, oy * scale, oz * scale));
          pad.rotation.set(
            (rng() - 0.5) * 0.22,
            rng() * Math.PI * 2,
            (rng() - 0.5) * 0.22
          );
          pad.castShadow = true;
          pad.receiveShadow = true;
          tree.add(pad);
        });
      });

      this.root.add(tree);
      this.swayItems.push({
        mesh: tree,
        baseRotZ: tree.rotation.z,
        baseRotX: tree.rotation.x,
        phase: seed * 1.7,
        amp: 0.016,
      });
    };

    // Sculpted coastal cherry/blossom tree on Back-Left Islet
    buildGnarledTree(-5.9, WATER_Y + 0.72, -3.5, 1.08, 0.55, '#f7c5be', '#9e5c66', 11.3);
    // Companion sculpted coastal pine/olive beside it
    buildGnarledTree(-4.7, WATER_Y + 0.34, -2.5, 0.74, 0.9, '#88a86b', '#3a5741', 15.7);

    // Sculpted windswept olive/pine on Back-Right Islet
    buildGnarledTree(4.4, WATER_Y + 0.78, -6.0, 1.15, 2.45, '#91b370', '#38543f', 21.4);
    // Smaller blossom sapling on Back-Right rock terrace
    buildGnarledTree(5.5, WATER_Y + 0.42, -6.7, 0.78, 2.0, '#f8d2c6', '#a86970', 25.2);

    // Low windswept coastal olive on Foreground-Left shelf
    buildGnarledTree(-6.0, WATER_Y + 0.44, 2.7, 0.82, -0.35, '#84a668', '#354f3d', 31.8);

    // 6. Coastal Reed / Sedge Tufts around rocky shorelines
    const reedSpots: Array<[number, number, number, number]> = [
      [-4.2, WATER_Y + 0.1, -2.1, 1.1],
      [-5.3, WATER_Y + 0.25, -2.7, 1.4],
      [3.3, WATER_Y + 0.12, -4.6, 2.3],
      [4.9, WATER_Y + 0.28, -5.2, 3.1],
      [-5.2, WATER_Y + 0.08, 3.2, 4.2],
      [-6.5, WATER_Y + 0.2, 2.3, 5.4],
    ];
    for (const [rx, ry, rz, s] of reedSpots) {
      const rg = buildReedTuftGeometry(14, s);
      this.geometries.push(rg);
      const rm = new THREE.Mesh(rg, reedMat);
      rm.position.set(rx, ry, rz);
      this.root.add(rm);
      this.swayItems.push({
        mesh: rm,
        baseRotZ: 0,
        baseRotX: 0,
        phase: s * 2.1,
        amp: 0.045,
      });
    }
  }

  private buildSoftClouds(): void {
    const rng = createRng(7711);
    for (let i = 0; i < 14; i++) {
      const sprite = new THREE.Sprite(this.cloudMat);
      const w = 7.5 + rng() * 6.5;
      const h = w * (0.32 + rng() * 0.12);
      sprite.scale.set(w, h, 1);

      const angle = (i / 14) * Math.PI * 2 + (rng() - 0.5) * 0.3;
      const radius = 22 + (i % 4) * 5.5;
      const baseY = 3.5 + (i % 5) * 3.8;
      sprite.position.set(Math.cos(angle) * radius, baseY, Math.sin(angle) * radius);
      this.root.add(sprite);

      this.clouds.push({
        sprite,
        baseY,
        angle,
        radius,
        speed: 0.008 + (i % 3) * 0.005,
        bobPhase: i * 1.4,
      });
    }
  }

  public update(
    time: number,
    dt: number,
    camY: number,
    skyHorizon: THREE.Color,
    skyMid: THREE.Color,
    sunColor: THREE.Color,
    fogColor: THREE.Color,
    fogDensity: number,
    reducedMotion: boolean
  ): void {
    this.waterMat.uniforms.uTime.value = reducedMotion ? 0 : time;
    this.waterMat.uniforms.uSkyHorizon.value.copy(skyHorizon);
    this.waterMat.uniforms.uSkyMid.value.copy(skyMid);
    this.waterMat.uniforms.uSunColor.value.copy(sunColor);
    this.waterMat.uniforms.uFogColor.value.copy(fogColor);
    this.waterMat.uniforms.uFogDensity.value = fogDensity;

    // Gentle breeze sway on coastal trees & reeds
    if (!reducedMotion) {
      for (const item of this.swayItems) {
        item.mesh.rotation.z = item.baseRotZ + Math.sin(time * 1.35 + item.phase) * item.amp;
        item.mesh.rotation.x = item.baseRotX + Math.cos(time * 1.05 + item.phase * 1.3) * item.amp * 0.65;
      }
    }

    // Subtle warm lantern flicker
    const flicker = 1.35 + Math.sin(time * 5.2) * 0.1 + Math.sin(time * 11.7) * 0.05;
    for (const lm of this.lanternMats) {
      lm.emissiveIntensity = flicker;
    }

    // Soft atmospheric clouds drift gently at upper sky altitudes relative to tower height
    this.cloudMat.color.copy(skyHorizon).lerp(sunColor, 0.55);
    const cloudLift = Math.max(0, camY - 4.0) * 0.72;
    for (const c of this.clouds) {
      if (!reducedMotion) {
        c.angle += c.speed * dt;
      }
      c.sprite.position.set(
        Math.cos(c.angle) * c.radius,
        c.baseY + cloudLift + Math.sin(time * 0.32 + c.bobPhase) * 0.35,
        Math.sin(c.angle) * c.radius
      );
    }
  }

  public dispose(): void {
    for (const g of this.geometries) g.dispose();
    for (const m of this.materials) m.dispose();
    this.cloudTex.dispose();
  }
}
