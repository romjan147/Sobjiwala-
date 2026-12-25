-- ============================================================================
-- সবজিওয়ালা (Sobjiwala) — Phase 3 Additive Refer & Earn Migration
-- Integrates seamlessly with existing Loyalty Points (profiles.loyalty_points
-- & public.loyalty_transactions).
-- Safe to run multiple times (idempotent). Does NOT drop or overwrite any
-- existing tables, auth flows, orders, or loyalty history.
-- Run once in: Supabase Dashboard -> SQL Editor
-- ============================================================================

-- 0. Ensure pgcrypto / gen_random_uuid availability
create extension if not exists pgcrypto;

-- 1. Phone normalization helper (matches last 10 digits for BD numbers)
create or replace function public.normalize_bd_phone_tail(p_phone text)
returns text
language sql
immutable
as $$
  select right(regexp_replace(coalesce(p_phone, ''), '\D', '', 'g'), 10);
$$;

-- 2. Extend public.profiles with referral columns
alter table public.profiles
  add column if not exists referral_code text not null default '';

alter table public.profiles
  add column if not exists referred_by uuid references auth.users(id) on delete set null;

alter table public.profiles
  add column if not exists referral_device_id text not null default '';

alter table public.profiles
  add column if not exists referral_hidden boolean not null default false;

-- Unique code generator (SOB-XXXXXX)
create or replace function public.generate_unique_referral_code()
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_code text;
  v_exists boolean;
begin
  loop
    v_code := 'SOB-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 6));
    select exists (
      select 1 from public.profiles where upper(referral_code) = v_code
    ) into v_exists;
    exit when not v_exists;
  end loop;
  return v_code;
end;
$$;

-- Backfill referral codes for existing users
do $$
declare
  r record;
begin
  perform set_config('app.referral_bypass', 'on', true);
  for r in
    select id from public.profiles
    where referral_code is null or trim(referral_code) = ''
  loop
    update public.profiles
    set referral_code = public.generate_unique_referral_code()
    where id = r.id;
  end loop;
end $$;

create unique index if not exists idx_profiles_referral_code_unique
  on public.profiles (upper(referral_code))
  where referral_code is not null and referral_code <> '';

-- Auto-assign referral_code on new profile insert
create or replace function public.assign_profile_referral_code()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.referral_code is null or trim(new.referral_code) = '' then
    new.referral_code := public.generate_unique_referral_code();
  else
    new.referral_code := upper(trim(new.referral_code));
  end if;
  return new;
end;
$$;

drop trigger if exists trg_assign_profile_referral_code on public.profiles;
create trigger trg_assign_profile_referral_code
  before insert on public.profiles
  for each row execute procedure public.assign_profile_referral_code();

-- Protect referral identity/visibility columns from direct client tampering
create or replace function public.protect_profile_referral()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if current_setting('app.referral_bypass', true) = 'on' or public.is_admin() then
    return new;
  end if;

  if new.referral_code is distinct from old.referral_code then
    raise exception 'Permission denied: referral code cannot be changed';
  end if;
  if new.referred_by is distinct from old.referred_by then
    raise exception 'Permission denied: referrer link cannot be changed directly';
  end if;
  if new.referral_hidden is distinct from old.referral_hidden then
    raise exception 'Permission denied: only admin can change referral visibility';
  end if;
  if old.referral_device_id is not null and old.referral_device_id <> ''
     and new.referral_device_id is distinct from old.referral_device_id then
    new.referral_device_id := old.referral_device_id;
  end if;

  return new;
end;
$$;

drop trigger if exists trg_protect_profile_referral on public.profiles;
create trigger trg_protect_profile_referral
  before update on public.profiles
  for each row execute procedure public.protect_profile_referral();

-- 3. Safely expand public.loyalty_transactions.kind constraint for referral bonuses
do $$
declare
  v_con record;
