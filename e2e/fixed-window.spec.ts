import { test, expect, _electron, type ElectronApplication, type Page } from '@playwright/test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

// The fixed compact window (384 x 424, see-through): only a drag moves it, everything else is drawn inside it. Every spot below is
// computed from the display's work area, never from fixed numbers. Reduced motion is on except where a morph is the point.
// Main is spied on through app.evaluate (setBounds, setIgnoreMouseEvents, setShape), and drops go through the real code path:
// window.pet.dragBox('start' | 'move' | 'end') with screen.getCursorScreenPoint stubbed to the point the test chooses.
test.describe.configure({ mode: 'serial' });

type Area = { x: number; y: number; width: number; height: number };
type Rect = { x: number; y: number; width: number; height: number };
type Spy = { bounds: number; ignore: boolean[]; shape: Rect[][] };
type PetApi = { dragBox(p: 'start' | 'move' | 'end'): void; fitBox(mode: string, h: number): void; listChats(): Promise<{ id: string }[]> };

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
  // Windows can hold a file for a moment after a quick close. Not rmSync: it gives up at once, whatever maxRetries says.
  await fs.promises.rm(profile, { recursive: true, force: true, maxRetries: 20, retryDelay: 250 });
}

const windows = () =>
  app.evaluate(({ BrowserWindow, screen }) => {
    const find = (file: string) => BrowserWindow.getAllWindows().find((w) => w.webContents.getURL().endsWith(file));
    const box = find('index.html')!;
    return { box: box.getBounds(), boxVisible: box.isVisible(), pet: find('pet.html')?.getBounds(), area: screen.getDisplayMatching(box.getBounds()).workArea };
  });
const mode = () => page.evaluate(() => document.body.dataset.mode);
const PX_TOLERANCE = 1; // Windows rounds window bounds at 125%, 150%... scaling
const offBy = (a: Record<string, number>, b: Record<string, number>) => Math.max(...Object.keys(b).map((k) => Math.abs(a[k] - b[k])));
const fixed = { width: 384, height: 424 };

// The drawn part (#bar in the pill modes and the card, #box in chat and All chats) on screen: window x/y + its rect in the page.
const drawn = async () => {
  await page.mouse.move(0, 0); // off the pill: its hover lift would move the rect
  const { box } = await windows();
  const r = await page.evaluate(() => {
    const m = document.body.dataset.mode;
    const e = document.querySelector(m === 'chat' || m === 'chats' ? '#box' : '#bar')!.getBoundingClientRect();
    return { x: e.x, y: e.y, w: e.width, h: e.height };
  });
  return { x: box.x + r.x, y: box.y + r.y, w: r.w, h: r.h, cx: box.x + r.x + r.w / 2, bottom: box.y + r.y + r.h };
};
const spot = async () => {
  const d = await drawn();
  return { cx: d.cx, bottom: d.bottom };
};
// The drawn part's rect in window pixels, as the input shape sees it (the renderer's own rect, no hover lift).
const drawnInWindow = async () => {
  await page.mouse.move(0, 0); // off the pill: its hover lift would move the rect
  return page.evaluate(() => {
    const m = document.body.dataset.mode;
    const r = document.querySelector(m === 'chat' || m === 'chats' ? '#box' : '#bar')!.getBoundingClientRect();
    return { x: r.x, y: r.y, width: r.width, height: r.height };
  });
};
const bar = () => page.evaluate(() => { const r = document.querySelector('#bar')!.getBoundingClientRect(); return { x: r.x, y: r.y, width: r.width, height: r.height }; });
const boxRect = () => page.evaluate(() => { const r = document.querySelector('#box')!.getBoundingClientRect(); return { x: r.x, y: r.y, width: r.width, height: r.height }; });

// ---- spies and the cursor, all in main ----
const install = () =>
  app.evaluate(({ BrowserWindow, screen }) => {
    const w = BrowserWindow.getAllWindows().find((x) => x.webContents.getURL().endsWith('index.html'))!;
    const g = globalThis as unknown as { __spy: Spy; __cursor: { x: number; y: number } };
    g.__spy = { bounds: 0, ignore: [], shape: [] };
    const setBounds = w.setBounds.bind(w);
    w.setBounds = (b) => { g.__spy.bounds++; setBounds(b); };
    const ignore = w.setIgnoreMouseEvents.bind(w);
    w.setIgnoreMouseEvents = (v: boolean, o?: { forward?: boolean }) => { g.__spy.ignore.push(v); ignore(v, o); };
    const shape = w.setShape.bind(w);
    w.setShape = (r: Rect[]) => { g.__spy.shape.push(r); shape(r); };
    g.__cursor = screen.getCursorScreenPoint();
    screen.getCursorScreenPoint = () => g.__cursor;
  });
