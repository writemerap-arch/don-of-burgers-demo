import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import Lenis from 'lenis';
import type { ClientConfig } from './types';
import { SequenceCanvas, type FrameSequence } from './sequence';

gsap.registerPlugin(ScrollTrigger);

export const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
export let lenis: Lenis | null = null;

export function setupSmoothScroll() {
  if (reducedMotion) return;
  lenis = new Lenis({ lerp: 0.1, wheelMultiplier: 1 });
  lenis.on('scroll', ScrollTrigger.update);
  gsap.ticker.add((t) => lenis!.raf(t * 1000));
  gsap.ticker.lagSmoothing(0);
}

export function scrollToHash(hash: string) {
  const el = document.querySelector(hash) as HTMLElement | null;
  if (!el) return;
  if (lenis) lenis.scrollTo(el, { offset: -70, duration: 1.4 });
  else el.scrollIntoView({ behavior: reducedMotion ? 'auto' : 'smooth' });
}

export function introReveal() {
  const tl = gsap.timeline({ defaults: { ease: 'power4.out' } });
  tl.from('.hero__title .line > span', { yPercent: 110, duration: 1.1, stagger: 0.09 })
    .from('.hero__eyebrow, .hero__sub, .hero__ctas', { y: 24, opacity: 0, duration: 0.8, stagger: 0.08 }, '-=0.7')
    .from('.nav', { y: -30, opacity: 0, duration: 0.6 }, '-=0.8')
    .from('.hero__word', { opacity: 0, scale: 0.94, duration: 1.4 }, 0)
    .from('.band', { yPercent: 120, duration: 0.8 }, '-=0.9');
  if (reducedMotion) tl.progress(1);
}

/** Wires the scroll story (video frames, callouts, family dossiers) to the page scroll. */
export function setupScrollScenes(cfg: ClientConfig, seq: FrameSequence | null) {
  const nav = document.querySelector('[data-nav]');
  const solid = () => nav?.classList.toggle('is-solid', window.scrollY > 80);
  window.addEventListener('scroll', solid, { passive: true });
  solid();
  setupStoryScenes(cfg, seq);
  setupGenericScenes();
  ScrollTrigger.refresh();
}

function setupGenericScenes() {
  // Generic reveal for headings, panels and menu cards.
  ScrollTrigger.batch('[data-reveal], .card', {
    start: 'top 88%',
    once: true,
    onEnter: (els) => gsap.from(els, { y: 40, opacity: 0, duration: 0.9, stagger: 0.08, ease: 'power3.out', clearProps: 'all' }),
  });


  // Menu tabs follow the category in view.
  document.querySelectorAll<HTMLElement>('[data-cat]').forEach((cat) => {
    ScrollTrigger.create({
      trigger: cat,
      start: 'top 45%',
      end: 'bottom 45%',
      onToggle: (self) => {
        if (!self.isActive) return;
        document.querySelectorAll('[data-tab]').forEach((t) => t.classList.toggle('is-active', (t as HTMLElement).dataset.tab === cat.dataset.cat));
        const active = document.querySelector('.tab.is-active') as HTMLElement | null;
        // measure against the scroller itself: offsetLeft is relative to a positioned ancestor and left the chip cut off
        const row = active?.parentElement;
        if (active && row) row.scrollTo({ left: row.scrollLeft + active.getBoundingClientRect().left - row.getBoundingClientRect().left - 16, behavior: 'smooth' });
      },
    });
  });

  // Orders band (#TheRealBurgers marquee) skews a little with scroll velocity.
  if (!reducedMotion) {
    const band = document.querySelector('.band__track');
    const skew = gsap.quickTo(band, 'skewX', { duration: 0.4 });
    ScrollTrigger.create({ onUpdate: (self) => skew(gsap.utils.clamp(-8, 8, self.getVelocity() / -250)) });
  }

}

