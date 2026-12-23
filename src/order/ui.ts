/**
 * Customer ordering: item sheet (extras, sauces, drink, note), order bar,
 * order drawer (cart → checkout → live order page) and the deals strip.
 */
import gsap from 'gsap';
import type { ClientConfig, MenuItem } from '../types';
import { esc, money } from '../sections/render';
import { lenis, reducedMotion, scrollToHash } from '../motion';
import type { Backend } from '../shop/backend';
import { customerSteps, isOpenOrder, statusLabel } from '../shop/orders';
import { catalogItems, checkSelection, etaMins, etaText, findCatalogItem, groupHint, itemGroups, localNow, normalizePhone, optKey, orderable, storeState } from '../shop/pricing';
import type { CartLine, ModifierGroup, Order, Quote, ShopData } from '../shop/types';
import { Cart } from './state';
import { filmOf, filmTag, setupFilms } from '../films';
import { shrink } from '../shop/image';


type Step = 'cart' | 'checkout' | 'order';

export interface Shopfront {
  cart: Cart;
  openItem(id: string, from?: Element): void;
  addLine(itemId: string, qty: number, opts: Record<string, number>, note: string, from?: Element): void;
}

export function setupShopfront(cfg: ClientConfig, be: Backend, shop: ShopData): Shopfront {
  const cart = new Cart(cfg, shop);
  const $m = (n: number) => money(cfg, n);
  const store = shop.store;
  const tz = store.timezone;
  const clock = (iso: string) => new Date(iso).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', timeZone: tz });

  /* ---------------- shared bits ---------------- */

  document.body.insertAdjacentHTML(
    'beforeend',
    `<div class="toasts" aria-live="polite" data-toasts></div>
    <div class="obar" data-obar hidden><button class="obar__btn" data-open-cart></button></div>
    <dialog class="sheet" data-sheet aria-label="Choose options"></dialog>
    <dialog class="drawer" data-drawer aria-label="Your order"><div class="drawer__panel" data-drawer-panel></div></dialog>`,
  );
  const toasts = document.querySelector('[data-toasts]') as HTMLElement;
  const obar = document.querySelector('[data-obar]') as HTMLElement;
  const sheet = document.querySelector('[data-sheet]') as HTMLDialogElement;
  const drawer = document.querySelector('[data-drawer]') as HTMLDialogElement;
  const panel = drawer.querySelector('[data-drawer-panel]') as HTMLElement;

  // smooth scrolling must stop while a dialog is open, or the page scrolls behind it
  const lock = () => {
    lenis?.stop();
    document.documentElement.classList.add('has-dialog');
  };
  const unlock = () => {
    if (sheet.open || drawer.open) return;
    lenis?.start();
    document.documentElement.classList.remove('has-dialog');
  };
  // a message showing inside a dialog moves out with it instead of vanishing
  const rehost = () => toasts.childElementCount && (drawer.open ? drawer : document.body).appendChild(toasts);
  sheet.addEventListener('close', () => {
    unlock();
    rehost();
  });
  drawer.addEventListener('close', () => {
    unlock();
    if (location.hash.startsWith('#order=')) history.replaceState(null, '', location.pathname + location.search);
    rehost();
    renderBar();
  });
  for (const d of [sheet, drawer]) d.addEventListener('click', (e) => e.target === d && d.close());

  function toast(msg: string, actions: { label: string; run: () => void }[] = [], ms = 4200) {
    // dialogs sit in the browser's top layer: put toasts inside the open one so they show
    const host = sheet.open ? sheet : drawer.open ? drawer : document.body;
    if (toasts.parentElement !== host) host.appendChild(toasts);
    const t = document.createElement('div');
    t.className = 'toast';
    t.innerHTML = `<span>${msg}</span>${actions.map((a, i) => `<button data-i="${i}">${esc(a.label)}</button>`).join('')}`;
    t.addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest<HTMLElement>('button');
      if (!b) return;
      actions[Number(b.dataset.i)].run();
      t.remove();
    });
    toasts.prepend(t);
    while (toasts.children.length > 2) toasts.lastElementChild!.remove();
    setTimeout(() => t.classList.add('is-out'), ms);
    setTimeout(() => t.remove(), ms + 400);
  }

  const modsText = (l: { mods: { name: string; qty: number }[] }) => l.mods.map((m) => (m.qty > 1 ? `${m.qty}× ${m.name}` : m.name)).join(', ');

  /* ---------------- on the menu: badges, sold out ---------------- */

  function paintMenu() {
    document.querySelectorAll<HTMLElement>('[data-incart]').forEach((b) => {
      const n = cart.countOf(b.dataset.incart!);
      b.hidden = n === 0;
      b.textContent = `${n} in order`;
    });
  }

  /* ---------------- item sheet ---------------- */

  let sheetItem: MenuItem | null = null;
  let sel: Record<string, number> = {};
  let qty = 1;
  let editing: CartLine | null = null;
  let touched = false;

  function openItem(id: string, from?: Element, edit?: CartLine) {
    const can = orderable(shop.catalog, id);
    const item = can.item ?? findCatalogItem(shop.catalog, id);
    if (!item) return;
    sheetItem = item;
    editing = edit ?? null;
    sel = { ...(edit?.opts ?? {}) };
    qty = edit?.qty ?? 1;
    touched = false;
    const groups = itemGroups(shop.catalog, item);
    const film = filmOf(cfg, item);
    sheet.innerHTML = `
      <form method="dialog" class="sheet__inner">
        <button class="sheet__close" value="close" aria-label="Close">✕</button>
        ${item.photo ? `<div class="sheet__media"><img src="${item.photo}" alt="${esc(item.name)}">${film ? filmTag(film) : ''}</div>` : ''}
        <div class="sheet__body">
          <h3 class="sheet__name">${esc(item.name)}</h3>
          ${item.alias ? `<p class="sheet__alias">a.k.a. “${esc(item.alias)}”</p>` : ''}
          ${item.desc ? `<p class="sheet__desc">${esc(item.desc)}</p>` : ''}
          <p class="sheet__base">${$m(item.price)}${item.was ? ` <s>${$m(item.was)}</s>` : ''}${!can.ok ? ` · <b class="sheet__out">${esc(can.why ?? '')}</b>` : ''}</p>
          ${groups.map(groupHtml).join('')}
          <label class="sheet__note"><span>Anything we should know? <small>Optional</small></span>
            <textarea maxlength="140" rows="2" placeholder="e.g. no onions, extra crispy" data-note>${esc(edit?.note ?? '')}</textarea></label>
        </div>
        <div class="sheet__foot">
          <span class="qty qty--lg"><button type="button" data-q="-1" aria-label="One less">−</button><b data-qn>${qty}</b><button type="button" data-q="1" aria-label="One more">+</button></span>
          <button type="button" class="btn btn--solid sheet__add" data-sheet-add ${can.ok ? '' : 'disabled'}></button>
        </div>
      </form>`;
    setupFilms(sheet);
    paintSheet();
    lock();
    sheet.showModal();
    (sheet.querySelector('.sheet__body') as HTMLElement).scrollTop = 0;
    if (!reducedMotion) gsap.fromTo(sheet.querySelector('.sheet__inner'), { y: 40, opacity: 0 }, { y: 0, opacity: 1, duration: 0.45, ease: 'expo.out' });
    void from;
  }

  function groupHtml(g: ModifierGroup) {
    const single = g.max === 1;
    return `<fieldset class="ogroup" data-group="${g.id}">
      <legend><b>${esc(g.name)}</b><small>${esc(groupHint(g))}</small>${g.min > 0 ? '<i class="ogroup__req">Required</i>' : ''}</legend>
      <p class="ogroup__err" data-gerr="${g.id}" hidden></p>
      ${g.options
        .map((o) => {
          const k = optKey(g.id, o.id);
          const price = o.price ? `+ ${$m(o.price)}` : 'Free';
          const many = (o.max ?? 1) > 1;
          return `<div class="opt${o.soldOut ? ' is-out' : ''}" data-opt="${k}">
            <button type="button" class="opt__pick" data-pick="${k}" ${o.soldOut ? 'disabled' : ''} role="${single ? 'radio' : 'checkbox'}" aria-checked="false">
              <i class="opt__box${single ? ' opt__box--round' : ''}" aria-hidden="true"></i>
              <span class="opt__name">${esc(o.name)}${o.soldOut ? ' <em>Sold out</em>' : ''}</span>
              <span class="opt__price">${price}</span>
            </button>
            ${many ? `<span class="qty opt__qty" data-oq="${k}" hidden><button type="button" data-od="${k}" aria-label="One less ${esc(o.name)}">−</button><b data-on="${k}">0</b><button type="button" data-oi="${k}" aria-label="One more ${esc(o.name)}">+</button></span>` : ''}
          </div>`;
        })
        .join('')}
    </fieldset>`;
  }

  function paintSheet() {
    if (!sheetItem) return;
    const groups = itemGroups(shop.catalog, sheetItem);
    const r = checkSelection(shop.catalog, sheetItem, sel);
    for (const g of groups) {
      const total = g.options.reduce((a, o) => a + (sel[optKey(g.id, o.id)] ?? 0), 0);
      for (const o of g.options) {
        const k = optKey(g.id, o.id);
        const n = sel[k] ?? 0;
        const row = sheet.querySelector(`[data-opt="${k}"]`) as HTMLElement;
        row.classList.toggle('is-on', n > 0);
        row.querySelector('[data-pick]')!.setAttribute('aria-checked', String(n > 0));
        const full = n === 0 && total >= g.max && g.max > 1;
        row.classList.toggle('is-full', full);
        const oq = row.querySelector<HTMLElement>('[data-oq]');
        if (oq) {
          oq.hidden = n === 0;
          oq.querySelector('[data-on]')!.textContent = String(n);
          (oq.querySelector('[data-oi]') as HTMLButtonElement).disabled = n >= (o.max ?? 1) || total >= g.max;
        }
      }
      const err = sheet.querySelector(`[data-gerr="${g.id}"]`) as HTMLElement;
      const msg = r.groupErrors[g.id];
      err.hidden = !(touched && msg);
      err.textContent = msg ?? '';
      const fs = sheet.querySelector(`[data-group="${g.id}"]`) as HTMLElement;
      fs.classList.toggle('has-err', !!(touched && msg));
      const sm = fs.querySelector('legend small') as HTMLElement;
      sm.textContent = g.max > 1 && total >= g.max ? `${groupHint(g)} · all picked` : groupHint(g);
    }
    (sheet.querySelector('[data-qn]') as HTMLElement).textContent = String(qty);
    const unit = sheetItem.price + r.extra;
    const btn = sheet.querySelector('[data-sheet-add]') as HTMLButtonElement;
    if (!btn.disabled) btn.innerHTML = `${editing ? 'Update' : `Add ${qty}`} <span>·</span> ${$m(unit * qty)}`;
    else btn.textContent = 'Not available';
  }

  sheet.addEventListener('click', (e) => {
    const t = e.target as HTMLElement;
    if (!sheetItem) return;
    const groups = itemGroups(shop.catalog, sheetItem);
    const find = (k: string) => {
      const [gid, oid] = k.split(':');
      const g = groups.find((x) => x.id === gid)!;
      return { g, o: g.options.find((x) => x.id === oid)! };
    };
    const groupTotal = (g: ModifierGroup) => g.options.reduce((a, o) => a + (sel[optKey(g.id, o.id)] ?? 0), 0);
    const bump = (el: Element | null) => el && !reducedMotion && gsap.fromTo(el, { x: -6 }, { x: 0, duration: 0.4, ease: 'elastic.out(1, 0.3)' });

    const pick = t.closest<HTMLElement>('[data-pick]')?.dataset.pick;
    const inc = t.closest<HTMLElement>('[data-oi]')?.dataset.oi;
    const dec = t.closest<HTMLElement>('[data-od]')?.dataset.od;
    if (pick) {
      const { g, o } = find(pick);
      const n = sel[pick] ?? 0;
      if (g.max === 1) {
        // radio: choosing one clears the others; tapping the chosen one clears it if optional
        g.options.forEach((x) => delete sel[optKey(g.id, x.id)]);
        if (!n || g.min > 0) sel[pick] = 1;
      } else if (n > 0) delete sel[pick];
      else {
        if (groupTotal(g) >= g.max) {
          bump(t.closest('.ogroup'));
          toast(`Up to ${g.max} ${g.name.toLowerCase()}`);
          return;
        }
        sel[pick] = 1;
      }
    } else if (inc) {
      const { g, o } = find(inc);
      if ((sel[inc] ?? 0) >= (o.max ?? 1) || groupTotal(g) >= g.max) return bump(t.closest('.opt'));
      sel[inc] = (sel[inc] ?? 0) + 1;
    } else if (dec) {
      sel[dec] = Math.max(0, (sel[dec] ?? 0) - 1);
      if (!sel[dec]) delete sel[dec];
    } else if (t.closest('[data-q]')) {
      qty = Math.max(1, Math.min(50, qty + Number(t.closest<HTMLElement>('[data-q]')!.dataset.q)));
    } else if (t.closest('[data-sheet-add]')) {
      touched = true;
      const r = checkSelection(shop.catalog, sheetItem, sel);
      if (Object.keys(r.groupErrors).length) {
        paintSheet();
        const first = sheet.querySelector('.ogroup.has-err') as HTMLElement | null;
        first?.scrollIntoView({ behavior: reducedMotion ? 'auto' : 'smooth', block: 'center' });
        bump(first);
        return;
      }
      const note = (sheet.querySelector('[data-note]') as HTMLTextAreaElement).value;
      const item = sheetItem;
      if (editing) {
        cart.replace(editing.key, qty, sel, note);
        sheet.close();
        toast(`Updated <b>${esc(item.name)}</b>`);
      } else {
        sheet.close();
        addLine(item.id, qty, sel, note, t);
      }
      return;
    } else return;
    paintSheet();
  });

  function addLine(itemId: string, n: number, opts: Record<string, number>, note: string, from?: Element) {
    const item = findCatalogItem(shop.catalog, itemId);
    if (!item) return;
    const before = structuredClone(cart.lines);
    cart.add(itemId, n, opts, note);
    if (from && !reducedMotion) flyTo(from);
    if (drawer.open) return; // they can see it land in the list
    toast(`Added <b>${n > 1 ? `${n}× ` : ''}${esc(item.name)}</b>`, [
      {
        label: 'Undo',
        run: () => {
          cart.lines = before;
          cart.changed();
        },
      },
      { label: 'View order', run: () => openDrawer('cart') },
    ]);
  }

  function flyTo(from: Element) {
    const target = obar.hidden ? null : obar.querySelector('.obar__count');
    if (!target) return;
    const a = from.getBoundingClientRect();
    const b = target.getBoundingClientRect();
    const dot = document.createElement('span');
    dot.className = 'flydot';
    document.body.appendChild(dot);
    gsap.set(dot, { x: a.left + a.width / 2, y: a.top + a.height / 2 });
    gsap.to(dot, { x: b.left + b.width / 2, duration: 0.6, ease: 'power1.inOut' });
    gsap.to(dot, { y: b.top + b.height / 2, duration: 0.6, ease: 'back.in(2)', onComplete: () => dot.remove() });
  }

  /** "+" on the menu: burgers (and anything with a required choice) open the sheet, sides go straight in */
  function quickOrOpen(id: string, from: Element) {
    const hit = catalogItems(shop.catalog).find((x) => x.item.id === id);
    if (!hit) return;
    const can = orderable(shop.catalog, id);
    if (!can.ok) return toast(`${esc(hit.item.name)} ${esc(can.why ?? '')}`);
    const groups = itemGroups(shop.catalog, hit.item);
    if (hit.category.layout === 'cards' || groups.some((g) => g.min > 0)) openItem(id, from);
    else addLine(id, 1, {}, '', from);
  }

  /* ---------------- order bar ---------------- */

  let liveOrder: Order | null = null;

  function renderBar() {
    const n = cart.count();
    const btn = obar.querySelector('button') as HTMLButtonElement;
    const showOrder = !n && liveOrder && isOpenOrder(liveOrder);
    obar.hidden = drawer.open || (!n && !showOrder);
    document.body.classList.toggle('has-obar', !obar.hidden);
    if (n) {
      const q = cart.quote();
      btn.dataset.openCart = '';
      delete btn.dataset.track;
      btn.innerHTML = `<span class="obar__count">${n}</span><span class="obar__label">View order</span><span class="obar__total">${$m(q.subtotal - q.discount + q.delivery + q.tax)}</span>`;
    } else if (showOrder && liveOrder) {
      btn.dataset.track = '';
      delete btn.dataset.openCart;
      btn.innerHTML = `<span class="obar__count obar__count--live" aria-hidden="true">●</span><span class="obar__label">Order #${liveOrder.no} · ${esc(statusLabel(liveOrder))}</span><span class="obar__total">Track</span>`;
    }
  }

  obar.addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest('button');
    if (!b) return;
    if ('track' in b.dataset && liveOrder) openOrder(liveOrder.id, liveOrder.token);
    else openDrawer('cart');
  });

  /* ---------------- drawer ---------------- */

  let step: Step = 'cart';
  let order: Order | null = null;
  let orderErr = '';
  let placing = false;
  let errors: string[] = [];
  let fieldErr: Record<string, string> = {};
  let couponFail = '';

  function openDrawer(s: Step) {
    step = s;
    errors = [];
    fieldErr = {};
    toasts.replaceChildren();
    renderDrawer();
    if (!drawer.open) {
      lock();
      drawer.showModal();
      if (!reducedMotion) gsap.fromTo(panel, { x: window.innerWidth > 700 ? 60 : 0, y: window.innerWidth > 700 ? 0 : 60, opacity: 0 }, { x: 0, y: 0, opacity: 1, duration: 0.45, ease: 'expo.out' });
    }
    renderBar();
  }

  const head = (title: string, back?: Step) => `
    <header class="drawer__head">
      ${back ? `<button class="drawer__back" data-step="${back}" aria-label="Back">←</button>` : ''}
      <h2>${title}</h2>
      <button class="drawer__close" data-close aria-label="Close">✕</button>
    </header>`;

  const st = () => storeState(store);

  function bill(q: Quote, compact = false) {
    const zone = store.zones.find((z) => z.id === cart.zoneId);
    const deliveryRow =
      cart.type === 'pickup'
        ? ''
        : `<div><span>Delivery${zone ? ` · ${esc(zone.name)}` : ''}</span><span>${!zone ? '<em>Choose area</em>' : q.delivery === 0 ? '<b class="free">Free</b>' : $m(q.delivery)}</span></div>`;
    return `<div class="bill${compact ? ' bill--compact' : ''}">
      <div><span>Subtotal</span><span>${$m(q.subtotal)}</span></div>
      ${deliveryRow}
      ${q.discount ? `<div class="bill__save"><span>Discount · ${esc(q.coupon?.code ?? '')}</span><span>− ${$m(q.discount)}</span></div>` : ''}
      ${q.tax ? `<div><span>${esc(store.tax.label)} ${store.tax.rate}%</span><span>${$m(q.tax)}</span></div>` : ''}
      <div class="bill__total"><span>Total</span><span>${$m(q.total)}</span></div>
      ${store.tax.rate > 0 && store.tax.inclusive ? `<p class="bill__note">Prices include ${esc(store.tax.label)}.</p>` : ''}
    </div>`;
  }

  function hints(q: Quote) {
    const zone = store.zones.find((z) => z.id === cart.zoneId);
    const out: string[] = [];
    if (cart.type === 'delivery' && zone && q.toMinimum > 0)
      out.push(`<div class="hint hint--warn"><p>Add <b>${$m(q.toMinimum)}</b> more to order delivery to ${esc(zone.name)} (minimum ${$m(zone.minOrder)}).</p><i style="--p:${Math.min(1, q.subtotal / zone.minOrder)}"></i></div>`);
    else if (cart.type === 'delivery' && q.toFreeDelivery > 0 && q.toFreeDelivery < store.freeDeliveryOver * 0.6)
      out.push(`<div class="hint"><p>Add <b>${$m(q.toFreeDelivery)}</b> more for free delivery.</p><i style="--p:${q.subtotal / store.freeDeliveryOver}"></i></div>`);
    return out.join('');
  }

  function typeSwitch() {
    const t = store.orderTypes;
    const zoneOpts = store.zones
      .map((z) => `<option value="${z.id}" ${z.id === cart.zoneId ? 'selected' : ''}>${esc(z.name)} · ${z.fee ? $m(z.fee) : 'free'} · ${etaText(store, 'delivery', z.id)}</option>`)
      .join('');
    return `${
      t.delivery && t.pickup
        ? `<div class="seg" role="radiogroup" aria-label="Delivery or pickup">
        <button role="radio" aria-checked="${cart.type === 'delivery'}" data-type="delivery">Delivery</button>
        <button role="radio" aria-checked="${cart.type === 'pickup'}" data-type="pickup">Pickup</button></div>`
        : `<p class="seg-one">${t.delivery ? 'Delivery only' : 'Pickup only'}</p>`
    }
    ${
      cart.type === 'delivery'
        ? `<label class="field${fieldErr.zone ? ' has-err' : ''}"><span>Deliver to</span><select data-zone><option value="">Choose your area</option>${zoneOpts}</select>${fieldErr.zone ? `<em>${fieldErr.zone}</em>` : ''}</label>`
        : `<p class="pickup-note">Pick up from ${esc(cfg.visit.address[0])}. Ready in about ${etaMins(store, 'pickup')} min.</p>`
    }`;
  }

  function cartStep() {
    const q = cart.quote();
    const s = st();
    if (!cart.lines.length) {
      return `${head('Your order')}<div class="drawer__body drawer__empty">
        <p class="drawer__emptyicon" aria-hidden="true">🍔</p><h3>Your order is empty</h3><p>Add a burger or two and they’ll show up here.</p>
        <button class="btn btn--solid" data-close data-goto-menu>See the menu</button>
        ${myOrdersHtml()}</div>`;
    }
    const lines = q.lines
      .map(
        (l) => `<div class="cline${l.error ? ' has-err' : ''}">
        <div class="cline__main">
          <b>${esc(l.name)}</b>
          ${l.mods.length ? `<small>+ ${esc(modsText(l))}</small>` : ''}
          ${l.note ? `<em>“${esc(l.note)}”</em>` : ''}
          ${l.error ? `<p class="cline__err">${esc(l.error)}</p>` : `<span class="cline__unit">${$m(l.unit)} each</span>`}
          ${!l.error && itemGroups(shop.catalog, findCatalogItem(shop.catalog, l.itemId)!).length ? `<button class="link" data-edit="${esc(l.key)}">Edit</button>` : ''}
        </div>
        <span class="qty"><button data-lq="${esc(l.key)}" data-d="-1" aria-label="${l.qty === 1 ? 'Remove' : 'One less'} ${esc(l.name)}">${l.qty === 1 ? '🗑' : '−'}</button><b>${l.qty}</b><button data-lq="${esc(l.key)}" data-d="1" aria-label="One more ${esc(l.name)}" ${l.error ? 'disabled' : ''}>+</button></span>
        <span class="cline__total">${l.error ? '—' : $m(l.total)}</span>
      </div>`,
      )
      .join('');
    const ups = shop.content.upsell
      .map((id) => findCatalogItem(shop.catalog, id))
      .filter((it): it is MenuItem => !!it && orderable(shop.catalog, it.id).ok && !cart.countOf(it.id))
      .slice(0, 3);
    const blocking = q.errors.filter((e) => e !== 'Your order is empty');
    const needZone = cart.type === 'delivery' && !cart.zoneId;
    return `${head('Your order')}
      <div class="drawer__body">
        ${!s.open ? `<div class="hint hint--warn"><p><b>We’re closed right now.</b> ${esc(s.message)}. Your order is saved here.</p></div>` : s.busy ? `<div class="hint"><p><b>It’s a busy one tonight.</b> Orders are taking about ${store.busyExtraMins} minutes longer.</p></div>` : ''}
        ${typeSwitch()}
        <div class="clines">${lines}</div>
        ${ups.length ? `<div class="upsell"><p>Goes well with</p><div class="upsell__row">${ups.map((it) => `<button data-up="${it.id}">${esc(it.name)} <b>+ ${$m(it.price)}</b></button>`).join('')}</div></div>` : ''}
        ${hints(q)}
        ${bill(q)}
      </div>
      <footer class="drawer__foot">
        <button class="btn btn--solid btn--block" data-step="checkout" ${!s.open || blocking.length ? 'disabled' : ''}>
          ${!s.open ? 'Closed right now' : needZone ? 'Choose your area to continue' : blocking.length ? esc(blocking[0]) : `Checkout <span>·</span> ${$m(q.total)}`}
        </button>
      </footer>`;
  }

  function myOrdersHtml() {
    const mine = cart.myOrders().slice(0, 3);
    if (!mine.length) return '';
    return `<div class="mine"><p>Your recent orders</p>${mine.map((o) => `<button class="link" data-track="${o.id}.${o.token}">Order #${o.no} · ${new Date(o.at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}</button>`).join('')}</div>`;
  }

  function checkoutStep() {
    const q = cart.quote();
    const d = cart.details;
    const zone = store.zones.find((z) => z.id === cart.zoneId);
    const f = (k: string, label: string, input: string, hint = '') =>
      `<label class="field${fieldErr[k] ? ' has-err' : ''}"><span>${label}</span>${input}${fieldErr[k] ? `<em>${esc(fieldErr[k])}</em>` : hint ? `<small>${hint}</small>` : ''}</label>`;
    const pay = [
      store.payments.cod
        ? `<label class="paycard"><input type="radio" name="pay" value="cod" ${cart.payment === 'cod' ? 'checked' : ''}><span><b>${cart.type === 'pickup' ? 'Cash at the counter' : 'Cash on delivery'}</b><small>Pay when you get your food</small></span></label>`
        : '',
      cart.walletOn
        ? `<label class="paycard"><input type="radio" name="pay" value="wallet" ${cart.payment === 'wallet' ? 'checked' : ''}><span><b>${esc([...new Set(store.payments.accounts.map((a) => a.provider))].join(' / '))}</b><small>Pay now, then send us the transaction ID</small></span></label>`
        : '',
    ].join('');
    return `${head('Checkout', 'cart')}
      <form class="drawer__body" data-checkout novalidate>
        <p class="summary">${cart.type === 'delivery' ? `Delivery to <b>${esc(zone?.name ?? '')}</b>` : 'Pickup'} · about ${etaText(store, cart.type, cart.zoneId)} <button type="button" class="link" data-step="cart">Change</button></p>
        ${errors.length ? `<div class="hint hint--warn" role="alert"><p>${errors.map(esc).join('<br>')}</p></div>` : ''}
        <fieldset class="fset"><legend>Your details</legend>
          ${f('name', 'Name', `<input name="name" autocomplete="name" maxlength="60" value="${esc(d.name)}" required>`)}
          ${f('phone', 'Mobile number', `<input name="phone" type="tel" inputmode="tel" autocomplete="tel" placeholder="0300 1234567" maxlength="16" value="${esc(d.phone)}" required>`, cart.type === 'delivery' ? 'We’ll call if the rider can’t find you' : 'We’ll call if there’s a question about your order')}
          ${
            cart.type === 'delivery'
              ? `${f('address', 'Address', `<textarea name="address" rows="2" autocomplete="street-address" maxlength="240" placeholder="House, street, block" required>${esc(d.address)}</textarea>`)}
                 ${f('landmark', 'Nearby landmark <small>Optional</small>', `<input name="landmark" maxlength="120" placeholder="e.g. opposite the mosque" value="${esc(d.landmark)}">`)}`
              : ''
          }
          ${f('note', 'Note for the kitchen <small>Optional</small>', `<input name="note" maxlength="300" placeholder="e.g. ring the bell twice" value="${esc(d.note)}">`)}
        </fieldset>
        <fieldset class="fset"><legend>How will you pay?</legend><div class="paycards">${pay}</div></fieldset>
        <details class="promobox" ${cart.coupon || couponFail ? 'open' : ''}><summary>Have a promo code?</summary>
          <div class="promo"><input name="coupon" maxlength="24" placeholder="Enter code" aria-label="Promo code" value="${esc(cart.coupon?.code ?? '')}" autocapitalize="characters"><button type="button" class="btn btn--ghost btn--sm" data-apply>Apply</button></div>
          ${couponFail || q.coupon ? `<p class="promo__msg${couponFail || q.coupon?.error ? ' is-err' : ''}">${esc(couponFail || q.coupon?.error || `${q.coupon!.code} applied: you save ${$m(q.discount)}`)}</p>` : ''}
        </details>
        ${bill(q, true)}
      </form>
      <footer class="drawer__foot">
        <button class="btn btn--solid btn--block" data-place ${placing ? 'disabled' : ''}>${placing ? 'Placing your order…' : `Place order <span>·</span> ${$m(q.total)}`}</button>
        <p class="drawer__fine">Prefer to call? <a href="tel:${esc(store.tel)}">${esc(store.phone)}</a></p>
      </footer>`;
  }

  function orderStep() {
    if (!order) {
      return `${head('Your order')}<div class="drawer__body drawer__empty"><h3>${orderErr ? esc(orderErr) : 'Loading your order…'}</h3>${orderErr ? `<p>Call us on <a href="tel:${esc(store.tel)}">${esc(store.phone)}</a> and we’ll look it up.</p>` : ''}</div>`;
    }
    const o = order;
    const steps = customerSteps(o);
    const etaText =
      o.status === 'cancelled'
        ? ''
        : o.eta && ['preparing', 'ready', 'out'].includes(o.status)
          ? `${o.type === 'delivery' ? 'Arriving' : 'Ready'} around <b>${clock(o.eta)}</b>`
          : o.status === 'new'
            ? 'We’ll confirm your order in a few minutes'
            : o.status === 'ready' && o.type === 'pickup'
              ? 'Come and get it!'
              : '';
    const wa = store.whatsapp ? `https://wa.me/${store.whatsapp.replace(/\D/g, '')}?text=${encodeURIComponent(`Hi ${cfg.name}, about my order #${o.no}`)}` : '';
    return `${head(`Order #${o.no}`)}
      <div class="drawer__body track">
        <p class="track__status is-${o.status}">${esc(statusLabel(o))}</p>
        ${etaText ? `<p class="track__eta">${etaText}</p>` : ''}
        ${o.status === 'cancelled' ? `<div class="hint hint--warn"><p><b>This order was cancelled.</b> ${esc(o.cancelReason ?? '')}</p></div>` : `<ol class="steps">${steps.map((s) => `<li class="${s.done ? 'is-done' : ''}${s.current ? ' is-current' : ''}"><i></i><span>${esc(s.label)}</span></li>`).join('')}</ol>`}
        ${o.status === 'awaiting_payment' ? payPanel(o) : ''}
        <div class="track__who"><p>${o.type === 'delivery' ? `Delivering to <b>${esc(o.customer.name)}</b>, ${esc(o.customer.address ?? '')}${o.customer.zone ? `, ${esc(o.customer.zone)}` : ''}` : `Pickup for <b>${esc(o.customer.name)}</b> from ${esc(cfg.visit.address[0])}`}</p>
          <p>${o.payment.method === 'cod' ? (o.type === 'delivery' ? 'Cash on delivery' : 'Cash at the counter') : `Paid by ${esc(o.payment.account ?? 'mobile wallet')}`}</p></div>
        <div class="clines clines--ro">${o.lines
          .map((l) => `<div class="cline"><div class="cline__main"><b>${l.qty}× ${esc(l.name)}</b>${l.mods.length ? `<small>+ ${esc(modsText(l))}</small>` : ''}${l.note ? `<em>“${esc(l.note)}”</em>` : ''}</div><span class="cline__total">${$m(l.total)}</span></div>`)
          .join('')}</div>
        <div class="bill bill--compact">
          <div><span>Subtotal</span><span>${$m(o.pricing.subtotal)}</span></div>
          ${o.type === 'delivery' ? `<div><span>Delivery</span><span>${o.pricing.delivery ? $m(o.pricing.delivery) : '<b class="free">Free</b>'}</span></div>` : ''}
          ${o.pricing.discount ? `<div class="bill__save"><span>Discount · ${esc(o.pricing.coupon ?? '')}</span><span>− ${$m(o.pricing.discount)}</span></div>` : ''}
          ${o.pricing.tax ? `<div><span>${esc(store.tax.label)}</span><span>${$m(o.pricing.tax)}</span></div>` : ''}
          <div class="bill__total"><span>Total</span><span>${$m(o.pricing.total)}</span></div>
        </div>
        <div class="track__actions">
          <a class="btn btn--ghost btn--sm" href="tel:${esc(store.tel)}">Call ${esc(store.phone)}</a>
          ${wa ? `<a class="btn btn--ghost btn--sm" href="${wa}" target="_blank" rel="noopener">WhatsApp us</a>` : ''}
          <button class="btn btn--ghost btn--sm" data-again>Order again</button>
        </div>
        <p class="drawer__fine">Keep this page: it updates by itself. Bookmark it to check later.</p>
      </div>
      <footer class="drawer__foot"><button class="btn btn--solid btn--block" data-close data-goto-menu>Back to the menu</button></footer>`;
  }

  function payPanel(o: Order) {
    const p = o.payment;
    if (p.status === 'claimed')
      return `<div class="pay pay--wait"><p><b>Thanks! We’re checking your payment.</b> TID ${esc(p.tid ?? '')}. This usually takes a few minutes; your order goes to the kitchen as soon as it’s confirmed.</p></div>`;
    const accounts = store.payments.accounts
      .map(
        (a) => `<div class="acct">${a.qr ? `<img src="${a.qr}" alt="${esc(a.provider)} QR code" class="acct__qr">` : ''}
        <div><b>${esc(a.provider)}</b><span>${esc(a.title)}</span><code>${esc(a.number)}</code></div>
        <button type="button" class="btn btn--ghost btn--sm" data-copy="${esc(a.number.replace(/\s/g, ''))}">Copy number</button></div>`,
      )
      .join('');
    return `<div class="pay">
      ${p.status === 'rejected' ? `<div class="hint hint--warn"><p><b>We couldn’t find that payment.</b> ${esc(p.reason ?? '')}. Check the details and send them again, or call us.</p></div>` : ''}
      <p class="pay__step"><b>1.</b> Send exactly <span class="pay__amt">${$m(o.pricing.total)}</span> <button type="button" class="link" data-copy="${o.pricing.total}">Copy amount</button></p>
      <div class="accts">${accounts}</div>
      <form class="pay__form" data-claim>
        <p class="pay__step"><b>2.</b> Tell us the transaction ID from your payment SMS</p>
        <label class="field"><span>Transaction ID (TID)</span><input name="tid" required maxlength="32" placeholder="e.g. 0123456789" autocomplete="off"></label>
        <label class="field"><span>Screenshot <small>Optional, helps us find it faster</small></span><input name="proof" type="file" accept="image/*"></label>
        <p class="pay__err" data-claim-err hidden></p>
        <button class="btn btn--solid btn--block">I’ve paid. Send it</button>
      </form>
      <p class="drawer__fine">Unpaid orders are cancelled after ${store.payments.walletTimeoutMins} minutes.</p>
    </div>`;
  }

  /** redraws the drawer, keeping the scroll position and focus when it's the same step */
  function renderDrawer() {
    const same = panel.dataset.step === step;
    const top = same ? panel.querySelector('.drawer__body')?.scrollTop ?? 0 : 0;
    const a = same && panel.contains(document.activeElement) ? (document.activeElement as HTMLElement) : null;
    const attrs = a ? [...a.attributes].filter((x) => x.name === 'name' || (x.name.startsWith('data-') && x.name !== 'data-place')) : [];
    const sel = attrs.map((x) => `[${x.name}="${CSS.escape(x.value)}"]`).join('') + (a?.matches('input[type=radio]') ? ':checked' : '');
    panel.innerHTML = step === 'cart' ? cartStep() : step === 'checkout' ? checkoutStep() : orderStep();
    panel.dataset.step = step;
    const body = panel.querySelector('.drawer__body');
    if (body) body.scrollTop = top;
    if (attrs.length) panel.querySelector<HTMLElement>(sel)?.focus({ preventScroll: true });
  }

  /** keeps what the customer typed when the drawer redraws */
  function readForm(quiet = false) {
    const form = panel.querySelector('[data-checkout]') as HTMLFormElement | null;
    if (!form) return;
    const v = (n: string) => ((form.elements.namedItem(n) as HTMLInputElement | null)?.value ?? '').trim();
    cart.details = { ...cart.details, name: v('name'), phone: v('phone'), address: cart.type === 'delivery' ? v('address') : cart.details.address, landmark: cart.type === 'delivery' ? v('landmark') : cart.details.landmark, note: v('note') };
    const pay = form.querySelector<HTMLInputElement>('input[name="pay"]:checked');
    if (pay) cart.payment = pay.value as 'cod' | 'wallet';
    if (quiet) cart.save();
    else cart.changed();
  }

  async function applyCoupon(code: string) {
    code = code.trim().toUpperCase();
    couponFail = '';
    if (!code) {
      cart.coupon = null;
      return;
    }
    try {
      cart.coupon = { code, found: await be.lookupCoupon(code) };
    } catch {
      cart.coupon = null;
      couponFail = 'Couldn’t check that code. Try again.';
    }
  }

  /** the menu, prices or fees may have changed since the page loaded: fetch them again just before ordering */
  async function refreshShop() {
    const fresh = await be.loadShop().catch(() => null);
    if (!fresh) return; // offline: the server still checks the order
    shop.catalog = fresh.catalog;
    shop.content = fresh.content;
    Object.assign(store, fresh.store);
  }

  /** Place order: the button, or Enter in the form */
  async function submitOrder() {
    if (placing) return;
    placing = true;
    try {
      readForm(true);
      const code = (panel.querySelector('input[name="coupon"]') as HTMLInputElement | null)?.value.trim().toUpperCase() ?? '';
      if (code !== (cart.coupon?.code ?? '')) await applyCoupon(code);
      if (couponFail || cart.quote().coupon?.error) {
        placing = false;
        renderDrawer();
        panel.querySelector('.promobox')?.scrollIntoView({ block: 'center' });
        return;
      }
      await place();
    } finally {
      placing = false;
    }
  }

  async function place() {
    const d = cart.details;
    fieldErr = {};
    if (!d.name) fieldErr.name = 'Add your name';
    if (!normalizePhone(d.phone)) fieldErr.phone = 'Enter a mobile number like 0300 1234567';
    if (cart.type === 'delivery' && d.address.length < 5) fieldErr.address = 'Add your house and street';
    if (Object.keys(fieldErr).length) {
      errors = [];
      placing = false;
      renderDrawer();
      (panel.querySelector('.field.has-err input, .field.has-err textarea') as HTMLElement | null)?.focus();
      return;
    }
    const shown = cart.quote().total;
    renderDrawer();
    try {
      await refreshShop();
      const now = cart.quote();
      if (now.total !== shown || now.errors.length) {
        placing = false;
        errors = [...now.errors, ...(now.total !== shown ? [`Our menu was just updated. Your new total is ${$m(now.total)}. Check it, then place your order.`] : [])];
        renderDrawer();
        panel.querySelector('.drawer__body')!.scrollTop = 0;
        return;
      }
      const r = await be.placeOrder({
        type: cart.type,
        customer: { name: d.name, phone: d.phone, ...(cart.type === 'delivery' ? { zoneId: cart.zoneId, address: d.address, landmark: d.landmark } : {}) },
        note: d.note,
        lines: cart.lines,
        payment: cart.payment,
        coupon: cart.coupon?.code,
      });
      placing = false;
      if (!r.ok) {
        errors = r.errors;
        renderDrawer();
        panel.querySelector('.drawer__body')!.scrollTop = 0;
        return;
      }
      cart.remember({ id: r.order.id, token: r.order.token, no: r.order.no, at: r.order.createdAt });
      cart.clear();
      couponFail = '';
      openOrder(r.order.id, r.order.token, r.order);
      if (!reducedMotion) gsap.fromTo(panel.querySelector('.track__status'), { scale: 0.6, opacity: 0 }, { scale: 1, opacity: 1, duration: 0.6, ease: 'back.out(2)' });
    } catch (e) {
      placing = false;
      errors = [`We couldn’t send your order (${(e as Error).message}). Check your internet and try again, or call us.`];
      renderDrawer();
      panel.querySelector('.drawer__body')!.scrollTop = 0;
    }
  }

  /* ---------- following orders: one watcher each, kept until the order is finished ---------- */

  const watches = new Map<string, () => void>();
  const known = new Map<string, Order>();
  /** the customer is filling in their payment details: don't redraw under them */
  const claiming = () => {
    const f = panel.querySelector<HTMLFormElement>('[data-claim]');
    return !!f && (f.contains(document.activeElement) || !!(f.elements.namedItem('tid') as HTMLInputElement).value || !!(f.elements.namedItem('proof') as HTMLInputElement).files?.length);
  };

  function follow(o: Order) {
    const before = known.get(o.id);
    known.set(o.id, o);
    if (isOpenOrder(o) && (!liveOrder || !isOpenOrder(liveOrder) || o.createdAt >= liveOrder.createdAt)) liveOrder = o;
    else if (liveOrder?.id === o.id) liveOrder = [...known.values()].filter(isOpenOrder).sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0] ?? o;
    const showing = drawer.open && step === 'order' && order?.id === o.id;
    if (order?.id === o.id) order = o;
    if (showing && (!claiming() || o.status !== before?.status)) renderDrawer();
    if (!showing && before && before.status !== o.status)
      toast(`Order #${o.no}: <b>${esc(statusLabel(o))}</b>`, [{ label: 'View', run: () => openOrder(o.id, o.token, o) }], 7000);
    renderBar();
    if (isOpenOrder(o)) {
      if (!watches.has(o.id)) watches.set(o.id, be.watchOrder(o.id, o.token, follow));
    } else {
      watches.get(o.id)?.();
      watches.delete(o.id);
    }
  }

  function openOrder(id: string, token: string, have?: Order) {
    order = have ?? known.get(id) ?? null;
    orderErr = '';
    history.replaceState(null, '', `#order=${id}.${token}`);
    openDrawer('order');
    if (have) return follow(have);
    be.getOrder(id, token)
      .then((o) => {
        if (o) {
          order = o;
          follow(o);
        } else orderErr = 'We can’t find that order';
      })
      .catch(() => (orderErr = 'We couldn’t load your order'))
      .finally(() => step === 'order' && !claiming() && renderDrawer());
  }

  panel.addEventListener('click', async (e) => {
    const t = e.target as HTMLElement;
    const b = t.closest<HTMLElement>('button, [data-copy]');
    if (!b) return;
    if ('close' in b.dataset) {
      if (step === 'checkout') readForm();
      drawer.close();
      if ('gotoMenu' in b.dataset) setTimeout(() => scrollToHash(document.querySelector('[data-lineup]') ? `#${document.querySelector('[data-lineup]')!.id}` : '#menu'), 60);
      return;
    }
    if (b.dataset.step) {
      if (placing) return;
      if (step === 'checkout') readForm();
      const to = b.dataset.step as Step;
      if (to === 'checkout' && cart.type === 'delivery' && !cart.zoneId) {
        fieldErr = { zone: 'Choose your area so we can work out delivery' };
        renderDrawer();
        const zone = panel.querySelector<HTMLElement>('[data-zone]');
        zone?.scrollIntoView({ block: 'center' });
        zone?.focus({ preventScroll: true });
        return;
      }
      step = to;
      errors = [];
      fieldErr = {};
      renderDrawer();
      panel.querySelector('.drawer__body')?.scrollTo(0, 0);
      return;
    }
    if (b.dataset.type) {
      cart.type = b.dataset.type as 'delivery' | 'pickup';
      cart.changed();
      return;
    }
    if (b.dataset.lq) {
      const l = cart.lines.find((x) => x.key === b.dataset.lq);
      if (!l) return;
      const next = l.qty + Number(b.dataset.d);
      if (next <= 0) {
        const before = structuredClone(cart.lines);
        const name = findCatalogItem(shop.catalog, l.itemId)?.name ?? 'Item';
        cart.setQty(l.key, 0);
        toast(`Removed <b>${esc(name)}</b>`, [{ label: 'Undo', run: () => ((cart.lines = before), cart.changed()) }]);
      } else cart.setQty(l.key, next);
      return;
    }
    if (b.dataset.edit) {
      const l = cart.lines.find((x) => x.key === b.dataset.edit);
      if (l) openItem(l.itemId, undefined, l);
      return;
    }
    if (b.dataset.up) {
      addLine(b.dataset.up, 1, {}, '');
      return;
    }
    if (b.dataset.track) {
      const [id, token] = b.dataset.track.split('.');
      openOrder(id, token);
      return;
    }
    if ('apply' in b.dataset) {
      readForm(true);
      const input = panel.querySelector('input[name="coupon"]') as HTMLInputElement;
      await applyCoupon(input.value);
      renderDrawer();
      return;
    }
    if ('place' in b.dataset) {
      e.preventDefault();
      submitOrder();
      return;
    }
    if (b.dataset.copy) {
      e.preventDefault();
      try {
        await navigator.clipboard.writeText(b.dataset.copy);
        toast('Copied');
      } catch {
        toast(`Copy didn’t work. It’s ${esc(b.dataset.copy)}`);
      }
      return;
    }
    if ('again' in b.dataset && order) {
      const missing: string[] = [];
      for (const l of order.lines) {
        const opts = Object.fromEntries(l.mods.map((m) => [optKey(m.group, m.id), m.qty]));
        if (orderable(shop.catalog, l.itemId).ok) cart.add(l.itemId, l.qty, opts, l.note ?? '');
        else missing.push(l.name);
      }
      history.replaceState(null, '', location.pathname + location.search);
      openDrawer('cart');
      if (missing.length) toast(`Not available today: <b>${esc(missing.join(', '))}</b>`);
    }
  });

  // Enter applies the code when typing one, otherwise places the order
  panel.addEventListener('keydown', (e) => {
    const t = e.target as HTMLInputElement;
    if (e.key !== 'Enter' || t.tagName !== 'INPUT' || !t.closest('[data-checkout]')) return;
    e.preventDefault();
    if (t.name === 'coupon') panel.querySelector<HTMLElement>('[data-apply]')?.click();
    else submitOrder();
  });

  // an error goes away as soon as the customer starts fixing it
  panel.addEventListener('input', (e) => {
    // saved on every key, so closing the drawer or refreshing never loses what they typed
    if (step === 'checkout') readForm(true);
    const f = (e.target as HTMLElement).closest('.field.has-err');
    const name = (e.target as HTMLInputElement).name;
    if (!f || !name) return;
    delete fieldErr[name];
    f.classList.remove('has-err');
    f.querySelector('em')?.remove();
  });

  panel.addEventListener('change', (e) => {
    const t = e.target as HTMLElement;
    if (t.matches('[data-zone]')) {
      cart.zoneId = (t as HTMLSelectElement).value;
      fieldErr = {};
      cart.changed();
    } else if (t.matches('input[name="pay"]')) {
      // readForm keeps what they typed: the redraw would otherwise refill the fields from the last saved details
      readForm();
    }
  });

  panel.addEventListener('submit', async (e) => {
    e.preventDefault();
    const form = e.target as HTMLFormElement;
    if (form.matches('[data-checkout]')) return submitOrder();
    if (!form.matches('[data-claim]') || !order) return;
    const err = form.querySelector('[data-claim-err]') as HTMLElement;
    const btn = form.querySelector('button') as HTMLButtonElement;
    const tid = (form.elements.namedItem('tid') as HTMLInputElement).value.trim();
    const file = (form.elements.namedItem('proof') as HTMLInputElement).files?.[0];
    btn.disabled = true;
    btn.textContent = 'Sending…';
    try {
      const proof = file ? await shrink(file, 1400, 'image/jpeg', 0.78) : undefined;
      order = await be.claimPayment(order.id, order.token, tid, proof);
      follow(order);
      renderDrawer();
    } catch (x) {
      err.hidden = false;
      err.textContent = (x as Error).message;
      btn.disabled = false;
      btn.textContent = 'I’ve paid. Send it';
    }
  });

  cart.on(() => {
    paintMenu();
    renderBar();
    if (drawer.open && step === 'cart') renderDrawer();
    if (drawer.open && step === 'checkout') {
      // keep focus where the customer is typing
      const active = document.activeElement as HTMLInputElement | null;
      if (!active || !panel.contains(active) || active.type === 'radio') renderDrawer();
    }
  });

  /* ---------------- menu clicks ---------------- */

  document.addEventListener('click', (e) => {
    const t = e.target as HTMLElement;
    const add = t.closest<HTMLElement>('[data-add]');
    if (add && !add.closest('[data-drawer], [data-sheet]')) {
      e.preventDefault();
      quickOrOpen(add.dataset.add!, add);
      return;
    }
    const open = t.closest<HTMLElement>('[data-open-item]');
    if (open) {
      e.preventDefault();
      openItem(open.dataset.openItem!, open);
      return;
    }
    if (t.closest('[data-open-cart]') && !t.closest('[data-obar]')) openDrawer('cart');
  });

  /* ---------------- start ---------------- */

  paintMenu();
  renderBar();
  const m = location.hash.match(/^#order=([\w-]+)\.(\w+)$/);
  if (m) openOrder(m[1], m[2]);
  else {
    // show live orders in the bar for a few hours after placing them
    for (const last of cart.myOrders().slice(0, 3))
      if (Date.now() - new Date(last.at).getTime() < 6 * 3600_000)
        be.getOrder(last.id, last.token)
          .then((o) => o && follow(o))
          .catch(() => {});
  }

  return { cart, openItem: (id, from) => openItem(id, from), addLine };
}

