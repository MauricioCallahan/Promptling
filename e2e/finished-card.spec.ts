import { test, expect, _electron, type ElectronApplication, type Page } from '@playwright/test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

// The Finished card: a reply left running (Esc from the compact chat box) ends on a card holding only the newest reply, at most 220 tall (in the fixed 384 x 424 window),
// growing upward from where the bar was. Reduced motion is on, so modes switch at once.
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
    const box = BrowserWindow.getAllWindows().find((w) => w.webContents.getURL().endsWith('index.html'))!;
    return { box: box.getBounds(), boxVisible: box.isVisible() };
  });
const boxCall = (name: 'hide' | 'show') =>
  app.evaluate(({ BrowserWindow }, name) => {
    BrowserWindow.getAllWindows().find((w) => w.webContents.getURL().endsWith('index.html'))![name]();
  }, name);
const main = (fn: string) => app.evaluate(({}, [f, fn]) => process.mainModule!.require(f)[fn](), [path.resolve('dist/main/main.js'), fn]);
const mode = () => page.evaluate(() => document.body.dataset.mode);
// Windows rounds window bounds at 125%, 150%... scaling (the window can read 425 high), so allow a pixel.
const PX_TOLERANCE = 1;
const expectFixedWindow = async () => {
  const { box } = await windows();
  expect(Math.abs(box.width - 384)).toBeLessThanOrEqual(PX_TOLERANCE);
  expect(Math.abs(box.height - 424)).toBeLessThanOrEqual(PX_TOLERANCE);
};
// The drawn part (the pill, or the card) on screen: the window never resizes, so its bottom edge is the bar's spot.
const drawn = async () => {
  await page.mouse.move(0, 0); // off the pill: its hover lift (translate -2px) would move the rect
  const { box } = await windows();
  const r = await page.evaluate(() => {
    const e = document.getElementById('bar')!.getBoundingClientRect();
    return { y: e.y, h: e.height };
  });
  return { height: r.h, bottom: box.y + r.y + r.h };
};
const bottom = async () => (await drawn()).bottom;
const body = () => page.locator('#card-body');
const status = () => page.locator('#card-status');
// Send from the chat box and leave it while the reply runs; the pill (working) comes next.
const send = async (text: string) => {
  await page.fill('#input', text);
  await page.press('#input', 'Enter');
  await page.keyboard.press('Escape');
};
// From the card, Reply keeps the same chat; from the pill, Ask starts one.
const reply = async (text: string) => {
  const m = await mode();
  if (m === 'finished') await page.click('#card-reply');
  else if (m === 'collapsed') await page.click('#ask');
  await send(text);
  await expect.poll(mode, { timeout: 30_000 }).toBe('finished');
};
let barBottom = 0;

test('a second reply, sent from Reply, shows only itself; the card is at most 220 tall and grows up from the bar', async () => {
  expect(await mode()).toBe('collapsed');
  barBottom = await bottom();
  await reply('one');
  await expect(status()).toHaveText('Finished');
  await expect(body()).toContainText('one');
  await reply('two');
  await expect(body()).toContainText('two');
  await expect(body()).not.toContainText('one');
  await expectFixedWindow();
  const { height } = await drawn();
  expect(height).toBeLessThanOrEqual(220);
  expect(height).toBeGreaterThan(52);
  expect(Math.abs((await bottom()) - barBottom)).toBeLessThanOrEqual(1);
});

test('a long reply scrolls inside the card, from the top', async () => {
  await reply('/long');
  expect(await body().evaluate((e) => e.scrollHeight > e.clientHeight)).toBe(true);
  expect(await body().evaluate((e) => e.scrollTop)).toBe(0);
  await expectFixedWindow();
  expect((await drawn()).height).toBeLessThanOrEqual(220);
  expect(Math.abs((await bottom()) - barBottom)).toBeLessThanOrEqual(1);
});

test('Copy works on a code block in the card', async () => {
  await reply('/md');
  const copy = body().locator('button.copy');
  await copy.click();
  await expect.poll(() => app.evaluate(({ clipboard }) => clipboard.readText())).toBe('const a = 1 < 2;\n');
  await expect(copy).toHaveText('Copied');
});

test('Esc collapses to the pill and the hotkey brings back the same card', async () => {
  const text = await body().textContent();
  await page.keyboard.press('Escape');
  await expect.poll(mode).toBe('collapsed');
  await expectFixedWindow();
  expect(Math.round((await drawn()).height)).toBe(44); // the pill
  if (!(await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((w) => w.webContents.getURL().endsWith('index.html'))!.isFocused()))) await main('onHotkey'); // the first press only brings the box forward
  await main('onHotkey');
  await expect.poll(mode).toBe('finished');
  expect(await body().textContent()).toBe(text);
  expect(Math.abs((await bottom()) - barBottom)).toBeLessThanOrEqual(1);
});

test('hiding and showing the box keeps the card', async () => {
  const text = await body().textContent();
  await boxCall('hide');
  await boxCall('show');
  await page.waitForTimeout(300); // box:restore travels over IPC: let it land before reading the mode
  expect(await mode()).toBe('finished');
  expect(await body().textContent()).toBe(text);
});

test('Stop on a running reply ends on a Stopped card with the partial text', async () => {
  await page.click('#card-reply');
  await send('/slow');
  await expect.poll(mode).toBe('working');
  await expect(page.locator('#stage-label')).toHaveText('Writing', { timeout: 10_000 });
  await page.click('#stop');
  await expect.poll(mode).toBe('finished');
  await expect(status()).toHaveText('Stopped');
  await expect(body()).toContainText('word');
});

test("a failed reply ends on a Couldn't reply card with its text", async () => {
  await page.click('#card-reply');
  await send('/fail');
  await expect.poll(mode, { timeout: 30_000 }).toBe('finished');
  await expect(status()).toHaveText("Couldn't reply");
  await expect(body()).not.toHaveText('');
  const retry = body().locator('button.retry');
  if (await retry.count()) {
    await retry.click();
    await expect.poll(mode).toBe('working');
  }
});

test('a new chat from the Ask pill drops the kept card: the hotkey on the pill then opens an empty chat box, not the old card', async () => {
  await page.keyboard.press('Escape');
  await expect.poll(mode).toBe('collapsed');
  await page.click('#ask');
  await expect.poll(mode).toBe('chat');
  await page.keyboard.press('Escape');
  await expect.poll(mode).toBe('collapsed');
  if (!(await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((w) => w.webContents.getURL().endsWith('index.html'))!.isFocused()))) await main('onHotkey');
  await main('onHotkey');
  await expect.poll(mode).toBe('chat');
  await expect(page.locator('#messages .empty')).toBeVisible();
});

test('the chat box shows code blocks without their Copy button; the card keeps it', async () => {
  await send('/md');
  await expect.poll(mode, { timeout: 30_000 }).toBe('finished');
  await expect(body().locator('button.copy')).toBeVisible();
  await page.click('#card-reply');
  await expect.poll(mode).toBe('chat');
  const copies = page.locator('#messages pre button.copy');
  expect(await copies.count()).toBeGreaterThan(0);
  for (const c of await copies.all()) await expect(c).toBeHidden();
  await page.keyboard.press('Escape');
});
