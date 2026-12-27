import * as THREE from 'three';
import { hash2d, mulberry32 } from '../../utils';
import { VISUAL_CONFIG } from '../visualConfig';

export function finishRoadTexture(canvas: HTMLCanvasElement): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.NearestMipmapLinearFilter;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  // Clamped to the hardware maximum by three.js at upload time.
  tex.anisotropy = 16;
  return tex;
}

function hexToSrgb(hex: string): [number, number, number] {
  const clean = hex.startsWith('#') ? hex.slice(1) : hex;
  const n = parseInt(clean, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
/** Lateral wu offset -> texture px (ribbon spans -halfSpan..+halfSpan across textureWidth). */
export function roadPx(offWu: number): number {
  const half = VISUAL_CONFIG.road.ribbonHalfSpanWu;
  return Math.round(((offWu + half) / (half * 2)) * VISUAL_CONFIG.road.textureWidth);
}

/** Tileable smooth 2D value noise wrapping cleanly across [periodX, periodY]. */
function tileValueNoise(
  x: number,
  y: number,
  cellSize: number,
  periodCellsX: number,
  periodCellsY: number,
  seed: number,
): number {
  const fx = x / cellSize;
  const fy = y / cellSize;
  const x0 = Math.floor(fx);
  const y0 = Math.floor(fy);
  const tx = fx - x0;
  const ty = fy - y0;
  const sx = tx * tx * (3 - 2 * tx);
  const sy = ty * ty * (3 - 2 * ty);
  const ix0 = ((x0 % periodCellsX) + periodCellsX) % periodCellsX;
  const iy0 = ((y0 % periodCellsY) + periodCellsY) % periodCellsY;
  const ix1 = (ix0 + 1) % periodCellsX;
  const iy1 = (iy0 + 1) % periodCellsY;
  const v00 = hash2d(ix0, iy0, seed);
  const v10 = hash2d(ix1, iy0, seed);
  const v01 = hash2d(ix0, iy1, seed);
  const v11 = hash2d(ix1, iy1, seed);
  const nx0 = v00 + (v10 - v00) * sx;
  const nx1 = v01 + (v11 - v01) * sx;
  return nx0 + (nx1 - nx0) * sy;
}

/**
 * 256x256 pixel dirt road texture repeating every 128wu along the track:
 * - Soft multi-scale pixel patchiness (no 16wu weave repetition)
 * - Sparse gravel specks
 * - Four continuous thin textured tire treads with slight organic sway
 * - Stepped voxel-like jagged outer edges (`alpha = 0` outside) so the road
 *   blends directly into the grass voxels underneath via `alphaTest`.
 */
export function createDirtRoadTexture(): THREE.CanvasTexture {
  const W = VISUAL_CONFIG.road.textureWidth;
  const H = VISUAL_CONFIG.road.textureHeight;
  const halfSpan = VISUAL_CONFIG.road.ribbonHalfSpanWu;
  const cfg = VISUAL_CONFIG.road.dirt;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d')!;
  const img = ctx.createImageData(W, H);
  const data = img.data;
  const rng = mulberry32(cfg.seed);

  const baseRgb = hexToSrgb(cfg.base);
  const lightRgb = hexToSrgb(cfg.patchLight);
  const darkRgb = hexToSrgb(cfg.patchDark);
  const treadHiRgb = hexToSrgb(cfg.treadHighlight);
  const treadARgb = hexToSrgb(cfg.treadA);
  const treadBRgb = hexToSrgb(cfg.treadB);
  const edgeDarkRgb = hexToSrgb(cfg.edgeDark);
  const gravelLRgb = hexToSrgb(cfg.gravelLight);
  const gravelDRgb = hexToSrgb(cfg.gravelDark);

  const mixRgb = (
    a: readonly [number, number, number],
    b: readonly [number, number, number],
    t: number,
  ): [number, number, number] => [
    a[0] + (b[0] - a[0]) * t,
    a[1] + (b[1] - a[1]) * t,
    a[2] + (b[2] - a[2]) * t,
  ];

  // Precompute voxel-stepped jagged outer edge distance (in wu) for left (-1) and right (+1)
  // quantized every 4px (~2wu = 1 terrain voxel) and wrapping cleanly across H=256.
  const edgeBlocks = H >> 2;
  const leftEdgeWu = new Float32Array(edgeBlocks);
  const rightEdgeWu = new Float32Array(edgeBlocks);
  for (let b = 0; b < edgeBlocks; b += 1) {
    const phase = (b / edgeBlocks) * Math.PI * 2;
    const waveL = Math.sin(phase * 3 + 0.4) * 1.4 + Math.sin(phase * 7 - 1.1) * 0.9;
    const waveR = Math.sin(phase * 4 - 0.8) * 1.4 + Math.cos(phase * 6 + 0.5) * 0.9;
    const jitterL = (hash2d(b, 19, 301) - 0.5) * 4.2;
    const jitterR = (hash2d(b, 47, 307) - 0.5) * 4.2;
    // Always covers up to >=73.5wu (hiding shoulder edge) and juts out to ~79.5wu over grass
    leftEdgeWu[b] = Math.max(73.5, Math.min(79.6, 76.2 + waveL + jitterL));
    rightEdgeWu[b] = Math.max(73.5, Math.min(79.6, 76.2 + waveR + jitterR));
  }

  for (let y = 0; y < H; y += 1) {
    const phase = (y / H) * Math.PI * 2;
    const sway = Math.sin(phase * 2 + 0.5) * 1.1 + Math.sin(phase * 5 - 0.7) * 0.55;
    const blockY = y >> 2;
    const limL = leftEdgeWu[blockY];
    const limR = rightEdgeWu[blockY];

    for (let x = 0; x < W; x += 1) {
      const offWu = ((x + 0.5) / W) * (halfSpan * 2) - halfSpan;
      const idx = (y * W + x) * 4;

      // Stepped cutout outside the jagged dirt edge
      const limit = offWu < 0 ? limL : limR;
      const absOff = Math.abs(offWu);
      if (absOff > limit) {
        data[idx] = 0;
        data[idx + 1] = 0;
        data[idx + 2] = 0;
        data[idx + 3] = 0;
        continue;
      }

      // Soft multi-scale tileable patches (macro 16px + mid 6px + subtle 2px pixel grain)
      const macro = tileValueNoise(x, y, 16, W / 16, H / 16, 55);
      const mid = tileValueNoise(x, y, 8, W / 8, H / 8, 123);
      const patchMix = macro * 0.65 + mid * 0.35;
      let col: [number, number, number] =
        patchMix < 0.45
          ? mixRgb(darkRgb, baseRgb, patchMix / 0.45)
          : mixRgb(baseRgb, lightRgb, (patchMix - 0.45) / 0.55);

      // Subtle 2x2 pixel micro-variation
      const grain = (hash2d(x >> 1, y >> 1, 419) - 0.5) * 12 + (rng() - 0.5) * 5;
      col = [col[0] + grain, col[1] + grain * 0.85, col[2] + grain * 0.65];

      // Subtle darker earth border along the jagged outer 2wu rim
      if (limit - absOff < 1.8) {
        col = mixRgb(col, edgeDarkRgb, 0.42);
      }

      // Four continuous thin tire treads with chevron/lug texture and soft raised shoulders
      let inTread = false;
      for (let t = 0; t < cfg.treadCentersWu.length; t += 1) {
        const centerWu = cfg.treadCentersWu[t] + sway * (t % 2 === 0 ? 1 : 0.85);
        const dist = Math.abs(offWu - centerWu);
        if (dist <= cfg.treadHalfWidthWu) {
          inTread = true;
          // Continuous rut with periodic tire-lug pattern every 3px
          const lugPhase = (y + (t & 1) * 2) % 4;
          const isLug = lugPhase === 0 || (lugPhase === 1 && ((x + y) & 1) === 0);
          const treadCol = isLug ? treadBRgb : treadARgb;
          const strength = 0.68 - (dist / cfg.treadHalfWidthWu) * 0.22;
          col = mixRgb(col, treadCol, strength);
          break;
        }
        if (dist <= cfg.treadHalfWidthWu + 1.35) {
          // Thin slightly lighter kicked-dirt lip beside each rut
          col = mixRgb(col, treadHiRgb, 0.25);
        }
      }

      // Faint secondary drag-groove along road center so wide dirt feels driven
      const centerDist = Math.abs(offWu - sway * 0.6);
      if (!inTread && (Math.abs(centerDist - 5.5) < 0.7 || Math.abs(centerDist - 26) < 0.65)) {
        col = mixRgb(col, treadARgb, 0.16);
      }

      // Sparse pebbles/gravel (rarer inside active tire ruts)
      const g = hash2d(x, y, 777);
      const gravelThresh = inTread ? 0.996 : 0.989;
      if (g > gravelThresh + 0.004) {
        col = [gravelLRgb[0], gravelLRgb[1], gravelLRgb[2]];
      } else if (g > gravelThresh) {
        col = [gravelDRgb[0], gravelDRgb[1], gravelDRgb[2]];
      }

      data[idx] = Math.max(0, Math.min(255, Math.round(col[0])));
      data[idx + 1] = Math.max(0, Math.min(255, Math.round(col[1])));
      data[idx + 2] = Math.max(0, Math.min(255, Math.round(col[2])));
      data[idx + 3] = 255;
    }
  }

  ctx.putImageData(img, 0, 0);
  return finishRoadTexture(canvas);
}

/**
 * 256x256 pixel asphalt texture repeating every 128wu:
 * - Crisp white edge lines
 * - Crisp yellow dashed centerline (6 dashes per 128wu)
 * - Subtle multi-scale wear patches & faint lane sheen (no visible tiling)
 * - Clean straight edge cut at `asphaltHalfWidthWu` (`±74wu`)
 */
export function createAsphaltRoadTexture(): THREE.CanvasTexture {
  const W = VISUAL_CONFIG.road.textureWidth;
  const H = VISUAL_CONFIG.road.textureHeight;
  const halfSpan = VISUAL_CONFIG.road.ribbonHalfSpanWu;
  const asphaltHalf = VISUAL_CONFIG.road.asphaltHalfWidthWu;
  const cfg = VISUAL_CONFIG.road.asphalt;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d')!;
  const img = ctx.createImageData(W, H);
  const data = img.data;
  const rng = mulberry32(cfg.seed);

  const baseRgb = hexToSrgb(cfg.base);
  const shoulderRgb = hexToSrgb(cfg.shoulder);
  const edgeRgb = hexToSrgb(cfg.edge);
  const centerRgb = hexToSrgb(cfg.center);

  const dashPeriod = H / cfg.dashesPerTile;
  const dashFill = dashPeriod * 0.46;

  for (let y = 0; y < H; y += 1) {
    const inDash = (y % dashPeriod) < dashFill;
    for (let x = 0; x < W; x += 1) {
      const offWu = ((x + 0.5) / W) * (halfSpan * 2) - halfSpan;
      const absOff = Math.abs(offWu);
      const idx = (y * W + x) * 4;

      // Trim cleanly at asphaltHalfWidthWu (±74wu) so asphalt edges stay crisp and straight
      if (absOff > asphaltHalf) {
        data[idx] = 0;
        data[idx + 1] = 0;
        data[idx + 2] = 0;
        data[idx + 3] = 0;
        continue;
      }

      // Subtle multi-scale asphalt wear & faint dark tire tracks in each lane
      const stainMacro = tileValueNoise(x, y, 32, W / 32, H / 32, 811);
      const stainMid = tileValueNoise(x, y, 16, W / 16, H / 16, 823);
      const wearDelta = ((stainMacro * 0.6 + stainMid * 0.4) - 0.5) * 14;
      const fineGrain = (hash2d(x, y, 839) - 0.5) * 7 + (rng() - 0.5) * 4;
      const laneWear = Math.exp(-((absOff - 26) * (absOff - 26)) / 95) * -5.5;

      let col: [number, number, number];
      const onWhiteEdge = cfg.edgeRangesWu.some(([a, b]) => offWu >= a && offWu <= b);
      const onCenterDash = absOff <= cfg.centerHalfWidthWu && inDash;

      if (onWhiteEdge) {
        const paintWear = (stainMid - 0.5) * 8 + fineGrain * 0.4;
        col = [edgeRgb[0] + paintWear, edgeRgb[1] + paintWear, edgeRgb[2] + paintWear];
      } else if (onCenterDash) {
        const paintWear = (stainMid - 0.5) * 8 + fineGrain * 0.4;
        col = [centerRgb[0] + paintWear, centerRgb[1] + paintWear, centerRgb[2] + paintWear];
      } else {
        const src = absOff > 58 ? shoulderRgb : baseRgb;
        const delta = wearDelta + fineGrain + laneWear;
        col = [src[0] + delta, src[1] + delta, src[2] + delta * 1.05];
      }

      data[idx] = Math.max(0, Math.min(255, Math.round(col[0])));
      data[idx + 1] = Math.max(0, Math.min(255, Math.round(col[1])));
      data[idx + 2] = Math.max(0, Math.min(255, Math.round(col[2])));
      data[idx + 3] = 255;
    }
  }

  ctx.putImageData(img, 0, 0);
  return finishRoadTexture(canvas);
}

export function makeWaterfallStreakTexture(seedOffset: number): THREE.DataTexture {
  const w = 64;
  const h = 128;
  const data = new Uint8Array(w * h * 4);
  let s = 1234567 + seedOffset * 99991;
  const rand = (): number => {
    s = (s * 1103515245 + 12345) & 0x7fffffff;
    return s / 0x7fffffff;
  };
  for (let streak = 0; streak < 44; streak += 1) {
    const x0 = Math.floor(rand() * w);
    const width = 1 + Math.floor(rand() * 3);
    const alpha = 90 + Math.floor(rand() * 150);
    for (let y = 0; y < h; y += 1) {
      const fade = 1 - (y / h) * 0.55;
      for (let dx = 0; dx < width; dx += 1) {
        const x = (x0 + dx) % w;
        const idx = (y * w + x) * 4;
        data[idx] = 235;
        data[idx + 1] = 248;
        data[idx + 2] = 255;
        data[idx + 3] = Math.round(alpha * fade);
      }
    }
  }
  const tex = new THREE.DataTexture(data, w, h);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.needsUpdate = true;
  return tex;
}
