import { Link, useRouter } from 'expo-router';
import { Copy, Plus } from 'lucide-react-native';
import { useCallback, useEffect, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';

import { styles as cardStyles } from '../../components/announcements/AnnouncementCard';
import { ClassroomCredits, ClassroomModal, defaultCredits, parseCredits, type CreditDraft } from '../../components/subjects/ClassroomCredits';
import { BouncyPressable } from '../../components/ui/BouncyPressable';
import { CampusScreen } from '../../components/ui/CampusScreen';
import { Field, FormMessage, Option, Options, Submit, formStyles } from '../../components/ui/Form';
import { SkeletonCards } from '../../components/ui/Skeleton';
import {
  ALLOWED_STUDENT_COURSE_CODES,
  catalog,
  copyToClipboard,
  courseMaxYears,
  directory,
  errorMessage,
  subjectList,
  useCampusData,
  yearLabel,
} from '../../lib/campus';
import { supabase } from '../../lib/supabase';
import { canPublish, useAuth } from '../../providers/AuthProvider';
import { colors, layout, spacing, typography } from '../../theme/tokens';

const live = ['subjects', 'subject_enrollments'] as const;

export default function Subjects() {
  const router = useRouter();
  const { profile } = useAuth();
  const isStudent = profile?.role === 'student';
  const isFacultyOrAdmin = Boolean(profile && (profile.role === 'faculty' || profile.role === 'dept_coordinator' || profile.role === 'admin'));
  const verifiedStaff = canPublish(profile);

  const [joinCode, setJoinCode] = useState('');
  const [courseFilter, setCourseFilter] = useState<string>('');
  const [semesterFilter, setSemesterFilter] = useState<number | null>(null);
  const [creating, setCreating] = useState(false);
  const [credits, setCredits] = useState<CreditDraft>(defaultCredits);
  const [title, setTitle] = useState('');
  const [code, setCode] = useState('');
  const [courseId, setCourseId] = useState('');
  const [year, setYear] = useState(1);
  const [semester, setSemester] = useState(1);
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(''), 3000);
    return () => clearTimeout(timer);
  }, [toast]);

  const load = useCallback(async (signal: AbortSignal) => {
    const [subjects, reference, people] = await Promise.all([
      subjectList(signal),
      catalog(signal),
      directory(signal),
    ]);
    return { subjects, ...reference, people };
  }, []);

  const { data, loading, error: loadError, refresh } = useCampusData(load, live);

  const availableCourses = (data?.courses ?? []).filter((c) => ALLOWED_STUDENT_COURSE_CODES.has(c.code));
  const selectedCourse = availableCourses.find((c) => c.id === courseId) ?? availableCourses[0];
  const effectiveCourseId = selectedCourse?.id ?? '';
  const maxYears = selectedCourse ? courseMaxYears(selectedCourse.code) : 2;
  const maxSemesters = selectedCourse?.total_semesters ?? 4;

  async function handleJoinByCode() {
    const normalized = joinCode.trim().toUpperCase();
    if (!normalized || busy) return;
    setBusy(true);
    setError('');
    try {
      const { data: subjectId, error: rpcError } = await supabase.rpc('join_subject_by_code', {
        p_join_code: normalized,
      });
      if (rpcError) throw rpcError;
      setJoinCode('');
      setToast('Joined classroom!');
      refresh();
      if (subjectId) {
        router.push({ pathname: '/subject/[id]', params: { id: subjectId } });
      }
    } catch (failure) {
      setError(errorMessage(failure));
    } finally {
      setBusy(false);
    }
  }

  async function handleCreateSubject() {
    if (!profile || !verifiedStaff || busy) return;
    const creditValues = parseCredits(credits);
    if (!creditValues) return;
    if (!title.trim() || !code.trim() || !effectiveCourseId) {
      setError('Enter a subject title, subject code, and course.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      const { data: created, error: insertError } = await supabase
        .from('subjects')
        .insert({
          ...creditValues,
          code: code.trim().toUpperCase(),
          title: title.trim(),
          course_id: effectiveCourseId,
          year,
          semester,
          faculty_id: profile.id,
        })
        .select('*')
        .single();
      if (insertError) throw insertError;
      setTitle('');
      setCode('');
      setCredits(defaultCredits);
      setCreating(false);
      setToast(`Classroom created! Join code: ${created.join_code}`);
      refresh();
    } catch (failure) {
      setError(errorMessage(failure));
    } finally {
      setBusy(false);
    }
  }

  async function handleCopyCode(joinCodeValue: string) {
    try {
      await copyToClipboard(joinCodeValue);
      setToast('Code copied!');
    } catch {
      setError('Could not copy join code.');
    }
  }

  const courseMap = new Map(data?.courses.map((c) => [c.id, c]) ?? []);
  const peopleMap = new Map(data?.people.map((p) => [p.id, p.full_name]) ?? []);
  const allSubjects = data?.subjects ?? [];

  // Compute semester options strictly for the selected course (or across all enrolled subjects if no course filter)
  const semesterOptions = Array.from(
    new Set(
      allSubjects
        .filter((s) => !courseFilter || s.course_id === courseFilter)
        .map((s) => s.semester),
    ),
  ).sort((a, b) => a - b);

  const filteredSubjects = allSubjects.filter((s) => {
    if (courseFilter && s.course_id !== courseFilter) return false;
    if (semesterFilter && s.semester !== semesterFilter) return false;
    return true;
  });

  return (
    <CampusScreen title="Subjects">
      {toast ? <View style={styles.toastBanner}><FormMessage message={toast} /></View> : null}
      {((!creating && error) || loadError) ? <FormMessage error message={(!creating && error) || loadError} /> : null}

      {isFacultyOrAdmin && !verifiedStaff ? (
        <FormMessage message="Pending Admin Verification — you can create and manage subject classrooms once an administrator approves your staff request." />
      ) : null}

      {isFacultyOrAdmin && verifiedStaff ? (
        <View style={formStyles.panel}>
          <View style={styles.headerRow}>
            <Text style={formStyles.subheading}>Faculty Classrooms</Text>
            <BouncyPressable
              onPress={() => { setError(''); setCreating(true); }}
              style={styles.actionPill}
            >
              <Plus size={16} color={colors.bgSurface} />
              <Text style={styles.actionPillText}>Create Classroom</Text>
            </BouncyPressable>
          </View>
          {creating ? (
            <ClassroomModal title="Create Classroom" busy={busy} onClose={() => { setCreating(false); setError(''); }}>
              {error ? <FormMessage error message={error} /> : null}
              <Field label="Subject Title" placeholder="e.g. Statistical Machine Learning" value={title} onChangeText={setTitle} maxLength={160} editable={!busy} />
              <Field label="Subject Code" placeholder="e.g. MSDS-501" value={code} onChangeText={setCode} autoCapitalize="characters" maxLength={32} editable={!busy} />
              <Options label="Course">
                {availableCourses.map((c) => (
                  <Option
                    key={c.id}
                    label={c.name}
                    selected={c.id === effectiveCourseId}
                    onPress={() => {
                      setCourseId(c.id);
                      const nextMax = courseMaxYears(c.code);
                      if (year > nextMax) setYear(1);
                      if (semester > c.total_semesters) setSemester(1);
                    }}
                  />
                ))}
              </Options>
              <Options label="Year">
                {Array.from({ length: maxYears }, (_, i) => i + 1).map((y) => (
                  <Option
                    key={y}
                    label={yearLabel(y)}
                    selected={y === year}
                    onPress={() => {
                      setYear(y);
                      setSemester((y - 1) * 2 + 1);
                    }}
                  />
                ))}
              </Options>
              <Options label="Semester">
                {Array.from({ length: maxSemesters }, (_, i) => i + 1).map((s) => (
                  <Option key={s} label={`Sem ${s}`} selected={s === semester} onPress={() => setSemester(s)} />
                ))}
              </Options>
              <ClassroomCredits value={credits} onChange={setCredits} busy={busy} />
              <Submit label={busy ? 'Creating…' : 'Create Classroom'} disabled={busy || !parseCredits(credits)} onPress={() => void handleCreateSubject()} />
            </ClassroomModal>
          ) : (
            <Text style={formStyles.body}>
              Create a classroom to auto-generate a shareable join code. All subject announcements, assignments, and discussions stay inside the classroom.
            </Text>
          )}
        </View>
      ) : null}

      {isStudent ? (
        <View style={formStyles.panel}>
          <Text style={formStyles.subheading}>Join Classroom</Text>
          <Text style={formStyles.body}>Enter the 6-character code shared by your faculty member to join a subject.</Text>
          <Field
            label="Classroom Join Code"
            placeholder="e.g. A7K9P2"
            value={joinCode}
            onChangeText={setJoinCode}
            autoCapitalize="characters"
            maxLength={8}
            editable={!busy}
          />
          <Submit label={busy ? 'Joining…' : 'Join Classroom'} disabled={busy || !joinCode.trim()} onPress={() => void handleJoinByCode()} />
        </View>
      ) : null}

      {availableCourses.length > 0 ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled">
          <View style={styles.filterRow}>
            <Option
              label="All Courses"
              selected={!courseFilter}
              onPress={() => {
                setCourseFilter('');
                setSemesterFilter(null);
              }}
            />
            {availableCourses.map((c) => (
              <Option
                key={c.id}
                label={c.name}
                selected={courseFilter === c.id}
                onPress={() => {
                  setCourseFilter(c.id);
                  setSemesterFilter(null);
                }}
              />
            ))}
          </View>
        </ScrollView>
      ) : null}

      {semesterOptions.length > 0 ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled">
          <View style={styles.filterRow}>
            <Option label="All Semesters" selected={semesterFilter === null} onPress={() => setSemesterFilter(null)} />
            {semesterOptions.map((sem) => (
              <Option key={sem} label={`Sem ${sem}`} selected={semesterFilter === sem} onPress={() => setSemesterFilter(sem)} />
            ))}
          </View>
        </ScrollView>
      ) : null}

      {loading && !data ? <SkeletonCards /> : null}
      {!loading && !loadError && filteredSubjects.length === 0 ? (
        <FormMessage message={isStudent ? 'No joined classrooms yet. Enter a join code above to enroll.' : 'No classrooms created yet.'} />
      ) : null}

      {filteredSubjects.map((subject) => {
        const courseName = courseMap.get(subject.course_id)?.name ?? 'Course';
        const facultyName = peopleMap.get(subject.faculty_id) ?? 'Faculty';
        const isOwner = profile?.id === subject.faculty_id || profile?.role === 'admin';
        return (
          <View key={subject.id} style={formStyles.panel}>
            <View style={styles.headerRow}>
              <View style={{ flex: 1, gap: 4 }}>
                <Text style={cardStyles.meta}>{subject.code} · {courseName} · {yearLabel(subject.year)} · Sem {subject.semester}</Text>
                <Link href={{ pathname: '/subject/[id]', params: { id: subject.id } }} style={formStyles.subheading}>
                  {subject.title}
                </Link>
                <Text style={cardStyles.meta}>Instructor: {facultyName}</Text>
              </View>
            </View>

            {isOwner ? (
              <View style={styles.codeBox}>
                <View>
                  <Text style={cardStyles.meta}>CLASSROOM JOIN CODE</Text>
                  <Text style={styles.codeText}>{subject.join_code}</Text>
                </View>
                <BouncyPressable onPress={() => void handleCopyCode(subject.join_code)} style={styles.copyBtn}>
                  <Copy size={16} color={colors.brandPrimary} />
                  <Text style={formStyles.link}>Copy</Text>
                </BouncyPressable>
              </View>
            ) : null}

            <Link href={{ pathname: '/subject/[id]', params: { id: subject.id } }} style={formStyles.link}>
              Open Subject Hub →
            </Link>
          </View>
        );
      })}
    </CampusScreen>
  );
}

const styles = StyleSheet.create({
  headerRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: spacing.xs },
  filterRow: { flexDirection: 'row', gap: 8 },
  actionPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: colors.brandPrimary,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: layout.pillRadius,
  },
  actionPillText: { color: colors.bgSurface, fontFamily: typography.heading, fontSize: 13 },
  codeBox: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: colors.bgSubtle,
    borderRadius: layout.controlRadius,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
  },
  codeText: { fontFamily: typography.metadata, fontSize: 20, color: colors.inkPrimary, letterSpacing: 2 },
  copyBtn: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 10, paddingVertical: 6 },
  toastBanner: { backgroundColor: colors.pastelLavender, borderRadius: layout.controlRadius, padding: spacing.sm },
});
