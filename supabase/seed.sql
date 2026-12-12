-- Sample data for the OFFLINE test copy on your PC (only loaded by `supabase db reset`).
-- Test sign-ins (local only, not real accounts):
--   admin:    sabit@metafor.test  / metafor-test
--   employee: nadir@metafor.test  / metafor-test

create extension if not exists pgcrypto with schema extensions;

do $$
declare
  u record;
begin
  for u in select * from (values
    ('00000000-0000-0000-0000-00000000a001'::uuid, 'sabit@metafor.test', 'Sabit'),
    ('00000000-0000-0000-0000-00000000a002'::uuid, 'nadir@metafor.test', 'Nadir')
  ) as t(id, email, name) loop
    insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
      raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
      confirmation_token, recovery_token, email_change_token_new, email_change)
    values ('00000000-0000-0000-0000-000000000000', u.id, 'authenticated', 'authenticated', u.email,
      extensions.crypt('metafor-test', extensions.gen_salt('bf')), now(),
      '{"provider":"email","providers":["email"]}', jsonb_build_object('full_name', u.name), now(), now(), '', '', '', '');
    insert into auth.identities (id, user_id, provider_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
    values (gen_random_uuid(), u.id, u.id::text, jsonb_build_object('sub', u.id::text, 'email', u.email), 'email', now(), now(), now());
  end loop;
end $$;

insert into public.projects (id, code, name, client) values
  ('00000000-0000-0000-0000-0000000000b1', 'P-001', 'Office building HVAC', 'Sample client A'),
  ('00000000-0000-0000-0000-0000000000b2', 'P-002', 'Villa heating', 'Sample client B');

insert into public.suppliers (name, vat_no) values
  ('Pexal', null), ('Net Yapı MMC', null), ('Yusiko', null), ('Rifeng', null);

insert into public.budget_items (project_id, item_code, description, unit, quantity, unit_price) values
  ('00000000-0000-0000-0000-0000000000b1', 'V-01', 'Oxlu ventilyator L=10000 m3/saat', 'pcs', 4, 1800),
  ('00000000-0000-0000-0000-0000000000b1', 'V-02', 'Oxlu ventilyator L=5000 m3/saat', 'pcs', 2, 1100),
  ('00000000-0000-0000-0000-0000000000b1', 'V-03', 'Səs boğucu 1000x850x600', 'pcs', 2, 600),
  ('00000000-0000-0000-0000-0000000000b1', 'E-01', 'DN32 black seamless steel pipe', 'm', 56, 2.5),
  ('00000000-0000-0000-0000-0000000000b2', 'H-01', 'PEX AL 16 pipe', 'm', 400, 1.80),
  ('00000000-0000-0000-0000-0000000000b2', 'H-02', 'PEX AL 20 pipe', 'm', 200, 3.00),
  ('00000000-0000-0000-0000-0000000000b2', 'H-03', 'PEX AL 32 pipe', 'm', 50, 9.50);
