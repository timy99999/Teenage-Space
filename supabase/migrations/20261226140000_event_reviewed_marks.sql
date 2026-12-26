-- «Проверено» on one card of the «Проверка» page, without touching other cards: in
-- «Совпадения» the value is the id of the other event of the pair, in «Нерабочие ссылки»
-- it is the address. Backend-only: RLS on, no policies.

create table if not exists event_reviewed_marks (
  event_id text not null references events (id) on delete cascade,
  block text not null check (block in ('duplicate', 'links')),
  value text not null,
  reviewed_at timestamptz not null default now(),
  primary key (event_id, block, value)
);

alter table event_reviewed_marks enable row level security;
revoke all on event_reviewed_marks from anon, authenticated;
grant select, insert, update, delete on event_reviewed_marks to service_role;
