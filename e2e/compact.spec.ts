import { test, expect, _electron, type ElectronApplication, type Page } from '@playwright/test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

// Compact mode (the default): the box opens as the small pet bar and the Ask pill grows it into the chat box, where the
// reply streams. Reduced motion is on, so states switch at once. Clicks passing through the transparent parts need real mouse
// input and stay a by-hand check.
test.describe.configure({ mode: 'serial' });

let app: ElectronApplication;
let page: Page;
let profile: string;

async function launch(settings?: object): Promise<void> {
  profile = fs.mkdtempSync(path.join(os.tmpdir(), 'promptling-e2e-'));
  if (settings) fs.writeFileSync(path.join(profile, 'settings.json'), JSON.stringify(settings));
  app = await _electron.launch({ args: ['.', `--user-data-dir=${profile}`], env: { ...process.env, PROMPTLING_BRIDGE: 'fake' } });
  page = await app.firstWindow();
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await expect.poll(() => windows().then((w) => w.boxVisible)).toBe(true);
}
async function quit(): Promise<void> {
  await app.close();
  fs.rmSync(profile, { recursive: true, force: true });
}

const windows = () =>
  app.evaluate(({ BrowserWindow, screen }) => {
    const find = (file: string) => BrowserWindow.getAllWindows().find((w) => w.webContents.getURL().endsWith(file));
    const box = find('index.html')!;
    return { box: box.getBounds(), boxVisible: box.isVisible(), focused: box.isFocused(), pet: find('pet.html')?.getBounds(), area: screen.getDisplayMatching(box.getBounds()).workArea };
  });
const boxEvent = (name: 'blur' | 'hide' | 'show') =>
  app.evaluate(({ BrowserWindow }, name) => {
    const box = BrowserWindow.getAllWindows().find((w) => w.webContents.getURL().endsWith('index.html'))!;
    if (name === 'blur') box.emit('blur'); // what a click outside the box does; real focus changes are flaky in CI
    else box[name]();
  }, name);
const main = (fn: string) => app.evaluate(({}, [f, fn]) => process.mainModule!.require(f)[fn](), [path.resolve('dist/main/main.js'), fn]);
const mode = () => page.evaluate(() => document.body.dataset.mode);
// Send from the chat box and leave it while the reply runs, so it ends on the Finished card.
const sendToCard = async (text: string) => {
  await page.fill('#input', text);
  await page.press('#input', 'Enter');
  await page.keyboard.press('Escape');
  expect(await mode()).toBe('working'); // the stage pill first, the Finished card once the reply ends
  await expect(page.locator('#send')).toHaveText('Send', { timeout: 30_000 }); // the reply has ended
  await expect.poll(mode).toBe('finished'); // the stage pill has left: the reply is on the Finished card
};
// Windows rounds window bounds at 125%, 150%... scaling, so allow a pixel (as pet.spec does).
const PX_TOLERANCE = 1;
const offBy = (a: Record<string, number>, b: Record<string, number>) => Math.max(...Object.keys(b).map((k) => Math.abs(a[k] - b[k])));
// The compact window never resizes (384 x 424); what changes size is the drawn part: #bar (the pill, the stage pill, the card) or
// #box (the chat box and All chats). `drawn()` is that part's rect on screen (window x/y + its rect in the page).
const expectFixedWindow = async () => expect(offBy((await windows()).box as unknown as Record<string, number>, { width: 384, height: 424 })).toBeLessThanOrEqual(PX_TOLERANCE);
const drawn = async () => {
  await page.mouse.move(0, 0); // off the pill: its hover lift (translate -2px) would move the rect
  const { box } = await windows();
  const r = await page.evaluate(() => {
    const m = document.body.dataset.mode;
    const e = document.querySelector(m === 'chat' || m === 'chats' ? '#box' : '#bar')!.getBoundingClientRect();
    return { x: e.x, y: e.y, w: e.width, h: e.height };
  });
  return { x: box.x + r.x, y: box.y + r.y, w: r.w, h: r.h, cx: box.x + r.x + r.w / 2, bottom: box.y + r.y + r.h };
};
// The pill's spot on screen: the drawn part's bottom-center (surfaces grow up from the pill's bottom edge here).
const spot = async () => {
  const d = await drawn();
  return { cx: d.cx, bottom: d.bottom };
};
const drawnHeight = async () => Math.round((await drawn()).h);

