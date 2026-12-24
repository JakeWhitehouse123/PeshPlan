-- Schema-only local baseline of the hosted PeshPlan database.
-- This version is for new databases. See supabase/README.md before linking.
create table public.peshplan_state (
  user_id uuid primary key references auth.users(id) on delete cascade,
  revision bigint not null default 1 check (revision >= 1),
  payload jsonb not null check (jsonb_typeof(payload) = 'object'),
  updated_at timestamptz not null default now()
);
create table public.peshplan_ai_quota (
  user_id uuid not null references auth.users(id) on delete cascade,
  day date not null,
  requests integer not null default 0 check (requests between 0 and 30),
  primary key (user_id, day)
);

CREATE OR REPLACE FUNCTION public.peshplan_check_revision()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$ begin if new.user_id<>old.user_id or new.revision<>old.revision+1 then raise exception 'Revision must increment by exactly one'; end if; new.updated_at:=now(); return new; end; $function$;

CREATE OR REPLACE FUNCTION public.peshplan_ai_take_quota(p_user uuid)
 RETURNS integer
 LANGUAGE sql
 SET search_path TO ''
AS $function$
insert into public.peshplan_ai_quota(user_id,day,requests) values(p_user,(now() at time zone 'UTC')::date,1)
on conflict(user_id,day) do update set requests=public.peshplan_ai_quota.requests+1 where public.peshplan_ai_quota.requests<30 returning requests;
$function$;

CREATE OR REPLACE FUNCTION public.peshplan_enforce_daily_state()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
begin
  new.payload := public.peshplan_normalise_daily_state(new.payload);
  return new;
end;
$function$;

