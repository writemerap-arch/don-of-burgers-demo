/**
 * Live backend: the PHP + MySQL API in server/api, made for shared hosting (Hostinger).
 * It sits next to the site at <site>/api/. Setup: docs/GO-LIVE.md.
 */
import type { ClientConfig } from '../../types';
import { mergeCatalog, mergeContent, seedFromConfig, type AllData } from '../seed';
import type { Coupon, Order, PlaceOrderResult, Staff } from '../types';
import type { Backend, DataKey, StaffLogin } from './types';

class SignedOutError extends Error {}

const KEYS: DataKey[] = ['catalog', 'content', 'store', 'priv'];

/** works without https too, where crypto.randomUUID doesn't exist (a new domain before its certificate) */
const newKey = () => {
  const h = [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, '0')).join('');
  return h.replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/, '$1-$2-$3-$4-$5');
};

export function phpBackend(cfg: ClientConfig): Backend {
  const seed = seedFromConfig(cfg);
  // the site's own address, from the shop page or from /admin/
  const root = new URL(/\/admin\/(index\.html)?$/.test(location.pathname) ? '../' : './', location.origin + location.pathname).href;
  const api = `${root}api/index.php`;

  async function call<T>(action: string, opts: { get?: Record<string, string>; body?: unknown; form?: FormData } = {}): Promise<T> {
    const post = opts.body !== undefined || opts.form;
    let r: Response;
    try {
      r = await fetch(`${api}?${new URLSearchParams({ a: action, ...opts.get })}`, {
        method: post ? 'POST' : 'GET',
        credentials: 'same-origin',
        cache: 'no-store',
        headers: { ...(post ? { 'X-Shop': '1' } : {}), ...(opts.body !== undefined ? { 'Content-Type': 'application/json' } : {}) },
        body: opts.form ?? (opts.body !== undefined ? JSON.stringify(opts.body) : undefined),
        signal: AbortSignal.timeout(opts.form ? 60_000 : 20_000),
      });
    } catch {
      throw new Error('no connection');
    }
    const v = await r.json().catch(() => null);
    if (r.ok && v !== undefined) return v as T;
    const msg = v?.error ?? 'The server didn’t answer. Try again in a minute.';
    throw v?.signedOut ? new SignedOutError(msg) : new Error(msg);
  }

  // Saved data never holds full addresses, so it survives a new domain and a new build:
  // uploads are kept as upload:<file> and the site's built-in pictures as asset:<file>.
  const pack = (v: unknown) => JSON.parse(JSON.stringify(v).replaceAll(`"${root}api/uploads/menu/`, '"upload:').replaceAll(`"${root}assets/`, '"asset:'));
  const unpack = <T>(v: T): T => JSON.parse(JSON.stringify(v).replaceAll('"upload:', `"${root}api/uploads/menu/`).replaceAll('"asset:', `"${root}assets/`)) as T;

  const merge = (got: Partial<AllData>) =>
    unpack({
      // merge first: it swaps asset: pictures for this build's own
      catalog: mergeCatalog(seed.catalog, got.catalog && uploadsOnly(got.catalog)),
      content: mergeContent(seed.content, got.content && uploadsOnly(got.content)),
      store: { ...seed.store, ...(got.store ?? {}) },
      priv: got.priv ?? seed.priv,
    }) as AllData;
  const uploadsOnly = <T>(v: T): T => JSON.parse(JSON.stringify(v).replaceAll('"upload:', `"${root}api/uploads/menu/`)) as T;

  let last: { req: string; key: string } | null = null;

  return {
    kind: 'php',

    async loadShop() {
      const { catalog, content, store } = merge(await call('shop'));
      return { catalog, content, store };
    },

    async placeOrder(req) {
      // if the answer got lost on a bad connection, trying again returns the same order instead of a second one
      const text = JSON.stringify(req);
      if (last?.req !== text) last = { req: text, key: newKey() };
      const r = await call<PlaceOrderResult>('place', { body: { req, key: last.key } });
      if (r.ok) last = null;
      return r;
    },

    getOrder: (id, token) => call<Order | null>('order', { get: { id, token } }),

    watchOrder(id, token, cb) {
      let seen = '';
      const tick = async () => {
        if (document.hidden) return;
        const o = await this.getOrder(id, token).catch(() => null);
        if (o && o.updatedAt !== seen) {
          seen = o.updatedAt;
          cb(o);
        }
      };
      const t = setInterval(tick, 8000);
      document.addEventListener('visibilitychange', tick);
      return () => {
        clearInterval(t);
        document.removeEventListener('visibilitychange', tick);
      };
    },

    claimPayment(id, token, tid, proof) {
      const form = new FormData();
      Object.entries({ id, token, tid }).forEach(([k, v]) => form.append(k, v));
      if (proof) form.append('proof', proof, 'proof.jpg');
      return call<Order>('claim', { form });
    },

    lookupCoupon: (code) => call<Coupon | null>('coupon', { get: { code } }),

    signIn: ({ email, password }) => call<Staff>('login', { body: { email, password } }),
    signOut: async () => void (await call('logout', { body: {} })),
    me: () => call<Staff | null>('me'),

    async loadAdmin() {
      const [got, me] = await Promise.all([call<Partial<AllData>>('admin'), call<Staff | null>('me')]);
      const out = merge(got);
      // the owner's first sign-in publishes the menu and settings from the config
      if (me?.role === 'owner') for (const k of KEYS) if (!got[k]) await call('save', { body: { key: k, value: pack(out[k]), ifMissing: true } });
      return out;
    },

    save: async (key, value) => void (await call('save', { body: { key, value: pack(value) } })),

    listOrders: async (sinceISO) => (await call<{ orders: Order[] }>('orders', { get: { since: sinceISO } })).orders,

    watchOrders(cb, onLink) {
      const seen = new Map<string, string>();
      let since = Date.now() - 120_000; // replaced by the server's clock after the first answer
      let misses = 0;
      let busy = false;
      let stopped = false;
      const tick = async () => {
        if (busy) return;
        busy = true;
        try {
          const r = await call<{ now: number; orders: Order[] }>('orders', { get: { changed: String(since) } });
          if (stopped) return;
          since = r.now;
          if (misses >= 2) onLink?.('ok');
          misses = 0;
          for (const o of r.orders)
            if (seen.get(o.id) !== o.updatedAt) {
              seen.set(o.id, o.updatedAt);
              cb(o);
            }
        } catch (e) {
          if (stopped) return;
          if (e instanceof SignedOutError) onLink?.('signed-out');
          else if (++misses === 2) onLink?.('lost');
        } finally {
          busy = false;
        }
      };
      const t = setInterval(tick, 5000);
      window.addEventListener('focus', tick);
      window.addEventListener('online', tick);
      return () => {
        stopped = true;
        clearInterval(t);
        window.removeEventListener('focus', tick);
        window.removeEventListener('online', tick);
      };
    },

    act: (id, action) => call<Order>('act', { body: { id, action } }),

    async upload(file) {
      const form = new FormData();
      form.append('file', file, 'photo');
      return `${root}api/uploads/menu/${(await call<{ file: string }>('upload', { form })).file}`;
    },

    mediaUrl: async (path) => (path.startsWith('proofs/') ? `${api}?${new URLSearchParams({ a: 'proof', file: path.slice(7) })}` : path),

    staff: {
      list: () => call<StaffLogin[]>('staff'),
      save: async (s) => void (await call('staff_save', { body: s })),
      remove: async (id) => void (await call('staff_delete', { body: { id } })),
    },
  };
}
