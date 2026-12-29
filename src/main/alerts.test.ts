import test from 'node:test';
import assert from 'node:assert/strict';
import { ALERT_STATE, alertLabel, alertTarget, createAlerts, isSnoozed, replySeen, SNOOZE_MS, toastText, type AlertKind, type AlertTarget } from './alerts';
import type { AlertLevel } from './settings';

const make = () => {
  let t = 1000;
  const a = createAlerts({ now: () => t });
  return { a, set: (v: number) => (t = v) };
};

test('empty has no current alert', () => assert.equal(make().a.current(), undefined));
test('needs-you beats error beats ready', () => {
  const { a } = make();
  a.raise('ready', 'reply', 'reply', 'r');
  assert.equal(a.current()?.kind, 'ready');
  a.raise('error', 'outside', 'o1', 'e');
  assert.equal(a.current()?.kind, 'error');
  a.raise('needs-you', 'approval', 'approval:1', 'n');
  assert.equal(a.current()?.kind, 'needs-you');
});
test('ties go to the newest raise', () => {
  const { a } = make();
  a.raise('needs-you', 'outside', 'o1', 'one');
  a.raise('needs-you', 'outside', 'o2', 'two');
  assert.equal(a.current()?.where, 'two');
});
test('same id and kind returns false, keeps n and updates where; a new kind returns true', () => {
  const { a } = make();
  assert.equal(a.raise('needs-you', 'outside', 'o1', 'one'), true);
  a.raise('needs-you', 'outside', 'o2', 'two');
  assert.equal(a.raise('needs-you', 'outside', 'o1', 'uno'), false);
  assert.equal(a.current()?.where, 'two'); // o1 kept its older n
  assert.equal(a.raise('error', 'outside', 'o1', 'err'), true);
  assert.equal(a.current()?.where, 'two'); // needs-you still beats error
});
test('an alert raised for later waits for ripen, once', () => {
  const a = createAlerts({ now: () => 0 });
  a.raise('needs-you', 'outside', 'o1', 'proj', undefined, true);
  assert.equal(a.current()?.later, true);
  a.raise('needs-you', 'outside', 'o1', 'proj'); // a repeat changes nothing about it
  assert.equal(a.current()?.later, true);
  assert.equal(a.ripen('o1'), true);
  assert.equal(a.current()?.later, undefined);
  assert.equal(a.ripen('o1'), false);
  assert.equal(a.ripen('gone'), false);
});

