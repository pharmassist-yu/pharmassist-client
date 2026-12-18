import { createContext, type ReactNode, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { AppState, type AppStateStatus } from 'react-native';
import { createEmptyHealthProfile, type HealthProfile } from '@/types/healthProfile';
import {
  ApiError,
  acquireCsrf,
  getCurrentSession,
  logout,
  reportUserActivity,
  subscribeSessionInvalid,
  type AuthenticatedPatient,
} from '@/services/api';
import {
  advanceSessionGeneration,
  clearNativeAuthToken,
  consumeNativeCredentialError,
  getNativeAuthToken,
  getSessionGeneration,
  hasPendingNativeLogout,
  isNativeAuthPlatform,
  isSessionGenerationCurrent,
} from '@/services/authTransport';

interface AuthSession {
  patient: AuthenticatedPatient;
}

interface AuthContextValue {
  session: AuthSession | null;
  status: 'initializing' | 'authenticated' | 'unauthenticated';
  authFeedback: string | null;
  sessionId: number;
  isAuthenticated: boolean;
  isInitializing: boolean;
  tcknRegistered: boolean;
  signIn: (patient: AuthenticatedPatient) => void;
  signOut: () => Promise<void>;
  retrySessionRestore: () => Promise<void>;
  retryLogout: () => Promise<void>;
  reportActivity: () => void;
  clearAuthFeedback: () => void;
  updateTcknRegistered: (registered: boolean) => void;
  healthProfile: HealthProfile | null;
  updateHealthProfile: (update: (current: HealthProfile) => HealthProfile) => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

function getApiErrorCode(error: ApiError): string | null {
  if (error.data && typeof error.data === 'object') {
    const code = (error.data as Record<string, unknown>).code;
    return typeof code === 'string' ? code : null;
  }
  return null;
}

interface AuthProviderProps {
  children: ReactNode;
}

export function AuthProvider({ children }: AuthProviderProps) {
  const [session, setSession] = useState<AuthSession | null>(null);
  const [status, setStatus] = useState<'initializing' | 'authenticated' | 'unauthenticated'>('initializing');
  const [authFeedback, setAuthFeedback] = useState<string | null>(null);
  const [sessionId, setSessionId] = useState(0);
  const [healthProfile, setHealthProfile] = useState<HealthProfile | null>(null);
  const lastActivityAt = useRef(0);
  const pendingLogoutRef = useRef(false);

  const clearSession = useCallback((feedback?: string) => {
    advanceSessionGeneration();
    setSession(null);
    setStatus('unauthenticated');
    setHealthProfile(null);
    setSessionId((current) => current + 1);
    lastActivityAt.current = 0;
    setAuthFeedback(feedback ?? null);
  }, []);

  const restoreSession = useCallback(async () => {
    const restoreGeneration = getSessionGeneration();
    setStatus((current) => (current === 'authenticated' ? current : 'initializing'));
    setAuthFeedback(null);

    if (isNativeAuthPlatform()) {
      const logoutPending = await hasPendingNativeLogout(restoreGeneration);
      const logoutStateError = consumeNativeCredentialError();
      if (!isSessionGenerationCurrent(restoreGeneration)) {
        return;
      }
      if (logoutPending === true) {
        clearSession(
          'Önceki oturum kapatılamadı. Bağlantıyı kontrol edip çıkış işlemini tekrar deneyin veya yeniden giriş yapın.',
        );
        return;
      }
      if (logoutPending === null || logoutStateError) {
        clearSession(
          logoutStateError ??
            'Oturum kapatılamadı. Güvenli çıkış durumu doğrulanamadı; tekrar deneyin veya yeniden giriş yapın.',
        );
        return;
      }

      const token = await getNativeAuthToken();
      const credentialError = consumeNativeCredentialError();
      if (!isSessionGenerationCurrent(restoreGeneration)) {
        return;
      }
      if (credentialError) {
        clearSession(credentialError);
        return;
      }
      if (!token) {
        clearSession();
        return;
      }
    }

    try {
      const patient = await getCurrentSession(restoreGeneration);
      if (!isSessionGenerationCurrent(restoreGeneration)) {
        return;
      }
      if (!isNativeAuthPlatform()) {
        await acquireCsrf(restoreGeneration);
      }
      if (!isSessionGenerationCurrent(restoreGeneration)) {
        return;
      }
      setSession((current) => {
        if (
          current &&
          current.patient.userId !== patient.userId
        ) {
          setSessionId((id) => id + 1);
          return { patient };
        }
        return { patient };
      });
      setHealthProfile(createEmptyHealthProfile());
      setStatus('authenticated');
      setAuthFeedback(null);
    } catch (error) {
      if (!isSessionGenerationCurrent(restoreGeneration)) {
        return;
      }
      if (error instanceof ApiError && error.code === 'PENDING_LOGOUT') {
        clearSession(error.userMessage);
      } else if (error instanceof ApiError && error.status === 401) {
        await clearNativeAuthToken();
        clearSession(
          getApiErrorCode(error) === 'SESSION_EXPIRED'
            ? 'Oturumunuzun süresi doldu. Lütfen tekrar giriş yapın.'
            : undefined,
        );
      } else if (error instanceof ApiError && error.code === 'NETWORK_ERROR') {
        setStatus('initializing');
        setAuthFeedback('Oturum doğrulanamadı. İnternet bağlantınızı kontrol edip yeniden deneyin.');
      } else {
        setStatus('initializing');
        setAuthFeedback('Oturum doğrulanamadı. Lütfen yeniden deneyin.');
      }
    }
  }, [clearSession]);

  useEffect(() => {
    const timer = setTimeout(() => void restoreSession(), 0);
    return () => clearTimeout(timer);
  }, [restoreSession]);

  useEffect(() => {
    const unsubscribe = subscribeSessionInvalid((invalidGeneration, errorCode) => {
      if (isSessionGenerationCurrent(invalidGeneration)) {
        clearSession(
          errorCode === 'SESSION_EXPIRED'
            ? 'Oturumunuzun süresi doldu. Lütfen tekrar giriş yapın.'
            : undefined,
        );
      }
    });
    return unsubscribe;
  }, [clearSession]);

  useEffect(() => {
    const subscription = AppState.addEventListener(
      'change',
      (nextState: AppStateStatus) => {
        if (nextState === 'active' && status === 'authenticated') {
          const resumeGeneration = getSessionGeneration();
          void getCurrentSession(resumeGeneration)
            .then((patient) => {
              if (!isSessionGenerationCurrent(resumeGeneration)) {
                return;
              }
              setSession((current) => {
                if (current && current.patient.userId !== patient.userId) {
                  setHealthProfile(createEmptyHealthProfile());
                  setSessionId((id) => id + 1);
                }
                return { patient };
              });
            })
            .catch((error) => {
              if (!isSessionGenerationCurrent(resumeGeneration)) {
                return;
              }
              if (error instanceof ApiError && error.code === 'PENDING_LOGOUT') {
                clearSession(error.userMessage);
              } else if (error instanceof ApiError && error.status === 401) {
                clearSession(
                  getApiErrorCode(error) === 'SESSION_EXPIRED'
                    ? 'Oturumunuzun süresi doldu. Lütfen tekrar giriş yapın.'
                    : undefined,
                );
              }
            });
        }
      },
    );
    return () => subscription.remove();
  }, [clearSession, status]);

  const reportActivity = useCallback(() => {
    if (status !== 'authenticated') {
      return;
    }
    const now = Date.now();
    if (lastActivityAt.current !== 0 && now - lastActivityAt.current < 60_000) {
      return;
    }
    lastActivityAt.current = now;
    void reportUserActivity().catch((error) => {
      if (!(error instanceof ApiError && error.status === 401)) {
        // Network activity failures are intentionally not used to invalidate a valid session.
      }
    });
  }, [status]);

  const signIn = useCallback((patient: AuthenticatedPatient) => {
    advanceSessionGeneration();
    setHealthProfile(createEmptyHealthProfile());
    setSession((current) => {
      if (!current || current.patient.userId !== patient.userId) {
        setSessionId((id) => id + 1);
      }
      return { patient };
    });
    setStatus('authenticated');
    setAuthFeedback(null);
    lastActivityAt.current = 0;
  }, []);

  const signOut = useCallback(async () => {
    if (pendingLogoutRef.current) {
      return;
    }
    pendingLogoutRef.current = true;
    clearSession();
    const logoutGeneration = getSessionGeneration();
    setAuthFeedback(null);
    try {
      const revoked = await logout(logoutGeneration);
      setAuthFeedback(
        revoked
          ? null
          : isNativeAuthPlatform()
            ? 'Sunucu oturumu kapatıldı ancak güvenli oturum bilgisi silinemedi. Cihazda tekrar giriş yapıp çıkış işlemini deneyin.'
            : 'Sunucu oturumu kapatıldı ancak bekleyen çıkış durumu tarayıcıdan silinemedi. Tarayıcı depolama ayarlarını kontrol edip çıkış işlemini tekrar deneyin.',
      );
    } catch (error) {
      const message =
        error instanceof ApiError
          ? error.status === 429
            ? 'Çok fazla oturumu kapatma denemesi yapıldı. Lütfen daha sonra tekrar deneyin.'
            : error.code === 'CONFIG_ERROR'
              ? error.userMessage
              : 'Oturum sunucudan kapatılamadı. Tekrar deneyebilir veya bağlantıyı kontrol edebilirsiniz.'
          : 'Oturum sunucudan kapatılamadı. Lütfen tekrar deneyin.';
      setAuthFeedback(message);
    } finally {
      pendingLogoutRef.current = false;
    }
  }, [clearSession]);

  const retryLogout = useCallback(async () => {
    if (!pendingLogoutRef.current) {
      await signOut();
    }
  }, [signOut]);

  const updateTcknRegistered = useCallback((registered: boolean) => {
    setSession((current) =>
      current
        ? {
            patient: {
              ...current.patient,
              tcknRegistered: registered,
            },
          }
        : current,
    );
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({
      session,
      status,
      authFeedback,
      sessionId,
      isAuthenticated: status === 'authenticated' && session !== null,
      isInitializing: status === 'initializing',
      tcknRegistered: session?.patient.tcknRegistered === true,
      signIn,
      signOut,
      retrySessionRestore: restoreSession,
      retryLogout,
      reportActivity,
      clearAuthFeedback: () => setAuthFeedback(null),
      updateTcknRegistered,
      healthProfile,
      updateHealthProfile: (update) =>
        setHealthProfile((current) => (current ? update(current) : current)),
    }),
    [
      authFeedback,
      healthProfile,
      reportActivity,
      restoreSession,
      session,
      sessionId,
      signIn,
      signOut,
      status,
      retryLogout,
      updateTcknRegistered,
    ],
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
