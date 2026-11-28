import { Link } from 'expo-router';
import { useCallback, useState } from 'react';
import { Text, View } from 'react-native';
import { AnnouncementCard, styles } from '../../components/announcements/AnnouncementCard';
import { ConflictAlertBanner } from '../../components/announcements/ConflictAlertBanner';
import { SkeletonCards } from '../../components/ui/Skeleton';
import { CampusScreen } from '../../components/ui/CampusScreen';
import { Field, FormMessage, Options, Option, Submit, formStyles } from '../../components/ui/Form';
import { allRows, catalog, changeNoticeStatus, errorMessage, noticeList, rows, subjectList, subjectPostsList, useCampusData } from '../../lib/campus';
import { detectConflicts } from '../../lib/conflictDetector';
import type { Profile, UserRole } from '../../lib/database.types';
import { supabase } from '../../lib/supabase';
import { useAuth } from '../../providers/AuthProvider';

const roles: UserRole[] = ['student', 'faculty', 'dept_coordinator', 'office_staff', 'admin'];
const grantLabels: Record<string, string> = {
  faculty: 'Faculty', dept_coordinator: 'Department Coordinator', office_staff: 'Office Staff', admin: 'Administrator',
};
const statuses = ['current', 'updated', 'expired', 'archived'] as const;
const live = ['profiles', 'announcements', 'student_queries', 'role_requests', 'subject_posts'] as const;

