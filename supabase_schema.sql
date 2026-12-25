-- ============================================================================
-- সবজিওয়ালা (Sobjiwala) — Supabase PostgreSQL Schema, RLS Policies & Realtime
-- Supabase Dashboard → SQL Editor → New Query → এই পুরো কোডটি পেস্ট করে Run করুন
-- ============================================================================

-- 1. Extensions
create extension if not exists "pgcrypto";

-- 2. Tables
create table if not exists public.admin_emails (
  email text primary key,
  name text not null,
  phone text default '',
  added_by text default 'setup',
  created_at timestamptz not null default now()
);

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  name text not null default 'কাস্টমার',
  phone text not null default '',
  email text not null default '',
  role text not null default 'customer' check (role in ('customer', 'admin')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.addresses (
  id text primary key default gen_random_uuid()::text,
  user_id uuid not null references auth.users(id) on delete cascade,
  label text not null default 'বাসা',
  address_text text not null check (char_length(address_text) >= 3 and char_length(address_text) <= 400),
  lat double precision not null check (lat >= -90 and lat <= 90),
  lng double precision not null check (lng >= -180 and lng <= 180),
  is_default boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.products (
  id text primary key,
  name text not null check (char_length(name) >= 1 and char_length(name) <= 80),
  image_url text not null default '',
  icon_key text not null default 'potato',
  category text not null check (category in ('leafy', 'fruit', 'root', 'spice')),
  unit text not null check (unit in ('kg', 'piece', 'bundle', 'hali', 'dozen')),
  price numeric not null check (price >= 0 and price <= 100000),
  yesterday_price numeric not null check (yesterday_price >= 0 and yesterday_price <= 100000),
  min_order numeric not null default 0.25 check (min_order > 0 and min_order <= 1000),
  stock_qty numeric not null default -1 check (stock_qty >= -1 and stock_qty <= 100000),
  is_available boolean not null default true,
  is_hidden boolean not null default false,
  sort_order integer not null default 0,
  updated_at timestamptz not null default now()
);

create table if not exists public.price_history (
  id text primary key,
  product_id text not null references public.products(id) on delete cascade,
  product_name text not null,
  price numeric not null check (price >= 0 and price <= 100000),
  date_key text not null check (date_key ~ '^\d{4}-\d{2}-\d{2}$'),
  recorded_at timestamptz not null default now()
);

create table if not exists public.orders (
  id text primary key default gen_random_uuid()::text,
  order_number text not null,
  user_id uuid not null references auth.users(id) on delete cascade,
  customer_name text not null,
  customer_phone text not null,
  items jsonb not null check (jsonb_typeof(items) = 'array' and jsonb_array_length(items) >= 1 and jsonb_array_length(items) <= 50),
  subtotal numeric not null check (subtotal >= 0),
  delivery_type text not null check (delivery_type in ('free', 'paid')),
  delivery_slot text not null default '',
  delivery_charge numeric not null default 0 check (delivery_charge >= 0),
  total numeric not null check (total >= 0),
  address_text text not null check (char_length(address_text) >= 3 and char_length(address_text) <= 400),
  lat double precision not null check (lat >= -90 and lat <= 90),
  lng double precision not null check (lng >= -180 and lng <= 180),
  note text not null default '',
  payment_method text not null default 'cod' check (payment_method in ('cod', 'bkash', 'nagad')),
  status text not null default 'pending' check (status in ('pending', 'accepted', 'on_the_way', 'delivered', 'rejected', 'cancelled')),
  cancel_reason text not null default '',
  cancelled_by text,
  accepted_at timestamptz,
  dispatched_at timestamptz,
  delivered_at timestamptz,
  cancelled_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.settings (
  id text primary key default 'shop',
  is_open boolean not null default true,
  shop_name text not null default 'সবজিওয়ালা',
  phone text not null default '01711000000',
  whatsapp text not null default '8801711000000',
  paid_delivery_charge numeric not null default 30,
  free_delivery_min_order numeric not null default 300,
  delivery_slots jsonb not null default '["সকাল ৮:০০ – ১০:০০","সকাল ১০:০০ – ১২:০০","দুপুর ১২:০০ – ২:০০","বিকাল ৪:০০ – ৬:০০","সন্ধ্যা ৬:০০ – ৮:০০"]'::jsonb,
  price_step numeric not null default 5,
  reminder_minutes numeric not null default 10,
  last_price_update_at timestamptz default now(),
  updated_at timestamptz not null default now()
);

-- Seed bootstrapped admin email
insert into public.admin_emails (email, name, added_by)
values ('romjan147@gmail.com', 'মূল অ্যাডমিন', 'bootstrap')
on conflict (email) do nothing;

-- Seed default shop settings
insert into public.settings (id)
values ('shop')
on conflict (id) do nothing;

-- 3. Security Helper Functions (SECURITY DEFINER to avoid RLS recursion)
create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.profiles
    where id = auth.uid() and role = 'admin'
  )
  or lower(coalesce(auth.jwt() ->> 'email', '')) = 'romjan147@gmail.com'
  or exists (
    select 1 from public.admin_emails
    where lower(email) = lower(coalesce(auth.jwt() ->> 'email', ''))
  );
$$;

-- 4. Automatic profile creation trigger on Auth signup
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
begin
  if lower(coalesce(new.email, '')) = 'romjan147@gmail.com'
     or exists (select 1 from public.admin_emails where lower(email) = lower(coalesce(new.email, ''))) then
    assigned_role := 'admin';
  end if;

  derived_name := coalesce(
    nullif(new.raw_user_meta_data ->> 'name', ''),
    nullif(new.raw_user_meta_data ->> 'full_name', ''),
    'কাস্টমার'
  );

  derived_phone := coalesce(
    nullif(new.raw_user_meta_data ->> 'phone', ''),
    case
      when coalesce(new.email, '') like '%@sobjiwala.app' then replace(new.email, '@sobjiwala.app', '')
      else ''
    end
  );

  insert into public.profiles (id, name, phone, email, role)
  values (new.id, derived_name, derived_phone, coalesce(new.email, ''), assigned_role)
  on conflict (id) do update
    set role = case when assigned_role = 'admin' then 'admin' else public.profiles.role end,
        updated_at = now();

  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute procedure public.handle_new_user();

-- 5. Anti-Privilege-Escalation trigger on profiles
create or replace function public.protect_profile_role()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.role is distinct from old.role and not public.is_admin() then
    raise exception 'Permission denied: only admin can change role';
  end if;
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists trg_protect_profile_role on public.profiles;
create trigger trg_protect_profile_role
  before update on public.profiles
  for each row execute procedure public.protect_profile_role();

-- 6. STRICT "No Cancel After Accept" trigger on orders
create or replace function public.protect_order_updates()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  -- Immutable identity fields
  if new.user_id is distinct from old.user_id or new.id is distinct from old.id then
    raise exception 'Permission denied: order owner cannot be changed';
  end if;

  if not public.is_admin() then
    -- Customer can ONLY cancel while status is strictly 'pending'
    if old.status <> 'pending' then
      raise exception 'অর্ডার গৃহীত হয়েছে, এখন বাতিল বা পরিবর্তন করা যাবে না।';
    end if;

    if new.status <> 'cancelled' then
      raise exception 'Permission denied: customers can only cancel pending orders';
    end if;

    -- Prevent customer from tampering with price/items/address during cancel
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
    new.cancelled_by := 'customer';
    new.cancelled_at := now();
  end if;

  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists trg_protect_order_updates on public.orders;
create trigger trg_protect_order_updates
  before update on public.orders
  for each row execute procedure public.protect_order_updates();

-- 7. Enable Row Level Security (RLS) on ALL tables
alter table public.admin_emails enable row level security;
alter table public.profiles enable row level security;
alter table public.addresses enable row level security;
alter table public.products enable row level security;
alter table public.price_history enable row level security;
alter table public.orders enable row level security;
alter table public.settings enable row level security;

-- admin_emails policies
drop policy if exists "admin_emails_select" on public.admin_emails;
create policy "admin_emails_select" on public.admin_emails
  for select to authenticated
  using (public.is_admin() or lower(email) = lower(coalesce(auth.jwt() ->> 'email', '')));

drop policy if exists "admin_emails_write" on public.admin_emails;
create policy "admin_emails_write" on public.admin_emails
  for all to authenticated
  using (public.is_admin())
  with check (public.is_admin());

-- profiles policies
drop policy if exists "profiles_select" on public.profiles;
create policy "profiles_select" on public.profiles
  for select to authenticated
  using (id = auth.uid() or public.is_admin());

drop policy if exists "profiles_insert_own" on public.profiles;
create policy "profiles_insert_own" on public.profiles
  for insert to authenticated
  with check (id = auth.uid() and (role = 'customer' or public.is_admin()));

drop policy if exists "profiles_update_own_or_admin" on public.profiles;
create policy "profiles_update_own_or_admin" on public.profiles
  for update to authenticated
  using (id = auth.uid() or public.is_admin())
  with check (id = auth.uid() or public.is_admin());

-- addresses policies (PII strictly owner or admin)
drop policy if exists "addresses_owner_or_admin" on public.addresses;
create policy "addresses_owner_or_admin" on public.addresses
  for all to authenticated
  using (user_id = auth.uid() or public.is_admin())
  with check (user_id = auth.uid() or public.is_admin());

-- products policies (signed-in read, admin only write)
drop policy if exists "products_select_all" on public.products;
create policy "products_select_all" on public.products
  for select to authenticated
  using (true);

drop policy if exists "products_admin_write" on public.products;
create policy "products_admin_write" on public.products
  for all to authenticated
  using (public.is_admin())
  with check (public.is_admin());

-- price_history policies (signed-in read, admin only write)
drop policy if exists "price_history_select_all" on public.price_history;
create policy "price_history_select_all" on public.price_history
  for select to authenticated
  using (true);

drop policy if exists "price_history_admin_write" on public.price_history;
create policy "price_history_admin_write" on public.price_history
  for all to authenticated
  using (public.is_admin())
  with check (public.is_admin());

-- orders policies (owner or admin read; customer insert pending only; customer cancel pending only)
drop policy if exists "orders_select_own_or_admin" on public.orders;
create policy "orders_select_own_or_admin" on public.orders
  for select to authenticated
  using (user_id = auth.uid() or public.is_admin());

drop policy if exists "orders_insert_own_pending" on public.orders;
create policy "orders_insert_own_pending" on public.orders
  for insert to authenticated
  with check (user_id = auth.uid() and status = 'pending' and cancel_reason = '');

drop policy if exists "orders_update_admin_or_cancel_pending" on public.orders;
create policy "orders_update_admin_or_cancel_pending" on public.orders
  for update to authenticated
  using (public.is_admin() or (user_id = auth.uid() and status = 'pending'))
  with check (public.is_admin() or (user_id = auth.uid() and status = 'cancelled'));

drop policy if exists "orders_delete_admin" on public.orders;
create policy "orders_delete_admin" on public.orders
  for delete to authenticated
  using (public.is_admin());

-- settings policies (signed-in read, admin only write)
drop policy if exists "settings_select_all" on public.settings;
create policy "settings_select_all" on public.settings
  for select to authenticated
  using (true);

drop policy if exists "settings_admin_write" on public.settings;
create policy "settings_admin_write" on public.settings
  for all to authenticated
  using (public.is_admin())
  with check (public.is_admin());

-- Explicit table & function grants (RLS policies above strictly control row access)
grant usage on schema public to anon, authenticated, service_role;

grant select, insert, update, delete on table
  public.admin_emails,
  public.profiles,
  public.addresses,
  public.products,
  public.price_history,
  public.orders,
  public.settings
to authenticated, service_role;

grant usage, select on all sequences in schema public to authenticated, service_role;
grant execute on function public.is_admin() to authenticated, anon, service_role;

-- 8. Enable Supabase Realtime for live prices, orders, and shop switch
do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and tablename = 'products'
  ) then
    alter publication supabase_realtime add table public.products;
  end if;

  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and tablename = 'orders'
  ) then
    alter publication supabase_realtime add table public.orders;
  end if;

  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and tablename = 'settings'
  ) then
    alter publication supabase_realtime add table public.settings;
  end if;
