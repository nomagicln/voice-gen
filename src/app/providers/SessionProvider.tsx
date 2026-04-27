import React, { createContext, useContext, useEffect, useState } from 'react';
import { Session, loadSession, subscribeSession } from '../../store/session.js';

const Ctx = createContext<Session>({});

export function SessionProvider({ children }: { children: React.ReactNode }) {
  const [s, setS] = useState<Session>({});
  useEffect(() => { loadSession().then(setS); }, []);
  useEffect(() => subscribeSession(setS), []);
  return <Ctx.Provider value={s}>{children}</Ctx.Provider>;
}

export function useSession(): Session {
  return useContext(Ctx);
}
