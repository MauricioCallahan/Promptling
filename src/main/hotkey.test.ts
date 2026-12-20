import test from 'node:test';
import assert from 'node:assert/strict';
import { hotkeyAction } from './hotkey';

const base = { visible: true, focused: true, compact: true, mode: 'chat' };

test('hidden window: toggle shows it', () => {
  assert.equal(hotkeyAction({ ...base, visible: false, focused: false }), 'toggle');
  assert.equal(hotkeyAction({ ...base, visible: false, mode: 'finished' }), 'toggle');
});
test('visible but not focused: show, whatever the mode', () => {
  for (const mode of ['collapsed', 'finished', 'working', 'compose', 'chat'])
    assert.equal(hotkeyAction({ ...base, focused: false, mode }), 'show');
});
test('compact and collapsed: compose', () => {
  assert.equal(hotkeyAction({ ...base, mode: 'collapsed' }), 'compose');
});
test('compact and finished: reply', () => {
  assert.equal(hotkeyAction({ ...base, mode: 'finished' }), 'reply');
});
test('other modes hide, including compose (Reply) and working', () => {
  for (const mode of ['compose', 'working', 'chat']) assert.equal(hotkeyAction({ ...base, mode }), 'toggle');
});
test('not compact: collapsed and finished just toggle', () => {
  assert.equal(hotkeyAction({ ...base, compact: false, mode: 'collapsed' }), 'toggle');
  assert.equal(hotkeyAction({ ...base, compact: false, mode: 'finished' }), 'toggle');
});
