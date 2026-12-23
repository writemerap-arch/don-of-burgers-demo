/**
 * The one pricing function. The item sheet, builder, cart, checkout, admin,
 * receipts and the demo "server" all call this; supabase/schema.sql's
 * place_order() follows the same rules (tests/pricing.test.ts checks both).
 *
 *   unit      = item.price + Σ(option.price × option.qty)
 *   line      = unit × qty
 *   subtotal  = Σ line
 *   discount  = coupon: fixed, or floor(subtotal × pct / 100), up to its cap
 *   delivery  = zone fee; 0 for pickup or when subtotal ≥ free-delivery threshold
 *   tax       = 0 if prices include tax, else round((subtotal − discount) × rate / 100)
 *   total     = subtotal − discount + delivery + tax
 */
import type { MenuItem } from '../types';
import type { CartLine, Catalog, Coupon, ModifierGroup, OrderType, PricedLine, PricedMod, Quote, StoreSettings } from './types';

export const MAX_QTY = 50;

export const optKey = (group: string, option: string) => `${group}:${option}`;

/** same item + same options + same note → same line (so adding again just bumps qty) */
export function lineKey(itemId: string, opts: Record<string, number>, note = '') {
  const o = Object.entries(opts)
    .filter(([, q]) => q > 0)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([k, q]) => `${k}=${q}`)
    .join(',');
  return `${itemId}|${o}|${note.trim().toLowerCase()}`;
}

export function catalogItems(c: Catalog) {
  return c.categories.flatMap((cat) => cat.items.map((it) => ({ item: it, category: cat })));
}

export function findCatalogItem(c: Catalog, id: string): MenuItem | undefined {
  return catalogItems(c).find((x) => x.item.id === id)?.item;
}

export function itemGroups(c: Catalog, item: MenuItem): ModifierGroup[] {
  return (item.groups ?? []).map((g) => c.groups.find((x) => x.id === g)).filter(Boolean) as ModifierGroup[];
}

/** can this item be ordered at all? (exists, visible, in a visible category, not sold out) */
export function orderable(c: Catalog, id: string): { ok: boolean; why?: string; item?: MenuItem } {
  const hit = catalogItems(c).find((x) => x.item.id === id);
  if (!hit) return { ok: false, why: 'is no longer on the menu' };
  if (hit.item.hidden || hit.category.hidden) return { ok: false, why: 'is no longer on the menu', item: hit.item };
  if (hit.item.soldOut) return { ok: false, why: 'is sold out right now', item: hit.item };
  return { ok: true, item: hit.item };
}

export function groupHint(g: ModifierGroup) {
  if (g.hint) return g.hint;
  if (g.min > 0 && g.min === g.max) return g.min === 1 ? 'Choose 1' : `Choose ${g.min}`;
  if (g.min > 0) return `Choose ${g.min} to ${g.max}`;
  return g.max === 1 ? 'Optional · choose 1' : `Optional · up to ${g.max}`;
}

/**
 * Checks the options picked for an item and prices them.
 * groupErrors is keyed by group id so the item sheet can point at the right group.
 */
export function checkSelection(c: Catalog, item: MenuItem, opts: Record<string, number>) {
  const groups = itemGroups(c, item);
  const mods: PricedMod[] = [];
  const errors: string[] = [];
  const groupErrors: Record<string, string> = {};
  const counts: Record<string, number> = {};

  for (const [key, rawQty] of Object.entries(opts)) {
    const qty = Math.floor(Number(rawQty));
    if (!(qty > 0)) continue;
    const [gid, oid] = key.split(':');
    const g = groups.find((x) => x.id === gid);
    const o = g?.options.find((x) => x.id === oid);
    if (!g || !o) {
      errors.push(`An option on ${item.name} is no longer available`);
      continue;
    }
    if (o.soldOut) {
      groupErrors[g.id] = `${o.name} is sold out`;
      errors.push(`${o.name} is sold out`);
      continue;
    }
    if (qty > (o.max ?? 1)) {
      groupErrors[g.id] = `${o.name}: at most ${o.max ?? 1}`;
      errors.push(`${item.name}: at most ${o.max ?? 1} × ${o.name}`);
    }
    counts[g.id] = (counts[g.id] ?? 0) + qty;
    mods.push({ group: g.id, id: o.id, name: o.name, price: o.price, qty });
  }
  for (const g of groups) {
    const n = counts[g.id] ?? 0;
    if (n < g.min) {
      groupErrors[g.id] = g.min === 1 ? `Choose ${g.name.toLowerCase()}` : `Choose at least ${g.min}`;
      errors.push(`${item.name}: ${groupErrors[g.id].toLowerCase()}`);
    } else if (n > g.max) {
      groupErrors[g.id] = `Up to ${g.max} in total`;
      errors.push(`${item.name}: up to ${g.max} ${g.name.toLowerCase()}`);
    }
  }
  // keep the menu's order (group order, then option order) on tickets and receipts
  const rank = (m: PricedMod) => {
    const gi = groups.findIndex((g) => g.id === m.group);
    return gi * 1000 + groups[gi].options.findIndex((o) => o.id === m.id);
  };
  mods.sort((a, b) => rank(a) - rank(b));
  const extra = mods.reduce((a, m) => a + m.price * m.qty, 0);
  return { mods, extra, errors, groupErrors };
}

