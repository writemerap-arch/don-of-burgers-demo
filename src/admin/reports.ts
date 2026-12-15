/** Reports (sales, top items, busy hours, rider cash) and Customers (by phone number). */
import type { Ctx } from './main';
import type { Order } from '../shop/types';
import { normalizePhone, prettyPhone } from '../shop/pricing';
import { openDetail } from './orders';
import { $, day, dayKey, download, esc, fail, money } from './ui';

const done = (o: Order) => o.status === 'delivered' || o.status === 'picked_up';

/** start of a day in the restaurant's timezone, as an ISO instant (PKT is UTC+5 all year) */
const startOf = (key: string) => new Date(`${key}T00:00:00+05:00`).toISOString();

export function renderReports(ctx: Ctx, el: HTMLElement) {
  let range: 'today' | 'yesterday' | '7' | '30' = 'today';

  const window_ = () => {
    const today = dayKey(new Date());
    const back = (n: number) => dayKey(new Date(Date.now() - n * 86400_000));
    if (range === 'today') return { from: today, to: today, label: 'Today' };
    if (range === 'yesterday') return { from: back(1), to: back(1), label: 'Yesterday' };
    if (range === '7') return { from: back(6), to: today, label: 'Last 7 days' };
    return { from: back(29), to: today, label: 'Last 30 days' };
  };

  async function paint() {
    const w = window_();
    await ctx.loadSince(startOf(w.from)).catch(fail);
    const all = [...ctx.orders.values()].filter((o) => {
      const d = dayKey(o.createdAt);
      return d >= w.from && d <= w.to;
    });
    const sold = all.filter(done);
    const cancelled = all.filter((o) => o.status === 'cancelled');
    const revenue = sold.reduce((a, o) => a + o.pricing.total, 0);
    const food = sold.reduce((a, o) => a + o.pricing.subtotal - o.pricing.discount, 0);
    const cod = sold.filter((o) => o.payment.method === 'cod');
    const cash = cod.reduce((a, o) => a + (o.payment.cashCollected ?? o.pricing.total), 0);
    const wallet = sold.filter((o) => o.payment.method === 'wallet').reduce((a, o) => a + o.pricing.total, 0);
    const deliveries = sold.filter((o) => o.type === 'delivery').length;
    const open = all.filter((o) => !done(o) && o.status !== 'cancelled').length;

    // top items
    const items = new Map<string, { name: string; qty: number; sales: number }>();
    for (const o of sold)
      for (const l of o.lines) {
        const x = items.get(l.itemId) ?? { name: l.name, qty: 0, sales: 0 };
        x.qty += l.qty;
        x.sales += l.total;
        items.set(l.itemId, x);
      }
    const top = [...items.values()].sort((a, b) => b.qty - a.qty).slice(0, 10);

    // orders by hour of day (restaurant time)
    const hours = Array.from({ length: 24 }, () => 0);
    for (const o of sold) hours[Number(new Date(o.createdAt).toLocaleString('en-US', { hour: 'numeric', hourCycle: 'h23', timeZone: ctx.data.store.timezone })) % 24]++;
    const first = hours.findIndex((n) => n > 0);
    const last = 23 - [...hours].reverse().findIndex((n) => n > 0);
    const span = first < 0 ? [] : Array.from({ length: last - first + 1 }, (_, i) => first + i);
    const peak = Math.max(1, ...hours);
    const h12 = (h: number) => `${h % 12 || 12}${h < 12 ? 'am' : 'pm'}`;

    // cash each rider brought back (COD delivered)
    const riders = new Map<string, { n: number; cash: number; short: number }>();
    for (const o of cod.filter((x) => x.type === 'delivery')) {
      const k = o.rider || 'No rider recorded';
      const r = riders.get(k) ?? { n: 0, cash: 0, short: 0 };
      r.n++;
      r.cash += o.payment.cashCollected ?? o.pricing.total;
      r.short += Math.max(0, o.pricing.total - (o.payment.cashCollected ?? o.pricing.total));
      riders.set(k, r);
    }

    const tile = (label: string, value: string, sub = '') => `<div class="a-tile"><span>${label}</span><b>${value}</b>${sub ? `<small>${sub}</small>` : ''}</div>`;
    el.innerHTML = `<div class="a-head"><h1>Reports</h1>
        <div class="a-seg" role="tablist">${(['today', 'yesterday', '7', '30'] as const).map((r) => `<button role="tab" data-range="${r}" aria-selected="${r === range}">${{ today: 'Today', yesterday: 'Yesterday', '7': '7 days', '30': '30 days' }[r]}</button>`).join('')}</div>
        <button class="a-btn a-btn--sm" data-csv>Download CSV</button></div>
      <p class="a-muted">${w.label}: ${w.from === w.to ? day(startOf(w.from)) : `${day(startOf(w.from))} – ${day(startOf(w.to))}`}. Sales count delivered and picked-up orders only.${open ? ` ${open} order${open > 1 ? 's are' : ' is'} still open.` : ''}</p>
      <div class="a-tiles">
        ${tile('Sales', money(revenue), `food ${money(food)} · delivery ${money(revenue - food)}`)}
        ${tile('Orders', String(sold.length), `${deliveries} delivery · ${sold.length - deliveries} pickup`)}
        ${tile('Average order', sold.length ? money(revenue / sold.length) : '–')}
        ${tile('Cancelled', String(cancelled.length), all.length ? `${Math.round((cancelled.length / all.length) * 100)}% of orders` : '')}
        ${tile('Cash collected', money(cash), `${cod.length} cash order${cod.length === 1 ? '' : 's'}`)}
        ${tile('Wallet payments', money(wallet), `${sold.length - cod.length} order${sold.length - cod.length === 1 ? '' : 's'}`)}
      </div>
      <div class="a-grid a-grid--2">
        <section class="a-card a-pad">
          <h2>Busiest hours</h2>
          ${
            span.length
              ? `<div class="a-bars" role="img" aria-label="Completed orders by hour: ${span.map((h) => `${h12(h)} ${hours[h]}`).join(', ')}">
              ${span.map((h) => `<div class="a-bar" tabindex="0"><span class="a-bar__tip">${h12(h)}: ${hours[h]} order${hours[h] === 1 ? '' : 's'}</span><i style="height:${(hours[h] / peak) * 100}%"></i><small>${h % 3 === first % 3 ? h12(h) : ''}</small></div>`).join('')}
            </div>
            <details class="a-details"><summary>Show as a table</summary><table class="a-table"><thead><tr><th>Hour</th><th class="num">Orders</th></tr></thead><tbody>${span.map((h) => `<tr><td>${h12(h)}</td><td class="num">${hours[h]}</td></tr>`).join('')}</tbody></table></details>`
              : '<p class="a-empty">No completed orders yet.</p>'
          }
        </section>
        <section class="a-card a-pad">
          <h2>Top items</h2>
          ${top.length ? `<table class="a-table"><thead><tr><th>Item</th><th class="num">Sold</th><th class="num">Sales</th></tr></thead><tbody>${top.map((t) => `<tr><td>${esc(t.name)}</td><td class="num">${t.qty}</td><td class="num">${money(t.sales)}</td></tr>`).join('')}</tbody></table>` : '<p class="a-empty">Nothing sold yet.</p>'}
        </section>
        <section class="a-card a-pad">
          <h2>Cash from riders</h2>
          <p class="a-muted">Cash-on-delivery orders each rider delivered. Check it against the cash they hand in at closing.</p>
          ${riders.size ? `<table class="a-table"><thead><tr><th>Rider</th><th class="num">Orders</th><th class="num">Cash</th><th class="num">Short</th></tr></thead><tbody>${[...riders].map(([k, r]) => `<tr><td>${esc(k)}</td><td class="num">${r.n}</td><td class="num">${money(r.cash)}</td><td class="num${r.short ? ' a-bad' : ''}">${r.short ? money(r.short) : '–'}</td></tr>`).join('')}</tbody></table>` : '<p class="a-empty">No cash deliveries yet.</p>'}
        </section>
      </div>`;
  }

  el.addEventListener('click', (e) => {
    const t = e.target as HTMLElement;
    const r = t.closest<HTMLElement>('[data-range]');
    if (r) {
      range = r.dataset.range as typeof range;
      paint();
    }
    if (t.closest('[data-csv]')) {
      const w = window_();
      const rows = [...ctx.orders.values()].filter((o) => dayKey(o.createdAt) >= w.from && dayKey(o.createdAt) <= w.to);
      const q = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
      download(
        `sales-${w.from}-to-${w.to}.csv`,
        [['Order', 'Date', 'Status', 'Type', 'Area', 'Payment', 'Subtotal', 'Discount', 'Delivery', 'Tax', 'Total'].map(q).join(','), ...rows.map((o) => [o.no, dayKey(o.createdAt), o.status, o.type, o.customer.zone, o.payment.method, o.pricing.subtotal, o.pricing.discount, o.pricing.delivery, o.pricing.tax, o.pricing.total].map(q).join(','))].join('\n'),
      );
    }
  });
  const off = ctx.onOrders(() => paint());
  paint();
  return off;
}

