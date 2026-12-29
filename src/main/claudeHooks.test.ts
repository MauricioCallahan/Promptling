import { mock, test } from 'node:test';
import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { HOOK_EVENTS } from './hookEvent';
import { hookSettings } from './settings';
import {
  NOTIFICATION_MATCHER,
  claudeConfigDir,
  consentText,
  newHookToken,
  installHooks,
  readClaudeSettings,
  removeHooks,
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

test('an install from before PermissionRequest is seen as incomplete and repaired', () => {
  const old = withPromptlingHooks({}, P, T) as any;
  delete old.hooks.PermissionRequest;
  assert.equal(hasPromptlingHooks(old, P, T), false);
  const fixed = withPromptlingHooks(old, P, T) as any;
  for (const ev of HOOK_EVENTS) assert.equal(fixed.hooks[ev].length, 1, ev);
  assert.deepEqual(fixed.hooks.PermissionRequest, [{ hooks: [promptlingHook(P, T)] }]);
  assert.ok(hasPromptlingHooks(fixed, P, T));
});

// ---- file tests (temp folders only) ----
// The plain node:fs module (the `* as fs` import is a read-only copy of it): mocks go here, and claudeHooks sees them.
// eslint-disable-next-line @typescript-eslint/no-require-imports
const nodeFs = require('node:fs') as typeof fs;
function tmp(): string {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'promptling-hooks-'));
}
const rm = (d: string) => fs.rmSync(d, { recursive: true, force: true });
const noTmp = (d: string) => assert.deepEqual(fs.readdirSync(d).filter((f) => f.endsWith('.tmp')), []);
const orig2 = JSON.stringify({ model: 'x', env: { SECRET: 's3' }, hooks: { PreToolUse: [{ hooks: [mine] }] } }, null, 2) + '\n';

test('claudeConfigDir: env, empty env and unset', () => {
  assert.equal(claudeConfigDir({ CLAUDE_CONFIG_DIR: '/a/b' }, '/home/u'), '/a/b');
  assert.equal(claudeConfigDir({ CLAUDE_CONFIG_DIR: '' }, '/home/u'), path.join('/home/u', '.claude'));
  assert.equal(claudeConfigDir({}, '/home/u'), path.join('/home/u', '.claude'));
});

test('missing folder: install creates it with only our hooks, no backup; remove does nothing', () => {
  const d = tmp();
  try {
    const dir = path.join(d, 'nope', '.claude');
    assert.deepEqual(removeHooks(dir), { ok: true, changed: false });
    assert.equal(fs.existsSync(dir), false);
    assert.deepEqual(installHooks(dir, P, T), { ok: true, changed: true });
    const r = readClaudeSettings(dir);
    assert.equal(r.kind, 'ok');
    if (r.kind === 'ok') assert.equal(hasPromptlingHooks(r.json, P, T), true);
    assert.deepEqual(fs.readdirSync(dir), ['settings.json']);
    noTmp(dir);
  } finally {
    rm(d);
  }
});

test('broken files are never changed', () => {
  for (const text of ['{ "a": ', '', '[]', 'null', '"x"']) {
    const d = tmp();
    try {
      fs.writeFileSync(path.join(d, 'settings.json'), text);
      const before = fs.readFileSync(path.join(d, 'settings.json'));
      for (const res of [installHooks(d, P, T), removeHooks(d)]) {
        assert.equal(res.ok, false);
        if (!res.ok) assert.equal(res.reason, 'unreadable');
      }
      assert.ok(fs.readFileSync(path.join(d, 'settings.json')).equals(before));
      assert.deepEqual(fs.readdirSync(d), ['settings.json']);
    } finally {
      rm(d);
    }
  }
});

test('unsupported hooks shape is left unchanged', () => {
  const d = tmp();
  try {
    fs.writeFileSync(path.join(d, 'settings.json'), '{"hooks": []}');
    const before = fs.readFileSync(path.join(d, 'settings.json'));
    assert.deepEqual(installHooks(d, P, T), { ok: false, reason: 'unsupported' });
    assert.ok(fs.readFileSync(path.join(d, 'settings.json')).equals(before));
    assert.deepEqual(fs.readdirSync(d), ['settings.json']);
  } finally {
    rm(d);
  }
});

