import * as THREE from 'three';
import type { CarSpec, Track } from '../types';
import type { TireSpec } from '../data/tires';
import type { DrivingLineMode } from '../racingLine';
import type { VoxelGrid } from '../voxel/grid';
import type { CheckpointGate } from '../voxel/nav';
import { buildCrownlineCircuitGreyboxGrid } from '../course/crownlineCircuit';
import { voxelizeTrack } from '../voxel/gen';
import { ROAD_Y, WORLD_SCALE, toSceneX, toSceneZ } from './constants';
import { VoxelDebrisPool } from './debris';
import { createFarTerrain } from './farTerrain';
import type { QualityProfile } from './qualityProfile';
import { createForzaRacingLine } from './racingLineMesh';
import { VISUAL_CONFIG } from './visualConfig';
import { ChunkMeshManager } from './voxelChunks';
import { createCloudLayer, createVoxelSky } from './world/clouds';
import { createCrownlineCityDecor } from './world/cityDecor';
import {
  buildInstancedVoxelProps,
  createCheckpointGateGroup,
  createFlowerScatter,
  createLandmarkGroup,
} from './world/props';
import { createRoadRibbon, createTunnelGroup, disposeTunnelGroup } from './world/road';
import { createRefAsphaltRibbons } from './world/refScene';
import {
  WATERFALL_POINTS_REF,
  createRiverVisualEnhancements,
  createWaterfallFoam,
  disposeWaterfallFoam,
  updateWaterfallFoam,
} from './world/water';

export { WATERFALL_POINTS_REF, createWaterfallFoam, createLandmarkGroup };

export interface World3D {
  root: THREE.Group;
  sun: THREE.DirectionalLight;
  getSunLight: () => { dir: THREE.Vector3; strength: number };
  update: (time: number, dt: number, focus: THREE.Vector3, reducedMotion: boolean, camera?: THREE.Camera) => void;
  /** rain intensity and road wetness, both 0..1: darkens the sky/lights/clouds and wets the road */
  setWeather: (rain: number, wetness: number) => void;
  /** updates the dynamic racing line shader uniforms based on player position and speed */
  updateRacingLine: (
    playerX: number,
    playerY: number,
    playerAngle: number,
    playerSpeed: number,
    visible: boolean,
  ) => void;
  setRacingLineConfig: (spec: CarSpec, tire: TireSpec, wetness: number) => void;
  setRacingLineMode: (mode: DrivingLineMode) => void;
  dispose?: () => void;
}

export interface VoxelWorldDevHandles {
  readonly hemi: THREE.HemisphereLight;
  readonly sun: THREE.DirectionalLight;
  readonly sunOffset: THREE.Vector3;
  readonly skyUniforms: {
    uZenith: { value: THREE.Color };
    uHorizon: { value: THREE.Color };
    uLower: { value: THREE.Color };
  };
  readonly roadRibbon: THREE.Mesh | null;
}

export interface VoxelWorld3D extends World3D {
  readonly grid: VoxelGrid;
  readonly chunks: ChunkMeshManager;
  readonly debris: VoxelDebrisPool;
  readonly devHandles: VoxelWorldDevHandles;
  prewarmAt: (focus: THREE.Vector3, camera?: THREE.Camera) => void;
  setActiveCheckpoint: (index: number) => void;
  setQualityProfile: (profile: QualityProfile) => void;
  rebuildProps: () => void;
  dispose: () => void;
}

/**
 * Creates a Teardown-lite chunked voxel world implementing `World3D`.
 * Uses 8-byte packed vertices, 4-level baked AO, Web Worker meshing,
 * LOD switching, and adaptive mobile-low settings for Helio G99 / 4 GB RAM.
 */
