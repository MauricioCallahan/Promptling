import { test, expect, _electron, type ElectronApplication, type Page } from '@playwright/test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

// The + menu in the compact box with the fake claude CLI: its pages and keyboard, the switches and approval choices
// (main's "Run without asking" dialog is stubbed), each connector state, "Ask me again", an approval card and motion.
test.describe.configure({ mode: 'serial' });

const GMAIL = 'claude.ai Gmail';
const DRIVE = 'claude.ai Google Drive';
const GMAIL_TOOL = 'mcp__claude_ai_Gmail__search_threads';
const ECHO = path.resolve('e2e/fixtures/echo-mcp.js');
const URL = 'https://claude.ai/customize/connectors';
let app: ElectronApplication;
let page: Page;
let profile: string;

const file = (name: string) => path.join(profile, name);
const settingsText = () => fs.readFileSync(file('settings.json'), 'utf8');
const settings = () => JSON.parse(settingsText());
const writeMcp = (servers: object) => fs.writeFileSync(file('mcp.json'), JSON.stringify({ mcpServers: servers }));
const mode = () => page.evaluate(() => document.body.dataset.mode);
const plus = () => page.locator('#plus');
const menu = () => page.locator('#tools');
const current = () => page.locator('#tools .menu-page:not(.old)'); // the outgoing page lingers while it fades
const row = (id: string) => current().locator(`[data-id="${id}"]`);
const toggle = (key: string) => current().locator(`input[data-key="${key}"]`);
const choice = (label: string) => current().locator('label.choice', { hasText: label });
const radio = (key: string) => current().locator(`[data-id="choice:${key}"]`);
const notice = () => current().locator('.notice');
const card = () => page.locator('#approval');

// The button of main's dialog that is "pressed" next; every call is recorded.
const answerDialog = (response: number) =>
  app.evaluate(({ dialog }, r) => {
    const g = globalThis as any;
    g.__dialogs ??= [];
    dialog.showMessageBox = (async (...args: any[]) => {
      g.__dialogs.push(args[args.length - 1]);
      return { response: r, checkboxChecked: false };
    }) as typeof dialog.showMessageBox;
  }, response);
const dialogs = () => app.evaluate(() => ((globalThis as any).__dialogs ?? []) as { buttons: string[]; detail: string }[]);

async function toChat(): Promise<void> {
  const m = await mode();
  if (m === 'finished') await page.click('#card-reply');
  else if (m !== 'chat') await page.click('#ask');
  await expect.poll(mode).toBe('chat');
}
// The reply has ended and, if the stage pill was up, it has left.
async function idle(): Promise<void> {
  await expect(page.locator('#send')).toHaveText('Send', { timeout: 30_000 });
  await expect.poll(mode).not.toBe('working');
}
async function send(text: string): Promise<void> {
  await toChat();
  await page.fill('#input', text);
  await page.press('#input', 'Enter');
}
async function openMenu(): Promise<void> {
  await toChat();
  await plus().click();
  await expect(menu()).toBeVisible();
}
async function openConnectors(): Promise<void> {
  await openMenu();
  await row('nav:connectors').click();
}
async function closeMenu(): Promise<void> {
  await plus().click();
  await expect(menu()).toBeHidden();
}

test.beforeAll(async () => {
  profile = fs.mkdtempSync(path.join(os.tmpdir(), 'promptling-e2e-'));
  fs.writeFileSync(file('settings.json'), JSON.stringify({ ui: { compact: true } }));
  // "missing-command" is the server the fake claude reports as failed.
  writeMcp({ echo: { command: 'node', args: [ECHO] }, broken: { command: 'missing-command' } });
  const env = {
    ...process.env,
    PROMPTLING_CLAUDE: path.join(__dirname, 'fixtures', 'fake-claude.cmd'),
    PROMPTLING_HOOKS_DEFAULT: 'off',
    FAKE_CLAUDE_AI: `${GMAIL},${DRIVE}`,
    FAKE_CLAUDE_AI_NEEDS_AUTH: DRIVE,
  };
  delete (env as NodeJS.ProcessEnv).PROMPTLING_BRIDGE;
  delete (env as NodeJS.ProcessEnv).ELECTRON_RUN_AS_NODE; // set when run from inside VS Code; the app itself must start as Electron
  delete (env as NodeJS.ProcessEnv).MCP_CONNECTION_NONBLOCKING;
  app = await _electron.launch({ args: ['.', `--user-data-dir=${profile}`], env });
  page = await app.firstWindow();
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await expect.poll(mode).toBe('collapsed');
  await answerDialog(1); // Cancel, unless a test says otherwise
  await send('/args'); // the init line gives every server its status
  await idle();
});
test.afterAll(async () => {
  await app?.close();
  fs.rmSync(profile, { recursive: true, force: true });
});

