import { test, expect, _electron, type ElectronApplication, type Page } from '@playwright/test';
import fs from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';

// One alert at a time: with the pet on screen it holds the alert's row until the alert is seen, and a click on it opens
// what raised it. A real Electron launch with the fake bridge and hooks on in a temp CLAUDE_CONFIG_DIR.
test.describe.configure({ mode: 'serial' });

const MAIN = path.resolve('dist/main/main.js');
const TOKEN = 'a1b2c3d4'.repeat(8); // 64 hex chars
const A = '11111111-1111-4111-8111-111111111111';
const HOLD = 4000; // longer than 'replied' and 'error' last without an alert

type View = { kind: string; source: string; label: string } | null;
type Status = { current: View; target: string; pill: View; toasts: { kind: string }[] };

let app: ElectronApplication;
let page: Page;
let pet: Page;
let profile: string;
let port: number;

const call = (fn: string, ...a: unknown[]) => app.evaluate(({}, [f, name, args]) => process.mainModule!.require(f as string)[name as string](...(args as unknown[])), [MAIN, fn, a] as const);
const status = () => call('alertStatus') as Promise<Status>;
const current = async () => (await status()).current;
const row = () => pet.evaluate(() => document.getElementById('pet')!.dataset.row);
const bell = () => page.locator('#alert-bell');
const mode = () => page.evaluate(() => document.body.dataset.mode);
const box = () => app.evaluate(({ BrowserWindow }) => {
  const w = BrowserWindow.getAllWindows().find((x) => x.webContents.getURL().endsWith('index.html'))!;
  return { x: w.getBounds().x, visible: w.isVisible() };
});
const send = async (text: string) => {
  await page.fill('#input', text);
  await page.press('#input', 'Enter');
};

function hook(event: string, extra: Record<string, unknown> = {}, to = port): Promise<number> {
  const body = JSON.stringify({ session_id: A, cwd: '/home/u/secret-path/alpha', hook_event_name: event, ...extra });
  return new Promise((resolve, reject) => {
    const req = http.request(
      { host: '127.0.0.1', port: to, method: 'POST', path: '/hook', headers: { 'Content-Type': 'application/json', 'X-Promptling-Token': TOKEN } },
      (res) => {
        res.resume();
        res.on('end', () => resolve(res.statusCode!));
      },
    );
    req.on('error', reject);
    req.end(body);
  });
}
const perm = () => hook('Notification', { notification_type: 'permission_prompt' });
// Ends the outside session, so the next test starts with no alert and an idle pet.
const endSession = async () => {
  await hook('SessionEnd');
  await expect.poll(current).toBeNull();
  await expect.poll(row).toBe('0');
};
// A reply in the chat box that ends on the collapsed pill. From the list, because Esc in the chat box shows the stage pill.
const replyOnPill = async (text: string) => {
  await send(text);
  await expect(page.locator('#send')).toHaveText('Stop');
  await page.click('#head-chats');
  await page.keyboard.press('Escape');
  await expect.poll(mode).toBe('collapsed');
  await expect.poll(async () => (await current())?.kind, { timeout: 30_000 }).toBe('ready');
};
// Back to the collapsed pill from whatever the last test left open.
const toPill = async () => {
  for (let i = 0; i < 3 && (await mode()) !== 'collapsed'; i++) {
    await page.keyboard.press('Escape');
    await page.waitForTimeout(300);
  }
  await expect.poll(mode).toBe('collapsed');
};

const freePort = async () => {
  const s = net.createServer();
  await new Promise<void>((r) => s.listen(0, '127.0.0.1', r));
  const free = (s.address() as net.AddressInfo).port;
  await new Promise((r) => s.close(r));
  return free;
};

