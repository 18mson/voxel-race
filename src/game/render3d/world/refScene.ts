import * as THREE from 'three';
import { buildTrack, resamplePolyline } from '../../track/geometry';
import type { Track, TrackId } from '../../types';
import { clamp, hash2d, mulberry32 } from '../../utils';
import { ROAD_HEIGHT_WU, VOXEL_XY_SIZE } from '../../voxel/constants';
import { FLAG_PROTECTED, FLAG_ROAD, FLAG_SHOULDER, VoxelGrid } from '../../voxel/grid';
import {
  MAT_ASPHALT,
  MAT_GRASS,
  MAT_POND,
  MAT_RIVERBED,
  MAT_ROAD_DIRT,
  MAT_ROCK,
  MAT_WOOD,
} from '../../voxel/materials';
import { ROAD_Y, WORLD_SCALE, toSceneX, toSceneZ } from '../constants';
import type { DevCameraSpec } from '../devFlags';
import { VISUAL_CONFIG } from '../visualConfig';
import { createAsphaltRoadTexture } from './textures';

export interface RefDioramaSpec {
  track: Track;
  grid: VoxelGrid;
  defaultCam: DevCameraSpec;
  carPose: { x: number; y: number; z: number; angle: number };
}

/**
 * Small static diorama (`860x680` wu) filling the full 16:9 viewport with no
 * exposed world edge, matching the reference composition:
 * diagonal blue river with a stepped waterfall, parallel asphalt roads,
 * winding dirt hairpin road with a car in the lower-middle, wooden bridges,
 * stepped grass terraces on the lower-right & upper-left, blocky round trees,
 * bushes, clustered grey rocks, two-rail wooden fences, and flowers.
 */
