-- ============================================================================
-- সবজিওয়ালা (Sobjiwala) — Accounts & Audit Migration
-- Supabase Dashboard → SQL Editor → New Query → এই পুরো কোডটি পেস্ট করে Run করুন
-- নিরাপদ: কোনো বিদ্যমান টেবিল বা ডেটা মুছবে না (idempotent)
-- ============================================================================

create extension if not exists "pgcrypto";

-- 1. user_roles টেবিল (strict admin gate for Accounts & Audit)
create table if not exists public.user_roles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  role text not null default 'customer' check (role in ('admin', 'rider', 'customer')),
  created_at timestamptz not null default now()
);

alter table public.user_roles enable row level security;

drop policy if exists "user_roles_select_own" on public.user_roles;
create policy "user_roles_select_own"
  on public.user_roles for select
  to authenticated
  using (user_id = auth.uid());

-- বিদ্যমান অ্যাডমিন ইউজারদের (romjan147@gmail.com এবং profiles/admin_emails) স্বয়ংক্রিয়ভাবে role = 'admin' দিন
insert into public.user_roles (user_id, role)
select u.id, 'admin'
from auth.users u
where lower(coalesce(u.email, '')) = 'romjan147@gmail.com'
   or exists (
     select 1 from public.admin_emails ae
     where lower(ae.email) = lower(coalesce(u.email, ''))
   )
   or exists (
     select 1 from public.profiles p
     where p.id = u.id and p.role = 'admin'
   )
on conflict (user_id) do update
  set role = 'admin';

-- Helper function checking user_roles strictly for 'admin'
create or replace function public.is_audit_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.user_roles
    where user_id = auth.uid() and role = 'admin'
  );
$$;

-- 2. purchase_batches টেবিল (ক্রয় ও স্টক লট)
create table if not exists public.purchase_batches (
  id text primary key default gen_random_uuid()::text,
  product_id text not null references public.products(id) on delete restrict,
  supplier_name text not null check (char_length(supplier_name) >= 1 and char_length(supplier_name) <= 120),
  purchased_qty numeric not null check (purchased_qty > 0),
  remaining_qty numeric not null check (remaining_qty >= 0),
  spoiled_qty numeric not null default 0 check (spoiled_qty >= 0),
  unit_buy_price numeric not null check (unit_buy_price > 0),
  logistics_cost numeric not null default 0 check (logistics_cost >= 0),
  purchased_at timestamptz not null default now()
);

create index if not exists idx_purchase_batches_date on public.purchase_batches (purchased_at desc);
create index if not exists idx_purchase_batches_product on public.purchase_batches (product_id);

-- 3. order_items_audit টেবিল (প্রতিটি অর্ডারের আইটেমভিত্তিক ক্রয়-বিক্রয় ও লাভ)
create table if not exists public.order_items_audit (
  id text primary key default gen_random_uuid()::text,
  order_id text not null references public.orders(id) on delete restrict,
  product_id text not null references public.products(id) on delete restrict,
  batch_id text references public.purchase_batches(id) on delete restrict,
  sold_qty numeric not null check (sold_qty > 0),
  unit_sell_price numeric not null check (unit_sell_price >= 0),
  unit_cost_price numeric not null check (unit_cost_price >= 0),
  line_profit numeric not null generated always as ((unit_sell_price - unit_cost_price) * sold_qty) stored
);

create index if not exists idx_order_items_audit_order on public.order_items_audit (order_id);
create index if not exists idx_order_items_audit_product on public.order_items_audit (product_id);

-- 4. expenses_ledger টেবিল (অপরিবর্তনীয় খরচ ও সমন্বয় লেজার — ডিলিট নিষিদ্ধ)
create table if not exists public.expenses_ledger (
  id text primary key default gen_random_uuid()::text,
  category text not null check (category in ('spoilage', 'packaging', 'rider', 'rent', 'utilities', 'other')),
  amount numeric not null check (amount <> 0),
  note text not null default '' check (char_length(note) <= 400),
  spent_at timestamptz not null default now()
);

