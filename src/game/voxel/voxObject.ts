import * as THREE from 'three';
import type { CarId, CarPalette } from '../types';
import { mulberry32 } from '../utils';

export interface MicroVoxelGrid {
  readonly sx: number;
  readonly sy: number;
  readonly sz: number;
  /** Hex palette index 0 = empty, 1..N = hex color strings */
  readonly palette: string[];
  readonly cells: Uint8Array;
}

export function createMicroGrid(sx: number, sy: number, sz: number, palette: string[]): MicroVoxelGrid {
  return {
    sx,
    sy,
    sz,
    palette,
    cells: new Uint8Array(sx * sy * sz),
  };
}

export function setMicroVoxel(grid: MicroVoxelGrid, x: number, y: number, z: number, palIdx: number): void {
  if (x < 0 || y < 0 || z < 0 || x >= grid.sx || y >= grid.sy || z >= grid.sz) return;
  grid.cells[(y * grid.sz + z) * grid.sx + x] = palIdx;
}

export function getMicroVoxel(grid: MicroVoxelGrid, x: number, y: number, z: number): number {
  if (x < 0 || y < 0 || z < 0 || x >= grid.sx || y >= grid.sy || z >= grid.sz) return 0;
  return grid.cells[(y * grid.sz + z) * grid.sx + x];
}

export function fillMicroBox(
  grid: MicroVoxelGrid,
  x0: number,
  y0: number,
  z0: number,
  x1: number,
  y1: number,
  z1: number,
  palIdx: number,
): void {
  for (let y = y0; y <= y1; y += 1) {
    for (let z = z0; z <= z1; z += 1) {
      for (let x = x0; x <= x1; x += 1) {
        setMicroVoxel(grid, x, y, z, palIdx);
      }
    }
  }
}

const FACE_DIRS: Array<{
  dx: number;
  dy: number;
  dz: number;
  nx: number;
  ny: number;
  nz: number;
  corners: Array<[number, number, number]>;
}> = [
  {
    dx: 0, dy: 1, dz: 0, nx: 0, ny: 1, nz: 0,
    corners: [[0, 1, 0], [0, 1, 1], [1, 1, 1], [1, 1, 0]],
  },
  {
    dx: 0, dy: -1, dz: 0, nx: 0, ny: -1, nz: 0,
    corners: [[0, 0, 0], [1, 0, 0], [1, 0, 1], [0, 0, 1]],
  },
  {
    dx: 1, dy: 0, dz: 0, nx: 1, ny: 0, nz: 0,
    corners: [[1, 1, 0], [1, 1, 1], [1, 0, 1], [1, 0, 0]],
  },
  {
    dx: -1, dy: 0, dz: 0, nx: -1, ny: 0, nz: 0,
    corners: [[0, 1, 1], [0, 1, 0], [0, 0, 0], [0, 0, 1]],
  },
  {
    dx: 0, dy: 0, dz: 1, nx: 0, ny: 0, nz: 1,
    corners: [[0, 1, 1], [0, 0, 1], [1, 0, 1], [1, 1, 1]],
  },
  {
    dx: 0, dy: 0, dz: -1, nx: 0, ny: 0, nz: -1,
    corners: [[1, 1, 0], [1, 0, 0], [0, 0, 0], [0, 1, 0]],
  },
];

/**
 * Meshes a `MicroVoxelGrid` with internal face culling and baked directional+corner shading
 * into a single Three.js `BufferGeometry` with vertex colors (`color` attribute).
 * Centers X/Z on 0 and sits Y=0 at the base.
 */
