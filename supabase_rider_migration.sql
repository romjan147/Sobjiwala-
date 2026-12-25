-- ============================================================================
-- সবজিওয়ালা (Sobjiwala) — Rider Role & Delivery App Migration SQL
-- Supabase Dashboard → SQL Editor → New Query → এই পুরো কোডটি পেস্ট করে Run করুন
-- (আপনার আগের কোনো সবজি, কাস্টমার বা অর্ডারের ডাটা মুছবে না!)
-- ============================================================================

-- 1. Allow 'rider' role inside public.profiles
alter table public.profiles
  drop constraint if exists profiles_role_check;

alter table public.profiles
  add constraint profiles_role_check
  check (role in ('customer', 'admin', 'rider'));

-- 2. Create public.riders table (managed by Admin)
create table if not exists public.riders (
  id text primary key default gen_random_uuid()::text,
  user_id uuid references auth.users(id) on delete set null,
  name text not null check (char_length(name) >= 2 and char_length(name) <= 100),
  phone text not null unique,
  email text not null default '',
  is_active boolean not null default true,
  added_by text default 'admin',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 3. Add rider assignment columns to public.orders
alter table public.orders
  add column if not exists rider_id uuid references auth.users(id) on delete set null,
  add column if not exists rider_name text not null default '',
  add column if not exists rider_phone text not null default '';

-- 4. Helper: check whether current signed-in user is an active rider
create or replace function public.is_rider()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.profiles
    where id = auth.uid() and role = 'rider'
  )
  or exists (
    select 1 from public.riders
    where is_active = true
      and (
        user_id = auth.uid()
        or (
          nullif(regexp_replace(coalesce(auth.jwt() ->> 'phone', ''), '\D', '', 'g'), '') is not null
          and right(regexp_replace(phone, '\D', '', 'g'), 10) =
              right(regexp_replace(coalesce(auth.jwt() ->> 'phone', ''), '\D', '', 'g'), 10)
        )
        or (
          nullif(lower(coalesce(auth.jwt() ->> 'email', '')), '') is not null
          and email <> ''
          and lower(email) = lower(coalesce(auth.jwt() ->> 'email', ''))
        )
      )
  );
$$;

-- 5. Update signup trigger so allowlisted riders automatically get role = 'rider'
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  assigned_role text := 'customer';
  derived_name text;
  derived_phone text;
  phone_tail text;
  matched_rider_id text;
begin
  derived_name := coalesce(
    nullif(new.raw_user_meta_data ->> 'name', ''),
    nullif(new.raw_user_meta_data ->> 'full_name', ''),
    'কাস্টমার'
  );

  derived_phone := coalesce(
    nullif(new.raw_user_meta_data ->> 'phone', ''),
    nullif(regexp_replace(coalesce(new.phone, ''), '\D', '', 'g'), ''),
    case
      when coalesce(new.email, '') like '%@sobjiwala.app' then replace(new.email, '@sobjiwala.app', '')
      else ''
    end
  );

  phone_tail := right(regexp_replace(derived_phone, '\D', '', 'g'), 10);

  if lower(coalesce(new.email, '')) = 'romjan147@gmail.com'
     or exists (select 1 from public.admin_emails where lower(email) = lower(coalesce(new.email, ''))) then
    assigned_role := 'admin';
  else
    select id into matched_rider_id
    from public.riders
    where is_active = true
      and (
        (phone_tail <> '' and right(regexp_replace(phone, '\D', '', 'g'), 10) = phone_tail)
        or (coalesce(new.email, '') <> '' and email <> '' and lower(email) = lower(new.email))
      )
    limit 1;

    if matched_rider_id is not null then
      assigned_role := 'rider';
      update public.riders
      set user_id = new.id, updated_at = now()
      where id = matched_rider_id;
    end if;
  end if;

  insert into public.profiles (id, name, phone, email, role)
  values (new.id, derived_name, derived_phone, coalesce(new.email, ''), assigned_role)
  on conflict (id) do update
    set role = case
      when assigned_role = 'admin' then 'admin'
      when assigned_role = 'rider' and public.profiles.role <> 'admin' then 'rider'
      else public.profiles.role
    end,
    phone = case when public.profiles.phone = '' then derived_phone else public.profiles.phone end,
    updated_at = now();

  return new;
