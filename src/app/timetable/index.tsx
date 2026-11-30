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

  // Form states for manual timetable input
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

  // Default course selection to profile's course
  const activeCourseId = selectedCourseId || profile?.course_id || data?.courses[0]?.id || '';
  const activeSemester = profile?.semester && !selectedCourseId ? profile.semester : selectedSemester;

  const currentCourse = data?.courses.find((c) => c.id === activeCourseId);
  const courseMap = new Map(data?.courses.map((c) => [c.id, c.name]) ?? []);
  const facultyList = data?.people.filter((p) => p.designation !== null || true) ?? [];
  const facultyMap = new Map(data?.people.map((p) => [p.id, p.full_name]) ?? []);

  // Filter day-wise timetable entries linked to student or faculty IDs
  const dayEntries = (data?.entries ?? []).filter((entry) => {
    const matchesDay = entry.day_of_week === selectedDay;
    if (!matchesDay) return false;

    // Requirement 4: Link display to Faculty ID for faculty teaching schedule
    if (isFaculty && facultyScheduleMode === 'my') {
      return entry.faculty_id === profile?.id;
    }

    // Requirement 4: Link display to Student enrolled course & semester
    if (isStudent) {
      return entry.course_id === profile?.course_id && entry.semester === (profile?.semester ?? 1);
    }

    return entry.course_id === activeCourseId && entry.semester === activeSemester;
  });

  // Requirement 4: Classroom ID conflict detection
  function checkClassroomConflict(classroomId: string, day: DayOfWeek, start: string, excludeId?: string | null) {
    return (data?.entries ?? []).some(
      (entry) =>
        entry.id !== excludeId &&
        entry.classroom_id.trim().toLowerCase() === classroomId.trim().toLowerCase() &&
        entry.day_of_week === day &&
        entry.start_time === start,
    );
  }

  async function handleSaveEntry() {
    if (!formSubjectName.trim() || !formFacultyId || !formClassroomId.trim()) {
      setError('Please provide subject name, assigned instructor, and classroom ID.');
      return;
    }

    const hasConflict = checkClassroomConflict(formClassroomId, selectedDay, formStartTime, editingId);
    if (hasConflict) {
      setError(`Classroom conflict! Room "${formClassroomId}" is already booked on ${selectedDay} at ${formStartTime}.`);
      return;
    }

    setBusy(true);
    setError('');
    try {
      const payload = {
        course_id: activeCourseId,
        semester: activeSemester,
        faculty_id: formFacultyId,
        subject_id: formSubjectId || null,
        subject_name: formSubjectName.trim(),
        classroom_id: formClassroomId.trim().toUpperCase(),
        day_of_week: selectedDay,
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

        // Requirement 4: Automatic notification sent to students and faculty regarding timetable changes
        if (timetableCategory && profile) {
          try {
            await supabase.from('announcements').insert({
              title: `Timetable Revised: ${formSubjectName} (${selectedDay})`,
              body: `The lecture for ${formSubjectName} on ${selectedDay} has been updated to Room ${payload.classroom_id} during ${formPeriodLabel}.`,
              category_id: timetableCategory.id,
              publisher_id: profile.id,
              course_id: activeCourseId,
              semester: activeSemester,
            });
          } catch {
            // Non-blocking notification
          }
        }
        setToast('Timetable entry updated and revision notice broadcasted to feed!');
      } else {
        const { error: insertError } = await supabase.from('timetable_entries').insert(payload);
        if (insertError) throw insertError;

        // Broadcast notification of new timetable schedule
        if (timetableCategory && profile) {
          try {
            await supabase.from('announcements').insert({
              title: `New Lecture Scheduled: ${formSubjectName} (${selectedDay})`,
              body: `A new lecture for ${formSubjectName} has been scheduled on ${selectedDay} in Room ${payload.classroom_id} during ${formPeriodLabel}.`,
              category_id: timetableCategory.id,
              publisher_id: profile.id,
              course_id: activeCourseId,
              semester: activeSemester,
            });
          } catch {
            // Non-blocking notification
          }
        }
        setToast('Timetable entry created and broadcasted to campus feed!');
      }

      setShowEditor(false);
      setEditingId(null);
      setFormSubjectName('');
      setFormClassroomId('');
      setFormNotes('');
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

      {/* Requirement 4: System Integration Bar (Feed, Calendar, and Query Systems) */}
      <View style={[formStyles.panel, { backgroundColor: colors.pastelMint, paddingVertical: 10, gap: 6 }]}>
        <View style={[cardStyles.line, { justifyContent: 'space-between', flexWrap: 'wrap' }]}>
          <Text style={[formStyles.subheading, { fontSize: 15 }]}>Campus Timetable Hub</Text>
          <View style={[cardStyles.line, { gap: spacing.sm }]}>
            <Link href="/(tabs)/calendar" style={formStyles.link}>
              ← Calendar
            </Link>
            <Link href="/(tabs)/queries" style={formStyles.link}>
              Queries & Help →
            </Link>
          </View>
        </View>
        <Text style={formStyles.body}>
          {isStudent
            ? `Day-wise schedule automatically synced for ${profile?.institutional_id || 'Student'}.`
            : isFaculty
            ? `Teaching schedule linked to Faculty ID: ${profile?.institutional_id || profile?.id.slice(0, 8)}.`
            : 'Staff timetable management console with conflict detection and automated broadcast.'}
        </Text>
      </View>

      {/* Faculty Mode Switcher (Requirement 4: Linked to faculty IDs) */}
      {isFaculty ? (
        <Options label="Schedule Mode">
          <Option
            label="My Teaching Schedule (Linked to Faculty ID)"
            selected={facultyScheduleMode === 'my'}
            onPress={() => setFacultyScheduleMode('my')}
          />
          <Option
            label="Browse All Department Course Timetables"
            selected={facultyScheduleMode === 'all'}
            onPress={() => setFacultyScheduleMode('all')}
          />
        </Options>
      ) : null}

      {/* Course & Semester Filter for Staff/Admin or Faculty browsing */}
      {(isStaffOrAdmin || (isFaculty && facultyScheduleMode === 'all')) && data ? (
        <View style={formStyles.panel}>
          <Text style={formStyles.subheading}>Select Course & Semester</Text>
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
            {Array.from({ length: currentCourse?.total_semesters ?? 4 }, (_, i) => i + 1).map((sem) => (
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
      <Options label="Select Day of Week">
        {DAYS.map((day) => (
          <Option
            key={day}
            label={day}
            selected={selectedDay === day}
            onPress={() => {
              setSelectedDay(day);
              setShowEditor(false);
            }}
          />
        ))}
      </Options>

      {/* Staff Manual Input Button */}
      {isStaffOrAdmin ? (
        <Submit
          label={showEditor ? 'Close Period Form' : '+ Input Course Timetable Entry'}
          onPress={() => {
            setShowEditor((prev) => !prev);
            setEditingId(null);
            setFormSubjectName('');
            setFormClassroomId('');
            setFormNotes('');
          }}
        />
      ) : null}

      {/* Manual Input / Edit Form (Requirement 4) */}
      {showEditor && isStaffOrAdmin ? (
        <View style={[formStyles.panel, { gap: spacing.xs }]}>
          <Text style={formStyles.subheading}>
            {editingId ? 'Edit Timetable Entry' : `Schedule New Lecture · ${selectedDay}`}
          </Text>
          <Text style={cardStyles.meta}>
            Course: {currentCourse?.name ?? 'Course'} · Semester {activeSemester}
          </Text>

          <Field
            label="Subject Name"
            placeholder="e.g. Advanced Machine Learning"
            value={formSubjectName}
            onChangeText={setFormSubjectName}
            maxLength={120}
            editable={!busy}
          />

          <Field
            label="Classroom ID (Unique Room Identifier, e.g. LAB-1, CR-204)"
            placeholder="e.g. LAB-1, CR-204, AUDITORIUM"
            value={formClassroomId}
            onChangeText={setFormClassroomId}
            maxLength={40}
            editable={!busy}
          />

          <Options label="Assign Faculty Instructor">
            {facultyList.map((f) => (
              <Option
                key={f.id}
                label={f.full_name}
                selected={formFacultyId === f.id}
                onPress={() => setFormFacultyId(f.id)}
              />
            ))}
          </Options>

          <Field
            label="Period Label"
            placeholder="e.g. Period 1 (09:00 - 10:00)"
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

          <Field
            label="Additional Notes (optional)"
            placeholder="e.g. Bring laptops, Room assigned for practical lab"
            value={formNotes}
            onChangeText={setFormNotes}
            maxLength={200}
            editable={!busy}
          />

          <Submit
            label={busy ? 'Saving…' : editingId ? 'Update & Broadcast Change' : 'Add Lecture to Timetable'}
            disabled={busy || !formSubjectName.trim() || !formFacultyId || !formClassroomId.trim()}
            onPress={() => void handleSaveEntry()}
          />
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
            : ` · ${currentCourse?.name ?? 'Course'} (Sem ${activeSemester})`}
        </Text>

        {loading && <SkeletonCards />}

        {!loading && dayEntries.length === 0 ? (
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
                  onPress={() => {
                    setEditingId(entry.id);
                    setFormSubjectName(entry.subject_name);
                    setFormFacultyId(entry.faculty_id);
                    setFormClassroomId(entry.classroom_id);
                    setFormPeriodLabel(entry.period_label);
                    setFormStartTime(entry.start_time);
                    setFormEndTime(entry.end_time);
                    setFormNotes(entry.notes ?? '');
                    setShowEditor(true);
                  }}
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
