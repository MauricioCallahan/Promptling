import { test, expect, _electron, type ElectronApplication } from '@playwright/test';
import fs from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';

// The hooks listener in main: a real Electron launch with hooks on, POSTs from the test, and hookStatus() read through
// an exported main function (as tools-menu.spec.ts does).
test.describe.configure({ mode: 'serial' });

const MAIN = path.resolve('dist/main/main.js');
const TOKEN = 'a1b2c3d4'.repeat(8); // 64 hex chars
const BODY = fs.readFileSync(path.resolve('src/main/fixtures/hooks/user-prompt-submit.json'), 'utf8');
const SESSION = JSON.parse(BODY).session_id as string;
const GOOD = { 'Content-Type': 'application/json', 'X-Promptling-Token': TOKEN };
let app: ElectronApplication | undefined;
let profile: string;
let port: number;

type Status = { state: string; port?: number; received: number; last?: { event: string; session: string } };
const call = (fn: string, ...a: unknown[]) => app!.evaluate(({}, [f, name, args]) => process.mainModule!.require(f as string)[name as string](...(args as unknown[])), [MAIN, fn, a] as const);
const status = () => call('hookStatus') as Promise<Status>;
const settingsFile = () => path.join(profile, 'settings.json');
const writeSettings = (enabled: boolean) =>
  fs.writeFileSync(settingsFile(), JSON.stringify({ ui: { compact: false }, hooks: { enabled, port, token: TOKEN } }));

function post(o: { method?: string; path?: string; headers?: Record<string, string>; body?: string } = {}): Promise<number> {
  return new Promise((resolve, reject) => {
    const req = http.request({ host: '127.0.0.1', port, method: o.method ?? 'POST', path: o.path ?? '/hook', headers: o.headers }, (res) => {
      res.resume();
      res.on('end', () => resolve(res.statusCode!));
    });
    req.on('error', reject);
    req.end(o.method === 'GET' ? undefined : (o.body ?? BODY));
  });
}
function canListen(p: number): Promise<boolean> {
  return new Promise((resolve) => {
    const s = net.createServer();
    s.once('error', () => resolve(false));
    s.listen(p, '127.0.0.1', () => s.close(() => resolve(true)));
  });
}

test.beforeAll(async () => {
  const s = net.createServer();
  await new Promise<void>((r) => s.listen(0, '127.0.0.1', r));
  port = (s.address() as net.AddressInfo).port;
  await new Promise((r) => s.close(r));
  profile = fs.mkdtempSync(path.join(os.tmpdir(), 'promptling-e2e-'));
  writeSettings(true);
  // A temp Claude Code folder: startup repair writes settings.json there, never into the real ~/.claude.
  const env = { ...process.env, PROMPTLING_BRIDGE: 'fake', CLAUDE_CONFIG_DIR: path.join(profile, 'claude') };
  delete (env as NodeJS.ProcessEnv).ELECTRON_RUN_AS_NODE;
  app = await _electron.launch({ args: ['.', `--user-data-dir=${profile}`], env });
  await app.firstWindow();
});

test.afterAll(async () => {
  await app?.close().catch(() => undefined);
  fs.rmSync(profile, { recursive: true, force: true });
});

test('the listener comes up on the configured port', async () => {
  expect(await app!.evaluate(() => process.env.CLAUDE_CONFIG_DIR)).toBe(path.join(profile, 'claude'));
  // main repairs the hooks and applies the hook settings right after createTray; on Linux the .ico tray icon cannot load,
  // createTray throws and those lines never run (a cloud-only quirk), so there the spec runs them itself. On Windows it must come up alone.
  if (process.platform === 'linux') {
    await call('repairHooks');
    await call('applyHookSettings');
  }
  await expect.poll(async () => (await status()).state).toBe('listening');
  expect((await status()).port).toBe(port);
});

test('a good POST is counted and nothing from it is kept or logged', async () => {
  expect(await post({ headers: GOOD })).toBe(204);
  await expect.poll(async () => (await status()).received).toBe(1);
  expect((await status()).last).toEqual({ event: 'UserPromptSubmit', session: SESSION });
  expect(JSON.stringify(await status())).not.toContain('SECRET');
  const log = path.join(profile, 'bridge.log');
  if (fs.existsSync(log)) expect(fs.readFileSync(log, 'utf8')).not.toContain('SECRET');
});

test('bad token, foreign origin and wrong method are refused', async () => {
  expect(await post()).toBe(403);
  expect(await post({ headers: { ...GOOD, 'X-Promptling-Token': 'b'.repeat(64) } })).toBe(403);
  expect(await post({ headers: { ...GOOD, Origin: 'http://example.com' } })).toBe(403);
  expect(await post({ method: 'GET', headers: GOOD })).toBe(405);
  expect((await status()).received).toBe(1);
});

test('Promptling\'s own runs are acknowledged but not counted', async () => {
  expect(await post({ headers: { ...GOOD, 'X-Promptling-Self': '1' } })).toBe(204);
  await new Promise((r) => setTimeout(r, 300));
  expect((await status()).received).toBe(1);
});

test('turning hooks off closes the port and on opens it again', async () => {
  writeSettings(false);
  expect((await call('applyHookSettings') as Status).state).toBe('off');
  await expect(post({ headers: GOOD })).rejects.toMatchObject({ code: 'ECONNREFUSED' });
  writeSettings(true);
  expect((await call('applyHookSettings') as Status).state).toBe('listening');
  expect(await post({ headers: GOOD })).toBe(204);
  await expect.poll(async () => (await status()).received).toBe(2);
});

test('quitting frees the port', async () => {
  await app!.close();
  app = undefined;
  expect(await canListen(port)).toBe(true);
});
