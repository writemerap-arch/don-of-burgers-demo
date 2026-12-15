/** Orders: live board with alarm, order details, payment checks, printing, history. */
import type { Ctx } from './main';
import type { Order, OrderStatus } from '../shop/types';
import type { OrderAction } from '../shop/orders';
import { allowed, isOpenOrder, statusLabel } from '../shop/orders';
import { prettyPhone } from '../shop/pricing';
import { $, $$, ago, ask, day, dayKey, download, esc, fail, minsSince, money, time, toast } from './ui';

/* ---------------- new-order alarm ---------------- */

const ACK = 'dob-admin-ack';
const acked = new Set<string>(JSON.parse(sessionStorage.getItem(ACK) ?? '[]'));
export function ack(id: string) {
  acked.add(id);
  sessionStorage.setItem(ACK, JSON.stringify([...acked].slice(-500)));
}
/** orders someone should look at now: new ones, and wallet payments waiting to be checked */
const needsEyes = (o: Order) => (o.status === 'new' || (o.status === 'awaiting_payment' && o.payment.status === 'claimed')) && !acked.has(o.id + o.status + o.payment.status);
const ackKey = (o: Order) => o.id + o.status + o.payment.status;

export function startAlarm(ctx: Ctx, btn: HTMLElement) {
  let audio: AudioContext | null = null;
  let on = localStorage.getItem('dob-admin-sound') !== 'off';
  const title = document.title;
  let flip = false;

  const chime = () => {
    if (!audio || audio.state !== 'running') return;
    const t0 = audio.currentTime;
    [880, 1175, 1568].forEach((f, i) => {
      const o = audio!.createOscillator();
      const g = audio!.createGain();
      o.type = 'triangle';
      o.frequency.value = f;
      g.gain.setValueAtTime(0.0001, t0 + i * 0.16);
      g.gain.exponentialRampToValueAtTime(0.35, t0 + i * 0.16 + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + i * 0.16 + 0.5);
      o.connect(g).connect(audio!.destination);
      o.start(t0 + i * 0.16);
      o.stop(t0 + i * 0.16 + 0.55);
    });
  };
  const unlock = async () => {
    audio ??= new AudioContext();
    if (audio.state !== 'running') await audio.resume().catch(() => {});
    paint();
  };
  const paint = () => {
    const live = on && audio?.state === 'running';
    btn.textContent = live ? '🔔' : '🔕';
    btn.title = live ? 'Order sound is on' : on ? 'Tap to allow sound' : 'Order sound is off';
    btn.classList.toggle('is-warn', on && !live);
  };
  btn.addEventListener('click', async () => {
    if (on && audio?.state === 'running') on = false;
    else on = true;
    localStorage.setItem('dob-admin-sound', on ? 'on' : 'off');
    if (on) {
      await unlock();
      chime();
    }
    paint();
  });
  // browsers only allow sound after a tap: the first tap anywhere switches it on
  document.addEventListener('pointerdown', () => on && unlock(), { once: true });
  paint();

  const seen = new Set([...ctx.orders.keys()]);
  ctx.onOrders((o) => {
    if (!o || seen.has(o.id)) return;
    seen.add(o.id);
    if (document.hidden && 'Notification' in window && Notification.permission === 'granted')
      new Notification(`New order #${o.no}`, { body: `${o.customer.name} · ${money(o.pricing.total)}`, tag: o.id });
  });

  setInterval(() => {
    const waiting = [...ctx.orders.values()].filter(needsEyes);
    if (waiting.length) {
      if (on) chime();
      flip = !flip;
      document.title = flip ? `(${waiting.length}) NEW ORDER` : title;
    } else document.title = title;
  }, 4000);
}

/* ---------------- board ---------------- */

type Col = { id: string; title: string; hint: string; match: (o: Order) => boolean };

const COLS: Col[] = [
  { id: 'pay', title: 'Payment check', hint: 'Wallet orders: check the money arrived', match: (o) => o.status === 'awaiting_payment' },
  { id: 'new', title: 'New', hint: 'Accept to start cooking', match: (o) => o.status === 'new' },
  { id: 'preparing', title: 'Preparing', hint: 'In the kitchen', match: (o) => o.status === 'preparing' },
  { id: 'ready', title: 'Ready', hint: 'Waiting for a rider or the customer', match: (o) => o.status === 'ready' },
  { id: 'out', title: 'On the way', hint: 'With a rider', match: (o) => o.status === 'out' },
  { id: 'done', title: 'Done today', hint: '', match: (o) => !isOpenOrder(o) && dayKey(o.updatedAt) === dayKey(new Date()) },
];