export default function Admin() {
  const { profile } = useAuth();
  const admin = profile?.role === 'admin';
  const [search, setSearch] = useState('');
  const [noticeSearch, setNoticeSearch] = useState('');
  const [section, setSection] = useState<'users' | 'notices' | 'feed_supervisor'>('feed_supervisor');
  const [feedFilter, setFeedFilter] = useState<'all' | 'general' | 'faculty' | 'staff' | 'courses'>('all');
  const [selectedCourseId, setSelectedCourseId] = useState<string>('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const load = useCallback(async (signal: AbortSignal) => {
    if (!admin) return null;
    const [users, notices, subjectPosts, subjects, reference, open, requests, departments] = await Promise.all([
      allRows((from, to) => supabase.from('profiles').select('id, full_name, email, role, is_verified')
        .order('full_name').order('id').range(from, to).abortSignal(signal)),
      noticeList(signal),
      subjectPostsList(signal),
      subjectList(signal),
      catalog(signal),
      supabase.from('student_queries').select('id', { count: 'exact', head: true })
        .neq('status', 'resolved').abortSignal(signal),
      allRows((from, to) => supabase.from('role_requests').select('*').eq('status', 'pending')
        .order('created_at').order('id').range(from, to).abortSignal(signal)),
      supabase.from('departments').select('id, name').abortSignal(signal),
    ]);
    if (open.error) throw open.error;
    const applicants = new Map(users.map((user) => [user.id, user]));
    const departmentNames = new Map(rows(departments).map(({ id, name }) => [id, name]));
    return {
      users, notices, subjectPosts, subjects, courses: reference.courses, open: open.count ?? 0,
      requests: requests.map((request) => ({
        ...request, applicant: applicants.get(request.user_id), department: departmentNames.get(request.department_id),
      })),
    };
  }, [admin]);
  const { data, loading, error, refresh } = useCampusData(load, live);

  async function update(profile: Pick<Profile, 'id' | 'role' | 'is_verified'>, change: Partial<Pick<Profile, 'role' | 'is_verified'>>) {
    if (busy || !admin) return;
    setBusy(true);
    setMessage('');
    try {
      const result = await supabase.from('profiles').update(change).eq('id', profile.id)
        .eq('role', profile.role).eq('is_verified', profile.is_verified).select('id').maybeSingle();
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

  if (!admin) return <CampusScreen title="Admin"><FormMessage message="Administrator access required." /></CampusScreen>;
  const users = data?.users.filter(({ full_name, email }) => (full_name + ' ' + email).toLowerCase().includes(search.trim().toLowerCase()));
  const notices = data?.notices.filter(({ title, body }) => (title + ' ' + body).toLowerCase().includes(noticeSearch.trim().toLowerCase()));

  return (
    <CampusScreen title="System admin">
      <Link href="/publish" style={formStyles.link}>Manage publishing</Link>
      {loading && <SkeletonCards />}
      {(message || error) && <FormMessage error message={message || error} />}
      {data && <>
        <Text style={formStyles.subheading}>Pending Role Requests</Text>
        {!data.requests.length && <FormMessage message="No pending role requests." />}
        {data.requests.map((request) => <View key={request.id} style={formStyles.panel}>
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
        </View>)}
        <View style={formStyles.panel}>
          <Text style={formStyles.subheading}>Campus statistics</Text>
          <Text style={formStyles.label}>Users by role</Text>
          <View style={styles.line}>{roles.map((role) => <Text key={role} style={styles.pill}>
            {role.replace('_', ' ')} · {data.users.filter((user) => user.role === role).length}
          </Text>)}</View>
          <Text style={formStyles.label}>Notices by status</Text>
          <View style={styles.line}>{statuses.map((status) => <Text key={status} style={styles.pill}>
            {status} · {data.notices.filter((notice) => notice.status === status).length}
          </Text>)}</View>
          <Text style={styles.meta}>{data.open} open queries</Text>
        </View>
        <Options label="Manage">
          <Option label="Feed Supervisor" selected={section === 'feed_supervisor'} onPress={() => setSection('feed_supervisor')} />
          <Option label="Users & roles" selected={section === 'users'} onPress={() => setSection('users')} />
          <Option label="Notices & conflicts" selected={section === 'notices'} onPress={() => setSection('notices')} />
        </Options>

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
        {section === 'users' ? <>
          <Field label="Find a user" value={search} onChangeText={setSearch} />
          {!users?.length && <FormMessage message="No matching users." />}
          {users?.map((user) => <View key={user.id} style={formStyles.panel}>
            <Text style={formStyles.label}>{user.full_name}</Text>
            <Text style={formStyles.body}>{user.email} · {user.is_verified ? 'Verified' : 'Pending verification'}</Text>
            <RoleManager user={user} busy={busy} save={(role) =>
              void update(user, {
                role,
                is_verified: role === 'student' || role === 'admin' ||
                  (user.role !== 'student' && user.role !== 'admin' && user.is_verified),
              })} />
            {user.role !== 'student' &&
              <Submit label={user.is_verified ? 'Revoke publishing approval' : 'Approve publisher'}
                onPress={() => void update(user, { is_verified: !user.is_verified })} disabled={busy} />}
          </View>)}
        </> : <>
          <ConflictAlertBanner conflicts={detectConflicts(data.notices, data.subjectPosts, data.subjects, data.courses)} />
          <Field label="Find notices by title or text" value={noticeSearch} onChangeText={setNoticeSearch} />
          {!notices?.length && <FormMessage message="No matching notices." />}
          {notices?.map((notice) => <View key={notice.id} style={{ gap: 8 }}>
            <AnnouncementCard notice={notice} />
            <View style={styles.line}>
              <Link href={{ pathname: '/announcement/editor', params: { id: notice.id } }} style={formStyles.link}>Edit notice</Link>
              {notice.status !== 'archived' && (['expired', 'archived'] as const).filter((status) => notice.status !== status)
                .map((status) => <Submit key={status} label={status === 'expired' ? 'Mark Expired' : 'Archive'} disabled={busy}
                  onPress={() => {
                    setBusy(true); setMessage('');
                    void changeNoticeStatus(notice, status).catch((failure) => setMessage(errorMessage(failure)))
                      .finally(() => { refresh(); setBusy(false); });
                  }} />)}
            </View>
          </View>)}
        </>}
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
      {roles.filter((role) => role === user.role || role === 'student' || role === 'admin').map((role) => <Option key={role} label={role.replace('_', ' ')}
        selected={role === (selected ?? user.role)} onPress={() => { if (!busy) setSelected(role); }} />)}
    </Options>
    {selected && selected !== user.role && <Submit label="Apply role change" disabled={busy} onPress={() => {
      save(selected);
      setSelected(null);
    }} />}
  </>;
}
