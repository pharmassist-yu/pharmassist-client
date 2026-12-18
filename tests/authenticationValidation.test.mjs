import test from 'node:test';
import assert from 'node:assert/strict';
import { validateLogin } from '../src/services/loginValidation.ts';
import {
  MAX_PASSWORD_LENGTH,
  MIN_PASSWORD_LENGTH,
  validateRegistration,
} from '../src/services/registrationValidation.ts';

test('login validation requires email and password', () => {
  assert.deepEqual(validateLogin({ email: '', password: '' }), {
    email: 'E-posta alanı zorunludur.',
    password: 'Şifre alanı zorunludur.',
  });
});

test('registration validation accepts the backend password length range', () => {
  const password = 'A'.repeat(MIN_PASSWORD_LENGTH);
  assert.deepEqual(
    validateRegistration({
      fullName: 'Test User',
      email: 'patient@example.com',
      password,
      passwordConfirmation: password,
    }),
    {},
  );
});

test('registration validation rejects passwords outside the backend length range', () => {
  const shortPassword = 'A'.repeat(MIN_PASSWORD_LENGTH - 1);
  const longPassword = 'A'.repeat(MAX_PASSWORD_LENGTH + 1);

  assert.equal(
    validateRegistration({
      fullName: 'Test User',
      email: 'patient@example.com',
      password: shortPassword,
      passwordConfirmation: shortPassword,
    }).password,
    `Şifre en az ${MIN_PASSWORD_LENGTH} karakter olmalıdır.`,
  );
  assert.equal(
    validateRegistration({
      fullName: 'Test User',
      email: 'patient@example.com',
      password: longPassword,
      passwordConfirmation: longPassword,
    }).password,
    `Şifre en fazla ${MAX_PASSWORD_LENGTH} karakter olmalıdır.`,
  );
});

test('registration validation requires matching passwords', () => {
  const password = 'A'.repeat(MIN_PASSWORD_LENGTH);
  assert.equal(
    validateRegistration({
      fullName: 'Test User',
      email: 'patient@example.com',
      password,
      passwordConfirmation: `${password}B`,
    }).passwordConfirmation,
    'Şifreler eşleşmiyor.',
  );
});
