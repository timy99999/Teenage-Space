-- Which advertising link brought a visitor: one row per browser, the first label wins.
create table if not exists traffic_sources (
  session_id uuid primary key,
  source text not null,
  campaign text not null default '',
  landing_path text,
  device_type text not null check (device_type in ('mobile', 'tablet', 'desktop')),
  created_at timestamptz not null default now()
);

create index if not exists traffic_sources_created_idx on traffic_sources (created_at);

alter table traffic_sources enable row level security;

-- Per link, over the people who first arrived through it within the window.
--   new_visitors: nothing recorded from this browser before the click.
--   signups:      a profile created after the click, seen from this browser.
create or replace function public.get_traffic_campaigns(p_days int)
returns table(
  source text,
  campaign text,
  visitors bigint,
  new_visitors bigint,
  signups bigint,
  install_clicks bigint,
  installs bigint
)
language sql
security definer
set search_path = public
as $$
  with s as (
    select * from traffic_sources where created_at >= now() - make_interval(days => p_days)
  ),
  ev as (
    select
      e.session_id,
      bool_or(e.created_at < s.created_at - interval '1 minute') as seen_before,
      bool_or(e.feature = 'app_install_click' and e.created_at >= s.created_at - interval '1 minute') as clicked,
      bool_or(e.feature = 'app_install_done' and e.created_at >= s.created_at - interval '1 minute') as installed
    from traffic_events e
    join s on s.session_id = e.session_id
    group by e.session_id
  ),
  reg as (
    select distinct e.session_id, p.id as user_id
    from traffic_events e
    join s on s.session_id = e.session_id
    join profiles p on p.id = e.user_id
    where p.created_at >= s.created_at - interval '1 minute'
  ),
  signups as (
    select s.source, s.campaign, count(distinct reg.user_id) as n
    from reg join s on s.session_id = reg.session_id
    group by s.source, s.campaign
  )
  select
    s.source,
    s.campaign,
    count(*),
    count(*) filter (where not coalesce(ev.seen_before, false)),
    coalesce(max(signups.n), 0),
    count(*) filter (where ev.clicked),
    count(*) filter (where ev.installed)
  from s
  left join ev on ev.session_id = s.session_id
  left join signups on signups.source = s.source and signups.campaign = s.campaign
  group by s.source, s.campaign
  order by count(*) desc;
$$;

revoke all on function public.get_traffic_campaigns(int) from public, anon, authenticated;
grant execute on function public.get_traffic_campaigns(int) to service_role;

create index if not exists traffic_events_session_idx on traffic_events (session_id);
