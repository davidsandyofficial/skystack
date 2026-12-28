import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { LineSegments2 } from 'three/examples/jsm/lines/LineSegments2.js';
import { LineSegmentsGeometry } from 'three/examples/jsm/lines/LineSegmentsGeometry.js';
import { LineMaterial } from 'three/examples/jsm/lines/LineMaterial.js';
import { SkyStackAudio } from './audio';
import { SkyDome } from './skyDome';
import { createBeveledSlabGeometry } from './slabGeometry';
import { SkyStackEnvironment } from './environment';
import { SkyStackWildlife } from './wildlife';
import {
  BIOMES,
  SETTINGS,
  type GameMode,
  type GameState,
  type ThemeId,
  getDailyCurveParams,
  getThemeConfig,
  getUtcDateKey,
} from './settings';
import { getThemeTextures } from './textures';

export interface HudSnapshot {
  state: GameState;
  mode: GameMode;
  score: number;
  floors: number;
  streak: number;
  maxStreak: number;
  fever: boolean;
  shielded: boolean;
  biomeName: string;
  biomeAccent: string;
}

export interface CalloutEvent {
  text: string;
  kind: 'perfect' | 'grow' | 'fever' | 'milestone' | 'shield' | 'pb';
}

export interface GameEngineCallbacks {
  onHudUpdate: (hud: HudSnapshot) => void;
  onCallout: (event: CalloutEvent) => void;
  onGameOver: (result: { score: number; floors: number; maxStreak: number; mode: GameMode }) => void;
  onFlash: (color: string, intensity: number) => void;
  onContextLost: (lost: boolean) => void;
}

interface SlabEntry {
  mesh: THREE.Mesh;
  x: number;
  z: number;
  w: number;
  d: number;
  y: number;
  floor: number;
}

interface DebrisPiece {
  mesh: THREE.Mesh;
  vx: number;
  vy: number;
  vz: number;
  rx: number;
  ry: number;
  rz: number;
  life: number;
  maxLife: number;
}

interface ShockRing {
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  age: number;
  duration: number;
  startScaleX: number;
  startScaleZ: number;
  expand: number;
}

interface Particle {
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
}

interface MilestoneMarker {
  group: THREE.Group;
  texture: THREE.CanvasTexture;
  mat: THREE.SpriteMaterial;
  age: number;
}

declare global {
  interface Window {
    __GAME_TEST_HOOKS__?: {
      getState: () => HudSnapshot;
      start: (mode?: GameMode) => void;
      drop: () => void;
      step: (dt: number) => void;
      setReducedMotion: (v: boolean) => void;
      getActiveSlabInfo: () => { axis: 'x' | 'z'; pos: number; target: number; w: number; d: number } | null;
      getSlabCount: () => number;
    };
  }
}

export class SkyStackEngine {
  private readonly canvas: HTMLCanvasElement;
  private readonly callbacks: GameEngineCallbacks;
  public readonly audio: SkyStackAudio;

  private renderer!: THREE.WebGLRenderer;
  private composer!: EffectComposer;
  private bloomPass!: UnrealBloomPass;
  private scene!: THREE.Scene;
  private camera!: THREE.PerspectiveCamera;
  private pmrem!: THREE.PMREMGenerator;
  private envRT: THREE.WebGLRenderTarget | null = null;
  private skyDome!: SkyDome;
  private environment!: SkyStackEnvironment;
  private wildlife!: SkyStackWildlife;

  private hemiLight!: THREE.HemisphereLight;
  private keyLight!: THREE.DirectionalLight;
  private fillLight!: THREE.DirectionalLight;
  private rimLight!: THREE.DirectionalLight;
  private feverLight!: THREE.PointLight;
  private fog!: THREE.FogExp2;

  // Shared beveled architectural slab geometry
  private readonly boxGeom = createBeveledSlabGeometry(0.022, 0.075, 0.022);
  private readonly edgeLineGeom = new LineSegmentsGeometry();
  private placedEdgeMat!: LineMaterial;
  private activeEdgeMat!: LineMaterial;
  private landingRimMat!: LineMaterial;
  private landingRim: LineSegments2 | null = null;
  private readonly ringGeom = new THREE.PlaneGeometry(1, 1);
  private readonly particleGeom = new THREE.BoxGeometry(0.14, 0.14, 0.14);

  // World groups
  private readonly towerGroup = new THREE.Group();
  private readonly fxGroup = new THREE.Group();
  private pbMarkerGroup: THREE.Group | null = null;
  private pbMarkerTexture: THREE.CanvasTexture | null = null;

  // Active state
  private state: GameState = 'TITLE';
  private mode: GameMode = 'classic';
  private themeId: ThemeId = 'ceramic';
  private reducedMotion = false;
  private bestFloors = 0;
  private hasPassedPbThisRun = false;

  private slabs: SlabEntry[] = [];
  private activeMesh: THREE.Mesh | null = null;
  private activeAxis: 'x' | 'z' = 'x';
  private activePos = 0;
  private activeDir = 1;
  private activeW: number = SETTINGS.BASE_SIZE;
  private activeD: number = SETTINGS.BASE_SIZE;
  private activeX = 0;
  private activeZ = 0;
  private activeY = 0;
  private swingPhase = 0;

  private floor = 0;
  private score = 0;
  private streak = 0;
  private maxStreak = 0;
  private feverActive = false;
  private shieldActive = false;
  private feverVisual = 0;

  // Juice state
  private hitstopTimer = 0;
  private settleTimer = 0;
  private settleSlab: THREE.Mesh | null = null;
  private trauma = 0;
  private camTargetY = 3.2;
  private camCurrentY = 3.2;
  private camOrbitAngle = Math.PI * 0.25;
  private elapsed = 0;
  private dailyParams = getDailyCurveParams(getUtcDateKey());

  // Pools / dynamic lists
  private debris: DebrisPiece[] = [];
  private rings: ShockRing[] = [];
  private particles: Particle[] = [];
  private milestoneMarkers: MilestoneMarker[] = [];

  // Reusable math scratch (zero per-frame allocations)
  private readonly tmpColorA = new THREE.Color();
  private readonly tmpColorB = new THREE.Color();
  private readonly tmpSkyTop = new THREE.Color();
  private readonly tmpSkyMid = new THREE.Color();
  private readonly tmpSkyHorizon = new THREE.Color();
  private readonly tmpSun = new THREE.Color();
  private readonly tmpFog = new THREE.Color();
  private readonly tmpAmbient = new THREE.Color();
  private readonly tmpKey = new THREE.Color();
  private readonly tmpRim = new THREE.Color();
  private readonly tmpLook = new THREE.Vector3();

  // Dynamic Resolution Scaling
  private drsScale = 1.0;
  private fpsSamples: number[] = [];
  private lastDrsCheck = 0;

  // Loop
  private rafId: number | null = null;
  private lastFrameTime = 0;
  private disposed = false;
  private width = 1;
  private height = 1;

  // Bound event listeners
  private readonly onResizeBound = () => this.resize();
  private readonly onContextLostBound = (e: Event) => {
    e.preventDefault();
    this.callbacks.onContextLost(true);
  };
  private readonly onContextRestoredBound = () => {
    this.callbacks.onContextLost(false);
    this.resize();
  };
  private readonly onVisibilityBound = () => {
    this.audio.handleVisibilityChange(document.hidden);
    if (!document.hidden) {
      this.lastFrameTime = performance.now();
    }
  };

