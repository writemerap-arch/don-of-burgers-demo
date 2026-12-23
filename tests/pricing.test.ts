import { describe, expect, it } from 'vitest';
import { buildOrder, applyAction, isExpired, customerSteps } from '../src/shop/orders';
import { lineKey, normalizePhone, parseClock, priceCart, storeState } from '../src/shop/pricing';
import type { Order, PlaceOrderRequest, StoreSettings } from '../src/shop/types';
import { catalog, priv, store, vectors } from './fixture';

import { NOW, place } from './place';

describe('pricing vectors (shared with the SQL tests)', () => {
  for (const v of vectors) {
    it(v.name, () => {
      const r = place(v);
      if ('error' in v.expect) {
        expect(r.ok).toBe(false);
        if (!r.ok) expect(r.errors.join(' | ').toLowerCase()).toContain(v.expect.error.toLowerCase());
      } else {
        if (!r.ok) throw new Error(r.errors.join(' | '));
        const { subtotal, discount, delivery, tax, total } = r.order.pricing;
        expect({ subtotal, discount, delivery, tax, total }).toEqual(v.expect);
        // every line adds up
        expect(r.order.lines.reduce((a, l) => a + l.total, 0)).toBe(subtotal);
        for (const l of r.order.lines) expect(l.total).toBe(l.unit * l.qty);
      }
    });
  }
});

describe('cart', () => {
  it('same item + options + note merge into one line key, order of options ignored', () => {
    expect(lineKey('a', { 'g:x': 1, 'g:y': 2 }, 'No Onion ')).toBe(lineKey('a', { 'g:y': 2, 'g:x': 1, 'g:z': 0 }, 'no onion'));
    expect(lineKey('a', { 'g:x': 1 })).not.toBe(lineKey('a', { 'g:x': 2 }));
  });
  it('prices client-sent garbage from the catalog, not from the client', () => {
    const q = priceCart(catalog, store, { lines: [{ key: 'k', itemId: 'fries', qty: 1, opts: {}, ...({ price: 1 } as object) }], type: 'pickup', today: '2026-12-15' });
    expect(q.total).toBe(199);
  });
  it('tells the customer how far from the minimum and from free delivery', () => {
    const q = priceCart(catalog, store, { lines: [{ key: 'k', itemId: 'fries', qty: 2, opts: {} }], type: 'delivery', zoneId: 'near', today: '2026-12-15' });
    expect(q.toMinimum).toBe(102);
    expect(q.toFreeDelivery).toBe(3000 - 398);
  });
  it('sold-out line is excluded from the subtotal and blocks checkout', () => {
    const q = priceCart(catalog, store, { lines: [{ key: 'a', itemId: 'fries', qty: 1, opts: {} }, { key: 'b', itemId: 'carlo', qty: 1, opts: {} }], type: 'pickup', today: '2026-12-15' });
    expect(q.subtotal).toBe(199);
    expect(q.errors[0]).toMatch(/sold out/);
  });
});

describe('placing orders', () => {
  const ok = vectors[0];
  it('refuses when closed, with when it opens', () => {
    const r = place(ok, { ...store, status: 'closed' });
    expect(r.ok).toBe(false);
  });
  it('refuses blocked phones whatever the formatting', () => {
    const r = buildOrder({ catalog, store, priv }, { type: 'pickup', customer: { name: 'A', phone: '+92 311 1111111' }, lines: [{ key: 'k', itemId: 'fries', qty: 1, opts: {} }], payment: 'cod' }, { now: NOW, no: 1, id: 'i', token: 't' });
    expect(r.ok).toBe(false);
  });
  it('delivery needs area and address', () => {
    const r = buildOrder({ catalog, store, priv }, { type: 'delivery', customer: { name: 'A', phone: '03001234567' }, lines: [{ key: 'k', itemId: 'godfather', qty: 1, opts: {} }], payment: 'cod' }, { now: NOW, no: 1, id: 'i', token: 't' });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errors).toEqual(expect.arrayContaining(['Choose your area', 'Add your delivery address']));
  });
  it('COD goes straight to New; wallet waits for payment', () => {
    const cod = place(ok);
    expect(cod.ok && cod.order.status).toBe('new');
    const w = buildOrder({ catalog, store, priv }, { type: 'pickup', customer: { name: 'A', phone: '03001234567' }, lines: [{ key: 'k', itemId: 'fries', qty: 1, opts: {} }], payment: 'wallet' }, { now: NOW, no: 1, id: 'i', token: 't' });
    expect(w.ok && w.order.status).toBe('awaiting_payment');
    expect(w.ok && w.order.payment.status).toBe('awaiting');
  });
});

