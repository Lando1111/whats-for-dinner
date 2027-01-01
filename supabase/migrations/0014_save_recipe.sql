-- Save a recipe and its ingredients in one go, so a dropped connection can't leave a recipe with
-- no ingredients. The phone chooses the id of a new recipe, so trying again updates the same
-- recipe instead of adding a second copy. Runs as the caller: the usual security rules decide who
-- may do it. The photo, creator and dates are left alone.
create or replace function public.save_recipe(p_id uuid, p_new boolean, p_recipe jsonb, p_ingredients jsonb)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  r public.recipes := jsonb_populate_record(null::public.recipes, p_recipe);
begin
  update public.recipes set
    title = r.title, servings = r.servings, method = r.method, seasons = r.seasons, protein = r.protein,
    occasions = r.occasions, makes_leftovers = r.makes_leftovers, measure_system = r.measure_system,
    meal_type = r.meal_type, source_url = r.source_url, source_note = r.source_note
  where id = p_id and household_id = r.household_id;

  if not found then
    if not p_new then raise exception 'That recipe isn''t here any more, or you can''t change it.'; end if;
    insert into public.recipes (id, household_id, title, servings, method, seasons, protein, occasions,
      makes_leftovers, measure_system, meal_type, source_url, source_note)
    values (p_id, r.household_id, r.title, r.servings, r.method, r.seasons, r.protein, r.occasions,
      r.makes_leftovers, r.measure_system, r.meal_type, r.source_url, r.source_note);
  end if;

  delete from public.ingredients where recipe_id = p_id;
  insert into public.ingredients (recipe_id, household_id, position, quantity, unit, name, note, garnish)
  select p_id, r.household_id, i.position, i.quantity, i.unit, i.name, i.note, coalesce(i.garnish, false)
  from jsonb_populate_recordset(null::public.ingredients, p_ingredients) i;

  return p_id;
end;
$$;

revoke all on function public.save_recipe(uuid, boolean, jsonb, jsonb) from public, anon;
grant execute on function public.save_recipe(uuid, boolean, jsonb, jsonb) to authenticated;
