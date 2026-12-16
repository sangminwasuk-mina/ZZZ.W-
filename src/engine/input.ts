import type { InputSnapshot } from '../types';

const BIT_KEY_W = 1 << 0;
const BIT_KEY_S = 1 << 1;
const BIT_KEY_A = 1 << 2;
const BIT_KEY_D = 1 << 3;
const BIT_KEY_K = 1 << 4;
const BIT_KEY_L = 1 << 5;
const BIT_KEY_E = 1 << 6;

const MASK_MOVE = BIT_KEY_W | BIT_KEY_S | BIT_KEY_A | BIT_KEY_D;

function codeToBit(code: string): number {
  switch (code) {
    case 'KeyW':
      return BIT_KEY_W;
    case 'KeyS':
      return BIT_KEY_S;
    case 'KeyA':
      return BIT_KEY_A;
    case 'KeyD':
      return BIT_KEY_D;
    case 'KeyK':
      return BIT_KEY_K;
    case 'KeyL':
      return BIT_KEY_L;
    case 'KeyE':
      return BIT_KEY_E;
    default:
      return 0;
  }
}

/**
 * Zero-allocation 3D keyboard + mouse input manager with edge-triggered
 * attack (Right Click / K), dash (Left Click / L), skill (E), and wake-on-input.
 */
export class InputManager {
  readonly snapshot: InputSnapshot = {
    moveForward: false,
    moveBackward: false,
    moveLeft: false,
    moveRight: false,
    attackPressed: false,
    dashPressed: false,
    skillPressed: false,
  };

  private readonly target: HTMLElement | Window;
  private readonly onWake: () => void;
  private heldMask = 0;
  private destroyed = false;

  constructor(target: HTMLElement | Window, onWake: () => void) {
    this.target = target;
    this.onWake = onWake;

    window.addEventListener('keydown', this.handleKeyDown);
    window.addEventListener('keyup', this.handleKeyUp);
    window.addEventListener('blur', this.handleBlur);
    this.target.addEventListener('mousedown', this.handleMouseDown);
    this.target.addEventListener('contextmenu', this.handleContextMenu);
  }

  hasActiveInput(): boolean {
    return (
      this.snapshot.moveForward ||
      this.snapshot.moveBackward ||
      this.snapshot.moveLeft ||
      this.snapshot.moveRight ||
      this.snapshot.attackPressed ||
      this.snapshot.dashPressed ||
      this.snapshot.skillPressed
    );
  }

  consumeTransient(): void {
    this.snapshot.attackPressed = false;
    this.snapshot.dashPressed = false;
    this.snapshot.skillPressed = false;
  }

  destroy(): void {
    if (this.destroyed) {
      return;
    }
    this.destroyed = true;

    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    window.removeEventListener('blur', this.handleBlur);
    this.target.removeEventListener('mousedown', this.handleMouseDown);
    this.target.removeEventListener('contextmenu', this.handleContextMenu);

    this.heldMask = 0;
    this.snapshot.moveForward = false;
    this.snapshot.moveBackward = false;
    this.snapshot.moveLeft = false;
    this.snapshot.moveRight = false;
    this.snapshot.attackPressed = false;
    this.snapshot.dashPressed = false;
    this.snapshot.skillPressed = false;
  }

  private syncMoveSnapshot(): void {
    this.snapshot.moveForward = (this.heldMask & BIT_KEY_W) !== 0;
    this.snapshot.moveBackward = (this.heldMask & BIT_KEY_S) !== 0;
    this.snapshot.moveLeft = (this.heldMask & BIT_KEY_A) !== 0;
    this.snapshot.moveRight = (this.heldMask & BIT_KEY_D) !== 0;
  }

  private readonly handleKeyDown = (e: KeyboardEvent): void => {
    const bit = codeToBit(e.code);
    if (bit === 0) {
      return;
    }

    const wasHeld = (this.heldMask & bit) !== 0;

    if ((bit & MASK_MOVE) !== 0) {
      if (e.repeat && wasHeld) {
        return;
      }
      this.heldMask |= bit;
      this.syncMoveSnapshot();
      this.onWake();
      return;
    }

    if (e.repeat || wasHeld) {
      return;
    }

    this.heldMask |= bit;
    if (bit === BIT_KEY_K) {
      this.snapshot.attackPressed = true;
    } else if (bit === BIT_KEY_L) {
      this.snapshot.dashPressed = true;
    } else if (bit === BIT_KEY_E) {
      this.snapshot.skillPressed = true;
    }
    this.onWake();
  };

  private readonly handleKeyUp = (e: KeyboardEvent): void => {
    const bit = codeToBit(e.code);
    if (bit === 0) {
      return;
    }

    this.heldMask &= ~bit;
    if ((bit & MASK_MOVE) !== 0) {
      this.syncMoveSnapshot();
      this.onWake();
    }
  };

  private readonly handleMouseDown = (e: Event): void => {
    const mouseEvent = e as MouseEvent;
    if (mouseEvent.button === 0) {
      this.snapshot.dashPressed = true;
      this.onWake();
    } else if (mouseEvent.button === 2) {
      mouseEvent.preventDefault();
      this.snapshot.attackPressed = true;
      this.onWake();
    }
  };

  private readonly handleContextMenu = (e: Event): void => {
    e.preventDefault();
  };

  private readonly handleBlur = (): void => {
    const hadInput =
      (this.heldMask & MASK_MOVE) !== 0 ||
      this.snapshot.attackPressed ||
      this.snapshot.dashPressed ||
      this.snapshot.skillPressed;
    this.heldMask = 0;
    this.snapshot.moveForward = false;
    this.snapshot.moveBackward = false;
    this.snapshot.moveLeft = false;
    this.snapshot.moveRight = false;
    this.snapshot.attackPressed = false;
    this.snapshot.dashPressed = false;
    this.snapshot.skillPressed = false;
    if (hadInput) {
      this.onWake();
    }
  };
}
