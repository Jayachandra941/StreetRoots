import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type PropsWithChildren,
} from 'react';
import { listSavedPostIds, setPostSaved } from '@/services/supabase/saved';
import { useAuth } from './AuthProvider';

type SavedPostsState = {
  savedIds: string[];
  loading: boolean;
  error: string;
  isSaved: (postId: string) => boolean;
  toggleSaved: (postId: string) => Promise<void>;
  refresh: () => Promise<void>;
};

const Context = createContext<SavedPostsState | null>(null);

export function SavedPostsProvider({ children }: PropsWithChildren) {
  const { access } = useAuth();
  const userId = access.stage === 'ready' ? access.id : null;
  const [state, setState] = useState<{
    userId: string | null;
    savedIds: string[];
    loading: boolean;
    error: string;
  }>(() => ({ userId, savedIds: [], loading: false, error: '' }));

  if (state.userId !== userId) {
    setState({ userId, savedIds: [], loading: false, error: '' });
  }
  const active =
    state.userId === userId ? state : { userId, savedIds: [], loading: false, error: '' };

  const refresh = useCallback(async () => {
    if (!userId) return;
    setState((current) =>
      current.userId === userId ? { ...current, loading: true, error: '' } : current,
    );
    try {
      const ids = await listSavedPostIds(userId);
      setState((current) =>
        current.userId === userId
          ? { ...current, savedIds: ids, loading: false, error: '' }
          : current,
      );
    } catch {
      setState((current) =>
        current.userId === userId
          ? { ...current, loading: false, error: 'Saved posts could not be synced right now.' }
          : current,
      );
    }
  }, [userId]);

  useEffect(() => {
    if (!userId) return;
    const timer = setTimeout(() => void refresh(), 0);
    return () => clearTimeout(timer);
  }, [refresh, userId]);

  const toggleSaved = useCallback(
    async (postId: string) => {
      if (!userId) return;
      const already = active.savedIds.includes(postId);
      const next = !already;
      setState((current) =>
        current.userId === userId
          ? {
              ...current,
              error: '',
              savedIds: next
                ? [postId, ...current.savedIds.filter((id) => id !== postId)]
                : current.savedIds.filter((id) => id !== postId),
            }
          : current,
      );
      try {
        await setPostSaved(userId, postId, next);
      } catch {
        setState((current) =>
          current.userId === userId
            ? {
                ...current,
                error: 'Could not update saved post. Check your connection and try again.',
                savedIds: already
                  ? [postId, ...current.savedIds.filter((id) => id !== postId)]
                  : current.savedIds.filter((id) => id !== postId),
              }
            : current,
        );
      }
    },
    [active.savedIds, userId],
  );

  const isSaved = useCallback(
    (postId: string) => active.savedIds.includes(postId),
    [active.savedIds],
  );

  const value = useMemo(
    () => ({
      savedIds: active.savedIds,
      loading: active.loading,
      error: active.error,
      isSaved,
      toggleSaved,
      refresh,
    }),
    [active.error, active.loading, active.savedIds, isSaved, refresh, toggleSaved],
  );

  return <Context.Provider value={value}>{children}</Context.Provider>;
}

export function useSavedPosts() {
  const value = useContext(Context);
  if (!value) throw new Error('SavedPostsProvider is missing.');
  return value;
}
