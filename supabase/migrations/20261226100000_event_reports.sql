-- «Сообщить об ошибке» on an opened event: what a visitor wrote, shown to admins on the
-- «Проверка» page. Anonymous on purpose: nothing says who sent it. A report is deleted
-- once an admin has dealt with it. Backend-only: RLS on, no policies.

create table if not exists event_reports (
  id uuid primary key default gen_random_uuid(),
  event_id text not null references events (id) on delete cascade,
  message text not null check (length(message) between 1 and 1000),
  created_at timestamptz not null default now()
);
create index if not exists event_reports_event_id_idx on event_reports (event_id);

alter table event_reports enable row level security;
revoke all on event_reports from anon, authenticated;
grant select, insert, update, delete on event_reports to service_role;
