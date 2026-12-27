'use client';

import { useEffect, useRef } from 'react';
import type { RaceSnapshot, Track } from '../game/types';

export default function TrackMinimap({
  snapshot,
  track,
  flat = false,
}: {
  snapshot: RaceSnapshot | null;
  track: Track;
  flat?: boolean;
}) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const width = canvas.width;
    const height = canvas.height;
    ctx.clearRect(0, 0, width, height);
    ctx.imageSmoothingEnabled = false;

    if (flat) {
      let minX = Infinity;
      let maxX = -Infinity;
      let minY = Infinity;
      let maxY = -Infinity;
      for (const sample of track.samples) {
        minX = Math.min(minX, sample.x);
        maxX = Math.max(maxX, sample.x);
        minY = Math.min(minY, sample.y);
        maxY = Math.max(maxY, sample.y);
      }
      const pad = 16;
      const spanX = Math.max(1, maxX - minX);
      const spanY = Math.max(1, maxY - minY);
      const scale = Math.min((width - pad * 2) / spanX, (height - pad * 2) / spanY);
      const ox = (width - spanX * scale) * 0.5;
      const oy = (height - spanY * scale) * 0.5;
      const proj = (x: number, y: number) => [ox + (x - minX) * scale, oy + (y - minY) * scale] as const;

      const traceTrack = () => {
        ctx.beginPath();
        for (let i = 0; i < track.samples.length; i += 3) {
          const s = track.samples[i];
          const [x, y] = proj(s.x, s.y);
          if (i === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        if (!track.sprint) ctx.closePath();
      };

      // Dark outer casing for crisp readability without a panel background
      ctx.lineJoin = 'round';
      ctx.lineCap = 'round';
      ctx.strokeStyle = 'rgba(20, 30, 42, 0.85)';
      ctx.lineWidth = 10;
      traceTrack();
      ctx.stroke();

      // Thick grey-white track path
      ctx.strokeStyle = '#dde6ef';
      ctx.lineWidth = 5.5;
      traceTrack();
      ctx.stroke();

      // Start / finish checkered marker
      const finishPt = track.sprint ? track.samples[track.samples.length - 1] : track.startPoint;
      const [fx, fy] = proj(finishPt.x, finishPt.y);
      ctx.fillStyle = '#1b2836';
      ctx.fillRect(Math.round(fx) - 5, Math.round(fy) - 5, 10, 10);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(Math.round(fx) - 4, Math.round(fy) - 4, 4, 4);
      ctx.fillRect(Math.round(fx), Math.round(fy), 4, 4);
      ctx.fillStyle = '#56b427';
      ctx.fillRect(Math.round(fx) - 4, Math.round(fy), 4, 4);
      ctx.fillRect(Math.round(fx), Math.round(fy) - 4, 4, 4);

      // Rival colored dots
      if (snapshot) {
        const rivalColors = ['#f59e0b', '#38bdf8', '#f87171', '#a78bfa', '#34d399', '#fb7185', '#facc15'];
        let rIdx = 0;
        for (const r of snapshot.racers) {
          if (r.isPlayer) continue;
          const [rx, ry] = proj(r.x, r.y);
          ctx.fillStyle = '#15202b';
          ctx.beginPath();
          ctx.arc(rx, ry, 5, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = rivalColors[rIdx % rivalColors.length];
          rIdx += 1;
          ctx.beginPath();
          ctx.arc(rx, ry, 3.6, 0, Math.PI * 2);
          ctx.fill();
        }

        // Player white directional arrow
        const player = snapshot.racers.find((r) => r.isPlayer);
        const px = snapshot.playerX ?? player?.x ?? track.startPoint.x;
        const py = snapshot.playerY ?? player?.y ?? track.startPoint.y;
        const pAngle = snapshot.playerAngle ?? 0;
        const [sx, sy] = proj(px, py);
        ctx.save();
        ctx.translate(sx, sy);
        ctx.rotate(pAngle + Math.PI / 2);
        ctx.fillStyle = '#15202b';
        ctx.beginPath();
        ctx.moveTo(0, -8.5);
        ctx.lineTo(6.5, 6.5);
        ctx.lineTo(0, 3);
        ctx.lineTo(-6.5, 6.5);
        ctx.closePath();
        ctx.fill();

        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.moveTo(0, -6.5);
        ctx.lineTo(4.8, 4.8);
        ctx.lineTo(0, 2);
        ctx.lineTo(-4.8, 4.8);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }
      return;
    }

    // Legacy circular radar fallback
    const cx = width / 2;
    const cy = height / 2;
    const radarRadius = Math.min(width, height) / 2 - 4;
    const playerRacer = snapshot?.racers.find((r) => r.isPlayer);
    const px = snapshot?.playerX ?? playerRacer?.x ?? track.startPoint.x;
    const py = snapshot?.playerY ?? playerRacer?.y ?? track.startPoint.y;
    const pAngle = snapshot?.playerAngle ?? 0;
    const rot = -pAngle - Math.PI / 2;
    const cosR = Math.cos(rot);
    const sinR = Math.sin(rot);
    const scale = radarRadius / 340;
    const mapCx = px + Math.cos(pAngle) * 75;
    const mapCy = py + Math.sin(pAngle) * 75;
    const toRadar = (wx: number, wy: number) => {
      const dx = wx - mapCx;
      const dy = wy - mapCy;
      return [cx + (dx * cosR - dy * sinR) * scale, cy + (dx * sinR + dy * cosR) * scale] as const;
    };

    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, radarRadius, 0, Math.PI * 2);
    ctx.clip();
    ctx.fillStyle = 'rgba(10, 20, 29, 0.42)';
    ctx.fillRect(0, 0, width, height);
    ctx.strokeStyle = '#dde6ef';
    ctx.lineWidth = Math.max(8, track.width * scale);
    ctx.beginPath();
    for (let i = 0; i < track.samples.length; i += 3) {
      const [x, y] = toRadar(track.samples[i].x, track.samples[i].y);
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    if (!track.sprint) ctx.closePath();
    ctx.stroke();
    ctx.restore();
  }, [snapshot, track, flat]);

  return (
    <canvas
      ref={ref}
      width={flat ? 210 : 180}
      height={flat ? 170 : 180}
      className={flat ? 'hud-px-minimap-canvas' : 'track-minimap-canvas'}
      aria-label="Minimap lintasan"
    />
  );
}
