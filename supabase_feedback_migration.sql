-- ============================================================================
-- সবজিওয়ালা (Sobjiwala) — Customer Reviews & Complaints Migration SQL
-- Supabase Dashboard → SQL Editor → New Query → এই পুরো কোডটি পেস্ট করে Run করুন
-- (আপনার আগের কোনো সবজি, কাস্টমার, রাইডার বা অর্ডারের ডাটা মুছবে না!)
-- ============================================================================

-- 1. Create public.feedback table (stores both reviews and complaints)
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

-- Helpful index for fast admin/customer queries
create index if not exists idx_feedback_user_created on public.feedback (user_id, created_at desc);
create index if not exists idx_feedback_type_status on public.feedback (type, status, created_at desc);

-- 2. Trigger to protect immutable fields & keep updated_at fresh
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

-- 3. Enable Row Level Security (RLS)
alter table public.feedback enable row level security;

-- Owner or Admin can read (protects customer phone, email & complaint text from other users)
drop policy if exists "feedback_select_own_or_admin" on public.feedback;
create policy "feedback_select_own_or_admin" on public.feedback
  for select to authenticated
  using (user_id = auth.uid() or public.is_admin());

-- Signed-in customers can submit only their own open feedback
drop policy if exists "feedback_insert_own" on public.feedback;
create policy "feedback_insert_own" on public.feedback
  for insert to authenticated
  with check (
    user_id = auth.uid()
    and status = 'open'
    and admin_reply = ''
  );

-- Only Admin can reply, change status, or delete
drop policy if exists "feedback_update_admin" on public.feedback;
create policy "feedback_update_admin" on public.feedback
  for update to authenticated
  using (public.is_admin())
  with check (public.is_admin());

drop policy if exists "feedback_delete_admin" on public.feedback;
create policy "feedback_delete_admin" on public.feedback
  for delete to authenticated
  using (public.is_admin());

-- 4. Explicit grants (RLS strictly enforces row access)
grant usage on schema public to anon, authenticated, service_role;
grant select, insert, update, delete on table public.feedback to authenticated, service_role;
grant usage, select on all sequences in schema public to authenticated, service_role;
grant execute on function public.is_admin() to authenticated, anon, service_role;

-- 5. Enable Supabase Realtime for live admin & customer updates
do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and tablename = 'feedback'
  ) then
    alter publication supabase_realtime add table public.feedback;
  end if;
end $$;
