// Client integration tests using the documented profile wire format and a local HTTP stub.
// No real patient data, database, API keys or external catalog services are used.
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import test, { after, before, beforeEach } from 'node:test';

let api, transport, profile, server, token, handler;
const requests = [];
const base = '/api/v1/profile';
const entryA = 'd22beec2-4a44-4db4-8fa4-c6953f03a5c1';
const entryB = 'd22beec2-4a44-4db4-8fa4-c6953f03a5c2';
const empty = (status = 'NOT_RECORDED', version = 0) => ({ version, status, items: [] });
const present = (items, version = 1) => ({ version, status: 'PRESENT', items });
const demographics = (overrides = {}) => ({
  version: 0, birthDate: null, age: null, sex: null, pregnant: null, breastfeeding: null, ...overrides,
});
const snapshot = (overrides = {}) => ({
  demographics: demographics(), conditions: empty(),
  allergies: { active: empty(), excipient: empty() }, medications: empty(), ...overrides,
});
const condition = (overrides = {}) => ({
  entryId: entryA, version: 1, conditionId: 412, catalogRelease: '2026-01', code: 'CA23',
  title: 'Test condition', uri: 'http://id.who.int/icd/release/11/2026-01/mms/412', ...overrides,
});
const allergy = (active, overrides = {}) => ({
  entryId: entryA, version: 1, type: active ? 'ACTIVE' : 'EXCIPIENT',
  ...(active ? { activeIngredientId: 44 } : { excipientId: 44 }), ...overrides,
});
const dosage = {
  doseValue: 0.5, doseUnitId: 7, frequencyType: 'REGULAR', doseCount: 2, intervalValue: 1, intervalUnit: 'DAY',
};
const medicine = (overrides = {}) => ({
  entryId: entryA, version: 1, medicationId: 21, datasetVersionId: 1, productName: 'Test product',
  doseUnitCode: 'tablet', ...dosage, ...overrides,
});
function json(res, status, body) {
  res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(body));
}
const identity = { fullName: 'Test Patient', email: 'test@example.test' };
const draft = {
  ...identity, dateOfBirth: '12.05.1995', sexId: 'female',
  pregnancyStatusId: 'no', breastfeedingStatusId: 'unspecified',
};