test.describe('the three states', () => {
  test.beforeAll(() => launch());
  test.afterAll(quit);
  let bar: { cx: number; bottom: number }; // where the collapsed bar first opened

  test('opens collapsed: only the pet and the small pill', async () => {
    expect(await mode()).toBe('collapsed');
    const w = await windows();
    expect(offBy(w.box as unknown as Record<string, number>, { width: 384, height: 424 })).toBeLessThanOrEqual(PX_TOLERANCE);
    expect(await drawnHeight()).toBe(44); // the pill (was the 76 window: a 52 bar slot plus the 24px margin)
    bar = await spot();
    await expect(page.locator('#ask')).toBeVisible();
    await expect(page.locator('#ask')).toHaveText('Ask Promptling…');
    for (const hidden of ['header', '#messages', '#chats', '#input', '#send']) await expect(page.locator(hidden)).toBeHidden();
    expect(await page.locator('#bar').evaluate((e) => e.getBoundingClientRect().width)).toBe(160);
    expect(await page.locator('#messages .msg').count()).toBe(0); // no greeting bubble in the compact box
  });

  test('the Ask pill opens the empty chat box, growing up from the bar, and Esc turns it back into the pill', async () => {
    await page.click('#ask');
    expect(await mode()).toBe('chat');
    await expect(page.locator('#input')).toBeFocused();
    await expect(page.locator('#input')).toHaveAttribute('placeholder', 'Ask Promptling…');
    await expect(page.locator('#messages .empty')).toBeVisible();
    await expect.poll(drawnHeight).toBeGreaterThan(52);
    await expectFixedWindow();
    await expect.poll(async () => offBy(await spot(), bar)).toBeLessThanOrEqual(PX_TOLERANCE);
    await page.keyboard.press('Escape');
    expect(await mode()).toBe('collapsed');
    await expect.poll(drawnHeight).toBe(44);
    await expectFixedWindow();
    await expect.poll(async () => offBy(await spot(), bar)).toBeLessThanOrEqual(PX_TOLERANCE);
  });

  test('the hotkey on the collapsed bar opens the chat box', async () => {
    if (!(await windows()).focused) await main('onHotkey'); // the first press only brings the box forward
    await main('onHotkey');
    await expect.poll(mode).toBe('chat');
    await page.keyboard.press('Escape');
    expect(await mode()).toBe('collapsed');
  });

  test('a reply left while it runs ends on the capped card, and Reply opens the chat box from the same bottom edge', async () => {
    await page.click('#ask');
    await sendToCard('hi');
    await expect.poll(drawnHeight).toBeGreaterThan(52);
    expect(await drawnHeight()).toBeLessThanOrEqual(220); // the card's cap, not the chat box's 400
    await expectFixedWindow();
    expect(offBy(await spot(), bar)).toBeLessThanOrEqual(PX_TOLERANCE);
    await page.click('#card-reply'); // Reply opens the conversation
    expect(await mode()).toBe('chat');
    await expect(page.locator('#messages .msg')).toHaveCount(2);
    await expect(page.locator('#input')).toHaveAttribute('placeholder', 'Reply…');
    await expect.poll(async () => offBy(await spot(), bar)).toBeLessThanOrEqual(PX_TOLERANCE);
    await expectFixedWindow();
  });

  test('a long reply ends on the capped card; the chat box then stops growing at its cap and scrolls', async () => {
    await sendToCard('/long');
    expect(await drawnHeight()).toBeLessThanOrEqual(220);
    await page.click('#card-reply');
    await expect.poll(drawnHeight).toBe(400);
    await expectFixedWindow();
    await expect.poll(async () => offBy(await spot(), bar)).toBeLessThanOrEqual(PX_TOLERANCE);
    expect(await page.locator('#messages').evaluate((m) => m.scrollHeight > m.clientHeight)).toBe(true);
  });

  test('Esc with nothing running collapses the chat box back to the bar at the same spot, keeping the chat', async () => {
    await page.keyboard.press('Escape');
    await expect.poll(mode).toBe('collapsed');
    await expectFixedWindow();
    expect(await drawnHeight()).toBe(44);
    await expect.poll(async () => offBy(await spot(), bar)).toBeLessThanOrEqual(PX_TOLERANCE);
    expect(await page.locator('#messages .msg').count()).toBe(4);
  });

  test('hiding and showing keeps the chat box as it was, with the chat kept', async () => {
    await page.click('#ask'); // the home screen
    await page.click('#messages .all-chats-link'); // the list
    await page.click('#chat-list li[data-id] button.open'); // the chat
    await expect.poll(mode).toBe('chat'); // opening goes through main
    await main('toggleWindow');
    await main('toggleWindow');
    await page.waitForTimeout(300); // box:restore travels over IPC: let it land
    expect(await mode()).toBe('chat'); // hiding is not a click outside: the chat box stays as it was
    expect(await page.locator('#messages .msg').count()).toBe(4);
  });

  test('All chats on the home screen opens the list, and picking the chat opens it in the chat box', async () => {
    await page.keyboard.press('Escape'); // idle: straight to the pill
    await expect.poll(mode).toBe('collapsed');
    await page.click('#ask');
    await page.click('#messages .all-chats-link');
    expect(await mode()).toBe('chats');
    await page.click('#chat-list li[data-id] button.open');
    await expect.poll(mode).toBe('chat');
    await expect(page.locator('#messages .msg')).toHaveCount(4);
    await expect.poll(drawnHeight).toBe(400);
    await expectFixedWindow();
  });

  test('a click outside the box collapses it, from a chat and from a new empty chat, and keeps unsent text', async () => {
    await page.fill('#input', 'half a thought');
    await boxEvent('blur');
    await expect.poll(mode).toBe('collapsed');
    await expect.poll(async () => offBy(await spot(), bar)).toBeLessThanOrEqual(PX_TOLERANCE);
    await expectFixedWindow();
    await page.click('#ask');
    await expect(page.locator('#input')).toHaveValue('half a thought');
    await boxEvent('blur');
    await expect.poll(mode).toBe('collapsed');
    await page.click('#ask');
    await page.fill('#input', '');
    await page.keyboard.press('Escape');
  });

  test('reopening a chat from Recent chats lands straight in the conversation', async () => {
    const [latest] = await page.evaluate(() => (window as unknown as { pet: { listChats(): Promise<{ id: string }[]> } }).pet.listChats());
    await page.evaluate(() => document.getElementById('messages')!.replaceChildren()); // so the reopen visibly redraws it
    await page.evaluate((id) => (window as unknown as { pet: { openChat(id: string): void } }).pet.openChat(id), latest.id); // the tray's path: main's openChat
    await expect.poll(mode).toBe('chat');
    await expect(page.locator('#messages .msg')).toHaveCount(4);
    await expect.poll(drawnHeight).toBe(400);
    await expectFixedWindow();
  });

  test("the tray's New chat opens the empty chat box", async () => {
    await page.keyboard.press('Escape');
    await expect.poll(mode).toBe('collapsed');
    await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((w) => w.webContents.getURL().endsWith('index.html'))!.webContents.send('chat:new'));
    await expect.poll(mode).toBe('chat');
    await expect(page.locator('#messages .msg')).toHaveCount(0);
    await expect(page.locator('#messages .empty')).toBeVisible();
  });
});

