import { addMonths, eachDayOfInterval, endOfMonth, format, getDay, startOfMonth } from 'date-fns';
import { useCallback, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { AnnouncementCard, styles as cardStyles } from '../../components/announcements/AnnouncementCard';
import { CalendarSkeleton } from '../../components/ui/Skeleton';
import { CampusScreen } from '../../components/ui/CampusScreen';
import { FormMessage, Option, Options, Submit, formStyles } from '../../components/ui/Form';
import { campusDay, catalog, noticeList, relevant, savedIds, useCampusData } from '../../lib/campus';
import { useAuth } from '../../providers/AuthProvider';
import { colors } from '../../theme/tokens';

const live = ['announcements'] as const;
const calendarCategories = new Set(['exams', 'assignments', 'fees', 'forms']);

export default function Calendar() {
  const { profile } = useAuth();
  const userId = profile?.id;
  const [savedOnly, setSavedOnly] = useState(false);
  const [month, setMonth] = useState(() => startOfMonth(new Date(campusDay(new Date()) + 'T12:00:00')));
  const [selected, setSelected] = useState(() => campusDay(new Date()));
  const load = useCallback(async (signal: AbortSignal) => {
    const [notices, saved, reference] = await Promise.all([
      noticeList(signal), userId ? savedIds(userId, signal) : [], catalog(signal),
    ]);
    return { notices, saved: new Set(saved.map(({ announcement_id }) => announcement_id)), ...reference };
  }, [userId]);

  const { data, loading, error } = useCampusData(load, live);
  const categories = new Map(data?.categories.map((category) => [category.id, category]));
  const dates = new Map<string, NonNullable<typeof data>['notices']>();
  for (const notice of data?.notices ?? []) {
    if (savedOnly ? !data?.saved.has(notice.id) : (
      !profile || !relevant(notice, profile) || notice.status === 'archived' || notice.status === 'expired'
    )) continue;
    const slug = categories.get(notice.category_id)?.slug ?? '';
    if (!savedOnly && !calendarCategories.has(slug)) continue;
    const deadline = notice.deadline_at ? campusDay(notice.deadline_at) : null;
    const eventDay = slug === 'exams' || !deadline ? notice.event_date : null;
    for (const day of new Set([deadline, eventDay])) {
      if (day) dates.set(day, [...dates.get(day) ?? [], notice]);
    }
  }
  const days = eachDayOfInterval({ start: month, end: endOfMonth(month) });
  const cells = [...Array<Date | null>(getDay(month)).fill(null), ...days];
  while (cells.length % 7) cells.push(null);
  const move = (offset: number) => {
    const next = addMonths(month, offset);
    setMonth(next);
    setSelected(format(next, 'yyyy-MM-dd'));
  };

  return (
    <CampusScreen title="Deadline calendar">
      <Options label="Show">
        <Option label="All Relevant" selected={!savedOnly} onPress={() => setSavedOnly(false)} />
        <Option label="My Saved Deadlines" selected={savedOnly} onPress={() => setSavedOnly(true)} />
      </Options>
      <View style={[formStyles.panel, { padding: 10 }]}>
        <View style={[cardStyles.line, { justifyContent: 'space-between' }]}>
          <Submit label="Previous" onPress={() => move(-1)} />
          <Submit label="Next" onPress={() => move(1)} />
        </View>
        <Text style={formStyles.subheading}>{format(month, 'MMMM yyyy')}</Text>
        <View style={styles.row}>
          {['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'].map((day) => <Text key={day} style={[cardStyles.meta, styles.weekday]}>{day}</Text>)}
        </View>
        {Array.from({ length: cells.length / 7 }, (_, week) => (
          <View key={week} style={styles.row}>
            {cells.slice(week * 7, week * 7 + 7).map((date, index) => {
              if (!date) return <View key={index} style={styles.cell} />;
              const key = format(date, 'yyyy-MM-dd');
              const deadlines = dates.get(key) ?? [];
              const categoryIds = new Set(deadlines.map(({ category_id }) => category_id));
              return <Pressable key={index} onPress={() => setSelected(key)} accessibilityRole="button"
                accessibilityState={{ selected: key === selected }} accessibilityLabel={format(date, 'PPPP') + ', ' + deadlines.length + ' deadlines'}
                style={[styles.cell, key === selected && styles.selected]}>
                <Text style={cardStyles.meta}>{date.getDate()}</Text>
                <View style={styles.dots}>
                  {[...categoryIds].map((id) => <View key={id}
                    style={[styles.dot, { backgroundColor: categories.get(id)?.color_hex ?? colors.brandPrimary }]} />)}
                </View>
              </Pressable>;
            })}
          </View>
        ))}
      </View>
      <Text style={formStyles.subheading}>{selected}</Text>
      {loading && <CalendarSkeleton />}
      {error && <FormMessage error message={error} />}
      {!loading && !error && !dates.has(selected) && <FormMessage message="No deadlines on this date." />}
      {dates.get(selected)?.map((notice) => <AnnouncementCard key={notice.id} notice={notice}
        category={categories.get(notice.category_id)?.name} />)}
    </CampusScreen>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row' },
  cell: { flex: 1, minHeight: 44, alignItems: 'center', justifyContent: 'center', borderRadius: 16 },
  selected: { backgroundColor: colors.pastelPeriwinkle },
  weekday: { flex: 1, textAlign: 'center' },
  dots: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 2, minHeight: 5 },
  dot: { width: 5, height: 5, borderRadius: 3 },
});
