-- Start real use from zero (Sabit, 2026-12-18): numbering restarts at PUR-00001 / PAY-00001.
-- The data itself is removed by the server (sync/wipe.mjs) after a fresh backup.
alter sequence public.purchase_no_seq restart with 1;
alter sequence public.payment_no_seq restart with 1;
