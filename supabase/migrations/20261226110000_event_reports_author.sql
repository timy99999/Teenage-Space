-- Reports about errors on events are signed now, and admins are notified of them.

-- Null for the ones sent before, and for people who deleted their account since.
alter table event_reports add column if not exists user_id uuid references auth.users (id) on delete set null;
create index if not exists event_reports_user_id_idx on event_reports (user_id);

-- An admin's own switch on the «Проверка» page, for push and the bot alike.
alter table push_settings add column if not exists reports boolean not null default true;

alter table push_queue drop constraint if exists push_queue_kind_check;
alter table push_queue add constraint push_queue_kind_check
  check (kind in ('deadlines', 'events', 'recommendations', 'submissions', 'habits', 'tasks', 'reports'));

create or replace view push_recipients with (security_invoker = on) as
  select p.id as user_id,
         p.birth_date,
         p.interests,
         coalesce(s.deadlines, true) as deadlines,
         coalesce(s.events, true) as events,
         coalesce(s.recommendations, true) as recommendations,
         coalesce(s.submissions, true) as submissions,
         coalesce(h.remind = 'push', false) as habits,
         coalesce(t.remind_push, false) as tasks,
         -- Admins only, so one who has lost the right gets nothing that was still waiting.
         coalesce(s.reports, true)
           and (p.role = 'super_admin' or (p.role = 'admin' and p.admin_perms ->> 'checks' = 'true')) as reports
  from profiles p
  left join push_settings s on s.user_id = p.id
  left join habit_settings h on h.user_id = p.id
  left join planner_settings t on t.user_id = p.id
  where not p.is_banned
    and exists (select 1 from push_subscriptions d where d.user_id = p.id);