describe('order lifecycle', () => {
  const owner = { name: 'Owner', role: 'owner' as const };
  const kitchen = { name: 'Cook', role: 'kitchen' as const };
  const fresh = (payment: 'cod' | 'wallet', type: 'delivery' | 'pickup' = 'delivery'): Order => {
    const r = buildOrder(
      { catalog, store, priv },
      { type, customer: { name: 'A', phone: '03001234567', zoneId: 'near', address: 'House 1, Street 2' }, lines: [{ key: 'k', itemId: 'godfather', qty: 1, opts: {} }], payment },
      { now: NOW, no: 1, id: 'i', token: 't' },
    );
    if (!r.ok) throw new Error(r.errors.join());
    return r.order;
  };

  it('COD delivery: accept → ready → out → delivered, cash recorded', () => {
    let o = fresh('cod');
    o = applyAction(o, { kind: 'accept', mins: 20 }, kitchen, NOW);
    expect(o.eta).toBe(new Date(NOW.getTime() + 20 * 60_000).toISOString());
    o = applyAction(o, { kind: 'ready' }, kitchen);
    o = applyAction(o, { kind: 'dispatch', rider: 'Ali' }, kitchen);
    o = applyAction(o, { kind: 'delivered', cash: 900 }, kitchen);
    expect(o.status).toBe('delivered');
    expect(o.payment).toMatchObject({ status: 'collected', cashCollected: 900 });
    expect(o.events.map((e) => e.status)).toEqual(['new', 'preparing', 'ready', 'out', 'delivered']);
  });
  it('wallet: claim → verify → New; kitchen cannot verify', () => {
    let o = fresh('wallet');
    expect(() => applyAction(o, { kind: 'verify' }, owner)).toThrow(/hasn’t sent/);
    expect(() => applyAction(o, { kind: 'claim', tid: 'x' }, 'customer')).toThrow(/TID/);
    o = applyAction(o, { kind: 'claim', tid: '0123456789' }, 'customer');
    expect(() => applyAction(o, { kind: 'verify' }, kitchen)).toThrow(/role/);
    o = applyAction(o, { kind: 'verify' }, owner);
    expect(o.status).toBe('new');
    expect(o.payment).toMatchObject({ status: 'verified', by: 'Owner' });
  });
  it('wallet: rejection lets the customer resend', () => {
    let o = fresh('wallet');
    o = applyAction(o, { kind: 'claim', tid: '0123456789' }, 'customer');
    o = applyAction(o, { kind: 'reject', reason: 'Not in statement' }, owner);
    expect(o.payment.status).toBe('rejected');
    o = applyAction(o, { kind: 'claim', tid: '9876543210' }, 'customer');
    expect(o.payment.status).toBe('claimed');
  });
  it('unpaid wallet orders expire; claimed ones never do', () => {
    const o = fresh('wallet');
    const later = new Date(NOW.getTime() + 31 * 60_000);
    expect(isExpired(o, store, later)).toBe(true);
    expect(isExpired(applyAction(o, { kind: 'claim', tid: '0123456789' }, 'customer'), store, later)).toBe(false);
  });
  it('pickup cannot be dispatched; cancel needs a reason and a manager', () => {
    const o = applyAction(fresh('cod', 'pickup'), { kind: 'accept', mins: 15 }, kitchen);
    expect(() => applyAction(o, { kind: 'dispatch', rider: 'Ali' }, kitchen)).toThrow();
    expect(() => applyAction(o, { kind: 'cancel', reason: 'x' }, kitchen)).toThrow(/role/);
    expect(() => applyAction(o, { kind: 'cancel', reason: ' ' }, owner)).toThrow(/reason/);
    expect(applyAction(o, { kind: 'picked_up' }, kitchen).status).toBe('picked_up');
  });
  it('customer steps track the status', () => {
    const o = applyAction(fresh('cod'), { kind: 'accept', mins: 15 }, kitchen);
    const s = customerSteps(o);
    expect(s.map((x) => x.done)).toEqual([true, false, false, false]);
    expect(s.find((x) => x.current)?.id).toBe('preparing');
  });
});

describe('hours and phones', () => {
  const hours = [
    { day: 'Monday', open: '1:00 PM', close: '12:30 AM' },
    { day: 'Tuesday', open: '1:00 PM', close: '12:30 AM' },
  ];
  const s = { ...store, useHours: true, hours };
  it('parses clock times', () => {
    expect(parseClock('1:00 PM')).toBe(13 * 60);
    expect(parseClock('12:30 AM')).toBe(30);
    expect(parseClock('12:00 PM')).toBe(12 * 60);
  });
  it('open across midnight, closed before opening', () => {
    // Tuesday 2026-12-15, 00:15 in Karachi = Monday 19:15 UTC → still Monday's shift
    expect(storeState(s, new Date('2026-12-14T19:15:00Z')).open).toBe(true);
    // Tuesday 10:00 Karachi
    const st = storeState(s, new Date('2026-12-15T05:00:00Z'));
    expect(st.open).toBe(false);
    expect(st.message).toBe('Opens today at 1:00 PM');
    // Tuesday 17:00 Karachi
    expect(storeState(s, NOW).open).toBe(true);
  });
  it('normalises Pakistani mobile numbers', () => {
    expect(normalizePhone('0300-1234567')).toBe('03001234567');
    expect(normalizePhone('+92 300 1234567')).toBe('03001234567');
    expect(normalizePhone('300 1234567')).toBe('03001234567');
    expect(normalizePhone('+92 0300 1234567')).toBe('03001234567');
    expect(normalizePhone('053 3520525')).toBe('');
  });
});
