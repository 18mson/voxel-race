import * as THREE from 'three';
import { curvatureAt, nearestOnTrack, sampleAtDistance } from '../../track/geometry';
import type { Track } from '../../types';
import { mulberry32 } from '../../utils';
import type { VoxelGrid } from '../../voxel/grid';
import { ROAD_Y, WORLD_SCALE, toSceneX, toSceneZ } from '../constants';
import { mergeColoredBoxes, type ColoredBoxSpec } from './meshUtils';

function cyclicDistDiff(a: number, b: number, length: number): number {
  let d = Math.abs(a - b) % length;
  if (d > length * 0.5) d = length - d;
  return d;
}

function isNearJump(track: Track, s: number): boolean {
  if (!track.transitions) return false;
  for (const t of track.transitions) {
    if (t.kind !== 'ramp') continue;
    const len = track.length;
    const lo = (t.startS - 36 + len) % len;
    const hi = (t.endS + 48) % len;
    if (lo <= hi) {
      if (s >= lo && s <= hi) return true;
    } else if (s >= lo || s <= hi) {
      return true;
    }
  }
  return false;
}

function isCrossingZone(track: Track, wx: number, wy: number, s: number): boolean {
  const hit = nearestOnTrack(track, wx, wy);
  return cyclicDistDiff(hit.s, s, track.length) > 160 && hit.distance < 120;
}

function createChainLinkTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 16;
  canvas.height = 16;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, 16, 16);
    ctx.fillStyle = '#aebac7';
    for (let y = 0; y < 16; y += 1) {
      for (let x = 0; x < 16; x += 1) {
        if ((x + y) % 4 === 0 || (x - y + 16) % 4 === 0 || y === 0 || y === 15) {
          ctx.fillRect(x, y, 1, 1);
        }
      }
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.NearestFilter;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 2);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function buildStartGantry(track: Track, grid: VoxelGrid): THREE.Mesh {
  const s0 = sampleAtDistance(track, 0);
  const yaw = Math.atan2(s0.ty, s0.tx);
  const groundZ = grid.groundHeightForWorld(s0.x, s0.y, track.samples[s0.index]?.z ?? 4);
  const spanHalf = (track.width * 0.5 + track.shoulder + 8) * WORLD_SCALE;
  const colW = 1.9;
  const beamY = 12.6;
  const beamH = 2.6;
  const boxes: ColoredBoxSpec[] = [];

  for (const side of [-1, 1] as const) {
    const zPos = side * spanHalf;
    boxes.push({ w: colW, h: beamY + 1.2, d: colW, x: 0, y: (beamY + 1.2) * 0.5 - 0.5, z: zPos, color: '#45515e' });
    boxes.push({ w: colW + 0.5, h: 1.2, d: colW + 0.5, x: 0, y: 0.4, z: zPos, color: '#2b343f' });
    const innerZ = zPos - side * (colW * 0.5 + 0.16);
    boxes.push({ w: 0.9, h: beamY * 0.72, d: 0.28, x: 0, y: beamY * 0.48, z: innerZ, color: '#44d648' });
    boxes.push({ w: 0.45, h: beamY * 0.45, d: 0.34, x: 0, y: beamY * 0.52, z: innerZ, color: '#47e5ff' });
  }

  const beamSpan = spanHalf * 2 + colW;
  boxes.push({ w: 2.0, h: beamH, d: beamSpan, x: 0, y: beamY, z: 0, color: '#2d3744' });
  boxes.push({ w: 2.25, h: 0.42, d: beamSpan + 0.6, x: 0, y: beamY + beamH * 0.5 + 0.18, z: 0, color: '#54d848' });
  boxes.push({ w: 2.25, h: 0.36, d: beamSpan + 0.6, x: 0, y: beamY - beamH * 0.5 - 0.16, z: 0, color: '#54d848' });

  const cols = 16;
  const rows = 3;
  const tileD = (beamSpan - 6) / cols;
  const tileH = (beamH - 0.5) / rows;
  for (let c = 0; c < cols; c += 1) {
    for (let r = 0; r < rows; r += 1) {
      const z = -((cols - 1) * 0.5 - c) * tileD;
      const y = beamY - ((rows - 1) * 0.5 - r) * tileH;
      const isWhite = (c + r) % 2 === 0;
      boxes.push({ w: 2.18, h: tileH * 0.94, d: tileD * 0.94, x: 0, y, z, color: isWhite ? '#f5f8fa' : '#1b222c' });
    }
  }

  for (const lz of [-3.4, -1.15, 1.15, 3.4]) {
    boxes.push({ w: 1.4, h: 0.95, d: 1.25, x: 0, y: beamY - beamH * 0.5 - 0.72, z: lz, color: '#1b222c' });
    boxes.push({ w: 1.5, h: 0.55, d: 0.8, x: 0, y: beamY - beamH * 0.5 - 0.76, z: lz, color: '#ef4444' });
  }

  const mesh = mergeColoredBoxes(boxes, { name: 'city-start-gantry', castShadow: true, receiveShadow: true });
  mesh.position.set(toSceneX(s0.x), ROAD_Y + groundZ * WORLD_SCALE, toSceneZ(s0.y));
  mesh.rotation.y = -yaw;
  return mesh;
}

