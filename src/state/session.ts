import type { Area, Draft } from '../types/domain';

export interface Session {
  areaId: string;
  customArea?: Area;
  liked: string[];
  saved: string[];
  interested: string[];
  following: string[];
  read: boolean;
  draft?: Draft;
  replies: Record<string, string>;
}

export type Action =
  | { type: 'area'; id: string; customArea?: Area }
  | { type: 'toggle'; list: 'liked' | 'saved' | 'interested' | 'following'; id: string }
  | { type: 'read' }
  | { type: 'draft'; value?: Draft }
  | { type: 'reply'; id: string; text: string };

export function initialSession(areaId: string): Session {
  return { areaId, liked: [], saved: [], interested: [], following: [], read: false, replies: {} };
}

export function reduceSession(state: Session, action: Action): Session {
  switch (action.type) {
    case 'area':
      return { ...state, areaId: action.id, customArea: action.customArea };
    case 'toggle': {
      const list = state[action.list];
      const next = list.includes(action.id)
        ? list.filter((id) => id !== action.id)
        : [...list, action.id];
      return { ...state, [action.list]: next };
    }
    case 'read':
      return { ...state, read: true };
    case 'draft':
      return { ...state, draft: action.value };
    case 'reply':
      return { ...state, replies: { ...state.replies, [action.id]: action.text } };
  }
}
