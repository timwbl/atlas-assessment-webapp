-- Stop the optional schedule first. Preserve audit data until its retention deadline.
begin;
do $$ begin
 if exists(select from atlas_editorial.plans where state='running') then raise exception 'Restore running plans before rollback'; end if;
 if to_regclass('cron.job') is not null then perform cron.unschedule(jobid) from cron.job where jobname='atlas-editorial-minute' and command='select atlas_editorial.tick()'; end if;
end $$;
update atlas_editorial.plans set state='cancelled',backup=null where state='waiting';
drop trigger if exists editorial_download on public.summary_downloads;
drop trigger if exists editorial_recommendation on public.assessment_block_recommendations;
drop function if exists public.atlas_editorial_operations(text,jsonb);
commit;