  constructor(
    canvas: HTMLCanvasElement,
    callbacks: GameEngineCallbacks,
    initialOptions: { theme: ThemeId; muted: boolean; reducedMotion: boolean; bestFloors: number }
  ) {
    this.canvas = canvas;
    this.callbacks = callbacks;
    this.themeId = initialOptions.theme;
    this.reducedMotion = initialOptions.reducedMotion;
    this.bestFloors = initialOptions.bestFloors;
    this.audio = new SkyStackAudio(initialOptions.muted);

    this.initRenderer();
    this.initOutlines();
    this.initScene();
    this.resetWorld(false);
    this.resize();
    this.attachEvents();
    this.installTestHooks();

    this.lastFrameTime = performance.now();
    this.loop(this.lastFrameTime);
  }

  private initOutlines(): void {
    const edgeBox = new THREE.BoxGeometry(0.962, 0.88, 0.962);
    const edges = new THREE.EdgesGeometry(edgeBox);
    this.edgeLineGeom.fromEdgesGeometry(edges);
    edges.dispose();
    edgeBox.dispose();

    const res = new THREE.Vector2(1, 1);
    this.renderer.getDrawingBufferSize(res);
    this.placedEdgeMat = new LineMaterial({
      color: '#3e271f',
      linewidth: 1.0,
      transparent: true,
      opacity: 0.0,
      depthTest: true,
      worldUnits: false,
    });
    this.activeEdgeMat = new LineMaterial({
      color: '#fff8e8',
      linewidth: 2.4,
      transparent: true,
      opacity: 0.92,
      depthTest: true,
      worldUnits: false,
    });
    this.landingRimMat = new LineMaterial({
      color: '#fff5d1',
      linewidth: 3.6,
      transparent: true,
      opacity: 0.96,
      depthTest: true,
      depthWrite: false,
      worldUnits: false,
    });
    this.placedEdgeMat.resolution.copy(res);
    this.activeEdgeMat.resolution.copy(res);
    this.landingRimMat.resolution.copy(res);
    this.refreshOutlineColors();

    const rimGeom = new LineSegmentsGeometry();
    const y = 0.0;
    rimGeom.setPositions([
      -0.5, y, -0.5,  0.5, y, -0.5,
       0.5, y, -0.5,  0.5, y,  0.5,
       0.5, y,  0.5, -0.5, y,  0.5,
      -0.5, y,  0.5, -0.5, y, -0.5,
    ]);
    this.landingRim = new LineSegments2(rimGeom, this.landingRimMat);
    this.landingRim.name = 'landing-rim';
    this.landingRim.renderOrder = 4;
    this.landingRim.scale.set(1.012, 1, 1.012);
    this.landingRim.frustumCulled = false;
  }

  private refreshOutlineColors(): void {
    if (!this.placedEdgeMat) return;
    if (this.themeId === 'obsidian') {
      this.placedEdgeMat.color.set('#d7c4ff');
      this.activeEdgeMat.color.set('#f4ecff');
      this.landingRimMat.color.set('#ffffff');
    } else if (this.themeId === 'glass') {
      this.placedEdgeMat.color.set('#16384a');
      this.activeEdgeMat.color.set('#f4feff');
      this.landingRimMat.color.set('#ffffff');
    } else if (this.themeId === 'gold') {
      this.placedEdgeMat.color.set('#4a2e0c');
      this.activeEdgeMat.color.set('#fff8dc');
      this.landingRimMat.color.set('#ffffff');
    } else {
      this.placedEdgeMat.color.set('#3a221c');
      this.activeEdgeMat.color.set('#fff7e4');
      this.landingRimMat.color.set('#ffffff');
    }
  }

  private attachOutline(mesh: THREE.Mesh, kind: 'placed' | 'active'): void {
    const existing = mesh.getObjectByName('slab-outline');
    if (existing) mesh.remove(existing);
    const line = new LineSegments2(this.edgeLineGeom, kind === 'active' ? this.activeEdgeMat : this.placedEdgeMat);
    line.name = 'slab-outline';
    line.visible = kind === 'active';
    line.renderOrder = 2;
    line.frustumCulled = false;
    mesh.add(line);
  }

  private setOutlineKind(mesh: THREE.Mesh, kind: 'placed' | 'active'): void {
    const line = mesh.getObjectByName('slab-outline') as LineSegments2 | undefined;
    if (!line) {
      this.attachOutline(mesh, kind);
      return;
    }
    line.material = kind === 'active' ? this.activeEdgeMat : this.placedEdgeMat;
    line.visible = kind === 'active';
  }

  private syncLandingRim(): void {
    if (!this.landingRim) return;
    const top = this.slabs[this.slabs.length - 1];
    if (!top || this.state === 'TITLE') {
      if (this.landingRim.parent) this.landingRim.parent.remove(this.landingRim);
      return;
    }
    if (this.landingRim.parent !== this.towerGroup) {
      if (this.landingRim.parent) this.landingRim.parent.remove(this.landingRim);
      this.towerGroup.add(this.landingRim);
    }
    // World-space placement so the tall foundation plinth cannot lift the rim off the surface.
    this.landingRim.position.set(top.x, top.y + 0.014, top.z);
    this.landingRim.scale.set(top.w * 0.968, 1, top.d * 0.968);
    this.landingRim.rotation.y = top.mesh.rotation.y;
  }

  private updateOutlineResolution(): void {
    if (!this.placedEdgeMat) return;
    const res = new THREE.Vector2();
    this.renderer.getDrawingBufferSize(res);
    this.placedEdgeMat.resolution.copy(res);
    this.activeEdgeMat.resolution.copy(res);
    this.landingRimMat.resolution.copy(res);
  }

