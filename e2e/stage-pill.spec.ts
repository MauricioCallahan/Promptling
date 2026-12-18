import { test, expect, _electron, type ElectronApplication, type Page } from '@playwright/test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

// The stage pill: sending in the compact box turns the input into a small pill that names what Claude is doing, with
// Stop. The window stays 384 x 76, and the pet stands just above whatever is drawn. Reduced motion is on.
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
const petGap = async () => {
  const w = await windows();
  return w.pet!.y + w.pet!.height - w.box.y; // how far below the window top the pet's bottom edge is
};
const sendSlow = async () => {
  await page.fill('#input', '/slow');
  await page.press('#input', 'Enter');
};

test('sending shows the stage pill: Thinking, then Writing, in the same 384 x 76 window', async () => {
  expect(await mode()).toBe('collapsed');
  expect(Math.abs((await petGap()) - 20)).toBeLessThanOrEqual(1);
  await page.click('#new-chat');
  expect(await mode()).toBe('compose');
  expect(Math.abs((await petGap()) - 12)).toBeLessThanOrEqual(1);
  await sendSlow();
  await expect.poll(mode).toBe('working');
  await expect(page.locator('#stage-label')).toHaveText('Thinking');
  await expect(page.locator('#stage-label')).toHaveText('Writing', { timeout: 10_000 });
  const w = await windows();
  expect(Math.abs(w.box.width - 384)).toBeLessThanOrEqual(1);
  expect(Math.abs(w.box.height - 76)).toBeLessThanOrEqual(1);
  await expect(page.locator('#messages')).toBeHidden();
  expect(Math.abs((await petGap()) - 20)).toBeLessThanOrEqual(1);
});

test('Stop ends the reply in the chat box with the partial text', async () => {
  await page.click('#stop');
  await expect.poll(mode).toBe('chat');
  await expect(page.locator('#messages .msg.claude').last()).toContainText('word');
});

test('hiding and showing during a reply returns to the pill', async () => {
  await sendSlow();
  await expect.poll(mode).toBe('working');
  await boxCall('hide');
  await boxCall('show');
  expect(await mode()).toBe('working');
  await page.click('#stop');
  await expect.poll(mode).toBe('chat');
});
