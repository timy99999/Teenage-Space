-- Volunteering only: joining a team for long, or helping at one event. Null everywhere else,
-- and while nobody has chosen.
alter table events add column if not exists volunteer_kind text
  check (volunteer_kind in ('team', 'event'));
alter table submissions add column if not exists volunteer_kind text
  check (volunteer_kind in ('team', 'event'));
