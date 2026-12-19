import { parseInt64Json, stringifyInt64Body } from '@/services/int64Json';
import {
  advanceSessionGeneration,
  clearWebLogoutPending,
  clearNativeAuthToken,
  consumeNativeCredentialError,
  getNativeAuthToken,
  getSessionGeneration,
  hasPendingNativeLogout,
  hasPendingWebLogout,
  isNativeAuthPlatform,
  isSessionGenerationCurrent,
  markNativeLogoutPending,
  markWebLogoutPending,
  setNativeAuthToken,
} from '@/services/authTransport';

export interface RegistrationRequest {
  fullName: string;
  email: string;
  password: string;
}

export interface LoginRequest {
  email: string;
  password: string;
}

export interface AuthenticatedPatient {
  userId: string;
  fullName: string;
  email?: string;
  role: 'PATIENT' | 'HEALTHCARE_PERSONNEL' | 'ADMIN';
  tcknRegistered: boolean;
}

export type TcknRegistrationResult =
  | { success: true }
  | { success: false; error: 'identifier-conflict' };

export type RegistrationResult =
  | { success: true }
  | { success: false; error: 'email-already-registered' };

export type LoginResult =
  | { success: true; patient: AuthenticatedPatient }
  | { success: false; error: 'invalid-credentials' };

const DEFAULT_TIMEOUT_MS = 8000;

const rawBaseUrl = process.env.EXPO_PUBLIC_API_URL?.trim() ?? '';
export const API_BASE_URL = rawBaseUrl.replace(/\/+$/, '');

let webCsrfToken: string | null = null;
const sessionInvalidListeners = new Set<(generation: number, errorCode: string | null) => void>();
let loginOperationInProgress = false;
let logoutOperationInProgress = false;
let tcknRegistrationInProgress = false;

export function subscribeSessionInvalid(
  listener: (generation: number, errorCode: string | null) => void,
): () => void {
  sessionInvalidListeners.add(listener);
  return () => sessionInvalidListeners.delete(listener);
}

function notifySessionInvalid(errorCode: string | null): void {
  const invalidGeneration = getSessionGeneration();
  sessionInvalidListeners.forEach((listener) => listener(invalidGeneration, errorCode));
}

function getBackendErrorCode(data: unknown): string | null {
  if (data && typeof data === 'object') {
    const code = (data as Record<string, unknown>).code;
    return typeof code === 'string' ? code : null;
  }
  return null;
}

export type ApiErrorCode =
  | 'CONFIG_ERROR'
  | 'PENDING_LOGOUT'
  | 'TIMEOUT'
  | 'NETWORK_ERROR'
  | 'HTTP_ERROR'
  | 'INVALID_RESPONSE';

export class ApiError extends Error {
  readonly code: ApiErrorCode;
  readonly status?: number;
  readonly userMessage: string;
  readonly data?: unknown;
  readonly retryAfterSeconds?: number;

  constructor(
    message: string,
    options: {
      code: ApiErrorCode;
      userMessage: string;
      status?: number;
      data?: unknown;
      retryAfterSeconds?: number;
    },
  ) {
    super(message);
    this.name = 'ApiError';
    this.code = options.code;
    this.status = options.status;
    this.userMessage = options.userMessage;
    this.data = options.data;
    this.retryAfterSeconds = options.retryAfterSeconds;
  }
}

export interface ApiRequestOptions {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  body?: unknown;
  headers?: Record<string, string>;
  timeoutMs?: number;
  signal?: AbortSignal;
  csrf?: boolean;
  retryCsrf?: boolean;
  sessionGeneration?: number;
  suppressSessionInvalidation?: boolean;
  preserveInt64?: boolean;
}

export interface PingResult {
  statusCode: number;
  message: string;
}

function buildApiUrl(path: string): string {
  if (!API_BASE_URL) {
    throw new ApiError('EXPO_PUBLIC_API_URL environment variable is not configured.', {
      code: 'CONFIG_ERROR',
      userMessage:
        'Sunucu adresi yapılandırılmamış. Lütfen .env dosyasında EXPO_PUBLIC_API_URL değerini tanımlayın.',
    });
  }

  const normalizedPath = path.startsWith('/') ? path : `/${path}`;

  if (API_BASE_URL.endsWith('/api/v1') && normalizedPath.startsWith('/api/v1/')) {
    return `${API_BASE_URL}${normalizedPath.slice('/api/v1'.length)}`;
  }
  // Avoid duplicate /api/api prefix if EXPO_PUBLIC_API_URL already ends with /api.
  if (API_BASE_URL.endsWith('/api') && normalizedPath.startsWith('/api/')) {
    return `${API_BASE_URL}${normalizedPath.slice(4)}`;
  }

  return `${API_BASE_URL}${normalizedPath}`;
}

