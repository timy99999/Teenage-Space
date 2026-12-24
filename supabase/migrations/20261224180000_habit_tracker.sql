-- The habit tracker of the personal cabinet (/cabinet/habits). Backend-only, like
-- push_settings: RLS is on and there are deliberately no policies.

create table if not exists habits (
  id uuid primary key default gen_random_uuid(),
  -- Order of the columns; several habits are created in one statement, so created_at ties.
  seq bigint generated always as identity,
  user_id uuid not null references auth.users (id) on delete cascade,
  title text not null check (length(title) between 1 and 60),
  -- ISO weekdays (1 = Monday); all seven = every day
  weekdays smallint[] not null
    check (cardinality(weekdays) between 1 and 7 and weekdays <@ array[1, 2, 3, 4, 5, 6, 7]::smallint[]),
  -- Earlier days are not misses.
  start_day date not null,
  created_at timestamptz not null default now()
);

create index if not exists habits_user_id_idx on habits (user_id);
alter table habits enable row level security;

-- A row is a day on which the habit was kept. Misses are derived, not stored.
create table if not exists habit_marks (
  habit_id uuid not null references habits (id) on delete cascade,
  day date not null,
  primary key (habit_id, day)
);

alter table habit_marks enable row level security;

create table if not exists habit_settings (
  user_id uuid primary key references auth.users (id) on delete cascade,
  -- «Сохранить» was last pressed for days up to this one: blanks up to it show as misses.
  settled_through date,
  remind text not null default 'off' check (remind in ('off', 'bot', 'push'))
);

alter table habit_settings enable row level security;

revoke all on habits, habit_marks, habit_settings from anon, authenticated;
grant select, insert, update, delete on habits, habit_marks, habit_settings to service_role;

-- Who asked for an evening reminder and still has something unmarked on that day.
create or replace function habits_to_remind(p_day date)
returns table (user_id uuid, remind text, telegram_id bigint)
language sql stable set search_path = '' as $$
  select s.user_id, s.remind, t.telegram_id
  from public.habit_settings s
  join public.profiles p on p.id = s.user_id and not p.is_banned
  left join public.telegram_links t on t.user_id = s.user_id
  where s.remind <> 'off'
    and exists (
      select 1 from public.habits h
      where h.user_id = s.user_id
        and h.start_day <= p_day
        and extract(isodow from p_day)::smallint = any (h.weekdays)
        and not exists (select 1 from public.habit_marks m where m.habit_id = h.id and m.day = p_day)
    )
$$;

revoke all on function habits_to_remind(date) from public, anon, authenticated;
grant execute on function habits_to_remind(date) to service_role;

-- The reminder goes through the push queue; its switch is on the habits page.
alter table push_queue drop constraint if exists push_queue_kind_check;
alter table push_queue add constraint push_queue_kind_check
  check (kind in ('deadlines', 'events', 'recommendations', 'submissions', 'habits'));

create or replace view push_recipients with (security_invoker = on) as
  select p.id as user_id,
         p.birth_date,
         p.interests,
         coalesce(s.deadlines, true) as deadlines,
         coalesce(s.events, true) as events,
         coalesce(s.recommendations, true) as recommendations,
         coalesce(s.submissions, true) as submissions,
         coalesce(h.remind = 'push', false) as habits
  from profiles p
  left join push_settings s on s.user_id = p.id
  left join habit_settings h on h.user_id = p.id
  where not p.is_banned
    and exists (select 1 from push_subscriptions d where d.user_id = p.id);

-- What the habits are called and which days are marked is never recorded.
insert into traffic_feature_catalog (feature, feature_group, label, detail_meaning, sort_order) values
  ('habits_add',      'cabinet', 'Добавил привычки',              null,                19),
  ('habits_edit',     'cabinet', 'Изменил привычку',              null,                20),
  ('habits_remove',   'cabinet', 'Удалил привычку',               null,                21),
  ('habits_reminder', 'cabinet', 'Настроил напоминание о привычках', 'куда напоминать', 22)
on conflict (feature) do nothing;
