import { test, expect, _electron, type ElectronApplication, type Page } from '@playwright/test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

// The chat box and All chats in compact mode, with the fake claude CLI: three turns through Reply, the whole chat in
// the chat box (at most 400 tall), replies that end there, the list with previews and search, and the ready bell.
// Reduced motion is on, so modes switch at once.
test.describe.configure({ mode: 'serial' });

let app: ElectronApplication;
let page: Page;
let profile: string;

test.beforeAll(async () => {
  profile = fs.mkdtempSync(path.join(os.tmpdir(), 'promptling-e2e-'));
  fs.writeFileSync(path.join(profile, 'settings.json'), JSON.stringify({ ui: { compact: true }, pet: { enabled: false } })); // with the pet shown, the ready alert goes to it, not the bell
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
// The compact window never resizes (384 x 424); the chat box and All chats are drawn in it as #box, at most 400 tall.
const boxHeight = () => page.evaluate(() => document.getElementById('box')!.getBoundingClientRect().height);
// Windows rounds window bounds at 125%, 150%... scaling (the window can read 425 high), so allow a pixel.
const PX_TOLERANCE = 1;
const expectFixedWindow = async () => {
  const b = await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((w) => w.webContents.getURL().endsWith('index.html'))!.getBounds());
  expect(Math.abs(b.width - 384)).toBeLessThanOrEqual(PX_TOLERANCE);
  expect(Math.abs(b.height - 424)).toBeLessThanOrEqual(PX_TOLERANCE);
};
const send = async (text: string) => {
  await page.fill('#input', text);
  await page.press('#input', 'Enter');
};
// Send and leave the chat box while the reply runs, so it ends on the card.
const sendToCard = async (text: string) => {
  await send(text);
  await page.keyboard.press('Escape');
  await expect.poll(mode, { timeout: 30_000 }).toBe('finished');
};
const msgs = () => page.locator('#messages .msg');

test('three turns through Reply: the card shows only the third reply, the chat box all six messages within 400, in the fixed 384 x 424 window', async () => {
  await page.click('#ask');
  await sendToCard('first');
  await page.click('#card-reply');
  await sendToCard('second');
  await page.click('#card-reply');
  await sendToCard('third');
  await expect(body()).toContainText('third');
  await expect(body()).not.toContainText('second');

  await page.click('#card-reply');
  expect(await mode()).toBe('chat');
  await expect(msgs()).toHaveCount(6);
  await expect(page.locator('#chat-title')).toHaveText('first');
  await expect(page.locator('#input')).toHaveAttribute('placeholder', 'Reply…');
  expect(await boxHeight()).toBeLessThanOrEqual(400);
  await expectFixedWindow();
});

test('a reply sent in the chat box stays there and fills no card; Esc then shows the pill', async () => {
  await send('fourth');
  expect(await mode()).toBe('chat');
  await expect(page.locator('#send')).toHaveText('Send', { timeout: 30_000 });
  await expect(msgs()).toHaveCount(8);
  expect(await mode()).toBe('chat');
  // Your messages are on the right, Claude's replies on the left.
  const off = await page.evaluate(() => {
    const m = document.getElementById('messages')!;
    const s = getComputedStyle(m);
    const edge = m.getBoundingClientRect().left + m.clientLeft;
    const user = m.querySelector('.msg.user')!.getBoundingClientRect();
    const claude = m.querySelector('.msg.claude')!.getBoundingClientRect();
    return { user: Math.abs(user.right - (edge + m.clientWidth - parseFloat(s.paddingRight))), claude: Math.abs(claude.left - (edge + parseFloat(s.paddingLeft))) };
  });
  expect(off.user).toBeLessThanOrEqual(1);
  expect(off.claude).toBeLessThanOrEqual(1);
  await page.keyboard.press('Escape');
  await expect.poll(mode).toBe('collapsed');
  await expect(page.locator('#alert-bell')).toBeHidden();
});

test('Esc during a streaming reply shows the stage pill; the reply ends on the card with Reply ready', async () => {
  await page.click('#ask');
  await page.click('#messages .all-chats-link');
  await page.click('#chat-list li[data-id] button.open');
  await expect.poll(mode).toBe('chat');
  await send('/tool streaming');
  await expect(page.locator('#send')).toHaveText('Stop');
  await page.keyboard.press('Escape');
  await expect.poll(mode).toBe('working');
  await expect(page.locator('#send')).toHaveText('Send', { timeout: 30_000 });
  await expect.poll(mode).toBe('finished');
  await expect(body()).toContainText('Sunny');
  await expect(page.locator('#card-reply')).toBeEnabled();
});

test('the list button opens All chats with the chat under Today and its preview; search narrows; picking opens the chat box', async () => {
  await page.click('#card-reply');
  await page.click('#head-chats');
  expect(await mode()).toBe('chats');
  expect(await boxHeight()).toBeLessThanOrEqual(400);
  await expectFixedWindow();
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
  await page.click('#chat-list li[data-id] button.open'); // the list from the last test: a saved chat opens in the chat box
  await expect.poll(mode).toBe('chat');
  await send('/tool dot');
  await expect(page.locator('#send')).toHaveText('Stop');
  await page.click('#head-chats'); // Esc in the chat box would show the stage pill; from the list it goes to the pill
  await page.keyboard.press('Escape');
  await expect.poll(mode).toBe('collapsed');
  await expect(page.locator('#alert-bell[data-kind="ready"]')).toBeVisible({ timeout: 30_000 });
  await page.click('#alert-bell');
  await expect.poll(mode).toBe('finished');
  await expect(body()).toContainText('Sunny');
  await expect(page.locator('#alert-bell')).toBeHidden();
});
