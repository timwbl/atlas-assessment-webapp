-- Run after activity.sql. Private helpers are accessible only through checked, bounded RPCs.
begin;

create or replace function atlas_activity.accounts(f jsonb)
returns table(person uuid, name text, school integer, registered timestamptz, signed_in timestamptz)
language sql stable as $$
  select u.id, coalesce(nullif(trim(p.display_name),''),nullif(trim(u.raw_user_meta_data->>'name'),''),'Konto ohne Namen'),
    p.study_year,u.created_at,u.last_sign_in_at
  from auth.users u left join public.profiles p on p.id=u.id
  where (coalesce(f->>'includeStaff','false')='true' or (coalesce(p.role,'student')<>'admin'
      and not exists (select 1 from atlas_activity.tests t where t.person=u.id)))
    and (f->>'year' is null or f->>'year'=coalesce(p.study_year::text,'unknown'))
$$;

create or replace function atlas_activity.matches(f jsonb, term text, b text, k text, m text, q text, x text, cat text, title text)
returns boolean language sql immutable parallel safe as $$
  select (f->>'semester' is null or f->>'semester'=term)
     and (f->>'block' is null or f->>'block'=b)
     and (f->>'kind' is null or f->>'kind'=k or (f->>'kind'='random' and q='random'))
     and (f->>'format' is null or f->>'format'=k)
     and (f->>'mode' is null or f->>'mode'=m)
     and (f->>'exam' is null or f->>'exam'=x)
     and (f->>'catalog' is null or f->>'catalog'=cat)
     and (f->>'exercise' is null or strpos(lower(title),lower(left(f->>'exercise',100)))>0)
$$;

-- For a content filter, registrations mean registrations of accounts which used
-- that content in the selected window. All other account counts use the same base.
create or replace function atlas_activity.slices(f jsonb, lo timestamptz, hi timestamptz, target uuid default null)
returns table(person uuid, school integer, a timestamptz, b timestamptz, confirmed timestamptz,
              area text, round_id text, title text, kind text, mode text, quick text, block text, exam text, catalog text)
language sql stable as $$
  select s.person, u.school, greatest(lo,s.begins), least(hi,s.ends), s.last_input, s.area, s.round_id,
    r.title, r.kind, r.mode, r.quick, r.block, r.exam, r.catalog
  from atlas_activity.spans s join atlas_activity.accounts(f) u on u.person=s.person
  left join atlas_activity.rounds r on r.person=s.person and r.round_id=s.round_id
  where s.ends>lo and s.begins<hi and s.ends>s.begins and hi>lo
    and (target is null or s.person=target)
    and atlas_activity.matches(f,coalesce(r.semester,s.semester),r.block,r.kind,r.mode,r.quick,r.exam,r.catalog,r.title)
$$;

-- Keep this set-producing function as its own query. Applying another start
-- predicate in the caller must not cause a per-row rescan of account filters.
create or replace function atlas_activity.runs(f jsonb, lo timestamptz, hi timestamptz, target uuid default null)
returns setof atlas_activity.rounds language sql stable set search_path='' as $$
  select r.* from atlas_activity.rounds r join atlas_activity.accounts(f) u on u.person=r.person
  where (target is null or r.person=target)
    and ((r.started_at>=lo and r.started_at<hi) or (r.completed_at>=lo and r.completed_at<hi))
    and atlas_activity.matches(f,r.semester,r.block,r.kind,r.mode,r.quick,r.exam,r.catalog,r.title)
$$;

-- Merge all tabs/devices before counting. A session may contain several disjoint
-- ranges, its duration never includes time in the gaps between those ranges.
create or replace function atlas_activity.merged(f jsonb, lo timestamptz, hi timestamptz, target uuid default null)
returns table(person uuid,a timestamptz,b timestamptz) language sql stable as $$
  select t.person,lower(piece),upper(piece) from (
    select s.person,range_agg(tstzrange(s.a,s.b,'[)')) as pieces
    from atlas_activity.slices(f,lo,hi,target) s group by s.person
  ) t cross join lateral unnest(t.pieces) as piece
$$;

create or replace function atlas_activity.sessions(f jsonb, lo timestamptz, hi timestamptz, target uuid default null)
returns table(person uuid, a timestamptz, b timestamptz, seconds numeric)
language sql stable as $$
  with breaks as (
    select *,case when a-lag(b) over(partition by person order by a)>=
      make_interval(secs=>(select session_gap from atlas_activity.policy)) then 1 else 0 end as split
    from atlas_activity.merged(f,lo,hi,target)
  ), grouped as (
    select *,sum(split) over(partition by person order by a) as nr from breaks
  )
  select person,min(a),max(b),sum(extract(epoch from b-a)) from grouped group by person,nr
$$;

-- All upper bounds are exclusive. The civil shift truncates the preceding period
-- at the same local time of day, even when midnight is 23 or 25 hours away.
create or replace function atlas_activity.bounds(f jsonb, clock_at timestamptz)
returns table(lo timestamptz,hi timestamptz,prev_lo timestamptz,prev_hi timestamptz,
              coverage timestamptz,days integer,day_start timestamptz,week_start timestamptz,month_start timestamptz)
language plpgsql stable set search_path='' as $$
declare
  zone constant text := 'Europe/Zurich';
  today date := (clock_at at time zone zone)::date;
  d1 date;
  d2 date;