CREATE OR REPLACE FUNCTION public.peshplan_normalise_daily_state(p jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare
  days jsonb; k text; d jsonb; c jsonb; latest jsonb; hist jsonb; archived jsonb; archive_id text; n bigint;
begin
  if jsonb_typeof(p) is distinct from 'object' then raise exception 'PeshPlan state must be an object'; end if;
  days := coalesce(p->'days','{}'::jsonb);
  if jsonb_typeof(days) <> 'object' then raise exception 'PeshPlan days must be keyed by date'; end if;
  for k in
    select key from jsonb_object_keys(days) as x(key)
    union select v#>>'{}' from jsonb_path_query(p,'$.logs[*].date') as q(v)
    union select v#>>'{}' from jsonb_path_query(p,'$.ideas[*].date') as q(v)
    union select v#>>'{}' from jsonb_path_query(p,'$.planning.dailyGoals[*].date') as q(v)
    union select v#>>'{}' from jsonb_path_query(p,'$.fitness.meals[*].date') as q(v)
    union select v#>>'{}' from jsonb_path_query(p,'$.recordEvents[*].date') as q(v)
    union select v#>>'{}' from jsonb_path_query(p,'$.notebooks[*].pages[*].entries[*].date') as q(v)
    union select key from jsonb_object_keys(coalesce(p->'reviews','{}'::jsonb)) as x(key)
  loop
    if k is null or k !~ '^\d{4}-\d{2}-\d{2}$' or not pg_input_is_valid(k,'date') then continue; end if;
    d := coalesce(days->k,'{"energy":5,"tasks":[],"checkins":[],"energyHistory":[]}'::jsonb);
    if jsonb_typeof(d) <> 'object' then raise exception 'Invalid day record for %',k; end if;
    d := d || jsonb_build_object('id',k,'date',k);
    if not (d ? 'tasks') then d := d || '{"tasks":[]}'::jsonb; end if;
    if not (d ? 'checkins') then d := d || '{"checkins":[]}'::jsonb; end if;
    if not (d ? 'energyHistory') then d := d || '{"energyHistory":[]}'::jsonb; end if;
    if jsonb_typeof(d->'checkins') <> 'array' or jsonb_typeof(d->'energyHistory') <> 'array' then raise exception 'Invalid energy records for %',k; end if;
    select value, ord into latest,n from jsonb_array_elements(d->'checkins') with ordinality as e(value,ord)
      where case when jsonb_typeof(value->'value')='number' then (value->>'value')::numeric between 1 and 10 else false end
      order by coalesce(value->>'updated',value->>'at','') desc,ord desc limit 1;
    hist := d->'energyHistory';
    for c in select value from jsonb_array_elements(d->'checkins') with ordinality as e(value,ord) where ord is distinct from n or value->>'id' is distinct from 'daily-energy'
    loop
      archive_id := coalesce(c->>'id','legacy')||'@'||coalesce(c->>'updated',c->>'at','')||'@'||coalesce(c->>'value','')||'@'||coalesce(c->>'note','');
      archived := c || jsonb_build_object('id',archive_id,'originalId',coalesce(c->'originalId',c->'id','null'::jsonb));
      if not exists(select 1 from jsonb_array_elements(hist) h where h->>'id'=archive_id) then hist := hist || jsonb_build_array(archived); end if;
    end loop;
    if latest is null then d := d || jsonb_build_object('checkins','[]'::jsonb,'energyHistory',hist);
    else
      if latest->>'id' is distinct from 'daily-energy' then latest := latest || jsonb_build_object('id','daily-energy','originalId',coalesce(latest->'originalId',latest->'id','null'::jsonb)); end if;
      d := d || jsonb_build_object('checkins',jsonb_build_array(latest),'energy',latest->'value','energyHistory',hist);
    end if;
    days := jsonb_set(days,array[k],d,true);
  end loop;
  return jsonb_set(p,'{days}',days,true);
end;
$function$;

CREATE TRIGGER peshplan_daily_state_guard BEFORE INSERT OR UPDATE OF payload ON public.peshplan_state FOR EACH ROW EXECUTE FUNCTION peshplan_enforce_daily_state();

CREATE TRIGGER peshplan_revision BEFORE UPDATE ON public.peshplan_state FOR EACH ROW EXECUTE FUNCTION peshplan_check_revision();

create view public.peshplan_days with (security_invoker = true) as
SELECT s.user_id,
    d.key::date AS day,
    ((d.value -> 'checkins'::text) -> 0) -> 'value'::text AS energy,
    d.value -> 'dailyNote'::text AS daily_note,
    d.value AS day_record
   FROM public.peshplan_state s
     CROSS JOIN LATERAL jsonb_each(s.payload -> 'days'::text) d(key, value)
  WHERE d.key ~ '^\d{4}-\d{2}-\d{2}$'::text AND pg_input_is_valid(d.key, 'date'::text);

alter table public.peshplan_state enable row level security;
alter table public.peshplan_ai_quota enable row level security;

-- The original owner policy names the production account. Use the synthetic
-- owner locally and retain the hosted per-user policy semantics for tests.
create policy peshplan_owner_only on public.peshplan_state for all to authenticated
  using ((select auth.uid()) = '00000000-0000-4000-8000-000000000001'::uuid)
  with check ((select auth.uid()) = '00000000-0000-4000-8000-000000000001'::uuid);
create policy peshplan_read_own on public.peshplan_state for select to authenticated
  using ((select auth.uid()) = user_id);
create policy peshplan_insert_own on public.peshplan_state for insert to authenticated
  with check ((select auth.uid()) = user_id and revision = 1);
create policy peshplan_update_own on public.peshplan_state for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

revoke all on public.peshplan_state, public.peshplan_ai_quota, public.peshplan_days from public, anon, authenticated, service_role;
grant select, insert, update on public.peshplan_state to authenticated;
grant select on public.peshplan_days to authenticated;
grant select, insert, update on public.peshplan_ai_quota to service_role;

revoke all on function public.peshplan_check_revision(),
  public.peshplan_ai_take_quota(uuid), public.peshplan_enforce_daily_state(),
  public.peshplan_normalise_daily_state(jsonb) from public, anon, authenticated, service_role;
grant execute on function public.peshplan_ai_take_quota(uuid) to service_role;
grant execute on function public.peshplan_enforce_daily_state(),
  public.peshplan_normalise_daily_state(jsonb) to authenticated, service_role;