test('+ opens the menu and the header button still opens All chats', async () => {
  await openMenu();
  await expect(plus()).toHaveAttribute('aria-expanded', 'true');
  await expect(row('nav:tools')).toContainText('2 on');
  await expect(row('nav:connectors')).toBeVisible();
  await expect(row('action:reset-chat')).toHaveCount(0);
  await closeMenu();
  await page.click('#head-chats');
  await expect.poll(mode).toBe('chats');
  await page.keyboard.press('Escape');
  await expect.poll(mode).not.toBe('chats');
});

test('pages open and go back with focus; Esc, + and a click on the messages close the menu', async () => {
  await openMenu();
  for (const id of ['nav:tools', 'nav:connectors']) {
    await row(id).click();
    await expect(row('back')).toBeFocused();
    await row('back').click();
    await expect(row(id)).toBeFocused();
  }
  await row('nav:connectors').click();
  await row(`open:${GMAIL}`).click();
  await expect(row('back')).toContainText('Gmail');
  await page.keyboard.press('Escape'); // one step at a time
  await expect(row(`open:${GMAIL}`)).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(row('nav:connectors')).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(menu()).toBeHidden();
  await expect(plus()).toBeFocused();
  expect(await mode()).toBe('chat'); // that Esc did not also collapse the box

  await openMenu();
  await closeMenu();
  await openMenu();
  await page.locator('#messages').click({ position: { x: 330, y: 8 } });
  await expect(menu()).toBeHidden();
  await expect(plus()).toHaveAttribute('aria-expanded', 'false');
});

test('a switch changes settings.json and the count', async () => {
  await openMenu();
  await row('nav:tools').click();
  await toggle('webSearch').uncheck();
  await expect.poll(() => settings().tools?.webSearch).toBe(false);
  await row('back').click();
  await expect(row('nav:tools')).toContainText('1 on');
  await row('nav:tools').click();
  await toggle('webSearch').check();
  await expect.poll(() => settings().tools.webSearch).toBe(true);
  await closeMenu();
});

test('Deny saves with no dialog; Run without asking saves only after a yes', async () => {
  await openConnectors();
  await row(`open:${GMAIL}`).click();
  await expect(radio('ask')).toBeChecked();

  await choice('Deny').click();
  await expect.poll(() => settings().connectors?.[GMAIL]).toEqual({ approval: 'deny' });
  await expect(radio('deny')).toBeChecked();
  expect(await dialogs()).toHaveLength(0);

  await choice('Ask first').click();
  await expect.poll(() => settings().connectors[GMAIL]).toEqual({ approval: 'ask' });

  const before = settingsText();
  await choice('Run without asking').click();
  await expect.poll(async () => (await dialogs()).length).toBe(1);
  expect((await dialogs())[0].buttons).toEqual(['Run without asking', 'Cancel']);
  await expect(radio('ask')).toBeChecked(); // the tick goes back
  await expect(radio('auto')).not.toBeChecked();
  expect(settingsText()).toBe(before);
  await expect(menu()).toBeVisible();

  await answerDialog(0);
  await choice('Run without asking').click();
  await expect.poll(() => settings().connectors[GMAIL]).toEqual({ approval: 'auto' });
  await expect(radio('auto')).toBeChecked();
  expect(await dialogs()).toHaveLength(2);
  await answerDialog(1);
  await choice('Ask first').click();
  await expect.poll(() => settings().connectors[GMAIL]).toEqual({ approval: 'ask' });
  await closeMenu();
});

// What the blur handler and the IPC handlers see cannot be done by clicking: a blur and a second window are sent by hand.
const blurBox = () => app.evaluate(({ BrowserWindow }) => void BrowserWindow.getAllWindows().find((w) => w.webContents.getURL().endsWith('index.html'))!.emit('blur'));
const sendAs = (from: 'index.html' | 'pet.html', channel: string, ...args: unknown[]) =>
  app.evaluate(({ BrowserWindow, ipcMain }, m) => {
    const w = BrowserWindow.getAllWindows().find((x) => x.webContents.getURL().endsWith(m.from))!;
    ipcMain.emit(m.channel, { sender: w.webContents }, ...m.args);
  }, { from, channel, args });