begin
  d2:=case f->>'period' when 'yesterday' then today-1 when 'custom' then (f->>'end')::date else today end;
  d1:=case f->>'period' when 'custom' then (f->>'start')::date when 'week' then d2-6 when 'month' then d2-29 else d2 end;
  if d1 is null or d2 is null or d2<d1 or d2>today or d1<today-30 or d2-d1>30 then raise invalid_parameter_value; end if;
  days:=d2-d1+1;
  lo:=d1::timestamp at time zone zone;
  hi:=least(clock_at,(d2+1)::timestamp at time zone zone);
  prev_lo:=(d1-days)::timestamp at time zone zone;
  prev_hi:=((hi at time zone zone)-make_interval(days=>days)) at time zone zone;
  day_start:=d2::timestamp at time zone zone;
  week_start:=(d2-6)::timestamp at time zone zone;
  month_start:=(d2-29)::timestamp at time zone zone;
  select case when started_at<=clock_at then greatest(started_at,clock_at-interval '720 hours') end
    into coverage from atlas_activity.policy;
  return next;
end;
$$;

-- Four-hour labels stay at 00/04/08/... local time on both DST transitions.
-- Use UTC for shorter bins so the two 02:00 hours never collapse in the chart.
create or replace function atlas_activity.bucket(t timestamptz, origin timestamptz, seconds integer)
returns timestamptz language sql immutable parallel safe as $$
  select case when seconds=14400 then
    date_bin(interval '4 hours',t at time zone 'Europe/Zurich',origin at time zone 'Europe/Zurich') at time zone 'Europe/Zurich'
    else date_bin(make_interval(secs=>seconds),t,origin) end
$$;

-- A single sweep of signed endpoints gives the true maximum. Include zero-net
-- changes because the people at the peak can change without changing the count.
create or replace function atlas_activity.series(f jsonb, lo timestamptz, hi timestamptz, first_at timestamptz, step_s integer)
returns jsonb language sql stable set search_path='' as $$
  with config as (
    select make_interval(secs=>least(3600,step_s)) as stride,greatest(lo,first_at) as start_at,
      (f ?| array['semester','block','kind','mode','exam','catalog','exercise','format']) as contextual
  ), buckets as (
    select min(x) as a,least(max(x+stride),hi) as b from config,
      generate_series(lo,hi-interval '1 microsecond',stride) x group by atlas_activity.bucket(x,lo,step_s)
  ), spans as materialized (
    select * from atlas_activity.merged(f,greatest(lo,first_at),hi)
  ), eligible as materialized (
    select u.person,u.registered from atlas_activity.accounts(f) u,config
      where not contextual or u.person in (select s.person from spans s)
  ), changes as (
    select t,sum(d) as delta from (
      select a t,1 d from spans union all select b,-1 from spans
    ) endpoints group by t
  ), levels as (
    select t,lead(t) over(order by t) as stop,sum(delta) over(order by t) as n from changes
  ), peaks as (
    select distinct on (atlas_activity.bucket(x,lo,step_s)) atlas_activity.bucket(x,lo,step_s) as bucket,n,t,stop
    from levels,config,generate_series(date_bin(stride,t,lo),stop-interval '1 microsecond',stride) x
    where n>0 order by atlas_activity.bucket(x,lo,step_s),n desc,t
  ), people as (
    select atlas_activity.bucket(x,lo,step_s) as bucket,count(distinct person) as n from spans,config,
      generate_series(date_bin(stride,a,lo),b-interval '1 microsecond',stride) x group by 1
  ), runs as materialized (
    select started_at,completed_at from atlas_activity.runs(f,greatest(lo,first_at),hi)
  ), exercises as (
    select atlas_activity.bucket(m,lo,step_s) as x,count(*) filter(where is_start) as starts,count(*) filter(where not is_start) as finishes
    from runs,config,lateral (values (started_at,true),(completed_at,false)) fields(m,is_start)
    where m>=start_at and m<hi group by 1
  ), joined as (
    select atlas_activity.bucket(registered,lo,step_s) as x,count(*) as n from eligible,config
    where registered>=lo and registered<hi group by 1
  ), chart as (
    select b.a,b.b,b.b>first_at as known,b.a<first_at as partial,
      p.n as peak,case when p.t is not null then greatest(p.t,b.a) end as peak_at,
      case when p.stop is not null then least(p.stop,b.b) end as peak_end,users.n as active,
      e.starts,e.finishes,j.n as registrations
    from buckets b left join peaks p on p.bucket=b.a left join people users on users.bucket=b.a
    left join exercises e on e.x=b.a left join joined j on j.x=b.a
  )
  select jsonb_build_object(
    'lo',lo,'hi',hi,'partial',lo<first_at,
    'peak',(select jsonb_build_object('value',n,'at',t,'end',stop) from levels where n>0 order by n desc,t limit 1),
    'active',case when hi>first_at then (select count(distinct person) from spans) end,
    'starts',case when hi>first_at then (select count(*) from runs where started_at>=greatest(lo,first_at) and started_at<hi) end,
    'finishes',case when hi>first_at then (select count(*) from runs where completed_at>=greatest(lo,first_at) and completed_at<hi) end,
    'registrations',(select count(*) from eligible where registered>=lo and registered<hi),
    'points',coalesce((select jsonb_agg(jsonb_build_object('at',a,'end',b,'partial',partial,
      'concurrent',case when known then coalesce(peak,0) end,'peakAt',peak_at,'peakEnd',peak_end,
      'active',case when known then coalesce(active,0) end,'starts',case when known then coalesce(starts,0) end,
      'finishes',case when known then coalesce(finishes,0) end,
      'registrations',case when known or not (select contextual from config) then coalesce(registrations,0) end)
      order by a) from chart),'[]'::jsonb))