function buildGrandstands(
  track: Track,
  grid: VoxelGrid,
  rand: () => number,
): { structureMesh: THREE.Mesh; spectatorsMesh: THREE.InstancedMesh } {
  const s0 = sampleAtDistance(track, 0);
  const northSign = s0.ny < 0 ? 1 : -1;
  const standOffsets = [
    { dist: track.length - 135, lateral: northSign * 138 },
    { dist: 165, lateral: northSign * 138 },
  ];

  const structureBoxes: ColoredBoxSpec[] = [];
  const spectatorMatrices: THREE.Matrix4[] = [];
  const spectatorColors: THREE.Color[] = [];
  const shirtPalette = [
    '#ef4444', '#3b82f6', '#facc15', '#22c55e',
    '#f97316', '#ec4899', '#e2e8f0', '#38bdf8',
  ];

  const dummy = new THREE.Object3D();
  const S = WORLD_SCALE;
  const standLen = 210 * S;
  const standDepth = 72 * S;
  const tiers = 5;
  const tierH = 1.65;
  const tierD = standDepth / tiers;

  for (const cfg of standOffsets) {
    const sample = sampleAtDistance(track, cfg.dist);
    const wx = sample.x + sample.nx * cfg.lateral;
    const wy = sample.y + sample.ny * cfg.lateral;
    const groundZ = grid.groundHeightForWorld(wx, wy, track.samples[sample.index]?.z ?? 4);
    const baseSceneX = toSceneX(wx);
    const baseSceneY = ROAD_Y + groundZ * S;
    const baseSceneZ = toSceneZ(wy);

    const yaw = Math.atan2(sample.ty, sample.tx);
    const cosY = Math.cos(yaw);
    const sinY = Math.sin(yaw);
    const outX = sample.nx * Math.sign(cfg.lateral);
    const outZ = sample.ny * Math.sign(cfg.lateral);
    const isEastWest = Math.abs(cosY) > Math.abs(sinY);

    const toWorld = (lx: number, ly: number, lz: number) => ({
      x: baseSceneX + cosY * lx + outX * lz,
      y: baseSceneY + ly,
      z: baseSceneZ + sinY * lx + outZ * lz,
    });

    for (let t = 0; t < tiers; t += 1) {
      const lz = -standDepth * 0.5 + (t + 0.5) * tierD;
      const p = toWorld(0, tierH * (t + 0.5), lz);
      structureBoxes.push({
        w: isEastWest ? standLen : tierD,
        h: tierH * (t + 1),
        d: isEastWest ? tierD : standLen,
        x: p.x,
        y: baseSceneY + tierH * (t + 1) * 0.5,
        z: p.z,
        color: t % 2 === 0 ? '#cbd5e1' : '#94a3b8',
      });

      const cols = 22;
      for (let c = 0; c < cols; c += 1) {
        if (rand() < 0.14) continue;
        const lx = -standLen * 0.46 + (c / (cols - 1)) * (standLen * 0.92) + (rand() - 0.5) * 0.6;
        const sp = toWorld(lx, tierH * (t + 1) + 0.62, lz);
        dummy.position.set(sp.x, sp.y, sp.z);
        dummy.rotation.set(0, -yaw, 0);
        dummy.scale.set(0.75, 1.15, 0.65);
        dummy.updateMatrix();
        spectatorMatrices.push(dummy.matrix.clone());
        spectatorColors.push(new THREE.Color(shirtPalette[Math.floor(rand() * shirtPalette.length)]));
      }
    }

    const frontP = toWorld(0, 1.1, -standDepth * 0.5 - 0.4);
    structureBoxes.push({
      w: isEastWest ? standLen + 0.8 : 0.7,
      h: 2.2,
      d: isEastWest ? 0.7 : standLen + 0.8,
      x: frontP.x,
      y: frontP.y,
      z: frontP.z,
      color: '#dc2626',
    });

    const roofY = tiers * tierH + 4.2;
    const roofP = toWorld(0, roofY, 0.8);
    structureBoxes.push({
      w: isEastWest ? standLen + 2.4 : standDepth + 3.2,
      h: 0.9,
      d: isEastWest ? standDepth + 3.2 : standLen + 2.4,
      x: roofP.x,
      y: roofP.y,
      z: roofP.z,
      color: '#475569',
    });

    for (const lx of [-standLen * 0.46, 0, standLen * 0.46]) {
      for (const lz of [-standDepth * 0.42, standDepth * 0.44]) {
        const pp = toWorld(lx, roofY * 0.5, lz);
        structureBoxes.push({ w: 0.9, h: roofY, d: 0.9, x: pp.x, y: pp.y, z: pp.z, color: '#64748b' });
      }
    }

    for (const fx of [-standLen * 0.28, standLen * 0.28]) {
      const poleP = toWorld(fx, roofY + 2.4, -standDepth * 0.25);
      structureBoxes.push({ w: 0.35, h: 4.8, d: 0.35, x: poleP.x, y: poleP.y, z: poleP.z, color: '#e2e8f0' });
      for (let fc = 0; fc < 4; fc += 1) {
        for (let fr = 0; fr < 2; fr += 1) {
          const flagP = toWorld(fx + 0.6 + fc * 0.9, roofY + 3.8 + fr * 0.75, -standDepth * 0.25);
          structureBoxes.push({
            w: isEastWest ? 0.9 : 0.25,
            h: 0.75,
            d: isEastWest ? 0.25 : 0.9,
            x: flagP.x,
            y: flagP.y,
            z: flagP.z,
            color: (fc + fr) % 2 === 0 ? '#f8fafc' : '#0f172a',
          });
        }
      }
    }
  }

  const structureMesh = mergeColoredBoxes(structureBoxes, {
    name: 'city-grandstands',
    castShadow: true,
    receiveShadow: true,
  });

  const specGeo = new THREE.BoxGeometry(1, 1, 1);
  const specMat = new THREE.MeshLambertMaterial({ color: '#ffffff', flatShading: true });
  const spectatorsMesh = new THREE.InstancedMesh(specGeo, specMat, spectatorMatrices.length);
  spectatorsMesh.name = 'city-spectators';
  spectatorsMesh.castShadow = false;
  spectatorsMesh.receiveShadow = true;
  for (let i = 0; i < spectatorMatrices.length; i += 1) {
    spectatorsMesh.setMatrixAt(i, spectatorMatrices[i]);
    spectatorsMesh.setColorAt(i, spectatorColors[i]);
  }
  spectatorsMesh.instanceMatrix.needsUpdate = true;
  if (spectatorsMesh.instanceColor) spectatorsMesh.instanceColor.needsUpdate = true;

  return { structureMesh, spectatorsMesh };
}

