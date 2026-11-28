import { Link } from 'expo-router';
import { Text, View } from 'react-native';
import { authorityLabels, type BatchConflictGroup } from '../../lib/conflictDetector';
import { formStyles } from '../ui/Form';
import { styles } from './AnnouncementCard';

export function ConflictAlertBanner({
  conflicts,
  title = 'Schedule conflicts detected',
}: {
  conflicts: BatchConflictGroup[];
  title?: string;
}) {
  if (!conflicts.length) return null;
  return (
    <View accessibilityLiveRegion="polite" style={formStyles.panel}>
      <Text style={formStyles.subheading}>{title}</Text>
      {conflicts.map(({ key, label, notices }) => (
        <View key={key} style={{ gap: 4 }}>
          <Text style={styles.meta}>{label}</Text>
          {notices.map((notice, index) => (
            <View key={notice.id}>
              {notice.source === 'subject_post' && notice.subject_id ? (
                <Link href={{ pathname: '/subject/[id]', params: { id: notice.subject_id } }} style={formStyles.link}>
                  {notice.title}
                </Link>
              ) : (
                <Link href={{ pathname: '/announcement/[id]', params: { id: notice.id } }} style={formStyles.link}>
                  {notice.title}
                </Link>
              )}
              <Text style={styles.meta}>
                {index === 0 ? 'Highest authority · ' : ''}
                {authorityLabels[notice.authority_level - 1]} [{notice.authority_level}] ·{' '}
                {notice.event_date ?? 'Date unspecified'}
                {notice.event_time ? ' · ' + notice.event_time : ''} ·{' '}
                {notice.location ?? 'Room unspecified'}
              </Text>
            </View>
          ))}
        </View>
      ))}
    </View>
  );
}
