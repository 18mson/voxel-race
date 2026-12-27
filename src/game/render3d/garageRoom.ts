import * as THREE from 'three';

export type GarageFocus = 'overview' | 'glass' | 'rim' | 'roof' | 'front' | 'rear' | 'side';

export interface GarageCameraPreset {
  yaw: number;
  pitch: number;
  distance: number;
  lookX: number;
  lookY: number;
  lookZ: number;
}

/**
 * Camera framing presets:
 * `overview` uses FOV ~35°, slightly high pitch, car facing 3/4 front-left,
 * positioned slightly below center at ~33% screen width.
 */
export const GARAGE_CAMERA_PRESETS: Record<GarageFocus, GarageCameraPreset> = {
  overview: { yaw: -0.68, pitch: 0.24, distance: 21.5, lookX: 0.0, lookY: 1.65, lookZ: 0.0 },
  glass: { yaw: -0.52, pitch: 0.34, distance: 8.6, lookX: 0.1, lookY: 0.85, lookZ: 0 },
  rim: { yaw: -1.38, pitch: 0.16, distance: 8.0, lookX: 0.45, lookY: 0.4, lookZ: 0 },
  roof: { yaw: -0.72, pitch: 0.54, distance: 8.8, lookX: -0.2, lookY: 0.95, lookZ: 0 },
  front: { yaw: -0.22, pitch: 0.22, distance: 8.2, lookX: 1.0, lookY: 0.5, lookZ: 0 },
  rear: { yaw: -2.74, pitch: 0.26, distance: 8.4, lookX: -1.0, lookY: 0.68, lookZ: 0 },
  side: { yaw: -1.54, pitch: 0.22, distance: 9.2, lookX: 0, lookY: 0.5, lookZ: 0 },
};

function flatMat(color: string): THREE.MeshLambertMaterial {
  return new THREE.MeshLambertMaterial({ color, flatShading: true });
}

function glowMat(color: string): THREE.MeshBasicMaterial {
  return new THREE.MeshBasicMaterial({ color });
}

