import gsap from 'gsap';
import type { ClientConfig, MenuItem } from './types';
import { allItems, esc, findItem, heat, money } from './sections/render';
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

/* ---------------- photo viewer ---------------- */

export function setupViewer(cfg: ClientConfig, add: (id: string, from?: Element) => void) {
  const dlg = document.querySelector('[data-viewer]') as HTMLDialogElement | null;
  if (!dlg) return;
  const $ = (k: string) => dlg.querySelector(`[data-view-${k}]`) as HTMLElement;
  const img = $('img') as HTMLImageElement;
  const addBtn = $('add');
  let item: MenuItem | undefined;

  const open = (id: string) => {
    item = findItem(cfg, id);
    if (!item?.photo) return;
    img.src = item.photo;
    img.alt = item.name;
    $('credit').textContent = item.photoCredit ?? '';
    $('kicker').textContent = item.alias ? `a.k.a. “${item.alias}”` : 'Up close';
    $('name').textContent = item.name;
    $('tags').innerHTML = (item.tags ?? []).map((t) => `<span>${esc(t)}</span>`).join('');
    $('desc').textContent = item.desc ?? '';
    $('price').textContent = money(cfg, item.price);
    $('heat').innerHTML = heat(item.heat);
    dlg.showModal();
    if (!reducedMotion) gsap.fromTo(img, { scale: 1.12, opacity: 0 }, { scale: 1, opacity: 1, duration: 0.9, ease: 'expo.out' });
  };

  document.addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest<HTMLElement>('[data-view]');
    if (b) open(b.dataset.view!);
  });
  $('close').addEventListener('click', () => dlg.close());
  dlg.addEventListener('click', (e) => e.target === dlg && dlg.close());
  addBtn.addEventListener('click', () => item && add(item.id, addBtn));
}

export { allItems };
