-- Offering the site as an app: who presses the button, and who ends up installing it.
insert into traffic_feature_catalog (feature, feature_group, label, detail_meaning, sort_order) values
  ('app_install_click', 'engagement', 'Нажал «Скачать приложение»', 'откуда: каталог, страница или профиль', 90),
  ('app_install_done',  'engagement', 'Установил приложение',       null,                                    91),
  ('app_share',         'engagement', 'Поделился приложением',      null,                                    92)
on conflict (feature) do nothing;
