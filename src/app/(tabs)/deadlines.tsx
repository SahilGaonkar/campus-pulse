import { useCallback, useState } from 'react';
import { useRouter } from 'expo-router';
import {
  AlertTriangle,
  CalendarDays,
  CheckCircle2,
  Clock,
  Filter,
  GraduationCap,
  HelpCircle,
  Receipt,
  Sparkles,
} from 'lucide-react-native';
import { StyleSheet, Text, View } from 'react-native';

import { styles as cardStyles } from '../../components/announcements/AnnouncementCard';
import { BouncyPressable } from '../../components/ui/BouncyPressable';
import { CampusScreen } from '../../components/ui/CampusScreen';
import { CountdownTimer } from '../../components/ui/CountdownTimer';
import { FormMessage, formStyles } from '../../components/ui/Form';
import { SkeletonCards } from '../../components/ui/Skeleton';
import { allRows, catalog, directory, noticeList, relevant, useCampusData } from '../../lib/campus';
import type {
  Announcement,
  Course,
  Department,
  Profile,
  Subject,
  SubjectEnrollment,
  SubjectPost,
  SubjectSubmission,
} from '../../lib/database.types';
import { supabase } from '../../lib/supabase';
import { useAuth } from '../../providers/AuthProvider';
import { colors, layout, spacing, statusColors, typography } from '../../theme/tokens';

export type UnifiedDeadlineItem = {
  id: string;
  source: 'classroom_assignment' | 'campus_notice' | 'fees' | 'forms' | 'exam';
  title: string;
  category: string;
  context: string;
  deadlineAt: string;
  isExpired: boolean;
  isSubmitted?: boolean;
  score?: string | null;
  targetPath: { pathname: string; params?: Record<string, string> };
};

const live = ['announcements', 'subject_posts', 'subject_submissions', 'subject_enrollments'] as const;

