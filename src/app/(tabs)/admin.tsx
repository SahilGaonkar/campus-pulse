import { Link } from 'expo-router';
import { useCallback, useState } from 'react';
import { Alert, Platform, Text, View } from 'react-native';
import { AnnouncementCard, styles } from '../../components/announcements/AnnouncementCard';
import { ConflictAlertBanner } from '../../components/announcements/ConflictAlertBanner';
import { SkeletonCards } from '../../components/ui/Skeleton';
import { CampusScreen } from '../../components/ui/CampusScreen';
import { Field, FormMessage, Options, Option, Submit, formStyles } from '../../components/ui/Form';
import { BouncyPressable } from '../../components/ui/BouncyPressable';
import { allRows, catalog, changeNoticeStatus, errorMessage, noticeList, rows, subjectList, subjectPostsList, useCampusData, yearLabel } from '../../lib/campus';
import { detectConflicts } from '../../lib/conflictDetector';
import type { Profile, StudentQuery, StudentReport, UserRole } from '../../lib/database.types';
import { supabase } from '../../lib/supabase';
import { useAuth } from '../../providers/AuthProvider';
import { colors, layout, spacing, statusColors, typography } from '../../theme/tokens';

const roles: UserRole[] = ['student', 'faculty', 'dept_coordinator', 'office_staff', 'admin'];
const grantLabels: Record<string, string> = {
  faculty: 'Faculty', dept_coordinator: 'Department Coordinator', office_staff: 'Office Staff', admin: 'Administrator',
};
const live = ['profiles', 'announcements', 'student_queries', 'role_requests', 'subject_posts', 'student_reports'] as const;

