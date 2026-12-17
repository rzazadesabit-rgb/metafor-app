-- Cost types, transport per invoice, rejecting uploads, and the views behind the dashboards.

-- ---------------------------------------------------------------- purchases
-- 'rejected': an admin sent the upload back with a reason; the uploader can replace the file and resend.
do $$
declare c text;
begin
  for c in select conname from pg_constraint
           where conrelid = 'public.purchases'::regclass and contype = 'c' and pg_get_constraintdef(oid) ilike '%reading%'
  loop execute format('alter table public.purchases drop constraint %I', c); end loop;
end $$;
alter table public.purchases
  add constraint purchases_status_check check (status in ('reading', 'review', 'confirmed', 'rejected')),
  add column if not exists transport_own boolean not null default false,   -- our own people and car carried the goods
  add column if not exists reject_reason text,
  add column if not exists rejected_by uuid references public.profiles(id),
  add column if not exists rejected_at timestamptz,
  add column if not exists read_requested_at timestamptz;                  -- "Claude-a göndər" pressed

-- ---------------------------------------------------------------- payments as direct costs
-- A payment can itself be the cost (e.g. paying a master/brigade for labour, or a driver):
-- then cost_category is set and it counts in the project's costs.
alter table public.payments
  add column if not exists cost_category text check (cost_category in ('Materials', 'Labour', 'Transport', 'Other'));
do $$ begin
  alter table public.payments add constraint direct_cost_project check (cost_category is null or project_id is not null);
exception when duplicate_object then null; end $$;

-- ---------------------------------------------------------------- all costs, one row per line or direct payment
create or replace view public.cost_entries with (security_invoker = true) as
select l.project_id, p.purchase_date as entry_date,
  case l.category when 'Materials' then 'Materials' when 'Labour' then 'Labour' when 'Transport' then 'Transport' else 'Other' end as cost_type,
  l.net_total as net, l.gross_total as gross, 'purchase'::text as source, p.id as source_id, p.supplier_id
from public.purchase_lines l join public.purchases p on p.id = l.purchase_id
union all
select pm.project_id, pm.payment_date, pm.cost_category, pm.amount, pm.amount, 'payment', pm.id, pm.supplier_id
from public.payments pm
where pm.cost_category is not null and pm.type = 'Payment';

-- ---------------------------------------------------------------- money paid, allocated to projects
-- Payment/refund with a project: to that project. With only a purchase: split by that purchase's
-- gross per project. Neither: not allocated (shown as "layihəyə bağlanmayıb").
create or replace view public.payment_allocations with (security_invoker = true) as
with share as (
  select l.purchase_id, l.project_id, sum(l.gross_total) / nullif(sum(sum(l.gross_total)) over (partition by l.purchase_id), 0) as part
  from public.purchase_lines l group by l.purchase_id, l.project_id
)
select pm.id as payment_id, pm.payment_date, pm.method, pm.type,
  coalesce(pm.project_id, s.project_id) as project_id,
  round(case when pm.type = 'Refund' then -pm.amount else pm.amount end * coalesce(case when pm.project_id is null then s.part end, 1), 2) as amount
from public.payments pm
left join share s on pm.project_id is null and s.purchase_id = pm.purchase_id
where pm.type in ('Payment', 'Refund');

-- ---------------------------------------------------------------- project dashboard numbers
create or replace view public.project_dashboard with (security_invoker = true) as
select pr.id as project_id, pr.code, pr.name, pr.client, pr.status,
  coalesce((select sum(b.quantity * b.unit_price) from public.budget_items b where b.project_id = pr.id), 0) as budget_net,
  coalesce(c.net, 0) as cost_net,
  coalesce(c.gross, 0) as cost_gross,
  coalesce(c.materials, 0) as materials_net,
  coalesce(c.labour, 0) as labour_net,
  coalesce(c.transport, 0) as transport_net,
  coalesce(c.other, 0) as other_net,
  coalesce((select sum((x.net_unit_price - x.budget_unit_price) * x.quantity) from public.purchase_lines_checked x
            where x.project_id = pr.id and x.budget_check = 'Over budget'), 0) as overrun_net,
  coalesce(a.cash, 0) as paid_cash,
  coalesce(a.bank, 0) as paid_bank,
  coalesce(a.own, 0) as paid_employee,
  coalesce(c.gross, 0) - coalesce(a.cash, 0) - coalesce(a.bank, 0) - coalesce(a.own, 0) as unpaid
from public.projects pr
left join (
  select project_id, sum(net) net, sum(gross) gross,
    sum(net) filter (where cost_type = 'Materials') materials, sum(net) filter (where cost_type = 'Labour') labour,
    sum(net) filter (where cost_type = 'Transport') transport, sum(net) filter (where cost_type = 'Other') other
  from public.cost_entries group by project_id) c on c.project_id = pr.id
