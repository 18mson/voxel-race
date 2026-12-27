import * as THREE from 'three';
import type { RacerState } from '../types';
import { ROAD_Y, WORLD_SCALE, toSceneX, toSceneZ } from './constants';
import { shortestAngle } from '../utils';
import { VISUAL_CONFIG } from './visualConfig';

// Oblique diorama framing: the camera stays high and south of the car with a
// fixed north-up orientation, pitched ~48 degrees toward the car so the
// terrain and the car's flank remain readable instead of flattening into a
// straight overhead minimap. The narrow FOV at longer range approximates the
// flattened isometric look of the reference diorama. This is the only
// gameplay camera.
export const TOP_DOWN_CAMERA_HEIGHT: number = VISUAL_CONFIG.camera.height;
export const TOP_DOWN_CAMERA_DISTANCE: number = VISUAL_CONFIG.camera.distance;
export const TOP_DOWN_CAMERA_FOV: number = VISUAL_CONFIG.camera.fov;
export const TOP_DOWN_FOLLOW_LAG: number = VISUAL_CONFIG.camera.followLag;

export class CameraRig {
  readonly camera: THREE.PerspectiveCamera;

  private currentCamPos = new THREE.Vector3();
  private currentCamTarget = new THREE.Vector3();
  private initialized = false;

  // Smoothed heading used for look-ahead so drifts and spin-outs don't whip
  // the view around.
  private camHeading = 0;

  private activeFov = TOP_DOWN_CAMERA_FOV;
  private baseFov = TOP_DOWN_CAMERA_FOV;
  private followHeight = TOP_DOWN_CAMERA_HEIGHT;
  private followDistance = TOP_DOWN_CAMERA_DISTANCE;

  // Shake & kicks
  private shake = 0;
  private fovKick = 0;
  private reducedMotion = false;
  /**
   * Optional terrain clamp: returns the minimum camera Y (scene units) at a
   * scene (x, z) given the car elevation hint in wu. Set by the renderer
   * from the voxel grid so the camera never sinks into slopes or underpass
   * decks.
   */
  private groundMinYAt: ((sceneX: number, sceneZ: number, hintWu: number) => number) | null = null;

  setGroundSampler(fn: ((sceneX: number, sceneZ: number, hintWu: number) => number) | null): void {
    this.groundMinYAt = fn;
  }

  constructor(aspect: number) {
    this.camera = new THREE.PerspectiveCamera(TOP_DOWN_CAMERA_FOV, aspect, 0.1, 1600);
  }

  setReducedMotion(reduced: boolean): void {
    this.reducedMotion = reduced;
  }

  triggerImpact(intensity: number): void {
    this.shake = Math.max(this.shake, Math.min(1.2, intensity));
  }

  reset(): void {
    this.initialized = false;
    this.shake = 0;
    this.fovKick = 0;
  }

  getTuning(): { fov: number; height: number; distance: number } {
    return {
      fov: this.baseFov,
      height: this.followHeight,
      distance: this.followDistance,
    };
  }

  setTuning(partial: Partial<{ fov: number; height: number; distance: number }>): void {
    if (partial.fov !== undefined && Number.isFinite(partial.fov)) {
      this.baseFov = THREE.MathUtils.clamp(partial.fov, 15, 90);
      this.activeFov = this.baseFov;
    }
    if (partial.height !== undefined && Number.isFinite(partial.height)) {
      this.followHeight = THREE.MathUtils.clamp(partial.height, 8, 220);
    }
    if (partial.distance !== undefined && Number.isFinite(partial.distance)) {
      this.followDistance = THREE.MathUtils.clamp(partial.distance, 8, 220);
    }
  }

  syncFromWorld(pos: THREE.Vector3, look: THREE.Vector3): void {
    this.currentCamPos.copy(pos);
    this.currentCamTarget.copy(look);
    this.initialized = true;
  }

  /**
   * Heading the top camera follows. Normally the car's nose; when the car is
   * sliding sideways it leans toward the direction of travel, so a drift
   * stays readable and a spin-out doesn't spin the whole screen.
   */
  private updateHeading(player: RacerState, dt: number): void {
    const speed = Math.hypot(player.vx, player.vy);
    let target = player.angle;
    if (speed > 28) {
      const travel = Math.atan2(player.vy, player.vx);
      const slip = shortestAngle(player.angle, travel);
      const t = THREE.MathUtils.clamp((Math.abs(slip) - 0.15) / 0.75, 0, 1);
      const weight = t * t * (3 - 2 * t) * 0.85;
      target = player.angle + slip * weight;
    }
    if (!this.initialized || dt <= 0) {
      this.camHeading = target;
      return;
    }
    // Framing should lead the car, not wait for it to turn first.
    const rate = 1 - Math.exp(-dt * 14);
    this.camHeading += shortestAngle(this.camHeading, target) * rate;
  }

