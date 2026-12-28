import * as THREE from 'three';
import { WATER_Y } from './environment';

interface BirdAgent {
  root: THREE.Group;
  body: THREE.Group;
  leftInner: THREE.Group;
  leftOuter: THREE.Group;
  rightInner: THREE.Group;
  rightOuter: THREE.Group;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  heading: number;
  targetHeading: number;
  speed: number;
  baseAltOffset: number;
  altPhase: number;
  phase: 'flap' | 'glide';
  phaseTimer: number;
  flapCycle: number;
  steerTimer: number;
  bank: number;
  wingSpanScale: number;
}

interface KoiAgent {
  root: THREE.Group;
  head: THREE.Mesh;
  segments: THREE.Group[];
  pos: THREE.Vector3;
  heading: number;
  targetHeading: number;
  speed: number;
  swimPhase: number;
  burstTimer: number;
  isBursting: boolean;
  steerTimer: number;
  depthOffset: number;
}

function createBirdGeometry(): {
  bodyGeom: THREE.BufferGeometry;
  tailGeom: THREE.BufferGeometry;
  innerWingGeom: THREE.BufferGeometry;
  outerWingGeom: THREE.BufferGeometry;
} {
  // Streamlined tapered bird torso (facing +Z)
  const bodyGeom = new THREE.ConeGeometry(0.065, 0.42, 6);
  bodyGeom.rotateX(Math.PI / 2);
  bodyGeom.scale(1.0, 0.72, 1.0);

  // Fanned tail
  const tailGeom = new THREE.BufferGeometry();
  tailGeom.setAttribute(
    'position',
    new THREE.Float32BufferAttribute(
      [
        0, 0, -0.16,
        -0.11, 0.01, -0.36,
        0.11, 0.01, -0.36,
      ],
      3
    )
  );
  tailGeom.computeVertexNormals();

  // Inner wing extending along +X (mirrored for left via scale.x = -1)
  const innerWingGeom = new THREE.BufferGeometry();
  innerWingGeom.setAttribute(
    'position',
    new THREE.Float32BufferAttribute(
      [
        0.0, 0.01, 0.11,
        0.34, 0.015, 0.06,
        0.34, -0.005, -0.10,
        0.0, 0.01, 0.11,
        0.34, -0.005, -0.10,
        0.0, 0.0, -0.12,
      ],
      3
    )
  );
  innerWingGeom.computeVertexNormals();

  // Tapered outer primary wingtip extending from x=0 to x=0.38
  const outerWingGeom = new THREE.BufferGeometry();
  outerWingGeom.setAttribute(
    'position',
    new THREE.Float32BufferAttribute(
      [
        0.0, 0.015, 0.06,
        0.38, 0.0, -0.05,
        0.0, -0.005, -0.10,
      ],
      3
    )
  );
  outerWingGeom.computeVertexNormals();

  return { bodyGeom, tailGeom, innerWingGeom, outerWingGeom };
}

export class SkyStackWildlife {
  public readonly root = new THREE.Group();
  private readonly birds: BirdAgent[] = [];
  private readonly kois: KoiAgent[] = [];
  private readonly geometries: THREE.BufferGeometry[] = [];
  private readonly materials: THREE.Material[] = [];

  constructor() {
    this.root.name = 'skystack-wildlife';
    this.initBirds();
    this.initKoi();
  }

