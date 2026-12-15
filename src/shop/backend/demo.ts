/**
 * Demo backend: the "server" lives in this browser (localStorage), and every
 * open tab hears about changes (BroadcastChannel). Open the site and /admin/
 * side by side, place an order, and the board rings.
 *
 * Not for real orders: each customer's phone would have its own copy.
 */
import type { ClientConfig } from '../../types';
import { applyAction, buildOrder, isExpired } from '../orders';
import { mergeCatalog, mergeContent, seedFromConfig, uid, type AllData } from '../seed';
import type { Coupon, Order, Staff } from '../types';
import type { Backend, DataKey } from './types';

const MAX_ORDERS = 500;

export function demoBackend(cfg: ClientConfig): Backend {
  const ns = `dob:${cfg.slug}:`;
  const seed = seedFromConfig(cfg);
  const chan = 'BroadcastChannel' in window ? new BroadcastChannel(`${ns}bus`) : null;
  const listeners = new Set<(o: Order) => void>();

  const read = <T>(k: string, fallback: T): T => {
    try {
      const v = localStorage.getItem(ns + k);
      return v ? (JSON.parse(v) as T) : fallback;
    } catch {
      return fallback;
    }
  };
  const write = (k: string, v: unknown) => {
    try {
      localStorage.setItem(ns + k, JSON.stringify(v));
    } catch (e) {
      throw new Error('This browser’s storage is full. Use smaller photos, or reset the demo data in Settings.', { cause: e });
    }
  };

  const data = (): AllData => ({
    catalog: mergeCatalog(seed.catalog, read('catalog', null)),
    content: mergeContent(seed.content, read('content', null)),
    store: { ...seed.store, ...read('store', {}) },
    priv: read('priv', seed.priv),
  });
  const orders = () => read<Order[]>('orders', []);
  const saveOrder = (o: Order) => {
    const all = orders().filter((x) => x.id !== o.id);
    all.unshift(o);
    write('orders', all.slice(0, MAX_ORDERS));
    chan?.postMessage({ order: o.id });
    listeners.forEach((l) => l(o));
  };
  const byId = (id: string) => orders().find((o) => o.id === id);

  const fire = (id: string) => {
    const o = byId(id);
    if (o) listeners.forEach((l) => l(o));
  };
  chan?.addEventListener('message', (e) => e.data?.order && fire(e.data.order));

  // the demo has no server clock: expire unpaid wallet orders whenever someone looks
  const sweep = () => {
    const { store } = data();
    for (const o of orders()) if (isExpired(o, store)) saveOrder(applyAction(o, { kind: 'expire' }, 'system'));
  };

  const me = (): Staff | null => {
    try {
      return JSON.parse(sessionStorage.getItem(ns + 'staff') ?? 'null');
    } catch {
      return null;
    }
  };
  const needStaff = () => {
    const s = me();
    if (!s) throw new Error('Please sign in again.');
    return s;
  };

  const toDataUrl = (b: Blob) =>
    new Promise<string>((res, rej) => {
      const r = new FileReader();
      r.onload = () => res(r.result as string);
      r.onerror = () => rej(r.error);
      r.readAsDataURL(b);
    });

  return {
    kind: 'demo',

    async loadShop() {
      const { catalog, content, store } = data();
      return { catalog, content, store };
    },

    async placeOrder(req) {
      const d = data();
      const no = read<number>('counter', 1000) + 1;
      const r = buildOrder(d, req, { now: new Date(), no, id: crypto.randomUUID(), token: uid(16) });
      if (!r.ok) return r;
      write('counter', no);
      if (r.couponUsed) {
        const c = d.priv.coupons.find((x) => x.code.toUpperCase() === r.couponUsed);
        if (c) {
          c.used++;
          write('priv', d.priv);
        }
      }
      saveOrder(r.order);
      return { ok: true, order: r.order };
    },

    async getOrder(id, token) {
      sweep();
      const o = byId(id);
      return o && o.token === token ? o : null;
    },

    watchOrder(id, token, cb) {
      const l = (o: Order) => o.id === id && o.token === token && cb(o);
      listeners.add(l);
      const t = setInterval(sweep, 30_000);
      return () => {
        listeners.delete(l);
        clearInterval(t);
      };
    },

    async claimPayment(id, token, tid, proof) {
      const o = byId(id);
      if (!o || o.token !== token) throw new Error('We can’t find this order.');
      const next = applyAction(o, { kind: 'claim', tid, proof: proof ? await toDataUrl(proof) : undefined }, 'customer');
      saveOrder(next);
      return next;
    },

    async lookupCoupon(code) {
      const c = data().priv.coupons.find((x) => x.code.toUpperCase() === code.trim().toUpperCase());
      return c ? publicCoupon(c) : null;
    },

    async signIn({ password, name, role }) {
      if (password !== (cfg.shop?.demoPin ?? '1234')) throw new Error('Wrong passcode.');
      const s: Staff = { name: name?.trim() || 'Owner', role: role ?? 'owner' };
      sessionStorage.setItem(ns + 'staff', JSON.stringify(s));
      return s;
    },
    async signOut() {
      sessionStorage.removeItem(ns + 'staff');
    },
    async me() {
      return me();
    },

    async loadAdmin() {
      needStaff();
      return data();
    },

    async save(key: DataKey, value) {
      const s = needStaff();
      if (s.role === 'kitchen') throw new Error('Kitchen logins can’t change the menu or settings.');
      if (key === 'priv' && s.role !== 'owner') throw new Error('Only the owner can change this.');
      write(key, value);
      chan?.postMessage({ data: key });
    },

    async listOrders(sinceISO) {
      needStaff();
      sweep();
      return orders().filter((o) => o.createdAt >= sinceISO);
    },

    watchOrders(cb) {
      listeners.add(cb);
      // BroadcastChannel is instant but a missed message would leave the board stale,
      // so also re-check by updatedAt on storage events, on focus and every few seconds.
      const seen = new Map(orders().map((o) => [o.id, o.updatedAt]));
      const resync = () => {
        for (const o of orders().slice(0, 100))
          if (seen.get(o.id) !== o.updatedAt) {
            seen.set(o.id, o.updatedAt);
            cb(o);
          }
      };
      const mark = (o: Order) => seen.set(o.id, o.updatedAt);
      listeners.add(mark);
      const onStorage = (e: StorageEvent) => e.key === ns + 'orders' && resync();
      window.addEventListener('storage', onStorage);
      window.addEventListener('focus', resync);
      const poll = setInterval(resync, 4000);
      const t = setInterval(sweep, 30_000);
      return () => {
        listeners.delete(cb);
        listeners.delete(mark);
        window.removeEventListener('storage', onStorage);
        window.removeEventListener('focus', resync);
        clearInterval(poll);
        clearInterval(t);
      };
    },

    async act(id, action) {
      const s = needStaff();
      const o = byId(id);
      if (!o) throw new Error('Order not found.');
      const next = applyAction(o, action, s);
      saveOrder(next);
      return next;
    },

    async upload(file) {
      return toDataUrl(file);
    },
    async mediaUrl(path) {
      return path;
    },
  };
}

/** what a customer may know about a code: its rules, not how often it was used */
export function publicCoupon(c: Coupon): Coupon {
  const out = c.maxUses > 0 && c.used >= c.maxUses;
  return { ...c, maxUses: out ? 1 : 0, used: out ? 1 : 0 };
}

/** wipe the demo's orders and CMS edits (Settings → Reset demo) */
export function resetDemo(cfg: ClientConfig) {
  const ns = `dob:${cfg.slug}:`;
  Object.keys(localStorage)
    .filter((k) => k.startsWith(ns))
    .forEach((k) => localStorage.removeItem(k));
}