test.beforeAll(async () => {
  port = await freePort();
  profile = fs.mkdtempSync(path.join(os.tmpdir(), 'promptling-e2e-'));
  fs.writeFileSync(path.join(profile, 'settings.json'), JSON.stringify({ ui: { compact: true }, hooks: { enabled: true, port, token: TOKEN } }));
  const env = { ...process.env, PROMPTLING_BRIDGE: 'fake', CLAUDE_CONFIG_DIR: path.join(profile, 'claude') };
  delete (env as NodeJS.ProcessEnv).ELECTRON_RUN_AS_NODE;
  app = await _electron.launch({ args: ['.', `--user-data-dir=${profile}`], env });
  page = await app.firstWindow();
  expect(await app.evaluate(() => process.env.CLAUDE_CONFIG_DIR)).toBe(path.join(profile, 'claude')); // never the real ~/.claude
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await expect.poll(() => app.windows().some((p) => p.url().endsWith('pet.html'))).toBe(true); // closing while it loads hangs
  pet = app.windows().find((p) => p.url().endsWith('pet.html'))!;
  // On Linux the tray icon cannot load, createTray throws and main never reaches these lines, so the spec runs them itself.
  if (process.platform === 'linux') {
    await call('repairHooks');
    await call('applyHookSettings');
  }
  await expect.poll(mode).toBe('collapsed');
  await expect.poll(async () => ((await call('hookStatus')) as { state: string }).state).toBe('listening');
  await expect.poll(row).toBe('0');
  await expect.poll(async () => app.evaluate(({ BrowserWindow }) => !!BrowserWindow.getAllWindows().find((w) => w.webContents.getURL().endsWith('pet.html'))?.isVisible())).toBe(true);
});

test.afterAll(async () => {
  await app?.close().catch(() => undefined);
  fs.rmSync(profile, { recursive: true, force: true });
});

test('a permission prompt holds the waiting row on the pet, and a click clears it', async () => {
  await hook('PermissionRequest');
  await expect.poll(row).toBe('6');
  await page.waitForTimeout(HOLD);
  expect(await row()).toBe('6');
  const s = await status();
  expect(s.target).toBe('pet');
  expect(s.toasts).toEqual([]);
  await expect(bell()).toBeHidden();
  await expect(page.locator('#stage-live')).toHaveText('Claude in alpha needs you'); // for a screen reader
  await pet.click('#pet');
  await expect.poll(current).toBeNull();
  await expect.poll(row).toBe('0');
  await perm(); // the late Notification for the same prompt
  await page.waitForTimeout(500);
  expect(await current()).toBeNull();
  expect(await row()).toBe('0');
  await endSession();
});

test('a failed session holds the failed row until a click', async () => {
  await hook('StopFailure');
  await expect.poll(row).toBe('5');
  await page.waitForTimeout(HOLD);
  expect(await row()).toBe('5');
  await pet.click('#pet');
  await expect.poll(current).toBeNull();
  await expect.poll(row).toBe('0');
  await endSession();
});

test('a reply that ends on the pill is held until a click opens the Finished card', async () => {
  await page.click('#ask');
  await replyOnPill('/slow first');
  await expect.poll(row).toBe('3');
  await page.waitForTimeout(HOLD);
  expect(await row()).toBe('3');
  await expect(bell()).toBeHidden();
  await pet.click('#pet');
  await expect.poll(mode).toBe('finished');
  await expect(page.locator('#card-body')).toContainText('word20');
  await expect.poll(current).toBeNull();
  await expect.poll(row).toBe('0');
});

test('a new chat does not count as seeing the reply, and a click opens its own chat', async () => {
  await toPill();
  await page.click('#ask'); // the Finished card was kept: this starts a new chat all the same
  await replyOnPill('/slow second');
  await page.click('#ask');
  await expect.poll(mode).toBe('chat');
  await expect(page.locator('#chat-title')).toHaveText('New chat');
  await page.waitForTimeout(500);
  expect((await current())?.kind).toBe('ready');
  await pet.click('#pet');
  await expect(page.locator('#chat-title')).toHaveText('/slow second');
  await expect(page.locator('#messages')).toContainText('word20');
  await expect.poll(current).toBeNull();
});

test('an alert shows over a running reply', async () => {
  await send('/slow third'); // still in the chat box of the last test
  await expect.poll(row).toBe('7');
  await perm();
  await expect.poll(row).toBe('6');
  await expect(page.locator('#send')).toHaveText('Stop'); // the reply still runs behind it
  await hook('SessionEnd');
  await expect.poll(current).toBeNull();
  await expect.poll(row).toBe('7'); // the reply's own row again
});

