import { addMonths, eachDayOfInterval, endOfMonth, format, getDay, startOfMonth } from 'date-fns';
import { Link } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { AnnouncementCard, styles as cardStyles } from '../../components/announcements/AnnouncementCard';
import { CampusScreen } from '../../components/ui/CampusScreen';
import { FormMessage, Option, Options, Submit, formStyles } from '../../components/ui/Form';
import { CalendarSkeleton } from '../../components/ui/Skeleton';
import {
  campusDay,
  catalog,
  noticeList,
  relevant,
  savedIds,
  subjectList,
  subjectPostsList,
  useCampusData,
} from '../../lib/campus';
import type { Announcement, Subject, SubjectPost } from '../../lib/database.types';
import { useAuth } from '../../providers/AuthProvider';
import { colors, layout, spacing, statusColors, typography } from '../../theme/tokens';

const live = ['announcements', 'subject_posts', 'subjects', 'subject_enrollments'] as const;

type CalendarEntry =
  | { kind: 'announcement'; notice: Announcement; color: string }
  | { kind: 'subject_post'; post: SubjectPost; subject?: Subject; color: string };

export default function Calendar() {
  const { profile } = useAuth();
  const userId = profile?.id;
  const [savedOnly, setSavedOnly] = useState(false);
  const [month, setMonth] = useState(() => startOfMonth(new Date(campusDay(new Date()) + 'T12:00:00')));
  const [selected, setSelected] = useState(() => campusDay(new Date()));

  const load = useCallback(async (signal: AbortSignal) => {
    const [notices, subjectPosts, subjects, saved, reference] = await Promise.all([
      noticeList(signal),
      subjectPostsList(signal),
      subjectList(signal),
      userId ? savedIds(userId, signal) : [],
      catalog(signal),
    ]);
    return {
      notices,
      subjectPosts,
      subjects,
      saved: new Set(saved.map(({ announcement_id }) => announcement_id)),
      ...reference,
    };
  }, [userId]);

  const { data, loading, error } = useCampusData(load, live);
  const categories = new Map(data?.categories.map((category) => [category.id, category]));
  const subjectMap = new Map(data?.subjects.map((subject) => [subject.id, subject]));
  const dates = new Map<string, CalendarEntry[]>();

  for (const notice of data?.notices ?? []) {
    if (savedOnly) {
      if (!data?.saved.has(notice.id)) continue;
    } else {
      if (!profile || notice.status === 'archived' || notice.status === 'expired') continue;
      const isRelevant = relevant(notice, profile) || notice.publisher_id === profile.id;
      if (!isRelevant) continue;
    }
    const deadline = notice.deadline_at ? campusDay(notice.deadline_at) : null;
    const eventDay = notice.event_date;
    const eventEndDay = notice.event_end_date;
    const color = colors.brandPrimary;

    const noticeDays = new Set<string>();
    if (deadline) noticeDays.add(deadline);
    if (eventDay) {
      noticeDays.add(eventDay);
      if (eventEndDay && eventEndDay >= eventDay) {
        try {
          const rangeDays = eachDayOfInterval({
            start: new Date(eventDay + 'T12:00:00'),
            end: new Date(eventEndDay + 'T12:00:00'),
          });
          for (const d of rangeDays) {
            noticeDays.add(format(d, 'yyyy-MM-dd'));
          }
        } catch {
          noticeDays.add(eventEndDay);
        }
      }
    }

    for (const day of noticeDays) {
      dates.set(day, [...dates.get(day) ?? [], { kind: 'announcement', notice, color }]);
    }
  }

  if (!savedOnly) {
    for (const post of data?.subjectPosts ?? []) {
      const deadline = post.deadline_at ? campusDay(post.deadline_at) : null;
      const eventDay = post.event_date;
      const subject = subjectMap.get(post.subject_id);
      for (const day of new Set([deadline, eventDay])) {
        if (day) dates.set(day, [...dates.get(day) ?? [], { kind: 'subject_post', post, subject, color: colors.inkPrimary }]);
      }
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
    <CampusScreen title="Calendar">
      <View style={[formStyles.panel, { paddingVertical: 8 }]}>
        <View style={[cardStyles.line, { justifyContent: 'space-between' }]}>
          <Text style={formStyles.label}>Weekly Academic Schedule</Text>
          <Link href="/timetable" style={formStyles.link}>
            View Day-Wise Timetables →
          </Link>
        </View>
      </View>
      <Options label="Show">
        <Option label="My Calendar (Auto-Synced)" selected={!savedOnly} onPress={() => setSavedOnly(false)} />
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
              const entries = dates.get(key) ?? [];
              const dotColors = Array.from(new Set(entries.map((e) => e.color)));
              return <Pressable key={index} onPress={() => setSelected(key)} accessibilityRole="button"
                accessibilityState={{ selected: key === selected }} accessibilityLabel={format(date, 'PPPP') + ', ' + entries.length + ' items'}
                style={[styles.cell, key === selected && styles.selected]}>
                <Text style={[cardStyles.meta, key === selected && styles.selectedDate]}>{date.getDate()}</Text>
                <View style={styles.dots}>
                  {dotColors.map((colorHex, idx) => <View key={idx}
                    style={[styles.dot, { backgroundColor: key === selected ? colors.selection : colorHex }]} />)}
                </View>
              </Pressable>;
            })}
          </View>
        ))}
      </View>
      <Text style={formStyles.subheading}>{selected}</Text>
      {loading && <CalendarSkeleton />}
      {error && <FormMessage error message={error} />}
      {!loading && !error && !dates.has(selected) && <FormMessage message="No events or deadlines on this date." />}
      {dates.get(selected)?.map((entry) => {
        if (entry.kind === 'announcement') {
          return (
            <AnnouncementCard
              key={`a-${entry.notice.id}`}
              notice={entry.notice}
              category={categories.get(entry.notice.category_id)?.name}
            />
          );
        }
        const { post, subject } = entry;
        const deadlinePassed = Boolean(post.deadline_at && Date.now() > new Date(post.deadline_at).getTime());
        return (
          <View key={`sp-${post.id}`} style={formStyles.panel}>
            <View style={cardStyles.line}>
              <Text style={cardStyles.pill}>{subject ? subject.code : 'SUBJECT'}</Text>
              <Text style={cardStyles.pill}>{post.post_type.toUpperCase()}</Text>
            </View>
            <Link href={{ pathname: '/subject/[id]', params: { id: post.subject_id } }} style={formStyles.subheading}>
              {post.title}
            </Link>
            {subject ? <Text style={cardStyles.meta}>{subject.title}</Text> : null}
            <View style={cardStyles.line}>
              {post.event_date ? <Text style={cardStyles.pill}>{post.event_date}</Text> : null}
              {post.event_time ? <Text style={cardStyles.pill}>{post.event_time}</Text> : null}
              {post.location ? <Text style={cardStyles.pill}>{post.location}</Text> : null}
              {post.deadline_at ? <Text style={cardStyles.pill}>Due {new Date(post.deadline_at).toLocaleString()}</Text> : null}
            </View>
            {deadlinePassed ? (
              <View style={styles.closedBanner}>
                <Text style={styles.closedText}>Deadline passed — submissions/uploads are closed</Text>
              </View>
            ) : null}
          </View>
        );
      })}
    </CampusScreen>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row' },
  cell: { flex: 1, minHeight: 44, alignItems: 'center', justifyContent: 'center', borderRadius: 16 },
  selected: { backgroundColor: colors.inkSecondary },
  selectedDate: { color: colors.onAction },
  weekday: { flex: 1, textAlign: 'center' },
  dots: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 2, minHeight: 5 },
  dot: { width: 5, height: 5, borderRadius: 3 },
  closedBanner: {
    backgroundColor: statusColors.expired.background,
    borderRadius: layout.controlRadius,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
  },
  closedText: { color: statusColors.expired.text, fontFamily: typography.heading, fontSize: 13 },
});
