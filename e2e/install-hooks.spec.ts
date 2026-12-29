import { test, expect, _electron, type ElectronApplication } from '@playwright/test';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';

// Installing and removing the Claude Code hooks, always in a temp CLAUDE_CONFIG_DIR (never the real ~/.claude).
test.describe.configure({ mode: 'serial' });

const MAIN = path.resolve('dist/main/main.js');
const EVENTS = ['UserPromptSubmit', 'PreToolUse', 'PermissionRequest', 'PostToolUse', 'PostToolUseFailure', 'Notification', 'Stop', 'StopFailure', 'Interrupt', 'SessionEnd'];
const ORIGINAL =
  JSON.stringify(
    {
      model: 'sonnet',
      permissions: { allow: ['Bash(git status)'] },
      hooks: {
        PreToolUse: [{ matcher: 'Bash', hooks: [{ type: 'command', command: 'echo mine' }] }],
        Notification: [{ matcher: 'idle_prompt', hooks: [{ type: 'command', command: 'echo idle' }] }],
      },
    },
    null,
    2,
  ) + '\n';
let app: ElectronApplication | undefined;
let profile: string;
let claudeDir: string;
let port: number;
let env: NodeJS.ProcessEnv;
let real: string;
let realBefore: { size: number; mtimeMs: number } | undefined;

type Write = { ok: boolean; changed?: boolean; reason?: string };
const call = (fn: string, ...a: unknown[]) => app!.evaluate(({}, [f, name, args]) => process.mainModule!.require(f as string)[name as string](...(args as unknown[])), [MAIN, fn, a] as const);
const status = async () => (await call('hookStatus')) as { state: string };
const claudeFile = () => path.join(claudeDir, 'settings.json');
const readClaude = () => fs.readFileSync(claudeFile(), 'utf8');
const mine = () => JSON.parse(fs.readFileSync(path.join(profile, 'settings.json'), 'utf8')).hooks as { enabled: boolean; token?: string; port: number };
const stat = (f: string) => fs.statSync(f);

async function launch(): Promise<void> {
  app = await _electron.launch({ args: ['.', `--user-data-dir=${profile}`], env });
  await app.firstWindow();
  await expect.poll(() => app!.windows().some((p) => p.url().endsWith('pet.html'))).toBe(true); // closing while the pet window loads hangs
  expect(await app.evaluate(() => process.env.CLAUDE_CONFIG_DIR)).toBe(claudeDir);
}
function removeHooksProcess(): Promise<number | null> {
  const electronPath = require('electron') as unknown as string;
  return new Promise((resolve, reject) => {
    const child = spawn(electronPath, ['.', '--no-sandbox', `--user-data-dir=${profile}`, '--remove-hooks'], { env, stdio: 'ignore' });
    const timer = setTimeout(() => {
      child.kill();
      reject(new Error('--remove-hooks did not exit in 20 s'));
    }, 20_000);
    child.on('exit', (code) => {
      clearTimeout(timer);
      resolve(code);
    });
    child.on('error', reject);
  });
}

test.beforeAll(async () => {
  const s = net.createServer();
  await new Promise<void>((r) => s.listen(0, '127.0.0.1', r));
  port = (s.address() as net.AddressInfo).port;
  await new Promise((r) => s.close(r));
  profile = fs.mkdtempSync(path.join(os.tmpdir(), 'promptling-e2e-'));
  claudeDir = path.join(profile, 'claude');
  fs.mkdirSync(claudeDir);
  fs.writeFileSync(claudeFile(), ORIGINAL);
  fs.writeFileSync(path.join(profile, 'settings.json'), JSON.stringify({ ui: { compact: false }, hooks: { port } }));
  real = path.join(process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), '.claude'), 'settings.json'); // where the runner's own Claude Code looks
  realBefore = fs.existsSync(real) ? { size: stat(real).size, mtimeMs: stat(real).mtimeMs } : undefined;
  env = { ...process.env, PROMPTLING_BRIDGE: 'fake', CLAUDE_CONFIG_DIR: claudeDir };
  delete env.ELECTRON_RUN_AS_NODE;
  await launch();
});

test.afterAll(async () => {
  await app?.close().catch(() => undefined);
  if (realBefore) expect({ size: stat(real).size, mtimeMs: stat(real).mtimeMs }).toEqual(realBefore);
  else expect(fs.existsSync(real)).toBe(false);
  fs.rmSync(profile, { recursive: true, force: true });
});

function expectOurHooks(): void {
  const json = JSON.parse(readClaude());
  const token = mine().token!;
  expect(token).toMatch(/^[0-9a-f]{64}$/);
  for (const ev of EVENTS) {
    const groups = json.hooks[ev] as { matcher?: string; hooks: { url?: string; headers?: Record<string, string> }[] }[];
    const last = groups[groups.length - 1];
    expect(last.hooks).toHaveLength(1);
    expect(last.hooks[0].url).toBe(`http://127.0.0.1:${port}/hook`);
    expect(last.hooks[0].headers!['X-Promptling-Token']).toBe(token);
    if (ev === 'Notification') expect(last.matcher).toBe('permission_prompt');
  }
}

