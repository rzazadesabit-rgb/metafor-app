-- Metafor App: Release 1 schema (expense tracking)
-- Runs on Supabase (Postgres 15+). Uses auth.users / auth.uid() and storage.

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------- profiles
create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text not null default '',
  role text not null default 'employee' check (role in ('admin','employee')),
  phone text,
  active boolean not null default true,
  created_at timestamptz not null default now()
);

-- First user to sign up becomes admin; later users are employees.
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, full_name, role)
  values (
    new.id,
    coalesce(new.raw_user_meta_data->>'full_name', split_part(new.email, '@', 1)),
    case when exists (select 1 from public.profiles) then 'employee' else 'admin' end
  );
  return new;
end $$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles where id = auth.uid() and role = 'admin' and active);
$$;

-- ---------------------------------------------------------------- master data
create table public.projects (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  name text not null,
  client text,
  status text not null default 'Active' check (status in ('Active','On hold','Completed')),
  created_at timestamptz not null default now()
);

create table public.suppliers (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  vat_no text,
  phone text,
  created_at timestamptz not null default now()
);

create table public.budget_items (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  item_code text not null,
  description text not null,
  unit text not null default 'pcs',
  quantity numeric(14,3) not null default 0,
  unit_price numeric(14,4) not null default 0,   -- excl. VAT
  unique (project_id, item_code)
);

-- ---------------------------------------------------------------- purchases
create sequence public.purchase_no_seq;
create sequence public.payment_no_seq;

create table public.purchases (
  id uuid primary key default gen_random_uuid(),
  purchase_no text not null unique default ('PUR-' || lpad(nextval('public.purchase_no_seq')::text, 5, '0')),
  purchase_date date not null default current_date,
  supplier_id uuid references public.suppliers(id),
  document_no text,
  note text,
  recorded_by uuid not null default auth.uid() references public.profiles(id),
  created_at timestamptz not null default now()
);

create table public.purchase_lines (
  id uuid primary key default gen_random_uuid(),
  purchase_id uuid not null references public.purchases(id) on delete cascade,
  project_id uuid not null references public.projects(id),
  budget_item_id uuid references public.budget_items(id) on delete set null,
  description text not null,
  brand text,
  category text not null default 'Materials'
    check (category in ('Materials','Labour','Transport','Tools','Equipment rental','Other')),
  unit text not null default 'pcs',
  quantity numeric(14,3) not null,              -- negative = returned items
  doc_unit_price numeric(14,4) not null,        -- price as written on the document
  vat_mode text not null default 'Excluded' check (vat_mode in ('Included','Excluded','No VAT')),
  vat_rate numeric(5,4) not null default 0.18,
  net_unit_price numeric(14,4) generated always as (
    case when vat_mode = 'Included' then doc_unit_price / (1 + vat_rate) else doc_unit_price end) stored,
  net_total numeric(14,2) generated always as (
    round(quantity * case when vat_mode = 'Included' then doc_unit_price / (1 + vat_rate) else doc_unit_price end, 2)) stored,
  vat_amount numeric(14,2) generated always as (
    case when vat_mode = 'No VAT' then 0 else
      round(quantity * case when vat_mode = 'Included' then doc_unit_price / (1 + vat_rate) else doc_unit_price end * vat_rate, 2) end) stored,
  gross_total numeric(14,2) generated always as (
    round(quantity * case when vat_mode = 'Included' then doc_unit_price / (1 + vat_rate) else doc_unit_price end, 2)
    + case when vat_mode = 'No VAT' then 0 else
      round(quantity * case when vat_mode = 'Included' then doc_unit_price / (1 + vat_rate) else doc_unit_price end * vat_rate, 2) end) stored,
  created_at timestamptz not null default now()
);
create index on public.purchase_lines (purchase_id);
create index on public.purchase_lines (project_id);

-- a budget item must belong to the same project as the line
create or replace function public.check_line_budget_project() returns trigger
language plpgsql as $$
begin
  if new.budget_item_id is not null and not exists (
    select 1 from public.budget_items b where b.id = new.budget_item_id and b.project_id = new.project_id) then
    raise exception 'Budget item does not belong to the selected project';
  end if;
  return new;
end $$;
create trigger purchase_lines_budget_project before insert or update on public.purchase_lines
  for each row execute function public.check_line_budget_project();

