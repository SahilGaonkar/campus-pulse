import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { useFocusEffect } from 'expo-router';
import * as Clipboard from 'expo-clipboard';
import { Platform } from 'react-native';
import type { Announcement, Audience, Profile, Subject, SubjectPost } from './database.types';
import { supabase } from './supabase';

type LiveTable =
  | 'announcements'
  | 'student_queries'
  | 'profiles'
  | 'announcement_attachments'
  | 'role_requests'
  | 'subjects'
  | 'subject_enrollments'
  | 'subject_posts'
  | 'subject_post_attachments'
  | 'subject_threads'
  | 'subject_messages'
  | 'subject_submissions'
  | 'subject_moderation_logs'
  | 'timetable_entries'
  | 'classrooms'
  | 'student_reports';

export const ALLOWED_STUDENT_COURSE_CODES = new Set(['MSCI-DS', 'MSC-DS', 'MSC-AI', 'MCA']);

export function courseMaxYears(code: string) {
  return code === 'MSCI-DS' ? 5 : 2;
}

const ORDINAL_YEARS = ['1st Year', '2nd Year', '3rd Year', '4th Year', '5th Year'];
export function yearLabel(year: number) {
  return ORDINAL_YEARS[year - 1] ?? `Year ${year}`;
}

export async function copyToClipboard(text: string) {
  if (Platform.OS === 'web' && typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    await navigator.clipboard.writeText(text);
    return;
  }
  await Clipboard.setStringAsync(text);
}

export function useCampusData<T>(
  load: (signal: AbortSignal) => Promise<T>,
  tables: readonly LiveTable[] = [],
  onChange?: (table: LiveTable, event: string, row: Record<string, unknown>, old: Record<string, unknown>) => void,
) {
  const [data, setData] = useState<T>();
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [subscribed, setSubscribed] = useState(false);
  const channelId = useId();
  const subscriptionCount = useRef(0);
  const change = useRef(onChange);
  const request = useRef<AbortController | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  change.current = onChange;

  const refresh = useCallback(() => {
    request.current?.abort();
    const next = new AbortController();
    request.current = next;
    void load(next.signal).then((result) => {
      if (next.signal.aborted) return;
      setData(result);
      setError('');
    }).catch((failure: unknown) => {
      if (!next.signal.aborted) setError(errorMessage(failure, 'Could not load this information. Please try again.'));
    }).finally(() => {
      if (!next.signal.aborted) setLoading(false);
    });
  }, [load]);

  useEffect(() => {
    setData(undefined);
    setError('');
    setLoading(true);
  }, [load]);

  useFocusEffect(useCallback(() => {
    refresh();
    const channel = tables.length ? supabase.channel('campus:' + channelId + ':' + ++subscriptionCount.current) : null;
    for (const table of tables) {
      channel?.on('postgres_changes', { event: '*', schema: 'public', table }, (payload) => {
        change.current?.(table, payload.eventType, payload.new, payload.old);
        clearTimeout(timer.current);
        timer.current = setTimeout(refresh, 120);
      });
    }
    let active = true;
    channel?.subscribe((status) => {
      if (!active) return;
      setSubscribed(status === 'SUBSCRIBED');
      if (status === 'SUBSCRIBED') refresh();
    });

    return () => {
      active = false;
      setSubscribed(false);
      request.current?.abort();
      clearTimeout(timer.current);
      if (channel) void supabase.removeChannel(channel);
    };
  }, [channelId, refresh, tables]));

  return { data, error, loading, refresh, subscribed };
}

export function errorMessage(error: unknown, fallback = 'Something went wrong. Please try again.') {
  if (error && typeof error === 'object' && 'code' in error) {
    if (error.code === '42501') return 'You do not have permission to do this.';
    if (error.code === 'invalid_credentials') return 'Check your email and password and try again.';
    if (error.code === 'over_request_rate_limit') return 'Too many attempts. Wait a moment and try again.';
  }
  return fallback;
}

export function rows<T>({ data, error }: { data: T | null; error: { message: string } | null }): T {
  if (error) throw error;
  if (data === null) throw new Error('The requested record is unavailable.');
  return data;
}

export const campusAudience: Audience = { department_id: null, course_id: null, year: null, semester: null };
export const noticeLive = ['announcements', 'announcement_attachments'] as const;

