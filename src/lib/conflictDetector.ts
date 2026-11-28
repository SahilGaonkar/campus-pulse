import type { Announcement } from './database.types';

export const authorityLabels = ['Faculty', 'Dept Coordinator', 'Admin Office', 'Exam Office'];

export function detectConflicts(notices: Announcement[]) {
  const groups = new Map<string, Announcement[]>();
  for (const notice of notices) {
    if (notice.conflict_key === null || notice.status === 'expired' || notice.status === 'archived') continue;
    const group = groups.get(notice.conflict_key) ?? [];
    group.push(notice);
    groups.set(notice.conflict_key, group);
  }

  return [...groups.entries()].filter(([, group]) => {
    const dates = new Set(group.flatMap(({ event_date }) => event_date ? [event_date] : []));
    const rooms = new Set(group.flatMap(({ location }) => location?.trim() ? [location.trim().toLowerCase()] : []));
    return dates.size > 1 || rooms.size > 1;
  }).map(([key, group]) => ({
    key,
    notices: group.sort((a, b) => b.authority_level - a.authority_level || b.updated_at.localeCompare(a.updated_at)),
  })).sort((a, b) => b.notices[0].authority_level - a.notices[0].authority_level);
}
