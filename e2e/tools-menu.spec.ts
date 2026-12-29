import { test, expect, _electron, type ElectronApplication, type Page } from '@playwright/test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

// The Tools and connectors menu with the fake claude CLI: the tray items call exported functions in main, so the spec
// drives those (app.evaluate + require, as mcp-servers.spec.ts reads mcpStatus) and checks settings.json, the next run's
// flags and the chat box indicator. The tray itself and its balloons cannot be seen from Playwright.
test.describe.configure({ mode: 'serial' });

const GMAIL = 'claude.ai Gmail';
const DRIVE = 'claude.ai Google Drive';
const GMAIL_TOOL = 'mcp__claude_ai_Gmail__search_threads';
const ECHO = path.resolve('e2e/fixtures/echo-mcp.js');
const MAIN = path.resolve('dist/main/main.js');
let app: ElectronApplication;
let page: Page;
let profile: string;
const lastReply = () => page.locator('#messages .msg.claude').last();
const idle = () => expect(page.locator('#send')).toHaveText('Send', { timeout: 30_000 });
const flag = (args: string[], name: string) => (args.includes(name) ? args[args.indexOf(name) + 1] : undefined);
const file = (name: string) => path.join(profile, name);
const settings = () => JSON.parse(fs.readFileSync(file('settings.json'), 'utf8'));
const runServers = () => Object.keys(JSON.parse(fs.readFileSync(file('mcp-run.json'), 'utf8')).mcpServers);
const writeMcp = (servers: object) => fs.writeFileSync(file('mcp.json'), JSON.stringify({ mcpServers: servers }));
const echo = { command: 'node', args: [ECHO] };
const status = () => app.evaluate(({}, f) => process.mainModule!.require(f).mcpStatus() as { name: string; status: string }[], MAIN);
// Calls an export of main with plain arguments.
const call = (fn: string, ...a: unknown[]) => app.evaluate(({}, [f, name, args]) => process.mainModule!.require(f as string)[name as string](...(args as unknown[])), [MAIN, fn, a] as const);
const card = () => page.locator('#approval');

async function send(text: string): Promise<void> {
  await page.fill('#input', text);
  await page.press('#input', 'Enter');
}
async function started(): Promise<string[]> {
  await send('/args');
  await idle();
  return JSON.parse((await lastReply().locator('pre code').textContent())!).args;
}

test.beforeAll(async () => {
  profile = fs.mkdtempSync(path.join(os.tmpdir(), 'promptling-e2e-'));
  fs.writeFileSync(file('settings.json'), JSON.stringify({ ui: { compact: false }, tools: { approval: { Bash: 'deny' } }, connectors: { other: { enabled: false } } })); // full box
  writeMcp({ echo });
  const env = {
    ...process.env,
    PROMPTLING_CLAUDE: path.join(__dirname, 'fixtures', 'fake-claude.cmd'),
    FAKE_CLAUDE_AI: `${GMAIL},${DRIVE}`,
  };
  delete (env as NodeJS.ProcessEnv).PROMPTLING_BRIDGE;
  delete (env as NodeJS.ProcessEnv).ELECTRON_RUN_AS_NODE; // set when run from inside VS Code; the app itself must start as Electron
  delete (env as NodeJS.ProcessEnv).MCP_CONNECTION_NONBLOCKING;
  app = await _electron.launch({ args: ['.', `--user-data-dir=${profile}`], env });
  page = await app.firstWindow();
  await expect(lastReply()).toHaveText(/Promptling/);
  await expect.poll(async () => (await status()).map((s) => s.name), { timeout: 30_000 }).toEqual([GMAIL, DRIVE]);
  // Before any message: mcp.json and the claude.ai list are read at launch, so everything can be turned off first.
  await expect(page.locator('#tools-button')).toHaveText('5', { timeout: 30_000 }); // Web search, Web fetch, echo, Gmail, Drive
  await started();
});
test.afterAll(async () => {
  await app?.close();
  fs.rmSync(profile, { recursive: true, force: true });
});

test('Web search off and on: settings.json and the next run\'s --tools follow, and the other rules are kept', async () => {
  await call('setTool', 'webSearch', false);
  expect(settings().tools).toEqual({ approval: { Bash: 'deny' }, webSearch: false });
  expect(flag(await started(), '--tools')).toBe('WebFetch');
  await call('setTool', 'webSearch', true);
  expect(settings().tools).toEqual({ approval: { Bash: 'deny' }, webSearch: true });
  expect(flag(await started(), '--tools')).toBe('WebSearch,WebFetch');
  expect(settings().connectors).toEqual({ other: { enabled: false } }); // untouched
});