export function priceLine(c: Catalog, line: CartLine): PricedLine {
  const qty = Math.min(MAX_QTY, Math.max(1, Math.floor(Number(line.qty)) || 1));
  const can = orderable(c, line.itemId);
  const base = { key: line.key, itemId: line.itemId, qty, note: line.note?.trim() || undefined };
  if (!can.item) return { ...base, name: 'Unknown item', unit: 0, total: 0, mods: [], error: `This item ${can.why}` };
  const sel = checkSelection(c, can.item, line.opts ?? {});
  const unit = can.item.price + sel.extra;
  return {
    ...base,
    name: can.item.name,
    unit,
    total: unit * qty,
    mods: sel.mods,
    error: !can.ok ? `${can.item.name} ${can.why}` : sel.errors[0],
  };
}

/** today = 'YYYY-MM-DD' in the restaurant's timezone */
export function couponDiscount(cp: Coupon | null | undefined, subtotal: number, today: string): { discount: number; error?: string } {
  if (!cp) return { discount: 0, error: 'That code isn’t valid' };
  if (!cp.active) return { discount: 0, error: 'That code isn’t active' };
  if (cp.from && today < cp.from) return { discount: 0, error: 'That code isn’t active yet' };
  if (cp.to && today > cp.to) return { discount: 0, error: 'That code has expired' };
  if (cp.maxUses > 0 && cp.used >= cp.maxUses) return { discount: 0, error: 'That code has been used up' };
  if (subtotal < cp.minSubtotal) return { discount: 0, error: `Spend ${cp.minSubtotal.toLocaleString('en-US')} or more to use this code` };
  let d = cp.kind === 'percent' ? Math.floor((subtotal * cp.value) / 100) : cp.value;
  if (cp.kind === 'percent' && cp.cap > 0) d = Math.min(d, cp.cap);
  return { discount: Math.max(0, Math.min(d, subtotal)) };
}

export interface QuoteInput {
  lines: CartLine[];
  type: OrderType;
  zoneId?: string;
  /** the coupon the customer typed, already looked up (null = typed but not found) */
  coupon?: { code: string; found: Coupon | null };
  /** 'YYYY-MM-DD' in the restaurant's timezone, for coupon dates */
  today: string;
}

export function priceCart(c: Catalog, store: StoreSettings, input: QuoteInput): Quote {
  const lines = input.lines.map((l) => priceLine(c, l));
  const subtotal = lines.reduce((a, l) => a + (l.error ? 0 : l.total), 0);
  const errors = lines.filter((l) => l.error).map((l) => l.error!);

  let discount = 0;
  let coupon: Quote['coupon'];
  if (input.coupon?.code) {
    const r = couponDiscount(input.coupon.found, subtotal, input.today);
    discount = r.discount;
    coupon = { code: input.coupon.code.toUpperCase(), discount, error: r.error };
  }

  let delivery = 0;
  let toMinimum = 0;
  let toFreeDelivery = 0;
  if (input.type === 'delivery') {
    if (!store.orderTypes.delivery) errors.push('Delivery is off right now. Choose pickup');
    const zone = store.zones.find((z) => z.id === input.zoneId);
    if (zone) {
      const free = store.freeDeliveryOver > 0 && subtotal >= store.freeDeliveryOver;
      delivery = free ? 0 : zone.fee;
      toMinimum = Math.max(0, zone.minOrder - subtotal);
      if (toMinimum > 0) errors.push(`Minimum order for ${zone.name} is ${zone.minOrder.toLocaleString('en-US')}`);
      if (store.freeDeliveryOver > 0 && !free) toFreeDelivery = store.freeDeliveryOver - subtotal;
    } else if (input.zoneId) {
      errors.push('We don’t deliver to that area any more. Choose another');
    }
  } else if (!store.orderTypes.pickup) {
    errors.push('Pickup is off right now. Choose delivery');
  }

  const tax = store.tax.rate > 0 && !store.tax.inclusive ? Math.round(((subtotal - discount) * store.tax.rate) / 100) : 0;
  const total = subtotal - discount + delivery + tax;
  if (!lines.length) errors.push('Your order is empty');
  return { lines, subtotal, discount, delivery, tax, total, errors, toMinimum, toFreeDelivery, coupon };
}