export function getEndpointUrl(path: string): string | null {
  if (!API_BASE_URL) {
    return null;
  }
  return buildApiUrl(path);
}

function mapHttpStatusToUserMessage(status: number): string {
  if (status === 400 || status === 422) {
    return 'Geçersiz istek parametreleri gönderildi. Lütfen girdinizi kontrol edin.';
  }
  if (status === 401) {
    return 'Oturum doğrulaması başarısız oldu (401).';
  }
  if (status === 403) {
    return 'Bu işlem için yetkiniz bulunmuyor (403).';
  }
  if (status === 404) {
    return 'İstenen sunucu uç noktası bulunamadı (404).';
  }
  if (status === 429) {
    return 'Çok fazla istek gönderildi. Lütfen kısa bir süre sonra tekrar deneyin.';
  }
  if (status >= 500) {
    return `Sunucu tarafında bir hata oluştu (${status}). Lütfen daha sonra tekrar deneyin.`;
  }
  return `Sunucu isteği reddetti (HTTP ${status}).`;
}

function parseResponseBody(rawText: string, preserveInt64 = false): unknown {
  const trimmed = rawText.trim();
  if (!trimmed) {
    return null;
  }

  try {
    return preserveInt64 ? parseInt64Json(trimmed) : JSON.parse(trimmed) as unknown;
  } catch {
    return trimmed;
  }
}

function extractReadableResponse(data: unknown, statusCode: number): string {
  if (typeof data === 'string' && data.trim().length > 0) {
    return data.trim();
  }

  if (data && typeof data === 'object') {
    const record = data as Record<string, unknown>;
    if (typeof record.message === 'string' && record.message.trim().length > 0) {
      return record.message.trim();
    }
    if (typeof record.status === 'string' && record.status.trim().length > 0) {
      return record.status.trim();
    }
    return JSON.stringify(data);
  }

  return `HTTP ${statusCode} OK`;
}

