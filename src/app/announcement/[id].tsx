import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useLocalSearchParams } from 'expo-router';
import { StyleSheet, Text, View } from 'react-native';
import { AnnouncementCard, styles } from '../../components/announcements/AnnouncementCard';
import { AttachmentList } from '../../components/announcements/AttachmentList';
import { VersionHistoryTimeline } from '../../components/announcements/VersionHistoryTimeline';
import { CountdownTimer } from '../../components/ui/CountdownTimer';
import { DetailSkeleton } from '../../components/ui/Skeleton';
import { CampusScreen } from '../../components/ui/CampusScreen';
import { FormMessage, formStyles } from '../../components/ui/Form';
import { allRows, canEditNotice, catalog, directory, errorMessage, noticeLive, rows, useCampusData, yearLabel } from '../../lib/campus';
import { authorityLabels } from '../../lib/conflictDetector';
import { supabase } from '../../lib/supabase';
import { useAuth } from '../../providers/AuthProvider';
import { layout, spacing, statusColors, typography } from '../../theme/tokens';

export default function AnnouncementDetail({ noticeId }: { noticeId?: string } = {}) {
  const params = useLocalSearchParams<{ id: string }>();
  const id = noticeId ?? params.id;
  const { profile } = useAuth();
  const seen = useRef<string | undefined>(undefined);
  const [viewError, setViewError] = useState('');

  useEffect(() => {
    if (!id || seen.current === id) return;
    seen.current = id;
    setViewError('');
    void supabase.rpc('increment_view', { p_announcement_id: id }).then(({ error }) => {
      if (error) setViewError('View could not be recorded. ' + error.message);
    }, (error) => setViewError(errorMessage(error)));
  }, [id]);

  const load = useCallback(async (signal: AbortSignal) => {
    const [notice, attachments, versions, reference, people] = await Promise.all([
      supabase.from('announcements').select('*').eq('id', id).abortSignal(signal).single(),
      allRows((from, to) => supabase.from('announcement_attachments').select('*').eq('announcement_id', id)
        .order('created_at').order('id').range(from, to).abortSignal(signal)),
      allRows((from, to) => supabase.from('announcement_versions').select('*').eq('announcement_id', id)
        .order('version_number', { ascending: false }).range(from, to).abortSignal(signal)),
      catalog(signal), directory(signal),
    ]);
    return { notice: rows(notice), attachments, versions, people, ...reference };
  }, [id]);
  const { data, loading, error } = useCampusData(load, noticeLive);
  const notice = data?.notice;
  const labels = new Map([...data?.categories ?? [], ...data?.courses ?? [], ...data?.departments ?? []].map(({ id, name }) => [id, name]));
  const publisher = data?.people.find((person) => person.id === notice?.publisher_id);
  const deadlinePassed = Boolean(notice?.deadline_at && Date.now() > new Date(notice.deadline_at).getTime());

  const categoryName = labels.get(notice?.category_id ?? '');
  const isFaculty = profile?.role === 'faculty';
  const isStudentNotice = categoryName === 'Fees' || categoryName === 'Forms';

  const detail = (
    <>
      {loading && <DetailSkeleton />}
      {(error || viewError) && <FormMessage error message={error || viewError} />}
      {notice && data && <>
        {isFaculty && isStudentNotice && (
          <FormMessage message="Information only: This circular / fee deadline applies strictly to students. You have no pending submissions or fee actions." />
        )}
        <AnnouncementCard notice={notice} category={categoryName}
          publisher={publisher?.full_name}
          updatedBy={notice.updated_by ? data.people.find((p) => p.id === notice.updated_by)?.full_name : undefined}
          attachments={data.attachments.length} staticTitle />
        {notice.deadline_at ? (
          <CountdownTimer
            deadlineAt={notice.deadline_at}
            label={categoryName ? `${categoryName} Deadline Countdown` : 'Deadline Countdown'}
          />
        ) : null}
        {deadlinePassed && !isFaculty ? (
          <View style={detailStyles.closedBanner}>
            <Text style={detailStyles.closedText}>Deadline passed — submissions/uploads are closed</Text>
          </View>
        ) : null}
        <View style={formStyles.panel}>
          <Text style={formStyles.body}>{notice.body}</Text>
          <View style={styles.line}>
            {Object.entries({
              Department: labels.get(notice.department_id ?? '') ?? 'All departments',
              Course: labels.get(notice.course_id ?? '') ?? 'All courses',
              Year: notice.year ? yearLabel(notice.year) : 'All years',
              Semester: notice.semester ?? 'All semesters',
              'Event date': notice.event_date, 'Event time': notice.event_time, Room: notice.location,
              Deadline: notice.deadline_at && new Date(notice.deadline_at).toLocaleString(),
              Published: new Date(notice.created_at).toLocaleString(), Updated: new Date(notice.updated_at).toLocaleString(),
              Expires: notice.expires_at && new Date(notice.expires_at).toLocaleString(),
              Version: notice.version_number, Views: notice.view_count,
            }).map(([label, value]) => <View key={label} style={{ minWidth: 140, flexGrow: 1 }}>
              <Text style={formStyles.label}>{label}</Text><Text style={styles.meta}>{value ?? '—'}</Text>
            </View>)}
          </View>
        </View>
        <View style={formStyles.panel}>
          <Text style={formStyles.subheading}>Publisher verification</Text>
          <Text style={formStyles.label}>{publisher?.full_name ?? 'Campus publisher'}</Text>
          <Text style={formStyles.body}>{publisher?.designation ?? authorityLabels[notice.authority_level - 1]}</Text>
          <Text style={styles.meta}>Authority level {notice.authority_level} · {authorityLabels[notice.authority_level - 1]}</Text>
        </View>
        {canEditNotice(profile, notice) && <Link href={{ pathname: '/announcement/editor', params: { id } }}
          style={formStyles.link}>Edit Announcement / Extend Deadline</Link>}
        <AttachmentList attachments={data.attachments} />
        <VersionHistoryTimeline versions={data.versions} labels={labels}
          names={new Map(data.people.map(({ id, full_name }) => [id, full_name]))} />
      </>}
    </>
  );

  return noticeId ? detail : (
    <CampusScreen includeBottom title="Announcement" backHref="/(tabs)">{detail}</CampusScreen>
  );
}

const detailStyles = StyleSheet.create({
  closedBanner: {
    backgroundColor: statusColors.expired.background,
    borderRadius: layout.controlRadius,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
  },
  closedText: { color: statusColors.expired.text, fontFamily: typography.heading, fontSize: 13 },
});