const spyRead = () => app.evaluate(() => (globalThis as unknown as { __spy: Spy }).__spy);
const spyReset = () => app.evaluate(() => { const s = (globalThis as unknown as { __spy: Spy }).__spy; s.bounds = 0; s.ignore = []; s.shape = []; });
const setCursor = (p: { x: number; y: number }) => app.evaluate((_, p) => { (globalThis as unknown as { __cursor: { x: number; y: number } }).__cursor = p; }, p);
const phase = async (p: 'start' | 'move' | 'end') => {
  await page.evaluate((p) => (window as unknown as { pet: PetApi }).pet.dragBox(p), p);
  await page.waitForTimeout(80); // the IPC lands in main before the next cursor change
};
// Grabs the window, moves the cursor by (dx, dy) and lets go: the real drag path with a cursor the test chooses.
const dragBy = async (dx: number, dy: number, release = true) => {
  const { box } = await windows();
  const from = { x: box.x + 192, y: box.y + 200 };
  await setCursor(from);
  await phase('start');
  await setCursor({ x: from.x + Math.round(dx / 2), y: from.y + Math.round(dy / 2) });
  await phase('move');
  await setCursor({ x: from.x + dx, y: from.y + dy });
  await phase('move');
  if (release) await phase('end');
};

const sendAndWait = async (text: string) => {
  await page.fill('#input', text);
  await page.press('#input', 'Enter');
  await expect(page.locator('#send')).toHaveText('Stop'); // the reply is running
  await expect(page.locator('#send')).toHaveText('Send', { timeout: 30_000 }); // the reply has ended
  // And its last stage (600ms at least) too: closing before that keeps the reply as unread. The attribute, so it also holds on the pill.
  await expect(page.locator('#chat-stage')).toHaveAttribute('hidden', '');
};
// One finished chat, so the home screen lists it and shows All chats; ends on the pill.
const seedChat = async () => {
  await page.click('#ask');
  await sendAndWait('hi');
  await page.keyboard.press('Escape');
  await expect.poll(mode).toBe('collapsed');
};
const toPill = async () => {
  for (let i = 0; i < 3 && (await mode()) !== 'collapsed'; i++) await page.keyboard.press('Escape');
  await expect.poll(mode).toBe('collapsed');
};

const clamp = (v: number, lo: number, hi: number) => Math.min(Math.max(v, lo), hi);
// The saved spot is the pill's bottom-center minus (180, 480), as before the window stopped resizing.
const saved = (cx: number, bottom: number, extra: object = {}) => ({ x: Math.round(cx - 180), y: Math.round(bottom - 480), ...extra });
let area: Area; // the work area of the display the app opens on
let realCursor: { x: number; y: number }; // the user's own mouse: over the window it is forwarded to the page and beats the test's moves
test.beforeAll(async () => {
  await launch();
  area = (await windows()).area;
  realCursor = await app.evaluate(({ screen }) => screen.getCursorScreenPoint());
  await quit();
});

test.describe('bounds never change', () => {
  test.beforeAll(() => launch({ pet: { enabled: false } }));
  test.afterAll(quit);

  test('through collapsed, chat, All chats, chat, collapsed, then a slow reply to its card and back', async () => {
    await seedChat();
    await install();
    const first = (await windows()).box;
    expect(offBy(first as unknown as Record<string, number>, fixed)).toBeLessThanOrEqual(PX_TOLERANCE);
    const same = async () => expect((await windows()).box).toEqual(first); // exactly the first reading
    await same();
    await page.click('#ask');
    expect(await mode()).toBe('chat');
    await same();
    await page.click('#messages .all-chats-link');
    expect(await mode()).toBe('chats');
    await same();
    await page.click('#chat-list li[data-id] button.open');
    await expect.poll(mode).toBe('chat');
    await same();
    await page.keyboard.press('Escape');
    await expect.poll(mode).toBe('collapsed');
    await same();
    // working, then finished, then collapsed
    await page.click('#ask');
    await page.fill('#input', '/slow');
    await page.press('#input', 'Enter');
    await page.keyboard.press('Escape');
    expect(await mode()).toBe('working');
    await same();
    await expect(page.locator('#send')).toHaveText('Send', { timeout: 30_000 });
    await expect.poll(mode).toBe('finished');
    await same();
    await page.keyboard.press('Escape');
    await expect.poll(mode).toBe('collapsed');
    await same();
    expect((await spyRead()).bounds).toBe(0); // nothing even tried to move or resize the window
  });
});