/* ---------------- opening hours ---------------- */

const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

/** '1:00 PM' → minutes after midnight */
export function parseClock(s: string): number {
  const m = s.trim().match(/^(\d{1,2})(?::(\d{2}))?\s*(AM|PM)?$/i);
  if (!m) return NaN;
  let h = Number(m[1]) % 12;
  if (!m[3]) h = Number(m[1]);
  else if (m[3].toUpperCase() === 'PM') h += 12;
  return h * 60 + Number(m[2] ?? 0);
}

/** day of week (0 = Sunday), minutes after midnight and the date, in the restaurant's timezone */
export function localNow(tz: string, now = new Date()) {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-US', { timeZone: tz, weekday: 'long', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
      .formatToParts(now)
      .map((p) => [p.type, p.value]),
  );
  return {
    dow: DAYS.indexOf(parts.weekday),
    mins: (Number(parts.hour) % 24) * 60 + Number(parts.minute),
    date: `${parts.year}-${parts.month}-${parts.day}`,
  };
}

export interface StoreState {
  open: boolean;
  busy: boolean;
  /** e.g. 'Back at 1:00 PM' / 'Closed for now' */
  message: string;
}

export function storeState(store: StoreSettings, now = new Date()): StoreState {
  if (store.status === 'closed') return { open: false, busy: false, message: 'Not taking orders right now' };
  const busy = store.status === 'busy';
  if (!store.useHours || !store.hours.length) return { open: true, busy, message: '' };
  const { dow, mins } = localNow(store.timezone, now);
  const day = (d: number) => store.hours.find((h) => h.day === DAYS[(d + 7) % 7]);
  const win = (d: number) => {
    const h = day(d);
    if (!h) return null;
    const o = parseClock(h.open);
    let c = parseClock(h.close);
    if (!(o >= 0) || !(c >= 0)) return null;
    if (c <= o) c += 24 * 60; // closes after midnight
    return { o, c, label: h.open };
  };
  const today = win(dow);
  const yesterday = win(dow - 1);
  if (today && mins >= today.o && mins < today.c) return { open: true, busy, message: '' };
  if (yesterday && mins + 24 * 60 < yesterday.c) return { open: true, busy, message: '' };
  if (today && mins < today.o) return { open: false, busy, message: `Opens today at ${today.label}` };
  for (let i = 1; i <= 7; i++) {
    const w = win(dow + i);
    if (w) return { open: false, busy, message: `Opens ${i === 1 ? 'tomorrow' : DAYS[(dow + i) % 7]} at ${w.label}` };
  }
  return { open: false, busy, message: 'Closed' };
}

/** minutes until ready (pickup) or delivered */
export function etaMins(store: StoreSettings, type: OrderType, zoneId?: string) {
  const zone = store.zones.find((z) => z.id === zoneId);
  return store.prepMins + (store.status === 'busy' ? store.busyExtraMins : 0) + (type === 'delivery' ? zone?.etaMins ?? 0 : 0);
}

/** the promise shown to customers, the same everywhere: '35 to 50 min' */
export function etaText(store: StoreSettings, type: OrderType, zoneId?: string) {
  const m = etaMins(store, type, zoneId);
  return `${m} to ${m + 15} min`;
}

/* ---------------- phone numbers ---------------- */

/** Pakistani mobile → '03XXXXXXXXX', or '' when it isn't one */
export function normalizePhone(raw: string) {
  let d = raw.replace(/\D/g, '');
  if (d.startsWith('0092')) d = d.slice(2);
  if (d.startsWith('920') && d.length === 13) d = d.slice(2); // +92 0300 …
  if (d.startsWith('92') && d.length === 12) d = '0' + d.slice(2);
  if (d.length === 10 && d.startsWith('3')) d = '0' + d;
  return /^03\d{9}$/.test(d) ? d : '';
}

export const prettyPhone = (p: string) => (p.length === 11 ? `${p.slice(0, 4)}-${p.slice(4)}` : p);

