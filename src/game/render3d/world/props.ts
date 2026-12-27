import * as THREE from 'three';
import { sampleAtDistance } from '../../track/geometry';
import type { Track } from '../../types';
import { hash2d, mulberry32 } from '../../utils';
import { FLAG_ROAD, FLAG_SHOULDER, FLAG_WALL, type VoxelGrid, type VoxelPropPlacement } from '../../voxel/grid';
import { MAT_GRASS } from '../../voxel/materials';
import type { CheckpointGate } from '../../voxel/nav';
import {
  createBlockyTreeGeometry,
  createBushGeometry,
  createCrateGeometry,
  createFenceGeometry,
  createFlowerHeadGeometry,
  createFlowerStemGeometry,
  createGrassTuftGeometry,
  createRockGeometry,
  createTireStackGeometry,
  createVoxelTreeGeometry,
} from '../../voxel/voxObject';
import { ROAD_Y, WORLD_SCALE, toSceneX, toSceneZ } from '../constants';
import type { QualityProfile } from '../qualityProfile';
import { createGridTexture, createStartBannerTexture } from '../textures';
import { VISUAL_CONFIG } from '../visualConfig';
import {
  addSpatialInstancedMeshes,
  mergeColoredBoxes,
  type ColoredBoxSpec,
  type SpatialInstanceItem,
} from './meshUtils';

function landmarkBox(
  w: number,
  h: number,
  d: number,
  color: string,
  x: number,
  y: number,
  z: number,
  mat?: THREE.Material,
): THREE.Mesh {
  const mesh = new THREE.Mesh(
    new THREE.BoxGeometry(w, h, d),
    mat ?? new THREE.MeshLambertMaterial({ color, flatShading: true }),
  );
  mesh.position.set(x, y, z);
  return mesh;
}

/**
 * Per-prop landmark structures: grandstands, pit garage, gantry,
 * truss/concrete/wooden bridges and jump ramps. Built along local +X (yaw
 * convention: rotation.y = -prop.yaw maps +X to the authored heading).
 */
