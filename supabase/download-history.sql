-- Run after schema.sql and semester-billing.sql. Only ATLAS functions access this table.
begin;

create table if not exists public.atlas_download_events (
  user_id uuid not null references auth.users(id) on delete cascade,
  event_id uuid not null,
  file_id text not null,
  title text not null,
  file_name text not null,
  version text,
  downloaded_at timestamptz not null default clock_timestamp(),
  primary key (user_id, event_id)
);
alter table public.atlas_download_events enable row level security;
revoke all on public.atlas_download_events from public, anon, authenticated;
create index if not exists atlas_download_events_recent on public.atlas_download_events(downloaded_at desc);
create index if not exists atlas_download_events_person on public.atlas_download_events(user_id, downloaded_at desc);

-- Browser acknowledgement, not proof of a local save. Never trust a client-supplied
-- account, title or timestamp. Repeating one acknowledgement must not add a second row.
create or replace function public.atlas_record_download(
  event_key uuid, document_id text, document_updated_at timestamptz, received_bytes bigint
) returns void language plpgsql security definer set search_path = ''
as $$
declare person uuid := auth.uid();
begin
  if person is null or public.atlas_can_read_semester_downloads() is not true then
    raise insufficient_privilege using message = 'Download access required';
  end if;
  if event_key is null or received_bytes <= 0 or document_updated_at is null then return; end if;
  insert into public.atlas_download_events (user_id, event_id, file_id, title, file_name, version)
    select person, event_key, d.id, d.title, d.file_name, d.version
    from public.summary_downloads d
    where d.id = document_id and d.updated_at = document_updated_at and d.file_size = received_bytes
      and d.block_id not like 'altfragen-%'
    on conflict (user_id, event_id) do nothing;
end;
$$;

create or replace function public.atlas_download_history(
  person_id uuid default null, search_term text default '', page_index integer default 0
) returns jsonb language plpgsql stable security definer set search_path = ''
as $$
declare
  needle text := lower(left(trim(coalesce(search_term, '')), 160));
  result jsonb;
  page_size integer := case when person_id is null then 20 else 5 end;
begin
  if public.is_admin(auth.uid()) is not true then
    raise insufficient_privilege using message = 'Admin account required';
  end if;
  with matches as (
    select e.event_id, e.title, e.file_name, e.version, e.downloaded_at,
           p.display_name, u.email
    from public.atlas_download_events e
    join auth.users u on u.id = e.user_id
    left join public.profiles p on p.id = e.user_id
    where e.downloaded_at > now() - interval '720 hours'
      and (person_id is null or e.user_id = person_id)
      and (needle = '' or strpos(lower(e.title), needle) > 0 or strpos(lower(e.file_name), needle) > 0
           or strpos(lower(u.email), needle) > 0 or strpos(lower(p.display_name), needle) > 0)
  ), page as (
    select * from matches order by downloaded_at desc, event_id desc
    limit page_size offset greatest(0, page_index)::bigint * page_size
  )
  select jsonb_build_object(
    'total', (select count(*) from matches), 'pageSize', page_size,
    'events', coalesce(jsonb_agg(jsonb_build_object(
      'id', event_id, 'title', title, 'fileName', file_name, 'version', version, 'at', downloaded_at,
      'name', case when person_id is null then display_name end,
      'email', case when person_id is null then email end
    ) order by downloaded_at desc, event_id desc), '[]'::jsonb)
  ) into result from page;
  return result;
end;
$$;

revoke all on function public.atlas_record_download(uuid,text,timestamptz,bigint) from public, anon, authenticated;
revoke all on function public.atlas_download_history(uuid,text,integer) from public, anon, authenticated;
grant execute on function public.atlas_record_download(uuid,text,timestamptz,bigint) to authenticated;
grant execute on function public.atlas_download_history(uuid,text,integer) to authenticated;

-- The read window is exact even between cleanups. The job contains no account data.
create extension if not exists pg_cron with schema pg_catalog;
select cron.schedule('atlas-download-retention', '17 * * * *',
  $job$delete from public.atlas_download_events where downloaded_at <= now() - interval '720 hours'$job$);
commit;
