import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { checkHookRequest, parseHookBody, parseHookRequest, hookState, MAX_HOOK_BODY } from './hookEvent';

// NOTE: the fixtures are hand-written in the documented shapes; replace them
// with bodies recorded in M2.8-1.1. Read from the src path (not copied to dist).
const dir = join(__dirname, '..', '..', 'src', 'main', 'fixtures', 'hooks');
const fixture = (n: string): string => readFileSync(join(dir, n + '.json'), 'utf8');

const TOKEN = 'a'.repeat(64);
type H = Record<string, string | string[] | undefined>;
function req(over: { method?: string; url?: string; headers?: H } = {}, body = fixture('pre-tool-use')) {
  return {
    method: over.method ?? 'POST',
    url: over.url ?? '/hook',
    headers: {
      'x-promptling-token': TOKEN,
      'content-type': 'application/json',
      ...(over.headers ?? {}),
    } as H,
    body,
  };
}

test('a good PreToolUse keeps only event, session and cwd', () => {
  assert.deepEqual(parseHookRequest(req(), TOKEN), {
    event: 'PreToolUse',
    session: '5b1f6c2e-8a41-4d7e-9c35-0a1b2c3d4e5f',
    cwd: '/home/u/project',
  });
});

test('the prompt is never in the result', () => {
  const r = parseHookRequest(req({}, fixture('user-prompt-submit')), TOKEN);
  assert.equal(r?.event, 'UserPromptSubmit');
  assert.ok(!JSON.stringify(r).includes('SECRET'));
});

test('Notification keeps its type, StopFailure its error and drops the text', () => {
  assert.equal(parseHookBody(fixture('notification-permission'))?.notification, 'permission_prompt');
  const f = parseHookBody(fixture('stop-failure'));
  assert.equal(f?.error, 'authentication_failed');
  assert.ok(!JSON.stringify(f).includes('SECRET'));
});

test('a wrong, missing, array or unset token is refused', () => {
  for (const headers of [
    { 'x-promptling-token': 'b'.repeat(64) },
    { 'x-promptling-token': 'short' },
    { 'x-promptling-token': undefined },
    { 'x-promptling-token': [TOKEN, TOKEN] },
  ]) {
    assert.equal(checkHookRequest(req({ headers }), TOKEN), 403);
    assert.equal(parseHookRequest(req({ headers }), TOKEN), null);
  }
  assert.equal(checkHookRequest(req(), undefined), 403);
  assert.equal(parseHookRequest(req(), undefined), null);
});

test('an Origin header is refused, even "null"', () => {
  for (const origin of ['null', 'http://evil.example']) {
    assert.equal(checkHookRequest(req({ headers: { origin } }), TOKEN), 403);
    assert.equal(parseHookRequest(req({ headers: { origin } }), TOKEN), null);
  }
});

test('a self request is dropped, an empty self header is not', () => {
  const self = req({ headers: { 'x-promptling-self': '1' } });
  assert.equal(checkHookRequest(self, TOKEN), 'self');
  assert.equal(parseHookRequest(self, TOKEN), null);
  assert.equal(checkHookRequest(req({ headers: { 'x-promptling-self': '' } }), TOKEN), 'accept');
});

test('wrong method, path and content type', () => {
  assert.equal(checkHookRequest(req({ method: 'GET' }), TOKEN), 405);
  assert.equal(checkHookRequest(req({ url: '/hook?x=1' }), TOKEN), 404);
  assert.equal(checkHookRequest(req({ url: '/other' }), TOKEN), 404);
  assert.equal(checkHookRequest(req({ headers: { 'content-type': 'text/plain' } }), TOKEN), 415);
  assert.equal(checkHookRequest(req({ headers: { 'content-type': undefined } }), TOKEN), 415);
  assert.equal(
    checkHookRequest(req({ headers: { 'content-type': 'application/json; charset=utf-8' } }), TOKEN),
    'accept',
  );
});

test('a body over 64 KB is refused by header and by size', () => {
  assert.equal(checkHookRequest(req({ headers: { 'content-length': '102400' } }), TOKEN), 413);
  const big = JSON.stringify({ hook_event_name: 'Stop', session_id: 's1', pad: 'x'.repeat(100 * 1024) });
  assert.ok(big.length > MAX_HOOK_BODY);
  assert.equal(parseHookBody(big), null);
  assert.equal(parseHookRequest(req({}, big), TOKEN), null);
});

test('malformed bodies, unknown events and bad session ids give null', () => {
  for (const b of ['not json', '[]', 'null', '']) assert.equal(parseHookBody(b), null);
  assert.equal(parseHookBody(fixture('session-start')), null);
  const mk = (o: object) => JSON.stringify({ hook_event_name: 'Stop', session_id: 's1', ...o });
  assert.equal(parseHookBody(mk({ hook_event_name: 'Made_Up' })), null);
  for (const session_id of ['../x', '', 'a'.repeat(200), 5]) {
    assert.equal(parseHookBody(mk({ session_id })), null);
  }
  assert.deepEqual(parseHookBody(mk({})), { event: 'Stop', session: 's1' });
});

test('odd cwd, notification and error values are left out', () => {
  const mk = (o: object) => JSON.stringify({ hook_event_name: 'Stop', session_id: 's1', ...o });
  const r = parseHookBody(mk({ cwd: 'x'.repeat(1025), notification_type: 'Bad Value', error: 7 }));
  assert.deepEqual(r, { event: 'Stop', session: 's1' });
});

test('hookState maps every event to a pet state', () => {
  const s = (event: string, notification?: string) =>
    hookState({ event: event as never, ...(notification ? { notification } : {}) });
  assert.equal(s('UserPromptSubmit'), 'thinking');
  assert.equal(s('PreToolUse'), 'working');
  assert.equal(s('PermissionRequest'), 'waiting');
  assert.equal(s('PostToolUse'), 'thinking');
  assert.equal(s('PostToolUseFailure'), 'thinking');
  assert.equal(s('Stop'), 'replied');
  assert.equal(s('StopFailure'), 'error');
  assert.equal(s('Interrupt'), 'idle');
  assert.equal(s('SessionEnd'), 'ended');
  assert.equal(s('SomethingElse'), undefined);
});

test('hookState: only a permission_prompt Notification waits', () => {
  assert.equal(hookState({ event: 'Notification', notification: 'permission_prompt' }), 'waiting');
  assert.equal(hookState({ event: 'Notification', notification: 'idle_prompt' }), undefined);
  assert.equal(hookState({ event: 'Notification' }), undefined);
});

test('hookState on the parsed fixtures', () => {
  const st = (n: string) => hookState(parseHookBody(fixture(n))!);
  assert.equal(st('notification-permission'), 'waiting');
  assert.equal(st('stop-failure'), 'error');
  assert.equal(st('pre-tool-use'), 'working');
});

test('a PermissionRequest keeps only event, session and cwd, and waits', () => {
  const r = parseHookRequest(req({}, fixture('permission-request')), TOKEN);
  assert.deepEqual(r, {
    event: 'PermissionRequest',
    session: '5b1f6c2e-8a41-4d7e-9c35-0a1b2c3d4e5f',
    cwd: '/home/u/project',
  });
  assert.ok(!JSON.stringify(r).includes('SECRET'));
  assert.equal(hookState(r!), 'waiting');
});