export function createLandmarkGroup(prop: VoxelPropPlacement): THREE.Group {
  const group = new THREE.Group();
  group.position.set(toSceneX(prop.x), ROAD_Y + prop.z * WORLD_SCALE, toSceneZ(prop.y));
  group.rotation.y = -prop.yaw;
  const S = WORLD_SCALE;
  switch (prop.kind) {
    case 'grandstand': {
      const len = 360 * S;
      const depth = 110 * S;
      const tiers = 6;
      const tierH = 9 * S;
      for (let i = 0; i < tiers; i += 1) {
        group.add(
          landmarkBox(
            len,
            tierH,
            depth / tiers,
            i % 2 === 0 ? '#d7dee6' : '#b7c2cd',
            0,
            tierH * (i + 0.5),
            depth / 2 - (i + 0.5) * (depth / tiers),
          ),
        );
      }
      group.add(landmarkBox(len * 1.04, 1.6 * S * 4, 0.8, '#e12b26', 0, tiers * tierH - 2 * S, -depth / 2 - 0.4));
      const roofY = tiers * tierH + 8 * S;
      group.add(landmarkBox(len * 1.06, 1.2, depth * 1.15, '#5b6670', 0, roofY, depth * 0.08));
      for (const px of [-len / 2 + 3, len / 2 - 3]) {
        for (const pz of [-depth / 2 + 3, depth / 2 - 3]) {
          group.add(landmarkBox(1.1, roofY, 1.1, '#8b95a0', px, roofY / 2, pz));
        }
      }
      break;
    }
    case 'pit-garage': {
      group.add(landmarkBox(220 * S, 30 * S, 90 * S, '#d8dde2', 0, 15 * S, 0));
      group.add(landmarkBox(232 * S, 3 * S, 100 * S, '#6b7680', 0, 31.5 * S, 0));
      group.add(landmarkBox(224 * S, 4 * S, 1.2, '#e12b26', 0, 26 * S, -45 * S - 0.6));
      for (let i = 0; i < 5; i += 1) {
        group.add(landmarkBox(24 * S, 18 * S, 1.2, '#3a444d', -80 * S + i * 40 * S, 9 * S, -45 * S - 0.6));
      }
      break;
    }
    case 'gantry': {
      const span = 180 * S;
      const postMat = new THREE.MeshLambertMaterial({ color: '#d8dee4', flatShading: true });
      for (const side of [-1, 1]) {
        group.add(landmarkBox(1.2, 22 * S, 1.2, '#d8dee4', (side * span) / 2, 11 * S, 0, postMat));
      }
      group.add(landmarkBox(span + 6 * S, 7 * S, 1.5 * S, '#33566e', 0, 20 * S, 0));
      group.add(landmarkBox(span + 6 * S, 1.6 * S, 1.7 * S, '#f5ebd2', 0, 16.5 * S, 0));
      break;
    }
    case 'truss-bridge':
    case 'concrete-bridge': {
      const isTruss = prop.kind === 'truss-bridge';
      const length = prop.scale * S;
      const halfW = Math.min(55, Math.max(24, prop.scale * 0.16)) * S;
      const topY = prop.height * S;
      const mat = new THREE.MeshLambertMaterial({
        color: isTruss ? '#7c8b96' : '#a9b2b9',
        flatShading: true,
      });
      const bays = Math.max(4, Math.round(prop.scale / 60));
      const bayLen = length / bays;
      for (const side of [-1, 1]) {
        const z = side * halfW;
        group.add(landmarkBox(length, 0.5, 0.5, '#7c8b96', 0, 0.4, z, mat));
        group.add(landmarkBox(length, 0.5, 0.5, '#7c8b96', 0, topY, z, mat));
        for (let i = 0; i <= bays; i += 1) {
          const x = -length / 2 + i * bayLen;
          group.add(landmarkBox(0.5, topY, 0.5, '#7c8b96', x, topY / 2, z, mat));
          if (isTruss && i < bays) {
            const diagLen = Math.hypot(bayLen, topY);
            const diag = landmarkBox(diagLen, 0.4, 0.4, '#7c8b96', x + bayLen / 2, topY / 2, z, mat);
            diag.rotation.z = (i % 2 === 0 ? 1 : -1) * Math.atan2(topY, bayLen);
            group.add(diag);
          }
        }
      }
      break;
    }
    case 'wooden-bridge': {
      const bCfg = VISUAL_CONFIG.props.woodenBridge;
      const length = prop.scale * S;
      const width = bCfg.widthWu * S;
      const plankColors = [bCfg.plankLight, bCfg.plankMid, bCfg.plankDark];
      const boxes: ColoredBoxSpec[] = [];
      const plankCount = Math.max(8, Math.round(length / 1.55));
      const plankLen = length / plankCount;
      for (let i = 0; i < plankCount; i += 1) {
        boxes.push({
          w: plankLen * 0.86,
          h: 0.34,
          d: width,
          x: -length / 2 + plankLen * (i + 0.5),
          y: 0.55,
          z: 0,
          color: plankColors[(i * 7 + (i % 2)) % 3],
        });
      }
      // Longitudinal underside stringer beams + cross-beams
      for (const zOff of [-width * 0.34, 0, width * 0.34]) {
        boxes.push({ w: length * 0.98, h: 0.55, d: 0.55, x: 0, y: 0.12, z: zOff, color: bCfg.post });
      }
      const pillarXs = length > 18 ? [-length * 0.34, 0, length * 0.34] : [-length * 0.3, length * 0.3];
      for (const px of pillarXs) {
        boxes.push({ w: 0.65, h: 0.65, d: width * 0.92, x: px, y: -0.35, z: 0, color: bCfg.post });
      }
      for (const side of [-1, 1]) {
        const z = side * (width / 2 - 0.35);
        // Side deck curb beam + top & mid rails
        boxes.push({ w: length, h: 0.52, d: 0.52, x: 0, y: 0.36, z, color: bCfg.rail });
        boxes.push({ w: length, h: 0.32, d: 0.36, x: 0, y: 2.2, z, color: bCfg.rail });
        boxes.push({ w: length, h: 0.24, d: 0.28, x: 0, y: 1.32, z, color: bCfg.rail });
        const postCount = Math.max(4, Math.round(length / 3.4));
        for (let i = 0; i <= postCount; i += 1) {
          const px = -length / 2 + (length / postCount) * i;
          boxes.push({ w: 0.46, h: 2.45, d: 0.46, x: px, y: 1.25, z, color: bCfg.post });
          boxes.push({ w: 0.58, h: 0.18, d: 0.58, x: px, y: 2.52, z, color: bCfg.rail });
        }
        // Submerged timber support pilings reaching down into the riverbed
        for (const px of pillarXs) {
          boxes.push({ w: 0.78, h: 5.6, d: 0.78, x: px, y: -2.55, z: side * (width / 2 - 0.95), color: bCfg.post });
        }
      }
      group.add(mergeColoredBoxes(boxes, { name: 'wooden-bridge-merged', castShadow: true, receiveShadow: true }));
      break;
    }
    case 'ramp-block': {
      const len = 26 * S;
      const wid = 20 * S;
      const hgt = prop.height * S;
      const positions = new Float32Array([
        -len / 2, 0, -wid / 2, len / 2, hgt, -wid / 2, len / 2, hgt, wid / 2,
        -len / 2, 0, -wid / 2, len / 2, hgt, wid / 2, -len / 2, 0, wid / 2,
        len / 2, 0, wid / 2, len / 2, hgt, wid / 2, len / 2, hgt, -wid / 2,
        len / 2, 0, wid / 2, len / 2, hgt, -wid / 2, len / 2, 0, -wid / 2,
        -len / 2, 0, -wid / 2, len / 2, 0, -wid / 2, len / 2, hgt, -wid / 2,
        -len / 2, 0, wid / 2, len / 2, hgt, wid / 2, len / 2, 0, wid / 2,
      ]);
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
      geo.computeVertexNormals();
      const wedge = new THREE.Mesh(
        geo,
        new THREE.MeshLambertMaterial({ color: VISUAL_CONFIG.props.woodenBridge.plankLight, flatShading: true, side: THREE.DoubleSide }),
      );
      group.add(wedge);
      break;
    }
    default:
      break;
  }
  return group;
}

