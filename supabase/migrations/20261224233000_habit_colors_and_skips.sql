-- The habit tracker's grid: a colour per habit, and days off that do not break a streak.

-- Number in the site's palette (--ts-habit-1 … 7); null = by the habit's place in the list.
alter table habits add column if not exists color smallint check (color between 1 and 7);

-- A day the person called off: its blanks are neither misses nor the end of a streak.
create table if not exists habit_skips (
  user_id uuid not null references auth.users (id) on delete cascade,
  day date not null,
  primary key (user_id, day)
);

alter table habit_skips enable row level security;

revoke all on habit_skips from anon, authenticated;
grant select, insert, update, delete on habit_skips to service_role;

-- As before, but nobody is reminded about a day they called off.
create or replace function habits_to_remind(p_day date)
returns table (user_id uuid, remind text, telegram_id bigint)
language sql stable set search_path = '' as $$
  select s.user_id, s.remind, t.telegram_id
  from public.habit_settings s
  join public.profiles p on p.id = s.user_id and not p.is_banned
  left join public.telegram_links t on t.user_id = s.user_id
  where s.remind <> 'off'
    and not exists (select 1 from public.habit_skips k where k.user_id = s.user_id and k.day = p_day)
    and exists (
      select 1 from public.habits h
      where h.user_id = s.user_id
        and h.start_day <= p_day
        and extract(isodow from p_day)::smallint = any (h.weekdays)
        and not exists (select 1 from public.habit_marks m where m.habit_id = h.id and m.day = p_day)
    )
$$;
