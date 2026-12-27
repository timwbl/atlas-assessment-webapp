-- Upgrade existing installations without touching stored files, permissions or billing.
begin;
set local lock_timeout = '5s';
alter table public.summary_downloads drop constraint if exists summary_downloads_semester_check;
alter table public.summary_downloads
  add constraint summary_downloads_semester_check
  check (semester in ('HS2025', 'FS2026', 'HS2026', 'FS2027', 'HS2027', 'FS2028'));
alter table public.assessment_block_recommendations drop constraint if exists assessment_block_recommendations_semester_check;
alter table public.assessment_block_recommendations
  add constraint assessment_block_recommendations_semester_check
  check (semester in ('HS2025', 'FS2026', 'HS2026', 'FS2027', 'HS2027', 'FS2028'));

-- Retain the installed activity function and grants. Only its block filter changes.
do $upgrade$
declare
  recorder regprocedure := to_regprocedure('public.atlas_activity_record(uuid,jsonb)');
  definition text;
  old_filter constant text := '^((j2-)?block[1-9]|mixed)$';
  new_filter constant text := '^((j2-)?block[1-9]|j3-block([1-8]|9[ab]|10)|mixed)$';
begin
  if recorder is not null then
    definition := pg_get_functiondef(recorder);
    if strpos(definition, old_filter) > 0 then
      execute replace(definition, old_filter, new_filter);
    elsif strpos(definition, new_filter) = 0 then
      raise exception 'Unexpected activity filter. Review the installed function before upgrading.';
    end if;
  end if;
end;
$upgrade$;
commit;
