import test from 'node:test';
import assert from 'node:assert/strict';
import { createAlerts, isSnoozed, LABEL, outsideLabel, pillAlert, shouldToast, SNOOZE_MS, toastText } from './alerts';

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
  assert.equal(a.current()?.label, 'two');
});
test('same id and kind returns false, keeps n and updates the label; a new kind returns true', () => {
  const { a } = make();
  assert.equal(a.raise('needs-you', 'outside', 'o1', 'one'), true);
  a.raise('needs-you', 'outside', 'o2', 'two');
  assert.equal(a.raise('needs-you', 'outside', 'o1', 'uno'), false);
  assert.equal(a.current()?.label, 'two'); // o1 kept its older n
  assert.equal(a.raise('error', 'outside', 'o1', 'err'), true);
  assert.equal(a.current()?.label, 'two'); // needs-you still beats error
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
test('pillAlert is hidden when off or snoozed', () => {
  assert.equal(pillAlert('a', 'off', false), undefined);
  assert.equal(pillAlert('a', 'all', true), undefined);
  assert.equal(pillAlert('a', 'needs-you', false), 'a');
  assert.equal(pillAlert(undefined, 'all', false), undefined);
});
test('shouldToast table', () => {
  const o = (level: 'all' | 'needs-you' | 'off', snoozed = false, hidden = true) => ({ level, snoozed, hidden });
  assert.equal(shouldToast('needs-you', o('needs-you', false, false)), false); // visible never
  assert.equal(shouldToast('needs-you', o('needs-you')), true);
  assert.equal(shouldToast('ready', o('needs-you')), false);
  assert.equal(shouldToast('error', o('needs-you')), false);
  assert.equal(shouldToast('ready', o('all')), true);
  assert.equal(shouldToast('error', o('all')), true);
  assert.equal(shouldToast('needs-you', o('off')), false);
  assert.equal(shouldToast('needs-you', o('all', true)), false);
});
test('labels and toast texts carry the folder and no path', () => {
  assert.match(outsideLabel('needs-you', 'proj'), /proj needs you/);
  assert.match(outsideLabel('error', 'proj'), /proj stopped/);
  const texts = [toastText('needs-you', 'outside', 'proj'), toastText('error', 'outside', 'proj'), toastText('needs-you', 'approval'), toastText('ready', 'reply'), toastText('error', 'reply')];
  for (const t of texts) assert.doesNotMatch(t.title + t.body + Object.values(LABEL).join(), /[\\/]/);
  assert.match(toastText('needs-you', 'outside', 'proj').body, /proj/);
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