  private initBirds(): void {
    const { bodyGeom, tailGeom, innerWingGeom, outerWingGeom } = createBirdGeometry();
    this.geometries.push(bodyGeom, tailGeom, innerWingGeom, outerWingGeom);

    const bodyMat = new THREE.MeshStandardMaterial({
      color: '#f7f3ec',
      roughness: 0.72,
      metalness: 0.02,
      side: THREE.DoubleSide,
    });
    const wingTipMat = new THREE.MeshStandardMaterial({
      color: '#3a4252',
      roughness: 0.78,
      metalness: 0.02,
      side: THREE.DoubleSide,
    });
    this.materials.push(bodyMat, wingTipMat);

    const birdConfigs = [
      { x: -6.5, y: 2.2, z: -4.2, h: 0.6, alt: 1.4, scale: 1.05 },
      { x: 5.2, y: 3.1, z: -6.4, h: 2.3, alt: 2.4, scale: 0.92 },
      { x: -4.8, y: 4.5, z: -8.5, h: 1.1, alt: 3.6, scale: 0.88 },
      { x: 7.4, y: 1.6, z: -2.5, h: 3.4, alt: 0.8, scale: 1.0 },
      { x: -8.2, y: 3.6, z: 1.2, h: -0.4, alt: 2.8, scale: 0.84 },
      { x: 3.8, y: 5.2, z: -9.8, h: 2.9, alt: 4.4, scale: 0.95 },
    ];

    birdConfigs.forEach((cfg, idx) => {
      const root = new THREE.Group();
      const body = new THREE.Group();
      root.add(body);

      const torso = new THREE.Mesh(bodyGeom, bodyMat);
      const tail = new THREE.Mesh(tailGeom, wingTipMat);
      body.add(torso, tail);

      // Right wing (inner + hinged outer wingtip)
      const rightInner = new THREE.Group();
      rightInner.position.set(0.03, 0.01, 0.02);
      const rInMesh = new THREE.Mesh(innerWingGeom, bodyMat);
      const rightOuter = new THREE.Group();
      rightOuter.position.set(0.34, 0, 0);
      const rOutMesh = new THREE.Mesh(outerWingGeom, wingTipMat);
      rightOuter.add(rOutMesh);
      rightInner.add(rInMesh, rightOuter);
      body.add(rightInner);

      // Left wing (mirrored)
      const leftInner = new THREE.Group();
      leftInner.position.set(-0.03, 0.01, 0.02);
      leftInner.scale.x = -1;
      const lInMesh = new THREE.Mesh(innerWingGeom, bodyMat);
      const leftOuter = new THREE.Group();
      leftOuter.position.set(0.34, 0, 0);
      const lOutMesh = new THREE.Mesh(outerWingGeom, wingTipMat);
      leftOuter.add(lOutMesh);
      leftInner.add(lInMesh, leftOuter);
      body.add(leftInner);

      root.scale.setScalar(cfg.scale);
      root.position.set(cfg.x, cfg.y, cfg.z);
      this.root.add(root);

      this.birds.push({
        root,
        body,
        leftInner,
        leftOuter,
        rightInner,
        rightOuter,
        pos: new THREE.Vector3(cfg.x, cfg.y, cfg.z),
        vel: new THREE.Vector3(Math.sin(cfg.h) * 2.1, 0, Math.cos(cfg.h) * 2.1),
        heading: cfg.h,
        targetHeading: cfg.h,
        speed: 1.9 + (idx % 3) * 0.35,
        baseAltOffset: cfg.alt,
        altPhase: idx * 1.37,
        phase: idx % 2 === 0 ? 'flap' : 'glide',
        phaseTimer: 0.9 + (idx % 3) * 0.6,
        flapCycle: idx * 2.1,
        steerTimer: 1.2 + idx * 0.45,
        bank: 0,
        wingSpanScale: cfg.scale,
      });
    });
  }