let cachedContactAoTexture: THREE.CanvasTexture | null = null;

function getContactAoTexture(): THREE.CanvasTexture {
  if (cachedContactAoTexture) return cachedContactAoTexture;
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const half = size / 2;
  const grad = ctx.createRadialGradient(half, half, 2, half, half, half);
  grad.addColorStop(0, 'rgba(20, 34, 10, 0.36)');
  grad.addColorStop(0.55, 'rgba(24, 40, 12, 0.18)');
  grad.addColorStop(1, 'rgba(24, 40, 12, 0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  cachedContactAoTexture = tex;
  return tex;
}

/**
 * Compresses oversized decorative cluster tree scales visually (without touching
 * `gen.ts` or physics) so trees keep reference-like diorama proportions and
 * never overhang or block the road, bridges, or Base Camp terraces.
 */
function visualTreeScale(rawScale: number): number {
  if (rawScale >= 3.2) {
    return 2.15 + Math.min(0.75, (rawScale - 3.2) * 0.24);
  }
  return Math.max(1.55, Math.min(2.75, rawScale * 1.12));
}

function visualBushScale(rawScale: number): number {
  return Math.max(1.45, Math.min(2.35, 1.25 + rawScale * 1.35));
}

function visualConiferScale(rawScale: number): number {
  return Math.max(1.45, Math.min(2.3, rawScale * 1.35));
}

function rockVariantFor(p: VoxelPropPlacement): 0 | 1 | 2 {
  if (p.scale < 2.2) return 0;
  if (p.scale >= 4.0) return 2;
  const h = hash2d(Math.round(p.x * 0.5), Math.round(p.y * 0.5), 719);
  if (p.scale >= 3.35 && h > 0.35) return 2;
  return h < 0.22 ? 0 : 1;
}

function visualRockScale(rawScale: number, variant: 0 | 1 | 2): number {
  if (variant === 0) return Math.max(1.0, Math.min(1.65, rawScale * 0.88));
  if (variant === 2) return Math.max(1.5, Math.min(2.45, rawScale * 0.56));
  return Math.max(1.15, Math.min(1.85, rawScale * 0.64));
}

function addContactAoMeshes(
  parent: THREE.Group,
  activeProps: readonly VoxelPropPlacement[],
  worldWidth: number,
  worldHeight: number,
): void {
  const items: SpatialInstanceItem[] = [];
  const dummy = new THREE.Object3D();
  for (const p of activeProps) {
    let radius = 0;
    if (p.kind === 'tree') {
      if (p.scale < 0.92) {
        const bScale = visualBushScale(p.scale);
        radius = Math.max(1.2, bScale * 1.25);
      } else {
        const tScale = visualTreeScale(p.scale);
        radius = Math.max(1.2, tScale * 1.35);
      }
    } else if (p.kind === 'conifer') {
      const cScale = visualConiferScale(p.scale);
      radius = Math.max(1.1, cScale * 1.15);
    } else if (p.kind === 'rock') {
      const rv = rockVariantFor(p);
      const rScale = visualRockScale(p.scale, rv);
      const mult = rv === 2 ? 1.85 : rv === 1 ? 1.45 : 1.05;
      radius = Math.max(0.9, rScale * mult);
    }
    if (radius <= 0) continue;
    dummy.position.set(toSceneX(p.x), ROAD_Y + p.z * WORLD_SCALE + 0.06, toSceneZ(p.y));
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(radius, 1, radius);
    dummy.updateMatrix();
    items.push({ worldX: p.x, worldY: p.y, matrix: dummy.matrix.clone() });
  }
  if (items.length === 0) return;
  const geo = new THREE.PlaneGeometry(2, 2);
  geo.rotateX(-Math.PI / 2);
  const mat = new THREE.MeshBasicMaterial({
    map: getContactAoTexture(),
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  addSpatialInstancedMeshes(parent, items, geo, mat, {
    name: 'prop-contact-ao',
    worldWidth,
    worldHeight,
    castShadow: false,
    receiveShadow: false,
    renderOrder: 2,
    radiusMargin: 6,
  });
}

export function buildInstancedVoxelProps(grid: VoxelGrid, track: Track): THREE.Group {
  const group = new THREE.Group();
  group.name = 'voxel-props';
  const sizes = VISUAL_CONFIG.props.voxelSizes;

  const activeProps = grid.props.filter((p) => p.hp > 0);
  const byKind = new Map<VoxelPropPlacement['kind'], VoxelPropPlacement[]>();
  for (const prop of activeProps) {
    let list = byKind.get(prop.kind);
    if (!list) {
      list = [];
      byKind.set(prop.kind, list);
    }
    list.push(prop);
  }

  const dummy = new THREE.Object3D();

  const tires = byKind.get('tire-stack') ?? [];
  if (tires.length > 0) {
    const geo = createTireStackGeometry(sizes.tireStack);
    const mat = new THREE.MeshLambertMaterial({ color: '#ffffff', vertexColors: true });
    const mesh = new THREE.InstancedMesh(geo, mat, tires.length);
    tires.forEach((p, idx) => {
      dummy.position.set(toSceneX(p.x), ROAD_Y + p.z * WORLD_SCALE, toSceneZ(p.y));
      dummy.rotation.set(0, p.yaw, 0);
      dummy.scale.set(p.scale, p.scale, p.scale);
      dummy.updateMatrix();
      mesh.setMatrixAt(idx, dummy.matrix);
    });
    mesh.instanceMatrix.needsUpdate = true;
    group.add(mesh);
  }

  const cubeVoxel = grid.voxelXYSizeWu === grid.voxelZSizeWu;

  const broadleafAll = byKind.get('tree') ?? [];
  const bushes: VoxelPropPlacement[] = [];
  const treeBuckets: [VoxelPropPlacement[], VoxelPropPlacement[], VoxelPropPlacement[]] = [[], [], []];
  for (const p of broadleafAll) {
    if (p.scale < 0.92) {
      bushes.push(p);
    } else {
      const v = Math.floor(hash2d(Math.round(p.x * 0.5), Math.round(p.y * 0.5), 701) * 3) as 0 | 1 | 2;
      treeBuckets[v].push(p);
    }
  }

  for (const variant of [0, 1, 2] as const) {
    const list = treeBuckets[variant];
    if (list.length === 0) continue;
    const geo = cubeVoxel
      ? createBlockyTreeGeometry(false, 1)
      : createVoxelTreeGeometry(false, sizes.tree, variant);
    const mat = new THREE.MeshLambertMaterial({ color: '#ffffff', vertexColors: true });
    const items: SpatialInstanceItem[] = list.map((p) => {
      const s = cubeVoxel ? p.scale : visualTreeScale(p.scale);
      dummy.position.set(toSceneX(p.x), ROAD_Y + p.z * WORLD_SCALE, toSceneZ(p.y));
      dummy.rotation.set(0, p.yaw, 0);
      dummy.scale.set(s, s, s);
      dummy.updateMatrix();
      return { worldX: p.x, worldY: p.y, matrix: dummy.matrix.clone() };
    });
    addSpatialInstancedMeshes(group, items, geo, mat, {
      name: `trees-variant-${variant}`,
      worldWidth: grid.worldWidth,
      worldHeight: grid.worldHeight,
      castShadow: true,
      receiveShadow: true,
      radiusMargin: 16,
    });
  }

  if (bushes.length > 0) {
    const geo = createBushGeometry(sizes.bush);
    const mat = new THREE.MeshLambertMaterial({ color: '#ffffff', vertexColors: true });
    const items: SpatialInstanceItem[] = bushes.map((p) => {
      const s = visualBushScale(p.scale);
      dummy.position.set(toSceneX(p.x), ROAD_Y + p.z * WORLD_SCALE, toSceneZ(p.y));
      dummy.rotation.set(0, p.yaw, 0);
      dummy.scale.set(s, s * 0.92, s);
      dummy.updateMatrix();
      return { worldX: p.x, worldY: p.y, matrix: dummy.matrix.clone() };
    });
    addSpatialInstancedMeshes(group, items, geo, mat, {
      name: 'round-bushes',
      worldWidth: grid.worldWidth,
      worldHeight: grid.worldHeight,
      castShadow: true,
      receiveShadow: true,
      radiusMargin: 10,
    });
  }

  const conifers = byKind.get('conifer') ?? [];
  if (conifers.length > 0) {
    const geo = cubeVoxel ? createBlockyTreeGeometry(true, 1) : createVoxelTreeGeometry(true, sizes.conifer);
    const mat = new THREE.MeshLambertMaterial({ color: '#ffffff', vertexColors: true });
    const items: SpatialInstanceItem[] = conifers.map((p) => {
      const s = cubeVoxel ? p.scale : visualConiferScale(p.scale);
      dummy.position.set(toSceneX(p.x), ROAD_Y + p.z * WORLD_SCALE, toSceneZ(p.y));
      dummy.rotation.set(0, p.yaw, 0);
      dummy.scale.set(s, s, s);
      dummy.updateMatrix();
      return { worldX: p.x, worldY: p.y, matrix: dummy.matrix.clone() };
    });
    addSpatialInstancedMeshes(group, items, geo, mat, {
      name: 'conifers',
      worldWidth: grid.worldWidth,
      worldHeight: grid.worldHeight,
      castShadow: true,
      receiveShadow: true,
      radiusMargin: 14,
    });
  }

  const crates = byKind.get('crate') ?? [];
  if (crates.length > 0) {
    const geo = createCrateGeometry(sizes.crate);
    const mat = new THREE.MeshLambertMaterial({ color: '#ffffff', vertexColors: true });
    const mesh = new THREE.InstancedMesh(geo, mat, crates.length);
    crates.forEach((p, idx) => {
      dummy.position.set(toSceneX(p.x), ROAD_Y + p.z * WORLD_SCALE, toSceneZ(p.y));
      dummy.rotation.set(0, p.yaw, 0);
      dummy.scale.set(p.scale, p.scale, p.scale);
      dummy.updateMatrix();
      mesh.setMatrixAt(idx, dummy.matrix);
    });
    mesh.instanceMatrix.needsUpdate = true;
    group.add(mesh);
  }

  for (const p of byKind.get('lighthouse') ?? []) {
    const tower = new THREE.Group();
    tower.position.set(toSceneX(p.x), ROAD_Y + p.z * WORLD_SCALE, toSceneZ(p.y));
    const base = new THREE.Mesh(
      new THREE.BoxGeometry(3.2, 5.5, 3.2),
      new THREE.MeshLambertMaterial({ color: '#f3ebd8', flatShading: true }),
    );
    base.position.y = 2.75;
    const band = new THREE.Mesh(
      new THREE.BoxGeometry(3.3, 2.0, 3.3),
      new THREE.MeshLambertMaterial({ color: '#d94836', flatShading: true }),
    );
    band.position.y = 5.5;
    const beacon = new THREE.Mesh(
      new THREE.BoxGeometry(2.0, 1.5, 2.0),
      new THREE.MeshBasicMaterial({ color: '#ffcf54' }),
    );
    beacon.position.y = 7.25;
    tower.add(base, band, beacon);
    group.add(tower);
  }

  if (String(track.id) !== 'voxel-ascent' && String(track.id) !== 'crownline-circuit') {
    const roadW = track.width * WORLD_SCALE;
    const startZ = grid.groundHeightForWorld(track.startPoint.x, track.startPoint.y, 100);
    const startHolder = new THREE.Group();
    startHolder.position.set(
      toSceneX(track.startPoint.x),
      ROAD_Y + startZ * WORLD_SCALE + 0.06,
      toSceneZ(track.startPoint.y),
    );
    const startTx = Math.cos(track.startHeading);
    const startTy = Math.sin(track.startHeading);
    startHolder.rotation.y = Math.atan2(startTx, startTy);

    const checker = new THREE.Mesh(
      new THREE.PlaneGeometry(roadW, 2.8),
      new THREE.MeshLambertMaterial({ map: createGridTexture(), color: '#ffffff' }),
    );
    checker.rotation.x = -Math.PI / 2;
    startHolder.add(checker);

    const postMat = new THREE.MeshLambertMaterial({ color: '#d8dee4', flatShading: true });
    const leftPost = new THREE.Mesh(new THREE.BoxGeometry(0.9, 6.2, 0.9), postMat);
    leftPost.position.set(-roadW * 0.5 - 0.6, 3.1, 0);
    const rightPost = new THREE.Mesh(new THREE.BoxGeometry(0.9, 6.2, 0.9), postMat);
    rightPost.position.set(roadW * 0.5 + 0.6, 3.1, 0);
    const banner = new THREE.Mesh(
      new THREE.BoxGeometry(roadW + 2.0, 1.8, 0.65),
      new THREE.MeshLambertMaterial({ map: createStartBannerTexture(track.name), color: '#ffffff' }),
    );
    banner.position.set(0, 5.4, 0);
    startHolder.add(leftPost, rightPost, banner);
    group.add(startHolder);
  }

  const rocks = byKind.get('rock') ?? [];
  if (rocks.length > 0) {
    const rockBuckets: [VoxelPropPlacement[], VoxelPropPlacement[], VoxelPropPlacement[]] = [[], [], []];
    for (const p of rocks) {
      rockBuckets[rockVariantFor(p)].push(p);
    }
    for (const variant of [0, 1, 2] as const) {
      const list = rockBuckets[variant];
      if (list.length === 0) continue;
      const geo = createRockGeometry(sizes.rock, variant);
      const mat = new THREE.MeshLambertMaterial({ color: '#ffffff', vertexColors: true, flatShading: true });
      const items: SpatialInstanceItem[] = list.map((p) => {
        const s = visualRockScale(p.scale, variant);
        dummy.position.set(toSceneX(p.x), ROAD_Y + p.z * WORLD_SCALE, toSceneZ(p.y));
        dummy.rotation.set(0, p.yaw, 0);
        dummy.scale.set(s, s * 0.85, s);
        dummy.updateMatrix();
        return { worldX: p.x, worldY: p.y, matrix: dummy.matrix.clone() };
      });
      addSpatialInstancedMeshes(group, items, geo, mat, {
        name: `rocks-size-${variant}`,
        worldWidth: grid.worldWidth,
        worldHeight: grid.worldHeight,
        castShadow: true,
        receiveShadow: true,
        radiusMargin: 12,
      });
    }
  }

  const fences = byKind.get('fence') ?? [];
  if (fences.length > 0) {
    const geo = createFenceGeometry(sizes.fence);
    const mat = new THREE.MeshLambertMaterial({ color: '#ffffff', vertexColors: true });
    const items: SpatialInstanceItem[] = fences.map((p) => {
      dummy.position.set(toSceneX(p.x), ROAD_Y + p.z * WORLD_SCALE, toSceneZ(p.y));
      dummy.rotation.set(0, -p.yaw, 0);
      dummy.scale.set(p.scale, p.scale, p.scale);
      dummy.updateMatrix();
      return { worldX: p.x, worldY: p.y, matrix: dummy.matrix.clone() };
    });
    addSpatialInstancedMeshes(group, items, geo, mat, {
      name: 'fences',
      worldWidth: grid.worldWidth,
      worldHeight: grid.worldHeight,
      castShadow: true,
      receiveShadow: true,
      radiusMargin: 10,
    });
  }

  // Subtle ambient-occlusion grounding discs under trees, bushes, and rocks.
  addContactAoMeshes(group, activeProps, grid.worldWidth, grid.worldHeight);

  for (const kind of ['grandstand', 'pit-garage', 'gantry', 'truss-bridge', 'concrete-bridge', 'wooden-bridge', 'ramp-block'] as const) {
    for (const p of byKind.get(kind) ?? []) {
      if (kind === 'gantry' && Math.hypot(p.x - track.startPoint.x, p.y - track.startPoint.y) < 30) continue;
      group.add(createLandmarkGroup(p));
    }
  }

  return group;
}

export function createFlowerScatter(grid: VoxelGrid, profile: QualityProfile, track: Track): THREE.Group | null {
  const pCfg = VISUAL_CONFIG.props;
  const rng = mulberry32(pCfg.flowerSeed);
  const group = new THREE.Group();
  group.name = 'flower-scatter';
  const dummy = new THREE.Object3D();

  const corridorPoint = (): { x: number; y: number } => {
    const s = rng() * Math.max(1050, track.length);
    const pt = sampleAtDistance(track, s);
    const side = rng() < 0.5 ? -1 : 1;
    const lat = 88 + rng() * 240;
    return { x: pt.x + pt.nx * side * lat, y: pt.y + pt.ny * side * lat };
  };
  const canScatter = (px: number, py: number): number | null => {
    const cx = grid.worldToColX(px);
    const cy = grid.worldToColY(py);
    if (!grid.inBoundsCol(cx, cy)) return null;
    if (grid.getMaterial(cx, cy) !== MAT_GRASS) return null;
    if ((grid.flags[cy * grid.colsX + cx] & (FLAG_ROAD | FLAG_SHOULDER | FLAG_WALL)) !== 0) return null;
    if (grid.deckLevels[cy * grid.colsX + cx] > 0) return null;
    const h = grid.getHeightWu(cx, cy);
    for (const [ox, oy] of [[2, 0], [-2, 0], [0, 2], [0, -2]] as const) {
      const ncx = cx + ox;
      const ncy = cy + oy;
      if (grid.inBoundsCol(ncx, ncy) && Math.abs(grid.getHeightWu(ncx, ncy) - h) > 3.5) return null;
    }
    return h;
  };

  // White, yellow, and red voxel flowers in small natural clusters (stems + blossoms)
  const isRef = track.name === 'Ref Diorama';
  const flowerTarget = isRef
    ? 420
    : profile.tier === 'mobile-low'
      ? pCfg.flowerAttemptsMobile
      : pCfg.flowerAttemptsDesktop;
  const flowerStemItems: SpatialInstanceItem[] = [];
  const flowerHeadItems: SpatialInstanceItem[] = [];
  let flowerGuard = 0;
  while (flowerStemItems.length < flowerTarget && flowerGuard++ < flowerTarget * 3) {
    const centre =
      !isRef && rng() < 0.55
        ? corridorPoint()
        : { x: 24 + rng() * (grid.worldWidth - 48), y: 24 + rng() * (grid.worldHeight - 48) };
    const clusterSize = 3 + Math.floor(rng() * 4);
    // Keep each small cluster focused on 1-2 harmonious flower colors like the reference
    const primaryColor = pCfg.flowerColors[Math.floor(rng() * pCfg.flowerColors.length)];
    for (let k = 0; k < clusterSize && flowerStemItems.length < flowerTarget; k += 1) {
      const ang = rng() * Math.PI * 2;
      const rad = 2.5 + rng() * 14;
      const pt = { x: centre.x + Math.cos(ang) * rad, y: centre.y + Math.sin(ang) * rad };
      const h = canScatter(pt.x, pt.y);
      if (h === null) continue;
      const s = 0.85 + rng() * 0.45;
      dummy.position.set(toSceneX(pt.x), ROAD_Y + h * WORLD_SCALE + 0.02, toSceneZ(pt.y));
      dummy.rotation.set(0, rng() * Math.PI, 0);
      dummy.scale.set(s, s, s);
      dummy.updateMatrix();
      const mat4 = dummy.matrix.clone();
      const colHex = rng() < 0.7 ? primaryColor : pCfg.flowerColors[Math.floor(rng() * pCfg.flowerColors.length)];
      flowerStemItems.push({ worldX: pt.x, worldY: pt.y, matrix: mat4 });
      flowerHeadItems.push({ worldX: pt.x, worldY: pt.y, matrix: mat4, color: new THREE.Color(colHex) });
    }
  }
  if (flowerStemItems.length > 0) {
    const stemGeo = createFlowerStemGeometry(pCfg.voxelSizes.flowerStem);
    const stemMat = new THREE.MeshLambertMaterial({ color: '#ffffff', vertexColors: true });
    addSpatialInstancedMeshes(group, flowerStemItems, stemGeo, stemMat, {
      name: 'flower-stems',
      worldWidth: grid.worldWidth,
      worldHeight: grid.worldHeight,
      castShadow: false,
      receiveShadow: false,
      radiusMargin: 6,
    });
    const headGeo = createFlowerHeadGeometry(pCfg.voxelSizes.flowerHead);
    const headMat = new THREE.MeshLambertMaterial({ color: '#ffffff' });
    addSpatialInstancedMeshes(group, flowerHeadItems, headGeo, headMat, {
      name: 'flower-blossoms',
      worldWidth: grid.worldWidth,
      worldHeight: grid.worldHeight,
      castShadow: false,
      receiveShadow: false,
      radiusMargin: 6,
    });
  }

  // Tall grass tufts in tight natural clusters of 3-5 blades
  const tuftTarget = isRef
    ? 360
    : profile.tier === 'mobile-low'
      ? pCfg.tuftAttemptsMobile
      : pCfg.tuftAttemptsDesktop;
  const tuftItems: SpatialInstanceItem[] = [];
  let tuftGuard = 0;
  while (tuftItems.length < tuftTarget && tuftGuard++ < tuftTarget * 5) {
    const centre =
      !isRef && rng() < 0.65
        ? corridorPoint()
        : { x: 24 + rng() * (grid.worldWidth - 48), y: 24 + rng() * (grid.worldHeight - 48) };
    const clusterCount = 3 + Math.floor(rng() * 3);
    for (let k = 0; k < clusterCount && tuftItems.length < tuftTarget; k += 1) {
      const pt = { x: centre.x + (rng() - 0.5) * 20, y: centre.y + (rng() - 0.5) * 20 };
      const h = canScatter(pt.x, pt.y);
      if (h === null) continue;
      const s = 0.78 + rng() * 0.52;
      dummy.position.set(toSceneX(pt.x), ROAD_Y + h * WORLD_SCALE + 0.02, toSceneZ(pt.y));
      dummy.rotation.set((rng() - 0.5) * 0.14, rng() * Math.PI, (rng() - 0.5) * 0.14);
      dummy.scale.set(s, s * (0.85 + rng() * 0.45), s);
      dummy.updateMatrix();
      tuftItems.push({
        worldX: pt.x,
        worldY: pt.y,
        matrix: dummy.matrix.clone(),
        color: new THREE.Color(pCfg.tuftColors[Math.floor(rng() * pCfg.tuftColors.length)]),
      });
    }
  }
  if (tuftItems.length > 0) {
    const geo = createGrassTuftGeometry(pCfg.voxelSizes.grassTuft);
    const mat = new THREE.MeshLambertMaterial({ color: '#ffffff', vertexColors: true, flatShading: true });
    addSpatialInstancedMeshes(group, tuftItems, geo, mat, {
      name: 'grass-tufts',
      worldWidth: grid.worldWidth,
      worldHeight: grid.worldHeight,
      castShadow: false,
      receiveShadow: true,
      radiusMargin: 6,
    });
  }

  return group.children.length > 0 ? group : null;
}

export function createCheckpointGateGroup(
  grid: VoxelGrid,
  gatesOverride?: CheckpointGate[],
): {
  group: THREE.Group;
  setActive: (index: number) => void;
  dispose: () => void;
} {
  const group = new THREE.Group();
  group.name = 'open-world-checkpoints';
  const cpCfg = VISUAL_CONFIG.props.checkpoint;
  const postGeometry = new THREE.BoxGeometry(0.45, 4.5, 0.45);
  const postMaterials: THREE.MeshLambertMaterial[] = [];
  const beamMaterials: THREE.MeshLambertMaterial[] = [];

  const gates = gatesOverride ?? [];
  for (const gate of gates) {
    const postMaterial = new THREE.MeshLambertMaterial({ color: cpCfg.activePost });
    const beamMaterial = new THREE.MeshLambertMaterial({ color: cpCfg.inactiveBeam });
    postMaterials.push(postMaterial);
    beamMaterials.push(beamMaterial);
    const baseWu = gate.z !== undefined ? gate.z : grid.getTopHeightAtWorld(gate.x, gate.y);
    const baseY = ROAD_Y + baseWu * WORLD_SCALE;
    const halfWidth = gate.halfWidth + 4;
    for (const side of [-1, 1]) {
      const x = gate.x + gate.nx * halfWidth * side;
      const y = gate.y + gate.ny * halfWidth * side;
      const post = new THREE.Mesh(postGeometry, postMaterial);
      post.position.set(toSceneX(x), baseY + 9 * WORLD_SCALE, toSceneZ(y));
      group.add(post);
    }
    const beam = new THREE.Mesh(
      new THREE.BoxGeometry((halfWidth * 2 + 8) * WORLD_SCALE, 1.8 * WORLD_SCALE, 2 * WORLD_SCALE),
      beamMaterial,
    );
    beam.position.set(toSceneX(gate.x), baseY + 17 * WORLD_SCALE, toSceneZ(gate.y));
    beam.rotation.y = Math.atan2(-gate.ny, gate.nx);
    group.add(beam);
  }

  let activeIndex = -1;
  const setActive = (index: number) => {
    if (activeIndex === index) return;
    activeIndex = index;
    for (let i = 0; i < beamMaterials.length; i += 1) {
      beamMaterials[i].color.set(i === index ? cpCfg.activeBeam : cpCfg.inactiveBeam);
      postMaterials[i].color.set(i === index ? cpCfg.activePost : cpCfg.inactivePost);
    }
  };
  setActive(1);

  return {
    group,
    setActive,
    dispose: () => {
      postGeometry.dispose();
      group.traverse((obj) => {
        const mesh = obj as THREE.Mesh;
        if (mesh.geometry && mesh.geometry !== postGeometry) mesh.geometry.dispose();
      });
      for (const material of [...postMaterials, ...beamMaterials]) material.dispose();
    },
  };
}
