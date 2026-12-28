import * as THREE from 'three';
import type { QualityProfile } from '../qualityProfile';
import { VISUAL_CONFIG } from '../visualConfig';

export function createVoxelSky(): THREE.Mesh {
  const sCfg = VISUAL_CONFIG.sky;
  const material = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: {
      uRain: { value: 0 },
      uZenith: { value: new THREE.Color().setRGB(...sCfg.zenithRgb, THREE.LinearSRGBColorSpace) },
      uHorizon: { value: new THREE.Color().setRGB(...sCfg.horizonRgb, THREE.LinearSRGBColorSpace) },
      uLower: { value: new THREE.Color().setRGB(...sCfg.lowerRgb, THREE.LinearSRGBColorSpace) },
    },
    vertexShader: `
      varying vec3 vWorldPosition;
      void main() {
        vec4 world = modelMatrix * vec4(position, 1.0);
        vWorldPosition = world.xyz;
        gl_Position = projectionMatrix * viewMatrix * world;
      }
    `,
    fragmentShader: `
      uniform float uRain;
      uniform vec3 uZenith;
      uniform vec3 uHorizon;
      uniform vec3 uLower;
      varying vec3 vWorldPosition;
      void main() {
        float h = normalize(vWorldPosition).y;
        vec3 col = h > 0.0
          ? mix(uHorizon, uZenith, smoothstep(0.0, 0.58, h))
          : mix(uHorizon, uLower, smoothstep(0.0, -0.25, h));
        vec3 stormy = vec3(0.47, 0.52, 0.58) * (0.8 + 0.25 * clamp(h, 0.0, 1.0));
        col = mix(col, stormy, uRain * 0.88);
        vec2 pixel = floor(gl_FragCoord.xy);
        float bayer = mod(pixel.x, 2.0) * 2.0 + mod(pixel.y, 2.0);
        col += (bayer / 4.0 - 0.375) * 0.012;
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  const sky = new THREE.Mesh(new THREE.SphereGeometry(sCfg.radius, 20, 14), material);
  sky.renderOrder = -10;
  sky.frustumCulled = false;
  return sky;
}

export interface CloudLayer {
  update: (time: number, focus: THREE.Vector3, reducedMotion: boolean, camera?: THREE.Camera) => void;
  setWeather: (rain: number) => void;
  dispose: () => void;
}

interface VoxelCloudCluster {
  baseX: number;
  y: number;
  z: number;
  speed: number;
  blocks: { dx: number; dy: number; dz: number; sx: number; sy: number; sz: number }[];
}

export function createCloudLayer(root: THREE.Group, profile: QualityProfile): CloudLayer {
  const cCfg = VISUAL_CONFIG.clouds;
  const cloudCount = profile.tier === 'mobile-low' ? cCfg.countMobile : cCfg.countDesktop;
  const clusters: VoxelCloudCluster[] = [];
  let totalBlocks = 0;

  // Clouds strictly high in the north sky, far behind the city buildings
  for (let i = 0; i < cloudCount; i += 1) {
    const x = -900 + ((i * 223) % 1800);
    const z = -540 - ((i * 197) % 420);
    const y = 78 + (i % 6) * 9;
    const speed = 0.45 + (i % 4) * 0.16;
    const scale = 1.0 + (i % 4) * 0.25;
    const blocks = [
      { dx: 0, dy: 0, dz: 0, sx: 26 * scale, sy: 5.5 * scale, sz: 14 * scale },
      { dx: -9 * scale, dy: 3.5 * scale, dz: 1.5 * scale, sx: 14 * scale, sy: 4.5 * scale, sz: 10 * scale },
      { dx: 8 * scale, dy: 3.0 * scale, dz: -1.0 * scale, sx: 15 * scale, sy: 4.0 * scale, sz: 11 * scale },
      { dx: -1 * scale, dy: 6.2 * scale, dz: 0.5 * scale, sx: 11 * scale, sy: 4.0 * scale, sz: 8 * scale },
      { dx: 15 * scale, dy: -0.8 * scale, dz: 2.0 * scale, sx: 9 * scale, sy: 3.2 * scale, sz: 8 * scale },
    ];
    totalBlocks += blocks.length;
    clusters.push({ baseX: x, y, z, speed, blocks });
  }

  const geo = new THREE.BoxGeometry(1, 1, 1);
  const mat = new THREE.MeshLambertMaterial({
    color: cCfg.dryColor,
    emissive: new THREE.Color('#dbeafe'),
    emissiveIntensity: 0.48,
    flatShading: true,
    fog: false,
  });
  const mesh = new THREE.InstancedMesh(geo, mat, totalBlocks);
  mesh.name = 'voxel-clouds';
  mesh.castShadow = false;
  mesh.receiveShadow = false;
  mesh.frustumCulled = false;

  const dummy = new THREE.Object3D();
  const dryCloud = new THREE.Color(cCfg.dryColor);
  const stormCloud = new THREE.Color(cCfg.stormColor);
  const shadeColor = new THREE.Color();

  let instanceIdx = 0;
  for (const cluster of clusters) {
    for (let b = 0; b < cluster.blocks.length; b += 1) {
      const blk = cluster.blocks[b];
      dummy.position.set(cluster.baseX + blk.dx, cluster.y + blk.dy, cluster.z + blk.dz);
      dummy.scale.set(blk.sx, blk.sy, blk.sz);
      dummy.updateMatrix();
      mesh.setMatrixAt(instanceIdx, dummy.matrix);
      const shade = b === 4 ? 0.92 : b === 0 ? 0.96 : 1.0;
      shadeColor.setRGB(shade, shade, Math.min(1, shade + 0.02));
      mesh.setColorAt(instanceIdx, shadeColor);
      instanceIdx += 1;
    }
  }
  mesh.instanceMatrix.needsUpdate = true;
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  root.add(mesh);

  const update = (time: number, _focus: THREE.Vector3, reducedMotion: boolean) => {
    if (reducedMotion) return;
    let idx = 0;
    for (const cluster of clusters) {
      const offsetX = ((cluster.baseX + 900 + time * cluster.speed) % 1800) - 900;
      for (const blk of cluster.blocks) {
        dummy.position.set(offsetX + blk.dx, cluster.y + blk.dy, cluster.z + blk.dz);
        dummy.scale.set(blk.sx, blk.sy, blk.sz);
        dummy.updateMatrix();
        mesh.setMatrixAt(idx, dummy.matrix);
        idx += 1;
      }
    }
    mesh.instanceMatrix.needsUpdate = true;
  };

  const setWeather = (rain: number) => {
    mat.color.copy(dryCloud).lerp(stormCloud, rain);
  };

  const dispose = () => {
    root.remove(mesh);
    geo.dispose();
    mat.dispose();
  };

  return { update, setWeather, dispose };
}
