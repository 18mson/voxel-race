'use client';

import type { ReactNode } from 'react';

export default function PixelPanel({
  children,
  as = 'div',
  className = '',
  contentClassName = '',
  interactive = false,
  type = 'button',
  title,
  ariaLabel,
  onClick,
}: {
  children: ReactNode;
  as?: 'div' | 'button';
  className?: string;
  contentClassName?: string;
  interactive?: boolean;
  type?: 'button' | 'submit' | 'reset';
  title?: string;
  ariaLabel?: string;
  onClick?: () => void;
}) {
  const inner = (
    <>
      <span className="px-panel-outline" aria-hidden="true" />
      <span className="px-panel-bevel" aria-hidden="true" />
      <span className="px-panel-fill" aria-hidden="true" />
      <span className={`px-panel-content ${contentClassName}`}>{children}</span>
    </>
  );

  if (as === 'button') {
    return (
      <button
        type={type}
        className={`px-panel px-panel--btn ${interactive ? 'px-panel--hover-green' : ''} ${className}`}
        title={title}
        aria-label={ariaLabel}
        onClick={onClick}
      >
        {inner}
      </button>
    );
  }

  return (
    <div className={`px-panel ${className}`} title={title} aria-label={ariaLabel}>
      {inner}
    </div>
  );
}