create index if not exists idx_expenses_ledger_date on public.expenses_ledger (spent_at desc);
create index if not exists idx_expenses_ledger_category on public.expenses_ledger (category);

-- 5. daily_audit_summary ভিউ (দৈনিক বিক্রি, COGS ও Gross Profit)
-- ডাবল-কাউন্ট এড়াতে order_items_audit আগে order_id অনুযায়ী aggregate করা হয়েছে
create or replace view public.daily_audit_summary
with (security_invoker = true) as
with item_totals as (
  select
    order_id,
    sum(sold_qty * unit_cost_price)::numeric as order_cogs,
    sum(line_profit)::numeric as order_profit
  from public.order_items_audit
  group by order_id
)
select
  coalesce(o.delivered_at, o.created_at)::date as audit_date,
  count(o.id)::integer as total_orders,
  coalesce(sum(o.total), 0)::numeric as gross_sales,
  coalesce(sum(it.order_cogs), 0)::numeric as cogs,
  coalesce(sum(it.order_profit), 0)::numeric as gross_profit
from public.orders o
left join item_totals it on it.order_id = o.id
where o.status = 'delivered'
group by coalesce(o.delivered_at, o.created_at)::date
order by audit_date asc;

-- 6. RLS চালু ও কঠোর অডিট নীতিমালা (NO DELETE নীতি)
alter table public.purchase_batches enable row level security;
alter table public.order_items_audit enable row level security;
alter table public.expenses_ledger enable row level security;

-- purchase_batches: শুধু admin select/insert/update (কোনো delete নেই)
drop policy if exists "audit_purchase_batches_select" on public.purchase_batches;
create policy "audit_purchase_batches_select"
  on public.purchase_batches for select
  to authenticated
  using (public.is_audit_admin());

drop policy if exists "audit_purchase_batches_insert" on public.purchase_batches;
create policy "audit_purchase_batches_insert"
  on public.purchase_batches for insert
  to authenticated
  with check (public.is_audit_admin());

drop policy if exists "audit_purchase_batches_update" on public.purchase_batches;
create policy "audit_purchase_batches_update"
  on public.purchase_batches for update
  to authenticated
  using (public.is_audit_admin())
  with check (public.is_audit_admin());

-- order_items_audit: শুধু admin select/insert (কোনো update/delete নেই)
drop policy if exists "audit_order_items_select" on public.order_items_audit;
create policy "audit_order_items_select"
  on public.order_items_audit for select
  to authenticated
  using (public.is_audit_admin());

drop policy if exists "audit_order_items_insert" on public.order_items_audit;
create policy "audit_order_items_insert"
  on public.order_items_audit for insert
  to authenticated
  with check (public.is_audit_admin());

-- expenses_ledger: শুধু admin select/insert (অপরিবর্তনীয় — কোনো update/delete নেই)
drop policy if exists "audit_expenses_select" on public.expenses_ledger;
create policy "audit_expenses_select"
  on public.expenses_ledger for select
  to authenticated
  using (public.is_audit_admin());

drop policy if exists "audit_expenses_insert" on public.expenses_ledger;
create policy "audit_expenses_insert"
  on public.expenses_ledger for insert
  to authenticated
  with check (public.is_audit_admin());

-- 7. Permissions (GRANT) — ডিলিট অনুমতি সম্পূর্ণ প্রত্যাহার
grant usage on schema public to authenticated;
grant select on table public.user_roles to authenticated;
grant select, insert, update on table public.purchase_batches to authenticated;
grant select, insert on table public.order_items_audit to authenticated;
grant select, insert on table public.expenses_ledger to authenticated;
grant select on public.daily_audit_summary to authenticated;
grant execute on function public.is_audit_admin() to authenticated;

revoke delete on table
  public.purchase_batches,
  public.order_items_audit,
  public.expenses_ledger
from anon, authenticated;

revoke update on table
  public.order_items_audit,
  public.expenses_ledger
from anon, authenticated;

revoke all on table
  public.user_roles,
  public.purchase_batches,
  public.order_items_audit,
  public.expenses_ledger,
  public.daily_audit_summary
from anon;
