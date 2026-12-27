import * as THREE from 'three';
import type { CarPalette } from '../../../types';
import {
  buildMicroVoxelGeometryGreedy,
  createMicroGrid,
  fillMicroBox,
  setMicroVoxel,
  type MicroVoxelGrid,
} from '../../../voxel/voxObject';
import { addFlames } from '../trimAndDecals';
import type { CarBuildContext } from '../types';

const BUGGY_VOXEL = 0.14;
const BUGGY_SX = 40;
const BUGGY_SY = 14;
const BUGGY_SZ = 20;
const BUGGY_MIN_Y = 0.42;

const PAL_BODY = 1;
const PAL_SHADE = 2;
const PAL_YELLOW = 3;
const PAL_BLUE = 4;
const PAL_BLUE_DARK = 5;
const PAL_GLASS = 6;
const PAL_GLASS_GLINT = 7;
const PAL_FRAME = 8;
const PAL_STEEL = 9;
const PAL_CHROME = 10;
const PAL_HEADLIGHT = 11;
const PAL_TAILLIGHT = 12;

function buggyPalette(palette: CarPalette): string[] {
  return [
    palette.body,      // 1: vibrant rally red (or garage paint)
    palette.shade,     // 2: shaded body red
    palette.stripe,    // 3: rally yellow
    '#1f6ae8',         // 4: cobalt racing blue
    '#1548a6',         // 5: dark blue accent
    '#23415e',         // 6: tinted cockpit windshield
    '#82c5f2',         // 7: sky specular glint on windshield
    '#222830',         // 8: chassis frame, roll joints, bumper, exhaust
    '#6c7682',         // 9: engine block & front bull-bar
    '#dbe2e8',         // 10: chrome intake & details
    '#fff4a8',         // 11: headlights
    '#ff3322',         // 12: taillights
  ];
}