end;
$$;

-- Also sync existing profiles whose phone/email already matches public.riders
create or replace function public.sync_rider_role(target_rider_id text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  r record;
  matched_uid uuid;
  phone_tail text;
begin
  if not public.is_admin() then
    raise exception 'Permission denied: only admin can sync rider role';
  end if;

  select * into r from public.riders where id = target_rider_id;
  if not found then return; end if;

  phone_tail := right(regexp_replace(r.phone, '\D', '', 'g'), 10);

  select id into matched_uid
  from public.profiles
  where role <> 'admin'
    and (
      (phone_tail <> '' and right(regexp_replace(phone, '\D', '', 'g'), 10) = phone_tail)
      or (r.email <> '' and lower(email) = lower(r.email))
    )
  limit 1;

  if matched_uid is not null then
    update public.riders set user_id = matched_uid, updated_at = now() where id = r.id;
    update public.profiles
      set role = case when r.is_active then 'rider' else 'customer' end,
          updated_at = now()
      where id = matched_uid and role <> 'admin';
  end if;
end;
$$;

-- 6. Protect order updates: Admin (all), Rider (only assigned status advance), Customer (only cancel pending)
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
  new.total := old.total;
  new.address_text := old.address_text;
  new.lat := old.lat;
  new.lng := old.lng;
  new.note := old.note;
  new.payment_method := old.payment_method;
  new.rider_id := old.rider_id;
  new.rider_name := old.rider_name;
  new.rider_phone := old.rider_phone;
  new.cancelled_by := 'customer';
  new.cancelled_at := now();
  new.updated_at := now();
  return new;
end;
$$;

-- 7. Enable RLS on public.riders & update public.orders policies
alter table public.riders enable row level security;

drop policy if exists "riders_select_admin_or_self" on public.riders;
create policy "riders_select_admin_or_self" on public.riders
  for select to authenticated
  using (
    public.is_admin()
    or user_id = auth.uid()
    or (
      nullif(regexp_replace(coalesce(auth.jwt() ->> 'phone', ''), '\D', '', 'g'), '') is not null
      and right(regexp_replace(phone, '\D', '', 'g'), 10) =
          right(regexp_replace(coalesce(auth.jwt() ->> 'phone', ''), '\D', '', 'g'), 10)
    )
    or (
      nullif(lower(coalesce(auth.jwt() ->> 'email', '')), '') is not null
      and email <> ''
      and lower(email) = lower(coalesce(auth.jwt() ->> 'email', ''))
    )
  );

drop policy if exists "riders_write_admin" on public.riders;
create policy "riders_write_admin" on public.riders
  for all to authenticated
  using (public.is_admin())
  with check (public.is_admin());

-- Update orders SELECT policy so assigned riders can read their orders
drop policy if exists "orders_select_own_or_admin" on public.orders;
create policy "orders_select_own_or_admin" on public.orders
  for select to authenticated
  using (user_id = auth.uid() or rider_id = auth.uid() or public.is_admin());

-- Update orders UPDATE policy so assigned riders can update delivery status
drop policy if exists "orders_update_admin_or_cancel_pending" on public.orders;
create policy "orders_update_admin_or_cancel_pending" on public.orders
  for update to authenticated
  using (
    public.is_admin()
    or (user_id = auth.uid() and status = 'pending')
    or (rider_id = auth.uid() and status in ('accepted', 'on_the_way'))
  )
  with check (
    public.is_admin()
    or (user_id = auth.uid() and status = 'cancelled')
    or (rider_id = auth.uid() and status in ('on_the_way', 'delivered'))
  );

-- 8. Explicit grants
grant usage on schema public to anon, authenticated, service_role;
grant select, insert, update, delete on table public.riders to authenticated, service_role;
grant execute on function public.is_rider() to authenticated, anon, service_role;
grant execute on function public.sync_rider_role(text) to authenticated, service_role;

-- 9. Enable Realtime on public.riders
do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and tablename = 'riders'
  ) then
    alter publication supabase_realtime add table public.riders;
  end if;
end $$;
