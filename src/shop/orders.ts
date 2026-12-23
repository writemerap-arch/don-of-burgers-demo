/**
 * Order rules: placing an order (what the "server" checks) and what staff can
 * do to it afterwards. The demo backend runs these in the browser; the live
 * backend runs the same rules in PHP (server/api/lib/rules.php). Change them together:
 * tests/php.test.ts compares the two.
 */
import { etaMins, localNow, normalizePhone, priceCart, storeState } from './pricing';
import type { Catalog, Order, OrderStatus, PlaceOrderRequest, PlaceOrderResult, PrivateSettings, Staff, StaffRole, StoreSettings } from './types';

export const MAX_LINES = 30;

export interface PlaceContext {
  now: Date;
  no: number;
  id: string;
  token: string;
}

export function buildOrder(
  data: { catalog: Catalog; store: StoreSettings; priv: PrivateSettings },
  req: PlaceOrderRequest,
  ctx: PlaceContext,
): PlaceOrderResult & { couponUsed?: string } {
  const { catalog, store, priv } = data;
  const errors: string[] = [];
  const st = storeState(store, ctx.now);
  if (!st.open) return { ok: false, errors: [`Sorry, we’re closed. ${st.message}`.trim()] };

  const name = (req.customer?.name ?? '').trim().slice(0, 60);
  const phone = normalizePhone(req.customer?.phone ?? '');
  if (!name) errors.push('Add your name');
  if (!phone) errors.push('Add a mobile number like 0300 1234567');
  if (phone && priv.blockedPhones.map(normalizePhone).includes(phone))
    return { ok: false, errors: ['We couldn’t take this order online. Please call us to order.'] };
  if (!Array.isArray(req.lines) || !req.lines.length) errors.push('Your order is empty');
  if (req.lines?.length > MAX_LINES) errors.push(`At most ${MAX_LINES} different items per order`);

  const type = req.type === 'pickup' ? 'pickup' : 'delivery';
  const zone = type === 'delivery' ? store.zones.find((z) => z.id === req.customer?.zoneId) : undefined;
  const address = (req.customer?.address ?? '').trim().slice(0, 240);
  if (type === 'delivery') {
    if (!zone) errors.push('Choose your area');
    if (address.length < 5) errors.push('Add your delivery address');
  }

  const method = req.payment === 'wallet' ? 'wallet' : 'cod';
  if (method === 'cod' && !store.payments.cod) errors.push('Cash payment is off. Choose another way to pay');
  if (method === 'wallet' && (!store.payments.wallet || !store.payments.accounts.length)) errors.push('Online payment is off. Choose cash');

  const code = (req.coupon ?? '').trim().toUpperCase();
  const found = code ? priv.coupons.find((c) => c.code.toUpperCase() === code) ?? null : null;
  const today = localNow(store.timezone, ctx.now).date;
  const quote = priceCart(catalog, store, { lines: req.lines ?? [], type, zoneId: zone?.id, coupon: code ? { code, found } : undefined, today });
  for (const e of quote.errors) if (!errors.includes(e)) errors.push(e);
  if (quote.coupon?.error) errors.push(quote.coupon.error);
  if (errors.length) return { ok: false, errors };

  const at = ctx.now.toISOString();
  const order: Order = {
    id: ctx.id,
    no: ctx.no,
    token: ctx.token,
    createdAt: at,
    updatedAt: at,
    type,
    customer: {
      name,
      phone,
      ...(zone ? { zoneId: zone.id, zone: zone.name, address, landmark: (req.customer.landmark ?? '').trim().slice(0, 120) || undefined } : {}),
    },
    note: (req.note ?? '').trim().slice(0, 300) || undefined,
    lines: quote.lines,
    pricing: { subtotal: quote.subtotal, discount: quote.discount, delivery: quote.delivery, tax: quote.tax, total: quote.total, ...(quote.discount ? { coupon: code } : {}) },
    payment: method === 'wallet' ? { method, status: 'awaiting' } : { method, status: 'cod' },
    status: method === 'wallet' ? 'awaiting_payment' : 'new',
    events: [{ at, status: method === 'wallet' ? 'awaiting_payment' : 'new', by: 'customer' }],
  };
  return { ok: true, order, couponUsed: quote.discount ? code : undefined };
}

