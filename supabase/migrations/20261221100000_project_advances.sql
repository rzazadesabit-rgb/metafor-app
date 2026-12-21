-- Advances received from the client for a project (Sabit, Dec 21). Admin records them; everyone can see them.
create table if not exists public.project_advances (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  received_date date not null default current_date,
  amount numeric(14,2) not null check (amount > 0),
  method text not null default 'Bank transfer' check (method in ('Cash','Bank transfer')),
  note text,
  recorded_by uuid default auth.uid() references public.profiles(id),
  created_at timestamptz not null default now()
);
create index if not exists project_advances_project_idx on public.project_advances(project_id);
alter table public.project_advances enable row level security;
drop policy if exists read_all on public.project_advances;
create policy read_all on public.project_advances for select to authenticated using (true);
drop policy if exists admin_all on public.project_advances;
create policy admin_all on public.project_advances for all to authenticated using (public.is_admin()) with check (public.is_admin());
grant select, insert, update, delete on public.project_advances to authenticated;