test('a repeated raise keeps the toasted mark; a new kind drops it, so it can notify again', () => {
  const { a } = make();
  a.raise('needs-you', 'outside', 'o1', 'one');
  a.current()!.toasted = true;
  a.raise('needs-you', 'outside', 'o1', 'one', 9000);
  assert.equal(a.current()?.toasted, true);
  assert.equal(a.current()?.until, 9000);
  a.raise('error', 'outside', 'o1', 'one');
  assert.equal(a.current()?.toasted, undefined);
});
test('clear and clearSource', () => {
  const { a } = make();
  a.raise('ready', 'reply', 'reply', 'r');
  a.raise('needs-you', 'outside', 'o1', 'x');
  a.raise('error', 'outside', 'o2', 'y');
  assert.equal(a.clear('nope'), false);
  assert.equal(a.clearSource('outside'), true);
  assert.equal(a.clearSource('outside'), false);
  assert.equal(a.current()?.source, 'reply');
  assert.equal(a.clear('reply'), true);
  assert.equal(a.current(), undefined);
});
test('two sources at once: clearing one leaves the other', () => {
  const { a } = make();
  a.raise('needs-you', 'approval', 'approval:1', 'card');
  a.raise('needs-you', 'outside', 'outside:s', 'out');
  assert.equal(a.current()?.source, 'outside');
  a.clear('outside:s');
  assert.equal(a.current()?.source, 'approval');
});
test('an expired until is dropped', () => {
  const { a, set } = make();
  a.raise('needs-you', 'outside', 'o1', 'x', 2000);
  assert.ok(a.current());
  set(2000);
  assert.equal(a.current(), undefined);
  assert.equal(a.clear('o1'), false);
});
test('isSnoozed edge cases', () => {
  assert.equal(isSnoozed(undefined, 1000), false);
  assert.equal(isSnoozed(500, 1000), false);
  assert.equal(isSnoozed(1000, 1000), false);
  assert.equal(isSnoozed(1000 + SNOOZE_MS, 1000), true);
  assert.equal(isSnoozed(1000 + 3 * SNOOZE_MS, 1000), false);
});
// Every combination, written out: level, snoozed, box hidden, pet shows -> where needs-you, error and ready go.
const TARGETS: [AlertLevel, boolean, boolean, boolean, AlertTarget, AlertTarget, AlertTarget][] = [
  ['all', false, false, true, 'pet', 'pet', 'pet'],
  ['all', false, false, false, 'bell', 'bell', 'bell'],
  ['all', false, true, true, 'toast', 'toast', 'toast'],
  ['all', false, true, false, 'toast', 'toast', 'toast'],
  ['all', true, false, true, 'none', 'none', 'none'],
  ['all', true, false, false, 'none', 'none', 'none'],
  ['all', true, true, true, 'none', 'none', 'none'],
  ['all', true, true, false, 'none', 'none', 'none'],
  ['needs-you', false, false, true, 'pet', 'pet', 'pet'],
  ['needs-you', false, false, false, 'bell', 'bell', 'bell'],
  ['needs-you', false, true, true, 'toast', 'none', 'none'],
  ['needs-you', false, true, false, 'toast', 'none', 'none'],
  ['needs-you', true, false, true, 'none', 'none', 'none'],
  ['needs-you', true, false, false, 'none', 'none', 'none'],
  ['needs-you', true, true, true, 'none', 'none', 'none'],
  ['needs-you', true, true, false, 'none', 'none', 'none'],
  ['off', false, false, true, 'none', 'none', 'none'],
  ['off', false, false, false, 'none', 'none', 'none'],
  ['off', false, true, true, 'none', 'none', 'none'],
  ['off', false, true, false, 'none', 'none', 'none'],
  ['off', true, false, true, 'none', 'none', 'none'],
  ['off', true, false, false, 'none', 'none', 'none'],
  ['off', true, true, true, 'none', 'none', 'none'],
  ['off', true, true, false, 'none', 'none', 'none'],
];
test('alertTarget: every kind, pet, box, level and snooze', () => {
  const seen = new Set<string>();
  for (const [level, snoozed, boxHidden, petShows, ...want] of TARGETS) {
    (['needs-you', 'error', 'ready'] as AlertKind[]).forEach((kind, i) => {
      const o = { level, snoozed, boxHidden, petShows };
      const what = `${kind} ${JSON.stringify(o)}`;
      seen.add(what);
      assert.equal(alertTarget(kind, o), want[i], what);
    });
  }
  assert.equal(seen.size, 72);
});
test('each kind has its pet row', () => assert.deepEqual(ALERT_STATE, { 'needs-you': 'waiting', error: 'error', ready: 'replied' }));
test('labels name the AI and where it happened', () => {
  for (const where of ['alpha', 'Promptling']) {
    assert.equal(alertLabel('needs-you', where), `Claude in ${where} needs you`);
    assert.equal(alertLabel('ready', where), `Claude in ${where} has a reply ready`);
    assert.equal(alertLabel('error', where), `Claude in ${where} stopped`);
    for (const kind of ['needs-you', 'error', 'ready'] as const) assert.doesNotMatch(alertLabel(kind, where), /[\\/]/);
  }
});
test('toast texts carry the folder and no path', () => {
  const texts = [toastText('needs-you', 'outside', 'proj'), toastText('error', 'outside', 'proj'), toastText('needs-you', 'approval'), toastText('ready', 'reply'), toastText('error', 'reply')];
  for (const t of texts) assert.doesNotMatch(t.title + t.body, /[\\/]/);
  assert.match(toastText('needs-you', 'outside', 'proj').body, /proj/);
  assert.match(toastText('error', 'outside', 'proj').body, /proj/);
  assert.equal(toastText('needs-you', 'approval').title, 'Claude is waiting');
});

test('nextExpiry gives the earliest until still held, and nothing once it is dropped', () => {
  let t = 1000;
  const a = createAlerts({ now: () => t });
  assert.equal(a.nextExpiry(), undefined);
  a.raise('ready', 'reply', 'r', 'ready');
  assert.equal(a.nextExpiry(), undefined);
  a.raise('error', 'outside', 'o1', 'err', 5000);
  a.raise('needs-you', 'outside', 'o2', 'wait', 3000);
  assert.equal(a.nextExpiry(), 3000);
  t = 3000;
  assert.equal(a.current()?.id, 'o1');
  assert.equal(a.nextExpiry(), 5000);
  t = 5000;
  assert.equal(a.current()?.id, 'r');
  assert.equal(a.nextExpiry(), undefined);
});

test('replySeen: a hidden box or the pill never, an open chat only its own, anything else yes', () => {
  // visible, compact, mode, sameChat -> seen
  const table: [boolean, boolean, string, boolean, boolean][] = [
    [false, true, 'chat', true, false],
    [false, false, 'collapsed', true, false],
    [true, true, 'collapsed', true, false],
    [true, true, 'collapsed', false, false],
    [true, true, 'chat', true, true],
    [true, true, 'chat', false, false],
    [true, false, 'collapsed', true, true], // the full box has no modes: main's mode stays 'collapsed'
    [true, false, 'collapsed', false, false],
    [true, true, 'working', false, true],
    [true, true, 'finished', false, true],
    [true, true, 'chats', false, false], // the All chats list shows no reply
  ];
  for (const [visible, compact, mode, sameChat, want] of table) assert.equal(replySeen({ visible, compact, mode, sameChat }), want, `${visible} ${compact} ${mode} ${sameChat}`);
});