export function renderCustomers(ctx: Ctx, el: HTMLElement) {
  let q = '';
  let loaded = false;

  async function paint() {
    if (!loaded) {
      await ctx.loadSince(new Date(Date.now() - 90 * 86400_000).toISOString()).catch(fail);
      loaded = true;
    }
    const by = new Map<string, { name: string; phone: string; zone: string; orders: Order[]; spent: number; cancelled: number }>();
    for (const o of ctx.orders.values()) {
      const c = by.get(o.customer.phone) ?? { name: o.customer.name, phone: o.customer.phone, zone: o.customer.zone ?? '', orders: [], spent: 0, cancelled: 0 };
      c.orders.push(o);
      if (done(o)) c.spent += o.pricing.total;
      if (o.status === 'cancelled') c.cancelled++;
      by.set(o.customer.phone, c);
    }
    const blocked = new Set(ctx.data.priv.blockedPhones.map(normalizePhone));
    const needle = q.trim().toLowerCase();
    const rows = [...by.values()]
      .map((c) => ({ ...c, last: c.orders.sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0] }))
      .filter((c) => !needle || `${c.name} ${c.phone} ${c.zone}`.toLowerCase().includes(needle))
      .sort((a, b) => b.spent - a.spent || b.orders.length - a.orders.length);
    const owner = ctx.can(['owner']);
    el.innerHTML = `<div class="a-head"><h1>Customers</h1><input class="a-search" type="search" placeholder="Search name, number, area" value="${esc(q)}" data-q></div>
      <p class="a-muted">Everyone who ordered in the last 90 days, by phone number. Regulars first.</p>
      <div class="a-tablewrap"><table class="a-table">
        <thead><tr><th>Customer</th><th>Area</th><th class="num">Orders</th><th class="num">Spent</th><th>Last order</th><th></th></tr></thead>
        <tbody>${rows
          .map(
            (c) => `<tr class="${blocked.has(c.phone) ? 'is-blocked' : ''}"><td><b>${esc(c.name)}</b><small><a href="tel:${c.phone}">${prettyPhone(c.phone)}</a></small></td><td>${esc(c.zone || 'Pickup')}</td>
            <td class="num">${c.orders.length}${c.cancelled ? `<small class="a-bad">${c.cancelled} cancelled</small>` : ''}</td><td class="num">${money(c.spent)}</td>
            <td><button class="a-link" data-order="${c.last.id}">#${c.last.no} · ${day(c.last.createdAt)}</button></td>
            <td>${owner ? `<button class="a-btn a-btn--sm ${blocked.has(c.phone) ? '' : 'a-btn--ghost'}" data-block="${c.phone}">${blocked.has(c.phone) ? 'Unblock' : 'Block'}</button>` : blocked.has(c.phone) ? 'Blocked' : ''}</td></tr>`,
          )
          .join('') || '<tr><td colspan="6" class="a-empty">No customers yet.</td></tr>'}</tbody></table></div>`;
  }

  el.addEventListener('input', (e) => {
    if (!(e.target as HTMLElement).matches('[data-q]')) return;
    q = (e.target as HTMLInputElement).value;
    paint().then(() => {
      const s = $('[data-q]', el) as HTMLInputElement;
      s.focus();
      s.setSelectionRange(s.value.length, s.value.length);
    });
  });
  el.addEventListener('click', async (e) => {
    const t = e.target as HTMLElement;
    const o = t.closest<HTMLElement>('[data-order]');
    if (o) return openDetail(ctx, o.dataset.order!);
    const b = t.closest<HTMLElement>('[data-block]');
    if (b) {
      const phone = b.dataset.block!;
      const list = ctx.data.priv.blockedPhones.map(normalizePhone);
      const next = list.includes(phone) ? list.filter((x) => x !== phone) : [...list, phone];
      if (await ctx.save('priv', { ...ctx.data.priv, blockedPhones: next }, list.includes(phone) ? 'Unblocked' : 'Blocked: they can’t order online')) paint();
    }
  });
  paint();
}