test('arrows move between the approval choices without picking one; Space and Enter pick', async () => {
  await openConnectors();
  await row(`open:${GMAIL}`).click();
  const before = settingsText();
  const asked = (await dialogs()).length;
  await radio('ask').focus();
  await page.keyboard.press('ArrowDown');
  await expect(radio('auto')).toBeFocused();
  await page.keyboard.press('ArrowDown');
  await expect(radio('deny')).toBeFocused();
  await page.keyboard.press('ArrowDown'); // wraps round
  await expect(radio('ask')).toBeFocused();
  await page.keyboard.press('ArrowUp');
  await expect(radio('deny')).toBeFocused();
  await expect(radio('ask')).toBeChecked();
  expect(settingsText()).toBe(before);
  expect(await dialogs()).toHaveLength(asked);

  await page.keyboard.press('Space');
  await expect.poll(() => settings().connectors[GMAIL]).toEqual({ approval: 'deny' });
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  await expect.poll(() => settings().connectors[GMAIL]).toEqual({ approval: 'ask' });
  expect(await dialogs()).toHaveLength(asked);
  await closeMenu();
});

test('a long name can be read by hovering it', async () => {
  await openConnectors();
  await expect(current().locator('.name', { hasText: 'broken' })).toHaveAttribute('title', 'broken');
  await row('open:broken').click();
  await expect(row('back').locator('.label')).toHaveAttribute('title', 'broken');
  await closeMenu();
});

test('a press just beside a connector switch still flips it', async () => {
  const before = settingsText();
  await openConnectors();
  const at = (await toggle(GMAIL).boundingBox())!;
  await page.mouse.click(at.x + at.width / 2, at.y - 8); // above the drawn switch, inside its 40px target
  await expect.poll(() => settings().connectors?.[GMAIL]?.enabled).toBe(false);
  await page.mouse.click(at.x - 3, at.y + at.height / 2); // left of it: the switch, not the name next to it
  await expect.poll(() => settings().connectors[GMAIL].enabled).toBe(true);
  await expect(row(`open:${GMAIL}`)).toBeVisible();
  await closeMenu();
  fs.writeFileSync(file('settings.json'), before); // the later tests compare whole entries
});

test('the box stays open while the Run without asking dialog is up', async () => {
  await app.evaluate(({ dialog }) => {
    dialog.showMessageBox = (() => new Promise((done) => ((globalThis as any).__answer = done))) as typeof dialog.showMessageBox;
  });
  await openConnectors();
  await row(`open:${GMAIL}`).click();
  await choice('Run without asking').click();
  await expect.poll(() => app.evaluate(() => !!(globalThis as any).__answer)).toBe(true);
  await blurBox(); // the dialog takes the focus
  await page.waitForTimeout(500);
  expect(await mode()).toBe('chat');
  await expect(menu()).toBeVisible();
  await app.evaluate(() => (globalThis as any).__answer({ response: 1, checkboxChecked: false }));
  await expect(radio('ask')).toBeChecked();
  await answerDialog(1);
  await blurBox(); // with no dialog up, the box collapses as before
  await expect.poll(mode).toBe('collapsed');
});

test('a choice sent by another window is ignored', async () => {
  const before = settingsText();
  await sendAs('pet.html', 'tools:set', 'webSearch', false);
  await sendAs('pet.html', 'tools:approval', GMAIL, 'deny');
  await page.waitForTimeout(500);
  expect(settingsText()).toBe(before);
  // The same messages from the box do change it.
  await sendAs('index.html', 'tools:set', 'webSearch', false);
  await expect.poll(() => settings().tools?.webSearch).toBe(false);
  await sendAs('index.html', 'tools:approval', GMAIL, 'deny');
  await expect.poll(() => settings().connectors?.[GMAIL]).toEqual({ approval: 'deny' });
  await sendAs('index.html', 'tools:set', 'webSearch', true);
  await sendAs('index.html', 'tools:approval', GMAIL, 'ask');
  await expect.poll(() => [settings().tools.webSearch, settings().connectors[GMAIL].approval]).toEqual([true, 'ask']);
});

