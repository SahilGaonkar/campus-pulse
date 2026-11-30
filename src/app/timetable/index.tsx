import { Link } from 'expo-router';
import { useCallback, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { styles as cardStyles } from '../../components/announcements/AnnouncementCard';
import { BouncyPressable } from '../../components/ui/BouncyPressable';
import { CampusScreen } from '../../components/ui/CampusScreen';
import { Field, FormMessage, Option, Options, Submit, formStyles } from '../../components/ui/Form';
import { SkeletonCards } from '../../components/ui/Skeleton';
import { allRows, catalog, directory, errorMessage, subjectList, useCampusData } from '../../lib/campus';
import type { TimetableEntry } from '../../lib/database.types';
import { supabase } from '../../lib/supabase';
import { useAuth } from '../../providers/AuthProvider';
import { colors, layout, spacing, statusColors, typography } from '../../theme/tokens';

const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'] as const;
type DayOfWeek = typeof DAYS[number];

const live = ['timetable_entries', 'announcements'] as const;

export default function TimetableScreen() {
  const { profile } = useAuth();
  const isStudent = profile?.role === 'student';
  const isFaculty = profile?.role === 'faculty';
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
  const [formCourseId, setFormCourseId] = useState<string>('');
  const [formSemester, setFormSemester] = useState<number>(1);
  const [formDay, setFormDay] = useState<DayOfWeek>('Monday');
  const [formSubjectName, setFormSubjectName] = useState('');
  const [formFacultyId, setFormFacultyId] = useState('');
  const [formSubjectId, setFormSubjectId] = useState('');
  const [formClassroomId, setFormClassroomId] = useState('');
  const [formPeriodLabel, setFormPeriodLabel] = useState('Period 1 (09:00 - 10:00)');
  const [formStartTime, setFormStartTime] = useState('09:00');
  const [formEndTime, setFormEndTime] = useState('10:00');
  const [formNotes, setFormNotes] = useState('');

  const [toast, setToast] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async (signal: AbortSignal) => {
    const [entries, reference, people, subjects] = await Promise.all([
      allRows((from, to) =>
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
    ]);

    return {
      entries,
      ...reference,
      people,
      subjects,
    };
  }, []);

  const { data, loading, error: loadError, refresh } = useCampusData(load, live);

  // Active viewing course & semester (defaults to profile course if student)
  const activeCourseId = selectedCourseId || profile?.course_id || data?.courses[0]?.id || '';
  const activeSemester = profile?.semester && !selectedCourseId ? profile.semester : selectedSemester;

  const currentViewingCourse = data?.courses.find((c) => c.id === activeCourseId);
  const courseMap = new Map(data?.courses.map((c) => [c.id, c.name]) ?? []);
  const facultyList = data?.people.filter((p) => p.role === 'faculty' || p.role === 'dept_coordinator' || p.designation !== null) ?? [];
  const facultyMap = new Map(data?.people.map((p) => [p.id, p.full_name]) ?? []);

  // Entries for the chosen day
  const dayEntries = (data?.entries ?? []).filter((entry) => {
    const matchesDay = entry.day_of_week === selectedDay;
    if (!matchesDay) return false;

    // Faculty schedule linked to Faculty ID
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

  // Classroom ID conflict detection
  function checkClassroomConflict(classroomId: string, day: DayOfWeek, start: string, excludeId?: string | null) {
    return (data?.entries ?? []).some(
      (entry) =>
        entry.id !== excludeId &&
        entry.classroom_id.trim().toLowerCase() === classroomId.trim().toLowerCase() &&
        entry.day_of_week === day &&
        entry.start_time === start,
    );
  }

  function openCreateForm() {
    setEditingId(null);
    setFormCourseId(activeCourseId);
    setFormSemester(activeSemester);
    setFormDay(selectedDay);
    setFormSubjectName('');
    setFormSubjectId('');
    setFormClassroomId('');
    setFormFacultyId(facultyList[0]?.id || '');
    setFormPeriodLabel('Period 1 (09:00 - 10:00)');
    setFormStartTime('09:00');
    setFormEndTime('10:00');
    setFormNotes('');
    setShowEditor(true);
  }

  function openEditForm(entry: TimetableEntry) {
    setEditingId(entry.id);
    setFormCourseId(entry.course_id);
    setFormSemester(entry.semester);
    setFormDay(entry.day_of_week as DayOfWeek);
    setFormSubjectName(entry.subject_name);
    setFormSubjectId(entry.subject_id ?? '');
    setFormClassroomId(entry.classroom_id);
    setFormFacultyId(entry.faculty_id);
    setFormPeriodLabel(entry.period_label);
    setFormStartTime(entry.start_time);
    setFormEndTime(entry.end_time);
    setFormNotes(entry.notes ?? '');
    setShowEditor(true);
  }

  async function handleSaveEntry() {
    if (!formSubjectName.trim() || !formFacultyId || !formClassroomId.trim()) {
      setError('Please provide subject & IMC code, assigned faculty, and classroom ID.');
      return;
    }

    const hasConflict = checkClassroomConflict(formClassroomId, formDay, formStartTime, editingId);
    if (hasConflict) {
      setError(`Classroom conflict! Room "${formClassroomId}" is already booked on ${formDay} at ${formStartTime}.`);
      return;
    }

    setBusy(true);
    setError('');
    try {
      const payload = {
        course_id: effectiveFormCourseId,
        semester: formSemester,
        faculty_id: formFacultyId,
        subject_id: formSubjectId || null,
        subject_name: formSubjectName.trim(),
        classroom_id: formClassroomId.trim().toUpperCase(),
        day_of_week: formDay,
        period_label: formPeriodLabel.trim(),
        start_time: formStartTime.trim(),
        end_time: formEndTime.trim(),
        notes: formNotes.trim() || null,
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
              title: `Timetable Revised: ${formSubjectName} (${formDay})`,
              body: `The lecture for ${formSubjectName} on ${formDay} has been updated to Room ${payload.classroom_id} during ${formPeriodLabel}.`,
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
              title: `New Timetable Lecture: ${formSubjectName} (${formDay})`,
              body: `Lecture for ${formSubjectName} scheduled on ${formDay} in Room ${payload.classroom_id} during ${formPeriodLabel}.`,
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
            <Link href="/(tabs)/queries" style={formStyles.link}>
              Ask Office Staff / Query →
            </Link>
          </View>
        </View>
        <Text style={formStyles.body}>
          {isStudent
            ? `Day-wise schedule for ${profile?.institutional_id || 'Student'}.`
            : isFaculty
            ? `Teaching lectures linked to Faculty ID: ${profile?.institutional_id || profile?.id.slice(0, 8)}.`
            : 'Office staff management console: Input and update course timetables with room conflict prevention.'}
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

      {/* Staff Action Button */}
      {isStaffOrAdmin ? (
        <Submit
          label={showEditor ? 'Close Timetable Form' : '+ Add Course Timetable Entry (Staff)'}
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

      {/* Comprehensive Staff Timetable Form */}
      {showEditor && isStaffOrAdmin && data ? (
        <View style={[formStyles.panel, { gap: spacing.xs, borderWidth: 1, borderColor: colors.brandPrimary }]}>
          <Text style={[formStyles.subheading, { color: colors.brandPrimary }]}>
            {editingId ? 'Edit Timetable Lecture' : 'Input New Lecture Entry'}
          </Text>

          {/* 1. Course Selection */}
          <Options label="1. Select Course *">
            {data.courses.map((c) => (
              <Option
                key={c.id}
                label={c.name}
                selected={effectiveFormCourseId === c.id}
                onPress={() => {
                  setFormCourseId(c.id);
                  setFormSubjectName('');
                  setFormSubjectId('');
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
                  setFormSubjectName('');
                  setFormSubjectId('');
                }}
              />
            ))}
          </Options>

          {/* 3. Day Selection */}
          <Options label="3. Day of Lecture *">
            {DAYS.map((day) => (
              <Option
                key={day}
                label={day}
                selected={formDay === day}
                onPress={() => setFormDay(day)}
              />
            ))}
          </Options>

          {/* 4. Subject & IMC Code */}
          {subjectsForFormCourse.length > 0 ? (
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
            label="Subject Name & IMC / Course Code *"
            placeholder="e.g. MSDS-101: Statistical Computing"
            value={formSubjectName}
            onChangeText={setFormSubjectName}
            maxLength={140}
            editable={!busy}
          />

          {/* 5. Classroom ID (Unique Room Identifier) */}
          <Field
            label="Classroom ID (Unique Room Identifier) *"
            placeholder="e.g. CR-101, LAB-2, AUDITORIUM"
            value={formClassroomId}
            onChangeText={setFormClassroomId}
            autoCapitalize="characters"
            maxLength={40}
            editable={!busy}
          />

          {/* 6. Assign Faculty Instructor */}
          <Options label="Assign Faculty Instructor *">
            {facultyList.map((f) => (
              <Option
                key={f.id}
                label={`${f.full_name}${f.institutional_id ? ` (${f.institutional_id})` : ''}`}
                selected={formFacultyId === f.id}
                onPress={() => setFormFacultyId(f.id)}
              />
            ))}
          </Options>

          {/* 7. Period Label & Time Slot */}
          <Field
            label="Period Label"
            placeholder="e.g. Period 1, Practical Session 2"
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
            label={busy ? 'Saving…' : editingId ? 'Update & Broadcast Notice' : 'Save Timetable Entry'}
            disabled={busy || !formSubjectName.trim() || !formFacultyId || !formClassroomId.trim()}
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
          {selectedDay}&apos;s Lectures
          {isFaculty && facultyScheduleMode === 'my'
            ? ' · Personal Teaching Schedule'
            : isStudent
            ? ` · ${courseMap.get(profile?.course_id ?? '') ?? 'My Course'} (Sem ${profile?.semester ?? 1})`
            : ` · ${currentViewingCourse?.name ?? 'Course'} (Sem ${activeSemester})`}
        </Text>

        {loading && <SkeletonCards />}

        {!loading && dayEntries.length === 0 && (studentCourseEntriesTotal > 0 || !isStudent) ? (
          <FormMessage message={`No lectures scheduled for ${selectedDay}.`} />
        ) : null}

        {dayEntries.map((entry) => (
          <View key={entry.id} style={formStyles.panel}>
            <View style={[cardStyles.line, { justifyContent: 'space-between' }]}>
              <View style={[cardStyles.line, { gap: 6 }]}>
                <Text style={styles.periodPill}>{entry.period_label}</Text>
                <Text style={styles.classroomBadge}>ROOM: {entry.classroom_id}</Text>
              </View>
              <Text style={cardStyles.meta}>{entry.start_time} - {entry.end_time}</Text>
            </View>

            <Text style={formStyles.subheading}>{entry.subject_name}</Text>

            {isFaculty && facultyScheduleMode === 'my' ? (
              <Text style={cardStyles.meta}>
                Course: {courseMap.get(entry.course_id) ?? 'Department Course'} · Semester {entry.semester}
              </Text>
            ) : null}

            <Text style={formStyles.body}>
              Instructor: {facultyMap.get(entry.faculty_id) ?? 'Assigned Faculty'}
            </Text>

            {entry.notes ? (
              <Text style={[formStyles.body, { fontStyle: 'italic', color: colors.inkSecondary }]}>
                Note: {entry.notes}
              </Text>
            ) : null}

            {isStaffOrAdmin ? (
              <View style={[cardStyles.line, { marginTop: 4 }]}>
                <BouncyPressable
                  onPress={() => openEditForm(entry)}
                  style={styles.actionBtn}
                >
                  <Text style={formStyles.link}>Edit Lecture</Text>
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
        ))}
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
    color: colors.inkPrimary,
    backgroundColor: colors.bgSubtle,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: layout.pillRadius,
    letterSpacing: 0.5,
  },
  actionBtn: {
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
});
