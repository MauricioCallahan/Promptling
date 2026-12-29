import { test, expect, _electron, type ElectronApplication, type Page } from '@playwright/test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

// Smoke test of the Ask pill and the home screen (compact mode, in-process fake bridge): the one-button pill, the empty
// chat with its starters, the Recent rows and All chats, the hover lift and the send arrow. Reduced motion is on.
test.describe.configure({ mode: 'serial' });

let app: ElectronApplication;
let page: Page;
let profile: string;

test.beforeAll(async () => {
  profile = fs.mkdtempSync(path.join(os.tmpdir(), 'promptling-e2e-'));
  fs.writeFileSync(path.join(profile, 'settings.json'), JSON.stringify({ ui: { compact: true } }));
  app = await _electron.launch({ args: ['.', `--user-data-dir=${profile}`], env: { ...process.env, PROMPTLING_BRIDGE: 'fake' } });
  page = await app.firstWindow();
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await expect.poll(() => mode()).toBe('collapsed');
  await expect.poll(async () => (await windows()).pet).toBeTruthy(); // the pet window has loaded pet.html (CI race)
});
test.afterAll(async () => {
  await app?.close();
  fs.rmSync(profile, { recursive: true, force: true });
});

const windows = () =>
  app.evaluate(({ BrowserWindow }) => {
    const find = (file: string) => BrowserWindow.getAllWindows().find((w) => w.webContents.getURL().endsWith(file));
    return { box: find('index.html')!.getBounds(), pet: find('pet.html')?.getBounds() };
  });
const mode = () => page.evaluate(() => document.body.dataset.mode);
const rect = (sel: string) =>
  page.evaluate((s) => {
    const r = document.querySelector(s)!.getBoundingClientRect();
    return { x: r.x, y: r.y, w: r.width, h: r.height };
  }, sel);
// Windows rounds window bounds at 125%, 150%... scaling (the window can read 425 high), so allow a pixel.
const PX_TOLERANCE = 1;
const near = (a: number, b: number, tol = PX_TOLERANCE) => expect(Math.abs(a - b)).toBeLessThanOrEqual(tol);
const style = (sel: string, prop: 'translate' | 'transform' | 'color') => page.evaluate(([s, p]) => getComputedStyle(document.querySelector(s)!)[p as 'translate' | 'transform' | 'color'], [sel, prop]);
const toPill = async () => {
  await page.keyboard.press('Escape');
  await expect.poll(mode).toBe('collapsed');
};

test('the collapsed pill is one 160 x 44 "Ask Promptling" button in a 384 x 424 window, the pet standing on its top', async () => {
  const ask = page.getByRole('button', { name: 'Ask Promptling' });
  await expect(ask).toBeVisible();
  await expect(ask).toHaveText('Ask Promptling…');
  await expect(page.locator('#new-chat, #view-chats, #all-chats-tip')).toHaveCount(0);
  const r = await rect('#bar');
  near(r.w, 160);
  near(r.h, 44);
  const w = await windows();
  near(w.box.width, 384);
  near(w.box.height, 424);
  // The pet's bottom edge is at the pill's top on screen (it was 20 below the old 76px window's top), its center at the pill's center.
  await expect.poll(async () => { const v = await windows(); return Math.abs(v.pet!.y + v.pet!.height - (v.box.y + r.y)); }).toBeLessThanOrEqual(PX_TOLERANCE);
  near(w.pet!.x + w.pet!.width / 2, w.box.x + r.x + r.w / 2);
});

test('on a fresh profile the home screen has only the title, the hint and the starters', async () => {
  await page.click('#ask');
  expect(await mode()).toBe('chat');
  await expect(page.locator('#messages .empty-title')).toHaveText('What should we build?');
  await expect(page.locator('#messages .empty-hint')).toHaveText('Pick a starter, or type below.');
  await expect(page.locator('#messages .starter')).toHaveCount(3);
  await page.evaluate(() => (window as unknown as { pet: { listChats(): Promise<unknown> } }).pet.listChats()); // the rows would be in by now
  await expect(page.locator('#messages :is(.recent-label, .recent, .all-chats-link)')).toHaveCount(0);
  await toPill();
});

