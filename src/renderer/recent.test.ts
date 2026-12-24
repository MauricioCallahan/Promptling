import test from 'node:test';
import assert from 'node:assert/strict';
import { ago, recentChats } from './recent.js';

const time = (m: number, d: number, h = 12, min = 0) => new Date(2026, m, d, h, min).getTime();
const now = time(11, 20, 15); // Sunday
const ids = (list: { id: string }[]) => list.map((c) => c.id);
const chats = (...names: string[]) => names.map((id) => ({ id }));

test('recent chats leave out the current one, keep order and stop at 3', () => {
  assert.deepEqual(ids(recentChats(chats('a', 'b', 'c', 'd', 'e'), 'b')), ['a', 'c', 'd']);
  assert.deepEqual(ids(recentChats(chats('a', 'b', 'c'), 'x', 2)), ['a', 'b']);
});
test('an empty list, fewer than 3, or only the current chat', () => {
  assert.deepEqual(recentChats([], 'a'), []);
  assert.deepEqual(ids(recentChats(chats('a', 'b'), 'x')), ['a', 'b']);
  assert.deepEqual(recentChats(chats('a'), 'a'), []);
});
test('under a minute, or in the future, is now', () => {
  assert.equal(ago(now - 10_000, now), 'now');
  assert.equal(ago(now + 86_400_000, now), 'now');
});
test('minutes under an hour, hours the same day', () => {
  assert.equal(ago(time(11, 20, 14, 58), now), '2m');
  assert.equal(ago(time(11, 20, 14, 1), now), '59m');
  assert.equal(ago(time(11, 20, 14), now), '1h');
  assert.equal(ago(time(11, 20, 12), now), '3h');
});
test('across midnight: minutes within the hour, then Yesterday', () => {
  assert.equal(ago(time(11, 19, 23, 50), time(11, 20, 0, 10)), '20m');
  assert.equal(ago(time(11, 19, 23, 50), time(11, 20, 1)), 'Yesterday');
  assert.equal(ago(time(11, 19, 0, 0), now), 'Yesterday');
});
test('a weekday up to 6 days back, then a short date', () => {
  assert.equal(ago(time(11, 17), now, 'en-US'), 'Thu');
  assert.equal(ago(time(11, 14), now, 'en-US'), 'Mon');
  assert.equal(ago(time(11, 13), now, 'en-US'), 'Dec 13');
  assert.equal(ago(time(11, 18), new Date(2027, 0, 1, 12).getTime(), 'en-US'), 'Dec 18');
});
