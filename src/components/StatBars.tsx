import type { CarSpec } from '../game/types';
import { statRatio } from '../game/data/cars';

const BARS: {
  key: 'topSpeed' | 'acceleration' | 'grip' | 'nitroBoost';
  label: string;
  shortLabel: string;
}[] = [
  { key: 'topSpeed', label: 'Top Speed', shortLabel: 'SPEED' },
  { key: 'acceleration', label: 'Akselerasi', shortLabel: 'ACCEL' },
  { key: 'grip', label: 'Grip', shortLabel: 'HANDLING' },
  { key: 'nitroBoost', label: 'Nitro', shortLabel: 'NITRO' },
];

export default function StatBars({
  car,
  compact = false,
  segmented = false,
}: {
  car: CarSpec;
  compact?: boolean;
  segmented?: boolean;
}) {
  return (
    <span
      className={`stat-bars ${compact ? 'is-compact' : ''} ${segmented ? 'is-segmented' : ''}`}
      aria-label={`Stat ${car.name}`}
    >
      {BARS.map((bar) => {
        const value = Math.round(statRatio(car, bar.key) * 100);
        const filled = Math.max(1, Math.min(10, Math.round(statRatio(car, bar.key) * 10)));
        return (
          <span className="stat-row" key={bar.key}>
            <span className="stat-label">{segmented ? bar.shortLabel : bar.label}</span>
            {segmented ? (
              <span
                className="stat-segments"
                role="meter"
                aria-label={`${car.name} ${bar.shortLabel}`}
                aria-valuemin={0}
                aria-valuemax={10}
                aria-valuenow={filled}
              >
                {Array.from({ length: 10 }, (_, idx) => {
                  const state =
                    idx < filled - 1 ? 'full' : idx === filled - 1 ? 'tip' : 'empty';
                  return <span key={idx} className="stat-seg" data-state={state} />;
                })}
              </span>
            ) : (
              <span
                className="stat-track"
                role="meter"
                aria-label={`${car.name} ${bar.label}`}
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={value}
              >
                <span className="stat-fill" style={{ width: `${Math.max(10, value)}%` }} />
              </span>
            )}
          </span>
        );
      })}
    </span>
  );
}
