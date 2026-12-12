import assert from 'node:assert/strict';
import test from 'node:test';
import {
  calculateAge,
  formatDateOfBirthInput,
  parseDateOfBirth,
  validateHealthRecordSelection,
  validatePersonalHealthInformation,
} from '../src/services/healthProfileValidation.ts';

const today = new Date();
const todayString = `${String(today.getDate()).padStart(2, '0')}.${String(today.getMonth() + 1).padStart(2, '0')}.${today.getFullYear()}`;

const validPersonalInformation = {
  fullName: 'Ayşe Yılmaz',
  email: 'ayse@example.test',
  dateOfBirth: todayString,
  sexId: 'female',
  pregnancyStatusId: '',
  breastfeedingStatusId: '',
};

const conditionOptions = [
  { id: 'condition-asthma', name: 'Astım' },
  { id: 'condition-hypertension', name: 'Hipertansiyon' },
];

const allergyOptions = [
  { id: 'allergy-penicillin', name: 'Penisilin', category: 'Etken Madde' },
  { id: 'allergy-lactose', name: 'Laktoz', category: 'Yardımcı Madde' },
];

test('formats complete and partial birth dates while accepting manual separators', () => {
  assert.deepEqual(formatDateOfBirthInput('30032000'), {
    value: '30.03.2000',
    selectionStart: 10,
  });
  assert.equal(formatDateOfBirthInput('30.03.2000').value, '30.03.2000');
  assert.equal(formatDateOfBirthInput('30..03.2000').value, '30.03.2000');
  assert.equal(formatDateOfBirthInput('3').value, '3');
  assert.equal(formatDateOfBirthInput('30').value, '30.');
  assert.equal(formatDateOfBirthInput('30.0').value, '30.0');
  assert.equal(formatDateOfBirthInput('3003').value, '30.03.');
});

test('filters unsupported characters and limits birth dates to eight digits', () => {
  assert.deepEqual(formatDateOfBirthInput('3a0/0x3.2!0.0-0 1'), {
    value: '30.03.2000',
    selectionStart: 10,
  });
  assert.equal(formatDateOfBirthInput('311220001234').value, '31.12.2000');
});

test('keeps the cursor usable when deleting separators or editing the date', () => {
  const previousValue = '30.03.2000';

  assert.deepEqual(formatDateOfBirthInput('3003.2000', previousValue, 3), {
    value: previousValue,
    selectionStart: 2,
  });
  assert.deepEqual(formatDateOfBirthInput('3003.2000', previousValue, 2), {
    value: previousValue,
    selectionStart: 3,
  });
  assert.deepEqual(formatDateOfBirthInput('30.04.2000', previousValue, 5), {
    value: '30.04.2000',
    selectionStart: 6,
  });
});

test('requires core personal fields and leaves status fields optional', () => {
  assert.deepEqual(validatePersonalHealthInformation(validPersonalInformation), {});

  const errors = validatePersonalHealthInformation({
    ...validPersonalInformation,
    fullName: '  ',
    email: '',
    dateOfBirth: '',
    sexId: '',
  });

  assert.deepEqual(Object.keys(errors).sort(), ['dateOfBirth', 'email', 'fullName', 'sexId']);
});

test('validates email format and calendar dates', () => {
  const errors = validatePersonalHealthInformation({
    ...validPersonalInformation,
    email: 'gecersiz',
    dateOfBirth: '31.02.1990',
  });

  assert.ok(errors.email);
  assert.ok(errors.dateOfBirth);
  assert.equal(parseDateOfBirth('01.01.1900')?.getFullYear(), 1900);
  assert.equal(parseDateOfBirth(todayString)?.getDate(), today.getDate());
  assert.equal(parseDateOfBirth(`31.12.${today.getFullYear() + 1}`), null);
  assert.equal(calculateAge(todayString), 0);
});

test('requires a valid selection and rejects unknown option IDs', () => {
  assert.deepEqual(validateHealthRecordSelection(undefined, conditionOptions, []), {
    valid: false,
    message: 'Listeden bir seçenek belirleyin.',
  });
  assert.equal(validateHealthRecordSelection('unknown', conditionOptions, []).valid, false);
  assert.deepEqual(validateHealthRecordSelection('condition-asthma', conditionOptions, []), {
    valid: true,
    record: conditionOptions[0],
  });
});

test('prevents duplicates while allowing an entry to retain its current selection', () => {
  const existing = [conditionOptions[0]];

  assert.equal(
    validateHealthRecordSelection('condition-asthma', conditionOptions, existing).valid,
    false,
  );
  assert.deepEqual(
    validateHealthRecordSelection(
      'condition-asthma',
      conditionOptions,
      existing,
      'condition-asthma',
    ),
    { valid: true, record: conditionOptions[0] },
  );
  assert.equal(
    validateHealthRecordSelection(
      'condition-hypertension',
      conditionOptions,
      [...existing, conditionOptions[1]],
      'condition-asthma',
    ).valid,
    false,
  );
});

test('keeps the selected allergy category with the record', () => {
  const activeIngredient = validateHealthRecordSelection('allergy-penicillin', allergyOptions, []);
  const result = validateHealthRecordSelection('allergy-lactose', allergyOptions, []);

  assert.equal(activeIngredient.valid, true);
  if (activeIngredient.valid) {
    assert.equal(activeIngredient.record.category, 'Etken Madde');
  }
  assert.equal(result.valid, true);
  if (result.valid) {
    assert.equal(result.record.category, 'Yardımcı Madde');
  }
});
