import { test, expect, _electron, type ElectronApplication, type Page } from '@playwright/test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

// Chat mode: checks how the bridge starts the (fake) claude CLI. "/args" makes the fake reply with its argv and cwd.
test.describe.configure({ mode: 'serial' });

let app: ElectronApplication;
let page: Page;
let profile: string;
const lastReply = () => page.locator('#messages .msg.claude').last();
const idle = () => expect(page.locator('#send')).toHaveText('Send', { timeout: 30_000 });

async function send(text: string): Promise<void> {
  await page.fill('#input', text);
  await page.press('#input', 'Enter');
}
async function started(): Promise<{ args: string[]; cwd: string }> {
  await send('/args');
  await idle();
  return JSON.parse((await lastReply().locator('pre code').textContent())!);
}

test.beforeAll(async () => {
  profile = fs.mkdtempSync(path.join(os.tmpdir(), 'promptling-e2e-'));
  fs.writeFileSync(path.join(profile, 'settings.json'), JSON.stringify({ ui: { compact: false } })); // these specs test the full box
  const env = { ...process.env, PROMPTLING_CLAUDE: path.join(__dirname, 'fixtures', 'fake-claude.cmd') };
  delete (env as NodeJS.ProcessEnv).PROMPTLING_BRIDGE;
  app = await _electron.launch({ args: ['.', `--user-data-dir=${profile}`], env });
  page = await app.firstWindow();
  await expect(lastReply()).toHaveText(/Promptling/);
});
test.afterAll(async () => {
  await app?.close();
  fs.rmSync(profile, { recursive: true, force: true });
});

test('the user setup is off, and the empty values survive the .cmd shim', async () => {
  const { args } = await started();
  expect(args[args.indexOf('--setting-sources') + 1]).toBe('');
  expect(args).toEqual(expect.arrayContaining(['--strict-mcp-config', '--disable-slash-commands']));
});

test('claude runs in the empty workspace folder inside the app data, not a home or repo folder', async () => {
  const { cwd } = await started();
  expect(path.resolve(cwd).toLowerCase()).toBe(path.join(profile, 'workspace').toLowerCase());
  expect(fs.readdirSync(cwd)).toEqual([]);
});

test('a denied permission ends the reply with a clear error instead of hanging', async () => {
  await send('/deny');
  await idle();
  await expect(page.locator('#messages')).toContainText('Claude Code asked to use Bash, but tools are off in pet chats.');
});

test('a denied web tool says which setting turns it on', async () => {
  await send('/deny WebFetch');
  await idle();
  await expect(lastReply()).toContainText('Web fetch is off. Turn it on in Tools and connectors.');
});

test('the model comes from settings, defaults to sonnet, and a change applies to the next message', async () => {
  const model = (args: string[]) => args[args.indexOf('--model') + 1];
  expect(model((await started()).args)).toBe('sonnet');
  const file = path.join(profile, 'settings.json');
  const settings = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : {};
  fs.writeFileSync(file, JSON.stringify({ ...settings, model: 'opus' }));
  expect(model((await started()).args)).toBe('opus');
});

test('chat mode replaces the coding prompt with the pet prompt plus the custom instructions file', async () => {
  fs.writeFileSync(path.join(profile, 'instructions.md'), 'Always end with a paw print.');
  const { args, cwd } = await started();
  const file = args[args.indexOf('--system-prompt-file') + 1];
  expect(path.isAbsolute(file)).toBe(false); // the shell command line must not depend on the profile path
  const prompt = fs.readFileSync(path.resolve(cwd, file), 'utf8');
  expect(prompt).toContain('Promptling');
  expect(prompt).toContain('Always end with a paw print.');
  expect(fs.readdirSync(cwd)).toEqual([]);
});

test('an unreadable instructions file ends the reply with an error instead of being skipped', async () => {
  const file = path.join(profile, 'instructions.md');
  fs.rmSync(file, { force: true });
  fs.mkdirSync(file); // a folder by mistake: reading it fails with something other than "not found"
  await send('/args');
  await idle();
  await expect(lastReply()).toContainText('instructions.md');
  await expect(lastReply().locator('pre code')).toHaveCount(0); // claude was never started
});
