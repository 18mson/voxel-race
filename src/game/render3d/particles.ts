import * as THREE from 'three';
import type { RacerState } from '../types';
import { mulberry32 } from '../utils';
import { ROAD_Y, WORLD_SCALE, toSceneX, toSceneZ } from './constants';
import { VISUAL_CONFIG } from './visualConfig';

type Kind = 0 | 1 | 2 | 3 | 4; // 0 = cream dirt cube, 1 = drift/nitro smoke, 2 = spark, 3 = thin dust, 4 = spray
const DIRT: Kind = 0;
const SMOKE: Kind = 1;
const SPARK: Kind = 2;
const DUST: Kind = 3;
const SPRAY: Kind = 4;

const P_CFG = VISUAL_CONFIG.particles;
const DIRT_COLORS = P_CFG.dirtColors.map((c) => new THREE.Color(c));
const DUST_COLORS = P_CFG.dustColors.map((c) => new THREE.Color(c));
const SMOKE_COLORS = P_CFG.smokeColors.map((c) => new THREE.Color(c));
const DIRT_DRIFT_SMOKE_COLORS = P_CFG.dirtDriftSmokeColors.map((c) => new THREE.Color(c));
const NITRO_SMOKE_COLORS = P_CFG.nitroSmokeColors.map((c) => new THREE.Color(c));
const SPRAY_COLORS = P_CFG.sprayColors.map((c) => new THREE.Color(c));
const SPARK_COLORS = P_CFG.sparkColors.map((c) => new THREE.Color(c));

interface ParticlePool {
  readonly mesh: THREE.InstancedMesh;
  readonly max: number;
  head: number;
  readonly px: Float32Array;
  readonly py: Float32Array;
  readonly pz: Float32Array;
  readonly pg: Float32Array;
  readonly vx: Float32Array;
  readonly vy: Float32Array;
  readonly vz: Float32Array;
  readonly life: Float32Array;
  readonly maxLife: Float32Array;
  readonly size0: Float32Array;
  readonly size1: Float32Array;
  readonly spin: Float32Array;
  readonly kind: Uint8Array;
}

let cachedDustTexture: THREE.CanvasTexture | null = null;

