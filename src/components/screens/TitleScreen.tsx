'use client';

import Image from 'next/image';
import { useEffect, useState } from 'react';
import PixelButton from '../PixelButton';
import ProgressBadge from '../ProgressBadge';

type MenuView = 'main' | 'play';

export default function TitleScreen({
  onSinglePlayer,
  onMultiplayer,
  onGarage,
  onOptions,
  xp = 0,
}: {
  onSinglePlayer: () => void;
  onMultiplayer: () => void;
  onGarage: () => void;
  onOptions: () => void;
  xp?: number;
}) {
  const [view, setView] = useState<MenuView>('main');
  const [activeIndex, setActiveIndex] = useState(0);

  const mainItems = [
    {
      label: 'PLAY',
      slot: 'title-px-slot--1',
      action: () => {
        setView('play');
        setActiveIndex(0);
      },
    },
    { label: 'GARAGE', slot: 'title-px-slot--2', action: onGarage },
    { label: 'OPTIONS', slot: 'title-px-slot--3', action: onOptions },
  ] as const;

  const playItems = [
    { label: 'SINGLE PLAYER', slot: 'title-px-slot--1', action: onSinglePlayer, sub: true },
    { label: 'MULTIPLAYER', slot: 'title-px-slot--2', action: onMultiplayer, sub: true },
    {
      label: 'BACK',
      slot: 'title-px-slot--3',
      action: () => {
        setView('main');
        setActiveIndex(0);
      },
      sub: true,
    },
  ] as const;

  const items = view === 'main' ? mainItems : playItems;

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'ArrowUp') {
        event.preventDefault();
        setActiveIndex((i) => (i - 1 + items.length) % items.length);
      } else if (event.key === 'ArrowDown') {
        event.preventDefault();
        setActiveIndex((i) => (i + 1) % items.length);
      } else if (event.key === 'Enter') {
        event.preventDefault();
        items[activeIndex]?.action();
      } else if (event.key === 'Escape' && view === 'play') {
        event.preventDefault();
        setView('main');
        setActiveIndex(0);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeIndex, items, view]);

  return (
    <section
      className="screen title-px-screen"
      data-menu-scope="active"
      aria-labelledby="main-menu-heading"
    >
      <h1 id="main-menu-heading" className="sr-only">
        Voxel Race
      </h1>

      <div className="title-px-stage">
        <Image
          src="/ui/voxel-race-title.png"
          width={969}
          height={449}
          priority
          alt="Voxel Race"
          className="title-px-logo"
        />

        {items.map((item, idx) => (
          <PixelButton
            key={`${view}-${item.label}`}
            active={activeIndex === idx}
            showArrow
            wrapClassName={item.slot}
            btnClassName={'sub' in item && item.sub ? 'title-px-btn--sub' : ''}
            onMouseEnter={() => setActiveIndex(idx)}
            onFocus={() => setActiveIndex(idx)}
            onClick={item.action}
          >
            {item.label}
          </PixelButton>
        ))}

        <div className="title-progress-corner">
          <ProgressBadge xp={xp} />
        </div>
      </div>
    </section>
  );
}
