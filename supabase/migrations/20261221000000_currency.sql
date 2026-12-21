-- Purchases in USD/EUR (Sabit, Dec 21). Line prices are stored in AZN (converted at fx_rate) so every
-- total, balance and budget check keeps working in AZN; the document's own price is kept in orig_unit_price.
alter table public.purchases add column if not exists currency text not null default 'AZN';
alter table public.purchases add column if not exists fx_rate numeric(12,6) not null default 1;
alter table public.purchase_lines add column if not exists orig_unit_price numeric(14,4);
do $$ begin
  alter table public.purchases add constraint purchases_currency_check check (currency in ('AZN','USD','EUR'));
exception when duplicate_object then null; end $$;
