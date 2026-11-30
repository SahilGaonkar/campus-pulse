import { Link } from 'expo-router';
import { useCallback, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { styles as cardStyles } from '../../components/announcements/AnnouncementCard';
import { BouncyPressable } from '../../components/ui/BouncyPressable';
import { CampusScreen } from '../../components/ui/CampusScreen';
import { TimePickerField } from '../../components/ui/DateTimePickerField';
import { Field, FormMessage, Option, Options, Submit, formStyles } from '../../components/ui/Form';
import { SkeletonCards } from '../../components/ui/Skeleton';
import { allRows, catalog, directory, errorMessage, rows, subjectList, useCampusData } from '../../lib/campus';
import type { TimetableEntry, TimetableSlotType } from '../../lib/database.types';
import { supabase } from '../../lib/supabase';
import { useAuth } from '../../providers/AuthProvider';
import { colors, layout, spacing, statusColors, typography } from '../../theme/tokens';

const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'] as const;
type DayOfWeek = typeof DAYS[number];

const SLOT_TYPES: { label: string; value: TimetableSlotType }[] = [
  { label: 'Lecture', value: 'lecture' },
  { label: 'Lunch Break', value: 'lunch_break' },
  { label: 'Empty Slot / Self Study', value: 'empty_slot' },
];

const live = ['timetable_entries', 'announcements', 'classrooms'] as const;

export default function TimetableScreen() {
  const { profile } = useAuth();
  const isStudent = profile?.role === 'student';
  const isFaculty = profile?.role === 'faculty';
  const canManageTimetable = Boolean(
    profile && (profile.role === 'faculty' || profile.role === 'dept_coordinator' || profile.role === 'office_staff' || profile.role === 'admin'),
  );
  const isStaffOrAdmin = Boolean(
    profile && (profile.role === 'office_staff' || profile.role === 'dept_coordinator' || profile.role === 'admin'),
  );

  const [selectedDay, setSelectedDay] = useState<DayOfWeek>('Monday');
  const [selectedCourseId, setSelectedCourseId] = useState<string>('');
  const [selectedSemester, setSelectedSemester] = useState<number>(1);
  const [facultyScheduleMode, setFacultyScheduleMode] = useState<'my' | 'all'>('my');
  const [showEditor, setShowEditor] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);

  // Form states for staff timetable input
  const [formSlotType, setFormSlotType] = useState<TimetableSlotType>('lecture');
  const [formLectureType, setFormLectureType] = useState<'theory' | 'lab'>('theory');
  const [formCourseId, setFormCourseId] = useState<string>('');
  const [formSemester, setFormSemester] = useState<number>(1);
  const [formDay, setFormDay] = useState<DayOfWeek>('Monday');
  const [formSubjectName, setFormSubjectName] = useState('');
  const [formFacultyId, setFormFacultyId] = useState('');
  const [formSubjectId, setFormSubjectId] = useState('');
  const [formClassroomId, setFormClassroomId] = useState('');
  const [formPeriodLabel, setFormPeriodLabel] = useState('Lecture');
  const [formStartTime, setFormStartTime] = useState('09:00');
  const [formEndTime, setFormEndTime] = useState('10:00');
  const [formNotes, setFormNotes] = useState('');

  const [toast, setToast] = useState('');
  const [error, setError] = useState('');
  const [validateEntry, setValidateEntry] = useState(false);
  const [deleteErrorId, setDeleteErrorId] = useState<string | null>(null);
  const timePattern = /^(?:[01]\d|2[0-3]):[0-5]\d$/;
  const startTimeError = timePattern.test(formStartTime) ? '' : 'Choose a start time.';
  const endTimeError = !timePattern.test(formEndTime)
    ? 'Choose an end time.'
    : !startTimeError && formEndTime <= formStartTime
      ? 'Choose an end time after the start time.'
      : '';
  const [busy, setBusy] = useState(false);

  const load = useCallback(async (signal: AbortSignal) => {
    const [entries, reference, people, subjects, classroomsRes] = await Promise.all([
      allRows<TimetableEntry>((from, to) =>
        supabase
          .from('timetable_entries')
          .select('*')
          .order('start_time', { ascending: true })
          .order('id')
          .range(from, to)
          .abortSignal(signal),
      ),
      catalog(signal),
      directory(signal),
      subjectList(signal),
      supabase
        .from('classrooms')
        .select('*')
        .order('room_code', { ascending: true })
        .abortSignal(signal),
    ]);

    return {
      entries,
      ...reference,
      people,
      subjects,
      classrooms: rows(classroomsRes),
    };
  }, []);

  const { data, loading, error: loadError, refresh } = useCampusData(load, live);

  // Active viewing course & semester (defaults to profile course if student)
  const activeCourseId = selectedCourseId || profile?.course_id || data?.courses[0]?.id || '';
  const activeSemester = profile?.semester && !selectedCourseId ? profile.semester : selectedSemester;

  const currentViewingCourse = data?.courses.find((c) => c.id === activeCourseId);
  const courseMap = new Map(data?.courses.map((c) => [c.id, c.name]) ?? []);

  // Strictly filter for pure faculty accounts (no student or office staff accounts)
  const pureFacultyList = (data?.people ?? []).filter((p) => p.role === 'faculty');
  const peopleMap = new Map(data?.people.map((p) => [p.id, p.full_name]) ?? []);
  const classroomsList = data?.classrooms ?? [];
  const roomsForSlot = classroomsList.filter((room) => room.is_active && (
    formSlotType !== 'lecture' ||
    room.room_type === 'class_and_lab' ||
    room.room_type === (formLectureType === 'lab' ? 'lab' : 'classroom')
  ));
  const selectedRoom = formSlotType === 'lunch_break'
    ? undefined
    : roomsForSlot.find((room) => room.room_code === formClassroomId);

  // Entries for the chosen day
  const dayEntries = (data?.entries ?? []).filter((entry) => {
    const matchesDay = entry.day_of_week === selectedDay;
    if (!matchesDay) return false;

    // Faculty schedule linked to Faculty ID (skip lunch/empty unless part of their course)
    if (isFaculty && facultyScheduleMode === 'my') {
      return entry.faculty_id === profile?.id;
    }

    // Student schedule linked to student's enrolled course and semester
    if (isStudent) {
      return entry.course_id === profile?.course_id && entry.semester === (profile?.semester ?? 1);
    }

    // Staff/admin or browse mode
    return entry.course_id === activeCourseId && entry.semester === activeSemester;
  });

  // Check if timetable has been uploaded at all for student's course and semester
  const studentCourseEntriesTotal = isStudent
    ? (data?.entries ?? []).filter((e) => e.course_id === profile?.course_id && e.semester === (profile?.semester ?? 1)).length
    : 1;

  // Selected course inside the form
  const effectiveFormCourseId = formCourseId || activeCourseId;
  const courseError = effectiveFormCourseId ? '' : 'Choose a course.';
  const labelError = formPeriodLabel.trim() ? '' : 'Enter a lecture label.';
  const subjectError = formSlotType === 'lecture' && !formSubjectName.trim() ? 'Enter the subject name and code.' : '';
  const facultyError = formSlotType === 'lecture' && !formFacultyId ? 'Choose the faculty member teaching this lecture.' : '';
  const roomError = !selectedRoom
    ? formSlotType === 'lecture'
      ? 'Choose a classroom or lab.'
      : formSlotType === 'empty_slot' && formClassroomId
        ? 'Choose an available room or select No room.'
        : ''
    : '';
  const formCourse = data?.courses.find((c) => c.id === effectiveFormCourseId);
  const subjectsForFormCourse = (data?.subjects ?? []).filter(
    (s) => s.course_id === effectiveFormCourseId && s.semester === formSemester,
  );

  // 1. Classroom conflict check: cannot double book the same room at the same time
  function checkClassroomConflict(classroomId: string, day: DayOfWeek, start: string, end: string, excludeId?: string | null) {
    if (!classroomId.trim()) return null;
    return (data?.entries ?? []).find(
      (entry) =>
        entry.id !== excludeId &&
        entry.slot_type !== 'lunch_break' &&
        entry.classroom_id &&
        entry.classroom_id.trim().toLowerCase() === classroomId.trim().toLowerCase() &&
        entry.day_of_week === day &&
        entry.start_time < end && start < entry.end_time,
    );
  }

  // 2. Faculty conflict check: cannot double book faculty for another class at that time
  function checkFacultyConflict(facultyId: string, day: DayOfWeek, start: string, end: string, excludeId?: string | null) {
    if (!facultyId) return null;
    return (data?.entries ?? []).find(
      (entry) =>
        entry.id !== excludeId &&
        entry.faculty_id === facultyId &&
        entry.day_of_week === day &&
        entry.start_time < end && start < entry.end_time,
    );
  }

  // 3. Course/Semester conflict check: cannot schedule 2 different lectures at the same time for this course/sem
  function checkCourseConflict(courseId: string, sem: number, day: DayOfWeek, start: string, end: string, excludeId?: string | null) {
    return (data?.entries ?? []).find(
      (entry) =>
        entry.id !== excludeId &&
        entry.course_id === courseId &&
        entry.semester === sem &&
        entry.day_of_week === day &&
        entry.start_time < end && start < entry.end_time,
    );
  }

  function openCreateForm() {
    setValidateEntry(false);
    setError('');
    setEditingId(null);
    setFormSlotType('lecture');
    setFormLectureType('theory');
    setFormCourseId(activeCourseId);
    setFormSemester(activeSemester);
    setFormDay(selectedDay);
    setFormSubjectName('');
    setFormSubjectId('');
    setFormClassroomId('');
    setFormFacultyId(pureFacultyList[0]?.id || '');
    setFormPeriodLabel('Lecture');
    setFormStartTime('09:00');
    setFormEndTime('10:00');
    setFormNotes('');
    setShowEditor(true);
  }

  function openEditForm(entry: TimetableEntry) {
    setEditingId(entry.id);
    setFormSlotType(entry.slot_type || 'lecture');
    setFormLectureType(entry.lecture_type ??
      (classroomsList.find((room) => room.room_code === entry.classroom_id)?.room_type === 'lab' ? 'lab' : 'theory'));
    setFormCourseId(entry.course_id);
    setFormSemester(entry.semester);
    setFormDay(entry.day_of_week as DayOfWeek);
    setFormSubjectName(entry.subject_name);
    setFormSubjectId(entry.subject_id ?? '');
    setFormClassroomId(entry.slot_type === 'lunch_break' ? '' : entry.classroom_id || '');
    setFormFacultyId(entry.faculty_id || '');
    setFormPeriodLabel(entry.period_label);
    setValidateEntry(false);
    setError('');
    setFormStartTime(entry.start_time.slice(0, 5));
    setFormEndTime(entry.end_time.slice(0, 5));
    setFormNotes(entry.notes ?? '');
    setShowEditor(true);
  }

  async function handleSaveEntry() {
    if (!canManageTimetable || busy) return;
    setError('');
    setValidateEntry(true);
    if (courseError || labelError || subjectError || facultyError || roomError || startTimeError || endTimeError) return;
    const startTime = formStartTime.trim();
    const endTime = formEndTime.trim();

    // Conflict Check 1: Course/Semester overlap
    const courseConflict = checkCourseConflict(effectiveFormCourseId, formSemester, formDay, startTime, endTime, editingId);
    if (courseConflict) {
      setError(
        `Course conflict! ${courseMap.get(effectiveFormCourseId) ?? 'This course'} (Sem ${formSemester}) already has "${courseConflict.subject_name}" scheduled on ${formDay} at ${formStartTime}.`,
      );
      return;
    }

    // Conflict Check 2: Classroom overlap (for slots with rooms)
    if (selectedRoom) {
      const roomConflict = checkClassroomConflict(selectedRoom.room_code, formDay, startTime, endTime, editingId);
      if (roomConflict) {
        const bookedCourse = courseMap.get(roomConflict.course_id) ?? 'Another course';
        setError(
          `Classroom conflict! Room "${formClassroomId}" is already booked on ${formDay} at ${formStartTime} by ${bookedCourse} (Sem ${roomConflict.semester}) for "${roomConflict.subject_name}".`,
        );
        return;
      }
    }

    // Conflict Check 3: Faculty overlap (for lectures with faculty)
    if (formSlotType === 'lecture' && formFacultyId) {
      const facultyConflict = checkFacultyConflict(formFacultyId, formDay, startTime, endTime, editingId);
      if (facultyConflict) {
        const facName = peopleMap.get(formFacultyId) ?? 'Faculty';
        const otherCourse = courseMap.get(facultyConflict.course_id) ?? 'another course';
        setError(
          `Faculty conflict! ${facName} is already assigned to ${otherCourse} (Sem ${facultyConflict.semester}) for "${facultyConflict.subject_name}" on ${formDay} at ${formStartTime}. A faculty cannot be in two places at once!`,
        );
        return;
      }
    }

    setBusy(true);
    setError('');
    try {
      const subjectDisplayName =
        formSlotType === 'lunch_break'
          ? (formSubjectName.trim() || 'Lunch Break')
          : formSlotType === 'empty_slot'
          ? (formSubjectName.trim() || 'Free / Self-Study Slot')
          : formSubjectName.trim();

      const payload = {
        course_id: effectiveFormCourseId,
        semester: formSemester,
        faculty_id: formSlotType === 'lecture' ? formFacultyId : null,
        subject_id: formSlotType === 'lecture' ? (formSubjectId || null) : null,
        subject_name: subjectDisplayName,
        classroom_id: selectedRoom?.room_code ?? null,
        day_of_week: formDay,
        period_label: formPeriodLabel.trim(),
        slot_type: formSlotType,
        lecture_type: formSlotType === 'lecture' ? formLectureType : null,
        start_time: startTime,
        end_time: endTime,
        notes: formNotes.trim() || null,
        updated_by: profile?.id || null,
        is_edited: Boolean(editingId),
        last_edit_summary: `${subjectDisplayName} on ${formDay} (${startTime}-${endTime})${selectedRoom ? ` in ${selectedRoom.room_code}` : ''}`,
        updated_at: new Date().toISOString(),
      };

      const timetableCategory = data?.categories.find((c) => c.slug === 'timetable');

      if (editingId) {
        const { error: updateError } = await supabase
          .from('timetable_entries')
          .update(payload)
          .eq('id', editingId);
        if (updateError) throw updateError;

        // Auto-generate notification announcement to inform students and faculty of timetable change
        if (timetableCategory && profile) {
          try {
            await supabase.from('announcements').insert({
              title: `Timetable Revised: ${subjectDisplayName} (${formDay})`,
              body: `The schedule for ${subjectDisplayName} on ${formDay} has been updated to ${payload.classroom_id ? `Room ${payload.classroom_id}` : 'assigned slot'} during ${formPeriodLabel}.`,
              category_id: timetableCategory.id,
              publisher_id: profile.id,
              course_id: effectiveFormCourseId,
              semester: formSemester,
            });
          } catch {
            // Non-blocking broadcast
          }
        }
        setToast('Timetable entry updated and revision notice broadcasted!');
      } else {
        const { error: insertError } = await supabase.from('timetable_entries').insert(payload);
        if (insertError) throw insertError;

        // Broadcast notification of new timetable schedule
        if (timetableCategory && profile) {
          try {
            await supabase.from('announcements').insert({
              title: `New Timetable Lecture: ${subjectDisplayName} (${formDay})`,
              body: `Schedule for ${subjectDisplayName} added on ${formDay} ${payload.classroom_id ? `in Room ${payload.classroom_id}` : ''} during ${formPeriodLabel}.`,
              category_id: timetableCategory.id,
              publisher_id: profile.id,
              course_id: effectiveFormCourseId,
              semester: formSemester,
            });
          } catch {
            // Non-blocking broadcast
          }
        }
        setToast('Timetable entry added and broadcasted to campus feed!');
      }

      setShowEditor(false);
      setEditingId(null);
      refresh();
    } catch (failure) {
      setError(errorMessage(failure, 'Could not save the timetable slot. Please try again.'));
    } finally {
      setBusy(false);
    }
  }

  async function handleDeleteEntry(id: string) {
    if (busy) return;
    setBusy(true);
    setError('');
    setDeleteErrorId(null);
    try {
      const { error: delError } = await supabase.from('timetable_entries').delete().eq('id', id);
      if (delError) throw delError;
      setToast('Timetable entry removed.');
      refresh();
    } catch {
      setDeleteErrorId(id);
    } finally {
      setBusy(false);
    }
  }

  return (
    <CampusScreen title="Timetable Management" backHref="/(tabs)">
      {toast ? <View style={styles.toastBanner}><FormMessage message={toast} /></View> : null}
      {loadError ? <FormMessage error message={loadError} /> : null}

      {/* Quick Integration & Context Header */}
      <View style={[formStyles.panel, { backgroundColor: colors.pastelMint, paddingVertical: 10, gap: 6 }]}>
        <View style={[cardStyles.line, { justifyContent: 'space-between', flexWrap: 'wrap' }]}>
          <Text style={[formStyles.subheading, { fontSize: 15 }]}>Academic Timetables</Text>
          <View style={[cardStyles.line, { gap: spacing.sm }]}>
            <Link href="/(tabs)/calendar" style={formStyles.link}>
              ← Calendar
            </Link>
            {isStaffOrAdmin && (
              <Link href="/classrooms" style={[formStyles.link, { color: colors.inkPrimary }]}>
                Manage Classrooms →
              </Link>
            )}
            <Link href="/(tabs)/queries" style={formStyles.link}>
              Ask Office Staff →
            </Link>
          </View>
        </View>
        <Text style={formStyles.body}>
          {isStudent
            ? `Day-wise schedule for ${profile?.institutional_id || 'Student'}.`
            : isFaculty
            ? `Teaching lectures linked to Faculty ID: ${profile?.institutional_id || profile?.id.slice(0, 8)}.`
            : 'Office staff management console: Input and update course timetables with room and faculty conflict prevention.'}
        </Text>
      </View>

      {canManageTimetable && (
        <Options label="Timetable Management">
          <Option label="View Course Timetable" selected={!showEditor} onPress={() => {
            if (busy || !showEditor) return;
            setShowEditor(false);
            setEditingId(null);
            setError('');
          }} />
          <Option label="Input New Timetable" selected={showEditor} onPress={() => {
            if (busy || showEditor) return;
            setError('');
            openCreateForm();
          }} />
        </Options>
      )}

      {!showEditor && (
      <>
      {/* Faculty Mode Switcher */}
      {isFaculty ? (
        <Options label="Schedule Mode">
          <Option
            label="My Teaching Schedule (Linked to Faculty ID)"
            selected={facultyScheduleMode === 'my'}
            onPress={() => setFacultyScheduleMode('my')}
          />
          <Option
            label="Browse All Course Timetables"
            selected={facultyScheduleMode === 'all'}
            onPress={() => setFacultyScheduleMode('all')}
          />
        </Options>
      ) : null}

      {/* Course & Semester Filter for Staff/Admin or Faculty browsing */}
      {(isStaffOrAdmin || (isFaculty && facultyScheduleMode === 'all')) && data ? (
        <View style={formStyles.panel}>
          <Options label="Course">
            {data.courses.map((c) => (
              <Option
                key={c.id}
                label={c.name}
                selected={activeCourseId === c.id}
                onPress={() => setSelectedCourseId(c.id)}
              />
            ))}
          </Options>

          <Options label="Semester">
            {Array.from({ length: currentViewingCourse?.total_semesters ?? 4 }, (_, i) => i + 1).map((sem) => (
              <Option
                key={sem}
                label={`Sem ${sem}`}
                selected={activeSemester === sem}
                onPress={() => setSelectedSemester(sem)}
              />
            ))}
          </Options>
        </View>
      ) : null}

      {/* Day-Wise Navigation */}
      <Options label="Day of Week">
        {DAYS.map((day) => (
          <Option
            key={day}
            label={day}
            selected={selectedDay === day}
            onPress={() => setSelectedDay(day)}
          />
        ))}
      </Options>

      </>
      )}

      {/* Comprehensive Timetable Form */}
      {showEditor && loading && <SkeletonCards />}
      {showEditor && canManageTimetable && data ? (
        <View style={[formStyles.panel, { gap: spacing.xs, borderWidth: 1, borderColor: colors.brandPrimary }]}>
          <Text style={[formStyles.subheading, { color: colors.inkPrimary }]}>
            {editingId ? 'Edit Timetable Slot' : 'Input New Timetable Slot'}
          </Text>

          {/* Slot Type Selection */}
          <Options label="Slot Classification *">
            {SLOT_TYPES.map((st) => (
              <Option
                key={st.value}
                label={st.label}
                selected={formSlotType === st.value}
                onPress={() => {
                  if (st.value === formSlotType) return;
                  setFormSlotType(st.value);
                  setFormClassroomId('');
                  setFormSubjectId('');
                  if (st.value === 'lunch_break') {
                    setFormPeriodLabel('Lunch Break');
                    setFormStartTime('13:00');
                    setFormEndTime('14:00');
                    setFormSubjectName('Lunch Break');
                  } else if (st.value === 'empty_slot') {
                    setFormPeriodLabel('Self Study / Library Slot');
                    setFormSubjectName('Self-Study / Library');
                  } else {
                    setFormPeriodLabel('Lecture');
                    setFormSubjectName('');
                  }
                }}
              />
            ))}
          </Options>

          {formSlotType === 'lecture' && (
            <Options label="Lecture type">
              <Option label="Theory" selected={formLectureType === 'theory'} onPress={() => {
                if (formLectureType === 'theory') return;
                setFormLectureType('theory');
                setFormClassroomId('');
              }} />
              <Option label="Lab" selected={formLectureType === 'lab'} onPress={() => {
                if (formLectureType === 'lab') return;
                setFormLectureType('lab');
                setFormClassroomId('');
              }} />
            </Options>
          )}

          {/* 1. Course Selection */}
          <Options label="Course" error={validateEntry ? courseError : undefined}>
            {data.courses.map((c) => (
              <Option
                key={c.id}
                label={c.name}
                selected={effectiveFormCourseId === c.id}
                onPress={() => {
                  setFormCourseId(c.id);
                  if (formSemester > c.total_semesters) setFormSemester(1);
                  if (formSlotType === 'lecture') {
                    setFormSubjectName('');
                    setFormSubjectId('');
                  }
                }}
              />
            ))}
          </Options>

          {/* 2. Semester Selection */}
          <Options label="2. Select Semester *">
            {Array.from({ length: formCourse?.total_semesters ?? 4 }, (_, i) => i + 1).map((sem) => (
              <Option
                key={sem}
                label={`Sem ${sem}`}
                selected={formSemester === sem}
                onPress={() => {
                  setFormSemester(sem);
                  if (formSlotType === 'lecture') {
                    setFormSubjectName('');
                    setFormSubjectId('');
                  }
                }}
              />
            ))}
          </Options>

          {/* 3. Day Selection */}
          <Options label="3. Day of Slot *">
            {DAYS.map((day) => (
              <Option
                key={day}
                label={day}
                selected={formDay === day}
                onPress={() => setFormDay(day)}
              />
            ))}
          </Options>

          {/* 4. Subject & IMC Code (Optional/Custom for lunch and empty slots) */}
          {formSlotType === 'lecture' && subjectsForFormCourse.length > 0 ? (
            <Options label="Choose Existing Subject (Auto-fill IMC Code)">
              {subjectsForFormCourse.map((s) => (
                <Option
                  key={s.id}
                  label={`${s.code}: ${s.title}`}
                  selected={formSubjectId === s.id}
                  onPress={() => {
                    setFormSubjectId(s.id);
                    setFormSubjectName(`${s.code} · ${s.title}`);
                    if (s.faculty_id) setFormFacultyId(s.faculty_id);
                  }}
                />
              ))}
              <Option label="Enter a new subject code" selected={!formSubjectId} onPress={() => {
                if (!formSubjectId) return;
                setFormSubjectId('');
                setFormSubjectName('');
              }} />
            </Options>
          ) : null}

          <Field
            label={formSlotType === 'lecture' ? 'Subject Name & IMC / Course Code *' : 'Slot Title / Description'}
            error={validateEntry ? subjectError : undefined}
            placeholder={
              formSlotType === 'lunch_break'
                ? 'Lunch Break'
                : formSlotType === 'empty_slot'
                ? 'Free Slot / Self Study'
                : 'e.g. MSDS-101: Statistical Computing'
            }
            value={formSubjectName}
            onChangeText={(value) => {
              setFormSubjectName(value);
              setFormSubjectId('');
            }}
            maxLength={140}
            editable={!busy}
          />

          {/* 5. Physical Classroom Selection (from registered classrooms) */}
          {formSlotType !== 'lunch_break' && (
            <Options label={formSlotType === 'empty_slot' ? 'Room (optional)' : 'Room'} error={validateEntry ? roomError : undefined}>
              {formSlotType === 'empty_slot' && (
                <Option label="No room" selected={!formClassroomId} onPress={() => setFormClassroomId('')} />
              )}
              {roomsForSlot.map((room) => (
                <Option
                  key={room.id}
                  label={`${room.room_code}: ${room.name} (${room.room_type}, ${room.capacity} seats)`}
                  selected={formClassroomId.toUpperCase() === room.room_code.toUpperCase()}
                  onPress={() => setFormClassroomId(room.room_code)}
                />
              ))}
              {roomsForSlot.length === 0 && formSlotType === 'lecture' && (
                <Text style={formStyles.body}>No available rooms for this lecture type.</Text>
              )}
              {roomsForSlot.length === 0 && isStaffOrAdmin && (
                <Link href="/classrooms" style={formStyles.link}>Register a room</Link>
              )}
            </Options>
          )}

          {/* 6. Assign Faculty Instructor (STRICTLY FACULTY ACCOUNTS ONLY) */}
          {formSlotType === 'lecture' && (
            <Options label="Faculty instructor" error={validateEntry ? facultyError : undefined}>
              {pureFacultyList.map((f) => (
                <Option
                  key={f.id}
                  label={`${f.full_name}${f.institutional_id ? ` (${f.institutional_id})` : ''}`}
                  selected={formFacultyId === f.id}
                  onPress={() => setFormFacultyId(f.id)}
                />
              ))}
            </Options>
          )}

          {/* 7. Lecture Label & Time Slot (Renamed from Period Label) */}
          <Field
            label="Lecture Label"
            error={validateEntry ? labelError : undefined}
            placeholder="e.g. Lecture 1, Practical Session 2, Lunch Break"
            value={formPeriodLabel}
            onChangeText={setFormPeriodLabel}
            maxLength={60}
            editable={!busy}
          />

          <View style={[cardStyles.line, { flexWrap: 'wrap', alignItems: 'flex-start' }]}>
            <View style={{ flexGrow: 1, flexBasis: 220 }}>
              <TimePickerField label="Start time" value={formStartTime} onChange={setFormStartTime} allowClear={false} error={validateEntry ? startTimeError : undefined} />
            </View>
            <View style={{ flexGrow: 1, flexBasis: 220 }}>
              <TimePickerField label="End time" value={formEndTime} onChange={setFormEndTime} allowClear={false} error={validateEntry ? endTimeError : undefined} />
            </View>
          </View>

          {/* 8. Additional Notes */}
          <Field
            label="Additional Notes (optional)"
            placeholder="e.g. Practical lab session, bring laptops"
            value={formNotes}
            onChangeText={setFormNotes}
            maxLength={200}
            editable={!busy}
          />

          {error ? <FormMessage error message={error} /> : null}
          <Submit
            label={busy ? 'Saving…' : editingId ? 'Update & Broadcast Notice' : 'Save Timetable Slot'}
            disabled={busy}
            onPress={() => void handleSaveEntry()}
          />
        </View>
      ) : null}

      {!showEditor && (
      <>
      {/* Student Warning when Timetable is Not Uploaded */}
      {isStudent && studentCourseEntriesTotal === 0 && !loading ? (
        <View style={[formStyles.panel, { backgroundColor: colors.bgSurface, borderColor: colors.controlBorder, borderWidth: 1, gap: 6 }]}>
          <Text style={[formStyles.subheading, { color: colors.warning }]}>
            Timetable Has Not Been Uploaded Yet
          </Text>
          <Text style={[formStyles.body, { color: colors.inkPrimary }]}>
            The academic timetable has not been uploaded yet for {courseMap.get(profile?.course_id ?? '') ?? 'your course'} (Semester {profile?.semester ?? 1}) by the department office staff.
          </Text>
          <Text style={[cardStyles.meta, { color: colors.inkSecondary }]}>
            Once office staff uploads the course schedule, your daily lectures and room locations will automatically appear here.
          </Text>
        </View>
      ) : null}

      {/* Day-Wise Schedule Cards */}
      <View style={{ gap: spacing.xs }}>
        <Text style={formStyles.subheading}>
          {selectedDay}&apos;s Schedule
          {isFaculty && facultyScheduleMode === 'my'
            ? ' · Personal Teaching Schedule'
            : isStudent
            ? ` · ${courseMap.get(profile?.course_id ?? '') ?? 'My Course'} (Sem ${profile?.semester ?? 1})`
            : ` · ${currentViewingCourse?.name ?? 'Course'} (Sem ${activeSemester})`}
        </Text>

        {loading && <SkeletonCards />}

        {!loading && dayEntries.length === 0 && (studentCourseEntriesTotal > 0 || !isStudent) ? (
          <FormMessage message={`No lectures or slots scheduled for ${selectedDay}.`} />
        ) : null}

        {dayEntries.map((entry) => {
          const isBreak = entry.slot_type === 'lunch_break';
          const isEmpty = entry.slot_type === 'empty_slot';

          return (
            <View
              key={entry.id}
              style={[
                formStyles.panel,
                isBreak && { backgroundColor: colors.bgSurface, borderColor: colors.controlBorder, borderWidth: 1 },
                isEmpty && { backgroundColor: colors.bgSubtle, borderColor: colors.controlBorder, borderWidth: 1 },
              ]}
            >
              <View style={[cardStyles.line, { justifyContent: 'space-between' }]}>
                <View style={[cardStyles.line, { gap: 6 }]}>
                  <Text
                    style={[
                      styles.periodPill,
                      isBreak && { backgroundColor: colors.bgSubtle, color: colors.inkSecondary },
                      isEmpty && { backgroundColor: colors.controlBorder, color: colors.inkPrimary },
                    ]}
                  >
                    {entry.period_label}{entry.lecture_type === 'lab' ? ' · Lab' : entry.lecture_type === 'theory' ? ' · Theory' : ''}
                  </Text>
                  {!isBreak && entry.classroom_id ? (
                    <Text style={styles.classroomBadge}>ROOM: {entry.classroom_id}</Text>
                  ) : null}
                </View>
                <Text style={cardStyles.meta}>{entry.start_time} - {entry.end_time}</Text>
              </View>

              <Text style={formStyles.subheading}>{entry.subject_name}</Text>

              {isFaculty && facultyScheduleMode === 'my' ? (
                <Text style={cardStyles.meta}>
                  Course: {courseMap.get(entry.course_id) ?? 'Department Course'} · Semester {entry.semester}
                </Text>
              ) : null}

              {entry.faculty_id ? (
                <Text style={formStyles.body}>
                  Instructor: {peopleMap.get(entry.faculty_id) ?? 'Assigned Faculty'}
                </Text>
              ) : null}

              {entry.notes ? (
                <Text style={[formStyles.body, { fontStyle: 'italic', color: colors.inkSecondary }]}>
                  Note: {entry.notes}
                </Text>
              ) : null}

              {canManageTimetable ? (
                <View style={[cardStyles.line, { marginTop: 4 }]}>
                  <BouncyPressable
                    onPress={() => openEditForm(entry)}
                    style={styles.actionBtn}
                  >
                    <Text style={formStyles.link}>Edit Slot</Text>
                  </BouncyPressable>
                  <BouncyPressable
                    onPress={() => void handleDeleteEntry(entry.id)}
                    style={styles.actionBtn}
                  >
                    <Text style={[formStyles.link, { color: statusColors.expired.text }]}>Remove</Text>
                  </BouncyPressable>
                </View>
              ) : null}
              {deleteErrorId === entry.id ? <FormMessage error message="Could not remove this slot. Please try again." /> : null}
            </View>
          );
        })}
      </View>
      </>
      )}
    </CampusScreen>
  );
}

const styles = StyleSheet.create({
  toastBanner: {
    backgroundColor: colors.pastelLavender,
    borderRadius: layout.controlRadius,
    padding: spacing.sm,
  },
  periodPill: {
    fontFamily: typography.heading,
    fontSize: 12,
    color: colors.inkPrimary,
    backgroundColor: colors.pastelPeriwinkle,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: layout.pillRadius,
  },
  classroomBadge: {
    fontFamily: typography.heading,
    fontSize: 12,
    color: colors.inkSecondary,
    backgroundColor: colors.bgSubtle,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: layout.pillRadius,
  },
  actionBtn: {
    paddingVertical: 4,
    paddingHorizontal: 6,
  },
});
