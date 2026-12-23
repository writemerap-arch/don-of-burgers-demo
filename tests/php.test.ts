/**
 * The website (TypeScript) and the server (server/api/lib/rules.php) must agree on every bill and
 * every order step. Runs both on the shared cases plus hundreds of random orders.
 * Needs `php` on the PATH; skipped without it.
 */
import { execFileSync, spawnSync } from 'node:child_process';
import { describe, expect, it } from 'vitest';
import { applyAction, buildOrder, type OrderAction } from '../src/shop/orders';
import { couponDiscount, lineKey, localNow, normalizePhone, storeState } from '../src/shop/pricing';
import type { Coupon, Order, PlaceOrderRequest, Staff, StoreSettings } from '../src/shop/types';
import { catalog, priv, store, vectors } from './fixture';
import { NOW, place } from './place';

const hasPhp = spawnSync('php', ['-v']).status === 0;
type Res = { value?: unknown; error?: string };
const php = (calls: [string, unknown[]][]): Res[] =>
  JSON.parse(execFileSync('php', ['tests/php/harness.php'], { input: JSON.stringify(calls), encoding: 'utf8', maxBuffer: 1 << 28 }));
const plain = (v: unknown) => JSON.parse(JSON.stringify(v)); // drops undefined, like the wire does

/** small seeded random generator, so a failure can be repeated */
const rng = (seed: number) => () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32);

function randomCase(r: () => number) {
  // half the cases are mostly sensible (first choice wins more often), so plenty become real orders
  const tidy = r() < 0.6;
  const pick = <T>(a: T[]) => (tidy && r() < 0.93 ? a[0] : a[Math.floor(r() * a.length)]);
  const items = [...catalog.categories.flatMap((c) => c.items.map((i) => i.id)), 'ghost'];
  const opts = catalog.groups.flatMap((g) => g.options.map((o) => `${g.id}:${o.id}`)).concat('x:y', 'nocolon');
  const s: StoreSettings = {
    ...store,
    status: pick(['open', 'open', 'open', 'busy', 'closed']),
    useHours: !tidy && r() < 0.5,
    orderTypes: { delivery: r() > 0.1, pickup: r() > 0.1 },
    freeDeliveryOver: pick([0, 1000, 3000]),
    tax: { label: 'GST', rate: [0, 5, 13, 16, 17.5][Math.floor(r() * 5)], inclusive: r() < 0.4 },
    payments: { ...store.payments, cod: r() > 0.1, wallet: r() > 0.2 },
  };
  const lines = Array.from({ length: Math.floor(r() * 5) + (tidy ? 1 : 0) }, () => {
    const itemId = tidy ? items[Math.floor(r() * 2)] : pick(items);
    const o: Record<string, number> = {};
    for (let i = Math.floor(r() * 4); i > 0; i--) o[opts[Math.floor(r() * (tidy ? 4 : opts.length))]] = pick([1, 0, 1, 1, 2, 3, -1, 1.7]);
    return { key: lineKey(itemId, o), itemId, qty: tidy ? 1 + Math.floor(r() * 6) : pick([1, 1, 2, 3, 0, -2, 60, 2.5]), opts: o, note: pick([undefined, '', '  no onions ', 'زیادہ چٹنی']) };
  });
  const req: PlaceOrderRequest = {
    type: pick(['delivery', 'pickup']),
    customer: { name: pick(['Ahmed', '  ', 'سارہ']), phone: pick(['0300 1234567', '+92 0300 1234567', '12345', '+923211234567']), zoneId: pick(['near', 'far', 'gone', undefined as never]), address: pick(['House 1, Street 2', 'x', '']), landmark: pick(['', 'Masjid', undefined as never]) },
    lines: lines as never,
    payment: pick(['cod', 'wallet']),
    note: pick(['', 'ring twice', undefined as never]),
    coupon: tidy ? [undefined, 'ten', ' FLAT ', 'HUGE'][Math.floor(r() * 4)] : pick([undefined, '', 'ten', ' FLAT ', 'HUGE', 'OLD', 'USED', 'NOPE']),
  };
  return { s, req, now: new Date(NOW.getTime() + Math.floor(r() * 14 * 86400_000)) };
}

