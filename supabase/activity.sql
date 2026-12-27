-- Apply once after admin-insights.sql. Re-applying does not enable tracking or reset data.
-- Session timestamps are UTC instants. Only civil boundaries depend on Europe/Zurich.
begin;
create schema if not exists atlas_activity;
revoke all on schema atlas_activity from public, anon, authenticated;
alter default privileges in schema atlas_activity revoke execute on functions from public;

-- There is no client of the old anonymous presence table. Keep its data isolated.
drop policy if exists "online_presence_select_public" on public.online_presence;
drop policy if exists "online_presence_insert_public" on public.online_presence;
drop policy if exists "online_presence_update_public" on public.online_presence;
drop policy if exists "online_presence_delete_public" on public.online_presence;
revoke all on public.online_presence from public, anon, authenticated;

create table if not exists atlas_activity.policy (
  singleton boolean primary key default true check (singleton),
  started_at timestamptz,
  deployment uuid not null default gen_random_uuid(),
  heartbeat integer not null default 30 check (heartbeat between 15 and 60),
  grace integer not null default 75 check (grace between heartbeat + 5 and 150),
  idle integer not null default 300 check (idle between grace and 600),
  session_gap integer not null default 900 check (session_gap between idle and 3600)
);
insert into atlas_activity.policy (singleton) values (true) on conflict do nothing;

create table if not exists atlas_activity.tests (
  person uuid primary key references auth.users(id) on delete cascade
);
create table if not exists atlas_activity.rounds (
  person uuid not null references auth.users(id) on delete cascade,
  round_id text not null check (length(round_id) between 1 and 220),
  catalog text not null, title text not null,
  kind text not null, mode text not null, quick text not null,
  school_year integer, content_year integer, semester text, block text, exam text,
  started_at timestamptz, completed_at timestamptz, last_at timestamptz,
  restart boolean not null default false,
  primary key (person,round_id),
  check (completed_at is null or started_at is null or completed_at >= started_at)
);
create index if not exists activity_started on atlas_activity.rounds(started_at, person);
create index if not exists activity_completed on atlas_activity.rounds(completed_at, person) where completed_at is not null;
create index if not exists activity_catalog on atlas_activity.rounds(catalog, started_at);
create index if not exists activity_last on atlas_activity.rounds(last_at);

-- Each browser document has a fresh stream. A heartbeat extends a lease in-place.
-- No table of raw heartbeats. A zero-length tombstone also covers a hide arriving first.
create table if not exists atlas_activity.spans (
  id bigint generated always as identity primary key,
  person uuid not null references auth.users(id) on delete cascade,
  stream uuid not null, seq integer not null,
  begins timestamptz not null, ends timestamptz not null,
  last_input timestamptz, last_beat timestamptz,
  closed text, area text not null, school_year integer, semester text, round_id text,
  check (begins <= ends)
);
create index if not exists activity_stream on atlas_activity.spans(person,stream,id desc);
create index if not exists activity_window on atlas_activity.spans(ends desc, begins);
create index if not exists activity_overlap on atlas_activity.spans using gist(tstzrange(begins,ends,'[)'));
create index if not exists activity_owner on atlas_activity.spans(person, ends desc);
create index if not exists activity_round on atlas_activity.spans(person,round_id) where round_id is not null;
create table if not exists atlas_activity.events (
  person uuid not null references auth.users(id) on delete cascade,
  event_id uuid not null, happened timestamptz not null,
  action text not null check (action in ('open','start','restart','resume','finish')),
  area text not null, round_id text, school_year integer, semester text,
  primary key (person,event_id)
);
create unique index if not exists activity_one_start on atlas_activity.events(person,round_id)
  where action in ('start','restart');
create unique index if not exists activity_one_finish on atlas_activity.events(person,round_id)
  where action='finish';
create index if not exists activity_timeline on atlas_activity.events(person,happened desc);
create index if not exists activity_feed on atlas_activity.events(happened desc);
create index if not exists activity_resumed on atlas_activity.events(person,round_id,happened) where action='resume';

