-- Admin panel → «Проверка»: published events an admin sent to be checked, and pairs of
-- similar titles that turned out to be different events. Backend-only: RLS on, no policies.

create table if not exists event_checks (
  event_id text primary key references events (id) on delete cascade,
  kinds text[] not null
    check (cardinality(kinds) > 0 and kinds <@ array['duplicate', 'missing', 'misinfo']::text[]),
  comment text not null default '' check (length(comment) <= 1000),
  created_by uuid references auth.users (id) on delete set null,
  updated_at timestamptz not null default now()
);

create table if not exists event_distinct_pairs (
  -- Always stored in this order, so a pair has one row.
  event_a text not null references events (id) on delete cascade,
  event_b text not null references events (id) on delete cascade,
  primary key (event_a, event_b),
  check (event_a collate "C" < event_b collate "C")
);
create index if not exists event_distinct_pairs_event_b_idx on event_distinct_pairs (event_b);

alter table event_checks enable row level security;
alter table event_distinct_pairs enable row level security;
revoke all on event_checks, event_distinct_pairs from anon, authenticated;
grant select, insert, update, delete on event_checks, event_distinct_pairs to service_role;
