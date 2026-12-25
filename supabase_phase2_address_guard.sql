-- Safe, additive migration to prevent duplicate saved addresses per user.
-- Does NOT delete any existing addresses or tables.
-- Run once in Supabase SQL Editor if you also want database-level uniqueness.

alter table public.addresses
  add column if not exists normalized_address text;

update public.addresses
set normalized_address = lower(regexp_replace(trim(coalesce(address_text, '')), '\s+', ' ', 'g'))
where normalized_address is null or normalized_address = '';

create or replace function public.sync_normalized_address()
returns trigger
language plpgsql
as $$
begin
  new.address_text := trim(regexp_replace(coalesce(new.address_text, ''), '\s+', ' ', 'g'));
  new.normalized_address := lower(new.address_text);
  return new;
end;
$$;

drop trigger if exists trg_sync_normalized_address on public.addresses;
create trigger trg_sync_normalized_address
  before insert or update on public.addresses
  for each row execute procedure public.sync_normalized_address();

-- Partial unique index: safely deduplicates future inserts without breaking historical rows.
-- If your table currently has exact duplicates, keep the newest/oldest one first before creating this unique index:
-- with ranked as (
--   select id, row_number() over (partition by user_id, normalized_address order by created_at asc nulls last, id asc) as rn
--   from public.addresses
-- )
-- delete from public.addresses where id in (select id from ranked where rn > 1);
create unique index if not exists idx_addresses_user_normalized_unique
  on public.addresses (user_id, normalized_address)
  where normalized_address is not null and normalized_address <> '';
