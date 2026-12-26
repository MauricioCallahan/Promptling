import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { createOutside, folderName, fromPromptling, OUTSIDE_EXPIRE_MS, pickShown, sessionLines } from './outside';

function make(extra: { maxSessions?: number } = {}) {
  let t = 0;
  const o = createOutside({ now: () => t, settleMs: 3000, expireMs: 10_000, ...extra });
  return { o, at: (n: number) => (t = n), tick: (n: number) => (t += n) };
}

test('empty is idle with nothing scheduled', () => {
  const { o } = make();
  assert.equal(o.current(), 'idle');
  assert.deepEqual(o.sessions(), []);
  assert.equal(o.nextAt(), undefined);
});

test('one session follows its events', () => {
  const { o } = make();
  for (const s of ['thinking', 'working', 'thinking', 'waiting', 'replied'] as const) {
    o.event('a', s, 'alpha');
    assert.equal(o.current(), s);
  }
});

test('replied and error settle to idle after settleMs', () => {
  for (const s of ['replied', 'error'] as const) {
    const { o, tick } = make();
    o.event('a', s);
    assert.equal(o.nextAt(), 3000);
    tick(2999);
    assert.equal(o.current(), s);
    tick(1);
    assert.equal(o.current(), 'idle');
    assert.equal(o.nextAt(), 10_000);
  }
});

test('two sessions: waiting wins, then working when it is answered', () => {
  const { o } = make();
  o.event('a', 'working', 'alpha');
  o.event('b', 'waiting', 'beta');
  assert.equal(o.current(), 'waiting');
  assert.deepEqual(o.sessions().map((s) => s.folder), ['beta', 'alpha']);
  o.event('b', 'replied');
  assert.equal(o.current(), 'working');
});

test('error beats working and thinking', () => {
  const { o } = make();
  o.event('a', 'working');
  o.event('b', 'thinking');
  o.event('c', 'error');
  assert.equal(o.current(), 'error');
});

test('a session that never sends Stop expires', () => {
  const { o, at } = make();
  o.event('a', 'working');
  assert.equal(o.nextAt(), 10_000);
  at(9999);
  assert.equal(o.current(), 'working');
  at(10_000);
  assert.equal(o.current(), 'idle');
  assert.deepEqual(o.sessions(), []);
  assert.equal(o.nextAt(), undefined);
  assert.equal(OUTSIDE_EXPIRE_MS, 600_000);
});

test('ended removes and clear empties', () => {
  const { o } = make();
  o.event('a', 'working');
  o.event('b', 'thinking');
  o.event('a', 'ended');
  assert.equal(o.current(), 'thinking');
  o.clear();
  assert.equal(o.current(), 'idle');
  o.event('zzz', 'ended'); // unknown session is harmless
});

test('isWaiting is true only for a known, unexpired session that is waiting', () => {
  const { o, at } = make();
  assert.equal(o.isWaiting('a'), false);
  o.event('a', 'waiting');
  o.event('b', 'working');
  assert.equal(o.isWaiting('a'), true);
  assert.equal(o.isWaiting('b'), false);
  assert.equal(o.isWaiting('zzz'), false);
  at(9999);
  assert.equal(o.isWaiting('a'), true);
  at(10_000);
  assert.equal(o.isWaiting('a'), false);
});

test('maxSessions drops the least recent', () => {
  const { o, tick } = make({ maxSessions: 2 });
  o.event('a', 'working', 'A');
  tick(1);
  o.event('b', 'working', 'B');
  tick(1);
  o.event('a', 'thinking'); // a is now the most recent
  tick(1);
  o.event('c', 'working', 'C');
  assert.deepEqual(o.sessions().map((s) => s.folder).sort(), ['A', 'C']);
});

test('an event without a folder keeps the old one', () => {
  const { o } = make();
  o.event('a', 'working', 'alpha');
  o.event('a', 'thinking');
  assert.equal(o.sessions()[0].folder, 'alpha');
  o.event('b', 'working');
  assert.ok(o.sessions().some((s) => s.folder === 'session'));
});

test('sessions() never contains a session id', () => {
  const { o } = make();
  o.event('SECRET-SESSION-ID', 'working', 'alpha');
  assert.ok(!JSON.stringify(o.sessions()).includes('SECRET'));
});

test('pickShown: the in-app state wins unless idle', () => {
  assert.equal(pickShown('thinking', 'waiting'), 'thinking');
  assert.equal(pickShown('idle', 'working'), 'working');
  const { o } = make();
  o.event('a', 'working');
  const seq = (['thinking', 'replied', 'idle'] as const).map((own) => pickShown(own, o.current()));
  assert.deepEqual(seq, ['thinking', 'replied', 'working']);
});