const itemsLine = (o: Order) => o.lines.map((l) => `${l.qty}× ${l.name}`).join(', ');
const payBadge = (o: Order) =>
  o.payment.method === 'cod'
    ? `<span class="a-pill ${o.payment.status === 'collected' ? 'a-pill--ok' : ''}">${o.payment.status === 'collected' ? 'Cash ✓' : o.type === 'pickup' ? 'Cash at counter' : 'COD'}</span>`
    : `<span class="a-pill ${o.payment.status === 'verified' ? 'a-pill--ok' : o.payment.status === 'claimed' ? 'a-pill--warn' : o.payment.status === 'rejected' ? 'a-pill--bad' : ''}">${{ awaiting: 'Wallet: not paid', claimed: 'Wallet: check', verified: 'Wallet ✓', rejected: 'Wallet ✗', cod: '', collected: '' }[o.payment.status]}</span>`;

function primary(o: Order): { label: string; act: string } | null {
  switch (o.status) {
    case 'awaiting_payment':
      return o.payment.status === 'claimed' ? { label: 'Check payment', act: 'open' } : null;
    case 'new':
      return { label: 'Accept', act: 'accept' };
    case 'preparing':
      return { label: 'Ready', act: 'ready' };
    case 'ready':
      return o.type === 'delivery' ? { label: 'Send out', act: 'dispatch' } : { label: 'Picked up', act: 'picked_up' };
    case 'out':
      return { label: 'Delivered', act: 'delivered' };
    default:
      return null;
  }
}

function card(o: Order) {
  const age = minsSince(o.createdAt);
  const late = o.status === 'new' ? (age > 20 ? 'is-late' : age > 10 ? 'is-slow' : '') : o.eta && ['preparing', 'ready'].includes(o.status) && Date.now() > new Date(o.eta).getTime() ? 'is-late' : '';
  const p = primary(o);
  return `<article class="a-ocard ${late} ${needsEyes(o) ? 'is-fresh' : ''}" data-open="${o.id}" tabindex="0">
    <header><b>#${o.no}</b><span class="a-pill a-pill--${o.type}">${o.type === 'delivery' ? 'Delivery' : 'Pickup'}</span><time title="${esc(time(o.createdAt))}">${ago(o.createdAt)}</time></header>
    <p class="a-ocard__who">${esc(o.customer.name)}${o.customer.zone ? ` · ${esc(o.customer.zone)}` : ''}</p>
    <p class="a-ocard__items">${esc(itemsLine(o))}</p>
    ${o.note ? `<p class="a-ocard__note">“${esc(o.note)}”</p>` : ''}
    ${o.eta && ['preparing', 'ready', 'out'].includes(o.status) ? `<p class="a-ocard__eta">Due ${time(o.eta)}${o.rider ? ` · ${esc(o.rider)}` : ''}</p>` : ''}
    ${o.status === 'cancelled' ? `<p class="a-ocard__note">Cancelled: ${esc(o.cancelReason ?? '')}</p>` : ''}
    <footer><b>${money(o.pricing.total)}</b>${payBadge(o)}${p ? `<button class="a-btn a-btn--brand a-btn--sm" data-act="${p.act}" data-id="${o.id}">${p.label}</button>` : ''}</footer>
  </article>`;
}

