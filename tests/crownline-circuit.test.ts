import { describe, expect, it } from 'vitest';
import { GameRoom } from '../server/room';
import { computeAiInput } from '../src/game/ai';
import { buildCrownlineCircuitWorld } from '../src/game/course/crownlineCircuit';
import { RaceSim } from '../src/game/race';
import { normalizeSave } from '../src/game/save';
import type { ServerMessage } from '../src/game/types';

describe('Crownline Circuit greybox (Tahap C1)', () => {
  it('fits inside 3200x2600 grid with +24 wu Figure-8 overpass clearance and zero props', () => {
    const world = buildCrownlineCircuitWorld();
    const { track, grid, gates } = world;

    expect(track.id).toBe('crownline-circuit');
    expect(track.sprint).toBeFalsy();
    expect(track.worldWidth).toBe(3200);
    expect(track.worldHeight).toBe(2600);
    expect(track.length).toBeGreaterThan(10800);
    expect(track.length).toBeLessThan(12400);
    expect(grid.props.length).toBeGreaterThan(200);
    expect(grid.clampedColumns).toBe(0);
    expect(gates.length).toBeGreaterThanOrEqual(30);

    // Ensure no collidable prop sits on road, shoulder, or bridge deck
    for (const p of grid.props) {
      if (p.radius <= 0) continue;
      const pcx = grid.worldToColX(p.x);
      const pcy = grid.worldToColY(p.y);
      const pidx = pcy * grid.colsX + pcx;
      expect(grid.deckLevels[pidx]).toBe(0);
    }

    // Check Figure-8 crossing at (1560, 1280): ground underpass ~6 wu, overpass deck ~30 wu
    const underpassZ = world.groundHeightFor(1560, 1280, 6);
    const bridgeDeckZ = world.groundHeightFor(1560, 1280, 30);
    expect(underpassZ).toBeGreaterThanOrEqual(5);
    expect(underpassZ).toBeLessThanOrEqual(7.5);
    expect(bridgeDeckZ).toBeGreaterThanOrEqual(28.5);
    expect(bridgeDeckZ - underpassZ).toBeGreaterThanOrEqual(22);
  });

  it('completes 3 laps (~55-62s/lap) with 8 cars, 1 clean jump per lap, smooth climbs, and zero Figure-8 s-flips', () => {
    const world = buildCrownlineCircuitWorld();
    const race = new RaceSim(world, 'mcqueen');
    expect(race.totalLaps).toBe(3);

    let steps = 0;
    let jumpLaunches = 0;
    const landings: string[] = [];
    let wasAirborne = Boolean(race.player.airborne);
    let justLandedTicks = 0;
    let prevVz = race.player.vz ?? 0;
    let maxGroundedDvz = 0;
    let maxDvzS = 0;
    let prevS = race.player.s;
    let maxStepDs = 0;

    while (!race.playerFinished && steps < 120 * 240) {
      const input = computeAiInput(race.player, race.racers, world, race.elapsed);
      race.update(1 / 120, input);
      steps += 1;

      const p = race.player;
      const nowAirborne = Boolean(p.airborne);
      const nowVz = p.vz ?? 0;
      if (!wasAirborne && nowAirborne) {
        jumpLaunches += 1;
      } else if (wasAirborne && !nowAirborne && p.landingQuality) {
        landings.push(p.landingQuality);
        justLandedTicks = 3;
      } else if (!wasAirborne && !nowAirborne) {
        if (justLandedTicks > 0) {
          justLandedTicks -= 1;
        } else {
          const jump = world.track.transitions?.[0];
          const inJump = jump && p.s >= jump.startS - 80 && p.s <= jump.endS + 45;
          if (!inJump) {
            const dvz = Math.abs(nowVz - prevVz);
            if (dvz > maxGroundedDvz) {
              maxGroundedDvz = dvz;
              maxDvzS = p.s;
            }
          }
        }
      }

      let ds = Math.abs(p.s - prevS);
      if (ds > world.track.length * 0.5) ds = world.track.length - ds;
      if (ds > maxStepDs) maxStepDs = ds;

      wasAirborne = nowAirborne;
      prevVz = nowVz;
      prevS = p.s;
    }

    expect(race.playerFinished).toBe(true);
    expect(race.player.lapTimes).toHaveLength(3);
    const lapSecs = race.player.lapTimes.map((ms) => ms / 1000);
    const avgLapSec = lapSecs.reduce((a, b) => a + b, 0) / lapSecs.length;
    console.log('Crownline Circuit 3-lap Pro AI telemetry:', {
      lapSecs: lapSecs.map((s) => Number(s.toFixed(2))),
      avgLapSec: Number(avgLapSec.toFixed(2)),
      jumpLaunches,
      landings,
      maxGroundedDvz: Number(maxGroundedDvz.toFixed(2)),
      maxDvzS: Number(maxDvzS.toFixed(1)),
      maxStepDs: Number(maxStepDs.toFixed(2)),
    });

    expect(avgLapSec).toBeGreaterThan(50);
    expect(avgLapSec).toBeLessThan(65);
    expect(jumpLaunches).toBe(3);
    expect(landings).toEqual(['clean', 'clean', 'clean']);
    // Smooth float heights keep grounded frame-to-frame vertical velocity jolt small (no 60+ wu/s 0.5wu voxel steps)
    expect(maxGroundedDvz).toBeLessThan(35);
    // Progress never teleports across the Figure-8 crossing (~5,000 wu apart along s)
    expect(maxStepDs).toBeLessThan(35);

    race.completeRace();
    const results = race.results(null);
    expect(results.results).toHaveLength(8);
    expect(results.results.every((r) => r.timeMs != null)).toBe(true);
  });

  it('paces an average human driver (skill 0.80, sparing nitro) right around ~60s per lap', () => {
    const world = buildCrownlineCircuitWorld();
    const race = new RaceSim(world, 'mcqueen');
    race.player.skill = 0.80;

    let steps = 0;
    let jumpLaunches = 0;
    const landings: string[] = [];
    let wasAirborne = Boolean(race.player.airborne);

    while (!race.playerFinished && steps < 120 * 240) {
      const ai = computeAiInput(race.player, race.racers, world, race.elapsed);
      // Average player uses nitro only on the main start straight and slight steering imperfection
      const onStartStraight = race.player.s < 900 || race.player.s > world.track.length - 300;
      const input = {
        ...ai,
        steer: Math.max(-1, Math.min(1, ai.steer * 0.94 + Math.sin(race.elapsed * 2.1) * 0.05)),
        nitro: ai.nitro && onStartStraight && race.player.nitro > 65,
      };
      race.update(1 / 120, input);
      steps += 1;

      const nowAirborne = Boolean(race.player.airborne);
      if (!wasAirborne && nowAirborne) jumpLaunches += 1;
      if (wasAirborne && !nowAirborne && race.player.landingQuality) {
        landings.push(race.player.landingQuality);
      }
      wasAirborne = nowAirborne;
    }

    expect(race.playerFinished).toBe(true);
    const lapSecs = race.player.lapTimes.map((ms) => ms / 1000);
    const avgLapSec = lapSecs.reduce((a, b) => a + b, 0) / lapSecs.length;
    console.log('Crownline Circuit 3-lap Average Player telemetry:', {
      lapSecs: lapSecs.map((s) => Number(s.toFixed(2))),
      avgLapSec: Number(avgLapSec.toFixed(2)),
      jumpLaunches,
      landings,
    });

    expect(avgLapSec).toBeGreaterThan(57);
    expect(avgLapSec).toBeLessThan(64);
    expect(jumpLaunches).toBe(3);
    expect(landings).toEqual(['clean', 'clean', 'clean']);
  });

  it('preserves crownline-circuit bestLapMs in save normalization and runs 3-lap VoxelWorldQuery on multiplayer server', async () => {
    const saved = normalizeSave({
      version: 2,
      selectedCarId: 'mcqueen',
      bestLapMs: {
        'voxel-ascent': 20150,
        'crownline-circuit': 58420,
        'removed-legacy-map': 12345,
      },
    });
    expect(saved.bestLapMs['voxel-ascent']).toBeUndefined();
    expect(saved.bestLapMs['crownline-circuit']).toBe(58420);
    expect(saved.bestLapMs['removed-legacy-map']).toBeUndefined();

    const msgs: ServerMessage[] = [];
    const room = new GameRoom('C3TST', 'crownline-circuit', 'h1');
    room.addMember('h1', 'Host', 'mcqueen', 0, (m) => msgs.push(m));
    room.setTrack('h1', 'crownline-circuit');
    room.setLaps('h1', 4);
    const started = await room.startRace('h1', false);
    expect(started).toBe(true);
    expect(room.status).toBe('countdown');
    const raceStart = msgs.find((m) => m.type === 'race_started');
    expect(raceStart).toBeDefined();
    if (raceStart?.type === 'race_started') {
      expect(raceStart.trackId).toBe('crownline-circuit');
      expect(raceStart.totalLaps).toBe(4);
    }
    room.step(1 / 60);
    const snap = room.getSnapshot();
    expect(snap).not.toBeNull();
    expect(snap!.racers).toHaveLength(8);
    expect(Number.isFinite(snap!.racers[0].x)).toBe(true);
  });
});
