import type { NeighborhoodData } from '@/types/domain';
import type { Account } from '@/types/database';
import { fixtures } from './mock/fixtures';

// The account is real when configured. Social records remain separate demo objects.
export interface NeighborhoodRepository {
  load(signal: AbortSignal): Promise<NeighborhoodData>;
}

export const repository: NeighborhoodRepository = {
  async load() {
    return fixtures;
  },
};

export function withAccount(data: NeighborhoodData, account: Account): NeighborhoodData {
  const area = data.areas.find(
    (item) =>
      item.name.toLowerCase() === account.neighbourhood.toLowerCase() &&
      item.city.toLowerCase() === account.city.toLowerCase(),
  );
  return {
    ...data,
    areas: area ? [area, ...data.areas.filter((item) => item !== area)] : data.areas,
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
