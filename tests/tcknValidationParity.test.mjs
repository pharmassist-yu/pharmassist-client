// SCRUM-150: the client checksum must agree with the backend validator (TcknValidator.java) on every input.
// The backend has the matching independent-reference test (TcknValidatorReferenceTest). Values are generated, so
// no identifier is committed except the one documented synthetic fixture. Failure messages are masked.
import assert from 'node:assert/strict';
import test from 'node:test';
import { validateTckn } from '../src/services/tcknRegistrationValidation.ts';

const mask = (value) => (value.length === 11 ? `${value.slice(0, 3)}******${value.slice(9)}` : `<${value.length} chars>`);

// Reference written differently from the app code: digit 10 from 7*odd-even, digit 11 from the digit sum.
function referenceIsValid(value) {
  if (!/^[1-9][0-9]{10}$/.test(value)) return false;
  const d = [...value].map(Number);
  const tenth = (((7 * (d[0] + d[2] + d[4] + d[6] + d[8]) - (d[1] + d[3] + d[5] + d[7])) % 10) + 10) % 10;
  const eleventh = d.slice(0, 10).reduce((a, b) => a + b, 0) % 10;
  return d[9] === tenth && d[10] === eleventh;
}

function lcg(seed) {
  let state = seed;
  return () => {
    state = (state * 1664525 + 1013904223) % 4294967296;
    return state;
  };
}

test('client and reference agree on 20000 random 11-digit strings, and the sample contains valid values', () => {
  const next = lcg(150);
  let accepted = 0;
  for (let i = 0; i < 20000; i += 1) {
    let value = '';
    for (let j = 0; j < 11; j += 1) value += String((next() >>> 16) % 10);
    const expected = referenceIsValid(value);
    assert.equal(validateTckn(value) === null, expected, mask(value));
    if (expected) accepted += 1;
  }
  assert.ok(accepted > 100, `only ${accepted} valid values in the sample`);
});

test('malformed shapes are rejected by the client the same way the server rejects them (X01-X08)', () => {
  const next = lcg(7);
  let valid = '';
  while (!referenceIsValid(valid)) {
    valid = String(1 + ((next() >>> 16) % 9));
    for (let j = 1; j < 11; j += 1) valid += String((next() >>> 16) % 10);
  }
  const cases = {
    X01: ['', 'required'],
    X02: [valid.slice(0, 10), 'format'],
    X03: [`${valid}1`, 'format'],
    X04: [`0${valid.slice(1)}`, 'format'],
    X05: ['abcdefghijk', 'format'],
    X06: [` ${valid.slice(0, 10)}`, 'format'],
    X07: [`${valid.slice(0, 5)}-${valid.slice(5, 10)}`, 'format'],
    X08: ['١٢٣٤٥٦٧٨٩٠١', 'format'],
  };
  for (const [id, [input, expected]] of Object.entries(cases)) {
    assert.equal(validateTckn(input), expected, id);
  }
  assert.equal(validateTckn(valid), null);
});

test('each check digit is enforced independently (C01-C03)', () => {
  const next = lcg(11);
  let valid = '';
  while (!referenceIsValid(valid)) {
    valid = String(1 + ((next() >>> 16) % 9));
    for (let j = 1; j < 11; j += 1) valid += String((next() >>> 16) % 10);
  }
  const wrongEleventh = `${valid.slice(0, 10)}${(Number(valid[10]) + 1) % 10}`;
  const tenth = (Number(valid[9]) + 1) % 10;
  const sum9 = [...valid.slice(0, 9)].reduce((a, b) => a + Number(b), 0);
  const wrongTenthConsistentEleventh = `${valid.slice(0, 9)}${tenth}${(sum9 + tenth) % 10}`;
  assert.equal(validateTckn(wrongEleventh), 'checksum', 'C02');
  assert.equal(validateTckn(wrongTenthConsistentEleventh), 'checksum', 'C03');
});
