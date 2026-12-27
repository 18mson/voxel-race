import * as THREE from 'three';
import type { ArcadeFxEvent, ArcadeFxKind, RacerState } from '../types';
import { ROAD_Y, WORLD_SCALE, toSceneX, toSceneZ } from './constants';

interface EffekseerHandle {
  exists: boolean;
  stop: () => void;
  setLocation: (x: number, y: number, z: number) => void;
  setRotation: (x: number, y: number, z: number) => void;
  setScale: (x: number, y: number, z: number) => void;
}

interface EffekseerEffect {
  isLoaded?: boolean;
}

interface EffekseerContext {
  init: (gl: WebGLRenderingContext | WebGL2RenderingContext) => void;
  setRestorationOfStatesFlag: (flag: boolean) => void;
  loadEffect: (
    url: string,
    scale?: number,
    onLoad?: () => void,
    onError?: (msg: string, path: string) => void,
  ) => EffekseerEffect;
  releaseEffect: (effect: EffekseerEffect) => void;
  play: (effect: EffekseerEffect, x?: number, y?: number, z?: number) => EffekseerHandle | null;
  update: (deltaFrames: number) => void;
  setProjectionMatrix: (elements: ArrayLike<number>) => void;
  setCameraMatrix: (elements: ArrayLike<number>) => void;
  draw: () => void;
  stopAll: () => void;
  destory?: () => void;
  destroy?: () => void;
}

interface EffekseerGlobal {
  initRuntime: (wasmUrl: string, onLoad?: () => void, onError?: (err: unknown) => void) => void;
  createContext: () => EffekseerContext;
  releaseContext?: (context: EffekseerContext) => void;
}

declare global {
  interface Window {
    effekseer?: EffekseerGlobal;
  }
}

export const EFFEKSEER_BASE_URL = '/fx/effekseer';
export const EFFEKSEER_SCRIPT_URL = `${EFFEKSEER_BASE_URL}/effekseer.min.js`;
export const EFFEKSEER_WASM_URL = `${EFFEKSEER_BASE_URL}/effekseer.wasm`;

const EFFECT_SCALES: Record<ArcadeFxKind, number> = {
  pickup: 0.75,
  shunt_fire: 0.9,
  explosion: 1.15,
  shield: 0.85,
  shield_block: 0.85,
  barge: 1.25,
  nitro: 0.75,
  mine_drop: 0.8,
  repair: 0.9,
  wreck: 1.25,
};

const ALL_FX_KINDS: readonly ArcadeFxKind[] = [
  'pickup',
  'shunt_fire',
  'explosion',
  'shield',
  'shield_block',
  'barge',
  'nitro',
  'mine_drop',
  'repair',
  'wreck',
];

let scriptLoadPromise: Promise<boolean> | null = null;
let runtimeInitPromise: Promise<boolean> | null = null;

function loadEffekseerScript(): Promise<boolean> {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return Promise.resolve(false);
  }
  if (window.effekseer) return Promise.resolve(true);
  if (scriptLoadPromise) return scriptLoadPromise;

  scriptLoadPromise = new Promise<boolean>((resolve) => {
    const existing = document.querySelector<HTMLScriptElement>(`script[src="${EFFEKSEER_SCRIPT_URL}"]`);
    if (existing) {
      existing.addEventListener('load', () => resolve(Boolean(window.effekseer)), { once: true });
      existing.addEventListener('error', () => resolve(false), { once: true });
      return;
    }
    const script = document.createElement('script');
    script.src = EFFEKSEER_SCRIPT_URL;
    script.async = true;
    script.onload = () => resolve(Boolean(window.effekseer));
    script.onerror = () => resolve(false);
    document.head.appendChild(script);
  });
  return scriptLoadPromise;
}

async function fetchManifestOverrides(): Promise<Partial<Record<ArcadeFxKind, string>>> {
  try {
    const res = await fetch(`${EFFEKSEER_BASE_URL}/effects/manifest.json`);
    if (!res.ok) return {};
    return (await res.json()) as Partial<Record<ArcadeFxKind, string>>;
  } catch {
    return {};
  }
}

function ensureEffekseerRuntime(): Promise<boolean> {
  if (runtimeInitPromise) return runtimeInitPromise;
  runtimeInitPromise = (async () => {
    const ok = await loadEffekseerScript();
    if (!ok || !window.effekseer) return false;

    return new Promise<boolean>((resolve) => {
      const efk = window.effekseer!;
      efk.initRuntime(
        EFFEKSEER_WASM_URL,
        () => resolve(true),
        () => resolve(false),
      );
    });
  })();
  return runtimeInitPromise;
}

