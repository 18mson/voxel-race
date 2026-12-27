'use client';

import type { ReactNode, Ref } from 'react';

export function PixelGoldArrow() {
  return (
    <svg className="title-px-arrow" viewBox="0 0 12 14" fill="none" aria-hidden="true">
      <defs>
        <linearGradient id="titleArrowGrad" x1="0" y1="0" x2="0" y2="14" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#fbe463" />
          <stop offset="100%" stopColor="#ecb428" />
        </linearGradient>
      </defs>
      <path
        d="M0 0H2V1H4V2H6V3H8V4H10V5H11V6H12V8H11V9H10V10H8V11H6V12H4V13H2V14H0V0Z"
        fill="#2b3645"
      />
      <path
        d="M1 1H2V2H4V3H6V4H8V5H10V6H11V8H10V9H8V10H6V11H4V12H2V13H1V1Z"
        fill="url(#titleArrowGrad)"
      />
    </svg>
  );
}

export default function PixelButton({
  children,
  active = false,
  showArrow = false,
  variant = 'default',
  wrapClassName = '',
  btnClassName = '',
  disabled = false,
  title,
  ariaLabel,
  buttonRef,
  onClick,
  onMouseEnter,
  onFocus,
  gamepadBack = false,
}: {
  children: ReactNode;
  active?: boolean;
  showArrow?: boolean;
  variant?: 'default' | 'track';
  wrapClassName?: string;
  btnClassName?: string;
  disabled?: boolean;
  title?: string;
  ariaLabel?: string;
  buttonRef?: Ref<HTMLButtonElement>;
  onClick?: () => void;
  onMouseEnter?: () => void;
  onFocus?: () => void;
  gamepadBack?: boolean;
}) {
  return (
    <div
      className={`title-px-wrap ${variant === 'track' ? 'title-px-wrap--track' : ''} ${wrapClassName}`}
      data-active={active}
    >
      {showArrow && active && <PixelGoldArrow />}
      <button
        ref={buttonRef}
        type="button"
        className={`title-px-btn ${variant === 'track' ? 'title-px-btn--track' : ''} ${btnClassName}`}
        data-active={active}
        disabled={disabled}
        title={title}
        aria-label={ariaLabel}
        onMouseEnter={onMouseEnter}
        onFocus={onFocus}
        onClick={onClick}
        data-nav
        {...(gamepadBack ? { 'data-gamepad-back': true } : {})}
      >
        <span className="title-px-frame" aria-hidden="true" />
        <span className="title-px-outline" aria-hidden="true" />
        <span className="title-px-bevel" aria-hidden="true" />
        <span className="title-px-fill" aria-hidden="true" />
        <span className="title-px-label">{children}</span>
      </button>
    </div>
  );
}