function buildBuggyBodyGrid(palette: CarPalette): MicroVoxelGrid {
  const g = createMicroGrid(BUGGY_SX, BUGGY_SY, BUGGY_SZ, buggyPalette(palette));

  // 1. Underbody chassis pan & suspension A-arms (open-wheel buggy stance)
  fillMicroBox(g, 5, 0, 6, 34, 1, 13, PAL_FRAME);
  fillMicroBox(g, 33, 0, 7, 38, 1, 12, PAL_STEEL);
  // Front bull-bar bumper
  fillMicroBox(g, 38, 1, 6, 39, 2, 13, PAL_FRAME);
  fillMicroBox(g, 39, 2, 7, 39, 2, 12, PAL_STEEL);

  // Exposed front suspension arms reaching out to oversized front wheels
  fillMicroBox(g, 29, 1, 1, 33, 1, 5, PAL_FRAME);
  fillMicroBox(g, 29, 1, 14, 33, 1, 18, PAL_FRAME);
  // Front yellow shock absorbers
  fillMicroBox(g, 30, 2, 4, 31, 3, 5, PAL_YELLOW);
  fillMicroBox(g, 30, 2, 14, 31, 3, 15, PAL_YELLOW);

  // Exposed rear suspension arms + shocks reaching out to oversized rear wheels
  fillMicroBox(g, 6, 1, 1, 10, 2, 5, PAL_FRAME);
  fillMicroBox(g, 6, 1, 14, 10, 2, 18, PAL_FRAME);
  fillMicroBox(g, 7, 3, 4, 8, 4, 5, PAL_YELLOW);
  fillMicroBox(g, 7, 3, 14, 8, 4, 15, PAL_YELLOW);

  // 2. Tapered red & yellow wedge front nose / hood
  fillMicroBox(g, 34, 2, 7, 37, 3, 12, PAL_BODY);
  fillMicroBox(g, 35, 3, 8, 37, 3, 11, PAL_YELLOW);
  fillMicroBox(g, 29, 2, 6, 34, 4, 13, PAL_BODY);
  fillMicroBox(g, 29, 4, 8, 34, 4, 11, PAL_YELLOW);
  fillMicroBox(g, 30, 3, 6, 33, 3, 6, PAL_BLUE);
  fillMicroBox(g, 30, 3, 13, 33, 3, 13, PAL_BLUE);

  fillMicroBox(g, 24, 2, 5, 29, 5, 14, PAL_BODY);
  fillMicroBox(g, 24, 5, 8, 29, 5, 11, PAL_YELLOW);
  fillMicroBox(g, 25, 4, 5, 28, 4, 5, PAL_BLUE);
  fillMicroBox(g, 25, 4, 14, 28, 4, 14, PAL_BLUE);

  // Twin chunky buggy headlight pods on nose flanks
  fillMicroBox(g, 35, 3, 5, 37, 4, 6, PAL_FRAME);
  fillMicroBox(g, 35, 3, 13, 37, 4, 14, PAL_FRAME);
  fillMicroBox(g, 37, 3, 5, 37, 4, 6, PAL_HEADLIGHT);
  fillMicroBox(g, 37, 3, 13, 37, 4, 14, PAL_HEADLIGHT);

  // 3. Mid-body side pods (red base, bold yellow lightning flank, cobalt blue trim)
  fillMicroBox(g, 11, 1, 4, 24, 5, 15, PAL_BODY);
  // Lower cobalt blue side rocker sill
  fillMicroBox(g, 12, 1, 4, 23, 2, 4, PAL_BLUE_DARK);
  fillMicroBox(g, 12, 1, 15, 23, 2, 15, PAL_BLUE_DARK);
  // Upper cobalt blue cockpit shoulder rail
  fillMicroBox(g, 12, 5, 4, 23, 5, 5, PAL_BLUE);
  fillMicroBox(g, 12, 5, 14, 23, 5, 15, PAL_BLUE);
  // Diagonal yellow racing stripe across both flanks
  for (let i = 0; i < 10; i += 1) {
    const x = 14 + i;
    const y = i < 4 ? 4 : i < 7 ? 3 : 2;
    fillMicroBox(g, x, y, 4, x, y + 1, 4, PAL_YELLOW);
    fillMicroBox(g, x, y, 15, x, y + 1, 15, PAL_YELLOW);
  }

  // 4. Stepped high rally buggy cabin with yellow roll cage & blue/red roof
  // Interior dark floor & blue racing bucket seat
  fillMicroBox(g, 13, 4, 6, 22, 5, 13, PAL_FRAME);
  fillMicroBox(g, 13, 5, 7, 17, 8, 12, PAL_BLUE_DARK);
  fillMicroBox(g, 14, 7, 8, 16, 9, 11, PAL_BLUE);

  // Sloped tinted windshield with specular glint
  fillMicroBox(g, 23, 6, 6, 24, 7, 13, PAL_GLASS);
  fillMicroBox(g, 21, 8, 6, 23, 9, 13, PAL_GLASS);
  fillMicroBox(g, 19, 10, 6, 21, 10, 13, PAL_GLASS);
  // Specular highlights across windshield
  setMicroVoxel(g, 23, 7, 7, PAL_GLASS_GLINT);
  setMicroVoxel(g, 22, 8, 8, PAL_GLASS_GLINT);
  setMicroVoxel(g, 21, 9, 9, PAL_GLASS_GLINT);
  setMicroVoxel(g, 22, 8, 12, PAL_GLASS_GLINT);
  setMicroVoxel(g, 21, 9, 13, PAL_GLASS_GLINT);

  // Yellow tubular A-pillars framing the windshield
  fillMicroBox(g, 23, 6, 5, 24, 7, 5, PAL_YELLOW);
  fillMicroBox(g, 23, 6, 14, 24, 7, 14, PAL_YELLOW);
  fillMicroBox(g, 21, 8, 5, 22, 9, 5, PAL_YELLOW);
  fillMicroBox(g, 21, 8, 14, 22, 9, 14, PAL_YELLOW);
  fillMicroBox(g, 19, 10, 5, 20, 11, 5, PAL_YELLOW);
  fillMicroBox(g, 19, 10, 14, 20, 11, 14, PAL_YELLOW);

  // Rear yellow roll-cage hoop + diagonal rear struts
  fillMicroBox(g, 11, 6, 5, 12, 11, 5, PAL_YELLOW);
  fillMicroBox(g, 11, 6, 14, 12, 11, 14, PAL_YELLOW);
  fillMicroBox(g, 11, 11, 5, 12, 11, 14, PAL_YELLOW);
  fillMicroBox(g, 9, 7, 6, 10, 8, 6, PAL_FRAME);
  fillMicroBox(g, 9, 7, 13, 10, 8, 13, PAL_FRAME);
  fillMicroBox(g, 7, 5, 6, 8, 6, 6, PAL_FRAME);
  fillMicroBox(g, 7, 5, 13, 8, 6, 13, PAL_FRAME);

  // Roof deck: yellow outer cage rails, vibrant red cap, cobalt blue scoop
  fillMicroBox(g, 12, 11, 5, 19, 11, 14, PAL_YELLOW);
  fillMicroBox(g, 13, 11, 6, 18, 12, 13, PAL_BODY);
  fillMicroBox(g, 13, 12, 8, 18, 12, 11, PAL_BLUE);
  fillMicroBox(g, 15, 13, 9, 17, 13, 10, PAL_YELLOW);

  // Rear dark window louver behind roll-cage
  fillMicroBox(g, 12, 7, 7, 12, 10, 12, PAL_GLASS);

  // 5. Rear engine bay, exhausts & taillights
  fillMicroBox(g, 4, 2, 6, 11, 5, 13, PAL_SHADE);
  fillMicroBox(g, 5, 5, 7, 10, 6, 12, PAL_STEEL);
  // Blue valve covers & chrome intake pipes
  fillMicroBox(g, 6, 6, 7, 9, 7, 8, PAL_BLUE);
  fillMicroBox(g, 6, 6, 11, 9, 7, 12, PAL_BLUE);
  fillMicroBox(g, 6, 7, 9, 9, 7, 10, PAL_CHROME);
  // Twin rear exhaust outlets
  fillMicroBox(g, 2, 3, 7, 4, 4, 8, PAL_FRAME);
  fillMicroBox(g, 2, 3, 11, 4, 4, 12, PAL_FRAME);
  setMicroVoxel(g, 2, 3, 7, PAL_CHROME);
  setMicroVoxel(g, 2, 3, 12, PAL_CHROME);
  // Rear bumper cross-bar & bright taillights
  fillMicroBox(g, 3, 2, 5, 4, 3, 14, PAL_FRAME);
  fillMicroBox(g, 3, 4, 5, 4, 5, 6, PAL_TAILLIGHT);
  fillMicroBox(g, 3, 4, 13, 4, 5, 14, PAL_TAILLIGHT);

  return g;
}