/* ---------------- what staff (and the customer) can do ---------------- */

export type OrderAction =
  | { kind: 'accept'; mins: number }
  | { kind: 'ready' }
  | { kind: 'dispatch'; rider: string }
  | { kind: 'delivered'; cash?: number }
  | { kind: 'picked_up'; cash?: number }
  | { kind: 'cancel'; reason: string }
  | { kind: 'verify' }
  | { kind: 'reject'; reason: string }
  | { kind: 'claim'; tid: string; proof?: string }
  | { kind: 'expire' };

const MONEY_ROLES: StaffRole[] = ['owner', 'manager'];

/** who may do it: 'customer' only for claim/expire, otherwise a staff role */
export function allowed(action: OrderAction['kind'], who: Staff | 'customer' | 'system') {
  if (who === 'customer') return action === 'claim';
  if (who === 'system') return action === 'expire';
  if (action === 'claim' || action === 'expire') return false;
  if (action === 'verify' || action === 'reject' || action === 'cancel') return MONEY_ROLES.includes(who.role);
  return true;
}

/** Applies an action, returning a new order, or throws Error with a message for the person. */
export function applyAction(order: Order, a: OrderAction, who: Staff | 'customer' | 'system', now = new Date()): Order {
  if (!allowed(a.kind, who)) throw new Error('Your role can’t do that. Ask a manager.');
  const by = who === 'customer' ? 'customer' : who === 'system' ? 'system' : who.name;
  const o: Order = structuredClone(order);
  const at = now.toISOString();
  const need = (...from: OrderStatus[]) => {
    if (!from.includes(o.status)) throw new Error(`This order is already ${statusLabel(o).toLowerCase()}.`);
  };
  const move = (to: OrderStatus, note?: string) => {
    o.status = to;
    o.events.push({ at, status: to, by, ...(note ? { note } : {}) });
  };

  switch (a.kind) {
    case 'accept': {
      need('new');
      const mins = Math.max(5, Math.min(180, Math.round(a.mins)));
      o.eta = new Date(now.getTime() + mins * 60_000).toISOString();
      move('preparing', `${mins} min`);
      break;
    }
    case 'ready':
      need('preparing');
      move('ready');
      break;
    case 'dispatch':
      need('ready', 'preparing');
      if (o.type !== 'delivery') throw new Error('Pickup orders aren’t sent out.');
      if (!a.rider.trim()) throw new Error('Choose a rider.');
      o.rider = a.rider.trim();
      move('out', o.rider);
      break;
    case 'delivered':
    case 'picked_up': {
      if (a.kind === 'delivered') need('out', 'ready');
      else need('ready', 'preparing');
      if (a.kind === 'picked_up' && o.type !== 'pickup') throw new Error('This is a delivery order.');
      if (o.payment.method === 'cod') {
        const cash = a.cash ?? o.pricing.total;
        o.payment.status = 'collected';
        o.payment.cashCollected = cash;
        o.payment.by = by;
        move(a.kind, cash !== o.pricing.total ? `Cash collected ${cash} (bill ${o.pricing.total})` : undefined);
      } else move(a.kind);
      break;
    }
    case 'cancel':
      if (['delivered', 'picked_up', 'cancelled'].includes(o.status)) throw new Error('This order is already closed.');
      if (!a.reason.trim()) throw new Error('Give a reason. The customer will see it.');
      o.cancelReason = a.reason.trim();
      move('cancelled', o.cancelReason);
      break;
    case 'claim':
      need('awaiting_payment');
      if (o.payment.method !== 'wallet') throw new Error('This order is cash on delivery.');
      if (!['awaiting', 'rejected'].includes(o.payment.status)) throw new Error('We already have your payment details.');
      if (!/^[A-Za-z0-9-]{6,32}$/.test(a.tid.trim())) throw new Error('Enter the transaction ID (TID) from your payment message.');
      o.payment.status = 'claimed';
      o.payment.tid = a.tid.trim();
      if (a.proof) o.payment.proof = a.proof;
      delete o.payment.reason;
      o.events.push({ at, status: 'payment', by, note: `Paid, TID ${o.payment.tid}` });
      break;
    case 'verify':
      need('awaiting_payment');
      if (o.payment.status !== 'claimed') throw new Error('The customer hasn’t sent payment details yet.');
      o.payment.status = 'verified';
      o.payment.by = by;
      o.events.push({ at, status: 'payment', by, note: 'Payment verified' });
      move('new');
      break;
    case 'reject':
      need('awaiting_payment');
      if (!a.reason.trim()) throw new Error('Give a reason. The customer will see it.');
      o.payment.status = 'rejected';
      o.payment.reason = a.reason.trim();
      o.payment.by = by;
      o.events.push({ at, status: 'payment', by, note: `Payment not found: ${o.payment.reason}` });
      break;
    case 'expire':
      need('awaiting_payment');
      if (o.payment.status === 'claimed') throw new Error('Claimed payments never expire.');
      o.cancelReason = 'Payment wasn’t received in time';
      move('cancelled', o.cancelReason);
      break;
  }
  o.updatedAt = at;
  return o;
}