export function buildRefDiorama(): RefDioramaSpec {
  const W = 860;
  const H = 680;
  // Center the main composition inside the expanded canvas so all corners show terrain
  const OX = 110;
  const OY = 110;
  const pt = (x: number, y: number, z = 0) => ({ x: x + OX, y: y + OY, z });

  const grid = new VoxelGrid(W, H, ROAD_HEIGHT_WU, MAT_GRASS);

  // Dirt winding S-curve / hairpin road matching reference layout (smooth radius so ribbon never folds)
  const dirtCtrl = [
    pt(60, 495, 0),
    pt(180, 412, 0),
    pt(310, 322, 0),
    pt(425, 232, 0.5),
    pt(450, 158, 1),
    pt(375, 118, 1),
    pt(275, 102, 1),
    pt(190, 92, 1),
    pt(150, 132, 1),
    pt(198, 182, 0.5),
  ];

  const asphaltLower = resamplePolyline([pt(-70, 405), pt(115, 290), pt(255, 202)], 6, false);
  const asphaltUpper = resamplePolyline([pt(358, 66), pt(445, 16), pt(565, -58)], 6, false);

  const riverPoints = resamplePolyline(
    [
      pt(372, 128),
      pt(320, 178),
      pt(268, 228),
      pt(202, 278),
      pt(115, 342),
      pt(15, 422),
      pt(-75, 492),
    ],
    5,
    false,
  );

  const track = buildTrack({
    id: 'crownline-circuit' as TrackId,
    name: 'Ref Diorama',
    subtitle: 'Static visual reference scene',
    theme: 'mountain',
    worldWidth: W,
    worldHeight: H,
    width: 64,
    shoulder: 10,
    points: dirtCtrl,
    sprint: { runway: 10, runout: 10 },
    gridSlots: [{ distance: 0, lateral: 0 }],
    boostPadFractions: [],
    attract: { fraction: 0.2, offsetX: 0, offsetY: 0 },
  });

  const distToPolyline = (wx: number, wy: number, pts: readonly { x: number; y: number }[]) => {
    let bestSq = Infinity;
    let bestIdx = 0;
    for (let i = 0; i < pts.length; i += 1) {
      const dx = wx - pts[i].x;
      const dy = wy - pts[i].y;
      const d2 = dx * dx + dy * dy;
      if (d2 < bestSq) {
        bestSq = d2;
        bestIdx = i;
      }
    }
    return { d: Math.sqrt(bestSq), idx: bestIdx };
  };

  // Straight-cut segment distance (no semicircular end caps on asphalt ends)
  const distToStraightStrip = (
    wx: number,
    wy: number,
    a: { x: number; y: number },
    b: { x: number; y: number },
  ): number => {
    const abx = b.x - a.x;
    const aby = b.y - a.y;
    const lenSq = abx * abx + aby * aby || 1;
    const t = ((wx - a.x) * abx + (wy - a.y) * aby) / lenSq;
    if (t < 0 || t > 1) return Infinity;
    const px = a.x + abx * t;
    const py = a.y + aby * t;
    return Math.hypot(wx - px, wy - py);
  };

  const lowerAsphA = pt(-70, 405);
  const lowerAsphB = pt(255, 202);
  const upperAsphA = pt(358, 66);
  const upperAsphB = pt(565, -58);

  const dirtSamples = track.samples;
  const colsX = grid.colsX;
  const colsY = grid.colsY;

  for (let cy = 0; cy < colsY; cy += 1) {
    const wy = (cy + 0.5) * VOXEL_XY_SIZE;
    for (let cx = 0; cx < colsX; cx += 1) {
      const wx = (cx + 0.5) * VOXEL_XY_SIZE;
      const idx = cy * colsX + cx;

      const dirtHit = distToPolyline(wx, wy, dirtSamples);
      const asphDist = distToStraightStrip(wx, wy, lowerAsphA, lowerAsphB);
      const upperAsphDist = distToStraightStrip(wx, wy, upperAsphA, upperAsphB);
      const riverHit = distToPolyline(wx, wy, riverPoints);

      const lx = wx - OX;
      const ly = wy - OY;
      let hWu = 0;
      const wave = Math.sin(lx * 0.022 + 0.6) * 0.45 + Math.cos(ly * 0.025 - 0.4) * 0.45;
      // Lower-right rising terraces (4 steps of 2wu)
      const seDist = (lx - 350) * 0.72 + (ly - 275) * 0.69;
      if (seDist > 12) {
        const tier = clamp(Math.floor((seDist - 12) / 28 + wave * 0.35), 0, 4);
        hWu = Math.max(hWu, tier * 2);
      }
      // Upper-right stepped ridge
      const neDist = (lx - 460) * 0.78 - (ly - 180) * 0.42;
      if (neDist > 15) {
        const tier = clamp(Math.floor((neDist - 15) / 30 + wave * 0.3), 0, 3);
        hWu = Math.max(hWu, tier * 2);
      }
      // Upper-left stepped hillside
      const nwDist = (160 - lx) * 0.65 + (190 - ly) * 0.75;
      if (nwDist > 20) {
        const tier = clamp(Math.floor((nwDist - 20) / 32 + wave * 0.3), 0, 3);
        hWu = Math.max(hWu, tier * 2);
      }

      let mat = MAT_GRASS;
      let flag = 0;

      if (dirtHit.d <= 42) {
        const roadZ = dirtSamples[dirtHit.idx].z ?? 0;
        if (dirtHit.d <= 32) {
          hWu = roadZ;
          mat = MAT_ROAD_DIRT;
          flag = FLAG_ROAD | FLAG_PROTECTED;
        } else {
          hWu = roadZ - 0.1;
          mat = MAT_ROAD_DIRT;
          flag = FLAG_SHOULDER | FLAG_PROTECTED;
        }
      } else if (asphDist <= 24 || upperAsphDist <= 22) {
        hWu = upperAsphDist <= 22 ? 1 : 0;
        mat = MAT_ASPHALT;
        flag = FLAG_ROAD | FLAG_PROTECTED;
      } else if (riverHit.d <= 26) {
        const riverProgress = riverHit.idx / Math.max(1, riverPoints.length - 1);
        const waterBase = riverProgress < 0.2 ? -1.0 : riverProgress < 0.29 ? -2.5 : -4.0;
        if (riverHit.d <= 18) {
          hWu = waterBase;
          mat = MAT_POND;
        } else {
          hWu = waterBase + 1.5;
          mat = MAT_RIVERBED;
        }
      }

      grid.heights[idx] = grid.heightToLevel(hWu);
      grid.materials[idx] = mat;
      grid.flags[idx] = flag;
    }
  }

  // Wooden bridges crossing the river
  grid.addProp({
    kind: 'wooden-bridge',
    x: 204 + OX,
    y: 274 + OY,
    z: -0.2,
    yaw: Math.atan2(0.75, 0.66),
    scale: 60,
    radius: 0,
    height: 10,
    destructible: false,
    hp: 999,
    material: MAT_WOOD,
  });
  grid.addProp({
    kind: 'wooden-bridge',
    x: 332 + OX,
    y: 170 + OY,
    z: 0.4,
    yaw: Math.atan2(0.15, 0.98),
    scale: 56,
    radius: 0,
    height: 10,
    destructible: false,
    hp: 999,
    material: MAT_WOOD,
  });

  // Wooden fences in grouped rustic segments along the dirt road edges
  for (let i = 4; i < dirtSamples.length - 4; i += 4) {
    const s = dirtSamples[i];
    for (const side of [-1, 1] as const) {
      if (((i + (side > 0 ? 8 : 0)) % 20) >= 12) continue;
      const fx = s.x + s.nx * 44 * side;
      const fy = s.y + s.ny * 44 * side;
      if (fx < 16 || fy < 16 || fx > W - 16 || fy > H - 16) continue;
      if (grid.getMaterialAtWorld(fx, fy) !== MAT_GRASS) continue;
      grid.addProp({
        kind: 'fence',
        x: fx,
        y: fy,
        z: grid.getHeightAtWorld(fx, fy) - 0.3,
        yaw: Math.atan2(s.ty, s.tx),
        scale: 1,
        radius: 0,
        height: 5,
        destructible: false,
        hp: 999,
        material: MAT_WOOD,
      });
    }
  }

  // Curated trees across the entire visible diorama
  const treeSpots: ReadonlyArray<[number, number, number]> = [
    [-25, 45, 2.3], [30, 20, 2.2], [95, 18, 2.4], [150, 28, 2.5], [220, 12, 2.2],
    [15, 105, 2.3], [68, 128, 2.1], [116, 172, 2.0], [32, 202, 2.4], [112, 238, 1.9],
    [-20, 285, 2.2], [25, 315, 2.0],
    // Inside dirt loop & around bridges
    [258, 145, 1.9], [312, 224, 1.7], [178, 345, 2.1],
    // Upper-right & rocks zone
    [455, 62, 2.4], [505, 95, 2.6], [560, 68, 2.3], [520, 152, 2.3], [585, 130, 2.2],
    // Lower-right stepped terraces
    [475, 248, 2.3], [435, 295, 2.0], [512, 315, 2.4], [412, 365, 2.2], [498, 385, 2.5],
    [352, 415, 2.0], [562, 260, 2.3], [580, 345, 2.1], [440, 445, 2.2], [535, 445, 2.3],
  ];
  const rng = mulberry32(314159);
  for (const [tx, ty, scale] of treeSpots) {
    const wx = tx + OX;
    const wy = ty + OY;
    if (wx < 16 || wy < 16 || wx >= W - 16 || wy >= H - 16) continue;
    if (grid.getMaterialAtWorld(wx, wy) !== MAT_GRASS) continue;
    grid.addProp({
      kind: 'tree',
      x: wx,
      y: wy,
      z: grid.getHeightAtWorld(wx, wy),
      yaw: rng() * Math.PI * 2,
      scale,
      radius: 0,
      height: 18,
      destructible: false,
      hp: 999,
      material: MAT_GRASS,
    });
  }

  const bushSpots: ReadonlyArray<[number, number, number]> = [
    // Riverbank & bridge shrubs
    [172, 294, 0.72], [202, 322, 0.68], [238, 306, 0.65], [142, 344, 0.7],
    [98, 378, 0.68], [282, 232, 0.64], [358, 126, 0.72],
    // Roadside, hairpin & rock-adjacent shrubs
    [226, 134, 0.66], [136, 128, 0.72], [382, 108, 0.74], [432, 136, 0.7],
    [458, 198, 0.78], [520, 215, 0.74], [412, 278, 0.75], [356, 342, 0.72],
    [472, 348, 0.76], [326, 430, 0.78], [418, 412, 0.72], [276, 374, 0.7],
  ];
  for (const [bx, by, scale] of bushSpots) {
    const wx = bx + OX;
    const wy = by + OY;
    if (wx < 16 || wy < 16 || wx >= W - 16 || wy >= H - 16) continue;
    if (grid.getMaterialAtWorld(wx, wy) !== MAT_GRASS) continue;
    grid.addProp({
      kind: 'tree',
      x: wx,
      y: wy,
      z: grid.getHeightAtWorld(wx, wy),
      yaw: rng() * Math.PI * 2,
      scale,
      radius: 0,
      height: 6,
      destructible: false,
      hp: 999,
      material: MAT_GRASS,
    });
  }

  const rockSpots: ReadonlyArray<[number, number, number]> = [
    // Large hero boulders (variant 2: scale >= 4.0) matching reference silhouettes
    [152, 224, 4.3], [164, 234, 1.7],
    [442, 96, 4.6], [468, 120, 4.4], [492, 144, 3.1], [428, 114, 2.8],
    [380, 326, 4.2], [395, 338, 2.1], [362, 438, 4.5], [344, 444, 1.8],
    // Clustered grey riverbank boulders (small & medium)
    [184, 304, 2.4], [174, 312, 1.4], [142, 336, 2.3], [132, 344, 1.35],
    [98, 368, 2.5], [86, 376, 1.45], [56, 396, 2.1], [46, 404, 1.3],
    [152, 294, 1.45], [108, 326, 1.6], [70, 358, 1.7], [274, 214, 2.3], [286, 224, 1.5],
  ];
  for (const [rx, ry, scale] of rockSpots) {
    const wx = rx + OX;
    const wy = ry + OY;
    const m = grid.getMaterialAtWorld(wx, wy);
    if (m === MAT_ASPHALT || m === MAT_ROAD_DIRT) continue;
    grid.addProp({
      kind: 'rock',
      x: wx,
      y: wy,
      z: grid.getHeightAtWorld(wx, wy),
      yaw: rng() * Math.PI * 2,
      scale,
      radius: 0,
      height: 8,
      destructible: false,
      hp: 999,
      material: MAT_ROCK,
    });
  }

  const carX = 296 + OX;
  const carY = 322 + OY;
  const carZ = grid.getHeightAtWorld(carX, carY);
  // Point down-left along the lower dirt straight so the buggy matches the reference 3/4 front pose
  const carAngle = Math.atan2(0.62, -0.78);

  const targetX = toSceneX(298 + OX);
  const targetY = ROAD_Y + 1.5;
  const targetZ = toSceneZ(246 + OY);
  const camCfg = VISUAL_CONFIG.camera;
  const defaultCam: DevCameraSpec = {
    pos: [targetX, targetY + camCfg.height * 1.32, targetZ + camCfg.distance * 1.32],
    target: [targetX, targetY, targetZ],
    fov: camCfg.fov,
  };

  grid.markAllDirty();
  return {
    track,
    grid,
    defaultCam,
    carPose: { x: carX, y: carY, z: carZ, angle: carAngle },
  };
}