$$;

-- The UTC grid produces 23/25 hours on DST days. The repeated local hour is
-- one comparable weekday, with its actual elapsed time as the denominator.
create or replace function atlas_activity.heat(f jsonb,lo timestamptz,hi timestamptz,first_at timestamptz)
returns jsonb language sql stable set search_path='' as $$
  with hours as (
    select x as bucket,(x at time zone 'Europe/Zurich')::date as day,
        extract(isodow from x at time zone 'Europe/Zurich')::int as dow,
        extract(hour from x at time zone 'Europe/Zurich')::int as hr,
        greatest(first_at,x) as a, least(hi,x+interval '1 hour') as b
      from generate_series(lo,hi-interval '1 microsecond',interval '1 hour') x
  ), use_by_hour as (
    select s.person,x as bucket,extract(epoch from least(s.b,x+interval '1 hour')-greatest(s.a,x)) as seconds
    from atlas_activity.merged(f,greatest(lo,first_at),hi) s,
      generate_series(date_bin(interval '1 hour',s.a,lo),s.b-interval '1 microsecond',interval '1 hour') x
  ), people as (
    select h.day,h.hr,count(distinct u.person) as people,sum(seconds) as used
      from hours h join use_by_hour u using(bucket) group by h.day,h.hr
  ), starts as (
    select date_bin(interval '1 hour',started_at,lo) as bucket,count(*) as n
      from atlas_activity.runs(f,greatest(lo,first_at),hi) where started_at>=greatest(lo,first_at) and started_at<hi group by 1
  ), per_day as (
    select day,dow,hr,sum(greatest(0,extract(epoch from b-a))) as seconds,
      bool_or(a<>h.bucket or b<h.bucket+interval '1 hour') as partial,coalesce(sum(s.n),0) as started
    from hours h left join starts s using(bucket) group by day,dow,hr
  ), cells as (
    select dow,hr,count(*) filter(where seconds>0) as samples,
      bool_or(partial) or count(*) < (select count(distinct day) from hours d where d.dow=h.dow) as incomplete,
      coalesce(sum(used),0)/nullif(sum(seconds),0) as concurrent,
      avg(coalesce(people,0)) filter(where seconds>0) as active,
      avg(started) filter(where seconds>0) as starts
    from per_day h left join people using(day,hr) group by dow,hr
  )
  select coalesce(jsonb_agg(jsonb_build_object('day',dow,'hour',hr,'samples',samples,'partial',incomplete,
    'concurrent',round(concurrent,3),'active',round(active,3),'starts',round(starts,3)) order by dow,hr),'[]'::jsonb)
  from cells where samples>0
$$;

-- Shared counts for the six headline links and their comparison windows.
create or replace function atlas_activity.headline(f jsonb, clock_at timestamptz, start_at timestamptz)
returns jsonb language sql stable set search_path='' as $$
  with params as (select * from atlas_activity.bounds(f,clock_at)), periods as (
    select day_start d,week_start w,hi h,
      ((day_start at time zone 'Europe/Zurich')-interval '1 day') at time zone 'Europe/Zurich' pd,
      ((hi at time zone 'Europe/Zurich')-interval '1 day') at time zone 'Europe/Zurich' ph,
      ((week_start at time zone 'Europe/Zurich')-interval '7 days') at time zone 'Europe/Zurich' pw,
      ((hi at time zone 'Europe/Zurich')-interval '7 days') at time zone 'Europe/Zurich' pwh
    from params
  ), n as (
    select count(distinct person) filter(where b>d and a<h) as today,
      count(distinct person) filter(where b>pd and a<ph) as yesterday,
      count(distinct person) filter(where b>w and a<h) as week,
      count(distinct person) filter(where b>pw and a<pwh) as previous_week
    from periods, lateral atlas_activity.slices(f,greatest(pw,start_at),h)
  )
  select jsonb_build_object(
    'now',(select count(distinct person) from atlas_activity.slices(f,clock_at,clock_at+interval '1 microsecond')),
    'dayStart',d,'weekStart',w,
    'day',case when h>start_at then today end,'dayPartial',d<start_at,
    'priorDay',case when pd>=start_at then yesterday end,
    'week',case when h>start_at then week end,'weekPartial',w<start_at,
    'priorWeek',case when pw>=start_at then previous_week end)
  from n,periods
$$;