  private initKoi(): void {
    const headGeom = new THREE.ConeGeometry(0.085, 0.24, 6);
    headGeom.rotateX(Math.PI / 2);
    headGeom.scale(0.85, 0.65, 1.0);

    const mid1Geom = new THREE.SphereGeometry(0.075, 8, 6);
    mid1Geom.scale(0.82, 0.68, 1.35);
    const mid2Geom = new THREE.SphereGeometry(0.055, 7, 5);
    mid2Geom.scale(0.76, 0.68, 1.45);
    const tailGeom = new THREE.BufferGeometry();
    tailGeom.setAttribute(
      'position',
      new THREE.Float32BufferAttribute(
        [
          0, 0.03, 0,
          0, 0.07, -0.19,
          0, -0.05, -0.19,
          0, -0.03, 0,
          0, 0.03, 0,
          0, -0.05, -0.19,
        ],
        3
      )
    );
    tailGeom.computeVertexNormals();
    this.geometries.push(headGeom, mid1Geom, mid2Geom, tailGeom);

    const koiPalettes = [
      { body: '#e85d2a', accent: '#fff4e6' }, // Kohaku vermilion/white
      { body: '#f2a433', accent: '#fff2c8' }, // Yamabuki gold
      { body: '#fff3e8', accent: '#d94826' }, // Tancho ivory/vermilion
      { body: '#e26a34', accent: '#2e2b2f' }, // Sanke orange/ink
      { body: '#f0b84a', accent: '#fff7de' }, // Golden koi
      { body: '#df5128', accent: '#fff6ee' }, // Red/white koi
    ];

    koiPalettes.forEach((pal, idx) => {
      const matBody = new THREE.MeshStandardMaterial({
        color: pal.body,
        roughness: 0.42,
        metalness: 0.06,
      });
      const matAccent = new THREE.MeshStandardMaterial({
        color: pal.accent,
        roughness: 0.48,
        metalness: 0.04,
        side: THREE.DoubleSide,
      });
      this.materials.push(matBody, matAccent);

      const root = new THREE.Group();
      const head = new THREE.Mesh(headGeom, matBody);
      head.position.set(0, 0, 0.08);
      root.add(head);

      // Articulated spine chain for true sinusoidal body undulation
      const seg1 = new THREE.Group();
      seg1.position.set(0, 0, -0.05);
      const m1 = new THREE.Mesh(mid1Geom, matAccent);
      m1.position.set(0, 0, -0.07);
      seg1.add(m1);
      root.add(seg1);

      const seg2 = new THREE.Group();
      seg2.position.set(0, 0, -0.15);
      const m2 = new THREE.Mesh(mid2Geom, matBody);
      m2.position.set(0, 0, -0.07);
      seg2.add(m2);
      seg1.add(seg2);

      const seg3 = new THREE.Group();
      seg3.position.set(0, 0, -0.14);
      const tailMesh = new THREE.Mesh(tailGeom, matAccent);
      seg3.add(tailMesh);
      seg2.add(seg3);

      const ang = (idx / koiPalettes.length) * Math.PI * 2 + 0.35;
      const rad = 3.55 + (idx % 3) * 0.85;
      const x = Math.cos(ang) * rad;
      const z = Math.sin(ang) * rad;
      const depthOffset = -0.04 - (idx % 2) * 0.03;

      root.scale.setScalar(1.15 + (idx % 3) * 0.14);
      root.position.set(x, WATER_Y + depthOffset, z);
      this.root.add(root);

      this.kois.push({
        root,
        head,
        segments: [seg1, seg2, seg3],
        pos: new THREE.Vector3(x, WATER_Y + depthOffset, z),
        heading: ang + Math.PI * 0.5,
        targetHeading: ang + Math.PI * 0.5,
        speed: 0.55 + (idx % 3) * 0.12,
        swimPhase: idx * 1.4,
        burstTimer: 0.8 + idx * 0.4,
        isBursting: idx % 2 === 0,
        steerTimer: 1.5 + idx * 0.35,
        depthOffset,
      });
    });
  }

  public update(time: number, dt: number, camY: number, reducedMotion: boolean): void {
    if (reducedMotion) return;

    this.updateBirds(time, dt, camY);
    this.updateKoi(time, dt);
  }

