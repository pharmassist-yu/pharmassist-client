import assert from 'node:assert/strict';
import test from 'node:test';
import { adjustReminderTime } from '../src/services/reminderPreview.ts';

test('adjusts hours and wraps across midnight', () => {
  assert.equal(adjustReminderTime('09:25', 'hour', 1), '10:25');
  assert.equal(adjustReminderTime('00:25', 'hour', -1), '23:25');
  assert.equal(adjustReminderTime('23:25', 'hour', 1), '00:25');
});

test('adjusts minutes in five-minute steps and carries across hours', () => {
  assert.equal(adjustReminderTime('09:00', 'minute', 1), '09:05');
  assert.equal(adjustReminderTime('09:00', 'minute', -1), '08:55');
  assert.equal(adjustReminderTime('23:55', 'minute', 1), '00:00');
  assert.equal(adjustReminderTime('00:00', 'minute', -1), '23:55');
});
