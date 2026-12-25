import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { nextStage, stageWidth, createToolCount, createStageClock } from './stage.js';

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

// A fake clock: time moves only when the test says so, and timers fire in order.
function fakeClock(minMs = 600) {
  let t = 1000;
  const timers: { at: number; fn: () => void; id: number }[] = [];
  let next = 1;
  const shown: (string | null)[] = [];
  const clock = createStageClock({
    minMs,
    show: (l) => shown.push(l),
    now: () => t,
    setTimer: (fn, ms) => {
      timers.push({ at: t + ms, fn, id: next });
      return next++;
    },
    clearTimer: (id) => {
      const i = timers.findIndex((x) => x.id === id);
      if (i >= 0) timers.splice(i, 1);
    },
  });
  const advance = (ms: number) => {
    const to = t + ms;
    for (;;) {
      timers.sort((a, b) => a.at - b.at);
      if (!timers.length || timers[0].at > to) break;
      const x = timers.shift()!;
      t = x.at;
      x.fn();
    }
    t = to;
  };
  return { clock, shown, advance, timers };
}

test('clock: three stages within 100ms show only the first and the last', () => {
  const { clock, shown, advance } = fakeClock();
  clock.push('Reading your prompt');
  advance(50);
  clock.push('Thinking');
  advance(50);
  clock.push('Writing');
  assert.deepEqual(shown, ['Reading your prompt']);
  advance(499);
  assert.deepEqual(shown, ['Reading your prompt']);
  advance(1);
  assert.deepEqual(shown, ['Reading your prompt', 'Writing']);
});

test('clock: an end right after send still shows Reading for 600ms', () => {
  const { clock, shown, advance } = fakeClock();
  clock.push('Reading your prompt');
  advance(10);
  clock.push(null);
  advance(589);
  assert.deepEqual(shown, ['Reading your prompt']);
  advance(1);
  assert.deepEqual(shown, ['Reading your prompt', null]);
});

test('clock: a stage that has had its time is replaced at once', () => {
  const { clock, shown, advance } = fakeClock();
  clock.push('Reading your prompt');
  advance(700);
  clock.push('Thinking');
  assert.deepEqual(shown, ['Reading your prompt', 'Thinking']);
  clock.push('Thinking'); // the same label again changes nothing
  assert.equal(shown.length, 2);
});

test('clock: stop shows nothing more at once, and no timer fires later', () => {
  const { clock, shown, advance, timers } = fakeClock();
  clock.push('Reading your prompt');
  advance(10);
  clock.push('Thinking');
  clock.push(null); // stop
  clock.flush();
  assert.deepEqual(shown, ['Reading your prompt', null]);
  assert.equal(timers.length, 0);
  advance(5000);
  assert.deepEqual(shown, ['Reading your prompt', null]);
});

test('clock: a queued stage is dropped when the reply goes back to the shown one, and the next send shows at once', () => {
  const { clock, shown, advance } = fakeClock();
  clock.push('Reading your prompt');
  advance(100);
  clock.push(null);
  advance(600);
  assert.deepEqual(shown, ['Reading your prompt', null]);
  clock.push('Reading your prompt'); // a new send after the pill left: no wait
  assert.deepEqual(shown, ['Reading your prompt', null, 'Reading your prompt']);
});
