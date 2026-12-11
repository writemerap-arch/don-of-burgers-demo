import cfg from '@client';
import './styles.css';
import { applyTheme } from './themes';
import * as R from './sections/render';
import { FrameSequence } from './sequence';
import { setupSmoothScroll, setupScrollScenes, introReveal, reducedMotion } from './motion';
import { setupOrdering, setupTabs, setupInspector, fillThumbnails } from './menu';
import { builderMarkup, setupBuilder } from './builder';

async function boot() {
  // A client without rendered frames yet falls back to photos.
  if (cfg.sequence && !cfg.sequence.desktop.length) cfg.sequence = undefined;
  if (cfg.sequence && !cfg.sequence.mobile.length) cfg.sequence.mobile = cfg.sequence.desktop;
  const { tokens, colors } = applyTheme(cfg.theme, cfg.themeOverrides);
  document.title = cfg.meta.title;
  document.querySelector('meta[name="description"]')?.setAttribute('content', cfg.meta.description);
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', colors.bg);
  if (new URLSearchParams(location.search).has('review')) document.body.classList.add('review');

  const loader = document.querySelector('[data-loader]') as HTMLElement;
  const loaderLogo = loader.querySelector('.loader__logo') as HTMLElement;
  loaderLogo.innerHTML = cfg.logo.svg ?? `<img src="${cfg.logo.src}" alt="">`;

  const fontsReady = tokens.loadFonts().then(() => Promise.race([document.fonts.ready, new Promise((r) => setTimeout(r, 2500))]));

  const has = (id: (typeof cfg.sections)[number]) => cfg.sections.includes(id);
  const app = document.getElementById('app')!;
  app.innerHTML = [
    R.header(cfg),
    '<main>',
    has('hero') ? R.hero(cfg) : '',
    has('anatomy') ? R.anatomy(cfg) : '',
    has('signatures') ? R.signatures(cfg) : '',
    has('menu') ? R.menu(cfg, builderMarkup(cfg)) : '',
    has('reviews') ? R.reviews(cfg) : '',
    has('visit') ? R.visit(cfg) : '',
    '</main>',
    R.footer(cfg),
    R.tray(cfg),
    R.inspector(),
  ].join('');

  // Scroll video: mobile gets lighter frames.
  const mobile = window.matchMedia('(max-width: 899px)').matches;
  const seq = cfg.sequence ? new FrameSequence(mobile ? cfg.sequence.mobile : cfg.sequence.desktop) : null;
  const firstFrames = seq ? seq.preload() : Promise.resolve();

  // 3D components (inspector, builder, thumbnails) need WebGL.
  const webgl = (() => {
    try {
      return !!document.createElement('canvas').getContext('webgl2');
    } catch {
      return false;
    }
  })();

  setupSmoothScroll();
  setupTabs();
  const { add, addCustom } = setupOrdering(cfg);
  if (webgl) {
    setupInspector(cfg, colors.primary, add);
    fillThumbnails(cfg, colors.primary);
    setupBuilder(cfg, colors.primary, addCustom);
  } else document.querySelectorAll('[data-inspect], .card__note, .builder').forEach((b) => b.remove());

  await Promise.all([fontsReady, firstFrames, new Promise((r) => setTimeout(r, reducedMotion ? 0 : 700))]);
  setupScrollScenes(cfg, seq);

  loader.classList.add('is-done');
  setTimeout(() => loader.remove(), 900);
  introReveal();
}

boot();
