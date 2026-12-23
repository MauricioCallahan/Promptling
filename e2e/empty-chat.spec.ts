import { test, expect, _electron, type ElectronApplication, type Page } from '@playwright/test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

// Smoke test of the empty chat as the starting point, in compact mode with the fake claude CLI: New chat opens the chat
// box with its suggestions, the reply streams there, Esc while it works shows the stage pill and then the card, and the
// card's Reply opens the chat box again. Reduced motion is on, so modes switch at once.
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
const input = () => page.locator('#input');
const msgs = () => page.locator('#messages .msg');

test('New chat on the pill opens the chat box with the empty chat and three suggestions', async () => {
  await page.click('#new-chat');
  expect(await mode()).toBe('chat');
  await expect(page.locator('#messages .empty')).toBeVisible();
  await expect(page.locator('#messages .starter')).toHaveCount(3);
  await expect(msgs()).toHaveCount(0);
  await expect(input()).toHaveAttribute('placeholder', 'Ask Promptling…');
});

test('a suggestion is sent as typed and the reply lands in the chat box', async () => {
  const starter = page.locator('#messages .starter').first();
  const text = (await starter.textContent())!;
  await starter.click();
  await expect(page.locator('#messages .msg.user')).toHaveText(text);
  await expect(page.locator('#messages .msg.claude')).toContainText(`fresh: ${text}`, { timeout: 30_000 });
  await expect(page.locator('#send')).toHaveText('Send');
  await expect(page.locator('#messages .empty')).toHaveCount(0);
  await expect(input()).toHaveAttribute('placeholder', 'Reply…');
  expect(await mode()).toBe('chat');
});

test('Esc while a reply runs shows the stage pill, and the reply ends on the card', async () => {
  await input().fill('/stages'); // slow enough on the fake CLI to leave the box while it runs
  await input().press('Enter');
  await expect(page.locator('#send')).toHaveText('Stop');
  await expect(page.locator('#chat-stage')).toBeVisible(); // the stage line in the box
  await page.keyboard.press('Escape');
  await expect.poll(mode).toBe('working');
  await expect.poll(mode, { timeout: 30_000 }).toBe('finished');
  await expect(page.locator('#card-body')).toContainText('Sunny');
  await expect(page.locator('#card-view')).toHaveCount(0);
});

test('Reply on the card opens the chat box with both turns, and Esc when idle shows the pill', async () => {
  await page.click('#card-reply');
  expect(await mode()).toBe('chat');
  await expect(input()).toBeFocused();
  await expect(msgs()).toHaveCount(4);
  await expect(msgs().first()).toBeVisible();
  await expect(msgs().last()).toContainText('Sunny');
  await page.keyboard.press('Escape');
  await expect.poll(mode).toBe('collapsed');
});

test('Collapse while a reply runs shows the stage pill, and the reply ends on the card', async () => {
  await page.click('#new-chat');
  await input().fill('/stages');
  await input().press('Enter');
  await expect(page.locator('#send')).toHaveText('Stop');
  await page.click('#head-collapse');
  await expect.poll(mode).toBe('working');
  await expect.poll(mode, { timeout: 30_000 }).toBe('finished');
  await expect(page.locator('#card-body')).toContainText('Sunny');
});

test('a click outside while a reply runs shows the stage pill, and the reply ends on the card', async () => {
  await page.click('#card-reply');
  await input().fill('/stages');
  await input().press('Enter');
  await expect(page.locator('#send')).toHaveText('Stop');
  // What a click outside the box does (main's blur handler); real focus changes are flaky under xvfb.
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((w) => w.webContents.getURL().endsWith('index.html'))!.emit('blur'));
  await expect.poll(mode).toBe('working');
  await expect.poll(mode, { timeout: 30_000 }).toBe('finished');
  await expect(page.locator('#card-body')).toContainText('Sunny');
});

test('New chat while a reply runs stops it, and a message sent at once gets its own reply in the new chat', async () => {
  await page.click('#card-reply');
  await input().fill('/stages');
  await input().press('Enter');
  await expect(page.locator('#chat-stage')).toBeVisible();
  // The hotkey's New chat, then a send before main has finished ending the stopped reply.
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((w) => w.webContents.getURL().endsWith('index.html'))!.webContents.send('chat:compose'));
  await expect(page.locator('#messages .empty')).toBeVisible();
  await expect(msgs()).toHaveCount(0);
  await input().fill('right after');
  await input().press('Enter');
  await expect(page.locator('#messages .msg.claude')).toContainText('fresh: right after', { timeout: 30_000 });
  await expect(page.locator('#send')).toHaveText('Send');
  await expect(msgs()).toHaveCount(2);
  await expect(page.locator('#messages')).not.toContainText('Sunny'); // nothing of the stopped reply
});
