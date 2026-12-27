'use client';

import Image from 'next/image';
import { useEffect, useRef } from 'react';
import { POWERUPS } from '../../game/data/powerups';
import type { PowerUpId, RaceSnapshot, Track } from '../../game/types';
import { formatTime } from '../../game/utils';
import PixelPanel from '../PixelPanel';
import TrackMinimap from '../TrackMinimap';
import CountdownSprite from './CountdownSprite';

const SPEED_SEGMENTS = 12;
const NITRO_SEGMENTS = 10;

function PixelPauseIcon() {
  return (
    <svg className="hud-px-btn-icon" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="M10 20H4V4h6v16Zm8-16v16h-6V4h6Zm-4 2v12h2V6h-2ZM6 18h2V6H6v12Z" />
    </svg>
  );
}

function PixelCameraIcon() {
  return (
    <svg className="hud-px-btn-icon" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="M4 5h4v2H4zm4-2h8v2H8zm8 2h4v2h-4zM2 7h2v12H2zm2 12h16v2H4zM20 7h2v12h-2zM10 8h4v2h-4zm0 6h4v2h-4zm-2-4h2v4H8zm6 0h2v4h-2z" />
    </svg>
  );
}

function PixelReloadIcon() {
  return (
    <svg className="hud-px-btn-icon" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="M16 4h2v6h-2zm-2-2h2v2h-2zm0 2h2v8h-2zM4 8H2v5h2z" />
      <path d="M4 6h16v2H4zm4 14H6v-6h2zm2 2H8v-2h2zm0-2H8v-8h2zm10-4h2v-5h-2z" />
      <path d="M20 18H4v-2h16z" />
    </svg>
  );
}

function PowerUpPixelIcon({ id }: { id: PowerUpId }) {
  if (id === 'nitro') {
    return <Image src="/ui/hud/lightning.png" width={96} height={96} alt="" className="hud-px-pu-img" />;
  }
  if (id === 'shunt') {
    return <Image src="/ui/hud/rocket.png" width={96} height={96} alt="" className="hud-px-pu-img" />;
  }
  if (id === 'shield') {
    return <Image src="/ui/hud/shield.png" width={96} height={96} alt="" className="hud-px-pu-img" />;
  }
  if (id === 'barge') {
    return (
      <svg className="hud-px-pu-svg" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
        <path d="M1 1h14v2H1zM1 13h14v2H1zM1 3h2v10H1zM13 3h2v10h-2zM5 5h6v6H5z" color="#e879f9" />
      </svg>
    );
  }
  if (id === 'mine') {
    return (
      <svg className="hud-px-pu-svg" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
        <path d="M7 1h2v3H7zM7 12h2v3H7zM1 7h3v2H1zM12 7h3v2h-3zM4 4h8v8H4z" color="#f87171" />
        <rect x="6" y="6" width="4" height="4" fill="#fef08a" />
      </svg>
    );
  }
  return (
    <svg className="hud-px-pu-svg" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
      <path d="M6 2h4v4h4v4h-4v4H6v-4H2V6h4V2z" color="#4ade80" />
    </svg>
  );
}

function segmentColor(index: number): string {
  if (index < 6) return '#86df4f';
  if (index < 9) return '#f6e94f';
  return '#f84c44';
}

