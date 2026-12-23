/**
 * The customer's cart and checkout details, kept in this browser so a refresh
 * never loses an order. Every total shown comes from priceCart().
 */
import type { ClientConfig } from '../types';
import { lineKey, localNow, MAX_QTY, priceCart } from '../shop/pricing';
import type { CartLine, Coupon, OrderType, Quote, ShopData } from '../shop/types';

export interface Details {
  name: string;
  phone: string;
  address: string;
  landmark: string;
  note: string;
}

interface Saved {
  lines: CartLine[];
  type: OrderType;
  zoneId: string;
  payment: 'cod' | 'wallet';
  details: Details;
}

export interface MyOrder {
  id: string;
  token: string;
  no: number;
  at: string;
}

export class Cart {
  lines: CartLine[] = [];
  type: OrderType = 'delivery';
  zoneId = '';
  payment: 'cod' | 'wallet' = 'cod';
  details: Details = { name: '', phone: '', address: '', landmark: '', note: '' };
  coupon: { code: string; found: Coupon | null } | null = null;
  private subs = new Set<() => void>();
  private key: string;

  constructor(
    private cfg: ClientConfig,
    public shop: ShopData,
  ) {
    this.key = `dob:${cfg.slug}:cart`;
    this.load();
    // the same cart open in another tab: follow it, so neither tab overwrites the other
    window.addEventListener('storage', (e) => {
      if (e.key !== this.key) return;
      this.load();
      this.subs.forEach((f) => f());
    });
  }

  private load() {
    const { shop } = this;
    try {
      const s = JSON.parse(localStorage.getItem(this.key) ?? 'null') as Saved | null;
      if (s) {
        this.lines = s.lines ?? [];
        this.type = s.type ?? 'delivery';
        this.zoneId = s.zoneId ?? '';
        this.payment = s.payment ?? 'cod';
        this.details = { ...this.details, ...s.details };
      }
    } catch {
      /* a broken saved cart is just an empty cart */
    }
    // pick whatever the restaurant actually offers
    if (!shop.store.orderTypes[this.type]) this.type = shop.store.orderTypes.delivery ? 'delivery' : 'pickup';
    if (this.zoneId && !shop.store.zones.some((z) => z.id === this.zoneId)) this.zoneId = '';
    if (this.payment === 'wallet' && !this.walletOn) this.payment = 'cod';
    if (this.payment === 'cod' && !shop.store.payments.cod && this.walletOn) this.payment = 'wallet';
  }

  get walletOn() {
    return this.shop.store.payments.wallet && this.shop.store.payments.accounts.length > 0;
  }

  on(fn: () => void) {
    this.subs.add(fn);
    return () => this.subs.delete(fn);
  }

  /** remember without redrawing (while someone is typing) */
  save() {
    const s: Saved = { lines: this.lines, type: this.type, zoneId: this.zoneId, payment: this.payment, details: this.details };
    try {
      localStorage.setItem(this.key, JSON.stringify(s));
    } catch {
      /* private mode: the cart still works for this visit */
    }
  }

  changed() {
    this.save();
    this.subs.forEach((f) => f());
  }

  quote(): Quote {
    return priceCart(this.shop.catalog, this.shop.store, {
      lines: this.lines,
      type: this.type,
      zoneId: this.zoneId || undefined,
      coupon: this.coupon ?? undefined,
      today: localNow(this.shop.store.timezone).date,
    });
  }

  count() {
    return this.lines.reduce((a, l) => a + l.qty, 0);
  }

  countOf(itemId: string) {
    return this.lines.filter((l) => l.itemId === itemId).reduce((a, l) => a + l.qty, 0);
  }

  /** adds (or merges with an identical line); returns the line key */
  add(itemId: string, qty: number, opts: Record<string, number> = {}, note = '') {
    const clean = Object.fromEntries(Object.entries(opts).filter(([, q]) => q > 0));
    const key = lineKey(itemId, clean, note);
    const hit = this.lines.find((l) => l.key === key);
    if (hit) hit.qty = Math.min(MAX_QTY, hit.qty + qty);
    else this.lines.push({ key, itemId, qty: Math.min(MAX_QTY, qty), opts: clean, ...(note.trim() ? { note: note.trim() } : {}) });
    this.changed();
    return key;
  }

  /** replace a line after editing it in the item sheet */
  replace(oldKey: string, qty: number, opts: Record<string, number>, note = '') {
    const i = this.lines.findIndex((l) => l.key === oldKey);
    if (i < 0) return oldKey;
    const itemId = this.lines[i].itemId;
    this.lines.splice(i, 1);
    const clean = Object.fromEntries(Object.entries(opts).filter(([, q]) => q > 0));
    const key = lineKey(itemId, clean, note);
    const hit = this.lines.find((l) => l.key === key);
    if (hit) hit.qty = Math.min(MAX_QTY, hit.qty + qty);
    else this.lines.splice(i, 0, { key, itemId, qty, opts: clean, ...(note.trim() ? { note: note.trim() } : {}) });
    this.changed();
    return key;
  }

  setQty(key: string, qty: number) {
    const l = this.lines.find((x) => x.key === key);
    if (!l) return;
    if (qty <= 0) this.lines = this.lines.filter((x) => x.key !== key);
    else l.qty = Math.min(MAX_QTY, qty);
    this.changed();
  }

  clear() {
    this.lines = [];
    this.coupon = null;
    this.details.note = '';
    this.changed();
  }

  /* orders placed from this browser, newest first */
  myOrders(): MyOrder[] {
    try {
      return JSON.parse(localStorage.getItem(`dob:${this.cfg.slug}:mine`) ?? '[]');
    } catch {
      return [];
    }
  }
  remember(o: MyOrder) {
    const all = [o, ...this.myOrders().filter((x) => x.id !== o.id)].slice(0, 10);
    try {
      localStorage.setItem(`dob:${this.cfg.slug}:mine`, JSON.stringify(all));
    } catch {
      /* fine */
    }
  }
}
