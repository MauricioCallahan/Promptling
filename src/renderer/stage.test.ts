import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { nextStage, stageWidth } from './stage.js';

test('send, then text, then end', () => {
  let s = nextStage(null, 'send');
  assert.equal(s, 'Thinking');
  s = nextStage(s, 'text');
  assert.equal(s, 'Writing');
  assert.equal(nextStage(s, 'text'), 'Writing');
  assert.equal(nextStage(s, 'end'), null);
});

test('stop and error clear the stage', () => {
  assert.equal(nextStage('Thinking', 'stop'), null);
  assert.equal(nextStage('Writing', 'stop'), null);
  assert.equal(nextStage('Thinking', 'error'), null);
  assert.equal(nextStage(null, 'stop'), null);
});

test('slow changes only Thinking', () => {
  assert.equal(nextStage('Thinking', 'slow'), 'Still thinking…');
  assert.equal(nextStage('Writing', 'slow'), 'Writing');
  assert.equal(nextStage(null, 'slow'), null);
  assert.equal(nextStage('Still thinking…', 'slow'), 'Still thinking…');
});

test('text after slow goes to Writing, and a new send starts over', () => {
  assert.equal(nextStage('Still thinking…', 'text'), 'Writing');
  assert.equal(nextStage('Writing', 'send'), 'Thinking');
});

test('stageWidth clamps between 160 and 260', () => {
  assert.equal(stageWidth(0), 160);
  assert.equal(stageWidth(100), 202);
  assert.equal(stageWidth(400), 260);
  assert.equal(stageWidth(NaN), 160);
  assert.equal(stageWidth(60.4), 162);
});

test('the renderer never sets a label through innerHTML', () => {
  const src = fs.readFileSync(path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../src/renderer/renderer.ts'), 'utf8');
  assert.ok(!/(label|measure)\.innerHTML/.test(src));
  assert.ok(/label\.textContent = /.test(src));
});