export function createVoxelWorld(
  track: Track,
  profile: QualityProfile,
  existingGrid?: VoxelGrid,
  gates?: CheckpointGate[],
): VoxelWorld3D {
  const root = new THREE.Group();
  root.name = 'voxel-world';

  const isCircuit = track.id === 'crownline-circuit';
  const grid = existingGrid ?? (isCircuit ? buildCrownlineCircuitGreyboxGrid(track) : voxelizeTrack(track));
  const sky = createVoxelSky();
  root.add(sky);

  const chunks = new ChunkMeshManager(grid, profile, new Set<number>());
  if (typeof window !== 'undefined' && new URLSearchParams(window.location.search).has('wireframe')) {
    chunks.material.wireframe = true;
    chunks.material.needsUpdate = true;
  }
  if (track.name === 'Ref Diorama') {
    chunks.uniforms.uWaterFlowDir.value.set(...VISUAL_CONFIG.water.refFlowDir).normalize();
  } else if (track.id === 'crownline-circuit') {
    chunks.uniforms.uWaterFlowDir.value.set(0.08, 1.0).normalize();
  }
  root.add(chunks.group);

  const checkpointVisuals =
    gates && gates.length > 0 ? createCheckpointGateGroup(grid, gates) : null;
  if (checkpointVisuals) root.add(checkpointVisuals.group);

  const foamGroup =
    !isCircuit && grid.colsX >= VISUAL_CONFIG.water.waterfallMinColsX ? createWaterfallFoam(grid) : null;
  if (foamGroup) root.add(foamGroup);

  const riverEnhancements = createRiverVisualEnhancements(grid, track);
  if (riverEnhancements) root.add(riverEnhancements);

  const buildFarTerrain = (p: QualityProfile) => {
    const stepCols = Math.max(p.hillVoxelStepCols * 4, Math.ceil(grid.colsX / 180), Math.ceil(grid.colsY / 120));
    const cubeVoxel = grid.voxelXYSizeWu === grid.voxelZSizeWu;
    const terraceLevels = cubeVoxel
      ? Math.max(1, Math.round(4 / grid.voxelZSizeWu))
      : p.hillVoxelStepLevels * 2;
    return createFarTerrain(grid, stepCols, terraceLevels);
  };
  let farTerrain = buildFarTerrain(profile);
  farTerrain.receiveShadow = true;
  if (track.name === 'Ref Diorama') farTerrain.visible = false;
  root.add(farTerrain);

  // Vast outer grass skirt beneath farTerrain so terrain edges are never visible against the sky
  const outerGroundMat = new THREE.MeshLambertMaterial({ color: '#6ab43e', flatShading: true });
  const outerGround = new THREE.Mesh(new THREE.PlaneGeometry(4800, 4800), outerGroundMat);
  outerGround.rotation.x = -Math.PI / 2;
  outerGround.position.set(toSceneX(grid.worldWidth * 0.5), ROAD_Y - 1.2, toSceneZ(grid.worldHeight * 0.5));
  outerGround.receiveShadow = true;
  if (track.name === 'Ref Diorama') outerGround.visible = false;
  root.add(outerGround);

  const roadRibbon = createRoadRibbon(track, grid);
  if (roadRibbon) root.add(roadRibbon);
  if (track.name === 'Ref Diorama') {
    root.add(createRefAsphaltRibbons());
  }

  if (track.name === 'Ref Diorama' || track.id === 'crownline-circuit') {
    const flowers = createFlowerScatter(grid, profile, track);
    if (flowers) root.add(flowers);
  }

  const debris = new VoxelDebrisPool(profile.maxActiveDebris);
  root.add(debris.mesh);

  let propsGroup = buildInstancedVoxelProps(grid, track);
  root.add(propsGroup);

  const cityDecor = isCircuit ? createCrownlineCityDecor(track, grid) : null;
  if (cityDecor) root.add(cityDecor);

  const tunnelGroup = createTunnelGroup(track);
  if (tunnelGroup) root.add(tunnelGroup);

  const racingLine = createForzaRacingLine(track, grid);
  root.add(racingLine.mesh);

  const cloudLayer = createCloudLayer(root, profile);

  const lightCfg = VISUAL_CONFIG.lighting;
  const sunCfg = VISUAL_CONFIG.sun;
  const hemi = new THREE.HemisphereLight(lightCfg.hemiSkyColor, lightCfg.hemiGroundColor, lightCfg.hemiIntensity);
  root.add(hemi);
  const sun = new THREE.DirectionalLight(sunCfg.color, sunCfg.intensity);
  sun.position.set(...sunCfg.initialPosition);
  sun.castShadow = profile.shadowMapEnabled;
  if (profile.shadowMapEnabled && profile.shadowMapSize > 0) {
    sun.shadow.mapSize.set(profile.shadowMapSize, profile.shadowMapSize);
    const ext = sunCfg.shadow.mapHalfExtent;
    sun.shadow.camera.left = -ext;
    sun.shadow.camera.right = ext;
    sun.shadow.camera.top = ext;
    sun.shadow.camera.bottom = -ext;
    sun.shadow.camera.near = sunCfg.shadow.near;
    sun.shadow.camera.far = sunCfg.shadow.far;
    sun.shadow.bias = sunCfg.shadow.bias;
    sun.shadow.normalBias = sunCfg.shadow.normalBias;
  }
  root.add(sun);
  root.add(sun.target);

  // Pre-warm initial chunks synchronously around startPoint so first frame is never empty
  const startFocus = new THREE.Vector3(toSceneX(track.startPoint.x), ROAD_Y, toSceneZ(track.startPoint.y));
  chunks.update(startFocus, undefined, 25, true);

  const skyMaterial = sky.material as THREE.ShaderMaterial;
  const baseHemi = hemi.intensity;
  const baseSun = sun.intensity;
  const clearFog = new THREE.Color(VISUAL_CONFIG.fog.clearColor);
  const stormFog = new THREE.Color(VISUAL_CONFIG.fog.stormColor);
  const sunOffset = new THREE.Vector3(...sunCfg.followOffset);
  const sunDirOut = sunOffset.clone().normalize();

  const update = (time: number, dt: number, focus: THREE.Vector3, reducedMotion: boolean, camera?: THREE.Camera) => {
    if (grid.debrisQueue.length > 0) {
      if (!reducedMotion) {
        for (const ev of grid.debrisQueue) {
          debris.spawnBurst(ev);
        }
      }
      grid.debrisQueue.length = 0;
    }

    if (grid.propEvents.length > 0) {
      let propDestroyed = false;
      for (const ev of grid.propEvents) {
        if (ev.destroyed) {
          propDestroyed = true;
          break;
        }
      }
      grid.propEvents.length = 0;
      if (propDestroyed) {
        rebuildProps();
      }
    }

    if (!reducedMotion) {
      debris.update(dt, (wx, wy) => grid.getHeightAtWorld(wx, wy));
    }

    sky.position.copy(focus);
    if (foamGroup) updateWaterfallFoam(foamGroup, time, reducedMotion);
    if (riverEnhancements) updateWaterfallFoam(riverEnhancements, time, reducedMotion);

    chunks.uniforms.uTime.value = time;
    chunks.update(focus, camera);

    cloudLayer.update(time, focus, reducedMotion, camera);

    sun.position.set(focus.x + sunOffset.x, focus.y + sunOffset.y, focus.z + sunOffset.z);
    sun.target.position.copy(focus);
    sun.target.updateMatrixWorld();
    sunDirOut.copy(sun.position).sub(sun.target.position).normalize();
    chunks.uniforms.uSunDir.value.copy(sunDirOut);
  };

  const prewarmAt = (focus: THREE.Vector3, camera?: THREE.Camera) => {
    sky.position.copy(focus);
    sun.position.set(focus.x + sunOffset.x, focus.y + sunOffset.y, focus.z + sunOffset.z);
    sun.target.position.copy(focus);
    sun.target.updateMatrixWorld();
    sunDirOut.copy(sun.position).sub(sun.target.position).normalize();
    chunks.uniforms.uSunDir.value.copy(sunDirOut);
    chunks.update(focus, camera, 250, true);
  };

  const setWeather = (rain: number, wetness: number) => {
    const r = Math.min(1, Math.max(0, rain));
    const w = Math.min(1, Math.max(0, wetness));
    skyMaterial.uniforms.uRain.value = r;
    hemi.intensity = baseHemi * (1 - 0.3 * r);
    sun.intensity = baseSun * (1 - 0.62 * r);
    chunks.uniforms.uWetness.value = w;
    chunks.uniforms.uSunColor.value.set(sunCfg.color).multiplyScalar(1 - 0.45 * r);
    chunks.uniforms.uFogColor.value.copy(clearFog).lerp(stormFog, r);
    cloudLayer.setWeather(r);
  };

  const getSunLight = () => {
    sunDirOut.copy(sun.position).sub(sun.target.position);
    if (sunDirOut.lengthSq() > 1e-6) sunDirOut.normalize();
    else sunDirOut.set(...sunCfg.followOffset).normalize();
    return {
      dir: sunDirOut,
      strength: Math.max(0, Math.min(1, sun.intensity / Math.max(0.01, baseSun))),
    };
  };

  const setQualityProfile = (nextProfile: QualityProfile) => {
    chunks.setProfile(nextProfile);
    sun.castShadow = nextProfile.shadowMapEnabled;
    root.remove(farTerrain);
    farTerrain.geometry.dispose();
    (farTerrain.material as THREE.Material).dispose();
    farTerrain = buildFarTerrain(nextProfile);
    root.add(farTerrain);
  };

  const rebuildProps = () => {
    root.remove(propsGroup);
    propsGroup.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (mesh.geometry) mesh.geometry.dispose();
      const mat = mesh.material;
      if (Array.isArray(mat)) mat.forEach((m) => m.dispose());
      else if (mat) mat.dispose();
    });
    propsGroup = buildInstancedVoxelProps(grid, track);
    root.add(propsGroup);
  };

  const dispose = () => {
    chunks.dispose();
    debris.dispose();
    cloudLayer.dispose();
    checkpointVisuals?.dispose();
    farTerrain.geometry.dispose();
    (farTerrain.material as THREE.Material).dispose();
    if (foamGroup) disposeWaterfallFoam(foamGroup);
    if (riverEnhancements) disposeWaterfallFoam(riverEnhancements);
    outerGround.geometry.dispose();
    outerGroundMat.dispose();
    if (cityDecor) {
      cityDecor.traverse((obj) => {
        const mesh = obj as THREE.Mesh;
        if (mesh.geometry) mesh.geometry.dispose();
        const mat = mesh.material;
        if (Array.isArray(mat)) mat.forEach((m) => m.dispose());
        else if (mat) mat.dispose();
      });
      root.remove(cityDecor);
    }
    if (tunnelGroup) disposeTunnelGroup(tunnelGroup);
  };

  const devHandles: VoxelWorldDevHandles = {
    hemi,
    sun,
    sunOffset,
    skyUniforms: {
      uZenith: skyMaterial.uniforms.uZenith as { value: THREE.Color },
      uHorizon: skyMaterial.uniforms.uHorizon as { value: THREE.Color },
      uLower: skyMaterial.uniforms.uLower as { value: THREE.Color },
    },
    roadRibbon,
  };

  return {
    root,
    sun,
    grid,
    chunks,
    debris,
    devHandles,
    prewarmAt,
    getSunLight,
    update,
    setWeather,
    setActiveCheckpoint: checkpointVisuals?.setActive ?? (() => {}),
    updateRacingLine: racingLine.update,
    setRacingLineConfig: racingLine.setConfig,
    setRacingLineMode: racingLine.setMode,
    setQualityProfile,
    rebuildProps,
    dispose,
  };
}
