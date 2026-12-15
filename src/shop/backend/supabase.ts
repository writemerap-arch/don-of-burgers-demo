/**
 * Live backend on Supabase (Postgres + Auth + Realtime + Storage).
 * Tables, prices and permissions: supabase/schema.sql. Setup: docs/GO-LIVE.md.
 */
import { createClient } from '@supabase/supabase-js';
import type { ClientConfig } from '../../types';
import { applyAction } from '../orders';
import { mergeCatalog, mergeContent, seedFromConfig, type AllData } from '../seed';
import type { Coupon, Order, Staff } from '../types';
import type { Backend, DataKey } from './types';

export function supabaseBackend(cfg: ClientConfig, url: string, anonKey: string): Backend {
  const sb = createClient(url, anonKey, { auth: { persistSession: true, storageKey: `dob-${cfg.slug}-auth` } });
  const seed = seedFromConfig(cfg);
  let staff: Staff | null = null;

  const fail = (e: { message: string } | null) => {
    if (e) throw new Error(e.message.replace(/^.*?ERROR:\s*/, ''));
  };

  const read = async (keys: DataKey[]) => {
    const { data, error } = await sb.from('shop_data').select('key, value').in('key', keys);
    fail(error);
    const got = Object.fromEntries((data ?? []).map((r) => [r.key, r.value]));
    const out: Partial<AllData> = {};
    if (keys.includes('catalog')) out.catalog = mergeCatalog(seed.catalog, got.catalog);
    if (keys.includes('content')) out.content = mergeContent(seed.content, got.content);
    if (keys.includes('store')) out.store = { ...seed.store, ...(got.store ?? {}) };
    if (keys.includes('priv')) out.priv = got.priv ?? seed.priv;
    return { out: out as AllData, missing: keys.filter((k) => !(k in got)) };
  };

  const loadStaff = async (): Promise<Staff | null> => {
    const { data: s } = await sb.auth.getSession();
    const uid = s.session?.user.id;
    if (!uid) return (staff = null);
    const { data } = await sb.from('staff').select('name, role').eq('user_id', uid).maybeSingle();
    return (staff = data ? { name: data.name, role: data.role } : null);
  };
  const needStaff = async () => {
    const s = staff ?? (await loadStaff());
    if (!s) throw new Error('Please sign in again.');
    return s;
  };

  const ext = (b: Blob) => (b.type === 'image/png' ? 'png' : b.type === 'image/webp' ? 'webp' : 'jpg');

  return {
    kind: 'supabase',

    async loadShop() {
      const { out } = await read(['catalog', 'content', 'store']);
      return { catalog: out.catalog, content: out.content, store: out.store };
    },

    async placeOrder(req) {
      const { data, error } = await sb.rpc('place_order', { req });
      fail(error);
      return data;
    },

    async getOrder(id, token) {
      const { data, error } = await sb.rpc('get_order', { p_id: id, p_token: token });
      fail(error);
      return (data as Order) ?? null;
    },

    watchOrder(id, token, cb) {
      // customers can't subscribe to the orders table (row-level security), so poll gently
      let last = '';
      const tick = async () => {
        if (document.hidden) return;
        const o = await this.getOrder(id, token).catch(() => null);
        if (o && o.updatedAt !== last) {
          last = o.updatedAt;
          cb(o);
        }
      };
      const t = setInterval(tick, 10_000);
      document.addEventListener('visibilitychange', tick);
      return () => {
        clearInterval(t);
        document.removeEventListener('visibilitychange', tick);
      };
    },

    async claimPayment(id, token, tid, proof) {
      let path: string | null = null;
      if (proof) {
        const name = `${id}/${crypto.randomUUID()}.${ext(proof)}`;
        const { error } = await sb.storage.from('proofs').upload(name, proof, { contentType: proof.type || 'image/jpeg' });
        fail(error);
        path = `proofs/${name}`;
      }
      const { data, error } = await sb.rpc('claim_payment', { p_id: id, p_token: token, p_tid: tid, p_proof: path });
      fail(error);
      return data as Order;
    },

    async lookupCoupon(code) {
      const { data, error } = await sb.rpc('lookup_coupon', { p_code: code });
      fail(error);
      return (data as Coupon) ?? null;
    },

    async signIn({ email, password }) {
      const { error } = await sb.auth.signInWithPassword({ email: email ?? '', password });
      fail(error);
      const s = await loadStaff();
      if (!s) {
        await sb.auth.signOut();
        throw new Error('This login isn’t on the staff list. Ask the owner to add you.');
      }
      return s;
    },
    async signOut() {
      staff = null;
      await sb.auth.signOut();
    },
    me: loadStaff,

    async loadAdmin() {
      const s = await needStaff();
      const { out, missing } = await read(['catalog', 'content', 'store', 'priv']);
      // first owner login publishes the config's menu and settings
      if (s.role === 'owner' && missing.length) {
        const { error } = await sb.from('shop_data').upsert(missing.map((k) => ({ key: k, value: out[k] })));
        fail(error);
      }
      return out;
    },

    async save(key, value) {
      await needStaff();
      const { data, error } = await sb.from('shop_data').upsert({ key, value, updated_at: new Date().toISOString() }).select('key');
      fail(error);
      if (!data?.length) throw new Error('Your role can’t change this.');
    },

    async listOrders(sinceISO) {
      await needStaff();
      await sb.rpc('expire_unpaid', {});
      const { data, error } = await sb.from('orders').select('doc').gte('created_at', sinceISO).order('created_at', { ascending: false }).limit(2000);
      fail(error);
      return (data ?? []).map((r) => r.doc as Order);
    },

    watchOrders(cb) {
      const ch = sb
        .channel(`orders-${cfg.slug}`)
        .on('postgres_changes', { event: '*', schema: 'public', table: 'orders' }, (p) => {
          const row = p.new as { doc?: Order };
          if (row?.doc) cb(row.doc);
        })
        .subscribe();
      // safety net if the live connection drops: expire unpaid orders, re-read recent ones
      const t = setInterval(async () => {
        await sb.rpc('expire_unpaid', {});
        const { data } = await sb.from('orders').select('doc').gte('updated_at', new Date(Date.now() - 120_000).toISOString());
        (data ?? []).forEach((r) => cb(r.doc as Order));
      }, 60_000);
      return () => {
        clearInterval(t);
        sb.removeChannel(ch);
      };
    },

    async act(id, action) {
      const s = await needStaff();
      const { data: row, error } = await sb.from('orders').select('doc, updated_at').eq('id', id).single();
      fail(error);
      if (!row) throw new Error('Order not found.');
      const next = applyAction(row.doc as Order, action, s);
      // only if nobody changed it in the meantime
      const { data: done, error: e2 } = await sb.from('orders').update({ doc: next }).eq('id', id).eq('updated_at', row.updated_at).select('doc');
      fail(e2);
      if (!done?.length) throw new Error('Someone else just changed this order. Look at it again.');
      return done[0].doc as Order;
    },

    async upload(file, kind) {
      await needStaff();
      if (kind !== 'menu') throw new Error('Unknown upload');
      const name = `${crypto.randomUUID()}.${ext(file)}`;
      const { error } = await sb.storage.from('menu').upload(name, file, { contentType: file.type || 'image/webp', cacheControl: '31536000' });
      fail(error);
      return sb.storage.from('menu').getPublicUrl(name).data.publicUrl;
    },

    async mediaUrl(path) {
      if (!path.startsWith('proofs/')) return path;
      const { data, error } = await sb.storage.from('proofs').createSignedUrl(path.slice(7), 600);
      fail(error);
      return data?.signedUrl ?? '';
    },
  };
}
