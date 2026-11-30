import { Link, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { Text, View } from 'react-native';
import { CalendarDays, DoorOpen, Megaphone } from 'lucide-react-native';
import { AnnouncementCard, styles as annStyles } from '../../components/announcements/AnnouncementCard';
import { SkeletonCards } from '../../components/ui/Skeleton';
import { CampusScreen } from '../../components/ui/CampusScreen';
import { ListItem } from '../../components/ui/Content';
import { FormMessage, Submit, formStyles } from '../../components/ui/Form';
import { canEditNotice, changeNoticeStatus, errorMessage, noticeList, noticeLive, useCampusData } from '../../lib/campus';
import { canPublish, useAuth } from '../../providers/AuthProvider';
import { colors } from '../../theme/tokens';

export default function Publish() {
  const router = useRouter();
  const { profile } = useAuth();
  const allowed = canPublish(profile);
  const canManageClassrooms = profile?.role === 'admin' || profile?.role === 'office_staff' || profile?.role === 'dept_coordinator';
  const load = useCallback((signal: AbortSignal) => allowed ? noticeList(signal) : Promise.resolve([]), [allowed]);
  const { data, loading, error, refresh } = useCampusData(load, noticeLive);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');

  return (
    <CampusScreen title="Create">
      {!allowed ? (
        <FormMessage message="Pending Admin Verification" />
      ) : (
        <>
          <View>
            <ListItem title="New announcement" subtitle="Publish a campus or department notice."
              appearance="light" leading={<Megaphone size={20} color={colors.action} aria-hidden />}
              onPress={() => router.push('/announcement/editor')} />
            <ListItem title="Manage timetables" subtitle="Schedule lectures, breaks, rooms and instructors."
              appearance="light" leading={<CalendarDays size={20} color={colors.action} aria-hidden />}
              onPress={() => router.push('/timetable')} />
            {canManageClassrooms ? <ListItem title="Manage rooms" subtitle="Register classrooms and labs."
              appearance="light" leading={<DoorOpen size={20} color={colors.action} aria-hidden />}
              onPress={() => router.push('/classrooms')} /> : null}
          </View>

          <Text accessibilityRole="header" style={formStyles.subheading}>Published notices</Text>

          {loading && <SkeletonCards />}
          {(message || error) && <FormMessage error message={message || error} />}
          {!loading && !error && !data?.some((notice) => canEditNotice(profile, notice)) && (
            <FormMessage message="No published notices to manage." />
          )}
          {data
            ?.filter((notice) => canEditNotice(profile, notice))
            .map((notice) => (
              <View key={notice.id} style={{ gap: 8, marginBottom: 12 }}>
                <AnnouncementCard notice={notice} />
                <View style={annStyles.line}>
                  <Text style={annStyles.meta}>{notice.view_count} views</Text>
                  <Link
                    href={{ pathname: '/announcement/editor', params: { id: notice.id } }}
                    style={formStyles.link}
                  >
                    Edit
                  </Link>
                  {notice.status !== 'archived' &&
                    (['expired', 'archived'] as const)
                      .filter((status) => notice.status !== status)
                      .map((status) => (
                        <Submit
                          key={status}
                          label={status === 'expired' ? 'Mark Expired' : 'Archive'}
                          disabled={busy}
                          onPress={() => {
                            setBusy(true);
                            setMessage('');
                            void changeNoticeStatus(notice, status)
                              .catch((failure) => setMessage(errorMessage(failure)))
                              .finally(() => {
                                refresh();
                                setBusy(false);
                              });
                          }}
                        />
                      ))}
                </View>
              </View>
            ))}
        </>
      )}
    </CampusScreen>
  );
}
