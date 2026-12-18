import type { InputSnapshot } from '../types';

const BIT_KEY_W = 1 << 0;
const BIT_KEY_S = 1 << 1;
const BIT_KEY_A = 1 << 2;
const BIT_KEY_D = 1 << 3;
const BIT_KEY_K = 1 << 4;
const BIT_KEY_L = 1 << 5;
const BIT_KEY_E = 1 << 6;
const BIT_KEY_O = 1 << 7;
const BIT_KEY_SPACE = 1 << 8;
const BIT_KEY_R = 1 << 9;

const MASK_MOVE = BIT_KEY_W | BIT_KEY_S | BIT_KEY_A | BIT_KEY_D;
const MAX_LOOK_DELTA = 250;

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
    case 'KeyO':
      return BIT_KEY_O;
    case 'Space':
      return BIT_KEY_SPACE;
    case 'KeyR':
      return BIT_KEY_R;
    default:
      return 0;
  }
}

/**
 * Zero-allocation 3D keyboard + mouse input manager with Pointer Lock mouse look,
 * wheel zoom, edge-triggered attack (Left Click / K) + attackHeld, dash (Right Click / L),
 * skill (E), character swap / parry (Space), lock-on toggle (O), restart (R), and wake-on-input.
 */
export class InputManager {
  readonly snapshot: InputSnapshot = {
    moveForward: false,
    moveBackward: false,
    moveLeft: false,
    moveRight: false,
    attackPressed: false,
    attackHeld: false,
    dashPressed: false,
    skillPressed: false,
    swapPressed: false,
    lockTogglePressed: false,
    restartPressed: false,
    lookDeltaX: 0,
    lookDeltaY: 0,
    zoomDelta: 0,
    pointerLocked: false,
  };

  private readonly target: HTMLElement | Window;
  private readonly onWake: () => void;
  private heldMask = 0;
  private mouseLeftHeld = false;
  private destroyed = false;

  constructor(target: HTMLElement | Window, onWake: () => void) {
    this.target = target;
    this.onWake = onWake;
    this.snapshot.pointerLocked = document.pointerLockElement !== null;

    window.addEventListener('keydown', this.handleKeyDown);
    window.addEventListener('keyup', this.handleKeyUp);
    window.addEventListener('mouseup', this.handleMouseUp);
    window.addEventListener('blur', this.handleBlur);
    window.addEventListener('mousemove', this.handleMouseMove);
    document.addEventListener('pointerlockchange', this.handlePointerLockChange);
    this.target.addEventListener('mousedown', this.handleMouseDown);
    this.target.addEventListener('contextmenu', this.handleContextMenu);
    this.target.addEventListener('wheel', this.handleWheel, { passive: false });
  }

  hasActiveInput(): boolean {
    return (
      this.snapshot.moveForward ||
      this.snapshot.moveBackward ||
      this.snapshot.moveLeft ||
      this.snapshot.moveRight ||
      this.snapshot.attackPressed ||
      this.snapshot.attackHeld ||
      this.snapshot.dashPressed ||
      this.snapshot.skillPressed ||
      this.snapshot.swapPressed ||
      this.snapshot.lockTogglePressed ||
      this.snapshot.restartPressed ||
      this.snapshot.lookDeltaX !== 0 ||
      this.snapshot.lookDeltaY !== 0 ||
      this.snapshot.zoomDelta !== 0
    );
  }

  consumeTransient(): void {
    this.snapshot.attackPressed = false;
    this.snapshot.dashPressed = false;
    this.snapshot.skillPressed = false;
    this.snapshot.swapPressed = false;
    this.snapshot.lockTogglePressed = false;
    this.snapshot.restartPressed = false;
    this.snapshot.lookDeltaX = 0;
    this.snapshot.lookDeltaY = 0;
    this.snapshot.zoomDelta = 0;
  }

  destroy(): void {
    if (this.destroyed) {
      return;
    }
    this.destroyed = true;

    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    window.removeEventListener('mouseup', this.handleMouseUp);
    window.removeEventListener('blur', this.handleBlur);
    window.removeEventListener('mousemove', this.handleMouseMove);
    document.removeEventListener(
      'pointerlockchange',
      this.handlePointerLockChange,
    );
    this.target.removeEventListener('mousedown', this.handleMouseDown);
    this.target.removeEventListener('contextmenu', this.handleContextMenu);
    this.target.removeEventListener('wheel', this.handleWheel);

    this.heldMask = 0;
    this.mouseLeftHeld = false;
    this.snapshot.moveForward = false;
    this.snapshot.moveBackward = false;
    this.snapshot.moveLeft = false;
    this.snapshot.moveRight = false;
    this.snapshot.attackPressed = false;
    this.snapshot.attackHeld = false;
    this.snapshot.dashPressed = false;
    this.snapshot.skillPressed = false;
    this.snapshot.swapPressed = false;
    this.snapshot.lockTogglePressed = false;
    this.snapshot.restartPressed = false;
    this.snapshot.lookDeltaX = 0;
    this.snapshot.lookDeltaY = 0;
    this.snapshot.zoomDelta = 0;
    this.snapshot.pointerLocked = false;
  }

