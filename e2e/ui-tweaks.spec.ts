import { test, expect, _electron, type ElectronApplication, type Page } from '@playwright/test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

// The Dec 20 UI tweaks (compact mode, in-process fake bridge): the Ask pill's size, no Enter/Send
// hint, the centred Lucide send arrow, the chat box morph, and rows without a rename pencil. Reduced motion is on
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
// Windows rounds window bounds at 125%, 150%... scaling (the window can read 425 high), so allow a pixel.
const PX_TOLERANCE = 1;
const near = (a: number, b: number, tol = PX_TOLERANCE) => expect(Math.abs(a - b)).toBeLessThanOrEqual(tol);
const morph = () => page.evaluate(() => document.body.style.getPropertyValue('--morph'));

test('the collapsed pill is 160 x 44 with a 22px radius, the pet standing on its top, in a 384 x 424 window', async () => {
  const r = await rect('#bar');
  near(r.w, 160);
  near(r.h, 44);
  expect(await page.evaluate(() => getComputedStyle(document.getElementById('bar')!).borderRadius)).toBe('22px');
  const w = await windows();
  near(w.box.width, 384);
  near(w.box.height, 424);
  // The pet's bottom edge is at the pill's top on screen (it was 20 below the old 76px window's top).
  await expect.poll(async () => { const v = await windows(); return Math.abs(v.pet!.y + v.pet!.height - (v.box.y + r.y)); }).toBeLessThanOrEqual(PX_TOLERANCE);
});

test('the chat box from the Ask pill is 360 wide in the 384 x 424 window, with no hint and a centred "Send" arrow', async () => {
  await page.click('#ask');
  expect(await mode()).toBe('chat');
  const box = (await windows()).box;
  near(box.width, 384);
  near(box.height, 424);
  near((await rect('#box')).w, 360); // the drawn chat box: the 384 window minus its 12px margins (the old window width was 384)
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
  await page.click('#ask');
  await page.fill('#input', 'hi');
  await page.press('#input', 'Enter');
  await page.keyboard.press('Escape'); // leave the chat box while the reply runs
  await expect.poll(mode, { timeout: 30_000 }).toBe('finished');
  near((await rect('#bar')).w, 360);
  await page.keyboard.press('Escape');
  await expect.poll(mode).toBe('collapsed');
});

test('with motion on, the Ask pill opens the chat box in 225ms, and + opens All chats without a morph', async () => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.click('#ask');
  await expect.poll(mode).toBe('chat');
  expect(await morph()).toBe('225ms');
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

test('list rows have no rename pencil, hover shows only delete, and clicking the title opens the chat box', async () => {
  await page.click('#ask');
  await page.click('#messages .all-chats-link');
  await expect.poll(mode).toBe('chats');
  const row = page.locator('#chat-list li[data-id]').first();
  await expect(row).toBeVisible();
  await expect(page.locator('#chat-list li[data-id] button.rename')).toHaveCount(0);
  // Again until it holds: when the input shape changes over the computer's real mouse, Windows sends one real move, which ends this hover.
  await expect(async () => {
    await page.mouse.move(0, 0);
    await row.hover();
    await expect(row.locator('button.delete')).toBeVisible({ timeout: 500 });
  }).toPass({ timeout: 10_000 });
  const classes = await row.locator('button').evaluateAll((bs) => bs.map((b) => b.className).filter((c) => c && c !== 'open'));
  expect(classes).toEqual(['delete']);
  await row.locator('.title').click();
  await expect.poll(mode).toBe('chat');
  await expect(page.locator('#chat-title')).toHaveText('hi');
});
