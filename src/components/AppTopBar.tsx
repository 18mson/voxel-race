'use client';

import { getUserInitials } from './GameAppHelpers';
import PixelPanel from './PixelPanel';

function PixelVolumeOnIcon() {
  return (
    <svg className="px-topbar-icon" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="M11 22H9v-2H7v-2h2V6H7V4h2V2h2v20Zm8 0h-6v-2h6v2Zm2-2h-2v-2h2v2ZM7 18H5v-2h2v2Zm10 0h-4v-2h4v2Zm6 0h-2V6h2v12ZM5 10H3v4h2v2H1V8h4v2Zm14 6h-2V8h2v8Zm-4-2h-2v-4h2v4ZM7 8H5V6h2v2Zm10 0h-4V6h4v2Zm4-2h-2V4h2v2Zm-2-2h-6V2h6v2Z" />
    </svg>
  );
}

function PixelVolumeMutedIcon() {
  return (
    <svg className="px-topbar-icon" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="M13 22h-2v-2H9v-2h2V6H9V4h2V2h2v20Zm-4-4H7v-2h2v2Zm-2-8H5v4h2v2H3V8h4v2Zm10.001 5.224h-2v-2H17v-2h-1.999v-2h2v2H19v2h-1.999v2Zm3.999 0h-2v-2h2v2Zm0-4h-2v-2h2v2ZM9 8H7V6h2v2Z" />
    </svg>
  );
}

function PixelFullscreenIcon() {
  return (
    <svg className="px-topbar-icon" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="M4 13h16v-2H4zm7-8h2V3h-2zM9 7h4V5H9zm4 0h2V5h-2zm2 2h2V7h-2zM7 9h8V7H7zm4 10h2v2h-2zm-2-2h4v2H9zm4 0h2v2h-2zm2-2h2v2h-2zm-8 0h8v2H7z" />
    </svg>
  );
}

function PixelSettingsIcon() {
  return (
    <svg className="px-topbar-icon" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="M4 20h3v-2h4v4h2v-4h4v2h-2v4H9v-4H7v2H2v-5h2v3Zm18 2h-5v-2h3v-3h2v5ZM6 11H2v2h4v4H4v-2H0V9h4V7h2v4Zm14-2h4v6h-4v2h-2v-4h4v-2h-4V7h2v2Zm-6 7h-4v-2h4v2Zm-4-2H8v-4h2v4Zm6 0h-2v-4h2v4Zm-2-4h-4V8h4v2ZM7 4H4v3H2V2h5v2Zm8 0h2V2h5v5h-2V4h-3v2h-4V2h-2v4H7V4h2V0h6v4Z" />
    </svg>
  );
}

function PixelLogoutIcon() {
  return (
    <svg className="px-topbar-icon" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="M8 11h12v2H8zm8-2h2v2h-2z" />
      <path d="M14 7h2v10h-2zm2 6h2v2h-2zM6 2h12v2H6zm0 18h12v2H6zM4 4h2v16H4zm14 0h2v3h-2zm0 13h2v3h-2z" />
    </svg>
  );
}

export default function AppTopBar({
  hidden,
  authUsername,
  playerName,
  trackName,
  audioMuted,
  isFullscreen,
  onOpenAuth,
  onLogout,
  onToggleMute,
  onToggleFullscreen,
  onOpenControls,
}: {
  hidden: boolean;
  authUsername: string | null;
  playerName: string;
  trackName: string;
  audioMuted: boolean;
  isFullscreen: boolean;
  onOpenAuth: () => void;
  onLogout: () => void;
  onToggleMute: () => void;
  onToggleFullscreen: () => void;
  onOpenControls: () => void;
}) {
  return (
    <header className="topbar" hidden={hidden}>
      <div className="topbar-left">
        <PixelPanel
          className="px-profile-panel"
          contentClassName="px-profile-content"
          ariaLabel={authUsername ? `Masuk sebagai @${authUsername}` : `Bermain sebagai ${playerName}`}
        >
          <span className="px-avatar" aria-hidden="true">
            {getUserInitials(authUsername ?? playerName)}
          </span>
          <span className="px-profile-copy">
            <strong>{authUsername ? `@${authUsername}` : playerName}</strong>
            <small>{trackName}</small>
          </span>
        </PixelPanel>

        {authUsername ? (
          <PixelPanel
            as="button"
            className="px-icon-btn"
            interactive
            onClick={onLogout}
            ariaLabel="Keluar"
            title="Keluar"
          >
            <PixelLogoutIcon />
          </PixelPanel>
        ) : (
          <PixelPanel
            as="button"
            className="px-auth-btn"
            interactive
            onClick={onOpenAuth}
            ariaLabel="Masuk atau daftar akun"
            title="Progres tersimpan di browser ini. Ketuk untuk Masuk atau Daftar."
          >
            MASUK
          </PixelPanel>
        )}
      </div>

      <div className="topbar-actions">
        <PixelPanel
          as="button"
          className="px-icon-btn"
          interactive
          onClick={onToggleMute}
          ariaLabel={audioMuted ? 'Nyalakan suara' : 'Matikan suara'}
          title={audioMuted ? 'Suara mati' : 'Suara nyala'}
        >
          {audioMuted ? <PixelVolumeMutedIcon /> : <PixelVolumeOnIcon />}
        </PixelPanel>

        <PixelPanel
          as="button"
          className="px-icon-btn"
          interactive
          onClick={onToggleFullscreen}
          ariaLabel={isFullscreen ? 'Keluar layar penuh' : 'Layar penuh'}
          title={isFullscreen ? 'Keluar layar penuh' : 'Layar penuh'}
        >
          <PixelFullscreenIcon />
        </PixelPanel>

        <PixelPanel
          as="button"
          className="px-icon-btn"
          interactive
          onClick={onOpenControls}
          ariaLabel="Pengaturan dan kontrol"
          title="Pengaturan & Kontrol"
        >
          <PixelSettingsIcon />
        </PixelPanel>
      </div>
    </header>
  );
}
