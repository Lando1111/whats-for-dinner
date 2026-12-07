-- Aisle numbers from a household's own aisle guide (households.settings.aisle_guide, no new table).
-- Items can now be placed in an aisle ('aisle_front', 'aisle_0' … 'aisle_99') as well as a section.
-- Existing values keep their meaning. The aisle order can hold sections plus aisles, so allow up to 60.
alter table public.shopping_items drop constraint if exists shopping_items_category_check;
alter table public.shopping_items add constraint shopping_items_category_check
  check (category is null or category in ('fruit_veg', 'meat_seafood', 'fridge', 'bakery', 'deli', 'pantry', 'world', 'snacks',
    'drinks', 'frozen', 'household', 'health_beauty', 'baby', 'pet', 'liquor', 'other') or category ~ '^aisle_(front|[0-9]{1,2})$');

alter table public.item_sections drop constraint if exists item_sections_section_check;
alter table public.item_sections add constraint item_sections_section_check
  check (section in ('fruit_veg', 'meat_seafood', 'fridge', 'bakery', 'deli', 'pantry', 'world', 'snacks',
    'drinks', 'frozen', 'household', 'health_beauty', 'baby', 'pet', 'liquor', 'other') or section ~ '^aisle_(front|[0-9]{1,2})$');

alter table public.user_prefs drop constraint if exists user_prefs_section_order_check;
alter table public.user_prefs add constraint user_prefs_section_order_check check (cardinality(section_order) <= 60);
