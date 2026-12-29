import type { Activity, Category } from '../types/domain';

export const feedTabs = ['For you', 'Nearby', 'Saved'] as const;
export type FeedTab = (typeof feedTabs)[number];

export function filterActivities(
  activities: Activity[],
  tab: FeedTab,
  areaId: string,
  saved: string[],
  category?: Category,
) {
  return activities.filter((item) => {
    if (category && item.category !== category) return false;
    if (tab === 'Nearby') return item.areaId === areaId;
    if (tab === 'Saved') return saved.includes(item.id);
    return true;
  });
}

export function matches(query: string, ...fields: string[]) {
  const text = fields.join(' ').toLowerCase();
  return query
    .trim()
    .toLowerCase()
    .split(/\s+/)
    .every((word) => text.includes(word));
}

export function localFirst<T extends { areaId: string }>(items: T[], areaId: string): T[] {
  return [...items].sort((a, b) => Number(b.areaId === areaId) - Number(a.areaId === areaId));
}