/**
 * Optional EffekseerForWebGL layer sharing Three.js's WebGL context.
 * Automatically falls back to `SpriteSheetFxPool` when disabled (`mobile-low` / `?noefk`),
 * when runtime assets (`effekseer.min.js` / `effekseer.wasm`) are absent,
 * or when an individual `.efkefc` file is not yet provided.
 */
export class EffekseerFxManager {
  private context: EffekseerContext | null = null;
  private effects = new Map<ArcadeFxKind, EffekseerEffect>();
  private loadedKinds = new Set<ArcadeFxKind>();
  private activeHandles: EffekseerHandle[] = [];
  private shieldHandles = new Map<string, EffekseerHandle>();
  private nitroHandles = new Map<string, EffekseerHandle>();
  private enabled = false;
  private ready = false;
  private disposed = false;
  private maxActive = 24;

  get isReady(): boolean {
    return this.ready && this.enabled && this.context !== null;
  }

  hasEffect(kind: ArcadeFxKind): boolean {
    return this.isReady && this.loadedKinds.has(kind);
  }

  async init(
    gl: WebGLRenderingContext | WebGL2RenderingContext,
    options: { enabled: boolean; maxActive?: number },
  ): Promise<boolean> {
    this.enabled = options.enabled;
    this.maxActive = options.maxActive ?? 24;
    if (!this.enabled || this.disposed) return false;

    // Only initialize the WASM runtime when at least one effect is registered in manifest.json.
    // This avoids eager sample .efk WASM overhead and exceptions on startup.
    const overrides = await fetchManifestOverrides();
    if (this.disposed) return false;
    const hasConfiguredEffects = ALL_FX_KINDS.some((kind) => Boolean(overrides[kind]));
    if (!hasConfiguredEffects) return false;

    const ready = await ensureEffekseerRuntime();
    if (!ready || !window.effekseer || this.disposed) return false;

    try {
      const ctx = window.effekseer.createContext();
      ctx.init(gl);
      ctx.setRestorationOfStatesFlag(false);
      this.context = ctx;
      this.ready = true;
      this.loadManifestEffects(overrides);
      return true;
    } catch {
      this.ready = false;
      this.context = null;
      return false;
    }
  }

  private loadManifestEffects(overrides: Partial<Record<ArcadeFxKind, string>>): void {
    const ctx = this.context;
    if (!ctx || this.disposed) return;

    const byUrl = new Map<string, EffekseerEffect>();
    for (const kind of ALL_FX_KINDS) {
      if (this.disposed || !this.context) return;
      const entry = overrides[kind];
      if (!entry) continue;
      const targetUrl = `${EFFEKSEER_BASE_URL}/effects/${entry}`;

      const existing = byUrl.get(targetUrl);
      if (existing) {
        this.effects.set(kind, existing);
        this.loadedKinds.add(kind);
        continue;
      }

      const scale = EFFECT_SCALES[kind];
      try {
        const effect = ctx.loadEffect(
          targetUrl,
          scale,
          () => {
            if (!this.disposed) {
              this.loadedKinds.add(kind);
            }
          },
          () => {
            this.loadedKinds.delete(kind);
          },
        );
        byUrl.set(targetUrl, effect);
        this.effects.set(kind, effect);
      } catch {
        this.loadedKinds.delete(kind);
      }
    }
  }

  /**
   * Spawns a one-shot Effekseer effect.
   * Returns `true` if Effekseer played the effect, or `false` if caller should fall back to `SpriteSheetFxPool`.
   */
  spawn(event: ArcadeFxEvent, groundZ = 0, angle = 0): boolean {
    if (!this.hasEffect(event.kind)) return false;
    const ctx = this.context;
    const effect = this.effects.get(event.kind);
    if (!ctx || !effect) return false;

    this.pruneHandles();
    if (this.activeHandles.length >= this.maxActive) {
      const oldest = this.activeHandles.shift();
      oldest?.stop();
    }

    const sx = toSceneX(event.x);
    const sy = ROAD_Y + groundZ * WORLD_SCALE + 0.35;
    const sz = toSceneZ(event.y);
    const handle = ctx.play(effect, sx, sy, sz);
    if (!handle) return false;

    handle.setLocation(sx, sy, sz);
    if (angle !== 0) {
      handle.setRotation(0, -angle, 0);
    }
    this.activeHandles.push(handle);
    return true;
  }

