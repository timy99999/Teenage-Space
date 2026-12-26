-- «Проверено» in the «Не хватает инфы» block of the «Проверка» page: the empty fields an
-- admin has seen and accepted. The card comes back only if another field turns out empty.
-- Backend-only: RLS on, no policies.

create table if not exists event_reviewed_gaps (
  event_id text primary key references events (id) on delete cascade,
  fields text[] not null,
  reviewed_at timestamptz not null default now()
);

alter table event_reviewed_gaps enable row level security;
revoke all on event_reviewed_gaps from anon, authenticated;
grant select, insert, update, delete on event_reviewed_gaps to service_role;
