'use client';

import Image from 'next/image';
import { useEffect, useRef } from 'react';
import type { XpReport } from '../../game/progression';
import type { RaceResults } from '../../game/types';
import { formatTime } from '../../game/utils';
import PixelButton from '../PixelButton';
import PixelPanel from '../PixelPanel';

function ordinalLabel(pos: number): string {
  const mod100 = pos % 100;
  if (mod100 >= 11 && mod100 <= 13) return `${pos}TH`;
  const mod10 = pos % 10;
  if (mod10 === 1) return `${pos}ST`;
  if (mod10 === 2) return `${pos}ND`;
  if (mod10 === 3) return `${pos}RD`;
  return `${pos}TH`;
}

const CONFETTI_PIECES = Array.from({ length: 28 }, (_, i) => ({
  id: i,
  left: ((i * 37) % 100) + '%',
  delay: `${(i % 7) * 0.35}s`,
  duration: `${3.2 + (i % 5) * 0.65}s`,
  size: `${0.55 + (i % 3) * 0.25}cqw`,
  color: ['#fbe463', '#86df4f', '#38bdf8', '#f87171', '#f97316', '#ffffff'][i % 6],
}));

export default function ResultsScreen({
  results,
  trackName,
  onRestart,
  onGarage,
  onNext,
  onMenu,
  onReturnToLobby,
  xpReport = null,
}: {
  results: RaceResults;
  xpReport?: XpReport | null;
  trackName: string;
  onRestart: () => void;
  onGarage: () => void;
  onNext?: () => void;
  onMenu: () => void;
  onReturnToLobby?: () => void;
}) {
  const playerRowRef = useRef<HTMLDivElement>(null);
  const pos = results.playerPosition;
  const starCount = pos === 1 ? 3 : pos === 2 ? 2 : pos === 3 ? 1 : 0;
  const showTrophy = pos >= 1 && pos <= 3;

  useEffect(() => {
    playerRowRef.current?.scrollIntoView({ block: 'nearest' });
  }, [results]);

  return (
    <section
      className="screen results-px-screen"
      data-menu-scope="active"
      aria-labelledby="results-heading"
    >
      <h2 id="results-heading" className="sr-only">
        Hasil balapan — {ordinalLabel(pos)} Place
      </h2>

      <div className="results-px-stage">
        {/* Voxel confetti (disabled automatically when prefers-reduced-motion: reduce) */}
        <div className="results-px-confetti" aria-hidden="true">
          {CONFETTI_PIECES.map((p) => (
            <span
              key={p.id}
              className="results-px-confetti-piece"
              style={{
                left: p.left,
                width: p.size,
                height: p.size,
                background: p.color,
                animationDelay: p.delay,
                animationDuration: p.duration,
              }}
            />
          ))}
        </div>

        <Image
          src="/ui/hud/race-results-title.png"
          width={954}
          height={130}
          priority
          alt="Race Results"
          className="results-px-title"
        />

        {/* Left podium hero: trophy + stars + dynamic place label */}
        <div className="results-px-hero">
          {showTrophy && (
            <Image
              src="/ui/hud/trophy-big.png"
              width={212}
              height={213}
              priority
              alt="Trophy"
              className="results-px-trophy"
            />
          )}

          {starCount > 0 && (
            <div className="results-px-stars" aria-label={`${starCount} bintang`}>
              {Array.from({ length: starCount }, (_, i) => (
                <Image
                  key={i}
                  src="/ui/hud/star.png"
                  width={112}
                  height={113}
                  alt=""
                  className="results-px-star"
                />
              ))}
            </div>
          )}

          <p className="results-px-place">{ordinalLabel(pos)} PLACE!</p>
        </div>

        {/* Right standings panel */}
        <aside className="results-px-panel-wrap" aria-label={`Urutan finis di ${trackName}`}>
          <PixelPanel
            variant="dark"
            className="results-px-panel"
            contentClassName="results-px-panel-content"
          >
            <div className="results-px-panel-header">
              <h3>{trackName}</h3>
            </div>

            <div className="results-px-list" role="list">
              {results.results.map((r) => {
                const rankClass =
                  r.position === 1
                    ? 'is-gold'
                    : r.position === 2
                      ? 'is-silver'
                      : r.position === 3
                        ? 'is-bronze'
                        : '';
                return (
                  <div
                    key={r.id}
                    ref={r.isPlayer ? playerRowRef : undefined}
                    role="listitem"
                    className="results-px-row"
                    data-player={r.isPlayer}
                  >
                    <span className={`results-px-pos ${rankClass}`}>
                      {ordinalLabel(r.position)}
                    </span>
                    <span className="results-px-name">
                      {r.label}
                      {r.isPlayer ? ' (YOU)' : ''}
                    </span>
                    <span className="results-px-time">
                      {r.timeMs == null ? '--:--.--' : formatTime(r.timeMs)}
                    </span>
                  </div>
                );
              })}
            </div>

            <div className="results-px-footer">
              <div className="results-px-foot-item">
                <span className="results-px-foot-label">BEST LAP</span>
                <span className="results-px-foot-val">
                  {results.playerBestLapMs == null ? '--:--.--' : formatTime(results.playerBestLapMs)}
                </span>
              </div>
              <span className="results-px-foot-sep" aria-hidden="true" />
              <div className="results-px-foot-item">
                <span className="results-px-foot-label">XP EARNED</span>
                <span className="results-px-foot-val is-xp">
                  +{xpReport?.award.total ?? 0} XP
                </span>
              </div>
            </div>
          </PixelPanel>
        </aside>

        {/* Action buttons: MENU, REPLAY, NEXT */}
        <PixelButton
          wrapClassName="results-px-btn-menu"
          btnClassName="results-px-action-btn"
          onClick={onMenu}
          gamepadBack
        >
          MENU
        </PixelButton>

        <PixelButton
          wrapClassName="results-px-btn-replay"
          btnClassName="results-px-action-btn"
          onClick={onReturnToLobby ?? onRestart}
        >
          {onReturnToLobby ? 'LOBBY' : 'REPLAY'}
        </PixelButton>

        <PixelButton
          variant="track"
          active
          wrapClassName="results-px-btn-next"
          btnClassName="results-px-action-btn"
          onClick={onNext ?? onGarage}
        >
          NEXT
        </PixelButton>
      </div>
    </section>
  );
}