test('dragging the pet moves the box and opens nothing', async () => {
  await expect(page.locator('#send')).toHaveText('Send', { timeout: 30_000 });
  await toPill();
  await expect.poll(row).toBe('0');
  await perm();
  await expect.poll(row).toBe('6');
  const before = (await box()).x;
  // As in e2e/away.ts: the cursor main reads is faked, 30px to the right after the grab.
  await app.evaluate(({ screen }) => {
    const real = screen.getCursorScreenPoint;
    let calls = 0;
    screen.getCursorScreenPoint = () => ({ x: ++calls === 1 ? 0 : 30, y: 0 });
    (globalThis as { restoreCursor?: () => void }).restoreCursor = () => void (screen.getCursorScreenPoint = real);
  });
  await pet.mouse.move(48, 52);
  await pet.mouse.down();
  await pet.mouse.move(78, 52);
  await pet.mouse.up();
  await expect.poll(async () => Math.abs((await box()).x - (before + 30))).toBeLessThanOrEqual(1); // Windows rounds at 125%, 150%... scaling
  await app.evaluate(() => (globalThis as { restoreCursor?: () => void }).restoreCursor!());
  await page.waitForTimeout(500);
  expect((await current())?.kind).toBe('needs-you');
  expect(await row()).toBe('6');
  expect(await mode()).toBe('collapsed');
  await endSession();
});

test('a notification clicked with the pet visible opens what raised it', async () => {
  // An outside session: the alert clears.
  await call('toggleWindow');
  await expect.poll(async () => (await box()).visible).toBe(false);
  await perm();
  await expect.poll(async () => (await status()).target).toBe('toast');
  await call('onToastClick');
  await expect.poll(async () => (await box()).visible).toBe(true);
  await expect.poll(current).toBeNull();
  await expect.poll(row).toBe('0');
  await endSession();

  // A reply: the Finished card, not just the box.
  await call('setAlertLevel', 'all');
  await page.click('#ask');
  await replyOnPill('/slow fourth');
  await call('toggleWindow');
  await expect.poll(async () => (await box()).visible).toBe(false);
  expect((await status()).target).toBe('toast');
  await call('onToastClick');
  await expect.poll(mode).toBe('finished');
  await expect(page.locator('#card-body')).toContainText('word20');
  await expect.poll(current).toBeNull();
  await call('setAlertLevel', 'needs-you');
});

test('hiding the pet moves a held alert to the bell, and showing it takes it back', async () => {
  await toPill();
  await perm();
  await expect.poll(row).toBe('6');
  await call('togglePetHidden');
  await expect(bell()).toBeVisible();
  expect((await status()).target).toBe('bell');
  await call('togglePetHidden');
  await expect(bell()).toBeHidden();
  await expect.poll(async () => (await status()).target).toBe('pet');
  await expect.poll(row).toBe('6');
  await endSession();
});

test.describe('review fixes', () => {
  const target = async () => (await status()).target;
  const toasts = async () => (await status()).toasts.length;

  test('a permission prompt notifies only with the later Notification', async () => {
    await toPill();
    const before = await toasts();
    await call('toggleWindow');
    await hook('PermissionRequest');
    await expect.poll(target).toBe('toast');
    expect(await toasts()).toBe(before);
    await perm();
    await expect.poll(toasts).toBe(before + 1);
    await call('toggleWindow');
    await endSession();
  });

  test('with animations off the chat bar takes the alert, and a long folder name is not cut off', async () => {
    await toPill();
    await page.click('#ask'); // the chat box, before the alert, so its strip shows
    await expect.poll(mode).toBe('chat');
    await app.evaluate(() => void (process.env.PROMPTLING_REDUCED_MOTION = 'on'));
    await hook('PermissionRequest', { cwd: '/home/u/a-very-long-folder-name-that-fills-the-line' });
    await expect.poll(target).toBe('bell');
    const text = page.locator('#strip-text');
    await expect(text).toContainText('needs you');
    expect(await text.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
    await app.evaluate(() => void (process.env.PROMPTLING_REDUCED_MOTION = 'off'));
    await endSession();
  });

  test('All chats does not count as seeing a reply, and a click on the pet leaves the list for it', async () => {
    await toPill();
    await page.click('#ask');
    await replyOnPill('/slow fifth');
    await page.click('#ask');
    await page.click('#head-chats');
    await expect.poll(mode).toBe('chats');
    await page.waitForTimeout(500);
    expect((await current())?.kind).toBe('ready');
    await pet.click('#pet');
    await expect(page.locator('#chat-list')).toBeHidden();
    await expect(page.locator('#card-body, #messages').filter({ hasText: 'word20' }).first()).toBeVisible();
    await expect.poll(current).toBeNull();
  });

  test('deleting a chat drops its alert', async () => {
    await toPill();
    await page.click('#ask');
    await replyOnPill('/slow sixth');
    await page.click('#ask');
    await page.click('#head-chats');
    await expect.poll(mode).toBe('chats');
    const item = page.locator('#chat-list li').filter({ hasText: '/slow sixth' });
    await item.hover(); // Delete shows on hover
    await item.locator('button.delete').click();
    await page.click('#chat-list button.yes');
    await expect.poll(current).toBeNull();
  });

  // Last: the pet page stays dead.
  test('a crashed pet page hands the alert to the bell', async () => {
    await toPill();
    await perm();
    await expect.poll(target).toBe('pet');
    await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((w) => w.webContents.getURL().endsWith('pet.html'))!.webContents.forcefullyCrashRenderer());
    await expect.poll(target).toBe('bell');
    await expect(bell()).toBeVisible();
    await hook('SessionEnd');
    await expect.poll(current).toBeNull();
  });
});

