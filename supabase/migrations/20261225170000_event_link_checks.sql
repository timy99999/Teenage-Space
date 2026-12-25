-- «Проверка»: a fourth block, links that do not work.
alter table event_checks drop constraint if exists event_checks_kinds_check;
alter table event_checks add constraint event_checks_kinds_check
  check (cardinality(kinds) > 0 and kinds <@ array['duplicate', 'missing', 'misinfo', 'links']::text[]);

-- Last result for every link of the published events, refreshed daily by the backend.
create table if not exists event_link_checks (
  url text primary key,
  -- What is wrong, in words for the admin; null when the link works.
  problem text,
  -- Failed checks in a row; a link is shown from the second one, or at once if it is surely dead.
  fails int not null default 0,
  -- An admin opened it and it works; reset when a check succeeds.
  ignored boolean not null default false,
  checked_at timestamptz not null default now()
);
alter table event_link_checks enable row level security;
revoke all on event_link_checks from anon, authenticated;
grant select, insert, update, delete on event_link_checks to service_role;
