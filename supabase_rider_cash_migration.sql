-- ============================================================================
-- সবজিওয়ালা (Sobjiwala) — Rider Cash Handover & Settlement Migration SQL
-- Supabase Dashboard -> SQL Editor -> New Query -> এই পুরো কোডটি পেস্ট করে Run করুন
-- (Additive & idempotent — আপনার আগের কোনো ডাটা মুছবে না!)
-- ============================================================================

create table if not exists public.rider_cash_handovers (
  id text primary key default gen_random_uuid()::text,
  rider_id uuid not null references auth.users(id) on delete cascade,
  rider_name text not null default '',
  rider_phone text not null default '',
  amount numeric not null check (amount > 0),
  note text not null default '' check (char_length(note) <= 300),
  status text not null default 'pending' check (status in ('pending', 'accepted', 'rejected')),
  admin_note text not null default '' check (char_length(admin_note) <= 300),
  accepted_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  resolved_at timestamptz,
  updated_at timestamptz not null default now()
);

create index if not exists idx_rider_cash_handovers_rider_created
  on public.rider_cash_handovers (rider_id, created_at desc);

create index if not exists idx_rider_cash_handovers_status_created
  on public.rider_cash_handovers (status, created_at desc);

create or replace function public.protect_rider_cash_handover_updates()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_admin() then
    raise exception 'Permission denied: only admin can accept or reject cash handovers';
  end if;
  if new.id is distinct from old.id
     or new.rider_id is distinct from old.rider_id
     or new.amount is distinct from old.amount then
    raise exception 'Permission denied: handover identity or amount cannot be altered';
  end if;
  if new.status in ('accepted', 'rejected') and old.status = 'pending' then
    new.accepted_by := coalesce(new.accepted_by, auth.uid());
    new.resolved_at := coalesce(new.resolved_at, now());
  end if;
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists trg_protect_rider_cash_handover_updates on public.rider_cash_handovers;
create trigger trg_protect_rider_cash_handover_updates
  before update on public.rider_cash_handovers
  for each row execute procedure public.protect_rider_cash_handover_updates();

alter table public.rider_cash_handovers enable row level security;

drop policy if exists "cash_handovers_select_own_or_admin" on public.rider_cash_handovers;
create policy "cash_handovers_select_own_or_admin" on public.rider_cash_handovers
  for select to authenticated
  using (rider_id = auth.uid() or public.is_admin());

drop policy if exists "cash_handovers_insert_rider_or_admin" on public.rider_cash_handovers;
create policy "cash_handovers_insert_rider_or_admin" on public.rider_cash_handovers
  for insert to authenticated
  with check (
    (rider_id = auth.uid() and status = 'pending' and admin_note = '')
    or public.is_admin()
  );

drop policy if exists "cash_handovers_update_admin" on public.rider_cash_handovers;
create policy "cash_handovers_update_admin" on public.rider_cash_handovers
  for update to authenticated
  using (public.is_admin())
  with check (public.is_admin());

drop policy if exists "cash_handovers_delete_admin" on public.rider_cash_handovers;
create policy "cash_handovers_delete_admin" on public.rider_cash_handovers
  for delete to authenticated
  using (public.is_admin());

grant usage on schema public to anon, authenticated, service_role;
grant select, insert, update, delete on table public.rider_cash_handovers to authenticated, service_role;
grant execute on function public.is_admin() to authenticated, anon, service_role;

do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'rider_cash_handovers'
  ) then
    alter publication supabase_realtime add table public.rider_cash_handovers;
  end if;
end $$;