function buildHorizonBridge(): THREE.Mesh {
  const zScene = toSceneZ(-180);
  const xStart = toSceneX(120);
  const xEnd = toSceneX(3080);
  const span = xEnd - xStart;
  const xMid = (xStart + xEnd) * 0.5;
  const deckY = ROAD_Y + 26;
  const boxes: ColoredBoxSpec[] = [];

  boxes.push({ w: span, h: 2.8, d: 14, x: xMid, y: deckY, z: zScene, color: '#64748b' });
  boxes.push({ w: span, h: 1.2, d: 15.2, x: xMid, y: deckY + 1.8, z: zScene, color: '#cbd5e1' });

  const pierXs = [xStart + span * 0.1, xStart + span * 0.22, xStart + span * 0.78, xStart + span * 0.9];
  for (const px of pierXs) {
    boxes.push({ w: 4.5, h: deckY + 6, d: 10, x: px, y: (deckY - 6) * 0.5, z: zScene, color: '#94a3b8' });
  }

  const pylonXs = [xStart + span * 0.34, xStart + span * 0.66];
  const towerH = 66;
  for (const px of pylonXs) {
    for (const pz of [zScene - 6.5, zScene + 6.5]) {
      boxes.push({ w: 4.8, h: towerH, d: 4.2, x: px, y: towerH * 0.5 - 4, z: pz, color: '#7b8fa6' });
    }
    boxes.push({ w: 4.2, h: 3.5, d: 16, x: px, y: deckY + 20, z: zScene, color: '#94a3b8' });
    boxes.push({ w: 4.2, h: 3.8, d: 16, x: px, y: towerH - 6, z: zScene, color: '#cbd5e1' });
  }

  const steps = 36;
  for (let i = 0; i <= steps; i += 1) {
    const u = i / steps;
    const cx = xStart + u * span;
    let cableY = deckY + 6;
    if (u < 0.34) {
      const t = u / 0.34;
      cableY = deckY + 4 + t * t * (towerH - 6 - (deckY + 4));
    } else if (u <= 0.66) {
      const t = (u - 0.34) / 0.32 - 0.5;
      cableY = deckY + 10 + t * t * 4 * (towerH - 6 - (deckY + 10));
    } else {
      const t = (1 - u) / 0.34;
      cableY = deckY + 4 + t * t * (towerH - 6 - (deckY + 4));
    }
    for (const pz of [zScene - 6.5, zScene + 6.5]) {
      boxes.push({ w: span / steps + 1.2, h: 1.5, d: 1.4, x: cx, y: cableY, z: pz, color: '#e2e8f0' });
      if (i % 2 === 0 && cableY > deckY + 3) {
        const hangerH = cableY - deckY;
        boxes.push({ w: 0.7, h: hangerH, d: 0.7, x: cx, y: deckY + hangerH * 0.5, z: pz, color: '#cbd5e1' });
      }
    }
  }

  return mergeColoredBoxes(boxes, { name: 'city-horizon-bridge', castShadow: false, receiveShadow: false });
}