function buildBuggySpoilerGrid(palette: CarPalette): MicroVoxelGrid {
  const g = createMicroGrid(BUGGY_SX, BUGGY_SY, BUGGY_SZ, buggyPalette(palette));
  // Twin dark vertical wing pylons
  fillMicroBox(g, 4, 6, 6, 5, 9, 6, PAL_FRAME);
  fillMicroBox(g, 4, 6, 13, 5, 9, 13, PAL_FRAME);
  // Bold red-yellow-blue rear rally wing
  fillMicroBox(g, 2, 9, 4, 6, 11, 4, PAL_BODY);   // left red endplate
  fillMicroBox(g, 2, 9, 15, 6, 11, 15, PAL_BODY); // right red endplate
  fillMicroBox(g, 4, 10, 5, 6, 10, 14, PAL_BLUE); // front blue wing edge
  fillMicroBox(g, 2, 10, 5, 3, 10, 14, PAL_YELLOW); // rear yellow wing deck
  fillMicroBox(g, 3, 10, 8, 5, 10, 11, PAL_BODY); // red center wing accent
  return g;
}

/**
 * Builds an oversized chunky knobby off-road voxel tire (axle along Z, centered on origin).
 * Scalloped tread lugs make wheel rotation visibly crisp at diorama camera distance.
 */
function buildBuggyWheelGeometry(radius: number, width: number, accentHex: string): THREE.BufferGeometry {
  const vs = 0.11;
  const n = Math.max(10, Math.round((radius * 2) / vs));
  const nz = Math.max(4, Math.round(width / vs));
  // 1: deep rubber lug, 2: tread groove, 3: sidewall, 4: alloy rim, 5: hub dark, 6: center cap
  const g = createMicroGrid(n, n, nz, ['#181c22', '#2b313a', '#3a414c', '#d2d8de', '#464e58', accentHex]);
  const c = (n - 1) / 2;
  const rOuter = n * 0.5;
  const rRim = rOuter * 0.52;
  const rHub = rOuter * 0.24;

  for (let iy = 0; iy < n; iy += 1) {
    for (let ix = 0; ix < n; ix += 1) {
      const dx = ix - c;
      const dy = iy - c;
      const d = Math.hypot(dx, dy);
      if (d > rOuter - 0.15) continue;

      const ang = Math.atan2(dy, dx);
      // 10 chunky off-road tread blocks around circumference
      const lug = Math.cos(ang * 10) > -0.15;

      for (let iz = 0; iz < nz; iz += 1) {
        const isOuterFace = iz === 0 || iz === nz - 1;
        if (d > rOuter - 1.45) {
          // Outer knobby tread zone
          if (!lug && !isOuterFace) continue;
          setMicroVoxel(g, ix, iy, iz, lug ? 1 : 2);
        } else if (d > rRim) {
          setMicroVoxel(g, ix, iy, iz, isOuterFace ? 3 : 2);
        } else if (d > rHub) {
          // Recessed chunky 4-spoke off-road rim on outer face
          if (isOuterFace) {
            const onSpoke = Math.abs(dx) <= 1.2 || Math.abs(dy) <= 1.2;
            setMicroVoxel(g, ix, iy, iz, onSpoke ? 4 : 5);
          } else {
            setMicroVoxel(g, ix, iy, iz, 4);
          }
        } else {
          setMicroVoxel(g, ix, iy, iz, isOuterFace ? 6 : 5);
        }
      }
    }
  }

  const geo = buildMicroVoxelGeometryGreedy(g, vs);
  geo.translate(0, -(n * vs) / 2, 0);
  geo.computeBoundingSphere();
  return geo;
}