begin
  if exists (
    select 1 from information_schema.tables
    where table_schema = 'public' and table_name = 'loyalty_transactions'
  ) then
    for v_con in
      select conname
      from pg_constraint
      where conrelid = 'public.loyalty_transactions'::regclass
        and contype = 'c'
        and pg_get_constraintdef(oid) ilike '%kind%'
    loop
      execute format('alter table public.loyalty_transactions drop constraint %I', v_con.conname);
    end loop;

    alter table public.loyalty_transactions
      add constraint chk_loyalty_transactions_kind
      check (kind in ('earn', 'redeem', 'refund', 'adjust', 'referral_bonus', 'referee_bonus'));
  end if;
end $$;

-- 4. Referral Settings Table (single config row id = 'default')
create table if not exists public.referral_settings (
  id text primary key default 'default' check (id = 'default'),
  is_enabled boolean not null default true,
  is_visible_to_customers boolean not null default true,
  referrer_points integer not null default 50 check (referrer_points >= 0 and referrer_points <= 10000),
  referee_bonus_enabled boolean not null default true,
  referee_points integer not null default 20 check (referee_points >= 0 and referee_points <= 10000),
  min_order_amount numeric not null default 300 check (min_order_amount >= 0),
  updated_at timestamptz not null default now()
);

insert into public.referral_settings (
  id,
  is_enabled,
  is_visible_to_customers,
  referrer_points,
  referee_bonus_enabled,
  referee_points,
  min_order_amount
) values (
  'default',
  true,
  true,
  50,
  true,
  20,
  300
) on conflict (id) do nothing;

alter table public.referral_settings enable row level security;

drop policy if exists "referral_settings_select_all" on public.referral_settings;
create policy "referral_settings_select_all" on public.referral_settings
  for select to anon, authenticated
  using (true);

drop policy if exists "referral_settings_write_admin" on public.referral_settings;
create policy "referral_settings_write_admin" on public.referral_settings
  for all to authenticated
  using (public.is_admin())
  with check (public.is_admin());

-- 5. Referrals Log Table
create table if not exists public.referrals (
  id text primary key default gen_random_uuid()::text,
  referrer_id uuid not null references auth.users(id) on delete cascade,
  referee_id uuid not null unique references auth.users(id) on delete cascade,
  referral_code text not null,
  referrer_name text not null default '',
  referrer_phone text not null default '',
  referee_name text not null default '',
  referee_phone text not null default '',
  device_id text not null default '',
  referrer_device_id text not null default '',
  qualifying_order_id text not null default '',
  qualifying_order_number text not null default '',
  order_amount numeric not null default 0 check (order_amount >= 0),
  referrer_points_awarded integer not null default 0 check (referrer_points_awarded >= 0),
  referee_points_awarded integer not null default 0 check (referee_points_awarded >= 0),
  status text not null default 'pending' check (status in ('pending', 'rewarded', 'rejected')),
  rejection_reason text not null default '' check (char_length(rejection_reason) <= 300),
  rewarded_at timestamptz,
  resolved_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint chk_no_self_referral check (referrer_id <> referee_id)
);

create index if not exists idx_referrals_referrer_created
  on public.referrals (referrer_id, created_at desc);
create index if not exists idx_referrals_status_created
  on public.referrals (status, created_at desc);
create index if not exists idx_referrals_device_id
  on public.referrals (device_id)
  where device_id <> '';

alter table public.referrals enable row level security;

drop policy if exists "referrals_select_own_or_admin" on public.referrals;
create policy "referrals_select_own_or_admin" on public.referrals
  for select to authenticated
  using (referrer_id = auth.uid() or referee_id = auth.uid() or public.is_admin());

drop policy if exists "referrals_write_admin_only" on public.referrals;
create policy "referrals_write_admin_only" on public.referrals
  for all to authenticated
  using (public.is_admin())
  with check (public.is_admin());

