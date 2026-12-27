'use client';

import { levelProgress } from '../game/progression';
import PixelPanel from './PixelPanel';

/** Pixel-panel HUD level & 10-segment XP bar used on the title screen. */
export default function ProgressBadge({ xp }: { xp: number }) {
  const progress = levelProgress(xp);
  const percent = Math.round(progress.fraction * 100);
  const filled = progress.nextLevelXp == null ? 10 : Math.max(0, Math.min(10, Math.round(progress.fraction * 10)));

  return (
    <PixelPanel
      className="px-level-panel"
      contentClassName="px-level-content"
      ariaLabel={`Level ${progress.level}, ${percent}% menuju level berikutnya`}
    >
      <div className="px-level-row">
        <span className="px-level-label">LVL {progress.level}</span>
        <span className="px-level-xp">
          {progress.nextLevelXp == null
            ? 'MAX XP'
            : `${progress.xpIntoLevel} / ${progress.nextLevelXp - progress.levelStartXp} XP`}
        </span>
      </div>
      <div
        className="px-level-bars"
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={percent}
      >
        {Array.from({ length: 10 }, (_, idx) => {
          const state =
            idx < filled - 1 ? 'full' : idx === filled - 1 ? 'tip' : 'empty';
          return <span key={idx} className="px-level-seg" data-state={state} />;
        })}
      </div>
    </PixelPanel>
  );
}