// Where a saved spot should end up, from the placement rules: the pill clamped onto the work area, the window flipping below
// the pill when it would cross the top margin, and pushed against a wall when it would cross a side margin.
const expected = (cx: number, bottom: number) => {
  const c = { cx: clamp(cx, area.x + 100, area.x + area.width - 100), bottom: clamp(bottom, area.y + 64, area.y + area.height - 20) };
  const vertical = c.bottom + 12 - 424 < area.y + 8 ? 'top' : 'bottom';
  const horizontal = c.cx - 192 < area.x + 8 ? 'left' : c.cx + 192 > area.x + area.width - 8 ? 'right' : 'center';
  return { ...c, vertical, horizontal };
};
const spots: { name: string; cx: () => number; bottom: () => number }[] = [
  { name: 'near the top', cx: () => area.x + area.width / 2, bottom: () => area.y + 100 },
  { name: 'at the left wall', cx: () => area.x + 20, bottom: () => area.y + area.height - 60 },
  { name: 'at the right wall', cx: () => area.x + area.width - 20, bottom: () => area.y + area.height - 60 },
  { name: 'over the taskbar', cx: () => area.x + area.width / 2, bottom: () => area.y + area.height + 30 },
];
for (const s of spots) {
  test.describe(`a pill saved ${s.name}`, () => {
    test.beforeAll(() => launch(saved(s.cx(), s.bottom(), { pet: { enabled: false } })));
    test.afterAll(quit);

    test('the window stays 8px inside the work area, the layout is as expected, and every surface is drawn inside it', async () => {
      const want = expected(s.cx(), s.bottom());
      const w = await windows();
      expect(w.box.x).toBeGreaterThanOrEqual(area.x + 8 - PX_TOLERANCE);
      expect(w.box.y).toBeGreaterThanOrEqual(area.y + 8 - PX_TOLERANCE);
      expect(w.box.x + w.box.width).toBeLessThanOrEqual(area.x + area.width - 8 + PX_TOLERANCE);
      expect(w.box.y + w.box.height).toBeLessThanOrEqual(area.y + area.height - 8 + PX_TOLERANCE);
      expect(offBy(w.box as unknown as Record<string, number>, fixed)).toBeLessThanOrEqual(PX_TOLERANCE);
      await expect.poll(() => page.evaluate(() => document.body.dataset.vertical)).toBe(want.vertical);
      await expect.poll(() => page.evaluate(() => document.body.dataset.horizontal)).toBe(want.horizontal);
      const pill = await spot();
      expect(offBy(pill, { cx: want.cx, bottom: want.bottom })).toBeLessThanOrEqual(PX_TOLERANCE + 1); // the pill is where the clamped spot says (rounded)

      await seedChat();
      expect(offBy(await spot(), pill)).toBeLessThanOrEqual(PX_TOLERANCE);
      const inside = async () => {
        const r = await boxRect();
        const { w: vw, h: vh } = await page.evaluate(() => ({ w: window.innerWidth, h: window.innerHeight }));
        expect(r.x).toBeGreaterThanOrEqual(-PX_TOLERANCE);
        expect(r.y).toBeGreaterThanOrEqual(-PX_TOLERANCE);
        expect(r.x + r.width).toBeLessThanOrEqual(vw + PX_TOLERANCE);
        expect(r.y + r.height).toBeLessThanOrEqual(vh + PX_TOLERANCE);
      };
      await page.click('#ask'); // the home screen, with Recent chats
      expect(await mode()).toBe('chat');
      await inside();
      await page.click('#messages .all-chats-link');
      expect(await mode()).toBe('chats');
      await inside();
      await page.click('#chat-list li[data-id] button.open');
      await expect.poll(mode).toBe('chat');
      await inside();
      await toPill();
      await expect.poll(async () => offBy(await spot(), pill)).toBeLessThanOrEqual(PX_TOLERANCE); // the pill did not move
      expect((await windows()).box).toEqual(w.box);
    });
  });
}

