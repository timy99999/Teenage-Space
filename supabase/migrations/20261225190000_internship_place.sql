-- Internships only: in Bishkek or abroad. Null everywhere else, and while nobody has chosen.
alter table events add column if not exists internship_place text
  check (internship_place in ('bishkek', 'abroad'));
alter table submissions add column if not exists internship_place text
  check (internship_place in ('bishkek', 'abroad'));