test('a connector turned off is disallowed on the next run, and back on it is not', async () => {
  await call('setConnector', DRIVE, false);
  expect(settings().connectors).toEqual({ other: { enabled: false }, [DRIVE]: { enabled: false } });
  expect(flag(await started(), '--disallowedTools')).toBe('mcp__claude_ai_Google_Drive');
  await call('setConnector', DRIVE, true);
  expect(settings().connectors[DRIVE]).toEqual({ enabled: true });
  expect(await started()).not.toContain('--disallowedTools');
});

test('Run without asking runs the connector tool with no card; Deny refuses it; Ask first brings the card back', async () => {
  await call('setConnectorApproval', GMAIL, 'auto');
  expect(settings().connectors[GMAIL]).toEqual({ approval: 'auto' });
  await send(`/approve ${GMAIL_TOOL}`);
  await expect(lastReply().locator('.part')).toHaveText(`${GMAIL_TOOL}: ran`);
  await expect(card()).toBeHidden();
  await idle();

  await call('setConnectorApproval', GMAIL, 'deny');
  await send(`/approve ${GMAIL_TOOL}`);
  await expect(lastReply().locator('.part')).toHaveText(new RegExp(`^${GMAIL_TOOL}: denied`));
  await expect(card()).toBeHidden();
  await idle();

  await call('setConnectorApproval', GMAIL, 'ask');
  await send(`/approve ${GMAIL_TOOL}`);
  await expect(card()).toBeVisible();
  await card().locator('[data-answer="once"]').click();
  await expect(lastReply().locator('.part')).toHaveText(`${GMAIL_TOOL}: ran`);
  await idle();
});

test('Reset approvals for this chat: after Allow for this chat the card shows again', async () => {
  await send(`/approve ${GMAIL_TOOL}`);
  await card().locator('[data-answer="chat"]').click();
  await expect(lastReply().locator('.part')).toHaveText(`${GMAIL_TOOL}: ran`);
  await idle();
  await send(`/approve ${GMAIL_TOOL}`); // remembered: no card
  await expect(lastReply().locator('.part')).toHaveText(`${GMAIL_TOOL}: ran`);
  await expect(card()).toBeHidden();
  await idle();
  await send('/approve mcp__claude_ai_Gmail__get_thread'); // another Gmail tool: the whole connector was allowed
  await expect(lastReply().locator('.part')).toHaveText('mcp__claude_ai_Gmail__get_thread: ran');
  await expect(card()).toBeHidden();
  await idle();

  await call('resetChatApprovals');
  await send(`/approve ${GMAIL_TOOL}`);
  await expect(card()).toBeVisible();
  await card().locator('[data-answer="once"]').click();
  await expect(lastReply().locator('.part')).toHaveText(`${GMAIL_TOOL}: ran`);
  await idle();
});

test('setters ignore an unknown name, a bad mode and a non-boolean', async () => {
  const before = fs.readFileSync(file('settings.json'), 'utf8');
  await call('setTool', 'bogus', true);
  await call('setTool', 'webSearch', 'false');
  await call('setConnector', 'nope', false);
  await call('setConnector', GMAIL, 0);
  await call('setConnectorApproval', GMAIL, 'always');
  await call('setConnectorApproval', 'nope', 'auto');
  await call('setConnectorApproval', '__proto__', 'auto');
  expect(fs.readFileSync(file('settings.json'), 'utf8')).toBe(before);
});

test('Reload with a broken mcp.json keeps the old server in the next mcp-run.json; a fixed file brings the new list in', async () => {
  fs.writeFileSync(file('mcp.json'), '{oops');
  await call('reloadConnectors');
  expect((await status()).find((s) => s.name === 'echo')).toBeUndefined(); // unknown until the next init line
  await expect.poll(async () => (await status()).map((s) => s.name), { timeout: 30_000 }).toEqual([GMAIL, DRIVE]); // the claude.ai list is read again
  expect(await started()).toContain('--mcp-config');
  expect(runServers()).toEqual(['echo', 'promptling']);
  expect((await status()).find((s) => s.name === 'echo')).toMatchObject({ status: 'connected' });

  writeMcp({ echo, second: echo });
  await call('reloadConnectors');
  await started();
  expect(runServers()).toEqual(['echo', 'second', 'promptling']);

  writeMcp({ echo }); // back to one server
  await call('reloadConnectors');
  await started();
  expect(runServers()).toEqual(['echo', 'promptling']);
});

