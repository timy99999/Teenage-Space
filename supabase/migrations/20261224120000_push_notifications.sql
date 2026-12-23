-- Web push: the devices to send to, what each person wants to hear about, and the queue.
-- Backend-only, like bot_reminders: RLS is on and there are deliberately no policies.

create table if not exists push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  -- Issued by the browser, one per device. Unique, so that a phone which changes hands
  -- moves to the new account instead of receiving both.
  endpoint text not null unique,
  p256dh text not null,
  auth text not null,
  created_at timestamptz not null default now()
);

create index if not exists push_subscriptions_user_id_idx on push_subscriptions (user_id);
alter table push_subscriptions enable row level security;

-- No row means everything is on: turning push on is itself the opt-in.
create table if not exists push_settings (
  user_id uuid primary key references auth.users (id) on delete cascade,
  deadlines boolean not null default true,
  events boolean not null default true,
  recommendations boolean not null default true,
  submissions boolean not null default true
);

alter table push_settings enable row level security;

create table if not exists push_queue (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  -- which setting governs it
  kind text not null check (kind in ('deadlines', 'events', 'recommendations', 'submissions')),
  payload jsonb not null,
  -- Lets the planner re-run safely: one notification is queued at most once.
  dedupe_key text not null unique,
  fire_at timestamptz not null default now(),
  -- "Tomorrow is the deadline" must not arrive tomorrow.
  expires_at timestamptz not null,
  sent_at timestamptz,
  attempts int not null default 0,
  last_error text,
  created_at timestamptz not null default now()
);

create index if not exists push_queue_due_idx on push_queue (fire_at) where sent_at is null;
create index if not exists push_queue_user_id_idx on push_queue (user_id);
create index if not exists push_queue_expires_at_idx on push_queue (expires_at);
alter table push_queue enable row level security;

-- Everyone who can be notified at all, with their settings filled in.
create or replace view push_recipients with (security_invoker = on) as
  select p.id as user_id,
         p.birth_date,
         p.interests,
         coalesce(s.deadlines, true) as deadlines,
         coalesce(s.events, true) as events,
         coalesce(s.recommendations, true) as recommendations,
         coalesce(s.submissions, true) as submissions
  from profiles p
  left join push_settings s on s.user_id = p.id
  where not p.is_banned
    and exists (select 1 from push_subscriptions d where d.user_id = p.id);

revoke all on push_subscriptions, push_settings, push_queue, push_recipients from anon, authenticated;
grant select, insert, update, delete on push_subscriptions, push_settings, push_queue to service_role;
grant select on push_recipients to service_role;