create table if not exists atlas_activity.audit (
  id bigint generated always as identity primary key,
  actor uuid not null references auth.users(id) on delete cascade,
  target uuid references auth.users(id) on delete cascade,
  scope text not null, accessed_at timestamptz not null default now()
);
create index if not exists activity_audit_age on atlas_activity.audit(accessed_at);
create index if not exists activity_audit_actor on atlas_activity.audit(actor,accessed_at desc);
create index if not exists activity_audit_target on atlas_activity.audit(target);

alter table atlas_activity.policy enable row level security;
alter table atlas_activity.tests enable row level security;
alter table atlas_activity.rounds enable row level security;
alter table atlas_activity.spans enable row level security;
alter table atlas_activity.events enable row level security;
alter table atlas_activity.audit enable row level security;
revoke all on all tables in schema atlas_activity from public, anon, authenticated;
revoke all on all sequences in schema atlas_activity from public, anon, authenticated;

create or replace function atlas_activity.require_admin(scope_name text, target_id uuid default null)
returns void language plpgsql set search_path = '' as $$
declare actor_id uuid := auth.uid();
begin
  if actor_id is null or public.is_admin(actor_id) is not true then
    raise insufficient_privilege using message = 'Admin account required';
  end if;
  if scope_name is not null then
    insert into atlas_activity.audit(actor,target,scope)
    values(actor_id,(select id from auth.users where id=target_id),scope_name);
  end if;
end;
$$;

-- One switch per deployment. Only the database owner can activate collection.
create or replace function public.atlas_activity_config()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare cfg atlas_activity.policy;
begin
  if auth.uid() is null then raise insufficient_privilege; end if;
  select * into cfg from atlas_activity.policy;
  return jsonb_build_object('enabled', coalesce(cfg.started_at <= now(),false),
    'epoch',cfg.deployment,'since',cfg.started_at,'heartbeat',cfg.heartbeat,'idle',cfg.idle);
end;
$$;

create or replace function public.atlas_activity_test_account(person_id uuid, enabled boolean)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform atlas_activity.require_admin('test-account',person_id);
  if enabled then insert into atlas_activity.tests(person) values(person_id) on conflict do nothing;
  else delete from atlas_activity.tests where person=person_id; end if;
end;
$$;

-- Only the verified JWT identifies the writer. The tab counter orders leases, the
-- event key and logical round key independently deduplicate offline deliveries.
create or replace function public.atlas_activity_record(deployment_id uuid, batch jsonb)
returns boolean language plpgsql security definer set search_path = '' as $$
declare
  who uuid := auth.uid();
  cfg atlas_activity.policy;
  allowed_from timestamptz;
  school integer;
  term text;
  item jsonb;
  meta jsonb;
  tab uuid;
  serial integer;
  old_span atlas_activity.spans;
  previous_round atlas_activity.rounds;
  moment timestamptz;
  touched timestamptz;
  deadline timestamptz;
  event_name text;
  section text;
  rid text;
  hidden boolean;
  valid_event boolean;
