import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { nextStage, stageWidth, createToolCount } from './stage.js';

test('send, then text, then end', () => {
  let s = nextStage(null, 'send');
  assert.equal(s, 'Reading your prompt');
  s = nextStage(s, 'started');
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
  assert.equal(nextStage('Reading your prompt', 'slow'), 'Reading your prompt');
  assert.equal(nextStage('Still thinking…', 'slow'), 'Still thinking…');
});

test('text after slow goes to Writing, and a new send starts over', () => {
  assert.equal(nextStage('Still thinking…', 'text'), 'Writing');
  assert.equal(nextStage('Writing', 'send'), 'Reading your prompt');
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

test('the full order: Reading, Thinking, a tool, Thinking, Writing, end', () => {
  const seen: (string | null)[] = [];
  let s: string | null = null;
  for (const e of ['send', 'started', 'thinking', { tool: 'Searching the web' }, 'toolDone', 'text', 'end'] as const) {
    s = nextStage(s, e);
    if (seen[seen.length - 1] !== s) seen.push(s);
  }
  assert.deepEqual(seen, ['Reading your prompt', 'Thinking', 'Searching the web', 'Thinking', 'Writing', null]);
});

test('started only moves Reading on; thinking and toolDone do nothing after the end', () => {
  assert.equal(nextStage('Writing', 'started'), 'Writing');
  assert.equal(nextStage('Searching the web', 'started'), 'Searching the web');
  assert.equal(nextStage('Writing', 'thinking'), 'Thinking');
  assert.equal(nextStage(null, 'thinking'), null);
  assert.equal(nextStage(null, 'toolDone'), null);
});

test('two tools at once: Thinking only after both are done', () => {
  const tools = createToolCount();
  let s: string | null = nextStage(nextStage(null, 'send'), 'started');
  assert.ok(tools.start('a'));
  s = nextStage(s, { tool: 'Searching the web' });
  assert.ok(tools.start('b'));
  s = nextStage(s, { tool: 'Reading example.com' });
  assert.ok(!tools.start('b')); // the same id again is an update
  if (tools.done('a')) s = nextStage(s, 'toolDone');
  assert.equal(s, 'Reading example.com');
  if (tools.done('b')) s = nextStage(s, 'toolDone');
  assert.equal(s, 'Thinking');
  assert.ok(!tools.done('zzz')); // unknown id
  tools.start('c');
  tools.clear();
  assert.ok(!tools.has('c'));
});

test('a label holding <script> stays text', () => {
  const s = nextStage('Thinking', { tool: 'Using <script>alert(1)</script>' });
  assert.equal(s, 'Using <script>alert(1)</script>');
  assert.equal(nextStage('Thinking', { tool: '  ' }), 'Thinking');
});
