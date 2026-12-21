import { test, expect, _electron, type ElectronApplication, type Page } from '@playwright/test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

// The Dec 20 UI tweaks (compact mode, in-process fake bridge): the tighter pill, the narrower New chat bar, no Enter/Send
// hint, the centred Lucide send arrow, the All chats morph, and rows without a rename pencil. Reduced motion is on
// except where a test switches it.
test.describe.configure({ mode: 'serial' });

let app: ElectronApplication;
let page: Page;
let profile: string;

test.beforeAll(async () => {
  profile = fs.mkdtempSync(path.join(os.tmpdir(), 'promptling-e2e-'));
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
const near = (a: number, b: number, tol = 1) => expect(Math.abs(a - b)).toBeLessThanOrEqual(tol);
const morph = () => page.evaluate(() => document.body.style.getPropertyValue('--morph'));

test('the collapsed pill is 83 x 40 with a 20px radius, the pet 24 below the window top', async () => {
  const r = await rect('#bar');
  near(r.w, 83);
  near(r.h, 40);
  expect(await page.evaluate(() => getComputedStyle(document.getElementById('bar')!).borderRadius)).toBe('20px');
  const w = await windows();
  near(w.pet!.y + w.pet!.height - w.box.y, 24);
});

test('New chat gives a 270 x 52 bar in a 384 x 76 window, no hint, and a centred "Send" arrow', async () => {
  await page.click('#new-chat');
  expect(await mode()).toBe('compose');
  const r = await rect('#bar');
  near(r.w, 270);
  near(r.h, 52);
  const w = await windows();
  near(w.box.width, 384);
  near(w.box.height, 76);
  await expect(page.locator('#send-hint')).toHaveCount(0);
  await expect(page.locator('#send')).toHaveText('Send');
  const s = await rect('#send');
  const a = await rect('#send .send-arrow');
  near(a.x + a.w / 2, s.x + s.w / 2);
  near(a.y + a.h / 2, s.y + s.h / 2);
  await page.keyboard.press('Escape');
  await expect.poll(mode).toBe('collapsed');
});

test('after a send the finished card is still 360 wide', async () => {
  await page.click('#new-chat');
  await page.fill('#input', 'hi');
  await page.press('#input', 'Enter');
  await expect.poll(mode, { timeout: 30_000 }).toBe('finished');
  near((await rect('#bar')).w, 360);
  await page.keyboard.press('Escape');
  await expect.poll(mode).toBe('collapsed');
});

test('with motion on, All chats morphs in 250ms with list-open, the same as New chat', async () => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.click('#view-chats');
  await expect.poll(mode).toBe('chats');
  expect(await morph()).toBe('250ms');
  const anims = await page.evaluate(() =>
    document.getElementById('box')!.getAnimations().map((x) => ({ name: (x as CSSAnimation).animationName, d: x.effect!.getTiming().duration })),
  );
  expect(anims).toContainEqual({ name: 'list-open', d: 250 });
  await page.keyboard.press('Escape');
  await expect.poll(mode).toBe('collapsed');
  await page.click('#new-chat');
  await expect.poll(mode).toBe('compose');
  expect(await morph()).toBe('250ms');
  // From + the list replaces the bar at once: no morph, and the input doesn't ghost over the list.
  await page.click('#plus');
  await expect.poll(mode).toBe('chats');
  await expect(page.locator('#bar')).toBeHidden();
  const plusAnims = await page.evaluate(() => document.getElementById('box')!.getAnimations().map((x) => (x as CSSAnimation).animationName));
  expect(plusAnims).not.toContain('list-open');
  await page.keyboard.press('Escape');
  await expect.poll(mode).not.toBe('chats');
  if ((await mode()) !== 'collapsed') await page.keyboard.press('Escape');
  await expect.poll(mode).toBe('collapsed');
  await page.emulateMedia({ reducedMotion: 'reduce' });
});

test('list rows have no rename pencil, hover shows only delete, and clicking the title opens View chat', async () => {
  await page.click('#view-chats');
  await expect.poll(mode).toBe('chats');
  const row = page.locator('#chat-list li[data-id]').first();
  await expect(row).toBeVisible();
  await expect(page.locator('#chat-list li[data-id] button.rename')).toHaveCount(0);
  await row.hover();
  await expect(row.locator('button.delete')).toBeVisible();
  const classes = await row.locator('button').evaluateAll((bs) => bs.map((b) => b.className).filter((c) => c && c !== 'open'));
  expect(classes).toEqual(['delete']);
  await row.locator('.title').click();
  await expect.poll(mode).toBe('chat');
  await expect(page.locator('#chat-title')).toHaveText('hi');
});
