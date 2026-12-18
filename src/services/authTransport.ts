const NATIVE_AUTH_TOKEN_KEY = 'pharmassist.native-auth-token';
let platformOverride: boolean | null = null;
let credentialStoreOverride: {
  getItemAsync?: (key: string) => Promise<string | null>;
  setItemAsync?: (key: string, value: string) => Promise<void>;
  deleteItemAsync?: (key: string) => Promise<void>;
} | null = null;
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

export function setAuthTransportForTests(
  platform: 'native' | 'web',
  store?: {
    getItemAsync?: (key: string) => Promise<string | null>;
    setItemAsync?: (key: string, value: string) => Promise<void>;
    deleteItemAsync?: (key: string) => Promise<void>;
  },
): void {
  platformOverride = platform === 'native';
  credentialStoreOverride = store ?? null;
  nativeCredentialError = null;
}

export function resetAuthTransportTestOverrides(): void {
  platformOverride = null;
  credentialStoreOverride = null;
  nativeCredentialError = null;
}

export async function getNativeAuthToken(): Promise<string | null> {
  if (!isNativeAuthPlatform()) {
    return null;
  }
  const generation = getSessionGeneration();
  try {
    const store = await getSecureStore();
    if (!isSessionGenerationCurrent(generation)) {
      return null;
    }
    const getItem = store.getItemAsync;
    if (!getItem) {
      return null;
    }
    const token = await getItem(NATIVE_AUTH_TOKEN_KEY);
    nativeCredentialError = null;
    return token?.trim() ? token : null;
  } catch {
    nativeCredentialError =
      'Güvenli oturum bilgisi okunamadı. Uygulamayı yeniden açıp tekrar deneyin.';
    return null;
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
