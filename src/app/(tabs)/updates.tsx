import { useCallback, useState } from 'react';
import { useRouter } from 'expo-router';
import {
  Bell,
  Calendar,
  CheckCircle2,
  Clock,
  Edit3,
  FileCheck2,
  GraduationCap,
  HelpCircle,
  Megaphone,
  MessageCircle,
  MessageSquare,
  Sparkles,
} from 'lucide-react-native';
import { ScrollView, StyleSheet, Text, View } from 'react-native';

import { styles as cardStyles } from '../../components/announcements/AnnouncementCard';
import { BouncyPressable } from '../../components/ui/BouncyPressable';
import { CampusScreen } from '../../components/ui/CampusScreen';
import { CountdownTimer } from '../../components/ui/CountdownTimer';
import { FormMessage, formStyles } from '../../components/ui/Form';
import { SkeletonCards } from '../../components/ui/Skeleton';
import { allRows, directory, noticeList, relevant, useCampusData } from '../../lib/campus';
import type {
  Announcement,
  Profile,
  StudentQuery,
  Subject,
  SubjectEnrollment,
  SubjectMessage,
  SubjectPost,
  SubjectSubmission,
  SubjectThread,
  TimetableEntry,
} from '../../lib/database.types';
import { supabase } from '../../lib/supabase';
import { useAuth } from '../../providers/AuthProvider';
import { colors, layout, spacing, statusColors, typography } from '../../theme/tokens';

export type UpdateItem = {
  id: string;
  type:
    | 'announcement_edit'
    | 'post_edit'
    | 'timetable_edit'
    | 'query_reply'
    | 'grade_awarded'
    | 'private_comment'
    | 'discussion_reply'
    | 'new_discussion';
  title: string;
  subtitle: string;
  details?: string | null;
  targetPath: { pathname: string; params?: Record<string, string> };
  timestamp: string;
  badge: string;
  badgeColor?: { background: string; text: string };
  deadlineAt?: string | null;
  editedByName?: string | null;
};

const live = [
  'announcements',
  'subject_posts',
  'subject_submissions',
  'student_queries',
  'subject_threads',
  'subject_messages',
  'subject_enrollments',
  'timetable_entries',
] as const;

type DateGroup = 'Today' | 'This Week' | 'This Month' | 'Older';

function getDateGroup(timestamp: string): DateGroup {
  const date = new Date(timestamp);
  const now = new Date();

  // Reset hours to compare calendar days
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const startOfTomorrow = startOfToday + 24 * 60 * 60 * 1000;
  const time = date.getTime();

  if (time >= startOfToday && time < startOfTomorrow) {
    return 'Today';
  }

  // This Week (last 7 days from today)
  const startOfWeek = startOfToday - 6 * 24 * 60 * 60 * 1000;
  if (time >= startOfWeek) {
    return 'This Week';
  }

  // This Month (current calendar month or within 30 days)
  const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1).getTime();
  if (time >= startOfMonth) {
    return 'This Month';
  }

  return 'Older';
}

