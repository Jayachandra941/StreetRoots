import type { Activity, Area, Category } from '../types/domain';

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

function normaliseNeighbourhood(value: string) {
  return value.trim().replace(/\s+/g, ' ').toLocaleLowerCase();
}

export function filterLiveActivities<T extends { id: string; neighbourhood: string; category: Category }>(
  activities: T[],
  tab: FeedTab,
  neighbourhood: string,
  saved: string[],
  category?: Category,
) {
  const selectedNeighbourhood = normaliseNeighbourhood(neighbourhood);
  return activities.filter(
    (item) =>
      (!category || item.category === category) &&
      (tab !== 'Nearby' || normaliseNeighbourhood(item.neighbourhood) === selectedNeighbourhood) &&
      (tab !== 'Saved' || saved.includes(item.id)),
  );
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

export function neighborhoodFirst<T extends { neighbourhood: string }>(
  items: T[],
  neighbourhood: string,
): T[] {
  const selected = normaliseNeighbourhood(neighbourhood);
  return [...items].sort(
    (a, b) =>
      Number(normaliseNeighbourhood(b.neighbourhood) === selected) -
      Number(normaliseNeighbourhood(a.neighbourhood) === selected),
  );
}

export function prioritiseAccountAreas(
  areas: Area[],
  account: { neighbourhood: string; city: string },
): [Area, ...Area[]] {
  const match = areas.find(
    (item) =>
      normaliseNeighbourhood(item.name) === normaliseNeighbourhood(account.neighbourhood) &&
      normaliseNeighbourhood(item.city) === normaliseNeighbourhood(account.city),
  );
  if (match) return [match, ...areas.filter((item) => item !== match)];
  return [
    {
      id: 'account-area',
      name: account.neighbourhood,
      city: account.city,
      trees: 0,
      wasteKg: 0,
    },
    ...areas,
  ];
}