export async function apiRequest<T = unknown>(
  path: string,
  options: ApiRequestOptions = {},
): Promise<{ status: number; data: T; token?: string }> {
  const {
    method = 'GET',
    body,
    headers = {},
    timeoutMs = DEFAULT_TIMEOUT_MS,
    signal,
    csrf = false,
    retryCsrf = true,
    sessionGeneration,
    suppressSessionInvalidation = false,
    preserveInt64 = false,
  } = options;
  const url = buildApiUrl(path);
  const requestGeneration =
    sessionGeneration === undefined ? getSessionGeneration() : sessionGeneration;

  const controller = new AbortController();
  let timedOut = false;

  const handleExternalAbort = () => {
    controller.abort();
  };

  if (signal) {
    if (signal.aborted) {
      controller.abort();
    } else {
      signal.addEventListener('abort', handleExternalAbort);
    }
  }

  const timeoutId = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);

  try {
    const assertDispatchCurrent = () => {
      if (controller.signal.aborted) {
        throw new Error('Request aborted.');
      }
      if (!isSessionGenerationCurrent(requestGeneration)) {
        throw new ApiError('Request belongs to a cancelled or superseded session.', {
          code: 'CONFIG_ERROR',
          userMessage: 'İşlem iptal edildi.',
        });
      }
    };
    assertDispatchCurrent();
    const requestHeaders: Record<string, string> = {
      Accept: 'application/json, text/plain',
      ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      ...headers,
    };

    if (isNativeAuthPlatform()) {
      const nativeToken = await getNativeAuthToken();
      if (
        nativeToken &&
        requestHeaders['X-Auth-Transport'] !== 'native'
      ) {
        requestHeaders['X-Auth-Token'] = nativeToken;
      }
    } else if (csrf) {
      const csrfToken = webCsrfToken;
      if (csrfToken) {
        requestHeaders['X-CSRF-TOKEN'] = csrfToken;
      }
    }

    assertDispatchCurrent();
    const response = await fetch(url, {
      method,
      headers: requestHeaders,
      body: body !== undefined ? (preserveInt64 ? stringifyInt64Body(body) : JSON.stringify(body)) : undefined,
      signal: controller.signal,
      credentials: isNativeAuthPlatform() ? 'omit' : 'include',
    });

    const rawText = await response.text();
    const parsedData = parseResponseBody(rawText, preserveInt64);

    if (!response.ok) {
      if (
        response.status === 403 &&
        csrf &&
        retryCsrf &&
        !controller.signal.aborted &&
        getBackendErrorCode(parsedData) === 'CSRF_INVALID' &&
        isSessionGenerationCurrent(requestGeneration)
      ) {
        clearTimeout(timeoutId);
        await acquireCsrf(requestGeneration);
        if (!isSessionGenerationCurrent(requestGeneration)) {
          throw new ApiError('The CSRF retry belongs to a superseded session.', {
            code: 'CONFIG_ERROR',
            userMessage: 'Güvenlik doğrulaması iptal edildi.',
          });
        }
        return apiRequest<T>(path, {
          ...options,
          retryCsrf: false,
          sessionGeneration: requestGeneration,
        });
      }

      if (response.status === 401) {
        if (isSessionGenerationCurrent(requestGeneration)) {
          await clearNativeAuthToken(requestGeneration);
          if (!suppressSessionInvalidation) {
            notifySessionInvalid(getBackendErrorCode(parsedData));
          }
        }
      }

      throw new ApiError(`HTTP ${response.status} error for ${method} ${url}`, {
        code: 'HTTP_ERROR',
        status: response.status,
        userMessage: mapHttpStatusToUserMessage(response.status),
        data: parsedData,
        retryAfterSeconds: parseRetryAfter(response.headers.get('Retry-After')),
      });
    }

    return {
      status: response.status,
      data: parsedData as T,
      token: response.headers.get('X-Auth-Token')?.trim() || undefined,
    };
  } catch (error) {
    if (error instanceof ApiError) {
      throw error;
    }

    if (signal?.aborted) {
      throw error;
    }

    if (timedOut) {
      throw new ApiError(`Request timed out after ${timeoutMs}ms (${method} ${url})`, {
        code: 'TIMEOUT',
        userMessage:
          'Sunucuya bağlanılamadı (zaman aşımı). Sunucunun çalıştığını ve aynı ağda olduğunuzu kontrol edin.',
      });
    }

    const technicalMessage =
      error instanceof Error ? error.message : `Network request failed (${method} ${url})`;

    throw new ApiError(technicalMessage, {
      code: 'NETWORK_ERROR',
      userMessage:
        'Sunucuya ulaşılamıyor. Backend sunucusunun açık olduğunu ve internet/Wi-Fi bağlantınızı kontrol edin.',
    });
  } finally {
    clearTimeout(timeoutId);
    signal?.removeEventListener('abort', handleExternalAbort);
  }
}

function parseRetryAfter(value: string | null): number | undefined {
  if (!value || !/^\d+$/.test(value)) {
    return undefined;
  }
  const seconds = Number(value);
  return Number.isSafeInteger(seconds) ? seconds : undefined;
}

export async function pingBackend(signal?: AbortSignal): Promise<PingResult> {
  const { status, data } = await apiRequest<unknown>('/api/ping', {
    method: 'GET',
    signal,
  });

  return {
    statusCode: status,
    message: extractReadableResponse(data, status),
  };
}

export async function acquireCsrf(
  sessionGeneration = getSessionGeneration(),
): Promise<string> {
  if (isNativeAuthPlatform()) {
    throw new ApiError('CSRF is not applicable to native authentication.', {
      code: 'CONFIG_ERROR',
      userMessage: 'Bu istemci türü CSRF anahtarı kullanmaz.',
    });
  }

  const { data } = await apiRequest<{ headerName?: string; token?: string }>('/api/v1/auth/csrf', {
    method: 'GET',
    sessionGeneration,
  });
  if (!isSessionGenerationCurrent(sessionGeneration)) {
    throw new ApiError('The CSRF result belongs to a superseded session.', {
      code: 'CONFIG_ERROR',
      userMessage: 'Güvenlik doğrulaması iptal edildi.',
    });
  }
  if (!data || typeof data.token !== 'string' || data.token.trim().length === 0) {
    throw new ApiError('Invalid CSRF response.', {
      code: 'INVALID_RESPONSE',
      userMessage: 'Güvenlik doğrulaması alınamadı. Lütfen tekrar deneyin.',
    });
  }
  webCsrfToken = data.token;
  return data.token;
}

export function clearWebCsrf(): void {
  webCsrfToken = null;
}

