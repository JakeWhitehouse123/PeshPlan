begin;
create extension if not exists pgtap with schema extensions;
set local search_path to public, extensions;
select plan(12);

insert into auth.users (id, email, aud, role) values
  ('00000000-0000-4000-8000-000000000002', 'other@example.test', 'authenticated', 'authenticated');

select ok((select relrowsecurity from pg_class where oid = 'public.peshplan_state'::regclass), 'state enables RLS');
select ok((select relrowsecurity from pg_class where oid = 'public.peshplan_ai_quota'::regclass), 'quota enables RLS');
select ok(not has_function_privilege('authenticated', 'public.peshplan_ai_take_quota(uuid)', 'EXECUTE'), 'client cannot take quota directly');
select ok(not has_table_privilege('authenticated', 'public.peshplan_ai_quota', 'SELECT'), 'client cannot read quota');

set local role anon;
select throws_ok('select * from public.peshplan_state', '42501', null, 'anonymous state access is denied');
reset role;

select set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-000000000002', true);
set local role authenticated;
select is((select count(*) from public.peshplan_state), 0::bigint, 'ordinary user cannot read the owner row');
select is((select count(*) from public.peshplan_days), 0::bigint, 'daily view inherits the row restrictions');
reset role;

select set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-000000000001', true);
set local role authenticated;
select is((select revision from public.peshplan_state), 1::bigint, 'owner sees their initial revision');
select throws_ok('update public.peshplan_state set revision = 3', 'P0001', 'Revision must increment by exactly one', 'revision cannot skip a number');
select lives_ok('update public.peshplan_state set revision = 2', 'owner can append the next revision');
reset role;

set local role service_role;
select is(public.peshplan_ai_take_quota('00000000-0000-4000-8000-000000000001'), 1, 'service role can take the first request');
select is((select count(public.peshplan_ai_take_quota('00000000-0000-4000-8000-000000000001')) from generate_series(1, 30)),
  29::bigint, 'the quota caps usage at 30');
reset role;

select * from finish();
rollback;
