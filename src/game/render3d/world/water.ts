import * as THREE from 'three';
import type { Track } from '../../types';
import { mulberry32 } from '../../utils';
import { type VoxelGrid } from '../../voxel/grid';
import { REF_H, REF_W } from '../../world/worldScale';
import { ROAD_Y, WORLD_SCALE, toSceneX, toSceneZ } from '../constants';
import { VISUAL_CONFIG } from '../visualConfig';
import { mergeColoredBoxes, type ColoredBoxSpec } from './meshUtils';
import { makeWaterfallStreakTexture } from './textures';

/** Waterfall foam points in reference-image px. */
export const WATERFALL_POINTS_REF = VISUAL_CONFIG.water.waterfallPointsRef;

/** Foam discs + falling streaks at the waterfall bases (legacy world grids). */
export function createWaterfallFoam(grid: VoxelGrid): THREE.Group {
  const group = new THREE.Group();
  group.name = 'waterfall-foam';
  const streakTextures: THREE.Texture[] = [];
  const wCfg = VISUAL_CONFIG.water;
  wCfg.waterfallPointsRef.forEach((p, i) => {
    const wx = (p.x / REF_W) * grid.worldWidth;
    const wy = (p.y / REF_H) * grid.worldHeight;
    const h = grid.getTopHeightAtWorld(wx, wy);
    const baseY = ROAD_Y + h * WORLD_SCALE;
    const mat = new THREE.MeshBasicMaterial({
      color: '#ffffff',
      transparent: true,
      opacity: wCfg.waterfallDiscOpacity,
      depthWrite: false,
    });
    const disc = new THREE.Mesh(new THREE.CircleGeometry(wCfg.waterfallDiscRadius, 20), mat);
    disc.rotation.x = -Math.PI / 2;
    disc.position.set(toSceneX(wx), baseY + 0.35, toSceneZ(wy));
    disc.userData.phase = i * 2.1;
    group.add(disc);

    const tex = makeWaterfallStreakTexture(i);
    streakTextures.push(tex);
    const flow = wCfg.waterfallFlow[i];
    const streakMat = new THREE.MeshBasicMaterial({
      map: tex,
      transparent: true,
      opacity: wCfg.waterfallStreakOpacity,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const streak = new THREE.Mesh(
      new THREE.PlaneGeometry(wCfg.waterfallStreakWidth, wCfg.waterfallStreakHeight),
      streakMat,
    );
    streak.position.set(toSceneX(wx), baseY + 8, toSceneZ(wy));
    streak.rotation.y = Math.atan2(flow.x, flow.y);
    streak.rotation.x = -0.28;
    group.add(streak);
  });
  group.userData.streakTextures = streakTextures;
  return group;
}

/**
 * White-concrete parapet bridge for asphalt road crossings over the river:
 * crisp white coping & posts along both road edges, concrete deck fascia, and
 * sturdy support piers extending into the riverbed.
 */
export function createAsphaltBridgeGroup(
  xWu: number,
  yWu: number,
  zWu: number,
  yaw: number,
  lengthWu: number,
  halfWidthWu: number,
  includePiers = true,
): THREE.Group {
  const group = new THREE.Group();
  group.name = 'asphalt-river-bridge';
  group.position.set(toSceneX(xWu), ROAD_Y + zWu * WORLD_SCALE, toSceneZ(yWu));
  group.rotation.y = -yaw;

  const S = WORLD_SCALE;
  const len = lengthWu * S;
  const halfW = halfWidthWu * S;
  const cfg = VISUAL_CONFIG.props.asphaltBridge;
  const boxes: ColoredBoxSpec[] = [];

  const postCount = Math.max(4, Math.round(len / 4.2));
  const pierXs = [-len * 0.28, len * 0.28];

  for (const side of [-1, 1] as const) {
    const z = side * halfW;
    boxes.push({ w: len, h: 1.05, d: 1.05, x: 0, y: -0.35, z, color: cfg.deckSide });
    boxes.push({ w: len, h: 1.35, d: 0.85, x: 0, y: 0.85, z, color: cfg.curbSide });
    boxes.push({ w: len + 0.4, h: 0.36, d: 1.05, x: 0, y: 1.68, z, color: cfg.curbTop });
    for (let i = 0; i <= postCount; i += 1) {
      const px = -len / 2 + (len / postCount) * i;
      boxes.push({ w: 0.72, h: 1.95, d: 1.12, x: px, y: 1.0, z, color: cfg.curbTop });
    }
    if (includePiers) {
      for (const px of pierXs) {
        boxes.push({ w: 1.35, h: 5.8, d: 1.35, x: px, y: -3.2, z: side * (halfW - 0.6), color: cfg.pillar });
      }
    }
  }
  if (includePiers) {
    for (const px of pierXs) {
      boxes.push({ w: 1.1, h: 0.85, d: halfW * 2, x: px, y: -0.8, z: 0, color: cfg.pillar });
    }
  }

  group.add(mergeColoredBoxes(boxes, { name: 'asphalt-bridge-merged', castShadow: true, receiveShadow: true }));
  return group;
}

/**
 * Small voxel waterfall: stepped grey cliff boulders flanking a cascading
 * tiered water curtain, scrolling foam streaks, and clustered white foam cubes
 * pulsing gently in the plunge pool.
 */
export function createMiniWaterfallGroup(
  xWu: number,
  yWu: number,
  zTopWu: number,
  dropWu: number,
  flowYaw: number,
  widthWu = 26,
): THREE.Group {
  const group = new THREE.Group();
  group.name = 'mini-voxel-waterfall';
  group.position.set(toSceneX(xWu), ROAD_Y + zTopWu * WORLD_SCALE, toSceneZ(yWu));
  group.rotation.y = -flowYaw;

  const S = WORLD_SCALE;
  const w = widthWu * S;
  const drop = Math.max(3.5, dropWu) * S;

  const staticBoxes: ColoredBoxSpec[] = [];
  // Stepped rock ledges flanking both banks of the cascade
  for (const side of [-1, 1] as const) {
    const zBase = side * (w * 0.52);
    staticBoxes.push({ w: 2.2, h: drop * 1.1, d: 2.2, x: -0.4, y: -drop * 0.45, z: zBase, color: '#616a72' });
    staticBoxes.push({ w: 1.7, h: drop * 0.72, d: 1.9, x: 1.0, y: -drop * 0.65, z: zBase + side * 0.5, color: '#7b848c' });
    staticBoxes.push({ w: 1.3, h: 1.1, d: 1.5, x: -0.8, y: 0.35, z: zBase + side * 0.35, color: '#949da4' });
  }

  // Tiered voxel water curtain blocks spilling down (+X is downstream)
  const columns = 6;
  const colW = (w * 0.88) / columns;
  const rng = mulberry32(6062026);
  for (let i = 0; i < columns; i += 1) {
    const zPos = -w * 0.44 + colW * (i + 0.5);
    const stepX = 0.25 + (i % 2) * 0.35;
    const colHex = i % 3 === 1 ? '#eff9ff' : i % 2 === 0 ? '#6bc8fa' : '#3ea4e8';
    staticBoxes.push({ w: 1.05, h: drop * 0.56, d: colW * 0.94, x: stepX, y: -drop * 0.26, z: zPos, color: colHex });
    staticBoxes.push({
      w: 1.15,
      h: drop * 0.54,
      d: colW * 0.92,
      x: stepX + 0.65,
      y: -drop * 0.72,
      z: zPos,
      color: i % 2 === 0 ? '#eff9ff' : '#6bc8fa',
    });
  }
  group.add(mergeColoredBoxes(staticBoxes, { name: 'waterfall-static-merged', castShadow: true, receiveShadow: true }));

  // Scrolling vertical streak overlay on the cascade face
  const streakTex = makeWaterfallStreakTexture(7);
  const streakMat = new THREE.MeshBasicMaterial({
    map: streakTex,
    transparent: true,
    opacity: 0.78,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const streakPlane = new THREE.Mesh(new THREE.PlaneGeometry(w * 0.86, drop * 1.12), streakMat);
  streakPlane.position.set(1.1, -drop * 0.5, 0);
  streakPlane.rotation.y = Math.PI / 2;
  streakPlane.rotation.z = 0.22;
  group.add(streakPlane);

  // Clustered white voxel foam cubes merged into 2 alternating-phase meshes (2 draw calls instead of 16)
  const foamBuckets: [ColoredBoxSpec[], ColoredBoxSpec[]] = [[], []];
  for (let i = 0; i < 16; i += 1) {
    const sz = 0.42 + rng() * 0.58;
    const fx = 1.45 + rng() * 2.9;
    const fz = (rng() - 0.5) * w * 0.92;
    const fy = -drop + sz * 0.42;
    foamBuckets[i % 2].push({
      w: sz,
      h: sz * 0.72,
      d: sz,
      x: fx,
      y: fy,
      z: fz,
      color: i % 4 === 0 ? '#6bc8fa' : '#eff9ff',
    });
  }
  const foamCubes: THREE.Mesh[] = [];
  foamBuckets.forEach((specs, idx) => {
    const mesh = mergeColoredBoxes(specs, { name: `waterfall-foam-${idx}`, castShadow: false, receiveShadow: true });
    mesh.userData.baseY = 0;
    mesh.userData.phase = idx * Math.PI;
    foamCubes.push(mesh);
    group.add(mesh);
  });

  group.userData.streakTextures = [streakTex];
  group.userData.foamCubes = foamCubes;
  return group;
}

/**
 * Adds purely visual river & bridge enhancements (zero physics/grid/gen edits):
 * - Crownline: white-concrete asphalt river bridge at the route/river crossing,
 *   one voxel mini-waterfall just upstream, and clustered grey riverbank boulders.
 * - `?scene=ref`: mini-waterfall at the central river step and white-concrete
 *   curb ends on the left asphalt approach.
 */
export function createRiverVisualEnhancements(grid: VoxelGrid, track: Track): THREE.Group | null {
  const group = new THREE.Group();
  group.name = 'river-visual-enhancements';
  const streakTextures: THREE.Texture[] = [];
  const foamCubes: THREE.Mesh[] = [];

  const registerWaterfall = (wf: THREE.Group) => {
    group.add(wf);
    const texs = wf.userData.streakTextures as THREE.Texture[] | undefined;
    if (texs) streakTextures.push(...texs);
    const cubes = wf.userData.foamCubes as THREE.Mesh[] | undefined;
    if (cubes) foamCubes.push(...cubes);
  };

  if (track.name === 'Ref Diorama') {
    const OX = 110;
    const OY = 110;
    // Central mini waterfall between the upper and lower wooden bridges
    const wfX = 294 + OX;
    const wfY = 200 + OY;
    const wfYaw = Math.atan2(0.65, -0.76);
    registerWaterfall(createMiniWaterfallGroup(wfX, wfY, -0.4, 3.8, wfYaw, 28));

    // White concrete parapet curbs at the very end of the left asphalt approach (clear of the wooden bridge)
    const asphYaw = Math.atan2(-203, 325);
    const curbGroup = createAsphaltBridgeGroup(238 + OX, 212 + OY, 0.25, asphYaw, 34, 24, false);
    group.add(curbGroup);
  } else if (track.id === 'crownline-circuit') {
    // White-concrete bridge parapets & deck fascia along the Figure-8 overpass (`deck: true` samples)
    const deckSamples = track.samples.filter((sm) => sm.deck);
    if (deckSamples.length >= 2) {
      const cfg = VISUAL_CONFIG.props.asphaltBridge;
      const S = WORLD_SCALE;
      const halfW = (track.width * 0.5 + 3.2) * S;
      const boxes: ColoredBoxSpec[] = [];
      const first = deckSamples[0];
      const last = deckSamples[deckSamples.length - 1];
      const mid = deckSamples[Math.floor(deckSamples.length * 0.5)];
      const dx = last.x - first.x;
      const dy = last.y - first.y;
      const lenWu = Math.hypot(dx, dy) + 18;
      const len = lenWu * S;
      const yaw = Math.atan2(dy, dx);
      const firstZ = grid.groundHeightForWorld(first.x, first.y, first.z ?? 30);
      const midZ = grid.groundHeightForWorld(mid.x, mid.y, mid.z ?? 30);
      const lastZ = grid.groundHeightForWorld(last.x, last.y, last.z ?? 30);

      const bridgeGroup = new THREE.Group();
      bridgeGroup.name = 'circuit-overpass-parapets';
      bridgeGroup.position.set(toSceneX(mid.x), ROAD_Y + midZ * S, toSceneZ(mid.y));
      bridgeGroup.rotation.order = 'YXZ';
      bridgeGroup.rotation.y = -yaw;
      bridgeGroup.rotation.z = Math.atan2((lastZ - firstZ) * S, len);

      const postCount = Math.max(8, Math.round(len / 4.5));
      for (const side of [-1, 1] as const) {
        const z = side * halfW;
        boxes.push({ w: len, h: 1.05, d: 1.05, x: 0, y: -0.35, z, color: cfg.deckSide });
        boxes.push({ w: len, h: 1.35, d: 0.85, x: 0, y: 0.85, z, color: cfg.curbSide });
        boxes.push({ w: len + 0.4, h: 0.36, d: 1.05, x: 0, y: 1.68, z, color: cfg.curbTop });
        for (let i = 0; i <= postCount; i += 1) {
          const px = -len / 2 + (len / postCount) * i;
          boxes.push({ w: 0.72, h: 1.95, d: 1.12, x: px, y: 1.0, z, color: cfg.curbTop });
        }
      }

      bridgeGroup.add(mergeColoredBoxes(boxes, { name: 'circuit-overpass-merged', castShadow: true, receiveShadow: true }));
      group.add(bridgeGroup);
    }
  }

  group.userData.streakTextures = streakTextures;
  group.userData.foamCubes = foamCubes;
  return group.children.length > 0 ? group : null;
}

export function updateWaterfallFoam(foamGroup: THREE.Group, time: number, reducedMotion: boolean): void {
  const baseOpacity = VISUAL_CONFIG.water.waterfallDiscOpacity;
  for (const child of foamGroup.children) {
    const mesh = child as THREE.Mesh;
    const mat = mesh.material as THREE.MeshBasicMaterial | undefined;
    if (mat && mesh.userData.phase !== undefined && mesh.userData.baseY === undefined) {
      mat.opacity = reducedMotion
        ? baseOpacity
        : 0.5 + 0.18 * Math.sin(time * 2.6 + (mesh.userData.phase as number));
    }
  }
  const foamCubes = foamGroup.userData.foamCubes as THREE.Mesh[] | undefined;
  if (foamCubes) {
    for (const cube of foamCubes) {
      const baseY = cube.userData.baseY as number;
      const phase = cube.userData.phase as number;
      cube.position.y = reducedMotion ? baseY : baseY + Math.sin(time * 4.2 + phase) * 0.12;
    }
  }
  const streakTextures = foamGroup.userData.streakTextures as THREE.Texture[] | undefined;
  if (streakTextures && !reducedMotion) {
    streakTextures.forEach((tex, i) => {
      tex.offset.y = -((time * 0.9 + i * 0.37) % 1);
    });
  }
}

export function disposeWaterfallFoam(foamGroup: THREE.Group): void {
  foamGroup.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (mesh.geometry) mesh.geometry.dispose();
    const mat = mesh.material;
    if (Array.isArray(mat)) mat.forEach((m) => m.dispose());
    else if (mat) mat.dispose();
  });
  (foamGroup.userData.streakTextures as THREE.Texture[] | undefined)?.forEach((tex) => tex.dispose());
}
