const NATIVE_AUTH_TOKEN_KEY = 'pharmassist.native-auth-token';
const NATIVE_PENDING_LOGOUT_PREFIX = 'pharmassist-pending-logout:v1:';
const WEB_PENDING_LOGOUT_KEY = 'pharmassist.pending-logout.v1';
let platformOverride: boolean | null = null;
let credentialStoreOverride: {
  getItemAsync?: (key: string) => Promise<string | null>;
  setItemAsync?: (key: string, value: string) => Promise<void>;
  deleteItemAsync?: (key: string) => Promise<void>;
} | null = null;
type WebLogoutStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;
let webLogoutStorageOverride: WebLogoutStorage | null = null;
let nativeCredentialError: string | null = null;
let sessionGeneration = 0;
let credentialOperationQueue: Promise<unknown> = Promise.resolve();

type CredentialStore = {
  getItemAsync?: (key: string) => Promise<string | null>;
  setItemAsync?: (key: string, value: string) => Promise<void>;
  deleteItemAsync?: (key: string) => Promise<void>;
};

async function getSecureStore(): Promise<CredentialStore> {
  if (credentialStoreOverride) {
    return credentialStoreOverride;
  }
  return import('expo-secure-store') as Promise<CredentialStore>;
}

function enqueueCredentialOperation<T>(
  generation: number,
  operation: (store: CredentialStore) => Promise<T>,
): Promise<T | null> {
  const queued = credentialOperationQueue.then(async () => {
    if (!isSessionGenerationCurrent(generation)) {
      return null;
    }
    const store = await getSecureStore();
    if (!isSessionGenerationCurrent(generation)) {
      return null;
    }
    return operation(store);
  });
  credentialOperationQueue = queued.catch(() => null);
  return queued;
}

export const isNativeAuthPlatform = () =>
  platformOverride ??
  (typeof navigator !== 'undefined' && navigator.product === 'ReactNative');

function getWebLogoutStorage(): WebLogoutStorage | null {
  if (webLogoutStorageOverride) {
    return webLogoutStorageOverride;
  }
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
}

export function setAuthTransportForTests(
  platform: 'native' | 'web',
  store?: {
    getItemAsync?: (key: string) => Promise<string | null>;
    setItemAsync?: (key: string, value: string) => Promise<void>;
    deleteItemAsync?: (key: string) => Promise<void>;
  },
  webLogoutStorage?: WebLogoutStorage,
): void {
  platformOverride = platform === 'native';
  credentialStoreOverride = store ?? null;
  webLogoutStorageOverride = webLogoutStorage ?? null;
  nativeCredentialError = null;
}

export function resetAuthTransportTestOverrides(): void {
  platformOverride = null;
  credentialStoreOverride = null;
  webLogoutStorageOverride = null;
  nativeCredentialError = null;
}

export function hasPendingWebLogout(): boolean | null {
  if (isNativeAuthPlatform()) {
    return false;
  }
  const storage = getWebLogoutStorage();
  if (!storage) {
    return null;
  }
  try {
    return storage.getItem(WEB_PENDING_LOGOUT_KEY) !== null;
  } catch {
    return null;
  }
}

export function markWebLogoutPending(generation = getSessionGeneration()): boolean {
  if (isNativeAuthPlatform()) {
    return true;
  }
  if (!isSessionGenerationCurrent(generation)) {
    return false;
  }
  const storage = getWebLogoutStorage();
  if (!storage) {
    return false;
  }
  try {
    storage.setItem(WEB_PENDING_LOGOUT_KEY, '1');
    return (
      isSessionGenerationCurrent(generation) && storage.getItem(WEB_PENDING_LOGOUT_KEY) === '1'
    );
  } catch {
    return false;
  }
}

export function clearWebLogoutPending(generation = getSessionGeneration()): boolean {
  if (isNativeAuthPlatform()) {
    return true;
  }
  if (!isSessionGenerationCurrent(generation)) {
    return false;
  }
  const storage = getWebLogoutStorage();
  if (!storage) {
    return false;
  }
  try {
    storage.removeItem(WEB_PENDING_LOGOUT_KEY);
    return (
      isSessionGenerationCurrent(generation) && storage.getItem(WEB_PENDING_LOGOUT_KEY) === null
    );
  } catch {
    return false;
  }
}

export async function getNativeAuthToken(): Promise<string | null> {
  if (!isNativeAuthPlatform()) {
    return null;
  }
  const generation = getSessionGeneration();
  try {
    const result = await enqueueCredentialOperation(generation, async (store) => {
      const getItem = store.getItemAsync;
      if (!getItem) {
        return null;
      }
      const storedValue = await getItem(NATIVE_AUTH_TOKEN_KEY);
      return storedValue?.startsWith(NATIVE_PENDING_LOGOUT_PREFIX)
        ? storedValue.slice(NATIVE_PENDING_LOGOUT_PREFIX.length)
        : storedValue;
    });
    if (!isSessionGenerationCurrent(generation)) {
      return null;
    }
    const token = result ?? null;
    nativeCredentialError = null;
    return token?.trim() ? token : null;
  } catch {
    nativeCredentialError =
      'Güvenli oturum bilgisi okunamadı. Uygulamayı yeniden açıp tekrar deneyin.';
    return null;
  }
}

