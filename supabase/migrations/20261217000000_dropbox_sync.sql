-- Dropbox copy of every uploaded document (done by the small "sync" service).
alter table public.documents
  add column if not exists dropbox_synced_at timestamptz,
  add column if not exists dropbox_path text,
  add column if not exists dropbox_attempts int not null default 0,
  add column if not exists dropbox_error text;

-- Server-only settings (Dropbox connection). RLS on and no policies: only the service key can read it.
create table if not exists public.app_secrets (
  key text primary key,
  value text not null,
  updated_at timestamptz not null default now()
);
alter table public.app_secrets enable row level security;
revoke all on public.app_secrets from anon, authenticated;
