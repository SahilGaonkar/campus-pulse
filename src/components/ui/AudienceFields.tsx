import type { Audience, Course, Department } from '../../lib/database.types';
import { Option, Options } from './Form';

export function AudienceFields({ audience, departments, courses, onChange, lockDepartment = false }: {
  audience: Audience; departments: Department[]; courses: Course[];
  onChange: (value: Audience) => void; lockDepartment?: boolean;
}) {
  const course = courses.find(({ id }) => id === audience.course_id);
  return (
    <>
      <Options label="Department">
        {!lockDepartment && <Option label="All departments" selected={!audience.department_id}
          onPress={() => onChange({ department_id: null, course_id: null, semester: null })} />}
        {departments.filter(({ id }) => !lockDepartment || id === audience.department_id).map(({ id, name }) =>
          <Option key={id} label={name} selected={id === audience.department_id} onPress={() => {
            if (id !== audience.department_id) onChange({ department_id: id, course_id: null, semester: null });
          }} />)}
      </Options>
      <Options label="Course">
        <Option label="All courses" selected={!audience.course_id}
          onPress={() => onChange({ ...audience, course_id: null, semester: null })} />
        {courses.filter(({ department_id }) => department_id === audience.department_id).map(({ id, name }) =>
          <Option key={id} label={name} selected={id === audience.course_id}
            onPress={() => onChange({ ...audience, course_id: id, semester: id === audience.course_id ? audience.semester : null })} />)}
      </Options>
      <Options label="Semester">
        <Option label="All semesters" selected={!audience.semester} onPress={() => onChange({ ...audience, semester: null })} />
        {Array.from({ length: Math.min(course?.total_semesters ?? 8, 8) }, (_, i) => i + 1).map((semester) =>
          <Option key={semester} label={String(semester)} selected={semester === audience.semester}
            onPress={() => onChange({ ...audience, semester })} />)}
      </Options>
    </>
  );
}