create or replace function atlas_activity.insights(f jsonb,lo timestamptz,hi timestamptz,first_at timestamptz)
returns jsonb language sql stable set search_path='' as $$
  with bounds as (
    select greatest(first_at,lo) as start_at,
      (f ?| array['semester','block','kind','mode','exam','catalog','exercise','format']) as contextual
  ), use_spans as materialized (
    select person,school,a,b,block,exam,kind from atlas_activity.slices(f,greatest(lo,first_at),hi)
  ), who as (
    select distinct person from use_spans
  ), eligible as materialized (
    select u.* from atlas_activity.accounts(f) u,bounds where not contextual or u.person in (select person from who)
  ), study as (
    select 'year' k,coalesce(s.school::text,'unknown') label,count(distinct s.person) n from use_spans s group by 2
    union all select 'block',s.block,count(distinct s.person) from use_spans s where s.block is not null group by 2
    union all select 'exam',s.exam,count(distinct s.person) from use_spans s where s.exam is not null group by 2
    union all select 'kind',s.kind,count(distinct s.person) from use_spans s where s.kind is not null group by 2
  ), durations as (
    select avg(seconds) avg_s,percentile_cont(0.5) within group(order by seconds) median_s,count(*) sessions
    from atlas_activity.sessions(f,greatest(lo,first_at),hi)
  ), cohort as materialized (
    select r.catalog,r.title,r.kind,r.completed_at from atlas_activity.runs(f,greatest(lo,first_at),hi) r
    where r.started_at>=greatest(lo,first_at) and r.started_at<hi
  ), ranking as (
    select catalog,max(title) title,kind,count(*) starts,count(completed_at) finishes
    from cohort group by catalog,kind order by starts desc, title,catalog limit 12
  ), days as (
    select day::date as local_day,day at time zone 'Europe/Zurich' as a,
      least(hi,(day+interval '1 day') at time zone 'Europe/Zurich') as b
    from generate_series(date_trunc('day',lo at time zone 'Europe/Zurich'),
      date_trunc('day',(hi-interval '1 microsecond') at time zone 'Europe/Zurich'),interval '1 day') day
  ), per_day as (
    select distinct person,x::date as day from use_spans,
      generate_series(date_trunc('day',a at time zone 'Europe/Zurich'),
        date_trunc('day',(b-interval '1 microsecond') at time zone 'Europe/Zurich'),interval '1 day') x
  ), evolution as (
    select local_day,a,b,case when b>first_at then (select count(*) from per_day where day=local_day) end as active,
      (select count(*) from eligible e where registered<b) registered from days
  ), visits as (
    select person,count(*) as days from per_day group by person
  ), returning_people as (
    select person from visits where days>=2
    union select distinct s.person from atlas_activity.slices(f,first_at,lo) s join who using(person)

  )
  select jsonb_build_object(
    'mean',round(avg_s),'median',round(median_s::numeric),'sessions',sessions,
    'cohort',(select count(*) from cohort),'closed',(select count(completed_at) from cohort),
    'regular',(select count(*) from visits where days>=3),
    'returning',(select count(*) from returning_people),
    'accounts',(select count(*) from eligible where registered<hi),
    'new',(select count(*) from eligible e join who using(person) where registered>=lo and registered<hi),
    'groups',coalesce((select jsonb_agg(jsonb_build_object('by',k,'label',label,'n',n) order by k,n desc,label) from study),'[]'::jsonb),
    'popular',coalesce((select jsonb_agg(jsonb_build_object('id',catalog,'title',title,'kind',kind,'starts',starts,
      'finishes',finishes) order by starts desc,title,catalog) from ranking),'[]'::jsonb),
    'daily',coalesce((select jsonb_agg(jsonb_build_object('day',local_day,'at',a,'end',b,'active',active,
      'partial',a<first_at,'registered',registered) order by local_day) from evolution),'[]'::jsonb)
  ) from durations
$$;

create or replace function atlas_activity.timeline(f jsonb,lo timestamptz,hi timestamptz,target uuid,
  page_no integer,page_size integer,with_ends boolean)
returns jsonb language sql stable set search_path='' as $$
  with activity as (
    select e.person,e.event_id::text as id,e.happened as at,e.action,e.area,r.title,r.kind,r.mode,r.quick
    from atlas_activity.events e left join atlas_activity.rounds r on r.person=e.person and r.round_id=e.round_id
    where e.happened>=lo and e.happened<hi and (target is null or e.person=target)
      and atlas_activity.matches(f,coalesce(r.semester,e.semester),r.block,r.kind,r.mode,r.quick,r.exam,r.catalog,r.title)
    union all
    select target, 'end-'||extract(epoch from b)::text,b,'estimated',null,null,null,null,null
    from atlas_activity.sessions(f,lo,now(),target)
    where with_ends and target is not null and b<hi and b+make_interval(secs=>(select session_gap from atlas_activity.policy))<=now()
  ), part as (
    select a.*,u.name from activity a join atlas_activity.accounts(f) u using(person)
      where f->>'profileHour' is null or extract(hour from a.at at time zone 'Europe/Zurich')=(f->>'profileHour')::integer
      order by at desc,(action='estimated') desc,id desc limit page_size+1 offset page_no*page_size
  )
  select jsonb_build_object('more',(select count(*)>page_size from part),
    'items',coalesce((select jsonb_agg(jsonb_build_object('person',person,'name',name,'id',id,'at',at,
      'event',action,'area',area,'title',title,'kind',kind,'mode',mode,'quick',quick) order by at desc,(action='estimated') desc,id desc)
      from (select * from part order by at desc,(action='estimated') desc,id desc limit page_size) p),'[]'::jsonb))
$$;