/** wallet orders nobody paid for, past the timeout (claimed ones wait for staff) */
export function isExpired(o: Order, store: StoreSettings, now = new Date()) {
  return (
    o.status === 'awaiting_payment' &&
    o.payment.status !== 'claimed' &&
    now.getTime() - new Date(o.createdAt).getTime() > store.payments.walletTimeoutMins * 60_000
  );
}

/* ---------------- words ---------------- */

export function statusLabel(o: Pick<Order, 'status' | 'type' | 'payment'>) {
  switch (o.status) {
    case 'awaiting_payment':
      return o.payment.status === 'claimed' ? 'Checking payment' : o.payment.status === 'rejected' ? 'Payment not found' : 'Waiting for payment';
    case 'new':
      return 'Received';
    case 'preparing':
      return 'Preparing';
    case 'ready':
      return o.type === 'pickup' ? 'Ready for pickup' : 'Ready';
    case 'out':
      return 'On the way';
    case 'delivered':
      return 'Delivered';
    case 'picked_up':
      return 'Picked up';
    case 'cancelled':
      return 'Cancelled';
  }
}

/** the customer's progress steps */
export function customerSteps(o: Pick<Order, 'status' | 'type' | 'payment'>) {
  const steps =
    o.type === 'delivery'
      ? [['new', 'Received'], ['preparing', 'Preparing'], ['out', 'On the way'], ['delivered', 'Delivered']]
      : [['new', 'Received'], ['preparing', 'Preparing'], ['ready', 'Ready for pickup'], ['picked_up', 'Picked up']];
  if (o.payment.method === 'wallet') steps.unshift(['awaiting_payment', 'Payment']);
  const order: OrderStatus[] = ['awaiting_payment', 'new', 'preparing', 'ready', 'out', 'delivered', 'picked_up'];
  const at = order.indexOf(o.status);
  return steps.map(([id, label]) => {
    const i = order.indexOf(id as OrderStatus);
    // 'ready' counts as reached-preparing for delivery orders
    return { id, label, done: at > i || (o.status === id && ['delivered', 'picked_up'].includes(id)), current: o.status === id || (o.status === 'ready' && o.type === 'delivery' && id === 'preparing') };
  });
}

export const isOpenOrder = (o: Order) => !['delivered', 'picked_up', 'cancelled'].includes(o.status);

export { etaMins };
