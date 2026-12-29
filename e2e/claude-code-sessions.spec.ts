import { test, expect, _electron, type ElectronApplication, type Page } from '@playwright/test';
import fs from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';

// Outside Claude Code sessions move the pet: a real Electron launch with hooks on, hook bodies POSTed by the test, the pet's
// sprite row read from pet.html and the merged state read through exported main functions (the tray cannot load on Linux).
test.describe.configure({ mode: 'serial' });

const MAIN = path.resolve('dist/main/main.js');
const TOKEN = 'a1b2c3d4'.repeat(8); // 64 hex chars
const SAVED = '730602b1-d89c-41bf-9f2d-54bc04302aef'; // a saved chat's session id
const A = '11111111-1111-4111-8111-111111111111';
const B = '22222222-2222-4222-8222-222222222222';
const C = '33333333-3333-4333-8333-333333333333';
const ALPHA = '/home/u/secret-path/alpha';
const BETA = '/home/u/secret-path/beta';
let app: ElectronApplication;
let page: Page;
let profile: string;
let port: number;

type Status = { own: string; outside: string; shown: string; lines: string[] };
const call = (fn: string, ...a: unknown[]) => app.evaluate(({}, [f, name, args]) => process.mainModule!.require(f as string)[name as string](...(args as unknown[])), [MAIN, fn, a] as const);
const status = () => call('outsideStatus') as Promise<Status>;
const received = async () => ((await call('hookStatus')) as { received: number }).received;
const row = () => app.windows().find((p) => p.url().endsWith('pet.html'))?.evaluate(() => document.getElementById('pet')!.dataset.row);
const writeSettings = (enabled: boolean) =>
  fs.writeFileSync(path.join(profile, 'settings.json'), JSON.stringify({ ui: { compact: false }, hooks: { enabled, port, token: TOKEN } }));

function hook(event: string, session: string, extra: Record<string, unknown> = {}, headers: Record<string, string> = {}): Promise<number> {
  const body = JSON.stringify({
    session_id: session,
    transcript_path: '/home/u/.claude/projects/p/x.jsonl',
    cwd: ALPHA,
    hook_event_name: event,
    prompt: 'SECRET PROMPT',
    tool_input: { command: 'SECRET TOOL' },
    ...extra,
  });
  return new Promise((resolve, reject) => {
    const req = http.request(
      { host: '127.0.0.1', port, method: 'POST', path: '/hook', headers: { 'Content-Type': 'application/json', 'X-Promptling-Token': TOKEN, ...headers } },
      (res) => {
        res.resume();
        res.on('end', () => resolve(res.statusCode!));
      },
    );
    req.on('error', reject);
    req.end(body);
  });
}
const perm = (session: string, cwd = ALPHA) => hook('Notification', session, { cwd, notification_type: 'permission_prompt' });
const idle = async () => {
  // Leaves no session behind for the next test.
  for (const s of [A, B, C]) await hook('SessionEnd', s);
  await expect.poll(row).toBe('0');
};

test.beforeAll(async () => {
  const s = net.createServer();
  await new Promise<void>((r) => s.listen(0, '127.0.0.1', r));
  port = (s.address() as net.AddressInfo).port;
  await new Promise((r) => s.close(r));
  profile = fs.mkdtempSync(path.join(os.tmpdir(), 'promptling-e2e-'));
  writeSettings(true);
  fs.writeFileSync(path.join(profile, 'chats.json'), JSON.stringify([{ id: 'seeded', title: 'Seeded', updatedAt: 1, sessionId: SAVED }]));
  // A temp Claude Code folder: startup repair writes settings.json there, never into the real ~/.claude.
  const env = { ...process.env, PROMPTLING_BRIDGE: 'fake', CLAUDE_CONFIG_DIR: path.join(profile, 'claude') };
  delete (env as NodeJS.ProcessEnv).ELECTRON_RUN_AS_NODE;
  app = await _electron.launch({ args: ['.', `--user-data-dir=${profile}`], env });
  page = await app.firstWindow();
  expect(await app.evaluate(() => process.env.CLAUDE_CONFIG_DIR)).toBe(path.join(profile, 'claude'));
  // On Linux the tray icon cannot load, createTray throws and main never reaches these lines, so the spec runs them itself.
  if (process.platform === 'linux') {
    await call('repairHooks');
    await call('applyHookSettings');
  }
  await expect.poll(async () => ((await call('hookStatus')) as { state: string }).state).toBe('listening');
  await expect.poll(row).toBe('0');
});

test.afterAll(async () => {
  await app?.close().catch(() => undefined);
  fs.rmSync(profile, { recursive: true, force: true });
});

