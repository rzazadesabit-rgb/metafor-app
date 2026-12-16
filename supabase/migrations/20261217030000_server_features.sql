-- Backups status, push notifications, BOQ import (Dec 17). Applied automatically by the server.

-- Status the server reports for the app (e.g. last backup). Everyone signed in can read it.
create table if not exists public.system_status (
  key text primary key,
  value jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);
alter table public.system_status enable row level security;
drop policy if exists read_all on public.system_status;
create policy read_all on public.system_status for select to authenticated using (true);

-- Phone/browser push subscriptions; each user manages their own.
create table if not exists public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  endpoint text not null unique,
  p256dh text not null,
  auth text not null,
  user_agent text,
  created_at timestamptz not null default now()
);
alter table public.push_subscriptions enable row level security;
drop policy if exists own_read on public.push_subscriptions;
create policy own_read on public.push_subscriptions for select to authenticated using (user_id = auth.uid());
drop policy if exists own_insert on public.push_subscriptions;
create policy own_insert on public.push_subscriptions for insert to authenticated with check (user_id = auth.uid());
drop policy if exists own_update on public.push_subscriptions;
create policy own_update on public.push_subscriptions for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
drop policy if exists own_delete on public.push_subscriptions;
create policy own_delete on public.push_subscriptions for delete to authenticated using (user_id = auth.uid());

-- BOQ files uploaded for Claude to read; confirmed rows become budget_items.
create table if not exists public.boq_imports (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  storage_path text not null,
  file_name text not null,
  status text not null default 'reading' check (status in ('reading','review','done')),
  draft jsonb,
  ai_read_at timestamptz,
  ai_error text,
  created_by uuid not null default auth.uid() references public.profiles(id),
  created_at timestamptz not null default now()
);
create index if not exists boq_imports_open on public.boq_imports (status) where status <> 'done';
alter table public.boq_imports enable row level security;
drop policy if exists read_all on public.boq_imports;
create policy read_all on public.boq_imports for select to authenticated using (true);
drop policy if exists admin_all on public.boq_imports;
create policy admin_all on public.boq_imports for all to authenticated using (public.is_admin()) with check (public.is_admin());

-- BOQ details kept on budget lines (unit_price stays the price purchases are compared with)
alter table public.budget_items add column if not exists material_price numeric(14,4);
alter table public.budget_items add column if not exists labour_price numeric(14,4);
alter table public.budget_items add column if not exists brand text;
alter table public.budget_items add column if not exists section text;