export async function register(input: RegistrationRequest): Promise<RegistrationResult> {
  const registrationGeneration = getSessionGeneration();
  const headers: Record<string, string> = {};
  if (isNativeAuthPlatform()) {
    headers['X-Auth-Transport'] = 'native';
  } else if (!webCsrfToken) {
    await acquireCsrf(registrationGeneration);
  }

  try {
    await apiRequest<{ message: string }>('/api/v1/auth/register', {
      method: 'POST',
      headers,
      body: {
        fullName: input.fullName,
        email: input.email.normalize('NFC').trim().toLowerCase(),
        password: input.password.normalize('NFC'),
      },
      csrf: !isNativeAuthPlatform(),
      sessionGeneration: registrationGeneration,
    });
    return { success: true };
  } catch (error) {
    if (
      error instanceof ApiError &&
      error.status === 409 &&
      getBackendErrorCode(error.data) === 'REGISTRATION_CONFLICT'
    ) {
      return { success: false, error: 'email-already-registered' };
    }
    throw error;
  }
}

export async function registerTckn(tckn: string): Promise<TcknRegistrationResult> {
  if (tcknRegistrationInProgress) {
    throw new ApiError('TCKN registration already in progress.', {
      code: 'CONFIG_ERROR',
      userMessage: 'Kayıt isteği devam ediyor. Lütfen bekleyin.',
    });
  }
  tcknRegistrationInProgress = true;

  try {
    const registrationGeneration = getSessionGeneration();
    if (!isNativeAuthPlatform() && !webCsrfToken) {
      await acquireCsrf(registrationGeneration);
    }

    const { data } = await apiRequest<{ tcknRegistered?: unknown }>('/api/v1/profile/tckn', {
      method: 'PUT',
      body: { tckn },
      csrf: !isNativeAuthPlatform(),
      sessionGeneration: registrationGeneration,
    });

    if (!data || data.tcknRegistered !== true) {
      throw new ApiError('Invalid TCKN registration response.', {
        code: 'INVALID_RESPONSE',
        userMessage: 'Kayıt durumu sunucudan doğrulanamadı. Lütfen tekrar deneyin.',
      });
    }
    if (!isSessionGenerationCurrent(registrationGeneration)) {
      throw new ApiError('TCKN registration belongs to a superseded session.', {
        code: 'CONFIG_ERROR',
        userMessage: 'Oturum değiştiği için kayıt doğrulanamadı. Lütfen yeniden deneyin.',
      });
    }

    return { success: true };
  } catch (error) {
    if (
      error instanceof ApiError &&
      error.status === 409 &&
      getBackendErrorCode(error.data) === 'TCKN_REGISTRATION_CONFLICT'
    ) {
      return { success: false, error: 'identifier-conflict' };
    }
    throw error;
  } finally {
    tcknRegistrationInProgress = false;
  }
}

