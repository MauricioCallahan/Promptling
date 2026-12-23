import test from 'node:test';
import assert from 'node:assert/strict';
import { STARTERS } from './suggestions.js';

test('there are 3 starters, all different', () => {
  assert.equal(STARTERS.length, 3);
  assert.equal(new Set(STARTERS).size, 3);
});

test('each starter is short plain text', () => {
  for (const s of STARTERS) {
    assert.ok(s.trim().length > 0 && s.length < 40, s);
    assert.ok(!s.includes('<'), s);
  }
});