test('turning it on adds our hooks and keeps yours', async () => {
  expect(await call('setFollowSessions', true)).toMatchObject({ ok: true, changed: true });
  const json = JSON.parse(readClaude());
  expect(json.model).toBe('sonnet');
  expect(json.permissions).toEqual({ allow: ['Bash(git status)'] });
  expect(json.hooks.PreToolUse[0]).toEqual({ matcher: 'Bash', hooks: [{ type: 'command', command: 'echo mine' }] });
  expect(json.hooks.Notification[0]).toEqual({ matcher: 'idle_prompt', hooks: [{ type: 'command', command: 'echo idle' }] });
  expectOurHooks();
  expect(fs.readFileSync(claudeFile() + '.promptling-backup', 'utf8')).toBe(ORIGINAL);
  expect(mine().enabled).toBe(true);
  await expect.poll(async () => (await status()).state).toBe('listening');
});

test('turning it off gives back the original bytes', async () => {
  expect(await call('setFollowSessions', false)).toMatchObject({ ok: true });
  expect(readClaude()).toBe(ORIGINAL);
  expect((await status()).state).toBe('off');
  expect(mine().enabled).toBe(false);
  expect(mine().token).toMatch(/^[0-9a-f]{64}$/);
});

test('repair puts deleted entries back', async () => {
  await call('setFollowSessions', true);
  fs.writeFileSync(claudeFile(), ORIGINAL);
  expect(await call('repairHooks')).toMatchObject({ ok: true, changed: true });
  expectOurHooks();
  const before = stat(claudeFile()).mtimeMs;
  expect(await call('repairHooks')).toMatchObject({ ok: true, changed: false });
  expect(stat(claudeFile()).mtimeMs).toBe(before);
  expect(fs.readFileSync(claudeFile() + '.promptling-backup', 'utf8')).toBe(ORIGINAL);
});

test('a broken file is never changed', async () => {
  await call('setFollowSessions', false);
  const broken = '{ "model": ';
  fs.writeFileSync(claudeFile(), broken);
  expect((await call('setFollowSessions', true)) as Write).toMatchObject({ ok: false, reason: 'unreadable' });
  expect(readClaude()).toBe(broken);
  expect(mine().enabled).toBe(false);
  expect((await status()).state).toBe('off');
  fs.writeFileSync(claudeFile(), ORIGINAL);
});

test('--remove-hooks with Promptling running', async () => {
  await call('setFollowSessions', true);
  expect(readClaude()).not.toBe(ORIGINAL);
  const windows = app!.windows().length;
  expect(await removeHooksProcess()).toBe(0);
  expect(readClaude()).toBe(ORIGINAL);
  await expect.poll(async () => (await status()).state).toBe('off');
  await expect.poll(() => mine().enabled).toBe(false);
  expect(app!.windows().length).toBe(windows);
});

test('--remove-hooks with Promptling closed', async () => {
  await call('setFollowSessions', true);
  expect(readClaude()).not.toBe(ORIGINAL);
  const token = mine().token!;
  await app!.close();
  app = undefined;
  expect(await removeHooksProcess()).toBe(0);
  expect(readClaude()).toBe(ORIGINAL);
  expect(mine().enabled).toBe(false);
  const log = fs.readFileSync(path.join(profile, 'bridge.log'), 'utf8');
  expect(log).toContain('hooks no hooks to remove (--remove-hooks)'); // quitting had already removed them
  expect(log).not.toContain('echo mine');
  expect(log).not.toContain(token);
});

test('quitting takes our hooks out and the next start puts them back', async () => {
  await launch();
  expect(await call('setFollowSessions', true)).toMatchObject({ ok: true });
  await app!.close();
  app = undefined;
  expect(readClaude()).toBe(ORIGINAL);
  expect(mine().enabled).toBe(true);
  await launch();
  try {
    await expect.poll(async () => (await status()).state).toBe('listening');
    expectOurHooks();
  } finally {
    await app!.close();
    app = undefined;
  }
});

test('turning it off by hand while Promptling runs still takes our hooks out on quit', async () => {
  await launch();
  try {
    await expect.poll(async () => (await status()).state).toBe('listening');
    expectOurHooks();
    // The documented way, done while running: no token either.
    fs.writeFileSync(path.join(profile, 'settings.json'), JSON.stringify({ ui: { compact: false }, hooks: { enabled: false, port } }));
  } finally {
    await app!.close();
    app = undefined;
  }
  expect(readClaude()).toBe(ORIGINAL);
});

test('on by default: a first launch with no enabled setting adds the hooks and listens', async () => {
  // Every other spec runs with PROMPTLING_HOOKS_DEFAULT=off (playwright.config.ts); this one turns the real default back on.
  fs.writeFileSync(claudeFile(), ORIGINAL);
  fs.writeFileSync(path.join(profile, 'settings.json'), JSON.stringify({ ui: { compact: false }, hooks: { port } }));
  const before = env;
  env = { ...env };
  delete env.PROMPTLING_HOOKS_DEFAULT;
  try {
    await launch();
    // Linux CI: the tray can fail to load, but the hooks are set up before it.
    await expect.poll(() => mine()?.enabled).toBe(true);
    expectOurHooks();
    await expect.poll(async () => (await status()).state).toBe('listening');
    expect(fs.readFileSync(claudeFile() + '.promptling-backup', 'utf8')).toBe(ORIGINAL);
  } finally {
    await app?.close().catch(() => undefined);
    app = undefined;
    env = before;
  }
});
