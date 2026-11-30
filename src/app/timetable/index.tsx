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
import { canPublish, useAuth } from '../../providers/AuthProvider';
import { colors, layout, spacing, statusColors, typography } from '../../theme/tokens';

const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'] as const;
type DayOfWeek = typeof DAYS[number];

const live = ['timetable_entries', 'announcements'] as const;

export default function TimetableScreen() {
  const { profile } = useAuth();
  const isStaffOrAdmin = Boolean(
    profile && (profile.role === 'office_staff' || profile.role === 'dept_coordinator' || profile.role === 'admin'),
  );

  const [selectedDay, setSelectedDay] = useState<DayOfWeek>('Monday');
  const [selectedCourseId, setSelectedCourseId] = useState<string>('');
  const [selectedSemester, setSelectedSemester] = useState<number>(1);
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
  const facultyList = data?.people.filter((p) => p.designation !== null || true) ?? [];
  const facultyMap = new Map(data?.people.map((p) => [p.id, p.full_name]) ?? []);

  // Filter day-wise timetable entries
  const dayEntries = (data?.entries ?? []).filter((entry) => {
    const matchesDay = entry.day_of_week === selectedDay;
    if (profile?.role === 'student') {
      return matchesDay && entry.course_id === profile.course_id && entry.semester === (profile.semester ?? 1);
    }
    return matchesDay && entry.course_id === activeCourseId && entry.semester === activeSemester;
  });

  // Check classroom ID scheduling conflict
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
      setError('Please provide subject name, instructor, and classroom ID.');
      return;
    }

    const hasConflict = checkClassroomConflict(formClassroomId, selectedDay, formStartTime, editingId);
    if (hasConflict) {
      setError(`Classroom conflict! Room "${formClassroomId}" is already scheduled for ${selectedDay} at ${formStartTime}.`);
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

      if (editingId) {
        const { error: updateError } = await supabase
          .from('timetable_entries')
          .update(payload)
          .eq('id', editingId);
        if (updateError) throw updateError;

        // Auto-generate notification announcement to inform students and faculty of timetable change
        if (currentCourse) {
          const timetableCategory = data?.categories.find((c) => c.slug === 'timetable');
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
              // Notification broadcast is best-effort
            }
          }
        }
        setToast('Timetable entry updated and revision notice broadcasted!');
      } else {
        const { error: insertError } = await supabase.from('timetable_entries').insert(payload);
        if (insertError) throw insertError;
        setToast('Timetable entry created!');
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
    <CampusScreen title="Course Timetables" backHref="/(tabs)">
      {toast ? <View style={styles.toastBanner}><FormMessage message={toast} /></View> : null}
      {(error || loadError) ? <FormMessage error message={error || loadError} /> : null}

      {/* Course & Semester Filter for Staff/Admin/Faculty */}
      {isStaffOrAdmin && data ? (
        <View style={formStyles.panel}>
          <Text style={formStyles.subheading}>Academic Scope</Text>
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

      {/* Day-Wise Selector */}
      <Options label="Day of Week">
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

      {/* Staff Editor Button */}
      {isStaffOrAdmin ? (
        <Submit
          label={showEditor ? 'Close Period Input' : '+ Input Timetable Period'}
          onPress={() => {
            setShowEditor((prev) => !prev);
            setEditingId(null);
            setFormSubjectName('');
            setFormClassroomId('');
          }}
        />
      ) : null}

      {/* Manual Input Form */}
      {showEditor && isStaffOrAdmin ? (
        <View style={[formStyles.panel, { gap: spacing.xs }]}>
          <Text style={formStyles.subheading}>
            {editingId ? 'Edit Timetable Entry' : `Schedule Lecture · ${selectedDay}`}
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
            label="Classroom ID (Unique Room Identifier)"
            placeholder="e.g. LAB-1, CR-204, AUDITORIUM"
            value={formClassroomId}
            onChangeText={setFormClassroomId}
            maxLength={40}
            editable={!busy}
          />

          <Options label="Assign Faculty">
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
            placeholder="e.g. Bring laptops with Python installed"
            value={formNotes}
            onChangeText={setFormNotes}
            maxLength={200}
            editable={!busy}
          />

          <Submit
            label={busy ? 'Saving…' : editingId ? 'Update & Notify Course' : 'Add Period to Timetable'}
            disabled={busy || !formSubjectName.trim() || !formFacultyId || !formClassroomId.trim()}
            onPress={() => void handleSaveEntry()}
          />
        </View>
      ) : null}

      {/* Day-Wise Schedule Cards */}
      <View style={{ gap: spacing.xs }}>
        <Text style={formStyles.subheading}>
          {selectedDay}&apos;s Schedule · {currentCourse?.name ?? 'Course'}
        </Text>

        {loading && <SkeletonCards />}

        {!loading && dayEntries.length === 0 ? (
          <FormMessage message={`No lectures scheduled for ${selectedDay}.`} />
        ) : null}

        {dayEntries.map((entry) => (
          <View key={entry.id} style={formStyles.panel}>
            <View style={cardStyles.line}>
              <Text style={styles.periodPill}>{entry.period_label}</Text>
              <Text style={styles.classroomBadge}>ROOM: {entry.classroom_id}</Text>
              <Text style={cardStyles.meta}>{entry.start_time} - {entry.end_time}</Text>
            </View>

            <Text style={formStyles.subheading}>{entry.subject_name}</Text>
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
                  <Text style={formStyles.link}>Edit Period</Text>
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
