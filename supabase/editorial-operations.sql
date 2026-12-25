-- Install after schema, admin-insights, semester-billing and christmas-fs27.
-- This migration leaves the scheduler disabled. See ADMIN_REDAKTION.md for activation.
begin;
create schema if not exists atlas_editorial;
revoke all on schema atlas_editorial from public,anon,authenticated;
create table if not exists atlas_editorial.comment_links(
 review text primary key references public.assessment_reviews(id) on delete cascade,
 question text not null, actor uuid references public.profiles(id) on delete set null, happened timestamptz not null default clock_timestamp()
);
alter table atlas_editorial.comment_links enable row level security;
create table if not exists atlas_editorial.decisions(
 id bigint generated always as identity primary key,
 request text not null references public.altfragen_access_requests(id) on delete cascade,
 previous text not null, decision text not null, reason text not null,
 actor uuid references public.profiles(id) on delete set null, happened timestamptz not null default clock_timestamp()
);
create table if not exists atlas_editorial.assets(
 id bigint generated always as identity primary key,
 area text not null, item text not null, snapshot jsonb not null,
 actor uuid references public.profiles(id) on delete set null, happened timestamptz not null default clock_timestamp()
);
create index if not exists atlas_asset_history on atlas_editorial.assets(area,item,happened desc);
create table if not exists atlas_editorial.plans(
 id bigint generated always as identity primary key,
 area text not null,item text not null,version_id bigint references atlas_editorial.assets(id) on delete cascade,
 expected timestamptz not null,started timestamptz,backup jsonb,starts timestamptz not null,ends timestamptz not null,
 state text not null default 'waiting', actor uuid references public.profiles(id) on delete set null,
 reason text not null, check(ends>starts)
);
create unique index if not exists atlas_active_plan on atlas_editorial.plans(area,item) where state in ('waiting','running');
alter table atlas_editorial.assets enable row level security;
alter table atlas_editorial.plans enable row level security;
alter table atlas_editorial.decisions enable row level security;
revoke all on all tables in schema atlas_editorial from public,authenticated,anon;

create or replace function atlas_editorial.remember_asset() returns trigger
language plpgsql security definer set search_path='' as $$
declare source jsonb; kind text;
begin
 kind:=case when tg_table_name='summary_downloads' then 'download' else 'recommendation' end;
 if tg_op='DELETE' then
   delete from atlas_editorial.plans where area=kind and item=old.id;
   delete from atlas_editorial.assets where area=kind and item=old.id;
   return old;
 end if;
 if kind='download' then
   if (old.block_id like 'altfragen-%')<>(new.block_id like 'altfragen-%') or (old.file_name ~* '[.]apkg$')<>(new.file_name ~* '[.]apkg$') then
     raise exception 'Changing the audience requires a separate record';
   end if;
   -- Inline files are never copied to another data store.
   if coalesce(old.file_data,'')<>'' then return new; end if;
 end if;
 source:=to_jsonb(old)-'file_data';
 if (source-'updated_at') is distinct from (to_jsonb(new)-'file_data'-'updated_at') then
   insert into atlas_editorial.assets(area,item,snapshot,actor) values(kind,old.id,source,auth.uid());
 end if;
 return new;
end $$;
drop trigger if exists editorial_download on public.summary_downloads;
create trigger editorial_download before update or delete on public.summary_downloads for each row execute function atlas_editorial.remember_asset();
drop trigger if exists editorial_recommendation on public.assessment_block_recommendations;
create trigger editorial_recommendation before update or delete on public.assessment_block_recommendations for each row execute function atlas_editorial.remember_asset();

create or replace function atlas_editorial.asset_row(kind text, target text) returns jsonb
language plpgsql set search_path='' as $$
declare result jsonb;
begin
 if kind='recommendation' then select to_jsonb(r) into result from public.assessment_block_recommendations r where id=target for update;
 elsif kind='download' then
   select (to_jsonb(d)-'file_data')||jsonb_build_object('inline',coalesce(file_data,'')<>'') into result
   from public.summary_downloads d where id=target for update;
 else raise exception 'Invalid library'; end if;
 return result;
