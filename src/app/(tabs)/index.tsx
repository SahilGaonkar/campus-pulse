import { useCallback, useEffect, useState } from 'react';
import { FileText } from 'lucide-react-native';
import { Platform, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useBreakpoint } from '../../components/layout/useBreakpoint';
import Animated, { FadeIn } from 'react-native-reanimated';
import AnnouncementDetail from '../announcement/[id]';
import { AnnouncementCard, styles as cardStyles } from '../../components/announcements/AnnouncementCard';
import { ConflictAlertBanner } from '../../components/announcements/ConflictAlertBanner';
import { FeedSkeleton } from '../../components/ui/Skeleton';
import { CampusScreen } from '../../components/ui/CampusScreen';
import { Field, FormMessage, Option, Options, formStyles } from '../../components/ui/Form';
import { allRows, catalog, changeSaved, directory, errorMessage, noticeList, noticeLive, relevant, savedIds, useCampusData } from '../../lib/campus';
import { detectConflicts } from '../../lib/conflictDetector';
import type { Audience } from '../../lib/database.types';
import { supabase } from '../../lib/supabase';
import { useAuth } from '../../providers/AuthProvider';

import { colors, layout, spacing, typography } from '../../theme/tokens';

type DateGroup = 'Today' | 'This Week' | 'This Month' | 'Older';

function getDateGroup(timestamp: string): DateGroup {
  const date = new Date(timestamp);
  const now = new Date();

  // Reset hours to compare calendar days
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const startOfTomorrow = startOfToday + 24 * 60 * 60 * 1000;
  const time = date.getTime();

  if (time >= startOfToday && time < startOfTomorrow) {
    return 'Today';
  }

  // This Week (last 7 days from today)
  const startOfWeek = startOfToday - 6 * 24 * 60 * 60 * 1000;
  if (time >= startOfWeek) {
    return 'This Week';
  }

  // This Month (current calendar month)
  const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1).getTime();
  if (time >= startOfMonth) {
    return 'This Month';
  }

  return 'Older';
}