test('Reload on a connector\'s own page stays on it', async () => {
  await openConnectors();
  await row(`open:${DRIVE}`).click();
  await page.evaluate(() => {
    const pages: string[] = [];
    (window as any).__pages = pages;
    const tools = document.getElementById('tools')!;
    new MutationObserver(() => pages.push(...[...tools.querySelectorAll<HTMLElement>('.menu-page')].map((p) => p.dataset.page!))).observe(tools, { childList: true, subtree: true });
  });
  await row('action:reload').click();
  await page.waitForTimeout(2000); // the list is read again
  await expect(row('back')).toContainText('Google Drive');
  await expect(current().locator('input[type="radio"]')).toHaveCount(3); // the list says connected: updated in place
  expect(await page.evaluate(() => (window as any).__pages)).not.toContain('connectors');
  await closeMenu();
  await send('/args'); // the reload cleared the sign-in status; a reply brings it back
  await idle();
});

test('connector states: the list words, the first menu, sign-in, could not connect and off', async () => {
  await openMenu();
  await expect(row('nav:connectors')).toContainText('1 needs sign-in');
  await row('nav:connectors').click();
  const item = (key: string) => current().locator('.item', { has: page.locator(`[data-id="open:${key}"]`) });
  await expect(item(DRIVE)).toContainText('Needs sign-in on claude.ai');
  await expect(item('broken')).toContainText('Could not connect');
  await expect(item(GMAIL)).toContainText('Ask first');

  await row(`open:${DRIVE}`).click();
  await expect(notice()).toHaveText('Google Drive needs you to sign in on claude.ai. Then press Reload connectors.');
  await expect(current().locator('a', { hasText: 'Sign in on claude.ai' })).toHaveAttribute('href', URL);
  await expect(row('action:reload')).toBeVisible();
  await expect(current().locator('input[type="radio"]')).toHaveCount(0);

  await toggle(DRIVE).uncheck(); // off: the choices, greyed out
  await expect(current().locator('input[type="radio"]')).toHaveCount(3);
  for (const key of ['ask', 'auto', 'deny']) await expect(radio(key)).toBeDisabled();
  await row('back').click();
  await expect(item(DRIVE)).toContainText('Off');
  await row('back').click();
  await expect(row('nav:connectors')).toContainText("1 can't connect");

  await row('nav:connectors').click();
  await row('open:broken').click();
  await expect(notice()).toHaveText('Promptling could not connect to broken. Press Reload connectors, or check its entry in mcp.json.');
  await expect(current().locator('input[type="radio"]')).toHaveCount(0);
  await toggle('broken').uncheck();
  await row('back').click();
  await row('back').click();
  await expect(row('nav:connectors')).toContainText('2 on');
  await closeMenu();
});

test('Add connectors opens claude.ai in the browser, and Reload shows Checking and then the list', async () => {
  await app.evaluate(({ shell }) => {
    const opened: string[] = [];
    (globalThis as any).__opened = opened;
    shell.openExternal = async (url: string) => void opened.push(url);
  });
  await openConnectors();
  const add = current().locator('a', { hasText: 'Add connectors on claude.ai' });
  await expect(add).toHaveAttribute('href', URL);
  await add.click({ noWaitAfter: true });
  await expect.poll(() => app.evaluate(() => (globalThis as any).__opened)).toEqual([URL]);

  // The reading takes a moment only, so every text the menu shows is kept.
  await page.evaluate(() => {
    const seen: string[] = [];
    (window as any).__seen = seen;
    new MutationObserver(() => seen.push(document.getElementById('tools')!.textContent ?? '')).observe(document.getElementById('tools')!, { childList: true, subtree: true, characterData: true });
  });
  await row('action:reload').click();
  await expect.poll(() => page.evaluate(() => (window as any).__seen.some((t: string) => t.includes('Checking your connectors…')))).toBe(true);
  await expect(row(`open:${GMAIL}`)).toBeVisible();
  await expect(notice()).toHaveCount(0);
  await closeMenu();
});

test('Ask me again shows after Allow for this chat, and brings the card back', async () => {
  await send(`/approve ${GMAIL_TOOL}`);
  await card().locator('[data-answer="chat"]').click();
  await idle();
  await sendAs('pet.html', 'tools:action', 'reset-chat'); // from another window: the row below must still be there
  await page.waitForTimeout(500);
  await openMenu();
  await row('action:reset-chat').click();
  await expect(row('action:reset-chat')).toHaveCount(0);
  await closeMenu();
  await send(`/approve ${GMAIL_TOOL}`);
  await expect(card()).toBeVisible();
  await card().locator('[data-answer="once"]').click();
  await idle();
});

