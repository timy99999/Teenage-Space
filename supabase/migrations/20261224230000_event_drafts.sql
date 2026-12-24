-- Events found in event_sources and waiting for an admin's approval (admin panel →
-- «Черновики»). Kept apart from events so that nothing here can reach the site, the bot
-- or the notifications before it is published. Backend-only: RLS on, no policies.

create table if not exists event_drafts (
  -- Becomes the id of the published event, so a draft cannot be published twice.
  id uuid primary key default gen_random_uuid(),
  -- The body of POST /admin/events (CreateEventDto); fields may still be missing.
  payload jsonb not null default '{}' check (jsonb_typeof(payload) = 'object'),
  -- The page or post it was found on.
  source_url text check (source_url ~* '^https?://'),
  created_at timestamptz not null default now()
);

alter table event_drafts enable row level security;
revoke all on event_drafts from anon, authenticated;
grant select, insert, update, delete on event_drafts to service_role;
