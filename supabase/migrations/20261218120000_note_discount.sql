-- Note for Claude written at upload (helps it read a hard document), and a discount on the whole document.
alter table public.purchases add column if not exists claude_note text;
alter table public.purchases add column if not exists discount_amount numeric(14,2);
