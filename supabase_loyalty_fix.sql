-- ============================================================================
-- সবজিওয়ালা (Sobjiwala) — Loyalty Points Fix & Auto-Credit Migration
-- Idempotent & non-destructive: safe to run multiple times.
-- Fixes the exact bug where protect_order_updates() blocked
-- apply_order_loyalty_points() when a customer placed an order!
-- Run once in: Supabase Dashboard -> SQL Editor
-- ============================================================================

-- 1. Ensure required columns exist (safe if already added)
alter table public.profiles
  add column if not exists loyalty_points integer not null default 0;

alter table public.orders
  add column if not exists points_redeemed integer not null default 0;

alter table public.orders
  add column if not exists points_discount integer not null default 0;

alter table public.orders
  add column if not exists points_earned integer not null default 0;

alter table public.settings
  add column if not exists loyalty_enabled boolean not null default true;

alter table public.settings
  add column if not exists loyalty_points_unit integer not null default 10;

alter table public.settings
  add column if not exists loyalty_money_value integer not null default 10;

alter table public.settings
  add column if not exists loyalty_earn_spend_unit integer not null default 100;

alter table public.settings
  add column if not exists loyalty_earn_points integer not null default 5;

create table if not exists public.loyalty_transactions (
  id text primary key default gen_random_uuid()::text,
  user_id uuid not null references auth.users(id) on delete cascade,
  order_id text not null default '',
  order_number text not null default '',
  kind text not null check (kind in ('earn', 'redeem', 'refund', 'adjust')),
  points_delta integer not null,
  balance_after integer not null,
  note text not null default '',
  created_at timestamptz not null default now()
);

create index if not exists idx_loyalty_tx_user_created
  on public.loyalty_transactions (user_id, created_at desc);

alter table public.loyalty_transactions enable row level security;

drop policy if exists "loyalty_tx_select_own_or_admin" on public.loyalty_transactions;
create policy "loyalty_tx_select_own_or_admin" on public.loyalty_transactions
  for select to authenticated
  using (user_id = auth.uid() or public.is_admin());

grant select on table public.loyalty_transactions to authenticated, service_role;

-- 2. Fix protect_order_updates() trigger so internal loyalty RPC can update
--    order points fields while keeping ALL Admin / Rider / Cancel-Lock rules intact
create or replace function public.protect_order_updates()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.user_id is distinct from old.user_id or new.id is distinct from old.id then
    raise exception 'Permission denied: order owner cannot be changed';
  end if;

  -- Allow internal transaction-local update strictly from apply_order_loyalty_points()
  if current_setting('app.applying_loyalty', true) = 'true' then
    new.updated_at := now();
    return new;
  end if;

  if public.is_admin() then
    new.updated_at := now();
    return new;
  end if;

  -- Rider: can ONLY update their own assigned order status (accepted -> on_the_way -> delivered)
  if old.rider_id is not null and old.rider_id = auth.uid() then
    if not (
      (old.status = 'accepted' and new.status = 'on_the_way')
      or (old.status = 'on_the_way' and new.status = 'delivered')
    ) then
      raise exception 'রাইডার শুধু "ডেলিভারির পথে" বা "ডেলিভারি হয়েছে" স্ট্যাটাস দিতে পারবেন।';
    end if;

    new.order_number := old.order_number;
    new.customer_name := old.customer_name;
    new.customer_phone := old.customer_phone;
    new.items := old.items;
    new.subtotal := old.subtotal;
    new.delivery_type := old.delivery_type;
    new.delivery_slot := old.delivery_slot;
    new.delivery_charge := old.delivery_charge;
    new.points_redeemed := old.points_redeemed;
    new.points_discount := old.points_discount;
    new.points_earned := old.points_earned;
    new.total := old.total;
    new.address_text := old.address_text;
    new.lat := old.lat;
    new.lng := old.lng;
    new.note := old.note;
    new.payment_method := old.payment_method;
    new.cancel_reason := old.cancel_reason;
    new.cancelled_by := old.cancelled_by;
    new.rider_id := old.rider_id;
    new.rider_name := old.rider_name;
    new.rider_phone := old.rider_phone;
    new.accepted_at := old.accepted_at;
    new.cancelled_at := old.cancelled_at;
    if new.status = 'on_the_way' then
      new.dispatched_at := coalesce(new.dispatched_at, now());
    end if;
    if new.status = 'delivered' then
      new.delivered_at := coalesce(new.delivered_at, now());
    end if;
    new.updated_at := now();
    return new;
  end if;

  -- Customer: strictly cancel while 'pending'
  if old.status <> 'pending' then
    raise exception 'অর্ডার গৃহীত হয়েছে, এখন বাতিল বা পরিবর্তন করা যাবে না।';
  end if;

  if new.status <> 'cancelled' then
    raise exception 'Permission denied: customers can only cancel pending orders';
  end if;

  new.order_number := old.order_number;
  new.customer_name := old.customer_name;
  new.customer_phone := old.customer_phone;
  new.items := old.items;
  new.subtotal := old.subtotal;
  new.delivery_type := old.delivery_type;
  new.delivery_slot := old.delivery_slot;
  new.delivery_charge := old.delivery_charge;
  new.points_redeemed := old.points_redeemed;
  new.points_discount := old.points_discount;
  new.points_earned := old.points_earned;
  new.total := old.total;
  new.address_text := old.address_text;
  new.lat := old.lat;
  new.lng := old.lng;
  new.note := old.note;
  new.payment_method := old.payment_method;
  new.cancelled_by := 'customer';
  new.cancelled_at := now();
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists trg_protect_order_updates on public.orders;
create trigger trg_protect_order_updates
  before update on public.orders
  for each row execute procedure public.protect_order_updates();

