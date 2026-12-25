import { test, expect, _electron, type ElectronApplication, type Page } from '@playwright/test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

// The pet window rides on top of the box: it follows it, hides with it, and toggles it when clicked.
test.describe.configure({ mode: 'serial' });

let app: ElectronApplication;
let page: Page;
let profile: string;

async function launch(settings?: object): Promise<void> {
  profile = fs.mkdtempSync(path.join(os.tmpdir(), 'promptling-e2e-'));
  fs.writeFileSync(path.join(profile, 'settings.json'), JSON.stringify({ ...settings, ui: { compact: false } })); // these specs test the full box
  app = await _electron.launch({ args: ['.', `--user-data-dir=${profile}`], env: { ...process.env, PROMPTLING_BRIDGE: 'fake' } });
  page = await app.firstWindow();
  await expect(page.locator('#messages .msg.claude').last()).toHaveText(/Promptling/);
}
async function quit(): Promise<void> {
  await app.close(); // hangs, and fails the test, if a pet window kept the app alive
  fs.rmSync(profile, { recursive: true, force: true });
}

const windows = () =>
  app.evaluate(({ BrowserWindow, screen }) => {
    const find = (file: string) => BrowserWindow.getAllWindows().find((w) => w.webContents.getURL().endsWith(file));
    const box = find('index.html')!;
    const pet = find('pet.html');
    return {
      box: box.getBounds(),
      boxVisible: box.isVisible(),
      pet: pet?.getBounds(),
      petVisible: !!pet?.isVisible(),
      area: screen.getDisplayMatching(box.getBounds()).workArea,
      count: BrowserWindow.getAllWindows().length,
    };
  });
const moveBox = (x: number, y: number) =>
  app.evaluate(({ BrowserWindow }, [x, y]) => BrowserWindow.getAllWindows().find((w) => w.webContents.getURL().endsWith('index.html'))!.setPosition(x, y), [x, y]);
// Where the pet should stand on a box that has room above it.
const onTop = (box: { x: number; y: number; width: number }) => ({ x: box.x + Math.round((box.width - 96) / 2), y: box.y - 104, width: 96, height: 104 });
// If the bounds checks below fail by a few pixels, it is this machine's display scaling (Windows rounds window
// bounds at 125%, 150%...), not a bug: increase PX_TOLERANCE.
const PX_TOLERANCE = 1;
// The largest difference, in pixels, between two rectangles (or numbers).
const offBy = <T extends Record<string, number>>(actual: T | undefined, want: T) =>
  actual ? Math.max(...Object.keys(want).map((k) => Math.abs(actual[k] - want[k]))) : Infinity;

test.describe('with the pet on', () => {
  test.beforeAll(() => launch());
  test.afterAll(quit);

  test('the pet opens centered on top of the box', async () => {
    await expect.poll(async () => (await windows()).petVisible).toBe(true);
    const w = await windows();
    expect(offBy(w.pet, onTop(w.box))).toBeLessThanOrEqual(PX_TOLERANCE);
  });

  test('the pet follows the box when it moves', async () => {
    const { box } = await windows();
    await moveBox(box.x - 50, box.y + 20);
    await expect.poll(async () => offBy((await windows()).pet, onTop({ ...box, x: box.x - 50, y: box.y + 20 }))).toBeLessThanOrEqual(PX_TOLERANCE);
  });

  test('a box dropped at the top of the screen moves down so the pet stays fully visible', async () => {
    const { box, area } = await windows();
    await moveBox(box.x, area.y);
    // Windows emits 'moved' only when a real drag ends, not after setPosition, so stand in for the drop.
    await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((w) => w.webContents.getURL().endsWith('index.html'))!.emit('moved'));
    await expect.poll(async () => Math.abs((await windows()).box.y - (area.y + 104))).toBeLessThanOrEqual(PX_TOLERANCE);
    const w = await windows(); // against where the box really landed, so two 1 px roundings do not add up
    expect(offBy(w.pet, onTop(w.box))).toBeLessThanOrEqual(PX_TOLERANCE);
  });

  test('the pet hides and shows with the box', async () => {
    await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((w) => w.webContents.getURL().endsWith('index.html'))!.hide());
    await expect.poll(async () => (await windows()).petVisible).toBe(false);
    await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((w) => w.webContents.getURL().endsWith('index.html'))!.show());
    await expect.poll(async () => (await windows()).petVisible).toBe(true);
  });

  test('clicking the pet leaves the box and the pet shown', async () => {
    const pet = app.windows().find((p) => p.url().endsWith('pet.html'))!;
    await pet.click('#pet');
    await page.waitForTimeout(500); // the box used to hide on a click by now
    expect(await windows()).toMatchObject({ boxVisible: true, petVisible: true });
  });
});

