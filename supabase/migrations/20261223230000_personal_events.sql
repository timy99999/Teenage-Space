-- A user's own entries in the personal calendar (/cabinet/calendar): private, never in the
-- catalogue. Removed once their month is over, like calendar_events.

create table if not exists personal_events (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  day date not null,
  start_time time,
  title text not null check (length(title) between 1 and 120),
  description text not null default '' check (length(description) <= 2000),
  color text not null check (color ~ '^#[0-9a-f]{6}$'),
  created_at timestamptz not null default now()
);

create index if not exists personal_events_user_day_idx on personal_events (user_id, day);
create index if not exists personal_events_day_idx on personal_events (day);

alter table personal_events enable row level security;
drop policy if exists "personal events are owner-only" on personal_events;
create policy "personal events are owner-only" on personal_events
  for all using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

grant select, insert, update, delete on personal_events to service_role;

insert into traffic_feature_catalog (feature, feature_group, label, detail_meaning, sort_order) values
  ('calendar_own_add', 'engagement', 'Создал своё мероприятие', null, 16)
on conflict (feature) do nothing;