end $$;

create or replace function atlas_editorial.install(kind text,target text,stamp timestamptz,source jsonb) returns timestamptz
language plpgsql set search_path='' as $$
declare change_at timestamptz:=clock_timestamp(); d public.summary_downloads; r public.assessment_block_recommendations; n integer;
begin
 if source is null or source->>'id' is distinct from target then raise exception 'Wrong item'; end if;
 if kind='download' then
   d:=jsonb_populate_record(null::public.summary_downloads,source);
   if coalesce(d.file_path,d.download_url,'')='' then raise exception 'File unavailable'; end if;
   update public.summary_downloads set title=d.title,semester=d.semester,block_id=d.block_id,block_title=d.block_title,
   description=d.description,version=d.version,file_name=d.file_name,file_type=d.file_type,file_size=d.file_size,
   upload_date=d.upload_date,file_path=d.file_path,download_url=d.download_url,updated_at=change_at
   where id=target and updated_at=stamp and coalesce(file_data,'')='';
 elsif kind='recommendation' then
   r:=jsonb_populate_record(null::public.assessment_block_recommendations,source);
   update public.assessment_block_recommendations set rating=r.rating,comment=r.comment,updated_at=change_at
   where id=target and updated_at=stamp and block_id=r.block_id and semester=r.semester;
 else raise exception 'Invalid library'; end if;
 get diagnostics n=row_count;
 if n<>1 then raise exception 'Conflict' using errcode='40001'; end if;
 return change_at;
end $$;

-- Keep the same retention window before a first timed release is requested.
create or replace function atlas_editorial.expire_history() returns void language plpgsql set search_path='' as $$
begin
 delete from atlas_editorial.decisions where happened<now()-interval '30 days';
 delete from atlas_editorial.plans where ends<now()-interval '30 days' and state not in ('waiting','running');
 delete from atlas_editorial.assets a where happened<now()-interval '30 days' and not exists(select 1 from atlas_editorial.plans p where p.version_id=a.id);
end $$;

create or replace function atlas_editorial.tick() returns void language plpgsql security definer set search_path='' as $$
declare plan atlas_editorial.plans; v jsonb; t timestamptz;
begin
 for plan in select * from atlas_editorial.plans where (state='waiting' and starts<=now()) or (state='running' and ends<=now()) for update skip locked loop
  begin
   if plan.state='waiting' and plan.ends<=now() then update atlas_editorial.plans set state='missed' where id=plan.id;
   elsif plan.state='waiting' then
     select snapshot into v from atlas_editorial.assets where id=plan.version_id;
     t:=atlas_editorial.install(plan.area,plan.item,plan.expected,v);
     update atlas_editorial.plans set state='running',started=t where id=plan.id;
   else
     perform atlas_editorial.install(plan.area,plan.item,plan.started,plan.backup);
     update atlas_editorial.plans set state='completed',backup=null where id=plan.id;
   end if;
  exception when others then update atlas_editorial.plans set state='conflict' where id=plan.id;
  end;
 end loop;
 perform atlas_editorial.expire_history();
end $$;
revoke all on all functions in schema atlas_editorial from public,anon,authenticated;

create or replace function public.atlas_editorial_operations(task text,params jsonb default '{}') returns jsonb
language plpgsql security definer set search_path='' as $$
declare uid uuid:=auth.uid(); kind text:=params->>'area'; target text:=params->>'id'; requested text:=params->>'status';
 why text:=trim(params->>'reason'); latest jsonb; result jsonb; prior text; v atlas_editorial.assets; plan atlas_editorial.plans;
 stamp timestamptz; open_time timestamptz; close_time timestamptz; scheduled boolean:=false; can_schedule boolean:=false;
