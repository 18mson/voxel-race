import { afterEach, describe, expect, it, vi } from 'vitest';
import { InputManager } from '../src/game/input';

interface FakePad {
  id: string;
  index: number;
  connected: boolean;
  mapping: GamepadMappingType;
  axes: number[];
  buttons: { pressed: boolean; touched: boolean; value: number }[];
  timestamp: number;
  vibrationActuator: null;
}

function makePad(overrides: Partial<FakePad> = {}): FakePad {
  const buttons = Array.from({ length: 17 }, () => ({ pressed: false, touched: false, value: 0 }));
  return {
    id: 'Test Pad',
    index: 0,
    connected: true,
    mapping: 'standard',
    axes: [0, 0, 0, 0],
    buttons,
    timestamp: 0,
    vibrationActuator: null,
    ...overrides,
  };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('input manager', () => {
  it('smooths keyboard steering and supports braking and nitro', () => {
    vi.stubGlobal('navigator', { getGamepads: () => [] });
    const input = new InputManager();
    input.setKey('KeyD', true);
    for (let i = 0; i < 45; i += 1) input.update(1 / 60);
    expect(input.getInput().steer).toBeGreaterThan(0.5);
    input.setKey('ShiftLeft', true);
    input.setKey('Space', true);
    expect(input.getInput().nitro).toBe(true);
    expect(input.getInput().brake).toBe(true);
    input.clearKeys();
    for (let i = 0; i < 4; i += 1) input.update(1 / 60);
    expect(input.getInput().steer).toBeLessThan(0.5);
    input.setKey('KeyA', true);
    for (let i = 0; i < 45; i += 1) input.update(1 / 60);
    expect(input.getInput().steer).toBeLessThan(-0.5);
  });

  it('requires manual throttle on desktop keyboard from start, even after releasing gas', () => {
    vi.stubGlobal('navigator', { getGamepads: () => [] });
    const input = new InputManager();
    expect(input.getInput().gas).toBe(false);

    input.setKey('ArrowUp', true);
    expect(input.getInput().gas).toBe(true);

    input.setKey('ArrowUp', false);
    expect(input.getInput().gas).toBe(false);

    input.setKey('KeyW', true);
    expect(input.getInput().gas).toBe(true);
    input.setKey('KeyW', false);
    expect(input.getInput().gas).toBe(false);
  });

  it('auto-accelerates on touch devices from start until brake is held', () => {
    vi.stubGlobal('navigator', { getGamepads: () => [] });
    const input = new InputManager();
    input.setTouchDevice(true);
    expect(input.getInput().gas).toBe(true);

    input.setTouch('brake', true);
    expect(input.getInput().brake).toBe(true);
    expect(input.getInput().gas).toBe(false);

    input.setTouch('brake', false);
    expect(input.getInput().gas).toBe(true);
  });

  it('turns touch controls into the same driving input', () => {
    vi.stubGlobal('navigator', { getGamepads: () => [] });
    const input = new InputManager();
    input.setTouch('left', true);
    for (let i = 0; i < 45; i += 1) input.update(1 / 60);
    expect(input.getInput().steer).toBeLessThan(-0.5);
    input.setTouch('right', true);
    for (let i = 0; i < 15; i += 1) input.update(1 / 60);
    expect(Math.abs(input.getInput().steer)).toBeLessThan(0.1);
  });

  it('maps Blur-style gamepad controls (RT gas, LT brake, X/B handbrake drift, A/RB nitro+fire, Y/LB cycle, Start pause, Back reset)', () => {
    const pad = makePad({ axes: [0.82, 0, 0, 0] });
    // RT analog trigger (buttons[7]) -> gas
    pad.buttons[7] = { pressed: false, touched: true, value: 0.75 };
    vi.stubGlobal('navigator', { getGamepads: () => [null, pad] });
    const input = new InputManager();
    for (let i = 0; i < 60; i += 1) input.update(1 / 60);
    expect(input.getInput().steer).toBeGreaterThan(0.5);
    expect(input.getInput().gas).toBe(true);
    expect(input.getInput().nitro).toBe(false);
    expect(input.getInput().brake).toBe(false);

    // Releasing RT coasts (gas: false)
    pad.buttons[7] = { pressed: false, touched: false, value: 0 };
    input.update(1 / 60);
    expect(input.getInput().gas).toBe(false);

    // LT (buttons[6]) -> brake
    pad.buttons[6] = { pressed: true, touched: true, value: 1 };
    input.update(1 / 60);
    expect(input.getInput().brake).toBe(true);

    // RT + X (buttons[2]) -> handbrake drift (gas + brake)
    pad.buttons[6] = { pressed: false, touched: false, value: 0 };
    pad.buttons[7] = { pressed: true, touched: true, value: 1 };
    pad.buttons[2] = { pressed: true, touched: true, value: 1 };
    input.update(1 / 60);
    const driftSnap = input.getInput();
    expect(driftSnap.gas).toBe(true);
    expect(driftSnap.brake).toBe(true);
    pad.buttons[2] = { pressed: false, touched: false, value: 0 };

    // A (buttons[0]) -> nitro + edge-triggered firePowerUp; Y (buttons[3]) -> edge-triggered cyclePowerUp
    pad.buttons[0] = { pressed: true, touched: true, value: 1 };
    pad.buttons[3] = { pressed: true, touched: true, value: 1 };
    input.update(1 / 60);
    const actionSnap = input.getInput();
    expect(actionSnap.nitro).toBe(true);
    expect(actionSnap.firePowerUp).toBe(true);
    expect(actionSnap.cyclePowerUp).toBe(true);

    // Start (buttons[9]) -> pause edge, Back (buttons[8]) -> reset edge
    expect(input.consumePauseRequest()).toBe(false);
    expect(input.consumeResetRequest()).toBe(false);
    pad.buttons[9] = { pressed: true, touched: true, value: 1 };
    pad.buttons[8] = { pressed: true, touched: true, value: 1 };
    input.update(1 / 60);
    expect(input.consumePauseRequest()).toBe(true);
    expect(input.consumeResetRequest()).toBe(true);
    input.update(1 / 60);
    expect(input.consumePauseRequest()).toBe(false);
    expect(input.consumeResetRequest()).toBe(false);
  });
});
