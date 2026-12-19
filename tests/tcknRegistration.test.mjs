import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import test, { after, before } from 'node:test';
import {
  getProfileNavigationRoute,
  getTcknRouteRedirect,
  validateTckn,
} from '../src/services/tcknRegistrationValidation.ts';

const SYNTHETIC_TCKN = '10000000146';
const NATIVE_TOKEN_KEY = 'pharmassist.native-auth-token';
let server;
let handler = (_req, res) => res.writeHead(500).end();
let api;
let authTransport;
const requests = [];
const storedCredentials = new Map([[NATIVE_TOKEN_KEY, 'synthetic-session-token']]);

function json(res, status, body, headers = {}) {
  res.writeHead(status, { 'Content-Type': 'application/json', ...headers });
  res.end(JSON.stringify(body));
}

function useNativeSession() {
  storedCredentials.clear();
  storedCredentials.set(NATIVE_TOKEN_KEY, 'synthetic-session-token');
  authTransport.resetSessionGenerationForTests();
  authTransport.setAuthTransportForTests('native', {
    getItemAsync: async (key) => (key === NATIVE_TOKEN_KEY ? 'synthetic-session-token' : null),
    setItemAsync: async (key, value) => storedCredentials.set(key, value),
    deleteItemAsync: async (key) => storedCredentials.delete(key),
  });
}

