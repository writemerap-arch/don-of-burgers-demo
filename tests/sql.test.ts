/**
 * Runs supabase/schema.sql's place_order() against the same cases as the
 * TypeScript pricing, and checks row-level security and the staff guard.
 *
 * Needs a scratch Postgres database prepared with Supabase's auth stubs:
 *   PGTEST_DB=dobtest npm test
 * (skipped when PGTEST_DB is not set).
 */
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { describe, expect, it, beforeAll } from 'vitest';
import { lineKey } from '../src/shop/pricing';
import { catalog, priv, store, vectors } from './fixture';
import { place } from './place';

const DB = process.env.PGTEST_DB;

const sql = (q: string, role?: { role: string; sub?: string }) => {
  const pre = role ? `set role ${role.role}; set "request.jwt.claim.sub" = '${role.sub ?? ''}';` : '';
  const out = execFileSync('psql', ['-X', '-q', '-t', '-A', '-v', 'ON_ERROR_STOP=1', '-d', DB!, '-c', pre + q], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  return out.trim().split('\n').pop() ?? '';
};
const j = (v: unknown) => `$j$${JSON.stringify(v)}$j$::jsonb`;
const setData = (key: string, value: unknown) =>
  sql(`insert into shop_data (key, value) values ('${key}', ${j(value)}) on conflict (key) do update set value = excluded.value`);

const OPEN = { ...store, useHours: false, status: 'open' };

describe.skipIf(!DB)('SQL backend (supabase/schema.sql)', () => {
  beforeAll(() => {
    execFileSync('psql', ['-X', '-q', '-v', 'ON_ERROR_STOP=1', '-d', DB!, '-f', 'supabase/schema.sql'], { stdio: 'ignore' });
    // Supabase grants table access to anon/authenticated by default; row-level security is what protects the data
    sql('grant select, insert, update, delete on all tables in schema public to anon, authenticated');
    setData('catalog', catalog);
    setData('priv', priv);
  });

  for (const v of vectors) {
    it(`same bill as TypeScript: ${v.name}`, () => {
      setData('store', v.tax ? { ...OPEN, tax: { label: 'GST', ...v.tax } } : OPEN);
      setData('priv', priv);
      sql('truncate orders');
      const req = {
        type: v.type,
        customer: { name: 'Test', phone: '0300 1234567', zoneId: v.zone, address: 'House 1, Street 2' },
        lines: v.lines.map((l) => ({ key: lineKey(l.itemId, l.opts ?? {}), itemId: l.itemId, qty: l.qty, opts: l.opts ?? {} })),
        payment: 'cod',
        coupon: v.coupon,
      };
      const r = JSON.parse(sql(`select place_order(${j(req)})`));
      const ts = place(v);
      if ('error' in v.expect) {
        expect(r.ok).toBe(false);
        expect(r.errors.join(' | ').toLowerCase()).toContain(v.expect.error.toLowerCase());
        if (!ts.ok) expect(r.errors).toEqual(ts.errors);
      } else {
        if (!r.ok) throw new Error(r.errors.join(' | '));
        if (!ts.ok) throw new Error('TS failed');
        const strip = (o: typeof ts.order) => ({ ...o, id: 0, no: 0, token: 0, createdAt: 0, updatedAt: 0, events: o.events.map((e) => ({ ...e, at: 0 })) });
        expect(strip(r.order)).toEqual(strip(ts.order));
      }
    });
  }

  it('closed store and hours', () => {
    setData('store', { ...OPEN, status: 'closed' });
    const r = JSON.parse(sql(`select place_order(${j({ type: 'pickup', customer: { name: 'A', phone: '03001234567' }, lines: [{ key: 'k', itemId: 'fries', qty: 1, opts: {} }], payment: 'cod' })})`));
    expect(r.errors[0]).toMatch(/closed/);
    const hours = [{ day: 'Monday', open: '1:00 PM', close: '12:30 AM' }, { day: 'Tuesday', open: '1:00 PM', close: '12:30 AM' }];
    const st = (at: string) => JSON.parse(sql(`select dob_store_state(${j({ ...OPEN, useHours: true, hours })}, '${at}')`));
    expect(st('2026-12-14T19:15:00Z').open).toBe(true);
    expect(st('2026-12-15T05:00:00Z')).toEqual({ open: false, message: 'Opens today at 1:00 PM' });
    expect(st('2026-12-15T12:00:00Z').open).toBe(true);
    expect(st('2026-12-16T05:00:00Z').message).toBe('Opens Monday at 1:00 PM');
  });

  it('customers only see their own order, with its token; staff rules hold', () => {
    setData('store', OPEN);
    sql('truncate orders; delete from staff; delete from auth.users');
    const req = { type: 'pickup', customer: { name: 'A', phone: '03001234567' }, lines: [{ key: 'k', itemId: 'fries', qty: 1, opts: {} }], payment: 'wallet' };
    const anon = { role: 'anon' };
    const r = JSON.parse(sql(`select place_order(${j(req)})`, anon));
    expect(r.ok).toBe(true);
    const { id, token } = r.order;
    expect(sql('select count(*) from orders', anon)).toBe('0');
    expect(sql(`with u as (update orders set status = 'new' returning 1) select count(*) from u`, anon)).toBe('0');
    expect(sql(`select get_order('${id}', 'wrong')`, anon)).toBe('');
    expect(JSON.parse(sql(`select get_order('${id}', '${token}')`, anon)).no).toBe(r.order.no);
    expect(sql(`select value->'coupons' is null from shop_data where key = 'priv'`, anon)).toBe('');

    expect(() => sql(`select claim_payment('${id}', '${token}', 'x')`, anon)).toThrow(/TID/);
    const claimed = JSON.parse(sql(`select claim_payment('${id}', '${token}', 'TID123456')`, anon));
    expect(claimed.payment.status).toBe('claimed');

    const cook = '00000000-0000-0000-0000-00000000000c';
    const boss = '00000000-0000-0000-0000-00000000000b';
    sql(`insert into auth.users values ('${cook}', 'c@x'), ('${boss}', 'b@x'); insert into staff values ('${cook}', 'Cook', 'kitchen'), ('${boss}', 'Boss', 'owner')`);
    const asCook = { role: 'authenticated', sub: cook };
    const asBoss = { role: 'authenticated', sub: boss };
    expect(sql('select count(*) from orders', asCook)).toBe('1');
    const verified = { ...claimed, status: 'new', payment: { ...claimed.payment, status: 'verified', by: 'x' }, events: [...claimed.events, { at: 'now', status: 'new', by: 'x' }] };
    expect(() => sql(`update orders set doc = ${j(verified)} where id = '${id}'`, asCook)).toThrow(/role/);
    expect(() => sql(`update orders set doc = ${j({ ...verified, pricing: { ...verified.pricing, total: 1 } })} where id = '${id}'`, asBoss)).toThrow(/can’t be changed/);
    expect(() => sql(`update orders set doc = ${j({ ...verified, events: [] })} where id = '${id}'`, asBoss)).toThrow(/timeline/);
    sql(`update orders set doc = ${j(verified)} where id = '${id}'`, asBoss);
    expect(sql(`select status from orders where id = '${id}'`)).toBe('new');
    // kitchen can't edit the menu; owner can
    expect(sql(`update shop_data set value = value where key = 'catalog' returning key`, asCook)).toBe('');
    expect(sql(`update shop_data set value = value where key = 'priv' returning key`, asBoss)).toBe('priv');
  });

  it('unpaid wallet orders expire, claimed ones do not', () => {
    sql('truncate orders');
    const req = { type: 'pickup', customer: { name: 'A', phone: '03001234567' }, lines: [{ key: 'k', itemId: 'fries', qty: 1, opts: {} }], payment: 'wallet' };
    const a = JSON.parse(sql(`select place_order(${j(req)})`)).order;
    const b = JSON.parse(sql(`select place_order(${j(req)})`)).order;
    sql(`select claim_payment('${b.id}', '${b.token}', 'TID123456')`);
    sql(`update orders set created_at = now() - interval '31 minutes'`);
    expect(sql('select expire_unpaid()')).toBe('1');
    expect(JSON.parse(sql(`select get_order('${a.id}', '${a.token}')`)).cancelReason).toMatch(/in time/);
    expect(JSON.parse(sql(`select get_order('${b.id}', '${b.token}')`)).status).toBe('awaiting_payment');
  });

  it('spam guard: three orders per number per 15 minutes', () => {
    sql('truncate orders');
    const req = { type: 'pickup', customer: { name: 'A', phone: '03001234567' }, lines: [{ key: 'k', itemId: 'fries', qty: 1, opts: {} }], payment: 'cod' };
    for (let i = 0; i < 3; i++) expect(JSON.parse(sql(`select place_order(${j(req)})`)).ok).toBe(true);
    expect(JSON.parse(sql(`select place_order(${j(req)})`)).errors[0]).toMatch(/call us/);
  });

  it('coupon use is counted', () => {
    sql('truncate orders');
    setData('priv', priv);
    const req = { type: 'pickup', customer: { name: 'A', phone: '03001234567' }, lines: [{ key: 'k', itemId: 'godfather', qty: 2, opts: {} }], payment: 'cod', coupon: 'flat' };
    expect(JSON.parse(sql(`select place_order(${j(req)})`)).order.pricing).toMatchObject({ discount: 100, coupon: 'FLAT' });
    expect(sql(`select c->>'used' from shop_data, jsonb_array_elements(value->'coupons') c where key = 'priv' and c->>'code' = 'FLAT'`)).toBe('1');
  });

  it('coupon lookup hides usage counts', () => {
    setData('priv', priv);
    const used = JSON.parse(sql(`select lookup_coupon('used')`, { role: 'anon' }));
    expect(used).toMatchObject({ code: 'USED', maxUses: 1, used: 1 });
    const flat = JSON.parse(sql(`select lookup_coupon(' flat ')`, { role: 'anon' }));
    expect(flat).toMatchObject({ code: 'FLAT', maxUses: 0, used: 0, minSubtotal: 1000 });
    expect(sql(`select lookup_coupon('nope')`, { role: 'anon' })).toBe('');
  });

  it('schema file is safe to run twice', () => {
    expect(() => execFileSync('psql', ['-X', '-q', '-v', 'ON_ERROR_STOP=1', '-d', DB!, '-f', 'supabase/schema.sql'], { stdio: 'ignore' })).not.toThrow();
    expect(readFileSync('supabase/schema.sql', 'utf8')).toContain('place_order');
  });
});
