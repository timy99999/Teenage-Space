-- Where new events are looked for (admin panel → «Источники»). Backend-only: RLS is on
-- and there are deliberately no policies.

create table if not exists event_sources (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(name) between 1 and 120),
  url text not null unique check (url ~* '^https?://'),
  -- Keys of CATS (frontend/src/data/constants.ts)
  categories text[] not null default '{}',
  region text not null default 'Кыргызстан',
  languages text[] not null default '{}' check (languages <@ array['ru', 'ky', 'en']::text[]),
  -- auto = the page can be read by a script; manual = a person has to open it
  access text not null default 'auto' check (access in ('auto', 'manual')),
  check_every_days smallint not null default 7 check (check_every_days between 1 and 365),
  note text not null default '',
  enabled boolean not null default true,
  last_checked_at timestamptz,
  created_at timestamptz not null default now()
);

alter table event_sources enable row level security;
revoke all on event_sources from anon, authenticated;
grant select, insert, update, delete on event_sources to service_role;

-- The starting list; a null last_checked_at means the announcements could not be read.
insert into event_sources (name, url, categories, region, languages, access, check_every_days, note, last_checked_at) values
  ('Sharing is Caring', 'https://t.me/s/shareandcare', '{volunteering,social,eduevent,contest,internship}', 'Кыргызстан', '{ru}', 'auto', 1,
   'Волонтёрство, MUN, конкурсы, квизы в Бишкеке. В постах указано, где, когда и для кого. Встречается реклама и посты только для студентов.', '2026-12-24T12:00:00+06:00'),
  ('EDUgrant KG', 'https://t.me/s/edugrant_kg', '{eduevent,summer,internship,volunteering}', 'Международный', '{ru}', 'auto', 2,
   'Гранты, обмены, стипендии. Много программ для студентов и реклама: проверять возраст.', '2026-12-24T12:00:00+06:00'),
  ('Pathfolio — Кыргызстан', 'https://pathfolio.kz/opportunities?country=KG', '{contest,olympiad,summer,internship,volunteering,hackathon}', 'Международный', '{ru,en}', 'auto', 3,
   'Каталог с дедлайнами. Дату и условия сверять с сайтом организатора.', '2026-12-24T12:00:00+06:00'),
  ('Практикума — для школьников', 'https://www.practicuma.online/events/for-schoolchildren/', '{eduevent,hackathon,contest}', 'Кыргызстан', '{ru}', 'auto', 2,
   'Афиша по дням, здесь же был Bright Hackathon. Много спектаклей и платных развлечений: брать только образовательное.', '2026-12-24T12:00:00+06:00'),
  ('IMO KG — Telegram', 'https://t.me/s/imo_kg', '{olympiad}', 'Кыргызстан', '{ru,ky}', 'auto', 2,
   'Объявления о математических олимпиадах и отборах в сборную.', '2026-12-24T12:00:00+06:00'),
  ('IMO KG — календарь', 'https://imo.kg/', '{olympiad}', 'Кыргызстан', '{ru,ky,en}', 'auto', 14,
   'Календарь математических олимпиад на год.', '2026-12-24T12:00:00+06:00'),
  ('Intellectual JAN', 'https://jan.intellectual.kg/', '{contest,social}', 'Кыргызстан', '{ru}', 'auto', 14,
   'Выставка-конкурс проектов для 8–11 классов и колледжей.', '2026-12-24T12:00:00+06:00'),
  ('UWIS MUN', 'https://t.me/s/uwismun', '{eduevent}', 'Кыргызстан', '{ru,en}', 'auto', 14,
   'Ежегодная модель ООН в Бишкеке.', '2026-12-24T12:00:00+06:00'),
  ('TECHAIM — Technovation Girls', 'https://techaim.asia/technovation_project_about', '{hackathon,contest}', 'Кыргызстан', '{ru,en}', 'auto', 14,
   'Девочки 8–18 лет, бесплатно. Официальный партнёр Technovation в КР.', '2026-12-24T12:00:00+06:00'),
  ('Парк высоких технологий КР', 'https://htp.kg/ru/events/', '{hackathon,eduevent}', 'Кыргызстан', '{ru}', 'auto', 7,
   'Хакатоны и IT-события. Большинство для взрослых специалистов: проверять возраст.', '2026-12-24T12:00:00+06:00'),
  ('Университет Центральной Азии', 'https://www.ucentralasia.org/', '{olympiad,eduevent}', 'Кыргызстан', '{ru,en}', 'auto', 7,
   'Блок Events and Opportunities на главной, в том числе экономическая олимпиада (IEO).', '2026-12-24T12:00:00+06:00'),
  ('GENIUS Olympiad', 'https://geniusolympiad.org/', '{contest,olympiad}', 'Международный', '{en}', 'auto', 30,
   '8–12 классы: наука, искусство, робототехника, код. Финал в США.', '2026-12-24T12:00:00+06:00'),
  ('Международная олимпиада по ИИ (IOAI)', 'https://ioai-official.org/', '{olympiad}', 'Международный', '{en}', 'auto', 30,
   'Участие через национальный отбор.', '2026-12-24T12:00:00+06:00'),
  ('International Young Eco-Hero Awards', 'https://actionfornature.org/eco-hero-awards', '{contest,social}', 'Международный', '{en}', 'auto', 30,
   'Премия за экопроекты, 8–16 лет, весь мир.', '2026-12-24T12:00:00+06:00'),
  ('ЮНИСЕФ в Кыргызстане', 'https://www.unicef.org/kyrgyzstan', '{volunteering,social}', 'Кыргызстан', '{ru,ky,en}', 'auto', 14,
   'Молодёжные инициативы и U-Report (14–28 лет). Наборы бывают нечасто.', '2026-12-24T12:00:00+06:00'),
  ('American Councils Kyrgyzstan', 'https://kyrgyzstan.americancouncils.org/programs-russian', '{summer,eduevent}', 'Кыргызстан', '{ru,ky,en}', 'manual', 14,
   'FLEX и молодёжные STEM-проекты. На сайте только описания программ, дат набора нет: смотреть вручную.', '2026-12-24T12:00:00+06:00'),
  ('Посольство США — программы обмена', 'https://kg.usembassy.gov/ru/exchange-programs/', '{summer,eduevent}', 'Кыргызстан', '{ru,ky,en}', 'manual', 14,
   'Сайт не пускает автоматическую проверку (ошибка 403): открывать в браузере.', null),
  ('Министерство просвещения КР', 'https://egov.kg/ru/ministry/education/news', '{olympiad,contest}', 'Кыргызстан', '{ru,ky}', 'manual', 7,
   'Национальная олимпиада и школьные конкурсы. Автоматически новости не читаются: открывать в браузере.', null),
  ('Министерство культуры, информации и молодёжной политики КР', 'https://egov.kg/ru/ministry/culture', '{contest,social,volunteering}', 'Кыргызстан', '{ru,ky}', 'manual', 14,
   'Молодёжные проекты и конкурсы. Автоматически новости не читаются: открывать в браузере.', null)
on conflict (url) do nothing;
