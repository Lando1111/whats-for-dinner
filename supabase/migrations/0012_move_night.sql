-- Move a planned night to another date in the same household. If that date already has a night,
-- the two swap. Runs as the caller, so the usual security rules decide who may do it (owners and
-- full-access members); all in one go, so a swap can't be left half done.
create or replace function public.move_night(p_id uuid, p_to date)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  a public.meal_plan;
  other uuid;
begin
  select * into a from public.meal_plan where id = p_id;
  if not found then raise exception 'That night is no longer planned.'; end if;
  if a.date = p_to then return; end if;

  select id into other from public.meal_plan where household_id = a.household_id and date = p_to;
  if other is not null then
    -- Park the other night out of the way, then swap the dates.
    update public.meal_plan set date = date '0001-01-01' where id = other;
    if not found then raise exception 'Only people who can change plans can move meals.'; end if;
  end if;

  update public.meal_plan set date = p_to where id = a.id;
  if not found then raise exception 'Only people who can change plans can move meals.'; end if;

  if other is not null then
    update public.meal_plan set date = a.date where id = other;
  end if;
end;
$$;

revoke all on function public.move_night(uuid, date) from public, anon;
grant execute on function public.move_night(uuid, date) to authenticated;
