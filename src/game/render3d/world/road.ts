import * as THREE from 'three';
import type { Track } from '../../types';
import type { VoxelGrid } from '../../voxel/grid';
import { ROAD_Y, WORLD_SCALE, toSceneX, toSceneZ } from '../constants';
import { VISUAL_CONFIG } from '../visualConfig';
import { createAsphaltRoadTexture, createDirtRoadTexture } from './textures';

/**
 * One continuous ribbon mesh over the route road: smoothed centerline
 * heights at a small positive offset hide the per-column elevation steps
 * of the voxel road tops, while voxel columns remain underneath for
 * shoulders, banks, and bridges.
 */
export function createRoadRibbon(track: Track, grid: VoxelGrid): THREE.Mesh | null {
  const samples = track.samples;
  const n = samples.length;
  if (n < 2) return null;
  const closed = !track.sprint;
  const startS = track.startS ?? 0;
  const isRefDiorama = track.name === 'Ref Diorama';
  const isCircuit = track.id === 'crownline-circuit';
  const cfg = VISUAL_CONFIG.road;
  const circuitDirt = isCircuit ? track.surfaces?.find((z) => z.kind === 'dirt') : undefined;
  const dirtStartDist = isRefDiorama ? -Infinity : circuitDirt ? circuitDirt.start : Infinity;
  const dirtEndDist = isRefDiorama
    ? Infinity
    : circuitDirt
      ? circuitDirt.start + circuitDirt.length
      : -1;
  const hasDirtSegment = Boolean(circuitDirt);
  const widthScale = isRefDiorama ? track.width / 112 : 1;

  const rawH = new Float64Array(n);
  for (let i = 0; i < n; i += 1) {
    const s = samples[i];
    rawH[i] = grid.groundHeightForWorld(s.x, s.y, s.z ?? 0);
  }
  const smoothH = new Float64Array(rawH);
  if (!isCircuit) {
    for (let pass = 0; pass < 2; pass += 1) {
      const next = new Float64Array(n);
      for (let i = 0; i < n; i += 1) {
        let sum = 0;
        let count = 0;
        for (let k = -2; k <= 2; k += 1) {
          const j = closed ? ((i + k) % n + n) % n : Math.min(n - 1, Math.max(0, i + k));
          sum += smoothH[j];
          count += 1;
        }
        next[i] = sum / count;
      }
      smoothH.set(next);
    }
  }

  const rowSamples: Array<{ x: number; y: number; nx: number; ny: number; dist: number; h: number }> = [];
  if (!closed && !isRefDiorama) {
    const first = samples[0];
    for (const back of [80, 40]) {
      rowSamples.push({
        x: first.x - first.tx * back,
        y: first.y - first.ty * back,
        nx: first.nx,
        ny: first.ny,
        dist: -back,
        h: smoothH[0],
      });
    }
  }
  for (let i = 0; i < n; i += 1) {
    const s = samples[i];
    const curr = { x: s.x, y: s.y, nx: s.nx, ny: s.ny, dist: s.dist, h: smoothH[i] };
    // Insert exact transverse rows at dirt-to-asphalt boundaries so joins stay straight.
    if (hasDirtSegment && !isRefDiorama && rowSamples.length > 0) {
      const prev = rowSamples[rowSamples.length - 1];
      for (const joinDist of [dirtStartDist, dirtEndDist]) {
        if (!Number.isFinite(joinDist) || joinDist <= 0) continue;
        if (prev.dist < joinDist && curr.dist > joinDist) {
          const t = (joinDist - prev.dist) / Math.max(1e-6, curr.dist - prev.dist);
          const nx = prev.nx + (curr.nx - prev.nx) * t;
          const ny = prev.ny + (curr.ny - prev.ny) * t;
          const nLen = Math.hypot(nx, ny) || 1;
          rowSamples.push({
            x: prev.x + (curr.x - prev.x) * t,
            y: prev.y + (curr.y - prev.y) * t,
            nx: nx / nLen,
            ny: ny / nLen,
            dist: joinDist,
            h: prev.h + (curr.h - prev.h) * t,
          });
        }
      }
    }
    rowSamples.push(curr);
  }
  if (!closed && !isRefDiorama) {
    const last = samples[n - 1];
    for (const fwd of [40, 80]) {
      rowSamples.push({
        x: last.x + last.tx * fwd,
        y: last.y + last.ty * fwd,
        nx: last.nx,
        ny: last.ny,
        dist: last.dist + fwd,
        h: smoothH[n - 1],
      });
    }
  } else if (closed && rowSamples.length > 0) {
    rowSamples.push({ ...rowSamples[0] });
  }

  const offsets = cfg.ribbonOffsets;
  const cols = offsets.length;
  const rowCount = rowSamples.length;
  const positions = new Float32Array(rowCount * cols * 3);
  const uvs = new Float32Array(rowCount * cols * 2);
  const dirtIndices: number[] = [];
  const asphaltIndices: number[] = [];
  const halfSpan = cfg.ribbonHalfSpanWu;
  const fullSpan = halfSpan * 2;
  const asphaltHalf = cfg.asphaltHalfWidthWu;
  for (let row = 0; row < rowCount; row += 1) {
    const s = rowSamples[row];
    const inDirtAtRow = s.dist >= dirtStartDist - 1e-4 && s.dist <= dirtEndDist + 1e-4;
    const distFromStartJoin = Number.isFinite(dirtStartDist) ? s.dist - dirtStartDist : Infinity;
    const distFromEndJoin = Number.isFinite(dirtEndDist) ? dirtEndDist - s.dist : Infinity;
    const nearestJoinDist = Math.min(distFromStartJoin, distFromEndJoin);
    const joinClamp =
      hasDirtSegment && !isRefDiorama && inDirtAtRow && nearestJoinDist >= -0.01 && nearestJoinDist < 16
        ? Math.max(0, Math.min(1, nearestJoinDist / 16))
        : 1;
    for (let c = 0; c < cols; c += 1) {
      const rawOff = offsets[c];
      const clampedOff =
        Math.abs(rawOff) > asphaltHalf
          ? Math.sign(rawOff) * (asphaltHalf + (Math.abs(rawOff) - asphaltHalf) * joinClamp)
          : rawOff;
      const off = clampedOff * widthScale;
      const wx = s.x + s.nx * off;
      const wy = s.y + s.ny * off;
      const vi = (row * cols + c) * 3;
      positions[vi] = toSceneX(wx);
      positions[vi + 1] = ROAD_Y + (s.h + cfg.ribbonLiftWu) * WORLD_SCALE;
      positions[vi + 2] = toSceneZ(wy);
      const ui = (row * cols + c) * 2;
      uvs[ui] = (rawOff + halfSpan) / fullSpan;
      uvs[ui + 1] = s.dist / cfg.tileLengthWu;
      if (row > 0 && c > 0) {
        const prevRowS = rowSamples[row - 1];
        const midDist = (prevRowS.dist + s.dist) * 0.5;
        const quadIsDirt = midDist >= dirtStartDist && midDist <= dirtEndDist;
        const a = (row - 1) * cols + (c - 1);
        const b = (row - 1) * cols + c;
        const d0 = row * cols + (c - 1);
        const e = row * cols + c;
        const bucket = quadIsDirt ? dirtIndices : asphaltIndices;
        bucket.push(a, b, d0, b, e, d0);
      }
    }
  }

  const indices = [...dirtIndices, ...asphaltIndices];
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();

  const dirtMat = new THREE.MeshStandardMaterial({
    map: createDirtRoadTexture(),
    alphaTest: 0.5,
    roughness: 1,
    metalness: 0,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  const asphaltMat = new THREE.MeshStandardMaterial({
    map: createAsphaltRoadTexture(),
    alphaTest: 0.5,
    roughness: 1,
    metalness: 0,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  let mesh: THREE.Mesh;
  if (hasDirtSegment && dirtIndices.length > 0 && asphaltIndices.length > 0) {
    geo.addGroup(0, dirtIndices.length, 0);
    geo.addGroup(dirtIndices.length, asphaltIndices.length, 1);
    mesh = new THREE.Mesh(geo, [dirtMat, asphaltMat]);
  } else {
    mesh = new THREE.Mesh(geo, asphaltMat);
  }
  mesh.name = 'road-ribbon';
  mesh.receiveShadow = true;
  mesh.frustumCulled = false;
  return mesh;
}

export function createTunnelGroup(track: Track): THREE.Group | null {
  const runs: number[][] = [];
  let current: number[] = [];
  for (let i = 0; i < track.samples.length; i += 1) {
    if (track.samples[i].tunnel) {
      current.push(i);
    } else if (current.length > 0) {
      runs.push(current);
      current = [];
    }
  }
  if (current.length > 0) runs.push(current);
  if (runs.length === 0) return null;

  const group = new THREE.Group();
  group.name = 'track-tunnels';

  const tCfg = VISUAL_CONFIG.road.tunnel;
  const halfSpan = (track.width * 0.5 + track.shoulder + 4) * WORLD_SCALE;
  const wallHeight = tCfg.wallHeight;
  const wallThick = tCfg.wallThick;
  const roofThick = tCfg.roofThick;
  const stepSamples = 6;
  const segLen = stepSamples * (track.length / track.samples.length) * WORLD_SCALE + 1.4;

  const wallGeo = new THREE.BoxGeometry(segLen, wallHeight, wallThick);
  const roofGeo = new THREE.BoxGeometry(segLen, roofThick, halfSpan * 2 + wallThick * 2);
  const hillCapGeo = new THREE.BoxGeometry(segLen * 0.95, 3.6, halfSpan * 1.7);
  const lightGeo = new THREE.BoxGeometry(segLen * 0.45, 0.35, 1.4);
  const portalPillarGeo = new THREE.BoxGeometry(2.6, wallHeight + 2.2, 3.2);
  const portalBeamGeo = new THREE.BoxGeometry(3.0, 2.8, halfSpan * 2 + wallThick * 2 + 2.4);

  const wallMat = new THREE.MeshLambertMaterial({ color: tCfg.wallColor, flatShading: true });
  const roofMat = new THREE.MeshLambertMaterial({ color: tCfg.roofColor, flatShading: true });
  const hillMat = new THREE.MeshLambertMaterial({ color: tCfg.hillCapColor, flatShading: true });
  const portalMat = new THREE.MeshLambertMaterial({ color: tCfg.portalColor, flatShading: true });
  const lightMat = new THREE.MeshBasicMaterial({ color: tCfg.lightColor });

  for (const run of runs) {
    for (let k = 0; k < run.length; k += stepSamples) {
      const idx = run[Math.min(run.length - 1, k + Math.floor(stepSamples / 2))];
      const s = track.samples[idx];
      const baseY = ROAD_Y + (s.z ?? 0) * WORLD_SCALE;
      const yaw = -Math.atan2(s.ty, s.tx);

      const seg = new THREE.Group();
      seg.position.set(toSceneX(s.x), baseY, toSceneZ(s.y));
      seg.rotation.y = yaw;

      const leftWall = new THREE.Mesh(wallGeo, wallMat);
      leftWall.position.set(0, wallHeight * 0.5 - 1.0, -(halfSpan + wallThick * 0.5));
      seg.add(leftWall);

      const rightWall = new THREE.Mesh(wallGeo, wallMat);
      rightWall.position.set(0, wallHeight * 0.5 - 1.0, halfSpan + wallThick * 0.5);
      seg.add(rightWall);

      const roof = new THREE.Mesh(roofGeo, roofMat);
      roof.position.set(0, wallHeight + roofThick * 0.5 - 1.0, 0);
      seg.add(roof);

      const hillCap = new THREE.Mesh(hillCapGeo, hillMat);
      hillCap.position.set(0, wallHeight + roofThick + 0.7, 0);
      seg.add(hillCap);

      if ((k / stepSamples) % 2 === 0) {
        const lamp = new THREE.Mesh(lightGeo, lightMat);
        lamp.position.set(0, wallHeight - 1.15, 0);
        seg.add(lamp);
      }

      group.add(seg);
    }

    for (const endIdx of [run[0], run[run.length - 1]]) {
      const s = track.samples[endIdx];
      const baseY = ROAD_Y + (s.z ?? 0) * WORLD_SCALE;
      const portal = new THREE.Group();
      portal.position.set(toSceneX(s.x), baseY, toSceneZ(s.y));
      portal.rotation.y = -Math.atan2(s.ty, s.tx);

      const leftPillar = new THREE.Mesh(portalPillarGeo, portalMat);
      leftPillar.position.set(0, (wallHeight + 2.2) * 0.5 - 1.0, -(halfSpan + wallThick * 0.5));
      portal.add(leftPillar);

      const rightPillar = new THREE.Mesh(portalPillarGeo, portalMat);
      rightPillar.position.set(0, (wallHeight + 2.2) * 0.5 - 1.0, halfSpan + wallThick * 0.5);
      portal.add(rightPillar);

      const beam = new THREE.Mesh(portalBeamGeo, portalMat);
      beam.position.set(0, wallHeight + 0.6, 0);
      portal.add(beam);

      group.add(portal);
    }
  }

  return group;
}

export function disposeTunnelGroup(tunnelGroup: THREE.Group): void {
  const disposedGeos = new Set<THREE.BufferGeometry>();
  const disposedMats = new Set<THREE.Material>();
  tunnelGroup.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (mesh.geometry && !disposedGeos.has(mesh.geometry)) {
      disposedGeos.add(mesh.geometry);
      mesh.geometry.dispose();
    }
    const mat = mesh.material;
    if (mat && !Array.isArray(mat) && !disposedMats.has(mat)) {
      disposedMats.add(mat);
      mat.dispose();
    }
  });
}