test('after 4 chats the home screen lists the last 3, newest first, without scrolling', async () => {
  for (const text of ['alpha', 'beta', 'gamma', 'delta']) {
    await page.click('#ask');
    await page.fill('#input', text);
    await page.press('#input', 'Enter');
    await expect(page.locator('#messages .msg.claude')).toContainText(text, { timeout: 30_000 });
    await expect(page.locator('#send')).toHaveText('Send');
    await toPill();
  }
  await page.click('#ask');
  await expect(page.locator('#messages .recent .recent-title')).toHaveText(['delta', 'gamma', 'beta']); // not the new empty chat
  await expect(page.locator('#messages .recent .recent-time')).toHaveText(['now', 'now', 'now']);
  await expect(page.locator('#messages .recent-label')).toHaveText('Recent');
  await expect(page.locator('#messages .all-chats-link')).toBeVisible();
  // Polled: the window grows a frame or two after the rows arrive.
  const overflow = () => page.evaluate(() => { const m = document.getElementById('messages')!; return m.scrollHeight - m.clientHeight; });
  await expect.poll(overflow).toBeLessThanOrEqual(1);
  expect((await rect('#box')).h).toBeLessThanOrEqual(400); // CHAT_MAX
  const w = (await windows()).box;
  near(w.width, 384);
  near(w.height, 424);
});

test('a Recent row opens its chat in the chat box', async () => {
  await page.locator('#messages .recent', { hasText: 'beta' }).click();
  await expect(page.locator('#chat-title')).toHaveText('beta');
  await expect(page.locator('#messages .msg')).toHaveCount(2);
  expect(await mode()).toBe('chat');
  await toPill();
});

test('"All chats" on the home screen opens the list', async () => {
  await page.click('#ask');
  await page.click('#messages .all-chats-link');
  await expect.poll(mode).toBe('chats');
  await expect(page.locator('#chat-list li[data-id]')).toHaveCount(4);
  await page.keyboard.press('Escape');
  await expect.poll(mode).not.toBe('chats');
  if ((await mode()) !== 'collapsed') await toPill();
});

test('holding or dragging the pill does not open the chat; a quick click does', async () => {
  expect(await mode()).toBe('collapsed');
  const b = (await page.locator('#ask').boundingBox())!;
  const cx = b.x + b.width / 2, cy = b.y + b.height / 2;
  // Hold without moving, past the hold time.
  await page.mouse.move(cx, cy);
  await page.mouse.down();
  await page.waitForTimeout(400);
  await page.mouse.up();
  await page.waitForTimeout(200);
  expect(await mode()).toBe('collapsed');
  // Press and move at once (a drag), released quickly.
  await page.mouse.down();
  await page.mouse.move(cx + 20, cy, { steps: 4 });
  await page.mouse.up();
  await page.waitForTimeout(200);
  expect(await mode()).toBe('collapsed');
  // A plain click right after still opens the chat (the dropped click doesn't linger).
  await page.mouse.click(cx, cy);
  await expect.poll(mode).toBe('chat');
  await toPill();
});

test('hovering the pill lifts it 2px and turns the spark clay', async () => {
  // The window has an input shape and this machine's real cursor is outside it, so Windows sends a leave after every synthetic
  // move and :hover is lost: clear the shape and stop anything setting it again for this test.
  await app.evaluate(({ BrowserWindow }) => {
    const win = BrowserWindow.getAllWindows().find((w) => w.webContents.getURL().endsWith('index.html'))!;
    win.setShape([]);
    win.setShape = () => {};
  });
  await page.mouse.move(0, 0);
  await expect.poll(() => style('#bar', 'translate')).toBe('none');
  await page.hover('#ask');
  await expect.poll(() => style('#bar', 'translate')).toBe('0px -2px');
  await expect.poll(() => style('#ask .spark', 'color')).toBe('rgb(201, 100, 66)');
  await page.mouse.move(0, 0);
  await expect.poll(() => style('#bar', 'translate')).toBe('none');
  await expect.poll(() => style('#ask .spark', 'color')).not.toBe('rgb(201, 100, 66)');
});

test('with motion on, leaving All chats does not slide the pill in from the side', async () => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.click('#ask');
  await page.click('#head-chats');
  await expect.poll(mode).toBe('chats');
  await page.keyboard.press('Escape');
  if ((await mode()) === 'chats') await page.keyboard.press('Escape'); // the first Esc may clear the search
  await expect.poll(mode).toBe('collapsed');
  // Sampled at once: chats mode's translateX(-50%) must be gone, not easing back over 150ms.
  expect(await style('#bar', 'transform')).toBe('none');
  await page.emulateMedia({ reducedMotion: 'reduce' });
});

test('the send button is the arrow-up icon, centred', async () => {
  await page.click('#ask');
  const paths = await page.locator('#send .send-arrow path').evaluateAll((ps) => ps.map((p) => p.getAttribute('d')));
  expect(paths).toEqual(['m5 12 7-7 7 7', 'M12 19V5']);
  const s = await rect('#send');
  const a = await rect('#send .send-arrow');
  near(a.x + a.w / 2, s.x + s.w / 2);
  near(a.y + a.h / 2, s.y + s.h / 2);
});
