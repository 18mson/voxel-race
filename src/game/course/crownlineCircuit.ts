import { buildTrack, type TrackControlPoint } from '../track/geometry';
import type { Track, TrackId } from '../types';
import { clamp } from '../utils';
import { VOXEL_XY_SIZE, heightWuToLevelForScale } from '../voxel/constants';
import {
  FLAG_DECK_PILLAR,
  FLAG_PROTECTED,
  FLAG_ROAD,
  FLAG_SHOULDER,
  VoxelGrid,
} from '../voxel/grid';
import {
  MAT_ASPHALT,
  MAT_DIRT,
  MAT_GRASS,
  MAT_POND,
  MAT_RIVERBED,
  MAT_ROAD_DIRT,
  MAT_ROCK,
  MAT_SHOULDER,
} from '../voxel/materials';
import { buildGatesFromTrack, type CheckpointGate } from '../voxel/nav';
import { VoxelWorldQuery } from '../voxel/voxelWorldQuery';

export const CROWNLINE_CIRCUIT_ID: TrackId = 'crownline-circuit';
export const CROWNLINE_CIRCUIT_WORLD_WIDTH = 3200;
export const CROWNLINE_CIRCUIT_WORLD_HEIGHT = 2600;
export const CROWNLINE_CIRCUIT_ROAD_WIDTH = 112;
export const CROWNLINE_CIRCUIT_SHOULDER = 18;

/**
 * True single-crossing Figure-8 (`∞`) 3-lap circuit (~11,100 wu -> ~60s/lap average player):
 * - West Loop (clockwise):
 *     1. Start Lurus (South-West valley straight, heading West, z = 4)
 *     2. Tepi Sungai (West winding dirt road alongside river trough, z = 4 -> 10)
 *     3. Lembah & Kolong Angka-8 (NW turn -> SE diagonal underpass through (1560, 1280) at z = 6)
 * - East Loop (counter-clockwise):
 *     4. Tanjakan Lewat Teras (SE -> East hillside stepped switchbacks, z = 10 -> 46)
 *     5. Punggung Bukit (North-East sweeping high ridge crest, z = 48 -> 54 -> 44)
 *     6. Jembatan Angka-8 (Overpass deck heading SW across (1560, 1280) at z = 30, +24 wu clearance)
 *     7. Turunan + 1 Lompatan (SSW descent ramp + tabletop jump z = 20.5 -> 18.3 -> 4 into Start Lurus)
 */
export const CROWNLINE_CIRCUIT_POINTS: TrackControlPoint[] = [
  // 1. Start Lurus (South-West straight, heading West, ~1,100 wu)
  { x: 1360, y: 2340, z: 4.0 },
  { x: 920,  y: 2340, z: 4.0 },
  { x: 480,  y: 2280, z: 4.0 },
  // 2. Tepi Sungai (West dirt S-bends heading North alongside river trough)
  { x: 320,  y: 1980, z: 4.5 },
  { x: 520,  y: 1640, z: 5.8 },
  { x: 330,  y: 1280, z: 7.2 },
  { x: 525,  y: 920,  z: 8.8 },
  { x: 370,  y: 590,  z: 10.2 },
  // 3. NW Sweeper -> Diagonal SE Underpass through (1560, 1280) at z = 6
  { x: 720,  y: 380,  z: 11.2 },
  { x: 1120, y: 690,  z: 8.5 },
  { x: 1360, y: 1020, z: 6.5 },
  { x: 1560, y: 1280, z: 6.0 },   // <-- UNDERPASS CENTER (z = 6.0 wu)
  { x: 1830, y: 1630, z: 7.5 },
  { x: 2160, y: 2020, z: 10.5 },
  // 4. Tanjakan Lewat Teras (East hillside stepped switchbacks, wide radius >= 140 wu)
  { x: 2620, y: 2180, z: 14.0 },
  { x: 2910, y: 1880, z: 20.5 },
  { x: 2430, y: 1580, z: 27.0 },  // Switchback terrace 1
  { x: 2910, y: 1270, z: 34.5 },  // Switchback terrace 2
  { x: 2440, y: 950,  z: 41.5 },  // Switchback terrace 3
  { x: 2890, y: 630,  z: 48.0 },
  // 5. Punggung Bukit (North-East high ridge crest, heading West)
  { x: 2580, y: 340,  z: 53.0 },
  { x: 2130, y: 350,  z: 54.0 },  // Summit ridge crest
  { x: 1830, y: 610,  z: 44.0 },
  // 6. Jembatan Angka-8 (Overpass bridge heading SW across (1560, 1280) at z = 30)
  { x: 1700, y: 960,  z: 35.0 },
  { x: 1625, y: 1130, z: 31.5, deck: true },
  { x: 1560, y: 1280, z: 30.0, deck: true }, // <-- OVERPASS BRIDGE CENTER (z = 30.0 wu)
  { x: 1495, y: 1440, z: 28.0, deck: true },
  // 7. Turunan dengan Satu Lompatan (SSW straight descent + clean tabletop jump -> Start Lurus)
  { x: 1430, y: 1650, z: 23.0 },
  { x: 1410, y: 1920, z: 15.5 },
  { x: 1490, y: 2190, z: 7.5 },
];

