-- "Pick many" niyams (type 'multi'), e.g. Pratikraman: Raisi, Devsi, Pakkhi. A member ticks any number of
-- options; the log keeps the ticked option values joined by commas (in the niyam's option order).
-- AP for the day = the sum of the ticked options' points (an option without its own points uses the niyam's).

alter table public.niyams drop constraint niyams_type_check;
alter table public.niyams add constraint niyams_type_check check (type in ('yesno', 'count', 'duration', 'choice', 'multi'));
alter table public.niyams drop constraint niyams_choice;
alter table public.niyams add constraint niyams_choice check (type not in ('choice', 'multi') or jsonb_array_length(options) between 2 and 12);

-- Room for up to 12 ticked option values.
alter table public.niyam_logs drop constraint niyam_logs_choice_check;
alter table public.niyam_logs add constraint niyam_logs_choice_check check (length(choice) <= 520);

-- The one AP rule, now with 'multi'.
create or replace function private.log_tej(n_type text, n_points int, n_options jsonb, l_value int, l_choice text) returns int
language sql immutable set search_path = '' as $$
  select case
    when n_type in ('count', 'duration') then least(greatest(coalesce(l_value, 1), 1), 10) * n_points
    when n_type = 'choice' then coalesce((select (o ->> 'points')::int from jsonb_array_elements(n_options) o where o ->> 'value' = l_choice limit 1), n_points)
    when n_type = 'multi' then coalesce((select sum(coalesce((o ->> 'points')::int, n_points)) from jsonb_array_elements(n_options) o
      where o ->> 'value' = any (string_to_array(coalesce(l_choice, ''), ','))), 0)::int
    else n_points end
$$;
