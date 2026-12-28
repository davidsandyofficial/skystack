import * as THREE from 'three';

/**
 * Builds a crisp architectural chamfered unit slab ([-0.5, 0.5] on X, Y, Z).
 * - True 45-degree beveled edges catch sunlight on the top arris and form a
 *   natural recessed shadow reveal between stacked floors.
 * - Baked subtle isometric face-value vertex colors reinforce readability across
 *   all biomes without relying on harsh black wireframe outlines.
 */
export function createBeveledSlabGeometry(
  bx = 0.022,
  by = 0.075,
  bz = 0.022
): THREE.BufferGeometry {
  // Build via a 2D rounded-chamfer rectangle extruded along Y, with bevels.
  // Inner core extends to (0.5 - bx, 0.5 - bz) and bevel adds bx/bz horizontally, by vertically.
  const hx = 0.5 - bx;
  const hz = 0.5 - bz;
  const hy = 0.5 - by;

  // Build exact flat-shaded chamfered cuboid (6 main faces + 12 edge chamfers + 8 corner tris)
  // so every face has crisp normals, clean UVs, and zero UV distortion.
  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const colors: number[] = [];

  const tmpA = new THREE.Vector3();
  const tmpB = new THREE.Vector3();
  const tmpN = new THREE.Vector3();

  const pushTri = (
    p0: [number, number, number],
    p1: [number, number, number],
    p2: [number, number, number],
    uv0: [number, number],
    uv1: [number, number],
    uv2: [number, number],
    shade: number
  ) => {
    tmpA.set(p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2]);
    tmpB.set(p2[0] - p0[0], p2[1] - p0[1], p2[2] - p0[2]);
    tmpN.crossVectors(tmpA, tmpB).normalize();

    positions.push(...p0, ...p1, ...p2);
    normals.push(tmpN.x, tmpN.y, tmpN.z, tmpN.x, tmpN.y, tmpN.z, tmpN.x, tmpN.y, tmpN.z);
    uvs.push(...uv0, ...uv1, ...uv2);
    colors.push(shade, shade, shade, shade, shade, shade, shade, shade, shade);
  };

  const pushQuad = (
    p0: [number, number, number],
    p1: [number, number, number],
    p2: [number, number, number],
    p3: [number, number, number],
    u0: [number, number],
    u1: [number, number],
    u2: [number, number],
    u3: [number, number],
    shade: number
  ) => {
    pushTri(p0, p1, p2, u0, u1, u2, shade);
    pushTri(p0, p2, p3, u0, u2, u3, shade);
  };

  // Helper to get the 3 inset vertices around each corner (sx, sy, sz in {-1, 1})
  // vY lies on the Y=sy*0.5 face; vX lies on X=sx*0.5; vZ lies on Z=sz*0.5
  const cY = (sx: number, sy: number, sz: number): [number, number, number] => [sx * hx, sy * 0.5, sz * hz];
  const cX = (sx: number, sy: number, sz: number): [number, number, number] => [sx * 0.5, sy * hy, sz * hz];
  const cZ = (sx: number, sy: number, sz: number): [number, number, number] => [sx * hx, sy * hy, sz * 0.5];

  // 1. Top (+Y) & Bottom (-Y) main faces
  pushQuad(
    cY(-1, 1, 1), cY(1, 1, 1), cY(1, 1, -1), cY(-1, 1, -1),
    [0.05, 0.05], [0.95, 0.05], [0.95, 0.95], [0.05, 0.95],
    1.0
  );
  pushQuad(
    cY(-1, -1, -1), cY(1, -1, -1), cY(1, -1, 1), cY(-1, -1, 1),
    [0.05, 0.05], [0.95, 0.05], [0.95, 0.95], [0.05, 0.95],
    0.45
  );

  // 2. Four vertical side faces (+X lit, -X, +Z shaded, -Z)
  // +X (lit side facing right-front of isometric camera)
  pushQuad(
    cX(1, -1, 1), cX(1, -1, -1), cX(1, 1, -1), cX(1, 1, 1),
    [0.05, 0.1], [0.95, 0.1], [0.95, 0.9], [0.05, 0.9],
    0.86
  );
  // -X
  pushQuad(
    cX(-1, -1, -1), cX(-1, -1, 1), cX(-1, 1, 1), cX(-1, 1, -1),
    [0.05, 0.1], [0.95, 0.1], [0.95, 0.9], [0.05, 0.9],
    0.62
  );
  // +Z (cooler shaded side facing left-front of isometric camera)
  pushQuad(
    cZ(-1, -1, 1), cZ(1, -1, 1), cZ(1, 1, 1), cZ(-1, 1, 1),
    [0.05, 0.1], [0.95, 0.1], [0.95, 0.9], [0.05, 0.9],
    0.58
  );
  // -Z
  pushQuad(
    cZ(1, -1, -1), cZ(-1, -1, -1), cZ(-1, 1, -1), cZ(1, 1, -1),
    [0.05, 0.1], [0.95, 0.1], [0.95, 0.9], [0.05, 0.9],
    0.54
  );

  // 3. Top 4 beveled arris strips (bright sunlit edge highlight!)
  // Top +X
  pushQuad(cX(1, 1, 1), cX(1, 1, -1), cY(1, 1, -1), cY(1, 1, 1), [0, 0], [1, 0], [1, 0.08], [0, 0.08], 1.06);
  // Top -X
  pushQuad(cX(-1, 1, -1), cX(-1, 1, 1), cY(-1, 1, 1), cY(-1, 1, -1), [0, 0], [1, 0], [1, 0.08], [0, 0.08], 0.92);
  // Top +Z
  pushQuad(cZ(-1, 1, 1), cZ(1, 1, 1), cY(1, 1, 1), cY(-1, 1, 1), [0, 0], [1, 0], [1, 0.08], [0, 0.08], 0.96);
  // Top -Z
  pushQuad(cZ(1, 1, -1), cZ(-1, 1, -1), cY(-1, 1, -1), cY(1, 1, -1), [0, 0], [1, 0], [1, 0.08], [0, 0.08], 0.88);

  // 4. Bottom 4 beveled strips (creates crisp natural shadow-seam / mortar reveal between courses)
  // Bottom +X
  pushQuad(cY(1, -1, 1), cY(1, -1, -1), cX(1, -1, -1), cX(1, -1, 1), [0, 0], [1, 0], [1, 0.08], [0, 0.08], 0.44);
  // Bottom -X
  pushQuad(cY(-1, -1, -1), cY(-1, -1, 1), cX(-1, -1, 1), cX(-1, -1, -1), [0, 0], [1, 0], [1, 0.08], [0, 0.08], 0.36);
  // Bottom +Z
  pushQuad(cY(-1, -1, 1), cY(1, -1, 1), cZ(1, -1, 1), cZ(-1, -1, 1), [0, 0], [1, 0], [1, 0.08], [0, 0.08], 0.38);
  // Bottom -Z
  pushQuad(cY(1, -1, -1), cY(-1, -1, -1), cZ(-1, -1, -1), cZ(1, -1, -1), [0, 0], [1, 0], [1, 0.08], [0, 0.08], 0.34);

  // 5. Four vertical corner chamfers
  // (+X, +Z) — front corner facing camera directly!
  pushQuad(cZ(1, -1, 1), cX(1, -1, 1), cX(1, 1, 1), cZ(1, 1, 1), [0, 0], [0.08, 0], [0.08, 1], [0, 1], 0.78);
  // (+X, -Z)
  pushQuad(cX(1, -1, -1), cZ(1, -1, -1), cZ(1, 1, -1), cX(1, 1, -1), [0, 0], [0.08, 0], [0.08, 1], [0, 1], 0.72);
  // (-X, -Z)
  pushQuad(cZ(-1, -1, -1), cX(-1, -1, -1), cX(-1, 1, -1), cZ(-1, 1, -1), [0, 0], [0.08, 0], [0.08, 1], [0, 1], 0.56);
  // (-X, +Z)
  pushQuad(cX(-1, -1, 1), cZ(-1, -1, 1), cZ(-1, 1, 1), cX(-1, 1, 1), [0, 0], [0.08, 0], [0.08, 1], [0, 1], 0.64);

  // 6. Eight corner bevel triangles
  const corners: Array<[number, number, number, number]> = [
    [ 1,  1,  1, 1.02],
    [ 1,  1, -1, 0.98],
    [-1,  1, -1, 0.90],
    [-1,  1,  1, 0.94],
    [ 1, -1,  1, 0.44],
    [ 1, -1, -1, 0.40],
    [-1, -1, -1, 0.35],
    [-1, -1,  1, 0.38],
  ];
  for (const [sx, sy, sz, shade] of corners) {
    const pY = cY(sx, sy, sz);
    const pX = cX(sx, sy, sz);
    const pZ = cZ(sx, sy, sz);
    // Winding order so normal points outward (dot with (sx, sy, sz) > 0)
    tmpA.set(pX[0] - pY[0], pX[1] - pY[1], pX[2] - pY[2]);
    tmpB.set(pZ[0] - pY[0], pZ[1] - pY[1], pZ[2] - pY[2]);
    tmpN.crossVectors(tmpA, tmpB);
    if (tmpN.x * sx + tmpN.y * sy + tmpN.z * sz >= 0) {
      pushTri(pY, pX, pZ, [0.5, 0.5], [0.55, 0.5], [0.5, 0.55], shade);
    } else {
      pushTri(pY, pZ, pX, [0.5, 0.5], [0.5, 0.55], [0.55, 0.5], shade);
    }
  }

  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geom.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geom.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geom.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geom.computeBoundingSphere();
  return geom;
}
