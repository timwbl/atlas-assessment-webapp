begin;
create or replace function public.atlas_scope_psychology()
returns trigger language plpgsql set search_path = '' as $$
begin
  new.raw_app_meta_data := coalesce(new.raw_app_meta_data,'{}'::jsonb) || '{"atlas_area":"psychology"}'::jsonb;
  return new;
end;
$$;
revoke execute on function public.atlas_scope_psychology() from public, anon, authenticated;
create or replace trigger atlas_psychology_registration before insert on auth.users
  for each row when (new.raw_user_meta_data->>'atlas_registration' = 'psychology')
  execute function public.atlas_scope_psychology();
create or replace trigger atlas_psychology_stays_scoped before update of raw_app_meta_data on auth.users
  for each row when (old.raw_app_meta_data->>'atlas_area' = 'psychology' and new.raw_app_meta_data->>'atlas_area' is distinct from 'psychology')
  execute function public.atlas_scope_psychology();
do $policy$
declare t text;
begin
  foreach t in array array['summary_links','summary_downloads','assessment_block_recommendations','assessment_reviews','altfragen_access_requests','atlas_download_events','user_progress']
  loop
    if not exists (select from pg_policies where schemaname='public' and tablename=t and policyname='atlas_scope_psychology') then
      execute format('create policy atlas_scope_psychology on public.%I as restrictive for all to authenticated using (coalesce((select auth.jwt())->''app_metadata''->>''atlas_area'','''') <> ''psychology'' %s)', t, case when t='user_progress' then 'or left(assessment_id,4)=''psy_''' else '' end);
    end if;
  end loop;
end;
$policy$;
commit;
