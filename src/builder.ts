import gsap from 'gsap';
import type { ClientConfig } from './types';
import { esc, money } from './sections/render';
import { reducedMotion } from './motion';
import { checkSelection, findCatalogItem, groupHint, itemGroups, optKey, orderable } from './shop/pricing';
import type { Catalog } from './shop/types';

/**
 * Build-your-own: one menu item's option groups as a big playful editor, with
 * an order ticket that "prints" a line for every extra. Prices come from the
 * same pricing function as the cart, so the ticket and the bill always agree.
 */
export function builderMarkup(cfg: ClientConfig, catalog: Catalog) {
  const b = cfg.menu.builder;
  const item = b && findCatalogItem(catalog, b.item);
  if (!b || !item || !orderable(catalog, item.id).ok) return '';
  const groups = itemGroups(catalog, item);
  return `
  <div class="builder" id="builder" data-cat="builder"${b.verify ? ` data-verify="${esc(b.verify)}"` : ''}>
    <div class="builder__stage">
      ${item.photo ? `<img class="builder__photo" src="${item.photo}" alt="${esc(item.name)}" loading="lazy">` : ''}
      <div class="ticket" aria-live="polite">
        <div class="ticket__head"><span>Order ticket</span><span>Nº <b data-ticket-no>0001</b></span></div>
        <ul class="ticket__lines" data-ticket-lines></ul>
        <div class="ticket__total"><span>Total</span><b data-ticket-total>${money(cfg, item.price)}</b></div>
        ${b.ticketFoot ? `<p class="ticket__foot">${esc(b.ticketFoot)}</p>` : ''}
      </div>
    </div>
    <div class="builder__panel">
      <p class="kicker">${esc(b.kicker)}</p>
      <h3 class="h3">${esc(b.title)}</h3>
      <p class="builder__sub">${esc(b.sub)}</p>
      <div class="builder__base"><b>${esc(item.name)}</b><span>${esc(item.desc ?? '')}</span><em>${money(cfg, item.price)}</em></div>
      ${groups
        .map(
          (g) => `<fieldset class="builder__grp" data-grp="${g.id}">
        <legend class="builder__group"><b>${esc(g.name)}</b><small data-grp-hint="${g.id}">${esc(groupHint(g))}</small></legend>
        <ul class="builder__opts">
        ${g.options
          .filter((o) => !o.soldOut)
          .map((o) => {
            const k = optKey(g.id, o.id);
            return `<li class="bopt${(o.max ?? 1) > 1 ? ' bopt--multi' : ''}" data-opt="${k}">
            <button type="button" class="bopt__add" data-opt-inc="${k}" aria-label="Add ${esc(o.name)}, ${esc(money(cfg, o.price))}">
              <span class="bopt__name">${esc(o.name)}</span><span class="bopt__price">+ ${money(cfg, o.price)}</span>
              <b class="bopt__n" data-opt-n="${k}" aria-hidden="true">0</b>
            </button>
            ${(o.max ?? 1) > 1 ? `<button type="button" class="bopt__minus" data-opt-dec="${k}" aria-label="Remove one ${esc(o.name)}">−</button>` : ''}
          </li>`;
          })
          .join('')}
        </ul>
      </fieldset>`,
        )
        .join('')}
      <div class="builder__foot">
        <div class="builder__total"><small data-builder-summary>${esc(item.name)}</small><b data-builder-total>${money(cfg, item.price)}</b></div>
        <button type="button" class="btn btn--ghost btn--sm" data-builder-reset hidden>Reset</button>
        <button type="button" class="btn btn--solid btn--sm" data-builder-add>Add to order</button>
      </div>
    </div>
  </div>`;
}