test('one terminal session moves the pet through thinking, running, waiting, waving and idle', async () => {
  expect(await hook('UserPromptSubmit', A)).toBe(204);
  await expect.poll(async () => (await status()).shown).toBe('thinking');
  await expect.poll(row).toBe('7');
  await hook('PreToolUse', A);
  await expect.poll(row).toBe('1');
  expect((await status()).shown).toBe('working');
  await hook('PostToolUse', A);
  await expect.poll(row).toBe('7');
  await perm(A);
  await expect.poll(row).toBe('6');
  expect((await status()).shown).toBe('waiting');
  expect((await status()).lines).toEqual(['alpha: waiting for you']);
  await hook('Stop', A);
  await expect.poll(row).toBe('3');
  await expect.poll(row, { timeout: 10_000 }).toBe('0');
  expect((await status()).lines).toEqual(['alpha: idle']);
  await hook('SessionEnd', A);
  await expect.poll(async () => (await status()).lines).toEqual([]);
});

test('an API error holds the failed row until the session ends', async () => {
  await hook('StopFailure', A, { error: 'SECRET ERROR' });
  await expect.poll(row).toBe('5');
  await page.waitForTimeout(4000); // longer than an outside error lasts without its alert
  expect(await row()).toBe('5');
  await idle();
});

test('a PermissionRequest waits at once, and the late Notification for it adds nothing', async () => {
  expect(await hook('PermissionRequest', A)).toBe(204);
  await expect.poll(row).toBe('6');
  expect((await status()).lines).toEqual(['alpha: waiting for you']);
  const before = await received();
  await perm(A, BETA); // another folder, so it would rename the line if it were not skipped
  await expect.poll(received).toBe(before + 1);
  expect((await status()).lines).toEqual(['alpha: waiting for you']);
  expect(await row()).toBe('6');
  await hook('PostToolUse', A);
  await expect.poll(row).toBe('7');
  await idle();
});

test('with two sessions the most urgent one shows', async () => {
  await hook('PreToolUse', A, { cwd: ALPHA });
  await expect.poll(row).toBe('1');
  await perm(B, BETA);
  await expect.poll(row).toBe('6');
  expect((await status()).lines[0]).toBe('beta: waiting for you');
  await hook('Stop', B, { cwd: BETA });
  await expect.poll(row).toBe('1'); // alpha's working outranks beta's done
  await hook('SessionEnd', A);
  await hook('SessionEnd', B);
  await expect.poll(row).toBe('0');
});

test('Promptling\'s own runs, the workspace, a saved chat and idle_prompt change nothing', async () => {
  const before = await received();
  expect(await hook('PreToolUse', A, {}, { 'X-Promptling-Self': '1' })).toBe(204);
  expect(await hook('PreToolUse', A, { cwd: path.join(profile, 'workspace') })).toBe(204);
  expect(await hook('PreToolUse', SAVED)).toBe(204);
  expect(await hook('Notification', A, { notification_type: 'idle_prompt' })).toBe(204);
  expect(await hook('SessionStart', A)).toBe(204);
  await expect.poll(received).toBe(before + 3); // the workspace, saved-session and idle_prompt requests; not the self one or SessionStart
  await new Promise((r) => setTimeout(r, 500));
  const s = await status();
  expect(s.shown).toBe('idle');
  expect(s.lines).toEqual([]);
  expect(await row()).toBe('0');
});

test('a running in-app reply hides outside events until it ends', async () => {
  await page.fill('#input', '/slow');
  await page.press('#input', 'Enter');
  await expect.poll(row).toBe('7');
  await hook('PreToolUse', C);
  await expect.poll(async () => (await status()).outside).toBe('working');
  while ((await status()).own !== 'replied') {
    expect(await row()).not.toBe('1');
    await new Promise((r) => setTimeout(r, 200));
  }
  await expect.poll(row).toBe('3');
  await expect.poll(row, { timeout: 10_000 }).toBe('1'); // the reply settled, the outside session shows
  await hook('SessionEnd', C);
  await expect.poll(row).toBe('0');
});

test('turning following off clears the sessions', async () => {
  await hook('PreToolUse', A);
  await expect.poll(row).toBe('1');
  writeSettings(false);
  await call('applyHookSettings');
  await expect.poll(row).toBe('0');
  expect((await status()).lines).toEqual([]);
  writeSettings(true);
  await call('applyHookSettings');
});

test('nothing from the bodies reaches the status or the log', async () => {
  await expect.poll(async () => ((await call('hookStatus')) as { state: string }).state).toBe('listening');
  await hook('PreToolUse', A);
  await perm(B, BETA);
  await expect.poll(row).toBe('6');
  const all = JSON.stringify(await status()) + JSON.stringify(await call('hookStatus')).replace(/"session":"[^"]*",?/g, '');
  for (const bad of ['SECRET', '/home/u', A, B, C, SAVED]) expect(all).not.toContain(bad);
  const log = path.join(profile, 'bridge.log');
  if (fs.existsSync(log)) {
    const text = fs.readFileSync(log, 'utf8');
    for (const bad of ['SECRET', '/home/u', A, B, C]) expect(text).not.toContain(bad);
  }
});
