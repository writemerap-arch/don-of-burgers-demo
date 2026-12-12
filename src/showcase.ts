/**
 * 3D showcase controller. The section is tall and its stage is sticky; scroll
 * progress drives a short film:
 *   0.00–0.16  the dish turns in, title on screen
 *   0.16–0.42  it splits into layers, each labelled
 *   0.42–0.64  hold: it turns while apart
 *   0.64–0.76  slams back together (with a little squash on impact)
 *   0.78–1.00  beauty shot, price and Add to order
 * Mouse (or a sideways drag on touch) turns it at any point.
 * three.js and the assets load only as the section comes near.
 */
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import type { ClientConfig } from './types';
import { reducedMotion } from './motion';
import type { Relief, ReliefState } from './relief';

const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const seg = (p: number, a: number, b: number) => clamp((p - a) / (b - a));
const easeInOut = (x: number) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);
const easeOut = (x: number) => 1 - Math.pow(1 - x, 3);
const easeIn = (x: number) => x * x * x;
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

function webgl() {
  try {
    const c = document.createElement('canvas');
    return !!(c.getContext('webgl2') || c.getContext('webgl'));
  } catch {
    return false;
  }
}

export function setupShowcase(cfg: ClientConfig) {
  const sc = cfg.showcase;
  const found = document.querySelector<HTMLElement>('.showcase');
  if (!sc || !found) return;
  const section: HTMLElement = found;
  const pin = section.querySelector<HTMLElement>('.showcase__pin')!;
  const canvas = section.querySelector<HTMLCanvasElement>('.showcase__canvas')!;
  const labels = [...section.querySelectorAll<HTMLElement>('.slabel')];
  const steps = [...section.querySelectorAll<HTMLElement>('[data-step]')];
  const word = section.querySelector<HTMLElement>('.showcase__word span');
  const mobile = window.matchMedia('(max-width: 899px)').matches;

  if (!webgl()) {
    section.classList.add('is-fallback');
    return;
  }

  // ---- scroll progress (the stage is CSS-sticky, so no pin spacer to fight with)
  let progress = 0;
  ScrollTrigger.create({
    trigger: section,
    start: 'top top',
    end: 'bottom bottom',
    refreshPriority: -1,
    onUpdate: (self) => (progress = self.progress),
  });

  // ---- pointer: mouse position turns it; on touch, a sideways drag does
  const ptr = { x: 0, y: 0, tx: 0, ty: 0 };
  let drag = 0, dragTarget = 0, dragging = false, lastX = 0;
  pin.addEventListener('pointermove', (e) => {
    if (e.pointerType === 'mouse') {
      const r = pin.getBoundingClientRect();
      ptr.tx = ((e.clientX - r.left) / r.width) * 2 - 1;
      ptr.ty = ((e.clientY - r.top) / r.height) * 2 - 1;
    }
    if (dragging) {
      dragTarget = clamp(dragTarget + (e.clientX - lastX) * (mobile ? 0.35 : 0.2), -26, 26);
      lastX = e.clientX;
    }
  });
  canvas.addEventListener('pointerdown', (e) => {
    dragging = true;
    lastX = e.clientX;
    section.classList.add('is-dragging');
  });
  const stop = () => {
    dragging = false;
    section.classList.remove('is-dragging');
  };
  window.addEventListener('pointerup', stop);
  window.addEventListener('pointercancel', stop);
  pin.addEventListener('pointerleave', () => { ptr.tx = 0; ptr.ty = 0; });

  // ---- load when near, render only while visible
  let relief: Relief | null = null;
  let visible = false, started = false, raf = 0;
  const sizes = { w: 0, h: 0 };
  const resize = () => {
    sizes.w = pin.clientWidth;
    sizes.h = pin.clientHeight;
    relief?.resize(sizes.w, sizes.h);
  };
  window.addEventListener('resize', resize);

  const start = async () => {
    if (started) return;
    started = true;
    const { Relief } = await import('./relief');
    relief = new Relief(canvas, mobile);
    await relief.load(sc.relief.color, sc.relief.depth, sc.relief.meta);
    resize();
    section.classList.add('is-ready');
    if (visible) loop();
  };

  new IntersectionObserver(([e]) => { if (e.isIntersecting) start(); }, { rootMargin: '1200px 0px' }).observe(section);
  new IntersectionObserver(([e]) => {
    visible = e.isIntersecting;
    if (visible && relief && !raf) loop();
  }).observe(section);

  const t0 = performance.now();
  let last = t0;
  let smoothP = 0;
  const state: ReliefState = { explode: 0, yaw: 0, pitch: 6, zoom: 1, shiftX: 0, light: 0, squash: 0 };

  function frame() {
    const now = performance.now();
    const t = (now - t0) / 1000;
    // frame-rate independent easing: k(r) is the share of the way covered this frame
    const dt = Math.min((now - last) / 1000, 0.1);
    last = now;
    const k = (rate: number) => 1 - Math.exp(-rate * dt);
    smoothP = lerp(smoothP, progress, k(7.5));
    const p = smoothP;

    ptr.x = lerp(ptr.x, ptr.tx, k(3.5));
    ptr.y = lerp(ptr.y, ptr.ty, k(3.5));
    if (!dragging) dragTarget = lerp(dragTarget, 0, k(0.6));
    drag = lerp(drag, dragTarget, k(9));

    const enter = easeOut(seg(p, 0, 0.16));
    const apart = easeInOut(seg(p, 0.16, 0.42));
    const back = seg(p, 0.64, 0.76);
    const explode = back > 0 ? 1 - easeIn(back) : apart;
    const impact = seg(p, 0.755, 0.83);
    const outro = easeInOut(seg(p, 0.78, 0.92));
    const hold = seg(p, 0.4, 0.66);
    const sway = reducedMotion ? 0 : Math.sin(t * 0.45) * 5;

    state.explode = explode;
    state.squash = impact > 0 && impact < 1 ? Math.sin(impact * Math.PI) * (1 - impact) * 1.6 : 0;
    state.yaw = clamp(-12 * (1 - enter) + Math.sin(hold * Math.PI * 2) * 10 + sway + ptr.x * 14 + drag, -28, 28);
    state.pitch = 5 + explode * 4 - ptr.y * 4;
    // phones: when apart, step left and back a little so the labels fit on the right
    state.zoom = mobile ? lerp(0.86, 0.94, outro) * lerp(1, 0.86, explode) : lerp(lerp(0.76, 0.82, apart), 0.9, outro);
    state.shiftX = mobile ? -0.19 * explode : lerp(lerp(0.12, 0, apart), 0.17, outro);
    state.light = Math.sin(t * 0.35) * 0.45 + ptr.x * 0.6;

    relief!.update(state, t);
    relief!.render();

    // labels follow their layers
    const show = seg(explode, 0.55, 0.95);
    labels.forEach((el, i) => {
      const side: 'left' | 'right' = mobile ? 'right' : i % 2 ? 'left' : 'right';
      const pt = relief!.project(i, side, sizes.w, sizes.h);
      if (!pt) return;
      const a = clamp(show * 1.6 - i * 0.12);
      el.style.opacity = String(a);
      el.classList.toggle('slabel--left', side === 'left');
      el.style.transform = `translate3d(${pt.x}px, ${pt.y}px, 0) translateX(${(1 - a) * (side === 'left' ? 16 : -16)}px)`;
    });

    section.style.setProperty('--intro', String(1 - seg(p, 0.1, 0.2)));
    section.style.setProperty('--outro', String(outro));
    section.classList.toggle('is-outro', outro > 0.5);
    section.style.setProperty('--shift', `${state.shiftX * 100}%`);
    if (word) word.style.transform = `translate3d(${lerp(8, -14, p)}%, 0, 0)`;
    const step = p < 0.16 ? 0 : p < 0.64 ? 1 : p < 0.78 ? 2 : 3;
    steps.forEach((s, i) => s.classList.toggle('is-on', i === step));
  }

  function loop() {
    if (!visible || !relief) { raf = 0; return; }
    if (!raf) last = performance.now(); // resuming: don't count the time away
    frame();
    raf = requestAnimationFrame(loop);
  }
}
