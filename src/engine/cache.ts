/**
 * On-demand offscreen canvas cache.
 * Allocates and bakes layers strictly when missing, dirty, or resized.
 */

export type LayerDrawFn = (
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
) => void;

export class LazyLayerCache {
  private canvas: HTMLCanvasElement | null = null;
  private ctx: CanvasRenderingContext2D | null = null;
  private width = 0;
  private height = 0;
  private dirty = true;
  private _buildCount = 0;

  get buildCount(): number {
    return this._buildCount;
  }

  markDirty(): void {
    this.dirty = true;
  }

  ensure(
    pixelWidth: number,
    pixelHeight: number,
    draw: LayerDrawFn,
  ): HTMLCanvasElement {
    const w = Math.max(1, Math.round(pixelWidth));
    const h = Math.max(1, Math.round(pixelHeight));

    if (
      this.canvas !== null &&
      !this.dirty &&
      this.width === w &&
      this.height === h
    ) {
      return this.canvas;
    }

    if (this.canvas === null) {
      const canvas = document.createElement('canvas');
      const ctx = canvas.getContext('2d');
      if (ctx === null) {
        throw new Error('Failed to acquire 2D context for LazyLayerCache');
      }
      this.canvas = canvas;
      this.ctx = ctx;
    }

    const canvas = this.canvas;
    const ctx = this.ctx!;

    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    } else {
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, w, h);
    }

    ctx.save();
    try {
      draw(ctx, w, h);
    } finally {
      ctx.restore();
    }

    this.width = w;
    this.height = h;
    this.dirty = false;
    this._buildCount += 1;

    return canvas;
  }

  dispose(): void {
    if (this.canvas !== null) {
      this.canvas.width = 0;
      this.canvas.height = 0;
    }
    this.canvas = null;
    this.ctx = null;
    this.width = 0;
    this.height = 0;
    this.dirty = true;
  }
}
