import { test, expect, _electron, type ElectronApplication, type Page } from '@playwright/test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

// The Reply loop in the compact box, with the fake claude CLI: send, card, Reply, send, card, all in one chat.
test.describe.configure({ mode: 'serial' });

let app: ElectronApplication;
let page: Page;
let profile: string;

type Pet = { listChats(): Promise<{ id: string }[]>; loadChat(id: string): Promise<{ role: string; text: string }[]> };

test.beforeAll(async () => {
  profile = fs.mkdtempSync(path.join(os.tmpdir(), 'promptling-e2e-'));
  fs.writeFileSync(path.join(profile, 'settings.json'), JSON.stringify({ ui: { compact: true } }));
  const env = { ...process.env, PROMPTLING_CLAUDE: process.env.FAKE_CLAUDE_PATH ?? path.join(__dirname, 'fixtures', 'fake-claude.cmd') };
  delete (env as NodeJS.ProcessEnv).PROMPTLING_BRIDGE;
  app = await _electron.launch({ args: ['.', `--user-data-dir=${profile}`], env });
  page = await app.firstWindow();
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await expect.poll(() => page.evaluate(() => document.body.dataset.mode)).toBe('collapsed');
});
test.afterAll(async () => {
  await app?.close();
  fs.rmSync(profile, { recursive: true, force: true });
});

const mode = () => page.evaluate(() => document.body.dataset.mode);
const body = () => page.locator('#card-body');
const send = async (text: string) => {
  await page.fill('#input', text);
  await page.press('#input', 'Enter');
};
const boxState = () =>
  app.evaluate(({ BrowserWindow }) => {
    const box = BrowserWindow.getAllWindows().find((w) => w.webContents.getURL().endsWith('index.html'))!;
    return { visible: box.isVisible(), focused: box.isFocused() };
  });
const hotkey = () => app.evaluate(({}, f) => process.mainModule!.require(f).onHotkey(), path.resolve('dist/main/main.js'));

test('Reply sends into the same chat: the card shows only the second reply, and the chat holds four messages', async () => {
  await page.click('#new-chat');
  await send('first');
  await expect.poll(mode, { timeout: 30_000 }).toBe('finished');
  await expect(body()).toContainText('fresh: first');

  await page.click('#card-reply');
  await expect.poll(mode).toBe('compose');
  await expect(page.locator('#input')).toHaveAttribute('placeholder', 'Reply…');
  await expect(page.locator('#input')).toBeFocused();

  await send('second');
  await expect.poll(mode, { timeout: 30_000 }).toBe('finished');
  await expect(body()).toContainText('resumed 11111111-2222-4333-8444-555555555555: second'); // the fake CLI's first session id
  await expect(body()).toContainText('second');
  await expect(body()).not.toContainText('first');

  const chats = await page.evaluate(() => (window as unknown as { pet: Pet }).pet.listChats());
  expect(chats).toHaveLength(1);
  const msgs = await page.evaluate((id) => (window as unknown as { pet: Pet }).pet.loadChat(id), chats[0].id);
  expect(msgs).toHaveLength(4);
  expect(msgs.map((m) => m.role)).toEqual(['user', 'claude', 'user', 'claude']);
});

test('Esc from Reply goes back to the card, and Reply shows the typed text again', async () => {
  await page.click('#card-reply');
  await expect.poll(mode).toBe('compose');
  await page.fill('#input', 'draft');
  await page.keyboard.press('Escape');
  await expect.poll(mode).toBe('finished');
  await page.click('#card-reply');
  await expect.poll(mode).toBe('compose');
  await expect(page.locator('#input')).toHaveValue('draft');
});

test('with animations on, Reply still puts the cursor in the input once the card has shrunk', async () => {
  await page.keyboard.press('Escape'); // back to the card
  await expect.poll(mode).toBe('finished');
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.click('#card-reply');
  await expect.poll(mode).toBe('compose');
  await expect(page.locator('#input')).toBeFocused();
  await page.emulateMedia({ reducedMotion: 'reduce' });
});

test('the hotkey on the focused card opens Reply, and again hides the box', async () => {
  await page.keyboard.press('Escape'); // back to the card
  await expect.poll(mode).toBe('finished');
  await page.locator('#card-reply').focus();
  if (!(await boxState()).focused) await hotkey(); // the first press only brings the box forward
  await hotkey();
  await expect.poll(mode).toBe('compose');
  await expect(page.locator('#input')).toHaveAttribute('placeholder', 'Reply…');
  await hotkey();
  await expect.poll(async () => (await boxState()).visible).toBe(false);
});
