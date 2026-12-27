'use client';

import Image from 'next/image';
import { useEffect, useMemo, useState } from 'react';
import { getTrack } from '../../game/track/tracks';
import type { LapCount, RaceRulesMode } from '../../game/types';
import type { CustomTrackEntry } from '../../game/voxel/customTrack';
import PixelButton from '../PixelButton';
import TrackPreview from '../TrackPreview';

const CARD_LEFT_CQW = ['7cqw', '20.6cqw', '34cqw', '47.5cqw', '61cqw'] as const;

interface TrackSlotItem {
  id: string;
  name: string;
  image?: string;
  unlocked: boolean;
  comingSoon?: boolean;
  customEntry?: CustomTrackEntry;
}

const BASE_TRACK_SLOTS: TrackSlotItem[] = [
  { id: 'crownline-circuit', name: 'CROWNLINE CIRCUIT', unlocked: true },
  { id: 'canyon-rush', name: 'CANYON RUSH', image: '/ui/track-canyon-rush.png', unlocked: false, comingSoon: true },
  { id: 'frost-peak', name: 'FROST PEAK', image: '/ui/track-frost-peak.png', unlocked: false, comingSoon: true },
  { id: 'harbor-bay', name: 'HARBOR BAY', image: '/ui/track-harbor-bay.png', unlocked: false, comingSoon: true },
  { id: 'locked-slot', name: 'LOCKED', unlocked: false },
];

function PixelLeftArrowIcon() {
  return (
    <svg className="garage-px-back-icon" viewBox="0 0 12 10" fill="none" aria-hidden="true">
      <path
        d="M5 0H6V2H4V4H12V6H4V8H6V10H5V9H4V8H3V7H2V6H1V5H0V4H1V3H2V2H3V1H4V0H5Z"
        fill="currentColor"
      />
    </svg>
  );
}

function PixelLockIcon() {
  return (
    <svg className="garage-px-lock-icon" viewBox="0 0 24 24" aria-hidden="true">
      <path
        d="M7 11V8a5 5 0 0 1 10 0v3h1.5a1.5 1.5 0 0 1 1.5 1.5v7A1.5 1.5 0 0 1 18.5 21h-13A1.5 1.5 0 0 1 4 19.5v-7A1.5 1.5 0 0 1 5.5 11H7Zm2 0h6V8a3 3 0 0 0-6 0v3Zm3 3.5a1.5 1.5 0 0 0-.75 2.8V19h1.5v-1.7a1.5 1.5 0 0 0-.75-2.8Z"
        fill="currentColor"
      />
    </svg>
  );
}

function PixelBoltBadgeIcon() {
  return (
    <svg className="track-px-mode-corner" viewBox="0 0 10 12" fill="currentColor" aria-hidden="true">
      <path d="M5 0H8V2H7V4H9V6H7V8H5V10H3V12H2V8H4V6H1V4H3V2H5V0Z" />
    </svg>
  );
}

function PixelCrossBadgeIcon() {
  return (
    <svg className="track-px-mode-corner" viewBox="0 0 10 10" fill="currentColor" aria-hidden="true">
      <path d="M0 0H2V2H4V4H6V2H8V0H10V2H8V4H6V6H8V8H10V10H8V8H6V6H4V8H2V10H0V8H2V6H4V4H2V2H0V0Z" />
    </svg>
  );
}