/**
 * Builds the two straight asphalt ribbons for `?scene=ref` using the shared
 * `createAsphaltRoadTexture()` so road markings can be inspected alongside dirt.
 */
export function createRefAsphaltRibbons(): THREE.Group {
  const OX = 110;
  const OY = 110;
  const group = new THREE.Group();
  group.name = 'ref-asphalt-ribbons';
  const mat = new THREE.MeshStandardMaterial({
    map: createAsphaltRoadTexture(),
    alphaTest: 0.5,
    roughness: 1,
    metalness: 0,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });

  const strips: ReadonlyArray<{ a: [number, number]; b: [number, number]; zWu: number; halfW: number }> = [
    { a: [-70 + OX, 405 + OY], b: [255 + OX, 202 + OY], zWu: 0, halfW: 28 },
    { a: [358 + OX, 66 + OY], b: [565 + OX, -58 + OY], zWu: 1, halfW: 26 },
  ];

  for (const strip of strips) {
    const dx = strip.b[0] - strip.a[0];
    const dy = strip.b[1] - strip.a[1];
    const len = Math.hypot(dx, dy) || 1;
    const tx = dx / len;
    const ty = dy / len;
    const nx = -ty;
    const ny = tx;
    const y = ROAD_Y + (strip.zWu + VISUAL_CONFIG.road.ribbonLiftWu) * WORLD_SCALE;
    const positions = new Float32Array([
      toSceneX(strip.a[0] - nx * strip.halfW), y, toSceneZ(strip.a[1] - ny * strip.halfW),
      toSceneX(strip.a[0] + nx * strip.halfW), y, toSceneZ(strip.a[1] + ny * strip.halfW),
      toSceneX(strip.b[0] - nx * strip.halfW), y, toSceneZ(strip.b[1] - ny * strip.halfW),
      toSceneX(strip.b[0] + nx * strip.halfW), y, toSceneZ(strip.b[1] + ny * strip.halfW),
    ]);
    const vLen = len / VISUAL_CONFIG.road.tileLengthWu;
    const uvs = new Float32Array([0, 0, 1, 0, 0, vLen, 1, vLen]);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    geo.setIndex([0, 1, 2, 1, 3, 2]);
    geo.computeVertexNormals();
    const mesh = new THREE.Mesh(geo, mat);
    mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    group.add(mesh);
  }

  return group;
}
