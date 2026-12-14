import assert from 'node:assert/strict';
import test from 'node:test';
import { SYNTHETIC_PATIENTS } from '../src/services/professionalPreviewFixtures.ts';
import {
  calculateAge,
  formatTurkishDate,
  getActiveSyntheticPatientById,
  getInitials,
  isPlainTcknQuery,
  isValidMaskedTckn,
  listActiveSyntheticPatients,
  searchActiveSyntheticPatients,
  validateProfessionalPreviewSearchQuery,
} from '../src/services/professionalPreviewService.ts';

test('fixtures contain both active and non-active synthetic records with strictly masked TCKNs and no 11-digit numbers', () => {
  const active = SYNTHETIC_PATIENTS.filter((p) => p.status === 'active');
  const inactiveOrDeleted = SYNTHETIC_PATIENTS.filter((p) => p.status !== 'active');

  assert.ok(active.length >= 4);
  assert.ok(inactiveOrDeleted.length >= 2);

  for (const patient of SYNTHETIC_PATIENTS) {
    assert.equal(
      isValidMaskedTckn(patient.maskedTckn),
      true,
      `Expected NFR-3.9 masked TCKN for ${patient.id}, got ${patient.maskedTckn}`,
    );
    assert.match(patient.email, /@example\.invalid$/);
  }

  const serialized = JSON.stringify(SYNTHETIC_PATIENTS);
  assert.equal(/\d{11}/.test(serialized), false, 'Fixtures must never contain an 11-digit TCKN');
});

test('listActiveSyntheticPatients excludes inactive and deleted synthetic records', () => {
  const active = listActiveSyntheticPatients(SYNTHETIC_PATIENTS);
  assert.equal(active.length, 8);
  assert.ok(active.every((p) => p.status === 'active'));
  assert.equal(
    active.some((p) => p.id === 'syn-pat-901' || p.id === 'syn-pat-902'),
    false,
  );
});

test('two active synthetic patients with the same name are both returned and distinguishable', () => {
  const results = searchActiveSyntheticPatients('Ahmet Yılmaz', SYNTHETIC_PATIENTS);
  assert.equal(results.length, 2);
  assert.equal(results[0].fullName, results[1].fullName);
  assert.notEqual(results[0].id, results[1].id);
  assert.notEqual(results[0].maskedTckn, results[1].maskedTckn);
  assert.notEqual(results[0].dateOfBirth, results[1].dateOfBirth);
});

test('search handles Turkish case and diacritic normalization cleanly', () => {
  const lower = searchActiveSyntheticPatients('ahmet yilmaz', SYNTHETIC_PATIENTS);
  const upper = searchActiveSyntheticPatients('AHMET YILMAZ', SYNTHETIC_PATIENTS);
  assert.deepEqual(
    lower.map((p) => p.id),
    upper.map((p) => p.id),
  );
  assert.equal(lower.length, 2);

  const celikAscii = searchActiveSyntheticPatients('celik', SYNTHETIC_PATIENTS);
  const celikTurkish = searchActiveSyntheticPatients('ÇELİK', SYNTHETIC_PATIENTS);
  assert.deepEqual(
    celikAscii.map((p) => p.id),
    ['syn-pat-105'],
  );
  assert.deepEqual(
    celikTurkish.map((p) => p.id),
    ['syn-pat-105'],
  );
  const ibrahimAscii = searchActiveSyntheticPatients('ibrahim ozgur', SYNTHETIC_PATIENTS);
  const ibrahimTurkish = searchActiveSyntheticPatients('İBRAHİM ÖZGÜR', SYNTHETIC_PATIENTS);
  assert.deepEqual(
    ibrahimAscii.map((p) => p.id),
    ['syn-pat-108'],
  );
  assert.deepEqual(
    ibrahimTurkish.map((p) => p.id),
    ['syn-pat-108'],
  );

  const similarPrefix = searchActiveSyntheticPatients('fatma sahin', SYNTHETIC_PATIENTS);
  assert.deepEqual(
    similarPrefix.map((p) => p.id),
    ['syn-pat-106', 'syn-pat-107'],
  );
});

test('search matches visible masked TCKN patterns and rejects plain 11-digit TCKN queries', () => {
  const fullMaskMatch = searchActiveSyntheticPatients('123******45', SYNTHETIC_PATIENTS);
  assert.deepEqual(
    fullMaskMatch.map((p) => p.id),
    ['syn-pat-101'],
  );

  const prefixMatch = searchActiveSyntheticPatients('482', SYNTHETIC_PATIENTS);
  assert.deepEqual(
    prefixMatch.map((p) => p.id),
    ['syn-pat-102'],
  );

  assert.equal(isPlainTcknQuery('12345678901'), true);
  assert.deepEqual(searchActiveSyntheticPatients('12345678901', SYNTHETIC_PATIENTS), []);
  assert.deepEqual(searchActiveSyntheticPatients('123 456 789 01', SYNTHETIC_PATIENTS), []);
});

