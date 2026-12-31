import type { NeighborhoodData } from '@/types/domain';
import type { Account } from '@/types/database';
import { prioritiseAccountAreas } from '@/utils/discovery';
import { fixtures } from './mock/fixtures';
import { backend } from '@/config/env';

// The router needs a shell before login, during recovery and for restricted accounts.
// AuthProvider loads the private profile once. The root layout applies it only when ready.
export interface NeighborhoodRepository {
  load(signal: AbortSignal): Promise<NeighborhoodData>;
}

export const repository: NeighborhoodRepository = {
  async load() {
    return backend.mode === 'live' ? { ...fixtures, activities: [] } : fixtures;
  },
};

export function withAccount(data: NeighborhoodData, account: Account): NeighborhoodData {
  return {
    ...data,
    areas: prioritiseAccountAreas(data.areas, account),
    profile: {
      id: account.id,
      name: account.full_name,
      bio: account.bio,
      home: [account.neighbourhood, account.city, account.state].join(', '),
      avatar: account.avatar_base64
        ? { uri: 'data:image/jpeg;base64,' + account.avatar_base64 }
        : require('../../assets/brand/icon.png'),
      trees: 0,
      wasteKg: 0,
      hours: 0,
    },
  };
}
