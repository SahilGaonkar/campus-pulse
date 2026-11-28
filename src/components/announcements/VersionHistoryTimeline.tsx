import { Text, View } from 'react-native';
import type { Version } from '../../lib/database.types';
import { formStyles } from '../ui/Form';
import { styles } from './AnnouncementCard';

export function VersionHistoryTimeline({ versions, names, labels }: {
  versions: Version[]; names: Map<string, string>; labels: Map<string, string>;
}) {
  const value = (entry: unknown) => entry == null ? '—' : labels.get(String(entry)) ?? String(entry);
  return (
    <View style={formStyles.panel}>
      <Text style={formStyles.subheading}>Version history</Text>
      {versions.map((version) => (
        <View key={version.id} style={{ gap: 6 }}>
          <Text style={formStyles.label}>v{version.version_number} · {names.get(version.changed_by ?? '') ?? 'Campus system'}</Text>
          <Text style={styles.meta}>{new Date(version.created_at).toLocaleString()}</Text>
          {Object.entries(version.diff_json).map(([field, diff]) => (
            <View key={field}>
              <Text style={formStyles.label}>{field === 'location' ? 'Room' : field.replace(/_id$/, '').replace(/_/g, ' ')}</Text>
              <Text style={formStyles.body}>{value(diff.old)} → {value(diff.new)}</Text>
            </View>
          ))}
          {!Object.keys(version.diff_json).length && <Text style={formStyles.body}>{version.change_summary}</Text>}
        </View>
      ))}
    </View>
  );
}