begin
  if who is null then raise insufficient_privilege; end if;
  if jsonb_typeof(batch) is distinct from 'array' or jsonb_array_length(batch)>32
      or octet_length(batch::text)>49152 then raise invalid_parameter_value; end if;
  select * into cfg from atlas_activity.policy;
  if cfg.started_at is null or cfg.started_at>now() then return false; end if;
  if deployment_id is distinct from cfg.deployment then return false; end if;
  -- Serialise only our own interval edits, never lock progress, profiles or auth.
  perform pg_advisory_xact_lock(10733, hashtext(who::text));
  select greatest(cfg.started_at,now()-interval '24 hours'),
         pr.study_year, case when u.raw_user_meta_data#>>'{atlas_study_settings,semester}' in ('hs','fs')
          then u.raw_user_meta_data#>>'{atlas_study_settings,semester}' end
    into allowed_from,school,term
    from auth.users u left join public.profiles pr on pr.id=u.id where u.id=who;
  if not found then return false; end if;
  for item in select value from jsonb_array_elements(batch) loop
    if jsonb_typeof(item)<>'object' or item - array['at','input','stream','seq','area','event','key','round','hidden'] <> '{}'::jsonb
        or item->>'stream' is null or item->>'seq' is null or item->>'at' is null
        or jsonb_typeof(item->'input') is distinct from 'number'
        or jsonb_typeof(item->'at') is distinct from 'number' then
      raise invalid_parameter_value;
    end if;
    tab := (item->>'stream')::uuid;
    serial := (item->>'seq')::integer;
    moment := to_timestamp((item->>'at')::bigint/1000.0);
    -- Do not manufacture presence from future, pre-deployment or stale messages.
    if moment<allowed_from or moment>now()+interval '30 seconds' or serial<=0 then continue; end if;
    moment := least(moment,now());
    touched := least(moment,to_timestamp((item->>'input')::bigint/1000.0));
    section := item->>'area';
    if section is null or section not in ('home','exercises','past','training','progress','documents','quiz','result','other') then
      raise invalid_parameter_value;
    end if;
    hidden := coalesce((item->>'hidden')::boolean,false);
    event_name := item->>'event';
    valid_event := event_name is not null;
    if valid_event and (event_name not in ('open','start','restart','resume','finish') or hidden or item->>'key' is null) then
      raise invalid_parameter_value;
    end if;
    meta := item->'round';
    rid := meta->>'id';
    if item ? 'round' then
      if jsonb_typeof(meta) is distinct from 'object' or jsonb_typeof(meta->'id') is distinct from 'string'
          or jsonb_typeof(meta->'catalog') is distinct from 'string' or jsonb_typeof(meta->'title') is distinct from 'string'
          or nullif(trim(meta->>'title'),'') is null or nullif(trim(meta->>'catalog'),'') is null
          or meta->>'mode' is null or meta->>'kind' is null or meta->>'quick' is null
          or rid !~ '^[a-zA-Z0-9_:%.-]{1,220}$' or meta->>'catalog' is null
          or length(meta->>'catalog') not between 1 and 180 or length(meta->>'title') not between 1 and 160
          or meta - array['id','catalog','title','year','semester','block','exam','kind','mode','quick'] <> '{}'::jsonb
          or meta->>'kind' not in ('questions','past','self','practice','daily')
          or meta->>'mode' not in ('training','exam','review')
          or meta->>'quick' not in ('','single','random','wrong','marked','adaptive','unseen','weak')
          or meta->>'year' !~ '^[1-6]$' or meta->>'semester' not in ('hs','fs')
          or meta->>'block' !~ '^((j2-)?block[1-9]|j3-block([1-8]|9[ab]|10)|mixed)$' or meta->>'exam' !~ '^(eMC[1-4]|EKP)$' then
        raise invalid_parameter_value;
      end if;
      select * into previous_round from atlas_activity.rounds where person=who and round_id=rid;
      if not found then
        insert into atlas_activity.rounds(person,round_id,catalog,title,school_year,content_year,semester,block,exam,
          kind,mode,quick,started_at,completed_at,last_at,restart)
        values(who,rid,meta->>'catalog',meta->>'title',school,(meta->>'year')::integer,coalesce(meta->>'semester',term),
          meta->>'block',meta->>'exam',meta->>'kind',meta->>'mode',meta->>'quick',
          case when event_name in ('start','restart') then moment end,case when event_name='finish' then moment end,
          moment,coalesce(event_name='restart',false));
      elsif previous_round.catalog<>meta->>'catalog' or previous_round.mode<>meta->>'mode' then
        continue;
      elsif event_name in ('start','restart') then
        if previous_round.started_at is not null or previous_round.completed_at < moment then valid_event:=false;
        else
          update atlas_activity.rounds set started_at=moment,restart=event_name='restart',last_at=greatest(last_at,moment)
          where person=who and round_id=rid;
        end if;
      elsif event_name='finish' then
        if previous_round.completed_at is not null or previous_round.started_at>moment then valid_event:=false;
        else
          update atlas_activity.rounds set completed_at=moment,last_at=greatest(last_at,moment)
          where person=who and round_id=rid;
        end if;
      elsif event_name='resume' then
        if previous_round.completed_at<=moment or previous_round.started_at>moment then valid_event:=false;
        else
          update atlas_activity.rounds set last_at=moment where person=who and round_id=rid and (last_at is null or last_at<moment);
        end if;
      end if;
    elsif event_name in ('start','restart','resume','finish') then
      raise invalid_parameter_value;
    end if;
    if valid_event then
      insert into atlas_activity.events(person,event_id,happened,action,area,round_id,school_year,semester)
        values(who,(item->>'key')::uuid,moment,event_name,section,rid,school,term) on conflict do nothing;
    end if;

    -- An old delivery may fill an event gap, never extend a live lease over a network gap.
    select * into old_span from atlas_activity.spans where person=who and stream=tab order by id desc limit 1;
    if old_span.seq>=serial or old_span.last_beat>moment then continue; end if;
    deadline := least(moment + make_interval(secs=>cfg.grace),touched + make_interval(secs=>cfg.idle));
    if item->>'input' is null or touched<allowed_from or deadline<=moment or event_name='finish' then hidden:=true; end if;
    if old_span.id is not null and old_span.closed is null and old_span.ends>=moment then
      if hidden or old_span.area<>section or old_span.round_id is distinct from rid then
        update atlas_activity.spans set ends=moment, last_beat=moment,seq=serial,
          last_input=greatest(last_input,touched),closed=case when hidden then 'hidden' else 'change' end
          where id=old_span.id;
        if hidden then continue; end if;
      else
        update atlas_activity.spans set ends=deadline,last_beat=moment,seq=serial,last_input=greatest(last_input,touched)
          where id=old_span.id;
        continue;
      end if;
    end if;
    insert into atlas_activity.spans(person,stream,seq,begins,ends,last_beat,last_input,closed,area,school_year,semester,round_id)
      values(who,tab,serial,moment,case when hidden then moment else deadline end,moment,touched,
        case when hidden then 'hidden' end,section,school,term,rid);
  end loop;
  return true;