test('backup is made once; already-right file is not rewritten; add then remove restores bytes', () => {
  const d = tmp();
  try {
    const f = path.join(d, 'settings.json');
    fs.writeFileSync(f, orig2);
    assert.deepEqual(installHooks(d, P, T), { ok: true, changed: true });
    assert.equal(fs.readFileSync(f + '.promptling-backup', 'utf8'), orig2);
    const after = fs.readFileSync(f);
    const mt = fs.statSync(f).mtimeMs;
    assert.deepEqual(installHooks(d, P, T), { ok: true, changed: false });
    assert.ok(fs.readFileSync(f).equals(after));
    assert.equal(fs.statSync(f).mtimeMs, mt);
    assert.deepEqual(installHooks(d, P + 1, T), { ok: true, changed: true });
    assert.equal(fs.readFileSync(f + '.promptling-backup', 'utf8'), orig2);
    assert.deepEqual(removeHooks(d), { ok: true, changed: true });
    assert.equal(fs.readFileSync(f, 'utf8'), orig2);
    assert.deepEqual(removeHooks(d), { ok: true, changed: false });
    noTmp(d);
  } finally {
    rm(d);
  }
});

test('BOM and CRLF are kept; no trailing newline is kept', () => {
  const d = tmp();
  try {
    const f = path.join(d, 'settings.json');
    const crlf = '\uFEFF' + JSON.stringify({ a: 1, b: { c: 2 } }, null, 2).replace(/\n/g, '\r\n') + '\r\n';
    fs.writeFileSync(f, crlf);
    installHooks(d, P, T);
    const mid = fs.readFileSync(f, 'utf8');
    assert.ok(mid.startsWith('\uFEFF') && mid.includes('\r\n') && !/[^\r]\n/.test(mid));
    removeHooks(d);
    assert.equal(fs.readFileSync(f, 'utf8'), crlf);
    const bare = '{"a":1}';
    fs.rmSync(f + '.promptling-backup');
    fs.writeFileSync(f, bare);
    installHooks(d, P, T);
    assert.ok(!fs.readFileSync(f, 'utf8').endsWith('\n'));
  } finally {
    rm(d);
  }
});

test('a symlinked settings.json stays a symlink and its target is written', (t) => {
  const d = tmp();
  try {
    const target = path.join(d, 'real.json');
    const dir = path.join(d, 'cfg');
    fs.mkdirSync(dir);
    fs.writeFileSync(target, orig2);
    try {
      fs.symlinkSync(target, path.join(dir, 'settings.json'));
    } catch {
      t.skip('cannot create symlinks');
      return;
    }
    assert.equal(installHooks(dir, P, T).ok, true);
    assert.ok(fs.lstatSync(path.join(dir, 'settings.json')).isSymbolicLink());
    assert.ok(fs.readFileSync(target, 'utf8').includes('X-Promptling-Token'));
    noTmp(d);
  } finally {
    rm(d);
  }
});

test('a dangling settings.json symlink is left alone', (t) => {
  const d = tmp();
  try {
    const link = path.join(d, 'settings.json');
    try {
      fs.symlinkSync(path.join(d, 'gone', 'real.json'), link);
    } catch {
      t.skip('cannot create symlinks');
      return;
    }
    assert.deepEqual(installHooks(d, P, T), { ok: false, reason: 'unreadable', code: 'dangling-link' });
    assert.deepEqual(removeHooks(d), { ok: false, reason: 'unreadable', code: 'dangling-link' });
    assert.ok(fs.lstatSync(link).isSymbolicLink());
    assert.ok(!fs.existsSync(path.join(d, 'gone')));
    noTmp(d);
  } finally {
    rm(d);
  }
});

test('4-space and tab indentation is kept, so on then off gives back the bytes', () => {
  for (const ind of ['    ', '\t']) {
    const d = tmp();
    try {
      const f = path.join(d, 'settings.json');
      const src = JSON.stringify({ model: 'x', hooks: { Stop: [{ hooks: [mine] }] } }, null, ind) + '\n';
      fs.writeFileSync(f, src);
      assert.equal(installHooks(d, P, T).ok, true);
      assert.ok(fs.readFileSync(f, 'utf8').includes('\n' + ind + '"model"'));
      assert.equal(removeHooks(d).ok, true);
      assert.equal(fs.readFileSync(f, 'utf8'), src);
    } finally {
      rm(d);
    }
  }
});

test('a file changed between our read and our write is merged again, keeping the new key', () => {
  const d = tmp();
  try {
    const f = path.join(d, 'settings.json');
    fs.writeFileSync(f, orig2);
    const real = fs.readFileSync;
    let reads = 0;
    // The second read (the re-read just before writing) sees what Claude Code wrote in between.
    const m = mock.method(nodeFs, 'readFileSync', (file: fs.PathOrFileDescriptor, opts?: any) => {
      if (file === fs.realpathSync(f) && ++reads === 2) fs.writeFileSync(f, JSON.stringify({ ...JSON.parse(orig2), theme: 'dark' }, null, 2) + '\n');
      return real(file, opts);
    });
    try {
      assert.deepEqual(installHooks(d, P, T), { ok: true, changed: true });
    } finally {
      m.mock.restore();
    }
    const out = JSON.parse(fs.readFileSync(f, 'utf8'));
    assert.equal(out.theme, 'dark');
    assert.ok(hasPromptlingHooks(out, P, T));
    noTmp(d);
  } finally {
    rm(d);
  }
});

