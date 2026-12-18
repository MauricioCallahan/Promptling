import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { MODES } from './modes';

test("the renderer's type Mode lists the same modes in the same order", () => {
  const source = readFileSync(path.resolve(__dirname, '../../src/renderer/renderer.ts'), 'utf8');
  const line = source.split('\n').find((l) => l.startsWith('type Mode ='));
  assert.ok(line, 'type Mode line not found in renderer.ts');
  const names = [...line.matchAll(/'([^']+)'/g)].map((m) => m[1]);
  assert.deepEqual(names, [...MODES]);
});
test('working is a mode', () => {
  assert.ok((MODES as readonly string[]).includes('working'));
});
