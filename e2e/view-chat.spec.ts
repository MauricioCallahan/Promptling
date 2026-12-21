import { test, expect, _electron, type ElectronApplication, type Page } from '@playwright/test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

// View chat and All chats in the compact box, with the fake claude CLI: three turns through Reply, the whole chat in
// View chat (at most 400 + 24 tall), replies sent from there, the list with previews and search, and the ready bell.
// Reduced motion is on, so modes switch at once.
test.describe.configure({ mode: 'serial' });

let app: ElectronApplication;
let page: Page;
let profile: string;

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
const boxHeight = () =>
  app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((w) => w.webContents.getURL().endsWith('index.html'))!.getBounds().height);
const send = async (text: string) => {
  await page.fill('#input', text);
  await page.press('#input', 'Enter');
};
const msgs = () => page.locator('#messages .msg');

test('three turns through Reply: the card shows only the third reply, View chat all six messages within 400 + 24', async () => {
  await page.click('#new-chat');
  await send('first');
  await expect.poll(mode, { timeout: 30_000 }).toBe('finished');
  await page.click('#card-reply');
  await send('second');
  await expect.poll(mode, { timeout: 30_000 }).toBe('finished');
  await page.click('#card-reply');
  await send('third');
  await expect.poll(mode, { timeout: 30_000 }).toBe('finished');
  await expect(body()).toContainText('third');
  await expect(body()).not.toContainText('second');

  await page.click('#card-view');
  expect(await mode()).toBe('chat');
  await expect(msgs()).toHaveCount(6);
  await expect(page.locator('#chat-title')).toHaveText('first');
  await expect(page.locator('#input')).toHaveAttribute('placeholder', 'Reply…');
  expect(await boxHeight()).toBeLessThanOrEqual(400 + 24);
});

test('a reply sent in View chat stays in chat; Esc then shows the card with the newest reply', async () => {
  await send('fourth');
  expect(await mode()).toBe('chat');
  await expect(page.locator('#send')).toHaveText('Send', { timeout: 30_000 });
  await expect(msgs()).toHaveCount(8);
  expect(await mode()).toBe('chat');
  await page.keyboard.press('Escape');
  await expect.poll(mode).toBe('finished');
  await expect(body()).toContainText('fourth');
  await expect(page.locator('#card-reply')).toBeEnabled();
});

test('Esc during a streaming reply shows the previous card with Reply dulled; it fills in when the reply ends', async () => {
  await page.click('#card-view');
  await send('/tool streaming');
  await expect(page.locator('#send')).toHaveText('Stop');
  await page.keyboard.press('Escape');
  await expect.poll(mode).toBe('finished');
  await expect(body()).toContainText('fourth');
  await expect(page.locator('#card-reply')).toBeDisabled();
  await expect(page.locator('#send')).toHaveText('Send', { timeout: 30_000 });
  await expect(body()).toContainText('Sunny');
  await expect(page.locator('#card-reply')).toBeEnabled();
});

test('the list button opens All chats with the chat under Today and its preview; search narrows; picking opens View chat', async () => {
  await page.click('#card-view');
  await page.click('#head-chats');
  expect(await mode()).toBe('chats');
  expect(await boxHeight()).toBeLessThanOrEqual(400 + 24);
  await expect(page.locator('#chat-list li.group')).toHaveText(['Today']);
  const row = page.locator('#chat-list li[data-id]');
  await expect(row).toHaveCount(1);
  await expect(row.locator('.title')).toHaveText('first');
  await expect(row.locator('.preview')).not.toHaveText('');

  await page.fill('#search', 'zzz-no-match');
  await expect(page.locator('#chat-list li.empty')).toHaveText('No matching chats.');
  await page.fill('#search', 'first');
  await expect(page.locator('#chat-list li.group')).toHaveText(['Results']);
  await expect(row).toHaveCount(1);

  await row.locator('button.open').click();
  await expect.poll(mode).toBe('chat');
  await expect(msgs().first()).toHaveText('first');
  await page.click('#head-chats'); // All chats goes back to the list
  expect(await mode()).toBe('chats');
});

test('a reply that ends while collapsed shows bell-dot on the pill, and clicking it opens the card', async () => {
  await page.click('#chat-list li[data-id] button.open'); // the list from the last test: reopening a saved chat has no card yet
  await expect.poll(mode).toBe('chat');
  await send('/tool dot');
  await expect(page.locator('#send')).toHaveText('Stop');
  await page.keyboard.press('Escape'); // no card to go back to: the pill, while the reply runs on
  await expect.poll(mode).toBe('collapsed');
  await expect(page.locator('#alert-bell[data-kind="ready"]')).toBeVisible({ timeout: 30_000 });
  await page.click('#alert-bell');
  await expect.poll(mode).toBe('finished');
  await expect(body()).toContainText('Sunny');
  await expect(page.locator('#alert-bell')).toBeHidden();
});
