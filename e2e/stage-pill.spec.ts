import { test, expect, _electron, type ElectronApplication, type Page } from '@playwright/test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

// The stage pill: leaving the compact chat box while a reply runs turns it into a small pill that names what Claude is
// doing, with Stop. The window stays 384 x 424, and the pet stands just above whatever is drawn. Reduced motion is on.
test.describe.configure({ mode: 'serial' });

let app: ElectronApplication;
let page: Page;
let profile: string;

test.beforeAll(async () => {
  profile = fs.mkdtempSync(path.join(os.tmpdir(), 'promptling-e2e-'));
  app = await _electron.launch({ args: ['.', `--user-data-dir=${profile}`], env: { ...process.env, PROMPTLING_BRIDGE: 'fake' } });
  page = await app.firstWindow();
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await expect.poll(() => windows().then((w) => w.boxVisible)).toBe(true);
  await expect.poll(async () => (await windows()).pet).toBeTruthy(); // the pet window has loaded pet.html (CI race)
});
test.afterAll(async () => {
  await app.close();
  fs.rmSync(profile, { recursive: true, force: true });
});

const windows = () =>
  app.evaluate(({ BrowserWindow }) => {
    const find = (file: string) => BrowserWindow.getAllWindows().find((w) => w.webContents.getURL().endsWith(file));
    const box = find('index.html')!;
    return { box: box.getBounds(), boxVisible: box.isVisible(), pet: find('pet.html')?.getBounds() };
  });
const boxCall = (name: 'hide' | 'show') =>
  app.evaluate(({ BrowserWindow }, name) => {
    BrowserWindow.getAllWindows().find((w) => w.webContents.getURL().endsWith('index.html'))![name]();
  }, name);
const mode = () => page.evaluate(() => document.body.dataset.mode);
// Windows rounds window bounds at 125%, 150%... scaling (the window can read 425 high), so allow a pixel.
const PX_TOLERANCE = 1;
// The drawn part on screen: the chat box (#box) in chat, else #bar (the pill, the stage pill).
const drawn = async () => {
  const w = await windows();
  const r = await page.evaluate(() => {
    const m = document.body.dataset.mode;
    const e = document.querySelector(m === 'chat' || m === 'chats' ? '#box' : '#bar')!.getBoundingClientRect();
    return { x: e.x, y: e.y, w: e.width, h: e.height };
  });
  return { ...r, top: w.box.y + r.y, cx: w.box.x + r.x + r.w / 2, win: w };
};
const petGap = async () => {
  const d = await drawn();
  return d.win.pet!.y + d.win.pet!.height - d.top; // how far below the drawn part's top the pet's bottom edge is (0: it stands on it)
};
const sendSlow = async () => {
  await page.fill('#input', '/slow');
  await page.press('#input', 'Enter');
  await page.keyboard.press('Escape'); // leave the chat box while the reply runs
};

test('Esc during a reply shows the stage pill: Reading your prompt, then Writing, in the same 384 x 424 window', async () => {
  expect(await mode()).toBe('collapsed');
  await expect.poll(async () => Math.abs(await petGap())).toBeLessThanOrEqual(PX_TOLERANCE); // on the pill's top (it was 20 below the old window top)
  await page.click('#ask');
  expect(await mode()).toBe('chat');
  await expect.poll(async () => Math.abs(await petGap())).toBeLessThanOrEqual(PX_TOLERANCE); // on the chat box's top (it was 12 below)
  await sendSlow();
  await expect.poll(mode).toBe('working');
  await expect(page.locator('#stage-label')).toHaveText('Reading your prompt');
  await expect(page.locator('#stage-label')).toHaveText('Writing', { timeout: 10_000 });
  const d = await drawn();
  expect(Math.abs(d.win.box.width - 384)).toBeLessThanOrEqual(PX_TOLERANCE);
  expect(Math.abs(d.win.box.height - 424)).toBeLessThanOrEqual(PX_TOLERANCE);
  expect(Math.abs(d.h - 44)).toBeLessThanOrEqual(PX_TOLERANCE); // the stage pill (the old 76 window was a 52 bar slot plus the 24px margin)
  expect(d.w).toBeLessThanOrEqual(360);
  await expect(page.locator('#messages')).toBeHidden();
  await expect.poll(async () => Math.abs(await petGap())).toBeLessThanOrEqual(PX_TOLERANCE);
  expect(Math.abs(d.win.pet!.x + d.win.pet!.width / 2 - d.cx)).toBeLessThanOrEqual(PX_TOLERANCE);
});

test('Stop ends the reply on the Stopped card with the partial text', async () => {
  await page.click('#stop');
  await expect.poll(mode).toBe('finished');
  await expect(page.locator('#card-status')).toHaveText('Stopped');
  await expect(page.locator('#card-body')).toContainText('word');
});

test('hiding and showing during a reply returns to the pill', async () => {
  await page.click('#card-reply'); // from the Stopped card, back into the same chat
  await sendSlow();
  await expect.poll(mode).toBe('working');
  await boxCall('hide');
  await boxCall('show');
  await page.waitForTimeout(300); // box:restore travels over IPC: let it land before reading the mode
  expect(await mode()).toBe('working');
  await expect(page.locator('#stage-label')).toHaveText('Writing', { timeout: 10_000 }); // some text first: Stop with none goes to the chat box
  await page.click('#stop');
  await expect.poll(mode).toBe('finished');
});

test('a reply that ends while the box is hidden opens the Finished card when it is shown', async () => {
  await page.keyboard.press('Escape');
  await expect.poll(mode).toBe('collapsed');
  await page.click('#ask');
  await sendSlow();
  await expect.poll(mode).toBe('working');
  await boxCall('hide');
  await expect(page.locator('#send')).toHaveText('Send', { timeout: 15_000 }); // the reply ended while hidden
  await boxCall('show');
  await page.waitForTimeout(300);
  expect(await mode()).toBe('finished');
  await expect(page.locator('#card-body')).toContainText('word20');
});
