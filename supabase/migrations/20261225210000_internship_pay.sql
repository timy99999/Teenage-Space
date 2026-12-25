-- Internships only: paid or unpaid. Null everywhere else, and while nobody has chosen.
alter table events add column if not exists internship_pay text
  check (internship_pay in ('paid', 'unpaid'));
alter table submissions add column if not exists internship_pay text
  check (internship_pay in ('paid', 'unpaid'));
