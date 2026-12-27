import * as THREE from 'three';
import type { QualityProfile } from '../qualityProfile';
import { createCloudTexture } from '../textures';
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
        vec3 zenith = uZenith;
        vec3 horizon = uHorizon;
        vec3 lower = uLower;
        vec3 col = h > 0.0
          ? mix(horizon, zenith, smoothstep(0.0, 0.58, h))
          : mix(horizon, lower, smoothstep(0.0, -0.25, h));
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
  readonly sprites: THREE.Sprite[];
  update: (time: number, focus: THREE.Vector3, reducedMotion: boolean, camera?: THREE.Camera) => void;
  setWeather: (rain: number) => void;
  dispose: () => void;
}

export function createCloudLayer(root: THREE.Group, profile: QualityProfile): CloudLayer {
  const cCfg = VISUAL_CONFIG.clouds;
  const cloudTexture = createCloudTexture(cCfg.textureSeed);
  const sprites: THREE.Sprite[] = [];
  const cloudCount = profile.tier === 'mobile-low' ? cCfg.countMobile : cCfg.countDesktop;
  for (let i = 0; i < cloudCount; i += 1) {
    const material = new THREE.SpriteMaterial({
      map: cloudTexture,
      transparent: true,
      opacity: cCfg.baseOpacity,
      depthWrite: false,
    });
    const cloud = new THREE.Sprite(material);
    const x = -650 + ((i * 197) % 1300);
    const z = -500 + ((i * 271) % 1000);
    const y = cCfg.yMin + (i % 7) * cCfg.yStep;
    cloud.position.set(x, y, z);
    cloud.scale.set(42 + (i % 5) * 11, 15 + (i % 4) * 5, 1);
    cloud.userData.baseX = x;
    cloud.userData.speed = 0.35 + (i % 4) * 0.14;
    cloud.userData.baseOpacity = cCfg.baseOpacity;
    sprites.push(cloud);
    root.add(cloud);
  }

  const dryCloud = new THREE.Color(cCfg.dryColor);
  const stormCloud = new THREE.Color(cCfg.stormColor);
  const tint = new THREE.Color();
  const cloudRay = new THREE.Vector3();
  const cloudTo = new THREE.Vector3();

  const update = (time: number, focus: THREE.Vector3, reducedMotion: boolean, camera?: THREE.Camera) => {
    if (!reducedMotion) {
      for (const cloud of sprites) {
        const baseX = cloud.userData.baseX as number;
        const speed = cloud.userData.speed as number;
        cloud.position.x = baseX + ((time * speed) % 1200);
      }
    }
    if (camera) {
      cloudRay.copy(focus).sub(camera.position);
      const rayLen = cloudRay.length();
      if (rayLen > 1e-4) {
        cloudRay.divideScalar(rayLen);
        for (const cloud of sprites) {
          cloudTo.copy(cloud.position).sub(camera.position);
          const dist = cloudTo.length();
          const proj = cloudTo.dot(cloudRay);
          let fade = 1;
          const nearFull = cloud.scale.x * 1.5;
          const nearGone = cloud.scale.x * 3.4;
          fade = Math.min(fade, Math.max(0, Math.min(1, (dist - nearFull) / (nearGone - nearFull))));
          if (proj > 0 && proj < 320) {
            const perp = Math.sqrt(Math.max(0, dist * dist - proj * proj));
            fade = Math.min(fade, Math.max(0, Math.min(1, (perp - 16) / 30)));
          }
          const material = cloud.material as THREE.SpriteMaterial;
          material.opacity = ((cloud.userData.baseOpacity as number) ?? cCfg.baseOpacity) * fade;
        }
      }
    }
  };

  const setWeather = (rain: number) => {
    tint.copy(dryCloud).lerp(stormCloud, rain);
    for (const cloud of sprites) {
      const material = cloud.material as THREE.SpriteMaterial;
      material.color.copy(tint);
      cloud.userData.baseOpacity = cCfg.baseOpacity + 0.15 * rain;
      material.opacity = cloud.userData.baseOpacity;
    }
  };

  const dispose = () => {
    for (const cloud of sprites) {
      (cloud.material as THREE.SpriteMaterial).dispose();
    }
    cloudTexture.dispose();
  };

  return { sprites, update, setWeather, dispose };
}
