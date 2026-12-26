import test from 'node:test';
import assert from 'node:assert/strict';
import { ALERT_ICON, PILL_TEXT, parseAlert, stripAction, type AlertKind, type AlertView } from './alertView.js';
import { ICONS } from './icons.js';

const good: AlertView = { kind: 'needs-you', source: 'outside', label: 'Claude in alpha needs you', n: 3 };
const KINDS: AlertKind[] = ['needs-you', 'ready', 'error'];

test('parseAlert keeps a good alert, and only its four fields', () => {
  assert.deepEqual(parseAlert(good), good);
  assert.deepEqual(parseAlert({ ...good, id: 'outside:secret' }), good);
  for (const kind of KINDS) for (const source of ['approval', 'reply', 'outside']) assert.equal(parseAlert({ ...good, kind, source })?.kind, kind);
});

test('parseAlert: nothing, or a wrong or missing field, is no alert', () => {
  for (const a of [null, undefined, 0, 'ready', true, [], {}]) assert.equal(parseAlert(a), null);
  for (const key of ['kind', 'source', 'label', 'n'] as const) {
    const missing: Record<string, unknown> = { ...good };
    delete missing[key];
    assert.equal(parseAlert(missing), null, key);
  }
  for (const bad of [{ kind: 'toString' }, { kind: 'READY' }, { source: 'pet' }, { label: 5 }, { n: '3' }, { n: NaN }]) {
    assert.equal(parseAlert({ ...good, ...bad }), null, JSON.stringify(bad));
  }
});

test('parseAlert cuts a very long label to 120', () => {
  assert.equal(parseAlert({ ...good, label: 'x'.repeat(100_000) })?.label.length, 120);
});

test('each kind has its pill text and an icon that exists', () => {
  assert.deepEqual(PILL_TEXT, { 'needs-you': 'Needs you', ready: 'Reply ready', error: 'Reply failed' });
  assert.deepEqual(ALERT_ICON, { 'needs-you': 'bell-ring', ready: 'bell-dot', error: 'triangle-alert' });
  for (const kind of KINDS) assert.ok(ICONS[ALERT_ICON[kind]]);
});

test('stripAction: none for an approval, Open for a ready reply, else Dismiss', () => {
  for (const kind of KINDS) {
    assert.equal(stripAction({ ...good, kind, source: 'approval' }), null);
    for (const source of ['reply', 'outside'] as const) assert.equal(stripAction({ ...good, kind, source }), kind === 'ready' ? 'Open' : 'Dismiss');
  }
});