describe.skipIf(!hasPhp)('PHP rules match the website', () => {
  it('shared pricing cases', () => {
    const calls = vectors.map((v): [string, unknown[]] => {
      const s = v.tax ? { ...store, tax: { label: 'GST', ...v.tax } } : store;
      const req = { type: v.type, customer: { name: 'Test', phone: '0300 1234567', zoneId: v.zone, address: 'House 1, Street 2' }, lines: v.lines.map((l) => ({ key: lineKey(l.itemId, l.opts ?? {}), itemId: l.itemId, qty: l.qty, opts: l.opts ?? {} })), payment: 'cod', coupon: v.coupon };
      return ['build_order', [catalog, s, priv, req, NOW.getTime(), 1001, 'x', 't']];
    });
    php(calls).forEach((r, i) => expect(r.value, vectors[i].name).toEqual(plain(place(vectors[i]))));
  });

  it('2,500 random orders, good and bad', () => {
    const r = rng(20261223);
    const cases = Array.from({ length: 2500 }, () => randomCase(r));
    const got = php(cases.map(({ s, req, now }) => ['build_order', [catalog, s, priv, req, now.getTime(), 7, 'id', 'tok']]));
    let ok = 0;
    cases.forEach(({ s, req, now }, i) => {
      const want = plain(buildOrder({ catalog, store: s, priv }, req, { now, no: 7, id: 'id', token: 'tok' }));
      if (want.ok) ok++;
      expect(got[i].value, `case ${i}: ${JSON.stringify({ req, now, s: { ...s, zones: 0, hours: 0 } })}`).toEqual(want);
    });
    expect(ok).toBeGreaterThan(150); // the generator makes real orders too, not only broken ones
  });

  it('every action, by every role, in random order', () => {
    const r = rng(99);
    const pick = <T>(a: T[]) => a[Math.floor(r() * a.length)];
    const actions = (): OrderAction =>
      pick<OrderAction>([
        { kind: 'accept', mins: pick([1, 20, 34.5, 500]) }, { kind: 'ready' }, { kind: 'dispatch', rider: pick([' Ali ', '']) }, { kind: 'delivered' }, { kind: 'delivered', cash: 500 },
        { kind: 'picked_up' }, { kind: 'cancel', reason: pick(['Too busy', ' ']) }, { kind: 'verify' }, { kind: 'reject', reason: 'No payment' }, { kind: 'claim', tid: pick(['TID123456', 'x']), proof: pick([undefined, 'p.jpg']) }, { kind: 'expire' },
      ]);
    for (let round = 0; round < 12; round++) {
      let orders: Order[] = Array.from({ length: 60 }, () => {
        const b = buildOrder({ catalog, store, priv }, { type: pick(['delivery', 'pickup']), customer: { name: 'A', phone: '03001234567', zoneId: 'near', address: 'House 1' }, lines: [{ key: 'k', itemId: catalog.categories[0].items[0].id, qty: 1, opts: {} }], payment: pick(['cod', 'wallet']) }, { now: NOW, no: 1, id: 'i', token: 't' });
        if (!b.ok) throw new Error(b.errors.join());
        return plain(b.order) as Order;
      });
      for (let step = 0; step < 4; step++) {
        const at = new Date(NOW.getTime() + (step + 1) * 61_234);
        const plan = orders.map(() => ({ a: actions(), who: pick<'customer' | 'system' | Staff>(['customer', 'system', { name: 'Boss', role: 'owner' }, { name: 'Boss', role: 'owner' }, { name: 'M', role: 'manager' }, { name: 'Cook', role: 'kitchen' }]) }));
        const got = php(orders.map((o, i) => { const w = plan[i].who; return ['apply_action', [o, plan[i].a, typeof w === 'string' ? w : w.role, typeof w === 'string' ? w : w.name, at.getTime()]]; }));
        orders = orders.map((o, i) => {
          let want: Res;
          try {
            want = { value: plain(applyAction(o, plan[i].a, plan[i].who, at)) };
          } catch (e) {
            want = { error: (e as Error).message };
          }
          expect(got[i], `${JSON.stringify(plan[i])} on ${o.status}/${o.payment.status}`).toEqual(want);
          return (want.value as Order) ?? o;
        });
      }
    }
  });

  it('opening hours around the clock, phones and coupons', () => {
    const hours = [{ day: 'Monday', open: '1:00 PM', close: '12:30 AM' }, { day: 'Tuesday', open: '13:00', close: '11 PM' }, { day: 'Friday', open: '2:30 PM', close: '2:00 AM' }, { day: 'Sunday', open: 'closed', close: '' }];
    const s = { ...store, useHours: true, hours, status: 'open' as const };
    const times = Array.from({ length: 7 * 48 }, (_, i) => new Date(NOW.getTime() + i * 1800_000));
    php(times.map((t) => ['store_state', [s, t.getTime()]])).forEach((r, i) => {
      const w = storeState(s, times[i]);
      expect(r.value, times[i].toISOString()).toEqual({ open: w.open, message: w.message });
    });
    php(times.map((t) => ['local_now', ['Asia/Karachi', t.getTime()]])).forEach((r, i) => expect(r.value).toEqual(localNow('Asia/Karachi', times[i])));
    const phones = ['0300-1234567', '+92 300 1234567', '+92 0300 1234567', '0092 300 1234567', '3001234567', '053 3520525', '', '03001234567x9', '92 300 123456'];
    php(phones.map((p) => ['normalize_phone', [p]])).forEach((r, i) => expect(r.value, phones[i]).toBe(normalizePhone(phones[i])));
    const cs = priv.coupons.flatMap((c) => [0, 199, 1000, 1700, 9999].map((n) => [c, n] as [Coupon, number]));
    php(cs.map(([c, n]) => ['coupon_discount', [c, n, '2026-12-15']])).forEach((r, i) => {
      const w = couponDiscount(cs[i][0], cs[i][1], '2026-12-15');
      expect(r.value).toEqual([w.discount, w.error ?? null]);
    });
  });
});