// The full box at its highest allowed saved spot: the chat box has no room above the pill, so it opens below it and the pill stays put.
test.describe('near the top of the screen', () => {
  test.beforeAll(async () => {
    await launch(); // only to learn the work area
    const { area } = await windows();
    await quit();
    await launch({ x: area.x + 100, y: area.y - 20 }); // the full box's top-left, as saved settings store it
  });
  test.afterAll(quit);

  test('the pet stays fully visible in every state, and collapsing returns the bar to its spot', async () => {
    await expect.poll(async () => (await windows()).pet).toBeTruthy();
    const start = await windows();
    const bar = await spot();
    await page.click('#ask');
    await sendToCard('/long');
    await page.click('#card-reply');
    await expect.poll(drawnHeight).toBe(400);
    await expectFixedWindow();
    const d = await drawn();
    const w = await windows();
    expect(w.pet!.y).toBeGreaterThanOrEqual(start.area.y);
    expect(d.y).toBeGreaterThanOrEqual(w.area.y + 104 - PX_TOLERANCE); // the drawn part starts below the room the pet needs above it
    // The pet stands on the drawn part: its bottom edge at the drawn top, its center at the drawn center (the box's middle in chat).
    await expect.poll(async () => Math.abs((await windows()).pet!.y + (await windows()).pet!.height - (await drawn()).y)).toBeLessThanOrEqual(PX_TOLERANCE);
    expect(Math.abs(w.pet!.x + w.pet!.width / 2 - d.cx)).toBeLessThanOrEqual(PX_TOLERANCE);
    await page.keyboard.press('Escape');
    await expect.poll(mode).toBe('collapsed');
    await expectFixedWindow();
    await expect.poll(async () => offBy(await spot(), bar)).toBeLessThanOrEqual(PX_TOLERANCE);
    const pill = await drawn();
    expect(pill.y).toBeGreaterThanOrEqual(w.area.y + 104 - PX_TOLERANCE);
    await expect.poll(async () => Math.abs((await windows()).pet!.y + (await windows()).pet!.height - pill.y)).toBeLessThanOrEqual(PX_TOLERANCE);
  });
});

// Saved spots are the full box's top-left, so a bar in the upper part of the screen saves a y above the screen.
test.describe('a bar saved near the top', () => {
  let area: { x: number; y: number };
  test.beforeAll(async () => {
    await launch(); // only to learn the work area
    area = (await windows()).area;
    await quit();
    await launch({ x: area.x + 100, y: area.y - 300 }); // what a bar dropped about 190 px below the top saves
  });
  test.afterAll(quit);

  test('reopens where it was, not in the corner', async () => {
    // The pill's bottom-center on screen is the saved spot: x + 180, y + 480 (it was the window's bottom, 12px lower, before the window stopped resizing).
    expect(offBy(await spot(), { cx: area.x + 100 + 180, bottom: area.y - 300 + 480 })).toBeLessThanOrEqual(PX_TOLERANCE);
  });
});