  private syncMoveSnapshot(): void {
    this.snapshot.moveForward = (this.heldMask & BIT_KEY_W) !== 0;
    this.snapshot.moveBackward = (this.heldMask & BIT_KEY_S) !== 0;
    this.snapshot.moveLeft = (this.heldMask & BIT_KEY_A) !== 0;
    this.snapshot.moveRight = (this.heldMask & BIT_KEY_D) !== 0;
  }

  private syncAttackHeld(): void {
    this.snapshot.attackHeld =
      this.mouseLeftHeld || (this.heldMask & BIT_KEY_K) !== 0;
  }

  private readonly handleKeyDown = (e: KeyboardEvent): void => {
    const bit = codeToBit(e.code);
    if (bit === 0) {
      return;
    }

    if (bit === BIT_KEY_SPACE) {
      e.preventDefault();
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
      this.syncAttackHeld();
    } else if (bit === BIT_KEY_L) {
      this.snapshot.dashPressed = true;
    } else if (bit === BIT_KEY_E) {
      this.snapshot.skillPressed = true;
    } else if (bit === BIT_KEY_O) {
      this.snapshot.lockTogglePressed = true;
    } else if (bit === BIT_KEY_SPACE) {
      this.snapshot.swapPressed = true;
    } else if (bit === BIT_KEY_R) {
      this.snapshot.restartPressed = true;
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
    } else if (bit === BIT_KEY_K) {
      this.syncAttackHeld();
      this.onWake();
    }
  };

  private readonly handleMouseDown = (e: Event): void => {
    const mouseEvent = e as MouseEvent;
    if (mouseEvent.button === 0) {
      if (
        !this.snapshot.pointerLocked &&
        this.target instanceof HTMLElement &&
        typeof this.target.requestPointerLock === 'function'
      ) {
        try {
          const maybePromise = this.target.requestPointerLock() as unknown as
            | Promise<void>
            | undefined;
          if (maybePromise && typeof maybePromise.catch === 'function') {
            void maybePromise.catch(() => {});
          }
        } catch {
          // Ignore pointer lock rejection
        }
      }
      this.mouseLeftHeld = true;
      this.syncAttackHeld();
      this.snapshot.attackPressed = true;
      this.onWake();
    } else if (mouseEvent.button === 2) {
      mouseEvent.preventDefault();
      this.snapshot.dashPressed = true;
      this.onWake();
    }
  };

  private readonly handleMouseUp = (e: MouseEvent): void => {
    if (e.button === 0 && this.mouseLeftHeld) {
      this.mouseLeftHeld = false;
      this.syncAttackHeld();
      this.onWake();
    }
  };

  private readonly handleMouseMove = (e: MouseEvent): void => {
    if (!this.snapshot.pointerLocked) {
      return;
    }

    let dx = e.movementX;
    let dy = e.movementY;
    if (dx === 0 && dy === 0) {
      return;
    }

    if (dx > MAX_LOOK_DELTA) {
      dx = MAX_LOOK_DELTA;
    } else if (dx < -MAX_LOOK_DELTA) {
      dx = -MAX_LOOK_DELTA;
    }

    if (dy > MAX_LOOK_DELTA) {
      dy = MAX_LOOK_DELTA;
    } else if (dy < -MAX_LOOK_DELTA) {
      dy = -MAX_LOOK_DELTA;
    }

    this.snapshot.lookDeltaX += dx;
    this.snapshot.lookDeltaY += dy;
    this.onWake();
  };

  private readonly handlePointerLockChange = (): void => {
    this.snapshot.pointerLocked = document.pointerLockElement !== null;
  };

  private readonly handleContextMenu = (e: Event): void => {
    e.preventDefault();
  };

  private readonly handleWheel = (e: Event): void => {
    const wheelEvent = e as WheelEvent;
    wheelEvent.preventDefault();
    const raw = wheelEvent.deltaY / 100;
    if (raw === 0 || Number.isNaN(raw)) {
      return;
    }
    const step = raw > 2 ? 2 : raw < -2 ? -2 : raw;
    this.snapshot.zoomDelta += step;
    this.onWake();
  };

  private readonly handleBlur = (): void => {
    const hadInput =
      (this.heldMask & MASK_MOVE) !== 0 ||
      this.mouseLeftHeld ||
      this.snapshot.attackPressed ||
      this.snapshot.attackHeld ||
      this.snapshot.dashPressed ||
      this.snapshot.skillPressed ||
      this.snapshot.swapPressed ||
      this.snapshot.lockTogglePressed ||
      this.snapshot.restartPressed ||
      this.snapshot.lookDeltaX !== 0 ||
      this.snapshot.lookDeltaY !== 0 ||
      this.snapshot.zoomDelta !== 0;
    this.heldMask = 0;
    this.mouseLeftHeld = false;
    this.snapshot.moveForward = false;
    this.snapshot.moveBackward = false;
    this.snapshot.moveLeft = false;
    this.snapshot.moveRight = false;
    this.snapshot.attackPressed = false;
    this.snapshot.attackHeld = false;
    this.snapshot.dashPressed = false;
    this.snapshot.skillPressed = false;
    this.snapshot.swapPressed = false;
    this.snapshot.lockTogglePressed = false;
    this.snapshot.restartPressed = false;
    this.snapshot.lookDeltaX = 0;
    this.snapshot.lookDeltaY = 0;
    this.snapshot.zoomDelta = 0;
    this.snapshot.pointerLocked = document.pointerLockElement !== null;
    if (hadInput) {
      this.onWake();
    }
  };
}
