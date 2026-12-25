-- ============================================================================
-- সবজিওয়ালা (Sobjiwala) — Phase 1 Additive Non-Destructive Migration
-- Safe to run multiple times (idempotent). Does NOT drop or overwrite any
-- existing tables, columns, auth flows, user accounts, or order history.
-- Run this once in: Supabase Dashboard -> SQL Editor
-- ============================================================================

-- 1. Profiles: add loyalty_points (default 0) and avatar_url (default '')
alter table public.profiles
  add column if not exists loyalty_points integer not null default 0;

alter table public.profiles
  add column if not exists avatar_url text not null default '';

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'chk_profiles_loyalty_points_nonneg'
  ) then
    alter table public.profiles
      add constraint chk_profiles_loyalty_points_nonneg check (loyalty_points >= 0);
  end if;
end $$;

-- 2. Orders: add loyalty snapshot columns (historical orders safely default to 0)
alter table public.orders
  add column if not exists points_redeemed integer not null default 0;

alter table public.orders
  add column if not exists points_discount integer not null default 0;

alter table public.orders
  add column if not exists points_earned integer not null default 0;

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'chk_orders_points_nonneg'
  ) then
    alter table public.orders
      add constraint chk_orders_points_nonneg
      check (points_redeemed >= 0 and points_discount >= 0 and points_earned >= 0);
  end if;
end $$;

-- 3. Settings: add Admin-configurable loyalty conversion & earning rates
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

-- 4. Immutable Loyalty Ledger Table (audit trail — does not alter order history)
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

-- 5. Atomic server-side RPC for order loyalty redemption & earning
--    - Locks user's profile row to prevent race conditions / negative balances
--    - Uses Admin-configured rates from public.settings (id = 'shop')
--    - Idempotent: never double-applies to an already-processed order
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

  -- Guard idempotency: never alter historical/already-processed orders
  if coalesce(v_order.points_redeemed, 0) > 0 or coalesce(v_order.points_earned, 0) > 0 then
    select loyalty_points into v_new_balance from public.profiles where id = v_order.user_id;
    return jsonb_build_object(
      'already_applied', true,
      'points_redeemed', v_order.points_redeemed,
      'points_discount', v_order.points_discount,
      'points_earned', v_order.points_earned,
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

-- 6. Auto-refund redeemed points if an order is cancelled or rejected
create or replace function public.refund_loyalty_on_order_cancel()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_cur integer := 0;
  v_delta integer := 0;
  v_next integer := 0;
begin
  if (old.status in ('pending', 'accepted', 'on_the_way'))
     and (new.status in ('cancelled', 'rejected'))
     and (coalesce(old.points_redeemed, 0) > 0 or coalesce(old.points_earned, 0) > 0) then
    select coalesce(loyalty_points, 0) into v_cur
    from public.profiles
    where id = new.user_id
    for update;

    -- Refund redeemed points and claw back points earned from the cancelled order
    v_delta := coalesce(old.points_redeemed, 0) - coalesce(old.points_earned, 0);
    v_next := greatest(0, v_cur + v_delta);

    update public.profiles
    set loyalty_points = v_next, updated_at = now()
    where id = new.user_id;

    insert into public.loyalty_transactions (user_id, order_id, order_number, kind, points_delta, balance_after, note)
    values (
      new.user_id,
      new.id,
      new.order_number,
      'refund',
      v_delta,
      v_next,
      'Adjusted on cancelled/rejected order ' || new.order_number
    );
  end if;
  return new;
end;
$$;

drop trigger if exists trg_refund_loyalty_on_cancel on public.orders;
create trigger trg_refund_loyalty_on_cancel
  after update of status on public.orders
  for each row execute procedure public.refund_loyalty_on_order_cancel();

-- 7. Ensure Realtime publication covers Customer, Admin, and Rider tables
do $$
declare
  t text;
begin
  foreach t in array array['orders', 'settings', 'products', 'profiles', 'addresses'] loop
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t
    ) then
      execute format('alter publication supabase_realtime add table public.%I', t);
    end if;
  end loop;
end $$;
