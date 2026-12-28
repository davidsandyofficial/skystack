import * as THREE from 'three';

const VERTEX_SHADER = /* glsl */ `
varying vec3 vWorldPos;
void main() {
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vWorldPos = wp.xyz;
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`;

const FRAGMENT_SHADER = /* glsl */ `
uniform vec3 uTopColor;
uniform vec3 uMidColor;
uniform vec3 uHorizonColor;
uniform vec3 uSunColor;
uniform vec3 uSunDir;
uniform float uTime;
uniform float uAuroraStrength;
uniform float uStarStrength;
uniform float uFeverGlow;

varying vec3 vWorldPos;

float hash(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
}

float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(hash(i + vec2(0.0, 0.0)), hash(i + vec2(1.0, 0.0)), u.x),
    mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x),
    u.y
  );
}

float fbm(vec2 p) {
  float v = 0.0;
  float a = 0.5;
  for (int i = 0; i < 3; i++) {
    v += a * noise(p);
    p = p * 2.08 + vec2(7.1, 13.7);
    a *= 0.5;
  }
  return v;
}

void main() {
  vec3 dir = normalize(vWorldPos);
  float h = clamp(dir.y * 0.5 + 0.5, 0.0, 1.0);

  // Rich Rayleigh-inspired atmospheric gradient from warm horizon haze to deep zenith
  vec3 col = mix(uHorizonColor, uMidColor, smoothstep(0.32, 0.62, h));
  col = mix(col, uTopColor, smoothstep(0.56, 0.94, h));

  // Subtle atmospheric Mie horizon glow band
  float horizonBand = exp(-pow(abs(dir.y + 0.02) * 5.8, 2.0));
  col += uSunColor * horizonBand * 0.20;

  // Soft golden sun disc & broad atmospheric scattering halo
  float sunDot = max(dot(dir, normalize(uSunDir)), 0.0);
  col += uSunColor * pow(sunDot, 10.0) * 0.28;
  col += uSunColor * pow(sunDot, 120.0) * 0.55;

  // Distant painterly coastal mountain silhouette band right along the horizon
  if (dir.y > -0.06 && dir.y < 0.09) {
    float az = atan(dir.z, dir.x);
    float ridge =
      0.018 * sin(az * 3.0 + 0.8) +
      0.012 * cos(az * 7.0 - 1.4) +
      0.006 * sin(az * 13.0 + 2.1) +
      0.022;
    float mtnMask = 1.0 - smoothstep(ridge - 0.006, ridge + 0.006, dir.y);
    float belowHorizon = smoothstep(-0.04, 0.0, dir.y);
    vec3 mtnCol = mix(uMidColor, uHorizonColor, 0.58) * 0.78;
    col = mix(col, mtnCol, mtnMask * belowHorizon * 0.42);
  }

  // Soft high-altitude cirrus cloud wisps
  if (dir.y > -0.15 && dir.y < 0.55) {
    vec2 cloudUv = dir.xz / max(0.24, abs(dir.y) + 0.30) * 1.35 + vec2(uTime * 0.009, uTime * 0.003);
    float c = fbm(cloudUv);
    float cloud = smoothstep(0.50, 0.82, c);
    float mask = smoothstep(-0.12, 0.06, dir.y) * (1.0 - smoothstep(0.20, 0.50, dir.y));
    col = mix(col, mix(uHorizonColor, uSunColor, 0.58), cloud * mask * 0.20);
  }

  // Aurora ribbons for Midnight Aurora & Starlight Orbit
  if (uAuroraStrength > 0.01 && dir.y > -0.05) {
    float wave = sin(dir.x * 5.0 + uTime * 0.35 + sin(dir.z * 3.0 + uTime * 0.2)) * 0.5 + 0.5;
    float curtain = smoothstep(0.35, 0.92, wave) * smoothstep(0.02, 0.25, dir.y) * (1.0 - smoothstep(0.45, 0.85, dir.y));
    float streak = noise(vec2(dir.x * 7.0 + uTime * 0.14, dir.y * 2.2));
    vec3 aCol = mix(vec3(0.18, 0.95, 0.72), vec3(0.62, 0.38, 0.98), clamp(dir.x * 0.5 + 0.5, 0.0, 1.0));
    col += aCol * curtain * streak * uAuroraStrength * 0.52;
  }

  // Twinkling stars
  if (uStarStrength > 0.01 && dir.y > 0.0) {
    vec2 starUv = floor(dir.xz / max(0.15, dir.y + 0.35) * 90.0);
    float s = hash(starUv);
    if (s > 0.992) {
      float twinkle = 0.6 + 0.4 * sin(uTime * 2.8 + s * 400.0);
      float elev = smoothstep(0.0, 0.28, dir.y);
      col += vec3(0.95, 0.97, 1.0) * twinkle * elev * uStarStrength * 0.9;
    }
  }

  // Subtle golden iridescent lift during Fever Mode
  if (uFeverGlow > 0.01) {
    float sheen = 0.5 + 0.5 * sin(dir.x * 3.0 + dir.y * 4.0 + uTime * 2.2);
    col += mix(vec3(1.0, 0.78, 0.34), vec3(0.88, 0.52, 1.0), sheen) * uFeverGlow * 0.11;
  }

  gl_FragColor = vec4(col, 1.0);
}
`;

export class SkyDome {
  public readonly mesh: THREE.Mesh;
  private readonly material: THREE.ShaderMaterial;

  constructor() {
    const geom = new THREE.SphereGeometry(140, 32, 24);
    this.material = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: {
        uTopColor: { value: new THREE.Color('#243b70') },
        uMidColor: { value: new THREE.Color('#6a76a8') },
        uHorizonColor: { value: new THREE.Color('#e2a584') },
        uSunColor: { value: new THREE.Color('#ffe2b8') },
        uSunDir: { value: new THREE.Vector3(-0.62, 0.24, -0.74).normalize() },
        uTime: { value: 0 },
        uAuroraStrength: { value: 0 },
        uStarStrength: { value: 0.08 },
        uFeverGlow: { value: 0 },
      },
      vertexShader: VERTEX_SHADER,
      fragmentShader: FRAGMENT_SHADER,
    });
    this.mesh = new THREE.Mesh(geom, this.material);
    this.mesh.frustumCulled = false;
  }

  public update(
    time: number,
    top: THREE.Color,
    mid: THREE.Color,
    horizon: THREE.Color,
    sun: THREE.Color,
    aurora: number,
    stars: number,
    fever: number,
    centerY: number
  ): void {
    this.mesh.position.y = centerY;
    this.material.uniforms.uTime.value = time;
    this.material.uniforms.uTopColor.value.copy(top);
    this.material.uniforms.uMidColor.value.copy(mid);
    this.material.uniforms.uHorizonColor.value.copy(horizon);
    this.material.uniforms.uSunColor.value.copy(sun);
    this.material.uniforms.uAuroraStrength.value = aurora;
    this.material.uniforms.uStarStrength.value = stars;
    this.material.uniforms.uFeverGlow.value = fever;
  }

  public dispose(): void {
    this.mesh.geometry.dispose();
    this.material.dispose();
  }
}