test('a failed swap leaves the original bytes and no temp file; a briefly locked file is retried', () => {
  const d = tmp();
  try {
    const f = path.join(d, 'settings.json');
    fs.writeFileSync(f, orig2);
    const always = mock.method(nodeFs, 'renameSync', () => {
      throw Object.assign(new Error('locked'), { code: 'EPERM' });
    });
    try {
      assert.deepEqual(installHooks(d, P, T), { ok: false, reason: 'write-failed', code: 'EPERM' });
      assert.equal(always.mock.callCount(), 4); // first try + 3 retries
    } finally {
      always.mock.restore();
    }
    assert.equal(fs.readFileSync(f, 'utf8'), orig2);
    noTmp(d);
    const real = fs.renameSync;
    let n = 0;
    const once = mock.method(nodeFs, 'renameSync', (a: fs.PathLike, b: fs.PathLike) => {
      if (++n === 1) throw Object.assign(new Error('busy'), { code: 'EBUSY' });
      return real(a, b);
    });
    try {
      assert.deepEqual(installHooks(d, P, T), { ok: true, changed: true });
    } finally {
      once.mock.restore();
    }
    assert.ok(hasPromptlingHooks(JSON.parse(fs.readFileSync(f, 'utf8')), P, T));
    noTmp(d);
  } finally {
    rm(d);
  }
});

test('a backup error other than EEXIST stops the write', () => {
  const d = tmp();
  try {
    const f = path.join(d, 'settings.json');
    fs.writeFileSync(f, orig2);
    const m = mock.method(nodeFs, 'copyFileSync', () => {
      throw Object.assign(new Error('nope'), { code: 'ENOSPC' });
    });
    try {
      assert.deepEqual(installHooks(d, P, T), { ok: false, reason: 'write-failed', code: 'ENOSPC' });
    } finally {
      m.mock.restore();
    }
    assert.equal(fs.readFileSync(f, 'utf8'), orig2);
    noTmp(d);
  } finally {
    rm(d);
  }
});

test('a settings.json Claude Code creates while we create ours is kept and merged', () => {
  const d = tmp();
  try {
    const f = path.join(d, 'settings.json');
    const theirs = JSON.stringify({ model: 'theirs' }, null, 2) + '\n';
    const real = fs.linkSync;
    let n = 0;
    const m = mock.method(nodeFs, 'linkSync', (a: fs.PathLike, b: fs.PathLike) => {
      if (++n === 1) fs.writeFileSync(f, theirs); // appears just before our create
      return real(a, b);
    });
    try {
      assert.deepEqual(installHooks(d, P, T), { ok: true, changed: true });
    } finally {
      m.mock.restore();
    }
    const out = JSON.parse(fs.readFileSync(f, 'utf8'));
    assert.equal(out.model, 'theirs');
    assert.ok(hasPromptlingHooks(out, P, T));
    assert.equal(fs.readFileSync(f + '.promptling-backup', 'utf8'), theirs);
    noTmp(d);
  } finally {
    rm(d);
  }
});

test('results never carry the file content', () => {
  const d = tmp();
  try {
    fs.writeFileSync(path.join(d, 'settings.json'), '{ "SECRET": ');
    assert.ok(!JSON.stringify(installHooks(d, P, T)).includes('SECRET'));
    fs.writeFileSync(path.join(d, 'settings.json'), orig2);
    assert.ok(!JSON.stringify(installHooks(d, P, T)).includes('s3'));
  } finally {
    rm(d);
  }
});

test('newHookToken is 64 hex, differs per call and passes hookSettings', () => {
  const t = newHookToken();
  assert.match(t, /^[0-9a-f]{64}$/);
  assert.notEqual(t, newHookToken());
  assert.equal(hookSettings({ hooks: { enabled: true, token: t } }).token, t);
});

test('consentText names the file, URL, all events and the prompt, never a token', () => {
  const f = path.join('x', 'settings.json');
  const { message, detail } = consentText(47811, f);
  assert.ok(message.length > 0);
  assert.ok(detail.includes(f));
  assert.ok(detail.includes('http://127.0.0.1:47811/hook'));
  for (const e of HOOK_EVENTS) assert.ok(detail.includes(e), e);
  assert.ok(detail.includes('prompt'));
  assert.ok(!/[0-9a-f]{64}/i.test(message + detail));
});