export default function DeadlinesScreen() {
  const router = useRouter();
  const { profile } = useAuth();
  const userId = profile?.id;
  const isFaculty = profile?.role === 'faculty';
  const isStaff = profile?.role === 'office_staff';

  const [scopeFilter, setScopeFilter] = useState<'all' | 'assignments' | 'fees_forms' | 'exams'>('all');
  const [statusFilter, setStatusFilter] = useState<'active' | 'all' | 'submitted' | 'expired'>('active');

  const load = useCallback(
    async (signal: AbortSignal) => {
      const [
        notices,
        enrollments,
        subjects,
        allSubjectPosts,
        mySubmissions,
        catData,
      ] = await Promise.all([
        noticeList(signal),
        userId
          ? allRows((from, to) =>
              supabase
                .from('subject_enrollments')
                .select('*')
                .eq('student_id', userId)
                .range(from, to)
                .abortSignal(signal),
            )
          : Promise.resolve([]),
        allRows((from, to) =>
          supabase.from('subjects').select('*').range(from, to).abortSignal(signal),
        ),
        allRows((from, to) =>
          supabase
            .from('subject_posts')
            .select('*')
            .not('deadline_at', 'is', null)
            .range(from, to)
            .abortSignal(signal),
        ),
        userId
          ? allRows((from, to) =>
              supabase
                .from('subject_submissions')
                .select('*')
                .eq('student_id', userId)
                .range(from, to)
                .abortSignal(signal),
            )
          : Promise.resolve([]),
        catalog(signal),
      ]);

      return {
        notices: notices as Announcement[],
        enrollments: enrollments as SubjectEnrollment[],
        subjects: subjects as Subject[],
        posts: allSubjectPosts as SubjectPost[],
        submissions: mySubmissions as SubjectSubmission[],
        ...catData,
      };
    },
    [userId],
  );

  const { data, loading, error } = useCampusData(load, live);

  if (loading && !data) {
    return (
      <CampusScreen title="Deadlines" showBrand>
        <SkeletonCards />
      </CampusScreen>
    );
  }

  const subjectsMap = new Map(data?.subjects.map((s) => [s.id, s]) ?? []);
  const myEnrolledSubjectIds = new Set((data?.enrollments ?? []).map((e) => e.subject_id));
  const myTaughtSubjectIds = new Set(
    (data?.subjects ?? []).filter((s) => s.faculty_id === userId).map((s) => s.id),
  );
  const relevantSubjectIds = new Set([...myEnrolledSubjectIds, ...myTaughtSubjectIds]);

  const deadlines: UnifiedDeadlineItem[] = [];
  const now = Date.now();

  // 1. Classroom Assignment & Exam Deadlines
  (data?.posts ?? []).forEach((post) => {
    if (!post.deadline_at) return;

    // Faculty sees deadlines for subjects they teach; Students see deadlines for subjects they're enrolled in
    if (isFaculty) {
      if (!myTaughtSubjectIds.has(post.subject_id)) return;
    } else {
      // For student, check enrollment and target student restrictions
      if (!myEnrolledSubjectIds.has(post.subject_id)) return;
      if (
        post.target_student_ids &&
        post.target_student_ids.length > 0 &&
        userId &&
        !post.target_student_ids.includes(userId)
      ) {
        return;
      }
    }

    const subject = subjectsMap.get(post.subject_id);
    const mySub = (data?.submissions ?? []).find(
      (s) => s.post_id === post.id && s.student_id === userId,
    );
    const isExpired = new Date(post.deadline_at).getTime() < now;

    deadlines.push({
      id: `post_${post.id}`,
      source: post.post_type === 'exam' ? 'exam' : 'classroom_assignment',
      title: post.title,
      category: post.post_type === 'exam' ? 'Classroom Exam' : 'Coursework Assignment',
      context: subject ? `${subject.code} · ${subject.title}` : 'Classroom',
      deadlineAt: post.deadline_at,
      isExpired,
      isSubmitted: Boolean(mySub),
      score:
        mySub?.marks_awarded !== null && mySub?.marks_awarded !== undefined
          ? `${mySub.marks_awarded} / ${post.max_marks || 100}`
          : null,
      targetPath: { pathname: '/subject/[id]', params: { id: post.subject_id } },
    });
  });

  // 2. Campus Notices (Fees, Forms, Exams, General Deadlines)
  (data?.notices ?? []).forEach((notice) => {
    if (!notice.deadline_at) return;
    if (profile && !relevant(notice, profile)) return;

    const cat = data?.categories.find((c) => c.id === notice.category_id)?.name ?? 'Notice';
    const isFeeOrForm = cat === 'Fees' || cat === 'Forms';
    const isExamNotice = cat === 'Exams';
    const isExpired = new Date(notice.deadline_at).getTime() < now;

    let source: UnifiedDeadlineItem['source'] = 'campus_notice';
    if (cat === 'Fees') source = 'fees';
    else if (cat === 'Forms') source = 'forms';
    else if (isExamNotice) source = 'exam';

    deadlines.push({
      id: `notice_${notice.id}`,
      source,
      title: notice.title,
      category: cat,
      context: isFeeOrForm ? `${cat} Submission Deadline` : 'University Circular',
      deadlineAt: notice.deadline_at,
      isExpired,
      targetPath: { pathname: '/announcement/[id]', params: { id: notice.id } },
    });
  });

  // Sort deadlines: nearest upcoming deadlines first, followed by expired
  deadlines.sort((a, b) => {
    const diffA = new Date(a.deadlineAt).getTime() - now;
    const diffB = new Date(b.deadlineAt).getTime() - now;

    if (diffA > 0 && diffB > 0) return diffA - diffB; // Both upcoming: soonest first
    if (diffA > 0 && diffB <= 0) return -1; // Upcoming comes before expired
    if (diffA <= 0 && diffB > 0) return 1;
    return diffB - diffA; // Both expired: most recent first
  });

  // Filter items
  const filtered = deadlines.filter((item) => {
    // 1. Status Filter
    if (statusFilter === 'active' && item.isExpired) return false;
    if (statusFilter === 'expired' && !item.isExpired) return false;
    if (statusFilter === 'submitted' && !item.isSubmitted) return false;

    // 2. Scope Filter
    if (scopeFilter === 'assignments' && item.source !== 'classroom_assignment') return false;
    if (scopeFilter === 'fees_forms' && item.source !== 'fees' && item.source !== 'forms') return false;
    if (scopeFilter === 'exams' && item.source !== 'exam') return false;

    return true;
  });

  return (
    <CampusScreen title="Deadlines" showBrand includeBottom>
      {/* Overview Banner */}
      <View style={[formStyles.panel, { backgroundColor: colors.pastelMint }]}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <Clock size={20} color={colors.inkPrimary} />
          <Text style={[formStyles.subheading, { fontSize: 18 }]}>Upcoming & Actionable Deadlines</Text>
        </View>
        <Text style={[formStyles.body, { color: colors.inkPrimary }]}>
          Keep track of coursework submissions, fee payments, examination forms, and important administrative deadlines in one single place.
        </Text>
      </View>

      {/* Scope Filter Tabs */}
      <View style={styles.filterRow}>
        <BouncyPressable
          onPress={() => setScopeFilter('all')}
          style={[styles.filterChip, scopeFilter === 'all' && styles.filterChipActive]}
        >
          <Text style={[styles.filterText, scopeFilter === 'all' && styles.filterTextActive]}>
            All Categories ({deadlines.length})
          </Text>
        </BouncyPressable>
        <BouncyPressable
          onPress={() => setScopeFilter('assignments')}
          style={[styles.filterChip, scopeFilter === 'assignments' && styles.filterChipActive]}
        >
          <Text style={[styles.filterText, scopeFilter === 'assignments' && styles.filterTextActive]}>
            Assignments
          </Text>
        </BouncyPressable>
        <BouncyPressable
          onPress={() => setScopeFilter('fees_forms')}
          style={[styles.filterChip, scopeFilter === 'fees_forms' && styles.filterChipActive]}
        >
          <Text style={[styles.filterText, scopeFilter === 'fees_forms' && styles.filterTextActive]}>
            Fees & Forms
          </Text>
        </BouncyPressable>
        <BouncyPressable
          onPress={() => setScopeFilter('exams')}
          style={[styles.filterChip, scopeFilter === 'exams' && styles.filterChipActive]}
        >
          <Text style={[styles.filterText, scopeFilter === 'exams' && styles.filterTextActive]}>
            Exams
          </Text>
        </BouncyPressable>
      </View>

      {/* Status Filter Toggle */}
      <View style={styles.filterRow}>
        <BouncyPressable
          onPress={() => setStatusFilter('active')}
          style={[styles.statusToggle, statusFilter === 'active' && styles.statusToggleActive]}
        >
          <Text style={[styles.statusToggleText, statusFilter === 'active' && styles.statusToggleTextActive]}>
            Active / Upcoming
          </Text>
        </BouncyPressable>
        {!isFaculty ? (
          <BouncyPressable
            onPress={() => setStatusFilter('submitted')}
            style={[styles.statusToggle, statusFilter === 'submitted' && styles.statusToggleActive]}
          >
            <Text style={[styles.statusToggleText, statusFilter === 'submitted' && styles.statusToggleTextActive]}>
              Submitted
            </Text>
          </BouncyPressable>
        ) : null}
        <BouncyPressable
          onPress={() => setStatusFilter('expired')}
          style={[styles.statusToggle, statusFilter === 'expired' && styles.statusToggleActive]}
        >
          <Text style={[styles.statusToggleText, statusFilter === 'expired' && styles.statusToggleTextActive]}>
            Passed / Expired
          </Text>
        </BouncyPressable>
        <BouncyPressable
          onPress={() => setStatusFilter('all')}
          style={[styles.statusToggle, statusFilter === 'all' && styles.statusToggleActive]}
        >
          <Text style={[styles.statusToggleText, statusFilter === 'all' && styles.statusToggleTextActive]}>
            Show All
          </Text>
        </BouncyPressable>
      </View>

      {error ? <FormMessage message={error} error /> : null}

      {filtered.length === 0 ? (
        <View style={formStyles.panel}>
          <Text style={[formStyles.body, { textAlign: 'center', fontStyle: 'italic', marginVertical: spacing.md }]}>
            No deadlines match your filter. Check back later or toggle filters above.
          </Text>
        </View>
      ) : (
        filtered.map((item) => (
          <BouncyPressable
            key={item.id}
            onPress={() => {
              if (item.targetPath.params) {
                router.push({
                  pathname: item.targetPath.pathname as any,
                  params: item.targetPath.params,
                });
              } else {
                router.push(item.targetPath.pathname as any);
              }
            }}
            style={[
              formStyles.panel,
              {
                borderWidth: 1.5,
                borderColor: item.isExpired ? colors.controlBorder : colors.brandPrimary,
                padding: spacing.sm,
                gap: 6,
              },
            ]}
          >
            {/* Header row: Category pill + Top Right Countdown */}
            <View style={[cardStyles.line, { justifyContent: 'space-between' }]}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                <Text style={cardStyles.pill}>{item.category.toUpperCase()}</Text>
                {item.isSubmitted ? (
                  <Text style={[cardStyles.pill, { backgroundColor: colors.pastelMint, color: colors.inkPrimary, fontWeight: '700' }]}>
                    ✓ SUBMITTED
                  </Text>
                ) : item.isExpired ? (
                  <Text style={[cardStyles.pill, { backgroundColor: statusColors.expired.background, color: statusColors.expired.text }]}>
                    EXPIRED
                  </Text>
                ) : null}
              </View>

              <CountdownTimer deadlineAt={item.deadlineAt} compact />
            </View>

            {/* Title & Context */}
            <Text style={[formStyles.label, { fontSize: 16, color: colors.inkPrimary }]}>
              {item.title}
            </Text>
            <Text style={[cardStyles.meta, { color: colors.inkSecondary }]}>
              {item.context}
            </Text>

            {/* Score pill if graded */}
            {item.score ? (
              <View style={{ alignSelf: 'flex-start', marginTop: 2 }}>
                <Text style={[cardStyles.pill, { backgroundColor: colors.pastelMint, color: colors.inkPrimary, fontWeight: '700' }]}>
                  Score: {item.score}
                </Text>
              </View>
            ) : null}

            {/* Footer with exact time & Action */}
            <View style={[cardStyles.line, { justifyContent: 'space-between', marginTop: 4 }]}>
              <Text style={cardStyles.meta}>
                Due: {new Date(item.deadlineAt).toLocaleString()}
              </Text>
              <Text style={[formStyles.link, { fontSize: 13 }]}>View Details →</Text>
            </View>
          </BouncyPressable>
        ))
      )}
    </CampusScreen>
  );
}

const styles = StyleSheet.create({
  filterRow: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: spacing.xs },
  filterChip: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: layout.pillRadius,
    backgroundColor: colors.bgSurface,
    borderWidth: 1.5,
    borderColor: colors.controlBorder,
  },
  filterChipActive: {
    backgroundColor: colors.pillActiveBg,
    borderColor: colors.brandPrimary,
  },
  filterText: {
    textAlign: 'center',
    fontFamily: typography.medium,
    fontSize: 13,
    color: colors.inkPrimary,
  },
  filterTextActive: {
    color: colors.onAction,
    fontFamily: typography.heading,
  },
  statusToggle: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 8,
    backgroundColor: colors.bgSubtle,
  },
  statusToggleActive: {
    backgroundColor: colors.pillActiveBg,
  },
  statusToggleText: {
    textAlign: 'center',
    fontFamily: typography.medium,
    fontSize: 12,
    color: colors.inkSecondary,
  },
  statusToggleTextActive: {
    color: colors.onAction,
    fontFamily: typography.heading,
  },
});