const JUMP_LIP_TARGET = { x: 1430, y: 1650 };
const DIRT_START_PT = { x: 320, y: 1980 };
const DIRT_END_PT = { x: 370, y: 590 };

/** Plain greybox river centerline running outside the West dirt road corridor. */
const WEST_RIVER_POINTS: ReadonlyArray<{ x: number; y: number }> = [
  { x: 185, y: 500 },
  { x: 155, y: 880 },
  { x: 180, y: 1280 },
  { x: 150, y: 1660 },
  { x: 175, y: 2040 },
  { x: 260, y: 2390 },
];

function findNearestSampleDist(track: Track, target: { x: number; y: number }): number {
  let bestSq = Infinity;
  let bestDist = 0;
  for (const sm of track.samples) {
    const dSq = (sm.x - target.x) ** 2 + (sm.y - target.y) ** 2;
    if (dSq < bestSq) {
      bestSq = dSq;
      bestDist = sm.dist;
    }
  }
  return bestDist;
}

export function buildCrownlineCircuitTrack(): Track {
  const track = buildTrack({
    id: CROWNLINE_CIRCUIT_ID,
    name: 'Crownline Circuit',
    subtitle: 'Sirkuit angka-8 tiga lap melintasi tepi sungai, teras bukit, jembatan, dan lompatan.',
    theme: 'mountain',
    worldWidth: CROWNLINE_CIRCUIT_WORLD_WIDTH,
    worldHeight: CROWNLINE_CIRCUIT_WORLD_HEIGHT,
    width: CROWNLINE_CIRCUIT_ROAD_WIDTH,
    shoulder: CROWNLINE_CIRCUIT_SHOULDER,
    points: CROWNLINE_CIRCUIT_POINTS,
    startPoint: { x: 1080, y: 2340 },
    startHeading: Math.PI,
    gridSlots: [
      { distance: -16,  lateral: -18 },
      { distance: -42,  lateral: 18 },
      { distance: -68,  lateral: -18 },
      { distance: -94,  lateral: 18 },
      { distance: -120, lateral: -18 },
      { distance: -146, lateral: 18 },
      { distance: -172, lateral: -18 },
      { distance: -198, lateral: 18 },
    ],
    boostPadFractions: [],
    surfaces: [
      {
        kind: 'dirt',
        from: DIRT_START_PT,
        to: DIRT_END_PT,
        lateral: 0,
        halfWidth: CROWNLINE_CIRCUIT_ROAD_WIDTH / 2 + CROWNLINE_CIRCUIT_SHOULDER,
      },
    ],
    attract: { fraction: 0.55, offsetX: 0, offsetY: 0 },
    light: { color: '#f5ebd2', alpha: 0.9 },
  });

  // 1. C1-smooth all spline elevations first so climbs, terraces, and ridge crests have zero kinks
  const n = track.samples.length;
  const step = track.length / n;
  let zArr = Float64Array.from(track.samples, (s) => s.z ?? 4);
  for (let pass = 0; pass < 4; pass += 1) {
    const next = new Float64Array(n);
    for (let i = 0; i < n; i += 1) {
      let sum = 0;
      for (let k = -3; k <= 3; k += 1) {
        sum += zArr[(i + k + n) % n];
      }
      next[i] = sum / 7;
    }
    zArr = next;
  }

  // 2. Sculpt one crisp geometric tabletop jump lip along the straight SSW descent:
  //    - gentle ramp build-up over 72 wu before lipS
  //    - crisp -3.3 wu step drop right past lipS (> 1.8 wu/tick threshold -> guaranteed 1 jump/lap,
  //      flight ~0.21s -> vertical touchdown speed ~23 wu/s < 28 wu/s -> always 'clean'!)
  //    - smooth blend back onto the downhill landing apron over 135 wu (no pop-up step!)
  const lipS = findNearestSampleDist(track, JUMP_LIP_TARGET);
  for (let i = 0; i < n; i += 1) {
    let rel = track.samples[i].dist - lipS;
    if (rel > track.length * 0.5) rel -= track.length;
    if (rel < -track.length * 0.5) rel += track.length;

    let offset = 0;
    if (rel >= -68 && rel <= 0) {
      const u = (rel + 68) / 68;
      offset = u * u * (3 - 2 * u) * 2.55;
    } else if (rel > 0 && rel < 18) {
      offset = -0.35;
    } else if (rel >= 18 && rel < 115) {
      const u = (rel - 18) / 97;
      const recover = u * u * (3 - 2 * u);
      offset = 1.65 * (1 - recover);
    }
    track.samples[i].z = zArr[i] + offset;
  }

  // Record jump metadata (`ramp` kind so VoxelWorldQuery doesn't inject an artificial -8 wu trench)
  track.transitions = [
    {
      id: 'circuit-ridge-jump',
      kind: 'ramp',
      startS: (lipS - 32 + track.length) % track.length,
      endS: (lipS + 72) % track.length,
      landingQuality: 'forgiving',
    },
  ];

  // Ensure sample step variable is referenced cleanly
  void step;
  return track;
}

