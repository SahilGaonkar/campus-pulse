import type { Announcement, Course, Subject, SubjectPost } from './database.types';

export const authorityLabels = ['Faculty', 'Dept Coordinator', 'Admin Office', 'Exam Office'];

export type BatchScheduleItem = {
  id: string;
  title: string;
  event_date: string | null;
  event_time: string | null;
  location?: string | null;
  course_id: string | null;
  year: number | null;
  semester: number | null;
  authority_level: number;
  source: 'announcement' | 'subject_post';
  subject_id?: string;
  updated_at?: string;
};

export type BatchConflictGroup = {
  key: string;
  label: string;
  notices: BatchScheduleItem[];
};

function toMinutes(time: string | null | undefined): number | null {
  if (!time) return null;
  const match = /^([01]?\d|2[0-3]):([0-5]\d)/.exec(time.trim());
  if (!match) return null;
  return Number(match[1]) * 60 + Number(match[2]);
}

function batchesOverlap(
  a: Pick<BatchScheduleItem, 'course_id' | 'year' | 'semester'>,
  b: Pick<BatchScheduleItem, 'course_id' | 'year' | 'semester'>,
): boolean {
  if (a.course_id && b.course_id && a.course_id !== b.course_id) return false;
  if (a.year && b.year && a.year !== b.year) return false;
  if (a.semester && b.semester && a.semester !== b.semester) return false;
  return true;
}

function timesOverlap(a: Pick<BatchScheduleItem, 'event_date' | 'event_time'>, b: Pick<BatchScheduleItem, 'event_date' | 'event_time'>): boolean {
  if (!a.event_date || !b.event_date || a.event_date !== b.event_date) return false;
  const aMin = toMinutes(a.event_time);
  const bMin = toMinutes(b.event_time);
  if (aMin === null || bMin === null) return true;
  return Math.abs(aMin - bMin) < 60;
}

export function toScheduleItems(
  announcements: Announcement[],
  subjectPosts: SubjectPost[] = [],
  subjects: Subject[] = [],
): BatchScheduleItem[] {
  const subjectMap = new Map(subjects.map((s) => [s.id, s]));
  const items: BatchScheduleItem[] = [];

  for (const notice of announcements) {
    if (notice.status === 'expired' || notice.status === 'archived' || !notice.event_date) continue;
    items.push({
      id: notice.id,
      title: notice.title,
      event_date: notice.event_date,
      event_time: notice.event_time,
      location: notice.location,
      course_id: notice.course_id,
      year: notice.year,
      semester: notice.semester,
      authority_level: notice.authority_level,
      source: 'announcement',
      updated_at: notice.updated_at,
    });
  }

  for (const post of subjectPosts) {
    if (!post.event_date) continue;
    const subj = subjectMap.get(post.subject_id);
    items.push({
      id: post.id,
      title: subj ? `${subj.code}: ${post.title}` : post.title,
      event_date: post.event_date,
      event_time: post.event_time,
      location: post.location,
      course_id: subj?.course_id ?? null,
      year: subj?.year ?? null,
      semester: subj?.semester ?? null,
      authority_level: 1,
      source: 'subject_post',
      subject_id: post.subject_id,
      updated_at: post.updated_at,
    });
  }

  return items;
}

export function findConflictsForDraft(
  draft: {
    id?: string;
    event_date: string | null;
    event_time: string | null;
    course_id: string | null;
    year: number | null;
    semester: number | null;
  },
  existing: BatchScheduleItem[],
): BatchScheduleItem[] {
  if (!draft.event_date) return [];
  return existing.filter((item) => {
    if (draft.id && item.id === draft.id) return false;
    return batchesOverlap(draft, item) && timesOverlap(draft, item);
  });
}

export function detectConflicts(
  notices: Announcement[],
  subjectPosts: SubjectPost[] = [],
  subjects: Subject[] = [],
  courses: Course[] = [],
): BatchConflictGroup[] {
  const items = toScheduleItems(notices, subjectPosts, subjects);
  const courseMap = new Map(courses.map((c) => [c.id, c.name]));
  const groups: BatchConflictGroup[] = [];
  const visited = new Set<string>();

  for (let i = 0; i < items.length; i++) {
    const base = items[i];
    if (visited.has(base.id)) continue;
    const cluster = [base];
    for (let j = i + 1; j < items.length; j++) {
      const other = items[j];
      if (batchesOverlap(base, other) && timesOverlap(base, other)) {
        cluster.push(other);
      }
    }
    if (cluster.length > 1) {
      for (const item of cluster) visited.add(item.id);
      const sorted = cluster.sort((a, b) =>
        b.authority_level - a.authority_level || (b.updated_at ?? '').localeCompare(a.updated_at ?? ''),
      );
      const courseLabel = base.course_id ? (courseMap.get(base.course_id) ?? 'Course') : 'Campus-wide';
      const batchLabel = base.year ? `${courseLabel} · Year ${base.year}` : courseLabel;
      groups.push({
        key: `${base.event_date}-${base.id}`,
        label: `${base.event_date}${base.event_time ? ' · ' + base.event_time : ''} · ${batchLabel}`,
        notices: sorted,
      });
    }
  }

  return groups.sort((a, b) => b.notices[0].authority_level - a.notices[0].authority_level);
}
