-- The personal cabinet as its own group in the feature ranking. cabinet_open covers every
-- page of it, present and future: the page's name goes into detail. What users write in
-- the cabinet is never recorded (privacy policy, «Аналитика»).

insert into traffic_feature_catalog (feature, feature_group, label, detail_meaning, sort_order) values
  ('cabinet_open',        'cabinet', 'Открыл личный кабинет',       'какая страница', 13),
  ('calendar_own_edit',   'cabinet', 'Изменил своё мероприятие',    null,             17),
  ('calendar_own_remove', 'cabinet', 'Удалил своё мероприятие',     null,             18)
on conflict (feature) do nothing;

update traffic_feature_catalog set feature_group = 'cabinet'
  where feature in ('calendar_add', 'calendar_remove', 'calendar_own_add');