test.describe('with the pet off in settings', () => {
  test.beforeAll(() => launch({ pet: { enabled: false } }));
  test.afterAll(quit);

  // The pet window exists (so "Hide pet" can be turned off without a restart) but never shows.
  test('only the box shows', async () => {
    await expect.poll(async () => (await windows()).pet).toBeTruthy();
    await page.waitForTimeout(1000); // the pet would be up by now: it shows right after the box loads
    expect((await windows()).petVisible).toBe(false);
    await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((w) => w.webContents.getURL().endsWith('index.html'))!.hide());
    await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((w) => w.webContents.getURL().endsWith('index.html'))!.show());
    await page.waitForTimeout(300);
    expect((await windows()).petVisible).toBe(false);
  });
});

// The fake bridge waits 1-3 s before it replies, long enough to see thinking, press Stop or hide the box.
test.describe('the pet shows what Claude is doing', () => {
  test.beforeAll(() => launch());
  test.afterAll(quit);

  // Sprite rows (see STATE_ROW): 0 idle, 7 thinking, 3 replied, 5 error.
  const row = () => app.windows().find((p) => p.url().endsWith('pet.html'))?.evaluate(() => document.getElementById('pet')!.dataset.row);
  const ask = async (text: string) => {
    await page.fill('#input', text);
    await page.press('#input', 'Enter');
  };
  const settles = { timeout: 10_000 }; // replied and error show for 3 s first
  const box = (fn: 'hide' | 'show') =>
    app.evaluate(({ BrowserWindow }, fn) => BrowserWindow.getAllWindows().find((w) => w.webContents.getURL().endsWith('index.html'))![fn](), fn);

  test('a reply: thinking, then replied, then idle on its own', async () => {
    await expect.poll(row).toBe('0');
    await ask('hello pet');
    await expect.poll(row).toBe('7');
    await expect.poll(row).toBe('3');
    await expect.poll(row, settles).toBe('0');
  });

  test('an error: thinking, then error, then idle on its own', async () => {
    await ask('/fail');
    await expect.poll(row).toBe('7');
    await expect.poll(row).toBe('5');
    await expect.poll(row, settles).toBe('0');
  });

  test('Stop: thinking, then straight back to idle', async () => {
    await ask('hello again');
    await expect.poll(row).toBe('7');
    await page.click('#send'); // Send turns into Stop while Claude replies
    await expect.poll(row).toBe('0');
  });

  test('a reply that ends while the box is hidden is still shown when the box comes back', async () => {
    await ask('while hidden');
    await box('hide');
    await expect(page.locator('#send')).toHaveText('Send', { timeout: 10_000 }); // the reply has ended
    await page.waitForTimeout(4000); // longer than replied shows for while the box is visible
    expect(await row()).toBe('3');
    await box('show');
    await expect.poll(row, settles).toBe('0');
  });
});

test.describe('the pet shows the stage only through its rows', () => {
  test.beforeAll(() => launch());
  test.afterAll(quit);

  test('pet.html has no text and no bubble element, idle or while a reply runs', async () => {
    await expect.poll(async () => (await windows()).petVisible).toBe(true);
    const inspect = () =>
      app.evaluate(async ({ BrowserWindow }) => {
        const pet = BrowserWindow.getAllWindows().find((w) => w.webContents.getURL().endsWith('pet.html'))!;
        return pet.webContents.executeJavaScript(
          `({ text: document.body.innerText.trim(), ids: [...document.body.querySelectorAll('*')].filter((e) => e.tagName !== 'SCRIPT').map((e) => e.id) })`,
        );
      });
    expect(await inspect()).toEqual({ text: '', ids: ['pet'] });
    const row = () => app.windows().find((p) => p.url().endsWith('pet.html'))?.evaluate(() => document.getElementById('pet')!.dataset.row);
    await page.fill('#input', 'hello pet');
    await page.click('#send');
    await expect.poll(row).toBe('7'); // the pet is on its thinking row: a reply is running
    expect(await inspect()).toEqual({ text: '', ids: ['pet'] });
  });
});