export async function login(input: LoginRequest): Promise<LoginResult> {
  if (loginOperationInProgress || logoutOperationInProgress) {
    throw new ApiError('Authentication operation already in progress.', {
      code: 'CONFIG_ERROR',
      userMessage: 'Başka bir oturum işlemi devam ediyor. Lütfen bekleyip tekrar deneyin.',
    });
  }
  loginOperationInProgress = true;
  const loginGeneration = getSessionGeneration();
  const headers: Record<string, string> = {};
  if (isNativeAuthPlatform()) {
    headers['X-Auth-Transport'] = 'native';
  }

  try {
    if (!isNativeAuthPlatform() && !webCsrfToken) {
      await acquireCsrf(loginGeneration);
    }
    const response = await apiRequest<AuthenticatedPatient>('/api/v1/auth/login', {
      method: 'POST',
      headers,
      body: {
        email: input.email.normalize('NFC').trim().toLowerCase(),
        password: input.password.normalize('NFC'),
      },
      csrf: !isNativeAuthPlatform(),
      sessionGeneration: loginGeneration,
    });

    if (!isSessionGenerationCurrent(loginGeneration)) {
      throw new ApiError('The login result belongs to a superseded session.', {
        code: 'CONFIG_ERROR',
        userMessage: 'Giriş işlemi iptal edildi. Lütfen yeniden deneyin.',
      });
    }

    const patient = response.data;
    if (
      !patient ||
      typeof patient.userId !== 'string' ||
      typeof patient.fullName !== 'string' ||
      patient.role !== 'PATIENT' ||
      typeof patient.tcknRegistered !== 'boolean'
    ) {
      throw new ApiError('Invalid login response.', {
        code: 'INVALID_RESPONSE',
        userMessage: 'Sunucudan geçersiz oturum bilgisi alındı.',
      });
    }

    if (isNativeAuthPlatform()) {
      if (!response.token) {
        throw new ApiError('Missing native session credential.', {
          code: 'INVALID_RESPONSE',
          userMessage: 'Sunucudan oturum bilgisi alınamadı.',
        });
      }
      const stored = await setNativeAuthToken(response.token, loginGeneration);
      if (!stored || !isSessionGenerationCurrent(loginGeneration)) {
        await clearNativeAuthToken(loginGeneration);
        throw new ApiError('SecureStore write failed.', {
          code: 'CONFIG_ERROR',
          userMessage: 'Güvenli oturum bilgisi kaydedilemedi. Lütfen yeniden giriş yapmayı deneyin.',
        });
      }
      advanceSessionGeneration();
    } else {
      clearWebCsrf();
      await acquireCsrf(loginGeneration);
      if (!isSessionGenerationCurrent(loginGeneration)) {
        throw new ApiError('The login result belongs to a superseded session.', {
          code: 'CONFIG_ERROR',
          userMessage: 'Giriş işlemi iptal edildi. Lütfen yeniden deneyin.',
        });
      }
      const pendingLogout = hasPendingWebLogout();
      if (pendingLogout === null) {
        throw new ApiError('Unable to verify pending web logout state after login.', {
          code: 'CONFIG_ERROR',
          userMessage:
            'Bekleyen çıkış durumu doğrulanamadı. Tarayıcı depolama ayarlarını kontrol edip tekrar deneyin.',
        });
      }
      if (pendingLogout && !clearWebLogoutPending(loginGeneration)) {
        throw new ApiError('Unable to clear pending web logout state after login.', {
          code: 'CONFIG_ERROR',
          userMessage:
            'Giriş başarılı ancak bekleyen çıkış durumu tarayıcıdan silinemedi. Lütfen tekrar deneyin.',
        });
      }
      advanceSessionGeneration();
    }

    return {
      success: true,
      patient: {
        ...patient,
        email: input.email.normalize('NFC').trim().toLowerCase(),
        tcknRegistered: patient.tcknRegistered,
      },
    };
  } catch (error) {
    if (error instanceof ApiError && error.status === 401) {
      return { success: false, error: 'invalid-credentials' };
    }
    throw error;
  } finally {
    loginOperationInProgress = false;
  }
}

export async function getCurrentSession(
  sessionGeneration = getSessionGeneration(),
): Promise<AuthenticatedPatient> {
  if (isNativeAuthPlatform()) {
    const pendingLogout = await hasPendingNativeLogout(sessionGeneration);
    if (!isSessionGenerationCurrent(sessionGeneration)) {
      throw new ApiError('Session restoration belongs to a superseded session.', {
        code: 'CONFIG_ERROR',
        userMessage: 'Oturum doğrulaması iptal edildi.',
      });
    }
    const credentialError = consumeNativeCredentialError();
    if (pendingLogout === true) {
      throw new ApiError('Native session restoration is blocked by a pending logout.', {
        code: 'PENDING_LOGOUT',
        userMessage:
          'Önceki oturum kapatılamadı. Bağlantıyı kontrol edip çıkış işlemini tekrar deneyin veya yeniden giriş yapın.',
      });
    }
    if (pendingLogout === null || credentialError) {
      throw new ApiError('Unable to verify pending native logout state.', {
        code: 'CONFIG_ERROR',
        userMessage:
          credentialError ??
          'Oturum kapatılamadı. Güvenli çıkış durumu doğrulanamadı; tekrar deneyin veya yeniden giriş yapın.',
      });
    }
  } else {
    const pendingLogout = hasPendingWebLogout();
    if (!isSessionGenerationCurrent(sessionGeneration)) {
      throw new ApiError('Session restoration belongs to a superseded session.', {
        code: 'CONFIG_ERROR',
        userMessage: 'Oturum doğrulaması iptal edildi.',
      });
    }
    if (pendingLogout === true) {
      throw new ApiError('Web session restoration is blocked by a pending logout.', {
        code: 'PENDING_LOGOUT',
        userMessage:
          'Önceki oturum kapatılamadı. Bağlantıyı kontrol edip çıkış işlemini tekrar deneyin veya yeniden giriş yapın.',
      });
    }
    if (pendingLogout === null) {
      throw new ApiError('Unable to verify pending web logout state.', {
        code: 'CONFIG_ERROR',
        userMessage:
          'Bekleyen çıkış durumu doğrulanamadı. Tarayıcı depolama ayarlarını kontrol edip tekrar deneyin.',
      });
    }
  }
  const { data } = await apiRequest<AuthenticatedPatient>('/api/v1/auth/me', {
    method: 'GET',
    sessionGeneration,
  });
  if (!isSessionGenerationCurrent(sessionGeneration)) {
    throw new ApiError('The session restoration result belongs to a superseded session.', {
      code: 'CONFIG_ERROR',
      userMessage: 'Oturum doğrulaması iptal edildi.',
    });
  }
  if (
    !data ||
    typeof data.userId !== 'string' ||
    typeof data.fullName !== 'string' ||
    data.role !== 'PATIENT' ||
    typeof data.tcknRegistered !== 'boolean'
  ) {
    throw new ApiError('Invalid session response.', {
      code: 'INVALID_RESPONSE',
      userMessage: 'Sunucudan geçersiz oturum bilgisi alındı.',
    });
  }
  return {
    ...data,
    tcknRegistered: data.tcknRegistered,
  };
}

