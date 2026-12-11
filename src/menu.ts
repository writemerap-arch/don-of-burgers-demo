import gsap from 'gsap';
import type { ClientConfig, MenuItem } from './types';
import { allItems, esc, findItem, money } from './sections/render';
import type { Viewer } from './three/viewer';

const load3D = () => import('./three/viewer');
import { scrollToHash, reducedMotion } from './motion';

/* ---------------- order tray ---------------- */

export function setupOrdering(cfg: ClientConfig) {
  const order = new Map<string, number>();
  const custom = new Map<string, MenuItem>();
  const lookup = (id: string) => findItem(cfg, id) ?? custom.get(id);
  const tray = document.querySelector('[data-tray]') as HTMLElement;
  const list = tray.querySelector('[data-tray-list]') as HTMLElement;
  const count = tray.querySelector('[data-tray-count]') as HTMLElement;
  const total = tray.querySelector('[data-tray-total]') as HTMLElement;
  const toggle = tray.querySelector('[data-tray-toggle]') as HTMLButtonElement;
  const send = tray.querySelector('[data-tray-send]') as HTMLAnchorElement;
  const copy = tray.querySelector('[data-tray-copy]') as HTMLButtonElement;

  const lines = () =>
    [...order.entries()].map(([id, q]) => ({ item: lookup(id)!, q })).filter((l) => l.item);
  const sum = () => lines().reduce((a, l) => a + l.item.price * l.q, 0);
  const text = () =>
    [`Order for ${cfg.name}:`, ...lines().map((l) => `${l.q} × ${l.item.name}: ${money(cfg, l.item.price * l.q)}`), `Total: ${money(cfg, sum())}`].join('\n');

  const render = () => {
    const n = [...order.values()].reduce((a, b) => a + b, 0);
    tray.hidden = n === 0;
    document.body.classList.toggle('has-order', n > 0);
    count.textContent = String(n);
    total.textContent = money(cfg, sum());
    list.innerHTML = lines()
      .map(
        (l) => `<div class="tline"><span>${esc(l.item.name)}</span>
        <span class="qty"><button data-dec="${l.item.id}" aria-label="One less ${esc(l.item.name)}">−</button><b>${l.q}</b><button data-add="${l.item.id}" aria-label="One more ${esc(l.item.name)}">+</button></span>
        <span>${money(cfg, l.item.price * l.q)}</span></div>`,
      )
      .join('') + (cfg.ordering.note ? `<p class="tray__note">${esc(cfg.ordering.note)}</p>` : '');
    send.href =
      cfg.ordering.mode === 'whatsapp'
        ? `https://wa.me/${cfg.ordering.tel.replace(/\D/g, '')}?text=${encodeURIComponent(text())}`
        : `tel:${cfg.ordering.tel}`;
  };

  const add = (id: string, from?: Element) => {
    order.set(id, (order.get(id) ?? 0) + 1);
    render();
    gsap.fromTo(count, { scale: 1.6 }, { scale: 1, duration: 0.5, ease: 'back.out(3)' });
    if (from && !reducedMotion) flyToTray(from, count);
  };

  document.addEventListener('click', (e) => {
    const t = e.target as HTMLElement;
    const addBtn = t.closest<HTMLElement>('[data-add]');
    if (addBtn) return add(addBtn.dataset.add!, addBtn);
    const dec = t.closest<HTMLElement>('[data-dec]');
    if (dec) {
      const id = dec.dataset.dec!;
      const q = (order.get(id) ?? 0) - 1;
      if (q <= 0) order.delete(id);
      else order.set(id, q);
      render();
    }
  });
  toggle.addEventListener('click', () => {
    const open = tray.classList.toggle('is-open');
    toggle.setAttribute('aria-expanded', String(open));
  });
  copy.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(text());
      copy.textContent = 'Copied ✓';
    } catch {
      copy.textContent = 'Copy failed';
    }
    setTimeout(() => (copy.textContent = 'Copy'), 1600);
  });
  render();
  const addCustom = (item: MenuItem, from?: Element) => {
    custom.set(item.id, item);
    add(item.id, from);
  };
  return { add, addCustom };
}

function flyToTray(from: Element, to: Element) {
  const a = from.getBoundingClientRect();
  const b = to.getBoundingClientRect();
  const dot = document.createElement('span');
  dot.className = 'flydot';
  document.body.appendChild(dot);
  gsap.set(dot, { x: a.left + a.width / 2, y: a.top + a.height / 2 });
  gsap.to(dot, { x: b.left + b.width / 2, duration: 0.6, ease: 'power1.inOut' });
  gsap.to(dot, { y: b.top + b.height / 2, duration: 0.6, ease: 'back.in(2)', onComplete: () => dot.remove() });
}

/* ---------------- tabs ---------------- */

