-- User interests and event recommendations.
--
-- profiles.interests and events.themes share one vocabulary, whose source of truth is
-- backend/src/common/interests.ts. There is deliberately no CHECK listing the keys: the
-- API validates them, and adding an interest should not need a migration.

alter table profiles add column if not exists interests text[] not null default '{}';

-- When the recommendation fan-out processed this event; null = still to be announced.
-- Everything published before the feature existed counts as announced, so launching it
-- does not message people about the whole back catalogue. The backfill is tied to the
-- column's creation: re-running this file must not swallow events awaiting fan-out.
do $$
begin
  if not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'events' and column_name = 'recommended_at'
  ) then
    alter table events add column recommended_at timestamptz;
    update events set recommended_at = now();
  end if;
end $$;

create index if not exists events_recommendation_pending_idx
  on events (created_at) where recommended_at is null;

-- Lets the fan-out be re-run safely: one event reaches one chat at most once. A plain
-- (not partial) unique index, because PostgREST upserts can only target those; ordinary
-- plan reminders leave the key null, and nulls never conflict.
alter table bot_reminders add column if not exists dedupe_key text;
create unique index if not exists bot_reminders_dedupe_key_idx on bot_reminders (dedupe_key);

insert into traffic_feature_catalog (feature, feature_group, label, detail_meaning, sort_order) values
  ('recommended_open', 'discovery', 'Открыл «Рекомендованные»', null,                          24),
  ('interests_save',   'account',   'Сохранил интересы',        'сколько интересов выбрано',   57),
  ('interests_skip',   'account',   'Пропустил выбор интересов', null,                         58)
on conflict (feature) do nothing;

-- Themes that no longer exist. it / eco / media / mun keep their keys.
update events set themes = array_remove(array_remove(themes, 'sport'), 'other')
  where themes && array['sport', 'other'];
update submissions set themes = array_remove(array_remove(themes, 'sport'), 'other')
  where themes && array['sport', 'other'];

-- Tag the events that were open at launch (list approved by the owner). Only fills
-- gaps, so a theme an admin has set in the meantime wins.
update events e set themes = t.themes
from (values
  ('9257f53f-b49d-4db7-b8b9-ebee2b2ad64f', array['summer', 'science']),
  ('289b27f6-36e3-41f7-b1b8-aeb635722d11', array['summer', 'science', 'exchange']),
  ('d6d9a1c3-635d-47f0-ba2d-dc56316984ee', array['eco', 'design']),
  ('a28d5dfe-7f80-48e5-9392-e7deb9fef5d5', array['projects', 'innovation', 'design', 'it', 'ai', 'social_startups']),
  ('aacc487a-38a0-48d8-8e03-da6bf1e32c94', array['volunteering']),
  ('ee61d456-4e32-4c63-9dbb-8c20d56bd99d', array['social_startups', 'business', 'innovation']),
  ('e6901c2e-aca9-46c8-b0f9-41c093d23022', array['essay', 'ai', 'innovation']),
  ('d73d59ee-59bf-414b-bed4-6114ed605c26', array['science', 'it']),
  ('e86e1728-8671-4e92-9777-f51ad2f42a53', array['essay']),
  ('43d03d3d-ecfc-4757-a5fa-fb8b79e94c6b', array['mun']),
  ('3dc7e4d8-e4a1-4e76-bace-bf4b9414c757', array['volunteering']),
  ('93c13d5c-75e6-4c70-8f9c-eab571332744', array['speaking']),
  ('45985b0a-8af5-48b0-b699-0e2a6ce7fb0b', array['volunteering', 'eco']),
  ('b2cadc56-3dba-4d30-8d3d-6384372b4785', array['science', 'projects']),
  ('14ffe151-77f8-413b-a92c-57cb9742f803', array['social_startups', 'business']),
  ('c5d45904-13d0-42eb-a690-ea3cc7881850', array['speaking'])
) as t(id, themes)
where e.id = t.id and e.themes = '{}';

update events set themes = array['eco', 'projects']
  where id = 'fc1b0d68-a0bb-4dea-8ab7-bc54bda87821' and themes = array['eco'];