export default function CircuitBriefingScreen({
  selectedLaps = 3,
  selectedRulesMode = 'arcade',
  onSelectLaps,
  onSelectRulesMode,
  onStartCircuit,
  onBack,
  captureTrackThumb,
  customTracks = [],
  onOpenEditor,
  onPlayCustomTrack,
}: {
  selectedLaps?: LapCount;
  selectedRulesMode?: RaceRulesMode;
  onSelectLaps?: (laps: LapCount) => void;
  onSelectRulesMode?: (mode: RaceRulesMode) => void;
  onStartCircuit: () => void;
  onBack: () => void;
  captureTrackThumb?: () => string | null;
  customTracks?: CustomTrackEntry[];
  onOpenEditor?: () => void;
  onPlayCustomTrack?: (entry: CustomTrackEntry) => void;
  onEditCustomTrack?: (entry: CustomTrackEntry) => void;
  onDeleteCustomTrack?: (entry: CustomTrackEntry) => void;
}) {
  const [selectedCustomId, setSelectedCustomId] = useState<string | null>(null);
  const [pageStart, setPageStart] = useState(0);
  const [crownlineThumb, setCrownlineThumb] = useState<string | null>(null);

  useEffect(() => {
    if (!captureTrackThumb) return;
    const raf = window.requestAnimationFrame(() => {
      const url = captureTrackThumb();
      if (url) setCrownlineThumb(url);
    });
    return () => window.cancelAnimationFrame(raf);
  }, [captureTrackThumb]);

  const allSlots = useMemo<TrackSlotItem[]>(() => {
    const customSlots: TrackSlotItem[] = customTracks.map((entry) => ({
      id: `custom-${entry.id}`,
      name: entry.name.toUpperCase(),
      unlocked: true,
      customEntry: entry,
    }));
    return [...BASE_TRACK_SLOTS, ...customSlots];
  }, [customTracks]);

  const maxStart = Math.max(0, allSlots.length - 5);
  const clampedStart = Math.min(pageStart, maxStart);
  const visibleSlots = allSlots.slice(clampedStart, clampedStart + 5);

  const activeCustom = useMemo(
    () => customTracks.find((t) => t.id === selectedCustomId) ?? null,
    [customTracks, selectedCustomId],
  );
  const previewTrack = useMemo(
    () => getTrack(activeCustom ? activeCustom.baseTrackId : 'crownline-circuit'),
    [activeCustom],
  );

  const handleRace = () => {
    if (activeCustom && onPlayCustomTrack) {
      onPlayCustomTrack(activeCustom);
      return;
    }
    onStartCircuit();
  };

  return (
    <section
      className="screen garage-px-screen"
      data-menu-scope="active"
      aria-labelledby="circuit-heading"
    >
      <h2 id="circuit-heading" className="sr-only">
        Pilih lintasan
      </h2>

      <div className="garage-px-stage">
        <PixelButton
          wrapClassName="garage-px-back-wrap"
          btnClassName="garage-px-back-btn"
          ariaLabel="Kembali ke menu utama"
          onClick={onBack}
          gamepadBack
        >
          <span className="garage-px-back-content">
            <PixelLeftArrowIcon />
            <span>BACK</span>
          </span>
        </PixelButton>

        <Image
          src="/ui/select-track-title.png"
          width={952}
          height={130}
          priority
          alt="Select Track"
          className="track-px-title-img"
        />

        {onOpenEditor && (
          <PixelButton
            wrapClassName="track-px-editor-wrap"
            btnClassName="garage-px-back-btn"
            title="Buat atau edit lintasan kustom"
            onClick={onOpenEditor}
          >
            + EDITOR
          </PixelButton>
        )}

        <aside className="track-px-stat-wrap" aria-label="Detail lintasan dan pengaturan balapan">
          <div className="garage-px-stat-outline">
            <div className="garage-px-stat-inner">
              <div className="garage-px-stat-header">
                <h3>{activeCustom ? activeCustom.name : 'CROWNLINE CIRCUIT'}</h3>
                <span>{activeCustom ? 'CUSTOM TRACK' : 'FIGURE-8 · 11.9 KM/LAP'}</span>
              </div>

              <div className="garage-px-stat-body">
                <div className="track-px-minimap-box">
                  <TrackPreview track={previewTrack} glow />
                </div>

                <div className="track-px-opt-group">
                  <span className="track-px-opt-label">LAPS</span>
                  <div className="track-px-lap-row" role="group" aria-label="Jumlah lap sirkuit">
                    {([3, 4, 5] as LapCount[]).map((laps) => {
                      const active = selectedLaps === laps;
                      return (
                        <PixelButton
                          key={laps}
                          active={active}
                          variant={active ? 'track' : 'default'}
                          wrapClassName="track-px-opt-wrap"
                          btnClassName="track-px-opt-btn"
                          onClick={() => onSelectLaps?.(laps)}
                        >
                          {laps}
                        </PixelButton>
                      );
                    })}
                  </div>
                </div>

                <div className="track-px-opt-group">
                  <span className="track-px-opt-label">MODE</span>
                  <div className="track-px-mode-row" role="group" aria-label="Pilih mode balapan">
                    <PixelButton
                      active={selectedRulesMode === 'arcade'}
                      variant={selectedRulesMode === 'arcade' ? 'track' : 'default'}
                      wrapClassName="track-px-opt-wrap"
                      btnClassName="track-px-opt-btn track-px-mode-btn"
                      onClick={() => onSelectRulesMode?.('arcade')}
                    >
                      <PixelBoltBadgeIcon />
                      <span>ARCADE</span>
                    </PixelButton>
                    <PixelButton
                      active={selectedRulesMode === 'classic'}
                      variant={selectedRulesMode === 'classic' ? 'track' : 'default'}
                      wrapClassName="track-px-opt-wrap"
                      btnClassName="track-px-opt-btn track-px-mode-btn"
                      onClick={() => onSelectRulesMode?.('classic')}
                    >
                      <PixelCrossBadgeIcon />
                      <span>CLASSIC</span>
                    </PixelButton>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </aside>

        <PixelButton
          wrapClassName="garage-px-arrow-left"
          btnClassName="garage-px-arrow-btn"
          ariaLabel="Geser daftar track ke kiri"
          disabled={clampedStart <= 0}
          onClick={() => setPageStart((s) => Math.max(0, s - 1))}
        >
          &#8249;
        </PixelButton>

        {visibleSlots.map((slot, slotIdx) => {
          const isSelected = slot.customEntry
            ? selectedCustomId === slot.customEntry.id
            : slot.unlocked && selectedCustomId == null;
          const isPlainLocked = !slot.unlocked && !slot.image;
          return (
            <div
              key={slot.id}
              className="garage-px-card-wrap"
              style={{ left: CARD_LEFT_CQW[slotIdx] }}
              data-selected={isSelected}
            >
              <button
                type="button"
                className="garage-px-card"
                data-selected={isSelected}
                data-locked={!slot.unlocked}
                disabled={!slot.unlocked}
                aria-pressed={isSelected}
                onClick={() => {
                  if (!slot.unlocked) return;
                  if (slot.customEntry) {
                    setSelectedCustomId(slot.customEntry.id);
                  } else {
                    setSelectedCustomId(null);
                  }
                }}
                data-nav
              >
                <span className="garage-px-card-outline" aria-hidden="true" />
                <span className="garage-px-card-fill" aria-hidden="true" />

                <span className="track-px-card-visual">
                  {slot.id === 'crownline-circuit' ? (
                    crownlineThumb ? (
                      <img
                        src={crownlineThumb}
                        alt={slot.name}
                        className="track-px-card-img"
                      />
                    ) : (
                      <TrackPreview track={getTrack('crownline-circuit')} glow />
                    )
                  ) : slot.customEntry ? (
                    <TrackPreview track={getTrack(slot.customEntry.baseTrackId)} glow />
                  ) : slot.image ? (
                    <Image
                      src={slot.image}
                      width={294}
                      height={151}
                      alt={slot.name}
                      className="track-px-card-img track-px-card-img--dim"
                    />
                  ) : null}

                  {!slot.unlocked && (
                    <span className="track-px-lock-overlay">
                      <PixelLockIcon />
                      {slot.comingSoon && (
                        <span className="track-px-soon-badge">COMING SOON</span>
                      )}
                    </span>
                  )}
                </span>

                <span
                  className="garage-px-card-strip"
                  style={
                    !isPlainLocked && slot.name.length > 13
                      ? { fontSize: '0.94cqw', padding: '0.55cqh 0.25cqw' }
                      : undefined
                  }
                >
                  {isPlainLocked ? 'LOCKED' : slot.name}
                </span>
              </button>
            </div>
          );
        })}

        <PixelButton
          wrapClassName="garage-px-arrow-right"
          btnClassName="garage-px-arrow-btn"
          ariaLabel="Geser daftar track ke kanan"
          disabled={clampedStart >= maxStart}
          onClick={() => setPageStart((s) => Math.min(maxStart, s + 1))}
        >
          &#8250;
        </PixelButton>

        <PixelButton
          variant="track"
          active
          wrapClassName="garage-px-track-wrap"
          btnClassName="garage-px-track-btn"
          onClick={handleRace}
        >
          RACE
        </PixelButton>
      </div>
    </section>
  );
}