-- One live row per account. Only load the current session for people on the
-- requested page. Range queries for earlier days use the history view.
create or replace function atlas_activity.live(f jsonb,cut timestamptz,clock_at timestamptz,target uuid,page_no integer)
returns jsonb language sql stable set search_path='' as $$
  with latest as materialized (
    select distinct on (s.person) s.person,s.school,s.a,s.b,case when s.confirmed>=cut then s.confirmed end confirmed,s.area,s.title,s.kind,s.mode,s.quick,
      s.block,s.exam,
      case when s.b>clock_at then 'active'
        when clock_at-s.b<make_interval(secs=>(select session_gap from atlas_activity.policy)) then 'idle'
        else 'recent' end as status
    from atlas_activity.slices(f,case when target is null then greatest(cut,clock_at-interval '24 hours') else cut end,
      clock_at+interval '1 microsecond',target) s
    order by s.person,(s.b>clock_at) desc,s.confirmed desc nulls last,s.b desc,s.a desc
  ), filtered as (
    select l.*,u.name from latest l join atlas_activity.accounts(f) u using(person)
    where target is not null or l.status=coalesce(f->>'status','active')
  ), part as (
    select * from filtered order by lower(name),person limit 25 offset page_no*25
  )
  select jsonb_build_object(
    'counts',jsonb_build_object('active',(select count(*) from latest where status='active'),
      'idle',(select count(*) from latest where status='idle'),'recent',(select count(*) from latest where status='recent')),
    'total',(select count(*) from filtered),
    'items',coalesce((select jsonb_agg(jsonb_build_object('id',p.person,'name',p.name,'year',p.school,
      'area',p.area,'title',p.title,'kind',p.kind,'mode',p.mode,'quick',p.quick,'block',p.block,'exam',p.exam,
      'since',coalesce(last.a,p.a),'last',p.confirmed,'seconds',round(coalesce(last.seconds,0)),'status',p.status)
      order by lower(p.name),p.person)
      from part p left join lateral (
        select a,seconds from atlas_activity.sessions(f,cut,clock_at,p.person) order by b desc limit 1
      ) last on true),'[]'::jsonb))
$$;

-- Click-through pages. A peak is an instant within a true overlap, not the
-- union of an hour. Heat cells are grouped by local day before deduplication.
create or replace function atlas_activity.details(f jsonb,lo timestamptz,hi timestamptz,cut timestamptz,page_no integer)
returns jsonb language sql stable set search_path='' as $$
  with dates as materialized (
    select lo as a,hi as b,null::date as day where f->>'hour' is null
    union all select greatest(lo,x),least(x+interval '1 hour',hi),(x at time zone 'Europe/Zurich')::date
    from generate_series(date_trunc('hour',lo at time zone 'UTC') at time zone 'UTC',hi-interval '1 microsecond',interval '1 hour') x
    where extract(isodow from x at time zone 'Europe/Zurich')=(f->>'weekday')::integer
      and extract(hour from x at time zone 'Europe/Zurich')=(f->>'hour')::integer
  ), users as materialized (select * from atlas_activity.accounts(f)),
  people as (
    select distinct on (s.person,d.day) s.person,d.day,null::text as rid,s.a as at,s.area,s.title,s.kind,s.mode,s.quick,s.block,s.exam
      from dates d cross join lateral atlas_activity.slices(f,greatest(d.a,cut),d.b) s
      where f->>'metric' in ('active','concurrent')
      order by s.person,d.day,s.a desc,s.confirmed desc nulls last
  ), exercise as (
    select r.person,d.day,r.round_id as rid,case when f->>'metric'='starts' then r.started_at else r.completed_at end as at,
      'quiz',r.title,r.kind,r.mode,r.quick,r.block,r.exam
      from dates d cross join lateral atlas_activity.runs(f,greatest(d.a,cut),d.b) r
      where (f->>'metric'='starts' and r.started_at>=greatest(cut,d.a) and r.started_at<d.b)
        or (f->>'metric'='finishes' and r.completed_at>=greatest(cut,d.a) and r.completed_at<d.b)
  ), registrations as (
    select u.person,null::date,null::text,registered,'account',null,null,null,null,null,null from users u
      where f->>'metric'='registrations' and registered>=lo and registered<hi
        and (not (f ?| array['semester','block','kind','mode','exam','catalog','exercise','format'])
          or u.person in (select s.person from atlas_activity.slices(f,
            greatest(cut,(f->>'baseStart')::timestamptz),least(now(),(f->>'baseEnd')::timestamptz)) s))
  ), rows as materialized (
    select * from people union all select * from exercise union all select * from registrations
  ), part as (
    select r.*,u.name,u.school from rows r join users u using(person)
      order by r.at desc,r.person,r.rid limit 25 offset page_no*25
  )
  select jsonb_build_object('total',(select count(*) from rows),'items',coalesce((select jsonb_agg(jsonb_build_object(
    'id',p.person,'name',p.name,'year',p.school,'at',p.at,'area',p.area,'title',p.title,'kind',p.kind,
    'mode',p.mode,'quick',p.quick,'block',p.block,'exam',p.exam,'roundId',p.rid,
    'started',case when r.started_at>=cut then r.started_at end,'completed',case when r.completed_at>=cut then r.completed_at end,
    'restart',r.started_at>=cut and r.restart,'catalog',r.catalog,
    'resumes',info.resumes,'seconds',info.seconds)
    order by p.at desc,p.person,p.rid) from part p
    left join atlas_activity.rounds r on p.rid=r.round_id and p.person=r.person
    left join lateral (
      select (select count(*) from atlas_activity.events e where e.person=p.person and e.round_id=p.rid
        and e.action='resume' and e.happened>=cut) as resumes,
        (select round(sum(extract(epoch from upper(piece)-lower(piece)))) from (
          select range_agg(tstzrange(greatest(s.begins,cut),least(s.ends,coalesce(r.completed_at,now()),now()),'[)')) pieces
          from atlas_activity.spans s where s.person=p.person and s.round_id=p.rid
            and s.ends>cut and s.begins<least(now(),coalesce(r.completed_at,now()))
        ) ranges,lateral unnest(pieces) piece) as seconds
    ) info on p.rid is not null),'[]'::jsonb))