test.describe('chat box indicator', () => {
  const button = () => page.locator('#tools-button');
  const current = () => page.locator('#tools .menu-page:not(.old)'); // the outgoing page lingers while it fades
  const box = (name: string) => current().locator(`input[data-key="${name}"]`);
  const row = (id: string) => current().locator(`[data-id="${id}"]`);
  test.beforeAll(async () => {
    await call('setConnector', GMAIL, true);
    await call('setConnector', DRIVE, true);
    await call('setConnectorApproval', GMAIL, 'ask');
  });

  test('the count is web tools plus connectors on, and the menu lists them', async () => {
    await expect(button()).toHaveText('5'); // Web search, Web fetch, echo, Gmail, Drive
    await expect(button()).toHaveAttribute('aria-label', '5 tools and connectors on');
    await expect(button()).toHaveAttribute('aria-expanded', 'false');
    await button().click();
    await expect(button()).toHaveAttribute('aria-expanded', 'true');
    await expect(page.locator('#tools')).toBeVisible();
    await expect(row('nav:tools')).toContainText('2 on');
    await expect(row('nav:connectors')).toContainText('3 on');
    await row('nav:connectors').click();
    await expect(current().locator('input[role="switch"]')).toHaveCount(3);
    await expect(box(GMAIL)).toBeChecked();
    await page.keyboard.press('Escape'); // back one step first
    await expect(row('nav:connectors')).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(page.locator('#tools')).toBeHidden();
    await expect(button()).toBeFocused();
  });

  test('opening Chats closes the tools panel, so the two never overlap', async () => {
    await button().click();
    await expect(page.locator('#tools')).toBeVisible();
    await page.locator('#chats-button').click();
    await expect(page.locator('#chats')).toBeVisible();
    await expect(page.locator('#tools')).toBeHidden();
    await expect(button()).toHaveAttribute('aria-expanded', 'false');
    await page.locator('#chats-button').click(); // close the list again
    await expect(page.locator('#chats')).toBeHidden();
  });

  test('a switch in the menu changes settings.json and the count', async () => {
    await button().click();
    await row('nav:connectors').click();
    await box(GMAIL).uncheck();
    await expect.poll(() => settings().connectors[GMAIL]).toEqual({ approval: 'ask', enabled: false });
    await expect(button()).toHaveText('4');
    await expect(box(GMAIL)).not.toBeChecked();
    await row('back').click();
    await row('nav:tools').click();
    await box('webSearch').uncheck();
    await expect.poll(() => settings().tools.webSearch).toBe(false);
    await expect(button()).toHaveText('3');
    await box('webSearch').check();
    await expect.poll(() => settings().tools.webSearch).toBe(true);
    await expect(button()).toHaveText('4');
    await button().click(); // close the menu again
    await expect(page.locator('#tools')).toBeHidden();
  });

  test('a tools:set from the renderer with an unknown name or a non-boolean changes nothing', async () => {
    const before = fs.readFileSync(file('settings.json'), 'utf8');
    await page.evaluate((gmail) => {
      const pet = (window as unknown as { pet: { setToolOn: (key: unknown, on: unknown) => void } }).pet;
      pet.setToolOn('bogus', true);
      pet.setToolOn('webSearch', 'false');
      pet.setToolOn('webSearch', 1);
      pet.setToolOn('webSearch', null);
      pet.setToolOn(gmail, undefined);
      pet.setToolOn('__proto__', true);
      pet.setToolOn(['webSearch'], true);
      pet.setToolOn({}, false);
    }, GMAIL);
    await page.waitForTimeout(500); // the messages are one-way; give main time to handle them
    expect(fs.readFileSync(file('settings.json'), 'utf8')).toBe(before);
    await expect(button()).toHaveText('4');
  });

  test('with everything off the button shows 0 and still opens the menu', async () => {
    await call('setTool', 'webSearch', false);
    await call('setTool', 'webFetch', false);
    await call('setConnector', 'echo', false);
    await call('setConnector', DRIVE, false);
    await expect(button()).toHaveText('0');
    await button().click();
    await expect(row('nav:tools')).toContainText('None on');
    await call('setTool', 'webSearch', true);
    await expect(button()).toHaveText('1');
    await expect(row('nav:tools')).toContainText('1 on'); // the open menu follows
  });
});

test('Open mcp.json creates a missing file with no servers and never overwrites one', async () => {
  // Stub shell.openPath so no editor opens; it records the path it was given.
  const opened = async () =>
    app.evaluate(({}, f) => (globalThis as unknown as { __opened?: string[] }).__opened ?? [], MAIN);
  await app.evaluate(({ shell }) => {
    const g = globalThis as unknown as { __opened: string[] };
    g.__opened = [];
    (shell as unknown as { openPath: (p: string) => Promise<string> }).openPath = async (p) => (g.__opened.push(p), '');
  });
  fs.rmSync(file('mcp.json'));
  await call('openMcpJson');
  expect(JSON.parse(fs.readFileSync(file('mcp.json'), 'utf8'))).toEqual({ mcpServers: {} });
  expect(await opened()).toEqual([file('mcp.json')]);
  writeMcp({ echo });
  const kept = fs.readFileSync(file('mcp.json'), 'utf8');
  await call('openMcpJson');
  expect(fs.readFileSync(file('mcp.json'), 'utf8')).toBe(kept);
  expect(await opened()).toHaveLength(2);
});
