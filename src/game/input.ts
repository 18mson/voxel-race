import type { PlayerInput } from './types';
import { clamp } from './utils';

type TouchAction = 'left' | 'right' | 'brake' | 'nitro' | 'fire' | 'cycle';

const DEADZONE = 0.18;
const TRIGGER_DEADZONE = 0.12;

function isButtonDown(btn: GamepadButton | undefined): boolean {
  return Boolean(btn && (btn.pressed || btn.value > TRIGGER_DEADZONE));
}

export class InputManager {
  private keys = new Set<string>();
  private touch: Record<TouchAction, boolean> = {
    left: false,
    right: false,
    brake: false,
    nitro: false,
    fire: false,
    cycle: false,
  };
  private gamepadSteer = 0;
  private gamepadGas = false;
  private gamepadBrake = false;
  private gamepadNitro = false;
  private gamepadPause = false;
  private prevGamepadPause = false;
  private resetRequested = false;
  private fireRequested = false;
  private cycleRequested = false;
  private steer = 0;
  private pauseRequested = false;
  private gamepadReset = false;
  private prevGamepadReset = false;
  private prevGamepadFire = false;
  private prevGamepadCycle = false;
  lastSource: 'keyboard' | 'touch' | 'gamepad' = 'keyboard';

  setKey(code: string, pressed: boolean, isRepeat = false): void {
    if (pressed && !isRepeat) {
      this.lastSource = 'keyboard';
      if (code === 'KeyE' || code === 'Enter') this.fireRequested = true;
      if (code === 'KeyQ') this.cycleRequested = true;
    }
    if (pressed) this.keys.add(code);
    else this.keys.delete(code);
    if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Space'].includes(code)) {
      if (pressed && isRepeat && code === 'Space') return;
    }
  }

  clearKeys(): void {
    this.keys.clear();
  }

  setTouch(action: TouchAction, pressed: boolean): void {
    const prev = this.touch[action];
    this.touch[action] = pressed;
    if (pressed) {
      this.lastSource = 'touch';
      if (!prev && action === 'fire') this.fireRequested = true;
      if (!prev && action === 'cycle') this.cycleRequested = true;
    }
  }

  /** Marks touch-capable mobile devices so gas runs automatically from race start until a keyboard key takes over. */
  setTouchDevice(enabled: boolean): void {
    if (enabled && this.keys.size === 0) {
      this.lastSource = 'touch';
    } else if (!enabled && this.lastSource === 'touch') {
      this.lastSource = 'keyboard';
    }
  }

  clearTouch(): void {
    this.touch = { left: false, right: false, brake: false, nitro: false, fire: false, cycle: false };
  }

  requestPause(): void {
    this.pauseRequested = true;
  }

  requestReset(): void {
    this.resetRequested = true;
  }

  consumePauseRequest(): boolean {
    if (!this.pauseRequested) return false;
    this.pauseRequested = false;
    return true;
  }

  consumeResetRequest(): boolean {
    if (!this.resetRequested) return false;
    this.resetRequested = false;
    return true;
  }

  update(dt: number): void {
    const pads = typeof navigator !== 'undefined' && navigator.getGamepads ? navigator.getGamepads() : [];
    const pad = Array.from(pads).find((p): p is Gamepad => Boolean(p && p.connected));
    let padSteer = 0;
    this.gamepadGas = false;
    this.gamepadBrake = false;
    this.gamepadNitro = false;
    this.gamepadPause = false;
    this.gamepadReset = false;

    if (pad) {
      const axis = pad.axes[0] ?? 0;
      if (Math.abs(axis) > DEADZONE) {
        padSteer = ((Math.abs(axis) - DEADZONE) / (1 - DEADZONE)) * Math.sign(axis);
      }
      if (pad.buttons[14]?.pressed) padSteer = -1;
      if (pad.buttons[15]?.pressed) padSteer = 1;
      // Blur-style gamepad layout:
      // RT = Gas, LT = Brake/Reverse, X/B = Handbrake/Drift (trail-brake while holding RT),
      // A/RB = Nitro & Fire Power-Up, Y/LB = Cycle Power-Up, Start = Pause, Back/D-Up = Reset.
      this.gamepadGas = isButtonDown(pad.buttons[7]);
      const ltBrake = isButtonDown(pad.buttons[6]);
      const handbrake = Boolean(pad.buttons[2]?.pressed || pad.buttons[1]?.pressed);
      this.gamepadBrake = ltBrake || handbrake;
      const gpNitroOrFire = Boolean(pad.buttons[0]?.pressed || pad.buttons[5]?.pressed);
      this.gamepadNitro = gpNitroOrFire;
      this.gamepadPause = Boolean(pad.buttons[9]?.pressed);
      this.gamepadReset = Boolean(pad.buttons[8]?.pressed || pad.buttons[12]?.pressed);
      const gpCycle = Boolean(pad.buttons[3]?.pressed || pad.buttons[4]?.pressed);
      if (
        padSteer !== 0 ||
        this.gamepadGas ||
        this.gamepadBrake ||
        this.gamepadNitro ||
        gpCycle
      ) {
        this.lastSource = 'gamepad';
      }
      if (this.gamepadPause && !this.prevGamepadPause) this.pauseRequested = true;
      if (this.gamepadReset && !this.prevGamepadReset) this.resetRequested = true;
      if (gpNitroOrFire && !this.prevGamepadFire) this.fireRequested = true;
      if (gpCycle && !this.prevGamepadCycle) this.cycleRequested = true;
      this.prevGamepadPause = this.gamepadPause;
      this.prevGamepadReset = this.gamepadReset;
      this.prevGamepadFire = gpNitroOrFire;
      this.prevGamepadCycle = gpCycle;
      this.gamepadSteer = padSteer;
    } else {
      this.gamepadSteer = 0;
      this.prevGamepadPause = false;
      this.prevGamepadReset = false;
      this.prevGamepadFire = false;
      this.prevGamepadCycle = false;
    }

    const left = this.keys.has('ArrowLeft') || this.keys.has('KeyA') || this.touch.left;
    const right = this.keys.has('ArrowRight') || this.keys.has('KeyD') || this.touch.right;
    let keyboardSteer = (right ? 1 : 0) - (left ? 1 : 0);
    if (this.gamepadSteer !== 0) keyboardSteer = this.gamepadSteer;
    const target = clamp(this.touch.left && this.touch.right ? 0 : keyboardSteer, -1, 1);
    const response = this.lastSource === 'gamepad' ? 18 : 15;
    this.steer += (target - this.steer) * Math.min(1, dt * response);
    if (Math.abs(this.steer) < 0.01) this.steer = 0;
  }

  getInput(): PlayerInput {
    const brake =
      this.keys.has('ArrowDown') ||
      this.keys.has('KeyS') ||
      this.keys.has('Space') ||
      this.touch.brake ||
      this.gamepadBrake;

    const manualGasPressed =
      this.keys.has('ArrowUp') ||
      this.keys.has('KeyW');

    const gas =
      this.lastSource === 'touch'
        ? !brake
        : manualGasPressed || this.gamepadGas;

    const firePowerUp = this.fireRequested;
    const cyclePowerUp = this.cycleRequested;
    this.fireRequested = false;
    this.cycleRequested = false;

    return {
      steer: clamp(this.steer, -1, 1),
      brake,
      nitro:
        this.keys.has('ShiftLeft') ||
        this.keys.has('ShiftRight') ||
        this.touch.nitro ||
        this.gamepadNitro,
      pause: false,
      gas,
      firePowerUp,
      cyclePowerUp,
    };
  }

  get isTouch(): boolean {
    return this.lastSource === 'touch';
  }
}
