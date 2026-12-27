import type { Track, TrackId } from '../types';
import { buildCrownlineCircuitTrack } from '../course/crownlineCircuit';

/**
 * Builtin track registry:
 * - `crownline-circuit`: Crownline Circuit (3-lap Figure-8 circuit)
 */
let cachedCircuitTrack: Track | null = null;

export const TRACK_ORDER: TrackId[] = ['crownline-circuit'];

export function isValidTrackId(id: unknown): id is TrackId {
  return id === 'crownline-circuit';
}

export function getTrack(id: TrackId): Track {
  if (id === 'crownline-circuit') {
    if (!cachedCircuitTrack) {
      cachedCircuitTrack = buildCrownlineCircuitTrack();
    }
    return cachedCircuitTrack;
  }
  throw new Error(`Unknown track "${String(id)}"`);
}
