import test from 'node:test';
import assert from 'node:assert/strict';
import { groupChats, rowTime } from './groups.js';

const now = new Date(2026, 11, 20, 15, 0).getTime();
const at = (m: number, d: number, h = 12) => ({ updatedAt: new Date(2026, m, d, h).getTime() });

test('groups by local calendar day, keeping order', () => {
  const list = [{ id: 'a', ...at(11, 20, 14) }, { id: 'b', ...at(11, 20, 1) }, { id: 'c', ...at(11, 19, 23) }, { id: 'd', ...at(11, 18) }, { id: 'e', ...at(0, 1) }];
  const g = groupChats(list, now);
  assert.deepEqual(g.map((x) => [x.label, x.chats.map((c) => c.id)]), [['Today', ['a', 'b']], ['Yesterday', ['c']], ['Earlier', ['d', 'e']]]);
});
test('empty groups and an empty list are left out', () => {
  assert.deepEqual(groupChats([], now), []);
  assert.deepEqual(groupChats([{ id: 'a', ...at(0, 1) }], now).map((x) => x.label), ['Earlier']);
});
test('just after midnight, 23:59 the day before is Yesterday', () => {
  const g = groupChats([{ updatedAt: new Date(2026, 11, 19, 23, 59).getTime() }], new Date(2026, 11, 20, 0, 1).getTime());
  assert.equal(g[0].label, 'Yesterday');
});
test('a time in the future counts as Today', () => {
  assert.equal(groupChats([{ updatedAt: now + 3 * 86_400_000 }], now)[0].label, 'Today');
});
test('the row shows the time today, else a short date', () => {
  assert.match(rowTime(new Date(2026, 11, 20, 9, 5).getTime(), now, 'en-US'), /^9:05\s?AM$/);
  assert.equal(rowTime(new Date(2026, 11, 18, 9, 5).getTime(), now, 'en-US'), 'Dec 18');
});
