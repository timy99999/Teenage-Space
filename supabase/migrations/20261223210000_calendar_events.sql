-- Personal calendar: the events a user has chosen to go to (/cabinet/calendar).
--
-- Separate from favorites: these stay after the event leaves the catalogue (archived the
-- day after its deadline) and are removed once the month of the event's last date is over
-- — see calendar.service.ts.

create table if not exists calendar_events (
  user_id uuid not null references auth.users (id) on delete cascade,
  event_id text not null references events (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, event_id)
);

create index if not exists calendar_events_event_id_idx on calendar_events (event_id);

alter table calendar_events enable row level security;
drop policy if exists "calendar events are owner-only" on calendar_events;
create policy "calendar events are owner-only" on calendar_events
  for all using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

grant select, insert, update, delete on calendar_events to service_role;

insert into traffic_feature_catalog (feature, feature_group, label, detail_meaning, sort_order) values
  ('calendar_add',    'engagement', 'Добавил в календарь', null, 14),
  ('calendar_remove', 'engagement', 'Убрал из календаря',  null, 15)
on conflict (feature) do nothing;