create table public.documents (
  id uuid primary key default gen_random_uuid(),
  purchase_id uuid references public.purchases(id) on delete cascade,
  project_id uuid references public.projects(id),
  storage_path text not null unique,       -- "<project code>/<purchase no>/<file name>" in bucket "documents"
  file_name text not null,
  uploaded_by uuid not null default auth.uid() references public.profiles(id),
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------- payments
create table public.payments (
  id uuid primary key default gen_random_uuid(),
  payment_no text not null unique default ('PAY-' || lpad(nextval('public.payment_no_seq')::text, 5, '0')),
  payment_date date not null default current_date,
  type text not null check (type in ('Payment','Deposit','Deposit Return','Refund','Reimbursement')),
  method text not null check (method in ('Cash','Bank transfer','Employee own money')),
  amount numeric(14,2) not null check (amount > 0),
  supplier_id uuid references public.suppliers(id),
  purchase_id uuid references public.purchases(id) on delete set null,
  project_id uuid references public.projects(id),
  employee_id uuid references public.profiles(id),   -- who paid with own money / who is reimbursed
  note text,
  recorded_by uuid not null default auth.uid() references public.profiles(id),
  created_at timestamptz not null default now(),
  constraint supplier_needed check (type = 'Reimbursement' or supplier_id is not null),
  constraint employee_needed check (
    (type <> 'Reimbursement' and method <> 'Employee own money') or employee_id is not null),
  constraint reimbursement_method check (type <> 'Reimbursement' or method <> 'Employee own money')
);

-- ---------------------------------------------------------------- edit requests
create table public.edit_requests (
  id uuid primary key default gen_random_uuid(),
  table_name text not null check (table_name in ('purchases','purchase_lines','payments')),
  record_id uuid not null,
  action text not null check (action in ('update','delete')),
  changes jsonb,                 -- new values for 'update'
  reason text,
  status text not null default 'pending' check (status in ('pending','approved','rejected')),
  requested_by uuid not null default auth.uid() references public.profiles(id),
  decided_by uuid references public.profiles(id),
  decided_at timestamptz,
  created_at timestamptz not null default now()
);

-- Columns an edit request may change, per table.
create or replace function public.editable_columns(t text) returns text[]
language sql immutable as $$
  select case t
    when 'purchases' then array['purchase_date','supplier_id','document_no','note']
    when 'purchase_lines' then array['project_id','budget_item_id','description','brand','category','unit','quantity','doc_unit_price','vat_mode','vat_rate']
    when 'payments' then array['payment_date','type','method','amount','supplier_id','purchase_id','project_id','employee_id','note']
  end;
$$;

-- Apply an update/delete. Admin only. Used both for direct admin edits and approvals.
create or replace function public.apply_change(p_table text, p_id uuid, p_action text, p_changes jsonb)
returns void language plpgsql security definer set search_path = public as $$
declare
  cols text[];
  key text;
  sets text := '';
begin
  if not public.is_admin() then raise exception 'Only an admin can change saved records'; end if;
  if p_table not in ('purchases','purchase_lines','payments') then raise exception 'Bad table'; end if;
  if p_action = 'delete' then
    execute format('delete from public.%I where id = $1', p_table) using p_id;
    return;
  end if;
  cols := public.editable_columns(p_table);
  for key in select jsonb_object_keys(p_changes) loop
    if not key = any(cols) then raise exception 'Column % cannot be edited', key; end if;
    sets := sets || case when sets = '' then '' else ', ' end || format('%1$I = r.%1$I', key);
  end loop;
  if sets = '' then return; end if;
  execute format('update public.%1$I t set %2$s from jsonb_populate_record(null::public.%1$I, $1) r where t.id = $2',
                 p_table, sets) using p_changes, p_id;
end $$;

create or replace function public.decide_edit_request(p_id uuid, p_approve boolean)
returns void language plpgsql security definer set search_path = public as $$
declare r public.edit_requests;
begin
  if not public.is_admin() then raise exception 'Only an admin can approve requests'; end if;
  select * into r from public.edit_requests where id = p_id and status = 'pending' for update;
  if not found then raise exception 'Request not found or already decided'; end if;
  if p_approve then
    perform public.apply_change(r.table_name, r.record_id, r.action, r.changes);
  end if;
  update public.edit_requests
     set status = case when p_approve then 'approved' else 'rejected' end,
         decided_by = auth.uid(), decided_at = now()
   where id = p_id;
end $$;

-- ---------------------------------------------------------------- views
create or replace view public.purchase_lines_checked with (security_invoker = true) as
select l.*,
  p.purchase_no, p.purchase_date, p.supplier_id, p.document_no, p.recorded_by,
  s.name as supplier_name,
  pr.code as project_code, pr.name as project_name,
  b.item_code as budget_item_code,
  b.unit_price as budget_unit_price,
  case when b.unit_price > 0 then round(l.net_unit_price / b.unit_price - 1, 4) end as price_diff_pct,
  case
    when l.quantity < 0 then 'Return'
    when b.id is null then 'Not in budget'
    when round(l.net_unit_price, 4) > round(b.unit_price, 4) then 'Over budget'
    else 'OK'
  end as budget_check,
  pf.full_name as recorded_by_name
from public.purchase_lines l
join public.purchases p on p.id = l.purchase_id
join public.projects pr on pr.id = l.project_id
left join public.suppliers s on s.id = p.supplier_id
left join public.budget_items b on b.id = l.budget_item_id
left join public.profiles pf on pf.id = p.recorded_by;

create or replace view public.supplier_balances with (security_invoker = true) as
select s.id as supplier_id, s.name,
  coalesce(pl.gross, 0) as purchases_gross,
  coalesce(pm.paid, 0) as paid,
  coalesce(pm.refunds, 0) as refunds,
  coalesce(pl.gross, 0) - coalesce(pm.paid, 0) + coalesce(pm.refunds, 0) as owed,
  coalesce(pm.deposits, 0) - coalesce(pm.deposit_returns, 0) as deposits_held
from public.suppliers s
left join (
  select p.supplier_id, sum(l.gross_total) gross
  from public.purchase_lines l join public.purchases p on p.id = l.purchase_id
  group by p.supplier_id) pl on pl.supplier_id = s.id
left join (
  select supplier_id,
    sum(amount) filter (where type = 'Payment') paid,
    sum(amount) filter (where type = 'Refund') refunds,
    sum(amount) filter (where type = 'Deposit') deposits,
    sum(amount) filter (where type = 'Deposit Return') deposit_returns
  from public.payments group by supplier_id) pm on pm.supplier_id = s.id;

create or replace view public.employee_balances with (security_invoker = true) as
select pf.id as employee_id, pf.full_name,
  coalesce(sum(pm.amount) filter (where pm.method = 'Employee own money' and pm.type <> 'Reimbursement'), 0) as spent_own_money,
  coalesce(sum(pm.amount) filter (where pm.type = 'Reimbursement'), 0) as reimbursed,
  coalesce(sum(pm.amount) filter (where pm.method = 'Employee own money' and pm.type <> 'Reimbursement'), 0)
    - coalesce(sum(pm.amount) filter (where pm.type = 'Reimbursement'), 0) as owed
from public.profiles pf
left join public.payments pm on pm.employee_id = pf.id
group by pf.id, pf.full_name;

create or replace view public.project_summary with (security_invoker = true) as
select pr.id as project_id, pr.code, pr.name, pr.client, pr.status,
  coalesce((select sum(b.quantity * b.unit_price) from public.budget_items b where b.project_id = pr.id), 0) as budget_net,
  coalesce(sum(c.net_total), 0) as cost_net,
  coalesce(sum(c.gross_total), 0) as cost_gross,
  count(*) filter (where c.budget_check = 'Over budget') as over_budget_lines,
  count(*) filter (where c.budget_check = 'Not in budget') as not_in_budget_lines
from public.projects pr
left join public.purchase_lines_checked c on c.project_id = pr.id
group by pr.id;

-- ---------------------------------------------------------------- row level security
alter table public.profiles enable row level security;
alter table public.projects enable row level security;
alter table public.suppliers enable row level security;
alter table public.budget_items enable row level security;
alter table public.purchases enable row level security;
alter table public.purchase_lines enable row level security;
alter table public.documents enable row level security;
alter table public.payments enable row level security;
alter table public.edit_requests enable row level security;

-- Everyone signed in sees everything.
create policy read_all on public.profiles for select to authenticated using (true);
create policy read_all on public.projects for select to authenticated using (true);
create policy read_all on public.suppliers for select to authenticated using (true);
create policy read_all on public.budget_items for select to authenticated using (true);
create policy read_all on public.purchases for select to authenticated using (true);
create policy read_all on public.purchase_lines for select to authenticated using (true);
create policy read_all on public.documents for select to authenticated using (true);
create policy read_all on public.payments for select to authenticated using (true);
create policy read_all on public.edit_requests for select to authenticated using (true);

-- Everyone can record new purchases, documents, payments, suppliers and edit requests.
create policy add_own on public.purchases for insert to authenticated with check (recorded_by = auth.uid());
create policy add_line on public.purchase_lines for insert to authenticated with check (
  exists (select 1 from public.purchases p where p.id = purchase_id
          and (p.recorded_by = auth.uid() or public.is_admin())));
create policy add_own on public.documents for insert to authenticated with check (uploaded_by = auth.uid());
create policy add_own on public.payments for insert to authenticated with check (recorded_by = auth.uid());
create policy add_any on public.suppliers for insert to authenticated with check (true);
create policy add_own on public.edit_requests for insert to authenticated with check (requested_by = auth.uid() and status = 'pending');

-- Admin manages everything directly.
create policy admin_all on public.profiles for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy admin_all on public.projects for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy admin_all on public.suppliers for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy admin_all on public.budget_items for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy admin_all on public.purchases for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy admin_all on public.purchase_lines for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy admin_all on public.documents for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy admin_all on public.payments for all to authenticated using (public.is_admin()) with check (public.is_admin());

-- Users may update their own name and phone (not role).
create policy own_profile on public.profiles for update to authenticated
  using (id = auth.uid()) with check (id = auth.uid() and role = (select role from public.profiles where id = auth.uid()));

revoke execute on function public.apply_change(text, uuid, text, jsonb) from public, anon;
revoke execute on function public.decide_edit_request(uuid, boolean) from public, anon;
grant execute on function public.apply_change(text, uuid, text, jsonb) to authenticated;
grant execute on function public.decide_edit_request(uuid, boolean) to authenticated;

-- ---------------------------------------------------------------- storage
insert into storage.buckets (id, name, public) values ('documents', 'documents', false)
on conflict (id) do nothing;

create policy docs_read on storage.objects for select to authenticated using (bucket_id = 'documents');
create policy docs_upload on storage.objects for insert to authenticated with check (bucket_id = 'documents');
create policy docs_admin_delete on storage.objects for delete to authenticated using (bucket_id = 'documents' and public.is_admin());