-- 6. RPC: Record device fingerprint once per profile (for anti-fraud checks)
create or replace function public.save_device_fingerprint(p_device_id text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_clean text := left(trim(coalesce(p_device_id, '')), 120);
begin
  if v_uid is null or length(v_clean) < 8 then
    return;
  end if;

  perform set_config('app.referral_bypass', 'on', true);
  update public.profiles
  set referral_device_id = v_clean,
      updated_at = now()
  where id = v_uid
    and (referral_device_id is null or referral_device_id = '');
end;
$$;

-- 7. RPC: Register referral attribution after signup (never awards points immediately!)
create or replace function public.register_referral_attribution(
  p_referral_code text,
  p_device_id text default ''
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_code text := upper(trim(coalesce(p_referral_code, '')));
  v_device text := left(trim(coalesce(p_device_id, '')), 120);
  v_cfg record;
  v_referrer record;
  v_referee record;
  v_existing_id text;
  v_has_delivered boolean := false;
  v_same_phone boolean := false;
  v_same_device boolean := false;
  v_status text := 'pending';
  v_reason text := '';
  v_new_id text;
begin
  if v_uid is null then
    return jsonb_build_object('ok', false, 'error', 'Not authenticated');
  end if;

  if v_code = '' then
    return jsonb_build_object('ok', false, 'error', 'Empty referral code');
  end if;

  select * into v_cfg from public.referral_settings where id = 'default';
  if not found or not coalesce(v_cfg.is_enabled, false) then
    return jsonb_build_object('ok', false, 'error', 'Referral program is currently off');
  end if;

  -- Check if already attributed
  select id into v_existing_id from public.referrals where referee_id = v_uid limit 1;
  if v_existing_id is not null then
    return jsonb_build_object('ok', false, 'already_attributed', true);
  end if;

  -- Load referee profile
  select id, name, phone, referral_device_id into v_referee
  from public.profiles where id = v_uid;
  if not found then
    return jsonb_build_object('ok', false, 'error', 'Profile not found');
  end if;

  -- Prevent existing customers with completed orders from claiming referral retroactively
  select exists (
    select 1 from public.orders where user_id = v_uid and status = 'delivered'
  ) into v_has_delivered;
  if v_has_delivered then
    return jsonb_build_object('ok', false, 'error', 'Only new customers can use a referral code');
  end if;

  -- Lookup referrer by unique code
  select id, name, phone, referral_code, referral_device_id into v_referrer
  from public.profiles
  where upper(referral_code) = v_code
  limit 1;

  if not found then
    return jsonb_build_object('ok', false, 'error', 'Invalid referral code');
  end if;

  -- Prevent self-referral
  if v_referrer.id = v_uid then
    return jsonb_build_object('ok', false, 'error', 'Self-referral is not allowed');
  end if;

  -- Anti-fraud check 1: same normalized phone number
  if public.normalize_bd_phone_tail(v_referrer.phone) <> ''
     and public.normalize_bd_phone_tail(v_referrer.phone) = public.normalize_bd_phone_tail(v_referee.phone) then
    v_same_phone := true;
    v_status := 'rejected';
    v_reason := 'একই মোবাইল নম্বর থেকে রেফারেল শনাক্ত হয়েছে (সম্ভাব্য সেলফ-রেফারেল)';
  end if;

  -- Anti-fraud check 2: same device fingerprint (referrer's device or duplicate signup device)
  if v_status = 'pending' and length(v_device) >= 8 then
    if (v_referrer.referral_device_id <> '' and v_referrer.referral_device_id = v_device) then
      v_same_device := true;
      v_status := 'rejected';
      v_reason := 'রেফারকারীর একই ডিভাইস থেকে অ্যাকাউন্ট খোলা হয়েছে';
    elsif exists (
      select 1 from public.referrals where device_id = v_device and referee_id <> v_uid
    ) then
      v_same_device := true;
      v_status := 'rejected';
      v_reason := 'একই ডিভাইস থেকে একাধিক রেফারেল শনাক্ত হয়েছে';
    end if;
  end if;

  perform set_config('app.referral_bypass', 'on', true);

  -- Record referee's device fingerprint and referrer link
  update public.profiles
  set referred_by = v_referrer.id,
      referral_device_id = case when referral_device_id = '' and length(v_device) >= 8 then v_device else referral_device_id end,
      updated_at = now()
  where id = v_uid;

  insert into public.referrals (
    referrer_id,
    referee_id,
    referral_code,
    referrer_name,
    referrer_phone,
    referee_name,
    referee_phone,
    device_id,
    referrer_device_id,
    status,
    rejection_reason
  ) values (
    v_referrer.id,
    v_uid,
    v_referrer.referral_code,
    coalesce(v_referrer.name, ''),
    coalesce(v_referrer.phone, ''),
    coalesce(v_referee.name, ''),
    coalesce(v_referee.phone, ''),
    v_device,
    coalesce(v_referrer.referral_device_id, ''),
    v_status,
    v_reason
  )
  returning id into v_new_id;

  return jsonb_build_object(
    'ok', true,
    'referral_id', v_new_id,
    'status', v_status,
    'flagged', (v_same_phone or v_same_device),
    'reason', v_reason
  );
end;
$$;

-- 8. Internal helper to atomically credit referral loyalty points (never double-credits)
create or replace function public._credit_referral_rewards(
  p_referral_id text,
  p_order_id text default '',
  p_order_number text default '',
  p_order_amount numeric default 0,
  p_resolved_by uuid default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_ref record;
  v_cfg record;
  v_referrer_pts integer := 0;
  v_referee_pts integer := 0;
  v_cur_bal integer := 0;
  v_next_bal integer := 0;
begin
  select * into v_ref
  from public.referrals
  where id = p_referral_id
  for update;

  if not found then
    return jsonb_build_object('ok', false, 'error', 'Referral not found');
  end if;

  if v_ref.status = 'rewarded' then
    return jsonb_build_object('ok', true, 'already_rewarded', true);
  end if;

  select * into v_cfg from public.referral_settings where id = 'default';
  v_referrer_pts := greatest(0, coalesce(v_cfg.referrer_points, 0));
  if coalesce(v_cfg.referee_bonus_enabled, false) then
    v_referee_pts := greatest(0, coalesce(v_cfg.referee_points, 0));
  end if;

  perform set_config('app.referral_bypass', 'on', true);

  -- Credit referrer
  if v_referrer_pts > 0 then
    select coalesce(loyalty_points, 0) into v_cur_bal
    from public.profiles where id = v_ref.referrer_id for update;
    v_next_bal := greatest(0, v_cur_bal + v_referrer_pts);

    update public.profiles
    set loyalty_points = v_next_bal, updated_at = now()
    where id = v_ref.referrer_id;

    insert into public.loyalty_transactions (
      user_id, order_id, order_number, kind, points_delta, balance_after, note
    ) values (
      v_ref.referrer_id,
      coalesce(nullif(p_order_id, ''), v_ref.qualifying_order_id),
      coalesce(nullif(p_order_number, ''), v_ref.qualifying_order_number),
      'referral_bonus',
      v_referrer_pts,
      v_next_bal,
      'রেফারেল বোনাস: ' || coalesce(nullif(v_ref.referee_name, ''), 'নতুন কাস্টমার')
    );
  end if;

  -- Credit referee welcome bonus (if enabled)
  if v_referee_pts > 0 then
    select coalesce(loyalty_points, 0) into v_cur_bal
    from public.profiles where id = v_ref.referee_id for update;
    v_next_bal := greatest(0, v_cur_bal + v_referee_pts);

    update public.profiles
    set loyalty_points = v_next_bal, updated_at = now()
    where id = v_ref.referee_id;

    insert into public.loyalty_transactions (
      user_id, order_id, order_number, kind, points_delta, balance_after, note
    ) values (
      v_ref.referee_id,
      coalesce(nullif(p_order_id, ''), v_ref.qualifying_order_id),
      coalesce(nullif(p_order_number, ''), v_ref.qualifying_order_number),
      'referee_bonus',
      v_referee_pts,
      v_next_bal,
      'স্বাগতম রেফারেল বোনাস (' || v_ref.referral_code || ')'
    );
  end if;

  update public.referrals
  set status = 'rewarded',
      qualifying_order_id = coalesce(nullif(p_order_id, ''), qualifying_order_id),
      qualifying_order_number = coalesce(nullif(p_order_number, ''), qualifying_order_number),
      order_amount = case when coalesce(p_order_amount, 0) > 0 then p_order_amount else order_amount end,
      referrer_points_awarded = v_referrer_pts,
      referee_points_awarded = v_referee_pts,
      rejection_reason = '',
      rewarded_at = now(),
      resolved_by = coalesce(p_resolved_by, resolved_by),
      updated_at = now()
  where id = v_ref.id;

  return jsonb_build_object(
    'ok', true,
    'referrer_points_awarded', v_referrer_pts,
    'referee_points_awarded', v_referee_pts
  );
end;
$$;

-- 9. Trigger on public.orders: award points strictly on referee's FIRST Delivered order >= min_order_amount
create or replace function public.handle_referral_on_order_status()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_ref record;
  v_cfg record;
  v_prior_delivered boolean := false;
  v_order_value numeric := 0;
  v_min_amount numeric := 0;
  v_referrer_phone text := '';
  v_referee_phone text := '';
begin
  -- Only act when transitioning into 'delivered'. Cancelled/rejected orders NEVER grant points.
  if new.status <> 'delivered' or old.status = 'delivered' then
    return new;
  end if;

  select * into v_ref
  from public.referrals
  where referee_id = new.user_id
    and status = 'pending'
  limit 1;

  if not found then
    return new;
  end if;

  -- Check that this is strictly the referee's FIRST delivered order
  select exists (
    select 1 from public.orders
    where user_id = new.user_id
      and status = 'delivered'
      and id <> new.id
  ) into v_prior_delivered;

  if v_prior_delivered then
    return new;
  end if;

  select * into v_cfg from public.referral_settings where id = 'default';
  if not found or not coalesce(v_cfg.is_enabled, false) then
    return new;
  end if;

  v_order_value := greatest(0, coalesce(new.subtotal, 0));
  v_min_amount := greatest(0, coalesce(v_cfg.min_order_amount, 0));

  -- Double-check same phone at delivery time (in case phone was added after signup)
  select phone into v_referrer_phone from public.profiles where id = v_ref.referrer_id;
  select phone into v_referee_phone from public.profiles where id = v_ref.referee_id;
  if public.normalize_bd_phone_tail(v_referrer_phone) <> ''
     and public.normalize_bd_phone_tail(v_referrer_phone) = public.normalize_bd_phone_tail(v_referee_phone) then
    update public.referrals
    set qualifying_order_id = new.id,
        qualifying_order_number = new.order_number,
        order_amount = v_order_value,
        status = 'rejected',
        rejection_reason = 'একই মোবাইল নম্বর শনাক্ত হওয়ায় স্বয়ংক্রিয়ভাবে বাতিল করা হয়েছে',
        updated_at = now()
    where id = v_ref.id;
    return new;
  end if;

  if v_order_value < v_min_amount then
    update public.referrals
    set qualifying_order_id = new.id,
        qualifying_order_number = new.order_number,
        order_amount = v_order_value,
        status = 'rejected',
        rejection_reason = 'প্রথম অর্ডার ন্যূনতম ৳' || v_min_amount::text || ' টাকার কম ছিল (অর্ডার: ৳' || v_order_value::text || ')',
        updated_at = now()
    where id = v_ref.id;
    return new;
  end if;

  perform public._credit_referral_rewards(
    v_ref.id,
    new.id,
    new.order_number,
    v_order_value,
    auth.uid()
  );

  return new;
end;
$$;

drop trigger if exists trg_referral_on_order_status on public.orders;
create trigger trg_referral_on_order_status
  after update of status on public.orders
  for each row execute procedure public.handle_referral_on_order_status();

-- 10. Admin RPC: manually approve or reject a referral log entry
create or replace function public.admin_resolve_referral(
  p_referral_id text,
  p_action text,
  p_reason text default ''
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_ref record;
begin
  if not public.is_admin() then
    raise exception 'Permission denied: admin only';
  end if;

  select * into v_ref from public.referrals where id = p_referral_id for update;
  if not found then
    return jsonb_build_object('ok', false, 'error', 'Referral record not found');
  end if;

  if p_action = 'approve' then
    if v_ref.status = 'rewarded' then
      return jsonb_build_object('ok', true, 'already_rewarded', true);
    end if;
    return public._credit_referral_rewards(
      v_ref.id,
      v_ref.qualifying_order_id,
      v_ref.qualifying_order_number,
      v_ref.order_amount,
      auth.uid()
    );
  elsif p_action = 'reject' then
    if v_ref.status = 'rewarded' then
      return jsonb_build_object('ok', false, 'error', 'Already rewarded referrals cannot be rejected here');
    end if;
    update public.referrals
    set status = 'rejected',
        rejection_reason = left(trim(coalesce(p_reason, 'অ্যাডমিন কর্তৃক বাতিল')), 300),
        resolved_by = auth.uid(),
        updated_at = now()
    where id = v_ref.id;
    return jsonb_build_object('ok', true, 'status', 'rejected');
  end if;

  return jsonb_build_object('ok', false, 'error', 'Invalid action');
end;
$$;

-- 11. Admin RPC: hide/show referral section for an individual customer
create or replace function public.admin_set_customer_referral_hidden(
  p_user_id uuid,
  p_hidden boolean
)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_admin() then
    raise exception 'Permission denied: admin only';
  end if;
  perform set_config('app.referral_bypass', 'on', true);
  update public.profiles
  set referral_hidden = coalesce(p_hidden, false),
      updated_at = now()
  where id = p_user_id;
end;
$$;

-- 12. Grants, Function Privilege Lockdowns & Realtime Publication
grant usage on schema public to anon, authenticated, service_role;
grant select on table public.referral_settings to anon, authenticated, service_role;
grant insert, update, delete on table public.referral_settings to authenticated, service_role;
grant select, insert, update, delete on table public.referrals to authenticated, service_role;

-- Internal helpers & trigger functions must NEVER be callable directly via client RPC
revoke execute on function public.generate_unique_referral_code() from public, anon, authenticated;
revoke execute on function public.assign_profile_referral_code() from public, anon, authenticated;
revoke execute on function public.protect_profile_referral() from public, anon, authenticated;
revoke execute on function public._credit_referral_rewards(text, text, text, numeric, uuid) from public, anon, authenticated;
revoke execute on function public.handle_referral_on_order_status() from public, anon, authenticated;

-- Authenticated-only RPCs
revoke execute on function public.save_device_fingerprint(text) from public, anon;
revoke execute on function public.register_referral_attribution(text, text) from public, anon;
revoke execute on function public.admin_resolve_referral(text, text, text) from public, anon;
revoke execute on function public.admin_set_customer_referral_hidden(uuid, boolean) from public, anon;

grant execute on function public.save_device_fingerprint(text) to authenticated, service_role;
grant execute on function public.register_referral_attribution(text, text) to authenticated, service_role;
grant execute on function public.admin_resolve_referral(text, text, text) to authenticated, service_role;
grant execute on function public.admin_set_customer_referral_hidden(uuid, boolean) to authenticated, service_role;

do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'referral_settings'
  ) then
    alter publication supabase_realtime add table public.referral_settings;
  end if;

  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'referrals'
  ) then
    alter publication supabase_realtime add table public.referrals;
  end if;
end $$;