export function setupBuilder(
  cfg: ClientConfig,
  catalog: Catalog,
  addLine: (itemId: string, qty: number, opts: Record<string, number>, note: string, from?: Element) => void,
) {
  const b = cfg.menu.builder;
  const root = document.querySelector('.builder') as HTMLElement | null;
  const item = b && findCatalogItem(catalog, b.item);
  if (!b || !root || !item) return;
  const groups = itemGroups(catalog, item);
  const totalEl = root.querySelector('[data-builder-total]') as HTMLElement;
  const linesEl = root.querySelector('[data-ticket-lines]') as HTMLElement;
  const ticketTotal = root.querySelector('[data-ticket-total]') as HTMLElement;
  (root.querySelector('[data-ticket-no]') as HTMLElement).textContent = String(1000 + Math.floor(Math.random() * 8999));
  let sel: Record<string, number> = {};

  const line = (id: string, qty: number, label: string, price: number) =>
    `<li data-line="${id}"><span class="ticket__qty">${qty}×</span><span class="ticket__item">${esc(label)}</span><span class="ticket__price">${money(cfg, price)}</span></li>`;

  /** changed = the option just added/removed (its line gets the "print" animation) */
  const update = (changed?: string) => {
    const r = checkSelection(catalog, item, sel);
    root.querySelectorAll<HTMLElement>('[data-opt]').forEach((li) => {
      const k = li.dataset.opt!;
      const n = sel[k] ?? 0;
      li.classList.toggle('is-on', n > 0);
      (li.querySelector('[data-opt-n]') as HTMLElement).textContent = n > 1 ? `×${n}` : '✓';
      li.querySelector('.bopt__add')!.setAttribute('aria-pressed', String(n > 0));
    });
    // live "2 of 3" per group, and full groups dim the options you can't add any more
    for (const g of groups) {
      const n = g.options.reduce((a, o) => a + (sel[optKey(g.id, o.id)] ?? 0), 0);
      const hint = root.querySelector(`[data-grp-hint="${g.id}"]`) as HTMLElement;
      hint.textContent = n ? `${n} of ${g.max} chosen` : groupHint(g);
      hint.classList.toggle('is-on', n > 0);
      root.querySelector(`[data-grp="${g.id}"]`)!.classList.toggle('is-full', n >= g.max);
    }
    const extras = r.mods.reduce((a, m) => a + m.qty, 0);
    (root.querySelector('[data-builder-summary]') as HTMLElement).textContent = extras ? `+ ${extras} extra${extras > 1 ? 's' : ''}` : item.name;
    (root.querySelector('[data-builder-reset]') as HTMLElement).hidden = !extras;
    linesEl.innerHTML = [line('base', 1, item.name, item.price), ...r.mods.map((m) => line(optKey(m.group, m.id), m.qty, m.name, m.price * m.qty))].join('');
    const t = money(cfg, item.price + r.extra);
    totalEl.textContent = t;
    ticketTotal.textContent = t;
    if (reducedMotion || !changed) return;
    const el = linesEl.querySelector(`[data-line="${changed}"]`);
    if (el) gsap.fromTo(el, { x: -14, opacity: 0, backgroundColor: 'rgba(250,172,20,.45)' }, { x: 0, opacity: 1, backgroundColor: 'rgba(250,172,20,0)', duration: 0.7, ease: 'power3.out' });
    gsap.fromTo(ticketTotal, { scale: 1.18 }, { scale: 1, duration: 0.5, ease: 'back.out(3)' });
  };

  const shake = (el: Element | null) => el && gsap.fromTo(el, { x: -6 }, { x: 0, duration: 0.4, ease: 'elastic.out(1, 0.3)' });

  root.addEventListener('click', (e) => {
    const t = e.target as HTMLElement;
    const inc = t.closest<HTMLElement>('[data-opt-inc]')?.dataset.optInc;
    const dec = t.closest<HTMLElement>('[data-opt-dec]')?.dataset.optDec;
    if (inc) {
      const [gid, oid] = inc.split(':');
      const g = groups.find((x) => x.id === gid)!;
      const o = g.options.find((x) => x.id === oid)!;
      // pick-once options (a sauce) toggle like chips; stackable ones (patties) add one per tap
      if ((o.max ?? 1) === 1 && sel[inc]) {
        delete sel[inc];
        return update(inc);
      }
      const inGroup = g.options.reduce((a, x) => a + (sel[optKey(g.id, x.id)] ?? 0), 0);
      if ((sel[inc] ?? 0) >= (o.max ?? 1) || inGroup >= g.max) return shake(t.closest('li'));
      sel[inc] = (sel[inc] ?? 0) + 1;
      update(inc);
    } else if (dec && sel[dec]) {
      sel[dec]--;
      if (!sel[dec]) delete sel[dec];
      update(dec);
    } else if (t.closest('[data-builder-reset]')) {
      sel = {};
      update();
    } else if (t.closest('[data-builder-add]')) {
      const r = checkSelection(catalog, item, sel);
      if (r.errors.length) return shake(t);
      addLine(item.id, 1, sel, '', t.closest('[data-builder-add]')!);
      // start fresh for the next one; the "Added" toast has Undo if that was a slip
      sel = {};
      update();
    }
  });

  update();
}