test.describe('the mouse and the input shape', () => {
  // On the half of the screen without the real mouse.
  test.beforeAll(() => launch(saved(area.x + area.width * (realCursor.x < area.x + area.width / 2 ? 0.75 : 0.25), area.y + area.height - 60, { pet: { enabled: false } })));
  test.afterAll(quit);

  test('the window ignores the mouse over an empty spot and takes it over the pill', async () => {
    await install();
    const r = await bar();
    await page.mouse.move(r.x + r.width / 2, r.y + r.height / 2); // over the pill
    await expect.poll(async () => (await spyRead()).ignore.at(-1)).toBe(false);
    await page.mouse.move(4, 4); // the window's empty corner
    await expect.poll(async () => (await spyRead()).ignore.at(-1)).toBe(true);
    await page.mouse.move(r.x + r.width / 2, r.y + r.height / 2);
    await expect.poll(async () => (await spyRead()).ignore.at(-1)).toBe(false);
  });

  // The renderer's rect grown by the 12px shadow margin, clamped to the window.
  const grown = (r: Rect): Rect => {
    const x0 = clamp(Math.floor(r.x - 12), 0, 384);
    const y0 = clamp(Math.floor(r.y - 12), 0, 424);
    return { x: x0, y: y0, width: clamp(Math.ceil(r.x + r.width + 12), 0, 384) - x0, height: clamp(Math.ceil(r.y + r.height + 12), 0, 424) - y0 };
  };
  const lastShape = async () => (await spyRead()).shape.at(-1)?.[0];
  const closeTo = (a: Rect | undefined, b: Rect) => !!a && offBy(a as unknown as Record<string, number>, b) <= PX_TOLERANCE;
  const covers = (a: Rect, b: Rect) => a.x <= b.x + PX_TOLERANCE && a.y <= b.y + PX_TOLERANCE && a.x + a.width >= b.x + b.width - PX_TOLERANCE && a.y + a.height >= b.y + b.height - PX_TOLERANCE;

  test('at rest the shape is the drawn part plus 12px: the pill when collapsed, the box in chat', async () => {
    await spyReset();
    await page.click('#ask');
    await expect.poll(mode).toBe('chat');
    await expect.poll(async () => closeTo(await lastShape(), grown(await drawnInWindow()))).toBe(true);
    await page.keyboard.press('Escape');
    await expect.poll(mode).toBe('collapsed');
    await expect.poll(async () => closeTo(await lastShape(), grown(await drawnInWindow()))).toBe(true);
    const pill = await drawnInWindow();
    expect(pill.height).toBe(44);
    expect(closeTo(await lastShape(), grown(pill))).toBe(true);
  });

  // Windows keeps the shape in physical pixels: on a monitor with another scale the old one can miss the pill, which then is
  // not drawn at all. Main sees the scale change as a 'resize' (the window's size in DIP never changes).
  test('a scale change sets the same shape again, so the pill is not cut off on another monitor', async () => {
    await page.mouse.move(0, 0);
    const pill = grown(await bar());
    await spyReset();
    await app.evaluate(({ BrowserWindow }) => void BrowserWindow.getAllWindows().find((w) => w.webContents.getURL().endsWith('index.html'))!.emit('resize'));
    await expect.poll(async () => closeTo(await lastShape(), pill)).toBe(true);
  });

  test('with motion on, opening reports a rect covering the pill and the box, and closing ends on the pill plus 12px', async () => {
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    const pill = grown(await bar());
    await spyReset();
    await page.click('#ask');
    await expect.poll(mode).toBe('chat');
    await expect.poll(async () => closeTo(await lastShape(), grown(await boxRect())), { timeout: 5000 }).toBe(true); // settled on the box
    const open = grown(await boxRect());
    const shapes = (await spyRead()).shape.map((s) => s[0]);
    expect(shapes.some((s) => covers(s, pill) && covers(s, open))).toBe(true);
    await spyReset();
    await page.keyboard.press('Escape');
    await expect.poll(mode).toBe('collapsed');
    await expect.poll(async () => closeTo(await lastShape(), pill), { timeout: 5000 }).toBe(true);
    await page.emulateMedia({ reducedMotion: 'reduce' });
  });
});