/** the deals / posters strip at the top of the menu, and the open/closed chip */
export function dealsMarkup(cfg: ClientConfig, shop: ShopData) {
  const today = localNow(shop.store.timezone).date;
  const live = shop.content.banners.filter((b) => b.active && (!b.from || today >= b.from) && (!b.to || today <= b.to));
  const s = storeState(shop.store);
  const eta = etaText(shop.store, 'delivery', shop.store.zones[0]?.id);
  const chip = s.open
    ? `<span class="openchip is-open"><i></i>Open now · ${shop.store.orderTypes.delivery ? `delivery in about ${eta}` : 'pickup only'}</span>`
    : `<span class="openchip"><i></i>Closed · ${esc(s.message)}</span>`;
  return `
    <div class="shopbar">${chip}${shop.content.announcement ? `<p class="announce">${esc(shop.content.announcement)}</p>` : ''}</div>
    ${
      live.length
        ? `<div class="deals" role="list" aria-label="Deals and news">${live
            .map(
              (b) => `<article class="deal" role="listitem">
            ${b.image ? `<img src="${b.image}" alt="" loading="lazy">` : ''}
            <div class="deal__txt"><h3>${esc(b.title)}</h3>${b.sub ? `<p>${esc(b.sub)}</p>` : ''}
            ${b.itemId && findCatalogItem(shop.catalog, b.itemId) ? `<button class="btn btn--solid btn--sm" data-open-item="${esc(b.itemId)}">${esc(b.cta || 'Order now')}</button>` : ''}</div>
          </article>`,
            )
            .join('')}</div>`
        : ''
    }`;
}
