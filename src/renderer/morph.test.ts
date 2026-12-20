import test from 'node:test';
import assert from 'node:assert/strict';
import { morphMs, pillToList, type Mode } from './morph.js';

test('morph times', () => {
  assert.equal(morphMs('collapsed', 'compose'), 250);
  assert.equal(morphMs('collapsed', 'chats'), 250);
  assert.equal(morphMs('finished', 'chats'), 250);
  assert.equal(morphMs('collapsed', 'chat'), 225);
  assert.equal(morphMs('finished', 'chat'), 225);
  assert.equal(morphMs('working', 'finished'), 225);
  assert.equal(morphMs('chat', 'chats'), 250);
  assert.equal(morphMs('compose', 'chats'), 250);
  assert.equal(morphMs('compose', 'collapsed'), 250);
  assert.equal(morphMs('finished', 'collapsed'), 250);
});
test('only the collapsed pill grows into the list', () => {
  const modes: Mode[] = ['collapsed', 'compose', 'working', 'finished', 'chat', 'chats'];
  for (const from of modes) for (const to of modes) assert.equal(pillToList(from, to), from === 'collapsed' && to === 'chats');
});
