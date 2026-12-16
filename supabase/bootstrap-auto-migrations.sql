-- Metafor: one-time setup so future database changes apply automatically.
create table if not exists public.schema_migrations (
  name text primary key,
  applied_at timestamptz not null default now()
);
alter table public.schema_migrations enable row level security;
revoke all on public.schema_migrations from anon, authenticated;

-- changes that were already applied by hand
insert into public.schema_migrations (name) values
  ('20261213000000_init'), ('20261217000000_dropbox_sync'),
  ('20261217010000_claude_reading'), ('20261217020000_profile_photos')
on conflict do nothing;

create or replace function public.apply_migration(p_name text, p_sql text) returns boolean
language plpgsql security definer set search_path = public as $fn$
begin
  if exists (select 1 from public.schema_migrations where name = p_name) then return false; end if;
  execute p_sql;
  insert into public.schema_migrations (name) values (p_name);
  notify pgrst, 'reload schema';
  return true;
end $fn$;
revoke all on function public.apply_migration(text, text) from public, anon, authenticated;
grant execute on function public.apply_migration(text, text) to service_role;
