-- Admin-set ranking of an event: 1 (default) .. 3 (highest). Higher-priority events
-- are listed first in the default order and preferred in the home recommendations.
alter table events add column if not exists priority smallint not null default 1;
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'events_priority_range') then
    alter table events add constraint events_priority_range check (priority between 1 and 3);
  end if;
end $$;
