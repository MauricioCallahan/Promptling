import { test } from 'node:test';
import assert from 'node:assert/strict';
import { HOOK_EVENTS } from './hookEvent';
import {
  NOTIFICATION_MATCHER,
  hasPromptlingHooks,
  isPromptlingHook,
  promptlingHook,
  withPromptlingHooks,
  withoutPromptlingHooks,
} from './claudeHooks';

const P = 41234;
const T = 'a'.repeat(64);
const mine = { type: 'command', command: 'echo hi' };

test('empty object gets one group per event, Notification with matcher', () => {
  const out = withPromptlingHooks({}, P, T) as any;
  assert.deepEqual(Object.keys(out.hooks), [...HOOK_EVENTS]);
  for (const ev of HOOK_EVENTS) assert.equal(out.hooks[ev].length, 1);
  assert.equal(out.hooks.Notification[0].matcher, NOTIFICATION_MATCHER);
  assert.equal('matcher' in out.hooks.Stop[0], false);
  assert.deepEqual(out.hooks.Stop[0].hooks[0], promptlingHook(P, T));
  assert.ok(hasPromptlingHooks(out, P, T));
});

test('other keys keep their order', () => {
  const src = { model: 'x', permissions: { allow: [] }, env: { A: '1' } };
  const out = withPromptlingHooks(src, P, T)!;
  assert.deepEqual(Object.keys(out), ['model', 'permissions', 'env', 'hooks']);
});

test('own hooks stay first and unchanged, ours appended', () => {
  const src = {
    hooks: {
      PreToolUse: [{ matcher: 'Bash', hooks: [mine] }],
      Notification: [{ matcher: 'idle_prompt', hooks: [mine] }],
      Custom: [{ hooks: [mine] }],
    },
  };
  const out = withPromptlingHooks(src, P, T) as any;
  assert.deepEqual(out.hooks.PreToolUse[0], src.hooks.PreToolUse[0]);
  assert.equal(out.hooks.PreToolUse.length, 2);
  assert.deepEqual(out.hooks.Notification[0], src.hooks.Notification[0]);
  assert.equal(out.hooks.Notification[1].matcher, NOTIFICATION_MATCHER);
  assert.deepEqual(out.hooks.Custom, src.hooks.Custom);
  assert.deepEqual(Object.keys(out.hooks).slice(0, 3), ['PreToolUse', 'Notification', 'Custom']);
});

test('old Promptling entry on another port is replaced', () => {
  const old = promptlingHook(40000, 'b'.repeat(64));
  const src = { hooks: { Stop: [{ hooks: [old] }, { hooks: [mine, old] }] } };
  const out = withPromptlingHooks(src, P, T) as any;
  assert.deepEqual(out.hooks.Stop[0], { hooks: [mine] });
  assert.equal(out.hooks.Stop.length, 2);
  assert.deepEqual(out.hooks.Stop[1].hooks[0], promptlingHook(P, T));
  assert.equal(JSON.stringify(out).includes('40000'), false);
  assert.ok(hasPromptlingHooks(out, P, T));
});

test('remove leaves own hooks alone', () => {
  const src = { hooks: { Stop: [{ hooks: [mine, promptlingHook(P, T)] }], Foo: [{ hooks: [promptlingHook(P, T)] }] } };
  const out = withoutPromptlingHooks(src) as any;
  assert.deepEqual(out.hooks, { Stop: [{ hooks: [mine] }] });
});

test('remove after add gives back the original', () => {
  const originals: unknown[] = [
    {},
    { model: 'x' },
    { hooks: { PreToolUse: [{ matcher: 'Bash', hooks: [mine] }], Stop: [{ hooks: [mine] }] } },
    { a: 1, hooks: { SessionStart: [{ hooks: [mine] }] }, b: 2 },
  ];
  for (const o of originals) {
    const added = withPromptlingHooks(o, P, T);
    assert.deepEqual(withoutPromptlingHooks(added), o);
  }
});

test('lookalikes are never touched', () => {
  const noToken = { type: 'http', url: 'http://127.0.0.1:1234/hook', headers: {} };
  const otherHost = { type: 'http', url: 'http://example.com/hook', headers: { 'X-Promptling-Token': 'x' } };
  assert.equal(isPromptlingHook(noToken), false);
  assert.equal(isPromptlingHook(otherHost), false);
  const src = { hooks: { Stop: [{ hooks: [noToken, otherHost] }] } };
  assert.deepEqual(withoutPromptlingHooks(src), src);
});

test('refused shapes', () => {
  for (const hooks of [[], 'x', null]) assert.equal(withPromptlingHooks({ hooks }, P, T), undefined);
  assert.equal(withPromptlingHooks({ hooks: { PreToolUse: {} } }, P, T), undefined);
  for (const root of [null, [], 'x', 3, undefined]) {
    assert.equal(withPromptlingHooks(root, P, T), undefined);
    assert.equal(withoutPromptlingHooks(root), undefined);
  }
  assert.equal(withoutPromptlingHooks({ hooks: [] }), undefined);
});

test('odd groups are left as they are', () => {
  const src = { hooks: { Stop: ['x', { hooks: 'y' }, { hooks: [mine] }] } };
  const out = withPromptlingHooks(src, P, T) as any;
  assert.deepEqual(out.hooks.Stop.slice(0, 3), src.hooks.Stop);
});

test('input is never mutated', () => {
  const src = { hooks: { Stop: [{ hooks: [mine, promptlingHook(1, T)] }] }, x: [1] };
  const copy = structuredClone(src);
  withPromptlingHooks(src, P, T);
  assert.deepEqual(src, copy);
  withoutPromptlingHooks(src);
  assert.deepEqual(src, copy);
});

test('hasPromptlingHooks', () => {
  const ok = withPromptlingHooks({}, P, T) as any;
  assert.ok(hasPromptlingHooks(ok, P, T));
  assert.equal(hasPromptlingHooks(ok, P + 1, T), false);
  assert.equal(hasPromptlingHooks(ok, P, 'c'.repeat(64)), false);
  assert.equal(hasPromptlingHooks({}, P, T), false);
  const missing = structuredClone(ok);
  delete missing.hooks.Stop;
  assert.equal(hasPromptlingHooks(missing, P, T), false);
  const dup = structuredClone(ok);
  dup.hooks.Stop.push(structuredClone(dup.hooks.Stop[0]));
  assert.equal(hasPromptlingHooks(dup, P, T), false);
  const extra = structuredClone(ok);
  extra.hooks.SessionStart = [structuredClone(ok.hooks.Stop[0])];
  assert.equal(hasPromptlingHooks(extra, P, T), false);
  const noMatcher = structuredClone(ok);
  delete noMatcher.hooks.Notification[0].matcher;
  assert.equal(hasPromptlingHooks(noMatcher, P, T), false);
});
