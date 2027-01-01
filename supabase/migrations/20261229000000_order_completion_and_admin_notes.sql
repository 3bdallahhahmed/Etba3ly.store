-- Add completion timestamp to orders and isolated admin-only notes/photo metadata table + private storage bucket
-- Safe and idempotent across staging and production Supabase databases.

alter table public.orders
  add column if not exists completed_at timestamptz;

create index if not exists idx_orders_completed_at
  on public.orders (completed_at desc)
  where completed_at is not null;

create table if not exists public.order_admin_notes (
  order_id text primary key,
  note_text text not null default '',
  photos jsonb not null default '[]'::jsonb,
  updated_by uuid default auth.uid(),
  created_at timestamptz not null default timezone('utc'::text, now()),
  updated_at timestamptz not null default timezone('utc'::text, now())
);

revoke all on table public.order_admin_notes from anon;
grant select, insert, update, delete on table public.order_admin_notes to authenticated;

alter table public.order_admin_notes enable row level security;

drop policy if exists "Admins can select order_admin_notes" on public.order_admin_notes;
drop policy if exists "Admins can insert order_admin_notes" on public.order_admin_notes;
drop policy if exists "Admins can update order_admin_notes" on public.order_admin_notes;
drop policy if exists "Admins can delete order_admin_notes" on public.order_admin_notes;

create policy "Admins can select order_admin_notes"
  on public.order_admin_notes for select
  to authenticated
  using ((select auth.uid()) is not null);

create policy "Admins can insert order_admin_notes"
  on public.order_admin_notes for insert
  to authenticated
  with check ((select auth.uid()) is not null);

create policy "Admins can update order_admin_notes"
  on public.order_admin_notes for update
  to authenticated
  using ((select auth.uid()) is not null)
  with check ((select auth.uid()) is not null);

create policy "Admins can delete order_admin_notes"
  on public.order_admin_notes for delete
  to authenticated
  using ((select auth.uid()) is not null);

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'order-notes',
  'order-notes',
  false,
  10485760,
  array['image/webp', 'image/jpeg', 'image/png', 'image/gif']
)
on conflict (id) do update set
  public = false,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "Admins can read order-notes media" on storage.objects;
drop policy if exists "Admins can upload order-notes media" on storage.objects;
drop policy if exists "Admins can update order-notes media" on storage.objects;
drop policy if exists "Admins can delete order-notes media" on storage.objects;

create policy "Admins can read order-notes media"
  on storage.objects for select
  to authenticated
  using (bucket_id = 'order-notes' and (select auth.uid()) is not null);

create policy "Admins can upload order-notes media"
  on storage.objects for insert
  to authenticated
  with check (bucket_id = 'order-notes' and (select auth.uid()) is not null);

create policy "Admins can update order-notes media"
  on storage.objects for update
  to authenticated
  using (bucket_id = 'order-notes' and (select auth.uid()) is not null)
  with check (bucket_id = 'order-notes' and (select auth.uid()) is not null);

create policy "Admins can delete order-notes media"
  on storage.objects for delete
  to authenticated
  using (bucket_id = 'order-notes' and (select auth.uid()) is not null);
