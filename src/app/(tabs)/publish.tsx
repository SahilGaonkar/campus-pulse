import { Link, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { CalendarDays, DoorOpen, Megaphone, Plus } from 'lucide-react-native';
import { AnnouncementCard, styles as annStyles } from '../../components/announcements/AnnouncementCard';
import { SkeletonCards } from '../../components/ui/Skeleton';
import { CampusScreen } from '../../components/ui/CampusScreen';
import { FormMessage, Submit, formStyles } from '../../components/ui/Form';
import { canEditNotice, changeNoticeStatus, errorMessage, noticeList, noticeLive, useCampusData } from '../../lib/campus';
import { canPublish, useAuth } from '../../providers/AuthProvider';
import { colors, shadows } from '../../theme/tokens';

export default function Publish() {
  const router = useRouter();
  const { profile } = useAuth();
  const allowed = canPublish(profile);
  const load = useCallback((signal: AbortSignal) => allowed ? noticeList(signal) : Promise.resolve([]), [allowed]);
  const { data, loading, error, refresh } = useCampusData(load, noticeLive);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');

  return (
    <CampusScreen title="Creation Hub">
      {!allowed ? (
        <FormMessage message="Pending Admin Verification" />
      ) : (
        <>
          {/* 3 Prominent Creation Cards with Big Icons */}
          <View style={actionStyles.grid}>
            {/* 1. Create General Announcement */}
            <TouchableOpacity
              style={actionStyles.card}
              onPress={() => router.push('/announcement/editor')}
              activeOpacity={0.8}
            >
              <View style={[actionStyles.iconCircle, { backgroundColor: '#EFF6FF' }]}>
                <Megaphone size={32} color="#2563EB" />
              </View>
              <Text style={actionStyles.cardTitle}>Create Announcement</Text>
              <Text style={actionStyles.cardDescription}>
                Publish campus-wide or departmental notices to students and faculty
              </Text>
              <View style={actionStyles.cardAction}>
                <Text style={actionStyles.cardActionText}>New Announcement →</Text>
              </View>
            </TouchableOpacity>

            {/* 2. Manage Course Timetable */}
            <TouchableOpacity
              style={actionStyles.card}
              onPress={() => router.push('/timetable/index' as any)}
              activeOpacity={0.8}
            >
              <View style={[actionStyles.iconCircle, { backgroundColor: '#F0FDF4' }]}>
                <CalendarDays size={32} color="#16A34A" />
              </View>
              <Text style={actionStyles.cardTitle}>Manage Timetable</Text>
              <Text style={actionStyles.cardDescription}>
                Assign course lecture slots, lunch breaks, classrooms, and faculty
              </Text>
              <View style={actionStyles.cardAction}>
                <Text style={[actionStyles.cardActionText, { color: '#16A34A' }]}>
                  Open Timetable →
                </Text>
              </View>
            </TouchableOpacity>

            {/* 3. Manage Classrooms */}
            <TouchableOpacity
              style={actionStyles.card}
              onPress={() => router.push('/classrooms/index' as any)}
              activeOpacity={0.8}
            >
              <View style={[actionStyles.iconCircle, { backgroundColor: '#FAF5FF' }]}>
                <DoorOpen size={32} color="#9333EA" />
              </View>
              <Text style={actionStyles.cardTitle}>Manage Classrooms</Text>
              <Text style={actionStyles.cardDescription}>
                Register physical rooms & labs, capacity, and generate unique room codes
              </Text>
              <View style={actionStyles.cardAction}>
                <Text style={[actionStyles.cardActionText, { color: '#9333EA' }]}>
                  Manage Rooms →
                </Text>
              </View>
            </TouchableOpacity>
          </View>

          {/* Section Divider */}
          <View style={actionStyles.sectionDivider}>
            <Text style={actionStyles.sectionTitle}>Your Published Notices</Text>
            <Text style={actionStyles.sectionSubtitle}>
              Manage and edit previously published announcements
            </Text>
          </View>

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

const actionStyles = StyleSheet.create({
  grid: {
    gap: 14,
    marginBottom: 24,
  },
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    padding: 18,
    borderWidth: 1,
    borderColor: '#E5E7EB',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 4,
    elevation: 2,
  },
  iconCircle: {
    width: 58,
    height: 58,
    borderRadius: 29,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 12,
  },
  cardTitle: {
    fontSize: 17,
    fontWeight: '700',
    color: '#111827',
    marginBottom: 4,
  },
  cardDescription: {
    fontSize: 13,
    color: '#6B7280',
    lineHeight: 18,
    marginBottom: 12,
  },
  cardAction: {
    borderTopWidth: 1,
    borderTopColor: '#F3F4F6',
    paddingTop: 10,
  },
  cardActionText: {
    fontSize: 13,
    fontWeight: '600',
    color: '#2563EB',
  },
  sectionDivider: {
    marginBottom: 14,
    marginTop: 6,
  },
  sectionTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: '#1F2937',
  },
  sectionSubtitle: {
    fontSize: 12,
    color: '#6B7280',
    marginTop: 2,
  },
});