/**
 * Tahap C1 Greybox VoxelGrid builder:
 * Stamps ONLY road surface, high-precision smooth heights (`0.005 wu`),
 * figure-8 overpass bridge deck + support pillars, plain stepped terrace hills,
 * and plain west river channel — ZERO decorative props, trees, rocks, fences, or waterfalls.
 */
export function buildCrownlineCircuitGreyboxGrid(track: Track): VoxelGrid {
  const grid = new VoxelGrid(track.worldWidth, track.worldHeight, 4, MAT_GRASS);
  grid.enableSmoothRoadHeights();
  const smoothRoad = grid.smoothRoadLevels!;
  const smoothDeck = grid.smoothDeckLevels!;
  const toRoadFloorLvl = (zWu: number) =>
    clamp(Math.floor((zWu - 0.35 - grid.voxelZBaseWu) / grid.voxelZSizeWu), 0, 255);

  const toLvl = (zWu: number) => heightWuToLevelForScale(zWu, grid.scale);
  const colsX = grid.colsX;
  const colsY = grid.colsY;
  const totalCols = colsX * colsY;
  const halfRoad = track.width * 0.5;
  const hardHalf = halfRoad + track.shoulder;
  const corridorRadius = hardHalf + 18;
  const corridorSq = corridorRadius * corridorRadius;

  const distSqField = new Float32Array(totalCols);
  distSqField.fill(1e12);
  const roadZField = new Float32Array(totalCols);
  roadZField.fill(4);
  const sField = new Float32Array(totalCols);

  const samples = track.samples;
  const n = samples.length;
  const sampleStep = track.length / n;

  const dirtZone = track.surfaces?.find((z) => z.kind === 'dirt');
  const isDirtS = (sVal: number): boolean => {
    if (!dirtZone) return false;
    const rel = ((sVal - dirtZone.start) % track.length + track.length) % track.length;
    return rel >= 0 && rel <= dirtZone.length;
  };

  // Pass 1: Ground road segments (skipping elevated bridge deck segments so underpass stays intact)
  for (let i = 0; i < n; i += 1) {
    const a = samples[i];
    const b = samples[(i + 1) % n];
    if (a.deck && b.deck) continue;
    const segX = b.x - a.x;
    const segY = b.y - a.y;
    const segLenSq = segX * segX + segY * segY || 1;
    const az = a.z ?? 4;
    const bz = b.z ?? 4;
    const isJumpStep = Math.abs(bz - az) > 1.8;

    const minCx = Math.max(0, Math.floor((Math.min(a.x, b.x) - corridorRadius) / VOXEL_XY_SIZE));
    const maxCx = Math.min(colsX - 1, Math.floor((Math.max(a.x, b.x) + corridorRadius) / VOXEL_XY_SIZE));
    const minCy = Math.max(0, Math.floor((Math.min(a.y, b.y) - corridorRadius) / VOXEL_XY_SIZE));
    const maxCy = Math.min(colsY - 1, Math.floor((Math.max(a.y, b.y) + corridorRadius) / VOXEL_XY_SIZE));

    for (let cy = minCy; cy <= maxCy; cy += 1) {
      const wy = (cy + 0.5) * VOXEL_XY_SIZE;
      const row = cy * colsX;
      for (let cx = minCx; cx <= maxCx; cx += 1) {
        const wx = (cx + 0.5) * VOXEL_XY_SIZE;
        const t = clamp(((wx - a.x) * segX + (wy - a.y) * segY) / segLenSq, 0, 1);
        const px = a.x + segX * t;
        const py = a.y + segY * t;
        const dSq = (wx - px) ** 2 + (wy - py) ** 2;
        if (dSq > corridorSq) continue;
        const idx = row + cx;
        if (dSq < distSqField[idx]) {
          distSqField[idx] = dSq;
          roadZField[idx] = isJumpStep ? (t < 0.35 ? az : bz) : az + (bz - az) * t;
          sField[idx] = (a.dist + t * sampleStep) % track.length;
        }
      }
    }
  }

  // Pass 1b: 2-sweep 3-4 Chamfer distance & road-elevation propagation for offroad greybox terrain
  const chamfer = new Uint16Array(totalCols);
  const roadZProp = new Float32Array(totalCols);
  const INF_DIST = 60000;
  const ortho = 3;
  const diag = 4;
  for (let i = 0; i < totalCols; i += 1) {
    if (distSqField[i] < 1e11) {
      chamfer[i] = Math.min(INF_DIST, Math.round((Math.sqrt(distSqField[i]) / VOXEL_XY_SIZE) * ortho));
      roadZProp[i] = roadZField[i];
    } else {
      chamfer[i] = INF_DIST;
      roadZProp[i] = 4;
    }
  }
  for (let cy = 1; cy < colsY - 1; cy += 1) {
    const row = cy * colsX;
    const prev = row - colsX;
    for (let cx = 1; cx < colsX - 1; cx += 1) {
      const i = row + cx;
      let best = chamfer[i];
      let bestIdx = i;
      if (chamfer[i - 1] + ortho < best) { best = chamfer[i - 1] + ortho; bestIdx = i - 1; }
      if (chamfer[prev + cx] + ortho < best) { best = chamfer[prev + cx] + ortho; bestIdx = prev + cx; }
      if (chamfer[prev + cx - 1] + diag < best) { best = chamfer[prev + cx - 1] + diag; bestIdx = prev + cx - 1; }
      if (chamfer[prev + cx + 1] + diag < best) { best = chamfer[prev + cx + 1] + diag; bestIdx = prev + cx + 1; }
      chamfer[i] = best;
      if (bestIdx !== i) roadZProp[i] = roadZProp[bestIdx];
    }
  }
  for (let cy = colsY - 2; cy >= 1; cy -= 1) {
    const row = cy * colsX;
    const next = row + colsX;
    for (let cx = colsX - 2; cx >= 1; cx -= 1) {
      const i = row + cx;
      let best = chamfer[i];
      let bestIdx = i;
      if (chamfer[i + 1] + ortho < best) { best = chamfer[i + 1] + ortho; bestIdx = i + 1; }
      if (chamfer[next + cx] + ortho < best) { best = chamfer[next + cx] + ortho; bestIdx = next + cx; }
      if (chamfer[next + cx - 1] + diag < best) { best = chamfer[next + cx - 1] + diag; bestIdx = next + cx - 1; }
      if (chamfer[next + cx + 1] + diag < best) { best = chamfer[next + cx + 1] + diag; bestIdx = next + cx + 1; }
      chamfer[i] = best;
      if (bestIdx !== i) roadZProp[i] = roadZProp[bestIdx];
    }
  }

  // Pass 2: Assign column heights, materials, flags, and smooth float road elevations
  for (let cy = 0; cy < colsY; cy += 1) {
    const wy = (cy + 0.5) * VOXEL_XY_SIZE;
    const row = cy * colsX;
    for (let cx = 0; cx < colsX; cx += 1) {
      const wx = (cx + 0.5) * VOXEL_XY_SIZE;
      const idx = row + cx;
      const dist = distSqField[idx] < 1e11
        ? Math.sqrt(distSqField[idx])
        : (chamfer[idx] * VOXEL_XY_SIZE) / ortho;

      if (dist <= halfRoad) {
        const z = roadZField[idx];
        const dirt = isDirtS(sField[idx]);
        grid.heights[idx] = toRoadFloorLvl(z);
        grid.materials[idx] = dirt ? MAT_ROAD_DIRT : MAT_ASPHALT;
        grid.flags[idx] = FLAG_ROAD | FLAG_PROTECTED;
        smoothRoad[idx] = grid.encodeSmoothHeight(z);
      } else if (dist <= hardHalf) {
        const t = (dist - halfRoad) / Math.max(1, track.shoulder);
        const z = roadZField[idx] - t * 0.45;
        const dirt = isDirtS(sField[idx]);
        grid.heights[idx] = toRoadFloorLvl(z);
        grid.materials[idx] = dirt ? MAT_DIRT : MAT_SHOULDER;
        grid.flags[idx] = FLAG_SHOULDER | FLAG_PROTECTED;
        smoothRoad[idx] = grid.encodeSmoothHeight(z);
      } else {
        const baseZ = roadZProp[idx];
        const clear = hardHalf + 16;
        const falloff = clamp((dist - clear) / 420, 0, 1);
        const smoothFall = falloff * falloff * (3 - 2 * falloff);
        let h = Math.max(-4, baseZ - 1.2 - smoothFall * 16);

        // Diorama terrain sculpting (Tahap C4):
        // 1. Stepped 3wu East hillside terraces along Tanjakan Teras
        if (wx > 2240 && wy > 560 && wy < 2200 && dist > 86) {
          const bench = Math.round(h / 3) * 3;
          const blend = clamp((dist - 86) / 34, 0, 1);
          h = h + (bench - h) * blend;
        } else if (wy < 520 && wx > 1400 && dist > 96) {
          // 2. Stepped high ridge backdrop behind Punggung Bukit (stays well under 111.5 wu cap)
          const ridgeLift = clamp((520 - wy) / 380, 0, 1) * 14;
          const stepped = Math.round((h + ridgeLift) / 3) * 3;
          const blend = clamp((dist - 96) / 48, 0, 1);
          h = h + (stepped - h) * blend;
        } else if (dist > clear + 20) {
          // 3. Clean 2wu stepped diorama contours across the West & South valley
          h = Math.round(h / 2) * 2;
        }

        grid.heights[idx] = toLvl(h);
        grid.materials[idx] = MAT_GRASS;
        grid.flags[idx] = 0;
      }
    }
  }

  // Pass 2a: Sculpted West river channel alongside Tepi Sungai (stepped earthen banks + water trough)
  for (let i = 0; i < WEST_RIVER_POINTS.length - 1; i += 1) {
    const a = WEST_RIVER_POINTS[i];
    const b = WEST_RIVER_POINTS[i + 1];
    const segX = b.x - a.x;
    const segY = b.y - a.y;
    const segLenSq = segX * segX + segY * segY || 1;
    const rMax = 40;
    const minCx = Math.max(0, Math.floor((Math.min(a.x, b.x) - rMax) / VOXEL_XY_SIZE));
    const maxCx = Math.min(colsX - 1, Math.ceil((Math.max(a.x, b.x) + rMax) / VOXEL_XY_SIZE));
    const minCy = Math.max(0, Math.floor((Math.min(a.y, b.y) - rMax) / VOXEL_XY_SIZE));
    const maxCy = Math.min(colsY - 1, Math.ceil((Math.max(a.y, b.y) + rMax) / VOXEL_XY_SIZE));
    for (let cy = minCy; cy <= maxCy; cy += 1) {
      const wy = (cy + 0.5) * VOXEL_XY_SIZE;
      const row = cy * colsX;
      for (let cx = minCx; cx <= maxCx; cx += 1) {
        const idx = row + cx;
        if ((grid.flags[idx] & FLAG_PROTECTED) !== 0) continue;
        const wx = (cx + 0.5) * VOXEL_XY_SIZE;
        const t = clamp(((wx - a.x) * segX + (wy - a.y) * segY) / segLenSq, 0, 1);
        const d = Math.hypot(wx - (a.x + segX * t), wy - (a.y + segY * t));
        if (d <= 20) {
          grid.heights[idx] = toLvl(-2.5);
          grid.materials[idx] = MAT_POND;
        } else if (d <= 28 && grid.materials[idx] !== MAT_POND) {
          grid.heights[idx] = toLvl(0.5);
          grid.materials[idx] = MAT_RIVERBED;
        } else if (d <= 35 && grid.materials[idx] !== MAT_POND && grid.materials[idx] !== MAT_RIVERBED) {
          grid.heights[idx] = toLvl(2.0);
          grid.materials[idx] = MAT_DIRT;
        }
      }
    }
  }

  // Pass 2b: Elevated Figure-8 Overpass Bridge Deck (`deck: true`) + clean greybox support pillars
  const deckRuns: Array<Array<{ x: number; y: number; z: number }>> = [];
  let currentRun: Array<{ x: number; y: number; z: number }> = [];
  let runStartIdx = -1;
  for (let i = 0; i < n; i += 1) {
    if (samples[i].deck) {
      if (runStartIdx < 0) runStartIdx = i;
      currentRun.push({ x: samples[i].x, y: samples[i].y, z: samples[i].z ?? 30 });
    } else if (currentRun.length > 0) {
      const padded: Array<{ x: number; y: number; z: number }> = [];
      for (let k = 2; k >= 1; k -= 1) {
        const pre = samples[(runStartIdx - k + n) % n];
        padded.push({ x: pre.x, y: pre.y, z: pre.z ?? 30 });
      }
      padded.push(...currentRun);
      for (let k = 0; k < 2; k += 1) {
        const post = samples[(i + k) % n];
        padded.push({ x: post.x, y: post.y, z: post.z ?? 30 });
      }
      deckRuns.push(padded);
      currentRun = [];
      runStartIdx = -1;
    }
  }
  if (currentRun.length > 0) deckRuns.push(currentRun);

  const deckHalfW = halfRoad + 4;
  for (const pts of deckRuns) {
    const bestDeckDist = new Map<number, number>();
    let accum = 0;
    let nextPillar = 55;
    for (let i = 0; i < pts.length - 1; i += 1) {
      const a = pts[i];
      const b = pts[i + 1];
      const segX = b.x - a.x;
      const segY = b.y - a.y;
      const segLen = Math.hypot(segX, segY) || 1;
      const segLenSq = segLen * segLen;
      const nx = -segY / segLen;
      const ny = segX / segLen;

      const minCx = Math.max(0, Math.floor((Math.min(a.x, b.x) - deckHalfW - 4) / VOXEL_XY_SIZE));
      const maxCx = Math.min(colsX - 1, Math.ceil((Math.max(a.x, b.x) + deckHalfW + 4) / VOXEL_XY_SIZE));
      const minCy = Math.max(0, Math.floor((Math.min(a.y, b.y) - deckHalfW - 4) / VOXEL_XY_SIZE));
      const maxCy = Math.min(colsY - 1, Math.ceil((Math.max(a.y, b.y) + deckHalfW + 4) / VOXEL_XY_SIZE));

      for (let cy = minCy; cy <= maxCy; cy += 1) {
        const wy = (cy + 0.5) * VOXEL_XY_SIZE;
        const row = cy * colsX;
        for (let cx = minCx; cx <= maxCx; cx += 1) {
          const wx = (cx + 0.5) * VOXEL_XY_SIZE;
          const rawT = ((wx - a.x) * segX + (wy - a.y) * segY) / segLenSq;
          if ((i === 0 && rawT < 0) || (i === pts.length - 2 && rawT > 1)) continue;
          const t = clamp(rawT, 0, 1);
          const dSq = (wx - (a.x + segX * t)) ** 2 + (wy - (a.y + segY * t)) ** 2;
          if (dSq > deckHalfW * deckHalfW) continue;
          const idx = row + cx;
          const prev = bestDeckDist.get(idx);
          if (prev === undefined || dSq < prev) {
            bestDeckDist.set(idx, dSq);
            const z = a.z + (b.z - a.z) * t;
            grid.deckLevels[idx] = toRoadFloorLvl(z);
            smoothDeck[idx] = grid.encodeSmoothHeight(z);
          }
        }
      }

      // Support pillars along deck edges, skipping the lower underpass road
      while (nextPillar <= accum + segLen) {
        const t = clamp((nextPillar - accum) / segLen, 0, 1);
        const px = a.x + segX * t;
        const py = a.y + segY * t;
        for (const side of [-1, 1] as const) {
          const pcx = grid.worldToColX(px + nx * (deckHalfW - 8) * side);
          const pcy = grid.worldToColY(py + ny * (deckHalfW - 8) * side);
          let hitsLowerRoad = false;
          for (let oy = -7; oy <= 7 && !hitsLowerRoad; oy += 1) {
            for (let ox = -7; ox <= 7; ox += 1) {
              const tx2 = pcx + ox;
              const ty2 = pcy + oy;
              if (grid.inBoundsCol(tx2, ty2) && (grid.flags[ty2 * colsX + tx2] & (FLAG_ROAD | FLAG_SHOULDER)) !== 0) {
                hitsLowerRoad = true;
                break;
              }
            }
          }
          if (hitsLowerRoad) continue;
          for (let oy = -1; oy <= 1; oy += 1) {
            for (let ox = -1; ox <= 1; ox += 1) {
              const tx2 = pcx + ox;
              const ty2 = pcy + oy;
              if (grid.inBoundsCol(tx2, ty2) && grid.deckLevels[ty2 * colsX + tx2] > 0) {
                grid.flags[ty2 * colsX + tx2] |= FLAG_DECK_PILLAR;
              }
            }
          }
        }
        nextPillar += 110;
      }
      accum += segLen;
    }
  }

  // Keep offroad grass columns below any elevated bridge deck
  for (let idx = 0; idx < totalCols; idx += 1) {
    const dLvl = grid.deckLevels[idx];
    if (dLvl === 0 || (grid.flags[idx] & (FLAG_ROAD | FLAG_SHOULDER)) !== 0) continue;
    const maxOffLvl = Math.max(1, dLvl - 4);
    if (grid.heights[idx] > maxOffLvl) grid.heights[idx] = maxOffLvl;
  }

  populateCrownlineCircuitProps(grid, track, distSqField, chamfer, ortho);
  grid.markAllDirty();
  return grid;
}

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Tahap C5 Diorama Decoration:
 * Populates 3-variant broadleaf trees, round bushes, conifers on the high ridge,
 * 3-size rocks, two-rail wooden fences, start gantry, and jump lip markers —
 * strictly clear of all road, shoulder, deck, and underpass corridors.
 */
