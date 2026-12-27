export type DevTrackId = 'crownline-circuit';
export type DevSceneId = 'ref';

export interface DevCameraSpec {
  pos: [number, number, number];
  target: [number, number, number];
  fov: number | null;
}

export interface DevFlags {
  stats: boolean;
  s: number | null;
  track: DevTrackId | null;
  scene: DevSceneId | null;
  photo: boolean;
  cam: DevCameraSpec | null;
  ref: boolean;
  refOpacity: number;
  tune: boolean;
}

const VALID_TRACKS: ReadonlySet<string> = new Set<DevTrackId>(['crownline-circuit']);

function parseBoolFlag(params: URLSearchParams, name: string): boolean {
  if (!params.has(name)) return false;
  const raw = params.get(name)?.trim().toLowerCase() ?? '';
  return raw !== '0' && raw !== 'false' && raw !== 'off';
}

function parseNumberParam(params: URLSearchParams, name: string): number | null {
  const raw = params.get(name);
  if (raw === null || raw.trim() === '') return null;
  const n = Number(raw);
  return Number.isFinite(n) ? n : null;
}

export function parseCamParam(raw: string | null): DevCameraSpec | null {
  if (!raw) return null;
  const parts = raw
    .split(',')
    .map((part) => Number(part.trim()));
  if (parts.length !== 6 && parts.length !== 7) return null;
  if (parts.some((n) => !Number.isFinite(n))) return null;
  const fov = parts.length === 7 && parts[6] > 5 && parts[6] < 140 ? parts[6] : null;
  return {
    pos: [parts[0], parts[1], parts[2]],
    target: [parts[3], parts[4], parts[5]],
    fov,
  };
}

export function formatCamParam(spec: DevCameraSpec): string {
  const fmt = (n: number) => Number(n.toFixed(2)).toString();
  const base = [
    fmt(spec.pos[0]),
    fmt(spec.pos[1]),
    fmt(spec.pos[2]),
    fmt(spec.target[0]),
    fmt(spec.target[1]),
    fmt(spec.target[2]),
  ];
  if (spec.fov !== null && Number.isFinite(spec.fov)) {
    base.push(fmt(spec.fov));
  }
  return base.join(',');
}

export function parseDevFlags(search?: string): DevFlags {
  const query =
    search !== undefined
      ? search
      : typeof window !== 'undefined'
        ? window.location.search
        : '';
  const params = new URLSearchParams(query);
  const trackRaw = params.get('track')?.trim() ?? '';
  const track = VALID_TRACKS.has(trackRaw) ? (trackRaw as DevTrackId) : null;
  const sceneRaw = params.get('scene')?.trim().toLowerCase() ?? '';
  const scene: DevSceneId | null = sceneRaw === 'ref' ? 'ref' : null;
  const refOpacityRaw = parseNumberParam(params, 'refOpacity');
  const refOpacity =
    refOpacityRaw !== null ? Math.max(0, Math.min(1, refOpacityRaw)) : 0.45;

  return {
    stats: parseBoolFlag(params, 'stats'),
    s: parseNumberParam(params, 's'),
    track,
    scene,
    photo: parseBoolFlag(params, 'photo'),
    cam: parseCamParam(params.get('cam')),
    ref: parseBoolFlag(params, 'ref'),
    refOpacity,
    tune: parseBoolFlag(params, 'tune'),
  };
}

export function hasAutoLaunchDevFlags(flags: DevFlags): boolean {
  return (
    flags.scene !== null ||
    flags.track !== null ||
    flags.s !== null ||
    flags.photo ||
    flags.cam !== null
  );
}

export function hasAnyDevToolFlags(flags: DevFlags): boolean {
  return (
    flags.stats ||
    flags.scene !== null ||
    flags.track !== null ||
    flags.s !== null ||
    flags.photo ||
    flags.cam !== null ||
    flags.ref ||
    flags.tune
  );
}