export default function RaceHud({
  snapshot,
  track,
  onPause,
  onResetCar,
  onToggleFullscreen,
  showHint,
  isOnline,
  pingMs,
}: {
  snapshot: RaceSnapshot | null;
  track: Track;
  onPause: () => void;
  onResetCar?: () => void;
  onToggleFullscreen?: () => void;
  showHint: boolean;
  isOnline?: boolean;
  pingMs?: number | null;
}) {
  // High-frequency values updated directly via refs (zero extra React re-renders per frame)
  const timerValueRef = useRef<HTMLSpanElement>(null);
  const speedValueRef = useRef<HTMLSpanElement>(null);
  const gearValueRef = useRef<HTMLSpanElement>(null);
  const nitroSegRefs = useRef<(HTMLSpanElement | null)[]>([]);
  const speedSegRefs = useRef<(SVGPathElement | null)[]>([]);

  useEffect(() => {
    if (!snapshot) return;
    if (timerValueRef.current) {
      timerValueRef.current.textContent = formatTime(snapshot.time);
    }
    const speedKmh = Math.round(snapshot.speed * 0.65);
    if (speedValueRef.current) {
      speedValueRef.current.textContent = String(speedKmh);
    }
    const gear =
      speedKmh < 4
        ? 'N'
        : speedKmh < 40
          ? '1'
          : speedKmh < 75
            ? '2'
            : speedKmh < 115
              ? '3'
              : speedKmh < 150
                ? '4'
                : '5';
    if (gearValueRef.current) {
      gearValueRef.current.textContent = gear;
    }

    const activeSpeedSegs = Math.min(SPEED_SEGMENTS, Math.round((speedKmh / 220) * SPEED_SEGMENTS));
    for (let i = 0; i < SPEED_SEGMENTS; i += 1) {
      const el = speedSegRefs.current[i];
      if (!el) continue;
      el.setAttribute('fill', i < activeSpeedSegs ? segmentColor(i) : '#3a4b5d');
    }

    const filledNitro = Math.max(0, Math.min(NITRO_SEGMENTS, Math.round((snapshot.nitro / 100) * NITRO_SEGMENTS)));
    for (let i = 0; i < NITRO_SEGMENTS; i += 1) {
      const el = nitroSegRefs.current[i];
      if (!el) continue;
      const state = i < filledNitro - 1 ? 'full' : i === filledNitro - 1 ? 'tip' : 'empty';
      el.dataset.state = state;
    }
  }, [snapshot]);

  if (!snapshot) return null;

  const isExplore = snapshot.mode === 'explore';
  const isClassic = snapshot.rulesMode === 'classic';
  const countdown = snapshot.countdown;
  const playerRow = snapshot.racers.find((r) => r.isPlayer);
  const runStart = track.startS ?? 0;
  const runEnd = track.finishS ?? track.length;
  const runPercent = snapshot.playerFinished
    ? 100
    : Math.max(
        0,
        Math.min(100, Math.floor((((playerRow?.s ?? 0) - runStart) / Math.max(1, runEnd - runStart)) * 100)),
      );

  // Build 12 crisp arc segments across 200 degrees (170° -> 370°)
  const arcSegments = Array.from({ length: SPEED_SEGMENTS }, (_, i) => {
    const startDeg = 165 + i * (210 / SPEED_SEGMENTS);
    const endDeg = startDeg + (210 / SPEED_SEGMENTS) - 4;
    const rad = (d: number) => (d * Math.PI) / 180;
    const rOut = 48;
    const rIn = 34;
    const cx = 60;
    const cy = 56;
    const x1 = cx + Math.cos(rad(startDeg)) * rOut;
    const y1 = cy + Math.sin(rad(startDeg)) * rOut;
    const x2 = cx + Math.cos(rad(endDeg)) * rOut;
    const y2 = cy + Math.sin(rad(endDeg)) * rOut;
    const x3 = cx + Math.cos(rad(endDeg)) * rIn;
    const y3 = cy + Math.sin(rad(endDeg)) * rIn;
    const x4 = cx + Math.cos(rad(startDeg)) * rIn;
    const y4 = cy + Math.sin(rad(startDeg)) * rIn;
    return `M ${x1.toFixed(1)} ${y1.toFixed(1)} A ${rOut} ${rOut} 0 0 1 ${x2.toFixed(1)} ${y2.toFixed(1)} L ${x3.toFixed(1)} ${y3.toFixed(1)} A ${rIn} ${rIn} 0 0 0 ${x4.toFixed(1)} ${y4.toFixed(1)} Z`;
  });

  return (
    <div className="hud-px-root" role="region" aria-label="HUD Balapan">
      {/* Top-Left: Position & Lap */}
      {!isExplore && (
        <div className="hud-px-tl">
          <PixelPanel variant="dark" className="hud-px-tl-panel" contentClassName="hud-px-tl-content">
            <div className="hud-px-metric">
              <Image src="/ui/hud/trophy.png" width={40} height={40} alt="" className="hud-px-icon-sm" />
              <div className="hud-px-metric-copy">
                <span className="hud-px-label">POSISI</span>
                <span className="hud-px-value hud-px-value--gold">
                  P{snapshot.position}/{snapshot.totalRacers}
                </span>
              </div>
            </div>
            <span className="hud-px-sep" aria-hidden="true" />
            <div className="hud-px-metric">
              <Image src="/ui/hud/flag.png" width={40} height={40} alt="" className="hud-px-icon-sm" />
              <div className="hud-px-metric-copy">
                <span className="hud-px-label">{track.sprint ? 'JARAK' : 'LAP'}</span>
                <span className="hud-px-value">
                  {track.sprint ? `${runPercent}%` : `${snapshot.lap}/${snapshot.laps}`}
                </span>
              </div>
            </div>
          </PixelPanel>
        </div>
      )}

      {/* Top-Center: Pause, Camera, Restart */}
      <div className="hud-px-tc">
        <div className="hud-px-tc-row">
          <PixelPanel
            as="button"
            variant="dark"
            className="hud-px-sq-btn"
            interactive
            onClick={onPause}
            ariaLabel={isExplore ? 'Kembali ke menu utama' : 'Jeda balapan'}
            title={isExplore ? 'Menu (Esc)' : 'Jeda'}
          >
            <PixelPauseIcon />
          </PixelPanel>

          <PixelPanel
            as="button"
            variant="dark"
            className="hud-px-sq-btn"
            interactive
            onClick={onToggleFullscreen}
            ariaLabel="Kamera dan layar penuh"
            title="Kamera / Layar penuh"
          >
            <PixelCameraIcon />
          </PixelPanel>

          {!isOnline && !isExplore && onResetCar && (
            <PixelPanel
              as="button"
              variant="dark"
              className="hud-px-sq-btn"
              interactive
              onClick={onResetCar}
              ariaLabel="Kembalikan mobil ke lintasan (R)"
              title="Reset posisi mobil (R)"
            >
              <PixelReloadIcon />
            </PixelPanel>
          )}
        </div>

        {showHint && (
          <p className="hud-px-hint">
            {isExplore
              ? 'Jelajah: W/Gas, Space/Rem, Shift/Nitro, Esc Menu'
              : 'W/Gas, Space/Rem, Shift/Nitro, R Reset'}
          </p>
        )}
      </div>

      {/* Top-Right: Timer & Best Lap */}
      {!isExplore && (
        <div className="hud-px-tr">
          <PixelPanel variant="dark" className="hud-px-tr-panel" contentClassName="hud-px-tr-content">
            <div className="hud-px-timer-row">
              <Image src="/ui/hud/stopwatch.png" width={40} height={40} alt="" className="hud-px-icon-sm" />
              <div className="hud-px-metric-copy">
                <span className="hud-px-label">
                  {isOnline ? `ONLINE${pingMs != null ? ` ${pingMs}MS` : ''}` : 'WAKTU'}
                </span>
                <span ref={timerValueRef} className="hud-px-value hud-px-timer-val">
                  {formatTime(snapshot.time)}
                </span>
              </div>
            </div>
            <div className="hud-px-best-strip">
              LAP TERBAIK {snapshot.bestLapMs == null ? '--:--.--' : formatTime(snapshot.bestLapMs)}
            </div>
          </PixelPanel>
        </div>
      )}

      {/* Bottom-Left: Flat Minimap (no panel) */}
      <div className="hud-px-bl">
        <TrackMinimap snapshot={snapshot} track={track} flat />
      </div>

      {/* Bottom-Center: 3 Power-Up Slots (hidden in Classic mode) */}
      {!isClassic && !isExplore && (
        <div className="hud-px-bc" role="group" aria-label="Slot Power-Up">
          <div className="hud-px-pu-tray">
            {[0, 1, 2].map((slotIdx) => {
              const powerId = snapshot.powerUps?.[slotIdx];
              const def = powerId ? POWERUPS[powerId] : null;
              const isActive = (snapshot.activeSlot ?? 0) === slotIdx && def != null;
              return (
                <div
                  key={slotIdx}
                  className="hud-px-pu-slot"
                  data-active={isActive}
                  data-empty={!def}
                  title={def ? `${def.name}: ${def.blurb}` : 'Slot kosong'}
                >
                  {def && powerId ? (
                    <PowerUpPixelIcon id={powerId} />
                  ) : (
                    <span className="hud-px-pu-empty">--</span>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Bottom-Right: Segmented Arc Speedometer + Gear + 10-seg Nitro */}
      <div className="hud-px-br">
        <PixelPanel variant="dark" className="hud-px-br-panel" contentClassName="hud-px-br-content">
          <div className="hud-px-speed-wrap">
            <svg className="hud-px-arc-svg" viewBox="0 0 120 76" aria-hidden="true">
              {arcSegments.map((d, i) => (
                <path
                  key={i}
                  ref={(el) => {
                    speedSegRefs.current[i] = el;
                  }}
                  d={d}
                  fill="#3a4b5d"
                />
              ))}
            </svg>
            <div className="hud-px-speed-center">
              <span ref={speedValueRef} className="hud-px-speed-num">
                0
              </span>
              <span className="hud-px-speed-unit">KM/H</span>
            </div>
            <span ref={gearValueRef} className="hud-px-gear-box">
              N
            </span>
          </div>

          <div className="hud-px-nitro-row">
            <Image src="/ui/hud/flame.png" width={28} height={28} alt="" className="hud-px-flame" />
            <div className="hud-px-nitro-bars" role="meter" aria-label="Meter nitro">
              {Array.from({ length: NITRO_SEGMENTS }, (_, i) => (
                <span
                  key={i}
                  ref={(el) => {
                    nitroSegRefs.current[i] = el;
                  }}
                  className="hud-px-nitro-seg"
                  data-state="empty"
                />
              ))}
            </div>
          </div>
        </PixelPanel>
      </div>

      {snapshot.wrongWay && (
        <div className="wrong-way-banner" role="alert" aria-live="assertive">
          <span className="wrong-way-title">SALAH JALAN!</span>
          <span className="wrong-way-sub">PUTAR BALIK ATAU TEKAN [RESET]</span>
        </div>
      )}

      {snapshot.offCorridor && (
        <div className="wrong-way-banner" role="alert" aria-live="assertive">
          <span className="wrong-way-title">KEMBALI KE RUTE!</span>
          <span className="wrong-way-sub">DI LUAR KORIDOR — SEGERA KEMBALI</span>
        </div>
      )}

      {countdown != null && (
        <div className="countdown-overlay" role="status" aria-live="assertive">
          <CountdownSprite value={countdown} />
        </div>
      )}
    </div>
  );
}