export default function UpdatesScreen() {
  const router = useRouter();
  const { profile } = useAuth();
  const userId = profile?.id;
  const isStaffOrAdmin = Boolean(profile && profile.role !== 'student');
  const [filter, setFilter] = useState<'all' | 'notices' | 'posts' | 'grades' | 'queries' | 'discussions'>('all');

  const load = useCallback(
    async (signal: AbortSignal) => {
      if (!userId) return null;

      // 1. Fetch user's enrollments, subjects, notices, and directory
      const [enrollments, subjects, people, notices] = await Promise.all([
        allRows((from, to) =>
          supabase
            .from('subject_enrollments')
            .select('*')
            .eq('student_id', userId)
            .range(from, to)
            .abortSignal(signal),
        ),
        allRows((from, to) =>
          supabase
            .from('subjects')
            .select('*')
            .range(from, to)
            .abortSignal(signal),
        ),
        directory(signal),
        noticeList(signal),
      ]);

      const myEnrolledSubjectIds = (enrollments as SubjectEnrollment[]).map((e) => e.subject_id);
      const myTaughtSubjectIds = (subjects as Subject[])
        .filter((s) => s.faculty_id === userId)
        .map((s) => s.id);
      const relevantSubjectIds = Array.from(new Set([...myEnrolledSubjectIds, ...myTaughtSubjectIds]));

      // 2. Fetch posts, submissions, queries, threads, messages
      const [posts, mySubmissions, queries, threads] = await Promise.all([
        relevantSubjectIds.length
          ? allRows((from, to) =>
              supabase
                .from('subject_posts')
                .select('*')
                .in('subject_id', relevantSubjectIds)
                .range(from, to)
                .abortSignal(signal),
            )
          : Promise.resolve([]),
        allRows((from, to) =>
          supabase
            .from('subject_submissions')
            .select('*')
            .eq('student_id', userId)
            .range(from, to)
            .abortSignal(signal),
        ),
        allRows((from, to) =>
          supabase
            .from('student_queries')
            .select('*')
            .eq('student_id', userId)
            .range(from, to)
            .abortSignal(signal),
        ),
        relevantSubjectIds.length
          ? allRows((from, to) =>
              supabase
                .from('subject_threads')
                .select('*')
                .in('subject_id', relevantSubjectIds)
                .order('updated_at', { ascending: false })
                .range(from, to)
                .abortSignal(signal),
            )
          : Promise.resolve([]),
      ]);

      const threadIds = (threads as SubjectThread[]).map((t) => t.id);
      const [messages, timetableEntries] = await Promise.all([
        threadIds.length
          ? allRows((from, to) =>
              supabase
                .from('subject_messages')
                .select('*')
                .in('thread_id', threadIds)
                .order('created_at', { ascending: false })
                .range(from, to)
                .abortSignal(signal),
            )
          : Promise.resolve([]),
        allRows((from, to) =>
          supabase
            .from('timetable_entries')
            .select('*')
            .eq('is_edited', true)
            .order('updated_at', { ascending: false })
            .range(from, to)
            .abortSignal(signal),
        ),
      ]);

      return {
        enrollments: enrollments as SubjectEnrollment[],
        subjects: subjects as Subject[],
        people: people as Profile[],
        notices: notices as Announcement[],
        posts: posts as SubjectPost[],
        submissions: mySubmissions as SubjectSubmission[],
        queries: queries as StudentQuery[],
        threads: threads as SubjectThread[],
        messages: messages as SubjectMessage[],
        timetableEntries: timetableEntries as TimetableEntry[],
      };
    },
    [userId],
  );

  const { data, loading, error, refresh } = useCampusData(load, live);

  if (loading && !data) {
    return (
      <CampusScreen title="Updates & Alerts" showBrand>
        <SkeletonCards />
      </CampusScreen>
    );
  }

  const subjectsMap = new Map(data?.subjects.map((s) => [s.id, s.title]) ?? []);
  const peopleMap = new Map(data?.people.map((p) => [p.id, p.full_name]) ?? []);
  const postsMap = new Map(data?.posts.map((p) => [p.id, p]) ?? []);
  const threadsMap = new Map(data?.threads.map((t) => [t.id, t]) ?? []);

  // Construct unified notifications & updates stream
  const updates: UpdateItem[] = [];

  // A. Edited Campus Announcements (by any staff)
  (data?.notices ?? []).forEach((notice) => {
    if (notice.status === 'updated' && notice.last_change_summary) {
      if (profile && !relevant(notice, profile) && !isStaffOrAdmin) return;

      const editorName = notice.updated_by ? (peopleMap.get(notice.updated_by) ?? 'Staff Member') : 'Campus Publisher';
      const publisherName = peopleMap.get(notice.publisher_id) ?? 'Publisher';

      // For staff and admin: clearly state who edited it
      const subtitle = isStaffOrAdmin
        ? `Edited by ${editorName} (Original: ${publisherName})`
        : `Announcement updated · ${notice.last_change_summary.split('; ')[0]}`;

      updates.push({
        id: `notice_edit_${notice.id}_${notice.updated_at}`,
        type: 'announcement_edit',
        title: `Circular Update: "${notice.title}"`,
        subtitle,
        details: isStaffOrAdmin
          ? `Changes made by ${editorName}: ${notice.last_change_summary}`
          : notice.last_change_summary,
        targetPath: { pathname: '/announcement/[id]', params: { id: notice.id } },
        timestamp: notice.updated_at || notice.created_at,
        badge: isStaffOrAdmin ? `EDITED BY ${editorName.toUpperCase()}` : 'EDITED',
        badgeColor: { background: statusColors.updated.background, text: statusColors.updated.text },
        deadlineAt: notice.deadline_at,
        editedByName: editorName,
      });
    }
  });

  // B. Edited classroom posts (announcements, assignments, etc.)
  (data?.posts ?? []).forEach((post) => {
    if (post.is_edited && post.last_change_summary) {
      const subjectName = subjectsMap.get(post.subject_id) ?? 'Classroom';
      const authorName = peopleMap.get(post.author_id) ?? 'Instructor';
      const subtitle = isStaffOrAdmin
        ? `${subjectName} · Edited by ${authorName}`
        : `${subjectName} · Post content updated by instructor`;

      updates.push({
        id: `post_edit_${post.id}_${post.updated_at}`,
        type: 'post_edit',
        title: `Classroom Update: "${post.title}"`,
        subtitle,
        details: post.last_change_summary,
        targetPath: { pathname: '/subject/[id]', params: { id: post.subject_id } },
        timestamp: post.updated_at || post.created_at,
        badge: isStaffOrAdmin ? `EDITED BY ${authorName.toUpperCase()}` : 'POST EDITED',
        badgeColor: { background: statusColors.updated.background, text: statusColors.updated.text },
        deadlineAt: post.deadline_at,
        editedByName: authorName,
      });
    }
  });

  // B2. Edited Timetable Lectures & Slots
  (data?.timetableEntries ?? []).forEach((entry) => {
    if (entry.is_edited) {
      const editorName = entry.updated_by ? (peopleMap.get(entry.updated_by) ?? 'Faculty/Staff Member') : 'Faculty/Staff';
      const slotDesc = entry.last_edit_summary || `${entry.subject_name} (${entry.day_of_week} ${entry.start_time}-${entry.end_time})`;

      // To the student: reflects simply as 'edited' / 'Timetable Lecture Revised'
      // To faculty and staff: name of the editor is shown
      const subtitle = isStaffOrAdmin
        ? `Timetable edited by ${editorName}`
        : 'Timetable schedule has been revised';

      updates.push({
        id: `timetable_edit_${entry.id}_${entry.updated_at}`,
        type: 'timetable_edit',
        title: `Timetable Revised: "${entry.subject_name}"`,
        subtitle,
        details: isStaffOrAdmin
          ? `Changes made by ${editorName}: ${slotDesc}`
          : `Schedule updated: ${slotDesc}`,
        targetPath: { pathname: '/timetable/index' },
        timestamp: entry.updated_at || entry.created_at,
        badge: isStaffOrAdmin ? `EDITED BY ${editorName.toUpperCase()}` : 'EDITED',
        badgeColor: { background: statusColors.updated.background, text: statusColors.updated.text },
        editedByName: editorName,
      });
    }
  });

  // C. Responded student queries (with pending, in-process, or resolved updates)
  (data?.queries ?? []).forEach((query) => {
    if (query.staff_response || query.status !== 'pending') {
      const statusLabel =
        query.status === 'resolved'
          ? 'Resolved'
          : query.status === 'in_review'
          ? 'In Review / In Process'
          : 'Pending';
      updates.push({
        id: `query_${query.id}_${query.updated_at}`,
        type: 'query_reply',
        title: `Query Update: "${query.subject}"`,
        subtitle: `Status changed to: ${statusLabel}`,
        details: query.staff_response
          ? `Response: "${query.staff_response}"`
          : 'Your query has been acknowledged and is in process.',
        targetPath: { pathname: '/(tabs)/queries' },
        timestamp: query.updated_at || query.created_at,
        badge: `QUERY: ${statusLabel.toUpperCase()}`,
        badgeColor:
          query.status === 'resolved'
            ? { background: statusColors.current.background, text: statusColors.current.text }
            : { background: statusColors.updated.background, text: statusColors.updated.text },
      });
    }
  });

  // D. Grade awarded or private feedback on assignments
  (data?.submissions ?? []).forEach((sub) => {
    const post = postsMap.get(sub.post_id);
    const subjectName = post ? (subjectsMap.get(post.subject_id) ?? 'Classroom') : 'Classroom';

    if (sub.marks_awarded !== null && sub.marks_awarded !== undefined) {
      updates.push({
        id: `sub_grade_${sub.id}_${sub.graded_at}`,
        type: 'grade_awarded',
        title: `Assignment Graded: "${post?.title ?? 'Assignment'}"`,
        subtitle: `${subjectName} · Score: ${sub.marks_awarded} / ${post?.max_marks || 100}`,
        details: sub.faculty_feedback ? `Faculty Feedback: "${sub.faculty_feedback}"` : null,
        targetPath: {
          pathname: '/subject/[id]',
          params: post ? { id: post.subject_id } : undefined,
        },
        timestamp: sub.graded_at || sub.submitted_at,
        badge: 'GRADE POSTED',
        badgeColor: { background: colors.pastelMint, text: colors.inkPrimary },
      });
    } else if (sub.faculty_feedback) {
      updates.push({
        id: `sub_feedback_${sub.id}`,
        type: 'private_comment',
        title: `Private Message: "${post?.title ?? 'Assignment'}"`,
        subtitle: `${subjectName} · Teacher sent you a direct message`,
        details: `Message: "${sub.faculty_feedback}"`,
        targetPath: {
          pathname: '/subject/[id]',
          params: post ? { id: post.subject_id } : undefined,
        },
        timestamp: sub.submitted_at,
        badge: 'DIRECT MESSAGE',
        badgeColor: { background: colors.pastelLavender, text: colors.inkPrimary },
      });
    }
  });

  // E. Classroom discussions & replies
  (data?.messages ?? []).forEach((msg) => {
    if (msg.author_id !== userId) {
      const thread = threadsMap.get(msg.thread_id);
      const subjectName = thread ? (subjectsMap.get(thread.subject_id) ?? 'Classroom') : 'Classroom';
      const authorName = peopleMap.get(msg.author_id) ?? 'Classmate';

      updates.push({
        id: `msg_${msg.id}`,
        type: 'discussion_reply',
        title: `New Reply in "${thread?.title ?? 'Discussion'}"`,
        subtitle: `${subjectName} · ${authorName} replied`,
        details: `"${msg.body}"`,
        targetPath: {
          pathname: '/subject/[id]',
          params: thread ? { id: thread.subject_id } : undefined,
        },
        timestamp: msg.created_at,
        badge: 'DISCUSSION REPLY',
        badgeColor: { background: colors.pastelPeriwinkle, text: colors.inkPrimary },
      });
    }
  });

  // Sort updates by newest first
  updates.sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());

  // Apply quick filter tabs
  const filtered = updates.filter((item) => {
    if (filter === 'all') return true;
    if (filter === 'notices') return item.type === 'announcement_edit';
    if (filter === 'posts') return item.type === 'post_edit';
    if (filter === 'grades') return item.type === 'grade_awarded' || item.type === 'private_comment';
    if (filter === 'queries') return item.type === 'query_reply';
    if (filter === 'discussions') return item.type === 'discussion_reply';
    return true;
  });

  // Group items by date: Today, This Week, This Month, Older
  const groupedUpdates: Record<DateGroup, UpdateItem[]> = {
    Today: [],
    'This Week': [],
    'This Month': [],
    Older: [],
  };

  filtered.forEach((item) => {
    const group = getDateGroup(item.timestamp);
    groupedUpdates[group].push(item);
  });

  const dateGroupOrder: DateGroup[] = ['Today', 'This Week', 'This Month', 'Older'];

  function getIcon(type: UpdateItem['type']) {
    switch (type) {
      case 'announcement_edit':
        return <Megaphone size={18} color={colors.brandPrimary} />;
      case 'post_edit':
        return <Edit3 size={18} color={colors.brandPrimary} />;
      case 'timetable_edit':
        return <Calendar size={18} color={colors.brandPrimary} />;
      case 'grade_awarded':
        return <GraduationCap size={18} color={colors.brandPrimary} />;
      case 'private_comment':
        return <MessageSquare size={18} color={colors.brandPrimary} />;
      case 'query_reply':
        return <HelpCircle size={18} color={colors.brandPrimary} />;
      case 'discussion_reply':
        return <MessageCircle size={18} color={colors.brandPrimary} />;
      default:
        return <Bell size={18} color={colors.brandPrimary} />;
    }
  }

  return (
    <CampusScreen title="Updates" showBrand includeBottom>
      {/* Overview Header */}
      <View style={[formStyles.panel, { backgroundColor: colors.pastelLavender }]}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <Sparkles size={20} color={colors.brandPrimary} />
          <Text style={[formStyles.subheading, { fontSize: 18 }]}>Activity & Change Stream</Text>
        </View>
        <Text style={[formStyles.body, { color: colors.inkPrimary }]}>
          {isStaffOrAdmin
            ? 'Track campus notices edited by colleagues, classroom post revisions with author attribution, query progress, and grades.'
            : 'Real-time updates on circular updates, classroom revisions, query replies, grades, and private feedback.'}
        </Text>
      </View>

      {/* Filter Tabs */}
      <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled">
        <View style={{ flexDirection: 'row', gap: 8, marginVertical: 4 }}>
          <BouncyPressable
            onPress={() => setFilter('all')}
            style={[styles.filterChip, filter === 'all' && styles.filterChipActive]}
          >
            <Text style={[styles.filterText, filter === 'all' && styles.filterTextActive]}>
              All ({updates.length})
            </Text>
          </BouncyPressable>
          <BouncyPressable
            onPress={() => setFilter('notices')}
            style={[styles.filterChip, filter === 'notices' && styles.filterChipActive]}
          >
            <Text style={[styles.filterText, filter === 'notices' && styles.filterTextActive]}>
              Campus Notices
            </Text>
          </BouncyPressable>
          <BouncyPressable
            onPress={() => setFilter('posts')}
            style={[styles.filterChip, filter === 'posts' && styles.filterChipActive]}
          >
            <Text style={[styles.filterText, filter === 'posts' && styles.filterTextActive]}>
              Classroom Posts
            </Text>
          </BouncyPressable>
          <BouncyPressable
            onPress={() => setFilter('grades')}
            style={[styles.filterChip, filter === 'grades' && styles.filterChipActive]}
          >
            <Text style={[styles.filterText, filter === 'grades' && styles.filterTextActive]}>
              Grades & Comments
            </Text>
          </BouncyPressable>
          <BouncyPressable
            onPress={() => setFilter('queries')}
            style={[styles.filterChip, filter === 'queries' && styles.filterChipActive]}
          >
            <Text style={[styles.filterText, filter === 'queries' && styles.filterTextActive]}>
              Queries
            </Text>
          </BouncyPressable>
          <BouncyPressable
            onPress={() => setFilter('discussions')}
            style={[styles.filterChip, filter === 'discussions' && styles.filterChipActive]}
          >
            <Text style={[styles.filterText, filter === 'discussions' && styles.filterTextActive]}>
              Discussions
            </Text>
          </BouncyPressable>
        </View>
      </ScrollView>

      {error ? <FormMessage message={error} error /> : null}

      {filtered.length === 0 ? (
        <View style={formStyles.panel}>
          <Text style={[formStyles.body, { textAlign: 'center', fontStyle: 'italic', marginVertical: spacing.md }]}>
            No updates in this section yet. As soon as a notice or classroom post is edited, a query response is posted, an assignment is graded, or a discussion is replied to, it will appear right here!
          </Text>
        </View>
      ) : (
        dateGroupOrder.map((group) => {
          const items = groupedUpdates[group];
          if (items.length === 0) return null;

          return (
            <View key={group} style={{ gap: spacing.sm, marginTop: spacing.xs }}>
              {/* Date Group Heading */}
              <View style={styles.dateHeaderRow}>
                <Text style={styles.dateHeaderText}>{group}</Text>
                <View style={styles.dateHeaderLine} />
              </View>

              {items.map((item) => (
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
                      borderColor: '#E2E8F0',
                      padding: spacing.sm,
                      gap: 6,
                    },
                  ]}
                >
                  {/* Top row: Type badge & Timestamp + Deadline Timer */}
                  <View style={[cardStyles.line, { justifyContent: 'space-between' }]}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                      <View style={styles.iconCircle}>{getIcon(item.type)}</View>
                      <Text
                        style={[
                          cardStyles.pill,
                          item.badgeColor
                            ? { backgroundColor: item.badgeColor.background, color: item.badgeColor.text, fontWeight: '700' }
                            : null,
                        ]}
                      >
                        {item.badge}
                      </Text>
                      <Text style={cardStyles.meta}>
                        {new Date(item.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })} · {new Date(item.timestamp).toLocaleDateString()}
                      </Text>
                    </View>

                    {item.deadlineAt ? (
                      <CountdownTimer deadlineAt={item.deadlineAt} compact />
                    ) : null}
                  </View>

                  {/* Title & Subtitle */}
                  <Text style={[formStyles.label, { fontSize: 16, color: colors.inkPrimary, marginTop: 2 }]}>
                    {item.title}
                  </Text>
                  <Text style={[cardStyles.meta, { color: colors.inkSecondary }]}>
                    {item.subtitle}
                  </Text>

                  {/* Details Box */}
                  {item.details ? (
                    <View
                      style={{
                        backgroundColor: '#F8FAFC',
                        borderWidth: 1,
                        borderColor: '#E2E8F0',
                        borderRadius: layout.controlRadius,
                        padding: spacing.xs,
                        marginTop: 2,
                      }}
                    >
                      <Text style={[formStyles.body, { fontSize: 13, color: colors.inkPrimary }]}>
                        {item.details}
                      </Text>
                    </View>
                  ) : null}

                  {/* Action Hint */}
                  <View style={{ flexDirection: 'row', justifyContent: 'flex-end', marginTop: 4 }}>
                    <Text style={[formStyles.link, { fontSize: 13 }]}>Tap to open →</Text>
                  </View>
                </BouncyPressable>
              ))}
            </View>
          );
        })
      )}
    </CampusScreen>
  );
}

const styles = StyleSheet.create({
  filterChip: {
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: layout.pillRadius,
    backgroundColor: '#FFFFFF',
    borderWidth: 1.5,
    borderColor: '#E2E8F0',
  },
  filterChipActive: {
    backgroundColor: colors.brandPrimary,
    borderColor: colors.brandPrimary,
  },
  filterText: {
    fontFamily: typography.medium,
    fontSize: 13,
    color: colors.inkPrimary,
  },
  filterTextActive: {
    color: colors.bgSurface,
    fontFamily: typography.heading,
  },
  iconCircle: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: colors.pastelMint,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dateHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    marginTop: spacing.xs,
  },
  dateHeaderText: {
    fontFamily: typography.heading,
    fontSize: 14,
    color: colors.inkSecondary,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  dateHeaderLine: {
    flex: 1,
    height: 1,
    backgroundColor: colors.bgSubtle,
  },
});
