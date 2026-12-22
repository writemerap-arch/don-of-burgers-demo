import cfg from '@client';
import './styles.css';
import { applyTheme } from './themes';
import * as R from './sections/render';
import { FrameSequence } from './sequence';
import { setupFilms } from './films';
import { setupSmoothScroll, setupScrollScenes, introReveal, reducedMotion } from './motion';
import { setupOrdering, setupTabs, setupViewer } from './menu';
import { builderMarkup, setupBuilder } from './builder';
import { setupShowcase } from './showcase';
import { getBackend } from './shop/backend';
import { seedFromConfig } from './shop/seed';
import { lineKey, priceLine } from './shop/pricing';
import type { ShopData } from './shop/types';
import { dealsMarkup, setupShopfront } from './order/ui';
import './order/order.css';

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

  // Online ordering: the menu, posters and settings come from the backend (edited in /admin/)
  let shop: ShopData | null = null;
  const be = cfg.shop ? await getBackend(cfg) : null;
  if (be) {
    shop = await be.loadShop().catch((e) => {
      console.warn('Using the built-in menu:', e);
      const s = seedFromConfig(cfg);
      return { catalog: s.catalog, content: s.content, store: s.store };
    });
    cfg.menu.groups = shop.catalog.groups;
    cfg.menu.categories = shop.catalog.categories
      .filter((c) => !c.hidden)
      .map((c) => ({ ...c, items: c.items.filter((i) => !i.hidden) }))
      .filter((c) => c.items.length);
  }
  const catalog = shop?.catalog ?? { categories: cfg.menu.categories, groups: cfg.menu.groups ?? [] };

  const has = (id: (typeof cfg.sections)[number]) => cfg.sections.includes(id);
  const app = document.getElementById('app')!;
  app.innerHTML = [
    R.header(cfg),
    '<main>',
    has('hero') ? R.hero(cfg) : '',
    has('anatomy') ? R.anatomy(cfg) : '',
    has('signatures') ? R.signatures(cfg) : '',
    has('showcase') ? R.showcase(cfg) : '',
    has('menu') ? R.menu(cfg, builderMarkup(cfg, catalog), shop ? dealsMarkup(cfg, shop) : '') : '',
    has('reviews') ? R.reviews(cfg) : '',
    has('visit') ? R.visit(cfg) : '',
    '</main>',
    R.footer(cfg),
    shop ? '' : R.tray(cfg),
    R.viewer(),
  ].join('');

  // Scroll video: mobile gets lighter frames.
  const mobile = window.matchMedia('(max-width: 899px)').matches;
  const seq = cfg.sequence ? new FrameSequence(mobile ? cfg.sequence.mobile : cfg.sequence.desktop) : null;
  const firstFrames = seq ? seq.preload() : Promise.resolve();

  setupSmoothScroll();
  setupTabs();
  if (be && shop) {
    const front = setupShopfront(cfg, be, shop);
    setupViewer(cfg, (id, from) => front.openItem(id, from));
    setupBuilder(cfg, catalog, front.addLine);
  } else {
    // no online ordering: the simple "call it in" tray
    const { add, addCustom } = setupOrdering(cfg);
    setupViewer(cfg, add);
    setupBuilder(cfg, catalog, (itemId, qty, opts, note, from) => {
      const l = priceLine(catalog, { key: lineKey(itemId, opts, note), itemId, qty, opts, note });
      const extras = l.mods.map((m) => (m.qty > 1 ? `${m.qty}× ${m.name}` : m.name)).join(', ');
      addCustom({ id: `custom-${l.key}`, name: extras ? `${l.name} + ${extras}` : l.name, price: l.unit }, from);
    });
  }
  setupShowcase(cfg);
  setupFilms();

  await Promise.all([fontsReady, firstFrames, new Promise((r) => setTimeout(r, reducedMotion ? 0 : 700))]);
  setupScrollScenes(cfg, seq);

  document.body.classList.remove('is-loading');
  loader.classList.add('is-done');
  setTimeout(() => loader.remove(), 900);
  introReveal();
}

boot();