export async function reportUserActivity(): Promise<void> {
  const activityGeneration = getSessionGeneration();
  await apiRequest<unknown>('/api/v1/auth/activity', {
    method: 'POST',
    csrf: !isNativeAuthPlatform(),
    sessionGeneration: activityGeneration,
  });
}

export async function logout(
  logoutGeneration = getSessionGeneration(),
): Promise<boolean> {
  if (logoutOperationInProgress || loginOperationInProgress) {
    return false;
  }
  logoutOperationInProgress = true;
  try {
    if (isNativeAuthPlatform()) {
      const intentRecorded = await markNativeLogoutPending(logoutGeneration);
      if (!intentRecorded) {
        if (!isSessionGenerationCurrent(logoutGeneration)) {
          return false;
        }
        const intentError = consumeNativeCredentialError();
        const credentialCleared = await clearNativeAuthToken(logoutGeneration);
        const cleanupError = consumeNativeCredentialError();
        if (credentialCleared && isSessionGenerationCurrent(logoutGeneration)) {
          advanceSessionGeneration();
        }
        throw new ApiError('Failed to persist native logout intent.', {
          code: 'CONFIG_ERROR',
          userMessage: credentialCleared
            ? 'Güvenli çıkış durumu kaydedilemedi. Cihazdaki oturum bilgisi silindi; lütfen yeniden giriş yapın.'
            : cleanupError ??
              intentError ??
              'Oturum kapatılamadı. Güvenli oturum bilgisi silinemedi; tekrar deneyin.',
        });
      }
    } else if (!markWebLogoutPending(logoutGeneration)) {
      if (!isSessionGenerationCurrent(logoutGeneration)) {
        return false;
      }
      throw new ApiError('Failed to persist web logout intent.', {
        code: 'CONFIG_ERROR',
        userMessage:
          'Çıkış isteği gönderilemedi. Bekleyen çıkış durumu tarayıcıya kaydedilemedi; tarayıcı depolamasını etkinleştirip tekrar deneyin.',
      });
    }
    await apiRequest<unknown>('/api/v1/auth/logout', {
      method: 'POST',
      csrf: !isNativeAuthPlatform(),
      sessionGeneration: logoutGeneration,
      suppressSessionInvalidation: true,
    });
    if (!isSessionGenerationCurrent(logoutGeneration)) {
      return false;
    }
    const credentialCleared = await clearNativeAuthToken(logoutGeneration);
    if (!isSessionGenerationCurrent(logoutGeneration)) {
      return false;
    }
    const logoutIntentCleared = clearWebLogoutPending(logoutGeneration);
    clearWebCsrf();
    advanceSessionGeneration();
    return credentialCleared && logoutIntentCleared;
  } catch (error) {
    if (
      error instanceof ApiError &&
      error.status === 401 &&
      isSessionGenerationCurrent(logoutGeneration)
    ) {
      const credentialCleared = await clearNativeAuthToken(logoutGeneration);
      if (!credentialCleared || !isSessionGenerationCurrent(logoutGeneration)) {
        return false;
      }
      if (!clearWebLogoutPending(logoutGeneration)) {
        return false;
      }
      clearWebCsrf();
      advanceSessionGeneration();
      return true;
    }
    throw error;
  } finally {
    logoutOperationInProgress = false;
  }
}
