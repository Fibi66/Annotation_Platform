import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import type { SessionResponse, SignInRequest, User } from '../../shared/api';
import { api, SIGNED_OUT_EVENT } from './api';

interface SessionValue extends SessionResponse {
  loading: boolean;
  refresh: () => Promise<void>;
  signIn: (request: SignInRequest) => Promise<User>;
  signOut: () => Promise<void>;
  /** True from signing out on purpose until the next sign-in, so the sign-in page does not send the next person back to the last one's page. */
  signedOut: boolean;
}

const SessionContext = createContext<SessionValue | null>(null);

export function SessionProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<SessionResponse>({ user: null, failures: [] });
  const [loading, setLoading] = useState(true);
  const [signedOut, setSignedOut] = useState(false);

  const refresh = useCallback(async () => {
    try {
      setSession(await api<SessionResponse>('/api/session'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
    // Any request that comes back 401 means the session ended: look again, and the pages send the user to sign in.
    const onSignedOut = () => void refresh();
    window.addEventListener(SIGNED_OUT_EVENT, onSignedOut);
    return () => window.removeEventListener(SIGNED_OUT_EVENT, onSignedOut);
  }, [refresh]);

  const signIn = useCallback(
    async (request: SignInRequest) => {
      const { user } = await api<{ user: User }>('/api/session', { body: request });
      await refresh();
      setSignedOut(false);
      return user;
    },
    [refresh],
  );

  const signOut = useCallback(async () => {
    await api('/api/session', { method: 'DELETE' });
    setSignedOut(true);
    setSession({ user: null, failures: [] });
  }, []);

  const value = useMemo(
    () => ({ ...session, loading, refresh, signIn, signOut, signedOut }),
    [session, loading, refresh, signIn, signOut, signedOut],
  );
  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

export function useSession(): SessionValue {
  const value = useContext(SessionContext);
  if (!value) throw new Error('useSession must be used inside SessionProvider');
  return value;
}