test('pickShown: a held alert wins over the in-app and the outside state', () => {
  assert.equal(pickShown('thinking', 'working', 'waiting'), 'waiting');
  assert.equal(pickShown('idle', 'idle', 'replied'), 'replied');
  assert.equal(pickShown('thinking', 'working', undefined), 'thinking');
});

test('a seen session counts as idle until its next event, and the list still says what it does', () => {
  const { o } = make();
  o.event('a', 'waiting', 'alpha');
  o.event('b', 'working', 'beta');
  o.seen('a');
  o.seen('zzz'); // unknown session is harmless
  assert.equal(o.current(), 'working');
  assert.equal(o.isWaiting('a'), true); // so the late Notification stays skipped
  assert.deepEqual(o.sessions()[0], { folder: 'alpha', state: 'waiting' });
  o.event('a', 'waiting');
  assert.equal(o.current(), 'waiting');
});

test('folderName of Windows and POSIX paths', () => {
  assert.equal(folderName('C:\\Users\\me\\alpha\\'), 'alpha');
  assert.equal(folderName('/home/u/beta'), 'beta');
  assert.equal(folderName('/home/u/beta/'), 'beta');
  assert.ok(folderName('C:\\').length > 0);
  assert.equal(folderName(undefined), 'session');
  assert.equal(folderName(''), 'session');
  assert.equal(folderName('/x/a\nb'), 'ab');
  const long = folderName('/x/' + 'a'.repeat(60));
  assert.equal(long.length, 40);
  assert.ok(long.endsWith('…'));
});

test('fromPromptling drops a saved chat session id', () => {
  assert.equal(fromPromptling({ session: 'a' }, ['x', undefined, 'a'], '/w', path.posix), true);
  assert.equal(fromPromptling({ session: 'b' }, ['x', undefined, 'a'], '/w', path.posix), false);
});
test('fromPromptling matches the workspace folder on Windows, ignoring case, and not a sibling', () => {
  const ws = 'C:\\Users\\Me\\AppData\\Roaming\\Promptling\\workspace';
  const f = (cwd?: string) => fromPromptling({ session: 'z', cwd }, [], ws, path.win32);
  assert.equal(f(ws.toLowerCase()), true);
  assert.equal(f(ws + '\\sub'), true);
  assert.equal(f(ws + '2'), false);
  assert.equal(f('C:\\Users\\Me\\project'), false);
  assert.equal(f('D:\\other'), false);
});
test('fromPromptling on POSIX paths, and a missing cwd', () => {
  const ws = '/home/u/.config/Promptling/workspace';
  assert.equal(fromPromptling({ session: 'z', cwd: ws + '/x' }, [], ws, path.posix), true);
  assert.equal(fromPromptling({ session: 'z', cwd: '/home/u/project' }, [], ws, path.posix), false);
  assert.equal(fromPromptling({ session: 'z', cwd: ws + '2' }, [], ws, path.posix), false);
  assert.equal(fromPromptling({ session: 'z' }, ['a'], ws, path.posix), false);
});

test('sessionLines: order kept, labels, empty', () => {
  assert.deepEqual(sessionLines([]), []);
  assert.deepEqual(
    sessionLines([
      { folder: 'beta', state: 'waiting' },
      { folder: 'alpha', state: 'working' },
    ]),
    ['beta: waiting for you', 'alpha: working'],
  );
});
test('sessionLines caps at 5 and counts the rest', () => {
  const list = Array.from({ length: 7 }, (_, i) => ({ folder: `f${i}`, state: 'idle' as const }));
  const lines = sessionLines(list);
  assert.equal(lines.length, 6);
  assert.equal(lines[5], '2 more');
  assert.equal(sessionLines(list.slice(0, 5)).length, 5);
});
test('sessionLines keeps &, shows no path or session id, strips control characters', () => {
  assert.equal(sessionLines([{ folder: 'R&D', state: 'replied' }])[0], 'R&D: done');
  const { o } = make();
  const id = '11111111-2222-3333-4444-555555555555';
  o.event(id, 'working', folderName('/home/u/secret-project/alpha'));
  o.event('b', 'thinking', folderName('/x/a\nb'));
  const text = sessionLines(o.sessions()).join('\n');
  assert.ok(text.includes('alpha: working'));
  assert.ok(text.includes('ab: thinking'));
  assert.ok(!text.includes('/home') && !text.includes(id) && !/[\u0000-\u001f]/.test(text.replace(/\n/g, '')));
});