  private updateBirds(time: number, dt: number, camY: number): void {
    for (let i = 0; i < this.birds.length; i++) {
      const b = this.birds[i];

      // 1. Intermittent flap-burst vs soaring-glide biomechanical state machine
      b.phaseTimer -= dt;
      if (b.phaseTimer <= 0) {
        if (b.phase === 'flap') {
          b.phase = 'glide';
          b.phaseTimer = 1.6 + ((i * 0.73 + time * 0.17) % 1.8);
        } else {
          b.phase = 'flap';
          b.phaseTimer = 0.65 + ((i * 0.51 + time * 0.23) % 0.75);
        }
      }

      // 2. Natural meandering steering that stays in scenic airspace & avoids tower core
      b.steerTimer -= dt;
      const distXZ = Math.hypot(b.pos.x, b.pos.z);
      if (distXZ > 13.5) {
        // Gently curve back toward the coastal cove airspace
        const toCenter = Math.atan2(-b.pos.x, -b.pos.z);
        b.targetHeading = toCenter + Math.sin(time * 0.7 + i) * 0.55;
      } else if (distXZ < 4.2) {
        // Veer smoothly away from tower shaft
        const away = Math.atan2(b.pos.x, b.pos.z);
        b.targetHeading = away + 0.55;
      } else if (b.steerTimer <= 0) {
        b.steerTimer = 1.4 + ((i * 0.91 + time * 0.31) % 2.1);
        b.targetHeading = b.heading + Math.sin(time * 1.1 + i * 2.7) * 1.05;
      }

      // Shortest angular delta with smooth turn-rate limit
      let diff = ((b.targetHeading - b.heading + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
      const maxTurn = 1.35 * dt;
      const turnDelta = THREE.MathUtils.clamp(diff, -maxTurn, maxTurn);
      b.heading += turnDelta;

      // Speed gently accelerates during flapping bursts and eases during glides
      const targetSpeed = b.phase === 'flap' ? 2.45 : 1.85;
      b.speed = THREE.MathUtils.lerp(b.speed, targetSpeed, Math.min(1, dt * 1.8));

      // Altitude gently drifts on thermals and tracks camera height band
      const desiredY = Math.max(1.2, camY - 1.2) + b.baseAltOffset + Math.sin(time * 0.55 + b.altPhase) * 0.85;
      const vy = THREE.MathUtils.clamp((desiredY - b.pos.y) * 0.65, -0.9, 0.9);

      b.vel.set(Math.sin(b.heading) * b.speed, vy, Math.cos(b.heading) * b.speed);
      b.pos.addScaledVector(b.vel, dt);

      // Bank naturally into turns proportional to angular turn rate
      const turnRate = dt > 0.0001 ? turnDelta / dt : 0;
      const targetBank = THREE.MathUtils.clamp(-turnRate * 0.52, -0.62, 0.62);
      b.bank = THREE.MathUtils.lerp(b.bank, targetBank, Math.min(1, dt * 5.0));

      b.root.position.copy(b.pos);
      b.root.rotation.set(0, b.heading, 0);
      b.body.rotation.z = b.bank;
      b.body.rotation.x = THREE.MathUtils.clamp(-vy * 0.22, -0.25, 0.25);

      // 3. Articulated inner + outer wingbeat animation
      if (b.phase === 'flap') {
        b.flapCycle += dt * 13.5; // ~2.15 beats/sec visually crisp & natural for coastal gulls
        const s = Math.sin(b.flapCycle);
        // Stronger downstroke, graceful folded wrist on upstroke
        const innerAngle = s * 0.62 + 0.08;
        const outerAngle = Math.sin(b.flapCycle - 0.85) * 0.52 - 0.06;
        b.rightInner.rotation.z = innerAngle;
        b.leftInner.rotation.z = -innerAngle;
        b.rightOuter.rotation.z = outerAngle;
        b.leftOuter.rotation.z = -outerAngle;
        // Subtle vertical reaction bob opposite to downstroke
        b.body.position.y = -s * 0.035;
      } else {
        // Soaring dihedral glide with subtle air-current micro-trim
        const micro = Math.sin(time * 2.2 + i) * 0.04;
        b.rightInner.rotation.z = THREE.MathUtils.lerp(b.rightInner.rotation.z, 0.14 + micro, Math.min(1, dt * 6));
        b.leftInner.rotation.z = THREE.MathUtils.lerp(b.leftInner.rotation.z, -(0.14 + micro), Math.min(1, dt * 6));
        b.rightOuter.rotation.z = THREE.MathUtils.lerp(b.rightOuter.rotation.z, -0.06, Math.min(1, dt * 6));
        b.leftOuter.rotation.z = THREE.MathUtils.lerp(b.leftOuter.rotation.z, 0.06, Math.min(1, dt * 6));
        b.body.position.y = THREE.MathUtils.lerp(b.body.position.y, 0, Math.min(1, dt * 6));
      }
    }
  }

  private updateKoi(time: number, dt: number): void {
    for (let i = 0; i < this.kois.length; i++) {
      const k = this.kois[i];

      // 1. Burst-and-glide propulsion cycle (never constant RC-boat speed)
      k.burstTimer -= dt;
      if (k.burstTimer <= 0) {
        k.isBursting = !k.isBursting;
        k.burstTimer = k.isBursting
          ? 0.65 + ((i * 0.43 + time * 0.19) % 0.65)
          : 1.15 + ((i * 0.67 + time * 0.23) % 1.35);
      }

      const targetSpeed = k.isBursting ? 0.92 : 0.34;
      k.speed = THREE.MathUtils.lerp(k.speed, targetSpeed, Math.min(1, dt * (k.isBursting ? 4.2 : 1.7)));

      // 2. Smooth organic steering in the clear sunlit shallow water ring around the stone pier
      k.steerTimer -= dt;
      const dist = Math.hypot(k.pos.x, k.pos.z);
      const dIsl1 = Math.hypot(k.pos.x + 5.8, k.pos.z + 3.4);
      const dIsl2 = Math.hypot(k.pos.x - 4.4, k.pos.z + 6.0);
      const dIsl3 = Math.hypot(k.pos.x + 6.0, k.pos.z - 2.8);
      if (dist < 3.65) {
        // Steer gently outward away from pier apron
        k.targetHeading = Math.atan2(k.pos.x, k.pos.z) + 0.65;
      } else if (dIsl1 < 2.8) {
        k.targetHeading = Math.atan2(k.pos.x + 5.8, k.pos.z + 3.4);
      } else if (dIsl2 < 2.7) {
        k.targetHeading = Math.atan2(k.pos.x - 4.4, k.pos.z + 6.0);
      } else if (dIsl3 < 2.3) {
        k.targetHeading = Math.atan2(k.pos.x + 6.0, k.pos.z - 2.8);
      } else if (dist > 6.1) {
        // Curve gently back into the shallow cove
        k.targetHeading = Math.atan2(-k.pos.x, -k.pos.z) + Math.sin(time * 0.6 + i) * 0.5;
      } else if (k.steerTimer <= 0) {
        k.steerTimer = 1.6 + ((i * 0.83 + time * 0.29) % 2.2);
        k.targetHeading = k.heading + Math.sin(time * 0.9 + i * 2.3) * 1.15;
      }

      let diff = ((k.targetHeading - k.heading + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
      const turnRate = 1.55 * dt;
      const appliedTurn = THREE.MathUtils.clamp(diff, -turnRate, turnRate);
      k.heading += appliedTurn;

      k.pos.x += Math.sin(k.heading) * k.speed * dt;
      k.pos.z += Math.cos(k.heading) * k.speed * dt;
      k.pos.y = WATER_Y + k.depthOffset + Math.sin(time * 1.6 + i) * 0.012;

      k.root.position.copy(k.pos);
      k.root.rotation.set(0, k.heading, 0);

      // 3. Sinusoidal traveling wave down the spine + slight head recoil
      const beatFreq = k.isBursting ? 12.5 : 4.8;
      const amp = k.isBursting ? 0.34 : 0.14;
      k.swimPhase += dt * beatFreq;

      // Subtle turn bend + traveling tail wave
      const turnBias = THREE.MathUtils.clamp(appliedTurn * 10, -0.22, 0.22);
      k.head.rotation.y = Math.sin(k.swimPhase + 0.6) * amp * 0.22;
      k.segments[0].rotation.y = Math.sin(k.swimPhase - 0.8) * amp * 0.55 + turnBias * 0.5;
      k.segments[1].rotation.y = Math.sin(k.swimPhase - 1.8) * amp * 0.85 + turnBias * 0.7;
      k.segments[2].rotation.y = Math.sin(k.swimPhase - 2.9) * amp * 1.25 + turnBias * 0.9;
    }
  }

  public dispose(): void {
    for (const g of this.geometries) g.dispose();
    for (const m of this.materials) m.dispose();
  }
}
