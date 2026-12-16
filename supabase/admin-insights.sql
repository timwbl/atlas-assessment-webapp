-- Apply after schema.sql, profile-membership.sql, semester-billing.sql and plus-grants.sql.
begin;

-- A private profile decoration, independent of payments and learning access.
alter table public.profiles add column if not exists atlas_supporter boolean not null default false;

create or replace function public.guard_atlas_supporter()
returns trigger language plpgsql security invoker set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    if not new.atlas_supporter then return new; end if;
  elsif new.atlas_supporter is not distinct from old.atlas_supporter then
    return new;
  end if;
  if auth.uid() is null then
    if current_user in ('postgres','supabase_admin','service_role') then return new; end if;
  elsif public.is_admin(auth.uid()) then
    return new;
  end if;
  raise insufficient_privilege using message = 'Admin account required';
end;
$$;

create or replace trigger guard_atlas_supporter
before insert or update on public.profiles
for each row execute function public.guard_atlas_supporter();

create or replace function public.atlas_admin_overview()
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare result jsonb;
begin
  if not public.is_admin((select auth.uid())) then
    raise insufficient_privilege using message = 'Admin account required';
  end if;

  select jsonb_build_object(
    'accounts', count(*),
    'activeWeek', count(*) filter (where u.last_sign_in_at >= now() - interval '7 days' or recent.user_id is not null),
    'newWeek', count(*) filter (where u.created_at >= now() - interval '7 days'),
    'unconfirmed', count(*) filter (where u.email is not null and u.email_confirmed_at is null),
    'pendingRequests', (select count(*) from public.altfragen_access_requests where status = 'pending'),
    'pendingReviews', (select count(*) from public.assessment_reviews where approved = false)
  ) into result
  from auth.users u
  left join (
    select distinct user_id from public.user_progress where updated_at >= now() - interval '7 days'
  ) recent on recent.user_id = u.id;

  return result;
end;
$$;

create or replace function public.atlas_admin_people(
  search_term text, role_filter text, year_filter text, circle_filter text,
  confirmation_filter text, sort_by text, page_index integer
)
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  needle text := lower(left(trim(coalesce(search_term, '')), 160));
  result jsonb;
begin
  if not public.is_admin((select auth.uid())) then
    raise insufficient_privilege using message = 'Admin account required';
  end if;

  with filtered as (
    select u.id, coalesce(u.email, p.email, '') as email,
      coalesce(nullif(trim(p.display_name), ''), nullif(trim(u.raw_user_meta_data->>'name'), ''), '') as name,
      coalesce(p.role, 'student') as role, p.study_year, coalesce(p.close_circle, false) as close_circle,
      coalesce(p.atlas_plus_free, false) as free_plus, coalesce(p.atlas_supporter, false) as supporter, u.created_at, u.last_sign_in_at, u.email_confirmed_at
    from auth.users u
    left join public.profiles p on p.id = u.id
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
      case when sort_by not in ('name', 'new') then last_sign_in_at end desc nulls last,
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
      'emailConfirmedAt', email_confirmed_at
    ) order by position
  ), '[]'::jsonb)) into result from page;

  return result;
end;
$$;

create or replace function public.atlas_admin_person(person_id uuid)
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare result jsonb;
begin
  if not public.is_admin((select auth.uid())) then
    raise insufficient_privilege using message = 'Admin account required';
  end if;

  -- Read existing progress for just this account. Never return its answers or sessions.
  with learning as (
    select a.assessment_id, a.updated_at,
      case when jsonb_typeof(a.progress->'attempts') = 'array'
        then jsonb_array_length(a.progress->'attempts') else 0 end as attempts,
      case when jsonb_typeof(a.progress->'bestScore') = 'number' then a.progress->'bestScore' end as best_score,
      case when jsonb_typeof(a.progress->'lastScore') = 'number' then a.progress->'lastScore' end as last_score,
      jsonb_typeof(a.progress->'activeSession') = 'object' as in_progress,
      a.progress->>'lastAttemptAt' as last_attempt_at,
      (select count(*) from jsonb_each(
         case when jsonb_typeof(a.progress->'questionStats') = 'object'
           then a.progress->'questionStats' else '{}'::jsonb end
       ) as stat
       where case when jsonb_typeof(stat.value->'seen') = 'number'
                  then (stat.value->>'seen')::numeric > 0 else false end) as seen
    from public.user_progress a
    where a.user_id = person_id
  ), totals as (
    select count(*) as catalogs, coalesce(sum(attempts), 0) as attempts, coalesce(sum(seen), 0) as seen,
      count(*) filter (where in_progress) as active_sessions, max(updated_at) as last_sync
    from learning
  ), recent as (
    select * from learning order by updated_at desc, assessment_id limit 12
  )
  select jsonb_build_object(
    'id', u.id, 'email', coalesce(u.email, p.email, ''),
    'displayName', coalesce(nullif(trim(p.display_name), ''), nullif(trim(u.raw_user_meta_data->>'name'), ''), ''),
    'role', coalesce(p.role, 'student'), 'studyYear', p.study_year, 'closeCircle', coalesce(p.close_circle, false),
    'freePlus', coalesce(p.atlas_plus_free, false), 'supporter', coalesce(p.atlas_supporter, false),
    'createdAt', u.created_at, 'emailConfirmedAt', u.email_confirmed_at, 'lastSignInAt', u.last_sign_in_at,
    'hasPassword', coalesce(length(u.encrypted_password) > 0, false),
    'providers', coalesce((select jsonb_agg(distinct i.provider) from auth.identities i where i.user_id = u.id), '[]'::jsonb),
    'noticeConfirmed', coalesce(u.raw_user_meta_data->'atlas_semester_announcement_fs2027_seen' = 'true'::jsonb, false),
    'altfragenStatus', request.status, 'altfragenUpdatedAt', request.updated_at,
    'semesterOrders', coalesce((select jsonb_agg(
      jsonb_build_object('semester', o.semester_id, 'status', o.status)
      order by right(o.semester_id, 4) desc, o.semester_id desc
    ) from public.atlas_semester_orders o where o.user_id = u.id and o.livemode), '[]'::jsonb),
    'learning', jsonb_build_object(
      'catalogs', totals.catalogs, 'attempts', totals.attempts, 'seen', totals.seen,
      'activeSessions', totals.active_sessions, 'lastSyncAt', totals.last_sync,
      'recent', coalesce((select jsonb_agg(
        jsonb_build_object(
          'assessmentId', assessment_id, 'attempts', attempts, 'seen', seen, 'lastAttemptAt', last_attempt_at,
          'lastScore', last_score, 'bestScore', case when attempts > 0 then best_score end,
          'updatedAt', updated_at
        ) order by updated_at desc, assessment_id
      ) from recent), '[]'::jsonb)
    )
  ) into result
  from auth.users u
  left join public.profiles p on p.id = u.id
  left join public.altfragen_access_requests request on request.user_id = u.id
  cross join totals
  where u.id = person_id;

  return result;
end;
$$;

revoke all on function public.atlas_admin_overview() from public, anon, authenticated;
revoke all on function public.atlas_admin_people(text, text, text, text, text, text, integer) from public, anon, authenticated;
revoke all on function public.atlas_admin_person(uuid) from public, anon, authenticated;
grant execute on function public.atlas_admin_overview() to authenticated;
grant execute on function public.atlas_admin_people(text, text, text, text, text, text, integer) to authenticated;
grant execute on function public.atlas_admin_person(uuid) to authenticated;

commit;