left join (
  select project_id, sum(amount) filter (where method = 'Cash') cash, sum(amount) filter (where method = 'Bank transfer') bank,
    sum(amount) filter (where method = 'Employee own money') own
  from public.payment_allocations group by project_id) a on a.project_id = pr.id;

-- ---------------------------------------------------------------- yearly totals for the home page
create or replace view public.yearly_costs with (security_invoker = true) as
select extract(year from entry_date)::int as year, cost_type, sum(net) as net, sum(gross) as gross
from public.cost_entries group by 1, 2;

-- ---------------------------------------------------------------- supplier balances include direct-cost payments
-- (a payment that is itself the cost is both the cost and its settlement, so it nets to zero)
create or replace view public.supplier_balances with (security_invoker = true) as
select s.id as supplier_id, s.name,
  coalesce(pl.gross, 0) + coalesce(pm.direct, 0) as purchases_gross,
  coalesce(pm.paid, 0) as paid,
  coalesce(pm.refunds, 0) as refunds,
  coalesce(pl.gross, 0) + coalesce(pm.direct, 0) - coalesce(pm.paid, 0) + coalesce(pm.refunds, 0) as owed,
  coalesce(pm.deposits, 0) - coalesce(pm.deposit_returns, 0) as deposits_held,
  -- FIFO: the oldest purchase that payments have not covered yet
  (select min(c.purchase_date) from (
     select p.purchase_date, sum(sum(l.gross_total)) over (order by p.purchase_date, p.purchase_no) as cum
     from public.purchase_lines l join public.purchases p on p.id = l.purchase_id
     where p.supplier_id = s.id group by p.id, p.purchase_date, p.purchase_no) c
   where c.cum > coalesce(pm.paid, 0) - coalesce(pm.direct, 0) - coalesce(pm.refunds, 0) + 0.005) as oldest_unpaid_date
from public.suppliers s
left join (
  select p.supplier_id, sum(l.gross_total) gross
  from public.purchase_lines l join public.purchases p on p.id = l.purchase_id
  group by p.supplier_id) pl on pl.supplier_id = s.id
left join (
  select supplier_id,
    sum(amount) filter (where type = 'Payment') paid,
    sum(amount) filter (where type = 'Payment' and cost_category is not null) direct,
    sum(amount) filter (where type = 'Refund') refunds,
    sum(amount) filter (where type = 'Deposit') deposits,
    sum(amount) filter (where type = 'Deposit Return') deposit_returns
  from public.payments group by supplier_id) pm on pm.supplier_id = s.id;

grant select on public.cost_entries, public.payment_allocations, public.project_dashboard, public.yearly_costs to authenticated;

-- ---------------------------------------------------------------- replacing / rejecting uploads
-- Anyone may swap the files of a purchase that is not confirmed yet.
drop policy if exists delete_draft_doc on public.documents;
create policy delete_draft_doc on public.documents for delete to authenticated using (
  exists (select 1 from public.purchases p where p.id = purchase_id and p.status <> 'confirmed'));
drop policy if exists docs_draft_delete on storage.objects;
create policy docs_draft_delete on storage.objects for delete to authenticated using (
  bucket_id = 'documents' and exists (
    select 1 from public.documents d join public.purchases p on p.id = d.purchase_id
    where d.storage_path = name and p.status <> 'confirmed'));

-- Only an admin may reject an upload.
create or replace function public.check_reject() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.status = 'rejected' and old.status is distinct from 'rejected' and not public.is_admin() then
    raise exception 'Only an admin can reject an upload';
  end if;
  return new;
end $$;
drop trigger if exists purchases_check_reject on public.purchases;
create trigger purchases_check_reject before update on public.purchases for each row execute function public.check_reject();

-- ---------------------------------------------------------------- notification choices (each person sets their own)
alter table public.profiles
  add column if not exists notify_uploads boolean not null default true,      -- a new invoice/receipt was uploaded
  add column if not exists notify_over_budget boolean not null default true;  -- something was bought above budget

-- Edits (and edit requests) may change the new columns too.
create or replace function public.editable_columns(t text) returns text[]
language sql immutable as $$
  select case t
    when 'purchases' then array['purchase_date','supplier_id','document_no','note','transport_own']
    when 'purchase_lines' then array['project_id','budget_item_id','description','brand','category','unit','quantity','doc_unit_price','vat_mode','vat_rate']
    when 'payments' then array['payment_date','type','method','amount','supplier_id','purchase_id','project_id','employee_id','note','cost_category']
  end;
$$;

-- transport cost typed at upload time (before Claude reads the document); becomes a Nəqliyyat line at confirm
alter table public.purchases add column if not exists transport_amount numeric(14,2);