export function relevant(notice: Partial<Audience>, audience: Audience) {
  return (!notice.department_id || notice.department_id === audience.department_id) &&
    (!notice.course_id || notice.course_id === audience.course_id) &&
    (!notice.year || !audience.year || notice.year === audience.year) &&
    (!notice.semester || !audience.semester || notice.semester === audience.semester);
}

export function canEditNotice(profile: Profile | null, notice: Announcement) {
  // Staff (office_staff, faculty, dept_coordinator) and admin can edit any announcement published by staff
  return Boolean(
    profile?.is_verified &&
      (profile.role === 'admin' ||
        profile.role === 'office_staff' ||
        profile.role === 'faculty' ||
        profile.role === 'dept_coordinator'),
  );
}

export async function catalog(signal: AbortSignal) {
  const [categories, departments, courses] = await Promise.all([
    supabase.from('categories').select('*').order('sort_order').abortSignal(signal),
    supabase.from('departments').select('*').order('name').abortSignal(signal),
    supabase.from('courses').select('*').order('name').abortSignal(signal),
  ]);
  return { categories: rows(categories), departments: rows(departments), courses: rows(courses) };
}

export async function allRows<T>(
  page: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>,
) {
  const result: T[] = [];
  const size = 500;
  for (let from = 0; ; from += size) {
    const batch = rows(await page(from, from + size - 1));
    result.push(...batch);
    if (batch.length < size) return result;
  }
}

export const noticeList = (signal: AbortSignal) => allRows((from, to) =>
  supabase.from('announcements').select('*').order('created_at', { ascending: false })
    .order('id').range(from, to).abortSignal(signal));

export const subjectList = (signal: AbortSignal): Promise<Subject[]> => allRows((from, to) =>
  supabase.from('subjects').select('*').order('created_at', { ascending: false })
    .order('id').range(from, to).abortSignal(signal));

export const subjectPostsList = (signal: AbortSignal): Promise<SubjectPost[]> => allRows((from, to) =>
  supabase.from('subject_posts').select('*').order('created_at', { ascending: false })
    .order('id').range(from, to).abortSignal(signal));

export type DirectoryPerson = Pick<Profile, 'id' | 'full_name' | 'designation'> & {
  institutional_id?: string | null;
  roll_number?: string | null;
  email?: string;
  role?: string;
  course_id?: string | null;
  semester?: number | null;
  year?: number | null;
};

export const directory = (signal: AbortSignal): Promise<DirectoryPerson[]> => allRows((from, to) =>
  supabase.from('profiles').select('id, full_name, designation, email, role, institutional_id, roll_number, course_id, semester, year')
    .order('id').range(from, to).abortSignal(signal));

export const savedIds = (userId: string, signal: AbortSignal) => allRows((from, to) =>
  supabase.from('saved_deadlines').select('announcement_id').eq('user_id', userId)
    .order('announcement_id').range(from, to).abortSignal(signal));

export async function changeSaved(userId: string, id: string, saved: boolean) {
  const table = supabase.from('saved_deadlines');
  const result = saved
    ? await table.delete().eq('user_id', userId).eq('announcement_id', id)
    : await table.upsert({ user_id: userId, announcement_id: id }, { ignoreDuplicates: true });
  if (result.error) throw result.error;
}

export async function changeNoticeStatus(notice: Announcement, status: 'expired' | 'archived') {
  const result = await supabase.from('announcements').update({ status }).eq('id', notice.id)
    .eq('version_number', notice.version_number).select('id').maybeSingle();
  if (result.error) throw result.error;
  if (!result.data) throw new Error('This notice changed. Refresh and try again.');
}

const campusDayFormatter = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit',
});

export function campusDay(value: string | Date) {
  const parts = campusDayFormatter.formatToParts(new Date(value));
  return ['year', 'month', 'day'].map((part) =>
    parts.find(({ type }) => type === part)?.value.padStart(part === 'year' ? 4 : 2, '0'),
  ).join('-');
}

export function campusTime(value: string | Date) {
  const d = new Date(value);
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Kolkata', hour: '2-digit', minute: '2-digit', hour12: false,
  }).formatToParts(d);
  const hh = parts.find(({ type }) => type === 'hour')?.value ?? '00';
  const mm = parts.find(({ type }) => type === 'minute')?.value ?? '00';
  return `${hh}:${mm}`;
}
