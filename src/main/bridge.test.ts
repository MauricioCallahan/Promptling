import test from 'node:test';
import assert from 'node:assert/strict';
import { FakeBridge } from './bridge';

const fast = () => new FakeBridge({ waitMs: () => 0, wordMs: 0 });

// Collects what a reply says and does; stage events are skipped (they have their own test).
async function collect<T>(it: AsyncIterable<T>): Promise<T[]> {
  const out: T[] = [];
  for await (const c of it) {
    if (typeof c === 'object' && c !== null && 'stage' in c) continue;
    out.push(c);
  }
  return out;
}

test('FakeBridge streams the echo word by word', async () => {
  const chunks = await collect(fast().send('c', 'hello there friend', new AbortController().signal));
  assert.equal(chunks.length, 3);
  assert.equal(chunks.join(''), 'hello there friend');
});
test('FakeBridge yields { stage: started } first', async () => {
  const it = fast().send('c', 'hello there', new AbortController().signal)[Symbol.asyncIterator]();
  assert.deepEqual((await it.next()).value, { stage: 'started' });
  assert.equal((await it.next()).value, 'hello ');
  await it.return?.(undefined);
});
test('FakeBridge throws for /fail', async () => {
  await assert.rejects(collect(fast().send('c', '/fail now', new AbortController().signal)), /Fake bridge failure/);
});
test('FakeBridge streams a long reply for /long', async () => {
  const chunks = await collect(fast().send('c', '/long', new AbortController().signal));
  assert.equal(chunks.length, 150);
  assert.ok(chunks.join('').includes('\n'));
});
test('FakeBridge replies with Markdown for /md', async () => {
  const text = (await collect(fast().send('c', '/md', new AbortController().signal))).join('');
  assert.match(text, /^# Heading\n/);
  assert.match(text, /<script>/);
});
test('FakeBridge stops when aborted mid-stream', async () => {
  const ac = new AbortController();
  const bridge = new FakeBridge({ waitMs: () => 0, wordMs: 1000 });
  const seen: unknown[] = [];
  await assert.rejects(async () => {
    for await (const c of bridge.send('c', 'one two three', ac.signal)) {
      if (typeof c === 'object' && 'stage' in c) continue;
      seen.push(c);
      ac.abort();
    }
  }, { name: 'AbortError' });
  assert.deepEqual(seen, ['one ']);
});
test('FakeBridge rejects right away when already aborted', async () => {
  const ac = new AbortController();
  ac.abort();
  await assert.rejects(collect(fast().send('c', 'hi', ac.signal)), { name: 'AbortError' });
});
test('FakeBridge runs a pretend web search for /tool, then echoes', async () => {
  const out = await collect(fast().send('c', '/tool cats', new AbortController().signal));
  assert.deepEqual(out.slice(0, 3), [
    { tool: { id: 'fake-tool', name: 'WebSearch', input: {} } },
    { tool: { id: 'fake-tool', name: 'WebSearch', input: { query: 'cats' } } },
    { toolDone: { id: 'fake-tool', isError: false } },
  ]);
  assert.equal(out.slice(3).join(''), '/tool cats');
});
