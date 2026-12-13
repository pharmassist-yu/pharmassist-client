// P-37a (SCRUM-121): runs the real client services (searchMedications, getMedicationDetails and the
// shared apiRequest layer) over real HTTP against a local stub that answers in the backend's wire
// format. It checks request building, response parsing, Turkish error mapping, timeouts and
// network failures without needing the backend or a database.
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import test, { after, before } from 'node:test';

const requests = [];
let handler = (_req, res) => json(res, 500, {});
let server;
let search;
let details;
let ApiError;

function json(res, status, body) {
  res.writeHead(status, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify(body));
}

function detailsPayload(overrides = {}) {
  return {
    id: '21',
    name: 'AUGMENTİN-BID 875/125 mg Film Kaplı Tablet',
    verificationStatus: 'verified',
    fieldVerification: { name: 'verified', pharmaceuticalForm: 'verified', routeOfAdministration: 'unverified' },
    activeIngredients: [
      { name: 'Amoksisilin', strength: '875 mg', verificationStatus: 'verified' },
      { name: 'Klavulanik Asit', strength: '125 mg', verificationStatus: 'unverified' },
    ],
    pharmaceuticalForm: 'Film Kaplı Tablet',
    routeOfAdministration: 'Ağızdan (Oral)',
    overview: null,
    dosage: null,
    commonSideEffects: null,
    precautions: null,
    tags: [],
    sources: [
      {
        id: '10',
        title: 'AUGMENTİN-BID — KÜB',
        publisher: 'TİTCK',
        documentType: 'KÜB',
        lastUpdated: '2026-05-01',
        url: 'https://www.titck.gov.tr/kub/augmentin-875',
        verificationStatus: 'unverified',
      },
    ],
    ...overrides,
  };
}

const searchBody = (items, extra = {}) => ({
  items,
  totalCount: items.length,
  query: 'augmentin',
  filter: 'name',
  sortBy: 'relevance',
  ...extra,
});