test('search never leaks inactive or deleted patients and returns empty array for non-matching queries', () => {
  assert.deepEqual(searchActiveSyntheticPatients('Mehmet Demir', SYNTHETIC_PATIENTS), []);
  assert.deepEqual(searchActiveSyntheticPatients('841******27', SYNTHETIC_PATIENTS), []);
  assert.deepEqual(searchActiveSyntheticPatients('Ayşe Öztürk', SYNTHETIC_PATIENTS), []);
  assert.deepEqual(searchActiveSyntheticPatients('xyz123', SYNTHETIC_PATIENTS), []);
});

test('getActiveSyntheticPatientById fails closed for inactive, deleted, blank, and unknown IDs', () => {
  const active = getActiveSyntheticPatientById('syn-pat-101', SYNTHETIC_PATIENTS);
  assert.equal(active?.fullName, 'Ahmet Yılmaz');

  assert.equal(getActiveSyntheticPatientById('syn-pat-901', SYNTHETIC_PATIENTS), null);
  assert.equal(getActiveSyntheticPatientById('syn-pat-902', SYNTHETIC_PATIENTS), null);
  assert.equal(getActiveSyntheticPatientById('unknown-id', SYNTHETIC_PATIENTS), null);
  assert.equal(getActiveSyntheticPatientById('   ', SYNTHETIC_PATIENTS), null);
});

test('calculateAge handles before/on/after birthday, leap day, future dates, and invalid dates', () => {
  assert.equal(calculateAge('1968-04-12', new Date(2026, 3, 11)), 57);
  assert.equal(calculateAge('1968-04-12', new Date(2026, 3, 12)), 58);
  assert.equal(calculateAge('1968-04-12', new Date(2026, 3, 13)), 58);

  // 1996-02-29 leap-day birth date in a non-leap year (2026)
  assert.equal(calculateAge('1996-02-29', new Date(2026, 1, 28)), 29);
  assert.equal(calculateAge('1996-02-29', new Date(2026, 2, 1)), 30);

  // Invalid or future dates
  assert.equal(calculateAge('2025-02-29', new Date(2026, 5, 1)), null);
  assert.equal(calculateAge('2030-01-01', new Date(2026, 5, 1)), null);
  assert.equal(calculateAge('not-a-date', new Date(2026, 5, 1)), null);
});

test('formatTurkishDate and getInitials format display helpers cleanly', () => {
  assert.equal(formatTurkishDate('1996-02-29'), '29.02.1996');
  assert.equal(formatTurkishDate('invalid'), 'Geçersiz tarih');
  assert.equal(getInitials('Ahmet Yılmaz'), 'AY');
  assert.equal(getInitials('Zeynep'), 'ZE');
});

test('validateProfessionalPreviewSearchQuery enforces validation order and edge cases', () => {
  assert.deepEqual(validateProfessionalPreviewSearchQuery('   '), {
    valid: true,
    normalizedQuery: '',
  });
  assert.equal(searchActiveSyntheticPatients('   ', SYNTHETIC_PATIENTS).length, 8);

  const invalidChars = validateProfessionalPreviewSearchQuery('@@@');
  assert.equal(invalidChars.valid, false);
  if (!invalidChars.valid) {
    assert.equal(invalidChars.reason, 'invalid-chars');
  }
  assert.deepEqual(validateProfessionalPreviewSearchQuery('aaa'), {
    valid: true,
    normalizedQuery: 'aaa',
  });

  const tooLong = validateProfessionalPreviewSearchQuery('a'.repeat(61));
  assert.equal(tooLong.valid, false);
  if (!tooLong.valid) {
    assert.equal(tooLong.reason, 'too-long');
  }

  for (const shortInput of ['ğ', 'a*', '******', '1']) {
    const result = validateProfessionalPreviewSearchQuery(shortInput);
    assert.equal(result.valid, false, `Expected too-short for "${shortInput}"`);
    if (!result.valid) {
      assert.equal(result.reason, 'too-short');
    }
  }

  assert.equal(validateProfessionalPreviewSearchQuery('45').valid, true);
  assert.equal(validateProfessionalPreviewSearchQuery('123******45').valid, true);
  assert.equal(validateProfessionalPreviewSearchQuery('İbrahim Özgür').valid, true);
  assert.equal(validateProfessionalPreviewSearchQuery('12345678901').valid, true);
  assert.equal(isPlainTcknQuery('12345678901'), true);
});
