-- Planner, stages two and three: goals, class schedule, pomodoro, the morning plan, and what
-- Барс needs to create tasks. Backend-only as before: RLS on, deliberately no policies.

create table if not exists planner_goals (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  title text not null check (length(title) between 1 and 120),
  period text not null check (period in ('week', 'month')),
  -- Monday of the week or the 1st of the month.
  start_day date not null,
  done_at timestamptz,
  created_at timestamptz not null default now(),
  check (case period when 'week' then extract(isodow from start_day) = 1 else extract(day from start_day) = 1 end)
);

create index if not exists planner_goals_user_id_idx on planner_goals (user_id, start_day);
create index if not exists planner_goals_start_day_idx on planner_goals (start_day);
alter table planner_goals enable row level security;

create table if not exists planner_lessons (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  title text not null check (length(title) between 1 and 80),
  weekday smallint not null check (weekday between 1 and 7),
  start_time time not null,
  end_time time not null,
  room text not null default '' check (length(room) <= 40),
  check (end_time > start_time)
);

create index if not exists planner_lessons_user_id_idx on planner_lessons (user_id);
alter table planner_lessons enable row level security;

-- Finished pomodoros. The id is made in the browser, so that two open tabs count one once.
create table if not exists planner_focus (
  id uuid primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  task_id uuid references planner_tasks (id) on delete set null,
  minutes smallint not null check (minutes between 1 and 120),
  finished_at timestamptz not null
);

create index if not exists planner_focus_user_id_idx on planner_focus (user_id, finished_at);
create index if not exists planner_focus_task_id_idx on planner_focus (task_id) where task_id is not null;
create index if not exists planner_focus_finished_at_idx on planner_focus (finished_at);
alter table planner_focus enable row level security;

alter table planner_settings
  add column if not exists lessons_on boolean not null default true,
  -- When to send the plan of the day; null = never.
  add column if not exists morning_time time;
create index if not exists planner_settings_morning_time_idx on planner_settings (morning_time) where morning_time is not null;

-- What Барс offers to do in the planner, until the person taps a button. In the database,
-- because the bot restarts on every deploy.
create table if not exists bot_drafts (
  id uuid primary key default gen_random_uuid(),
  chat_id bigint not null,
  payload jsonb not null,
  created_at timestamptz not null default now()
);

create index if not exists bot_drafts_created_at_idx on bot_drafts (created_at);
alter table bot_drafts enable row level security;

-- A step of a plan made by Барс is a task of the planner too: marked once, done in both.
alter table bot_plan_items add column if not exists task_id uuid references planner_tasks (id) on delete set null;
create index if not exists bot_plan_items_task_id_idx on bot_plan_items (task_id) where task_id is not null;

revoke all on planner_goals, planner_lessons, planner_focus, bot_drafts from anon, authenticated;
grant select, insert, update, delete on planner_goals, planner_lessons, planner_focus, bot_drafts to service_role;

-- Titles of goals, lessons and tasks are never recorded.
insert into traffic_feature_catalog (feature, feature_group, label, detail_meaning, sort_order) values
  ('planner_goal',    'cabinet', 'Поставил цель',                      'на неделю или месяц', 29),
  ('planner_lesson',  'cabinet', 'Добавил урок в расписание',          null,                  30),
  ('planner_focus',   'cabinet', 'Завершил помодоро',                  null,                  31),
  ('planner_stats',   'cabinet', 'Открыл итоги планировщика',          'неделя или месяц',    32),
  ('planner_prep',    'cabinet', 'Разложил подготовку на шаги',        null,                  33),
  ('planner_morning', 'cabinet', 'Настроил утренний план',             'включил или выключил', 34)
on conflict (feature) do nothing;