-- 3. Fixed atomic RPC: sets transaction-local flag before updating public.orders
--    and supports both settings.id = 'shop' columns and fallback settings.id = 'loyalty' meta
create or replace function public.apply_order_loyalty_points(
  target_order_id text,
  requested_redeem_points integer default 0
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_order public.orders%rowtype;
  v_profile public.profiles%rowtype;
  v_settings public.settings%rowtype;
  v_loyalty_meta jsonb;
  v_enabled boolean := true;
  v_points_unit integer := 10;
  v_money_value integer := 10;
  v_earn_spend_unit integer := 100;
  v_earn_points integer := 5;
  v_bill_before numeric := 0;
  v_req_points integer := greatest(0, coalesce(requested_redeem_points, 0));
  v_max_units_by_balance integer := 0;
  v_max_units_by_bill integer := 0;
  v_units integer := 0;
  v_redeemed integer := 0;
  v_discount integer := 0;
  v_final_total numeric := 0;
  v_earned integer := 0;
  v_new_balance integer := 0;
begin
  if v_uid is null then
    raise exception 'Authentication required';
  end if;

  select * into v_order
  from public.orders
  where id = target_order_id
  for update;

  if not found then
    raise exception 'Order not found';
  end if;

  if v_order.user_id <> v_uid and not public.is_admin() then
    raise exception 'Permission denied';
  end if;

  if v_order.status in ('cancelled', 'rejected') then
    select loyalty_points into v_new_balance from public.profiles where id = v_order.user_id;
    return jsonb_build_object(
      'skipped_cancelled', true,
      'points_redeemed', coalesce(v_order.points_redeemed, 0),
      'points_discount', coalesce(v_order.points_discount, 0),
      'points_earned', coalesce(v_order.points_earned, 0),
      'total', v_order.total,
      'balance_after', coalesce(v_new_balance, 0)
    );
  end if;

  -- Guard idempotency: never double-apply to an already-processed order
  if coalesce(v_order.points_redeemed, 0) > 0
     or coalesce(v_order.points_earned, 0) > 0
     or exists (
       select 1 from public.loyalty_transactions
       where order_id = v_order.id and kind in ('earn', 'redeem')
     ) then
    select loyalty_points into v_new_balance from public.profiles where id = v_order.user_id;
    return jsonb_build_object(
      'already_applied', true,
      'points_redeemed', coalesce(v_order.points_redeemed, 0),
      'points_discount', coalesce(v_order.points_discount, 0),
      'points_earned', coalesce(v_order.points_earned, 0),
      'total', v_order.total,
      'balance_after', coalesce(v_new_balance, 0)
    );
  end if;

  select * into v_profile
  from public.profiles
  where id = v_order.user_id
  for update;

  if not found then
    raise exception 'Customer profile not found';
  end if;

  select * into v_settings
  from public.settings
  where id = 'shop';

  if found then
    v_enabled := coalesce(v_settings.loyalty_enabled, true);
    v_points_unit := greatest(1, coalesce(v_settings.loyalty_points_unit, 10));
    v_money_value := greatest(1, coalesce(v_settings.loyalty_money_value, 10));
    v_earn_spend_unit := greatest(1, coalesce(v_settings.loyalty_earn_spend_unit, 100));
    v_earn_points := greatest(0, coalesce(v_settings.loyalty_earn_points, 5));
  end if;

  -- Fallback check for settings row id = 'loyalty' if admin saved before migrating
  select delivery_slots -> 0 into v_loyalty_meta
  from public.settings
  where id = 'loyalty' and jsonb_typeof(delivery_slots) = 'array'
  limit 1;

  if v_loyalty_meta is not null and jsonb_typeof(v_loyalty_meta) = 'object' then
    if v_loyalty_meta ? 'loyaltyEnabled' then
      v_enabled := coalesce((v_loyalty_meta->>'loyaltyEnabled')::boolean, v_enabled);
    end if;
    if v_loyalty_meta ? 'loyaltyPointsUnit' then
      v_points_unit := greatest(1, coalesce((v_loyalty_meta->>'loyaltyPointsUnit')::integer, v_points_unit));
    end if;
    if v_loyalty_meta ? 'loyaltyMoneyValue' then
      v_money_value := greatest(1, coalesce((v_loyalty_meta->>'loyaltyMoneyValue')::integer, v_money_value));
    end if;
    if v_loyalty_meta ? 'loyaltyEarnSpendUnit' then
      v_earn_spend_unit := greatest(1, coalesce((v_loyalty_meta->>'loyaltyEarnSpendUnit')::integer, v_earn_spend_unit));
    end if;
    if v_loyalty_meta ? 'loyaltyEarnPoints' then
      v_earn_points := greatest(0, coalesce((v_loyalty_meta->>'loyaltyEarnPoints')::integer, v_earn_points));
    end if;
  end if;

  v_bill_before := greatest(0, coalesce(v_order.subtotal, 0) + coalesce(v_order.delivery_charge, 0));

  -- Only redeem if feature is enabled AND customer explicitly opted in (> 0 requested)
  if v_enabled and v_req_points > 0 and coalesce(v_profile.loyalty_points, 0) >= v_points_unit then
    v_max_units_by_balance := floor(least(v_req_points, v_profile.loyalty_points) / v_points_unit);
    v_max_units_by_bill := floor(v_bill_before / v_money_value);
    v_units := greatest(0, least(v_max_units_by_balance, v_max_units_by_bill));
    v_redeemed := v_units * v_points_unit;
    v_discount := v_units * v_money_value;
  end if;

  v_final_total := greatest(0, v_bill_before - v_discount);

  -- Credit earned points based on order subtotal (only when loyalty_earn_points > 0)
  if v_earn_points > 0 and v_order.subtotal > 0 then
    v_earned := floor(v_order.subtotal / v_earn_spend_unit) * v_earn_points;
  end if;

  v_new_balance := greatest(0, coalesce(v_profile.loyalty_points, 0) - v_redeemed + v_earned);

  -- Allow protect_order_updates() trigger for this transaction only
  perform set_config('app.applying_loyalty', 'true', true);

  update public.orders
  set
    points_redeemed = v_redeemed,
    points_discount = v_discount,
    points_earned = v_earned,
    total = v_final_total,
    updated_at = now()
  where id = v_order.id;

  update public.profiles
  set
    loyalty_points = v_new_balance,
    updated_at = now()
  where id = v_order.user_id;

  if v_redeemed > 0 then
    insert into public.loyalty_transactions (user_id, order_id, order_number, kind, points_delta, balance_after, note)
    values (
      v_order.user_id,
      v_order.id,
      v_order.order_number,
      'redeem',
      -v_redeemed,
      greatest(0, coalesce(v_profile.loyalty_points, 0) - v_redeemed),
      'Redeemed on order ' || v_order.order_number
    );
  end if;

  if v_earned > 0 then
    insert into public.loyalty_transactions (user_id, order_id, order_number, kind, points_delta, balance_after, note)
    values (
      v_order.user_id,
      v_order.id,
      v_order.order_number,
      'earn',
      v_earned,
      v_new_balance,
      'Earned from order ' || v_order.order_number
    );
  end if;

  return jsonb_build_object(
    'already_applied', false,
    'points_redeemed', v_redeemed,
    'points_discount', v_discount,
    'points_earned', v_earned,
    'total', v_final_total,
    'balance_after', v_new_balance
  );
end;
$$;

grant execute on function public.apply_order_loyalty_points(text, integer) to authenticated, service_role;

-- 4. Safe idempotent RPC to credit any previously uncredited orders for the logged-in customer
create or replace function public.claim_my_missing_order_points()
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_ord record;
  v_res jsonb;
  v_credited_total integer := 0;
begin
  if v_uid is null then
    return 0;
  end if;

  for v_ord in
    select o.id
    from public.orders o
    where o.user_id = v_uid
      and o.status not in ('cancelled', 'rejected')
      and coalesce(o.points_earned, 0) = 0
      and coalesce(o.subtotal, 0) > 0
      and not exists (
        select 1 from public.loyalty_transactions lt
        where lt.order_id = o.id and lt.kind = 'earn'
      )
    order by o.created_at asc
    limit 100
  loop
    v_res := public.apply_order_loyalty_points(v_ord.id, 0);
    v_credited_total := v_credited_total + coalesce((v_res->>'points_earned')::integer, 0);
  end loop;

  return v_credited_total;
end;
$$;

grant execute on function public.claim_my_missing_order_points() to authenticated, service_role;

-- 5. One-time safe backfill for all existing non-cancelled/non-rejected orders
--    that missed their earned points due to the old trigger bug
do $$
declare
  v_ord record;
  v_settings public.settings%rowtype;
  v_earn_spend_unit integer := 100;
  v_earn_points integer := 5;
  v_earned integer := 0;
  v_cur integer := 0;
  v_next integer := 0;
begin
  select * into v_settings from public.settings where id = 'shop';
  if found then
    v_earn_spend_unit := greatest(1, coalesce(v_settings.loyalty_earn_spend_unit, 100));
    v_earn_points := greatest(0, coalesce(v_settings.loyalty_earn_points, 5));
  end if;

  if v_earn_points > 0 then
    perform set_config('app.applying_loyalty', 'true', true);

    for v_ord in
      select o.id, o.user_id, o.order_number, o.subtotal
      from public.orders o
      where o.status not in ('cancelled', 'rejected')
        and coalesce(o.points_earned, 0) = 0
        and coalesce(o.subtotal, 0) >= v_earn_spend_unit
        and not exists (
          select 1 from public.loyalty_transactions lt
          where lt.order_id = o.id and lt.kind = 'earn'
        )
      order by o.created_at asc
    loop
      v_earned := floor(v_ord.subtotal / v_earn_spend_unit) * v_earn_points;
      if v_earned > 0 then
        select coalesce(loyalty_points, 0) into v_cur
        from public.profiles where id = v_ord.user_id for update;
        if found then
          v_next := v_cur + v_earned;
          update public.orders
            set points_earned = v_earned, updated_at = now()
            where id = v_ord.id;
          update public.profiles
            set loyalty_points = v_next, updated_at = now()
            where id = v_ord.user_id;
          insert into public.loyalty_transactions (user_id, order_id, order_number, kind, points_delta, balance_after, note)
          values (
            v_ord.user_id,
            v_ord.id,
            v_ord.order_number,
            'earn',
            v_earned,
            v_next,
            'Backfilled points from order ' || v_ord.order_number
          );
        end if;
      end if;
    end loop;
  end if;
end $$;