function setupStoryScenes(cfg: ClientConfig, seq: FrameSequence | null) {
  const heroShare = cfg.sequence?.heroShare ?? 0.18;
  const hero = document.querySelector('.hero') as HTMLElement | null;
  const anatomy = document.querySelector('.anatomy') as HTMLElement | null;
  const family = document.querySelector('.family') as HTMLElement | null;

  // Hero: the burger starts turning as you scroll away from the headline.
  const heroCanvas = document.querySelector<HTMLCanvasElement>('[data-reel="hero"]');
  if (hero && cfg.sequence?.hero && !reducedMotion)
    gsap.to('.hero__reel', { yPercent: 10, scale: 1.05, ease: 'none', scrollTrigger: { trigger: hero, start: 'top top', end: 'bottom top', scrub: true } });
  if (seq && hero && heroCanvas) {
    const reel = new SequenceCanvas(heroCanvas, seq, { fit: 'cover', anchorY: 0.62, range: [0, heroShare] });
    reel.draw(0, true);
    ScrollTrigger.create({ trigger: hero, start: 'top top', end: 'bottom top', onUpdate: (self) => reel.draw(self.progress) });
    if (!reducedMotion)
      gsap.to('.hero__reel', { yPercent: 12, scale: 1.06, ease: 'none', scrollTrigger: { trigger: hero, start: 'top top', end: 'bottom top', scrub: true } });
  }

  // Anatomy: pinned turntable, callouts take turns.
  const anatCanvas = document.querySelector<HTMLCanvasElement>('[data-reel="anatomy"]');
  if (anatomy) {
    const callouts = gsap.utils.toArray<HTMLElement>('.callout');
    const build = !!cfg.sequence?.build;
    const small = window.matchMedia('(max-width: 899px)').matches;
    const buildOpts = { fit: 'contain' as const, range: [0, 1] as [number, number], ...(small ? { anchorY: 0.5, scale: 1.15 } : { anchorY: 0.5, anchorX: 1.35 }) };
    const reel = seq && anatCanvas ? new SequenceCanvas(anatCanvas, seq, build ? buildOpts : { fit: 'contain', anchorY: 0.5, range: [heroShare, 1], anchorX: 1, feather: [0.42, 0, 0.14, 0.16] }) : null;
    reel?.draw(0, true);
    const tl = gsap.timeline({
      scrollTrigger: {
        trigger: anatomy,
        start: 'top top',
        end: build ? '+=340%' : '+=260%',
        pin: '.anatomy__pin',
        scrub: 0.6,
        onUpdate: (self) => reel?.draw(self.progress),
      },
    });
    tl.fromTo('.anatomy__frame', { scale: build ? 0.96 : 0.88, opacity: 0.4 }, { scale: 1, opacity: 1, duration: build ? 0.05 : 0.15, ease: 'power2.out' }, 0);
    const slot = 0.8 / Math.max(callouts.length, 1);
    callouts.forEach((el, i) => {
      const at = build ? cfg.anatomy.callouts[i].at ?? 0.12 + i * slot : 0.12 + i * slot;
      const quick = build ? 0.04 : slot * 0.35;
      tl.fromTo(el, { opacity: 0, x: el.classList.contains('callout--left') ? 24 : -24 }, { opacity: 1, x: 0, duration: quick }, at);
      // phones have no room beside the burger: one label at a time, under it
      if (build && small && i) tl.to(callouts[i - 1], { opacity: 0, duration: 0.02 }, at - 0.02);
      tl.fromTo(el.querySelector('.callout__line'), { scaleX: 0 }, { scaleX: 1, duration: quick }, at);
    });
    if (build) tl.set({}, {}, 1); // the timeline and the frames share one 0–1 scale
    else tl.to({}, { duration: 0.08 });
  }

  // Family: dossiers + evidence photos change as you scroll.
  if (family) {
    const cards = gsap.utils.toArray<HTMLElement>('.dossier');
    const photos = gsap.utils.toArray<HTMLElement>('.evidence__shot');
    const dots = gsap.utils.toArray<HTMLElement>('.family__dots i');
    let current = 0;
    const activate = (i: number) => {
      if (i === current) return;
      const dir = i > current ? 1 : -1;
      current = i;
      cards.forEach((c, k) => c.classList.toggle('is-active', k === i));
      dots.forEach((c, k) => c.classList.toggle('on', k === i));
      photos.forEach((p, k) => {
        if (k === i) gsap.fromTo(p, { opacity: 0, rotate: dir * 6, y: dir * 40, scale: 0.94 }, { opacity: 1, rotate: (k % 2 ? 2 : -2), y: 0, scale: 1, duration: 0.6, ease: 'power3.out' });
        else gsap.to(p, { opacity: 0, duration: 0.3 });
      });
    };
    ScrollTrigger.create({
      trigger: family,
      start: 'top top',
      end: `+=${cards.length * 60}%`,
      pin: '.family__pin',
      onUpdate: (self) => activate(Math.min(cards.length - 1, Math.floor(self.progress * cards.length))),
    });
  }
}
