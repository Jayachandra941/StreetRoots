import { createContext, useContext, useState, type Dispatch, type PropsWithChildren } from 'react';
import type { Area, NeighborhoodData } from '@/types/domain';
import { initialSession, reduceSession, type Action, type Session } from './session';

interface SessionValue {
  data: NeighborhoodData;
  area: Area;
  session: Session;
  dispatch: Dispatch<Action>;
}

const SessionContext = createContext<SessionValue | null>(null);

export function SessionProvider({ children, data }: PropsWithChildren<{ data: NeighborhoodData }>) {
  const owner = data.profile.id;
  const [scoped, setScoped] = useState(() => ({ owner, session: initialSession(data.areas[0].id) }));
  // Reset drafts and reactions before rendering a different account. Keep the router
  // mounted so a one-time email callback isn't exchanged again during this change.
  if (scoped.owner !== owner) setScoped({ owner, session: initialSession(data.areas[0].id) });
  const session = scoped.session;
  const dispatch: Dispatch<Action> = (action) =>
    setScoped((current) =>
      current.owner === owner ? { owner, session: reduceSession(current.session, action) } : current,
    );
  const area =
    (session.customArea && session.customArea.id === session.areaId ? session.customArea : undefined) ??
    data.areas.find((item) => item.id === session.areaId) ??
    data.areas[0];
  return (
    <SessionContext.Provider value={{ data, area, session, dispatch }}>
      {children}
    </SessionContext.Provider>
  );
}

export function useSession() {
  const value = useContext(SessionContext);
  if (!value) throw new Error('SessionProvider is missing.');
  return value;
}