end;
$$;

create or replace function atlas_activity.purge()
returns void language plpgsql set search_path = '' as $$
declare cut timestamptz := now() - interval '720 hours';
begin
  delete from atlas_activity.audit where accessed_at<=cut;
  delete from atlas_activity.events where happened<=cut;
  delete from atlas_activity.spans where ends<=cut;
  update atlas_activity.spans set begins=greatest(begins,cut),
    last_input=case when last_input>cut then last_input end, last_beat=case when last_beat>cut then last_beat end
    where (begins<cut or last_input<=cut or last_beat<=cut) and ends>cut;
  delete from atlas_activity.rounds r where (last_at<=cut or last_at is null)
    and not exists (select 1 from atlas_activity.spans s where s.person=r.person and s.round_id=r.round_id);
  update atlas_activity.rounds set last_at=null where last_at<=cut;
  update atlas_activity.rounds set started_at=null,restart=false where started_at<=cut;
  update atlas_activity.rounds set completed_at=null where completed_at<=cut;
end;
$$;

revoke all on function public.atlas_activity_record(uuid,jsonb), public.atlas_activity_config(),
  public.atlas_activity_test_account(uuid,boolean) from public,anon,authenticated;
grant execute on function public.atlas_activity_record(uuid,jsonb), public.atlas_activity_config(),
  public.atlas_activity_test_account(uuid,boolean) to authenticated;
revoke all on all functions in schema atlas_activity from public, anon, authenticated;

-- Apply in Supabase with the same extension as download-history.sql.
create extension if not exists pg_cron with schema pg_catalog;
select cron.schedule('atlas-activity-retention','*/15 * * * *',$job$select atlas_activity.purge()$job$);
commit;
