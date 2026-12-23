-- =====================================================================
--  Online ordering + admin: live backend for Supabase (free tier is fine)
--  Paste this whole file into Supabase → SQL Editor → Run. Safe to re-run.
--  Steps: docs/GO-LIVE.md
--
--  Prices are never trusted from the browser: place_order() prices every
--  order again from the menu, with the same rules as src/shop/pricing.ts
--  (tests/sql.test.ts runs the same cases against both).
-- =====================================================================

create extension if not exists pgcrypto;

-- ---------- data ----------

-- menu, posters, settings: one JSON document each (edited from /admin/)
create table if not exists public.shop_data (
  key text primary key check (key in ('catalog', 'content', 'store', 'priv')),
  value jsonb not null,
  updated_at timestamptz not null default now()
);

create table if not exists public.staff (
  user_id uuid primary key references auth.users (id) on delete cascade,
  name text not null,
  role text not null check (role in ('owner', 'manager', 'kitchen'))
);

create sequence if not exists public.order_no_seq start 1001;

-- doc is the whole order, same shape as `Order` in src/shop/types.ts
create table if not exists public.orders (
  id uuid primary key default gen_random_uuid(),
  no bigint not null default nextval('public.order_no_seq'),
  token text not null,
  status text not null,
  phone text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  doc jsonb not null
);
create index if not exists orders_created_idx on public.orders (created_at desc);
create index if not exists orders_phone_idx on public.orders (phone, created_at desc);

-- ---------- helpers ----------

create or replace function public.staff_role() returns text
language sql stable security definer set search_path = public as $$
  select role from public.staff where user_id = auth.uid()
$$;

create or replace function public.dob_money(n bigint) returns text
language sql immutable as $$ select to_char(n, 'FM999,999,999,990') $$;