function bloomHaloMat(color: string, opacity = 0.22): THREE.MeshBasicMaterial {
  return new THREE.MeshBasicMaterial({
    color,
    transparent: true,
    opacity,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
}

function addBoxProp(
  parent: THREE.Object3D,
  size: [number, number, number],
  pos: [number, number, number],
  mat: THREE.Material,
  castShadow = false,
): THREE.Mesh {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(size[0], size[1], size[2]), mat);
  mesh.position.set(pos[0], pos[1], pos[2]);
  mesh.castShadow = castShadow;
  mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}

/**
 * Bright voxel-style workshop garage bay matching the reference:
 * - Light grey concrete floor, cream-grey walls on all 4 sides with 2 green stripes,
 *   grey structural pillars, center rolling door
 * - Octagonal grey turntable with yellow-black hazard trim & edge lights
 * - Left: pegboard, red toolbox, red floor jack, tire stack, oil rack
 * - Right: pegboard, red tool cabinet, compressor
 * - Two hologram pedestals (blue lightning left, orange arrow right) with subtle additive bloom
 * - Overhead white neon bars + 2 checkered banners (InstancedMesh for 60 FPS)
 */
export function createGarageRoom(): { root: THREE.Group; turntable: THREE.Group } {
  const root = new THREE.Group();
  root.visible = false;

  const workshop = new THREE.Group();
  workshop.rotation.y = 2.25;
  root.add(workshop);

  const floorMat = flatMat('#8a929a');
  const floorGridMat = flatMat('#767e87');
  const wallMat = flatMat('#c9c5b8');
  const pillarMat = flatMat('#69737d');
  const steelMat = flatMat('#555f68');
  const shutterMat = flatMat('#9aa2aa');
  const shutterGrooveMat = flatMat('#7e8790');
  const tireMat = flatMat('#1b2026');
  const redMat = flatMat('#c9382e');
  const redDarkMat = flatMat('#99261e');
  const greenStripeMat = flatMat('#52b834');
  const yellowMat = flatMat('#f5c936');
  const whiteMat = flatMat('#f4f7fa');
  const silverMat = flatMat('#bcc5ce');
  const blueBottleMat = flatMat('#368ce8');

  const neonWhite = glowMat('#ffffff');
  const edgeLightMat = glowMat('#fff2c2');
  const cyanHoloMat = glowMat('#4de8ff');
  const orangeHoloMat = glowMat('#ff8f3d');
  const neonBloomMat = bloomHaloMat('#ffffff', 0.16);
  const cyanBloomMat = bloomHaloMat('#4de8ff', 0.24);
  const orangeBloomMat = bloomHaloMat('#ff8f3d', 0.24);

  const unitBox = new THREE.BoxGeometry(1, 1, 1);
  const dummy = new THREE.Object3D();

  // 1. Light grey concrete floor + subtle grid lines (InstancedMesh)
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(72, 68), floorMat);
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  root.add(floor);

  const gridCount = 17 + 15;
  const gridInst = new THREE.InstancedMesh(unitBox, floorGridMat, gridCount);
  gridInst.receiveShadow = true;
  let gi = 0;
  for (let gx = -32; gx <= 32; gx += 4) {
    dummy.position.set(gx, 0.008, 0);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(0.08, 0.015, 64);
    dummy.updateMatrix();
    gridInst.setMatrixAt(gi++, dummy.matrix);
  }
  for (let gz = -28; gz <= 28; gz += 4) {
    dummy.position.set(0, 0.008, gz);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(68, 0.015, 0.08);
    dummy.updateMatrix();
    gridInst.setMatrixAt(gi++, dummy.matrix);
  }
  gridInst.instanceMatrix.needsUpdate = true;
  root.add(gridInst);

  // 2. Octagonal grey turntable platform with yellow-black hazard trim & edge lights
  const turntable = new THREE.Group();
  root.add(turntable);

  const octBase = new THREE.Mesh(new THREE.CylinderGeometry(5.35, 5.65, 0.26, 8), pillarMat);
  octBase.rotation.y = Math.PI / 8;
  octBase.position.y = 0.13;
  octBase.receiveShadow = true;
  octBase.castShadow = true;
  turntable.add(octBase);

  const octDeck = new THREE.Mesh(new THREE.CylinderGeometry(4.75, 4.85, 0.08, 8), floorMat);
  octDeck.rotation.y = Math.PI / 8;
  octDeck.position.y = 0.28;
  octDeck.receiveShadow = true;
  turntable.add(octDeck);

  // Yellow-black hazard blocks & edge lights along the 8 octagon sides (InstancedMesh)
  const hazardCount = 8 * 4;
  const hazardInst = new THREE.InstancedMesh(unitBox, new THREE.MeshLambertMaterial({ flatShading: true }), hazardCount);
  const edgeLightsInst = new THREE.InstancedMesh(unitBox, edgeLightMat, 8);
  const yellowC = new THREE.Color('#f5c936');
  const blackC = new THREE.Color('#1f252c');
  let hi = 0;
  for (let side = 0; side < 8; side += 1) {
    const ang = (side / 8) * Math.PI * 2;
    const midR = 5.08;
    const tx = -Math.sin(ang);
    const tz = Math.cos(ang);
    for (let seg = 0; seg < 4; seg += 1) {
      const offset = (seg - 1.5) * 0.88;
      dummy.position.set(
        Math.cos(ang) * midR + tx * offset,
        0.28,
        Math.sin(ang) * midR + tz * offset,
      );
      dummy.rotation.set(0, -ang, 0);
      dummy.scale.set(0.28, 0.09, 0.82);
      dummy.updateMatrix();
      hazardInst.setMatrixAt(hi, dummy.matrix);
      hazardInst.setColorAt(hi, seg % 2 === 0 ? yellowC : blackC);
      hi += 1;
    }
    dummy.position.set(Math.cos(ang) * 5.45, 0.22, Math.sin(ang) * 5.45);
    dummy.rotation.set(0, -ang, 0);
    dummy.scale.set(0.14, 0.1, 1.15);
    dummy.updateMatrix();
    edgeLightsInst.setMatrixAt(side, dummy.matrix);
  }
  hazardInst.instanceMatrix.needsUpdate = true;
  if (hazardInst.instanceColor) hazardInst.instanceColor.needsUpdate = true;
  edgeLightsInst.instanceMatrix.needsUpdate = true;
  turntable.add(hazardInst, edgeLightsInst);

  // 3. Cream-grey walls on all 4 sides + two horizontal green stripes + grey pillars
  addBoxProp(workshop, [65, 16, 0.6], [0, 8, -30], wallMat);
  addBoxProp(workshop, [65, 16, 0.6], [0, 8, 30], wallMat);
  addBoxProp(workshop, [0.6, 16, 60], [-32, 8, 0], wallMat);
  addBoxProp(workshop, [0.6, 16, 60], [32, 8, 0], wallMat);

  for (const sy of [3.2, 5.6]) {
    addBoxProp(workshop, [64, 0.34, 0.12], [0, sy, -29.66], greenStripeMat);
    addBoxProp(workshop, [64, 0.34, 0.12], [0, sy, 29.66], greenStripeMat);
    addBoxProp(workshop, [0.12, 0.34, 59], [-31.66, sy, 0], greenStripeMat);
    addBoxProp(workshop, [0.12, 0.34, 59], [31.66, sy, 0], greenStripeMat);
  }

  const pillarPositions: [number, number][] = [
    [-26, -29.2], [-12.2, -29.2], [12.2, -29.2], [26, -29.2],
    [-26, 29.2], [-12.2, 29.2], [12.2, 29.2], [26, 29.2],
    [-31.2, -20], [-31.2, -8], [-31.2, 4], [-31.2, 16], [-31.2, 26],
    [31.2, -20], [31.2, -8], [31.2, 4], [31.2, 16], [31.2, 26],
  ];
  const pillarInst = new THREE.InstancedMesh(unitBox, pillarMat, pillarPositions.length);
  pillarInst.castShadow = true;
  pillarInst.receiveShadow = true;
  pillarPositions.forEach(([px, pz], idx) => {
    dummy.position.set(px, 7.5, pz);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(1.0, 15.0, 1.0);
    dummy.updateMatrix();
    pillarInst.setMatrixAt(idx, dummy.matrix);
  });
  pillarInst.instanceMatrix.needsUpdate = true;
  workshop.add(pillarInst);

  // Large center rolling door on back wall + InstancedMesh slats
  addBoxProp(workshop, [18.5, 9.6, 0.32], [0, 4.8, -29.54], shutterMat);
  addBoxProp(workshop, [19.4, 0.65, 0.55], [0, 9.8, -29.4], steelMat);
  const slatInst = new THREE.InstancedMesh(unitBox, shutterGrooveMat, 11);
  for (let s = 0; s < 11; s += 1) {
    dummy.position.set(0, 0.8 + s * 0.82, -29.34);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(18.0, 0.14, 0.12);
    dummy.updateMatrix();
    slatInst.setMatrixAt(s, dummy.matrix);
  }
  slatInst.instanceMatrix.needsUpdate = true;
  workshop.add(slatInst);

  // 4. Overhead white neon light bars (+ subtle additive bloom) & 2 checkered banners
  for (const [lx, lz, lw] of [
    [0, -8.5, 9.6],
    [-10.5, -5.5, 6.5],
    [10.5, -5.5, 6.5],
    [0, 1.5, 9.6],
  ] as const) {
    addBoxProp(workshop, [lw + 0.5, 0.28, 0.65], [lx, 10.6, lz], steelMat);
    addBoxProp(workshop, [lw, 0.16, 0.42], [lx, 10.4, lz], neonWhite);
    addBoxProp(workshop, [lw + 0.6, 0.5, 1.1], [lx, 10.25, lz], neonBloomMat);
  }

  const bannerCols = 8;
  const bannerRows = 3;
  const bannerInst = new THREE.InstancedMesh(
    unitBox,
    new THREE.MeshLambertMaterial({ flatShading: true }),
    2 * bannerCols * bannerRows,
  );
  let bi = 0;
  for (const bx of [-7.8, 7.8]) {
    for (let c = 0; c < bannerCols; c += 1) {
      for (let r = 0; r < bannerRows; r += 1) {
        dummy.position.set(bx - 2.1 + c * 0.6, 9.1 - r * 0.55, -11.5);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(0.58, 0.53, 0.12);
        dummy.updateMatrix();
        bannerInst.setMatrixAt(bi, dummy.matrix);
        bannerInst.setColorAt(bi, (c + r) % 2 === 0 ? whiteMat.color : blackC);
        bi += 1;
      }
    }
  }
  bannerInst.instanceMatrix.needsUpdate = true;
  if (bannerInst.instanceColor) bannerInst.instanceColor.needsUpdate = true;
  workshop.add(bannerInst);

  // 5. Left side props: pegboard + tools, red toolbox, red floor jack, tire stack, oil rack
  addBoxProp(workshop, [0.16, 2.4, 4.2], [-12.8, 3.8, -6.5], pillarMat, true);
  const leftTools = new THREE.InstancedMesh(unitBox, silverMat, 7);
  for (let t = 0; t < 7; t += 1) {
    dummy.position.set(-12.66, 3.9 + (t % 2) * 0.25, -8.0 + t * 0.5);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(0.08, 0.75 + (t % 3) * 0.22, 0.14);
    dummy.updateMatrix();
    leftTools.setMatrixAt(t, dummy.matrix);
  }
  leftTools.instanceMatrix.needsUpdate = true;
  workshop.add(leftTools);

  addBoxProp(workshop, [1.5, 2.1, 3.2], [-12.0, 1.05, -6.5], redMat, true);
  addBoxProp(workshop, [0.12, 1.7, 2.8], [-11.2, 1.05, -6.5], redDarkMat);
  addBoxProp(workshop, [1.3, 0.25, 2.8], [-12.0, 2.22, -6.5], steelMat);

  addBoxProp(workshop, [1.6, 0.26, 0.72], [-7.2, 0.18, -5.2], redMat, true);
  addBoxProp(workshop, [0.42, 0.26, 0.42], [-6.6, 0.34, -5.2], steelMat);
  const jackHandle = addBoxProp(workshop, [0.1, 1.7, 0.1], [-8.0, 0.95, -5.2], silverMat, true);
  jackHandle.rotation.z = 0.45;

  const tireGeo = new THREE.CylinderGeometry(0.72, 0.72, 0.46, 14);
  for (let ti = 0; ti < 4; ti += 1) {
    const tire = new THREE.Mesh(tireGeo, tireMat);
    tire.position.set(-10.2, 0.23 + ti * 0.46, -2.5);
    tire.castShadow = true;
    tire.receiveShadow = true;
    workshop.add(tire);
  }
  const leanTire = new THREE.Mesh(tireGeo, tireMat);
  leanTire.rotation.z = Math.PI * 0.38;
  leanTire.position.set(-9.1, 0.65, -2.2);
  leanTire.castShadow = true;
  workshop.add(leanTire);

  addBoxProp(workshop, [1.4, 3.6, 3.0], [-12.2, 1.8, -1.5], steelMat, true);
  const bottleInst = new THREE.InstancedMesh(unitBox, new THREE.MeshLambertMaterial({ flatShading: true }), 8);
  const bottleColors = [redMat.color, yellowMat.color, blueBottleMat.color, greenStripeMat.color];
  let boi = 0;
  for (const by of [1.2, 2.4]) {
    for (let bz = 0; bz < 4; bz += 1) {
      dummy.position.set(-12.2, by + 0.32, -2.5 + bz * 0.65);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(0.45, 0.62, 0.38);
      dummy.updateMatrix();
      bottleInst.setMatrixAt(boi, dummy.matrix);
      bottleInst.setColorAt(boi, bottleColors[boi % bottleColors.length]);
      boi += 1;
    }
  }
  bottleInst.instanceMatrix.needsUpdate = true;
  if (bottleInst.instanceColor) bottleInst.instanceColor.needsUpdate = true;
  workshop.add(bottleInst);

  // 6. Right side props: pegboard, red tool cabinet, compressor
  addBoxProp(workshop, [0.16, 2.4, 4.2], [12.8, 3.8, -6.5], pillarMat, true);
  const rightTools = new THREE.InstancedMesh(unitBox, silverMat, 7);
  for (let t = 0; t < 7; t += 1) {
    dummy.position.set(12.66, 3.9 + (t % 2) * 0.2, -8.0 + t * 0.5);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(0.08, 0.7 + (t % 3) * 0.25, 0.14);
    dummy.updateMatrix();
    rightTools.setMatrixAt(t, dummy.matrix);
  }
  rightTools.instanceMatrix.needsUpdate = true;
  workshop.add(rightTools);

  addBoxProp(workshop, [1.8, 3.8, 3.4], [11.8, 1.9, -6.5], redMat, true);
  addBoxProp(workshop, [0.14, 3.2, 2.9], [10.85, 1.9, -6.5], redDarkMat);
  addBoxProp(workshop, [1.85, 0.25, 3.5], [11.8, 3.85, -6.5], steelMat);

  const tank = new THREE.Mesh(new THREE.CylinderGeometry(0.68, 0.68, 2.4, 14), redMat);
  tank.rotation.x = Math.PI / 2;
  tank.position.set(10.6, 0.82, -2.0);
  tank.castShadow = true;
  tank.receiveShadow = true;
  workshop.add(tank);
  addBoxProp(workshop, [0.85, 0.65, 1.0], [10.6, 1.65, -2.0], steelMat, true);
  addBoxProp(workshop, [0.9, 0.28, 1.8], [10.6, 0.14, -2.0], pillarMat, true);

  // 7. Two hologram pedestals: blue lightning (left), orange arrow (right)
  const buildHologram = (
    x: number,
    z: number,
    glow: THREE.Material,
    bloom: THREE.Material,
    blocks: [number, number, number, number][],
  ) => {
    addBoxProp(workshop, [2.0, 0.36, 2.0], [x, 0.18, z], pillarMat, true);
    addBoxProp(workshop, [1.35, 0.1, 1.35], [x, 0.41, z], glow);
    for (const [bx, by, bw, bh] of blocks) {
      addBoxProp(workshop, [bw, bh, 0.22], [x + bx, 0.85 + by, z], glow);
    }
    addBoxProp(workshop, [1.9, 2.6, 0.6], [x, 1.85, z], bloom);
  };

  buildHologram(-6.0, -7.8, cyanHoloMat, cyanBloomMat, [
    [0.12, 1.8, 0.55, 0.45],
    [-0.1, 1.35, 0.72, 0.45],
    [0.0, 0.9, 0.95, 0.4],
    [0.15, 0.45, 0.65, 0.45],
    [-0.12, 0.05, 0.42, 0.42],
  ]);

  buildHologram(6.0, -7.8, orangeHoloMat, orangeBloomMat, [
    [0, 1.65, 0.45, 0.45],
    [0, 1.25, 0.95, 0.4],
    [0, 0.85, 1.4, 0.38],
    [0, 0.35, 0.55, 0.75],
  ]);

  // 8. Bright workshop lighting: hemisphere + warm key light from above with soft shadows
  const hemi = new THREE.HemisphereLight('#f4f9ff', '#7d838a', 1.35);
  root.add(hemi);

  const keyLight = new THREE.DirectionalLight('#fff2d6', 2.0);
  keyLight.position.set(10, 18, 12);
  keyLight.castShadow = true;
  keyLight.shadow.mapSize.set(1024, 1024);
  keyLight.shadow.camera.left = -18;
  keyLight.shadow.camera.right = 18;
  keyLight.shadow.camera.top = 18;
  keyLight.shadow.camera.bottom = -18;
  keyLight.shadow.camera.near = 1;
  keyLight.shadow.camera.far = 55;
  keyLight.shadow.bias = -0.0005;
  root.add(keyLight);

  const fillLight = new THREE.DirectionalLight('#dceeff', 0.65);
  fillLight.position.set(-14, 10, -8);
  root.add(fillLight);

  return { root, turntable };
}
