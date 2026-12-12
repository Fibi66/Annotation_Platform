import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import type { SessionResponse } from '../../shared/api';
import { api, SIGNED_OUT_EVENT } from './api';

interface SessionValue extends SessionResponse {
  loading: boolean;
  refresh: () => Promise<void>;
  signIn: (userId: string) => Promise<void>;
  signOut: () => Promise<void>;
}

const SessionContext = createContext<SessionValue | null>(null);

export function SessionProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<SessionResponse>({ user: null, users: [], failures: [] });
  const [loading, setLoading] = useState(true);

  const refresh = useCallback(async () => {
    const next = await api<SessionResponse>('/api/session');
    setSession(next);
    setLoading(false);
  }, []);

  useEffect(() => {
    void refresh();
    const onSignedOut = () => void refresh();
    window.addEventListener(SIGNED_OUT_EVENT, onSignedOut);
    return () => window.removeEventListener(SIGNED_OUT_EVENT, onSignedOut);
  }, [refresh]);

  const signIn = useCallback(
    async (userId: string) => {
      await api('/api/session', { body: { userId } });
      await refresh();
    },
    [refresh],
  );

  const signOut = useCallback(async () => {
    await api('/api/session', { method: 'DELETE' });
    await refresh();
  }, [refresh]);

  const value = useMemo(() => ({ ...session, loading, refresh, signIn, signOut }), [session, loading, refresh, signIn, signOut]);
  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

export function useSession(): SessionValue {
  const value = useContext(SessionContext);
  if (!value) throw new Error('useSession must be used inside SessionProvider');
  return value;
}