  private carScenePos(player: RacerState): THREE.Vector3 {
    return new THREE.Vector3(
      toSceneX(player.x),
      ROAD_Y + (player.z ?? 0) * WORLD_SCALE,
      toSceneZ(player.y),
    );
  }

  private computeTopTarget(player: RacerState): { pos: THREE.Vector3; look: THREE.Vector3 } {
    const carPos = this.carScenePos(player);
    const speed = Math.hypot(player.vx, player.vy);
    const speedNorm = Math.min(1, speed / 210);

    // North-up fixed orientation with smooth speed/heading look-ahead. The
    // camera sits south (+Z scene) and above the car, looking back north and
    // down at roughly 48 degrees.
    const forwardHeading = new THREE.Vector3(Math.cos(this.camHeading), 0, Math.sin(this.camHeading));
    const lookAheadDist = THREE.MathUtils.lerp(8.0, 26.0, speedNorm);
    const lookAhead = forwardHeading.multiplyScalar(lookAheadDist);
    const pos = carPos.clone().add(new THREE.Vector3(0, this.followHeight, this.followDistance)).addScaledVector(lookAhead, 0.65);
    const look = carPos.clone().addScaledVector(lookAhead, 0.85);
    return { pos, look };
  }

  update(player: RacerState, dt: number, impact: number): void {
    const speed = Math.hypot(player.vx, player.vy);
    const nitroActive = player.nitroActive;

    // Nitro FOV kick.
    const targetFovKick = nitroActive ? 5.5 : 0;
    this.fovKick = THREE.MathUtils.lerp(this.fovKick, targetFovKick, Math.min(1, dt * 8));

    this.updateHeading(player, dt);

    const { pos: desiredPos, look: desiredLook } = this.computeTopTarget(player);
    this.activeFov = THREE.MathUtils.lerp(this.activeFov, this.baseFov, 1);

    // Follow tracking: snap on the first frame, then exponential smoothing
    // (frame-rate independent).
    if (!this.initialized || dt <= 0) {
      this.currentCamPos.copy(desiredPos);
      this.currentCamTarget.copy(desiredLook);
      this.initialized = true;
    } else {
      const alpha = 1 - Math.exp(-dt * TOP_DOWN_FOLLOW_LAG);
      this.currentCamPos.lerp(desiredPos, alpha);
      this.currentCamTarget.lerp(desiredLook, alpha * 0.94);
    }

    // Terrain/deck clamp: sample the ground along car -> camera and never
    // let the smoothed camera sink below it (+ margin).
    if (this.groundMinYAt) {
      const carPos = this.carScenePos(player);
      const hintWu = player.z ?? 0;
      let minY = -Infinity;
      for (const t of [0.3, 0.55, 0.8, 1]) {
        const sx = carPos.x + (this.currentCamPos.x - carPos.x) * t;
        const sz = carPos.z + (this.currentCamPos.z - carPos.z) * t;
        const gy = this.groundMinYAt(sx, sz, hintWu);
        if (gy > minY) minY = gy;
      }
      if (minY > -Infinity && this.currentCamPos.y < minY + 0.9) {
        this.currentCamPos.y = minY + 0.9;
      }
    }

    // Camera shake on impacts.
    this.triggerImpact(impact > 0.2 ? impact : 0);
    this.shake = Math.max(0, this.shake - dt * 3.5);

    let shakeX = 0;
    let shakeY = 0;
    if (!this.reducedMotion) {
      const t = performance.now() * 0.06;
      if (this.shake > 0) {
        const amt = this.shake * 0.35;
        shakeX += Math.sin(t * 1.3) * amt;
        shakeY += Math.cos(t * 1.5) * amt;
      }
    }

    this.camera.position.set(
      this.currentCamPos.x + shakeX,
      this.currentCamPos.y + shakeY,
      this.currentCamPos.z,
    );
    this.camera.up.set(0, 1, 0);
    this.camera.lookAt(this.currentCamTarget);

    const speedRatio = Math.min(1.2, speed / 240);
    const speedFov = THREE.MathUtils.lerp(0, 6.0, Math.max(0, speedRatio - 0.25));
    const narrowBoost = this.camera.aspect < 1.35 ? Math.min(18, (1.35 - this.camera.aspect) * 26) : 0;
    this.camera.fov = this.activeFov + this.fovKick + speedFov + narrowBoost;
    this.camera.updateProjectionMatrix();
  }
}