// A profile saved while the tray still had its Companion switch, turned off. Its own launches: the last one starts in the
// middle of a snooze.
test.describe('an old companion: false, and a snooze across a restart', () => {
  let old: ElectronApplication | undefined;
  let box: Page;
  let dir: string;
  let to: number;
  const ask = (fn: string, ...a: unknown[]) => old!.evaluate(({}, [f, name, args]) => process.mainModule!.require(f as string)[name as string](...(args as unknown[])), [MAIN, fn, a] as const);
  const state = () => ask('alertStatus') as Promise<Status & { level: string; snoozed: boolean }>;
  const perm = (session: string) => hook('PermissionRequest', { session_id: session }, to);
  const end = async (session: string) => void (await hook('SessionEnd', { session_id: session }, to));
  const petVisible = () => old!.evaluate(({ BrowserWindow }) => !!BrowserWindow.getAllWindows().find((w) => w.webContents.getURL().endsWith('pet.html'))?.isVisible());
  const boxVisible = () => old!.evaluate(({ BrowserWindow }) => !!BrowserWindow.getAllWindows().find((w) => w.webContents.getURL().endsWith('index.html'))?.isVisible());
  const file = () => path.join(dir, 'settings.json');
  const saved = () => JSON.parse(fs.readFileSync(file(), 'utf8')) as { companion?: unknown; alerts: { snoozeUntil: number } };

  async function launch(motion: 'reduce' | 'no-preference'): Promise<void> {
    const env = { ...process.env, PROMPTLING_BRIDGE: 'fake', CLAUDE_CONFIG_DIR: path.join(dir, 'claude') };
    delete (env as NodeJS.ProcessEnv).ELECTRON_RUN_AS_NODE;
    old = await _electron.launch({ args: ['.', `--user-data-dir=${dir}`], env });
    box = await old.firstWindow();
    await box.emulateMedia({ reducedMotion: motion });
    await expect.poll(() => old!.windows().some((w) => w.url().endsWith('pet.html'))).toBe(true); // closing while it loads hangs
    expect(await old.evaluate(() => process.env.CLAUDE_CONFIG_DIR)).toBe(path.join(dir, 'claude')); // never the real ~/.claude
    if (process.platform === 'linux') {
      await ask('repairHooks');
      await ask('applyHookSettings');
    }
    await expect.poll(() => box.evaluate(() => document.body.dataset.mode)).toBe('collapsed');
    await expect.poll(async () => ((await ask('hookStatus')) as { state: string }).state).toBe('listening');
  }

  test.beforeAll(async () => {
    to = await freePort();
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'promptling-e2e-'));
    fs.writeFileSync(file(), JSON.stringify({ companion: false, ui: { compact: true }, hooks: { enabled: true, port: to, token: TOKEN } }));
    await launch('reduce');
  });
  test.afterAll(async () => {
    await old?.close().catch(() => undefined);
    fs.rmSync(dir, { recursive: true, force: true });
  });

  test('the pet shows and takes the alert, and Alerts Off silences it', async () => {
    const alert = box.locator('#alert-bell');
    await expect.poll(petVisible).toBe(true);
    await perm(A);
    await expect.poll(async () => (await state()).target).toBe('pet');
    await ask('setAlertLevel', 'off');
    expect((await state()).target).toBe('none');
    await expect(alert).toBeHidden();
    const toasts = (await state()).toasts.length;
    await ask('toggleWindow');
    await expect.poll(boxVisible).toBe(false);
    const other = '22222222-2222-4222-8222-222222222222';
    await perm(other); // a new alert with the box hidden
    expect((await state()).current?.kind).toBe('needs-you');
    expect((await state()).target).toBe('none');
    expect((await state()).toasts.length).toBe(toasts);
    await ask('toggleWindow');
    await expect.poll(boxVisible).toBe(true);
    await end(A);
    await end(other);
    await expect.poll(async () => (await state()).current).toBeNull();
    await ask('setAlertLevel', 'needs-you');
    expect(saved().companion).toBe(false); // left in the file, and ignored
  });

  test('a snooze set before a restart ends by itself, and nothing on the pill moves with reduced motion', async () => {
    await ask('togglePetHidden'); // the pill's bell, not the pet
    await ask('snoozeAlerts', true);
    const hour = saved().alerts.snoozeUntil - Date.now();
    expect(hour).toBeGreaterThan(59 * 60_000);
    expect(hour).toBeLessThanOrEqual(60 * 60_000);
    await old!.close();
    old = undefined;
    const s = saved();
    s.alerts.snoozeUntil = Date.now() + 15_000; // the rest of the hour, cut short
    fs.writeFileSync(file(), JSON.stringify(s));
    await launch('reduce');

    const alert = box.locator('#alert-bell');
    expect((await state()).snoozed).toBe(true);
    await perm(A);
    await expect.poll(async () => (await state()).current?.kind).toBe('needs-you');
    expect((await state()).target).toBe('none');
    await expect(alert).toBeHidden();
    // Only watch the page from here: nothing but the snooze timer can put the alert on the pill.
    await expect(alert).toBeVisible({ timeout: 30_000 });
    expect((await state()).snoozed).toBe(false);

    const motion = () => box.evaluate(() => {
      const svg = getComputedStyle(document.querySelector('#alert-bell svg')!);
      return { name: svg.animationName, transform: svg.transform, running: document.getAnimations().filter((a) => a.playState === 'running').length };
    });
    await expect(box.locator('#ask .ask-label')).toHaveText('Needs you');
    await expect.poll(motion).toEqual({ name: 'none', transform: 'none', running: 0 }); // polled: the pill may still be fading in
    await box.emulateMedia({ reducedMotion: 'no-preference' });
    await expect.poll(async () => (await motion()).name).toBe('bell-swing'); // so the check above can fail
    expect((await motion()).running).toBeGreaterThan(0);
    await end(A);
  });
});

