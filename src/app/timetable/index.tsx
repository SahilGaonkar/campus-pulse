import { Link } from 'expo-router';
import { useCallback, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { styles as cardStyles } from '../../components/announcements/AnnouncementCard';
import { BouncyPressable } from '../../components/ui/BouncyPressable';
import { CampusScreen } from '../../components/ui/CampusScreen';
import { Field, FormMessage, Option, Options, Submit, formStyles } from '../../components/ui/Form';
import { SkeletonCards } from '../../components/ui/Skeleton';
import { allRows, catalog, directory, errorMessage, subjectList, useCampusData } from '../../lib/campus';
import type { Classroom, TimetableEntry, TimetableSlotType } from '../../lib/database.types';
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
  const [formCourseId, setFormCourseId] = useState<string>('');
  const [formSemester, setFormSemester] = useState<number>(1);
  const [formDay, setFormDay] = useState<DayOfWeek>('Monday');
  const [formSubjectName, setFormSubjectName] = useState('');
  const [formFacultyId, setFormFacultyId] = useState('');
  const [formSubjectId, setFormSubjectId] = useState('');
  const [formClassroomId, setFormClassroomId] = useState('');
  const [formPeriodLabel, setFormPeriodLabel] = useState('Lecture 1 (09:00 - 10:00)');
  const [formStartTime, setFormStartTime] = useState('09:00');
  const [formEndTime, setFormEndTime] = useState('10:00');
  const [formNotes, setFormNotes] = useState('');

  const [toast, setToast] = useState('');
  const [error, setError] = useState('');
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
      classrooms: (classroomsRes.data as Classroom[]) || [],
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
  const formCourse = data?.courses.find((c) => c.id === effectiveFormCourseId);
  const subjectsForFormCourse = (data?.subjects ?? []).filter(
    (s) => s.course_id === effectiveFormCourseId && s.semester === formSemester,
  );

  // 1. Classroom conflict check: cannot double book the same room at the same time
  function checkClassroomConflict(classroomId: string, day: DayOfWeek, start: string, excludeId?: string | null) {
    if (!classroomId.trim()) return null;
    return (data?.entries ?? []).find(
      (entry) =>
        entry.id !== excludeId &&
        entry.classroom_id &&
        entry.classroom_id.trim().toLowerCase() === classroomId.trim().toLowerCase() &&
        entry.day_of_week === day &&
        entry.start_time === start,
    );
  }

  // 2. Faculty conflict check: cannot double book faculty for another class at that time
  function checkFacultyConflict(facultyId: string, day: DayOfWeek, start: string, excludeId?: string | null) {
    if (!facultyId) return null;
    return (data?.entries ?? []).find(
      (entry) =>
        entry.id !== excludeId &&
        entry.faculty_id === facultyId &&
        entry.day_of_week === day &&
        entry.start_time === start,
    );
  }

  // 3. Course/Semester conflict check: cannot schedule 2 different lectures at the same time for this course/sem
  function checkCourseConflict(courseId: string, sem: number, day: DayOfWeek, start: string, excludeId?: string | null) {
    return (data?.entries ?? []).find(
      (entry) =>
        entry.id !== excludeId &&
        entry.course_id === courseId &&
        entry.semester === sem &&
        entry.day_of_week === day &&
        entry.start_time === start,
    );
  }

  function openCreateForm() {
    setEditingId(null);
    setFormSlotType('lecture');
    setFormCourseId(activeCourseId);
    setFormSemester(activeSemester);
    setFormDay(selectedDay);
    setFormSubjectName('');
    setFormSubjectId('');
    setFormClassroomId(classroomsList[0]?.room_code || '');
    setFormFacultyId(pureFacultyList[0]?.id || '');
    setFormPeriodLabel('Lecture 1 (09:00 - 10:00)');
    setFormStartTime('09:00');
    setFormEndTime('10:00');
    setFormNotes('');
    setShowEditor(true);
  }

  function openEditForm(entry: TimetableEntry) {
    setEditingId(entry.id);
    setFormSlotType(entry.slot_type || 'lecture');
    setFormCourseId(entry.course_id);
    setFormSemester(entry.semester);
    setFormDay(entry.day_of_week as DayOfWeek);
    setFormSubjectName(entry.subject_name);
    setFormSubjectId(entry.subject_id ?? '');
    setFormClassroomId(entry.classroom_id || '');
    setFormFacultyId(entry.faculty_id || '');
    setFormPeriodLabel(entry.period_label);
    setFormStartTime(entry.start_time);
    setFormEndTime(entry.end_time);
    setFormNotes(entry.notes ?? '');
    setShowEditor(true);
  }

  async function handleSaveEntry() {
    // Basic validation based on slot type
    if (formSlotType === 'lecture') {
      if (!formSubjectName.trim()) {
        setError('Please provide subject & IMC code for this lecture.');
        return;
      }
      if (!formFacultyId) {
        setError('Please select an assigned faculty member for this lecture.');
        return;
      }
      if (!formClassroomId.trim()) {
        setError('Please select a registered classroom or lab for this lecture.');
        return;
      }
    }

    // Conflict Check 1: Course/Semester overlap
    const courseConflict = checkCourseConflict(effectiveFormCourseId, formSemester, formDay, formStartTime, editingId);
    if (courseConflict) {
      setError(
        `Course conflict! ${courseMap.get(effectiveFormCourseId) ?? 'This course'} (Sem ${formSemester}) already has "${courseConflict.subject_name}" scheduled on ${formDay} at ${formStartTime}.`,
      );
      return;
    }

    // Conflict Check 2: Classroom overlap (for slots with rooms)
    if (formClassroomId.trim()) {
      const roomConflict = checkClassroomConflict(formClassroomId, formDay, formStartTime, editingId);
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
      const facultyConflict = checkFacultyConflict(formFacultyId, formDay, formStartTime, editingId);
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
        classroom_id: formClassroomId.trim().toUpperCase() || null,
        day_of_week: formDay,
        period_label: formPeriodLabel.trim(),
        slot_type: formSlotType,
        start_time: formStartTime.trim(),
        end_time: formEndTime.trim(),
        notes: formNotes.trim() || null,
        updated_by: profile?.id || null,
        is_edited: Boolean(editingId),
        last_edit_summary: `${subjectDisplayName} on ${formDay} (${formStartTime}-${formEndTime}) in ${formClassroomId.trim().toUpperCase() || 'assigned slot'}`,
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
      setError(errorMessage(failure));
    } finally {
      setBusy(false);
    }
  }

  async function handleDeleteEntry(id: string) {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      const { error: delError } = await supabase.from('timetable_entries').delete().eq('id', id);
      if (delError) throw delError;
      setToast('Timetable entry removed.');
      refresh();
    } catch (failure) {
      setError(errorMessage(failure));
    } finally {
      setBusy(false);
    }
  }

  return (
    <CampusScreen title="Timetable Management" backHref="/(tabs)">
      {toast ? <View style={styles.toastBanner}><FormMessage message={toast} /></View> : null}
      {(error || loadError) ? <FormMessage error message={error || loadError} /> : null}

      {/* Quick Integration & Context Header */}
      <View style={[formStyles.panel, { backgroundColor: colors.pastelMint, paddingVertical: 10, gap: 6 }]}>
        <View style={[cardStyles.line, { justifyContent: 'space-between', flexWrap: 'wrap' }]}>
          <Text style={[formStyles.subheading, { fontSize: 15 }]}>Academic Timetables</Text>
          <View style={[cardStyles.line, { gap: spacing.sm }]}>
            <Link href="/(tabs)/calendar" style={formStyles.link}>
              ← Calendar
            </Link>
            {isStaffOrAdmin && (
              <Link href={"/classrooms/index" as any} style={[formStyles.link, { color: '#7C3AED' }]}>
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
          <Text style={formStyles.subheading}>View Course Timetable</Text>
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
            onPress={() => {
              setSelectedDay(day);
              if (!showEditor) setFormDay(day);
            }}
          />
        ))}
      </Options>

      {/* Timetable Form Action Button for Faculty, Staff & Admin */}
      {canManageTimetable ? (
        <Submit
          label={showEditor ? 'Close Timetable Form' : '+ Add Course Timetable Entry'}
          onPress={() => {
            if (showEditor) {
              setShowEditor(false);
              setEditingId(null);
            } else {
              openCreateForm();
            }
          }}
        />
      ) : null}

      {/* Comprehensive Timetable Form */}
      {showEditor && canManageTimetable && data ? (
        <View style={[formStyles.panel, { gap: spacing.xs, borderWidth: 1, borderColor: colors.brandPrimary }]}>
          <Text style={[formStyles.subheading, { color: colors.brandPrimary }]}>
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
                  setFormSlotType(st.value);
                  if (st.value === 'lunch_break') {
                    setFormPeriodLabel('Lunch Break (13:00 - 14:00)');
                    setFormStartTime('13:00');
                    setFormEndTime('14:00');
                    setFormSubjectName('Lunch Break');
                  } else if (st.value === 'empty_slot') {
                    setFormPeriodLabel('Self Study / Library Slot');
                    setFormSubjectName('Self-Study / Library');
                  }
                }}
              />
            ))}
          </Options>

          {/* 1. Course Selection */}
          <Options label="1. Select Course *">
            {data.courses.map((c) => (
              <Option
                key={c.id}
                label={c.name}
                selected={effectiveFormCourseId === c.id}
                onPress={() => {
                  setFormCourseId(c.id);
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
            </Options>
          ) : null}

          <Field
            label={formSlotType === 'lecture' ? 'Subject Name & IMC / Course Code *' : 'Slot Title / Description'}
            placeholder={
              formSlotType === 'lunch_break'
                ? 'Lunch Break'
                : formSlotType === 'empty_slot'
                ? 'Free Slot / Self Study'
                : 'e.g. MSDS-101: Statistical Computing'
            }
            value={formSubjectName}
            onChangeText={setFormSubjectName}
            maxLength={140}
            editable={!busy}
          />

          {/* 5. Physical Classroom Selection (from registered classrooms) */}
          {classroomsList.length > 0 ? (
            <Options label="Select Physical Classroom / Lab">
              {classroomsList.map((room) => (
                <Option
                  key={room.id}
                  label={`${room.room_code}: ${room.name} (${room.room_type}, ${room.capacity} seats)`}
                  selected={formClassroomId.toUpperCase() === room.room_code.toUpperCase()}
                  onPress={() => setFormClassroomId(room.room_code)}
                />
              ))}
            </Options>
          ) : (
            <View style={{ marginBottom: 8 }}>
              <Text style={{ fontSize: 12, color: '#B45309', marginBottom: 4 }}>
                No registered classrooms found. Please register physical rooms in Classroom Management.
              </Text>
              <Link href={"/classrooms/index" as any} style={[formStyles.link, { color: '#7C3AED' }]}>
                + Register Classrooms Now
              </Link>
            </View>
          )}

          <Field
            label="Classroom Code (Unique ID)"
            placeholder="e.g. CR-101, LAB-A"
            value={formClassroomId}
            onChangeText={setFormClassroomId}
            autoCapitalize="characters"
            maxLength={40}
            editable={!busy}
          />

          {/* 6. Assign Faculty Instructor (STRICTLY FACULTY ACCOUNTS ONLY) */}
          {formSlotType === 'lecture' && (
            <Options label="Assign Faculty Instructor (Verified Faculty Only) *">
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
            placeholder="e.g. Lecture 1, Practical Session 2, Lunch Break"
            value={formPeriodLabel}
            onChangeText={setFormPeriodLabel}
            maxLength={60}
            editable={!busy}
          />

          <View style={cardStyles.line}>
            <View style={{ flex: 1 }}>
              <Field label="Start Time (HH:MM)" value={formStartTime} onChangeText={setFormStartTime} maxLength={10} editable={!busy} />
            </View>
            <View style={{ flex: 1 }}>
              <Field label="End Time (HH:MM)" value={formEndTime} onChangeText={setFormEndTime} maxLength={10} editable={!busy} />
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

          <Submit
            label={busy ? 'Saving…' : editingId ? 'Update & Broadcast Notice' : 'Save Timetable Slot'}
            disabled={
              busy ||
              (formSlotType === 'lecture' && (!formSubjectName.trim() || !formFacultyId || !formClassroomId.trim()))
            }
            onPress={() => void handleSaveEntry()}
          />
        </View>
      ) : null}

      {/* Student Warning when Timetable is Not Uploaded */}
      {isStudent && studentCourseEntriesTotal === 0 && !loading ? (
        <View style={[formStyles.panel, { backgroundColor: '#FFF5E6', borderColor: '#FFE4B5', borderWidth: 1, gap: 6 }]}>
          <Text style={[formStyles.subheading, { color: '#B45309' }]}>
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
                isBreak && { backgroundColor: '#FFFBEB', borderColor: '#FDE68A', borderWidth: 1 },
                isEmpty && { backgroundColor: '#F8FAFC', borderColor: '#E2E8F0', borderWidth: 1 },
              ]}
            >
              <View style={[cardStyles.line, { justifyContent: 'space-between' }]}>
                <View style={[cardStyles.line, { gap: 6 }]}>
                  <Text
                    style={[
                      styles.periodPill,
                      isBreak && { backgroundColor: '#FEF3C7', color: '#D97706' },
                      isEmpty && { backgroundColor: '#E2E8F0', color: '#475569' },
                    ]}
                  >
                    {entry.period_label}
                  </Text>
                  {entry.classroom_id ? (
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
            </View>
          );
        })}
      </View>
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
    color: colors.brandPrimary,
    backgroundColor: colors.pastelPeriwinkle,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: layout.pillRadius,
  },
  classroomBadge: {
    fontFamily: typography.heading,
    fontSize: 12,
    color: '#065F46',
    backgroundColor: '#D1FAE5',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: layout.pillRadius,
  },
  actionBtn: {
    paddingVertical: 4,
    paddingHorizontal: 6,
  },
});
