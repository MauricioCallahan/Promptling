import { test, expect, _electron, type ElectronApplication, type Page } from '@playwright/test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

// claude.ai connectors with the fake claude CLI: it answers `claude mcp list` with FAKE_CLAUDE_AI, and lists them on the
// init line only without --strict-mcp-config (pending unless MCP_CONNECTION_NONBLOCKING=0), like the real one. They are
// on by default; settings.json turns one off ("enabled": false) or sets its approval ("ask", "deny" or "auto").
test.describe.configure({ mode: 'serial' });

const GMAIL = 'claude.ai Gmail';
const DRIVE = 'claude.ai Google Drive';
let app: ElectronApplication;
let page: Page;
let profile: string;
const lastReply = () => page.locator('#messages .msg.claude').last();
const idle = () => expect(page.locator('#send')).toHaveText('Send', { timeout: 30_000 });
const flag = (args: string[], name: string) => (args.includes(name) ? args[args.indexOf(name) + 1] : undefined);
const file = (name: string) => path.join(profile, name);
const log = () => (fs.existsSync(file('bridge.log')) ? fs.readFileSync(file('bridge.log'), 'utf8') : '');
const status = () => app.evaluate(({}, f) => process.mainModule!.require(f).mcpStatus(), path.resolve('dist/main/main.js'));
const write = (extra: object) => fs.writeFileSync(file('settings.json'), JSON.stringify({ ui: { compact: false }, ...extra }));
const setConnectors = (connectors: object, tools?: object) => write({ connectors, ...(tools ? { tools } : {}) });

async function send(text: string): Promise<void> {
  await page.fill('#input', text);
  await page.press('#input', 'Enter');
}
async function started(): Promise<{ args: string[]; nonblocking?: string }> {
  await send('/args');
  await idle();
  return JSON.parse((await lastReply().locator('pre code').textContent())!);
}

test.beforeAll(async () => {
  profile = fs.mkdtempSync(path.join(os.tmpdir(), 'promptling-e2e-'));
  write({}); // full box
  const env = {
    ...process.env,
    PROMPTLING_CLAUDE: path.join(__dirname, 'fixtures', 'fake-claude.cmd'),
    FAKE_CLAUDE_AI: `${GMAIL},${DRIVE}`,
    FAKE_CLAUDE_AI_NEEDS_AUTH: DRIVE, // like the spike's account
  };
  delete (env as NodeJS.ProcessEnv).PROMPTLING_BRIDGE;
  delete (env as NodeJS.ProcessEnv).ELECTRON_RUN_AS_NODE; // set when run from inside VS Code; the app itself must start as Electron
  delete (env as NodeJS.ProcessEnv).MCP_CONNECTION_NONBLOCKING;
  app = await _electron.launch({ args: ['.', `--user-data-dir=${profile}`], env });
  page = await app.firstWindow();
  await expect(lastReply()).toHaveText(/Promptling/);
});
test.afterAll(async () => {
  await app?.close();
  fs.rmSync(profile, { recursive: true, force: true });
});

test('the connectors from `claude mcp list` show as from claude.ai, connected', async () => {
  await expect
    .poll(status, { timeout: 30_000 })
    .toEqual([
      { name: GMAIL, status: 'connected', claudeAi: true },
      { name: DRIVE, status: 'connected', claudeAi: true },
    ]);
});

test('turning Drive off drops --strict-mcp-config, disallows Drive and asks through the approval server', async () => {
  setConnectors({ [DRIVE]: { enabled: false } });
  const { args, nonblocking } = await started();
  expect(args).not.toContain('--strict-mcp-config');
  expect(flag(args, '--setting-sources')).toBe('');
  expect(flag(args, '--disallowedTools')).toBe('mcp__claude_ai_Google_Drive');
  expect(flag(args, '--permission-prompt-tool')).toBe('mcp__promptling__approve');
  expect(nonblocking).toBe('0');
  // The init line's status wins over the list's, but Drive is off, so its change is not logged as an error.
  expect((await status()).find((s) => s.name === DRIVE)).toMatchObject({ status: 'needs-auth' });
  expect(log()).not.toContain(DRIVE);
});

test('on by default: with no setting every connector is on and nothing is disallowed', async () => {
  setConnectors({});
  const { args, nonblocking } = await started();
  expect(args).not.toContain('--strict-mcp-config');
  expect(args).not.toContain('--disallowedTools');
  expect(nonblocking).toBe('0');
});

test('a connector tool asks first with its account in the title; Allow once runs it', async () => {
  await send('/approve mcp__claude_ai_Gmail__search_threads');
  await expect(page.locator('#approval-title')).toHaveText('Claude wants to use Gmail (claude.ai): search threads');
  await expect(page.locator('#approval [data-answer="chat"]')).toHaveText('Allow Gmail for this chat'); // it covers every Gmail tool
  await page.locator('#approval [data-answer="once"]').click();
  await expect(lastReply().locator('.part')).toHaveText('mcp__claude_ai_Gmail__search_threads: ran');
  await idle();
});

test('an allow rule for the connector runs it with no card', async () => {
  setConnectors({}, { approval: { mcp__claude_ai_Gmail: 'allow' } });
  await send('/approve mcp__claude_ai_Gmail__search_threads');
  await expect(lastReply().locator('.part')).toHaveText('mcp__claude_ai_Gmail__search_threads: ran');
  await expect(page.locator('#approval')).toBeHidden();
  await idle();
});

test('a connector set to auto runs with no card; set to deny it is refused with no card', async () => {
  setConnectors({ [GMAIL]: { approval: 'auto' } });
  await send('/approve mcp__claude_ai_Gmail__search_threads');
  await expect(lastReply().locator('.part')).toHaveText('mcp__claude_ai_Gmail__search_threads: ran');
  await expect(page.locator('#approval')).toBeHidden();
  await idle();
  setConnectors({ [GMAIL]: { approval: 'deny' } });
  await send('/approve mcp__claude_ai_Gmail__search_threads');
  await expect(lastReply().locator('.part')).toHaveText(/^mcp__claude_ai_Gmail__search_threads: denied \(A rule in Promptling settings denies this tool/);
  await expect(page.locator('#approval')).toBeHidden();
  await idle();
});

test('with it on the init line shows the connector connected; turning every one off brings strict mode back', async () => {
  expect((await status()).find((s) => s.name === GMAIL)).toMatchObject({ status: 'connected', claudeAi: true });
  setConnectors({ [GMAIL]: { enabled: false }, [DRIVE]: { enabled: false } });
  const { args, nonblocking } = await started();
  expect(args).toContain('--strict-mcp-config');
  expect(args).not.toContain('--disallowedTools');
  expect(nonblocking).toBeUndefined();
  expect((await status()).map((s) => s.name)).toEqual([GMAIL, DRIVE]); // a strict run lists none and keeps what was known
});
