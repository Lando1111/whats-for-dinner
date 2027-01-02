-- Only the owner may change another person's row. Before, a member could move their own row to a second account with more access.
alter policy "owner changes access or rename yourself" on public.household_members
with check (
  household_id = (select private.my_household_id())
  and (
    ((select private.my_role()) = 'owner' and user_id <> (select auth.uid()) and role in ('full', 'shopping'))
    or (user_id = (select auth.uid()) and role = (select private.my_role()))
  )
);