// Windows only: the fake claude CLI asks through Promptling's approval server, as e2e/approvals.spec.ts does.
test.describe('approval card', () => {
  test.skip(process.platform !== 'win32', 'needs fake-claude.cmd and the approval server');
  test('the pet waits while a card is collapsed, and a click opens the card', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'promptling-e2e-'));
    fs.writeFileSync(path.join(dir, 'settings.json'), JSON.stringify({ ui: { compact: true }, tools: { approval: { WebFetch: 'ask' } } }));
    const env = { ...process.env, PROMPTLING_CLAUDE: path.join(__dirname, 'fixtures', 'fake-claude.cmd'), CLAUDE_CONFIG_DIR: path.join(dir, 'claude') };
    delete (env as NodeJS.ProcessEnv).PROMPTLING_BRIDGE;
    delete (env as NodeJS.ProcessEnv).ELECTRON_RUN_AS_NODE;
    const win = await _electron.launch({ args: ['.', `--user-data-dir=${dir}`], env });
    try {
      const p = await win.firstWindow();
      await p.emulateMedia({ reducedMotion: 'reduce' });
      await expect.poll(() => win.windows().some((w) => w.url().endsWith('pet.html'))).toBe(true);
      const petPage = win.windows().find((w) => w.url().endsWith('pet.html'))!;
      const m = () => p.evaluate(() => document.body.dataset.mode);
      const st = () => win.evaluate(({}, f) => process.mainModule!.require(f).alertStatus(), MAIN) as Promise<Status>;
      await expect.poll(m).toBe('collapsed');
      await p.click('#ask');
      await p.fill('#input', '/approve WebFetch');
      await p.press('#input', 'Enter');
      await expect(p.locator('#approval')).toBeVisible({ timeout: 30_000 });
      await p.click('#head-collapse');
      await expect.poll(m).toBe('working');
      await expect.poll(async () => (await st()).target).toBe('pet');
      await p.waitForTimeout(HOLD);
      expect(await petPage.evaluate(() => document.getElementById('pet')!.dataset.row)).toBe('6');
      await petPage.click('#pet');
      await expect.poll(m).toBe('chat');
      await expect(p.locator('#approval')).toBeVisible();
      await p.click('#approval [data-answer="once"]');
      await expect.poll(async () => (await st()).current).toBeNull();
    } finally {
      await win.close().catch(() => undefined);
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});
