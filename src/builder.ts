import gsap from 'gsap';
import type { BuilderConfig, ClientConfig, Layer, MenuItem } from './types';
import { esc, money } from './sections/render';
import type { Viewer } from './three/viewer';
import { reducedMotion } from './motion';

export function builderMarkup(cfg: ClientConfig) {
  const b = cfg.menu.builder;
  if (!b) return '';
  return `
  <div class="builder" id="builder" data-cat="builder"${b.verify ? ` data-verify="${esc(b.verify)}"` : ''}>
    <div class="builder__stage">
      <canvas data-builder-canvas aria-label="3D preview of your custom burger"></canvas>
      <span class="builder__layers" data-builder-layers></span>
    </div>
    <div class="builder__panel">
      <p class="kicker">${esc(b.kicker)}</p>
      <h3 class="h3">${esc(b.title)}</h3>
      <p class="builder__sub">${esc(b.sub)}</p>
      <div class="builder__base"><b>${esc(b.base.name)}</b><span>${esc(b.base.desc)}</span><em>${money(cfg, b.base.price)}</em></div>
      <ul class="builder__opts">
        ${b.options
          .map(
            (o) => `<li data-opt="${o.id}">
            <span class="builder__opt"><b>${esc(o.label)}</b><small>+ ${money(cfg, o.price)}</small></span>
            <span class="qty"><button data-opt-dec="${o.id}" aria-label="Remove ${esc(o.label)}">−</button><b data-opt-n="${o.id}">0</b><button data-opt-inc="${o.id}" aria-label="Add ${esc(o.label)}">+</button></span>
          </li>`,
          )
          .join('')}
      </ul>
      <div class="builder__foot">
        <div class="builder__total"><small>Your Don</small><b data-builder-total>${money(cfg, b.base.price)}</b></div>
        <button class="btn btn--ghost btn--sm" data-builder-reset>Reset</button>
        <button class="btn btn--solid btn--sm" data-builder-add>Add to order</button>
      </div>
    </div>
  </div>`;
}

export function assemble(b: BuilderConfig, counts: Record<string, number>): Layer[] {
  const pick = (slot: string) => b.options.filter((o) => o.slot === slot).flatMap((o) => Array<Layer>(counts[o.id] ?? 0).fill(o.layer));
  const patties = [b.base.patty, ...pick('patty')];
  let cheese = b.base.cheese + pick('cheese').length;
  const sauces = pick('sauce');
  const build: Layer[] = ['bun-bottom', sauces.shift() ?? b.base.sauce];
  if (patties.length > 1 || pick('topping').length === 0) build.push('lettuce');
  patties.forEach((p) => {
    build.push(p);
    if (cheese-- > 0) build.push('cheese');
  });
  while (cheese-- > 0) build.push('cheese');
  build.push(...pick('topping'), ...sauces, 'bun-top');
  return build;
}

export function setupBuilder(cfg: ClientConfig, rim: string, addCustom: (item: MenuItem, from?: Element) => void) {
  const b = cfg.menu.builder;
  const root = document.querySelector('.builder') as HTMLElement | null;
  if (!b || !root) return;
  const canvas = root.querySelector('[data-builder-canvas]') as HTMLCanvasElement;
  const totalEl = root.querySelector('[data-builder-total]') as HTMLElement;
  const layersEl = root.querySelector('[data-builder-layers]') as HTMLElement;
  const counts: Record<string, number> = {};

  // three.js loads on demand (separate chunk), as the builder approaches the viewport.
  let viewer: Viewer | null = null;
  let loading = false;
  const load = () => {
    if (loading) return;
    loading = true;
    import('./three/viewer')
      .then(({ Viewer }) => {
        viewer = new Viewer(canvas, { rimColor: rim, maxDPR: 1.5 });
        viewer.camera.position.set(0, 2, 8.8);
        viewer.camera.lookAt(0, -0.3, 0);
        viewer.resize();
        viewer.burger.setBuild(assemble(b, counts), !reducedMotion);
        loop();
      })
      .catch(() => root.classList.add('builder--flat'));
  };
  new IntersectionObserver(([e]) => e.isIntersecting && load(), { rootMargin: '600px 0px' }).observe(root);

  const total = () => b.base.price + b.options.reduce((a, o) => a + o.price * (counts[o.id] ?? 0), 0);
  const describe = () => {
    const parts = b.options.filter((o) => counts[o.id]).map((o) => `${counts[o.id] > 1 ? counts[o.id] + '× ' : ''}${o.label}`);
    return parts.length ? `${b.base.name} + ${parts.join(', ')}` : b.base.name;
  };

  const update = (animate = true) => {
    b.options.forEach((o) => {
      (root.querySelector(`[data-opt-n="${o.id}"]`) as HTMLElement).textContent = String(counts[o.id] ?? 0);
      root.querySelector(`[data-opt="${o.id}"]`)!.classList.toggle('is-on', (counts[o.id] ?? 0) > 0);
    });
    totalEl.textContent = money(cfg, total());
    const build = assemble(b, counts);
    layersEl.textContent = `${build.length} layers`;
    if (viewer) animate && !reducedMotion ? viewer.burger.morph(build) : viewer.burger.setBuild(build, false);
  };

  root.addEventListener('click', (e) => {
    const t = e.target as HTMLElement;
    const inc = t.closest<HTMLElement>('[data-opt-inc]')?.dataset.optInc;
    const dec = t.closest<HTMLElement>('[data-opt-dec]')?.dataset.optDec;
    if (inc) {
      const o = b.options.find((x) => x.id === inc)!;
      const pattyTotal = b.options.filter((x) => x.slot === 'patty').reduce((a, x) => a + (counts[x.id] ?? 0), 0);
      if ((counts[inc] ?? 0) >= o.max || (o.slot === 'patty' && pattyTotal >= 3)) {
        gsap.fromTo(t.closest('li'), { x: -6 }, { x: 0, duration: 0.4, ease: 'elastic.out(1, 0.3)' });
        return;
      }
      counts[inc] = (counts[inc] ?? 0) + 1;
      update();
    } else if (dec && counts[dec]) {
      counts[dec]--;
      update();
    } else if (t.closest('[data-builder-reset]')) {
      Object.keys(counts).forEach((k) => delete counts[k]);
      update();
    } else if (t.closest('[data-builder-add]')) {
      const sig = b.options.map((o) => counts[o.id] ?? 0).join('');
      addCustom({ id: `custom-${sig}`, name: describe(), price: total() }, t.closest('[data-builder-add]')!);
    }
  });

  // Render only while visible.
  let visible = false;
  let rot = 0;
  new IntersectionObserver(([e]) => {
    visible = e.isIntersecting;
    if (visible) {
      viewer?.resize();
      loop();
    }
  }).observe(root);
  const loop = () => {
    if (!visible || !viewer) return;
    requestAnimationFrame(loop);
    if (!reducedMotion) rot += 0.006;
    const bg = viewer.burger;
    bg.root.rotation.set(0.18, -0.6 + rot, 0);
    bg.root.scale.setScalar(Math.min(1.15, 3.3 / Math.max(bg.totalHeight, 1.8)));
    viewer.render();
  };
  window.addEventListener('resize', () => visible && viewer?.resize());
  update(false);
}
