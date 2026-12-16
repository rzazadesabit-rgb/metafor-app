-- Claude reads uploaded invoices; a person confirms them in the app.
-- A purchase starts as 'reading' (only the document is uploaded), becomes 'review' when Claude
-- has filled in purchases.draft, and 'confirmed' when someone checks it and presses Confirm.
-- Lines are only created at confirmation, so drafts never count in balances or budgets.
alter table public.purchases
  add column if not exists status text not null default 'confirmed' check (status in ('reading', 'review', 'confirmed')),
  add column if not exists draft jsonb,
  add column if not exists draft_project_id uuid references public.projects(id),
  add column if not exists ai_read_at timestamptz,
  add column if not exists ai_error text;

create index if not exists purchases_open_status on public.purchases (status) where status <> 'confirmed';

-- Anyone signed in may confirm (update), fill in or throw away a purchase that is not yet confirmed.
drop policy if exists confirm_draft on public.purchases;
create policy confirm_draft on public.purchases for update to authenticated
  using (status <> 'confirmed') with check (true);
drop policy if exists delete_draft on public.purchases;
create policy delete_draft on public.purchases for delete to authenticated
  using (status <> 'confirmed');

drop policy if exists add_line on public.purchase_lines;
create policy add_line on public.purchase_lines for insert to authenticated with check (
  exists (select 1 from public.purchases p where p.id = purchase_id
          and (p.recorded_by = auth.uid() or public.is_admin() or p.status <> 'confirmed')));
