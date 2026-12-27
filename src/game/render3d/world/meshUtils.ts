import * as THREE from 'three';

export interface ColoredBoxSpec {
  w: number;
  h: number;
  d: number;
  x: number;
  y: number;
  z: number;
  color: string;
}

/**
 * Merges a batch of static colored boxes into a single vertex-colored Mesh,
 * collapsing dozens of bridge/waterfall/landmark draw calls into one.
 */
export function mergeColoredBoxes(
  boxes: readonly ColoredBoxSpec[],
  options: { name?: string; castShadow?: boolean; receiveShadow?: boolean } = {},
): THREE.Mesh {
  const vertCount = boxes.length * 24;
  const idxCount = boxes.length * 36;
  const positions = new Float32Array(vertCount * 3);
  const normals = new Float32Array(vertCount * 3);
  const colors = new Float32Array(vertCount * 3);
  const indices = new Uint32Array(idxCount);

  const unitBox = new THREE.BoxGeometry(1, 1, 1);
  const uPos = unitBox.getAttribute('position') as THREE.BufferAttribute;
  const uNorm = unitBox.getAttribute('normal') as THREE.BufferAttribute;
  const uIdx = unitBox.getIndex()!;
  const colorTmp = new THREE.Color();

  for (let b = 0; b < boxes.length; b += 1) {
    const spec = boxes[b];
    colorTmp.set(spec.color);
    const vBase = b * 24;
    for (let v = 0; v < 24; v += 1) {
      const o = (vBase + v) * 3;
      positions[o] = uPos.getX(v) * spec.w + spec.x;
      positions[o + 1] = uPos.getY(v) * spec.h + spec.y;
      positions[o + 2] = uPos.getZ(v) * spec.d + spec.z;
      normals[o] = uNorm.getX(v);
      normals[o + 1] = uNorm.getY(v);
      normals[o + 2] = uNorm.getZ(v);
      colors[o] = colorTmp.r;
      colors[o + 1] = colorTmp.g;
      colors[o + 2] = colorTmp.b;
    }
    const iBase = b * 36;
    for (let k = 0; k < 36; k += 1) {
      indices[iBase + k] = vBase + uIdx.getX(k);
    }
  }
  unitBox.dispose();

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.setIndex(new THREE.BufferAttribute(indices, 1));
  geo.computeBoundingSphere();

  const mat = new THREE.MeshLambertMaterial({ color: '#ffffff', vertexColors: true, flatShading: true });
  const mesh = new THREE.Mesh(geo, mat);
  if (options.name) mesh.name = options.name;
  mesh.castShadow = options.castShadow ?? true;
  mesh.receiveShadow = options.receiveShadow ?? true;
  return mesh;
}

export interface SpatialInstanceItem {
  /** World X/Y used only for spatial tile bucketing */
  worldX: number;
  worldY: number;
  matrix: THREE.Matrix4;
  color?: THREE.Color;
}

/**
 * Splits a large world-wide InstancedMesh into a coarse spatial tile grid with
 * tight bounding spheres (`frustumCulled = true`) so off-screen props and
 * flowers are skipped by both the main camera and shadow map passes.
 */
export function addSpatialInstancedMeshes(
  parent: THREE.Group,
  items: readonly SpatialInstanceItem[],
  geometry: THREE.BufferGeometry,
  material: THREE.Material,
  options: {
    name: string;
    worldWidth: number;
    worldHeight: number;
    castShadow?: boolean;
    receiveShadow?: boolean;
    renderOrder?: number;
    radiusMargin?: number;
  },
): void {
  if (items.length === 0) return;

  const largeWorld = options.worldWidth > 1400 || options.worldHeight > 1400;
  const tilesX = largeWorld ? 4 : 1;
  const tilesY = largeWorld ? 3 : 1;
  const buckets: SpatialInstanceItem[][] = Array.from({ length: tilesX * tilesY }, () => []);

  for (const item of items) {
    const tx = Math.max(0, Math.min(tilesX - 1, Math.floor((item.worldX / Math.max(1, options.worldWidth)) * tilesX)));
    const ty = Math.max(0, Math.min(tilesY - 1, Math.floor((item.worldY / Math.max(1, options.worldHeight)) * tilesY)));
    buckets[ty * tilesX + tx].push(item);
  }

  const margin = options.radiusMargin ?? 12;
  const posTmp = new THREE.Vector3();

  for (let b = 0; b < buckets.length; b += 1) {
    const list = buckets[b];
    if (list.length === 0) continue;

    const mesh = new THREE.InstancedMesh(geometry, material, list.length);
    mesh.name = tilesX * tilesY > 1 ? `${options.name}-t${b}` : options.name;
    mesh.castShadow = options.castShadow ?? false;
    mesh.receiveShadow = options.receiveShadow ?? false;
    if (options.renderOrder !== undefined) mesh.renderOrder = options.renderOrder;
    mesh.frustumCulled = true;

    let minX = Infinity;
    let minY = Infinity;
    let minZ = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    let maxZ = -Infinity;
    let hasColor = false;

    for (let i = 0; i < list.length; i += 1) {
      const it = list[i];
      mesh.setMatrixAt(i, it.matrix);
      if (it.color) {
        mesh.setColorAt(i, it.color);
        hasColor = true;
      }
      posTmp.setFromMatrixPosition(it.matrix);
      if (posTmp.x < minX) minX = posTmp.x;
      if (posTmp.y < minY) minY = posTmp.y;
      if (posTmp.z < minZ) minZ = posTmp.z;
      if (posTmp.x > maxX) maxX = posTmp.x;
      if (posTmp.y > maxY) maxY = posTmp.y;
      if (posTmp.z > maxZ) maxZ = posTmp.z;
    }

    mesh.instanceMatrix.needsUpdate = true;
    if (hasColor && mesh.instanceColor) mesh.instanceColor.needsUpdate = true;

    const cx = (minX + maxX) * 0.5;
    const cy = (minY + maxY) * 0.5;
    const cz = (minZ + maxZ) * 0.5;
    const halfDiag = Math.hypot(maxX - cx, maxY - cy, maxZ - cz);
    mesh.boundingSphere = new THREE.Sphere(new THREE.Vector3(cx, cy, cz), halfDiag + margin);
    mesh.boundingBox = new THREE.Box3(
      new THREE.Vector3(minX - margin, minY - margin, minZ - margin),
      new THREE.Vector3(maxX + margin, maxY + margin, maxZ + margin),
    );

    parent.add(mesh);
  }
}