test('an approval card closes an open menu and can be answered', async () => {
  await toChat();
  await page.fill('#input', `/approve ${GMAIL_TOOL}`);
  // A click the moment the card shows, as one meant for the menu row under it would be. Sent from inside the page: a
  // driven click can take longer than the half second the card ignores clicks for.
  await page.evaluate(() => {
    const approval = document.getElementById('approval')!;
    const seen = new MutationObserver(() => {
      if (approval.hidden) return;
      seen.disconnect();
      approval.querySelector('[data-answer="once"]')!.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 1 }));
    });
    seen.observe(approval, { attributes: true, attributeFilter: ['hidden'] });
  });
  // Sent and opened in one go, so the menu is up before the card can arrive.
  const opened = await page.evaluate(() => {
    (document.getElementById('form') as HTMLFormElement).requestSubmit();
    document.getElementById('plus')!.click();
    return !document.getElementById('tools')!.hidden;
  });
  expect(opened).toBe(true);
  await expect(card()).toBeVisible();
  await expect(menu()).toBeHidden();
  await page.waitForTimeout(600);
  await expect(card()).toBeVisible(); // the early click answered nothing
  await card().locator('[data-answer="once"]').click();
  await expect(page.locator('#messages .msg.claude').last().locator('.part')).toHaveText(`${GMAIL_TOOL}: ran`);
  await idle();
});

test('with motion on the card animates open and ends at the page\'s size; with reduced motion nothing moves', async () => {
  const animations = () => page.evaluate(() => document.getElementById('tools')!.getAnimations({ subtree: true }).length);
  await toChat();
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  const frames = await page.evaluate(() => {
    document.getElementById('plus')!.click();
    return document.getElementById('tools')!.getAnimations().flatMap((a) => (a.effect as KeyframeEffect).getKeyframes().map((k) => k.transform));
  });
  expect(frames).toContain('translateY(8px)');
  await expect.poll(animations).toBe(0);
  await row('nav:tools').click();
  await expect(menu().locator('.menu-page')).toHaveCount(1); // the old page has left
  await expect.poll(animations).toBe(0);
  // The card is its page plus 6px padding and a 1px border on each side.
  expect(await menu().evaluate((el) => (el as HTMLElement).offsetHeight - (el.querySelector('.menu-page') as HTMLElement).offsetHeight)).toBe(14);
  await closeMenu();

  await page.emulateMedia({ reducedMotion: 'reduce' });
  await plus().click();
  expect(await animations()).toBe(0);
  await row('nav:tools').click();
  expect(await menu().locator('.menu-page').count()).toBe(1); // at once
  expect(await animations()).toBe(0);
  await plus().click();
  expect(await menu().isHidden()).toBe(true); // no fade to wait for
});

test('bad values from the box change nothing', async () => {
  const before = settingsText();
  const asked = (await dialogs()).length;
  await page.evaluate((gmail) => {
    const pet = (window as any).pet;
    pet.setToolOn('nope', false);
    pet.setToolOn(gmail, 'false');
    pet.setToolApproval('nope', 'auto');
    pet.setToolApproval('__proto__', 'deny');
    pet.setToolApproval(gmail, 'always');
    pet.setToolApproval(gmail, true);
    pet.toolsAction('quit');
    pet.toolsAction(42);
  }, GMAIL);
  await page.waitForTimeout(500); // the messages are one-way; give main time to handle them
  expect(settingsText()).toBe(before);
  expect(await dialogs()).toHaveLength(asked);
});

test('going back to a connector far down a long list scrolls to its row', async () => {
  writeMcp(Object.fromEntries(Array.from({ length: 8 }, (_, i) => [`server${i}`, { command: 'node', args: [ECHO] }])));
  await openConnectors();
  await row('action:reload').click();
  await row('open:server7').click();
  await page.keyboard.press('Escape');
  await expect(row('open:server7')).toBeFocused();
  await expect(row('open:server7')).toBeInViewport({ ratio: 1 });
  await closeMenu();
});

test('with no connectors, or a list that cannot be read, the page says so', async () => {
  writeMcp({});
  await app.evaluate(() => void (process.env.FAKE_CLAUDE_AI = ''));
  await openConnectors();
  await row('action:reload').click();
  await expect(notice()).toHaveText('No connectors on your Claude account yet.');
  await expect(current().locator('a', { hasText: 'Add connectors on claude.ai' })).toBeVisible();

  fs.writeFileSync(file('list-fails'), '');
  await app.evaluate(({}, f) => void (process.env.FAKE_CLAUDE_AI_LIST_FAIL = f), file('list-fails'));
  await row('action:reload').click();
  await expect(notice()).toHaveText('Could not read your connectors.');
  await expect(row('action:reload')).toBeVisible();
});
