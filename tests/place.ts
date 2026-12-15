import { buildOrder } from '../src/shop/orders';
import { lineKey } from '../src/shop/pricing';
import type { PlaceOrderRequest, StoreSettings } from '../src/shop/types';
import { catalog, priv, store, vectors } from './fixture';

export const NOW = new Date('2026-12-15T12:00:00Z'); // 5 PM in Gujrat

export function place(v: (typeof vectors)[number], s: StoreSettings = store) {
  const st = v.tax ? { ...s, tax: { label: 'GST', ...v.tax } } : s;
  const req: PlaceOrderRequest = {
    type: v.type,
    customer: { name: 'Test', phone: '0300 1234567', zoneId: v.zone, address: 'House 1, Street 2' },
    lines: v.lines.map((l) => ({ key: lineKey(l.itemId, l.opts ?? {}), itemId: l.itemId, qty: l.qty, opts: l.opts ?? {} })),
    payment: 'cod',
    coupon: v.coupon,
  };
  return buildOrder({ catalog, store: st, priv }, req, { now: NOW, no: 1001, id: 'x', token: 't' });
}