export function setupTabs() {
  document.querySelectorAll<HTMLAnchorElement>('a[href^="#"]').forEach((a) =>
    a.addEventListener('click', (e) => {
      const h = a.getAttribute('href')!;
      if (h.length < 2) return;
      e.preventDefault();
      scrollToHash(h);
    }),
  );
}

/* ---------------- 3D thumbnails for items without photos ---------------- */

export function fillThumbnails(cfg: ClientConfig, rim: string) {
  const imgs = [...document.querySelectorAll<HTMLImageElement>('img[data-thumb]')];
  const idle = (cb: () => void) => ('requestIdleCallback' in window ? requestIdleCallback(cb) : setTimeout(cb, 50));
  if (!imgs.length) return;
  load3D().then(({ renderThumbnail }) => {
    const next = () => {
      const img = imgs.shift();
      if (!img) return;
      const it = findItem(cfg, img.dataset.thumb!);
      try {
        if (it?.build) img.src = renderThumbnail(it.build, rim);
      } catch (err) {
        console.warn('thumbnail failed', err);
      }
      idle(next);
    };
    idle(next);
  });
}

/* ---------------- 3D inspector ---------------- */

export function setupInspector(cfg: ClientConfig, rim: string, add: (id: string, from?: Element) => void) {
  const dlg = document.querySelector('[data-inspector]') as HTMLDialogElement;
  const canvas = dlg.querySelector('[data-inspect-canvas]') as HTMLCanvasElement;
  const slider = dlg.querySelector('[data-inspect-explode]') as HTMLInputElement;
  const layersEl = dlg.querySelector('[data-inspect-layers]') as HTMLElement;
  const addBtn = dlg.querySelector('[data-inspect-add]') as HTMLButtonElement;
  let viewer: Viewer | null = null;
  let running = false;
  let item: MenuItem | undefined;
  const rot = { y: -0.5, vy: 0.4, x: 0.25 };
  const explode = { v: 0 };

  const loop = () => {
    if (!running || !viewer) return;
    requestAnimationFrame(loop);
    if (!dragging && !reducedMotion) rot.y += rot.vy * 0.016;
    rot.vy += (0.4 - rot.vy) * 0.02;
    const b = viewer.burger;
    b.explode = explode.v;
    b.root.rotation.set(rot.x, rot.y, 0);
    b.root.scale.setScalar(Math.min(1.1, 3.4 / Math.max(b.totalHeight, 2)));
    viewer.render();
  };

  let dragging = false;
  let lastX = 0;
  canvas.addEventListener('pointerdown', (e) => {
    dragging = true;
    lastX = e.clientX;
    canvas.setPointerCapture(e.pointerId);
  });
  canvas.addEventListener('pointermove', (e) => {
    if (!dragging) return;
    const dx = e.clientX - lastX;
    lastX = e.clientX;
    rot.y += dx * 0.01;
    rot.vy = dx * 0.6;
  });
  canvas.addEventListener('pointerup', () => (dragging = false));
  slider.addEventListener('input', () => gsap.to(explode, { v: Number(slider.value), duration: 0.4 }));

  const open = async (id: string) => {
    item = findItem(cfg, id);
    if (!item?.build) return;
    dlg.showModal();
    if (!viewer) viewer = new (await load3D()).Viewer(canvas, { rimColor: rim, maxDPR: 1.75 });
    viewer.camera.position.set(0, 1.6, 8.5);
    viewer.camera.lookAt(0, 0, 0);
    viewer.resize();
    viewer.setBuild(item.build, !reducedMotion);
    explode.v = 0;
    slider.value = '0';
    (dlg.querySelector('[data-inspect-kicker]') as HTMLElement).textContent = item.alias ? `a.k.a. “${item.alias}”` : 'Inspect';
    (dlg.querySelector('[data-inspect-name]') as HTMLElement).textContent = item.name;
    (dlg.querySelector('[data-inspect-desc]') as HTMLElement).textContent = item.desc ?? '';
    (dlg.querySelector('[data-inspect-price]') as HTMLElement).textContent = money(cfg, item.price);
    layersEl.innerHTML = [...viewer.burger.slots].reverse().map((s) => `<li>${esc(s.label)}</li>`).join('');
    running = true;
    loop();
  };
  const close = () => {
    running = false;
    dlg.close();
  };

  document.addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest<HTMLElement>('[data-inspect]');
    if (b) open(b.dataset.inspect!);
  });
  dlg.querySelector('[data-inspect-close]')!.addEventListener('click', close);
  dlg.addEventListener('click', (e) => {
    if (e.target === dlg) close();
  });
  dlg.addEventListener('close', () => (running = false));
  addBtn.addEventListener('click', () => item && add(item.id, addBtn));
  window.addEventListener('resize', () => running && viewer?.resize());
}

export { allItems };
