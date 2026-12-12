import gsap from 'gsap';
import type { ClientConfig, MenuItem } from './types';
import { esc, money } from './sections/render';
import { reducedMotion } from './motion';

/**
 * Build-your-own: the base burger's photo with an order ticket that
 * "prints" a line for every extra you add, plus a running total.
 */
export function builderMarkup(cfg: ClientConfig) {
  const b = cfg.menu.builder;
  if (!b) return '';
  return `
  <div class="builder" id="builder" data-cat="builder"${b.verify ? ` data-verify="${esc(b.verify)}"` : ''}>
    <div class="builder__stage">
      ${b.base.photo ? `<img class="builder__photo" src="${b.base.photo}" alt="${esc(b.base.name)}" loading="lazy">` : ''}
      <div class="ticket" aria-live="polite">
        <div class="ticket__head"><span>Order ticket</span><span>Nº <b data-ticket-no>0001</b></span></div>
        <ul class="ticket__lines" data-ticket-lines></ul>
        <div class="ticket__total"><span>Total</span><b data-ticket-total>${money(cfg, b.base.price)}</b></div>
        <p class="ticket__foot">Respect the Family</p>
      </div>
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

export function setupBuilder(cfg: ClientConfig, addCustom: (item: MenuItem, from?: Element) => void) {
  const b = cfg.menu.builder;
  const root = document.querySelector('.builder') as HTMLElement | null;
  if (!b || !root) return;
  const totalEl = root.querySelector('[data-builder-total]') as HTMLElement;
  const linesEl = root.querySelector('[data-ticket-lines]') as HTMLElement;
  const ticketTotal = root.querySelector('[data-ticket-total]') as HTMLElement;
  const noEl = root.querySelector('[data-ticket-no]') as HTMLElement;
  noEl.textContent = String(1000 + Math.floor(Math.random() * 8999));
  const counts: Record<string, number> = {};

  const total = () => b.base.price + b.options.reduce((a, o) => a + o.price * (counts[o.id] ?? 0), 0);
  const describe = () => {
    const parts = b.options.filter((o) => counts[o.id]).map((o) => `${counts[o.id] > 1 ? counts[o.id] + '× ' : ''}${o.label}`);
    return parts.length ? `${b.base.name} + ${parts.join(', ')}` : b.base.name;
  };

  const line = (id: string, qty: number, label: string, price: number) =>
    `<li data-line="${id}"><span class="ticket__qty">${qty}×</span><span class="ticket__item">${esc(label)}</span><span class="ticket__price">${money(cfg, price)}</span></li>`;

  /** changed = the option that was just added/removed (its line gets the "print" animation). */
  const update = (changed?: string) => {
    b.options.forEach((o) => {
      (root.querySelector(`[data-opt-n="${o.id}"]`) as HTMLElement).textContent = String(counts[o.id] ?? 0);
      root.querySelector(`[data-opt="${o.id}"]`)!.classList.toggle('is-on', (counts[o.id] ?? 0) > 0);
    });
    linesEl.innerHTML = [
      line('base', 1, b.base.name, b.base.price),
      ...b.options.filter((o) => counts[o.id]).map((o) => line(o.id, counts[o.id], o.label, o.price * counts[o.id])),
    ].join('');
    const t = money(cfg, total());
    totalEl.textContent = t;
    ticketTotal.textContent = t;
    if (reducedMotion || !changed) return;
    const el = linesEl.querySelector(`[data-line="${changed}"]`);
    if (el) gsap.fromTo(el, { x: -14, opacity: 0, backgroundColor: 'rgba(250,172,20,.45)' }, { x: 0, opacity: 1, backgroundColor: 'rgba(250,172,20,0)', duration: 0.7, ease: 'power3.out' });
    gsap.fromTo(ticketTotal, { scale: 1.18 }, { scale: 1, duration: 0.5, ease: 'back.out(3)' });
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
      update(inc);
    } else if (dec && counts[dec]) {
      counts[dec]--;
      update(dec);
    } else if (t.closest('[data-builder-reset]')) {
      Object.keys(counts).forEach((k) => delete counts[k]);
      update();
    } else if (t.closest('[data-builder-add]')) {
      const sig = b.options.map((o) => counts[o.id] ?? 0).join('');
      addCustom({ id: `custom-${sig}`, name: describe(), price: total() }, t.closest('[data-builder-add]')!);
    }
  });

  update();
}
