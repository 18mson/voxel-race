'use client';

import type { LapCount } from '../../game/types';
import type { CustomTrackEntry } from '../../game/voxel/customTrack';

const CIRCUIT_SEGMENTS = [
  { id: 'start', name: '1. Start Lurus', note: 'Lurusan grid 8 mobil · aspal · elevasi 4m' },
  { id: 'riverside', name: '2. Tepi Sungai', note: 'Jalan tanah berkelok di tepi sungai · 4–10m' },
  { id: 'underpass', name: '3. Lembah & Kolong Angka-8', note: 'Melintas di bawah jembatan · elevasi 6m' },
  { id: 'terraces', name: '4. Tanjakan Teras', note: '3 switchback menanjak · 14–48m' },
  { id: 'ridge', name: '5. Punggung Bukit', note: 'Tikungan cepat puncak bukit · 54m' },
  { id: 'bridge', name: '6. Jembatan Angka-8', note: 'Overpass beton · ruang bebas +24m · 30m' },
  { id: 'jump', name: '7. Turunan + 1 Lompatan', note: 'Tabletop jump menuju garis finis · 25m → 4m' },
] as const;

export default function CircuitBriefingScreen({
  selectedLaps = 3,
  onSelectLaps,
  onStartCircuit,
  onBack,
  customTracks = [],
  onOpenEditor,
  onPlayCustomTrack,
  onEditCustomTrack,
  onDeleteCustomTrack,
}: {
  selectedLaps?: LapCount;
  onSelectLaps?: (laps: LapCount) => void;
  onStartCircuit: () => void;
  onBack: () => void;
  customTracks?: CustomTrackEntry[];
  onOpenEditor?: () => void;
  onPlayCustomTrack?: (entry: CustomTrackEntry) => void;
  onEditCustomTrack?: (entry: CustomTrackEntry) => void;
  onDeleteCustomTrack?: (entry: CustomTrackEntry) => void;
}) {
  return (
    <section className="screen circuit-briefing" data-menu-scope="active" aria-labelledby="circuit-heading">
      <div className="circuit-briefing__header">
        <button className="btn btn-cyan" type="button" onClick={onBack} aria-label="Kembali ke menu utama">
          Kembali
        </button>
        <div>
          <p className="circuit-briefing__eyebrow">Sirkuit Angka-8 · {selectedLaps} Lap</p>
          <h1 id="circuit-heading">Crownline Circuit</h1>
          <p>
            Sirkuit angka-8 (~60 dtk/lap) melintasi tepi sungai, teras bukit, jembatan layang, dan satu lompatan.
          </p>
        </div>
      </div>

      <div className="circuit-briefing__layout">
        <div
          className="circuit-briefing__route-map"
          aria-label="Urutan segmen Crownline Circuit"
        >
          <div className="circuit-briefing__badge" aria-hidden="true">
            CIRCUIT · 8
          </div>
          <ol className="circuit-briefing__segment-list">
            {CIRCUIT_SEGMENTS.map((seg) => (
              <li key={seg.id}>
                <span className="circuit-briefing__segment-node" aria-hidden="true" />
                <div>
                  <strong>{seg.name}</strong>
                  <span>{seg.note}</span>
                </div>
              </li>
            ))}
          </ol>
          <p className="circuit-briefing__route-note">
            Persilangan angka-8 memiliki jembatan layang +24m dan 1 lompatan bersih per lap.
          </p>
        </div>

        <div className="circuit-briefing__choices">
          <h2>Pilih jumlah lap</h2>
          <div className="circuit-briefing__lap-row" role="group" aria-label="Jumlah lap sirkuit">
            {([3, 4, 5] as LapCount[]).map((laps) => {
              const active = selectedLaps === laps;
              return (
                <button
                  key={laps}
                  type="button"
                  className={`circuit-lap-btn ${active ? 'circuit-lap-btn--active' : ''}`}
                  aria-pressed={active}
                  onClick={() => onSelectLaps?.(laps)}
                >
                  <strong>{laps} Lap</strong>
                  <span>~{laps} mnt</span>
                </button>
              );
            })}
          </div>
          <div className="circuit-briefing__selected">
            <span>Sirkuit dipilih</span>
            <strong>Crownline Circuit · {selectedLaps} Lap</strong>
            <p>Panjang 11,9 km/lap (~60 dtk/lap). Gabungan aspal cepat, tepi sungai tanah, dan jembatan angka-8.</p>
          </div>
          <button
            className="btn btn-primary circuit-briefing__start"
            type="button"
            onClick={() => onStartCircuit()}
          >
            Mulai Crownline Circuit
          </button>

          {(onOpenEditor || customTracks.length > 0) && (
            <div className="circuit-briefing__custom">
              <h2>Lintasan kustom</h2>
              {customTracks.map((entry) => (
                <div key={entry.id} className="circuit-custom-row">
                  <span>{entry.name}</span>
                  {onPlayCustomTrack && (
                    <button
                      className="btn btn-small"
                      type="button"
                      onClick={() => onPlayCustomTrack(entry)}
                      aria-label={`Mainkan lintasan kustom ${entry.name}`}
                    >
                      Main
                    </button>
                  )}
                  {onEditCustomTrack && (
                    <button
                      className="btn btn-small"
                      type="button"
                      onClick={() => onEditCustomTrack(entry)}
                      aria-label={`Edit lintasan kustom ${entry.name}`}
                    >
                      Edit
                    </button>
                  )}
                  {onDeleteCustomTrack && (
                    <button
                      className="btn btn-small"
                      type="button"
                      onClick={() => onDeleteCustomTrack(entry)}
                      aria-label={`Hapus lintasan kustom ${entry.name}`}
                    >
                      Hapus
                    </button>
                  )}
                </div>
              ))}
              {onOpenEditor && (
                <button className="btn btn-quiet" type="button" onClick={onOpenEditor}>
                  Buat lintasan kustom baru
                </button>
              )}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