export async function hasPendingNativeLogout(
  generation = getSessionGeneration(),
): Promise<boolean | null> {
  if (!isNativeAuthPlatform()) {
    return false;
  }
  try {
    const result = await enqueueCredentialOperation(generation, async (store) => {
      const getItem = store.getItemAsync;
      if (!getItem) {
        throw new Error('SecureStore read is unavailable.');
      }
      const storedValue = await getItem(NATIVE_AUTH_TOKEN_KEY);
      return storedValue?.startsWith(NATIVE_PENDING_LOGOUT_PREFIX) ?? false;
    });
    if (!isSessionGenerationCurrent(generation)) {
      return null;
    }
    if (result === null) {
      throw new Error('Pending logout state could not be read.');
    }
    nativeCredentialError = null;
    return result;
  } catch {
    nativeCredentialError =
      'Oturum kapatılamadı. Güvenli çıkış durumu okunamadı; tekrar deneyin veya yeniden giriş yapın.';
    return null;
  }
}

export async function markNativeLogoutPending(
  generation = getSessionGeneration(),
): Promise<boolean> {
  if (!isNativeAuthPlatform()) {
    return true;
  }
  try {
    const result = await enqueueCredentialOperation(generation, async (store) => {
      const getItem = store.getItemAsync;
      const setItem = store.setItemAsync;
      if (!getItem || !setItem) {
        throw new Error('SecureStore logout intent storage is unavailable.');
      }
      const storedValue = await getItem(NATIVE_AUTH_TOKEN_KEY);
      if (!storedValue?.trim()) {
        return false;
      }
      if (storedValue.startsWith(NATIVE_PENDING_LOGOUT_PREFIX)) {
        return true;
      }
      await setItem(NATIVE_AUTH_TOKEN_KEY, `${NATIVE_PENDING_LOGOUT_PREFIX}${storedValue}`);
      if (!isSessionGenerationCurrent(generation)) {
        return false;
      }
      return true;
    });
    if (result !== true) {
      if (isSessionGenerationCurrent(generation)) {
        nativeCredentialError =
          'Oturum kapatılamadı. Güvenli çıkış durumu kaydedilemedi; tekrar deneyin.';
      }
      return false;
    }
    nativeCredentialError = null;
    return true;
  } catch {
    nativeCredentialError =
      'Oturum kapatılamadı. Güvenli çıkış durumu kaydedilemedi; tekrar deneyin.';
    return false;
  }
}

export async function setNativeAuthToken(
  token: string,
  generation = getSessionGeneration(),
): Promise<boolean> {
  if (!isNativeAuthPlatform()) {
    return true;
  }
  try {
    const result = await enqueueCredentialOperation(generation, async (store) => {
      const setItem = store.setItemAsync;
      if (!setItem) {
        return false;
      }
      await setItem(NATIVE_AUTH_TOKEN_KEY, token);
      if (!isSessionGenerationCurrent(generation)) {
        const deleteItem = store.deleteItemAsync;
        if (deleteItem) {
          await deleteItem(NATIVE_AUTH_TOKEN_KEY);
        }
        return false;
      }
      return true;
    });
    if (result !== true) {
      return false;
    }
    nativeCredentialError = null;
    return true;
  } catch {
    nativeCredentialError =
      'Güvenli oturum bilgisi kaydedilemedi. Lütfen yeniden giriş yapmayı deneyin.';
    return false;
  }
}

export async function clearNativeAuthToken(
  generation = getSessionGeneration(),
): Promise<boolean> {
  if (!isNativeAuthPlatform()) {
    return true;
  }
  try {
    const result = await enqueueCredentialOperation(generation, async (store) => {
      const deleteItem = store.deleteItemAsync;
      if (!deleteItem) {
        return false;
      }
      await deleteItem(NATIVE_AUTH_TOKEN_KEY);
      if (!isSessionGenerationCurrent(generation)) {
        return false;
      }
      return true;
    });
    if (result !== true) {
      return false;
    }
    nativeCredentialError = null;
    return true;
  } catch {
    nativeCredentialError =
      'Güvenli oturum bilgisi silinemedi. Oturumunuz yeniden kullanılabilir.';
    return false;
  }
}

export function consumeNativeCredentialError(): string | null {
  const message = nativeCredentialError;
  nativeCredentialError = null;
  return message;
}

export function getSessionGeneration(): number {
  return sessionGeneration;
}

export function advanceSessionGeneration(): number {
  sessionGeneration += 1;
  return sessionGeneration;
}

export function isSessionGenerationCurrent(generation: number): boolean {
  return sessionGeneration === generation;
}

export function resetSessionGenerationForTests(): void {
  sessionGeneration = 0;
  credentialOperationQueue = Promise.resolve();
}
