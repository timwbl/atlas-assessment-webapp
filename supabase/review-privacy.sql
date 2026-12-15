begin;

-- Only authors and administrators need the original review, including contact details.
alter table public.assessment_reviews enable row level security;
drop policy if exists "assessment_reviews_select_public_approved_or_admin" on public.assessment_reviews;
drop policy if exists "assessment_reviews_select_owner_or_admin" on public.assessment_reviews;
create policy "assessment_reviews_select_owner_or_admin"
on public.assessment_reviews for select to authenticated
using (user_id = (select auth.uid()) or public.is_admin());

-- No linkage to identities, timestamps, private reviews or profile fields.
create or replace function public.atlas_approved_reviews(p_assessment_id text)
returns table(rating integer, comment text)
language sql stable security definer
set search_path = ''
as $$
  select r.rating, r.comment
  from public.assessment_reviews r
  where r.approved is true and r.assessment_id = p_assessment_id
    and auth.uid() is not null
  order by r.updated_at desc
$$;
revoke all on function public.atlas_approved_reviews(text) from public, anon;
grant execute on function public.atlas_approved_reviews(text) to authenticated;

commit;
