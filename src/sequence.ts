/**
 * Scroll-scrubbed image sequence (the "Apple product page" technique).
 * Frames load in passes (every 8th, then every 4th, 2nd, all) so scrubbing works
 * almost immediately and gets smoother as the rest arrives.
 */
export class FrameSequence {
  readonly images: (HTMLImageElement | null)[];
  private listeners = new Set<() => void>();

  constructor(readonly urls: string[]) {
    this.images = urls.map(() => null);
  }

  get count() {
    return this.urls.length;
  }

  onLoad(cb: () => void) {
    this.listeners.add(cb);
  }

  /** Resolves when the first pass (key frames) is in, then keeps loading in the background. */
  preload(concurrency = 6): Promise<void> {
    const order: number[] = [];
    const seen = new Set<number>();
    for (const step of [8, 4, 2, 1]) {
      for (let i = 0; i < this.count; i += step) if (!seen.has(i)) (seen.add(i), order.push(i));
    }
    const firstPass = order.filter((i) => i % 8 === 0).length;
    let started = 0;
    let done = 0;
    return new Promise((resolveFirst) => {
      const next = () => {
        if (started >= order.length) return;
        const i = order[started++];
        const img = new Image();
        img.decoding = 'async';
        img.onload = img.onerror = () => {
          if (img.naturalWidth) this.images[i] = img;
          done++;
          this.listeners.forEach((l) => l());
          if (done === firstPass) resolveFirst();
          next();
        };
        img.src = this.urls[i];
      };
      for (let k = 0; k < concurrency; k++) next();
      if (!order.length) resolveFirst();
    });
  }

  /** The closest frame that has loaded. */
  nearest(i: number): HTMLImageElement | null {
    i = Math.max(0, Math.min(this.count - 1, Math.round(i)));
    for (let d = 0; d < this.count; d++) {
      const a = this.images[i - d];
      if (a) return a;
      const b = this.images[i + d];
      if (b) return b;
    }
    return null;
  }
}

/** Draws a FrameSequence into a canvas at a given progress (0–1). */
export class SequenceCanvas {
  private ctx: CanvasRenderingContext2D;
  private lastImg: HTMLImageElement | null = null;
  private lastSize = '';
  progress = 0;

  constructor(
    readonly canvas: HTMLCanvasElement,
    readonly seq: FrameSequence,
    readonly opts: { fit: 'cover' | 'contain'; anchorY?: number; range?: [number, number]; scale?: number; anchorX?: number | (() => number); feather?: [number, number, number, number] } = { fit: 'cover' },
  ) {
    this.ctx = canvas.getContext('2d', { alpha: true })!;
    seq.onLoad(() => this.draw(this.progress, true));
    new ResizeObserver(() => this.draw(this.progress, true)).observe(canvas);
  }

  draw(progress: number, force = false) {
    this.progress = progress;
    const [a, b] = this.opts.range ?? [0, 1];
    const p = a + (b - a) * Math.max(0, Math.min(1, progress));
    const img = this.seq.nearest(p * (this.seq.count - 1));
    const rect = this.canvas.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = Math.round(rect.width * dpr);
    const h = Math.round(rect.height * dpr);
    const size = `${w}x${h}`;
    if (!img || !w || !h) return;
    if (!force && img === this.lastImg && size === this.lastSize) return;
    if (size !== this.lastSize) {
      this.canvas.width = w;
      this.canvas.height = h;
      this.lastSize = size;
    }
    this.lastImg = img;
    const ir = img.naturalWidth / img.naturalHeight;
    const cr = w / h;
    const cover = this.opts.fit === 'cover';
    let dw: number, dh: number;
    if (cover ? ir > cr : ir < cr) {
      dh = h;
      dw = h * ir;
    } else {
      dw = w;
      dh = w / ir;
    }
    const k = this.opts.scale ?? 1;
    dw *= k;
    dh *= k;
    const ax = typeof this.opts.anchorX === 'function' ? this.opts.anchorX() : this.opts.anchorX ?? 0.5;
    const dx = (w - dw) * ax;
    const dy = (h - dh) * (this.opts.anchorY ?? 0.5);
    // where the picture sits inside the canvas, so labels can point at parts of it
    this.canvas.parentElement?.style.setProperty('--dy', `${dy / dpr}px`);
    this.canvas.parentElement?.style.setProperty('--dh', `${dh / dpr}px`);
    const ctx = this.ctx;
    ctx.globalCompositeOperation = 'source-over';
    ctx.clearRect(0, 0, w, h);
    ctx.drawImage(img, dx, dy, dw, dh);
    // Feather the image edges so a portrait clip melts into the page instead of ending in a hard box.
    const f = this.opts.feather;
    if (f) {
      ctx.globalCompositeOperation = 'destination-in';
      const x0 = Math.max(dx, 0), x1 = Math.min(dx + dw, w);
      // eased ramps (slow start), so a bright edge in the footage fades out instead of showing as a line
      const ramp = (g: CanvasGradient, a: number, b: number) => {
        a = Math.min(a, 0.49);
        b = Math.min(b, 0.49);
        g.addColorStop(0, a ? 'rgba(0,0,0,0)' : '#000');
        if (a) { g.addColorStop(a * 0.45, 'rgba(0,0,0,0.12)'); g.addColorStop(a * 0.75, 'rgba(0,0,0,0.55)'); }
        g.addColorStop(Math.max(a, 0.001), '#000');
        g.addColorStop(Math.min(1 - b, 0.999), '#000');
        if (b) { g.addColorStop(1 - b * 0.75, 'rgba(0,0,0,0.55)'); g.addColorStop(1 - b * 0.45, 'rgba(0,0,0,0.12)'); }
        g.addColorStop(1, b ? 'rgba(0,0,0,0)' : '#000');
        return g;
      };
      ctx.fillStyle = ramp(ctx.createLinearGradient(Math.max(dx, 0), 0, Math.min(dx + dw, w), 0), f[0], f[1]);
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = ramp(ctx.createLinearGradient(0, Math.max(dy, 0), 0, Math.min(dy + dh, h)), f[2], f[3]);
      ctx.fillRect(0, 0, w, h);
      ctx.globalCompositeOperation = 'source-over';
    }
  }
}
