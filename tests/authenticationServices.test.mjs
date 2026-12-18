import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import test, { after, before } from 'node:test';

let server;
let handler = (_req, _res) => {};
let api;
let authTransport;
const requests = [];

function json(res, status, body, headers = {}) {
  res.writeHead(status, { 'Content-Type': 'application/json', ...headers });
  res.end(JSON.stringify(body));
}

function createWebLogoutStorage(initial = {}) {
  const values = new Map(Object.entries(initial));
  return {
    values,
    getItem(key) {
      return values.has(key) ? values.get(key) : null;
    },
    setItem(key, value) {
      values.set(key, value);
    },
    removeItem(key) {
      values.delete(key);
    },
  };
}

before(async () => {
  server = createServer((req, res) => {
    requests.push({ url: req.url, method: req.method, headers: req.headers });
    handler(req, res);
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  process.env.EXPO_PUBLIC_API_URL = `http://127.0.0.1:${server.address().port}`;
  api = await import('@/services/api');
  authTransport = await import('@/services/authTransport');
});

after(() => {
  authTransport.resetAuthTransportTestOverrides();
  server.closeAllConnections?.();
  server.close();
});

test('successful native registration and login use the native transport and SecureStore', async () => {
  authTransport.resetSessionGenerationForTests();
  authTransport.setAuthTransportForTests('native');
  let storedToken = null;
  authTransport.setAuthTransportForTests('native', {
    getItemAsync: async () => storedToken,
    setItemAsync: async (_key, value) => {
      storedToken = value;
    },
    deleteItemAsync: async () => {
      storedToken = null;
    },
  });
  requests.length = 0;
  handler = (req, res) => {
    if (req.url === '/api/v1/auth/register') {
      assert.equal(req.headers['x-auth-transport'], 'native');
      return json(res, 201, { message: 'Kayıt başarılı.' });
    }
    if (req.url === '/api/v1/auth/login') {
      assert.equal(req.headers['x-auth-transport'], 'native');
      return json(
        res,
        200,
        { userId: '42', fullName: 'Test Patient', role: 'PATIENT', tcknRegistered: true },
        { 'X-Auth-Token': 'native-session-A' },
      );
    }
  };

  assert.deepEqual(
    await api.register({ fullName: 'Test Patient', email: 'patient@example.com', password: 'Example Password 2026' }),
    { success: true },
  );
  const login = await api.login({ email: 'patient@example.com', password: 'Example Password 2026' });
  assert.equal(login.success, true);
  assert.equal(login.patient.tcknRegistered, true);
  assert.equal(storedToken, 'native-session-A');
});

test('duplicate registration and invalid credentials map to dedicated results', async () => {
  authTransport.setAuthTransportForTests('native');
  requests.length = 0;
  handler = (req, res) => {
    if (req.url === '/api/v1/auth/register') {
      return json(res, 409, { code: 'REGISTRATION_CONFLICT', message: 'duplicate', field: null });
    }
    return json(res, 401, { code: 'INVALID_CREDENTIALS', message: 'invalid', field: null });
  };

  assert.deepEqual(
    await api.register({ fullName: 'Test', email: 'existing@example.com', password: 'Example Password 2026' }),
    { success: false, error: 'email-already-registered' },
  );
  assert.deepEqual(
    await api.login({ email: 'wrong@example.com', password: 'wrong-password' }),
    { success: false, error: 'invalid-credentials' },
  );
});

test('network failures are reported as network errors', async () => {
  authTransport.setAuthTransportForTests('native');
  handler = (req, res) => {
    req.socket.destroy();
  };
  await assert.rejects(
    api.register({
      fullName: 'Test',
      email: 'network@example.com',
      password: 'Example Password 2026',
    }),
    (error) => error.code === 'NETWORK_ERROR',
  );
});

test('web login acquires CSRF before login and refreshes it after login', async () => {
  authTransport.resetSessionGenerationForTests();
  authTransport.setAuthTransportForTests('web', undefined, createWebLogoutStorage());
  requests.length = 0;
  let csrfCallCount = 0;
  handler = (req, res) => {
    if (req.url === '/api/v1/auth/csrf') {
      csrfCallCount += 1;
      return json(
        res,
        200,
        { headerName: 'X-CSRF-TOKEN', token: `csrf-${csrfCallCount}` },
      );
    }
    if (req.url === '/api/v1/auth/login') {
      assert.equal(req.headers['x-csrf-token'], 'csrf-1');
      assert.equal(req.headers['x-auth-transport'], undefined);
      assert.equal(req.headers['x-auth-token'], undefined);
      return json(
        res,
        200,
        { userId: '43', fullName: 'Web Patient', role: 'PATIENT', tcknRegistered: false },
      );
    }
  };

  const result = await api.login({ email: 'web@example.com', password: 'Example Password 2026' });
  assert.equal(result.success, true);
  assert.equal(result.patient.tcknRegistered, false);
  assert.equal(csrfCallCount, 2);
});

test('web restored sessions acquire CSRF and session restoration rejects expiration', async () => {
  authTransport.resetSessionGenerationForTests();
  authTransport.setAuthTransportForTests('web', undefined, createWebLogoutStorage());
  requests.length = 0;
  handler = (req, res) => {
    if (req.url === '/api/v1/auth/csrf') {
      return json(res, 200, { headerName: 'X-CSRF-TOKEN', token: 'restored-csrf' });
    }
    if (req.url === '/api/v1/auth/me') {
      return json(res, 200, {
        userId: '44',
        fullName: 'Restored Patient',
        email: 'restored@example.com',
        role: 'PATIENT',
        tcknRegistered: true,
      });
    }
  };

  const patient = await api.getCurrentSession();
  assert.equal(patient.tcknRegistered, true);
  const csrf = await api.acquireCsrf();
  assert.equal(csrf, 'restored-csrf');
  assert.ok(requests.some((request) => request.url === '/api/v1/auth/csrf'));

  handler = (_req, res) =>
    json(res, 401, { code: 'SESSION_EXPIRED', message: 'expired', field: null });
  await assert.rejects(api.getCurrentSession(), (error) => error.status === 401);
});

test('successful logout revokes and clears credentials; failed logout remains retryable', async () => {
  authTransport.resetSessionGenerationForTests();
  authTransport.setAuthTransportForTests('native');
  let storedToken = 'native-session-B';
  authTransport.setAuthTransportForTests('native', {
    getItemAsync: async () => storedToken,
    setItemAsync: async (_key, value) => {
      storedToken = value;
    },
    deleteItemAsync: async () => {
      storedToken = null;
    },
  });

  let releaseLogout;
  const logoutRequestReceived = new Promise((resolve) => {
    releaseLogout = resolve;
  });
  handler = (req, res) => {
    releaseLogout({ req, res });
  };
  authTransport.advanceSessionGeneration();
  const pendingLogout = api.logout();
  const { req, res } = await logoutRequestReceived;
  assert.equal(req.headers['x-auth-token'], 'native-session-B');
  assert.equal(await authTransport.getNativeAuthToken(), 'native-session-B');
  assert.equal(await authTransport.hasPendingNativeLogout(), true);
  json(res, 204, null);
  assert.equal(await pendingLogout, true);
  assert.equal(storedToken, null);

  storedToken = 'native-session-C';
  handler = (_req, res) =>
    json(res, 503, { code: 'AUTH_UNAVAILABLE', message: 'unavailable', field: null });
  await assert.rejects(api.logout(), (error) => error.status === 503);
  assert.equal(await authTransport.getNativeAuthToken(), 'native-session-C');
  assert.equal(await authTransport.hasPendingNativeLogout(), true);
});

test('confirmed unauthenticated logout clears the credential and pending marker', async () => {
  authTransport.resetSessionGenerationForTests();
  authTransport.setAuthTransportForTests('native');
  let storedToken = 'invalidated-patient-token';
  authTransport.setAuthTransportForTests('native', {
    getItemAsync: async () => storedToken,
    setItemAsync: async (_key, value) => {
      storedToken = value;
    },
    deleteItemAsync: async () => {
      storedToken = null;
    },
  });
  handler = (_req, res) =>
    json(res, 401, { code: 'UNAUTHENTICATED', message: 'invalidated', field: null });

  assert.equal(await api.logout(), true);
  assert.equal(storedToken, null);
  assert.equal(await authTransport.hasPendingNativeLogout(), false);
});

test('offline logout survives restart and blocks restoration until logout is retried', async () => {
  authTransport.resetSessionGenerationForTests();
  authTransport.setAuthTransportForTests('native');
  let storedValue = 'offline-patient-token';
  const store = {
    getItemAsync: async () => storedValue,
    setItemAsync: async (_key, value) => {
      storedValue = value;
    },
    deleteItemAsync: async () => {
      storedValue = null;
    },
  };
  authTransport.setAuthTransportForTests('native', store);
  requests.length = 0;
  handler = (req) => {
    assert.equal(req.url, '/api/v1/auth/logout');
    assert.equal(req.headers['x-auth-token'], 'offline-patient-token');
    req.socket.destroy();
  };

  await assert.rejects(api.logout(), (error) => error.code === 'NETWORK_ERROR');
  assert.equal(await authTransport.hasPendingNativeLogout(), true);
  assert.equal(await authTransport.getNativeAuthToken(), 'offline-patient-token');
  assert.equal(requests.filter((request) => request.url === '/api/v1/auth/logout').length, 1);

  authTransport.resetSessionGenerationForTests();
  authTransport.setAuthTransportForTests('native', store);
  requests.length = 0;
  handler = (_req, res) =>
    json(res, 200, {
      userId: '51',
      fullName: 'Patient A',
      role: 'PATIENT',
      tcknRegistered: true,
    });

  await assert.rejects(
    api.getCurrentSession(),
    (error) => error.code === 'PENDING_LOGOUT',
  );
  assert.equal(requests.some((request) => request.url === '/api/v1/auth/me'), false);

  handler = (req, res) => {
    assert.equal(req.url, '/api/v1/auth/logout');
    assert.equal(req.headers['x-auth-token'], 'offline-patient-token');
    json(res, 204, null);
  };
  assert.equal(await api.logout(), true);
  assert.equal(storedValue, null);
  assert.equal(await authTransport.hasPendingNativeLogout(), false);
});

test('native sign-in replaces a pending logout credential and clears its marker', async () => {
  authTransport.resetSessionGenerationForTests();
  authTransport.setAuthTransportForTests('native');
  let storedValue = 'previous-patient-token';
  authTransport.setAuthTransportForTests('native', {
    getItemAsync: async () => storedValue,
    setItemAsync: async (_key, value) => {
      storedValue = value;
    },
    deleteItemAsync: async () => {
      storedValue = null;
    },
  });
  assert.equal(await authTransport.markNativeLogoutPending(), true);

  handler = (req, res) => {
    assert.equal(req.url, '/api/v1/auth/login');
    assert.equal(req.headers['x-auth-transport'], 'native');
    assert.equal(req.headers['x-auth-token'], undefined);
    json(
      res,
      200,
      { userId: '52', fullName: 'Patient B', role: 'PATIENT', tcknRegistered: true },
      { 'X-Auth-Token': 'new-patient-token' },
    );
  };

  const result = await api.login({ email: 'patient-b@example.com', password: 'Example Password 2026' });
  assert.equal(result.success, true);
  assert.equal(storedValue, 'new-patient-token');
  assert.equal(await authTransport.hasPendingNativeLogout(), false);
});

test('native session restoration continues when no logout is pending', async () => {
  authTransport.resetSessionGenerationForTests();
  authTransport.setAuthTransportForTests('native');
  authTransport.setAuthTransportForTests('native', {
    getItemAsync: async () => 'restorable-patient-token',
    setItemAsync: async () => {},
    deleteItemAsync: async () => {},
  });
  requests.length = 0;
  handler = (req, res) => {
    assert.equal(req.url, '/api/v1/auth/me');
    assert.equal(req.headers['x-auth-token'], 'restorable-patient-token');
    json(res, 200, {
      userId: '53',
      fullName: 'Restorable Patient',
      role: 'PATIENT',
      tcknRegistered: true,
    });
  };

  const patient = await api.getCurrentSession();
  assert.equal(patient.userId, '53');
  assert.equal(await authTransport.hasPendingNativeLogout(), false);
  assert.equal(requests.filter((request) => request.url === '/api/v1/auth/me').length, 1);
});

test('native restoration fails closed when SecureStore cannot read logout state', async () => {
  authTransport.resetSessionGenerationForTests();
  authTransport.setAuthTransportForTests('native', {
    getItemAsync: async () => {
      throw new Error('SecureStore read failed');
    },
    setItemAsync: async () => {},
    deleteItemAsync: async () => {},
  });
  requests.length = 0;
  handler = (_req, res) =>
    json(res, 200, {
      userId: '54',
      fullName: 'Patient A',
      role: 'PATIENT',
      tcknRegistered: true,
    });

  await assert.rejects(
    api.getCurrentSession(),
    (error) => error.code === 'CONFIG_ERROR' && error.userMessage.includes('Oturum kapatılamadı'),
  );
  assert.equal(requests.some((request) => request.url === '/api/v1/auth/me'), false);
});

test('web offline logout survives restart, blocks restoration, and clears after retry', async () => {
  authTransport.resetSessionGenerationForTests();
  api.clearWebCsrf();
  const storage = createWebLogoutStorage();
  authTransport.setAuthTransportForTests('web', undefined, storage);
  let failLogout = true;
  requests.length = 0;
  handler = (req, res) => {
    if (req.url === '/api/v1/auth/csrf') {
      return json(res, 200, { headerName: 'X-CSRF-TOKEN', token: 'web-logout-csrf' });
    }
    if (req.url === '/api/v1/auth/logout' && failLogout) {
      req.socket.destroy();
      return;
    }
    if (req.url === '/api/v1/auth/logout') {
      return json(res, 204, null);
    }
    if (req.url === '/api/v1/auth/me') {
      return json(res, 200, {
        userId: '55',
        fullName: 'Web Patient',
        role: 'PATIENT',
        tcknRegistered: false,
      });
    }
  };

  await api.acquireCsrf();
  requests.length = 0;
  await assert.rejects(api.logout(), (error) => error.code === 'NETWORK_ERROR');
  assert.deepEqual([...storage.values.values()], ['1']);
  assert.equal(requests.filter((request) => request.url === '/api/v1/auth/logout').length, 1);

  api.clearWebCsrf();
  authTransport.resetSessionGenerationForTests();
  authTransport.setAuthTransportForTests('web', undefined, storage);
  requests.length = 0;
  await assert.rejects(api.getCurrentSession(), (error) => error.code === 'PENDING_LOGOUT');
  assert.equal(
    requests.some((request) => request.url === '/api/v1/auth/me'),
    false,
  );

  failLogout = false;
  assert.equal(await api.logout(), true);
  assert.equal(storage.values.size, 0);

  handler = (_req, res) =>
    json(res, 401, { code: 'UNAUTHENTICATED', message: 'revoked', field: null });
  await assert.rejects(api.getCurrentSession(), (error) => error.status === 401);
  assert.equal(
    requests.some((request) => request.url === '/api/v1/auth/me'),
    true,
  );
});

test('web pending logout is cleared only after an explicit successful login', async () => {
  authTransport.resetSessionGenerationForTests();
  api.clearWebCsrf();
  const storage = createWebLogoutStorage();
  authTransport.setAuthTransportForTests('web', undefined, storage);
  assert.equal(authTransport.markWebLogoutPending(), true);
  let csrfCount = 0;
  let loginSucceeds = false;
  handler = (req, res) => {
    if (req.url === '/api/v1/auth/csrf') {
      csrfCount += 1;
      return json(res, 200, { headerName: 'X-CSRF-TOKEN', token: `login-csrf-${csrfCount}` });
    }
    if (req.url === '/api/v1/auth/login') {
      if (!loginSucceeds) {
        return json(res, 401, {
          code: 'INVALID_CREDENTIALS',
          message: 'invalid',
          field: null,
        });
      }
      return json(res, 200, {
        userId: '56',
        fullName: 'Explicit Login Patient',
        role: 'PATIENT',
        tcknRegistered: false,
      });
    }
  };

  const invalidLogin = await api.login({
    email: 'web@example.com',
    password: 'wrong-password',
  });
  assert.deepEqual(invalidLogin, { success: false, error: 'invalid-credentials' });
  assert.equal(storage.values.size, 1);

  loginSucceeds = true;
  const successfulLogin = await api.login({
    email: 'web@example.com',
    password: 'Example Password 2026',
  });
  assert.equal(successfulLogin.success, true);
  assert.equal(storage.values.size, 0);
});

test('web storage errors fail closed without restoring or requesting logout', async () => {
  authTransport.resetSessionGenerationForTests();
  api.clearWebCsrf();
  authTransport.setAuthTransportForTests('web', undefined, {
    getItem() {
      throw new Error('browser storage unavailable');
    },
    setItem() {
      throw new Error('browser storage unavailable');
    },
    removeItem() {
      throw new Error('browser storage unavailable');
    },
  });
  requests.length = 0;
  handler = (_req, res) => json(res, 204, null);

  await assert.rejects(api.getCurrentSession(), (error) => error.code === 'CONFIG_ERROR');
  await assert.rejects(
    api.logout(),
    (error) =>
      error.code === 'CONFIG_ERROR' && error.userMessage.includes('tarayıcıya kaydedilemedi'),
  );
  assert.equal(requests.length, 0);
});

test('failed pending-logout persistence clears the local credential before any request', async () => {
  authTransport.resetSessionGenerationForTests();
  let storedToken = 'secure-store-failure-token';
  authTransport.setAuthTransportForTests('native', {
    getItemAsync: async () => storedToken,
    setItemAsync: async () => {
      throw new Error('SecureStore write failed');
    },
    deleteItemAsync: async () => {
      storedToken = null;
    },
  });
  requests.length = 0;
  handler = (_req, res) => json(res, 204, null);

  await assert.rejects(
    api.logout(),
    (error) => error.code === 'CONFIG_ERROR' && error.userMessage.includes('oturum bilgisi silindi'),
  );
  assert.equal(requests.some((request) => request.url === '/api/v1/auth/logout'), false);
  assert.equal(await authTransport.hasPendingNativeLogout(), false);
  assert.equal(await authTransport.getNativeAuthToken(), null);
});

test('old logout and login responses cannot clear or store credentials for a newer session', async () => {
  authTransport.resetSessionGenerationForTests();
  authTransport.setAuthTransportForTests('native');
  let storedToken = null;
  authTransport.setAuthTransportForTests('native', {
    getItemAsync: async () => storedToken,
    setItemAsync: async (_key, value) => {
      storedToken = value;
    },
    deleteItemAsync: async () => {
      storedToken = null;
    },
  });

  let resolveLogin;
  handler = (req, res) => {
    if (req.url === '/api/v1/auth/login') {
      resolveLogin = () => json(
        res,
        200,
        { userId: '45', fullName: 'Delayed Patient', role: 'PATIENT', tcknRegistered: false },
        { 'X-Auth-Token': 'delayed-token' },
      );
    }
  };

  const oldLogin = api.login({ email: 'delayed@example.com', password: 'Example Password 2026' });
  await new Promise((resolve) => setTimeout(resolve, 10));
  authTransport.advanceSessionGeneration();
  resolveLogin();
  await assert.rejects(oldLogin, (error) => error instanceof api.ApiError);
  assert.equal(storedToken, null);
});

test('an old logout response cannot clear credentials belonging to a subsequent login', async () => {
  authTransport.resetSessionGenerationForTests();
  authTransport.setAuthTransportForTests('native');
  let storedToken = 'patient-A-token';
  authTransport.setAuthTransportForTests('native', {
    getItemAsync: async () => storedToken,
    setItemAsync: async (_key, value) => {
      storedToken = value;
    },
    deleteItemAsync: async () => {
      storedToken = null;
    },
  });

  let resolveLogout;
  handler = (req, res) => {
    if (req.url === '/api/v1/auth/logout') {
      resolveLogout = () => json(res, 204, null);
    }
  };

  const oldLogout = api.logout();
  await new Promise((resolve) => setTimeout(resolve, 10));
  authTransport.advanceSessionGeneration();
  storedToken = 'patient-B-token';
  resolveLogout();
  assert.equal(await oldLogout, false);
  assert.equal(storedToken, 'patient-B-token');
});

test('a delayed 401 from an older session does not invalidate the current session', async () => {
  authTransport.resetSessionGenerationForTests();
  authTransport.setAuthTransportForTests('native');
  let storedToken = 'current-token';
  let deleteCount = 0;
  authTransport.setAuthTransportForTests('native', {
    getItemAsync: async () => storedToken,
    setItemAsync: async (_key, value) => {
      storedToken = value;
    },
    deleteItemAsync: async () => {
      deleteCount += 1;
      storedToken = null;
    },
  });

  let invalidateCount = 0;
  const unsubscribe = api.subscribeSessionInvalid(() => {
    invalidateCount += 1;
  });
  let resolveRequest;
  handler = (_req, res) => {
    resolveRequest = () => json(res, 401, {
      code: 'UNAUTHENTICATED',
      message: 'expired',
      field: null,
    });
  };

  const oldGeneration = authTransport.getSessionGeneration();
  const oldRequest = api.apiRequest('/api/v1/auth/me', {
    method: 'GET',
    sessionGeneration: oldGeneration,
  });
  await new Promise((resolve) => setTimeout(resolve, 10));
  authTransport.advanceSessionGeneration();
  storedToken = 'new-session-token';
  resolveRequest();
  await assert.rejects(oldRequest, (error) => error.status === 401);
  assert.equal(invalidateCount, 0);
  assert.equal(deleteCount, 0);
  assert.equal(storedToken, 'new-session-token');
  unsubscribe();
});

test('a stale CSRF 403 response is not retried with a newer session', async () => {
  authTransport.resetSessionGenerationForTests();
  authTransport.setAuthTransportForTests('web', undefined, createWebLogoutStorage());
  let csrfAcquisitions = 0;
  let resolveRequest;
  handler = (req, res) => {
    if (req.url === '/api/v1/auth/csrf') {
      csrfAcquisitions += 1;
      return json(res, 200, { headerName: 'X-CSRF-TOKEN', token: 'new-csrf' });
    }
    resolveRequest = () => json(res, 403, {
      code: 'CSRF_INVALID',
      message: 'stale',
      field: null,
    });
  };

  const staleGeneration = authTransport.getSessionGeneration();
  const staleRequest = api.apiRequest('/api/v1/auth/activity', {
    method: 'POST',
    csrf: true,
    sessionGeneration: staleGeneration,
  });
  await new Promise((resolve) => setTimeout(resolve, 10));
  authTransport.advanceSessionGeneration();
  resolveRequest();
  await assert.rejects(staleRequest, (error) => error.status === 403);
  assert.equal(csrfAcquisitions, 0);
});

test('a pending SecureStore write cannot overwrite a newly accepted account credential', async () => {
  authTransport.resetSessionGenerationForTests();
  authTransport.setAuthTransportForTests('native');
  let storedToken = null;
  let resolveWrite;
  let writeStarted = false;
  authTransport.setAuthTransportForTests('native', {
    getItemAsync: async () => storedToken,
    setItemAsync: async (_key, value) => {
      writeStarted = true;
      await new Promise((resolve) => {
        resolveWrite = () => {
          storedToken = value;
          resolve();
        };
      });
    },
    deleteItemAsync: async () => {
      storedToken = null;
    },
  });

  handler = (_req, res) => json(
    res,
    200,
    { userId: '46', fullName: 'Pending Patient', role: 'PATIENT', tcknRegistered: false },
    { 'X-Auth-Token': 'old-pending-token' },
  );

  const loginGeneration = authTransport.getSessionGeneration();
  const loginPromise = api.login({
    email: 'pending@example.com',
    password: 'Example Password 2026',
  });
  await new Promise((resolve) => setTimeout(resolve, 20));
  assert.equal(writeStarted, true);
  authTransport.advanceSessionGeneration();
  resolveWrite();
  await assert.rejects(loginPromise, (error) => error instanceof api.ApiError);
  assert.equal(storedToken, null);
  assert.equal(authTransport.isSessionGenerationCurrent(loginGeneration), false);
});
