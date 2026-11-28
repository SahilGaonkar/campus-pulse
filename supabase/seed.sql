begin;

insert into public.departments (code, name)
values
  ('CS', 'Computer Science & Data Science'),
  ('EXAM', 'Examination Cell'),
  ('SERVICES', 'Student Services & Admissions'),
  ('IT', 'Campus IT & Administration')
on conflict (code) do nothing;

insert into public.courses (department_id, code, name, total_semesters)
select d.id, course.code, course.name, course.semesters
from public.departments d
cross join (values ('MSCI-DS', 'MScI Data Science', 8), ('BSC-CS', 'B.Sc. Computer Science', 6))
  as course(code, name, semesters)
where d.code = 'CS'
on conflict (code) do nothing;

insert into public.categories (slug, name, icon, color_hex, sort_order)
values
  ('exams', 'Exams', 'ClipboardCheck', '#1E3A8A', 10),
  ('timetable', 'Timetable', 'CalendarDays', '#4338CA', 20),
  ('assignments', 'Assignments', 'NotebookPen', '#065F46', 30),
  ('fees', 'Fees', 'Receipt', '#92400E', 40),
  ('forms', 'Forms', 'FileText', '#155E75', 50),
  ('events', 'Events', 'Megaphone', '#6B21A8', 60),
  ('holidays', 'Holidays', 'CalendarOff', '#374151', 70),
  ('results', 'Results', 'Award', '#9F1239', 80)
on conflict (slug) do nothing;

-- The first run installs the catalogs. The bootstrap provisions the publishers
-- and then reruns this file to publish the example notices.
do $$
declare
  faculty_id uuid;
  exam_id uuid;
  services_id uuid;
  cs_id uuid := (select id from public.departments where code = 'CS');
  msc_id uuid := (select id from public.courses where code = 'MSCI-DS');
  exams_id uuid := (select id from public.categories where slug = 'exams');
  timetable_id uuid := (select id from public.categories where slug = 'timetable');
  assignments_id uuid := (select id from public.categories where slug = 'assignments');
  fees_id uuid := (select id from public.categories where slug = 'fees');
  forms_id uuid := (select id from public.categories where slug = 'forms');
  lab_notice constant uuid := '20260000-0000-4000-8000-000000000001';
  assessment_year integer := extract(year from current_date);
  assessment_date date;
begin
  select id into faculty_id from auth.users where raw_app_meta_data ->> 'campus_persona' = 'neha';
  select id into exam_id from auth.users where raw_app_meta_data ->> 'campus_persona' = 'prakash';
  select id into services_id from auth.users where raw_app_meta_data ->> 'campus_persona' = 'sunita';

  if faculty_id is null or exam_id is null or services_id is null then
    raise notice 'Campus catalogs ready. Run bootstrap-db.mjs to create demo publishers and publish their notices.';
    return;
  end if;

  assessment_date := make_date(assessment_year, 9, 25);
  if assessment_date <= current_date then assessment_date := make_date(assessment_year + 1, 9, 25); end if;

  insert into public.announcements
    (id, title, body, category_id, publisher_id, department_id, course_id, semester, event_date, event_time, location)
  values
    (lab_notice, 'DS Lab Shifted to Room C-301', 'Bring your campus ID and the notebook for the feature engineering lab. The practical starts at the scheduled time.',
     timetable_id, faculty_id, cs_id, msc_id, 5, current_date + 5, '10:00', 'B-204')
  on conflict (id) do nothing;

  if found then
    update public.announcements set location = 'C-301' where id = lab_notice;
  end if;

  insert into public.announcements
    (id, title, body, category_id, publisher_id, department_id, course_id, semester, event_date, event_time, location, conflict_key)
  values
    ('20260000-0000-4000-8000-000000000002', 'Internal Assessment — Sem 5', 'The department timetable lists this sitting for the first internal assessment. Bring a calculator and your campus ID.',
     exams_id, faculty_id, cs_id, msc_id, 5, assessment_date, '09:30', 'B-204', 'sem5-internal-assessment'),
    ('20260000-0000-4000-8000-000000000003', 'Internal Assessment — Sem 5 (Examination Cell)', 'The Examination Cell confirms the revised sitting for the first internal assessment. Report 20 minutes early with your campus ID.',
     exams_id, exam_id, cs_id, msc_id, 5, assessment_date + 2, '09:30', 'Exam Hall A', 'sem5-internal-assessment')
  on conflict (id) do nothing;

  insert into public.announcements
    (id, title, body, category_id, publisher_id, department_id, course_id, deadline_at)
  values
    ('20260000-0000-4000-8000-000000000004', 'Submit the Exam Registration Form', 'Download the registration form and submit the completed copy to the Examination Cell with your campus ID.',
     forms_id, exam_id, null, null, ((current_date + 14) + time '16:00') at time zone 'Asia/Kolkata'),
    ('20260000-0000-4000-8000-000000000005', 'Semester Fee Receipt Submission', 'After paying through the campus fee counter, use the receipt cover sheet to submit proof of payment to Student Services.',
     fees_id, services_id, null, null, ((current_date + 21) + time '16:00') at time zone 'Asia/Kolkata'),
    ('20260000-0000-4000-8000-000000000006', 'Data Cleaning Assignment', 'Submit your notebook, the resulting dataset, and a brief description of how you handled missing values.',
     assignments_id, faculty_id, cs_id, msc_id, ((current_date + 7) + time '17:00') at time zone 'Asia/Kolkata')
  on conflict (id) do nothing;
end;
$$;

commit;
