import assert from 'node:assert/strict';
import test from 'node:test';
import {
  classifyMedicationDetailsHttpError,
  getSafeSourceUrl,
  isValidMedicationId,
  MedicationDetailsContractError,
  parseMedicationDetailsResponse,
} from '../src/services/medicationDetailsContract.ts';

function createValidPayload(overrides = {}) {
  return {
    id: '2',
    name: 'AUGMENTİN-BID 875/125 mg Film Kaplı Tablet',
    verificationStatus: 'verified',
    fieldVerification: {
      name: 'verified',
      pharmaceuticalForm: 'verified',
      routeOfAdministration: 'verified',
    },
    activeIngredients: [
      { name: 'Amoksisilin', strength: '875 mg', verificationStatus: 'verified' },
      { name: 'Klavulanik Asit', strength: '125 mg', verificationStatus: 'verified' },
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
        title: 'AUGMENTİN-BID 875/125 mg — KÜB',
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

test('accepts positive decimal medication IDs up to 18 digits and rejects invalid formats', () => {
  assert.equal(isValidMedicationId('1'), true);
  assert.equal(isValidMedicationId('999999999999999999'), true);
  assert.equal(isValidMedicationId(' 42 '), true);

  assert.equal(isValidMedicationId(''), false);
  assert.equal(isValidMedicationId('0'), false);
  assert.equal(isValidMedicationId('-5'), false);
  assert.equal(isValidMedicationId('01'), false);
  assert.equal(isValidMedicationId('abc'), false);
  assert.equal(isValidMedicationId('1234567890123456789'), false);
  assert.equal(isValidMedicationId('../ping'), false);
});

test('parses a valid multi-ingredient backend payload with null clinical fields and TİTCK source', () => {
  const result = parseMedicationDetailsResponse(createValidPayload(), '2');

  assert.equal(result.id, '2');
  assert.equal(result.verificationStatus, 'verified');
  assert.equal(result.activeIngredients.length, 2);
  assert.deepEqual(result.activeIngredients[1], {
    name: 'Klavulanik Asit',
    strength: '125 mg',
    verificationStatus: 'verified',
  });
  assert.equal(result.overview, null);
  assert.equal(result.dosage, null);
  assert.equal(result.sources[0].publisher, 'TİTCK');
  assert.equal(result.sources[0].verificationStatus, 'unverified');
});

test('parses populated clinical fields, partial dosage, and valid tags cleanly', () => {
  const result = parseMedicationDetailsResponse(
    createValidPayload({
      overview: 'Bakteriyel enfeksiyonların tedavisinde kullanılır.',
      dosage: {
        commonDose: '1 tablet',
        frequency: '12 saatte bir',
        maxDailyDose: null,
      },
      commonSideEffects: ['İshal', 'Bulantı'],
      precautions: ['Penisilin alerjisinde kullanılmamalıdır.'],
      tags: [{ label: 'Antibiyotik', tone: 'primary', icon: 'shield-outline' }],
    }),
    '2',
  );

  const allNullDosageResult = parseMedicationDetailsResponse(
    createValidPayload({
      dosage: { commonDose: null, frequency: '   ', maxDailyDose: null },
    }),
    '2',
  );
  assert.equal(allNullDosageResult.dosage, null);

  assert.equal(result.overview, 'Bakteriyel enfeksiyonların tedavisinde kullanılır.');
  assert.deepEqual(result.dosage, {
    commonDose: '1 tablet',
    frequency: '12 saatte bir',
    maxDailyDose: null,
  });
  assert.deepEqual(result.commonSideEffects, ['İshal', 'Bulantı']);
  assert.deepEqual(result.precautions, ['Penisilin alerjisinde kullanılmamalıdır.']);
  assert.deepEqual(result.tags, [
    { label: 'Antibiyotik', tone: 'primary', icon: 'shield-outline' },
  ]);
});

test('handles DRAFT/unverified records, missing route, empty activeIngredients, and omitted publisher gracefully', () => {
  const payload = createValidPayload({
    id: '5',
    verificationStatus: 'unverified',
    fieldVerification: {
      name: 'verified',
      pharmaceuticalForm: 'verified',
      routeOfAdministration: 'missing',
    },
    activeIngredients: [],
    routeOfAdministration: null,
    sources: [
      {
        id: '20',
        title: 'Harici Kaynak Belgesi',
        documentType: 'OTHER_DOC',
        lastUpdated: null,
        url: 'https://example.org/doc.pdf',
        verificationStatus: 'unverified',
      },
    ],
  });

  const result = parseMedicationDetailsResponse(payload, '5');

  assert.equal(result.verificationStatus, 'unverified');
  assert.equal(result.routeOfAdministration, null);
  assert.equal(result.fieldVerification.routeOfAdministration, 'missing');
  assert.deepEqual(result.activeIngredients, []);
  assert.equal(result.sources[0].publisher, undefined);
  assert.equal(result.sources[0].lastUpdated, undefined);
  assert.equal(result.sources[0].documentType, 'OTHER_DOC');
});

test('rejects non-object root payloads, ID mismatch, duplicate source IDs, and malformed required fields (fail-closed)', () => {
  for (const invalidRoot of [null, undefined, 'invalid', [], 42]) {
    assert.throws(
      () => parseMedicationDetailsResponse(invalidRoot, '2'),
      MedicationDetailsContractError,
    );
  }

  assert.throws(
    () => parseMedicationDetailsResponse(createValidPayload({ id: '99' }), '2'),
    MedicationDetailsContractError,
  );

  assert.throws(
    () =>
      parseMedicationDetailsResponse(
        createValidPayload({
          sources: [
            { id: '10', title: 'Kaynak 1', documentType: 'KÜB', verificationStatus: 'unverified' },
            { id: '10', title: 'Kaynak 2', documentType: 'KT', verificationStatus: 'unverified' },
          ],
        }),
        '2',
      ),
    MedicationDetailsContractError,
  );

  assert.throws(
    () =>
      parseMedicationDetailsResponse(
        createValidPayload({
          activeIngredients: [{ name: '', strength: '500 mg', verificationStatus: 'verified' }],
        }),
        '2',
      ),
    MedicationDetailsContractError,
  );

  assert.throws(
    () =>
      parseMedicationDetailsResponse(createValidPayload({ verificationStatus: 'VERIFIED' }), '2'),
    MedicationDetailsContractError,
  );
});

test('rejects malformed optional clinical fields, invalid tags, and missing source verification status', () => {
  assert.throws(
    () => parseMedicationDetailsResponse(createValidPayload({ dosage: '500 mg' }), '2'),
    MedicationDetailsContractError,
  );

  assert.throws(
    () =>
      parseMedicationDetailsResponse(
        createValidPayload({ commonSideEffects: ['Bulantı', '   '] }),
        '2',
      ),
    MedicationDetailsContractError,
  );

  assert.throws(
    () =>
      parseMedicationDetailsResponse(
        createValidPayload({ precautions: 'Tek metin olmamalı' }),
        '2',
      ),
    MedicationDetailsContractError,
  );

  assert.throws(
    () =>
      parseMedicationDetailsResponse(
        createValidPayload({
          tags: [{ label: 'Ağrı Kesici', tone: 'danger', icon: 'pill' }],
        }),
        '2',
      ),
    MedicationDetailsContractError,
  );

  assert.throws(
    () =>
      parseMedicationDetailsResponse(
        createValidPayload({
          sources: [
            { id: '10', title: 'Kaynak', documentType: 'KÜB', verificationStatus: 'missing' },
          ],
        }),
        '2',
      ),
    MedicationDetailsContractError,
  );
});

test('rejects missing pharmaceuticalForm or routeOfAdministration marked as verified', () => {
  assert.throws(
    () =>
      parseMedicationDetailsResponse(
        createValidPayload({
          routeOfAdministration: null,
          fieldVerification: {
            name: 'verified',
            pharmaceuticalForm: 'verified',
            routeOfAdministration: 'verified',
          },
        }),
        '2',
      ),
    MedicationDetailsContractError,
  );

  assert.throws(
    () =>
      parseMedicationDetailsResponse(
        createValidPayload({
          pharmaceuticalForm: null,
          fieldVerification: {
            name: 'verified',
            pharmaceuticalForm: 'verified',
            routeOfAdministration: 'verified',
          },
        }),
        '2',
      ),
    MedicationDetailsContractError,
  );
});

test('distinguishes backend MEDICATION_NOT_FOUND and INVALID_MEDICATION_ID from generic 404/400 errors', () => {
  assert.deepEqual(
    classifyMedicationDetailsHttpError(404, {
      code: 'MEDICATION_NOT_FOUND',
      message: 'İlaç kaydı bulunamadı.',
    }),
    { kind: 'notFound' },
  );

  const generic404 = classifyMedicationDetailsHttpError(404, '<html>Not Found</html>');
  assert.equal(generic404.kind, 'error');
  assert.match(generic404.userMessage, /404/);

  assert.deepEqual(
    classifyMedicationDetailsHttpError(400, {
      code: 'INVALID_MEDICATION_ID',
      message: 'İlaç kimliği pozitif bir tam sayı olmalıdır.',
    }),
    { kind: 'invalidId' },
  );

  const generic400 = classifyMedicationDetailsHttpError(400, { error: 'Bad Request' });
  assert.equal(generic400.kind, 'error');
});

test('maps 401, 429, 503 DETAILS_UNAVAILABLE, and 500 responses to retryable Turkish errors', () => {
  const unavailable = classifyMedicationDetailsHttpError(503, { code: 'DETAILS_UNAVAILABLE' });
  assert.equal(unavailable.kind, 'error');
  assert.match(unavailable.userMessage, /kullanılamıyor/);

  const forbiddenError = classifyMedicationDetailsHttpError(403, null);
  assert.equal(forbiddenError.kind, 'error');
  assert.match(forbiddenError.userMessage, /yetkiniz/);

  const authError = classifyMedicationDetailsHttpError(401, null);
  assert.equal(authError.kind, 'error');
  assert.match(authError.userMessage, /Oturum/);

  const rateLimited = classifyMedicationDetailsHttpError(429, null);
  assert.equal(rateLimited.kind, 'error');
  assert.match(rateLimited.userMessage, /Çok fazla istek/);

  const serverError = classifyMedicationDetailsHttpError(500, null);
  assert.equal(serverError.kind, 'error');
  assert.match(serverError.userMessage, /Sunucu tarafında/);
});

test('only allows http and https protocols for source URLs', () => {
  assert.equal(
    getSafeSourceUrl('https://www.titck.gov.tr/kub/parol'),
    'https://www.titck.gov.tr/kub/parol',
  );
  assert.equal(getSafeSourceUrl('http://example.org/doc'), 'http://example.org/doc');
  assert.equal(getSafeSourceUrl('javascript:alert(1)'), null);
  assert.equal(getSafeSourceUrl('not-a-url'), null);
  assert.equal(getSafeSourceUrl(undefined), null);
});
