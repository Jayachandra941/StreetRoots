export type Photo = number | { uri: string };
export type Category = 'Cleanup' | 'Planting' | 'Recycling' | 'Gardening';

export interface Area {
  id: string;
  name: string;
  city: string;
  trees: number;
  wasteKg: number;
}

export interface Member {
  id: string;
  name: string;
  avatar: Photo;
}

export interface Profile extends Member {
  bio: string;
  home: string;
  trees: number;
  wasteKg: number;
  hours: number;
}

export interface Message {
  id: string;
  author: Member;
  body: string;
  time: string;
}

export interface Activity {
  id: string;
  author: Member;
  category: Category;
  areaId: string;
  place: string;
  time: string;
  description: string;
  before?: Photo;
  after: Photo;
  likes: number;
  comments: Message[];
}

export interface VolunteerEvent {
  id: string;
  title: string;
  category: Category;
  areaId: string;
  groupId: string;
  when: string;
  place: string;
  description: string;
  photo: Photo;
}

export interface Community {
  id: string;
  name: string;
  areaId: string;
  photo: Photo;
  members: number;
  description: string;
  messages: Message[];
}

export interface NeighborhoodData {
  areas: [Area, ...Area[]];
  profile: Profile;
  activities: Activity[];
  events: VolunteerEvent[];
  groups: Community[];
}

export interface Draft {
  category: Category;
  description: string;
  areaId: string;
  communityId?: string;
  before?: string;
  after?: string;
}
