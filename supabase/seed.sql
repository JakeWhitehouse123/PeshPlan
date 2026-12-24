-- Local identities only. Browser tests sign in through tools/dev-server.cjs.
insert into auth.users (id, email, aud, role)
values ('00000000-0000-4000-8000-000000000001', 'demo@example.test', 'authenticated', 'authenticated');

insert into public.peshplan_state (user_id, payload)
values (
  '00000000-0000-4000-8000-000000000001',
  '{"daybook":{"schema":1,"days":{},"activityLibrary":[],"exerciseLibrary":[],"mealLibrary":[],"routines":[],"longTargets":[],"suggestions":[],"chat":[],"groupTemplates":[]},"lifePlanning":{}}'::jsonb
);