function populateCrownlineCircuitProps(
  grid: VoxelGrid,
  track: Track,
  distSqField: Float32Array,
  chamfer: Uint16Array,
  ortho: number,
): void {
  const rng = mulberry32(42081);
  const halfRoad = track.width * 0.5;
  const hardHalf = halfRoad + track.shoulder;
  const step = track.length / track.samples.length;

  const isClearGround = (wx: number, wy: number, minRoadDist: number): boolean => {
    if (wx < 80 || wx > track.worldWidth - 80 || wy < 80 || wy > track.worldHeight - 80) return false;
    const cx = grid.worldToColX(wx);
    const cy = grid.worldToColY(wy);
    if (!grid.inBoundsCol(cx, cy)) return false;
    const idx = cy * grid.colsX + cx;
    if ((grid.flags[idx] & (FLAG_ROAD | FLAG_SHOULDER | FLAG_PROTECTED)) !== 0) return false;
    if (grid.deckLevels[idx] > 0) return false;
    const mat = grid.materials[idx];
    if (mat === MAT_POND || mat === MAT_RIVERBED) return false;
    const dist =
      distSqField[idx] < 1e11
        ? Math.sqrt(distSqField[idx])
        : (chamfer[idx] * VOXEL_XY_SIZE) / ortho;
    if (dist < minRoadDist) return false;
    // Keep Figure-8 underpass/overpass junction sightlines open
    if (Math.hypot(wx - 1560, wy - 1280) < 130) return false;
    return true;
  };

  // 1. Start/Finish Gantry just past startPoint (local X spans 180 wu across the road when rotated +PI/2)
  const gantryIdx = Math.min(track.samples.length - 1, Math.floor(38 / step));
  const gs = track.samples[gantryIdx];
  grid.addProp({
    kind: 'gantry',
    x: gs.x,
    y: gs.y,
    z: gs.z ?? 4,
    yaw: Math.atan2(gs.ty, gs.tx) + Math.PI * 0.5,
    scale: 1.0,
    radius: 0,
    height: 22,
    destructible: false,
    hp: 999,
    material: MAT_ROCK,
  });

  // 2. Jump lip side tire-stack markers outside the driving lane
  const lipS = findNearestSampleDist(track, JUMP_LIP_TARGET);
  const lipIdx = Math.min(track.samples.length - 1, Math.floor(lipS / step));
  const ls = track.samples[lipIdx];
  const lipYaw = Math.atan2(ls.ty, ls.tx);
  for (const side of [-1, 1] as const) {
    const mx = ls.x + ls.nx * (hardHalf + 8) * side;
    const my = ls.y + ls.ny * (hardHalf + 8) * side;
    grid.addProp({
      kind: 'tire-stack',
      x: mx,
      y: my,
      z: grid.getHeightAtWorld(mx, my),
      yaw: lipYaw,
      scale: 1.5,
      radius: 0,
      height: 6,
      destructible: false,
      hp: 999,
      material: MAT_ROCK,
    });
  }

  // 3. Two-rail wooden fences along riverside, East terrace edges, and descent
  const fenceZones: Array<[number, number, number]> = [
    [1520, 3280, 44],   // Tepi Sungai
    [5350, 8650, 52],   // Tanjakan Teras
    [10650, 11350, 48], // Turunan & Lompatan
  ];
  for (const [sStart, sEnd, spacing] of fenceZones) {
    for (let s = sStart; s <= sEnd; s += spacing) {
      const idx = Math.min(track.samples.length - 1, Math.floor((s % track.length) / step));
      const sm = track.samples[idx];
      if (sm.deck) continue;
      const yaw = Math.atan2(sm.ty, sm.tx);
      for (const side of [-1, 1] as const) {
        if (s >= 5350 && s <= 8650 && side < 0 && rng() < 0.45) continue;
        const fx = sm.x + sm.nx * (hardHalf + 8) * side;
        const fy = sm.y + sm.ny * (hardHalf + 8) * side;
        if (!isClearGround(fx, fy, hardHalf + 5)) continue;
        grid.addProp({
          kind: 'fence',
          x: fx,
          y: fy,
          z: grid.getHeightAtWorld(fx, fy),
          yaw,
          scale: 1.0,
          radius: 2.2,
          height: 4,
          destructible: true,
          hp: 15,
          material: MAT_DIRT,
        });
      }
    }
  }

  // 4. Clustered diorama trees (3 variants via props.ts), round bushes, conifers, and 3-size rocks
  for (let wy = 130; wy <= track.worldHeight - 130; wy += 68) {
    for (let wx = 130; wx <= track.worldWidth - 130; wx += 68) {
      const px = wx + (rng() - 0.5) * 44;
      const py = wy + (rng() - 0.5) * 44;
      if (!isClearGround(px, py, hardHalf + 22)) continue;
      const h = grid.getHeightAtWorld(px, py);
      const yaw = rng() * Math.PI * 2;
      const roll = rng();

      if (py < 660 && px > 1450) {
        // High North ridge: conifers + larger grey rocks
        if (roll < 0.36) {
          grid.addProp({ kind: 'conifer', x: px, y: py, z: h, yaw, scale: 1.0 + rng() * 0.55, radius: 5.5, height: 18, destructible: true, hp: 45, material: MAT_GRASS });
        } else if (roll < 0.54) {
          grid.addProp({ kind: 'rock', x: px, y: py, z: h, yaw, scale: 2.2 + rng() * 2.3, radius: 7, height: 8, destructible: false, hp: 999, material: MAT_ROCK });
        } else if (roll < 0.68) {
          grid.addProp({ kind: 'tree', x: px, y: py, z: h, yaw, scale: 0.45 + rng() * 0.25, radius: 3.5, height: 6, destructible: true, hp: 12, material: MAT_GRASS });
        }
      } else if (px < 620) {
        // West river valley: lush broadleaf trees, round bushes, and riverbank rocks
        if (roll < 0.34) {
          grid.addProp({ kind: 'tree', x: px, y: py, z: h, yaw, scale: 1.05 + rng() * 0.6, radius: 5.5, height: 18, destructible: true, hp: 45, material: MAT_GRASS });
        } else if (roll < 0.54) {
          grid.addProp({ kind: 'tree', x: px, y: py, z: h, yaw, scale: 0.42 + rng() * 0.26, radius: 3.5, height: 6, destructible: true, hp: 12, material: MAT_GRASS });
        } else if (roll < 0.72) {
          grid.addProp({ kind: 'rock', x: px, y: py, z: h, yaw, scale: 1.6 + rng() * 2.2, radius: 6, height: 7, destructible: false, hp: 999, material: MAT_ROCK });
        }
      } else {
        // East terraces & South valley: broadleaf trees, bushes, occasional rock outcrops
        if (roll < 0.32) {
          grid.addProp({ kind: 'tree', x: px, y: py, z: h, yaw, scale: 1.05 + rng() * 0.65, radius: 5.5, height: 18, destructible: true, hp: 45, material: MAT_GRASS });
        } else if (roll < 0.50) {
          grid.addProp({ kind: 'tree', x: px, y: py, z: h, yaw, scale: 0.4 + rng() * 0.26, radius: 3.5, height: 6, destructible: true, hp: 12, material: MAT_GRASS });
        } else if (roll < 0.60) {
          grid.addProp({ kind: 'rock', x: px, y: py, z: h, yaw, scale: 1.8 + rng() * 2.6, radius: 7, height: 8, destructible: false, hp: 999, material: MAT_ROCK });
        }
      }
    }
  }
}