  private initRenderer(): void {
    this.renderer = new THREE.WebGLRenderer({
      canvas: this.canvas,
      antialias: true,
      powerPreference: 'high-performance',
      alpha: false,
    });
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.02;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, SETTINGS.MAX_PIXEL_RATIO));

    this.scene = new THREE.Scene();
    this.fog = new THREE.FogExp2('#cc9c88', 0.0068);
    this.scene.fog = this.fog;

    this.camera = new THREE.PerspectiveCamera(SETTINGS.CAMERA_FOV, 1, 0.5, 220);

    // IBL via RoomEnvironment
    this.pmrem = new THREE.PMREMGenerator(this.renderer);
    this.envRT = this.pmrem.fromScene(new RoomEnvironment(), 0.04);
    this.scene.environment = this.envRT.texture;
    this.scene.environmentIntensity = 0.34;

    // Post-processing selective bloom for crisp PERFECT edges, Fever aura, milestones
    const rt = new THREE.WebGLRenderTarget(Math.max(1, window.innerWidth), Math.max(1, window.innerHeight), {
      type: THREE.HalfFloatType,
      samples: 2,
    });
    this.composer = new EffectComposer(this.renderer, rt);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.bloomPass = new UnrealBloomPass(
      new THREE.Vector2(window.innerWidth, window.innerHeight),
      0.24, // subtle refined bloom
      0.38,
      0.92 // high threshold so normal slabs stay razor sharp
    );
    this.composer.addPass(this.bloomPass);
    this.composer.addPass(new OutputPass());
  }

  private initScene(): void {
    this.skyDome = new SkyDome();
    this.scene.add(this.skyDome.mesh);

    this.hemiLight = new THREE.HemisphereLight('#b2c7ea', '#3c4856', 0.56);
    this.scene.add(this.hemiLight);

    // Warm golden-hour key sun with crisp-yet-soft 2048 PCF shadows
    this.keyLight = new THREE.DirectionalLight('#fff2da', 2.55);
    this.keyLight.position.set(17, 19, 5);
    this.keyLight.castShadow = true;
    this.keyLight.shadow.mapSize.set(1024, 1024);
    this.keyLight.shadow.camera.near = 2;
    this.keyLight.shadow.camera.far = 75;
    const sc = 11.5;
    this.keyLight.shadow.camera.left = -sc;
    this.keyLight.shadow.camera.right = sc;
    this.keyLight.shadow.camera.top = sc;
    this.keyLight.shadow.camera.bottom = -sc;
    this.keyLight.shadow.bias = -0.00045;
    this.keyLight.shadow.normalBias = 0.022;
    this.scene.add(this.keyLight);
    this.scene.add(this.keyLight.target);

    // Cool atmospheric sky-bounce fill on shaded front-left faces
    this.fillLight = new THREE.DirectionalLight('#8ab8e8', 0.42);
    this.fillLight.position.set(-14, 8, 12);
    this.scene.add(this.fillLight);

    // Crisp opposite rim light separating slab silhouettes from sky & haze
    this.rimLight = new THREE.DirectionalLight('#a8d0ff', 0.46);
    this.rimLight.position.set(-14, 11, -12);
    this.scene.add(this.rimLight);

    this.feverLight = new THREE.PointLight('#ffd87a', 0, 14, 1.5);
    this.scene.add(this.feverLight);

    // Crafted architectural pier, organic vegetation, reflective coastal water & soft clouds
    this.environment = new SkyStackEnvironment();
    this.scene.add(this.environment.root);

    // Biomechanical soaring seabirds & shallow-water koi
    this.wildlife = new SkyStackWildlife();
    this.scene.add(this.wildlife.root);

    this.scene.add(this.towerGroup);
    this.scene.add(this.fxGroup);
  }

  private attachEvents(): void {
    window.addEventListener('resize', this.onResizeBound);
    this.canvas.addEventListener('webglcontextlost', this.onContextLostBound, false);
    this.canvas.addEventListener('webglcontextrestored', this.onContextRestoredBound, false);
    document.addEventListener('visibilitychange', this.onVisibilityBound);
  }

  private installTestHooks(): void {
    window.__GAME_TEST_HOOKS__ = {
      getState: () => this.getHudSnapshot(),
      start: (mode) => this.startGame(mode ?? this.mode),
      drop: () => this.dropSlab(),
      step: (dt) => this.update(Math.min(SETTINGS.MAX_DT, Math.max(0, dt))),
      setReducedMotion: (v) => this.setReducedMotion(v),
      getActiveSlabInfo: () => {
        if (!this.activeMesh || this.state !== 'PLAYING') return null;
        const top = this.slabs[this.slabs.length - 1];
        return {
          axis: this.activeAxis,
          pos: this.activeAxis === 'x' ? this.activeX : this.activeZ,
          target: this.activeAxis === 'x' ? top.x : top.z,
          w: this.activeW,
          d: this.activeD,
        };
      },
      getSlabCount: () => this.slabs.length,
    };
  }

  public setTheme(theme: ThemeId): void {
    this.themeId = theme;
    this.refreshOutlineColors();
    // Live-restyle visible slabs immediately so theme selection feels instant on Title screen
    for (const s of this.slabs) {
      this.applyMaterialToMesh(s.mesh, s.floor, false);
    }
    if (this.activeMesh) {
      this.applyMaterialToMesh(this.activeMesh, this.floor + 1, this.feverActive, true);
    }
  }

  public setMode(mode: GameMode): void {
    this.mode = mode;
    if (mode === 'daily') {
      this.dailyParams = getDailyCurveParams(getUtcDateKey());
    }
    this.emitHud();
  }

  public setBestFloors(bestFloors: number): void {
    this.bestFloors = bestFloors;
    this.rebuildPbMarker();
  }

  public setReducedMotion(value: boolean): void {
    this.reducedMotion = value;
  }

  public getHudSnapshot(): HudSnapshot {
    const biome = this.getActiveBiome(this.floor);
    return {
      state: this.state,
      mode: this.mode,
      score: this.score,
      floors: this.floor,
      streak: this.streak,
      maxStreak: this.maxStreak,
      fever: this.feverActive,
      shielded: this.shieldActive,
      biomeName: biome.name,
      biomeAccent: biome.accentColor,
    };
  }

  public startGame(mode: GameMode = this.mode): void {
    this.audio.unlock();
    this.mode = mode;
    if (mode === 'daily') {
      this.dailyParams = getDailyCurveParams(getUtcDateKey());
    }
    this.resetWorld(true);
    this.state = 'PLAYING';
    this.emitHud();
  }

  public togglePause(): void {
    if (this.state === 'PLAYING') {
      this.state = 'PAUSED';
      this.audio.setFeverActive(false);
      this.emitHud();
    } else if (this.state === 'PAUSED') {
      this.state = 'PLAYING';
      this.lastFrameTime = performance.now();
      this.audio.setFeverActive(this.feverActive, this.streak);
      this.emitHud();
    }
  }

  public returnToTitle(): void {
    this.state = 'TITLE';
    this.audio.setFeverActive(false);
    this.resetWorld(false);
    this.emitHud();
  }

  private clearDynamicObjects(): void {
    for (const s of this.slabs) {
      this.towerGroup.remove(s.mesh);
      (s.mesh.material as THREE.Material).dispose();
    }
    this.slabs = [];

    if (this.activeMesh) {
      this.towerGroup.remove(this.activeMesh);
      (this.activeMesh.material as THREE.Material).dispose();
      this.activeMesh = null;
    }

    for (const d of this.debris) {
      this.fxGroup.remove(d.mesh);
      (d.mesh.material as THREE.Material).dispose();
    }
    this.debris = [];

    for (const r of this.rings) {
      this.fxGroup.remove(r.mesh);
      r.mat.dispose();
    }
    this.rings = [];

    for (const p of this.particles) {
      this.fxGroup.remove(p.mesh);
      p.mat.dispose();
    }
    this.particles = [];

    for (const m of this.milestoneMarkers) {
      this.fxGroup.remove(m.group);
      m.texture.dispose();
      m.mat.dispose();
    }
    this.milestoneMarkers = [];
  }

  private resetWorld(spawnActive: boolean): void {
    this.clearDynamicObjects();

    this.floor = 0;
    this.score = 0;
    this.streak = 0;
    this.maxStreak = 0;
    this.feverActive = false;
    this.shieldActive = false;
    this.feverVisual = 0;
    this.hasPassedPbThisRun = false;
    this.hitstopTimer = 0;
    this.settleTimer = 0;
    this.settleSlab = null;
    this.trauma = 0;
    this.swingPhase = 0;
    this.activeAxis = 'x';
    this.activeW = SETTINGS.BASE_SIZE;
    this.activeD = SETTINGS.BASE_SIZE;
    this.activeX = 0;
    this.activeZ = 0;
    this.activeY = 0;

    // Crafted stone cap slab flush at y = 0 directly atop the architectural coastal pier
    const plinthH = 0.36;
    const plinthMesh = this.createSlabMesh(SETTINGS.BASE_SIZE, plinthH, SETTINGS.BASE_SIZE, 0, false);
    plinthMesh.position.set(0, -plinthH * 0.5, 0);
    plinthMesh.receiveShadow = true;
    plinthMesh.castShadow = true;
    this.towerGroup.add(plinthMesh);

    this.slabs.push({
      mesh: plinthMesh,
      x: 0,
      z: 0,
      w: SETTINGS.BASE_SIZE,
      d: SETTINGS.BASE_SIZE,
      y: 0,
      floor: 0,
    });

    this.camTargetY = 2.6;
    if (!spawnActive) {
      // Decorative starter mini-tower on Title screen for immediate visual richness
      const titleFloors = 4;
      for (let i = 1; i <= titleFloors; i++) {
        const y = i * SETTINGS.SLAB_HEIGHT;
        const w = SETTINGS.BASE_SIZE * (1 - i * 0.015);
        const d = SETTINGS.BASE_SIZE * (1 - i * 0.015);
        const m = this.createSlabMesh(w, SETTINGS.SLAB_HEIGHT, d, i, false);
        m.position.set(0, y - SETTINGS.SLAB_HEIGHT * 0.5, 0);
        this.towerGroup.add(m);
        this.slabs.push({ mesh: m, x: 0, z: 0, w, d, y, floor: i });
      }
      this.camTargetY = titleFloors * SETTINGS.SLAB_HEIGHT + 1.1;
      this.camCurrentY = this.camTargetY;
    } else {
      this.camCurrentY = 2.6;
      this.spawnNextSlab();
    }

    this.rebuildPbMarker();
  }

  private getSlabColor(floorNum: number): THREE.Color {
    const { a, b, t } = this.getBiomeBlend(floorNum);
    const hueA = a.slabHueStart + ((floorNum * 8.5) % Math.max(12, Math.abs(a.slabHueEnd - a.slabHueStart)));
    const hueB = b.slabHueStart + ((floorNum * 8.5) % Math.max(12, Math.abs(b.slabHueEnd - b.slabHueStart)));
    // Subtle deterministic natural stone/ceramic course micro-variation
    const micro = Math.sin(floorNum * 12.9898) * 43758.5453;
    const frac = micro - Math.floor(micro) - 0.5; // [-0.5, 0.5]
    const hue = (THREE.MathUtils.lerp(hueA, hueB, t) + frac * 5.2) % 360;
    const sat = THREE.MathUtils.clamp(THREE.MathUtils.lerp(a.slabSat, b.slabSat, t) * 1.1 + frac * 0.06, 0.25, 0.92);
    const light = THREE.MathUtils.clamp(THREE.MathUtils.lerp(a.slabLight, b.slabLight, t) * 0.8 + frac * 0.045, 0.28, 0.72);
    const col = new THREE.Color();
    col.setHSL(((hue % 360) + 360) % 360 / 360, sat, light);
    return col;
  }

  private applyMaterialToMesh(mesh: THREE.Mesh, floorNum: number, feverGlow: boolean, active = false): void {
    const theme = getThemeConfig(this.themeId);
    const tex = getThemeTextures(this.themeId);
    const color = this.getSlabColor(floorNum);

    if (this.themeId === 'gold') {
      color.lerp(new THREE.Color('#ffd978'), 0.48);
    } else if (this.themeId === 'glass') {
      color.lerp(new THREE.Color('#c2f0ff'), 0.42);
    } else if (this.themeId === 'obsidian') {
      color.multiplyScalar(0.32).lerp(new THREE.Color('#2d2547'), 0.55);
    }

    const oldMat = mesh.material as THREE.Material | undefined;
    if (active && this.themeId !== 'obsidian') {
      color.offsetHSL(0, 0.08, 0.06);
    } else if (active) {
      color.offsetHSL(0, 0.04, 0.08);
    }

    const mat = new THREE.MeshPhysicalMaterial({
      color,
      map: tex.map,
      roughnessMap: tex.roughnessMap,
      bumpMap: tex.bumpMap,
      bumpScale: 0.015,
      vertexColors: true,
      emissive: feverGlow ? new THREE.Color('#ffb947') : active ? new THREE.Color('#fff1c4') : new THREE.Color(theme.edgeGlow),
      emissiveMap: active ? null : tex.emissiveMap,
      emissiveIntensity: feverGlow ? 0.55 : active ? 0.08 : theme.emissiveStrength * (tex.emissiveMap ? 1.4 : 0.25),
      metalness: theme.metalness,
      roughness: THREE.MathUtils.clamp(theme.roughness + 0.1 + ((Math.sin(floorNum * 7.31) * 0.5) * 0.1), 0.15, 0.95),
      clearcoat: theme.clearcoat * 0.45,
      clearcoatRoughness: theme.clearcoatRoughness,
      transparent: theme.opacity < 1,
      opacity: theme.opacity,
    });
    mesh.material = mat;
    if (oldMat) oldMat.dispose();
  }

  private createSlabMesh(w: number, h: number, d: number, floorNum: number, feverGlow: boolean, active = false): THREE.Mesh {
    const mesh = new THREE.Mesh(this.boxGeom);
    mesh.scale.set(w, h, d);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    this.applyMaterialToMesh(mesh, floorNum, feverGlow, active);
    this.attachOutline(mesh, active ? 'active' : 'placed');
    return mesh;
  }

  private spawnNextSlab(): void {
    const top = this.slabs[this.slabs.length - 1];
    this.activeAxis = this.floor % 2 === 0 ? 'x' : 'z';
    this.activeW = top.w;
    this.activeD = top.d;
    this.activeY = top.y + SETTINGS.SLAB_HEIGHT;
    this.activeX = top.x;
    this.activeZ = top.z;
    this.activeDir = this.floor % 4 < 2 ? 1 : -1;
    this.activePos = -this.activeDir * SETTINGS.SWING_DISTANCE;
    this.swingPhase = 0;

    if (this.activeAxis === 'x') this.activeX = this.activePos;
    else this.activeZ = this.activePos;

    const mesh = this.createSlabMesh(this.activeW, SETTINGS.SLAB_HEIGHT, this.activeD, this.floor + 1, this.feverActive, true);
    mesh.position.set(this.activeX, this.activeY - SETTINGS.SLAB_HEIGHT * 0.5, this.activeZ);
    this.towerGroup.add(mesh);
    this.activeMesh = mesh;
  }

  private getCurrentSpeed(): number {
    let base = Math.min(SETTINGS.MAX_SPEED, SETTINGS.BASE_SPEED + this.floor * SETTINGS.SPEED_RAMP_PER_FLOOR);
    if (this.mode === 'daily') {
      base *= this.dailyParams.speedMul;
      base += Math.sin(this.floor * this.dailyParams.waveFreq) * SETTINGS.SPEED_WAVE_AMPLITUDE;
    } else {
      // Subtle organic ebb and flow every ~8 floors for rhythm excitement
      base += Math.sin(this.floor * 0.42) * 0.28;
    }
    return Math.max(2.6, Math.min(SETTINGS.MAX_SPEED + 0.8, base));
  }

  private getWindOffset(time: number): number {
    if (this.floor < SETTINGS.WIND_START_FLOOR) return 0;
    const strength = Math.min(1, (this.floor - SETTINGS.WIND_START_FLOOR) / 30);
    const freq = this.mode === 'daily' ? 1.85 : 1.35;
    const bias = this.mode === 'daily' ? this.dailyParams.windBias : 0;
    return Math.sin(time * freq + this.floor * 0.7) * SETTINGS.WIND_MAX_FORCE * strength + bias * 0.14 * strength;
  }

  public dropSlab(): void {
    this.audio.unlock();
    if (this.state !== 'PLAYING' || !this.activeMesh) return;

    const top = this.slabs[this.slabs.length - 1];
    const axis = this.activeAxis;
    const currPos = axis === 'x' ? this.activeX : this.activeZ;
    const targetPos = axis === 'x' ? top.x : top.z;
    const size = axis === 'x' ? this.activeW : this.activeD;
    const delta = currPos - targetPos;
    const absDelta = Math.abs(delta);
    const pan = Math.max(-0.75, Math.min(0.75, currPos / 4.2));

    // Dynamic generous-yet-skillful perfect window
    const isPerfect = absDelta <= SETTINGS.PERFECT_TOLERANCE;
    const overlap = size - absDelta;

    // Handle complete miss
    if (!isPerfect && overlap <= SETTINGS.MIN_SLAB_SIZE) {
      if (this.shieldActive) {
        // Fever 1-miss shield saves the player!
        this.shieldActive = false;
        this.feverActive = false;
        this.streak = 0;
        this.audio.setFeverActive(false);
        this.audio.playShieldBreak();
        this.triggerHaptic([35, 20, 35]);
        this.trauma = Math.min(1, this.trauma + 0.52);
        this.callbacks.onFlash('#8ef2ff', 0.35);
        this.callbacks.onCallout({ text: 'SHIELD SAVED!', kind: 'shield' });
        this.spawnBurst(top.x, this.activeY, top.z, '#88f4ff', 22, 4.5);

        // Snap active slab back safely into place and keep going
        this.activeX = top.x;
        this.activeZ = top.z;
        this.activeMesh.position.set(top.x, this.activeY - SETTINGS.SLAB_HEIGHT * 0.5, top.z);
        this.activePos = -this.activeDir * SETTINGS.SWING_DISTANCE;
        this.emitHud();
        return;
      }

      // Drop missed slab into the clouds & end run
      this.spawnDebris(this.activeX, this.activeY - SETTINGS.SLAB_HEIGHT * 0.5, this.activeZ, this.activeW, this.activeD, this.floor + 1, Math.sign(delta) || 1, axis);
      this.towerGroup.remove(this.activeMesh);
      (this.activeMesh.material as THREE.Material).dispose();
      this.activeMesh = null;

      this.state = 'GAME_OVER';
      this.feverActive = false;
      this.shieldActive = false;
      this.audio.playGameOver();
      this.triggerHaptic([45, 30, 60]);
      this.trauma = Math.min(1, this.trauma + 0.72);
      this.emitHud();
      this.callbacks.onGameOver({
        score: this.score,
        floors: this.floor,
        maxStreak: this.maxStreak,
        mode: this.mode,
      });
      return;
    }

    // Valid placement!
    this.floor += 1;
    let placedW = this.activeW;
    let placedD = this.activeD;
    let placedX = axis === 'x' ? targetPos : this.activeX;
    let placedZ = axis === 'z' ? targetPos : this.activeZ;

    if (isPerfect) {
      this.streak += 1;
      if (this.streak > this.maxStreak) this.maxStreak = this.streak;

      // 3+ consecutive PERFECT expands slab back toward full size!
      let grew = false;
      if (this.streak >= SETTINGS.PERFECT_GROW_STREAK) {
        if (axis === 'x' && placedW < SETTINGS.BASE_SIZE) {
          placedW = Math.min(SETTINGS.BASE_SIZE, placedW + SETTINGS.PERFECT_GROW_AMOUNT);
          grew = true;
        } else if (axis === 'z' && placedD < SETTINGS.BASE_SIZE) {
          placedD = Math.min(SETTINGS.BASE_SIZE, placedD + SETTINGS.PERFECT_GROW_AMOUNT);
          grew = true;
        }
      }

      // 5+ consecutive PERFECT ignites FEVER MODE + 1-miss shield!
      const justIgnitedFever = !this.feverActive && this.streak >= SETTINGS.FEVER_STREAK_THRESHOLD;
      if (this.streak >= SETTINGS.FEVER_STREAK_THRESHOLD) {
        this.feverActive = true;
        this.shieldActive = true;
        this.audio.setFeverActive(true, this.streak);
      }

      const mult = this.feverActive ? SETTINGS.FEVER_SCORE_MULTIPLIER : 1;
      this.score += (SETTINGS.BASE_FLOOR_SCORE + SETTINGS.PERFECT_BONUS_SCORE + this.streak * 4) * mult;

      // Snap mesh flush & crisp edge flash
      this.activeMesh.scale.set(placedW, SETTINGS.SLAB_HEIGHT, placedD);
      this.activeMesh.position.set(placedX, this.activeY - SETTINGS.SLAB_HEIGHT * 0.5, placedZ);
      this.applyMaterialToMesh(this.activeMesh, this.floor, this.feverActive);
      this.setOutlineKind(this.activeMesh, 'placed');

      // Luminous shockwave ring + particles
      const ringColor = this.feverActive ? '#ffd966' : getThemeConfig(this.themeId).edgeGlow;
      this.spawnShockRing(placedX, this.activeY + 0.02, placedZ, placedW, placedD, ringColor, grew ? 1.55 : 1.25);
      this.spawnBurst(placedX, this.activeY, placedZ, ringColor, this.feverActive ? 20 : 12, this.feverActive ? 4.2 : 2.9);

      // Audio + hit-stop + haptics + callouts
      this.audio.playPerfectChime(this.streak, pan, this.feverActive);
      this.triggerHaptic(this.feverActive ? [22, 12, 18] : 18);
      if (this.streak >= 3 && !this.reducedMotion) {
        this.hitstopTimer = SETTINGS.HITSTOP_PERFECT_MS / 1000;
      }
      this.trauma = Math.min(1, this.trauma + (this.feverActive ? 0.24 : 0.14));
      this.callbacks.onFlash(this.feverActive ? '#ffd978' : '#ffffff', this.feverActive ? 0.22 : 0.11);

      if (justIgnitedFever) {
        this.callbacks.onCallout({ text: 'FEVER ×2 + SHIELD!', kind: 'fever' });
      } else if (grew) {
        this.callbacks.onCallout({ text: `PERFECT ×${this.streak} +SIZE!`, kind: 'grow' });
      } else {
        this.callbacks.onCallout({ text: `PERFECT ×${this.streak}!`, kind: 'perfect' });
      }
    } else {
      // Imperfect slice
      this.streak = 0;
      if (this.feverActive) {
        this.feverActive = false;
        this.audio.setFeverActive(false);
      }

      const mult = 1;
      this.score += SETTINGS.BASE_FLOOR_SCORE * mult;

      const sliceSize = absDelta;
      const newSize = overlap;
      const newCenter = targetPos + delta * 0.5;
      const debrisCenter =
        delta > 0 ? targetPos + size * 0.5 + (delta - sliceSize * 0.5) : targetPos - size * 0.5 + (delta + sliceSize * 0.5);

      if (axis === 'x') {
        placedW = newSize;
        placedX = newCenter;
        this.spawnDebris(debrisCenter, this.activeY - SETTINGS.SLAB_HEIGHT * 0.5, placedZ, sliceSize, placedD, this.floor, Math.sign(delta), 'x');
      } else {
        placedD = newSize;
        placedZ = newCenter;
        this.spawnDebris(placedX, this.activeY - SETTINGS.SLAB_HEIGHT * 0.5, debrisCenter, placedW, sliceSize, this.floor, Math.sign(delta), 'z');
      }

      this.activeMesh.scale.set(placedW, SETTINGS.SLAB_HEIGHT, placedD);
      this.activeMesh.position.set(placedX, this.activeY - SETTINGS.SLAB_HEIGHT * 0.5, placedZ);
      this.applyMaterialToMesh(this.activeMesh, this.floor, false);
      this.setOutlineKind(this.activeMesh, 'placed');

      this.audio.playSliceClick(pan, overlap / size);
      this.triggerHaptic(10);
      this.trauma = Math.min(1, this.trauma + 0.08);
    }

    // Store placed slab + squash/stretch bounce
    const placedMesh = this.activeMesh;
    this.activeMesh = null;
    this.slabs.push({
      mesh: placedMesh,
      x: placedX,
      z: placedZ,
      w: placedW,
      d: placedD,
      y: this.activeY,
      floor: this.floor,
    });
    this.settleSlab = placedMesh;
    this.settleTimer = this.reducedMotion ? 0 : SETTINGS.SETTLE_BOUNCE_DURATION;

    // Trim far-below invisible slabs for rock-solid mobile performance
    while (this.slabs.length > SETTINGS.MAX_VISIBLE_SLABS) {
      const oldest = this.slabs.shift();
      if (oldest) {
        this.towerGroup.remove(oldest.mesh);
        (oldest.mesh.material as THREE.Material).dispose();
      }
    }

    // Check Personal Best Ghost Marker smash!
    if (this.bestFloors > 0 && !this.hasPassedPbThisRun && this.floor > this.bestFloors) {
      this.hasPassedPbThisRun = true;
      this.audio.playMilestoneSwell();
      this.spawnBurst(placedX, this.activeY + 0.2, placedZ, '#ffe478', 26, 4.8);
      this.callbacks.onFlash('#ffe478', 0.28);
      this.callbacks.onCallout({ text: 'NEW RECORD!', kind: 'pb' });
    }

    // Every 10 floors: Milestone Ring Burst + floating height marker
    if (this.floor % SETTINGS.MILESTONE_EVERY === 0) {
      this.audio.playMilestoneSwell();
      this.spawnShockRing(placedX, this.activeY + 0.05, placedZ, placedW + 0.9, placedD + 0.9, '#fff2b2', 2.4, 0.95);
      this.spawnMilestoneMarker(this.floor, placedX, this.activeY + 0.8, placedZ);
      this.spawnBurst(placedX, this.activeY + 0.1, placedZ, '#ffe89c', 24, 4.6);
      this.callbacks.onFlash('#fff0b8', 0.2);
      if (!this.reducedMotion) this.hitstopTimer = SETTINGS.HITSTOP_MILESTONE_MS / 1000;
      this.callbacks.onCallout({ text: `${this.floor}F MILESTONE!`, kind: 'milestone' });
    }

    this.camTargetY = this.activeY + 2.4;
    this.spawnNextSlab();
    this.emitHud();
  }

  private spawnDebris(
    x: number,
    y: number,
    z: number,
    w: number,
    d: number,
    floorNum: number,
    dir: number,
    axis: 'x' | 'z'
  ): void {
    const mesh = this.createSlabMesh(Math.max(0.05, w), SETTINGS.SLAB_HEIGHT, Math.max(0.05, d), floorNum, false);
    mesh.position.set(x, y, z);
    mesh.castShadow = false;
    this.fxGroup.add(mesh);

    const push = (1.6 + Math.random() * 1.4) * dir;
    this.debris.push({
      mesh,
      vx: axis === 'x' ? push : (Math.random() - 0.5) * 0.7,
      vy: 1.1 + Math.random() * 1.1,
      vz: axis === 'z' ? push : (Math.random() - 0.5) * 0.7,
      rx: axis === 'z' ? -dir * (2.6 + Math.random() * 2.0) : (Math.random() - 0.5) * 1.2,
      ry: (Math.random() - 0.5) * 1.4,
      rz: axis === 'x' ? -dir * (2.6 + Math.random() * 2.0) : (Math.random() - 0.5) * 1.2,
      life: 0,
      maxLife: 2.2,
    });

    while (this.debris.length > SETTINGS.MAX_ACTIVE_DEBRIS) {
      const old = this.debris.shift();
      if (old) {
        this.fxGroup.remove(old.mesh);
        (old.mesh.material as THREE.Material).dispose();
      }
    }
  }

  private spawnShockRing(
    x: number,
    y: number,
    z: number,
    w: number,
    d: number,
    colorHex: string,
    expand = 1.35,
    duration = 0.52
  ): void {
    const mat = new THREE.MeshBasicMaterial({
      color: colorHex,
      transparent: true,
      opacity: 0.9,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(this.ringGeom, mat);
    mesh.rotation.x = -Math.PI * 0.5;
    mesh.position.set(x, y, z);
    mesh.scale.set(w * 1.04, d * 1.04, 1);
    this.fxGroup.add(mesh);
    this.rings.push({
      mesh,
      mat,
      age: 0,
      duration,
      startScaleX: w * 1.04,
      startScaleZ: d * 1.04,
      expand,
    });
  }

  private spawnBurst(x: number, y: number, z: number, colorHex: string, count: number, speed: number): void {
    if (this.reducedMotion) return;
    const actualCount = Math.min(count, SETTINGS.MAX_ACTIVE_PARTICLES - this.particles.length);
    for (let i = 0; i < actualCount; i++) {
      const angle = (i / Math.max(1, actualCount)) * Math.PI * 2 + Math.random() * 0.4;
      const spd = speed * (0.55 + Math.random() * 0.7);
      const mat = new THREE.MeshBasicMaterial({
        color: colorHex,
        transparent: true,
        opacity: 0.95,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const mesh = new THREE.Mesh(this.particleGeom, mat);
      mesh.position.set(x, y, z);
      const sc = 0.65 + Math.random() * 0.9;
      mesh.scale.setScalar(sc);
      this.fxGroup.add(mesh);
      this.particles.push({
        mesh,
        mat,
        vx: Math.cos(angle) * spd,
        vy: 1.6 + Math.random() * 3.4,
        vz: Math.sin(angle) * spd,
        life: 0,
        maxLife: 0.45 + Math.random() * 0.35,
      });
    }
  }

  private spawnMilestoneMarker(floorNum: number, x: number, y: number, z: number): void {
    const group = new THREE.Group();
    group.position.set(x, y, z);

    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 96;
    const ctx = canvas.getContext('2d')!;
    ctx.clearRect(0, 0, 256, 96);
    ctx.font = '800 54px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.shadowColor = 'rgba(255, 224, 128, 0.85)';
    ctx.shadowBlur = 18;
    ctx.fillStyle = '#fff9df';
    ctx.fillText(`${floorNum}F`, 128, 48);

    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    const mat = new THREE.SpriteMaterial({
      map: texture,
      transparent: true,
      depthWrite: false,
    });
    const sprite = new THREE.Sprite(mat);
    sprite.scale.set(2.8, 1.05, 1);
    group.add(sprite);
    this.fxGroup.add(group);
    this.milestoneMarkers.push({ group, texture, mat, age: 0 });
  }

  private rebuildPbMarker(): void {
    if (this.pbMarkerGroup) {
      this.scene.remove(this.pbMarkerGroup);
      this.pbMarkerGroup.traverse((obj) => {
        if ((obj as THREE.Mesh).material) {
          const mat = (obj as THREE.Mesh).material;
          if (Array.isArray(mat)) mat.forEach((m) => m.dispose());
          else mat.dispose();
        }
        if ((obj as THREE.Line).geometry && (obj as THREE.Line).geometry !== this.boxGeom) {
          (obj as THREE.Line).geometry.dispose();
        }
      });
      this.pbMarkerGroup = null;
    }
    this.pbMarkerTexture?.dispose();
    this.pbMarkerTexture = null;

    if (this.bestFloors <= 0) return;

    const group = new THREE.Group();
    const y = this.bestFloors * SETTINGS.SLAB_HEIGHT;
    group.position.set(0, y, 0);

    // Subtle translucent golden frame marking personal best height
    const frameW = SETTINGS.BASE_SIZE + 0.65;
    const edges = new THREE.EdgesGeometry(new THREE.BoxGeometry(frameW, 0.08, frameW));
    const lineMat = new THREE.LineBasicMaterial({
      color: '#ffe082',
      transparent: true,
      opacity: 0.65,
    });
    const wireframe = new THREE.LineSegments(edges, lineMat);
    group.add(wireframe);

    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 64;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = 'rgba(20, 24, 52, 0.72)';
    ctx.beginPath();
    ctx.roundRect(12, 8, 232, 48, 24);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 224, 130, 0.85)';
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.font = '700 26px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#ffe9a8';
    ctx.fillText(`PB ${this.bestFloors}F`, 128, 33);

    this.pbMarkerTexture = new THREE.CanvasTexture(canvas);
    this.pbMarkerTexture.colorSpace = THREE.SRGBColorSpace;
    const spriteMat = new THREE.SpriteMaterial({
      map: this.pbMarkerTexture,
      transparent: true,
      depthWrite: false,
    });
    const sprite = new THREE.Sprite(spriteMat);
    sprite.position.set(frameW * 0.56, 0.35, -frameW * 0.56);
    sprite.scale.set(2.35, 0.58, 1);
    group.add(sprite);

    this.pbMarkerGroup = group;
    this.scene.add(group);
  }

  private getBiomeBlend(floorNum: number): { a: (typeof BIOMES)[number]; b: (typeof BIOMES)[number]; t: number } {
    let idx = 0;
    for (let i = 0; i < BIOMES.length; i++) {
      if (floorNum >= BIOMES[i].startFloor) idx = i;
    }
    const a = BIOMES[idx];
    const b = BIOMES[Math.min(BIOMES.length - 1, idx + 1)];
    if (a === b) return { a, b, t: 0 };
    const span = b.startFloor - a.startFloor;
    const t = THREE.MathUtils.clamp((floorNum - a.startFloor) / Math.max(1, span), 0, 1);
    return { a, b, t };
  }

  private getActiveBiome(floorNum: number): (typeof BIOMES)[number] {
    let active = BIOMES[0];
    for (const b of BIOMES) {
      if (floorNum >= b.startFloor) active = b;
    }
    return active;
  }

  private triggerHaptic(pattern: number | number[]): void {
    try {
      if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
        navigator.vibrate(pattern);
      }
    } catch {
      // Graceful no-op (e.g. iOS Safari)
    }
  }

  private emitHud(): void {
    this.callbacks.onHudUpdate(this.getHudSnapshot());
  }

  private resize(): void {
    const parent = this.canvas.parentElement;
    this.width = Math.max(1, parent ? parent.clientWidth : window.innerWidth);
    this.height = Math.max(1, parent ? parent.clientHeight : window.innerHeight);

    this.camera.aspect = this.width / this.height;
    this.camera.updateProjectionMatrix();

    const basePr = Math.min(window.devicePixelRatio || 1, SETTINGS.MAX_PIXEL_RATIO);
    this.renderer.setPixelRatio(basePr * this.drsScale);
    this.renderer.setSize(this.width, this.height, false);
    this.composer.setPixelRatio(basePr * this.drsScale);
    this.composer.setSize(this.width, this.height);
    this.bloomPass.setSize(this.width, this.height);
    this.updateOutlineResolution();
  }

  private updateDrs(dt: number): void {
    if (dt <= 0 || this.state !== 'PLAYING') return;
    this.fpsSamples.push(1 / dt);
    if (this.elapsed - this.lastDrsCheck < 2.0 || this.fpsSamples.length < 30) return;
    this.lastDrsCheck = this.elapsed;

    let sum = 0;
    for (let i = 0; i < this.fpsSamples.length; i++) sum += this.fpsSamples[i];
    const avg = sum / this.fpsSamples.length;
    this.fpsSamples.length = 0;

    let nextScale = this.drsScale;
    if (avg < SETTINGS.DRS_LOW_FPS && this.drsScale > SETTINGS.MIN_DRS_SCALE) {
      nextScale = Math.max(SETTINGS.MIN_DRS_SCALE, this.drsScale - 0.12);
    } else if (avg > SETTINGS.DRS_TARGET_FPS && this.drsScale < 1.0) {
      nextScale = Math.min(1.0, this.drsScale + 0.08);
    }

    if (Math.abs(nextScale - this.drsScale) > 0.01) {
      this.drsScale = nextScale;
      this.resize();
    }
  }

  private loop(now: number): void {
    if (this.disposed) return;
    this.rafId = requestAnimationFrame((t) => this.loop(t));

    const rawDt = (now - this.lastFrameTime) / 1000;
    this.lastFrameTime = now;
    const dt = Math.min(SETTINGS.MAX_DT, Math.max(0.001, rawDt));

    this.updateDrs(rawDt);

    if (this.hitstopTimer > 0) {
      this.hitstopTimer = Math.max(0, this.hitstopTimer - dt);
      this.syncLandingRim();
      this.composer.render();
      return;
    }

    if (this.state !== 'PAUSED') {
      this.update(dt);
    }
    this.syncLandingRim();
    this.composer.render();
  }

  private update(dt: number): void {
    this.elapsed += dt;

    // Move active gliding slab
    if (this.state === 'PLAYING' && this.activeMesh) {
      const speed = this.getCurrentSpeed();
      const wind = this.getWindOffset(this.elapsed);
      this.swingPhase += dt;
      this.activePos += this.activeDir * (speed + wind * this.activeDir) * dt;

      if (this.activePos >= SETTINGS.SWING_DISTANCE) {
        this.activePos = SETTINGS.SWING_DISTANCE;
        this.activeDir = -1;
      } else if (this.activePos <= -SETTINGS.SWING_DISTANCE) {
        this.activePos = -SETTINGS.SWING_DISTANCE;
        this.activeDir = 1;
      }

      if (this.activeAxis === 'x') this.activeX = this.activePos;
      else this.activeZ = this.activePos;

      this.activeMesh.position.set(this.activeX, this.activeY - SETTINGS.SLAB_HEIGHT * 0.5, this.activeZ);
    }

    // Squash & stretch settle bounce
    if (this.settleSlab && this.settleTimer > 0) {
      this.settleTimer = Math.max(0, this.settleTimer - dt);
      const t = 1 - this.settleTimer / SETTINGS.SETTLE_BOUNCE_DURATION;
      const bounce = Math.sin(t * Math.PI * 2.2) * (1 - t) * 0.14;
      const entry = this.slabs[this.slabs.length - 1];
      if (entry && entry.mesh === this.settleSlab) {
        this.settleSlab.scale.set(
          entry.w * (1 + bounce * 0.35),
          SETTINGS.SLAB_HEIGHT * (1 - bounce),
          entry.d * (1 + bounce * 0.35)
        );
        if (this.settleTimer === 0) {
          this.settleSlab.scale.set(entry.w, SETTINGS.SLAB_HEIGHT, entry.d);
          this.settleSlab = null;
        }
      }
    }

    // Fever smooth visual blend
    const feverTarget = this.feverActive ? 1 : 0;
    this.feverVisual = THREE.MathUtils.lerp(this.feverVisual, feverTarget, Math.min(1, dt * 4.5));
    this.bloomPass.strength = 0.24 + this.feverVisual * 0.22;
    this.feverLight.intensity = this.feverVisual * 3.8;
    this.feverLight.position.set(Math.sin(this.elapsed * 2) * 3, this.camCurrentY + 0.5, Math.cos(this.elapsed * 2) * 3);

    // Smooth atmospheric biome morphing
    const blend = this.getBiomeBlend(this.floor);
    this.tmpSkyTop.copy(this.tmpColorA.set(blend.a.skyTop)).lerp(this.tmpColorB.set(blend.b.skyTop), blend.t);
    this.tmpSkyMid.copy(this.tmpColorA.set(blend.a.skyMid)).lerp(this.tmpColorB.set(blend.b.skyMid), blend.t);
    this.tmpSkyHorizon.copy(this.tmpColorA.set(blend.a.skyHorizon)).lerp(this.tmpColorB.set(blend.b.skyHorizon), blend.t);
    this.tmpSun.copy(this.tmpColorA.set(blend.a.sunColor)).lerp(this.tmpColorB.set(blend.b.sunColor), blend.t);
    this.tmpFog.copy(this.tmpColorA.set(blend.a.fogColor)).lerp(this.tmpColorB.set(blend.b.fogColor), blend.t);
    this.tmpAmbient.copy(this.tmpColorA.set(blend.a.ambientColor)).lerp(this.tmpColorB.set(blend.b.ambientColor), blend.t);
    this.tmpKey.copy(this.tmpColorA.set(blend.a.keyColor)).lerp(this.tmpColorB.set(blend.b.keyColor), blend.t);
    this.tmpRim.copy(this.tmpColorA.set(blend.a.rimColor)).lerp(this.tmpColorB.set(blend.b.rimColor), blend.t);

    const aurora = THREE.MathUtils.lerp(blend.a.auroraStrength, blend.b.auroraStrength, blend.t);
    const stars = THREE.MathUtils.lerp(blend.a.starStrength, blend.b.starStrength, blend.t);

    this.fog.color.lerp(this.tmpFog, Math.min(1, dt * 2.5));
    this.hemiLight.color.lerp(this.tmpAmbient, Math.min(1, dt * 2.5));
    this.keyLight.color.lerp(this.tmpKey, Math.min(1, dt * 2.5));
    this.rimLight.color.lerp(this.tmpRim, Math.min(1, dt * 2.5));
    this.skyDome.update(
      this.elapsed,
      this.tmpSkyTop,
      this.tmpSkyMid,
      this.tmpSkyHorizon,
      this.tmpSun,
      aurora,
      stars,
      this.feverVisual,
      this.camCurrentY
    );

    // Update reflective coastal water, swaying foliage, soft atmospheric clouds & wildlife
    this.environment.update(
      this.elapsed,
      dt,
      this.camCurrentY,
      this.tmpSkyHorizon,
      this.tmpSkyMid,
      this.tmpSun,
      this.fog.color,
      this.fog.density,
      this.reducedMotion
    );
    this.wildlife.update(this.elapsed, dt, this.camCurrentY, this.reducedMotion);

    // Debris physics
    for (let i = this.debris.length - 1; i >= 0; i--) {
      const d = this.debris[i];
      d.life += dt;
      d.vy += SETTINGS.GRAVITY * dt;
      d.mesh.position.x += d.vx * dt;
      d.mesh.position.y += d.vy * dt;
      d.mesh.position.z += d.vz * dt;
      d.mesh.rotation.x += d.rx * dt;
      d.mesh.rotation.y += d.ry * dt;
      d.mesh.rotation.z += d.rz * dt;
      if (d.life >= d.maxLife) {
        this.fxGroup.remove(d.mesh);
        (d.mesh.material as THREE.Material).dispose();
        this.debris.splice(i, 1);
      }
    }

    // Shockwave rings
    for (let i = this.rings.length - 1; i >= 0; i--) {
      const r = this.rings[i];
      r.age += dt;
      const p = Math.min(1, r.age / r.duration);
      const ease = 1 - Math.pow(1 - p, 3);
      const s = 1 + ease * (r.expand - 1);
      r.mesh.scale.set(r.startScaleX * s, r.startScaleZ * s, 1);
      r.mat.opacity = (1 - p) * 0.88;
      if (p >= 1) {
        this.fxGroup.remove(r.mesh);
        r.mat.dispose();
        this.rings.splice(i, 1);
      }
    }

    // Radial particles
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life += dt;
      p.vy += SETTINGS.GRAVITY * 0.42 * dt;
      p.mesh.position.x += p.vx * dt;
      p.mesh.position.y += p.vy * dt;
      p.mesh.position.z += p.vz * dt;
      p.mesh.rotation.x += dt * 6;
      p.mesh.rotation.y += dt * 5;
      p.mat.opacity = Math.max(0, 1 - p.life / p.maxLife);
      if (p.life >= p.maxLife) {
        this.fxGroup.remove(p.mesh);
        p.mat.dispose();
        this.particles.splice(i, 1);
      }
    }

    // Milestone floating markers
    for (let i = this.milestoneMarkers.length - 1; i >= 0; i--) {
      const m = this.milestoneMarkers[i];
      m.age += dt;
      m.group.position.y += dt * 0.9;
      m.mat.opacity = Math.max(0, 1 - m.age / 2.2);
      if (m.age >= 2.2) {
        this.fxGroup.remove(m.group);
        m.texture.dispose();
        m.mat.dispose();
        this.milestoneMarkers.splice(i, 1);
      }
    }

    // Camera framing (portrait mobile aware + Title orbit + Fever pull-back + squared trauma shake)
    this.camCurrentY = THREE.MathUtils.lerp(this.camCurrentY, this.camTargetY, Math.min(1, dt * SETTINGS.CAMERA_FOLLOW_LERP));
    if (this.state === 'TITLE') {
      this.camOrbitAngle += dt * 0.19;
    } else if (this.state === 'GAME_OVER') {
      this.camOrbitAngle += dt * 0.12;
    } else {
      // Smoothly return toward classic crisp isometric 45° angle
      const targetAngle = Math.PI * 0.25;
      this.camOrbitAngle = THREE.MathUtils.lerp(this.camOrbitAngle, targetAngle, Math.min(1, dt * 3.0));
    }

    const isPortrait = this.height > this.width;
    const baseDist = (isPortrait ? SETTINGS.CAMERA_PORTRAIT_DIST : SETTINGS.CAMERA_BASE_DIST) + this.feverVisual * 1.45;
    const heightOffset = SETTINGS.CAMERA_HEIGHT_OFFSET + this.feverVisual * 0.9;

    const targetFov = SETTINGS.CAMERA_FOV + (this.reducedMotion ? 0 : this.feverVisual * SETTINGS.CAMERA_FEVER_FOV_ADD);
    if (Math.abs(this.camera.fov - targetFov) > 0.05) {
      this.camera.fov = THREE.MathUtils.lerp(this.camera.fov, targetFov, Math.min(1, dt * 4));
      this.camera.updateProjectionMatrix();
    }

    this.trauma = Math.max(0, this.trauma - dt * 2.1);
    const shake = this.reducedMotion ? 0 : this.trauma * this.trauma * SETTINGS.SHAKE_MAX_OFFSET;
    const sx = (Math.random() * 2 - 1) * shake;
    const sy = (Math.random() * 2 - 1) * shake;

    this.camera.position.set(
      Math.cos(this.camOrbitAngle) * baseDist + sx,
      this.camCurrentY + heightOffset + sy,
      Math.sin(this.camOrbitAngle) * baseDist
    );
    this.tmpLook.set(0, this.camCurrentY - 1.5, 0);
    this.camera.lookAt(this.tmpLook);

    // Keep shadow frustum locked near tower top
    this.keyLight.position.set(18, this.camCurrentY + 16, 3);
    this.keyLight.target.position.set(0, this.camCurrentY - 1.5, 0);
    this.keyLight.target.updateMatrixWorld();
  }

  public dispose(): void {
    this.disposed = true;
    if (this.rafId !== null) cancelAnimationFrame(this.rafId);

    window.removeEventListener('resize', this.onResizeBound);
    this.canvas.removeEventListener('webglcontextlost', this.onContextLostBound);
    this.canvas.removeEventListener('webglcontextrestored', this.onContextRestoredBound);
    document.removeEventListener('visibilitychange', this.onVisibilityBound);

    this.clearDynamicObjects();
    this.skyDome.dispose();
    this.environment.dispose();
    this.wildlife.dispose();
    this.boxGeom.dispose();
    this.ringGeom.dispose();
    this.particleGeom.dispose();
    this.envRT?.dispose();
    this.pmrem.dispose();
    this.composer.dispose();
    this.renderer.dispose();
    this.audio.dispose();

    if (window.__GAME_TEST_HOOKS__) {
      delete window.__GAME_TEST_HOOKS__;
    }
  }
}
