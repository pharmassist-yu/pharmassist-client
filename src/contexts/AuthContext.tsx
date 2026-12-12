import { createContext, type ReactNode, useContext, useMemo, useState } from 'react';
import { createEmptyHealthProfile, type HealthProfile } from '@/types/healthProfile';

interface AuthSession {
  token: string;
}

interface AuthContextValue {
  session: AuthSession | null;
  sessionId: number;
  isAuthenticated: boolean;
  signIn: (token: string) => void;
  signOut: () => void;
  healthProfile: HealthProfile | null;
  updateHealthProfile: (update: (current: HealthProfile) => HealthProfile) => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

interface AuthProviderProps {
  children: ReactNode;
}

export function AuthProvider({ children }: AuthProviderProps) {
  const [session, setSession] = useState<AuthSession | null>(null);
  const [sessionId, setSessionId] = useState(0);
  const [healthProfile, setHealthProfile] = useState<HealthProfile | null>(null);

  const value = useMemo<AuthContextValue>(
    () => ({
      session,
      sessionId,
      isAuthenticated: session !== null,
      signIn: (token) => {
        setHealthProfile(createEmptyHealthProfile());
        setSessionId((current) => current + 1);
        setSession({ token });
      },
      signOut: () => {
        setHealthProfile(null);
        setSession(null);
      },
      healthProfile,
      updateHealthProfile: (update) =>
        setHealthProfile((current) => (current ? update(current) : current)),
    }),
    [healthProfile, session, sessionId],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);
  if (context === null) {
    throw new Error('useAuth must be used within an AuthProvider.');
  }
  return context;
}
