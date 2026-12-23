-- Where an event takes place: online, offline, or both (hybrid).
--
-- Separate from events.format, which says who takes part (Личное / Командное).
-- Empty = not specified: such events show in the catalogue, but not under the filter.

alter table events add column if not exists modes text[] not null default '{}'
  constraint events_modes_check check (modes <@ array['online', 'offline']);
alter table submissions add column if not exists modes text[] not null default '{}'
  constraint submissions_modes_check check (modes <@ array['online', 'offline']);

-- Events whose address field was used to say exactly this.
update events set modes = array['offline'] where modes = '{}' and lower(trim(place)) = 'офлайн';
update events set modes = array['online'] where modes = '{}' and lower(trim(place)) = 'онлайн';