before(async () => {
  server = createServer((req, res) => {
    requests.push({ url: req.url, method: req.method, headers: req.headers });
    handler(req, res);
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  process.env.EXPO_PUBLIC_API_URL = `http://127.0.0.1:${server.address().port}`;
  api = await import('../src/services/api.ts');
  authTransport = await import('../src/services/authTransport.ts');
});

after(() => {
  authTransport.resetAuthTransportTestOverrides();
  server.closeAllConnections?.();
  server.close();
});

test('TCKN validation enforces required input, exact ASCII format and both checksums', () => {
  assert.equal(validateTckn(''), 'required');
  assert.equal(validateTckn('01234567890'), 'format');
  assert.equal(validateTckn('1234567890a'), 'format');
  assert.equal(validateTckn('12345678901'), 'checksum');
  assert.equal(validateTckn(`${SYNTHETIC_TCKN.slice(0, 9)}56`), 'checksum');
  assert.equal(validateTckn(`${SYNTHETIC_TCKN.slice(0, 10)}7`), 'checksum');
  assert.equal(validateTckn(SYNTHETIC_TCKN), null);
});

test('Health Profile is gated until authenticated registration and completed patients cannot repeat it', () => {
  assert.equal(getTcknRouteRedirect('/health-profile', 'initializing', false), null);
  assert.equal(getTcknRouteRedirect('/health-profile', 'unauthenticated', false), '/welcome');
  assert.equal(getTcknRouteRedirect('/tckn-registration', 'unauthenticated', false), '/welcome');
  assert.equal(
    getTcknRouteRedirect('/health-profile', 'authenticated', false),
    '/tckn-registration',
  );
  assert.equal(getTcknRouteRedirect('/health-profile', 'authenticated', true), null);
  assert.equal(
    getTcknRouteRedirect('/tckn-registration', 'authenticated', true),
    '/health-profile',
  );
  assert.equal(getTcknRouteRedirect('/tckn-registration', 'authenticated', false), null);
  assert.equal(getTcknRouteRedirect('/home', 'authenticated', false), null);
});

test('Profile navigation opens registration only for patients without a registered TCKN', () => {
  assert.equal(getProfileNavigationRoute(false), '/tckn-registration');
  assert.equal(getProfileNavigationRoute(true), '/health-profile');

  assert.equal(
    getTcknRouteRedirect(getProfileNavigationRoute(false), 'authenticated', false),
    null,
  );
  assert.equal(getTcknRouteRedirect(getProfileNavigationRoute(true), 'authenticated', true), null);
});

test('registration sends the exact transient payload using native authentication and accepts status only', async () => {
  useNativeSession();
  requests.length = 0;
  handler = (req, res) => {
    assert.equal(req.method, 'PUT');
    assert.equal(req.url, '/api/v1/profile/tckn');
    assert.equal(req.headers['x-auth-token'], 'synthetic-session-token');
    assert.equal(req.headers['x-csrf-token'], undefined);
    let body = '';
    req.setEncoding('utf8');
    req.on('data', (chunk) => {
      body += chunk;
    });
    req.on('end', () => {
      assert.deepEqual(JSON.parse(body), { tckn: SYNTHETIC_TCKN });
      json(res, 200, { tcknRegistered: true });
    });
  };

  assert.deepEqual(await api.registerTckn(SYNTHETIC_TCKN), { success: true });
  assert.equal(requests[0].url.includes(SYNTHETIC_TCKN), false);
  assert.deepEqual(
    [...storedCredentials.entries()],
    [['pharmassist.native-auth-token', 'synthetic-session-token']],
  );
});

test('duplicate responses are sanitized and do not reveal registration ownership', async () => {
  useNativeSession();
  handler = (_req, res) =>
    json(res, 409, {
      code: 'TCKN_REGISTRATION_CONFLICT',
      message: 'A generic registration conflict.',
      field: null,
    });

  assert.deepEqual(await api.registerTckn(SYNTHETIC_TCKN), {
    success: false,
    error: 'identifier-conflict',
  });
});

test('network errors can be retried and rate limits expose Retry-After without auto-retrying', async () => {
  useNativeSession();
  let requestCount = 0;
  handler = (req) => {
    requestCount += 1;
    req.socket.destroy();
  };
  await assert.rejects(api.registerTckn(SYNTHETIC_TCKN), (error) => error.code === 'NETWORK_ERROR');
  assert.equal(requestCount, 1);

  handler = (_req, res) => {
    requestCount += 1;
    json(res, 200, { tcknRegistered: true });
  };
  assert.deepEqual(await api.registerTckn(SYNTHETIC_TCKN), { success: true });
  assert.equal(requestCount, 2);

  handler = (_req, res) => {
    requestCount += 1;
    json(
      res,
      429,
      { code: 'RATE_LIMITED', message: 'Wait before retrying.', field: null },
      { 'Retry-After': '900' },
    );
  };
  await assert.rejects(
    api.registerTckn(SYNTHETIC_TCKN),
    (error) => error.status === 429 && error.retryAfterSeconds === 900,
  );
  assert.equal(requestCount, 3);
});

test('web registration sends CSRF and rejects a success response without authoritative status', async () => {
  authTransport.resetSessionGenerationForTests();
  authTransport.setAuthTransportForTests('web', undefined, {
    getItem: () => null,
    setItem: () => {},
    removeItem: () => {},
  });
  requests.length = 0;
  handler = (req, res) => {
    if (req.url === '/api/v1/auth/csrf') {
      return json(res, 200, { headerName: 'X-CSRF-TOKEN', token: 'synthetic-csrf' });
    }
    assert.equal(req.method, 'PUT');
    assert.equal(req.url, '/api/v1/profile/tckn');
    assert.equal(req.headers['x-csrf-token'], 'synthetic-csrf');
    assert.equal(req.headers['x-auth-token'], undefined);
    json(res, 200, {});
  };

  await assert.rejects(
    api.registerTckn(SYNTHETIC_TCKN),
    (error) => error.code === 'INVALID_RESPONSE',
  );
  assert.equal(requests.filter(({ url }) => url === '/api/v1/profile/tckn').length, 1);
});

test('login and restored sessions reject responses without the server registration flag', async () => {
  useNativeSession();
  handler = (req, res) => {
    if (req.url === '/api/v1/auth/login') {
      return json(
        res,
        200,
        { userId: '42', fullName: 'Synthetic Patient', role: 'PATIENT' },
        { 'X-Auth-Token': 'unpersisted-login-token' },
      );
    }
    if (req.url === '/api/v1/auth/me') {
      return json(res, 200, { userId: '42', fullName: 'Synthetic Patient', role: 'PATIENT' });
    }
  };

  await assert.rejects(
    api.login({ email: 'synthetic@example.com', password: 'synthetic-password' }),
    (error) => error.code === 'INVALID_RESPONSE',
  );
  await assert.rejects(api.getCurrentSession(), (error) => error.code === 'INVALID_RESPONSE');
});

test('a late registration response cannot be applied to a newer session', async () => {
  useNativeSession();
  let releaseResponse;
  const requestReceived = new Promise((resolve) => {
    releaseResponse = resolve;
  });
  handler = (_req, res) => {
    releaseResponse(() => json(res, 200, { tcknRegistered: true }));
  };

  const pendingRegistration = api.registerTckn(SYNTHETIC_TCKN);
  const sendResponse = await requestReceived;
  authTransport.advanceSessionGeneration();
  sendResponse();

  await assert.rejects(pendingRegistration, (error) => error.code === 'CONFIG_ERROR');
});

test('duplicate submissions are rejected while a registration request is pending', async () => {
  useNativeSession();
  let releaseResponse;
  let requestCount = 0;
  const requestReceived = new Promise((resolve) => {
    releaseResponse = resolve;
  });
  handler = (_req, res) => {
    requestCount += 1;
    releaseResponse(() => json(res, 200, { tcknRegistered: true }));
  };

  const pendingRegistration = api.registerTckn(SYNTHETIC_TCKN);
  const sendResponse = await requestReceived;
  await assert.rejects(api.registerTckn(SYNTHETIC_TCKN), (error) => error.code === 'CONFIG_ERROR');
  sendResponse();

  assert.deepEqual(await pendingRegistration, { success: true });
  assert.equal(requestCount, 1);
});

test('registration never persists the raw identifier or exposes it in the returned result', async () => {
  useNativeSession();
  handler = (_req, res) => json(res, 200, { tcknRegistered: true });

  const result = await api.registerTckn(SYNTHETIC_TCKN);

  assert.deepEqual(result, { success: true });
  assert.equal(JSON.stringify(result).includes(SYNTHETIC_TCKN), false);
  assert.deepEqual(
    [...storedCredentials.entries()],
    [['pharmassist.native-auth-token', 'synthetic-session-token']],
  );
});
