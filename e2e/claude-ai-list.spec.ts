import { test, expect, _electron, type ElectronApplication, type Page } from '@playwright/test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

// When `claude mcp list` fails at startup, a connector you turned on is not stuck off until restart: the next send
// tries the list again, and a failure says so in bridge.log once.
test.describe.configure({ mode: 'serial' });

const GMAIL = 'claude.ai Gmail';
let app: ElectronApplication;
let page: Page;
let profile: string;
let failFile: string;
const lastReply = () => page.locator('#messages .msg.claude').last();
const file = (name: string) => path.join(profile, name);
const log = () => (fs.existsSync(file('bridge.log')) ? fs.readFileSync(file('bridge.log'), 'utf8') : '');
const status = () => app.evaluate(({}, f) => process.mainModule!.require(f).mcpStatus(), path.resolve('dist/main/main.js'));

async function started(): Promise<string[]> {
  await page.fill('#input', '/args');
  await page.press('#input', 'Enter');
  await expect(page.locator('#send')).toHaveText('Send', { timeout: 30_000 });
  return JSON.parse((await lastReply().locator('pre code').textContent())!).args;
}

test.beforeAll(async () => {
  profile = fs.mkdtempSync(path.join(os.tmpdir(), 'promptling-e2e-'));
  failFile = path.join(profile, 'list-fails');
  fs.writeFileSync(failFile, '');
  fs.writeFileSync(file('settings.json'), JSON.stringify({ ui: { compact: false }, connectors: { [GMAIL]: { enabled: true } } }));
  const env = { ...process.env, PROMPTLING_CLAUDE: path.join(__dirname, 'fixtures', 'fake-claude.cmd'), FAKE_CLAUDE_AI: GMAIL, FAKE_CLAUDE_AI_LIST_FAIL: failFile };
  delete (env as NodeJS.ProcessEnv).PROMPTLING_BRIDGE;
  delete (env as NodeJS.ProcessEnv).ELECTRON_RUN_AS_NODE; // set when run from inside VS Code; the app itself must start as Electron
  app = await _electron.launch({ args: ['.', `--user-data-dir=${profile}`], env });
  page = await app.firstWindow();
  await expect(lastReply()).toHaveText(/Promptling/);
});
test.afterAll(async () => {
  await app?.close();
  fs.rmSync(profile, { recursive: true, force: true });
});

test('a failed list leaves the run strict and is logged once', async () => {
  expect(await started()).toContain('--strict-mcp-config');
  expect(await started()).toContain('--strict-mcp-config');
  expect(log().match(/could not read your claude\.ai connectors/g)).toHaveLength(1);
  expect(await status()).toEqual([]);
});

test('once the list works, the next send reads it and turns the connector on', async () => {
  fs.rmSync(failFile);
  expect(await started()).not.toContain('--strict-mcp-config');
  expect(await status()).toEqual([{ name: GMAIL, status: 'connected', claudeAi: true }]);
});

test('a Reload whose list read fails keeps the connectors it knew', async () => {
  fs.writeFileSync(failFile, '');
  await app.evaluate(({}, f) => process.mainModule!.require(f).reloadConnectors(), path.resolve('dist/main/main.js'));
  await expect.poll(status, { timeout: 15_000 }).toEqual([{ name: GMAIL, status: 'connected', claudeAi: true }]);
  fs.rmSync(failFile);
});