export function createCrownlineCityDecor(track: Track, grid: VoxelGrid): THREE.Group {
  const group = new THREE.Group();
  group.name = 'crownline-city-decor';
  const rand = mulberry32(202607);
  const dummy = new THREE.Object3D();
  const S = WORLD_SCALE;

  // 1. Red-white curbs on corners + sand shoulder strips on outer edges
  const curbMatrices: THREE.Matrix4[] = [];
  const curbColors: THREE.Color[] = [];
  const sandMatrices: THREE.Matrix4[] = [];
  const redCol = new THREE.Color('#e12b26');
  const whiteCol = new THREE.Color('#f4f7fb');
  const curbStep = 8;
  const curbLat = track.width * 0.5 + 3.5;
  const sandLat = track.width * 0.5 + 14.5;
  let curbIndex = 0;

  for (let s = 0; s < track.length; s += curbStep) {
    const curv = Math.abs(curvatureAt(track, s, 64));
    const sample = sampleAtDistance(track, s);
    const yaw = Math.atan2(sample.ty, sample.tx);
    const baseZ = track.samples[sample.index]?.z ?? 4;
    const nearStart = s < 520 || s > track.length - 480;

    if ((curv >= 0.0014 || nearStart) && !isNearJump(track, s)) {
      for (const side of [-1, 1] as const) {
        const sx = sample.x + sample.nx * side * sandLat;
        const sy = sample.y + sample.ny * side * sandLat;
        if (!isCrossingZone(track, sx, sy, s)) {
          const sgz = grid.groundHeightForWorld(sx, sy, baseZ);
          dummy.position.set(toSceneX(sx), ROAD_Y + sgz * S + 0.02, toSceneZ(sy));
          dummy.rotation.set(0, -yaw, 0);
          dummy.scale.set(curbStep * S * 1.05, 0.14, 3.2);
          dummy.updateMatrix();
          sandMatrices.push(dummy.matrix.clone());
        }
      }
    }

    if (curv < 0.0014 || isNearJump(track, s)) continue;

    for (const side of [-1, 1] as const) {
      const wx = sample.x + sample.nx * side * curbLat;
      const wy = sample.y + sample.ny * side * curbLat;
      if (isCrossingZone(track, wx, wy, s)) continue;
      const gz = grid.groundHeightForWorld(wx, wy, baseZ);
      dummy.position.set(toSceneX(wx), ROAD_Y + gz * S + 0.08, toSceneZ(wy));
      dummy.rotation.set(0, -yaw, 0);
      dummy.scale.set(curbStep * S * 0.96, 0.24, 1.35);
      dummy.updateMatrix();
      curbMatrices.push(dummy.matrix.clone());
      curbColors.push(curbIndex % 2 === 0 ? redCol : whiteCol);
    }
    curbIndex += 1;
  }

  if (sandMatrices.length > 0) {
    const sandGeo = new THREE.BoxGeometry(1, 1, 1);
    const sandMat = new THREE.MeshLambertMaterial({ color: '#e2c585', flatShading: true });
    const sandMesh = new THREE.InstancedMesh(sandGeo, sandMat, sandMatrices.length);
    sandMesh.name = 'city-sand-edges';
    sandMesh.receiveShadow = true;
    for (let i = 0; i < sandMatrices.length; i += 1) sandMesh.setMatrixAt(i, sandMatrices[i]);
    sandMesh.instanceMatrix.needsUpdate = true;
    group.add(sandMesh);
  }

  if (curbMatrices.length > 0) {
    const curbGeo = new THREE.BoxGeometry(1, 1, 1);
    const curbMat = new THREE.MeshLambertMaterial({ color: '#ffffff', flatShading: true });
    const curbMesh = new THREE.InstancedMesh(curbGeo, curbMat, curbMatrices.length);
    curbMesh.name = 'city-curbs';
    curbMesh.receiveShadow = true;
    for (let i = 0; i < curbMatrices.length; i += 1) {
      curbMesh.setMatrixAt(i, curbMatrices[i]);
      curbMesh.setColorAt(i, curbColors[i]);
    }
    curbMesh.instanceMatrix.needsUpdate = true;
    if (curbMesh.instanceColor) curbMesh.instanceColor.needsUpdate = true;
    group.add(curbMesh);
  }

  // 2. Guardrails & chain-link fences along shoulders
  const railMatrices: THREE.Matrix4[] = [];
  const postMatrices: THREE.Matrix4[] = [];
  const fenceMatrices: THREE.Matrix4[] = [];
  const segStep = 14;
  const railLat = track.width * 0.5 + track.shoulder + 2.0;
  const fenceLat = railLat + 2.4;

  for (let s = 0; s < track.length; s += segStep) {
    if (isNearJump(track, s)) continue;
    const sample = sampleAtDistance(track, s);
    const yaw = Math.atan2(sample.ty, sample.tx);
    const baseZ = track.samples[sample.index]?.z ?? 4;
    const nearStartStraight = s < 420 || s > track.length - 420;
    const curv = Math.abs(curvatureAt(track, s, 64));

    for (const side of [-1, 1] as const) {
      const wx = sample.x + sample.nx * side * railLat;
      const wy = sample.y + sample.ny * side * railLat;
      if (isCrossingZone(track, wx, wy, s)) continue;
      const gz = grid.groundHeightForWorld(wx, wy, baseZ);
      const sceneY = ROAD_Y + gz * S;

      dummy.position.set(toSceneX(wx), sceneY + 0.65, toSceneZ(wy));
      dummy.rotation.set(0, -yaw, 0);
      dummy.scale.set(segStep * S * 1.02, 0.42, 0.24);
      dummy.updateMatrix();
      railMatrices.push(dummy.matrix.clone());

      dummy.position.set(toSceneX(wx), sceneY + 0.48, toSceneZ(wy));
      dummy.scale.set(0.28, 0.96, 0.34);
      dummy.updateMatrix();
      postMatrices.push(dummy.matrix.clone());

      if (nearStartStraight || curv > 0.0022) {
        const fx = sample.x + sample.nx * side * fenceLat;
        const fy = sample.y + sample.ny * side * fenceLat;
        dummy.position.set(toSceneX(fx), sceneY + 1.35, toSceneZ(fy));
        dummy.rotation.set(0, -yaw, 0);
        dummy.scale.set(segStep * S * 1.02, 1.85, 1);
        dummy.updateMatrix();
        fenceMatrices.push(dummy.matrix.clone());
      }
    }
  }

  if (railMatrices.length > 0) {
    const boxGeo = new THREE.BoxGeometry(1, 1, 1);
    const railMat = new THREE.MeshLambertMaterial({ color: '#c4ced9', flatShading: true });
    const railMesh = new THREE.InstancedMesh(boxGeo, railMat, railMatrices.length);
    railMesh.name = 'city-guardrails';
    railMesh.castShadow = true;
    railMesh.receiveShadow = true;
    for (let i = 0; i < railMatrices.length; i += 1) railMesh.setMatrixAt(i, railMatrices[i]);
    railMesh.instanceMatrix.needsUpdate = true;
    group.add(railMesh);

    const postMat = new THREE.MeshLambertMaterial({ color: '#475569', flatShading: true });
    const postMesh = new THREE.InstancedMesh(boxGeo, postMat, postMatrices.length);
    postMesh.name = 'city-guardrail-posts';
    for (let i = 0; i < postMatrices.length; i += 1) postMesh.setMatrixAt(i, postMatrices[i]);
    postMesh.instanceMatrix.needsUpdate = true;
    group.add(postMesh);
  }

  if (fenceMatrices.length > 0) {
    const fenceGeo = new THREE.PlaneGeometry(1, 1);
    const fenceTex = createChainLinkTexture();
    const fenceMat = new THREE.MeshLambertMaterial({
      map: fenceTex,
      alphaTest: 0.45,
      side: THREE.DoubleSide,
      flatShading: true,
    });
    const fenceMesh = new THREE.InstancedMesh(fenceGeo, fenceMat, fenceMatrices.length);
    fenceMesh.name = 'city-chainlink-fences';
    for (let i = 0; i < fenceMatrices.length; i += 1) fenceMesh.setMatrixAt(i, fenceMatrices[i]);
    fenceMesh.instanceMatrix.needsUpdate = true;
    group.add(fenceMesh);
  }

  // 3. Checkered start gantry
  group.add(buildStartGantry(track, grid));

  // 4. Two grandstands filled with spectators
  const stands = buildGrandstands(track, grid, rand);
  group.add(stands.structureMesh);
  group.add(stands.spectatorsMesh);

  // 5. Palm trees (16+ visible around start/finish & curves, clear of grandstands)
  const trunkMatrices: THREE.Matrix4[] = [];
  const frondMatrices: THREE.Matrix4[] = [];
  const frondColors: THREE.Color[] = [];
  const frondPalette = [new THREE.Color('#3ca334'), new THREE.Color('#52bc43'), new THREE.Color('#2f8c2a')];

  const addPalm = (wx: number, wy: number, heightScale: number) => {
    const hit = nearestOnTrack(track, wx, wy);
    if (hit.distance < 102) return;
    if (wy > 2080 && wy < 2300 && wx > 800 && wx < 1380) return;
    const gz = grid.groundHeightForWorld(wx, wy, 4);
    if (gz <= 0.5) return;
    const sx = toSceneX(wx);
    const sy = ROAD_Y + gz * S;
    const sz = toSceneZ(wy);
    const leanX = (rand() - 0.5) * 0.4;
    const leanZ = (rand() - 0.5) * 0.4;

    const segs = 4;
    const segH = 1.65 * heightScale;
    for (let k = 0; k < segs; k += 1) {
      dummy.position.set(sx + leanX * k * 0.45, sy + segH * (k + 0.5), sz + leanZ * k * 0.45);
      dummy.rotation.set(0, rand() * 0.4, 0);
      const taper = 1 - k * 0.12;
      dummy.scale.set(0.85 * taper, segH, 0.85 * taper);
      dummy.updateMatrix();
      trunkMatrices.push(dummy.matrix.clone());
    }

    const crownX = sx + leanX * 1.5;
    const crownY = sy + segs * segH + 0.2;
    const crownZ = sz + leanZ * 1.5;
    for (let f = 0; f < 5; f += 1) {
      const ang = (f / 5) * Math.PI * 2 + rand() * 0.35;
      dummy.position.set(crownX + Math.cos(ang) * 1.55, crownY + 0.25, crownZ + Math.sin(ang) * 1.55);
      dummy.rotation.set(0.22, -ang, 0);
      dummy.scale.set(3.2 * heightScale, 0.55, 1.35 * heightScale);
      dummy.updateMatrix();
      frondMatrices.push(dummy.matrix.clone());
      frondColors.push(frondPalette[f % frondPalette.length]);
    }
  };

  for (let i = 0; i < 64; i += 1) {
    addPalm(120 + rand() * 2960, 120 + rand() * 2360, 0.9 + rand() * 0.45);
  }
  for (const sPalm of [
    track.length - 320, track.length - 230, track.length - 140, track.length - 50,
    40, 140, 240, 340, 440, 560, 680, 820, 1180, 1850, 2500,
  ]) {
    const smp = sampleAtDistance(track, sPalm);
    for (const side of [-1, 1] as const) {
      addPalm(smp.x + smp.nx * side * 112, smp.y + smp.ny * side * 112, 1.0 + rand() * 0.3);
    }
  }

  if (trunkMatrices.length > 0) {
    const boxGeo = new THREE.BoxGeometry(1, 1, 1);
    const trunkMat = new THREE.MeshLambertMaterial({ color: '#7d5333', flatShading: true });
    const trunkMesh = new THREE.InstancedMesh(boxGeo, trunkMat, trunkMatrices.length);
    trunkMesh.name = 'city-palm-trunks';
    trunkMesh.castShadow = true;
    for (let i = 0; i < trunkMatrices.length; i += 1) trunkMesh.setMatrixAt(i, trunkMatrices[i]);
    trunkMesh.instanceMatrix.needsUpdate = true;
    group.add(trunkMesh);

    const frondMat = new THREE.MeshLambertMaterial({ color: '#ffffff', flatShading: true });
    const frondMesh = new THREE.InstancedMesh(boxGeo, frondMat, frondMatrices.length);
    frondMesh.name = 'city-palm-fronds';
    frondMesh.castShadow = true;
    for (let i = 0; i < frondMatrices.length; i += 1) {
      frondMesh.setMatrixAt(i, frondMatrices[i]);
      frondMesh.setColorAt(i, frondColors[i]);
    }
    frondMesh.instanceMatrix.needsUpdate = true;
    if (frondMesh.instanceColor) frondMesh.instanceColor.needsUpdate = true;
    group.add(frondMesh);
  }

  // 6. Dense multi-layered city skyline strictly BEHIND the circuit (NOT in the infield)
  const bldgMatrices: THREE.Matrix4[] = [];
  const bldgColors: THREE.Color[] = [];
  const winMatrices: THREE.Matrix4[] = [];
  const winColors: THREE.Color[] = [];
  const bldgPalette = ['#d8e0e8', '#c5d0dc', '#8ca0b5', '#e4d6bd', '#6f8499', '#b5c2cf'];
  const winColorA = new THREE.Color('#6fb7e6');
  const winColorB = new THREE.Color('#fde68a');

  const buildingZones: { x: number; y: number; w: number; d: number; h: number }[] = [];
  for (let row = 0; row < 3; row += 1) {
    const baseY = 120 - row * 185;
    for (let bx = -120; bx <= 3320; bx += 130) {
      buildingZones.push({
        x: bx + (rand() - 0.5) * 45,
        y: baseY + (rand() - 0.5) * 65,
        w: 22 + rand() * 16,
        d: 20 + rand() * 14,
        h: 28 + row * 14 + rand() * 54,
      });
    }
  }
  for (let by = 220; by <= 2380; by += 165) {
    buildingZones.push({
      x: 2920 + rand() * 260,
      y: by + (rand() - 0.5) * 50,
      w: 22 + rand() * 16,
      d: 22 + rand() * 16,
      h: 34 + rand() * 56,
    });
    buildingZones.push({
      x: -140 + rand() * 280,
      y: by + (rand() - 0.5) * 50,
      w: 22 + rand() * 15,
      d: 22 + rand() * 15,
      h: 32 + rand() * 52,
    });
  }

  for (const b of buildingZones) {
    const hit = nearestOnTrack(track, b.x, b.y);
    if (hit.distance < 165) continue;
    const gz = grid.groundHeightForWorld(b.x, b.y, 4);
    const sx = toSceneX(b.x);
    const sy = ROAD_Y + gz * S;
    const sz = toSceneZ(b.y);
    const col = new THREE.Color(bldgPalette[Math.floor(rand() * bldgPalette.length)]);

    dummy.position.set(sx, sy + b.h * 0.5, sz);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(b.w, b.h, b.d);
    dummy.updateMatrix();
    bldgMatrices.push(dummy.matrix.clone());
    bldgColors.push(col);

    if (b.h > 42) {
      const phH = 7 + rand() * 6;
      dummy.position.set(sx, sy + b.h + phH * 0.5, sz);
      dummy.scale.set(b.w * 0.62, phH, b.d * 0.62);
      dummy.updateMatrix();
      bldgMatrices.push(dummy.matrix.clone());
      bldgColors.push(col.clone().multiplyScalar(0.9));
    }

    const floors = Math.max(3, Math.floor(b.h / 7.5));
    for (let f = 1; f < floors; f += 1) {
      dummy.position.set(sx, sy + f * 7.2, sz);
      dummy.scale.set(b.w + 0.35, 2.2, b.d + 0.35);
      dummy.updateMatrix();
      winMatrices.push(dummy.matrix.clone());
      winColors.push(rand() > 0.25 ? winColorA : winColorB);
    }
  }

  if (bldgMatrices.length > 0) {
    const boxGeo = new THREE.BoxGeometry(1, 1, 1);
    const bldgMat = new THREE.MeshLambertMaterial({ color: '#ffffff', flatShading: true });
    const bldgMesh = new THREE.InstancedMesh(boxGeo, bldgMat, bldgMatrices.length);
    bldgMesh.name = 'city-buildings';
    bldgMesh.castShadow = true;
    bldgMesh.receiveShadow = true;
    for (let i = 0; i < bldgMatrices.length; i += 1) {
      bldgMesh.setMatrixAt(i, bldgMatrices[i]);
      bldgMesh.setColorAt(i, bldgColors[i]);
    }
    bldgMesh.instanceMatrix.needsUpdate = true;
    if (bldgMesh.instanceColor) bldgMesh.instanceColor.needsUpdate = true;
    group.add(bldgMesh);

    const winMat = new THREE.MeshLambertMaterial({ color: '#ffffff', flatShading: true });
    const winMesh = new THREE.InstancedMesh(boxGeo, winMat, winMatrices.length);
    winMesh.name = 'city-building-windows';
    for (let i = 0; i < winMatrices.length; i += 1) {
      winMesh.setMatrixAt(i, winMatrices[i]);
      winMesh.setColorAt(i, winColors[i]);
    }
    winMesh.instanceMatrix.needsUpdate = true;
    if (winMesh.instanceColor) winMesh.instanceColor.needsUpdate = true;
    group.add(winMesh);
  }

  // 7. Horizon suspension bridge
  group.add(buildHorizonBridge());

  return group;
}