end $$;

-- 8b. Customer Reviews & Complaints Table + RLS + Realtime
create table if not exists public.feedback (
  id text primary key default gen_random_uuid()::text,
  type text not null check (type in ('review', 'complaint')),
  user_id uuid not null references auth.users(id) on delete cascade,
  customer_name text not null check (char_length(customer_name) >= 1 and char_length(customer_name) <= 100),
  customer_phone text not null default '',
  customer_email text not null default '',
  order_id text not null default '',
  order_number text not null default '',
  rating integer check (
    (type = 'review' and rating is not null and rating >= 1 and rating <= 5)
    or (type = 'complaint' and rating is null)
  ),
  subject text not null default '' check (char_length(subject) <= 120),
  message text not null check (char_length(message) >= 3 and char_length(message) <= 1000),
  status text not null default 'open' check (status in ('open', 'reviewed', 'resolved')),
  admin_reply text not null default '' check (char_length(admin_reply) <= 1000),
  replied_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_feedback_user_created on public.feedback (user_id, created_at desc);
create index if not exists idx_feedback_type_status on public.feedback (type, status, created_at desc);

create or replace function public.protect_feedback_updates()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_admin() then
    raise exception 'Permission denied: only admin can update feedback';
  end if;

  if new.id is distinct from old.id
     or new.user_id is distinct from old.user_id
     or new.type is distinct from old.type then
    raise exception 'Permission denied: feedback identity cannot be changed';
  end if;

  if new.admin_reply is distinct from old.admin_reply and new.admin_reply <> '' then
    new.replied_at := coalesce(new.replied_at, now());
  end if;

  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists trg_protect_feedback_updates on public.feedback;
create trigger trg_protect_feedback_updates
  before update on public.feedback
  for each row execute procedure public.protect_feedback_updates();

alter table public.feedback enable row level security;

drop policy if exists "feedback_select_own_or_admin" on public.feedback;
create policy "feedback_select_own_or_admin" on public.feedback
  for select to authenticated
  using (user_id = auth.uid() or public.is_admin());

drop policy if exists "feedback_insert_own" on public.feedback;
create policy "feedback_insert_own" on public.feedback
  for insert to authenticated
  with check (user_id = auth.uid() and status = 'open' and admin_reply = '');

drop policy if exists "feedback_update_admin" on public.feedback;
create policy "feedback_update_admin" on public.feedback
  for update to authenticated
  using (public.is_admin())
  with check (public.is_admin());

drop policy if exists "feedback_delete_admin" on public.feedback;
create policy "feedback_delete_admin" on public.feedback
  for delete to authenticated
  using (public.is_admin());

grant select, insert, update, delete on table public.feedback to authenticated, service_role;

do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and tablename = 'feedback'
  ) then
    alter publication supabase_realtime add table public.feedback;
  end if;