begin
 if not coalesce(public.is_admin(uid),false) then raise exception 'Admin account required' using errcode='42501'; end if;
 perform atlas_editorial.expire_history();
 if task='comments' then
  return (select coalesce(jsonb_agg(jsonb_build_object('approved',r.approved,'rating',r.rating,'comment',r.comment,'at',r.updated_at,'q',l.question) order by r.updated_at desc),'[]')
   from public.assessment_reviews r left join atlas_editorial.comment_links l on l.review=r.id where r.assessment_id=target);
 elsif task='link' then
   perform 1 from public.assessment_reviews where id=params->>'review' and assessment_id=target and updated_at=(params->>'expected')::timestamptz for update;
   if not found then raise exception 'Conflict' using errcode='40001'; end if;
   if nullif(params->>'question','') is null then delete from atlas_editorial.comment_links where review=params->>'review';
   else insert into atlas_editorial.comment_links(review,question,actor) values(params->>'review',params->>'question',uid)
    on conflict(review) do update set question=excluded.question,actor=uid,happened=clock_timestamp();
   end if;
   return jsonb_build_object('saved',true);
 elsif task='decisions' then
  return (select coalesce(jsonb_agg(jsonb_build_object('previous',previous,'decision',decision,'at',happened,'reason',reason,'actor',actor) order by happened desc),'[]')
  from atlas_editorial.decisions where request=target and happened>=now()-interval '30 days');
 elsif task='decide' then
  if coalesce(length(why),0) not between 1 and 600 or requested is null or requested not in ('pending','approved','denied') then raise exception 'Decision and reason required'; end if;
  select status into prior from public.altfragen_access_requests where id=target and updated_at=(params->>'expected')::timestamptz for update;
  if prior is null or prior=requested then raise exception 'Conflict' using errcode='40001'; end if;
  update public.altfragen_access_requests set status=requested,updated_at=clock_timestamp() where id=target;
  insert into atlas_editorial.decisions(request,previous,decision,reason,actor) values(target,prior,requested,why,uid);
  return jsonb_build_object('saved',true);
 elsif task='orders' then
  with ledger as (
    select x.account,x.live,x.slot,x.state,x.refunded,o.status,p.id is not null present,
      case when p.id is null then 'Konto nicht mehr vorhanden'
        when x.state='reversing' then 'Rückzahlung ausstehend'
        when x.state in ('paid','refunded') and (o.status is distinct from x.state or o.attempt_id is distinct from x.attempt) then 'Buchung und Semesterzugang weichen ab'
        when x.state in ('creating','open','processing') and x.expires_at<now() then 'Reservierung abgelaufen' end issue
    from public.atlas_xmas27 x left join public.atlas_semester_orders o on o.user_id=x.account and o.livemode=x.live and o.semester_id='FS2027'
    left join public.profiles p on p.id=x.account where x.state not in ('released','reversed')
  )
  select jsonb_agg(jsonb_build_object('live',m.live,'sold',m.sold,'reserved',m.reserved,'remaining',75-m.sold-m.reserved,
    'refunds',m.refunds,'issues',m.issues,'orders',(select coalesce(jsonb_agg(to_jsonb(z)),'[]') from
     (select semester_id semester,status,count(*) total from public.atlas_semester_orders where livemode=m.live group by semester_id,status order by semester_id desc,status) z)))
  into result from (select mode.live,count(*) filter(where state in ('paid','refunded')) sold,
   count(*) filter(where state not in ('paid','refunded')) reserved,coalesce(sum(refunded),0) refunds,
   coalesce(jsonb_agg(jsonb_build_object('person',case when present then account end,'slot',slot,'issue',issue,'order',status,'state',state) order by slot) filter(where issue is not null),'[]') issues
   from (values(true),(false)) mode(live) left join ledger using(live) group by mode.live) m;
  return result;
 elsif task='links' then
  return (select jsonb_build_object('total',count(*),'missing',coalesce(jsonb_agg(jsonb_build_object('code',lecture_code,'title',assessment_title,'id',assessment_id)) filter(where d.id is null),'[]'))
   from public.summary_links l left join public.summary_downloads d on d.id=l.summary_id);
 elsif task in ('versions','restore','plan','cancel') then
  if to_regclass('cron.job') is not null then
    execute 'select exists(select 1 from cron.job where active and jobname=''atlas-editorial-minute'' and schedule=''* * * * *'' and command=''select atlas_editorial.tick()'')' into scheduled;
    if not scheduled and to_regprocedure('cron.schedule(text,text,text)') is not null then
      select has_function_privilege(current_user,'cron.schedule(text,text,text)','execute')
        and not exists(select from cron.job where jobname='atlas-editorial-minute') into can_schedule;
    end if;
  end if;
  latest:=atlas_editorial.asset_row(kind,target);
  if latest is null then return jsonb_build_object('missing',true); end if;
  stamp:=(latest->>'updated_at')::timestamptz;
  if task='versions' then
    return jsonb_build_object('at',stamp,'scheduled',scheduled,'canSchedule',can_schedule,'inline',coalesce((latest->>'inline')::boolean,false),
     'versions',(select coalesce(jsonb_agg(jsonb_build_object('id',id,'at',happened,'version',snapshot->>'version','file',snapshot->>'file_name',
       'title',coalesce(snapshot->>'title',snapshot->>'block_title'),'block',snapshot->>'block_title','semester',snapshot->>'semester',
       'rating',snapshot->>'rating','description',coalesce(snapshot->>'description',snapshot->>'comment')) order by happened desc),'[]')
       from atlas_editorial.assets where area=kind and item=target and happened>=now()-interval '30 days'),
     'plans',(select coalesce(jsonb_agg(jsonb_build_object('id',id,'start',starts,'end',ends,'reason',reason,'state',state) order by id desc),'[]')
       from atlas_editorial.plans where area=kind and item=target and ends>=now()-interval '30 days'));
  end if;
  if stamp is distinct from (params->>'expected')::timestamptz then raise exception 'Conflict' using errcode='40001'; end if;
  if task='cancel' then
    select * into plan from atlas_editorial.plans where id=(params->>'plan')::bigint and area=kind and item=target and state in ('waiting','running') for update;
    if plan.id is null then raise exception 'Conflict' using errcode='40001'; end if;
    if plan.state='running' then perform atlas_editorial.install(kind,target,plan.started,plan.backup);end if;
    update atlas_editorial.plans set state='cancelled',backup=null where id=plan.id;
  else
    select * into v from atlas_editorial.assets where id=(params->>'version')::bigint and area=kind and item=target and happened>=now()-interval '30 days';
    if v.id is null or coalesce((latest->>'inline')::boolean,false) then raise exception 'Version unavailable'; end if;
    if exists(select from atlas_editorial.plans where area=kind and item=target and state in ('waiting','running')) then raise exception 'Plan exists'; end if;
    if task='restore' then perform atlas_editorial.install(kind,target,stamp,v.snapshot);
    else
      open_time:=(params->>'start')::timestamptz;close_time:=(params->>'end')::timestamptz;
      if open_time is null or close_time is null or open_time<=now() or close_time<=open_time or coalesce(length(why),0) not between 1 and 600 then raise exception 'Invalid schedule'; end if;
      -- No job is created by migration, inspection, editing or a normal release.
      -- An admin must explicitly confirm the first time window and its clock.
      if not scheduled then
        if not can_schedule or (params->>'startClock') is distinct from 'true' then raise exception 'Time service inactive'; end if;
        perform pg_advisory_xact_lock(7070001);
        if not exists(select from cron.job where jobname='atlas-editorial-minute') then
          perform cron.schedule('atlas-editorial-minute','* * * * *','select atlas_editorial.tick()');
        end if;
        if not exists(select from cron.job where jobname='atlas-editorial-minute' and active and schedule='* * * * *' and command='select atlas_editorial.tick()') then raise exception 'Time service inactive'; end if;
      end if;
      insert into atlas_editorial.plans(area,item,version_id,expected,backup,starts,ends,actor,reason) values(kind,target,v.id,stamp,latest,open_time,close_time,uid,why);
    end if;
  end if;
  return jsonb_build_object('saved',true);
 else raise exception 'Unknown task';end if;
end $$;
revoke all on function public.atlas_editorial_operations(text,jsonb) from public,anon;
grant execute on function public.atlas_editorial_operations(text,jsonb) to authenticated;
commit;
