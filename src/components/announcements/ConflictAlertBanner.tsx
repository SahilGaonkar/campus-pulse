import { Link } from 'expo-router';
import { Text, View } from 'react-native';
import { authorityLabels, type detectConflicts } from '../../lib/conflictDetector';
import { formStyles } from '../ui/Form';
import { styles } from './AnnouncementCard';

export function ConflictAlertBanner({ conflicts }: { conflicts: ReturnType<typeof detectConflicts> }) {
  if (!conflicts.length) return null;
  return (
    <View accessibilityLiveRegion="polite" style={formStyles.panel}>
      <Text style={formStyles.subheading}>Conflicting notices</Text>
      {conflicts.map(({ key, notices }) => (
        <View key={key}>
          <Text style={styles.meta}>{key}</Text>
          {notices.map((notice, index) => (
            <View key={notice.id}>
              <Link href={{ pathname: '/announcement/[id]', params: { id: notice.id } }} style={formStyles.link}>{notice.title}</Link>
              <Text style={styles.meta}>{index === 0 ? 'Highest authority · ' : ''}
                {authorityLabels[notice.authority_level - 1]} [{notice.authority_level}] · {notice.event_date ?? 'Date unspecified'} · {notice.location ?? 'Room unspecified'}</Text>
            </View>
          ))}
        </View>
      ))}
    </View>
  );
}
