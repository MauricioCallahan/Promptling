import test from 'node:test';
import assert from 'node:assert/strict';
import { doneStatus, doneTime } from './card.js';

test('each ending has its text and tone', () => {
  assert.deepEqual(doneStatus('end'), { text: 'Finished', tone: 'ok' });
  assert.deepEqual(doneStatus('stop'), { text: 'Stopped', tone: 'muted' });
  assert.deepEqual(doneStatus('error'), { text: "Couldn't reply", tone: 'error' });
});

test('time is short, with hours and minutes only', () => {
  const at = new Date(2026, 11, 20, 14, 41, 59).getTime();
  assert.match(doneTime(at, 'en-US'), /^2:41\s?PM$/);
  assert.match(doneTime(new Date(2026, 11, 20, 9, 5).getTime(), 'en-GB'), /^0?9:05$/);
});

test('midnight and an invalid time do not throw', () => {
  assert.match(doneTime(new Date(2026, 0, 1, 0, 0).getTime(), 'en-US'), /^12:00\s?AM$/);
  assert.equal(doneTime(NaN, 'en-US'), 'Invalid Date');
});