function getSoftDustTexture(): THREE.CanvasTexture {
  if (cachedDustTexture) return cachedDustTexture;
  const size = 48;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const half = size / 2;
    const grad = ctx.createRadialGradient(half, half, 2, half, half, half);
    grad.addColorStop(0, 'rgba(255, 255, 255, 0.92)');
    grad.addColorStop(0.45, 'rgba(255, 255, 255, 0.45)');
    grad.addColorStop(1, 'rgba(255, 255, 255, 0.0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  cachedDustTexture = tex;
  return tex;
}

/** Three orthogonal soft-puff planes so thin dust reads airy from any angle without hard box edges. */
function createSoftPuffGeometry(): THREE.BufferGeometry {
  const positions = new Float32Array([
    // XZ horizontal plane (primary top-down view)
    -0.5, 0, -0.5,  0.5, 0, -0.5,  0.5, 0,  0.5, -0.5, 0,  0.5,
    // XY vertical plane
    -0.5, -0.5, 0,  0.5, -0.5, 0,  0.5,  0.5, 0, -0.5,  0.5, 0,
    // YZ vertical plane
    0, -0.5, -0.5,  0, -0.5,  0.5,  0,  0.5,  0.5,  0,  0.5, -0.5,
  ]);
  const uvs = new Float32Array([
    0, 0, 1, 0, 1, 1, 0, 1,
    0, 0, 1, 0, 1, 1, 0, 1,
    0, 0, 1, 0, 1, 1, 0, 1,
  ]);
  const indices = [
    0, 1, 2, 0, 2, 3,
    4, 5, 6, 4, 6, 7,
    8, 9, 10, 8, 10, 11,
  ];
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  return geo;
}

function createPool(
  max: number,
  material: THREE.Material,
  castShadow: boolean,
  renderOrder: number,
  name: string,
  geometry: THREE.BufferGeometry = new THREE.BoxGeometry(1, 1, 1),
): ParticlePool {
  const mesh = new THREE.InstancedMesh(geometry, material, max);
  mesh.name = name;
  mesh.frustumCulled = false;
  mesh.castShadow = castShadow;
  mesh.receiveShadow = false;
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  mesh.renderOrder = renderOrder;
  mesh.setColorAt(0, new THREE.Color('#ffffff'));
  return {
    mesh,
    max,
    head: 0,
    px: new Float32Array(max),
    py: new Float32Array(max),
    pz: new Float32Array(max),
    pg: new Float32Array(max),
    vx: new Float32Array(max),
    vy: new Float32Array(max),
    vz: new Float32Array(max),
    life: new Float32Array(max),
    maxLife: new Float32Array(max),
    size0: new Float32Array(max),
    size1: new Float32Array(max),
    spin: new Float32Array(max),
    kind: new Uint8Array(max),
  };
}

/**
 * Instanced voxel particle system separated into three material layers:
 *  - `chunkMesh`: opaque lit cream dirt cubes kicked up from rear tires (+ impact sparks)
 *  - `dustMesh`: subtle thin warm dust trailing gently behind dirt cubes
 *  - `smokeMesh`: tire smoke ONLY during drift and exhaust smoke ONLY during nitro (+ wet spray)
 */
export class ParticleFx {
  readonly mesh = new THREE.Group();
  private readonly chunks: ParticlePool;
  private readonly dust: ParticlePool;
  private readonly smoke: ParticlePool;
  private readonly pools: ParticlePool[];

  private readonly dummy = new THREE.Object3D();
  private readonly accumDirt = new Map<string, number>();
  private readonly accumDust = new Map<string, number>();
  private readonly accumSmoke = new Map<string, number>();
  private readonly accumNitro = new Map<string, number>();
  private readonly accumSpray = new Map<string, number>();
  private readonly lastImpact = new Map<string, number>();

  constructor() {
    this.mesh.name = 'particle-fx';

    this.chunks = createPool(
      340,
      new THREE.MeshLambertMaterial({ color: '#ffffff' }),
      true,
      3,
      'fx-dirt-cubes',
    );
    this.dust = createPool(
      180,
      new THREE.MeshBasicMaterial({
        color: '#ffffff',
        map: getSoftDustTexture(),
        transparent: true,
        opacity: P_CFG.dustOpacity,
        depthWrite: false,
        side: THREE.DoubleSide,
      }),
      false,
      4,
      'fx-thin-dust',
      createSoftPuffGeometry(),
    );
    this.smoke = createPool(
      220,
      new THREE.MeshBasicMaterial({
        color: '#ffffff',
        transparent: true,
        opacity: P_CFG.smokeOpacity,
        depthWrite: false,
      }),
      false,
      5,
      'fx-drift-nitro-smoke',
    );

    this.pools = [this.chunks, this.dust, this.smoke];
    this.mesh.add(this.chunks.mesh, this.dust.mesh, this.smoke.mesh);
    this.clear();
  }

  clear(): void {
    this.accumDirt.clear();
    this.accumDust.clear();
    this.accumSmoke.clear();
    this.accumNitro.clear();
    this.accumSpray.clear();
    this.lastImpact.clear();
    this.dummy.position.set(0, -999, 0);
    this.dummy.scale.set(0, 0, 0);
    this.dummy.updateMatrix();
    for (const pool of this.pools) {
      pool.life.fill(0);
      pool.head = 0;
      for (let i = 0; i < pool.max; i += 1) pool.mesh.setMatrixAt(i, this.dummy.matrix);
      pool.mesh.instanceMatrix.needsUpdate = true;
    }
  }

  private spawnIn(
    pool: ParticlePool,
    kind: Kind,
    x: number,
    y: number,
    z: number,
    vx: number,
    vy: number,
    vz: number,
    life: number,
    size0: number,
    size1: number,
    color: THREE.Color,
    groundY = ROAD_Y + 0.06,
    spinVal?: number,
  ): void {
    const i = pool.head;
    pool.head = (pool.head + 1) % pool.max;
    pool.px[i] = x;
    pool.py[i] = y;
    pool.pz[i] = z;
    pool.pg[i] = groundY;
    pool.vx[i] = vx;
    pool.vy[i] = vy;
    pool.vz[i] = vz;
    pool.life[i] = life;
    pool.maxLife[i] = life;
    pool.size0[i] = size0;
    pool.size1[i] = size1;
    pool.spin[i] = spinVal ?? Math.random() * Math.PI * 2;
    pool.kind[i] = kind;
    pool.mesh.setColorAt(i, color);
    if (pool.mesh.instanceColor) pool.mesh.instanceColor.needsUpdate = true;
  }

  /**
   * Seeds a deterministic frozen cream-dirt-cube + thin-dust rooster tail behind
   * the hero buggy for `?scene=ref` (no drift/nitro smoke).
   */
  seedStaticDirtPlume(worldX: number, worldY: number, worldZ: number, angle: number): void {
    this.clear();
    const rng = mulberry32(8082026);
    const sceneX = toSceneX(worldX);
    const sceneZ = toSceneZ(worldY);
    const baseY = ROAD_Y + worldZ * WORLD_SCALE;
    const cosA = Math.cos(angle);
    const sinA = Math.sin(angle);

    // 36 chunky sunlit cream dirt cubes arcing from behind both rear tires
    for (let k = 0; k < 36; k += 1) {
      const side = k % 2 === 0 ? -1 : 1;
      const t = Math.pow(rng(), 0.78); // denser near wheels, tapering back
      const back = 2.5 + t * 14.0;
      const lat = side * (1.75 + t * 1.9 + (rng() - 0.5) * 1.45);
      const x = sceneX - back * cosA - lat * sinA;
      const z = sceneZ - back * sinA + lat * cosA;
      const arc = Math.sin(Math.min(1, t * 1.15) * Math.PI) * (2.6 + rng() * 2.4);
      const y = baseY + 0.35 + arc * (0.55 + rng() * 0.55);
      const size = (0.56 + rng() * 0.42) * (1 - t * 0.28);
      const color = DIRT_COLORS[Math.floor(rng() * DIRT_COLORS.length)];
      this.spawnIn(this.chunks, DIRT, x, y, z, 0, 0, 0, 1.0, size, size, color, baseY + 0.08, rng() * Math.PI * 2);
      const idx = (this.chunks.head + this.chunks.max - 1) % this.chunks.max;
      this.dummy.position.set(x, y, z);
      this.dummy.rotation.set(this.chunks.spin[idx], this.chunks.spin[idx] * 0.7, this.chunks.spin[idx] * 0.4);
      this.dummy.scale.setScalar(size);
      this.dummy.updateMatrix();
      this.chunks.mesh.setMatrixAt(idx, this.dummy.matrix);
    }
    this.chunks.mesh.instanceMatrix.needsUpdate = true;

    // 22 feathery thin cream dust wisps floating softly around the dirt cubes
    for (let k = 0; k < 22; k += 1) {
      const side = k % 2 === 0 ? -1 : 1;
      const t = rng();
      const back = 3.0 + t * 13.5;
      const lat = side * (1.45 + t * 2.2 + (rng() - 0.5) * 1.8);
      const x = sceneX - back * cosA - lat * sinA;
      const z = sceneZ - back * sinA + lat * cosA;
      const y = baseY + 0.65 + t * 2.2 + rng() * 0.9;
      const size = 2.4 + t * 2.6 + rng() * 0.9;
      const color = DUST_COLORS[Math.floor(rng() * DUST_COLORS.length)];
      this.spawnIn(this.dust, DUST, x, y, z, 0, 0, 0, 1.0, size, size, color, baseY + 0.08, rng() * Math.PI);
      const idx = (this.dust.head + this.dust.max - 1) % this.dust.max;
      this.dummy.position.set(x, y, z);
      this.dummy.rotation.set(0, this.dust.spin[idx], 0);
      this.dummy.scale.set(size * 1.2, size * 0.75, size * 1.2);
      this.dummy.updateMatrix();
      this.dust.mesh.setMatrixAt(idx, this.dummy.matrix);
    }
    this.dust.mesh.instanceMatrix.needsUpdate = true;
  }

  /**
   * Emit particles for one car this frame.
   * - Dirt / offroad driving: cream voxel dirt cubes + thin warm dust (NO smoke)
   * - Drifting: crisp tire smoke behind rear wheels
   * - Nitro: bright exhaust smoke behind dual exhaust pipes
   */
  emitForRacer(racer: RacerState, worldX: number, worldY: number, angle: number, dt: number, wetness = 0, dirtRoad = false): void {
    if (dt <= 0) return;
    const id = racer.id;
    const speed = Math.hypot(racer.vx, racer.vy);
    const sceneX = toSceneX(worldX);
    const sceneZ = toSceneZ(worldY);
    const cosA = Math.cos(angle);
    const sinA = Math.sin(angle);
    const carVx = racer.vx * 0.25;
    const carVz = racer.vy * 0.25;
    const baseY = ROAD_Y + (racer.z ?? 0) * WORLD_SCALE;

    // 1. Cream voxel dirt cubes + subtle thin dust when driving on dirt / offroad
    const kickingDirt = Boolean(racer.offroad || racer.surface === 'dirt' || dirtRoad);
    if (kickingDirt && speed > 22) {
      const rate = clamp(speed / 50, 0.5, 4.2) * 34;
      let acc = (this.accumDirt.get(id) ?? 0) + rate * dt;
      while (acc >= 1) {
        acc -= 1;
        const side = Math.random() < 0.5 ? -1 : 1;
        const back = -2.2 + (Math.random() - 0.5) * 0.5;
        const lat = side * (1.85 + Math.random() * 0.45);
        const x = sceneX + back * cosA - lat * sinA;
        const z = sceneZ + back * sinA + lat * cosA;
        const kick = 4.2 + Math.random() * 5.8;
        this.spawnIn(
          this.chunks,
          DIRT,
          x,
          baseY + 0.35,
          z,
          carVx * 0.32 - cosA * kick + (Math.random() - 0.5) * 3.8 + -sinA * side * 2.2,
          4.2 + Math.random() * 5.6 * clamp(speed / 150, 0.45, 1.25),
          carVz * 0.32 - sinA * kick + (Math.random() - 0.5) * 3.8 + cosA * side * 2.2,
          0.55 + Math.random() * 0.45,
          0.44 + Math.random() * 0.32,
          0.16,
          DIRT_COLORS[(Math.random() * DIRT_COLORS.length) | 0],
          baseY + 0.08,
        );
      }
      this.accumDirt.set(id, acc);

      // Subtle thin sandy dust trail ("debu tipis")
      const dustRate = clamp(speed / 85, 0.4, 2.2) * 14;
      let dAcc = (this.accumDust.get(id) ?? 0) + dustRate * dt;
      while (dAcc >= 1) {
        dAcc -= 1;
        const side = Math.random() < 0.5 ? -1 : 1;
        const back = -2.6 + (Math.random() - 0.5) * 0.6;
        const lat = side * (1.6 + Math.random() * 0.7);
        const x = sceneX + back * cosA - lat * sinA;
        const z = sceneZ + back * sinA + lat * cosA;
        this.spawnIn(
          this.dust,
          DUST,
          x,
          baseY + 0.4,
          z,
          carVx * 0.14 - cosA * (1.2 + Math.random() * 1.4) + (Math.random() - 0.5) * 1.4,
          1.0 + Math.random() * 1.2,
          carVz * 0.14 - sinA * (1.2 + Math.random() * 1.4) + (Math.random() - 0.5) * 1.4,
          0.45 + Math.random() * 0.3,
          1.55,
          3.4 + Math.random() * 1.1,
          DUST_COLORS[(Math.random() * DUST_COLORS.length) | 0],
          baseY + 0.08,
        );
      }
      this.accumDust.set(id, dAcc);
    } else {
      this.accumDirt.delete(id);
      this.accumDust.delete(id);
    }

    // 2. Tire smoke ONLY while drifting
    if (racer.drifting && speed > 36) {
      const rate = clamp(speed / 115, 0.5, 1.7) * 26;
      let acc = (this.accumSmoke.get(id) ?? 0) + rate * dt;
      while (acc >= 1) {
        acc -= 1;
        const side = Math.random() < 0.5 ? -1 : 1;
        const back = -2.1 + (Math.random() - 0.5) * 0.35;
        const lat = side * 1.85;
        const x = sceneX + back * cosA - lat * sinA;
        const z = sceneZ + back * sinA + lat * cosA;
        const palette = kickingDirt ? DIRT_DRIFT_SMOKE_COLORS : SMOKE_COLORS;
        this.spawnIn(
          this.smoke,
          SMOKE,
          x,
          baseY + 0.3,
          z,
          carVx * 0.12 + (Math.random() - 0.5) * 1.2,
          1.3 + Math.random() * 1.6,
          carVz * 0.12 + (Math.random() - 0.5) * 1.2,
          0.55 + Math.random() * 0.4,
          0.52,
          1.85 + Math.random() * 0.7,
          palette[(Math.random() * palette.length) | 0],
          baseY + 0.08,
        );
      }
      this.accumSmoke.set(id, acc);
    } else {
      this.accumSmoke.delete(id);
    }

    // 3. Exhaust boost smoke ONLY while nitro is active
    if (racer.nitroActive && speed > 20) {
      const rate = 28;
      let acc = (this.accumNitro.get(id) ?? 0) + rate * dt;
      while (acc >= 1) {
        acc -= 1;
        const side = Math.random() < 0.5 ? -1 : 1;
        const back = -3.35 + (Math.random() - 0.5) * 0.25;
        const lat = side * 0.55;
        const x = sceneX + back * cosA - lat * sinA;
        const z = sceneZ + back * sinA + lat * cosA;
        this.spawnIn(
          this.smoke,
          SMOKE,
          x,
          baseY + 0.65,
          z,
          carVx * 0.1 - cosA * (3.2 + Math.random() * 2.2) + (Math.random() - 0.5) * 1.1,
          0.9 + Math.random() * 1.1,
          carVz * 0.1 - sinA * (3.2 + Math.random() * 2.2) + (Math.random() - 0.5) * 1.1,
          0.38 + Math.random() * 0.28,
          0.42,
          1.45 + Math.random() * 0.5,
          NITRO_SMOKE_COLORS[(Math.random() * NITRO_SMOKE_COLORS.length) | 0],
          baseY + 0.08,
        );
      }
      this.accumNitro.set(id, acc);
    } else {
      this.accumNitro.delete(id);
    }

    // 4. Water spray & puddle splashes (wet weather / puddles only)
    const inPuddle = racer.surface === 'puddle';
    const sprayWet = inPuddle ? 1 : wetness;
    if (sprayWet > 0.25 && !racer.offroad && speed > (inPuddle ? 20 : 55)) {
      const rate = sprayWet * clamp(speed / 100, 0.5, 2.2) * 44 * (inPuddle ? 3.0 : 1);
      let acc = (this.accumSpray.get(id) ?? 0) + rate * dt;
      while (acc >= 1) {
        acc -= 1;
        const side = Math.random() < 0.5 ? -1 : 1;
        const back = inPuddle ? (Math.random() < 0.5 ? 0.9 : -1.8) : -2.1 + (Math.random() - 0.5) * 0.3;
        const lat = side * (1.7 + Math.random() * 0.3);
        const x = sceneX + back * cosA - lat * sinA;
        const z = sceneZ + back * sinA + lat * cosA;
        const outward = inPuddle ? 2.4 + Math.random() * 2.2 : 0;
        const sideVx = -sinA * side * outward;
        const sideVz = cosA * side * outward;
        this.spawnIn(
          this.smoke,
          SPRAY,
          x,
          baseY + 0.25,
          z,
          carVx * 0.18 - cosA * (1 + Math.random() * 2) + sideVx + (Math.random() - 0.5) * 1.4,
          (inPuddle ? 2.6 : 1.6) + Math.random() * 2.4,
          carVz * 0.18 - sinA * (1 + Math.random() * 2) + sideVz + (Math.random() - 0.5) * 1.4,
          (inPuddle ? 0.52 : 0.38) + Math.random() * 0.3,
          inPuddle ? 0.32 : 0.25,
          (inPuddle ? 1.15 : 0.9) + Math.random() * 0.5,
          SPRAY_COLORS[(Math.random() * SPRAY_COLORS.length) | 0],
          baseY + 0.08,
        );
      }
      this.accumSpray.set(id, acc);
    } else {
      this.accumSpray.delete(id);
    }

    // 5. Impact sparks
    const previous = this.lastImpact.get(id) ?? 0;
    if (racer.impact > previous + 0.22 && racer.impact > 0.3) {
      const strength = clamp(racer.impact, 0.3, 1);
      const count = Math.round(7 + strength * 15) + (racer.impactKind === 'wall' ? 4 : 0);
      for (let n = 0; n < count; n += 1) {
        const a = Math.random() * Math.PI * 2;
        const r = 0.9 + Math.random() * 1.1;
        const burst = 6 + Math.random() * 12 * strength;
        this.spawnIn(
          this.chunks,
          SPARK,
          sceneX + Math.cos(a) * r,
          baseY + 0.5 + Math.random() * 0.5,
          sceneZ + Math.sin(a) * r,
          carVx * 0.3 + Math.cos(a) * burst,
          2.5 + Math.random() * 6,
          carVz * 0.3 + Math.sin(a) * burst,
          0.3 + Math.random() * 0.3,
          0.18 + Math.random() * 0.12,
          0.04,
          SPARK_COLORS[(Math.random() * SPARK_COLORS.length) | 0],
          baseY + 0.08,
        );
      }
    }
    this.lastImpact.set(id, racer.impact);
  }

  private updatePool(pool: ParticlePool, dt: number): void {
    let dirty = false;
    for (let i = 0; i < pool.max; i += 1) {
      if (pool.life[i] <= 0) continue;
      dirty = true;
      pool.life[i] -= dt;
      const t = 1 - Math.max(0, pool.life[i]) / pool.maxLife[i];
      const k = pool.kind[i];

      if (pool.life[i] <= 0) {
        this.dummy.position.set(0, -999, 0);
        this.dummy.scale.set(0, 0, 0);
        this.dummy.updateMatrix();
        pool.mesh.setMatrixAt(i, this.dummy.matrix);
        continue;
      }

      if (k === DIRT) {
        pool.vy[i] -= 28 * dt;
      } else if (k === SPARK) {
        pool.vy[i] -= 24 * dt;
      } else {
        pool.vy[i] += (k === DUST ? 0.45 : 0.75) * dt;
        const drag = Math.exp(-2.4 * dt);
        pool.vx[i] *= drag;
        pool.vz[i] *= drag;
      }
      pool.px[i] += pool.vx[i] * dt;
      pool.py[i] += pool.vy[i] * dt;
      pool.pz[i] += pool.vz[i] * dt;

      if ((k === DIRT || k === SPARK) && pool.py[i] < pool.pg[i]) {
        pool.py[i] = pool.pg[i];
        pool.vy[i] = Math.abs(pool.vy[i]) * 0.32;
        pool.vx[i] *= 0.62;
        pool.vz[i] *= 0.62;
      }

      let size: number;
      if (k === SMOKE || k === DUST || k === SPRAY) {
        size = pool.size0[i] + (pool.size1[i] - pool.size0[i]) * t;
        if (t > 0.6) size *= 1 - (t - 0.6) / 0.4;
      } else {
        size = pool.size0[i] + (pool.size1[i] - pool.size0[i]) * t;
      }

      this.dummy.position.set(pool.px[i], pool.py[i], pool.pz[i]);
      this.dummy.rotation.set(pool.spin[i] + t * 4.2, pool.spin[i] * 0.5 + t * 3.1, 0);
      if (k === DUST) {
        this.dummy.scale.set(size * 1.2, size * 0.72, size * 1.2);
      } else {
        this.dummy.scale.setScalar(Math.max(0.01, size));
      }
      this.dummy.updateMatrix();
      pool.mesh.setMatrixAt(i, this.dummy.matrix);
    }
    if (dirty) pool.mesh.instanceMatrix.needsUpdate = true;
  }

  update(dt: number): void {
    if (dt <= 0) return;
    for (const pool of this.pools) {
      this.updatePool(pool, dt);
    }
  }
}

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}
