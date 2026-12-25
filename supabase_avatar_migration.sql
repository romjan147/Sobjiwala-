-- Run this once in your Supabase Dashboard -> SQL Editor
-- Enables cross-device cloud sync for Customer & Rider profile photos.

alter table public.profiles
  add column if not exists avatar_url text not null default '';
