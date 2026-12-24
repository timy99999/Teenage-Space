-- The planner of the personal cabinet (/cabinet/planner). Backend-only, like the habit
-- tracker: RLS is on and there are deliberately no policies.

create table if not exists planner_tasks (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  title text not null check (length(title) between 1 and 120),
  notes text not null default '' check (length(notes) <= 2000),
  -- When it is going to be done; null = some day. For a repeating task, its first day.
  day date,
  start_time time,
  -- When it has to be ready.
  deadline_day date,
  deadline_time time,
  -- 1 = high, 2 = medium, 3 = low
  priority smallint not null default 2 check (priority between 1 and 3),
  repeat text not null default 'none' check (repeat in ('none', 'daily', 'weekly', 'monthly')),
  -- ISO weekdays (1 = Monday) of a weekly task
  weekdays smallint[] not null default '{}' check (weekdays <@ array[1, 2, 3, 4, 5, 6, 7]::smallint[]),
  repeat_until date,
  -- [{ "title": text, "done": boolean }]
  subtasks jsonb not null default '[]' check (jsonb_typeof(subtasks) = 'array' and jsonb_array_length(subtasks) <= 20),
  -- [{ "anchor": "day" | "deadline", "minutesBefore": int } or { "anchor", "daysBefore": int, "time": "HH:MM" }]
  reminders jsonb not null default '[]' check (jsonb_typeof(reminders) = 'array' and jsonb_array_length(reminders) <= 3),
  -- The catalogue event it prepares for.
  event_id text references events (id) on delete set null,
  -- One-off tasks only; a repeating one is marked day by day in planner_task_days.
  done_at timestamptz,
  created_at timestamptz not null default now(),
  check (start_time is null or day is not null),
  check (deadline_time is null or deadline_day is not null),
  check (repeat = 'none' or (day is not null and deadline_day is null and done_at is null)),
  check ((repeat = 'weekly') = (cardinality(weekdays) > 0))
);

create index if not exists planner_tasks_user_id_idx on planner_tasks (user_id);
create index if not exists planner_tasks_event_id_idx on planner_tasks (event_id) where event_id is not null;
create index if not exists planner_tasks_done_at_idx on planner_tasks (done_at) where done_at is not null;
alter table planner_tasks enable row level security;

-- Days of repeating tasks that were done or called off. Misses are derived, not stored.
create table if not exists planner_task_days (
  task_id uuid not null references planner_tasks (id) on delete cascade,
  day date not null,
  status text not null check (status in ('done', 'skipped')),
  marked_at timestamptz not null default now(),
  primary key (task_id, day)
);

create index if not exists planner_task_days_day_idx on planner_task_days (day);
alter table planner_task_days enable row level security;

-- The next time each reminder of a task goes off; moved on after it has.
create table if not exists planner_reminders (
  task_id uuid not null references planner_tasks (id) on delete cascade,
  -- Place in planner_tasks.reminders; 3 = put off from the bot.
  slot smallint not null check (slot between 0 and 3),
  -- Day of the task it is about; null when the task has a deadline only.
  occurrence_day date,
  fire_at timestamptz not null,
  primary key (task_id, slot)
);

create index if not exists planner_reminders_fire_at_idx on planner_reminders (fire_at);
alter table planner_reminders enable row level security;

create table if not exists planner_settings (
  user_id uuid primary key references auth.users (id) on delete cascade,
  remind_bot boolean not null default false,
  remind_push boolean not null default false
);

alter table planner_settings enable row level security;

revoke all on planner_tasks, planner_task_days, planner_reminders, planner_settings from anon, authenticated;
grant select, insert, update, delete on planner_tasks, planner_task_days, planner_reminders, planner_settings to service_role;

-- Task reminders go through the push queue; their switch is on the planner page.
alter table push_queue drop constraint if exists push_queue_kind_check;
alter table push_queue add constraint push_queue_kind_check
  check (kind in ('deadlines', 'events', 'recommendations', 'submissions', 'habits', 'tasks'));

create or replace view push_recipients with (security_invoker = on) as
  select p.id as user_id,
         p.birth_date,
         p.interests,
         coalesce(s.deadlines, true) as deadlines,
         coalesce(s.events, true) as events,
         coalesce(s.recommendations, true) as recommendations,
         coalesce(s.submissions, true) as submissions,
         coalesce(h.remind = 'push', false) as habits,
         coalesce(t.remind_push, false) as tasks
  from profiles p
  left join push_settings s on s.user_id = p.id
  left join habit_settings h on h.user_id = p.id
  left join planner_settings t on t.user_id = p.id
  where not p.is_banned
    and exists (select 1 from push_subscriptions d where d.user_id = p.id);

-- What the tasks say and when they are due is never recorded.
insert into traffic_feature_catalog (feature, feature_group, label, detail_meaning, sort_order) values
  ('planner_add',      'cabinet', 'Добавил задачу',                 null,              23),
  ('planner_edit',     'cabinet', 'Изменил задачу',                 null,              24),
  ('planner_remove',   'cabinet', 'Удалил задачу',                  null,              25),
  ('planner_done',     'cabinet', 'Выполнил задачу',                null,              26),
  ('planner_move',     'cabinet', 'Перенёс задачу',                 null,              27),
  ('planner_reminder', 'cabinet', 'Настроил напоминания о задачах', 'куда напоминать', 28)
on conflict (feature) do nothing;
