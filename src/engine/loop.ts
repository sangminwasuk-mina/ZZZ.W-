import type { LoopStats } from '../types';

export const FIXED_DT = 1 / 60;
export const MAX_FRAME_DT = 0.05;
export const MAX_STEPS_PER_FRAME = 4;

export interface FrameLoopHooks {
  fixedUpdate(dt: number): void;
  render(alpha: number): void;
  shouldStayAwake(): boolean;
}

/**
 * Fixed-timestep frame loop with on-demand sleep/wake optimization.
 * Stops scheduling requestAnimationFrame completely when the simulation settles.
 */
export class FixedStepLoop {
  static readonly FIXED_DT = FIXED_DT;
  static readonly MAX_FRAME_DT = MAX_FRAME_DT;
  static readonly MAX_STEPS_PER_FRAME = MAX_STEPS_PER_FRAME;

  readonly stats: LoopStats = {
    mode: 'SLEEP',
    fixedHz: 60,
    renderFps: 0,
    simStepsTotal: 0,
    redrawsTotal: 0,
    lastFrameSteps: 0,
  };

  private readonly hooks: FrameLoopHooks;
  private rafId: number | null = null;
  private lastTimestamp = 0;
  private accumulator = 0;
  private needsRender = false;
  private renderedActiveFrame = false;
  private fpsWindowStart = 0;
  private fpsFrameCount = 0;
  private destroyed = false;

  constructor(hooks: FrameLoopHooks) {
    this.hooks = hooks;
    document.addEventListener('visibilitychange', this.handleVisibilityChange);
  }

  wake(forceRender = false): void {
    if (this.destroyed) {
      return;
    }

    if (forceRender) {
      this.needsRender = true;
    }

    if (document.hidden) {
      return;
    }

    if (this.rafId === null) {
      this.stats.mode = 'ACTIVE';
      this.lastTimestamp = 0;
      this.rafId = window.requestAnimationFrame(this.tick);
    }
  }

  destroy(): void {
    if (this.destroyed) {
      return;
    }
    this.destroyed = true;

    if (this.rafId !== null) {
      window.cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }

    document.removeEventListener(
      'visibilitychange',
      this.handleVisibilityChange,
    );

    this.lastTimestamp = 0;
    this.accumulator = 0;
    this.needsRender = false;
    this.renderedActiveFrame = false;
    this.fpsWindowStart = 0;
    this.fpsFrameCount = 0;
    this.stats.mode = 'SLEEP';
    this.stats.renderFps = 0;
    this.stats.lastFrameSteps = 0;
  }

  private readonly handleVisibilityChange = (): void => {
    if (this.destroyed) {
      return;
    }

    if (document.hidden) {
      if (this.rafId !== null) {
        window.cancelAnimationFrame(this.rafId);
        this.rafId = null;
      }
      this.lastTimestamp = 0;
      this.accumulator = 0;
      this.fpsWindowStart = 0;
      this.fpsFrameCount = 0;
      this.stats.mode = 'SLEEP';
      this.stats.renderFps = 0;
      this.stats.lastFrameSteps = 0;
    } else {
      this.wake(true);
    }
  };

  private updateFps(now: number): void {
    if (this.fpsWindowStart === 0) {
      this.fpsWindowStart = now;
      this.fpsFrameCount = 0;
      return;
    }

    this.fpsFrameCount += 1;
    const elapsed = now - this.fpsWindowStart;
    if (elapsed >= 500) {
      this.stats.renderFps = Math.round((this.fpsFrameCount * 1000) / elapsed);
      this.fpsWindowStart = now;
      this.fpsFrameCount = 0;
    } else if (this.stats.renderFps === 0 && elapsed >= 100) {
      this.stats.renderFps = Math.round((this.fpsFrameCount * 1000) / elapsed);
    }
  }

  private readonly tick = (now: number): void => {
    this.rafId = null;

    if (this.destroyed || document.hidden) {
      this.lastTimestamp = 0;
      this.accumulator = 0;
      this.fpsWindowStart = 0;
      this.fpsFrameCount = 0;
      this.stats.mode = 'SLEEP';
      this.stats.renderFps = 0;
      this.stats.lastFrameSteps = 0;
      return;
    }

    let stayAwake = this.hooks.shouldStayAwake();
    let frameDt = 0;

    if (this.lastTimestamp === 0) {
      this.lastTimestamp = now;
      if (stayAwake) {
        frameDt = FIXED_DT;
      }
    } else {
      frameDt = (now - this.lastTimestamp) * 0.001;
      this.lastTimestamp = now;
      if (frameDt < 0) {
        frameDt = 0;
      } else if (frameDt > MAX_FRAME_DT) {
        frameDt = MAX_FRAME_DT;
      }
    }

    let steps = 0;
    if (stayAwake || this.accumulator > 0) {
      this.accumulator += frameDt;
      while (this.accumulator >= FIXED_DT && steps < MAX_STEPS_PER_FRAME) {
        this.hooks.fixedUpdate(FIXED_DT);
        this.accumulator -= FIXED_DT;
        steps += 1;
        stayAwake = this.hooks.shouldStayAwake();
        if (!stayAwake) {
          this.accumulator = 0;
          break;
        }
      }
      if (this.accumulator >= FIXED_DT) {
        this.accumulator = 0;
      }
    }

    this.stats.simStepsTotal += steps;
    this.stats.lastFrameSteps = steps;

    if (!stayAwake) {
      const hadResidual = this.accumulator > 0;
      this.accumulator = 0;
      const shouldRender =
        steps > 0 || this.needsRender || hadResidual || this.renderedActiveFrame;

      this.needsRender = false;
      this.renderedActiveFrame = false;
      this.lastTimestamp = 0;
      this.fpsWindowStart = 0;
      this.fpsFrameCount = 0;
      this.stats.mode = 'SLEEP';
      this.stats.renderFps = 0;

      if (shouldRender) {
        this.stats.redrawsTotal += 1;
        this.hooks.render(1);
      }
      return;
    }

    this.stats.mode = 'ACTIVE';

    const alpha = this.accumulator / FIXED_DT;
    this.needsRender = false;
    this.renderedActiveFrame = true;
    this.stats.redrawsTotal += 1;
    this.updateFps(now);
    this.hooks.render(alpha);

    if (!this.destroyed && !document.hidden && this.rafId === null) {
      this.rafId = window.requestAnimationFrame(this.tick);
    }
  };
}