export function buildMicroVoxelGeometry(grid: MicroVoxelGrid, voxelSize: number): THREE.BufferGeometry {
  const positions: number[] = [];
  const normals: number[] = [];
  const colors: number[] = [];
  const indices: number[] = [];

  const rgbPalette = grid.palette.map((hex) => {
    const c = new THREE.Color(hex);
    return [c.r, c.g, c.b] as const;
  });

  const ox = -grid.sx * 0.5 * voxelSize;
  const oz = -grid.sz * 0.5 * voxelSize;

  for (let y = 0; y < grid.sy; y += 1) {
    for (let z = 0; z < grid.sz; z += 1) {
      for (let x = 0; x < grid.sx; x += 1) {
        const val = getMicroVoxel(grid, x, y, z);
        if (val === 0) continue;
        const rgb = rgbPalette[val - 1] ?? [1, 1, 1];

        for (const f of FACE_DIRS) {
          if (getMicroVoxel(grid, x + f.dx, y + f.dy, z + f.dz) !== 0) continue;

          // Subtle Teardown ambient crease shading on lower/side faces
          const dirShade = f.ny > 0 ? 1.0 : f.ny < 0 ? 0.58 : Math.abs(f.nx) > 0 ? 0.86 : 0.78;
          const heightAo = 0.84 + 0.16 * (y / Math.max(1, grid.sy - 1));
          const shade = dirShade * heightAo;
          const baseVert = positions.length / 3;

          for (const [cx, cy, cz] of f.corners) {
            positions.push(ox + (x + cx) * voxelSize, (y + cy) * voxelSize, oz + (z + cz) * voxelSize);
            normals.push(f.nx, f.ny, f.nz);
            colors.push(rgb[0] * shade, rgb[1] * shade, rgb[2] * shade);
          }

          indices.push(baseVert, baseVert + 1, baseVert + 2, baseVert, baseVert + 2, baseVert + 3);
        }
      }
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.setIndex(indices);
  geo.computeBoundingSphere();
  return geo;
}

interface GreedyFaceDir {
  /** Normal axis: 0=x, 1=y, 2=z */
  axis: number;
  sign: 1 | -1;
  corners: Array<[number, number, number]>;
}

const GREEDY_FACE_DIRS: GreedyFaceDir[] = [
  { axis: 1, sign: 1, corners: [[0, 1, 0], [0, 1, 1], [1, 1, 1], [1, 1, 0]] },
  { axis: 1, sign: -1, corners: [[0, 0, 0], [1, 0, 0], [1, 0, 1], [0, 0, 1]] },
  { axis: 0, sign: 1, corners: [[1, 1, 0], [1, 1, 1], [1, 0, 1], [1, 0, 0]] },
  { axis: 0, sign: -1, corners: [[0, 1, 1], [0, 1, 0], [0, 0, 0], [0, 0, 1]] },
  { axis: 2, sign: 1, corners: [[0, 1, 1], [0, 0, 1], [1, 0, 1], [1, 1, 1]] },
  { axis: 2, sign: -1, corners: [[1, 1, 0], [1, 0, 0], [0, 0, 0], [0, 1, 0]] },
];

/**
 * Greedy-meshing variant of {@link buildMicroVoxelGeometry}: coplanar exposed
 * faces with the same palette role merge into single quads. Same baked
 * directional shading, but a car body drops from ~3.8k to well under 1.5k
 * triangles. Used for voxel cars; props keep the simple per-face mesher.
 */
export function buildMicroVoxelGeometryGreedy(grid: MicroVoxelGrid, voxelSize: number): THREE.BufferGeometry {
  const positions: number[] = [];
  const normals: number[] = [];
  const colors: number[] = [];
  const indices: number[] = [];

  const rgbPalette = grid.palette.map((hex) => {
    const c = new THREE.Color(hex);
    return [c.r, c.g, c.b] as const;
  });

  const dims = [grid.sx, grid.sy, grid.sz];
  // Cell index = (y*sz + z)*sx + x, so strides per axis are:
  const strides = [1, grid.sx * grid.sz, grid.sx];
  const origins = [-grid.sx * 0.5 * voxelSize, 0, -grid.sz * 0.5 * voxelSize];

  for (const face of GREEDY_FACE_DIRS) {
    const n = face.axis;
    const uAxis = (n + 1) % 3;
    const vAxis = (n + 2) % 3;
    const dimN = dims[n];
    const dimU = dims[uAxis];
    const dimV = dims[vAxis];
    const normalArr: [number, number, number] = [0, 0, 0];
    normalArr[n] = face.sign;
    const dirShade = n === 1 ? (face.sign > 0 ? 1.0 : 0.58) : n === 0 ? 0.86 : 0.78;

    for (let slice = 0; slice < dimN; slice += 1) {
      // Mask of exposed faces on this slice, keyed by palette role (0 = none).
      // Direct cell-array indexing (stride per axis) keeps this fast on the
      // fine 0.05 car grids (~280k cells).
      const mask = new Uint8Array(dimU * dimV);
      const ns = slice + face.sign;
      const neighborInRange = ns >= 0 && ns < dimN;
      for (let v = 0; v < dimV; v += 1) {
        for (let u = 0; u < dimU; u += 1) {
          const idx = slice * strides[n] + u * strides[uAxis] + v * strides[vAxis];
          const role = grid.cells[idx];
          if (role === 0) continue;
          if (neighborInRange && grid.cells[idx + face.sign * strides[n]] !== 0) continue;
          mask[v * dimU + u] = role;
        }
      }

      const visited = new Uint8Array(dimU * dimV);
      for (let v0 = 0; v0 < dimV; v0 += 1) {
        for (let u0 = 0; u0 < dimU; u0 += 1) {
          const role = mask[v0 * dimU + u0];
          if (role === 0 || visited[v0 * dimU + u0]) continue;

          let u1 = u0 + 1;
          while (u1 < dimU && mask[v0 * dimU + u1] === role && !visited[v0 * dimU + u1]) u1 += 1;
          let v1 = v0 + 1;
          grow: while (v1 < dimV) {
            for (let u = u0; u < u1; u += 1) {
              if (mask[v1 * dimU + u] !== role || visited[v1 * dimU + u]) break grow;
            }
            v1 += 1;
          }

          for (let v = v0; v < v1; v += 1) {
            for (let u = u0; u < u1; u += 1) visited[v * dimU + u] = 1;
          }

          const rectMin: [number, number, number] = [0, 0, 0];
          const rectMax: [number, number, number] = [0, 0, 0];
          rectMin[n] = slice;
          rectMax[n] = slice;
          rectMin[uAxis] = u0;
          rectMax[uAxis] = u1;
          rectMin[vAxis] = v0;
          rectMax[vAxis] = v1;

          const rgb = rgbPalette[role - 1] ?? [1, 1, 1];
          const minYCell = n === 1 ? slice : rectMin[1];
          const shade = dirShade * (0.84 + 0.16 * (minYCell / Math.max(1, grid.sy - 1)));
          const baseVert = positions.length / 3;

          for (const corner of face.corners) {
            const p: [number, number, number] = [0, 0, 0];
            for (let a = 0; a < 3; a += 1) {
              const cellCoord = a === n ? slice + corner[a] : corner[a] === 1 ? rectMax[a] : rectMin[a];
              p[a] = origins[a] + cellCoord * voxelSize;
            }
            positions.push(p[0], p[1], p[2]);
            normals.push(normalArr[0], normalArr[1], normalArr[2]);
            colors.push(rgb[0] * shade, rgb[1] * shade, rgb[2] * shade);
          }
          indices.push(baseVert, baseVert + 1, baseVert + 2, baseVert, baseVert + 2, baseVert + 3);
        }
      }
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.setIndex(indices);
  geo.computeBoundingSphere();
  return geo;
}

/** Builds a hollow stacked-tire micro-voxel geometry (10x8x10). */
export function createTireStackGeometry(voxelSize = 0.16): THREE.BufferGeometry {
  const grid = createMicroGrid(10, 8, 10, ['#202429', '#31373e', '#e54d38', '#f0ead8']);
  for (let y = 0; y < 8; y += 1) {
    const pal = y === 3 ? 3 : y === 4 ? 4 : (y % 2 === 0 ? 1 : 2);
    for (let z = 0; z < 10; z += 1) {
      for (let x = 0; x < 10; x += 1) {
        const dx = x - 4.5;
        const dz = z - 4.5;
        const r = Math.hypot(dx, dz);
        if (r >= 2.0 && r <= 4.7) {
          setMicroVoxel(grid, x, y, z, pal);
        }
      }
    }
  }
  return buildMicroVoxelGeometryGreedy(grid, voxelSize);
}

/**
 * Builds a compact voxel grass tuft (5x4x5 micro-voxels): gentle splayed blades
 * matching the meadow palette rather than tall stiff spikes.
 */
export function createGrassTuftGeometry(voxelSize = 0.17): THREE.BufferGeometry {
  const grid = createMicroGrid(5, 4, 5, ['#4f9e24', '#65ba31', '#82d142']);
  const blades: Array<[number, number, number]> = [
    [1, 1, 3], [3, 1, 2], [2, 2, 4], [1, 3, 2], [3, 3, 3], [2, 0, 2], [4, 2, 2],
  ];
  for (const [bx, bz, bh] of blades) {
    for (let y = 0; y < bh; y += 1) {
      setMicroVoxel(grid, bx, y, bz, y >= bh - 1 ? 3 : y === 0 ? 1 : 2);
    }
  }
  return buildMicroVoxelGeometryGreedy(grid, voxelSize);
}

/**
 * Builds a small voxel flower stem + leaves (3x4x3), paired with
 * `createFlowerHeadGeometry` so flower petals take pure instance colors.
 */
export function createFlowerStemGeometry(voxelSize = 0.16): THREE.BufferGeometry {
  const grid = createMicroGrid(3, 4, 3, ['#449420', '#5eb52d']);
  setMicroVoxel(grid, 1, 0, 1, 1);
  setMicroVoxel(grid, 1, 1, 1, 1);
  setMicroVoxel(grid, 1, 2, 1, 2);
  setMicroVoxel(grid, 0, 1, 1, 2);
  setMicroVoxel(grid, 2, 1, 1, 2);
  return buildMicroVoxelGeometryGreedy(grid, voxelSize);
}

/** Builds a crisp cross-shaped voxel flower blossom sitting atop the stem. */
export function createFlowerHeadGeometry(voxelSize = 0.17): THREE.BufferGeometry {
  const grid = createMicroGrid(3, 2, 3, ['#ffffff']);
  setMicroVoxel(grid, 1, 0, 1, 1);
  setMicroVoxel(grid, 0, 1, 1, 1);
  setMicroVoxel(grid, 2, 1, 1, 1);
  setMicroVoxel(grid, 1, 1, 0, 1);
  setMicroVoxel(grid, 1, 1, 2, 1);
  setMicroVoxel(grid, 1, 1, 1, 1);
  const geo = buildMicroVoxelGeometryGreedy(grid, voxelSize);
  geo.translate(0, voxelSize * 2.25, 0);
  return geo;
}

/** Builds a chunky rounded voxel shrub sitting flush on the grass (8x6x8). */
export function createBushGeometry(voxelSize = 0.25): THREE.BufferGeometry {
  const grid = createMicroGrid(8, 6, 8, ['#286616', '#3d8821', '#56ab2d', '#73c63a']);
  for (let y = 0; y < 6; y += 1) {
    const dy = (y - 2.1) * 1.08;
    for (let z = 0; z < 8; z += 1) {
      for (let x = 0; x < 8; x += 1) {
        const d = Math.hypot(x - 3.5, dy, z - 3.5);
        if (d <= 3.65) {
          const pal = y >= 5 ? 4 : y >= 3 ? 3 : y >= 1 ? ((x + z) % 2 === 0 ? 3 : 2) : 1;
          setMicroVoxel(grid, x, y, z, pal);
        }
      }
    }
  }
  return buildMicroVoxelGeometryGreedy(grid, voxelSize);
}

/**
 * Builds chunky grey voxel boulders in 3 distinct sizes/silhouettes:
 * - variant 0: small compact river/roadside stone cluster (8x5x8)
 * - variant 1: medium asymmetric terraced boulder (12x8x12)
 * - variant 2: large craggy layered rock outcrop (14x11x14)
 */
export function createRockGeometry(voxelSize = 0.17, variant: 0 | 1 | 2 = 1): THREE.BufferGeometry {
  const palette = ['#7b848c', '#919aa2', '#a5aeb6', '#bac2ca', '#cfd6dc'];
  const shadeFor = (y0: number, yMax: number, rng: () => number): number => {
    const t = y0 / Math.max(1, yMax);
    const base = t >= 0.65 ? 4 : t >= 0.3 ? 3 : 2;
    const jitter = rng() < 0.35 ? -1 : rng() > 0.72 ? 1 : 0;
    return Math.max(1, Math.min(palette.length, base + jitter));
  };
  if (variant === 0) {
    const grid = createMicroGrid(8, 5, 8, palette);
    const rng = mulberry32(20241);
    const box = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number) => {
      fillMicroBox(grid, x0, y0, z0, x1, y1, z1, shadeFor(y0, 4, rng));
    };
    box(1, 0, 1, 5, 1, 5);
    box(4, 0, 3, 6, 1, 6);
    box(1, 0, 4, 3, 1, 6);
    box(2, 2, 2, 5, 2, 5);
    box(3, 3, 2, 4, 3, 4);
    return buildMicroVoxelGeometryGreedy(grid, voxelSize);
  }
  if (variant === 2) {
    const grid = createMicroGrid(14, 11, 14, palette);
    const rng = mulberry32(20243);
    const box = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number) => {
      fillMicroBox(grid, x0, y0, z0, x1, y1, z1, shadeFor(y0, 10, rng));
    };
    // Wide stepped rock base
    box(1, 0, 2, 7, 2, 8);
    box(6, 0, 1, 12, 2, 7);
    box(2, 0, 7, 10, 2, 12);
    box(8, 0, 6, 12, 2, 11);
    // Mid crags
    box(2, 3, 3, 8, 5, 9);
    box(6, 3, 2, 11, 4, 7);
    box(4, 3, 7, 10, 5, 11);
    // Upper peak
    box(4, 6, 4, 9, 7, 8);
    box(5, 8, 5, 8, 9, 8);
    box(6, 10, 6, 7, 10, 7);
    return buildMicroVoxelGeometryGreedy(grid, voxelSize);
  }
  // Variant 1: medium boulder
  const grid = createMicroGrid(12, 8, 12, palette);
  const rng = mulberry32(20240);
  const box = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number) => {
    fillMicroBox(grid, x0, y0, z0, x1, y1, z1, shadeFor(y0, 7, rng));
  };
  box(1, 0, 2, 5, 1, 6);
  box(6, 0, 1, 10, 1, 5);
  box(3, 0, 7, 8, 1, 10);
  box(7, 0, 6, 10, 1, 9);
  box(1, 0, 7, 3, 1, 10);
  box(2, 2, 3, 5, 3, 6);
  box(6, 2, 2, 9, 3, 5);
  box(4, 2, 7, 7, 4, 10);
  box(8, 2, 7, 10, 2, 9);
  box(4, 4, 4, 7, 5, 7);
  box(7, 4, 6, 8, 4, 7);
  box(5, 6, 5, 7, 6, 6);
  return buildMicroVoxelGeometryGreedy(grid, voxelSize);
}

/**
 * Builds one run of two-rail wooden ranch fence as a micro-voxel strip.
 * Local +X is the run direction; length is 16 voxels, height 5 voxels.
 */
export function createFenceGeometry(voxelSize = 0.28, lengthVoxels = 16): THREE.BufferGeometry {
  const grid = createMicroGrid(lengthVoxels, 5, 2, ['#99683b', '#bc8955', '#734b28']);
  for (let x = 0; x < lengthVoxels; x += 1) {
    if (x % 5 === 0 || x === lengthVoxels - 1) {
      fillMicroBox(grid, x, 0, 0, x, 1, 1, 3);
      fillMicroBox(grid, x, 2, 0, x, 4, 1, 1);
    }
  }
  // Two crisp rails spanning all posts
  fillMicroBox(grid, 0, 3, 0, lengthVoxels - 1, 3, 0, 2);
  fillMicroBox(grid, 0, 1, 0, lengthVoxels - 1, 1, 0, 2);
  return buildMicroVoxelGeometryGreedy(grid, voxelSize);
}

/** Builds a wooden crate with corner frame trim (8x7x8). */
export function createCrateGeometry(voxelSize = 0.2): THREE.BufferGeometry {
  const grid = createMicroGrid(8, 7, 8, ['#9a6d43', '#6e4928', '#b88b5b']);
  fillMicroBox(grid, 0, 0, 0, 7, 6, 7, 1);
  for (let y = 0; y <= 6; y += 1) {
    setMicroVoxel(grid, 0, y, 0, 2);
    setMicroVoxel(grid, 7, y, 0, 2);
    setMicroVoxel(grid, 0, y, 7, 2);
    setMicroVoxel(grid, 7, y, 7, 2);
  }
  fillMicroBox(grid, 1, 6, 1, 6, 6, 6, 3);
  return buildMicroVoxelGeometryGreedy(grid, voxelSize);
}

/**
 * Builds a multi-voxel tree with a slender warm-brown trunk and layered rounded
 * canopy. Broadleaf trees come in 3 distinct variations (0: classic round,
 * 1: tall slender oval, 2: wide layered crown).
 */
export function createVoxelTreeGeometry(
  conifer: boolean,
  voxelSize = 0.24,
  variant: 0 | 1 | 2 = 0,
): THREE.BufferGeometry {
  const palette = ['#6c4526', '#8a5c35', '#2d7218', '#469725', '#64ba32', '#82d141'];

  if (conifer) {
    const grid = createMicroGrid(10, 17, 10, palette);
    fillMicroBox(grid, 4, 0, 4, 5, 1, 5, 1);
    fillMicroBox(grid, 4, 2, 4, 5, 6, 5, 2);
    for (let y = 5; y <= 16; y += 1) {
      const r = Math.max(0, Math.floor((17 - y) * 0.42));
      const pal = y >= 14 ? 6 : y >= 11 ? 5 : y >= 8 ? 4 : 3;
      for (let z = 4 - r; z <= 5 + r; z += 1) {
        for (let x = 4 - r; x <= 5 + r; x += 1) {
          if (Math.abs(x - 4.5) + Math.abs(z - 4.5) <= r + 1.1) {
            setMicroVoxel(grid, x, y, z, pal);
          }
        }
      }
    }
    return buildMicroVoxelGeometryGreedy(grid, voxelSize);
  }

  if (variant === 1) {
    // Tall slender oval tree (high visible trunk + compact oval layered crown)
    const grid = createMicroGrid(10, 20, 10, palette);
    fillMicroBox(grid, 4, 0, 4, 5, 1, 5, 1);
    fillMicroBox(grid, 4, 2, 4, 5, 8, 5, 2);
    for (let y = 8; y <= 18; y += 1) {
      const dy = (y - 13) * 0.72;
      for (let z = 0; z < 10; z += 1) {
        for (let x = 0; x < 10; x += 1) {
          const d = Math.hypot(x - 4.5, dy, z - 4.5);
          if (d <= 3.75) {
            const pal = y >= 16 ? 6 : y >= 13 ? 5 : y >= 10 ? ((x + z) % 2 === 0 ? 5 : 4) : 3;
            setMicroVoxel(grid, x, y, z, pal);
          }
        }
      }
    }
    return buildMicroVoxelGeometryGreedy(grid, voxelSize);
  }

  if (variant === 2) {
    // Wide layered crown tree (slender trunk + broad stepped rounded foliage)
    const grid = createMicroGrid(14, 17, 14, palette);
    fillMicroBox(grid, 6, 0, 6, 7, 1, 7, 1);
    fillMicroBox(grid, 6, 2, 6, 7, 7, 7, 2);
    for (let y = 6; y <= 15; y += 1) {
      const dy1 = (y - 10.2) * 1.1;
      const dy2 = (y - 12.2) * 1.15;
      for (let z = 0; z < 14; z += 1) {
        for (let x = 0; x < 14; x += 1) {
          const d1 = Math.hypot((x - 6.5) * 0.88, dy1, (z - 6.5) * 0.88);
          const d2 = Math.hypot(x - 7.3, dy2, z - 5.9);
          if (d1 <= 4.65 || d2 <= 3.3) {
            const pal = y >= 14 ? 6 : y >= 11 ? 5 : y >= 8 ? ((x + z) % 2 === 0 ? 5 : 4) : 3;
            setMicroVoxel(grid, x, y, z, pal);
          }
        }
      }
    }
    return buildMicroVoxelGeometryGreedy(grid, voxelSize);
  }

  // Variant 0: Classic round layered voxel tree (slender 2x2 visible warm trunk)
  const grid = createMicroGrid(12, 18, 12, palette);
  fillMicroBox(grid, 5, 0, 5, 6, 1, 6, 1);
  fillMicroBox(grid, 5, 2, 5, 6, 7, 6, 2);
  for (let y = 7; y <= 16; y += 1) {
    const dy = (y - 11.4) * 0.96;
    for (let z = 0; z < 12; z += 1) {
      for (let x = 0; x < 12; x += 1) {
        const d = Math.hypot(x - 5.5, dy, z - 5.5);
        if (d <= 4.35) {
          const pal = y >= 15 ? 6 : y >= 12 ? 5 : y >= 9 ? ((x + z) % 2 === 0 ? 5 : 4) : 3;
          setMicroVoxel(grid, x, y, z, pal);
        }
      }
    }
  }
  return buildMicroVoxelGeometryGreedy(grid, voxelSize);
}

/**
 * Coarse stacked-block tree for cube-voxel worlds: one trunk block column and
 * two to three canopy slabs. Block size is in scene units (1 = one 4 wu voxel
 * on M/L grids), so the silhouette reads as big toy blocks like the terrain.
 */
export function createBlockyTreeGeometry(conifer: boolean, blockSize = 1): THREE.BufferGeometry {
  const grid = createMicroGrid(3, 5, 3, ['#6b4429', '#3f9e2f', '#57b93a', '#79cc52']);
  fillMicroBox(grid, 1, 0, 1, 1, 1, 1, 1);
  if (conifer) {
    fillMicroBox(grid, 0, 2, 0, 2, 2, 2, 2);
    fillMicroBox(grid, 1, 3, 0, 1, 3, 2, 3);
    fillMicroBox(grid, 0, 3, 1, 2, 3, 1, 3);
    setMicroVoxel(grid, 1, 4, 1, 4);
  } else {
    fillMicroBox(grid, 0, 2, 0, 2, 2, 2, 2);
    fillMicroBox(grid, 0, 3, 0, 2, 3, 2, 3);
    setMicroVoxel(grid, 1, 4, 1, 4);
    setMicroVoxel(grid, 0, 4, 1, 3);
    setMicroVoxel(grid, 2, 4, 1, 3);
    setMicroVoxel(grid, 1, 4, 0, 3);
    setMicroVoxel(grid, 1, 4, 2, 3);
  }
  return buildMicroVoxelGeometryGreedy(grid, blockSize);
}

/**
 * Generates a fine-grain micro-voxel grid (22 x 9 x 12) representing a car model
 * for Teardown-style inspection, previews, or voxelized rendering.
 */
export function buildCarMicroVoxelGrid(carId: CarId, palette: CarPalette): MicroVoxelGrid {
  const grid = createMicroGrid(22, 9, 12, [
    palette.body,
    palette.shade,
    palette.stripe,
    palette.glass,
    '#1c2026', // wheels/trim
    '#fff5b8', // headlights
    '#ff3a2b', // taillights
  ]);

  const isFormula = carId === 'francesco';
  const isTruck = carId === 'mater' || carId === 'fillmore';
  const isKing = carId === 'king';

  if (isFormula) {
    fillMicroBox(grid, 3, 1, 4, 19, 3, 7, 1);
    fillMicroBox(grid, 18, 1, 1, 20, 2, 10, 3); // front wing
    fillMicroBox(grid, 1, 3, 2, 3, 4, 9, 2); // rear wing
    fillMicroBox(grid, 9, 3, 5, 13, 5, 6, 4); // cockpit halo
  } else if (isTruck) {
    fillMicroBox(grid, 2, 1, 2, 19, 3, 9, 1); // chassis
    fillMicroBox(grid, 10, 4, 2, 16, 7, 9, 2); // tall boxy cab
    fillMicroBox(grid, 15, 4, 3, 16, 6, 8, 4); // windshield
    fillMicroBox(grid, 3, 2, 3, 9, 3, 8, 2); // truck bed
  } else {
    // Coupe / Superbird silhouette
    fillMicroBox(grid, 2, 1, 2, 19, 3, 9, 1);
    fillMicroBox(grid, 5, 4, 3, 14, 6, 8, 1);
    fillMicroBox(grid, 12, 4, 3, 15, 5, 8, 4); // sloped windshield
    fillMicroBox(grid, 4, 4, 3, 6, 5, 8, 4); // rear glass
    fillMicroBox(grid, 3, 3, 5, 19, 3, 6, 3); // center stripe
    if (isKing) {
      // Tall swept rear wing
      fillMicroBox(grid, 1, 4, 2, 2, 7, 2, 2);
      fillMicroBox(grid, 1, 4, 9, 2, 7, 9, 2);
      fillMicroBox(grid, 1, 7, 2, 3, 8, 9, 1);
    }
  }

  // Four oversized wheels
  for (const wx of [4, 15]) {
    for (const wz of [1, 9]) {
      fillMicroBox(grid, wx, 0, wz, wx + 2, 2, wz + 1, 5);
    }
  }

  // Headlights & taillights
  setMicroVoxel(grid, 19, 2, 3, 6);
  setMicroVoxel(grid, 19, 2, 8, 6);
  setMicroVoxel(grid, 2, 2, 3, 7);
  setMicroVoxel(grid, 2, 2, 8, 7);

  return grid;
}