$$;

-- Earlier, saved attempts supply dates only. Never project the answer JSON or
-- derive presence, active time, continuity or past peaks from a progress sync.
create or replace function atlas_activity.attempt_time(t text)
returns timestamptz language plpgsql immutable strict set search_path='' as $$
declare parsed timestamptz;
begin
  if t !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}\.[0-9]{3}Z$' then return null; end if;
  parsed:=t::timestamptz;
  if to_char(parsed at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')<>t then return null; end if;
  return parsed;
exception when invalid_datetime_format or datetime_field_overflow then return null;
end;
$$;

create or replace function atlas_activity.legacy_attempts(target uuid,lo timestamptz,hi timestamptz)
returns jsonb language sql stable set search_path='' as $$
  with saved as (
    select p.assessment_id,attempt->>'id' rid,atlas_activity.attempt_time(attempt->>'startedAt') started,
      atlas_activity.attempt_time(attempt->>'completedAt') done
      from public.user_progress p cross join lateral jsonb_array_elements(
        case when jsonb_typeof(p.progress->'attempts')='array' then p.progress->'attempts' else '[]'::jsonb end
      ) attempt where p.user_id=target and attempt->>'assessmentId'=p.assessment_id
  ), valid as (
    select distinct on (rid) assessment_id,rid,started,done from saved
    where nullif(rid,'') is not null and started<=done and started>=now()-interval '720 hours'
      and done>=lo and done<hi and done<(select started_at from atlas_activity.policy)
      order by rid,done
  ), open_rounds as (
    select p.assessment_id, 'saved-'||p.assessment_id rid,
        atlas_activity.attempt_time(p.progress#>>'{activeSession,startedAt}') started, null::timestamptz done
    from public.user_progress p
    where p.user_id=target and p.progress#>>'{activeSession,assessmentId}'=p.assessment_id
  ), identified as (
    select * from valid
    union all select * from open_rounds where started>=greatest(lo,now()-interval '720 hours')
      and started<least(hi,(select started_at from atlas_activity.policy))
  )
  select coalesce(jsonb_agg(jsonb_build_object('id',rid,'catalog',assessment_id,'started',started,'completed',done)
    order by coalesce(done,started) desc),'[]'::jsonb)
  from (select * from identified order by coalesce(done,started) desc limit 8) p
$$;

create or replace function atlas_activity.profile(f jsonb,lo timestamptz,hi timestamptz,cut timestamptz,target uuid)
returns jsonb language sql stable set search_path='' as $$
  with spans as materialized (
    select * from atlas_activity.slices(f,greatest(lo,cut),hi,target)
  ), intervals as materialized (
    select * from atlas_activity.merged(f,greatest(lo,cut),hi,target)
  ), summary as (
    select count(*) sessions,coalesce(sum(seconds),0) total from atlas_activity.sessions(f,greatest(lo,cut),hi,target)
  ), area_intervals as (
    select case when kind='questions' then 'exercises' else coalesce(kind,area) end area,
      range_agg(tstzrange(a,b,'[)')) pieces from spans group by 1
  ), areas as (
    select area,round(sum(extract(epoch from upper(piece)-lower(piece)))) seconds
      from area_intervals,lateral unnest(pieces) piece group by area order by seconds desc,area limit 5
  ), hours as (
    select x as bucket,extract(epoch from least(b,x+interval '1 hour')-greatest(a,x)) as seconds
    from intervals,generate_series(date_bin(interval '1 hour',a,lo),b-interval '1 microsecond',interval '1 hour') x
  ), days as (
    select (bucket at time zone 'Europe/Zurich')::date as day,sum(seconds) seconds from hours group by 1
  ), typical as (
    select extract(hour from bucket at time zone 'Europe/Zurich')::int as hour,sum(seconds) as seconds from hours group by 1
  ), runs as (
    select * from atlas_activity.runs(f,greatest(lo,cut),hi,target)
  ), years as (
    select date_trunc('day',lo at time zone 'Europe/Zurich') as d1,
      date_trunc('day',(hi-interval '1 microsecond') at time zone 'Europe/Zurich') as d2
  ), calendar as (
    select day::date as day,day at time zone 'Europe/Zurich' as begins,
      least(hi,(day+interval '1 day') at time zone 'Europe/Zurich') as ends
    from years,generate_series(d1,d2,interval '1 day') day
  )
  select jsonb_build_object('id',target,'lastSignIn',u.last_sign_in_at,'test',exists(select 1 from atlas_activity.tests where person=target),
    'current',atlas_activity.live(f,cut,now(),target,0)#>'{items,0}',
    'days',(select count(*) from days),'sessions',sessions,'seconds',round(total),
    'learning',(select round(sum(extract(epoch from upper(piece)-lower(piece)))) from
       (select range_agg(tstzrange(a,b,'[)')) pieces from spans where round_id is not null) t,lateral unnest(pieces) piece),
    'starts',(select count(*) from runs where started_at>=greatest(lo,cut) and started_at<hi),
    'finishes',(select count(*) from runs where completed_at>=greatest(lo,cut) and completed_at<hi),
    'calendar',coalesce((select jsonb_agg(jsonb_build_object('day',c.day,'at',begins,'end',ends,
      'seconds',case when ends>cut then round(coalesce(d.seconds,0)) end,'partial',begins<cut) order by c.day)
      from calendar c left join days d using(day)),'[]'::jsonb),
    'areas',coalesce((select jsonb_agg(jsonb_build_object('label',area,'seconds',seconds) order by seconds desc,area) from areas),'[]'::jsonb),
    'hours',coalesce((select jsonb_agg(jsonb_build_object('hour',hour,'seconds',round(seconds)) order by hour) from typical),'[]'::jsonb),
    'legacy',case when not (f ?| array['semester','block','kind','mode','exam','catalog','exercise','format'])
      and (select started_at>now()-interval '720 hours' from atlas_activity.policy)
      then atlas_activity.legacy_attempts(target,lo,hi) else '[]'::jsonb end)
  from summary,auth.users u where u.id=target
$$;

create or replace function public.atlas_admin_activity(view_name text, params jsonb default '{}'::jsonb)
returns jsonb language plpgsql security definer set search_path='' set timezone='UTC' as $$
declare
  clock_at timestamptz:=now();
  f jsonb:=jsonb_strip_nulls(coalesce(params,'{}'::jsonb));
  page_no integer;
  target uuid;
  period record;
  cfg atlas_activity.policy;
  start_at timestamptz;
  end_at timestamptz;
  result jsonb;
  extra jsonb;
  stride integer;
begin
  perform atlas_activity.require_admin(null);
  if view_name is null or view_name not in ('overview','history','live','details','person','timeline')
    or jsonb_typeof(f)<>'object' or octet_length(f::text)>4096 then raise invalid_parameter_value; end if;
  page_no:=greatest(0,least(coalesce((f->>'page')::integer,0),100000));
  if view_name in ('person','timeline') then
    target:=(f->>'target')::uuid;
    if target is null then raise invalid_parameter_value; end if;
  end if;
  if view_name in ('live','details','person','timeline') then
    perform atlas_activity.require_admin(view_name,target);
  end if;
  select * into cfg from atlas_activity.policy;
  select * into period from atlas_activity.bounds(f,clock_at);
  result:=jsonb_build_object('now',clock_at,'since',cfg.started_at,'coverage',period.coverage,
    'from',period.lo,'to',period.hi,'idle',cfg.idle,'grace',cfg.grace,'gap',cfg.session_gap);
  if period.coverage is null then return result; end if;
  if target is not null and not exists (select 1 from atlas_activity.accounts(f) where person=target) then
    return result || jsonb_build_object('excluded',true);
  end if;
  if view_name in ('overview','history') then
    stride:=case when period.days=1 then 600 when period.days<=7 then 3600 else 14400 end;
    extra:=jsonb_build_object(
      'headline',atlas_activity.headline(f,clock_at,period.coverage),
      'series',atlas_activity.series(f,period.lo,period.hi,period.coverage,stride),
      'previous',atlas_activity.series(f,period.prev_lo,period.prev_hi,period.coverage,stride),
      'insights',atlas_activity.insights(f,period.lo,period.hi,period.coverage),
      'month',case when period.hi>period.coverage then (select count(distinct person)
        from atlas_activity.slices(f,greatest(period.month_start,period.coverage),period.hi)) end,
      'monthStart',period.month_start);
    if view_name='overview' then
      extra:=extra||jsonb_build_object('heat',atlas_activity.heat(f,period.lo,period.hi,period.coverage));
    end if;
  elsif view_name='live' then
    extra:=jsonb_build_object('live',atlas_activity.live(f,period.coverage,clock_at,null,page_no),
      'feed',atlas_activity.timeline(f,greatest(period.coverage,clock_at-interval '24 hours'),clock_at,null,0,15,false));
  elsif view_name='person' then
    extra:=jsonb_build_object('profile',atlas_activity.profile(f,period.lo,period.hi,period.coverage,target));
  else
    start_at:=greatest(clock_at-interval '720 hours',coalesce((f->>'from')::timestamptz,period.lo));
    end_at:=least(clock_at,coalesce((f->>'to')::timestamptz,period.hi));
    if view_name='timeline' then
      extra:=jsonb_build_object('feed',atlas_activity.timeline(f,greatest(start_at,period.coverage,period.lo),
        least(end_at,period.hi),target,page_no,20,true));
    else
      if f->>'metric' is null or f->>'metric' not in ('active','concurrent','starts','finishes','registrations') then
        raise invalid_parameter_value;
      end if;
      f:=f||jsonb_build_object('baseStart',period.lo,'baseEnd',period.hi);
      extra:=jsonb_build_object('rows',atlas_activity.details(f,start_at,end_at,period.coverage,page_no));
    end if;
  end if;
  return result||extra;
end;
$$;

-- Guard the pre-existing account detail as well, keeping the original projection.
do $$
begin
  if to_regprocedure('atlas_activity.atlas_admin_person(uuid)') is null then
    alter function public.atlas_admin_person(uuid) set schema atlas_activity;
  end if;
end;
$$;
create or replace function public.atlas_admin_person(person_id uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
begin
  perform atlas_activity.require_admin('account',person_id);
  return atlas_activity.atlas_admin_person(person_id) || jsonb_build_object('testAccount',
    exists(select 1 from atlas_activity.tests t where t.person=person_id));
end;
$$;

-- Account management always includes staff and test accounts.
create or replace function public.atlas_activity_directory(
  search_term text, role_filter text, year_filter text, circle_filter text,
  confirmation_filter text, sort_by text, page_index integer, filters jsonb
)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  needle text := lower(left(trim(coalesce(search_term, '')), 160));
  result jsonb;
  period record;
  first_at timestamptz;
  f jsonb:=jsonb_strip_nulls(filters)||'{"includeStaff":true}'::jsonb;
begin
  perform atlas_activity.require_admin('directory');
  select * into period from atlas_activity.bounds(f,now());
  first_at:=case when period.coverage is not null then greatest(period.lo,period.coverage) else now() end;

  with spans as (
    select s.person,max(s.confirmed) filter(where s.confirmed>=first_at and s.confirmed<period.hi) as last_active,count(distinct d) as days_active
    from atlas_activity.slices(f,first_at,period.hi) s,
      generate_series(date_trunc('day',s.a at time zone 'Europe/Zurich'),
        date_trunc('day',(s.b-interval '1 microsecond') at time zone 'Europe/Zurich'),interval '1 day') d
    group by s.person
  ), starts as (
    select r.person,count(*) as started from atlas_activity.runs(f,first_at,period.hi) r
    where r.started_at>=first_at and r.started_at<period.hi group by r.person
  ), filtered as (
    select last_active,
      case when first_at<period.hi then coalesce(days_active,0) end as days_active,
      case when first_at<period.hi then coalesce(started,0) end as started, t.person is not null as test_account,
      u.id, coalesce(u.email, p.email, '') as email,
      coalesce(nullif(trim(p.display_name), ''), nullif(trim(u.raw_user_meta_data->>'name'), ''), '') as name,
      coalesce(p.role, 'student') as role, p.study_year, coalesce(p.close_circle, false) as close_circle,
      coalesce(p.atlas_plus_free, false) as free_plus, coalesce(p.atlas_supporter, false) as supporter, u.created_at, u.last_sign_in_at, u.email_confirmed_at
    from auth.users u
    left join public.profiles p on p.id = u.id
    left join atlas_activity.tests t on t.person=u.id
    left join spans s on s.person=u.id
    left join starts a on a.person=u.id
    where (needle = '' or strpos(lower(coalesce(u.email, p.email, '')), needle) > 0
           or strpos(lower(coalesce(p.display_name, u.raw_user_meta_data->>'name', '')), needle) > 0
           or strpos(u.id::text, needle) > 0)
      and (role_filter = 'all' or coalesce(p.role, 'student') = role_filter)
      and (year_filter = 'all' or coalesce(p.study_year::text, 'unknown') = year_filter)
      and (circle_filter = 'all' or (circle_filter = 'supporter' and p.atlas_supporter)
           or (circle_filter = 'plus_free' and p.atlas_plus_free)
           or (circle_filter in ('yes','no') and coalesce(p.close_circle, false) = (circle_filter = 'yes')))
      and (confirmation_filter = 'all'
           or (u.email is not null and (u.email_confirmed_at is not null) = (confirmation_filter = 'yes')))
  ), ordered as (
    select *, row_number() over (order by
      case when sort_by = 'name' then lower(coalesce(nullif(name, ''), email)) end,
      case when sort_by = 'new' then created_at end desc nulls last,
      case when sort_by='lastActive' then last_active end desc nulls last,
      case when sort_by='daysActive' then days_active end desc nulls last,
      case when sort_by='started' then started end desc nulls last,
      case when sort_by not in ('name', 'new','lastActive','daysActive','started') then last_sign_in_at end desc nulls last,
      created_at desc nulls last, id
    ) as position
    from filtered
  ), page as (
    select * from ordered order by position
    limit 25 offset (least(100000, greatest(0, coalesce(page_index, 0))) * 25)
  )
  select jsonb_build_object('total', (select count(*) from filtered), 'people', coalesce(jsonb_agg(
    jsonb_build_object(
      'id', id, 'email', email, 'displayName', name, 'role', role, 'studyYear', study_year,
      'closeCircle', close_circle, 'freePlus', free_plus, 'supporter', supporter, 'createdAt', created_at, 'lastSignInAt', last_sign_in_at,
      'testAccount',test_account,'lastActive',last_active,'daysActive',days_active,'started',started,
      'emailConfirmedAt', email_confirmed_at
    ) order by position
  ), '[]'::jsonb)) into result from page;

  return result;
end;
$$;


revoke all on all functions in schema atlas_activity from public,anon,authenticated;
revoke all on function public.atlas_admin_activity(text,jsonb), public.atlas_admin_person(uuid),
  public.atlas_activity_directory(text,text,text,text,text,text,integer,jsonb) from public,anon,authenticated;
grant execute on function public.atlas_admin_activity(text,jsonb), public.atlas_admin_person(uuid),
  public.atlas_activity_directory(text,text,text,text,text,text,integer,jsonb) to authenticated;
commit;