  syncLoopingEffects(
    racers: readonly RacerState[],
    getGroundZ: (x: number, y: number, hint?: number) => number,
  ): void {
    if (!this.isReady || !this.context) return;

    const liveIds = new Set<string>();
    for (const r of racers) {
      liveIds.add(r.id);
      const gz = getGroundZ(r.x, r.y, r.z);
      const sx = toSceneX(r.x);
      const sy = ROAD_Y + gz * WORLD_SCALE + 0.85;
      const sz = toSceneZ(r.y);

      // Shield looping aura
      const wantShield = (r.shieldTimer ?? 0) > 0 && this.loadedKinds.has('shield');
      this.syncSingleLoop(this.shieldHandles, r.id, 'shield', wantShield, sx, sy, sz, -r.angle);

      // Nitro looping jet flame behind car
      const wantNitro = (r.nitroActive || (r.arcadeBoostTimer ?? 0) > 0) && this.loadedKinds.has('nitro');
      const nx = toSceneX(r.x - Math.cos(r.angle) * 14);
      const nz = toSceneZ(r.y - Math.sin(r.angle) * 14);
      this.syncSingleLoop(this.nitroHandles, r.id, 'nitro', wantNitro, nx, sy - 0.35, nz, -r.angle);
    }

    this.stopMissingHandles(this.shieldHandles, liveIds);
    this.stopMissingHandles(this.nitroHandles, liveIds);
  }

  private syncSingleLoop(
    map: Map<string, EffekseerHandle>,
    racerId: string,
    kind: ArcadeFxKind,
    active: boolean,
    sx: number,
    sy: number,
    sz: number,
    rotY: number,
  ): void {
    const existing = map.get(racerId);
    if (!active) {
      if (existing) {
        existing.stop();
        map.delete(racerId);
      }
      return;
    }
    if (existing && existing.exists) {
      existing.setLocation(sx, sy, sz);
      existing.setRotation(0, rotY, 0);
      return;
    }
    const effect = this.effects.get(kind);
    if (!this.context || !effect) return;
    const handle = this.context.play(effect, sx, sy, sz);
    if (handle) {
      handle.setRotation(0, rotY, 0);
      map.set(racerId, handle);
    }
  }

  private stopMissingHandles(map: Map<string, EffekseerHandle>, liveIds: Set<string>): void {
    for (const [id, handle] of map) {
      if (!liveIds.has(id) || !handle.exists) {
        handle.stop();
        map.delete(id);
      }
    }
  }

  private pruneHandles(): void {
    if (this.activeHandles.length === 0) return;
    this.activeHandles = this.activeHandles.filter((h) => h.exists);
  }

  update(dt: number, paused: boolean): void {
    if (!this.isReady || !this.context) return;
    try {
      const clampedDt = paused ? 0 : Math.min(Math.max(dt, 0), 0.05);
      this.context.update(clampedDt * 60);
      this.pruneHandles();
    } catch {
      this.ready = false;
    }
  }

  draw(camera: THREE.Camera, renderer: THREE.WebGLRenderer): void {
    if (!this.isReady || !this.context) return;
    try {
      this.context.setProjectionMatrix(camera.projectionMatrix.elements);
      this.context.setCameraMatrix(camera.matrixWorldInverse.elements);
      this.context.draw();
    } catch {
      this.ready = false;
    } finally {
      renderer.resetState();
    }
  }

  clear(): void {
    if (!this.context) return;
    this.context.stopAll();
    this.activeHandles = [];
    this.shieldHandles.clear();
    this.nitroHandles.clear();
  }

  dispose(): void {
    this.disposed = true;
    this.ready = false;
    this.loadedKinds.clear();
    if (this.context) {
      this.context.stopAll();
      for (const effect of this.effects.values()) {
        this.context.releaseEffect(effect);
      }
      this.effects.clear();
      if (window.effekseer?.releaseContext) {
        window.effekseer.releaseContext(this.context);
      } else {
        this.context.destroy?.();
        this.context.destory?.();
      }
      this.context = null;
    }
    this.activeHandles = [];
    this.shieldHandles.clear();
    this.nitroHandles.clear();
  }
}
