import { Link } from 'expo-router';
import { Award, Bell, Bookmark, CalendarDays, CalendarOff, ClipboardCheck, FileText, Megaphone, NotebookPen, Receipt, type LucideIcon } from 'lucide-react-native';
import { Pressable, StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import type { Announcement } from '../../lib/database.types';
import { authorityLabels } from '../../lib/conflictDetector';
import { useAuth } from '../../providers/AuthProvider';
import { colors, layout, spacing, statusColors, typography } from '../../theme/tokens';
import { CountdownTimer } from '../ui/CountdownTimer';
import { formStyles } from '../ui/Form';

const categoryIcons = new Map<string, LucideIcon>([
  ['Exams', ClipboardCheck],
  ['Timetable', CalendarDays],
  ['Assignments', NotebookPen],
  ['Fees', Receipt],
  ['Forms', FileText],
  ['Events', Megaphone],
  ['Holidays', CalendarOff],
  ['Results', Award],
]);

export function AnnouncementCard({ notice, category, publisher, updatedBy, attachments, saved, busy, onSave, onOpen, selected, staticTitle = false, featured = false, style }: {
  notice: Announcement; category?: string; publisher?: string; updatedBy?: string; attachments?: number;
  saved?: boolean; busy?: boolean; onSave?: () => void; featured?: boolean;
  onOpen?: () => void; selected?: boolean; staticTitle?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  const { profile } = useAuth();
  const isStaffOrAdmin = Boolean(profile && profile.role !== 'student');
  const CategoryIcon = categoryIcons.get(category ?? '') ?? Bell;
  const status = statusColors[notice.status];
  const titleStyle = [formStyles.subheading, featured && styles.featuredTitle];
  const eventMetadata = [
    notice.event_date && notice.event_end_date && notice.event_end_date !== notice.event_date
      ? `${notice.event_date} to ${notice.event_end_date}`
      : notice.event_date,
    notice.event_time,
    notice.location,
  ].filter(Boolean);

  const isStudentNotice = category === 'Fees' || category === 'Forms';
  const isFaculty = profile?.role === 'faculty';
  const showDeadline = Boolean(notice.deadline_at);

  return (
    <View style={[formStyles.panel, style, featured && styles.featured, selected && styles.selected]}>
      <View style={styles.cardHeader}>
        {!featured && (
          <View style={styles.categoryBadge}>
            <CategoryIcon size={20} color={colors.inkPrimary} strokeWidth={layout.iconStrokeWidth} />
          </View>
        )}
        <View style={styles.cardContent}>
          <View style={[styles.line, { justifyContent: 'space-between' }]}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
              <Text style={[styles.pill, {
                backgroundColor: featured ? colors.bgSurface : status.background,
                color: status.text,
              }]}>{notice.status.toUpperCase()}</Text>
              {category && <Text style={styles.meta}>{category}</Text>}
            </View>
            {showDeadline ? (
              <CountdownTimer
                deadlineAt={notice.deadline_at}
                compact
              />
            ) : null}
          </View>
          {staticTitle ? <Text style={titleStyle}>{notice.title}</Text> : onOpen ? (
            <Pressable accessibilityRole="button" accessibilityState={{ selected }} onPress={onOpen}>
              <Text style={titleStyle}>{notice.title}</Text>
            </Pressable>
          ) : (
            <Link href={{ pathname: '/announcement/[id]', params: { id: notice.id } }} style={titleStyle}>
              {notice.title}
            </Link>
          )}
          {(eventMetadata.length > 0 || showDeadline) && (
            <View style={styles.line}>
              {eventMetadata.map((value, index) => <Text key={index} style={styles.pill}>{value}</Text>)}
              {showDeadline && (
                isFaculty && isStudentNotice ? (
                  <Text style={[styles.pill, { backgroundColor: colors.pastelPeriwinkle }]}>
                    Student Due Date: {new Date(notice.deadline_at!).toLocaleString()} (For Information)
                  </Text>
                ) : (
                  <Text style={styles.pill}>Due {new Date(notice.deadline_at!).toLocaleString()}</Text>
                )
              )}
            </View>
          )}
          {notice.status === 'updated' && notice.last_change_summary && (
            <View style={{ gap: 2 }}>
              <Text style={styles.meta}>{notice.last_change_summary.split('; ')[0]}</Text>
              {isStaffOrAdmin && updatedBy ? (
                <Text style={[styles.meta, { color: colors.inkPrimary, fontWeight: '600' }]}>
                  Edited by: {updatedBy}
                </Text>
              ) : null}
            </View>
          )}
          <View style={styles.line}>
            <Text style={styles.meta}>{[publisher, authorityLabels[notice.authority_level - 1]].filter(Boolean).join(' · ')}</Text>
            {attachments !== undefined && <Text style={styles.meta}>{attachments} {attachments === 1 ? 'attachment' : 'attachments'}</Text>}
          </View>
        </View>
      </View>
      {onSave && <Pressable accessibilityRole="button" accessibilityState={{ selected: saved, disabled: busy }}
        disabled={busy} onPress={onSave} style={styles.bookmark}>
        <Bookmark color={colors.brandPrimary} fill={saved ? colors.brandPrimary : 'transparent'} size={18} />
        <Text style={formStyles.link}>{saved ? 'Remove saved deadline' : 'Save Deadline'}</Text>
      </Pressable>}
    </View>
  );
}

export const styles = StyleSheet.create({
  featured: { borderLeftWidth: 3, borderLeftColor: colors.action },
  selected: { borderWidth: layout.hairline, borderColor: colors.brandPrimary },
  featuredTitle: { fontSize: 20 },
  cardHeader: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.sm },
  cardContent: { flex: 1, gap: spacing.xs },
  categoryBadge: { width: layout.minHitTarget, height: layout.minHitTarget, borderRadius: layout.pillRadius,
    backgroundColor: colors.bgSubtle, alignItems: 'center', justifyContent: 'center' },
  line: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 8 },
  meta: { fontFamily: typography.metadata, color: colors.inkSecondary, fontSize: 12, lineHeight: 20 },
  pill: { fontFamily: typography.medium, color: colors.inkPrimary, backgroundColor: colors.bgSubtle,
    alignSelf: 'flex-start', borderRadius: layout.pillRadius,
    paddingHorizontal: 10, paddingVertical: 5, fontSize: 12 },
  bookmark: { flexDirection: 'row', gap: 8, alignItems: 'center', minHeight: layout.controlHeight, alignSelf: 'flex-start' },
});