interface CachedBuggyGeometries {
  bodyGeo: THREE.BufferGeometry;
  spoilerGeo: THREE.BufferGeometry;
  frontWheelGeo: THREE.BufferGeometry;
  rearWheelGeo: THREE.BufferGeometry;
  frontRadius: number;
  rearRadius: number;
}

const buggyCache = new Map<string, CachedBuggyGeometries>();

function getBuggyGeometries(palette: CarPalette): CachedBuggyGeometries {
  const key = `${palette.body}|${palette.shade}|${palette.stripe}`;
  let hit = buggyCache.get(key);
  if (!hit) {
    const bodyGrid = buildBuggyBodyGrid(palette);
    const spoilerGrid = buildBuggySpoilerGrid(palette);
    const frontRadius = 0.78;
    const rearRadius = 0.94;
    hit = {
      bodyGeo: buildMicroVoxelGeometryGreedy(bodyGrid, BUGGY_VOXEL),
      spoilerGeo: buildMicroVoxelGeometryGreedy(spoilerGrid, BUGGY_VOXEL),
      frontWheelGeo: buildBuggyWheelGeometry(frontRadius, 0.68, '#555e6a'),
      rearWheelGeo: buildBuggyWheelGeometry(rearRadius, 0.84, '#555e6a'),
      frontRadius,
      rearRadius,
    };
    buggyCache.set(key, hit);
  }
  return hit;
}

/**
 * Builds the hero red-yellow-blue voxel rally buggy with oversized knobby
 * tires, exposed suspension arms, yellow roll-cage, cobalt blue racing trim,
 * and a raised multi-color rear spoiler.
 */
export function buildBuggyVoxel(ctx: CarBuildContext): void {
  const cached = getBuggyGeometries(ctx.palette);

  const bodyMesh = new THREE.Mesh(
    cached.bodyGeo.clone(),
    new THREE.MeshLambertMaterial({ vertexColors: true }),
  );
  bodyMesh.position.set(0, BUGGY_MIN_Y, 0);
  bodyMesh.castShadow = true;
  bodyMesh.receiveShadow = true;
  ctx.body.add(bodyMesh);

  const spoilerMesh = new THREE.Mesh(
    cached.spoilerGeo.clone(),
    new THREE.MeshLambertMaterial({ vertexColors: true }),
  );
  spoilerMesh.position.set(0, BUGGY_MIN_Y, 0);
  spoilerMesh.castShadow = true;
  spoilerMesh.receiveShadow = true;
  ctx.body.add(spoilerMesh);
  ctx.stockParts['rear-wing'] = [spoilerMesh];

  // Subtle dynamic brake light cubes aligned with rear taillight slots
  for (const zSign of [-1, 1] as const) {
    const tail = new THREE.Mesh(
      new THREE.BoxGeometry(0.16, 0.28, 0.28),
      new THREE.MeshBasicMaterial({ color: '#ff3322' }),
    );
    tail.position.set(-2.36, BUGGY_MIN_Y + 0.63, zSign * 0.63);
    ctx.body.add(tail);
    ctx.brakeLights.push(tail);
  }

  // Oversized open-stance off-road wheels (front smaller, rear massive)
  const wheelPlacements: ReadonlyArray<{ x: number; y: number; z: number; front: boolean }> = [
    { x: 1.82, y: cached.frontRadius, z: -1.62, front: true },
    { x: 1.82, y: cached.frontRadius, z: 1.62, front: true },
    { x: -1.62, y: cached.rearRadius, z: -1.72, front: false },
    { x: -1.62, y: cached.rearRadius, z: 1.72, front: false },
  ];

  for (const wp of wheelPlacements) {
    const pivot = new THREE.Group();
    pivot.position.set(wp.x, wp.y, wp.z);
    const geo = (wp.front ? cached.frontWheelGeo : cached.rearWheelGeo).clone();
    const mesh = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ vertexColors: true }));
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    pivot.add(mesh);
    ctx.group.add(pivot);
    ctx.wheels.push({ pivot, mesh, front: wp.front });
  }

  // Dual nitro exhaust flame anchors aligned with twin rear exhausts
  addFlames(ctx, -2.55, 0.22);
}
