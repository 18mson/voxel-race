'use client';

import Image from 'next/image';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { PointerEvent as ReactPointerEvent } from 'react';
import type { AccessorySlot, CarCosmetics, CarId, CarPalette, CarSpec, TireId } from '../../game/types';
import { isCarUnlocked } from '../../game/progression';
import { CARS, CAR_COLORS, CAR_ORDER, getCarPalette } from '../../game/data/cars';
import { applyCosmetics } from '../../game/data/cosmetics';
import CarThumb from '../CarThumb';
import PixelButton from '../PixelButton';
import StatBars from '../StatBars';

const CARD_LEFT_CQW = ['7cqw', '20.6cqw', '34cqw', '47.5cqw', '61cqw'] as const;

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

export default function GarageScreen({
  selectedCarId,
  selectedColors,
  onSelect,
  onSelectColor,
  onBack,
  onStart,
  xp = 0,
  unlocks,
  cosmetics,
  accessories,
  onShowcaseChange,
  onOrbit,
}: {
  xp?: number;
  unlocks?: string[];
  selectedTire?: TireId;
  onSelectTire?: (id: TireId) => void;
  selectedCarId: CarId;
  selectedColors: Partial<Record<CarId, number>>;
  cosmetics?: Partial<Record<CarId, CarCosmetics>>;
  accessories?: Partial<Record<CarId, Partial<Record<AccessorySlot, string>>>>;
  garageUnlocked?: boolean;
  onOpenCustomize?: () => void;
  onShowcaseChange?: (showcase: { carId: CarId; palette: CarPalette; number: number }) => void;
  onOrbit?: (dx: number, dy: number) => void;
  onSelect: (id: CarId) => void;
  onSelectColor: (id: CarId, colorIndex: number) => void;
  onBack: () => void;
  onStart: () => void;
}) {
  const progress = { xp, unlocks };
  const initialIdx = Math.max(0, CAR_ORDER.indexOf(selectedCarId));
  const [pageStart, setPageStart] = useState(() =>
    Math.max(0, Math.min(CAR_ORDER.length - 5, initialIdx - 2)),
  );
  const [dragging, setDragging] = useState(false);
  const lastPointerRef = useRef<{ x: number; y: number } | null>(null);

  const selectedCar = CARS[selectedCarId];
  const colorOptions = CAR_COLORS[selectedCarId];
  const activeColorIndex = Math.max(
    0,
    Math.min(colorOptions.length - 1, selectedColors[selectedCarId] ?? 0),
  );
  const activeColor = colorOptions[activeColorIndex];
  const effectivePalette = useMemo(
    () =>
      applyCosmetics(
        getCarPalette(selectedCarId, activeColorIndex),
        cosmetics?.[selectedCarId],
        accessories?.[selectedCarId],
      ),
    [selectedCarId, activeColorIndex, cosmetics, accessories],
  );

  useEffect(() => {
    onShowcaseChange?.({
      carId: selectedCarId,
      palette: effectivePalette,
      number: selectedCar.number ?? 95,
    });
  }, [selectedCarId, effectivePalette, selectedCar.number, onShowcaseChange]);

  const maxStart = Math.max(0, CAR_ORDER.length - 5);
  const clampedStart = Math.min(pageStart, maxStart);
  const visibleCars = CAR_ORDER.slice(clampedStart, clampedStart + 5);

  const handleOrbitDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (!onOrbit) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    lastPointerRef.current = { x: event.clientX, y: event.clientY };
    setDragging(true);
  };

  const handleOrbitMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (!dragging || !lastPointerRef.current || !onOrbit) return;
    const dx = event.clientX - lastPointerRef.current.x;
    const dy = event.clientY - lastPointerRef.current.y;
    lastPointerRef.current = { x: event.clientX, y: event.clientY };
    onOrbit(dx, dy);
  };

  const handleOrbitUp = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (dragging) {
      try {
        event.currentTarget.releasePointerCapture(event.pointerId);
      } catch {
        // Ignore if capture was already released
      }
    }
    setDragging(false);
    lastPointerRef.current = null;
  };

  return (
    <section
      className="screen garage-px-screen"
      data-menu-scope="active"
      aria-labelledby="garage-heading"
    >
      <h2 id="garage-heading" className="sr-only">
        Select Car
      </h2>

      {onOrbit && (
        <div
          className="garage-px-orbit"
          data-dragging={dragging}
          aria-hidden="true"
          onPointerDown={handleOrbitDown}
          onPointerMove={handleOrbitMove}
          onPointerUp={handleOrbitUp}
          onPointerCancel={handleOrbitUp}
        />
      )}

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
          src="/ui/select-car-title.png"
          width={841}
          height={131}
          priority
          alt="Select Car"
          className="garage-px-title-img"
        />

        <aside className="garage-px-stat-wrap" aria-label={`Statistik ${selectedCar.name}`}>
          <div className="garage-px-stat-outline">
            <div className="garage-px-stat-inner">
              <div className="garage-px-stat-header">
                <h3>{selectedCar.name}</h3>
                <span>{activeColor.label}</span>
              </div>

              <div className="garage-px-stat-body">
                <StatBars car={selectedCar} segmented />

                <div className="garage-px-divider" aria-hidden="true" />

                <div className="garage-px-color-section">
                  <span className="garage-px-color-label">COLOR</span>
                  <div className="garage-px-swatches" role="group" aria-label="Pilih warna mobil">
                    {colorOptions.slice(0, 4).map((opt, idx) => {
                      const active = idx === activeColorIndex;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          className="garage-px-swatch-wrap"
                          data-active={active}
                          aria-label={`Warna ${opt.label}`}
                          aria-pressed={active}
                          onClick={() => onSelectColor(selectedCarId, idx)}
                        >
                          <span
                            className="garage-px-swatch-box"
                            style={{
                              background: `linear-gradient(135deg, ${opt.palette.body} 62%, ${opt.palette.stripe} 62%)`,
                            }}
                          />
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            </div>
          </div>
        </aside>

        <PixelButton
          wrapClassName="garage-px-arrow-left"
          btnClassName="garage-px-arrow-btn"
          ariaLabel="Geser daftar mobil ke kiri"
          disabled={clampedStart <= 0}
          onClick={() => setPageStart((s) => Math.max(0, s - 1))}
        >
          &#8249;
        </PixelButton>

        {visibleCars.map((id, slotIdx) => {
          const baseCar = CARS[id];
          const unlocked = isCarUnlocked(id, progress);
          const isSelected = id === selectedCarId;
          const colorIdx = selectedColors[id] ?? 0;
          const thumbPalette = applyCosmetics(
            getCarPalette(id, colorIdx),
            cosmetics?.[id],
            accessories?.[id],
          );
          const thumbCar: CarSpec = { ...baseCar, palette: thumbPalette };
          return (
            <div
              key={id}
              className="garage-px-card-wrap"
              style={{ left: CARD_LEFT_CQW[slotIdx] }}
              data-selected={isSelected}
            >
              <button
                type="button"
                className="garage-px-card"
                data-selected={isSelected}
                data-locked={!unlocked}
                disabled={!unlocked}
                aria-pressed={isSelected}
                aria-label={unlocked ? baseCar.name : `${baseCar.name} terkunci`}
                onClick={() => {
                  if (!unlocked) return;
                  onSelect(id);
                }}
                data-nav
              >
                <span className="garage-px-card-outline" aria-hidden="true" />
                <span className="garage-px-card-fill" aria-hidden="true" />
                <span className="garage-px-card-visual">
                  <CarThumb
                    car={thumbCar}
                    number={baseCar.number}
                    staticView
                    autoRotate={false}
                    scale={3}
                  />
                  {!unlocked && (
                    <span className="garage-px-card-lock">
                      <PixelLockIcon />
                    </span>
                  )}
                </span>
                <span className="garage-px-card-strip">
                  {unlocked ? baseCar.name : 'LOCKED'}
                </span>
              </button>
            </div>
          );
        })}

        <PixelButton
          wrapClassName="garage-px-arrow-right"
          btnClassName="garage-px-arrow-btn"
          ariaLabel="Geser daftar mobil ke kanan"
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
          onClick={onStart}
        >
          TRACK
        </PixelButton>
      </div>
    </section>
  );
}