before(async () => {
  server = createServer((req, res) => {
    requests.push(req.url);
    handler(req, res);
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  process.env.EXPO_PUBLIC_API_URL = `http://127.0.0.1:${server.address().port}`;
  ({ ApiError } = await import('@/services/api'));
  search = await import('@/services/medicationSearch');
  details = await import('@/services/medicationDetails');
});

after(() => {
  server.closeAllConnections?.();
  server.close();
});

test('search request carries the UTF-8 encoded query, filter and sort, and the response is parsed', async () => {
  requests.length = 0;
  handler = (_req, res) =>
    json(res, 200, searchBody([
      { id: '21', name: 'AUGMENTİN-BID 875/125 mg', activeIngredients: ['Amoksisilin', 'Klavulanik Asit'], strength: '875 mg', pharmaceuticalForm: 'Film Kaplı Tablet' },
      { id: '22', name: 'AUGMENTİN 625 mg', activeIngredients: ['Amoksisilin'] },
    ], { query: 'İbuprofen', filter: 'activeIngredient', sortBy: 'nameAsc' }));

  const result = await search.searchMedications({ query: ' İbuprofen ', filter: 'activeIngredient', sortBy: 'nameAsc' });

  const url = new URL(requests[0], 'http://x');
  assert.equal(url.pathname, '/api/medications/search');
  assert.equal(url.searchParams.get('query'), 'İbuprofen');
  assert.equal(url.searchParams.get('filter'), 'activeIngredient');
  assert.equal(url.searchParams.get('sortBy'), 'nameAsc');
  assert.equal(result.items.length, 2);
  assert.equal(result.items[0].id, '21');
  assert.deepEqual(result.items[0].activeIngredients, ['Amoksisilin', 'Klavulanik Asit']);
  assert.equal(result.items[1].strength, undefined);
  assert.equal(result.totalCount, 2);
});

test('an empty result list is a normal success', async () => {
  handler = (_req, res) => json(res, 200, searchBody([], { query: 'zzzz' }));
  const result = await search.searchMedications({ query: 'zzzz' });
  assert.deepEqual(result.items, []);
  assert.equal(result.totalCount, 0);
});

test('search result id opens the matching details (search-to-details workflow)', async () => {
  requests.length = 0;
  handler = (req, res) => {
    if (req.url.startsWith('/api/medications/search')) {
      return json(res, 200, searchBody([{ id: '21', name: 'AUGMENTİN-BID', activeIngredients: ['Amoksisilin', 'Klavulanik Asit'] }]));
    }
    return json(res, 200, detailsPayload());
  };

  const found = await search.searchMedications({ query: 'augmentin' });
  const medication = await details.getMedicationDetails(found.items[0].id);

  assert.equal(new URL(requests[1], 'http://x').pathname, '/api/medications/21');
  assert.equal(medication.id, '21');
  assert.equal(medication.activeIngredients.length, 2);
  assert.equal(medication.activeIngredients[1].verificationStatus, 'unverified');
  assert.equal(medication.fieldVerification.routeOfAdministration, 'unverified');
});

test('queries the client rejects never reach the backend', async () => {
  requests.length = 0;
  for (const query of ['', ' ', 'a', '12345', 'ab;drop']) {
    await assert.rejects(search.searchMedications({ query }), search.MedicationSearchValidationError);
  }
  assert.equal(requests.length, 0);
});

test('a backend INVALID_QUERY answer becomes a Turkish validation message', async () => {
  handler = (_req, res) =>
    json(res, 400, { code: 'INVALID_QUERY', message: 'x', parameter: 'query', reason: 'invalid-chars' });
  await assert.rejects(search.searchMedications({ query: 'parol' }), (error) => {
    assert.ok(error instanceof search.MedicationSearchValidationError);
    assert.match(error.message, /Geçersiz karakter/);
    return true;
  });
});

test('search 503 and 500 map to Turkish service-unavailable messages', async () => {
  handler = (_req, res) =>
    json(res, 503, { code: 'SEARCH_UNAVAILABLE', message: 'İlaç arama hizmeti şu anda kullanılamıyor.' });
  await assert.rejects(search.searchMedications({ query: 'parol' }), (error) => {
    assert.ok(error instanceof ApiError);
    assert.equal(error.status, 503);
    assert.match(error.userMessage, /arama hizmeti şu anda kullanılamıyor/);
    return true;
  });

  handler = (_req, res) => json(res, 500, { error: 'boom' });
  await assert.rejects(search.searchMedications({ query: 'parol' }), (error) => {
    assert.equal(error.status, 500);
    assert.match(error.userMessage, /Sunucu tarafında/);
    return true;
  });
});

test('malformed or inconsistent search responses are rejected as INVALID_RESPONSE', async () => {
  const bad = [
    {},
    { items: 'x' },
    searchBody([{ id: '1', name: 'A', activeIngredients: 'Parasetamol' }]),
    searchBody([
      { id: '1', name: 'A', activeIngredients: [] },
      { id: '1', name: 'B', activeIngredients: [] },
    ]),
    searchBody([], { totalCount: -1 }),
    searchBody([], { filter: 'price' }),
  ];
  for (const body of bad) {
    handler = (_req, res) => json(res, 200, body);
    await assert.rejects(search.searchMedications({ query: 'parol' }), (error) => {
      assert.ok(error instanceof ApiError);
      assert.equal(error.code, 'INVALID_RESPONSE');
      return true;
    });
  }
  handler = (_req, res) => {
    res.writeHead(200, { 'Content-Type': 'text/html' });
    res.end('<html>proxy error</html>');
  };
  await assert.rejects(search.searchMedications({ query: 'parol' }), (error) => error.code === 'INVALID_RESPONSE');
});

test('details: 404, 400 and 503 map to not-found, invalid-id and service errors', async () => {
  handler = (_req, res) =>
    json(res, 404, { code: 'MEDICATION_NOT_FOUND', message: 'İlaç kaydı bulunamadı.', parameter: 'id', reason: 'not-found' });
  await assert.rejects(details.getMedicationDetails('999'), details.MedicationNotFoundError);

  handler = (_req, res) =>
    json(res, 400, { code: 'INVALID_MEDICATION_ID', message: 'x', parameter: 'id', reason: 'invalid' });
  await assert.rejects(details.getMedicationDetails('5'), details.MedicationInvalidIdError);

  handler = (_req, res) =>
    json(res, 503, { code: 'DETAILS_UNAVAILABLE', message: 'İlaç detay hizmeti şu anda kullanılamıyor.' });
  await assert.rejects(details.getMedicationDetails('5'), (error) => {
    assert.ok(error instanceof ApiError);
    assert.equal(error.status, 503);
    return true;
  });
});

test('details: malformed ids never reach the backend and bad payloads are INVALID_RESPONSE', async () => {
  requests.length = 0;
  for (const id of ['', '0', '-1', 'abc', '1.5', '../ping', '1 OR 1=1', '12345678901234567890']) {
    await assert.rejects(details.getMedicationDetails(id), details.MedicationInvalidIdError);
  }
  assert.equal(requests.length, 0);

  handler = (_req, res) => json(res, 200, detailsPayload({ id: '99' }));
  await assert.rejects(details.getMedicationDetails('21'), (error) => error.code === 'INVALID_RESPONSE');
  handler = (_req, res) => json(res, 200, { name: 'only a name' });
  await assert.rejects(details.getMedicationDetails('21'), (error) => error.code === 'INVALID_RESPONSE');
});

test('an aborted search is reported as an abort, not as an error message', async () => {
  handler = () => {}; // never answers
  const controller = new AbortController();
  const pending = search.searchMedications({ query: 'parol', signal: controller.signal });
  setTimeout(() => controller.abort(), 50);
  await assert.rejects(pending, search.SearchAbortedError);
});

test('a backend that never answers ends in a Turkish TIMEOUT error', { timeout: 30000 }, async () => {
  handler = () => {}; // never answers; the client's 10 s timeout applies
  await assert.rejects(search.searchMedications({ query: 'parol' }), (error) => {
    assert.ok(error instanceof ApiError);
    assert.equal(error.code, 'TIMEOUT');
    assert.match(error.userMessage, /zaman aşımına uğradı/);
    return true;
  });
});

test('backend down: search and details end in NETWORK_ERROR with Turkish messages', async () => {
  server.closeAllConnections?.();
  await new Promise((resolve) => server.close(resolve));

  await assert.rejects(search.searchMedications({ query: 'parol' }), (error) => {
    assert.ok(error instanceof ApiError);
    assert.equal(error.code, 'NETWORK_ERROR');
    assert.match(error.userMessage, /arama servisine ulaşılamıyor/);
    return true;
  });
  await assert.rejects(details.getMedicationDetails('21'), (error) => {
    assert.equal(error.code, 'NETWORK_ERROR');
    assert.match(error.userMessage, /detay servisine ulaşılamıyor/);
    return true;
  });
});
