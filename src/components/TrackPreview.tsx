'use client';

import { useEffect, useRef } from 'react';
import type { Track } from '../game/types';

export default function TrackPreview({
  track,
  className = '',
  glow = false,
}: {
  track: Track;
  className?: string;
  glow?: boolean;
}) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const width = 176;
    const height = 104;
    canvas.width = width;
    canvas.height = height;
    ctx.imageSmoothingEnabled = false;
    ctx.clearRect(0, 0, width, height);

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
    const padding = glow ? 14 : 12;
    const scale = Math.min((width - padding * 2) / (maxX - minX), (height - padding * 2) / (maxY - minY));
    const offsetX = (width - (maxX - minX) * scale) / 2;
    const offsetY = (height - (maxY - minY) * scale) / 2;
    const project = (x: number, y: number) =>
      [offsetX + (x - minX) * scale, offsetY + (y - minY) * scale] as const;

    if (glow) {
      const trace = () => {
        ctx.beginPath();
        for (let i = 0; i < track.samples.length; i += 4) {
          const sample = track.samples[i];
          const [x, y] = project(sample.x, sample.y);
          if (i === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        if (!track.sprint) ctx.closePath();
      };
      ctx.save();
      ctx.lineJoin = 'miter';
      ctx.lineCap = 'square';
      ctx.strokeStyle = 'rgba(110, 226, 255, 0.55)';
      ctx.lineWidth = 7;
      ctx.shadowColor = '#6ee2ff';
      ctx.shadowBlur = 10;
      trace();
      ctx.stroke();

      ctx.strokeStyle = '#f8fcff';
      ctx.lineWidth = 3.2;
      ctx.shadowBlur = 3;
      trace();
      ctx.stroke();
      ctx.restore();

      const startPoint = track.sprint ? { x: track.startPoint.x, y: track.startPoint.y } : track.samples[0];
      const [sx, sy] = project(startPoint.x, startPoint.y);
      ctx.fillStyle = '#56b427';
      ctx.fillRect(Math.round(sx) - 3, Math.round(sy) - 3, 6, 6);
      ctx.fillStyle = '#f5ebd2';
      ctx.fillRect(Math.round(sx) - 1, Math.round(sy) - 1, 2, 2);
      return;
    }

    ctx.strokeStyle = '#f5ebd2';
    ctx.lineWidth = 1;
    ctx.globalAlpha = 0.55;
    ctx.beginPath();
    for (let i = 0; i < track.samples.length; i += 5) {
      const sample = track.samples[i];
      const [x, y] = project(sample.x, sample.y);
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    if (track.sprint) {
      const end = track.samples[track.samples.length - 1];
      const [ex, ey] = project(end.x, end.y);
      ctx.lineTo(ex, ey);
    }
    if (!track.sprint) ctx.closePath();
    ctx.stroke();
    ctx.globalAlpha = 1;

    const startPoint = track.sprint ? { x: track.startPoint.x, y: track.startPoint.y } : track.samples[0];
    const [sx, sy] = project(startPoint.x, startPoint.y);
    ctx.fillStyle = '#ff8f3d';
    ctx.fillRect(Math.round(sx) - 2, Math.round(sy) - 2, 4, 4);
    ctx.fillStyle = '#f5ebd2';
    ctx.fillRect(Math.round(sx), Math.round(sy), 1, 1);
  }, [track, glow]);

  return <canvas ref={ref} className={`track-preview ${className}`} aria-hidden="true" />;
}