before(async () => {
  server = createServer(async (req, res) => {
    let content = '';
    for await (const chunk of req) content += chunk;
    const details = { path: req.url, method: req.method, headers: req.headers, rawBody: content, body: content ? JSON.parse(content) : undefined };
    requests.push(details);
    handler(details, res);
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  process.env.EXPO_PUBLIC_API_URL = `http://127.0.0.1:${server.address().port}`;
  transport = await import('@/services/authTransport');
  api = await import('@/services/api');
  profile = await import('@/services/healthProfileApi');
});
beforeEach(() => {
  transport.resetAuthTransportTestOverrides();
  transport.resetSessionGenerationForTests();
  api.clearWebCsrf();
  token = 'test-A';
  transport.setAuthTransportForTests('native', {
    getItemAsync: async () => token,
    setItemAsync: async (_key, value) => { token = value; },
    deleteItemAsync: async () => { token = null; },
  });
  requests.length = 0;
  handler = (_request, res) => json(res, 500, {});
});
after(() => {
  transport.resetAuthTransportTestOverrides();
  server.closeAllConnections?.();
  server.close();
});

test('loads profile sections, nullable demographics, explicit none and categorized IDs independently', async () => {
  handler = (_req, res) => json(res, 200, snapshot({
    demographics: demographics({ version: 4, birthDate: '1995-05-12', age: 31, sex: 'FEMALE', pregnant: false }),
    conditions: empty('NONE_REPORTED', 2),
    allergies: { active: present([allergy(true)]), excipient: present([allergy(false)]) },
    medications: present([medicine(), medicine({ entryId: entryB, doseValue: 1 })]),
  }));
  const result = await profile.loadProfile(profile.profileRequest());
  assert.equal(requests[0].path, base);
  assert.equal(requests[0].headers['x-auth-token'], 'test-A');
  assert.equal(result.demographics.age, 31);
  assert.deepEqual(profile.toPersonalInformation(result.demographics, identity), draft);
  assert.equal(result.lists.conditions.status, 'NONE_REPORTED');
  assert.equal(result.lists['allergies/active'].items[0].catalogId, 44);
  assert.equal(result.lists['allergies/excipient'].items[0].catalogId, 44);
  assert.equal(result.lists.medications.items.length, 2, 'separate regimens of the same product are supported');
});

test('rejects malformed snapshots instead of confusing missing data with an empty profile', () => {
  assert.throws(() => profile.parseProfile({}), (error) => error.code === 'INVALID_RESPONSE');
  assert.throws(() => profile.parseProfile(snapshot({ conditions: present([]) })), /Invalid health profile response/);
  assert.throws(() => profile.parseProfile(snapshot({ conditions: present([condition(), condition({ entryId: entryB })]) })), /Invalid health profile response/);
  assert.throws(() => profile.parseDemographics(demographics({ birthDate: '2026-02-30', age: 1 })), /Invalid health profile response/);
  assert.throws(() => profile.parseDemographics(demographics({ pregnant: 'false' })), /Invalid health profile response/);
  assert.throws(() => profile.parseProfile(snapshot({ medications: present([medicine({ intervalValue: null })]) })), /Invalid health profile response/);
});

test('uses existing date/status validation and serializes null separately from false', () => {
  assert.deepEqual(profile.demographicsBody(draft), {
    birthDate: '1995-05-12', sex: 'FEMALE', pregnant: false, breastfeeding: null,
  });
  const missing = profile.toPersonalInformation(demographics(), identity);
  assert.deepEqual(profile.demographicsBody(missing), {
    birthDate: null, sex: null, pregnant: null, breastfeeding: null,
  });
  assert.ok(profile.validateDemographicDraft({ ...draft, dateOfBirth: '31.02.2000' }).dateOfBirth);
  assert.ok(profile.validateDemographicDraft({ ...draft, sexId: 'incorrect' }).sexId);
  assert.ok(profile.validateDemographicDraft({ ...draft, pregnancyStatusId: 'incorrect' }).pregnancyStatusId);
  assert.equal(profile.toPersonalInformation(demographics({ sex: 'MALE' }), identity).sexId, 'male');
});

test('writes only demographic fields, uses quoted version and rejects non-authoritative success', async () => {
  handler = (_req, res) => json(res, 200, demographics({ version: 3, birthDate: '1995-05-12', age: 31, sex: 'FEMALE', pregnant: false }));
  const saved = await profile.saveDemographics(draft, 2, profile.profileRequest());
  assert.equal(saved.version, 3);
  assert.equal(requests[0].path, base + '/demographics');
  assert.equal(requests[0].method, 'PUT');
  assert.equal(requests[0].headers['if-match'], '"2"');
  assert.deepEqual(requests[0].body, { birthDate: '1995-05-12', sex: 'FEMALE', pregnant: false, breastfeeding: null });
  handler = (_req, res) => json(res, 200, demographics());
  await assert.rejects(profile.saveDemographics(draft, 2, profile.profileRequest()), (error) => error.code === 'INVALID_RESPONSE');
});

test('condition and allergy catalog IDs remain stable; current record can retain its selection but duplicates are rejected', () => {
  const options = [{ id: '412', name: 'Test condition' }, { id: '413', name: 'Other condition' }];
  const record = profile.parseProfileList('conditions', present([condition()])).items[0];
  assert.equal(profile.validateCatalogSelection('412', options, [record]).valid, false);
  assert.equal(profile.validateCatalogSelection('412', options, [record], entryA).valid, true);
  assert.equal(profile.validateCatalogSelection('413', options, [record]).valid, true);
  assert.equal(profile.validateCatalogSelection('999', options, [record]).valid, false);
});

test('condition and both allergy categories add, edit, remove and explicitly declare empty status', async () => {
  for (const section of ['conditions', 'allergies/active', 'allergies/excipient']) {
    const row = section === 'conditions' ? condition() : allergy(section === 'allergies/active');
    const selectionId = section === 'conditions' ? 412 : 44;
    const selectionBody = section === 'conditions' ? { conditionId: 412 }
      : section === 'allergies/active' ? { type: 'ACTIVE', activeIngredientId: 44 }
      : { type: 'EXCIPIENT', excipientId: 44 };
    handler = (_req, res) => json(res, 201, present([row]));
    const added = await profile.mutateProfileList(section, 0, { action: 'add', catalogId: selectionId, previousEntryIds: [] }, profile.profileRequest());
    const add = requests.at(-1);
    assert.equal(add.method, 'POST');
    assert.equal(add.path, base + '/' + section);
    assert.equal(add.headers['if-match'], '"0"');
    assert.deepEqual(add.body, selectionBody);
    handler = (_req, res) => json(res, 200, present([{ ...row, version: 2 }], 2));
    const edited = await profile.mutateProfileList(section, 1, { action: 'edit', entry: added.items[0], catalogId: selectionId }, profile.profileRequest());
    const edit = requests.at(-1);
    assert.equal(edit.method, 'PUT');
    assert.equal(edit.path, base + '/' + section + '/' + entryA);
    assert.equal(edit.headers['x-entry-version'], '1');
    assert.equal(edit.headers['if-match'], '"1"');
    assert.deepEqual(edit.body, selectionBody);
    handler = (_req, res) => json(res, 200, empty('NOT_RECORDED', 3));
    const removed = await profile.mutateProfileList(section, 2, { action: 'remove', entry: edited.items[0] }, profile.profileRequest());
    const del = requests.at(-1);
    assert.equal(del.method, 'DELETE');
    assert.equal(del.headers['x-entry-version'], '2');
    assert.equal(del.body, undefined);
    assert.equal(removed.status, 'NOT_RECORDED');
    handler = (_req, res) => json(res, 200, empty('NONE_REPORTED', 4));
    const none = await profile.mutateProfileList(section, 3, { action: 'status', status: 'NONE_REPORTED' }, profile.profileRequest());
    const declaration = requests.at(-1);
    assert.equal(declaration.path, base + '/' + section + '/status');
    assert.deepEqual(declaration.body, { status: 'NONE_REPORTED' });
    assert.equal(none.status, 'NONE_REPORTED');
  }
});

test('dosage validation checks numeric precision, catalog unit, regular and optional as-needed frequency', () => {
  const units = [{ id: '7', name: 'tablet' }];
  const valid = { doseValue: '0,5', doseUnitId: '7', frequencyType: 'REGULAR', doseCount: '2', intervalValue: '1', intervalUnit: 'DAY' };
  assert.deepEqual(profile.validateDosage(valid, units), { valid: true, dosage });
  for (const doseValue of ['', '0', '-1', '1.2345', '1e2', '10000000', 'abc']) {
    assert.equal(profile.validateDosage({ ...valid, doseValue }, units).valid, false);
  }
  assert.equal(profile.validateDosage({ ...valid, doseUnitId: '999' }, units).valid, false);
  for (const doseCount of ['', '0', '1.5', '2147483648']) {
    assert.equal(profile.validateDosage({ ...valid, doseCount }, units).valid, false);
  }
  const asNeeded = { ...valid, frequencyType: 'AS_NEEDED', doseCount: '', intervalValue: '', intervalUnit: '' };
  assert.deepEqual(profile.validateDosage(asNeeded, units), {
    valid: true, dosage: { ...dosage, frequencyType: 'AS_NEEDED', doseCount: null, intervalValue: null, intervalUnit: null },
  });
  assert.equal(profile.validateDosage({ ...asNeeded, intervalValue: '3' }, units).valid, false);
});

test('medication POST includes product ID; editing only updates dosage; delete targets entry UUID', async () => {
  handler = (_req, res) => json(res, 201, present([medicine()]));
  const added = await profile.mutateProfileList('medications', 0, { action: 'add', catalogId: 21, dosage, expectedUnitCode: 'tablet', previousEntryIds: [] }, profile.profileRequest());
  assert.deepEqual(requests.at(-1).body, { medicationId: 21, ...dosage });
  const changedDose = { ...dosage, doseValue: 1.25, doseCount: 3 };
  handler = (_req, res) => json(res, 200, present([medicine({ ...changedDose, version: 2 })], 2));
  const edited = await profile.mutateProfileList('medications', 1, { action: 'edit', entry: added.items[0], catalogId: 21, dosage: changedDose, expectedUnitCode: 'tablet' }, profile.profileRequest());
  assert.deepEqual(requests.at(-1).body, changedDose);
  assert.equal(requests.at(-1).headers['x-entry-version'], '1');
  assert.equal(edited.items[0].dosage.doseValue, 1.25);
  await assert.rejects(profile.mutateProfileList('medications', 2, { action: 'edit', entry: edited.items[0], catalogId: 22, dosage, expectedUnitCode: 'tablet' }, profile.profileRequest()));
  handler = (_req, res) => json(res, 200, empty('NOT_RECORDED', 3));
  await profile.mutateProfileList('medications', 2, { action: 'remove', entry: edited.items[0] }, profile.profileRequest());
  assert.equal(requests.at(-1).path, base + '/medications/' + entryA);
  assert.equal(requests.at(-1).headers['x-entry-version'], '2');
});

test('loads real catalog-shaped labels and IDs and reuses the existing medication search service', async () => {
  handler = (req, res) => {
    if (req.path === base + '/catalog/dose-units') return json(res, 200, [{ doseUnitId: 7, code: 'tablet' }]);
    if (req.path === base + '/catalog/active-ingredients') return json(res, 200, [{ activeIngredientId: 44, name: 'Test ingredient' }]);
    if (req.path === base + '/catalog/excipients') return json(res, 200, [{ excipientId: 44, name: 'Test excipient' }]);
    if (req.path.startsWith(base + '/catalog/conditions?')) {
      assert.equal(new URL(req.path, 'http://local').searchParams.get('q'), 'Astım');
      return json(res, 200, { release: '2026-01', language: 'tr', attribution: 'WHO', items: [{ conditionId: 412, code: 'CA23', title: 'Test condition', uri: condition().uri }] });
    }
    if (req.path.startsWith('/api/medications/search?')) return json(res, 200, {
      query: 'Test', filter: 'name', sortBy: 'relevance', totalCount: 1, items: [{ id: '21', name: 'Test product', activeIngredients: ['Test'] }],
    });
    return json(res, 404, {});
  };
  const req = profile.profileRequest();
  assert.deepEqual(await profile.loadDoseUnits(req), [{ id: '7', name: 'tablet' }]);
  assert.equal((await profile.loadAllergyOptions('allergies/active', req))[0].name, 'Test ingredient');
  assert.equal((await profile.loadAllergyOptions('allergies/excipient', req))[0].name, 'Test excipient');
  const results = await profile.searchProfileCatalog('conditions', 'Astım', req);
  assert.deepEqual(results[0], { id: '412', name: 'Test condition', code: 'CA23', uri: condition().uri });
  assert.equal((await profile.searchProfileCatalog('medications', 'Test', req))[0].id, '21');
});

test('web writes retain CSRF and version headers without the native credential', async () => {
  transport.setAuthTransportForTests('web');
  handler = (req, res) => {
    if (req.path === '/api/v1/auth/csrf') return json(res, 200, { token: 'test-csrf' });
    return json(res, 200, empty('NONE_REPORTED', 1));
  };
  await api.acquireCsrf();
  await profile.mutateProfileList('conditions', 0, { action: 'status', status: 'NONE_REPORTED' }, profile.profileRequest());
  assert.equal(requests.at(-1).headers['x-csrf-token'], 'test-csrf');
  assert.equal(requests.at(-1).headers['if-match'], '"0"');
  assert.equal(requests.at(-1).headers['x-auth-token'], undefined);
});

test('failed save rejects without mutating the supplied draft; conflict is not automatically retried', async () => {
  const edited = { ...draft, dateOfBirth: '15.06.2000' };
  handler = (_req, res) => json(res, 412, { code: 'PROFILE_VERSION_CONFLICT' });
  await assert.rejects(profile.saveDemographics(edited, 1, profile.profileRequest()), (error) => error.status === 412);
  assert.deepEqual(edited, { ...draft, dateOfBirth: '15.06.2000' });
  assert.equal(requests.length, 1);
  handler = (_req, res) => json(res, 503, { code: 'PROFILE_UNAVAILABLE' });
  await assert.rejects(profile.loadProfile(profile.profileRequest()), (error) => error.status === 503);
  assert.equal(requests.length, 2);
});

test('two-account HTTP walkthrough: server-stored profile survives A sign-out/re-login and B stays isolated', async () => {
  const state = new Map([['test-A', snapshot()], ['test-B', snapshot()]]);
  handler = (req, res) => {
    const patient = state.get(req.headers['x-auth-token']);
    if (!patient) return json(res, 401, { code: 'UNAUTHENTICATED' });
    if (req.path === base + '/demographics') {
      patient.demographics = demographics({ ...req.body, version: 1, age: 31 });
      return json(res, 200, patient.demographics);
    }
    if (req.path === base + '/medications') {
      patient.medications = present([medicine()]);
      return json(res, 201, patient.medications);
    }
    return json(res, 200, patient);
  };
  const a = profile.profileRequest();
  await profile.saveDemographics(draft, 0, a);
  await profile.mutateProfileList('medications', 0, { action: 'add', catalogId: 21, dosage, expectedUnitCode: 'tablet', previousEntryIds: [] }, a);
  // Simulate auth lifecycle's generation advance and credential replacement.
  transport.advanceSessionGeneration(); token = 'test-B';
  const b = await profile.loadProfile(profile.profileRequest());
  assert.equal(b.demographics.birthDate, null);
  assert.equal(b.lists.medications.status, 'NOT_RECORDED');
  await assert.rejects(profile.loadProfile(a), /Superseded/);
  transport.advanceSessionGeneration(); token = 'test-A';
  const reloaded = await profile.loadProfile(profile.profileRequest());
  assert.equal(reloaded.demographics.birthDate, '1995-05-12');
  assert.equal(reloaded.lists.medications.items[0].dosage.doseValue, 0.5);
});

test('late successful response from prior account is discarded; no stale generation can dispatch a write', async () => {
  let release, seen;
  const seenRequest = new Promise((resolve) => { seen = resolve; });
  handler = (_req, res) => { release = () => json(res, 200, snapshot()); seen(); };
  const old = profile.profileRequest();
  const pending = profile.loadProfile(old);
  await seenRequest;
  transport.advanceSessionGeneration(); token = 'test-B';
  release();
  await assert.rejects(pending, /Superseded/);
  await assert.rejects(profile.saveDemographics(draft, 0, old), /Superseded/);
  assert.equal(requests.length, 1);
});

test('changing accounts during asynchronous native credential lookup prevents stale write dispatch', async () => {
  let releaseRead, seen;
  const sawRead = new Promise((resolve) => { seen = resolve; });
  transport.setAuthTransportForTests('native', {
    getItemAsync: () => new Promise((resolve) => { releaseRead = resolve; seen(); }),
  });
  const pending = profile.saveDemographics(draft, 0, profile.profileRequest());
  await sawRead;
  transport.advanceSessionGeneration();
  releaseRead('test-B');
  await assert.rejects(pending, (error) => error.code === 'CONFIG_ERROR');
  assert.equal(requests.length, 0);
});

test('abort cancels catalog request and stale successful data is never published', async () => {
  let seen, finish;
  const started = new Promise((resolve) => { seen = resolve; });
  handler = (_req, res) => { finish = () => json(res, 200, []); seen(); };
  const controller = new AbortController();
  const pending = profile.loadAllergyOptions('allergies/active', profile.profileRequest(controller.signal));
  await started;
  controller.abort(); finish();
  await assert.rejects(pending);
});


test('rejects add and edit success responses if any medication regimen field or resolved unit code differs', async () => {
  const entry = profile.parseProfileList('medications', present([medicine()])).items[0];
  const add = { action: 'add', catalogId: 21, dosage, expectedUnitCode: 'tablet', previousEntryIds: [] };
  const edit = { action: 'edit', catalogId: 21, entry, dosage, expectedUnitCode: 'tablet' };
  const mismatches = [
    { doseValue: 1 }, { doseUnitId: 8 }, { doseUnitCode: 'mg' }, { frequencyType: 'AS_NEEDED' },
    { doseCount: 3 }, { intervalValue: 2 }, { intervalUnit: 'WEEK' },
  ];
  for (const mismatch of mismatches) {
    handler = (_req, res) => json(res, 201, present([medicine(mismatch)]));
    await assert.rejects(profile.mutateProfileList('medications', 0, add, profile.profileRequest()),
      (error) => error.code === 'INVALID_RESPONSE');
    handler = (_req, res) => json(res, 200, present([medicine({ ...mismatch, version: 2 })], 2));
    await assert.rejects(profile.mutateProfileList('medications', 1, edit, profile.profileRequest()),
      (error) => error.code === 'INVALID_RESPONSE');
  }
  const asNeeded = { ...dosage, frequencyType: 'AS_NEEDED', doseCount: null, intervalValue: null, intervalUnit: null };
  handler = (_req, res) => json(res, 201, present([medicine(asNeeded)]));
  await profile.mutateProfileList('medications', 0, { ...add, dosage: asNeeded }, profile.profileRequest());
  handler = (_req, res) => json(res, 201, present([medicine({ frequencyType: 'AS_NEEDED' })]));
  await assert.rejects(profile.mutateProfileList('medications', 0, { ...add, dosage: asNeeded }, profile.profileRequest()),
    (error) => error.code === 'INVALID_RESPONSE');
});

test('an existing matching regimen cannot validate a newly added medication with a wrong dose', async () => {
  const add = { action: 'add', catalogId: 21, dosage, expectedUnitCode: 'tablet', previousEntryIds: [entryA] };
  handler = (_req, res) => json(res, 201, present([medicine(), medicine({ entryId: entryB, doseValue: 1 })], 2));
  await assert.rejects(profile.mutateProfileList('medications', 1, add, profile.profileRequest()),
    (error) => error.code === 'INVALID_RESPONSE');
  handler = (_req, res) => json(res, 201, present([medicine(), medicine({ entryId: entryB })], 2));
  const result = await profile.mutateProfileList('medications', 1, add, profile.profileRequest());
  assert.equal(result.items[1].entryId, entryB);
});

test('editing compares saved dose unit code and ID to the fresh catalog, preserving the old regimen until explicit valid selection', () => {
  const entry = profile.parseProfileList('medications', present([medicine()])).items[0];
  const before = profile.emptyDoseDraft(entry.dosage);
  const unchanged = [{ id: '7', name: 'tablet' }];
  assert.equal(profile.doseUnitNeedsReview(entry, unchanged), false);
  assert.equal(profile.validateDosage(before, unchanged, entry).valid, true);
  const updated = [{ id: '7', name: 'mg' }, { id: '8', name: 'tablet' }];
  assert.equal(profile.doseUnitNeedsReview(entry, updated), true);
  assert.deepEqual(profile.eligibleDoseUnits(entry, updated), [{ id: '8', name: 'tablet' }]);
  assert.equal(profile.validateDosage(before, updated, entry, { id: '7', code: 'mg' }).valid, false);
  assert.equal(profile.validateDosage({ ...before, doseUnitId: '8' }, updated, entry).valid, false);
  assert.equal(profile.validateDosage({ ...before, doseUnitId: '8' }, updated, entry, { id: '8', code: 'tablet' }).valid, true);
  assert.equal(profile.validateDosage({ ...before, doseUnitId: '8' }, updated, entry, { id: '8', code: 'mg' }).valid, false);
  assert.equal(profile.validateDosage(before, [{ id: '8', name: 'tablet' }], entry).valid, false);
  const missing = { ...entry, unitCode: null };
  assert.equal(profile.doseUnitNeedsReview(missing, unchanged), true);
  assert.equal(profile.validateDosage(before, unchanged, missing).valid, false);
  assert.equal(profile.validateDosage(before, unchanged, missing, { id: '7', code: 'tablet' }).valid, true);
  assert.deepEqual(profile.emptyDoseDraft(entry.dosage), before);
});

test('int64 catalog IDs and versions remain exact over the wire, including MAX_SAFE_INTEGER transition', async () => {
  const bigId = '9223372036854775807';
  const bigUnit = '9007199254740993';
  const version = '9007199254740991';
  const rawJson = (res, text) => { res.writeHead(200, { 'Content-Type': 'application/json' }); res.end(text); };
  handler = (_req, res) => rawJson(res, `[{"doseUnitId":${bigUnit},"code":"tablet"}]`);
  const units = await profile.loadDoseUnits(profile.profileRequest());
  assert.deepEqual(units, [{ id: bigUnit, name: 'tablet' }]);
  const selected = profile.validateDosage({ ...profile.emptyDoseDraft(dosage), doseUnitId: bigUnit }, units);
  assert.equal(selected.valid, true);
  assert.equal(selected.dosage.doseUnitId, BigInt(bigUnit));
  handler = (_req, res) => json(res, 200, { items: [{ id: bigId, name: 'Test product', activeIngredients: ['Test ingredient'] }], totalCount: 1, query: 'test', filter: 'name', sortBy: 'relevance' });
  assert.equal((await profile.searchProfileCatalog('medications', 'test', profile.profileRequest()))[0].id, bigId);
  const row = JSON.stringify(medicine({ productName: 'i9223372036854775807: "quoted"', medicationId: '__id__', doseUnitId: '__unit__' }))
    .replace('"__id__"', bigId).replace('"__unit__"', bigUnit);
  handler = (_req, res) => rawJson(res, `{"version":9007199254740992,"status":"PRESENT","items":[${row}]}`);
  const result = await profile.mutateProfileList('medications', Number(version), {
    action: 'add', catalogId: profile.catalogIdFromString(bigId), dosage: selected.dosage,
    expectedUnitCode: 'tablet', previousEntryIds: [],
  }, profile.profileRequest());
  assert.equal(result.version, BigInt('9007199254740992'));
  assert.equal(result.items[0].catalogId, BigInt(bigId));
  assert.equal(result.items[0].name, 'i9223372036854775807: "quoted"');
  assert.match(requests.at(-1).rawBody, /"medicationId":9223372036854775807/);
  assert.match(requests.at(-1).rawBody, /"doseUnitId":9007199254740993/);
  assert.equal(requests.at(-1).headers['if-match'], '"9007199254740991"');
  handler = (_req, res) => rawJson(res, `{"version":9007199254740993,"status":"PRESENT","items":[${row.replace('"version":1', '"version":2')}]}`);
  const changed = await profile.mutateProfileList('medications', result.version, {
    action: 'edit', catalogId: result.items[0].catalogId, entry: result.items[0], dosage: selected.dosage, expectedUnitCode: 'tablet',
  }, profile.profileRequest());
  assert.equal(changed.version, BigInt('9007199254740993'));
  assert.equal(requests.at(-1).headers['if-match'], '"9007199254740992"');
  assert.equal(requests.at(-1).headers['x-entry-version'], '1');
  assert.equal(profile.catalogIdFromString('9223372036854775808'), null);
  for (const invalid of ['0', '01', '1e3', '1.0', '-1', ' 1', 'abc']) assert.equal(profile.catalogIdFromString(invalid), null);
  handler = (_req, res) => rawJson(res, '[{"doseUnitId":9223372036854775808,"code":"tablet"}]');
  await assert.rejects(profile.loadDoseUnits(profile.profileRequest()), (error) => error.code === 'INVALID_RESPONSE');
  handler = (_req, res) => rawJson(res, '[{"doseUnitId":"9007199254740993","code":"tablet"}]');
  await assert.rejects(profile.loadDoseUnits(profile.profileRequest()), (error) => error.code === 'INVALID_RESPONSE');
});

test('large record versions are sent as exact headers; adjacent large condition IDs are not conflated', async () => {
  const exact = '9007199254740993';
  const next = '9007199254740994';
  const raw = (res, text) => { res.writeHead(200, { 'Content-Type': 'application/json' }); res.end(text); };
  const conditionRow = JSON.stringify(condition({ version: '__v__', conditionId: '__id__' }))
    .replace('"__v__"', exact).replace('"__id__"', exact);
  const secondRow = conditionRow.replace(entryA, entryB).replace('"conditionId":' + exact, '"conditionId":9007199254740992');
  handler = (_req, res) => raw(res, `{"version":${exact},"status":"PRESENT","items":[${conditionRow},${secondRow}]}`);
  const list = await profile.loadList('conditions', profile.profileRequest());
  assert.notEqual(list.items[0].catalogId, list.items[1].catalogId);
  assert.equal(profile.validateCatalogSelection(exact, [{ id: exact, name: 'Test condition' }], list.items, entryA).valid, true);
  handler = (_req, res) => raw(res, `{"version":${next},"status":"PRESENT","items":[${conditionRow.replace('"version":' + exact, '"version":' + next)},${secondRow}]}`);
  const updated = await profile.mutateProfileList('conditions', list.version, { action: 'edit', entry: list.items[0], catalogId: list.items[0].catalogId }, profile.profileRequest());
  assert.equal(updated.items[0].version, BigInt(next));
  assert.equal(requests.at(-1).headers['if-match'], `"${exact}"`);
  assert.equal(requests.at(-1).headers['x-entry-version'], exact);
  assert.match(requests.at(-1).rawBody, /"conditionId":9007199254740993/);
});

test('medication selection resolves a current result by exact stable ID and never inherits another product regimen', async () => {
  const { confirmMedicationSelection, resolveMedicationCandidate } = await import('@/services/medicationEntryPresentation');
  const first = { id: '9007199254740992', name: 'Test product A' };
  const second = { id: '9007199254740993', name: 'Test product B' };
  const previous = { selected: first, dose: profile.emptyDoseDraft(dosage), explicitUnit: { id: '7', code: 'tablet' } };
  assert.equal(resolveMedicationCandidate([first, second], second.id), second);
  assert.equal(resolveMedicationCandidate([first], second.id), undefined);
  assert.equal(resolveMedicationCandidate([first, second], undefined), undefined);
  const same = confirmMedicationSelection(previous, { ...first, detail: 'Updated description' });
  assert.deepEqual(same.dose, previous.dose);
  assert.deepEqual(same.explicitUnit, previous.explicitUnit);
  assert.deepEqual(confirmMedicationSelection(previous, second), {
    selected: second, dose: profile.emptyDoseDraft(), explicitUnit: undefined,
  });
  assert.deepEqual(previous.dose, profile.emptyDoseDraft(dosage));
  assert.deepEqual(confirmMedicationSelection({ dose: profile.emptyDoseDraft() }, first).dose, profile.emptyDoseDraft());
});

test('medication dose and regular frequency previews describe the actual user-entered values', async () => {
  const { medicationDraftPreview } = await import('@/services/medicationEntryPresentation');
  const units = [{ id: '7', name: 'tablet' }];
  const dose = { ...profile.emptyDoseDraft(dosage), doseValue: '0,5' };
  assert.deepEqual(medicationDraftPreview(profile.emptyDoseDraft(), units), { doseText: null, frequencyText: null });
  assert.deepEqual(medicationDraftPreview(dose, units), {
    doseText: 'Her kullanımda 0,5 tablet', frequencyText: 'Günde 2 kez',
  });
  assert.equal(medicationDraftPreview({ ...dose, intervalValue: '3', intervalUnit: 'WEEK' }, units).frequencyText, '3 hafta içinde 2 kez');
  assert.equal(medicationDraftPreview({ ...dose, doseValue: '0' }, units).doseText, null);
  assert.equal(medicationDraftPreview({ ...dose, doseValue: '1,1234' }, units).doseText, null);
  assert.equal(medicationDraftPreview(dose, []).doseText, null);
  assert.equal(medicationDraftPreview({ ...dose, doseCount: '0' }, units).frequencyText, null);
  assert.equal(medicationDraftPreview({ ...dose, doseCount: '2147483648' }, units).frequencyText, null);
  assert.equal(medicationDraftPreview({ ...dose, intervalUnit: 'constructor' }, units).frequencyText, null);
});

test('medication preview distinguishes optional as-needed frequency and does not summarize a partial interval', async () => {
  const { medicationDraftPreview } = await import('@/services/medicationEntryPresentation');
  const units = [{ id: '7', name: 'tablet' }];
  const dose = { ...profile.emptyDoseDraft(dosage), frequencyType: 'AS_NEEDED' };
  assert.equal(medicationDraftPreview(dose, units).frequencyText, 'Gerektiğinde · Günde 2 kez');
  assert.equal(medicationDraftPreview({ ...dose, intervalValue: '' }, units).frequencyText, null);
  assert.equal(medicationDraftPreview({ ...dose, intervalValue: '', intervalUnit: '', doseCount: '' }, units).frequencyText,
    'Gerektiğinde');
});

test('medication dose preview respects stored and current dose-unit consistency', async () => {
  const { medicationDraftPreview } = await import('@/services/medicationEntryPresentation');
  const entry = profile.parseProfileList('medications', present([medicine()])).items[0];
  const dose = profile.emptyDoseDraft(entry.dosage);
  const changedUnits = [{ id: '7', name: 'mg' }, { id: '8', name: 'tablet' }];
  assert.equal(medicationDraftPreview(dose, changedUnits, entry).doseText, null);
  assert.equal(medicationDraftPreview(dose, changedUnits, entry, { id: '7', code: 'mg' }).doseText, null);
  assert.equal(medicationDraftPreview({ ...dose, doseUnitId: '8' }, changedUnits, entry).doseText, null);
  assert.equal(medicationDraftPreview({ ...dose, doseUnitId: '8' }, changedUnits, entry, { id: '8', code: 'tablet' }).doseText,
    'Her kullanımda 0,5 tablet');
});

test('frequency choices map to the unchanged API contract and preserve the independent dose', async () => {
  const { frequencyDraftForMode, frequencyInputError, inferFrequencyMode, frequencySummary, savedFrequencySummary } =
    await import('@/services/medicationEntryPresentation');
  const units = [{ id: '7', name: 'tablet' }];
  const initial = profile.emptyDoseDraft(dosage);

  const period = frequencyDraftForMode(initial, 'PER_PERIOD');
  assert.equal(period.intervalValue, '1');
  assert.equal(period.doseCount, '');
  assert.equal(period.intervalUnit, '');
  assert.equal(period.doseValue, initial.doseValue);
  assert.equal(period.doseUnitId, initial.doseUnitId);
  assert.ok(frequencyInputError(period, 'PER_PERIOD'));
  for (const [unit, count, expected] of [
    ['DAY', '2', 'Günde 2 kez'], ['WEEK', '3', 'Haftada 3 kez'],
    ['MONTH', '1', 'Ayda 1 kez'], ['HOUR', '2', 'Saatte 2 kez'],
  ]) {
    const draft = { ...period, intervalUnit: unit, doseCount: count };
    assert.equal(frequencyInputError(draft, 'PER_PERIOD'), null);
    assert.equal(frequencySummary(draft, 'PER_PERIOD'), expected);
    const result = profile.validateDosage(draft, units);
    assert.equal(result.valid, true);
    assert.deepEqual(result.dosage, { ...dosage, doseCount: Number(count), intervalValue: 1, intervalUnit: unit });
    assert.equal(savedFrequencySummary(result.dosage), expected);
  }

  const interval = frequencyDraftForMode(initial, 'EVERY_INTERVAL');
  assert.equal(interval.doseCount, '1');
  assert.equal(interval.intervalValue, '');
  assert.equal(interval.intervalUnit, '');
  assert.equal(interval.doseUnitId, initial.doseUnitId);
  assert.ok(frequencyInputError(interval, 'EVERY_INTERVAL'));
  for (const [unit, length, expected] of [
    ['HOUR', '8', '8 saatte bir'], ['DAY', '2', '2 günde bir'],
    ['WEEK', '2', '2 haftada bir'], ['MONTH', '3', '3 ayda bir'],
  ]) {
    const draft = { ...interval, intervalUnit: unit, intervalValue: length };
    assert.equal(frequencyInputError(draft, 'EVERY_INTERVAL'), null);
    assert.equal(frequencySummary(draft, 'EVERY_INTERVAL'), expected);
    const result = profile.validateDosage(draft, units);
    assert.equal(result.valid, true);
    assert.deepEqual(result.dosage, { ...dosage, doseCount: 1, intervalValue: Number(length), intervalUnit: unit });
    assert.equal(inferFrequencyMode(profile.emptyDoseDraft(result.dosage)), 'EVERY_INTERVAL');
    assert.equal(savedFrequencySummary(result.dosage), expected);
  }

  // These are equivalent in the existing API: 'daily once' versus 'every day once'.
  const daily = { ...interval, intervalValue: '1', intervalUnit: 'DAY' };
  assert.equal(frequencySummary(daily, 'EVERY_INTERVAL'), '1 günde bir');
  assert.equal(frequencySummary(daily), 'Günde 1 kez');
  assert.ok(frequencyInputError({ ...daily, doseCount: '2' }, 'EVERY_INTERVAL'));
});

test('legacy multi-period frequency, as-needed without a frequency, and mode switches are safe', async () => {
  const { frequencyDraftForMode, frequencyInputError, inferFrequencyMode, frequencySummary, savedFrequencySummary } =
    await import('@/services/medicationEntryPresentation');
  const units = [{ id: '7', name: 'tablet' }];
  const legacy = { ...dosage, doseCount: 3, intervalValue: 2, intervalUnit: 'WEEK' };
  const draft = profile.emptyDoseDraft(legacy);
  assert.equal(inferFrequencyMode(draft), 'PER_PERIOD');
  assert.equal(frequencySummary(draft, 'PER_PERIOD'), '2 hafta içinde 3 kez');
  assert.equal(frequencyInputError(draft, 'PER_PERIOD'), null);
  assert.deepEqual(profile.validateDosage(draft, units).dosage, legacy);
  assert.equal(savedFrequencySummary(legacy), '2 hafta içinde 3 kez');

  const switched = frequencyDraftForMode(draft, 'EVERY_INTERVAL');
  assert.equal(switched.doseValue, draft.doseValue);
  assert.equal(frequencySummary(switched), null);
  assert.equal(profile.validateDosage(switched, units).valid, false);
  const restoredPeriod = frequencyDraftForMode(switched, 'PER_PERIOD');
  assert.equal(restoredPeriod.intervalValue, '1');
  assert.equal(restoredPeriod.doseCount, '');
  assert.equal(restoredPeriod.intervalUnit, '');
  assert.ok(frequencyInputError({ ...draft, doseCount: '0' }, 'PER_PERIOD'));
  assert.ok(frequencyInputError({ ...draft, intervalValue: '1.5' }, 'PER_PERIOD'));
  assert.ok(frequencyInputError({ ...draft, intervalUnit: 'constructor' }, 'PER_PERIOD'));

  const needed = frequencyDraftForMode({ ...draft, frequencyType: 'AS_NEEDED' }, undefined);
  assert.equal(inferFrequencyMode(needed), undefined);
  assert.equal(frequencyInputError(needed), null);
  assert.equal(frequencySummary(needed), 'Gerektiğinde');
  const result = profile.validateDosage(needed, units);
  assert.equal(result.valid, true);
  assert.deepEqual(result.dosage, { ...dosage, frequencyType: 'AS_NEEDED', doseCount: null, intervalValue: null, intervalUnit: null });
  assert.ok(frequencyInputError({ ...needed, frequencyType: 'REGULAR' }));
});
