-- Read only, no duplicate answer store. Never expose rows, accounts or individual attempts.
begin;
create or replace function public.atlas_editorial_time(value text) returns timestamptz
language plpgsql stable set search_path='' as $$
begin
 return value::timestamptz;
exception when invalid_datetime_format or datetime_field_overflow or invalid_time_zone_displacement_value then
 return null;
end $$;
revoke all on function public.atlas_editorial_time(text) from public,anon,authenticated;
create or replace function public.atlas_editorial_stats(
 catalog text default null, question text default null, selected_mode text default '',
 days integer default 0, attempt_kind text default 'first'
) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare result jsonb;
begin
 if not coalesce(public.is_admin(auth.uid()),false) then raise exception 'Admin account required' using errcode='42501'; end if;
 if selected_mode not in ('','exam','training') or days not in (0,7,30) or attempt_kind not in ('first','repeat') then raise exception 'Invalid cohort'; end if;
 with attempts as (
   select u.user_id, u.assessment_id, a, a->>'id' attempt_id,
   case when a->>'completedAt' ~ '^20[0-9]{2}-[0-9]{2}-[0-9]{2}T[0-9:.]+Z$' then public.atlas_editorial_time(a->>'completedAt') end finished
   from public.user_progress u join public.profiles p on p.id=u.user_id
   cross join lateral jsonb_array_elements(case when jsonb_typeof(u.progress->'attempts')='array' then u.progress->'attempts' else '[]' end) a
   where p.role<>'admin' and not exists(select from atlas_activity.tests t where t.person=u.user_id) and a->>'mode' in ('training','exam') and length(a->>'id')>0
 ), answers as (
   select distinct on (user_id,attempt_id,coalesce(b->>'sourceAssessmentId',assessment_id),coalesce(b->>'sourceQuestionId',b->>'questionId'))
    user_id,attempt_id,finished,a->>'mode' m,coalesce(b->>'sourceAssessmentId',assessment_id) cat,
    coalesce(b->>'sourceQuestionId',b->>'questionId') qid,
    case when b->>'contentVersion' ~ '^[0-9a-f]{32}$' then b->>'contentVersion' else 'unknown' end ver,
    b->'answer' ans, b->'optionOrder' opts,
    case when b->>'points' in ('0','0.5','1') then (b->>'points')::numeric end pts,
    case when b->>'confidence' in ('guess','sure','unsure') then b->>'confidence' end confidence,
    case when not (b ? 'sourceAssessmentId') and a->>'contentVersion' ~ '^[0-9a-f]{32}$' and a->>'mode'='exam' then a->>'contentVersion' end series
   from attempts cross join lateral jsonb_array_elements(case when jsonb_typeof(a->'questionResults')='array' then a->'questionResults' else '[]' end) b
   where finished is not null and finished<=now() and b->>'questionId' is not null and jsonb_typeof(b->'optionOrder')='array'
   order by 1,2,5,6,finished
 ), scored as (
   select *, case when ans->>'selected' is not null and opts ? (ans->>'selected') then 'complete'
     when jsonb_typeof(ans->'kprim')='object' then
      case (select count(*) from jsonb_array_elements_text(opts) o where jsonb_typeof(ans->'kprim'->o)='boolean')
       when 4 then 'complete' when 0 then 'open' else 'part' end
     else 'open' end status
   from answers where pts is not null and jsonb_array_length(opts) between 2 and 50
     and jsonb_array_length(opts)=(select count(distinct o) from jsonb_array_elements_text(opts) o)
     and (jsonb_typeof(ans->'kprim') is distinct from 'object' or jsonb_array_length(opts)=4)
 ), numbered as (
   select *,count(*) filter(where status='complete') over(partition by user_id,cat,qid,ver order by finished,attempt_id rows unbounded preceding) ordinal,
    case when bool_and(status='complete') over w then sum(pts) over w - pts end rest,
    string_agg(qid,chr(31)) over(partition by user_id,attempt_id,cat,series order by qid rows between unbounded preceding and unbounded following) as form,
    count(*) over w series_size
    from scored window w as (partition by user_id,attempt_id,cat,series)
 ), cohort as materialized (
   select * from numbered where (catalog is null or cat=catalog) and (question is null or qid=question)
   and (selected_mode='' or m=selected_mode) and (days=0 or finished>=now()-make_interval(days=>days))
   and ((attempt_kind='first')=(ordinal<=case when status='complete' then 1 else 0 end))
 ), groups as (
   select cat,qid,ver,count(*) filter(where status='complete') n,count(distinct user_id) filter(where status='complete') accounts,
    count(*) filter(where status='open') n_open,count(*) filter(where status='part') n_partial,
    count(*) filter(where status='complete' and pts=1) n_full,count(*) filter(where status='complete' and pts=0.5) n_half,
    count(*) filter(where status='complete' and pts=0) n_zero,
    avg(pts) filter(where status='complete') mean,
    case when count(distinct user_id) filter(where confidence is not null and status='complete')>=10 then count(*) filter(where confidence='sure' and pts<1 and status='complete') end sure_wrong
    from cohort group by 1,2,3 having count(distinct user_id) filter(where status='complete')>=10
 ), correlation as (
   select distinct on(cat,qid,ver) cat,qid,ver,count(*) samples,
     case when count(distinct user_id)>=30 and stddev(pts)>0 and stddev(rest)>0 then corr(pts,rest) end value
   from cohort where series is not null and series_size>=5 and rest is not null and ver<>'unknown'
   group by cat,qid,ver,series,form having count(distinct user_id)>=10 order by cat,qid,ver,count(*) desc
 ), opts as (
   select cat,qid,ver,o,count(*) filter(where status='complete' and ans->>'selected'=o) chosen,
    count(*) filter(where status='complete' and ans->'kprim'->>o='true') yes,
    count(*) filter(where status='complete' and ans->'kprim'->>o='false') no,
    count(*) filter(where status<>'complete' and ans->'kprim'->>o is null) missing
   from cohort cross join lateral jsonb_array_elements_text(opts) o
   where catalog is not null and question is not null and ver<>'unknown' group by cat,qid,ver,o
 ), distribution as (
   select cat,qid,ver,jsonb_object_agg(o,jsonb_build_object('chosen',chosen,'yes',yes,'no',no,'missing',missing)) buckets
   from opts group by 1,2,3
 )
 select coalesce(jsonb_agg(jsonb_build_object('id',g.cat,'q',g.qid,'version',g.ver,'stats',
    case when g.ver='unknown' then jsonb_build_object('n',g.n)
    else jsonb_build_object('n',g.n,'accountCount',g.accounts,'rate',100.0*g.n_full/g.n,'mean',g.mean,
     'open',g.n_open,'part',g.n_partial,'full',g.n_full,'half',g.n_half,'zero',g.n_zero,'options',coalesce(d.buckets,'{}'),
     'correlation',c.value,'comparable',coalesce(c.samples,0),'confidentWrong',g.sure_wrong,'seconds',null) end)),'[]')
 into result from groups g left join correlation c using(cat,qid,ver) left join distribution d using(cat,qid,ver);
 return result;
end $$;
revoke all on function public.atlas_editorial_stats(text,text,text,integer,text) from public,anon;
grant execute on function public.atlas_editorial_stats(text,text,text,integer,text) to authenticated;
commit;