export function buildCrownlineCircuitGates(track: Track): CheckpointGate[] {
  const gates = buildGatesFromTrack(track);
  const jump = track.transitions?.[0];
  const step = track.length / track.samples.length;

  const relocateGate = (gate: CheckpointGate, targetS: number, zTol?: number) => {
    const safeS = ((targetS % track.length) + track.length) % track.length;
    const idx = Math.min(track.samples.length - 1, Math.floor(safeS / step));
    const sm = track.samples[idx];
    gate.x = sm.x;
    gate.y = sm.y;
    gate.z = sm.z ?? 6;
    gate.layer = sm.deck ? 1 : 0;
    gate.tx = sm.tx;
    gate.ty = sm.ty;
    gate.nx = sm.nx;
    gate.ny = sm.ny;
    gate.s = safeS;
    if (zTol !== undefined) gate.zToleranceWu = zTol;
  };

  for (const gate of gates) {
    // Keep underpass gates clear of the figure-8 overpass slab at (1560, 1280) so their 17 wu beam is clearly visible
    if (!gate.layer && Math.hypot(gate.x - 1560, gate.y - 1280) < 110) {
      relocateGate(gate, gate.s + 125, 6);
    }
    if (jump && gate.s >= jump.startS - 24 && gate.s <= jump.endS + 24) {
      relocateGate(gate, jump.endS + 44, 16);
    } else if (jump && Math.abs(gate.s - jump.endS) < 160) {
      gate.zToleranceWu = 16;
    }
  }
  return gates;
}

export function buildCrownlineCircuitWorld(): VoxelWorldQuery {
  const track = buildCrownlineCircuitTrack();
  const grid = buildCrownlineCircuitGreyboxGrid(track);
  const gates = buildCrownlineCircuitGates(track);
  return new VoxelWorldQuery(track, grid, gates, { boundary: 'open' });
}