export function renderOrders(ctx: Ctx, el: HTMLElement, arg?: string) {
  let view: 'board' | 'all' = arg === 'all' ? 'all' : 'board';
  let mobileCol = 'new';
  const walletOn = () => ctx.data.store.payments.wallet;

  el.innerHTML = `<div class="a-head">
      <h1>Orders</h1>
      <div class="a-seg" role="tablist"><button role="tab" data-view="board">Live board</button><button role="tab" data-view="all">All orders</button></div>
      <button class="a-btn a-btn--sm" data-notify hidden>Notify me on this computer</button>
    </div>
    <div data-body></div>`;
  const body = $('[data-body]', el);
  const notifyBtn = $('[data-notify]', el);
  if ('Notification' in window && Notification.permission === 'default') notifyBtn.hidden = false;
  notifyBtn.addEventListener('click', async () => {
    await Notification.requestPermission();
    notifyBtn.hidden = true;
  });

  const paint = () => {
    $$('[data-view]', el).forEach((b) => b.setAttribute('aria-selected', String(b.dataset.view === view)));
    if (view === 'board') paintBoard();
    else paintAll();
  };

  function paintBoard() {
    const all = [...ctx.orders.values()].sort((a, b) => a.createdAt.localeCompare(b.createdAt));
    const cols = COLS.filter((c) => c.id !== 'pay' || walletOn() || all.some(c.match));
    const counts = Object.fromEntries(cols.map((c) => [c.id, all.filter(c.match).length]));
    body.innerHTML = `
      <div class="a-coltabs" role="tablist">${cols.map((c) => `<button role="tab" data-col="${c.id}" aria-selected="${c.id === mobileCol}">${c.title}<b>${counts[c.id]}</b></button>`).join('')}</div>
      <div class="a-board">${cols
        .map((c) => {
          const list = all.filter(c.match);
          if (c.id === 'done') list.reverse();
          return `<section class="a-col${c.id === mobileCol ? ' is-on' : ''}" data-colbox="${c.id}">
            <h2>${c.title} <b>${list.length}</b></h2>${c.hint ? `<p class="a-muted">${c.hint}</p>` : ''}
            ${list.length ? list.map(card).join('') : `<p class="a-empty">${c.id === 'new' ? 'No new orders. The board rings when one arrives.' : 'Nothing here'}</p>`}
          </section>`;
        })
        .join('')}</div>`;
  }

  /* ---------- all orders ---------- */
  const f = { from: dayKey(new Date(Date.now() - 6 * 86400_000)), to: dayKey(new Date()), status: '', type: '', pay: '', q: '' };
  function filtered() {
    const q = f.q.trim().toLowerCase().replace(/^#/, '');
    return [...ctx.orders.values()]
      .filter((o) => {
        const d = dayKey(o.createdAt);
        if (d < f.from || d > f.to) return false;
        if (f.status === 'open' ? !isOpenOrder(o) : f.status && o.status !== f.status) return false;
        if (f.type && o.type !== f.type) return false;
        if (f.pay && o.payment.method !== f.pay) return false;
        if (q && !`${o.no} ${o.customer.name} ${o.customer.phone} ${o.customer.zone ?? ''}`.toLowerCase().includes(q)) return false;
        return true;
      })
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }
  async function paintAll() {
    await ctx.loadSince(new Date(f.from + 'T00:00:00+05:00').toISOString()).catch(fail);
    const rows = filtered();
    const total = rows.filter((o) => ['delivered', 'picked_up'].includes(o.status)).reduce((a, o) => a + o.pricing.total, 0);
    const opt = (v: string, l: string, cur: string) => `<option value="${v}" ${v === cur ? 'selected' : ''}>${l}</option>`;
    const statuses: [string, string][] = [['', 'Any status'], ['open', 'Still open'], ['awaiting_payment', 'Payment check'], ['new', 'New'], ['preparing', 'Preparing'], ['ready', 'Ready'], ['out', 'On the way'], ['delivered', 'Delivered'], ['picked_up', 'Picked up'], ['cancelled', 'Cancelled']];
    body.innerHTML = `<form class="a-filters" data-filters>
        <label><span>From</span><input type="date" name="from" value="${f.from}"></label>
        <label><span>To</span><input type="date" name="to" value="${f.to}"></label>
        <label><span>Status</span><select name="status">${statuses.map(([v, l]) => opt(v, l, f.status)).join('')}</select></label>
        <label><span>Type</span><select name="type">${opt('', 'Delivery & pickup', f.type)}${opt('delivery', 'Delivery', f.type)}${opt('pickup', 'Pickup', f.type)}</select></label>
        <label><span>Payment</span><select name="pay">${opt('', 'Any', f.pay)}${opt('cod', 'Cash', f.pay)}${opt('wallet', 'Wallet', f.pay)}</select></label>
        <label class="a-filters__q"><span>Search</span><input name="q" value="${esc(f.q)}" placeholder="Order no, name, phone, area"></label>
        <button type="button" class="a-btn a-btn--sm" data-csv>Download CSV</button>
      </form>
      <p class="a-muted">${rows.length} orders · completed sales ${money(total)}</p>
      <div class="a-tablewrap"><table class="a-table a-table--click">
        <thead><tr><th>Order</th><th>Placed</th><th>Customer</th><th>Type</th><th>Items</th><th class="num">Total</th><th>Payment</th><th>Status</th></tr></thead>
        <tbody>${rows
          .map(
            (o) => `<tr data-open="${o.id}" tabindex="0"><td><b>#${o.no}</b></td><td>${day(o.createdAt)} ${time(o.createdAt)}</td>
            <td>${esc(o.customer.name)}<small>${prettyPhone(o.customer.phone)}</small></td><td>${o.type === 'delivery' ? `Delivery<small>${esc(o.customer.zone ?? '')}</small>` : 'Pickup'}</td>
            <td>${o.lines.reduce((a, l) => a + l.qty, 0)}</td><td class="num">${money(o.pricing.total)}</td><td>${payBadge(o)}</td><td><span class="a-status-tag is-${o.status}">${esc(statusLabel(o))}</span></td></tr>`,
          )
          .join('') || '<tr><td colspan="8" class="a-empty">No orders match.</td></tr>'}</tbody></table></div>`;
  }

  /* ---------- events ---------- */
  el.addEventListener('click', async (e) => {
    const t = e.target as HTMLElement;
    const v = t.closest<HTMLElement>('[data-view]');
    if (v) {
      view = v.dataset.view as 'board' | 'all';
      history.replaceState(null, '', view === 'all' ? '#/orders/all' : '#/orders');
      return paint();
    }
    const col = t.closest<HTMLElement>('[data-col]');
    if (col) {
      mobileCol = col.dataset.col!;
      return paintBoard();
    }
    if (t.closest('[data-csv]')) return csv(filtered());
    const a = t.closest<HTMLElement>('[data-act]');
    if (a) {
      e.stopPropagation();
      const o = ctx.orders.get(a.dataset.id!);
      if (o) await quickAction(ctx, o, a.dataset.act!);
      return;
    }
    const open = t.closest<HTMLElement>('[data-open]');
    if (open) openDetail(ctx, open.dataset.open!);
  });
  el.addEventListener('keydown', (e) => {
    const open = (e.target as HTMLElement).closest<HTMLElement>('[data-open]');
    if (open && (e.key === 'Enter' || e.key === ' ')) {
      e.preventDefault();
      openDetail(ctx, open.dataset.open!);
    }
  });
  el.addEventListener('change', (e) => {
    const form = (e.target as HTMLElement).closest('[data-filters]') as HTMLFormElement | null;
    if (!form) return;
    Object.assign(f, Object.fromEntries(new FormData(form)));
    paintAll();
  });
  el.addEventListener('input', (e) => {
    const t = e.target as HTMLInputElement;
    if (t.name !== 'q') return;
    f.q = t.value;
    clearTimeout((t as unknown as { _t: number })._t);
    (t as unknown as { _t: number })._t = window.setTimeout(() => {
      paintAll().then(() => {
        const q = $('input[name=q]', el) as HTMLInputElement;
        q.focus();
        q.setSelectionRange(q.value.length, q.value.length);
      });
    }, 250);
  });

  const off = ctx.onOrders(() => view === 'board' && paintBoard());
  const tick = setInterval(() => view === 'board' && !document.querySelector('dialog[open]') && paintBoard(), 30_000);
  paint();
  if (arg && arg !== 'all') openDetail(ctx, arg);
  return () => {
    off();
    clearInterval(tick);
  };
}

/* ---------------- actions ---------------- */

async function run(ctx: Ctx, o: Order, a: OrderAction, msg: string) {
  try {
    const next = await ctx.be.act(o.id, a);
    ctx.orders.set(next.id, next);
    ack(ackKey(next));
    toast(msg);
    return next;
  } catch (e) {
    fail(e);
    return null;
  }
}

async function quickAction(ctx: Ctx, o: Order, act: string) {
  ack(ackKey(o));
  if (act === 'open') return openDetail(ctx, o.id);
  if (act === 'accept') {
    const mins = await pickMinutes(ctx, o);
    if (mins) await run(ctx, o, { kind: 'accept', mins }, `#${o.no} accepted: due ${time(new Date(Date.now() + mins * 60000).toISOString())}`);
  } else if (act === 'ready') await run(ctx, o, { kind: 'ready' }, `#${o.no} is ready`);
  else if (act === 'dispatch') {
    const rider = await pickRider(ctx);
    if (rider) await run(ctx, o, { kind: 'dispatch', rider }, `#${o.no} sent out with ${rider}`);
  } else if (act === 'delivered' || act === 'picked_up') {
    let cash: number | undefined;
    if (o.payment.method === 'cod') {
      const r = await ask({
        title: `Cash for #${o.no}`,
        body: `<p>Bill: <b>${money(o.pricing.total)}</b>${o.rider ? ` · rider ${esc(o.rider)}` : ''}</p><label class="a-field"><span>Cash collected</span><input name="cash" type="number" min="0" step="1" value="${o.pricing.total}" required></label>`,
        ok: act === 'delivered' ? 'Delivered, cash collected' : 'Picked up, cash collected',
      });
      if (!r) return;
      cash = Number(r.cash);
    }
    await run(ctx, o, { kind: act, cash }, `#${o.no} ${act === 'delivered' ? 'delivered' : 'picked up'}`);
  }
}

async function pickMinutes(ctx: Ctx, o: Order) {
  const st = ctx.data.store;
  const base = st.prepMins + (st.status === 'busy' ? st.busyExtraMins : 0) + (o.type === 'delivery' ? st.zones.find((z) => z.id === o.customer.zoneId)?.etaMins ?? 0 : 0);
  const choices = [...new Set([base - 10, base - 5, base, base + 10, base + 20].filter((m) => m >= 10))];
  const r = await ask({
    title: `Accept #${o.no}`,
    body: `<p>${o.type === 'delivery' ? 'When will it reach the customer?' : 'When will it be ready to pick up?'} They’ll see this time.</p>
      <div class="a-chips">${choices.map((m) => `<label><input type="radio" name="mins" value="${m}" ${m === base ? 'checked' : ''}><span>${m} min</span></label>`).join('')}</div>`,
    ok: 'Accept order',
  });
  return r ? Number(r.mins) : 0;
}

async function pickRider(ctx: Ctx) {
  const riders = ctx.data.priv.riders;
  const r = await ask({
    title: 'Who’s taking it?',
    body: `${riders.length ? `<div class="a-chips">${riders.map((x, i) => `<label><input type="radio" name="rider" value="${esc(x)}" ${i === 0 ? 'checked' : ''}><span>${esc(x)}</span></label>`).join('')}</div>` : ''}
      <label class="a-field"><span>${riders.length ? 'Or someone else' : 'Rider’s name'}</span><input name="other" maxlength="40" ${riders.length ? '' : 'required'}></label>`,
    ok: 'Send out',
  });
  if (!r) return '';
  return (r.other || r.rider || '').trim();
}

/* ---------------- order detail ---------------- */

let detail: HTMLDialogElement | null = null;

export function openDetail(ctx: Ctx, id: string) {
  const o0 = ctx.orders.get(id);
  if (!o0) return toast('That order isn’t loaded. Try All orders with a wider date range.', undefined, 'err');
  ack(ackKey(o0));
  detail?.remove();
  const d = document.createElement('dialog');
  d.className = 'a-drawer';
  document.body.appendChild(d);
  detail = d;
  let proofUrl = '';

  const paint = async () => {
    const o = ctx.orders.get(id)!;
    if (o.payment.proof && !proofUrl) proofUrl = await ctx.be.mediaUrl(o.payment.proof).catch(() => '');
    const c = o.customer;
    const intl = c.phone.replace(/^0/, '92');
    const link = `${ctx.site}#order=${o.id}.${o.token}`;
    const waText = encodeURIComponent(waMessage(ctx, o, link));
    const maps = c.address ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${c.address}, ${c.zone ?? ''}, ${ctx.cfg.visit.address.at(-1) ?? ''}`)}` : '';
    const who = ctx.me;
    const can = (k: OrderAction['kind']) => allowed(k, who);
    const p = primary(o);
    d.innerHTML = `<div class="a-drawer__panel">
      <header class="a-drawer__head">
        <div><h2>#${o.no} <span class="a-status-tag is-${o.status}">${esc(statusLabel(o))}</span></h2>
        <p class="a-muted">${o.type === 'delivery' ? 'Delivery' : 'Pickup'} · placed ${day(o.createdAt)} ${time(o.createdAt)} (${minsSince(o.createdAt) < 1 ? 'just now' : `${ago(o.createdAt)} ago`})${o.eta ? ` · due ${time(o.eta)}` : ''}</p></div>
        <button class="a-icon" data-x aria-label="Close">✕</button>
      </header>
      <div class="a-drawer__body">
        ${o.status === 'awaiting_payment' ? paymentBox(o, proofUrl, can('verify')) : ''}
        <section class="a-box">
          <h3>Customer</h3>
          <p class="a-big">${esc(c.name)}</p>
          <p><a href="tel:${esc(c.phone)}">${prettyPhone(c.phone)}</a> ·
             <a href="https://wa.me/${intl}?text=${waText}" target="_blank" rel="noopener">WhatsApp</a>
             <button class="a-link" data-copy="${esc(link)}">Copy tracking link</button></p>
          ${c.address ? `<p>${esc(c.address)}${c.landmark ? `<br><small>Near ${esc(c.landmark)}</small>` : ''}<br><b>${esc(c.zone ?? '')}</b> ${maps ? `· <a href="${maps}" target="_blank" rel="noopener">Map</a>` : ''}</p>` : '<p>Pickup at the counter</p>'}
          ${orderCount(ctx, c.phone) > 1 ? `<p class="a-muted">${orderCount(ctx, c.phone)} orders from this number</p>` : '<p class="a-muted">First order from this number</p>'}
        </section>
        <section class="a-box">
          <h3>Items</h3>
          <ul class="a-lines">${o.lines
            .map(
              (l) => `<li><b>${l.qty}×</b><div><strong>${esc(l.name)}</strong>${l.mods.map((m) => `<span>+ ${m.qty > 1 ? m.qty + '× ' : ''}${esc(m.name)}</span>`).join('')}${l.note ? `<em>“${esc(l.note)}”</em>` : ''}</div><span>${money(l.total)}</span></li>`,
            )
            .join('')}</ul>
          ${o.note ? `<p class="a-note">Note: “${esc(o.note)}”</p>` : ''}
          <dl class="a-bill">
            <div><dt>Subtotal</dt><dd>${money(o.pricing.subtotal)}</dd></div>
            ${o.type === 'delivery' ? `<div><dt>Delivery</dt><dd>${money(o.pricing.delivery)}</dd></div>` : ''}
            ${o.pricing.discount ? `<div><dt>Discount ${esc(o.pricing.coupon ?? '')}</dt><dd>− ${money(o.pricing.discount)}</dd></div>` : ''}
            ${o.pricing.tax ? `<div><dt>Tax</dt><dd>${money(o.pricing.tax)}</dd></div>` : ''}
            <div class="a-bill__total"><dt>Total</dt><dd>${money(o.pricing.total)}</dd></div>
            <div><dt>Payment</dt><dd>${payBadge(o)}${o.payment.cashCollected !== undefined ? ` ${money(o.payment.cashCollected)} collected` : ''}</dd></div>
          </dl>
        </section>
        <section class="a-box">
          <h3>Timeline</h3>
          <ol class="a-timeline">${o.events
            .map((ev) => `<li><time>${time(ev.at)}</time><span><b>${esc(ev.status === 'payment' ? 'Payment' : statusLabel({ ...o, status: ev.status as OrderStatus }))}</b> · ${esc(ev.by)}${ev.note ? `<br><small>${esc(ev.note)}</small>` : ''}</span></li>`)
            .join('')}</ol>
        </section>
      </div>
      <footer class="a-drawer__foot">
        ${p && p.act !== 'open' ? `<button class="a-btn a-btn--brand" data-act="${p.act}">${p.label}</button>` : ''}
        ${o.status === 'preparing' && o.type === 'delivery' ? '<button class="a-btn" data-act="dispatch">Send out now</button>' : ''}
        ${o.status === 'preparing' && o.type === 'pickup' ? '<button class="a-btn" data-act="picked_up">Picked up</button>' : ''}
        <button class="a-btn" data-print="kitchen">Print kitchen ticket</button>
        <button class="a-btn" data-print="receipt">Print receipt</button>
        ${isOpenOrder(o) && can('cancel') ? '<button class="a-btn a-btn--danger" data-cancel>Cancel order</button>' : ''}
        ${ctx.can(['owner']) && !ctx.data.priv.blockedPhones.includes(c.phone) ? '<button class="a-btn a-btn--ghost" data-block>Block this number</button>' : ''}
      </footer>
    </div>`;
  };

  d.addEventListener('click', async (e) => {
    const t = e.target as HTMLElement;
    if (t === d || t.closest('[data-x]')) return d.close();
    const o = ctx.orders.get(id)!;
    const a = t.closest<HTMLElement>('[data-act]');
    if (a) {
      await quickAction(ctx, o, a.dataset.act!);
      return paint();
    }
    const pr = t.closest<HTMLElement>('[data-print]');
    if (pr) return printTicket(ctx, o, pr.dataset.print as 'kitchen' | 'receipt');
    const cp = t.closest<HTMLElement>('[data-copy]');
    if (cp) {
      await navigator.clipboard.writeText(cp.dataset.copy!).then(() => toast('Link copied'), () => toast(esc(cp.dataset.copy!)));
      return;
    }
    if (t.closest('[data-verify]')) {
      await run(ctx, o, { kind: 'verify' }, `#${o.no}: payment verified, sent to the kitchen`);
      return paint();
    }
    if (t.closest('[data-reject]')) {
      const r = await ask({
        title: `Payment for #${o.no} not found?`,
        body: `<p>The customer will see your reason and can send the details again.</p>
          <label class="a-field"><span>Reason</span><select name="reason"><option>No payment with this TID</option><option>Amount doesn’t match</option><option>Paid to the wrong account</option><option>Screenshot unclear</option></select></label>`,
        ok: 'Send back to customer',
        danger: true,
      });
      if (r) await run(ctx, o, { kind: 'reject', reason: r.reason }, `#${o.no}: sent back to the customer`);
      return paint();
    }
    if (t.closest('[data-cancel]')) {
      const r = await ask({
        title: `Cancel #${o.no}?`,
        body: `<p>The customer sees the reason on their order page.</p>
          <label class="a-field"><span>Reason</span><select name="reason"><option>Customer asked to cancel</option><option>An item ran out</option><option>We couldn’t reach you on the phone</option><option>Outside our delivery area</option><option>We’re too busy to take it right now</option><option>Suspected fake order</option></select></label>
          <label class="a-field"><span>Or write your own</span><input name="other" maxlength="140"></label>`,
        ok: 'Cancel order',
        danger: true,
      });
      if (r) await run(ctx, o, { kind: 'cancel', reason: r.other || r.reason }, `#${o.no} cancelled`);
      return paint();
    }
    if (t.closest('[data-block]')) {
      const ok = await ask({ title: `Block ${prettyPhone(o.customer.phone)}?`, body: '<p>This number won’t be able to order online. They can still call. You can unblock it in Customers.</p>', ok: 'Block', danger: true });
      if (ok) await ctx.save('priv', { ...ctx.data.priv, blockedPhones: [...ctx.data.priv.blockedPhones, o.customer.phone] }, 'Number blocked');
      return paint();
    }
  });
  const off = ctx.onOrders((x) => x?.id === id && d.open && paint());
  d.addEventListener('close', () => {
    off();
    d.remove();
    if (location.hash.split('/').length > 2 && !location.hash.endsWith('/all')) history.replaceState(null, '', '#/orders');
  });
  paint().then(() => d.showModal());
}

function paymentBox(o: Order, proofUrl: string, canVerify: boolean) {
  const p = o.payment;
  if (p.status === 'awaiting' || p.status === 'rejected')
    return `<section class="a-box a-box--warn"><h3>Waiting for the customer to pay</h3><p>They were asked to send exactly <b>${money(o.pricing.total)}</b>. ${p.status === 'rejected' ? `You sent it back: “${esc(p.reason ?? '')}”.` : ''} Unpaid orders cancel themselves.</p></section>`;
  return `<section class="a-box a-box--warn">
    <h3>Check this payment</h3>
    <p>Look for <b>${money(o.pricing.total)}</b> with transaction ID <code class="a-big">${esc(p.tid ?? '')}</code> in your wallet app.</p>
    ${proofUrl ? `<a href="${proofUrl}" target="_blank" rel="noopener"><img class="a-proof" src="${proofUrl}" alt="Payment screenshot"></a>` : '<p class="a-muted">No screenshot sent.</p>'}
    ${canVerify ? '<div class="a-row"><button class="a-btn a-btn--brand" data-verify>Money received: send to kitchen</button><button class="a-btn a-btn--danger" data-reject>Not found</button></div>' : '<p class="a-muted">Only an owner or manager can verify payments.</p>'}
  </section>`;
}

function orderCount(ctx: Ctx, phone: string) {
  let n = 0;
  for (const o of ctx.orders.values()) if (o.customer.phone === phone) n++;
  return n;
}

function waMessage(ctx: Ctx, o: Order, link: string) {
  const n = ctx.cfg.name;
  const hi = `Assalam o Alaikum ${o.customer.name}! `;
  switch (o.status) {
    case 'awaiting_payment':
      return `${hi}Your ${n} order #${o.no} is waiting for payment of ${money(o.pricing.total)}. Details: ${link}`;
    case 'new':
    case 'preparing':
      return `${hi}Your ${n} order #${o.no} is being prepared${o.eta ? `, expected by ${time(o.eta)}` : ''}. Track it: ${link}`;
    case 'ready':
      return o.type === 'pickup' ? `${hi}Your ${n} order #${o.no} is ready to pick up.` : `${hi}Your ${n} order #${o.no} is ready and leaving shortly.`;
    case 'out':
      return `${hi}Your ${n} order #${o.no} is on the way${o.rider ? ` with ${o.rider}` : ''}. Please keep ${money(o.pricing.total)} ready${o.payment.method === 'cod' ? ' in cash' : ''}.`;
    default:
      return `${hi}About your ${n} order #${o.no}: `;
  }
}

/* ---------------- printing (80 mm thermal printers) ---------------- */

export function printTicket(ctx: Ctx, o: Order, kind: 'kitchen' | 'receipt') {
  const c = o.customer;
  const kitchen = kind === 'kitchen';
  const html = `<!doctype html><html><head><meta charset="utf-8"><title>#${o.no}</title><style>
    @page { size: 80mm auto; margin: 4mm; }
    body { font: 13px/1.35 ui-monospace, Menlo, Consolas, monospace; width: 72mm; margin: 0; color: #000; }
    h1 { font-size: ${kitchen ? 28 : 18}px; margin: 0 0 2px; } h2 { font-size: 14px; margin: 8px 0 4px; }
    .c { text-align: center; } hr { border: 0; border-top: 1px dashed #000; margin: 6px 0; }
    .l { display: flex; gap: 6px; ${kitchen ? 'font-size: 17px; font-weight: 700;' : ''} margin-top: 4px; } .l span:first-child { min-width: 26px; } .l span:last-child { margin-left: auto; }
    .m { padding-left: 32px; ${kitchen ? 'font-size: 15px;' : ''} } .n { padding-left: 32px; font-weight: 700; font-style: italic; }
    .r { display: flex; justify-content: space-between; } .t { font-weight: 700; font-size: 16px; }
  </style></head><body>
    <div class="c"><h1>#${o.no}</h1><div>${o.type === 'delivery' ? 'DELIVERY' : 'PICKUP'} · ${time(o.createdAt)}${o.eta ? ` · DUE ${time(o.eta)}` : ''}</div>${kitchen ? '' : `<div>${esc(ctx.cfg.name)}</div><div>${esc(ctx.data.store.phone)}</div>`}</div>
    <hr>
    ${o.lines
      .map(
        (l) => `<div class="l"><span>${l.qty}×</span><span>${esc(l.name)}</span>${kitchen ? '' : `<span>${l.total.toLocaleString('en-US')}</span>`}</div>
      ${l.mods.map((m) => `<div class="m">+ ${m.qty > 1 ? m.qty + '× ' : ''}${esc(m.name)}</div>`).join('')}${l.note ? `<div class="n">** ${esc(l.note)}</div>` : ''}`,
      )
      .join('')}
    ${o.note ? `<hr><div class="n" style="padding:0">NOTE: ${esc(o.note)}</div>` : ''}
    <hr>
    ${
      kitchen
        ? `<div>${esc(c.name)}${o.customer.zone ? ` · ${esc(o.customer.zone)}` : ''}</div>`
        : `<div class="r"><span>Subtotal</span><span>${o.pricing.subtotal.toLocaleString('en-US')}</span></div>
      ${o.type === 'delivery' ? `<div class="r"><span>Delivery</span><span>${o.pricing.delivery.toLocaleString('en-US')}</span></div>` : ''}
      ${o.pricing.discount ? `<div class="r"><span>Discount</span><span>-${o.pricing.discount.toLocaleString('en-US')}</span></div>` : ''}
      ${o.pricing.tax ? `<div class="r"><span>Tax</span><span>${o.pricing.tax.toLocaleString('en-US')}</span></div>` : ''}
      <div class="r t"><span>TOTAL ${esc(ctx.cfg.currency)}</span><span>${o.pricing.total.toLocaleString('en-US')}</span></div>
      <div>${o.payment.method === 'cod' ? 'CASH' : `WALLET · TID ${esc(o.payment.tid ?? '-')}`}</div>
      <hr><div>${esc(c.name)} · ${prettyPhone(c.phone)}</div>${c.address ? `<div>${esc(c.address)}${c.landmark ? `, near ${esc(c.landmark)}` : ''}, ${esc(c.zone ?? '')}</div>` : ''}
      <hr><div class="c">Thank you!</div>`
    }
  </body></html>`;
  const f = document.createElement('iframe');
  f.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0';
  document.body.appendChild(f);
  f.contentDocument!.open();
  f.contentDocument!.write(html);
  f.contentDocument!.close();
  setTimeout(() => {
    f.contentWindow!.focus();
    f.contentWindow!.print();
    setTimeout(() => f.remove(), 2000);
  }, 150);
}

/* ---------------- CSV ---------------- */

function csv(rows: Order[]) {
  const q = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const head = ['Order', 'Placed', 'Status', 'Type', 'Customer', 'Phone', 'Area', 'Address', 'Items', 'Subtotal', 'Delivery', 'Discount', 'Tax', 'Total', 'Payment', 'Payment status', 'TID', 'Cash collected', 'Rider', 'Cancel reason'];
  const lines = rows.map((o) =>
    [
      o.no, `${dayKey(o.createdAt)} ${time(o.createdAt)}`, statusLabel(o), o.type, o.customer.name, o.customer.phone, o.customer.zone, o.customer.address,
      o.lines.map((l) => `${l.qty}x ${l.name}${l.mods.length ? ` (${l.mods.map((m) => `${m.qty > 1 ? m.qty + 'x ' : ''}${m.name}`).join(', ')})` : ''}`).join('; '),
      o.pricing.subtotal, o.pricing.delivery, o.pricing.discount, o.pricing.tax, o.pricing.total, o.payment.method, o.payment.status, o.payment.tid, o.payment.cashCollected, o.rider, o.cancelReason,
    ].map(q).join(','),
  );
  download(`orders-${dayKey(new Date())}.csv`, [head.map(q).join(','), ...lines].join('\n'));
}
