import { Link } from 'expo-router';
import { useCallback, useState } from 'react';
import { Text, View } from 'react-native';
import { AnnouncementCard, styles } from '../../components/announcements/AnnouncementCard';
import { SkeletonCards } from '../../components/ui/Skeleton';
import { CampusScreen } from '../../components/ui/CampusScreen';
import { FormMessage, Submit, formStyles } from '../../components/ui/Form';
import { canEditNotice, changeNoticeStatus, errorMessage, noticeList, noticeLive, useCampusData } from '../../lib/campus';
import { canPublish, useAuth } from '../../providers/AuthProvider';
import { colors } from '../../theme/tokens';

export default function Publish() {
  const { profile } = useAuth();
  const allowed = canPublish(profile);
  const load = useCallback((signal: AbortSignal) => allowed ? noticeList(signal) : Promise.resolve([]), [allowed]);
  const { data, loading, error, refresh } = useCampusData(load, noticeLive);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');

  return (
    <CampusScreen title="Publishing">
      {!allowed ? <FormMessage message="Pending Admin Verification" /> : <>
        <FormMessage message="General campus & department-wide announcements. For subject-specific updates and assignments, publish inside your Subject Classroom." />
        <View style={{ flexDirection: 'row', gap: 16, alignItems: 'center', flexWrap: 'wrap' }}>
          <Link href="/announcement/editor" style={formStyles.link}>Create general announcement</Link>
          <Link href="/timetable/index" style={[formStyles.link, { color: colors.brandPrimary }]}>Manage Course Timetables →</Link>
        </View>
        {loading && <SkeletonCards />}
        {(message || error) && <FormMessage error message={message || error} />}
        {!loading && !error && !data?.some((notice) => canEditNotice(profile, notice)) &&
          <FormMessage message="No published notices to manage." />}
        {data?.filter((notice) => canEditNotice(profile, notice)).map((notice) => (
          <View key={notice.id} style={{ gap: 8 }}>
            <AnnouncementCard notice={notice} />
            <View style={styles.line}>
              <Text style={styles.meta}>{notice.view_count} views</Text>
              <Link href={{ pathname: '/announcement/editor', params: { id: notice.id } }} style={formStyles.link}>Edit</Link>
              {notice.status !== 'archived' && (['expired', 'archived'] as const).filter((status) => notice.status !== status).map((status) =>
                <Submit key={status} label={status === 'expired' ? 'Mark Expired' : 'Archive'} disabled={busy}
                  onPress={() => {
                    setBusy(true);
                    setMessage('');
                    void changeNoticeStatus(notice, status).catch((failure) => setMessage(errorMessage(failure)))
                      .finally(() => { refresh(); setBusy(false); });
                  }} />)}
            </View>
          </View>
        ))}
      </>}
    </CampusScreen>
  );
}