test.describe('drops', () => {
  test.describe('an open chat box dropped across the flip, a click, and a pill dropped past the bottom', () => {
    test.beforeAll(() => launch(saved(area.x + area.width / 2, area.y + Math.min(600, area.height - 40), { pet: { enabled: false } })));
    test.afterAll(quit);

    test('an open chat box stays exactly where it was dropped, flipping from bottom to top and back', async () => {
      await install();
      expect(await page.evaluate(() => document.body.dataset.vertical)).toBe('bottom');
      await page.click('#ask');
      expect(await mode()).toBe('chat');
      await expect.poll(async () => (await drawn()).h).toBeGreaterThan(100);
      const r0 = await drawn();
      expect(r0.h).toBeLessThan(380); // so the dropped box fits under the top margin after the flip

      // Up: the box's bottom edge lands 30px below its height from the top, where the window flips below the pill.
      const dy1 = area.y + r0.h + 30 - r0.bottom;
      const dx = 40;
      await dragBy(dx, dy1);
      const want1 = { x: r0.x + dx, y: r0.y + dy1, w: r0.w, h: r0.h };
      await expect.poll(() => page.evaluate(() => document.body.dataset.vertical)).toBe('top');
      await expect.poll(async () => offBy(await drawn(), want1)).toBeLessThanOrEqual(PX_TOLERANCE);

      // And back down.
      const r1 = await drawn();
      const dy2 = area.y + area.height - 60 - r1.bottom;
      await dragBy(-dx, dy2);
      const want2 = { x: r1.x - dx, y: r1.y + dy2, w: r1.w, h: r1.h };
      await expect.poll(() => page.evaluate(() => document.body.dataset.vertical)).toBe('bottom');
      await expect.poll(async () => offBy(await drawn(), want2)).toBeLessThanOrEqual(PX_TOLERANCE);
      await toPill();
    });

    test('a press with no movement changes neither the bounds nor settings.json', async () => {
      await page.waitForTimeout(600); // the earlier drops have saved their spot
      const file = path.join(profile, 'settings.json');
      const before = { box: (await windows()).box, settings: fs.readFileSync(file, 'utf8') };
      const { box } = await windows();
      const at = { x: box.x + 192, y: box.y + 200 };
      await setCursor(at);
      await phase('start');
      await phase('end'); // the cursor never moved
      await page.waitForTimeout(600);
      expect((await windows()).box).toEqual(before.box);
      expect(fs.readFileSync(file, 'utf8')).toBe(before.settings);
    });

    test('a hand that slips 3px while pressing the open box moves nothing', async () => {
      await page.waitForTimeout(600);
      const file = path.join(profile, 'settings.json');
      const before = { box: (await windows()).box, settings: fs.readFileSync(file, 'utf8'), pill: await spot() };
      await page.click('#ask');
      expect(await mode()).toBe('chat');
      await dragBy(2, 2);
      await page.waitForTimeout(600);
      expect((await windows()).box).toEqual(before.box);
      expect(fs.readFileSync(file, 'utf8')).toBe(before.settings);
      await toPill();
      expect(await spot()).toEqual(before.pill);
    });

    test('a box hidden while it is held is let go: it stays there, and later moves without a new press do nothing', async () => {
      await dragBy(60, -40, false); // held: no 'end' yet
      const held = (await windows()).box;
      await app.evaluate(({ BrowserWindow }) => {
        const w = BrowserWindow.getAllWindows().find((x) => x.webContents.getURL().endsWith('index.html'))!;
        w.hide();
        w.show();
      });
      await setCursor({ x: held.x + 10, y: held.y + 10 });
      await phase('move');
      expect((await windows()).box).toEqual(held);
      await dragBy(-60, 40); // and a new drag works
      await expect.poll(async () => offBy((await windows()).box as unknown as Record<string, number>, { x: held.x - 60, y: held.y + 40 })).toBeLessThanOrEqual(PX_TOLERANCE);
    });

    test('a drop that flips the box does not fade its messages in again, and leaves no placing class behind', async () => {
      await page.click('#ask');
      await sendAndWait('hi');
      await page.emulateMedia({ reducedMotion: 'no-preference' });
      await page.waitForTimeout(400); // the fade-ins that motion coming back starts
      await page.evaluate(() => {
        const g = window as unknown as { __fades: number };
        g.__fades = 0;
        document.addEventListener('animationstart', (e) => { if (e.animationName === 'msg-in') g.__fades++; });
      });
      const r = await drawn();
      await dragBy(0, area.y + r.h + 30 - r.bottom);
      await expect.poll(() => page.evaluate(() => document.body.dataset.vertical)).toBe('top');
      await expect.poll(() => page.evaluate(() => document.body.classList.contains('placing') || document.body.classList.contains('instant'))).toBe(false);
      await page.waitForTimeout(300);
      expect(await page.evaluate(() => (window as unknown as { __fades: number }).__fades)).toBe(0);
      await page.emulateMedia({ reducedMotion: 'reduce' });
      const r1 = await drawn();
      await dragBy(0, r.y - r1.y); // back down
      await toPill();
    });

    test('a pill dropped past the bottom edge ends 8 + 12px above the work area bottom', async () => {
      const r = await drawn();
      await dragBy(0, area.y + area.height + 15 - r.bottom); // its middle stays on this display: another one may sit right below
      await expect.poll(async () => Math.abs((await drawn()).bottom - (area.y + area.height - 20))).toBeLessThanOrEqual(PX_TOLERANCE);
      const w = await windows();
      expect(w.box.y + w.box.height).toBeLessThanOrEqual(area.y + area.height - 8 + PX_TOLERANCE);
    });

    test('a box:fit while a drag is moving does not move the window', async () => {
      await dragBy(60, -150, false); // held: no 'end' yet
      const held = (await windows()).box;
      await page.evaluate(() => (window as unknown as { pet: PetApi }).pet.fitBox('chat', 300));
      await page.waitForTimeout(400);
      expect((await windows()).box).toEqual(held);
      await page.evaluate(() => (window as unknown as { pet: PetApi }).pet.fitBox('collapsed', 52));
      await page.waitForTimeout(400);
      expect((await windows()).box).toEqual(held);
      await phase('end');
    });
  });

  test.describe('with the pet shown', () => {
    test.beforeAll(() => launch(saved(area.x + area.width / 2, area.y + Math.min(600, area.height - 40))));
    test.afterAll(quit);

    test('a pill dropped at the very top ends 104 below the top, with the pet fully visible and not covering it', async () => {
      await install();
      await expect.poll(async () => (await windows()).pet).toBeTruthy();
      const r = await drawn();
      await dragBy(0, area.y + 5 - r.bottom);
      await expect.poll(async () => Math.abs((await drawn()).y - (area.y + 104))).toBeLessThanOrEqual(PX_TOLERANCE);
      const pill = await drawn();
      const pet = (await windows()).pet!;
      await expect.poll(async () => Math.abs((await windows()).pet!.y + pet.height - pill.y)).toBeLessThanOrEqual(PX_TOLERANCE);
      const p = (await windows()).pet!;
      expect(p.y).toBeGreaterThanOrEqual(area.y - PX_TOLERANCE);
      expect(p.x).toBeGreaterThanOrEqual(area.x);
      expect(p.x + p.width).toBeLessThanOrEqual(area.x + area.width);
      expect(p.y + p.height).toBeLessThanOrEqual(pill.y + PX_TOLERANCE); // above the pill, not over it
    });

    test('a short drag of a box that opened downward moves the pill by just as much', async () => {
      const pill = await spot();
      await page.click('#ask');
      expect(await mode()).toBe('chat');
      await dragBy(10, 20);
      await toPill();
      await expect.poll(async () => offBy(await spot(), { cx: pill.cx + 10, bottom: pill.bottom + 20 })).toBeLessThanOrEqual(PX_TOLERANCE);
    });
  });
});

// The pet steps down 250ms after a collapse; that move must not reach a window that is already gone (quitting did that).
test('closing the box right after a collapse throws nothing in main', async () => {
  await launch();
  await expect.poll(async () => (await windows()).pet).toBeTruthy();
  await page.click('#ask');
  await page.waitForTimeout(400); // the pet is up on the chat box
  await app.evaluate(() => {
    const g = globalThis as unknown as { __errors: string[] };
    g.__errors = [];
    process.on('uncaughtException', (e) => g.__errors.push(String(e.stack)));
  });
  await page.keyboard.press('Escape');
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((w) => w.webContents.getURL().endsWith('index.html'))!.destroy()); // the pet window keeps the app alive
  await new Promise((r) => setTimeout(r, 500));
  expect(await app.evaluate(() => (globalThis as unknown as { __errors: string[] }).__errors)).toEqual([]);
  await quit();
});
