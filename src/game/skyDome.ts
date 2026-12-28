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

void main() {
  vec3 dir = normalize(vWorldPos);
  float h = clamp(dir.y * 0.5 + 0.5, 0.0, 1.0);

  // Smooth 3-stop atmospheric gradient
  vec3 col = mix(uHorizonColor, uMidColor, smoothstep(0.28, 0.58, h));
  col = mix(col, uTopColor, smoothstep(0.55, 0.94, h));

  // Subtle horizon warm band
  float horizonBand = exp(-pow(abs(dir.y + 0.04) * 5.0, 2.0));
  col += uSunColor * horizonBand * 0.22;

  // Soft sun/moon halo
  float sunDot = max(dot(dir, normalize(uSunDir)), 0.0);
  col += uSunColor * pow(sunDot, 16.0) * 0.34;
  col += uSunColor * pow(sunDot, 180.0) * 0.55;

  // Subtle stylized drifting cloud wisps below and near horizon
  if (dir.y > -0.35 && dir.y < 0.48) {
    vec2 cloudUv = dir.xz / max(0.22, abs(dir.y) + 0.28) * 1.45 + vec2(uTime * 0.012, uTime * 0.004);
    float c1 = noise(cloudUv);
    float c2 = noise(cloudUv * 2.1 + 4.3);
    float cloud = smoothstep(0.54, 0.82, c1 * 0.65 + c2 * 0.35);
    float mask = smoothstep(-0.32, 0.02, dir.y) * (1.0 - smoothstep(0.18, 0.45, dir.y));
    col = mix(col, mix(uHorizonColor, uSunColor, 0.48), cloud * mask * 0.28);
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
        uTopColor: { value: new THREE.Color('#2a3c7a') },
        uMidColor: { value: new THREE.Color('#7c6da8') },
        uHorizonColor: { value: new THREE.Color('#f4b592') },
        uSunColor: { value: new THREE.Color('#ffe0b5') },
        uSunDir: { value: new THREE.Vector3(-0.65, 0.28, -0.7).normalize() },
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
