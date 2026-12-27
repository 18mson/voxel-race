import * as THREE from 'three';

export type ToneMappingName = 'Neutral' | 'ACESFilmic' | 'Reinhard' | 'Linear' | 'None';

export interface VisualTuneState {
  sunAzimuthDeg: number;
  sunElevationDeg: number;
  sunIntensity: number;
  sunColor: string;
  ambientIntensity: number;
  hemiIntensity: number;
  hemiSkyColor: string;
  hemiGroundColor: string;
  fogEnabled: boolean;
  fogColor: string;
  fogNear: number;
  fogFar: number;
  toneMapping: ToneMappingName;
  toneMappingExposure: number;
  skyZenith: string;
  skyHorizon: string;
  terrainTint: string;
  waterDeep: string;
  waterShallow: string;
  dirtRoadTint: string;
  asphaltRoadTint: string;
  fov: number;
  cameraHeight: number;
  cameraDistance: number;
}

export interface RenderStatsSnapshot {
  fps: number;
  calls: number;
  triangles: number;
  renderWidth: number;
  renderHeight: number;
}

export const TONE_MAPPING_MAP: Record<ToneMappingName, THREE.ToneMapping> = {
  Neutral: THREE.NeutralToneMapping,
  ACESFilmic: THREE.ACESFilmicToneMapping,
  Reinhard: THREE.ReinhardToneMapping,
  Linear: THREE.LinearToneMapping,
  None: THREE.NoToneMapping,
};

export function toneMappingToName(tm: THREE.ToneMapping): ToneMappingName {
  switch (tm) {
    case THREE.ACESFilmicToneMapping:
      return 'ACESFilmic';
    case THREE.ReinhardToneMapping:
      return 'Reinhard';
    case THREE.LinearToneMapping:
      return 'Linear';
    case THREE.NoToneMapping:
      return 'None';
    case THREE.NeutralToneMapping:
    default:
      return 'Neutral';
  }
}

export function offsetToSunAngles(offset: THREE.Vector3): { azimuthDeg: number; elevationDeg: number } {
  const horiz = Math.hypot(offset.x, offset.z);
  const azimuthDeg = (Math.atan2(offset.z, offset.x) * 180) / Math.PI;
  const elevationDeg = (Math.atan2(offset.y, Math.max(1e-4, horiz)) * 180) / Math.PI;
  return {
    azimuthDeg: Number(azimuthDeg.toFixed(1)),
    elevationDeg: Number(elevationDeg.toFixed(1)),
  };
}

export function sunAnglesToOffset(azimuthDeg: number, elevationDeg: number, radius = 114.67): THREE.Vector3 {
  const az = (azimuthDeg * Math.PI) / 180;
  const el = THREE.MathUtils.clamp(elevationDeg, 5, 88) * (Math.PI / 180);
  const cosEl = Math.cos(el);
  return new THREE.Vector3(
    Math.cos(az) * cosEl * radius,
    Math.sin(el) * radius,
    Math.sin(az) * cosEl * radius,
  );
}