create or replace function public.dob_iso(t timestamptz) returns text
language sql stable as $$ select to_char(t at time zone 'utc', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') $$;

-- Pakistani mobile → '03XXXXXXXXX', or '' (same as normalizePhone)
create or replace function public.dob_phone(raw text) returns text
language plpgsql immutable as $$
declare d text := regexp_replace(coalesce(raw, ''), '\D', '', 'g');
begin
  if d like '0092%' then d := substr(d, 3); end if;
  if d like '920%' and length(d) = 13 then d := substr(d, 3); end if;
  if d like '92%' and length(d) = 12 then d := '0' || substr(d, 3); end if;
  if length(d) = 10 and d like '3%' then d := '0' || d; end if;
  return case when d ~ '^03\d{9}$' then d else '' end;
end $$;

-- '1:00 PM' → minutes after midnight (same as parseClock)
create or replace function public.dob_clock(s text) returns int
language plpgsql immutable as $$
declare m text[] := regexp_match(trim(s), '^(\d{1,2})(?::(\d{2}))?\s*(AM|PM|am|pm)?$');
declare h int;
begin
  if m is null then return null; end if;
  if m[3] is null then h := m[1]::int;
  else h := m[1]::int % 12 + case when upper(m[3]) = 'PM' then 12 else 0 end; end if;
  return h * 60 + coalesce(m[2]::int, 0);
end $$;

-- is the store taking orders right now? (same as storeState)
create or replace function public.dob_store_state(store jsonb, at timestamptz default now()) returns jsonb
language plpgsql stable as $$
declare
  days text[] := array['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'];
  lt timestamp := at at time zone coalesce(store->>'timezone', 'Asia/Karachi');
  dow int := extract(dow from lt)::int;
  mins int := extract(hour from lt)::int * 60 + extract(minute from lt)::int;
  h jsonb; o int; c int; i int;
begin
  if store->>'status' = 'closed' then return jsonb_build_object('open', false, 'message', 'Not taking orders right now'); end if;
  if not coalesce((store->>'useHours')::boolean, false) or jsonb_array_length(coalesce(store->'hours', '[]')) = 0 then
    return jsonb_build_object('open', true, 'message', '');
  end if;
  -- today, then yesterday's shift running past midnight
  for i in 0..1 loop
    select x into h from jsonb_array_elements(store->'hours') x where x->>'day' = days[((dow - i + 7) % 7) + 1] limit 1;
    if h is not null then
      o := public.dob_clock(h->>'open'); c := public.dob_clock(h->>'close');
      if o is not null and c is not null then
        if c <= o then c := c + 1440; end if;
        if i = 0 and mins >= o and mins < c then return jsonb_build_object('open', true, 'message', ''); end if;
        if i = 1 and mins + 1440 < c then return jsonb_build_object('open', true, 'message', ''); end if;
      end if;
    end if;
  end loop;
  select x into h from jsonb_array_elements(store->'hours') x where x->>'day' = days[dow + 1] limit 1;
  if h is not null and mins < public.dob_clock(h->>'open') then
    return jsonb_build_object('open', false, 'message', 'Opens today at ' || (h->>'open'));
  end if;
  for i in 1..7 loop
    select x into h from jsonb_array_elements(store->'hours') x where x->>'day' = days[((dow + i) % 7) + 1] limit 1;
    if h is not null and public.dob_clock(h->>'open') is not null then
      return jsonb_build_object('open', false, 'message',
        'Opens ' || case when i = 1 then 'tomorrow' else days[((dow + i) % 7) + 1] end || ' at ' || (h->>'open'));
    end if;
  end loop;
  return jsonb_build_object('open', false, 'message', 'Closed');
end $$;

-- one cart line → priced line, with `error` when it can't be ordered (same as priceLine)
create or replace function public.dob_price_line(catalog jsonb, line jsonb) returns jsonb
language plpgsql stable as $$
declare
  item jsonb; cat jsonb; why text; ok boolean := true;
  qty int; q numeric; kv record; gid text; optid text;
  g jsonb; o jsonb; n int; omax int;
  mods jsonb := '[]'; errors text[] := '{}'; counts jsonb := '{}';
  extra bigint := 0; unit bigint; note text := nullif(trim(coalesce(line->>'note', '')), '');
begin
  begin q := floor((line->>'qty')::numeric); exception when others then q := null; end;
  qty := least(50, greatest(1, coalesce(nullif(q, 0), 1)::int));

  select c, i into cat, item from jsonb_array_elements(catalog->'categories') c, jsonb_array_elements(c->'items') i
    where i->>'id' = line->>'itemId' limit 1;
  if item is null then
    return jsonb_strip_nulls(jsonb_build_object('key', line->>'key', 'itemId', line->>'itemId', 'qty', qty, 'note', note,
      'name', 'Unknown item', 'unit', 0, 'total', 0, 'mods', '[]'::jsonb, 'error', 'This item is no longer on the menu'));
  end if;
  if coalesce((item->>'hidden')::boolean, false) or coalesce((cat->>'hidden')::boolean, false) then ok := false; why := 'is no longer on the menu';
  elsif coalesce((item->>'soldOut')::boolean, false) then ok := false; why := 'is sold out right now'; end if;

  for kv in select key, value from jsonb_each(coalesce(line->'opts', '{}')) loop
    begin n := floor((kv.value #>> '{}')::numeric)::int; exception when others then n := 0; end;
    continue when n is null or n <= 0;
    gid := split_part(kv.key, ':', 1); optid := split_part(kv.key, ':', 2);
    g := null; o := null;
    if coalesce(item->'groups', '[]') ? gid then
      select x into g from jsonb_array_elements(catalog->'groups') x where x->>'id' = gid limit 1;
      if g is not null then select x into o from jsonb_array_elements(g->'options') x where x->>'id' = optid limit 1; end if;
    end if;
    if g is null or o is null then
      errors := errors || ('An option on ' || (item->>'name') || ' is no longer available');
      continue;
    end if;
    if coalesce((o->>'soldOut')::boolean, false) then
      errors := errors || ((o->>'name') || ' is sold out');
      continue;
    end if;
    omax := coalesce((o->>'max')::int, 1);
    if n > omax then errors := errors || ((item->>'name') || ': at most ' || omax || ' × ' || (o->>'name')); end if;
    counts := jsonb_set(counts, array[gid], to_jsonb(coalesce((counts->>gid)::int, 0) + n));
    mods := mods || jsonb_build_object('group', gid, 'id', optid, 'name', o->>'name', 'price', (o->>'price')::bigint, 'qty', n);
    extra := extra + (o->>'price')::bigint * n;
  end loop;

  for g in select s.x from jsonb_array_elements_text(coalesce(item->'groups', '[]')) with ordinality gi(v, ord)
      join lateral (select x from jsonb_array_elements(catalog->'groups') x where x->>'id' = gi.v) s on true order by gi.ord loop
    n := coalesce((counts->>(g->>'id'))::int, 0);
    if n < (g->>'min')::int then
      errors := errors || ((item->>'name') || ': ' || lower(case when (g->>'min')::int = 1 then 'Choose ' || lower(g->>'name') else 'Choose at least ' || (g->>'min') end));
    elsif n > (g->>'max')::int then
      errors := errors || ((item->>'name') || ': up to ' || (g->>'max') || ' ' || lower(g->>'name'));
    end if;
  end loop;

  -- menu order: group order, then option order
  select coalesce(jsonb_agg(m order by gi.ord * 1000 + oi.ord), '[]') into mods
    from jsonb_array_elements(mods) m
    join lateral (select ord from jsonb_array_elements_text(item->'groups') with ordinality t(v, ord) where v = m->>'group') gi on true
    join lateral (select ord from jsonb_array_elements(catalog->'groups') x, jsonb_array_elements(x->'options') with ordinality y(op, ord)
                  where x->>'id' = m->>'group' and op->>'id' = m->>'id') oi on true;

  unit := (item->>'price')::bigint + extra;
  return jsonb_strip_nulls(jsonb_build_object(
    'key', line->>'key', 'itemId', line->>'itemId', 'qty', qty, 'note', note,
    'name', item->>'name', 'unit', unit, 'total', unit * qty, 'mods', mods,
    'error', case when not ok then (item->>'name') || ' ' || why else errors[1] end));
end $$;

-- coupon → {discount, error} (same as couponDiscount)
create or replace function public.dob_coupon(cp jsonb, subtotal bigint, today text) returns jsonb
language plpgsql immutable as $$
declare d bigint;
begin
  if cp is null then return jsonb_build_object('discount', 0, 'error', 'That code isn’t valid'); end if;
  if not coalesce((cp->>'active')::boolean, false) then return jsonb_build_object('discount', 0, 'error', 'That code isn’t active'); end if;
  if nullif(cp->>'from', '') is not null and today < cp->>'from' then return jsonb_build_object('discount', 0, 'error', 'That code isn’t active yet'); end if;
  if nullif(cp->>'to', '') is not null and today > cp->>'to' then return jsonb_build_object('discount', 0, 'error', 'That code has expired'); end if;
  if coalesce((cp->>'maxUses')::int, 0) > 0 and coalesce((cp->>'used')::int, 0) >= (cp->>'maxUses')::int then
    return jsonb_build_object('discount', 0, 'error', 'That code has been used up');
  end if;
  if subtotal < coalesce((cp->>'minSubtotal')::bigint, 0) then
    return jsonb_build_object('discount', 0, 'error', 'Spend ' || public.dob_money((cp->>'minSubtotal')::bigint) || ' or more to use this code');
  end if;
  if cp->>'kind' = 'percent' then
    d := floor(subtotal * (cp->>'value')::numeric / 100);
    if coalesce((cp->>'cap')::bigint, 0) > 0 then d := least(d, (cp->>'cap')::bigint); end if;
  else d := (cp->>'value')::bigint; end if;
  return jsonb_build_object('discount', greatest(0, least(d, subtotal)));
end $$;

-- the whole bill (same as priceCart)
create or replace function public.dob_quote(catalog jsonb, store jsonb, lines jsonb, otype text, zone_id text, coupon_code text, coupon jsonb, today text)
returns jsonb language plpgsql stable as $$
declare
  priced jsonb := '[]'; l jsonb; pl jsonb; errors text[] := '{}';
  subtotal bigint := 0; discount bigint := 0; delivery bigint := 0; tax bigint := 0;
  zone jsonb; fdo bigint := coalesce((store->>'freeDeliveryOver')::bigint, 0); free boolean;
  cres jsonb; cerr text;
begin
  for l in select x from jsonb_array_elements(coalesce(lines, '[]')) x loop
    pl := public.dob_price_line(catalog, l);
    priced := priced || pl;
    if pl ? 'error' then errors := errors || (pl->>'error'); else subtotal := subtotal + (pl->>'total')::bigint; end if;
  end loop;
  if coalesce(coupon_code, '') <> '' then
    cres := public.dob_coupon(coupon, subtotal, today);
    discount := (cres->>'discount')::bigint;
    cerr := cres->>'error';
  end if;
  if otype = 'delivery' then
    if not coalesce((store->'orderTypes'->>'delivery')::boolean, false) then errors := errors || 'Delivery is off right now. Choose pickup'::text; end if;
    select z into zone from jsonb_array_elements(store->'zones') z where z->>'id' = zone_id limit 1;
    if zone is not null then
      free := fdo > 0 and subtotal >= fdo;
      delivery := case when free then 0 else (zone->>'fee')::bigint end;
      if (zone->>'minOrder')::bigint > subtotal then
        errors := errors || ('Minimum order for ' || (zone->>'name') || ' is ' || public.dob_money((zone->>'minOrder')::bigint));
      end if;
    elsif coalesce(zone_id, '') <> '' then
      errors := errors || 'We don’t deliver to that area any more. Choose another'::text;
    end if;
  elsif not coalesce((store->'orderTypes'->>'pickup')::boolean, false) then
    errors := errors || 'Pickup is off right now. Choose delivery'::text;
  end if;
  if coalesce((store->'tax'->>'rate')::numeric, 0) > 0 and not coalesce((store->'tax'->>'inclusive')::boolean, true) then
    tax := round((subtotal - discount) * (store->'tax'->>'rate')::numeric / 100);
  end if;
  if jsonb_array_length(coalesce(lines, '[]')) = 0 then errors := errors || 'Your order is empty'::text; end if;
  return jsonb_build_object('lines', priced, 'subtotal', subtotal, 'discount', discount, 'delivery', delivery, 'tax', tax,
    'total', subtotal - discount + delivery + tax, 'errors', to_jsonb(errors), 'couponError', cerr);
end $$;

-- ---------- customers ----------

create or replace function public.place_order(req jsonb) returns jsonb
language plpgsql volatile security definer set search_path = public as $$
declare
  catalog jsonb := (select value from shop_data where key = 'catalog');
  store jsonb := (select value from shop_data where key = 'store');
  priv jsonb := (select value from shop_data where key = 'priv');
  st jsonb := public.dob_store_state(store);
  errors text[] := '{}'; e text;
  cname text := left(trim(coalesce(req->'customer'->>'name', '')), 60);
  v_phone text := public.dob_phone(req->'customer'->>'phone');
  otype text := case when req->>'type' = 'pickup' then 'pickup' else 'delivery' end;
  zone jsonb; address text := left(trim(coalesce(req->'customer'->>'address', '')), 240);
  method text := case when req->>'payment' = 'wallet' then 'wallet' else 'cod' end;
  code text := upper(trim(coalesce(req->>'coupon', '')));
  cp jsonb; q jsonb; today text; at text := public.dob_iso(now());
  v_id uuid := gen_random_uuid(); tok text := encode(gen_random_bytes(12), 'hex'); ono bigint;
  v_doc jsonb; landmark text;
begin
  if catalog is null or store is null then return jsonb_build_object('ok', false, 'errors', jsonb_build_array('The shop isn’t set up yet')); end if;
  if not (st->>'open')::boolean then
    return jsonb_build_object('ok', false, 'errors', jsonb_build_array(trim('Sorry, we’re closed. ' || (st->>'message'))));
  end if;
  if cname = '' then errors := errors || 'Add your name'::text; end if;
  if v_phone = '' then errors := errors || 'Add a mobile number like 0300 1234567'::text; end if;
  if v_phone <> '' and exists (select 1 from jsonb_array_elements_text(coalesce(priv->'blockedPhones', '[]')) b where public.dob_phone(b) = v_phone) then
    return jsonb_build_object('ok', false, 'errors', jsonb_build_array('We couldn’t take this order online. Please call us to order.'));
  end if;
  -- spam guard (server only): at most 3 orders per number in 15 minutes
  if v_phone <> '' and (select count(*) from orders o where o.phone = v_phone and o.created_at > now() - interval '15 minutes') >= 3 then
    return jsonb_build_object('ok', false, 'errors', jsonb_build_array('You’ve just placed a few orders. Please call us if you need to change one.'));
  end if;
  if jsonb_typeof(req->'lines') <> 'array' or jsonb_array_length(req->'lines') = 0 then errors := errors || 'Your order is empty'::text; end if;
  if jsonb_typeof(req->'lines') = 'array' and jsonb_array_length(req->'lines') > 30 then errors := errors || 'At most 30 different items per order'::text; end if;
  if otype = 'delivery' then
    select z into zone from jsonb_array_elements(store->'zones') z where z->>'id' = req->'customer'->>'zoneId' limit 1;
    if zone is null then errors := errors || 'Choose your area'::text; end if;
    if length(address) < 5 then errors := errors || 'Add your delivery address'::text; end if;
  end if;
  if method = 'cod' and not coalesce((store->'payments'->>'cod')::boolean, false) then errors := errors || 'Cash payment is off. Choose another way to pay'::text; end if;
  if method = 'wallet' and (not coalesce((store->'payments'->>'wallet')::boolean, false) or jsonb_array_length(coalesce(store->'payments'->'accounts', '[]')) = 0) then
    errors := errors || 'Online payment is off. Choose cash'::text;
  end if;
  if code <> '' then select c into cp from jsonb_array_elements(coalesce(priv->'coupons', '[]')) c where upper(c->>'code') = code limit 1; end if;
  today := to_char(now() at time zone coalesce(store->>'timezone', 'Asia/Karachi'), 'YYYY-MM-DD');
  q := public.dob_quote(catalog, store, case when jsonb_typeof(req->'lines') = 'array' then req->'lines' else '[]' end,
                        otype, zone->>'id', nullif(code, ''), cp, today);
  for e in select jsonb_array_elements_text(q->'errors') loop
    if not e = any(errors) then errors := errors || e; end if;
  end loop;
  if q->>'couponError' is not null then errors := errors || (q->>'couponError'); end if;
  if array_length(errors, 1) > 0 then return jsonb_build_object('ok', false, 'errors', to_jsonb(errors)); end if;

  ono := nextval('order_no_seq');
  landmark := nullif(left(trim(coalesce(req->'customer'->>'landmark', '')), 120), '');
  v_doc := jsonb_strip_nulls(jsonb_build_object(
    'id', v_id, 'no', ono, 'token', tok, 'createdAt', at, 'updatedAt', at, 'type', otype,
    'customer', jsonb_build_object('name', cname, 'phone', v_phone) ||
      case when zone is not null then jsonb_strip_nulls(jsonb_build_object('zoneId', zone->>'id', 'zone', zone->>'name', 'address', address, 'landmark', landmark)) else '{}' end,
    'note', nullif(left(trim(coalesce(req->>'note', '')), 300), ''),
    'lines', q->'lines',
    'pricing', jsonb_build_object('subtotal', q->'subtotal', 'discount', q->'discount', 'delivery', q->'delivery', 'tax', q->'tax', 'total', q->'total')
      || case when (q->>'discount')::bigint > 0 then jsonb_build_object('coupon', code) else '{}' end,
    'payment', jsonb_build_object('method', method, 'status', case when method = 'wallet' then 'awaiting' else 'cod' end),
    'status', case when method = 'wallet' then 'awaiting_payment' else 'new' end,
    'events', jsonb_build_array(jsonb_build_object('at', at, 'status', case when method = 'wallet' then 'awaiting_payment' else 'new' end, 'by', 'customer'))
  ));
  insert into orders (id, no, token, status, phone, doc) values (v_id, ono, tok, v_doc->>'status', v_phone, v_doc);

  if (q->>'discount')::bigint > 0 then
    update shop_data set value = jsonb_set(value, '{coupons}', (
      select jsonb_agg(case when upper(c->>'code') = code then jsonb_set(c, '{used}', to_jsonb(coalesce((c->>'used')::int, 0) + 1)) else c end)
      from jsonb_array_elements(value->'coupons') c)), updated_at = now()
    where key = 'priv';
  end if;
  return jsonb_build_object('ok', true, 'order', v_doc);
end $$;

-- a promo code's rules for the checkout preview (how often it was used stays private)
create or replace function public.lookup_coupon(p_code text) returns jsonb
language sql stable security definer set search_path = public as $$
  select c || jsonb_build_object(
    'maxUses', case when coalesce((c->>'maxUses')::int, 0) > 0 and coalesce((c->>'used')::int, 0) >= (c->>'maxUses')::int then 1 else 0 end,
    'used', case when coalesce((c->>'maxUses')::int, 0) > 0 and coalesce((c->>'used')::int, 0) >= (c->>'maxUses')::int then 1 else 0 end)
  from shop_data, jsonb_array_elements(coalesce(value->'coupons', '[]')) c
  where key = 'priv' and upper(c->>'code') = upper(trim(p_code)) limit 1
$$;

-- cancel wallet orders nobody paid for in time (claimed ones wait for staff)
create or replace function public.expire_unpaid(only_id uuid default null) returns int
language plpgsql volatile security definer set search_path = public as $$
declare
  mins int := coalesce(((select value from shop_data where key = 'store')->'payments'->>'walletTimeoutMins')::int, 30);
  at text := public.dob_iso(now()); n int;
begin
  update orders set status = 'cancelled', updated_at = now(), doc = doc
    || jsonb_build_object('status', 'cancelled', 'updatedAt', at, 'cancelReason', 'Payment wasn’t received in time',
       'events', doc->'events' || jsonb_build_array(jsonb_build_object('at', at, 'status', 'cancelled', 'by', 'system', 'note', 'Payment wasn’t received in time')))
  where status = 'awaiting_payment' and doc->'payment'->>'status' <> 'claimed'
    and created_at < now() - make_interval(mins => mins) and (only_id is null or id = only_id);
  get diagnostics n = row_count;
  return n;
end $$;

create or replace function public.get_order(p_id uuid, p_token text) returns jsonb
language plpgsql volatile security definer set search_path = public as $$
begin
  perform public.expire_unpaid(p_id);
  return (select doc from orders where id = p_id and token = p_token);
end $$;

create or replace function public.claim_payment(p_id uuid, p_token text, p_tid text, p_proof text default null) returns jsonb
language plpgsql volatile security definer set search_path = public as $$
declare o jsonb; at text := public.dob_iso(now()); tid text := trim(coalesce(p_tid, ''));
begin
  select doc into o from orders where id = p_id and token = p_token for update;
  if o is null then raise exception 'We can’t find this order.'; end if;
  if o->>'status' <> 'awaiting_payment' then raise exception 'This order is already %.', lower(o->>'status'); end if;
  if o->'payment'->>'method' <> 'wallet' then raise exception 'This order is cash on delivery.'; end if;
  if o->'payment'->>'status' not in ('awaiting', 'rejected') then raise exception 'We already have your payment details.'; end if;
  if tid !~ '^[A-Za-z0-9-]{6,32}$' then raise exception 'Enter the transaction ID (TID) from your payment message.'; end if;
  if p_proof is not null and p_proof !~ '^proofs/[A-Za-z0-9/_.-]+$' then raise exception 'Bad screenshot path.'; end if;
  o := jsonb_set(o, '{payment}', ((o->'payment') - 'reason') || jsonb_strip_nulls(jsonb_build_object('status', 'claimed', 'tid', tid, 'proof', p_proof)));
  o := o || jsonb_build_object('updatedAt', at, 'events', o->'events' || jsonb_build_array(jsonb_build_object('at', at, 'status', 'payment', 'by', 'customer', 'note', 'Paid, TID ' || tid)));
  update orders set doc = o, updated_at = now() where id = p_id;
  return o;
end $$;

-- ---------- staff changes: allowed, but never to the bill ----------

create or replace function public.orders_guard() returns trigger
language plpgsql as $$
declare r text; n int;
begin
  if current_user <> 'authenticated' then  -- the functions above run as the table owner
    new.status := new.doc->>'status'; return new;
  end if;
  r := public.staff_role();
  if r is null then raise exception 'Staff only'; end if;
  if new.id <> old.id or new.no <> old.no or new.token <> old.token or new.phone <> old.phone or new.created_at <> old.created_at
     or new.doc->'lines' is distinct from old.doc->'lines' or new.doc->'pricing' is distinct from old.doc->'pricing'
     or new.doc->'customer' is distinct from old.doc->'customer' or new.doc->>'token' is distinct from old.doc->>'token'
     or new.doc->>'id' is distinct from old.doc->>'id' then
    raise exception 'An order’s items, prices and customer can’t be changed. Cancel it and place a new one.';
  end if;
  if r not in ('owner', 'manager') and (
       (new.doc->'payment'->>'status' is distinct from old.doc->'payment'->>'status' and new.doc->'payment'->>'status' in ('verified', 'rejected'))
       or (new.doc->>'status' = 'cancelled' and old.doc->>'status' <> 'cancelled')) then
    raise exception 'Your role can’t do that. Ask a manager.';
  end if;
  -- the timeline only grows
  n := jsonb_array_length(old.doc->'events');
  if jsonb_array_length(new.doc->'events') < n
     or (select jsonb_agg(e order by i) from jsonb_array_elements(new.doc->'events') with ordinality t(e, i) where i <= n) is distinct from old.doc->'events' then
    raise exception 'The order timeline can’t be rewritten.';
  end if;
  new.status := new.doc->>'status';
  new.updated_at := now();
  return new;
end $$;

drop trigger if exists orders_guard on public.orders;
create trigger orders_guard before update on public.orders for each row execute function public.orders_guard();

-- ---------- who can see what ----------

alter table public.shop_data enable row level security;
alter table public.staff enable row level security;
alter table public.orders enable row level security;

drop policy if exists "public menu, posters, store" on public.shop_data;
create policy "public menu, posters, store" on public.shop_data for select to anon, authenticated using (key in ('catalog', 'content', 'store'));
drop policy if exists "staff read all" on public.shop_data;
create policy "staff read all" on public.shop_data for select to authenticated using (public.staff_role() is not null);
drop policy if exists "managers edit" on public.shop_data;
create policy "managers edit" on public.shop_data for update to authenticated
  using (public.staff_role() = 'owner' or (public.staff_role() = 'manager' and key <> 'priv'))
  with check (public.staff_role() = 'owner' or (public.staff_role() = 'manager' and key <> 'priv'));
drop policy if exists "owner creates" on public.shop_data;
create policy "owner creates" on public.shop_data for insert to authenticated with check (public.staff_role() = 'owner');

drop policy if exists "see yourself; owner sees all" on public.staff;
create policy "see yourself; owner sees all" on public.staff for select to authenticated using (user_id = auth.uid() or public.staff_role() = 'owner');
drop policy if exists "owner manages staff" on public.staff;
create policy "owner manages staff" on public.staff for all to authenticated using (public.staff_role() = 'owner') with check (public.staff_role() = 'owner');

drop policy if exists "staff read orders" on public.orders;
create policy "staff read orders" on public.orders for select to authenticated using (public.staff_role() is not null);
drop policy if exists "staff update orders" on public.orders;
create policy "staff update orders" on public.orders for update to authenticated using (public.staff_role() is not null) with check (public.staff_role() is not null);
-- no insert/delete policies: orders come only from place_order(), and are never deleted

revoke all on function public.place_order(jsonb), public.get_order(uuid, text), public.claim_payment(uuid, text, text, text), public.expire_unpaid(uuid), public.lookup_coupon(text) from public;
grant execute on function public.place_order(jsonb), public.get_order(uuid, text), public.claim_payment(uuid, text, text, text), public.expire_unpaid(uuid), public.lookup_coupon(text) to anon, authenticated;
grant select, insert, update on public.shop_data to authenticated;
grant select on public.shop_data to anon;
grant select, update on public.orders to authenticated;
grant select, insert, update, delete on public.staff to authenticated;

-- ---------- live updates and file storage (Supabase only) ----------

do $$ begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'orders') then
    alter publication supabase_realtime add table public.orders;
  end if;
end $$;

do $$ begin
  if exists (select 1 from information_schema.tables where table_schema = 'storage' and table_name = 'buckets') then
    insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values
      ('menu', 'menu', true, 3145728, array['image/jpeg', 'image/png', 'image/webp']),
      ('proofs', 'proofs', false, 2097152, array['image/jpeg', 'image/png', 'image/webp'])
    on conflict (id) do nothing;
    drop policy if exists "menu photos: managers upload" on storage.objects;
    create policy "menu photos: managers upload" on storage.objects for insert to authenticated
      with check (bucket_id = 'menu' and public.staff_role() in ('owner', 'manager'));
    drop policy if exists "payment screenshots: anyone uploads" on storage.objects;
    create policy "payment screenshots: anyone uploads" on storage.objects for insert to anon, authenticated
      with check (bucket_id = 'proofs');
    drop policy if exists "payment screenshots: staff read" on storage.objects;
    create policy "payment screenshots: staff read" on storage.objects for select to authenticated
      using (bucket_id = 'proofs' and public.staff_role() is not null);
  end if;
end $$;