export default function Feed() {
  const { breakpoint } = useBreakpoint();
  const split = Platform.OS === 'web' && breakpoint === 'desktop';
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const { profile } = useAuth();
  const userId = profile?.id;
  const [personal, setPersonal] = useState(true);
  const [category, setCategory] = useState('');
  const [input, setInput] = useState('');
  const [search, setSearch] = useState('');
  const [toast, setToast] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState('');

  useEffect(() => {
    const timer = setTimeout(() => setSearch(input.trim()), 300);
    return () => clearTimeout(timer);
  }, [input]);
  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(''), 3500);
    return () => clearTimeout(timer);
  }, [toast]);

  const load = useCallback(async (signal: AbortSignal) => {
    const [notices, reference, publishers, attachments, saved, fullText, partial] = await Promise.all([
      noticeList(signal), catalog(signal), directory(signal),
      allRows((from, to) => supabase.from('announcement_attachments').select('announcement_id')
        .order('id').range(from, to).abortSignal(signal)),
      userId ? savedIds(userId, signal) : [],
      search ? allRows((from, to) => supabase.from('announcements').select('id')
        .textSearch('search_vec', search, { config: 'english', type: 'websearch' })
        .order('id').range(from, to).abortSignal(signal)) : [],
      search ? allRows((from, to) => supabase.from('announcements').select('id')
        .ilike('title', '%' + search.replace(/[\\%_*]/g, '\\$&') + '%')
        .order('id').range(from, to).abortSignal(signal)) : [],
    ]);
    const counts = new Map<string, number>();
    for (const { announcement_id } of attachments) counts.set(announcement_id, (counts.get(announcement_id) ?? 0) + 1);
    return { notices, ...reference, publishers, counts, saved: new Set(saved.map((entry) => entry.announcement_id)),
      matches: new Set([...fullText, ...partial].map(({ id }) => id)) };
  }, [search, userId]);

  const { data, loading, error, refresh, subscribed } = useCampusData(load, noticeLive, (table, event, row) => {
    if (table !== 'announcements' || event === 'DELETE' || typeof row.title !== 'string') return;
    if (personal && profile && !relevant(row as Partial<Audience>, profile)) return;
    if (event === 'UPDATE') {
      const previous = data?.notices.find(({ id }) => id === row.id);
      if (!previous || Number(row.version_number) <= previous.version_number) return;
    }
    setToast((event === 'INSERT' ? 'New notice · ' : 'Notice updated · ') + row.title);
  });

  const audience = data?.notices.filter((notice) => !personal || (profile && relevant(notice, profile))) ?? [];
  const matches = audience.filter((notice) => (!category || notice.category_id === category) &&
    (!search || data?.matches.has(notice.id)));

  // Group matches by date: Today, This Week, This Month, Older
  const groupedMatches: Record<DateGroup, typeof matches> = {
    Today: [],
    'This Week': [],
    'This Month': [],
    Older: [],
  };

  matches.forEach((notice) => {
    const group = getDateGroup(notice.created_at);
    groupedMatches[group].push(notice);
  });

  const dateGroupOrder: DateGroup[] = ['Today', 'This Week', 'This Month', 'Older'];

  const feed = (
    <>
      {toast && <Animated.View entering={FadeIn.duration(160)} style={formStyles.panel}><FormMessage message={toast} /></Animated.View>}
      <View style={formStyles.panel}>
        <Field label="Search notices" placeholder="Title, notice text or room" value={input} onChangeText={setInput} maxLength={160} />
        <Options label="Feed audience">
          <Option label="My Course Only" selected={personal} onPress={() => setPersonal(true)} />
          <Option label="All Campus" selected={!personal} onPress={() => setPersonal(false)} />
        </Options>
        {(!loading || data) && <Options label="Category">
          <Option label="All" selected={!category} onPress={() => setCategory('')} />
          {data?.categories.map(({ id, name }) =>
            <Option key={id} label={name} selected={category === id} onPress={() => setCategory(id)} />)}
        </Options>}
      </View>
      <ConflictAlertBanner conflicts={detectConflicts(audience, [], [], data?.courses ?? [])} />
      {(error || message) && <FormMessage message={message || error} error />}
      {loading && !data && <FeedSkeleton />}
      {!loading && !error && !matches.length && <FormMessage message="No notices match these filters." />}
      {dateGroupOrder.map((group) => {
        const noticesInGroup = groupedMatches[group];
        if (noticesInGroup.length === 0) return null;

        return (
          <View key={group} style={{ gap: spacing.sm, marginTop: spacing.xs }}>
            <View style={styles.dateHeaderRow}>
              <Text accessibilityRole="header" style={styles.dateHeaderText}>{group}</Text>
              <View style={styles.dateHeaderLine} />
            </View>
            {noticesInGroup.map((notice, index) => (
              <AnnouncementCard
                key={notice.id}
                notice={notice}
                featured={group === 'Today' && index === 0}
                style={styles.noticeCard}
                onOpen={split ? () => setSelectedId(notice.id) : undefined}
                selected={split && selectedId === notice.id}
                category={data?.categories.find(({ id }) => id === notice.category_id)?.name}
                publisher={data?.publishers.find(({ id }) => id === notice.publisher_id)?.full_name}
                updatedBy={notice.updated_by ? data?.publishers.find(({ id }) => id === notice.updated_by)?.full_name : undefined}
                attachments={data?.counts.get(notice.id) ?? 0}
                saved={data?.saved.has(notice.id)}
                busy={busy !== null}
                onSave={() => {
                  if (!userId || busy) return;
                  setBusy(notice.id);
                  setMessage('');
                  void changeSaved(userId, notice.id, data?.saved.has(notice.id) ?? false)
                    .then(refresh)
                    .catch((failure) => setMessage(errorMessage(failure)))
                    .finally(() => setBusy(null));
                }}
              />
            ))}
          </View>
        );
      })}
    </>
  );

  return (
    <CampusScreen title="Campus feed" showBrand split={split}
      headerAccessory={<View accessibilityLiveRegion="polite"
        accessibilityLabel={subscribed ? 'Live updates connected' : 'Live updates reconnecting'} style={styles.live}>
        <View style={[styles.dot, { backgroundColor: subscribed ? colors.success : colors.inkSecondary }]} />
        <Text style={cardStyles.meta}>Live</Text>
      </View>}>
      {split ? (
        <View style={styles.columns}>
          <ScrollView indicatorStyle="black" style={styles.feed} contentContainerStyle={styles.columnContent} keyboardShouldPersistTaps="handled">
            {feed}
          </ScrollView>
          <ScrollView indicatorStyle="black" key={selectedId ?? 'empty'} style={styles.inspector} contentContainerStyle={styles.columnContent}>
            {selectedId ? <AnnouncementDetail noticeId={selectedId} /> : (
              <View style={[formStyles.panel, styles.inspectorEmpty]}>
                <View style={cardStyles.categoryBadge}>
                  <FileText size={20} color={colors.inkPrimary} strokeWidth={layout.iconStrokeWidth} />
                </View>
                <Text accessibilityRole="header" style={formStyles.subheading}>Notice details</Text>
                <FormMessage style={styles.centeredText} message="Select a notice to view its details and version history." />
              </View>
            )}
          </ScrollView>
        </View>
      ) : feed}
    </CampusScreen>
  );
}

const styles = StyleSheet.create({
  live: { flexDirection: 'row', alignItems: 'center', gap: 6, borderRadius: layout.pillRadius,
    paddingHorizontal: 10, paddingVertical: 2, backgroundColor: colors.bgSubtle },
  dot: { width: 7, height: 7, borderRadius: 4 },
  columns: { flex: 1, minHeight: 0, flexDirection: 'row', gap: spacing.md },
  feed: { flex: 3, minWidth: 0 },
  inspector: { flex: 2, minWidth: 0 },
  inspectorEmpty: { alignItems: 'center', paddingVertical: spacing.xl, gap: spacing.xs },
  centeredText: { textAlign: 'center' },
  noticeCard: { gap: spacing.xs, borderColor: colors.controlBorder },
  columnContent: { gap: spacing.sm, paddingBottom: spacing.sm },
  dateHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    marginTop: spacing.xs,
  },
  dateHeaderText: {
    fontFamily: typography.heading,
    fontSize: 14,
    color: colors.inkSecondary,
  },
  dateHeaderLine: {
    flex: 1,
    height: 1,
    backgroundColor: colors.controlBorder,
  },
});