export default function Admin() {
  const { profile } = useAuth();
  const admin = profile?.role === 'admin';
  const [search, setSearch] = useState('');
  const [noticeSearch, setNoticeSearch] = useState('');
  const [section, setSection] = useState<'role_requests' | 'queries_reports' | 'users' | 'feed_supervisor' | 'notices'>('role_requests');
  const [userRoleFilter, setUserRoleFilter] = useState<'all' | 'student' | 'faculty' | 'office_staff'>('student');
  const [studentCourseFilter, setStudentCourseFilter] = useState<string>('all');
  const [studentSemesterFilter, setStudentSemesterFilter] = useState<number | 'all'>('all');
  const [queriesReportsFilter, setQueriesReportsFilter] = useState<'all' | 'reports' | 'queries'>('all');
  const [queryResponses, setQueryResponses] = useState<Record<string, string>>({});
  const [feedFilter, setFeedFilter] = useState<'all' | 'general' | 'faculty' | 'staff' | 'courses'>('all');
  const [selectedCourseId, setSelectedCourseId] = useState<string>('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async (signal: AbortSignal) => {
    if (!admin) return null;
    const [users, notices, subjectPosts, subjects, reference, requests, departments, reports, queries] = await Promise.all([
      allRows((from, to) => supabase.from('profiles').select('id, full_name, email, role, is_verified, course_id, semester, year, institutional_id, roll_number')
        .order('full_name').order('id').range(from, to).abortSignal(signal)),
      noticeList(signal),
      subjectPostsList(signal),
      subjectList(signal),
      catalog(signal),
      allRows((from, to) => supabase.from('role_requests').select('*').eq('status', 'pending')
        .order('created_at').order('id').range(from, to).abortSignal(signal)),
      supabase.from('departments').select('id, name').abortSignal(signal),
      allRows((from, to) => supabase.from('student_reports').select('*')
        .order('created_at', { ascending: false }).order('id').range(from, to).abortSignal(signal)),
      allRows((from, to) => supabase.from('student_queries').select('*')
        .order('created_at', { ascending: false }).order('id').range(from, to).abortSignal(signal)),
    ]);
    const applicants = new Map(users.map((user) => [user.id, user]));
    const departmentNames = new Map(rows(departments).map(({ id, name }) => [id, name]));
    return {
      users, notices, subjectPosts, subjects, courses: reference.courses, categories: reference.categories,
      reports, queries,
      requests: requests.map((request) => ({
        ...request, applicant: applicants.get(request.user_id), department: departmentNames.get(request.department_id),
      })),
    };
  }, [admin]);

  const { data, loading, error, refresh } = useCampusData(load, live);

  async function update(targetProfile: Pick<Profile, 'id' | 'role' | 'is_verified'>, change: Partial<Pick<Profile, 'role' | 'is_verified'>>) {
    if (busy || !admin) return;
    setBusy(true);
    setMessage('');
    try {
      const result = await supabase.from('profiles').update(change).eq('id', targetProfile.id)
        .eq('role', targetProfile.role).eq('is_verified', targetProfile.is_verified).select('id').maybeSingle();
      if (result.error) throw result.error;
      if (!result.data) throw new Error('This user changed. Refresh and try again.');
    } catch (failure) { setMessage(errorMessage(failure)); }
    finally { refresh(); setBusy(false); }
  }

  async function review(id: string, status: 'approved' | 'rejected') {
    if (busy || !admin) return;
    setBusy(true);
    setMessage('');
    try {
      const result = await supabase.from('role_requests').update({ status })
        .eq('id', id).eq('status', 'pending').select('id').maybeSingle();
      if (result.error) throw result.error;
      if (!result.data) throw new Error('This request has already been reviewed or is unavailable.');
    } catch (failure) { setMessage(errorMessage(failure)); }
    finally { refresh(); setBusy(false); }
  }

  async function removeStudent(student: Pick<Profile, 'id' | 'full_name' | 'email'>) {
    if (busy || !admin) return;
    const executeDelete = async () => {
      setBusy(true);
      setMessage('');
      try {
        const { error: delError } = await supabase.from('profiles').delete().eq('id', student.id);
        if (delError) throw delError;
        setMessage(`Student ${student.full_name} (${student.email}) has been removed.`);
      } catch (failure) {
        setMessage(errorMessage(failure));
      } finally {
        refresh();
        setBusy(false);
      }
    };

    if (Platform.OS === 'web') {
      if (typeof window !== 'undefined' && window.confirm(`Remove student ${student.full_name} (${student.email})? This permanently deletes fake accounts or dropped out students.`)) {
        void executeDelete();
      }
    } else {
      Alert.alert(
        'Remove Student Account',
        `Are you sure you want to remove ${student.full_name}? This permanently removes fake accounts or dropouts.`,
        [
          { text: 'Cancel', style: 'cancel' },
          { text: 'Remove', style: 'destructive', onPress: () => void executeDelete() },
        ],
      );
    }
  }

  async function handleProcessReportRemoval(report: StudentReport, student: Pick<Profile, 'id' | 'full_name' | 'email'> & { institutional_id?: string | null }) {
    if (busy || !admin) return;
    const executeRemoval = async () => {
      setBusy(true);
      setMessage('');
      try {
        // 1. Remove the student from profiles
        const { error: delError } = await supabase.from('profiles').delete().eq('id', student.id);
        if (delError) throw delError;

        // 2. Mark the report as action_taken with notes
        const { error: repError } = await supabase.from('student_reports')
          .update({
            status: 'action_taken',
            action_notes: `Processed removal: Student ${student.full_name} (${student.institutional_id || student.email}) removed from campus system upon faculty removal request.`,
            updated_at: new Date().toISOString(),
          })
          .eq('id', report.id);
        if (repError) throw repError;

        setMessage(`Removal processed: Student ${student.full_name} removed and report resolved.`);
      } catch (failure) {
        setMessage(errorMessage(failure));
      } finally {
        refresh();
        setBusy(false);
      }
    };

    if (Platform.OS === 'web') {
      if (typeof window !== 'undefined' && window.confirm(`Process removal request for ${student.full_name} (${student.institutional_id || student.email})? This deletes the student account upon faculty report.`)) {
        void executeRemoval();
      }
    } else {
      Alert.alert(
        'Process Faculty Removal Request',
        `Process removal request for student ${student.full_name}? This permanently removes the account from the campus database.`,
        [
          { text: 'Cancel', style: 'cancel' },
          { text: 'Process Removal', style: 'destructive', onPress: () => void executeRemoval() },
        ],
      );
    }
  }

  async function resolveReport(reportId: string, status: 'reviewed' | 'dismissed' | 'action_taken', notes: string) {
    if (busy || !admin) return;
    setBusy(true);
    setMessage('');
    try {
      const { error: updateError } = await supabase.from('student_reports')
        .update({ status, action_notes: notes.trim() || null, updated_at: new Date().toISOString() })
        .eq('id', reportId);
      if (updateError) throw updateError;
      setMessage(`Report marked as ${status.replace('_', ' ')}.`);
    } catch (failure) {
      setMessage(errorMessage(failure));
    } finally {
      refresh();
      setBusy(false);
    }
  }

  async function resolveQuery(queryId: string) {
    if (busy || !admin) return;
    const responseText = queryResponses[queryId]?.trim();
    setBusy(true);
    setMessage('');
    try {
      const { error: queryErr } = await supabase.from('student_queries')
        .update({
          status: 'resolved',
          staff_response: responseText || 'Reviewed and addressed by Administrator.',
          resolved_by: profile?.id ?? null,
          updated_at: new Date().toISOString(),
        })
        .eq('id', queryId);
      if (queryErr) throw queryErr;
      setMessage('Query resolved and response sent.');
      setQueryResponses((prev) => {
        const copy = { ...prev };
        delete copy[queryId];
        return copy;
      });
    } catch (failure) {
      setMessage(errorMessage(failure));
    } finally {
      refresh();
      setBusy(false);
    }
  }

  if (!admin) return <CampusScreen title="Admin"><FormMessage message="Administrator access required." /></CampusScreen>;

  const pendingRequestsCount = data?.requests?.length ?? 0;
  const pendingReportsCount = data?.reports?.filter((r) => r.status === 'pending').length ?? 0;
  const openQueriesCount = data?.queries?.filter((q) => q.status !== 'resolved').length ?? 0;
  const totalAdminQueriesAndReports = pendingReportsCount + openQueriesCount;

  // Filter users based on role and search
  const filteredUsers = (data?.users ?? []).filter((u) => {
    const searchMatch = (u.full_name + ' ' + u.email + ' ' + (u.institutional_id ?? '') + ' ' + (u.roll_number ?? ''))
      .toLowerCase()
      .includes(search.trim().toLowerCase());
    if (!searchMatch) return false;

    if (userRoleFilter === 'student') {
      if (u.role !== 'student') return false;
      if (studentCourseFilter !== 'all' && u.course_id !== studentCourseFilter) return false;
      if (studentSemesterFilter !== 'all' && u.semester !== studentSemesterFilter) return false;
      return true;
    }
    if (userRoleFilter === 'faculty') {
      return u.role === 'faculty' || u.role === 'dept_coordinator';
    }
    if (userRoleFilter === 'office_staff') {
      return u.role === 'office_staff';
    }
    return true;
  });

  const selectedCourse = data?.courses?.find((c) => c.id === studentCourseFilter);
  const notices = data?.notices.filter(({ title, body }) => (title + ' ' + body).toLowerCase().includes(noticeSearch.trim().toLowerCase()));

  return (
    <CampusScreen title="System Admin">
      {loading && <SkeletonCards />}
      {(message || error) && <FormMessage error={Boolean(error)} message={message || error} />}

      {data && <>
        {/* Requirement 3: Enrolment Statistics Prominently Positioned at Top */}
        <View style={[formStyles.panel, { backgroundColor: colors.pastelMint, borderWidth: 1, borderColor: colors.controlBorder, gap: spacing.xs }]}>
          <View style={[styles.line, { justifyContent: 'space-between', flexWrap: 'wrap' }]}>
            <Text style={[formStyles.subheading, { color: colors.inkPrimary }]}>Campus Enrolment Statistics</Text>
            <Text style={[styles.pill, { backgroundColor: colors.pillActiveBg, color: colors.onAction }]}>
              {data.users.filter((u) => u.role === 'student').length} Enrolled Students
            </Text>
          </View>

          <Text style={[formStyles.label, { marginTop: 4 }]}>Enrolled Students per Course</Text>
          <View style={[styles.line, { flexWrap: 'wrap', gap: 6 }]}>
            {data.courses.map((course) => {
              const count = data.users.filter((u) => u.role === 'student' && u.course_id === course.id).length;
              return (
                <Text key={course.id} style={[styles.pill, { backgroundColor: colors.bgSurface }]}>
                  {course.name} · {count}
                </Text>
              );
            })}
          </View>

          <Text style={[formStyles.label, { marginTop: 4 }]}>Users by Role</Text>
          <View style={[styles.line, { flexWrap: 'wrap', gap: 6 }]}>
            {roles.map((role) => (
              <Text key={role} style={[styles.pill, { backgroundColor: colors.bgSurface }]}>
                {role.replace('_', ' ')} · {data.users.filter((user) => user.role === role).length}
              </Text>
            ))}
          </View>

          {/* Quick Buttons & Shortcuts (Requirement 5: Minimizes scrolling) */}
          <View style={[styles.line, { marginTop: 8, flexWrap: 'wrap', gap: 6 }]}>
            <BouncyPressable
              onPress={() => setSection('role_requests')}
              style={[styles.pill, { backgroundColor: pendingRequestsCount > 0 ? colors.pastelLavender : colors.bgSurface }]}
            >
              <Text style={{ color: colors.inkPrimary, fontWeight: '700', fontSize: 13 }}>
                Role Requests ({pendingRequestsCount})
              </Text>
            </BouncyPressable>
            <BouncyPressable
              onPress={() => setSection('queries_reports')}
              style={[styles.pill, { backgroundColor: totalAdminQueriesAndReports > 0 ? statusColors.expired.background : colors.bgSurface }]}
            >
              <Text style={{ color: totalAdminQueriesAndReports > 0 ? statusColors.expired.text : colors.inkPrimary, fontWeight: '700', fontSize: 13 }}>
                Queries & Reports ({totalAdminQueriesAndReports})
              </Text>
            </BouncyPressable>
            <BouncyPressable
              onPress={() => setSection('users')}
              style={[styles.pill, { backgroundColor: colors.bgSurface }]}
            >
              <Text style={{ color: colors.inkPrimary, fontWeight: '700', fontSize: 13 }}>
                Manage Users ({data.users.length})
              </Text>
            </BouncyPressable>
            <Link href="/timetable" style={[formStyles.link, { alignSelf: 'center', fontSize: 13 }]}>
              Timetable Management →
            </Link>
            <Link href="/publish" style={[formStyles.link, { alignSelf: 'center', fontSize: 13 }]}>
              Publish Notice →
            </Link>
          </View>
        </View>

        {/* Category Navigation Selector (Requirement 3: Dropdown / selection option) */}
        <Options label="Admin Management Category">
          <Option
            label={`Pending Role Requests (${pendingRequestsCount})`}
            selected={section === 'role_requests'}
            onPress={() => setSection('role_requests')}
          />
          <Option
            label={`Queries to Admin (${totalAdminQueriesAndReports})`}
            selected={section === 'queries_reports'}
            onPress={() => setSection('queries_reports')}
          />
          <Option
            label={`Manage Users & Roles (${data.users.length})`}
            selected={section === 'users'}
            onPress={() => setSection('users')}
          />
          <Option
            label="Feed Supervisor"
            selected={section === 'feed_supervisor'}
            onPress={() => setSection('feed_supervisor')}
          />
          <Option
            label="Notices & Conflicts"
            selected={section === 'notices'}
            onPress={() => setSection('notices')}
          />
        </Options>

        {/* Section 1: Pending Role Requests */}
        {section === 'role_requests' ? (
          <View style={{ gap: spacing.xs }}>
            <Text style={formStyles.subheading}>Pending Staff & Faculty Role Requests</Text>
            {!data.requests.length ? (
              <FormMessage message="No pending role requests." />
            ) : null}
            {data.requests.map((request) => (
              <View key={request.id} style={formStyles.panel}>
                <Text style={formStyles.label}>{request.applicant?.full_name ?? 'Applicant details unavailable'}</Text>
                <Text style={formStyles.body}>{request.applicant?.email}</Text>
                <Text style={formStyles.body}>Institutional ID · {request.staff_id}</Text>
                <Text style={formStyles.body}>Designation · {request.designation}</Text>
                <Text style={formStyles.body}>Department · {request.department ?? 'Unavailable'}</Text>
                <Text style={formStyles.body}>Requested role · {grantLabels[request.requested_role]}</Text>
                {request.scope_details ? <Text style={formStyles.body}>Scope · {request.scope_details}</Text> : null}
                <View style={styles.line}>
                  <Submit label="Approve" disabled={busy} onPress={() => void review(request.id, 'approved')} />
                  <Submit label="Reject" disabled={busy} onPress={() => void review(request.id, 'rejected')} />
                </View>
              </View>
            ))}
          </View>
        ) : null}

        {/* Section 2: Queries to Admin & Faculty Reports (Requirement 1) */}
        {section === 'queries_reports' ? (
          <View style={{ gap: spacing.sm }}>
            <Text style={formStyles.subheading}>Queries & Reports to Administrator</Text>
            <Text style={formStyles.body}>
              Process faculty removal requests for students and resolve campus queries directly from this queue.
            </Text>

            <Options label="Filter Queue">
              <Option
                label={`All Items (${totalAdminQueriesAndReports})`}
                selected={queriesReportsFilter === 'all'}
                onPress={() => setQueriesReportsFilter('all')}
              />
              <Option
                label={`Faculty Removal Reports (${pendingReportsCount})`}
                selected={queriesReportsFilter === 'reports'}
                onPress={() => setQueriesReportsFilter('reports')}
              />
              <Option
                label={`User Queries (${openQueriesCount})`}
                selected={queriesReportsFilter === 'queries'}
                onPress={() => setQueriesReportsFilter('queries')}
              />
            </Options>

            {/* Sub-Queue A: Faculty Reports on Students (Requirement 1) */}
            {(queriesReportsFilter === 'all' || queriesReportsFilter === 'reports') ? (
              <View style={{ gap: spacing.xs }}>
                <Text style={formStyles.label}>Faculty Reports on Students</Text>
                {!data.reports?.length ? (
                  <FormMessage message="No faculty reports submitted." />
                ) : null}
                {data.reports?.map((rep) => {
                  const reporter = data.users.find((u) => u.id === rep.reporter_id);
                  const student = data.users.find((u) => u.id === rep.student_id);
                  const subj = data.subjects.find((s) => s.id === rep.subject_id);

                  return (
                    <View key={rep.id} style={formStyles.panel}>
                      <View style={styles.line}>
                        <Text style={[styles.pill, rep.status === 'pending' ? { backgroundColor: statusColors.expired.background, color: statusColors.expired.text } : null]}>
                          {rep.status.toUpperCase()}
                        </Text>
                        {subj ? <Text style={styles.pill}>{subj.code}</Text> : null}
                        <Text style={styles.meta}>{new Date(rep.created_at).toLocaleString()}</Text>
                      </View>

                      <Text style={formStyles.subheading}>Report: {rep.reason}</Text>
                      <Text style={[formStyles.body, { fontWeight: '600' }]}>
                        Reported Student: {student?.full_name ?? 'Unknown'} ({student?.email ?? 'N/A'})
                      </Text>
                      {student?.institutional_id ? (
                        <Text style={styles.meta}>Institutional ID: {student.institutional_id} · Roll #{student.roll_number ?? 'N/A'}</Text>
                      ) : null}
                      <Text style={styles.meta}>Reported by Faculty: {reporter?.full_name ?? 'Faculty'} ({reporter?.email ?? 'N/A'})</Text>
                      {rep.details ? (
                        <Text style={[formStyles.body, { fontStyle: 'italic', marginTop: 4 }]}>
                          Details: &quot;{rep.details}&quot;
                        </Text>
                      ) : null}
                      {rep.action_notes ? (
                        <Text style={[formStyles.body, { color: colors.inkPrimary, fontWeight: '600', marginTop: 4 }]}>
                          Action taken: {rep.action_notes}
                        </Text>
                      ) : null}

                      {/* Requirement 1: Action button for admin to process removal requests */}
                      {rep.status === 'pending' ? (
                        <View style={[styles.line, { marginTop: spacing.xs, flexWrap: 'wrap', gap: spacing.xs }]}>
                          {student ? (
                            <Submit
                              label="Process Removal Request"
                              disabled={busy}
                              onPress={() => void handleProcessReportRemoval(rep, student)}
                            />
                          ) : null}
                          <Submit
                            label="Dismiss Report"
                            disabled={busy}
                            onPress={() => void resolveReport(rep.id, 'dismissed', 'Dismissed by admin')}
                          />
                        </View>
                      ) : null}
                    </View>
                  );
                })}
              </View>
            ) : null}

            {/* Sub-Queue B: Student & Staff Queries */}
            {(queriesReportsFilter === 'all' || queriesReportsFilter === 'queries') ? (
              <View style={{ gap: spacing.xs, marginTop: spacing.sm }}>
                <Text style={formStyles.label}>User Queries to Admin</Text>
                {!data.queries?.length ? (
                  <FormMessage message="No queries submitted to admin." />
                ) : null}
                {data.queries?.map((query) => {
                  const sender = data.users.find((u) => u.id === query.student_id);
                  const isResolved = query.status === 'resolved';

                  return (
                    <View key={query.id} style={formStyles.panel}>
                      <View style={styles.line}>
                        <Text style={[styles.pill, !isResolved ? { backgroundColor: colors.pastelLavender } : { backgroundColor: colors.bgSubtle }]}>
                          {query.status.toUpperCase()}
                        </Text>
                        <Text style={styles.meta}>{new Date(query.created_at).toLocaleString()}</Text>
                      </View>
                      <Text style={formStyles.subheading}>{query.subject}</Text>
                      <Text style={formStyles.body}>{query.description}</Text>
                      <Text style={styles.meta}>From: {sender?.full_name ?? 'User'} ({sender?.email ?? 'N/A'})</Text>

                      {query.staff_response ? (
                        <View style={{ marginTop: 6, backgroundColor: colors.bgSubtle, padding: 8, borderRadius: layout.controlRadius }}>
                          <Text style={[formStyles.label, { fontSize: 13 }]}>Admin Response:</Text>
                          <Text style={formStyles.body}>{query.staff_response}</Text>
                        </View>
                      ) : null}

                      {!isResolved ? (
                        <View style={{ marginTop: 8, gap: 6 }}>
                          <Field
                            label="Response to user"
                            placeholder="Enter resolution details..."
                            value={queryResponses[query.id] ?? ''}
                            onChangeText={(text) => setQueryResponses((prev) => ({ ...prev, [query.id]: text }))}
                          />
                          <Submit
                            label="Resolve Query"
                            disabled={busy}
                            onPress={() => void resolveQuery(query.id)}
                          />
                        </View>
                      ) : null}
                    </View>
                  );
                })}
              </View>
            ) : null}
          </View>
        ) : null}

        {/* Section 3: Manage Users & Roles (Requirement 2) */}
        {section === 'users' ? (
          <View style={{ gap: spacing.sm }}>
            <Text style={formStyles.subheading}>Manage Users & Roles</Text>

            {/* Requirement 2: Role Filters */}
            <Options label="Filter by User Type">
              <Option label="Students" selected={userRoleFilter === 'student'} onPress={() => setUserRoleFilter('student')} />
              <Option label="Faculty" selected={userRoleFilter === 'faculty'} onPress={() => setUserRoleFilter('faculty')} />
              <Option label="Office Staff" selected={userRoleFilter === 'office_staff'} onPress={() => setUserRoleFilter('office_staff')} />
              <Option label="All Users" selected={userRoleFilter === 'all'} onPress={() => setUserRoleFilter('all')} />
            </Options>

            {/* Requirement 2: When selecting 'Students', display courses organized by semester */}
            {userRoleFilter === 'student' ? (
              <View style={{ gap: spacing.xs }}>
                <Options label="Filter by Course">
                  <Option
                    label="All Courses"
                    selected={studentCourseFilter === 'all'}
                    onPress={() => {
                      setStudentCourseFilter('all');
                      setStudentSemesterFilter('all');
                    }}
                  />
                  {data.courses.map((course) => (
                    <Option
                      key={course.id}
                      label={course.name}
                      selected={studentCourseFilter === course.id}
                      onPress={() => {
                        setStudentCourseFilter(course.id);
                        setStudentSemesterFilter('all');
                      }}
                    />
                  ))}
                </Options>

                {studentCourseFilter !== 'all' ? (
                  <Options label="Organize by Semester">
                    <Option
                      label="All Semesters"
                      selected={studentSemesterFilter === 'all'}
                      onPress={() => setStudentSemesterFilter('all')}
                    />
                    {Array.from({ length: selectedCourse?.total_semesters ?? 4 }, (_, i) => i + 1).map((sem) => (
                      <Option
                        key={sem}
                        label={`Semester ${sem}`}
                        selected={studentSemesterFilter === sem}
                        onPress={() => setStudentSemesterFilter(sem)}
                      />
                    ))}
                  </Options>
                ) : null}
              </View>
            ) : null}

            {/* Search Input */}
            <Field
              label="Search Users"
              placeholder="Search by name, institutional ID, roll number, or email"
              value={search}
              onChangeText={setSearch}
            />

            <Text style={styles.meta}>Showing {filteredUsers.length} users</Text>
            {!filteredUsers.length ? <FormMessage message="No matching users found." /> : null}

            {/* Requirement 2: Detailed Profile Display */}
            {filteredUsers.map((user) => {
              const userCourse = data.courses.find((c) => c.id === user.course_id);
              return (
                <View key={user.id} style={formStyles.panel}>
                  <View style={[styles.line, { justifyContent: 'space-between', flexWrap: 'wrap' }]}>
                    <Text style={formStyles.label}>{user.full_name}</Text>
                    <View style={[styles.line, { gap: 4 }]}>
                      {user.institutional_id ? (
                        <Text style={[styles.pill, { backgroundColor: colors.pastelLavender, color: colors.inkPrimary }]}>
                          {user.institutional_id}
                        </Text>
                      ) : null}
                      {user.roll_number ? (
                        <Text style={[styles.pill, { backgroundColor: colors.pastelMint, color: colors.inkPrimary }]}>
                          Roll #{user.roll_number}
                        </Text>
                      ) : null}
                      <Text style={[styles.pill, user.is_verified ? { backgroundColor: colors.bgSubtle } : { backgroundColor: statusColors.expired.background, color: statusColors.expired.text }]}>
                        {user.is_verified ? 'Verified' : 'Pending Verification'}
                      </Text>
                    </View>
                  </View>

                  <Text style={formStyles.body}>{user.email}</Text>

                  {user.role === 'student' ? (
                    <View style={{ marginTop: 6, gap: 4 }}>
                      <Text style={styles.meta}>
                        Academic Info: {userCourse?.name ?? 'Course Not Assigned'}
                        {user.year ? ` · ${yearLabel(user.year)}` : ''}
                        {user.semester ? ` · Semester ${user.semester}` : ''}
                      </Text>
                      <Submit
                        label="Remove Student (Fake / Dropped out)"
                        disabled={busy}
                        onPress={() => void removeStudent(user)}
                      />
                    </View>
                  ) : (
                    <View style={{ marginTop: 6, gap: 4 }}>
                      <RoleManager
                        user={user}
                        busy={busy}
                        save={(role) =>
                          void update(user, {
                            role,
                            is_verified: role === 'student' || role === 'admin' ||
                              (user.role !== 'student' && user.role !== 'admin' && user.is_verified),
                          })
                        }
                      />
                      <Submit
                        label={user.is_verified ? 'Revoke publishing approval' : 'Approve publisher'}
                        onPress={() => void update(user, { is_verified: !user.is_verified })}
                        disabled={busy}
                      />
                    </View>
                  )}
                </View>
              );
            })}
          </View>
        ) : null}

        {/* Section 4: Feed Supervisor */}
        {section === 'feed_supervisor' ? (
          <View style={{ gap: 12 }}>
            <Options label="Supervisor Feed Filter">
              <Option label="All Posts & Uploads" selected={feedFilter === 'all'} onPress={() => setFeedFilter('all')} />
              <Option label="General Announcements" selected={feedFilter === 'general'} onPress={() => setFeedFilter('general')} />
              <Option label="Faculty Uploads & Classrooms" selected={feedFilter === 'faculty'} onPress={() => setFeedFilter('faculty')} />
              <Option label="Office Staff Circulars" selected={feedFilter === 'staff'} onPress={() => setFeedFilter('staff')} />
              <Option label="Filter by Course" selected={feedFilter === 'courses'} onPress={() => setFeedFilter('courses')} />
            </Options>

            {feedFilter === 'courses' ? (
              <Options label="Select Course">
                {data.courses.map((c) => (
                  <Option key={c.id} label={c.name} selected={selectedCourseId === c.id} onPress={() => setSelectedCourseId(c.id)} />
                ))}
              </Options>
            ) : null}

            {/* General Announcements List */}
            {(feedFilter === 'all' || feedFilter === 'general' || feedFilter === 'staff' || (feedFilter === 'courses' && selectedCourseId)) ? (
              <View style={{ gap: 8 }}>
                <Text style={formStyles.subheading}>Campus Announcements & Circulars</Text>
                {data.notices
                  .filter((n) => {
                    if (feedFilter === 'staff') {
                      const pub = data.users.find((u) => u.id === n.publisher_id);
                      return pub?.role === 'office_staff';
                    }
                    if (feedFilter === 'general') {
                      return !n.course_id;
                    }
                    if (feedFilter === 'courses' && selectedCourseId) {
                      return n.course_id === selectedCourseId;
                    }
                    return true;
                  })
                  .map((notice) => {
                    const pub = data.users.find((u) => u.id === notice.publisher_id);
                    return (
                      <View key={notice.id} style={formStyles.panel}>
                        <View style={styles.line}>
                          <Text style={styles.pill}>{notice.status.toUpperCase()}</Text>
                          <Text style={styles.meta}>Publisher: {pub?.full_name ?? 'Staff'} ({pub?.role ?? 'staff'})</Text>
                        </View>
                        <Text style={formStyles.subheading}>{notice.title}</Text>
                        <Text style={formStyles.body}>{notice.body}</Text>
                        <View style={styles.line}>
                          <Link href={{ pathname: '/announcement/editor', params: { id: notice.id } }} style={formStyles.link}>
                            Edit / Correct Announcement
                          </Link>
                          {notice.status !== 'archived' && (
                            <Submit
                              label="Archive"
                              disabled={busy}
                              onPress={() => {
                                setBusy(true);
                                setMessage('');
                                void changeNoticeStatus(notice, 'archived')
                                  .catch((f) => setMessage(errorMessage(f)))
                                  .finally(() => { refresh(); setBusy(false); });
                              }}
                            />
                          )}
                        </View>
                      </View>
                    );
                  })}
              </View>
            ) : null}

            {/* Subject Classroom Posts & Uploads (Faculty) */}
            {(feedFilter === 'all' || feedFilter === 'faculty' || (feedFilter === 'courses' && selectedCourseId)) ? (
              <View style={{ gap: 8 }}>
                <Text style={formStyles.subheading}>Faculty Subject Uploads (Assignments, Syllabus, Exams)</Text>
                {data.subjectPosts
                  .filter((sp) => {
                    if (feedFilter === 'courses' && selectedCourseId) {
                      const subj = data.subjects.find((s) => s.id === sp.subject_id);
                      return subj?.course_id === selectedCourseId;
                    }
                    return true;
                  })
                  .map((sp) => {
                    const subj = data.subjects.find((s) => s.id === sp.subject_id);
                    const author = data.users.find((u) => u.id === sp.author_id);
                    return (
                      <View key={sp.id} style={formStyles.panel}>
                        <View style={styles.line}>
                          <Text style={styles.pill}>{sp.post_type.toUpperCase()}</Text>
                          <Text style={styles.pill}>{subj?.code ?? 'SUBJECT'}</Text>
                          <Text style={styles.meta}>Faculty: {author?.full_name ?? 'Instructor'}</Text>
                        </View>
                        <Text style={formStyles.subheading}>{sp.title}</Text>
                        <Text style={formStyles.body}>{sp.body}</Text>
                        {sp.deadline_at ? (
                          <Text style={styles.meta}>Due: {new Date(sp.deadline_at).toLocaleString()}</Text>
                        ) : null}
                        <View style={styles.line}>
                          <Link href={{ pathname: '/subject/[id]', params: { id: sp.subject_id } }} style={formStyles.link}>
                            Open Classroom Workspace
                          </Link>
                        </View>
                      </View>
                    );
                  })}
              </View>
            ) : null}
          </View>
        ) : null}

        {/* Section 5: Notices & Conflicts */}
        {section === 'notices' ? (
          <>
            <ConflictAlertBanner conflicts={detectConflicts(data.notices, data.subjectPosts, data.subjects, data.courses)} />
            <Field label="Find notices by title or text" value={noticeSearch} onChangeText={setNoticeSearch} />
            {!notices?.length && <FormMessage message="No matching notices." />}
            {notices?.map((notice) => (
              <View key={notice.id} style={{ gap: 8 }}>
                <AnnouncementCard notice={notice} />
                <View style={styles.line}>
                  <Link href={{ pathname: '/announcement/editor', params: { id: notice.id } }} style={formStyles.link}>Edit notice</Link>
                  {notice.status !== 'archived' && (['expired', 'archived'] as const).filter((status) => notice.status !== status)
                    .map((status) => (
                      <Submit
                        key={status}
                        label={status === 'expired' ? 'Mark Expired' : 'Archive'}
                        disabled={busy}
                        onPress={() => {
                          setBusy(true); setMessage('');
                          void changeNoticeStatus(notice, status).catch((failure) => setMessage(errorMessage(failure)))
                            .finally(() => { refresh(); setBusy(false); });
                        }}
                      />
                    ))}
                </View>
              </View>
            ))}
          </>
        ) : null}
      </>}
    </CampusScreen>
  );
}

function RoleManager({ user, busy, save }: {
  user: Pick<Profile, 'role'>; busy: boolean; save: (role: UserRole) => void;
}) {
  const [selected, setSelected] = useState<UserRole | null>(null);
  return <>
    <Options label="Role">
      {roles.filter((role) => role === user.role || role === 'student' || role === 'admin').map((role) => (
        <Option
          key={role}
          label={role.replace('_', ' ')}
          selected={role === (selected ?? user.role)}
          onPress={() => { if (!busy) setSelected(role); }}
        />
      ))}
    </Options>
    {selected && selected !== user.role && (
      <Submit
        label="Apply role change"
        disabled={busy}
        onPress={() => {
          save(selected);
          setSelected(null);
        }}
      />
    )}
  </>;
}