end $$;

-- 9. Optional: Seed 20 realistic Bangladeshi vegetables right away
insert into public.products (id, name, image_url, icon_key, category, unit, price, yesterday_price, min_order, stock_qty, is_available, is_hidden, sort_order)
values
  ('potato', 'আলু', '/src/assets/images/veg_potato_1797871710758.jpg', 'potato', 'root', 'kg', 45, 40, 0.25, 50, true, false, 1),
  ('onion', 'পেঁয়াজ', '/src/assets/images/veg_onion_1797871711331.jpg', 'onion', 'spice', 'kg', 90, 95, 0.25, 40, true, false, 2),
  ('tomato', 'টমেটো', '/src/assets/images/veg_tomato_1797871711971.jpg', 'tomato', 'fruit', 'kg', 80, 80, 0.25, 30, true, false, 3),
  ('brinjal', 'বেগুন', '/src/assets/images/veg_brinjal_1797871711796.jpg', 'brinjal', 'fruit', 'kg', 65, 60, 0.25, 25, true, false, 4),
  ('spinach', 'পালং শাক', '/src/assets/images/veg_spinach_1797871712738.jpg', 'spinach', 'leafy', 'bundle', 25, 25, 1, 35, true, false, 5),
  ('garlic', 'রসুন', '', 'garlic', 'spice', 'kg', 220, 210, 0.25, 20, true, false, 6),
  ('ginger', 'আদা', '', 'ginger', 'spice', 'kg', 200, 200, 0.25, 18, true, false, 7),
  ('okra', 'ঢেঁড়স', '', 'okra', 'fruit', 'kg', 60, 65, 0.25, 22, true, false, 8),
  ('potol', 'পটল', '', 'potol', 'fruit', 'kg', 55, 55, 0.25, 25, true, false, 9),
  ('kochu', 'কচুর মুখী', '', 'kochu', 'root', 'kg', 70, 75, 0.25, 20, true, false, 10),
  ('lau', 'লাউ', '', 'lau', 'fruit', 'piece', 55, 50, 1, 15, true, false, 11),
  ('kumra', 'কুমড়া', '', 'kumra', 'fruit', 'kg', 40, 40, 0.5, 30, true, false, 12),
  ('red_spinach', 'লাল শাক', '', 'red_spinach', 'leafy', 'bundle', 20, 20, 1, 40, true, false, 13),
  ('green_chili', 'কাঁচা মরিচ', '', 'green_chili', 'spice', 'kg', 160, 180, 0.25, 15, true, false, 14),
  ('lemon', 'লেবু', '', 'lemon', 'spice', 'hali', 40, 40, 1, 25, true, false, 15),
  ('coriander', 'ধনেপাতা', '', 'coriander', 'leafy', 'bundle', 15, 15, 1, 40, true, false, 16),
  ('carrot', 'গাজর', '', 'carrot', 'root', 'kg', 85, 80, 0.25, 20, true, false, 17),
  ('cauliflower', 'ফুলকপি', '', 'cauliflower', 'fruit', 'piece', 50, 55, 1, 18, true, false, 18),
  ('cabbage', 'বাঁধাকপি', '', 'cabbage', 'leafy', 'piece', 40, 40, 1, 18, true, false, 19),
  ('cucumber', 'শসা', '', 'cucumber', 'fruit', 'kg', 50, 45, 0.25, 25, true, false, 20)
on conflict (id) do nothing;
