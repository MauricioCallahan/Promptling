import test from 'node:test';
import assert from 'node:assert/strict';
import { playableRow, ROWS } from './petFormat';
import { setTimeout as sleep } from 'node:timers/promises';
import { FakeBridge } from './bridge';
import { createMood, nextState, STATE_ROW, type PetEvent, type PetState } from './petState';

// Every (state, event) pair: [from, event, to].
const table: [PetState, PetEvent, PetState][] = [
  ['idle', 'send', 'thinking'],
  ['idle', 'end', 'idle'],
  ['idle', 'error', 'error'],
  ['idle', 'stop', 'idle'],
  ['idle', 'settle', 'idle'],
  ['thinking', 'send', 'thinking'],
  ['thinking', 'end', 'replied'],
  ['thinking', 'error', 'error'],
  ['thinking', 'stop', 'idle'],
  ['thinking', 'settle', 'thinking'],
  ['replied', 'send', 'thinking'],
  ['replied', 'end', 'replied'],
  ['replied', 'error', 'error'],
  ['replied', 'stop', 'idle'],
  ['replied', 'settle', 'idle'],
  ['error', 'send', 'thinking'],
  ['error', 'end', 'error'],
  ['error', 'error', 'error'],
  ['error', 'stop', 'idle'],
  ['error', 'settle', 'idle'],
  ['idle', 'tool', 'idle'],
  ['idle', 'text', 'idle'],
  ['thinking', 'tool', 'working'],
  ['thinking', 'text', 'thinking'],
  ['working', 'send', 'thinking'],
  ['working', 'tool', 'working'],
  ['working', 'text', 'thinking'],
  ['working', 'end', 'replied'],
  ['working', 'error', 'error'],
  ['working', 'stop', 'idle'],
  ['working', 'settle', 'working'],
  ['replied', 'tool', 'replied'],
  ['replied', 'text', 'replied'],
  ['error', 'tool', 'error'],
  ['error', 'text', 'error'],
  ['thinking', 'ask', 'waiting'],
  ['working', 'ask', 'waiting'],
  ['waiting', 'ask', 'waiting'],
  ['waiting', 'answer', 'working'],
  ['waiting', 'text', 'waiting'],
  ['waiting', 'tool', 'waiting'], // a card is still open
  ['waiting', 'end', 'replied'],
  ['waiting', 'error', 'error'],
  ['waiting', 'stop', 'idle'],
  ['waiting', 'settle', 'waiting'],
  ['waiting', 'send', 'thinking'],
  ['thinking', 'answer', 'thinking'],
  ['working', 'answer', 'working'],
  ['idle', 'ask', 'idle'],
  ['idle', 'answer', 'idle'],
  ['replied', 'ask', 'replied'],
  ['error', 'answer', 'error'],
];
for (const [from, e, to] of table) test(`${from} + ${e} → ${to}`, () => assert.equal(nextState(from, e), to));

test('each state plays its Codex row', () => {
  assert.deepEqual(
    Object.fromEntries(Object.entries(STATE_ROW).map(([s, r]) => [s, ROWS[r].state])),
    { idle: 'idle', thinking: 'running', working: 'running-right', waiting: 'waiting', replied: 'waving', error: 'failed' },
  );
});

test('a pet with only an idle row plays idle for every state', () => {
  for (const row of Object.values(STATE_ROW)) assert.equal(playableRow(row, 1), 0);
});

test('a full sheet plays each state row, and the still look rows fall back to idle', () => {
  for (const row of Object.values(STATE_ROW)) assert.equal(playableRow(row, 11), row);
  assert.equal(playableRow(9, 11), 0);
});

// Plays one FakeBridge reply into a mood, with the same three endings as runReply in main.ts.
const bridge = new FakeBridge({ waitMs: () => 0, wordMs: 0 });
async function reply(mood: ReturnType<typeof createMood>, text: string, stop = false): Promise<void> {
  const ac = new AbortController();
  mood.event('send');
  try {
    for await (const ev of bridge.send('c', text, ac.signal)) {
      if (stop) ac.abort();
      if (typeof ev === 'object' && 'stage' in ev) continue; // like runReply: a stage only moves the pill
      // Like runReply: a tool start works, its done (the only tool) or the next text goes back to thinking.
      mood.event(typeof ev === 'string' || 'toolDone' in ev ? 'text' : 'tool');
    }
    mood.event('end');
  } catch {
    mood.event(ac.signal.aborted ? 'stop' : 'error');
  }
}
function recorder(visible = () => true) {
  const played: PetState[] = [];
  return { played, mood: createMood({ play: (s) => played.push(s), visible, settleMs: 20 }) };
}
const settled = () => sleep(80);

test('a normal reply: thinking, replied, then idle on its own', async () => {
  const { played, mood } = recorder();
  await reply(mood, 'hello there');
  assert.deepEqual(played, ['thinking', 'replied']);
  await settled();
  assert.deepEqual(played, ['thinking', 'replied', 'idle']);
});

test('an error: thinking, error, then idle on its own', async () => {
  const { played, mood } = recorder();
  await reply(mood, '/fail');
  await settled();
  assert.deepEqual(played, ['thinking', 'error', 'idle']);
});

test('Stop: thinking, then straight back to idle', async () => {
  const { played, mood } = recorder();
  await reply(mood, 'one two three', true);
  await settled();
  assert.deepEqual(played, ['thinking', 'idle']);
});

test('a reply that ends while the box is hidden waves when the box is shown, then settles', async () => {
  let visible = false;
  const { played, mood } = recorder(() => visible);
  await reply(mood, 'hello');
  await settled();
  assert.deepEqual(played, ['thinking', 'replied']); // no settle while hidden
  visible = true;
  mood.shown();
  assert.deepEqual(played, ['thinking', 'replied', 'replied']); // replayed from its first frame
  await settled();
  assert.deepEqual(played, ['thinking', 'replied', 'replied', 'idle']);
});

test('a reply with a tool: thinking, working, thinking, replied', async () => {
  const { played, mood } = recorder();
  await reply(mood, '/tool cats');
  assert.deepEqual(played, ['thinking', 'working', 'thinking', 'replied']);
});

test('stage -> row: Thinking and Writing 7, a tool 1, end 3, stop 0', () => {
  const rowAfter = (events: PetEvent[]) => STATE_ROW[events.reduce<PetState>(nextState, 'idle')];
  assert.equal(rowAfter(['send']), 7); // Thinking
  assert.equal(rowAfter(['send', 'tool', 'text']), 7); // Writing
  assert.equal(rowAfter(['send', 'tool']), 1);
  assert.equal(rowAfter(['send', 'end']), 3);
  assert.equal(rowAfter(['send', 'tool', 'stop']), 0);
});

test('a new message cancels a pending settle', async () => {
  const { played, mood } = recorder();
  await reply(mood, 'first');
  mood.event('send');
  await settled();
  assert.deepEqual(played, ['thinking', 'replied', 'thinking']);
});

test('a tool start plays the working row and the text after it the thinking row', () => {
  assert.equal(nextState('thinking', 'tool'), 'working');
  assert.equal(nextState('working', 'text'), 'thinking');
  assert.equal(STATE_ROW.working, 1);
  assert.equal(STATE_ROW.thinking, 7);
});
