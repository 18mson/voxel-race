'use client';

import { useEffect, useState } from 'react';
import type GUI from 'lil-gui';
import type { GameEngine } from '../game/engine';
import { formatCamParam, type DevFlags } from '../game/render3d/devFlags';
import type { RenderStatsSnapshot, ToneMappingName, VisualTuneState } from '../game/render3d/devTune';

export default function DevToolsOverlay({
  flags,
  engineRef,
  engineReady,
}: {
  flags: DevFlags;
  engineRef: React.RefObject<GameEngine | null>;
  engineReady: boolean;
}) {
  const [stats, setStats] = useState<RenderStatsSnapshot | null>(null);
  const [refVisible, setRefVisible] = useState(true);
  const [refOpacity, setRefOpacity] = useState(flags.refOpacity);
  const [refFit, setRefFit] = useState<'contain' | 'cover'>('contain');
  const [toast, setToast] = useState<string | null>(null);

  const showToast = (msg: string) => {
    setToast(msg);
    window.setTimeout(() => {
      setToast((cur) => (cur === msg ? null : cur));
    }, 2200);
  };

  // ?stats polling (only active when ?stats is present)
  useEffect(() => {
    if (!flags.stats || !engineReady) return;
    const tick = () => {
      const engine = engineRef.current;
      if (!engine) return;
      setStats(engine.getRenderStats());
    };
    tick();
    const id = window.setInterval(tick, 250);
    return () => window.clearInterval(id);
  }, [engineReady, engineRef, flags.stats]);

  // ?tune lil-gui panel (dynamically imported only when ?tune is present)
  useEffect(() => {
    if (!flags.tune || !engineReady) return;
    const engine = engineRef.current;
    if (!engine) return;

    let disposed = false;
    let gui: GUI | null = null;

    void import('lil-gui').then(({ default: LilGui }) => {
      if (disposed || !engineRef.current) return;
      const eng = engineRef.current;
      const state: VisualTuneState = eng.getTuneState();

      gui = new LilGui({ title: 'Visual Tune', width: 280 });
      gui.domElement.style.zIndex = '60';
      gui.domElement.style.position = 'fixed';
      gui.domElement.style.top = '10px';
      gui.domElement.style.right = '10px';

      const apply = (patch: Partial<VisualTuneState>) => {
        eng.applyTuneState(patch);
      };

      const sunFolder = gui.addFolder('Sun');
      sunFolder
        .add(state, 'sunAzimuthDeg', -180, 180, 0.5)
        .name('Azimuth')
        .onChange((v: number) => apply({ sunAzimuthDeg: v }));
      sunFolder
        .add(state, 'sunElevationDeg', 5, 88, 0.5)
        .name('Elevation')
        .onChange((v: number) => apply({ sunElevationDeg: v }));
      sunFolder
        .add(state, 'sunIntensity', 0, 5, 0.05)
        .name('Intensity')
        .onChange((v: number) => apply({ sunIntensity: v }));
      sunFolder
        .addColor(state, 'sunColor')
        .name('Color')
        .onChange((v: string) => apply({ sunColor: v }));

      const ambientFolder = gui.addFolder('Ambient & Hemi');
      ambientFolder
        .add(state, 'ambientIntensity', 0, 2, 0.02)
        .name('Ambient')
        .onChange((v: number) => apply({ ambientIntensity: v }));
      ambientFolder
        .add(state, 'hemiIntensity', 0, 3, 0.05)
        .name('Hemi')
        .onChange((v: number) => apply({ hemiIntensity: v }));
      ambientFolder
        .addColor(state, 'hemiSkyColor')
        .name('Hemi Sky')
        .onChange((v: string) => apply({ hemiSkyColor: v }));
      ambientFolder
        .addColor(state, 'hemiGroundColor')
        .name('Hemi Ground')
        .onChange((v: string) => apply({ hemiGroundColor: v }));

      const fogFolder = gui.addFolder('Fog');
      fogFolder
        .add(state, 'fogEnabled')
        .name('Enabled')
        .onChange((v: boolean) => apply({ fogEnabled: v }));
      fogFolder
        .addColor(state, 'fogColor')
        .name('Color')
        .onChange((v: string) => apply({ fogColor: v }));
      fogFolder
        .add(state, 'fogNear', 0, 1000, 5)
        .name('Near')
        .onChange((v: number) => apply({ fogNear: v }));
      fogFolder
        .add(state, 'fogFar', 100, 4500, 10)
        .name('Far')
        .onChange((v: number) => apply({ fogFar: v }));

      const toneFolder = gui.addFolder('Tone Mapping');
      toneFolder
        .add(state, 'toneMapping', ['Neutral', 'ACESFilmic', 'Reinhard', 'Linear', 'None'])
        .name('Mode')
        .onChange((v: ToneMappingName) => apply({ toneMapping: v }));
      toneFolder
        .add(state, 'toneMappingExposure', 0.4, 2.2, 0.02)
        .name('Exposure')
        .onChange((v: number) => apply({ toneMappingExposure: v }));

      const colorFolder = gui.addFolder('Colors');
      colorFolder
        .addColor(state, 'skyZenith')
        .name('Sky Zenith')
        .onChange((v: string) => apply({ skyZenith: v }));
      colorFolder
        .addColor(state, 'skyHorizon')
        .name('Sky Horizon')
        .onChange((v: string) => apply({ skyHorizon: v }));
      colorFolder
        .addColor(state, 'terrainTint')
        .name('Terrain Tint')
        .onChange((v: string) => apply({ terrainTint: v }));
      colorFolder
        .addColor(state, 'waterDeep')
        .name('Water Deep')
        .onChange((v: string) => apply({ waterDeep: v }));
      colorFolder
        .addColor(state, 'waterShallow')
        .name('Water Shallow')
        .onChange((v: string) => apply({ waterShallow: v }));
      colorFolder
        .addColor(state, 'dirtRoadTint')
        .name('Dirt Tint')
        .onChange((v: string) => apply({ dirtRoadTint: v }));
      colorFolder
        .addColor(state, 'asphaltRoadTint')
        .name('Asphalt Tint')
        .onChange((v: string) => apply({ asphaltRoadTint: v }));
      colorFolder.close();

      const camFolder = gui.addFolder('Camera');
      camFolder
        .add(state, 'fov', 18, 75, 0.5)
        .name('FOV')
        .onChange((v: number) => apply({ fov: v }));
      camFolder
        .add(state, 'cameraHeight', 12, 160, 1)
        .name('Height')
        .onChange((v: number) => apply({ cameraHeight: v }));
      camFolder
        .add(state, 'cameraDistance', 12, 160, 1)
        .name('Distance')
        .onChange((v: number) => apply({ cameraDistance: v }));

      const actions = {
        copyCam: () => {
          const camStr = formatCamParam(eng.debugGetCameraSpec());
          const snippet = `cam=${camStr}`;
          console.info('[dev:cam]', snippet);
          if (navigator.clipboard?.writeText) {
            void navigator.clipboard.writeText(snippet).then(
              () => showToast(`Disalin: ${snippet}`),
              () => showToast(snippet),
            );
          } else {
            showToast(snippet);
          }
        },
        exportJson: () => {
          const payload = {
            ...eng.getTuneState(),
            cameraSpec: eng.debugGetCameraSpec(),
            camParam: formatCamParam(eng.debugGetCameraSpec()),
          };
          const json = JSON.stringify(payload, null, 2);
          console.info('[dev:tune]', json);
          const blob = new Blob([json], { type: 'application/json' });
          const url = URL.createObjectURL(blob);
          const a = document.createElement('a');
          a.href = url;
          a.download = 'voxel-race-tune.json';
          document.body.appendChild(a);
          a.click();
          a.remove();
          URL.revokeObjectURL(url);
          if (navigator.clipboard?.writeText) {
            void navigator.clipboard.writeText(json).catch(() => undefined);
          }
          showToast('JSON diekspor (voxel-race-tune.json)');
        },
        reset: () => {
          const restored = eng.resetTuneState();
          Object.assign(state, restored);
          gui?.controllersRecursive().forEach((c) => c.updateDisplay());
          showToast('Tune direset ke default');
        },
      };

      const actionFolder = gui.addFolder('Export');
      actionFolder.add(actions, 'copyCam').name('Copy cam= param');
      actionFolder.add(actions, 'exportJson').name('Export JSON');
      actionFolder.add(actions, 'reset').name('Reset Defaults');
    });

    return () => {
      disposed = true;
      gui?.destroy();
    };
  }, [engineReady, engineRef, flags.tune]);

  return (
    <>
      {flags.ref && refVisible && (
        <img
          src="/ref/diorama-ref.jpg"
          alt="Referensi visual diorama"
          style={{
            position: 'fixed',
            inset: 0,
            width: '100vw',
            height: '100vh',
            objectFit: refFit,
            opacity: refOpacity,
            pointerEvents: 'none',
            zIndex: 45,
            userSelect: 'none',
          }}
        />
      )}

      {flags.stats && stats && (
        <div
          className="dev-overlay-ctrl"
          data-testid="dev-stats-overlay"
          style={{
            position: 'fixed',
            top: 10,
            left: 10,
            zIndex: 55,
            pointerEvents: 'none',
            padding: '6px 10px',
            borderRadius: 6,
            background: 'rgba(10, 16, 22, 0.78)',
            color: '#e8f4f8',
            fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
            fontSize: 12,
            lineHeight: 1.45,
            border: '1px solid rgba(255,255,255,0.16)',
            backdropFilter: 'blur(4px)',
          }}
        >
          <div>FPS: <strong>{stats.fps}</strong></div>
          <div>Draws: <strong>{stats.calls}</strong></div>
          <div>Tris: <strong>{stats.triangles.toLocaleString('en-US')}</strong></div>
          <div style={{ opacity: 0.75 }}>{stats.renderWidth}×{stats.renderHeight}</div>
        </div>
      )}

      {flags.ref && (
        <div
          className="dev-overlay-ctrl"
          data-testid="dev-ref-controls"
          style={{
            position: 'fixed',
            bottom: 12,
            left: 12,
            zIndex: 55,
            display: 'flex',
            alignItems: 'center',
            gap: 10,
            padding: '6px 10px',
            borderRadius: 6,
            background: 'rgba(10, 16, 22, 0.82)',
            color: '#eef5f8',
            fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
            fontSize: 12,
            border: '1px solid rgba(255,255,255,0.18)',
          }}
        >
          <label style={{ display: 'flex', alignItems: 'center', gap: 5, cursor: 'pointer' }}>
            <input
              type="checkbox"
              checked={refVisible}
              onChange={(e) => setRefVisible(e.target.checked)}
            />
            Ref
          </label>
          <input
            type="range"
            min={0}
            max={1}
            step={0.01}
            value={refOpacity}
            aria-label="Transparansi referensi"
            onChange={(e) => setRefOpacity(Number(e.target.value))}
            style={{ width: 120 }}
          />
          <span style={{ minWidth: 34, textAlign: 'right' }}>{Math.round(refOpacity * 100)}%</span>
          <button
            type="button"
            onClick={() => setRefFit((prev) => (prev === 'contain' ? 'cover' : 'contain'))}
            style={{
              background: 'rgba(255,255,255,0.12)',
              color: '#eef5f8',
              border: '1px solid rgba(255,255,255,0.2)',
              borderRadius: 4,
              padding: '2px 6px',
              fontSize: 11,
              cursor: 'pointer',
            }}
          >
            {refFit}
          </button>
        </div>
      )}

      {toast && (
        <div
          className="dev-overlay-ctrl"
          style={{
            position: 'fixed',
            bottom: 12,
            right: 12,
            zIndex: 65,
            padding: '6px 10px',
            borderRadius: 6,
            background: 'rgba(12, 24, 32, 0.9)',
            color: '#ffdf7a',
            fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
            fontSize: 12,
            border: '1px solid rgba(255, 223, 122, 0.4)',
          }}
        >
          {toast}
        </div>
      )}
    </>
  );
}
